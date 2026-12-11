/**
 * Site model, the site view computed away from the page: reads the vegetation map and builds the
 * grid of the site view (positions, photo coordinates, triangles, normals, bounding sphere). On
 * the page itself this took a third of a second in one go on a computer, more on a phone, and the
 * page stopped scrolling while the 3D got ready (audit 11/12/2026). Same results as the page
 * version of sheet.js, which stays as the fallback: same sampling, same normals as three.js
 * computeVertexNormals, same sphere as computeBoundingSphere.
 */

const EDGE_FADE = 0.02; // of the width, from each edge (same value as sheet.js)

function bilinear(values, width, height, x, y) {
    const x0 = Math.min(width - 2, Math.max(0, Math.floor(x)));
    const y0 = Math.min(height - 2, Math.max(0, Math.floor(y)));
    const fx = Math.min(1, Math.max(0, x - x0));
    const fy = Math.min(1, Math.max(0, y - y0));
    const i = y0 * width + x0;
    return values[i] * (1 - fx) * (1 - fy) + values[i + 1] * fx * (1 - fy) +
        values[i + width] * (1 - fx) * fy + values[i + width + 1] * fx * fy;
}

async function greyLevels(url) {
    if (!url) return null;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`vegetation map ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const rgba = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const levels = new Uint8Array(bitmap.width * bitmap.height);
    for (let i = 0; i < levels.length; i++) levels[i] = rgba[i * 4];
    bitmap.close();
    return { width: canvas.width, height: canvas.height, levels };
}

/** Heights of the wooden top: the first rows x cols positions of the model, stored as normalised 16-bit integers. */
function topHeights(desc, topY) {
    const [rows, cols] = desc.grid;
    const y0 = desc.boundsMin[1];
    const sy = desc.boundsMax[1] - desc.boundsMin[1];
    const heights = new Float32Array(rows * cols);
    for (let i = 0; i < heights.length; i++) heights[i] = y0 + topY[i] / 65535 * sy;
    return { heights, rows, cols };
}

function surface(desc, topY, vegetation, cols) {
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
            const edgeFade = Math.min(1, Math.min(u, 1 - u, t, 1 - t) / EDGE_FADE);
            if (vegetation) y += edgeFade * perLevel * bilinear(vegetation.levels, vegetation.width, vegetation.height, u * (vegetation.width - 1), t * (vegetation.height - 1));
            positions[i * 3] = x0 + u * (x1 - x0);
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z0 + t * (z1 - z0);
            uvs[i * 2] = u;
            uvs[i * 2 + 1] = 1 - t;
        }
    }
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
    return { positions, uvs, index, rows };
}

/** As three.js computeVertexNormals on an indexed geometry: face normals (cb x ab) summed, then normalised. */
function vertexNormals(positions, index) {
    const normals = new Float32Array(positions.length);
    for (let i = 0; i < index.length; i += 3) {
        const a = index[i] * 3;
        const b = index[i + 1] * 3;
        const c = index[i + 2] * 3;
        const cbx = positions[c] - positions[b];
        const cby = positions[c + 1] - positions[b + 1];
        const cbz = positions[c + 2] - positions[b + 2];
        const abx = positions[a] - positions[b];
        const aby = positions[a + 1] - positions[b + 1];
        const abz = positions[a + 2] - positions[b + 2];
        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;
        normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
        normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
        normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
    }
    for (let i = 0; i < normals.length; i += 3) {
        const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
        normals[i] /= length;
        normals[i + 1] /= length;
        normals[i + 2] /= length;
    }
    return normals;
}

/** As three.js computeBoundingSphere: centre of the bounding box, radius to the farthest point. */
function boundingSphere(positions) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
        for (let j = 0; j < 3; j++) {
            if (positions[i + j] < min[j]) min[j] = positions[i + j];
            if (positions[i + j] > max[j]) max[j] = positions[i + j];
        }
    }
    const centre = [0, 1, 2].map(j => (min[j] + max[j]) / 2);
    let far = 0;
    for (let i = 0; i < positions.length; i += 3) {
        const dx = positions[i] - centre[0];
        const dy = positions[i + 1] - centre[1];
        const dz = positions[i + 2] - centre[2];
        far = Math.max(far, dx * dx + dy * dy + dz * dz);
    }
    return { centre, radius: Math.sqrt(far) };
}

self.onmessage = async ({ data }) => {
    try {
        const vegetation = await greyLevels(data.vegetationUrl);
        const result = surface(data.desc, data.topY, vegetation, data.cols);
        const normals = vertexNormals(result.positions, result.index);
        const sphere = boundingSphere(result.positions);
        self.postMessage({ ...result, normals, sphere },
            [result.positions.buffer, result.uvs.buffer, result.index.buffer, normals.buffer]);
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};
