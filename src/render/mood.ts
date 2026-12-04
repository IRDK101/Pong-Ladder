// Body language for the players on the table: a breathing bob at rest, a hop when their team sinks
// a cup, bouncing after a win and a slump after a loss. Pure numbers (the renderer draws them).

import { reducedMotion } from '../access';
import type { PlayerId } from '../core/types';
import type { Game } from '../game/game';

/**
 * Body language: a slow two-step breathing bob at rest, a hop when their team sinks a cup, bouncing
 * hops after a win and a slump after a loss. `lift` is how high off the floor (a share of their
 * height), `sx`/`sy` a squash or stretch about the feet, and `swing` overrides the paddle's swing.
 */
export function bodyMood(game: Pick<Game, 'engine' | 'cupFx' | 'time'>, p: PlayerId, still = reducedMotion()): { lift: number; sx: number; sy: number; swing: number | null } {
  const st = game.engine.peek();
  const ph = (p.team === 'A' ? 0 : 1.3) + (p.side === 'left' ? 0 : 0.7);
  if (st.phase === 'gameOver' && st.winner) {
    if (st.winner !== p.team) return { lift: 0, sx: 1.03, sy: 0.92, swing: -0.5 };
    if (still) return { lift: 0, sx: 1, sy: 1.03, swing: 1.4 };
    const u = (game.time * 1.6 + ph * 0.37) % 1;
    const air = u < 0.55 ? Math.sin((u / 0.55) * Math.PI) : 0;
    const land = u >= 0.55 && u < 0.7;
    return { lift: air * 0.1, sx: land ? 1.05 : 1, sy: land ? 0.93 : air > 0.2 ? 1.04 : 1, swing: 1.4 };
  }
  // The latest sink by this team (cup effects are in time order; a sink is on the other team's cup).
  for (let i = game.cupFx.length - 1; i >= 0; i--) {
    const f = game.cupFx[i];
    if (f.kind !== 'sink') continue;
    if (f.team === p.team) break;
    const t = game.time - f.time - (p.side === 'left' ? 0 : 0.06);
    if (t < 0 || t > 0.7) break;
    if (still) return { lift: 0, sx: 1, sy: 1.03, swing: 1.2 };
    if (t < 0.45) return { lift: Math.sin((t / 0.45) * Math.PI) * 0.08, sx: 1, sy: 1.04, swing: 1.2 };
    return { lift: 0, sx: t < 0.58 ? 1.05 : 1, sy: t < 0.58 ? 0.94 : 1, swing: null };
  }
  if (still) return { lift: 0, sx: 1, sy: 1, swing: null };
  return { lift: 0, sx: 1, sy: Math.sin(game.time * 2.2 + ph * 2) > 0.3 ? 1.015 : 1, swing: null };
}

