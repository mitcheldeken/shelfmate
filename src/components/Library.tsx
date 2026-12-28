import { Link, useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { ArrowDownUp, ChevronDown } from "lucide-react";
import { BAND_FLOOR, type Profile } from "../../shared/fit";
import { TAG_BY_ID } from "../../shared/tropes";
import { BAND_ORDER, type ShelfBook } from "@/lib/data";
import { bookStatus } from "./BookCard";
import { Masonry } from "./Masonry";

type Search = { tag?: string; sort?: "fit" | "added" | "title"; band?: string };

const BANDS = ["Strong", "Promising", "Mixed", "Weak", "Awaiting council"] as const;
/** The grades behind each band filter, shown as its tooltip. */
const BAND_RANGE: Partial<Record<(typeof BANDS)[number], string>> = {
  Strong: `Fit ${BAND_FLOOR.Strong} to 100`,
  Promising: `Fit ${BAND_FLOOR.Promising} to ${BAND_FLOOR.Strong - 1}`,
  Mixed: `Fit ${BAND_FLOOR.Mixed} to ${BAND_FLOOR.Promising - 1}`,
  Weak: `Fit 0 to ${BAND_FLOOR.Mixed - 1}`,
};

/** Cards counted as the opening screen: two rows at the widest layout, more than a screen on a phone. */
const FIRST_SCREEN = 12;

/** Filter bar + masonry. Shared by Everything and a single list. */
export function Library({
  books,
  profile,
  search,
  renderCard,
}: {
  books: ShelfBook[];
  profile: Profile | undefined;
  search: Search;
  /** `first` marks the cards that open on screen: their covers load at once instead of lazily. */
  renderCard: (b: ShelfBook, first: boolean) => React.ReactNode;
}) {
  const withStatus = books.map((b) => ({ b, s: bookStatus(b, profile) }));
  const tagCounts = new Map<string, number>();
  for (const { b } of withStatus) for (const t of b.enrichment?.tags ?? []) tagCounts.set(t.id, (tagCounts.get(t.id) ?? 0) + 1);
  const topTags = [...tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 10);

  let rows = withStatus;
  if (search.tag) rows = rows.filter(({ b }) => b.enrichment?.tags.some((t) => t.id === search.tag));
  if (search.band) rows = rows.filter(({ s }) => s.band === search.band);
  const sort = search.sort ?? "fit";
  rows = [...rows].sort((x, y) => {
    if (sort === "title") return x.b.title.localeCompare(y.b.title);
    if (sort === "added") return y.b.addedAt - x.b.addedAt;
    const bx = x.s.fit ? BAND_ORDER[x.s.fit.band] : 9;
    const by = y.s.fit ? BAND_ORDER[y.s.fit.band] : 9;
    return bx - by || (y.s.fit?.fit ?? 0) - (x.s.fit?.fit ?? 0) || y.b.addedAt - x.b.addedAt;
  });
  const bandCounts = Object.fromEntries(BANDS.map((band) => [band, withStatus.filter(({ s }) => s.band === band).length]));

  return (
    <>
      <div className="mb-3 flex items-center gap-2 sm:mb-4 sm:gap-3">
        {/* A sideways-scrolling rail clips vertically too: the padding (cancelled by the negative margin) is room for the
            selected pill's ring and shadow, and for focus rings, which would otherwise be cut flat. The trailing spacer
            (::after, not end padding, which some engines leave out of a flex scroller) keeps the last chip out of the fade. */}
        <div className="rail-fade -mt-1.5 -mb-4 -ml-4 flex min-w-0 flex-1 gap-1 overflow-x-auto pt-1.5 pb-4 pl-4 [scrollbar-width:none] after:w-6 after:shrink-0 after:content-[''] roomy:after:hidden compact:md:-ml-8 compact:md:pl-8 roomy:my-0 roomy:ml-0 roomy:flex-wrap roomy:overflow-visible roomy:py-0 roomy:pl-0 roomy:[mask-image:none]">
          <Chip to={{ ...search, band: undefined }} on={!search.band}>
            All <span className="tabular opacity-60">{books.length}</span>
          </Chip>
          {BANDS.filter((b) => bandCounts[b]).map((band) => (
            <Chip key={band} to={{ ...search, band: search.band === band ? undefined : band }} on={search.band === band} title={BAND_RANGE[band]}>
              {band} <span className="tabular opacity-60">{bandCounts[band]}</span>
            </Chip>
          ))}
        </div>
        <SortMenu search={search} />
      </div>
      {topTags.length > 0 && !search.tag && (
        <div className="rail-fade -mx-4 -mt-1 mb-3 flex gap-1.5 overflow-x-auto py-1 pl-4 [scrollbar-width:none] after:w-6 after:shrink-0 after:content-[''] roomy:after:hidden compact:md:-mx-8 compact:md:pl-8 roomy:mx-0 roomy:-mt-2 roomy:mb-5 roomy:flex-wrap roomy:overflow-visible roomy:py-0 roomy:pl-0 roomy:[mask-image:none]">
          {topTags.map(([id, n]) => (
            <Link
              key={id}
              to="."
              search={(p: Record<string, unknown>) => ({ ...p, tag: id })}
              className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full border border-line px-2.5 text-[12.5px] whitespace-nowrap text-ink-2 hover:border-line-strong hover:text-ink active:border-line-strong pointer-coarse:h-8 pointer-coarse:px-3"
            >
              {TAG_BY_ID[id]?.label ?? id} <span className="tabular text-muted">{n}</span>
            </Link>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="py-16 text-center text-[14px] text-muted">No books match these filters.</p>
      ) : (
        <Masonry items={rows} keyOf={({ b }) => b._id} render={({ b }, i) => renderCard(b, i < FIRST_SCREEN)} />
      )}
    </>
  );
}

function Chip({ to, on, title, children }: { to: Search; on: boolean; title?: string; children: React.ReactNode }) {
  return (
    <Link
      to="."
      title={title}
      search={(p: Record<string, unknown>) => ({ ...p, ...to })}
      className={clsx(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] whitespace-nowrap pointer-coarse:h-[34px] pointer-coarse:px-3.5",
        on ? "bg-surface text-ink shadow-card ring-1 ring-line-strong" : "text-ink-2 hover:bg-surface active:bg-surface",
      )}
    >
      {children}
    </Link>
  );
}

const SORTS = { fit: "Best fit", added: "Recently added", title: "Title" } as const;
const SORTS_SHORT = { fit: "Best fit", added: "Recent", title: "Title" } as const;

/** A quiet pill over a native select: the phone gets its own picker, the pill stays one word wide. */
function SortMenu({ search }: { search: Search }) {
  const navigate = useNavigate();
  const sort = search.sort ?? "fit";
  return (
    <div className="flex shrink-0 items-center gap-2 text-[13px]">
      <span className="hidden text-muted sm:inline" aria-hidden>
        Sort
      </span>
      <label className="relative inline-flex h-7 items-center gap-1.5 rounded-full bg-surface pr-2.5 pl-3 text-ink ring-1 ring-line hover:ring-line-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink pointer-coarse:h-[34px]">
        <ArrowDownUp size={13} className="text-muted" aria-hidden />
        <span className="whitespace-nowrap">
          <span className="sm:hidden">{SORTS_SHORT[sort]}</span>
          <span className="hidden sm:inline">{SORTS[sort]}</span>
        </span>
        <ChevronDown size={14} className="text-muted" aria-hidden />
        <select
          aria-label="Sort books"
          value={sort}
          onChange={(e) => void navigate({ to: ".", search: (p: Record<string, unknown>) => ({ ...p, sort: e.target.value as Search["sort"] }) })}
          className="absolute inset-0 cursor-pointer appearance-none rounded-full text-[16px] opacity-0"
        >
          {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => (
            <option key={k} value={k}>
              {SORTS[k]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
