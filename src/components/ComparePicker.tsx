import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { ArrowLeftRight } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { KIND_LABEL, kindOf, type Kind } from "../../shared/kind";
import { ranked } from "../../shared/next";
import { useProfile } from "@/lib/data";
import { useQuery } from "@/lib/live";
import { useKindScope } from "@/lib/kind";
import { isPending } from "@/lib/optimistic";
import { useRevealOnOpen } from "@/lib/viewport";
import { Book } from "./Book";
import { BandPill } from "./Fit";

const NO_BOOKS: never[] = [];

/** The books that can be compared: scored, with a grade, best first. The same order as the Next view. */
function Picker({ exclude, onPick, align, kind }: { exclude: string[]; onPick: (id: Id<"books">) => void; align: "left" | "right"; kind?: Kind }) {
  const books = useQuery(api.books.list) ?? NO_BOOKS;
  const profile = useProfile();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  // Only books of one kind can be compared: the kind of the book already chosen, else the shelf in view.
  const shelf = useKindScope(books);
  const pool = kind ? books.filter((b) => kindOf(b) === kind) : shelf.books;
  const rows = ranked(pool, profile).rows.filter(
    ({ book }) => !exclude.includes(book._id) && !isPending(book._id) && (!needle || `${book.title} ${book.authors.join(" ")}`.toLowerCase().includes(needle)),
  );
  const pop = useRef<HTMLDivElement>(null);
  useRevealOnOpen(pop, true); // it only exists while open
  return (
    <div
      ref={pop}
      role="dialog"
      aria-label="Choose a book to compare"
      className={clsx("pop-in absolute top-full z-10 mt-2 w-[min(320px,calc(100vw-40px))] scroll-mt-6 scroll-mb-[calc(var(--dock-h)+24px)] rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-line", align === "right" ? "right-0" : "left-0")}
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        // On a phone the keyboard would cover the list it is meant to filter.
        autoFocus={!window.matchMedia("(pointer: coarse)").matches}
        placeholder="Find a scored book…"
        aria-label="Find a scored book"
        className="w-full rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13.5px] outline-none placeholder:text-muted pointer-coarse:py-2.5 pointer-coarse:text-[16px]"
      />
      {/* min(…, 40dvh): on a landscape phone the whole sheet is ~360px tall, and a 300px list ran past its edge. */}
      <ul className="mt-1.5 max-h-[min(300px,40dvh)] overflow-y-auto overscroll-contain">
        {rows.map(({ book, fit }) => (
          <li key={book._id}>
            <button
              onClick={() => onPick(book._id)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-surface-2 focus-visible:-outline-offset-2 active:bg-surface-2 pointer-coarse:py-2"
            >
              <span className="w-7 shrink-0">
                <Book title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium pointer-coarse:text-[14.5px]">{book.title}</span>
                <span className="block truncate text-[12px] text-muted">{book.authors.slice(0, 2).join(", ")}</span>
              </span>
              <BandPill band={fit.band} grade={fit.grade} />
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="px-2.5 py-3 text-[13px] text-muted">{needle ? "No scored book matches." : shelf.both ? `No other scored ${KIND_LABEL[kind ?? shelf.kind].toLowerCase()} yet.` : "No other scored books yet."}</p>}
    </div>
  );
}

/** A pill that opens the picker under it. */
export function PickBook({
  label,
  exclude,
  onPick,
  align = "left",
  primary,
  kind,
  className,
}: {
  label: React.ReactNode;
  /** Offer only this kind of book: the kind of the one it will be compared with. */
  kind?: Kind;
  /** Books left out of the list: the ones already in the comparison. */
  exclude: string[];
  onPick: (id: Id<"books">) => void;
  align?: "left" | "right";
  primary?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  return (
    <div
      ref={ref}
      className={clsx("relative", className)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation(); // close the picker, not the sheet it sits in
        setOpen(false);
      }}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={clsx(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] whitespace-nowrap pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[14px]",
          primary ? "bg-ink font-medium text-bg hover:opacity-90 active:opacity-90" : "text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong active:ring-line-strong",
        )}
      >
        <ArrowLeftRight size={14} aria-hidden /> {label}
      </button>
      {open && (
        <Picker
          exclude={exclude}
          align={align}
          kind={kind}
          onPick={(id) => {
            setOpen(false);
            onPick(id);
          }}
        />
      )}
    </div>
  );
}

/** The book sheet's entry point: choose a second book and open the comparison. */
export function CompareWith({ bookId, medium, className }: { bookId: Id<"books">; medium?: string; className?: string }) {
  const navigate = useNavigate();
  return <PickBook label="Compare with…" exclude={[bookId]} kind={kindOf({ medium })} align="right" className={className} onPick={(b) => void navigate({ to: "/compare", search: { a: bookId, b } })} />;
}
