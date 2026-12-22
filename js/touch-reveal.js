/**
 * Touch reveal: on touch devices, plays on scroll the animations that a
 * pointer triggers on hover.
 */

import { on, EVENTS } from './core/state.js';
import { TOUCH_MEDIA_QUERY } from './core/env.js';

// Must match the elements animated by the stylesheet.
const REVEAL_SELECTOR = [
    '.drawing-item',
    '.contact-block',
    '.form-field',
    '.notebook-section',
    '.projects-shortcut',
].join(', ');

// The element must be well inside the screen, not merely touching its
// bottom edge, where the eye is not looking yet.
const REVEAL_THRESHOLD = 0.35;
const REVEAL_ROOT_MARGIN = '0px 0px -12% 0px';
// The state is only dropped this far outside the screen. A reveal moves its element by up to 24px:
// with a single limit for both, an element resting on it showed and hid in a loop (22/12/2026).
const LEAVE_ROOT_MARGIN = '80px 0px';
// Scrolling past quickly cancels the reveal instead of flashing it;
// stopping lets it play in view, like a hover.
const REVEAL_DELAY_MS = 160;
// Left time for the initial layout to settle.
const INITIAL_OBSERVE_DELAY_MS = 300;
// Left time for the entrance of the page to be mostly played.
const PAGE_SHOWN_OBSERVE_DELAY_MS = 450;

// Pending reveal of each observed element.
const revealTimers = new WeakMap();

// Pages scroll inside their own box, not in the viewport: each page needs
// observers rooted on itself, otherwise the margins above count for nothing:
// one shows the elements, the other lets them go.
const pageObservers = new Map();

function scheduleReveal(element) {
    if (revealTimers.has(element)) return;
    revealTimers.set(element, setTimeout(() => {
        element.classList.add('is-in-view');
        revealTimers.delete(element);
    }, REVEAL_DELAY_MS));
}

function cancelPendingReveal(element) {
    if (!revealTimers.has(element)) return;
    clearTimeout(revealTimers.get(element));
    revealTimers.delete(element);
}

function observersForPage(page) {
    if (!pageObservers.has(page)) {
        const enter = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) scheduleReveal(entry.target);
                else cancelPendingReveal(entry.target);
            });
        }, { root: page, threshold: REVEAL_THRESHOLD, rootMargin: REVEAL_ROOT_MARGIN });
        const leave = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) entry.target.classList.remove('is-in-view');
            });
        }, { root: page, rootMargin: LEAVE_ROOT_MARGIN });
        pageObservers.set(page, [enter, leave]);
    }
    return pageObservers.get(page);
}

function observeInPage(page) {
    const observers = observersForPage(page);
    page.querySelectorAll(REVEAL_SELECTOR).forEach(element => {
        if (element.dataset.revealObserved) return;
        element.dataset.revealObserved = '1';
        observers.forEach(observer => observer.observe(element));
    });
}

// The mode can change along the way (a tablet whose keyboard is detached,
// a window moved to a touch screen): start then.
function startOnceTouch(touchQuery) {
    const retry = () => {
        if (!touchQuery.matches) return;
        touchQuery.removeEventListener('change', retry);
        initTouchReveal();
    };
    touchQuery.addEventListener('change', retry);
}

/** Starts observing the pages on a touch device; must run after a page is active. */
export function initTouchReveal() {
    const touchQuery = window.matchMedia(TOUCH_MEDIA_QUERY);
    if (!touchQuery.matches) {
        startOnceTouch(touchQuery);
        return;
    }

    const homePage = document.getElementById('page-home');
    if (homePage) {
        setTimeout(() => observeInPage(homePage), INITIAL_OBSERVE_DELAY_MS);
    }

    // A deep link activated its page before this subscription existed:
    // observe the page that is already active.
    const activePage = document.querySelector('.page.is-active');
    if (activePage && activePage !== homePage) {
        setTimeout(() => observeInPage(activePage), INITIAL_OBSERVE_DELAY_MS);
    }

    // Other pages are observed once they are shown.
    on(EVENTS.PAGE_SHOWN, ({ page }) => {
        if (page === 'home') return;
        const pageEl = document.getElementById(`page-${page}`);
        setTimeout(() => observeInPage(pageEl), PAGE_SHOWN_OBSERVE_DELAY_MS);
    });
}
