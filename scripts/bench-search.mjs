#!/usr/bin/env node
// Benchmarks book search the way the app calls the providers, before and after the search rework.
//
//   node scripts/bench-search.mjs [--runs 5] [--quality] [query ...]
//
// before: one Open Library request (limit 14, 15 s timeout) and one Google Books request; nothing is
//         shown until BOTH have settled, so first results = complete.
// after:  both providers in parallel, each shown as it lands. Open Library is asked again when it
//         fails or stays silent for 1.2 s. When its top hit doesn't match the query it gets two
//         follow-ups: a prefix wildcard (half-typed queries) and edition titles (translated works).
//         Mirrors olSearch/searchOpenLibrary in convex/sources.ts; keep the two in step.
//
// Google Books without an API key answers 429 almost immediately from most networks. Set
// GOOGLE_BOOKS_API_KEY to measure it; without it the numbers below are Open Library only and the
// script says so. Times are from this machine: the palette queries Open Library from the browser
// (comparable), the MCP tool and the fallback query it from Convex (not measured here).
//
// Needs Node 23.6+ (imports shared/search.ts directly).
import { isbnOf, matchScore, mergeHits } from "../shared/search.ts";

const UA = { "User-Agent": "shelf-bookshelf/1.0 (personal reading list)" };
const KEY = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${process.env.GOOGLE_BOOKS_API_KEY}` : "";
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, d) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : d);
const RUNS = opt("--runs", 5);
const given = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--runs");
const QUERIES = given.length
  ? given
  : ["piranesi", "the fifth season jemisin", "dune", "9781635575637", "foundation asimov", "name of the wind", "anathem", "gideon the nin", "children of tim", "a memory called emp"];

const olHit = (q) => (d) => {
  const edition = d.editions?.docs?.[0];
  const langs = edition?.language?.length ? edition.language : (d.language ?? []);
  const translated = !!edition?.title && matchScore(q, { title: edition.title, authors: [] }) > matchScore(q, { title: String(d.title), authors: [] });
  return {
    key: `ol:${d.key}`,
    title: translated ? edition.title.replace(/\s+/g, " ").trim() : String(d.title),
    subtitle: translated ? undefined : d.subtitle,
    authors: d.author_name ?? [],
    year: d.first_publish_year,
    olWorkKey: d.key,
    olCoverId: d.cover_i,
    coverUrl: d.cover_i ? `cover:${d.cover_i}` : undefined,
    language: langs.includes("eng") ? "English" : langs[0],
    subjects: [],
    source: "openlibrary",
  };
};

// ---- before -------------------------------------------------------------------------------------
async function olBefore(q) {
  const isbn = isbnOf(q);
  const param = isbn ? `isbn=${isbn}` : `q=${encodeURIComponent(q)}`;
  const fields = "key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median";
  const r = await fetch(`https://openlibrary.org/search.json?${param}&fields=${fields}&limit=14`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Open Library ${r.status}`);
  return (await r.json()).docs.map(olHit(""));
}
function mergeBefore(ol, g) {
  const id = (h) => (h.title + (h.authors[0] ?? "")).toLowerCase().replace(/\W/g, "");
  const seen = new Set(ol.map(id));
  return [...ol.filter((h) => h.olCoverId).slice(0, 10), ...g.filter((h) => !seen.has(id(h))).slice(0, 4), ...ol.filter((h) => !h.olCoverId).slice(0, 2)];
}

// ---- after --------------------------------------------------------------------------------------
const stats = { hedged: 0, hedgeWon: 0, retried: 0, followUps: 0, olRequests: 0 };
let followedUp = false;
const OL_FIELDS = "key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,language";
const OL_EDITIONS = ",editions,editions.title,editions.language&lang=en";
async function olSearch(q, param, o) {
  const url = `https://openlibrary.org/search.json?${param}&fields=${OL_FIELDS}${o.editions ? OL_EDITIONS : ""}&limit=${o.limit}`;
  const ctl = new AbortController();
  const timeout = setTimeout(() => ctl.abort(), o.ms);
  let hedge;
  const one = async (n) => {
    stats.olRequests++;
    const r = await fetch(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) throw new Error(`Open Library ${r.status}`);
    return { n, j: await r.json() };
  };
  try {
    const { n, j } = await new Promise((resolve, reject) => {
      const max = o.hedge ? 2 : 1;
      let started = 0;
      let pending = 0;
      const start = (why) => {
        if (started >= max) return;
        if (started === 1) stats[why]++;
        started++;
        pending++;
        one(started).then(resolve, (e) => {
          pending--;
          if (started < max && !ctl.signal.aborted) start("retried");
          else if (!pending) reject(e);
        });
      };
      start();
      hedge = setTimeout(() => start("hedged"), 1200);
    });
    if (n === 2) stats.hedgeWon++;
    return (j.docs ?? []).map(olHit(q));
  } finally {
    clearTimeout(timeout);
    clearTimeout(hedge);
    ctl.abort();
  }
}
async function olAfter(q) {
  const isbn = isbnOf(q);
  if (isbn) return (await olSearch(q, `isbn=${isbn}`, { limit: 5, ms: 6000, hedge: true })).map((h) => ({ ...h, isbn }));
  const plain = `q=${encodeURIComponent(q.trim())}`;
  const hits = await olSearch(q, plain, { limit: 10, ms: 6000, hedge: true });
  const full = (h) => matchScore(q, h) === 1;
  if (hits[0] && full(hits[0])) return hits;
  stats.followUps++;
  followedUp = true;
  const last = q.trim().split(/\s+/).pop() ?? "";
  const [editions, prefixed] = await Promise.all([
    olSearch(q, plain, { limit: 5, ms: 4000, editions: true }).catch(() => []),
    /^[\p{L}\p{N}]{2,}$/u.test(last) ? olSearch(q, `q=${encodeURIComponent(`${q.trim()}*`)}`, { limit: 10, ms: 4000 }).catch(() => []) : [],
  ]);
  const seen = new Set();
  const all = [...editions, ...prefixed, ...hits].filter((h) => !seen.has(h.key) && seen.add(h.key));
  const rank = (h) => (matchScore(q, { ...h, authors: [] }) === 1 ? 0 : full(h) ? 1 : 2);
  if (!all.some(full)) return hits;
  return all.map((h, i) => ({ h, i, r: rank(h) })).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.h);
}

// ---- shared -------------------------------------------------------------------------------------
async function google(q, ms) {
  const isbn = isbnOf(q);
  const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(isbn ? `isbn:${isbn}` : q)}&maxResults=10&printType=books${KEY}`, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`Google Books ${r.status}`);
  return ((await r.json()).items ?? []).map(({ id, volumeInfo: v }) => ({
    key: `g:${id}`,
    title: String(v.title),
    subtitle: v.subtitle,
    authors: v.authors ?? [],
    year: v.publishedDate ? parseInt(String(v.publishedDate).slice(0, 4)) || undefined : undefined,
    googleId: id,
    coverUrl: v.imageLinks?.thumbnail,
    language: v.language,
    subjects: [],
    source: "google",
  }));
}

/** Runs one search; `first` = ms until any result row could be painted, `done` = ms until both settled. */
async function run(q, mode) {
  followedUp = false;
  const t0 = performance.now();
  const at = () => performance.now() - t0;
  const timed = (p) => p.then((hits) => ({ hits, ms: at() }), (e) => ({ hits: [], ms: at(), error: e.message }));
  const [ol, g] = await Promise.all([timed(mode === "before" ? olBefore(q) : olAfter(q)), timed(google(q, mode === "before" ? 15000 : 8000))]);
  const done = Math.max(ol.ms, g.ms);
  const withHits = [ol, g].filter((p) => p.hits.length).map((p) => p.ms);
  const first = mode === "before" || !withHits.length ? done : Math.min(...withHits);
  const merged = mode === "before" ? mergeBefore(ol.hits, g.hits) : mergeHits(q, ol.hits, g.hits);
  return { first, done, ol, g, merged, followedUp };
}

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]) : NaN;
};
const row = (label, xs) => `${label.padEnd(30)} p50 ${String(pct(xs, 50)).padStart(6)} ms   p95 ${String(pct(xs, 95)).padStart(6)} ms   max ${String(Math.round(Math.max(...xs))).padStart(6)} ms`;

const out = { before: { first: [], done: [], ol: [], g: [], olErr: 0, gErr: 0 }, after: { first: [], done: [], ol: [], g: [], olOne: [], olMore: [], olErr: 0, gErr: 0 } };
const top = {};
console.log(`${QUERIES.length} queries × ${RUNS} runs, Google Books ${KEY ? "with API key" : "WITHOUT key (expect 429: numbers are Open Library only)"}\n`);
for (let i = 0; i < RUNS; i++) {
  for (const q of QUERIES) {
    // Alternate which variant goes first so neither always pays for a cold provider cache.
    for (const mode of i % 2 ? ["after", "before"] : ["before", "after"]) {
      const r = await run(q, mode);
      const o = out[mode];
      o.first.push(r.first);
      o.done.push(r.done);
      o.ol.push(r.ol.ms);
      o.g.push(r.g.ms);
      if (mode === "after") (r.followedUp ? o.olMore : o.olOne).push(r.ol.ms);
      if (r.ol.error) o.olErr++;
      if (r.g.error) o.gErr++;
      top[q] ??= {};
      top[q][mode] = r.merged;
      process.stdout.write(`run ${i + 1} ${mode.padEnd(6)} ${q.padEnd(26)} first ${String(Math.round(r.first)).padStart(6)}  done ${String(Math.round(r.done)).padStart(6)}  ol ${String(Math.round(r.ol.ms)).padStart(6)}${r.ol.error ? " ✗" : ""}  g ${String(Math.round(r.g.ms)).padStart(6)}${r.g.error ? ` ✗ ${r.g.error}` : ""}\n`);
    }
  }
}

console.log("");
for (const mode of ["before", "after"]) {
  const o = out[mode];
  console.log(`== ${mode} ==`);
  console.log(row("time to first results", o.first));
  console.log(row("time to complete", o.done));
  console.log(row("  Open Library alone", o.ol) + `   failed ${o.olErr}/${o.ol.length}`);
  if (o.olOne?.length) console.log(row("    top hit matched (1 req)", o.olOne) + `   n ${o.olOne.length}`);
  if (o.olMore?.length) console.log(row("    with follow-ups", o.olMore) + `   n ${o.olMore.length}`);
  console.log(row("  Google Books alone", o.g) + `   failed ${o.gErr}/${o.g.length}`);
}
console.log(`\nafter: ${stats.olRequests} Open Library requests; second request after 1.2 s silence ${stats.hedged}× (answered first ${stats.hedgeWon}×), after an error ${stats.retried}×; follow-ups (top hit did not match) ${stats.followUps}×`);

if (flag("--quality")) {
  console.log("\n== top results (last run) ==");
  const show = (hs) => hs.slice(0, 4).map((h) => `${h.source === "google" ? "G" : "OL"}${h.olCoverId || h.source === "google" ? "" : "(no cover)"} ${h.title} / ${h.authors[0] ?? "?"}${h.language ? ` [${h.language}]` : ""}`).join("  |  ");
  for (const q of QUERIES) console.log(`\n${q}\n  before: ${show(top[q].before)}\n  after:  ${show(top[q].after)}`);
}
