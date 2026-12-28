import { ownerQuery } from "./lib";
import { RUBRIC_VERSION } from "../shared/rubric";

export const EXPORT_FORMAT = "shelf-export@1";

/**
 * Everything needed to rebuild the shelf: books (with evidence packs), judge outputs, aggregates,
 * lists, boards, profile, and a manifest of stored cover files with download URLs.
 * After a schema change, check the round trip: export → empty the shelf → restore (convex/restore.ts) → export
 * again, then compare the two files with `scripts/restore-check.mjs`.
 */
export const all = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query("books").collect();
    const assets = await Promise.all(
      books
        .filter((b) => b.coverStorageId)
        .map(async (b) => ({ bookId: b._id, storageId: b.coverStorageId!, sourceUrl: b.coverSourceUrl, url: await ctx.storage.getUrl(b.coverStorageId!) })),
    );
    return {
      format: EXPORT_FORMAT,
      exportedAt: new Date().toISOString(),
      rubricVersion: RUBRIC_VERSION,
      counts: { books: books.length },
      data: {
        books,
        judgements: await ctx.db.query("judgements").collect(),
        enrichments: await ctx.db.query("enrichments").collect(),
        lists: await ctx.db.query("lists").collect(),
        listBooks: await ctx.db.query("listBooks").collect(),
        boards: await ctx.db.query("boards").collect(),
        boardItems: await ctx.db.query("boardItems").collect(),
        boardLinks: await ctx.db.query("boardLinks").collect(),
        profile: await ctx.db.query("profile").collect(),
        feedback: await ctx.db.query("feedback").collect(),
        tuning: await ctx.db.query("tuning").collect(),
      },
      assets,
    };
  },
});
