// What to read next, and how two books differ for the owner's profile.
// Everything here is read off the fit model in ./fit. Nothing is scored again and no number is made up:
// a figure shown as "points" is the share of the grade the model itself gives that feature.
import { MIN_COVERAGE, computeFit, hasProfile, profileWeights, type Contribution, type FeatureScore, type FitResult, type Profile, type Weight } from "./fit";
import { FEATURE_BY_ID } from "./rubric";

/** A feature as the council's enrichment stores it. */
export type NextFeature = {
  id: string;
  score: number | null;
  basis?: string;
  confidence?: string;
  evidence?: string;
  spoiler?: boolean;
  /** Highest minus lowest judge score. */
  spread?: number;
  votes?: (number | null)[];
  sourceIds?: string[];
};

/** What the fit model needs of one work: its scores, and its medium (which picks baselines and the features that apply). */
export type Work = { features: NextFeature[]; medium?: string };

/** The part of a shelf row this file reads. The app's `ShelfBook` fits it as is. */
export type NextBook = {
  _id: string;
  councilStatus: string;
  medium?: string;
  listIds?: string[];
  enrichment?: { features: NextFeature[]; tags: { id: string }[] } | null;
};

/** Judges this far apart on a feature count as split. The same line the score bar draws its "split" word at. */
export const SPLIT_SPREAD = 2;
/** Known share under which coverage is called out: halfway between the least a grade needs and everything. */
export const LOW_COVERAGE = (MIN_COVERAGE + 1) / 2;
/** Share of the known weight that rests on the judges' memory from which that is called out. */
export const MEMORY_SHARE = 0.5;

/** The profile's weights on the features the fit model counts for one medium. */
type Model = { profile: Profile; medium?: string; weights: Record<string, Weight> };

const fitOf = (features: NextFeature[], profile: Profile, medium?: string) => computeFit(features as FeatureScore[], profile, medium);

/**
 * The fit model's answer for one feature on its own. Its fit is that feature's share of the whole: the fit is
 * every contribution added up and divided by a total that does not depend on the scores, and a grade is 50 plus
 * a hundred times the fit. So a hundred times this is how many points the feature moves the grade, and the
 * points of all features added to 50 give the grade. It covers nothing when the model does not count the score.
 */
const alone = (f: NextFeature, m: Model) => fitOf([f], m.profile, m.medium);
const pointsOf = (f: NextFeature | undefined, m: Model) => (f ? alone(f, m).fit * 100 : 0);
const probe = (id: string, score: number): NextFeature => ({ id, score, basis: "pack", confidence: "high" });

function modelOf(profile: Profile, medium?: string): Model {
  const m: Model = { profile, medium, weights: {} };
  // Asked rather than assumed: a feature is weighed for this medium when the model counts a score for it.
  for (const [id, w] of Object.entries(profileWeights(profile))) if (alone(probe(id, 4), m).coverage > 0) m.weights[id] = w;
  return m;
}
const labelOf = (id: string) => FEATURE_BY_ID[id]?.label ?? id;
/** Profile components a feature matters to, as the book sheet names them. */
const sourcesOf = (w: Weight) => [...new Set(w.from.filter((x) => x.strength > 0).map((x) => x.card))];
/** The judges' evidence line, unless they marked it a spoiler: the shelf is a wishlist of unread books. */
const evidenceOf = (f: NextFeature | undefined) => (f?.evidence && !f.spoiler ? f.evidence : undefined);

export type Reason = {
  feature: string;
  label: string;
  score: number;
  /** How much the profile cares, -3 (avoids) to +3 (seeks). */
  weight: number;
  /** How far this feature moves the grade. All features' points added to 50 give the grade. */
  points: number;
  evidence?: string;
  basis?: string;
  sources: string[];
};

export type Gap =
  /** Less than `LOW_COVERAGE` of what the profile weighs is known. */
  | { kind: "coverage"; known: number; graded: boolean }
  /** The heaviest feature the judges found no evidence for, with the range it could move the grade over. */
  | { kind: "unknown"; feature: string; label: string; weight: number; swing: [number, number] }
  /** The heaviest weighted feature the judges disagreed on; the grade uses their median. */
  | { kind: "split"; feature: string; label: string; weight: number; score: number; spread: number; votes: number[]; more: number }
  /** How much of the known weight rests on what the judges remembered instead of on the evidence pack. */
  | { kind: "memory"; share: number };

export type Assessment = {
  fit: FitResult;
  /** The top "for" reason, if any. */
  strongest: Reason | null;
  /** The largest "against" reason, if any. */
  reservation: Reason | null;
  /** Graphic harm above the owner's tolerance. A reservation of its own; it never moves the grade. */
  harmFlag: boolean;
  /** Evidence gaps, in a fixed order: coverage, unknown, split, memory. Each one lowers confidence in the grade. */
  gaps: Gap[];
};

function reason(c: Contribution | undefined, features: NextFeature[], m: Model): Reason | null {
  if (!c || c.score === null) return null;
  const f = features.find((x) => x.id === c.feature);
  return {
    feature: c.feature,
    label: c.label,
    score: c.score,
    weight: c.weight,
    points: pointsOf(f, m),
    evidence: evidenceOf(f),
    basis: c.basis,
    sources: c.sources,
  };
}

/** What the grade would gain or lose if this one feature were known, at each end of the 0–4 scale. */
function swingOf(feature: string, m: Model): [number, number] {
  const ends = [pointsOf(probe(feature, 0), m), pointsOf(probe(feature, 4), m)];
  return [Math.min(...ends), Math.max(...ends)];
}

function gapsOf(features: NextFeature[], fit: FitResult, m: Model): Gap[] {
  const gaps: Gap[] = [];
  if (fit.coverage < LOW_COVERAGE) gaps.push({ kind: "coverage", known: Math.round(fit.coverage * 100), graded: fit.grade !== null });

  // `fit.unknown` is sorted heaviest first. An unknown that cannot move the grade by a whole point is not a gap.
  const u = fit.unknown[0];
  if (u) {
    const swing = swingOf(u.feature, m);
    if (Math.max(Math.abs(swing[0]), Math.abs(swing[1])) >= 1) gaps.push({ kind: "unknown", feature: u.feature, label: u.label, weight: u.weight, swing });
  }

  const splits = features
    .filter((f) => m.weights[f.id] && f.score !== null && (f.spread ?? 0) >= SPLIT_SPREAD)
    .sort((a, b) => Math.abs(m.weights[b.id].weight) - Math.abs(m.weights[a.id].weight));
  const s = splits[0];
  if (s)
    gaps.push({
      kind: "split",
      feature: s.id,
      label: labelOf(s.id),
      weight: m.weights[s.id].weight,
      score: s.score!,
      spread: s.spread!,
      votes: (s.votes ?? []).filter((v): v is number => v !== null).sort((a, b) => a - b),
      more: splits.length - 1,
    });

  // The model's own coverage of the memory-based features alone, as a share of everything it knows.
  if (fit.coverage > 0) {
    const share = fitOf(features.filter((f) => f.basis === "memory"), m.profile, m.medium).coverage / fit.coverage;
    if (share >= MEMORY_SHARE) gaps.push({ kind: "memory", share: Math.min(1, share) });
  }
  return gaps;
}

function assessWith(features: NextFeature[], m: Model, fit = fitOf(features, m.profile, m.medium)): Assessment {
  return {
    fit,
    strongest: reason(fit.pros[0], features, m),
    reservation: reason(fit.cons[0], features, m),
    harmFlag: fit.harmFlag,
    gaps: gapsOf(features, fit, m),
  };
}

/** One book for this profile: its fit, the strongest reason, the main reservation and the evidence gaps. */
export function assess(work: Work, profile: Profile): Assessment {
  return assessWith(work.features, modelOf(profile, work.medium));
}

export type Shortlisted<B> = Assessment & { book: B; rank: number; grade: number };

/**
 * The order of the shortlist: books the council scored that have a grade, best grade first, raw fit breaking
 * ties. Gaps do not move a book down; they are shown beside the grade they weaken.
 */
export function ranked<B extends NextBook>(books: B[], profile: Profile | null | undefined, listId?: string) {
  if (!hasProfile(profile)) return { rows: [] as { book: B; fit: FitResult }[], ungraded: 0, waiting: 0 };
  const pool = listId ? books.filter((b) => b.listIds?.includes(listId)) : books;
  const scored = pool.filter((b) => b.councilStatus === "scored" && b.enrichment);
  const rows = scored.map((book) => ({ book, fit: fitOf(book.enrichment!.features, profile, book.medium) })).filter((x) => x.fit.grade !== null);
  rows.sort((x, y) => y.fit.grade! - x.fit.grade! || y.fit.fit - x.fit.fit);
  return {
    rows,
    /** Scored, but with too little known for a grade. */
    ungraded: scored.length - rows.length,
    /** Not scored by the council yet. */
    waiting: pool.length - scored.length,
  };
}

/** The books to read next, each with its strongest reason, main reservation and evidence gaps. */
export function shortlist<B extends NextBook>(books: B[], profile: Profile | null | undefined, opts: { listId?: string; limit?: number } = {}) {
  const { rows, ungraded, waiting } = ranked(books, profile, opts.listId);
  const models = new Map<string | undefined, Model>();
  const modelFor = (medium?: string) => models.get(medium) ?? models.set(medium, modelOf(profile as Profile, medium)).get(medium)!;
  const top = opts.limit ? rows.slice(0, opts.limit) : rows;
  return {
    entries: top.map(({ book, fit }, i): Shortlisted<B> => ({ book, rank: i + 1, grade: fit.grade!, ...assessWith(book.enrichment!.features, modelFor(book.medium), fit) })),
    /** Every book that qualifies, before `limit`. */
    total: rows.length,
    ungraded,
    waiting,
  };
}

export type Side = {
  /** False when this feature is not part of this book's rubric (a non-fiction feature on a novel). */
  applies: boolean;
  /** The judges' score, or null when the model treats it as unknown. */
  score: number | null;
  /** Points this feature moves this book's grade; 0 when unknown. */
  points: number;
  evidence?: string;
  basis?: string;
  spread?: number;
};

export type FeatureDiff = {
  feature: string;
  label: string;
  weight: number;
  sources: string[];
  a: Side;
  b: Side;
  /** a's points minus b's: positive favours a. */
  diff: number;
};

function sideOf(work: Work, id: string, m: Model): Side {
  if (!m.weights[id]) return { applies: false, score: null, points: 0 };
  const f = work.features.find((x) => x.id === id);
  const one = f ? alone(f, m) : null;
  const known = !!one && one.coverage > 0;
  return { applies: true, score: known ? f!.score : null, points: known ? one.fit * 100 : 0, evidence: evidenceOf(f), basis: f?.basis, spread: f?.spread };
}

/**
 * Every feature the profile weighs, with what it contributes to each book's grade, largest difference first.
 * The differences add up to the difference between the two fits (the grades themselves are rounded and capped).
 */
export function diffFeatures(a: Work, b: Work, profile: Profile): FeatureDiff[] {
  const ma = modelOf(profile, a.medium);
  const mb = modelOf(profile, b.medium);
  return Object.values({ ...mb.weights, ...ma.weights })
    .map((w) => {
      const sa = sideOf(a, w.feature, ma);
      const sb = sideOf(b, w.feature, mb);
      return { feature: w.feature, label: labelOf(w.feature), weight: w.weight, sources: sourcesOf(w), a: sa, b: sb, diff: sa.points - sb.points };
    })
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff) || Math.abs(y.weight) - Math.abs(x.weight));
}

/** Tags two books share and the ones only one of them has, in the first book's order. */
export function diffTags(a: { id: string }[], b: { id: string }[]) {
  const ia = [...new Set(a.map((t) => t.id))];
  const ib = [...new Set(b.map((t) => t.id))];
  return { common: ia.filter((t) => ib.includes(t)), onlyA: ia.filter((t) => !ib.includes(t)), onlyB: ib.filter((t) => !ia.includes(t)) };
}

/** Points as shown: whole, signed, with a real minus. */
export function signed(points: number): string {
  const r = Math.round(points);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "0";
}

const lower = (label: string) => label.toLowerCase();
const list = (xs: (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** How the favoured book differs on a feature: it has more of something sought, or less of something avoided. */
function lean(d: FeatureDiff, favours: "a" | "b"): { how: "more" | "less" | null; label: string } {
  const mine = d[favours].score;
  const theirs = d[favours === "a" ? "b" : "a"].score;
  const how = mine === null || theirs === null || mine === theirs ? null : mine > theirs ? "more" : "less";
  return { how, label: lower(d.label) };
}

/**
 * The comparison in one plain sentence, from a fixed template: who grades higher, the two features that
 * account for most of it, and the one where the other book does better. Differences under a whole point are left out.
 */
export function verdict(a: { title: string; grade: number | null }, b: { title: string; grade: number | null }, diffs: FeatureDiff[]): string {
  if (a.grade === null && b.grade === null) return "Too little is known about either book to grade it.";
  if (a.grade === null || b.grade === null) {
    const [has, lacks] = a.grade !== null ? [a, b] : [b, a];
    return `Only ${has.title} has a grade (${has.grade}); too little is known about ${lacks.title} to grade it.`;
  }
  const real = diffs.filter((d) => Math.abs(Math.round(d.diff)) >= 1);
  const forA = real.filter((d) => d.diff > 0);
  const forB = real.filter((d) => d.diff < 0);
  const say = (d: FeatureDiff, side: "a" | "b") => {
    const l = lean(d, side);
    return l.how ? `${l.how} ${l.label}` : l.label;
  };
  const has = (who: string, d: FeatureDiff, side: "a" | "b") => {
    const l = lean(d, side);
    return l.how ? `${who} has ${l.how} ${l.label}` : `${who} does better on ${l.label}`;
  };

  if (a.grade === b.grade) {
    if (!forA.length && !forB.length) return `Both grade ${a.grade}, and nothing you weigh sets them apart.`;
    const parts = [forA[0] && has(a.title, forA[0], "a"), forB[0] && has(b.title, forB[0], "b")].filter(Boolean);
    return `Both grade ${a.grade}: ${parts.join(", while ")}.`;
  }
  const aLeads = a.grade > b.grade;
  const [lead, trail] = aLeads ? [a, b] : [b, a];
  const [side, other] = aLeads ? (["a", "b"] as const) : (["b", "a"] as const);
  const mine = aLeads ? forA : forB;
  const theirs = aLeads ? forB : forA;
  const why = mine.length ? `mainly for ${list(mine.slice(0, 2).map((d) => say(d, side)))}` : "by small margins on many features";
  const but = theirs[0] ? `, while ${has(trail.title, theirs[0], other)}` : "";
  return `${lead.title} fits you better, ${lead.grade} against ${trail.grade}, ${why}${but}.`;
}

/** One gap in a plain sentence. */
export function describeGap(g: Gap): string {
  switch (g.kind) {
    case "coverage":
      return `Only ${g.known}% of what matters to you is known${g.graded ? "" : ", too little for a grade"}.`;
    case "unknown":
      return `No evidence on ${lower(g.label)}. Known, it could move the grade by anything from ${signed(g.swing[0])} to ${signed(g.swing[1])}.`;
    case "split": {
      const votes = g.votes.length > 1 ? ` (they scored it ${list(g.votes)}; the grade uses ${g.score})` : "";
      const more = g.more ? ` and on ${g.more} more feature${g.more === 1 ? "" : "s"}` : "";
      return `The judges split on ${lower(g.label)}${votes}${more}.`;
    }
    case "memory":
      return g.share >= 1
        ? "Scored from the judges' memory alone, not from sources."
        : `${Math.round(g.share * 100)}% of what is known comes from the judges' memory, not from sources.`;
  }
}

/** What the gaps mean for the grade, said once per book. */
export function confidenceNote(a: Pick<Assessment, "gaps" | "fit">): string {
  const n = a.gaps.length;
  if (n === 0) return `None found: ${Math.round(a.fit.coverage * 100)}% of what matters to you is known and the judges agree on it.`;
  if (a.fit.grade === null) return "There is no grade to lean on yet.";
  return n === 1 ? "One gap, so trust the grade a little less." : `${n} gaps, so trust the grade less than the number suggests.`;
}
