import { Link } from "@tanstack/react-router";
import { TAG_BY_ID } from "../../shared/tropes";
import type { Profile } from "../../shared/fit";
import { fitFor, type ShelfBook } from "@/lib/data";
import { isPending } from "@/lib/optimistic";
import { Book } from "./Book";
import { Byline } from "./Byline";
import { BandPill } from "./Fit";

export function bookStatus(b: ShelfBook, profile: Profile | undefined) {
  if (!b.enrichment) return { band: "Awaiting council" as const, fit: null };
  const fit = fitFor(b, profile);
  if (!fit) return { band: "Scoring" as const, fit: null };
  return { band: fit.band, fit };
}

export function BookCard({ book, profile, selected, eager }: { book: ShelfBook; profile: Profile | undefined; selected?: boolean; eager?: boolean }) {
  const { band, fit } = bookStatus(book, profile);
  const tags = (book.enrichment?.tags ?? []).slice(0, 2).map((t) => TAG_BY_ID[t.id]?.label ?? t.id);
  return (
    <Link
      to="."
      search={(prev: Record<string, unknown>) => ({ ...prev, book: book._id })}
      disabled={isPending(book._id)} // just added: it opens once the server has given it an id
      className={
        "card-hover group mb-3 block rounded-[18px] bg-surface p-2 shadow-card outline-offset-[3px] transition-[box-shadow,scale] duration-200 ease-out active:scale-[0.985] sm:mb-4 sm:p-3 md:mb-5 " +
        (selected ? "outline-2 outline-ink" : "")
      }
      style={{ ["--c" as string]: book.coverColor ?? "#8a8070" }}
    >
      <div className="stage rounded-[11px] px-[17%] pt-[14%] pb-[12%] sm:rounded-[12px]">
        <Book bookId={book._id} title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} eager={eager} />
      </div>
      <div className="px-1.5 pt-2.5 pb-1.5 sm:pt-3 sm:pb-1">
        <h3 className="text-[14.5px] leading-snug font-semibold text-pretty sm:text-balance">{book.title}</h3>
        <Byline parts={[book.authors.slice(0, 2).join(", "), book.year]} className="mt-0.5 text-[12.5px] text-muted" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-2.5">
          <BandPill band={band} grade={fit?.grade} />
          {/* Two-up on a phone the card is ~160px: tags would stack into a column, so they live in the sheet there. */}
          {tags.map((t) => (
            <span key={t} className="hidden rounded-full border border-line px-2 py-0.5 text-[11.5px] text-ink-2 sm:inline">
              {t}
            </span>
          ))}
        </div>
      </div>
    </Link>
  );
}
