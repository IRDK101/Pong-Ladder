// The rally tension bar at the top of the match screen: no words, just a pixel
// flame riding a bar that fills as a rally goes on (hits and saves without a
// new serve), and the rally's hit count beside it. The flame grows, flickers
// and shakes harder as the bar fills; the count jumps each time it ticks up,
// and trembles on its own once a rally gets long. When the point ends the bar
// drains and the count fades out.

import { reducedMotion } from '../access';
import type { Game } from '../game/game';
import { drawPixelType } from './pixelFont';

const INK = '#0d0a08';

// A flame in two flicker frames: o outline, r red, y orange, w yellow, W white-hot.
const FLAME: string[][] = [
  [
    '....o......',
    '...oro.....',
    '...oro..o..',
    '..oryro.oro',
    '..oryyroryo',
    '.oryyyyyyro',
    '.oryywyyyro',
    'oryywwwyyro',
    'oryywWwwyro',
    'oryywWWwyro',
    'oryywWWwyro',
    '.oryywwyro.',
    '..orryyrro.',
    '...ooooo...',
  ],
  [
    '......o....',
    '.....oro...',
    '..o..oro...',
    '.oro.oyro..',
    '.oryoryyro.',
    'oryyyyyyro.',
    'oryyywyyro.',
    'oryywwwyyro',
    'oryywWwwyro',
    'oryywWWwyro',
    'oryywWWwyro',
    '.oryywwyro.',
    '..orryyrro.',
    '...ooooo...',
  ],
];
const FLAME_COLORS: Record<string, string> = { o: '#4a0f06', r: '#e2361a', y: '#ff8f1f', w: '#ffd43b', W: '#fff7cf' };
const DIM_COLORS: Record<string, string> = { o: '#241812', r: '#5a3a2a', y: '#6e4a30', w: '#7d5a38', W: '#8a6a44' };
const FLAME_W = 11;
const FLAME_H = 14;

const flameCache = new Map<string, HTMLCanvasElement>();
function flame(frame: number, lit: boolean): HTMLCanvasElement {
  const key = `${frame}:${lit}`;
  let c = flameCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = FLAME_W;
  c.height = FLAME_H;
  const x = c.getContext('2d')!;
  const pal = lit ? FLAME_COLORS : DIM_COLORS;
  FLAME[frame].forEach((row, y) => {
    for (let i = 0; i < row.length; i++) {
      const col = pal[row[i]];
      if (!col) continue;
      x.fillStyle = col;
      x.fillRect(i, y, 1, 1);
    }
  });
  flameCache.set(key, c);
  return c;
}

/** What the bar shows, eased, per match. */
interface Shown {
  level: number;
  hits: number;
  /** The last rally's count, kept on screen while it fades out. */
  lastHits: number;
  bumpAt: number;
  endedAt: number;
  at: number;
}
const shownFor = new WeakMap<Game, Shown>();

/** A little shake: smooth noise from the clock, `amp` pixels at most. */
function shake(now: number, amp: number, seed: number): { x: number; y: number } {
  if (amp <= 0 || reducedMotion()) return { x: 0, y: 0 };
  const t = now / 1000;
  return {
    x: Math.round((Math.sin(t * 47 + seed) * 0.6 + Math.sin(t * 83 + seed * 2.1) * 0.4) * amp),
    y: Math.round((Math.sin(t * 59 + seed * 1.7) * 0.6 + Math.sin(t * 97 + seed * 0.3) * 0.4) * amp),
  };
}

/**
 * Draw the bar centered at `cx`, its top at `y`, `w` wide (the count's badge sits at its left end).
 * Returns the bottom of what was drawn.
 */
export function drawTensionBar(ctx: CanvasRenderingContext2D, game: Game, cx: number, y: number, w: number): number {
  const now = performance.now();
  let s = shownFor.get(game);
  if (!s) shownFor.set(game, (s = { level: 0, hits: 0, lastHits: 0, bumpAt: -1e9, endedAt: -1e9, at: now }));
  const dt = Math.min(0.1, Math.max(0, (now - s.at) / 1000));
  s.at = now;
  const hits = game.rallyHits;
  const target = game.tension;
  if (hits > s.hits) s.bumpAt = now;
  if (hits === 0 && s.hits > 0) {
    s.lastHits = s.hits;
    s.endedAt = now;
  }
  s.hits = hits;
  // The bar fills slowly and drains a little faster once the point is over.
  const rate = target > s.level ? 1.4 : 2.2;
  s.level += (target - s.level) * Math.min(1, dt * rate * 3);
  if (Math.abs(target - s.level) < 0.002) s.level = target;
  const t = s.level;

  // --- The count's badge on the left.
  const badge = 46;
  const barX = Math.round(cx - w / 2 + badge + 10);
  const barW = Math.round(w - badge - 10);
  const barH = 16;
  // Room above the bar for the flame at its biggest.
  const barY = Math.round(y + 28);
  const by0 = Math.round(barY + barH / 2 - (badge - 4) / 2);
  const showCount = hits > 0 ? hits : now - s.endedAt < 1400 ? s.lastHits : 0;
  const fade = hits > 0 ? 1 : Math.max(0, 1 - (now - s.endedAt) / 1400);
  {
    const bx = Math.round(cx - w / 2);
    const by = Math.round(barY + barH / 2 - (badge - 4) / 2);
    const bump = Math.max(0, 1 - (now - s.bumpAt) / 260);
    // The jump on each new hit, bigger as the rally grows; then a tremble that builds with the count.
    const amp = bump * (1.5 + Math.min(4, showCount / 4)) + (showCount >= 6 ? Math.min(2.5, (showCount - 5) / 5) : 0) + t * 1.5;
    const j = shake(now, amp, 1);
    ctx.save();
    ctx.globalAlpha *= showCount ? 0.35 + 0.65 * fade : 0.35;
    ctx.fillStyle = INK;
    ctx.fillRect(bx + 2, by, badge - 4, badge - 4);
    ctx.fillRect(bx, by + 2, badge, badge - 8);
    const heat = Math.min(1, t * 1.2);
    ctx.fillStyle = `rgb(${Math.round(40 + 120 * heat)}, ${Math.round(28 + 20 * heat)}, ${Math.round(20 + 6 * heat)})`;
    ctx.fillRect(bx + 2, by + 2, badge - 4, badge - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(bx + 3, by + 2, badge - 6, 2);
    const scale = 3 + (bump > 0.5 ? 1 : 0);
    const ink = t > 0.66 ? { top: '#fff7cf', bottom: '#ff8f1f', outline: INK, shadow: 'rgba(0,0,0,0.6)' } : t > 0.2 ? { top: '#ffe9a0', bottom: '#ffc23d', outline: INK, shadow: 'rgba(0,0,0,0.6)' } : { top: '#fff4dc', bottom: '#d9c9a8', outline: INK, shadow: 'rgba(0,0,0,0.6)' };
    if (showCount) drawPixelType(ctx, String(showCount), bx + badge / 2 + j.x, by + (badge - 6) / 2 + j.y, showCount >= 100 ? 2 : scale, ink, 'center');
    ctx.restore();
  }

  // --- The bar: ink outline with notched ends, dark inside, then the fill.
  const fj = shake(now, t * t * 2.2, 7);
  ctx.save();
  ctx.translate(fj.x, fj.y * 0.5);
  ctx.fillStyle = INK;
  ctx.fillRect(barX, barY - 2, barW, barH + 4);
  ctx.fillRect(barX - 2, barY, barW + 4, barH);
  ctx.fillStyle = '#1d1510';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(barX, barY + barH - 4, barW, 4);
  const fill = Math.round(barW * t);
  if (fill > 0) {
    // Bands from a deep red base to a bright top; hotter (whiter) as it fills.
    const bands = t > 0.75 ? ['#fff3c4', '#ffd43b', '#ff8f1f', '#e2361a', '#a3200e'] : t > 0.4 ? ['#ffe08a', '#ffb02e', '#ff7a1a', '#d23a17', '#8f1d0c'] : ['#ffc46b', '#ff9a2a', '#e9661b', '#b8341a', '#7a1c0c'];
    const bh = barH / bands.length;
    bands.forEach((col, k) => {
      ctx.fillStyle = col;
      ctx.fillRect(barX, Math.round(barY + k * bh), fill, Math.ceil(bh));
    });
    // Embers drifting along the fill.
    ctx.fillStyle = 'rgba(255, 247, 207, 0.85)';
    for (let k = 0; k < 6; k++) {
      const ex = barX + ((now / (9 - k) + k * 53) % Math.max(1, fill));
      const ey = barY + 3 + ((k * 5 + Math.floor(now / 90)) % (barH - 6));
      ctx.fillRect(Math.round(ex), Math.round(ey), 2, 2);
    }
  }
  // Notches every tenth.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let k = 1; k < 10; k++) ctx.fillRect(Math.round(barX + (barW * k) / 10), barY, 1, barH);
  ctx.restore();

  // --- The flame riding the end of the fill: bigger, faster flicker and harder shake as it rises.
  const u = Math.max(2, Math.round(2 + t * 2.4));
  const frame = Math.floor(now / (220 - 150 * t)) % 2;
  const img = flame(frame, t > 0 || hits > 0);
  const amp = t > 0 ? 0.6 + t * 3.5 : 0;
  const j = shake(now, amp, 3);
  const fx = Math.round(barX + Math.max(0, Math.min(barW, fill)) - (FLAME_W * u) / 2 + j.x);
  const fy = Math.max(Math.round(y), Math.round(barY + barH / 2 - FLAME_H * u * 0.72 - t * 4 + j.y));
  if (t > 0.05) {
    // A glow behind it in chunky pixels: nested blocky discs, each a little more see-through.
    const gx = fx + (FLAME_W * u) / 2;
    const gy = fy + FLAME_H * u * 0.6;
    for (const [rad, a] of [[FLAME_H * u * 0.95, 0.12], [FLAME_H * u * 0.7, 0.18], [FLAME_H * u * 0.45, 0.24]] as const) {
      ctx.fillStyle = `rgba(255, 138, 58, ${(a * (0.6 + t)).toFixed(3)})`;
      for (let yy = -rad; yy < rad; yy += u) {
        const half = Math.floor(Math.sqrt(Math.max(0, rad * rad - (yy + u / 2) ** 2)) / u) * u;
        if (half > 0) ctx.fillRect(Math.round(gx - half), Math.round(gy + yy), half * 2, u);
      }
    }
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, fx, fy, FLAME_W * u, FLAME_H * u);
  ctx.restore();
  return Math.max(barY + barH + 4, by0 + badge - 4);
}
