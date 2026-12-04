import { describe, expect, it } from 'vitest';
import { profileFromDoc } from '../src/data/shared';
import { cleanDailyBest, dailyLine, dailyOpponent, dailyScore, dailySetup, dayKey, nextDailyBest } from '../src/progress/daily';

describe('daily challenge', () => {
  it('turns over at midnight Eastern time', () => {
    // 03:30 UTC on 5 December is still 4 December in New York.
    expect(dayKey(new Date('2026-12-05T03:30:00Z'))).toBe('2026-12-04');
    expect(dayKey(new Date('2026-12-05T05:30:00Z'))).toBe('2026-12-05');
  });

  it('gives everyone the same setup on a day, and different days differ', () => {
    expect(dailySetup('2026-12-04')).toEqual(dailySetup('2026-12-04'));
    const days = Array.from({ length: 60 }, (_, i) => dailySetup(`2027-01-${String((i % 28) + 1).padStart(2, '0')}`));
    const looks = new Set(days.map((d) => `${d.cpu}${d.formation}${d.speed}${d.design}${d.moon}`));
    expect(looks.size).toBeGreaterThan(10);
    for (const d of days) {
      expect(['medium', 'hard', 'master']).toContain(d.cpu);
      expect(['tree', 'shrub']).toContain(d.formation);
      expect(dailyLine(d)).toMatch(/CPU · /);
    }
  });

  it('scores a quick clean win highest, and a loss never beats a win', () => {
    const win = (left: number, secs: number) => dailyScore({ won: true, myCupsLeft: left, theirCupsLeft: 0, cups: 6, secs });
    const loss = (theirs: number) => dailyScore({ won: false, myCupsLeft: 0, theirCupsLeft: theirs, cups: 6, secs: 90 });
    expect(win(6, 60)).toBe(1000 + 600 + 240);
    expect(win(6, 60)).toBeGreaterThan(win(2, 60));
    expect(win(2, 60)).toBeGreaterThan(win(2, 200));
    expect(win(1, 900)).toBe(1100);
    expect(loss(0)).toBe(500);
    expect(loss(6)).toBe(0);
    expect(loss(0)).toBeLessThan(win(1, 900));
  });

  it("keeps the day's best and counts tries; a new day starts afresh", () => {
    let b = nextDailyBest(null, '2026-12-04', 400, false);
    expect(b).toEqual({ day: '2026-12-04', score: 400, won: false, tries: 1 });
    b = nextDailyBest(b, '2026-12-04', 1500, true);
    expect(b).toEqual({ day: '2026-12-04', score: 1500, won: true, tries: 2 });
    b = nextDailyBest(b, '2026-12-04', 200, false);
    expect(b).toEqual({ day: '2026-12-04', score: 1500, won: true, tries: 3 });
    expect(nextDailyBest(b, '2026-12-05', 100, false)).toEqual({ day: '2026-12-05', score: 100, won: false, tries: 1 });
  });

  it('ignores a malformed saved best', () => {
    expect(cleanDailyBest(null)).toBeNull();
    expect(cleanDailyBest({ day: 'today', score: 5 })).toBeNull();
    expect(cleanDailyBest({ day: '2026-12-04', score: 99999, won: 'yes', tries: -2 })).toEqual({ day: '2026-12-04', score: 5000, won: false, tries: 0 });
  });

  it('picks the same opponent from the same pool, whatever order it comes in', () => {
    const pool = ['k', 'b', 'x', 'a', 'm', 'q'].map((id) => ({ id }));
    const a = dailyOpponent(pool, '2026-12-04');
    const b = dailyOpponent([...pool].reverse(), '2026-12-04');
    expect(a).not.toBeNull();
    expect(a!.id).toBe(b!.id);
    expect(dailyOpponent([], '2026-12-04')).toBeNull();
  });

  it('keeps ranked numbers and the daily best when a profile is read back', () => {
    const card = profileFromDoc({ name: 'Ace', xp: 120, level: 2, elo: 1234, rankedW: 3, rankedL: 1, daily: { day: '2026-12-04', score: 1700, won: true, tries: 2 } });
    expect(card).toMatchObject({ name: 'Ace', elo: 1234, rankedW: 3, rankedL: 1, daily: { day: '2026-12-04', score: 1700, won: true, tries: 2 } });
    const fresh = profileFromDoc({ name: 'New' });
    expect(fresh?.elo).toBeUndefined();
    expect(fresh?.daily).toBeUndefined();
    expect(profileFromDoc({ xp: 5 })).toBeNull();
  });
});
