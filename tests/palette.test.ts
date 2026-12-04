import { describe, expect, it } from 'vitest';
import { PALETTE, RAMPS } from '../src/render/palette';
import { theme } from '../src/theme';

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const near = (h: string) => {
  const [r, g, b] = hex(h);
  return Math.min(...PALETTE.map((c) => (r - c[0]) ** 2 * 2 + (g - c[1]) ** 2 * 4 + (b - c[2]) ** 2 * 3));
};

describe('shared palette', () => {
  it('is a set of valid colors that fits the pixel pass (under 256 entries)', () => {
    for (const ramp of Object.values(RAMPS)) for (const c of ramp) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(PALETTE.length).toBeLessThan(256);
  });
  it('holds the UI and HUD colors', () => {
    const ui = ['text', 'textDim', 'gold', 'teal', 'coral', 'ink', 'good', 'bad', 'teamA', 'teamB', 'activeRing', 'button', 'buttonActive', 'picked'] as const;
    for (const k of ui) expect(near(theme.colors[k]), k).toBeLessThan(300);
  });
});
