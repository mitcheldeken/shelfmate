/**
 * Undo and redo for one editing surface, kept in memory for the session. An entry is a pair of steps: `undo` takes
 * a change back, `redo` makes it again. The change itself is made by whoever records the entry, so it shows at once.
 *
 * Steps run one after another, each waiting for the one before it. A step that needs the server's answer before the
 * next may run (putting a removed row back gives it a new id) returns a promise; the others just fire and return.
 */
export type Entry = {
  /** One word for the buttons' tooltips: "move", "delete". */
  label: string;
  undo: () => unknown;
  redo: () => unknown;
};

/** What the undo and redo buttons would do next; `null` when there is nothing to do. */
export type HistoryState = { undo: string | null; redo: string | null };

export type History = ReturnType<typeof createHistory>;

export function createHistory(limit = 200) {
  const past: Entry[] = [];
  const future: Entry[] = [];
  const listeners = new Set<() => void>();
  let state: HistoryState = { undo: null, redo: null };
  let queue: Promise<void> = Promise.resolve();

  const changed = () => {
    state = { undo: past.at(-1)?.label ?? null, redo: future.at(-1)?.label ?? null };
    for (const l of listeners) l();
  };

  /** Forget an entry, wherever it is: its change never happened, or can no longer be taken back. */
  const drop = (entry: Entry) => {
    for (const stack of [past, future]) {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    }
    changed();
  };

  const run = (entry: Entry, step: "undo" | "redo") => {
    queue = queue.then(async () => {
      if (!past.includes(entry) && !future.includes(entry)) return; // dropped while it waited
      try {
        await entry[step]();
      } catch (err) {
        drop(entry); // a step that failed cannot be trusted to run the other way
        console.error(`${step} failed`, err);
      }
    });
    return queue;
  };

  return {
    /** Record a change that has just been made. Anything undone before it can no longer be redone. */
    push(entry: Entry) {
      past.push(entry);
      if (past.length > limit) past.shift();
      future.length = 0;
      changed();
      return entry;
    },
    /** Take back the latest change. Resolves when its step has run. */
    undo() {
      const entry = past.pop();
      if (!entry) return queue;
      future.push(entry);
      changed();
      return run(entry, "undo");
    },
    redo() {
      const entry = future.pop();
      if (!entry) return queue;
      past.push(entry);
      changed();
      return run(entry, "redo");
    },
    drop,
    /** The entry undo would take back next. */
    peek: () => past.at(-1),
    /** For `useSyncExternalStore`: the same object until something changes. */
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/**
 * Ids that change under an entry. Undoing a removal inserts the row again and the server gives it a new id, so an
 * entry recorded with the old id must find the new one. `alias` notes the replacement, `resolve` follows the chain.
 */
export function createIds() {
  const next = new Map<string, string>();
  const resolve = <T extends string>(id: T): T => {
    let cur: string = id;
    while (next.has(cur)) cur = next.get(cur)!;
    return cur as T;
  };
  return {
    resolve,
    alias(old: string, now: string) {
      const cur = resolve(old);
      if (cur !== now && resolve(now) !== cur) next.set(cur, now);
    },
  };
}
