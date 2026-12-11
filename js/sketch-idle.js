/**
 * Boiling lines at rest off screen. The hand-drawn elements boil for ever
 * (sketch-wobble, base.css): three SVG filters swapped every 0.1s. Out of
 * sight the browser would still redo that work, so each one stops where it
 * is while it is away from the screen, and starts again before it comes
 * back into view. Nothing changes on screen.
 *
 * A new element given sketch-wobble belongs in this list.
 */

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
].join(', ');

// Starts again a little before the element shows, so that it is never seen still.
const MARGIN = '200px';

/** The elements whose animation one observed element stands for. */
function boilingParts(element) {
    return element.matches('.sketch-rect-svg') ? element.querySelectorAll('.sketch-rect-take') : [element];
}

/**
 * Pauses each boiling element while it is off screen. Until the observer
 * answers (or if it never does), everything keeps boiling as before.
 */
export function initSketchIdle() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            const state = entry.isIntersecting ? '' : 'paused';
            boilingParts(entry.target).forEach(part => { part.style.animationPlayState = state; });
        });
    }, { rootMargin: MARGIN });
    document.querySelectorAll(`${BOILING}, .sketch-rect-svg`).forEach(element => observer.observe(element));
}
