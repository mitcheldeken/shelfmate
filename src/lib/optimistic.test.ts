import { describe, expect, it } from "vitest";
import type { OptimisticLocalStore } from "convex/browser";
import { getFunctionName, type FunctionArgs, type FunctionReference } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { isPending, optimisticUpdateFor } from "./optimistic";

/** The slice of Convex's local query store an optimistic update sees. */
function fakeStore(seed: [FunctionReference<"query">, Record<string, unknown>, unknown][]) {
  const rows = new Map<string, { name: string; args: Record<string, unknown>; value: unknown }>();
  const key = (q: FunctionReference<"query">, args: unknown) => `${getFunctionName(q)}:${JSON.stringify(args ?? {})}`;
  const store = {
    getQuery: (q: FunctionReference<"query">, args?: Record<string, unknown>) => rows.get(key(q, args))?.value,
    setQuery: (q: FunctionReference<"query">, args: Record<string, unknown>, value: unknown) => void rows.set(key(q, args), { name: getFunctionName(q), args, value }),
    getAllQueries: (q: FunctionReference<"query">) => [...rows.values()].filter((r) => r.name === getFunctionName(q)).map(({ args, value }) => ({ args, value })),
  };
  for (const [q, args, value] of seed) store.setQuery(q, args, value);
  return store as unknown as OptimisticLocalStore;
}

function run<M extends FunctionReference<"mutation">>(store: OptimisticLocalStore, mutation: M, args: FunctionArgs<M>) {
  const update = optimisticUpdateFor(mutation);
  if (!update) throw new Error(`no optimistic update for ${getFunctionName(mutation)}`);
  update(store, args);
}

const B1 = "b1" as Id<"books">, B2 = "b2" as Id<"books">;
const L1 = "l1" as Id<"lists">, L2 = "l2" as Id<"lists">;
const BOARD = "bd" as Id<"boards">;
const item = (id: string, kind: string, rest: Record<string, unknown> = {}) => ({ _id: id, _creationTime: 0, boardId: BOARD, kind, x: 0, y: 0, z: 1, ...rest });
const book = (id: Id<"books">, rest: Record<string, unknown> = {}) => ({
  _id: id, _creationTime: 0, title: id, authors: ["A"], subjects: [], medium: "fiction_book", evidenceStatus: "ready", councilStatus: "scored",
  addedAt: 1, coverUrl: null, evidence: undefined, enrichment: null, listIds: [], ...rest,
});

function seeded() {
  return fakeStore([
    [api.books.list, {}, [book(B1, { listIds: [L1], olWorkKey: "/works/OL1W" }), book(B2, { councilStatus: "awaiting" })]],
    [api.books.get, { bookId: B1 }, { ...book(B1, { listIds: [L1] }), sources: [], judges: [{ judge: "j" }] }],
    [api.lists.all, {}, [{ _id: L1, _creationTime: 0, name: "Next", color: "#111111", createdAt: 1, count: 1 }, { _id: L2, _creationTime: 0, name: "Later", color: "#222222", createdAt: 2, count: 0 }]],
    [api.boards.get, { boardId: BOARD }, { board: { _id: BOARD, _creationTime: 0, name: "Board", createdAt: 0, updatedAt: 0 }, items: [
      item("zone", "zone", { listId: L2, x: 0, y: 0, w: 400, h: 300, z: 0 }),
      item("placed", "book", { bookId: B1, x: 900, y: 900, z: 3 }),
      item("note", "note", { text: "hi", x: 600, y: 0, z: 2 }),
    ], links: [] }],
    [api.boards.all, {}, [{ _id: BOARD, name: "Board" }]],
    [api.council.queue, {}, { awaiting: 1, partial: 0, scored: 1, rubricVersion: "v", quorum: 2, featureCount: 3 }],
    [api.council.trigger, {}, { configured: true, autoRun: false, lastAt: 5, lastOk: true }],
    [api.profile.get, {}, null],
  ]);
}

const shelf = (s: OptimisticLocalStore) => s.getQuery(api.books.list, {})!;
const lists = (s: OptimisticLocalStore) => s.getQuery(api.lists.all, {})!;
const board = (s: OptimisticLocalStore) => s.getQuery(api.boards.get, { boardId: BOARD })!;
const hit = (rest: Record<string, unknown> = {}) => ({ key: "ol:/works/OL9W", title: "New", authors: ["Ann", "Ann", "Bo"], subjects: [], source: "openlibrary", olCoverId: 7, ...rest });

describe("optimistic updates", () => {
  it("puts an added book at the front of the shelf, in the target list, awaiting the council", () => {
    const s = seeded();
    run(s, api.books.add, { hit: hit(), listId: L2 });
    const [first] = shelf(s);
    expect(isPending(first._id)).toBe(true);
    expect(first).toMatchObject({ title: "New", authors: ["Ann", "Bo"], listIds: [L2], councilStatus: "awaiting", coverUrl: "https://covers.openlibrary.org/b/id/7-L.jpg" });
    expect(lists(s).find((l) => l._id === L2)!.count).toBe(1);
    expect(s.getQuery(api.council.queue, {})!.awaiting).toBe(2);
  });

  it("gives a replayed add the same pending row", () => {
    const a = seeded(), b = seeded();
    run(a, api.books.add, { hit: hit() });
    run(b, api.books.add, { hit: hit() });
    expect(shelf(a)[0]._id).toBe(shelf(b)[0]._id);
  });

  it("files a book that is already on the shelf into the list instead of duplicating it", () => {
    const s = seeded();
    run(s, api.books.add, { hit: hit({ olWorkKey: "/works/OL1W" }), listId: L2 });
    expect(shelf(s)).toHaveLength(2);
    expect(shelf(s)[0].listIds).toEqual([L1, L2]);
  });

  it("removes a book from the shelf, its lists' counts, its boards and the council queue", () => {
    const s = seeded();
    run(s, api.books.remove, { bookId: B1 });
    expect(shelf(s).map((b) => b._id)).toEqual([B2]);
    expect(lists(s).find((l) => l._id === L1)!.count).toBe(0);
    expect(board(s).items.map((i) => i._id)).toEqual(["zone", "note"]);
    expect(s.getQuery(api.council.queue, {})).toMatchObject({ awaiting: 1, scored: 0 });
  });

  it("toggles list membership on the shelf row, the open sheet and the list's count", () => {
    const s = seeded();
    run(s, api.lists.setMembership, { listId: L2, bookId: B1, member: true });
    expect(shelf(s)[0].listIds).toEqual([L1, L2]);
    expect(s.getQuery(api.books.get, { bookId: B1 })!.listIds).toEqual([L1, L2]);
    run(s, api.lists.setMembership, { listId: L2, bookId: B1, member: true }); // no double count
    expect(lists(s).find((l) => l._id === L2)!.count).toBe(1);
    run(s, api.lists.setMembership, { listId: L1, bookId: B1, member: false });
    expect(shelf(s)[0].listIds).toEqual([L2]);
    expect(lists(s).find((l) => l._id === L1)!.count).toBe(0);
  });

  it("creates, edits and deletes lists", () => {
    const s = seeded();
    run(s, api.lists.create, { name: "  Puzzle boxes " });
    expect(lists(s)[2]).toMatchObject({ name: "Puzzle boxes", count: 0 });
    expect(isPending(lists(s)[2]._id)).toBe(true);
    run(s, api.lists.update, { listId: L1, color: "#abcdef" });
    expect(lists(s)[0]).toMatchObject({ name: "Next", color: "#abcdef" });
    run(s, api.lists.remove, { listId: L1 });
    expect(lists(s).map((l) => l._id)).not.toContain(L1);
    expect(shelf(s)[0].listIds).toEqual([]);
    expect(s.getQuery(api.books.get, { bookId: B1 })!.listIds).toEqual([]);
  });

  it("unlinks a deleted list's zones", () => {
    const s = seeded();
    run(s, api.lists.remove, { listId: L2 });
    expect(board(s).items.find((i) => i._id === "zone")!.listId).toBeUndefined();
  });

  it("corrects metadata the way the server does, and leaves an author-less edit alone", () => {
    const s = seeded();
    run(s, api.books.updateMeta, { bookId: B1, title: " Fixed ", subtitle: "", year: null, creators: [{ name: "Zed", role: "author" }, { name: "Ill", role: "illustrator" }, { name: " ", role: "author" }] });
    expect(shelf(s)[0]).toMatchObject({ title: "Fixed", authors: ["Zed"], creators: [{ name: "Zed", role: "author" }, { name: "Ill", role: "illustrator" }] });
    expect(shelf(s)[0].year).toBeUndefined();
    expect(s.getQuery(api.books.get, { bookId: B1 })!.title).toBe("Fixed");
    run(s, api.books.updateMeta, { bookId: B1, title: "Nope", creators: [{ name: "Ill", role: "illustrator" }] });
    expect(shelf(s)[0].title).toBe("Fixed");
  });

  it("re-judging clears the scores and moves the book back to awaiting", () => {
    const s = seeded();
    run(s, api.books.rejudge, { bookId: B1 });
    expect(shelf(s)[0]).toMatchObject({ enrichment: null, councilStatus: "awaiting", evidenceStatus: "fetching" });
    expect(s.getQuery(api.books.get, { bookId: B1 })!.judges).toEqual([]);
    expect(s.getQuery(api.council.queue, {})).toMatchObject({ awaiting: 2, scored: 0 });
  });

  it("shows a chosen cover at once and ignores a colour or URL the server would refuse", () => {
    const s = seeded();
    run(s, api.books.setCoverColor, { bookId: B1, color: "#a1b2c3" });
    run(s, api.books.setCoverColor, { bookId: B1, color: "red" });
    expect(shelf(s)[0].coverColor).toBe("#a1b2c3");
    run(s, api.books.setCoverAspect, { bookId: B1, aspect: 0.66 });
    run(s, api.books.setCoverAspect, { bookId: B1, aspect: 40 });
    expect(shelf(s)[0].coverAspect).toBe(0.66);
    run(s, api.books.chooseCover, { bookId: B1, url: "http://insecure/x.jpg" });
    expect(shelf(s)[0].coverUrl).toBeNull();
    run(s, api.books.chooseCover, { bookId: B1, url: "https://img/x.jpg" });
    expect(shelf(s)[0]).toMatchObject({ coverUrl: "https://img/x.jpg", coverSourceUrl: "https://img/x.jpg" });
    expect(shelf(s)[0].coverColor).toBeUndefined();
  });

  it("places items on a board: stacked on top, zones underneath, no book twice", () => {
    const s = seeded();
    run(s, api.boards.addItem, { boardId: BOARD, kind: "book", bookId: B2, x: 10, y: 20 });
    run(s, api.boards.addItem, { boardId: BOARD, kind: "book", bookId: B1, x: 10, y: 20 }); // already placed
    run(s, api.boards.addItem, { boardId: BOARD, kind: "zone", text: "New zone", x: 0, y: 500, w: 480, h: 300 });
    const items = board(s).items;
    expect(items).toHaveLength(5);
    expect(items[3]).toMatchObject({ kind: "book", bookId: B2, z: 4 });
    expect(items[4]).toMatchObject({ kind: "zone", z: 0 });
    expect(items[4].color).toBeTruthy();
    expect(isPending(items[3]._id)).toBe(true);
  });

  it("moves and resizes items, and files a book dropped into a linked zone", () => {
    const s = seeded();
    run(s, api.boards.moveItems, { moves: [{ id: "placed" as Id<"boardItems">, x: 100.4, y: 100.6 }, { id: "zone" as Id<"boardItems">, x: 0, y: 0, w: 420.2, h: 300 }] });
    expect(board(s).items.find((i) => i._id === "placed")).toMatchObject({ x: 100, y: 101 });
    expect(board(s).items.find((i) => i._id === "zone")).toMatchObject({ w: 420, h: 300 });
    expect(shelf(s)[0].listIds).toEqual([L1, L2]);
    expect(lists(s).find((l) => l._id === L2)!.count).toBe(1);
  });

  it("edits, raises and removes board items", () => {
    const s = seeded();
    run(s, api.boards.updateItem, { id: "zone" as Id<"boardItems">, text: "Renamed", listId: null });
    expect(board(s).items[0]).toMatchObject({ text: "Renamed" });
    expect(board(s).items[0].listId).toBeUndefined();
    run(s, api.boards.bringToFront, { id: "note" as Id<"boardItems"> });
    expect(board(s).items.find((i) => i._id === "note")!.z).toBe(4);
    run(s, api.boards.bringToFront, { id: "zone" as Id<"boardItems"> });
    expect(board(s).items[0].z).toBe(0);
    run(s, api.boards.removeItem, { id: "note" as Id<"boardItems"> });
    expect(board(s).items.map((i) => i._id)).toEqual(["zone", "placed"]);
  });

  it("draws a read-after link once per pair of books, and removes it", () => {
    const s = seeded();
    run(s, api.boards.addItem, { boardId: BOARD, kind: "book", bookId: B2, x: 10, y: 20 });
    const second = board(s).items[3]._id;
    const placed = "placed" as Id<"boardItems">;
    run(s, api.boards.addLink, { boardId: BOARD, from: placed, to: second, createdAt: 7 });
    run(s, api.boards.addLink, { boardId: BOARD, from: placed, to: second }); // already drawn
    run(s, api.boards.addLink, { boardId: BOARD, from: second, to: placed }); // one direction per pair
    run(s, api.boards.addLink, { boardId: BOARD, from: placed, to: placed });
    run(s, api.boards.addLink, { boardId: BOARD, from: placed, to: "note" as Id<"boardItems"> }); // books only
    expect(board(s).links).toHaveLength(1);
    expect(board(s).links[0]).toMatchObject({ boardId: BOARD, from: placed, to: second, createdAt: 7 });
    expect(isPending(board(s).links[0]._id)).toBe(true);
    run(s, api.boards.removeLink, { boardId: BOARD, from: second, to: placed }); // no such arrow
    expect(board(s).links).toHaveLength(1);
    run(s, api.boards.removeLink, { boardId: BOARD, from: placed, to: second });
    expect(board(s).links).toEqual([]);
  });

  it("removes several items with the links that touch them, and puts them back as they were", () => {
    const s = seeded();
    run(s, api.boards.addItem, { boardId: BOARD, kind: "book", bookId: B2, x: 10, y: 20 });
    const second = board(s).items[3]._id;
    const placed = "placed" as Id<"boardItems">;
    run(s, api.boards.addLink, { boardId: BOARD, from: placed, to: second, createdAt: 7 });
    run(s, api.boards.removeItems, { ids: [placed, "note" as Id<"boardItems">] });
    expect(board(s).items.map((i) => i._id)).toEqual(["zone", second]);
    expect(board(s).links).toEqual([]);

    run(s, api.boards.restoreItems, {
      boardId: BOARD,
      items: [
        { key: "placed", kind: "book", bookId: B1, x: 900, y: 900, z: 3 },
        { key: "note", kind: "note", text: "hi", x: 600, y: 0, z: 2 },
        { key: "dup", kind: "book", bookId: B2, x: 0, y: 0, z: 9 }, // placed again meanwhile: stays away
        { key: "fresh", kind: "note", text: "", x: 1, y: 1 }, // no z: on top
      ],
      links: [
        { from: "placed", to: second, createdAt: 7 }, // one end restored, one still on the board
        { from: "placed", to: "nowhere", createdAt: 8 },
      ],
    });
    const items = board(s).items;
    expect(items).toHaveLength(5);
    const back = items[2];
    expect(isPending(back._id)).toBe(true);
    expect(back).toMatchObject({ kind: "book", bookId: B1, x: 900, y: 900, z: 3, boardId: BOARD });
    expect(items[3]).toMatchObject({ kind: "note", text: "hi", z: 2 });
    expect(items[4]).toMatchObject({ kind: "note", z: 5 });
    expect(board(s).links).toHaveLength(1);
    expect(board(s).links[0]).toMatchObject({ from: back._id, to: second, createdAt: 7 });
  });

  it("removing one item takes its links along", () => {
    const s = seeded();
    run(s, api.boards.addItem, { boardId: BOARD, kind: "book", bookId: B2, x: 10, y: 20 });
    run(s, api.boards.addLink, { boardId: BOARD, from: "placed" as Id<"boardItems">, to: board(s).items[3]._id });
    run(s, api.boards.removeItem, { id: "placed" as Id<"boardItems"> });
    expect(board(s).links).toEqual([]);
  });

  it("renames a board in both places and drops a deleted one from the overview", () => {
    const s = seeded();
    run(s, api.boards.rename, { boardId: BOARD, name: "Autumn" });
    expect(board(s).board.name).toBe("Autumn");
    expect(s.getQuery(api.boards.all, {})![0].name).toBe("Autumn");
    run(s, api.boards.remove, { boardId: BOARD });
    expect(s.getQuery(api.boards.all, {})).toEqual([]);
  });

  it("saves a first profile and flips the council's controls", () => {
    const s = seeded();
    run(s, api.profile.save, { mbti: "ESFJ", harmTolerance: 2 });
    expect(s.getQuery(api.profile.get, {})).toMatchObject({ mbti: "ESFJ", harmTolerance: 2 });
    run(s, api.council.setAutoRun, { autoRun: true });
    run(s, api.council.requestRun, {});
    const t = s.getQuery(api.council.trigger, {})!;
    expect(t).toMatchObject({ autoRun: true, lastSource: "button" });
    expect(t.lastOk).toBeUndefined(); // in flight
  });

  it("does nothing to queries that are not loaded", () => {
    const s = fakeStore([]);
    run(s, api.books.add, { hit: hit() });
    run(s, api.lists.setMembership, { listId: L1, bookId: B1, member: true });
    run(s, api.boards.moveItems, { moves: [{ id: "placed" as Id<"boardItems">, x: 1, y: 1 }] });
    run(s, api.profile.save, { mbti: "ESFJ" });
    expect(s.getQuery(api.books.list, {})).toBeUndefined();
    expect(s.getQuery(api.profile.get, {})).toBeUndefined();
  });
});

describe("fit feedback optimistic updates", () => {
  const withFeedback = () => {
    const s = seeded();
    s.setQuery(api.feedback.all, {}, { feedback: [], decisions: [] });
    s.setQuery(api.profile.get, {}, { _id: "p" as Id<"profile">, _creationTime: 0, mbti: "ESFJ", overrides: { ideas: 2 } });
    return s;
  };
  const args = { bookId: B1, disputes: [], grade: 70, drivers: [], profileLabel: "ESFJ" };

  it("records a verdict at once and clears the row when everything is unset", () => {
    const s = withFeedback();
    run(s, api.feedback.set, { ...args, verdict: "too_high" });
    expect(s.getQuery(api.feedback.all, {})!.feedback).toMatchObject([{ bookId: B1, verdict: "too_high", title: B1 }]);
    run(s, api.feedback.set, { ...args, disputes: [{ feature: "ideas", kind: "less" }] });
    expect(s.getQuery(api.feedback.all, {})!.feedback).toHaveLength(1);
    run(s, api.feedback.set, args);
    expect(s.getQuery(api.feedback.all, {})!.feedback).toEqual([]);
  });

  it("applies a suggestion to the profile and remembers the decision", () => {
    const s = withFeedback();
    run(s, api.feedback.apply, { feature: "ideas", from: 2, to: 1 });
    expect(s.getQuery(api.profile.get, {})!.overrides).toEqual({ ideas: 1 });
    run(s, api.feedback.dismiss, { feature: "systems", from: 1 });
    expect(s.getQuery(api.feedback.all, {})!.decisions.map((d) => [d.feature, d.decision])).toEqual([["ideas", "applied"], ["systems", "dismissed"]]);
  });
});
