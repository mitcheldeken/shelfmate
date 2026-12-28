// The library as T3 Code reads and files it: questions about the shelf are answered outside the app,
// over the MCP endpoint (convex/http.ts), with the owner's own models. Never called by judges.
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import type { Profile } from "../shared/fit";
import { explainBook, librarySnapshot, type LibraryInput } from "../shared/library";
import { PALETTE } from "../shared/palette";

async function load(ctx: QueryCtx): Promise<LibraryInput> {
  const profile = await ctx.db.query("profile").first();
  const { _id, _creationTime, ...rest } = profile ?? ({} as NonNullable<typeof profile>);
  void _id;
  void _creationTime;
  return {
    books: await ctx.db.query("books").collect(),
    enrichments: await ctx.db.query("enrichments").collect(),
    lists: await ctx.db.query("lists").collect(),
    listBooks: await ctx.db.query("listBooks").collect(),
    boards: await ctx.db.query("boards").collect(),
    boardItems: await ctx.db.query("boardItems").collect(),
    profile: profile ? (rest as Profile) : null,
  };
}

export const snapshot = internalQuery({ args: {}, handler: async (ctx) => librarySnapshot(await load(ctx)) });

export const explain = internalQuery({
  args: { bookId: v.string() },
  handler: async (ctx, { bookId }) => {
    const book = explainBook(await load(ctx), bookId);
    if (!book) throw new ConvexError("No such book. Use a bookId from get_library.");
    return book;
  },
});

/**
 * File books into a list by name, creating the list when no list has that name. With `replace` the list
 * ends up holding exactly these books. Books stay on the shelf either way; nothing is deleted from it.
 */
export const saveList = internalMutation({
  args: { name: v.string(), bookIds: v.array(v.string()), replace: v.optional(v.boolean()) },
  handler: async (ctx, { name, bookIds, replace }) => {
    const wanted = name.trim();
    if (!wanted) throw new ConvexError("A list needs a name");
    const ids = [];
    const unknownBookIds = [];
    for (const raw of new Set(bookIds)) {
      const id = ctx.db.normalizeId("books", raw);
      if (id && (await ctx.db.get(id))) ids.push(id);
      else unknownBookIds.push(raw);
    }
    if (ids.length === 0) throw new ConvexError("None of these book ids are on the shelf. Use bookIds from get_library.");

    const lists = await ctx.db.query("lists").collect();
    const existing = lists.find((l) => l.name.trim().toLowerCase() === wanted.toLowerCase());
    const listId = existing?._id ?? (await ctx.db.insert("lists", { name: wanted, color: PALETTE[lists.length % PALETTE.length], createdAt: Date.now() }));

    const rows = await ctx.db.query("listBooks").withIndex("by_list", (q) => q.eq("listId", listId)).collect();
    const have = new Set(rows.map((r) => r.bookId));
    let added = 0;
    let removed = 0;
    const now = Date.now();
    for (const [i, bookId] of ids.entries()) {
      if (have.has(bookId)) continue;
      await ctx.db.insert("listBooks", { listId, bookId, addedAt: now + i });
      added++;
    }
    if (replace) {
      const keep = new Set(ids);
      for (const r of rows) {
        if (keep.has(r.bookId)) continue;
        await ctx.db.delete(r._id);
        removed++;
      }
    }
    return { listId, name: existing?.name ?? wanted, created: !existing, added, removed, books: rows.length + added - removed, unknownBookIds };
  },
});
