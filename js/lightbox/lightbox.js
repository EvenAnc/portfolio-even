/**
 * Lightbox: the full-screen viewer for drawings and PDF sheets. Handles
 * opening, closing, navigation, zoom controls, keyboard and focus.
 */

import { state, on, EVENTS } from '../core/state.js';
import { trapFocus, restoreFocus, MODAL_FADE_MS } from '../core/dialog.js';
import { isTouch } from '../core/env.js';
import { clamp } from '../core/math.js';
import { isConnectionConstrained } from '../core/loading.js';
import { t } from '../i18n/i18n.js';
import { createDots } from './dots.js';
import { largestFrame } from './fit.js';
import { initGestures, isItem } from './gestures.js';
import { loadPdfJs, renderPdfPage } from './pdf-renderer.js';

// The second click of a double-click lands on the viewer that the first
// one just opened; it must neither close it nor zoom.
const OPEN_CLICK_GUARD_MS = 400;
const CONTROLS_HIDE_DELAY_MS = 2500;
const IMAGE_MAX_ZOOM = 4;
const PDF_MAX_ZOOM = 10;
const BUTTON_ZOOM = 2;
// A small picture is enlarged to fill the screen, up to this many times its own size.
const MAX_ENLARGEMENT = 2;
// What a sheet must never pass under.
const CONTROLS = '.lightbox-tool, .lightbox-close, .lightbox-arrow, .lightbox-dots, .lightbox-next-gallery';

let lightbox = null;
let stage = null;
let closeBtn = null;
let prevBtn = null;
let nextBtn = null;
let nextGalleryBtn = null;
let loader = null;
let dotsWrap = null;
let dots = null;
let zoomBtn = null;
let zoomRange = null;
let zoomFill = null;

// Zoom and pan of the item on display, shared with the gesture handlers.
const view = {
    scale: 1,
    translateX: 0,
    translateY: 0,
    isZoomed: false,
    maxZoom: IMAGE_MAX_ZOOM,
};

// Place of the item on the screen before any zoom.
let frame = { left: 0, top: 0, width: 0, height: 0 };

let gallery = [];
let current = 0;
// The gallery that follows this one, when the page has several in a row (PATERR models).
let nextGallery = null;
// A single image is shown without dots or arrows.
let singleItem = null;
let renderId = 0;
let activeRender = null;
let openedAt = 0;
let hideTimer = null;
let clearTimer = null;
let focusBeforeOpen = null;
// Tracked by hand rather than read from :focus-visible, which older Safari
// rejects as a selector: the last input device used decides.
let keyboardDriven = false;

/**
 * @returns {boolean} true while the viewer is on display
 */
function isLightboxOpen() {
    return lightbox.getAttribute('aria-hidden') === 'false';
}

// Aborts a PDF render still in flight and frees its document.
function cancelActiveRender() {
    if (!activeRender) return;
    activeRender.abort();
    activeRender = null;
}

// Zeroing a canvas frees its backing store at once; mobile Safari
// otherwise keeps it until a garbage collection that may come late.
function freeCanvas(canvas) {
    canvas.width = 0;
    canvas.height = 0;
}

function clearStage() {
    stage.querySelectorAll('canvas').forEach(freeCanvas);
    stage.innerHTML = '';
}

function setLoading(isLoading) {
    loader.classList.toggle('is-active', isLoading);
}

function currentItem() {
    return stage.querySelector('img, canvas');
}

// Gives the item the largest place this screen allows, for its own shape.
function fitItem() {
    const item = currentItem();
    if (!item) return;
    const width = item.naturalWidth || Number(item.getAttribute('width'));
    const height = item.naturalHeight || Number(item.getAttribute('height'));
    if (!width || !height) return;

    // The padding holds the notch and the rounded corners of phones.
    const padding = getComputedStyle(lightbox);
    const area = {
        left: parseFloat(padding.paddingLeft),
        top: parseFloat(padding.paddingTop),
        right: lightbox.clientWidth - parseFloat(padding.paddingRight),
        bottom: lightbox.clientHeight - parseFloat(padding.paddingBottom),
    };
    const controls = [...lightbox.querySelectorAll(CONTROLS)]
        .map(control => control.getBoundingClientRect())
        .filter(box => box.width > 0);
    // A PDF sheet is drawn for the screen: only a picture can be too small for it.
    const maxWidth = item.tagName === 'IMG' ? width * MAX_ENLARGEMENT : Infinity;

    frame = largestFrame(area, width / height, maxWidth, controls);
    ['left', 'top', 'width', 'height'].forEach(side => { stage.style[side] = `${frame[side]}px`; });
}

// How far a zoomed item may travel along one axis: its edges come to those of the
// screen, never further inside, so it can never be dragged out of view.
function clampTravel(travel, start, size, screenSize) {
    const centre = start + size / 2;
    const half = size * view.scale / 2;
    if (half * 2 <= screenSize) return 0;
    return clamp(travel, Math.min(0, screenSize - centre - half), Math.max(0, half - centre));
}

function clampTranslation() {
    view.translateX = clampTravel(view.translateX, frame.left, frame.width, lightbox.clientWidth);
    view.translateY = clampTravel(view.translateY, frame.top, frame.height, lightbox.clientHeight);
}

function updateTransform() {
    const item = currentItem();
    if (item) {
        clampTranslation();
        item.style.transform = `translate(${view.translateX}px, ${view.translateY}px) scale(${view.scale})`;
    }

    zoomRange.value = view.scale;
    const percent = (view.scale - zoomRange.min) / (zoomRange.max - zoomRange.min);
    zoomFill.style.strokeDashoffset = 100 - (percent * 100);
}

function resetPan() {
    view.translateX = 0;
    view.translateY = 0;
}

// An item back to its fitted size is also back in the centre.
function setZoomed(isZoomed) {
    view.isZoomed = isZoomed;
    lightbox.classList.toggle('is-zoomed', isZoomed);
    zoomBtn.setAttribute('aria-pressed', String(isZoomed));
    if (!isZoomed) resetPan();
}

function resetView() {
    view.scale = 1;
    setZoomed(false);
    updateTransform();
}

function toggleZoom() {
    setZoomed(!view.isZoomed);
    view.scale = view.isZoomed ? BUTTON_ZOOM : 1;
    updateTransform();
}

function showControls() {
    lightbox.classList.remove('is-controls-hidden');
    clearTimeout(hideTimer);
    // A pointer brings the controls back by moving; a finger has no such
    // movement, so on touch devices the controls stay.
    if (isTouch()) return;
    hideTimer = setTimeout(() => {
        // Hiding would take the close button away from someone panning
        // a zoomed image or driving the viewer from the keyboard.
        if (view.isZoomed || keyboardDriven) return;
        lightbox.classList.add('is-controls-hidden');
    }, CONTROLS_HIDE_DELAY_MS);
}

function onPointerActivity() {
    keyboardDriven = false;
    showControls();
}

function placeItem(element) {
    stage.innerHTML = '';
    stage.appendChild(element);
    fitItem();
}

function showFailure(error) {
    const message = document.createElement('p');
    message.className = 'lightbox-error font-sketch';
    message.setAttribute('role', 'status');
    message.textContent = t('viewer_error');
    placeItem(message);
    setLoading(false);
    console.error('[portfolio] sheet could not be shown:', error);
}

function showPdf(url, altText, isStale) {
    const canvas = document.createElement('canvas');
    // A canvas has no alt: it is exposed as an image with a name.
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', altText);

    const controller = new AbortController();
    activeRender = controller;

    renderPdfPage(url, canvas, { signal: controller.signal }).then(drawn => {
        if (activeRender === controller) activeRender = null;
        if (!drawn || isStale()) {
            freeCanvas(canvas);
            return;
        }
        placeItem(canvas);
        setLoading(false);
    }).catch(error => {
        if (activeRender === controller) activeRender = null;
        freeCanvas(canvas);
        if (!isStale()) showFailure(error);
    });
}

// The sheets on either side are fetched ahead, so that the arrows answer at once.
function fetchNeighbours() {
    if (singleItem !== null || gallery.length < 2 || isConnectionConstrained()) return;
    [current + 1, current - 1 + gallery.length].forEach(index => {
        const { url } = gallery[index % gallery.length];
        if (!url.toLowerCase().endsWith('.pdf')) new Image().src = url;
    });
    if (nextGallery) new Image().src = nextGallery.firstUrl;
}

function showImage(url, altText, isStale) {
    const img = document.createElement('img');
    img.alt = altText;
    img.draggable = false;

    // Placed once its shape is known: it takes its final size straight away.
    const place = () => {
        if (isStale() || img.parentNode) return;
        placeItem(img);
        setLoading(false);
        fetchNeighbours();
    };
    img.onload = place;
    img.onerror = () => {
        if (!isStale()) showFailure(img.src);
    };
    img.src = url;
    if (img.complete && img.naturalWidth) place();
}

function showItem(index) {
    const isSingle = singleItem !== null;
    current = index;
    resetView();

    [dotsWrap, prevBtn, nextBtn].forEach(control => {
        control.style.display = isSingle ? 'none' : '';
    });
    nextGalleryBtn.hidden = isSingle || !nextGallery;
    if (!isSingle) dots.update(index);

    // A reopening during the closing fade must not be emptied by it.
    clearTimeout(clearTimer);
    clearStage();
    setLoading(true);

    const id = ++renderId;
    const isStale = () => id !== renderId;
    cancelActiveRender();

    const entry = isSingle ? singleItem : gallery[index];
    // A gallery item names a dictionary key; a single image brings its own text.
    const altText = (entry.altKey ? t(entry.altKey) : entry.title) || '';
    const isPdf = entry.url.toLowerCase().endsWith('.pdf');

    view.maxZoom = isPdf ? PDF_MAX_ZOOM : IMAGE_MAX_ZOOM;
    zoomRange.max = view.maxZoom;

    if (isPdf) showPdf(entry.url, altText, isStale);
    else showImage(entry.url, altText, isStale);

    showControls();
}

function showNext() {
    if (singleItem === null) showItem((current + 1) % gallery.length);
}

function showPrevious() {
    if (singleItem === null) showItem((current - 1 + gallery.length) % gallery.length);
}

// The viewer is modal: focus moves in on open, stays in while it is open,
// and goes back to where it was on close.
function takeFocus() {
    if (!lightbox.contains(document.activeElement)) focusBeforeOpen = document.activeElement;
    closeBtn.focus({ preventScroll: true });
}

function giveFocusBack() {
    const isGivenBack = restoreFocus(focusBeforeOpen);
    focusBeforeOpen = null;
    if (!isGivenBack && lightbox.contains(document.activeElement)) document.activeElement.blur();
}

function openViewer() {
    openedAt = performance.now();
    lightbox.setAttribute('aria-hidden', 'false');
    takeFocus();
    if (state.scroll) state.scroll.stop();
}

/**
 * Opens the viewer on one entry of a gallery.
 * @param {Array<{url: string, altKey: string}>} items
 * @param {number} index
 * @param {{firstUrl: string, open: () => void}|null} [following] the gallery offered at the bottom right
 */
export function openGallery(items, index, following = null) {
    // Opening on a missing entry would lock scrolling behind an empty viewer.
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
    gallery = items;
    nextGallery = following;
    singleItem = null;
    openViewer();
    dots.render(items.length);
    showItem(index);
}

/**
 * Opens the viewer on a lone image, without navigation.
 * @param {string} url
 * @param {string} title
 */
export function openSingleImage(url, title) {
    singleItem = { url, title };
    openViewer();
    showItem(0);
}

/**
 * Names the element that takes the focus back when the viewer closes.
 * @param {HTMLElement} element
 */
export function setReturnFocus(element) {
    focusBeforeOpen = element;
}

/** Closes the viewer and gives scrolling and focus back to the page. */
function closeLightbox() {
    lightbox.setAttribute('aria-hidden', 'true');
    resetView();
    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    }
    clearTimeout(hideTimer);
    // A render still in flight must not land in the closed viewer.
    ++renderId;
    cancelActiveRender();
    setLoading(false);
    // Emptied only once the closing fade has played.
    clearTimer = setTimeout(clearStage, MODAL_FADE_MS);
    if (state.scroll) state.scroll.start();
    giveFocusBack();
}

// A click on a button must not reach the backdrop, which closes.
function onButtonClick(selector, action) {
    lightbox.querySelector(selector).addEventListener('click', event => {
        event.stopPropagation();
        action();
    });
}

function bindZoomControls() {
    onButtonClick('.lightbox-zoom-toggle', toggleZoom);

    zoomRange.addEventListener('input', event => {
        view.scale = parseFloat(event.target.value);
        if (view.scale > 1 && !view.isZoomed) {
            setZoomed(true);
        } else if (view.scale === 1 && view.isZoomed) {
            // The zoomed state is kept until the slider is released: dropping
            // it here would hide the slider under the pointer, and the
            // release would land on the backdrop and close the viewer.
            resetPan();
        }
        updateTransform();
    });

    zoomRange.addEventListener('change', () => {
        if (view.scale <= 1 && view.isZoomed) {
            setZoomed(false);
            updateTransform();
        }
    });

    // A click on the slider must not reach the backdrop, which closes.
    zoomRange.parentNode.addEventListener('click', event => event.stopPropagation());
}

function bindFullscreenButton() {
    // Some browsers (iPhone Safari) have no element fullscreen at all: a
    // button that does nothing is worse than no button.
    if (!lightbox.requestFullscreen) {
        lightbox.querySelector('.lightbox-fullscreen').style.display = 'none';
        return;
    }

    onButtonClick('.lightbox-fullscreen', () => {
        if (!document.fullscreenElement) {
            lightbox.requestFullscreen().catch(error => console.error('[portfolio] full screen refused:', error));
        } else {
            document.exitFullscreen().catch(() => {});
        }
    });
}

function onKeydown(event) {
    if (!isLightboxOpen()) return;
    // Any key counts as activity, like a mouse move.
    keyboardDriven = true;
    showControls();
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'Tab') trapFocus(lightbox, event);
    // On the zoom slider the arrow keys already change the zoom.
    if (event.target !== zoomRange) {
        if (event.key === 'ArrowRight') showNext();
        else if (event.key === 'ArrowLeft') showPrevious();
    }
}

// A click outside the item closes; a click on the item zooms in.
function onBackdropClick(event) {
    if (performance.now() - openedAt < OPEN_CLICK_GUARD_MS) return;
    if (event.target === lightbox || event.target === stage) {
        closeLightbox();
    } else if (isItem(event.target)) {
        // On touch devices the natural gesture is the pinch, and a plain
        // tap must not zoom: click-to-zoom is for the mouse only.
        if (isTouch()) return;
        if (!view.isZoomed) toggleZoom();
    }
}

/**
 * Shows an element in the stage until the item itself has loaded.
 * @param {HTMLElement} element
 */
export function showPlaceholder(element) {
    stage.appendChild(element);
    fitItem();
}

/**
 * Turns the opening fade off while another animation stands in for it.
 * @param {boolean} isEnabled
 */
export function setFadeEnabled(isEnabled) {
    lightbox.classList.toggle('is-instant', !isEnabled);
}

/** Finds the viewer in the document and wires its controls, keys and gestures. */
export function initLightbox() {
    lightbox = document.getElementById('lightbox');
    stage = document.getElementById('lightbox-stage');
    closeBtn = lightbox.querySelector('.lightbox-close');
    prevBtn = lightbox.querySelector('.lightbox-arrow--prev');
    nextBtn = lightbox.querySelector('.lightbox-arrow--next');
    nextGalleryBtn = lightbox.querySelector('.lightbox-next-gallery');
    loader = document.getElementById('lightbox-loader');
    dotsWrap = lightbox.querySelector('.lightbox-dots');
    dots = createDots(dotsWrap, showItem);
    zoomBtn = lightbox.querySelector('.lightbox-zoom-toggle');
    zoomRange = lightbox.querySelector('#lightbox-zoom-range');
    zoomFill = lightbox.querySelector('#lightbox-zoom-fill');

    // The open/closed state lives in this attribute; it starts closed.
    lightbox.setAttribute('aria-hidden', 'true');

    lightbox.addEventListener('mousemove', onPointerActivity);
    lightbox.addEventListener('touchstart', onPointerActivity);

    onButtonClick('.lightbox-close', closeLightbox);
    onButtonClick('.lightbox-arrow--prev', showPrevious);
    onButtonClick('.lightbox-arrow--next', showNext);
    onButtonClick('.lightbox-next-gallery', () => nextGallery.open());
    bindZoomControls();
    bindFullscreenButton();
    document.addEventListener('keydown', onKeydown);
    lightbox.addEventListener('click', onBackdropClick);

    // A phone turned round, a window resized, full screen: the sheet is fitted again.
    new ResizeObserver(() => {
        if (!isLightboxOpen()) return;
        if (singleItem === null) dots.update(current);
        fitItem();
        updateTransform();
    }).observe(lightbox);

    initGestures({
        lightbox,
        stage,
        view,
        isOpen: isLightboxOpen,
        setZoomed,
        updateTransform,
        showNext,
        showPrevious,
    });

    // History navigation swaps the page underneath: a viewer left open
    // would cover the new page and keep scrolling locked.
    on(EVENTS.HISTORY_NAVIGATION, () => {
        if (isLightboxOpen()) closeLightbox();
    });

    // The diploma project is the only page with PDF sheets: fetch the
    // library ahead of the first opening. A failure here is retried when a
    // sheet is opened.
    on(EVENTS.PAGE_CHANGE, ({ to }) => {
        if (to === 'project-diploma') loadPdfJs().catch(() => {});
    });
}
