/**
 * Notebook section: hand-ruled lines, and a cached rendering of the
 * torn-paper sheet for Safari.
 */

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

// Runs a heavy one-off job when the browser is idle (Safari has no
// requestIdleCallback: a short delay instead).
function whenCalm(job) {
    if ('requestIdleCallback' in window) requestIdleCallback(job, { timeout: CALM_TIMEOUT_MS });
    else setTimeout(job, CALM_TIMEOUT_MS / 2);
}

// The two rules of the red margin (::before and ::after) are read back
// from the stylesheet: they move on small screens.
function marginRect(sheet, pseudo, height) {
    const style = getComputedStyle(sheet, pseudo);
    if (style.content === 'none') return '';
    return `<rect x="${parseFloat(style.left)}" y="0" width="${parseFloat(style.width)}" `
        + `height="${height}" fill="${style.backgroundColor}"/>`;
}

function paperSvg(width, height, background, margins, filterMarkup) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
        + `viewBox="0 0 ${width} ${height}"><defs>${filterMarkup}</defs>`
        + `<g filter="url(#paper-tear)"><rect width="${width}" height="${height}" `
        + `fill="${background}"/>${margins}</g></svg>`;
}

/**
 * The sheet carries an feTurbulence filter over the whole section. Safari
 * recomputes it on the CPU on every frame as soon as anything animates
 * elsewhere on the page, and so does any browser drawing without graphics
 * card: home scrolled at 48 images a second on a 1920 x 1080 screen, 60
 * without the live filter (audit 11/12/2026). In every browser, the same
 * sheet is painted once into an SVG image (same filter, same coordinates,
 * same seed). Firefox does not keep that image drawn: it recomputed the
 * filter on every paint, up to 600 ms each while the sheet stretched on
 * hover (Firefox profile from a Mac M1, 11/12/2026). So once the page is
 * calm, the SVG is drawn a single time into a PNG image that replaces it:
 * a plain bitmap that every browser keeps decoded and only scales (a canvas
 * laid over the sheet stretched less smoothly in Firefox on Windows).
 */
export function initSafariPaperCache() {
    if (!CSS.supports('-webkit-hyphens', 'none')) return;
    const sheet = document.querySelector('#notebook-section .notebook-sheet');
    const filterEl = document.getElementById('paper-tear');
    if (!sheet || !filterEl) return;

    const filterMarkup = new XMLSerializer().serializeToString(filterEl);
    let lastSignature = '';
    let lastBitmapUrl = '';

    function paint() {
        const width = sheet.offsetWidth;
        const height = sheet.offsetHeight;
        if (!width || !height) return;
        const background = getComputedStyle(sheet).getPropertyValue('--notebook-bg').trim() || DEFAULT_PAPER_COLOR;
        const margins = marginRect(sheet, '::before', height) + marginRect(sheet, '::after', height);
        const signature = `${width}x${height}|${background}|${margins}`;
        if (signature === lastSignature) return;
        lastSignature = signature;
        const svg = paperSvg(width, height, background, margins, filterMarkup);
        const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        sheet.style.backgroundImage = `url("${url}")`;
        sheet.classList.add('is-prerendered');
        whenCalm(() => rasterize(url, width, height, signature));
    }

    // The SVG drawn once into a bitmap. Kept as the background only if the
    // browser cannot decode it into a canvas.
    async function rasterize(url, width, height, signature) {
        const image = new Image();
        image.src = url;
        try {
            await image.decode();
        } catch {
            return;
        }
        if (signature !== lastSignature) return;
        const ratio = Math.min(window.devicePixelRatio || 1, MAX_PAPER_RATIO);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => {
            canvas.toBlob(resolve, 'image/png');
        });
        if (!blob || signature !== lastSignature) return;
        const bitmapUrl = URL.createObjectURL(blob);
        const bitmap = new Image();
        bitmap.src = bitmapUrl;
        try {
            await bitmap.decode();
        } catch {
            URL.revokeObjectURL(bitmapUrl);
            return;
        }
        if (signature !== lastSignature) {
            URL.revokeObjectURL(bitmapUrl);
            return;
        }
        sheet.style.backgroundImage = `url("${bitmapUrl}")`;
        if (lastBitmapUrl) URL.revokeObjectURL(lastBitmapUrl);
        lastBitmapUrl = bitmapUrl;
    }

    // Repainted when the sheet changes size (rotation, a language switch
    // that lengthens the text, fonts loading).
    new ResizeObserver(paint).observe(sheet);
    paint();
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

// Callers that redraw after a change of layout empty the container first,
// so that the old lines do not count in the height measured here.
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
    const redraw = () => {
        container.innerHTML = '';
        draw();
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
            redraw();
        }, REDRAW_DEBOUNCE_MS);
    }).observe(sheet);

    // Fonts that arrive after the first draw change the height of the sheet
    // without changing its width, which the observer above ignores.
    document.fonts.addEventListener('loadingdone', () => {
        if (drawnHeight !== null && sheet.offsetHeight !== drawnHeight) redraw();
    });

    // Drawn once regardless, in case the observer is slow to report.
    setTimeout(draw, FALLBACK_DRAW_DELAY_MS);
}
