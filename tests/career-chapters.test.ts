import { describe, expect, it } from 'vitest';
import { makeConfig } from '../src/config';
import { newCharacter, type Character } from '../src/core/character';
import type { LogEntry } from '../src/core/rules';
import { NEUTRAL_STATS } from '../src/core/stats';
import { CpuController } from '../src/game/ai';
import { counters, Game, genericRoster } from '../src/game/game';
import {
  applyCareerResult,
  bossRung,
  careerChapters,
  careerCharacter,
  careerLadder,
  chapterReward,
  cleanCareer,
  GEAR_LIST,
  isBoss,
  LADDER,
  newCareer,
  pointsLeft,
  toggleGear,
  type CareerSave,
} from '../src/progress/career';
import { applyDrillResult, drillById, DRILLS, drillTally, medalFor } from '../src/progress/drills';

const me = () => ({ ...newCharacter('Rookie'), stats: { accuracy: 9, power: 9, spin: 9, serve: 9, saves: 9 } });
const chars = (plain: number, masters: number): Character[] => [
  ...Array.from({ length: plain }, (_, i) => ({ ...newCharacter(`p${i}`), id: `p${i}`, master: false, stats: { accuracy: 1 + (i % 9), power: 1, spin: 1, serve: 1, saves: 1 } })),
  ...Array.from({ length: masters }, (_, i) => ({ ...newCharacter(`m${i}`), id: `m${i}`, master: true, stats: { accuracy: 10, power: 10, spin: 10, serve: 10, saves: 10 } })),
];

describe('Road to Masters: chapters and bosses', () => {
  it('splits the road into chapters of about five, with the Masters last, each ending in a boss', () => {
    const road = careerLadder(chars(23, 2), newCharacter('base'));
    const ch = careerChapters(road);
    expect(ch.map((c) => c.title)).toEqual(['Pledge Night', 'Rush Week', 'Homecoming', 'Winter Carnival', 'Green Key', 'The Masters']);
    expect(ch.map((c) => c.to - c.from + 1)).toEqual([4, 4, 5, 5, 5, 2]);
    // Every rung is in exactly one chapter, in order.
    expect(ch[0].from).toBe(0);
    for (let i = 1; i < ch.length; i++) expect(ch[i].from).toBe(ch[i - 1].to + 1);
    expect(ch[ch.length - 1].to).toBe(road.length - 1);
    expect(ch[ch.length - 1].masters).toBe(true);
    expect(isBoss(ch, 3)).toBe(true);
    expect(isBoss(ch, 2)).toBe(false);
    // The stand-in road works the same way.
    const stand = careerChapters(careerLadder([], newCharacter('base')));
    expect(stand.length).toBe(3);
    expect(stand[stand.length - 1].to).toBe(LADDER.length - 1);
  });

  it('a boss plays with a sharper CPU, a faster ball and +1 to every stat (capped)', () => {
    const road = careerLadder(chars(10, 1), newCharacter('base'));
    const b = bossRung(road[4]);
    expect(['noob', 'easy', 'medium', 'hard', 'master'].indexOf(b.cpu)).toBe(['noob', 'easy', 'medium', 'hard', 'master'].indexOf(road[4].cpu) + 1);
    expect(b.speedStep).toBe(road[4].speedStep + 1);
    expect(b.char.stats.accuracy).toBe(road[4].char.stats.accuracy + 1);
    const top = bossRung(road[road.length - 1]);
    expect(top.cpu).toBe('master');
    expect(top.char.stats.power).toBe(10);
    expect(top.speedStep).toBeLessThanOrEqual(12);
  });

  it('beating a chapter’s boss gives its rewards once: XP, stat points and career gear', () => {
    const road = careerLadder(chars(10, 1), newCharacter('base'));
    const ch = careerChapters(road);
    let s = newCareer(me());
    for (let i = 0; i < ch[0].to; i++) {
      const r = applyCareerResult(s, true, 3, road[i], road);
      expect(r.chapters).toEqual([]);
      s = r.save;
    }
    const before = s.xp;
    const win = applyCareerResult(s, true, 3, { ...road[ch[0].to], boss: true }, road);
    expect(win.chapters.map((d) => d.chapter.index)).toEqual([0]);
    const reward = chapterReward(ch[0], ch);
    expect(win.save.chapters).toBe(1);
    expect(win.save.bonus).toBe(reward.points);
    expect(win.save.gear).toEqual(expect.arrayContaining(['sweatband']));
    expect(win.save.xp - before).toBe(win.xp);
    expect(win.xp).toBeGreaterThan(reward.xp);
    expect(pointsLeft(win.save)).toBeGreaterThanOrEqual(reward.points);
    // Beating the boss again gives nothing more for the chapter.
    expect(applyCareerResult(win.save, true, 3, road[ch[0].to], road).chapters).toEqual([]);
    // A loss to a boss finishes nothing.
    expect(applyCareerResult(s, false, 3, { ...road[ch[0].to], boss: true }, road).chapters).toEqual([]);
  });

  it('a short road still gives all the chapter gear (the last everyday chapter gives what’s left)', () => {
    const road = careerLadder(chars(10, 1), newCharacter('base'));
    const ch = careerChapters(road);
    const everyday = ch.filter((c) => !c.masters);
    const all = new Set(ch.flatMap((c) => chapterReward(c, ch).gear));
    for (const g of GEAR_LIST.filter((x) => typeof x.from === 'number' || x.from === 'masters')) expect(all.has(g.id)).toBe(true);
    expect(chapterReward(everyday[everyday.length - 1], ch).gear.length).toBeGreaterThan(1);
  });
});

describe('Road to Masters: career gear', () => {
  it('only earned gear can be worn, one of each kind, and it shows on the career character', () => {
    let s: CareerSave = { ...newCareer(me()), gear: ['sweatband', 'shades', 'ember'] };
    expect(toggleGear(s, 'laurel')).toBe(s);
    s = toggleGear(s, 'sweatband');
    s = toggleGear(s, 'ember');
    expect(careerCharacter(s)!.cosmetics).toMatchObject({ spriteItem: 'sweatband', celebration: 'ember', nameColor: null });
    s = toggleGear(s, 'shades');
    expect(s.wear!.spriteItem).toBe('shades');
    s = toggleGear(s, 'shades');
    expect(s.wear!.spriteItem).toBeNull();
    // A saved career is checked: unknown gear dropped, and nothing unearned worn.
    const back = cleanCareer({ ...s, gear: ['ember', 'nope'], wear: { spriteItem: 'laurel', nameColor: null, celebration: 'ember' } })!;
    expect(back.gear).toEqual(['ember']);
    expect(back.wear).toEqual({ spriteItem: null, nameColor: null, celebration: 'ember' });
  });
});

describe('Road to Masters: training drills', () => {
  const hit = (seq: number, team: 'A' | 'B', timing: number, counter?: boolean): LogEntry => ({ seq, kind: 'input', data: { type: 'hit', player: { team, side: 'left' }, peak: 1, timing, ...(counter === undefined ? {} : { counter }) } });
  const call = (seq: number, data: object): LogEntry => ({ seq, kind: 'call', data });

  it('Sweet Spot scores Perfect 2 and Good 1 over twelve hits, then ends', () => {
    const d = drillById('timing')!;
    const log: LogEntry[] = [];
    for (let i = 0; i < 14; i++) {
      log.push(hit(log.length, 'A', i % 3 === 0 ? 0.9 : i % 3 === 1 ? 0.6 : 0.2));
      log.push(hit(log.length, 'B', 0.7));
    }
    const t = drillTally(d, log);
    expect(t.chances).toBe(12);
    expect(t.score).toBe(4 * 2 + 4 * 1);
    expect(t.done).toBe(true);
    expect(drillTally(d, log.slice(0, 6)).done).toBe(false);
  });

  it('Spin Doctor counts counters and clean returns of spinning balls; Last Line counts saves', () => {
    const spin = drillById('spin')!;
    const log = [hit(0, 'A', 0.7, true), hit(1, 'B', 0.7), hit(2, 'A', 0.7, false), call(3, { kind: 'hitOut', player: { team: 'A', side: 'left' }, text: '' }), hit(4, 'A', 0.7)];
    // A countered clean return (2), an uncountered miss (0), a serve without incoming spin (not a chance).
    expect(drillTally(spin, log)).toMatchObject({ chances: 2, score: 2 });
    const saves = drillById('saves')!;
    const cup = { team: 'A', cupId: 'c1' };
    const s = [call(0, { kind: 'cupHit', cup, player: { team: 'B', side: 'left' }, text: '' }), call(1, { kind: 'saveMade', cup, player: { team: 'A', side: 'left' }, text: '' }), call(2, { kind: 'cupHit', cup, player: { team: 'B', side: 'left' }, text: '' }), call(3, { kind: 'saveFailed', cup, text: '' })];
    expect(drillTally(saves, s)).toMatchObject({ chances: 2, score: 1, done: false });
  });

  it('medals give XP the first time; a first gold also gives 2 stat points and the drill’s gear', () => {
    const d = drillById('timing')!;
    let s = newCareer(me());
    const bronze = applyDrillResult(s, d, d.medals.bronze);
    expect(bronze.medal).toBe('bronze');
    expect(bronze.newMedal).toBe(true);
    s = bronze.save;
    const again = applyDrillResult(s, d, d.medals.bronze);
    expect(again.newMedal).toBe(false);
    expect(again.xp).toBeLessThan(bronze.xp);
    const gold = applyDrillResult(s, d, d.max);
    expect(gold.medal).toBe('gold');
    expect(gold.points).toBe(2);
    expect(gold.gear).toEqual(['metronome']);
    expect(gold.save.drills!.timing).toBe(d.max);
    expect(applyDrillResult(gold.save, d, d.max).points).toBe(0);
    for (const x of DRILLS) expect(medalFor(x, x.max)).toBe('gold');
  });

  it('a drill played out by CPUs ends on its own, and a sharp player medals', () => {
    for (const d of DRILLS) {
      const cfg = makeConfig({ teamSize: 1, formation: 'tree', penaltyCupSelection: 'auto' });
      cfg.players = { mode: 'coop', cpu: d.coach.cpu, mySide: 'A' };
      let seed = 7;
      const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const r = genericRoster(1);
      const coach = { ...r['B-left'], stats: { ...d.coach.stats } };
      const g = new Game(cfg, rng, { 'A-left': r['A-left'], 'A-right': r['A-left'], 'B-left': coach, 'B-right': coach });
      const a = new CpuController('A', 'master', rng);
      const b = new CpuController('B', d.coach.cpu, rng, d.coach.tune);
      let t = drillTally(d, g.engine.log);
      for (let s = 0; s < 1500 && !t.done; s += 1 / 60) {
        g.update(1 / 60, { A: a.input(g), B: b.input(g) });
        t = drillTally(d, g.engine.log);
      }
      expect(t.done, d.id).toBe(true);
      expect(medalFor(d, t.score), d.id).not.toBeNull();
    }
    expect(NEUTRAL_STATS.accuracy).toBeGreaterThan(0);
  });

  it('a counter is the opposite spin: back on top, top on back, sidespin the other way', () => {
    expect(counters({ top: 0.8, side: 0 }, { type: 'back', dir: 1 })).toBe(true);
    expect(counters({ top: 0.8, side: 0 }, { type: 'top', dir: 1 })).toBe(false);
    expect(counters({ top: -0.6, side: 0.1 }, { type: 'top', dir: 1 })).toBe(true);
    expect(counters({ top: 0.1, side: 0.7 }, { type: 'side', dir: -1 })).toBe(true);
    expect(counters({ top: 0.1, side: 0.7 }, { type: 'side', dir: 1 })).toBe(false);
    expect(counters({ top: 0.05, side: 0.05 }, { type: 'back', dir: 1 })).toBeNull();
    expect(counters({ top: 0.8, side: 0 }, null)).toBe(false);
  });
});
