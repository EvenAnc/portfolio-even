/**
 * Full-screen menu: opening, closing, and the navigation controls of the
 * header.
 */

import { opensElsewhere } from './core/addresses.js';
import { on, EVENTS } from './core/state.js';
import { trapFocus } from './core/dialog.js';
import { enter } from './core/motion.js';
import { showPage, goToContact, goHome } from './router.js';

let isMenuOpen = false;
let burger = null;
let menuOverlay = null;

function setMenuOpen(isOpen) {
    isMenuOpen = isOpen;
    // Focus must not stay on a link that is about to be hidden.
    if (!isOpen && menuOverlay.contains(document.activeElement)) burger.focus({ preventScroll: true });
    document.body.classList.toggle('is-menu-open', isOpen);
    menuOverlay.setAttribute('aria-hidden', String(!isOpen));
    burger.setAttribute('aria-expanded', String(isOpen));
}

function playOpeningAnimation() {
    enter(document.querySelectorAll('.menu-nav-item'), { translate: '0 24px', opacity: 0 }, { stagger: 30 });
    enter(document.querySelector('.menu-logo'), { translate: '-16px 0', opacity: 0 });
    enter(document.querySelector('.menu-scribble'), { rotate: '-8deg', opacity: 0 }, { delay: 120 });
}

function toggleMenu() {
    setMenuOpen(!isMenuOpen);
    if (isMenuOpen) playOpeningAnimation();
}

// The page changes at once, while the menu clears the screen.
function onMenuItemClick(event) {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    const page = event.currentTarget.dataset.target;
    setMenuOpen(false);
    if (page === 'contact') goToContact();
    else if (page === 'home') goHome();
    else showPage(page);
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
    // cover the new page.
    on(EVENTS.HISTORY_NAVIGATION, () => setMenuOpen(false));

    document.addEventListener('keydown', event => {
        if (!isMenuOpen) return;
        if (event.key === 'Escape') setMenuOpen(false);
        // The header stays above the menu, within reach.
        else if (event.key === 'Tab') trapFocus([document.querySelector('.site-header'), menuOverlay], event);
    });
}
