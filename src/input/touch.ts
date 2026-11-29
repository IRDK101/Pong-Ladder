// Touch controls for mobile mode: a drag pad for aiming and a big HIT button
// with two style buttons, each in its own dark column beside the game (the
// table is drawn between them, so nothing covers it), plus a small pause
// button. Left-handed players can swap the columns. The controls stand in for
// Player 1's keys (Team A: WASD, Space, Q / E).
//
// The pad works like a laptop trackpad: dragging moves the crosshair by how
// far the thumb travels, wherever on the pad it started. Once the timing rings
// are up the crosshair is locked, and the way the thumb is moving when HIT is
// tapped picks the spin, as a held direction key does.

import type { TeamInput } from '../game/game';

/** Aim units (the crosshair's range is -1..1 each way) per pixel of thumb travel, for a 160 px pad. */
const PAD_GAIN = 1.5 / 160;
/** Thumb speed (px/s) that counts as "moving that way" for spin. */
const SPIN_SPEED = 140;

/** True on devices whose main pointer is a finger. */
export function isTouchDevice(): boolean {
  try {
    if (typeof matchMedia !== 'function') return false;
    if (matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches) return true;
    return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
}

/** Where the controls go, in CSS pixels (from the HUD's mobile layout). */
export interface TouchLayout {
  /** Width of each side column. */
  side: number;
  /** Height reserved at the top of each column for the team panels. */
  top: number;
  width: number;
  height: number;
  /** Aim pad on the right, HIT on the left. */
  leftHanded: boolean;
}

type Rect = { x: number; y: number; w: number; h: number };

/** Where each control sits (CSS px): shared with the HUD, which fills the space around them. */
export function controlRects(l: TouchLayout): { pad: Rect; hit: Rect; style: [Rect, Rect]; pause: Rect } {
  const gap = 10;
  const inner = l.side - gap * 2;
  const aimX = l.leftHanded ? l.width - l.side + gap : gap;
  const hitX = l.leftHanded ? gap : l.width - l.side + gap;
  const room = l.height - l.top - gap * 2;
  // Aim column: the pad fills what's left under the team panel.
  const padS = Math.max(80, Math.min(inner, room));
  const pad = { x: aimX + (inner - padS) / 2, y: l.height - gap - padS, w: padS, h: padS };
  // HIT column: the style buttons side by side, HIT under them.
  const styleH = Math.max(38, Math.min(50, room * 0.24));
  const hitS = Math.max(70, Math.min(inner, room - styleH - gap));
  const hx = hitX + (inner - hitS) / 2;
  const hitY = l.height - gap - hitS;
  const sw = (hitS - gap) / 2;
  return {
    pad,
    hit: { x: hx, y: hitY, w: hitS, h: hitS },
    style: [
      { x: hx, y: hitY - gap - styleH, w: sw, h: styleH },
      { x: hx + sw + gap, y: hitY - gap - styleH, w: sw, h: styleH },
    ],
    // Pause: a small button in the game area's top corner on the aim side.
    pause: { x: l.leftHanded ? l.width - l.side - 8 - 44 : l.side + 8, y: 8, w: 44, h: 34 },
  };
}

const NOTCH = 'polygon(0 4px, 4px 4px, 4px 0, calc(100% - 4px) 0, calc(100% - 4px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 4px), 0 calc(100% - 4px))';
/** Pixel icons for the controls (16×16, same style as the home screen's group icons), as image URLs. */
const ICON_ROWS: Record<string, string[]> = {
  paddle: ['...........kkk..', '..........kWWgk.', '..kkkkk...kWWWk.', '.kRrrrrk...kkk..', 'kRrrgggrk.......', 'kRrgrrrrk.......', 'kRrgrrrrk.......', 'kRRrrrrrk.......', '.kRRrrrk........', '..kkkkkbk.......', '.......kbBk.....', '........kbBk....', '.........kbBk...', '..........kbBk..', '...........kbk..', '............k...'],
  aim: ['................', '.......kk.......', '.....kkttkk.....', '....kt.tt.tk....', '...kt..tt..tk...', '..kt...tt...tk..', '..kt...kk...tk..', '.kttttkWWkttttk.', '.kttttkWWkttttk.', '..kt...kk...tk..', '..kt...tt...tk..', '...kt..tt..tk...', '....kt.tt.tk....', '.....kkttkk.....', '.......kk.......', '................'],
};
const ICON_PAL: Record<string, string> = { k: '#1a1006', r: '#e0453a', R: '#a32a25', g: '#ff9a8c', W: '#fffdf6', b: '#d09a5c', B: '#9a6a36', t: '#4fd6c4' };
const iconUrls: Record<string, string> = {};
function iconUrl(name: string): string {
  if (iconUrls[name]) return iconUrls[name];
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const x = c.getContext('2d')!;
  ICON_ROWS[name].forEach((line, iy) => [...line].forEach((ch, ix) => ICON_PAL[ch] && ((x.fillStyle = ICON_PAL[ch]), x.fillRect(ix, iy, 1, 1))));
  return (iconUrls[name] = c.toDataURL());
}

const CSS = `
  #touch { position: fixed; inset: 0; pointer-events: none; z-index: 5; user-select: none; -webkit-user-select: none; touch-action: none; font-family: 'Silkscreen', 'Pixelify Sans', monospace; }
  #touch img.t-icon { image-rendering: pixelated; display: block; pointer-events: none; }
  #touch[hidden] { display: none; }
  #touch .t-pad, #touch .t-btn { pointer-events: auto; position: absolute; touch-action: none; -webkit-tap-highlight-color: transparent; box-sizing: border-box; }
  #touch .t-pad {
    background: #141210;
    background-image: linear-gradient(rgba(255,209,102,0.07) 2px, transparent 2px), linear-gradient(90deg, rgba(255,209,102,0.07) 2px, transparent 2px);
    background-size: 25% 25%; background-position: -1px -1px;
    border: 3px solid #0b0806; box-shadow: inset 0 0 0 2px #5c4d28, inset 0 4px 0 rgba(255,255,255,0.04), 0 4px 0 rgba(0,0,0,0.45);
    clip-path: ${NOTCH};
  }
  #touch .t-pad::before, #touch .t-pad::after { content: ''; position: absolute; background: rgba(255,209,102,0.22); left: 50%; top: 50%; }
  #touch .t-pad::before { width: 26px; height: 2px; margin: -1px 0 0 -13px; }
  #touch .t-pad::after { width: 2px; height: 26px; margin: -13px 0 0 -1px; }
  #touch .t-pad.on { box-shadow: inset 0 0 0 2px #ffd166, 0 4px 0 rgba(0,0,0,0.45); }
  #touch .t-label { position: absolute; left: 8px; top: 8px; display: flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: 0.1em; color: #4fd6c4; pointer-events: none; }
  #touch .t-label .t-badge { background: #0b0806; box-shadow: inset 0 0 0 2px rgba(79,214,196,0.5); padding: 3px; }
  #touch .t-label img { width: 24px; height: 24px; }
  #touch .t-hint { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; font-size: 10px; letter-spacing: 0.1em; color: rgba(255,244,220,0.4); pointer-events: none; }
  #touch .t-thumb { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; background: #ffd166; border: 3px solid #0b0806; display: none; pointer-events: none; }
  #touch .t-pad.on .t-thumb { display: block; }
  #touch .t-btn {
    display: flex; align-items: center; justify-content: center; text-align: center; font: bold 15px monospace; letter-spacing: 0.06em; padding: 2px 4px;
    color: #2a1c08; background: #ffd166; border: 3px solid #0b0806; border-bottom-width: 7px;
    box-shadow: inset 0 0 0 2px #fff1b8, inset 0 -4px 0 #c8902a; clip-path: ${NOTCH};
  }
  #touch .t-btn.down { transform: translateY(4px); border-bottom-width: 3px; }
  #touch .t-hit { flex-direction: column; gap: 6px; font-size: 22px; letter-spacing: 0.12em; font-weight: 700;
    background: linear-gradient(#ffe48a 0 18%, #ffd166 18% 70%, #e8a93a 70%); box-shadow: inset 0 0 0 2px #fff1b8, inset 0 -5px 0 #b8801f, 0 0 18px rgba(255, 196, 64, 0.35); }
  #touch .t-hit img { width: 48%; max-width: 64px; height: auto; filter: drop-shadow(2px 2px 0 rgba(0,0,0,0.35)); }
  #touch .t-style { font-size: 10px; line-height: 1.1; letter-spacing: 0.04em; padding: 2px 4px; color: #c9fff4; background: linear-gradient(#1f3a37, #142624); box-shadow: inset 0 0 0 2px #4fd6c4, inset 0 3px 0 rgba(255,255,255,0.12); overflow: hidden; word-break: break-word; }
  #touch .t-style.picked { background: #1f3f3a; }
  #touch .t-pause { font-size: 12px; color: #efe8ff; background: linear-gradient(#2e2744, #1f1a30); box-shadow: inset 0 0 0 2px #c9b8ff; border-bottom-width: 5px; }
  #touch.ends .t-pad, #touch.ends .t-style { display: none; }
  #rotate { position: fixed; inset: 0; z-index: 50; display: none; flex-direction: column; gap: 18px; align-items: center; justify-content: center; background: #0b0806; color: #fff4dc; font: bold 16px monospace; text-align: center; padding: 24px; }
  #rotate .phone { width: 46px; height: 80px; border: 4px solid #ffd166; position: relative; animation: rot 1.8s ease-in-out infinite; }
  #rotate .phone::after { content: ''; position: absolute; left: 50%; bottom: 5px; width: 8px; height: 8px; margin-left: -4px; background: #ffd166; }
  @keyframes rot { 0%, 30% { transform: rotate(0); } 60%, 100% { transform: rotate(90deg); } }
  @media (orientation: portrait) { html.mobile-mode #rotate { display: flex; } }
`;

export class TouchControls {
  readonly root: HTMLDivElement;
  private pad: HTMLDivElement;
  private thumb: HTMLDivElement;
  private hit: HTMLButtonElement;
  private styleBtns: HTMLButtonElement[] = [];
  private pauseBtn: HTMLButtonElement;
  /** Thumb travel since the last read (px, screen axes). */
  private dx = 0;
  private dy = 0;
  /** Smoothed thumb velocity (px/s) and when the thumb last moved. */
  private vx = 0;
  private vy = 0;
  private lastMove = 0;
  private padPointer: number | null = null;
  private last: { x: number; y: number; t: number } | null = null;
  /** Presses since the last read: HIT (style 0) or a style button (1, 2). */
  private presses: (0 | 1 | 2)[] = [];
  private hitWasPressed = false;
  private frameInput: TeamInput | null = null;
  /** Called when the pause button is tapped. */
  onPause: () => void = () => {};
  /** Mobile mode is on (set by the game from the player's setting). */
  enabled = false;

  constructor() {
    if (!document.getElementById('touch-style')) {
      const st = document.createElement('style');
      st.id = 'touch-style';
      st.textContent = CSS;
      document.head.append(st);
    }
    const rot = document.createElement('div');
    rot.id = 'rotate';
    rot.innerHTML = '<div class="phone"></div><div>Turn your phone sideways to play</div>';
    document.body.append(rot);

    this.root = document.createElement('div');
    this.root.id = 'touch';
    this.root.hidden = true;
    this.pad = document.createElement('div');
    this.pad.className = 't-pad';
    this.pad.innerHTML = `<span class="t-label"><span class="t-badge"><img class="t-icon" src="${iconUrl('aim')}" alt=""></span>AIM</span><span class="t-hint">DRAG TO AIM</span>`;
    this.thumb = document.createElement('div');
    this.thumb.className = 't-thumb';
    this.pad.append(this.thumb);
    this.root.append(this.pad);
    const btn = (cls: string, text: string, down: () => void) => {
      const b = document.createElement('button');
      b.className = `t-btn ${cls}`;
      b.textContent = text;
      b.type = 'button';
      b.tabIndex = -1;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('down');
        down();
      });
      const up = () => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.root.append(b);
      return b;
    };
    this.hit = btn('t-hit', '', () => this.presses.push(0));
    this.hit.innerHTML = `<img class="t-icon" src="${iconUrl('paddle')}" alt=""><span>HIT</span>`;
    this.styleBtns = [btn('t-style', '', () => this.presses.push(1)), btn('t-style', '', () => this.presses.push(2))];
    this.pauseBtn = btn('t-pause', 'II', () => this.onPause());
    this.bindPad();
    document.body.append(this.root);
  }

  /** Mobile mode on or off: the controls, and the "turn your phone sideways" screen in portrait. */
  setMode(on: boolean): void {
    this.enabled = on;
    document.documentElement.classList.toggle('mobile-mode', on);
    if (!on) this.show(false);
  }

  /** Place the controls in the side columns. */
  layout(l: TouchLayout): void {
    const pos = (el: HTMLElement, r: Rect) => {
      el.style.left = `${Math.round(r.x)}px`;
      el.style.top = `${Math.round(r.y)}px`;
      el.style.width = `${Math.round(r.w)}px`;
      el.style.height = `${Math.round(r.h)}px`;
    };
    const r = controlRects(l);
    pos(this.pad, r.pad);
    pos(this.hit, r.hit);
    pos(this.styleBtns[0], r.style[0]);
    pos(this.styleBtns[1], r.style[1]);
    pos(this.pauseBtn, r.pause);
  }

  private bindPad(): void {
    const p = this.pad;
    const place = (e: PointerEvent) => {
      const r = p.getBoundingClientRect();
      this.thumb.style.left = `${Math.max(0, Math.min(r.width, e.clientX - r.left))}px`;
      this.thumb.style.top = `${Math.max(0, Math.min(r.height, e.clientY - r.top))}px`;
    };
    p.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.padPointer = e.pointerId;
      p.setPointerCapture?.(e.pointerId);
      this.last = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.vx = this.vy = 0;
      p.classList.add('on');
      place(e);
    });
    p.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.padPointer || !this.last) return;
      const now = performance.now();
      const mx = e.clientX - this.last.x;
      const my = e.clientY - this.last.y;
      const dt = Math.max(0.004, (now - this.last.t) / 1000);
      this.dx += mx;
      this.dy += my;
      // Velocity, smoothed over the last few events.
      const k = Math.min(1, dt * 18);
      this.vx += (mx / dt - this.vx) * k;
      this.vy += (my / dt - this.vy) * k;
      this.lastMove = now;
      this.last = { x: e.clientX, y: e.clientY, t: now };
      place(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.padPointer) return;
      this.padPointer = null;
      this.last = null;
      this.vx = this.vy = 0;
      p.classList.remove('on');
    };
    p.addEventListener('pointerup', end);
    p.addEventListener('pointercancel', end);
  }

  /** Show or hide the controls; `ends` keeps only HIT and MENU for the end screens. */
  show(on: boolean, ends = false): void {
    const want = on && this.enabled;
    if (this.root.hidden === want) this.root.hidden = !want;
    this.root.classList.toggle('ends', ends);
    const label = ends ? 'MENU' : 'II';
    if (this.pauseBtn.textContent !== label) this.pauseBtn.textContent = label;
    this.pauseBtn.style.width = ends ? '64px' : '44px';
    if (!want) this.clear();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Name the style buttons after the player's other hit styles (blank hides one). */
  setStyleNames(a: string, b: string): void {
    [a, b].forEach((name, i) => {
      const el = this.styleBtns[i];
      // "Flat fast hit" fits as "FLAT FAST": the buttons are all hits anyway.
      const text = name.replace(/\s+hit$/i, '').toUpperCase();
      if (el.textContent !== text) el.textContent = text;
      el.style.visibility = name ? '' : 'hidden';
    });
  }

  /** Did HIT (or a style button) go down since the last endFrame()? */
  hitPressed(): boolean {
    return this.hitWasPressed || this.presses.length > 0;
  }

  /**
   * This frame's input, as Player 1's keys would give it. `locked`: the
   * crosshair is locked (timing rings up), so the thumb's motion means spin
   * instead of moving the aim.
   */
  input(locked: boolean): TeamInput {
    // Read once per frame: later calls in the same frame get the same input.
    if (this.frameInput) return this.frameInput;
    const press = this.presses.shift();
    if (press !== undefined) this.hitWasPressed = true;
    const inp: TeamInput = { up: false, down: false, left: false, right: false, hit: press !== undefined, style: press ?? 0, nav: 0 };
    const moving = this.padPointer !== null && performance.now() - this.lastMove < 140;
    if (locked) {
      if (moving) {
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > SPIN_SPEED) {
          inp.right = this.vx > sp * 0.45;
          inp.left = this.vx < -sp * 0.45;
          inp.down = this.vy > sp * 0.45;
          inp.up = this.vy < -sp * 0.45;
        }
      }
    } else if (this.dx || this.dy) {
      const size = this.pad.getBoundingClientRect().width || 160;
      const gain = PAD_GAIN * (160 / size);
      inp.aimDelta = { x: this.dx * gain, y: this.dy * gain };
    }
    this.dx = this.dy = 0;
    this.frameInput = inp;
    return inp;
  }

  /** Call once per frame after reading input. */
  endFrame(): void {
    this.hitWasPressed = false;
    this.frameInput = null;
    // A press nobody read this frame (no match running) is dropped, apart from the newest.
    if (this.presses.length > 1) this.presses = this.presses.slice(-1);
  }

  /** Forget presses waiting to be read (after a screen change). */
  clear(): void {
    this.presses = [];
    this.dx = this.dy = 0;
  }
}
