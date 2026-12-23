/**
 * PATERR zoning (Even, 03/12/2026): the three levels on one stage, one at a time. Each level is a page
 * (tracing paper, zoning, plan) that turns aside like a page when the next one comes in: arrows, the
 * level labels, a swipe or the arrow keys. The pages form a ring, so the stage turns on itself.
 * A page sent from one side to the other jumps without crossing the stage.
 */

import { PAGE_SWIPE_PX } from './core/swipe.js';

// Signed distance from the shown page in a ring of n pages: -1 left, 0 shown, 1 right.
function ringOffset(index, current, count) {
    let off = (index - current) % count;
    if (off > count / 2) off -= count;
    if (off < -count / 2) off += count;
    return off;
}

function show(stage, next) {
    const { pages, tabs } = stage;
    const count = pages.length;
    const previous = stage.current;
    stage.current = (next + count) % count;
    pages.forEach((page, index) => {
        const off = ringOffset(index, stage.current, count);
        const before = ringOffset(index, previous, count);
        // A jump across the ring would sweep over the shown page: no transition for that one.
        page.style.transition = Math.abs(off - before) > 1 ? 'none' : '';
        page.style.setProperty('--off', String(off));
        page.style.setProperty('--abs', String(Math.abs(off)));
        const active = off === 0;
        page.classList.toggle('is-active', active);
        page.setAttribute('aria-hidden', String(!active));
        page.inert = !active;
        // Safari before 15.5 and older Firefox ignore inert.
        page.querySelectorAll('button').forEach(button => { button.tabIndex = active ? 0 : -1; });
    });
    tabs.forEach((tab, index) => {
        tab.classList.toggle('is-active', index === stage.current);
        tab.setAttribute('aria-pressed', String(index === stage.current));
    });
    if (stage.counter) stage.counter.textContent = `${stage.current + 1} / ${count}`;
    if (stage.bar) stage.bar.style.transform = `scaleX(${(stage.current + 1) / count})`;
    // Let the jumping page take its new place before transitions come back.
    requestAnimationFrame(() => pages.forEach(page => { if (page.style.transition === 'none') page.style.transition = ''; }));
}

// A horizontal swipe turns the stage; a click that ended a swipe does not open the viewer.
function watchSwipe(stage, viewport) {
    let start = null;
    let swiped = false;
    viewport.addEventListener('pointerdown', event => {
        start = { x: event.clientX, y: event.clientY };
        swiped = false;
    });
    viewport.addEventListener('pointerup', event => {
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) < PAGE_SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        swiped = true;
        show(stage, stage.current + (dx < 0 ? 1 : -1));
    });
    viewport.addEventListener('pointercancel', () => { start = null; });
    viewport.addEventListener('click', event => {
        if (!swiped) return;
        swiped = false;
        event.stopImmediatePropagation();
        event.preventDefault();
    }, true);
}

function setupStage(root) {
    const stage = {
        pages: [...root.querySelectorAll('.pzs-page')],
        tabs: [...root.querySelectorAll('.pzs-tab')],
        counter: root.querySelector('.carousel-counter'),
        bar: root.querySelector('.pzs-progress'),
        current: 0,
    };
    if (!stage.pages.length) return;
    root.querySelector('.carousel-arrow--prev')?.addEventListener('click', () => show(stage, stage.current - 1));
    root.querySelector('.carousel-arrow--next')?.addEventListener('click', () => show(stage, stage.current + 1));
    stage.tabs.forEach((tab, index) => tab.addEventListener('click', () => show(stage, index)));
    root.addEventListener('keydown', event => {
        if (event.key === 'ArrowRight') show(stage, stage.current + 1);
        else if (event.key === 'ArrowLeft') show(stage, stage.current - 1);
    });
    const viewport = root.querySelector('.pzs-viewport');
    if (viewport) watchSwipe(stage, viewport);
    show(stage, 0);
}

export function initPaterrZoning() {
    document.querySelectorAll('[data-zoning-stage]').forEach(setupStage);
}
