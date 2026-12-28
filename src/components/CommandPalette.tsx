import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAction } from "convex/react";
import { useMutation, useQuery } from "@/lib/live";
import { useNavigate } from "@tanstack/react-router";
import { Check, Loader2, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { searchOpenLibrary, type SearchHit } from "../../convex/sources";
import { bookKey, isbnOf, mergeHits, normQuery } from "../../shared/search";
import { isPending } from "@/lib/optimistic";
import { SAMPLE } from "@/lib/sample";
import { COMPACT, useMedia, useScrollLock } from "@/lib/viewport";

/** Where newly added books go besides the shelf (a list, or a spot on a board). */
export type AddTarget = { label: string; list?: Id<"lists">; place?: (bookId: Id<"books">) => void } | null;
const TargetCtx = createContext<{ target: AddTarget; setTarget: (t: AddTarget) => void; open: () => void }>({
  target: null,
  setTarget: () => {},
  open: () => {},
});
export const useAddTarget = () => useContext(TargetCtx);

export function PaletteProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<AddTarget>(null);
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "/" && !(e.target as HTMLElement).closest("input,textarea,[contenteditable]")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const value = useMemo(() => ({ target, setTarget, open: () => setOpen(true) }), [target]);
  return (
    <TargetCtx.Provider value={value}>
      {children}
      {isOpen && <Palette target={target} onClose={() => setOpen(false)} />}
    </TargetCtx.Provider>
  );
}

/** Provider answers by normalized query, so backspacing or reopening the palette is instant. */
const memo = new Map<string, { ol?: SearchHit[]; g?: SearchHit[]; at: number }>();
const MEMO_MS = 10 * 60_000;
function recall(key: string) {
  const m = memo.get(key);
  if (m && Date.now() - m.at > MEMO_MS) memo.delete(key);
  return memo.get(key);
}
function remember(key: string, part: { ol?: SearchHit[]; g?: SearchHit[] }) {
  if (memo.size > 200) memo.clear();
  memo.set(key, { ...memo.get(key), ...part, at: memo.get(key)?.at ?? Date.now() });
}

/** What one query has returned so far; a provider is undefined while it is still out. */
type Results = { key: string; q: string; ol?: SearchHit[] | "failed"; g?: SearchHit[] | "failed" };

function Palette({ target, onClose }: { target: AddTarget; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Results | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const search = useAction(api.books.search);
  const add = useMutation(api.books.add);
  const shelf = useQuery(api.books.list) ?? [];
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  useScrollLock(useMedia(COMPACT));

  const key = normQuery(q);
  const local = key.length >= 2 ? shelf.filter((b) => !isPending(b._id) && (b.title + " " + b.authors.join(" ")).toLowerCase().includes(key)).slice(0, SAMPLE ? 8 : 4) : [];
  const onShelf = useMemo(() => new Set(shelf.flatMap((b) => [bookKey(b.title, b.authors[0]), ...(b.olWorkKey ? [b.olWorkKey] : [])])), [shelf]);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    if (SAMPLE || key.length < 2) return setRes(null); // the sample looks through its own shelf only
    const cached = recall(key);
    if (cached?.ol && cached.g) return setRes({ key, q: key, ol: cached.ol, g: cached.g });
    const ctl = new AbortController();
    // Each provider lands on its own; an answer for a query that is no longer in the box is dropped.
    const land = (part: Partial<Results>) => {
      if (ctl.signal.aborted) return;
      setRes((prev) => ({ ...(prev?.key === key ? prev : { key, q: key }), ...part }));
    };
    const viaAction = async (provider: "openlibrary" | "google") => {
      const r = await search({ q: key, provider });
      if (r.unavailable.length) throw new Error(`${provider} unavailable`);
      return r.hits;
    };
    const id = setTimeout(
      () => {
        // Google through the action (it holds the API key). Open Library straight from the browser,
        // which skips a hop; the action is the fallback when that request is blocked or fails.
        const g = cached?.g ? Promise.resolve(cached.g) : viaAction("google");
        const ol = cached?.ol
          ? Promise.resolve(cached.ol)
          : searchOpenLibrary(key, ctl.signal).catch((e) => (ctl.signal.aborted ? Promise.reject(e) : viaAction("openlibrary")));
        g.then((hits) => (remember(key, { g: hits }), land({ g: hits })), () => land({ g: "failed" }));
        ol.then((hits) => (remember(key, { ol: hits }), land({ ol: hits })), () => land({ ol: "failed" }));
      },
      isbnOf(key) ? 0 : 220,
    );
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [key, search]);

  const rows = useMemo(
    () => (res ? mergeHits(res.q, Array.isArray(res.ol) ? res.ol : [], Array.isArray(res.g) ? res.g : []) : []),
    [res],
  );
  // While a refined query is out, the previous results stay up (dimmed, not addable) instead of blanking.
  const stale = !!res && res.key !== key;
  const waiting = !SAMPLE && key.length >= 2 && (stale || !res || res.ol === undefined || res.g === undefined);
  const active = Math.max(0, rows.findIndex((h) => h.key === activeKey));
  const isOn = (h: SearchHit) => added[bookKey(h.title, h.authors[0])] || onShelf.has(bookKey(h.title, h.authors[0])) || (!!h.olWorkKey && onShelf.has(h.olWorkKey));

  const doAdd = async (h: SearchHit) => {
    if (stale || isOn(h)) return;
    setAdded((a) => ({ ...a, [bookKey(h.title, h.authors[0])]: true }));
    const { bookId } = await add({ hit: h, listId: target?.list });
    target?.place?.(bookId);
  };

  const answered = [Array.isArray(res?.ol) && "Open Library", Array.isArray(res?.g) && "Google Books"].filter(Boolean);
  const failed = [res?.ol === "failed" && "Open Library", res?.g === "failed" && "Google Books"].filter(Boolean);
  const still = [res && res.ol === undefined && "Open Library", res && res.g === undefined && "Google Books"].filter(Boolean)[0];
  const heading = rows.length
    ? `Add from ${answered.join(" and ")}${!stale && still ? `. Still asking ${still}…` : ""}`
    : failed.length === 2
      ? "Open Library and Google Books didn't answer. Try again in a moment."
      : failed.length
        ? `No books found, and ${failed[0]} didn't answer. Try again or search by ISBN.`
        : "No books found. Try the author's name or an ISBN.";
  const showHeading = !!res && (rows.length > 0 || !waiting);

  return (
    // Phones: a full-screen search view with its own Done button (no Esc key, no outside to tap). Desk: a floating panel.
    <div
      className="fixed inset-0 z-50 flex flex-col bg-surface roomy:items-center roomy:bg-black/25 roomy:px-4 roomy:pt-[10vh] roomy:backdrop-blur-[2px]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label={SAMPLE ? "Search the sample shelf" : "Search and add books"}
        className="pop-in flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-surface pt-[env(safe-area-inset-top)] roomy:max-w-[620px] roomy:flex-none roomy:rounded-[22px] roomy:pt-0 roomy:shadow-pop roomy:ring-1 roomy:ring-line"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line pr-2 pl-[max(16px,env(safe-area-inset-left))] roomy:px-5">
          {waiting ? <Loader2 size={18} className="animate-spin text-muted" /> : <Search size={18} className="text-muted" />}
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") (e.preventDefault(), setActiveKey(rows[Math.min(active + 1, rows.length - 1)]?.key ?? null));
              if (e.key === "ArrowUp") (e.preventDefault(), setActiveKey(rows[Math.max(active - 1, 0)]?.key ?? null));
              if (e.key === "Enter" && rows[active]) void doAdd(rows[active]);
            }}
            placeholder={SAMPLE ? "Title or author" : "Title, author or ISBN"}
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted focus-visible:outline-none"
            aria-label="Search books"
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {target && !SAMPLE && <span className="hidden rounded-full bg-surface-2 px-2.5 py-1 text-[12px] whitespace-nowrap text-ink-2 roomy:inline">Adds to {target.label}</span>}
          <button onClick={onClose} className="h-10 shrink-0 rounded-full px-3 text-[15px] font-medium text-ink active:bg-surface-2 roomy:hidden">
            Done
          </button>
        </div>
        {target && !SAMPLE && (
          <p className="border-b border-line px-4 py-2 text-[13px] text-muted roomy:hidden">
            Adds to <span className="font-medium text-ink-2">{target.label}</span>
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-[max(8px,env(safe-area-inset-bottom))] roomy:max-h-[60vh] roomy:flex-none roomy:pb-2">
          {local.length > 0 && (
            <>
              <p className="px-3 pt-2 pb-1 text-[12px] text-muted">On your shelf</p>
              {local.map((b) => (
                <button
                  key={b._id}
                  onClick={() => {
                    onClose();
                    void navigate({ to: ".", search: (p: Record<string, unknown>) => ({ ...p, book: b._id }) });
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-surface-2 active:bg-surface-2"
                >
                  <Thumb url={b.coverUrl ?? undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{b.title}</span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {b.authors.join(", ")}
                      {b.medium === "nonfiction_book" && " · Non-fiction"}
                    </span>
                  </span>
                </button>
              ))}
            </>
          )}
          {showHeading && <p className="px-3 pt-3 pb-1 text-[12px] text-muted">{heading}</p>}
          <div className={clsx("transition-opacity", stale && "opacity-50")} aria-busy={stale}>
            {rows.map((h, i) => {
              const on = isOn(h);
              return (
                <button
                  key={h.key}
                  onMouseEnter={() => setActiveKey(h.key)}
                  onClick={() => void doAdd(h)}
                  className={clsx("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left active:bg-surface-2", i === active && "roomy:bg-surface-2")}
                >
                  <Thumb url={h.coverUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{h.title}</span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {[h.authors.slice(0, 2).join(", "), h.year, h.pages && `${h.pages} pp`, h.language].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium",
                      on ? "bg-pro-bg text-pro" : "bg-ink text-bg",
                    )}
                  >
                    {on ? <Check size={13} /> : <Plus size={13} />} {on ? "On shelf" : "Add"}
                  </span>
                </button>
              );
            })}
          </div>
          {SAMPLE && (
            <p className="px-3 py-4 text-[13.5px] text-muted">
              {key.length >= 2 && !local.length && "Not on the sample shelf. "}
              Adding a book needs the full app, which looks it up in Open Library, Google Books and Wikipedia.
            </p>
          )}
          {!SAMPLE && !showHeading && !rows.length && !local.length && (
            <p className="px-3 py-6 text-center text-[13.5px] text-muted">{key.length >= 2 ? (
                "Searching Open Library and Google Books…"
              ) : (
                <>
                  Search any book to add it.<span className="pointer-coarse:hidden"> Press Esc to close.</span>
                </>
              )}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Thumb({ url }: { url?: string }) {
  return (
    <span className="block h-[54px] w-[36px] shrink-0 overflow-hidden rounded-[2px_4px_4px_2px] bg-sunken shadow-[0_2px_6px_-2px_rgb(0_0_0/0.35)]">
      {url && <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />}
    </span>
  );
}
