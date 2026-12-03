/**
 * PATERR location map (Even, 02/12/2026): a white and grey map of Vevey built from OpenStreetMap
 * data into one self-hosted SVG (no tiles, no third party, no cookie). The visitor zooms with three
 * named steps, the + and - stickers (held: continuous zoom; clicked again and again: faster), a double
 * click, a pinch or Ctrl and the wheel; the wheel alone
 * keeps scrolling the page, which is never held. Close up, the street name appears along the street.
 * The map is in metres around the office; the view is a viewBox animated between two states.
 */

import { prefersReducedMotion } from './core/env.js';
import { t } from './i18n/i18n.js';

const MIN_WIDTH = 110;
const MAX_WIDTH = 11000;
// Below this width (in metres) the street name shows and the town names fade.
const CLOSE_WIDTH = 300;
// The view follows its target smoothly: the share of the gap closed in one second (log scale for the
// width). Repeated clicks move the target further, so they zoom faster (Even, 03/12/2026).
const FOLLOW_RATE = 7;
// Zoom while a button is held: factor per second.
const HOLD_RATE = Math.log(3.2);
// One click: factor of a step.
const CLICK_FACTOR = 2;
// A press longer than this is a hold, not a click.
const HOLD_DELAY_MS = 220;
const BOUNDS = { x: 7000, y: 4500 };
const SVG_NS = 'http://www.w3.org/2000/svg';

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function frameSize(map) {
    const box = map.frame.getBoundingClientRect();
    return { width: box.width || 1, height: box.height || 1 };
}

// Keeps a view inside the data.
function bound(map, view) {
    const { width: fw, height: fh } = frameSize(map);
    const width = clamp(view.width, MIN_WIDTH, Math.min(MAX_WIDTH, 2 * BOUNDS.y * fw / fh));
    const height = width * fh / fw;
    const cx = clamp(view.cx, -BOUNDS.x + width / 2, BOUNDS.x - width / 2);
    const cy = clamp(view.cy, -BOUNDS.y + height / 2, BOUNDS.y - height / 2);
    return { cx, cy, width };
}

function render(map) {
    const { width: fw, height: fh } = frameSize(map);
    const { cx, cy, width } = map.view;
    const height = width * fh / fw;
    map.svg.setAttribute('viewBox', `${cx - width / 2} ${cy - height / 2} ${width} ${height}`);
    const px = (map.office.x - (cx - width / 2)) / width * fw;
    const py = (map.office.y - (cy - height / 2)) / height * fh;
    map.pin.style.setProperty('--x', `${px}px`);
    map.pin.style.setProperty('--y', `${py}px`);
    map.frame.classList.toggle('is-close', width < CLOSE_WIDTH);
    const gap = step => Math.abs(Math.log(Number(step.dataset.width) / map.target.width));
    let nearest = map.steps[0];
    map.steps.forEach(step => { if (gap(step) < gap(nearest)) nearest = step; });
    map.steps.forEach(step => step.classList.toggle('is-active', step === nearest));
}

// Moves the view at once (drag, pinch, wheel): the target follows.
function setView(map, view) {
    map.view = bound(map, view);
    map.target = { ...map.view };
    if (map.svg) render(map);
}

// One animation loop: the view eases towards the target; a held button keeps moving the target.
function tick(map, now) {
    const dt = Math.min(0.05, (now - (map.last || now)) / 1000);
    map.last = now;
    if (map.hold) {
        const k = Math.exp(map.hold * HOLD_RATE * dt);
        zoomTarget(map, k);
    }
    const goal = map.target;
    const v = map.view;
    const a = prefersReducedMotion() ? 1 : 1 - Math.exp(-FOLLOW_RATE * dt);
    const width = Math.exp(Math.log(v.width) + (Math.log(goal.width) - Math.log(v.width)) * a);
    map.view = bound(map, { cx: v.cx + (goal.cx - v.cx) * a, cy: v.cy + (goal.cy - v.cy) * a, width });
    if (map.svg) render(map);
    const still = Math.abs(Math.log(goal.width / map.view.width)) < 0.002 && Math.hypot(goal.cx - map.view.cx, goal.cy - map.view.cy) < map.view.width * 0.001;
    if (still && !map.hold) {
        map.view = { ...goal };
        if (map.svg) render(map);
        map.loopId = 0;
        map.last = 0;
        return;
    }
    map.loopId = requestAnimationFrame(next => tick(map, next));
}

function run(map) {
    if (!map.loopId) map.loopId = requestAnimationFrame(now => tick(map, now));
}

function goTo(map, target) {
    map.target = bound(map, target);
    run(map);
}

// Zooms the target by a factor (above 1: closer). Going closer drifts towards the office, so that a
// few clicks always land on the street.
function zoomTarget(map, factor) {
    const goal = map.target;
    const width = clamp(goal.width / factor, MIN_WIDTH, MAX_WIDTH);
    const pull = factor > 1 ? 1 - width / goal.width : 0;
    map.target = bound(map, { cx: goal.cx + (map.office.x - goal.cx) * pull, cy: goal.cy + (map.office.y - goal.cy) * pull, width });
}

// Zooms by a factor around a point of the frame (in pixels), which stays under the pointer.
function zoomAt(map, factor, fx, fy) {
    const { width: fw, height: fh } = frameSize(map);
    const { cx, cy, width } = map.view;
    const height = width * fh / fw;
    const mx = cx - width / 2 + fx / fw * width;
    const my = cy - height / 2 + fy / fh * height;
    const nw = clamp(width / factor, MIN_WIDTH, MAX_WIDTH);
    const k = nw / width;
    return { cx: mx + (cx - mx) * k, cy: my + (cy - my) * k, width: nw };
}

function label(text, x, y, size, extra) {
    const node = document.createElementNS(SVG_NS, 'text');
    node.setAttribute('class', `m-label ${extra}`);
    node.setAttribute('x', String(x));
    node.setAttribute('y', String(y));
    node.setAttribute('font-size', String(size));
    node.setAttribute('text-anchor', 'middle');
    node.textContent = text;
    return node;
}

// Length along the street of its point closest to the office: the name is written there, in front
// of the building.
function nearestLength(path, point) {
    if (!path) return 0;
    const total = path.getTotalLength();
    let best = 0;
    let bestGap = Infinity;
    for (let at = 0; at <= total; at += 1) {
        const p = path.getPointAtLength(at);
        const gap = Math.hypot(p.x - point.x, p.y - point.y);
        if (gap < bestGap) {
            bestGap = gap;
            best = at;
        }
    }
    return best;
}

// Town and lake names from afar, the street name along the street close up.
function addLabels(map) {
    const svg = map.svg;
    svg.append(label('VEVEY', -330, -380, 64, 'm-label--far'));
    svg.append(label(t('paterr_map_lake'), 120, 640, 70, 'm-label--far'));
    const street = document.createElementNS(SVG_NS, 'text');
    street.setAttribute('class', 'm-label m-label--street');
    street.setAttribute('font-size', '6');
    street.setAttribute('dy', '2.4');
    street.setAttribute('text-anchor', 'middle');
    const along = document.createElementNS(SVG_NS, 'textPath');
    along.setAttribute('href', '#m-street');
    along.setAttribute('startOffset', `${nearestLength(svg.querySelector('#m-street'), map.office)}`);
    along.textContent = 'RUE DE LA MADELEINE';
    street.append(along);
    svg.append(street);
}

async function loadMap(map) {
    if (map.loading) return;
    map.loading = true;
    const response = await fetch(map.frame.dataset.src);
    if (!response.ok) return;
    const doc = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
    const svg = document.importNode(doc.documentElement, true);
    svg.setAttribute('class', 'pm-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    const [ox, oy] = (svg.dataset.office || '0 0').split(' ').map(Number);
    map.office = { x: ox, y: oy };
    map.svg = svg;
    map.frame.prepend(svg);
    addLabels(map);
    setView(map, map.view);
}

function watchPointers(map) {
    const points = new Map();
    let last = null;
    map.frame.addEventListener('pointerdown', event => {
        if (event.target.closest('a, button')) return;
        map.target = { ...map.view };
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
        map.frame.setPointerCapture?.(event.pointerId);
        map.frame.classList.add('is-dragging');
        last = null;
    });
    map.frame.addEventListener('pointermove', event => {
        if (!points.has(event.pointerId) || !map.svg) return;
        const before = [...points.values()];
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const after = [...points.values()];
        const { width: fw } = frameSize(map);
        const scale = map.view.width / fw;
        if (after.length === 1) {
            setView(map, { ...map.view, cx: map.view.cx - (after[0].x - before[0].x) * scale, cy: map.view.cy - (after[0].y - before[0].y) * scale });
            return;
        }
        // Two fingers: the distance between them zooms, around their middle.
        const dist = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
        if (last) {
            const box = map.frame.getBoundingClientRect();
            setView(map, zoomAt(map, dist / last, (after[0].x + after[1].x) / 2 - box.left, (after[0].y + after[1].y) / 2 - box.top));
        }
        last = dist;
    });
    const end = event => {
        points.delete(event.pointerId);
        last = null;
        if (!points.size) map.frame.classList.remove('is-dragging');
    };
    map.frame.addEventListener('pointerup', end);
    map.frame.addEventListener('pointercancel', end);
}

// A press on + or - zooms while held; a short press is one step. Steps add up on the target, so
// quick repeated clicks zoom fast.
function watchZoomButton(map, button) {
    const sign = button.dataset.zoom === 'in' ? 1 : -1;
    let pressedAt = 0;
    let timer = 0;
    const release = () => {
        clearTimeout(timer);
        if (!pressedAt) return;
        if (!map.hold) zoomTarget(map, CLICK_FACTOR ** sign);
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
    // Keyboard (Enter, Space): a click without a pointer.
    button.addEventListener('click', event => {
        if (event.detail !== 0) return;
        zoomTarget(map, CLICK_FACTOR ** sign);
        run(map);
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
}

function watchControls(map) {
    map.steps.forEach(step => step.addEventListener('click', () => {
        goTo(map, { cx: Number(step.dataset.cx), cy: Number(step.dataset.cy), width: Number(step.dataset.width) });
    }));
    map.root.querySelectorAll('[data-zoom]').forEach(button => watchZoomButton(map, button));
    map.frame.addEventListener('dblclick', event => {
        const box = map.frame.getBoundingClientRect();
        goTo(map, zoomAt(map, 2.4, event.clientX - box.left, event.clientY - box.top));
    });
    // Only with Ctrl (or a trackpad pinch, which sends ctrlKey): the plain wheel scrolls the page.
    map.frame.addEventListener('wheel', event => {
        if (!event.ctrlKey || !map.svg) return;
        event.preventDefault();
        const box = map.frame.getBoundingClientRect();
        setView(map, zoomAt(map, Math.exp(-event.deltaY * 0.004), event.clientX - box.left, event.clientY - box.top));
    }, { passive: false });
}

function setupMap(root) {
    const map = {
        root,
        frame: root.querySelector('.pm-frame'),
        pin: root.querySelector('.pm-pin'),
        steps: [...root.querySelectorAll('.pm-step')],
        svg: null,
        office: { x: 0, y: 0 },
        view: { cx: 0, cy: 0, width: MAX_WIDTH },
        target: { cx: 0, cy: 0, width: MAX_WIDTH },
        loopId: 0,
        last: 0,
        hold: 0,
        loading: false,
    };
    if (!map.frame || !map.steps.length) return;
    const first = map.steps[0];
    map.view = { cx: Number(first.dataset.cx), cy: Number(first.dataset.cy), width: Number(first.dataset.width) };
    map.target = { ...map.view };
    watchPointers(map);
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
    new ResizeObserver(() => { if (map.svg) setView(map, map.view); }).observe(map.frame);
}

export function initPaterrMap() {
    document.querySelectorAll('[data-paterr-map]').forEach(setupMap);
}
