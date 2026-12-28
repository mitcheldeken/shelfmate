#!/usr/bin/env node
// Calibration. Compares the app's grades with blind rater expectations and suggests
// band cut-offs and baselines. It never writes to a deployment.
//   node scripts/calibrate.mjs dump <out.json> [--prod]       -> every scored book's consensus features
//   node scripts/calibrate.mjs report <ratings-input.json> <rater.json>... --books <dump.json>... [--golden docs/calibration/golden-set.json]
// ratings-input.json maps rater ids (B01…) to titles; rater files hold {ratings:[{id,profile,band,grade}]}.
import { readFileSync, writeFileSync } from "node:fs";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const fit = await jiti.import("../shared/fit.ts");
const cal = await jiti.import("../shared/calibration.ts");
const rubric = await jiti.import("../shared/rubric.ts");

const argv = process.argv.slice(2).filter((x) => x !== "--prod");
const [cmd, ...a] = argv;

const norm = (t) => t.toLowerCase().replace(/[:;(].*$/, "").replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]/gu, "");

if (cmd === "dump") {
  const { call } = await import("./shelf-mcp.mjs");
  const rows = await call("list_books", { include_scored: true });
  const out = [];
  for (const r of rows) {
    const b = await call("get_book", { book_id: r.bookId });
    out.push({ bookId: r.bookId, title: r.title, authors: r.authors, councilStatus: b.councilStatus, medium: b.medium ?? "fiction_book", judges: b.judges, features: b.features });
  }
  writeFileSync(a[0], JSON.stringify(out, null, 1));
  console.log(`wrote ${out.length} books to ${a[0]}`);
} else if (cmd === "report") {
  const flag = (name) => {
    const i = a.indexOf(name);
    if (i < 0) return [];
    const vals = [];
    for (let j = i + 1; j < a.length && !a[j].startsWith("--"); j++) vals.push(a[j]);
    return vals;
  };
  const positional = a.slice(0, a.findIndex((x) => x.startsWith("--")) < 0 ? a.length : a.findIndex((x) => x.startsWith("--")));
  const [inputFile, ...raterFiles] = positional;
  const input = JSON.parse(readFileSync(inputFile, "utf8"));
  const golden = JSON.parse(readFileSync(flag("--golden")[0] ?? "docs/calibration/golden-set.json", "utf8"));
  const books = flag("--books").flatMap((f) => JSON.parse(readFileSync(f, "utf8")));
  const byTitle = new Map(books.filter((b) => b.councilStatus === "scored").map((b) => [norm(b.title), b]));
  const raters = raterFiles.map((f) => JSON.parse(readFileSync(f, "utf8")));
  const profiles = golden.profiles;
  const goldenTitles = new Set([...golden.fiction, ...golden.nonfiction].map(([t]) => norm(t)));
  const prior = { ...fit.BAND_FLOOR };
  delete prior.Weak;

  const lines = [];
  const say = (s = "") => lines.push(s);
  say(`# Calibration report`);
  say(`Books with a council score: ${byTitle.size}. Raters: ${raters.map((r) => r.rater).join(", ")}.`);

  // Rows: one per (book, profile) with the app's grade and each rater's grade.
  const rows = [];
  for (const ib of input.books) {
    const b = byTitle.get(norm(ib.title));
    if (!b) continue;
    for (const [pid, profile] of Object.entries(profiles)) {
      const f = fit.computeFit(b.features, profile, b.medium);
      const rs = raters.map((r) => r.ratings.find((x) => x.id === ib.id && x.profile === pid)).filter(Boolean);
      if (!rs.length) continue;
      rows.push({ title: b.title, medium: b.medium, golden: goldenTitles.has(norm(ib.title)), pid, grade: f.grade, fit: f.fit, coverage: f.coverage, rs, features: b.features, profile });
    }
  }
  const graded = rows.filter((r) => r.grade !== null);
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
  const consensus = (r) => mean(r.rs.map((x) => x.grade));
  const consensusBand = (r) => cal.BANDS[Math.round(mean(r.rs.map((x) => cal.bandIndex(x.band))))];

  say(`\n## Do the raters agree with each other? (the ceiling)`);
  if (raters.length >= 2) {
    for (const pid of Object.keys(profiles)) {
      const rr = rows.filter((r) => r.pid === pid && r.rs.length >= 2);
      say(`- ${pid}: Spearman ${cal.spearman(rr.map((r) => r.rs[0].grade), rr.map((r) => r.rs[1].grade)).toFixed(2)} over ${rr.length} books; same band ${(100 * mean(rr.map((r) => (r.rs[0].band === r.rs[1].band ? 1 : 0)))).toFixed(0)}%`);
    }
  }

  say(`\n## Does the app order books like the raters?`);
  for (const scope of ["all", "golden", "shelf"]) {
    for (const pid of Object.keys(profiles)) {
      const rr = graded.filter((r) => r.pid === pid && (scope === "all" || (scope === "golden") === r.golden));
      if (rr.length < 4) continue;
      say(`- ${scope} · ${pid}: Spearman ${cal.spearman(rr.map((r) => r.fit), rr.map(consensus)).toFixed(2)} (n=${rr.length}); app grades ${Math.min(...rr.map((r) => r.grade))}–${Math.max(...rr.map((r) => r.grade))}, mean ${mean(rr.map((r) => r.grade)).toFixed(0)}; raters mean ${mean(rr.map(consensus)).toFixed(0)}`);
    }
  }

  say(`\n## Profile separation on the golden set`);
  for (const pid of Object.keys(profiles)) {
    const rr = graded.filter((r) => r.pid === pid && r.golden);
    say(`- ${pid}: app mean ${mean(rr.map((r) => r.grade)).toFixed(1)} vs raters ${mean(rr.map(consensus)).toFixed(1)}`);
  }

  say(`\n## Band cut-offs`);
  const pairs = graded.map((r) => ({ grade: r.grade, expected: consensusBand(r) }));
  const fitted = cal.fitFloors(pairs, prior);
  say(`- current ${JSON.stringify(prior)}: exact ${(100 * cal.exactAgreement(pairs, prior)).toFixed(0)}%, mean error ${cal.bandError(pairs, prior).toFixed(2)} bands`);
  say(`- fitted  ${JSON.stringify(fitted.floors)}: exact ${(100 * cal.exactAgreement(pairs, fitted.floors)).toFixed(0)}%, mean error ${fitted.error.toFixed(2)} bands`);
  // Leave-one-profile-out: are the fitted floors stable, or fitted to one profile?
  for (const pid of Object.keys(profiles)) {
    const train = graded.filter((r) => r.pid !== pid).map((r) => ({ grade: r.grade, expected: consensusBand(r) }));
    const test = graded.filter((r) => r.pid === pid).map((r) => ({ grade: r.grade, expected: consensusBand(r) }));
    const f = cal.fitFloors(train, prior).floors;
    say(`  - fitted without ${pid}: ${JSON.stringify(f)} → on ${pid}: exact ${(100 * cal.exactAgreement(test, f)).toFixed(0)}% (current ${(100 * cal.exactAgreement(test, prior)).toFixed(0)}%)`);
  }

  say(`\n## Baselines: what the judges actually give on the golden set`);
  for (const medium of ["fiction_book", "nonfiction_book"]) {
    const works = [...byTitle.values()].filter((b) => b.medium === medium && goldenTitles.has(norm(b.title))).map((b) => b.features);
    if (works.length < 4) continue;
    const med = cal.medianScores(works);
    const base = rubric.baselinesFor(medium);
    say(`\n${medium} (n=${works.length}): feature · current baseline → golden median`);
    for (const [id, cur] of Object.entries(base)) {
      const m = med[id];
      if (!m) continue;
      const flagMark = Math.abs(m.median - cur) >= 1 ? "  ← off by ≥1" : "";
      say(`- ${id}: ${cur} → ${m.median} (n=${m.n})${flagMark}`);
    }
  }

  say(`\n## Largest disagreements (app vs raters)`);
  const worst = [...graded].sort((x, y) => Math.abs(y.grade - consensus(y)) - Math.abs(x.grade - consensus(x))).slice(0, 15);
  for (const r of worst) say(`- ${r.title} · ${r.pid}: app ${r.grade}, raters ${r.rs.map((x) => x.grade).join("/")} (${r.rs.map((x) => x.band).join("/")})`);
  const unscored = rows.filter((r) => r.grade === null);
  if (unscored.length) say(`\nNo grade (coverage < ${fit.MIN_COVERAGE}): ${[...new Set(unscored.map((r) => r.title))].join(", ")}`);
  console.log(lines.join("\n"));
} else {
  console.log("usage: calibrate.mjs dump <out.json> [--prod] | report <input.json> <rater.json>... --books <dump.json>...");
}
