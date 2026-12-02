// Basic photo edits: frame shape, rotate, straighten, flip, size and
// position, brightness / contrast / saturation. The editor previews them
// with CSS (transforms + filters) and saves by drawing the same transform on
// a canvas and applying the same colour maths as the CSS filters.

export type Aspect = 'original' | '3:4' | '1:1' | '4:3';

export interface Edits {
  aspect: Aspect;
  /** Quarter turns clockwise (0..3). */
  quarter: number;
  /** Fine rotation in degrees (straighten), -15..15. */
  angle: number;
  flip: boolean;
  /** 1 = the photo just covers the frame; below 1 leaves white around it. */
  zoom: number;
  /** Offset of the photo's centre, as a share of the frame's width / height. */
  panX: number;
  panY: number;
  /** 1 = unchanged. */
  brightness: number;
  contrast: number;
  saturation: number;
}

export const NO_EDITS: Edits = {
  aspect: 'original',
  quarter: 0,
  angle: 0,
  flip: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  brightness: 1,
  contrast: 1,
  saturation: 1,
};

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
export const ANGLE_MAX = 15;
/** Longest edge of the saved photo (same as other photos). */
export const MAX_EDGE = 1600;

export const isUnedited = (e: Edits) => (Object.keys(NO_EDITS) as (keyof Edits)[]).every((k) => e[k] === NO_EDITS[k]);

/** Photo size after the quarter turns. */
export function turned(w: number, h: number, quarter: number) {
  return quarter % 2 ? { w: h, h: w } : { w, h };
}

/** Output frame size for an image of w x h with these edits (long edge at most MAX_EDGE). */
export function frameSize(w: number, h: number, e: Pick<Edits, 'aspect' | 'quarter'>) {
  const t = turned(w, h, e.quarter);
  const ratio = e.aspect === 'original' ? t.w / t.h : e.aspect === '3:4' ? 3 / 4 : e.aspect === '1:1' ? 1 : 4 / 3;
  // Keep about the photo's own resolution, never above MAX_EDGE.
  const long = Math.min(MAX_EDGE, Math.max(t.w, t.h));
  return ratio >= 1 ? { w: long, h: Math.round(long / ratio) } : { w: Math.round(long * ratio), h: long };
}

/**
 * Scale from source pixels to frame pixels so that, at zoom 1, the
 * (turned and straightened) photo covers the whole frame with no corners.
 */
export function coverScale(w: number, h: number, frame: { w: number; h: number }, e: Pick<Edits, 'quarter' | 'angle'>) {
  const t = turned(w, h, e.quarter);
  const a = (Math.abs(e.angle) * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // The rotated frame's bounding box must fit inside the photo.
  const needW = frame.w * cos + frame.h * sin;
  const needH = frame.w * sin + frame.h * cos;
  return Math.max(needW / t.w, needH / t.h);
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The full transform, for both the CSS preview and the canvas. Units are frame pixels. */
export function transformFor(w: number, h: number, frame: { w: number; h: number }, e: Edits) {
  const scale = coverScale(w, h, frame, e) * e.zoom;
  return {
    dx: frame.w / 2 + e.panX * frame.w,
    dy: frame.h / 2 + e.panY * frame.h,
    rotate: e.quarter * 90 + e.angle,
    scaleX: e.flip ? -scale : scale,
    scaleY: scale,
  };
}

/** CSS filter string for the preview. */
export const cssFilter = (e: Edits) => `brightness(${e.brightness}) contrast(${e.contrast}) saturate(${e.saturation})`;

/**
 * Apply brightness, contrast and saturation in place, with the same formulas
 * (and order) as the CSS filter functions, so the saved photo matches the preview.
 */
export function adjustPixels(px: Uint8ClampedArray, e: Pick<Edits, 'brightness' | 'contrast' | 'saturation'>) {
  const { brightness: b, contrast: c, saturation: s } = e;
  if (b === 1 && c === 1 && s === 1) return;
  // Lookup table for brightness then contrast (per channel, clamped like CSS).
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const bv = Math.min(1, (v / 255) * b);
    lut[v] = Math.round(((bv - 0.5) * c + 0.5) * 255);
  }
  const m = [
    0.213 + 0.787 * s,
    0.715 - 0.715 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 + 0.285 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 - 0.715 * s,
    0.072 + 0.928 * s,
  ];
  for (let i = 0; i < px.length; i += 4) {
    const r = lut[px[i]];
    const g = lut[px[i + 1]];
    const bl = lut[px[i + 2]];
    if (s === 1) {
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = bl;
    } else {
      px[i] = m[0] * r + m[1] * g + m[2] * bl;
      px[i + 1] = m[3] * r + m[4] * g + m[5] * bl;
      px[i + 2] = m[6] * r + m[7] * g + m[8] * bl;
    }
  }
}

/** Render the edited photo: white where the photo does not reach. */
export async function renderEdits(img: CanvasImageSource, w: number, h: number, e: Edits): Promise<Blob> {
  const frame = frameSize(w, h, e);
  const t = transformFor(w, h, frame, e);
  const c = document.createElement('canvas');
  c.width = frame.w;
  c.height = frame.h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, frame.w, frame.h);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(t.dx, t.dy);
  ctx.rotate((t.rotate * Math.PI) / 180);
  ctx.scale(t.scaleX, t.scaleY);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (e.brightness !== 1 || e.contrast !== 1 || e.saturation !== 1) {
    const data = ctx.getImageData(0, 0, frame.w, frame.h);
    adjustPixels(data.data, e);
    ctx.putImageData(data, 0, 0);
  }
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => {
        c.width = c.height = 0; // free canvas memory now (iOS limit)
        if (b) resolve(b);
        else reject(new Error('Could not save the photo'));
      },
      'image/jpeg',
      0.9,
    ),
  );
}
