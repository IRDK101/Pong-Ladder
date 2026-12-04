// The game's shared palette and the pixel-art pass that puts painted scenery
// onto it. Everything outside the tables (the basement, the Moon, the HUD and
// menus) takes its colors from these ramps, so it all reads as one game with
// the cups, table and crosshair: hard pixels, a small set of colors, smooth
// shading turned into ordered dither, and dark ink edges round shapes.

/** Color ramps, dark to light. */
export const RAMPS = {
  ink: ['#0d0a08', '#1a1614', '#2a2522', '#3d3833', '#57514a', '#7a736a', '#b3a58d', '#cfc8bb', '#f2ead8', '#fff4dc', '#ffffff'],
  slate: ['#14161d', '#22252e', '#2e313b', '#474a55', '#646772', '#868994', '#a9acb6', '#cdd0d8', '#eef0f5'],
  // Close-set cool grays (the Moon's ground and rock): neighbors this near dither calmly.
  stone: ['#2f2e33', '#3e3d42', '#4f4e53', '#5d5c61', '#68676b', '#727175', '#7a797d', '#858488', '#8f8e93', '#9c9ba0', '#b9b8bb', '#d4d3d8', '#e2e1e6'],
  wood: ['#1f120a', '#2a190c', '#33200f', '#3f2512', '#4d2e16', '#5a361c', '#6b4223', '#7a4e25', '#8a5a2c', '#b07a43', '#d9b07a', '#f0d6a6'],
  khaki: ['#2b2412', '#3a3016', '#3b3324', '#4a3f24', '#5c4a24', '#7d6a3a', '#9c8550', '#c8b89a', '#c9b07a', '#e6d6a8'],
  clay: ['#2a1a14', '#3d261c', '#4b2a1f', '#5f4232', '#7a5a46', '#9a7a62', '#c4a58a'],
  rust: ['#2e110c', '#4b1f16', '#55261a', '#6a311f', '#7a3b25', '#8e3a22', '#a8361f', '#b8432a', '#d6342c', '#ff5a4a', '#ff6a5c', '#ff7b6b', '#ff8a6b', '#ffb0a0'],
  gold: ['#3d300f', '#5c4a1a', '#8a6a18', '#c99a2e', '#e8c547', '#ffd166', '#ffe066', '#ffe6a0'],
  orange: ['#5a2410', '#8a3a14', '#d4682c', '#ff8a3a', '#ff9a3c', '#ffb070'],
  green: ['#0f261a', '#1f5a36', '#2e8a4a', '#4fbf63', '#7fe08c', '#8fe388', '#d0f5c0'],
  teal: ['#0e2e2b', '#17544e', '#1f7a70', '#3fb59a', '#4fd6c4', '#a8f0e6'],
  sky: ['#0f2a3a', '#1f5a7a', '#35b6e8', '#5fd0ff', '#7fc8f8', '#9fd8ff', '#e6f6ff'],
  blue: ['#0b1224', '#1a2a44', '#24407a', '#2c62d6', '#6aa0ff', '#b8d0ff'],
  violet: ['#24142e', '#3a1f4a', '#5c3a7a', '#7b4fa0', '#b07ad0', '#d8b8f0'],
  pink: ['#4a1430', '#8a2a5a', '#d98ab8', '#ff6fb5', '#ffc0e0'],
} as const;

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** Every palette color as [r, g, b]. */
export const PALETTE: number[][] = Object.values(RAMPS).flatMap((r) => r.map(hex));
/** Which ramp each palette color is on (dithering only mixes shades of one ramp, or with the neutrals). */
const RAMP_OF: number[] = Object.values(RAMPS).flatMap((r, i) => r.map(() => i));

// 4×4 ordered dither thresholds (0..15).
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * For every color (5 bits a channel): the nearest palette color, the next one along the line
 * toward the actual color, and how far along (0..16) it sits, for ordered dithering between the two.
 */
let lut: Uint16Array | null = null;
function table(): Uint16Array {
  if (lut) return lut;
  lut = new Uint16Array(32768 * 2);
  const P = PALETTE;
  const err = (r: number, g: number, b: number, c: number[]) => {
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    return dr * dr * 2 + dg * dg * 4 + db * db * 3;
  };
  for (let k = 0; k < 32768; k++) {
    const r = ((k >> 10) << 3) + 4;
    const g = (((k >> 5) & 31) << 3) + 4;
    const b = ((k & 31) << 3) + 4;
    let a = 0;
    let best = Infinity;
    for (let j = 0; j < P.length; j++) {
      const e = err(r, g, b, P[j]);
      if (e < best) {
        best = e;
        a = j;
      }
    }
    // The second color: the one that, mixed with the first, gets closest to the actual color.
    let c2 = a;
    let t = 0;
    let bestMix = best;
    const A = P[a];
    for (let j = 0; j < P.length; j++) {
      if (j === a) continue;
      if (RAMP_OF[j] !== RAMP_OF[a] && RAMP_OF[j] !== 0 && RAMP_OF[a] !== 0) continue;
      const B = P[j];
      const vx = B[0] - A[0];
      const vy = B[1] - A[1];
      const vz = B[2] - A[2];
      const len = vx * vx * 2 + vy * vy * 4 + vz * vz * 3;
      if (!len) continue;
      // Only blend close neighbors (shades of a ramp, or near hues), never wildly different colors.
      if (len > 30000) continue;
      const s = ((r - A[0]) * vx * 2 + (g - A[1]) * vy * 4 + (b - A[2]) * vz * 3) / len;
      if (s <= 0.06 || s >= 0.5) continue;
      const e = err(r, g, b, [A[0] + vx * s, A[1] + vy * s, A[2] + vz * s]);
      if (e < bestMix) {
        bestMix = e;
        c2 = j;
        t = s;
      }
    }
    lut[k * 2] = a | (c2 << 8);
    // Flat colors that sit near a palette color stay solid; only real in-between shades (gradients,
    // light falloff) dither, as a 25% or 50% mix, so surfaces read clean with dithered transitions.
    lut[k * 2 + 1] = t < 0.2 ? 0 : t < 0.36 ? 4 : 8;
  }
  return lut;
}

export interface PixelizeOptions {
  /** Dark ink round opaque shapes (on layers with transparency) and along strong light/dark edges. */
  ink?: boolean;
  /** How big a brightness jump (0..255) gets an ink edge on its dark side. */
  edge?: number;
}

/**
 * Put a painted picture onto the shared palette, pixel art style: each pixel becomes a palette
 * color, in-between shades become an ordered dither of the two nearest, see-through pixels become
 * solid or empty, and shapes get dark ink edges.
 */
export function pixelize(x: CanvasRenderingContext2D, opts: PixelizeOptions = {}): void {
  const { width: w, height: h } = x.canvas;
  if (!w || !h) return;
  const L = table();
  const P = PALETTE;
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const lum = new Uint8Array(n);
  const solid = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let i0 = 0; i0 < w; i0++) {
      const i = y * w + i0;
      const o = i * 4;
      const al = d[o + 3];
      if (al < 100) {
        d[o + 3] = 0;
        continue;
      }
      const k = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3);
      const pair = L[k * 2];
      const t = L[k * 2 + 1];
      const c = P[t > BAYER[(y & 3) * 4 + (i0 & 3)] ? pair >> 8 : pair & 255];
      d[o] = c[0];
      d[o + 1] = c[1];
      d[o + 2] = c[2];
      d[o + 3] = 255;
      solid[i] = 1;
      lum[i] = (c[0] * 3 + c[1] * 6 + c[2]) / 10;
    }
  }
  if (opts.ink) {
    const ink = P[0];
    const jump = opts.edge ?? 64;
    const mark = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      for (let i0 = 0; i0 < w; i0++) {
        const i = y * w + i0;
        if (!solid[i]) {
          // A clear pixel touching a shape: its outline.
          if ((i0 > 0 && solid[i - 1]) || (i0 < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w])) mark[i] = 2;
          continue;
        }
        // The dark side of a sharp light/dark edge (to the right or below).
        const l = lum[i];
        if ((i0 < w - 1 && solid[i + 1] && lum[i + 1] - l > jump) || (y < h - 1 && solid[i + w] && lum[i + w] - l > jump) || (i0 > 0 && solid[i - 1] && lum[i - 1] - l > jump) || (y > 0 && solid[i - w] && lum[i - w] - l > jump)) mark[i] = 1;
      }
    }
    for (let i = 0; i < n; i++) {
      if (!mark[i]) continue;
      const o = i * 4;
      d[o] = ink[0];
      d[o + 1] = ink[1];
      d[o + 2] = ink[2];
      d[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
}

/** Darken the edges of a painted (not yet pixelized) picture: the pixel pass turns it into dithered bands. */
export function paintVignette(x: CanvasRenderingContext2D, strength = 0.55): void {
  const { width: w, height: h } = x.canvas;
  const g = x.createRadialGradient(w / 2, h * 0.55, h * 0.4, w / 2, h * 0.55, w * 0.78);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  x.save();
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.restore();
}

const vignettes = new Map<string, HTMLCanvasElement>();
/**
 * A pixel-art vignette for a w×h buffer: the corners darken in an ordered dither of ink, not a
 * smooth gradient. `strength`: the darkness at the far corners (0..1).
 */
export function pixelVignette(w: number, h: number, strength = 0.6): HTMLCanvasElement {
  const key = `${w}x${h}:${strength}`;
  let c = vignettes.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const img = x.createImageData(w, h);
  const d = img.data;
  const cx = w / 2;
  const cy = h * 0.55;
  const r0 = h * 0.35;
  const r1 = w * 0.75;
  for (let y = 0; y < h; y++)
    for (let i = 0; i < w; i++) {
      const f = Math.max(0, Math.min(1, (Math.hypot(i - cx, y - cy) - r0) / (r1 - r0)));
      // Two steps of darkness, each laid down as an ordered dither.
      const v = f * 32;
      const b = BAYER[(y & 3) * 4 + (i & 3)];
      const a = v > 16 + b ? 2 : v > b ? 1 : 0;
      if (!a) continue;
      const o = (y * w + i) * 4;
      d[o] = 13;
      d[o + 1] = 10;
      d[o + 2] = 8;
      d[o + 3] = Math.round(255 * strength * (a / 2));
    }
  x.putImageData(img, 0, 0);
  if (vignettes.size > 6) vignettes.clear();
  vignettes.set(key, c);
  return c;
}
