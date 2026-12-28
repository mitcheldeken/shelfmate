import { useMemo, useSyncExternalStore } from "react";
import { KINDS, scopeToKind, type Kind, type KindScope } from "../../shared/kind";

// The shelf the owner is standing at: fiction or non-fiction. One choice for the whole app, kept on
// this device, so the shelf, Next and the compare picker all show the same kind.
const KEY = "shelf-kind";
const listeners = new Set<() => void>();
let current: Kind | undefined;

function read(): Kind {
  if (current) return current;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    /* private mode: the choice lasts for this visit */
  }
  current = KINDS.includes(stored as Kind) ? (stored as Kind) : "fiction_book";
  return current;
}

export function setKind(kind: Kind) {
  current = kind;
  try {
    localStorage.setItem(KEY, kind);
  } catch {
    /* see read() */
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  // Another tab changed shelves: follow it, so two tabs never disagree about what "best fit" ranks.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    current = undefined;
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** The books of the shelf in view, out of any pool of books (the whole shelf, one list). */
export function useKindScope<B extends { medium?: string }>(books: B[]): KindScope<B> {
  const wanted = useSyncExternalStore(subscribe, read, () => "fiction_book" as Kind);
  return useMemo(() => scopeToKind(books, wanted), [books, wanted]);
}
