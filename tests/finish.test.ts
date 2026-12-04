import { describe, expect, it } from 'vitest';
import { finishPixels } from '../src/render/crisp';

/** The figure pass as it was before it was bounded and made copy-free (the reference). */
function reference(d: Uint8ClampedArray, w: number, h: number, ink: readonly number[]): void {
  const n = w * h;
  const s = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 3] >= 128) {
      s[i] = 1;
      d[i * 4 + 3] = 255;
    } else d[i * 4 + 3] = 0;
  }
  const tone = (i: number, k: number) => {
    const o = i * 4;
    d[o] = Math.min(255, d[o] * k);
    d[o + 1] = Math.min(255, d[o + 1] * k);
    d[o + 2] = Math.min(255, d[o + 2] * k);
  };
  for (let y = 0; y < h; y++) {
    let a = -1;
    for (let i0 = 0; i0 <= w; i0++) {
      const on = i0 < w && s[y * w + i0];
      if (on && a < 0) a = i0;
      if (!on && a >= 0) {
        const len = i0 - a;
        if (len >= 6) {
          const band = Math.max(1, Math.round(len * 0.08));
          for (let k = i0 - band; k < i0; k++) tone(y * w + k, 0.9);
          tone(y * w + a, 1.05);
        }
        a = -1;
      }
    }
  }
  for (let i0 = 0; i0 < w; i0++) for (let y = 1; y < h; y++) if (s[y * w + i0] && !s[(y - 1) * w + i0]) tone(y * w + i0, 1.05);
  const src = new Uint8ClampedArray(d);
  for (let y = 0; y < h; y++)
    for (let i0 = 0; i0 < w; i0++) {
      const i = y * w + i0;
      if (s[i]) continue;
      const nb = i0 > 0 && s[i - 1] ? i - 1 : i0 < w - 1 && s[i + 1] ? i + 1 : y > 0 && s[i - w] ? i - w : y < h - 1 && s[i + w] ? i + w : -1;
      if (nb < 0) continue;
      const o = i * 4;
      const q = nb * 4;
      d[o] = Math.round(src[q] * 0.3 + ink[0] * 0.55);
      d[o + 1] = Math.round(src[q + 1] * 0.3 + ink[1] * 0.55);
      d[o + 2] = Math.round(src[q + 2] * 0.3 + ink[2] * 0.55);
      d[o + 3] = 235;
    }
}

function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** A random figure: a few solid blobs with soft edges, somewhere in a mostly empty box (sometimes touching its sides). */
function figure(r: () => number, w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  const blobs = 1 + Math.floor(r() * 4);
  for (let b = 0; b < blobs; b++) {
    const cx = r() * w;
    const cy = r() * h;
    const rx = 1 + r() * w * 0.3;
    const ry = 1 + r() * h * 0.3;
    const col = [r() * 255, r() * 255, r() * 255];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (e > 1.3) continue;
        const o = (y * w + x) * 4;
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = Math.max(d[o + 3], e < 1 ? 255 : Math.round(255 * (1.3 - e) * 3));
      }
  }
  return d;
}

describe('figure finishing', () => {
  it('matches the reference pixel for pixel, and reports a box holding every change', () => {
    const r = rng(11);
    const ink = [26, 16, 6];
    for (let t = 0; t < 60; t++) {
      const w = 3 + Math.floor(r() * 70);
      const h = 3 + Math.floor(r() * 90);
      const a = figure(r, w, h);
      const before = new Uint8ClampedArray(a);
      const b = new Uint8ClampedArray(a);
      reference(a, w, h, ink);
      const box = finishPixels(b, w, h, ink);
      expect(Array.from(b)).toEqual(Array.from(a));
      // Nothing outside the box changed.
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (box && x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) continue;
          for (let k = 0; k < 4; k++) expect(b[(y * w + x) * 4 + k]).toBe(before[(y * w + x) * 4 + k]);
        }
    }
  });

  it('leaves an empty layer alone', () => {
    expect(finishPixels(new Uint8ClampedArray(10 * 10 * 4), 10, 10)).toBeNull();
  });
});
