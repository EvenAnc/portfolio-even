/**
 * Machines that draw the page with the processor alone (no graphics card, or one the browser
 * refuses) get the class is-software-render on the root: the costliest effect, the blur under the
 * header, gives way to a darker plain veil there (layout.css). Measured without graphics card,
 * processor slowed four times: home scrolls at 46 images a second instead of 42 (audit
 * 11/12/2026). Other machines see no change. The check creates a small WebGL context once, in
 * idle time after loading, then releases it.
 */

import { isSoftwareContext } from './core/device.js';
import { whenIdle } from './core/loading.js';

// The check waits for idle time, at most this long; the second delay is for Safari, which cannot tell.
const IDLE_TIMEOUT_MS = 3000;
const IDLE_FALLBACK_DELAY_MS = 1500;

function drawsWithoutGraphicsCard() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const isSoftware = isSoftwareContext(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoftware;
}

export function initLowPower() {
    whenIdle(() => {
        if (drawsWithoutGraphicsCard()) document.documentElement.classList.add('is-software-render');
    }, IDLE_TIMEOUT_MS, IDLE_FALLBACK_DELAY_MS);
}
