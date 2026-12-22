/**
 * Film player: the whole film, with its sound, from the beginning, over the
 * page. The heavy file is only asked for here, once the visitor wants it.
 *
 * The bar under the film is the site's own (play or pause, timeline, time,
 * full screen): the browser's bar could not be dragged on some phones
 * (Galaxy Z Fold, 08/12/2026). Arrow keys move 5 s, the space bar pauses.
 *
 * Playback starts inside the click, which is what lets a browser play sound;
 * as soon as the first frame plays it is held still until enough of the film
 * is loaded to play through without a stall, behind a loader in the site's
 * hand-drawn style. A browser that still refuses gets a "play" button.
 */

import { state, on, EVENTS } from './core/state.js';

// Seconds of film loaded ahead before playback starts.
const BUFFER_AHEAD_S = 12;
// Past this wait the film starts anyway: the browser keeps loading as it plays.
const BUFFER_TIMEOUT_MS = 20000;
// Below this measured connection speed (Mbit/s) the lighter film is chosen.
const SD_BELOW_MBPS = 8;
// Matches the closing fade of the stylesheet.
const CLOSING_FADE_MS = 350;
// Seconds moved by an arrow key, as on YouTube.
const KEY_STEP_S = 5;

let player = null;
let video = null;
let loader = null;
let percent = null;
let startBtn = null;
let focusBeforeOpen = null;
let onCloseCallback = null;
let waitTimer = null;
let clearTimer = null;
// True while the film is held on its first frame, waiting for its buffer.
let isBuffering = false;
let timeline = null;
let played = null;
let buffered = null;
let handle = null;
let timeLabel = null;
let isDragging = false;

/**
 * Picks the lighter file on a phone, a slow connection or a data saver.
 * @param {{hd: string, sd: string}} sources
 * @returns {string}
 */
function chooseSource(sources) {
    const connection = navigator.connection;
    // The 2K film needs about 7 Mbit/s; downlink is only known in Chromium.
    const isSlow = connection && (connection.saveData
        || /(^|-)2g|3g/.test(connection.effectiveType || '')
        || (connection.downlink > 0 && connection.downlink < SD_BELOW_MBPS));
    const isSmallScreen = Math.min(window.screen.width, window.screen.height) < 700;
    return (isSlow || isSmallScreen) ? sources.sd : sources.hd;
}

function bufferedAhead() {
    const now = video.currentTime;
    for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= now + 0.5 && video.buffered.end(i) >= now) {
            return video.buffered.end(i) - now;
        }
    }
    return 0;
}

function bufferTarget() {
    const duration = Number.isFinite(video.duration) ? video.duration : BUFFER_AHEAD_S;
    return Math.min(BUFFER_AHEAD_S, duration - video.currentTime);
}

function showLoader(mode) {
    loader.classList.toggle('is-visible', mode !== 'hidden');
    loader.classList.toggle('is-start', mode === 'start');
}

function updatePercent() {
    const value = Math.min(100, Math.round((bufferedAhead() / Math.max(bufferTarget(), 0.1)) * 100));
    percent.textContent = `${value} %`;
    return value;
}

function releaseFilm() {
    if (!isBuffering) return;
    isBuffering = false;
    clearTimeout(waitTimer);
    showLoader('hidden');
    video.play().catch(() => showLoader('start'));
}

function onProgress() {
    if (isBuffering && updatePercent() >= 100) releaseFilm();
}

// First frame played: hold it, unless the buffer is already full.
function onFirstPlaying() {
    video.removeEventListener('playing', onFirstPlaying);
    if (updatePercent() >= 100) {
        showLoader('hidden');
        return;
    }
    isBuffering = true;
    // The general 'playing' handler, registered first, has just hidden it.
    showLoader('loading');
    video.pause();
    video.currentTime = 0;
    waitTimer = setTimeout(releaseFilm, BUFFER_TIMEOUT_MS);
}

function onWaiting() {
    if (!isBuffering) showLoader('loading');
}

function onPlaying() {
    if (!isBuffering) showLoader('hidden');
}

function trapFocus(event) {
    const focusables = [...player.querySelectorAll('button, video')]
        .filter(element => element.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!player.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function filmDuration() {
    return Number.isFinite(video.duration) ? video.duration : 0;
}

/** Draws the bar: played part, loaded part, handle, time and slider values. */
function updateBar() {
    const duration = filmDuration();
    const ratio = duration ? Math.min(1, video.currentTime / duration) : 0;
    played.style.width = `${ratio * 100}%`;
    handle.style.left = `${ratio * 100}%`;
    let loadedEnd = 0;
    for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime + 0.5) loadedEnd = Math.max(loadedEnd, video.buffered.end(i));
    }
    buffered.style.width = duration ? `${Math.min(1, loadedEnd / duration) * 100}%` : '0';
    timeLabel.textContent = `${formatTime(video.currentTime)} / ${formatTime(duration)}`;
    timeline.setAttribute('aria-valuemax', String(Math.round(duration)));
    timeline.setAttribute('aria-valuenow', String(Math.round(video.currentTime)));
    timeline.setAttribute('aria-valuetext', formatTime(video.currentTime));
}

/** Moves the film to a time, ending any hold on the first frame. */
function seekTo(seconds) {
    const duration = filmDuration();
    if (!duration) return;
    video.currentTime = Math.min(Math.max(0, seconds), Math.max(0, duration - 0.05));
    updateBar();
}

function togglePlay() {
    if (isBuffering) {
        releaseFilm();
        return;
    }
    if (video.paused) {
        showLoader('hidden');
        video.play().catch(() => showLoader('start'));
    } else {
        video.pause();
    }
}

function toggleFullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    } else if (player.requestFullscreen) {
        player.requestFullscreen().catch(() => {});
    } else if (video.webkitEnterFullscreen) {
        // iPhone: only the video itself can fill the screen, with the system's own bar.
        video.webkitEnterFullscreen();
    }
}

function seekFromPointer(event) {
    const rect = timeline.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    seekTo(ratio * filmDuration());
}

function onKeydown(event) {
    if (!player.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
        closeFilm();
    } else if (event.key === 'Tab') {
        trapFocus(event);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        seekTo(video.currentTime + (event.key === 'ArrowRight' ? KEY_STEP_S : -KEY_STEP_S));
    } else if ((event.key === ' ' || event.key === 'k') && !(document.activeElement instanceof HTMLButtonElement)) {
        // A focused button answers the space bar itself.
        event.preventDefault();
        togglePlay();
    }
}

/**
 * Opens the player on a film.
 * @param {object} film
 * @param {{hd: string, sd: string}} film.sources
 * @param {string} [film.poster]
 * @param {() => void} [film.onClose] called once the player has closed
 */
export function openFilm({ sources, poster, onClose }) {
    if (!player) return;
    clearTimeout(clearTimer);
    onCloseCallback = onClose || null;
    focusBeforeOpen = document.activeElement;

    isBuffering = false;
    percent.textContent = '0 %';
    showLoader('loading');
    if (poster) video.poster = poster;
    else video.removeAttribute('poster');
    video.controls = false;
    video.muted = false;
    video.preload = 'auto';
    video.src = chooseSource(sources);

    player.inert = false;
    player.setAttribute('aria-hidden', 'false');
    player.classList.add('is-open');
    if (state.scroll) state.scroll.stop();
    document.body.style.overflow = 'hidden';
    player.querySelector('.film-player-close').focus({ preventScroll: true });

    video.addEventListener('playing', onFirstPlaying);
    // Asked inside the click: the only moment a browser allows sound.
    video.play().catch(() => {
        video.removeEventListener('playing', onFirstPlaying);
        showLoader('start');
    });
}

/** Closes the player, stops the download and gives the page back. */
export function closeFilm() {
    if (!player || !player.classList.contains('is-open')) return;
    isBuffering = false;
    clearTimeout(waitTimer);
    video.removeEventListener('playing', onFirstPlaying);
    video.pause();
    player.classList.remove('is-open');
    player.setAttribute('aria-hidden', 'true');
    player.inert = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (state.scroll) state.scroll.start();
    document.body.style.overflow = '';

    // Emptied once the fade has played: removing the source stops the download.
    clearTimer = setTimeout(() => {
        video.removeAttribute('src');
        video.load();
    }, CLOSING_FADE_MS);

    const target = focusBeforeOpen;
    focusBeforeOpen = null;
    if (target && target !== document.body && target.isConnected) target.focus({ preventScroll: true });

    const callback = onCloseCallback;
    onCloseCallback = null;
    if (callback) callback();
}

/** Wires the player that sits, hidden, at the end of the page. */
export function initFilmPlayer() {
    player = document.getElementById('film-player');
    if (!player) return;
    // Hidden and out of the tab order while closed. Set here rather than in
    // the markup, like the image viewer: declared statically, it would hide
    // the buttons for good if this script never ran.
    player.setAttribute('aria-hidden', 'true');
    player.inert = true;
    video = player.querySelector('.film-player-video');
    loader = player.querySelector('.film-player-loader');
    percent = player.querySelector('.film-player-loader-percent');
    startBtn = player.querySelector('.film-player-start');
    // Back or Forward changes the page underneath: the film must not stay over it.
    on(EVENTS.HISTORY_NAVIGATION, closeFilm);

    video.addEventListener('progress', onProgress);
    video.addEventListener('canplaythrough', () => { if (isBuffering) releaseFilm(); });
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('ended', () => { video.currentTime = 0; });

    timeline = player.querySelector('.film-player-timeline');
    played = player.querySelector('.film-player-played');
    buffered = player.querySelector('.film-player-buffered');
    handle = player.querySelector('.film-player-handle');
    timeLabel = player.querySelector('.film-player-time');
    ['timeupdate', 'progress', 'durationchange', 'loadedmetadata', 'seeked', 'emptied'].forEach(type => {
        video.addEventListener(type, () => { if (!isDragging) updateBar(); });
    });
    video.addEventListener('play', () => player.classList.add('is-playing'));
    video.addEventListener('pause', () => player.classList.remove('is-playing'));
    video.addEventListener('click', togglePlay);
    player.querySelector('.film-player-toggle').addEventListener('click', togglePlay);
    player.querySelector('.film-player-fullscreen').addEventListener('click', toggleFullscreen);

    // Timeline: a press jumps there, a drag follows the finger or the mouse.
    timeline.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        isDragging = true;
        timeline.classList.add('is-dragging');
        timeline.setPointerCapture(event.pointerId);
        seekFromPointer(event);
    });
    timeline.addEventListener('pointermove', event => {
        if (isDragging) seekFromPointer(event);
    });
    const endDrag = () => {
        isDragging = false;
        timeline.classList.remove('is-dragging');
        updateBar();
    };
    timeline.addEventListener('pointerup', endDrag);
    timeline.addEventListener('pointercancel', endDrag);
    timeline.addEventListener('keydown', event => {
        if (event.key === 'Home') seekTo(0);
        else if (event.key === 'End') seekTo(filmDuration());
        else return;
        event.preventDefault();
    });

    startBtn.addEventListener('click', () => {
        showLoader('hidden');
        video.play().catch(() => showLoader('start'));
    });
    player.querySelector('.film-player-close').addEventListener('click', closeFilm);
    // A click on the dark around the film closes it; a click on the film does not.
    player.addEventListener('click', event => {
        if (event.target === player || event.target.classList.contains('film-player-stage')) closeFilm();
    });
    document.addEventListener('keydown', onKeydown);
}
