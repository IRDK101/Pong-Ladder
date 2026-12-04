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

/**
 * The size of one art pixel in device pixels: the 3D scene's pixel size, so the HUD and menu
 * frames are drawn on the same chunky grid as the room, cups and characters.
 */
let gridPx = 2;
export function setPixelGrid(devicePx: number): void {
  gridPx = Math.max(1, Math.round(devicePx));
}
/** One art pixel in this context's drawing units (whatever its scale). */
export function gridUnit(ctx: CanvasRenderingContext2D): number {
  const a = ctx.getTransform().a || 1;
  return gridPx / a;
}

/** Draw a pixel frame on the art-pixel grid (gridUnit): every line is a whole number of art pixels. */
export function pixelFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, st: FrameStyle): void {
  const u = gridUnit(ctx);
  const snap = (v: number) => Math.round(v / u) * u;
  x = snap(x);
  y = snap(y);
  w = Math.max(u * 10, snap(w));
  h = Math.max(u * 8, snap(h));
  const ink = st.ink ?? '#0b0806';
  const R = (px: number, py: number, pw: number, ph: number) => ctx.fillRect(x + px * u, y + py * u, pw * u, ph * u);
  const W = w / u;
  const H = h / u;
  // Hard shadow, offset down.
  ctx.fillStyle = 'rgba(13,10,8,0.55)';
  R(2, H, W - 4, 2);
  // Outline (one art pixel) with the corners notched out.
  ctx.fillStyle = ink;
  R(2, 0, W - 4, H);
  R(0, 2, W, H - 4);
  R(1, 1, W - 2, H - 2);
  // Fill.
  ctx.fillStyle = st.fill;
  R(2, 2, W - 4, H - 4);
  // The colored inner edge (one art pixel), notched to match.
  ctx.fillStyle = st.edge;
  R(2, 1, W - 4, 1);
  R(2, H - 2, W - 4, 1);
  R(1, 2, 1, H - 4);
  R(W - 2, 2, 1, H - 4);
  // Light along the top inside, a darker band along the bottom inside.
  ctx.fillStyle = 'rgba(255, 244, 220, 0.12)';
  R(2, 2, W - 4, 1);
  ctx.fillStyle = 'rgba(13,10,8,0.3)';
  R(2, H - 3, W - 4, 1);
  // Corner studs.
  if (st.accent) {
    ctx.fillStyle = st.accent;
    for (const [sx, sy] of [
      [3, 3],
      [W - 4, 3],
      [3, H - 4],
      [W - 4, H - 4],
    ])
      R(sx, sy, 1, 1);
  }
}

/** A small pixel tab sticking up from a frame's top edge, for a title. */
export function frameTab(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, ink = '#0b0806'): void {
  const u = gridUnit(ctx);
  x = Math.round(x / u) * u;
  y = Math.round(y / u) * u;
  ctx.fillStyle = ink;
  ctx.fillRect(x + u, y, w - 2 * u, h);
  ctx.fillRect(x, y + u, w, h - u);
  ctx.fillStyle = fill;
  ctx.fillRect(x + u, y + u, w - 2 * u, h - u);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x + u, y + u, w - 2 * u, u);
}
