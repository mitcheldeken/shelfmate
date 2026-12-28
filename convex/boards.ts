import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { ownerMutation, ownerQuery } from "./lib";
import { layOutLists } from "../shared/boardLayout";
import { PALETTE } from "../shared/palette";

const boardLinks = (ctx: Pick<QueryCtx, "db">, boardId: Id<"boards">) => ctx.db.query("boardLinks").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect();

/** Delete items together with every read-after link that starts or ends at one of them. */
async function deleteItems(ctx: MutationCtx, ids: Id<"boardItems">[]) {
  const gone = new Set<string>(ids);
  const boards = new Set<Id<"boards">>();
  for (const id of ids) {
    const it = await ctx.db.get(id);
    if (!it) continue;
    boards.add(it.boardId);
    await ctx.db.delete(id);
  }
  for (const boardId of boards) {
    for (const l of await boardLinks(ctx, boardId)) if (gone.has(l.from) || gone.has(l.to)) await ctx.db.delete(l._id);
    await ctx.db.patch(boardId, { updatedAt: Date.now() });
  }
}

/** Boards with a small preview: zones as rectangles, notes, and up to 18 books with their covers. */
export const all = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const boards = (await ctx.db.query("boards").collect()).sort((a, b) => b.updatedAt - a.updatedAt);
    return Promise.all(
      boards.map(async (b) => {
        const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", b._id)).collect();
        const books = await Promise.all(
          items
            .filter((i) => i.kind === "book" && i.bookId)
            .slice(0, 18)
            .map(async (i) => {
              const book = await ctx.db.get(i.bookId!);
              const url = book?.coverStorageId ? await ctx.storage.getUrl(book.coverStorageId) : (book?.coverSourceUrl ?? null);
              return { x: i.x, y: i.y, z: i.z, coverUrl: url, color: book?.coverColor };
            }),
        );
        return {
          ...b,
          bookCount: items.filter((i) => i.kind === "book").length,
          preview: {
            zones: items.filter((i) => i.kind === "zone").map((i) => ({ x: i.x, y: i.y, w: i.w ?? 400, h: i.h ?? 260, color: i.color })),
            notes: items.filter((i) => i.kind === "note").map((i) => ({ x: i.x, y: i.y, w: i.w ?? 216 })),
            books,
          },
        };
      }),
    );
  },
});

export const get = ownerQuery({
  args: { boardId: v.id("boards") },
  handler: async (ctx, { boardId }) => {
    const board = await ctx.db.get(boardId);
    if (!board) return null;
    const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect();
    // A link whose book has left the board (the book was deleted from the shelf) is not shown.
    const here = new Set<string>(items.map((i) => i._id));
    const links = (await boardLinks(ctx, boardId)).filter((l) => here.has(l.from) && here.has(l.to));
    return { board, items, links };
  },
});

export const create = ownerMutation({
  args: { name: v.string(), fromLists: v.optional(v.boolean()) },
  handler: async (ctx, { name, fromLists }) => {
    const now = Date.now();
    const boardId = await ctx.db.insert("boards", { name: name.trim() || "Untitled board", createdAt: now, updatedAt: now });
    if (fromLists) {
      const lists = (await ctx.db.query("lists").collect()).sort((a, b) => a.createdAt - b.createdAt);
      const held = await Promise.all(
        lists.map(async (l) => {
          const rows = await ctx.db.query("listBooks").withIndex("by_list", (q) => q.eq("listId", l._id)).collect();
          return { id: l._id, name: l.name, color: l.color, books: rows.map((r) => r.bookId) };
        }),
      );
      for (const item of layOutLists(held)) await ctx.db.insert("boardItems", { boardId, ...item });
    }
    return boardId;
  },
});

export const rename = ownerMutation({
  args: { boardId: v.id("boards"), name: v.string() },
  handler: async (ctx, { boardId, name }) => ctx.db.patch(boardId, { name, updatedAt: Date.now() }),
});

export const remove = ownerMutation({
  args: { boardId: v.id("boards") },
  handler: async (ctx, { boardId }) => {
    for (const it of await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect()) await ctx.db.delete(it._id);
    for (const l of await boardLinks(ctx, boardId)) await ctx.db.delete(l._id);
    await ctx.db.delete(boardId);
  },
});

export const addItem = ownerMutation({
  args: {
    boardId: v.id("boards"),
    kind: v.string(),
    bookId: v.optional(v.id("books")),
    text: v.optional(v.string()),
    color: v.optional(v.string()),
    x: v.number(),
    y: v.number(),
    w: v.optional(v.number()),
    h: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", a.boardId)).collect();
    if (a.kind === "book" && items.some((i) => i.bookId === a.bookId)) return null;
    const z = a.kind === "zone" ? 0 : Math.max(0, ...items.map((i) => i.z)) + 1;
    const color = a.color ?? (a.kind === "zone" ? PALETTE[items.filter((i) => i.kind === "zone").length % PALETTE.length] : undefined);
    await ctx.db.patch(a.boardId, { updatedAt: Date.now() });
    return ctx.db.insert("boardItems", { ...a, color, z });
  },
});

/** Batch move/resize; also files books into a list when dropped inside a list-linked zone. */
export const moveItems = ownerMutation({
  args: { moves: v.array(v.object({ id: v.id("boardItems"), x: v.number(), y: v.number(), w: v.optional(v.number()), h: v.optional(v.number()) })) },
  handler: async (ctx, { moves }) => {
    let boardId = null;
    for (const m of moves) {
      const it = await ctx.db.get(m.id);
      if (!it) continue;
      boardId = it.boardId;
      const patch: Record<string, number> = { x: Math.round(m.x), y: Math.round(m.y) };
      if (m.w !== undefined) patch.w = Math.round(m.w);
      if (m.h !== undefined) patch.h = Math.round(m.h);
      await ctx.db.patch(m.id, patch);
    }
    if (!boardId) return;
    await ctx.db.patch(boardId, { updatedAt: Date.now() });
    const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect();
    const zones = items.filter((i) => i.kind === "zone" && i.listId);
    for (const m of moves) {
      const it = items.find((i) => i._id === m.id);
      if (!it || it.kind !== "book" || !it.bookId) continue;
      const cx = it.x + 50, cy = it.y + 75;
      for (const zn of zones) {
        if (cx > zn.x && cx < zn.x + (zn.w ?? 0) && cy > zn.y && cy < zn.y + (zn.h ?? 0)) {
          const has = await ctx.db.query("listBooks").withIndex("by_list_book", (q) => q.eq("listId", zn.listId!).eq("bookId", it.bookId!)).first();
          if (!has) await ctx.db.insert("listBooks", { listId: zn.listId!, bookId: it.bookId, addedAt: Date.now() });
        }
      }
    }
  },
});

export const updateItem = ownerMutation({
  args: { id: v.id("boardItems"), text: v.optional(v.string()), color: v.optional(v.string()), listId: v.optional(v.union(v.id("lists"), v.null())) },
  handler: async (ctx, { id, text, color, listId }) => {
    const patch: Record<string, unknown> = {};
    if (text !== undefined) patch.text = text;
    if (color !== undefined) patch.color = color;
    if (listId !== undefined) patch.listId = listId ?? undefined;
    if (await ctx.db.get(id)) await ctx.db.patch(id, patch); // an undo can name an item that has since gone
  },
});

export const removeItem = ownerMutation({ args: { id: v.id("boardItems") }, handler: (ctx, { id }) => deleteItems(ctx, [id]) });

/** Remove several items at once, with the read-after links that touch them. */
export const removeItems = ownerMutation({ args: { ids: v.array(v.id("boardItems")) }, handler: (ctx, { ids }) => deleteItems(ctx, ids) });

/**
 * Put removed items back as they were (undo of a removal, redo of an add). An item gets a new id, so each carries
 * the `key` it was known by; `links` name their two ends by key or by the id of an item still on the board.
 * Returns the new ids in the order given, `null` where an item could not come back.
 */
export const restoreItems = ownerMutation({
  args: {
    boardId: v.id("boards"),
    items: v.array(
      v.object({
        key: v.string(),
        kind: v.string(),
        bookId: v.optional(v.id("books")),
        listId: v.optional(v.id("lists")),
        text: v.optional(v.string()),
        color: v.optional(v.string()),
        x: v.number(),
        y: v.number(),
        w: v.optional(v.number()),
        h: v.optional(v.number()),
        z: v.optional(v.number()), // left out: on top, as a new item would be
      }),
    ),
    links: v.array(v.object({ from: v.string(), to: v.string(), createdAt: v.number() })),
  },
  handler: async (ctx, { boardId, items, links }) => {
    if (!(await ctx.db.get(boardId))) return items.map(() => null);
    const onBoard = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect();
    const books = new Map<string, Id<"boardItems">>(); // book items on the board, by item id
    const placed = new Set<string>(); // books on the board, by book id
    for (const i of onBoard) if (i.kind === "book" && i.bookId) (books.set(i._id, i._id), placed.add(i.bookId));
    let top = Math.max(0, ...onBoard.map((i) => i.z));
    const made: (Id<"boardItems"> | null)[] = [];
    const byKey = new Map<string, Id<"boardItems">>();
    for (const { key, z, ...it } of items) {
      // A book comes back only if it is still on the shelf and has not been placed again meanwhile.
      if (it.kind === "book" && (!it.bookId || placed.has(it.bookId) || !(await ctx.db.get(it.bookId)))) {
        made.push(null);
        continue;
      }
      if (it.listId && !(await ctx.db.get(it.listId))) it.listId = undefined;
      const id = await ctx.db.insert("boardItems", { ...it, boardId, z: z ?? (it.kind === "zone" ? 0 : ++top) });
      if (it.kind === "book") (books.set(id, id), byKey.set(key, id), placed.add(it.bookId!));
      made.push(id);
    }
    const drawn = new Set((await boardLinks(ctx, boardId)).map((l) => `${l.from}>${l.to}`));
    for (const l of links) {
      const from = byKey.get(l.from) ?? books.get(l.from), to = byKey.get(l.to) ?? books.get(l.to);
      if (!from || !to || from === to || drawn.has(`${from}>${to}`) || drawn.has(`${to}>${from}`)) continue;
      await ctx.db.insert("boardLinks", { boardId, from, to, createdAt: l.createdAt });
      drawn.add(`${from}>${to}`);
    }
    await ctx.db.patch(boardId, { updatedAt: Date.now() });
    return made;
  },
});

/** Draw a read-after arrow: read `to` after `from`. One arrow per pair of books, in one direction. */
export const addLink = ownerMutation({
  args: { boardId: v.id("boards"), from: v.id("boardItems"), to: v.id("boardItems"), createdAt: v.optional(v.number()) },
  handler: async (ctx, { boardId, from, to, createdAt }) => {
    if (from === to) return null;
    const [a, b] = [await ctx.db.get(from), await ctx.db.get(to)];
    if (!a || !b || a.boardId !== boardId || b.boardId !== boardId || a.kind !== "book" || b.kind !== "book") return null;
    const links = await boardLinks(ctx, boardId);
    if (links.some((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return null;
    // Tidy up arrows left behind by a book that was deleted from the shelf while it stood on this board.
    const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect();
    const here = new Set<string>(items.map((i) => i._id));
    for (const l of links) if (!here.has(l.from) || !here.has(l.to)) await ctx.db.delete(l._id);
    await ctx.db.patch(boardId, { updatedAt: Date.now() });
    return ctx.db.insert("boardLinks", { boardId, from, to, createdAt: createdAt ?? Date.now() });
  },
});

export const removeLink = ownerMutation({
  args: { boardId: v.id("boards"), from: v.id("boardItems"), to: v.id("boardItems") },
  handler: async (ctx, { boardId, from, to }) => {
    for (const l of await boardLinks(ctx, boardId)) if (l.from === from && l.to === to) await ctx.db.delete(l._id);
  },
});

export const bringToFront = ownerMutation({
  args: { id: v.id("boardItems") },
  handler: async (ctx, { id }) => {
    const it = await ctx.db.get(id);
    if (!it || it.kind === "zone") return;
    const items = await ctx.db.query("boardItems").withIndex("by_board", (q) => q.eq("boardId", it.boardId)).collect();
    await ctx.db.patch(id, { z: Math.max(...items.map((i) => i.z)) + 1 });
  },
});
