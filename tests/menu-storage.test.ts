import { makeConfig } from '../src/config';
import { RulesEngine } from '../src/core/rules';
import { newCharacter, newProfile } from '../src/core/character';
import { AppStore, memoryStore, newMatchRecord } from '../src/data/storage';
import { Menu, rowRect, speedTrack } from '../src/ui/menu';
import { AL, Script } from './helpers';

describe('pre-game menu', () => {
  it('defaults to tree / single game / team chooses / ski off', () => {
    const cfg = new Menu().config();
    expect(cfg).toMatchObject({ formation: 'tree', matchFormat: 'single', penaltyCupSelection: 'choose', skiCollision: false });
  });

  it('skips locked tables and never hands out a locked one', () => {
    const m = new Menu();
    m.tableLocked = (v) => v !== 'plain' && v !== 'pitch';
    expect(m.config().design).toBe('plain');
    m.setDesign('saints'); // locked: refused
    expect(m.config().design).toBe('plain');
    m.setDesign('pitch');
    expect(m.config().design).toBe('pitch');
    m.tableLocked = (v) => v !== 'larks';
    expect(m.config().design).toBe('larks');
  });

  it('defaults to head-to-head, medium CPU, behind-Team-A view, cursor on Quick match', () => {
    const cfg = new Menu().config();
    expect(cfg.players).toEqual({ mode: 'versus', cpu: 'medium', mySide: 'A' });
    expect(cfg.view).toBe('behindA');
    const m = new Menu();
    expect(m.current).toBe('quick');
    expect(m.activate()).toBe('quick');
    m.focus('players');
    m.move(0, 1); // same team vs CPU
    m.move(1, 0);
    expect(m.current).toBe('cpu');
    m.move(0, 1); // hard
    m.setOption('view', 1); // split (on the House rules screen)
    expect(m.config()).toMatchObject({ players: { mode: 'coop', cpu: 'hard' }, view: 'split' });
  });

  it('CPU level is dimmed in head-to-head; the rules summary drops View against the CPU', () => {
    const m = new Menu();
    const row = (id: string) => m.rows().find((r) => r.id === id)!;
    m.focus('cpu');
    expect(row('cpu').dim).toBe(true);
    expect(m.rulesLine()).toContain('Behind Team A');
    m.focus('players');
    m.move(0, 1);
    expect(row('cpu').dim).toBe(false);
    expect(m.rulesLine()).not.toContain('Behind Team A');
  });

  it('Mode and CPU level open drop-down lists of every choice', () => {
    const m = new Menu();
    m.focus('cpu');
    expect(m.activate()).toBeNull();
    expect(m.dropdown).toEqual({ id: 'cpu', hi: 2 });
    expect(m.optionLabels('cpu')).toEqual(['Noob', 'Easy', 'Medium', 'Hard', 'Master']);
    m.move(1, 0);
    m.move(1, 0);
    m.activate();
    expect(m.dropdown).toBeNull();
    expect(m.config().players.cpu).toBe('master');
    // Up from the top wraps to the bottom; left/right close the list without changing anything.
    m.focus('players');
    m.activate();
    m.move(-1, 0);
    expect(m.dropdown!.hi).toBe(6);
    m.move(0, 1);
    expect(m.dropdown).toBeNull();
    expect(m.config().players.mode).toBe('versus');
    // Clicking a list's row toggles it; each entry has a box on screen.
    const i = m.rows().findIndex((r) => r.id === 'players');
    m.click(i, 300);
    expect(m.dropdownRects()).toHaveLength(7);
    const b = m.dropdownRects()[3];
    expect(m.dropdownAt(b.x + 5, b.y + 5)).toBe(3);
    m.chooseDropdown(3);
    expect(m.config()).toMatchObject({ teamSize: 1, players: { mode: 'coop' } });
  });

  it('mobile mode offers only one-player modes; 2v2 with a CPU partner is you plus three CPUs', () => {
    const m = new Menu();
    m.mobile = true;
    // Head-to-head (two people on one device) switches to 1v1 against the CPU.
    expect(m.config()).toMatchObject({ teamSize: 1, players: { mode: 'coop' } });
    m.focus('players');
    m.activate();
    expect(m.dropdownRects()).toHaveLength(2);
    m.move(1, 0);
    m.activate();
    const cfg = m.config();
    expect(cfg.teamSize).toBe(2);
    expect(cfg.players).toMatchObject({ mode: 'custom', partner: true, mySide: 'A', control: { 'A-left': 'p1', 'A-right': 'cpu', 'B-left': 'cpu', 'B-right': 'cpu' } });
    // Left/right on the Mode row skip the modes that need a second player.
    m.move(0, 1);
    expect(m.optionValue('players')).toBe('1v1 vs CPU');
    m.move(0, -1);
    expect(m.optionValue('players')).toBe('2v2 with a CPU partner');
    m.focus('mobile');
    expect(m.rows().find((r) => r.id === 'mobile')!.value).toBe('On');
    m.mobile = false;
    m.focus('players');
    m.activate();
    expect(m.dropdownRects()).toHaveLength(7);
  });

  it('house rules are set by index (the House rules screen); Speed stays on the home screen', () => {
    const m = new Menu();
    m.setOption('formation', 1); // shrub
    m.setOption('match', 1); // best of 3
    m.focus('speed');
    m.move(0, -1); // one notch slower than the default (Normal)
    m.setOption('ski', 1); // on
    m.focus('rules');
    expect(m.activate()).toBe('rules');
    const cfg = m.config();
    expect(cfg).toMatchObject({ formation: 'shrub', matchFormat: 'bestOf3', penaltyCupSelection: 'choose', skiCollision: true });
    expect(m.rows().map((r) => r.label)).not.toContain('Penalty cup');
    expect(m.rows().find((r) => r.id === 'speed')?.value).toBe('Normal −');
  });

  it('game speed: Normal (the base physics) is the default; right is faster, left is slower', () => {
    const m = new Menu();
    const fast = m.config().physics.timeScale;
    m.focus('speed');
    expect(m.rows().find((r) => r.id === 'speed')?.value).toBe('Normal');
    expect(fast).toBe(makeConfig().physics.timeScale);
    expect(m.config().hitting.windowScale).toBe(1);
    m.focus('speed');
    m.move(0, 1);
    expect(m.rows().find((r) => r.id === 'speed')?.value).toBe('Normal +');
    m.move(0, 1);
    expect(m.rows().find((r) => r.id === 'speed')?.value).toBe('Fast');
    expect(m.config().physics.timeScale).toBeGreaterThan(fast);
    for (let i = 0; i < 5; i++) m.move(0, -1);
    expect(m.rows().find((r) => r.id === 'speed')?.value).toBe('Slow');
    expect(m.config().physics.timeScale).toBeLessThan(fast);
  });

  it('the home screen is the Collection card and four drop-down groups, one open at a time (Play first)', () => {
    const m = new Menu();
    expect(m.open).toBe('gPlay');
    expect(m.rows().map((r) => r.id)).toEqual(['careerToggle', 'collection', 'gMatch', 'gPlay', 'quick', 'daily', 'draft', 'online', 'gMore']);
    // Up/down walk the rows and wrap.
    m.focus('collection');
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      seen.push(m.current);
      m.move(1, 0);
    }
    expect(seen).toEqual(['collection', 'gMatch', 'gPlay', 'quick', 'daily', 'draft', 'online', 'gMore', 'careerToggle']);
    // A heading opens its group (closing the others); activating the open one closes it.
    m.focus('gMore');
    expect(m.activate()).toBeNull();
    expect(m.open).toBe('gMore');
    expect(m.rows().map((r) => r.id)).toEqual(['careerToggle', 'collection', 'gMatch', 'gPlay', 'gMore', 'characters', 'account', 'leaderboard', 'help', 'settings', 'mobile']);
    expect(m.current).toBe('gMore');
    m.activate();
    expect(m.open).toBeNull();
    // Right opens a heading's group, left closes it.
    m.focus('gMatch');
    m.move(0, 1);
    expect(m.open).toBe('gMatch');
    // House rules live in Match now.
    expect(m.rows().map((r) => r.id)).toContain('speed');
    expect(m.rows().map((r) => r.id)).toContain('rules');
    m.move(0, -1);
    expect(m.open).toBeNull();
    // Rows still run their actions; focusing a hidden row opens its group.
    const acts = ['characters', 'account', 'leaderboard', 'help', 'settings'].map((id) => (m.focus(id as never), m.activate()));
    expect(acts).toEqual(['characters', 'account', 'leaderboard', 'help', 'settings']);
    expect(m.open).toBe('gMore');
    // Closed groups show a summary.
    expect(m.rows().find((r) => r.id === 'gMatch')!.value).toBe('2v2 head-to-head · Normal speed');
    // The open group is saved with the settings.
    const saved = m.snapshot();
    const n = new Menu();
    n.restore(saved);
    expect(n.open).toBe('gMore');
  });

  it('career mode swaps the groups for Career, Match (table and speed) and More', () => {
    const m = new Menu();
    m.careerInfo = () => ({ next: 'Freshman Fred', boss: false, chapter: 'Ch 1 · Pledge Night', rung: 0, total: 12, level: 1, points: 0, drills: '1 of 4 open · 0 medals' });
    m.career = true;
    expect(m.open).toBe('gCareer');
    expect(m.rows().map((r) => r.id)).toEqual(['careerToggle', 'collection', 'gCareer', 'cNext', 'cLadder', 'cDrills', 'cPlayer', 'gMatch', 'gMore']);
    expect(m.rows().find((r) => r.id === 'cLadder')!.value).toBe('Ch 1 · Pledge Night · 0/12');
    m.focus('cDrills');
    expect(m.activate()).toBe('careerDrills');
    m.focus('cNext');
    expect(m.current).toBe('cNext');
    expect(m.activate()).toBe('careerNext');
    m.focus('collection');
    expect(m.activate()).toBe('careerPlayer');
    m.focus('gMatch');
    m.activate();
    expect(m.rows().filter((r) => !r.header).map((r) => r.id)).toEqual(['careerToggle', 'collection', 'table']);
    expect(m.snapshot().career).toBe('on');
    m.career = false;
    expect(m.rows().map((r) => r.id)).toContain('gPlay');
  });

  it('settings: Zetement (three basement spots) or the Moon (its own spots, lunar gravity); old saves carry over', () => {
    const m = new Menu();
    expect(m.optionValue('setting')).toBe('Zetement');
    expect(m.settingSpots()).toEqual(['Middle of the room', 'By the doors', 'By the bar']);
    m.setSettingSpot(2);
    expect(m.config()).toMatchObject({ venue: 'chain', moon: false });
    m.setOption('setting', 1);
    expect(m.settingSpots()).toEqual(['Landing site', 'In a crater']);
    expect(m.settingSpot()).toBe(0);
    expect(m.config()).toMatchObject({ moon: true, venue: 'saints', moonSpot: 'landing' });
    expect(m.config().physics.gravity).toBeCloseTo(1.62);
    m.setSettingSpot(1);
    expect(m.config()).toMatchObject({ moon: true, moonSpot: 'crater' });
    // Back to Zetement: the first basement spot again (the moon's spot isn't a basement one).
    m.setOption('setting', 0);
    expect(m.config().moon).toBe(false);
    expect(m.config().physics.gravity).toBeCloseTo(9.81);
    // A save from before settings, when the moon was a spot.
    const n = new Menu();
    n.restore({ spot: 'On the moon' });
    expect(n.config().moon).toBe(true);
  });

  it('the Table & cups row opens the table screen, which sets the design and the spot', () => {
    const m = new Menu();
    expect(m.config()).toMatchObject({ design: 'plain', venue: 'saints' });
    m.focus('table');
    expect(m.activate()).toBe('pickTable');
    m.move(0, 1); // no cycling here: right hops to the other column
    expect(m.config().design).toBe('plain');
    m.setDesign('saints');
    expect(m.config().design).toBe('saints');
    m.setOption('spot', 1);
    expect(m.config().venue).toBe('spirits');
    m.setOption('spot', 2);
    expect(m.config().venue).toBe('chain');
    expect(m.rows().find((r) => r.id === 'table')!.value).toBe('Saints table');
  });

  it('builds an independent config each time', () => {
    const m = new Menu();
    const a = m.config();
    a.hitting.timingWindow = 99;
    expect(m.config().hitting.timingWindow).not.toBe(99);
  });
});

describe('local storage and backups', () => {
  function playedRecord() {
    const s = new Script(AL);
    s.goodServe();
    s.rallyHit(s.eng.expectedHitter()!);
    s.out();
    const rec = newMatchRecord(s.cfg, new Date('2026-10-30T12:00:00Z'), 'm-1');
    rec.games.push({ winner: null, log: s.eng.log });
    return { rec, s };
  }

  it('saves, lists, replaces and removes records by id', () => {
    const store = new AppStore(memoryStore());
    const { rec } = playedRecord();
    store.matches.save(rec);
    store.matches.save({ ...rec, winner: 'A' });
    expect(store.matches.list()).toHaveLength(1);
    expect(store.matches.list()[0].winner).toBe('A');
    expect(store.matches.list()[0].rules).toMatchObject({ formation: 'tree', serveTableMissLimit: 2 });
    expect(Object.keys(store.matches.list()[0].roster)).toEqual(['A-left', 'A-right', 'B-left', 'B-right']);
    store.matches.remove('m-1');
    expect(store.matches.list()).toEqual([]);
  });

  it('a stored log replays to the same final state', () => {
    const store = new AppStore(memoryStore());
    const { rec, s } = playedRecord();
    store.matches.save(rec);
    const log = store.matches.list()[0].games[0].log;
    expect(RulesEngine.replay(makeConfig(), log).state).toEqual(s.eng.state);
  });

  it('backup → restore round-trips matches, characters and profiles, merging without duplicates', () => {
    const a = new AppStore(memoryStore());
    const { rec } = playedRecord();
    a.matches.save(rec);
    const ari = newCharacter('Ari');
    ari.master = true;
    a.characters.save(ari);
    a.profiles.save(newProfile('Ari R.'));
    const json = a.exportJson();
    const b = new AppStore(memoryStore());
    b.matches.save({ ...rec, id: 'm-2' });
    expect(b.importJson(json)).toEqual({ matches: 1, characters: 1, profiles: 1, skipped: [] });
    expect(b.importJson(json)).toMatchObject({ matches: 0, characters: 0, profiles: 0 });
    expect(b.matches.list().map((m) => m.id).sort()).toEqual(['m-1', 'm-2']);
    expect(b.matches.get('m-1')).toEqual(rec);
    expect(b.characters.get(ari.id)).toEqual(ari);
  });

  it('restores an older matches-only (v1) backup', () => {
    const { rec } = playedRecord();
    const v1 = JSON.stringify({ app: 'dartmouth-pong', schemaVersion: 1, exportedAt: '', matches: [rec] });
    const store = new AppStore(memoryStore());
    expect(store.importJson(v1).matches).toBe(1);
  });

  it('skips invalid characters with a reason, keeping the rest', () => {
    const good = newCharacter('Good');
    const bad = { ...newCharacter('Bad'), hitStyles: [] as string[] };
    const json = JSON.stringify({ app: 'dartmouth-pong', schemaVersion: 2, matches: [], characters: [good, bad] });
    const store = new AppStore(memoryStore());
    const res = store.importJson(json);
    expect(res.characters).toBe(1);
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0]).toMatch(/hit styles/);
  });

  it('rejects files that are not backups', () => {
    const store = new AppStore(memoryStore());
    expect(() => store.importJson('{"foo":1}')).toThrow(/not a Pong Zimulator backup/);
    expect(() => store.importJson('not json')).toThrow(/not valid JSON/);
    expect(() => store.importJson(JSON.stringify({ app: 'dartmouth-pong', schemaVersion: 99, matches: [] }))).toThrow(/newer/);
    expect(() => store.importJson(JSON.stringify({ app: 'dartmouth-pong', schemaVersion: 1, matches: [{ nope: 1 }] }))).toThrow(/malformed/);
  });

  it('survives corrupted storage', () => {
    const kv = memoryStore();
    kv.setItem('dartmouth-pong/matches/v1', '{broken');
    kv.setItem('dartmouth-pong/characters/v1', '{"not":"a list"}');
    const store = new AppStore(kv);
    expect(store.matches.list()).toEqual([]);
    expect(store.characters.list()).toEqual([]);
  });
});

describe('clicking a setting', () => {
  it('a click on Mode opens its list; the Speed bar picks the notch under the pointer', () => {
    const m = new Menu();
    m.focus('players');
    const f = m.rows().findIndex((r) => r.id === 'players');
    expect(m.click(f, 400)).toBeNull();
    expect(m.dropdown?.id).toBe('players');
    m.click(f, 400);
    expect(m.dropdown).toBeNull();
    // The Speed bar: a click picks the notch under the pointer, from Relaxed at the left end to Masters at the right.
    m.focus('speed');
    const i = m.rows().findIndex((r) => r.id === 'speed');
    const bar = speedTrack(rowRect('speed'));
    expect(m.click(i, bar.x0)).toBeNull();
    expect(m.rows()[i].value).toBe('Relaxed');
    m.click(i, bar.x1 + 5);
    expect(m.rows()[i].value).toBe('Masters');
    m.click(i, (bar.x0 + bar.x1) / 2);
    expect(m.rows()[i].value).toBe('Normal');
    // The Table & cups row opens its screen wherever it's clicked.
    m.focus('table');
    const t = m.rows().findIndex((r) => r.id === 'table');
    expect(m.click(t, 490)).toBe('pickTable');
    expect(m.click(t, 100)).toBe('pickTable');
  });
});
