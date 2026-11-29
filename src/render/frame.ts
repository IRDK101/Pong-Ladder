// The game's pixel frame, shared by the in-match HUD and the home screen's
// panels: a dark ink outline with notched corners, a colored inner edge, a
// light top highlight, a hard drop shadow under it and small corner studs,
// the same look as the chunky HTML buttons.

export interface FrameStyle {
  /** The colored inner edge. */
  edge: string;
  /** The panel's fill. */
  fill: string;
  /** Corner studs and the accent line under the title (null for none). */
  accent?: string | null;
  /** Outer outline (defaults to near-black ink). */
  ink?: string;
}

/** Draw a pixel frame. Coordinates are rounded so the edges stay crisp. */
export function pixelFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, st: FrameStyle): void {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  const ink = st.ink ?? '#0b0806';
  // Hard shadow, offset down.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x + 3, y + h, w - 6, 4);
  ctx.fillRect(x + 6, y + h + 4, w - 12, 2);
  // Outline with the corners notched out (3px).
  ctx.fillStyle = ink;
  ctx.fillRect(x + 3, y, w - 6, h);
  ctx.fillRect(x, y + 3, w, h - 6);
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  // Fill.
  ctx.fillStyle = st.fill;
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  // The colored inner edge (2px), notched to match.
  ctx.fillStyle = st.edge;
  ctx.fillRect(x + 4, y + 2, w - 8, 2);
  ctx.fillRect(x + 4, y + h - 4, w - 8, 2);
  ctx.fillRect(x + 2, y + 4, 2, h - 8);
  ctx.fillRect(x + w - 4, y + 4, 2, h - 8);
  // Light along the top, a darker band along the bottom inside.
  ctx.fillStyle = 'rgba(255, 244, 220, 0.10)';
  ctx.fillRect(x + 4, y + 4, w - 8, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x + 4, y + h - 7, w - 8, 3);
  // Corner studs.
  if (st.accent) {
    ctx.fillStyle = st.accent;
    for (const [sx, sy] of [
      [x + 6, y + 6],
      [x + w - 8, y + 6],
      [x + 6, y + h - 9],
      [x + w - 8, y + h - 9],
    ])
      ctx.fillRect(sx, sy, 2, 2);
  }
}

/** A small pixel tab sticking up from a frame's top edge, for a title. */
export function frameTab(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, ink = '#0b0806'): void {
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = ink;
  ctx.fillRect(x + 2, y, w - 4, h);
  ctx.fillRect(x, y + 2, w, h - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 2);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x + 2, y + 2, w - 4, 2);
}
