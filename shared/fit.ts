// Transparent fit model. Spec: docs/personality-fit-judge-spec.md §6.
import { baselinesFor, FEATURE_BY_ID, featureIdsFor } from "./rubric";
import { BIG_FIVE_CARDS, CARD_BY_ID, ENNEAGRAM_CARDS, FUNCTION_CARDS, INSTINCT_CARDS, type Card } from "./cards";

export type Profile = {
  mbti?: string; // e.g. "ESFJ"
  enneagram?: number; // core 1-9
  wing?: number;
  tritype?: number[]; // other fixes, e.g. [7, 8] (core excluded)
  instincts?: string[]; // stacking, e.g. ["so", "sx", "sp"]
  bigFive?: Partial<Record<"O" | "C" | "E" | "A" | "N", number>>; // 0-100
  overrides?: Record<string, number>; // direct preference per feature, -2..+2
  harmTolerance?: number; // 0-4, graphic_harm above this is flagged
};

export type FeatureScore = {
  id: string;
  score: number | null;
  basis?: "pack" | "memory" | "excluded_by_kind";
  confidence?: "high" | "medium" | "low";
  evidence?: string;
  /** Evidence that reveals events past the first third of the work. */
  spoiler?: boolean;
  sourceIds?: string[];
};

export type Weight = { feature: string; weight: number; from: { card: string; label: string; why: string; strength: number }[] };

export function functionStack(mbti: string): string[] | null {
  const t = mbti.toUpperCase();
  if (!/^[EI][NS][TF][JP]$/.test(t)) return null;
  const [ei, perc, judg, jp] = t.split("");
  const extraverted = jp === "J" ? judg : perc; // J: judging function is extraverted
  const introverted = jp === "J" ? perc : judg;
  const dom = ei === "E" ? extraverted + "e" : introverted + "i";
  const aux = ei === "E" ? introverted + "i" : extraverted + "e";
  const opp: Record<string, string> = { N: "S", S: "N", T: "F", F: "T" };
  const tert = opp[aux[0]] + dom[1];
  const inf = opp[dom[0]] + aux[1];
  return [dom, aux, tert, inf];
}

export function profileLabel(p: Profile): string {
  const parts: string[] = [];
  if (p.mbti) parts.push(p.mbti.toUpperCase());
  if (p.enneagram) parts.push(`${p.enneagram}${p.wing ? "w" + p.wing : ""}`);
  if (p.instincts?.length) parts.push(p.instincts.slice(0, 2).join("/"));
  return parts.join(" · ") || "No profile yet";
}

/** True once the profile names something the cards can weigh. Without it no fit is shown. */
export function hasProfile(p: Profile | null | undefined): p is Profile {
  return !!p && !!(p.mbti || p.enneagram || p.instincts?.length || (p.bigFive && Object.keys(p.bigFive).length));
}

/** Sum card weights for a profile. Each feature's total is capped to [-3, +3]. */
export function profileWeights(p: Profile): Record<string, Weight> {
  const acc: Record<string, Weight> = {};
  const add = (card: Card | undefined, strength: number, sign = 1) => {
    if (!card || strength === 0) return;
    for (const e of card.entries) {
      const w = (acc[e.f] ??= { feature: e.f, weight: 0, from: [] });
      w.weight += strength * e.w * sign;
      w.from.push({ card: card.id, label: card.label, why: e.why, strength: strength * sign });
    }
  };
  const stack = p.mbti ? functionStack(p.mbti) : null;
  if (stack) [1, 0.7, 0.3, 0].forEach((s, i) => add(CARD_BY_ID[stack[i]], s));
  if (p.enneagram) add(CARD_BY_ID[String(p.enneagram)], 1);
  if (p.wing) add(CARD_BY_ID[String(p.wing)], 0.4);
  for (const fix of p.tritype ?? []) if (fix !== p.enneagram) add(CARD_BY_ID[String(fix)], 0.25);
  (p.instincts ?? []).forEach((i, idx) => add(CARD_BY_ID[i], [0.6, 0.3, 0][idx] ?? 0));

  // Big Five: only if supplied; scaled to half of the total weight mass.
  const b5 = p.bigFive ?? {};
  const b5keys = Object.keys(b5) as (keyof typeof b5)[];
  if (b5keys.length) {
    const typeMass = Object.values(acc).reduce((s, w) => s + Math.abs(w.weight), 0) || 1;
    const tmp: Record<string, Weight> = {};
    for (const k of b5keys) {
      const card = BIG_FIVE_CARDS.find((c) => c.id === k);
      const s = ((b5[k] ?? 50) - 50) / 50; // -1..1
      if (!card || s === 0) continue;
      for (const e of card.entries) {
        const w = (tmp[e.f] ??= { feature: e.f, weight: 0, from: [] });
        w.weight += s * e.w;
        w.from.push({ card: card.id, label: card.label, why: e.why, strength: s });
      }
    }
    const b5Mass = Object.values(tmp).reduce((s, w) => s + Math.abs(w.weight), 0) || 1;
    const scale = typeMass / b5Mass; // equal mass => Big Five is half the total
    for (const [f, w] of Object.entries(tmp)) {
      const t = (acc[f] ??= { feature: f, weight: 0, from: [] });
      t.weight += w.weight * scale;
      t.from.push(...w.from.map((x) => ({ ...x, strength: x.strength * scale })));
    }
  }

  // A stored 0 switches the feature off (a feedback proposal can set it); no entry means "use the cards".
  for (const [f, v] of Object.entries(p.overrides ?? {})) {
    if (v === undefined || v === null) continue;
    acc[f] = { feature: f, weight: v * 1.5, from: [{ card: "you", label: "Your preference", why: "set directly by you", strength: v }] };
  }
  for (const w of Object.values(acc)) w.weight = Math.max(-3, Math.min(3, w.weight));
  for (const k of Object.keys(acc)) if (FEATURE_BY_ID[k]?.gate || acc[k].weight === 0) delete acc[k];
  return acc;
}

export type Band = "Strong" | "Promising" | "Mixed" | "Weak" | "Not enough evidence";
export type Contribution = {
  feature: string;
  label: string;
  score: number | null;
  weight: number;
  value: number;
  evidence?: string;
  basis?: string;
  /** Profile components this feature matters to (e.g. "Ti", "5"). */
  sources: string[];
  /** Evidence-pack source ids (e.g. "S2") backing the score. */
  sourceIds: string[];
};
export type FitResult = {
  band: Band;
  /** The fit as a grade from 0 to 100; null when too little is known to grade. */
  grade: number | null;
  /** The raw weighted sum the grade comes from, roughly -0.4..+0.7. Kept for sorting ties. */
  fit: number;
  coverage: number;
  pros: Contribution[];
  cons: Contribution[];
  unknown: Contribution[];
  harmFlag: boolean;
};

const BASIS_WEIGHT = { pack: 1, memory: 0.7, excluded_by_kind: 1 } as const;

/** Below this share of known weight a book gets no grade. */
export const MIN_COVERAGE = 0.6;

/**
 * Lowest grade of each band: the spec's draft cut-offs (fit 0.25 / 0.10 / -0.10) read on the grade scale.
 * Still draft: fitting them to blind rater expectations (scripts/calibrate.mjs report) is open.
 */
export const BAND_FLOOR = { Strong: 75, Promising: 60, Mixed: 40, Weak: 0 } as const;

/**
 * Fit as a grade. 50 is a book that sits at the baseline on everything the profile weighs, which is
 * what the council gives an ordinary book of its kind (the baselines in rubric.ts), and one point is a
 * hundredth of fit. From the worst imaginable book to the best is exactly 100 points for any profile.
 * Where that stretch sits depends on the baselines of what the profile weighs: for type-based profiles
 * the worst book lands between 0 and 15 and the best at or a little past 100, where the grade stops.
 */
export function gradeOf(fit: number): number {
  return Math.round(Math.max(0, Math.min(100, 50 + 100 * fit)));
}

export function bandOf(grade: number): Exclude<Band, "Not enough evidence"> {
  if (grade >= BAND_FLOOR.Strong) return "Strong";
  if (grade >= BAND_FLOOR.Promising) return "Promising";
  if (grade >= BAND_FLOOR.Mixed) return "Mixed";
  return "Weak";
}

/**
 * Fit of one work for one profile. `medium` picks the baselines and drops weights on features this
 * medium's rubric does not have (a non-fiction feature is not "unknown" for a novel, it does not apply).
 */
export function computeFit(features: FeatureScore[], p: Profile, medium?: string): FitResult {
  const applies = featureIdsFor(medium);
  const BASELINES = baselinesFor(medium);
  const weights = Object.fromEntries(Object.entries(profileWeights(p)).filter(([f]) => applies.has(f)));
  const byId = Object.fromEntries(features.map((f) => [f.id, f]));
  let num = 0;
  let den = 0;
  let known = 0;
  const contribs: Contribution[] = [];
  for (const w of Object.values(weights)) {
    const fs = byId[w.feature];
    const abs = Math.abs(w.weight);
    den += abs;
    const sources = [...new Set(w.from.filter((x) => x.strength > 0).map((x) => x.card))];
    const usable = fs && fs.score !== null && fs.confidence !== "low";
    const c: Contribution = {
      feature: w.feature,
      label: FEATURE_BY_ID[w.feature]?.label ?? w.feature,
      score: usable ? fs.score : null,
      weight: w.weight,
      value: 0,
      // A wishlist is unread books: a reason never quotes evidence the judges marked as a spoiler.
      evidence: fs?.spoiler ? undefined : fs?.evidence,
      basis: fs?.basis,
      sources,
      sourceIds: fs?.sourceIds ?? [],
    };
    if (usable) {
      known += abs;
      const cf = BASIS_WEIGHT[fs.basis ?? "pack"] ?? 1;
      const x = (fs.score! - (BASELINES[w.feature] ?? 1)) / 4;
      c.value = w.weight * cf * x;
      num += c.value;
    }
    contribs.push(c);
  }
  const fit = den ? num / den : 0;
  const coverage = den ? known / den : 0;
  // The band is only a name for a range of grades, so the number and the word can never disagree.
  const grade = coverage < MIN_COVERAGE ? null : gradeOf(fit);
  const band: Band = grade === null ? "Not enough evidence" : bandOf(grade);
  const harm = byId["graphic_harm"]?.score;
  return {
    band,
    grade,
    fit,
    coverage,
    pros: contribs.filter((c) => c.value > 0.03).sort((a, b) => b.value - a.value).slice(0, 4),
    cons: contribs.filter((c) => c.value < -0.03).sort((a, b) => a.value - b.value).slice(0, 4),
    unknown: contribs.filter((c) => c.score === null).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 3),
    harmFlag: harm != null && harm > (p.harmTolerance ?? 3),
  };
}

export { FUNCTION_CARDS, ENNEAGRAM_CARDS, INSTINCT_CARDS, BIG_FIVE_CARDS };
