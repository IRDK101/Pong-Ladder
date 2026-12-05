// App shell: menu → (draft) → match (one or more games) → win screen. Owns the DOM.

import { allCpu, anyCpu, applyMoon, clockRate, controllerOf, makeConfig, PARTNER_CONTROL, teamSpots, type Controller, type GameConfig, type TableDesign } from './config';
import { tableArt } from './render/basement3d';
import { gameStats, sumStats, type GameStats } from './game/stats';
import { composeBase, composeSprite, PART_OPTIONS, randomParts } from './core/sprite';
import { theme } from './theme';
import type { TeamId } from './core/types';
import { Game, idleInput, POSITIONS, type Roster, type TeamInput } from './game/game';
import { CpuController, type Difficulty } from './game/ai';
import { coopInput, leadSide } from './game/controllers';
import { cameraFrame, teamCamera } from './render/camera';
import { setPixelGrid } from './render/frame';
import { canPixelType, flatInk, INK, pixelTypeWidth, pxText } from './render/pixelFont';
import { pickCup3D, renderGame3D, setSceneInset } from './render/renderer3d';
import { isTyping, Keyboard } from './input/keyboard';
import { isTouchDevice, TouchControls } from './input/touch';
import { makeView, type View } from './render/renderer';
import { mobileLayout, renderHud, setHudLeftHanded, setOnlineHud, setTouchHud } from './render/hud';
import { setCameraZoom } from './render/camera';
import { RulesScreen } from './ui/rules';
import { CareerScreens } from './ui/career';
import { applyCareerResult, bossRung, careerChapters, careerCharacter, careerLadder, careerLevel, careerLineup, careerUnlocked, chapterOf, isBoss, newCareer, nextRung, nextUnlock, opponentCharacter, pointsLeft, POINTS_PER_LEVEL, rungBeaten, withLook, type Chapter, type ChapterReward, type Rung } from './progress/career';
import { applyDrillResult, drillById, drillTally, DRILLS, medalFor, type DrillId, type DrillTally } from './progress/drills';
import { HELP, SETTINGS, SPEED_MID, SPEED_STEPS, speedStepOf, Menu, drawEndScreen, drawHelp, drawMenu, menuLayout, rowRect, type MenuAction, type MenuExtras, type MenuKind } from './ui/menu';
import { playerLevel } from './progress/unlocks';
import { characterSprite } from './core/sprite';
import { setSideCast } from './render/sideGames';
import { AppStore, memoryStore, newMatchRecord, type KeyValueStore, type MatchRecord } from './data/storage';
import { h, injectStyles, Overlay } from './ui/dom';
import { CharactersScreen } from './ui/characters';
import { PrematchFlow, quickRoster } from './ui/prematch';
import { newCharacter } from './core/character';
import { Account } from './data/shared';
import { CollectionScreen } from './ui/collection';
import { LeaderboardScreen, ModeratorScreen, ProfileScreen } from './ui/profile';
import { OnlineScreen, type OnlineStart } from './ui/online';
import { MatchLink, type MatchSettings } from './net/online';
import { matchXp } from './progress/unlocks';
import { participantFrom } from './ui/prematch';
import { ProfileEditor } from './ui/profileEdit';
import { cleanCupLook, CUP_STYLES, cupLook, DRINKS, setCupLook } from './render/cups';
import { GameSounds, MUSIC_LEVELS, playMusic, setMusicLevel, setVolume, sfx, stopMusic, unlockAudio, VOLUMES } from './audio';
import { setAccess, systemReducedMotion } from './access';
import { Replay } from './game/replay';
import { cleanDailyBest, dailyLine, dailyOpponent, dailyScore, dailySetup, dayKey, nextDailyBest, type DailyBest } from './progress/daily';
import { AIM_PACE, cleanPrefs, DEFAULT_PREFS, PREFS_KEY, SettingsScreen, toggleFullscreen, type Prefs } from './ui/settings';
import { CharacterPicker, loadSelection, mySlots, otherPinnedFor, otherSlots, pinnedFor, playersLabel, SELECTION_KEY, TablePicker } from './ui/picker';
import { showBackup } from './ui/backup';
import { drawDrillPanel, drawTutorialTip, tutorialTip } from './ui/tutorial';
import { appHint, applyUpdate, isApp, setupApp, showInstall, watchForUpdates } from './app/install';
import { localPoint, stageSize, tryLockLandscape, updateStage } from './app/stage';
import { hasTrackedPlayers, showSummary } from './ui/summary';

const canvas = document.getElementById('game') as HTMLCanvasElement;
// Opaque: every frame paints the whole canvas, so the page needn't blend it with what's behind.
const ctx = canvas.getContext('2d', { alpha: false })!;
const baseCfg = makeConfig();
// The game fills the window. Drawing happens in CSS pixels; the canvas backing
// store is scaled by the device pixel ratio so text stays sharp.
let view = makeView(baseCfg, theme, window.innerWidth, window.innerHeight);
let dpr = 1;
let sizedAs = '';
/** Turn the page for an upright phone? (Mobile mode on; set once the touch controls exist.) */
let stageWanted: () => boolean = () => false;
function resize(): void {
  // Phones in mobile mode are always landscape: held upright, the page is drawn turned (app/stage.ts).
  updateStage(stageWanted());
  const size = stageSize();
  const w = Math.max(320, size.w);
  const h = Math.max(240, size.h);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  sizedAs = `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  view = makeView(baseCfg, theme, w, h);
  // The HUD and menu frames use the 3D scene's pixel size (see viewports in render/renderer3d.ts).
  setPixelGrid(Math.max(baseCfg.camera.pixelSize, Math.round(h / baseCfg.camera.rows)) * dpr);
}
resize();
window.addEventListener('resize', resize);
// Phones can report the old size when the resize event fires after turning: check again shortly
// after, and every frame (see loop) in case the size changed without an event.
window.addEventListener('orientationchange', () => [60, 250, 600].forEach((t) => setTimeout(resize, t)));

const keyboard = new Keyboard(baseCfg);
// Mobile mode: a drag pad and HIT button stand in for Player 1's keys, and only one-player modes are offered.
const touch = new TouchControls();
/** A finger has touched the screen this visit (Auto then turns mobile mode on, in case the device wasn't recognized). */
let sawTouch = false;
touch.onPause = () => {
  if (screen === 'playing' && !paused) showPause();
  // On the end screens the button reads MENU: the same as Escape.
  else if (screen === 'gameEnd' || screen === 'matchEnd') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
};

/** The team Player 1's keys (and the touch controls) play for in this game. */
function p1Team(g: Game): TeamId {
  if (online) return online.role === 'host' ? 'A' : 'B';
  if (g.cfg.players.mode === 'custom') return (['A', 'B'] as TeamId[]).find((t) => teamSpots(g.cfg).some((sd) => controllerOf(g.cfg, t, sd) === 'p1')) ?? 'A';
  return 'A';
}

/** Player 1's keys this frame, with the touch controls folded in. */
function p1Keys(): TeamInput {
  const k = keyboard.team('A');
  if (!touch.visible) return k;
  const g = game;
  const t = touch.input(!!g && g.aimLocked(p1Team(g)));
  return { ...mergeInputs(k, t), aimDelta: t.aimDelta ?? k.aimDelta, style: t.hit ? t.style : k.style };
}

/** localStorage when the browser allows it; otherwise data lasts only for this visit. */
function browserStore(): KeyValueStore {
  try {
    const ls = window.localStorage;
    const probe = 'dartmouth-pong/probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      getItem: (k) => {
        try {
          return ls.getItem(k);
        } catch {
          return null;
        }
      },
      setItem: (k, v) => {
        try {
          ls.setItem(k, v);
        } catch {
          /* storage full or blocked: keep playing */
        }
      },
    };
  } catch {
    return memoryStore();
  }
}
const kv = browserStore();
const store = new AppStore(kv);
const menu = new Menu();
menu.entered();
// The home screen's settings are remembered in this browser.
const MENU_KEY = 'dartmouth-pong/menu/v1';
try {
  menu.restore(JSON.parse(kv.getItem(MENU_KEY) ?? 'null'));
} catch {
  /* start from the defaults */
}
menu.onChange = () => kv.setItem(MENU_KEY, JSON.stringify(menu.snapshot()));
// The player's account: level, loot boxes, unlocks, and the shared character collection.
const account = new Account(store, baseCfg, kv);
menu.tableLocked = (v) => !account.tableUnlocked(v);
menu.careerAllowed = () => account.careerAllowed;
// Installable as an app from the website (service worker, install offer).
menu.appInfo = appHint;
menu.appVisible = () => !isApp();
setupApp(() => menu.onChange?.());
// The installed app updates itself: a newer build on the website loads as soon as the player is on
// the home screen (never in the middle of a match or a screen they're using).
let updateReady = false;
watchForUpdates(() => {
  updateReady = true;
  if (screen !== 'menu') flash('Update ready: it installs when you’re back on the home screen');
});
menu.careerInfo = () => {
  const s = account.career;
  if (!s) return null;
  const road = careerRoad();
  const k = nextRung(s, road);
  const done = road.length > 0 && road.every((r) => s.beatenIds.includes(r.id));
  const chapters = careerChapters(road);
  const ch = k >= 0 ? chapterOf(chapters, k) : null;
  const lv = careerLevel(s.xp).level;
  const medals = DRILLS.filter((d) => s.drills?.[d.id] !== undefined && medalFor(d, s.drills[d.id])).length;
  const open = DRILLS.filter((d) => lv >= d.level).length;
  return {
    next: !s.tutorialDone ? 'Tutorial' : k < 0 ? '—' : `${road[k].char.name}${done ? ' (again)' : ''}`,
    boss: !!s.tutorialDone && k >= 0 && !done && isBoss(chapters, k),
    chapter: done ? 'Road complete' : ch ? `Ch ${ch.index + 1} · ${ch.title}` : '—',
    rung: s.beaten,
    total: road.length,
    level: lv,
    points: pointsLeft(s),
    drills: `${open} of ${DRILLS.length} open · ${medals} medal${medals === 1 ? '' : 's'}`,
  };
};
// The player's picks (table, characters, team), remembered in this browser.
const selection = loadSelection(kv.getItem(SELECTION_KEY));
const saveSelection = () => {
  kv.setItem(SELECTION_KEY, JSON.stringify(selection));
  menu.mySide = selection.mySide;
  if (selection.control) menu.control = { ...selection.control };
  account.saveSelection(selection);
  syncShowcase();
};
/** The character the player plays as: their first Playing as spot (null = random). */
function mainCharacter() {
  const id = selection.chars[0];
  return (id && account.usable().find((c) => c.id === id)) || null;
}
/** Keep the profile card's character (leaderboard, lobby) the one they play as. */
function syncShowcase(): void {
  if (account.myProfile) account.setShowcase(mainCharacter());
}
/** Picks saved with the account win over this browser's, once, when the account first answers. */
let selectionAdopted = false;
function adoptSelection(): void {
  const remote = account.progress.selection;
  if (selectionAdopted || account.mode !== 'online' || !remote) return;
  selectionAdopted = true;
  selection.design = remote.design as typeof selection.design;
  selection.chars = [...remote.chars];
  selection.mySide = remote.mySide;
  if (remote.cpu) selection.cpu = [...remote.cpu];
  kv.setItem(SELECTION_KEY, JSON.stringify(selection));
  menu.restoreDesign(selection.design);
  menu.mySide = selection.mySide;
}
menu.restoreDesign(selection.design);
menu.mySide = selection.mySide;
if (selection.control) menu.control = { ...selection.control };
const CUP_LOOK_KEY = 'dartmouth-pong/cups/v1';
try {
  setCupLook(cleanCupLook(JSON.parse(kv.getItem(CUP_LOOK_KEY) ?? 'null')));
} catch {
  /* the default look */
}
menu.playingAs = () => playersLabel(menu.peekConfig(baseCfg));
menu.leaderboardHint = () => {
  const board = account.leaderboard();
  const i = account.uid ? board.findIndex((r) => r.uid === account.uid) : -1;
  if (i >= 0) return `you're #${i + 1} of ${board.length}`;
  return board.length ? `${board.length} ranked` : '';
};
menu.onlineInfo = () => {
  if (onlineScreen.blockedNow()) return { hint: 'needs an approved profile', challenges: 0 };
  const s = onlineScreen.status();
  return { hint: s.here ? `${s.here} player${s.here === 1 ? '' : 's'} online now` : 'nobody online', challenges: s.challenges };
};
menu.accountInfo = () => {
  const who = account.me?.name || account.me?.email || '';
  if (account.role === 'moderator') return { label: 'Your profile', hint: 'moderator · review & approve', alert: account.pendingCount() + account.pendingProfiles().length };
  if (account.role === 'player') return { label: 'Your profile', hint: `${account.myProfile?.name ?? who} · earning XP`, alert: 0 };
  if (account.role === 'pending') return { label: 'Your profile', hint: 'waiting for approval · no XP yet', alert: 0 };
  if (account.role === 'unregistered') return { label: 'Your profile', hint: 'make a profile to earn XP', alert: 0 };
  if (account.role === 'viewonly') return { label: 'Your profile', hint: 'view-only access · no XP', alert: 0 };
  if (account.role === 'signedout') return { label: 'Your profile', hint: 'sign in to save progress', alert: 0 };
  return { label: 'Your profile', hint: 'guest · no XP', alert: 0 };
};
/** The game's characters play at the side tables (render/sideGames.ts); refreshed when the collection changes. */
let sideCastSig = '';
function refreshSideCast(): void {
  const list = account.everyone();
  const sig = list.map((c) => c.id + c.updatedAt).join('|');
  if (sig === sideCastSig) return;
  sideCastSig = sig;
  setSideCast(list.map((c) => ({ name: c.name, front: characterSprite(c.sprite) })));
}
refreshSideCast();
account.onChange(() => {
  refreshSideCast();
  adoptSelection();
  syncShowcase();
  onlineScreen.refreshMe();
  void onlineScreen.startBackground();
  if (screen !== 'panel') return;
  if (characters.isShowingList()) characters.showList();
  else if (collection.isShowing()) collection.show();
  else if (profileScreen.isShowing()) {
    // Don't wipe a half-typed profile name.
    if (!(document.activeElement instanceof HTMLInputElement && overlay.root.contains(document.activeElement))) profileScreen.show();
  } else if (leaderboard.isShowing()) leaderboard.show();
  else if (moderator.isShowing()) moderator.show();
  else if (profileEditor.isShowing() && !(document.activeElement instanceof HTMLInputElement && overlay.root.contains(document.activeElement))) profileEditor.show();
});
/** On the game's own site (built with a Firebase config) install its sign-in, database and lobby first. */
async function boot(): Promise<void> {
  const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
  const host = env.VITE_FIREBASE_CONFIG;
  if (host && !(window as unknown as { claude?: unknown }).claude) {
    try {
      const { installFirebaseHost } = await import('./net/firebaseHost');
      await installFirebaseHost({ firebase: JSON.parse(host), emulator: env.VITE_FIREBASE_EMULATOR === '1' });
    } catch (e) {
      console.error('Sign-in and online services did not start', e);
    }
  }
  await account.connect();
  onlineScreen.startBackground();
}
void boot();
injectStyles(theme);
const overlay = new Overlay();

/** 'panel' = an HTML screen (characters, players, draft, backup) is open over the canvas. */
type Screen = 'menu' | 'help' | 'panel' | 'playing' | 'gameEnd' | 'matchEnd';
let screen: Screen = 'menu';
let game: Game | null = null;
/** The CPU playing for each team (in a custom line-up, for that team's CPU spots). */
let cpus: Record<TeamId, CpuController | null> = { A: null, B: null };
let record: MatchRecord | null = null;
let menuNote = '';
let gameOverAt = 0;
let matchEndAt = 0;
/** The stats of the game that just ended (end screen). */
let lastStats: GameStats | null = null;
/**
 * The team the player at this screen is on, for a win or a defeat screen: their
 * own team online and against the CPU; null when two people share the keyboard
 * (then the winners get the celebration).
 */
function youTeam(g: Game): TeamId | null {
  if (online) return online.role === 'host' ? 'A' : 'B';
  if (g.cfg.players.mode === 'custom') {
    // The one team with humans on it, if only one has any.
    const humans = (['A', 'B'] as TeamId[]).filter((t) => !allCpu(g.cfg, t));
    return humans.length === 1 ? humans[0] : null;
  }
  return g.cfg.players.mode === 'coop' ? 'A' : null;
}
/** A local match is paused (Escape, or the window losing focus). Online, the same overlay asks before leaving, and the match runs on. */
let paused = false;
/** The last local match's settings and players, for Restart and Rematch. */
let lastMatch: { cfg: GameConfig; roster: Roster } | null = null;

// Debug hook (open the page with #debug): lets scripted bots drive the game for automated checks.
let debugInputs: ((g: Game) => Record<TeamId, TeamInput>) | null = null;
if (location.hash === '#debug') {
  (window as unknown as { __pong: unknown }).__pong = {
    game: () => game,
    zoom: (z: number, f?: number, d?: number) => setCameraZoom(z, f, d),
    screen: () => screen,
    store,
    get account() {
      return account;
    },
    openCollection: (tab?: 'tables' | 'characters' | 'submissions') => openPanel(() => collection.show(tab)),
    openEditor: () => openPanel(() => profileEditor.open()),
    menu,
    layout: () => menuLayout(view),
    rowRect: (id: Parameters<typeof rowRect>[0]) => rowRect(id, menuLayout(view).kind),
    menuOnline: () => menu.onlineInfo(),
    onlineRole: () => online?.role ?? null,
    onlineLink: () => online?.link ?? null,
    art: (d: TableDesign) => tableArt(theme, d).toDataURL(),
    sprite: composeSprite,
    spriteKit: { composeSprite, composeBase, randomParts },
    parts: PART_OPTIONS,
    run: (a: MenuAction) => runMenuAction(a),
    setInputs: (fn: typeof debugInputs) => (debugInputs = fn),
    /** The career's screens and road (for screenshots of its panels). */
    career: () => ({ screens: careerScreens, road: careerRoad(), chapters: careerChapters(careerRoad()), open: openPanel }),
    cpu: (team: TeamId, level: Difficulty) => new CpuController(team, level, Math.random),
    newCharacter,
  };
}

function toMenu(note = ''): void {
  overlay.hide();
  replay.clear();
  menuNote = note;
  if (screen !== 'menu') menu.entered();
  screen = 'menu';
  canvas.focus();
}

function openPanel(show: () => void): void {
  screen = 'panel';
  show();
}

function startMatch(cfg: GameConfig, roster: Roster): void {
  overlay.hide();
  paused = false;
  lastMatch = { cfg: structuredClone(cfg), roster };
  game = new Game(cfg, Math.random, roster);
  // Aim keys follow the screen each human is looking at.
  const frameFor = (team: 'A' | 'B') => cameraFrame(teamCamera(cfg, team, 16, 9));
  if (layoutFor(cfg) === 'split') game.controlFrames = { A: frameFor('A'), B: frameFor('B') };
  else game.controlFrames = { A: frameFor('A'), B: frameFor('A') };
  cpus = {
    A: cfg.players.mode === 'custom' && anyCpu(cfg, 'A') ? new CpuController('A', cfg.players.cpu, Math.random) : null,
    B: cfg.players.mode === 'coop' || (cfg.players.mode === 'custom' && anyCpu(cfg, 'B')) ? new CpuController('B', cfg.players.cpu, Math.random, cfg.drill ? drillById(cfg.drill)?.coach.tune : undefined) : null,
  };
  record = newMatchRecord(cfg);
  counted = {};
  xpNote = '';
  for (const k of POSITIONS) record.roster[k] = { characterId: roster[k].characterId, profileId: roster[k].profileId };
  game.messages.push({ text: `${game.serverName()} serves first (random draw)`, time: 0 });
  screen = 'playing';
  canvas.focus();
}

/** The live online match, if one is on: this device hosts (Team A) or mirrors it (Team B). */
let online: { link: MatchLink; role: 'host' | 'guest'; otherName: string; otherPeer: string; settings: MatchSettings; lastNet: unknown; finalDone: boolean; left: boolean; otherElo: number; rankedDone: boolean; logSent: number } | null = null;

function onlineConfig(s: OnlineStart['settings'], role: 'host' | 'guest'): GameConfig {
  const cfg = menu.config(baseCfg);
  cfg.teamSize = 1;
  cfg.players.mode = 'versus';
  cfg.players.mySide = role === 'host' ? 'A' : 'B';
  cfg.matchFormat = 'single';
  cfg.view = 'behindA';
  cfg.design = s.design as GameConfig['design'];
  // "moon" is the moon; anything else is a spot in the basement.
  if (s.venue === 'moon' || s.venue === 'moonCrater') {
    cfg.venue = 'saints';
    cfg.moonSpot = s.venue === 'moonCrater' ? 'crater' : 'landing';
    applyMoon(cfg);
  } else {
    cfg.venue = s.venue as GameConfig['venue'];
    applyMoon(cfg, false);
  }
  cfg.formation = s.formation;
  cfg.physics.timeScale = s.speed;
  cfg.hitting.windowScale = speedStepOf(s.speed).window;
  cfg.skiCollision = s.ski;
  cfg.penaltyCupSelection = 'choose';
  return cfg;
}

function startOnline(o: OnlineStart): void {
  const host = o.role === 'host';
  const cfg = onlineConfig(o.settings, o.role);
  const pa = participantFrom(host ? o.mine : o.theirs, null);
  const pb = participantFrom(host ? o.theirs : o.mine, null);
  const roster: Roster = { 'A-left': pa, 'A-right': pa, 'B-left': pb, 'B-right': pb };
  // A rematch replaces the match that just ended.
  if (online) void online.link.close();
  const link = new MatchLink(o.room, o.role, o.otherPeer, o.mid);
  online = { link, role: o.role, otherName: o.otherName, otherPeer: o.otherPeer, settings: o.settings, lastNet: null, finalDone: false, left: false, otherElo: o.otherElo, rankedDone: false, logSent: 0 };
  if (host) {
    startMatch(cfg, roster);
    const g = game!;
    g.online = true;
    g.remoteAim.B = true;
    g.controlFrames = { A: cameraFrame(teamCamera(cfg, 'A', 16, 9)), B: cameraFrame(teamCamera(cfg, 'B', 16, 9)) };
    g.messages.push({ text: `Online vs ${o.otherName}: you are Team A`, time: g.time, local: true });
  } else {
    overlay.hide();
    game = new Game(cfg, Math.random, roster);
    game.online = true;
    game.controlFrames = { A: cameraFrame(teamCamera(cfg, 'A', 16, 9)), B: cameraFrame(teamCamera(cfg, 'B', 16, 9)) };
    game.messages.push({ text: `Online vs ${o.otherName}: you are Team B. Waiting for the host…`, time: 0, local: true });
    record = null;
    cpus = { A: null, B: null };
    counted = {};
    xpNote = '';
    screen = 'playing';
    canvas.focus();
  }
}

/**
 * A Ranked match's result, once: the player's Elo moves (against the opponent's rating at the
 * start) and the end screen says by how much. Leaving a Ranked match early counts as a loss; the
 * player who stays gets the win.
 */
function settleRanked(won: boolean): void {
  const o = online;
  if (!o || !o.settings.ranked || o.rankedDone) return;
  o.rankedDone = true;
  const r = account.recordRanked(won, o.otherElo);
  if (!r) return;
  const line = `Ranked: ${won ? 'win' : 'loss'} · rating ${r.elo} (${r.delta >= 0 ? '+' : ''}${r.delta})`;
  xpNote = xpNote && xpNote !== 'Waiting for the result…' ? `${xpNote} · ${line}` : line;
  flash(line);
}

function endOnline(note = ''): void {
  if (!online) return;
  void online.link.close();
  online = null;
  onlineScreen.close();
  onlineScreen.matchOver();
  if (note) menuNote = note;
}

/** The end screen of an online game: where a rematch stands. */
function rematchLine(): string {
  if (!online) return '';
  if (online.left) return `${online.otherName} left.`;
  const st = onlineScreen.rematchState(online.otherPeer);
  return st === 'offered' ? `${online.otherName} wants a rematch!` : st === 'asked' ? `Rematch asked: waiting for ${online.otherName}…` : st === 'gone' ? `${online.otherName} left.` : '';
}
function rematchPrompt(): string {
  const t = (text: string) => (touch.visible ? text.replace('Space / Enter', 'HIT').replace('Esc', 'MENU') : text);
  if (!online || online.left || onlineScreen.rematchState(online.otherPeer) === 'gone') return t('Space / Enter: menu');
  return t(onlineScreen.rematchState(online.otherPeer) === 'offered' ? 'Space / Enter: play again · Esc: menu' : 'Space / Enter: rematch · Esc: menu');
}
function rematchPressed(): void {
  const o = online!;
  if (o.left || onlineScreen.rematchState(o.otherPeer) === 'gone') {
    endOnline();
    return toMenu();
  }
  onlineScreen.rematch(o.otherPeer, o.settings);
}

/** One frame of an online match on the guest's device. */
function guestFrame(g: Game, dt: number): void {
  const o = online!;
  const inp = mergeInputs(p1Keys(), keyboard.team('B'));
  const net = o.link.net;
  if (net && net !== o.lastNet) {
    o.lastNet = net;
    // Move the host's state on by the network delay, so the ball is where it is now on the host.
    g.applyNetAhead(net, 'B', o.link.delay);
  }
  if (screen === 'playing') {
    const st = g.engine.peek();
    if (inp.hit) {
      g.selectedStyle.B = inp.style; // timed with the style it's hit with
      const tm = g.timingNow('B');
      o.link.event('hit', { ...(tm ?? {}), st: inp.style });
      // Show the hit here at once; the host's result follows.
      if (tm) g.predictSwing('B', { ...inp, q: tm.q, off: tm.off });
    }
    if (st.phase === 'penalty' && st.penalty?.chooser === 'B' && inp.nav) o.link.event('nav', { d: inp.nav });
    g.netTick(dt, 'B', inp);
    o.link.sendInput({ up: inp.up, down: inp.down, left: inp.left, right: inp.right, style: inp.style, aim: { ...g.aim.B } }, performance.now(), inp.hit);
    if (st.phase === 'gameOver') {
      gameOverAt = performance.now();
      screen = 'gameEnd';
      xpNote = 'Waiting for the result…';
    }
  }
  if (o.link.final && !o.finalDone) {
    o.finalDone = true;
    const res = account.addMatchXp(o.link.final.xp, counted);
    const gained = Object.values(counted).reduce((a, b) => a + b, 0);
    xpNote = res.counted ? `Your side (Team B): +${gained} XP` : account.role === 'pending' ? 'No XP yet: your profile is waiting for approval' : 'Make a profile (Your profile) to earn XP from games';
  }
}

/** XP this match has already given (so each game adds only what's new). */
let counted: Record<string, number> = {};
/** A line for the end screens about XP and loot boxes. */
let xpNote = '';

/** Persist the finished game (and match, if decided), and give the player their XP. */
function recordGame(): void {
  if (game) lastStats = gameStats(game.cfg, game.engine.log);
  if (!game || !record) return;
  const winner = game.engine.peek().winner;
  record.games.push({ winner, log: game.engine.log });
  // If this game decides the match, record the result now, so the XP shown and given include the win.
  if (winner && game.match.wins[winner] + 1 >= game.match.gamesToWin) {
    record.winner = winner;
    record.finishedAt = new Date().toISOString();
  }
  store.matches.save(record);
  // A career match counts for the career only.
  if (game.cfg.career) return recordCareer(game);
  const dailyNote = game.cfg.daily && winner ? recordDaily(game) : '';
  const side = game.cfg.players.mode === 'coop' ? 'A' : (game.cfg.players.mySide ?? 'A');
  // A line-up with no human on your side (CPUs only) earns nothing.
  if (game.cfg.players.mode === 'custom' && allCpu(game.cfg, side)) {
    xpNote = 'No XP: only CPUs played';
    return;
  }
  const before = Object.values(counted).reduce((a, b) => a + b, 0);
  const res = account.recordMatch(record, side, counted);
  const gained = Object.values(counted).reduce((a, b) => a + b, 0) - before;
  const boxes = account.boxes();
  xpNote = !res.counted
    ? account.role === 'pending'
      ? 'No XP yet: your profile is waiting for approval'
      : 'Make a profile (Your profile) to earn XP from games'
    : `Your side (Team ${side}): +${gained} XP` + (boxes > res.boxesBefore ? ` · LEVEL UP! ${boxes} loot box${boxes === 1 ? '' : 'es'} in the Collection` : '');
  if (dailyNote) xpNote = res.counted ? `${dailyNote} · +${gained} XP` : dailyNote;
  // Online: the guest's XP comes from the host's record of the game.
  if (online?.role === 'host') online.link.sendFinal(matchXp(baseCfg, record, 'B'), lastStats);
}

/** Keyboard (and CPU) input for the current mode. */
function liveInputs(g: Game): Record<TeamId, TeamInput> {
  if (g.cfg.players.mode === 'coop') {
    // 1v1 against the CPU: one human, who can use either set of keys.
    const a = g.solo ? mergeInputs(p1Keys(), keyboard.team('B')) : coopInput(g, 'A', p1Keys(), keyboard.team('B'));
    return { A: a, B: cpus.B ? cpus.B.input(g) : idleInput() };
  }
  if (g.cfg.players.mode === 'custom') return { A: customInput(g, 'A'), B: customInput(g, 'B') };
  return { A: p1Keys(), B: keyboard.team('B') };
}

/**
 * A custom line-up's team: each spot is P1's keys, P2's keys or the CPU. A CPU
 * spot plays only while it's that teammate's turn (otherwise it stands still, so
 * it never swings for the human next to it).
 */
function customInput(g: Game, team: TeamId): TeamInput {
  const cfg = g.cfg;
  const ai = cpus[team]?.input(g) ?? idleInput();
  const keysOf = (who: Controller) => (who === 'p1' ? p1Keys() : who === 'p2' ? keyboard.team('B') : null);
  if (g.solo) return keysOf(controllerOf(cfg, team, 'left')) ?? ai;
  const lead = leadSide(g, team);
  const slot = (side: 'left' | 'right') => keysOf(controllerOf(cfg, team, side)) ?? (side === lead ? ai : idleInput());
  if (allCpu(cfg, team)) return ai;
  return coopInput(g, team, slot('left'), slot('right'));
}

/** True when the CPU makes this team's choices right now (its penalty pick, say). */
function cpuLeads(g: Game, team: TeamId): boolean {
  if (g.cfg.players.mode === 'coop') return team === 'B';
  if (g.cfg.players.mode !== 'custom') return false;
  return controllerOf(g.cfg, team, g.solo ? 'left' : leadSide(g, team)) === 'cpu';
}

/** Either of two key sets driving one player. */
function mergeInputs(a: TeamInput, b: TeamInput): TeamInput {
  return {
    up: a.up || b.up,
    down: a.down || b.down,
    left: a.left || b.left,
    right: a.right || b.right,
    hit: a.hit || b.hit,
    style: a.style || b.style,
    fine: a.fine || b.fine,
    nav: a.nav || b.nav,
    aimDelta: a.aimDelta ?? b.aimDelta,
  };
}

function layoutFor(cfg: GameConfig): 'behindA' | 'split' {
  if (cfg.view !== 'split') return 'behindA';
  if (cfg.players.mode === 'versus') return 'split';
  return cfg.players.mode === 'custom' && !allCpu(cfg, 'A') && !allCpu(cfg, 'B') ? 'split' : 'behindA';
}

function anyPressed(codes: (keyof GameConfig['controls']['A'])[]): boolean {
  // A HIT tap is used up here, so it doesn't also count as a hit in the game it starts.
  if (codes.includes('hit') && touch.hitPressed()) return touch.clear(), true;
  return (['A', 'B'] as TeamId[]).some((t) => codes.some((k) => keyboard.wasPressed(baseCfg.controls[t][k])));
}

const characters = new CharactersScreen(overlay, store, baseCfg, account, () => toMenu());
const collection = new CollectionScreen(overlay, store, baseCfg, account, characters, () => toMenu(), () => moderator.show('review'));
const moderator = new ModeratorScreen(overlay, store, baseCfg, account, characters, () => toMenu());
const leaderboard = new LeaderboardScreen(overlay, account, () => toMenu(), () => profileScreen.show(), () => profileEditor.open());
leaderboard.dailyMine = () => {
  const b = localDaily();
  return b && b.day === dayKey() ? b : null;
};
const onlineScreen = new OnlineScreen(overlay, {
  me: () => {
    const cfg = menu.config(baseCfg);
    const usable = account.usable();
    const pin = pinnedFor({ ...cfg, teamSize: 1, players: { ...cfg.players, mode: 'versus', mySide: 'A' } }, selection, usable)['A-left'];
    const char = mainCharacter() ?? pin ?? usable[0] ?? null;
    return { name: account.displayName, level: playerLevel(baseCfg, account.progress).level, style: account.myStyle, char, elo: account.ranked.elo };
  },
  settings: () => {
    const cfg = menu.config(baseCfg);
    return { design: cfg.design, venue: cfg.moon ? (cfg.moonSpot === 'crater' ? 'moonCrater' : 'moon') : cfg.venue, formation: cfg.formation, speed: cfg.physics.timeScale, ski: cfg.skiCollision };
  },
  blocked: () => {
    if (account.canProgress) return null;
    if (account.role === 'pending') return 'Your profile is waiting for the moderator. Once it’s approved you can play online, earn XP and get on the leaderboard.';
    if (account.role === 'unregistered') return 'Make a profile first (menu → Your profile → Ask to join). Once the moderator approves it you can play online.';
    if (account.role === 'player') return 'Your profile is paused by the moderator.';
    if (account.role === 'signedout') return 'Sign in (menu → Your profile) and make a profile. Once the moderator approves it you can play online, earn XP and get on the leaderboard.';
    if (account.role === 'viewonly') return 'You opened the game by a public link from outside the moderator’s claude.ai organization, so claude.ai lets you play offline only. Ask the moderator to invite your email, then open the game from that invite and make a profile.';
    return 'Sign in to claude.ai and open the game from your invite, then make a profile for the moderator to approve.';
  },
  // On the web build (its own sign-in), a missing room is a connection problem, not a claude.ai invite.
  unreachable: () => (account.signin ? 'The game couldn’t reach the online server. Check your connection, then open Online match again. Everything else works offline.' : null),
  characters: () => account.usable(),
  tableArt: (d) => tableArt(theme, d as TableDesign).toDataURL(),
  tableLocked: (d) => menu.tableLocked(d),
  show: () => {
    // A challenge was accepted: the setup screen takes over (a local match in progress is left).
    if (online) return;
    paused = false;
    screen = 'panel';
  },
  start: (o) => startOnline(o),
  back: () => {
    onlineScreen.close();
    toMenu();
  },
});
// A challenge came in: the chime has played; say who, wherever the player is (the Online match row shows it too).
onlineScreen.onChallenge = (from) => flash(`${from} challenges you! Open Online match to answer`);
const profileScreen = new ProfileScreen(overlay, store, baseCfg, account, {
  collection: () => collection.show(),
  characters: () => characters.showList(),
  moderator: () => moderator.show(),
  edit: () => profileEditor.open(),
  back: () => toMenu(),
});
const profileEditor = new ProfileEditor(overlay, baseCfg, account, {
  mainId: () => mainCharacter()?.id ?? null,
  setMain: (id) => {
    const old = selection.chars[0];
    if (id && selection.chars[1] === id) selection.chars[1] = old;
    selection.chars[0] = id;
    saveSelection();
  },
  back: () => profileScreen.show(),
});

const menuSprites = new Map<string, ReturnType<typeof characterSprite>>();
/** The title screen's progress card and picks. */
function menuExtras(): MenuExtras {
  const cfg = menu.peekConfig(baseCfg);
  const lvl = playerLevel(baseCfg, account.progress);
  const pins = pinnedFor(cfg, selection, account.usable());
  return {
    level: lvl.level,
    xpInto: lvl.into,
    xpSpan: lvl.span,
    boxes: account.boxes(),
    nothingLeft: account.allUnlocked(),
    newRewards: account.newRewards(),
    pending: account.owner ? account.pendingCount() + account.pendingProfiles().length : 0,
    progressNote: account.canProgress ? '' : account.role === 'pending' ? 'Profile waiting for approval: no XP yet' : account.role === 'unregistered' ? 'Make a profile (Your profile) to earn XP' : account.role === 'signedout' ? 'Sign in (Your profile) to earn XP' : 'Playing as a guest: games don’t earn XP',
    offline: account.mode === 'local',
    allAccess: account.owner,
    openToAll: !account.owner && account.everythingOpen,
    team: mySlots(cfg).map((k) => {
      const c = pins[k];
      if (!c) return null;
      const key = `${c.id}:${c.updatedAt}:${c.cosmetics.spriteItem ?? ''}`;
      let sp = menuSprites.get(key);
      if (!sp) menuSprites.set(key, (sp = characterSprite(c.sprite, c.cosmetics.spriteItem ?? null)));
      return sp;
    }),
    tableArt: tableArt(theme, cfg.design),
    career: menu.career && account.career
      ? (() => {
          const s = account.career!;
          const lv = careerLevel(s.xp);
          const nu = nextUnlock(s);
          return { level: lv.level, into: lv.into, span: lv.span, next: nu ? `Next unlock: ${nu.name} at level ${nu.level}` : 'Everything on the road is unlocked', points: pointsLeft(s) };
        })()
      : null,
    cupLine: `${CUP_STYLES.find((x) => x.id === cupLook().style)?.name ?? ''} · ${DRINKS.find((x) => x.id === cupLook().drink)?.name ?? ''}`,
    otherTeam: (() => {
      const other = otherPinnedFor(cfg, selection, cfg.players.mode === 'coop' || cfg.players.partner ? account.everyone() : account.usable(), pins);
      return otherSlots(cfg).map((k) => {
        const c = other[k];
        if (!c) return null;
        const key = `${c.id}:${c.updatedAt}:${c.cosmetics.spriteItem ?? ''}`;
        let sp = menuSprites.get(key);
        if (!sp) menuSprites.set(key, (sp = characterSprite(c.sprite, c.cosmetics.spriteItem ?? null)));
        return sp;
      });
    })(),
    myTeamId: cfg.players.mode === 'coop' ? 'A' : (cfg.players.mySide ?? 'A'),
    me: account.myProfile ? { name: account.myProfile.name, style: account.myStyle } : null,
  };
}

/** Quick match: the player's picks (or random unlocked characters) on their side; the CPU can use any. */
function quickFor(cfg: GameConfig): Roster {
  const mine = account.usable();
  const pins = pinnedFor(cfg, selection, mine);
  if (cfg.players.mode === 'coop' || cfg.players.partner) return quickRoster({ A: mine, B: account.everyone() }, cfg.teamSize, Math.random, { ...pins, ...otherPinnedFor(cfg, selection, account.everyone(), pins) });
  return quickRoster(mine, cfg.teamSize, Math.random, { ...pins, ...otherPinnedFor(cfg, selection, mine, pins) });
}

/** How to play, as a scrollable screen like the others (readable on any size). */
function showHelp(): void {
  overlay.show(
    h(
      'div',
      { class: 'panel' },
      h('div', { class: 'row spread' }, h('h1', {}, 'How to play'), h('button', { class: 'primary', onclick: () => toMenu() }, 'Back to menu')),
      h(
        'div',
        { class: 'help' },
        // On touch screens the touch controls come first and the keyboard keys last.
        ...(touch.enabled ? [...HELP.filter(([k]) => k === 'Mobile'), ...HELP.filter(([k]) => k !== 'Mobile' && k !== 'Keys'), ...HELP.filter(([k]) => k === 'Keys')] : HELP).flatMap(([k, t]) => [h('h2', {}, k), h('p', {}, t)]),
      ),
    ),
  );
}

// Settings saved in this browser: sound, aim speed.
const BASE_AIM_SPEED = baseCfg.hitting.aimSpeed;
let prefs: Prefs = { ...DEFAULT_PREFS };
try {
  prefs = cleanPrefs(JSON.parse(kv.getItem(PREFS_KEY) ?? 'null'));
} catch {
  /* the defaults */
}
/** Is mobile mode on: set by the player, or (Auto) on phones and tablets. */
function mobileOn(): boolean {
  return prefs.mobile === 'on' || (prefs.mobile === 'auto' && (isTouchDevice() || sawTouch));
}
/** Put mobile mode into effect: touch controls, one-player modes, the closer camera and the side columns. */
function applyMobile(): void {
  const on = mobileOn();
  touch.setMode(on);
  menu.mobile = on;
  setTouchHud(on);
  setCameraZoom(on ? 1.45 : 1);
  if (!on) setSceneInset(0, 0);
  touchLayoutKey = '';
  resize();
  if (on) tryLockLandscape();
}
let touchLayoutKey = '';
stageWanted = () => touch.enabled;
window.addEventListener(
  'touchstart',
  () => {
    if (sawTouch) return;
    sawTouch = true;
    if (prefs.mobile === 'auto' && !touch.enabled) applyMobile();
  },
  { passive: true, capture: true },
);

function applyPrefs(): void {
  kv.setItem(PREFS_KEY, JSON.stringify(prefs));
  applyMobile();
  setVolume(VOLUMES[prefs.volume]);
  setMusicLevel(MUSIC_LEVELS[prefs.music]);
  baseCfg.hitting.aimSpeed = BASE_AIM_SPEED * AIM_PACE[prefs.aim];
  setAccess({ reducedMotion: prefs.motion === 'reduced' || (prefs.motion === 'auto' && systemReducedMotion()), colorAssist: prefs.colorAssist, vibrate: prefs.vibrate });
  // A match in progress takes the new aim speed too.
  if (game) game.cfg.hitting.aimSpeed = baseCfg.hitting.aimSpeed;
}
applyPrefs();
const settingsScreen = new SettingsScreen(overlay, prefs, applyPrefs, () => (paused && screen === 'playing' ? showPause() : toMenu()), () => (paused && screen === 'playing' ? null : () => runMenuAction('backup')));
const rulesScreen = new RulesScreen(overlay, menu, () => toMenu());
const sounds = new GameSounds();
/**
 * The instant replay: the end of each local game is recorded, and when it's decided the winning
 * shot plays back in slow motion (a moment after the last cup goes), then loops behind the end card.
 */
const replay = new Replay();
/** When (performance.now) the replay starts and stops playing on its own (the card comes in then). */
let replayFrom = 0;
let replayTo = 0;
// Sound needs a first key press or click; M mutes, F switches full screen.
let unmuteTo = prefs.volume || DEFAULT_PREFS.volume;
window.addEventListener('pointerdown', unlockAudio, true);
window.addEventListener('touchend', unlockAudio, true);
window.addEventListener(
  'keydown',
  (e) => {
    unlockAudio();
    if (isTyping(e.target) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') {
      if (prefs.volume) unmuteTo = prefs.volume;
      prefs.volume = prefs.volume ? 0 : unmuteTo;
      applyPrefs();
      flash(prefs.volume ? 'Sound on' : 'Sound off');
      if (prefs.volume) sfx.select();
    } else if (e.code === 'KeyF') toggleFullscreen();
  },
  true,
);
// Buttons on the HTML screens click.
overlay.root.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) sfx.select();
});

const tablePicker = new TablePicker(
  overlay,
  account,
  (d) => {
    menu.setDesign(d);
    selection.design = d;
    saveSelection();
  },
  () => toMenu(),
  {
    theme,
    cfg: baseCfg,
    get: () => cupLook(),
    set: (l) => {
      setCupLook(l);
      kv.setItem(CUP_LOOK_KEY, JSON.stringify(cupLook()));
    },
  },
  {
    settings: () => SETTINGS,
    setting: () => menu.optionIndex('setting'),
    setSetting: (k) => menu.setOption('setting', k),
    spots: () => menu.settingSpots(),
    spot: () => menu.settingSpot(),
    setSpot: (k) => menu.setSettingSpot(k),
  },
  // In a career only what its levels have unlocked can be picked.
  () => {
    const s = account.career;
    if (!menu.career || !s) return {};
    return {
      table: (d: string) => !careerUnlocked(s, 'table', d),
      cup: (id: string) => !careerUnlocked(s, 'cup', id),
      drink: (id: string) => !careerUnlocked(s, 'drink', id),
      setting: (name: string) => !careerUnlocked(s, 'setting', name),
      why: 'Unlocks as your career levels up',
    };
  },
);

// ------------------------------------------------------------------ Road to Masters
const CAREER_STATS_NOTE = 'Career stats start at 1 and grow with your levels: spend points in My player.';
const careerScreens = new CareerScreens(overlay, account, {
  next: () => startCareerMatch(),
  editLook: () => {
    const s = account.career;
    const c = s && careerCharacter(s);
    if (!s || !c) return toMenu();
    openPanel(() =>
      characters.editWith(c, (done) => (account.setCareer(withLook(account.career!, done)), careerScreens.showPlayer()), () => careerScreens.showPlayer(), null, CAREER_STATS_NOTE),
    );
  },
  back: () => toMenu(),
  restart: () => {
    account.setCareer(null);
    leaveCareer();
    toMenu('Career deleted.');
  },
  drill: (id) => startDrill(id),
  drills: () => openPanel(() => careerScreens.showDrills()),
}, () => careerRoad());
/** The free-play cup look, put aside while a career shows only its unlocked cups and drinks. */
let freeLook: ReturnType<typeof cupLook> | null = null;
function enterCareer(): void {
  const s = account.career;
  if (!s) return;
  menu.career = true;
  menu.tableLocked = (v) => !careerUnlocked(s, 'table', v) || !account.tableUnlocked(v);
  const look = cupLook();
  if (!careerUnlocked(s, 'cup', look.style) || !careerUnlocked(s, 'drink', look.drink)) {
    freeLook = look;
    setCupLook({ ...look, style: careerUnlocked(s, 'cup', look.style) ? look.style : 'clear', drink: careerUnlocked(s, 'drink', look.drink) ? look.drink : 'water' });
  }
}
function leaveCareer(): void {
  const wanted = menu.careerWanted;
  menu.career = false;
  menu.careerWanted = wanted && !!account.career && account.careerAllowed;
  menu.tableLocked = (v) => !account.tableUnlocked(v);
  if (freeLook) setCupLook(freeLook);
  freeLook = null;
}
/** Start a career: make the career character (all stats 1), then the career begins. */
function createCareer(): void {
  const base = { ...newCharacter(''), stats: { accuracy: 1, power: 1, spin: 1, serve: 1, saves: 1 } };
  openPanel(() =>
    characters.editWith(
      base,
      (c) => {
        account.setCareer(newCareer(c));
        enterCareer();
        toMenu(`Welcome to the Road to Masters, ${c.name}.`);
      },
      () => toMenu(),
      null,
      CAREER_STATS_NOTE,
    ),
  );
}
/** The next match on the ladder: you (1v1) against the next opponent, on an unlocked table. */
/** The road for the current career: the game's characters, weakest first, Masters on top. */
function careerRoad(): Rung[] {
  const s = account.career;
  const me = s && careerCharacter(s);
  return me ? careerLadder(account.everyone(), me) : [];
}
/** A new career first offers the tutorial: a slow practice match against Coach, with tips (or skip it). */
function offerTutorial(): void {
  openPanel(() =>
    overlay.show(
      h(
        'div',
        { class: 'panel', style: 'max-width:620px' },
        h('h1', {}, 'Welcome to the road'),
        h('p', {}, 'Before the ladder, a practice match against Coach: slow speed, fewer cups, and a tip on screen for everything you need (serving, aiming, timing your hits, saves and spin).'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'primary', onclick: () => startTutorial() }, 'Play the tutorial'),
          h(
            'button',
            {
              onclick: () => {
                const s = account.career;
                if (s) account.setCareer({ ...s, tutorialDone: true });
                startCareerMatch();
              },
            },
            'Skip to the ladder',
          ),
          h('button', { onclick: () => toMenu() }, 'Back'),
        ),
      ),
    ),
  );
}
function startTutorial(): void {
  const s = account.career;
  const me = s && careerCharacter(s);
  if (!s || !me) return toMenu();
  const coach = { ...opponentCharacter(0, me), id: 'career-tutorial', name: 'Coach' };
  const cfg = menu.config(baseCfg);
  cfg.teamSize = 1;
  cfg.players = { mode: 'coop', cpu: 'noob', mySide: 'A' };
  cfg.matchFormat = 'single';
  cfg.formation = 'shrub';
  cfg.view = 'behindA';
  cfg.design = 'plain';
  if (cfg.moon) {
    applyMoon(cfg, false);
    cfg.venue = 'saints';
  }
  // The slowest pace, with a roomier timing window.
  cfg.physics.timeScale = SPEED_STEPS[0].timeScale;
  cfg.hitting.windowScale = SPEED_STEPS[0].window;
  cfg.career = { rung: -1, opp: 'career-tutorial', height: 0 };
  cfg.tutorial = true;
  startMatch(cfg, quickRoster([me, coach], 1, Math.random, { 'A-left': me, 'A-right': me, 'B-left': coach, 'B-right': coach }));
}
function startCareerMatch(fight = false): void {
  const s = account.career;
  const me = s && careerCharacter(s);
  if (!s || !me) return toMenu();
  if (!s.tutorialDone) return offerTutorial();
  const road = careerRoad();
  const rung = nextRung(s, road);
  if (rung < 0) return toMenu();
  // A chapter's last rung is its boss battle: first a look at the boss and what beating them gives.
  const chapters = careerChapters(road);
  const boss = isBoss(chapters, rung) && !rungBeaten(s, road[rung]);
  const ch = chapterOf(chapters, rung);
  if (boss && ch && !fight) return openPanel(() => careerScreens.showBossIntro(road[rung], ch, () => startCareerMatch(true)));
  const step = boss ? bossRung(road[rung]) : road[rung];
  const opp = { ...step.char, id: step.id };
  const cfg = menu.config(baseCfg);
  // With a teammate picked it's 2v2: you and them (a CPU as sharp as this rung's) against the
  // opponent and a partner from the next rung down.
  const { mate, oppMate } = careerLineup(s, road, rung);
  cfg.teamSize = mate && oppMate ? 2 : 1;
  cfg.players = mate && oppMate ? { mode: 'custom', cpu: step.cpu, control: { ...PARTNER_CONTROL }, partner: true } : { mode: 'coop', cpu: step.cpu, mySide: 'A' };
  // The ball speeds up as you climb (the Speed setting doesn't apply to career matches).
  const pace = SPEED_STEPS[Math.max(0, Math.min(SPEED_STEPS.length - 1, step.speedStep))];
  cfg.physics.timeScale = pace.timeScale;
  cfg.hitting.windowScale = pace.window;
  cfg.matchFormat = 'single';
  cfg.view = 'behindA';
  if (!careerUnlocked(s, 'table', cfg.design)) cfg.design = 'plain';
  if (cfg.moon && !careerUnlocked(s, 'setting', 'Moon')) {
    applyMoon(cfg, false);
    cfg.venue = 'saints';
  }
  cfg.career = { rung, opp: step.id, height: step.height, ...(boss ? { boss: true } : {}) };
  if (mate && oppMate) startMatch(cfg, quickRoster([me, mate, opp, oppMate], 2, Math.random, { 'A-left': me, 'A-right': mate, 'B-left': opp, 'B-right': oppMate }));
  else startMatch(cfg, quickRoster([me, opp], 1, Math.random, { 'A-left': me, 'A-right': me, 'B-left': opp, 'B-right': opp }));
  if (boss && ch) game?.messages.push({ text: `Boss battle: ${opp.name}, ${ch.title} · boss form`, time: 0 });
}
/** Chapters a boss win just finished, shown (with their rewards) after the match. */
let chapterNews: { chapter: Chapter; reward: ChapterReward }[] | null = null;

/** A training drill: you against the drill's coach, 1v1 in the basement, at the drill's pace. */
function startDrill(id: DrillId): void {
  const s = account.career;
  const me = s && careerCharacter(s);
  const d = drillById(id);
  if (!s || !me || !d) return toMenu();
  const coach = { ...opponentCharacter(0, me), id: `career-drill-${d.id}`, name: d.coach.name, stats: { ...d.coach.stats } };
  const cfg = menu.config(baseCfg);
  cfg.teamSize = 1;
  cfg.players = { mode: 'coop', cpu: d.coach.cpu, mySide: 'A' };
  cfg.matchFormat = 'single';
  cfg.formation = 'tree';
  cfg.view = 'behindA';
  if (!careerUnlocked(s, 'table', cfg.design)) cfg.design = 'plain';
  if (cfg.moon) {
    applyMoon(cfg, false);
    cfg.venue = 'saints';
  }
  const pace = SPEED_STEPS[d.speedStep];
  cfg.physics.timeScale = pace.timeScale;
  cfg.hitting.windowScale = pace.window;
  cfg.drill = d.id;
  drillNow = null;
  startMatch(cfg, quickRoster([me, coach], 1, Math.random, { 'A-left': me, 'A-right': me, 'B-left': coach, 'B-right': coach }));
  game?.messages.push({ text: `${d.name}: ${d.how}`, time: 0 });
}
/** The drill being played: its tally so far (worked out again whenever the log grows). */
let drillNow: { logLength: number; tally: DrillTally } | null = null;
function drillProgress(g: Game): DrillTally | null {
  const d = g.cfg.drill ? drillById(g.cfg.drill) : undefined;
  if (!d) return null;
  if (!drillNow || drillNow.logLength !== g.engine.log.length) drillNow = { logLength: g.engine.log.length, tally: drillTally(d, g.engine.log) };
  return drillNow.tally;
}
/** The drill's chances are used up (or the game ended): give its XP and medals, and show how it went. */
function finishDrill(g: Game, t: DrillTally): void {
  const d = drillById(g.cfg.drill!);
  const s = account.career;
  drillNow = null;
  if (!d || !s) return toMenu();
  const res = applyDrillResult(s, d, t.score);
  account.setCareer(res.save);
  replay.clear();
  openPanel(() => careerScreens.showDrillResult(d, t.score, res, () => startDrill(d.id)));
}

/** A career match ended: its XP, levels and unlocks, and climbing the ladder. */
function recordCareer(g: Game): void {
  const s = account.career;
  if (!s || !g.cfg.career) return;
  if (g.cfg.tutorial) {
    // The tutorial: a little XP for finishing it, and the ladder opens.
    account.setCareer({ ...s, tutorialDone: true, xp: s.xp + 40 });
    const road = careerRoad();
    const next = road[nextRung({ ...s, tutorialDone: true }, road)];
    xpNote = `Tutorial done: +40 XP · the Road to Masters starts${next ? ` with ${next.char.name}` : ''}!`;
    return;
  }
  const won = g.engine.peek().winner === 'A';
  const sinks = lastStats?.A.sinks ?? 0;
  const res = applyCareerResult(s, won, sinks, { id: g.cfg.career.opp, height: g.cfg.career.height, boss: g.cfg.career.boss }, careerRoad());
  account.setCareer(res.save);
  const opp = g.participant({ team: 'B', side: 'left' }).name || 'them';
  const real = !g.cfg.career.opp.startsWith('career-opp-');
  const bits = [`Road to Masters: +${res.xp} XP`];
  if (res.climbed) bits.push(g.cfg.career.boss ? `BOSS BEATEN: ${opp}!` : real ? `you beat ${opp}: unlocked as a teammate!` : `you beat ${opp}!`);
  for (const d of res.chapters) bits.push(`${d.chapter.title} complete: +${d.reward.points} stat points`);
  if (res.chapters.length) chapterNews = res.chapters;
  if (res.levelsGained) bits.push(`LEVEL ${careerLevel(res.save.xp).level}! +${res.levelsGained * POINTS_PER_LEVEL} stat points`);
  if (res.unlocked.length) bits.push(`unlocked ${res.unlocked.map((u) => u.name).join(', ')}`);
  xpNote = bits.join(' · ');
}
/** The daily challenge's best so far in this browser (the leaderboard keeps approved players'). */
const DAILY_KEY = 'dartmouth-pong/daily/v1';
function localDaily(): DailyBest | null {
  try {
    return cleanDailyBest(JSON.parse(kv.getItem(DAILY_KEY) ?? 'null'));
  } catch {
    return null;
  }
}
/** Today's best, from this browser or the player's card (whichever is better). */
function todaysDaily(): DailyBest | null {
  const day = dayKey();
  const mine = [localDaily(), account.myProfile?.daily ?? null].filter((b): b is DailyBest => !!b && b.day === day);
  return mine.sort((a, b) => b.score - a.score)[0] ?? null;
}
/** The menu row's hint, worked out at most every few seconds (the menu asks every frame). */
let dailyHint = { at: -1e9, text: '' };
menu.dailyInfo = () => {
  const now = performance.now();
  if (now - dailyHint.at < 3000) return dailyHint.text;
  const best = todaysDaily();
  dailyHint = { at: now, text: best ? `Best today ${best.score.toLocaleString()}${best.won ? ' · won' : ''}` : dailyLine(dailySetup()) };
  return dailyHint.text;
};

/** The daily challenge: today's setup, the same for everyone, you against today's CPU. */
function startDaily(): void {
  const d = dailySetup();
  const cfg = menu.config(baseCfg);
  cfg.teamSize = 1;
  cfg.players = { mode: 'coop', cpu: d.cpu, mySide: 'A' };
  const pace = SPEED_STEPS.find((st) => st.label === d.speed) ?? SPEED_STEPS[SPEED_MID];
  cfg.physics.timeScale = pace.timeScale;
  cfg.hitting.windowScale = pace.window;
  cfg.formation = d.formation;
  cfg.design = d.design;
  applyMoon(cfg, d.moon);
  if (d.moon) {
    cfg.venue = 'saints';
    cfg.moonSpot = d.spot;
  }
  cfg.matchFormat = 'single';
  cfg.skiCollision = false;
  cfg.view = 'behindA';
  cfg.daily = d.day;
  const mine = account.usable();
  const me = pinnedFor(cfg, selection, mine)['A-left'] ?? mine[0];
  const opp = dailyOpponent(account.everyone().filter((c) => c.id !== me?.id), d.day);
  if (!me || !opp) return startMatch(cfg, quickFor(cfg));
  startMatch(cfg, quickRoster([me, opp], 1, Math.random, { 'A-left': me, 'A-right': me, 'B-left': opp, 'B-right': opp }));
}
/** A daily challenge game ended: its score, today's best, and the board. Returns the end screen's line. */
function recordDaily(g: Game): string {
  dailyHint.at = -1e9;
  const st = g.engine.peek();
  const won = st.winner === 'A';
  // (Game time runs at the speed setting's pace: back to seconds on the clock.)
  const score = dailyScore({ won, myCupsLeft: g.engine.cupsRemaining('A'), theirCupsLeft: g.engine.cupsRemaining('B'), cups: st.cups.B.length, secs: g.time / Math.max(0.1, clockRate(g.cfg)) });
  const day = g.cfg.daily!;
  const prev = todaysDaily();
  const best = nextDailyBest(prev && prev.day === day ? prev : null, day, score, won);
  try {
    kv.setItem(DAILY_KEY, JSON.stringify(best));
  } catch {
    /* storage full or blocked: the score still shows */
  }
  const posted = account.recordDaily(best);
  const isBest = best.score === score && (!prev || prev.day !== day || score > prev.score);
  const rank = posted ? account.dailyBoard(day).findIndex((r) => r.uid === account.uid) + 1 : 0;
  return `Daily challenge: ${score.toLocaleString()} points${isBest ? ' · NEW BEST' : ` · best ${best.score.toLocaleString()}`}${rank ? ` · #${rank} today` : posted === null ? ' · make a profile to post it' : ''}`;
}

const characterPicker = new CharacterPicker(overlay, () => menu.config(baseCfg), account, selection, saveSelection, () => toMenu());

function runMenuAction(action: MenuAction): void {
  const cfg = menu.config(baseCfg);
  switch (action) {
    case 'quick':
      return startMatch(cfg, quickFor(cfg));
    case 'daily':
      return startDaily();
    case 'draft':
      return openPanel(() =>
        new PrematchFlow(overlay, store, cfg, Math.random, account, {
          collection: () => collection.show(),
          start: ({ roster }) => startMatch(cfg, roster),
          cancel: () => toMenu(),
          editCharacters: () => characters.showList(),
          quickMatch: () => startMatch(cfg, quickFor(cfg)),
        }).begin(),
      );
    case 'collection':
      return openPanel(() => collection.show());
    case 'account':
      return openPanel(() => profileScreen.show());
    case 'leaderboard':
      return openPanel(() => leaderboard.show());
    case 'online':
      return openPanel(() => void onlineScreen.open());
    case 'pickTable':
      return openPanel(() => tablePicker.show(cfg.design));
    case 'pickCharacters':
      return openPanel(() => characterPicker.show());
    case 'characters':
      return openPanel(() => characters.showList());
    case 'install':
      return openPanel(() => showInstall(overlay, () => toMenu()));
    case 'settings':
      return openPanel(() => settingsScreen.show());
    case 'backup':
      return openPanel(() => showBackup(overlay, store, () => openPanel(() => settingsScreen.show())));
    case 'toggleMobile':
      prefs.mobile = mobileOn() ? 'off' : 'on';
      applyPrefs();
      flash(mobileOn() ? 'Mobile mode on: touch controls, one-player modes' : 'Mobile mode off');
      return;
    case 'rules':
      return openPanel(() => rulesScreen.show());
    case 'careerToggle':
      if (!account.careerAllowed) return flash('Road to Masters is in development: coming soon');
      if (menu.career) {
        leaveCareer();
        menu.careerWanted = false;
        menu.onChange();
        return;
      }
      if (!account.career) return createCareer();
      return enterCareer();
    case 'careerNext':
      return startCareerMatch();
    case 'careerLadder':
      return openPanel(() => careerScreens.showLadder());
    case 'careerDrills':
      return openPanel(() => careerScreens.showDrills());
    case 'careerPlayer':
      return openPanel(() => careerScreens.showPlayer());
    case 'help':
      return openPanel(() => showHelp());
  }
}

// A CPU-vs-CPU demo match plays in the basement behind the title screen.
let demo: { game: Game; a: CpuController; b: CpuController } | null = null;
function drawBackdrop(dt: number): void {
  if (!demo || demo.game.engine.peek().phase === 'gameOver') {
    const g = new Game(makeConfig({ formation: 'shrub', penaltyCupSelection: 'auto' }), Math.random, quickRoster(account.everyone(), 2));
    const frame = cameraFrame(teamCamera(g.cfg, 'A', 16, 9));
    g.controlFrames = { A: frame, B: frame };
    demo = { game: g, a: new CpuController('A', 'hard', Math.random), b: new CpuController('B', 'medium', Math.random) };
  }
  const d = demo;
  // The demo plays at whichever table is picked in the menu (the venue is visual only).
  const pick = menu.peekConfig(baseCfg);
  d.game.cfg.venue = pick.venue;
  d.game.cfg.design = pick.design;
  if (!!d.game.cfg.moon !== !!pick.moon) applyMoon(d.game.cfg, !!pick.moon);
  d.game.update(dt, { A: d.a.input(d.game), B: d.b.input(d.game) });
  renderGame3D(ctx, theme, view, d.game, 'behindA', false);
}

function frame(dt: number): void {
  // Menu music on the menus (and the screens opened from them), not during a match.
  if (screen === 'menu' || screen === 'panel' || screen === 'help') playMusic();
  else stopMusic();
  // Touch controls: during a match (not while paused), and just HIT and MENU on the end screens.
  const inMatch = screen === 'playing' || screen === 'gameEnd' || screen === 'matchEnd';
  // Menus work in either orientation; a match asks for the phone on its side (and waits, paused).
  touch.show(inMatch && !(screen === 'playing' && paused), screen !== 'playing');
  // The side columns: the scene is drawn between them during a match in mobile mode.
  if (touch.enabled && inMatch) {
    const ml = mobileLayout(view);
    setSceneInset(ml.side, ml.side);
    const key = `${view.width}x${view.height}:${prefs.leftHanded}`;
    if (key !== touchLayoutKey) {
      touchLayoutKey = key;
      touch.layout({ ...ml, width: view.width, height: view.height, leftHanded: prefs.leftHanded });
      setHudLeftHanded(prefs.leftHanded);
    }
  } else setSceneInset(0, 0);
  if (screen === 'panel') {
    drawBackdrop(dt);
    return;
  }
  if (screen === 'help') {
    if (keyboard.presses().length) screen = 'menu';
    drawBackdrop(dt);
    drawHelp(ctx, theme, view);
    return;
  }
  // Career mode follows the account: back on once it says the player may (and has a save), off if not.
  if (screen === 'menu') {
    if (menu.career && (!account.careerAllowed || !account.career)) leaveCareer();
    else if (!menu.career && menu.careerWanted && account.careerAllowed && account.career) enterCareer();
  }
  if (screen === 'menu') {
    for (const code of keyboard.presses()) {
      if (screen !== 'menu') break;
      const role = (['A', 'B'] as TeamId[])
        .map((t) => (Object.keys(baseCfg.controls[t]) as (keyof GameConfig['controls']['A'])[]).find((k) => baseCfg.controls[t][k] === code))
        .find(Boolean);
      if (role === 'up' || role === 'down' || role === 'left' || role === 'right') sfx.move();
      if (role === 'up') menu.move(-1, 0);
      else if (role === 'down') menu.move(1, 0);
      else if (role === 'left' || role === 'right') {
        menu.move(0, role === 'left' ? -1 : 1);
        const d = menu.config(baseCfg).design;
        if (d !== selection.design) {
          selection.design = d;
          saveSelection();
        }
      }
      else if (role === 'hit') (sfx.select(), runMenuAction(menu.activate()));
    }
    if (screen !== 'menu') return;
    if (updateReady && !overlay.isOpen()) {
      updateReady = false;
      applyUpdate();
    }
    drawBackdrop(dt);
    try {
      drawMenu(ctx, theme, view, menu, document.hasFocus() ? menuNote : 'Click the game so it can hear your keys.', menuExtras());
    } catch (err) {
      // A drawing bug in one group shouldn't leave a dead screen (the open group is remembered,
      // so it would come back on every reload): go back to Play and carry on.
      console.error(err);
      if (menu.open !== 'gPlay') menu.open = 'gPlay';
      // Drawing stopped part way: clear any half-applied canvas state (clips, shadows, transforms).
      (ctx as CanvasRenderingContext2D & { reset?: () => void }).reset?.();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return;
  }

  const g = game!;
  sounds.watch(g, youTeam(g));
  online?.link.read();
  // The HUD names the opponent by their corner, with the connection's ping.
  setOnlineHud(online ? { me: online.role === 'host' ? 'A' : 'B', name: online.otherName, ping: online.link.rtt } : null);
  // A Ranked game decided: settle the ratings (once).
  if (online && g.engine.peek().phase === 'gameOver' && g.engine.peek().winner) settleRanked(g.engine.peek().winner === (online.role === 'host' ? 'A' : 'B'));
  // On the end screen the match is over: if they leave, say so there and let the player go back when ready.
  if (online?.link.gone && screen === 'gameEnd') online.left = true;
  else if (online?.link.gone && screen !== 'matchEnd') {
    // They left a Ranked match part way: the player who stayed wins it.
    if (online.link.seen && g.engine.peek().phase !== 'gameOver') settleRanked(true);
    endOnline(online.link.seen ? `${online.otherName} left the match.` : `Couldn’t connect to ${online.otherName}${online.link.error ? ` (${online.link.error})` : ''}. Try challenging again.`);
    return toMenu(menuNote);
  }
  if (online?.role === 'guest') {
    guestFrame(g, dt);
    renderGame3D(ctx, theme, view, g, 'behindB');
    renderHud(ctx, theme, view, g);
    if (screen === 'gameEnd') {
      const st = g.engine.peek();
      const ready = performance.now() - gameOverAt > 800;
      const won = st.winner === 'B';
      drawEndScreen(ctx, theme, view, {
        title: won ? 'Victory!' : 'Defeat',
        mood: won ? 'win' : 'lose',
        team: st.winner ?? 'A',
        subtitle: won ? `You beat ${online.otherName}` : `${online.otherName} wins`,
        lines: [g.cupsLeftLine(), xpNote, rematchLine()].filter(Boolean),
        prompt: ready ? rematchPrompt() : '',
        stats: online.link.final?.st ?? null,
        names: { A: online.otherName, B: 'You' },
        t: (performance.now() - gameOverAt) / 1000,
      });
      if (ready && anyPressed(['hit'])) rematchPressed();
    }
    return;
  }
  if (screen === 'playing' && paused && !online) {
    // Paused: the scene holds still under the pause card (an HTML panel, see showPause).
    renderGame3D(ctx, theme, view, g, layoutFor(g.cfg));
    renderHud(ctx, theme, view, g);
    return;
  }
  if (screen === 'playing') {
    if (online?.role === 'host') {
      const local = mergeInputs(p1Keys(), keyboard.team('B'));
      const remote = online.link.hostInput(idleInput());
      if (online.link.input) g.aim.B = { ...online.link.input.aim };
      // The guest tapped a cup for its penalty pick.
      const cupPick = online.link.takeCup();
      const picked = cupPick && g.engine.peek().penalty?.chooser === 'B' ? g.penaltyCups().find((c) => c.id === cupPick) : undefined;
      if (picked) g.chooseCup(picked.team, picked.id);
      g.rewindable = true;
      g.remoteDelay = online.link.delay;
      g.update(dt, { A: local, B: remote });
      const ph = g.engine.peek().phase;
      // A hit, or any new rules call (a bounce, a cup hit, a sink, a fault), goes at once.
      const calls = g.engine.log.length;
      const news = remote.hit || local.hit || calls !== online.logSent;
      online.logSent = calls;
      online.link.sendState((pack) => g.netState(pack), performance.now(), news, ph === 'rally' || ph === 'serveInFlight' || g.tossing);
    } else g.update(dt, debugInputs ? debugInputs(g) : liveInputs(g));
    // A drill ends when its chances are used up (or the game ends): straight to its result.
    const drill = drillProgress(g);
    if (drill?.done) {
      finishDrill(g, drill);
      return;
    }
    if (!online && !g.cfg.tutorial) replay.record(g);
    if (g.engine.peek().phase === 'gameOver') {
      recordGame();
      gameOverAt = performance.now();
      // The winning shot again, in slow motion, before the end card (local games).
      replayFrom = replayTo = 0;
      if (!online && !g.cfg.tutorial && replay.cut(g, g.engine.peek().winner!)) {
        replayFrom = gameOverAt + 1000;
        replayTo = replayFrom + Math.min(6, replay.duration(g)) * 1000;
        gameOverAt = replayTo;
      }
      screen = 'gameEnd';
      // A one-game local match is decided: go straight to its end screen (one screen, not two the same).
      if (!online && g.match.gamesToWin === 1 && g.continueMatch()) {
        screen = 'matchEnd';
        matchEndAt = gameOverAt;
      }
    }
  } else {
    g.update(dt, { A: idleInput(), B: idleInput() });
  }

  // After a game: the replay (once it starts), playing on a stand-in copy of the game.
  const nowMs = performance.now();
  const ending = screen === 'gameEnd' || screen === 'matchEnd';
  const shown = ending && replay.clip && replayFrom && nowMs >= replayFrom ? (replay.at(g, (nowMs - replayFrom) / 1000) ?? g) : g;
  renderGame3D(ctx, theme, view, shown, layoutFor(g.cfg));
  renderHud(ctx, theme, view, shown);
  if (shown !== g) drawReplayBadge(ctx, view, nowMs < replayTo);
  // The tutorial: Coach's tip for this moment.
  if (g.cfg.tutorial && screen === 'playing') drawTutorialTip(ctx, view.width, view.height, tutorialTip(g, touch.enabled), touch.enabled);
  if (g.cfg.drill && screen === 'playing') {
    const d = drillById(g.cfg.drill);
    const t = drillProgress(g);
    if (d && t) drawDrillPanel(ctx, view.width, view.height, d, t, touch.enabled);
  }
  // While the replay plays on its own, the end card waits; a press skips to it.
  if (ending && nowMs < replayTo) {
    if (nowMs > replayFrom + 250 && (anyPressed(['hit']) || takeEndClick())) {
      gameOverAt = matchEndAt = replayTo = nowMs;
      touch.clear();
    }
    dropEndPresses();
    return;
  }

  // Short pause so the final call is readable before the overlay accepts input.
  const ready = performance.now() - gameOverAt > 800;
  if (screen === 'gameEnd') {
    const st = g.engine.peek();
    const matchWinner = g.match.wins[st.winner!] + 1 >= g.match.gamesToWin;
    const lines = [g.teamLine(st.winner!), g.cupsLeftLine()];
    if (g.cfg.matchFormat === 'bestOf3') lines.push(`Games: A ${g.match.wins.A + (st.winner === 'A' ? 1 : 0)} – ${g.match.wins.B + (st.winner === 'B' ? 1 : 0)} B`);
    if (xpNote) lines.push(xpNote);
    if (online) {
      const r = rematchLine();
      if (r) lines.push(r);
    }
    lines.shift(); // the winners' names go in the subtitle
    const you = youTeam(g);
    const won = you === null || st.winner === you;
    const title = online
      ? won ? 'Victory!' : 'Defeat'
      : !matchWinner
        ? `Team ${st.winner} takes game ${g.match.games.length}`
        : you === null ? `Team ${st.winner} wins!` : won ? 'Victory!' : 'Defeat';
    drawEndScreen(ctx, theme, view, {
      title,
      mood: won ? 'win' : 'lose',
      team: st.winner!,
      subtitle: online ? (won ? `You beat ${online.otherName}` : `${online.otherName} wins`) : won ? g.teamLine(st.winner!) : `${g.teamLine(st.winner!)} win${g.solo ? 's' : ''}`,
      lines,
      prompt: ready ? (online ? rematchPrompt() : touch.visible ? 'Tap HIT' : 'Press Space / Enter or click') : '',
      stats: lastStats,
      names: online ? { A: 'You', B: online.otherName } : { A: g.teamLine('A'), B: g.teamLine('B') },
      t: (performance.now() - gameOverAt) / 1000,
    });
    if (online?.role === 'host') online.link.sendState((pack) => g.netState(pack), performance.now());
    if (!ready) dropEndPresses();
    const go = ready && (anyPressed(['hit']) || takeEndClick());
    if (go && online) {
      rematchPressed();
      return;
    }
    if (go) {
      const w = g.continueMatch();
      if (w) {
        record!.winner = w;
        record!.finishedAt = new Date().toISOString();
        store.matches.save(record!);
        screen = 'matchEnd';
        matchEndAt = performance.now();
      } else screen = 'playing';
    }
  } else if (screen === 'matchEnd') {
    const you = youTeam(g);
    const won = you === null || g.match.winner === you;
    const single = g.match.gamesToWin === 1;
    const mw = g.match.winner!;
    // A short pause first, so a hit pressed as the game ended doesn't skip past the result.
    const ready = performance.now() - matchEndAt > 800;
    drawEndScreen(ctx, theme, view, {
      title: single ? (you === null ? `Team ${mw} wins!` : won ? 'Victory!' : 'Defeat') : you === null ? `Team ${mw} wins the match!` : won ? 'Match won!' : 'Match lost',
      mood: won ? 'win' : 'lose',
      team: mw,
      subtitle: single ? spareLine(g, mw) : `${g.teamLine(mw)} · games ${g.match.wins.A} – ${g.match.wins.B}`,
      lines: [xpNote || 'Match log saved', touch.visible ? 'HIT: play again · MENU: leave' : 'R: rematch with the same players'],
      prompt: ready ? (touch.visible ? 'Tap HIT to play again' : 'Space / Enter or click: continue') : '',
      stats: record ? sumStats(record.games.map((x) => gameStats(g.cfg, x.log))) : lastStats,
      names: { A: g.teamLine('A'), B: g.teamLine('B') },
      t: (performance.now() - matchEndAt) / 1000,
    });
    if (!ready) {
      // (Drop presses made during the pause.)
      dropEndPresses();
      return;
    }
    // On a phone HIT plays again (MENU leaves); on a keyboard Space / Enter or a click goes on, R plays again.
    if (touch.visible && touch.hitPressed() && lastMatch) {
      touch.clear();
      startMatch(structuredClone(lastMatch.cfg), lastMatch.roster);
    }
    else if (anyPressed(['hit']) || takeEndClick()) leaveMatchEnd();
  }
}

/** The instant replay's tag: "REPLAY" with a blinking red dot, low in the middle (bigger while it plays on its own). */
function drawReplayBadge(c: CanvasRenderingContext2D, v: View, solo: boolean): void {
  const s = solo ? 2 : 1;
  const text = solo ? 'REPLAY · SLOW MOTION' : 'REPLAY';
  const w = pixelTypeWidth(text, s) + 28 + 8 * s;
  const h = 10 + 7 * s;
  const x = Math.round(v.width / 2 - w / 2);
  const y = Math.round(v.height - h - (touch.visible ? 14 : 52));
  c.save();
  c.fillStyle = '#0d0a08';
  c.fillRect(x - 2, y, w + 4, h);
  c.fillRect(x, y - 2, w, h + 4);
  c.fillStyle = 'rgba(20, 14, 10, 0.92)';
  c.fillRect(x, y, w, h);
  c.fillStyle = (performance.now() / 500) % 2 < 1.3 ? '#ff5a4a' : '#55261a';
  const d = 4 + 2 * s;
  c.fillRect(x + 10, Math.round(y + h / 2 - d / 2), d, d);
  pxText(c, text, x + 18 + d + (w - 28 - d) / 2, y + h / 2, s, INK.cream, 'center');
  c.restore();
}

/** "Freshman Fred won with 2 cups to spare" (or "on the last cup"): the single-game end screen's subtitle. */
function spareLine(g: Game, w: TeamId): string {
  const n = g.engine.cupsRemaining(w);
  const who = g.teamLine(w);
  return n <= 1 ? `${who} won on the last cup` : `${who} won with ${n} cups to spare`;
}
/** A click on the end screens: it does what Space / Enter does there. */
let endClick = false;
function takeEndClick(): boolean {
  const c = endClick;
  endClick = false;
  return c;
}
/** Clicks and HIT taps made while an end screen is still settling don't count. */
function dropEndPresses(): void {
  endClick = false;
  touch.clear();
}
/** Leave the match end screen: the match summary (XP for tracked players), else the menu. */
function leaveMatchEnd(): void {
  if (chapterNews) {
    const news = chapterNews;
    chapterNews = null;
    return openPanel(() => careerScreens.showChapterDone(news, () => leaveMatchEnd()));
  }
  if (record && hasTrackedPlayers(record)) {
    const rec = record;
    openPanel(() => showSummary(overlay, store, baseCfg, rec, () => toMenu()));
  } else toMenu();
}

/**
 * The pause card: real buttons, so a click (or Space / Enter on the focused
 * button) always works, even if the page around the game took the keyboard.
 * A local match stops while it's up. Online the match can't stop for the
 * other player, so it asks before leaving and the match runs on underneath.
 */
function showPause(): void {
  if (screen !== 'playing') return;
  paused = true;
  const resume = () => {
    paused = false;
    overlay.hide();
    canvas.focus();
  };
  const quit = () => {
    paused = false;
    // Leaving a Ranked match part way counts as a loss.
    if (online && game && game.engine.peek().phase !== 'gameOver') settleRanked(false);
    endOnline();
    toMenu('Match abandoned.');
  };
  const buttons = online
    ? [h('button', { class: 'primary', onclick: resume }, 'Keep playing'), h('button', { class: 'danger', onclick: quit }, 'Leave the match')]
    : [
        h('button', { class: 'primary', onclick: resume }, 'Resume'),
        h('button', { onclick: () => lastMatch && startMatch(structuredClone(lastMatch.cfg), lastMatch.roster) }, 'Restart this match'),
        h('button', { onclick: () => settingsScreen.show() }, 'Settings'),
        // The career tutorial can be skipped from here: the ladder opens.
        game?.cfg.tutorial
          ? h(
              'button',
              {
                onclick: () => {
                  paused = false;
                  const s = account.career;
                  if (s) account.setCareer({ ...s, tutorialDone: true });
                  toMenu('Tutorial skipped: the Road to Masters is open.');
                },
              },
              'Skip the tutorial',
            )
          : null,
        h('button', { class: 'danger', onclick: quit }, 'Quit to the menu'),
      ];
  overlay.show(
    h(
      'div',
      { class: 'panel pause-card' },
      h('h1', {}, online ? 'Leave the match?' : 'Paused'),
      online ? h('p', { class: 'dim' }, 'The match is still going for the other player.') : touch.enabled ? null : h('p', { class: 'dim' }, 'Space: resume · R: restart · Esc: quit'),
      h('div', { class: 'row', style: 'justify-content:center' }, ...buttons),
    ),
  );
  (overlay.root.querySelector('button.primary') as HTMLButtonElement | null)?.focus();
}

// R: restart a paused local match, or rematch after one ends.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyR' || isTyping(e.target) || online || !lastMatch) return;
  if ((screen === 'playing' && paused) || screen === 'matchEnd') startMatch(structuredClone(lastMatch.cfg), lastMatch.roster);
});
// Leaving the window mid-match pauses a local game.
window.addEventListener('blur', () => {
  if (screen === 'playing' && !online && !paused) showPause();
});

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  // Escape in a text box just leaves the box, so a half-typed name is not thrown away.
  if (isTyping(e.target)) return void (e.target as HTMLElement).blur();
  // The game uses Escape itself: keep the page around it (such as the artifact viewer) from acting on it too.
  e.preventDefault();
  e.stopPropagation();
  // Mid-match, the first Escape pauses (online: asks first, the match keeps going); the second quits.
  if (screen === 'playing' && !paused) {
    showPause();
    return;
  }
  // In Settings opened from the pause card, Escape goes back to the card rather than quitting.
  if (screen === 'playing' && paused && !online && !overlay.root.querySelector('.pause-card')) {
    showPause();
    return;
  }
  // Leaving the match end screen still shows the match summary (the XP earned).
  if (screen === 'matchEnd' && !online) {
    leaveMatchEnd();
    return;
  }
  if (screen === 'playing' || screen === 'gameEnd' || screen === 'matchEnd') {
    const finished = screen !== 'playing';
    paused = false;
    endOnline();
    toMenu(finished ? '' : 'Match abandoned.');
  } else if (screen === 'panel' && onlineScreen.isShowing()) {
    onlineScreen.close();
    toMenu();
  }
  else if (screen === 'panel' || screen === 'help') toMenu();
  else if (screen === 'menu' && menu.dropdown) menu.closeDropdown();
});

/** The menu row at a point in menu coordinates, or -1. */
function menuRowAt(mx: number, my: number, portrait: MenuKind): number {
  return menu.rows().findIndex((row) => {
    const r = rowRect(row.id, portrait);
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
  });
}
/** Pointer position in menu coordinates. */
function menuPoint(e: PointerEvent | MouseEvent) {
  const lp = localPoint(canvas, e.clientX, e.clientY);
  const sx = (lp.x * view.width) / lp.w;
  const sy = (lp.y * view.height) / lp.h;
  const L = menuLayout(view);
  return { mx: (sx - L.ox) / L.s, my: (sy - L.oy) / L.s, portrait: L.kind };
}
/** Dragging the Speed bar's thumb. */
let speedDrag = false;
// Hover and press effects on the home screen.
canvas.addEventListener('pointermove', (e) => {
  if (screen !== 'menu') {
    menu.hover = null;
    canvas.style.cursor = '';
    return;
  }
  const p = menuPoint(e);
  if (speedDrag) {
    menu.setSpeedStep(menu.speedStepAt(p.mx, p.portrait));
    return;
  }
  if (menu.dropdown) {
    const k = menu.dropdownAt(p.mx, p.my, p.portrait);
    if (k >= 0) menu.dropdown.hi = k;
    menu.hover = null;
    canvas.style.cursor = k >= 0 ? 'pointer' : '';
    return;
  }
  const i = menuRowAt(p.mx, p.my, p.portrait);
  menu.hover = i >= 0 ? menu.rows()[i].id : null;
  canvas.style.cursor = i >= 0 ? 'pointer' : '';
});
canvas.addEventListener('pointerleave', () => {
  menu.hover = null;
  canvas.style.cursor = '';
});
canvas.addEventListener('pointerdown', (e) => {
  if (screen !== 'menu' || menu.dropdown) return;
  const p = menuPoint(e);
  const i = menuRowAt(p.mx, p.my, p.portrait);
  if (i < 0) return;
  const id = menu.rows()[i].id;
  menu.pressed(id);
  // Drag along the Speed bar to slide through the spectrum.
  if (id === 'speed') {
    speedDrag = true;
    menu.focus('speed');
    menu.setSpeedStep(menu.speedStepAt(p.mx, p.portrait));
    canvas.setPointerCapture?.(e.pointerId);
  }
});
canvas.addEventListener('pointerup', () => {
  speedDrag = false;
});
canvas.addEventListener('pointercancel', () => {
  speedDrag = false;
});

canvas.addEventListener('click', (e) => {
  const lp = localPoint(canvas, e.clientX, e.clientY);
  const sx = (lp.x * view.width) / lp.w;
  const sy = (lp.y * view.height) / lp.h;
  if (screen === 'help') {
    screen = 'menu';
    return;
  }
  // On the end screens a click goes on (touch play has its HIT and MENU buttons for that).
  if ((screen === 'gameEnd' || screen === 'matchEnd') && !touch.visible) {
    endClick = true;
    return;
  }
  if (screen === 'menu') {
    const L = menuLayout(view);
    const mx = (sx - L.ox) / L.s;
    const my = (sy - L.oy) / L.s;
    // An open drop-down list takes the click: an entry picks it, anywhere else closes the list.
    if (menu.dropdown) {
      const k = menu.dropdownAt(mx, my, L.kind);
      const own = menu.dropdown.id;
      if (k >= 0) {
        sfx.select();
        menu.chooseDropdown(k);
        return;
      }
      menu.closeDropdown();
      const j = menuRowAt(mx, my, L.kind);
      if (j < 0 || menu.rows()[j].id === own) return;
    }
    const i = menuRowAt(mx, my, L.kind);
    if (i >= 0) (sfx.select(), runMenuAction(menu.click(i, mx, L.kind)));
  } else if (screen === 'playing' && game) {
    // Against the CPU, the human can't make the CPU's penalty choice for it.
    const pen = game.engine.peek().penalty;
    if (pen && cpuLeads(game, pen.chooser)) return;
    // Online, each device picks only for its own team; the guest's pick goes to the host (its own
    // game is a mirror, so picking there changed nothing: a phone guest couldn't choose a cup).
    if (online && pen && pen.chooser !== (online.role === 'host' ? 'A' : 'B')) return;
    const cup = pickCup3D(game, game.penaltyCups(), sx, sy);
    if (!cup) return;
    if (online?.role === 'guest') {
      online.link.event('cup', { c: cup.id });
      game.penaltyCursor = Math.max(0, game.penaltyCups().findIndex((c) => c.id === cup.id));
    } else game.chooseCup(cup.team, cup.id);
  }
});

/** A short note over the game (sound on/off and the like). (The ping lives in the HUD, by the opponent's name.) */
let flashNote: { text: string; at: number } | null = null;
function flash(text: string): void {
  flashNote = { text, at: performance.now() };
}
function drawToasts(): void {
  ctx.save();
  ctx.textBaseline = 'middle';
  if (flashNote) {
    const t = (performance.now() - flashNote.at) / 1000;
    if (t > 1.4) flashNote = null;
    else {
      ctx.globalAlpha = Math.min(1, (1.4 - t) * 3);
      ctx.font = theme.fonts.bar;
      ctx.textAlign = 'center';
      const pixel = canPixelType(flashNote.text);
      // Big letters when they fit across the screen, else small ones.
      const sc = pixel && pixelTypeWidth(flashNote.text, 2) + 68 < view.width ? 2 : 1;
      const w = (pixel ? pixelTypeWidth(flashNote.text, sc) : ctx.measureText(flashNote.text).width) + 28;
      const x = view.width / 2;
      ctx.fillStyle = 'rgba(10, 9, 8, 0.85)';
      ctx.fillRect(x - w / 2, 120, w, 30);
      ctx.strokeStyle = theme.colors.gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2 + 1, 121, w - 2, 28);
      pxText(ctx, flashNote.text, x, 135, sc, flatInk(theme.colors.text), 'center', view.width - 40, theme.fonts.bar, theme.colors.text);
    }
  }
  ctx.restore();
}

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  // The next frame is booked first, so one bad frame can't stop the game for good.
  requestAnimationFrame(loop);
  if (sizedAs !== `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`) resize();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  try {
    frame(dt);
    drawToasts();
  } finally {
    keyboard.endFrame();
    touch.endFrame();
  }
}
requestAnimationFrame(loop);
