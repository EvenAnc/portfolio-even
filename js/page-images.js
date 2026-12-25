/**
 * Images of the pages: fetched and decoded ahead of the visitor, on the page
 * on display and on the one they are about to open.
 */

import { whenIdle, savesData, isConnectionConstrained } from './core/loading.js';

// Native lazy loading waits until an image is about to show, and inside the
// page box, which scrolls on its own, Firefox and Safari only start it when the
// image reaches the screen: online, it then appeared late (Firefox on a Mac,
// 14/12/2026). Each page now fetches its lazy images two screens ahead, and once
// the page is calm the rest one at a time, at low priority, so that they are
// ready before the visitor gets there without flooding the opening of the page.
// data-stay-lazy marks the hidden slides of the carousels, which sit beside the
// screen, clipped by their carousel: when a carousel nears, its next two slides
// come at once (it may start playing), the others last, with the slow fetching.
const IMAGE_LEAD = '200% 0px';
const SLIDES_AHEAD = 2;
const CALM_TIMEOUT_MS = 3000;
let imageWatcher = null;
let trickleRun = 0;

/** Fetches an image now, restarting a download the browser had deferred. */
function fetchNow(img) {
    // Once only: setting src again on an image already downloading would start it over.
    if (img.loading === 'eager') return;
    img.loading = 'eager';
    if (!img.complete || img.naturalWidth === 0) {
        const src = img.getAttribute('src');
        if (src) img.setAttribute('src', src);
    }
}

// Decoded ahead too: Firefox and Safari decode an image when it reaches the
// screen, and its place stays blank meanwhile.
function getReady(img) {
    fetchNow(img);
    img.decode().catch(() => {});
}

/** Fetches the images still lazy, one after the other, as long as they are wanted. */
function trickle(images, isWanted) {
    if (!isWanted()) return;
    const next = images.find(img => img.loading === 'lazy');
    if (!next) return;
    next.fetchPriority = 'low';
    fetchNow(next);
    const go = () => trickle(images, isWanted);
    if (next.complete) {
        setTimeout(go, 0);
        return;
    }
    next.addEventListener('load', go, { once: true });
    next.addEventListener('error', go, { once: true });
}

/**
 * Follows the images of the page on display.
 * @param {HTMLElement} pageEl
 */
export function watchPageImages(pageEl) {
    if (imageWatcher) imageWatcher.disconnect();
    // The still of a video has no lazy loading of its own: named here, it waits for its page to open.
    pageEl.querySelectorAll('video[data-poster]').forEach(video => {
        video.poster = video.dataset.poster;
        video.removeAttribute('data-poster');
    });
    const run = ++trickleRun;
    const images = [...pageEl.querySelectorAll('img[loading="lazy"]:not([data-stay-lazy])')];
    const slides = [...pageEl.querySelectorAll('img[loading="lazy"][data-stay-lazy]')];
    imageWatcher = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            imageWatcher.unobserve(entry.target);
            if (entry.target.tagName === 'IMG') getReady(entry.target);
            else [...entry.target.querySelectorAll('img[loading="lazy"][data-stay-lazy]')].slice(0, SLIDES_AHEAD).forEach(getReady);
        });
    }, { root: pageEl, rootMargin: IMAGE_LEAD });
    images.forEach(img => imageWatcher.observe(img));
    new Set(slides.map(img => img.closest('.carousel')).filter(Boolean)).forEach(carousel => imageWatcher.observe(carousel));
    // The rest is a comfort: not spent on a visitor who saves data or is on a slow connection.
    if (isConnectionConstrained()) return;
    // After the load event: an image switched to eager before it would hold that event back.
    const start = () => trickle([...images, ...slides], () => run === trickleRun);
    const whenCalm = () => whenIdle(start, CALM_TIMEOUT_MS, CALM_TIMEOUT_MS);
    if (document.readyState === 'complete') whenCalm();
    else window.addEventListener('load', whenCalm, { once: true });
}

// What shows first when a page opens.
const FIRST_IMAGES = 3;

function firstImagesOf(pageEl) {
    return [...pageEl.querySelectorAll('img:not([data-stay-lazy])')].slice(0, FIRST_IMAGES);
}

/**
 * Gets the first images of a page ready before it opens.
 * @param {string} pageId
 */
export function preparePage(pageId) {
    const pageEl = document.getElementById(`page-${pageId}`);
    if (pageEl && !savesData()) firstImagesOf(pageEl).forEach(getReady);
}

/** Shows the description of the images that never arrive: base.css hides it while they load. */
export function watchMissingImages() {
    document.addEventListener('error', event => {
        if (event.target.tagName === 'IMG') event.target.classList.add('is-missing');
    }, true);
    // Those that failed before this script ran.
    document.querySelectorAll('.page.is-active img').forEach(img => {
        if (img.currentSrc && img.complete && img.naturalWidth === 0) img.classList.add('is-missing');
    });
}

/** Once the first page is calm, fetches the first images of the others, one at a time. */
export function startBackgroundPreload() {
    if (isConnectionConstrained()) return;
    const waiting = [...document.querySelectorAll('.page:not(.is-active)')].flatMap(firstImagesOf);
    whenIdle(() => trickle(waiting, () => true), CALM_TIMEOUT_MS, 0);
}
