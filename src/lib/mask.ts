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

// ---- edge refinement and picking the garment -----------------------------------

/** Mean over a (2r+1)² square around each pixel (clamped at the borders), O(n). */
export function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / (2 * r + 1);
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * Snap the mask's edge to the edges in the photo. The segmenter works at
 * 512px, so its outline is soft and often a pixel or two off. In a band
 * around the edge, each pixel is compared with the garment's colour and the
 * background's colour nearby (local averages of the clearly-in and
 * clearly-out pixels) and goes to whichever it's closer to. Where garment and
 * background look alike, the original outline is kept.
 */
export function refineEdges(m: Mask, rgba: Uint8ClampedArray, r = 5): Mask {
  const { w, h, alpha } = m;
  const n = w * h;
  const isIn = new Float32Array(n);
  const isOut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    isIn[i] = alpha[i] >= 230 ? 1 : 0;
    isOut[i] = alpha[i] <= 25 ? 1 : 0;
  }
  // Only the band around the edge changes.
  const solid = new Uint8Array(n);
  const empty = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    solid[i] = alpha[i] >= 128 ? 1 : 0;
    empty[i] = solid[i] ^ 1;
  }
  const band = dilate(solid, w, h, 2);
  const bandOut = dilate(empty, w, h, 2);
  const cIn = boxMean(isIn, w, h, r);
  const cOut = boxMean(isOut, w, h, r);
  const meanIn: Float32Array[] = [];
  const meanOut: Float32Array[] = [];
  for (let k = 0; k < 3; k++) {
    const vIn = new Float32Array(n);
    const vOut = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = rgba[i * 4 + k] / 255;
      vIn[i] = v * isIn[i];
      vOut[i] = v * isOut[i];
    }
    meanIn.push(boxMean(vIn, w, h, r));
    meanOut.push(boxMean(vOut, w, h, r));
  }
  const out = alpha.slice();
  for (let i = 0; i < n; i++) {
    if (!(band[i] && bandOut[i]) || cIn[i] === 0 || cOut[i] === 0) continue;
    let dIn = 0;
    let dOut = 0;
    let contrast = 0;
    for (let k = 0; k < 3; k++) {
      const v = rgba[i * 4 + k] / 255;
      const fIn = meanIn[k][i] / cIn[i];
      const fOut = meanOut[k][i] / cOut[i];
      dIn += (v - fIn) ** 2;
      dOut += (v - fOut) ** 2;
      contrast += (fIn - fOut) ** 2;
    }
    dIn = Math.sqrt(dIn);
    dOut = Math.sqrt(dOut);
    contrast = Math.sqrt(contrast);
    // 0 = looks like background, 1 = looks like garment; a little sharpened.
    const t = dIn + dOut > 0 ? dOut / (dIn + dOut) : 0.5;
    const snapped = Math.min(1, Math.max(0, (t - 0.5) * 2 + 0.5));
    // Trust colours only where garment and background clearly differ.
    const trust = Math.min(1, Math.max(0, (contrast - 0.06) / 0.12));
    out[i] = Math.round(255 * (trust * snapped + (1 - trust) * (alpha[i] / 255)));
  }
  return { w, h, alpha: out };
}

/**
 * How much a blob looks like "the garment in the photo": a decent size and
 * not running off the edges of the frame (a sofa or the floor usually does).
 * Higher is better.
 */
export function blobScore(alpha: Uint8Array, w: number, h: number): number {
  let area = 0;
  let border = 0;
  const edge = Math.max(1, Math.round(Math.min(w, h) * 0.01));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] < 128) continue;
      area++;
      if (x < edge || y < edge || x >= w - edge || y >= h - edge) border++;
    }
  const share = area / (w * h);
  if (share < 0.01) return -10;
  // Share of the frame's edge that the blob touches.
  const ring = 2 * edge * (w + h);
  let score = -4 * (border / ring);
  if (share < 0.04) score -= 1;
  if (share > 0.85) score -= 2;
  return score;
}

/** Centre of mass of a blob (normalised), to keep following the garment as the camera moves. */
export function centroid(alpha: Uint8Array, w: number, h: number): Tap | null {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (alpha[y * w + x] >= 128) {
        sx += x;
        sy += y;
        n++;
      }
  if (!n) return null;
  const c = { x: sx / n / (w - 1), y: sy / n / (h - 1) };
  // A ring-shaped garment (a belt) can have its centre outside itself: use the nearest point on it.
  const cx = Math.round(c.x * (w - 1));
  const cy = Math.round(c.y * (h - 1));
  if (alpha[cy * w + cx] >= 128) return c;
  let best = Infinity;
  let bx = cx;
  let by = cy;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2)
      if (alpha[y * w + x] >= 128) {
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < best) {
          best = d;
          bx = x;
          by = y;
        }
      }
  return { x: bx / (w - 1), y: by / (h - 1) };
}

/** Points to try for the first guess: the given one, then a small grid around the centre. */
export function candidatePoints(first: Tap): Tap[] {
  const pts: Tap[] = [first, { x: 0.5, y: 0.5 }];
  for (const [dx, dy] of [
    [0, -0.18],
    [0, 0.18],
    [-0.18, 0],
    [0.18, 0],
  ])
    pts.push({ x: 0.5 + dx, y: 0.5 + dy });
  return pts.filter((p, i) => pts.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05) === i);
}

/**
 * Drop pieces of the selection whose colour belongs to the background (the
 * strip of sofa between a sleeve and the body, carpet inside a belt loop).
 * Colours are compared as histograms: what's typical inside the selection vs
 * outside it. Only sizeable pieces that touch the selection's edge are
 * removed, and never more than a third of the selection, so a garment that
 * shares a colour with the floor is left alone.
 */
export function dropBackgroundColours(m: Mask, rgba: Uint8ClampedArray): Mask {
  const { w, h, alpha } = m;
  const n = w * h;
  const BINS = 16;
  const bin = (i: number) => ((rgba[i * 4] >> 4) * BINS + (rgba[i * 4 + 1] >> 4)) * BINS + (rgba[i * 4 + 2] >> 4);
  const fg = new Float32Array(BINS ** 3);
  const bg = new Float32Array(BINS ** 3);
  let nf = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    if (alpha[i] >= 200) {
      fg[bin(i)]++;
      nf++;
    } else if (alpha[i] === 0) {
      bg[bin(i)]++;
      nb++;
    }
  }
  if (!nf || !nb) return m;
  const isBg = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (alpha[i] < 128) continue;
    const b = bin(i);
    const df = fg[b] / nf;
    const db = bg[b] / nb;
    if (db > 4 * df && db > 0.0005) isBg[i] = 1;
  }
  const { label, sizes } = components(w, h, (p) => isBg[p] === 1);
  // Pieces touching the outside of the selection.
  const touches = new Set<number>();
  for (let i = 0; i < n; i++) {
    const id = label[i];
    if (!id || touches.has(id)) continue;
    const x = i % w;
    if (
      (x > 0 && alpha[i - 1] < 128) ||
      (x < w - 1 && alpha[i + 1] < 128) ||
      (i >= w && alpha[i - w] < 128) ||
      (i < n - w && alpha[i + w] < 128)
    )
      touches.add(id);
  }
  let selected = 0;
  for (let i = 0; i < n; i++) if (alpha[i] >= 128) selected++;
  const minPiece = n * 0.002;
  const drop = new Set([...touches].filter((id) => sizes[id] >= minPiece));
  let dropped = 0;
  for (const id of drop) dropped += sizes[id];
  if (!drop.size || dropped > selected / 3) return m;
  const out = alpha.slice();
  for (let i = 0; i < n; i++) if (drop.has(label[i])) out[i] = 0;
  // Dropping can leave crumbs: keep the largest remaining piece.
  const rest = components(w, h, (p) => out[p] >= 128);
  let big = 1;
  for (let id = 2; id < rest.sizes.length; id++) if (rest.sizes[id] > rest.sizes[big]) big = id;
  for (let i = 0; i < n; i++) if (out[i] >= 128 && rest.label[i] !== big) out[i] = 0;
  return { w, h, alpha: out };
}
