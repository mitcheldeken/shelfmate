import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { internal } from './_generated/api';
import { internalMutation, internalQuery } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { ownerAction, ownerMutation, ownerQuery } from './lib';
import { planRestore, restoreBatch, REFERENCES, TABLE_ORDER, type PlannedRow } from '../shared/restore';

// No optimistic update: an upload URL changes no shelf data. Restore actions commit server batches;
// inventing client IDs here would conflict with the persistent server-side reference map.
export const uploadUrl = ownerMutation({ args: {}, returns: v.string(), handler: ctx => ctx.storage.generateUploadUrl() });
export const status = ownerQuery({
  args: {}, returns: v.any(),
  handler: async ctx => ({ run: await ctx.db.query('restoreRuns').order('desc').first(), hasBooks: !!await ctx.db.query('books').first() }),
});
export const failures = ownerQuery({
  args: { runId: v.id('restoreRuns'), paginationOpts: paginationOptsValidator }, returns: v.any(),
  handler: (ctx, { runId, paginationOpts }) => ctx.db.query('restoreFailures').withIndex('by_run', q => q.eq('runId', runId)).paginate(paginationOpts),
});
export const getRun = internalQuery({ args: { runId: v.id('restoreRuns') }, returns: v.any(), handler: (ctx, { runId }) => ctx.db.get(runId) });
export const begin = internalMutation({
  args: { fileId: v.id('_storage'), total: v.number(), coverTotal: v.number(), exportedAt: v.string() }, returns: v.id('restoreRuns'),
  handler: async (ctx, args) => {
    const last = await ctx.db.query('restoreRuns').order('desc').first();
    if (last && last.phase !== 'done') throw new Error('A restore is unfinished. Resume it in Settings.');
    if (await ctx.db.query('books').first()) throw new Error('Restore needs an empty shelf. Books already exist, so restoring would mix two shelves.');
    // Also refuse orphaned arrangements rather than quietly merge them into an imported shelf.
    for (const table of TABLE_ORDER.filter(t => t !== 'books' && t !== 'profile')) {
      if (await ctx.db.query(table).first()) throw new Error(`Restore needs an empty shelf. ${table} already contains data.`);
    }
    return ctx.db.insert('restoreRuns', { ...args, phase: 'rows', cursor: 0, coverCursor: 0, failures: 0 });
  },
});
export const start = ownerAction({
  args: { fileId: v.id('_storage') }, returns: v.id('restoreRuns'),
  handler: async (ctx, { fileId }): Promise<Id<'restoreRuns'>> => {
    const file = await ctx.storage.get(fileId);
    if (!file) throw new Error('The uploaded export is missing. Pick the file again.');
    const plan = planRestore(JSON.parse(await file.text()));
    return ctx.runMutation(internal.restore.begin, { fileId, total: plan.rows.length, coverTotal: plan.assets.length, exportedAt: plan.exportedAt });
  },
});
export const insertBatch = internalMutation({
  args: { runId: v.id('restoreRuns'), cursor: v.number(), rows: v.array(v.object({ table: v.string(), oldId: v.string(), value: v.any() })) }, returns: v.null(),
  handler: async (ctx, { runId, cursor, rows }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.phase !== 'rows' || run.cursor !== cursor) return null;
    if (rows.length > 32) throw new Error('Restore batch too large.');
    for (const r of rows) {
      const row = r as PlannedRow;
      const value = { ...row.value };
      for (const [key, target] of Object.entries(REFERENCES[row.table] ?? {})) if (value[key] !== undefined) {
        const mapped = await ctx.db.query('restoreRows').withIndex('by_run_table_old', q => q.eq('runId', runId).eq('table', target).eq('oldId', value[key] as string)).unique();
        if (!mapped) throw new Error(`Missing restored reference ${row.table}.${key}.`);
        value[key] = mapped.newId;
      }
      // Profile is the one singleton a fresh signed-in deployment may already have.
      if (row.table === 'profile') {
        const profile = await ctx.db.query('profile').first();
        if (profile) await ctx.db.delete(profile._id);
      }
      // Dynamic table name is checked by planRestore; Convex still validates every inserted value.
      const newId = await ctx.db.insert(row.table as 'books', value as never);
      await ctx.db.insert('restoreRows', { runId, table: row.table, oldId: row.oldId, newId });
    }
    const next = cursor + rows.length;
    await ctx.db.patch(runId, { cursor: next, phase: next === run.total ? 'covers' : 'rows' });
    return null;
  },
});
export const coverBook = internalQuery({
  args: { runId: v.id('restoreRuns'), oldId: v.string() }, returns: v.any(),
  handler: async (ctx, { runId, oldId }) => {
    const map = await ctx.db.query('restoreRows').withIndex('by_run_table_old', q => q.eq('runId', runId).eq('table', 'books').eq('oldId', oldId)).unique();
    return map ? ctx.db.get(map.newId as Id<'books'>) : null;
  },
});
export const finishCover = internalMutation({
  args: { runId: v.id('restoreRuns'), cursor: v.number(), bookId: v.optional(v.id('books')), oldId: v.string(), storageId: v.optional(v.id('_storage')), error: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || run.phase !== 'covers' || run.coverCursor !== args.cursor) {
      if (args.storageId) await ctx.storage.delete(args.storageId);
      return null;
    }
    if (args.storageId && args.bookId) await ctx.db.patch(args.bookId, { coverStorageId: args.storageId });
    if (args.error) await ctx.db.insert('restoreFailures', { runId: args.runId, bookId: args.oldId, message: args.error });
    const next = args.cursor + (run.coverTotal ? 1 : 0);
    await ctx.db.patch(args.runId, { coverCursor: next, failures: run.failures + (args.error ? 1 : 0), phase: next === run.coverTotal ? 'done' : 'covers' });
    return null;
  },
});
/** One bounded batch per call. A lost response can safely be retried, including from another tab. */
export const step = ownerAction({
  args: { runId: v.id('restoreRuns') }, returns: v.boolean(),
  handler: async (ctx, { runId }): Promise<boolean> => {
    const run: Doc<'restoreRuns'> | null = await ctx.runQuery(internal.restore.getRun, { runId });
    if (!run) throw new Error('Restore journal is missing.');
    if (run.phase === 'done') return true;
    const file = await ctx.storage.get(run.fileId);
    if (!file) throw new Error('Restore file is missing.');
    const plan = planRestore(JSON.parse(await file.text()));
    if (run.phase === 'rows') {
      const rows = restoreBatch(plan.rows, run.cursor);
      await ctx.runMutation(internal.restore.insertBatch, { runId, cursor: run.cursor, rows });
    } else {
      const asset = plan.assets[run.coverCursor];
      if (!asset) { await ctx.runMutation(internal.restore.finishCover, { runId, cursor: run.coverCursor, oldId: '' }); return true; }
      const book: Doc<'books'> | null = await ctx.runQuery(internal.restore.coverBook, { runId, oldId: asset.bookId });
      let storageId: Id<'_storage'> | undefined;
      // books.storeCover deliberately swallows errors and guards source URL changes. Restore needs
      // an explicit failure report and must keep the original source URL, so fetch and attach here.
      for (const url of [...new Set([asset.url, book?.coverSourceUrl, asset.sourceUrl].filter((u): u is string => !!u))]) {
        try {
          if (!/^https:\/\//i.test(url)) continue;
          const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
          if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) continue;
          const blob = await response.blob();
          if (!blob.size || blob.size > 20_000_000) continue;
          storageId = await ctx.storage.store(blob); break;
        } catch { /* Try the original cover source next. */ }
      }
      await ctx.runMutation(internal.restore.finishCover, { runId, cursor: run.coverCursor, oldId: asset.bookId, ...(book ? { bookId: book._id } : {}), ...(storageId ? { storageId } : { error: `${book?.title ?? asset.bookId}: cover could not be fetched from the manifest or source URL.` }) });
    }
    return false;
  },
});
