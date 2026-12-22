/**
 * Site model: Even's site model, a log of solid wood he carved with a wood chisel, in 3D on the
 * diploma project page (Even, 25/10/2026).
 *
 * Seen from 40 degrees above, it turns slowly on its own, and turns under the mouse or the
 * finger, as fast as the hand goes. The compass above follows the turn. The arrow on the right
 * brings the view of the real site down onto it: an IGN aerial photo laid on the very relief of
 * the model, which turns with it and, once landed, takes the place of the wooden top while the
 * wooden sides stay. A sun on its arc lights it: the visitor drags it high or low to see the
 * shadows of the terrain.
 *
 * Nothing is loaded before the panel comes near the screen; nothing is drawn while it is out
 * of sight. Without WebGL, or if loading fails, the photo of the model stays in place.
 */

import { on, EVENTS, state } from '../core/state.js';
import { PHONE_MEDIA_QUERY } from '../core/device.js';
import { prefersReducedMotion } from '../core/env.js';
import { onceVisible, whenIdle } from '../core/loading.js';
import { loadModel } from './loader.js?v=20261222';
import { buildScene } from './scene.js?v=20261222';
import { prepareSurface } from './sheet.js?v=20261222';
import { createTurn, createDescent } from './motion.js';
import { createCompass, createPin } from './overlay.js';
import { createSun } from './sun.js';
import { createPolaroid } from './polaroid.js';
import { runLoop, showPhoto } from './render-loop.js';
import { openGallery } from '../lightbox/lightbox.js';

const THREE_URL = new URL('../../vendor/three-0.186.1/three.site.min.js', import.meta.url).href;
const LOAD_MARGIN = '700px 0px';
/** Turns the model with the mouse, the finger (the first one down) and the arrow keys. */
function wireTurn(stage, turn, root) {
    stage.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary) return;
        stage.setPointerCapture(event.pointerId);
        turn.grab(event.clientX, event.timeStamp);
        root.classList.add('is-dragging');
    });
    stage.addEventListener('pointermove', event => {
        if (turn.dragging && event.isPrimary) turn.drag(event.clientX, event.timeStamp, stage.clientWidth);
    });
    const end = event => {
        if (!turn.dragging || !event.isPrimary) return;
        turn.release(event.timeStamp);
        root.classList.remove('is-dragging');
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('keydown', event => {
        const sign = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!sign) return;
        event.preventDefault();
        turn.nudge(sign);
    });
}

/** Moves the site view with the arrow on the right: drag it, click it, or use the keys. */
function wireDescent(handle, rail, descent) {
    let grab = null;
    handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        handle.setPointerCapture(event.pointerId);
        grab = { y: event.clientY, value: descent.value, moved: false };
        event.stopPropagation();
    });
    handle.addEventListener('pointermove', event => {
        if (!grab) return;
        const dy = event.clientY - grab.y;
        if (Math.abs(dy) > 4) grab.moved = true;
        if (grab.moved) descent.set(grab.value + dy / Math.max(1, railTravel(rail, handle)));
    });
    const end = event => {
        if (!grab) return;
        const now = performance.now();
        const { value } = descent;
        if (!grab.moved) descent.animateTo(value < 0.5 ? 1 : 0, now);
        else if (value > 0.78 && value < 1) descent.animateTo(1, now);
        else if (value < 0.12) descent.animateTo(0, now);
        grab = null;
        event.stopPropagation();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('keydown', event => {
        const target = { ArrowDown: 1, End: 1, Enter: descent.value < 0.5 ? 1 : 0, ' ': descent.value < 0.5 ? 1 : 0, ArrowUp: 0, Home: 0 }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        descent.animateTo(target, performance.now());
    });
}

/**
 * How far the arrow slides: down to just above the small polaroid at the bottom of the rail, which
 * it used to cover once the site view had landed (review, 27/10/2026).
 */
function railTravel(rail, handle) {
    const photo = rail.querySelector('.site-model-rail-photo');
    const reserve = photo ? photo.offsetHeight + 6 : 0;
    return rail.clientHeight - handle.offsetHeight - reserve;
}

/** The eye: hides the name and the drawn marker, and shows the real pin of the model in 3D. */
function wireEye(root, view, redraw) {
    const eye = root.querySelector('.site-model-eye');
    if (!eye) return;
    eye.addEventListener('click', () => {
        const showReal = eye.getAttribute('aria-pressed') !== 'true';
        eye.setAttribute('aria-pressed', String(showReal));
        root.classList.toggle('is-real-pin', showReal);
        view.realPin.visible = showReal;
        redraw.needed = true;
    });
}

/**
 * The pause button between the heads of the 360 degree arrow: stops or starts the slow turn.
 * @returns {() => void} stops the slow turn, as the button does
 */
function wireAutoTurn(root, turn) {
    const button = root.querySelector('.site-model-autoturn');
    const setTurning = isTurning => {
        turn.setTurning(isTurning);
        button.setAttribute('aria-pressed', String(isTurning));
    };
    button.setAttribute('aria-pressed', String(turn.turning));
    button.addEventListener('click', () => setTurning(!turn.turning));
    return () => { if (turn.turning) setTurning(false); };
}

// Steps of the loading bar: the library, the model data, five images and the vegetation map, the
// scene, the shaders, five uploads to the graphics card and the first image.
const LOAD_STEPS = 16;

// The heavy steps wait for the visitor to stop scrolling for this long, then for idle time: the
// 3D takes a little longer to appear, the page never stutters (Even, 11/12/2026: loading slowly
// behind a bar is fine, lag is not).
const QUIET_MS = 300;
const IDLE_TIMEOUT_MS = 1500;
let lastScrollAt = 0;
['wheel', 'touchmove', 'scroll', 'keydown'].forEach(name =>
    window.addEventListener(name, () => { lastScrollAt = performance.now(); }, { passive: true, capture: true }));

/** Gives the browser a frame to draw and answer the visitor between two heavy steps. */
function breathe() {
    return new Promise(resolve => {
        const go = () => requestAnimationFrame(() => {
            const wait = QUIET_MS - (performance.now() - lastScrollAt);
            if (wait > 0) {
                setTimeout(go, wait);
                return;
            }
            whenIdle(resolve, IDLE_TIMEOUT_MS, 0);
        });
        go();
    });
}

/** Starts the library download at once; starting it, a heavy moment, waits for the scroll to rest. */
async function loadThree() {
    const preload = document.createElement('link');
    preload.rel = 'modulepreload';
    preload.href = THREE_URL;
    document.head.appendChild(preload);
    await breathe();
    return import(THREE_URL);
}

/** Keeps the drawing size, the sun arc and the arrow's travel in step with the stage. */
function wireSize(stage, rail, handle, view, sun, redraw) {
    const size = { width: 0, height: 0, travel: 0 };
    const resize = () => {
        size.width = stage.clientWidth;
        size.height = stage.clientHeight;
        size.travel = rail && handle ? railTravel(rail, handle) : 0;
        view.resize(size.width, size.height);
        sun.resize();
        redraw.needed = true;
    };
    resize();
    const resizer = new ResizeObserver(resize);
    resizer.observe(stage);
    // The arrow's travel also follows the small photo at the foot of the rail, which loads late.
    [rail, handle, rail?.querySelector('.site-model-rail-photo')].forEach(el => el && resizer.observe(el));
    return size;
}

/** Compiles the shaders, then sends the textures to the graphics card one per calm moment. */
async function warmUp(view, model, advance) {
    await breathe();
    // Shaders compile in parallel where the browser can (KHR_parallel_shader_compile).
    await view.renderer.compileAsync(view.scene, view.camera);
    advance();
    for (const texture of Object.values(model.textures)) {
        if (!texture) continue;
        await breathe();
        view.renderer.initTexture(texture);
        // The graphics card has its copy: the decoded image, up to 64 MB each, can go. A lost
        // graphics context would need it again, but the photo then replaces the 3D for good.
        texture.image.close?.();
        advance();
    }
    await breathe();
}

/**
 * Loads and prepares the model in small steps, behind a small bar: the textures go to the graphics
 * card one per frame and the shaders compile in the background, so the page keeps scrolling while
 * the 3D gets ready (Even, 08/12/2026: the switch from the photo to the 3D froze the site).
 */
async function start(root, link) {
    const fill = root.querySelector('.site-model-progress-fill');
    let done = 0;
    const advance = () => {
        done += 1;
        if (fill) fill.style.transform = `scaleX(${Math.min(1, done / LOAD_STEPS).toFixed(3)})`;
    };
    root.classList.add('is-loading');
    const THREE = await loadThree();
    advance();
    const stage = root.querySelector('.site-model-stage');
    const canvas = root.querySelector('.site-model-canvas');
    const model = await loadModel(THREE, root.dataset.siteModel, advance);
    const preparedSheet = await prepareSurface(model);
    advance();
    await breathe();
    const view = buildScene(THREE, canvas, model, preparedSheet);
    advance();
    const redraw = { needed: true };
    const sun = createSun(stage, root.querySelector('.site-model-sun'), root.querySelector('.site-model-sun-arc path'), arcDeg => {
        view.setSun(arcDeg);
        redraw.needed = true;
    });
    const handle = root.querySelector('.site-model-drop');
    const rail = root.querySelector('.site-model-rail');
    const size = wireSize(stage, rail, handle, view, sun, redraw);
    await warmUp(view, model, advance);
    const reduced = prefersReducedMotion();
    const turn = createTurn(reduced);
    const parts = {
        stage,
        size,
        redraw,
        lastKey: '',
        handle,
        rail,
        handleShift: '',
        turn,
        stopTurning: wireAutoTurn(root, turn),
        descent: createDescent(reduced),
        compass: createCompass(root.querySelector('.site-model-compass'), state.lang),
        pin: createPin(root.querySelector('.site-model-pin')),
        pinPoint: new THREE.Vector3(),
        ariaTime: 0,
    };
    on(EVENTS.LANGUAGE_CHANGE, ({ lang }) => parts.compass.setLanguage(lang));
    wireTurn(stage, turn, root);
    link.turn = turn;
    if (link.wantedAngle !== null) turn.turnTo(link.wantedAngle, 0);
    wireDescent(parts.handle, parts.rail, parts.descent);
    wireEye(root, view, redraw);
    if (fill) fill.style.transform = 'scaleX(1)';
    root.classList.remove('is-loading');
    runLoop(view, model, parts, root);
}

/**
 * On a phone the polaroid moves from above the text to just above the 3D: touching it turns the
 * model, which then stays in view (Even, 27/10/2026: full phone friendly). It goes back to its
 * place if the screen widens.
 */
function placePolaroid(wrap, root) {
    const home = document.createComment('polaroid');
    wrap.before(home);
    const phone = window.matchMedia(PHONE_MEDIA_QUERY);
    const place = () => {
        if (phone.matches) root.before(wrap);
        else home.after(wrap);
    };
    place();
    phone.addEventListener('change', place);
}

/** Starts each site model on the page when it comes near the screen. */
export function initSiteModel() {
    document.querySelectorAll('[data-site-model]').forEach(root => {
        // From here the photo of the model is only the fallback (site-model.css).
        root.classList.add('has-script');
        // The polaroid of the real model turns the 3D; before it is loaded, the angle is kept for later.
        const link = { turn: null, wantedAngle: null };
        const polaroid = root.closest('.panel')?.querySelector('.site-model-polaroid');
        if (polaroid) {
            placePolaroid(polaroid.parentElement, root);
            createPolaroid(polaroid, (angle, direction) => {
                if (link.turn) link.turn.turnTo(angle, direction);
                else link.wantedAngle = angle;
            }, (photos, index) => {
                openGallery(photos.map(photo => ({ url: photo.dataset.full, altKey: 'alt_model_photo' })), index);
            });
        }
        onceVisible(root, () => start(root, link).catch(error => {
            root.classList.remove('is-loading');
            showPhoto(root);
            console.warn('Site model unavailable:', error);
        }), { rootMargin: LOAD_MARGIN });
    });
}
