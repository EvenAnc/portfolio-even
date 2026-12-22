/**
 * PATERR location map, v4 (Even, 03/12/2026). Ten images made once from OpenStreetMap data (one per zoom
 * step, twice wider each time, from the street to the whole Léman: carte_v4.py), self-hosted, no third
 * party, no cookie. The page only moves and scales them (a transform on each image: no map redrawn at
 * every frame, which made v3 jerky). Live on top: the outline of Vevey in red, the street name, the names
 * of the lake, of Vevey and of a few towns, the office pin.
 * There is no free pan (Even: dragging the map is useless): the view has one parameter, its width, and its
 * centre stays over the office, which only drifts a little right of centre far away (v5, carte_v5.py). Zoom: the three labels,
 * + and - (held: continuous; clicked again and again: faster), a double click, a pinch, Ctrl and the
 * wheel. The wheel alone keeps scrolling the page, which is never held.
 */

import { prefersReducedMotion } from './core/env.js';
import { on, EVENTS } from './core/state.js';
import { t } from './i18n/i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Widths (m) of the three labelled steps.
const STEP_WIDTHS = { lake: 90000, town: 4200, street: 150 };
// Share of the gap to the target closed in one second (log scale).
const FOLLOW_RATE = 7;
const HOLD_RATE = Math.log(3.2);
const CLICK_FACTOR = 2;
const HOLD_DELAY_MS = 220;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// 0 below a, 1 above b, smooth between (on the log of the width).
const ramp = (w, a, b) => {
    const x = clamp((Math.log(w) - Math.log(a)) / (Math.log(b) - Math.log(a)), 0, 1);
    return x * x * (3 - 2 * x);
};
const mix = (a, b, x) => a + (b - a) * x;

function frameSize(map) {
    const box = map.frame.getBoundingClientRect();
    return { fw: box.width || 1, fh: box.height || 1 };
}

// The centre of the view for a width (Even, 03/12 evening: the zoom out must stay over the office): the
// office in the middle close up, then drifting slowly right of centre and up (shift, shiftY of the width
// far away), so that the whole lake opens on the left without the view ever leaving Vevey.
function centre(map, w) {
    const { office, shift, shiftY, near, far } = map.data;
    const k = ramp(w, near, far);
    return { x: office[0] - shift * k * w, y: office[1] + shiftY * k * w };
}

// Opacity of each step: full within 0.35 of its width (log 2), gone at its span; the coarsest one shown
// stays opaque underneath, so that nothing of the frame shows through a cross-fade.
function stepOpacities(map, w) {
    const { steps, span } = map.data;
    const f = Math.log2(w / steps[0].w);
    const out = steps.map((step, k) => {
        if (!step.img || !step.ready) return 0;
        return clamp((span - Math.abs(f - k)) / (span - 0.35), 0, 1);
    });
    let base = -1;
    out.forEach((o, k) => { if (o > 0) base = k; });
    if (base === -1) {
        // nothing ready for this width yet: the nearest ready step, whatever its width
        let best = Infinity;
        steps.forEach((step, k) => { if (step.ready && Math.abs(f - k) < best) { best = Math.abs(f - k); base = k; } });
    }
    if (base !== -1) out[base] = 1;
    return out;
}

function placeSteps(map, view) {
    const { fw } = frameSize(map);
    const opacities = stepOpacities(map, view.w);
    map.data.steps.forEach((step, k) => {
        if (!step.img) return;
        const o = opacities[k];
        step.img.style.visibility = o > 0 ? 'visible' : 'hidden';
        if (o <= 0) return;
        const [x0, y0] = step.box;
        const scale = step.w / view.w;
        const tx = (x0 - view.left) * fw / view.w;
        const ty = (y0 - view.top) * fw / view.w;
        step.img.style.opacity = String(o);
        step.img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    });
}

// A point of the map (m) to a point of the frame (px).
function toFrame(view, fw, x, y) {
    return { x: (x - view.left) * fw / view.w, y: (y - view.top) * fw / view.w };
}

function placeLabel(el, p, opacity, size) {
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    el.style.opacity = String(opacity);
    if (size) el.style.fontSize = `${size}rem`;
}

// Names and live lines: Vevey big until it is only a red dot (then its name sits by the pin), the lake
// lower and larger as the view widens, a few towns far away, the street name close up.
function placeLive(map, view) {
    const { fw } = frameSize(map);
    const { overlay, office } = map.data;
    const w = view.w;
    map.over.setAttribute('viewBox', `${view.left} ${view.top} ${view.w} ${view.h}`);
    map.veveyLine.style.opacity = String(ramp(w, 900, 1800) * (1 - ramp(w, 16000, 30000)));
    map.streetName.style.opacity = String(1 - ramp(w, 280, 520));

    const far = ramp(w, 12000, 26000);
    const top = toFrame(view, fw, overlay.veveyTop[0], overlay.veveyTop[1]);
    const pin = toFrame(view, fw, office[0], office[1]);
    // names scale with the frame (a phone frame is half as wide); far away, Vevey's name goes to the left of
    // its dot when the right edge is too close
    const fit = clamp(fw / 785, 0.6, 1);
    const half = 16 + map.labels.vevey.offsetWidth / 2;
    const side = pin.x + 2 * half > fw - 6 ? -half : half;
    const vevey = { x: mix(top.x, pin.x + side, far), y: mix(top.y - 22, pin.y, far) };
    placeLabel(map.labels.vevey, vevey, ramp(w, 700, 1300), mix(2.4, 1.35, far) * fit);
    map.pin.classList.toggle('is-far', far > 0.5);

    // the lake's name, on the water left of Vevey at a fixed share of the view (so it never leaves the frame),
    // until it reaches the open water between Lausanne and Évian; larger as the view widens
    const k = ramp(w, 1500, 90000);
    const lakeAt = { x: Math.max(overlay.lake[0], office[0] - 300 - 0.27 * w * ramp(w, 1500, 8000)), y: mix(office[1] + 900, overlay.lake[1], k) };
    // never wider than a fifth of the frame: on a narrow frame the whole lake is small, and the name ran over
    // the shores (Even, 03/12/2026); its width per rem is read from the last frame drawn
    let lakeSize = mix(1.25, 2.9, ramp(w, 1500, 60000)) * fit;
    const lakeEl = map.labels.lake;
    const drawnRem = parseFloat(lakeEl.style.fontSize);
    if (lakeEl.offsetWidth && drawnRem) lakeSize = Math.min(lakeSize, 0.2 * fw / (lakeEl.offsetWidth / drawnRem));
    placeLabel(lakeEl, toFrame(view, fw, lakeAt.x, lakeAt.y), ramp(w, 900, 1500), lakeSize);

    const towns = ramp(w, 16000, 26000);
    // a town too close to Vevey's name (Montreux on a phone) gives way to it
    map.labels.towns.forEach(item => {
        const at = toFrame(view, fw, item.x, item.y);
        // kept whole inside the frame: on a folded phone Genève was cut by the left edge (08/12/2026)
        const halfName = item.el.offsetWidth / 2 + 4;
        if (item.el.offsetWidth && fw > 2 * halfName) at.x = clamp(at.x, halfName, fw - halfName);
        const clear = Math.hypot(at.x - vevey.x, (at.y - vevey.y) * 2) > half + item.el.offsetWidth / 2;
        placeLabel(item.el, at, clear ? towns : 0);
    });
    map.pin.style.setProperty('--x', `${pin.x}px`);
    map.pin.style.setProperty('--y', `${pin.y}px`);
}

function render(map) {
    if (!map.data) return;
    const { fw, fh } = frameSize(map);
    const w = map.view;
    const c = centre(map, w);
    const h = w * fh / fw;
    const view = { w, h, left: c.x - w / 2, top: c.y - h / 2 };
    placeSteps(map, view);
    placeLive(map, view);
    const gap = step => Math.abs(Math.log(STEP_WIDTHS[step.dataset.step] / map.target));
    let nearest = map.steps[0];
    map.steps.forEach(step => { if (gap(step) < gap(nearest)) nearest = step; });
    map.steps.forEach(step => step.classList.toggle('is-active', step === nearest));
    loadAround(map, w);
}

const bound = (map, w) => clamp(w, map.data ? map.data.min : 120, map.data ? map.data.max : 75000);

function tick(map, now) {
    const dt = Math.min(0.05, (now - (map.last || now)) / 1000);
    map.last = now;
    if (map.hold) map.target = bound(map, map.target / Math.exp(map.hold * HOLD_RATE * dt));
    const a = prefersReducedMotion() ? 1 : 1 - Math.exp(-FOLLOW_RATE * dt);
    map.view = Math.exp(mix(Math.log(map.view), Math.log(map.target), a));
    const still = Math.abs(Math.log(map.target / map.view)) < 0.002;
    if (still && !map.hold) map.view = map.target;
    render(map);
    if (still && !map.hold) {
        map.loopId = 0;
        map.last = 0;
        return;
    }
    map.loopId = requestAnimationFrame(next => tick(map, next));
}

function run(map) {
    if (!map.loopId) map.loopId = requestAnimationFrame(now => tick(map, now));
}

function goTo(map, w) {
    map.target = bound(map, w);
    run(map);
}

// Images of the steps near the current width, the next one in the way of the zoom first.
function loadAround(map, w) {
    const f = Math.log2(w / map.data.steps[0].w);
    map.data.steps.forEach((step, k) => {
        if (step.img || Math.abs(f - k) > 1.2) return;
        const img = new Image();
        img.className = 'pm-level';
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        const { fw } = frameSize(map);
        img.style.width = `${(step.box[2] - step.box[0]) * fw / step.w}px`;
        img.style.visibility = 'hidden';
        img.src = `${map.base}${step.src}`;
        step.img = img;
        map.levels.append(img);
        img.decode().then(() => {
            step.ready = true;
            render(map);
        }, () => {});
    });
}

function sizeSteps(map) {
    const { fw } = frameSize(map);
    map.data.steps.forEach(step => { if (step.img) step.img.style.width = `${(step.box[2] - step.box[0]) * fw / step.w}px`; });
}

// Length along the street of its point closest to the office: the name is written there, in front of
// the building (as v3).
function nearestLength(path, point) {
    const total = path.getTotalLength();
    let best = 0;
    let bestGap = Infinity;
    for (let at = 0; at <= total; at += 1) {
        const p = path.getPointAtLength(at);
        const gap = Math.hypot(p.x - point[0], p.y - point[1]);
        if (gap < bestGap) {
            bestGap = gap;
            best = at;
        }
    }
    return best;
}

// A name with a key follows the language switch (i18n.js).
function label(cls, text, key) {
    const el = document.createElement('span');
    el.className = `pm-label ${cls}`;
    el.setAttribute('aria-hidden', 'true');
    el.textContent = key ? t(key) : text;
    if (key) el.dataset.i18n = key;
    return el;
}

// The live layer: outline of Vevey, the street (its name along it), in metres; the names in HTML.
function buildLive(map) {
    const { overlay } = map.data;
    const over = document.createElementNS(SVG_NS, 'svg');
    over.setAttribute('class', 'pm-over');
    over.setAttribute('aria-hidden', 'true');
    over.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    // the commune reaches into the lake: the water around Vevey masks its outline (only the town on land)
    over.innerHTML = '<defs><mask id="pm-land" maskUnits="userSpaceOnUse" x="-60000" y="-60000" width="120000" height="120000">'
        + `<rect x="-60000" y="-60000" width="120000" height="120000" fill="#fff"/><path d="${overlay.water}" fill="#000"/></mask></defs>`
        + `<path class="pm-vevey" mask="url(#pm-land)" d="${overlay.vevey}"/><path id="pm-street" class="pm-street-line" d="${overlay.street}"/>`
        + '<text class="pm-street-name" font-size="6" dy="2.2" text-anchor="middle"><textPath href="#pm-street">RUE DE LA MADELEINE</textPath></text>';
    // above the step images, under the names and the pin
    map.levels.after(over);
    map.over = over;
    map.veveyLine = over.querySelector('.pm-vevey');
    map.streetName = over.querySelector('.pm-street-name');
    map.streetName.querySelector('textPath').setAttribute('startOffset', String(nearestLength(over.querySelector('#pm-street'), map.data.office)));
    const layer = document.createElement('div');
    layer.className = 'pm-labels';
    map.labels = {
        vevey: label('pm-label--town', 'VEVEY'),
        lake: label('pm-label--lake', '', 'paterr_map_lake'),
        towns: overlay.towns.map(town => ({ ...town, el: label('pm-label--far', town.name, town.name === 'Genève' ? 'paterr_map_geneva' : '') })),
    };
    layer.append(map.labels.lake, ...map.labels.towns.map(item => item.el), map.labels.vevey);
    map.frame.append(layer);
}

async function loadMap(map) {
    if (map.loading) return;
    map.loading = true;
    const response = await fetch(map.frame.dataset.src);
    if (!response.ok) return;
    map.data = await response.json();
    map.base = map.frame.dataset.src.replace(/[^/]*$/, '');
    map.levels = document.createElement('div');
    map.levels.className = 'pm-levels';
    map.frame.prepend(map.levels);
    buildLive(map);
    map.view = bound(map, map.view);
    map.target = map.view;
    render(map);
}

// Two fingers: their distance zooms. One finger does nothing here (the page scrolls).
function watchPinch(map) {
    const points = new Map();
    let last = null;
    map.frame.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch') return;
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
        last = null;
    });
    map.frame.addEventListener('pointermove', event => {
        if (!points.has(event.pointerId) || !map.data) return;
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (points.size < 2) return;
        const [a, b] = [...points.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (last) goTo(map, map.target * last / dist);
        last = dist;
    });
    const end = event => {
        points.delete(event.pointerId);
        last = null;
    };
    map.frame.addEventListener('pointerup', end);
    map.frame.addEventListener('pointercancel', end);
}

// + and -: held, a continuous zoom; a short press, one step; quick presses add up.
function watchZoomButton(map, button) {
    const sign = button.dataset.zoom === 'in' ? 1 : -1;
    let pressedAt = 0;
    let timer = 0;
    const release = () => {
        clearTimeout(timer);
        if (!pressedAt) return;
        if (!map.hold) map.target = bound(map, map.target / CLICK_FACTOR ** sign);
        map.hold = 0;
        pressedAt = 0;
        run(map);
    };
    button.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        pressedAt = performance.now();
        timer = setTimeout(() => {
            map.hold = sign;
            run(map);
        }, HOLD_DELAY_MS);
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointerleave', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('click', event => {
        if (event.detail !== 0) return;
        goTo(map, map.target / CLICK_FACTOR ** sign);
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
}

function watchControls(map) {
    map.steps.forEach(step => step.addEventListener('click', () => goTo(map, STEP_WIDTHS[step.dataset.step])));
    map.root.querySelectorAll('[data-zoom]').forEach(button => watchZoomButton(map, button));
    map.frame.addEventListener('dblclick', () => goTo(map, map.target / 2.4));
    // Only with Ctrl (or a trackpad pinch, which sends ctrlKey): the plain wheel scrolls the page.
    map.frame.addEventListener('wheel', event => {
        if (!event.ctrlKey || !map.data) return;
        event.preventDefault();
        goTo(map, map.target * Math.exp(event.deltaY * 0.004));
    }, { passive: false });
    watchPinch(map);
}

function setupMap(root) {
    const map = {
        root,
        frame: root.querySelector('.pm-frame'),
        pin: root.querySelector('.pm-pin'),
        steps: [...root.querySelectorAll('.pm-step[data-step]')],
        data: null,
        view: STEP_WIDTHS.town,
        target: STEP_WIDTHS.town,
        loopId: 0,
        last: 0,
        hold: 0,
        loading: false,
    };
    if (!map.frame || !map.steps.length) return;
    watchControls(map);
    const page = root.closest('.page');
    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            loadMap(map);
        }, { root: page, rootMargin: '150% 0px' });
        observer.observe(root);
    } else {
        loadMap(map);
    }
    // The names change width with the language: placed again.
    on(EVENTS.LANGUAGE_CHANGE, () => render(map));
    new ResizeObserver(() => {
        if (!map.data) return;
        sizeSteps(map);
        render(map);
    }).observe(map.frame);
}

export function initPaterrMap() {
    document.querySelectorAll('[data-paterr-map]').forEach(setupMap);
}
