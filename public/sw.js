// Opens the app from this device instead of the network.
//
// - A page load gets the stored shell (index.html) at once. A fresh copy is fetched behind it and used on the
//   next load.
// - An open page asks for the newest shell ("check-shell") and reloads itself onto it at a quiet moment
//   (src/lib/update.ts), so a new deploy also reaches an app that is resumed and never loaded.
// - Files under /assets/ carry a content hash in their name and never change: stored once, served from here after.
// - Everything else (the Convex connection, cover images, other origins) is left alone.

const SHELL = "shelf-shell-v1";
const ASSETS = "shelf-assets-v1";
const MAX_ASSETS = 60; // a few builds' worth; the oldest go first

self.addEventListener("install", (event) => {
  event.waitUntil(refreshShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== SHELL && name !== ASSETS) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Every route is the same single-page shell. A path with an extension is a file, not a route.
  if (req.mode === "navigate" && !/\.[a-z0-9]+$/i.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const stored = await (await caches.open(SHELL)).match("/");
        const fresh = refreshShell();
        if (!stored) return fresh;
        event.waitUntil(fresh.catch(() => {}));
        return stored;
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) event.respondWith(asset(req));
});

// A page asks which shell is the newest. Fetch it and its files first, so the page can load it from this device;
// offline, the answer is the shell stored on the last load, which may already be newer than the page.
self.addEventListener("message", (event) => {
  const port = event.ports && event.ports[0];
  if (!port || !event.data || event.data.type !== "check-shell") return;
  event.waitUntil(
    (async () => {
      await refreshShell().catch(() => {});
      const stored = await (await caches.open(SHELL)).match("/");
      port.postMessage({ assets: stored ? assetPaths(await stored.text()) : null });
    })(),
  );
});

/** The built files a shell names. `shellAssets` in src/lib/update.ts reads a shell the same way. */
function assetPaths(html) {
  return [...new Set(html.match(/\/assets\/[^"'\s>)]+/g) || [])];
}

/** Fetch the current shell, store it, and store the scripts and styles it names so the next load needs no network. */
async function refreshShell() {
  const res = await fetch("/", { cache: "no-cache" });
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const html = await res.clone().text();
  const assets = await caches.open(ASSETS);
  await Promise.all(
    assetPaths(html).map(async (path) => {
      if (await assets.match(path)) return;
      const file = await fetch(path).catch(() => null);
      if (file && file.ok) await assets.put(path, file);
    }),
  );
  // The shell goes in after its files: a page told about it can then load all of it from here.
  await (await caches.open(SHELL)).put("/", res.clone());
  await trim(assets);
  return res;
}

async function asset(req) {
  const assets = await caches.open(ASSETS);
  const stored = await assets.match(req.url);
  if (stored) return stored;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") {
    await assets.put(req.url, res.clone());
    await trim(assets);
  }
  return res;
}

async function trim(cache) {
  const keys = await cache.keys(); // oldest first
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(key);
}
