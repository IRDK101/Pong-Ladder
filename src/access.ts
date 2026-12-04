// Comfort and accessibility switches (set from Settings): less motion, a timing cue that doesn't
// rely on color, and phone vibration. The renderer and the game sounds read these.

let reduced = false;
let assist = false;
let vibe = true;

/** Fewer moving extras: no idle bobbing or celebration hops, no shaking text or bars, no title shine. */
export const reducedMotion = (): boolean => reduced;
/** The timing ring also shows early / perfect / late by its shape, in colors that stay apart for color-blind players. */
export const colorAssist = (): boolean => assist;

/** Whether the system asks for less motion (the default for the setting's Auto). */
export function systemReducedMotion(): boolean {
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function setAccess(o: { reducedMotion: boolean; colorAssist: boolean; vibrate: boolean }): void {
  reduced = o.reducedMotion;
  assist = o.colorAssist;
  vibe = o.vibrate;
}

/** Whether this device can buzz (Android phones; iPhones and computers can't). */
export function canVibrate(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !!window.matchMedia?.('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/** A short buzz (milliseconds, or on/off steps), when the device can and the player wants it. */
export function buzz(pattern: number | number[]): void {
  if (!vibe || !canVibrate()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* not allowed right now (no user gesture yet, for example) */
  }
}
