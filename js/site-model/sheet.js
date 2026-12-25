/**
 * Site model, the site view: a finer grid than the wooden top, built here from the model's own
 * relief, on which the trees and buildings of the real site stand with their height (IGN LiDAR
 * HD, height above the ground), raised a little to read on screen (Even, 25/10/2026: real
 * height, a little more if needed). The grid is computed in the browser from a small grey image:
 * nothing heavy to download, and the trees get their own light and shadows.
 *
 * Coordinates are those of the model (not the 0..1 box). Rows run from -Z to +Z, columns from
 * -X to +X, like the wooden top; uv1 is the one of the site photo.
 */

import { isPhone } from '../core/device.js';
import { loadGreyLevels } from './loader.js';
import { buildGrid } from './surface-grid.js';

// Columns of the grid: finer than the wooden top, lighter on phones.
const COLUMNS = isPhone() ? 360 : 600;
const SKIRT_COLOUR = 0x8f5f49; // the edge of the site view while it comes down: the brown of the sawn sides
const SHEET_THICKNESS = 0.004; // of the model width: a thin card, the edge in the colour of the wooden sides
const SHEET_INSET = 0.003;

/** Stored heights of the wooden top: the first rows x cols positions of the model, as 16-bit integers. */
function storedHeights({ desc, geometry }) {
    const [rows, cols] = desc.grid;
    const position = geometry.getAttribute('position').array;
    const topY = new Uint16Array(rows * cols);
    for (let i = 0; i < topY.length; i++) topY[i] = position[i * 3 + 1];
    return topY;
}

/** The surface computed on the page (fallback of surface-worker.js): relief plus vegetation, normals from both. */
function surfaceOnPage(THREE, model, vegetation) {
    const { positions, uvs, index, rows } = buildGrid(model.desc, storedHeights(model), vegetation, COLUMNS);
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    surface.setAttribute('uv1', new THREE.BufferAttribute(uvs, 2));
    surface.setIndex(new THREE.BufferAttribute(index, 1));
    surface.computeVertexNormals();
    surface.computeBoundingSphere();
    return { surface, positions, rows };
}

/** The surface from the arrays computed by surface-worker.js. */
function surfaceFromWorker(THREE, data) {
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    surface.setAttribute('uv1', new THREE.BufferAttribute(data.uvs, 2));
    surface.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    surface.setIndex(new THREE.BufferAttribute(data.index, 1));
    surface.boundingSphere = new THREE.Sphere(new THREE.Vector3(...data.sphere.centre), data.sphere.radius);
    return { surface, positions: data.positions, rows: data.rows };
}

const WORKER_URL = new URL('js/site-model/surface-worker.js?v=20261222', document.baseURI);

function computeInWorker(model) {
    return new Promise((resolve, reject) => {
        const topY = storedHeights(model);
        const worker = new Worker(WORKER_URL, { type: 'module' });
        const done = () => worker.terminate();
        worker.onmessage = ({ data }) => {
            done();
            if (data.error) reject(new Error(data.error));
            else resolve(data);
        };
        worker.onerror = event => {
            done();
            reject(new Error(event.message || 'surface worker'));
        };
        worker.postMessage({ desc: model.desc, topY, vegetationUrl: model.vegetationUrl, cols: COLUMNS }, [topY.buffer]);
    });
}

/**
 * Prepares the site view's surface away from the page when the browser can (worker with
 * OffscreenCanvas): computed here it stopped the page for a third of a second (audit 11/12/2026).
 * Otherwise, or if the worker fails, the vegetation map is read and the grid built on the page.
 */
export async function prepareSurface(model) {
    if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function') {
        try {
            return { fromWorker: await computeInWorker(model) };
        } catch (error) {
            console.warn('Site view computed on the page:', error);
        }
    }
    const vegetation = model.vegetationUrl ? await loadGreyLevels(model.vegetationUrl).catch(() => null) : null;
    return { vegetation };
}

/** Boundary of a grid, in order around it: row 0, last column, last row, column 0. */
function gridBoundary(rows, cols) {
    const loop = [];
    for (let c = 0; c < cols; c++) loop.push(c);
    for (let r = 1; r < rows; r++) loop.push(r * cols + cols - 1);
    for (let c = cols - 2; c >= 0; c--) loop.push((rows - 1) * cols + c);
    for (let r = rows - 2; r > 0; r--) loop.push(r * cols);
    loop.push(0);
    return loop;
}

/**
 * The edge of the card: a band from the edge of the surface down by SHEET_THICKNESS, slanting a
 * little inwards so that, once landed, it sits inside the wooden sides and is hidden by them.
 */
function skirtGeometry(THREE, positions, rows, width) {
    const drop = SHEET_THICKNESS * width;
    const inset = SHEET_INSET * width;
    const loop = gridBoundary(rows, COLUMNS);
    const vertices = [];
    const normals = [];
    const point = i => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    for (let k = 0; k < loop.length - 1; k++) {
        const a = point(loop[k]);
        const b = point(loop[k + 1]);
        const nx = b[2] - a[2];
        const nz = a[0] - b[0];
        const length = Math.hypot(nx, nz) || 1;
        const ox = -nx / length * inset;
        const oz = -nz / length * inset;
        const aLow = [a[0] + ox, a[1] - drop, a[2] + oz];
        const bLow = [b[0] + ox, b[1] - drop, b[2] + oz];
        [a, b, aLow, b, bLow, aLow].forEach(v => { // faces turned outwards
            vertices.push(v[0], v[1], v[2]);
            normals.push(nx / length, 0, nz / length);
        });
    }
    const skirt = new THREE.BufferGeometry();
    skirt.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    skirt.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return skirt;
}

/** The site view, hidden until the arrow brings it down. */
export function buildSheet(THREE, model, prepared) {
    const { surface, positions, rows } = prepared.fromWorker
        ? surfaceFromWorker(THREE, prepared.fromWorker)
        : surfaceOnPage(THREE, model, prepared.vegetation);
    const material = new THREE.MeshStandardMaterial({
        map: model.textures.site, roughness: 0.97, metalness: 0, side: THREE.DoubleSide,
        emissive: 0xffffff, emissiveMap: model.textures.site, emissiveIntensity: 0.32,
    });
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(surface, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const skirt = new THREE.Mesh(skirtGeometry(THREE, positions, rows, model.width), new THREE.MeshStandardMaterial({ color: SKIRT_COLOUR, roughness: 0.9 }));
    skirt.castShadow = true;
    group.add(skirt);
    group.visible = false;
    return group;
}
