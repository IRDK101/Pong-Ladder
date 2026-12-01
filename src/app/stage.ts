// Always landscape on phones. A website can't force a phone sideways (Android
// allows a real lock only in full screen or the installed app; iPhones never),
// so when the phone is held upright the whole page (the game, its screens and
// the touch controls) is drawn turned a quarter turn clockwise: it is always a
// landscape game, and the player just turns the phone. Where the browser does
// allow a real orientation lock, it is asked for too.
//
// While turned, a pointer's position on the screen (clientX / clientY) is not
// its position in the game, so input code maps it with stagePoint / localPoint.

let rotated = false;

/** Is the page drawn turned (a phone held upright in mobile mode)? */
export function stageRotated(): boolean {
  return rotated;
}

/** The game's size in CSS pixels: the window's, swapped while turned. */
export function stageSize(): { w: number; h: number } {
  return rotated ? { w: window.innerHeight, h: window.innerWidth } : { w: window.innerWidth, h: window.innerHeight };
}

/**
 * Turn the page or not: `want` is mobile mode being on. Returns whether that changed anything.
 * The body becomes a landscape box (height × width of the window) turned 90° about its top left
 * corner and moved right by the window's width, so it fills the screen.
 */
export function updateStage(want: boolean): boolean {
  const upright = window.innerHeight > window.innerWidth;
  const on = want && upright;
  const b = document.body;
  if (on) {
    b.style.position = 'fixed';
    b.style.top = '0';
    b.style.left = '0';
    b.style.width = `${window.innerHeight}px`;
    b.style.height = `${window.innerWidth}px`;
    b.style.transformOrigin = '0 0';
    b.style.transform = `translateX(${window.innerWidth}px) rotate(90deg)`;
  } else if (rotated) {
    for (const k of ['position', 'top', 'left', 'width', 'height', 'transformOrigin', 'transform'] as const) b.style[k] = '';
  }
  document.documentElement.classList.toggle('stage-rotated', on);
  const changed = on !== rotated;
  rotated = on;
  return changed;
}

/** Ask for a real landscape lock where the browser allows one (full screen, the installed app). */
export function tryLockLandscape(): void {
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  try {
    void o?.lock?.('landscape').catch(() => {});
  } catch {
    /* not allowed here */
  }
}

/** A screen position (clientX / clientY) as a position in the game (CSS pixels from its top left). */
export function stagePoint(clientX: number, clientY: number): { x: number; y: number } {
  if (!rotated) return { x: clientX, y: clientY };
  return { x: clientY, y: window.innerWidth - clientX };
}

/** A pointer movement on screen as a movement in the game. */
export function stageDelta(dx: number, dy: number): { x: number; y: number } {
  return rotated ? { x: dy, y: -dx } : { x: dx, y: dy };
}

/**
 * Where a pointer is within an element (CSS pixels from its top left, as laid out), and the
 * element's laid-out size, whether or not the page is turned.
 */
export function localPoint(el: Element, clientX: number, clientY: number): { x: number; y: number; w: number; h: number } {
  const r = el.getBoundingClientRect();
  if (!rotated) return { x: clientX - r.left, y: clientY - r.top, w: r.width, h: r.height };
  // Turned clockwise: the element's left edge is at the top of its on-screen box, its top edge on the right.
  return { x: clientY - r.top, y: r.right - clientX, w: r.height, h: r.width };
}
