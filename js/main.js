/**
 * Entry point, bundled with everything it imports into build/site.js.
 *
 * The page is already on screen when this runs: the file served shows its own
 * page by itself. The features then start in a fixed order, in small slices.
 * The order matters: the language is applied before anything reads the text,
 * and the touch reveal starts after a page is active.
 */

import './unwrap-pages.js';
import { runInSlices } from './core/tasks.js';
import { resolveInitialLanguage, applyLanguage, initLanguageSwitcher } from './i18n/i18n.js';
import { initLightbox } from './lightbox/lightbox.js';
import { initLightboxTriggers } from './lightbox/triggers.js';
import { initFavicon } from './favicon.js';
import { startBackgroundPreload, watchMissingImages } from './page-images.js';
import { watchScrollbarWidth } from './page-scroll.js';
import { initHero } from './hero.js';
import { initPageLinks, showInitialPage, initHistory } from './router.js';
import { initMenu } from './menu.js';
import { initPaperCache, initNotebookLines } from './notebook.js';
import { initCarousels } from './carousel.js';
import { initSiteModel } from './site-model/index.js';
import { initWarmUp } from './warm-up.js';
import { initSketchFrames } from './sketch-frames.js';
import { initSketchIdle } from './sketch-idle.js';
import { initSketchbook } from './sketchbook.js';
import { initTouchReveal } from './touch-reveal.js';
import { initFilmPreviews } from './film-preview.js';
import { initKeyboardActivation } from './keyboard-activation.js';
import { initFloorDescent } from './floor-descent.js';
import { initBeforeAfter } from './before-after.js';
import { initPaterrMap } from './paterr-map.js';
import { initPaterrZoning } from './paterr-zoning.js';
import { initPaterrModels } from './paterr-models.js';
import { initCopyEmail, initContactForm } from './contact.js';

// Delayed so that the preload does not compete with the first display.
const PRELOAD_DELAY_MS = 2500;

// The host caps HTTP caching at ten minutes; the service worker keeps media
// on the visitor's device. Registered after load so that it does not
// compete with the first display.
function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const register = () => {
        navigator.serviceWorker.register('sw.js').catch(error => {
            // Harmless: the site works the same, without the long-lived cache.
            console.warn('[portfolio] long-lived cache unavailable:', error.message);
        });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
}

// The page is in its language: it can be seen (motion.css, "Before the first display").
function reveal() {
    document.documentElement.classList.remove('is-settling');
}

runInSlices([
    // iOS Safari only applies :active styles on a page that listens to touches.
    () => document.addEventListener('touchstart', () => {}, { passive: true }),
    () => applyLanguage(resolveInitialLanguage()),
    showInitialPage,
    reveal,
    watchMissingImages,
    initLanguageSwitcher,
    initMenu,
    initPageLinks,
    initHistory,
    initHero,
    initLightbox,
    initLightboxTriggers,
    initCarousels,
    initFilmPreviews,
    initNotebookLines,
    initPaperCache,
    initContactForm,
    initCopyEmail,
    initSiteModel,
    initSketchFrames,
    // After the frames: it watches the boiling lines they create.
    initSketchIdle,
    initSketchbook,
    initFloorDescent,
    initBeforeAfter,
    initPaterrMap,
    initPaterrZoning,
    initPaterrModels,
    initKeyboardActivation,
    watchScrollbarWidth,
    initTouchReveal,
    initWarmUp,
    initFavicon,
    registerServiceWorker,
    () => setTimeout(startBackgroundPreload, PRELOAD_DELAY_MS),
]);
