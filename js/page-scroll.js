/**
 * Page scroll. Each page scrolls in its own box, natively: the browser moves
 * it outside the page's own thread, at the full rate of the screen, even while
 * a script is busy. Also publishes the measured width of the scrollbar.
 */

import { prefersReducedMotion } from './core/env.js';

const RESIZE_DEBOUNCE_MS = 150;

/**
 * Glides a page to a height, or jumps there under reduced motion.
 * @param {HTMLElement} pageEl
 * @param {number} top
 */
export function scrollPageTo(pageEl, top) {
    pageEl.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

// The stylesheets count on 0 until told otherwise.
let publishedScrollbarWidth = 0;

/**
 * Publishes the real scrollbar width as --scrollbar-width. Full-width blocks sized in
 * vw include the scrollbar of the page and would overflow by its width,
 * which varies: a few pixels on desktop, zero for overlay scrollbars.
 */
export function updateScrollbarWidth() {
    const page = document.querySelector('.page.is-active') || document.querySelector('.page');
    if (!page) return;
    const scrollbarWidth = Math.max(0, Math.round(page.offsetWidth - page.clientWidth));
    // Written on the root, it has the style of the whole document worked out again.
    if (scrollbarWidth === publishedScrollbarWidth) return;
    publishedScrollbarWidth = scrollbarWidth;
    document.documentElement.style.setProperty('--scrollbar-width', `${scrollbarWidth}px`);
}

/**
 * Keeps --scrollbar-width up to date. A ResizeObserver as well as the resize event: the
 * scrollbar can come and go without the window changing size (content
 * growing, images loading, device rotation).
 */
export function watchScrollbarWidth() {
    updateScrollbarWidth();
    const observer = new ResizeObserver(updateScrollbarWidth);
    document.querySelectorAll('.page').forEach(page => observer.observe(page));

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(updateScrollbarWidth, RESIZE_DEBOUNCE_MS);
    }, { passive: true });
}
