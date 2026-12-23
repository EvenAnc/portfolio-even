/**
 * Animation helpers: tweens that jump to their end state under reduced
 * motion, and a minimal stand-in for GSAP, installed only when the library
 * failed to load. The stand-in applies the end state of every animation at
 * once, so the site stays fully usable, just without transitions.
 */

import { gsapMissing, prefersReducedMotion } from './env.js';

// Tween settings, as opposed to the properties being animated.
// Without them a tween is a plain set.
const TWEEN_KEYS = ['duration', 'ease', 'delay', 'stagger', 'onComplete'];

// gsap.set would wait for a delay: the timing is removed, and the completion
// callback is run by hand.
function jumpToEnd(targets, vars) {
    const endState = { ...vars };
    TWEEN_KEYS.forEach(key => delete endState[key]);
    gsap.set(targets, endState);
    if (typeof vars.onComplete === 'function') vars.onComplete();
}

/**
 * gsap.to, or its end state at once under reduced motion.
 * @param {Element|NodeList|Array} targets
 * @param {object} vars
 */
export function tweenTo(targets, vars) {
    if (prefersReducedMotion()) jumpToEnd(targets, vars);
    else gsap.to(targets, vars);
}

/**
 * gsap.fromTo, or its end state at once under reduced motion.
 * @param {Element|NodeList|Array} targets
 * @param {object} from
 * @param {object} to
 */
export function tweenFromTo(targets, from, to) {
    if (prefersReducedMotion()) jumpToEnd(targets, to);
    else gsap.fromTo(targets, from, to);
}

/**
 * Ends the CSS transitions running on some elements. A stylesheet applied
 * after the first style pass starts the transitions of elements the earlier
 * sheets had already styled (WebKit, while the sheets arrive); a tween
 * created meanwhile would read a value caught in flight and keep it.
 * @param {Array<Element|null>} elements
 */
export function finishCssTransitions(elements) {
    if (typeof CSSTransition === 'undefined') return;
    elements.forEach(element => {
        if (!element || !element.getAnimations) return;
        element.getAnimations()
            .filter(animation => animation instanceof CSSTransition)
            .forEach(animation => animation.finish());
    });
}

const toPx = value => (typeof value === 'number' ? `${value}px` : value);

const TRANSFORMS = {
    x: value => `translateX(${toPx(value)})`,
    y: value => `translateY(${toPx(value)})`,
    scale: value => `scale(${value})`,
    rotate: value => `rotate(${value}deg)`,
};

function toElements(targets) {
    if (!targets) return [];
    if (targets instanceof Element) return [targets];
    if (targets.length !== undefined) return [...targets];
    return [];
}

function applyEndState(element, vars) {
    if (!element || !element.style) return;
    const transform = [];
    Object.keys(vars).forEach(key => {
        if (TWEEN_KEYS.includes(key)) return;
        const value = vars[key];
        if (key in TRANSFORMS) transform.push(TRANSFORMS[key](value));
        else if (key === 'opacity' || key === 'zIndex') element.style[key] = value;
        else if (key in element.style) element.style[key] = toPx(value);
    });
    if (transform.length) element.style.transform = transform.join(' ');
}

function applyVars(targets, vars = {}) {
    toElements(targets).forEach(element => applyEndState(element, vars));
    if (typeof vars.onComplete === 'function') {
        try {
            vars.onComplete();
        } catch (error) {
            console.error('[portfolio] animation callback failed:', error);
        }
    }
    return { kill() {} };
}

/**
 * Defines a global `gsap` that jumps to end states; does nothing when GSAP
 * loaded. Timelines and the ticker are missing on purpose: the features that
 * use them check gsapMissing first.
 */
export function installGsapFallback() {
    if (!gsapMissing) return;

    console.warn('[portfolio] GSAP unavailable: running without animations.');

    window.gsap = {
        to: applyVars,
        set: applyVars,
        fromTo: (targets, from, to) => applyVars(targets, to),
    };
}
