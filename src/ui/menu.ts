// Pre-game menu model (pure) and its canvas drawing.

import { reducedMotion } from '../access';
import { applyMoon, customSide, DEFAULT_CONTROL, PARTNER_CONTROL, makeConfig, type GameConfig, type Controller, type SpotKey } from '../config';
import type { Theme } from '../theme';
import type { View } from '../render/renderer';
import type { Sprite } from '../core/character';
import type { NameStyle } from '../progress/nameStyles';
import { drawStyledName } from './nameStyle';
import { updateLabel } from '../version';
import { panel } from '../render/hud';
import { drawPixelType, flatInk, INK, pixelTypeWidth, pxText } from '../render/pixelFont';
import { pixelFrame } from '../render/frame';
import { pixelVignette } from '../render/palette';
import { shadeHex } from '../render/prims';
/** A hex color with alpha. */
const hexA = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
import { pixelText } from '../render/pixelText';
import type { TeamStats } from '../game/stats';
import { VENUE_ORDER, VENUES } from '../render/basement';
import { DESIGN_ORDER, DESIGNS } from '../render/designs';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../game/ai';

interface Choice {
  label: string;
  values: { label: string; apply: (cfg: GameConfig) => void }[];
  /** The value picked at first (default 0). */
  start?: number;
}

const set =
  <K extends keyof GameConfig>(key: K, value: GameConfig[K]) =>
  (cfg: GameConfig) => {
    cfg[key] = value;
  };
/** Speed / difficulty levels: faster play and smaller timing windows (saves included). */
// Slowest to fastest. Normal is the game's realistic pace (the base physics) and the default;
// the others spread a wide range around it, each a step faster with a smaller timing window.
export const LEVELS = [
  { label: 'Relaxed', timeScale: 0.44, window: 1.15 },
  { label: 'Slow', timeScale: 0.53, window: 1.07 },
  { label: 'Normal', timeScale: 0.62, window: 1 },
  { label: 'Fast', timeScale: 0.72, window: 0.92 },
  { label: 'Extreme', timeScale: 0.84, window: 0.8 },
  { label: 'Masters', timeScale: 0.96, window: 0.68 },
] as const;
export const DEFAULT_LEVEL = 'Normal';

/**
 * The Speed spectrum: 13 notches from Relaxed (far left) to Masters (far right),
 * with Normal in the middle. The named levels sit on notches (Relaxed 0, Slow 3,
 * Normal 6, Fast 8, Extreme 10, Masters 12); the notches between them blend
 * their neighbours' speed and timing window evenly. In-between notches are
 * named after the closest level: "Slow +" is a touch faster than Slow, "Normal −"
 * a touch slower than Normal.
 */
const ANCHOR_AT: Record<(typeof LEVELS)[number]['label'], number> = { Relaxed: 0, Slow: 3, Normal: 6, Fast: 8, Extreme: 10, Masters: 12 };
export interface SpeedStep {
  label: string;
  timeScale: number;
  window: number;
}
export const SPEED_STEPS: SpeedStep[] = (() => {
  const out: SpeedStep[] = [];
  const at = LEVELS.map((l) => ({ ...l, pos: ANCHOR_AT[l.label] }));
  for (let k = 0; k <= 12; k++) {
    const hi = at.findIndex((a) => a.pos >= k);
    const b = at[hi];
    if (b.pos === k) {
      out.push({ label: b.label, timeScale: b.timeScale, window: b.window });
      continue;
    }
    const a = at[hi - 1];
    const t = (k - a.pos) / (b.pos - a.pos);
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    // Name it after the nearer level (ties go to the slower one, with a +).
    const label = t <= 0.5 ? `${a.label} +` : `${b.label} −`;
    out.push({ label, timeScale: r3(a.timeScale + (b.timeScale - a.timeScale) * t), window: r3(a.window + (b.window - a.window) * t) });
  }
  return out;
})();
export const SPEED_MID = SPEED_STEPS.findIndex((st) => st.label === DEFAULT_LEVEL);
/** The spectrum notch closest to a speed (time scale). */
export function speedStepOf(timeScale: number): SpeedStep {
  let best = SPEED_STEPS[0];
  for (const st of SPEED_STEPS) if (Math.abs(st.timeScale - timeScale) < Math.abs(best.timeScale - timeScale)) best = st;
  return best;
}
const speed = (timeScale: number, window: number) => (cfg: GameConfig) => {
  cfg.physics.timeScale = timeScale;
  cfg.hitting.windowScale = window;
};
/** The level (spectrum notch) a config was set to, by its speed, for display. */
export function levelOf(timeScale: number): string {
  return speedStepOf(timeScale).label;
}

/** Where the Speed bar's track runs inside its row (menu coordinates). */
export function speedTrack(r: { x: number; y: number; w: number; h: number }): { x0: number; x1: number; y: number } {
  return { x0: r.x + 14, x1: r.x + r.w - 14, y: r.y + r.h - 13 };
}

const players = (mode: GameConfig['players']['mode'], teamSize: 1 | 2 = 2) => (cfg: GameConfig) => {
  cfg.players.mode = mode;
  cfg.teamSize = teamSize;
};
const partner = (cfg: GameConfig) => {
  players('custom')(cfg);
  cfg.players.partner = true;
};
/**
 * Settings: where the table is set up (the Zetement basement, the Moon, more
 * to come), each with its own spots. Picking a spot from another setting
 * isn't possible: the Spot choice only offers the current setting's.
 */
export const SETTINGS: { name: string; blurb: string; spots: string[] }[] = [
  { name: 'Zetement', blurb: 'The basement', spots: VENUE_ORDER.map((v) => VENUES[v].spot) },
  { name: 'Moon', blurb: 'Low gravity · tight timing', spots: ['Landing site', 'In a crater'] },
];
/** Which setting each Spot value belongs to (parallel to the Spot choice's values). */
const SPOT_SETTING = SETTINGS.flatMap((st, i) => st.spots.map(() => i));
/** Modes one person can play on one device (mobile mode offers only these). */
export const SOLO_MODES = ['1v1 vs CPU', '2v2 with a CPU partner'];
const cpu = (d: GameConfig['players']['cpu']) => (cfg: GameConfig) => {
  cfg.players.cpu = d;
};

export type OptionId = 'players' | 'cpu' | 'view' | 'table' | 'setting' | 'spot' | 'formation' | 'match' | 'speed' | 'ski';
/** Home-screen rows. Spot, Cups, Match, View and Ski collision are set on the Table and House rules screens. */
/** The four home-screen groups (each a drop-down heading). */
export type GroupId = 'gCareer' | 'gMatch' | 'gPlay' | 'gMore';
export type RowId = GroupId | 'careerToggle' | 'cNext' | 'cLadder' | 'cDrills' | 'cPlayer' | 'players' | 'cpu' | 'table' | 'speed' | 'rules' | 'mobile' | 'playingAs' | 'collection' | 'quick' | 'daily' | 'draft' | 'online' | 'characters' | 'account' | 'leaderboard' | 'help' | 'settings' | 'install';
/** Rows that open a drop-down list of their values. */
export type DropId = 'players' | 'cpu';

const CHOICES: (Choice & { id: OptionId })[] = [
  {
    id: 'players',
    label: 'Mode',
    values: [
      { label: '2v2 head-to-head', apply: players('versus') },
      { label: '2v2 same team vs CPU', apply: players('coop') },
      { label: '1v1 head-to-head', apply: players('versus', 1) },
      { label: '1v1 vs CPU', apply: players('coop', 1) },
      { label: '2v2 with a CPU partner', apply: partner },
      { label: '2v2 custom line-up', apply: players('custom') },
      { label: '1v1 custom line-up', apply: players('custom', 1) },
    ],
  },
  { id: 'cpu', label: 'CPU level', values: DIFFICULTIES.map((d) => ({ label: DIFFICULTY_LABELS[d], apply: cpu(d) })), start: 2 },
  { id: 'view', label: 'View', values: [{ label: 'Behind Team A', apply: set('view', 'behindA') }, { label: 'Split screen', apply: set('view', 'split') }] },
  { id: 'table', label: 'Table', values: DESIGN_ORDER.map((d) => ({ label: DESIGNS[d].name, apply: set('design', d) })) },
  { id: 'setting', label: 'Setting', values: [{ label: 'Zetement', apply: (cfg: GameConfig) => applyMoon(cfg, false) }, { label: 'Moon', apply: (cfg: GameConfig) => applyMoon(cfg, true) }] },
  { id: 'spot', label: 'Spot', values: [...VENUE_ORDER.map((v) => ({ label: VENUES[v].spot, apply: set('venue', v) })), { label: 'Landing site', apply: (cfg: GameConfig) => ((cfg.venue = 'saints'), (cfg.moonSpot = 'landing')) }, { label: 'In a crater', apply: (cfg: GameConfig) => ((cfg.venue = 'saints'), (cfg.moonSpot = 'crater')) }] },
  { id: 'formation', label: 'Cups', values: [{ label: 'Tree · 11', apply: set('formation', 'tree') }, { label: 'Shrub · 7', apply: set('formation', 'shrub') }] },
  { id: 'match', label: 'Match', values: [{ label: 'Single game', apply: set('matchFormat', 'single') }, { label: 'Best of 3', apply: set('matchFormat', 'bestOf3') }] },
  { id: 'speed', label: 'Speed', values: SPEED_STEPS.map((l) => ({ label: l.label, apply: speed(l.timeScale, l.window) })), start: SPEED_MID },
  { id: 'ski', label: 'Ski collision', values: [{ label: 'Off', apply: set('skiCollision', false) }, { label: 'On', apply: set('skiCollision', true) }] },
];

const TABLE_ROW = CHOICES.findIndex((c) => c.id === 'table');
const SETTING_ROW = CHOICES.findIndex((c) => c.id === 'setting');
const SPOT_ROW = CHOICES.findIndex((c) => c.id === 'spot');
const choiceIndex = (id: RowId | OptionId) => CHOICES.findIndex((c) => c.id === id);

export type MenuAction = 'draft' | 'quick' | 'daily' | 'online' | 'leaderboard' | 'pickTable' | 'pickCharacters' | 'rules' | 'toggleMobile' | 'careerToggle' | 'careerNext' | 'careerLadder' | 'careerDrills' | 'careerPlayer' | 'collection' | 'characters' | 'account' | 'help' | 'settings' | 'install' | 'backup' | null;

export interface MenuRow {
  id: RowId;
  label: string;
  value?: string;
  action?: Exclude<MenuAction, null>;
  /** An option row whose value comes from a picker screen (no ◀ ▶ cycling). */
  picker?: boolean;
  /** Shown dimmed: doesn't apply to the chosen mode. */
  dim?: boolean;
  /** Opens a drop-down list (Mode, CPU level). */
  drop?: boolean;
  /** A group heading (Match, House rules, Play, More): opens or closes its group. */
  header?: boolean;
  /** For a heading: whether its group is open. */
  open?: boolean;
}

// ------------------------------------------------------------------ layout
// The title screen is laid out on a 1131×660 design, scaled to the screen.
// Left: the big title, and the Collection card under it. Right: four
// drop-down groups (Match, House rules, Play, More), one open at a time.
// Phones on their side get a shorter design; tall screens stack everything.

const PX = 28;
const PW = 504;
const SH = 436;

type Box = { x: number; y: number; w: number; h: number };

/** Which home-screen layout: the full landscape design, the tall phone one, or the short landscape one. */
export type MenuKind = 'wide' | 'portrait' | 'short';
const kindOf = (k: MenuKind | boolean | undefined): MenuKind => (k === true ? 'portrait' : k === false || k === undefined ? 'wide' : k);

type Group = { id: GroupId; title: string; ids: RowId[] };
/** Free play and online: the match settings, the ways to play, and the rest. */
const FREE_GROUPS: Group[] = [
  { id: 'gMatch', title: 'MATCH', ids: ['players', 'cpu', 'playingAs', 'table', 'speed', 'rules'] },
  { id: 'gPlay', title: 'PLAY', ids: ['quick', 'daily', 'draft', 'online'] },
  { id: 'gMore', title: 'MORE', ids: ['characters', 'account', 'leaderboard', 'help', 'settings', 'mobile'] },
];
/** Road to Masters: the career, the table it's played on, and the rest. */
const CAREER_GROUPS: Group[] = [
  { id: 'gCareer', title: 'CAREER', ids: ['cNext', 'cLadder', 'cDrills', 'cPlayer'] },
  // No Speed row: the ball's pace is set by how far up the road you are.
  { id: 'gMatch', title: 'MATCH', ids: ['table'] },
  { id: 'gMore', title: 'MORE', ids: ['account', 'leaderboard', 'help', 'settings', 'mobile'] },
];
/** The groups on screen now (one menu per page, like openGroup). */
let GROUPS: Group[] = FREE_GROUPS;
const GROUP_IDS: GroupId[] = ['gCareer', 'gMatch', 'gPlay', 'gMore'];
const isGroup = (id: RowId): id is GroupId => (GROUP_IDS as RowId[]).includes(id);

/** Row heights (design pixels). */
const ROW_H: Partial<Record<RowId, number>> = { cNext: 48, cLadder: 36, cDrills: 36, cPlayer: 36, players: 30, cpu: 30, playingAs: 46, table: 46, speed: 46, rules: 42, quick: 44, daily: 44, draft: 44, online: 44, characters: 28, account: 28, leaderboard: 28, help: 28, settings: 28, install: 28, mobile: 30 };

/** Each Mode choice's player mode (see Menu.modeNow). */
const MODE_OF = new Map<number, GameConfig['players']['mode']>();

/** The open group, shared by the layout (one menu per page). */
let openGroup: GroupId | null = 'gPlay';

/** Whether the Get the app bar is on the home screen (set from the menu each frame). */
let appCardShown = false;
/** Whether the phone layout keeps a line under the left column for the menu's note (set each frame). */
let noteLineShown = false;
/**
 * The inked part of the title art (logo pixels, inclusive), measured when the logo is first drawn:
 * the lettering's font differs between devices, and the layout lines up the ink, not the canvas.
 * (An estimate until then.)
 */
let logoInk = { x0: 1, y0: 3, x1: 90, y1: 46 };

/**
 * The two columns on landscape screens, with the same margin on the left and the right, and the
 * same top and bottom: the title and its bars on the left, the groups on the right.
 */
const COLUMNS = {
  wide: { left: { x: 20, w: 508 }, right: { x: 548, w: 563 }, top: 10, bottom: 650 },
  short: { left: { x: 20, w: 506 }, right: { x: 546, w: 565 }, top: 6, bottom: 430 },
} as const;
/** The keys legend under the left column on wide screens (design pixels). */
const LEGEND_H = 26;

/**
 * The left side: the title (with the career subtitle under it), then the Career mode bar, the Get the
 * app bar and the Collection card, all spaced evenly. On landscape screens the stack keeps small gaps
 * and is centered in the column (wide screens end it with the keys legend), level with the groups on
 * the right; on tall screens it runs from the top of the screen down to the groups.
 */
/** "ROAD TO MASTERS" under the title (career mode): its pixel size, and the gap above it (the title's own line gap). */
const subtitleScale = (kind: MenuKind) => (kind === 'wide' ? 4 : 3);
const subtitleGap = (logoScale: number) => 5 * logoScale;

function leftStack(kind: MenuKind, car: boolean, app = appCardShown, noteLine = noteLineShown): { title: Box; scale: number; ink: Box; toggle: Box; collection: Box; app: Box; note: Box; legend: Box } {
  const portrait = kind === 'portrait';
  const short = kind === 'short';
  const scale = portrait ? 4 : 5;
  const inkW = (logoInk.x1 - logoInk.x0 + 1) * scale;
  const inkH = (logoInk.y1 - logoInk.y0 + 1) * scale;
  // Career mode puts "ROAD TO MASTERS" under the title.
  const titleH = inkH + (car ? subtitleGap(scale) + 9 * subtitleScale(kind) : 0);
  const toggleH = portrait ? 44 : short ? 40 : 70;
  const appH = !app ? 0 : portrait ? 38 : short ? 34 : 52;
  const collH = portrait ? 38 : short ? 38 : 104;
  // (Tall screens: as wide as the groups under them.)
  const x = portrait ? PX : COLUMNS[kind].left.x;
  const w = portrait ? PW : COLUMNS[kind].left.w;
  // From the top to the bottom of the stack (tall screens: to the groups, which start at 432).
  const top = portrait ? 0 : COLUMNS[kind].top;
  const bottom = portrait ? 432 : COLUMNS[kind].bottom - (short && noteLine ? 18 : 0) - (kind === 'wide' ? LEGEND_H : 0);
  const heights = [titleH, toggleH, ...(app ? [appH] : []), collH];
  const used = heights.reduce((a, b) => a + b, 0);
  let gap: number;
  let y: number;
  // Wide screens: the "click the game" note gets its own line above the keys legend.
  const noteRoom = kind === 'wide' && noteLine ? 20 : 0;
  if (portrait) {
    // Tall screens: the same gap between every pair, above the title and before the groups.
    gap = Math.max(6, Math.min(40, (bottom - top - used) / (heights.length + 1)));
    y = top + Math.max(0, bottom - top - used - gap * (heights.length + 1)) / 2 + gap;
  } else {
    // Landscape: small, even gaps, and the whole stack (with the keys legend on wide screens)
    // centered in the column, so it sits level with the groups on the right.
    gap = short ? 10 : 16;
    const stack = used + gap * (heights.length - 1) + (kind === 'wide' ? gap + noteRoom + LEGEND_H : 0);
    const end = kind === 'wide' ? bottom + LEGEND_H : bottom;
    y = top + Math.max(0, (end - top - stack) / 2);
  }
  const at = (h: number) => {
    const b = { x, y: Math.round(y), w, h };
    y += h + gap;
    return b;
  };
  const title = at(titleH);
  const toggle = at(toggleH);
  const appBox = app ? at(appH) : { x, y: toggle.y, w, h: 0 };
  const collection = at(collH);
  const legend = { x, y: Math.round(y + noteRoom), w, h: LEGEND_H };
  const note = short ? { x, y: collection.y + collH + 4, w, h: 14 } : portrait ? { x: PX, y: 975, w: PW, h: 20 } : { x, y: Math.round(collection.y + collH + (gap + noteRoom) / 2 - 10), w, h: 20 };
  return { title, scale, ink: { x, y: title.y, w: inkW, h: inkH }, toggle, collection, app: appBox, note, legend };
}

/** Where everything sits for a layout, with `open` expanded. Rows of closed groups have no box. */
function layoutFor(kind: MenuKind, open: GroupId | null): Partial<Record<RowId, Box>> {
  const out: Partial<Record<RowId, Box>> = {};
  // The groups fill their column top to bottom: tall headings, bigger rows, and whatever room is
  // left shared out evenly between the groups.
  const col = kind === 'portrait' ? { x: PX, w: PW, top: 432, bottom: 975 } : { ...COLUMNS[kind].right, top: COLUMNS[kind].top, bottom: COLUMNS[kind].bottom };
  // Career mode adds the gold subtitle under the title, so the left block sits a little higher then.
  const car = GROUPS === CAREER_GROUPS;
  const left = leftStack(kind, car);
  out.careerToggle = left.toggle;
  out.collection = left.collection;
  out.install = left.app;
  const short = kind === 'short';
  const HH = short ? 66 : kind === 'portrait' ? 80 : 122;
  const gap = short ? 8 : 12;
  const g0 = GROUPS.find((g) => g.id === open);
  // On short (phone) screens the closed headings slim down while a group is open, and rows sit
  // closer, so the open group's rows fit without pushing the last heading off the screen.
  const closedH = g0 ? (short ? 40 : kind === 'wide' ? 84 : HH) : HH;
  const rgap = short ? 4 : 6;
  const headH = (g: Group) => (g.id === open ? HH : closedH);
  // The open group's rows grow to fill whatever height is left (within limits).
  const base = g0 ? g0.ids.reduce((a, id) => a + (ROW_H[id] ?? 30), 0) : 1;
  const fixed = GROUPS.reduce((a, g) => a + headH(g), 0) + (GROUPS.length - 1) * gap + (g0 ? 12 + g0.ids.length * rgap : 0);
  const grow = Math.max(1, Math.min(short ? 1.3 : 1.75, (col.bottom - col.top - fixed) / base));
  const rowH = (id: RowId) => Math.floor((ROW_H[id] ?? 30) * grow);
  const heights = GROUPS.map((g) => headH(g) + (g.id === open ? 6 + g.ids.reduce((a, id) => a + rowH(id) + rgap, 0) + 6 : 0));
  const total = heights.reduce((a, b) => a + b, 0);
  const room = col.bottom - col.top - total;
  let y = col.top + Math.max(0, (room - gap * (GROUPS.length - 1)) / 2);
  GROUPS.forEach((g, gi) => {
    const hh = headH(g);
    out[g.id] = { x: col.x, y, w: col.w, h: hh };
    let ry = y + hh + 6;
    if (g.id === open)
      for (const id of g.ids) {
        const h = rowH(id);
        out[id] = { x: col.x + 16, y: ry, w: col.w - 28, h };
        ry += h + rgap;
      }
    y += heights[gi] + gap;
  });
  return out;
}

/**
 * Each group's color and its icon: 16×16 pixel art with an ink outline and
 * shading, drawn at 3x so its pixels sit close to the title lettering's.
 * Letters pick colors from ICON_PALETTE ('m' / 'M' are the group's own color, light and dark).
 */
const GROUP_LOOK: Record<GroupId, { ink: keyof typeof INK; color: string; icon: string[] }> = {
  // Road to Masters: a gold trophy.
  gCareer: {
    ink: 'gold',
    color: '#ffb84d',
    icon: [
      '..kkkkkkkkkkkk..',
      'kkkhyyyyyyyyYkkk',
      'kykkhyyyyyyYkkYk',
      'ky.khyyyyyyYk.Yk',
      'kyk.khyyyyYk.kYk',
      '.kyykhyyyyYkYYk.',
      '..kkkkhyyYkkkk..',
      '......khyYk.....',
      '.......kYk......',
      '.......kyk......',
      '......kyyYk.....',
      '.....kkkkkkk....',
      '....khyyyyyYk...',
      '....kYYYYYYYk...',
      '....kkkkkkkkk...',
      '................',
    ],
  },
  // A red party cup with a ball dropping in.
  gMatch: {
    ink: 'teal',
    color: '#4fd6c4',
    icon: [
      '......kkkk......',
      '.....kWWWgk.....',
      '.....kWWWWk.....',
      '......kkkk......',
      '..kkkkkkkkkkkk..',
      '..kwwwwwwwwwwk..',
      '..kkkkkkkkkkkk..',
      '...krgrrrrrRRk..',
      '...krgrrrrrRRk..',
      '...krgrrrrrRRk..',
      '....krgrrrrRk...',
      '....kwwwwwwwk...',
      '....krgrrrrRk...',
      '....krgrrrrRk...',
      '.....krrrrRk....',
      '.....kkkkkkk....',
    ],
  },
  // A paddle hitting a ball.
  // A Dartmouth paddle: a round blade with the handle cut off flush (the wood shows along the cut), and a ball.
  gPlay: {
    ink: 'gold',
    color: '#ffd166',
    icon: [
      '..........kkk...',
      '.........kWWgk..',
      '.........kWWWk..',
      '....kkkkk.kkk...',
      '..kkRrrrrkk.....',
      '.kRrrrgggrrk....',
      '.kRrrgrrrrrk....',
      'kRrrgrrrrrrrk...',
      'kRrrgrrrrrrrk...',
      'kRrrrrrrrrrrk...',
      'kRRrrrrrrrrrk...',
      '.kRRrrrrrrrk....',
      '.kRRRrrrrrrk....',
      '..kbbbbbbbk.....',
      '..kBBBBBBBk.....',
      '..kkkkkkkkk.....',
    ],
  },
  // A gear: characters, profile, settings and the rest.
  gMore: {
    ink: 'cream',
    color: '#c9b8ff',
    icon: [
      '......kkkk......',
      '......kmmk......',
      '..kk.kmmmmk.kk..',
      '..kmkkmmmmkkMk..',
      '...kmmmmmmmMk...',
      '..kmmmMkkMmmMk..',
      'kkmmmk....kmMMkk',
      'kmmmmk....kmMMMk',
      'kmmmmk....kmMMMk',
      'kkmmmk....kMMMkk',
      '..kmmmMkkMmMMk..',
      '...kmmmmmMMMk...',
      '..kmkkmMMMkkMk..',
      '..kk.kmMMMk.kk..',
      '......kmMk......',
      '......kkkk......',
    ],
  },
};
const ICON_PALETTE: Record<string, string> = { y: '#ffd166', Y: '#c8902a', h: '#fff1b8', k: '#1a1006', r: '#e0453a', R: '#a32a25', g: '#ff9a8c', w: '#f4f1e8', W: '#fffdf6', b: '#d09a5c', B: '#9a6a36' };

/** The color of the group a row is in (gold for the Collection card). */
function groupColor(id: RowId): string {
  const g = groupOfRow(id);
  return g ? GROUP_LOOK[g].color : '#ffd166';
}

/** The loot chest on the Collection card, in the same style as the group icons. */
const CHEST_ICON = [
  '................',
  '..kkkkkkkkkkkk..',
  '.kbbbbbbbbbbbbk.',
  '.kbhbbbbbbbbBbk.',
  '.kyyyyyyyyyyyyk.',
  '.kkkkkkyykkkkkk.',
  '.kbbbbkYYkbbbbk.',
  '.kbhbbkyykbbBbk.',
  '.kbbbbbkkbbbBbk.',
  '.kyyyyyyyyyyyyk.',
  '.kbbbbbbbbbbBBk.',
  '.kbhbbbbbbbbBBk.',
  '.kBBBBBBBBBBBBk.',
  '.kkkkkkkkkkkkkk.',
  '................',
  '................',
];

/** A padlock, for things still to come. */
let lockCache: HTMLCanvasElement | null = null;
function lockIcon(): HTMLCanvasElement {
  if (lockCache) return lockCache;
  const rows = [
    '................',
    '.....kkkkkk.....',
    '....kggggggk....',
    '...kgk....kgk...',
    '...kgk....kgk...',
    '...kgk....kgk...',
    '..kkkkkkkkkkkk..',
    '..kGGGGGGGGGGk..',
    '..kGhhGGGGGGgk..',
    '..kGGGGkkGGGgk..',
    '..kGGGGkkGGGgk..',
    '..kGGGGGkGGGgk..',
    '..kGGGGGGGGGgk..',
    '..kggggggggggk..',
    '..kkkkkkkkkkkk..',
    '................',
  ];
  const pal: Record<string, string> = { k: '#1a1006', g: '#6d6a66', G: '#9a958e', h: '#d6d0c6' };
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const x = c.getContext('2d')!;
  rows.forEach((line, iy) => [...line].forEach((ch, ix) => pal[ch] && ((x.fillStyle = pal[ch]), x.fillRect(ix, iy, 1, 1))));
  return (lockCache = c);
}

/** An icon as a little canvas (one pixel per dot), cached per group. */
const iconCache = new Map<string, HTMLCanvasElement>();
function iconCanvas(g: GroupId | 'chest'): HTMLCanvasElement {
  const hit = iconCache.get(g);
  if (hit) return hit;
  const look = g === 'chest' ? { color: '#ffd166', icon: CHEST_ICON } : GROUP_LOOK[g];
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const x = c.getContext('2d')!;
  const pal: Record<string, string> = { ...ICON_PALETTE, m: look.color, M: shadeHex(look.color, 0.7) };
  look.icon.forEach((line, iy) =>
    [...line.padEnd(16, '.')].forEach((ch, ix) => {
      if (!pal[ch]) return;
      x.fillStyle = pal[ch];
      x.fillRect(ix, iy, 1, 1);
    }),
  );
  iconCache.set(g, c);
  return c;
}


/** The group a row belongs to (null for the Collection card). */
function groupOfRow(id: RowId): GroupId | null {
  if (isGroup(id)) return id;
  return GROUPS.find((g) => g.ids.includes(id))?.id ?? null;
}

/** Narrow screens get the portrait layout. */
export function isPortrait(v: { width: number; height: number }): boolean {
  return v.width < v.height * 0.9;
}

/** Design-space rectangle of a menu row (for the screen's layout). */
export function rowRect(id: RowId, kind: MenuKind | boolean = false): Box {
  return layoutFor(kindOf(kind), openGroup)[id] ?? { x: -9999, y: -9999, w: 0, h: 0 };
}

export class Menu {
  private picks: number[] = CHOICES.map((c) => c.start ?? 0);
  /** Called after any setting changes (the home screen saves them). */
  onChange: () => void = () => {};

  /** The settings, by row and value label (the table is saved with the player's picks instead). */
  snapshot(): Record<string, string> {
    const out: Record<string, string> = {};
    CHOICES.forEach((c, i) => {
      if (i !== TABLE_ROW) out[c.id] = c.values[this.picks[i]].label;
    });
    out.open = openGroup ?? 'none';
    out.career = this.careerWanted ? 'on' : 'off';
    return out;
  }

  /** Put back saved settings; unknown rows or values are skipped. */
  restore(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    CHOICES.forEach((c, i) => {
      if (i === TABLE_ROW) return;
      const label = (saved as Record<string, unknown>)[c.id];
      const k = c.values.findIndex((v) => v.label === label);
      if (k >= 0) this.picks[i] = k;
    });
    this.careerWanted = (saved as Record<string, unknown>).career === 'on';
    const o = (saved as Record<string, unknown>).open;
    if (o === 'none') openGroup = null;
    else if (typeof o === 'string' && (GROUP_IDS as string[]).includes(o)) openGroup = o as GroupId;
    this.cursor = Math.max(0, this.rows().findIndex((r) => r.id === 'quick'));
    // Saved before settings existed: the moon was a spot.
    if ((saved as Record<string, unknown>).spot === 'On the moon') this.picks[SETTING_ROW] = 1;
  }
  /** Tables this player hasn't unlocked can't be picked. */
  tableLocked: (venue: string) => boolean = () => false;
  /** Which team the signed-in player is on in head-to-head (set in the character picker). */
  mySide: 'A' | 'B' = 'A';
  /** Who plays each spot in a custom line-up (set from the Players screen). */
  control: Record<SpotKey, Controller> = { ...DEFAULT_CONTROL };
  /** The "Players" row's value: the characters picked for the player's side. */
  playingAs: () => string = () => 'Random';
  /** The profile row: its label, a hint, and how many things wait there (moderator reviews). */
  accountInfo: () => { label: string; hint: string; alert: number } = () => ({ label: 'Your profile', hint: 'not signed in · this browser only', alert: 0 });
  /** The leaderboard row's hint (e.g. your rank). */
  leaderboardHint: () => string = () => '';
  /** The Online match row: who's in the lobby, and challenges waiting. */
  onlineInfo: () => { hint: string; challenges: number } = () => ({ hint: '', challenges: 0 });
  /** The daily challenge row's note (today's challenge, or your best today). */
  dailyInfo: () => string = () => '';
  /** Every new menu starts with Play open (a saved choice is put back by restore()). */
  readonly startOpen = ((openGroup = 'gPlay'), (GROUPS = FREE_GROUPS));
  /** Starts on Quick match, so the hit key plays straight away. */
  cursor = this.rows().findIndex((r) => r.id === 'quick');

  /** Bring back a saved table pick (kept even while it reads as locked: unlocks can arrive after the menu loads). */
  restoreDesign(id: string): void {
    const i = DESIGN_ORDER.indexOf(id as (typeof DESIGN_ORDER)[number]);
    if (i >= 0) this.picks[TABLE_ROW] = i;
  }

  /** Choose a table from the table picker. */
  setDesign(id: string): void {
    const i = DESIGN_ORDER.indexOf(id as (typeof DESIGN_ORDER)[number]);
    if (i >= 0 && !this.tableLocked(id)) this.picks[TABLE_ROW] = i;
  }

  /** Put the cursor on a row. */
  focus(id: RowId): void {
    // A row inside a closed group: open that group first.
    const g = groupOfRow(id);
    if (g && g !== id && openGroup !== g) {
      openGroup = g;
      this.openAt = typeof performance !== 'undefined' ? performance.now() : 0;
    }
    const i = this.rows().findIndex((r) => r.id === id);
    if (i >= 0) this.cursor = i;
  }

  get current(): RowId {
    return this.rows()[this.cursor].id;
  }

  /** The picked table, or the first unlocked one if the pick is locked. */
  private tablePick(): number {
    const p = this.picks[TABLE_ROW];
    if (!this.tableLocked(DESIGN_ORDER[p])) return p;
    const free = DESIGN_ORDER.findIndex((v) => !this.tableLocked(v));
    return free < 0 ? 0 : free;
  }

  private pickOf(i: number): number {
    if (i === TABLE_ROW) return this.tablePick();
    // A spot always belongs to the current setting (the setting's first spot otherwise).
    if (i === SPOT_ROW) {
      const st = this.picks[SETTING_ROW];
      return SPOT_SETTING[this.picks[i]] === st ? this.picks[i] : SPOT_SETTING.indexOf(st);
    }
    return this.picks[i];
  }

  /** The current setting's spots, by name, and which of them is picked. */
  settingSpots(): string[] {
    return SETTINGS[this.picks[SETTING_ROW]].spots;
  }
  settingSpot(): number {
    return this.pickOf(SPOT_ROW) - SPOT_SETTING.indexOf(this.picks[SETTING_ROW]);
  }
  setSettingSpot(k: number): void {
    const base = SPOT_SETTING.indexOf(this.picks[SETTING_ROW]);
    if (k >= 0 && k < this.settingSpots().length) this.setOption('spot', base + k);
  }

  rows(): MenuRow[] {
    const opt = (id: OptionId): MenuRow & { id: RowId } => {
      const i = choiceIndex(id);
      return { id: id as RowId, label: CHOICES[i].label, value: CHOICES[i].values[this.pickOf(i)].label };
    };
    const mode = this.picks ? this.modeNow() : 'versus';
    const all: MenuRow[] = [
      { ...opt('players'), drop: true },
      { ...opt('cpu'), dim: mode === 'versus', drop: true },
      { id: 'playingAs', label: 'Players', value: this.playingAs(), action: 'pickCharacters', picker: true },
      { ...opt('table'), label: 'Table & cups', value: this.tableLine(), action: 'pickTable', picker: true },
      opt('speed'),
      { id: 'rules', label: 'More rules', value: this.rulesLine(), action: 'rules', picker: true },
      { id: 'collection', label: 'Collection', action: 'collection' },
      { id: 'quick', label: 'Quick match', action: 'quick' },
      { id: 'daily', label: 'Daily challenge', action: 'daily' },
      { id: 'draft', label: 'Draft match', action: 'draft' },
      { id: 'online', label: 'Online match', action: 'online' },
      { id: 'characters', label: 'Characters', action: 'characters' },
      { id: 'account', label: this.accountInfo().label, action: 'account' },
      { id: 'leaderboard', label: 'Leaderboard', action: 'leaderboard' },
      { id: 'help', label: 'How to play', action: 'help' },
      { id: 'settings', label: 'Settings', action: 'settings' },
      { id: 'install', label: 'Get the app', action: 'install' },
      { id: 'mobile', label: 'Mobile mode', value: this.mobileOn ? 'On' : 'Off', action: 'toggleMobile' },
      { id: 'careerToggle', label: this.career ? 'Free play' : 'Career mode', action: 'careerToggle' },
    ];
    // (Optional call: rows() runs while the menu is still being built, before this hook is set.)
    const info = this.careerInfo?.();
    if (info) {
      all.push(
        { id: 'cNext', label: info.boss ? 'Boss battle' : 'Next match', value: info.next, action: 'careerNext' },
        { id: 'cLadder', label: 'The ladder', value: `${info.chapter} · ${info.rung}/${info.total}`, action: 'careerLadder', picker: true },
        { id: 'cDrills', label: 'Training', value: info.drills, action: 'careerDrills', picker: true },
        { id: 'cPlayer', label: 'My player', value: `Lv ${info.level}${info.points ? ` · ${info.points} point${info.points === 1 ? '' : 's'} to spend` : ''}`, action: 'careerPlayer', picker: true },
      );
    }
    if (this.career) all.find((r) => r.id === 'collection')!.action = 'careerPlayer';
    // On screen: the Collection card, then each group's heading, with the open group's rows under it.
    const byId = new Map(all.map((r) => [r.id, r]));
    // The Get the app bar sits between the career switch and the Collection card (not in the installed app).
    appCardShown = !!this.appVisible?.();
    const out: MenuRow[] = [byId.get('careerToggle')!, ...(appCardShown ? [byId.get('install')!] : []), byId.get('collection')!];
    for (const g of GROUPS) {
      out.push({ id: g.id, label: g.title, header: true, open: openGroup === g.id, value: this.groupSummary(g.id) });
      if (openGroup === g.id) for (const id of g.ids) if (byId.has(id)) out.push(byId.get(id)!);
    }
    return out;
  }

  /** Road to Masters is open to this player (the moderator, while it's in development). */
  careerAllowed: () => boolean = () => false;
  /** A word on the app for the Get the app row (installed, or how to get it). */
  appInfo: () => string = () => '';
  /** Show the Get the app card (not in the installed app). */
  appVisible: () => boolean = () => false;
  /** The career at a glance (null without a career save). */
  careerInfo: () => { next: string; boss: boolean; chapter: string; rung: number; total: number; level: number; points: number; drills: string } | null = () => null;
  /** Career mode was on when the settings were saved (put back once the account says it's allowed). */
  careerWanted = false;
  /** Career mode: the home screen shows the career instead of free play. */
  get career(): boolean {
    return GROUPS === CAREER_GROUPS;
  }
  set career(on: boolean) {
    if (on === this.career) return;
    GROUPS = on ? CAREER_GROUPS : FREE_GROUPS;
    this.careerWanted = on;
    openGroup = on ? 'gCareer' : 'gPlay';
    this.dropdown = null;
    this.openAt = typeof performance !== 'undefined' ? performance.now() : 0;
    const rows = this.rows();
    this.cursor = Math.max(0, rows.findIndex((r) => r.id === (on ? 'cNext' : 'quick')));
    this.onChange();
  }

  /** A closed group's one-line summary, shown on its heading. */
  groupSummary(id: GroupId): string {
    if (id === 'gCareer') {
      const info = this.careerInfo?.();
      return info ? `${info.boss ? 'BOSS' : 'Next'}: ${info.next}` : 'Start your career';
    }
    if (id === 'gMatch' && this.career) return `${this.optionValue('table')} · ball speed rises up the road`;
    if (id === 'gMatch') {
      const mode = this.optionValue('players');
      return `${this.modeNow() === 'versus' ? mode : `${mode} · ${this.optionValue('cpu')}`} · ${this.optionValue('speed')} speed`;
    }
    if (id === 'gPlay') return 'Quick · Daily · Draft · Online';
    return 'Characters · Profile · Settings';
  }

  /** The open group (null: all closed). Opening one closes the others. */
  get open(): GroupId | null {
    return openGroup;
  }
  set open(g: GroupId | null) {
    const here = this.rows()[this.cursor]?.id;
    openGroup = g;
    this.dropdown = null;
    // Keep the cursor on the same row (or on the heading if its row was folded away).
    const rows = this.rows();
    let k = rows.findIndex((r) => r.id === here);
    if (k < 0) k = rows.findIndex((r) => r.id === (here ? groupOfRow(here) : null));
    this.cursor = Math.max(0, k);
    this.openAt = typeof performance !== 'undefined' ? performance.now() : 0;
    this.onChange();
  }
  /** Open a group, or close it if it's the open one. */
  toggleGroup(g: GroupId): void {
    this.open = openGroup === g ? null : g;
    this.focus(g);
  }
  private openAt = 0;
  /** 0..1 as a just-opened group's rows slide in. */
  openAmount(now: number): number {
    const e = (now - this.openAt) / 180;
    return e >= 1 ? 1 : e <= 0 ? 0 : 1 - Math.pow(1 - e, 3);
  }

  /** The Table & cups row's value: the table and where it stands (the cup look is added by the home screen). */
  tableLine(): string {
    return CHOICES[TABLE_ROW].values[this.tablePick()].label;
  }

  /** The House rules row's summary. */
  rulesLine(): string {
    const v = (id: OptionId) => this.optionValue(id);
    const view = this.modeNow() === 'coop' ? '' : ` · ${v('view')}`;
    return `${v('formation')} · ${v('match')}${view} · Ski ${v('ski').toLowerCase()}`;
  }

  /** A setting's choices (for the Table and House rules screens and the drop-downs). */
  optionLabels(id: OptionId): string[] {
    return CHOICES[choiceIndex(id)].values.map((v) => v.label);
  }
  optionIndex(id: OptionId): number {
    return this.pickOf(choiceIndex(id));
  }
  optionValue(id: OptionId): string {
    return this.optionLabels(id)[this.optionIndex(id)];
  }
  /** Pick a setting's value by index (locked tables are refused). */
  setOption(id: OptionId, k: number): void {
    const ci = choiceIndex(id);
    if (k < 0 || k >= CHOICES[ci].values.length) return;
    if (ci === TABLE_ROW && this.tableLocked(DESIGN_ORDER[k])) return;
    if (this.picks[ci] === k) return;
    this.changeAt = { id: id as RowId, dir: Math.sign(k - this.picks[ci]), at: typeof performance !== 'undefined' ? performance.now() : 0 };
    this.picks[ci] = k;
    this.onChange();
  }

  // ------------------------------------------------------------ drop-down lists

  /** The open drop-down list (Mode or CPU level) and its highlighted entry, or null. */
  dropdown: { id: DropId; hi: number } | null = null;

  /** Mobile mode: only modes one person can play on one device. */
  private mobileOn = false;
  get mobile(): boolean {
    return this.mobileOn;
  }
  set mobile(on: boolean) {
    this.mobileOn = on;
    this.dropdown = null;
    // A mode that needs a second player on this device switches to 1v1 against the CPU.
    if (on && !this.dropChoices('players').includes(this.optionIndex('players'))) this.setOption('players', this.optionLabels('players').indexOf('1v1 vs CPU'));
  }

  /** The entries a drop-down list shows (indexes into the setting's values). */
  dropChoices(id: DropId): number[] {
    const labels = this.optionLabels(id);
    const all = labels.map((_, k) => k);
    return id === 'players' && this.mobileOn ? all.filter((k) => SOLO_MODES.includes(labels[k])) : all;
  }

  openDropdown(id: DropId): void {
    const list = this.dropChoices(id);
    this.dropdown = { id, hi: Math.max(0, list.indexOf(this.optionIndex(id))) };
    this.dropAt = typeof performance !== 'undefined' ? performance.now() : 0;
  }
  closeDropdown(): void {
    this.dropdown = null;
  }
  /** Pick entry `k` of the open list and close it. */
  chooseDropdown(k: number): void {
    const d = this.dropdown;
    if (!d) return;
    this.setOption(d.id, this.dropChoices(d.id)[k] ?? this.optionIndex(d.id));
    this.dropdown = null;
  }
  private dropAt = 0;
  /** 0..1 as the list unrolls. */
  dropAmount(now: number): number {
    const e = (now - this.dropAt) / 140;
    return e >= 1 ? 1 : e <= 0 ? 0 : 1 - Math.pow(1 - e, 2);
  }

  /** Where the open list's entries sit (menu coordinates): under its row, or above it if it would run off the bottom. */
  dropdownRects(portrait: MenuKind | boolean = false): Box[] {
    const d = this.dropdown;
    if (!d) return [];
    const r = rowRect(d.id, portrait);
    const n = this.dropChoices(d.id).length;
    const ih = 28;
    const k = kindOf(portrait);
    const bottom = k === 'portrait' ? 1110 : k === 'short' ? SH - 6 : MENU_H - 8;
    const below = r.y + r.h + 4 + n * ih <= bottom;
    const y0 = below ? r.y + r.h + 4 : r.y - 4 - n * ih;
    const x = r.x + Math.round(r.w * 0.38);
    return Array.from({ length: n }, (_, k) => ({ x, y: y0 + k * ih, w: r.w - Math.round(r.w * 0.38), h: ih }));
  }

  /** The list entry at a point, or -1. */
  dropdownAt(mx: number, my: number, portrait: MenuKind | boolean = false): number {
    return this.dropdownRects(portrait).findIndex((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  }

  private modeNow(): GameConfig['players']['mode'] {
    // (Asked several times a frame: worked out once per choice.)
    const k = this.picks[0];
    let m = MODE_OF.get(k);
    if (!m) {
      const cfg = makeConfig();
      CHOICES[0].values[k].apply(cfg);
      MODE_OF.set(k, (m = cfg.players.mode));
    }
    return m;
  }

  /**
   * Arrow keys. Up/down move to the next row above or below in the same
   * column (wrapping). Left/right change an option's value; on other rows
   * they hop to the nearest row in the other column.
   */
  move(dy: number, dx: number): void {
    const dd = this.dropdown;
    if (dd) {
      // An open list: up/down walk it; left/right close it.
      const n = this.dropChoices(dd.id).length;
      if (dy) dd.hi = (dd.hi + dy + n) % n;
      else if (dx) this.dropdown = null;
      return;
    }
    const rows = this.rows();
    // One column: up/down walk the rows (wrapping).
    if (dy) {
      this.cursor = (this.cursor + Math.sign(dy) + rows.length) % rows.length;
      return;
    }
    if (!dx) return;
    const row = rows[this.cursor];
    // On a heading: right opens the group, left closes it.
    if (row.header) {
      const g = row.id as GroupId;
      if (dx > 0 && openGroup !== g) this.open = g;
      else if (dx < 0 && openGroup === g) this.open = null;
      return;
    }
    const ci = choiceIndex(row.id);
    if (ci < 0 || row.action) return;
    const k = CHOICES[ci].values.length;
    if (CHOICES[ci].id === 'speed') {
      // The spectrum stops at its ends instead of wrapping around.
      const n = Math.max(0, Math.min(k - 1, this.picks[ci] + Math.sign(dx)));
      if (n !== this.picks[ci]) this.setSpeedStep(n);
      return;
    }
    // Mobile mode skips modes that need a second player on this device.
    do this.picks[ci] = (this.picks[ci] + dx + k) % k;
    while (CHOICES[ci].id === 'players' && this.mobileOn && !SOLO_MODES.includes(CHOICES[ci].values[this.picks[ci]].label));
    this.changeAt = { id: row.id, dir: Math.sign(dx), at: typeof performance !== 'undefined' ? performance.now() : 0 };
    this.onChange();
  }

  // ------------------------------------------------------------ animation and pointer

  /** The row under the pointer (hover effect), or null. */
  hover: RowId | null = null;
  private pressAt: { id: RowId; at: number } | null = null;
  private changeAt: { id: RowId | OptionId; dir: number; at: number } | null = null;
  private hoverT = new Map<RowId, number>();
  private slider: { x: number; y: number; w: number; h: number } | null = null;
  private lastFrame = 0;
  /** Where each row's value text sits (menu coordinates), from the last draw: for clicks on ◀ / ▶. */
  valueZones = new Map<RowId, { cx: number; l: number; r: number }>();

  /** Show a press on a row (pointer down, or Enter). */
  pressed(id: RowId): void {
    this.pressAt = { id, at: performance.now() };
  }

  private enterAt = 0;
  /** The home screen just came up: its panels and rows slide in again. */
  entered(): void {
    this.enterAt = typeof performance !== 'undefined' ? performance.now() : 0;
  }

  /** 0..1: how far a panel (or row) with this delay (ms) has slid in. */
  enterAmount(now: number, delay: number): number {
    if (!this.enterAt) return 1;
    const e = (now - this.enterAt - delay) / 320;
    if (e <= 0) return 0;
    if (e >= 1) return 1;
    return 1 - Math.pow(1 - e, 3);
  }

  /** 0..1 for about 380 ms after a press: a ripple spreading out from the row. */
  rippleAmount(id: RowId, now: number): number {
    if (!this.pressAt || this.pressAt.id !== id) return 0;
    const e = (now - this.pressAt.at) / 380;
    return e > 0 && e < 1 ? e : 0;
  }

  /** Seconds since the last drawn frame (capped), for easing. */
  frameDt(now: number): number {
    const dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    return dt;
  }

  /** 0..1: how hovered a row is, easing in and out. */
  hoverAmount(id: RowId, dt: number): number {
    const want = this.hover === id ? 1 : 0;
    const cur = this.hoverT.get(id) ?? 0;
    const next = cur + (want - cur) * (1 - Math.exp(-dt * 18));
    const v = Math.abs(next - want) < 0.01 ? want : next;
    this.hoverT.set(id, v);
    return v;
  }

  /** 0..1: a quick dip that springs back over about 160 ms after a press. */
  pressAmount(id: RowId, now: number): number {
    if (!this.pressAt || this.pressAt.id !== id) return 0;
    const e = (now - this.pressAt.at) / 160;
    if (e >= 1) return 0;
    return e < 0.3 ? e / 0.3 : 1 - (e - 0.3) / 0.7;
  }

  /** For a value that just changed: its direction, and 1..0 as the slide-in finishes (about 180 ms). */
  changeAmount(id: RowId | OptionId, now: number): { dir: number; e: number } | null {
    if (!this.changeAt || this.changeAt.id !== id) return null;
    const e = 1 - (now - this.changeAt.at) / 180;
    return e > 0 ? { dir: this.changeAt.dir, e: e * e } : null;
  }

  /** The selection highlight, gliding toward the selected row. */
  slide(target: { x: number; y: number; w: number; h: number }, dt: number, snap: boolean): { x: number; y: number; w: number; h: number } {
    const s = this.slider;
    if (!s || snap || dt === 0) return (this.slider = { ...target });
    const k = 1 - Math.exp(-dt * 20);
    const n = { x: s.x + (target.x - s.x) * k, y: s.y + (target.y - s.y) * k, w: s.w + (target.w - s.w) * k, h: s.h + (target.h - s.h) * k };
    const close = Math.abs(n.x - target.x) + Math.abs(n.y - target.y) + Math.abs(n.w - target.w) + Math.abs(n.h - target.h) < 1;
    return (this.slider = close ? { ...target } : n);
  }

  /** The Speed spectrum's notch (0 = Relaxed … 12 = Masters). */
  speedStep(): number {
    return this.picks[choiceIndex('speed')];
  }

  /** Move the Speed spectrum to a notch (clamped). */
  setSpeedStep(n: number): void {
    const ci = choiceIndex('speed');
    const k = Math.max(0, Math.min(SPEED_STEPS.length - 1, Math.round(n)));
    if (k === this.picks[ci]) return;
    const dir = Math.sign(k - this.picks[ci]);
    this.picks[ci] = k;
    this.changeAt = { id: 'speed', dir, at: typeof performance !== 'undefined' ? performance.now() : 0 };
    this.onChange();
  }

  /** The Speed notch under menu x `mx` on the bar (for clicks and drags). */
  speedStepAt(mx: number, portrait: MenuKind | boolean = false): number {
    const t = speedTrack(rowRect('speed', portrait));
    const f = (mx - t.x0) / (t.x1 - t.x0);
    return Math.max(0, Math.min(SPEED_STEPS.length - 1, Math.round(f * (SPEED_STEPS.length - 1))));
  }

  /**
   * A click (or tap) on row `i` at menu x `mx`: Mode and CPU level open (or
   * close) their lists, the Speed bar picks the notch under the pointer, and
   * other rows run their action.
   */
  click(i: number, mx: number, portrait: MenuKind | boolean = false): MenuAction {
    const rows = this.rows();
    const row = rows[i];
    if (!row) return null;
    this.cursor = i;
    this.pressed(row.id);
    if (row.header) {
      this.toggleGroup(row.id as GroupId);
      return null;
    }
    if (row.action) return row.action;
    if (row.drop) {
      const id = row.id as DropId;
      if (this.dropdown?.id === id) this.dropdown = null;
      else this.openDropdown(id);
      return null;
    }
    if (row.id === 'speed') {
      // The bar: a click picks the notch under the pointer.
      this.setSpeedStep(this.speedStepAt(mx, portrait));
      return null;
    }
    return null;
  }

  /** Activate the current row: a drop-down opens (or picks the highlighted entry); action rows return their action. */
  activate(): MenuAction {
    if (this.dropdown) {
      this.chooseDropdown(this.dropdown.hi);
      return null;
    }
    const row = this.rows()[this.cursor];
    this.pressed(row.id);
    if (row.header) {
      this.toggleGroup(row.id as GroupId);
      return null;
    }
    if (row.action) return row.action;
    if (row.drop) {
      this.openDropdown(row.id as DropId);
      return null;
    }
    this.move(0, 1);
    return null;
  }

  private peeked: { key: string; base: GameConfig; cfg: GameConfig } | null = null;
  /**
   * The game the menu is set to, for reading only (labels, the backdrop's table): kept between calls
   * while the picks stay the same, instead of built afresh several times a frame. Don't change it.
   */
  peekConfig(base: GameConfig): Readonly<GameConfig> {
    const key = `${CHOICES.map((_, i) => this.pickOf(i)).join(',')}|${this.mySide}|${Object.values(this.control).join(',')}`;
    if (!this.peeked || this.peeked.key !== key || this.peeked.base !== base) this.peeked = { key, base, cfg: this.config(base) };
    return this.peeked.cfg;
  }

  config(base: GameConfig = makeConfig()): GameConfig {
    const cfg = structuredClone(base);
    CHOICES.forEach((c, i) => c.values[this.pickOf(i)].apply(cfg));
    cfg.players.mySide = cfg.players.mode === 'coop' ? 'A' : this.mySide;
    if (cfg.players.partner) {
      cfg.players.control = { ...PARTNER_CONTROL };
      cfg.players.mySide = 'A';
    } else if (cfg.players.mode === 'custom') {
      cfg.players.control = { ...this.control };
      cfg.players.mySide = customSide(cfg);
    }
    return cfg;
  }
}

/** The Speed bar's thumb position (it glides between notches). */
const speedThumb = new WeakMap<Menu, number>();

/** The menu is laid out on a 1131×660 design (560×1070 in portrait) and scaled (uniformly, centered) to the screen. */
export const MENU_W = 1131;
export const MENU_H = 660;
export function menuLayout(v: View): { s: number; ox: number; oy: number; portrait: boolean; kind: MenuKind } {
  const portrait = isPortrait(v);
  const kind: MenuKind = portrait ? 'portrait' : v.height < 540 ? 'short' : 'wide';
  const W = portrait ? 560 : MENU_W;
  const H = portrait ? 1000 : kind === 'short' ? SH : MENU_H;
  const s = Math.min(v.width / W, v.height / H);
  return { s, ox: (v.width - W * s) / 2, oy: portrait ? Math.max(0, (v.height - H * s) / 2) : (v.height - H * s) / 2, portrait, kind };
}

/** The end screens keep the landscape design (they're small panels). */
function endLayout(v: View): { s: number; ox: number; oy: number } {
  const s = Math.min(v.width / MENU_W, v.height / MENU_H) * (isPortrait(v) ? 1.6 : 1);
  const sc = Math.min(s, v.width / 680);
  return { s: sc, ox: (v.width - MENU_W * sc) / 2, oy: (v.height - MENU_H * sc) / 2 };
}

let logoCache: HTMLCanvasElement | null = null;
/**
 * The logo, "PONG ZIMULATOR", drawn small and scaled up with hard pixel
 * edges. The Z is a gold Greek capital zeta (Ζ), for Zeta Psi.
 */
/** The title, drawn small (two lines: a big "PONG", then "ZIMULATOR") and scaled up with hard pixel edges. */
function bigLogo(theme: Theme): HTMLCanvasElement {
  if (logoCache) return logoCache;
  const m = theme.menu;
  // Fonts differ between devices, so each part's lettering is measured and the lines are placed by
  // their ink: "ZIMULATOR" sits a fixed few pixels under "PONG" everywhere, with a big gold zeta
  // (a drop cap reaching up toward "PONG", its foot on the line's baseline).
  // The art is 100×50; the layout reads where its ink landed (logoInk).
  const PONG = 'bold 25px monospace';
  const REST = 'bold 15px monospace';
  const GAP = 4;
  const scratch = document.createElement('canvas');
  scratch.width = 64;
  scratch.height = 64;
  const sx = scratch.getContext('2d', { willReadFrequently: true })!;
  sx.textBaseline = 'top';
  /** The inked rows and columns of `text` drawn at (0, 0) with its 1-px shadow. */
  const inkOf = (text: string, font: string) => {
    sx.clearRect(0, 0, 64, 64);
    sx.font = font;
    sx.fillStyle = '#000';
    sx.fillText(text, 1, 1);
    sx.fillText(text, 0, 0);
    const d = sx.getImageData(0, 0, 64, 64).data;
    let t = 64, b = -1, l = 64, r = -1;
    for (let py = 0; py < 64; py++)
      for (let px = 0; px < 64; px++)
        if (d[(py * 64 + px) * 4 + 3] > 40) {
          if (py < t) t = py;
          if (py > b) b = py;
          if (px < l) l = px;
          if (px > r) r = px;
        }
    return b < 0 ? { t: 0, b: 0, l: 0, r: 0 } : { t, b, l, r };
  };
  const pong = inkOf('P', PONG);
  const im = inkOf('IMULATOR'.slice(0, 2), REST);
  const lineTop = pong.b + 1 + GAP;
  const imY = lineTop - im.t + 2;
  const base = imY + im.b;
  // The biggest zeta (up to 30px) whose top stays a pixel clear of "PONG".
  let zFont = 'bold 19px serif';
  let zInk = inkOf('\u0396', zFont);
  for (let px = 30; px >= 19; px--) {
    const f = `bold ${px}px serif`;
    const k = inkOf('\u0396', f);
    if (base - (k.b - k.t) >= pong.b + 3) {
      zFont = f;
      zInk = k;
      break;
    }
  }
  const zY = base - zInk.b;
  const c = document.createElement('canvas');
  c.width = 100;
  c.height = 50;
  const x = c.getContext('2d')!;
  x.textBaseline = 'top';
  const word = (text: string, px: number, py: number, font: string, fill: string) => {
    x.font = font;
    x.fillStyle = m.logoShadow;
    x.fillText(text, px + 1, py + 1);
    x.fillStyle = fill;
    x.fillText(text, px, py);
    return x.measureText(text).width;
  };
  word('PONG', 1, 0, PONG, m.logo);
  word('\u0396', 1 - zInk.l, zY, zFont, m.accent);
  word('IMULATOR', 1 - zInk.l + zInk.r + 2 - im.l, imY, REST, m.logo);
  // Where the lettering actually landed: the layout lines this up.
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let py = 0; py < c.height; py++)
    for (let px = 0; px < c.width; px++)
      if (d[(py * c.width + px) * 4 + 3] > 40) {
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
  if (x1 >= 0) logoInk = { x0, y0, x1, y1 };
  logoCache = c;
  return c;
}

/** A key cap's width (without the space after it). */
function keyCapW(label: string): number {
  return Math.max(26, pixelTypeWidth(label, 1) + 16);
}
function keyCap(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, label: string): number {
  const w = keyCapW(label);
  panel(ctx, theme, x, y - 2, w, 26, theme.colors.uiEdge, theme.menu.key);
  pxText(ctx, label, x + w / 2 + 1, y + 10, 1, INK.cream, 'center');
  return w + 5;
}

/** What the title screen shows besides the rows: the player's progress and picks. */
export interface MenuExtras {
  /** Career mode: the career's level, XP and what unlocks next (shown on the Collection card instead). */
  career?: { level: number; into: number; span: number; next: string; points: number } | null;
  /** The cup look in words ("Red party cup · Lager"), for the Table & cups row. */
  cupLine?: string;
  level: number;
  xpInto: number;
  xpSpan: number;
  /** Loot boxes waiting to be opened (0 = none), and whether anything is left to unlock. */
  boxes: number;
  nothingLeft: boolean;
  /** Character cosmetics unlocked since the player last looked. */
  newRewards: number;
  /** Owner: characters waiting for review. */
  pending: number;
  offline: boolean;
  /** Why games don't earn XP right now (no approved profile), if so. */
  progressNote?: string;
  /** The moderator: everything is unlocked, no loot boxes. */
  allAccess?: boolean;
  /** Everything is unlocked for every player for now (not just the moderator). */
  openToAll?: boolean;
  /** The picked characters' sprites (null = random). */
  team: (Sprite | null)[];
  /** The picked table's painted top. */
  tableArt: HTMLCanvasElement | null;
  /** Against the CPU: the CPU team's picked sprites (null = random). */
  otherTeam?: (Sprite | null)[];
  /** Which team the player is on (the Players row shows Team A, then Team B). */
  myTeamId?: 'A' | 'B';
  /** The player's profile name and its style (null = no profile). */
  me?: { name: string; style: NameStyle } | null;
}

const NO_EXTRAS: MenuExtras = { level: 1, xpInto: 0, xpSpan: 150, boxes: 0, nothingLeft: false, newRewards: 0, pending: 0, offline: true, team: [], tableArt: null };

/** Shade left to right in a few hard-edged bands, from one rgba color to another. */
function bandShade(ctx: CanvasRenderingContext2D, w: number, h: number, from: string, to: string): void {
  const parse = (s: string) => (s.match(/[\d.]+/g) ?? ['0', '0', '0', '0']).map(Number);
  const a = parse(from);
  const b = parse(to);
  const N = 6;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    const mix = a.map((v, j) => v + (b[j] - v) * k);
    ctx.fillStyle = `rgba(${Math.round(mix[0])},${Math.round(mix[1])},${Math.round(mix[2])},${mix[3].toFixed(3)})`;
    const x0 = Math.round((w * i) / N);
    ctx.fillRect(x0, 0, Math.round((w * (i + 1)) / N) - x0, h);
  }
}

export function drawMenu(ctx: CanvasRenderingContext2D, theme: Theme, screen: View, menu: Menu, note: string, extras: MenuExtras = NO_EXTRAS): void {
  const m = theme.menu;
  // Darken the live demo behind, more on the left where the text is.
  // In hard steps (pixel-art banding), not a smooth gradient.
  bandShade(ctx, screen.width, screen.height, m.shadeLeft, m.shadeRight);
  const L = menuLayout(screen);
  ctx.save();
  ctx.translate(L.ox, L.oy);
  ctx.scale(L.s, L.s);
  drawMenuBody(ctx, theme, menu, note, extras, L.kind);
  ctx.restore();
  // The update number, small and dim in the bottom-left corner.
  ctx.save();
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(220, 205, 180, 0.38)';
  ctx.fillText(updateLabel(), 8, screen.height - 6);
  ctx.restore();
}

const spriteCanvases = new WeakMap<Sprite, HTMLCanvasElement>();
function spriteCanvas(sp: Sprite): HTMLCanvasElement {
  let c = spriteCanvases.get(sp);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = sp.w;
  c.height = sp.h;
  const x = c.getContext('2d')!;
  sp.pixels.forEach((col, i) => {
    if (!col) return;
    x.fillStyle = col;
    x.fillRect(i % sp.w, Math.floor(i / sp.w), 1, 1);
  });
  spriteCanvases.set(sp, c);
  return c;
}

/** A small red count badge (reward alerts), pulsing gently. */
function badge(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, text: string, pulse = true): void {
  ctx.font = theme.fonts.label;
  const w = Math.max(22, ctx.measureText(text).width + 12);
  const t = pulse ? (Math.sin(performance.now() / 260) + 1) / 2 : 0;
  ctx.fillStyle = `rgba(255, 90, 70, ${0.25 + 0.35 * t})`;
  ctx.fillRect(x - w / 2 - 3, y - 14, w + 6, 28);
  ctx.fillStyle = '#0d0b09';
  ctx.fillRect(x - w / 2 - 1, y - 12, w + 2, 24);
  ctx.fillStyle = theme.colors.bad;
  ctx.fillRect(x - w / 2, y - 11, w, 22);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

/** A pixel crate (the loot box), lid lifting when there's something inside. */
function crate(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, ready: boolean): void {
  const gold = theme.menu.accent;
  const lift = ready ? Math.max(0, Math.sin(performance.now() / 300)) * 4 : 0;
  ctx.fillStyle = '#0d0b09';
  ctx.fillRect(x - 2, y + 12, 52, 34);
  ctx.fillStyle = '#3a2416';
  ctx.fillRect(x, y + 14, 48, 30);
  ctx.fillStyle = gold;
  ctx.fillRect(x, y + 14, 48, 3);
  ctx.fillRect(x, y + 41, 48, 3);
  ctx.fillRect(x, y + 14, 3, 30);
  ctx.fillRect(x + 45, y + 14, 3, 30);
  ctx.font = 'bold 16px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ζ', x + 24, y + 30);
  ctx.fillStyle = '#0d0b09';
  ctx.fillRect(x - 4, y + 1 - lift, 56, 14);
  ctx.fillStyle = gold;
  ctx.fillRect(x - 2, y + 3 - lift, 52, 10);
  if (ready) {
    ctx.fillStyle = `rgba(255, 224, 138, ${0.35 + 0.35 * Math.sin(performance.now() / 300)})`;
    ctx.fillRect(x + 4, y + 13 - lift, 40, Math.max(1, lift));
  }
}

function drawMenuBody(ctx: CanvasRenderingContext2D, theme: Theme, menu: Menu, note: string, ex: MenuExtras, kind: MenuKind): void {
  const portrait = kind === 'portrait';
  const short = kind === 'short';
  // (The logo first: measuring its lettering settles where everything on the left goes.)
  const lg = bigLogo(theme);
  noteLineShown = (short || kind === 'wide') && !!note;
  const RR = layoutFor(kind, menu.open) as Record<RowId, Box>;
  const c = theme.colors;
  const m = theme.menu;

  // The title, big: "PONG" over "ZIMULATOR", its lettering lined up with the bars under it.
  ctx.imageSmoothingEnabled = false;
  const nowT = performance.now();
  const le = menu.enterAmount(nowT, 0);
  const car = menu.career;
  const left = leftStack(kind, car);
  const ls = left.scale;
  // Tall screens center the title; landscape ones line its left edge up with the bars.
  const lx = portrait ? left.title.x + Math.round((left.title.w - left.ink.w) / 2) - logoInk.x0 * ls : left.title.x - logoInk.x0 * ls;
  const ly = left.title.y - logoInk.y0 * ls;
  const ink = { x: lx + logoInk.x0 * ls, y: left.title.y, w: left.ink.w, h: left.ink.h };
  ctx.save();
  ctx.globalAlpha = le;
  ctx.drawImage(lg, lx, ly - (1 - le) * 20, lg.width * ls, lg.height * ls);
  ctx.restore();
  // Every few seconds a band of light sweeps across the title.
  const sweep = (nowT % 5200) / 900;
  if (sweep < 1 && le >= 1 && !reducedMotion()) ctx.drawImage(logoShine(lg, sweep), lx, ly, lg.width * ls, lg.height * ls);
  // Career mode: "ROAD TO MASTERS" under the title, in bright gold.
  const sw = ink.w;
  const titleBottom = ink.y + ink.h;
  if (car && le > 0) {
    ctx.save();
    ctx.globalAlpha = le;
    const pulse = 0.5 + 0.5 * Math.sin(nowT / 500);
    // A pixel halo (the lettering in gold, one pixel out each way) that pulses, instead of a soft glow.
    const rs = subtitleScale(kind);
    // (drawPixelType centers on y: the lettering's top sits one title line gap under ZIMULATOR.)
    const subY = titleBottom + subtitleGap(ls) + 4.5 * rs;
    ctx.save();
    ctx.globalAlpha *= 0.25 + 0.3 * pulse;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawPixelType(ctx, 'ROAD TO MASTERS', ink.x + sw / 2 + dx * rs, subY + dy * rs, rs, { top: '#ffb000', bottom: '#ffb000', outline: '#ffb000', shadow: null }, 'center');
    ctx.restore();
    drawPixelType(ctx, 'ROAD TO MASTERS', ink.x + sw / 2, subY, rs, { top: '#fff6c8', bottom: '#ffb000', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' }, 'center');
    ctx.restore();
  }
  // Twinkling pixel sparkles round the title, one after another.
  if (le > 0) {
    ctx.save();
    const cols = ['#4fd6c4', '#ffd166', '#ff8a6b', '#c9b8ff'];
    const spots = [
      [0.02, 0.05],
      [0.62, -0.02],
      [0.9, 0.42],
      [0.47, 0.5],
      [0.98, 0.95],
      [-0.03, 0.72],
    ];
    spots.forEach(([fx, fy], k) => {
      const t = ((nowT / 1000 + k * 0.9) % 5.4) / 0.9;
      if (t > 1) return;
      const a = Math.sin(t * Math.PI);
      const px = Math.round(ink.x + fx * sw);
      const py = Math.round(ink.y + fy * ink.h);
      const u = Math.max(2, Math.round(ls / 2));
      ctx.globalAlpha = le * a;
      ctx.fillStyle = k % 2 ? '#fff6d6' : cols[k % 4];
      ctx.fillRect(px - u / 2, py - u * 2.5, u, u * 5);
      ctx.fillRect(px - u * 2.5, py - u / 2, u * 5, u);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - u / 2, py - u / 2, u, u);
    });
    ctx.restore();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Each group: a pixel frame round its heading (and its rows, when open), in the group's own color.
  const openAmt = menu.openAmount(nowT);
  GROUPS.forEach((g, gi) => {
    const hb = RR[g.id];
    const look = GROUP_LOOK[g.id];
    const isOpen = menu.open === g.id;
    const ids = isOpen ? g.ids : [];
    const last = ids.length ? RR[ids[ids.length - 1]] : hb;
    const bottom = ids.length ? hb.y + hb.h + (last.y + last.h + 10 - hb.y - hb.h) * openAmt : hb.y + hb.h;
    const e = menu.enterAmount(nowT, 60 + gi * 60);
    if (e <= 0) return;
    ctx.save();
    ctx.globalAlpha = e;
    ctx.translate((1 - e) * 24, 0);
    // A chunky ink drop shadow, like an arcade button standing off the screen.
    const sh = short ? 4 : 7;
    ctx.fillStyle = 'rgba(8, 5, 3, 0.7)';
    ctx.fillRect(hb.x + sh, hb.y + sh, hb.w, bottom - hb.y + 4);
    pixelFrame(ctx, hb.x, hb.y, hb.w, bottom - hb.y + 4, { edge: isOpen ? look.color : shadeHex(look.color, 0.8), fill: m.panel, accent: look.color, ink: c.ink });
    // The heading itself: a rich block of the group's color in bands (lit top, deep bottom), a
    // bright bevel line along the top, pixel sparkle dots, and a thick color band down the left edge.
    const hy = hb.y + 4;
    const hh = hb.h - 6;
    const bands = [0.62, 0.52, 0.44, 0.36];
    bands.forEach((f, k) => {
      ctx.fillStyle = shadeHex(look.color, f);
      ctx.fillRect(hb.x + 4, Math.round(hy + (hh * k) / bands.length), hb.w - 8, Math.ceil(hh / bands.length));
    });
    ctx.fillStyle = hexA('#ffffff', 0.28);
    ctx.fillRect(hb.x + 6, hy + 2, hb.w - 12, short ? 2 : 3);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(hb.x + 6, hy + hh - (short ? 3 : 5), hb.w - 12, short ? 2 : 3);
    const dotU = short ? 2 : 3;
    for (let k = 0; k < 6; k++) {
      const tw = (Math.sin(nowT / 600 + k * 1.7 + gi) + 1) / 2;
      ctx.fillStyle = hexA('#ffffff', 0.12 + 0.25 * tw);
      ctx.fillRect(Math.round(hb.x + hb.w * (0.42 + k * 0.09)), Math.round(hy + hh * (0.2 + ((k * 37) % 60) / 100)), dotU, dotU);
    }
    ctx.fillStyle = look.color;
    ctx.fillRect(hb.x + 4, hb.y + 4, 8, bottom - hb.y - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(hb.x + 10, hb.y + 4, 2, bottom - hb.y - 4);
    if (ids.length) {
      ctx.fillStyle = look.color;
      ctx.fillRect(hb.x + 14, hb.y + hb.h - 2, (hb.w - 28) * openAmt, 2);
    }
    ctx.restore();
  });
  /** A row's entrance (after its group), as alpha and a slide. */
  const rowIn = (id: RowId) => {
    const gid = groupOfRow(id);
    // The group's place among the groups on screen now (career and free play show different sets).
    const gi = gid ? GROUPS.findIndex((g) => g.id === gid) : -1;
    if (gid && gi >= 0 && !isGroup(id)) {
      // Rows of a group that just opened fade in one after another.
      const k = GROUPS[gi].ids.indexOf(id);
      return Math.min(menu.enterAmount(nowT, 110 + gi * 60 + k * 28), Math.max(0, Math.min(1, menu.openAmount(nowT - k * 25))));
    }
    return menu.enterAmount(nowT, gi < 0 ? 40 : 60 + gi * 60);
  };
  const enterRow = (id: RowId): boolean => {
    const e = rowIn(id);
    if (e <= 0) return false;
    ctx.globalAlpha = e;
    ctx.translate((1 - e) * (isGroup(id) ? 24 : -14), 0);
    return true;
  };

  const rows = menu.rows();
  const now = performance.now();
  const dt = menu.frameDt(now);
  const curRow = rows[menu.cursor];
  // Rows: chunky pixel boxes, an ink outline with notched corners, a colored edge, a lit top and a dark base.
  const rowBox = (r: { x: number; y: number; w: number; h: number }, edge: string, fill: string) => {
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    const w = Math.round(r.w);
    const hh = Math.round(r.h);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(x + 2, y + hh + 1, w - 4, 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(x + 1, y - 1, w - 2, hh + 2);
    ctx.fillRect(x - 1, y + 1, w + 2, hh - 2);
    ctx.fillRect(x, y, w, hh);
    ctx.fillStyle = fill;
    ctx.fillRect(x + 1, y + 1, w - 2, hh - 2);
    ctx.fillStyle = edge;
    ctx.fillRect(x + 2, y + 1, w - 4, 1);
    ctx.fillRect(x + 1, y + 2, 1, hh - 4);
    ctx.fillRect(x + w - 2, y + 2, 1, hh - 4);
    ctx.fillStyle = 'rgba(255, 240, 210, 0.07)';
    ctx.fillRect(x + 2, y + 2, w - 4, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 2, y + hh - 3, w - 4, 2);
  };
  // Every row's own box first; then the gold highlight glides over to the selected row.
  for (const row of rows) {
    if (row.id === 'collection' || row.id === 'careerToggle' || row.id === 'install' || row.header || row === curRow) continue;
    const play = row.id === 'quick' || row.id === 'daily' || row.id === 'draft' || row.id === 'online';
    ctx.save();
    if (enterRow(row.id)) rowBox(RR[row.id], play ? m.accent : hexA(groupColor(row.id), 0.5), play ? m.rowPlay : m.row);
    ctx.restore();
  }
  const selfDrawn = (id: RowId) => id === 'collection' || id === 'careerToggle' || id === 'install';
  const slid = menu.slide(RR[curRow.id], dt, selfDrawn(curRow.id));
  if (!selfDrawn(curRow.id) && rowIn(curRow.id) > 0) {
    const pk = menu.pressAmount(curRow.id, now);
    const sh = pk * 1.5;
    ctx.save();
    enterRow(curRow.id);
    ctx.save();
    // The highlight breathes gently.
    const hl = groupColor(curRow.id);
    // A pixel halo round it (two hard rings of the highlight color) that breathes, not a soft glow.
    const br = 0.5 + 0.5 * Math.sin(now / 380);
    ctx.fillStyle = hexA(hl, (0.22 + 0.2 * br) * (1 - pk));
    ctx.fillRect(slid.x - 5 + sh, slid.y - 5 + sh, slid.w + 10 - sh * 2, slid.h + 10 - sh * 2);
    ctx.fillStyle = hexA(hl, (0.3 + 0.25 * br) * (1 - pk));
    ctx.fillRect(slid.x - 3 + sh, slid.y - 3 + sh, slid.w + 6 - sh * 2, slid.h + 6 - sh * 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(slid.x - 1 + sh, slid.y - 1 + sh, slid.w + 2 - sh * 2, slid.h + 2 - sh * 2);
    ctx.restore();
    ctx.fillStyle = hl;
    ctx.fillRect(slid.x + 1 + sh, slid.y + 1 + sh, slid.w - 2 - sh * 2, slid.h - 2 - sh * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(slid.x + 2 + sh, slid.y + 2 + sh, slid.w - 4 - sh * 2, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(slid.x + 2 + sh, slid.y + slid.h - 4 - sh, slid.w - 4 - sh * 2, 3);
    ctx.restore();
  }

  rows.forEach((row, i) => {
    const r = RR[row.id];
    const on = i === menu.cursor;
    const play = row.id === 'quick' || row.id === 'daily' || row.id === 'draft' || row.id === 'online';
    const card = row.id === 'collection';
    const ht = menu.hoverAmount(row.id, dt);
    const pk = menu.pressAmount(row.id, now);
    ctx.save();
    if (!enterRow(row.id)) {
      ctx.restore();
      return;
    }
    // A press sends a ripple out from the row.
    const rp = menu.rippleAmount(row.id, now);
    if (rp) {
      const g = 2 + rp * 12;
      ctx.save();
      ctx.globalAlpha *= (1 - rp) * 0.9;
      ctx.strokeStyle = m.accentWarm;
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - g, r.y - g, r.w + g * 2, r.h + g * 2);
      ctx.restore();
    }
    // A press dips the row slightly toward its center.
    if (pk) {
      const s = 1 - 0.03 * pk;
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(s, s);
      ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
    }
    if (card) {
      drawCollectionCard(ctx, theme, r, on || ht > 0.5, ex);
      ctx.restore();
      return;
    }
    if (row.id === 'careerToggle') {
      drawCareerToggle(r, on || ht > 0.5);
      ctx.restore();
      return;
    }
    if (row.id === 'install') {
      drawAppCard(r, on || ht > 0.5);
      ctx.restore();
      return;
    }
    if (ht && !on) {
      // Hover: the row warms up, with an accent bar sliding in on its left edge.
      ctx.fillStyle = `rgba(255, 228, 160, ${0.08 * ht})`;
      ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      ctx.fillStyle = m.accent;
      ctx.fillRect(r.x + 2, r.y + 2, Math.round(3 * ht), r.h - 4);
    }
    ctx.translate(on ? 0 : Math.round(ht * 3), 0);
    drawRowText(row, r, on, play);
    ctx.restore();
  });
  drawDropdown();
  return drawNotes();

  /**
   * The switch between free play and Road to Masters, above the Collection card: a gold bar with the
   * trophy (free play → career) or a teal one with the cup (career → free play). Players without
   * access see a gray, locked bar saying it's coming.
   */
  function drawCareerToggle(r: Box, on: boolean): void {
    // One line on phones (either way up): the small second line would be too tiny to read there.
    const short = kind !== 'wide';
    const allowed = menu.careerAllowed();
    const career = menu.career;
    const col = !allowed ? '#6d6a66' : career ? '#4fd6c4' : '#ffb84d';
    const fill = !allowed ? 'rgba(30, 28, 26, 0.92)' : on ? hexA(col, 0.35) : 'rgba(18, 14, 8, 0.92)';
    pixelFrame(ctx, r.x, r.y, r.w, r.h, { edge: on && allowed ? '#fff1b8' : col, fill, accent: col, ink: c.ink });
    ctx.fillStyle = col;
    ctx.fillRect(r.x + 4, r.y + 4, 6, r.h - 8);
    const mid = r.y + r.h / 2;
    const u = r.h >= 40 ? 2 : 1;
    const icon = !allowed ? lockIcon() : iconCanvas(career ? 'gMatch' : 'gCareer');
    if (!allowed) ctx.globalAlpha *= 0.85;
    ctx.drawImage(icon, r.x + 18, Math.round(mid - 8 * u), 16 * u, 16 * u);
    const tx = r.x + 18 + 16 * u + 12;
    const big = short ? 2 : 3;
    if (!allowed) {
      pxText(ctx, 'Career mode', tx, mid - (short ? 0 : 6), big, INK.dim, 'left', r.w - (tx - r.x) - 16);
      if (!short) pxText(ctx, 'In development', tx + 2, mid + 12, 1, INK.dim);
      else pxText(ctx, '(in development)', r.x + r.w - 12, mid, 1, INK.dim, 'right');
      return;
    }
    const ink = career ? INK.teal : { top: '#fff6c8', bottom: '#ffb000', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
    pxText(ctx, career ? 'Free play' : 'Career mode', tx, mid - (short ? 0 : 6), big, ink);
    if (!short) pxText(ctx, career ? 'Back to free play & online' : 'Road to Masters', tx + 2, mid + 12, 1, INK.dim);
    pxText(ctx, '▶', r.x + r.w - 16, mid, big, ink, 'right');
  }

  /**
   * Get the app: a slim bar under the career switch, in the same style, in hot pink with a pixel
   * phone. Its stripe breathes gently, so it's noticed without flashing (still with reduced motion).
   * Its text starts where the career bar's does, so the two read as a pair.
   */
  function drawAppCard(r: Box, on: boolean): void {
    const short = kind !== 'wide';
    const col = '#ff5fb8';
    const breathe = reducedMotion() ? 0.4 : 0.5 + 0.5 * Math.sin(performance.now() / 700);
    pixelFrame(ctx, r.x, r.y, r.w, r.h, { edge: on ? '#ffd0ea' : col, fill: on ? hexA(col, 0.32) : 'rgba(18, 14, 8, 0.92)', accent: col, ink: c.ink });
    ctx.fillStyle = col;
    ctx.fillRect(r.x + 4, r.y + 4, 6, r.h - 8);
    ctx.fillStyle = `rgba(255, 240, 248, ${(0.1 + 0.35 * breathe).toFixed(2)})`;
    ctx.fillRect(r.x + 4, r.y + 4, 6, r.h - 8);
    const mid = r.y + r.h / 2;
    // A pixel phone (6×10 with an ink rim) with a teal screen, centered where the career bar's icon is.
    const pu = r.h >= 44 ? 3 : 2;
    const pw = 6 * pu;
    const ph = 10 * pu;
    const px = Math.round(r.x + 18 + 16 - pw / 2);
    const py = Math.round(mid - ph / 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(px - pu, py - pu, pw + 2 * pu, ph + 2 * pu);
    ctx.fillStyle = '#efe6f4';
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#4fd6c4';
    ctx.fillRect(px + pu, py + pu, pw - 2 * pu, ph - 3 * pu);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(px + pu, py + pu, pu, pu * 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(px + Math.floor(pw / 2) - Math.floor(pu / 2), py + ph - Math.round(1.5 * pu), pu, pu);
    const tx = r.x + 18 + 32 + 12;
    const big = short ? 2 : 3;
    const ink = on ? INK.dark : { top: '#ffe3f4', bottom: '#ff5fb8', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
    const tw = pxText(ctx, 'Get the app', tx, mid, big, ink, 'left', r.w - (tx - r.x) - 40);
    pxText(ctx, '▶', r.x + r.w - 16, mid, big, ink, 'right');
    // How to get it (installed, add to home screen…), if there's room between the words and the arrow.
    const room = r.x + r.w - 16 - big * 6 - 12 - (tx + tw + 16);
    if (room >= 48) pxText(ctx, menu.appInfo(), r.x + r.w - 16 - big * 6 - 12, mid, 1, on ? INK.dark : INK.dim, 'right', room);
  }

  /** The open drop-down list (Mode or CPU level): every choice at once, the current one starred. */
  function drawDropdown(): void {
    const d = menu.dropdown;
    if (!d) return;
    const boxes = menu.dropdownRects(kind);
    if (!boxes.length) return;
    const choices = menu.dropChoices(d.id);
    const labels = choices.map((k) => menu.optionLabels(d.id)[k]);
    const cur = choices.indexOf(menu.optionIndex(d.id));
    const e = menu.dropAmount(now);
    const x = boxes[0].x;
    const y0 = boxes[0].y;
    const w = boxes[0].w;
    const hgt = boxes.length * boxes[0].h;
    const up = boxes[0].y < RR[d.id].y;
    const shown = Math.max(1, Math.round(hgt * e));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 12, up ? y0 + hgt - shown - 12 : y0 - 12, w + 24, shown + 24);
    ctx.clip();
    pixelFrame(ctx, x - 8, y0 - 8, w + 16, hgt + 16, { edge: m.accent, fill: 'rgba(14, 12, 10, 0.97)', accent: m.accent, ink: c.ink });
    boxes.forEach((b, k) => {
      const hi = k === d.hi;
      if (hi) {
        ctx.fillStyle = c.activeRing;
        ctx.fillRect(b.x, b.y + 1, b.w, b.h - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(b.x, b.y + 1, b.w, 2);
      } else if (k > 0) {
        ctx.fillStyle = 'rgba(255, 240, 210, 0.06)';
        ctx.fillRect(b.x + 6, b.y, b.w - 12, 1);
      }
      const ink = hi ? INK.dark : k === cur ? INK.gold : INK.cream;
      pxText(ctx, `${k === cur ? '★ ' : ''}${labels[k]}`, b.x + 12, b.y + b.h / 2, 2, ink, 'left', b.w - 24);
    });
    ctx.restore();
  }

  /** The Speed row: a spectrum from Relaxed (left) to Masters (right), with a thumb on the picked notch. */
  function drawSpeedBar(r: { x: number; y: number; w: number; h: number }, on: boolean): void {
    const n = SPEED_STEPS.length;
    const k = menu.speedStep();
    const t = speedTrack(r);
    const xAt = (i: number) => t.x0 + ((t.x1 - t.x0) * i) / (n - 1);
    const top = r.y + 14;
    const ink = on ? c.activeText : '#fff4dc';
    pxText(ctx, 'Speed', r.x + 14, top, 2, on ? INK.dark : INK.dim);
    // The value, and how its pace compares with Normal.
    const st = SPEED_STEPS[k];
    const pace = Math.round((st.timeScale / SPEED_STEPS[SPEED_MID].timeScale) * 100);
    const vw = pxText(ctx, st.label, r.x + r.w - 14, top, 2, on ? INK.dark : INK.cream, 'right');
    ctx.save();
    ctx.globalAlpha *= 0.8;
    pxText(ctx, k === SPEED_MID ? 'realistic pace' : `${pace}% pace`, r.x + r.w - 26 - vw, top, 1, on ? INK.dark : INK.dim, 'right');
    ctx.restore();
    // The track: cool on the slow end, warm toward Masters.
    // In hard color steps (one per speed notch), pixel style.
    const TRACK = ['#3fb59a', '#4fd6c4', '#a8f0e6', '#e6d6a8', '#e8c547', '#ffd166', '#ff9a3c', '#ff8a3a', '#d4682c', '#ff6a5c', '#d6342c'];
    const steps = (x1: number, alpha: number) => {
      ctx.save();
      ctx.globalAlpha *= alpha;
      const seg = (t.x1 - t.x0) / TRACK.length;
      TRACK.forEach((col, i) => {
        const a = t.x0 + i * seg;
        const b = Math.min(x1, a + seg);
        if (b <= a) return;
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(a), t.y - 2, Math.round(b) - Math.round(a), 4);
      });
      ctx.restore();
    };
    ctx.fillStyle = c.ink;
    ctx.fillRect(t.x0 - 2, t.y - 4, t.x1 - t.x0 + 4, 8);
    steps(t.x1, on ? 0.55 : 0.4);
    // The filled part, up to the thumb.
    const tx = xAt(k);
    steps(tx, 1);
    // Notches: taller for the named levels, tallest for Normal.
    for (let i = 0; i < n; i++) {
      const named = !/[+−]$/.test(SPEED_STEPS[i].label);
      const hgt = i === SPEED_MID ? 7 : named ? 5 : 3;
      ctx.fillStyle = i <= k ? (on ? ink : 'rgba(255, 244, 220, 0.85)') : 'rgba(255, 244, 220, 0.35)';
      ctx.fillRect(Math.round(xAt(i)) - 1, t.y - hgt, 2, hgt * 2);
    }
    // The thumb glides to its notch, and gives a little pop when it lands.
    const prev = speedThumb.get(menu) ?? tx;
    const gx = dt ? prev + (tx - prev) * (1 - Math.exp(-dt * 22)) : tx;
    speedThumb.set(menu, Math.abs(gx - tx) < 0.3 ? tx : gx);
    const ch = menu.changeAmount('speed', now);
    const pop = ch ? ch.e : 0;
    const R = Math.round(6 + pop * 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(Math.round(gx - R - 1), Math.round(t.y - R - 1), R * 2 + 2, R * 2 + 2);
    ctx.fillStyle = on ? ink : '#fff4dc';
    ctx.fillRect(Math.round(gx - R), Math.round(t.y - R), R * 2, R * 2);
    ctx.fillStyle = TRACK[Math.min(TRACK.length - 1, Math.floor((k / Math.max(1, n - 1)) * TRACK.length))];
    ctx.fillRect(Math.round(gx - R + 2), Math.round(t.y - R + 2), R * 2 - 4, R * 2 - 4);
    if (on) {
      // Arrow hints at the ends while the row is selected.
      if (k > 0) pxText(ctx, '◀', r.x + 4, t.y, 1, INK.dark);
      if (k < n - 1) pxText(ctx, '▶', r.x + r.w - 4, t.y, 1, INK.dark, 'right');
    }
  }

  /** Split a " · " list into at most two lines of about even length. */
  function twoLines(text: string): string[] {
    const parts = text.split(' · ');
    if (parts.length < 3) return [text];
    let best = 1;
    let bestDiff = Infinity;
    for (let k = 1; k < parts.length; k++) {
      const d = Math.abs(parts.slice(0, k).join(' · ').length - parts.slice(k).join(' · ').length);
      if (d < bestDiff) (bestDiff = d), (best = k);
    }
    return [parts.slice(0, best).join(' · '), parts.slice(best).join(' · ')];
  }

  function isOpenNow(row: MenuRow): boolean {
    return !!row.open;
  }

  function drawRowText(row: MenuRow, r: { x: number; y: number; w: number; h: number }, on: boolean, play: boolean): void {
    const mid = r.y + r.h / 2;
    if (row.header) {
      // A group heading: its icon in a dark badge, its name big, a chevron, and (closed) a summary line under the name.
      const look = GROUP_LOOK[row.id as GroupId];
      const ink = on ? INK.dark : INK[look.ink];
      const slim = r.h < 50;
      // The badge fits inside the heading's frame whatever its height (headings slim down while
      // another group is open): the usual size when there's room, else whole-pixel steps down.
      const pad = short ? 10 : 8;
      const nominal = slim ? 1.5 : short ? 2.5 : 5;
      const fit = (r.h - (short ? 12 : 18) - pad) / 16;
      const u = nominal <= fit ? nominal : fit >= 2 ? Math.floor(fit) : Math.max(1, Math.floor(fit * 2) / 2);
      const bs = 16 * u + pad;
      // The name keeps its place: a smaller badge sits in the middle of the usual badge's slot.
      const slot = 16 * (short ? 2.5 : 5) + pad;
      const bx = Math.round(r.x + 18 + (slot - bs) / 2);
      const by = Math.round(mid - bs / 2);
      // The badge: an ink square with a soft tint of the group color and a lit top edge, then the icon.
      ctx.fillStyle = c.ink;
      ctx.fillRect(bx + 2, by, bs - 4, bs);
      ctx.fillRect(bx, by + 2, bs, bs - 4);
      ctx.fillStyle = on ? 'rgba(20, 14, 6, 0.85)' : hexA(look.color, 0.16);
      ctx.fillRect(bx + 2, by + 2, bs - 4, bs - 4);
      ctx.fillStyle = hexA(look.color, 0.35);
      ctx.fillRect(bx + 3, by + 2, bs - 6, 2);
      const bob = isOpenNow(row) ? 0 : Math.round(Math.sin(performance.now() / 420 + bx) * 0.6);
      ctx.drawImage(iconCanvas(row.id as GroupId), bx + (bs - 16 * u) / 2, by + (bs - 16 * u) / 2 + bob, 16 * u, 16 * u);
      const tx = r.x + 18 + slot + 14;
      // Short (phone) headings are 58 tall: a smaller name keeps it and the summary inside the frame.
      // Slimmed headings (another group is open) get a smaller name so it stays inside the frame.
      const scale = slim ? 3 : short ? 4 : r.h < 100 ? 5 : 6;
      const summary = !row.open && !slim && row.value;
      drawPixelType(ctx, row.label, tx, summary ? mid - (short ? 9 : r.h < 100 ? 11 : 14) : mid + 1, scale, ink);
      if (summary) pxText(ctx, row.value!, tx + 2, mid + (short ? 18 : r.h < 100 ? 23 : 29), short ? 1 : 2, on ? INK.dark : INK.cream, 'left', r.w - (tx - r.x) - 60);
      // The chevron on the right, in the group's color.
      pxText(ctx, row.open ? '▼' : '▶', r.x + r.w - 24, mid + 1, short ? 3 : 4, ink, 'right');
      return;
    }
    if (row.id === 'cNext') {
      // The career's big button: the next match on the ladder (in red when it's a chapter's boss).
      const boss = row.label === 'Boss battle';
      const ink = boss ? { top: '#ffd0c8', bottom: '#ff4a3a', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' } : { top: '#fff6c8', bottom: '#ffb000', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
      drawPixelType(ctx, `${on ? '▶ ' : ''}${boss ? 'BOSS BATTLE' : 'NEXT MATCH'}`, r.x + 16, mid, short ? 2 : 3, on ? INK.dark : ink);
      pxText(ctx, `vs ${row.value ?? ''}`, r.x + r.w - 14, mid, short ? 1 : 2, on ? INK.dark : INK.cream, 'right', r.w * 0.48);
      return;
    }
    const label = on ? INK.dark : INK.dim;
    const value = on ? INK.dark : INK.cream;
    const dimmed = !!row.dim && !on;
    if (row.id === 'speed') return drawSpeedBar(r, on);
    if (row.value !== undefined) {
      ctx.save();
      if (dimmed) ctx.globalAlpha *= 0.4;
      const right = r.x + r.w - 14;
      if (row.id === 'table') {
        // Label and the cup look on the left, a picture of the table, the table and its spot on the right.
        pxText(ctx, row.label, r.x + 14, r.y + 15, 2, label);
        pxText(ctx, ex.cupLine ?? '', r.x + 14, r.y + 33, 1, on ? INK.dark : INK.dim, 'left', 190);
        const vw = pxText(ctx, `${row.value} ▶`, right, r.y + 15, 2, value, 'right', 200);
        pxText(ctx, `${menu.optionValue('setting')} · ${menu.optionValue('spot')}`, right, r.y + 33, 1, on ? INK.dark : INK.dim, 'right', 200);
        menu.valueZones.set(row.id, { cx: right - vw / 2, l: right - vw, r: right });
        if (ex.tableArt) {
          const aw = 70;
          const ax = r.x + 214;
          ctx.fillStyle = c.ink;
          ctx.fillRect(ax - 2, r.y + 5, aw + 4, aw / 2 + 4);
          ctx.drawImage(ex.tableArt, ax, r.y + 7, aw, aw / 2);
        }
        ctx.restore();
        return;
      }
      if (row.id === 'mobile') {
        // A compact switch: the words on the left, ON / OFF in a little lit box on the right.
        pxText(ctx, row.label, r.x + 16, mid, r.w > 300 ? (short ? 2 : 3) : 1, on ? INK.dark : INK.cream);
        const v = menu.mobile ? 'ON' : 'OFF';
        const bw = 44;
        const bx = r.x + r.w - bw - 6;
        ctx.fillStyle = c.ink;
        ctx.fillRect(bx, r.y + 5, bw, r.h - 10);
        ctx.fillStyle = menu.mobile ? '#4fd6c4' : '#2a2622';
        ctx.fillRect(bx + 2, r.y + 7, bw - 4, r.h - 14);
        pxText(ctx, v, bx + bw / 2 + 1, mid, 1, menu.mobile ? INK.dark : INK.dim, 'center');
        ctx.restore();
        return;
      }
      if (row.id === 'rules') {
        pxText(ctx, row.label, r.x + 14, mid, 2, label);
        const lines = twoLines(row.value);
        pxText(ctx, '▶', right, mid, 2, on ? INK.dark : INK.gold, 'right');
        lines.forEach((ln, k) => pxText(ctx, ln, right - 20, mid + (lines.length === 1 ? 0 : k ? 7 : -7), 1, value, 'right', r.w - 190));
        ctx.restore();
        return;
      }
      pxText(ctx, row.label, r.x + 14, mid, 2, label);
      const shownValue = dimmed ? (row.id === 'cpu' ? 'vs CPU only' : row.value) : row.value;
      const tail = row.drop ? ' ▼' : row.picker ? ' ▶' : '';
      const ch = menu.changeAmount(row.id, now);
      const nudge = ch ? ch.dir * ch.e * 8 : 0;
      const vw = pxText(ctx, `${shownValue}${tail}`, right + nudge, mid, 2, value, 'right', r.w - 150);
      menu.valueZones.set(row.id, { cx: right - vw / 2, l: right - vw, r: right });
      // Portraits of the picked characters.
      if (row.id === 'playingAs') {
        // The whole lineup as heads: Team A, "vs", Team B (yours underlined in gold). Dashed boxes are random.
        const mineFirst = (ex.myTeamId ?? 'A') === 'A';
        const teams = mineFirst ? [ex.team, ex.otherTeam ?? []] : [ex.otherTeam ?? [], ex.team];
        let px = r.x + 112;
        teams.forEach((sprites, ti) => {
          const isMine = (ti === 0) === mineFirst;
          const x0 = px;
          for (const sp of sprites) {
            if (sp) ctx.drawImage(spriteCanvas(sp), 0, 0, sp.w, Math.round(sp.h * 0.75), px, r.y + 5, 28, 36);
            else {
              ctx.strokeStyle = on ? c.activeText : c.uiEdge;
              ctx.setLineDash([3, 3]);
              ctx.strokeRect(px + 3, r.y + 7, 22, 32);
              ctx.setLineDash([]);
              pxText(ctx, '?', px + 14, mid, 2, on ? INK.dark : INK.gold, 'center');
            }
            px += 31;
          }
          if (isMine && sprites.length) {
            ctx.fillStyle = on ? c.activeText : m.accent;
            ctx.fillRect(x0, r.y + r.h - 5, px - x0 - 3, 2);
          }
          if (ti === 0) {
            pxText(ctx, 'vs', px + 9, mid, 1, on ? INK.dark : INK.dim, 'center');
            px += 20;
          }
        });
      }
      ctx.restore();
    } else {
      const labelW = play
        ? drawPixelType(ctx, `${on ? '▶ ' : ''}${row.label.toUpperCase()}`, r.x + 16, mid, short ? 3 : 4, on ? INK.dark : row.id === 'draft' ? INK.teal : row.id === 'online' ? INK.coral : row.id === 'daily' ? INK.cream : INK.gold)
        : pxText(ctx, `${on ? '▶ ' : ''}${row.label}`, r.x + 16, mid, short ? 2 : 3, on ? INK.dark : INK.cream, 'left', r.w * 0.6);
      const hint = on ? INK.dark : INK.dim;
      // A hint on the right gets only the room the label leaves (none when that's too little to read).
      const room = r.w - 16 - labelW - 14 - 16;
      const side = (text: string, share: number) => {
        const maxW = Math.min(r.w * share, room);
        if (maxW >= 48) pxText(ctx, text, r.x + r.w - 14, mid, 1, hint, 'right', maxW);
      };
      const oi = row.id === 'online' ? menu.onlineInfo() : null;
      if (oi?.challenges) badge(ctx, theme, r.x + r.w - 80, mid + 1, oi.challenges === 1 ? 'CHALLENGE!' : `${oi.challenges} CHALLENGES`);
      else if (oi) side(oi.hint, 0.28);
      if (row.id === 'daily') side(menu.dailyInfo(), 0.3);
      if (row.id === 'leaderboard') side(menu.leaderboardHint(), 0.4);
      if (row.id === 'characters') {
        if (ex.newRewards) badge(ctx, theme, r.x + r.w - 70, mid + 1, `${ex.newRewards} NEW REWARD${ex.newRewards === 1 ? '' : 'S'}`);
      }
      if (row.id === 'install') side(menu.appInfo(), 0.4);
      if (row.id === 'account') {
        const info = menu.accountInfo();
        if (info.alert) badge(ctx, theme, r.x + r.w - 60, mid + 1, `${info.alert} TO REVIEW`);
        else pxText(ctx, info.hint, r.x + r.w - 14, mid, 1, hint, 'right', r.w * 0.4);
      }
      // Rows with nothing to say on the right get a small arrow: they open a screen.
      const quiet = (row.id === 'characters' && !ex.newRewards) || (row.id === 'leaderboard' && !menu.leaderboardHint()) || row.id === 'help' || row.id === 'settings';
      if (quiet && !play) drawPixelType(ctx, '▶', r.x + r.w - 14, mid, 1, on ? INK.dark : INK.gold, 'right');
    }
  }

  function drawNotes(): void {
  if (short) {
    if (note) pxText(ctx, note, left.note.x + 2, left.note.y + left.note.h / 2, 1, INK.gold, 'left', left.note.w);
    return;
  }
  if (portrait) {
    pxText(ctx, note || 'Tap a heading to open it.', PX, 985, 1, INK.dim, 'left', PW);
    return;
  }
  // Controls legend, closing the left column (its foot level with the groups' on the right) and
  // spanning exactly its width: Team A's keys from the left edge, Team B's ending at the right.
  const y = left.legend.y + 2;
  const keysA = ['W', 'A', 'S', 'D', 'SPACE'];
  const keysB = ['←', '↑', '↓', '→', 'ENTER'];
  const capsW = (keys: string[], gap: number) => keys.reduce((a, k) => a + keyCapW(k), 0) + gap * (keys.length - 1);
  let kg = 5;
  const side = (keys: string[], label: string) => pixelTypeWidth(label.toUpperCase(), 2) + 8 + capsW(keys, kg);
  while (kg > 2 && left.legend.w - side(keysA, 'Team A') - side(keysB, 'Team B') < 16) kg--;
  let x = left.legend.x;
  x += pxText(ctx, 'Team A', x, y + 11, 2, { ...INK.coral, bottom: c.teamA }) + 8;
  for (const k of keysA) x += keyCap(ctx, theme, x, y, k) - 5 + kg;
  x = left.legend.x + left.legend.w - side(keysB, 'Team B');
  x += pxText(ctx, 'Team B', x, y + 11, 2, { ...INK.teal, top: '#dbe8ff', bottom: c.teamB }) + 8;
  for (const k of keysB) x += keyCap(ctx, theme, x, y, k) - 5 + kg;
  if (note) pxText(ctx, note, left.note.x, left.note.y + left.note.h / 2, 2, INK.gold, 'left', left.note.w);
  }
}

/** The Collection card: player level, XP bar, loot boxes waiting, and the owner's review queue. */
function drawCollectionCard(ctx: CanvasRenderingContext2D, theme: Theme, r: { x: number; y: number; w: number; h: number }, on: boolean, exIn: MenuExtras): void {
  const c = theme.colors;
  const m = theme.menu;
  // In career mode the card shows the career instead: its level and XP, and the next unlock.
  const cr = exIn.career;
  const ex: MenuExtras = cr ? { ...exIn, level: cr.level, xpInto: cr.into, xpSpan: cr.span, boxes: 0, pending: 0, openToAll: false, allAccess: false, progressNote: cr.next, offline: false, me: null } : exIn;
  const alert = ex.boxes > 0 && !ex.nothingLeft;
  if (r.h < 60) {
    // The short layout: one row with the level, the XP bar and anything waiting.
    pixelFrame(ctx, r.x, r.y, r.w, r.h, { edge: on ? c.activeRing : alert ? m.accent : c.uiEdge, fill: on ? m.rowActive : m.panel, ink: c.ink });
    const mid = r.y + r.h / 2;
    let x = r.x + 12;
    x += drawPixelType(ctx, on ? '▶ COLLECTION' : 'COLLECTION', x, mid, 2, INK.gold) + 10;
    x += pxText(ctx, `LV ${ex.level}`, x, mid, 2, INK.cream) + 12;
    const bw = Math.max(40, r.x + r.w - 150 - x);
    ctx.fillStyle = c.ink;
    ctx.fillRect(x, mid - 5, bw, 10);
    ctx.fillStyle = m.accent;
    ctx.fillRect(x + 1, mid - 4, Math.round((bw - 2) * Math.min(1, ex.xpInto / Math.max(1, ex.xpSpan))), 8);
    const extra = ex.boxes && !ex.nothingLeft ? `${ex.boxes} BOX${ex.boxes === 1 ? '' : 'ES'}!` : ex.pending ? `${ex.pending} TO REVIEW` : `${ex.xpInto}/${ex.xpSpan} XP`;
    pxText(ctx, extra, r.x + r.w - 12, mid, 1, alert || ex.pending ? INK.gold : INK.dim, 'right');
    return;
  }
  if (r.h < 110) {
    // The compact card under the title: a loot crate, the level in big pixel digits,
    // a segmented XP bar, and one line on what's waiting.
    const gold = m.accent;
    pixelFrame(ctx, r.x, r.y, r.w, r.h, { edge: on ? c.activeRing : alert ? gold : '#8a6a2a', fill: on ? m.rowActive : 'rgba(14, 11, 7, 0.9)', accent: gold, ink: c.ink });
    // A gold title tab on the frame's top edge.
    const word = cr ? 'ROAD TO MASTERS' : 'COLLECTION';
    const tab = pixelTypeWidth(word, 1) + 16;
    ctx.fillStyle = c.ink;
    ctx.fillRect(r.x + 14, r.y - 7, tab + 4, 15);
    ctx.fillStyle = gold;
    ctx.fillRect(r.x + 16, r.y - 5, tab, 11);
    pxText(ctx, on ? `▶ ${word}` : word, r.x + 24, r.y + 1, 1, INK.dark);
    // The chest (or, in a career, the trophy) in a badge like the group icons; it hops when a box is waiting.
    const bs = 52;
    const bx = r.x + 14;
    const bdy = Math.round(r.y + r.h / 2 - bs / 2 + 2);
    ctx.fillStyle = c.ink;
    ctx.fillRect(bx + 2, bdy, bs - 4, bs);
    ctx.fillRect(bx, bdy + 2, bs, bs - 4);
    ctx.fillStyle = hexA(gold, 0.16);
    ctx.fillRect(bx + 2, bdy + 2, bs - 4, bs - 4);
    ctx.fillStyle = hexA(gold, 0.4);
    ctx.fillRect(bx + 3, bdy + 2, bs - 6, 2);
    const hop = alert ? Math.round(Math.max(0, Math.sin(performance.now() / 260)) * 3) : 0;
    ctx.drawImage(iconCanvas(cr ? 'gCareer' : 'chest'), bx + 2, bdy + 2 - hop, 48, 48);
    if (alert) badge(ctx, theme, r.x + 66, r.y + 16, String(ex.boxes));
    else if (ex.pending) badge(ctx, theme, r.x + 66, r.y + 16, String(ex.pending));
    else if (cr?.points) badge(ctx, theme, r.x + 66, r.y + 16, `+${cr.points}`);
    const x0 = r.x + 80;
    const mid = r.y + r.h / 2;
    const lv = pxText(ctx, `LV ${ex.level}`, x0, mid - 12, 3, INK.cream);
    if (ex.me) pxText(ctx, ex.me.name, x0 + lv + 12, mid - 12, 1, INK.gold, 'left', r.x + r.w - (x0 + lv + 24));
    else if (ex.offline) pxText(ctx, 'SAVED HERE', r.x + r.w - 14, mid - 12, 1, INK.dim, 'right');
    // Segmented XP bar.
    const segs = 16;
    const bw = r.x + r.w - 14 - x0 - 70;
    const sw = Math.floor((bw - (segs - 1) * 2) / segs);
    const filled = Math.round(segs * Math.min(1, ex.xpInto / Math.max(1, ex.xpSpan)));
    const by = Math.round(mid + 4);
    ctx.fillStyle = c.ink;
    ctx.fillRect(x0 - 2, by - 2, segs * (sw + 2) + 2, 12);
    for (let k = 0; k < segs; k++) {
      ctx.fillStyle = k < filled ? gold : '#2e2820';
      ctx.fillRect(x0 + k * (sw + 2), by, sw, 8);
      if (k < filled) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(x0 + k * (sw + 2), by, sw, 2);
      }
    }
    pxText(ctx, `${ex.xpInto}/${ex.xpSpan} XP`, r.x + r.w - 14, by + 4, 1, INK.dim, 'right');
    const msg = ex.openToAll ? 'Everything unlocked for now' : ex.progressNote ? ex.progressNote : ex.allAccess ? 'Moderator: everything unlocked' : ex.boxes && !ex.nothingLeft ? `${ex.boxes} loot box${ex.boxes === 1 ? '' : 'es'} to open!` : ex.boxes ? `${ex.boxes} saved for new unlocks` : `Next box at level ${ex.level + 1}`;
    pxText(ctx, ex.pending ? `${msg} · ${ex.pending} to review` : msg, x0, r.y + r.h - 13, 1, alert || ex.pending || ex.progressNote ? INK.gold : INK.dim, 'left', r.w - 94);
    return;
  }
  panel(ctx, theme, r.x - 14, r.y - 8, r.w + 28, r.h + 16, on ? c.activeRing : alert ? m.accent : c.uiEdge, on ? m.rowActive : m.panel);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = theme.fonts.label;
  ctx.fillStyle = m.accent;
  drawPixelType(ctx, on ? '▶ COLLECTION' : 'COLLECTION', r.x, r.y + 11, 2, INK.gold);
  if (ex.offline) pxText(ctx, 'saved in this browser', r.x + r.w, r.y + 11, 1, INK.dim, 'right');
  // Level and XP bar.
  const bx = r.x;
  const by = r.y + 58;
  const bw = r.w - 92;
  if (ex.me) {
    // The player's styled name, then their level.
    const w = drawStyledName(ctx, ex.me.name, ex.me.style, r.x, r.y + 40, theme.fonts.title, r.w - 200, performance.now());
    pxText(ctx, `LV ${ex.level}`, r.x + w + 10, r.y + 41, 2, INK.dim);
  } else pxText(ctx, `Level ${ex.level}`, r.x, r.y + 40, 3, INK.cream);
  pxText(ctx, `${ex.xpInto} / ${ex.xpSpan} XP`, bx + bw, r.y + 41, 1, INK.dim, 'right');
  ctx.fillStyle = c.ink;
  ctx.fillRect(bx - 1, by - 1, bw + 2, 12);
  ctx.fillStyle = '#2e2820';
  ctx.fillRect(bx + 1, by + 1, bw - 2, 8);
  ctx.fillStyle = m.accent;
  const xpw = Math.round((bw - 2) * Math.min(1, ex.xpInto / Math.max(1, ex.xpSpan)));
  ctx.fillRect(bx + 1, by + 1, xpw, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(bx + 1, by + 1, xpw, 2);
  // What's waiting.
  let msg = ex.openToAll ? 'Everything is unlocked for now' : ex.progressNote ? ex.progressNote : ex.allAccess ? 'Moderator: everything unlocked' : ex.boxes && !ex.nothingLeft ? `LEVEL UP!  ${ex.boxes} loot box${ex.boxes === 1 ? '' : 'es'} to open` : ex.boxes ? `${ex.boxes} box${ex.boxes === 1 ? '' : 'es'} saved for new unlocks` : `Next loot box at level ${ex.level + 1}`;
  if (ex.pending) msg += `  ·  ${ex.pending} to review`;
  pxText(ctx, msg, r.x, r.y + 90, 2, alert || ex.pending || ex.progressNote ? INK.gold : INK.dim, 'left', r.w - 4);
  if (ex.openToAll && ex.progressNote) pxText(ctx, ex.progressNote, r.x, r.y + 114, 1, INK.dim, 'left', r.w - 4);
  crate(ctx, theme, r.x + r.w - 54, r.y + 22, alert);
  if (alert) badge(ctx, theme, r.x + r.w - 6, r.y + 26, String(ex.boxes));
  else if (ex.pending) badge(ctx, theme, r.x + r.w - 6, r.y + 26, String(ex.pending));
}

/** The logo with a diagonal band of light at `t` (0..1) of the way across, cached by step. */
const shineCache = new Map<number, HTMLCanvasElement>();
function logoShine(lg: HTMLCanvasElement, t: number): HTMLCanvasElement {
  const step = Math.round(t * 30);
  const hit = shineCache.get(step);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = lg.width;
  c.height = lg.height;
  const x = c.getContext('2d')!;
  x.drawImage(lg, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  const cx = -lg.height + (lg.width + lg.height * 2) * (step / 30);
  const g = x.createLinearGradient(cx - 6, 0, cx + 6, lg.height);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  // Only the band itself: clear the logo underneath so this draws on top of the real one.
  x.globalCompositeOperation = 'destination-in';
  const mask = x.createLinearGradient(cx - 6, 0, cx + 6, lg.height);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(0.5, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = mask;
  x.fillRect(0, 0, c.width, c.height);
  shineCache.set(step, c);
  return c;
}

/** Game / match over: a centered panel in the menu style, scaled like the menu. */
/** What the end screen shows. */
export interface EndScreen {
  title: string;
  /** win: a celebration; lose: the defeat screen; the colors follow `team` (the winner). */
  mood: 'win' | 'lose';
  team: 'A' | 'B';
  /** The winners' names (or the score line). */
  subtitle: string;
  /** Smaller lines under the stats (cups left, XP, rematch…). */
  lines: string[];
  prompt: string;
  /** Stats for each team, with the names to head the columns; null while they're on the way. */
  stats: { A: TeamStats; B: TeamStats; longestRally: number } | null;
  names: { A: string; B: string };
  /** Seconds since the game ended (drives the animation). */
  t: number;
}

/**
 * The end of a game: a celebration for the winner (gold rays, confetti in the
 * team color, the title bouncing in) or a defeat screen for the loser (a cold
 * wash, falling rain, the title dropping in and shaking), with the match stats.
 */
export function drawEndScreen(ctx: CanvasRenderingContext2D, theme: Theme, screen: View, e: EndScreen): void {
  const c = theme.colors;
  const m = theme.menu;
  const win = e.mood === 'win';
  const teamCol = e.team === 'A' ? c.teamA : c.teamB;
  const t = e.t;
  // Backdrop: the scene darkens; warm for a win, cold for a loss.
  ctx.fillStyle = c.overlay;
  ctx.fillRect(0, 0, screen.width, screen.height);
  ctx.fillStyle = win ? 'rgba(60, 40, 0, 0.25)' : 'rgba(8, 14, 32, 0.55)';
  ctx.fillRect(0, 0, screen.width, screen.height);
  const L = endLayout(screen);
  ctx.save();
  ctx.translate(L.ox, L.oy);
  ctx.scale(L.s, L.s);
  ctx.imageSmoothingEnabled = false;
  const cx = MENU_W / 2;
  const ease = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  const back = (x: number) => {
    // Overshoots a little, then settles (a pop).
    const k = Math.max(0, Math.min(1, x));
    return 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
  };
  if (win) {
    // Rays turning slowly behind the title, stepped like pixel art.
    ctx.save();
    ctx.translate(cx, 150);
    ctx.rotate(t * 0.25);
    const rays = 14;
    ctx.globalAlpha = 0.16 * ease(t * 2);
    for (let i = 0; i < rays; i++) {
      ctx.fillStyle = i % 2 ? m.accent : teamCol;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / rays / 2;
      ctx.lineTo(Math.cos(a0) * 900, Math.sin(a0) * 900);
      ctx.lineTo(Math.cos(a1) * 900, Math.sin(a1) * 900);
      ctx.fill();
    }
    ctx.restore();
    // Confetti: square pixels drifting down and fluttering, in gold, white and the team color.
    const cols = [m.accent, '#fff4dc', teamCol, '#ffe066'];
    for (let i = 0; i < 90; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const r = (k: number) => ((seed * (k + 1) * 7919) % 1000) / 1000;
      const fall = 60 + r(1) * 90;
      const y = ((r(2) * MENU_H + t * fall) % (MENU_H + 40)) - 20;
      const x = r(3) * MENU_W + Math.sin(t * (1.5 + r(4) * 2) + i) * 14;
      const sz = 3 + Math.round(r(5) * 3);
      const flip = Math.abs(Math.sin(t * (3 + r(6) * 4) + i));
      ctx.globalAlpha = Math.min(1, t * 1.5) * 0.9;
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(Math.round(x), Math.round(y), sz, Math.max(1, Math.round(sz * flip)));
    }
    ctx.globalAlpha = 1;
  } else {
    // Rain: thin streaks falling at a slant.
    ctx.fillStyle = 'rgba(150, 170, 210, 0.22)';
    for (let i = 0; i < 70; i++) {
      const seed = (i * 7841 + 1013) % 10007;
      const x0 = (seed * 13) % MENU_W;
      const sp = 320 + (seed % 200);
      const y = ((seed * 7) % MENU_H) + t * sp;
      const yy = (y % (MENU_H + 60)) - 30;
      const xx = (x0 - (y % (MENU_H + 60)) * 0.12 + MENU_W) % MENU_W;
      ctx.fillRect(Math.round(xx), Math.round(yy), 1, 12);
    }
    // A dark vignette closing in.
    // (Pixel dither, render/palette.ts.)
    ctx.save();
    ctx.globalAlpha *= ease(t * 1.5);
    const sm = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(pixelVignette(Math.round(MENU_W / 4), Math.round(MENU_H / 4), 0.9), 0, 0, MENU_W, MENU_H);
    ctx.imageSmoothingEnabled = sm;
    ctx.restore();
  }

  // The panel slides up into place.
  const rows = e.stats ? 7 : 1;
  const w = 720;
  const hgt = 210 + rows * 26 + e.lines.length * 22 + (e.prompt ? 26 : 0);
  const x = (MENU_W - w) / 2;
  const y0 = Math.max(12, (MENU_H - hgt) / 2 + 24);
  const y = y0 + (1 - ease(t * 3)) * 40;
  ctx.globalAlpha = ease(t * 3);
  panel(ctx, theme, x, y, w, hgt, win ? m.accent : '#5a6684', m.panel);
  // A colored band across the top of the panel.
  ctx.fillStyle = win ? teamCol : '#3a4560';
  ctx.fillRect(x + 2, y + 2, w - 4, 6);
  if (win) {
    // A shine sweeping across the band.
    const sx = x + ((t * 420) % (w + 200)) - 100;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(Math.max(x + 2, sx), y + 2, Math.max(0, Math.min(40, x + w - 2 - sx)), 6);
  }
  ctx.globalAlpha = 1;

  // The title: big pixel letters. A win pops in and bobs; a loss drops in and shakes once.
  const word = e.title.toUpperCase();
  const img = win ? pixelText(word, '#fff1a8', '#ffb43c', '#3a2400', 14) : pixelText(word, '#d8dcec', '#8c94b0', '#10131e', 14);
  const scale = Math.min(5, (w - 60) / img.width);
  const tt = t - 0.15;
  let sc = scale;
  let ty = y + 70;
  if (tt < 0) sc = 0;
  else if (win) {
    sc = scale * back(tt * 3.2);
    ty += Math.round(Math.sin(t * 3) * 3);
  } else {
    const drop = ease(tt * 2.5);
    ty = y + 70 - (1 - drop) * 90;
    if (tt > 0.4 && tt < 0.75) ty += (Math.floor(tt * 40) % 2 ? 2 : -2);
  }
  if (sc > 0) {
    const iw = Math.round(img.width * sc);
    const ih = Math.round(img.height * sc);
    if (win) {
      // A pulsing pixel halo behind the title (gold blocks one art pixel out), not a soft glow.
      const k = Math.max(2, Math.round(sc));
      ctx.save();
      ctx.globalAlpha *= 0.35 + 0.2 * Math.sin(t * 4);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(Math.round(cx - iw / 2 - k * 2), Math.round(ty - ih / 2 + k), iw + k * 4, ih - k * 2);
      ctx.fillRect(Math.round(cx - iw / 2 - k), Math.round(ty - ih / 2), iw + k * 2, ih);
      ctx.restore();
      ctx.drawImage(img, Math.round(cx - iw / 2), Math.round(ty - ih / 2), iw, ih);
      // Sparkles around the title.
      for (let i = 0; i < 6; i++) {
        const ph = (t * 1.3 + i / 6) % 1;
        const a = (i / 6) * Math.PI * 2 + t * 0.6;
        const sx = cx + Math.cos(a) * (iw / 2 + 18);
        const sy = ty + Math.sin(a) * (ih / 2 + 10);
        const s2 = Math.round(2 + 3 * Math.sin(ph * Math.PI));
        ctx.fillStyle = '#fff4dc';
        ctx.fillRect(Math.round(sx - s2), Math.round(sy), s2 * 2 + 1, 1);
        ctx.fillRect(Math.round(sx), Math.round(sy - s2), 1, s2 * 2 + 1);
      }
    } else ctx.drawImage(img, Math.round(cx - iw / 2), Math.round(ty - ih / 2), iw, ih);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = ease((t - 0.35) * 3);
  const subCol = win ? teamCol : c.textDim;
  pxText(ctx, e.subtitle, cx, y + 133, 2, flatInk(subCol), 'center', w - 40, theme.fonts.title, subCol);

  // Stats: Team A | what | Team B, the better number lit up in its team's color, counting up row by row.
  let ry = y + 166;
  if (e.stats) {
    const st = e.stats;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const statRows: [string, number, number, (v: number) => string, boolean][] = [
      ['Hits', st.A.hits, st.B.hits, String, true],
      ['Sinks', st.A.sinks, st.B.sinks, String, true],
      ['Cups hit', st.A.cupHits, st.B.cupHits, String, true],
      ['Saves', st.A.saves, st.B.saves, String, true],
      ['Accuracy', st.A.accuracy, st.B.accuracy, pct, true],
      ['Perfect hits', st.A.perfect, st.B.perfect, String, true],
      ['Misses & faults', st.A.misses + st.A.faults, st.B.misses + st.B.faults, String, false],
    ];
    // Numbers (and the names above them) sit just outside the bars, so long ones like 100% stay clear.
    const BAR = 120;
    const colA = cx - 80 - BAR - 10;
    const colB = cx + 80 + BAR + 10;
    ctx.globalAlpha = ease((t - 0.45) * 3);
    ctx.font = theme.fonts.label;
    pxText(ctx, e.names.A, colA, ry, 1, flatInk(c.teamA), 'right', colA - x - 24, theme.fonts.label, c.teamA);
    pxText(ctx, e.names.B, colB, ry, 1, flatInk(c.teamB), 'left', x + w - 24 - colB, theme.fonts.label, c.teamB);
    pxText(ctx, `Longest rally: ${st.longestRally}`, cx, ry, 1, INK.dim, 'center');
    ry += 26;
    statRows.forEach(([label, a, b, fmt, more], i) => {
      const k = ease((t - 0.6 - i * 0.08) * 2.5);
      if (k <= 0) return;
      ctx.globalAlpha = k;
      // Bars toward the middle show who did more.
      const max = Math.max(a, b, fmt === pct ? 1 : 1);
      const barW = BAR;
      const aw = Math.round((a / max) * barW * k);
      const bw = Math.round((b / max) * barW * k);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(x + 24, ry - 10, w - 48, 20);
      ctx.fillStyle = c.teamA;
      ctx.globalAlpha = k * 0.35;
      ctx.fillRect(cx - 80 - aw, ry - 4, aw, 8);
      ctx.fillStyle = c.teamB;
      ctx.fillRect(cx + 80, ry - 4, bw, 8);
      ctx.globalAlpha = k;
      const better = a === b ? null : (a > b) === more ? 'A' : 'B';
      const show = (v: number) => fmt(fmt === pct ? v : Math.round(v * k));
      pxText(ctx, show(a), colA, ry, 2, flatInk(better === 'A' ? c.teamA : c.text), 'right');
      pxText(ctx, show(b), colB, ry, 2, flatInk(better === 'B' ? c.teamB : c.text), 'left');
      pxText(ctx, label, cx, ry, 1, INK.dim, 'center');
      ry += 26;
    });
  } else {
    ctx.globalAlpha = 0.7;
    pxText(ctx, 'Match stats on the way…', cx, ry, 1, INK.dim, 'center');
    ry += 26;
  }
  ry += 8;
  ctx.globalAlpha = ease((t - 1.1) * 3);
  for (const l of e.lines) {
    pxText(ctx, l, cx, ry, 1, INK.dim, 'center', w - 48, theme.fonts.hud, c.textDim);
    ry += 22;
  }
  if (e.prompt) {
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 4);
    pxText(ctx, e.prompt, cx, y + hgt - 22, 1, flatInk(m.accent), 'center', w - 48, theme.fonts.label, m.accent);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export const HELP: [string, string][] = [
  ['Keys', 'Team A: WASD to aim, Space to hit.  Team B: arrow keys to aim, Enter to hit. Esc pauses (R restarts from the pause card, or rematches after a match).'],
  ['Aim', 'The marker on the table is where your shot will land, and it stays where you leave it. Hold Shift (left Shift for WASD, right Shift for the arrows) to move it slowly for fine adjustments. Up/down is deeper/shorter, left/right is across. It stops at the table’s edges (and, when serving, at the edges of the quarter you serve into). To sink a cup, put the marker right over it: among the cups a thin line rises from it so you can still see where it is.'],
  ['Hit', 'After the ball bounces on your side, a colored ring closes in on a white ring around the ball. Hit as they meet: yellow is early, green is right, red is late. Early hits land short, late ones long, and the further from perfect, the less accurate the shot. Fast balls, long rallies and balls far from you leave less time.'],
  ['Spin', 'Once the rings appear, your marker flashes: your aim is locked. The direction you hold as you hit adds spin: forward = topspin, back = backspin, sideways = sidespin. Works on serves too. Spin on the ball you return pushes your shot (topspin long, backspin short, sidespin wide) unless you hit the opposite spin to cancel it; the same spin adds to yours.'],
  ['Serve', 'Hit to toss, then hit again as the rings meet. The ball must bounce once on your side, then land in the diagonal quarter. Two serves off the table cost half a cup. A serve that hits the other team\u2019s cups also costs half a cup, and they pick which one.'],
  ['Saves', 'When a ball hits your cup, either teammate can return it before it bounces twice. The window is shorter, so react quickly.'],
  ['Cup hits', 'Hit a full cup: half. Hit a half cup: gone. Sink: gone, and the sinker gets served to again. Penalties never take your last half cup: the other team has to hit it off.'],
  ['Speed', 'The Speed bar runs from Relaxed (left) through Normal (the middle, the realistic pace) to Masters (right), with small steps in between: further right plays faster with smaller timing windows (saves included). Click or drag the bar, or use \u25c0 \u25b6.'],
  ['Turns', 'Teammates alternate hits. The yellow tag and floor ring show who is up.'],
  ['Modes', '2v2 head-to-head (split screen gives each team its own camera), or 2v2 same team vs the CPU (WASD = left teammate, arrows = right). 1v1: one player a side makes every hit and serves from alternating halves. Custom line-up: in Players, set each spot to P1 (WASD), P2 (arrows) or the CPU, in any mix (a CPU partner, three CPUs, or CPUs only to watch). 2v2 with a CPU partner: you and a CPU teammate against two CPUs.'],
  ['Settings', 'Sound volume (M mutes at any time), how fast the aim marker moves, full screen (F), and Back up / restore. Also on the pause card.'],
  ['Table', 'Table & cups opens a screen with four tabs: the table design, the cups (clear, red or blue party cup, wine glass), the drink, and where in the basement the table stands. Cups and drink only change how your screen looks.'],
  ['Career', 'Road to Masters (in development): the Career mode switch on the home screen starts a career with a character of your own who begins with 1 in every stat. The ladder is every character in the game, weakest first with the starred Masters at the top: beat each one to climb and unlock them as a teammate. The CPU gets sharper and the ball faster as you climb. The road is split into chapters, each ending in a boss battle: the chapter’s last opponent in boss form, with a sharper CPU, a faster ball and +1 to every stat. Beat a boss to finish its chapter and win big: XP, extra stat points and career gear (sprite items, name colors and celebrations) to wear in My player. Training holds four drills (timing, aim, spin and saves) against a coach; bronze, silver and gold medals give XP, and a first gold gives stat points and gear of its own. Matches give career XP, every level gives 2 stat points to spend in My player, and levels unlock tables, cups, drinks and settings for career matches. Free play keeps everything open.'],
  ['Moon', 'Table & cups → Setting → Moon takes the table to the lunar surface: everyone plays in a spacesuit, and the ball has the moon\u2019s gravity (a sixth of Earth\u2019s), so it floats higher on the same arcs. The moon\u2019s clock runs faster and its timing windows are tighter, so moon hits are harder than on Earth. Settings are where the table is set up (Zetement, the basement, or the Moon), each with its own spots. Works online too: pick it as the Setting when you challenge someone.'],
  ['Mobile', 'Mobile mode (the switch in More, or Settings) gives touch controls: drag the AIM pad to move the marker, tap HIT as the rings meet, and keep dragging as you hit for spin. The game is always landscape: hold the phone upright and it is drawn sideways, so just turn the phone. It offers the modes one person can play on one device: 1v1 vs CPU and 2v2 with a CPU partner, plus Draft and Online matches. Auto turns it on for phones and tablets; Settings can put the aim pad on the right for left-handed play.'],
  ['Rules', 'Mode and CPU level (Noob to Master) open lists of every choice. Match holds the speed bar and More rules (the cup formation, single game or best of 3, the view and ski collision).'],
  ['Tension', 'The flame bar at the top fills as a rally goes on (every hit or save without a new serve), and the number beside it counts the rally\u2019s hits. The hotter it gets, the faster the ball moves, the less accurate shots are and the tighter the timing. It drains when the point ends.'],
  ['App', 'Get the app (the flashing card under Collection) installs the game on a phone, tablet or computer from its website: its own icon, full screen, and it starts without a connection.'],
  ['Scores', 'The corner panels show each team\u2019s rack from above: a solid cup is full, a ring filled halfway is down to half, a faint dotted outline is gone.'],
  ['Unlocks', 'Character XP adds up to your player level. Each level gives a loot box (Collection) with a new table or character. On a shared keyboard, Players sets your team, which earns the XP.'],
  ['Players', 'The Players row picks your characters, and against the CPU also who the CPU plays as (any character, even locked ones). Spots left on Random get a new character each match.'],
];

/** Split text into lines no wider than maxWidth with the current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawHelp(ctx: CanvasRenderingContext2D, theme: Theme, screen: View): void {
  const c = theme.colors;
  ctx.fillStyle = c.overlay;
  ctx.fillRect(0, 0, screen.width, screen.height);
  ctx.fillRect(0, 0, screen.width, screen.height);
  const L = endLayout(screen);
  ctx.save();
  ctx.translate(L.ox, L.oy);
  ctx.scale(L.s, L.s);
  drawHelpBody(ctx, theme, { ...screen, width: MENU_W, height: MENU_H });
  ctx.restore();
}

function drawHelpBody(ctx: CanvasRenderingContext2D, theme: Theme, v: View): void {
  const c = theme.colors;
  const m = theme.menu;
  const x = 90;
  const w = v.width - 180;
  const textX = x + 110;
  const maxW = x + w - 28 - textX;
  // Measure first so the panel fits the text.
  ctx.font = theme.fonts.hud;
  const blocks = HELP.map(([k, t]) => ({ k, lines: wrap(ctx, t, maxW) }));
  const bodyH = blocks.reduce((a, b) => a + b.lines.length * 19 + 12, 0);
  const top = Math.max(16, (v.height - (bodyH + 120)) / 2);
  panel(ctx, theme, x, top, w, bodyH + 120, m.accent, m.panel);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = c.text;
  ctx.font = 'bold 26px monospace';
  ctx.fillText('HOW TO PLAY', x + 28, top + 38);
  let y = top + 80;
  for (const b of blocks) {
    ctx.font = theme.fonts.label;
    ctx.fillStyle = m.accent;
    ctx.fillText(b.k.toUpperCase(), x + 28, y);
    ctx.font = theme.fonts.hud;
    ctx.fillStyle = c.text;
    for (const line of b.lines) {
      ctx.fillText(line, textX, y);
      y += 19;
    }
    y += 12;
  }
  ctx.textAlign = 'right';
  ctx.font = theme.fonts.label;
  ctx.fillStyle = c.textDim;
  ctx.fillText('ANY KEY OR CLICK TO GO BACK', x + w - 28, top + 38);
}
