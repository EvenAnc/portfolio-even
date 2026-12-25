/**
 * Boiling lines: one clock for all of them, and rest off screen.
 *
 * The hand-drawn elements boil for ever: three takes (SVG filters, or bent
 * lines for the red frames) shown in turn every 0.1s. As CSS animations they
 * made the browser apply the filters again at every frame, even with nothing
 * to change: two thirds of the drawing time of a slow machine (25/12/2026).
 * A clock now gives the ones on screen their next take, ten times a second:
 * each is drawn once per take. It rests while the page scrolls, when the eye
 * cannot tell and the machine has better to do.
 *
 * The other endless animations (smooth ones) run on their own and stop while
 * they are away from the screen, through the class is-idle (base.css).
 *
 * A new element given the filter #sketch-1 belongs in BOILING; any other
 * element animated for ever belongs in MOVING.
 */

import { prefersReducedMotion } from './core/env.js';

const BOILING = [
    '.hero-logo',
    '.header-logo-text',
    '.menu-logo',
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

// Drawn three times over, one drawing showing per take (frame.css, carousel.css).
const REDRAWN = '.sketch-rect-svg, .is-flipbook';

const MOVING = [
    '.sticker-title',
    '.floor-chevrons svg',
    '.floor-hint svg',
    '.pm-pin-dot',
    '.site-model-rail-chevron',
    '.site-model-loader',
    '.scroll-line',
    '.patchwork-item--small .polaroid-img-wrap > svg',
    '.patchwork-item--small .polaroid-img-wrap > svg path',
    '.patchwork-item--small .polaroid-img-wrap .font-sketch',
].join(', ');

// The closing quote follows the scroll (quote-band.css), over the last screen of its page only.
const QUOTE_PARTS = '.quote-stage-pin, .quote-band-body, .quote-next';
// Woken a full screen ahead, so that it is in place when it shows.
const QUOTE_MARGIN = '100% 0px';

// Starts again a little before the element shows, so that it is never seen still.
const MARGIN = '200px';

// Three takes of 100 ms.
const TAKE_MS = 100;
const TAKES = 3;
// The lines boil again this long after the last scroll.
const SCROLL_REST_MS = 120;
// Elements of a window that covers the page: at rest while it is closed.
const WINDOWS = '#menu-overlay, #lightbox';

// The boiling elements on screen.
const boiling = new Set();
let clock = 0;
let take = 1;
let lastScrollAt = -Infinity;

function isShown(element) {
    const closed = element.closest(WINDOWS)?.getAttribute('aria-hidden') === 'true';
    // The red frames stay transparent until their drawing is hovered or touched.
    return !closed && !(element.matches('.sketch-rect-svg') && getComputedStyle(element).opacity === '0');
}

function nextTake() {
    if (document.hidden || prefersReducedMotion() || performance.now() - lastScrollAt < SCROLL_REST_MS) return;
    take = take % TAKES + 1;
    // Read first, then write: the page is laid out once.
    [...boiling].filter(isShown).forEach(element => {
        if (element.matches(REDRAWN)) element.dataset.take = take;
        else element.style.filter = `url("#sketch-${take}")`;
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

// Awake, the quote gives a layer of its own to half of the page above it (25/12/2026).
function watchQuote(stage) {
    const page = stage.closest('.page');
    new IntersectionObserver(entries => {
        const isNear = entries[entries.length - 1].isIntersecting;
        page.querySelectorAll(QUOTE_PARTS).forEach(part => part.classList.toggle('is-idle', !isNear));
    }, { root: page, rootMargin: QUOTE_MARGIN }).observe(stage);
}

/** Starts the clock and follows which elements are on screen. */
export function initSketchIdle() {
    // Captured: the pages scroll in their own box, and a scroll event does not bubble.
    document.addEventListener('scroll', () => { lastScrollAt = performance.now(); }, { passive: true, capture: true });
    document.querySelectorAll('.quote-stage').forEach(watchQuote);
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
    document.querySelectorAll('.sketch-frame-1').forEach(line => line.parentElement.classList.add('is-flipbook'));
    document.querySelectorAll(`${BOILING}, .is-flipbook, ${MOVING}`).forEach(element => observerFor(element.closest('.page')).observe(element));
}
