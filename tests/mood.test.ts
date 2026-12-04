import { describe, expect, it } from 'vitest';
import { setAccess } from '../src/access';
import { pixelRing } from '../src/render/crisp';
import { bodyMood } from '../src/render/mood';
import { cleanPrefs, DEFAULT_PREFS } from '../src/ui/settings';
import { AL, BL } from './helpers';

/** A stand-in game: the engine's phase and winner, the cup effects and the clock. */
function fake(o: { phase?: string; winner?: 'A' | 'B'; fx?: { kind: 'hit' | 'sink'; team: 'A' | 'B'; time: number }[]; time: number }) {
  return {
    engine: { peek: () => ({ phase: o.phase ?? 'rally', winner: o.winner }) },
    cupFx: (o.fx ?? []).map((f) => ({ ...f, cupId: 'c1', x: 0, y: 0 })),
    time: o.time,
  } as unknown as Parameters<typeof bodyMood>[0];
}

describe('body language', () => {
  it('hops when your team sinks a cup, not when theirs does', () => {
    const g = fake({ fx: [{ kind: 'sink', team: 'B', time: 10 }], time: 10.2 });
    expect(bodyMood(g, AL, false).lift).toBeGreaterThan(0.03);
    expect(bodyMood(g, BL, false).lift).toBe(0);
    // Long after, back to normal.
    expect(bodyMood(fake({ fx: [{ kind: 'sink', team: 'B', time: 10 }], time: 12 }), AL, false).lift).toBe(0);
  });
  it('slumps after a loss and bounces after a win', () => {
    const g = fake({ phase: 'gameOver', winner: 'A', time: 3 });
    const lose = bodyMood(g, BL, false);
    expect(lose.sy).toBeLessThan(1);
    expect(lose.swing).toBeLessThan(0);
    const lifts = Array.from({ length: 40 }, (_, i) => bodyMood(fake({ phase: 'gameOver', winner: 'A', time: 3 + i * 0.03 }), AL, false).lift);
    expect(Math.max(...lifts)).toBeGreaterThan(0.05);
  });
  it('keeps still with reduced motion', () => {
    for (let t = 0; t < 2; t += 0.1) {
      expect(bodyMood(fake({ fx: [{ kind: 'sink', team: 'B', time: 0 }], time: t }), AL, true).lift).toBe(0);
      expect(bodyMood(fake({ phase: 'gameOver', winner: 'A', time: t }), AL, true).lift).toBe(0);
      expect(bodyMood(fake({ time: t }), AL, true).sy).toBe(1);
    }
    setAccess({ reducedMotion: true, colorAssist: false, vibrate: false });
    expect(bodyMood(fake({ fx: [{ kind: 'sink', team: 'B', time: 0 }], time: 0.2 }), AL).lift).toBe(0);
    setAccess({ reducedMotion: false, colorAssist: false, vibrate: true });
  });
});

describe('comfort settings', () => {
  it('default to auto motion, no color cue and vibration on, and survive bad saves', () => {
    expect(DEFAULT_PREFS).toMatchObject({ motion: 'auto', colorAssist: false, vibrate: true });
    expect(cleanPrefs({ motion: 'sideways', colorAssist: 'yes', vibrate: 0 })).toMatchObject({ motion: 'auto', colorAssist: false, vibrate: true });
    expect(cleanPrefs({ motion: 'reduced', colorAssist: true, vibrate: false })).toMatchObject({ motion: 'reduced', colorAssist: true, vibrate: false });
  });
});

describe('dashed pixel ring', () => {
  it('leaves gaps between the dashes', () => {
    const filled = (dashes: number) => {
      let n = 0;
      const ctx = { fillStyle: '', fillRect: () => n++ } as unknown as CanvasRenderingContext2D;
      pixelRing(ctx, 20, 20, 12, 12, 2, '#fff', dashes);
      return n;
    };
    const whole = filled(0);
    const dashed = filled(8);
    expect(dashed).toBeGreaterThan(whole * 0.35);
    expect(dashed).toBeLessThan(whole * 0.65);
  });
});
