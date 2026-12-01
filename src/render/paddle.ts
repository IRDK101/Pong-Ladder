// The paddle in a player's hand, drawn as its own small sprite so it reads
// clearly and swings with the hit: a Dartmouth paddle, a round wooden blade with
// the handle cut off flush (the darker cut edge shows at the bottom), held by
// the blade. The face toward you is light wood; from behind, the darker back.

const ART = [
  '..kkk..',
  '.kRWwk.',
  'kRWwwRk',
  'kRwwgRk',
  'kRwwgRk',
  '.kbbbk.',
  '..kkk..',
];
// Walnut-toned so it stands apart from skin: a dark rim, a lit face with grain, the darker cut edge.
const FRONT: Record<string, string> = { k: '#1a1006', R: '#6b3f1d', W: '#e8ad66', w: '#c4844a', g: '#a2652f', b: '#4a2a12' };
const BACK: Record<string, string> = { k: '#1a1006', R: '#4e2c12', W: '#a8733f', w: '#8f5c30', g: '#764822', b: '#3a200c' };
export const PADDLE_PX = ART.length;

const cache = new Map<string, HTMLCanvasElement>();
function art(back: boolean): HTMLCanvasElement {
  const key = back ? 'back' : 'front';
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = ART[0].length;
  c.height = ART.length;
  const x = c.getContext('2d')!;
  const pal = back ? BACK : FRONT;
  ART.forEach((row, y) => [...row].forEach((ch, i) => {
    if (!pal[ch]) return;
    x.fillStyle = pal[ch];
    x.fillRect(i, y, 1, 1);
  }));
  cache.set(key, c);
  return c;
}

/**
 * Draw a held paddle. (gx, gy): the grip, in the current drawing space; `unit`: screen pixels per
 * sprite pixel (of the 32-wide character sprite); `side`: 1 when it sticks out to the right, -1 left;
 * `swing`: radians, about the grip (positive swings it forward and up).
 */
export function drawHeldPaddle(ctx: CanvasRenderingContext2D, gx: number, gy: number, unit: number, side: number, swing: number, back: boolean): void {
  const img = art(back);
  // About a real paddle's size next to a person: a hand-span blade.
  const s = unit * 1.1;
  const w = img.width * s;
  const h = img.height * s;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(gx, gy);
  ctx.rotate(side * swing);
  // The hand holds the blade's lower edge: the blade sits just out from it and above.
  ctx.drawImage(img, Math.round(side > 0 ? -unit * 0.5 : -w + unit * 0.5), Math.round(-h + unit), Math.round(w), Math.round(h));
  ctx.restore();
}
