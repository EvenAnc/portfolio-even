/**
 * Effects made ready while the page is still. The first time it draws a torn
 * outline or a soft shadow, a browser on Windows has its graphics driver build
 * the effect on the spot: 100 to 200 ms on a fast computer during which nothing
 * moves, right in the middle of the scroll (25/12/2026). The blocks marked
 * data-warm-up are drawn once at the top of the page, too faint to be seen, as
 * soon as the page is calm: scrolling then finds everything built.
 */

import { on, state, EVENTS } from './core/state.js';
import { whenIdle, isConnectionConstrained } from './core/loading.js';

const CALM_TIMEOUT_MS = 2000;
// Long enough for the browser to draw the copy, which it does beside the page's own thread.
const DRAWING_MS = 1000;
const SAMPLES = 6;
const warmed = new Set();

// The same effect is built once more for each kind of picture: a few of the block's own stand in
// for all of them. They are the next ones the visitor would download anyway.
async function samplePictures(block) {
    const samples = [...block.querySelectorAll('img')].slice(0, SAMPLES);
    samples.forEach(img => { img.loading = 'eager'; });
    await Promise.all(samples.map(img => img.decode().catch(() => {})));
    return samples.filter(img => img.naturalWidth > 0).map(img => img.currentSrc);
}

function drawOnce(block, addresses) {
    const box = document.createElement('div');
    box.className = 'warm-up';
    box.setAttribute('aria-hidden', 'true');
    box.inert = true;
    const copy = block.cloneNode(true);
    copy.removeAttribute('data-warm-up');
    // Nothing may take the copy for the block itself: neither a link nor the translation nor visite.js.
    copy.querySelectorAll('[id], [data-i18n]').forEach(element => {
        element.removeAttribute('id');
        element.removeAttribute('data-i18n');
    });
    copy.style.width = `${block.offsetWidth}px`;
    copy.querySelectorAll('img').forEach((img, index) => {
        img.removeAttribute('srcset');
        img.loading = 'eager';
        if (addresses.length) img.src = addresses[index % addresses.length];
        else img.removeAttribute('src');
    });
    box.append(copy);
    const pageEl = block.closest('.page');
    pageEl.append(box);
    // The visitor sets off: the copy must not weigh on their scroll.
    const drop = () => {
        box.remove();
        pageEl.removeEventListener('scroll', drop);
    };
    setTimeout(drop, DRAWING_MS);
    pageEl.addEventListener('scroll', drop, { passive: true });
}

// On the move, the copy would only add to the work.
function isStill(pageEl) {
    return pageEl.classList.contains('is-active') && pageEl.scrollTop === 0;
}

async function warmUp(pageEl) {
    if (warmed.has(pageEl.id) || !isStill(pageEl) || isConnectionConstrained()) return;
    warmed.add(pageEl.id);
    for (const block of pageEl.querySelectorAll('[data-warm-up]')) {
        // Large cards go without their pictures: their shadow is what takes time, and a picture
        // drawn that big would count as the main one of the page (LCP).
        const addresses = block.dataset.warmUp === 'shapes' ? [] : await samplePictures(block);
        if (isStill(pageEl)) drawOnce(block, addresses);
    }
}

/** Follows the pages: each one gets its effects ready the first time it is calm. */
export function initWarmUp() {
    // Chromium only: the others build their effects at start, or fast enough.
    if (!navigator.userAgentData) return;
    const whenCalm = ({ page }) => whenIdle(() => warmUp(document.getElementById(`page-${page}`)), CALM_TIMEOUT_MS, CALM_TIMEOUT_MS);
    on(EVENTS.PAGE_SHOWN, whenCalm);
    // The first page is already on display.
    if (document.readyState === 'complete') whenCalm(state);
    else window.addEventListener('load', () => whenCalm(state), { once: true });
}
