// Road to Masters screens: the ladder in chapters (each ending in a boss
// battle), training drills, "My player" (level, stat points to spend, the
// look, career gear, the record, and what unlocks when), and the panels for a
// boss intro, a finished chapter and a drill's result.

import { characterSprite } from '../core/sprite';
import { STAT_INFO, STAT_KEYS, STAT_MAX } from '../core/stats';
import type { Account } from '../data/shared';
import { DIFFICULTY_LABELS } from '../game/ai';
import {
  bossRung,
  CAREER_UNLOCKS,
  careerChapters,
  careerCharacter,
  careerLevel,
  careerLineup,
  careerStats,
  chapterReward,
  GEAR_LIST,
  gearById,
  isBoss,
  nextRung,
  nextUnlock,
  pointsLeft,
  rungBeaten,
  spendPoint,
  toggleGear,
  withMate,
  type CareerSave,
  type Chapter,
  type ChapterReward,
  type Gear,
  type Rung,
} from '../progress/career';
import { DRILLS, MEDAL_LABELS, MEDAL_XP, MEDALS, medalFor, type Drill, type DrillId, type DrillResult } from '../progress/drills';
import { theme } from '../theme';
import { SPEED_STEPS } from './menu';
import { nameColorOf, STAT_COLORS, statBars } from './characters';
import { h, spriteImage, type Overlay } from './dom';

const GEAR_KIND_LABELS: Record<Gear['kind'], string> = { spriteItem: 'Look', nameColor: 'Name color', celebration: 'Sink celebration' };

/** How a piece of gear is earned, in words. */
function gearSource(g: Gear, chapters: readonly Chapter[]): string {
  if (g.from === 'masters') return 'Finish The Masters';
  if (typeof g.from === 'number') {
    const everyday = chapters.filter((c) => !c.masters);
    const ch = everyday[Math.min(g.from, everyday.length - 1)];
    return ch ? `Beat the ${ch.title} boss` : 'Beat a chapter boss';
  }
  const d = DRILLS.find((x) => `drill:${x.id}` === g.from);
  return d ? `Gold in ${d.name}` : '';
}

/** One line per reward: XP, stat points, gear. */
function rewardLines(r: { xp: number; points: number; gear: string[] }): string[] {
  return [`+${r.xp} XP`, ...(r.points ? [`+${r.points} stat points`] : []), ...r.gear.map((id) => gearById(id)?.name ?? id)];
}

export class CareerScreens {
  constructor(
    private overlay: Overlay,
    private account: Account,
    private actions: { next: () => void; editLook: () => void; back: () => void; restart: () => void; drill: (id: DrillId) => void; drills: () => void },
    /** The road: the game's characters, weakest first, Masters on top. */
    private road: () => Rung[],
  ) {}

  private save(): CareerSave | null {
    return this.account.career;
  }

  /** The ladder: the road in chapters (top of the road first), beaten ones ticked, the next one highlighted, bosses marked. */
  showLadder(): void {
    const s = this.save();
    if (!s) return this.actions.back();
    const road = this.road();
    const chapters = careerChapters(road);
    const next = nextRung(s, road);
    const done = road.length > 0 && road.every((r) => rungBeaten(s, r));
    const card = (r: Rung, i: number) => {
      const beaten = rungBeaten(s, r);
      const isNext = i === next && !done;
      const boss = isBoss(chapters, i);
      const shown = boss ? bossRung(r) : r;
      const pace = SPEED_STEPS[shown.speedStep]?.label ?? '';
      return h(
        'div',
        { class: `box ladder-rung${beaten ? ' beaten' : ''}${isNext ? ' next' : ''}${!beaten && !isNext ? ' ahead' : ''}${r.char.master ? ' master' : ''}${boss ? ' boss' : ''}` },
        h('div', { class: 'rung-num' }, String(i + 1)),
        spriteImage(characterSprite(r.char.sprite, r.char.cosmetics?.spriteItem ?? null), 2),
        h(
          'div',
          { class: 'col', style: 'gap:2px;min-width:0;flex:1' },
          h('b', {}, `${r.char.master ? '★ ' : ''}${r.char.name}`),
          h('span', { class: 'dim', style: 'font-size:12px' }, `${boss ? 'Boss · +1 every stat · ' : ''}CPU ${DIFFICULTY_LABELS[shown.cpu]} · ball speed ${pace}`),
          statBars(shown.char.stats),
        ),
        h('span', { class: 'rung-tag' }, beaten ? (boss ? 'BOSS BEATEN' : r.standIn ? 'BEATEN' : 'UNLOCKED') : boss ? (isNext ? 'BOSS NEXT' : 'BOSS') : isNext ? 'NEXT' : 'AHEAD'),
      );
    };
    const sections = [...chapters].reverse().map((ch) => {
      const rungs = road.slice(ch.from, ch.to + 1);
      const got = rungs.filter((r) => rungBeaten(s, r)).length;
      const finished = (s.chapters ?? 0) > ch.index;
      const open = next >= ch.from || finished;
      const reward = chapterReward(ch, chapters);
      return h(
        'div',
        { class: 'col', style: 'gap:8px' },
        h(
          'div',
          { class: `chapter-head${finished ? ' done' : open ? '' : ' locked'}` },
          h('div', { class: 'col', style: 'gap:2px' }, h('h2', {}, `Chapter ${ch.index + 1} · ${ch.title}`), h('span', { class: 'dim', style: 'font-size:14px' }, ch.blurb)),
          h('span', { class: 'prize' }, finished ? `Finished · ${got}/${rungs.length}` : `${got}/${rungs.length} · Boss prize: ${rewardLines(reward).join(' · ')}`),
        ),
        ...rungs.map((r, k) => card(r, ch.from + k)).reverse(),
      );
    });
    const nextName = next >= 0 ? road[next].char.name : '';
    const lineup = next >= 0 ? careerLineup(s, road, next) : { mate: null, oppMate: null };
    const vs = lineup.mate && lineup.oppMate ? `2v2: you and ${lineup.mate.name} against ${nextName} and ${lineup.oppMate.name}. Pick your teammate (or play solo) in My player.` : '';
    const beatenCount = road.filter((r) => rungBeaten(s, r)).length;
    const bossNext = next >= 0 && !done && isBoss(chapters, next);
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:760px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'The ladder'), h('div', { class: 'row' }, next >= 0 ? h('button', { class: 'primary', onclick: () => this.actions.next() }, `${bossNext ? 'Boss: ' : 'Play '}${nextName}`) : null, h('button', { onclick: () => this.actions.back() }, 'Back'))),
        h(
          'p',
          { class: 'dim' },
          !road.length
            ? 'No opponents yet.'
            : done
              ? 'You beat everyone on the road, Masters and all. Play the top again any time.'
              : `Every character in the game in ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}, weakest first and the Masters last. Each chapter ends in a boss battle against its strongest player (a sharper CPU, a faster ball, +1 to every stat); beat the boss for big rewards. Every character you beat joins you as a teammate. ${beatenCount} of ${road.length} beaten.`,
        ),
        vs ? h('p', {}, vs) : null,
        road.some((r) => r.standIn) ? h('p', { class: 'dim', style: 'font-size:12px' }, 'The character collection hasn’t loaded, so these are stand-in opponents for now.') : null,
        h('div', { class: 'col', style: 'gap:8px' }, ...sections),
      ),
    );
    // Scroll the next opponent into view (the road is listed top first).
    (this.overlay.root.querySelector('.ladder-rung.next') as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  }

  /** Before a boss battle: who, how much harder, and what beating them gives. */
  showBossIntro(r: Rung, ch: Chapter, fight: () => void): void {
    const road = this.road();
    const b = bossRung(r);
    const reward = chapterReward(ch, careerChapters(road));
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:620px' },
        h('h1', {}, `Boss battle: ${r.char.name}`),
        h('p', { class: 'dim' }, `Chapter ${ch.index + 1} · ${ch.title}`),
        h(
          'div',
          { class: 'box row', style: 'gap:16px;align-items:center;flex-wrap:wrap' },
          spriteImage(characterSprite(r.char.sprite, r.char.cosmetics?.spriteItem ?? null), 4),
          h(
            'div',
            { class: 'col', style: 'gap:6px;flex:1;min-width:220px' },
            h('b', {}, `${r.char.master ? '★ ' : ''}${r.char.name} · boss form`),
            h('span', {}, `+1 to every stat · CPU ${DIFFICULTY_LABELS[b.cpu]} · ball speed ${SPEED_STEPS[b.speedStep]?.label ?? ''}`),
            statBars(b.char.stats),
          ),
        ),
        h('h2', {}, 'Beat them for'),
        h('ul', { class: 'reward-list' }, ...rewardLines(reward).map((t) => h('li', {}, t)), h('li', {}, `${r.char.name} as a teammate`)),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: fight }, 'Fight'), h('button', { onclick: () => this.actions.drills() }, 'Train first'), h('button', { onclick: () => this.actions.back() }, 'Back')),
      ),
    );
    (this.overlay.root.querySelector('button.primary') as HTMLButtonElement | null)?.focus();
  }

  /** A finished chapter (or several): what they gave, and the chapter that's next. */
  showChapterDone(done: { chapter: Chapter; reward: ChapterReward }[], next: () => void): void {
    const road = this.road();
    const chapters = careerChapters(road);
    const last = done[done.length - 1].chapter;
    const up = chapters[last.index + 1];
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:620px' },
        h('h1', {}, last.masters ? 'You beat the Masters!' : `Chapter ${last.index + 1} complete!`),
        ...done.map(({ chapter, reward }) => h('div', {}, h('h2', {}, chapter.title), h('ul', { class: 'reward-list' }, ...rewardLines(reward).map((t) => h('li', {}, t))))),
        h('p', { class: 'dim' }, reward0Gear(done) ? 'Put your new gear on in My player.' : ''),
        up ? h('p', {}, `Up next: Chapter ${up.index + 1} · ${up.title}. ${up.blurb}`) : h('p', {}, 'That’s the end of the road. Play the top again any time, and keep training.'),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: next }, 'Continue')),
      ),
    );
    (this.overlay.root.querySelector('button.primary') as HTMLButtonElement | null)?.focus();
  }

  /** Training: the drills, their best scores and medals, and what gold gives. */
  showDrills(): void {
    const s = this.save();
    if (!s) return this.actions.back();
    const lv = careerLevel(s.xp).level;
    const cards = DRILLS.map((d) => {
      const open = lv >= d.level;
      const best = s.drills?.[d.id];
      const got = best !== undefined ? medalFor(d, best) : null;
      const gotAt = got ? MEDALS.indexOf(got) : -1;
      const gold = GEAR_LIST.filter((g) => g.from === `drill:${d.id}`).map((g) => g.name);
      return h(
        'div',
        { class: `box drill-card${open ? '' : ' locked'}` },
        h('div', { class: 'row spread' }, h('b', { style: 'font-size:16px' }, d.name), h('span', { class: 'trains' }, d.trains.toUpperCase())),
        h('span', {}, d.how),
        h('div', { class: 'medals' }, ...MEDALS.map((m, i) => h('span', { class: `medal ${m}${i <= gotAt ? ' got' : ''}` }, `${MEDAL_LABELS[m]} ${d.medals[m]}`))),
        h('span', { class: 'dim', style: 'font-size:13px' }, `Best: ${best !== undefined ? `${best} / ${d.max}` : 'not played'} · Gold first time: +2 stat points${gold.length ? `, ${gold.join(', ')}` : ''}`),
        h('div', { class: 'row' }, open ? h('button', { class: 'primary', onclick: () => this.actions.drill(d.id) }, best !== undefined ? 'Train again' : 'Train') : h('span', { class: 'dim' }, `Opens at level ${d.level}`)),
      );
    });
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:900px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'Training'), h('button', { onclick: () => this.actions.back() }, 'Back')),
        h('p', { class: 'dim' }, `Short drills against a coach, one skill at a time. Every run gives XP; each medal the first time gives more (Bronze +${MEDAL_XP.bronze}, Silver +${MEDAL_XP.silver}, Gold +${MEDAL_XP.gold}). Drills are played with your career stats.`),
        h('div', { class: 'drill-list' }, ...cards),
      ),
    );
  }

  /** A drill run's result: the score, the medal, and what it gave. */
  showDrillResult(d: Drill, score: number, res: DrillResult, again: () => void): void {
    const lines = [`+${res.xp} XP`, ...(res.points ? [`+${res.points} stat points`] : []), ...res.gear.map((id) => gearById(id)?.name ?? id)];
    if (res.levelsGained) lines.push(`Level ${careerLevel(res.save.xp).level}!`);
    for (const u of res.unlocked) lines.push(`Unlocked ${u.name}`);
    const nextMedal = MEDALS.find((m) => score < d.medals[m]);
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:560px' },
        h('h1', {}, res.medal ? `${MEDAL_LABELS[res.medal]}!` : 'Drill over'),
        h('p', {}, `${d.name}: ${score} / ${d.max}${res.best ? ' · new best' : ''}${res.newMedal && res.medal ? ` · first ${MEDAL_LABELS[res.medal]}` : ''}`),
        h('div', { class: 'medals' }, ...MEDALS.map((m) => h('span', { class: `medal ${m}${score >= d.medals[m] ? ' got' : ''}` }, `${MEDAL_LABELS[m]} ${d.medals[m]}`))),
        h('ul', { class: 'reward-list' }, ...lines.map((t) => h('li', {}, t))),
        nextMedal ? h('p', { class: 'dim' }, `${d.medals[nextMedal] - score} more for ${MEDAL_LABELS[nextMedal]}.`) : null,
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: again }, 'Again'), h('button', { onclick: () => this.actions.drills() }, 'Training'), h('button', { onclick: () => this.actions.back() }, 'Done')),
      ),
    );
    (this.overlay.root.querySelector('button.primary') as HTMLButtonElement | null)?.focus();
  }

  /** My player: the career character, its level and points, its stats (spend points here), gear, record and the unlock road. */
  showPlayer(keep = false, confirmDelete = false): void {
    const s = this.save();
    if (!s) return this.actions.back();
    const c = careerCharacter(s)!;
    const lv = careerLevel(s.xp);
    const pts = pointsLeft(s);
    const stats = careerStats(s);
    const statRows = STAT_KEYS.map((k) =>
      h(
        'div',
        { class: 'career-stat' },
        h('span', { style: `color:${STAT_COLORS[k]}` }, STAT_INFO[k].label),
        h('div', { class: 'career-pips' }, ...Array.from({ length: STAT_MAX }, (_, i) => h('i', { class: i < stats[k] ? 'on' : '', style: i < stats[k] ? `background:${STAT_COLORS[k]}` : '' }))),
        h('b', {}, String(stats[k])),
        h(
          'button',
          {
            class: 'small',
            disabled: pts <= 0 || stats[k] >= STAT_MAX,
            title: STAT_INFO[k].effect,
            onclick: () => {
              this.account.setCareer(spendPoint(s, k));
              this.showPlayer(true);
            },
          },
          '+1',
        ),
      ),
    );
    const lvNow = lv.level;
    const unlocks = h(
      'div',
      { class: 'career-unlocks' },
      ...CAREER_UNLOCKS.map((u) => h('div', { class: `unlock${u.level <= lvNow ? ' got' : ''}` }, h('span', { class: 'lv' }, `LV ${u.level}`), h('span', {}, u.name), h('span', { class: 'dim' }, u.level <= lvNow ? '✓' : '🔒'))),
    );
    const nu = nextUnlock(s);
    const road = this.road();
    const chapters = careerChapters(road);
    const mates = road.filter((r) => !r.standIn && rungBeaten(s, r));
    // Pick one to play 2v2 career matches with them (pick them again, or Solo, for 1v1).
    const pick = (id: string | null) => {
      this.account.setCareer(withMate(s, id));
      this.showPlayer(true);
    };
    const teammates = mates.length
      ? h(
          'div',
          { class: 'col', style: 'gap:8px' },
          h('p', { class: 'dim', style: 'margin:0' }, s.mate ? 'Career matches are 2v2 with your teammate (a CPU), against the next opponent and a partner of theirs. Pick Solo for 1v1.' : 'Career matches are 1v1. Pick a teammate to play them 2v2: they join you as a CPU, and the opponent brings a partner.'),
          h(
            'div',
            { class: 'career-mates' },
            h('button', { class: `box mate${s.mate ? '' : ' picked'}`, 'aria-pressed': String(!s.mate), onclick: () => pick(null) }, h('b', {}, 'SOLO'), h('span', {}, '1v1')),
            ...mates.map((r) =>
              h(
                'button',
                { class: `box mate${s.mate === r.id ? ' picked' : ''}`, 'aria-pressed': String(s.mate === r.id), onclick: () => pick(s.mate === r.id ? null : r.id) },
                spriteImage(characterSprite(r.char.sprite, r.char.cosmetics?.spriteItem ?? null), 2),
                h('span', {}, `${r.char.master ? '★ ' : ''}${r.char.name}`),
              ),
            ),
          ),
        )
      : h('p', { class: 'dim' }, 'Beat characters on the ladder to unlock them, then pick one here to play 2v2 career matches together.');
    // Career gear: earned from chapter bosses and drill golds; one of each kind on at a time.
    const owned = new Set(s.gear ?? []);
    const wearing = (g: Gear) => s.wear?.[g.kind] === g.id;
    const gear = h(
      'div',
      { class: 'gear-grid' },
      ...GEAR_LIST.map((g) => {
        const has = owned.has(g.id);
        const b = h(
          'button',
          {
            class: wearing(g) ? 'on' : '',
            disabled: !has,
            'aria-pressed': String(wearing(g)),
            onclick: () => {
              this.account.setCareer(toggleGear(s, g.id));
              this.showPlayer(true);
            },
          },
          h('span', {}, `${has ? '' : '🔒 '}${g.name.replace(/ (name|sink celebration)$/, '')}`),
          h('span', { class: 'how' }, has ? `${GEAR_KIND_LABELS[g.kind]}${wearing(g) ? ' · on' : ''}` : gearSource(g, chapters)),
        );
        if (g.kind === 'nameColor' && has) (b.firstChild as HTMLElement).style.color = theme.nameColors[g.id] ?? '';
        return b;
      }),
    );
    const nameColor = nameColorOf(c);
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:900px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'My player'), h('button', { class: 'primary', onclick: () => this.actions.back() }, 'Done')),
        h(
          'div',
          { class: 'career-top' },
          h('div', { class: 'box career-card' }, spriteImage(characterSprite(c.sprite, c.cosmetics.spriteItem ?? null), 6), h('b', { style: `font-size:18px${nameColor ? `;color:${nameColor}` : ''}` }, c.name), h('button', { onclick: () => this.actions.editLook() }, 'Edit look')),
          h(
            'div',
            { class: 'box col', style: 'gap:10px;flex:1;min-width:260px' },
            h('div', { class: 'row spread' }, h('b', { style: 'font-size:22px' }, `LEVEL ${lv.level}`), h('span', { class: 'dim' }, `${lv.into} / ${lv.span} XP`)),
            h('div', { class: 'xpbar' }, h('i', { style: `width:${Math.round((lv.into / lv.span) * 100)}%` })),
            h('div', { class: 'row spread' }, h('span', {}, pts ? `${pts} stat point${pts === 1 ? '' : 's'} to spend` : 'No points to spend'), h('span', { class: 'dim' }, `Record ${s.won}–${s.played - s.won} · Chapters ${s.chapters ?? 0}/${chapters.length}`)),
            ...statRows,
            h('p', { class: 'dim', style: 'font-size:12px;margin:0' }, `Every level gives 2 points; bosses and drill golds give more. Stats go up to ${STAT_MAX}.${nu ? ` Next unlock: ${nu.name} at level ${nu.level}.` : ''}`),
          ),
        ),
        h('h2', {}, `Career gear · ${owned.size} of ${GEAR_LIST.length}`),
        h('p', { class: 'dim', style: 'margin:0' }, 'Only your career player can earn these. One look, one name color and one sink celebration at a time.'),
        gear,
        h('h2', {}, 'Teammates unlocked'),
        teammates,
        h('h2', {}, 'Unlocks on the road'),
        unlocks,
        h(
          'div',
          { class: 'row', style: 'justify-content:flex-end' },
          confirmDelete
            ? h('div', { class: 'row' }, h('span', {}, 'Start over? This deletes the career for good.'), h('button', { class: 'danger', onclick: () => this.actions.restart() }, 'Delete career'), h('button', { onclick: () => this.showPlayer(true) }, 'Keep it'))
            : h('button', { class: 'danger', onclick: () => this.showPlayer(true, true) }, 'Start over…'),
        ),
      ),
      keep,
    );
  }
}

function reward0Gear(done: { reward: ChapterReward }[]): boolean {
  return done.some((d) => d.reward.gear.length > 0);
}
