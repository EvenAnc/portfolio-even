/** Kind of screen and of graphics. */

/** The phone layout of the stylesheets. */
export const PHONE_MEDIA_QUERY = '(max-width: 768px)';

export function isPhone() {
    return window.matchMedia(PHONE_MEDIA_QUERY).matches;
}

const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * @param {WebGLRenderingContext} gl
 * @returns {boolean} true when the processor draws alone: no graphics card, or one the browser refuses
 */
export function isSoftwareContext(gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return SOFTWARE_RENDERERS.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}
