// Road to Masters screens: the ladder of opponents, and "My player" (level,
// stat points to spend, the look, the record, and what unlocks when).

import { characterSprite } from '../core/sprite';
import { STAT_INFO, STAT_KEYS, STAT_MAX } from '../core/stats';
import type { Account } from '../data/shared';
import { DIFFICULTY_LABELS } from '../game/ai';
import { CAREER_UNLOCKS, careerCharacter, careerLevel, careerStats, LADDER, nextUnlock, opponentCharacter, pointsLeft, spendPoint, type CareerSave } from '../progress/career';
import { STAT_COLORS, statBars } from './characters';
import { h, spriteImage, type Overlay } from './dom';

export class CareerScreens {
  constructor(
    private overlay: Overlay,
    private account: Account,
    private actions: { next: () => void; editLook: () => void; back: () => void; restart: () => void },
  ) {}

  private save(): CareerSave | null {
    return this.account.career;
  }

  /** The ladder: every opponent in order, beaten ones ticked, the next one highlighted. */
  showLadder(): void {
    const s = this.save();
    if (!s) return this.actions.back();
    const me = careerCharacter(s);
    const cards = LADDER.map((o, i) => {
      const beaten = i < s.beaten;
      const next = i === s.beaten;
      const opp = opponentCharacter(i, me!);
      return h(
        'div',
        { class: `box ladder-rung${beaten ? ' beaten' : ''}${next ? ' next' : ''}${!beaten && !next ? ' ahead' : ''}` },
        h('div', { class: 'rung-num' }, String(i + 1)),
        spriteImage(characterSprite(opp.sprite), 2),
        h('div', { class: 'col', style: 'gap:2px;min-width:0;flex:1' }, h('b', {}, o.name), h('span', { class: 'dim', style: 'font-size:12px' }, `${o.blurb} · CPU ${DIFFICULTY_LABELS[o.cpu]}`), statBars(o.stats)),
        h('span', { class: 'rung-tag' }, beaten ? 'BEATEN' : next ? 'NEXT' : 'AHEAD'),
      );
    });
    const done = s.beaten >= LADDER.length;
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:760px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'The ladder'), h('div', { class: 'row' }, done ? null : h('button', { class: 'primary', onclick: () => this.actions.next() }, `Play ${LADDER[s.beaten].name}`), h('button', { onclick: () => this.actions.back() }, 'Back'))),
        h('p', { class: 'dim' }, done ? 'You beat everyone on the road. More is on the way.' : `Beat each opponent to move up. ${s.beaten} of ${LADDER.length} beaten.`),
        h('div', { class: 'col', style: 'gap:8px' }, ...cards),
      ),
    );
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
