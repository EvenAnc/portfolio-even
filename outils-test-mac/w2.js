self.addEventListener('message', async ({ data: { id, file } }) => { const image = await createImageBitmap(file); self.postMessage({ id, image }); });
self.postMessage({ isReady: true });
