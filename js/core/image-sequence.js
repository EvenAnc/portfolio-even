/**
 * A long run of images shown one at a time, like the frames of a film moved
 * by hand. Every file is downloaded, but only the images around the one on
 * show are kept decoded, off the main thread. Left to the browser, each image
 * was decoded again, on the main thread, at the very moment it was drawn: up
 * to 47 ms on a slow computer, a visible jolt (25/12/2026). Decoded, the 442
 * images of PATERR weigh more than 2 GB: they cannot all stay in memory.
 */

import { decodeImage, prepareDecoding } from './image-decoder.js';
import { clamp } from './math.js';

const DOWNLOADS_AT_ONCE = 8;
const DECODES_AT_ONCE = 3;
// Images kept decoded on each side of the one on show.
const DECODED_AROUND = 12;
// The downloads come in passes, from sparse to complete: the whole run can be
// gone through after a few images, and fills in as the others arrive.
const PASSES = [16, 4, 1];
// The run is ready to be moved once one image out of this many is there.
const READY_PASS = 4;
// While moving, the images prepared first are those of the next moves, at the
// speed of the last one: a slow computer does not decode images it will skip.
const LOOK_AHEAD = 4;

export class ImageSequence {
    /**
     * @param {number} count
     * @param {(index: number) => string} urlOf
     * @param {{onDecoded: (index: number) => void, onReady: () => void}} listeners onReady: enough images to move
     * @param {number} [step] 2 for one image out of two, on a phone
     */
    constructor(count, urlOf, { onDecoded, onReady }, step = 1) {
        this.urlOf = urlOf;
        this.onDecoded = onDecoded;
        this.onReady = onReady;
        this.at = 0;
        this.move = 0;
        this.passes = PASSES.filter(pass => pass >= step);
        if (!this.passes.includes(step)) this.passes.push(step);
        // Images still missing before the run can be moved.
        this.beforeReady = Math.ceil(count / READY_PASS);
        this.isLoading = false;
        // One entry per image: null until asked for, then its file once there.
        this.files = new Array(count).fill(null);
        this.asked = new Array(count).fill(false);
        this.decoded = new Map();
        this.decoding = new Set();
    }

    /** Starts the downloads, a few at a time, from the image on show outwards. */
    load() {
        if (this.isLoading) return;
        this.isLoading = true;
        prepareDecoding();
        for (let i = 0; i < DOWNLOADS_AT_ONCE; i += 1) this.downloadNext();
    }

    /**
     * Keeps the images around this one ready to draw, and forgets the others.
     * @param {number} index
     */
    moveTo(index) {
        this.move = index - this.at;
        this.at = index;
        [...this.decoded.keys()].forEach(other => {
            if (this.isNear(other)) return;
            this.forget(other);
        });
        this.decodeNext();
    }

    /** Called once the run stands still: what surrounds it is prepared, both ways. */
    rest() {
        this.move = 0;
        this.decodeNext();
    }

    forget(index) {
        // The last one left stays: it is drawn until a closer one is ready.
        if (this.decoded.size === 1) return;
        this.decoded.get(index)?.close();
        this.decoded.delete(index);
    }

    /**
     * @param {number} index
     * @returns {number} the decoded image closest to this one, or -1
     */
    closestTo(index) {
        return this.closest(index, other => this.decoded.has(other));
    }

    /** @param {number} index */
    imageAt(index) {
        return this.decoded.get(index);
    }

    // Looks further and further from an image for one that passes the test.
    closest(from, test, reach = this.files.length) {
        for (let distance = 0; distance <= reach; distance += 1) {
            if (from + distance < this.files.length && test(from + distance)) return from + distance;
            if (from - distance >= 0 && test(from - distance)) return from - distance;
        }
        return -1;
    }

    // The next image to download: the closest one missing from the first pass not finished.
    nextMissing() {
        for (const pass of this.passes) {
            const index = this.closest(this.at, other => other % pass === 0 && !this.asked[other]);
            if (index >= 0) return index;
        }
        return -1;
    }

    /**
     * @param {number} from
     * @param {number} to
     * @returns {boolean} whether every image between these two is there
     */
    hasRun(from, to) {
        const step = this.passes[this.passes.length - 1];
        for (let index = from; index <= to; index += 1) {
            if (index % step === 0 && !this.files[index]) return false;
        }
        return true;
    }

    /** Stops everything and gives the memory back. */
    close() {
        this.asked.fill(true);
        this.files.fill(null);
        this.isClosed = true;
        this.decoded.forEach(image => image.close());
        this.decoded.clear();
    }

    async downloadNext() {
        const index = this.nextMissing();
        if (index < 0) return;
        this.asked[index] = true;
        try {
            // The pictures of the page itself go first.
            const response = await fetch(this.urlOf(index), { priority: index === this.at ? 'high' : 'low' });
            if (response.ok && !this.isClosed) this.files[index] = await response.blob();
        } catch {
            // Missing image: the closest one stands in for it.
        }
        if (this.isClosed) return;
        // Loaded or failed: the run is ready either way.
        if (index % READY_PASS === 0) {
            this.beforeReady -= 1;
            if (this.beforeReady === 0) this.onReady();
        }
        this.decodeNext();
        this.downloadNext();
    }

    decodeNext() {
        while (this.decoding.size < DECODES_AT_ONCE) {
            const index = this.nextToDecode();
            if (index < 0) return;
            this.decode(index);
        }
    }

    nextToDecode() {
        const isWaiting = index => this.files[index] && !this.decoded.has(index) && !this.decoding.has(index);
        for (let moves = 0; moves <= LOOK_AHEAD && this.move; moves += 1) {
            const index = clamp(this.at + this.move * moves, 0, this.files.length - 1);
            const close = this.closest(index, isWaiting, Math.max(1, Math.abs(this.move) >> 1));
            if (close >= 0) return close;
        }
        return this.closest(this.at, isWaiting, DECODED_AROUND);
    }

    // Worth keeping decoded: around the image on show, or on the way it is going.
    isNear(index) {
        const way = (index - this.at) * Math.sign(this.move);
        return Math.abs(index - this.at) <= DECODED_AROUND || (way > 0 && way <= Math.abs(this.move) * LOOK_AHEAD);
    }

    async decode(index) {
        this.decoding.add(index);
        try {
            this.decoded.set(index, await decodeImage(this.files[index]));
        } catch {
            // Damaged file: never tried again.
            this.files[index] = null;
        }
        this.decoding.delete(index);
        if (this.isClosed) {
            this.close();
            return;
        }
        if (this.decoded.has(index)) this.onDecoded(index);
        // Drops it straight away if the visitor has moved on in the meantime.
        if (this.isNear(index)) this.decodeNext();
        else this.forget(index);
    }
}
