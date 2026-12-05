import { describe, expect, it } from 'vitest';
import { applyMoon, clockRate, makeConfig, MOON_PACE, MOON_WINDOW } from '../src/config';
import { Game, idleInput, MIN_GREEN } from '../src/game/game';
import { CpuController } from '../src/game/ai';
import { timingWindow } from '../src/game/shot';
import { getStyle } from '../src/core/styles';
import { NEUTRAL_STATS } from '../src/core/stats';
import type { TeamId } from '../src/core/types';

const lcg = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const FR = 1 / 60;

/** Play the ball on from the moment `team`'s rings come up (without anyone swinging): how long the green sweet spot lasts, in real seconds. */
function greenFor(g: Game, team: TeamId): number {
  const G = g as unknown as { tensionPace(): number; cups: never[] };
  const snap = g.ball.snapshot();
  const t0 = g.time;
  const rate = clockRate(g.cfg) * G.tensionPace();
  const r = g.engine.peek().rally!;
  let allowed = Math.max(0, 1 - r.targetBounces);
  let green = 0;
  for (let i = 0; i < 900; i++) {
    const cue = g.timingCue(team);
    if (!cue) break;
    if (Math.abs(cue.offset) <= cue.window * 0.25) green += FR;
    let over = false;
    for (const e of g.ball.step(FR * rate, [])) if (e.type === 'bounce' && allowed-- <= 0) over = true;
    g.time += FR * rate;
    if (over || g.ball.status !== 'flying') break;
  }
  g.ball.restoreSnapshot(snap);
  g.time = t0;
  return green;
}

describe('every ball can be hit well', () => {
  for (const [label, moon, speed] of [
    ['Earth, Masters pace', false, { timeScale: 0.96, window: 0.68 }],
    ['the moon, Normal pace', true, { timeScale: 0.62, window: 1 }],
  ] as const)
    it(`on ${label}, every ball's green sweet spot lasts at least MIN_GREEN`, () => {
      for (const size of [1, 2] as const) {
        const cfg = makeConfig({ teamSize: size });
        cfg.physics.timeScale = speed.timeScale;
        cfg.hitting.windowScale = speed.window;
        if (moon) applyMoon(cfg);
        const g = new Game(cfg, lcg(size * 17 + 3));
        const a = new CpuController('A', 'master', lcg(5));
        const b = new CpuController('B', 'master', lcg(9));
        const had = { A: false, B: false };
        let balls = 0;
        for (let f = 0; f < 60 * 90 && g.engine.peek().phase !== 'gameOver'; f++) {
          for (const t of ['A', 'B'] as const) {
            const up = g.engine.peek().phase === 'rally' && !!g.timingCue(t);
            if (up && !had[t]) {
              balls++;
              expect(greenFor(g, t)).toBeGreaterThanOrEqual(MIN_GREEN - FR / 2);
            }
            had[t] = up;
          }
          g.update(FR, { A: a.input(g), B: b.input(g) });
        }
        expect(balls).toBeGreaterThan(20);
      }
    });

  it('a cup-saved ball gets its sweet spot again after its bounce', () => {
    const g = new Game(makeConfig(), () => 0.1);
    const eng = g.engine;
    eng.dispatch({ type: 'hit', player: { team: 'A', side: 'left' }, peak: 1 });
    eng.dispatch({ type: 'bounce', x: 0.6, y: 0.3 });
    eng.dispatch({ type: 'bounce', x: 1.83, y: 0.9 });
    eng.dispatch({ type: 'hit', player: { team: 'B', side: 'right' }, peak: 1 });
    eng.dispatch({ type: 'cupContact', team: 'A', cupId: 'r3c0' });
    // Off the cup and falling toward A's side of the table.
    g.ball.launch({ x: 0.35, y: 0.3, z: 0.25 }, { x: 0.05, y: 0, z: -0.3 });
    expect(g.canSwing('A')).toBe(true);
    const idle = idleInput();
    let bounced = false;
    let afterBounce: number | null = null;
    for (let i = 0; i < 300 && g.ball.status === 'flying'; i++) {
      const before = eng.peek().rally!.targetBounces;
      g.update(FR, { A: idle, B: idle });
      if (!bounced && eng.peek().rally && eng.peek().rally!.targetBounces > before) {
        bounced = true;
        afterBounce = g.timingCue('A')?.offset ?? null;
        break;
      }
    }
    expect(bounced).toBe(true);
    // Coming up off the table: the rings count down again (early), toward the top of the bounce.
    expect(afterBounce).not.toBeNull();
    expect(afterBounce!).toBeLessThan(0);
  });
});

describe('the moon', () => {
  it('runs its clock faster than Earth at the same Speed setting', () => {
    const earth = makeConfig();
    const moon = makeConfig();
    applyMoon(moon);
    expect(clockRate(moon) / clockRate(earth)).toBeCloseTo(MOON_PACE, 9);
    applyMoon(moon, false);
    expect(clockRate(moon)).toBeCloseTo(clockRate(earth), 9);
  });

  it('gives slow, floaty balls no bigger window: speeds count as Earth speeds', () => {
    const earth = makeConfig();
    const moon = makeConfig();
    applyMoon(moon);
    const hit = getStyle('standardHit');
    const k = Math.sqrt(earth.physics.gravity / moon.physics.gravity);
    for (const v of [1.5, 2.4, 4, 6]) {
      const we = timingWindow(earth, hit, { stats: NEUTRAL_STATS, ballSpeed: v });
      const wm = timingWindow(moon, hit, { stats: NEUTRAL_STATS, ballSpeed: v / k });
      expect(wm).toBeCloseTo(we * MOON_WINDOW, 9);
      // In real time the moon's window is shorter than Earth's.
      expect(wm / clockRate(moon)).toBeLessThan(we / clockRate(earth));
    }
  });
});
