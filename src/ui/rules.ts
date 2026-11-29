// House rules: the match settings that used to crowd the home screen (cup
// formation, single game or best of 3, view, ski collision), on one screen.
// Speed stays on the home screen.

import { h, type Overlay } from './dom';
import { gridKeys } from './picker';
import type { Menu, OptionId } from './menu';

const RULES: { id: OptionId; label: string; hint: string }[] = [
  { id: 'formation', label: 'Cups', hint: 'How many cups each team racks, and their shape' },
  { id: 'match', label: 'Match', hint: 'One game, or the first to win two' },
  { id: 'view', label: 'View', hint: 'Head-to-head: one shared view, or a half each' },
  { id: 'ski', label: 'Ski collision', hint: 'Whether the ball can strike the ski in the middle of the table' },
];

export class RulesScreen {
  constructor(
    private overlay: Overlay,
    private menu: Menu,
    private back: () => void,
  ) {}

  show(keep = false): void {
    const m = this.menu;
    const coop = m.config().players.mode === 'coop';
    const rows = RULES.map((r) => {
      const off = r.id === 'view' && coop;
      const chips = h(
        'div',
        { class: 'chips', role: 'group', 'aria-label': r.label },
        ...m.optionLabels(r.id).map((label, k) =>
          h(
            'button',
            {
              class: k === m.optionIndex(r.id) ? 'on' : '',
              disabled: off,
              onclick: () => {
                m.setOption(r.id, k);
                this.show(true);
                (this.overlay.root.querySelector(`[aria-label="${r.label}"] button.on`) as HTMLButtonElement | null)?.focus();
              },
            },
            label,
          ),
        ),
      );
      gridKeys(chips);
      return h('div', { class: 'box setting' }, h('div', {}, h('b', {}, r.label), h('p', { class: 'dim', style: 'font-size:12px' }, off ? 'Against the CPU you always play from behind your team' : r.hint)), chips);
    });
    this.overlay.show(
      h('div', { class: 'panel', style: 'max-width:640px' }, h('div', { class: 'row spread' }, h('h1', {}, 'House rules'), h('button', { class: 'primary', onclick: () => this.back() }, 'Done')), ...rows),
      keep,
    );
    if (!keep) (this.overlay.root.querySelector('.chips button.on') as HTMLButtonElement | null)?.focus();
  }
}
