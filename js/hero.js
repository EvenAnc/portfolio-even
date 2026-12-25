/**
 * Home hero: its logo hands over to the header once the page has scrolled.
 * The entrance and the movement themselves belong to the stylesheet (home.css).
 */

import { state } from './core/state.js';

// Scroll distance past which the hero logo hands over to the header.
const LOGO_HANDOVER_SCROLL_PX = 120;

function setLogoInHeader(isInHeader) {
    document.getElementById('page-home').classList.toggle('is-scrolled', isInHeader);
    document.getElementById('header-logo')?.classList.toggle('is-visible', isInHeader || state.page !== 'home');
}

/** Puts the hero back in its resting state: the home page is about to show. */
export function resetHero() {
    setLogoInHeader(false);
}

/** Follows the scroll of the home page. */
export function initHero() {
    const homePage = document.getElementById('page-home');
    homePage.addEventListener('scroll', () => {
        const isInHeader = homePage.scrollTop > LOGO_HANDOVER_SCROLL_PX;
        if (state.page === 'home' && isInHeader !== homePage.classList.contains('is-scrolled')) setLogoInHeader(isInHeader);
    }, { passive: true });
}
