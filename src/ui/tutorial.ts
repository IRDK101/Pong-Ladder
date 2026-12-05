// The career's tutorial match: before the first ladder match, a slow practice
// game against Coach with a tip on screen for whatever is happening (serving,
// aiming, timing a hit, saving a cup, spin, the flame bar). The tips follow the
// game's state, so they always match what the player has to do next.

import type { Game } from '../game/game';
import { MEDAL_LABELS, MEDALS, medalFor, type Drill, type DrillTally } from '../progress/drills';
import { pixelFrame } from '../render/frame';
import { drawPixelType, INK, pxText } from '../render/pixelFont';
import { alphaOverPlayers } from '../render/overlap';

/** The tip for this moment (`touch`: say pad and HIT instead of keys). */
export function tutorialTip(game: Game, touch: boolean): string {
  const st = game.engine.peek();
  const aimKeys = touch ? 'drag the AIM pad' : 'use WASD';
  const hit = touch ? 'HIT' : 'Space';
  switch (st.phase) {
    case 'awaitServe':
      if (st.server.team === 'A') return `Your serve! ${aimKeys[0].toUpperCase()}${aimKeys.slice(1)} to aim at the far diagonal quarter, press ${hit} to toss, then ${hit} again as the rings meet.`;
      return 'Coach serves. Get ready: the ball will bounce on your side first.';
    case 'serveInFlight':
    case 'rally': {
      const r = st.rally!;
      if (r.target === 'A' && r.cupAtRisk) return `SAVE IT! The ball hit your cup: hit it back with ${hit} before it bounces twice.`;
      if (r.target === 'A') return `Ball coming! After it bounces on your side, press ${hit} when the colored ring closes on the white one. Green means perfect.`;
      // While the ball is going away, a few things to learn, one at a time.
      const tips = [
        `Aim before it comes back: put the marker right over a cup to sink it (${aimKeys}).`,
        'Hold a direction as you hit to add spin: forward is topspin, back is backspin, sideways curves it.',
        'The flame bar at the top heats up in long rallies: the ball gets faster and timing gets tighter.',
        'Early hits land short and late ones long. The better the timing, the more accurate the shot.',
      ];
      return tips[Math.floor(game.time / 6) % tips.length];
    }
    case 'penalty':
      return st.penalty!.chooser === 'A' ? 'A penalty: pick which of their cups loses half (aim to choose, then hit).' : 'Coach picks one of your cups to lose half.';
    case 'gameOver':
      return st.winner === 'A' ? 'You won the tutorial! The Road to Masters starts now.' : 'Good practice! The Road to Masters starts now.';
  }
}

/** Coach's tip box, low in the middle of the screen (it fades where it would cover a player). */
export function drawTutorialTip(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, mobile: boolean): void {
  const bw = Math.min(w - 40, mobile ? 520 : 640);
  const bh = mobile ? 52 : 64;
  const x = Math.round(w / 2 - bw / 2);
  const y = Math.round(h - bh - (mobile ? 12 : 56));
  ctx.save();
  ctx.globalAlpha *= alphaOverPlayers(ctx, x, y, bw, bh, 0.55);
  pixelFrame(ctx, x, y, bw, bh, { edge: '#4fd6c4', fill: 'rgba(10, 24, 24, 0.9)', accent: '#4fd6c4', ink: '#0d0a08' });
  drawPixelType(ctx, 'COACH', x + 14, y + 12, 1, INK.teal);
  // The tip, wrapped onto up to two lines.
  ctx.font = mobile ? '16px "Jersey 10", "Pixelify Sans", monospace' : '19px "Jersey 10", "Pixelify Sans", monospace';
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const wd of words) {
    const t = cur ? `${cur} ${wd}` : wd;
    if (ctx.measureText(t).width > bw - 90 && cur) {
      lines.push(cur);
      cur = wd;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  ctx.fillStyle = '#f6efdc';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const lh = mobile ? 15 : 19;
  const top = y + bh / 2 - ((Math.min(2, lines.length) - 1) * lh) / 2;
  lines.slice(0, 2).forEach((ln, i) => ctx.fillText(ln, x + 76, top + i * lh));
  pxText(ctx, mobile ? 'pause to skip' : 'Esc: pause to skip', x + bw - 10, y + bh - 9, 1, INK.dim, 'right');
  ctx.restore();
}

/**
 * A training drill's panel at the bottom of the screen: the drill, the chances used,
 * the score, and the medal it's on course for (with what the next one needs).
 */
export function drawDrillPanel(ctx: CanvasRenderingContext2D, w: number, h: number, d: Drill, t: DrillTally, mobile: boolean): void {
  const bw = Math.min(w - 40, mobile ? 420 : 520);
  const bh = mobile ? 44 : 52;
  const x = Math.round(w / 2 - bw / 2);
  const y = Math.round(h - bh - (mobile ? 12 : 56));
  ctx.save();
  ctx.globalAlpha *= alphaOverPlayers(ctx, x, y, bw, bh, 0.55);
  pixelFrame(ctx, x, y, bw, bh, { edge: '#ffd166', fill: 'rgba(24, 18, 8, 0.9)', accent: '#ffd166', ink: '#0d0a08' });
  const mid = y + bh / 2;
  drawPixelType(ctx, d.name.toUpperCase(), x + 14, mid, mobile ? 1 : 2, INK.gold);
  const medal = medalFor(d, t.score);
  const next = MEDALS.find((m) => t.score < d.medals[m]);
  const goal = next ? `${MEDAL_LABELS[next]} at ${d.medals[next]}` : 'Gold!';
  pxText(ctx, `${Math.min(t.chances, d.chances)} / ${d.chances}`, x + bw * 0.5, mid - (mobile ? 6 : 8), 1, INK.dim, 'center');
  pxText(ctx, d.id === 'saves' ? 'CUP HITS' : d.id === 'spin' ? 'BALLS' : 'SHOTS', x + bw * 0.5, mid + (mobile ? 7 : 9), 1, INK.dim, 'center');
  pxText(ctx, `${t.score} PTS`, x + bw - 14, mid - (mobile ? 6 : 8), mobile ? 1 : 2, medal ? INK.gold : INK.cream, 'right');
  pxText(ctx, goal, x + bw - 14, mid + (mobile ? 8 : 11), 1, INK.dim, 'right');
  ctx.restore();
}
