// Turn a camera photo into the JPEGs we store: full photo, thumbnail, and a
// smaller copy for AI tagging. EXIF rotation is applied by createImageBitmap.

export interface ProcessedPhoto {
  photo: Blob;
  thumb: Blob;
  aiImage: Blob;
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Fallback through an <img> element (older Safari).
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function render(bmp: ImageBitmap, maxEdge: number, quality: number): Promise<Blob> {
  const sx = 0;
  const sy = 0;
  const sw = bmp.width;
  const sh = bmp.height;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode image'))),
      'image/jpeg',
      quality,
    ),
  );
}

export async function processPhoto(file: Blob): Promise<ProcessedPhoto> {
  const bmp = await decode(file);
  try {
    const [photo, thumb, aiImage] = await Promise.all([
      render(bmp, 1600, 0.85),
      render(bmp, 480, 0.8),
      render(bmp, 1024, 0.85),
    ]);
    return { photo, thumb, aiImage };
  } finally {
    bmp.close();
  }
}
