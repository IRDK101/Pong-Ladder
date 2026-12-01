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
