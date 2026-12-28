import { useMemo } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { computeFit, type FitResult, type Profile } from "../../shared/fit";
import { useQuery } from "./live";
import { isPending } from "./optimistic";

export type ShelfBook = FunctionReturnType<typeof api.books.list>[number];
export type BookDetail = NonNullable<FunctionReturnType<typeof api.books.get>>;

export function useProfile(): Profile | undefined {
  const p = useQuery(api.profile.get);
  return useMemo(() => {
    if (p === undefined) return undefined;
    if (!p) return {};
    const { _id, _creationTime, ...rest } = p;
    void _id;
    void _creationTime;
    return rest as Profile;
  }, [p]);
}

/**
 * A book's detail sheet. The shelf already holds nearly all of it, so the sheet opens on that row at once;
 * the evidence sources and the judges are filled in when the detail query answers.
 */
export function useBook(bookId: Id<"books">): BookDetail | null | undefined {
  const shelf = useQuery(api.books.list);
  // A book the server has not confirmed yet has no detail to ask for.
  const detail = useQuery(api.books.get, isPending(bookId) ? "skip" : { bookId });
  return useMemo(() => {
    if (detail !== undefined) return detail;
    const row = shelf?.find((b) => b._id === bookId);
    if (row) return { ...row, sources: [], judges: [] };
    return shelf && isPending(bookId) ? null : undefined;
  }, [detail, shelf, bookId]);
}

export function fitFor(book: Pick<ShelfBook, "enrichment" | "medium">, profile: Profile | undefined): FitResult | null {
  if (!book.enrichment || !profile) return null;
  return computeFit(book.enrichment.features as never, profile, book.medium);
}

export { hasProfile } from "../../shared/fit";

export const BAND_ORDER = { Strong: 0, Promising: 1, Mixed: 2, Weak: 3, "Not enough evidence": 4 } as const;
