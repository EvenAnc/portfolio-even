/**
 * A long run of images shown one at a time, like the frames of a film moved
 * by hand. Every file is downloaded, but only the images around the one on
 * show are kept decoded, off the main thread. Left to the browser, each image
 * was decoded again, on the main thread, at the very moment it was drawn: up
 * to 47 ms on a slow computer, a visible jolt (25/12/2026). Decoded, the 182
 * images of PATERR weigh more than 1 GB: they cannot all stay in memory.
 */

const DOWNLOADS_AT_ONCE = 6;
const DECODES_AT_ONCE = 3;
// Images kept decoded on each side of the one on show.
const DECODED_AROUND = 12;

export class ImageSequence {
    /**
     * @param {number} count
     * @param {(index: number) => string} urlOf
     * @param {{onDecoded: (index: number) => void, onDownloaded: (settled: number) => void}} listeners
     */
    constructor(count, urlOf, { onDecoded, onDownloaded }) {
        this.urlOf = urlOf;
        this.onDecoded = onDecoded;
        this.onDownloaded = onDownloaded;
        this.at = 0;
        this.settled = 0;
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
        for (let i = 0; i < DOWNLOADS_AT_ONCE; i += 1) this.downloadNext();
    }

    /**
     * Keeps the images around this one ready to draw, and forgets the others.
     * @param {number} index
     */
    moveTo(index) {
        this.at = index;
        this.decoded.forEach((image, other) => {
            if (Math.abs(other - index) <= DECODED_AROUND) return;
            // The last one left stays: it is drawn until a closer one is ready.
            if (this.decoded.size === 1) return;
            image.close();
            this.decoded.delete(other);
        });
        this.decodeNext();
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

    async downloadNext() {
        const index = this.closest(this.at, other => !this.asked[other]);
        if (index < 0) return;
        this.asked[index] = true;
        try {
            const response = await fetch(this.urlOf(index));
            if (response.ok) this.files[index] = await response.blob();
        } catch {
            // Missing image: the closest one stands in for it.
        }
        this.settled += 1;
        this.onDownloaded(this.settled);
        this.decodeNext();
        this.downloadNext();
    }

    decodeNext() {
        while (this.decoding.size < DECODES_AT_ONCE) {
            const isWaiting = index => this.files[index] && !this.decoded.has(index) && !this.decoding.has(index);
            const index = this.closest(this.at, isWaiting, DECODED_AROUND);
            if (index < 0) return;
            this.decode(index);
        }
    }

    async decode(index) {
        this.decoding.add(index);
        try {
            this.decoded.set(index, await createImageBitmap(this.files[index]));
        } catch {
            // Damaged file: never tried again.
            this.files[index] = null;
        }
        this.decoding.delete(index);
        if (this.decoded.has(index)) this.onDecoded(index);
        // Drops it straight away if the visitor has moved on in the meantime.
        this.moveTo(this.at);
    }
}
