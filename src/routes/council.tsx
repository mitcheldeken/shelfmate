import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/live";
import { Check, Copy, Play } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { Book } from "@/components/Book";
import { BandPill } from "@/components/Fit";
import { isPending } from "@/lib/optimistic";
import { SAMPLE } from "@/lib/sample";
import { RERUN_COOLDOWN_MS } from "../../shared/council";

export const Route = createFileRoute("/council")({ component: Council });

const SITE = (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ?? (import.meta.env.VITE_CONVEX_URL as string).replace(".convex.cloud", ".convex.site");

function Council() {
  const books = useQuery(api.books.list) ?? [];
  const queue = useQuery(api.council.queue);
  const waiting = books.filter((b) => b.councilStatus !== "scored");
  const cmd = `claude mcp add --transport http shelf \\
  ${SITE}/mcp \\
  --header "Authorization: Bearer $SHELF_MCP_TOKEN"`;
  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-4 pb-[var(--page-end)] md:px-8">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Council</h1>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-relaxed text-ink-2">
        Books are scored outside this app by a council of AI judges running on your own subscriptions. T3 Code reads each book's evidence pack over MCP, asks
        several models to rate it on the same rubric without knowing who it's for, and writes their answers back. The shelf takes the median, keeps the evidence and
        shows where judges disagreed.
      </p>

      {queue && (
        <p className="mt-6 text-[14.5px] text-ink-2 tabular">
          <span className="font-semibold text-ink">{queue.awaiting} waiting</span> · {queue.partial} partly judged · {queue.scored} scored
        </p>
      )}

      <section className="mt-8 rounded-[20px] bg-surface p-5 shadow-card sm:mt-10 sm:p-6">
        <h2 className="text-[17px] font-semibold">Run the council</h2>
        {SAMPLE ? (
          <p className="mt-3 max-w-[64ch] text-[14.5px] leading-relaxed text-ink-2">
            Nothing runs in this sample: its scores are invented, and no model produced them. In the full app this starts the judges for the books below, or you can send each book's packet to any
            two models yourself. A book counts as scored once two judges have each scored at least half of the rubric.
          </p>
        ) : (
          <>
            <RunPanel />
            <details className="group mt-6 border-t border-line pt-5">
              <summary className="cursor-pointer py-1 text-[14.5px] font-medium text-ink-2 hover:text-ink pointer-coarse:py-2">Run it by hand</summary>
              <ol className="mt-4 max-w-[70ch] list-decimal space-y-4 pl-5 text-[14.5px] leading-relaxed text-ink-2 marker:text-muted">
                <li>
                  Connect the shelf's MCP server once. The token is <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">MCP_TOKEN</code> in the project's{" "}
                  <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">.env.local</code>:
                  <CopyBlock text={cmd} />
                </li>
                <li>
                  In T3 Code, open the <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">shelfmate</code> project and say <span className="font-semibold text-ink">“score my shelf”</span>. The
                  project's <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">score-books</code> skill fetches each packet, runs a Claude judge and a GPT judge, and submits both.
                </li>
                <li>A book counts as scored once two judges have each scored at least half of the rubric. Re-running a judge replaces its earlier answer.</li>
              </ol>
            </details>
          </>
        )}
      </section>

      {waiting.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-[17px] font-semibold">Waiting for judges</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] bg-surface shadow-card">
            {/* The list clips to its rounded corners; the end rows share those corners so a focus ring (drawn inside
                the row) follows the curve instead of being cut at it. */}
            {waiting.map((b) => (
              <li key={b._id} className="group/row">
                <Link to="." search={{ book: b._id }} disabled={isPending(b._id)} className="flex items-center gap-3 px-4 py-3 group-first/row:rounded-t-[20px] group-last/row:rounded-b-[20px] hover:bg-surface-2 focus-visible:-outline-offset-2 active:bg-surface-2 sm:gap-4 sm:px-5">
                  <div className="w-[36px] shrink-0">
                    <Book title={b.title} authors={b.authors} coverUrl={b.coverUrl} color={b.coverColor} aspect={b.coverAspect} pages={b.pages} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[14.5px] leading-snug font-medium sm:truncate">{b.title}</p>
                    <p className="truncate text-[12.5px] text-muted">
                      {b.authors.join(", ")}
                      <span className="sm:hidden"> · {evidenceLabel(b.evidenceStatus)}</span>
                    </p>
                  </div>
                  <span className="hidden text-[12.5px] text-muted sm:inline">{evidenceLabel(b.evidenceStatus)}</span>
                  <BandPill band={b.councilStatus === "partial" ? "Scoring" : "Awaiting council"} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function RunPanel() {
  const t = useQuery(api.council.trigger);
  const requestRun = useMutation(api.council.requestRun);
  const setAutoRun = useMutation(api.council.setAutoRun);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  if (!t) return null;
  if (!t.configured)
    return (
      <p className="mt-3 max-w-[70ch] text-[14.5px] leading-relaxed text-ink-2">
        To start the council from here, create a webhook task in T3 Code that says “score my shelf”, then give its URL to this deployment:
        <CopyBlock text={`npx convex env set T3_COUNCIL_WEBHOOK_URL '<webhook url>'`} />
      </p>
    );
  const sending = t.lastAt !== undefined && t.lastOk === undefined;
  const justStarted = !!t.lastOk && t.lastAt !== undefined && now - t.lastAt < RERUN_COOLDOWN_MS;
  const run = async () => {
    setError(null);
    try {
      await requestRun();
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Couldn't start the council.");
    }
  };
  return (
    <div className="mt-3">
      <p className="max-w-[64ch] text-[14.5px] leading-relaxed text-ink-2">
        Sends a webhook to T3 Code on your computer, which runs the <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">score-books</code> skill in a new
        session. If T3 Code is offline, the run starts when it comes back.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          onClick={() => void run()}
          disabled={sending || justStarted}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-medium text-bg active:opacity-90 disabled:opacity-60 pointer-coarse:h-11"
        >
          <Play size={14} /> {sending ? "Sending…" : "Run the council"}
        </button>
        <label className="inline-flex items-center gap-2 text-[14px] text-ink-2 pointer-coarse:min-h-11">
          <input type="checkbox" checked={t.autoRun} onChange={(e) => void setAutoRun({ autoRun: e.target.checked })} />
          Run automatically when a book is added
        </label>
      </div>
      {error ? (
        <p className="mt-3 text-[13.5px] text-con">{error}</p>
      ) : t.lastAt !== undefined && !sending ? (
        <p className={t.lastOk ? "mt-3 text-[13.5px] text-muted" : "mt-3 text-[13.5px] text-con"}>
          {t.lastOk ? `Started in T3 Code ${ago(now - t.lastAt)}${t.lastSource === "auto" ? " (automatic)" : ""}.` : (t.lastError ?? "The last request failed.")}
        </p>
      ) : null}
    </div>
  );
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function ago(ms: number) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

const evidenceLabel = (s: string) => (s === "fetching" ? "gathering evidence" : s === "failed" ? "no evidence found" : "evidence ready");

function CopyBlock({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2 rounded-[12px] bg-sunken py-2 pr-2 pl-3">
      {/* Wraps rather than scrolls: on a phone a scrolled command hides its end behind a scrollbar track, and the copy button takes it whole either way. */}
      <code className="min-w-0 flex-1 text-[12.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-ink">{text}</code>
      <button
        onClick={() => void navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}
        className="grid size-8 shrink-0 place-items-center rounded-[8px] text-muted hover:bg-surface hover:text-ink active:bg-surface pointer-coarse:size-10"
        aria-label="Copy command"
      >
        {done ? <Check size={15} /> : <Copy size={15} />}
      </button>
    </div>
  );
}
