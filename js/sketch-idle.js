/**
 * Boiling lines: one clock for all of them, and rest off screen.
 *
 * The hand-drawn elements boil for ever: three takes (SVG filters, or bent
 * lines for the red frames) shown in turn every 0.1s. As running CSS
 * animations they made the browser go through the whole page at every frame,
 * even with nothing to change: 28 to 40 % of a slow phone's processor on a
 * page at rest (S24 Ultra slowed six times, 22/12/2026). The animations are
 * therefore paused in the stylesheet, and a clock moves the ones on screen
 * to their next take, ten times a second.
 *
 * The other endless animations (smooth ones) run on their own and stop while
 * they are away from the screen, through the class is-idle (base.css).
 *
 * A new element given sketch-wobble belongs in BOILING; any other element
 * animated for ever belongs in MOVING.
 */

import { prefersReducedMotion } from './core/env.js';

const BOILING = [
    '.hero-logo',
    '.header-logo-text',
    '.menu-logo',
    '.lightbox-logo',
    '.lightbox-zoom-track',
    '.footer-logo',
    '.page-next-arrow',
    '.diploma-cert-stamp',
    '.ref-arrow',
    '.map-pin-icon',
    '.site-model-pin-icon',
    '.projects-shortcut-kicker',
    '.projects-shortcut-hint-text',
    '.projects-shortcut-hint-arrow path:first-child',
    '.signature-arrow path:first-child',
    '.sketch-rect-svg',
].join(', ');

const MOVING = [
    '.sketch-frame-1',
    '.sketch-frame-2',
    '.sketch-frame-3',
    '.sticker-title',
    '.floor-chevrons svg',
    '.floor-hint svg',
    '.pm-pin-dot',
    '.site-model-rail-chevron',
    '.scroll-line',
    '.patchwork-item--small .polaroid-img-wrap > svg',
    '.patchwork-item--small .polaroid-img-wrap > svg path',
    '.patchwork-item--small .polaroid-img-wrap .font-sketch',
].join(', ');

// Starts again a little before the element shows, so that it is never seen still.
const MARGIN = '200px';

// Three takes of 100 ms: the 0.3 s of --sketch-timing (base.css).
const TAKE_MS = 100;
const TAKES = 3;
// Elements of a window that covers the page: at rest while it is closed.
const WINDOWS = '#menu-overlay, #lightbox';

// The boiling elements on screen.
const boiling = new Set();
let clock = 0;
let take = 0;

function isShown(element) {
    const closed = element.closest(WINDOWS)?.getAttribute('aria-hidden') === 'true';
    // The red frames stay transparent until their drawing is hovered or touched.
    return !closed && !(element.matches('.sketch-rect-svg') && getComputedStyle(element).opacity === '0');
}

// A paused animation shows the moment its negative delay points at: the
// middle of the take, away from the change between two takes.
function showTake(element, index) {
    element.style.animationDelay = `-${(TAKE_MS * (index % TAKES + 0.5)) / 1000}s`;
}

function nextTake() {
    if (document.hidden || prefersReducedMotion()) return;
    take = (take + 1) % TAKES;
    // Read first, then write: the page is laid out once.
    [...boiling].filter(isShown).forEach(element => {
        // The three bent lines of a frame each show during one take.
        if (element.matches('.sketch-rect-svg')) element.querySelectorAll('.sketch-rect-take').forEach((line, k) => showTake(line, take + k));
        else showTake(element, take);
    });
}

function setOnScreen(element, isOnScreen) {
    if (element.matches(MOVING)) {
        element.classList.toggle('is-idle', !isOnScreen);
        return;
    }
    if (isOnScreen) boiling.add(element);
    else boiling.delete(element);
    if (boiling.size && !clock) clock = setInterval(nextTake, TAKE_MS);
    if (!boiling.size && clock) {
        clearInterval(clock);
        clock = 0;
    }
}

/** Starts the clock and follows which elements are on screen. */
export function initSketchIdle() {
    // One observer per page: each page scrolls in its own box, and the margin only counts
    // from the box that scrolls. Elements outside the pages are observed from the window.
    const observers = new Map();
    const observerFor = page => {
        if (!observers.has(page)) {
            observers.set(page, new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    // An element moved out of its page is on show in a full-screen layer.
                    setOnScreen(entry.target, entry.isIntersecting || Boolean(page && !page.contains(entry.target)));
                });
            }, { root: page, rootMargin: MARGIN }));
        }
        return observers.get(page);
    };
    document.querySelectorAll(`${BOILING}, ${MOVING}`).forEach(element => observerFor(element.closest('.page')).observe(element));
}
