// Owner feedback on fit. The owner says whether a grade feels too high, about right or
// too low, and can dispute a single reason. Nothing here changes a weight by itself: it proposes nudges
// the owner applies or dismisses on the Profile page. Pure, so it is shared by the app and the tests.
import { FEATURE_BY_ID } from "./rubric";
import { profileWeights, type Profile } from "./fit";

export type Verdict = "too_high" | "right" | "too_low";
/** less / more: the feature matters less or more to the owner than the profile says. wrong: the judges misread the book. */
export type DisputeKind = "less" | "more" | "wrong";
export type Dispute = { feature: string; kind: DisputeKind };

export type FeedbackRow = {
  bookId: string;
  title?: string;
  verdict?: Verdict;
  disputes: Dispute[];
  /** The grade the owner reacted to, kept so a later recalibration can be checked against it. */
  grade: number | null;
  /** The feature contributions at that moment (feature -> value), strongest first. */
  drivers: { feature: string; value: number }[];
  updatedAt: number;
};

/** A decision the owner made on a proposal; signals older than it no longer count for that feature. */
export type TuningDecision = { feature: string; decision: "applied" | "dismissed"; at: number };

export const VERDICT_LABEL: Record<Verdict, string> = { too_high: "Too high", right: "About right", too_low: "Too low" };
export const DISPUTE_LABEL: Record<DisputeKind, string> = { less: "Matters less to me", more: "Matters more to me", wrong: "Judges got this wrong" };

/** Points a proposal needs. An explicit dispute is worth 1; a verdict that points at a feature is worth 0.5. */
export const PROPOSAL_THRESHOLD = 2;
/** And it must rest on at least this many books, so one strong opinion about one book never moves a weight. */
export const PROPOSAL_MIN_BOOKS = 2;

export type ProposalReason = { bookId: string; title?: string; why: string; points: number };
export type Proposal = {
  feature: string;
  label: string;
  /** "less": move the weight toward 0. "more": move it further from 0 in the direction it already has. */
  direction: "less" | "more";
  /** Current nudge on the -2..+2 scale (derived from the cards if the owner never nudged it). */
  from: number;
  /** The nudge applying the proposal sets. */
  to: number;
  points: number;
  reasons: ProposalReason[];
};

/** Effective weight of a feature on the owner's -2..+2 nudge scale (an override is stored ×1.5 in fit.ts). */
export function currentNudge(profile: Profile, feature: string): number {
  if (profile.overrides?.[feature] !== undefined) return profile.overrides[feature];
  const w = profileWeights(profile)[feature]?.weight ?? 0;
  return Math.max(-2, Math.min(2, Math.round(w / 1.5)));
}

function stepped(from: number, direction: "less" | "more", sign: number): number {
  const s = sign || 1;
  const to = direction === "less" ? (Math.abs(from) <= 1 ? 0 : from - s) : from + s;
  return Math.max(-2, Math.min(2, to));
}

/**
 * Turn feedback into proposals. Explicit "matters less/more" disputes count fully. A "too high" verdict
 * also points, more weakly, at the strongest reason for the grade (the largest positive driver): it may
 * matter less than the profile says. Likewise "too low" points at the largest negative driver. "About
 * right" and "judges got this wrong" never move weights; the latter is a question for the council.
 */
export function proposals(rows: FeedbackRow[], profile: Profile, decisions: TuningDecision[] = []): Proposal[] {
  const lastDecision = new Map<string, number>();
  for (const d of decisions) lastDecision.set(d.feature, Math.max(lastDecision.get(d.feature) ?? 0, d.at));
  const acc = new Map<string, { less: ProposalReason[]; more: ProposalReason[] }>();
  const add = (feature: string, dir: "less" | "more", r: ProposalReason) => {
    if (!FEATURE_BY_ID[feature] || FEATURE_BY_ID[feature].gate) return;
    const e = acc.get(feature) ?? { less: [], more: [] };
    e[dir].push(r);
    acc.set(feature, e);
  };
  for (const row of rows) {
    const seen = new Set<string>();
    for (const d of row.disputes) {
      if (d.kind === "wrong" || row.updatedAt <= (lastDecision.get(d.feature) ?? 0)) continue;
      add(d.feature, d.kind, { bookId: row.bookId, title: row.title, why: d.kind === "less" ? "you said it matters less" : "you said it matters more", points: 1 });
      seen.add(d.feature);
    }
    if (row.verdict === "too_high" || row.verdict === "too_low") {
      const pos = row.verdict === "too_high";
      const top = [...row.drivers].filter((x) => (pos ? x.value > 0 : x.value < 0)).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
      // A reason the owner disputed as a misreading is not evidence about their taste.
      const wrong = row.disputes.some((d) => d.kind === "wrong" && d.feature === top?.feature);
      if (top && !seen.has(top.feature) && !wrong && row.updatedAt > (lastDecision.get(top.feature) ?? 0)) {
        add(top.feature, "less", {
          bookId: row.bookId,
          title: row.title,
          why: pos ? "grade felt too high and this was its main reason" : "grade felt too low and this was its main drawback",
          points: 0.5,
        });
      }
    }
  }
  const out: Proposal[] = [];
  for (const [feature, e] of acc) {
    const less = e.less.reduce((s, r) => s + r.points, 0);
    const more = e.more.reduce((s, r) => s + r.points, 0);
    // Opposing signals cancel; the stronger side must still clear the bar on its own net.
    const direction = less >= more ? "less" : "more";
    const reasons = direction === "less" ? e.less : e.more;
    const points = Math.abs(less - more);
    const books = new Set(reasons.map((r) => r.bookId)).size;
    if (points < PROPOSAL_THRESHOLD || books < PROPOSAL_MIN_BOOKS) continue;
    const from = currentNudge(profile, feature);
    const sign = Math.sign(from) || Math.sign(profileWeights(profile)[feature]?.weight ?? 0) || 1;
    const to = stepped(from, direction, sign);
    if (to === from) continue;
    out.push({ feature, label: FEATURE_BY_ID[feature]?.label ?? feature, direction, from, to, points, reasons });
  }
  return out.sort((a, b) => b.points - a.points);
}

export type FeedbackSummary = { total: number; tooHigh: number; right: number; tooLow: number; wrongScores: { bookId: string; title?: string; feature: string }[] };

export function summarize(rows: FeedbackRow[]): FeedbackSummary {
  return {
    total: rows.filter((r) => r.verdict).length,
    tooHigh: rows.filter((r) => r.verdict === "too_high").length,
    right: rows.filter((r) => r.verdict === "right").length,
    tooLow: rows.filter((r) => r.verdict === "too_low").length,
    wrongScores: rows.flatMap((r) => r.disputes.filter((d) => d.kind === "wrong").map((d) => ({ bookId: r.bookId, title: r.title, feature: d.feature }))),
  };
}
