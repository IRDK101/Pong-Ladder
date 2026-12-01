// Life at the other tables in the basement: characters from the game play
// their own matches on the side tables, in the menu's live backdrop and behind a
// match. Each side table runs a looping game worked out from the clock alone
// (no state to keep): two or four players, a ball crossing back and forth with a
// bounce, hitters lunging as they swing, and every rally ending with the ball
// dropping into a cup, which then disappears, until the table re-racks.

import type { Sprite } from '../core/character';
import type { Vec3 } from '../core/physics';
import type { GameConfig } from '../config';
import { buildFormation } from '../core/formation';
import { composeSprite, randomParts } from '../core/sprite';
import type { Theme } from '../theme';
import { project, type Camera } from './camera';
import { disc } from './prims';

type Xf = (p: Vec3) => Vec3;

/** Who can play at the side tables: front and back views of characters. */
export interface SideCastMember {
  front: Sprite;
  back: Sprite | null;
}
let cast: SideCastMember[] = [];
/** Use these characters at the side tables (the game's own characters); empty uses made-up people. */
export function setSideCast(list: SideCastMember[]): void {
  cast = list.filter((m) => m.front && m.front.w > 0);
}
let stand: SideCastMember[] | null = null;
function standIns(): SideCastMember[] {
  if (stand) return stand;
  let seed = 4242;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  stand = Array.from({ length: 10 }, () => {
    const parts = randomParts(rng);
    return { front: composeSprite(parts), back: composeSprite(parts, 'back') };
  });
  return stand;
}

const PERSON_HEIGHT = 1.45;
/** Seconds from one hit to the next. */
const SHOT = 1.05;
/** Cups a side loses before the table re-racks. */
const LOSSES_PER_GAME = 5;

interface Rally {
  start: number;
  /** Shots in the rally; the last one is sunk. */
  shots: number;
  /** The side that serves (hits first): 0 = the low-x end, 1 = the high-x end. */
  server: 0 | 1;
  /** The cup the last shot sinks (on the side that didn't hit it). */
  cupId: string;
}
interface Schedule {
  rallies: Rally[];
  length: number;
  doubles: boolean;
  people: number[];
}

const schedules = new Map<string, Schedule>();
function schedule(key: string, cfg: GameConfig): Schedule {
  let s = schedules.get(key);
  if (s) return s;
  let seed = 7;
  for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const left: Record<0 | 1, string[]> = { 0: buildFormation(cfg, 'A').map((c) => c.id), 1: buildFormation(cfg, 'B').map((c) => c.id) };
  const lost: Record<0 | 1, number> = { 0: 0, 1: 0 };
  const rallies: Rally[] = [];
  let t = 0.6;
  let server: 0 | 1 = rng() < 0.5 ? 0 : 1;
  while (lost[0] < LOSSES_PER_GAME && lost[1] < LOSSES_PER_GAME) {
    const shots = 2 + Math.floor(rng() * 6);
    // The last shot is hit by the server on odd counts, by the receiver on even ones; it sinks on the other side.
    const lastHitter = (shots % 2 === 1 ? server : 1 - server) as 0 | 1;
    const victim = (1 - lastHitter) as 0 | 1;
    const pool = left[victim];
    const cupId = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    lost[victim]++;
    rallies.push({ start: t, shots, server, cupId });
    t += shots * SHOT + 1.4;
    server = victim;
  }
  const n = 10;
  s = { rallies, length: t + 1.5, doubles: rng() < 0.5, people: [0, 1, 2, 3].map(() => Math.floor(rng() * n)) };
  schedules.set(key, s);
  return s;
}

/** Cups sunk so far at this side table (to leave out when drawing its rack). */
export function sideGameSunk(key: string, cfg: GameConfig, time: number): Set<string> {
  const s = schedule(key, cfg);
  const t = (time + offsetOf(key)) % s.length;
  const out = new Set<string>();
  for (const r of s.rallies) if (t > r.start + r.shots * SHOT) out.add(`${teamOf(r, s)}:${r.cupId}`);
  return out;
}
function teamOf(r: Rally, _s: Schedule): 'A' | 'B' {
  const lastHitter = r.shots % 2 === 1 ? r.server : 1 - r.server;
  return lastHitter === 0 ? 'B' : 'A';
}
function offsetOf(key: string): number {
  let h = 0;
  for (const ch of key) h = (h * 17 + ch.charCodeAt(0)) % 997;
  return h * 0.37;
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
 * Draw one side table's players and ball. `part` 'far' draws the people at the end away from the
 * camera (call before the table), 'near' the rest and the ball (after the table).
 */
export function drawSideGame(b: CanvasRenderingContext2D, theme: Theme, cfg: GameConfig, cam: Camera, key: string, place: Xf, time: number, part: 'far' | 'near'): void {
  const s = schedule(key, cfg);
  const people = cast.length >= 2 ? cast : standIns();
  const { length: L, width: W } = cfg.table;
  const floorZ = -cfg.physics.tableHeight;
  const t = (time + offsetOf(key)) % s.length;
  // The rally in play (or the pause after it).
  const r = s.rallies.find((x) => t >= x.start && t < x.start + x.shots * SHOT + 1.4) ?? null;
  const u = r ? (t - r.start) / SHOT : -1;
  const shot = r && u >= 0 && u < r.shots ? Math.floor(u) : -1;
  const hitter = shot >= 0 ? ((shot % 2 === 0 ? r!.server : 1 - r!.server) as 0 | 1) : -1;
  const into = shot >= 0 ? u - shot : 0;
  const depthOf = (p: Vec3) => {
    const w = place(p);
    return (w.x - cam.eye.x) * cam.f.x + (w.y - cam.eye.y) * cam.f.y + (w.z - cam.eye.z) * cam.f.z;
  };
  const center = depthOf({ x: L / 2, y: W / 2, z: 0 });
  // Players: one or two at each end.
  const spots: { end: 0 | 1; y: number; who: number }[] = [];
  const ys = s.doubles ? [W * 0.22, W * 0.78] : [W / 2];
  ys.forEach((y, k) => {
    spots.push({ end: 0, y, who: s.people[k] });
    spots.push({ end: 1, y, who: s.people[2 + k] });
  });
  for (const sp of spots) {
    const feet = { x: sp.end === 0 ? -0.42 : L + 0.42, y: sp.y, z: floorZ };
    const far = depthOf(feet) > center;
    if ((part === 'far') !== far) continue;
    const m = people[sp.who % people.length];
    const sprite = far ? m.front : (m.back ?? m.front);
    const wf = place(feet);
    const base = project(cam, wf);
    const head = project(cam, { ...wf, z: wf.z + PERSON_HEIGHT });
    if (!base || !head) continue;
    const hgt = base.y - head.y;
    if (hgt < 3) continue;
    disc(b, cam, { ...wf, z: wf.z + 0.002 }, 0.22, theme.room.personShadow, 12);
    // The hitter lunges at the hit and springs back; everyone else bobs a little.
    const swing = hitter === sp.end && into < 0.35 ? Math.sin((into / 0.35) * Math.PI) : 0;
    const bob = Math.round(Math.sin(time * 3 + sp.who) * hgt * 0.01);
    const w0 = (hgt * sprite.w) / sprite.h;
    b.save();
    b.imageSmoothingEnabled = false;
    b.translate(Math.round(base.x), Math.round(base.y) + bob);
    b.rotate((sp.end === 0 ? 1 : -1) * swing * 0.14 * (far ? 1 : -1));
    b.scale(1 + swing * 0.05, 1 - swing * 0.04);
    b.drawImage(bitmap(sprite), Math.round(-w0 / 2), Math.round(-hgt), Math.round(w0), Math.round(hgt));
    b.restore();
  }
  if (part === 'far' || !r || shot < 0) return;
  // The ball: from the hitter's end to the other, bouncing once on the far half; the last shot drops into a cup.
  const from = hitter === 0 ? -0.1 : L + 0.1;
  const last = shot === r.shots - 1;
  let tx = hitter === 0 ? L + 0.1 : -0.1;
  let ty = W / 2 + Math.sin(shot * 2.3 + r.start) * W * 0.25;
  if (last) {
    const team = teamOf(r, s);
    const cup = buildFormation(cfg, team).find((c) => c.id === r.cupId);
    if (cup) {
      tx = cup.x;
      ty = cup.y;
    }
  }
  const fy = W / 2 + Math.sin((shot - 1) * 2.3 + r.start) * W * 0.25;
  const x = from + (tx - from) * into;
  const y = fy + (ty - fy) * into;
  const bounceAt = 0.55;
  let z: number;
  if (last) z = 0.32 + (cfg.physics.cupHeight - 0.32) * into + Math.sin(into * Math.PI) * 0.35;
  else if (into < bounceAt) {
    const k = into / bounceAt;
    z = 0.3 * (1 - k) + Math.sin(k * Math.PI) * 0.28;
  } else {
    const k = (into - bounceAt) / (1 - bounceAt);
    z = 0.3 * k + Math.sin(k * Math.PI) * 0.32;
  }
  const p = project(cam, place({ x, y, z: z + cfg.physics.ballRadius }));
  if (!p) return;
  const rad = Math.max(1, cfg.physics.ballRadius * p.scale);
  b.fillStyle = theme.colors.ballOutline;
  b.fillRect(Math.round(p.x - rad) - 1, Math.round(p.y - rad) - 1, Math.round(rad * 2) + 2, Math.round(rad * 2) + 2);
  b.fillStyle = theme.colors.ball;
  b.fillRect(Math.round(p.x - rad), Math.round(p.y - rad), Math.round(rad * 2), Math.round(rad * 2));
}
