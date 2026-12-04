// Road to Masters screens: the ladder of opponents, and "My player" (level,
// stat points to spend, the look, the record, and what unlocks when).

import { characterSprite } from '../core/sprite';
import { STAT_INFO, STAT_KEYS, STAT_MAX } from '../core/stats';
import type { Account } from '../data/shared';
import { DIFFICULTY_LABELS } from '../game/ai';
import { CAREER_UNLOCKS, careerCharacter, careerLevel, careerLineup, careerStats, nextRung, nextUnlock, pointsLeft, rungBeaten, spendPoint, withMate, type CareerSave, type Rung } from '../progress/career';
import { SPEED_STEPS } from './menu';
import { STAT_COLORS, statBars } from './characters';
import { h, spriteImage, type Overlay } from './dom';

export class CareerScreens {
  constructor(
    private overlay: Overlay,
    private account: Account,
    private actions: { next: () => void; editLook: () => void; back: () => void; restart: () => void },
    /** The road: the game's characters, weakest first, Masters on top. */
    private road: () => Rung[],
  ) {}

  private save(): CareerSave | null {
    return this.account.career;
  }

  /** The ladder: every opponent in order (top of the road first), beaten ones ticked, the next one highlighted. */
  showLadder(): void {
    const s = this.save();
    if (!s) return this.actions.back();
    const road = this.road();
    const next = nextRung(s, road);
    const done = road.length > 0 && road.every((r) => rungBeaten(s, r));
    const cards = road
      .map((r, i) => {
        const beaten = rungBeaten(s, r);
        const isNext = i === next && !done;
        const pace = SPEED_STEPS[r.speedStep]?.label ?? '';
        return h(
          'div',
          { class: `box ladder-rung${beaten ? ' beaten' : ''}${isNext ? ' next' : ''}${!beaten && !isNext ? ' ahead' : ''}${r.char.master ? ' master' : ''}` },
          h('div', { class: 'rung-num' }, String(i + 1)),
          spriteImage(characterSprite(r.char.sprite, r.char.cosmetics?.spriteItem ?? null), 2),
          h(
            'div',
            { class: 'col', style: 'gap:2px;min-width:0;flex:1' },
            h('b', {}, `${r.char.master ? '★ ' : ''}${r.char.name}`),
            h('span', { class: 'dim', style: 'font-size:12px' }, `CPU ${DIFFICULTY_LABELS[r.cpu]} · ball speed ${pace}`),
            statBars(r.char.stats),
          ),
          h('span', { class: 'rung-tag' }, beaten ? (r.standIn ? 'BEATEN' : 'UNLOCKED') : isNext ? 'NEXT' : 'AHEAD'),
        );
      })
      .reverse();
    const nextName = next >= 0 ? road[next].char.name : '';
    const lineup = next >= 0 ? careerLineup(s, road, next) : { mate: null, oppMate: null };
    const vs = lineup.mate && lineup.oppMate ? `2v2: you and ${lineup.mate.name} against ${nextName} and ${lineup.oppMate.name}. Pick your teammate (or play solo) in My player.` : '';
    const beatenCount = road.filter((r) => rungBeaten(s, r)).length;
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:760px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'The ladder'), h('div', { class: 'row' }, next >= 0 ? h('button', { class: 'primary', onclick: () => this.actions.next() }, `Play ${nextName}`) : null, h('button', { onclick: () => this.actions.back() }, 'Back'))),
        h(
          'p',
          { class: 'dim' },
          !road.length
            ? 'No opponents yet.'
            : done
              ? 'You beat everyone on the road, Masters and all. Play the top again any time.'
              : `Every character in the game, weakest at the bottom, the Masters at the top. Beat one to unlock them as a teammate; the CPU gets sharper and the ball faster as you climb. ${beatenCount} of ${road.length} beaten.`,
        ),
        vs ? h('p', {}, vs) : null,
        road.some((r) => r.standIn) ? h('p', { class: 'dim', style: 'font-size:12px' }, 'The character collection hasn’t loaded, so these are stand-in opponents for now.') : null,
        h('div', { class: 'col', style: 'gap:8px' }, ...cards),
      ),
    );
    // Scroll the next opponent into view (the road is listed top first).
    (this.overlay.root.querySelector('.ladder-rung.next') as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  }

  /** My player: the career character, its level and points, its stats (spend points here), its record and the unlock road. */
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
    const mates = this.road().filter((r) => !r.standIn && rungBeaten(s, r));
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
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:900px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'My player'), h('button', { class: 'primary', onclick: () => this.actions.back() }, 'Done')),
        h(
          'div',
          { class: 'career-top' },
          h('div', { class: 'box career-card' }, spriteImage(characterSprite(c.sprite), 6), h('b', { style: 'font-size:18px' }, c.name), h('button', { onclick: () => this.actions.editLook() }, 'Edit look')),
          h(
            'div',
            { class: 'box col', style: 'gap:10px;flex:1;min-width:260px' },
            h('div', { class: 'row spread' }, h('b', { style: 'font-size:22px' }, `LEVEL ${lv.level}`), h('span', { class: 'dim' }, `${lv.into} / ${lv.span} XP`)),
            h('div', { class: 'xpbar' }, h('i', { style: `width:${Math.round((lv.into / lv.span) * 100)}%` })),
            h('div', { class: 'row spread' }, h('span', {}, pts ? `${pts} stat point${pts === 1 ? '' : 's'} to spend` : 'No points to spend'), h('span', { class: 'dim' }, `Record ${s.won}–${s.played - s.won}`)),
            ...statRows,
            h('p', { class: 'dim', style: 'font-size:12px;margin:0' }, `Every level gives 2 points. Stats go up to ${STAT_MAX}.${nu ? ` Next unlock: ${nu.name} at level ${nu.level}.` : ''}`),
          ),
        ),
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
