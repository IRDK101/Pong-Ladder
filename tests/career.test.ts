import { describe, expect, it } from 'vitest';
import { newCharacter } from '../src/core/character';
import { validateCharacter } from '../src/core/character';
import { applyCareerResult, careerCharacter, careerLevel, careerStats, careerUnlocked, cleanCareer, LADDER, newCareer, nextUnlock, opponentCharacter, pointsLeft, spendPoint, withLook } from '../src/progress/career';
import { normalizeProgress } from '../src/progress/unlocks';

const me = () => ({ ...newCharacter('Rookie'), stats: { accuracy: 9, power: 9, spin: 9, serve: 9, saves: 9 } });

describe('Road to Masters', () => {
  it('a new career starts at level 1 with 1 in every stat and only the starter unlocks', () => {
    const s = newCareer(me());
    expect(careerLevel(s.xp).level).toBe(1);
    expect(careerStats(s)).toEqual({ accuracy: 1, power: 1, spin: 1, serve: 1, saves: 1 });
    expect(careerCharacter(s)!.stats.power).toBe(1);
    expect(validateCharacter(careerCharacter(s)!)).toEqual([]);
    expect(pointsLeft(s)).toBe(0);
    expect(careerUnlocked(s, 'table', 'plain')).toBe(true);
    expect(careerUnlocked(s, 'cup', 'clear')).toBe(true);
    expect(careerUnlocked(s, 'drink', 'water')).toBe(true);
    expect(careerUnlocked(s, 'table', 'saints')).toBe(false);
    expect(careerUnlocked(s, 'cup', 'redSolo')).toBe(false);
    expect(careerUnlocked(s, 'setting', 'Moon')).toBe(false);
    expect(nextUnlock(s)!.level).toBe(2);
  });

  it('matches give XP; levels give 2 stat points each to spend (stats cap at 10)', () => {
    let s = newCareer(me());
    const r = applyCareerResult(s, true, 6);
    expect(r.xp).toBeGreaterThan(0);
    expect(r.climbed).toBe(true);
    expect(r.save.beaten).toBe(1);
    s = { ...r.save, xp: 100 + 150 }; // level 3
    expect(careerLevel(s.xp).level).toBe(3);
    expect(pointsLeft(s)).toBe(4);
    s = spendPoint(s, 'power');
    s = spendPoint(s, 'power');
    expect(careerStats(s).power).toBe(3);
    expect(pointsLeft(s)).toBe(2);
    // A loss gives less XP and doesn't climb.
    const lost = applyCareerResult(s, false, 2);
    expect(lost.climbed).toBe(false);
    expect(lost.save.beaten).toBe(s.beaten);
    expect(lost.xp).toBeLessThan(applyCareerResult(s, true, 2).xp);
  });

  it('levelling up reports what it unlocked', () => {
    const s = { ...newCareer(me()), xp: 95 };
    const r = applyCareerResult(s, true, 3);
    expect(r.levelsGained).toBeGreaterThanOrEqual(1);
    expect(r.unlocked.map((u) => u.id)).toContain('redSolo');
  });

  it('the ladder climbs: every opponent is at least as strong as the one before', () => {
    const total = (i: number) => Object.values(LADDER[i].stats).reduce((a, b) => a + b, 0);
    for (let i = 1; i < LADDER.length; i++) expect(total(i)).toBeGreaterThanOrEqual(total(i - 1));
    for (let i = 0; i < LADDER.length; i++) expect([i, validateCharacter(opponentCharacter(i, newCharacter("x")))]).toEqual([i, []]);
  });

  it('the save lives in the progress record, survives a round trip, and keeps its stats when the look changes', () => {
    const s = spendPoint({ ...newCareer(me()), xp: 120 }, 'saves');
    const back = normalizeProgress(JSON.parse(JSON.stringify({ career: s })));
    expect(back.career).toEqual(s);
    expect(cleanCareer({ junk: true })).toBeNull();
    const renamed = withLook(s, { ...me(), name: 'Pro' });
    expect(careerCharacter(renamed)!.name).toBe('Pro');
    expect(careerStats(renamed).saves).toBe(2);
  });
});
