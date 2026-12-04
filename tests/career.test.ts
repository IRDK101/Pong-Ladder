import { describe, expect, it } from 'vitest';
import { newCharacter } from '../src/core/character';
import { validateCharacter } from '../src/core/character';
import { applyCareerResult, careerCharacter, careerLadder, careerLevel, careerLineup, careerStats, careerUnlocked, cleanCareer, LADDER, newCareer, nextRung, nextUnlock, opponentCharacter, pointsLeft, spendPoint, unlockedTeammates, withLook, withMate } from '../src/progress/career';
import { normalizeProgress } from '../src/progress/unlocks';

const OPP = { id: 'c-opp', height: 0 };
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
    const r = applyCareerResult(s, true, 6, OPP);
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
    const lost = applyCareerResult(s, false, 2, OPP);
    expect(lost.climbed).toBe(false);
    expect(lost.save.beaten).toBe(s.beaten);
    expect(lost.xp).toBeLessThan(applyCareerResult(s, true, 2, OPP).xp);
  });

  it('levelling up reports what it unlocked', () => {
    const s = { ...newCareer(me()), xp: 95 };
    const r = applyCareerResult(s, true, 3, OPP);
    expect(r.levelsGained).toBeGreaterThanOrEqual(1);
    expect(r.unlocked.map((u) => u.id)).toContain('redSolo');
  });

  it('the ladder is the game’s characters, weakest first, Masters on top; beating one unlocks them', () => {
    const mk = (id: string, total: number, master = false) => ({ ...newCharacter(id), id, master, stats: { accuracy: total, power: 1, spin: 1, serve: 1, saves: 1 } });
    const chars = [mk('star', 9, true), mk('mid', 5), mk('low', 2), mk('top', 8), mk('star2', 3, true), { ...mk('career-x', 1) }];
    const road = careerLadder(chars, newCharacter('base'));
    expect(road.map((r) => r.id)).toEqual(['low', 'mid', 'top', 'star2', 'star']);
    expect(road[0].cpu).toBe('noob');
    expect(road.at(-1)!.cpu).toBe('master');
    expect(road[3].cpu).toBe('master');
    // The ball speeds up the whole way: slow at the bottom, Masters pace at the top.
    for (let i = 1; i < road.length; i++) expect(road[i].speedStep).toBeGreaterThan(road[i - 1].speedStep);
    expect(road[0].speedStep).toBe(1);
    expect(road.at(-1)!.speedStep).toBe(12);
    let s = newCareer(me());
    expect(nextRung(s, road)).toBe(0);
    const won = applyCareerResult(s, true, 4, road[0]);
    expect(won.climbed).toBe(true);
    s = won.save;
    expect(nextRung(s, road)).toBe(1);
    expect(unlockedTeammates(s, chars).map((c) => c.id)).toEqual(['low']);
    // Higher up pays more.
    expect(applyCareerResult(s, true, 4, road[4]).xp).toBeGreaterThan(won.xp);
    // Beating someone twice doesn't count twice.
    expect(applyCareerResult(s, true, 4, road[0]).climbed).toBe(false);
  });

  it('with no characters loaded the stand-in ladder is used; old saves carry their wins over', () => {
    const road = careerLadder([], newCharacter('base'));
    expect(road).toHaveLength(LADDER.length);
    expect(road.every((r) => r.standIn)).toBe(true);
    const old = { ...newCareer(me()), beaten: 2 } as Record<string, unknown>;
    delete old.beatenIds;
    const s = cleanCareer(old)!;
    expect(s.beatenIds).toEqual(['career-opp-0', 'career-opp-1']);
    expect(nextRung(s, road)).toBe(2);
  });

  it('the stand-in ladder climbs: every opponent is at least as strong as the one before', () => {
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
  it('a teammate picked from the beaten characters makes career matches 2v2 against a fair pair', () => {
    const mk = (id: string, total: number) => ({ ...newCharacter(id), id, master: false, stats: { accuracy: total, power: 1, spin: 1, serve: 1, saves: 1 } });
    const chars = [mk('a', 1), mk('b', 2), mk('c', 3), mk('d', 4), mk('e', 5)];
    const road = careerLadder(chars, newCharacter('base'));
    let s = newCareer(me());
    // Nobody beaten yet: only 1v1, and a teammate who isn't unlocked can't be picked.
    expect(withMate(s, 'a').mate).toBeUndefined();
    expect(careerLineup(s, road, 0)).toEqual({ mate: null, oppMate: null });
    s = applyCareerResult(s, true, 3, road[0]).save;
    s = applyCareerResult(s, true, 3, road[1]).save;
    s = withMate(s, 'a');
    expect(s.mate).toBe('a');
    // Against c (rung 2): you and a, against c and b (the next rung down that isn't your teammate).
    const l = careerLineup(s, road, nextRung(s, road));
    expect(l.mate?.id).toBe('a');
    expect(l.oppMate?.id).toBe('b');
    // With b as the teammate, c's partner is the rung below b.
    expect(careerLineup(withMate(s, 'b'), road, 2).oppMate?.id).toBe('a');
    // Saved and read back, the pick stays; one not beaten is dropped; Solo clears it.
    expect(cleanCareer(JSON.parse(JSON.stringify(s)))!.mate).toBe('a');
    expect(cleanCareer({ ...s, mate: 'e' })!.mate).toBeUndefined();
    expect(withMate(s, null).mate).toBeUndefined();
    // The stand-in road has no real teammates.
    expect(careerLineup({ ...s, beatenIds: ['career-opp-0'], mate: 'career-opp-0' }, careerLadder([], newCharacter('base')), 1).mate).toBeNull();
  });
});
