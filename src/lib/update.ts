/**
 * Getting a new deploy onto a device that never reloads.
 *
 * An installed app is resumed, not loaded, so it can run one build for weeks. This asks the service worker
 * (public/sw.js) whether a newer shell exists: when the app comes back to the front, shortly after it opens, and
 * every half hour while it stays open. The worker fetches the shell, stores it with its files, and names them.
 *
 * A newer shell is then loaded at a moment that costs nothing:
 *   - on coming back after a minute or more away, before anything has been touched;
 *   - while the app sits in the background for a minute;
 *   - otherwise on the next move to another page, which becomes a full load.
 * Never while a field has the cursor, a dialog is open, an editor has unsaved text or a change is still being sent.
 */

/** How long the app must have been out of sight before a reload on return is no interruption. */
export const AWAY_MS = 60_000;
/** Coming to the front happens in bursts (tab switches); one question a minute is plenty. */
const CHECK_GAP_MS = 60_000;
/** For a tab that stays in front all day. */
const CHECK_EVERY_MS = 30 * 60_000;
const ANSWER_BUDGET_MS = 15_000;
/** sessionStorage: the shell this tab last reloaded for. A reload that did not land on it must not repeat. */
const TRIED = "shelf-update-tried";

/** The built files a shell names, sorted and without repeats. The same pattern as `refreshShell` in public/sw.js. */
export function shellAssets(html: string): string[] {
  return [...new Set(html.match(/\/assets\/[^"'\s>)]+/g) ?? [])].sort();
}

/** Whether `fresh` is another build than the one running. An unknown side is never "newer". */
export function isNewer(running: readonly string[], fresh: readonly string[] | null | undefined): boolean {
  if (!running.length || !fresh?.length) return false;
  return running.length !== fresh.length || running.some((path, i) => path !== fresh[i]);
}

/** Whether loading the newer shell right now would cost the owner nothing. */
export function quietMoment(s: { awayMs: number; touched: boolean; busy: boolean }): boolean {
  return s.awayMs >= AWAY_MS && !s.touched && !s.busy;
}

type Router = {
  subscribe: (event: "onResolved", fn: (e: { pathChanged: boolean; fromLocation?: unknown }) => void) => () => void;
};

/** The files this page was loaded with, read from its own script and stylesheet tags. */
function runningAssets(): string[] {
  const paths: string[] = [];
  for (const el of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src], link[href]")) {
    const path = new URL("src" in el ? el.src : el.href, location.href).pathname;
    if (path.startsWith("/assets/")) paths.push(path);
  }
  return [...new Set(paths)].sort();
}

/** Ask the worker for the newest shell's files. `null` when there is no worker, or it does not answer. */
function askWorker(): Promise<string[] | null> {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), ANSWER_BUDGET_MS);
    channel.port1.onmessage = (e: MessageEvent<{ assets?: string[] | null }>) => {
      clearTimeout(timer);
      resolve(Array.isArray(e.data?.assets) ? [...e.data.assets].sort() : null);
    };
    worker.postMessage({ type: "check-shell" }, [channel.port2]);
  });
}

/** Something on screen would be lost or interrupted by a reload. */
function occupied(): boolean {
  const el = document.activeElement;
  const typing = el instanceof HTMLElement && (el.isContentEditable || el.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit])"));
  return typing || document.querySelector("[role=dialog], [data-unsaved]") !== null;
}

/**
 * Start watching for a newer deploy. `sending` says whether a change is still on its way to the server.
 * Production only: without the service worker there is nothing to ask.
 */
export function watchForUpdates({ router, sending }: { router: Router; sending: () => boolean }) {
  if (!("serviceWorker" in navigator)) return;
  const running = runningAssets();
  if (!running.length) return;

  let fresh: string[] | null = null; // a newer shell, stored on this device and ready to load
  let lastCheck = 0;
  let hiddenAt: number | null = null;
  let touched = false; // since the app opened or last came to the front
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  const busy = () => occupied() || sending();

  async function check(): Promise<boolean> {
    if (fresh) return true;
    if (Date.now() - lastCheck < CHECK_GAP_MS) return false;
    lastCheck = Date.now();
    // The worker's own file changes rarely; this picks that up without a page load too.
    void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
    const answer = await askWorker();
    if (isNewer(running, answer)) fresh = answer;
    return fresh !== null;
  }

  function load() {
    if (!fresh) return;
    try {
      const mark = fresh.join(" ");
      if (sessionStorage.getItem(TRIED) === mark) return;
      sessionStorage.setItem(TRIED, mark);
    } catch {
      return; // no storage, so no guard against reloading in a loop: leave it to the next ordinary load
    }
    location.reload();
  }

  const note = () => (touched = true);
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"] as const) window.addEventListener(type, note, { capture: true, passive: true });

  /** The app is in front: ask, and load a newer shell if nothing has been touched by the time the answer is in. */
  const front = (awayMs: number) => void check().then((ready) => ready && quietMoment({ awayMs, touched, busy: busy() }) && load());

  document.addEventListener("visibilitychange", () => {
    clearTimeout(hiddenTimer);
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      // Out of sight with a newer shell waiting: load it there, where nobody sees the reload.
      if (fresh) hiddenTimer = setTimeout(() => document.visibilityState === "hidden" && !busy() && load(), AWAY_MS);
    } else {
      touched = false;
      front(hiddenAt === null ? 0 : Date.now() - hiddenAt);
    }
  });
  // A page restored from the back/forward cache was out of sight for an unknown time; treat it as a short one.
  window.addEventListener("pageshow", (e) => e.persisted && front(0));
  setInterval(() => document.visibilityState === "visible" && void check(), CHECK_EVERY_MS);

  // Moving to another page starts that page afresh anyway, so it may as well be the new build.
  router.subscribe("onResolved", (e) => {
    if (fresh && e.fromLocation && e.pathChanged && !busy()) load();
  });

  // Just opened: the stored shell may be a deploy behind. Nothing has been touched yet, so this counts as time away.
  const opened = () => front(Number.POSITIVE_INFINITY);
  if (document.readyState === "complete") opened();
  else window.addEventListener("load", opened, { once: true });
}
