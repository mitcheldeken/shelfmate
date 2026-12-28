import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@/lib/live";
import { X } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { TAG_BY_ID } from "../../shared/tropes";
import { BookCard } from "@/components/BookCard";
import { Library } from "@/components/Library";
import { useAddTarget } from "@/components/CommandPalette";
import { KindSwitch } from "@/components/KindSwitch";
import { useProfile } from "@/lib/data";
import { SAMPLE } from "@/lib/sample";
import { useKindScope } from "@/lib/kind";

type Search = { tag?: string; sort?: "fit" | "added" | "title"; band?: string; book?: string };

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    tag: typeof s.tag === "string" ? s.tag : undefined,
    sort: s.sort === "added" || s.sort === "title" || s.sort === "fit" ? s.sort : undefined,
    band: typeof s.band === "string" ? s.band : undefined,
  }),
  component: Everything,
});

function Everything() {
  const books = useQuery(api.books.list);
  const profile = useProfile();
  const search = Route.useSearch();
  const { open } = useAddTarget();
  const navigate = useNavigate();
  // Fiction and non-fiction are never ranked together: the shelf shows one of them at a time.
  const shelf = useKindScope(books ?? NO_BOOKS);

  if (books === undefined) return <Skeleton />;
  if (books.length === 0)
    return (
      <main className="mx-auto grid max-w-[560px] place-items-center px-6 pt-[10vh] pb-[var(--page-end)] text-center sm:pt-[14vh]">
        <EmptyShelf />
        <h1 className="mt-8 text-[24px] font-semibold tracking-[-0.02em]">Your shelf is empty</h1>
        <p className="mt-2 max-w-[42ch] text-[15px] text-ink-2">
          {SAMPLE
            ? "You removed every sample book. Reload the page to bring them back."
            : "Search any book to add it. Covers, descriptions and evidence are fetched for you; the council scores how each one fits you."}
        </p>
        {!SAMPLE && (
          <button onClick={open} className="mt-6 h-11 rounded-full bg-ink px-5 text-[15px] font-medium text-bg active:opacity-90 sm:h-10 sm:text-[14px]">
            Add your first book
          </button>
        )}
      </main>
    );

  return (
    <main className="mx-auto max-w-[1680px] px-4 pt-2 pb-[var(--page-end)] md:px-8">
      {shelf.both && (
        <KindSwitch
          kind={shelf.kind}
          counts={shelf.counts}
          className="mb-3 sm:mb-4"
          // The other shelf has its own tags and its own spread of grades: a filter from this one would empty it.
          onSwitch={() => void navigate({ to: "/", search: { sort: search.sort }, replace: true })}
        />
      )}
      {search.tag && (
        <div className="mb-4 flex items-center gap-2 text-[14px]">
          <span className="text-muted">Tagged</span>
          <Link to="/" search={{ ...search, tag: undefined }} className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-bg">
            {TAG_BY_ID[search.tag]?.label ?? search.tag} <X size={13} />
          </Link>
        </div>
      )}
      <Library books={shelf.books} profile={profile} search={search} renderCard={(b, first) => <BookCard book={b} profile={profile} selected={search.book === b._id} eager={first} />} />
    </main>
  );
}

const NO_BOOKS: never[] = [];

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1680px] columns-2 gap-3 px-4 pt-4 sm:gap-5 md:columns-3 md:px-8 lg:columns-4 2xl:columns-5">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="mb-3 break-inside-avoid rounded-[18px] bg-surface p-2 shadow-card sm:mb-5 sm:p-3">
          <div className="rounded-[12px] bg-surface-2" style={{ height: 220 + ((i * 37) % 90) }} />
          <div className="mt-3 h-3.5 w-2/3 rounded bg-surface-2" />
          <div className="mt-2 mb-1 h-3 w-1/3 rounded bg-surface-2" />
        </div>
      ))}
    </main>
  );
}

function EmptyShelf() {
  const books = [
    { h: 118, c: "#3d7a9c", r: -4 },
    { h: 132, c: "#b0562b", r: 0 },
    { h: 110, c: "#6b4fa0", r: 3 },
    { h: 124, c: "#5c7f4a", r: 7 },
  ];
  return (
    <div className="flex items-end gap-2 border-b-2 border-line-strong px-6" aria-hidden>
      {books.map((b, i) => (
        <span key={i} className="book block w-[46px]" style={{ height: b.h, background: b.c, transform: `rotate(${b.r}deg)`, transformOrigin: "bottom" }} />
      ))}
    </div>
  );
}
