// Book search helpers shared by the palette, the search action and the MCP tool:
// query parsing, a cheap relevance score, and merging Open Library with Google Books.
import type { SearchHit } from "../convex/sources";

const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Cache key for a query: case and spacing don't change what the providers return. */
export const normQuery = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();

/** The ISBN-10/13 a query consists of, or null. */
export function isbnOf(q: string): string | null {
  const s = q.replace(/[-\s]/g, "");
  return /^\d{9}[\dX]$|^\d{13}$/i.test(s) ? s.toUpperCase() : null;
}

/** Share of the query's words that start a word in the hit's title or authors; 1 means all of them. */
export function matchScore(q: string, hit: Pick<SearchHit, "title" | "subtitle" | "authors">): number {
  const want = words(q);
  if (!want.length) return 0;
  const have = words(`${hit.title} ${hit.subtitle ?? ""} ${hit.authors.join(" ")}`);
  return want.filter((w) => have.some((h) => h.startsWith(w))).length / want.length;
}

/**
 * Identity of a book across providers and editions: bare title plus the author's longest name part,
 * so "Foundation / Isaac Asimov", "Foundation / Asimov Isaac" and "Foundation (Foundation, 1) / I. Asimov" agree,
 * while "Dune: House Atreides" stays apart from "Dune".
 */
export function bookKey(title: string, author?: string): string {
  const bare = title.replace(/\s*[([].*$/, "").replace(/\s*[:\-–]\s*a novel\s*$/i, "");
  const t = words(bare.trim() ? bare : title);
  if (t.length > 1 && t[0] === "the") t.shift();
  const a = words(author ?? "").sort((x, y) => y.length - x.length || x.localeCompare(y))[0] ?? "";
  return `${t.join("")}|${a}`;
}

/**
 * One ranked list from both providers. Open Library works win a duplicate (stable work key, better
 * covers) and take over what only Google knew (ISBN, pages, language, volume id). Hits that match
 * every word of the query come first; within that, provider order with Open Library slightly ahead.
 * Safe to call again as each provider lands.
 */
export function mergeHits(q: string, ol: SearchHit[], google: SearchHit[], limit = 14): SearchHit[] {
  const exact = isbnOf(q) !== null;
  const rows = new Map<string, { hit: SearchHit; tier: number; pos: number }>();
  const put = (h: SearchHit, pos: number) => {
    const key = bookKey(h.title, h.authors[0]);
    const score = exact ? 1 : matchScore(q, h);
    // Coverless Open Library works are usually stubs or stray duplicates: one tier down.
    const stub = h.source === "openlibrary" && !h.olCoverId;
    const tier = Math.min(2, (score === 1 ? 0 : score >= 0.5 ? 1 : 2) + Number(stub));
    const cur = rows.get(key);
    if (!cur) return void rows.set(key, { hit: h, tier, pos });
    const better =
      (h.source === "openlibrary" && cur.hit.source !== "openlibrary") || (h.source === cur.hit.source && !cur.hit.coverUrl && !!h.coverUrl);
    const [keep, other] = better ? [h, cur.hit] : [cur.hit, h];
    rows.set(key, {
      hit: {
        ...keep,
        subtitle: keep.subtitle ?? other.subtitle,
        year: keep.year ?? other.year,
        pages: keep.pages ?? other.pages,
        isbn: keep.isbn ?? other.isbn,
        language: keep.language ?? other.language,
        googleId: keep.googleId ?? other.googleId,
        coverUrl: keep.coverUrl ?? other.coverUrl,
        subjects: keep.subjects.length ? keep.subjects : other.subjects,
      },
      tier: Math.min(cur.tier, tier),
      pos: Math.min(cur.pos, pos),
    });
  };
  // Google rows sit just below the top two works.
  ol.forEach((h, i) => put(h, i));
  google.forEach((h, i) => put(h, i + 2));
  return [...rows.values()]
    .sort((a, b) => a.tier - b.tier || a.pos - b.pos || Number(b.hit.source === "openlibrary") - Number(a.hit.source === "openlibrary"))
    .slice(0, limit)
    .map((r) => r.hit);
}
