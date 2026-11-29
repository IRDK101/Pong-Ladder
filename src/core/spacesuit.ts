// Spacesuits for moon mode. Any character's 32×48 sprite becomes the same
// chunky white suit: a round helmet whose visor shows the character's own face
// behind tinted glass, a chest control box, team-colored stripes on the
// shoulders and knees, gray gloves and moon boots. From behind: the back of the
// helmet and a life-support pack. Whatever the character holds in their hand
// (the paddle) stays.

import type { Sprite } from './character';

const W = 32;
const H = 48;

const INK = '#23232b';
const SUIT = '#eeeef2';
const SUIT_MID = '#d2d3da';
const SUIT_DARK = '#a9abb6';
const GRAY = '#8b8d99';
const GRAY_DARK = '#5e606b';
const GLASS = '#1c2f4f';
const GLASS_LIGHT = '#3c6aa0';

function mix(hex: string, with_: string, k: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(p(hex, i) * (1 - k) + p(with_, i) * k));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Light from the upper left: the suit's color at column x within a part spanning [x0, x1]. */
function shade(x: number, x0: number, x1: number): string {
  const t = (x - x0) / Math.max(1, x1 - x0);
  return t > 0.78 ? SUIT_DARK : t > 0.5 ? SUIT_MID : SUIT;
}

const cache = new WeakMap<Sprite, Map<string, Sprite>>();

/** The character in a spacesuit, facing the camera or (`back`) seen from behind. */
export function suitSprite(base: Sprite, back: boolean, team: string): Sprite {
  let byKey = cache.get(base);
  if (!byKey) cache.set(base, (byKey = new Map()));
  const key = `${back ? 'b' : 'f'}${team}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const px: string[] = new Array(W * H).fill('');
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = c;
  };
  const src = (x: number, y: number) => (base.w === W && base.h === H ? base.pixels[y * W + x] : '');
  const stripe = mix(team, '#ffffff', 0.1);

  // Boots.
  for (let y = 43; y <= 46; y++) for (let x = 9; x <= 22; x++) set(x, y, y === 46 ? GRAY_DARK : x < 12 || (x > 15 && x < 19) ? GRAY : mix(GRAY, '#000000', 0.15));
  for (let x = 9; x <= 22; x++) set(x, 43, GRAY_DARK);
  for (let y = 43; y <= 46; y++) {
    set(15, y, '');
    set(16, y, '');
  }
  // Legs, with a knee band in the team color.
  for (let y = 33; y <= 42; y++)
    for (let x = 10; x <= 21; x++) {
      if (x === 15 || x === 16) continue;
      const leg0 = x < 15 ? 10 : 17;
      set(x, y, y === 37 || y === 38 ? (y === 37 ? stripe : mix(stripe, '#000000', 0.2)) : shade(x, leg0, leg0 + 4));
    }
  // Belt with a buckle.
  for (let x = 9; x <= 22; x++) set(x, 32, x === 15 || x === 16 ? '#c9b26a' : GRAY);
  // Torso.
  for (let y = 20; y <= 31; y++) for (let x = 8; x <= 23; x++) set(x, y, shade(x, 8, 23));
  // Arms (puffy) and gloves.
  for (let y = 21; y <= 30; y++) {
    for (let x = 5; x <= 7; x++) set(x, y, x === 5 ? SUIT_MID : SUIT);
    for (let x = 24; x <= 26; x++) set(x, y, x === 26 ? SUIT_DARK : SUIT_MID);
  }
  for (let y = 21; y <= 22; y++) {
    for (let x = 6; x <= 8; x++) set(x, y, stripe);
    for (let x = 23; x <= 25; x++) set(x, y, mix(stripe, '#000000', 0.15));
  }
  for (let y = 25; y <= 26; y++) {
    set(5, y, SUIT_DARK);
    set(26, y, GRAY);
  }
  for (let y = 31; y <= 33; y++) {
    for (let x = 5; x <= 7; x++) set(x, y, GRAY);
    for (let x = 24; x <= 26; x++) set(x, y, GRAY_DARK);
  }
  if (!back) {
    // Chest control box: dials and lights.
    for (let y = 23; y <= 27; y++) for (let x = 12; x <= 19; x++) set(x, y, y === 23 || y === 27 || x === 12 || x === 19 ? GRAY_DARK : GRAY);
    set(13, 25, '#ff5a4f');
    set(15, 25, '#7fe08c');
    set(17, 25, '#ffd166');
    set(14, 24, '#cfd2dc');
    set(16, 26, '#cfd2dc');
    set(18, 24, '#4fd6c4');
    // A name-tag strip in the team color.
    for (let x = 9; x <= 11; x++) set(x, 24, stripe);
    // Hoses from the box to the shoulders.
    set(11, 22, GRAY);
    set(20, 22, GRAY);
  } else {
    // Life-support pack: a box with vents and two tanks peeking over the top.
    for (let y = 19; y <= 31; y++) for (let x = 9; x <= 22; x++) set(x, y, y === 19 || y === 31 || x === 9 || x === 22 ? SUIT_DARK : x > 18 ? SUIT_MID : '#dfe0e6');
    for (const y of [22, 24, 26]) for (let x = 12; x <= 19; x++) set(x, y, GRAY);
    for (let x = 12; x <= 19; x++) set(x, 29, stripe);
    for (const tx of [10, 20]) for (let y = 17; y <= 19; y++) {
      set(tx, y, GRAY);
      set(tx + 1, y, GRAY_DARK);
    }
  }
  // Neck ring.
  for (let x = 9; x <= 22; x++) {
    set(x, 19, GRAY);
    set(x, 20, x % 3 === 0 ? GRAY_DARK : '#b8bac4');
  }
  // Helmet: a round bubble, white shell.
  const cx = 15.5;
  const cy = 10.5;
  const R = 9.3;
  for (let y = 0; y < 20; y++)
    for (let x = 4; x < 28; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.02);
      if (d > R) continue;
      set(x, y, d > R - 1.2 ? (x > cx + 3 ? SUIT_DARK : SUIT_MID) : x > cx + 4 ? SUIT_MID : SUIT);
    }
  if (!back) {
    // The visor: the character's face behind tinted glass, with a reflection.
    const vx = 15.5;
    const vy = 11.5;
    for (let y = 5; y <= 18; y++)
      for (let x = 8; x <= 23; x++) {
        const e = Math.hypot((x - vx) / 6.4, (y - vy) / 5.6);
        if (e > 1) continue;
        if (e > 0.88) {
          set(x, y, '#c9b26a');
          continue;
        }
        const face = src(x, y);
        set(x, y, face ? mix(face, '#6f9fd8', 0.28) : e < 0.5 ? GLASS_LIGHT : GLASS);
      }
    // Reflection streaks across the upper left of the glass.
    for (const [x, y] of [
      [11, 8],
      [12, 7],
      [13, 7],
      [11, 9],
    ])
      set(x, y, '#f4f8ff');
    set(19, 15, '#9cc1ec');
  } else {
    // The back of the helmet: a vent and a little antenna.
    for (let x = 12; x <= 19; x++) set(x, 13, SUIT_DARK);
    for (let x = 13; x <= 18; x++) set(x, 15, SUIT_DARK);
  }
  // Antenna on the helmet's right.
  set(23, 2, GRAY_DARK);
  set(23, 1, GRAY_DARK);
  set(23, 0, '#ff5a4f');
  // Whatever's in the hand (the paddle) stays, from the character's own sprite.
  if (!back) for (let y = 17; y < 33; y++) for (let x = 27; x < W; x++) if (src(x, y)) set(x, y, src(x, y));
  // A dark outline round the whole figure.
  const out = px.slice();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (px[y * W + x]) continue;
      const n = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => {
        const X = x + dx;
        const Y = y + dy;
        return X >= 0 && Y >= 0 && X < W && Y < H && !!px[Y * W + X];
      });
      if (n) out[y * W + x] = INK;
    }
  const sp: Sprite = { w: W, h: H, pixels: out };
  byKey.set(key, sp);
  return sp;
}
