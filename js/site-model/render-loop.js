/**
 * Site model, the drawing loop: each frame applies the turn and the descent to the scene and to
 * what is laid over it (compass, pin, arrow), and lowers the drawing quality on a computer that
 * cannot keep up. Nothing is drawn off screen, nor when nothing has moved.
 */

import { isSoftwareContext } from '../core/device.js';
import { clamp, toRadians } from '../core/math.js';
import { headingOf } from './overlay.js';

// Closer than this, the wooden top gives way to the site view. No extra darkening of the wood on
// the way down: the real shadow of the site view is enough, and the darkened wood showed as a
// dark band in the gap (Even, 26/10/2026: the landing looked buggy).
const TOUCH_GAP = 0.002;
const SHEET_FADE_FROM = 0.15; // the site view fades in between these two shares of the descent:
const SHEET_FADE_TO = 0.7; // nearly transparent, it read as a dark veil (review, 27/10/2026)
const ARIA_EVERY_MS = 400;

/** Applies the turn and the descent to the scene, then draws it. */
function drawFrame(view, model, parts, now, dt) {
    const { turn, descent } = parts;
    turn.step(dt);
    const lift = descent.step(now) * view.liftMax;
    view.pivot.rotation.y = toRadians(turn.angle);
    view.sheet.visible = descent.value > SHEET_FADE_FROM;
    view.sheet.position.y = lift;
    const touching = view.sheet.visible && lift < TOUCH_GAP * model.width;
    view.wood.top.visible = !touching;
    const fade = clamp((descent.value - SHEET_FADE_FROM) / (SHEET_FADE_TO - SHEET_FADE_FROM), 0, 1);
    fadeSheet(view.sheet, fade * fade * (3 - 2 * fade), touching);
    // Drawn only when something changed: a model at rest no longer redraws 60 times a second.
    const key = `${turn.angle.toFixed(3)}|${descent.value.toFixed(4)}`;
    const drawn = parts.redraw.needed || key !== parts.lastKey;
    if (drawn) {
        parts.lastKey = key;
        parts.redraw.needed = false;
        view.renderer.render(view.scene, view.camera);
    }
    return { drawn, touching, settled: !descent.moving && (descent.value === 0 || descent.value === 1) };
}

/**
 * The site view fades in as it comes down: it no longer appears cut by the top edge of the view.
 * It casts its shadow only once landed: on the way, its shadow floated by the arrow and darkened
 * the wood in a band (second blind review, 27/10/2026).
 */
function fadeSheet(sheet, opacity, landed) {
    sheet.children.forEach(part => {
        const { material } = part;
        const transparent = opacity < 1;
        if (material.transparent !== transparent) {
            material.transparent = transparent;
            material.needsUpdate = true;
        }
        material.opacity = opacity;
        part.castShadow = landed;
    });
}

/**
 * Compass, pin, arrow position and the values read by screen readers. Sizes come from the resize
 * observers, never read here: a size read after the writes of the previous frame forced a layout
 * of the whole page at every frame, and the page stuttered while scrolling past the model (audit
 * 11/12/2026).
 */
function drawOverlay(view, model, parts, frame, now) {
    const { compass, pin, size, stage, handle, rail, descent, turn } = parts;
    const heading = headingOf(turn.angle, model.desc.north);
    compass.update(heading);
    parts.pinPoint.set(...model.desc.pin);
    view.pivot.localToWorld(parts.pinPoint).project(view.camera);
    pin.update((parts.pinPoint.x + 1) / 2 * size.width, (1 - parts.pinPoint.y) / 2 * size.height, frame.settled);
    rail.classList.toggle('is-down', descent.value > 0.02);
    rail.classList.toggle('is-landed', frame.touching);
    const shift = `translate3d(0, ${(descent.value * size.travel).toFixed(1)}px, 0)`;
    if (shift !== parts.handleShift) {
        parts.handleShift = shift;
        handle.style.transform = shift;
    }
    if (now - parts.ariaTime > ARIA_EVERY_MS) {
        parts.ariaTime = now;
        stage.setAttribute('aria-valuenow', String(Math.round(heading) % 360));
        handle.setAttribute('aria-valuenow', String(Math.round(descent.value * 100)));
    }
}

// A computer whose graphics card cannot keep up gets a lighter model rather than a stuttering
// page (Even, 11/12/2026: no lag at all): over SLOW_FRAMES drawn frames, or one second, averaging
// more than SLOW_MS, the drawing resolution goes down a step, then the shadow map. Still slow at
// the lightest, the slow turn stops: the model then only draws when the visitor turns it, and the
// page stays fluid (measured without graphics card: 5 images a second while turning, 60 at rest).
const SLOW_FRAMES = 45;
const SLOW_WINDOW_S = 1;
const SLOW_MS = 22;
const PIXEL_RATIOS = [1.5, 1.25, 1];

function createQuality(view, parts, onTooSlow) {
    let count = 0;
    let total = 0;
    let ratioStep = PIXEL_RATIOS.findIndex(ratio => ratio < view.renderer.getPixelRatio());
    if (ratioStep < 0) ratioStep = PIXEL_RATIOS.length;
    const lower = () => {
        if (ratioStep < PIXEL_RATIOS.length) {
            view.renderer.setPixelRatio(PIXEL_RATIOS[ratioStep++]);
            view.renderer.setSize(parts.size.width, parts.size.height, false);
            return true;
        }
        return view.lowerShadows();
    };
    let exhausted = false;
    // Drawn by the processor: starts at the lightest.
    if (isSoftwareContext(view.renderer.getContext())) {
        while (lower()) { /* down to the lightest */ }
        exhausted = true;
        onTooSlow();
    }
    return {
        sample(dt) {
            if (exhausted) return;
            count += 1;
            total += dt;
            if (count < SLOW_FRAMES && (total < SLOW_WINDOW_S || count < 4)) return;
            if (total / count * 1000 > SLOW_MS) {
                exhausted = !lower();
                parts.redraw.needed = true;
                if (exhausted) onTooSlow();
            }
            count = 0;
            total = 0;
        },
        reset() {
            count = 0;
            total = 0;
        },
    };
}

/** Without the 3D: the photo of the model alone, and no control left on the stage. */
export function showPhoto(root) {
    root.classList.add('is-unavailable');
    const stage = root.querySelector('.site-model-stage');
    ['tabindex', 'role', 'aria-orientation', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-label', 'data-i18n-aria']
        .forEach(name => stage.removeAttribute(name));
}

/**
 * Runs the drawing loop while the model is on screen and the tab is visible.
 * @param {object} view the scene (scene.js)
 * @param {object} model the model (loader.js)
 * @param {object} parts what moves or is laid over the scene, and the elements it drives
 * @param {HTMLElement} root the [data-site-model] element
 */
export function runLoop(view, model, parts, root) {
    const quality = createQuality(view, parts, parts.stopTurning);
    let frameId = 0;
    let last = 0;
    let onScreen = false;
    const tick = now => {
        frameId = requestAnimationFrame(tick);
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
        last = now;
        const frame = drawFrame(view, model, parts, now, dt);
        drawOverlay(view, model, parts, frame, now);
        if (frame.drawn && dt > 0) quality.sample(dt);
        else quality.reset();
        if (!root.classList.contains('is-ready')) root.classList.add('is-ready');
    };
    const update = () => {
        const run = onScreen && !document.hidden && !root.classList.contains('is-unavailable');
        if (run && !frameId) {
            last = 0;
            frameId = requestAnimationFrame(tick);
        } else if (!run && frameId) {
            cancelAnimationFrame(frameId);
            frameId = 0;
        }
    };
    new IntersectionObserver(entries => {
        onScreen = entries[entries.length - 1].isIntersecting;
        update();
    }).observe(parts.stage);
    document.addEventListener('visibilitychange', update);
    view.renderer.domElement.addEventListener('webglcontextlost', () => {
        showPhoto(root);
        update();
    });
}
