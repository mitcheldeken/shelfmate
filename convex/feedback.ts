// Owner feedback on fit. Nothing here changes a weight unless the owner applies a proposal.
import { ConvexError, v } from "convex/values";
import { ownerMutation, ownerQuery } from "./lib";
import { FEATURE_BY_ID, rubricVersionFor } from "../shared/rubric";

const vDispute = v.object({ feature: v.string(), kind: v.union(v.literal("less"), v.literal("more"), v.literal("wrong")) });
const vVerdict = v.union(v.literal("too_high"), v.literal("right"), v.literal("too_low"));

/** All feedback and tuning decisions. Small tables: the owner gives feedback by hand. */
export const all = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("feedback").collect();
    const titles = new Map<string, string>();
    for (const r of rows) titles.set(r.bookId, (await ctx.db.get(r.bookId))?.title ?? "Removed book");
    return {
      feedback: rows.map((r) => ({ ...r, title: titles.get(r.bookId) })),
      decisions: (await ctx.db.query("tuning").collect()).map(({ feature, decision, at }) => ({ feature, decision, at })),
    };
  },
});

/** Set (or clear, with no verdict and no disputes) the owner's feedback on one book. */
export const set = ownerMutation({
  args: {
    bookId: v.id("books"),
    verdict: v.optional(vVerdict),
    disputes: v.array(vDispute),
    note: v.optional(v.string()),
    grade: v.union(v.number(), v.null()),
    drivers: v.array(v.object({ feature: v.string(), value: v.number() })),
    profileLabel: v.string(),
  },
  handler: async (ctx, a) => {
    const book = await ctx.db.get(a.bookId);
    if (!book) throw new ConvexError("No such book");
    const disputes = a.disputes.filter((d) => FEATURE_BY_ID[d.feature]).slice(0, 12);
    const cur = await ctx.db.query("feedback").withIndex("by_book", (q) => q.eq("bookId", a.bookId)).first();
    if (!a.verdict && !disputes.length && !a.note?.trim()) {
      if (cur) await ctx.db.delete(cur._id);
      return;
    }
    const doc = {
      bookId: a.bookId,
      verdict: a.verdict,
      disputes,
      note: a.note?.trim().slice(0, 500) || undefined,
      grade: a.grade,
      drivers: a.drivers.slice(0, 30),
      rubricVersion: rubricVersionFor(book.medium),
      profileLabel: a.profileLabel,
      updatedAt: Date.now(),
    };
    if (cur) await ctx.db.replace(cur._id, doc);
    else await ctx.db.insert("feedback", doc);
  },
});

/** Apply a proposal: set the nudge in the profile and remember the decision. */
export const apply = ownerMutation({
  args: { feature: v.string(), from: v.number(), to: v.number() },
  handler: async (ctx, { feature, from, to }) => {
    if (!FEATURE_BY_ID[feature]) throw new ConvexError("Unknown feature");
    const value = Math.max(-2, Math.min(2, Math.round(to)));
    const p = await ctx.db.query("profile").first();
    if (!p) throw new ConvexError("Set your type first");
    await ctx.db.patch(p._id, { overrides: { ...p.overrides, [feature]: value } });
    await ctx.db.insert("tuning", { feature, decision: "applied", from, to: value, at: Date.now() });
  },
});

export const dismiss = ownerMutation({
  args: { feature: v.string(), from: v.number() },
  handler: async (ctx, { feature, from }) => {
    await ctx.db.insert("tuning", { feature, decision: "dismissed", from, at: Date.now() });
  },
});
