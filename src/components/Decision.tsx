import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { confidenceNote, describeGap, signed, type Assessment, type Reason } from "../../shared/next";
import { sourceNames } from "./Fit";

/** The book sheet's For / Against row: a narrow label column, then the reason. */
const ROW = "grid grid-cols-[60px_1fr] gap-2 text-[14.5px] leading-snug md:grid-cols-[64px_1fr] md:text-[13.5px]";
const NOTE = "mt-1 block text-[12.5px] text-muted md:mt-0.5 md:text-[12px]";

function ReasonText({ r }: { r: Reason }) {
  return (
    <>
      <span className="font-medium">
        {r.label} {r.score}
      </span>
      {r.evidence && <span className="text-ink-2">: {r.evidence.replace(/\.$/, "")}</span>}
      <span className={clsx(NOTE, "tabular")}>
        {Math.round(r.points) === 0 ? "under a point" : signed(r.points)} on the grade · {r.weight > 0 ? "matters to" : "less for"} {sourceNames(r.sources)}
        {r.basis === "memory" && " · from the judges' memory"}
      </span>
    </>
  );
}

/**
 * What a grade rests on, in three rows: the strongest reason for the book, the main reservation, and the
 * evidence gaps with what they mean for the grade. Every figure comes from shared/next.ts.
 */
export function DecisionRows({ a, strongest = true, className }: { a: Assessment; strongest?: boolean; className?: string }) {
  const gaps = a.gaps.length > 0;
  return (
    <dl className={clsx("space-y-2.5", className)}>
      {strongest && (
        <div className={ROW}>
          <dt className="font-semibold text-pro">For</dt>
          <dd>{a.strongest ? <ReasonText r={a.strongest} /> : <span className="text-muted">Nothing you weigh stands out.</span>}</dd>
        </div>
      )}
      <div className={ROW}>
        <dt className="font-semibold text-con">Against</dt>
        <dd>
          {a.reservation ? <ReasonText r={a.reservation} /> : !a.harmFlag && <span className="text-muted">Nothing you weigh counts against it.</span>}
          {a.harmFlag && (
            <span className={clsx("block rounded-xl bg-con-bg px-3 py-2 text-[13px] text-con", a.reservation && "mt-2")}>Graphic harm is above your tolerance setting.</span>
          )}
        </dd>
      </div>
      <div className={ROW}>
        <dt className={clsx("font-semibold", gaps ? "text-warn" : "text-muted")}>Gaps</dt>
        <dd>
          {gaps && (
            <ul className="space-y-1">
              {a.gaps.map((g) => (
                <li key={g.kind}>{describeGap(g)}</li>
              ))}
            </ul>
          )}
          <span className={gaps ? NOTE : "text-muted"}>{confidenceNote(a)}</span>
        </dd>
      </div>
    </dl>
  );
}

/** A page with nothing to show yet: what is missing and the one place to fix it. */
export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: { to: "/settings" | "/council" | "/"; label: string } }) {
  return (
    <main className="mx-auto grid max-w-[560px] place-items-center px-6 pt-[10vh] pb-[var(--page-end)] text-center sm:pt-[14vh]">
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{title}</h1>
      <p className="mt-2 max-w-[44ch] text-[15px] text-ink-2">{children}</p>
      {action && (
        <Link to={action.to} className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[15px] font-medium text-bg active:opacity-90 sm:h-10 sm:text-[14px]">
          {action.label}
        </Link>
      )}
    </main>
  );
}
