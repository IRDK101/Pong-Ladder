// All house-rule values and tuning live here. See DESIGN.md "Config".

import type { FirstPick } from './core/draft';
import type { Difficulty } from './game/ai';
import type { StatEffects } from './core/stats';
import type { Formation } from './core/types';

export type MatchFormat = 'single' | 'bestOf3';
export type PenaltyCupSelection = 'choose' | 'auto';
/** The playable tables of the basement (see render/basement.ts). */
export type Venue = 'saints' | 'spirits' | 'chain';
/** Who plays a spot: the first human (WASD + Space), the second (arrows + Enter) or the CPU. */
export type Controller = 'p1' | 'p2' | 'cpu';

/** The moon's surface gravity (m/s^2), about a sixth of Earth's. */
export const MOON_GRAVITY = 1.62;
/**
 * Put a config on the moon: lunar gravity, so the ball floats higher and
 * slower on the same arcs. The serve toss is slowed to match, so it still
 * rises to the same height instead of six times higher.
 */
export function applyMoon(cfg: GameConfig, on = true): void {
  const earth = defaultConfig.physics.gravity;
  const g = on ? MOON_GRAVITY : earth;
  cfg.moon = on;
  cfg.physics.gravity = g;
  cfg.physics.pace = on ? MOON_PACE : 1;
  cfg.hitting.tossSpeed = defaultConfig.hitting.tossSpeed * Math.sqrt(g / earth);
}

/**
 * The moon's clock runs this much faster than Earth's at the same Speed setting: the arcs keep
 * their lunar height and float, but there's less waiting between hits, and the timing windows
 * (seconds of game time) go by faster too, so moon hits are harder than Earth's.
 */
export const MOON_PACE = 1.6;
/**
 * Moon timing windows (game seconds) are this much wider than Earth's for the same shot, which
 * with the faster clock still leaves them a good deal shorter in real time: about Earth's Fast
 * at the moon's Normal. (Ball speeds count as Earth speeds for the window, so slow floaty balls
 * don't get bigger windows.)
 */
export const MOON_WINDOW = 1.25;

/** Game seconds per real second: the Speed setting's timeScale, times the setting's own pace (the moon's is faster). */
export function clockRate(cfg: Pick<GameConfig, 'physics'>): number {
  return cfg.physics.timeScale * (cfg.physics.pace ?? 1);
}
export type SpotKey = 'A-left' | 'A-right' | 'B-left' | 'B-right';
/** A custom line-up's starting point: you and a CPU partner against a CPU and a second human. */
export const DEFAULT_CONTROL: Record<SpotKey, Controller> = { 'A-left': 'p1', 'A-right': 'cpu', 'B-left': 'cpu', 'B-right': 'p2' };
/** "2v2 with a CPU partner": you on the left of Team A, CPUs everywhere else. */
export const PARTNER_CONTROL: Record<SpotKey, Controller> = { 'A-left': 'p1', 'A-right': 'cpu', 'B-left': 'cpu', 'B-right': 'cpu' };

/** The spots a team plays from (just its left one in 1v1). */
export function teamSpots(cfg: Pick<GameConfig, 'teamSize'>): ('left' | 'right')[] {
  return cfg.teamSize === 1 ? ['left'] : ['left', 'right'];
}

/** Who plays a spot in this mode. */
export function controllerOf(cfg: Pick<GameConfig, 'players' | 'teamSize'>, team: 'A' | 'B', side: 'left' | 'right'): Controller {
  const m = cfg.players.mode;
  if (m === 'versus') return team === 'A' ? 'p1' : 'p2';
  if (m === 'coop') return team === 'B' ? 'cpu' : cfg.teamSize === 1 || side === 'left' ? 'p1' : 'p2';
  const key: SpotKey = `${team}-${cfg.teamSize === 1 ? 'left' : side}`;
  return cfg.players.control?.[key] ?? DEFAULT_CONTROL[key];
}

/** True when the CPU plays every spot on a team. */
export function allCpu(cfg: Pick<GameConfig, 'players' | 'teamSize'>, team: 'A' | 'B'): boolean {
  return teamSpots(cfg).every((s) => controllerOf(cfg, team, s) === 'cpu');
}

/** True when the CPU plays any spot on a team. */
export function anyCpu(cfg: Pick<GameConfig, 'players' | 'teamSize'>, team: 'A' | 'B'): boolean {
  return teamSpots(cfg).some((s) => controllerOf(cfg, team, s) === 'cpu');
}

/** A custom line-up's "you" team: where P1 plays (else P2), for XP and the win screen. */
export function customSide(cfg: Pick<GameConfig, 'players' | 'teamSize'>): 'A' | 'B' {
  for (const who of ['p1', 'p2'] as Controller[]) for (const t of ['A', 'B'] as const) if (teamSpots(cfg).some((s) => controllerOf(cfg, t, s) === who)) return t;
  return 'A';
}

/** The painted top played on: the three original tables, plus the rest (render/designs.ts). */
export type TableDesign = Venue | 'plain' | 'goofy' | 'gummy' | 'pitch' | 'larks' | 'deco' | 'retro' | 'scribble' | 'cans';

export interface TeamControls {
  up: string;
  down: string;
  left: string;
  right: string;
  hit: string;
  /** Held: the crosshair moves slowly, for fine adjustments. */
  fine: string;
}

export interface GameConfig {
  formation: Formation;
  /** Table misses in one serve sequence before the serving team loses half a cup. */
  serveTableMissLimit: number;
  /** Minimum predicted peak height (m above table) for a hit not to be "low". */
  shoulderHeight: number;
  matchFormat: MatchFormat;
  penaltyCupSelection: PenaltyCupSelection;
  skiCollision: boolean;
  /** Who picks first in the draft. */
  draftFirstPick: FirstPick;
  /**
   * Head-to-head (one human per team), both humans on Team A against the CPU,
   * or a custom line-up (`control`: who plays each spot, P1 keys, P2 keys or the CPU).
   * mySide: which team the signed-in player is on (their XP and unlocks); always A against the CPU.
   */
  players: { mode: 'versus' | 'coop' | 'custom'; cpu: Difficulty; mySide?: 'A' | 'B'; control?: Partial<Record<SpotKey, Controller>>; /** A custom line-up fixed as you + a CPU partner against two CPUs. */ partner?: boolean };
  /** Players per team: 2 (the standard four-player game) or 1 (1v1: one player covers both halves of their end). */
  teamSize: 1 | 2;
  /** Which table in the basement the game is played at (visual only: every table plays by the same rules). */
  venue: Venue;
  /** The design of the table being played on (the other tables keep their own). */
  design: TableDesign;
  /** Moon mode: the table stands on the moon (lunar gravity, everyone in spacesuits). */
  moon?: boolean;
  /** A Road to Masters match: which ladder opponent it's against (and whether it's a chapter's boss battle). */
  career?: { rung: number; opp: string; height: number; boss?: boolean };
  /** A career training drill (its id, see progress/drills.ts): the match ends when the drill does. */
  drill?: string;
  /** The career's tutorial match: slow, with the coach's tips on screen. */
  tutorial?: boolean;
  /** The daily challenge: the day it's for (YYYY-MM-DD). */
  daily?: string;
  /** On the Moon: where the table stands (the landing site, or down in a crater). */
  moonSpot?: 'landing' | 'crater';
  /** Camera: behind Team A, or split screen (each team's own view). */
  view: 'behindA' | 'split';
  /** Behind-the-shoulders camera placement (meters, relative to the table). */
  camera: {
    /** Distance behind the team's end of the table. */
    behind: number;
    /** Height above the table surface. */
    height: number;
    /** Where it looks: fraction of the table length from its own end, and height. */
    lookAt: number;
    lookHeight: number;
    fovY: number;
    /** Smallest number of screen pixels per rendered pixel. */
    pixelSize: number;
    /** About how many rendered pixel rows the 3D view has (keeps the pixel art equally chunky at any screen size). */
    rows: number;
    /** The table, cups and ball are drawn at this multiple of that resolution, for finer detail. */
    detail: number;
  };
  controls: { A: TeamControls; B: TeamControls };
  table: {
    /** Length along the x axis, Team A end at x = 0 (meters). */
    length: number;
    /** Width along the y axis (meters). */
    width: number;
  };
  cups: {
    /** Rim diameter (meters). */
    diameter: number;
    /** Gap between the trunk cup's rim and the back edge of the table (meters). */
    backEdgeMargin: number;
  };
  ski: {
    length: number;
    width: number;
  };
  physics: PhysicsTuning;
  hitting: HitTuning;
  /** How character stats scale shots: multipliers at stat 1 and stat 10 (5.5 = no effect). */
  statEffects: StatEffects;
  progression: ProgressionTuning;
}

export interface ProgressionTuning {
  /** XP per player level step (player XP is every character's XP added up). Each level past 1 gives a loot box. */
  playerLevelStep: number;
  /** XP a character earns per career stat. Levels are cosmetic only. */
  xp: {
    gamePlayed: number;
    gameWon: number;
    matchWon: number;
    cupSunk: number;
    cupDowned: number;
    saveMade: number;
    clutchSave: number;
    ace: number;
    perfectHit: number;
  };
  /** XP to go from level n to n+1 is levelStep * n. */
  levelStep: number;
  elo: { start: number; k: number };
}

export interface PhysicsTuning {
  /** m/s^2. */
  gravity: number;
  /** Vertical speed kept after a table bounce. */
  restitution: number;
  /** Highest a table bounce can rise (m above the table): keeps rare smash rebounds on screen. */
  maxBounceApex?: number;
  /** Aimed peaks above this (m) are eased down (`peakSoftCap` + 25% of the rest), so the highest lobs stay on screen. */
  peakSoftCap?: number;
  /** Horizontal speed kept after a table bounce. */
  tableFriction: number;
  ballRadius: number;
  /** Cup height above the table (m). */
  cupHeight: number;
  /** Speed kept after bouncing off a cup. */
  cupRestitution: number;
  /** Table surface height above the floor (m); the ball is "out" when it reaches the floor. */
  tableHeight: number;
  /** Ski height above the table, used only when skiCollision is on. */
  skiHeight: number;
  /** Simulation speed relative to real time (lower = easier). */
  timeScale: number;
  /** The setting's own clock multiplier on top of timeScale (the moon runs faster); see clockRate. */
  pace?: number;
  /** Bounce height lost per unit of topspin (backspin gains it). */
  topspinBounceLoss: number;
  /** Horizontal speed gained per unit of topspin at the bounce (backspin loses it). */
  topspinKick: number;
  /** Sideways acceleration in flight per unit of sidespin (m/s^2). */
  sideCurve: number;
  /** Sideways speed added at the first bounce per unit of sidespin (m/s). */
  sideKick: number;
}

export interface HitTuning {
  /** Seconds either side of the ideal moment in which a swing connects. */
  /** How far past the window's edge (a fraction of it) a swing still connects as the weakest hit. */
  missGrace?: number;
  timingWindow: number;
  /** Difficulty: every timing window is multiplied by this (1 = Normal; smaller is harder). */
  windowScale: number;
  /** Window multiplier for saves (a cup was hit, react fast). Phase 2's Saves stat widens it. */
  saveWindowScale: number;
  /** Landing scatter (m, max radius) for a perfectly timed / worst-timed hit. */
  scatterPerfect: number;
  scatterWorst: number;
  /** Fraction of a style's peak height lost by the worst-timed hit. */
  peakLossWorst: number;
  /**
   * How far the crosshair can move from its default spot (m). Rally ranges
   * reach past the table edges, so a shot can be aimed (or pushed) off it.
   */
  aimRangeLateral: number;
  aimRangeDepth: number;
  serveAimLateral: number;
  serveAimDepth: number;
  /** How far (m) a fully early / fully late swing lands short / long of the aim. */
  timingDepthError: number;
  /** The window narrows for faster balls: (ref / speed) ^ exponent, clamped to [min, max]. */
  windowSpeed: { ref: number; exponent: number; min: number; max: number };
  /** The window narrows as a rally goes on: perHit less per hit after `startAfter`, down to `min`. */
  windowRally: { startAfter: number; perHit: number; min: number };
  /** Rallies build pace: after `startAfter` hits each return flies perHit lower (so faster), down to `min` of the style's peak. */
  rallyPace: { startAfter: number; perHit: number; min: number };
  /**
   * Rally tension (the flame bar): 0 until `startAfter` hits, full at `fullAt`. As it rises the
   * game clock runs up to `speed` faster (the ball moves quicker) and shots scatter up to `scatter`
   * more. (The timing window narrowing with rally length is windowRally.)
   */
  tension: { startAfter: number; fullAt: number; speed: number; scatter: number };
  /** Reach (m from where the hitter stands): full window within `comfortable`, none beyond `max`. */
  reach: { comfortable: number; max: number };
  /** Spin a player adds by holding a direction as they hit (0–1, before the Spin stat). */
  spin: { top: number; back: number; side: number };
  /** Paddle spin vs ball spin (see spinClash): push (m) per unit of unanswered spin, how much perfect timing softens it, and how much matching spin carries over. */
  clash: { depthPush: number; sidePush: number; timingRelief: number; carry: number };
  /** How fast a held aim key moves the crosshair (full range per second, real time). */
  aimSpeed: number;
  /** The aim speed while the fine-aim key is held (a fraction of aimSpeed). */
  fineAim: number;
  /** Server toss: launch speed (m/s) and start height above the table (m). */
  tossSpeed: number;
  tossHeight: number;
  /** How far behind their end of the table players stand and serve from (m). */
  standOff: number;
}

export const defaultConfig: GameConfig = {
  formation: 'tree',
  serveTableMissLimit: 2,
  // Measured from the table surface; ~shoulder height for a standing player.
  shoulderHeight: 0.6,
  matchFormat: 'single',
  penaltyCupSelection: 'choose',
  skiCollision: false,
  draftFirstPick: 'coinFlip',
  players: { mode: 'versus', cpu: 'medium' },
  teamSize: 2,
  venue: 'saints',
  design: 'plain',
  view: 'behindA',
  camera: { behind: 2.85, height: 2.3, lookAt: 0.5, lookHeight: 0.3, fovY: 35, pixelSize: 2, rows: 400, detail: 1 },
  controls: {
    A: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', hit: 'Space', fine: 'ShiftLeft' },
    B: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', hit: 'Enter', fine: 'ShiftRight' },
  },
  // Placeholder dimensions (8 ft x 4 ft); adjust to the real basement table.
  table: { length: 2.44, width: 1.22 },
  cups: { diameter: 0.095, backEdgeMargin: 0.02 },
  ski: { length: 1.1, width: 0.08 },
  physics: {
    gravity: 9.81,
    restitution: 0.88,
    maxBounceApex: 1.3,
    peakSoftCap: 1.3,
    tableFriction: 0.92,
    ballRadius: 0.02,
    cupHeight: 0.12,
    cupRestitution: 0.45,
    tableHeight: 0.76,
    skiHeight: 0.03,
    timeScale: 0.62,
    topspinBounceLoss: 0.3,
    topspinKick: 0.26,
    sideCurve: 2.3,
    sideKick: 0.65,
  },
  hitting: {
    timingWindow: 0.24,
    missGrace: 0.03,
    windowScale: 1,
    saveWindowScale: 0.48,
    scatterPerfect: 0.018,
    scatterWorst: 0.45,
    peakLossWorst: 0.6,
    aimRangeLateral: 0.8,
    aimRangeDepth: 0.75,
    serveAimLateral: 0.42,
    serveAimDepth: 0.5,
    timingDepthError: 0.4,
    windowSpeed: { ref: 2.4, exponent: 0.8, min: 0.5, max: 1.15 },
    windowRally: { startAfter: 2, perHit: 0.03, min: 0.55 },
    rallyPace: { startAfter: 2, perHit: 0.035, min: 0.72 },
    tension: { startAfter: 1, fullAt: 12, speed: 0.15, scatter: 0.6 },
    reach: { comfortable: 0.75, max: 1.7 },
    spin: { top: 0.85, back: 0.8, side: 0.95 },
    clash: { depthPush: 0.2, sidePush: 0.15, timingRelief: 0.35, carry: 0.3 },
    aimSpeed: 1.85,
    fineAim: 0.25,
    tossSpeed: 2.4,
    tossHeight: 0.1,
    standOff: 0.25,
  },
  statEffects: {
    accuracyScatter: [1.5, 0.5],
    powerPeak: [1.12, 0.88],
    powerScatter: [0.9, 1.1],
    powerIncomingWindow: [1.14, 0.86],
    spinAmount: [0.25, 1.75],
    serveScatter: [1.55, 0.45],
    serveWindow: [0.78, 1.22],
    saveWindow: [0.66, 1.34],
    saveReach: [0.72, 1.28],
    serveSpin: [0.66, 1.34],
    servePeak: [1.14, 0.86],
  },
  progression: {
    xp: { gamePlayed: 20, gameWon: 15, matchWon: 25, cupSunk: 8, cupDowned: 4, saveMade: 5, clutchSave: 10, ace: 3, perfectHit: 1 },
    levelStep: 100,
    playerLevelStep: 150,
    elo: { start: 1000, k: 32 },
  },
};

/** A fresh, independent config (never shares nested objects with defaultConfig). */
export function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return structuredClone({ ...defaultConfig, ...overrides });
}
