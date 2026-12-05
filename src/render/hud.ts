// HUD: cup states, server, whose turn, miss counter, referee messages, match score.

import type { Theme } from '../theme';
import { canPixelType, drawPixelType, flatInk, INK, pixelTypeWidth, pxText } from './pixelFont';
import { pixelFrame } from './frame';
import { drawTensionBar } from './tension';
import { addHudBox, alphaOverPlayers, resetHudBoxes } from './overlap';
import { controlRects } from '../input/touch';
import { allCpu, controllerOf, teamSpots } from '../config';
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
  // Slim columns (about 18% of the width each), so the game gets most of the screen.
  const side = Math.round(Math.max(124, Math.min(210, v.width * 0.178, v.height * 0.56)));
  const top = Math.round(Math.max(118, Math.min(180, v.height * 0.46)));
  return { side, top };
}

/** Letter size for the referee's note (bigger in the phone layout, where the HUD is drawn shrunk). */
let noteScale = 1;

/** Online: the team this device plays, the opponent's name, and the link's round trip in ms (null until measured). */
export interface OnlineHud {
  me: TeamId;
  name: string;
  ping: number | null;
}
let onlineHud: OnlineHud | null = null;
/** Set each frame (null off line): the opponent's corner then shows their name and the ping. */
export function setOnlineHud(o: OnlineHud | null): void {
  onlineHud = o;
}
const pingColor = (theme: Theme, ms: number | null) => (ms === null ? theme.colors.textDim : ms < 120 ? theme.colors.good : ms < 250 ? theme.colors.gold : theme.colors.bad);
const pingText = (ms: number | null, long: boolean) => (ms === null ? (long ? 'PING --' : '--') : `${long ? 'PING ' : ''}${Math.round(ms)} MS`);
const textWidth = (ctx: CanvasRenderingContext2D, t: string) => (canPixelType(t) ? pixelTypeWidth(t, 1) : ctx.measureText(t).width);

/**
 * The connection's ping beside a name: [name] [signal dot] [PING 80 MS], fitted to `w` (the name
 * gives way first). Drawn centered on (cx, cy).
 */
function pingLine(ctx: CanvasRenderingContext2D, theme: Theme, name: string, ms: number | null, cx: number, cy: number, w: number, col: string): void {
  ctx.font = theme.fonts.label;
  let p = pingText(ms, true);
  if (textWidth(ctx, p) + 60 > w) p = pingText(ms, false);
  const pw = textWidth(ctx, p);
  const nameW = Math.max(0, Math.min(textWidth(ctx, name), w - pw - 19));
  const total = nameW + (nameW ? 8 : 0) + 11 + pw;
  let x = Math.round(cx - total / 2);
  if (nameW) {
    pxText(ctx, name, x, cy, 1, flatInk(col), 'left', nameW, theme.fonts.label, col);
    x += nameW + 8;
  }
  ctx.fillStyle = theme.colors.ink;
  ctx.fillRect(x - 1, Math.round(cy) - 4, 8, 8);
  ctx.fillStyle = pingColor(theme, ms);
  ctx.fillRect(x, Math.round(cy) - 3, 6, 6);
  pxText(ctx, p, x + 11, cy, 1, INK.dim, 'left');
}

export function renderHud(ctx: CanvasRenderingContext2D, theme: Theme, view: View, game: Game): void {
  resetHudBoxes();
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
    const left = team === 'A';
    const x = left ? 0 : view.width - side;
    // The column: dark wood planks, like the basement's walls, with a gold-trimmed edge facing the game.
    ctx.drawImage(planks(side, view.height, left), x, 0);
    const ex = left ? side - 4 : x;
    ctx.fillStyle = c.ink;
    ctx.fillRect(ex, 0, 4, view.height);
    ctx.fillStyle = '#c8902a';
    ctx.fillRect(left ? side - 6 : x + 4, 0, 2, view.height);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.fillRect(left ? side - 7 : x + 6, 0, 1, view.height);
    const cpuTeam = (team === 'B' && game.cfg.players.mode === 'coop') || (game.cfg.players.mode === 'custom' && allCpu(game.cfg, team));
    const px = x + (left ? 8 : 10);
    const pw = side - 18;
    drawColumnPanel(ctx, theme, game, team, st.cups[team], px, 8, pw, top - 14, cpuTeam, pen?.team === team ? pen.id : null);
    // In the free space under the panel: who's playing for this team (online, the opponent's
    // plate also carries the connection's ping).
    const free = freeBelowPanel(view, team);
    const names = game.teamLine(team);
    if (names && free.h >= 22) {
      const ny = free.y + Math.min(free.h, 40) / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(px + 4, ny - 10, pw - 8, 20);
      if (onlineHud && onlineHud.me !== team) pingLine(ctx, theme, names, onlineHud.ping, px + pw / 2, ny, pw - 16, c.textDim);
      else pxText(ctx, names, px + pw / 2, ny, 1, INK.dim, 'center', pw - 16, theme.fonts.label, c.textDim);
    }
  }
  // The middle: only the referee's latest call (it fades), scaled to the screen.
  const inset = 52;
  const mid = view.width - side * 2 - inset * 2;
  const k = Math.max(0.6, Math.min(1, view.height / 620, mid / 480));
  ctx.save();
  ctx.translate(side + inset, 0);
  ctx.scale(k, k);
  // Shrunk this much, the referee's note gets double-size letters (when they fit).
  noteScale = k < 0.8 ? 2 : 1;
  drawHud(ctx, theme, { ...view, width: mid / k, height: view.height / k }, game, false, false);
  noteScale = 1;
  ctx.restore();
}

/** The space between a column's team panel and its controls (CSS px), for the names plate. */
function freeBelowPanel(view: View, team: TeamId): { y: number; h: number } {
  const ml = mobileLayout(view);
  const r = controlRects({ ...ml, width: view.width, height: view.height, leftHanded: leftHandedHud });
  const aimSide = (team === 'A') !== leftHandedHud;
  const topOfControls = aimSide ? r.pad.y : r.hit.y;
  return { y: ml.top, h: topOfControls - ml.top - 6 };
}
let leftHandedHud = false;
export function setHudLeftHanded(on: boolean): void {
  leftHandedHud = on;
}

/** Dark vertical planks with a little grain, cached by size. */
const plankCache = new Map<string, HTMLCanvasElement>();
function planks(w: number, h: number, left: boolean): HTMLCanvasElement {
  const key = `${w}x${h}:${left}`;
  const hit = plankCache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  const o = cv.getContext('2d')!;
  const tones = ['#2e2014', '#352518', '#2a1d12', '#322316'];
  const pw = 16;
  let seed = left ? 7 : 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let x = 0, i = 0; x < cv.width; x += pw, i++) {
    o.fillStyle = tones[i % tones.length];
    o.fillRect(x, 0, pw, cv.height);
    o.fillStyle = 'rgba(0,0,0,0.45)';
    o.fillRect(x, 0, 2, cv.height);
    o.fillStyle = 'rgba(255, 220, 160, 0.035)';
    o.fillRect(x + 2, 0, 1, cv.height);
    // Grain streaks and the odd knot.
    for (let k = 0; k < cv.height / 18; k++) {
      const gy = Math.floor(rnd() * cv.height);
      o.fillStyle = rnd() < 0.5 ? 'rgba(255, 220, 160, 0.04)' : 'rgba(0,0,0,0.25)';
      o.fillRect(x + 4 + Math.floor(rnd() * (pw - 8)), gy, 2, 6 + Math.floor(rnd() * 14));
    }
    if (rnd() < 0.5) {
      o.fillStyle = 'rgba(0,0,0,0.35)';
      o.fillRect(x + 5 + Math.floor(rnd() * 6), Math.floor(rnd() * cv.height), 4, 4);
    }
    // Plank ends.
    const cut = Math.floor(rnd() * cv.height);
    o.fillStyle = 'rgba(0,0,0,0.5)';
    o.fillRect(x, cut, pw, 2);
  }
  // Darker toward the outer edge, so the controls and the panel stand out.
  // (In hard bands, pixel style.)
  const N = 5;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    o.fillStyle = `rgba(13,10,8,${(left ? 0.5 - 0.38 * k : 0.12 + 0.38 * k).toFixed(3)})`;
    const x0 = Math.round((cv.width * i) / N);
    o.fillRect(x0, 0, Math.round((cv.width * (i + 1)) / N) - x0, cv.height);
  }
  plankCache.set(key, cv);
  return cv;
}

/** What a team is doing right now, for its column's lamp: the words, and whether it's that team's move. */
function teamState(game: Game, team: TeamId): { text: string; active: boolean; urgent?: boolean } {
  const st = game.engine.peek();
  switch (st.phase) {
    case 'awaitServe':
      return st.server.team === team ? { text: game.solo ? 'SERVE' : `${game.nameOf(st.server)} serves`, active: true } : { text: 'Wait', active: false };
    case 'serveInFlight':
    case 'rally': {
      const r = st.rally!;
      if (r.target !== team) return { text: 'Wait', active: false };
      if (r.cupAtRisk) return { text: 'SAVE IT!', active: true, urgent: true };
      const due = game.activePlayer(team);
      return { text: game.solo || !due ? 'TO HIT' : `${game.nameOf(due)} hits`, active: true };
    }
    case 'penalty':
      return st.penalty!.chooser === team ? { text: 'Pick a cup', active: true, urgent: true } : { text: 'Wait', active: false };
    case 'gameOver':
      return st.winner === team ? { text: 'WINS!', active: true } : { text: 'Game over', active: false };
  }
}

/** A team panel sized for a side column: name and cups left, the rack from above, and a lamp saying what the team's doing. */
function drawColumnPanel(ctx: CanvasRenderingContext2D, theme: Theme, game: Game, team: TeamId, cups: Cup[], x: number, y: number, w: number, h: number, cpuTeam: boolean, picked: string | null): void {
  const c = theme.colors;
  const col = teamColor(theme, team);
  pixelFrame(ctx, x, y, w, h, { edge: col, fill: '#16130f', accent: col, ink: c.ink });
  const ink = { top: team === 'A' ? '#ffd9d2' : '#dbe8ff', bottom: col, outline: c.ink, shadow: 'rgba(0,0,0,0.6)' };
  const live = cups.filter((k) => k.state !== 'removed');
  const big = w >= 170 ? 2 : 1;
  drawPixelType(ctx, cpuTeam ? 'CPU' : `TEAM ${team}`, x + 10, y + 14, big, ink, 'left');
  drawPixelType(ctx, String(live.length), x + w - 10, y + 14, big + (w >= 140 ? 1 : 0), { top: '#fffaf0', bottom: '#f3dcae', outline: c.ink, shadow: 'rgba(0,0,0,0.6)' }, 'right');
  // The lamp strip along the bottom.
  const lampH = 22;
  const ly = y + h - lampH - 6;
  const s = teamState(game, team);
  const blink = s.urgent && Math.floor(game.time * 4) % 2 === 0;
  ctx.fillStyle = s.active ? (s.urgent ? (blink ? '#5a2a10' : '#3a1c0c') : '#3a3018') : 'rgba(0,0,0,0.45)';
  ctx.fillRect(x + 6, ly, w - 12, lampH);
  // The lamp itself: lit gold when it's this team's move.
  const lx = x + 12;
  ctx.fillStyle = c.ink;
  ctx.fillRect(lx, ly + 5, 12, 12);
  ctx.fillStyle = s.active ? (s.urgent ? '#ff8a6b' : '#ffd166') : '#3a332a';
  ctx.fillRect(lx + 2, ly + 7, 8, 8);
  if (s.active) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(lx + 3, ly + 8, 3, 2);
  }
  pxText(ctx, s.text, lx + 18, ly + lampH / 2, 1, s.active ? (s.urgent ? INK.coral : INK.gold) : INK.dim, 'left', w - 44);
  // The rack fills the middle.
  const ry = y + 24 + big * 2;
  const rh = ly - ry - 6;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + 8, ry, w - 16, rh);
  drawRack(ctx, theme, game, team, cups, x + 8, ry, w - 16, rh, picked);
}

function drawHud(ctx: CanvasRenderingContext2D, theme: Theme, v: View, game: Game, teams = true, strip = true): void {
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
    addHudBox(ctx, x, M, teamW, TEAM_H);
  }

  // --- Rally tension at the top: the flame bar and the rally's hit count (no words), with small
  // chips under it (misses, games, a sink chain). It replaced the whose-turn strip.
  let stripBottom = M;
  {
    const room = W - 2 * (teamW + M * 2);
    const bw = Math.max(200, Math.min(380, teams ? room : W - 2 * M));
    // Too narrow between the team panels: it drops below them.
    const by = teams && room < 220 ? M + TEAM_H + 8 : M;
    // Over a player (mostly on phones), the bar fades so they stay visible.
    ctx.save();
    ctx.globalAlpha *= alphaOverPlayers(ctx, W / 2 - bw / 2, by, bw, 50);
    stripBottom = drawTensionBar(ctx, game, W / 2, by, bw);
    ctx.restore();
    addHudBox(ctx, W / 2 - bw / 2, by, bw, stripBottom - by);
    if (strip) {
      const chips: string[] = [];
      if (st.missCount) chips.push(`MISS ${st.missCount}/${game.cfg.serveTableMissLimit}`);
      if (game.cfg.matchFormat === 'bestOf3') chips.push(`GAMES ${game.match.wins.A}-${game.match.wins.B}`);
      if (st.sinkChain && st.sinkChain.length > 1) chips.push(`CHAIN X${st.sinkChain.length}`);
      if (chips.length) {
        const ws = chips.map((t) => pixelTypeWidth(t, 1) + 14);
        let cx = W / 2 - (ws.reduce((a, b) => a + b, 0) + 8 * (chips.length - 1)) / 2;
        const cy = stripBottom + 4;
        chips.forEach((t, k) => {
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(cx, cy, ws[k], 14);
          pxText(ctx, t, cx + ws[k] / 2 + 1, cy + 7, 1, INK.dim, 'center');
          cx += ws[k] + 8;
        });
        stripBottom = cy + 14;
      }
    }
  }

  // --- The referee's latest call: a small note under the strip that fades after a few seconds.
  // During a penalty pick it stays, saying how to pick.
  const msg = game.messages[game.messages.length - 1];
  const age = msg ? game.time - msg.time : Infinity;
  const life = 3.2;
  const how = touchHud ? 'tap a cup to pick it' : 'aim keys pick a cup, hit key confirms (or click it)';
  const chooser = st.penalty?.chooser;
  // Online it's you or them (the other device does their picking).
  const penaltyHint = st.phase === 'penalty' && chooser ? (onlineHud ? (chooser === onlineHud.me ? `Your pick: ${how}` : `${onlineHud.name} is picking a cup`) : `Team ${chooser}: ${how}`) : '';
  // Routine calls (a good serve) aren't shown: the rule calls are.
  const note = penaltyHint || (msg && age < life && msg.kind !== 'goodServe' ? msg.text : '');
  if (note) {
    ctx.font = theme.fonts.label;
    const ns = canPixelType(note) && pixelTypeWidth(note, noteScale) + 26 <= W - 2 * M ? noteScale : 1;
    const nw = Math.min(W - 2 * M, (canPixelType(note) ? pixelTypeWidth(note, ns) : ctx.measureText(note).width) + 26);
    const nh = 17 + 7 * ns;
    const ny = stripBottom + 6;
    ctx.save();
    if (!penaltyHint) ctx.globalAlpha *= Math.min(1, (life - age) / 0.5, age / 0.12);
    ctx.globalAlpha *= alphaOverPlayers(ctx, W / 2 - nw / 2, ny, nw, nh);
    // Only while it is mostly visible do the tags below step out of its way.
    if (penaltyHint || (age > 0.05 && age < life - 0.25)) addHudBox(ctx, W / 2 - nw / 2, ny, nw, nh, true);
    pixelFrame(ctx, W / 2 - nw / 2, ny, nw, nh, { edge: penaltyHint ? c.penaltyCursor : 'rgba(92, 77, 40, 0.8)', fill: 'rgba(10, 9, 8, 0.78)', ink: c.ink });
    const col = penaltyHint ? c.penaltyCursor : c.text;
    pxText(ctx, note, W / 2, ny + nh / 2, ns, flatInk(col), 'center', nw - 16, theme.fonts.label, col);
    ctx.restore();
  }
  const coop = game.cfg.players.mode === 'coop';
  ctx.font = theme.fonts.label;
  const tag = (text: string, x: number, align: CanvasTextAlign, col: string) => {
    const w = (canPixelType(text) ? pixelTypeWidth(text, 1) : ctx.measureText(text).width) + 16;
    const x0 = align === 'left' ? x : x - w;
    panel(ctx, theme, x0, v.height - M - 26, w, 26, col);
    pxText(ctx, text, x0 + w / 2, v.height - M - 13, 1, flatInk(col), 'center', w - 8, theme.fonts.label, col);
  };
  if (!touchHud && onlineHud) {
    // Online: the opponent's corner names them, with the ping (always: it's short); this player's
    // corner has their keys (either set works), when they fit beside it.
    const opp: TeamId = onlineHud.me === 'A' ? 'B' : 'A';
    const oppLeft = opp === 'A';
    const name = onlineHud.name.slice(0, 20);
    const pw = Math.min(W - 2 * M, Math.max(150, textWidth(ctx, name) + textWidth(ctx, pingText(onlineHud.ping, true)) + 40));
    const x0 = oppLeft ? M : W - M - pw;
    const col = teamColor(theme, opp);
    panel(ctx, theme, x0, v.height - M - 26, pw, 26, col);
    pingLine(ctx, theme, name, onlineHud.ping, x0 + pw / 2, v.height - M - 13, pw - 16, col);
    const keys = 'You: WASD or arrows · Space or Enter · Shift: fine aim';
    if (textWidth(ctx, keys) + 16 + pw + 3 * M <= W) tag(keys, oppLeft ? W - M : M, oppLeft ? 'right' : 'left', teamColor(theme, onlineHud.me));
  } else if (!touchHud && W > 2 * 230) {
    // Keys in the bottom corners, when there is room beside the bar.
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
  const nx = left ? tx + big + 6 : tx - big - 6;
  pxText(ctx, live.length === 1 ? 'cup left' : 'cups left', nx, y + 42, 1, INK.dim, align, room - big - 6, theme.fonts.label, c.textDim);
  if (half) pxText(ctx, `${half} at half`, nx, y + 55, 1, flatInk(c.gold), align, room - big - 6, theme.fonts.label, c.gold);
  const names = game.teamLine(team);
  if (names) pxText(ctx, names, tx, y + h - 16, 1, INK.dim, align, room, theme.fonts.label, c.textDim);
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

/** Whose turn it is, in a few words. */
export function shortStatus(game: Game): string {
  const st = game.engine.peek();
  switch (st.phase) {
    case 'awaitServe':
      return `${game.nameOf(st.server)} serves`;
    case 'serveInFlight':
    case 'rally': {
      if (st.rally!.cupAtRisk) return `Save it, Team ${st.rally!.target}!`;
      const due = game.activePlayer(st.rally!.target);
      return due ? `${game.nameOf(due)} to hit` : `Team ${st.rally!.target} to hit`;
    }
    case 'penalty':
      return `Team ${st.penalty!.chooser} picks a cup`;
    case 'gameOver':
      return `Team ${st.winner} wins`;
  }
}
