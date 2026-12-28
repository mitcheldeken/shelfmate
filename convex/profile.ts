import { v } from "convex/values";
import { ownerMutation, ownerQuery } from "./lib";

export const get = ownerQuery({ args: {}, handler: async (ctx) => (await ctx.db.query("profile").first()) ?? null });

export const save = ownerMutation({
  args: {
    mbti: v.optional(v.string()),
    enneagram: v.optional(v.number()),
    wing: v.optional(v.number()),
    tritype: v.optional(v.array(v.number())),
    instincts: v.optional(v.array(v.string())),
    bigFive: v.optional(v.object({ O: v.optional(v.number()), C: v.optional(v.number()), E: v.optional(v.number()), A: v.optional(v.number()), N: v.optional(v.number()) })),
    overrides: v.optional(v.record(v.string(), v.number())),
    harmTolerance: v.optional(v.number()),
  },
  handler: async (ctx, p) => {
    const cur = await ctx.db.query("profile").first();
    if (cur) await ctx.db.replace(cur._id, p);
    else await ctx.db.insert("profile", p);
  },
});
