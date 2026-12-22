/**
 * PATERR before / after (02/12/2026): an on-site photo and the Unreal render from the same camera,
 * stacked; a slightly leaning pencil line with a red sticker slides between them. The control is a
 * native range input laid over the images, so the mouse, a finger (horizontal drag only, the page
 * still scrolls) and the keyboard all work without extra code. --pos (0 to 100) is read by the
 * stylesheet. When a block first comes into view, the line slides a little and back, so that it
 * shows it moves (Even: "qui fait comprendre qu'on glisse").
 */

import { prefersReducedMotion } from './core/env.js';
import { on, EVENTS } from './core/state.js';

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

/**
 * Full screen (Even, 10/12/2026: "comme pour les maquettes"): one view at a time, the line still
 * slides, arrows go to the other views. The real full screen API where it exists; elsewhere
 * (iPhone Safari) the grid is moved under <body> and laid over the page, since a transformed
 * ancestor would trap a fixed element.
 */
function setupFullscreen(grid) {
    const items = [...grid.querySelectorAll('.ba-item')];
    if (!items.length) return;
    let current = 0;
    let home = null;
    let opener = null;

    const show = index => {
        current = (index + items.length) % items.length;
        items.forEach((item, i) => item.classList.toggle('is-current', i === current));
        // Full screen asks for the large images.
        items[current].querySelectorAll('.ba-img').forEach(img => { img.sizes = '1500px'; });
    };
    const isOpen = () => grid.classList.contains('is-full');

    const close = () => {
        if (!isOpen()) return;
        grid.classList.remove('is-full', 'is-pseudo-full');
        items.forEach(item => item.classList.remove('is-current'));
        if (document.fullscreenElement === grid) document.exitFullscreen().catch(() => {});
        if (home) { home.replaceWith(grid); home = null; }
        document.body.style.overflow = '';
        if (opener) opener.focus({ preventScroll: true });
    };

    const open = index => {
        show(index);
        grid.classList.add('is-full');
        if (grid.requestFullscreen) {
            grid.requestFullscreen().catch(() => close());
        } else {
            home = document.createComment('ba-grid');
            grid.replaceWith(home);
            document.body.appendChild(grid);
            grid.classList.add('is-pseudo-full');
            document.body.style.overflow = 'hidden';
        }
        grid.querySelector('.ba-full-close')?.focus({ preventScroll: true });
    };

    items.forEach((item, i) => {
        item.querySelector('.ba-full-btn')?.addEventListener('click', event => {
            opener = event.currentTarget;
            if (isOpen()) close(); else open(i);
        });
    });
    grid.querySelector('.ba-full-close')?.addEventListener('click', close);
    on(EVENTS.HISTORY_NAVIGATION, close);
    grid.querySelector('.ba-full-arrow--prev')?.addEventListener('click', () => show(current - 1));
    grid.querySelector('.ba-full-arrow--next')?.addEventListener('click', () => show(current + 1));
    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement && isOpen() && !grid.classList.contains('is-pseudo-full')) close();
    });
    document.addEventListener('keydown', event => {
        if (!isOpen()) return;
        if (event.key === 'Escape') close();
        // On the slider the arrow keys move the line.
        if (event.target.classList?.contains('ba-range')) return;
        if (event.key === 'ArrowRight') show(current + 1);
        else if (event.key === 'ArrowLeft') show(current - 1);
    });
}

/** Wires every [data-before-after] block of the pages. */
export function initBeforeAfter() {
    document.querySelectorAll('[data-before-after]').forEach(setupCompare);
    document.querySelectorAll('.ba-grid').forEach(grid => {
        if (grid.querySelector('.ba-full-btn')) setupFullscreen(grid);
    });
}
