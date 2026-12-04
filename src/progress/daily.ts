// The daily challenge: one setup a day, the same for everyone (the CPU's skill, the rack, the
// speed, the table and where it stands), scored so a quicker, cleaner win counts for more. A day
// runs midnight to midnight Eastern time (the school's), so it turns over at night for everyone
// there. Pure functions: the menu, the match and the leaderboard use them.

import type { TableDesign } from '../config';
import type { Formation } from '../core/types';
import type { Difficulty } from '../game/ai';

export interface DailySetup {
  /** The day, as YYYY-MM-DD. */
  day: string;
  /** A short name for today's challenge. */
  name: string;
  cpu: Difficulty;
  formation: Formation;
  /** A Speed level's label (see SPEED_STEPS). */
  speed: 'Normal' | 'Fast' | 'Extreme';
  design: TableDesign;
  moon: boolean;
  spot: 'landing' | 'crater';
}

/** Today's day (YYYY-MM-DD, Eastern time; UTC where the browser can't tell). */
let eastern: Intl.DateTimeFormat | null = null;
export function dayKey(d: Date = new Date()): string {
  try {
    eastern ??= new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
    const s = eastern.format(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  } catch {
    /* no time zone data */
  }
  return d.toISOString().slice(0, 10);
}

/** A small seeded random source from a string (the same string, the same numbers). */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let s = (h >>> 0) % 2147483646 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const DESIGNS: TableDesign[] = ['plain', 'saints', 'spirits', 'chain', 'goofy', 'gummy', 'pitch', 'larks', 'deco', 'retro', 'scribble', 'cans'];

/** The challenge for a day. */
export function dailySetup(day: string = dayKey()): DailySetup {
  const r = seeded(`pong-daily:${day}`);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];
  // Mostly a hard CPU, now and then the master (or a breather).
  const cpu = pick<Difficulty>(['medium', 'hard', 'hard', 'hard', 'master', 'master']);
  const formation = pick<Formation>(['tree', 'tree', 'shrub']);
  const speed = pick<DailySetup['speed']>(['Normal', 'Fast', 'Fast', 'Extreme']);
  const design = pick(DESIGNS);
  const moon = r() < 0.25;
  const spot = r() < 0.5 ? 'landing' : 'crater';
  const name = moon ? (spot === 'crater' ? 'Crater Classic' : 'Moonshot') : speed === 'Extreme' ? 'Speed Trap' : cpu === 'master' ? 'Master Class' : formation === 'shrub' ? 'Shrub Scramble' : speed === 'Fast' ? 'Quick Draw' : 'Basement Duel';
  return { day, name, cpu, formation, speed, design, moon, spot };
}

/** What a day's challenge is, in a few words ("Hard CPU · Tree · Fast · Moon"). */
export function dailyLine(s: DailySetup): string {
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  return [`${cap(s.cpu)} CPU`, cap(s.formation), s.speed, s.moon ? (s.spot === 'crater' ? 'Moon crater' : 'Moon') : null].filter(Boolean).join(' · ');
}

/**
 * A game's score. A win is worth 1000, plus 100 for each of your cups still standing and up to 300
 * for a quick game (a point a second under five minutes). A loss scores up to 500 for the share of
 * their cups you sank, so every game counts for something.
 */
export function dailyScore(r: { won: boolean; myCupsLeft: number; theirCupsLeft: number; cups: number; secs: number }): number {
  if (r.won) return 1000 + Math.max(0, Math.round(r.myCupsLeft)) * 100 + Math.max(0, Math.round(300 - r.secs));
  const cups = Math.max(1, r.cups);
  return Math.round((Math.max(0, cups - r.theirCupsLeft) / cups) * 500);
}

/** A player's day so far: their best score, whether they've won, and how many tries. */
export interface DailyBest {
  day: string;
  score: number;
  won: boolean;
  tries: number;
}

/** After a game: today's best so far (a new day starts afresh). */
export function nextDailyBest(prev: DailyBest | null | undefined, day: string, score: number, won: boolean): DailyBest {
  const same = prev && prev.day === day ? prev : null;
  const better = !same || score > same.score;
  return { day, score: better ? score : same!.score, won: better ? won : same!.won, tries: (same?.tries ?? 0) + 1 };
}

/** Read a saved best (anything malformed is ignored). */
export function cleanDailyBest(v: unknown): DailyBest | null {
  const o = v as Partial<DailyBest> | null;
  if (!o || typeof o !== 'object' || typeof o.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.day)) return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0);
  return { day: o.day, score: Math.min(5000, n(o.score)), won: o.won === true, tries: n(o.tries) };
}

/** Today's opponent: the same pick from the same pool on every device (sorted by id, then a seeded draw). */
export function dailyOpponent<T extends { id: string }>(pool: readonly T[], day: string): T | null {
  if (!pool.length) return null;
  const sorted = [...pool].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted[Math.floor(seeded(`pong-daily-opp:${day}`)() * sorted.length) % sorted.length];
}
