/**
 * Router: maps URL fragments to pages, runs the page transition and keeps
 * browser history in sync.
 *
 * Routing uses fragments (#dessins) rather than paths (/dessins): on a
 * static host a path would need a redirect through 404.html, with a flash
 * on every direct opening.
 */

import { state, emit, EVENTS } from './core/state.js';
import { prefersReducedMotion } from './core/env.js';
import { updatePageMeta } from './i18n/i18n.js';
import { destroyPageScroll, createPageScroll, updateScrollbarWidth } from './page-scroll.js';
import { updateHeaderLogo, updateBackButton } from './header.js';
import { resetHero, bindHeroScroll } from './hero.js';
import { isConnectionConstrained } from './preload.js';

// Page id -> URL fragment. The fragments are public addresses.
const PAGE_SLUGS = {
    'home': '',
    'projects': 'projets',
    'project-diploma': 'projet-diplome',
    'project-2': 'projet-paterr-suisse',
    'project-3': 'synthese-etudes',
    'project-4': 'projet-a-suivre',
    'drawings': 'dessins',
    'diploma': 'diplome',
    'hobbies': 'hobbies',
};

// Former addresses that may still be shared: they open their page, and the
// address bar then shows the current one.
const LEGACY_SLUGS = {
    'projet-03': 'project-3',
};

// A Map, not a plain object: fragments such as #constructor would otherwise
// resolve to members inherited from Object.prototype.
const SLUG_TO_PAGE = new Map([
    ...Object.entries(LEGACY_SLUGS),
    ...Object.entries(PAGE_SLUGS).filter(([, slug]) => slug).map(([id, slug]) => [slug, id]),
]);

const FADE_OUT_S = 0.35;
const FADE_IN_S = 0.55;
const FADE_IN_RISE_PX = 22;

// The contact block stops a little below the top edge of the page.
const CONTACT_SCROLL_MARGIN_PX = 40;
const CONTACT_SCROLL_DURATION_S = 1.2;
// Wait before scrolling to the contact block: when already on the home
// page, after a page transition, and on a direct opening.
const CONTACT_SCROLL_DELAY_MS = 100;
const CONTACT_SCROLL_DELAY_AFTER_TRANSITION_MS = 750;
const CONTACT_SCROLL_DELAY_ON_LOAD_MS = 600;
// Wait between a click on a "next page" arrow and the move to contact.
const CONTACT_LINK_DELAY_MS = 300;

// False until the landing entry is written: the first display replaces the
// current history entry instead of adding one.
let hasHistoryEntry = false;

// A reveal still pending belongs to a navigation that has been superseded:
// left alone, it would switch page or scroll after the visitor moved on.
let contactTimers = [];

// Fade of the page that is leaving, while it runs.
let fadeOut = null;

// Entry the display was last synchronised with by a history event (address
// plus contact mark). Reset whenever this module writes an entry itself.
let syncedEntry = null;

// Contact keeps the home address: the block belongs to the home page, and a
// link copied from there must be the home link. The entry is told apart by
// its state, { contact: true }, which Back and Forward give back.
function isContactEntry() {
    return Boolean(history.state && history.state.contact);
}

function entryKey() {
    return `${location.href}|${isContactEntry() ? 'contact' : ''}`;
}

/**
 * Reads the current fragment.
 * @returns {string|null} a page id, 'contact', or null for an unknown address
 */
export function pageFromHash() {
    let raw;
    try {
        raw = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
    } catch {
        // A malformed escape sequence (#%) is just another unknown address.
        return null;
    }
    if (!raw) return 'home';
    if (raw === 'contact') return 'contact';
    return SLUG_TO_PAGE.get(raw) || null;
}

// The query string carries the language (?lang=en) and must survive
// navigation.
function baseUrl() {
    return location.pathname + location.search;
}

function urlForPage(pageId) {
    const slug = PAGE_SLUGS[pageId];
    return slug ? `${baseUrl()}#${slug}` : baseUrl();
}

// For the pages that scroll natively: no glide under reduced motion.
function nativeScrollBehavior() {
    return prefersReducedMotion() ? 'auto' : 'smooth';
}

// Contact is not a page: it is the last block of the home page.
function scrollToContact() {
    const contactEl = document.getElementById('home-contact');
    // On another page the scroller would be asked to reach an element it
    // does not contain.
    if (!contactEl || state.page !== 'home') return;
    if (state.scroll) {
        state.scroll.scrollTo(contactEl, {
            offset: -CONTACT_SCROLL_MARGIN_PX,
            duration: CONTACT_SCROLL_DURATION_S,
        });
    } else {
        const homeEl = document.getElementById('page-home');
        if (homeEl) homeEl.scrollTo({ top: contactEl.offsetTop - CONTACT_SCROLL_MARGIN_PX, behavior: nativeScrollBehavior() });
    }
}

function cancelContactReveal() {
    contactTimers.forEach(clearTimeout);
    contactTimers = [];
}

// Brings home in if needed, then scrolls once its transition has settled.
// Never touches the history, so the caller decides whether this navigation
// adds an entry.
function revealContact(outerDelay = 0) {
    cancelContactReveal();
    const wasOnHome = state.page === 'home';
    contactTimers.push(setTimeout(() => {
        // The visitor may have gone back while the menu was closing.
        if (!isContactEntry()) return;
        if (state.page !== 'home') showPage('home', { updateHistory: false });
        const scrollDelay = wasOnHome ? CONTACT_SCROLL_DELAY_MS : CONTACT_SCROLL_DELAY_AFTER_TRANSITION_MS;
        contactTimers.push(setTimeout(scrollToContact, scrollDelay));
    }, outerDelay));
}

// Leaving the #contact entry for the plain home address stays on the same
// page, so the only thing left to undo is the scroll.
function scrollHomeToTop() {
    cancelContactReveal();
    if (state.scroll) {
        state.scroll.scrollTo(0);
    } else {
        const homeEl = document.getElementById('page-home');
        if (homeEl) homeEl.scrollTo({ top: 0, behavior: nativeScrollBehavior() });
    }
}

/**
 * Navigates to the contact block. One navigation, one history entry: the
 * contact entry, at the home address, stands for the whole move, including
 * the switch to the home page.
 * @param {number} [outerDelay] milliseconds to wait before moving
 */
export function goToContact(outerDelay) {
    if (!isContactEntry()) {
        history.pushState({ page: 'home', contact: true }, '', baseUrl());
        hasHistoryEntry = true;
        syncedEntry = null;
    }
    revealContact(outerDelay);
}

/**
 * The header logo and the home item of the menu. From another page they open
 * home; on home they bring it back to the top, leaving the contact entry.
 */
export function goHome() {
    if (state.page !== 'home') {
        showPage('home');
        return;
    }
    scrollHomeToTop();
    if (isContactEntry()) {
        history.pushState({ page: 'home' }, '', baseUrl());
        hasHistoryEntry = true;
        syncedEntry = null;
    }
}

// A navigation asked during the fade supersedes it: the fade stops and its
// completion never runs, so only the latest navigation activates a page.
function cancelFadeOut() {
    if (!fadeOut) return false;
    fadeOut.kill();
    fadeOut = null;
    return true;
}

function recordHistoryEntry(pageId) {
    const method = hasHistoryEntry ? 'pushState' : 'replaceState';
    history[method]({ page: pageId }, '', urlForPage(pageId));
    hasHistoryEntry = true;
    syncedEntry = null;
}

function swapActivePage(outEl, inEl, pageId) {
    if (outEl) {
        outEl.classList.remove('is-active');
        outEl.setAttribute('aria-hidden', 'true');
    }
    inEl.classList.add('is-active');
    inEl.setAttribute('aria-hidden', 'false');
    inEl.scrollTop = 0;
    resetHero(pageId);
}

// The hero follows the scroll position of the home page only.
function startPageScroll(pageEl, pageId) {
    createPageScroll(pageEl);
    if (pageId === 'home') bindHeroScroll(pageEl, state.scroll);
}

/**
 * Rebuilds the scroll of the page on display, after the motion preference
 * changed: smooth scrolling is only there for visitors who accept motion.
 */
export function refreshPageScroll() {
    const pageEl = document.querySelector('.page.is-active');
    if (!pageEl) return;
    destroyPageScroll();
    startPageScroll(pageEl, state.page);
}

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

/** Fetches the images still lazy, one after the other, until the page changes. */
function trickle(images, run) {
    if (run !== trickleRun) return;
    const next = images.find(img => img.loading === 'lazy');
    if (!next) return;
    next.fetchPriority = 'low';
    fetchNow(next);
    const go = () => trickle(images, run);
    if (next.complete) {
        setTimeout(go, 0);
        return;
    }
    next.addEventListener('load', go, { once: true });
    next.addEventListener('error', go, { once: true });
}

function watchPageImages(pageEl) {
    if (imageWatcher) imageWatcher.disconnect();
    const run = ++trickleRun;
    const images = [...pageEl.querySelectorAll('img[loading="lazy"]:not([data-stay-lazy])')];
    const slides = [...pageEl.querySelectorAll('img[loading="lazy"][data-stay-lazy]')];
    if (!('IntersectionObserver' in window)) {
        images.forEach(fetchNow);
        return;
    }
    imageWatcher = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            imageWatcher.unobserve(entry.target);
            if (entry.target.tagName === 'IMG') fetchNow(entry.target);
            else [...entry.target.querySelectorAll('img[loading="lazy"][data-stay-lazy]')].slice(0, SLIDES_AHEAD).forEach(fetchNow);
        });
    }, { root: pageEl, rootMargin: IMAGE_LEAD });
    images.forEach(img => imageWatcher.observe(img));
    new Set(slides.map(img => img.closest('.carousel')).filter(Boolean)).forEach(carousel => imageWatcher.observe(carousel));
    // The rest is a comfort: not spent on a visitor who saves data or is on a slow connection.
    if (isConnectionConstrained()) return;
    // After the load event: an image switched to eager before it would hold that event back.
    const start = () => trickle([...images, ...slides], run);
    const whenCalm = () => {
        if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: CALM_TIMEOUT_MS });
        else setTimeout(start, CALM_TIMEOUT_MS);
    };
    if (document.readyState === 'complete') whenCalm();
    else window.addEventListener('load', whenCalm, { once: true });
}

function settlePage(inEl, pageId) {
    startPageScroll(inEl, pageId);
    updateHeaderLogo(pageId);
    watchPageImages(inEl);
    updateScrollbarWidth();
}

// Pages scroll inside their own box: unless focus sits in the visible one,
// Space and PageDown scroll nothing after a navigation. Not done on the
// first display, where focus must stay at the top of the document.
function focusPage(pageEl) {
    if (!pageEl.hasAttribute('tabindex')) pageEl.setAttribute('tabindex', '-1');
    pageEl.focus({ preventScroll: true });
}

function fadeToPage(outEl, inEl, pageId) {
    fadeOut = gsap.to(outEl, {
        opacity: 0,
        duration: FADE_OUT_S,
        ease: 'power2.in',
        onComplete: () => {
            fadeOut = null;
            outEl.style.opacity = '';
            swapActivePage(outEl, inEl, pageId);

            gsap.fromTo(inEl,
                { opacity: 0, y: FADE_IN_RISE_PX },
                { opacity: 1, y: 0, duration: FADE_IN_S, ease: 'power3.out' },
            );

            settlePage(inEl, pageId);
            focusPage(inEl);
            emit(EVENTS.PAGE_SHOWN, { page: pageId });
        },
    });
}

/**
 * Displays a page.
 * @param {string} pageId
 * @param {object} [options]
 * @param {boolean} [options.animate] false swaps the pages at once
 * @param {boolean} [options.updateHistory] false when following the history rather than adding to it
 */
export function showPage(pageId, { animate = true, updateHistory = true } = {}) {
    if (pageId === state.page && animate) return;
    cancelContactReveal();

    const inEl = document.getElementById(`page-${pageId}`);
    if (!inEl) return;
    // The page on display: during a fade it is still the one that was
    // leaving, not the one state.page already names.
    const outEl = document.querySelector('.page.is-active');
    const wasFading = cancelFadeOut();

    const previousPage = state.page;
    state.page = pageId;
    updatePageMeta(pageId);
    emit(EVENTS.PAGE_CHANGE, { from: previousPage, to: pageId });

    if (updateHistory) recordHistoryEntry(pageId);

    updateBackButton(pageId);

    // The scroll instance belongs to the page that is leaving.
    destroyPageScroll();

    const isNavigation = animate && Boolean(outEl);
    if (isNavigation && !prefersReducedMotion()) {
        fadeToPage(outEl, inEl, pageId);
        return;
    }

    // First display, or a navigation under reduced motion: no fade.
    if (wasFading && outEl) outEl.style.opacity = '';
    swapActivePage(outEl, inEl, pageId);
    settlePage(inEl, pageId);
    if (isNavigation) focusPage(inEl);
    emit(EVENTS.PAGE_SHOWN, { page: pageId });
}

/** Hides every page; the router then reveals the one the address asks for. */
export function resetActivePages() {
    document.querySelectorAll('.page').forEach(page => {
        // Hidden state is set here rather than in the markup: declared
        // statically it would hide focusable content from assistive
        // technology even if this script never ran.
        page.setAttribute('aria-hidden', 'true');
        page.classList.remove('is-active');
    });
}

/** Wires the skip link, the "next page" arrows, the home shortcut, the project cards and the study overview links. */
export function initPageLinks() {
    // Followed as a plain link, its fragment would be read as an unknown page address.
    document.querySelector('.skip-link')?.addEventListener('click', event => {
        event.preventDefault();
        const pageEl = document.querySelector('.page.is-active');
        if (pageEl) focusPage(pageEl);
    });
    document.querySelectorAll('.page-next, .projects-shortcut, .projects-preview, .patchwork-item[data-target], .study-link[data-target], .study-cover[data-target]').forEach(link => {
        link.addEventListener('click', event => {
            event.preventDefault();
            const targetPage = link.dataset.target;
            if (targetPage === 'contact') {
                goToContact(CONTACT_LINK_DELAY_MS);
            } else if (targetPage) {
                showPage(targetPage);
            }
        });
    });
}

/**
 * Displays the page the address asks for; an unknown fragment falls back to
 * home. A #contact link shared before contact kept the home address still
 * leads to the contact block, and the address bar then shows the home one.
 */
export function showInitialPage() {
    const requestedPage = pageFromHash();
    const initialPage = (requestedPage && requestedPage !== 'contact') ? requestedPage : 'home';
    showPage(initialPage, { animate: false, updateHistory: requestedPage !== 'contact' });
    if (requestedPage === 'contact') {
        history.replaceState({ page: 'home', contact: true }, '', baseUrl());
    }
    // The landing entry now exists whichever branch ran: the next
    // navigation must add an entry, not overwrite this one.
    hasHistoryEntry = true;

    // An unknown fragment is also removed from the address bar.
    if (requestedPage === null) {
        history.replaceState({ page: 'home' }, '', baseUrl());
    }

    if (requestedPage === 'contact') {
        setTimeout(scrollToContact, CONTACT_SCROLL_DELAY_ON_LOAD_MS);
    }
}

// Brings the display in line with the address, without adding an entry.
function showAddress(targetPage) {
    // A #contact typed by hand becomes the contact entry at the home address.
    if (targetPage === 'contact') {
        history.replaceState({ page: 'home', contact: true }, '', baseUrl());
    }
    // An unknown fragment shows home and leaves the address bar.
    const pageId = targetPage === 'contact' ? 'home' : (targetPage || 'home');
    if (pageId === 'home' && isContactEntry()) {
        revealContact();
    } else if (pageId === 'home' && state.page === 'home') {
        scrollHomeToTop();
    } else {
        showPage(pageId, { updateHistory: false });
    }
    if (targetPage === null) history.replaceState({ page: 'home' }, '', baseUrl());
}

// Back, Forward and a fragment typed by hand all end here. A fragment
// change fires popstate and then hashchange for the same address: the
// second event finds the address already synchronised and does nothing.
function syncWithAddress() {
    if (entryKey() === syncedEntry) return;
    const targetPage = pageFromHash();
    emit(EVENTS.HISTORY_NAVIGATION, { from: state.page, to: targetPage });
    showAddress(targetPage);
    syncedEntry = entryKey();
}

/** Follows the browser history: Back and Forward, and fragments typed by hand. */
export function initHistory() {
    window.addEventListener('popstate', syncWithAddress);
    window.addEventListener('hashchange', syncWithAddress);
}
