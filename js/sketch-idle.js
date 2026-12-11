/**
 * Boiling lines at rest off screen. The hand-drawn elements boil for ever
 * (sketch-wobble, base.css): three SVG filters swapped every 0.1s. Out of
 * sight the browser would still redo that work, so each one stops where it
 * is while it is away from the screen, and starts again before it comes
 * back into view. Nothing changes on screen.
 *
 * A new element given sketch-wobble belongs in this list, and so does any
 * element animated for ever (audit 11/12/2026: 45 arrow strokes, 8 stickers,
 * chevrons and the map's ping kept running off screen on PATERR). The pause
 * is the class is-idle (base.css), which also reaches ::before and ::after.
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
    '.sketch-frame-1',
    '.sketch-frame-2',
    '.sketch-frame-3',
    '.sticker-title',
    '.floor-chevrons svg',
    '.floor-hint svg',
    '.pm-pin-dot',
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
            boilingParts(entry.target).forEach(part => part.classList.toggle('is-idle', !entry.isIntersecting));
        });
    }, { rootMargin: MARGIN });
    document.querySelectorAll(`${BOILING}, .sketch-rect-svg`).forEach(element => observer.observe(element));
}
