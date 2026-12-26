/**
 * Where each image of a descent sits along its rail. Every level owns a
 * stretch of the rail, with its best view in the middle, next to its name.
 * Around that view the images go by slowly: the eye settles on a level without
 * having to aim. Between two levels they go by faster (Even, 26/12/2026: "it is
 * very hard to stop on a given level").
 */

import { clamp } from './math.js';

// Above 1, the images slow down around the best view of a level.
const EASE = 1.7;

function lastWhere(stretches, test) {
    return stretches.filter(test).pop() ?? stretches[0];
}

/**
 * @param {{start: number, view: number, share: number}[]} levels first image, best view, and share of the rail
 * @param {number} last the last image
 */
export function createLevelPath(levels, last) {
    const whole = levels.reduce((sum, level) => sum + level.share, 0);
    let from = 0;
    const stretches = levels.map(({ start, view, share }, index) => {
        const to = from + share / whole;
        const end = levels[index + 1]?.start ?? last;
        // A level whose best view is its first image has nothing before it.
        const at = view === start ? from : (from + to) / 2;
        const stretch = { start, view, end, from, to, at };
        from = to;
        return stretch;
    });

    /** The image, not rounded, at a place of the rail (0 to 1). */
    const frameAt = place => {
        const { start, view, end, from: top, to, at } = lastWhere(stretches, stretch => place >= stretch.from);
        if (place < at) return view - (view - start) * ((at - place) / (at - top)) ** EASE;
        return view + (end - view) * (clamp(place - at, 0, to - at) / (to - at)) ** EASE;
    };

    /** The place of the rail that shows an image. */
    const placeOf = frame => {
        const { start, view, end, from: top, to, at } = lastWhere(stretches, stretch => frame >= stretch.start);
        if (frame < view) return at - (at - top) * ((view - frame) / (view - start)) ** (1 / EASE);
        return end === view ? at : at + (to - at) * ((frame - view) / (end - view)) ** (1 / EASE);
    };

    return {
        frameAt,
        placeOf,
        // Place of the best view of each level.
        views: stretches.map(stretch => stretch.at),
        // Middle of each stretch, where the name is written.
        names: stretches.map(stretch => (stretch.from + stretch.to) / 2),
        // Both ends of every stretch.
        ends: [0, ...stretches.map(stretch => stretch.to)],
    };
}
