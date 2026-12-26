self.addEventListener('message', async ({ data: { id, file, mode } }) => {
  const t = performance.now();
  try {
    const image = await createImageBitmap(file); const ms = performance.now() - t;
    if (mode === 'transfert') self.postMessage({ id, image, ms }, [image]); else if (mode === 'copie') self.postMessage({ id, image, ms });
    else { const c = new OffscreenCanvas(8, 8), x = c.getContext('2d'); x.drawImage(image, 0, 0, 8, 8); self.postMessage({ id, ms, somme: x.getImageData(0, 0, 8, 8).data.reduce((a, b) => a + b, 0) }); }
  } catch (e) { self.postMessage({ id, erreur: e.name + ' ' + e.message }); }
});
self.postMessage({ isReady: true });
