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
import { savesData } from './core/loading.js';
import { initFilmPlayer, openFilm } from './film-player.js';

// Part of the frame that must be on screen for the preview to play.
const VISIBLE_THRESHOLD = 0.3;

const previews = [];

function canPlayAlone() {
    return !prefersReducedMotion() && !savesData();
}

function play(preview) {
    if (preview.isOpen || !preview.isVisible || document.hidden || !canPlayAlone()) return;
    const { video } = preview;
    // Starts on the image of the poster: the still simply comes to life.
    if (!video.getAttribute('src')) video.src = `${video.dataset.src}#t=${video.dataset.start}`;
    video.play().catch(() => {
        // Refused (power saving, autoplay settings): the poster stays.
    });
}

// The poster stays on top until the film really shows the image it starts on: before that, some
// browsers draw the black opening of the film, or nothing.
function showOnceRolling(video) {
    const check = () => {
        if (video.currentTime <= Number(video.dataset.start)) return;
        video.removeEventListener('timeupdate', check);
        video.classList.add('is-rolling');
    };
    video.addEventListener('timeupdate', check);
}

function pause(preview) {
    preview.video.pause();
}

function observe(preview) {
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            preview.isVisible = entry.isIntersecting;
            if (entry.isIntersecting) play(preview);
            else pause(preview);
        });
    }, { root: preview.page, threshold: VISIBLE_THRESHOLD });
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

/** Wires the film player and every preview that opens it. */
export function initFilmPreviews() {
    initFilmPlayer();
    document.querySelectorAll('.film-preview').forEach(element => {
        const video = element.querySelector('video[data-src]');
        if (!video) return;
        // Muted in script too: some browsers only trust the property.
        video.muted = true;
        const preview = { element, video, page: element.closest('.page'), isVisible: false, isOpen: false };
        previews.push(preview);
        showOnceRolling(video);
        // Goes round again after the black opening of the film: in a page, a black frame looks broken.
        video.addEventListener('ended', () => {
            video.currentTime = Number(video.dataset.loopFrom);
            play(preview);
        });
        element.addEventListener('click', () => openWhole(preview));
        observe(preview);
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
