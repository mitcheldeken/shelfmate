import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import type { Id } from "../../convex/_generated/dataModel";
import type { Profile } from "../../shared/fit";
import { assess, diffFeatures, diffTags, signed, verdict, type Assessment, type FeatureDiff, type Side } from "../../shared/next";
import { TAG_BY_ID } from "../../shared/tropes";
import { hasProfile, type ShelfBook } from "@/lib/data";
import { isPending } from "@/lib/optimistic";
import { Book } from "./Book";
import { Byline } from "./Byline";
import { bookStatus } from "./BookCard";
import { KIND_LABEL, kindOf, sameKind, type Kind } from "../../shared/kind";
import { PickBook } from "./ComparePicker";
import { DecisionRows, EmptyState } from "./Decision";
import { BandPill, FitRuler, ScoreBar, sourceNames } from "./Fit";

export type CompareSearch = { a?: string; b?: string };
type Params = Record<string, unknown>;

/** Differences shown before "all features": the ones that carry the verdict. */
const TOP = 6;

const CARD = "rounded-[20px] bg-surface shadow-card";
const H2 = "mb-3 text-[17px] font-semibold";

/** Two books side by side for this profile: grades, the features that set them apart, tags, reservations and gaps. */
export function Compare({ books, profile, search }: { books: ShelfBook[]; profile: Profile; search: CompareSearch }) {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const A = books.find((x) => x._id === search.a);
  const B = search.b === search.a ? undefined : books.find((x) => x._id === search.b);
  const set = (side: "a" | "b") => (id: Id<"books">) => void navigate({ to: "/compare", search: (p: Params) => ({ ...p, [side]: id }), replace: true, resetScroll: false });

  // A novel and an essay are graded on different rubrics: their grades do not sit side by side.
  const mixed = !!A && !!B && !sameKind(A, B);
  const c = useMemo(() => {
    if (!hasProfile(profile) || !A?.enrichment || !B?.enrichment || mixed) return null;
    const wa = { features: A.enrichment.features, medium: A.medium };
    const wb = { features: B.enrichment.features, medium: B.medium };
    const a = assess(wa, profile);
    const b = assess(wb, profile);
    const diffs = diffFeatures(wa, wb, profile);
    return { a, b, diffs, tags: diffTags(A.enrichment.tags, B.enrichment.tags), verdict: verdict({ title: A.title, grade: a.fit.grade }, { title: B.title, grade: b.fit.grade }, diffs) };
  }, [A, B, profile, mixed]);

  if (!hasProfile(profile))
    return (
      <EmptyState title="No profile yet" action={{ to: "/settings", label: "Set your profile" }}>
        A comparison shows where two books differ for you. Set your type in Profile first.
      </EmptyState>
    );

  const unscored = [A, B].find((x) => x && !x.enrichment);
  const lead = c
    ? c.verdict
    : mixed
      ? `${A!.title} is ${KIND_LABEL[kindOf(A!)].toLowerCase()} and ${B!.title} is ${KIND_LABEL[kindOf(B!)].toLowerCase()}. They are graded on different rubrics, so their grades cannot be compared. Change one of them.`
      : unscored
      ? `${unscored.title} has not been scored yet, so there is nothing to compare.`
      : A || B
        ? `Pick a second book to compare with ${(A ?? B)!.title}.`
        : "Pick two scored books to see where they differ for you.";
  const gapCount = (n: number) => (n === 0 ? "none" : String(n));
  const real = c ? c.diffs.filter((d) => Math.abs(Math.round(d.diff)) >= 1) : [];
  const rows = c ? (all ? c.diffs : real.slice(0, TOP)) : [];
  const exclude = [A?._id, B?._id].filter((x): x is Id<"books"> => !!x);

  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-4 pb-[var(--page-end)] md:px-8">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Compare</h1>
      <p className={clsx("mt-2 max-w-[64ch] leading-relaxed text-pretty", c ? "text-[17px] text-ink" : "text-[15px] text-ink-2")}>{lead}</p>
      {c && (c.a.gaps.length > 0 || c.b.gaps.length > 0) && (
        <p className="mt-1.5 max-w-[64ch] text-[13px] text-muted">
          Evidence gaps make a grade less certain: {A!.title} has {gapCount(c.a.gaps.length)}, {B!.title} has {gapCount(c.b.gaps.length)}.
        </p>
      )}

      <div className="mt-6 grid gap-3 md:grid-cols-2 md:gap-5">
        <Head book={A} a={c?.a} profile={profile} exclude={exclude} kind={B && kindOf(B)} onPick={set("a")} />
        <Head book={B} a={c?.b} profile={profile} exclude={exclude} kind={A && kindOf(A)} onPick={set("b")} />
      </div>

      {c && A && B && (
        <>
          <section className="mt-10">
            <h2 className={H2}>Where they differ</h2>
            <p className="-mt-1.5 mb-4 max-w-[64ch] text-[13.5px] text-ink-2">
              The features you weigh, largest difference first. Points are how far a feature moves a grade; a book that is ordinary on everything sits at 50.
            </p>
            {rows.length === 0 ? (
              <p className={clsx(CARD, "px-5 py-5 text-[14px] text-muted")}>Nothing you weigh sets these two apart by a whole point.</p>
            ) : (
              <ul className={clsx(CARD, "divide-y divide-line")}>
                {rows.map((d) => (
                  <DiffRow key={d.feature} d={d} a={A.title} b={B.title} />
                ))}
              </ul>
            )}
            {c.diffs.length > Math.min(real.length, TOP) && (
              <button
                onClick={() => setAll((x) => !x)}
                className="mt-3 inline-flex items-center gap-1 rounded-full px-1 py-1 text-[13px] text-muted hover:text-ink active:text-ink pointer-coarse:py-2 pointer-coarse:text-[14px]"
              >
                <ChevronDown size={14} className={clsx("transition-transform", all && "rotate-180")} />
                {all ? "Only the largest differences" : `All ${c.diffs.length} features you weigh`}
              </button>
            )}
          </section>

          {c.tags.common.length + c.tags.onlyA.length + c.tags.onlyB.length > 0 && (
            <section className="mt-10">
              <h2 className={H2}>Book-space tags</h2>
              <div className="grid gap-4 md:grid-cols-3 md:gap-5">
                <Tags title="In both" ids={c.tags.common} />
                <Tags title={`Only ${A.title}`} ids={c.tags.onlyA} />
                <Tags title={`Only ${B.title}`} ids={c.tags.onlyB} />
              </div>
            </section>
          )}

          <section className="mt-10">
            <h2 className={H2}>Reservations and gaps</h2>
            <div className="grid gap-3 md:grid-cols-2 md:gap-5">
              {[
                { book: A, a: c.a },
                { book: B, a: c.b },
              ].map(({ book, a }) => (
                <div key={book._id} className={clsx(CARD, "p-4 sm:p-5")}>
                  <h3 className="mb-3 text-[14.5px] leading-snug font-semibold text-pretty">{book.title}</h3>
                  <DecisionRows a={a} strongest={false} />
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function Head({
  book,
  a,
  profile,
  exclude,
  kind,
  onPick,
}: {
  book: ShelfBook | undefined;
  a: Assessment | undefined;
  profile: Profile;
  exclude: string[];
  /** The kind of the book on the other side: this side can only take the same. */
  kind: Kind | undefined;
  onPick: (id: Id<"books">) => void;
}) {
  if (!book)
    return (
      <div className="grid min-h-[132px] place-items-center rounded-[20px] border border-dashed border-line-strong p-4">
        <PickBook label="Choose a book" exclude={exclude} kind={kind} onPick={onPick} primary className="flex w-full justify-center" />
      </div>
    );
  // Without the other book there is no comparison yet, but this one's own fit still shows.
  const { band, fit } = a ? { band: a.fit.band, fit: a.fit } : bookStatus(book, profile);
  const open = { to: "." as const, search: (p: Params) => ({ ...p, book: book._id }), disabled: isPending(book._id) };
  return (
    <div className={clsx(CARD, "card-hover p-3 sm:p-4")} style={{ ["--c" as string]: book.coverColor ?? "#8a8070" }}>
      <div className="grid grid-cols-[76px_1fr] gap-3.5 sm:grid-cols-[104px_1fr] sm:gap-5">
        <Link {...open} tabIndex={-1} aria-hidden className="stage block self-start rounded-[12px] p-2.5 sm:p-3.5">
          <Book bookId={book._id} title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} eager />
        </Link>
        <div className="min-w-0">
          <h2 className="text-[17px] leading-snug font-semibold text-pretty">
            <Link {...open} className="hover:underline hover:underline-offset-3">
              {book.title}
            </Link>
          </h2>
          <Byline parts={[book.authors.slice(0, 2).join(", "), book.year]} className="mt-0.5 text-[12.5px] text-muted" />
          <div className="mt-3 flex items-center gap-2.5">
            {fit && fit.grade !== null && (
              <p className="tabular text-[26px] leading-none font-semibold tracking-[-0.02em]" aria-label={`Fit ${fit.grade} out of 100`}>
                {fit.grade}
              </p>
            )}
            <BandPill band={band} className="px-3 py-1 text-[13px]" />
          </div>
        </div>
      </div>
      {fit && fit.grade !== null && <FitRuler grade={fit.grade} className="mt-4" />}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="text-[12px] text-muted tabular">
          {fit && book.enrichment ? `${Math.round(fit.coverage * 100)}% of what matters to you is known · ${book.enrichment.judges.length} judge${book.enrichment.judges.length === 1 ? "" : "s"}` : ""}
        </p>
        {/* ml-auto: when the coverage line takes the whole row, Change still sits on the right, as it does on an unscored book. */}
        <PickBook label="Change" exclude={exclude} kind={kind} onPick={onPick} align="right" className="ml-auto" />
      </div>
    </div>
  );
}

function DiffRow({ d, a, b }: { d: FeatureDiff; a: string; b: string }) {
  const points = Math.round(d.diff);
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h3 className="text-[14.5px] font-semibold">{d.label}</h3>
        <span className="text-[12.5px] text-muted">
          {d.weight > 0 ? "matters to" : "less for"} {sourceNames(d.sources)}
        </span>
        <span className="ml-auto flex max-w-full min-w-0 items-baseline gap-1.5 text-[13px]">
          {points === 0 ? (
            <span className="text-muted">level</span>
          ) : (
            <>
              <span className="truncate text-ink-2">{points > 0 ? a : b}</span>
              <span className="font-semibold tabular">{signed(Math.abs(points))}</span>
            </>
          )}
        </span>
      </div>
      <div className="mt-2.5 grid gap-3 md:grid-cols-2 md:gap-5">
        <Cell title={a} s={d.a} />
        <Cell title={b} s={d.b} />
      </div>
    </li>
  );
}

/** One book's side of a feature: its score, what that does to its grade, and the judges' evidence line. */
function Cell({ title, s }: { title: string; s: Side }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[12px] text-muted">{title}</p>
      {!s.applies ? (
        <p className="mt-1 text-[13px] text-muted">Not part of this book's rubric.</p>
      ) : (
        <>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <ScoreBar score={s.score} spread={s.spread} />
            <span className="text-[13px] tabular">
              {s.score !== null && <span className="font-medium">{s.score} </span>}
              <span className="text-muted">{s.score === null ? "unknown" : `· ${signed(s.points)} on the grade`}</span>
            </span>
          </div>
          {(s.score === null || s.evidence || s.basis === "memory") && (
            <p className="mt-1.5 text-[13.5px] leading-snug text-ink-2 md:text-[13px]">
              {s.score === null ? "The judges found no evidence either way." : s.evidence}
              {s.score !== null && s.basis === "memory" && <span className="text-muted"> From the judges' memory.</span>}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Tags({ title, ids }: { title: string; ids: string[] }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 truncate text-[12px] text-muted">{title}</p>
      {ids.length === 0 ? (
        <p className="text-[13px] text-muted">None</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => (
            <Link
              key={id}
              to="/"
              search={{ tag: id }}
              title={TAG_BY_ID[id]?.hint}
              className="rounded-full bg-surface px-2.5 py-1 text-[12.5px] text-ink-2 ring-1 ring-line hover:ring-line-strong active:ring-line-strong pointer-coarse:px-3 pointer-coarse:py-1.5 pointer-coarse:text-[13px]"
            >
              {TAG_BY_ID[id]?.label ?? id}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
