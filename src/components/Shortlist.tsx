import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { ArrowLeftRight, Check, X } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Profile } from "../../shared/fit";
import { shortlist, type Shortlisted } from "../../shared/next";
import { KIND_LABEL } from "../../shared/kind";
import { hasProfile, type ShelfBook } from "@/lib/data";
import { useKindScope } from "@/lib/kind";
import { isPending } from "@/lib/optimistic";
import { Book } from "./Book";
import { Byline } from "./Byline";
import { DecisionRows, EmptyState } from "./Decision";
import { BandPill } from "./Fit";
import { KindSwitch } from "./KindSwitch";

export type NextSearch = { list?: string; a?: string };
type Lists = FunctionReturnType<typeof api.lists.all>;
type Params = Record<string, unknown>;

/** Books shown at first, and added by each "show more". */
const PAGE = 10;

/** The Next view: the scored books that fit best, each with what its grade rests on. */
export function Shortlist({ books: all, lists, profile, search }: { books: ShelfBook[]; lists: Lists; profile: Profile; search: NextSearch }) {
  const [shown, setShown] = useState(PAGE);
  // One kind at a time: a novel's grade and an essay's come from different rubrics and do not rank together.
  const shelf = useKindScope(all);
  const books = shelf.books;
  const list = lists.find((l) => l._id === search.list);
  const { entries, total, ungraded, waiting } = useMemo(() => shortlist(books, profile, { listId: list?._id, limit: shown }), [books, profile, list?._id, shown]);
  // The first book of a comparison, picked here; the second pick opens the comparison.
  const picked = search.a ? books.find((b) => b._id === search.a && b.enrichment) : undefined;

  if (!hasProfile(profile))
    return (
      <EmptyState title="No profile yet" action={{ to: "/settings", label: "Set your profile" }}>
        Next ranks your books by how they fit you. Set your type in Profile and the scored books line up here.
      </EmptyState>
    );
  if (books.length === 0)
    return (
      <EmptyState title="Nothing to rank yet" action={{ to: "/", label: "Go to your shelf" }}>
        Add a book and let the council score it. The ones that fit you best show up here.
      </EmptyState>
    );
  if (!list && total === 0 && ungraded === 0)
    return (
      <EmptyState title="Nothing scored yet" action={{ to: "/council", label: "Go to the council" }}>
        {waiting === 1 ? "One book is" : `${waiting} books are`} waiting for the council. A book is ranked here as soon as it is scored.
      </EmptyState>
    );

  return (
    <main className="mx-auto max-w-[880px] px-4 pt-4 pb-[var(--page-end)] md:px-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Next</h1>
        {shelf.both && <KindSwitch size="inline" kind={shelf.kind} counts={shelf.counts} onSwitch={() => setShown(PAGE)} />}
      </div>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-relaxed text-ink-2">
        Your scored {shelf.both ? KIND_LABEL[shelf.kind].toLowerCase() : "books"}, best fit first. Each grade comes with its strongest reason, its main reservation and its evidence gaps. A gap makes a grade less certain, so
        weigh it along with the number.
      </p>

      {lists.length > 0 && (
        // Room for the selected pill's ring and shadow inside the scrolling rail, which clips vertically too;
        // the ::after spacer keeps the last chip out of the fade at the end of the scroll.
        <div className="rail-fade -mx-4 mt-3.5 -mb-4 flex gap-1 overflow-x-auto pt-1.5 pb-4 pl-4 [scrollbar-width:none] after:w-6 after:shrink-0 after:content-[''] roomy:after:hidden compact:md:-mx-8 compact:md:pl-8 roomy:mx-0 roomy:mt-5 roomy:mb-0 roomy:flex-wrap roomy:overflow-visible roomy:py-0 roomy:pl-0 roomy:[mask-image:none]">
          <Chip list={undefined} on={!list}>
            Whole shelf
          </Chip>
          {lists.map((l) => (
            <Chip key={l._id} list={l._id} on={list?._id === l._id}>
              <span className="size-3 rounded-[3px]" style={{ background: l.color }} aria-hidden /> {l.name}
            </Chip>
          ))}
        </div>
      )}

      {picked && (
        <div className="sticky top-[max(8px,env(safe-area-inset-top))] z-10 mt-5 roomy:top-[76px]" role="status">
          <div className="flex items-center gap-3 rounded-2xl bg-surface py-2 pr-2 pl-4 shadow-pop ring-1 ring-line">
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink-2 text-pretty">
              Comparing <span className="font-medium text-ink">{picked.title}</span>. Pick a second book.
            </p>
            <Link
              to="."
              search={(p: Params) => ({ ...p, a: undefined })}
              resetScroll={false}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-ink-2 hover:bg-surface-2 active:bg-surface-2 pointer-coarse:h-10 pointer-coarse:text-[14px]"
            >
              <X size={14} aria-hidden /> Cancel
            </Link>
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <p className="py-16 text-center text-[15px] text-muted">No scored books in this list yet.</p>
      ) : (
        <ol className="mt-5 space-y-3 sm:space-y-4">
          {entries.map((e, i) => (
            <Row key={e.book._id} entry={e} picked={picked} eager={i < 4} />
          ))}
        </ol>
      )}

      {total > entries.length && (
        <div className="mt-5 flex justify-center">
          <button
            onClick={() => setShown((n) => n + PAGE)}
            className="inline-flex h-10 items-center rounded-full bg-surface px-4 text-[14px] text-ink shadow-card ring-1 ring-line hover:ring-line-strong active:ring-line-strong pointer-coarse:h-11"
          >
            Show {Math.min(PAGE, total - entries.length)} more <span className="ml-1.5 text-muted tabular">of {total}</span>
          </button>
        </div>
      )}

      {(ungraded > 0 || waiting > 0) && (
        <p className="mt-6 text-[13px] text-muted">
          {ungraded > 0 && `Left out: ${ungraded} scored ${ungraded === 1 ? "book" : "books"} with too little known for a grade. `}
          {waiting > 0 && (
            <>
              {waiting} {waiting === 1 ? "book is" : "books are"} still{" "}
              <Link to="/council" className="underline underline-offset-3 hover:text-ink">
                waiting for the council
              </Link>
              .
            </>
          )}
        </p>
      )}
    </main>
  );
}

function Chip({ list, on, children }: { list: string | undefined; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      to="."
      search={(p: Params) => ({ ...p, list })}
      aria-current={on ? "true" : undefined}
      className={clsx(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] whitespace-nowrap pointer-coarse:h-[34px] pointer-coarse:px-3.5",
        on ? "bg-surface text-ink shadow-card ring-1 ring-line-strong" : "text-ink-2 hover:bg-surface active:bg-surface",
      )}
    >
      {children}
    </Link>
  );
}

const PILL = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] whitespace-nowrap pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[14px]";

function Row({ entry, picked, eager }: { entry: Shortlisted<ShelfBook>; picked: ShelfBook | undefined; eager: boolean }) {
  const { book, fit, grade, rank } = entry;
  const isPicked = picked?._id === book._id;
  const open = { to: "." as const, search: (p: Params) => ({ ...p, book: book._id }), disabled: isPending(book._id) };
  return (
    <li
      className={clsx("card-hover rounded-[18px] bg-surface p-3 shadow-card outline-offset-[3px] sm:p-4", isPicked && "outline-2 outline-ink")}
      style={{ ["--c" as string]: book.coverColor ?? "#8a8070" }}
    >
      <div className="grid grid-cols-[76px_1fr] gap-x-3.5 gap-y-3.5 sm:grid-cols-[112px_1fr] sm:gap-x-5">
        <Link {...open} tabIndex={-1} aria-hidden className="stage block self-start rounded-[12px] p-2.5 sm:row-span-2 sm:p-4">
          <Book bookId={book._id} title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} eager={eager} />
        </Link>
        <div className="min-w-0">
          <h2 className="flex gap-2 text-[15px] leading-snug font-semibold">
            <span className="text-muted tabular" aria-label={`Number ${rank}`}>
              {rank}
            </span>
            <Link {...open} className="text-pretty hover:underline hover:underline-offset-3">
              {book.title}
            </Link>
          </h2>
          <Byline parts={[book.authors.slice(0, 2).join(", "), book.year]} className="mt-0.5 text-[12.5px] text-muted" />
          <p className="mt-2 flex items-center gap-2 text-[12.5px] text-ink-2">
            <BandPill band={fit.band} grade={grade} />
            {fit.band}
          </p>
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
          <DecisionRows a={entry} />
          <div className="mt-3.5 flex">
            {isPicked ? (
              <Link to="." search={(p: Params) => ({ ...p, a: undefined })} resetScroll={false} aria-pressed className={clsx(PILL, "bg-surface-2 text-ink ring-1 ring-line-strong")}>
                <Check size={14} aria-hidden /> Picked
              </Link>
            ) : picked ? (
              <Link to="/compare" search={{ a: picked._id, b: book._id }} className={clsx(PILL, "bg-ink font-medium text-bg hover:opacity-90 active:opacity-90")}>
                <ArrowLeftRight size={14} aria-hidden /> Compare with this
              </Link>
            ) : (
              <Link to="." search={(p: Params) => ({ ...p, a: book._id })} resetScroll={false} className={clsx(PILL, "text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong active:ring-line-strong")}>
                <ArrowLeftRight size={14} aria-hidden /> Compare
              </Link>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
