/**
 * What each mutation does to the queries on screen, applied the moment it is called. The server's answer replaces
 * the guess when it lands, and a rejected mutation rolls it back. Each update mirrors its handler in convex/.
 */
import type { OptimisticLocalStore, OptimisticUpdate } from "convex/browser";
import { getFunctionName, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id, TableNames } from "../../convex/_generated/dataModel";
import { PALETTE } from "../../shared/palette";

type Store = OptimisticLocalStore;
type Shelf = FunctionReturnType<typeof api.books.list>;
type ShelfBook = Shelf[number];
type Lists = FunctionReturnType<typeof api.lists.all>;
type Board = NonNullable<FunctionReturnType<typeof api.boards.get>>;
type BoardCards = FunctionReturnType<typeof api.boards.all>;
type Queue = FunctionReturnType<typeof api.council.queue>;
type CouncilStatus = "awaiting" | "partial" | "scored";

const updates = new Map<string, OptimisticUpdate<never>>();

function on<M extends FunctionReference<"mutation">>(mutation: M, update: OptimisticUpdate<FunctionArgs<M>>) {
  updates.set(getFunctionName(mutation), update as OptimisticUpdate<never>);
}

export function optimisticUpdateFor<M extends FunctionReference<"mutation">>(mutation: M) {
  return updates.get(getFunctionName(mutation)) as OptimisticUpdate<FunctionArgs<M>> | undefined;
}

/**
 * A row the server has not confirmed yet. Its id is derived from the mutation's arguments, so replaying the
 * update gives the same row. The id means nothing to the server: keep these rows out of further mutations.
 */
const pendingId = <T extends TableNames>(seed: string) => `pending:${seed}` as Id<T>;
export const isPending = (id: string) => id.startsWith("pending:");

// ---------- the queries an update can touch ----------

function shelf(store: Store, edit: (books: Shelf) => Shelf) {
  const cur = store.getQuery(api.books.list, {});
  if (cur) store.setQuery(api.books.list, {}, edit(cur));
}

/** Patch a book wherever it is loaded: its row on the shelf and its open detail sheet. */
function book(store: Store, bookId: Id<"books">, patch: Partial<ShelfBook>) {
  shelf(store, (books) => books.map((b) => (b._id === bookId ? { ...b, ...patch } : b)));
  const detail = store.getQuery(api.books.get, { bookId });
  if (detail) store.setQuery(api.books.get, { bookId }, { ...detail, ...patch });
}

const findBook = (store: Store, bookId: Id<"books">) =>
  store.getQuery(api.books.list, {})?.find((b) => b._id === bookId) ?? store.getQuery(api.books.get, { bookId }) ?? undefined;

function lists(store: Store, edit: (lists: Lists) => Lists) {
  const cur = store.getQuery(api.lists.all, {});
  if (cur) store.setQuery(api.lists.all, {}, edit(cur));
}

function membership(store: Store, listId: Id<"lists">, bookId: Id<"books">, member: boolean) {
  const b = findBook(store, bookId);
  if (!b || b.listIds.includes(listId) === member) return;
  book(store, bookId, { listIds: member ? [...b.listIds, listId] : b.listIds.filter((l) => l !== listId) });
  lists(store, (ls) => ls.map((l) => (l._id === listId ? { ...l, count: Math.max(0, l.count + (member ? 1 : -1)) } : l)));
}

/** Every board that is loaded. Item mutations carry an item id, not their board. */
function boards(store: Store, edit: (board: Board) => Board) {
  for (const { args, value } of store.getAllQueries(api.boards.get)) if (value) store.setQuery(api.boards.get, args, edit(value));
}

function boardCards(store: Store, edit: (cards: BoardCards) => BoardCards) {
  const cur = store.getQuery(api.boards.all, {});
  if (cur) store.setQuery(api.boards.all, {}, edit(cur));
}

/** Move one book between the council's counters; `null` is "not on the shelf". */
function queue(store: Store, from: string | null, to: CouncilStatus | null) {
  const cur = store.getQuery(api.council.queue, {});
  if (!cur || from === to) return;
  const next: Queue = { ...cur };
  if (from === "awaiting" || from === "partial" || from === "scored") next[from] = Math.max(0, next[from] - 1);
  if (to) next[to] += 1;
  store.setQuery(api.council.queue, {}, next);
}

// ---------- books ----------

on(api.books.add, (store, { hit, listId }) => {
  const books = store.getQuery(api.books.list, {});
  if (!books) return;
  const dup = hit.olWorkKey ? books.find((b) => b.olWorkKey === hit.olWorkKey) : undefined;
  if (dup) {
    if (listId) membership(store, listId, dup._id, true);
    return;
  }
  const now = Date.now();
  const coverSourceUrl = hit.olCoverId ? `https://covers.openlibrary.org/b/id/${hit.olCoverId}-L.jpg` : hit.coverUrl;
  const pending: ShelfBook = {
    _id: pendingId<"books">(hit.key),
    _creationTime: now,
    title: hit.title,
    subtitle: hit.subtitle,
    authors: [...new Set(hit.authors)].slice(0, 3),
    year: hit.year,
    pages: hit.pages,
    isbn: hit.isbn,
    olWorkKey: hit.olWorkKey,
    olCoverId: hit.olCoverId,
    googleId: hit.googleId,
    coverSourceUrl,
    subjects: hit.subjects,
    medium: "fiction_book",
    evidenceStatus: "fetching",
    councilStatus: "awaiting",
    addedAt: now,
    coverUrl: coverSourceUrl ?? null,
    evidence: undefined,
    enrichment: null,
    listIds: listId ? [listId] : [],
  };
  store.setQuery(api.books.list, {}, [pending, ...books]);
  if (listId) lists(store, (ls) => ls.map((l) => (l._id === listId ? { ...l, count: l.count + 1 } : l)));
  queue(store, null, "awaiting");
});

on(api.books.remove, (store, { bookId }) => {
  const b = store.getQuery(api.books.list, {})?.find((x) => x._id === bookId);
  if (!b) return;
  shelf(store, (books) => books.filter((x) => x._id !== bookId));
  lists(store, (ls) => ls.map((l) => (b.listIds.includes(l._id) ? { ...l, count: Math.max(0, l.count - 1) } : l)));
  boards(store, (bd) => ({ ...bd, items: bd.items.filter((i) => i.bookId !== bookId) }));
  queue(store, b.councilStatus, null);
});

on(api.books.setCoverColor, (store, { bookId, color }) => {
  if (/^#[0-9a-f]{6}$/i.test(color)) book(store, bookId, { coverColor: color });
});

on(api.books.setCoverAspect, (store, { bookId, aspect }) => {
  if (aspect >= 0.2 && aspect <= 5) book(store, bookId, { coverAspect: aspect });
});

on(api.books.refetchEvidence, (store, { bookId }) => book(store, bookId, { evidenceStatus: "fetching" }));

on(api.books.rejudge, (store, { bookId }) => {
  const b = findBook(store, bookId);
  if (!b) return;
  book(store, bookId, { enrichment: null, councilStatus: "awaiting", evidenceStatus: "fetching" });
  const detail = store.getQuery(api.books.get, { bookId });
  if (detail) store.setQuery(api.books.get, { bookId }, { ...detail, judges: [] });
  queue(store, b.councilStatus, "awaiting");
});

on(api.books.updateMeta, (store, { bookId, title, subtitle, creators, year, pages, medium }) => {
  const patch: Partial<ShelfBook> = {};
  if (title?.trim()) patch.title = title.trim();
  if (subtitle !== undefined) patch.subtitle = subtitle.trim() || undefined;
  if (creators) {
    const clean = creators.map((c) => ({ name: c.name.trim(), role: c.role })).filter((c) => c.name);
    const authors = clean.filter((c) => c.role === "author").map((c) => c.name);
    if (!authors.length) return; // the server refuses a book without an author
    patch.creators = clean;
    patch.authors = authors;
  }
  if (year !== undefined) patch.year = year ?? undefined;
  if (pages !== undefined) patch.pages = pages ?? undefined;
  if (medium) patch.medium = medium;
  book(store, bookId, patch);
});

on(api.books.chooseCover, (store, { bookId, url, olCoverId }) => {
  if (!/^https:\/\//.test(url)) return;
  book(store, bookId, { coverUrl: url, coverSourceUrl: url, olCoverId, coverStorageId: undefined, coverColor: undefined });
});

// ---------- lists ----------

on(api.lists.create, (store, { name, color }) => {
  const now = Date.now();
  lists(store, (ls) => [
    ...ls,
    { _id: pendingId<"lists">(name), _creationTime: now, name: name.trim() || "Untitled list", color: color ?? PALETTE[ls.length % PALETTE.length], createdAt: now, count: 0 },
  ]);
});

on(api.lists.update, (store, { listId, name, color }) => {
  lists(store, (ls) => ls.map((l) => (l._id === listId ? { ...l, ...(name !== undefined && { name }), ...(color !== undefined && { color }) } : l)));
});

on(api.lists.remove, (store, { listId }) => {
  lists(store, (ls) => ls.filter((l) => l._id !== listId));
  shelf(store, (books) => books.map((b) => (b.listIds.includes(listId) ? { ...b, listIds: b.listIds.filter((l) => l !== listId) } : b)));
  for (const { args, value } of store.getAllQueries(api.books.get)) {
    if (value?.listIds.includes(listId)) store.setQuery(api.books.get, args, { ...value, listIds: value.listIds.filter((l) => l !== listId) });
  }
  boards(store, (bd) => ({ ...bd, items: bd.items.map((i) => (i.listId === listId ? { ...i, listId: undefined } : i)) }));
});

on(api.lists.setMembership, (store, { listId, bookId, member }) => membership(store, listId, bookId, member));

// ---------- boards ----------

on(api.boards.rename, (store, { boardId, name }) => {
  const cur = store.getQuery(api.boards.get, { boardId });
  if (cur) store.setQuery(api.boards.get, { boardId }, { ...cur, board: { ...cur.board, name } });
  boardCards(store, (cards) => cards.map((c) => (c._id === boardId ? { ...c, name } : c)));
});

on(api.boards.remove, (store, { boardId }) => boardCards(store, (cards) => cards.filter((c) => c._id !== boardId)));

on(api.boards.addItem, (store, a) => {
  const cur = store.getQuery(api.boards.get, { boardId: a.boardId });
  if (!cur || (a.kind === "book" && cur.items.some((i) => i.bookId === a.bookId))) return;
  const z = a.kind === "zone" ? 0 : Math.max(0, ...cur.items.map((i) => i.z)) + 1;
  const color = a.color ?? (a.kind === "zone" ? PALETTE[cur.items.filter((i) => i.kind === "zone").length % PALETTE.length] : undefined);
  const _id = pendingId<"boardItems">(`${a.kind}:${a.bookId ?? ""}:${a.x}:${a.y}`);
  store.setQuery(api.boards.get, { boardId: a.boardId }, { ...cur, items: [...cur.items, { ...a, color, z, _id, _creationTime: Date.now() }] });
});

on(api.boards.moveItems, (store, { moves }) => {
  const byId = new Map(moves.map((m) => [m.id, m]));
  const filed: { listId: Id<"lists">; bookId: Id<"books"> }[] = [];
  boards(store, (bd) => {
    if (!bd.items.some((i) => byId.has(i._id))) return bd;
    const items = bd.items.map((i) => {
      const m = byId.get(i._id);
      if (!m) return i;
      return { ...i, x: Math.round(m.x), y: Math.round(m.y), ...(m.w !== undefined && { w: Math.round(m.w) }), ...(m.h !== undefined && { h: Math.round(m.h) }) };
    });
    // A book dropped inside a zone that is linked to a list joins that list.
    const zones = items.filter((i) => i.kind === "zone" && i.listId);
    for (const it of items) {
      if (!byId.has(it._id) || it.kind !== "book" || !it.bookId) continue;
      const cx = it.x + 50, cy = it.y + 75;
      for (const zn of zones) {
        if (cx > zn.x && cx < zn.x + (zn.w ?? 0) && cy > zn.y && cy < zn.y + (zn.h ?? 0)) filed.push({ listId: zn.listId!, bookId: it.bookId });
      }
    }
    return { ...bd, items };
  });
  for (const f of filed) membership(store, f.listId, f.bookId, true);
});

on(api.boards.updateItem, (store, { id, text, color, listId }) => {
  boards(store, (bd) => ({
    ...bd,
    items: bd.items.map((i) =>
      i._id === id ? { ...i, ...(text !== undefined && { text }), ...(color !== undefined && { color }), ...(listId !== undefined && { listId: listId ?? undefined }) } : i,
    ),
  }));
});

/** Items leave with the read-after links that start or end at them. */
function removeFromBoards(store: Store, ids: Id<"boardItems">[]) {
  const gone = new Set<string>(ids);
  boards(store, (bd) => ({ ...bd, items: bd.items.filter((i) => !gone.has(i._id)), links: bd.links.filter((l) => !gone.has(l.from) && !gone.has(l.to)) }));
}

on(api.boards.removeItem, (store, { id }) => removeFromBoards(store, [id]));

on(api.boards.removeItems, (store, { ids }) => removeFromBoards(store, ids));

on(api.boards.restoreItems, (store, { boardId, items, links }) => {
  const cur = store.getQuery(api.boards.get, { boardId });
  if (!cur) return;
  const shelved = store.getQuery(api.books.list, {});
  const placed = new Set<string>(cur.items.flatMap((i) => (i.bookId ? [i.bookId] : [])));
  const ends = new Map<string, Id<"boardItems">>(cur.items.filter((i) => i.kind === "book").map((i) => [i._id, i._id])); // by id, and by key below
  let top = Math.max(0, ...cur.items.map((i) => i.z));
  const now = Date.now();
  const back: Board["items"] = [];
  for (const { key, z, ...it } of items) {
    // A book comes back only if it is still on the shelf and has not been placed again meanwhile.
    if (it.kind === "book" && (!it.bookId || placed.has(it.bookId) || (shelved && !shelved.some((b) => b._id === it.bookId)))) continue;
    const _id = pendingId<"boardItems">(`restore:${key}`);
    back.push({ ...it, _id, _creationTime: now, boardId, z: z ?? (it.kind === "zone" ? 0 : ++top) });
    if (it.kind === "book") (ends.set(key, _id), placed.add(it.bookId!));
  }
  const drawn = new Set(cur.links.map((l) => `${l.from}>${l.to}`));
  const linked: Board["links"] = [];
  for (const l of links) {
    const from = ends.get(l.from), to = ends.get(l.to);
    if (!from || !to || from === to || drawn.has(`${from}>${to}`) || drawn.has(`${to}>${from}`)) continue;
    linked.push({ _id: pendingId<"boardLinks">(`link:${from}:${to}`), _creationTime: now, boardId, from, to, createdAt: l.createdAt });
    drawn.add(`${from}>${to}`);
  }
  store.setQuery(api.boards.get, { boardId }, { ...cur, items: [...cur.items, ...back], links: [...cur.links, ...linked] });
});

on(api.boards.addLink, (store, { boardId, from, to, createdAt }) => {
  const cur = store.getQuery(api.boards.get, { boardId });
  const isBook = (id: Id<"boardItems">) => cur?.items.some((i) => i._id === id && i.kind === "book");
  if (!cur || from === to || !isBook(from) || !isBook(to)) return;
  if (cur.links.some((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return;
  const now = Date.now();
  const link = { _id: pendingId<"boardLinks">(`link:${from}:${to}`), _creationTime: now, boardId, from, to, createdAt: createdAt ?? now };
  store.setQuery(api.boards.get, { boardId }, { ...cur, links: [...cur.links, link] });
});

on(api.boards.removeLink, (store, { boardId, from, to }) => {
  const cur = store.getQuery(api.boards.get, { boardId });
  if (cur) store.setQuery(api.boards.get, { boardId }, { ...cur, links: cur.links.filter((l) => l.from !== from || l.to !== to) });
});

on(api.boards.bringToFront, (store, { id }) => {
  boards(store, (bd) => {
    const it = bd.items.find((i) => i._id === id);
    if (!it || it.kind === "zone") return bd;
    const z = Math.max(...bd.items.map((i) => i.z)) + 1;
    return { ...bd, items: bd.items.map((i) => (i._id === id ? { ...i, z } : i)) };
  });
});

// ---------- profile and council ----------

on(api.profile.save, (store, profile) => {
  const cur = store.getQuery(api.profile.get, {});
  if (cur === undefined) return;
  store.setQuery(api.profile.get, {}, { _id: cur?._id ?? pendingId<"profile">("profile"), _creationTime: cur?._creationTime ?? Date.now(), ...profile });
});

on(api.council.setAutoRun, (store, { autoRun }) => {
  const cur = store.getQuery(api.council.trigger, {});
  if (cur) store.setQuery(api.council.trigger, {}, { ...cur, autoRun });
});

on(api.council.requestRun, (store) => {
  const cur = store.getQuery(api.council.trigger, {});
  if (cur?.configured) store.setQuery(api.council.trigger, {}, { ...cur, lastAt: Date.now(), lastSource: "button", lastOk: undefined, lastError: undefined });
});

// ---------- fit feedback ----------

type FeedbackAll = FunctionReturnType<typeof api.feedback.all>;

function feedbackAll(store: Store, edit: (cur: FeedbackAll) => FeedbackAll) {
  const cur = store.getQuery(api.feedback.all, {});
  if (cur) store.setQuery(api.feedback.all, {}, edit(cur));
}

on(api.feedback.set, (store, a) => {
  feedbackAll(store, (cur) => {
    const prev = cur.feedback.find((r) => r.bookId === a.bookId);
    const rest = cur.feedback.filter((r) => r.bookId !== a.bookId);
    if (!a.verdict && !a.disputes.length && !a.note?.trim()) return { ...cur, feedback: rest };
    const row = {
      _id: prev?._id ?? pendingId<"feedback">(`feedback:${a.bookId}`),
      _creationTime: prev?._creationTime ?? Date.now(),
      title: prev?.title ?? findBook(store, a.bookId)?.title,
      bookId: a.bookId,
      verdict: a.verdict,
      disputes: a.disputes,
      note: a.note?.trim() || undefined,
      grade: a.grade,
      drivers: a.drivers,
      rubricVersion: prev?.rubricVersion ?? "",
      profileLabel: a.profileLabel,
      updatedAt: Date.now(),
    };
    return { ...cur, feedback: [...rest, row] };
  });
});

on(api.feedback.apply, (store, { feature, to }) => {
  const p = store.getQuery(api.profile.get, {});
  if (p) store.setQuery(api.profile.get, {}, { ...p, overrides: { ...p.overrides, [feature]: Math.max(-2, Math.min(2, Math.round(to))) } });
  feedbackAll(store, (cur) => ({ ...cur, decisions: [...cur.decisions, { feature, decision: "applied", at: Date.now() }] }));
});

on(api.feedback.dismiss, (store, { feature }) => {
  feedbackAll(store, (cur) => ({ ...cur, decisions: [...cur.decisions, { feature, decision: "dismissed", at: Date.now() }] }));
});
