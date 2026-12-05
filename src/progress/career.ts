// Road to Masters: the career mode's foundation. Pure data and rules, no DOM.
//
// A career is one save per player (kept in their private progress record, so it
// follows their profile). It has its own character, made at the start, who
// begins with 1 in every stat; each career level gives stat points to spend.
// Career XP comes from matches against a ladder of CPU opponents: the game's
// own characters, weakest (by stat total) first and the Masters at the top,
// beaten in order. Each rung is a sharper CPU and a faster ball; beating a
// character unlocks them as a teammate. Levels also unlock tables, cups, drinks
// and settings to use in career matches (free play keeps everything open).

import type { Character, SpriteParts } from '../core/character';
import { STAT_KEYS, STAT_MAX, type StatKey, type Stats } from '../core/stats';
import type { Difficulty } from '../game/ai';
import { DEFAULT_HIT_STYLES, DEFAULT_SERVE_STYLES } from '../core/styles';
import { packChar, unpackChar, type PackedChar } from '../net/online';

export const CAREER_TITLE = 'Road to Masters';

export interface CareerSave {
  v: 1;
  startedAt: string;
  /** The career character (its stats are worked out from `spent`). */
  char: PackedChar;
  xp: number;
  /** Stat points put into each stat (every stat starts at 1). */
  spent: Record<StatKey, number>;
  /** How many ladder opponents have been beaten. */
  beaten: number;
  /** The characters beaten (by id): each one is unlocked as a teammate. */
  beatenIds: string[];
  /** The tutorial match was played or skipped (new careers start with it). */
  tutorialDone?: boolean;
  /** The teammate picked for 2v2 career matches (a beaten character's id); none plays 1v1. */
  mate?: string;
  played: number;
  won: number;
  /** Chapters finished (boss beaten, rewards given), counted from the first. */
  chapters?: number;
  /** Extra stat points, from chapter bosses and drill golds. */
  bonus?: number;
  /** Each training drill's best score (see progress/drills.ts). */
  drills?: Record<string, number>;
  /** Career gear earned (ids from CAREER_GEAR). */
  gear?: string[];
  /** The career gear the career character has on. */
  wear?: CareerWear;
}

/** What the career character wears: one of each kind of career gear, or none. */
export interface CareerWear {
  spriteItem: string | null;
  nameColor: string | null;
  celebration: string | null;
}

/** Stat points each new career level gives. */
export const POINTS_PER_LEVEL = 2;

/** XP to go from `level` to the next: 100, 150, 200... */
export function levelSpan(level: number): number {
  return 100 + 50 * (level - 1);
}

export function careerLevel(xp: number): { level: number; into: number; span: number } {
  let level = 1;
  let left = Math.max(0, xp);
  while (left >= levelSpan(level)) {
    left -= levelSpan(level);
    level++;
  }
  return { level, into: left, span: levelSpan(level) };
}

export function careerStats(save: CareerSave): Stats {
  const out = {} as Stats;
  for (const k of STAT_KEYS) out[k] = Math.min(STAT_MAX, 1 + Math.max(0, save.spent[k] ?? 0));
  return out;
}

export function pointsLeft(save: CareerSave): number {
  const earned = (careerLevel(save.xp).level - 1) * POINTS_PER_LEVEL + (save.bonus ?? 0);
  const used = STAT_KEYS.reduce((a, k) => a + (save.spent[k] ?? 0), 0);
  return Math.max(0, earned - used);
}

/** Put one point into a stat (if there's a point to spend and the stat isn't maxed). */
export function spendPoint(save: CareerSave, k: StatKey): CareerSave {
  if (pointsLeft(save) <= 0 || careerStats(save)[k] >= STAT_MAX) return save;
  return { ...save, spent: { ...save.spent, [k]: (save.spent[k] ?? 0) + 1 } };
}

/** The career character, ready to play: its look from the save, its stats from the points spent. */
export function careerCharacter(save: CareerSave): Character | null {
  const c = unpackChar(save.char);
  if (!c) return null;
  const w = save.wear;
  const cosmetics = { ...c.cosmetics, badges: [], spriteItem: w?.spriteItem ?? null, nameColor: w?.nameColor ?? null, celebration: w?.celebration ?? null };
  return { ...c, stats: careerStats(save), master: false, cosmetics };
}

export function newCareer(char: Character, now = new Date()): CareerSave {
  const spent = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) spent[k] = 0;
  const c: Character = { ...structuredClone(char), stats: careerStats({ spent } as CareerSave), master: false, passives: [] };
  return { v: 1, startedAt: now.toISOString(), char: packChar(c), xp: 0, spent, beaten: 0, beatenIds: [], tutorialDone: false, played: 0, won: 0, chapters: 0, bonus: 0, drills: {}, gear: [], wear: { spriteItem: null, nameColor: null, celebration: null } };
}

/** Replace the career character's look and name (stats stay the career's). */
export function withLook(save: CareerSave, char: Character): CareerSave {
  return { ...save, char: packChar({ ...structuredClone(char), stats: careerStats(save), master: false, passives: [] }) };
}

/** A saved career, checked into shape (null if it isn't one). */
export function cleanCareer(raw: unknown): CareerSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CareerSave>;
  if (!r.char || !unpackChar(r.char)) return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  const spent = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) spent[k] = Math.min(STAT_MAX - 1, num(r.spent?.[k]));
  // Saved online, an empty list can come back missing; ids are kept unique.
  let ids = Array.isArray(r.beatenIds) ? [...new Set(r.beatenIds.filter((x): x is string => typeof x === 'string'))].slice(0, 500) : [];
  // 2.20 saves only counted wins against the stand-in ladder: those become its first ids.
  if (!Array.isArray(r.beatenIds) && num(r.beaten) > 0) ids = Array.from({ length: Math.min(LADDER.length, num(r.beaten)) }, (_, i) => `career-opp-${i}`);
  const mate = typeof r.mate === 'string' && ids.includes(r.mate) ? r.mate : undefined;
  const gear = Array.isArray(r.gear) ? [...new Set(r.gear.filter((x): x is string => typeof x === 'string' && GEAR_IDS.has(x)))] : [];
  const drills: Record<string, number> = {};
  if (r.drills && typeof r.drills === 'object') for (const [k, v] of Object.entries(r.drills)) if (typeof v === 'number' && Number.isFinite(v)) drills[k] = Math.max(0, Math.min(1000, v));
  const worn = (kind: GearKind, v: unknown) => (typeof v === 'string' && gear.includes(v) && GEAR.get(v)?.kind === kind ? v : null);
  const wear: CareerWear = { spriteItem: worn('spriteItem', r.wear?.spriteItem), nameColor: worn('nameColor', r.wear?.nameColor), celebration: worn('celebration', r.wear?.celebration) };
  return {
    v: 1,
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : new Date().toISOString(),
    char: r.char,
    xp: num(r.xp),
    spent,
    beaten: Math.max(ids.length, num(r.beaten)),
    beatenIds: ids,
    tutorialDone: r.tutorialDone === true || num(r.played) > 0,
    played: num(r.played),
    won: num(r.won),
    ...(mate ? { mate } : {}),
    chapters: Math.min(50, num(r.chapters)),
    bonus: Math.min(200, num(r.bonus)),
    drills,
    gear,
    wear,
  };
}

// ------------------------------------------------------------------ unlocks

export type UnlockKind = 'table' | 'cup' | 'drink' | 'setting';
export interface CareerUnlock {
  level: number;
  kind: UnlockKind;
  /** Table design id, cup style id, drink id, or setting name. */
  id: string;
  name: string;
}

/** What each career level unlocks. Level 1 starts with the plain table, clear cups, water and the Zetement. */
export const CAREER_UNLOCKS: CareerUnlock[] = [
  { level: 1, kind: 'table', id: 'plain', name: 'Plain table' },
  { level: 1, kind: 'cup', id: 'clear', name: 'Clear plastic cups' },
  { level: 1, kind: 'drink', id: 'water', name: 'Water' },
  { level: 1, kind: 'setting', id: 'Zetement', name: 'The Zetement' },
  { level: 2, kind: 'cup', id: 'redSolo', name: 'Red party cups' },
  { level: 3, kind: 'drink', id: 'beer', name: 'Lager' },
  { level: 4, kind: 'table', id: 'saints', name: 'Saints table' },
  { level: 5, kind: 'cup', id: 'blueSolo', name: 'Blue party cups' },
  { level: 6, kind: 'drink', id: 'stout', name: 'Stout' },
  { level: 7, kind: 'table', id: 'spirits', name: 'Night sky table' },
  { level: 8, kind: 'cup', id: 'wine', name: 'Wine glasses' },
  { level: 9, kind: 'drink', id: 'redWine', name: 'Red wine' },
  { level: 10, kind: 'table', id: 'chain', name: 'Chain table' },
  { level: 11, kind: 'table', id: 'goofy', name: 'Get Goofy table' },
  { level: 12, kind: 'setting', id: 'Moon', name: 'The Moon' },
  { level: 13, kind: 'table', id: 'gummy', name: 'Gummy table' },
  { level: 14, kind: 'table', id: 'pitch', name: 'Pitch table' },
  { level: 15, kind: 'table', id: 'larks', name: 'Larks table' },
  { level: 16, kind: 'table', id: 'deco', name: 'Art deco table' },
  { level: 17, kind: 'table', id: 'retro', name: 'Retro logo table' },
  { level: 18, kind: 'table', id: 'scribble', name: 'Scribble table' },
  { level: 19, kind: 'table', id: 'cans', name: 'Pop-art cans table' },
];

export function careerUnlocked(save: CareerSave | null, kind: UnlockKind, id: string): boolean {
  if (!save) return false;
  const lv = careerLevel(save.xp).level;
  return CAREER_UNLOCKS.some((u) => u.kind === kind && u.id === id && u.level <= lv);
}

/** The next thing to unlock, if any. */
export function nextUnlock(save: CareerSave): CareerUnlock | null {
  const lv = careerLevel(save.xp).level;
  return CAREER_UNLOCKS.find((u) => u.level > lv) ?? null;
}

// ------------------------------------------------------------------ the ladder

export interface Opponent {
  name: string;
  /** A short description for the ladder. */
  blurb: string;
  stats: Stats;
  cpu: Difficulty;
  parts: Partial<SpriteParts>;
}

const S = (accuracy: number, power: number, spin: number, serve: number, saves: number): Stats => ({ accuracy, power, spin, serve, saves });

/** Stand-in opponents, for when the character collection hasn't loaded (or is empty). */
export const LADDER: Opponent[] = [
  { name: 'Freshman Fred', blurb: 'First night in the basement', stats: S(2, 1, 1, 2, 1), cpu: 'noob', parts: { skin: 1, hairStyle: 1, hairColor: 3, shirtStyle: 0, shirtColor: 1, build: 7 } },
  { name: 'Lefty Lou', blurb: 'Only uses one hand', stats: S(2, 3, 2, 2, 2), cpu: 'noob', parts: { skin: 3, hairStyle: 6, hairColor: 0, shirtStyle: 2, shirtColor: 3, build: 1 } },
  { name: 'Pledge Pat', blurb: 'Eager, wild, loud', stats: S(3, 3, 2, 3, 3), cpu: 'easy', parts: { skin: 0, hairStyle: 8, hairColor: 5, shirtStyle: 7, shirtColor: 0, build: 5 } },
  { name: 'Coach Kim', blurb: 'Plays the percentages', stats: S(4, 3, 3, 4, 3), cpu: 'easy', parts: { skin: 2, hairStyle: 9, hairColor: 1, shirtStyle: 4, shirtColor: 2, headwear: 2, build: 6 } },
  { name: 'Big Benny', blurb: 'Hits it hard and flat', stats: S(3, 6, 3, 4, 4), cpu: 'medium', parts: { skin: 4, hairStyle: 0, shirtStyle: 1, shirtColor: 7, build: 13 } },
  { name: 'Spinmaster Sal', blurb: 'Nothing comes back straight', stats: S(4, 4, 7, 4, 4), cpu: 'medium', parts: { skin: 5, hairStyle: 12, hairColor: 6, shirtStyle: 11, shirtColor: 4, build: 0 } },
  { name: 'Steady Eddie', blurb: 'Never misses a save', stats: S(5, 4, 4, 5, 7), cpu: 'medium', parts: { skin: 1, hairStyle: 7, hairColor: 2, shirtStyle: 5, shirtColor: 5, accessory: 1, build: 3 } },
  { name: 'Ace Avery', blurb: 'Serves you can’t read', stats: S(6, 5, 5, 8, 5), cpu: 'hard', parts: { skin: 6, hairStyle: 9, hairColor: 3, shirtStyle: 3, shirtColor: 6, headwear: 4, build: 7 } },
  { name: 'The Professor', blurb: 'Has a theory for every shot', stats: S(7, 5, 6, 6, 6), cpu: 'hard', parts: { skin: 8, hairStyle: 15, hairColor: 4, shirtStyle: 12, shirtColor: 2, accessory: 6, facialHair: 4, build: 1 } },
  { name: 'Rally Rae', blurb: 'Loves a long point', stats: S(7, 6, 7, 6, 8), cpu: 'hard', parts: { skin: 9, hairStyle: 11, hairColor: 0, shirtStyle: 2, shirtColor: 8, build: 6 } },
  { name: 'Basement Duke', blurb: 'Owns this table', stats: S(8, 7, 7, 8, 7), cpu: 'master', parts: { skin: 2, hairStyle: 4, hairColor: 6, shirtStyle: 10, shirtColor: 3, headwear: 8, hatColor: 4, build: 2 } },
  { name: 'The Master', blurb: 'The end of the road', stats: S(9, 9, 9, 9, 9), cpu: 'master', parts: { skin: 11, hairStyle: 3, hairColor: 13, shirtStyle: 12, shirtColor: 7, accessory: 2, facialHair: 2, build: 10 } },
];

/** A stand-in opponent as a playable character. */
export function opponentCharacter(i: number, base: Character): Character {
  const o = LADDER[Math.max(0, Math.min(LADDER.length - 1, i))];
  return {
    ...structuredClone(base),
    id: `career-opp-${i}`,
    name: o.name,
    master: i === LADDER.length - 1,
    stats: { ...o.stats },
    serveStyles: [...DEFAULT_SERVE_STYLES],
    hitStyles: [...DEFAULT_HIT_STYLES],
    sprite: { parts: { ...base.sprite.parts, ...o.parts }, pixels: null },
    passives: [],
    // Their own look: none of the career player's gear.
    cosmetics: { nameColor: null, badges: [], spriteItem: null, celebration: null },
  };
}

/** One step of the road: who, how sharp the CPU is, and how fast the ball goes. */
export interface Rung {
  id: string;
  char: Character;
  cpu: Difficulty;
  /** Index into the Speed spectrum (0 Relaxed … 12 Masters). */
  speedStep: number;
  /** How far up the road, 0 (bottom) to 1 (top): scales the XP. */
  height: number;
  /** A stand-in (the collection had no characters). */
  standIn: boolean;
}

const statTotal = (c: Character) => STAT_KEYS.reduce((a, k) => a + (c.stats[k] ?? 0), 0);

/**
 * The road: every character in the game (not career players), weakest first by
 * stat total, with the Masters (starred) at the top. The CPU sharpens and the
 * ball speeds up as you climb: everyday characters go from Noob to Hard and
 * from a slow ball to Extreme; the Masters play as Master CPUs at Masters pace.
 * With no characters to hand, the stand-in ladder is used.
 */
export function careerLadder(chars: readonly Character[], base: Character): Rung[] {
  const pool = chars.filter((c) => !c.id.startsWith('career-'));
  if (!pool.length) {
    const n = LADDER.length;
    return LADDER.map((o, i) => ({ id: `career-opp-${i}`, char: opponentCharacter(i, base), cpu: o.cpu, speedStep: Math.round(1 + (i / (n - 1)) * 11), height: i / (n - 1), standIn: true }));
  }
  const order = (a: Character, b: Character) => statTotal(a) - statTotal(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const plain = pool.filter((c) => !c.master).sort(order);
  const masters = pool.filter((c) => c.master).sort(order);
  const all = [...plain, ...masters];
  const n = all.length;
  const frac = (i: number, len: number) => (len > 1 ? i / (len - 1) : 1);
  const CPU: Difficulty[] = ['noob', 'easy', 'medium', 'hard'];
  return all.map((c, i) => {
    const master = i >= plain.length;
    const f = master ? frac(i - plain.length, masters.length) : frac(i, plain.length);
    return {
      id: c.id,
      char: c,
      cpu: master ? 'master' : CPU[Math.min(CPU.length - 1, Math.floor(f * CPU.length))],
      // Slow + (1) up to Extreme (10) for everyday characters; Extreme + (11) to Masters (12) for the Masters.
      speedStep: master ? Math.round(11 + f) : Math.round(1 + f * 9),
      height: frac(i, n),
      standIn: false,
    };
  });
}

/** The next rung to play: the lowest one not beaten yet (the top one again once all are beaten). */
export function nextRung(save: CareerSave, ladder: readonly Rung[]): number {
  if (!ladder.length) return -1;
  const k = ladder.findIndex((r) => !rungBeaten(save, r));
  return k < 0 ? ladder.length - 1 : k;
}

export function rungBeaten(save: CareerSave, r: Rung): boolean {
  return save.beatenIds.includes(r.id);
}

/** Characters unlocked as teammates: the real characters beaten on the road. */
export function unlockedTeammates(save: CareerSave, chars: readonly Character[]): Character[] {
  return chars.filter((c) => save.beatenIds.includes(c.id));
}

/** Pick a teammate for 2v2 career matches (null, or one not unlocked, goes back to 1v1). */
export function withMate(save: CareerSave, id: string | null): CareerSave {
  const { mate: _old, ...rest } = save;
  return id && save.beatenIds.includes(id) ? { ...rest, mate: id } : rest;
}

/**
 * Who plays a career match on `ladder[rung]`. With a teammate picked (and still on the road), it's
 * 2v2: the teammate joins you, and the rung's character brings a partner from the next rung down
 * (the one above at the bottom of the road), so the other side is about as strong. Otherwise 1v1.
 */
export function careerLineup(save: CareerSave, ladder: readonly Rung[], rung: number): { mate: Character | null; oppMate: Character | null } {
  const mateRung = save.mate ? ladder.find((r) => r.id === save.mate && !r.standIn) : undefined;
  if (!mateRung || !ladder[rung] || mateRung.id === ladder[rung].id) return { mate: null, oppMate: null };
  // The nearest rung below (else above) that isn't the teammate or the opponent.
  const order = [...Array.from({ length: rung }, (_, i) => rung - 1 - i), ...Array.from({ length: ladder.length - rung - 1 }, (_, i) => rung + 1 + i)];
  const k = order.find((i) => ladder[i].id !== mateRung.id);
  return k === undefined ? { mate: null, oppMate: null } : { mate: mateRung.char, oppMate: ladder[k].char };
}

// ------------------------------------------------------------------ results

export interface CareerResult {
  save: CareerSave;
  xp: number;
  levelsGained: number;
  unlocked: CareerUnlock[];
  /** Beat the ladder opponent you were facing (and moved up). */
  climbed: boolean;
  /** Chapters this result finished, with what each gave (their XP is in `xp`). */
  chapters: { chapter: Chapter; reward: ChapterReward }[];
}

/** XP for a career match: something for playing, more for winning, a little per cup sunk, more higher up the road (height 0–1). */
export function careerMatchXp(won: boolean, cupsSunk: number, height: number): number {
  return Math.round((30 + (won ? 50 : 0) + cupsSunk * 4) * (1 + Math.max(0, Math.min(1, height)) * 1.1));
}

/**
 * A career match's result against `opp` (the rung played): XP, levels, unlocks, the character
 * beaten, and (with the road at hand) any chapter that win finished, with its rewards.
 */
export function applyCareerResult(save: CareerSave, won: boolean, cupsSunk: number, opp: { id: string; height: number; boss?: boolean }, ladder: readonly Rung[] = []): CareerResult {
  // A boss gives half as much again for the match itself (the chapter's reward comes on top).
  const xp = Math.round(careerMatchXp(won, cupsSunk, opp.height) * (opp.boss ? 1.5 : 1));
  const climbed = won && !save.beatenIds.includes(opp.id);
  const played: CareerSave = {
    ...save,
    xp: save.xp + xp,
    played: save.played + 1,
    won: save.won + (won ? 1 : 0),
    beaten: climbed ? save.beaten + 1 : save.beaten,
    beatenIds: climbed ? [...save.beatenIds, opp.id] : save.beatenIds,
  };
  const ch = claimChapters(played, ladder);
  return withLevels(save, ch.save, xp + ch.xp, { climbed, chapters: ch.done });
}

/** The XP, levels and unlocks between two saves (the `xp` shown is passed in). */
export function withLevels<T extends object>(before: CareerSave, after: CareerSave, xp: number, extra: T): { save: CareerSave; xp: number; levelsGained: number; unlocked: CareerUnlock[] } & T {
  const a = careerLevel(before.xp).level;
  const b = careerLevel(after.xp).level;
  return { save: after, xp, levelsGained: b - a, unlocked: CAREER_UNLOCKS.filter((u) => u.level > a && u.level <= b), ...extra };
}

// ------------------------------------------------------------------ chapters

/**
 * The road in chapters, all in the basement: the everyday characters split into a few
 * chapters of about five, weakest first, then the Masters as the last one. Each chapter
 * ends with its strongest character as a boss battle: a sharper CPU, a faster ball and
 * +1 to every stat. Beating a boss finishes the chapter and gives its rewards.
 */
export interface Chapter {
  index: number;
  title: string;
  blurb: string;
  /** First and last rung on the road (the last is the boss), inclusive. */
  from: number;
  to: number;
  masters: boolean;
}

export const CHAPTER_NAMES: { title: string; blurb: string }[] = [
  { title: 'Pledge Night', blurb: 'Your first night downstairs. Learn the table.' },
  { title: 'Rush Week', blurb: 'Word is out. The regulars want a look at you.' },
  { title: 'Homecoming', blurb: 'The alumni are back, and they still remember how.' },
  { title: 'Winter Carnival', blurb: 'Cold outside, a packed basement, long rallies.' },
  { title: 'Green Key', blurb: 'Spring weekend. Everyone brings their best game.' },
  { title: 'Senior Week', blurb: 'The last stop before the Masters.' },
];
export const MASTERS_CHAPTER = { title: 'The Masters', blurb: 'The starred legends of the basement, and the end of the road.' };

export function careerChapters(ladder: readonly Rung[]): Chapter[] {
  const n = ladder.length;
  if (!n) return [];
  const m = ladder.findIndex((r) => r.char.master);
  const plain = m < 0 ? n : m;
  const out: Chapter[] = [];
  if (plain) {
    const k = Math.max(1, Math.min(CHAPTER_NAMES.length, Math.round(plain / 5)));
    const base = Math.floor(plain / k);
    const extra = plain % k;
    let at = 0;
    for (let i = 0; i < k; i++) {
      // Any rungs left over go to the later (harder) chapters.
      const size = base + (i >= k - extra ? 1 : 0);
      out.push({ index: i, ...CHAPTER_NAMES[i], from: at, to: at + size - 1, masters: false });
      at += size;
    }
  }
  if (plain < n) out.push({ index: out.length, ...MASTERS_CHAPTER, from: plain, to: n - 1, masters: true });
  return out;
}

export function chapterOf(chapters: readonly Chapter[], rung: number): Chapter | null {
  return chapters.find((c) => rung >= c.from && rung <= c.to) ?? null;
}

/** The rung is its chapter's boss (the last one in it). */
export function isBoss(chapters: readonly Chapter[], rung: number): boolean {
  return chapters.some((c) => c.to === rung);
}

const CPU_ORDER: Difficulty[] = ['noob', 'easy', 'medium', 'hard', 'master'];

/** A rung played as a boss battle: a sharper CPU, a faster ball, and +1 to every stat. */
export function bossRung(r: Rung): Rung {
  const stats = {} as Stats;
  for (const k of STAT_KEYS) stats[k] = Math.min(STAT_MAX, (r.char.stats[k] ?? 1) + 1);
  return { ...r, cpu: CPU_ORDER[Math.min(CPU_ORDER.length - 1, CPU_ORDER.indexOf(r.cpu) + 1)], speedStep: Math.min(12, r.speedStep + 1), char: { ...r.char, stats } };
}

export interface ChapterReward {
  xp: number;
  /** Bonus stat points. */
  points: number;
  /** Career gear ids. */
  gear: string[];
}

/** What finishing a chapter gives: a lot of XP, stat points, and career gear. */
export function chapterReward(ch: Chapter, chapters: readonly Chapter[]): ChapterReward {
  if (ch.masters) return { xp: 600, points: 5, gear: GEAR_LIST.filter((g) => g.from === 'masters').map((g) => g.id) };
  const everyday = chapters.filter((c) => !c.masters);
  const last = ch.index === everyday.length - 1;
  // The last everyday chapter also gives any chapter gear the road was too short to reach.
  const gear = GEAR_LIST.filter((g) => typeof g.from === 'number' && (g.from === ch.index || (last && g.from > ch.index))).map((g) => g.id);
  return { xp: 150 + 75 * ch.index, points: 3, gear };
}

/** Give the rewards of every chapter now finished (all its rungs beaten), in order. */
export function claimChapters(save: CareerSave, ladder: readonly Rung[]): { save: CareerSave; xp: number; done: { chapter: Chapter; reward: ChapterReward }[] } {
  const chapters = careerChapters(ladder);
  const done: { chapter: Chapter; reward: ChapterReward }[] = [];
  let s = save;
  let xp = 0;
  for (const ch of chapters.slice(s.chapters ?? 0)) {
    if (ladder.some((r, i) => i >= ch.from && i <= ch.to && !rungBeaten(s, r))) break;
    const reward = chapterReward(ch, chapters);
    xp += reward.xp;
    s = { ...s, xp: s.xp + reward.xp, chapters: ch.index + 1, bonus: (s.bonus ?? 0) + reward.points, gear: [...new Set([...(s.gear ?? []), ...reward.gear])] };
    done.push({ chapter: ch, reward });
  }
  return { save: s, xp, done };
}

// ------------------------------------------------------------------ career gear

/**
 * Career gear: cosmetics only the career character can earn, from chapter bosses
 * (`from` is the chapter's index, or the Masters) and drill golds (a drill id).
 * Sprite items are in core/sprite.ts; name colors and celebrations in the theme.
 */
export type GearKind = 'spriteItem' | 'nameColor' | 'celebration';
export interface Gear {
  id: string;
  kind: GearKind;
  name: string;
  from: number | 'masters' | `drill:${string}`;
}
export const GEAR_LIST: Gear[] = [
  { id: 'sweatband', kind: 'spriteItem', name: 'Sweatband', from: 0 },
  { id: 'ember', kind: 'celebration', name: 'Ember sink celebration', from: 1 },
  { id: 'shades', kind: 'spriteItem', name: 'Shades', from: 2 },
  { id: 'frost', kind: 'celebration', name: 'Frost sink celebration', from: 3 },
  { id: 'visor', kind: 'spriteItem', name: 'Visor', from: 4 },
  { id: 'bossRed', kind: 'nameColor', name: 'Boss Red name', from: 5 },
  { id: 'laurel', kind: 'spriteItem', name: 'Laurel wreath', from: 'masters' },
  { id: 'champion', kind: 'nameColor', name: 'Champion name', from: 'masters' },
  { id: 'goldRain', kind: 'celebration', name: 'Gold rain sink celebration', from: 'masters' },
  { id: 'metronome', kind: 'nameColor', name: 'Metronome Lime name', from: 'drill:timing' },
  { id: 'bullseye', kind: 'nameColor', name: 'Bullseye Orange name', from: 'drill:aim' },
  { id: 'spiral', kind: 'celebration', name: 'Spiral sink celebration', from: 'drill:spin' },
  { id: 'steel', kind: 'nameColor', name: 'Steel name', from: 'drill:saves' },
];
const GEAR = new Map(GEAR_LIST.map((g) => [g.id, g]));
const GEAR_IDS = new Set(GEAR.keys());
export const gearById = (id: string): Gear | undefined => GEAR.get(id);
/** The gear a training drill's first gold gives. */
export const drillGear = (id: string): string[] => GEAR_LIST.filter((g) => g.from === `drill:${id}`).map((g) => g.id);

/** Put on (or, if it's on, take off) a piece of career gear the career has earned. */
export function toggleGear(save: CareerSave, id: string): CareerSave {
  const g = GEAR.get(id);
  if (!g || !(save.gear ?? []).includes(id)) return save;
  const wear: CareerWear = { spriteItem: null, nameColor: null, celebration: null, ...save.wear };
  wear[g.kind] = wear[g.kind] === id ? null : id;
  return { ...save, wear };
}
