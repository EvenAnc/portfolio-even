/**
 * Lightbox: the full-screen viewer for drawings and PDF sheets. Handles
 * opening, closing, navigation, zoom controls, keyboard and focus.
 */

import { state, on, EVENTS } from '../core/state.js';
import { trapFocus, restoreFocus, MODAL_FADE_MS } from '../core/dialog.js';
import { isTouch } from '../core/env.js';
import { clamp } from '../core/math.js';
import { t } from '../i18n/i18n.js';
import { initGestures, isItem } from './gestures.js';
import { loadPdfJs, renderPdfPage } from './pdf-renderer.js';

// The second click of a double-click lands on the viewer that the first
// one just opened; it must neither close it nor zoom.
const OPEN_CLICK_GUARD_MS = 400;
const CONTROLS_HIDE_DELAY_MS = 2500;
const IMAGE_MAX_ZOOM = 4;
const PDF_MAX_ZOOM = 10;
const BUTTON_ZOOM = 2;

let lightbox = null;
let stage = null;
let counterEl = null;
let closeBtn = null;
let prevBtn = null;
let nextBtn = null;
let loader = null;
let dotsWrap = null;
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

let gallery = [];
let current = 0;
// A single image is shown without counter, dots or arrows.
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

// A zoomed image may travel only as far as it overflows the frame on
// each side, so it can never be dragged out of view.
function clampTranslation(item) {
    const maxX = Math.max(0, (item.offsetWidth * view.scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (item.offsetHeight * view.scale - stage.clientHeight) / 2);
    view.translateX = clamp(view.translateX, -maxX, maxX);
    view.translateY = clamp(view.translateY, -maxY, maxY);
}

function updateTransform() {
    const item = stage.querySelector('img, canvas');
    if (item) {
        clampTranslation(item);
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

function renderDots() {
    dotsWrap.innerHTML = '';
    gallery.forEach((item, index) => {
        const dot = document.createElement('span');
        dot.className = 'lightbox-dot';
        dot.addEventListener('click', event => {
            event.stopPropagation();
            showItem(index);
        });
        dotsWrap.appendChild(dot);
    });
}

function updateDots() {
    dotsWrap.querySelectorAll('.lightbox-dot').forEach((dot, index) => {
        dot.classList.toggle('is-active', index === current);
    });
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

function showImage(url, altText, isStale) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = altText;
    img.draggable = false;

    img.onload = () => {
        if (!isStale()) setLoading(false);
    };
    img.onerror = () => {
        if (!isStale()) showFailure(img.src);
    };

    placeItem(img);
}

function showItem(index) {
    const isSingle = singleItem !== null;
    current = index;
    resetView();

    [counterEl, dotsWrap, prevBtn, nextBtn].forEach(control => {
        control.style.display = isSingle ? 'none' : '';
    });
    if (!isSingle) {
        counterEl.textContent = `${index + 1} / ${gallery.length}`;
        updateDots();
    }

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
 */
export function openGallery(items, index) {
    // Opening on a missing entry would lock scrolling behind an empty viewer.
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
    gallery = items;
    singleItem = null;
    openViewer();
    renderDots();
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
    if (event.target === lightbox || event.target.classList.contains('lightbox-stage')) {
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
    counterEl = lightbox.querySelector('.lightbox-counter');
    closeBtn = lightbox.querySelector('.lightbox-close');
    prevBtn = lightbox.querySelector('.lightbox-arrow--prev');
    nextBtn = lightbox.querySelector('.lightbox-arrow--next');
    loader = document.getElementById('lightbox-loader');
    dotsWrap = lightbox.querySelector('.lightbox-dots');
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
    bindZoomControls();
    bindFullscreenButton();
    document.addEventListener('keydown', onKeydown);
    lightbox.addEventListener('click', onBackdropClick);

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
