// Native features when Wardrove runs as the iPhone app (jacagi/wardrove-app,
// Capacitor). In the browser everything here reports "not available" and the
// web versions are used.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Tap } from './mask';

interface SubjectLiftPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  mask(options: { id: string; image?: string; x?: number; y?: number }): Promise<{
    found: boolean;
    mask?: string;
    width?: number;
    height?: number;
    instances?: number;
  }>;
}

const SubjectLift = registerPlugin<SubjectLiftPlugin>('SubjectLift');

export const isNativeApp = () => Capacitor.isNativePlatform();

let available: Promise<boolean> | undefined;

/** Apple's on-device "lift subject" cut-out (iPhone app, iOS 17+). */
export function nativeLiftAvailable(): Promise<boolean> {
  if (!isNativeApp()) return Promise.resolve(false);
  available ??= SubjectLift.isAvailable()
    .then((r) => r.available)
    .catch(() => false);
  return available;
}

// The plugin analyses a photo once and keeps it: send each canvas only the first time.
const ids = new WeakMap<HTMLCanvasElement, string>();
let lastSent: string | undefined;
let counter = 0;

/**
 * Apple's subject mask for a canvas: the object under `tap`, or every object
 * Apple sees as the subject when `tap` is null. Alpha 0..255 at the canvas'
 * size, or null if nothing is there.
 */
export async function nativeMask(
  canvas: HTMLCanvasElement,
  tap: Tap | null,
  /** The canvas was redrawn (a new camera frame): analyse it again. */
  fresh = false,
): Promise<Uint8Array | null> {
  if (fresh) ids.delete(canvas);
  let id = ids.get(canvas);
  if (!id) {
    id = `c${++counter}-${Date.now()}`;
    ids.set(canvas, id);
  }
  const image = lastSent === id ? undefined : canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  const r = await SubjectLift.mask({ id, image, ...(tap ? { x: tap.x, y: tap.y } : {}) });
  lastSent = id;
  if (!r.found || !r.mask) return null;
  const img = new Image();
  img.src = `data:image/png;base64,${r.mask}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  c.width = c.height = 0;
  const alpha = new Uint8Array(px.length / 4);
  for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4];
  return alpha;
}
