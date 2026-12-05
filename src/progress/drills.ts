// Training drills: short career challenges against a coach (a CPU built for the
// drill), each scored from the match log as it's played and graded with medals.
// Pure data and rules, no DOM.

import type { CpuLevel, Difficulty } from '../game/ai';
import type { Call, LogEntry, RulesEvent } from '../core/rules';
import type { Stats } from '../core/stats';
import type { TeamId } from '../core/types';
import { drillGear, withLevels, type CareerSave, type CareerUnlock } from './career';

export type DrillId = 'timing' | 'aim' | 'spin' | 'saves';
export type Medal = 'bronze' | 'silver' | 'gold';
export const MEDALS: Medal[] = ['bronze', 'silver', 'gold'];
export const MEDAL_LABELS: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };

export interface Drill {
  id: DrillId;
  name: string;
  /** What the drill trains, in a few words. */
  trains: string;
  /** How it's played and scored. */
  how: string;
  /** Career level it opens at. */
  level: number;
  /** Chances in a run (your hits, the coach's shots, or cup hits on you). */
  chances: number;
  /** The best possible score. */
  max: number;
  /** Score needed for each medal. */
  medals: Record<Medal, number>;
  /** The coach: who they are and how the CPU plays them. */
  coach: { name: string; stats: Stats; cpu: Difficulty; tune?: Partial<CpuLevel> };
  /** Index into the Speed spectrum (0 Relaxed … 12 Masters). */
  speedStep: number;
}

const S = (accuracy: number, power: number, spin: number, serve: number, saves: number): Stats => ({ accuracy, power, spin, serve, saves });

export const DRILLS: Drill[] = [
  {
    id: 'timing',
    name: 'Sweet Spot',
    trains: 'Timing',
    how: 'The coach feeds you steady balls. Time 12 hits: a Perfect scores 2, a Good 1.',
    level: 1,
    chances: 12,
    max: 24,
    medals: { bronze: 10, silver: 15, gold: 20 },
    coach: { name: 'Coach Feed', stats: S(6, 3, 1, 5, 6), cpu: 'medium', tune: { spinRate: 0, cupRate: 0.2, aimJitter: 0.05 } },
    speedStep: 6,
  },
  {
    id: 'aim',
    name: 'Sharpshooter',
    trains: 'Cup aim',
    how: 'Twelve shots at the coach’s cups. A sink scores 3, a cup hit 1. Aim at a cup, then time it.',
    level: 2,
    chances: 12,
    max: 36,
    medals: { bronze: 4, silver: 8, gold: 13 },
    coach: { name: 'Coach Target', stats: S(5, 3, 1, 5, 2), cpu: 'easy', tune: { spinRate: 0, cupRate: 0.1, saveMiss: 0.3 } },
    speedStep: 5,
  },
  {
    id: 'spin',
    name: 'Spin Doctor',
    trains: 'Reading spin',
    how: 'The coach puts spin on every ball. Counter it (hold the opposite spin as you hit) and keep it on the table: 1 point for each, 12 balls.',
    level: 4,
    chances: 12,
    max: 24,
    medals: { bronze: 10, silver: 15, gold: 20 },
    coach: { name: 'Coach Twist', stats: S(6, 5, 10, 6, 5), cpu: 'hard', tune: { spinRate: 1, cupRate: 0.3 } },
    speedStep: 6,
  },
  {
    id: 'saves',
    name: 'Last Line',
    trains: 'Saves',
    how: 'The coach goes after your cups. When one is hit, save it by returning the ball before it settles. Five cup hits.',
    level: 6,
    chances: 5,
    max: 5,
    medals: { bronze: 2, silver: 3, gold: 4 },
    coach: { name: 'Coach Blitz', stats: S(9, 7, 3, 7, 5), cpu: 'hard', tune: { cupRate: 1, spinRate: 0, aimJitter: 0.02 } },
    speedStep: 6,
  },
];

export const drillById = (id: string): Drill | undefined => DRILLS.find((d) => d.id === id);

export function medalFor(d: Drill, score: number): Medal | null {
  for (let i = MEDALS.length - 1; i >= 0; i--) if (score >= d.medals[MEDALS[i]]) return MEDALS[i];
  return null;
}

export interface DrillTally {
  chances: number;
  score: number;
  /** The run is over: every chance used (and the last one settled), or the game ended. */
  done: boolean;
}

const MISS = new Set<Call['kind']>(['tableMiss', 'missPenalty', 'hitOut', 'lowHit', 'ownSideBounce', 'volley', 'wrongTeammate']);
const NO_HIT = new Set<Call['kind']>(['missedReturn', 'doubleBounce']);
const teamOf = (c: Call): TeamId | undefined => c.player?.team ?? c.team;

/** A drill run so far, from the match log (`me` is the player's team). */
export function drillTally(d: Drill, log: readonly LogEntry[], me: TeamId = 'A'): DrillTally {
  let chances = 0;
  let score = 0;
  // A chance of yours that hasn't played out yet.
  let open = false;
  let over = false;
  const full = () => chances >= d.chances;
  for (const e of log) {
    if (e.kind === 'input') {
      const ev = e.data as RulesEvent;
      if (ev.type !== 'hit') continue;
      if (ev.player.team === me) {
        if (d.id === 'saves') continue;
        if (d.id === 'spin' && open) score++;
        // Spin Doctor counts only balls that came with spin on them.
        if (full() || (d.id === 'spin' && ev.counter === undefined)) {
          open = false;
          continue;
        }
        chances++;
        if (d.id === 'spin' && ev.counter) score++;
        if (d.id === 'timing') score += typeof ev.timing === 'number' ? (ev.timing > 0.85 ? 2 : ev.timing > 0.55 ? 1 : 0) : 0;
        open = d.id !== 'timing';
      } else if (open && d.id !== 'saves') {
        // The coach hit it back: your shot was good.
        if (d.id === 'spin') score++;
        open = false;
      }
      continue;
    }
    if (e.kind !== 'call') continue;
    const c = e.data as Call;
    if (c.kind === 'gameOver') over = true;
    const mine = teamOf(c) === me;
    if (d.id === 'saves') {
      if (c.kind === 'cupHit' && c.cup?.team === me) {
        if (!full()) {
          chances++;
          open = true;
        }
      } else if (open && c.kind === 'saveMade' && c.cup?.team === me) {
        score++;
        open = false;
      } else if (open && c.kind !== 'cupHit') open = false;
      continue;
    }
    if (d.id === 'aim') {
      if (open && mine && c.kind === 'sink') score += 3;
      else if (open && mine && c.kind === 'cupHit') score += 1;
      open = false;
      continue;
    }
    if (d.id === 'spin') {
      if (mine && NO_HIT.has(c.kind) && !open && !full()) chances++;
      else if (open && mine && (c.kind === 'sink' || c.kind === 'cupHit' || c.kind === 'goodServe')) {
        score++;
        open = false;
      } else if (open && mine && MISS.has(c.kind)) open = false;
      else if (open && !mine && (c.kind === 'saveMade' || c.kind === 'saveFailed')) {
        score++;
        open = false;
      }
    }
  }
  return { chances, score: Math.min(d.max, score), done: over || (full() && !open) };
}

export interface DrillResult {
  save: CareerSave;
  xp: number;
  levelsGained: number;
  unlocked: CareerUnlock[];
  medal: Medal | null;
  /** The best medal is new (better than before). */
  newMedal: boolean;
  /** A new best score for this drill. */
  best: boolean;
  /** Gear earned with a first gold. */
  gear: string[];
  /** Bonus stat points (a first gold gives 2). */
  points: number;
}

/** XP for reaching each medal the first time. */
export const MEDAL_XP: Record<Medal, number> = { bronze: 40, silver: 60, gold: 100 };

/**
 * A drill run's result: XP for the run (more for a better score), XP for each medal reached for
 * the first time, and on a first gold 2 stat points and the drill's career gear.
 */
export function applyDrillResult(save: CareerSave, d: Drill, score: number): DrillResult {
  const prev = save.drills?.[d.id] ?? -1;
  const was = prev >= 0 ? medalFor(d, prev) : null;
  const medal = medalFor(d, score);
  const wasAt = was ? MEDALS.indexOf(was) : -1;
  const nowAt = medal ? MEDALS.indexOf(medal) : -1;
  let xp = 15 + Math.round((Math.min(d.max, score) / d.max) * 35);
  for (let i = wasAt + 1; i <= nowAt; i++) xp += MEDAL_XP[MEDALS[i]];
  const firstGold = medal === 'gold' && was !== 'gold';
  const gear = firstGold ? drillGear(d.id) : [];
  const points = firstGold ? 2 : 0;
  const next: CareerSave = {
    ...save,
    xp: save.xp + xp,
    drills: { ...save.drills, [d.id]: Math.max(prev, score) },
    bonus: (save.bonus ?? 0) + points,
    gear: gear.length ? [...new Set([...(save.gear ?? []), ...gear])] : save.gear,
  };
  return withLevels(save, next, xp, { medal, newMedal: nowAt > wasAt, best: score > prev, gear, points });
}
