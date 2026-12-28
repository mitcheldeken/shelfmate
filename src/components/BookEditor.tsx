import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { useMutation } from "@/lib/live";
import { Check, ImagePlus, Loader2, Plus, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { CoverOption } from "../../convex/sources";

const ROLES = ["author", "illustrator", "translator", "editor", "narrator"] as const;

type BookLike = {
  _id: Id<"books">;
  title: string;
  subtitle?: string;
  authors: string[];
  creators?: { name: string; role: string }[];
  year?: number;
  pages?: number;
  medium: string;
  coverSourceUrl?: string;
};

/** Repair a book: metadata, credits with roles, and the cover. Corrections are locked against refreshes. */
export function BookEditor({ book, onDone }: { book: BookLike; onDone: (r: { identityChanged: boolean }) => void }) {
  const update = useMutation(api.books.updateMeta);
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle ?? "");
  const [year, setYear] = useState(book.year ? String(book.year) : "");
  const [pages, setPages] = useState(book.pages ? String(book.pages) : "");
  const [medium, setMedium] = useState(book.medium === "nonfiction_book" ? "nonfiction_book" : "fiction_book");
  const [creators, setCreators] = useState(book.creators?.length ? book.creators : book.authors.map((name) => ({ name, role: "author" })));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const num = (s: string) => (s.trim() ? Number.parseInt(s, 10) || null : null);
      const r = await update({ bookId: book._id, title, subtitle, creators, year: num(year), pages: num(pages), medium: medium as "fiction_book" | "nonfiction_book" });
      onDone(r);
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    // data-unsaved: the fields hold edits until Save, so the app must not reload under them (src/lib/update.ts).
    <div className="space-y-6" data-unsaved>
      <CoverPicker book={book} />

      <div className="space-y-3">
        <Field label="Title">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Subtitle">
          <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="None" className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First published">
            <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={4} className={clsx(inputCls, "tabular")} />
          </Field>
          <Field label="Pages">
            <input value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={5} className={clsx(inputCls, "tabular")} />
          </Field>
        </div>
        <div>
          <span className="mb-1 block text-[12.5px] font-medium text-ink-2">Kind</span>
          <span className="flex gap-1" role="radiogroup" aria-label="Kind">
            {(["fiction_book", "nonfiction_book"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={medium === m}
                onClick={() => setMedium(m)}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-[13px] pointer-coarse:py-2 pointer-coarse:text-[14px]",
                  medium === m ? "bg-ink text-bg" : "bg-surface-2 text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong",
                )}
              >
                {m === "fiction_book" ? "Fiction" : "Non-fiction"}
              </button>
            ))}
          </span>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[12.5px] font-medium text-ink-2">Credits</legend>
          <ul className="space-y-1.5">
            {creators.map((c, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <input
                  value={c.name}
                  onChange={(e) => setCreators(creators.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  aria-label="Name"
                  placeholder="Name"
                  className={clsx(inputCls, "min-w-0 flex-1")}
                />
                <select
                  value={c.role}
                  onChange={(e) => setCreators(creators.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))}
                  aria-label="Role"
                  className="h-9 rounded-[10px] bg-surface-2 px-2 text-[13px] ring-1 ring-line outline-none focus:ring-ink pointer-coarse:h-11 pointer-coarse:text-[16px]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r[0].toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCreators(creators.filter((_, j) => j !== i))}
                  aria-label={`Remove ${c.name || "credit"}`}
                  className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-con-bg hover:text-con active:bg-con-bg active:text-con pointer-coarse:size-10"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setCreators([...creators, { name: "", role: "author" }])}
            className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] text-ink-2 hover:bg-surface-2 active:bg-surface-2 pointer-coarse:py-2 pointer-coarse:text-[14px]"
          >
            <Plus size={14} /> Add a credit
          </button>
        </fieldset>
      </div>

      <p className="text-[12.5px] leading-snug text-muted">
        Your corrections stick: refreshing the evidence never overwrites them. Changing the title, an author, the year or the kind changes what the judges rate, so you'll be offered a re-judge.
      </p>
      {error && <p className="rounded-xl bg-con-bg px-3 py-2 text-[13px] text-con">{error}</p>}
      <div className="flex gap-2">
        <button onClick={() => void save()} disabled={saving} className="rounded-full bg-ink px-4 py-2 text-[13.5px] font-medium text-bg disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:px-5 pointer-coarse:text-[15px]">
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button onClick={() => onDone({ identityChanged: false })} className="rounded-full px-3 py-2 text-[13.5px] text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:h-11 pointer-coarse:px-4 pointer-coarse:text-[15px]">
          Cancel
        </button>
      </div>
    </div>
  );
}

// 16px on touch: iOS zooms the page into any focused field set smaller than that.
const inputCls = "h-9 w-full rounded-[10px] bg-surface-2 px-3 text-[14px] ring-1 ring-line outline-none focus:ring-ink pointer-coarse:h-11 pointer-coarse:text-[16px]";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-medium text-ink-2">{label}</span>
      {children}
    </label>
  );
}

/** Cover options already fetched this session, so reopening a book's editor shows them at once. */
const coverMemo = new Map<string, CoverOption[]>();

function CoverPicker({ book }: { book: BookLike }) {
  const list = useAction(api.books.listCoverOptions);
  const choose = useMutation(api.books.chooseCover);
  const uploadUrl = useMutation(api.books.generateCoverUploadUrl);
  const attachUpload = useMutation(api.books.useUploadedCover);
  const [options, setOptions] = useState<CoverOption[] | null>(() => coverMemo.get(book._id) ?? null);
  const [failed, setFailed] = useState(false);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    list({ bookId: book._id })
      .then((o) => (coverMemo.set(book._id, o), live && setOptions(o)))
      .catch(() => live && !coverMemo.has(book._id) && (setFailed(true), setOptions([])));
    return () => {
      live = false;
    };
  }, [book._id, list]);

  const pick = async (url: string, olCoverId?: number) => {
    setError(null);
    setBusy(url);
    try {
      await choose({ bookId: book._id, url, olCoverId });
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Couldn't use that cover.");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file: File) => {
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Choose an image file.");
    if (file.size > 8_000_000) return setError("That image is over 8 MB.");
    setBusy("upload");
    try {
      const url = await uploadUrl();
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
      const { storageId } = (await r.json()) as { storageId: Id<"_storage"> };
      await attachUpload({ bookId: book._id, storageId });
    } catch {
      setError("Upload failed. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section>
      <h4 className="mb-2 text-[12.5px] font-medium text-ink-2">Cover</h4>
      {options === null ? (
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <Loader2 size={14} className="animate-spin" /> Finding covers from every edition…
        </p>
      ) : options.length === 0 ? (
        <p className="text-[13px] text-muted">{failed ? "Couldn't reach Open Library. Paste a URL or upload instead." : "No other covers found. Paste a URL or upload one."}</p>
      ) : (
        // The scroller clips on every side: the padding (cancelled by the negative margin) is room for the current
        // cover's outline, the hover lift, focus rings and the thumbnails' shadows.
        <ul className="-m-1.5 grid max-h-[300px] grid-cols-4 gap-x-2.5 gap-y-3 overflow-y-auto overscroll-contain p-1.5">
          {options.map((o) => {
            const current = o.url === book.coverSourceUrl;
            return (
              <li key={o.key}>
                <button
                  type="button"
                  onClick={() => !current && void pick(o.url, o.olCoverId)}
                  title={`${o.label}${o.language ? ` · ${o.language}` : ""}`}
                  aria-label={`Use cover: ${o.label}${o.language ? `, ${o.language}` : ""}`}
                  aria-pressed={current}
                  className={clsx("group relative block w-full text-left", current && "cursor-default")}
                >
                  <span
                    className={clsx(
                      "block aspect-[2/3] overflow-hidden rounded-[2px_4px_4px_2px] bg-sunken shadow-[0_3px_8px_-3px_rgb(0_0_0/0.4)] transition-transform group-hover:-translate-y-0.5",
                      current && "outline-2 outline-offset-2 outline-ink",
                    )}
                  >
                    <img src={o.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </span>
                  {(busy === o.url || current) && (
                    <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-ink text-bg">
                      {busy === o.url ? <Loader2 size={11} className="animate-spin" /> : <Check size={12} />}
                    </span>
                  )}
                  <span className="mt-1 block truncate text-[11px] text-muted">{o.language ?? (o.source === "google" ? "Google" : "Unknown")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (paste.trim()) void pick(paste.trim()).then(() => setPaste(""));
          }}
          className="flex min-w-0 flex-1"
        >
          <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste an image URL" aria-label="Cover image URL" className={inputCls} />
        </form>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy === "upload"}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px] text-ink-2 ring-1 ring-line hover:ring-line-strong disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:px-4 pointer-coarse:text-[14px]"
        >
          {busy === "upload" ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} Upload
        </button>
      </div>
      {error && <p className="mt-2 text-[12.5px] text-con">{error}</p>}
    </section>
  );
}
