/**
 * PATERR floor by floor: the building in 3D, cut floor after floor. The
 * panel holds a track a little taller than the screen; while it scrolls past,
 * the frame stays pinned and shows the image matching the scroll position.
 * The track stays short so that the page never feels stuck (Even, 02/12/2026):
 * finer control comes from dragging the red dot along the rail. One image at a
 * time, drawn whole on a canvas: never two blended (Even, 01/12/2026). The
 * montage itself was validated by Even on 02/12/2026 and is used as is.
 */

import { state } from './core/state.js';
import { prefersReducedMotion } from './core/env.js';

// The images start loading when the track comes within this many screens.
const PRELOAD_SCREENS = 1.5;
// Keyboard steps on the dot, in images.
const PAGE_STEP = 10;

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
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
    // Screen readers announce the floor, not only "37 of 144".
    descent.dot.setAttribute('aria-valuetext', current.textContent.trim());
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
    // On the slider: the dot and the red part of the rail both read it.
    descent.slider.style.setProperty('--at', String(frame / (descent.count - 1)));
    descent.dot.setAttribute('aria-valuenow', String(frame + 1));
    markFloor(descent, frame);
}

function onImageLoaded(descent, frame) {
    descent.loadedCount += 1;
    descent.loadingBar.style.transform = `scaleX(${1 - descent.loadedCount / descent.count})`;
    if (frame === 0 || frame <= descent.shownFrame) draw(descent, true);
}

// In order, from the street down.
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

// Scrolls the page to an image. Immediate while dragging, so that the dot
// stays under the pointer; smooth for a click on a floor name.
function goTo(descent, frame, smooth) {
    const { offset, run } = geometry(descent);
    const target = descent.page.scrollTop + offset + (run * frame) / (descent.count - 1);
    const animate = smooth && !prefersReducedMotion();
    if (state.scroll) state.scroll.scrollTo(target, { immediate: !animate });
    else descent.page.scrollTo({ top: target, behavior: animate ? 'smooth' : 'auto' });
    if (!animate) draw(descent, false);
}

// The image under the pointer, along the rail: vertical on a computer,
// horizontal on a phone.
function frameAtPointer(descent, event) {
    const box = descent.slider.getBoundingClientRect();
    const fraction = box.width > box.height
        ? (event.clientX - box.left) / box.width
        : (event.clientY - box.top) / box.height;
    return Math.round(clamp(fraction, 0, 1) * (descent.count - 1));
}

function watchDrag(descent) {
    const { slider } = descent;
    let dragging = false;
    slider.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        dragging = true;
        try {
            slider.setPointerCapture(event.pointerId);
        } catch {
            // A pointer that is no longer active cannot be captured: the drag still works
            // while the pointer stays over the rail.
        }
        slider.classList.add('is-dragging');
        loadImages(descent);
        goTo(descent, frameAtPointer(descent, event), false);
        event.preventDefault();
    });
    slider.addEventListener('pointermove', event => {
        if (dragging) goTo(descent, frameAtPointer(descent, event), false);
    });
    const stop = () => {
        dragging = false;
        slider.classList.remove('is-dragging');
    };
    slider.addEventListener('pointerup', stop);
    slider.addEventListener('pointercancel', stop);
}

const KEY_STEPS = {
    ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: PAGE_STEP, PageUp: -PAGE_STEP,
};

function watchKeys(descent) {
    descent.dot.addEventListener('keydown', event => {
        const last = descent.count - 1;
        const current = Math.max(0, descent.shownFrame);
        let frame;
        if (event.key === 'Home') frame = 0;
        else if (event.key === 'End') frame = last;
        else if (event.key in KEY_STEPS) frame = clamp(current + KEY_STEPS[event.key], 0, last);
        else return;
        event.preventDefault();
        goTo(descent, frame, false);
    });
}

// Each floor runs from its first image to the first image of the next one (the
// last floor to the last image): a small tick at each end of that stretch of
// the rail, the floor name in its middle (Even, 02/12/2026).
function markStretches(descent) {
    const last = descent.count - 1;
    const starts = descent.stops.map(stop => Number(stop.dataset.frame));
    const ends = [...starts.slice(1), last];
    const rail = descent.slider.querySelector('.floor-rail');
    [...starts, last].forEach(frame => {
        const tick = document.createElement('span');
        tick.className = 'floor-tick';
        tick.setAttribute('aria-hidden', 'true');
        tick.style.setProperty('--at', String(frame / last));
        rail.after(tick);
    });
    descent.stops.forEach((stop, index) => {
        stop.style.setProperty('--at', String((starts[index] + ends[index]) / 2 / last));
    });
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
        slider: root.querySelector('.floor-slider'),
        dot: root.querySelector('.floor-dot'),
        stops: [...root.querySelectorAll('.floor-stop')],
        captions: [...root.querySelectorAll('.floor-caption-item')],
        loadingBar: root.querySelector('.floor-loading'),
        images: [],
        loadedCount: 0,
        shownFrame: -1,
    };
    if (!descent.page || !descent.context) return;
    markStretches(descent);
    descent.stops.forEach(stop => {
        stop.addEventListener('click', () => goTo(descent, Number(stop.dataset.frame), true));
    });
    descent.page.addEventListener('scroll', () => onScroll(descent), { passive: true });
    watchDrag(descent);
    watchKeys(descent);
    watchApproach(descent);
}

export function initFloorDescent() {
    document.querySelectorAll('[data-floor-descent]').forEach(setupDescent);
}
