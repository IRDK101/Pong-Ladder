// Sound effects, made on the spot with the Web Audio API (no files): paddle
// hits, table bounces, cup clinks, sink splashes, menu ticks and end-of-game
// stings. The game itself knows nothing about sound: `GameSounds` watches a
// game's state each frame and plays what changed, so it works the same for a
// local match and for an online mirror.

import { buzz } from './access';
import type { TeamId } from './core/types';
import type { Game } from './game/game';

/** Volume steps for the Settings screen (0 = off). */
export const VOLUMES = [0, 0.35, 0.7, 1] as const;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.7;
let noiseBuf: AudioBuffer | null = null;

/** Browsers only allow sound after a key press or click: call this from one. */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume * 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume * 0.5;
}
export function getVolume(): number {
  return volume;
}

function ready(): AudioContext | null {
  return ctx && master && volume > 0 && ctx.state === 'running' ? ctx : null;
}

/** A short pitched blip: `type` wave from f0 sliding to f1 over `dur` seconds. */
function tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0): void {
  const a = ready();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A burst of filtered noise (splashes, whiffs). */
function noise(freq: number, q: number, dur: number, gain: number, delay = 0, sweepTo = freq): void {
  const a = ready();
  if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = a.currentTime + delay;
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + dur);
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master!);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

/** A quick low "thump" (a sine dropping in pitch): the body of a hit or a kick drum. */
function thump(f0: number, f1: number, dur: number, gain: number, delay = 0): void {
  tone('sine', f0, f1, dur, gain, delay);
}

export const sfx = {
  /** A paddle hit: a hollow "tock", brighter and snappier the better the timing (0..1). */
  hit(quality: number): void {
    const f = 1500 + quality * 700;
    tone('triangle', f, f * 0.7, 0.045, 0.5);
    thump(520, 260, 0.06, 0.45);
    noise(4200, 1.6, 0.018, 0.3);
    if (quality > 0.85) {
      // A perfect hit rings a little.
      tone('sine', 2093, 2093, 0.16, 0.12, 0.03);
      tone('sine', 3136, 3136, 0.12, 0.07, 0.05);
    }
  },
  whiff(): void {
    noise(1400, 0.7, 0.2, 0.28, 0, 280);
  },
  /** The ball on the table: a short wooden "tik". */
  bounce(): void {
    tone('triangle', 2600, 1800, 0.03, 0.32);
    thump(240, 140, 0.05, 0.3);
    noise(5000, 2.4, 0.012, 0.12);
  },
  /** The ball off a cup's rim: a plastic "tok" and a little rattle. */
  cupHit(): void {
    tone('square', 900, 760, 0.05, 0.14);
    tone('triangle', 1700, 1350, 0.08, 0.3, 0.005);
    noise(3000, 3, 0.05, 0.16, 0.02);
    tone('triangle', 1500, 1300, 0.05, 0.12, 0.07);
  },
  /** Sunk: a plunk into the drink, bubbles, then a bright two-note chime. */
  sink(): void {
    thump(700, 160, 0.18, 0.55);
    noise(900, 0.9, 0.3, 0.35, 0.02, 300);
    for (let k = 0; k < 4; k++) tone('sine', 500 + k * 140, 900 + k * 160, 0.05, 0.12, 0.08 + k * 0.05);
    tone('triangle', 784, 784, 0.12, 0.25, 0.3);
    tone('triangle', 1175, 1175, 0.2, 0.25, 0.4);
  },
  fault(): void {
    tone('square', 196, 140, 0.18, 0.12);
    tone('square', 147, 110, 0.2, 0.1, 0.12);
  },
  move(): void {
    tone('triangle', 880, 880, 0.025, 0.12);
  },
  select(): void {
    tone('triangle', 660, 660, 0.05, 0.16);
    tone('triangle', 990, 990, 0.08, 0.16, 0.05);
  },
  win(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.16, 0.4, i * 0.11));
    tone('triangle', 1319, 1319, 0.45, 0.4, 0.44);
    tone('sine', 659, 659, 0.45, 0.2, 0.44);
  },
  /** A challenge came in: a bright three-note "ding-ding-dong", twice, hard to miss. */
  challenge(): void {
    for (const at of [0, 0.55]) {
      tone('triangle', 1319, 1319, 0.14, 0.45, at);
      tone('triangle', 1568, 1568, 0.14, 0.45, at + 0.12);
      tone('triangle', 2093, 2093, 0.3, 0.45, at + 0.24);
      tone('sine', 1047, 1047, 0.35, 0.25, at + 0.24);
    }
  },
  lose(): void {
    [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.97, 0.22, 0.35, i * 0.17));
    tone('sine', 196, 185, 0.5, 0.25, 0.51);
  },
};

// ------------------------------------------------------------------ menu music
// A placeholder tune for the menus, made on the spot like the sound effects: a
// relaxed basement-bar groove (kick, brushy hats, a walking bass, soft chords
// and a sparse plucked melody) over a four-chord loop. It loops until a match
// starts and fades in and out.

/** Music volume steps (0 = off), multiplied with the main volume. */
export const MUSIC_LEVELS = [0, 0.35, 0.65, 1] as const;
let musicLevel = 0.35;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let nextBeat = 0;
let beat = 0;
const BPM = 94;
// Am7 – D9 – Gmaj7 – Cmaj7 (two bars each), as MIDI notes.
const CHORDS = [
  [57, 60, 64, 67],
  [50, 54, 57, 60, 64],
  [55, 59, 62, 66],
  [48, 52, 55, 59],
];
const BASS = [
  [45, 52, 45, 48],
  [38, 45, 42, 45],
  [43, 50, 47, 50],
  [36, 43, 40, 43],
];
// A sparse melody: one note (or a rest, -1) per beat over the eight-bar loop.
const MELODY = [76, -1, 72, 74, -1, 76, -1, -1, 74, -1, 69, 72, -1, 74, -1, -1, 71, -1, 74, 79, -1, 78, -1, 74, 72, -1, 71, 67, -1, 64, -1, -1];
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export function setMusicLevel(level: number): void {
  musicLevel = Math.max(0, Math.min(1, level));
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(musicPlaying ? musicLevel * 0.55 : 0, ctx.currentTime, 0.2);
}

let musicPlaying = false;

/** One note on the music bus. */
function mNote(type: OscillatorType, f: number, t: number, dur: number, gain: number, attack = 0.01): void {
  if (!ctx || !musicGain) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function mNoise(t: number, dur: number, gain: number, freq: number): void {
  if (!ctx || !musicGain) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(musicGain);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

/** Schedule one beat of the loop at time t. */
function playBeat(b: number, t: number): void {
  const spb = 60 / BPM;
  const bar = Math.floor(b / 4) % 8;
  const inBar = b % 4;
  const chord = CHORDS[Math.floor(bar / 2)];
  // Kick on 1 and 3, a softer one on the "and" of 4 now and then.
  if (inBar === 0 || inBar === 2) mNote('sine', 120, t, 0.22, 0.5, 0.004), mNote('sine', 60, t + 0.02, 0.2, 0.3, 0.004);
  // Brushy hats on the off-beats, a snare-ish rim on 2 and 4.
  mNoise(t + spb / 2, 0.05, 0.06, 7000);
  if (inBar === 1 || inBar === 3) mNoise(t, 0.12, 0.09, 1800);
  // Walking bass.
  mNote('triangle', midi(BASS[Math.floor(bar / 2)][inBar]), t, spb * 0.9, 0.32, 0.01);
  // Chords: a soft stab on beat 1 and the "and" of 2.
  if (inBar === 0 || (inBar === 1 && bar % 2 === 1)) {
    const at = inBar === 0 ? t : t + spb / 2;
    for (const n of chord) mNote('sine', midi(n), at, spb * 1.4, 0.05, 0.03);
  }
  // Melody, plucked.
  const m = MELODY[(b % 32)];
  if (m > 0 && bar >= 2) mNote('triangle', midi(m), t, spb * 0.7, 0.09, 0.005);
}

/** Start (or keep) the menu music. Needs unlockAudio() first. */
export function playMusic(): void {
  if (!ctx || !master || ctx.state !== 'running') return;
  if (!musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(master);
  }
  if (musicPlaying) return;
  musicPlaying = true;
  musicGain.gain.cancelScheduledValues(ctx.currentTime);
  musicGain.gain.setTargetAtTime(musicLevel * 0.55, ctx.currentTime, 0.6);
  if (musicTimer) return;
  nextBeat = ctx.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (!ctx) return;
    const spb = 60 / BPM;
    // Keep about a quarter second scheduled ahead.
    while (nextBeat < ctx.currentTime + 0.25) {
      playBeat(beat, nextBeat);
      beat++;
      nextBeat += spb;
    }
  }, 60);
}

/** Fade the music out (and stop scheduling once it's silent). */
export function stopMusic(): void {
  if (!musicPlaying || !ctx || !musicGain) return;
  musicPlaying = false;
  musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  const timer = musicTimer;
  setTimeout(() => {
    if (musicPlaying || musicTimer !== timer) return;
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }, 1500);
}

const msgKey = (g: Game) => {
  const m = g.messages[g.messages.length - 1];
  return m ? `${m.time}|${m.text}` : '';
};

/** Plays a game's sounds by watching what changed since the last frame. */
export class GameSounds {
  private game: Game | null = null;
  private hits = '';
  private fx = new Set<string>();
  private vz = 0;
  private fbTime = -1;
  private lastMsg = '';
  private over = false;
  private lastBounce = 0;

  /** Call once per frame with the game on screen and the team to cheer for (null: cheer the winner). */
  watch(game: Game, you: TeamId | null): void {
    const first = game !== this.game;
    const st = game.engine.peek();
    const hits = JSON.stringify(game.hitTimes);
    const fxKeys = game.cupFx.map((f) => `${f.kind}:${f.cupId}:${f.time}`);
    if (!first) {
      const fb = game.feedback;
      const swung = fb && fb.time !== this.fbTime;
      if (hits !== this.hits) {
        sfx.hit(swung && fb.quality !== null ? fb.quality : 0.5);
        // Phones buzz on your own hits (a firmer buzz for a perfect one).
        if (swung && (you === null || fb.team === you)) buzz(fb.quality !== null && fb.quality > 0.85 ? 28 : 14);
      } else if (swung && fb.quality === null) sfx.whiff();
      for (let i = 0; i < fxKeys.length; i++) {
        if (this.fx.has(fxKeys[i])) continue;
        if (game.cupFx[i].kind === 'sink') {
          sfx.sink();
          // A double buzz for your sink, one long one when they sink yours.
          buzz(you !== null && game.cupFx[i].team === you ? 70 : [25, 40, 45]);
        } else sfx.cupHit();
      }
      // A table bounce: the ball was falling and now rises, right at the surface.
      const b = game.ball;
      if (b.status === 'flying' && this.vz < -0.3 && b.vel.z > 0.1 && b.pos.z < 0.1 && b.pos.z > -0.02 && hits === this.hits && Math.abs(game.time - this.lastBounce) > 0.04) {
        sfx.bounce();
        this.lastBounce = game.time;
      }
      // Calls that end a point without a sink (a miss, a fault).
      const text = msgKey(game);
      if (text !== this.lastMsg) {
        if (/miss|out|double|low hit|volley|wrong/i.test(text) && !/SINK|Cup hit|Save/i.test(text)) sfx.fault();
      }
      const over = st.phase === 'gameOver';
      if (over && !this.over) {
        if (you === null || st.winner === you) {
          sfx.win();
          buzz([40, 60, 40, 60, 120]);
        } else {
          sfx.lose();
          buzz(150);
        }
      }
    }
    this.game = game;
    this.hits = hits;
    this.fx = new Set(fxKeys);
    this.vz = game.ball.vel.z;
    this.fbTime = game.feedback?.time ?? -1;
    this.lastMsg = msgKey(game);
    this.over = st.phase === 'gameOver';
  }
}
