/**
 * Keyboard activation: makes click-only elements focusable and operable
 * from the keyboard.
 */

import { SECTION_TRIGGER_SELECTOR } from './lightbox/triggers.js';

const ACTIVATABLE_SELECTOR = [
    '#page-drawings .drawing-item .frame-wrap',
    '.carousel-slide .drawing-sheet-wrap',
    SECTION_TRIGGER_SELECTOR,
    '.lightbox-trigger',
].join(', ');

// The element keeps its markup and its look: it becomes focusable, is
// announced as a button and is activated by Enter or Space.
function makeKeyboardActivatable(element) {
    if (element.closest('a[href], button')) return;
    element.setAttribute('role', 'button');
    // Sheets of a carousel that are not on display stay out of the tab order.
    element.setAttribute('tabindex', element.closest('.carousel-slide:not(.is-active)') ? '-1' : '0');
    element.addEventListener('keydown', event => {
        if (event.target !== element || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        element.click();
    });
}

/** Makes every click-only element operable from the keyboard. */
export function initKeyboardActivation() {
    document.querySelectorAll(ACTIVATABLE_SELECTOR).forEach(makeKeyboardActivatable);
}
