// Draws the app icons (public/icons/*.png) from scripts/icons with the game's renderers.
// Run: node scripts/make-icons.cjs   (needs Playwright with Chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// The framing: from behind Team A's rack, looking down at the tree.
const SHOT = { px: 128, elev: 52, dist: 1.0, fov: 30 };
// Maskable icons are cropped to a circle, so the rack sits further back.
const MASK = { ...SHOT, dist: 1.25 };
const OUT = path.join(__dirname, '..', 'public', 'icons');
const ICONS = [
  ['icon-512', 512, SHOT, true],
  ['icon-192', 192, SHOT, true],
  ['apple-touch-icon', 180, SHOT, false],
  ['maskable-512', 512, MASK, false],
  ['favicon-32', 32, { ...SHOT, dist: 0.85 }, true],
];

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(__dirname, '..'), server: { port: 5199, strictPort: true }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto('http://localhost:5199/scripts/icons/index.html');
    await page.waitForFunction(() => !!window.__icons);
    const only = process.argv[2];
    for (const [name, size, shot, round] of ICONS) {
      const data = await page.evaluate(({ size, shot, round }) => window.__icons.icon(size, shot, round), { size, shot, round });
      const file = only ? path.join(only, `${name}.png`) : path.join(OUT, `${name}.png`);
      fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      console.log('wrote', file);
    }
  } finally {
    await browser.close();
    await server.close();
  }
})();
