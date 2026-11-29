// HUD: cup states, server, whose turn, miss counter, referee messages, match score.

import type { Theme } from '../theme';
import { drawPixelType } from './pixelFont';
import { pixelFrame } from './frame';
import { allCpu, controllerOf, teamSpots } from '../config';
import { diagonalOf } from '../core/table';
import type { Cup, TeamId } from '../core/types';
import type { Game } from '../game/game';
import type { View } from './renderer';

const teamColor = (theme: Theme, t: TeamId) => (t === 'A' ? theme.colors.teamA : theme.colors.teamB);

/** A pixel-style HUD panel (the shared pixel frame): dark fill, ink outline with notched corners and a colored inner edge. */
export function panel(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, w: number, h: number, border: string, fill: string = theme.colors.hudPanel3d): void {
  pixelFrame(ctx, x, y, w, h, { edge: border, fill, ink: theme.colors.ink });
}

/** Height of the team panels in the top corners. */
const TEAM_H = 100;

/** Touch play (phones, tablets): touch hints instead of keys, and the referee's bar up top, clear of the controls. */
let touchHud = false;
export function setTouchHud(on: boolean): void {
  touchHud = on;
}

/**
 * Mobile mode's layout: a dark column down each side (the touch controls and
 * the team panels live there; the table is drawn between them) and the height
 * of the team panel at the top of each column.
 */
export function mobileLayout(v: { width: number; height: number }): { side: number; top: number } {
  const side = Math.round(Math.max(128, Math.min(230, v.width * 0.2, v.height * 0.62)));
  const top = Math.round(Math.max(96, Math.min(150, v.height * 0.37)));
  return { side, top };
}

export function renderHud(ctx: CanvasRenderingContext2D, theme: Theme, view: View, game: Game): void {
  if (touchHud) return drawMobileHud(ctx, theme, view, game);
  // Short screens (a phone on its side) get a smaller HUD so the table stays in view.
  const k = Math.max(0.58, Math.min(1, view.height / 660));
  if (k < 1) {
    ctx.save();
    ctx.scale(k, k);
    drawHud(ctx, theme, { ...view, width: view.width / k, height: view.height / k }, game);
    ctx.restore();
  } else drawHud(ctx, theme, view, game);
}

/** Mobile mode: the side columns with a compact team panel at the top of each, then the status and the referee's bar over the game in the middle. */
function drawMobileHud(ctx: CanvasRenderingContext2D, theme: Theme, view: View, game: Game): void {
  const c = theme.colors;
  const { side, top } = mobileLayout(view);
  const st = game.engine.peek();
  const pen = st.phase === 'penalty' ? game.penaltyCups()[Math.min(game.penaltyCursor, game.penaltyCups().length - 1)] : undefined;
  for (const team of ['A', 'B'] as TeamId[]) {
    const x = team === 'A' ? 0 : view.width - side;
    // The column: near-black, with a gold inner edge on the side facing the game.
    ctx.fillStyle = '#0e0c0a';
    ctx.fillRect(x, 0, side, view.height);
    ctx.fillStyle = 'rgba(255, 244, 220, 0.03)';
    for (let y = 0; y < view.height; y += 4) ctx.fillRect(x, y, side, 1);
    const ex = team === 'A' ? side - 3 : x;
    ctx.fillStyle = c.ink;
    ctx.fillRect(ex, 0, 3, view.height);
    ctx.fillStyle = c.uiEdge;
    ctx.fillRect(team === 'A' ? side - 5 : x + 3, 0, 2, view.height);
    const cpuTeam = (team === 'B' && game.cfg.players.mode === 'coop') || (game.cfg.players.mode === 'custom' && allCpu(game.cfg, team));
    drawColumnPanel(ctx, theme, game, team, st.cups[team], x + 8, 8, side - 18, top - 14, cpuTeam, pen?.team === team ? pen.id : null, team === 'A' ? 0 : 2);
  }
  // The middle: status and referee's bar, scaled to the screen's height (clear of the pause button in the corner).
  const inset = 52;
  const mid = view.width - side * 2 - inset * 2;
  const k = Math.max(0.6, Math.min(1, view.height / 620, mid / 480));
  ctx.save();
  ctx.translate(side + inset, 0);
  ctx.scale(k, k);
  drawHud(ctx, theme, { ...view, width: mid / k, height: view.height / k }, game, false);
  ctx.restore();
}

/** A team panel sized for a side column: name and cups left on top, the rack from above under them. */
function drawColumnPanel(ctx: CanvasRenderingContext2D, theme: Theme, game: Game, team: TeamId, cups: Cup[], x: number, y: number, w: number, h: number, cpuTeam: boolean, picked: string | null, nudge: number): void {
  const c = theme.colors;
  const col = teamColor(theme, team);
  pixelFrame(ctx, x + nudge, y, w, h, { edge: col, fill: '#16130f', accent: col, ink: c.ink });
  const ink = { top: team === 'A' ? '#ffd9d2' : '#dbe8ff', bottom: col, outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
  const live = cups.filter((k) => k.state !== 'removed');
  const big = w >= 170 ? 2 : 1;
  drawPixelType(ctx, cpuTeam ? 'CPU' : `TEAM ${team}`, x + nudge + 10, y + 14, big, ink, 'left');
  drawPixelType(ctx, String(live.length), x + nudge + w - 10, y + 14, big, { top: '#fffaf0', bottom: '#f3dcae', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' }, 'right');
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  const ry = y + 24 + big * 2;
  ctx.fillRect(x + nudge + 8, ry, w - 16, h - (ry - y) - 8);
  drawRack(ctx, theme, game, team, cups, x + nudge + 8, ry, w - 16, h - (ry - y) - 8, picked);
}

function drawHud(ctx: CanvasRenderingContext2D, theme: Theme, v: View, game: Game, teams = true): void {
  const st = game.engine.peek();
  const c = theme.colors;
  const W = v.width;
  const M = 12; // margin from the screen edge

  // --- Team panels in the top corners: the team, its players, and an overhead diagram of its cups.
  const teamW = teams ? Math.min(270, Math.floor((W - 3 * M) / 2)) : 0;
  const pen = st.phase === 'penalty' ? game.penaltyCups()[Math.min(game.penaltyCursor, game.penaltyCups().length - 1)] : undefined;
  if (teams) for (const team of ['A', 'B'] as TeamId[]) {
    const left = team === 'A';
    const x = left ? M : W - M - teamW;
    const cpuTeam = (team === 'B' && game.cfg.players.mode === 'coop') || (game.cfg.players.mode === 'custom' && allCpu(game.cfg, team));
    drawTeamPanel(ctx, theme, game, team, st.cups[team], x, M, teamW, TEAM_H, cpuTeam, pen?.team === team ? pen.id : null);
  }

  // --- Status pill, top center.
  let status: string;
  switch (st.phase) {
    case 'awaitServe':
      status = `${game.nameOf(st.server)} serves to ${game.nameOf(diagonalOf(st.server))}`;
      break;
    case 'serveInFlight':
    case 'rally': {
      const due = game.activePlayer(st.rally!.target);
      status = st.rally!.cupAtRisk ? `SAVE IT, Team ${st.rally!.target}!` : `${due ? game.nameOf(due) : ''} to hit`;
      break;
    }
    case 'penalty':
      status = st.penalty!.chooser === st.penalty!.team ? `Team ${st.penalty!.team}: pick a cup to lose half` : `Team ${st.penalty!.chooser}: pick which Team ${st.penalty!.team} cup loses half`;
      break;
    case 'gameOver':
      status = `Team ${st.winner} wins the game`;
      break;
  }
  const bits = [`Server ${game.nameOf(st.server)}`, `Misses ${st.missCount}/${game.cfg.serveTableMissLimit}`];
  if (game.cfg.matchFormat === 'bestOf3') bits.push(`Games A ${game.match.wins.A}–${game.match.wins.B} B`);
  if (st.sinkChain && st.sinkChain.length > 1) bits.push(`Chain ${game.nameOf(st.sinkChain.player)} x${st.sinkChain.length}`);
  ctx.font = theme.fonts.title;
  const want = Math.max(ctx.measureText(status).width, 260) + 40;
  // On narrow screens the pill drops below the team panels instead of squeezing between them.
  const narrow = W - 2 * (teamW + M * 2) < Math.min(want, 300);
  const sw = narrow ? Math.min(W - 2 * M, want) : Math.min(W - 2 * (teamW + M * 2), want);
  const sy = narrow && teams ? M + TEAM_H + 10 : M;
  const urgent = st.phase === 'penalty' || !!st.rally?.cupAtRisk;
  panel(ctx, theme, W / 2 - sw / 2, sy, sw, 52, urgent ? c.penaltyCursor : c.uiEdge);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = urgent ? c.penaltyCursor : c.text;
  ctx.fillText(status, W / 2, sy + 18, sw - 16);
  ctx.font = theme.fonts.label;
  ctx.fillStyle = c.textDim;
  ctx.fillText(bits.join('  ·  '), W / 2, sy + 38, sw - 16);

  // --- Bottom bar: the newest referee call, with a one-line hint under it.
  const coop = game.cfg.players.mode === 'coop';
  const hint =
    st.phase === 'gameOver'
      ? ''
      : st.phase === 'penalty'
      ? touchHud
        ? `Team ${st.penalty!.chooser}: tap a cup to pick it`
        : `Team ${st.penalty!.chooser}: aim keys pick a cup, hit key confirms (or click it)`
      : touchHud
        ? st.phase === 'awaitServe'
          ? 'Drag the pad to aim · HIT to toss, HIT again as the rings meet'
          : 'Drag to aim · HIT as the rings meet · keep dragging as you hit for spin'
        : st.phase === 'awaitServe'
          ? 'Aim, then hit to toss · hit again as the rings meet · hold a direction for spin'
          : 'Aim before the ball arrives · hit as the rings meet · hold a direction for spin';
  const newest = game.messages[game.messages.length - 1]?.text ?? '';
  ctx.font = theme.fonts.bar;
  // With touch controls in the bottom corners, the bar sits under the status pill instead.
  const mw = Math.min(touchHud ? W - 2 * M : W - 2 * M, Math.max(ctx.measureText(newest).width, ctx.measureText(hint).width * 0.86) + 48);
  const mh = 46;
  const my = touchHud ? sy + 52 + 8 : v.height - M - mh;
  panel(ctx, theme, W / 2 - mw / 2, my, mw, mh, c.uiEdge);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.text;
  ctx.font = theme.fonts.bar;
  ctx.fillText(newest, W / 2, my + 16, mw - 16);
  ctx.font = theme.fonts.small;
  ctx.fillStyle = st.phase === 'penalty' ? c.penaltyCursor : c.textDim;
  ctx.fillText(hint, W / 2, my + 33, mw - 16);
  // Keys in the bottom corners, when there is room beside the bar.
  if (!touchHud && W - mw > 2 * 230) {
    ctx.font = theme.fonts.label;
    const tag = (text: string, x: number, align: CanvasTextAlign, col: string) => {
      const w = ctx.measureText(text).width + 14;
      const x0 = align === 'left' ? x : x - w;
      panel(ctx, theme, x0, v.height - M - 26, w, 26, col);
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.fillText(text, x0 + w / 2, v.height - M - 13);
    };
    if (game.cfg.players.mode === 'custom') {
      // Only the key sets someone is using.
      const used = (who: 'p1' | 'p2') => (['A', 'B'] as TeamId[]).some((t) => teamSpots(game.cfg).some((sd) => controllerOf(game.cfg, t, sd) === who));
      if (used('p1')) tag('P1: WASD · Space · L-Shift fine', M, 'left', c.teamA);
      if (used('p2')) tag('P2: Arrows · Enter · R-Shift fine', W - M, 'right', c.teamB);
    } else if (coop && game.solo) {
      tag('You: WASD or arrows · Space or Enter · Shift: fine aim', M, 'left', c.teamA);
      tag('CPU', W - M, 'right', c.teamB);
    } else {
      tag(coop ? 'Left teammate: WASD · Space · L-Shift fine' : 'Team A: WASD · Space · L-Shift fine', M, 'left', c.teamA);
      tag(coop ? 'Right teammate: Arrows · Enter · R-Shift fine' : 'Team B: Arrows · Enter · R-Shift fine', W - M, 'right', c.teamB);
    }
  }
}

/**
 * A team's corner panel: its name and cups left in pixel lettering, who's
 * playing, and the rack seen from above (the way it sits on the table, the
 * point toward the middle). Each cup reads at a glance whatever cup or drink
 * is in use: a full cup is a solid disc, a cup down to half is a ring filled
 * halfway, and a cup that's gone is a faint dotted outline.
 */
function drawTeamPanel(ctx: CanvasRenderingContext2D, theme: Theme, game: Game, team: TeamId, cups: Cup[], x: number, y: number, w: number, h: number, cpuTeam: boolean, picked: string | null): void {
  const c = theme.colors;
  const col = teamColor(theme, team);
  const left = team === 'A';
  pixelFrame(ctx, x, y, w, h, { edge: col, fill: c.hudPanel3d, accent: col, ink: c.ink });
  // The diagram sits on the outer side, the words toward the middle of the screen.
  const dw = 100;
  const dx = left ? x + 8 : x + w - 8 - dw;
  const dy = y + 8;
  const dh = h - 18;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(dx, dy, dw, dh);
  drawRack(ctx, theme, game, team, cups, dx, dy, dw, dh, picked);
  // Words.
  const tx = left ? dx + dw + 10 : dx - 10;
  const room = w - dw - 26;
  const align = left ? 'left' : 'right';
  const ink = { top: team === 'A' ? '#ffd9d2' : '#dbe8ff', bottom: col, outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
  drawPixelType(ctx, cpuTeam ? 'CPU' : `TEAM ${team}`, tx, y + 20, 2, ink, align);
  const live = cups.filter((k) => k.state !== 'removed');
  const half = live.filter((k) => k.state === 'half').length;
  // Cups left, big.
  const big = drawPixelType(ctx, String(live.length), tx, y + 47, 3, { top: '#fffaf0', bottom: '#f3dcae', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' }, align);
  ctx.font = theme.fonts.label;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.fillStyle = c.textDim;
  const nx = left ? tx + big + 6 : tx - big - 6;
  ctx.fillText(live.length === 1 ? 'cup left' : 'cups left', nx, y + 42, room - big - 6);
  if (half) {
    ctx.fillStyle = c.gold;
    ctx.fillText(`${half} at half`, nx, y + 55, room - big - 6);
  }
  const names = game.teamLine(team);
  if (names) {
    ctx.fillStyle = c.textDim;
    ctx.fillText(names, tx, y + h - 16, room);
  }
}

/** One pixel per dot, scaled up by 2: the overhead rack. */
function drawRack(ctx: CanvasRenderingContext2D, theme: Theme, game: Game, team: TeamId, cups: Cup[], x: number, y: number, w: number, h: number, picked: string | null): void {
  const c = theme.colors;
  const cfg = game.cfg;
  if (!cups.length) return;
  const PX = 2;
  const cw = Math.floor(w / PX);
  const chh = Math.floor(h / PX);
  // Fit the rack: table x runs across (Team A's back row on the left, as on the table), y down.
  const xs = cups.map((k) => k.x);
  const ys = cups.map((k) => k.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const d = cfg.cups.diameter;
  const scale = Math.min((cw - 2) / (maxX - minX + d), (chh - 2) / (maxY - minY + d));
  const r = Math.max(2, Math.floor((d * scale) / 2) - 0.5);
  const ox = cw / 2 - ((minX + maxX) / 2) * scale;
  const oy = chh / 2 - ((minY + maxY) / 2) * scale;
  const fill = team === 'A' ? c.cupTeamA : c.cupTeamB;
  const bright = teamColor(theme, team);
  const flashOn = Math.floor(game.time * 6) % 2 === 0;
  const recent = new Set(game.cupFx.filter((f) => f.team === team && game.time - f.time < 0.9).map((f) => f.cupId));
  const dot = (px: number, py: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x + px * PX, y + py * PX, PX, PX);
  };
  for (const cup of cups) {
    const cx = Math.round(ox + cup.x * scale);
    const cy = Math.round(oy + cup.y * scale);
    const flash = recent.has(cup.id) && flashOn;
    for (let j = -Math.ceil(r); j <= Math.ceil(r); j++)
      for (let i = -Math.ceil(r); i <= Math.ceil(r); i++) {
        const dd = Math.hypot(i, j);
        if (dd > r + 0.35) continue;
        const rim = dd > r - 1.1;
        const px = cx + i;
        const py = cy + j;
        if (cup.state === 'removed') {
          // Gone: every other rim dot, faint.
          if (rim && (i + j) % 2 === 0) dot(px, py, 'rgba(255, 244, 220, 0.22)');
        } else if (cup.state === 'half') {
          // Down to half: a bright ring with the lower half filled.
          if (rim) dot(px, py, flash ? '#ffffff' : bright);
          else if (j > 0) dot(px, py, fill);
          else dot(px, py, 'rgba(0,0,0,0.55)');
        } else {
          // Full: solid, with a light glint top-left.
          if (rim) dot(px, py, flash ? '#ffffff' : bright);
          else dot(px, py, i < 0 && j < 0 && dd > r * 0.35 && dd < r - 0.6 ? 'rgba(255,255,255,0.75)' : fill);
        }
      }
    if (picked === cup.id && flashOn) {
      ctx.strokeStyle = c.penaltyCursor;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + (cx - r - 1.5) * PX, y + (cy - r - 1.5) * PX, (2 * r + 3) * PX, (2 * r + 3) * PX);
    }
  }
}
