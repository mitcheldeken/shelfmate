import { createFileRoute } from "@tanstack/react-router";
import { api } from "../../convex/_generated/api";
import { Compare, type CompareSearch } from "@/components/Compare";
import { useProfile } from "@/lib/data";
import { useQuery } from "@/lib/live";

const text = (x: unknown) => (typeof x === "string" && x ? x : undefined);

export const Route = createFileRoute("/compare")({
  /** The two books, by id: /compare?a=…&b=… is a link to one comparison. */
  validateSearch: (s: Record<string, unknown>): CompareSearch => ({ a: text(s.a), b: text(s.b) }),
  component: ComparePage,
});

function ComparePage() {
  const books = useQuery(api.books.list);
  const profile = useProfile();
  const search = Route.useSearch();
  if (books === undefined || profile === undefined) return null;
  return <Compare books={books} profile={profile} search={search} />;
}
