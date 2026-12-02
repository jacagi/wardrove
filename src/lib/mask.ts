// Pure mask helpers for the garment cut-out. A mask is a Uint8Array of alpha
// values (0 = background, 255 = garment) at a working resolution w x h.
//
// The segmenter gives a "confidence" per pixel (0..1) for whatever is under a
// tap point. We turn that into a clean blob: keep only the connected piece
// under the tap (drops bits of sofa or floor it also picked up), fill small
// specks inside it, and soften the edge using the confidence ramp.

export interface Mask {
  w: number;
  h: number;
  alpha: Uint8Array;
}

export type CutMode = 'select' | 'add' | 'erase';

/** Normalised (0..1) tap point. */
export interface Tap {
  x: number;
  y: number;
}

const THRESHOLD = 0.5;
const RAMP_LO = 0.3;
const RAMP_HI = 0.7;
/** Holes smaller than this share of the image are filled (stray specks); bigger ones are real (belt loops). */
const HOLE_MAX = 0.005;

/** Label 4-connected regions where test(p) is true. Returns labels (0 = none) and region sizes (index = label). */
export function components(w: number, h: number, test: (p: number) => boolean) {
  const n = w * h;
  const label = new Int32Array(n);
  const sizes = [0];
  const stack = new Int32Array(n);
  for (let seed = 0; seed < n; seed++) {
    if (label[seed] || !test(seed)) continue;
    const id = sizes.length;
    let sp = 0;
    let count = 0;
    stack[sp++] = seed;
    label[seed] = id;
    while (sp) {
      const p = stack[--sp];
      count++;
      const x = p % w;
      const visit = (q: number) => {
        if (!label[q] && test(q)) {
          label[q] = id;
          stack[sp++] = q;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < n - w) visit(p + w);
    }
    sizes.push(count);
  }
  return { label, sizes };
}

const pixelAt = (w: number, h: number, t: Tap) =>
  Math.min(h - 1, Math.max(0, Math.round(t.y * (h - 1)))) * w + Math.min(w - 1, Math.max(0, Math.round(t.x * (w - 1))));

/**
 * The blob under the tap as soft alpha, or null if the segmenter found nothing.
 * If the tap itself is not on anything, the biggest piece is used.
 */
export function blobAt(conf: Float32Array, w: number, h: number, tap: Tap): Uint8Array | null {
  const n = w * h;
  const { label, sizes } = components(w, h, (p) => conf[p] > THRESHOLD);
  if (sizes.length < 2) return null;
  let keep = label[pixelAt(w, h, tap)];
  if (!keep) keep = sizes.reduce((best, s, i) => (s > sizes[best] ? i : best), 1);
  const fg = new Uint8Array(n);
  for (let p = 0; p < n; p++) fg[p] = label[p] === keep ? 1 : 0;

  // Fill small holes that don't touch the border.
  const holes = components(w, h, (p) => fg[p] === 0);
  const border = new Set<number>();
  for (let x = 0; x < w; x++) border.add(holes.label[x]).add(holes.label[n - w + x]);
  for (let y = 0; y < h; y++) border.add(holes.label[y * w]).add(holes.label[y * w + w - 1]);
  const small = n * HOLE_MAX;
  for (let p = 0; p < n; p++) {
    const id = holes.label[p];
    if (id && !border.has(id) && holes.sizes[id] < small) fg[p] = 2; // filled: fully solid
  }

  // Soft edge: inside keeps at least half opacity, a 2px rim outside fades with confidence.
  const near = dilate(fg, w, h, 2);
  const out = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (!near[p]) continue;
    const ramp = Math.min(1, Math.max(0, (conf[p] - RAMP_LO) / (RAMP_HI - RAMP_LO)));
    out[p] = fg[p] === 2 ? 255 : Math.round(255 * (fg[p] ? Math.max(0.5, ramp) : ramp));
  }
  return out;
}

/** Binary dilation with a square of the given radius (separable max filter). */
export function dilate(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let d = -r; d <= r && !v; d++) {
        const xx = x + d;
        if (xx >= 0 && xx < w && src[y * w + xx]) v = 1;
      }
      tmp[y * w + x] = v;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let d = -r; d <= r && !v; d++) {
        const yy = y + d;
        if (yy >= 0 && yy < h && tmp[yy * w + x]) v = 1;
      }
      out[y * w + x] = v;
    }
  return out;
}

/** Apply a blob to the current mask: replace it, add to it, or erase from it. */
export function combine(current: Uint8Array | null, blob: Uint8Array, mode: CutMode): Uint8Array {
  if (mode === 'select' || !current) return mode === 'erase' ? new Uint8Array(blob.length) : blob.slice();
  const out = new Uint8Array(blob.length);
  for (let p = 0; p < blob.length; p++)
    out[p] = mode === 'add' ? Math.max(current[p], blob[p]) : Math.min(current[p], 255 - blob[p]);
  return out;
}

/** Bounding box of the clearly-garment pixels, or null for an empty mask. */
export function maskBox(m: Mask) {
  let x0 = m.w;
  let y0 = m.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.alpha[y * m.w + x] >= 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Share of the image covered by the garment (0..1). */
export function coverage(m: Mask) {
  let c = 0;
  for (let p = 0; p < m.alpha.length; p++) if (m.alpha[p] >= 128) c++;
  return c / m.alpha.length;
}

/**
 * Where to crop the cut-out: the garment's box plus a margin, grown to a 3:4
 * portrait frame so it sits nicely in the grid. Coordinates are in the
 * original image's pixels and may extend past its edges (filled with white).
 */
export function cropFrame(box: { x: number; y: number; w: number; h: number }, scale: number, margin = 0.08) {
  const bw = box.w * scale;
  const bh = box.h * scale;
  const pad = Math.max(bw, bh) * margin;
  let w = bw + 2 * pad;
  let h = bh + 2 * pad;
  if (w / h > 3 / 4) h = (w * 4) / 3;
  else w = (h * 3) / 4;
  const cx = (box.x + box.w / 2) * scale;
  const cy = (box.y + box.h / 2) * scale;
  return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) };
}

/**
 * RGBA overlay for showing the selection on top of the photo: background is
 * washed out, the garment is clear, and its edge is drawn in the accent colour.
 */
export function overlayPixels(m: Mask, accent: [number, number, number], wash = 0.72): Uint8ClampedArray {
  const { w, h, alpha } = m;
  const out = new Uint8ClampedArray(w * h * 4);
  const on = (p: number) => alpha[p] >= 128;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      // Both sides of the boundary, so the line is 2px wide.
      const me = on(p);
      const edge =
        (x > 0 && on(p - 1) !== me) ||
        (x < w - 1 && on(p + 1) !== me) ||
        (y > 0 && on(p - w) !== me) ||
        (y < h - 1 && on(p + w) !== me);
      const i = p * 4;
      if (edge) {
        out[i] = accent[0];
        out[i + 1] = accent[1];
        out[i + 2] = accent[2];
        out[i + 3] = 255;
      } else {
        out[i] = out[i + 1] = out[i + 2] = 255;
        out[i + 3] = Math.round(255 * wash * (1 - alpha[p] / 255));
      }
    }
  return out;
}
