/**
 * Router: maps addresses to pages, runs the page transition and keeps
 * browser history in sync.
 *
 * Each page has its own address (/dessins), served by its own file, which
 * tools/build-pages.mjs writes from index.html. The former addresses, with a
 * fragment (/#dessins), still open their page.
 */

import { state, emit, EVENTS } from './core/state.js';
import { PAGE_SLUGS, pageOfSlug, opensElsewhere } from './core/addresses.js';
import { transition } from './core/motion.js';
import { whenIdle, isConnectionConstrained } from './core/loading.js';
import { updatePageMeta } from './i18n/i18n.js';
import { scrollPageTo, updateScrollbarWidth } from './page-scroll.js';
import { updateHeaderLogo, updateBackButton } from './header.js';
import { resetHero } from './hero.js';

// The contact block stops a little below the top edge of the page.
const CONTACT_SCROLL_MARGIN_PX = 40;
// Wait before gliding to the contact block on a direct opening: the page must be laid out.
const CONTACT_SCROLL_DELAY_ON_LOAD_MS = 300;

// Entry the display was last synchronised with by a history event (address
// plus contact mark). Reset whenever this module writes an entry itself.
let syncedEntry = null;

// Contact keeps the home address: the block belongs to the home page, and a
// link copied from there must be the home link. The entry is told apart by
// its state, which Back and Forward give back.
const CONTACT_STATE = { page: 'home', contact: true };

function isContactEntry() {
    return Boolean(history.state && history.state.contact);
}

function entryKey() {
    return `${location.href}|${isContactEntry() ? 'contact' : ''}`;
}

/**
 * Reads the current address.
 * @returns {string|null} a page id, 'contact', or null for an unknown address
 */
function pageFromAddress() {
    let name;
    try {
        name = decodeURIComponent(location.hash.replace(/^#/, '')).trim();
    } catch {
        // A malformed escape sequence (#%) is just another unknown address.
        return null;
    }
    if (name === 'contact') return 'contact';
    if (!name) name = location.pathname.split('/').pop().replace(/\.html$/, '');
    if (!name || name === 'index') return 'home';
    return pageOfSlug(name);
}

// The query string carries the language (?lang=en) and must survive
// navigation.
function urlForPage(pageId) {
    const folder = location.pathname.replace(/[^/]*$/, '');
    return `${folder}${PAGE_SLUGS[pageId]}${location.search}`;
}

// Contact is not a page: it is the last block of the home page.
function scrollToContact() {
    const contactEl = document.getElementById('home-contact');
    // On another page, or if the visitor has gone back meanwhile, there is nothing to reach.
    if (!contactEl || state.page !== 'home') return;
    scrollPageTo(document.getElementById('page-home'), contactEl.offsetTop - CONTACT_SCROLL_MARGIN_PX);
}

// Brings home in if needed, then glides once it is there. Never touches the
// history, so the caller decides whether this navigation adds an entry.
function revealContact() {
    if (state.page === 'home') {
        scrollToContact();
        return;
    }
    showPage('home', { updateHistory: false }).then(() => {
        if (isContactEntry()) scrollToContact();
    });
}

// Leaving the #contact entry for the plain home address stays on the same
// page, so the only thing left to undo is the scroll.
function scrollHomeToTop() {
    scrollPageTo(document.getElementById('page-home'), 0);
}

/**
 * Navigates to the contact block. One navigation, one history entry: the
 * contact entry, at the home address, stands for the whole move, including
 * the switch to the home page.
 */
export function goToContact() {
    if (!isContactEntry()) {
        recordHistoryEntry(CONTACT_STATE);
    }
    revealContact();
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
    if (isContactEntry()) recordHistoryEntry({ page: 'home' });
}

function recordHistoryEntry(entry) {
    history.pushState(entry, '', urlForPage(entry.page));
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
    if (pageId === 'home') resetHero();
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

// Decoded ahead too: Firefox and Safari decode an image when it reaches the
// screen, and its place stays blank meanwhile.
function getReady(img) {
    fetchNow(img);
    img.decode().catch(() => {});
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
    const start = () => trickle([...images, ...slides], run);
    const whenCalm = () => whenIdle(start, CALM_TIMEOUT_MS, CALM_TIMEOUT_MS);
    if (document.readyState === 'complete') whenCalm();
    else window.addEventListener('load', whenCalm, { once: true });
}

function settlePage(inEl, pageId) {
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

// Puts a page on display. Runs inside the transition, one frame after the
// navigation was asked: a later one may have taken over, and it alone counts.
function display(pageId) {
    if (pageId !== state.page) return;
    const outEl = document.querySelector('.page.is-active');
    const inEl = document.getElementById(`page-${pageId}`);
    updateBackButton(pageId);
    if (outEl !== inEl) {
        // Entrances are for the first page only (motion.css).
        document.documentElement.classList.add('has-moved');
        swapActivePage(outEl, inEl, pageId);
    }
    settlePage(inEl, pageId);
    if (outEl && outEl !== inEl) focusPage(inEl);
    emit(EVENTS.PAGE_SHOWN, { page: pageId });
}

/**
 * Displays a page.
 * @param {string} pageId
 * @param {object} [options]
 * @param {boolean} [options.updateHistory] false when following the history rather than adding to it
 * @returns {Promise<void>} settled once the page is in place
 */
export function showPage(pageId, { updateHistory = true } = {}) {
    if (pageId === state.page || !document.getElementById(`page-${pageId}`)) return Promise.resolve();

    state.page = pageId;
    updatePageMeta(pageId);
    emit(EVENTS.PAGE_CHANGE, { to: pageId });
    if (updateHistory) recordHistoryEntry({ page: pageId });
    return transition('is-changing-page', () => display(pageId));
}

/** Wires the skip link and the links between pages: every element of a page with a data-target. */
export function initPageLinks() {
    // Followed as a plain link, its fragment would be read as an unknown page address.
    document.querySelector('.skip-link')?.addEventListener('click', event => {
        event.preventDefault();
        const pageEl = document.querySelector('.page.is-active');
        if (pageEl) focusPage(pageEl);
    });
    document.querySelectorAll('.page [data-target]').forEach(link => {
        link.addEventListener('click', event => {
            if (opensElsewhere(event)) return;
            event.preventDefault();
            const targetPage = link.dataset.target;
            if (targetPage === 'contact') goToContact();
            else showPage(targetPage);
        });
    });
}

/**
 * Displays the page the address asks for; an unknown fragment falls back to
 * home. A #contact link shared before contact kept the home address still
 * leads to the contact block, and the address bar then shows the home one.
 */
export function showInitialPage() {
    const requestedPage = pageFromAddress();
    const isContact = requestedPage === 'contact';
    const pageId = isContact || !requestedPage ? 'home' : requestedPage;
    // The entry of the page shown replaces the landing one: an unknown
    // fragment also leaves the address bar.
    history.replaceState(isContact ? CONTACT_STATE : { page: pageId }, '', urlForPage(pageId));
    // Set here rather than in the markup: declared statically, it would hide the pages from
    // assistive technology even if this script never ran.
    document.querySelectorAll('.page').forEach(page => page.setAttribute('aria-hidden', String(page.id !== `page-${pageId}`)));
    // The file served already shows its page (tools/build-pages.mjs): nothing moves, except for
    // a former address (/#dessins).
    state.page = pageId;
    updatePageMeta(pageId);
    emit(EVENTS.PAGE_CHANGE, { to: pageId });
    display(pageId);
    if (isContact) setTimeout(scrollToContact, CONTACT_SCROLL_DELAY_ON_LOAD_MS);
}

// Brings the display in line with the address, without adding an entry.
function showAddress(targetPage) {
    // A #contact typed by hand becomes the contact entry at the home address.
    if (targetPage === 'contact') {
        history.replaceState(CONTACT_STATE, '', urlForPage('home'));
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
    if (targetPage === null) history.replaceState({ page: 'home' }, '', urlForPage('home'));
}

// Back, Forward and a fragment typed by hand all end here. A fragment
// change fires popstate and then hashchange for the same address: the
// second event finds the address already synchronised and does nothing.
function syncWithAddress() {
    if (entryKey() === syncedEntry) return;
    const targetPage = pageFromAddress();
    emit(EVENTS.HISTORY_NAVIGATION);
    showAddress(targetPage);
    syncedEntry = entryKey();
}

/** Follows the browser history: Back and Forward, and fragments typed by hand. */
export function initHistory() {
    window.addEventListener('popstate', syncWithAddress);
    window.addEventListener('hashchange', syncWithAddress);
}
