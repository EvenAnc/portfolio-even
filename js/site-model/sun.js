/**
 * Site model, sun: the sun on its arc over the model, moved by the visitor (Even, 25/10/2026:
 * hold the click on it and move the light, high or low, to see the shadows of the terrain).
 *
 * The arc goes from the left horizon to the right one, overhead in the middle. The sun stays
 * where it is put while the model turns under it, like the sun over the real site.
 */

import { isPhone } from '../core/device.js';
import { clamp, toRadians, toDegrees } from '../core/math.js';

// Not down to the horizon (the wood went dark and the shadow ran off the view), and the dotted arc
// stops exactly where the sun does: it showed further than the sun could go (Even, 26/10/2026).
const PHONE = isPhone();
const MIN_DEG = PHONE ? 30 : 10; // a phone: clear of the rail
const MAX_DEG = 170;
// Rather low at first (about 35 degrees above the table), like the lamp of the photos: the chisel marks
// stand out from the start (Even, 26/10/2026). On a phone the arc is tighter and the sun would sit
// on the edge of the block: a little higher there.
const SUN_START_DEG = PHONE ? 152 : 142;
const KEY_STEP_DEG = 8;

/**
 * The path of the sun: an oval around the model, never over it (Even, 27/10/2026). Its size comes
 * from the area the model sweeps on screen over a full turn (measured, scratchpad emprise.py): on
 * a computer the sun stays at least 40 pixels from it, on a phone 18, and the top of the oval
 * stays under the compass.
 */
function arcOf(stage) {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const shape = PHONE ? { cx: 0.5, cy: 0.44, rx: 0.41, ry: 0.24 } : { cx: 0.49, cy: 0.4, rx: 0.47, ry: 0.3 };
    return { width, height, cx: width * shape.cx, cy: height * shape.cy, rx: width * shape.rx, ry: height * shape.ry };
}

/** Place of the sun on its arc, in pixels. */
function pointOn(arc, degrees) {
    const a = toRadians(degrees);
    return [(arc.cx + arc.rx * Math.cos(a)).toFixed(1), (arc.cy - arc.ry * Math.sin(a)).toFixed(1)];
}

/**
 * Wires the sun handle. `apply(degrees)` moves the light: 0 at the right horizon, 90 overhead.
 * @returns {{ resize: () => void }}
 */
export function createSun(stage, handle, path, apply) {
    let angle = SUN_START_DEG;
    let arc = arcOf(stage);
    let grabbed = false;
    handle.setAttribute('aria-valuemin', String(MIN_DEG));
    handle.setAttribute('aria-valuemax', String(MAX_DEG));
    const place = () => {
        const [x, y] = pointOn(arc, angle);
        handle.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        handle.setAttribute('aria-valuenow', String(Math.round(angle)));
    };
    const set = degrees => {
        angle = clamp(degrees, MIN_DEG, MAX_DEG);
        apply(angle);
        place();
    };
    const follow = event => {
        const box = stage.getBoundingClientRect();
        const x = (event.clientX - box.left - arc.cx) / arc.rx;
        const y = (arc.cy - (event.clientY - box.top)) / arc.ry;
        // Under the horizon line, the sun stays at the end of its arc on that side.
        set(y < 0 ? (x < 0 ? MAX_DEG : MIN_DEG) : toDegrees(Math.atan2(y, x)));
    };
    handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.stopPropagation();
        handle.setPointerCapture(event.pointerId);
        grabbed = true;
        stage.classList.add('is-moving-sun');
    });
    handle.addEventListener('pointermove', event => {
        if (grabbed) follow(event);
    });
    const release = () => {
        grabbed = false;
        stage.classList.remove('is-moving-sun');
    };
    handle.addEventListener('pointerup', release);
    handle.addEventListener('pointercancel', release);
    handle.addEventListener('keydown', event => {
        const towardsTop = angle < 90 ? KEY_STEP_DEG : -KEY_STEP_DEG;
        const step = { ArrowLeft: KEY_STEP_DEG, ArrowRight: -KEY_STEP_DEG, ArrowUp: towardsTop, ArrowDown: -towardsTop }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        set(angle + step);
    });
    const resize = () => {
        arc = arcOf(stage);
        path.ownerSVGElement.setAttribute('viewBox', `0 0 ${arc.width} ${arc.height}`);
        const end = degrees => pointOn(arc, degrees).join(' ');
        path.setAttribute('d', `M ${end(MAX_DEG)} A ${arc.rx.toFixed(1)} ${arc.ry.toFixed(1)} 0 0 1 ${end(MIN_DEG)}`);
        place();
    };
    set(angle);
    resize();
    return { resize };
}
