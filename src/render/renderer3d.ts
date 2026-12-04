// "3D-looking" pixel-art view from behind and above a team's shoulders.
//
// The game's world coordinates are projected through a perspective camera
// (camera.ts) onto a small low-resolution buffer, which is then scaled up
// with nearest-neighbour sampling so everything stays chunky pixel art.
// People and the ball are pixel sprites standing up as billboards; the room,
// table and cups are flat-shaded projected polygons.

import { pixelText } from './pixelText';
import { pixelTypeWidth, pxText } from './pixelFont';
import { cupLook, DRINK_INK, drawStyledCup } from './cups';
import { controllerOf, type GameConfig } from '../config';
import { leadSide } from '../game/controllers';
import type { Sprite } from '../core/character';
import type { BallEffects, Vec3 } from '../core/physics';
import type { Cup, PlayerId, TeamId } from '../core/types';
import type { Game } from '../game/game';
import type { Theme } from '../theme';
import { project, teamCamera, type Camera } from './camera';
import { suitSprite } from '../core/spacesuit';
import { matchSprite } from '../core/sprite';
import { drawHeldPaddle } from './paddle';
import { setSideBusy } from './sideGames';
import { colorAssist, reducedMotion } from '../access';
import { bodyMood } from './mood';
import { addPlayerBox, alphaOverPlayers, belowHud, clearPlayerBoxes, hitsHud, noteSpan } from './overlap';
import { drawMoon } from './moon3d';
import { drawBasement, drawMatchTable } from './basement3d';
import { disc, ring, screenEllipse } from './prims';
import { crispLayer, drawFigure, idOf, pixelDither, pixelRing } from './crisp';
import { SPIN_LABELS } from '../game/shot';
import type { View } from './renderer';

/** behindB: the second device in online play sees the table from Team B's end. */
export type Layout = 'behindA' | 'behindB' | 'split';

interface Viewport {
  team: TeamId;
  /** Screen rectangle on the main canvas. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Coarse pixel layer: the room and the people behind the table. */
  cam: Camera;
  buf: HTMLCanvasElement;
  /** Finer pixel layer (camera.detail × the resolution): table, cups, ball, markers. */
  camHi: Camera;
  hi: HTMLCanvasElement;
  /** Coarse layer on top: the near team, over the table. */
  front: HTMLCanvasElement;
}


/** How tall people are drawn (m), feet on the floor. Stylized a little short so the table reads. */
const PERSON_HEIGHT = 1.45;

/** Where a player is drawn standing: off their corner of the table (drawing only; play uses playerSpot). */
/** Where a player stands with nobody moving them: beside their lane, behind their end. */
function homeSpot(game: Game, p: PlayerId): Vec3 {
  const spot = game.playerSpot(p);
  const W = game.cfg.table.width;
  const outward = spot.y < W / 2 ? -0.62 : 0.62;
  return { x: spot.x + (p.team === 'A' ? -0.3 : 0.3), y: spot.y + outward, z: -game.cfg.physics.tableHeight };
}

function standSpot(game: Game, p: PlayerId): Vec3 {
  const home = homeSpot(game, p);
  const st = stances.get(game);
  const key = stanceKey(game, p);
  if (!st || st.y[key] === undefined) return home;
  const forward = p.team === 'A' ? 1 : -1;
  return { x: home.x + (st.x[key] ?? 0) * forward, y: st.y[key], z: home.z + (st.bob[key] ?? 0) };
}

/**
 * Players move instead of standing still (drawing only: play is unchanged).
 * - The player due to hit shuffles across toward where the ball will reach
 *   their end, steps back for lobs and fast balls and in for short ones.
 * - Their partner drifts a little toward the play, in support.
 * - The team that just hit recovers toward its spot, following the ball a little.
 * - Right after a hit the hitter lunges forward and settles back.
 * - Waiting players sway gently, and everyone bobs as they walk.
 * - A lone 1v1 player walks over to the half they serve from.
 * Eased in wall-clock time, so split screen and online mirrors move the same.
 */
type Stance = { at: number; y: Record<string, number>; x: Record<string, number>; bob: Record<string, number>; walk: Record<string, number> };
const stances = new WeakMap<Game, Stance>();
const STANCE_REACH = 0.7;
/** In 1v1 the one player is shown as either teammate: keep one position per team. */
const stanceKey = (game: Game, p: PlayerId) => (game.solo ? p.team : `${p.team}-${p.side}`);
function updateStances(game: Game): void {
  const now = performance.now() / 1000;
  let s = stances.get(game);
  if (!s) stances.set(game, (s = { at: now, y: {}, x: {}, bob: {}, walk: {} }));
  const dt = Math.min(0.1, Math.max(0, now - s.at));
  s.at = now;
  const L = game.cfg.table.length;
  const ball = game.ball;
  const bp = game.ballShown();
  const flying = ball.status === 'flying';
  for (const p of game.shownPlayers()) {
    const key = stanceKey(game, p);
    const home = homeSpot(game, p).y;
    const lane = game.playerSpot(p).y;
    const active = game.activePlayer(p.team);
    const end = p.team === 'A' ? 0 : L;
    const coming = flying && (p.team === 'A' ? ball.vel.x < -0.05 : ball.vel.x > 0.05);
    const going = flying && !coming;
    const due = !!active && active.side === p.side;
    const phase = (p.team === 'A' ? 0 : 2) + (p.side === 'left' ? 0 : 1.3);
    let shift = 0;
    let depth = 0;
    let chasing = false;
    if (coming) {
      const t = Math.max(0, (end - bp.x) / ball.vel.x);
      const y = bp.y + ball.vel.y * Math.min(t, 1.5);
      if (due || game.solo) {
        chasing = true;
        shift = Math.max(-STANCE_REACH, Math.min(STANCE_REACH, (y - lane) * 0.95));
        // Back for a lob or a fast ball, in for a short one.
        const lob = Math.max(0, ball.vel.z) > 2.2;
        const fast = Math.abs(ball.vel.x) > 5.5;
        const short = Math.abs(bp.x - end) < L * 0.3 && ball.vel.z < 0;
        depth = lob ? -0.28 : fast ? -0.18 : short ? 0.16 : -0.05;
      } else {
        // The partner leans toward the play.
        shift = Math.max(-0.25, Math.min(0.25, (y - lane) * 0.25));
        depth = -0.05;
      }
    } else if (going) {
      // Just hit: follow the ball across a little while recovering.
      shift = Math.max(-0.15, Math.min(0.15, (bp.y - lane) * 0.15));
    } else {
      // Waiting: a gentle sway.
      shift = Math.sin(now * 1.4 + phase) * 0.05;
      depth = Math.sin(now * 0.9 + phase * 1.7) * 0.03;
    }
    // The follow-through: a quick lunge toward the table right after this player's hit.
    const hitAt = game.hitTimes[`${p.team}-${p.side}`] ?? (game.solo ? Math.max(game.hitTimes[`${p.team}-left`] ?? -9, game.hitTimes[`${p.team}-right`] ?? -9) : undefined);
    if (hitAt !== undefined) {
      const since = (game.time - hitAt) / Math.max(0.2, game.cfg.physics.timeScale);
      if (since >= 0 && since < 0.45) depth += 0.22 * Math.sin((since / 0.45) * Math.PI);
    }
    const targetY = home + shift;
    const cur = s.y[key];
    if (cur === undefined || dt <= 0) {
      if (cur === undefined) {
        s.y[key] = targetY;
        s.x[key] = depth;
      }
      continue;
    }
    // Quick to chase the ball, slower to walk back; never faster than a brisk shuffle.
    const rate = chasing ? 8 : 3;
    const step = (targetY - cur) * (1 - Math.exp(-dt * rate));
    const ny = cur + Math.max(-3.2 * dt, Math.min(3.2 * dt, step));
    const cx = s.x[key] ?? 0;
    const nx = cx + (depth - cx) * (1 - Math.exp(-dt * 7));
    // Walking bob: little hops in step with how fast they're moving.
    const speed = Math.hypot(ny - cur, nx - cx) / Math.max(1e-3, dt);
    const walk = (s.walk[key] ?? 0) + dt * Math.min(14, speed * 9);
    s.walk[key] = walk;
    const amp = Math.min(0.035, speed * 0.02);
    s.bob[key] = Math.abs(Math.sin(walk)) * amp;
    s.y[key] = ny;
    s.x[key] = nx;
  }
}

const buffers = new Map<string, HTMLCanvasElement>();
function buffer(key: string, w: number, h: number): HTMLCanvasElement {
  let c = buffers.get(key);
  if (!c || c.width !== w || c.height !== h) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    buffers.set(key, c);
  }
  return c;
}

/** One Scale2x (EPX) pass: doubles a sprite, rounding stair-step edges while keeping it pixel art. */
function scale2x(s: Sprite): Sprite {
  const w = s.w * 2;
  const out = new Array<string>(w * s.h * 2).fill('');
  const at = (i: number, j: number) => s.pixels[Math.max(0, Math.min(s.h - 1, j)) * s.w + Math.max(0, Math.min(s.w - 1, i))];
  for (let j = 0; j < s.h; j++)
    for (let i = 0; i < s.w; i++) {
      const p = at(i, j);
      const a = at(i, j - 1);
      const b = at(i + 1, j);
      const c = at(i - 1, j);
      const d = at(i, j + 1);
      let e0 = p, e1 = p, e2 = p, e3 = p;
      if (c === a && c !== d && a !== b) e0 = a;
      if (a === b && a !== c && b !== d) e1 = b;
      if (d === c && d !== b && c !== a) e2 = c;
      if (b === d && b !== a && d !== c) e3 = d;
      out[2 * j * w + 2 * i] = e0;
      out[2 * j * w + 2 * i + 1] = e1;
      out[(2 * j + 1) * w + 2 * i] = e2;
      out[(2 * j + 1) * w + 2 * i + 1] = e3;
    }
  return { w, h: s.h * 2, pixels: out };
}

/** A sprite at the 32×48 size (hand-drawn 16×24 ones doubled once), cached. */
const doubled = new WeakMap<Sprite, Sprite>();
function to32(s: Sprite): Sprite {
  if (s.w >= 32) return s;
  let t = doubled.get(s);
  if (!t) doubled.set(s, (t = scale2x(s)));
  return t;
}
const smoothed = new WeakMap<Sprite, Sprite>();
/** People are drawn from a 64-pixel-wide Scale2x copy of their sprite, so big close-up figures stay clean. */
function smooth(s: Sprite): Sprite {
  let t = smoothed.get(s);
  if (!t) smoothed.set(s, (t = s.w >= 32 ? scale2x(s) : scale2x(scale2x(s))));
  return t;
}

const spriteBitmaps = new WeakMap<Sprite, HTMLCanvasElement>();
function bitmap(s: Sprite): HTMLCanvasElement {
  let c = spriteBitmaps.get(s);
  if (!c) {
    c = document.createElement('canvas');
    c.width = s.w;
    c.height = s.h;
    const x = c.getContext('2d')!;
    s.pixels.forEach((col, i) => {
      if (!col) return;
      x.fillStyle = col;
      x.fillRect(i % s.w, Math.floor(i / s.w), 1, 1);
    });
    spriteBitmaps.set(s, c);
  }
  return c;
}

/** The viewports for a layout, in main-canvas pixels. */
/** Mobile mode keeps a column free on each side for the touch controls: the scene is drawn between them. */
let inset = { left: 0, right: 0 };
export function setSceneInset(left: number, right: number): void {
  inset = { left: Math.max(0, left), right: Math.max(0, right) };
}

export function viewports(cfg: GameConfig, v: View, layout: Layout): Viewport[] {
  // The scene fills the canvas; the HUD bars are drawn over its top and bottom edges.
  const top = 0;
  const h = v.height;
  const px = Math.max(cfg.camera.pixelSize, Math.round(h / cfg.camera.rows));
  const make = (team: TeamId, x: number, w: number): Viewport => {
    const bw = Math.max(1, Math.round(w / px));
    const bh = Math.max(1, Math.round(h / px));
    const d = cfg.camera.detail;
    return {
      team,
      x,
      y: top,
      w,
      h,
      cam: teamCamera(cfg, team, bw, bh),
      buf: buffer(`${team}-${bw}x${bh}`, bw, bh),
      camHi: teamCamera(cfg, team, bw * d, bh * d),
      hi: buffer(`${team}-hi-${bw * d}x${bh * d}`, bw * d, bh * d),
      front: buffer(`${team}-front-${bw}x${bh}`, bw, bh),
    };
  };
  const x0 = inset.left;
  const width = Math.max(1, v.width - inset.left - inset.right);
  if (layout === 'split') {
    const half = Math.floor((width - SPLIT_GAP) / 2);
    return [make('A', x0, half), make('B', x0 + width - half, half)];
  }
  return [make(layout === 'behindB' ? 'B' : 'A', x0, width)];
}

let lastViewports: Viewport[] = [];
/** The frame between the two halves of split screen, in screen pixels. */
const SPLIT_GAP = 12;

/**
 * The split-screen divider: a dark wood post with gold trim down both edges (like the phone
 * layout's side columns), so it reads as a frame between the views, not part of either room.
 */
function drawSplitFrame(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number): void {
  const w = x1 - x0;
  if (w <= 0) return;
  ctx.fillStyle = '#0d0a08';
  ctx.fillRect(x0, y, w, h);
  if (w >= 8) {
    ctx.fillStyle = '#3f2512';
    ctx.fillRect(x0 + 3, y, w - 6, h);
    ctx.fillStyle = '#5a361c';
    ctx.fillRect(x0 + 4, y, 1, h);
    // Plank seams down the post.
    ctx.fillStyle = '#2a190c';
    for (let yy = y + 37; yy < y + h; yy += 74) ctx.fillRect(x0 + 3, yy, w - 6, 2);
  }
  ctx.fillStyle = '#c8902a';
  ctx.fillRect(x0 + 1, y, 1, h);
  ctx.fillRect(x1 - 2, y, 1, h);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
  ctx.fillRect(x0 + 2, y, 1, h);
}


/** Draw the 3D view(s) onto the main canvas. */
export function renderGame3D(ctx: CanvasRenderingContext2D, theme: Theme, v: View, game: Game, layout: Layout, labels = true): void {
  const vps = viewports(game.cfg, v, layout);
  lastViewports = vps;
  recordTrail(game);
  // The side tables pick characters other than the ones in this match.
  setSideBusy(game.shownPlayers().map((p) => game.participant(p).name));
  // The divider colour shows only where no view covers the canvas (split screen's gap, the touch columns).
  if (vps.length > 1 || vps[0].x > 0 || vps[0].w < v.width || vps[0].h < v.height) {
    ctx.fillStyle = theme.room.divider;
    ctx.fillRect(0, 0, v.width, v.height);
  }
  const prep = (c: HTMLCanvasElement) => {
    const x = c.getContext('2d')!;
    x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, c.width, c.height);
    return x;
  };
  for (const vp of vps) {
    ctx.imageSmoothingEnabled = false;
    // The usual case: the fine layer is the same size as the room, so the whole scene is drawn
    // straight into one buffer in layer order (no extra layers to clear and flatten each frame).
    if (vp.hi.width === vp.buf.width && vp.hi.height === vp.buf.height) {
      const x = prep(vp.buf);
      drawScene(x, x, x, theme, game, vp, labels);
      ctx.drawImage(vp.buf, vp.x, vp.y, vp.w, vp.h);
    } else {
      const layers = [vp.buf, vp.hi, vp.front].map(prep);
      drawScene(layers[0], layers[1], layers[2], theme, game, vp, labels);
      for (const c of [vp.buf, vp.hi, vp.front]) ctx.drawImage(c, vp.x, vp.y, vp.w, vp.h);
    }
    // (The vignette is baked into the room's pixel art: basement3d.ts, moon3d.ts.)
    if (labels) drawLabels(ctx, theme, game, vp);
  }
  if (vps.length === 2) drawSplitFrame(ctx, vps[0].x + vps[0].w, vps[1].x, Math.min(vps[0].y, vps[1].y), Math.max(vps[0].h, vps[1].h));
}

/** Which cup (if any) of `cups` is under a main-canvas point, in whichever viewport it falls. */
export function pickCup3D(game: Game, cups: Cup[], sx: number, sy: number): Cup | undefined {
  for (const vp of lastViewports) {
    if (sx < vp.x || sx > vp.x + vp.w || sy < vp.y || sy > vp.y + vp.h) continue;
    const k = vp.buf.width / vp.w;
    const bx = (sx - vp.x) * k;
    const by = (sy - vp.y) * k;
    let best: Cup | undefined;
    let bestD = Infinity;
    for (const c of cups) {
      const p = project(vp.cam, { x: c.x, y: c.y, z: game.cfg.physics.cupHeight / 2 });
      if (!p) continue;
      const d = Math.hypot(p.x - bx, p.y - by);
      if (d < Math.max(4, game.cfg.cups.diameter * p.scale) && d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }
  return undefined;
}

// --------------------------------------------------------------- scene

/** True when the table top stands between the camera and a ball below table height (so the table hides it). */
function behindTableTop(cam: Camera, cfg: GameConfig, p: Vec3): boolean {
  const top = p.z + cfg.physics.ballRadius * 2;
  if (top >= 0 || cam.eye.z <= 0) return false;
  const { length: L, width: W } = cfg.table;
  const t = cam.eye.z / (cam.eye.z - top);
  const x = cam.eye.x + (p.x - cam.eye.x) * t;
  const y = cam.eye.y + (p.y - cam.eye.y) * t;
  return x > 0.01 && x < L - 0.01 && y > 0.01 && y < W - 0.01;
}

/** True when a flying ball will come down off the table (or already has): where it meets table height, ignoring spin. */
function headedOff(game: Game, p: Vec3, v: Vec3): boolean {
  const { length: L, width: W } = game.cfg.table;
  if (p.z < 0) return !game.ball.onTable(p.x, p.y);
  // Only before it has bounced on the side it's going to (after that it's meant to fly off the end to be hit).
  const rally = game.engine.peek().rally;
  if (!rally || rally.targetBounces > 0 || rally.cupAtRisk) return false;
  const g = game.cfg.physics.gravity;
  const t = (v.z + Math.sqrt(v.z * v.z + 2 * g * Math.max(0, p.z))) / g;
  const x = p.x + v.x * t;
  const y = p.y + v.y * t;
  const m = 0.03;
  return x < -m || x > L + m || y < -m || y > W + m;
}

function drawScene(b: CanvasRenderingContext2D, h: CanvasRenderingContext2D, f: CanvasRenderingContext2D, theme: Theme, game: Game, vp: Viewport, ui: boolean): void {
  const cfg = game.cfg;
  const cam = vp.cam;
  const R = theme.room;
  const { length: L, width: W } = cfg.table;
  const floorZ = -cfg.physics.tableHeight;
  if (cfg.moon) drawMoon(b, theme, cfg, cam);
  else drawBasement(b, theme, cfg, cam, cfg.venue);
  updateStances(game);

  // --- People standing behind the far end of the table go first, so the table hides their legs.
  const viewDepth = (p: Vec3) => (p.x - cam.eye.x) * cam.f.x + (p.y - cam.eye.y) * cam.f.y + (p.z - cam.eye.z) * cam.f.z;
  const farEnd = viewDepth({ x: cam.f.x >= 0 ? L : 0, y: W / 2, z: 0 });
  const activeNow = [game.activePlayer('A'), game.activePlayer('B')];
  const isActive = (p: PlayerId) => activeNow.some((a) => a && a.team === p.team && a.side === p.side);
  const shown = game.shownPlayers();
  const behindTable = shown.map((p) => ({ p, pos: standSpot(game, p) }))
    .filter(({ pos }) => viewDepth(pos) > farEnd)
    .sort((a, c) => viewDepth(c.pos) - viewDepth(a.pos));
  for (const { p, pos } of behindTable) drawPerson(b, theme, game, cam, p, pos, vp.team === p.team, isActive(p));

  // A ball that has dropped below the top past an edge goes behind the table (drawn before it, so
  // the table hides it, as it would in the room); a ball headed off the table gets a red trail.
  const bs = game.ballShown();
  const out = game.ball.status === 'flying' && headedOff(game, bs, game.ball.vel);
  const hidden = game.ball.status !== 'sunk' && behindTableTop(cam, cfg, bs);
  if (hidden) drawBall(b, theme, cfg, cam, bs, game.ball.vel, game.ball.fx, out);

  // Ground shadow of the ball: on the floor it goes in with the room, before the table (which can
  // hide it); on the table top it goes on the table, further down.
  const ball = game.ball;
  let tableShadow: (() => void) | null = null;
  if (ball.status !== 'sunk') {
    const bp = game.ballShown();
    const onTop = ball.onTable(bp.x, bp.y) && bp.z >= 0;
    const surf = onTop ? 0.002 : floorZ + 0.002;
    const shadow = () => disc(onTop ? h : b, onTop ? vp.camHi : cam, { x: bp.x, y: bp.y, z: surf }, cfg.physics.ballRadius * (1 + Math.max(0, bp.z - surf) * 0.4), theme.colors.shadow, 12);
    if (onTop) tableShadow = shadow;
    else shadow();
  }

  // --- Fine layer: the table, the ski, then cups and the ball.
  const ch = vp.camHi;
  drawMatchTable(h, theme, cfg, ch, cfg.venue, cfg.design);

  // Cool wash from the fluorescent tubes over the middle of the table.
  const pool = project(ch, { x: L / 2, y: W / 2, z: 0 });
  if (pool) {
    const g = h.createRadialGradient(pool.x, pool.y, 2, pool.x, pool.y, pool.scale * 1.9);
    g.addColorStop(0, R.lightPool);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    h.fillStyle = g;
    h.fillRect(0, 0, vp.hi.width, vp.hi.height);
  }

  tableShadow?.();

  // Aim: a path preview and a landing marker for each team that is about to hit.
  const st = game.engine.peek();
  for (const team of ['A', 'B'] as TeamId[]) if (ui && showsAim(game, vp, team)) drawAim(h, theme, game, ch, team);

  // Depth-sorted fine objects: cups and the ball.
  type Item = { depth: number; draw: () => void };
  const items: Item[] = [];
  const depthOf = (p: Vec3) => (p.x - ch.eye.x) * ch.f.x + (p.y - ch.eye.y) * ch.f.y + (p.z - ch.eye.z) * ch.f.z;
  const penaltyCup = st.phase === 'penalty' ? game.penaltyCups()[Math.min(game.penaltyCursor, game.penaltyCups().length - 1)] : undefined;
  for (const cup of game.cups) {
    if (cup.state === 'removed') continue;
    const wob = game.cupWobble(cup.team, cup.id);
    const shown = wob.dx || wob.dy ? { ...cup, x: cup.x + wob.dx, y: cup.y + wob.dy } : cup;
    items.push({ depth: depthOf({ x: cup.x, y: cup.y, z: 0 }), draw: () => drawCupCrisp(h, theme, cfg, ch, shown, cup === penaltyCup, game.time, cupMotion(game, cup)) });
  }
  if (ball.status !== 'sunk' && !hidden) items.push({ depth: depthOf(ball.pos), draw: () => drawBall(h, theme, cfg, ch, game.ballShown(), ball.vel, ball.fx, out) });
  items.sort((a, c) => c.depth - a.depth);
  for (const it of items) it.draw();
  // The crosshair hides under the cups once it's among them: a beacon over the cups shows where it is.
  for (const team of ['A', 'B'] as TeamId[]) if (ui && showsAim(game, vp, team)) drawAimBeacon(h, theme, game, ch, team);
  if (ui) drawTimingRings(h, theme, game, ch);
  drawCupFx(h, theme, game, ch);
  drawCelebrations3D(h, theme, game, ch);

  // --- Front coarse layer: everyone not behind the table (your own team, over its shoulders).
  const nearPeople = shown.filter((p) => !behindTable.some((x) => x.p === p))
    .map((p) => ({ p, pos: standSpot(game, p) }))
    .sort((a, c) => viewDepth(c.pos) - viewDepth(a.pos));
  // While the other team aims on this screen, the players in front fade so its marker (often right
  // behind them, near this end of the table) stays readable.
  // The same while the ball is on its way to them or on their side (the ball and their own cups are
  // right behind them then).
  const otherAims = (t: TeamId) => ui && showsAim(game, vp, t === 'A' ? 'B' : 'A');
  const incoming = (t: TeamId) => !!st.rally && st.rally.target === t && game.ball.status === 'flying';
  for (const { p, pos } of nearPeople) drawPerson(f, theme, game, cam, p, pos, vp.team === p.team, isActive(p), otherAims(p.team) || incoming(p.team));
}

/** Each near player's see-through amount, eased toward its target (so fading in and out is smooth). */
const nearAlpha = new Map<string, { a: number; t: number }>();
function easedAlpha(game: Game, p: PlayerId, target: number): number {
  const id = `${p.team}-${p.side}`;
  const cur = nearAlpha.get(id);
  if (!cur || game.time < cur.t || game.time - cur.t > 1) {
    nearAlpha.set(id, { a: target, t: game.time });
    return target;
  }
  const dt = game.time - cur.t;
  const a = target + (cur.a - target) * Math.exp(-dt * 10);
  cur.a = a;
  cur.t = game.time;
  return a;
}

function drawPerson(b: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera, p: PlayerId, feet: Vec3, fromBehind: boolean, active: boolean, fade = false): void {
  const who = game.participant(p);
  let raw = (fromBehind ? who.spriteBack : null) ?? who.sprite;
  // Part-built characters play without their drawn-in paddle: the paddle is its own sprite, in the hand.
  const ms = raw ? matchSprite(raw) : null;
  if (ms) raw = ms.bare;
  // On the moon everyone wears a spacesuit (built from their own sprite, so their face shows in the visor).
  if (game.cfg.moon && raw) raw = suitSprite(to32(raw), fromBehind, p.team === 'A' ? theme.colors.teamA : theme.colors.teamB);
  const base = project(cam, feet);
  const head = project(cam, { ...feet, z: feet.z + PERSON_HEIGHT });
  if (!base || !head) return;
  // Big close-up figures change size in steps of a few pixels (1-2% of their height, which doesn't
  // show) rather than one, so a player shuffling about reuses finished poses (crisp.ts drawFigure).
  const h0 = base.y - head.y;
  if (h0 <= 0) return;
  const hStep = Math.max(1, Math.round(h0 / 70));
  const hgt = hStep > 1 ? Math.round(h0 / hStep) * hStep : h0;
  const teamCol = p.team === 'A' ? theme.colors.teamA : theme.colors.teamB;
  disc(b, cam, { ...feet, z: feet.z + 0.002 }, 0.24, theme.room.personShadow, 16);
  // Floor ring in pixels: the team color with an ink rim; gold, thicker and with a second ring that
  // steps outward, when it's this player's turn.
  const fe = screenEllipse(cam, { ...feet, z: feet.z + 0.002 }, 0.28);
  if (fe) {
    const ink = theme.colors.ballOutline;
    const col = active ? theme.colors.activeRing : teamCol;
    pixelRing(b, fe.x, fe.y, fe.rx + 1, fe.ry + 1, active ? 4 : 3, ink);
    pixelRing(b, fe.x, fe.y, fe.rx, fe.ry, active ? 2 : 1, col);
    if (active) {
      const step = Math.floor(game.time * 6) % 3;
      const k = 1.12 + step * 0.06;
      pixelRing(b, fe.x, fe.y, fe.rx * k, fe.ry * k, 1, theme.colors.activeRing);
    }
  }
  if (!raw) {
    b.fillStyle = teamCol;
    b.fillRect(Math.round(base.x - hgt * 0.15), Math.round(head.y), Math.round(hgt * 0.3), Math.round(hgt));
    return;
  }
  const sprite = smooth(raw);
  // The hit animation (see hitPose): a ready crouch as the rings close, a snap lunge with a stretch
  // and a tilt toward the ball at the hit, then a springy recovery. Drawn about the player's feet.
  // The pose, in small steps (finer than a pixel moves), so a finished figure can be reused.
  const q = (v: number, k = 24) => Math.round(v * k) / k;
  const raw0 = hitPose(game, p);
  const pose = { crouch: q(raw0.crouch), lunge: q(raw0.lunge), stretch: q(raw0.stretch) };
  const mood = bodyMood(game, p);
  const lift = Math.round(mood.lift * hgt);
  const striking = pose.lunge !== 0 || pose.crouch !== 0 || pose.stretch !== 0;
  const moving = striking || mood.sx !== 1 || mood.sy !== 1;
  const ballAt = striking ? project(cam, game.ball.pos) : null;
  const dir = ballAt ? Math.sign(ballAt.x - base.x) || 1 : 1;
  const w0 = (hgt * sprite.w) / sprite.h;
  const sy = q((1 - 0.07 * pose.crouch + 0.06 * pose.stretch) * mood.sy, 200);
  const sx = q((1 + 0.06 * pose.crouch - 0.04 * pose.stretch + 0.05 * Math.max(0, pose.lunge)) * mood.sx, 200);
  const swing = q(striking || mood.swing === null ? 0.3 - 0.7 * pose.crouch + 1.3 * Math.max(0, pose.lunge) + 0.05 * Math.sin(game.time * 2 + p.side.length) : mood.swing, 40);
  // Your own team, seen over their shoulders, is a little see-through so the table stays readable
  // (more so while the ball or the other team's marker is right behind them).
  if (fromBehind) b.globalAlpha = easedAlpha(game, p, fade ? 0.42 : 0.88);
  // Drawn as a figure (crisp.ts): on the scene's pixel grid with an ink outline and a lit and a
  // shaded side, like the cups and table.
  const reach = w0 * 0.9 + hgt * 0.35;
  const key = `p${idOf(sprite)}:${Math.round(hgt)}:${dir}:${pose.crouch}:${pose.lunge}:${sx}:${sy}:${swing}:${fromBehind ? 1 : 0}`;
  drawFigure(b, base.x, base.y - lift, reach, reach, hgt * 1.35, hgt * 0.12, (x) => {
    if (moving) {
      x.translate(Math.round(dir * pose.lunge * hgt * 0.08), Math.round(pose.crouch * hgt * 0.02));
      x.rotate(dir * pose.lunge * 0.11);
      x.scale(sx, sy);
    }
    x.drawImage(bitmap(sprite), Math.round(-w0 / 2), Math.round(-hgt), Math.round(w0), Math.round(hgt));
    // The paddle: cocked back in the ready crouch, swung forward and up at the hit, resting tilted between.
    if (ms) {
      const unit = w0 / raw!.w;
      const gx = -w0 / 2 + ms.hand.x * unit;
      const gy = -hgt + ms.hand.y * (hgt / raw!.h);
      drawHeldPaddle(x, gx, gy, unit, ms.hand.side, swing, fromBehind);
    }
  }, key);
  b.globalAlpha = 1;
  const y = Math.round(head.y) - lift;
  if (active) {
    // A small bobbing marker over the head of whoever is up.
    const bob = Math.round(Math.sin(game.time * 6) * 2);
    const s = Math.max(3, Math.round(hgt * 0.045));
    const tx = Math.round(base.x);
    const ty = y - 3 - bob;
    b.fillStyle = theme.colors.ballOutline;
    tri(b, tx, ty + 1, s + 1);
    b.fillStyle = theme.colors.activeRing;
    tri(b, tx, ty, s);
  }
}

/** How far into its hit jolt a player is: 0 at rest, rising quickly to 1 and easing back over about a fifth of a second. */
export function hitJolt(game: Game, p: PlayerId): number {
  return Math.max(0, hitPose(game, p).lunge);
}

/**
 * A player's hit pose right now:
 * - `crouch` (0..1): getting ready as their timing rings close in;
 * - `lunge` (-0.3..1): the strike toward the ball, snapping out fast, then a
 *   damped spring back (it overshoots a little behind before settling);
 * - `stretch` (-1..1): tall at contact, a squash as they recover.
 */
export function hitPose(game: Game, p: PlayerId): { crouch: number; lunge: number; stretch: number } {
  let crouch = 0;
  const up = game.activePlayer(p.team);
  const cue = up && up.side === p.side ? game.timingCue(p.team) : null;
  if (cue && cue.window > 0) crouch = 0.8 * Math.max(0, 1 - Math.abs(cue.offset) / (cue.window * 1.6));
  const t = game.hitTimes[`${p.team}-${p.side}`];
  if (t === undefined) return { crouch, lunge: 0, stretch: 0 };
  const D = Math.max(0.06, 0.3 * game.cfg.physics.timeScale);
  const e = (game.time - t) / D;
  if (e < 0 || e >= 1) return { crouch, lunge: 0, stretch: 0 };
  const strike = 0.16;
  let lunge: number;
  if (e < strike) lunge = 1 - Math.pow(1 - e / strike, 3); // snap out
  else {
    const k = (e - strike) / (1 - strike);
    lunge = Math.exp(-4.5 * k) * Math.cos(k * Math.PI * 2.2); // spring back with a small overshoot
  }
  const stretch = e < strike ? e / strike : e < 0.45 ? 1 - ((e - strike) / (0.45 - strike)) * 1.8 : -0.8 * (1 - (e - 0.45) / 0.55);
  // Contact interrupts the crouch at once.
  return { crouch: e < 0.35 ? crouch * (1 - e / 0.35) : 0, lunge: Math.abs(lunge) < 0.01 ? 0 : lunge, stretch: Math.abs(stretch) < 0.01 ? 0 : stretch };
}

/** A downward-pointing pixel triangle with its tip at (x, y). */
function tri(b: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  for (let k = 0; k <= s; k++) b.fillRect(x - (s - k), y - s + k, (s - k) * 2 + 1, 1);
}

/**
 * The timing cue as pixel art around the ball, traced on the pixel grid like the other match
 * graphics: a white target ring hugging the ball and a bold ring closing in on it (yellow while
 * early, green in the sweet spot, red once late), each with an ink edge. In the sweet spot the
 * target fills with a flickering green dither. Swing as they meet.
 */
function drawTimingRings(b: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera): void {
  const pos = game.ball.pos;
  const c = project(cam, { ...pos, z: pos.z + game.cfg.physics.ballRadius });
  if (!c) return;
  const cx = Math.round(c.x) + 0.5;
  const cy = Math.round(c.y) + 0.5;
  const ink = theme.colors.ballOutline;
  for (const team of ['A', 'B'] as TeamId[]) {
    const cue = game.timingCue(team);
    if (!cue) continue;
    const { offset, window: w } = cue;
    if (offset > w) continue;
    const target = Math.max(5, game.cfg.physics.ballRadius * c.scale + 4);
    const early = Math.min(1, Math.max(0, -offset) / (w * 2.5));
    const late = Math.max(0, offset) / w;
    const radius = Math.max(2, target + early * 18 - late * (target - 2));
    const sweet = Math.abs(offset) <= w * 0.25;
    const lateNow = !sweet && offset > 0;
    // The color-blind cue: blue while early, white in the sweet spot (with four ticks), orange and
    // broken into dashes once late, so the shape tells them apart as well as the color.
    const assist = colorAssist();
    const col = assist ? (sweet ? '#ffffff' : lateNow ? '#ff8c1a' : '#4aa8ff') : sweet ? theme.colors.good : lateNow ? theme.colors.bad : theme.colors.activeRing;
    if (sweet) {
      const a0 = b.globalAlpha;
      b.globalAlpha = a0 * (assist ? 0.8 : 0.55);
      pixelDither(b, cx, cy, target - 1, target - 1, assist ? '#ffffff' : theme.colors.good, Math.floor(game.time * 30) % 2);
      b.globalAlpha = a0;
    }
    pixelRing(b, cx, cy, target + 1, target + 1, 3, ink);
    pixelRing(b, cx, cy, target, target, 1, '#ffffff');
    if (assist && lateNow) {
      pixelRing(b, cx, cy, radius + 1, radius + 1, 4, ink, 8);
      pixelRing(b, cx, cy, radius, radius, 2, col, 8);
    } else {
      pixelRing(b, cx, cy, radius + 1, radius + 1, 4, ink);
      pixelRing(b, cx, cy, radius, radius, 2, col);
    }
    if (assist && sweet) {
      const d = Math.round(radius + 4);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const tx = Math.round(cx - 0.5 + dx * d);
        const ty = Math.round(cy - 0.5 + dy * d);
        b.fillStyle = ink;
        b.fillRect(tx - 2, ty - 2, 5, 5);
        b.fillStyle = col;
        b.fillRect(tx - 1, ty - 1, 3, 3);
      }
    }
  }
}

/** Whether a viewport shows `team`'s aim: humans only, and in split screen only on that team's own half. */
function showsAim(game: Game, vp: Viewport, team: TeamId): boolean {
  if (!game.aiming(team)) return false;
  if (game.cfg.players.mode === 'coop' && team === 'B') return false; // the CPU's aim stays hidden
  if (game.cfg.players.mode === 'custom' && controllerOf(game.cfg, team, leadSide(game, team)) === 'cpu') return false;
  // Online, each device shows only its own crosshair, like split screen.
  if (game.online) return vp.team === team;
  return lastViewports.length < 2 || vp.team === team;
}

/**
 * The aim marker on the table: a ring with four ticks and a center dot. It
 * flashes once the shot is locked in (the timing rings are up), and turns red
 * with an X when aimed off the table. No path preview and no cup highlight:
 * reading the shot is the player's job.
 */
function drawAim(h: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera, team: TeamId): void {
  const cfg = game.cfg;
  const style = game.currentStyle(team);
  if (!style) return;
  const t = game.aimTarget(team, game.aim[team], style);
  const locked = game.aimLocked(team);
  const { length: L, width: W } = cfg.table;
  const off = t.x < 0 || t.x > L || t.y < 0 || t.y > W;
  const base = off ? theme.colors.bad : team === 'A' ? theme.colors.aimA : theme.colors.aimB;
  // Locked: flash between white and the team color (about 8 times a second).
  const flash = locked && Math.floor(game.time * 16) % 2 === 0;
  const col = flash ? theme.colors.lockFlash : base;
  const dark = theme.colors.ballOutline;
  // The marker floats at table height, even past the edge, so it reads as just off the table.
  const z = 0.003;
  const R = 0.085 + (locked ? 0 : 0.008 * Math.sin(game.time * 6));
  const e = screenEllipse(cam, { x: t.x, y: t.y, z }, R);
  if (!e) return;
  // Pixel art, traced on the pixel grid like the players: an ink ring, the team color inside it and a
  // light inner line; four tick marks; a center dot (an X when aimed off the table). Locked in, the
  // inside fills with a checkerboard tint and the whole marker flashes.
  const cx = Math.round(e.x * 2) / 2;
  const cy = Math.round(e.y * 2) / 2;
  const rx = Math.max(3, e.rx);
  const ry = Math.max(2, e.ry);
  const th = Math.max(1, Math.round(rx / 7));
  if (locked) pixelDither(h, cx, cy, rx - th, ry - th, col, flash ? 0 : 1);
  pixelRing(h, cx, cy, rx + 1, ry + 1, th + 2, dark);
  pixelRing(h, cx, cy, rx, ry, th, col);
  pixelRing(h, cx, cy, rx - th, ry - th, 1, 'rgba(255,255,255,0.55)');
  const span = locked ? 0.45 : 0.75;
  const tick = (dx: number, dy: number) => {
    // A short bar of pixels pointing at the center, with an ink border.
    const ax = cx + dx * (rx + 2);
    const ay = cy + dy * (ry + 2);
    const len = Math.max(2, Math.round((dx ? rx : ry) * span));
    const w = Math.max(1, th);
    const bx = dx > 0 ? ax : dx < 0 ? ax - len : cx - w / 2;
    const by = dy > 0 ? ay : dy < 0 ? ay - len : cy - w / 2;
    const bw = dx ? len : w;
    const bh = dy ? len : w;
    h.fillStyle = dark;
    h.fillRect(Math.round(bx) - 1, Math.round(by) - 1, Math.round(bw) + 2, Math.round(bh) + 2);
    h.fillStyle = col;
    h.fillRect(Math.round(bx), Math.round(by), Math.round(bw), Math.round(bh));
  };
  tick(1, 0);
  tick(-1, 0);
  tick(0, 1);
  tick(0, -1);
  const px = Math.round(cx);
  const py = Math.round(cy);
  if (off) {
    const k = Math.max(2, Math.round(ry * 0.5));
    for (let i = -k; i <= k; i++) {
      h.fillStyle = dark;
      h.fillRect(px + i - 1, py + i - 1, 3, 3);
      h.fillRect(px + i - 1, py - i - 1, 3, 3);
    }
    h.fillStyle = col;
    for (let i = -k; i <= k; i++) {
      h.fillRect(px + i, py + i, 1, 1);
      h.fillRect(px + i, py - i, 1, 1);
    }
  } else {
    h.fillStyle = dark;
    h.fillRect(px - 2, py - 2, 4, 4);
    h.fillStyle = col;
    h.fillRect(px - 1, py - 1, 2, 2);
  }
}

/**
 * A beacon over the crosshair while it's among the cups (where the cups hide
 * it): a thin, mostly see-through line rising from the crosshair's center to
 * just above the rims, with a small dot at the top, in the crosshair's color.
 */
function drawAimBeacon(h: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera, team: TeamId): void {
  const cfg = game.cfg;
  const style = game.currentStyle(team);
  if (!style) return;
  const t = game.aimTarget(team, game.aim[team], style);
  const reach = cfg.cups.diameter / 2 + 0.07;
  const near = game.cups.some((c) => c.team !== team && c.state !== 'removed' && Math.hypot(c.x - t.x, c.y - t.y) < reach);
  if (!near) return;
  const locked = game.aimLocked(team);
  const flash = locked && Math.floor(game.time * 16) % 2 === 0;
  const col = flash ? theme.colors.lockFlash : team === 'A' ? theme.colors.aimA : theme.colors.aimB;
  const foot = project(cam, { x: t.x, y: t.y, z: 0.003 });
  const top = project(cam, { x: t.x, y: t.y, z: cfg.physics.cupHeight + 0.05 });
  if (!foot || !top) return;
  // Pixel art like the aim marker: a dashed column of team-color pixels with ink sides (the dashes
  // climb), from the marker up past the rims, topped with a small reticle.
  const ink = theme.colors.ballOutline;
  const x = Math.round(foot.x);
  const y0 = Math.round(top.y);
  const y1 = Math.round(foot.y);
  const step = Math.floor(game.time * 18) % 4;
  for (let y = y0 + 4; y < y1 - 2; y++) {
    if ((y + step) % 4 >= 2) continue;
    h.fillStyle = ink;
    h.fillRect(x - 1, y, 3, 1);
    h.fillStyle = col;
    h.fillRect(x, y, 1, 1);
  }
  const rr = locked ? 3 : 4 + (Math.floor(game.time * 6) % 2);
  pixelRing(h, x + 0.5, y0 + 0.5, rr + 1, rr + 1, 3, ink);
  pixelRing(h, x + 0.5, y0 + 0.5, rr, rr, 1, col);
  h.fillStyle = ink;
  h.fillRect(x - 1, y0 - 1, 3, 3);
  h.fillStyle = col;
  h.fillRect(x, y0, 1, 1);
}

/**
 * Cup effects:
 * - a hit: an impact burst at the rim, and while a save is on, a pulsing
 *   red ring round the cup with a "!" over it;
 * - a sink: a splash of water drops, a ring spreading over the table and a
 *   "SINK!" that pops up from the cup.
 */
function drawCupFx(h: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera): void {
  const cfg = game.cfg;
  const H = cfg.physics.cupHeight;
  const r = cfg.cups.diameter / 2;
  const F = theme.fx;
  const drink = DRINK_INK[cupLook().drink];
  const ink = theme.colors.ballOutline;
  /** A square of pixels with an ink rim. */
  const dot = (x: number, y: number, s: number, col: string) => {
    const px = Math.round(x);
    const py = Math.round(y);
    h.fillStyle = ink;
    h.fillRect(px - 1, py - 1, s + 2, s + 2);
    h.fillStyle = col;
    h.fillRect(px, py, s, s);
  };
  for (const f of game.cupFx) {
    const t = game.time - f.time;
    const rim = project(cam, { x: f.x, y: f.y, z: H });
    if (!rim) continue;
    const u = Math.max(1, Math.round(rim.scale * 0.006));
    if (f.kind === 'hit') {
      if (t > 0.45) continue;
      // An arcade impact: a pixel star bursting from the rim (white, then yellow), a flash ring, drops sloshing out.
      const k = t / 0.45;
      if (k < 0.25) {
        const e = screenEllipse(cam, { x: f.x, y: f.y, z: H }, r * (1.1 + k * 2));
        if (e) {
          pixelRing(h, e.x, e.y, e.rx + 1, e.ry + 1, 3, ink);
          pixelRing(h, e.x, e.y, e.rx, e.ry, 1, '#fff6cc');
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const d = (4 + k * 18) * u;
        const s = (i % 2 ? 1 : 2) * u * (k < 0.5 ? 2 : 1);
        dot(rim.x + Math.cos(a) * d - s / 2, rim.y + Math.sin(a) * d * 0.6 - s / 2 - 2 * u, s, k < 0.4 ? '#ffffff' : '#ffd84a');
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.8;
        const z = H + 1.1 * t - 6 * t * t;
        const p = project(cam, { x: f.x + Math.cos(a) * 0.25 * t, y: f.y + Math.sin(a) * 0.25 * t, z });
        if (p && z > 0) dot(p.x, p.y, u * 2, i % 2 ? drink.drop : drink.dropLight);
      }
      continue;
    }
    // Sink: a white flash, a pixel shockwave over the table, a fountain of drink and a star burst.
    if (t > 1.1) continue;
    const k = t / 1.1;
    if (t < 0.1) {
      const e = screenEllipse(cam, { x: f.x, y: f.y, z: H }, r * 1.6);
      if (e) pixelDither(h, e.x, e.y, e.rx, e.ry, '#ffffff', 0);
    }
    for (const [lag, spread] of [[0, 4], [0.12, 2.6]] as const) {
      const kk = Math.max(0, (t - lag) / (1.1 - lag));
      if (kk <= 0 || kk >= 1) continue;
      const e = screenEllipse(cam, { x: f.x, y: f.y, z: 0.002 }, r * (1.2 + kk * spread));
      if (!e) continue;
      h.globalAlpha = 1 - kk;
      pixelRing(h, e.x, e.y, e.rx + 1, e.ry + 1, 3, ink);
      pixelRing(h, e.x, e.y, e.rx, e.ry, 1, F.splashRing);
      h.globalAlpha = 1;
    }
    let seed = (f.x * 1000 + f.y * 37) | 0 || 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2;
      const sp = 0.2 + rnd() * 0.5;
      const up = 1.1 + rnd() * 1.3;
      const z = H + up * t - 3.4 * t * t;
      if (z < 0) continue;
      const p = project(cam, { x: f.x + Math.cos(a) * sp * t, y: f.y + Math.sin(a) * sp * t, z });
      if (!p) continue;
      dot(p.x, p.y, Math.max(1, Math.round(p.scale * 0.012)), i % 3 ? drink.drop : drink.dropLight);
    }
    if (t < 0.5) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const d = (6 + k * 60) * u;
        dot(rim.x + Math.cos(a) * d, rim.y + Math.sin(a) * d * 0.55 - 4 * u, u * (i % 2 ? 2 : 3), i % 2 ? '#ffffff' : '#7fe3ff');
      }
    }
  }
  // While a save is on: a pulsing red pixel ring at the cup's foot and a bouncing "!" sign over it.
  const risk = game.engine.peek().rally?.cupAtRisk;
  if (risk) {
    const cup = game.engine.peek().cups[risk.team].find((c) => c.id === risk.cupId);
    if (cup && cup.state !== 'removed') {
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 14);
      const e = screenEllipse(cam, { x: cup.x, y: cup.y, z: 0.003 }, r * (1.25 + pulse * 0.25));
      if (e) {
        pixelRing(h, e.x, e.y, e.rx + 1, e.ry + 1, 3, ink);
        pixelRing(h, e.x, e.y, e.rx, e.ry, 1, F.danger);
      }
      const bounce = Math.abs(Math.sin(game.time * 9)) * 0.02;
      const top = project(cam, { x: cup.x, y: cup.y, z: H + 0.1 + bounce });
      if (top) {
        const s = Math.max(2, Math.round(top.scale * 0.012));
        const x = Math.round(top.x);
        const y = Math.round(top.y);
        // A red sign with an ink rim and a white "!".
        h.fillStyle = ink;
        h.fillRect(x - s * 2 - 1, y - s * 6 - 1, s * 5 + 2, s * 9 + 2);
        h.fillStyle = Math.floor(game.time * 10) % 2 ? F.danger : '#ff7a6a';
        h.fillRect(x - s * 2, y - s * 6, s * 5, s * 9);
        h.fillStyle = '#ffffff';
        h.fillRect(x, y - s * 5, s, s * 4);
        h.fillRect(x, y, s, s);
      }
    }
  }
}

function drawCelebrations3D(b: CanvasRenderingContext2D, theme: Theme, game: Game, cam: Camera): void {
  for (const k of game.celebrations) {
    const t = game.time - k.time;
    const colors = theme.celebrations[k.palette];
    if (t < 0 || t > 1.6 || !colors) continue;
    let seed = k.seed;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    b.globalAlpha = Math.max(0, 1 - t / 1.6);
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2;
      const sp = 0.4 + rnd() * 0.9;
      const up = 1.2 + rnd() * 1.6;
      const p = project(cam, { x: k.x + Math.cos(a) * sp * t, y: k.y + Math.sin(a) * sp * t, z: 0.12 + up * t - 2.5 * t * t });
      if (!p) continue;
      b.fillStyle = colors[i % colors.length];
      b.fillRect(Math.round(p.x), Math.round(p.y), 1 + (i % 2), 1 + (i % 2));
    }
    b.globalAlpha = 1;
  }
}

/**
 * A name tag as a pixel badge: a notched ink frame, a dark (or colored) fill with a lit top row,
 * and the text in the pixel font (letters it lacks fall back to the regular font).
 */
function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, ink: string, edge = '#0d0a08', bounds?: [number, number]): void {
  const S = labelScale;
  const tw = pixelTypeWidth(text, S);
  const w = Math.ceil(tw) + 8 + 4 * S;
  const h = 6 + 7 * S;
  if (bounds) x = Math.max(bounds[0] + 8 + w / 2, Math.min(bounds[1] - 8 - w / 2, x));
  const x0 = Math.round(x - w / 2);
  const y0 = Math.round(y - h / 2);
  // Over a player, the tag goes see-through so they stay visible.
  ctx.save();
  ctx.globalAlpha *= alphaOverPlayers(ctx, x0, y0, w, h, 0.4);
  ctx.fillStyle = edge === 'rgba(0,0,0,0.6)' ? '#0d0a08' : edge;
  ctx.fillRect(x0 + 2, y0 - 2, w - 4, h + 4);
  ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x0 + 2, y0 + 2, w - 4, h - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x0 + 2, y0 + 2, w - 4, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x0 + 2, y0 + h - 4, w - 4, 2);
  pxText(ctx, text, x0 + w / 2, y0 + h / 2, S, { top: ink, bottom: ink, outline: null, shadow: 'rgba(0,0,0,0.45)' }, 'center', w - 8, theme0Font, ink);
  ctx.restore();
}
/** The regular font for letters the pixel font lacks (set from the theme each frame). */
let theme0Font = 'bold 13px monospace';
/** Badge letter size: smaller on short screens (a phone), where full-size tags would crowd the table. */
let labelScale = 2;

/** How long (game seconds) a hit callout stays up. */
const FEEDBACK_LIFE = 1.1;

/** The look of each timing word: two-tone pixel colors (top, bottom), how big it pops, and whether it sparkles or shakes. */
function calloutStyle(theme: Theme, word: string, q: number | null): { top: string; bottom: string; pop: number; sparkle: string | null; shake: boolean } {
  const c = theme.colors;
  if (q === null) return { top: '#ff8a7a', bottom: c.bad, pop: 1.25, sparkle: null, shake: true };
  if (word === 'Perfect') return { top: '#fff1a8', bottom: '#ffb43c', pop: 1.6, sparkle: '#ffe066', shake: false };
  if (word === 'Good') return { top: '#c8ffb8', bottom: '#3fcf5a', pop: 1.4, sparkle: null, shake: false };
  return { top: '#ffe2a0', bottom: '#ff9a3c', pop: 1.3, sparkle: null, shake: false };
}

/**
 * The hit callout, above the hitter's head: the timing word in chunky pixel
 * letters pops in (steps up past full size, then settles), Perfect throws pixel
 * sparkles, a whiff shakes. The spin pair ("Countered backspin") sits smaller
 * underneath. It then rises a little and blinks out.
 */
function drawHitCallout(ctx: CanvasRenderingContext2D, theme: Theme, fb: NonNullable<Game['feedback']>, age: number, x: number, y: number, vp: Viewport, minY: number, maxY: number): void {
  const [word, ...rest] = fb.label.split(' · ');
  const note = rest.join(' · ');
  const st = calloutStyle(theme, word, fb.quality);
  const dark = theme.colors.ballOutline;
  const big = pixelText(word, st.top, st.bottom, dark, 10);
  const small = note ? pixelText(note, '#f6efdc', '#d8ccb0', dark, 8) : null;
  const unit = Math.max(2, Math.round(vp.h / 230)); // one art pixel, in screen pixels
  // Pop in steps (pixel art scales in whole steps): small → past full size → full size.
  const e = Math.min(1, age / 0.24);
  const scale = e < 0.35 ? 0.6 : e < 0.7 ? st.pop : 1;
  const S = Math.max(1, Math.round(unit * 1.15 * scale * 2) / 2);
  const rise = Math.round((age * 18) / unit) * unit;
  // The last 0.3 s it blinks out (on/off steps) instead of a smooth fade.
  const left = FEEDBACK_LIFE - age;
  if (left < 0.3 && Math.floor(left * 20) % 2 === 0) return;
  const shake = st.shake && age < 0.3 && !reducedMotion() ? (Math.floor(age * 40) % 2 ? 1 : -1) * unit * 2 : 0;
  const bw = big.width * S;
  const bh = big.height * S;
  const sw = small ? small.width * unit : 0;
  const half = Math.max(bw, sw) / 2 + 6;
  let cx = Math.round(Math.max(vp.x + half, Math.min(vp.x + vp.w - half, x)) + shake);
  const noteH = small ? small.height * unit + unit : 0;
  // The bottom of the callout sits on the name-tag line (the hitter's tag is hidden meanwhile).
  let cy = Math.round(Math.max(minY + bh / 2, Math.min(maxY - 20, y - noteH - bh / 2 + bh * 0.15 - rise)));
  // Clear of the HUD (the referee's note, the team panels): slid to the nearer side of the note at
  // the same height if that's clear, else down below whatever HUD box is over it.
  const covers = (x0: number, y0: number) => hitsHud(ctx, x0 - half, y0 - bh / 2, half * 2, bh + noteH);
  if (covers(cx, cy)) {
    const ref = noteSpan(ctx);
    const sides = ref ? [ref.x0 - half - 6, ref.x1 + half + 6].sort((a, b) => Math.abs(a - cx) - Math.abs(b - cx)) : [];
    const side = sides.find((sx) => sx - half >= vp.x && sx + half <= vp.x + vp.w && !covers(sx, cy));
    if (side !== undefined) cx = Math.round(side + shake);
    else cy = Math.round(belowHud(ctx, cx - half, cx + half, cy - bh / 2, 6) + bh / 2);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  // Over another player it goes partly see-through.
  ctx.globalAlpha *= alphaOverPlayers(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 0.6);
  // Pixel sparkles for a Perfect: little plus signs flying out on a grid.
  if (st.sparkle && age < 0.6) {
    const t = age / 0.6;
    const g = unit * 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const r = (bw / 2 + g * 2) * (0.7 + t * 0.8);
      const sx = Math.round((cx + Math.cos(a) * r) / g) * g;
      const sy = Math.round((cy + Math.sin(a) * r * 0.6) / g) * g;
      const arm = t < 0.6 ? 2 : 1;
      ctx.fillStyle = dark;
      ctx.fillRect(sx - g * arm - unit, sy - unit, g * (arm * 2 + 1) + unit * 2, g + unit * 2);
      ctx.fillRect(sx - unit, sy - g * arm - unit, g + unit * 2, g * (arm * 2 + 1) + unit * 2);
      ctx.fillStyle = i % 2 ? '#fff6cc' : st.sparkle;
      ctx.fillRect(sx - g * arm, sy, g * (arm * 2 + 1), g);
      ctx.fillRect(sx, sy - g * arm, g, g * (arm * 2 + 1));
    }
  }
  ctx.drawImage(big, Math.round(cx - bw / 2), Math.round(cy - bh / 2), bw, bh);
  if (small && age > 0.08) ctx.drawImage(small, Math.round(cx - sw / 2), Math.round(cy + bh / 2 + unit), sw, small.height * unit);
  ctx.restore();
}

/** Crisp full-resolution names, turn tags and timing feedback over the scaled-up scene. */
function drawLabels(ctx: CanvasRenderingContext2D, theme: Theme, game: Game, vp: Viewport): void {
  theme0Font = theme.fonts.label;
  labelScale = vp.h < 520 ? 1 : 2;
  const k = vp.w / vp.buf.width;
  // The players' boxes on screen (their sprite from the feet to the top of the head).
  if (vp === lastViewports[0]) clearPlayerBoxes();
  {
    const m = ctx.getTransform();
    for (const p of game.shownPlayers()) {
      const feet = standSpot(game, p);
      const b0 = project(vp.cam, feet);
      const t0 = project(vp.cam, { ...feet, z: feet.z + PERSON_HEIGHT });
      if (!b0 || !t0) continue;
      const hh = (b0.y - t0.y) * k;
      const cx = vp.x + b0.x * k;
      const box = { x: cx - hh * 0.32, y: vp.y + t0.y * k, w: hh * 0.64, h: hh };
      const ax = m.a * box.x + m.e;
      const ay = m.d * box.y + m.f;
      addPlayerBox({ x0: ax, y0: ay, x1: ax + m.a * box.w, y1: ay + m.d * box.h });
    }
  }
  const st = game.engine.peek();
  const c = theme.colors;
  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.w, vp.h);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = theme.fonts.label;
  const floorZ = -game.cfg.physics.tableHeight;
  const minY = vp.y + theme.hudTop + 24;
  const maxY = vp.y + vp.h - theme.hudBottom - 24;
  const fbNow = game.feedback && game.time - game.feedback.time < FEEDBACK_LIFE ? game.feedback : null;
  const shownNow = game.shownPlayers();
  // The hitter as shown now (a team of one moves between the two spots, so it's the team's one player).
  const hitter = (fp: PlayerId): PlayerId => {
    const mates = shownNow.filter((x) => x.team === fp.team);
    return mates.length === 1 ? mates[0] : fp;
  };
  for (const p of shownNow) {
    const who = game.participant(p);
    // The hitter's callout takes the place of their name tag for a moment.
    if (fbNow?.player && fbNow.player.team === p.team && hitter(fbNow.player).side === p.side) continue;
    const head = project(vp.cam, { ...standSpot(game, p), z: floorZ + PERSON_HEIGHT + 0.16 });
    if (!head) continue;
    const sx = vp.x + head.x * k;
    const bounds: [number, number] = [vp.x, vp.x + vp.w];
    const name = (who.master ? '★ ' : '') + who.name + (st.server.team === p.team && st.server.side === p.side ? ' ●' : '');
    const up = game.activePlayer(p.team);
    const mine = !!up && up.side === p.side;
    // Whose turn it is: one bright tag saying what they are about to do.
    const what = st.phase === 'awaitServe' ? 'SERVE' : st.rally?.cupAtRisk ? 'SAVE!' : 'HIT';
    const text = mine ? `${what} · ${name}` : name;
    // A tag that would sit on the referee's note (or a team panel) steps down below it.
    const ph = 6 + 7 * labelScale;
    const pw = pixelTypeWidth(text, labelScale) + 8 + 4 * labelScale;
    const sy = Math.max(belowHud(ctx, sx - pw / 2, sx + pw / 2, minY - ph / 2, 7) + ph / 2, Math.min(maxY, Math.max(minY, vp.y + head.y * k)));
    if (mine) {
      pill(ctx, text, sx, sy, c.activeRing, c.activeText, undefined, bounds);
      const spin = game.heldSpin[p.team];
      const style = game.currentStyle(p.team);
      const extra = [game.selectedStyle[p.team] ? style?.name : null, spin ? SPIN_LABELS[spin.type] : null].filter(Boolean).join(' · ');
      if (extra) pill(ctx, extra, sx, sy + 8 + 7 * labelScale, 'rgba(20,14,10,0.85)', c.activeRing, undefined, bounds);
    } else {
      ctx.globalAlpha = 0.85;
      pill(ctx, text, sx, sy, 'rgba(20,14,10,0.75)', who.nameColor ?? (who.master ? c.master : c.text), undefined, bounds);
      ctx.globalAlpha = 1;
    }
  }
  // "SINK!" popping up from a sunk cup: chunky pixel letters like the hit callouts, about as tall
  // as the old text (3 screen pixels per art pixel), stepping in big, then settling, with sparkles.
  for (const f of game.cupFx) {
    const t = game.time - f.time;
    if (f.kind !== 'sink' || t > 1.0) continue;
    const at = project(vp.cam, { x: f.x, y: f.y, z: game.cfg.physics.cupHeight + 0.1 + t * 0.25 });
    if (!at) continue;
    const img = pixelText('SINK!', '#d8fbff', '#35b6e8', '#062a3a', 10);
    const S = t < 0.06 ? 2 : t < 0.16 ? 4 : 3;
    const cx = Math.round(vp.x + at.x * k);
    const cy = Math.round(Math.max(minY + 20, vp.y + at.y * k));
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    // Pixel sparkles: plus signs flying out on the pixel grid.
    if (t < 0.6) {
      const u = 3;
      for (let n = 0; n < 6; n++) {
        const a = (n / 6) * Math.PI * 2 + 0.4;
        const d = (img.width * S) / 2 + 6 + t * 70;
        const sx = Math.round((cx + Math.cos(a) * d) / u) * u;
        const sy = Math.round((cy + Math.sin(a) * d * 0.55) / u) * u;
        const arm = t < 0.3 ? 2 : 1;
        ctx.fillStyle = '#062a3a';
        ctx.fillRect(sx - u * arm - 1, sy - 1, u * (arm * 2 + 1) + 2, u + 2);
        ctx.fillRect(sx - 1, sy - u * arm - 1, u + 2, u * (arm * 2 + 1) + 2);
        ctx.fillStyle = n % 2 ? '#ffffff' : '#7fe3ff';
        ctx.fillRect(sx - u * arm, sy, u * (arm * 2 + 1), u);
        ctx.fillRect(sx, sy - u * arm, u, u * (arm * 2 + 1));
      }
    }
    ctx.drawImage(img, cx - Math.round((img.width * S) / 2), cy - Math.round((img.height * S) / 2), img.width * S, img.height * S);
    ctx.restore();
  }
  // Timing feedback ("Perfect", "Late"...) popping up over the hitter.
  const fb = game.feedback;
  if (fb && game.time - fb.time < FEEDBACK_LIFE) {
    const p = hitter(fb.player ?? game.activePlayer(fb.team) ?? { team: fb.team, side: 'left' as const });
    // Above the hitter's head, over their name tag.
    const at = project(vp.cam, { ...standSpot(game, p), z: floorZ + PERSON_HEIGHT + 0.16 });
    if (at) drawHitCallout(ctx, theme, fb, game.time - fb.time, vp.x + at.x * k, vp.y + at.y * k, vp, vp.y + 64, maxY);
  }
  // Ball out of view (a sky-high lob): an arrow at the screen edge where it is.
  const ball = game.ball;
  if (ball.status === 'flying') {
    const q = project(vp.cam, ball.pos);
    const bx = q ? vp.x + q.x * k : vp.x + vp.w / 2;
    const by = q ? vp.y + q.y * k : vp.y + vp.h;
    const top = vp.y + theme.hudTop + 6;
    if (!q || by < top || by > vp.y + vp.h || bx < vp.x || bx > vp.x + vp.w) {
      const ax = Math.max(vp.x + 20, Math.min(vp.x + vp.w - 20, bx));
      const below = !!q && by > vp.y + vp.h;
      const ay = below ? vp.y + vp.h - theme.hudBottom - 10 : top + 4;
      const dir = below ? 1 : -1;
      ctx.fillStyle = c.ballOutline;
      ctx.beginPath();
      ctx.moveTo(ax, ay + dir * 12);
      ctx.lineTo(ax - 11, ay - dir * 4);
      ctx.lineTo(ax + 11, ay - dir * 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.ball;
      ctx.beginPath();
      ctx.moveTo(ax, ay + dir * 9);
      ctx.lineTo(ax - 8, ay - dir * 2);
      ctx.lineTo(ax + 8, ay - dir * 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (vp.team === 'B' || lastViewports.length > 1) {
    ctx.font = theme.fonts.label;
    ctx.textAlign = 'center';
    // Split screen: at the foot of the divider (the corners belong to the team panels and key
    // tags, the top middle to the referee). One view: top middle, under the referee's note.
    const others = lastViewports.filter((o) => o !== vp);
    const ink = vp.team === 'A' ? c.teamA : c.teamB;
    if (!others.length) pill(ctx, `Team ${vp.team} view`, vp.x + vp.w / 2, vp.y + theme.hudTop + 52, 'rgba(20,14,10,0.8)', ink);
    else pill(ctx, `Team ${vp.team} view`, others.some((o) => o.x > vp.x) ? vp.x + vp.w - 80 : vp.x + 80, vp.y + vp.h - 25, 'rgba(20,14,10,0.8)', ink);
  }
  ctx.restore();
}

let cupTmpC: HTMLCanvasElement | null = null;
/**
 * Finished cup images (drawn, hardened and outlined), by everything that shapes one: where it lands
 * on screen, its state, the cup look and the outline. A still camera redraws none of them, and a
 * few hundred small canvases cover split screen and the menu's side tables.
 */
type CupImage = { c: HTMLCanvasElement; x0: number; y0: number; w: number; h: number };
const cupImages = new Map<string, CupImage>();
let cupImagesTheme: Theme | null = null;
const CUP_IMAGES_MAX = 160;

/** How a cup moves right now: a jolt when the ball hits it, a tremble while it's at risk, a bounce as it's sunk. */
export interface CupMotion {
  /** Tilt (radians), about the cup's base. */
  rot: number;
  /** Lift (screen pixels, up). */
  lift: number;
  /** Squash and stretch. */
  sx: number;
  sy: number;
  /** Outline color (rgb), when it should stand out. */
  ink?: readonly number[];
}
const STILL: CupMotion = { rot: 0, lift: 0, sx: 1, sy: 1 };

function cupMotion(game: Game, cup: Cup): CupMotion {
  const st = game.engine.peek();
  const risk = st.rally?.cupAtRisk;
  const hit = game.cupFx.find((f) => f.kind === 'hit' && f.team === cup.team && f.cupId === cup.id && game.time - f.time < 0.7);
  let m: CupMotion = STILL;
  if (hit) {
    const t = game.time - hit.time;
    const k = 1 - t / 0.7;
    // Knocked: a sharp tip that rocks back and forth and settles, a little hop, a squash on landing.
    const dir = (cup.id.length + cup.team.charCodeAt(0)) % 2 ? 1 : -1;
    m = {
      rot: dir * 0.32 * k * k * Math.sin(t * 34),
      lift: Math.max(0, Math.sin(Math.min(1, t / 0.22) * Math.PI)) * 5 * k,
      sx: 1 + 0.12 * k * Math.sin(t * 40),
      sy: 1 - 0.12 * k * Math.sin(t * 40),
    };
  }
  if (risk && risk.team === cup.team && risk.cupId === cup.id) {
    // At risk (a save is on): it trembles and its outline flashes red.
    const flash = Math.floor(game.time * 10) % 2 === 0;
    m = { ...m, rot: m.rot + 0.07 * Math.sin(game.time * 52), ink: flash ? [235, 40, 40] : [255, 210, 80] };
  }
  return m;
}

/**
 * A cup as pixel art: drawn on its own small canvas, given hard edges and a one-pixel ink outline
 * (crispLayer), then placed, tilted and squashed by its motion. Each cup outlined on its own keeps
 * the cups in a rack apart.
 */
function drawCupCrisp(h: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, cup: Cup, selected: boolean, time: number, motion: CupMotion = STILL): void {
  const r = cfg.cups.diameter / 2;
  const H = cfg.physics.cupHeight;
  const top = screenEllipse(cam, { x: cup.x, y: cup.y, z: H }, r * (selected ? 1.75 : 1.15));
  const bot = screenEllipse(cam, { x: cup.x, y: cup.y, z: 0 }, r * (selected ? 1.75 : 1.15));
  if (!top || !bot) return drawCup(h, theme, cfg, cam, cup, selected, time);
  const x0 = Math.floor(Math.min(top.x - top.rx, bot.x - bot.rx)) - 3;
  const x1 = Math.ceil(Math.max(top.x + top.rx, bot.x + bot.rx)) + 3;
  // Room above the rim for a stemmed glass's bowl and a splash.
  const y0 = Math.floor(top.y - top.ry - (top.y - bot.y < 0 ? (bot.y - top.y) * 0.6 : 0)) - 4;
  const y1 = Math.ceil(bot.y + bot.ry) + 3;
  const w = x1 - x0;
  const hh = y1 - y0;
  if (w <= 0 || hh <= 0 || w > 400 || hh > 400) return drawCup(h, theme, cfg, cam, cup, selected, time);
  // Small, far cups get a lighter outline (a full one would swamp them); a cup in danger a colored one.
  const outline = motion.ink ? 255 : Math.round(Math.max(60, Math.min(200, (top.rx - 4) * 30)));
  const img = cupImage(theme, cfg, cam, cup, selected, time, top, bot, { x0, y0, w, h: hh }, outline, motion.ink);
  const cupTmp = img.c;
  if (motion === STILL || (!motion.rot && !motion.lift && motion.sx === 1 && motion.sy === 1)) {
    h.drawImage(cupTmp, 0, 0, img.w, img.h, img.x0, img.y0, img.w, img.h);
    return;
  }
  // Moving: about the middle of its base.
  const bx = Math.round(bot.x);
  const by = Math.round(bot.y);
  h.save();
  h.imageSmoothingEnabled = false;
  h.translate(bx, by - motion.lift);
  h.rotate(motion.rot);
  h.scale(motion.sx, motion.sy);
  h.drawImage(cupTmp, 0, 0, img.w, img.h, img.x0 - bx, img.y0 - by, img.w, img.h);
  h.restore();
}

/** A cup's finished image: from the cache when nothing about it changed, else drawn afresh (and kept). */
function cupImage(theme: Theme, cfg: GameConfig, cam: Camera, cup: Cup, selected: boolean, time: number, top: { x: number; y: number; rx: number; ry: number }, bot: { x: number; y: number; rx: number; ry: number }, box: { x0: number; y0: number; w: number; h: number }, outline: number, ink: readonly number[] | undefined): CupImage {
  if (cupImagesTheme !== theme) {
    cupImages.clear();
    cupImagesTheme = theme;
  }
  // The penalty pick's ring pulses, so a selected cup is drawn every frame (in the shared scratch canvas).
  const look = cupLook();
  const q = (v: number) => Math.round(v * 64);
  const key = selected
    ? ''
    : `${q(top.x)},${q(top.y)},${q(top.rx)},${q(top.ry)},${q(bot.x)},${q(bot.y)},${q(bot.rx)},${q(bot.ry)}|${Math.round(cup.x * 1000)},${Math.round(cup.y * 1000)}|${cup.state}|${look.style}|${look.drink}|${cfg.cups.diameter}|${cfg.physics.cupHeight}|${outline}|${ink ? ink.join(',') : ''}`;
  if (key) {
    const hit = cupImages.get(key);
    if (hit) {
      // Most recently used goes to the back (the oldest is dropped first).
      cupImages.delete(key);
      cupImages.set(key, hit);
      return hit;
    }
  }
  // A canvas to draw into: a new one, the oldest cached one when the cache is full, or the scratch one.
  let c: HTMLCanvasElement;
  if (!key) c = cupTmpC ??= document.createElement('canvas');
  else if (cupImages.size >= CUP_IMAGES_MAX) {
    const [oldKey, old] = cupImages.entries().next().value as [string, CupImage];
    cupImages.delete(oldKey);
    c = old.c;
  } else c = document.createElement('canvas');
  if (c.width < box.w || c.height < box.h) {
    c.width = Math.max(c.width, box.w);
    c.height = Math.max(c.height, box.h);
  }
  const t = c.getContext('2d', { willReadFrequently: true })!;
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.clearRect(0, 0, c.width, c.height);
  t.setTransform(1, 0, 0, 1, -box.x0, -box.y0);
  drawCup(t, theme, cfg, cam, cup, selected, time);
  t.setTransform(1, 0, 0, 1, 0, 0);
  crispLayer(t, box.w, box.h, outline, ink);
  const img: CupImage = { c, ...box };
  if (key) cupImages.set(key, img);
  return img;
}

/** A cup in the player's chosen look (render/cups.ts), with the penalty-pick ring when selected. */
function drawCup(h: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, cup: Cup, selected: boolean, time: number): void {
  const r = cfg.cups.diameter / 2;
  const H = cfg.physics.cupHeight;
  drawStyledCup(h, theme, cfg, cam, cup);
  if (selected) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 10);
    ring(h, cam, { x: cup.x, y: cup.y, z: H + 0.005 }, r * (1.3 + pulse * 0.3), theme.colors.penaltyCursor, 2, 28);
  }
}

/** The ball: shaded sphere with an outline, a highlight and (when spinning) a colored streak. */
/** The ball's recent positions (world), for its trail; reset when it stops flying or jumps. */
let trailPts: Vec3[] = [];
let trailGame: Game | null = null;
function recordTrail(game: Game): void {
  const b = game.ball;
  const p = game.ballShown();
  const last = trailPts[trailPts.length - 1];
  if (trailGame !== game || b.status !== 'flying' || (last && Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 0.6)) trailPts = [];
  trailGame = game;
  if (b.status !== 'flying') return;
  if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 0.004) trailPts.push({ ...p });
  if (trailPts.length > 9) trailPts.shift();
}

function drawBall(h: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, pos: Vec3, vel: Vec3, fx: BallEffects, out = false): void {
  const c = project(cam, { ...pos, z: pos.z + cfg.physics.ballRadius });
  if (!c) return;
  const r = Math.max(1.5, cfg.physics.ballRadius * c.scale);
  const ink = theme.colors.ballOutline;
  const cx = Math.round(c.x) + 0.5;
  const cy = Math.round(c.y) + 0.5;
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  // The trail follows where the ball actually was (recent frames), as one smooth streak tapering
  // toward the tail: red when headed off the table, the spin's color when spinning, white when fast.
  const spin = fx.topspin > 0.05 ? theme.colors.spinTop : fx.topspin < -0.05 ? theme.colors.spinBack : Math.abs(fx.sideKick) > 0.01 ? theme.colors.spinSide : null;
  const col = out ? theme.fx.danger : spin ?? (speed > 4.2 ? '#fff6cc' : null);
  if (col && trailPts.length > 1) {
    const pts = trailPts.map((q) => project(cam, { ...q, z: q.z + cfg.physics.ballRadius })).filter((q): q is NonNullable<typeof q> => !!q);
    pts.push({ ...c });
    h.save();
    h.lineCap = 'round';
    h.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const f = i / (pts.length - 1);
      h.globalAlpha = 0.15 + 0.7 * f;
      h.strokeStyle = col;
      h.lineWidth = Math.max(1, r * 1.5 * f);
      h.beginPath();
      h.moveTo(pts[i - 1].x, pts[i - 1].y);
      h.lineTo(pts[i].x, pts[i].y);
      h.stroke();
    }
    h.restore();
  }
  // The ball: a pixel disc with an ink rim, a shaded lower right and a bright shine.
  pixelRing(h, cx, cy, r + 1, r + 1, r + 1, ink);
  pixelRing(h, cx, cy, r, r, r, theme.colors.ball);
  if (r >= 2.5) {
    h.fillStyle = theme.cup.ballShade;
    h.fillRect(Math.round(cx), Math.round(cy + r * 0.3), Math.max(1, Math.round(r * 0.6)), Math.max(1, Math.round(r * 0.5)));
    h.fillRect(Math.round(cx + r * 0.3), Math.round(cy), Math.max(1, Math.round(r * 0.5)), Math.max(1, Math.round(r * 0.6)));
  }
  h.fillStyle = theme.colors.ballShine;
  h.fillRect(Math.round(cx - r * 0.55), Math.round(cy - r * 0.55), Math.max(1, Math.round(r * 0.45)), Math.max(1, Math.round(r * 0.45)));
}
