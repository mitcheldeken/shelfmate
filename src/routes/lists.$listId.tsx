import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/live";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { PALETTE } from "../../shared/palette";
import { BookCard } from "@/components/BookCard";
import { Library } from "@/components/Library";
import { useAddTarget } from "@/components/CommandPalette";
import { KindSwitch } from "@/components/KindSwitch";
import { useProfile } from "@/lib/data";
import { useKindScope } from "@/lib/kind";
import { SAMPLE } from "@/lib/sample";
import { COMPACT, useMedia } from "@/lib/viewport";

type Search = { tag?: string; sort?: "fit" | "added" | "title"; band?: string; book?: string };

export const Route = createFileRoute("/lists/$listId")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    tag: typeof s.tag === "string" ? s.tag : undefined,
    sort: s.sort === "added" || s.sort === "title" || s.sort === "fit" ? s.sort : undefined,
    band: typeof s.band === "string" ? s.band : undefined,
  }),
  component: ListPage,
});

function ListPage() {
  const { listId } = Route.useParams();
  const id = listId as Id<"lists">;
  const lists = useQuery(api.lists.all);
  const books = useQuery(api.books.list);
  const profile = useProfile();
  const search = Route.useSearch();
  const update = useMutation(api.lists.update);
  const remove = useMutation(api.lists.remove);
  const navigate = useNavigate();
  const { setTarget, open } = useAddTarget();
  const list = lists?.find((l) => l._id === id);
  const [name, setName] = useState(list?.name ?? "");
  const compact = useMedia(COMPACT);

  useEffect(() => {
    if (list) setName(list.name);
  }, [list?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!list) return;
    setTarget({ label: list.name, list: list._id });
    return () => setTarget(null);
  }, [list?._id, list?.name, setTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  // A list may hold both kinds; they are still shown, ranked and filtered one kind at a time.
  const shelf = useKindScope(useMemo(() => (books ?? []).filter((b) => b.listIds.includes(id)), [books, id]));

  if (lists === undefined || books === undefined) return null;
  if (!list) return <main className="px-8 pt-10 text-muted">This list no longer exists.</main>;
  const inList = shelf.books;

  return (
    <main className="mx-auto max-w-[1680px] px-4 pt-3 pb-[var(--page-end)] md:px-8">
      <div className="mb-5 flex flex-wrap items-center gap-3 md:mb-6">
        {/* A phone is too narrow for a long list name on one line: the name wraps like a title. Desk keeps the one-line field. */}
        {compact ? (
          <TitleField
            value={name}
            onChange={setName}
            onCommit={() => name.trim() && name !== list.name && void update({ listId: id, name })}
            className="-mx-1 w-[calc(100%+8px)] rounded-lg bg-transparent px-1 text-[26px] leading-[1.15] font-semibold tracking-[-0.02em] text-balance outline-none focus:bg-surface"
          />
        ) : (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== list.name && void update({ listId: id, name })}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label="List name"
            className="w-full min-w-0 rounded-lg bg-transparent px-1 text-[26px] font-semibold tracking-[-0.02em] text-ellipsis outline-none [field-sizing:content] hover:bg-surface focus:bg-surface md:w-auto md:max-w-[min(56vw,720px)] md:min-w-[8ch]"
          />
        )}
        <div className="flex items-center gap-1.5 md:gap-1" role="radiogroup" aria-label="List colour">
          {PALETTE.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={list.color === c}
              aria-label={`Colour ${c}`}
              onClick={() => void update({ listId: id, color: c })}
              className="size-7 rounded-[6px] ring-offset-2 ring-offset-bg aria-checked:ring-2 aria-checked:ring-ink md:size-5 md:rounded-[5px]"
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="flex w-full gap-2 md:ml-auto md:w-auto">
          {!SAMPLE && (
            <button onClick={open} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[13.5px] font-medium text-bg active:opacity-90 pointer-coarse:h-11 pointer-coarse:text-[14.5px]">
              <Plus size={15} /> Add book
            </button>
          )}
          <button
            onClick={() => {
              if (confirm(`Delete the list “${list.name}”? The books stay on your shelf.`)) {
                void remove({ listId: id });
                void navigate({ to: "/lists" });
              }
            }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13.5px] text-muted hover:bg-con-bg hover:text-con active:bg-con-bg active:text-con md:ml-0 pointer-coarse:h-11 pointer-coarse:text-[14.5px]"
          >
            <Trash2 size={15} /> Delete list
          </button>
        </div>
      </div>
      {shelf.both && (
        <KindSwitch size="inline" kind={shelf.kind} counts={shelf.counts} className="mb-3" onSwitch={() => void navigate({ to: ".", search: { sort: search.sort }, replace: true })} />
      )}
      {inList.length === 0 ? (
        <p className="py-16 text-center text-[15px] text-muted">{SAMPLE ? "Nothing here yet. Open any book and choose “Add to list”." : "Nothing here yet. Add a book, or open any book and choose “Add to list”."}</p>
      ) : (
        <Library books={inList} profile={profile} search={search} renderCard={(b, first) => <BookCard book={b} profile={profile} selected={search.book === b._id} eager={first} />} />
      )}
    </main>
  );
}

/** A one-line name that wraps: a textarea grown to its content, where Enter commits instead of adding a line break. */
function TitleField({ value, onChange, onCommit, className }: { value: string; onChange: (v: string) => void; onCommit: () => void; className: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit); // a turned phone rewraps the name
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      enterKeyHint="done"
      aria-label="List name"
      className={"block resize-none overflow-hidden " + className}
    />
  );
}
