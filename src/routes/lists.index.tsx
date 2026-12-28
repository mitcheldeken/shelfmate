import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/live";
import { Plus } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { Book } from "@/components/Book";
import { isPending } from "@/lib/optimistic";

export const Route = createFileRoute("/lists/")({ component: Lists });

/** One book in a tile's fan: 88px, narrower on a narrow tile so the four overlapped books (3.1 widths, plus ~14px
    for the outer books' tilt) stay inside the stage's padding instead of running into its edges, where their
    shadows were cut. 100cqw is the stage's content width (inside its 32px sides). */
const FAN = "min(88px, calc((100cqw - 14px) / 3.1))";

function Lists() {
  const lists = useQuery(api.lists.all);
  const books = useQuery(api.books.list) ?? [];
  const create = useMutation(api.lists.create);
  const [name, setName] = useState("");
  return (
    <main className="mx-auto max-w-[1280px] px-4 pt-4 pb-[var(--page-end)] md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Lists</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void create({ name });
            setName("");
          }}
          className="flex w-full items-center gap-2 sm:w-auto"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New list name"
            className="h-10 min-w-0 flex-1 rounded-full bg-surface px-4 text-[14px] ring-1 ring-line outline-none focus:ring-ink sm:w-56 sm:flex-none pointer-coarse:h-11 pointer-coarse:text-[16px]"
          />
          <button className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-medium text-bg active:opacity-90 pointer-coarse:h-11">
            <Plus size={16} /> Create
          </button>
        </form>
      </div>
      {lists?.length === 0 && (
        <p className="max-w-[52ch] text-[15px] text-ink-2">
          Lists are named collections, like "To read next" or "Puzzle boxes". A book can be in several lists. On a board, each list can become a coloured zone.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {lists?.map((l) => {
          const lb = books.filter((b) => b.listIds.includes(l._id)).slice(0, 4);
          return (
            <Link
              key={l._id}
              to="/lists/$listId"
              params={{ listId: l._id }}
              disabled={isPending(l._id)}
              className="card-hover group overflow-hidden rounded-[20px] bg-surface shadow-card transition-[scale] duration-200 ease-out active:scale-[0.99]"
              style={{ ["--c" as string]: l.color }}
            >
              <div className="stage @container flex h-[200px] items-center justify-center gap-0 overflow-hidden px-8">
                {lb.length === 0 && <span className="text-[13px] text-muted">No books yet</span>}
                {lb.map((b, i) => (
                  <div
                    key={b._id}
                    className="shrink-0"
                    style={{ width: FAN, marginLeft: i ? `calc(${FAN} * -0.3)` : 0, transform: `translateY(${[4, -4, 2, 8][i]}px) rotate(${[-5, -1, 3, 6][i]}deg)`, zIndex: 4 - i }}
                  >
                    <Book title={b.title} authors={b.authors} coverUrl={b.coverUrl} color={b.coverColor} aspect={b.coverAspect} pages={b.pages} />
                  </div>
                ))}
              </div>
              {/* A long name takes a second line rather than an ellipsis; swatch and count stay on the first. */}
              <div className="flex items-start gap-2.5 px-5 py-4">
                <span className="mt-[5px] size-3 shrink-0 rounded-[3px]" style={{ background: l.color }} />
                <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-semibold text-pretty">{l.name}</span>
                <span className="pt-px text-[13px] leading-snug text-muted tabular">{l.count}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
