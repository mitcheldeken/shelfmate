import { createFileRoute } from "@tanstack/react-router";
import { api } from "../../convex/_generated/api";
import { Shortlist, type NextSearch } from "@/components/Shortlist";
import { useProfile } from "@/lib/data";
import { useQuery } from "@/lib/live";

const text = (x: unknown) => (typeof x === "string" && x ? x : undefined);

export const Route = createFileRoute("/next")({
  /** `list` narrows the shortlist to one list; `a` is the first book picked for a comparison. */
  validateSearch: (s: Record<string, unknown>): NextSearch => ({ list: text(s.list), a: text(s.a) }),
  component: Next,
});

function Next() {
  const books = useQuery(api.books.list);
  const lists = useQuery(api.lists.all);
  const profile = useProfile();
  const search = Route.useSearch();
  if (books === undefined || profile === undefined) return null;
  return <Shortlist books={books} lists={lists ?? []} profile={profile} search={search} />;
}
