import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { insertBook } from "./books";

export const bookSummary = internalQuery({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const b = await ctx.db.get(bookId);
    if (!b) return null;
    const e = await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).first();
    return {
      title: b.title,
      authors: b.authors,
      councilStatus: b.councilStatus,
      medium: b.medium,
      judges: e?.judges ?? [],
      tags: e?.tags ?? [],
      features: (e?.features ?? []).map((f) => ({ id: f.id, score: f.score, basis: f.basis, confidence: f.confidence, spread: f.spread, votes: f.votes })),
    };
  },
});

export const addBook = internalMutation({
  args: { hit: v.any() },
  handler: async (ctx, { hit }) => {
    if (!hit?.title || !Array.isArray(hit?.authors)) throw new Error("hit must come from search_books");
    return insertBook(ctx, {
      key: String(hit.key ?? ""),
      title: String(hit.title),
      subtitle: hit.subtitle,
      authors: hit.authors.map(String),
      year: hit.year,
      pages: hit.pages,
      isbn: hit.isbn,
      olWorkKey: hit.olWorkKey,
      olCoverId: hit.olCoverId,
      googleId: hit.googleId,
      coverUrl: hit.coverUrl,
      subjects: Array.isArray(hit.subjects) ? hit.subjects.map(String) : [],
      source: String(hit.source ?? "openlibrary"),
    });
  },
});
