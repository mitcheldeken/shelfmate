// The council: judges run elsewhere (T3 Code orchestrating several models over MCP).
// This module serves judging packets, validates submissions and aggregates them.
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { ownerMutation, ownerQuery } from "./lib";
import { aggregateJudgements, ineligibleReason, judgeStanding, QUORUM, RERUN_COOLDOWN_MS, thinReason, validateJudgement, type RawResult } from "../shared/council";
import { buildJudgePrompt, PROMPT_VERSION } from "../shared/prompt";
import { FEATURE_BY_ID, RUBRIC_VERSION, rubricFor, rubricVersionFor, type Medium } from "../shared/rubric";
import { TAGS } from "../shared/tropes";

export const pending = internalQuery({
  args: { includeScored: v.optional(v.boolean()) },
  handler: async (ctx, { includeScored }) => {
    const books = await ctx.db.query("books").withIndex("by_added").order("desc").collect();
    const out = [];
    for (const b of books) {
      if (!includeScored && b.councilStatus === "scored") continue;
      const js = await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", b._id)).collect();
      const standing = js.map((j) => judgeStanding(j, { evidenceAt: b.evidenceAt, rubricVersion: rubricVersionFor(b.medium) }));
      out.push({
        bookId: b._id,
        title: b.title,
        authors: b.authors,
        year: b.year,
        evidenceStatus: b.evidenceStatus,
        councilStatus: b.councilStatus,
        judgesSoFar: js.map((j) => j.judge),
        /** Judges whose answer does not count and may come out differently now (new prompt or new evidence). */
        rerun: standing.filter((s) => !s.counts && s.outdated).map((s) => s.judge),
        /** Answers that do not count, with the reason. */
        notCounted: standing.filter((s) => !s.counts).map((s) => `${s.judge}: ${s.reason}`),
      });
    }
    return out;
  },
});

export const packet = internalQuery({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const b = await ctx.db.get(bookId);
    if (!b) throw new ConvexError("No such book");
    const prompt = buildJudgePrompt({ medium: b.medium as Medium, title: b.title, authors: b.authors, year: b.year, evidence: b.evidence ?? [] });
    return { bookId, title: b.title, authors: b.authors, year: b.year, evidenceStatus: b.evidenceStatus, ...prompt };
  },
});

async function aggregate(ctx: MutationCtx, bookId: Id<"books">) {
  const js = await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect();
  // Each medium has its own rubric version: a judgement counts only against its book's.
  const version = rubricVersionFor((await ctx.db.get(bookId))?.medium);
  const agg = aggregateJudgements(js, version);
  const doc = {
    bookId,
    rubricVersion: version,
    judges: agg.judges,
    excluded: agg.excluded,
    thin: agg.thin,
    oneLine: agg.oneLine,
    features: agg.features,
    tags: agg.tags,
    proposedTags: agg.proposedTags,
    updatedAt: Date.now(),
  };
  const cur = await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).first();
  if (agg.judges.length === 0) {
    if (cur) await ctx.db.delete(cur._id);
  } else if (cur) await ctx.db.replace(cur._id, doc);
  else await ctx.db.insert("enrichments", doc);
  await ctx.db.patch(bookId, { councilStatus: agg.status });
  return { judges: agg.judges.length, excluded: agg.excluded, thin: agg.thin, quorum: QUORUM, status: agg.status, tags: agg.tags.map((t) => t.id) };
}

export const submit = internalMutation({
  args: { bookId: v.id("books"), judge: v.string(), result: v.any() },
  handler: async (ctx, { bookId, judge, result }) => {
    const b = await ctx.db.get(bookId);
    if (!b) throw new ConvexError("No such book");
    const r = (typeof result === "string" ? JSON.parse(result) : result) as RawResult;
    const { features, tags, warnings } = validateJudgement(r, {
      featureIds: rubricFor(b.medium as Medium).map((f) => f.id),
      sourceIds: (b.evidence ?? []).map((s) => s.id),
      tagIds: TAGS.map((t) => t.id),
    });
    const judgement = {
      judge,
      rubricVersion: r.rubric_version ?? "unknown",
      promptVersion: PROMPT_VERSION,
      identity: r.identity ?? "ambiguous",
      familiarity: r.familiarity ?? "none",
      oneLine: r.one_line,
      features,
      tags,
      proposedTags: (r.proposed_tags ?? []).slice(0, 2).map((p) => ({ label: String(p.label).slice(0, 40), why: p.why })),
    };
    const prev = (await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()).find((j) => j.judge === judge);
    if (prev) await ctx.db.delete(prev._id);
    await ctx.db.insert("judgements", {
      bookId,
      ...judgement,
      limitations: (r.limitations ?? []).map(String).slice(0, 6),
      warnings: warnings.slice(0, 40),
      createdAt: Date.now(),
    });
    const ineligible = ineligibleReason(judgement, rubricVersionFor(b.medium));
    if (ineligible) warnings.unshift(`This judgement is stored but does not count: ${ineligible}.`);
    else {
      const thin = thinReason(judgement);
      if (thin) warnings.unshift(`This judge ${thin}, so its votes are used but it does not count toward the quorum of ${QUORUM}.`);
    }
    const agg = await aggregate(ctx, bookId);
    return { ok: true, warnings, ...agg };
  },
});

// ---------- UI ----------

export const queue = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query("books").collect();
    return {
      awaiting: books.filter((b) => b.councilStatus === "awaiting").length,
      partial: books.filter((b) => b.councilStatus === "partial").length,
      scored: books.filter((b) => b.councilStatus === "scored").length,
      rubricVersion: RUBRIC_VERSION,
      quorum: QUORUM,
      featureCount: Object.keys(FEATURE_BY_ID).length,
    };
  },
});

export const resetBook = ownerMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    for (const j of await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(j._id);
    for (const e of await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(e._id);
    await ctx.db.patch(bookId, { councilStatus: "awaiting" });
  },
});

/**
 * Re-aggregate every book (after a rubric bump or a rule change). Returns how many books ended in each
 * status and the titles that are not scored. Titles go in a list, never as keys: a Convex object key
 * must be ASCII, so one title with an accent would fail the whole run.
 */
export const reaggregateAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query("books").collect();
    const counts: Record<string, number> = {};
    const notScored: { title: string; status: string }[] = [];
    for (const b of books) {
      const { status } = await aggregate(ctx, b._id);
      counts[status] = (counts[status] ?? 0) + 1;
      if (status !== "scored") notScored.push({ title: b.title, status });
    }
    return { books: books.length, counts, notScored };
  },
});

// ---------- T3 Code trigger ----------
// T3_COUNCIL_WEBHOOK_URL (a Convex env var) is a T3 Code webhook task whose prompt runs the score-books
// skill on the owner's machine. The URL carries its own token, so it never leaves the server.

/** Wait this long after a book's evidence lands before an automatic run, so a burst of adds makes one run. */
const AUTO_DELAY_MS = 2 * 60_000;

const webhookUrl = () => process.env.T3_COUNCIL_WEBHOOK_URL || undefined;

async function triggerDoc(ctx: MutationCtx) {
  const cur = await ctx.db.query("councilTrigger").first();
  if (cur) return cur;
  return (await ctx.db.get(await ctx.db.insert("councilTrigger", { autoRun: false })))!;
}

export const trigger = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.db.query("councilTrigger").first();
    return {
      configured: !!webhookUrl(),
      autoRun: s?.autoRun ?? false,
      lastAt: s?.lastAt,
      lastSource: s?.lastSource,
      lastOk: s?.lastOk,
      lastError: s?.lastError,
    };
  },
});

export const requestRun = ownerMutation({
  args: {},
  handler: async (ctx) => {
    if (!webhookUrl()) throw new ConvexError("T3_COUNCIL_WEBHOOK_URL is not set on this deployment");
    const s = await triggerDoc(ctx);
    if (s.lastOk && s.lastAt !== undefined && Date.now() - s.lastAt < RERUN_COOLDOWN_MS)
      throw new ConvexError("The council was just started. Give it a few minutes before starting another run.");
    await ctx.db.patch(s._id, { lastAt: Date.now(), lastSource: "button", lastOk: undefined, lastError: undefined });
    await ctx.scheduler.runAfter(0, internal.council.sendWebhook, { source: "button" });
  },
});

export const setAutoRun = ownerMutation({
  args: { autoRun: v.boolean() },
  handler: async (ctx, { autoRun }) => {
    const s = await triggerDoc(ctx);
    await ctx.db.patch(s._id, { autoRun });
    if (autoRun) await queueAutoRun(ctx);
  },
});

/** Called when a book becomes judgeable. Schedules one debounced webhook if automatic runs are on. */
export async function queueAutoRun(ctx: MutationCtx) {
  if (!webhookUrl()) return;
  const s = await ctx.db.query("councilTrigger").first();
  if (!s?.autoRun) return;
  if (s.autoJob) {
    const job = await ctx.db.system.get(s.autoJob);
    if (job && (job.state.kind === "pending" || job.state.kind === "inProgress")) return;
  }
  const autoJob = await ctx.scheduler.runAfter(AUTO_DELAY_MS, internal.council.sendWebhook, { source: "auto" });
  await ctx.db.patch(s._id, { autoJob });
}

export const sendWebhook = internalAction({
  args: { source: v.string() },
  handler: async (ctx, { source }): Promise<void> => {
    const url = webhookUrl();
    const books: { evidenceStatus: string }[] = await ctx.runQuery(internal.council.pending, {});
    const waiting = books.filter((b) => b.evidenceStatus !== "fetching").length;
    // Nothing to judge: an automatic run would only wake T3 Code to do nothing.
    if (source === "auto" && waiting === 0) {
      await ctx.runMutation(internal.council.recordSend, { source, skipped: true });
      return;
    }
    let ok = false;
    let error: string | undefined;
    if (!url) error = "T3_COUNCIL_WEBHOOK_URL is not set on this deployment";
    else {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event: "council.run", source, waiting }),
        });
        ok = r.ok;
        if (!ok) error = `T3 Code answered ${r.status}: ${(await r.text()).slice(0, 200)}`;
      } catch (e) {
        error = `Could not reach T3 Code: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    await ctx.runMutation(internal.council.recordSend, { source, ok, error });
  },
});

export const recordSend = internalMutation({
  args: { source: v.string(), ok: v.optional(v.boolean()), error: v.optional(v.string()), skipped: v.optional(v.boolean()) },
  handler: async (ctx, { source, ok, error, skipped }) => {
    const s = await triggerDoc(ctx);
    const clearJob = source === "auto" ? { autoJob: undefined } : {};
    if (skipped) {
      await ctx.db.patch(s._id, clearJob);
      return;
    }
    await ctx.db.patch(s._id, { ...clearJob, lastAt: Date.now(), lastSource: source, lastOk: !!ok, lastError: error });
  },
});
