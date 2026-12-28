import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@/lib/live";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, ExternalLink, ListPlus, Pencil, RefreshCw, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { computeFit, type Contribution } from "../../shared/fit";
import { rubricFor, type Medium } from "../../shared/rubric";
import { TAG_BY_ID, TAG_CATEGORIES, type TagCategory } from "../../shared/tropes";
import { hasProfile, useBook, useProfile, type BookDetail } from "@/lib/data";
import { isPending } from "@/lib/optimistic";
import { SAMPLE } from "@/lib/sample";
import { COMPACT, PHONE, useMedia, useRevealOnOpen, useScrollLock } from "@/lib/viewport";
import { Book } from "./Book";
import { Byline } from "./Byline";
import { BookEditor } from "./BookEditor";
import { CompareWith } from "./ComparePicker";
import { BandPill, FitRuler, ScoreBar, sourceNames } from "./Fit";
import { FitFeedback } from "./FitFeedback";

export function BookSheet({ bookId }: { bookId: Id<"books"> }) {
  const book = useBook(bookId);
  const profile = useProfile();
  const navigate = useNavigate();
  const close = () => void navigate({ to: ".", search: (p: Record<string, unknown>) => ({ ...p, book: undefined }) });

  const phone = useMedia(PHONE);
  const sheet = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLButtonElement>(null);
  useScrollLock(useMedia(COMPACT));
  useSwipeToClose(sheet, scrim, phone, close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement).closest("input,textarea") && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <button ref={scrim} aria-label="Close book" onClick={close} className="scrim-in fixed inset-0 z-30 bg-black/25 md:animate-none md:bg-transparent" />
      <aside
        ref={sheet}
        className="sheet-in fixed inset-x-0 bottom-0 z-40 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[22px] bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop md:top-[var(--sheet-top)] md:right-[max(12px,env(safe-area-inset-right))] md:bottom-3 md:left-auto md:max-h-none md:w-[460px] md:rounded-[22px] md:pb-0"
        aria-label="Book details"
      >
        <span aria-hidden className="pointer-events-none absolute top-2 left-1/2 z-10 h-[5px] w-9 -translate-x-1/2 rounded-full bg-ink/25 md:hidden" />
        {book === undefined ? (
          <div className="p-8 text-muted">Loading…</div>
        ) : book === null ? (
          <div className="p-8 text-muted">This book is no longer on your shelf.</div>
        ) : (
          <SheetBody book={book} profile={profile} onClose={close} />
        )}
      </aside>
    </>
  );
}

function SheetBody({ book, profile, onClose }: { book: BookDetail; profile: ReturnType<typeof useProfile>; onClose: () => void }) {
  const e = book.enrichment;
  const fit = e && profile ? computeFit(e.features as never, profile, book.medium) : null;
  const remove = useMutation(api.books.remove);
  const rejudge = useMutation(api.books.rejudge);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [identityChanged, setIdentityChanged] = useState(false);
  const extraCredits = (book.creators ?? []).filter((c) => c.role !== "author");
  const shown = rubricFor(book.medium as Medium).filter((f) => !f.hidden);
  const featById = Object.fromEntries((e?.features ?? []).map((f) => [f.id, f]));
  const relevant = fit ? new Set([...fit.pros, ...fit.cons, ...fit.unknown].map((c) => c.feature)) : new Set<string>();

  return (
    <div>
      <div className="stage relative rounded-t-[22px] px-5 pt-7 pb-5 sm:px-6 md:pt-6 [@media(max-height:500px)]:py-3.5" style={{ ["--c" as string]: book.coverColor ?? "#8a8070" }}>
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 grid size-9 place-items-center rounded-full bg-surface/80 text-ink-2 hover:bg-surface active:bg-surface md:top-4 md:right-4 md:size-[30px]"
          aria-label="Close"
        >
          <X size={18} />
        </button>
        <div className="grid grid-cols-[112px_1fr] items-end gap-5 [@media(max-height:500px)]:grid-cols-[64px_1fr] [@media(max-height:500px)]:gap-4">
          <Book bookId={book._id} title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} tilt eager />
          {/* The column stretches to the book's height and sets its text at the bottom. Its top padding is the close
              button's corner: a short title never reaches it and keeps the full width; a tall one grows the header instead. */}
          <div className="flex flex-col justify-end self-stretch pt-6 pb-1 [@media(max-height:500px)]:pt-0">
            <h2 className="text-[22px] leading-[1.15] font-semibold tracking-[-0.01em] text-balance [@media(max-height:500px)]:pr-10 [@media(max-height:500px)]:text-[19px]">{book.title}</h2>
            {book.subtitle && <p className="mt-1 text-[13px] text-ink-2">{book.subtitle}</p>}
            <Byline
              parts={[book.authors.join(", "), book.year, book.pages ? `${book.pages}\u00a0pp` : null, book.medium === "nonfiction_book" && "Non-fiction"]}
              className="mt-1.5 text-[13px] text-ink-2"
            />
            {extraCredits.length > 0 && (
              <p className="mt-1 text-[12.5px] text-muted">{extraCredits.map((c) => `${c.role[0].toUpperCase() + c.role.slice(1)}: ${c.name}`).join(" · ")}</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-6">
        <ListMenu bookId={book._id} memberOf={book.listIds} />
        {!SAMPLE && (
          <button
            onClick={() => setEditing((x) => !x)}
            aria-pressed={editing}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[14px]",
              editing ? "bg-surface-2 text-ink ring-1 ring-line-strong" : "text-ink-2 hover:bg-surface-2",
            )}
          >
            <Pencil size={14} /> {editing ? "Editing" : "Edit"}
          </button>
        )}
        <button
          onClick={() => {
            if (confirm(`Remove “${book.title}” from your shelf? Its scores and board placements go too.`)) {
              void remove({ bookId: book._id });
              onClose();
            }
          }}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-muted hover:bg-con-bg hover:text-con active:bg-con-bg active:text-con pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[14px]"
        >
          <Trash2 size={14} /> Remove
        </button>
        {SAMPLE && <p className="w-full text-[12px] text-muted">Editing details and covers needs the full app. Other changes last until you reload.</p>}
      </div>

      {identityChanged && (
        <div className="mx-5 mt-5 rounded-xl bg-warn-bg px-4 py-3 text-[13.5px] text-warn sm:mx-6">
          <p>You changed what the judges rate. The current scores were judged on the old title, author, year or kind.</p>
          <div className="mt-2 flex gap-3">
            <button
              onClick={() => (void rejudge({ bookId: book._id }), setIdentityChanged(false))}
              className="rounded-full bg-ink px-3 py-1 text-[13px] font-medium text-bg"
            >
              Re-judge it
            </button>
            <button onClick={() => setIdentityChanged(false)} className="text-[13px] underline underline-offset-3">
              Keep the scores
            </button>
          </div>
        </div>
      )}

      {editing ? (
        <div className="px-5 py-6 sm:px-6">
          <BookEditor
            book={book}
            onDone={(r) => {
              setEditing(false);
              if (r.identityChanged) setIdentityChanged(true);
            }}
          />
        </div>
      ) : (
      <div className="space-y-8 px-5 pt-6 pb-8 sm:px-6 md:space-y-7 md:pb-6">
        <section>
          <SectionTitle>Fit for you</SectionTitle>
          {!e ? (
            <Awaiting status={book.evidenceStatus} bookId={book._id} />
          ) : !hasProfile(profile) ? (
            <p className="text-[14.5px] text-ink-2 md:text-[13.5px]">
              Set your type in{" "}
              <Link to="/settings" className="underline underline-offset-3">
                Profile
              </Link>{" "}
              to see how this fits you. The descriptive scores below don't depend on it.
            </p>
          ) : fit ? (
            <div>
              <div className="flex items-center gap-2.5">
                {fit.grade !== null && (
                  <p className="tabular text-[26px] leading-none font-semibold tracking-[-0.02em]" aria-label={`Fit ${fit.grade} out of 100`}>
                    {fit.grade}
                  </p>
                )}
                <BandPill band={fit.band} className="px-3 py-1 text-[13px]" />
                {fit.grade !== null && !isPending(book._id) && <CompareWith bookId={book._id} medium={book.medium} className="ml-auto" />}
              </div>
              {fit.grade !== null && <FitRuler grade={fit.grade} className="mt-3.5" />}
              <p className={clsx("text-[12px] text-muted tabular", fit.grade !== null ? "mt-2.5" : "mt-2")}>
                {Math.round(fit.coverage * 100)}% of what matters to you is known · {fullJudges(e)} judge{fullJudges(e) === 1 ? "" : "s"}
                {book.councilStatus === "partial" && " · provisional until a second judge scores it"}
              </p>
              {fit.harmFlag && (
                <p className="mt-3 rounded-xl bg-con-bg px-3 py-2 text-[13px] text-con">Graphic harm is above your tolerance setting.</p>
              )}
              <Reasons title="For" items={fit.pros} tone="pro" sources={book.sources} />
              <Reasons title="Against" items={fit.cons} tone="con" sources={book.sources} />
              {fit.unknown.length > 0 && (
                <p className="mt-3 text-[13px] text-muted md:text-[12.5px]">
                  Unknown: {fit.unknown.map((u) => u.label.toLowerCase()).join(", ")}. The judges found no evidence either way.
                </p>
              )}
              <FitFeedback bookId={book._id} fit={fit} profile={profile} />
            </div>
          ) : null}
        </section>

        {e && e.tags.length > 0 && (
          <section>
            <SectionTitle>Book-space tags</SectionTitle>
            <TagGroups tags={e.tags} />
          </section>
        )}

        {e && (
          <section>
            <SectionTitle>What's in it</SectionTitle>
            <ul className="space-y-2.5 md:space-y-2">
              {shown.filter((f) => showAll || relevant.has(f.id) || !fit).map((f) => {
                const s = featById[f.id];
                return (
                  <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3" title={s?.evidence && !s.spoiler ? s.evidence : f.definition}>
                    <span className="text-[14px] text-ink-2 md:text-[13.5px]">
                      {f.label}
                      {s?.basis === "memory" && <span className="ml-1.5 text-[11px] text-muted">from memory</span>}
                    </span>
                    <ScoreBar score={s?.score ?? null} spread={s?.spread} />
                  </li>
                );
              })}
            </ul>
            {fit && (
              <button
                onClick={() => setShowAll((x) => !x)}
                className="mt-2 -ml-1 inline-flex items-center gap-1 rounded-full px-1 py-1 text-[13px] text-muted hover:text-ink active:text-ink pointer-coarse:py-2 pointer-coarse:text-[14px] md:mt-3"
              >
                <ChevronDown size={14} className={clsx("transition-transform", showAll && "rotate-180")} />
                {showAll ? "Only what matters to you" : `All ${shown.length} features`}
              </button>
            )}
          </section>
        )}

        {book.description && (
          <section>
            <SectionTitle>Description</SectionTitle>
            <Description text={book.description} />
          </section>
        )}

        <section className="text-[13px] text-muted md:text-[12.5px]">
          <SectionTitle>Sources</SectionTitle>
          <ul className="space-y-1 pointer-coarse:space-y-2">
            {book.sources.map((s) => (
              <li key={s.id}>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ink">
                  {s.id} · {s.type.replace(/_/g, " ")} <ExternalLink size={12} />
                </a>
              </li>
            ))}
            {e && <li>Judges counted: {e.judges.join(", ") || "none"}</li>}
            {e?.thin?.map((x) => (
              <li key={x.judge} className="text-warn">
                Counted in part: {x.judge} (scored {x.scored} of {x.of} features)
              </li>
            ))}
            {e?.excluded?.map((x) => (
              <li key={x.judge} className="text-warn">
                Not counted: {x.judge} ({x.reason})
              </li>
            ))}
          </ul>
        </section>
      </div>
      )}
    </div>
  );
}

/** Judges that scored enough of the rubric to count toward the quorum. */
const fullJudges = (e: { judges: string[]; thin?: { judge: string }[] }) => e.judges.length - (e.thin?.length ?? 0);

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 text-[14px] font-semibold text-ink md:text-[13px]">{children}</h3>;
}

type SourceRef = { id: string; type: string; url?: string };

function Reasons({ title, items, tone, sources }: { title: string; items: Contribution[]; tone: "pro" | "con"; sources: SourceRef[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-4 space-y-2.5">
      {items.map((c) => (
        <li key={c.feature} className="grid grid-cols-[60px_1fr] gap-2 text-[14.5px] leading-snug md:grid-cols-[64px_1fr] md:text-[13.5px]">
          <span className={clsx("font-semibold", tone === "pro" ? "text-pro" : "text-con")}>{title}</span>
          <span>
            <span className="font-medium">
              {c.label} {c.score}
            </span>
            {c.evidence && <span className="text-ink-2">: {c.evidence.replace(/\.$/, "")}</span>}
            <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-muted md:mt-0.5 md:gap-y-0 md:text-[12px]">
              {c.weight > 0 ? "matters to" : "less for"} {sourceNames(c.sources)}
              {c.basis === "memory" && <span>· from the judges' memory</span>}
              {c.sourceIds.map((id) => {
                const s = sources.find((x) => x.id === id);
                return (
                  <a
                    key={id}
                    href={s?.url}
                    target="_blank"
                    rel="noreferrer"
                    title={s ? `${id}: ${s.type.replace(/_/g, " ")}` : id}
                    className="rounded-full bg-surface-2 px-1.5 text-[11px] text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong pointer-coarse:px-2 pointer-coarse:py-0.5 pointer-coarse:text-[12px]"
                  >
                    {id}
                  </a>
                );
              })}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function TagGroups({ tags }: { tags: { id: string; votes: number; of: number }[] }) {
  const groups = new Map<TagCategory | "other", typeof tags>();
  for (const t of tags) {
    const cat = TAG_BY_ID[t.id]?.category ?? "other";
    groups.set(cat, [...(groups.get(cat) ?? []), t]);
  }
  return (
    <div className="space-y-3">
      {[...groups].map(([cat, ts]) => (
        <div key={cat}>
          <p className="mb-1.5 text-[12px] text-muted">{cat === "other" ? "Other" : TAG_CATEGORIES[cat]}</p>
          <div className="flex flex-wrap gap-1.5">
            {ts.map((t) => (
              <Link
                key={t.id}
                to="/"
                search={{ tag: t.id }}
                title={`${TAG_BY_ID[t.id]?.hint ?? ""} · ${t.votes}/${t.of} judges`}
                className="rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] text-ink-2 ring-1 ring-line hover:ring-line-strong active:ring-line-strong pointer-coarse:px-3 pointer-coarse:py-1.5 pointer-coarse:text-[13px]"
              >
                {TAG_BY_ID[t.id]?.label ?? t.id}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Awaiting({ status, bookId }: { status: string; bookId: Id<"books"> }) {
  const refetch = useMutation(api.books.refetchEvidence);
  return (
    <div className="rounded-xl bg-warn-bg px-4 py-3 text-[14px] text-warn md:text-[13.5px]">
      {SAMPLE ? (
        <>
          <p>No scores yet. In the full app, two AI judges rate this book on the rubric and the grade appears here.</p>
          <Link to="/council" className="mt-2 block font-medium underline underline-offset-3">
            How the council works
          </Link>
        </>
      ) : status === "fetching" ? (
        <p>Gathering evidence from Open Library, Google Books and Wikipedia…</p>
      ) : (
        <>
          <p>
            Waiting for the council. Ask T3 Code to <span className="font-semibold">score my shelf</span>; it runs several models as judges and writes the scores back.
          </p>
          {status === "failed" && (
            <button onClick={() => void refetch({ bookId })} className="mt-2 inline-flex items-center gap-1.5 font-medium underline underline-offset-3">
              <RefreshCw size={13} /> No evidence found, try again
            </button>
          )}
          <Link to="/council" className="mt-2 block font-medium underline underline-offset-3">
            How the council works
          </Link>
        </>
      )}
    </div>
  );
}

function ListMenu({ bookId, memberOf }: { bookId: Id<"books">; memberOf: Id<"lists">[] }) {
  const lists = useQuery(api.lists.all) ?? [];
  const setMembership = useMutation(api.lists.setMembership);
  const create = useMutation(api.lists.create);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useRevealOnOpen(pop, open);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const member = new Set(memberOf);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-bg hover:opacity-90 active:opacity-90 pointer-coarse:h-10 pointer-coarse:px-4 pointer-coarse:text-[14px]"
        aria-expanded={open}
      >
        <ListPlus size={15} /> {memberOf.length ? `In ${memberOf.length} list${memberOf.length > 1 ? "s" : ""}` : "Add to list"}
      </button>
      {open && (
        <div ref={pop} className="pop-in absolute top-full left-0 z-10 mt-2 w-[min(320px,calc(100vw-40px))] scroll-mt-6 scroll-mb-[calc(var(--dock-h)+24px)] max-h-[min(420px,60dvh)] overflow-y-auto overscroll-contain rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-line sm:w-64">
          {lists.map((l) => (
            <button
              key={l._id}
              disabled={isPending(l._id)}
              onClick={() => void setMembership({ listId: l._id, bookId, member: !member.has(l._id) })}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] hover:bg-surface-2 active:bg-surface-2 pointer-coarse:py-3 pointer-coarse:text-[15px]"
            >
              <span className="size-3 rounded-[3px]" style={{ background: l.color }} />
              <span className="flex-1 truncate">{l.name}</span>
              {member.has(l._id) && <Check size={15} />}
            </button>
          ))}
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              if (!name.trim()) return;
              setName("");
              const listId = await create({ name });
              await setMembership({ listId, bookId, member: true });
            }}
            className="mt-1 border-t border-line p-1.5 pt-2"
          >
            <input
              value={name}
              onChange={(ev) => setName(ev.target.value)}
              placeholder="New list…"
              className="w-full rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13.5px] outline-none placeholder:text-muted pointer-coarse:py-2.5 pointer-coarse:text-[16px]"
            />
          </form>
        </div>
      )}
    </div>
  );
}


function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 420;
  return (
    <div>
      <p className={clsx("max-w-[65ch] text-[15px] leading-relaxed text-ink-2 md:text-[14px]", long && !open && "line-clamp-6")}>{text}</p>
      {long && (
        <button onClick={() => setOpen((o) => !o)} className="mt-2 text-[13px] text-muted underline underline-offset-3 hover:text-ink active:text-ink pointer-coarse:py-1.5 pointer-coarse:text-[14px]">
          {open ? "Show less" : "Read the whole description"}
        </button>
      )}
    </div>
  );
}

/**
 * Bottom-sheet gesture: pull down from the top of the sheet's scroll to dismiss. The direction is decided on the
 * first move, so an upward swipe stays a native scroll and a downward one at scrollTop 0 drags the sheet instead.
 */
function useSwipeToClose(sheet: React.RefObject<HTMLElement | null>, scrim: React.RefObject<HTMLElement | null>, enabled: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const el = sheet.current;
    if (!el || !enabled) return;
    const ease = "cubic-bezier(0.16, 1, 0.3, 1)";
    let mode: "idle" | "pending" | "drag" = "idle";
    let x0 = 0, y0 = 0, dy = 0, v = 0, lastY = 0, lastT = 0;
    const place = (y: number, animate: boolean) => {
      el.style.transition = animate ? `transform 280ms ${ease}` : "none";
      el.style.transform = y > 0 ? `translateY(${y}px)` : "";
      const s = scrim.current;
      if (s) {
        s.style.transition = animate ? `opacity 280ms ${ease}` : "none";
        s.style.opacity = y > 0 ? String(Math.max(0, 1 - y / el.offsetHeight)) : "";
      }
    };
    const start = (e: TouchEvent) => {
      mode = "idle";
      if (e.touches.length !== 1 || el.scrollTop > 0 || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      // A nested scroller (the cover grid) scrolled down owns the pull first.
      for (let n = e.target as HTMLElement | null; n && n !== el; n = n.parentElement) if (n.scrollTop > 0) return;
      x0 = e.touches[0].clientX;
      y0 = lastY = e.touches[0].clientY;
      lastT = e.timeStamp;
      dy = v = 0;
      mode = "pending";
    };
    const move = (e: TouchEvent) => {
      if (mode === "idle") return;
      const t = e.touches[0];
      if (mode === "pending") {
        const ddy = t.clientY - y0;
        if (ddy <= 0 || Math.abs(t.clientX - x0) > ddy || el.scrollTop > 0) return void (mode = "idle");
        mode = "drag";
      }
      e.preventDefault();
      dy = Math.max(0, t.clientY - y0);
      const dt = e.timeStamp - lastT;
      if (dt > 0) v = 0.7 * ((t.clientY - lastY) / dt) + 0.3 * v;
      lastY = t.clientY;
      lastT = e.timeStamp;
      place(dy, false);
    };
    const end = () => {
      if (mode !== "drag") return void (mode = "idle");
      mode = "idle";
      if (dy > Math.min(140, el.offsetHeight * 0.3) || v > 0.6) {
        place(el.offsetHeight + 24, true);
        window.setTimeout(() => closeRef.current(), 220);
      } else place(0, true);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      place(0, false);
    };
  }, [sheet, scrim, enabled]);
}
