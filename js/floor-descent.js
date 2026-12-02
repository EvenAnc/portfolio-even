/**
 * PATERR floor by floor: the building in 3D, cut floor after floor. The
 * panel holds a tall track; while it scrolls past, the frame stays pinned and
 * shows the image matching the scroll position. One image at a time, drawn
 * whole on a canvas: never two blended (Even, 01/12/2026). The montage
 * itself was validated by Even on 02/12/2026 and is used as is.
 */

import { state } from './core/state.js';
import { prefersReducedMotion } from './core/env.js';

// The images start loading when the track comes within this many screens.
const PRELOAD_SCREENS = 1.5;

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function percent(frame, count) {
    return `${(100 * frame) / (count - 1)}%`;
}

function isReady(image) {
    return Boolean(image && image.complete && image.naturalWidth);
}

// Position of the track in its page, and the scroll distance over which the
// frame stays pinned.
function geometry(descent) {
    const trackBox = descent.root.getBoundingClientRect();
    const pageBox = descent.page.getBoundingClientRect();
    const run = Math.max(1, trackBox.height - descent.page.clientHeight);
    return { offset: trackBox.top - pageBox.top, run };
}

function frameAtScroll(descent) {
    const { offset, run } = geometry(descent);
    return Math.round(clamp(-offset / run, 0, 1) * (descent.count - 1));
}

// The floor reached: the last one whose first image is at or above the frame.
function markFloor(descent, frame) {
    let current = descent.stops[0];
    descent.stops.forEach(stop => { if (Number(stop.dataset.frame) <= frame) current = stop; });
    const currentFrame = current.dataset.frame;
    descent.stops.forEach(stop => stop.classList.toggle('is-active', stop === current));
    descent.captions.forEach(item => item.classList.toggle('is-active', item.dataset.frame === currentFrame));
}

// Draws the wanted image or, while it is still loading, the closest one above
// it already decoded: the frame is never left empty.
function draw(descent, force) {
    const frame = frameAtScroll(descent);
    if (frame === descent.shownFrame && !force) return;
    const { images, canvas } = descent;
    let source = frame;
    while (source > 0 && !isReady(images[source])) source -= 1;
    if (isReady(images[source])) descent.context.drawImage(images[source], 0, 0, canvas.width, canvas.height);
    descent.shownFrame = frame;
    descent.dot.style.top = percent(frame, descent.count);
    markFloor(descent, frame);
}

function onImageLoaded(descent, frame) {
    descent.loadedCount += 1;
    descent.loadingBar.style.transform = `scaleX(${1 - descent.loadedCount / descent.count})`;
    if (frame === 0 || frame <= descent.shownFrame) draw(descent, true);
}

// In order, from the top of the building down.
function loadImages(descent) {
    if (descent.images.length) return;
    for (let frame = 0; frame < descent.count; frame += 1) {
        const image = new Image();
        image.decoding = 'async';
        image.src = descent.pattern.replace('{n}', String(frame).padStart(3, '0'));
        image.decode().then(() => onImageLoaded(descent, frame), () => {});
        descent.images.push(image);
    }
}

function isNear(descent) {
    if (!descent.page.classList.contains('is-active')) return false;
    return geometry(descent).offset < descent.page.clientHeight * PRELOAD_SCREENS;
}

// Drawn straight from the scroll event: one drawImage, only when the image
// changes.
function onScroll(descent) {
    if (!descent.images.length && isNear(descent)) loadImages(descent);
    if (descent.images.length) draw(descent, false);
}

// A floor button scrolls to the image where that floor starts.
function goTo(descent, frame) {
    const { offset, run } = geometry(descent);
    const target = descent.page.scrollTop + offset + (run * frame) / (descent.count - 1);
    if (state.scroll) state.scroll.scrollTo(target);
    else descent.page.scrollTo({ top: target, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function watchApproach(descent) {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        loadImages(descent);
    }, { root: descent.page, rootMargin: `${PRELOAD_SCREENS * 100}% 0px` });
    observer.observe(descent.root);
}

/**
 * Wires one descent block.
 * @param {HTMLElement} root the [data-floor-descent] element
 */
function setupDescent(root) {
    const canvas = root.querySelector('.floor-canvas');
    const descent = {
        root,
        canvas,
        context: canvas.getContext('2d'),
        page: root.closest('.page'),
        count: Number(root.dataset.count),
        pattern: root.dataset.src,
        stops: [...root.querySelectorAll('.floor-stop')],
        captions: [...root.querySelectorAll('.floor-caption-item')],
        dot: root.querySelector('.floor-dot'),
        loadingBar: root.querySelector('.floor-loading'),
        images: [],
        loadedCount: 0,
        shownFrame: -1,
    };
    if (!descent.page || !descent.context) return;
    descent.stops.forEach(stop => {
        stop.style.top = percent(Number(stop.dataset.frame), descent.count);
        stop.addEventListener('click', () => goTo(descent, Number(stop.dataset.frame)));
    });
    descent.page.addEventListener('scroll', () => onScroll(descent), { passive: true });
    watchApproach(descent);
}

export function initFloorDescent() {
    document.querySelectorAll('[data-floor-descent]').forEach(setupDescent);
}
