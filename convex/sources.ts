// External book sources: Apple Books (covers), Open Library, Google Books, Wikipedia. Plain fetch, no keys.
import { isbnOf, matchScore } from "../shared/search";

const UA = { "User-Agent": "shelf-bookshelf/1.0 (personal reading list)" };
const T = (ms = 15000) => AbortSignal.timeout(ms);
const GKEY = () => (process.env.GOOGLE_BOOKS_API_KEY ? `&key=${process.env.GOOGLE_BOOKS_API_KEY}` : "");

export type SearchHit = {
  key: string; // stable id for the result
  title: string;
  subtitle?: string;
  authors: string[];
  year?: number;
  pages?: number;
  isbn?: string;
  olWorkKey?: string;
  olCoverId?: number;
  googleId?: string;
  coverUrl?: string;
  /** Display name, e.g. "English". For an Open Library work: English when any edition is. */
  language?: string;
  subjects: string[];
  source: "openlibrary" | "google";
};

/** Collapse whitespace and strip Markdown that Open Library descriptions often carry. */
const clean = (s?: string) =>
  s
    ?.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*{1,3}|_{2,3})([^*_]+?)\1/g, "$2")
    .replace(/-{5,}[\s\S]*$/, "")
    .replace(/\s+/g, " ")
    .trim();

/** Language code (Google's "en", Open Library's "eng") to a display name. */
function languageName(code?: string): string | undefined {
  if (!code) return undefined;
  if (LANG[code]) return LANG[code];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

// Lean field list: isbn/subject arrays can be huge and make Open Library much slower.
const OL_FIELDS = "key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,language";
// The best-matching edition per work, English when there is one. Doubles the response time (measured:
// p50 210 → 450 ms), so only asked for when a work's own title doesn't match the query.
const OL_EDITIONS = ",editions,editions.title,editions.language&lang=en";

type OlOptions = { limit: number; ms: number; editions?: boolean; hedge?: boolean; signal?: AbortSignal };

/**
 * One Open Library search. It usually answers in ~250 ms but now and then stalls for seconds or drops
 * the connection, so with `hedge` a request that fails, or is still silent after 1.2 s, is asked once
 * more and the first answer wins. Runs in Convex and in the browser (CORS is open; a browser can't
 * send our User-Agent).
 */
async function olSearch(q: string, param: string, o: OlOptions): Promise<SearchHit[]> {
  const url = `https://openlibrary.org/search.json?${param}&fields=${OL_FIELDS}${o.editions ? OL_EDITIONS : ""}&limit=${o.limit}`;
  const ctl = new AbortController();
  const abort = () => ctl.abort();
  if (o.signal?.aborted) abort();
  o.signal?.addEventListener("abort", abort);
  const timeout = setTimeout(abort, o.ms);
  let hedge: ReturnType<typeof setTimeout> | undefined;
  const one = async () => {
    const r = await fetch(url, { ...(typeof document === "undefined" ? { headers: UA } : {}), signal: ctl.signal });
    if (!r.ok) throw new Error(`Open Library ${r.status}`);
    return (await r.json()) as { docs?: Record<string, unknown>[] };
  };
  try {
    const j = await new Promise<{ docs?: Record<string, unknown>[] }>((resolve, reject) => {
      const max = o.hedge ? 2 : 1;
      let started = 0;
      let pending = 0;
      const start = () => {
        if (started >= max) return;
        started++;
        pending++;
        one().then(resolve, (e) => {
          pending--;
          if (started < max && !ctl.signal.aborted) start();
          else if (!pending) reject(e);
        });
      };
      start();
      hedge = setTimeout(start, 1200);
    });
    return (j.docs ?? []).map((d) => {
      const coverId = d.cover_i as number | undefined;
      const edition = (d.editions as { docs?: { title?: string; language?: string[] }[] } | undefined)?.docs?.[0];
      const langs = edition?.language?.length ? edition.language : ((d.language as string[] | undefined) ?? []);
      // A work is titled in its original language ("三体", "Il nome della rosa"): when the edition's
      // title is the one that matches what was typed, show that instead.
      const work = { title: String(d.title), authors: [] };
      const translated = !!edition?.title && matchScore(q, { ...work, title: edition.title }) > matchScore(q, work);
      return {
        key: `ol:${d.key}`,
        title: translated ? edition.title!.replace(/\s+/g, " ").trim() : work.title,
        subtitle: translated ? undefined : (d.subtitle as string | undefined),
        authors: (d.author_name as string[] | undefined) ?? [],
        year: d.first_publish_year as number | undefined,
        pages: d.number_of_pages_median as number | undefined,
        olWorkKey: d.key as string,
        olCoverId: coverId,
        coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : undefined,
        language: langs.includes("eng") ? "English" : languageName(langs[0]),
        subjects: [],
        source: "openlibrary" as const,
      };
    });
  } finally {
    clearTimeout(timeout);
    clearTimeout(hedge);
    o.signal?.removeEventListener("abort", abort);
    abort(); // drop the request that lost the race
  }
}

/**
 * Open Library works for a query, best first. One lean request when its top hit matches the query
 * (the usual case for a finished title). Otherwise two follow-ups, because Open Library only matches
 * whole words against a work's original title:
 *  - the last word as a prefix, for a half-typed query ("gideon the nin"). Not by default: the
 *    wildcard ruins ranking for finished queries ("project hail mary*" loses the book);
 *  - the same query with edition titles, for translated works ("three body problem" is "三体").
 * Hits that then match the query move to the front, title matches before title-plus-author ones.
 */
export async function searchOpenLibrary(q: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const isbn = isbnOf(q);
  if (isbn) return (await olSearch(q, `isbn=${isbn}`, { limit: 5, ms: 6000, hedge: true, signal })).map((h) => ({ ...h, isbn }));
  const plain = `q=${encodeURIComponent(q.trim())}`;
  const hits = await olSearch(q, plain, { limit: 10, ms: 6000, hedge: true, signal });
  const full = (h: SearchHit) => matchScore(q, h) === 1;
  if (hits[0] && full(hits[0])) return hits;
  const last = q.trim().split(/\s+/).pop() ?? "";
  const [editions, prefixed] = await Promise.all([
    olSearch(q, plain, { limit: 5, ms: 4000, editions: true, signal }).catch(() => []),
    /^[\p{L}\p{N}]{2,}$/u.test(last) ? olSearch(q, `q=${encodeURIComponent(`${q.trim()}*`)}`, { limit: 10, ms: 4000, signal }).catch(() => []) : [],
  ]);
  const seen = new Set<string>();
  const all = [...editions, ...prefixed, ...hits].filter((h) => !seen.has(h.key) && seen.add(h.key));
  const rank = (h: SearchHit) => (matchScore(q, { ...h, authors: [] }) === 1 ? 0 : full(h) ? 1 : 2);
  // Nothing better turned up: keep Open Library's own order.
  if (!all.some(full)) return hits;
  return all.map((h, i) => ({ h, i, r: rank(h) })).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.h);
}

export async function searchGoogle(q: string): Promise<SearchHit[]> {
  const isbn = isbnOf(q);
  const query = isbn ? `isbn:${isbn}` : q.trim();
  const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10&printType=books${GKEY()}`, { headers: UA, signal: T(8000) });
  if (!r.ok) throw new Error(`Google Books ${r.status}`);
  const j = (await r.json()) as { items?: { id: string; volumeInfo: Record<string, unknown> }[] };
  return (j.items ?? []).map(({ id, volumeInfo: v }) => {
    const ids = (v.industryIdentifiers as { type: string; identifier: string }[] | undefined) ?? [];
    const img = (v.imageLinks as Record<string, string> | undefined)?.thumbnail;
    return {
      key: `g:${id}`,
      title: String(v.title),
      subtitle: v.subtitle as string | undefined,
      authors: (v.authors as string[] | undefined) ?? [],
      year: v.publishedDate ? parseInt(String(v.publishedDate).slice(0, 4)) || undefined : undefined,
      pages: v.pageCount as number | undefined,
      isbn: ids.find((i) => i.type === "ISBN_13")?.identifier ?? ids[0]?.identifier,
      googleId: id,
      coverUrl: img ? googleCover(img) : undefined,
      language: languageName(v.language as string | undefined),
      subjects: (v.categories as string[] | undefined) ?? [],
      source: "google" as const,
    };
  });
}

export const googleCover = (url: string) => url.replace("http://", "https://").replace("&edge=curl", "").replace(/zoom=\d/, "zoom=1");

export async function openLibraryWork(workKey: string) {
  const r = await fetch(`https://openlibrary.org${workKey}.json`, { headers: UA });
  if (!r.ok) return null;
  const w = (await r.json()) as Record<string, unknown>;
  const desc = w.description;
  const description = typeof desc === "string" ? desc : (desc as { value?: string } | undefined)?.value;
  const fs = w.first_sentence;
  return {
    description: clean(description),
    subjects: (w.subjects as string[] | undefined) ?? [],
    places: (w.subject_places as string[] | undefined) ?? [],
    times: (w.subject_times as string[] | undefined) ?? [],
    firstSentence: clean(typeof fs === "string" ? fs : (fs as { value?: string } | undefined)?.value),
    covers: (w.covers as number[] | undefined) ?? [],
  };
}

export async function googleVolume(args: { isbn?: string; title: string; author?: string }) {
  type Item = { id: string; volumeInfo: Record<string, unknown>; searchInfo?: { textSnippet?: string } };
  const query = async (q: string, extra = "") => {
    const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5${extra}${GKEY()}`, { headers: UA, signal: T() });
    if (!r.ok) throw new Error(`Google Books ${r.status}`);
    return ((await r.json()) as { items?: Item[] }).items ?? [];
  };
  // ISBN first; when that edition is unknown to Google (or a translation), fall back to an
  // English title + author search and prefer a volume that actually has a description.
  let items = args.isbn ? await query(`isbn:${args.isbn}`) : [];
  if (!items.length || !items.some((i) => i.volumeInfo.description)) {
    const byTitle = await query(`intitle:${args.title}${args.author ? ` inauthor:${args.author}` : ""}`, "&langRestrict=en&printType=books");
    items = [...items, ...byTitle];
  }
  const it = items.find((i) => i.volumeInfo.description) ?? items[0];
  if (!it) return null;
  const v = it.volumeInfo;
  return {
    id: it.id,
    description: clean(String(v.description ?? "").replace(/<[^>]+>/g, " ")),
    categories: (v.categories as string[] | undefined) ?? [],
    pageCount: v.pageCount as number | undefined,
    maturity: v.maturityRating as string | undefined,
    snippet: clean(it.searchInfo?.textSnippet?.replace(/<[^>]+>/g, "")),
    thumbnail: (v.imageLinks as Record<string, string> | undefined)?.thumbnail,
    publishedDate: v.publishedDate as string | undefined,
    title: v.title as string | undefined,
  };
}

/** Wikipedia lead + plot section (plot is for the judges only). */
export async function wikipedia(title: string, author?: string, subtitle?: string) {
  const page = await findWikipediaPage(title, author, subtitle);
  if (!page) return null;
  const { title: pageTitle, text } = page;
  const lead = text.split(/\n\n\n==/)[0].trim();
  return {
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, "_"))}`,
    lead: lead.slice(0, 1500),
    plot: wikiPlot(text)?.slice(0, 3000),
  };
}

/**
 * The plot section of an article's plain text. Section names in order of preference, because an article
 * can open with a short "Premise" and tell the story under "Plot" further down. The section may be a
 * subsection ("Narrative" > "Plot" in The Hobbit) and runs until the next heading of its own level or above.
 */
export function wikiPlot(text: string): string | undefined {
  // The last three are how articles on non-fiction and story collections lay out what is in the book.
  for (const name of ["Plot", "Plot summary", "Synopsis", "Summary", "Story", "Premise", "Overview", "Content", "Contents"]) {
    const head = new RegExp(`\\n(={2,3})\\s*${name}\\s*\\1\\n`, "i").exec(text);
    if (!head) continue;
    const rest = text.slice(head.index + head[0].length);
    const end = rest.search(new RegExp(`\\n={2,${head[1].length}}[^=]`));
    const body = (end < 0 ? rest : rest.slice(0, end)).replace(/\n=+[^=\n]+=+\n/g, "\n").trim();
    if (body) return body;
  }
  return undefined;
}

const WIKI = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2";

/** Wikipedia throttles anonymous clients in bursts: retry a throttled request once after a pause. */
export class WikiThrottled extends Error {}

async function wikiFetch(url: string): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(url, { headers: UA, signal: T(10000) }).catch(() => null);
    if (r && r.status !== 429 && r.headers.get("content-type")?.includes("json")) return r;
    await new Promise((res) => setTimeout(res, 2500));
  }
  // Still throttled: let the caller retry later instead of recording "no article".
  throw new WikiThrottled("Wikipedia is throttling requests");
}

async function wikiFullText(title: string): Promise<string | null> {
  const r = await wikiFetch(`${WIKI}&action=query&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}`);
  if (!r.ok) return null;
  const j = (await r.json()) as { query?: { pages?: { extract?: string }[] } };
  return j.query?.pages?.[0]?.extract ?? null;
}

/** Parts of a Wikipedia title after a colon that only say what kind of book it is ("Runaway: Stories"). */
const GENERIC_SUBTITLE = /^(stories|a novel|a novella|the novel|and other stories)$/i;
const NOT_A_BOOK = /\b(films?|tv|television|miniseries|series|video game|game|album|song|soundtrack|character|play|musical|opera|comics?|manga|anime|franchise|band|short story)\b/i;

/**
 * Whether a Wikipedia page title names this book. A "(novel)" qualifier is fine, and so is the title
 * with the book's own subtitle ("Mistborn: The Final Empire") or a generic one ("Runaway: Stories").
 * Another book in the series ("Chapterhouse: Dune", "Dune: House Atreides") is not. `full` says the
 * page carries the subtitle too, which beats a page that only matches the bare title (often the series).
 */
export function wikiTitleMatch(pageTitle: string, title: string, subtitle?: string): "full" | "base" | null {
  const norm = (x: string) => x.toLowerCase().replace(/^the\s+/, "").replace(/\s*\(.*\)$/, "").replace(/[^\p{L}\p{N}]/gu, "");
  const base = wikiBaseTitle(title);
  const tail = title.split(/[:;]/).slice(1).join(" ").trim() || subtitle?.trim();
  // "Dune (2021 film)", "Jane Eyre (film series)", "Runaway (short story)": not the book.
  const qualifier = /\(([^)]*)\)$/.exec(pageTitle)?.[1] ?? "";
  if (NOT_A_BOOK.test(qualifier) && !/\b(novel|novella|book|collection)\b/i.test(qualifier)) return null;
  if (tail && norm(pageTitle) === norm(`${base} ${tail}`)) return "full";
  if (norm(pageTitle) === norm(base)) return "base";
  const [head, ...restOfTitle] = pageTitle.replace(/\s*\(.*\)$/, "").split(":");
  if (restOfTitle.length && GENERIC_SUBTITLE.test(restOfTitle.join(":").trim()) && norm(head) === norm(base)) return "base";
  return null;
}

/**
 * Non-fiction is catalogued by its short title and written up under its full one ("The Gene" is the
 * article "The Gene: An Intimate History"). For a novel that shape is another book of the series
 * ("Dune: House Atreides"), so the longer title only counts when the intro does not call it fiction.
 */
export function isSubtitledNonFiction(pageTitle: string, intro: string, title: string): boolean {
  const norm = (x: string) => x.toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]/gu, "");
  const [head, ...rest] = pageTitle.replace(/\s*\(.*\)$/, "").split(":");
  if (!rest.length || norm(head) !== norm(wikiBaseTitle(title))) return false;
  const text = intro.slice(0, 600).toLowerCase().replace(/non-?fiction/g, "");
  return !/\b(novels?|novella|fiction|fantasy|short stor(y|ies)|films?|television|video game|album)\b/.test(text);
}

/** The title as an article would carry it: no edition note ("(Centennial Ed. HC)"), no subtitle after ":" or ";". */
export const wikiBaseTitle = (title: string) => title.replace(/\s*[([].*$/, "").split(/[:;]/)[0].trim();

/**
 * Find the article about this book, not a namesake, in two requests (Wikipedia throttles anonymous
 * clients): one search that returns candidate intros, then the full text of the pick. A page only
 * counts when its title is the book's title (see wikiTitleMatch), its intro reads like a book article,
 * and it names the author when known. A wrong article is worse than none. When the search finds no
 * such page it is asked once more without the word "novel", which hides story collections.
 */
export async function findWikipediaPage(title: string, author?: string, subtitle?: string): Promise<{ title: string; text: string } | null> {
  const base = wikiBaseTitle(title);
  const surname = author?.trim().split(/\s+/).pop();
  // A name in another script ("刘慈欣") never appears in an English intro, so it cannot be checked.
  const checkable = !!surname && /[a-z]/i.test(surname);
  const lower = (t: string) => t.slice(0, 1500).toLowerCase();
  const isBook = (t: string) => /\b(novel|novella|novelette|book|fiction|trilogy|series|collection|stories)\b/.test(lower(t));
  const namesAuthor = (t: string) => !checkable || lower(t).includes(surname!.toLowerCase());
  type Page = { title: string; index?: number; extract?: string; pageprops?: { disambiguation?: string } };
  const search = async (q: string) => {
    const r = await wikiFetch(
      `${WIKI}&action=query&generator=search&gsrlimit=8&gsrsearch=${encodeURIComponent(q)}&prop=extracts|pageprops&exintro=1&exlimit=20&explaintext=1&redirects=1`,
    );
    if (!r.ok) return null;
    const j = (await r.json()) as { query?: { pages?: Page[] } };
    const pages = (j.query?.pages ?? [])
      .filter((p) => p.extract && p.pageprops?.disambiguation === undefined && isBook(p.extract) && namesAuthor(p.extract))
      .map((p) => ({ p, match: wikiTitleMatch(p.title, title, subtitle) ?? (isSubtitledNonFiction(p.title, p.extract!, title) ? ("base" as const) : null) }))
      .filter((x) => x.match)
      .sort((x, y) => (x.p.index ?? 99) - (y.p.index ?? 99));
    return (pages.find((x) => x.match === "full") ?? pages.find((x) => /\((.*novel|book)\)$/i.test(x.p.title)) ?? pages[0])?.p ?? null;
  };
  try {
    const who = checkable ? ` ${surname}` : "";
    const pick = (await search(`${base}${who} novel`)) ?? (await search(`${base}${who}`));
    return pick ? withText(pick.title) : null;
  } catch (e) {
    if (e instanceof WikiThrottled) throw e;
    return null;
  }
}

async function withText(title: string) {
  const text = await wikiFullText(title);
  return text ? { title, text } : null;
}

/** Primary authors of a work (drops illustrators/translators that search results mix in). */
export async function workAuthors(workKey: string): Promise<string[] | null> {
  const r = await fetch(`https://openlibrary.org${workKey}.json`, { headers: UA });
  if (!r.ok) return null;
  const w = (await r.json()) as { authors?: { author?: { key?: string } }[] };
  const keys = (w.authors ?? []).map((a) => a.author?.key).filter((k): k is string => !!k).slice(0, 3);
  const names = await Promise.all(
    keys.map(async (k) => {
      const a = await fetch(`https://openlibrary.org${k}.json`, { headers: UA }).catch(() => null);
      return a?.ok ? ((await a.json()) as { name?: string }).name : undefined;
    }),
  );
  const out = [...new Set(names.filter((n): n is string => !!n))];
  return out.length ? out : null;
}

export type CoverOption = { key: string; url: string; thumb: string; source: "apple" | "openlibrary" | "google"; olCoverId?: number; language?: string; label: string };

/** The US store also lists translations under the same title; their descriptions give them away. */
const EN_WORDS = new Set(["the", "and", "of", "to", "a", "in", "is", "his", "her", "that", "with", "for", "an", "from", "who", "this"]);
function looksEnglish(html?: string) {
  const words = (html ?? "").replace(/<[^>]+>/g, " ").toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 12) return true;
  return words.filter((w) => EN_WORDS.has(w)).length / words.length > 0.1;
}

/**
 * Apple Books (iTunes Search API) covers: publisher artwork, flat and high resolution, unlike Open Library
 * where many covers are photos of someone's copy. Only results whose title and author match the book.
 */
export async function appleCovers(args: { title: string; author?: string; isbn?: string }): Promise<CoverOption[]> {
  const norm = (x: string) => x.toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]/gu, "");
  // "The Will of the Many (Hierarchy Book 1)" / "Dune: A Novel" → the bare title; "Dune: House Atreides" stays distinct.
  const base = (t: string) => norm(t.replace(/\s*[([].*$/, "").replace(/\s*[:\-–]\s*a novel\s*$/i, ""));
  const want = base(args.title);
  const surname = args.author?.trim().split(/\s+/).pop()?.toLowerCase();
  const reject = /box ?set|collection|books? \d+\s*[-–]\s*\d+|summary|study guide|workbook|sampler|graphic novel/i;
  type R = { trackId: number; trackName?: string; artistName?: string; artworkUrl100?: string; releaseDate?: string; description?: string; userRatingCount?: number };
  const results: R[] = [];
  const get = async (url: string) => {
    const r = await fetch(url, { headers: UA, signal: T(10000) }).catch(() => null);
    if (r?.ok) results.push(...(((await r.json()) as { results?: R[] }).results ?? []));
  };
  if (args.isbn) await get(`https://itunes.apple.com/lookup?isbn=${encodeURIComponent(args.isbn)}`);
  await get(`https://itunes.apple.com/search?media=ebook&entity=ebook&limit=15&term=${encodeURIComponent(`${args.title} ${args.author ?? ""}`.trim())}`);
  const seen = new Set<number>();
  const out: CoverOption[] = [];
  // The store's main listing of a book has the most ratings; translations and odd re-listings have few.
  results.sort((a, b) => (b.userRatingCount ?? 0) - (a.userRatingCount ?? 0));
  for (const r of results) {
    if (!r.artworkUrl100 || !r.trackName || seen.has(r.trackId)) continue;
    seen.add(r.trackId);
    if (base(r.trackName) !== want || reject.test(r.trackName) || !looksEnglish(r.description)) continue;
    if (surname && !r.artistName?.toLowerCase().includes(surname)) continue;
    out.push({
      key: `apple:${r.trackId}`,
      url: r.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, "/800x1200bb.jpg"),
      thumb: r.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, "/200x300bb.jpg"),
      source: "apple",
      language: "English",
      label: ["Apple Books", r.releaseDate?.slice(0, 4)].filter(Boolean).join(" · "),
    });
  }
  return out.slice(0, 4);
}

const LANG: Record<string, string> = { eng: "English", spa: "Spanish", fre: "French", ger: "German", dut: "Dutch", ita: "Italian", por: "Portuguese", jpn: "Japanese", pol: "Polish", rus: "Russian", chi: "Chinese" };

/** Apple Books covers first, then covers from a work's editions (English first) plus Google Books thumbnails, for the cover picker. */
export async function coverOptions(args: { workKey?: string; title: string; author?: string; isbn?: string }): Promise<CoverOption[]> {
  const out: CoverOption[] = await appleCovers(args).catch(() => []);
  const seen = new Set<number>();
  if (args.workKey) {
    const r = await fetch(`https://openlibrary.org${args.workKey}/editions.json?limit=100`, { headers: UA, signal: T() }).catch(() => null);
    if (r?.ok) {
      const j = (await r.json()) as { entries?: { covers?: number[]; languages?: { key: string }[]; publishers?: string[]; publish_date?: string }[] };
      for (const e of j.entries ?? []) {
        const c = (e.covers ?? []).find((x) => x > 0);
        if (!c || seen.has(c)) continue;
        seen.add(c);
        const code = e.languages?.[0]?.key.split("/").pop();
        out.push({
          key: `ol:${c}`,
          olCoverId: c,
          url: `https://covers.openlibrary.org/b/id/${c}-L.jpg`,
          thumb: `https://covers.openlibrary.org/b/id/${c}-M.jpg`,
          source: "openlibrary",
          language: code ? (LANG[code] ?? code) : undefined,
          label: [e.publishers?.[0], e.publish_date].filter(Boolean).join(" · ") || "Open Library edition",
        });
      }
    }
  }
  const q = `intitle:${args.title}${args.author ? ` inauthor:${args.author}` : ""}`;
  const g = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=10${GKEY()}`, { headers: UA, signal: T() }).catch(() => null);
  if (g?.ok) {
    const j = (await g.json()) as { items?: { id: string; volumeInfo: { imageLinks?: { thumbnail?: string }; language?: string; publisher?: string; publishedDate?: string } }[] };
    for (const it of j.items ?? []) {
      const t = it.volumeInfo.imageLinks?.thumbnail;
      if (!t) continue;
      const code = it.volumeInfo.language;
      out.push({
        key: `g:${it.id}`,
        url: googleCover(t),
        thumb: googleCover(t),
        source: "google",
        language: code === "en" ? "English" : code,
        label: [it.volumeInfo.publisher, it.volumeInfo.publishedDate?.slice(0, 4)].filter(Boolean).join(" · ") || "Google Books",
      });
    }
  }
  return out.sort((a, b) => Number(b.language === "English") - Number(a.language === "English")).slice(0, 36);
}

/** Prefer a cover from an English edition when the work's default cover belongs to a translation. */
export async function englishCoverId(workKey: string, current?: number): Promise<number | undefined> {
  const r = await fetch(`https://openlibrary.org${workKey}/editions.json?limit=60`, { headers: UA });
  if (!r.ok) return current;
  const j = (await r.json()) as { entries?: { covers?: number[]; languages?: { key: string }[] }[] };
  const eds = (j.entries ?? []).filter((e) => (e.covers ?? []).some((c) => c > 0));
  const isEng = (e: { languages?: { key: string }[] }) => !e.languages?.length || e.languages.some((l) => l.key === "/languages/eng");
  const owner = eds.find((e) => current && e.covers!.includes(current));
  // Only swap when we can see the default cover belongs to a non-English edition.
  if (current && (!owner || isEng(owner))) return current;
  const eng = eds.find((e) => e.languages?.some((l) => l.key === "/languages/eng"));
  return eng?.covers?.find((c) => c > 0) ?? current;
}
