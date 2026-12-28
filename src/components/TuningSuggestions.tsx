import { Link } from "@tanstack/react-router";
import { api } from "../../convex/_generated/api";
import type { Profile } from "../../shared/fit";
import { proposals, summarize, type FeedbackRow, type TuningDecision } from "../../shared/feedback";
import { useMutation, useQuery } from "@/lib/live";

const nudge = (n: number) => (n > 0 ? `+${n}` : n === 0 ? "off" : String(n));

/**
 * Weight changes suggested by the owner's fit feedback. Each one says which books it rests on, and
 * nothing changes until the owner applies it. Dismissing hides it until new feedback points the same way.
 */
export function TuningSuggestions({ profile, onApplied }: { profile: Profile; onApplied?: (feature: string, to: number) => void }) {
  const all = useQuery(api.feedback.all);
  const apply = useMutation(api.feedback.apply);
  const dismiss = useMutation(api.feedback.dismiss);
  if (!all) return null;
  const rows = all.feedback as FeedbackRow[];
  const s = summarize(rows);
  const props = proposals(rows, profile, all.decisions as TuningDecision[]);
  if (!s.total && !s.wrongScores.length && !props.length) return null;
  return (
    <section className="mt-5 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
      <h3 className="text-[13.5px] font-semibold">From your feedback</h3>
      {s.total > 0 && (
        <p className="mt-1 text-[12.5px] text-muted tabular">
          {s.total} book{s.total === 1 ? "" : "s"}: {s.right} about right · {s.tooHigh} too high · {s.tooLow} too low
        </p>
      )}
      {props.length === 0 ? (
        <p className="mt-2 text-[12.5px] leading-snug text-ink-2">No changes to suggest yet. A suggestion needs at least two books pointing the same way.</p>
      ) : (
        <ul className="mt-3 space-y-3.5">
          {props.map((p) => (
            <li key={p.feature}>
              <p className="text-[13.5px]">
                <span className="font-medium">{p.label}</span> {p.direction === "less" ? "may matter less to you" : "may matter more to you"}
                <span className="text-muted tabular">
                  {" "}
                  · nudge {nudge(p.from)} → {nudge(p.to)}
                </span>
              </p>
              <ul className="mt-1 space-y-0.5 text-[12px] leading-snug text-muted">
                {p.reasons.map((r) => (
                  <li key={r.bookId + r.why}>
                    <Link to="." search={(prev: Record<string, unknown>) => ({ ...prev, book: r.bookId })} className="text-ink-2 underline-offset-3 hover:underline">
                      {r.title ?? "A book"}
                    </Link>
                    : {r.why}
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => (void apply({ feature: p.feature, from: p.from, to: p.to }), onApplied?.(p.feature, p.to))}
                  className="rounded-full bg-ink px-3 py-1 text-[12.5px] text-bg pointer-coarse:py-1.5 pointer-coarse:text-[13.5px]"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => void dismiss({ feature: p.feature, from: p.from })}
                  className="rounded-full px-3 py-1 text-[12.5px] text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong pointer-coarse:py-1.5 pointer-coarse:text-[13.5px]"
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
