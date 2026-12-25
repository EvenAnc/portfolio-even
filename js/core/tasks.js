/**
 * Starts features one after the other, letting the browser draw and answer
 * the visitor in between: a long start in one go froze the page.
 */

// Work done in one go before the browser gets its turn.
const SLICE_MS = 12;

function yieldToBrowser() {
    // Resumes ahead of the other waiting tasks where the browser knows how.
    if (window.scheduler && scheduler.yield) return scheduler.yield();
    return new Promise(resolve => {
        setTimeout(resolve, 0);
    });
}

/**
 * @param {Array<() => void>} steps run in order; one that fails does not stop the others
 * @returns {Promise<void>}
 */
export async function runInSlices(steps) {
    let sliceStart = performance.now();
    for (const step of steps) {
        if (performance.now() - sliceStart > SLICE_MS) {
            await yieldToBrowser();
            sliceStart = performance.now();
        }
        try {
            step();
        } catch (error) {
            console.error('[portfolio] a feature could not start:', error);
        }
    }
}
