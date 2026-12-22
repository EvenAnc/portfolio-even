/**
 * Site model, the site view computed away from the page: reads the vegetation map and builds the
 * grid of the site view (positions, photo coordinates, triangles, normals, bounding sphere). On
 * the page itself this took a third of a second in one go on a computer, more on a phone, and the
 * page stopped scrolling while the 3D got ready (audit 11/12/2026). Same results as on the page
 * (sheet.js), which stays as the fallback: same grid, same normals as three.js
 * computeVertexNormals, same sphere as computeBoundingSphere.
 */

import { buildGrid } from './surface-grid.js';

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
        const result = buildGrid(data.desc, data.topY, vegetation, data.cols);
        const normals = vertexNormals(result.positions, result.index);
        const sphere = boundingSphere(result.positions);
        self.postMessage({ ...result, normals, sphere },
            [result.positions.buffer, result.uvs.buffer, result.index.buffer, normals.buffer]);
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};
