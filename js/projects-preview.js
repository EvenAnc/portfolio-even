/**
 * Projects preview on the home page: the top of the projects page, fading
 * into the dark, so that the visitor sees there is more and goes there.
 *
 * The cards are copied from the projects page at start-up: one source to
 * maintain. The whole preview is a single link (handled by the router), so
 * the copied cards are turned into plain boxes: a link cannot hold links.
 */

import { prefersReducedMotion } from './core/env.js';

// Part of the preview that must be in view before it rises in.
const REVEAL_THRESHOLD = 0.15;

function copyCards(source) {
    const copy = source.cloneNode(true);
    copy.removeAttribute('id');
    copy.classList.add('projects-patchwork--preview');

    copy.querySelectorAll('a.patchwork-item').forEach(link => {
        const box = document.createElement('div');
        box.className = link.className;
        while (link.firstChild) box.appendChild(link.firstChild);
        link.replaceWith(box);
    });

    // The red rectangles belong to the hover of each card on the projects
    // page; here the preview reacts as a whole, and a hidden rectangle would
    // still cost its trembling filter.
    copy.querySelectorAll('.sketch-rect-svg').forEach(svg => svg.remove());
    copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    copy.querySelectorAll('img').forEach(img => {
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('draggable', 'false');
    });
    return copy;
}

function revealWhenSeen(preview) {
    const homePage = document.getElementById('page-home');
    if (prefersReducedMotion() || !('IntersectionObserver' in window) || !homePage) {
        preview.classList.add('is-revealed');
        return;
    }
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        preview.classList.add('is-revealed');
        observer.disconnect();
    }, { root: homePage, threshold: REVEAL_THRESHOLD });
    observer.observe(preview);
}

/** Fills the preview with the project cards; must run before the language is applied. */
export function initProjectsPreview() {
    const preview = document.querySelector('.projects-preview');
    const windowEl = preview && preview.querySelector('.projects-preview-window');
    const source = document.querySelector('#page-projects .projects-patchwork');
    if (!windowEl || !source) return;

    windowEl.appendChild(copyCards(source));
    revealWhenSeen(preview);
}
