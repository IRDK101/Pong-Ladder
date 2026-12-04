// A small hand-drawn 5×7 pixel font for menu headings and big buttons, in the
// same look as the in-game callouts: two-tone letters (lighter top rows),
// a 1-pixel dark outline and a hard drop shadow. Drawn at 1 pixel per dot and
// scaled up with smoothing off, so it stays crisp at any whole-number scale.

const G: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  ':': ['.', '.', '#', '.', '.', '#', '.'],
  ';': ['..', '..', '.#', '..', '..', '.#', '#.'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  '’': ['#', '#', '.', '.', '.', '.', '.'],
  '"': ['#.#', '#.#', '...', '...', '...', '...', '...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '·': ['.', '.', '.', '#', '.', '.', '.'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '(': ['.#', '#.', '#.', '#.', '#.', '#.', '.#'],
  ')': ['#.', '.#', '.#', '.#', '.#', '.#', '#.'],
  '&': ['.##..', '#..#.', '.##..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  '#': ['.#.#.', '#####', '.#.#.', '.#.#.', '.#.#.', '#####', '.#.#.'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '★': ['..#..', '.###.', '#####', '.###.', '.#.#.', '#...#', '.....'],
  '●': ['.....', '.###.', '#####', '#####', '#####', '.###.', '.....'],
  '▶': ['#...', '##..', '###.', '####', '###.', '##..', '#...'],
  '◀': ['...#', '..##', '.###', '####', '.###', '..##', '...#'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
  '–': ['....', '....', '....', '####', '....', '....', '....'],
  '—': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '▼': ['.......', '#######', '.#####.', '..###..', '...#...', '.......', '.......'],
  '▲': ['.......', '...#...', '..###..', '.#####.', '#######', '.......', '.......'],
  '→': ['.......', '...#...', '....#..', '#######', '....#..', '...#...', '.......'],
  '←': ['.......', '...#...', '..#....', '#######', '..#....', '...#...', '.......'],
  '↑': ['..#..', '.###.', '#.#.#', '..#..', '..#..', '..#..', '..#..'],
  '↓': ['..#..', '..#..', '..#..', '..#..', '#.#.#', '.###.', '..#..'],
  '…': ['.....', '.....', '.....', '.....', '.....', '.....', '#.#.#'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '<': ['...#', '..#.', '.#..', '#...', '.#..', '..#.', '...#'],
  '>': ['#...', '.#..', '..#.', '...#', '..#.', '.#..', '#...'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
};
// A few letters people type with accents read fine without them.
const FOLD: Record<string, string> = { É: 'E', È: 'E', Ê: 'E', Á: 'A', À: 'A', Ä: 'A', Ö: 'O', Ó: 'O', Ü: 'U', Ú: 'U', Í: 'I', Ñ: 'N', Ç: 'C', Ζ: 'Z' };

const glyphOf = (ch: string): string[] | undefined => {
  const up = ch.toUpperCase();
  return G[up] ?? G[FOLD[up] ?? ''];
};

/** True when every character of `text` has a glyph (otherwise use regular text instead). */
export function canPixelType(text: string): boolean {
  return [...text].every((ch) => !!glyphOf(ch));
}

export interface PixelInk {
  /** Upper rows of each letter. */
  top: string;
  /** Lower rows. */
  bottom: string;
  /** 1-pixel outline around the letters (null for none). */
  outline: string | null;
  /** Hard shadow one pixel below (null for none). */
  shadow?: string | null;
}

export const INK = {
  gold: { top: '#fff1b8', bottom: '#ffc23a', outline: '#1a1006', shadow: 'rgba(0,0,0,0.6)' },
  teal: { top: '#c9fff4', bottom: '#4fd6c4', outline: '#1a1006', shadow: 'rgba(0,0,0,0.6)' },
  coral: { top: '#ffd9c9', bottom: '#ff8a6b', outline: '#1a1006', shadow: 'rgba(0,0,0,0.6)' },
  cream: { top: '#fffaf0', bottom: '#f3dcae', outline: '#1a1006', shadow: 'rgba(0,0,0,0.6)' },
  dark: { top: '#2a1c08', bottom: '#4a3210', outline: null, shadow: 'rgba(255,255,255,0.25)' },
  /** Quieter cream for labels and hints. */
  dim: { top: '#e4d8c0', bottom: '#b3a58d', outline: '#1a1006', shadow: 'rgba(0,0,0,0.5)' },
} satisfies Record<string, PixelInk>;

const cache = new Map<string, HTMLCanvasElement>();

/** The text as pixel lettering at 1 pixel per dot (draw it scaled up, smoothing off). Unknown characters become blanks. */
export function pixelType(text: string, ink: PixelInk = INK.gold): HTMLCanvasElement {
  const key = `${text}|${ink.top}|${ink.bottom}|${ink.outline}|${ink.shadow}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const glyphs = [...text].map((ch) => glyphOf(ch) ?? G[' ']);
  const pad = 1;
  const w = glyphs.reduce((s, g) => s + g[0].length + 1, 0) - 1 + pad * 2;
  const hgt = 7 + pad * 2 + 1;
  const dots = new Uint8Array(w * hgt);
  let x0 = pad;
  for (const g of glyphs) {
    for (let y = 0; y < 7; y++) for (let x = 0; x < g[y].length; x++) if (g[y][x] === '#') dots[(y + pad) * w + x0 + x] = 1;
    x0 += g[0].length + 1;
  }
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < hgt && dots[y * w + x] === 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = hgt;
  const o = c.getContext('2d')!;
  for (let y = 0; y < hgt; y++)
    for (let x = 0; x < w; x++) {
      if (on(x, y)) continue;
      if (ink.outline && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) {
        o.fillStyle = ink.outline;
        o.fillRect(x, y, 1, 1);
      } else if (ink.shadow && (on(x, y - 1) || (ink.outline && on(x, y - 2)))) {
        o.fillStyle = ink.shadow;
        o.fillRect(x, y, 1, 1);
      }
    }
  for (let y = 0; y < hgt; y++)
    for (let x = 0; x < w; x++)
      if (on(x, y)) {
        o.fillStyle = y - pad < 4 ? ink.top : ink.bottom;
        o.fillRect(x, y, 1, 1);
      }
  cache.set(key, c);
  return c;
}

/** Draw pixel lettering on a canvas. `y` is the middle of the letters; returns the drawn width. */
export function drawPixelType(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale: number, ink: PixelInk = INK.gold, align: 'left' | 'right' | 'center' = 'left'): number {
  const img = pixelType(text, ink);
  // Each dot a whole number of screen pixels when the scale is near one (a slightly
  // shrunk HUD would otherwise drop rows of the letters), placed on the pixel grid.
  const m = ctx.getTransform();
  const flat = m.b === 0 && m.c === 0 && m.a > 0 && m.d > 0;
  const dev = scale * m.a;
  const whole = Math.round(dev);
  const s = flat && whole >= 1 && Math.abs(dev - whole) < 0.25 ? whole / m.a : scale;
  const w = img.width * s;
  const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  let px = Math.round(left - s);
  let py = Math.round(y - 4.5 * s);
  if (flat) {
    px = (Math.round((left - s) * m.a + m.e) - m.e) / m.a;
    py = (Math.round((y - 4.5 * s) * m.d + m.f) - m.f) / m.d;
  }
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, px, py, w, img.height * s);
  ctx.imageSmoothingEnabled = smooth;
  return w;
}

/** One-color lettering with the usual dark outline, for small labels in a given color. */
export function flatInk(color: string): PixelInk {
  return { top: color, bottom: color, outline: '#1a1006', shadow: 'rgba(0,0,0,0.5)' };
}

/** Width (canvas px) `text` takes in pixel lettering at `scale`. */
export function pixelTypeWidth(text: string, scale: number): number {
  const glyphs = [...text].map((ch) => glyphOf(ch) ?? G[' ']);
  return (glyphs.reduce((s, g) => s + g[0].length + 1, 0) - 1) * scale;
}

/**
 * Pixel lettering with two safety nets: text longer than `maxW` is cut short
 * with "…", and text with a character the font lacks falls back to `font`
 * (regular canvas text in `color`). Returns the drawn width.
 */
export function pxText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale: number, ink: PixelInk, align: 'left' | 'right' | 'center' = 'left', maxW = Infinity, font = 'bold 13px monospace', color = ink.bottom): number {
  if (!canPixelType(text)) {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y, maxW === Infinity ? undefined : maxW);
    const w = Math.min(maxW, ctx.measureText(text).width);
    ctx.restore();
    return w;
  }
  let t = text;
  if (pixelTypeWidth(t, scale) > maxW) {
    while (t.length > 1 && pixelTypeWidth(`${t}…`, scale) > maxW) t = t.slice(0, -1).trimEnd();
    t = `${t}…`;
  }
  return drawPixelType(ctx, t.toUpperCase(), x, y, scale, ink, align);
}
