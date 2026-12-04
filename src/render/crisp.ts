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
 * fraction `inner`) is filled. Hard edged, no anti-aliasing. With `dashes`, it is broken into that
 * many dashes (and as many gaps) around.
 */
export function pixelRing(x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, band: number, color: string, dashes = 0): void {
  if (rx < 0.5 || ry < 0.5) return;
  x.fillStyle = color;
  const x0 = Math.floor(cx - rx - 1);
  const x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1);
  const y1 = Math.ceil(cy + ry + 1);
  const rin = Math.max(0, rx - band);
  const ryin = Math.max(0, ry - band * (ry / rx));
  // Each row's pixels go down as runs (one call per stretch, not per pixel).
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - cy;
    let run = -1;
    for (let px = x0; px <= x1 + 1; px++) {
      let on = false;
      if (px <= x1) {
        const dx = px + 0.5 - cx;
        on =
          (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1 &&
          (rin > 0 && ryin > 0 ? (dx * dx) / (rin * rin) + (dy * dy) / (ryin * ryin) : 2) >= 1 &&
          !(dashes && Math.floor(((Math.atan2(dy, dx) / (Math.PI * 2) + 1.0625) * dashes * 2) % (dashes * 2)) % 2);
      }
      if (on) {
        if (run < 0) run = px;
      } else if (run >= 0) {
        x.fillRect(run, py, px - run, 1);
        run = -1;
      }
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

const figTmp: { c: HTMLCanvasElement | null } = { c: null };
/** Finished figures by pose (see drawFigure's `key`): most frames a player holds the same pose, so this is drawn once. */
const figCache = new Map<string, { c: HTMLCanvasElement | null; ox: number; oy: number }>();
/**
 * How many finished poses to keep: the players (each breathing, swinging, hopping) and the side
 * tables' rallies all cycle through a few each, and a smaller cache kept redrawing them.
 */
const FIG_CACHE_MAX = 320;
/** And at most this many pixels across them all (about 16 MB): big close-up figures count for more. */
const FIG_CACHE_AREA = 4_000_000;
let figArea = 0;
const ids = new WeakMap<object, number>();
let nextId = 1;
/** A short stable id for an object (a sprite), for cache keys. */
export function idOf(o: object): number {
  let n = ids.get(o);
  if (!n) ids.set(o, (n = nextId++));
  return n;
}

/**
 * Draw a character (or anything figure-like) the way the cups are drawn: onto a scratch layer at the
 * scene's pixel size, then finished there (hard edges, a light side and a shadow side, a one-pixel
 * ink outline) and laid onto `into`. `draw` paints with (0, 0) at the figure's feet; the box spans
 * `left`..`right` and `up` above to `down` below the feet, in pixels. With a `key` (everything that
 * changes the picture), the finished figure is kept and reused while the key stays the same.
 */
export function drawFigure(into: CanvasRenderingContext2D, fx: number, fy: number, left: number, right: number, up: number, down: number, draw: (x: CanvasRenderingContext2D) => void, key?: string, ink: readonly number[] = INK): void {
  const hit = key ? figCache.get(key) : undefined;
  if (hit) {
    // Most recently used to the back (the oldest is dropped first).
    figCache.delete(key!);
    figCache.set(key!, hit);
    if (hit.c) into.drawImage(hit.c, Math.round(fx) - hit.ox, Math.round(fy) - hit.oy);
    return;
  }
  const w = Math.max(1, Math.ceil(left + right) + 2);
  const h = Math.max(1, Math.ceil(up + down) + 2);
  // Painted and finished on the scratch canvas (read back, so kept off the graphics card).
  const c = (figTmp.c ??= document.createElement('canvas'));
  if (c.width < w || c.height < h) {
    c.width = Math.max(c.width, w);
    c.height = Math.max(c.height, h);
  }
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, w, h);
  x.imageSmoothingEnabled = false;
  const ox = Math.round(left) + 1;
  const oy = Math.round(up) + 1;
  x.save();
  x.translate(ox, oy);
  draw(x);
  x.restore();
  const img = x.getImageData(0, 0, w, h);
  const box = finishPixels(img.data, w, h, ink);
  if (!key) {
    // Only the part that changed goes back (most of a figure's box is empty air).
    if (!box) return;
    x.putImageData(img, 0, 0, box.x, box.y, box.w, box.h);
    into.drawImage(c, box.x, box.y, box.w, box.h, Math.round(fx) - ox + box.x, Math.round(fy) - oy + box.y, box.w, box.h);
    return;
  }
  // A kept pose holds just the figure (cut to its box): a quarter or so of the box it was painted in,
  // so many more fit in the cache, and a plain canvas the browser can keep on the graphics card.
  const area = box ? box.w * box.h : 0;
  let kc: HTMLCanvasElement | null = null;
  // Drop the least recently used until there's room (reusing the last canvas dropped).
  while (figCache.size && (figCache.size >= FIG_CACHE_MAX || figArea + area > FIG_CACHE_AREA)) {
    const [oldKey, old] = figCache.entries().next().value!;
    figCache.delete(oldKey);
    if (old.c) {
      figArea -= old.c.width * old.c.height;
      kc = old.c;
    }
  }
  if (!box) {
    figCache.set(key, { c: null, ox: 0, oy: 0 });
    return;
  }
  kc ??= document.createElement('canvas');
  kc.width = box.w;
  kc.height = box.h;
  kc.getContext('2d')!.putImageData(img, -box.x, -box.y, box.x, box.y, box.w, box.h);
  figCache.set(key, { c: kc, ox: ox - box.x, oy: oy - box.y });
  figArea += area;
  into.drawImage(kc, Math.round(fx) - ox + box.x, Math.round(fy) - oy + box.y);
}

let mask = new Uint8Array(0);
/**
 * The figure finish (hard edges, a lit side (left) and a shaded side (right), and an ink outline)
 * on RGBA data (`d`, `w` × `h`), in place. Returns the box it changed
 * (null when the layer was empty).
 */
export function finishPixels(d: Uint8ClampedArray, w: number, h: number, ink: readonly number[] = INK): { x: number; y: number; w: number; h: number } | null {
  const n = w * h;
  if (mask.length < n) mask = new Uint8Array(n);
  const s = mask;
  s.fill(0, 0, n);
  // Snap opacity (solid or clear), noting the box of anything drawn and of the solid part.
  let ax0 = w, ay0 = h, ax1 = -1, ay1 = -1;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let c = 0; c < w; c++) {
      const o = (row + c) * 4 + 3;
      const a = d[o];
      if (!a) continue;
      if (c < ax0) ax0 = c;
      if (c > ax1) ax1 = c;
      if (y < ay0) ay0 = y;
      ay1 = y;
      if (a >= 128) {
        s[row + c] = 1;
        d[o] = 255;
        if (c < x0) x0 = c;
        if (c > x1) x1 = c;
        if (y < y0) y0 = y;
        y1 = y;
      } else d[o] = 0;
    }
  }
  if (ax1 < 0) return null;
  const changed = () => {
    const bx = Math.max(0, ax0 - 1);
    const by = Math.max(0, ay0 - 1);
    return { x: bx, y: by, w: Math.min(w - 1, ax1 + 1) - bx + 1, h: Math.min(h - 1, ay1 + 1) - by + 1 };
  };
  if (x1 < 0) return changed();
  const tone = (i: number, k: number) => {
    const o = i * 4;
    d[o] = Math.min(255, d[o] * k);
    d[o + 1] = Math.min(255, d[o + 1] * k);
    d[o + 2] = Math.min(255, d[o + 2] * k);
  };
  // Along each row: a wide run of solid pixels gets a faint shadow on its right edge and a faint
  // lit edge on its left (kept light: a strong band read as a heavy drop shadow).
  for (let y = y0; y <= y1; y++) {
    let a = -1;
    for (let i0 = x0; i0 <= x1 + 1; i0++) {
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
  // Light from above: the top pixel of each column catches a little of it.
  for (let i0 = x0; i0 <= x1; i0++)
    for (let y = Math.max(1, y0); y <= y1; y++)
      if (s[y * w + i0] && !s[(y - 1) * w + i0]) tone(y * w + i0, 1.05);
  // The outline round the silhouette: a dark shade of the color it borders ("selective" outline),
  // leaning toward the ink, so it frames the figure without a hard black line. (It only reads solid
  // pixels and only writes clear ones, so it can work in place.)
  for (let y = Math.max(0, y0 - 1); y <= Math.min(h - 1, y1 + 1); y++)
    for (let i0 = Math.max(0, x0 - 1); i0 <= Math.min(w - 1, x1 + 1); i0++) {
      const i = y * w + i0;
      if (s[i]) continue;
      const nb = i0 > 0 && s[i - 1] ? i - 1 : i0 < w - 1 && s[i + 1] ? i + 1 : y > 0 && s[i - w] ? i - w : y < h - 1 && s[i + w] ? i + w : -1;
      if (nb < 0) continue;
      const o = i * 4;
      const q = nb * 4;
      d[o] = Math.round(d[q] * 0.3 + ink[0] * 0.55);
      d[o + 1] = Math.round(d[q + 1] * 0.3 + ink[1] * 0.55);
      d[o + 2] = Math.round(d[q + 2] * 0.3 + ink[2] * 0.55);
      d[o + 3] = 235;
    }
  return changed();
}
