import { v } from "convex/values";
import { ownerMutation, ownerQuery } from "./lib";

import { PALETTE } from "../shared/palette";

export const all = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const lists = await ctx.db.query("lists").collect();
    const lb = await ctx.db.query("listBooks").collect();
    return lists
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((l) => ({ ...l, count: lb.filter((x) => x.listId === l._id).length }));
  },
});

export const create = ownerMutation({
  args: { name: v.string(), color: v.optional(v.string()) },
  handler: async (ctx, { name, color }) => {
    const n = (await ctx.db.query("lists").collect()).length;
    return ctx.db.insert("lists", { name: name.trim() || "Untitled list", color: color ?? PALETTE[n % PALETTE.length], createdAt: Date.now() });
  },
});

export const update = ownerMutation({
  args: { listId: v.id("lists"), name: v.optional(v.string()), color: v.optional(v.string()) },
  handler: async (ctx, { listId, ...patch }) => {
    await ctx.db.patch(listId, Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined)));
  },
});

export const remove = ownerMutation({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    for (const r of await ctx.db.query("listBooks").withIndex("by_list", (q) => q.eq("listId", listId)).collect()) await ctx.db.delete(r._id);
    for (const z of await ctx.db.query("boardItems").collect()) if (z.listId === listId) await ctx.db.patch(z._id, { listId: undefined });
    await ctx.db.delete(listId);
  },
});

export const setMembership = ownerMutation({
  args: { listId: v.id("lists"), bookId: v.id("books"), member: v.boolean() },
  handler: async (ctx, { listId, bookId, member }) => {
    const row = await ctx.db.query("listBooks").withIndex("by_list_book", (q) => q.eq("listId", listId).eq("bookId", bookId)).first();
    if (member && !row) await ctx.db.insert("listBooks", { listId, bookId, addedAt: Date.now() });
    if (!member && row) await ctx.db.delete(row._id);
  },
});
