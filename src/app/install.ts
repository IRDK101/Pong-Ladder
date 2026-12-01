// Pong Zimulator as an app: the website can be installed on phones, tablets and
// computers (its own icon, full screen, starts offline). This registers the
// service worker, catches the browser's install offer, and shows the "Get the
// app" screen: an Install button where the browser offers one, or the steps for
// this device (iPhones and iPads install from Safari's Share menu).

import { h, type Overlay } from '../ui/dom';

/** The public website, where the game can be installed from. */
export const SITE_URL = 'https://irdk101.github.io/Pong-Ladder/';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPrompt | null = null;
let installed = false;
let menuChanged: () => void = () => {};
/** Redraws the Get the app screen while it's open. */
let screenChanged: () => void = () => {};
const changed = () => (menuChanged(), screenChanged());

/** Running as the installed app (not in a browser tab). */
export function isApp(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return !!nav.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
}

/** This page can be installed: it is the website (it has the app manifest), served over http(s). */
export function installable(): boolean {
  return !!document.querySelector('link[rel="manifest"]') && /^https?:$/.test(location.protocol);
}

export function setupApp(onChange: () => void): void {
  menuChanged = onChange;
  if (!installable()) return;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          // Hand over what this visit already loaded (the game's code, fonts), so the app starts offline.
          const urls = [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((r) => r.name)].filter((u) => u.startsWith(location.origin));
          reg.active?.postMessage({ cache: urls });
        })
        .catch(() => {});
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    offer = null;
    changed();
  });
}

/** A short line for the menu row. */
export function appHint(): string {
  if (isApp()) return 'you’re in the app';
  if (installed) return 'installed';
  if (!installable()) return 'from the website';
  return offer ? 'install now' : 'add to home screen';
}

type Device = 'ios' | 'android' | 'desktop';
function device(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/** The "Get the app" screen. */
export function showInstall(overlay: Overlay, back: () => void): void {
  const render = () => {
    const steps = (list: string[]) => h('ol', { class: 'install-steps' }, ...list.map((s) => h('li', {}, s)));
    let body: HTMLElement[];
    if (isApp()) {
      body = [h('p', {}, 'You’re playing the installed app. It updates itself whenever you open it online.')];
    } else if (!installable()) {
      body = [
        h('p', {}, 'Install the game from its website, then it lives on your home screen like any other app:'),
        h('p', {}, h('a', { href: SITE_URL, target: '_blank', rel: 'noopener' }, SITE_URL)),
        h('p', { class: 'dim' }, 'Open that link on the phone, tablet or computer you want it on, then choose More → Get the app there.'),
      ];
    } else if (installed) {
      body = [h('p', {}, 'Installed! Find Pong Zimulator on your home screen or in your apps.')];
    } else if (offer) {
      body = [
        h('p', {}, 'Add Pong Zimulator to this device: its own icon, full screen, and it starts even without a connection (online play still needs one).'),
        h(
          'button',
          {
            class: 'primary',
            onclick: async () => {
              const o = offer;
              if (!o) return;
              await o.prompt().catch(() => {});
              const res = await o.userChoice.catch(() => null);
              if (res?.outcome === 'accepted') installed = true;
              offer = null;
              render();
            },
          },
          'Install the app',
        ),
      ];
    } else {
      const d = device();
      body = [
        h('p', {}, 'Add Pong Zimulator to this device: its own icon, full screen, and it starts even without a connection (online play still needs one).'),
        d === 'ios'
          ? steps(['Open this page in Safari.', 'Tap the Share button (the square with an arrow).', 'Scroll down and tap “Add to Home Screen”, then “Add”.'])
          : d === 'android'
            ? steps(['Open this page in Chrome.', 'Tap the ⋮ menu at the top right.', 'Tap “Install app” (or “Add to Home screen”).'])
            : steps(['Open this page in Chrome or Edge.', 'Click the install icon at the right end of the address bar (or the ⋮ menu → “Install Pong Zimulator”).', 'It opens in its own window and appears with your apps.']),
        h('p', { class: 'dim' }, 'Your profile, characters and career come with you: sign in inside the app the same way.'),
      ];
    }
    overlay.show(
      h('div', { class: 'panel', style: 'max-width:620px' }, h('div', { class: 'row spread' }, h('h1', {}, 'Get the app'), h('button', { onclick: () => back() }, 'Back')), ...body),
      true,
    );
  };
  screenChanged = () => {
    if (overlay.isOpen()) render();
  };
  render();
}

/**
 * Updates for the installed app. Phones keep an installed app suspended, so reopening it shows the
 * page that was already loaded, however old. Whenever the app comes back on screen (and every few
 * minutes) this asks the website which build is current; if it's newer than the one running,
 * `onUpdate` is called (the game reloads at once on the menu, or offers an update button).
 */
export function watchForUpdates(onUpdate: () => void): void {
  if (!installable()) return;
  const running = (document.querySelector('script[type="module"][src]') as HTMLScriptElement | null)?.src.match(/index-[\w-]+\.js/)?.[0];
  if (!running) return;
  let told = false;
  let busy = false;
  const check = async () => {
    if (told || busy || document.visibilityState !== 'visible' || !navigator.onLine) return;
    busy = true;
    try {
      const html = await (await fetch(`./?v=${Date.now()}`, { cache: 'no-store' })).text();
      const live = html.match(/index-[\w-]+\.js/)?.[0];
      if (live && live !== running) {
        told = true;
        onUpdate();
      }
    } catch {
      /* offline or the site is down: try again later */
    } finally {
      busy = false;
    }
  };
  document.addEventListener('visibilitychange', () => void check());
  window.addEventListener('focus', () => void check());
  setInterval(() => void check(), 5 * 60_000);
  setTimeout(() => void check(), 4000);
}

/** Load the new version (the service worker hands over the fresh page). */
export function applyUpdate(): void {
  location.reload();
}
