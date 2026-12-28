import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { createBoardSession, newlyFiled, type BoardApi } from "./boardHistory";

type Item = Doc<"boardItems">;
type Link = Doc<"boardLinks">;
type ItemId = Id<"boardItems">;
const BOARD = "bd" as Id<"boards">;
const B1 = "b1" as Id<"books">, B2 = "b2" as Id<"books">;
const L1 = "l1" as Id<"lists">;

/** A board held in memory that answers like convex/boards.ts: every insert gets a new id. */
function fakeBoard() {
  let n = 0;
  const items = new Map<string, Item>();
  let links: Link[] = [];
  const filed: string[] = [];
  let name = "Board";
  const top = () => Math.max(0, ...[...items.values()].map((i) => i.z));
  const hasBook = (bookId?: Id<"books">) => [...items.values()].some((i) => i.bookId === bookId);
  const api: BoardApi = {
    addItem: async ({ boardId, ...a }) => {
      if (a.kind === "book" && hasBook(a.bookId)) return null;
      const _id = `i${++n}` as ItemId;
      items.set(_id, { ...a, _id, _creationTime: 0, boardId, z: a.kind === "zone" ? 0 : top() + 1 });
      return _id;
    },
    moveItems: async ({ moves }) => {
      for (const m of moves) {
        const it = items.get(m.id);
        if (it) items.set(m.id, { ...it, x: m.x, y: m.y, ...(m.w !== undefined && { w: m.w }), ...(m.h !== undefined && { h: m.h }) });
      }
      return null;
    },
    updateItem: async ({ id, text, color, listId }) => {
      const it = items.get(id);
      if (it) items.set(id, { ...it, ...(text !== undefined && { text }), ...(color !== undefined && { color }), ...(listId !== undefined && { listId: listId ?? undefined }) });
      return null;
    },
    removeItems: async ({ ids }) => {
      for (const id of ids) items.delete(id);
      links = links.filter((l) => !ids.includes(l.from) && !ids.includes(l.to));
      return null;
    },
    restoreItems: async ({ boardId, items: back, links: lines }) => {
      const byKey = new Map<string, ItemId>();
      const made = back.map(({ key, z, ...it }) => {
        if (it.kind === "book" && hasBook(it.bookId)) return null;
        const _id = `i${++n}` as ItemId;
        items.set(_id, { ...it, _id, _creationTime: 0, boardId, z: z ?? top() + 1 });
        byKey.set(key, _id);
        return _id;
      });
      for (const l of lines) {
        const from = byKey.get(l.from) ?? (items.has(l.from) ? (l.from as ItemId) : undefined);
        const to = byKey.get(l.to) ?? (items.has(l.to) ? (l.to as ItemId) : undefined);
        if (from && to) links.push({ _id: `k${++n}` as Id<"boardLinks">, _creationTime: 0, boardId, from, to, createdAt: l.createdAt });
      }
      return made;
    },
    addLink: async ({ boardId, from, to, createdAt }) => {
      if (!items.has(from) || !items.has(to) || links.some((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return null;
      const _id = `k${++n}` as Id<"boardLinks">;
      links.push({ _id, _creationTime: 0, boardId, from, to, createdAt: createdAt ?? 0 });
      return _id;
    },
    removeLink: async ({ from, to }) => ((links = links.filter((l) => l.from !== from || l.to !== to)), null),
    rename: async (a) => ((name = a.name), null),
    setMembership: async ({ listId, bookId, member }) => {
      const key = `${listId}:${bookId}`;
      if (member && !filed.includes(key)) filed.push(key);
      if (!member && filed.includes(key)) filed.splice(filed.indexOf(key), 1);
      return null;
    },
  };
  const s = createBoardSession(BOARD);
  s.connect(api);
  return {
    s,
    filed,
    all: () => [...items.values()],
    links: () => links,
    name: () => name,
    /** The one item of this kind (or holding this book) on the board. */
    the: (what: string) => [...items.values()].find((i) => i.kind === what || i.bookId === what)!,
    /** The item without its id: what must be the same after a round trip. */
    look: (it: Item) => ({ ...it, _id: undefined }),
  };
}

const tick = () => new Promise((r) => setTimeout(r));

describe("board history", () => {
  it("puts a removed item back exactly as it was, links included", async () => {
    const b = fakeBoard();
    const one = (await b.s.add({ kind: "book", bookId: B1, x: 10, y: 20 }))!;
    const two = (await b.s.add({ kind: "book", bookId: B2, x: 300, y: 20 }))!;
    await b.s.link(one, two);
    const before = b.look(b.the(B1));
    const createdAt = b.links()[0].createdAt;

    b.s.remove([b.the(B1)], b.links());
    await tick();
    expect(b.all()).toHaveLength(1);
    expect(b.links()).toEqual([]);

    await b.s.history.undo();
    expect(b.look(b.the(B1))).toEqual(before);
    expect(b.the(B1)._id).not.toBe(one); // the server gave it a new id
    expect(b.links()).toMatchObject([{ from: b.the(B1)._id, to: two, createdAt }]);

    await b.s.history.redo(); // removes it under its new id
    expect(b.all()).toHaveLength(1);
    expect(b.links()).toEqual([]);
    await b.s.history.undo();
    expect(b.look(b.the(B1))).toEqual(before);
    expect(b.links()).toHaveLength(1);
  });

  it("removes and restores several items as one step", async () => {
    const b = fakeBoard();
    await b.s.add({ kind: "book", bookId: B1, x: 0, y: 0 });
    await b.s.add({ kind: "book", bookId: B2, x: 200, y: 0 });
    await b.s.add({ kind: "zone", text: "Zone", color: "#111111", x: 0, y: 0, w: 400, h: 300 });
    await b.s.link(b.the(B1)._id, b.the(B2)._id);
    const before = b.all().map(b.look);
    b.s.remove(b.all(), b.links());
    await tick();
    expect(b.all()).toEqual([]);
    await b.s.history.undo();
    expect(b.all().map(b.look)).toEqual(before);
    expect(b.links()).toMatchObject([{ from: b.the(B1)._id, to: b.the(B2)._id }]);
  });

  it("keeps earlier steps working on an item that came back under a new id", async () => {
    const b = fakeBoard();
    const id = (await b.s.add({ kind: "note", text: "hi", x: 0, y: 0, w: 216 }))!;
    await b.s.move([{ id, x: 0, y: 0 }], [{ id, x: 48, y: 96 }]);
    b.s.update(id, { text: "hi" }, { text: "hello" }, "edit");
    for (let n = 0; n < 3; n++) await b.s.history.undo(); // back to an empty board
    expect(b.all()).toEqual([]);
    for (let n = 0; n < 3; n++) await b.s.history.redo();
    expect(b.the("note")).toMatchObject({ text: "hello", x: 48, y: 96, w: 216 });
    expect(b.the("note")._id).not.toBe(id);

    b.s.remove([b.the("note")], []);
    await tick();
    await b.s.history.undo(); // a third id
    await b.s.history.undo(); // the edit, recorded under the first
    expect(b.the("note")).toMatchObject({ text: "hi", x: 48, y: 96 });
    await b.s.history.undo();
    expect(b.the("note")).toMatchObject({ x: 0, y: 0 });
    await b.s.history.undo();
    expect(b.all()).toEqual([]);
  });

  it("moves a group as one step and ignores a move that goes nowhere", async () => {
    const b = fakeBoard();
    const one = (await b.s.add({ kind: "book", bookId: B1, x: 0, y: 0 }))!;
    const two = (await b.s.add({ kind: "book", bookId: B2, x: 200, y: 0 }))!;
    const from = [{ id: one, x: 0, y: 0 }, { id: two, x: 200, y: 0 }];
    await b.s.move(from, from);
    expect(b.s.history.state().undo).toBe("add");
    await b.s.move(from, [{ id: one, x: 24, y: 24 }, { id: two, x: 224, y: 24 }]);
    await b.s.history.undo();
    expect(b.all()).toMatchObject([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    await b.s.history.redo();
    expect(b.all()).toMatchObject([{ x: 24, y: 24 }, { x: 224, y: 24 }]);
  });

  it("undoes a resize back to the old size", async () => {
    const b = fakeBoard();
    const id = (await b.s.add({ kind: "zone", text: "Zone", color: "#111111", x: 0, y: 0, w: 400, h: 300 }))!;
    await b.s.move([{ id, x: 0, y: 0, w: 400, h: 300 }], [{ id, x: 0, y: 0, w: 480, h: 240 }], "resize");
    expect(b.s.history.state().undo).toBe("resize");
    await b.s.history.undo();
    expect(b.the("zone")).toMatchObject({ w: 400, h: 300 });
  });

  it("takes a book out of the list a move filed it into", async () => {
    const b = fakeBoard();
    const id = (await b.s.add({ kind: "book", bookId: B1, x: 900, y: 900 }))!;
    void b.s.move([{ id, x: 900, y: 900 }], [{ id, x: 24, y: 24 }], "move", [{ listId: L1, bookId: B1 }]);
    b.filed.push(`${L1}:${B1}`); // what the server does on that move
    await b.s.history.undo();
    await tick();
    expect(b.filed).toEqual([]);
  });

  it("undoes text, colour and list changes", async () => {
    const b = fakeBoard();
    const id = (await b.s.add({ kind: "zone", text: "New zone", color: "#111111", x: 0, y: 0, w: 400, h: 300 }))!;
    b.s.setText(b.the("zone"), "Autumn", "rename");
    await tick();
    b.s.update(id, { color: "#111111" }, { color: "#222222" }, "colour");
    b.s.update(id, { listId: null }, { listId: L1 }, "list");
    await tick();
    expect(b.the("zone")).toMatchObject({ text: "Autumn", color: "#222222", listId: L1 });
    await b.s.history.undo();
    expect(b.the("zone").listId).toBeUndefined();
    await b.s.history.undo();
    expect(b.the("zone").color).toBe("#111111");
    await b.s.history.undo();
    expect(b.the("zone").text).toBe("New zone"); // a rename is its own step, not part of adding the zone
    await b.s.history.redo();
    expect(b.the("zone").text).toBe("Autumn");
  });

  it("counts a new note's first words as part of adding it", async () => {
    const b = fakeBoard();
    await b.s.add({ kind: "note", text: "", x: 0, y: 0, w: 216 });
    b.s.setText(b.the("note"), "read in order");
    await tick();
    expect(b.the("note").text).toBe("read in order");
    await b.s.history.undo();
    expect(b.all()).toEqual([]);
    expect(b.s.history.state().undo).toBeNull();
    await b.s.history.redo();
    expect(b.the("note")).toMatchObject({ text: "read in order", w: 216 });

    b.s.setText(b.the("note"), "read in any order"); // a later edit is a step of its own
    await tick();
    await b.s.history.undo();
    expect(b.the("note").text).toBe("read in order");
  });

  it("leaves no step behind for a new note that was left empty, and keeps one for a note that was emptied", async () => {
    const b = fakeBoard();
    await b.s.add({ kind: "note", text: "", x: 0, y: 0 });
    b.s.discard(b.the("note"), []);
    await tick();
    expect(b.all()).toEqual([]);
    expect(b.s.history.state()).toEqual({ undo: null, redo: null });

    await b.s.add({ kind: "note", text: "", x: 0, y: 0 });
    b.s.setText(b.the("note"), "keep me");
    await tick();
    b.s.discard(b.the("note"), []);
    await tick();
    expect(b.all()).toEqual([]);
    await b.s.history.undo();
    expect(b.the("note").text).toBe("keep me");
  });

  it("forgets an add the server refused", async () => {
    const b = fakeBoard();
    await b.s.add({ kind: "book", bookId: B1, x: 0, y: 0 });
    expect(await b.s.add({ kind: "book", bookId: B1, x: 50, y: 50 })).toBeNull(); // already on the board
    await b.s.history.undo();
    expect(b.all()).toEqual([]);
    expect(b.s.history.state().undo).toBeNull();
  });

  it("undoes an add made a moment ago, before the server has named the item", async () => {
    const b = fakeBoard();
    void b.s.add({ kind: "note", text: "x", x: 0, y: 0 });
    await b.s.history.undo();
    await tick();
    expect(b.all()).toEqual([]);
  });

  it("draws, removes and redraws links, following books that came back", async () => {
    const b = fakeBoard();
    const one = (await b.s.add({ kind: "book", bookId: B1, x: 0, y: 0 }))!;
    const two = (await b.s.add({ kind: "book", bookId: B2, x: 200, y: 0 }))!;
    await b.s.link(one, two);
    expect(await b.s.link(two, one)).toBeNull(); // refused: no step for it
    expect(b.s.history.state().undo).toBe("link");
    await b.s.history.undo();
    await tick();
    expect(b.links()).toEqual([]);
    await b.s.history.redo();
    await tick();
    const [link] = b.links();
    expect(link).toMatchObject({ from: one, to: two });

    b.s.unlink(link);
    await tick();
    expect(b.links()).toEqual([]);
    await b.s.history.undo();
    await tick();
    expect(b.links()).toMatchObject([{ from: one, to: two, createdAt: link.createdAt }]);

    // Remove a book and bring it back: the link step recorded with its old id still finds it.
    b.s.remove([b.the(B1)], b.links());
    await tick();
    await b.s.history.undo();
    const back = b.the(B1)._id;
    expect(back).not.toBe(one);
    expect(b.links()).toMatchObject([{ from: back, to: two }]);
    await b.s.history.undo(); // the link step
    await tick();
    expect(b.links()).toEqual([]);
    await b.s.history.redo();
    await tick();
    expect(b.links()).toMatchObject([{ from: back, to: two }]);
  });

  it("undoes a board rename", async () => {
    const b = fakeBoard();
    b.s.rename("Board", "Autumn");
    await tick();
    expect(b.name()).toBe("Autumn");
    await b.s.history.undo();
    await tick();
    expect(b.name()).toBe("Board");
  });
});

describe("newlyFiled", () => {
  const item = (id: string, kind: string, rest: Partial<Item>) => ({ _id: id as ItemId, _creationTime: 0, boardId: BOARD, kind, x: 0, y: 0, z: 1, ...rest }) as Item;
  const items = [item("zone", "zone", { listId: L1, x: 0, y: 0, w: 400, h: 300, z: 0 }), item("one", "book", { bookId: B1, x: 900, y: 900 }), item("two", "book", { bookId: B2, x: 900, y: 0 })];

  it("names the books a move drops into a linked zone they are not filed in yet", () => {
    const moves = [{ id: "one" as ItemId, x: 100, y: 100 }, { id: "two" as ItemId, x: 200, y: 100 }];
    expect(newlyFiled(items, moves, (id) => (id === B2 ? [L1] : []))).toEqual([{ listId: L1, bookId: B1 }]);
  });

  it("names nothing for a book that stays outside, an unknown book, or a zone moved under a book", () => {
    expect(newlyFiled(items, [{ id: "one" as ItemId, x: 500, y: 100 }], () => [])).toEqual([]);
    expect(newlyFiled(items, [{ id: "one" as ItemId, x: 100, y: 100 }], () => undefined)).toEqual([]);
    expect(newlyFiled(items, [{ id: "zone" as ItemId, x: 800, y: 800, w: 400, h: 300 }], () => [])).toEqual([]);
  });
});
