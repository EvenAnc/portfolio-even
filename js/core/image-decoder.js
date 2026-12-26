/**
 * Decodes image files in workers, so that the page stays free to move. A
 * worker is only given work once it has said that it is there: one that never
 * started kept the images it was given for ever, and the picture froze
 * (26/12/2026). Until then, and where workers are not available, the page
 * decodes by itself.
 */

const WORKER_URL = new URL('js/decode-worker.js?v=20261226', document.baseURI);
const WORKERS = 2;

// The workers that answered, each with the images it was asked for.
const ready = [];
let isStarted = false;
let lastId = 0;

// What a stopped worker still had to do is done on the page.
function retire(worker, waiting) {
    const index = ready.findIndex(entry => entry.worker === worker);
    if (index >= 0) ready.splice(index, 1);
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
    worker.addEventListener('error', () => retire(worker, waiting));
    worker.addEventListener('message', ({ data }) => {
        if (data.isReady) {
            ready.push({ worker, waiting });
            // One after the other: the second finds the file already there.
            if (ready.length < WORKERS) startWorker();
            return;
        }
        const request = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.image) request?.resolve(data.image);
        else request?.reject(new Error('Image that cannot be decoded'));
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
