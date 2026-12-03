/**
 * PATERR before / after (02/12/2026): an on-site photo and the Unreal render from the same camera,
 * stacked; a slightly leaning pencil line with a red sticker slides between them. The control is a
 * native range input laid over the images, so the mouse, a finger (horizontal drag only, the page
 * still scrolls) and the keyboard all work without extra code. --pos (0 to 100) is read by the
 * stylesheet. When a block first comes into view, the line slides a little and back, so that it
 * shows it moves (Even: "qui fait comprendre qu'on glisse").
 */

import { prefersReducedMotion } from './core/env.js';

const NUDGE = [50, 36, 50];
const NUDGE_MS = 1100;

function nudge(root, input, show) {
    const start = performance.now();
    const step = now => {
        if (root.dataset.touched) return;
        const k = Math.min(1, (now - start) / NUDGE_MS);
        const half = k < 0.5 ? k * 2 : (k - 0.5) * 2;
        const from = k < 0.5 ? NUDGE[0] : NUDGE[1];
        const to = k < 0.5 ? NUDGE[1] : NUDGE[2];
        const eased = half < 0.5 ? 2 * half * half : 1 - ((-2 * half + 2) ** 2) / 2;
        input.value = String(from + (to - from) * eased);
        show();
        if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function setupCompare(root) {
    const input = root.querySelector('.ba-range');
    if (!input) return;
    const show = () => root.style.setProperty('--pos', `${input.value}`);
    input.addEventListener('input', () => {
        root.dataset.touched = '1';
        show();
    });
    show();
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        nudge(root, input, show);
    }, { root: root.closest('.page'), threshold: 0.75 });
    observer.observe(root);
}

/** Wires every [data-before-after] block of the pages. */
export function initBeforeAfter() {
    document.querySelectorAll('[data-before-after]').forEach(setupCompare);
}
