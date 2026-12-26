/**
 * PATERR level by level: the building in 3D, cut level after level. The block
 * is an ordinary part of the page and never takes the scroll (Even,
 * 02/12/2026: "it must not block the page"). The visitor goes down at their
 * own pace by dragging: on the image or along the rail with a mouse, along the
 * rail or sideways on the image with a finger, so that a vertical swipe on a
 * phone still scrolls the page. A pencilled hint says so until the first drag.
 * One image at a time, drawn whole on a canvas: never two blended (Even,
 * 01/12/2026).
 *
 * Second montage (26/12/2026): the view closes in on the building on the way
 * down, on a fixed axis, with more than twice the images. The descent follows
 * the hand softly instead of jumping from image to image, and settles by
 * itself on the best view of a level when it is let go close to one.
 */

import { prefersReducedMotion } from './core/env.js';
import { trapFocus, restoreFocus } from './core/dialog.js';
import { decodeImage } from './core/image-decoder.js';
import { ImageSequence } from './core/image-sequence.js';
import { createLevelPath } from './core/level-path.js';
import { onceVisible, savesData } from './core/loading.js';
import { clamp, easeInOut } from './core/math.js';
import { on, EVENTS } from './core/state.js';

// The images start loading when the block comes within this many screens.
const PRELOAD_SCREENS = 1.5;
// Keyboard steps on the dot, in images.
const PAGE_STEP = 10;
// Glide to a level: its duration grows with the way to go, so that the building
// can be seen on the way down.
const GLIDE_MIN_MS = 900;
const GLIDE_MS_PER_RAIL = 5200;
const GLIDE_MAX_MS = 2800;
// Time the image takes to catch up with the hand: long enough to go through
// every image in between, short enough not to feel late.
const FOLLOW_MS = 95;
// Below this share of the rail, the image has caught up.
const ARRIVED = 0.0004;
// A drag across the whole image covers this share of the rail.
const RAIL_PER_IMAGE_DRAG = 0.7;
// Let go in motion, the descent runs on for the way it would do in this time.
const THROW_MS = 160;
// Let go closer than this to the best view of a level (share of the rail), it settles there.
const MAGNET = 0.035;
// Share of the rail one wheel pixel moves, full screen.
const RAIL_PER_WHEEL_PIXEL = 0.00035;
const WHEEL_LINE_PX = 40;
// The first level has few images: a shorter stretch of the rail.
const FIRST_LEVEL_SHARE = 0.6;
// Still for this long, the image on show is replaced by its larger version.
const SHARPEN_AFTER_MS = 240;
// Still for this long, the image on show is drawn finely, and those on both sides are prepared.
const REST_AFTER_MS = 80;
const PHONE = '(max-width: 700px)';
// The nudge played once when the block comes into view: down a few images and
// back, so that the image itself shows that it moves.
const NUDGE_FRAMES = 22;
const NUDGE_GLIDE_MS = 800;
// From the start of the nudge to the start of its way back.
const NUDGE_BACK_MS = 1000;
// Its repeat, while the block stays in view and nobody has used it.
const NUDGE_EVERY_MS = 3500;
const KEY_STEPS = {
    ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: PAGE_STEP, PageUp: -PAGE_STEP,
};

// A pointer that moves less than this (px) between down and up is a click.
const TAP_SLOP = 6;
// In drawnFrom: the larger version is on show, not one of the run.
const SHARPENED = -2;

// The level reached: the last one whose first image is at or above the frame.
function markLevel(descent, frame) {
    let level = 0;
    descent.starts.forEach((start, index) => { if (start <= frame) level = index; });
    [descent.stops, descent.captions].forEach(items => {
        items.forEach((item, index) => item.classList.toggle('is-active', index === level));
    });
    // Screen readers announce the level, not only "37 of 442".
    descent.dot.setAttribute('aria-valuetext', descent.stops[level].textContent.trim());
}

// Fills the canvas with the middle of an image, whatever their proportions.
// The fine smoothing is for an image that stays: without a graphics card, it
// alone brought the descent down from 39 to 12 images per second (26/12/2026).
function paint(descent, image, smoothing = 'low') {
    const { canvas } = descent;
    descent.context.imageSmoothingQuality = smoothing;
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const width = canvas.width / scale;
    const height = canvas.height / scale;
    descent.context.drawImage(image, (image.width - width) / 2, (image.height - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
}

// Draws the wanted image or, while it is not ready, the closest one that is:
// the frame is never left empty.
function drawImage(descent) {
    const source = descent.images.closestTo(descent.frame);
    if (source < 0 || source === descent.drawnFrom) return;
    paint(descent, descent.images.imageAt(source));
    descent.drawnFrom = source;
}

// As many pixels as the screen shows, no more than the larger images have.
function fitCanvas(descent) {
    const { canvas, set } = descent;
    const width = Math.min(Math.round(canvas.clientWidth * window.devicePixelRatio), set.largeWidth || set.width);
    const height = Math.round(width * canvas.clientHeight / canvas.clientWidth);
    if (!width || (width === canvas.width && height === canvas.height)) return;
    canvas.width = width;
    canvas.height = height;
    descent.drawnFrom = -1;
    drawImage(descent);
    sharpenSoon(descent);
}

function rest(descent) {
    descent.images.rest();
    const image = descent.images.imageAt(descent.drawnFrom);
    if (image) paint(descent, image, 'high');
}

// Once still, the image on show gives way to its larger version, when the
// screen has more pixels than the light one.
function sharpenSoon(descent) {
    clearTimeout(descent.sharpenTimer);
    clearTimeout(descent.restTimer);
    descent.restTimer = setTimeout(() => rest(descent), REST_AFTER_MS);
    const { set, canvas, frame } = descent;
    if (!set.large || canvas.width <= set.width * 1.05 || savesData() || !descent.images.isLoading) return;
    descent.sharpenTimer = setTimeout(async () => {
        try {
            const response = await fetch(urlOf(set.large, frame));
            if (!response.ok) return;
            const image = await decodeImage(await response.blob());
            if (descent.frame === frame && descent.set === set) {
                paint(descent, image, 'high');
                descent.drawnFrom = SHARPENED;
            }
            image.close();
        } catch {
            // The light image stays.
        }
    }, SHARPEN_AFTER_MS);
}

function draw(descent) {
    descent.slider.style.setProperty('--at', String(descent.place));
    const last = descent.count - 1;
    const wanted = Math.round(descent.path.frameAt(descent.place) / descent.set.step) * descent.set.step;
    const frame = clamp(wanted, 0, last - (last % descent.set.step));
    if (frame === descent.shownFrame) return;
    descent.frame = frame;
    descent.images.moveTo(frame);
    drawImage(descent);
    descent.shownFrame = frame;
    descent.dot.setAttribute('aria-valuenow', String(frame + 1));
    markLevel(descent, frame);
    sharpenSoon(descent);
}

function setPlace(descent, place) {
    descent.place = clamp(place, 0, 1);
    draw(descent);
}

function urlOf(pattern, frame) {
    return pattern.replace('{n}', String(frame).padStart(3, '0'));
}

// The images made for this screen: whole ones, or lighter ones cropped square
// for a phone, one out of two.
function chooseSet({ dataset }) {
    const large = dataset.srcLarge;
    // On a phone, the larger image is cropped to its middle: a square as high as it is.
    if (window.matchMedia(PHONE).matches) {
        return { src: dataset.srcPhone, width: Number(dataset.widthPhone), large, largeWidth: Number(dataset.heightLarge), step: 2 };
    }
    return { src: dataset.src, width: Number(dataset.width), large, largeWidth: Number(dataset.widthLarge), step: 1 };
}

function useImages(descent) {
    const wasLoading = descent.images?.isLoading;
    descent.images?.close();
    const set = chooseSet(descent.root);
    descent.set = set;
    descent.root.classList.remove('is-ready');
    descent.shownFrame = -1;
    descent.drawnFrom = -1;
    descent.images = new ImageSequence(descent.count, frame => urlOf(set.src, frame), {
        onDecoded: () => { if (descent.drawnFrom !== SHARPENED) drawImage(descent); },
        onReady: () => descent.root.classList.add('is-ready'),
    }, set.step);
    if (wasLoading) descent.images.load();
    fitCanvas(descent);
}

function watchScreen(descent) {
    useImages(descent);
    window.matchMedia(PHONE).addEventListener('change', () => {
        useImages(descent);
        draw(descent);
    });
    new ResizeObserver(() => fitCanvas(descent)).observe(descent.canvas);
}

function halt(descent) {
    cancelAnimationFrame(descent.motionId);
    descent.isFollowing = false;
    descent.goal = descent.place;
}

// Follows the hand: the image goes through all the ones in between instead of
// jumping, and slows down as it catches up.
function follow(descent, goal) {
    descent.goal = clamp(goal, 0, 1);
    if (prefersReducedMotion()) {
        setPlace(descent, descent.goal);
        return;
    }
    if (descent.isFollowing) return;
    cancelAnimationFrame(descent.motionId);
    descent.isFollowing = true;
    let before = performance.now();
    const step = now => {
        const share = 1 - Math.exp(-Math.max(0, now - before) / FOLLOW_MS);
        before = now;
        const left = descent.goal - descent.place;
        const hasArrived = Math.abs(left) < ARRIVED;
        setPlace(descent, hasArrived ? descent.goal : descent.place + left * share);
        descent.isFollowing = !hasArrived;
        if (!hasArrived) descent.motionId = requestAnimationFrame(step);
    };
    descent.motionId = requestAnimationFrame(step);
}

// Moves to a place of the rail by itself, slow at both ends.
function glide(descent, target, duration) {
    halt(descent);
    const from = descent.place;
    if (prefersReducedMotion() || from === target) {
        setPlace(descent, target);
        return;
    }
    const time = duration ?? clamp(Math.abs(target - from) * GLIDE_MS_PER_RAIL, GLIDE_MIN_MS, GLIDE_MAX_MS);
    const start = performance.now();
    const step = now => {
        const t = clamp((now - start) / time, 0, 1);
        setPlace(descent, t < 1 ? from + (target - from) * easeInOut(t) : target);
        descent.goal = descent.place;
        if (t < 1) descent.motionId = requestAnimationFrame(step);
    };
    descent.motionId = requestAnimationFrame(step);
}

// One image forward or back, from the keyboard.
function stepBy(descent, frames) {
    const last = descent.count - 1;
    follow(descent, descent.path.placeOf(clamp(descent.frame + frames * descent.set.step, 0, last)));
}

// The first drag hides the hint for good.
function markUsed(descent) {
    if (descent.used) return;
    descent.used = true;
    descent.root.classList.add('is-used');
}

// The place under the pointer, along the rail: vertical on a computer,
// horizontal on a phone.
function placeOnRail(descent, event) {
    const box = descent.slider.getBoundingClientRect();
    return box.width > box.height
        ? (event.clientX - box.left) / box.width
        : (event.clientY - box.top) / box.height;
}

// Let go: runs on a little if the hand was moving, then settles on the best
// view of a level if one is close.
function release(descent, drag) {
    const elapsed = Math.max(1, performance.now() - drag.lastMove.time);
    const speed = elapsed > THROW_MS ? 0 : drag.speed;
    const goal = clamp(descent.goal + speed * THROW_MS, 0, 1);
    const view = descent.path.views.find(place => Math.abs(place - goal) < MAGNET);
    follow(descent, view ?? goal);
}

// Speed of the hand along the rail, smoothed over the last moves.
function measureSpeed(drag, place) {
    const time = performance.now();
    const elapsed = time - drag.lastMove.time;
    if (elapsed > 0) drag.speed = drag.speed * 0.5 + ((place - drag.lastMove.place) / elapsed) * 0.5;
    drag.lastMove = { time, place };
}

// Pointer drag on an element. toPlace(event, drag) gives the place to go to;
// onTap(event, drag) runs instead when the pointer is released without having
// moved (a click). drag holds where the press started: x, y, place and target.
function watchDrag(descent, element, toPlace, onTap) {
    let drag = null;
    element.addEventListener('pointerdown', event => {
        // The first finger leads: a second one neither takes the drag over nor ends it.
        if (event.button !== 0 || !event.isPrimary || event.target.closest('.floor-close')) return;
        halt(descent);
        const { place } = descent;
        // With pointer capture, pointerup is aimed at the captured element: what was pressed is kept here.
        drag = {
            x: event.clientX, y: event.clientY, place, id: event.pointerId, moved: false, target: event.target, speed: 0,
            lastMove: { time: performance.now(), place },
        };
        try {
            element.setPointerCapture(event.pointerId);
        } catch {
            // A pointer that is no longer active cannot be captured.
        }
        element.classList.add('is-dragging');
        descent.images.load();
        markUsed(descent);
        if (event.pointerType === 'mouse') event.preventDefault();
    });
    element.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > TAP_SLOP) drag.moved = true;
        if (!drag.moved) return;
        const place = toPlace(event, drag);
        measureSpeed(drag, place);
        follow(descent, place);
    });
    element.addEventListener('pointerup', event => {
        if (event.pointerId !== drag?.id) return;
        const pressed = drag;
        drag = null;
        element.classList.remove('is-dragging');
        if (pressed.moved) release(descent, pressed);
        else onTap(event, pressed);
    });
    element.addEventListener('pointercancel', event => {
        if (event.pointerId !== drag?.id) return;
        drag = null;
        element.classList.remove('is-dragging');
    });
}

// The arrow, clicked once: down to the next level, on its best view; from the
// last one, back up to the street.
function nextLevel(descent) {
    const next = descent.path.views.find(place => place > descent.place + 0.01);
    glide(descent, next ?? 0);
}

// A click on the image opens it full screen, larger (a larger version of each image takes over there):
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
        else if (event.key in KEY_STEPS) stepBy(descent, KEY_STEPS[event.key]);
        else return;
        event.preventDefault();
    });
    descent.frameEl.addEventListener('wheel', event => {
        if (!descent.zoomed) return;
        event.preventDefault();
        const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_LINE_PX;
        follow(descent, descent.goal + pixels * RAIL_PER_WHEEL_PIXEL);
    }, { passive: false });
    descent.closeBtn.addEventListener('click', () => toggleZoom(descent, false));
    on(EVENTS.HISTORY_NAVIGATION, () => toggleZoom(descent, false));
}

// On the image: down with a mouse, sideways with a finger (a vertical swipe
// stays a page scroll, touch-action: pan-y in the stylesheet).
function imageDrag(descent) {
    const frameBox = descent.frameEl;
    watchDrag(descent, frameBox, (event, drag) => {
        const box = frameBox.getBoundingClientRect();
        const along = event.pointerType === 'mouse' || descent.zoomed
            ? (event.clientY - drag.y) / box.height
            : (event.clientX - drag.x) / box.width;
        return clamp(drag.place + along * RAIL_PER_IMAGE_DRAG, 0, 1);
    }, () => {
        // On a phone the image already takes the whole width.
        if (descent.zoomed || !window.matchMedia(PHONE).matches) toggleZoom(descent);
    });
}

function watchKeys(descent) {
    descent.dot.addEventListener('keydown', event => {
        if (event.key === 'Home') glide(descent, 0);
        else if (event.key === 'End') glide(descent, 1);
        else if (event.key in KEY_STEPS) stepBy(descent, KEY_STEPS[event.key]);
        else return;
        event.preventDefault();
        markUsed(descent);
    });
}

// Each level runs from its first image to the first image of the next one (the
// last level to the last image): a small tick at each end of that stretch of
// the rail, the level name in its middle (Even, 02/12/2026).
function markStretches(descent) {
    const rail = descent.slider.querySelector('.floor-rail');
    descent.path.ends.forEach(place => {
        const tick = document.createElement('span');
        tick.className = 'floor-tick';
        tick.setAttribute('aria-hidden', 'true');
        tick.style.setProperty('--at', String(place));
        rail.after(tick);
    });
    descent.stops.forEach((stop, index) => stop.style.setProperty('--at', String(descent.path.names[index])));
}

// Nudges the image when the block is well in view, then every few seconds, to
// catch the eye, until the visitor touches it (Even, 03/12/2026).
function watchNudge(descent) {
    if (prefersReducedMotion()) return;
    let timer = 0;
    const nudge = () => {
        if (descent.used || descent.zoomed || !descent.images.hasRun(0, NUDGE_FRAMES)) return;
        glide(descent, descent.path.placeOf(NUDGE_FRAMES), NUDGE_GLIDE_MS);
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

// data-frame: first image of the level. data-view: the one that shows it best.
function readLevels(descent) {
    descent.starts = descent.stops.map(stop => Number(stop.dataset.frame));
    descent.path = createLevelPath(descent.stops.map((stop, index) => ({
        start: descent.starts[index], view: Number(stop.dataset.view), share: index ? 1 : FIRST_LEVEL_SHARE,
    })), descent.count - 1);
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
        images: null,
        set: null,
        slider: root.querySelector('.floor-slider'),
        dot: root.querySelector('.floor-dot'),
        stops: [...root.querySelectorAll('.floor-stop')],
        captions: [...root.querySelectorAll('.floor-caption-item')],
        frame: 0,
        shownFrame: -1,
        drawnFrom: -1,
        // Where the descent is along the rail (0 to 1), and where it is going.
        place: 0,
        goal: 0,
        motionId: 0,
        isFollowing: false,
        restTimer: 0,
        sharpenTimer: 0,
        used: false,
    };
    readLevels(descent);
    descent.dot.setAttribute('aria-valuemax', String(descent.count));
    markStretches(descent);
    descent.stops.forEach((stop, index) => {
        stop.addEventListener('click', () => {
            descent.images.load();
            markUsed(descent);
            glide(descent, descent.path.views[index]);
        });
    });
    watchDrag(descent, descent.slider, event => placeOnRail(descent, event), (event, pressed) => {
        if (pressed.target.closest('.floor-dot')) nextLevel(descent);
        else glide(descent, clamp(placeOnRail(descent, event), 0, 1));
    });
    watchZoomKeys(descent);
    imageDrag(descent);
    watchKeys(descent);
    // The name of the level, read by screen readers, changes with the language.
    on(EVENTS.LANGUAGE_CHANGE, () => markLevel(descent, descent.frame));
    onceVisible(root, () => descent.images.load(), { rootMargin: `${PRELOAD_SCREENS * 100}% 0px` });
    watchNudge(descent);
    watchScreen(descent);
}

export function initFloorDescent() {
    document.querySelectorAll('[data-floor-descent]').forEach(setupDescent);
}
