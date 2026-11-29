import { describe, expect, it } from 'vitest';
import { applyMoon, makeConfig, MOON_GRAVITY } from '../src/config';
import { Game } from '../src/game/game';
import { CpuController } from '../src/game/ai';
import { suitSprite } from '../src/core/spacesuit';
import { composeSprite } from '../src/core/sprite';

const lcg = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('moon mode', () => {
  it('uses lunar gravity, and the serve toss still rises to the same height', () => {
    const earth = makeConfig();
    const moon = makeConfig();
    applyMoon(moon);
    expect(moon.moon).toBe(true);
    expect(moon.physics.gravity).toBe(MOON_GRAVITY);
    const apex = (c: typeof earth) => c.hitting.tossSpeed ** 2 / (2 * c.physics.gravity);
    expect(apex(moon)).toBeCloseTo(apex(earth), 6);
    applyMoon(moon, false);
    expect(moon.physics.gravity).toBe(earth.physics.gravity);
    expect(moon.hitting.tossSpeed).toBeCloseTo(earth.hitting.tossSpeed, 9);
  });

  it('a whole CPU game plays out on the moon (slower, floatier, still finishes)', () => {
    const cfg = makeConfig({ teamSize: 1 });
    applyMoon(cfg);
    cfg.formation = 'shrub';
    const g = new Game(cfg, lcg(7));
    const a = new CpuController('A', 'hard', lcg(11));
    const b = new CpuController('B', 'hard', lcg(13));
    let hits = 0;
    let lastHits = '';
    for (let f = 0; f < 60 * 1500 && g.engine.peek().phase !== 'gameOver'; f++) {
      g.update(1 / 60, { A: a.input(g), B: b.input(g) });
      const h = JSON.stringify(g.hitTimes);
      if (h !== lastHits) (hits++, (lastHits = h));
    }
    expect(g.engine.peek().phase).toBe('gameOver');
    expect(hits).toBeGreaterThan(10);
  });

  it('spacesuits keep the size, show the face in the visor and differ from behind', () => {
    const sp = composeSprite({ skin: 2, hairStyle: 1, hairColor: 1, shirtStyle: 0, shirtColor: 0, pantsColor: 0, build: 0, accessory: 0 });
    const front = suitSprite(sp, false, '#ff6a5c');
    const back = suitSprite(sp, true, '#ff6a5c');
    expect([front.w, front.h]).toEqual([32, 48]);
    expect(front.pixels.join()).not.toBe(back.pixels.join());
    // Eye row in the visor carries (tinted) face pixels, not just glass.
    const row = front.pixels.slice(10 * 32 + 11, 10 * 32 + 21);
    expect(new Set(row).size).toBeGreaterThan(2);
    expect(suitSprite(sp, false, '#ff6a5c')).toBe(front); // cached
  });
});
