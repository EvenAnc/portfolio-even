/**
 * Animation helpers over the Web Animations API. Opacity and transforms only:
 * the browser runs those outside the page's own thread, at the rate of the
 * screen, whatever the page is doing meanwhile.
 *
 * Every animation ends on the style the stylesheet gives the element, and
 * leaves nothing behind.
 */

import { prefersReducedMotion } from './env.js';

/** Starts fast, settles gently: for whatever enters. */
export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

function toElements(targets) {
    if (!targets) return [];
    return targets instanceof Element ? [targets] : [...targets].filter(Boolean);
}

/**
 * Brings elements in, one after the other, from a starting style to their own.
 * @param {Element|NodeList|Array<Element|null>|null} targets
 * @param {Keyframe} from
 * @param {{duration?: number, delay?: number, stagger?: number}} [timing] in milliseconds
 */
export function enter(targets, from, { duration = 300, delay = 0, stagger = 0 } = {}) {
    if (prefersReducedMotion()) return;
    toElements(targets).forEach((element, index) => {
        element.animate([from, {}], { duration, delay: delay + index * stagger, easing: EASE_OUT, fill: 'backwards' });
    });
}

/**
 * Confirms a success: the element swells a little and settles.
 * @param {Element|null} element
 */
export function pulse(element) {
    if (!element || prefersReducedMotion()) return;
    element.animate(
        [{ scale: '1' }, { scale: '1.08', offset: 0.35 }, { scale: '0.98', offset: 0.7 }, { scale: '1' }],
        { duration: 340, easing: 'ease-out' },
    );
}

let running = null;

/**
 * Changes the page inside a view transition: what is there on both sides moves
 * from one place to the other, the rest cross-fades. Without view transitions,
 * or under reduced motion, the change simply happens.
 * @param {string} kind class set on the root while it runs, for the stylesheet (motion.css)
 * @param {() => void} change
 * @returns {Promise<void>} settled when it is over
 */
export function transition(kind, change) {
    if (!document.startViewTransition || prefersReducedMotion()) {
        change();
        return Promise.resolve();
    }
    const root = document.documentElement;
    // One at a time: the latest action wins, the one before jumps to its end.
    if (running) running.skipTransition();
    root.classList.add(kind);
    const current = document.startViewTransition(change);
    running = current;
    // Skipped is not a failure: the change itself has been made.
    current.ready.catch(() => {});
    return current.finished.catch(() => {}).finally(() => {
        if (running !== current) return;
        running = null;
        root.classList.remove(kind);
    });
}
