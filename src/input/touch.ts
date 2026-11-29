// Touch controls for phones and tablets: a drag pad for aiming (bottom left)
// and a big HIT button with two style buttons (bottom right), plus a pause
// button. They stand in for Player 1's keys (Team A: WASD, Space, Q / E), so
// every mode that Player 1 can play works by touch too.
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
    return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
  } catch {
    return false;
  }
}

const CSS = `
  #touch { position: fixed; inset: 0; pointer-events: none; z-index: 5; user-select: none; -webkit-user-select: none; touch-action: none; }
  #touch[hidden] { display: none; }
  #touch .t-pad, #touch .t-btn { pointer-events: auto; position: absolute; touch-action: none; -webkit-tap-highlight-color: transparent; }
  #touch .t-pad {
    left: calc(14px + env(safe-area-inset-left)); bottom: calc(14px + env(safe-area-inset-bottom));
    width: min(38vh, 190px); height: min(38vh, 190px);
    background: rgba(12, 10, 8, 0.55);
    background-image: linear-gradient(rgba(255,209,102,0.10) 2px, transparent 2px), linear-gradient(90deg, rgba(255,209,102,0.10) 2px, transparent 2px);
    background-size: 25% 25%; background-position: -1px -1px;
    border: 3px solid #0b0806; box-shadow: inset 0 0 0 2px #5c4d28, 0 4px 0 rgba(0,0,0,0.45);
    clip-path: polygon(0 4px, 4px 4px, 4px 0, calc(100% - 4px) 0, calc(100% - 4px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 4px), 0 calc(100% - 4px));
  }
  #touch .t-pad.on { box-shadow: inset 0 0 0 2px #ffd166, 0 4px 0 rgba(0,0,0,0.45); }
  #touch .t-pad .t-label { position: absolute; left: 8px; top: 6px; font: bold 11px monospace; letter-spacing: 0.1em; color: rgba(255,209,102,0.7); }
  #touch .t-thumb { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; background: #ffd166; border: 3px solid #0b0806; display: none; }
  #touch .t-pad.on .t-thumb { display: block; }
  #touch .t-btn {
    display: flex; align-items: center; justify-content: center; font: bold 15px monospace; letter-spacing: 0.06em;
    color: #2a1c08; background: #ffd166; border: 3px solid #0b0806; border-bottom-width: 7px;
    box-shadow: inset 0 0 0 2px #fff1b8, inset 0 -4px 0 #c8902a;
    clip-path: polygon(0 4px, 4px 4px, 4px 0, calc(100% - 4px) 0, calc(100% - 4px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 4px), 0 calc(100% - 4px));
  }
  #touch .t-btn.down { transform: translateY(4px); border-bottom-width: 3px; }
  #touch .t-hit { right: calc(16px + env(safe-area-inset-right)); bottom: calc(16px + env(safe-area-inset-bottom)); width: min(30vh, 140px); height: min(30vh, 140px); font-size: 22px; }
  #touch .t-style { right: calc(16px + env(safe-area-inset-right) + min(30vh, 140px) + 10px); width: min(17vh, 86px); height: min(13vh, 56px); font-size: 11px; color: #c9fff4; background: #1d1b19; box-shadow: inset 0 0 0 2px #4fd6c4; text-align: center; line-height: 1.1; padding: 2px; }
  #touch .t-style.s2 { bottom: calc(16px + env(safe-area-inset-bottom) + min(13vh, 56px) + 10px); }
  #touch .t-style.s3 { bottom: calc(16px + env(safe-area-inset-bottom)); }
  #touch .t-pause { left: 50%; transform: translateX(-50%); bottom: calc(10px + env(safe-area-inset-bottom)); width: 44px; height: 36px; font-size: 14px; color: #fff4dc; background: #1d1b19; box-shadow: inset 0 0 0 2px #5c4d28; opacity: 0.85; }
  #touch .t-pause.down { transform: translateX(-50%) translateY(3px); }
  #touch.ends .t-pad, #touch.ends .t-style { display: none; }
  #touch.ends .t-pause { width: 64px; }
  #rotate { position: fixed; inset: 0; z-index: 50; display: none; flex-direction: column; gap: 18px; align-items: center; justify-content: center; background: #0b0806; color: #fff4dc; font: bold 16px monospace; text-align: center; padding: 24px; }
  #rotate .phone { width: 46px; height: 80px; border: 4px solid #ffd166; position: relative; animation: rot 1.8s ease-in-out infinite; }
  #rotate .phone::after { content: ''; position: absolute; left: 50%; bottom: 5px; width: 8px; height: 8px; margin-left: -4px; background: #ffd166; }
  @keyframes rot { 0%, 30% { transform: rotate(0); } 60%, 100% { transform: rotate(90deg); } }
  @media (orientation: portrait) { html.touch #rotate { display: flex; } }
`;

export class TouchControls {
  readonly root: HTMLDivElement;
  private pad: HTMLDivElement;
  private thumb: HTMLDivElement;
  private styleBtns: HTMLButtonElement[] = [];
  private pauseBtn!: HTMLButtonElement;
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
  /** Called when the pause button is tapped. */
  onPause: () => void = () => {};
  /** Whether a finger has been seen (the controls show on touch devices, or after the first touch). */
  enabled: boolean;

  constructor() {
    this.enabled = isTouchDevice();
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
    if (this.enabled) document.documentElement.classList.add('touch');
    window.addEventListener(
      'touchstart',
      () => {
        if (this.enabled) return;
        this.enabled = true;
        document.documentElement.classList.add('touch');
      },
      { passive: true, capture: true },
    );

    this.root = document.createElement('div');
    this.root.id = 'touch';
    this.root.hidden = true;
    this.pad = document.createElement('div');
    this.pad.className = 't-pad';
    this.pad.innerHTML = '<span class="t-label">AIM</span>';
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
    btn('t-hit', 'HIT', () => this.presses.push(0));
    this.styleBtns = [btn('t-style s2', 'STYLE 2', () => this.presses.push(1)), btn('t-style s3', 'STYLE 3', () => this.presses.push(2))];
    this.pauseBtn = btn('t-pause', 'II', () => this.onPause());
    this.bindPad();
    document.body.append(this.root);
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

  /** Show or hide the controls; `ends` keeps only HIT (and pause) for the end screens. */
  show(on: boolean, ends = false): void {
    const want = on && this.enabled;
    if (this.root.hidden === want) this.root.hidden = !want;
    this.root.classList.toggle('ends', ends);
    const label = ends ? 'MENU' : 'II';
    if (this.pauseBtn.textContent !== label) this.pauseBtn.textContent = label;
    if (!want) {
      this.presses = [];
      this.dx = this.dy = 0;
    }
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Name the style buttons after the player's hit styles (blank hides one). */
  setStyleNames(a: string, b: string): void {
    [a, b].forEach((name, i) => {
      const el = this.styleBtns[i];
      if (el.textContent !== name) el.textContent = name;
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
  private frameInput: TeamInput | null = null;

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
