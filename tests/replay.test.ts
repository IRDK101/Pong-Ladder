import { describe, expect, it } from 'vitest';
import { makeConfig } from '../src/config';
import { CpuController } from '../src/game/ai';
import { Game, genericRoster } from '../src/game/game';
import { Replay } from '../src/game/replay';

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

describe('instant replay', () => {
  it('cuts the winning shot out of a finished game and plays it without touching the game', () => {
    const r = rng(5);
    const g = new Game(makeConfig({ teamSize: 1, formation: 'shrub', penaltyCupSelection: 'auto' }), r, genericRoster(1));
    const a = new CpuController('A', 'hard', r);
    const b = new CpuController('B', 'hard', r);
    const rp = new Replay();
    for (let t = 0; t < 3000 && g.engine.peek().phase !== 'gameOver'; t += 1 / 60) {
      g.update(1 / 60, { A: a.input(g), B: b.input(g) });
      rp.record(g);
    }
    const st = g.engine.peek();
    expect(st.phase).toBe('gameOver');
    expect(rp.cut(g, st.winner!)).toBe(true);
    const dur = rp.duration(g);
    expect(dur).toBeGreaterThan(1);
    expect(dur).toBeLessThan(15);
    const before = JSON.stringify({ st: g.engine.peek(), ball: g.ball.pos, time: g.time, msgs: g.messages.length, fx: g.cupFx.length });
    const seen = new Set<string>();
    let sawFlying = false;
    for (let u = 0; u < dur; u += 0.05) {
      const v = rp.at(g, u)!;
      expect(v).not.toBe(g);
      expect(v.engine).not.toBe(g.engine);
      seen.add(v.engine.peek().phase);
      if (v.ball.status === 'flying') sawFlying = true;
    }
    // The clip shows play (the ball in the air) leading up to the end.
    expect(sawFlying).toBe(true);
    expect(seen.size).toBeGreaterThan(0);
    expect(JSON.stringify({ st: g.engine.peek(), ball: g.ball.pos, time: g.time, msgs: g.messages.length, fx: g.cupFx.length })).toBe(before);
    // A new game starts a new recording.
    rp.clear();
    expect(rp.clip).toBeNull();
    expect(rp.at(g, 0)).toBeNull();
  });
});
