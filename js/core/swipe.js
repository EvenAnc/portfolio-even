/** Horizontal swipes. */

// Horizontal travel beyond which a touch counts as a swipe.
const MIN_DISTANCE_PX = 40;
// A longer one, for the pages of the PATERR project.
export const PAGE_SWIPE_PX = 50;

/**
 * Reads the travel of a touch. A mostly vertical one is a scroll of the page.
 * @param {number} deltaX
 * @param {number} deltaY
 * @param {number} [minDistance]
 * @returns {-1|0|1} 1 for the next item, -1 for the previous one, 0 when it is not a swipe
 */
export function swipeStep(deltaX, deltaY, minDistance = MIN_DISTANCE_PX) {
    if (Math.abs(deltaX) <= minDistance || Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
    return deltaX < 0 ? 1 : -1;
}
