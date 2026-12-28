import { useState } from "react";
import clsx from "clsx";
import { Link } from "@tanstack/react-router";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { profileLabel, type FitResult, type Profile } from "../../shared/fit";
import { DISPUTE_LABEL, VERDICT_LABEL, type Dispute, type DisputeKind, type Verdict } from "../../shared/feedback";
import { useMutation, useQuery } from "@/lib/live";
import { isPending } from "@/lib/optimistic";

const VERDICTS: Verdict[] = ["too_high", "right", "too_low"];
const KINDS: DisputeKind[] = ["less", "more", "wrong"];
const SHORT: Record<DisputeKind, string> = { less: "Matters less", more: "Matters more", wrong: "Misread" };

/**
 * "Does this grade feel right?" under a book's fit. It records the owner's reaction and any disputed
 * reason; it never changes a weight. Repeated signals become suggestions on the Profile page.
 */
export function FitFeedback({ bookId, fit, profile }: { bookId: Id<"books">; fit: FitResult; profile: Profile }) {
  const all = useQuery(api.feedback.all);
  const save = useMutation(api.feedback.set);
  const mine = all?.feedback.find((r) => r.bookId === bookId);
  const verdict = mine?.verdict as Verdict | undefined;
  const disputes = (mine?.disputes ?? []) as Dispute[];
  const [open, setOpen] = useState(false);
  if (isPending(bookId) || all === undefined) return null;

  const reasons = [...fit.pros, ...fit.cons];
  const write = (next: { verdict?: Verdict; disputes: Dispute[] }) =>
    void save({
      bookId,
      verdict: next.verdict,
      disputes: next.disputes,
      note: mine?.note,
      grade: fit.grade,
      drivers: reasons.map((c) => ({ feature: c.feature, value: Math.round(c.value * 1000) / 1000 })),
      profileLabel: profileLabel(profile),
    });
  const toggleDispute = (feature: string, kind: DisputeKind) => {
    const has = disputes.some((d) => d.feature === feature && d.kind === kind);
    const rest = disputes.filter((d) => d.feature !== feature);
    write({ verdict, disputes: has ? rest : [...rest, { feature, kind }] });
  };
  const showReasons = open || disputes.length > 0;

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-[13.5px] text-ink-2 md:text-[13px]">Does this grade feel right?</p>
        <div className="flex gap-1" role="group" aria-label="How the grade feels">
          {VERDICTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={verdict === v}
              onClick={() => write({ verdict: verdict === v ? undefined : v, disputes })}
              className={clsx(
                "rounded-full px-2.5 py-1 text-[12.5px] transition-colors pointer-coarse:px-3 pointer-coarse:py-1.5 pointer-coarse:text-[13.5px]",
                verdict === v ? "bg-ink text-bg" : "bg-surface-2 text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong",
              )}
            >
              {VERDICT_LABEL[v]}
            </button>
          ))}
        </div>
      </div>
      {reasons.length > 0 && !showReasons && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2 -ml-1 rounded-full px-1 py-1 text-[12.5px] text-muted underline-offset-3 hover:text-ink hover:underline pointer-coarse:py-2 pointer-coarse:text-[13.5px]"
        >
          Dispute a reason
        </button>
      )}
      {showReasons && reasons.length > 0 && (
        <ul className="mt-3 space-y-2.5 md:space-y-2">
          {reasons.map((c) => (
            <li key={c.feature} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span className="text-[13.5px] md:text-[13px]">
                <span className={c.value > 0 ? "text-pro" : "text-con"}>{c.value > 0 ? "For" : "Against"}</span> · {c.label}
              </span>
              <span className="flex gap-1">
                {KINDS.map((k) => {
                  const on = disputes.some((d) => d.feature === c.feature && d.kind === k);
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={on}
                      title={DISPUTE_LABEL[k]}
                      onClick={() => toggleDispute(c.feature, k)}
                      className={clsx(
                        "rounded-full px-2 py-0.5 text-[11.5px] transition-colors pointer-coarse:px-2.5 pointer-coarse:py-1.5 pointer-coarse:text-[12.5px]",
                        on ? "bg-ink text-bg" : "text-muted ring-1 ring-line hover:text-ink hover:ring-line-strong",
                      )}
                    >
                      {SHORT[k]}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {(verdict || disputes.length > 0) && (
        <p className="mt-3 text-[12px] leading-snug text-muted">
          Noted. Feedback never changes your weights by itself; when several books point the same way, a suggestion appears in{" "}
          <Link to="/settings" className="underline underline-offset-3 hover:text-ink">
            Profile
          </Link>
          {disputes.some((d) => d.kind === "wrong") ? ". A misread score is a question for the judges, so it never moves a weight." : "."}
        </p>
      )}
    </div>
  );
}
