import { describe, expect, it } from "vitest";
import { bandOf, computeFit, type FeatureScore, type Profile } from "./fit";
import * as next from "./next";
import { LOW_COVERAGE, confidenceNote, describeGap, diffTags, shortlist, signed, verdict, type NextBook, type NextFeature } from "./next";
import { BASELINES, CORE_FEATURES } from "./rubric";

const PROFILE: Profile = { mbti: "ESFJ", enneagram: 2, wing: 1 };

/** Every core feature at its baseline (a book the profile is neutral on), with the given scores and extras on top. */
const features = (scores: Record<string, number | null> = {}, extra: Record<string, Partial<NextFeature>> = {}): NextFeature[] =>
  CORE_FEATURES.map((f) => ({
    id: f.id,
    score: f.id in scores ? scores[f.id] : BASELINES[f.id],
    basis: "pack",
    confidence: "high",
    evidence: `evidence for ${f.id}`,
    sourceIds: ["S1"],
    ...extra[f.id],
  }));
const book = (id: string, fs: NextFeature[] | null, extra: Partial<NextBook> = {}): NextBook & { title: string } => ({
  _id: id,
  title: id,
  councilStatus: "scored",
  listIds: [],
  enrichment: fs && { features: fs, tags: [] },
  ...extra,
});
const fit = (fs: NextFeature[], p = PROFILE) => computeFit(fs as FeatureScore[], p);
const assess = (features: NextFeature[], p: Profile) => next.assess({ features }, p);
const diffFeatures = (a: NextFeature[], b: NextFeature[], p: Profile) => next.diffFeatures({ features: a }, { features: b }, p);

const STRONG = features({ warmth: 4, collective: 4, emotional_intensity: 3, romance: 0 });
const GOOD = features({ warmth: 3, collective: 3 });
const WEAK = features({ warmth: 0, collective: 0, romance: 4, bleakness: 4 });

describe("shortlist", () => {
  const books = [
    book("weak", WEAK),
    book("good", GOOD, { listIds: ["L1"] }),
    book("awaiting", null, { councilStatus: "awaiting" }),
    book("partial", STRONG, { councilStatus: "partial" }),
    book("strong", STRONG, { listIds: ["L1"] }),
    book("thin", features({}, Object.fromEntries(CORE_FEATURES.map((f) => [f.id, { score: null }]))), { listIds: ["L1"] }),
  ];

  it("keeps only books the council scored that have a grade, best grade first", () => {
    const s = shortlist(books, PROFILE);
    expect(s.entries.map((e) => e.book._id)).toEqual(["strong", "good", "weak"]);
    expect(s.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(s.entries.map((e) => e.grade)).toEqual([fit(STRONG).grade, fit(GOOD).grade, fit(WEAK).grade]);
    expect(s).toMatchObject({ total: 3, ungraded: 1, waiting: 2 });
  });

  it("names each grade's band with the model's own bandOf", () => {
    for (const e of shortlist(books, PROFILE).entries) expect(e.fit.band).toBe(bandOf(e.grade));
  });

  it("breaks a tie on the grade with the raw fit", () => {
    // Two books a hair apart: the same whole grade, a different fit underneath.
    const a = features({ warmth: 3 });
    const nudge = CORE_FEATURES.map((f) => f.id).find((id) => {
      const n = fit(features({ warmth: 3, [id]: BASELINES[id] + 0.5 }));
      return id !== "warmth" && n.grade === fit(a).grade && n.fit !== fit(a).fit;
    })!;
    const b = features({ warmth: 3, [nudge]: BASELINES[nudge] + 0.5 });
    const higher = fit(a).fit > fit(b).fit ? "a" : "b";
    expect(shortlist([book("a", a), book("b", b)], PROFILE).entries[0].book._id).toBe(higher);
    expect(shortlist([book("b", b), book("a", a)], PROFILE).entries[0].book._id).toBe(higher);
  });

  it("filters by list and cuts to a limit, still counting everything that qualifies", () => {
    const inList = shortlist(books, PROFILE, { listId: "L1" });
    expect(inList.entries.map((e) => e.book._id)).toEqual(["strong", "good"]);
    expect(inList).toMatchObject({ total: 2, ungraded: 1, waiting: 0 });
    const top = shortlist(books, PROFILE, { limit: 1 });
    expect(top.entries.map((e) => e.book._id)).toEqual(["strong"]);
    expect(top.total).toBe(3);
  });

  it("is empty without a profile", () => {
    expect(shortlist(books, {}).entries).toEqual([]);
    expect(shortlist(books, undefined).total).toBe(0);
  });
});

describe("assess", () => {
  it("gives the top pro as the strongest reason and the largest con as the reservation", () => {
    const a = assess(STRONG, PROFILE);
    const f = fit(STRONG);
    expect(a.strongest).toMatchObject({ feature: f.pros[0].feature, score: f.pros[0].score, evidence: `evidence for ${f.pros[0].feature}` });
    expect(a.strongest!.points).toBeGreaterThan(0);
    const w = assess(WEAK, PROFILE);
    expect(w.reservation!.feature).toBe(fit(WEAK).cons[0].feature);
    expect(w.reservation!.points).toBeLessThan(0);
    expect(assess(features(), PROFILE)).toMatchObject({ strongest: null, reservation: null });
  });

  it("states points that add up to the grade: 50 plus every feature's points", () => {
    for (const fs of [STRONG, GOOD, WEAK]) {
      const total = diffFeatures(fs, [], PROFILE).reduce((s, d) => s + d.a.points, 0);
      expect(50 + total).toBeCloseTo(50 + 100 * fit(fs).fit, 8);
      expect(Math.round(50 + total)).toBe(fit(fs).grade);
      // The reason's points are the same figure the comparison uses for that feature.
      const a = assess(fs, PROFILE);
      for (const r of [a.strongest, a.reservation]) {
        if (r) expect(r.points).toBeCloseTo(diffFeatures(fs, [], PROFILE).find((d) => d.feature === r.feature)!.a.points, 8);
      }
    }
  });

  it("withholds evidence the judges marked as a spoiler", () => {
    const top = fit(STRONG).pros[0].feature;
    const a = assess(features({ warmth: 4, collective: 4, emotional_intensity: 3, romance: 0 }, { [top]: { spoiler: true } }), PROFILE);
    expect(a.strongest!.feature).toBe(top);
    expect(a.strongest!.evidence).toBeUndefined();
  });

  it("carries the harm flag without letting it move the grade", () => {
    const harsh = features({ warmth: 4, collective: 4, emotional_intensity: 3, romance: 0, graphic_harm: 4 });
    const a = assess(harsh, { ...PROFILE, harmTolerance: 2 });
    expect(a.harmFlag).toBe(true);
    expect(a.fit.grade).toBe(fit(STRONG).grade);
    expect(assess(harsh, { ...PROFILE, harmTolerance: 4 }).harmFlag).toBe(false);
  });
});

describe("evidence gaps", () => {
  const kinds = (fs: NextFeature[], p = PROFILE) => assess(fs, p).gaps.map((g) => g.kind);

  it("finds none in a fully known, agreed, source-based book", () => {
    const a = assess(STRONG, PROFILE);
    expect(a.gaps).toEqual([]);
    expect(confidenceNote(a)).toBe("None found: 100% of what matters to you is known and the judges agree on it.");
  });

  it("names the heaviest unknown and the range it could move the grade over", () => {
    const a = assess(features({ warmth: null, humor: null }), PROFILE);
    const gap = a.gaps.find((g) => g.kind === "unknown");
    const heaviest = fit(features({ warmth: null, humor: null })).unknown[0].feature;
    expect(gap).toMatchObject({ kind: "unknown", feature: heaviest });
    if (gap?.kind !== "unknown") throw new Error("no unknown gap");
    // The range is exactly what the model does when that score comes in at either end of the scale.
    const base = fit(features({ warmth: null, humor: null })).fit;
    const ends = [0, 4].map((s) => 100 * (fit(features({ humor: null, [heaviest]: s })).fit - base));
    expect(gap.swing[0]).toBeCloseTo(Math.min(...ends), 8);
    expect(gap.swing[1]).toBeCloseTo(Math.max(...ends), 8);
    expect(describeGap(gap)).toMatch(/^No evidence on \w.* from [−+]?\d+ to \+\d+\.$/);
  });

  it("treats a low-confidence score as unknown, the way the model does", () => {
    const fs = features({ warmth: 4 }, { warmth: { confidence: "low" } });
    expect(assess(fs, PROFILE).gaps).toContainEqual(expect.objectContaining({ kind: "unknown", feature: "warmth" }));
  });

  it("calls out low coverage below the halfway line between a grade's minimum and everything", () => {
    // Blank out features, lightest first, until coverage drops under the line.
    const order = [...fit(features()).unknown, ...Object.keys(BASELINES)].map((x) => (typeof x === "string" ? x : x.feature));
    const blank: Record<string, null> = {};
    for (const id of order) {
      blank[id] = null;
      const f = fit(features(blank));
      if (f.coverage < LOW_COVERAGE && f.grade !== null) break;
    }
    const f = fit(features(blank));
    expect(f.coverage).toBeLessThan(LOW_COVERAGE);
    expect(f.grade).not.toBeNull();
    const a = assess(features(blank), PROFILE);
    expect(a.gaps[0]).toEqual({ kind: "coverage", known: Math.round(f.coverage * 100), graded: true });
    expect(describeGap(a.gaps[0])).toBe(`Only ${Math.round(f.coverage * 100)}% of what matters to you is known.`);
    expect(kinds(features({ humor: null }))).not.toContain("coverage");
  });

  it("flags a judge split only on a feature the profile weighs, heaviest first", () => {
    expect(kinds(features({}, { graphic_harm: { spread: 3, votes: [1, 4] } }))).toEqual([]); // the gate carries no weight
    expect(kinds(features({}, { warmth: { spread: 1, votes: [2, 3] } }))).toEqual([]);
    const a = assess(features({ warmth: 2.5 }, { warmth: { spread: 3, votes: [4, 1] }, humor: { spread: 2, votes: [0, 2] } }), PROFILE);
    expect(a.gaps).toEqual([expect.objectContaining({ kind: "split", feature: "warmth", votes: [1, 4], score: 2.5, more: 1 })]);
    expect(describeGap(a.gaps[0])).toBe("The judges split on warmth (they scored it 1 and 4; the grade uses 2.5) and on 1 more feature.");
  });

  it("flags scores that rest on the judges' memory, by share of the known weight", () => {
    const all = Object.fromEntries(CORE_FEATURES.map((f) => [f.id, { basis: "memory" }]));
    const only = assess(features({ warmth: 4 }, all), PROFILE).gaps;
    expect(only).toEqual([{ kind: "memory", share: 1 }]);
    expect(describeGap(only[0])).toBe("Scored from the judges' memory alone, not from sources.");
    expect(kinds(features({ warmth: 4 }, { humor: { basis: "memory" } }))).toEqual([]);
  });

  it("says plainly that gaps lower confidence", () => {
    const one = assess(features({ warmth: 2.5 }, { warmth: { spread: 3, votes: [4, 1] } }), PROFILE);
    expect(confidenceNote(one)).toBe("One gap, so trust the grade a little less.");
    const all = Object.fromEntries(CORE_FEATURES.map((f) => [f.id, { basis: "memory" }]));
    const two = assess(features({ warmth: 2.5 }, { ...all, warmth: { basis: "memory", spread: 3, votes: [4, 1] } }), PROFILE);
    expect(two.gaps.map((g) => g.kind)).toEqual(["split", "memory"]);
    expect(confidenceNote(two)).toBe("2 gaps, so trust the grade less than the number suggests.");
  });
});

describe("diffFeatures", () => {
  it("sorts by the absolute difference in contribution, and the differences add up to the fit difference", () => {
    const d = diffFeatures(STRONG, WEAK, PROFILE);
    const abs = d.map((x) => Math.abs(x.diff));
    expect(abs).toEqual([...abs].sort((x, y) => y - x));
    expect(d.reduce((s, x) => s + x.diff, 0)).toBeCloseTo(100 * (fit(STRONG).fit - fit(WEAK).fit), 8);
    expect(d[0].diff).toBeGreaterThan(0);
    expect(d[0].a).toMatchObject({ score: STRONG.find((f) => f.id === d[0].feature)!.score, evidence: `evidence for ${d[0].feature}` });
    // Flipping the books flips the sign and nothing else.
    expect(diffFeatures(WEAK, STRONG, PROFILE).map((x) => [x.feature, 0 - x.diff])).toEqual(d.map((x) => [x.feature, x.diff + 0]));
  });

  it("covers only what the profile weighs, never the harm gate", () => {
    const ids = diffFeatures(STRONG, WEAK, PROFILE).map((d) => d.feature);
    expect(ids).not.toContain("graphic_harm");
    expect(ids.length).toBeGreaterThan(5);
  });

  it("shows an unknown side as unknown, contributing nothing", () => {
    const d = diffFeatures(features({ warmth: 4 }), features({ warmth: null }), PROFILE).find((x) => x.feature === "warmth")!;
    expect(d.b).toMatchObject({ score: null, points: 0 });
    expect(d.diff).toBeCloseTo(d.a.points, 10);
    const low = diffFeatures(features({ warmth: 4 }, { warmth: { confidence: "low" } }), features(), PROFILE).find((x) => x.feature === "warmth")!;
    expect(low.a).toMatchObject({ score: null, points: 0 });
  });

  it("keeps the judges' spread and basis, and hides spoiler evidence", () => {
    const d = diffFeatures(features({ warmth: 4 }, { warmth: { spread: 2, basis: "memory", spoiler: true } }), features(), PROFILE).find((x) => x.feature === "warmth")!;
    expect(d.a).toMatchObject({ spread: 2, basis: "memory" });
    expect(d.a.evidence).toBeUndefined();
    expect(d.b.evidence).toBe("evidence for warmth");
  });
});

describe("across media", () => {
  it("leaves a feature out of a book whose rubric does not have it", () => {
    const novel = { features: STRONG };
    const essay = { features: STRONG, medium: "nonfiction_book" };
    const d = next.diffFeatures(novel, essay, PROFILE);
    for (const x of d) expect(x.a.applies || x.b.applies).toBe(true);
    for (const x of d.filter((y) => !y.a.applies)) expect(x.a).toMatchObject({ score: null, points: 0 });
    // Each side is still measured by its own medium's model, so the differences add up to the fit difference.
    const gap = 100 * (computeFit(STRONG as FeatureScore[], PROFILE).fit - computeFit(STRONG as FeatureScore[], PROFILE, "nonfiction_book").fit);
    expect(d.reduce((s, x) => s + x.diff, 0)).toBeCloseTo(gap, 8);
    expect(next.assess(essay, PROFILE).fit.grade).toBe(computeFit(STRONG as FeatureScore[], PROFILE, "nonfiction_book").grade);
  });
});

describe("diffTags", () => {
  it("splits tags into shared and unique", () => {
    const t = (...ids: string[]) => ids.map((id) => ({ id }));
    expect(diffTags(t("a", "b", "c"), t("c", "d", "a"))).toEqual({ common: ["a", "c"], onlyA: ["b"], onlyB: ["d"] });
    expect(diffTags([], t("x"))).toEqual({ common: [], onlyA: [], onlyB: ["x"] });
  });
});

describe("verdict", () => {
  const A = { title: "Hearth", grade: fit(STRONG).grade };
  const B = { title: "Formula", grade: fit(WEAK).grade };

  it("names the higher grade and the features behind most of the difference", () => {
    const d = diffFeatures(STRONG, WEAK, PROFILE);
    const top = d.filter((x) => x.diff > 0).slice(0, 2).map((x) => x.label.toLowerCase());
    const v = verdict(A, B, d);
    expect(v.startsWith(`Hearth fits you better, ${A.grade} against ${B.grade}, mainly for `)).toBe(true);
    for (const label of top) expect(v).toContain(label);
    expect(v.endsWith(".")).toBe(true);
    // The same sentence whichever side the better book is on.
    expect(verdict(B, A, diffFeatures(WEAK, STRONG, PROFILE))).toBe(v);
  });

  it("says more or less by which way the profile leans", () => {
    const p: Profile = { mbti: "ESFJ", overrides: { warmth: 2, romance: -2 } };
    const a = features({ warmth: 4, romance: 0 });
    const b = features({ warmth: 1, romance: 4 });
    const v = verdict({ title: "A", grade: fit(a, p).grade }, { title: "B", grade: fit(b, p).grade }, diffFeatures(a, b, p));
    expect(v).toContain("more warmth");
    expect(v).toContain("less romance");
  });

  it("adds where the other book does better", () => {
    const a = features({ warmth: 4, collective: 4, humor: 0 });
    const b = features({ warmth: 1, collective: 1, humor: 4 });
    const d = diffFeatures(a, b, PROFILE);
    const back = d.find((x) => x.diff <= -1);
    const v = verdict({ title: "A", grade: fit(a).grade }, { title: "B", grade: fit(b).grade }, d);
    if (back) expect(v).toMatch(new RegExp(`, while B (has (more|less)|does better on) ${back.label.toLowerCase()}\\.$`));
    else expect(v).not.toContain("while");
  });

  it("handles equal and missing grades", () => {
    expect(verdict({ title: "A", grade: 61 }, { title: "B", grade: 61 }, diffFeatures(GOOD, GOOD, PROFILE))).toBe("Both grade 61, and nothing you weigh sets them apart.");
    expect(verdict({ title: "A", grade: 70 }, { title: "B", grade: null }, [])).toBe("Only A has a grade (70); too little is known about B to grade it.");
    expect(verdict({ title: "A", grade: null }, { title: "B", grade: 70 }, [])).toBe("Only B has a grade (70); too little is known about A to grade it.");
    expect(verdict({ title: "A", grade: null }, { title: "B", grade: null }, [])).toBe("Too little is known about either book to grade it.");
  });
});

describe("signed", () => {
  it("writes whole signed points", () => {
    expect([signed(8.6), signed(-3.5), signed(-3.6), signed(0.4), signed(-0.4)]).toEqual(["+9", "−3", "−4", "0", "0"]);
  });
});
