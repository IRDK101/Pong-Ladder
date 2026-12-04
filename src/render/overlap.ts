// Keeping the players visible: text and panels drawn over a player's character
// fade so the character shows through. The renderer records where each player
// is on screen every frame; anything drawn over the game asks alphaOverPlayers.

/** Where the players are on screen this frame (device pixels), so text drawn over them can fade. */
export let playerBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
/**
 * How see-through to draw a box (in `ctx`'s current coordinates) so the players behind stay visible:
 * 1 when it covers nobody, `faded` when it overlaps a player.
 */
export function alphaOverPlayers(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, faded = 0.35): number {
  const m = ctx.getTransform();
  const ax = m.a * x + m.c * y + m.e;
  const ay = m.b * x + m.d * y + m.f;
  const bx = m.a * (x + w) + m.c * (y + h) + m.e;
  const by = m.b * (x + w) + m.d * (y + h) + m.f;
  const x0 = Math.min(ax, bx);
  const x1 = Math.max(ax, bx);
  const y0 = Math.min(ay, by);
  const y1 = Math.max(ay, by);
  for (const p of playerBoxes) if (x0 < p.x1 && x1 > p.x0 && y0 < p.y1 && y1 > p.y0) return faded;
  return 1;
}

export function clearPlayerBoxes(): void {
  playerBoxes = [];
}
export function addPlayerBox(b: { x0: number; y0: number; x1: number; y1: number }): void {
  playerBoxes.push(b);
}

type Box = { x0: number; y0: number; x1: number; y1: number };
/**
 * The HUD's own boxes over the game (device pixels) as it last drew them: the team panels, the flame
 * bar and the referee's note. Name tags and hit callouts step out of their way rather than pile up.
 */
let hudBoxes: Box[] = [];
/** The referee's note among them (null while there's none), for sliding a callout beside it. */
export let noteBox: Box | null = null;

function toDevice(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): Box {
  const m = ctx.getTransform();
  return { x0: m.a * x + m.e, y0: m.d * y + m.f, x1: m.a * (x + w) + m.e, y1: m.d * (y + h) + m.f };
}
/** Start the HUD's boxes afresh (once a frame, before it draws). */
export function resetHudBoxes(): void {
  hudBoxes = [];
  noteBox = null;
}
/** Record one of the HUD's boxes (in `ctx`'s current coordinates); `note` marks the referee's note. */
export function addHudBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, note = false): void {
  const b = toDevice(ctx, x, y, w, h);
  hudBoxes.push(b);
  if (note) noteBox = b;
}
/** Whether a box (in `ctx`'s coordinates) would cover any of the HUD's boxes, `gap` pixels apart. */
export function hitsHud(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gap = 4): boolean {
  const b = toDevice(ctx, x - gap, y - gap, w + gap * 2, h + gap * 2);
  return hudBoxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
}
/**
 * The highest top edge (in `ctx`'s coordinates, at least `minY`) a box spanning `x0`..`x1` can have
 * and sit below every HUD box above it in that span.
 */
export function belowHud(ctx: CanvasRenderingContext2D, x0: number, x1: number, minY: number, gap = 4): number {
  const m = ctx.getTransform();
  const ax = m.a * (x0 - gap) + m.e;
  const bx = m.a * (x1 + gap) + m.e;
  let y = minY;
  for (const o of hudBoxes) if (bx > o.x0 && ax < o.x1 && o.y0 < m.d * (y + 1) + m.f) y = Math.max(y, (o.y1 - m.f) / m.d + gap);
  return y;
}
/** The referee's note box in `ctx`'s current coordinates, or null. */
export function noteSpan(ctx: CanvasRenderingContext2D): Box | null {
  if (!noteBox) return null;
  const m = ctx.getTransform();
  return { x0: (noteBox.x0 - m.e) / m.a, x1: (noteBox.x1 - m.e) / m.a, y0: (noteBox.y0 - m.f) / m.d, y1: (noteBox.y1 - m.f) / m.d };
}
