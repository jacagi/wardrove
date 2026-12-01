// Turn a camera photo into the JPEGs we store: full photo, thumbnail, and a
// smaller copy for AI tagging.
//
// iPhone camera photos are often stored sideways with an EXIF "orientation"
// tag. Drawing an <img> element applies that tag in every current browser
// (Safari included), so we decode through <img> and only fall back to
// createImageBitmap if the element cannot decode the file.

export interface ProcessedPhoto {
  photo: Blob;
  thumb: Blob;
  aiImage: Blob;
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  release(): void;
}

async function decode(file: Blob): Promise<Decoded> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
  }
}

function render(img: Decoded, maxEdge: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent shop PNGs become white, not black
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img.source, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        // Free the canvas memory right away (iOS limits total canvas memory).
        canvas.width = canvas.height = 0;
        if (b) resolve(b);
        else reject(new Error('Could not encode image'));
      },
      'image/jpeg',
      quality,
    ),
  );
}

export async function processPhoto(file: Blob): Promise<ProcessedPhoto> {
  const img = await decode(file);
  try {
    // One at a time keeps peak memory low on phones.
    const photo = await render(img, 1600, 0.85);
    const thumb = await render(img, 480, 0.8);
    const aiImage = await render(img, 1024, 0.85);
    return { photo, thumb, aiImage };
  } finally {
    img.release();
  }
}
