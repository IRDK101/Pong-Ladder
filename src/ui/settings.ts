// Settings (saved in this browser): sound volume, how fast the aim marker
// moves, full screen, motion, the timing ring's color-blind cue and vibration.
// Small things each player sets once for themselves.

import { MUSIC_LEVELS, setMusicLevel, setVolume, sfx, VOLUMES } from '../audio';
import { canVibrate } from '../access';
import { h, type Overlay } from './dom';

export type AimPace = 'slow' | 'normal' | 'fast';
export const AIM_PACE: Record<AimPace, number> = { slow: 0.75, normal: 1, fast: 1.3 };

export interface Prefs {
  /** Index into VOLUMES (0 = off). */
  volume: number;
  /** Menu music: index into MUSIC_LEVELS (0 = off). */
  music: number;
  aim: AimPace;
  /** Mobile mode: touch controls and one-player modes. Auto turns it on for phones and tablets. */
  mobile: 'auto' | 'on' | 'off';
  /** Mobile controls mirrored: the aim pad on the right, HIT on the left. */
  leftHanded: boolean;
  /** Less motion: Auto follows the system setting. */
  motion: 'auto' | 'full' | 'reduced';
  /** The timing ring's color-blind cue (shape as well as color). */
  colorAssist: boolean;
  /** Buzz on hits and sinks (phones that can). */
  vibrate: boolean;
}

export const PREFS_KEY = 'dartmouth-pong/prefs/v1';
export const DEFAULT_PREFS: Prefs = { volume: 2, music: 1, aim: 'normal', mobile: 'auto', leftHanded: false, motion: 'auto', colorAssist: false, vibrate: true };

export function cleanPrefs(v: unknown): Prefs {
  const o = (v ?? {}) as Partial<Prefs>;
  return {
    volume: typeof o.volume === 'number' && VOLUMES[o.volume] !== undefined ? o.volume : DEFAULT_PREFS.volume,
    music: typeof o.music === 'number' && MUSIC_LEVELS[o.music] !== undefined ? o.music : DEFAULT_PREFS.music,
    aim: o.aim === 'slow' || o.aim === 'fast' ? o.aim : 'normal',
    mobile: o.mobile === 'on' || o.mobile === 'off' ? o.mobile : 'auto',
    leftHanded: o.leftHanded === true,
    motion: o.motion === 'full' || o.motion === 'reduced' ? o.motion : 'auto',
    colorAssist: o.colorAssist === true,
    vibrate: o.vibrate !== false,
  };
}

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

/** Go full screen, or come back (does nothing where the browser doesn't allow it). */
export function toggleFullscreen(): void {
  try {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  } catch {
    /* not allowed here (an embedded page, for example) */
  }
}

export class SettingsScreen {
  constructor(
    private overlay: Overlay,
    private prefs: Prefs,
    /** Save the prefs and put them into effect. */
    private apply: () => void,
    private back: () => void,
    /** Opens Back up / restore (null while it can't be used, such as mid-match). */
    private backup: () => (() => void) | null = () => null,
  ) {}

  show(keep = false): void {
    const p = this.prefs;
    const choice = <T,>(label: string, hint: string, options: [T, string][], current: T, set: (v: T) => void) =>
      h(
        'div',
        { class: 'box setting' },
        h('div', {}, h('b', {}, label), h('p', { class: 'dim', style: 'font-size:12px' }, hint)),
        h(
          'div',
          { class: 'chips', role: 'group', 'aria-label': label },
          ...options.map(([v, name]) =>
            h(
              'button',
              {
                class: v === current ? 'on' : '',
                onclick: () => {
                  set(v);
                  this.apply();
                  this.show(true);
                },
              },
              name,
            ),
          ),
        ),
      );
    const full = h(
      'div',
      { class: 'box setting' },
      h('div', {}, h('b', {}, 'Full screen'), h('p', { class: 'dim', style: 'font-size:12px' }, 'F switches it at any time')),
      h('div', { class: 'chips' }, h('button', { class: isFullscreen() ? 'on' : '', onclick: () => (toggleFullscreen(), setTimeout(() => this.overlay.isOpen() && this.show(true), 250)) }, isFullscreen() ? 'On' : 'Off')),
    );
    this.overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:640px' },
        h('div', { class: 'row spread' }, h('h1', {}, 'Settings'), h('button', { class: 'primary', onclick: () => this.back() }, 'Done')),
        choice('Sound', 'M mutes at any time', [[0, 'Off'], [1, 'Low'], [2, 'Medium'], [3, 'High']] as [number, string][], p.volume, (v) => {
          p.volume = v;
          setVolume(VOLUMES[v]);
          sfx.hit(1);
        }),
        choice('Music', 'Plays on the menus (a placeholder tune for now)', [[0, 'Off'], [1, 'Low'], [2, 'Medium'], [3, 'High']] as [number, string][], p.music, (v) => {
          p.music = v;
          setMusicLevel(MUSIC_LEVELS[v]);
        }),
        choice('Aim speed', 'How fast the marker moves (Shift still slows it)', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] as [AimPace, string][], p.aim, (v) => (p.aim = v)),
        full,
        choice('Mobile mode', 'Touch controls, and only modes one person can play. Auto: on for phones and tablets', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']] as [Prefs['mobile'], string][], p.mobile, (v) => (p.mobile = v)),
        choice('Touch controls', 'Which thumb aims (the other one hits)', [[false, 'Aim left'], [true, 'Aim right']] as [boolean, string][], p.leftHanded, (v) => (p.leftHanded = v)),
        choice('Motion', 'Reduced: no bobbing, hopping or shaking extras. Auto follows your device', [['auto', 'Auto'], ['full', 'Full'], ['reduced', 'Reduced']] as [Prefs['motion'], string][], p.motion, (v) => (p.motion = v)),
        choice('Timing ring', 'Color-blind cue: early, perfect and late also differ by shape (blue, white, orange)', [[false, 'Colors'], [true, 'Shapes too']] as [boolean, string][], p.colorAssist, (v) => (p.colorAssist = v)),
        ...(canVibrate() ? [choice('Vibration', 'A buzz on your hits and sinks', [[true, 'On'], [false, 'Off']] as [boolean, string][], p.vibrate, (v) => {
          p.vibrate = v;
          if (v) navigator.vibrate?.(30);
        })] : []),
        ...(() => {
          const open = this.backup();
          return open
            ? [
                h(
                  'div',
                  { class: 'box setting' },
                  h('div', {}, h('b', {}, 'Back up / restore'), h('p', { class: 'dim', style: 'font-size:12px' }, 'Save your characters and progress to a file, or load one')),
                  h('div', { class: 'chips' }, h('button', { onclick: () => open() }, 'Open')),
                ),
              ]
            : [];
        })(),
      ),
      keep,
    );
  }
}
