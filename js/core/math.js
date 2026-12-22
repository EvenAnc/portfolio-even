/** Small numeric helpers shared by the animations, the drags and the 3D. */

export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/** Slow at both ends: 0 to 1 for a progress of 0 to 1. */
export function easeInOut(progress) {
    return progress < 0.5 ? 2 * progress * progress : 1 - ((-2 * progress + 2) ** 2) / 2;
}

export function toRadians(degrees) {
    return degrees * Math.PI / 180;
}

export function toDegrees(radians) {
    return radians * 180 / Math.PI;
}
