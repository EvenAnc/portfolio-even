/**
 * Turns image files into images ready to draw, away from the page. In Safari,
 * createImageBitmap works on the page's own thread and stops everything for
 * each image (46 ms measured on 26/12/2026). Loaded as is, not bundled: see
 * js/core/image-decoder.js.
 */

self.addEventListener('message', async ({ data: { id, file } }) => {
    try {
        const image = await createImageBitmap(file);
        self.postMessage({ id, image }, [image]);
    } catch {
        // Damaged file: the page is told, with no image.
        self.postMessage({ id, image: null });
    }
});

self.postMessage({ isReady: true });
