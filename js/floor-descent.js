/**
 * PATERR level by level: the building in 3D, cut level after level. The block
 * is an ordinary part of the page and never takes the scroll (Even,
 * 02/12/2026: "it must not block the page"). The visitor goes down at their
 * own pace by dragging: on the image or along the rail with a mouse, along the
 * rail or sideways on the image with a finger, so that a vertical swipe on a
 * phone still scrolls the page. A pencilled hint says so until the first drag.
 * One image at a time, drawn whole on a canvas: never two blended (Even,
 * 01/12/2026). The montage itself was validated by Even on 02/12/2026.
 */

import { prefersReducedMotion } from './core/env.js';
import { trapFocus, restoreFocus } from './core/dialog.js';
import { onceVisible } from './core/loading.js';
import { clamp, easeInOut } from './core/math.js';
import { on, EVENTS } from './core/state.js';

// The images start loading when the block comes within this many screens.
const PRELOAD_SCREENS = 1.5;
// Images fetched and decoded at once: all 182 together froze the page for most of a second on a
// slow phone (22/12/2026).
const LOADS_AT_ONCE = 6;
// Keyboard steps on the dot, in images.
const PAGE_STEP = 10;
// Duration of the glide to a level name, in ms.
const GLIDE_MS = 650;
// The nudge played once when the block comes into view: down a few images and
// back, so that the image itself shows that it moves.
const NUDGE_FRAMES = 10;
const NUDGE_GLIDE_MS = 700;
// From the start of the nudge to the start of its way back.
const NUDGE_BACK_MS = 900;
// Its repeat, while the block stays in view and nobody has used it.
const NUDGE_EVERY_MS = 3500;
const KEY_STEPS = {
    ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: PAGE_STEP, PageUp: -PAGE_STEP,
};

// A pointer that moves less than this (px) between down and up is a click.
const TAP_SLOP = 6;

function isReady(image) {
    return Boolean(image && image.complete && image.naturalWidth);
}

// The level reached: the last one whose first image is at or above the frame.
function markLevel(descent, frame) {
    let level = 0;
    descent.starts.forEach((start, index) => { if (start <= frame) level = index; });
    [descent.stops, descent.captions].forEach(items => {
        items.forEach((item, index) => item.classList.toggle('is-active', index === level));
    });
    // Screen readers announce the level, not only "37 of 182".
    descent.dot.setAttribute('aria-valuetext', descent.stops[level].textContent.trim());
}

// Draws the wanted image or, while it is still loading, the closest one above
// it already decoded: the frame is never left empty.
function draw(descent, force) {
    const frame = descent.frame;
    if (frame === descent.shownFrame && !force) return;
    const { images, canvas } = descent;
    let source = frame;
    while (source > 0 && !isReady(images[source])) source -= 1;
    if (isReady(images[source])) {
        descent.context.drawImage(images[source], 0, 0, canvas.width, canvas.height);
        descent.drawnFrom = source;
    }
    descent.shownFrame = frame;
    descent.slider.style.setProperty('--at', String(frame / (descent.count - 1)));
    descent.dot.setAttribute('aria-valuenow', String(frame + 1));
    markLevel(descent, frame);
}

function setFrame(descent, frame) {
    descent.frame = clamp(Math.round(frame), 0, descent.count - 1);
    draw(descent, false);
}

// Loaded or failed: the bar reaches its end either way.
function onImageSettled(descent, frame) {
    descent.settledCount += 1;
    descent.loadingBar.style.transform = `scaleX(${1 - descent.settledCount / descent.count})`;
    // Closer to the wanted image than the one drawn meanwhile.
    if (frame <= descent.frame && frame > descent.drawnFrom) draw(descent, true);
}

// The image not asked for yet that is closest to the one on show, or -1.
function nextToLoad(descent) {
    let best = -1;
    descent.images.forEach((image, frame) => {
        if (!image && (best < 0 || Math.abs(frame - descent.frame) < Math.abs(best - descent.frame))) best = frame;
    });
    return best;
}

function loadNext(descent) {
    const frame = nextToLoad(descent);
    if (frame < 0) return;
    const image = new Image();
    descent.images[frame] = image;
    image.decoding = 'async';
    image.src = descent.pattern.replace('{n}', String(frame).padStart(3, '0'));
    image.decode().catch(() => {}).then(() => {
        onImageSettled(descent, frame);
        loadNext(descent);
    });
}

// A few at a time, from the image on show outwards: the street first.
function loadImages(descent) {
    if (descent.images.length) return;
    descent.images = new Array(descent.count).fill(null);
    for (let i = 0; i < LOADS_AT_ONCE; i += 1) loadNext(descent);
}

// Moves to an image over a short time, one image drawn per animation frame.
function glide(descent, target, duration = GLIDE_MS) {
    cancelAnimationFrame(descent.glideId);
    const from = descent.frame;
    if (prefersReducedMotion() || from === target) {
        setFrame(descent, target);
        return;
    }
    const start = performance.now();
    const step = now => {
        const t = clamp((now - start) / duration, 0, 1);
        setFrame(descent, from + (target - from) * easeInOut(t));
        if (t < 1) descent.glideId = requestAnimationFrame(step);
    };
    descent.glideId = requestAnimationFrame(step);
}

// The first drag hides the hint for good.
function markUsed(descent) {
    if (descent.used) return;
    descent.used = true;
    descent.root.classList.add('is-used');
}

// The image under the pointer, along the rail: vertical on a computer,
// horizontal on a phone.
function frameOnRail(descent, event) {
    const box = descent.slider.getBoundingClientRect();
    const fraction = box.width > box.height
        ? (event.clientX - box.left) / box.width
        : (event.clientY - box.top) / box.height;
    return fraction * (descent.count - 1);
}

// Pointer drag on an element. toFrame(event, drag) gives the image to show;
// onTap(event, drag) runs instead when the pointer is released without having
// moved (a click). drag holds where the press started: x, y, frame and target.
function watchDrag(descent, element, toFrame, onTap) {
    let drag = null;
    element.addEventListener('pointerdown', event => {
        // The first finger leads: a second one neither takes the drag over nor ends it.
        if (event.button !== 0 || !event.isPrimary || event.target.closest('.floor-close')) return;
        cancelAnimationFrame(descent.glideId);
        // With pointer capture, pointerup is aimed at the captured element: what was pressed is kept here.
        drag = { x: event.clientX, y: event.clientY, frame: descent.frame, id: event.pointerId, moved: false, target: event.target };
        try {
            element.setPointerCapture(event.pointerId);
        } catch {
            // A pointer that is no longer active cannot be captured.
        }
        element.classList.add('is-dragging');
        loadImages(descent);
        markUsed(descent);
        if (event.pointerType === 'mouse') event.preventDefault();
    });
    element.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > TAP_SLOP) drag.moved = true;
        if (drag.moved) setFrame(descent, toFrame(event, drag));
    });
    element.addEventListener('pointerup', event => {
        if (event.pointerId !== drag?.id) return;
        const pressed = drag;
        drag = null;
        element.classList.remove('is-dragging');
        if (!pressed.moved) onTap(event, pressed);
    });
    element.addEventListener('pointercancel', event => {
        if (event.pointerId !== drag?.id) return;
        drag = null;
        element.classList.remove('is-dragging');
    });
}

// The arrow, clicked once: down to the next tick of the rail (Even, 03/12/2026);
// from the last level, back up to the street.
function nextTick(descent) {
    const last = descent.count - 1;
    const next = [...descent.starts, last].find(frame => frame > descent.frame + 0.5);
    glide(descent, next === undefined ? 0 : next);
}

// A click on the image opens it full screen, larger (the montage is 1600 px wide):
// the frame moves into a fixed layer on the body and comes back on closing. The rail
// and the level names come along, in a column on the right, to slide down there too
// (Even, 03/12/2026: not only the wheel).
function toggleZoom(descent, open = !descent.zoomed) {
    if (open === descent.zoomed) return;
    descent.zoomed = open;
    const { frameEl } = descent;
    if (open) {
        descent.focusBeforeZoom = document.activeElement;
        descent.layer = document.createElement('div');
        descent.layer.className = 'floor-zoom';
        descent.layer.setAttribute('role', 'dialog');
        descent.layer.setAttribute('aria-modal', 'true');
        descent.layer.setAttribute('aria-label', descent.canvas.getAttribute('aria-label') || '');
        document.body.append(descent.layer);
        descent.layer.append(frameEl, descent.navEl);
        descent.closeBtn.hidden = false;
        descent.closeBtn.focus({ preventScroll: true });
    } else {
        descent.frameWrap.append(frameEl);
        descent.frameWrap.after(descent.navEl);
        descent.layer.remove();
        descent.layer = null;
        descent.closeBtn.hidden = true;
        restoreFocus(descent.focusBeforeZoom);
    }
}

// Full screen: the wheel and the arrow keys go down the building (the page under the
// layer cannot be reached anyway), Escape closes, Tab stays inside.
function watchZoomKeys(descent) {
    document.addEventListener('keydown', event => {
        // The dot has already answered its own keys.
        if (!descent.zoomed || event.defaultPrevented) return;
        if (event.key === 'Tab') {
            trapFocus(descent.layer, event);
            return;
        }
        if (event.key === 'Escape') toggleZoom(descent, false);
        else if (event.key in KEY_STEPS) setFrame(descent, descent.frame + KEY_STEPS[event.key]);
        else return;
        event.preventDefault();
    });
    descent.frameEl.addEventListener('wheel', event => {
        if (!descent.zoomed) return;
        event.preventDefault();
        setFrame(descent, descent.frame + Math.sign(event.deltaY) * Math.max(1, Math.round(Math.abs(event.deltaY) / 40)));
    }, { passive: false });
    descent.closeBtn.addEventListener('click', () => toggleZoom(descent, false));
    on(EVENTS.HISTORY_NAVIGATION, () => toggleZoom(descent, false));
}

// On the image: down with a mouse, sideways with a finger (a vertical swipe
// stays a page scroll, touch-action: pan-y in the stylesheet). A drag across
// the whole image goes from the street to the basement.
function imageDrag(descent) {
    const frameBox = descent.frameEl;
    watchDrag(descent, frameBox, (event, drag) => {
        const box = frameBox.getBoundingClientRect();
        const along = event.pointerType === 'mouse' || descent.zoomed
            ? (event.clientY - drag.y) / box.height
            : (event.clientX - drag.x) / box.width;
        return drag.frame + along * (descent.count - 1);
    }, () => toggleZoom(descent));
}

function watchKeys(descent) {
    descent.dot.addEventListener('keydown', event => {
        const last = descent.count - 1;
        let frame;
        if (event.key === 'Home') frame = 0;
        else if (event.key === 'End') frame = last;
        else if (event.key in KEY_STEPS) frame = descent.frame + KEY_STEPS[event.key];
        else return;
        event.preventDefault();
        markUsed(descent);
        setFrame(descent, frame);
    });
}

// Each level runs from its first image to the first image of the next one (the
// last level to the last image): a small tick at each end of that stretch of
// the rail, the level name in its middle (Even, 02/12/2026).
function markStretches(descent) {
    const last = descent.count - 1;
    const { starts } = descent;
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

// Nudges the image when the block is well in view, then every few seconds, to
// catch the eye, until the visitor touches it (Even, 03/12/2026).
function watchNudge(descent) {
    if (prefersReducedMotion()) return;
    let timer = 0;
    const nudge = () => {
        if (descent.used || descent.zoomed) return;
        glide(descent, NUDGE_FRAMES, NUDGE_GLIDE_MS);
        setTimeout(() => { if (!descent.used) glide(descent, 0, NUDGE_GLIDE_MS); }, NUDGE_BACK_MS);
    };
    const nudger = new IntersectionObserver(entries => {
        const seen = entries.some(entry => entry.isIntersecting);
        clearInterval(timer);
        if (!seen || descent.used) return;
        nudge();
        timer = setInterval(() => {
            if (descent.used) {
                clearInterval(timer);
                nudger.disconnect();
                return;
            }
            nudge();
        }, NUDGE_EVERY_MS);
    }, { root: descent.root.closest('.page'), threshold: 0.7 });
    nudger.observe(descent.frameEl);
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
        frameEl: root.querySelector('.floor-frame'),
        frameWrap: root.querySelector('.floor-frame-wrap'),
        navEl: root.querySelector('.floor-nav'),
        closeBtn: root.querySelector('.floor-close'),
        zoomed: false,
        layer: null,
        focusBeforeZoom: null,
        count: Number(root.dataset.count),
        pattern: root.dataset.src,
        slider: root.querySelector('.floor-slider'),
        dot: root.querySelector('.floor-dot'),
        stops: [...root.querySelectorAll('.floor-stop')],
        captions: [...root.querySelectorAll('.floor-caption-item')],
        loadingBar: root.querySelector('.floor-loading'),
        images: [],
        settledCount: 0,
        frame: 0,
        shownFrame: -1,
        drawnFrom: -1,
        glideId: 0,
        used: false,
    };
    // First image of each level.
    descent.starts = descent.stops.map(stop => Number(stop.dataset.frame));
    descent.dot.setAttribute('aria-valuemax', String(descent.count));
    markStretches(descent);
    descent.stops.forEach((stop, index) => {
        stop.addEventListener('click', () => {
            loadImages(descent);
            markUsed(descent);
            glide(descent, descent.starts[index]);
        });
    });
    watchDrag(descent, descent.slider, event => frameOnRail(descent, event), (event, pressed) => {
        if (pressed.target.closest('.floor-dot')) nextTick(descent);
        else glide(descent, frameOnRail(descent, event));
    });
    watchZoomKeys(descent);
    imageDrag(descent);
    watchKeys(descent);
    // The name of the level, read by screen readers, changes with the language.
    on(EVENTS.LANGUAGE_CHANGE, () => markLevel(descent, descent.frame));
    onceVisible(root, () => loadImages(descent), { rootMargin: `${PRELOAD_SCREENS * 100}% 0px` });
    watchNudge(descent);
}

export function initFloorDescent() {
    document.querySelectorAll('[data-floor-descent]').forEach(setupDescent);
}
