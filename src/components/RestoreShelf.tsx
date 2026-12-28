import { useState } from 'react';
import { useAction } from 'convex/react';
import { useMutation, useQuery } from '@/lib/live';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { planRestore } from '../../shared/restore';

type Plan = ReturnType<typeof planRestore>;
const button = 'min-h-10 rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-bg hover:opacity-90 active:opacity-80 disabled:opacity-50';

export function RestoreShelf() {
  const state = useQuery(api.restore.status, {}) as { hasBooks: boolean; run: { _id: Id<'restoreRuns'>; phase: string; cursor: number; total: number; coverCursor: number; coverTotal: number; failures: number } | null } | undefined;
  const uploadUrl = useMutation(api.restore.uploadUrl);
  // live.ts has no useAction wrapper. Actions wait for real server progress, which the live query follows.
  const start = useAction(api.restore.start), step = useAction(api.restore.step);
  const [picked, setPicked] = useState<{ file: File; plan: Plan } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = state?.run;
  const unfinished = run && run.phase !== 'done';
  async function advance(runId: Id<'restoreRuns'>) {
    while (!await step({ runId })) { /* Each call commits one bounded batch. */ }
  }
  async function restore(resume = false) {
    setBusy(true); setError('');
    try {
      if (resume && run) await advance(run._id);
      else if (picked) {
        const url = await uploadUrl({});
        const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: picked.file });
        if (!response.ok) throw new Error('Upload failed. Pick the export again and retry.');
        const { storageId } = await response.json();
        const id = await start({ fileId: storageId });
        setPicked(null);
        await advance(id);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Restore stopped. Resume it here to continue.'); }
    finally { setBusy(false); }
  }
  return <section className="border-t border-line pt-6 lg:col-span-2" aria-labelledby="restore-title">
    <h2 id="restore-title" className="text-[17px] font-semibold">Restore shelf</h2>
    <p className="mt-1 max-w-[65ch] text-[13.5px] text-ink-2">Rebuild an empty shelf from an export. Your sign-in stays with this deployment. Keep this page open while restoring, and leave the shelf alone until it finishes.</p>
    {unfinished ? <div className="mt-4 space-y-3">
      <p className="text-[14px]">An unfinished restore is saved. Resume it to continue from the last completed batch.</p>
      <button type="button" className={button} disabled={busy} onClick={() => void restore(true)}>{busy ? 'Restoring…' : 'Resume restore'}</button>
    </div> : state?.hasBooks ? <p className="mt-4 text-[14px]">Restore needs an empty shelf. Books already exist, so restoring would mix two shelves. Use a fresh deployment to test your backup.</p> : <div className="mt-4 space-y-4">
      <label className="block text-[14px] font-medium">Choose a shelf export
        <input type="file" accept="application/json,.json" disabled={busy || !state} className="mt-2 block max-w-full text-[14px] file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-surface file:px-4 file:text-ink pointer-coarse:text-[16px]" onChange={async e => {
          const file = e.target.files?.[0]; setPicked(null); setError('');
          if (!file) return;
          try { setPicked({ file, plan: planRestore(JSON.parse(await file.text())) }); }
          catch (e) { setError(e instanceof Error ? e.message : 'Could not read this export.'); }
        }} />
      </label>
      {picked && <div className="space-y-3 text-[13.5px]">
        <p>Exported {new Date(picked.plan.exportedAt).toLocaleString()} · rubric {picked.plan.rubricVersion}</p>
        <dl className="grid max-w-lg grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">{Object.entries(picked.plan.counts).map(([table, count]) => <div key={table} className="flex justify-between gap-3"><dt>{table}</dt><dd className="text-muted tabular-nums">{count}</dd></div>)}</dl>
        <p>{picked.plan.assets.length} covers to fetch. A failed cover will be listed and the restore will continue.</p>
        {!!picked.plan.warnings.length && <details><summary className="cursor-pointer py-2">Warnings and stripped fields · {picked.plan.warnings.length}</summary><ul className="max-h-52 overflow-auto break-words text-muted">{picked.plan.warnings.map(w => <li key={w}>{w}</li>)}</ul></details>}
        <p>This replaces the fresh deployment's profile with the exported profile.</p>
        <button type="button" className={button} disabled={busy} onClick={() => void restore()}>{busy ? 'Restoring…' : 'Confirm restore'}</button>
      </div>}
    </div>}
    {run && <div className="mt-4 text-[13.5px]" aria-live="polite">
      <p>{run.phase === 'done' ? 'Restore complete.' : 'Restore progress.'} Rows {run.cursor} / {run.total} · covers {run.coverCursor} / {run.coverTotal}</p>
      {run.failures > 0 && <RestoreFailures key={run._id} runId={run._id} count={run.failures} />}
    </div>}
    {error && <p role="alert" className="mt-3 max-w-[65ch] break-words text-[14px]">{error}</p>}
  </section>;
}
function RestoreFailures({ runId, count }: { runId: Id<'restoreRuns'>; count: number }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const page = useQuery(api.restore.failures, { runId, paginationOpts: { cursor, numItems: 50 } });
  return <details className="mt-3"><summary className="cursor-pointer py-2">Covers that could not be restored · {count}</summary>
    <ul className="space-y-1 break-words">{page?.page.map((f: { _id: string; message: string }) => <li key={f._id}>{f.message}</li>)}</ul>
    {page && !page.isDone && <button type="button" className="mt-2 min-h-10 rounded-full bg-surface px-4" onClick={() => setCursor(page.continueCursor)}>Next failures</button>}
    {cursor && <button type="button" className="ml-2 min-h-10 rounded-full px-4" onClick={() => setCursor(null)}>Back to first failures</button>}
  </details>;
}
