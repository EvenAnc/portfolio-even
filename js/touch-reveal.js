/**
 * Touch reveal: on touch devices, plays on scroll the animations that a
 * pointer triggers on hover.
 */

import { TOUCH_MEDIA_QUERY } from './core/env.js';

// Must match the elements animated by the stylesheet: their extras (a sticker, a pin, a
// signature) drop in. The elements themselves are never hidden.
const REVEAL_SELECTOR = '.drawing-item, .notebook-section, .projects-shortcut';

// The element must be well inside the screen, not merely touching its
// bottom edge, where the eye is not looking yet.
const REVEAL_THRESHOLD = 0.35;
const REVEAL_ROOT_MARGIN = '0px 0px -12% 0px';

// Pages scroll inside their own box, not in the viewport: each page needs
// an observer rooted on itself, otherwise the margin above counts for nothing.
function observePage(page) {
    const observer = new IntersectionObserver(entries => {
        entries.filter(entry => entry.isIntersecting).forEach(({ target }) => {
            target.classList.add('is-in-view');
            // Once shown, an extra stays: it must not drop again at every pass.
            observer.unobserve(target);
        });
    }, { root: page, threshold: REVEAL_THRESHOLD, rootMargin: REVEAL_ROOT_MARGIN });
    page.querySelectorAll(REVEAL_SELECTOR).forEach(element => observer.observe(element));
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

/** Starts observing the pages on a touch device. */
export function initTouchReveal() {
    const touchQuery = window.matchMedia(TOUCH_MEDIA_QUERY);
    if (!touchQuery.matches) {
        startOnceTouch(touchQuery);
        return;
    }

    // Hidden pages have no size: their elements are seen once their page is shown.
    document.querySelectorAll('.page').forEach(observePage);
}
