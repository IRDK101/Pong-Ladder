// Life at the other tables in the basement: at each side table one of the
// game's characters plays at the far end (the end you can see; their opponent
// would be hidden by the table anyway). They move like the players in a match:
// shuffling side to side after the ball, sinking into a ready crouch, snapping
// into a lunge with their paddle at the hit, springing back, now and then
// diving for a save or hopping after a sink. It is all worked out from the clock
// (no state), so it costs nothing to keep. No character appears twice on
// screen: side tables skip whoever is playing the match and each other.

import type { Sprite } from '../core/character';
import type { Vec3 } from '../core/physics';
import type { GameConfig } from '../config';
import { composeSprite, matchSprite, randomParts } from '../core/sprite';
import type { Theme } from '../theme';
import { project, type Camera } from './camera';
import { drawHeldPaddle } from './paddle';
import { drawFigure, idOf } from './crisp';
import { disc } from './prims';

type Xf = (p: Vec3) => Vec3;

/** Who can play at the side tables: a character's name (to keep everyone on screen different) and front view. */
export interface SideCastMember {
  name: string;
  front: Sprite;
}
let cast: SideCastMember[] = [];
/** Use these characters at the side tables (the game's own characters); empty uses made-up people. */
export function setSideCast(list: SideCastMember[]): void {
  cast = list.filter((m) => m.front && m.front.w > 0);
}
let busy = new Set<string>();
/** Names already on screen (the match's players): the side tables pick others. */
export function setSideBusy(names: string[]): void {
  if (names.length === busy.size && names.every((n) => busy.has(n))) return;
  busy = new Set(names);
}
let stand: SideCastMember[] | null = null;
function standIns(): SideCastMember[] {
  if (stand) return stand;
  let seed = 4242;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  stand = Array.from({ length: 8 }, (_, i) => ({ name: `__extra${i}`, front: composeSprite(randomParts(rng)) }));
  return stand;
}

const PERSON_HEIGHT = 1.45;
/** One of their shots every CYCLE seconds (the opponent's shot is in between). */
const CYCLE = 2.3;

function hashOf(key: string): number {
  let h = 7;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h;
}

/** The pose at time t: like a match player's hitPose, plus a side shuffle and the odd dive or hop. */
function poseAt(t: number, seed: number): { crouch: number; lunge: number; stretch: number; shift: number; hop: number; dir: number } {
  const n = Math.floor(t / CYCLE);
  const u = t - n * CYCLE;
  // Per shot: which way the ball comes (left / right of them), and whether it's a dive or a celebration.
  const r = Math.abs(Math.sin((n + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  const dir = r < 0.5 ? -1 : 1;
  const dive = r > 0.86;
  const cheer = r > 0.78 && r <= 0.86;
  let crouch = 0;
  let lunge = 0;
  let stretch = 0;
  let hop = 0;
  // The shuffle: they slide toward where the ball will come, then drift back to the middle.
  const reach = dive ? 0.42 : 0.22;
  let shift = 0;
  if (u < 0.9) shift = dir * reach * Math.sin((u / 0.9) * Math.PI * 0.5);
  else if (u < 1.9) shift = dir * reach;
  else shift = dir * reach * (1 - (u - 1.9) / (CYCLE - 1.9));
  if (u >= 0.85 && u < 1.25) crouch = Math.sin(((u - 0.85) / 0.4) * Math.PI * 0.5);
  else if (u >= 1.25 && u < 1.45) {
    const k = (u - 1.25) / 0.2;
    crouch = 1 - k;
    lunge = Math.sin(k * Math.PI * 0.5) * (dive ? 1.6 : 1);
    stretch = lunge;
  } else if (u >= 1.45 && u < 1.95) {
    const k = (u - 1.45) / 0.5;
    // A springy recovery: overshoots a little back, then settles.
    lunge = (dive ? 1.6 : 1) * Math.cos(k * Math.PI * 1.5) * (1 - k);
    stretch = Math.max(0, lunge) * 0.5;
  }
  if (cheer && u >= 1.95) hop = Math.abs(Math.sin(((u - 1.95) / (CYCLE - 1.95)) * Math.PI * 2));
  return { crouch, lunge, stretch, shift, hop, dir };
}

const bitmaps = new WeakMap<Sprite, HTMLCanvasElement>();
function bitmap(s: Sprite): HTMLCanvasElement {
  let c = bitmaps.get(s);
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
    bitmaps.set(s, c);
  }
  return c;
}

/**
 * Draw the player at one side table (`slot`: this table's place among the side tables, so each picks
 * a different character). Call it before drawing the table: they stand at its far end.
 */
export function drawSideGame(b: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, key: string, slot: number, place: Xf, time: number): void {
  const pool = (cast.length ? cast : standIns()).filter((m) => !busy.has(m.name));
  const people = pool.length ? pool : standIns();
  const m = people[(hashOf(key) + slot) % people.length];
  // Nobody twice: with a single spare character only the first side table gets a player.
  if (slot > 0 && people.length < 2) return;
  const { length: L, width: W } = cfg.table;
  const floorZ = -cfg.physics.tableHeight;
  const depthOf = (p: Vec3) => {
    const w = place(p);
    return (w.x - cam.eye.x) * cam.f.x + (w.y - cam.eye.y) * cam.f.y + (w.z - cam.eye.z) * cam.f.z;
  };
  // The far end, seen over the table.
  const farHigh = depthOf({ x: L + 0.45, y: W / 2, z: floorZ }) > depthOf({ x: -0.45, y: W / 2, z: floorZ });
  const q = (v: number, k = 24) => Math.round(v * k) / k;
  const p0 = poseAt(time + hashOf(key) * 0.37, hashOf(key));
  // Where they stand first (their size on screen sets how fine the pose steps need to be).
  const shift = q(p0.shift, 60);
  const feetAt = { x: farHigh ? L + 0.45 : -0.45, y: W / 2 + shift * (farHigh ? 1 : -1), z: floorZ };
  const b0 = project(cam, place(feetAt));
  const h0 = project(cam, { ...place(feetAt), z: place(feetAt).z + PERSON_HEIGHT });
  // Pose steps of about a pixel at this size (finer ones look the same and only defeat the figure
  // cache in crisp.ts drawFigure, which then redraws them every frame).
  const k = b0 && h0 ? Math.max(4, Math.min(24, Math.round((b0.y - h0.y) * 0.09))) : 24;
  const pose = { ...p0, crouch: q(p0.crouch, k), lunge: q(p0.lunge, k), stretch: q(p0.stretch, k), hop: q(p0.hop, k), shift };
  const feetLocal = { x: farHigh ? L + 0.45 : -0.45, y: W / 2 + pose.shift * (farHigh ? 1 : -1), z: floorZ };
  const wf = place(feetLocal);
  const base = project(cam, wf);
  const head = project(cam, { ...wf, z: wf.z + PERSON_HEIGHT });
  if (!base || !head) return;
  const hgt = base.y - head.y;
  if (hgt < 3) return;
  disc(b, cam, { ...wf, z: wf.z + 0.002 }, 0.22, theme.room.personShadow, 12);
  const ms = matchSprite(m.front);
  const sprite = ms ? ms.bare : m.front;
  // Which way their lunge goes on screen: toward the side the ball comes.
  const side = project(cam, place({ ...feetLocal, y: feetLocal.y + 0.3 * pose.dir * (farHigh ? 1 : -1) }));
  const dir = side ? Math.sign(side.x - base.x) || 1 : pose.dir;
  const w0 = (hgt * sprite.w) / sprite.h;
  const sy = 1 - 0.07 * pose.crouch + 0.06 * pose.stretch;
  const sx = 1 + 0.06 * pose.crouch - 0.04 * pose.stretch + 0.05 * Math.max(0, pose.lunge);
  // Finished like the match players (crisp.ts): pixel grid, lit and shaded sides, ink outline.
  const reach = w0 * 0.9 + hgt * 0.4;
  const swing = q(0.3 - 0.7 * pose.crouch + 1.3 * Math.max(0, pose.lunge) + pose.hop * 1.2, Math.max(6, Math.min(40, k * 1.5)));
  const fkey = `s${idOf(sprite)}:${Math.round(hgt)}:${dir}:${pose.crouch}:${pose.lunge}:${pose.stretch}:${pose.hop}:${swing}`;
  drawFigure(b, base.x, base.y, reach, reach, hgt * 1.45, hgt * 0.1, (x) => {
    x.translate(Math.round(dir * pose.lunge * hgt * 0.08), Math.round(pose.crouch * hgt * 0.02 - pose.hop * hgt * 0.12));
    x.rotate(dir * pose.lunge * 0.11);
    x.scale(sx, sy);
    x.drawImage(bitmap(sprite), Math.round(-w0 / 2), Math.round(-hgt), Math.round(w0), Math.round(hgt));
    if (ms) {
      const unit = w0 / sprite.w;
      drawHeldPaddle(x, -w0 / 2 + ms.hand.x * unit, -hgt + ms.hand.y * (hgt / sprite.h), unit, ms.hand.side, swing, false);
    }
  }, fkey);
}
