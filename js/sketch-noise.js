/**
 * The noise of the SVG filter feTurbulence, computed in JavaScript, after the
 * reference code of the SVG specification (Filter Effects, feTurbulence).
 * The red frames use it to bend their lines once, at start, exactly as the
 * #sketch-1..3 displacement filters bent them on every frame before.
 */

const B_SIZE = 0x100;
const B_MASK = 0xff;
const PERLIN_N = 0x1000;
const RAND_M = 2147483647;
const RAND_A = 16807;
const RAND_Q = 127773;
const RAND_R = 2836;

function setupSeed(seed) {
    let s = seed;
    if (s <= 0) s = -(s % (RAND_M - 1)) + 1;
    if (s > RAND_M - 1) s = RAND_M - 1;
    return s;
}

function nextRandom(seed) {
    const r = RAND_A * (seed % RAND_Q) - RAND_R * Math.trunc(seed / RAND_Q);
    return r <= 0 ? r + RAND_M : r;
}

/** Lattice and gradients of one seed, as init() builds them in the specification. */
function buildLattice(seed) {
    let s = setupSeed(seed);
    const lattice = new Int32Array(B_SIZE + B_SIZE + 2);
    const gradient = [0, 1, 2, 3].map(() => new Float64Array((B_SIZE + B_SIZE + 2) * 2));
    for (let k = 0; k < 4; k++) {
        for (let i = 0; i < B_SIZE; i++) {
            lattice[i] = i;
            for (let j = 0; j < 2; j++) {
                s = nextRandom(s);
                gradient[k][i * 2 + j] = ((s % (B_SIZE + B_SIZE)) - B_SIZE) / B_SIZE;
            }
            const len = Math.hypot(gradient[k][i * 2], gradient[k][i * 2 + 1]);
            gradient[k][i * 2] /= len;
            gradient[k][i * 2 + 1] /= len;
        }
    }
    for (let i = B_SIZE - 1; i > 0; i--) {
        const kept = lattice[i];
        s = nextRandom(s);
        const j = s % B_SIZE;
        lattice[i] = lattice[j];
        lattice[j] = kept;
    }
    for (let i = 0; i < B_SIZE + 2; i++) {
        lattice[B_SIZE + i] = lattice[i];
        for (let k = 0; k < 4; k++) {
            gradient[k][(B_SIZE + i) * 2] = gradient[k][i * 2];
            gradient[k][(B_SIZE + i) * 2 + 1] = gradient[k][i * 2 + 1];
        }
    }
    return { lattice, gradient };
}

const sCurve = t => t * t * (3 - 2 * t);
const lerp = (t, a, b) => a + t * (b - a);

function noise2({ lattice, gradient }, channel, x, y) {
    const tx = x + PERLIN_N;
    const ty = y + PERLIN_N;
    const bx0 = Math.trunc(tx) & B_MASK;
    const by0 = Math.trunc(ty) & B_MASK;
    const bx1 = (bx0 + 1) & B_MASK;
    const by1 = (by0 + 1) & B_MASK;
    const rx0 = tx - Math.trunc(tx);
    const ry0 = ty - Math.trunc(ty);
    const rx1 = rx0 - 1;
    const ry1 = ry0 - 1;
    const i = lattice[bx0];
    const j = lattice[bx1];
    const g = gradient[channel];
    const dot = (b, rx, ry) => rx * g[b * 2] + ry * g[b * 2 + 1];
    const sx = sCurve(rx0);
    const a = lerp(sx, dot(lattice[i + by0], rx0, ry0), dot(lattice[j + by0], rx1, ry0));
    const b = lerp(sx, dot(lattice[i + by1], rx0, ry1), dot(lattice[j + by1], rx1, ry1));
    return lerp(sCurve(ry0), a, b);
}

/**
 * Returns noise(channel, x, y): the fractalNoise sum of one seed, between
 * about -1 and 1, for colour channel 0 (red) to 3 (alpha).
 */
export function fractalNoise(seed, baseFrequency, octaves) {
    const lat = buildLattice(seed);
    return (channel, x, y) => {
        let sum = 0;
        let vx = x * baseFrequency;
        let vy = y * baseFrequency;
        let ratio = 1;
        for (let o = 0; o < octaves; o++) {
            sum += noise2(lat, channel, vx, vy) / ratio;
            vx *= 2;
            vy *= 2;
            ratio *= 2;
        }
        return sum;
    };
}
