// Instant replay: the last few seconds of a game are kept frame by frame (the same compact state an
// online match sends), and when the game ends the winning shot is cut out of them and played back
// in slow motion on a stand-in copy of the game, which the renderer draws like the real one.

import { clockRate } from '../config';
import type { TeamId } from '../core/types';
import type { Game, NetState } from './game';

type Frame = { t: number; s: NetState };

/** How much game time to keep (seconds): enough for the shot that won and the moment after. */
const KEEP = 6;
/** Before the winning shot was hit, and after the last cup went (game seconds). */
const LEAD = 0.5;
const TAIL = 0.9;
/** Playback speed, as a share of the game's own speed. */
export const REPLAY_RATE = 0.55;

export class Replay {
  private frames: Frame[] = [];
  private eng: unknown = null;
  /** The cut clip (null when there's nothing worth showing). */
  clip: Frame[] | null = null;
  private stand: Game | null = null;

  /** Keep this frame of `g` (call once a frame while it plays; a new game starts a new recording). */
  record(g: Game): void {
    if (g.engine !== this.eng) {
      this.frames = [];
      this.eng = g.engine;
      this.clip = null;
    }
    const last = this.frames[this.frames.length - 1];
    if (last && g.time <= last.t + 1e-6) return;
    const s = g.netState();
    s.ball.fx = { ...s.ball.fx };
    this.frames.push({ t: g.time, s });
    while (this.frames.length > 2 && g.time - this.frames[0].t > KEEP) this.frames.shift();
  }

  /** Forget everything (a new match, or leaving one). */
  clear(): void {
    this.frames = [];
    this.eng = null;
    this.clip = null;
    this.stand = null;
  }

  /**
   * At game over: cut the clip from just before the winning shot to just after the last cup went.
   * False when there's nothing to show (no cup went in the recorded stretch).
   */
  cut(g: Game, winner: TeamId): boolean {
    this.clip = null;
    this.stand = null;
    const loser: TeamId = winner === 'A' ? 'B' : 'A';
    const f = this.frames;
    if (f.length < 10) return false;
    // When the last of the losers' cups went.
    let key = -Infinity;
    for (const fr of f) for (const x of fr.s.fxs) if (x.team === loser && x.time > key) key = x.time;
    if (!Number.isFinite(key)) return false;
    // The winning shot: the latest hit before that moment.
    const at = f.find((fr) => fr.t >= key) ?? f[f.length - 1];
    const hit = Math.max(-Infinity, ...Object.values(at.s.hz ?? {}).filter((t) => t <= key + 1e-6));
    const from = Math.max(f[0].t, (Number.isFinite(hit) ? Math.min(hit, key - 0.4) : key - 1.6) - LEAD);
    const to = Math.min(f[f.length - 1].t, key + TAIL);
    const clip = f.filter((fr) => fr.t >= from && fr.t <= to);
    if (clip.length < 10 || to - from < 0.6) return false;
    this.clip = clip;
    this.stand = standIn(g);
    return true;
  }

  /** How long the clip runs (real seconds) at the replay speed of `g`. */
  duration(g: Game): number {
    const c = this.clip;
    if (!c) return 0;
    return (c[c.length - 1].t - c[0].t) / (REPLAY_RATE * clockRate(g.cfg));
  }

  /** The stand-in game showing the clip `u` real seconds in (it loops). Null without a clip. */
  at(g: Game, u: number): Game | null {
    const c = this.clip;
    const v = this.stand;
    if (!c || !v) return null;
    const span = c[c.length - 1].t - c[0].t;
    const T = c[0].t + ((u * REPLAY_RATE * clockRate(g.cfg)) % span);
    let i = 0;
    while (i < c.length - 2 && c[i + 1].t <= T) i++;
    const a = c[i];
    const b = c[i + 1];
    // Fresh lists each frame (a loop goes back in time, and the real game's lists aren't touched).
    v.messages = [];
    v.cupFx = [];
    v.celebrations = [];
    v.applyNet(a.s, 'A');
    v.aim.A = { ...a.s.aim.A };
    // Between two recorded frames the ball glides (slow motion would otherwise step).
    const k = b.t > a.t ? Math.min(1, Math.max(0, (T - a.t) / (b.t - a.t))) : 0;
    if (a.s.ball.s === b.s.ball.s) {
      const l = (p: number, q: number) => p + (q - p) * k;
      v.ball.pos = { x: l(a.s.ball.p.x, b.s.ball.p.x), y: l(a.s.ball.p.y, b.s.ball.p.y), z: l(a.s.ball.p.z, b.s.ball.p.z) };
    }
    v.time = T;
    return v;
  }
}

/**
 * A copy of `g` for drawing the replay: it shares the match's players, look and settings, but has
 * its own rules state, ball and lists, so playing the clip on it never touches the real game.
 */
function standIn(g: Game): Game {
  const v = Object.assign(Object.create(Object.getPrototypeOf(g)), g) as Game;
  const clone = <T extends object>(o: T, extra: Partial<T> = {}): T => Object.assign(Object.create(Object.getPrototypeOf(o)), o, extra);
  // The game's rules state lives in its match (the current game is the last one there).
  const games = g.match.games.slice();
  games[games.length - 1] = clone(g.engine);
  const w = v as { -readonly [K in 'match' | 'ball']: Game[K] };
  w.match = clone(g.match, { games, wins: { ...g.match.wins } } as Partial<Game['match']>);
  w.ball = clone(g.ball);
  v.ball.pos = { ...g.ball.pos };
  v.ball.vel = { ...g.ball.vel };
  v.aim = { A: { ...g.aim.A }, B: { ...g.aim.B } };
  v.hitTimes = { ...g.hitTimes };
  v.messages = [];
  v.cupFx = [];
  v.celebrations = [];
  v.feedback = null;
  return v;
}
