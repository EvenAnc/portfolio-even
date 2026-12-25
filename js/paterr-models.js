/**
 * PATERR models (Even, 03/12/2026): every plaster model, one at a time, without names. Each runs from
 * the photo to the same model in 3D in the studio, then to its place in the showroom. The arrows on
 * the left and right (or a swipe) turn to the previous or next model; the row loops. The hidden ones
 * load their images only when they are shown.
 */

import { swipeStep, PAGE_SWIPE_PX } from './core/swipe.js';

function setupSwitch(root) {
    const pairs = [...root.querySelectorAll('[data-models-pair]')];
    const counter = root.querySelector('.pq-counter');
    let current = Math.max(0, pairs.findIndex(pair => !pair.hidden));

    const show = next => {
        current = (next + pairs.length) % pairs.length;
        pairs.forEach((pair, index) => { pair.hidden = index !== current; });
        if (counter) counter.textContent = `${current + 1} / ${pairs.length}`;
    };

    root.querySelector('[data-models-prev]')?.addEventListener('click', () => show(current - 1));
    root.querySelector('[data-models-next]')?.addEventListener('click', () => show(current + 1));

    // The viewer has moved on to another model.
    root.addEventListener('model-opened', event => show(pairs.indexOf(event.target)));

    const track = root.querySelector('.pq-track');
    let startX = null;
    let startY = 0;
    track?.addEventListener('touchstart', event => {
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
    }, { passive: true });
    track?.addEventListener('touchend', event => {
        if (startX === null) return;
        const dx = event.changedTouches[0].clientX - startX;
        const dy = event.changedTouches[0].clientY - startY;
        startX = null;
        const step = swipeStep(dx, dy, PAGE_SWIPE_PX);
        if (step) show(current + step);
    });
}

export function initPaterrModels() {
    document.querySelectorAll('[data-models-switch]').forEach(setupSwitch);
}
