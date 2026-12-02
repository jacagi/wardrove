import { describe, expect, it } from 'vitest';
import { NO_EDITS, adjustPixels, coverScale, frameSize, isUnedited, transformFor, turned } from './photoEdit';

describe('frameSize', () => {
  it('keeps the photo shape and size by default', () => {
    expect(frameSize(1200, 1600, NO_EDITS)).toEqual({ w: 1200, h: 1600 });
  });
  it('swaps sides on a quarter turn', () => {
    expect(frameSize(1200, 1600, { aspect: 'original', quarter: 1 })).toEqual({ w: 1600, h: 1200 });
    expect(turned(10, 20, 3)).toEqual({ w: 20, h: 10 });
  });
  it('uses the chosen shape, capped at 1600px', () => {
    expect(frameSize(1200, 1600, { aspect: '1:1', quarter: 0 })).toEqual({ w: 1600, h: 1600 });
    expect(frameSize(3000, 4000, { aspect: '3:4', quarter: 0 })).toEqual({ w: 1200, h: 1600 });
    expect(frameSize(800, 600, { aspect: '4:3', quarter: 0 })).toEqual({ w: 800, h: 600 });
  });
});

describe('coverScale', () => {
  it('fills the frame exactly when nothing is rotated', () => {
    expect(coverScale(1200, 1600, { w: 1200, h: 1600 }, { quarter: 0, angle: 0 })).toBeCloseTo(1);
    // A square frame from a portrait photo is limited by the width.
    expect(coverScale(1200, 1600, { w: 1600, h: 1600 }, { quarter: 0, angle: 0 })).toBeCloseTo(1600 / 1200);
  });
  it('zooms in when straightening so no corners show', () => {
    const s = coverScale(1200, 1600, { w: 1200, h: 1600 }, { quarter: 0, angle: 10 });
    expect(s).toBeGreaterThan(1.1);
    // Every frame corner, rotated back into the photo, lies inside it.
    const a = (10 * Math.PI) / 180;
    for (const [x, y] of [[-600, -800], [600, -800], [600, 800], [-600, 800]]) {
      const u = (x * Math.cos(a) + y * Math.sin(a)) / s;
      const v = (-x * Math.sin(a) + y * Math.cos(a)) / s;
      expect(Math.abs(u)).toBeLessThanOrEqual(600.01);
      expect(Math.abs(v)).toBeLessThanOrEqual(800.01);
    }
  });
});

describe('transformFor', () => {
  it('centres, rotates and flips', () => {
    const frame = { w: 1600, h: 1200 };
    const t = transformFor(1200, 1600, frame, { ...NO_EDITS, quarter: 1, flip: true, zoom: 0.5, panX: 0.25 });
    expect(t.rotate).toBe(90);
    expect(t.dx).toBe(800 + 400);
    expect(t.dy).toBe(600);
    expect(t.scaleX).toBeCloseTo(-0.5);
    expect(t.scaleY).toBeCloseTo(0.5);
  });
});

describe('adjustPixels', () => {
  const px = () => Uint8ClampedArray.from([100, 150, 200, 255]);
  it('does nothing without changes', () => {
    const p = px();
    adjustPixels(p, NO_EDITS);
    expect([...p]).toEqual([100, 150, 200, 255]);
  });
  it('brightness multiplies, like CSS brightness()', () => {
    const p = px();
    adjustPixels(p, { ...NO_EDITS, brightness: 1.2 });
    expect([...p]).toEqual([120, 180, 240, 255]);
  });
  it('contrast spreads from the middle, like CSS contrast()', () => {
    const p = px();
    adjustPixels(p, { ...NO_EDITS, contrast: 2 });
    expect([...p.slice(0, 3)]).toEqual([73, 173, 255]);
  });
  it('colour 0 gives grey, like CSS saturate(0)', () => {
    const p = px();
    adjustPixels(p, { ...NO_EDITS, saturation: 0 });
    expect(p[0]).toBe(p[1]);
    expect(p[1]).toBe(p[2]);
    expect(p[3]).toBe(255);
  });
});

it('isUnedited', () => {
  expect(isUnedited(NO_EDITS)).toBe(true);
  expect(isUnedited({ ...NO_EDITS, flip: true })).toBe(false);
});
