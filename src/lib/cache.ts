/**
 * The shelf as this device last saw it: every query result, kept in IndexedDB and read into memory before the
 * first render. The app opens on this snapshot and the live answers replace it as they arrive.
 */

/** Set by vite.config.ts from the backend's source. A snapshot saved by other query code is not trusted. */
declare const __DATA_VERSION__: string;

const DB = "shelf";
const STORE = "snapshot";
/** localStorage flag: this device holds a snapshot worth waiting for. Without it the app renders at once. */
const MARK = "shelf-snapshot";
const MAX_AGE_MS = 45 * 24 * 3600_000;
const HYDRATE_BUDGET_MS = 400;

type Row = { key: string; value: unknown; at: number; v: string };

const mem = new Map<string, unknown>();
const dirty = new Set<string>();
let db: Promise<IDBDatabase> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function open() {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

const settled = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

async function load() {
  const tx = (await open()).transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  const rows = await new Promise<Row[]>((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as Row[]);
    req.onerror = () => reject(req.error);
  });
  const cutoff = Date.now() - MAX_AGE_MS;
  for (const r of rows) {
    if (r.v !== __DATA_VERSION__ || r.at < cutoff) store.delete(r.key);
    // A live answer that beat a slow read is newer than the row.
    else if (!mem.has(r.key)) mem.set(r.key, r.value);
  }
}

/** Read the snapshot into memory. Resolves quickly either way: a slow or broken store must not hold the app back. */
export async function hydrate() {
  try {
    if (localStorage.getItem(MARK) === null) return;
    await Promise.race([load(), new Promise((resolve) => setTimeout(resolve, HYDRATE_BUDGET_MS))]);
  } catch {
    /* no snapshot: the app loads from the network as before */
  }
}

export const hasSnapshot = () => mem.size > 0;

export function recall<T>(key: string) {
  return mem.get(key) as T | undefined;
}

export function remember(key: string, value: unknown) {
  if (mem.get(key) === value) return;
  mem.set(key, value);
  dirty.add(key);
  timer ??= setTimeout(() => void flush(), 500);
}

async function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (!dirty.size) return;
  const keys = [...dirty];
  dirty.clear();
  try {
    const tx = (await open()).transaction(STORE, "readwrite");
    const at = Date.now();
    for (const key of keys) if (mem.has(key)) tx.objectStore(STORE).put({ key, value: mem.get(key), at, v: __DATA_VERSION__ } satisfies Row);
    await settled(tx);
    localStorage.setItem(MARK, "1");
  } catch {
    /* private mode or a full disk: the snapshot is a convenience, never a requirement */
  }
}

/** Drop everything: on sign-out, and when a snapshot turns out to be unusable. */
export async function forget() {
  mem.clear();
  dirty.clear();
  try {
    localStorage.removeItem(MARK);
    const tx = (await open()).transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await settled(tx);
  } catch {
    /* nothing stored */
  }
}

if (typeof document !== "undefined") {
  // The debounce would lose the last change when the tab is closed or backgrounded.
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void flush());
}
