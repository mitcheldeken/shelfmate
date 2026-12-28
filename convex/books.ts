import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { ConvexError } from "convex/values";
import { queueAutoRun } from "./council";
import { guessMedium } from "../shared/medium";
import { ownerAction, ownerMutation, ownerQuery } from "./lib";
import { vSource } from "./schema";
import { mergeHits } from "../shared/search";
import { WikiThrottled, appleCovers, coverOptions, englishCoverId, googleCover, googleVolume, openLibraryWork, searchGoogle, searchOpenLibrary, wikipedia, workAuthors, type CoverOption, type SearchHit } from "./sources";

export const search = ownerAction({
  // The palette asks per provider so a slow Open Library never holds Google's results back
  // (it queries Open Library straight from the browser and only falls back to this action).
  // Without `provider`: both, merged.
  args: { q: v.string(), provider: v.optional(v.union(v.literal("openlibrary"), v.literal("google"))) },
  handler: async (_ctx, { q, provider }): Promise<{ hits: SearchHit[]; unavailable: string[] }> => {
    if (q.trim().length < 2) return { hits: [], unavailable: [] };
    const unavailable: string[] = [];
    const [ol, g] = await Promise.all([
      provider === "google" ? [] : searchOpenLibrary(q).catch(() => (unavailable.push("Open Library"), [] as SearchHit[])),
      provider === "openlibrary" ? [] : searchGoogle(q).catch(() => (unavailable.push("Google Books"), [] as SearchHit[])),
    ]);
    return { hits: provider ? [...ol, ...g] : mergeHits(q, ol, g), unavailable };
  },
});

const vHit = v.object({
  key: v.string(),
  title: v.string(),
  subtitle: v.optional(v.string()),
  authors: v.array(v.string()),
  year: v.optional(v.number()),
  pages: v.optional(v.number()),
  isbn: v.optional(v.string()),
  olWorkKey: v.optional(v.string()),
  olCoverId: v.optional(v.number()),
  googleId: v.optional(v.string()),
  coverUrl: v.optional(v.string()),
  language: v.optional(v.string()),
  subjects: v.array(v.string()),
  source: v.string(),
});

export async function insertBook(ctx: { db: import("./_generated/server").MutationCtx["db"]; scheduler: import("./_generated/server").MutationCtx["scheduler"] }, hit: typeof vHit.type) {
  if (hit.olWorkKey) {
    const dup = await ctx.db.query("books").withIndex("by_ol", (q) => q.eq("olWorkKey", hit.olWorkKey)).first();
    if (dup) return { bookId: dup._id, existed: true };
  }
  const coverSourceUrl = hit.olCoverId ? `https://covers.openlibrary.org/b/id/${hit.olCoverId}-L.jpg` : hit.coverUrl;
  const bookId = await ctx.db.insert("books", {
    title: hit.title,
    subtitle: hit.subtitle,
    authors: [...new Set(hit.authors)].slice(0, 3),
    year: hit.year,
    pages: hit.pages,
    isbn: hit.isbn,
    olWorkKey: hit.olWorkKey,
    olCoverId: hit.olCoverId,
    googleId: hit.googleId,
    coverSourceUrl,
    subjects: hit.subjects,
    // A first guess from the search hit; the evidence refines it while nothing has been judged.
    medium: guessMedium({ subjects: hit.subjects })?.medium ?? "fiction_book",
    evidenceStatus: "fetching",
    councilStatus: "awaiting",
    addedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.books.gatherEvidence, { bookId });
  return { bookId, existed: false };
}

export const add = ownerMutation({
  args: { hit: vHit, listId: v.optional(v.id("lists")) },
  handler: async (ctx, { hit, listId }) => {
    const r = await insertBook(ctx, hit);
    if (listId) {
      const has = await ctx.db.query("listBooks").withIndex("by_list_book", (q) => q.eq("listId", listId).eq("bookId", r.bookId)).first();
      if (!has) await ctx.db.insert("listBooks", { listId, bookId: r.bookId, addedAt: Date.now() });
    }
    return r;
  },
});

async function withCover(ctx: QueryCtx, b: Doc<"books">) {
  const coverUrl = b.coverStorageId ? await ctx.storage.getUrl(b.coverStorageId) : (b.coverSourceUrl ?? null);
  return { ...b, coverUrl, evidence: undefined };
}

export const list = ownerQuery({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query("books").withIndex("by_added").order("desc").collect();
    const enr = await ctx.db.query("enrichments").collect();
    const byBook = new Map(enr.map((e) => [e.bookId, e]));
    const lb = await ctx.db.query("listBooks").collect();
    return Promise.all(
      books.map(async (b) => ({
        ...(await withCover(ctx, b)),
        enrichment: byBook.get(b._id) ?? null,
        listIds: lb.filter((x) => x.bookId === b._id).map((x) => x.listId),
      })),
    );
  },
});

export const get = ownerQuery({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const b = await ctx.db.get(bookId);
    if (!b) return null;
    const enrichment = await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).first();
    const judgements = await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect();
    const listIds = (await ctx.db.query("listBooks").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()).map((x) => x.listId);
    return {
      ...(await withCover(ctx, b)),
      sources: (b.evidence ?? []).map((s) => ({ id: s.id, type: s.type, url: s.url })),
      enrichment,
      judges: judgements.map((j) => ({ judge: j.judge, createdAt: j.createdAt, familiarity: j.familiarity, identity: j.identity })),
      listIds,
    };
  },
});

export const remove = ownerMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const b = await ctx.db.get(bookId);
    if (!b) return;
    const rows = [
      ...(await ctx.db.query("listBooks").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()),
      ...(await ctx.db.query("boardItems").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()),
      ...(await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()),
      ...(await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()),
      ...(await ctx.db.query("feedback").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()),
    ];
    // Read-after links on a board point at this book's board items: they go with them.
    const items = rows.filter((r) => "boardId" in r && "kind" in r) as Doc<"boardItems">[];
    for (const boardId of new Set(items.map((i) => i.boardId))) {
      const ids = new Set(items.filter((i) => i.boardId === boardId).map((i) => i._id as string));
      for (const l of await ctx.db.query("boardLinks").withIndex("by_board", (q) => q.eq("boardId", boardId)).collect())
        if (ids.has(l.from) || ids.has(l.to)) await ctx.db.delete(l._id);
    }
    for (const r of rows) await ctx.db.delete(r._id);
    if (b.coverStorageId) await ctx.storage.delete(b.coverStorageId);
    await ctx.db.delete(bookId);
  },
});

export const setCoverColor = ownerMutation({
  args: { bookId: v.id("books"), color: v.string() },
  handler: async (ctx, { bookId, color }) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    await ctx.db.patch(bookId, { coverColor: color });
  },
});

/** The cover's width / height as a client measured it. Held so the next render reserves the cover's space. */
export const setCoverAspect = ownerMutation({
  args: { bookId: v.id("books"), aspect: v.number() },
  handler: async (ctx, { bookId, aspect }) => {
    if (!(aspect >= 0.2 && aspect <= 5)) return;
    await ctx.db.patch(bookId, { coverAspect: aspect });
  },
});

export const refetchEvidence = ownerMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    await ctx.db.patch(bookId, { evidenceStatus: "fetching" });
    await ctx.scheduler.runAfter(0, internal.books.gatherEvidence, { bookId });
  },
});

// ---------- evidence ----------

export const getInternal = internalQuery({ args: { bookId: v.id("books") }, handler: (ctx, { bookId }) => ctx.db.get(bookId) });

export const saveEvidence = internalMutation({
  args: {
    bookId: v.id("books"),
    evidence: v.array(vSource),
    status: v.string(),
    patch: v.object({
      description: v.optional(v.string()),
      pages: v.optional(v.number()),
      year: v.optional(v.number()),
      subjects: v.optional(v.array(v.string())),
      coverStorageId: v.optional(v.id("_storage")),
      googleId: v.optional(v.string()),
      authors: v.optional(v.array(v.string())),
      olCoverId: v.optional(v.number()),
      coverSourceUrl: v.optional(v.string()),
      medium: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { bookId, evidence, status, patch }) => {
    const b = await ctx.db.get(bookId);
    if (!b) return;
    const locked = new Set(b.locked ?? []);
    const clean: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined));
    // Owner corrections win over anything a refresh finds.
    if (locked.has("authors")) delete clean.authors;
    else if (clean.authors) clean.creators = (clean.authors as string[]).map((name) => ({ name, role: "author" }));
    for (const f of ["year", "pages"]) if (locked.has(f)) delete clean[f];
    // The medium picks the rubric: once judges have answered, only the owner changes it (and re-judges).
    if (clean.medium && clean.medium !== b.medium) {
      const judged = await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).first();
      if (locked.has("medium") || judged) delete clean.medium;
    }
    if (locked.has("cover")) for (const f of ["coverStorageId", "olCoverId", "coverSourceUrl"]) delete clean[f];
    // A new cover replaces the old file and invalidates the extracted colour.
    if (patch.coverStorageId && b.coverStorageId && patch.coverStorageId !== b.coverStorageId) {
      await ctx.storage.delete(b.coverStorageId);
      clean.coverColor = undefined;
    }
    // Judges that already answered did so on the old pack; the council asks the ones that do not count again.
    const changed = JSON.stringify(b.evidence ?? []) !== JSON.stringify(evidence);
    await ctx.db.patch(bookId, { ...clean, evidence, evidenceStatus: status, ...(changed ? { evidenceAt: Date.now() } : {}) });
    if (b.councilStatus !== "scored") await queueAutoRun(ctx);
  },
});

export const gatherEvidence = internalAction({
  args: { bookId: v.id("books"), force: v.optional(v.boolean()), attempt: v.optional(v.number()) },
  handler: async (ctx, { bookId, force, attempt = 0 }) => {
    let wikiThrottled = false;
    const b = await ctx.runQuery(internal.books.getInternal, { bookId });
    if (!b) return;
    const author = b.authors[0];
    const [work, g, wiki, authors, olCover, apple] = await Promise.all([
      b.olWorkKey ? openLibraryWork(b.olWorkKey).catch(() => null) : null,
      googleVolume({ isbn: b.isbn, title: b.title, author }).catch(() => null),
      wikipedia(b.title, author, b.subtitle).catch((e) => ((wikiThrottled = e instanceof WikiThrottled), null)),
      b.olWorkKey ? workAuthors(b.olWorkKey).catch(() => null) : null,
      b.olWorkKey ? englishCoverId(b.olWorkKey, b.olCoverId).catch(() => b.olCoverId) : b.olCoverId,
      appleCovers({ title: b.title, author, isbn: b.isbn }).catch(() => []),
    ]);
    const ev: { id: string; type: string; url?: string; text: string }[] = [];
    const push = (type: string, url: string | undefined, text: string | undefined) => {
      if (text && text.trim().length > 20) ev.push({ id: `S${ev.length + 1}`, type, url, text: text.slice(0, type === "wikipedia_plot" ? 3000 : 1500) });
    };
    if (work) {
      push("openlibrary_work", `https://openlibrary.org${b.olWorkKey}`, [
        work.description && `Description: ${work.description}`,
        work.subjects.length && `Subjects: ${work.subjects.slice(0, 25).join(", ")}`,
        work.places.length && `Places: ${work.places.slice(0, 10).join(", ")}`,
        work.times.length && `Times: ${work.times.slice(0, 6).join(", ")}`,
        work.firstSentence && `First sentence: ${work.firstSentence}`,
      ].filter(Boolean).join("\n"));
    }
    if (g) {
      const dup = work?.description && g.description && g.description.slice(0, 80) === work.description.slice(0, 80);
      push("google_books", `https://books.google.com/books?id=${g.id}`, [
        g.description && !dup && `Description: ${g.description}`,
        g.categories.length && `Categories: ${g.categories.join(", ")}`,
        g.pageCount && `Pages: ${g.pageCount}`,
        g.maturity && `Maturity rating: ${g.maturity}`,
        g.snippet && `Snippet: ${g.snippet}`,
      ].filter(Boolean).join("\n"));
    }
    if (wiki) {
      push("wikipedia_lead", wiki.url, wiki.lead);
      push("wikipedia_plot", wiki.url, wiki.plot && `PLOT SUMMARY (spoilers; for judging only):\n${wiki.plot}`);
    }

    // Cover → our storage so it never disappears and has CORS for colour extraction.
    // Apple Books first: flat publisher artwork. Open Library covers are often photos of a physical copy.
    let coverStorageId: Id<"_storage"> | undefined;
    const coverUrl =
      apple[0]?.url ??
      (olCover ? `https://covers.openlibrary.org/b/id/${olCover}-L.jpg` : undefined) ??
      b.coverSourceUrl ??
      (g?.thumbnail ? googleCover(g.thumbnail) : undefined);
    if (coverUrl && !(b.locked ?? []).includes("cover") && (!b.coverStorageId || (force && olCover !== b.olCoverId))) {
      try {
        const r = await fetch(coverUrl);
        const blob = await r.blob();
        if (r.ok && blob.size > 1500 && blob.type.startsWith("image/")) coverStorageId = await ctx.storage.store(blob);
      } catch {
        /* keep the remote url */
      }
    }

    await ctx.runMutation(internal.books.saveEvidence, {
      bookId,
      evidence: ev,
      status: ev.length ? "ready" : "failed",
      patch: {
        description: work?.description ?? g?.description ?? b.description,
        pages: b.pages ?? g?.pageCount,
        year: b.year ?? (g?.publishedDate ? parseInt(g.publishedDate.slice(0, 4)) || undefined : undefined),
        subjects: b.subjects.length ? b.subjects : [...(work?.subjects ?? []), ...(g?.categories ?? [])].slice(0, 12),
        coverStorageId,
        googleId: b.googleId ?? g?.id,
        authors: authors ?? undefined,
        olCoverId: olCover,
        coverSourceUrl: coverUrl,
        medium: guessMedium({ subjects: work?.subjects, categories: g?.categories, lead: wiki?.lead })?.medium,
      },
    });
    // Wikipedia was throttling: try again later (1, 3, then 6 minutes) rather than settle for less evidence.
    if (wikiThrottled && attempt < 3) {
      await ctx.scheduler.runAfter([60_000, 180_000, 360_000][attempt], internal.books.gatherEvidence, { bookId, attempt: attempt + 1 });
    }
  },
});

/** The catalogue signals the medium guess reads, rebuilt from a stored book and its evidence pack. */
function mediumSignals(b: Doc<"books">) {
  const text = (type: string) => b.evidence?.find((e) => e.type === type)?.text;
  const line = (t: string | undefined, label: string) => t?.match(new RegExp(`^${label}: (.*)$`, "m"))?.[1].split(", ");
  return {
    subjects: line(text("openlibrary_work"), "Subjects") ?? b.subjects,
    categories: line(text("google_books"), "Categories") ?? [],
    lead: text("wikipedia_lead"),
  };
}

/**
 * Maintenance: books whose kind (fiction or non-fiction) disagrees with what the catalogue says now.
 * A judged book keeps its kind until someone changes it, so books judged before the guess existed,
 * or before it improved, show up here. Read-only; fix one with `books:setMedium`.
 */
export const mediumReview = internalQuery({
  args: {},
  handler: async (ctx) => {
    const out = [];
    for (const b of await ctx.db.query("books").collect()) {
      const guess = guessMedium(mediumSignals(b));
      if (!guess || guess.medium === b.medium) continue;
      out.push({ bookId: b._id, title: b.title, medium: b.medium, guess: guess.medium, locked: (b.locked ?? []).includes("medium"), why: guess.why.slice(0, 6) });
    }
    return out;
  },
});

/**
 * Maintenance: file a book as fiction or non-fiction. The kind picks the rubric, so the judgements made
 * on the other rubric are thrown away and the book goes back to the council. The kind is not locked:
 * that is for a correction the owner makes by hand.
 */
export const setMedium = internalMutation({
  args: { bookId: v.id("books"), medium: v.union(v.literal("fiction_book"), v.literal("nonfiction_book")) },
  handler: async (ctx, { bookId, medium }) => {
    const b = await ctx.db.get(bookId);
    if (!b) throw new ConvexError("No such book");
    if (b.medium === medium) return { changed: false };
    for (const j of await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(j._id);
    for (const e of await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(e._id);
    await ctx.db.patch(bookId, { medium, councilStatus: "awaiting" });
    await queueAutoRun(ctx);
    return { changed: true };
  },
});

/** Maintenance: refresh evidence/covers/authors for every book and re-derive cover colours. */
export const backfillAll = internalMutation({
  args: { clearColors: v.optional(v.boolean()) },
  handler: async (ctx, { clearColors }) => {
    const books = await ctx.db.query("books").collect();
    for (const [i, b] of books.entries()) {
      if (clearColors) await ctx.db.patch(b._id, { coverColor: undefined });
      await ctx.scheduler.runAfter(i * 8000, internal.books.gatherEvidence, { bookId: b._id, force: true }); // spaced: Wikipedia throttles bursts
    }
    return books.length;
  },
});

/** Maintenance: point a book at a specific Open Library cover and re-fetch it. */
export const setCover = internalMutation({
  args: { bookId: v.id("books"), olCoverId: v.number() },
  handler: async (ctx, { bookId, olCoverId }) => {
    const b = await ctx.db.get(bookId);
    if (!b) return;
    if (b.coverStorageId) await ctx.storage.delete(b.coverStorageId);
    await ctx.db.patch(bookId, { olCoverId, coverSourceUrl: `https://covers.openlibrary.org/b/id/${olCoverId}-L.jpg`, coverStorageId: undefined, coverColor: undefined });
    await ctx.scheduler.runAfter(0, internal.books.gatherEvidence, { bookId });
  },
});

// ---------- repair: metadata, creators, covers ----------

const vCreator = v.object({ name: v.string(), role: v.string() });
export const CREATOR_ROLES = ["author", "illustrator", "translator", "editor", "narrator"];

/**
 * Owner correction of a book's metadata. Corrected fields are locked against future refreshes.
 * Returns whether the book's identity changed (title, author or year): the existing scores were
 * judged on the old identity, so the UI offers a re-judge.
 */
export const updateMeta = ownerMutation({
  args: {
    bookId: v.id("books"),
    title: v.optional(v.string()),
    subtitle: v.optional(v.string()),
    creators: v.optional(v.array(vCreator)),
    year: v.optional(v.union(v.number(), v.null())),
    pages: v.optional(v.union(v.number(), v.null())),
    medium: v.optional(v.union(v.literal("fiction_book"), v.literal("nonfiction_book"))),
  },
  handler: async (ctx, { bookId, ...a }) => {
    const b = await ctx.db.get(bookId);
    if (!b) throw new ConvexError("No such book");
    const patch: Record<string, unknown> = {};
    const locked = new Set(b.locked ?? []);
    let identityChanged = false;
    if (a.title !== undefined && a.title.trim() && a.title.trim() !== b.title) {
      patch.title = a.title.trim();
      identityChanged = true;
      locked.add("title");
    }
    if (a.subtitle !== undefined && (a.subtitle.trim() || undefined) !== b.subtitle) {
      patch.subtitle = a.subtitle.trim() || undefined;
      locked.add("subtitle");
    }
    if (a.creators !== undefined) {
      const creators = a.creators
        .map((c) => ({ name: c.name.trim(), role: CREATOR_ROLES.includes(c.role) ? c.role : "author" }))
        .filter((c) => c.name);
      const authors = creators.filter((c) => c.role === "author").map((c) => c.name);
      if (!authors.length) throw new ConvexError("A book needs at least one author.");
      if (authors.join("|") !== b.authors.join("|")) identityChanged = true;
      patch.creators = creators;
      patch.authors = authors;
      locked.add("authors");
    }
    if (a.year !== undefined && (a.year ?? undefined) !== b.year) {
      patch.year = a.year ?? undefined;
      locked.add("year");
      identityChanged = true;
    }
    if (a.pages !== undefined && (a.pages ?? undefined) !== b.pages) {
      patch.pages = a.pages ?? undefined;
      locked.add("pages");
    }
    // The medium picks the rubric, so judgements on the other one stop counting: offer a re-judge.
    if (a.medium !== undefined && a.medium !== b.medium) {
      patch.medium = a.medium;
      locked.add("medium");
      identityChanged = true;
    }
    if (!Object.keys(patch).length) return { identityChanged: false };
    await ctx.db.patch(bookId, { ...patch, locked: [...locked] });
    const judged = !!(await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).first());
    return { identityChanged: identityChanged && judged };
  },
});

/** Throw away the judgements, refresh the evidence for the (corrected) identity, and queue for the council. */
export const rejudge = ownerMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    for (const j of await ctx.db.query("judgements").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(j._id);
    for (const e of await ctx.db.query("enrichments").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) await ctx.db.delete(e._id);
    await ctx.db.patch(bookId, { councilStatus: "awaiting", evidenceStatus: "fetching" });
    await ctx.scheduler.runAfter(0, internal.books.gatherEvidence, { bookId });
  },
});

export const listCoverOptions = ownerAction({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }): Promise<CoverOption[]> => {
    const b = await ctx.runQuery(internal.books.getInternal, { bookId });
    if (!b) return [];
    return coverOptions({ workKey: b.olWorkKey, title: b.title, author: b.authors[0], isbn: b.isbn });
  },
});

async function replaceCover(ctx: import("./_generated/server").MutationCtx, bookId: Id<"books">, patch: { coverStorageId?: Id<"_storage">; coverSourceUrl?: string; olCoverId?: number }) {
  const b = await ctx.db.get(bookId);
  if (!b) throw new ConvexError("No such book");
  if (b.coverStorageId && b.coverStorageId !== patch.coverStorageId) await ctx.storage.delete(b.coverStorageId);
  const locked = new Set(b.locked ?? []);
  locked.add("cover");
  await ctx.db.patch(bookId, { coverStorageId: undefined, coverColor: undefined, ...patch, locked: [...locked] });
}

/** Pick a cover from the picker (or a pasted image URL); it is downloaded into our storage. */
export const chooseCover = ownerMutation({
  args: { bookId: v.id("books"), url: v.string(), olCoverId: v.optional(v.number()) },
  handler: async (ctx, { bookId, url, olCoverId }) => {
    if (!/^https:\/\//.test(url)) throw new ConvexError("Use an https image URL.");
    await replaceCover(ctx, bookId, { coverSourceUrl: url, olCoverId });
    await ctx.scheduler.runAfter(0, internal.books.storeCover, { bookId, url });
  },
});

export const storeCover = internalAction({
  args: { bookId: v.id("books"), url: v.string() },
  handler: async (ctx, { bookId, url }) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const blob = await r.blob();
      if (!r.ok || blob.size < 1000 || !blob.type.startsWith("image/")) return;
      const storageId = await ctx.storage.store(blob);
      await ctx.runMutation(internal.books.attachStoredCover, { bookId, storageId, url });
    } catch {
      /* the remote URL stays as the cover */
    }
  },
});

export const attachStoredCover = internalMutation({
  args: { bookId: v.id("books"), storageId: v.id("_storage"), url: v.string() },
  handler: async (ctx, { bookId, storageId, url }) => {
    const b = await ctx.db.get(bookId);
    // Ignore a late download if the owner picked another cover meanwhile.
    if (!b || b.coverSourceUrl !== url) return void (await ctx.storage.delete(storageId));
    await ctx.db.patch(bookId, { coverStorageId: storageId, coverColor: undefined });
  },
});

export const generateCoverUploadUrl = ownerMutation({ args: {}, handler: (ctx) => ctx.storage.generateUploadUrl() });

/** Use an uploaded image file as the cover. */
export const useUploadedCover = ownerMutation({
  args: { bookId: v.id("books"), storageId: v.id("_storage") },
  handler: async (ctx, { bookId, storageId }) => {
    await replaceCover(ctx, bookId, { coverStorageId: storageId, coverSourceUrl: undefined, olCoverId: undefined });
  },
});

/** Maintenance: forget extracted cover colours so clients re-derive them (after a colour-algorithm change). */
export const clearCoverColors = internalMutation({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query("books").collect();
    for (const b of books) if (b.coverColor) await ctx.db.patch(b._id, { coverColor: undefined });
    return books.length;
  },
});
