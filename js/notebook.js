/**
 * Notebook section: hand-ruled lines, and a cached rendering of the
 * torn-paper sheet.
 */

import { whenIdle } from './core/loading.js';

const DEFAULT_PAPER_COLOR = '#f2f0eb';
const LINE_SPACING_PX = 34;
const FIRST_LINE_TOP_PX = 10;
const MIN_SHEET_HEIGHT_PX = 800;
// Lines added past the measured height.
const EXTRA_LINES = 2;
const REDRAW_DEBOUNCE_MS = 200;
// Each line starts, ends and fades a little differently, as if drawn by
// hand: a base value plus a random share of the spread.
const LINE_LEFT_PX = { base: 4, spread: 20 };
const LINE_RIGHT_PX = { base: 6, spread: 35 };
const LINE_OPACITY = { base: 0.18, spread: 0.12 };
const FALLBACK_DRAW_DELAY_MS = 200;
// The paper bitmap: sharp on a Retina screen, never larger (memory).
const MAX_PAPER_RATIO = 2;
const CALM_TIMEOUT_MS = 2000;
// Sides of the sheet that go through the noise filter: up to past the red margin on the left, a few
// pixels on the right. The filter reads a little beyond them.
const LEFT_STRIP_PX = 100;
const RIGHT_STRIP_PX = 12;
const STRIP_BLEED_PX = 14;

// The two rules of the red margin (::before and ::after) are read back
// from the stylesheet: they move on small screens.
function marginRect(sheet, pseudo, height) {
    const style = getComputedStyle(sheet, pseudo);
    if (style.content === 'none') return '';
    return `<rect x="${parseFloat(style.left)}" y="0" width="${parseFloat(style.width)}" `
        + `height="${height}" fill="${style.backgroundColor}"/>`;
}

// The displacement of the filter only shows along the two sides of the sheet and on the red margin
// (the outline of the stylesheet cuts the top and the bottom further in than it reaches): it is
// computed there, the rest is plain paper. Over the whole sheet it froze a slow computer for
// 0.4 s (25/12/2026).
function paperSvg(width, height, background, margins, filterEl) {
    const strip = (id, from, to) => {
        const filter = filterEl.cloneNode(true);
        const region = { id, filterUnits: 'userSpaceOnUse', x: from - STRIP_BLEED_PX, y: -STRIP_BLEED_PX, width: to - from + 2 * STRIP_BLEED_PX, height: height + 2 * STRIP_BLEED_PX };
        Object.entries(region).forEach(([name, value]) => filter.setAttribute(name, value));
        return `<defs>${new XMLSerializer().serializeToString(filter)}`
            + `<clipPath id="${id}-clip"><rect x="${from}" width="${to - from}" height="${height}"/></clipPath></defs>`
            + `<g clip-path="url(#${id}-clip)"><g filter="url(#${id})"><rect width="${width}" height="${height}" fill="${background}"/>${margins}</g></g>`;
    };
    const middle = `<rect x="${LEFT_STRIP_PX}" width="${width - LEFT_STRIP_PX - RIGHT_STRIP_PX}" height="${height}" fill="${background}"/>`;
    const parts = [strip('left', 0, LEFT_STRIP_PX), middle, strip('right', width - RIGHT_STRIP_PX, width)];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}

/** An image ready to be drawn, or null if the browser cannot decode it. */
async function decoded(url) {
    const image = new Image();
    image.src = url;
    try {
        await image.decode();
        return image;
    } catch {
        return null;
    }
}

/** Draws the sheet into a bitmap: resolves with its address, or null. */
async function drawPaper(width, height, svg) {
    const image = await decoded(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    if (!image) return null;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PAPER_RATIO);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => {
        canvas.toBlob(resolve, 'image/png');
    });
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    if (await decoded(url)) return url;
    URL.revokeObjectURL(url);
    return null;
}

/**
 * The hand-cut sides of the sheet come from a noise filter. Live, browsers
 * recomputed it at every frame, up to 600 ms each while the sheet stretched on
 * hover (Firefox on a Mac M1, 11/12/2026). The sheet is drawn a single time
 * into a plain image, once the page is calm; until then its sides are straight.
 */
export function initPaperCache() {
    const sheet = document.querySelector('#notebook-section .notebook-sheet');
    const filterEl = document.getElementById('paper-tear');
    if (!sheet || !filterEl) return;

    let lastSignature = '';
    let lastUrl = '';

    async function paint() {
        const width = sheet.offsetWidth;
        const height = sheet.offsetHeight;
        if (!width || !height) return;
        const background = getComputedStyle(sheet).getPropertyValue('--notebook-bg').trim() || DEFAULT_PAPER_COLOR;
        const margins = marginRect(sheet, '::before', height) + marginRect(sheet, '::after', height);
        const signature = `${width}x${height}|${background}|${margins}`;
        if (signature === lastSignature) return;
        lastSignature = signature;
        const url = await drawPaper(width, height, paperSvg(width, height, background, margins, filterEl));
        // Another size was asked for in the meantime: that one counts.
        if (!url || signature !== lastSignature) {
            if (url) URL.revokeObjectURL(url);
            return;
        }
        sheet.style.backgroundImage = `url("${url}")`;
        sheet.classList.add('is-prerendered');
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = url;
    }

    // Repainted when the sheet changes size (rotation, a language switch
    // that lengthens the text, fonts loading).
    new ResizeObserver(() => whenIdle(paint, CALM_TIMEOUT_MS, CALM_TIMEOUT_MS / 2)).observe(sheet);
}

// Shape of each line, by index. A line draws its random values once: a
// redraw (resize, late fonts) reuses them, so the lines already on display
// keep their look and only new lines take new values.
const lineShapes = [];

// The three draws stay in this order: left, right, opacity.
function lineShape(index) {
    if (!lineShapes[index]) {
        lineShapes[index] = {
            left: LINE_LEFT_PX.base + Math.random() * LINE_LEFT_PX.spread,
            right: LINE_RIGHT_PX.base + Math.random() * LINE_RIGHT_PX.spread,
            opacity: LINE_OPACITY.base + Math.random() * LINE_OPACITY.spread,
        };
    }
    return lineShapes[index];
}

function createLine(index) {
    const line = document.createElement('div');
    line.className = 'notebook-rule';

    const shape = lineShape(index);
    line.style.left = `${shape.left}px`;
    line.style.right = `${shape.right}px`;
    line.style.top = `${FIRST_LINE_TOP_PX + index * LINE_SPACING_PX}px`;
    line.style.opacity = shape.opacity;
    return line;
}

function renderLines(container) {
    const sheet = container.parentElement;
    const height = Math.max(sheet.scrollHeight, sheet.offsetHeight, MIN_SHEET_HEIGHT_PX);
    container.innerHTML = '';

    const lineCount = Math.ceil(height / LINE_SPACING_PX) + EXTRA_LINES;
    for (let index = 0; index < lineCount; index++) {
        container.appendChild(createLine(index));
    }
}

/** Draws the ruled lines of the notebook and keeps them in step with the sheet. */
export function initNotebookLines() {
    const container = document.getElementById('notebook-rules');
    if (!container) return;
    const sheet = container.parentElement;

    // The first notification draws the lines. Later ones redraw them only
    // when the width has changed (window resize, device rotation): the text
    // then reflows and the sheet needs a different number of lines. Height
    // alone is ignored, since the lines themselves and late-loading content
    // would otherwise trigger needless redraws.
    let drawnWidth = null;
    let drawnHeight = null;
    let redrawTimer = null;

    const draw = () => {
        renderLines(container);
        drawnHeight = sheet.offsetHeight;
    };

    new ResizeObserver(entries => {
        const width = Math.round(entries[0].contentRect.width);
        if (drawnWidth === null) {
            drawnWidth = width;
            draw();
            return;
        }
        if (width === drawnWidth) return;
        clearTimeout(redrawTimer);
        redrawTimer = setTimeout(() => {
            drawnWidth = width;
            draw();
        }, REDRAW_DEBOUNCE_MS);
    }).observe(sheet);

    // Fonts that arrive after the first draw change the height of the sheet
    // without changing its width, which the observer above ignores.
    document.fonts.addEventListener('loadingdone', () => {
        if (drawnHeight !== null && sheet.offsetHeight !== drawnHeight) draw();
    });

    // Drawn once regardless, in case the observer is slow to report.
    setTimeout(draw, FALLBACK_DRAW_DELAY_MS);
}
