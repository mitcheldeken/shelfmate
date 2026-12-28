// Fiction and non-fiction are two shelves. They are judged on different rubrics against different
// baselines, so a grade on one says nothing about a grade on the other: they are never ranked,
// counted or compared together. Everything that pools books takes one kind at a time.
import type { Medium } from "./rubric";

export type Kind = Extract<Medium, "fiction_book" | "nonfiction_book">;

export const KINDS: readonly Kind[] = ["fiction_book", "nonfiction_book"];

export const KIND_LABEL: Record<Kind, string> = { fiction_book: "Fiction", nonfiction_book: "Non-fiction" };

/** The shelf a book stands on. Anything that is not non-fiction stands with the fiction. */
export const kindOf = (book: { medium?: string }): Kind => (book.medium === "nonfiction_book" ? "nonfiction_book" : "fiction_book");

export const sameKind = (a: { medium?: string }, b: { medium?: string }) => kindOf(a) === kindOf(b);

export type KindScope<B> = {
  /** The shelf in view: the wanted one, or the other when the wanted one is empty. */
  kind: Kind;
  /** The books on that shelf. */
  books: B[];
  /** How many books each shelf holds. */
  counts: Record<Kind, number>;
  /** True when both shelves hold books, so there is something to switch between. */
  both: boolean;
};

/** Narrow a pool of books to one kind. An empty shelf is never shown while the other one has books. */
export function scopeToKind<B extends { medium?: string }>(books: B[], wanted: Kind): KindScope<B> {
  const counts = { fiction_book: 0, nonfiction_book: 0 };
  for (const b of books) counts[kindOf(b)]++;
  const other: Kind = wanted === "fiction_book" ? "nonfiction_book" : "fiction_book";
  const kind = counts[wanted] === 0 && counts[other] > 0 ? other : wanted;
  return { kind, books: books.filter((b) => kindOf(b) === kind), counts, both: counts.fiction_book > 0 && counts.nonfiction_book > 0 };
}
