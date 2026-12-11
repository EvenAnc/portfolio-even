/**
 * Machines that draw the page with the processor alone (no graphics card, or one the browser
 * refuses) get the class is-software-render on the root: the costliest effect, the blur under the
 * header, gives way to a darker plain veil there (layout.css). Measured without graphics card,
 * processor slowed four times: home scrolls at 46 images a second instead of 42 (audit
 * 11/12/2026). Other machines see no change. The check creates a small WebGL context once, in
 * idle time after loading, then releases it.
 */

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function rendererName() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return 'none';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
}

export function initLowPower() {
    const check = () => {
        const name = rendererName();
        if (name === 'none' || SOFTWARE.test(name)) document.documentElement.classList.add('is-software-render');
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(check, { timeout: 3000 });
    else setTimeout(check, 1500);
}
