// The app icon: Team A's tree of cups on the plain table, drawn with the game's own
// table and cup renderers from behind the rack. Served by the Vite dev server for
// scripts/make-icons.cjs, which turns it into the PNGs in public/icons.

import { makeConfig } from '../../src/config';
import { buildFormation } from '../../src/core/formation';
import { drawTableAt } from '../../src/render/basement3d';
import { lookAt } from '../../src/render/camera';
import { DEFAULT_CUP_LOOK, drawStyledCup } from '../../src/render/cups';
import { IDENTITY } from '../../src/render/prims';
import { theme } from '../../src/theme';

export interface Shot {
  /** Art size in pixels (scaled up with hard pixels afterwards). */
  px: number;
  /** Camera elevation in degrees above the table. */
  elev: number;
  /** Distance from the camera to the middle of the rack, in metres. */
  dist: number;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Shifts the aim point toward the trunk (+) or the point (-), in metres. */
  aim?: number;
}

/** The scene at `px` x `px`: floor, the plain table (cans and all) and the eleven cups. */
export function art(s: Shot): HTMLCanvasElement {
  const cfg = makeConfig({ venue: 'saints', design: 'plain', formation: 'tree' });
  const c = document.createElement('canvas');
  c.width = c.height = s.px;
  const h = c.getContext('2d')!;
  h.fillStyle = theme.room.floor;
  h.fillRect(0, 0, s.px, s.px);
  const cups = buildFormation(cfg, 'A');
  const mx = cups.reduce((a, k) => a + k.x, 0) / cups.length - (s.aim ?? 0);
  const my = cfg.table.width / 2;
  const e = (s.elev * Math.PI) / 180;
  const eye = { x: mx - s.dist * Math.cos(e), y: my, z: s.dist * Math.sin(e) };
  const cam = lookAt(eye, { x: mx, y: my, z: 0.04 }, s.fov, s.px, s.px);
  drawTableAt(h, theme, cfg, cam, 'saints', IDENTITY, false, 'plain');
  const far = (k: { x: number; y: number }) => Math.hypot(k.x - eye.x, k.y - eye.y);
  for (const k of [...cups].sort((a, b) => far(b) - far(a))) drawStyledCup(h, theme, cfg, cam, { x: k.x, y: k.y, state: 'full' }, DEFAULT_CUP_LOOK);
  return c;
}

/**
 * One icon: the art scaled up with hard pixels to `size`, optionally with rounded
 * corners and a gold rim (the plain table's trim colour).
 */
export function icon(size: number, s: Shot, round: boolean): string {
  const a = art(s);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const h = c.getContext('2d')!;
  h.imageSmoothingEnabled = size < a.width;
  h.imageSmoothingQuality = 'high';
  if (round) {
    const r = size * 0.18;
    h.beginPath();
    h.roundRect(0, 0, size, size, r);
    h.clip();
  }
  h.drawImage(a, 0, 0, size, size);
  if (round) {
    const lw = Math.max(1, Math.round(size * 0.025));
    h.strokeStyle = '#b8902e';
    h.lineWidth = lw;
    h.beginPath();
    h.roundRect(lw / 2, lw / 2, size - lw, size - lw, size * 0.18 - lw / 2);
    h.stroke();
  }
  return c.toDataURL('image/png');
}

declare global {
  interface Window {
    __icons: { art: typeof art; icon: typeof icon };
  }
}
window.__icons = { art: (s) => art(s), icon };
