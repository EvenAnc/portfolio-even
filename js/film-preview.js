/**
 * Film previews: a light, silent version of a film that plays by itself in
 * its frame while the frame is on screen, and pauses when it leaves, the tab
 * is hidden or the page changes. It resumes where it stopped, so a visitor
 * who comes back sees another part of the film.
 *
 * A click opens the whole film with its sound (film-player.js). Nothing is
 * downloaded before the frame comes near the screen; nothing plays by itself
 * for a visitor who asked for reduced motion or to save data.
 */

import { on, EVENTS } from './core/state.js';
import { prefersReducedMotion } from './core/env.js';
import { openFilm } from './film-player.js?v=20261208';

// Part of the frame that must be on screen for the preview to play.
const VISIBLE_THRESHOLD = 0.3;

const previews = [];

function savesData() {
    const connection = navigator.connection;
    return Boolean(connection && connection.saveData);
}

function canPlayAlone() {
    return !prefersReducedMotion() && !savesData();
}

function play(preview) {
    if (preview.isOpen || !preview.isVisible || document.hidden || !canPlayAlone()) return;
    const { video } = preview;
    if (!video.getAttribute('src')) video.src = video.dataset.src;
    video.play().catch(() => {
        // Refused (power saving, autoplay settings): the poster stays.
    });
}

function pause(preview) {
    if (!preview.video.paused) preview.video.pause();
}

function observe(preview) {
    const root = preview.element.closest('.page');
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            preview.isVisible = entry.isIntersecting;
            if (entry.isIntersecting) play(preview);
            else pause(preview);
        });
    }, { root, threshold: VISIBLE_THRESHOLD });
    observer.observe(preview.element);
}

function openWhole(preview) {
    const { element } = preview;
    preview.isOpen = true;
    pause(preview);
    openFilm({
        sources: { hd: element.dataset.filmHd, sd: element.dataset.filmSd },
        poster: element.dataset.filmPoster,
        onClose: () => {
            preview.isOpen = false;
            play(preview);
        },
    });
}

/** Wires every film preview of the site. */
export function initFilmPreviews() {
    document.querySelectorAll('.film-preview').forEach(element => {
        const video = element.querySelector('video[data-src]');
        if (!video) return;
        // Muted in script too: some browsers only trust the property.
        video.muted = true;
        const preview = { element, video, page: element.closest('.page'), isVisible: false, isOpen: false };
        previews.push(preview);
        element.addEventListener('click', () => openWhole(preview));
        if ('IntersectionObserver' in window) observe(preview);
    });

    document.addEventListener('visibilitychange', () => {
        previews.forEach(preview => (document.hidden ? pause(preview) : play(preview)));
    });

    // A page that leaves keeps its scroll box, so its observer may not
    // report the change: its previews are paused here, and resumed when the
    // page is shown again if they are still in view.
    on(EVENTS.PAGE_CHANGE, ({ to }) => {
        previews.forEach(preview => {
            if (preview.page && preview.page.id !== `page-${to}`) pause(preview);
        });
    });
    on(EVENTS.PAGE_SHOWN, ({ page }) => {
        previews.forEach(preview => {
            if (preview.page && preview.page.id === `page-${page}`) play(preview);
        });
    });
}
