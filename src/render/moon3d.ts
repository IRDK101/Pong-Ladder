// Moon mode's scenery: the table set up on the lunar surface. A black sky
// full of stars with the Milky Way across it, the Earth hanging over the far
// end (and the sun low behind the other team), a ring of gray mountains on the
// horizon, cratered regolith with boulders, footprints and rover tracks, and a
// little base around the table: a lander, a flag, a rover, a habitat dome,
// floodlight masts and a cooler. It never moves during a match, so each view
// is drawn once and kept.

import type { GameConfig } from '../config';
import type { Vec3 } from '../core/physics';
import type { Theme } from '../theme';
import { project, type Camera } from './camera';
import { box, cylinder, disc, line, poly, textBitmap, wallImage } from './prims';

const SKY = '#03040a';
const GROUND = '#7a797d';
const GROUND_DARK = '#68676b';
const GROUND_LIGHT = '#8e8d91';
const ROCK = { top: '#a2a1a5', side: '#6c6b70', front: '#56555a' };

const cache = new Map<string, HTMLCanvasElement>();
/** How fast the ground falls away from the table: drop = distance² / CURVE (m). */
const CURVE = 70;

export function drawMoon(b: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera): void {
  const W = b.canvas.width;
  const H = b.canvas.height;
  const key = `${W}x${H}:${[cam.eye.x, cam.eye.y, cam.eye.z, cam.f.x, cam.f.y, cam.f.z].map((v) => v.toFixed(3)).join(',')}`;
  let img = cache.get(key);
  if (!img) {
    img = document.createElement('canvas');
    img.width = W;
    img.height = H;
    const o = img.getContext('2d')!;
    o.imageSmoothingEnabled = false;
    paintMoon(o, theme, cfg, cam, W, H);
    if (cache.size > 8) cache.clear();
    cache.set(key, img);
  }
  b.drawImage(img, 0, 0);
}

function paintMoon(b: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, W: number, H: number): void {
  const { length: L, width: TW } = cfg.table;
  const floorZ = -cfg.physics.tableHeight;
  const C = { x: L / 2, y: TW / 2 };
  let seed = 29;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const P = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
  // A small, round world: the ground curves away (exaggerated), so the horizon comes into view
  // over the table with the sky above it. g(x, y, up) is a point on the ground (up = height above it).
  const drop = (x: number, y: number) => ((x - L / 2) ** 2 + (y - TW / 2) ** 2) / CURVE;
  const g = (x: number, y: number, up = 0): Vec3 => P(x, y, floorZ + up - drop(x, y));
  // Where the sun is (low, behind Team A) and where the Earth hangs (over Team B's end).
  const sunAz = Math.PI * 0.94;
  const sunDir = { x: Math.cos(sunAz), y: Math.sin(sunAz) };

  // --- Sky and stars.
  b.fillStyle = SKY;
  b.fillRect(0, 0, W, H);
  const far = 400;
  const skyPoint = (az: number, el: number) => P(cam.eye.x + Math.cos(az) * Math.cos(el) * far, cam.eye.y + Math.sin(az) * Math.cos(el) * far, cam.eye.z + Math.sin(el) * far);
  const star = (az: number, el: number, bright: number, tint?: string) => {
    const p = project(cam, skyPoint(az, el));
    if (!p || p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return;
    const a = Math.min(1, bright);
    b.fillStyle = tint ?? `rgba(240, 244, 255, ${a})`;
    b.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
    if (bright > 0.95) {
      b.fillStyle = `rgba(200, 215, 255, 0.35)`;
      b.fillRect(Math.floor(p.x) - 1, Math.floor(p.y), 3, 1);
      b.fillRect(Math.floor(p.x), Math.floor(p.y) - 1, 1, 3);
    }
  };
  for (let i = 0; i < 1400; i++) {
    const r = rnd();
    star(rnd() * Math.PI * 2, Math.asin(rnd()) * 0.98, 0.25 + r * r * 0.9, rnd() < 0.05 ? (rnd() < 0.5 ? '#ffd9b0' : '#b8d0ff') : undefined);
  }
  // The Milky Way: a faint, dense band tilted across the sky.
  for (let i = 0; i < 2600; i++) {
    const t = rnd() * Math.PI * 2;
    const spread = (rnd() - 0.5) * (rnd() * 0.32);
    const az = t;
    const el = 0.35 + Math.sin(t * 1 + 0.6) * 0.5 + spread;
    if (el < 0.02) continue;
    const p = project(cam, skyPoint(az, el));
    if (!p || p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) continue;
    b.fillStyle = rnd() < 0.15 ? 'rgba(220, 225, 255, 0.5)' : 'rgba(170, 180, 230, 0.13)';
    b.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
  }

  // --- The Earth, over the far end of Team A's view; the sun, behind Team A (seen from Team B's side).
  // Placed by direction from the eye, just above the horizon (which sits about 16° below level).
  const earthAt = skyPoint(0.2, -0.2);
  const ep = project(cam, earthAt);
  if (ep) {
    const r = Math.max(4, Math.round(15 * ep.scale));
    const e = earthImage();
    // A soft blue glow, then the disc.
    const g = b.createRadialGradient(ep.x, ep.y, r * 0.8, ep.x, ep.y, r * 1.7);
    g.addColorStop(0, 'rgba(110, 170, 255, 0.28)');
    g.addColorStop(1, 'rgba(110, 170, 255, 0)');
    b.fillStyle = g;
    b.fillRect(ep.x - r * 2, ep.y - r * 2, r * 4, r * 4);
    b.drawImage(e, Math.round(ep.x - r), Math.round(ep.y - r), r * 2, r * 2);
  }
  const sunAt = skyPoint(sunAz, -0.21);
  const sp = project(cam, sunAt);
  if (sp) {
    const r = Math.max(3, Math.round(7 * sp.scale));
    const g = b.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, r * 9);
    g.addColorStop(0, 'rgba(255, 252, 235, 0.9)');
    g.addColorStop(0.15, 'rgba(255, 240, 200, 0.35)');
    g.addColorStop(1, 'rgba(255, 240, 200, 0)');
    b.fillStyle = g;
    b.fillRect(sp.x - r * 9, sp.y - r * 9, r * 18, r * 18);
    b.fillStyle = '#fffdf2';
    b.beginPath();
    b.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    b.fill();
    // Hard little rays (no air to soften them).
    b.fillStyle = 'rgba(255, 250, 225, 0.5)';
    b.fillRect(Math.round(sp.x - r * 5), Math.round(sp.y), r * 10, 1);
    b.fillRect(Math.round(sp.x), Math.round(sp.y - r * 5), 1, r * 10);
  }

  // --- Mountains peeking over the curved horizon (drawn before the ground, which hides their feet).
  const range = (dist: number, hMin: number, hMax: number, lit: string, dark: string, n: number) => {
    const ridge: number[] = [];
    for (let i = 0; i < n; i++) ridge.push(hMin + Math.pow(rnd(), 1.6) * (hMax - hMin));
    for (let i = 0; i < n; i++) ridge[i] = (ridge[i] + ridge[(i + 1) % n] + ridge[(i + n - 1) % n]) / 3 + (rnd() - 0.4) * hMax * 0.4;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const d0 = dist * (0.94 + rnd() * 0.12);
      const d1 = dist * (0.94 + rnd() * 0.12);
      const x0 = C.x + Math.cos(a0) * d0;
      const y0 = C.y + Math.sin(a0) * d0;
      const x1 = C.x + Math.cos(a1) * d1;
      const y1 = C.y + Math.sin(a1) * d1;
      const top0 = g(x0, y0, Math.max(0.5, ridge[i]));
      const top1 = g(x1, y1, Math.max(0.5, ridge[(i + 1) % n]));
      const am = (a0 + a1) / 2;
      const facing = Math.cos(am - sunAz);
      poly(b, cam, [g(x0, y0, -2), g(x1, y1, -2), top1, top0], facing < -0.2 ? lit : dark);
      if (facing < -0.4) line(b, cam, top0, top1, '#b9b8bb', 1);
    }
  };
  range(30, 4, 11, '#7c7b80', '#4c4b50', 60);
  range(25, 2.5, 7, '#8f8e92', '#5c5b60', 56);

  // --- The ground: rings round the table, far to near, each following the curve.
  const RINGS = [0, 2.5, 4, 6, 8, 10, 12.5, 15, 17.5, 20, 23];
  const SECT = 40;
  // One solid disc of ground under the rings first, so the hairline seams between them never show the sky.
  const edge: Vec3[] = [];
  for (let i = 0; i < SECT; i++) {
    const a = (i / SECT) * Math.PI * 2;
    edge.push(g(C.x + Math.cos(a) * RINGS[RINGS.length - 1], C.y + Math.sin(a) * RINGS[RINGS.length - 1]));
  }
  poly(b, cam, edge, GROUND);
  for (let k = RINGS.length - 1; k > 0; k--) {
    const r0 = RINGS[k - 1];
    const r1 = RINGS[k];
    for (let i = 0; i < SECT; i++) {
      const a0 = (i / SECT) * Math.PI * 2;
      const a1 = ((i + 1) / SECT) * Math.PI * 2;
      const pt = (r: number, a: number) => g(C.x + Math.cos(a) * r, C.y + Math.sin(a) * r);
      // A little variation in tone from patch to patch.
      const tone = (Math.sin(i * 1.7 + k * 2.3) + Math.sin(i * 0.6 - k)) * 0.5;
      const col = tone > 0.55 ? '#7d7c80' : tone < -0.55 ? '#777679' : GROUND;
      poly(b, cam, [pt(r0, a0), pt(r1, a0), pt(r1, a1), pt(r0, a1)], col);
    }
  }
  // Darker "seas" and lighter highlands in soft patches.
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 6 + rnd() * 14;
    const x = C.x + Math.cos(a) * d;
    const y = C.y + Math.sin(a) * d;
    if (Math.abs(x - C.x) < 4 && Math.abs(y - C.y) < 3) continue;
    disc(b, cam, g(x, y, 0.002), 1.5 + rnd() * 3.5, rnd() < 0.6 ? GROUND_DARK : GROUND_LIGHT, 18);
  }

  // --- Craters, near and far (none under the table).
  const clear = (x: number, y: number, r: number) => Math.abs(x - C.x) < L / 2 + 2.2 + r && Math.abs(y - C.y) < TW / 2 + 1.6 + r;
  const craters: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 3 + Math.pow(rnd(), 0.8) * 19;
    const r = 0.2 + Math.pow(rnd(), 2.2) * (d < 10 ? 1.6 : 4);
    const x = C.x + Math.cos(a) * d;
    const y = C.y + Math.sin(a) * d;
    if (clear(x, y, r)) continue;
    craters.push({ x, y, r });
  }
  // Far ones first so near rims overlap them.
  const camDist = (x: number, y: number) => Math.hypot(x - cam.eye.x, y - cam.eye.y);
  craters.sort((a, c) => camDist(c.x, c.y) - camDist(a.x, a.y));
  for (const k of craters) {
    const n = k.r > 2 ? 26 : 16;
    const at = (dx: number, dy: number, up: number) => g(k.x + dx, k.y + dy, up);
    disc(b, cam, at(0, 0, 0.004), k.r * 1.22, '#8f8e93', n); // raised rim, lit
    disc(b, cam, at(sunDir.x * k.r * 0.12, sunDir.y * k.r * 0.12, 0.005), k.r * 1.05, '#9c9ba0', n);
    disc(b, cam, at(0, 0, 0.006), k.r, '#4f4e53', n); // the bowl, in shadow
    disc(b, cam, at(-sunDir.x * k.r * 0.28, -sunDir.y * k.r * 0.28, 0.007), k.r * 0.78, '#77767b', n); // the far wall, lit
    disc(b, cam, at(-sunDir.x * k.r * 0.12, -sunDir.y * k.r * 0.12, 0.008), k.r * 0.5, '#66656a', n); // the floor
  }

  // --- Fine grit near the table: specks of light and dark.
  for (let i = 0; i < 2200; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 22;
    const p = project(cam, g(C.x + Math.cos(a) * d, C.y + Math.sin(a) * d));
    if (!p || p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) continue;
    b.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.12)';
    b.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
  }

  // --- Rover tracks: two parallel ruts curving in from the side to the rover.
  const track = (off: number) => {
    let prev: Vec3 | null = null;
    for (let t = 0; t <= 1.0001; t += 0.04) {
      const x = -6 + Math.sin(t * 2.2) * 9 - t * 18;
      const y = TW + 4.5 + t * 26 + off;
      const p = g(x, y, 0.01);
      if (prev) line(b, cam, prev, p, 'rgba(40,40,45,0.55)', 2);
      prev = p;
    }
  };
  track(0);
  track(1.1);
  // Footprints: from the lander to the table and round it.
  const steps = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 0.35);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const side = i % 2 ? 0.09 : -0.09;
      const dx = (x1 - x0) / Math.hypot(x1 - x0, y1 - y0);
      const dy = (y1 - y0) / Math.hypot(x1 - x0, y1 - y0);
      const x = x0 + (x1 - x0) * t - dy * side;
      const y = y0 + (y1 - y0) * t + dx * side;
      poly(b, cam, [g(x - 0.06, y - 0.04, 0.01), g(x + 0.06, y - 0.04, 0.01), g(x + 0.06, y + 0.04, 0.01), g(x - 0.06, y + 0.04, 0.01)], 'rgba(30,30,36,0.45)');
    }
  };
  steps(L + 6.5, -4.2, L + 1.2, -0.9);
  steps(-1.4, -1.4, L + 1.2, -1.2);
  steps(-1.3, TW + 1.4, L + 1.3, TW + 1.3);
  steps(-5.5, TW + 3.2, -1.4, TW + 1.4);

  // --- Floodlight pool round the table, and the table's shadow.
  const pc = project(cam, P(C.x, C.y, floorZ));
  if (pc) {
    const r = pc.scale * 6;
    const g = b.createRadialGradient(pc.x, pc.y, 1, pc.x, pc.y, r);
    g.addColorStop(0, 'rgba(255, 246, 220, 0.22)');
    g.addColorStop(0.6, 'rgba(255, 246, 220, 0.08)');
    g.addColorStop(1, 'rgba(255, 246, 220, 0)');
    b.fillStyle = g;
    b.fillRect(pc.x - r, pc.y - r * 0.6, r * 2, r * 1.2);
  }
  poly(b, cam, [P(-0.08, -0.1, floorZ + 0.005), P(L + 0.08, -0.1, floorZ + 0.005), P(L + 0.08, TW + 0.1, floorZ + 0.005), P(-0.08, TW + 0.1, floorZ + 0.005)], 'rgba(10,10,14,0.55)');

  // --- Things standing on the ground, far to near.
  const things: { d: number; draw: () => void }[] = [];
  const depth = (x: number, y: number) => (x - cam.eye.x) * cam.f.x + (y - cam.eye.y) * cam.f.y;
  // Boulders.
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 3.5 + Math.pow(rnd(), 0.8) * 40;
    const s = 0.08 + Math.pow(rnd(), 2) * (d < 10 ? 0.35 : 1.4);
    const x = C.x + Math.cos(a) * d;
    const y = C.y + Math.sin(a) * d;
    if (clear(x, y, s)) continue;
    const h = s * (0.5 + rnd() * 0.6);
    things.push({ d: depth(x, y), draw: () => rock(b, cam, x, y, g(x, y).z, s, h) });
  }
  const at = (x: number, y: number, draw: (z: number) => void) => things.push({ d: depth(x, y), draw: () => draw(g(x, y).z) });
  at(L + 9.5, -7, (z) => lander(b, cam, L + 9.5, -7, z));
  at(L + 4.6, TW + 3.6, (z) => flag(b, theme, cam, L + 4.6, TW + 3.6, z));
  at(-6.2, TW + 4, (z) => rover(b, cam, -6.2, TW + 4, z));
  at(-10, -7, (z) => dome(b, cam, -10, -7, z));
  for (const [mx, my] of [
    [L / 2 - 0.4, -3.1],
    [L / 2 + 0.4, TW + 3.1],
  ])
    at(mx, my, (z) => mast(b, cam, mx, my, z));
  at(L + 1.6, -1.7, (z) => cooler(b, cam, L + 1.6, -1.7, z));
  at(-1.2, TW + 2.1, (z) => tanks(b, cam, -1.2, TW + 2.1, z));
  things.sort((a, c) => c.d - a.d).forEach((t) => t.draw());
}

/** A lumpy boulder: a box with a lit top, and a smaller one on it. */
function rock(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number, s: number, h: number): void {
  box(b, cam, x - s / 2, y - s / 2, z, x + s / 2, y + s / 2, z + h, ROCK.top, ROCK.side, ROCK.front);
  box(b, cam, x - s / 3, y - s / 4, z + h, x + s / 4, y + s / 3, z + h * 1.35, ROCK.top, ROCK.side, ROCK.front);
  disc(b, cam, { x: x + s * 0.55, y, z: z + 0.003 }, s * 0.6, 'rgba(15,15,20,0.4)', 10);
}

/** A lunar lander: a gold-foil descent stage on four splayed legs, the silver crew cabin on top. */
function lander(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  const legs: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sy] of legs) {
    const top = { x: x + sx * 1.0, y: y + sy * 1.0, z: z + 1.3 };
    const foot = { x: x + sx * 1.9, y: y + sy * 1.9, z: z + 0.05 };
    line(b, cam, top, foot, '#9b9ca4', 3);
    line(b, cam, { ...top, z: z + 0.7 }, foot, '#7c7d85', 2);
    disc(b, cam, foot, 0.28, '#b4b5bd', 12);
  }
  box(b, cam, x - 1.1, y - 1.1, z + 0.75, x + 1.1, y + 1.1, z + 1.75, '#e8c25a', '#c99a2e', '#a87f22');
  // Foil wrinkles.
  for (let i = 0; i < 6; i++) line(b, cam, { x: x - 1.11, y: y - 1 + i * 0.4, z: z + 0.8 }, { x: x - 1.11, y: y - 0.9 + i * 0.4, z: z + 1.7 }, 'rgba(255,240,170,0.5)', 1);
  box(b, cam, x - 0.8, y - 0.9, z + 1.75, x + 0.8, y + 0.9, z + 3.0, '#e2e4ea', '#b9bcc6', '#9da0ab');
  // Windows and a hatch.
  box(b, cam, x - 0.82, y - 0.55, z + 2.3, x - 0.79, y - 0.15, z + 2.65, '#1a2a44', '#1a2a44', '#1a2a44');
  box(b, cam, x - 0.82, y + 0.15, z + 2.3, x - 0.79, y + 0.55, z + 2.65, '#1a2a44', '#1a2a44', '#1a2a44');
  box(b, cam, x - 0.84, y - 0.25, z + 1.8, x - 0.8, y + 0.25, z + 2.2, '#7d808b', '#7d808b', '#7d808b');
  // Antenna dish on a mast.
  line(b, cam, { x, y: y + 0.5, z: z + 3.0 }, { x, y: y + 0.5, z: z + 3.6 }, '#c9cbd3', 1);
  disc(b, cam, { x, y: y + 0.5, z: z + 3.6 }, 0.32, '#dfe1e7', 12);
  // A ladder down one leg.
  for (let k = 0; k < 5; k++) line(b, cam, { x: x - 1.5, y: y - 0.2, z: z + 0.2 + k * 0.25 }, { x: x - 1.5, y: y + 0.2, z: z + 0.2 + k * 0.25 }, '#b0b2ba', 1);
}

/** The base's flag on a pole with a top bar (no wind to fly it): the house letters on navy. */
function flag(b: CanvasRenderingContext2D, theme: Theme, cam: Camera, x: number, y: number, z: number): void {
  line(b, cam, { x, y, z }, { x, y, z: z + 2.4 }, '#d9dbe2', 2);
  line(b, cam, { x, y, z: z + 2.38 }, { x, y: y - 1.2, z: z + 2.38 }, '#d9dbe2', 1);
  const tl = { x, y: y - 1.2, z: z + 2.36 };
  const tr = { x, y, z: z + 2.36 };
  const bl = { x, y: y - 1.2, z: z + 1.6 };
  poly(b, cam, [tl, tr, { x, y, z: z + 1.6 }, bl], '#1d2c5e');
  poly(b, cam, [{ x, y: y - 1.2, z: z + 1.66 }, { x, y, z: z + 1.66 }, { x, y, z: z + 1.6 }, bl], '#ffd166');
  wallImage(b, cam, textBitmap(theme.houseLetters, 'bold 40px serif', '#ffd166', 'rgba(0,0,0,0.4)'), { x: x - 0.01, y: y - 0.95, z: z + 2.28 }, { x: x - 0.01, y: y - 0.25, z: z + 2.28 }, { x: x - 0.01, y: y - 0.95, z: z + 1.74 });
  disc(b, cam, { x: x + 0.4, y: y - 0.5, z: z + 0.003 }, 0.5, 'rgba(15,15,20,0.35)', 10);
}

/** A circle standing upright (a wheel), as a polygon in the x–z plane. */
function wheel(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number, r: number, fill: string): void {
  const pts: Vec3[] = [];
  for (let i = 0; i < 14; i++) pts.push({ x: x + Math.cos((i / 14) * Math.PI * 2) * r, y, z: z + r + Math.sin((i / 14) * Math.PI * 2) * r });
  poly(b, cam, pts, fill);
}

/** The moon buggy: a low frame, four wire wheels, two seats, a dish. */
function rover(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  for (const [dx, dy] of [
    [-0.9, -0.75],
    [0.9, -0.75],
    [-0.9, 0.75],
    [0.9, 0.75],
  ]) {
    wheel(b, cam, x + dx, y + dy, z, 0.35, '#3b3c42');
    wheel(b, cam, x + dx, y + dy + (dy > 0 ? 0.01 : -0.01), z + 0.1, 0.25, '#7d7f88');
  }
  box(b, cam, x - 1.2, y - 0.7, z + 0.45, x + 1.2, y + 0.7, z + 0.6, '#b7bac3', '#8e919b', '#73767f');
  box(b, cam, x - 0.5, y - 0.55, z + 0.6, x - 0.1, y - 0.05, z + 1.0, '#4f5c74', '#3e4a60', '#36414f');
  box(b, cam, x - 0.5, y + 0.05, z + 0.6, x - 0.1, y + 0.55, z + 1.0, '#4f5c74', '#3e4a60', '#36414f');
  box(b, cam, x + 0.6, y - 0.4, z + 0.6, x + 1.1, y + 0.4, z + 0.85, '#d4af55', '#b38f3a', '#94762f');
  line(b, cam, { x: x + 0.9, y, z: z + 0.85 }, { x: x + 0.9, y, z: z + 1.7 }, '#c9cbd3', 1);
  disc(b, cam, { x: x + 0.9, y, z: z + 1.7 }, 0.3, '#e1e3e9', 12);
  disc(b, cam, { x: x + 0.5, y: y + 0.4, z: z + 0.003 }, 1.3, 'rgba(15,15,20,0.3)', 14);
}

/** The habitat: a white dome in stacked rings, with a glowing round window and an airlock. */
function dome(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  const R = 3.4;
  const shades = { light: '#eceef3', mid: '#c8cbd4', dark: '#9fa3ae' };
  const rings = 8;
  for (let i = 0; i < rings; i++) {
    const a0 = (i / rings) * (Math.PI / 2);
    const a1 = ((i + 1) / rings) * (Math.PI / 2);
    cylinder(b, cam, { x, y, z: 0 }, R * Math.cos((a0 + a1) / 2), z + R * Math.sin(a0), z + R * Math.sin(a1), shades, false);
  }
  disc(b, cam, { x, y, z: z + R - 0.02 }, 0.5, '#d9dce4', 10);
  // Airlock tube toward the table, with a lit window.
  box(b, cam, x + R - 0.6, y - 0.7, z, x + R + 1.4, y + 0.7, z + 1.8, '#dcdfe6', '#b5b9c3', '#9a9ea9');
  box(b, cam, x + R + 1.39, y - 0.35, z + 0.9, x + R + 1.42, y + 0.35, z + 1.4, '#ffe9a8', '#ffe9a8', '#ffe9a8');
  box(b, cam, x + R + 1.39, y - 0.45, z, x + R + 1.43, y + 0.45, z + 0.8, '#7d808b', '#7d808b', '#7d808b');
}

/** A floodlight mast: a lattice pole, a lamp bar that glows, and a battery box. */
function mast(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  box(b, cam, x - 0.35, y - 0.25, z, x + 0.35, y + 0.25, z + 0.4, '#ffd166', '#c79a33', '#a17c27');
  line(b, cam, { x, y, z: z + 0.4 }, { x, y, z: z + 3.3 }, '#a7a9b2', 3);
  for (let k = 0; k < 7; k++) line(b, cam, { x: x - 0.06, y, z: z + 0.5 + k * 0.4 }, { x: x + 0.06, y, z: z + 0.7 + k * 0.4 }, '#80828b', 1);
  box(b, cam, x - 0.5, y - 0.12, z + 3.3, x + 0.5, y + 0.12, z + 3.55, '#d8dae1', '#8e9099', '#6f717a');
  const p = project(cam, { x, y, z: z + 3.42 });
  if (p) {
    const r = p.scale * 0.9;
    const g = b.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
    g.addColorStop(0.3, 'rgba(255, 245, 210, 0.35)');
    g.addColorStop(1, 'rgba(255, 245, 210, 0)');
    b.fillStyle = g;
    b.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }
}

/** A red cooler with a white lid (some things you bring to the moon). */
function cooler(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  box(b, cam, x - 0.32, y - 0.2, z, x + 0.32, y + 0.2, z + 0.32, '#e8e8ec', '#c8352f', '#a32a25');
  box(b, cam, x - 0.34, y - 0.22, z + 0.32, x + 0.34, y + 0.22, z + 0.38, '#f4f4f6', '#d9d9de', '#c4c4ca');
}

/** Two oxygen tanks strapped to a little cart. */
function tanks(b: CanvasRenderingContext2D, cam: Camera, x: number, y: number, z: number): void {
  box(b, cam, x - 0.4, y - 0.25, z, x + 0.4, y + 0.25, z + 0.12, '#9a9ca5', '#73757e', '#5d5f68');
  const col = { light: '#eef0f4', mid: '#c4c8d2', dark: '#9296a2' };
  cylinder(b, cam, { x: x - 0.18, y, z: 0 }, 0.13, z + 0.12, z + 0.95, col, true);
  cylinder(b, cam, { x: x + 0.18, y, z: 0 }, 0.13, z + 0.12, z + 0.95, col, true);
  disc(b, cam, { x: x - 0.18, y, z: z + 0.96 }, 0.06, '#2f8f5a', 8);
  disc(b, cam, { x: x + 0.18, y, z: z + 0.96 }, 0.06, '#2f8f5a', 8);
}

let earth: HTMLCanvasElement | null = null;
/** The Earth as pixel art: oceans, continents, ice caps, clouds and a night side. */
function earthImage(): HTMLCanvasElement {
  if (earth) return earth;
  const N = 48;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const o = c.getContext('2d')!;
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // A coarse value-noise grid for land and clouds.
  const grid = (n: number) => Array.from({ length: n * n }, () => rnd());
  const land = grid(9);
  const cloud = grid(12);
  const sample = (g: number[], n: number, u: number, v: number) => {
    const x = u * (n - 1);
    const y = v * (n - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const at = (i: number, j: number) => g[Math.min(n - 1, j) * n + Math.min(n - 1, i)];
    return at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
  };
  const R = N / 2 - 1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5 - N / 2) / R;
      const dy = (y + 0.5 - N / 2) / R;
      const d = Math.hypot(dx, dy);
      if (d > 1) continue;
      const zz = Math.sqrt(1 - d * d);
      const u = 0.5 + dx * 0.5 * (0.6 + zz * 0.4);
      const v = 0.5 + dy * 0.5;
      let col: string;
      const lat = Math.abs(dy);
      const l = sample(land, 9, u, v);
      if (lat > 0.82) col = '#eef3f8';
      else if (l > 0.58) col = l > 0.72 ? '#b59a62' : '#4f9a52';
      else col = l > 0.5 ? '#2f78c0' : '#1f5ea8';
      if (sample(cloud, 12, (u + 0.13) % 1, v) > 0.64) col = '#f4f7fb';
      // Lit from the left: a night side on the right, with a soft edge.
      const light = -dx * 0.8 + zz * 0.6 + 0.15;
      o.fillStyle = col;
      o.fillRect(x, y, 1, 1);
      if (light < 0.25) {
        o.fillStyle = `rgba(2, 4, 14, ${Math.min(0.9, (0.25 - light) * 3)})`;
        o.fillRect(x, y, 1, 1);
      }
      // A thin blue atmosphere at the rim.
      if (d > 0.93) {
        o.fillStyle = 'rgba(140, 195, 255, 0.55)';
        o.fillRect(x, y, 1, 1);
      }
    }
  earth = c;
  return c;
}
