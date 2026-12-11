/**
 * Red sketch frames: five hand-drawn takes of the same rectangle, dealt out
 * across the site in document order, so that two neighbouring frames never
 * draw the same line. The frames stay hidden until hovered or touched, and
 * the paths are dealt once at start.
 *
 * The line boils as if redrawn by hand: three bent versions of each take,
 * stacked, shown in turn by a CSS animation of their opacity (frame.css).
 * They used to come from three SVG displacement filters swapped on every
 * frame, which slowed small machines down while a frame was drawn; the
 * same bending is computed from the same noise. Computed at start it took
 * 4 s of a slowed phone processor (audit 11/12/2026): the takes of the six
 * lines of the site come ready in sketch-frames-takes.js, written by
 * AUDIT FUZZING SITE/outils/cadres_precalcul/precalcul.py from computeTakes
 * below. A line missing from that file is still bent here, at start.
 */

import { fractalNoise } from './sketch-noise.js?v=20261211';
import { BOILED_TAKES } from './sketch-frames-takes.js?v=20261211';

const SVG_NS = 'http://www.w3.org/2000/svg';

// The three #sketch-1..3 filters of index.html: seed, displacement scale.
const BOIL_FILTERS = [[1, 5], [8, 6], [15, 4]];
const BOIL_FREQUENCY = 0.015;
const BOIL_OCTAVES = 2;
// One point per unit of the 400 x 300 box keeps every corner and chip.
const SAMPLE_STEP = 1;

// Drawn in the 400 x 300 box of the frames, which stretches to each frame
// (preserveAspectRatio none). Every take stays shorter than the 1800-unit
// dash that draws it on hover (frame.css), and inside the box.
export const FRAME_PATHS = [
    // The original: straight sides, bevelled corners.
    'M12 8 L388 5 L395 12 L392 288 L385 295 L14 292 L6 286 L9 14 Z',
    // Softened corners; the stroke runs a little past its start.
    'M18 10 C110 6, 270 4, 380 7 Q392 8 393 20 C395 110, 391 200, 391 280 Q391 292 379 292 C270 295, 140 296, 20 291 Q8 290 8 278 C6 190, 9 100, 9 22 Q9 9 24 8',
    // Chipped: small breaks along the sides, an overshoot along the top.
    'M10 10 L118 7 L123 10 L258 6 L386 8 L392 16 L390 94 L394 99 L392 206 L389 288 L380 293 L272 291 L267 295 L138 292 L16 290 L7 283 L9 182 L5 177 L8 62 L10 12 L58 9',
    // Tilted: the top climbs to the right, the corners are rounded.
    'M8 16 Q200 4 386 6 Q395 7 394 17 L390 283 Q389 293 379 293 Q200 297 18 290 Q8 289 8 279 L9 26 Q9 15 26 14',
    // Loose: bowed sides, a wide overshoot at the top left.
    'M26 6 C150 11, 300 3, 380 8 C391 9, 395 15, 394 27 C390 120, 396 210, 391 278 C390 289, 384 293, 371 293 C260 290, 140 297, 25 291 C13 290, 7 285, 7 272 C9 190, 5 100, 9 25 C10 14, 16 8, 32 6',
];

/**
 * Bends a path as feDisplacementMap bent it: the filter moves every pixel by
 * scale x (noise / 2) read at that pixel, so a point of the line lands at
 * itself minus that offset. The filters worked in the units of the box, so
 * the result holds for a frame of any size.
 */
function bendPath(probe, noise, scale) {
    const length = probe.getTotalLength();
    const points = [];
    for (let s = 0; s <= length; s += SAMPLE_STEP) {
        const { x, y } = probe.getPointAtLength(s);
        const bx = x - scale / 2 * noise(0, x, y);
        const by = y - scale / 2 * noise(1, x, y);
        points.push(`${bx.toFixed(1)} ${by.toFixed(1)}`);
    }
    const closed = /z\s*$/i.test(probe.getAttribute('d'));
    return `M${points.join(' L')}${closed ? ' Z' : ''}`;
}

/** The three bent versions of a line, computed (used by the precomputing script and as a fallback). */
export function computeTakes(d, defs) {
    const probe = document.createElementNS(SVG_NS, 'path');
    probe.setAttribute('d', d);
    defs.appendChild(probe);
    const takes = BOIL_FILTERS.map(([seed, scale]) =>
        bendPath(probe, fractalNoise(seed, BOIL_FREQUENCY, BOIL_OCTAVES), scale));
    probe.remove();
    return takes;
}

/** Stores the three bent versions of a line once, in the shared defs, and returns their ids. */
function boiledTakes(d, defs, cache) {
    if (cache.has(d)) return cache.get(d);
    const takes = BOILED_TAKES[d] || computeTakes(d, defs);
    const ids = takes.map((bent, k) => {
        const take = document.createElementNS(SVG_NS, 'path');
        take.id = `sketch-take-${cache.size}-${k + 1}`;
        take.setAttribute('d', bent);
        defs.appendChild(take);
        return take.id;
    });
    cache.set(d, ids);
    return ids;
}

/**
 * Replaces a frame's path with three <use> of its bent versions. Each keeps
 * the class sketch-rect-path, so every rule that draws the frame on hover or
 * touch reaches it, and the stroke settings pass down to the shared path.
 */
function boilFrame(path, defs, cache) {
    const ids = boiledTakes(path.getAttribute('d'), defs, cache);
    ids.forEach((id, k) => {
        const use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', `#${id}`);
        use.setAttribute('class', `sketch-rect-path sketch-rect-take sketch-rect-take--${k + 1}`);
        path.before(use);
    });
    path.remove();
}

/** Gives each frame of the document its take of the red rectangle, boiling. */
export function initSketchFrames() {
    document.querySelectorAll('svg.sketch-rect-svg[viewBox="0 0 400 300"] .sketch-rect-path').forEach((path, index) => {
        path.setAttribute('d', FRAME_PATHS[index % FRAME_PATHS.length]);
    });
    const defs = document.querySelector('svg.svg-filters defs');
    if (!defs) return;
    const cache = new Map();
    document.querySelectorAll('svg.sketch-rect-svg path.sketch-rect-path').forEach(path => {
        boilFrame(path, defs, cache);
    });
}
