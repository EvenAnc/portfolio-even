/**
 * Lightbox triggers: wires the drawings, plan sheets, section cuts, study
 * overview sheets and lone images of the pages to the viewer.
 */

import { isTouch, prefersReducedMotion } from '../core/env.js';
import { openGallery, openSingleImage, setReturnFocus, showPlaceholder, setFadeEnabled } from './lightbox.js';

/** Section cuts of the diploma project, which open the viewer. */
export const SECTION_TRIGGER_SELECTOR = '[data-section-gallery] .section-stack-item';

// On touch devices a tap would open the viewer before the red frame had
// time to draw itself. The opening waits for the trace, which the
// stylesheet shortens to 0.4 s for touch: long enough to be seen, short
// enough for the tap not to feel ignored.
const TOUCH_TRACE_DELAY_MS = 460;

// Must match the view-transition rules of the stylesheet.
const BOARD_TRANSITION_NAME = 'open-sheet';

// Plays the trace of the red frame, then runs the action. With a mouse, or
// when the element has no frame to draw, nothing is delayed.
function traceFrameThen(element, action) {
    const frame = isTouch() ? element.closest('.frame-wrap') : null;
    if (!frame || !frame.querySelector('.sketch-rect-svg')) {
        action();
        return;
    }

    // A second tap during the animation must not open twice.
    if (frame.dataset.tracing) return;
    frame.dataset.tracing = '1';
    frame.classList.add('is-tracing');

    setTimeout(() => {
        frame.classList.remove('is-tracing');
        delete frame.dataset.tracing;
        // The page may have changed while the frame was being drawn.
        if (isOnActivePage(element)) action();
    }, TOUCH_TRACE_DELAY_MS);
}

// A copy of the thumbnail, already decoded, that stands in the viewer as
// the target of the movement until the PDF render replaces it.
function createPlaceholder(thumbnail) {
    const placeholder = thumbnail.cloneNode();
    placeholder.removeAttribute('id');
    placeholder.style.viewTransitionName = BOARD_TRANSITION_NAME;
    placeholder.style.maxWidth = '100%';
    placeholder.style.maxHeight = '100%';
    placeholder.style.objectFit = 'contain';
    // The thumbnail is cropped with a transform of its own.
    placeholder.style.transform = 'none';
    return placeholder;
}

// Grows the thumbnail from its place in the page up to the viewer with a
// view transition. Without view transitions, or when reduced motion is
// requested, the viewer opens normally.
function liftBoard(source, open) {
    const thumbnail = source.querySelector('img');

    if (!document.startViewTransition || !thumbnail || prefersReducedMotion()) {
        open();
        return;
    }

    let placeholder = null;
    thumbnail.style.viewTransitionName = BOARD_TRANSITION_NAME;

    const transition = document.startViewTransition(() => {
        // A transition name may be carried by one element at a time: the
        // old state is already captured, so the thumbnail can let go of it
        // before the placeholder takes it.
        thumbnail.style.viewTransitionName = '';

        open();

        // The viewer normally fades in; captured mid-fade it would still be
        // transparent. The transition is the animation, so the fade is
        // skipped while it runs.
        setFadeEnabled(false);

        placeholder = createPlaceholder(thumbnail);
        showPlaceholder(placeholder);
    });

    transition.finished.catch(() => {}).finally(() => {
        thumbnail.style.viewTransitionName = '';
        setFadeEnabled(true);
        if (placeholder) placeholder.style.viewTransitionName = '';
    });
}

function isOnActivePage(element) {
    const page = element.closest('.page');
    return !page || page.classList.contains('is-active');
}

function isOnHiddenSlide(element) {
    const slide = element.closest('.carousel-slide');
    return Boolean(slide) && !slide.classList.contains('is-active');
}

function openOnClick(trigger, gallery, index, following = null) {
    trigger.addEventListener('click', () => {
        if (isOnHiddenSlide(trigger) || !isOnActivePage(trigger)) return;
        traceFrameThen(trigger, () => openGallery(gallery, index, following));
    });
}

// Every gallery is read from the page, in document order. The alt key, not
// the text, so that the viewer follows the language in use when it opens.
function readGallery(images, urlOf) {
    return images.map(img => ({ url: urlOf(img), altKey: img.dataset.i18nAlt }));
}

// Drawings page: framed drawings and comic sheets make one gallery. Scoped to
// that page because other pages reuse .drawing-item for cards that have
// nothing to open.
function bindDrawings() {
    const items = [...document.querySelectorAll('#page-drawings .drawing-item, #page-drawings .carousel-slide')];
    const gallery = readGallery(items.map(item => item.querySelector('img')),
        img => img.getAttribute('src').replace(/\.webp$/, '@2x.webp'));
    items.forEach((item, index) => openOnClick(item.querySelector('.frame-wrap, .drawing-sheet-wrap'), gallery, index));
}

// Project pages and study overview: each carousel is a gallery of its own.
// data-pdf-url names the PDF of a plan, data-full the large file of an image.
function bindCarouselSheets() {
    document.querySelectorAll('.project-detail-page .carousel').forEach(carousel => {
        const images = [...carousel.querySelectorAll('.carousel-slide img[data-pdf-url], .carousel-slide img[data-full]')];
        const gallery = readGallery(images, img => img.dataset.pdfUrl || img.dataset.full);
        images.forEach((img, index) => openOnClick(img.closest('.drawing-sheet-wrap'), gallery, index));
    });
}

// PATERR boards (prints, tracing paper, sketch variants): every [data-full] item of a
// [data-gallery-group] opens that group as one gallery.
function readGroup(group) {
    // Carousel slides inside a group keep their own gallery.
    const items = [...group.querySelectorAll('[data-full]')].filter(item => !item.closest('.carousel'));
    const gallery = items.map(item => ({ url: item.dataset.full, altKey: item.dataset.i18nAria }));
    return { group, items, gallery, following: null };
}

function bindGroup({ items, gallery, following }) {
    items.forEach((item, index) => openOnClick(item, gallery, index, following));
}

function bindGalleryGroups() {
    [...document.querySelectorAll('[data-gallery-group]:not([data-models-pair])')].map(readGroup).forEach(bindGroup);
}

// PATERR models: the viewer goes from one model to the next, always from its first photo. The page
// follows underneath (paterr-models.js), so that closing the viewer leaves on the model just seen.
function bindModels() {
    document.querySelectorAll('[data-models-switch]').forEach(root => {
        const models = [...root.querySelectorAll('[data-models-pair]')].map(readGroup);
        models.forEach((model, index) => {
            const next = models[(index + 1) % models.length];
            model.following = {
                firstUrl: next.gallery[0].url,
                open: () => {
                    next.group.dispatchEvent(new CustomEvent('model-opened', { bubbles: true }));
                    openGallery(next.gallery, 0, next.following);
                    setReturnFocus(next.items[0]);
                },
            };
        });
        models.forEach(bindGroup);
    });
}

function bindSingleImages() {
    document.querySelectorAll('.lightbox-trigger').forEach(trigger => {
        trigger.addEventListener('click', () => {
            const src = trigger.getAttribute('src');
            const alt = trigger.getAttribute('alt');
            if (src) traceFrameThen(trigger, () => openSingleImage(src, alt));
        });
    });
}

// Section cuts of the diploma project: the sheet lifts off the page into
// the viewer.
function bindSections() {
    const items = [...document.querySelectorAll(SECTION_TRIGGER_SELECTOR)];
    const gallery = readGallery(items.map(item => item.querySelector('img')), img => img.dataset.pdfUrl);
    items.forEach((item, index) => {
        item.addEventListener('click', () => {
            traceFrameThen(item, () => liftBoard(item, () => openGallery(gallery, index)));
        });
    });
}

/** Wires every element of the pages that opens the viewer. */
export function initLightboxTriggers() {
    bindSections();
    bindDrawings();
    bindCarouselSheets();
    bindGalleryGroups();
    bindModels();
    bindSingleImages();
}
