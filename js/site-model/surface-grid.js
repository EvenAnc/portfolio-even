/**
 * Site model, the grid of the site view: relief of the wooden top plus the height of the trees
 * and buildings. Shared by the worker (surface-worker.js) and by the page, its fallback
 * (sheet.js), so that both build the same relief.
 */

const EDGE_FADE = 0.02; // of the width, from each edge

function bilinear(values, width, height, x, y) {
    const x0 = Math.min(width - 2, Math.max(0, Math.floor(x)));
    const y0 = Math.min(height - 2, Math.max(0, Math.floor(y)));
    const fx = Math.min(1, Math.max(0, x - x0));
    const fy = Math.min(1, Math.max(0, y - y0));
    const i = y0 * width + x0;
    return values[i] * (1 - fx) * (1 - fy) + values[i + 1] * fx * (1 - fy) +
        values[i + width] * (1 - fx) * fy + values[i + width + 1] * fx * fy;
}

/** Heights of the wooden top in model units, from its positions stored as normalised 16-bit integers. */
function topHeights(desc, topY) {
    const [rows, cols] = desc.grid;
    const y0 = desc.boundsMin[1];
    const sy = desc.boundsMax[1] - desc.boundsMin[1];
    const heights = new Float32Array(rows * cols);
    for (let i = 0; i < heights.length; i++) heights[i] = y0 + topY[i] / 65535 * sy;
    return { heights, rows, cols };
}

/** The two triangles of each square of the grid. */
function gridIndex(rows, cols) {
    const index = new Uint32Array((rows - 1) * (cols - 1) * 6);
    let k = 0;
    for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
            const a = r * cols + c;
            const b = a + 1;
            const d = a + cols;
            index[k++] = a;
            index[k++] = d;
            index[k++] = b;
            index[k++] = b;
            index[k++] = d;
            index[k++] = d + 1;
        }
    }
    return index;
}

/**
 * Positions, photo coordinates and triangles of the site view.
 * @param {object} desc description of the model: grid, bounds, vegetation
 * @param {Uint16Array} topY stored heights of the wooden top, row by row
 * @param {{levels: Uint8Array, width: number, height: number}|null} vegetation
 * @param {number} cols columns of the grid
 * @returns {{positions: Float32Array, uvs: Float32Array, index: Uint32Array, rows: number}}
 */
export function buildGrid(desc, topY, vegetation, cols) {
    const top = topHeights(desc, topY);
    const [x0, , z0] = desc.boundsMin;
    const [x1, , z1] = desc.boundsMax;
    const rows = Math.max(2, Math.round(cols * (z1 - z0) / (x1 - x0)));
    const veg = desc.vegetation || {};
    const perLevel = (veg.metresPerLevel || 0) * (veg.unitsPerMetre || 0) * (veg.exaggeration || 1);
    const positions = new Float32Array(rows * cols * 3);
    const uvs = new Float32Array(rows * cols * 2);
    for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1);
        for (let c = 0; c < cols; c++) {
            const u = c / (cols - 1);
            const i = r * cols + c;
            let y = bilinear(top.heights, top.cols, top.rows, u * (top.cols - 1), t * (top.rows - 1));
            // Trees fade out on the last 2 % towards the edge: standing on the edge, they raised the
            // site view above the wooden sides, and its edge showed as a pale band (Even, 26/10/2026).
            const edgeFade = Math.min(1, Math.min(u, 1 - u, t, 1 - t) / EDGE_FADE);
            if (vegetation) y += edgeFade * perLevel * bilinear(vegetation.levels, vegetation.width, vegetation.height, u * (vegetation.width - 1), t * (vegetation.height - 1));
            // Written one by one: a small array per point cost a long pause on phones (08/12/2026).
            positions[i * 3] = x0 + u * (x1 - x0);
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z0 + t * (z1 - z0);
            uvs[i * 2] = u;
            uvs[i * 2 + 1] = 1 - t;
        }
    }
    return { positions, uvs, index: gridIndex(rows, cols), rows };
}
