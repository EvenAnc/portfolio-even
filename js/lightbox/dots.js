/**
 * Lightbox dots: one per sheet. When a gallery holds more dots than the screen
 * has room for, the row slides so that the current one stays in sight, and a
 * smaller dot at either end tells that there are more.
 */

import { clamp } from '../core/math.js';

// Room left on each side of the row, for the arrows.
const END_ROOM_PX = 64;

/**
 * @param {HTMLElement} wrap
 * @param {(index: number) => void} onPick
 */
export function createDots(wrap, onPick) {
    const track = document.createElement('div');
    track.className = 'lightbox-dots-track';
    wrap.appendChild(track);

    function render(count) {
        track.textContent = '';
        for (let index = 0; index < count; index++) {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'lightbox-dot';
            dot.setAttribute('aria-label', `${index + 1} / ${count}`);
            // The arrows already serve the keyboard: forty more stops would only be in the way.
            dot.tabIndex = -1;
            dot.addEventListener('click', event => {
                event.stopPropagation();
                onPick(index);
            });
            track.appendChild(dot);
        }
    }

    // The stylesheet stands the row up on a phone held sideways.
    function update(current) {
        const dots = [...track.children];
        if (!dots.length) return;
        const isColumn = getComputedStyle(track).flexDirection === 'column';
        const step = isColumn ? dots[0].offsetHeight : dots[0].offsetWidth;
        const room = (isColumn ? wrap.parentElement.clientHeight : wrap.parentElement.clientWidth) - 2 * END_ROOM_PX;
        const visible = clamp(Math.floor(room / step), 1, dots.length);
        const first = clamp(current - Math.floor(visible / 2), 0, dots.length - visible);
        const last = first + visible - 1;

        wrap.style.width = isColumn ? '' : `${visible * step}px`;
        wrap.style.height = isColumn ? `${visible * step}px` : '';
        track.style.transform = `translate${isColumn ? 'Y' : 'X'}(${-first * step}px)`;
        dots.forEach((dot, index) => {
            dot.classList.toggle('is-active', index === current);
            dot.classList.toggle('is-end', (index === first && first > 0) || (index === last && last < dots.length - 1));
            if (index === current) dot.setAttribute('aria-current', 'true');
            else dot.removeAttribute('aria-current');
        });
    }

    return { render, update };
}
