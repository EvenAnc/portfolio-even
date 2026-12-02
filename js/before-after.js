/**
 * PATERR before / after (02/12/2026): an on-site photo and the Unreal render from the same camera,
 * stacked; a vertical bar slides between them. The bar is a native range input laid over the
 * images, so the mouse, a finger (horizontal drag only, the page still scrolls) and the keyboard
 * all work without extra code. --pos (0 to 100) is read by the stylesheet.
 */

function setupCompare(root) {
    const input = root.querySelector('.ba-range');
    if (!input) return;
    const show = () => root.style.setProperty('--pos', `${input.value}`);
    input.addEventListener('input', show);
    show();
}

/** Wires every [data-before-after] block of the pages. */
export function initBeforeAfter() {
    document.querySelectorAll('[data-before-after]').forEach(setupCompare);
}
