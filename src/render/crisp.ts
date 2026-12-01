// Pixel-art finishing passes for things drawn with smooth vector shapes (cups,
// the ball, the table top), so they sit with the pixel-art characters: hard
// edges instead of soft anti-aliased ones, colors from a small palette, and a
// one-pixel ink outline round solid shapes.

const INK = [13, 10, 8];

/**
 * Harden a layer drawn over transparency: every pixel's opacity is snapped to a
 * few levels (none, glass, see-through, solid), and transparent pixels touching
 * a solid-ish one get a dark ink outline.
 */
export function crispLayer(x: CanvasRenderingContext2D, w = x.canvas.width, h = x.canvas.height, outline = 200, ink: readonly number[] = INK): void {
  if (!w || !h) return;
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const a = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = d[i * 4 + 3];
    // 0 · glass (~0.24) · see-through (~0.6) · solid.
    const s = v < 20 ? 0 : v < 80 ? 62 : v < 190 ? 155 : 255;
    a[i] = s;
    d[i * 4 + 3] = s;
  }
  for (let y = 0; y < h; y++) {
    for (let x0 = 0; x0 < w; x0++) {
      const i = y * w + x0;
      if (a[i]) continue;
      const near = (x0 > 0 && a[i - 1] >= 155) || (x0 < w - 1 && a[i + 1] >= 155) || (y > 0 && a[i - w] >= 155) || (y < h - 1 && a[i + w] >= 155);
      if (!near || !outline) continue;
      d[i * 4] = ink[0];
      d[i * 4 + 1] = ink[1];
      d[i * 4 + 2] = ink[2];
      d[i * 4 + 3] = outline;
    }
  }
  x.putImageData(img, 0, 0);
}

const paletteCache = new WeakMap<HTMLCanvasElement, number[][]>();
/** The art's most used colors (up to `max`), for snapping a smoothed copy back onto them. */
function paletteOf(art: HTMLCanvasElement, max = 40): number[][] {
  let p = paletteCache.get(art);
  if (p) return p;
  const d = art.getContext('2d')!.getImageData(0, 0, art.width, art.height).data;
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    // Group close shades (5 bits a channel) and keep their average.
    const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    const c = counts.get(key);
    if (c) {
      c.n++;
      c.r += d[i];
      c.g += d[i + 1];
      c.b += d[i + 2];
    } else counts.set(key, { n: 1, r: d[i], g: d[i + 1], b: d[i + 2] });
  }
  p = [...counts.values()]
    .sort((u, v) => v.n - u.n)
    .slice(0, max)
    .map((c) => [Math.round(c.r / c.n), Math.round(c.g / c.n), Math.round(c.b / c.n)]);
  paletteCache.set(art, p);
  return p;
}

/**
 * Snap a smoothly scaled-down picture of `art` (a table top) back onto the art's
 * own colors, with hard edges: no blurry in-between shades, so it reads as pixel
 * art at screen size while thin painted lines still survive the scaling.
 */
export function snapToArt(x: CanvasRenderingContext2D, art: HTMLCanvasElement): void {
  const pal = paletteOf(art);
  if (!pal.length) return;
  const { width: w, height: h } = x.canvas;
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  const memo = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    const al = d[i + 3];
    if (al < 110) {
      d[i + 3] = 0;
      continue;
    }
    d[i + 3] = 255;
    const key = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2);
    let k = memo.get(key);
    if (k === undefined) {
      let best = Infinity;
      k = 0;
      for (let j = 0; j < pal.length; j++) {
        const dr = d[i] - pal[j][0];
        const dg = d[i + 1] - pal[j][1];
        const db = d[i + 2] - pal[j][2];
        // Weighted for how eyes see brightness.
        const e = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (e < best) {
          best = e;
          k = j;
        }
      }
      memo.set(key, k);
    }
    d[i] = pal[k][0];
    d[i + 1] = pal[k][1];
    d[i + 2] = pal[k][2];
  }
  x.putImageData(img, 0, 0);
}

/**
 * A pixel-art ring traced on the canvas pixel grid: every pixel whose center is
 * within the band between two ellipses (same center, `rx`/`ry` and inner
 * fraction `inner`) is filled. Hard edged, no anti-aliasing.
 */
export function pixelRing(x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, band: number, color: string): void {
  if (rx < 0.5 || ry < 0.5) return;
  x.fillStyle = color;
  const x0 = Math.floor(cx - rx - 1);
  const x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1);
  const y1 = Math.ceil(cy + ry + 1);
  const rin = Math.max(0, rx - band);
  const ryin = Math.max(0, ry - band * (ry / rx));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      const out = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      if (out > 1) continue;
      const inn = rin > 0 && ryin > 0 ? (dx * dx) / (rin * rin) + (dy * dy) / (ryin * ryin) : 2;
      if (inn < 1) continue;
      x.fillRect(px, py, 1, 1);
    }
  }
}

/** Fill an ellipse on the pixel grid with a checkerboard (a see-through pixel-art tint). */
export function pixelDither(x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string, phase = 0): void {
  if (rx < 0.5 || ry < 0.5) return;
  x.fillStyle = color;
  for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++) {
    for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
      if ((px + py + phase) % 2) continue;
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) x.fillRect(px, py, 1, 1);
    }
  }
}
