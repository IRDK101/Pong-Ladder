// Data-driven library of hit and serve styles. Adding a style is a data change:
// add an entry here (or import one as JSON via registerStyle) and assign its id
// to characters. The real styles come later; these are generic placeholders.

export type SpinType = 'none' | 'top' | 'back' | 'side';

export interface ShotStyle {
  id: string;
  name: string;
  kind: 'hit' | 'serve';
  /** Apex height of the shot above the table (m). Lower = flatter and faster. */
  peak: number;
  /** Default depth into the target area: 0 = nearest edge, 1 = far edge. */
  depth: number;
  /** Timing window shape: multiplier on the base window, and how fast quality falls off (1 = linear, >1 = punishing). */
  timing: { windowScale: number; falloff: number };
  /** Spin type and amount (0–1 before the Spin stat scales it). */
  spin: { type: SpinType; amount: number };
  /** Bounce behaviour multipliers on restitution and table friction. */
  bounce: { restitutionScale: number; frictionScale: number };
  /** Landing scatter multiplier (harder shots are less precise). */
  scatterScale: number;
}

const style = (s: ShotStyle) => s;

export const STYLES: Record<string, ShotStyle> = {
  standardHit: style({
    id: 'standardHit',
    name: 'Standard hit',
    kind: 'hit',
    peak: 0.95,
    depth: 0.5,
    timing: { windowScale: 1, falloff: 1 },
    spin: { type: 'none', amount: 0 },
    bounce: { restitutionScale: 1, frictionScale: 1 },
    scatterScale: 1,
  }),
  standardServe: style({
    id: 'standardServe',
    name: 'Standard serve',
    kind: 'serve',
    peak: 0.35,
    depth: 0.5,
    timing: { windowScale: 1.2, falloff: 1 },
    spin: { type: 'none', amount: 0 },
    bounce: { restitutionScale: 1, frictionScale: 1 },
    scatterScale: 1,
  }),
};

// The lob and flat fast hits were taken out (2.21): they didn't sit well with the low-hit rule and
// one HIT button. Saved characters may still list them; they're ignored (see playableHitStyles).
export const DEFAULT_HIT_STYLES = ['standardHit'];
export const DEFAULT_SERVE_STYLES = ['standardServe'];

export function getStyle(id: string): ShotStyle {
  const s = STYLES[id];
  if (!s) throw new Error(`unknown style ${id}`);
  return s;
}

/** The hit styles from a character's list that still exist (the standard hit when none do). */
export function playableHitStyles(list: readonly string[]): string[] {
  const ok = list.filter((id) => STYLES[id]?.kind === 'hit');
  return ok.length ? ok : ['standardHit'];
}

export function stylesOfKind(kind: ShotStyle['kind']): ShotStyle[] {
  return Object.values(STYLES).filter((s) => s.kind === kind);
}

/** Add or replace a style at runtime (e.g. from an imported JSON library). */
export function registerStyle(s: ShotStyle): void {
  if (!s.id || (s.kind !== 'hit' && s.kind !== 'serve') || !(s.peak > 0)) throw new Error('invalid style');
  STYLES[s.id] = s;
}
