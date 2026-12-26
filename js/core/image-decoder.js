/**
 * Decodes image files in workers, so that the page stays free to move. A
 * worker has to prove itself: one that never started kept the images it was
 * given for ever, and the picture froze; on a Mac with an M1 chip, Safari 27
 * hands over empty images, and the picture stayed grey (26/12/2026). Until a
 * worker has shown a first image, and where none can, the page decodes by
 * itself.
 */

const WORKER_URL = new URL('js/decode-worker.js?v=20261226', document.baseURI);
const WORKERS = 2;

// The workers at hand, each with the images it was asked for.
const ready = [];
let isStarted = false;
let lastId = 0;

// A worker that cannot do the work: what it still had to do is done on the page.
function retire(worker, waiting) {
    const index = ready.findIndex(entry => entry.worker === worker);
    if (index >= 0) ready.splice(index, 1);
    worker.terminate();
    waiting.forEach(({ file, resolve, reject }) => createImageBitmap(file).then(resolve, reject));
    waiting.clear();
}

function startWorker() {
    let worker;
    try {
        worker = new Worker(WORKER_URL);
    } catch {
        return;
    }
    const waiting = new Map();
    let isProven = false;
    worker.addEventListener('error', () => retire(worker, waiting));
    worker.addEventListener('message', ({ data }) => {
        if (data.isReady) {
            ready.push({ worker, waiting });
            return;
        }
        if (!data.image) {
            // Damaged file or empty image: the page tries again, and knows.
            retire(worker, waiting);
            return;
        }
        waiting.get(data.id)?.resolve(data.image);
        waiting.delete(data.id);
        if (isProven) return;
        isProven = true;
        // One after the other: the second finds the file already there.
        if (ready.length < WORKERS) startWorker();
    });
}

/** Starts the workers. Called before the images are asked for, or their file would wait behind them. */
export function prepareDecoding() {
    if (isStarted) return;
    isStarted = true;
    startWorker();
}

/**
 * @param {Blob} file
 * @returns {Promise<ImageBitmap>}
 */
export function decodeImage(file) {
    if (!ready.length) return createImageBitmap(file);
    lastId += 1;
    const id = lastId;
    const { worker, waiting } = ready[id % ready.length];
    return new Promise((resolve, reject) => {
        waiting.set(id, { file, resolve, reject });
        worker.postMessage({ id, file });
    });
}
