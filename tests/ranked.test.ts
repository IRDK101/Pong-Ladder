import { describe, expect, it } from 'vitest';
import { ELO_START, eloAfter, eloExpected, isRanked, rankedOf } from '../src/progress/ranked';

describe('Ranked Elo', () => {
  it('everyone starts at 1000; equal players are a coin flip and move 16 either way', () => {
    expect(rankedOf(null)).toEqual({ elo: ELO_START, wins: 0, losses: 0 });
    expect(eloExpected(1000, 1000)).toBeCloseTo(0.5);
    expect(eloAfter(1000, 1000, true)).toBe(1016);
    expect(eloAfter(1000, 1000, false)).toBe(984);
  });

  it('beating a stronger player gains more than beating a weaker one, and ratings stay balanced', () => {
    const upset = eloAfter(1000, 1400, true) - 1000;
    const expected = eloAfter(1400, 1000, true) - 1400;
    expect(upset).toBeGreaterThan(expected);
    // What one gains the other loses.
    expect(eloAfter(1000, 1400, true) - 1000).toBe(-(eloAfter(1400, 1000, false) - 1400));
  });

  it('only players with Ranked matches are on the rating board', () => {
    expect(isRanked({})).toBe(false);
    expect(isRanked({ elo: 1030, rankedW: 2, rankedL: 1 })).toBe(true);
    expect(rankedOf({ elo: 'x', rankedW: -3 })).toEqual({ elo: 1000, wins: 0, losses: 0 });
  });
});
