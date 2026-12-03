// On-device garment segmentation with MediaPipe's "magic touch" interactive
// segmenter: point at something (a tap, or the centre of the frame) and it
// returns how likely each pixel belongs to that object. Runs in the browser
// (WebAssembly), nothing is uploaded. The model (6 MB) and runtime (14 MB,
// ~4 MB compressed) load on first use and are cached for offline use.
import type { InteractiveSegmenterLegacy } from '@mediapipe/tasks-vision';
import {
  blobAt,
  blobScore,
  candidatePoints,
  combine,
  cropFrame,
  dropBackgroundColours,
  maskBox,
  overlayPixels,
  refineEdges,
  type CutMode,
  type Mask,
  type Tap,
} from './mask';
import { nativeLiftAvailable, nativeMask } from './native';

const ASSETS = `${import.meta.env.BASE_URL}segment`;

/** Long edge of the image the masks are computed on. The model works at 512px, so more adds nothing. */
export const WORK_EDGE = 1024;

let loading: Promise<InteractiveSegmenterLegacy> | undefined;

export function loadSegmenter(): Promise<InteractiveSegmenterLegacy> {
  loading ??= (async () => {
    const { InteractiveSegmenterLegacy } = await import('@mediapipe/tasks-vision');
    // The version in the URL makes the offline cache pick up a new runtime after an upgrade.
    const v = `?v=${__MEDIAPIPE_VERSION__}`;
    const fileset = {
      wasmLoaderPath: `${ASSETS}/vision_wasm_internal.js${v}`,
      wasmBinaryPath: `${ASSETS}/vision_wasm_internal.wasm${v}`,
    };
    return InteractiveSegmenterLegacy.createFromOptions(fileset, {
      // CPU is slower than GPU but behaves the same on every phone.
      baseOptions: { modelAssetPath: `${ASSETS}/magic_touch.tflite${v}`, delegate: 'CPU' },
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })();
  loading.catch(() => (loading = undefined)); // allow a retry after a network error
  return loading;
}

export interface Confidence {
  w: number;
  h: number;
  conf: Float32Array;
}

/** Confidence that each pixel of `source` belongs to the object under `tap`. */
export async function confidenceAt(source: HTMLCanvasElement, tap: Tap): Promise<Confidence> {
  const seg = await loadSegmenter();
  return new Promise((resolve, reject) => {
    try {
      seg.segment(source, { keypoint: { x: tap.x, y: tap.y } }, (res) => {
        // Masks are only valid inside the callback: copy out.
        const m = res.confidenceMasks?.[0];
        if (!m) return reject(new Error('The recogniser returned nothing'));
        resolve({ w: m.width, h: m.height, conf: m.getAsFloat32Array().slice() });
      });
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * Draw an image (or video frame) into a canvas no bigger than maxEdge.
 * Pass `into` to reuse a canvas: iOS caps total canvas memory and frees it late.
 */
export function toCanvas(
  src: CanvasImageSource,
  width: number,
  height: number,
  maxEdge: number,
  into = document.createElement('canvas'),
) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const c = into;
  c.width = Math.max(1, Math.round(width * scale));
  c.height = Math.max(1, Math.round(height * scale));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Decode a photo blob (EXIF rotation applied) into a full-size canvas. */
export async function blobToCanvas(blob: Blob, maxEdge = 2048): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return toCanvas(img, img.naturalWidth, img.naturalHeight, maxEdge);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The work image's pixels, if they line up with a mask of this size. */
function pixelsFor(work: HTMLCanvasElement, w: number, h: number) {
  if (work.width !== w || work.height !== h) return undefined;
  return work.getContext('2d')!.getImageData(0, 0, w, h).data;
}

/** A score above this means "clearly a garment in the frame": no need to look further. */
const GOOD_ENOUGH = -0.2;

/**
 * The first guess for a new photo: the object under `start` (the live
 * outline's point), or, if that looks like the floor or sofa (running off the
 * edges, tiny or huge), the best of a few points around the centre. Bits of
 * background that crept in are then dropped by colour.
 */
export async function firstGuess(work: HTMLCanvasElement, start: Tap) {
  if (await nativeLiftAvailable()) {
    // iPhone app: Apple's subject mask, the object under the point or else everything it sees as the subject.
    const alpha = (await nativeMask(work, start)) ?? (await nativeMask(work, null));
    return alpha ? { mask: { w: work.width, h: work.height, alpha }, point: start } : null;
  }
  let best: { score: number; point: Tap; mask: Mask } | undefined;
  for (const point of candidatePoints(start)) {
    const { w, h, conf } = await confidenceAt(work, point);
    const alpha = blobAt(conf, w, h, point);
    if (!alpha) continue;
    // A small bonus for the point the person was aiming at.
    const score = blobScore(alpha, w, h) + (point === start ? 0.15 : 0);
    if (!best || score > best.score) best = { score, point, mask: { w, h, alpha } };
    if (point === start && score >= GOOD_ENOUGH) break;
  }
  if (!best) return null;
  const px = pixelsFor(work, best.mask.w, best.mask.h);
  return { mask: px ? dropBackgroundColours(best.mask, px) : best.mask, point: best.point };
}

/**
 * The live camera's outline for one frame: the blob under the point, from
 * Apple's model in the iPhone app or MediaPipe in the browser.
 */
export async function liveBlob(frame: HTMLCanvasElement, tap: Tap) {
  if (await nativeLiftAvailable()) {
    const alpha = await nativeMask(frame, tap, true);
    return alpha ? { w: frame.width, h: frame.height, alpha } : null;
  }
  const { w, h, conf } = await confidenceAt(frame, tap);
  const alpha = blobAt(conf, w, h, tap);
  return alpha ? { w, h, alpha } : null;
}

/** Get the recogniser ready: nothing to load in the iPhone app (Apple's model is built in). */
export async function prepareSegmenter(): Promise<void> {
  if (await nativeLiftAvailable()) return;
  await loadSegmenter();
}

/** Segment at a tap and fold the result into the current mask. Returns null if nothing was found. */
export async function applyTap(work: HTMLCanvasElement, current: Mask | null, tap: Tap, mode: CutMode) {
  if (await nativeLiftAvailable()) {
    const blob = await nativeMask(work, tap);
    if (!blob) return null;
    return { w: work.width, h: work.height, alpha: combine(current?.alpha ?? null, blob, mode) } as Mask;
  }
  const { w, h, conf } = await confidenceAt(work, tap);
  let blob = blobAt(conf, w, h, tap);
  if (!blob) return null;
  if (mode === 'select') {
    const px = pixelsFor(work, w, h);
    if (px) blob = dropBackgroundColours({ w, h, alpha: blob }, px).alpha;
  }
  return { w, h, alpha: combine(current?.alpha ?? null, blob, mode) } as Mask;
}

/** Paint a mask as a selection overlay (washed-out background, accent outline) into a canvas. */
export function paintOverlay(canvas: HTMLCanvasElement, m: Mask, wash?: number) {
  canvas.width = m.w;
  canvas.height = m.h;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(
    new ImageData(overlayPixels(m, accentRgb(), wash) as Uint8ClampedArray<ArrayBuffer>, m.w, m.h),
    0,
    0,
  );
}

function maskCanvas(m: Mask) {
  const c = document.createElement('canvas');
  c.width = m.w;
  c.height = m.h;
  const px = new Uint8ClampedArray(m.w * m.h * 4);
  for (let p = 0; p < m.alpha.length; p++) px[p * 4 + 3] = m.alpha[p];
  c.getContext('2d')!.putImageData(new ImageData(px, m.w, m.h), 0, 0);
  return c;
}

/**
 * The finished cut-out: the garment on white, cropped to a 3:4 frame around
 * it. The edge is refined against the photo, then the mask is scaled up to the full photo with smoothing, which also
 * anti-aliases the edge.
 */
export async function renderCutout(photo: HTMLCanvasElement, mask: Mask): Promise<Blob> {
  // Snap the outline to the photo's own edges first (the model's outline is soft).
  const small = toCanvas(photo, photo.width, photo.height, Math.max(mask.w, mask.h));
  const m =
    small.width === mask.w && small.height === mask.h
      ? refineEdges(mask, small.getContext('2d')!.getImageData(0, 0, mask.w, mask.h).data)
      : mask;
  small.width = small.height = 0;
  const box = maskBox(m);
  if (!box) throw new Error('Nothing selected');
  const scale = photo.width / m.w;
  const f = cropFrame(box, scale);
  const out = document.createElement('canvas');
  out.width = f.w;
  out.height = f.h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(photo, -f.x, -f.y);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.imageSmoothingQuality = 'high';
  const mc = maskCanvas(m);
  ctx.drawImage(mc, -f.x, -f.y, photo.width, photo.height);
  mc.width = mc.height = 0;
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, f.w, f.h);
  return new Promise((resolve, reject) =>
    out.toBlob(
      (b) => {
        out.width = out.height = 0; // free canvas memory now (iOS limit)
        if (b) resolve(b);
        else reject(new Error('Could not encode the cut-out'));
      },
      'image/jpeg',
      0.9,
    ),
  );
}

/** The current accent colour as RGB, for drawing outlines on canvas. */
export function accentRgb(): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d')!;
  c.fillStyle = '#2f5d4e';
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2f5d4e';
  const hex = String(c.fillStyle);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [47, 93, 78];
}

// ---- preference -----------------------------------------------------------

const PREF = 'wardrove.smartCamera';

/** The in-app camera with live outline and cut-out (on by default). */
export function smartCameraOn(): boolean {
  try {
    return localStorage.getItem(PREF) !== 'off';
  } catch {
    return true;
  }
}

export function setSmartCamera(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? 'on' : 'off');
  } catch {
    /* private mode: stays on */
  }
}

/** The browser can show a live camera inside the page. */
export const liveCameraSupported = () =>
  typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
