import { describe, expect, it } from 'vitest';
import {
  blobAt,
  blobScore,
  boxMean,
  candidatePoints,
  centroid,
  combine,
  components,
  coverage,
  cropFrame,
  dilate,
  dropBackgroundColours,
  maskBox,
  overlayPixels,
  refineEdges,
} from './mask';

/** Build a confidence map from rows of characters: '#' = 0.95, '+' = 0.6, '.' = 0.05. */
function conf(rows: string[]) {
  const h = rows.length;
  const w = rows[0].length;
  const c = new Float32Array(w * h);
  rows.forEach((r, y) => [...r].forEach((ch, x) => (c[y * w + x] = ch === '#' ? 0.95 : ch === '+' ? 0.6 : 0.05)));
  return { c, w, h };
}

const on = (a: Uint8Array) => [...a].map((v) => (v >= 128 ? 1 : 0)).join('');

describe('components', () => {
  it('labels 4-connected regions with their sizes', () => {
    const { c, w, h } = conf(['##..', '#..#', '...#']);
    const { label, sizes } = components(w, h, (p) => c[p] > 0.5);
    expect(sizes.slice(1).sort()).toEqual([2, 3]);
    expect(label[0]).toBe(label[4]);
    expect(label[0]).not.toBe(label[7]);
  });
});

describe('blobAt', () => {
  const rows = ['..........', '.####.....', '.####...##', '.####...##', '..........'];

  it('keeps only the piece under the tap', () => {
    const { c, w, h } = conf(rows);
    const big = blobAt(c, w, h, { x: 0.2, y: 0.5 })!;
    expect(big[2 * w + 2]).toBe(255);
    expect(big[2 * w + 9]).toBe(0); // the other piece is dropped
    const small = blobAt(c, w, h, { x: 0.95, y: 0.6 })!;
    expect(small[2 * w + 9]).toBe(255);
    expect(small[2 * w + 2]).toBe(0);
  });

  it('falls back to the biggest piece when the tap misses', () => {
    const { c, w, h } = conf(rows);
    const m = blobAt(c, w, h, { x: 0.65, y: 0 })!;
    expect(m[2 * w + 2]).toBe(255);
    expect(m[2 * w + 9]).toBe(0);
  });

  it('returns null when nothing was found', () => {
    const { c, w, h } = conf(['....', '....']);
    expect(blobAt(c, w, h, { x: 0.5, y: 0.5 })).toBeNull();
  });

  it('fills small specks inside but keeps big holes', () => {
    // 30x30 ring with a 1px speck and a 10x10 hole.
    const w = 30;
    const h = 30;
    const c = new Float32Array(w * h);
    for (let y = 2; y < 28; y++) for (let x = 2; x < 28; x++) c[y * w + x] = 0.95;
    c[5 * w + 5] = 0.05; // speck
    for (let y = 12; y < 22; y++) for (let x = 12; x < 22; x++) c[y * w + x] = 0.05; // belt loop
    const m = blobAt(c, w, h, { x: 0.1, y: 0.1 })!;
    expect(m[5 * w + 5]).toBe(255);
    expect(m[16 * w + 16]).toBe(0);
  });

  it('fades the edge with the confidence', () => {
    const { c, w, h } = conf(['.......', '..+###.', '..+###.', '.......']);
    const m = blobAt(c, w, h, { x: 0.6, y: 0.4 })!;
    expect(m[1 * w + 4]).toBe(255);
    expect(m[1 * w + 2]).toBeGreaterThanOrEqual(128); // weak but connected: at least half
    expect(m[1 * w + 2]).toBeLessThan(255);
    expect(m[0]).toBe(0);
  });
});

describe('combine', () => {
  const a = Uint8Array.from([255, 255, 0, 0]);
  const b = Uint8Array.from([0, 255, 255, 0]);
  it('select replaces, add unions, erase subtracts', () => {
    expect([...combine(a, b, 'select')]).toEqual([0, 255, 255, 0]);
    expect([...combine(a, b, 'add')]).toEqual([255, 255, 255, 0]);
    expect([...combine(a, b, 'erase')]).toEqual([255, 0, 0, 0]);
    expect([...combine(null, b, 'add')]).toEqual([0, 255, 255, 0]);
  });
});

describe('dilate', () => {
  it('grows a pixel into a square', () => {
    const src = new Uint8Array(25);
    src[12] = 1;
    expect(on(dilate(src, 5, 5, 1).map((v) => v * 255))).toBe('0000001110011100111000000');
  });
});

describe('maskBox / coverage', () => {
  it('finds the garment box', () => {
    const alpha = new Uint8Array(20);
    alpha[6] = alpha[7] = alpha[11] = 255;
    alpha[0] = 60; // faint: ignored
    expect(maskBox({ w: 5, h: 4, alpha })).toEqual({ x: 1, y: 1, w: 2, h: 2 });
    expect(coverage({ w: 5, h: 4, alpha })).toBeCloseTo(3 / 20);
    expect(maskBox({ w: 5, h: 4, alpha: new Uint8Array(20) })).toBeNull();
  });
});

describe('cropFrame', () => {
  it('pads and grows to a 3:4 portrait frame around the garment', () => {
    const f = cropFrame({ x: 100, y: 100, w: 300, h: 200 }, 2);
    expect(f.w / f.h).toBeCloseTo(3 / 4, 2);
    // Centred on the garment (scaled by 2).
    expect(f.x + f.w / 2).toBeCloseTo(500, -1);
    expect(f.y + f.h / 2).toBeCloseTo(400, -1);
    expect(f.w).toBeGreaterThanOrEqual(600);
  });
});

describe('overlayPixels', () => {
  it('washes out the background and outlines the edge', () => {
    const alpha = new Uint8Array(25);
    for (const p of [6, 7, 8, 11, 12, 13, 16, 17, 18]) alpha[p] = 255;
    const px = overlayPixels({ w: 5, h: 5, alpha }, [10, 20, 30], 0.5);
    expect([...px.slice(0, 4)]).toEqual([255, 255, 255, 128]); // background corner
    expect([...px.slice(6 * 4, 6 * 4 + 4)]).toEqual([10, 20, 30, 255]); // inner edge
    expect(px[12 * 4 + 3]).toBe(0); // centre is clear
  });
});

describe('boxMean', () => {
  it('averages a square around each pixel', () => {
    const src = Float32Array.from([0, 0, 9, 0, 0]);
    expect([...boxMean(src, 5, 1, 1)].map((v) => +v.toFixed(2))).toEqual([0, 3, 3, 3, 0]);
  });
});

describe('refineEdges', () => {
  // Photo: dark garment in the left 10 columns, light floor on the right; the mask spills 1px over and is blurry.
  const w = 20;
  const h = 12;
  const photo = (floor: number) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = i % w < 10 ? 40 : floor;
      rgba.set([v, v, v, 255], i * 4);
    }
    return rgba;
  };
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    alpha[i] = x < 11 ? 255 : x === 11 ? 160 : x === 12 ? 90 : 0;
  }
  const row = (a: Uint8Array) => [...a.slice(5 * w, 6 * w)];

  it('moves a soft, misplaced edge onto the edge in the photo', () => {
    const out = row(refineEdges({ w, h, alpha }, photo(220)).alpha);
    expect(out.slice(0, 10).every((v) => v === 255)).toBe(true); // garment stays
    expect(out.slice(10).every((v) => v === 0)).toBe(true); // floor next to it is dropped, no halo
  });

  it('keeps the outline where garment and floor look alike', () => {
    expect(row(refineEdges({ w, h, alpha }, photo(46)).alpha)).toEqual(row(alpha));
  });
});

describe('blobScore / centroid / candidatePoints', () => {
  const w = 20;
  const h = 20;
  const square = (x0: number, y0: number, x1: number, y1: number) => {
    const a = new Uint8Array(w * h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 255;
    return a;
  };
  it('prefers a garment inside the frame over a floor running off it', () => {
    expect(blobScore(square(5, 5, 15, 15), w, h)).toBeGreaterThan(blobScore(square(0, 10, 20, 20), w, h));
    expect(blobScore(new Uint8Array(w * h), w, h)).toBe(-10);
  });
  it('finds the centre, or the nearest point on a ring', () => {
    expect(centroid(square(4, 4, 8, 8), w, h)).toEqual({ x: 5.5 / 19, y: 5.5 / 19 });
    const ring = square(2, 2, 18, 18);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) ring[y * w + x] = 0;
    const c = centroid(ring, w, h)!;
    expect(ring[Math.round(c.y * 19) * w + Math.round(c.x * 19)]).toBe(255);
  });
  it('tries the given point, the centre and four around it, without repeats', () => {
    expect(candidatePoints({ x: 0.5, y: 0.5 })).toHaveLength(5);
    expect(candidatePoints({ x: 0.2, y: 0.2 })[0]).toEqual({ x: 0.2, y: 0.2 });
  });
});

describe('dropBackgroundColours', () => {
  it('drops a strip of sofa between sleeve and body, keeps the garment', () => {
    const w = 40;
    const h = 40;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const alpha = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const garment = x >= 8 && x < 32 && y >= 8 && y < 32 && !(x >= 18 && x < 22 && y >= 20); // body with a gap
        const strip = x >= 18 && x < 22 && y >= 20 && y < 32; // sofa showing in the gap, selected by mistake
        const [r, g, b] = garment ? [30, 40, 80] : [220, 210, 190];
        rgba.set([r, g, b, 255], i * 4);
        alpha[i] = garment || strip ? 255 : 0;
      }
    const out = dropBackgroundColours({ w, h, alpha }, rgba);
    expect(out.alpha[25 * w + 20]).toBe(0); // strip gone
    expect(out.alpha[25 * w + 12]).toBe(255); // garment kept
  });
  it('leaves a garment alone when it shares the floor colour', () => {
    const w = 20;
    const h = 20;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(128);
    const alpha = new Uint8Array(w * h);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) alpha[y * w + x] = 255;
    expect(dropBackgroundColours({ w, h, alpha }, rgba).alpha).toEqual(alpha);
  });
});
