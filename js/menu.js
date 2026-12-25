/**
 * Full-screen menu: opening, closing, and the navigation controls of the
 * header.
 */

import { opensElsewhere } from './core/addresses.js';
import { on, EVENTS } from './core/state.js';
import { prefersReducedMotion } from './core/env.js';
import { trapFocus } from './core/dialog.js';
import { tweenFromTo } from './core/gsap-fallback.js';
import { showPage, goToContact, goHome } from './router.js';

// Wait between a click on a menu item and the page change. Deliberately
// shorter than the closing transition of the overlay (--dur-med, 0.55s):
// the page starts fading while the menu is still clearing the screen.
const MENU_CLOSE_MS = 420;

let isMenuOpen = false;
let burger = null;
let menuOverlay = null;
// Page change waiting for the menu to close.
let navigationTimer = null;

// The latest action wins: a page change still waiting is dropped.
function setMenuOpen(isOpen) {
    clearTimeout(navigationTimer);
    isMenuOpen = isOpen;
    // Focus must not stay on a link that is about to be hidden.
    if (!isOpen && menuOverlay.contains(document.activeElement)) burger.focus({ preventScroll: true });
    document.body.classList.toggle('is-menu-open', isOpen);
    menuOverlay.setAttribute('aria-hidden', String(!isOpen));
    burger.setAttribute('aria-expanded', String(isOpen));
}

function playOpeningAnimation() {
    tweenFromTo(document.querySelectorAll('.menu-nav-item'),
        { y: 40, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.55, stagger: 0.065, ease: 'power3.out', delay: 0.12 },
    );

    tweenFromTo(document.querySelector('.menu-logo'),
        { opacity: 0, x: -20 },
        { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out', delay: 0.05 },
    );
    tweenFromTo(document.querySelector('.menu-scribble'),
        { opacity: 0, rotate: -15 },
        { opacity: 0.35, rotate: -8, duration: 0.5, delay: 0.5 },
    );
}

function toggleMenu() {
    setMenuOpen(!isMenuOpen);
    if (isMenuOpen) playOpeningAnimation();
}

// Each item waits for the menu to close before the page changes.
function onMenuItemClick(event) {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    const page = event.currentTarget.dataset.target;
    setMenuOpen(false);

    // Under reduced motion the menu closes at once: nothing to wait for.
    const delay = prefersReducedMotion() ? 0 : MENU_CLOSE_MS;
    if (page === 'contact') {
        goToContact(delay);
    } else if (page === 'home') {
        navigationTimer = setTimeout(goHome, delay);
    } else {
        navigationTimer = setTimeout(() => showPage(page), delay);
    }
}

function bindHeaderControls() {
    document.getElementById('header-back-btn').addEventListener('click', () => {
        setMenuOpen(false);
        showPage('projects');
    });
    document.getElementById('header-logo').addEventListener('click', event => {
        event.preventDefault();
        setMenuOpen(false);
        goHome();
    });
}

/** Wires the burger button, the menu items, the header logo and the back button. */
export function initMenu() {
    burger = document.getElementById('burger-btn');
    menuOverlay = document.getElementById('menu-overlay');

    burger.addEventListener('click', toggleMenu);
    bindHeaderControls();

    document.querySelectorAll('.menu-nav-item').forEach(item => {
        item.addEventListener('click', onMenuItemClick);
    });

    // A click on the backdrop, outside links and buttons, closes the menu.
    menuOverlay.setAttribute('aria-hidden', 'true');
    menuOverlay.addEventListener('click', event => {
        if (!event.target.closest('a, button')) setMenuOpen(false);
    });

    // History navigation swaps the page underneath: a menu left open would
    // cover the new page, and a page change still waiting for the menu to
    // close would override the history.
    on(EVENTS.HISTORY_NAVIGATION, () => setMenuOpen(false));

    document.addEventListener('keydown', event => {
        if (!isMenuOpen) return;
        if (event.key === 'Escape') setMenuOpen(false);
        // The header stays above the menu, within reach.
        else if (event.key === 'Tab') trapFocus([document.querySelector('.site-header'), menuOverlay], event);
    });
}
