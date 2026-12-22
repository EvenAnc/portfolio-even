/**
 * What the modal windows (image viewer, film player, menu, PATERR full screens) share: the length of
 * their fade, and the focus, which stays inside while the window is open and
 * goes back to where it was on close.
 */

/** Fade of a window that opens or closes. Must match --dur-modal (base.css). */
export const MODAL_FADE_MS = 350;

/**
 * Keeps the Tab key inside a window.
 * @param {HTMLElement|HTMLElement[]} container the window, or its parts in the order of the document
 * @param {KeyboardEvent} event the Tab key press
 */
export function trapFocus(container, event) {
    const parts = [container].flat();
    const focusables = parts.flatMap(part => [...part.querySelectorAll('a[href], button, input, video, [tabindex="0"]')])
        .filter(element => element.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    let target = null;
    if (!parts.some(part => part.contains(active))) target = first;
    else if (event.shiftKey && active === first) target = last;
    else if (!event.shiftKey && active === last) target = first;
    if (!target) return;
    event.preventDefault();
    target.focus();
}

/**
 * Gives focus back to the element that had it before the window opened.
 * @param {Element|null} element
 * @returns {boolean} false when there is nothing to give it back to
 */
export function restoreFocus(element) {
    if (!element || element === document.body || !element.isConnected) return false;
    element.focus({ preventScroll: true });
    return true;
}
