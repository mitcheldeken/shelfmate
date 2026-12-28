// Pure council logic: validating one judge's output and aggregating eligible judges.
// Used by convex/council.ts and covered by tests in shared/council.test.ts.
import { PROMPT_VERSION } from "./prompt";
import { RUBRIC_VERSION } from "./rubric";

/** Judges that must each have scored enough of the rubric before a book counts as scored. */
export const QUORUM = 2;

/**
 * A judge counts toward the quorum only when it scored at least this share of the features. A judge
 * that answers null almost everywhere leaves the "consensus" resting on the other judge alone; its few
 * votes still go into the medians, but the book stays partly judged.
 */
export const MIN_JUDGE_COVERAGE = 0.5;

export type RawFeature = {
  id: string;
  score: number | null;
  basis?: string;
  confidence?: string;
  evidence?: string;
  spoiler?: boolean;
  source_ids?: string[];
};

export type RawResult = {
  rubric_version?: string;
  identity?: string;
  familiarity?: string;
  one_line?: string;
  features?: RawFeature[];
  tags?: { id: string; confidence?: string }[];
  proposed_tags?: { label: string; why?: string }[];
  limitations?: string[];
};

export type CleanFeature = {
  id: string;
  score: number | null;
  basis: string;
  confidence: string;
  evidence?: string;
  spoiler: boolean;
  sourceIds: string[];
};

/** A stored feature (older rows may lack some fields). */
export type StoredFeature = Partial<Omit<CleanFeature, "id" | "score">> & { id: string; score: number | null };

export type Judgement = {
  judge: string;
  rubricVersion: string;
  identity: string;
  familiarity: string;
  oneLine?: string;
  features: StoredFeature[];
  tags: { id: string; confidence: string }[];
  proposedTags: { label: string; why?: string }[];
  /** Prompt the judge answered (older rows have none: version "1"). */
  promptVersion?: string;
  createdAt?: number;
};

/**
 * Validate one judge's raw output against the rubric and the evidence pack.
 * Rules (spec §4): pack-based scores must cite a source that exists; memory is only allowed when
 * identity is confirmed and the work is well known; anything that breaks a rule is downgraded to
 * low confidence (which aggregation treats as unknown) and reported as a warning.
 */
export function validateJudgement(
  r: RawResult,
  ctx: { featureIds: string[]; sourceIds: string[]; tagIds: string[] },
): { features: CleanFeature[]; tags: { id: string; confidence: string }[]; warnings: string[] } {
  const ids = new Set(ctx.featureIds);
  const sources = new Set(ctx.sourceIds);
  const tagIds = new Set(ctx.tagIds);
  const warnings: string[] = [];
  const memoryAllowed = r.identity === "confirmed" && r.familiarity === "well_known";
  const seen = new Set<string>();
  const features: CleanFeature[] = [];

  for (const f of r.features ?? []) {
    if (!ids.has(f.id)) {
      warnings.push(`unknown feature ${f.id}`);
      continue;
    }
    if (seen.has(f.id)) {
      warnings.push(`duplicate feature ${f.id}`);
      continue;
    }
    seen.add(f.id);
    let score = f.score;
    if (score !== null && !(Number.isInteger(score) && score >= 0 && score <= 4)) {
      warnings.push(`bad score for ${f.id}`);
      score = null;
    }
    const basis = f.basis === "memory" || f.basis === "excluded_by_kind" ? f.basis : "pack";
    let confidence = f.confidence === "high" || f.confidence === "medium" ? f.confidence : "low";
    const cited = (f.source_ids ?? []).filter((s) => sources.has(s));
    const invalid = (f.source_ids ?? []).filter((s) => !sources.has(s));
    if (invalid.length) warnings.push(`${f.id}: cites unknown source ${invalid.join(", ")}`);
    if (score !== null && basis === "pack" && cited.length === 0) {
      warnings.push(`${f.id}: pack score without a valid source, treated as unknown`);
      confidence = "low";
    }
    if (score !== null && basis === "memory" && !memoryAllowed) {
      warnings.push(`${f.id}: memory used without confirmed identity and familiarity, treated as unknown`);
      confidence = "low";
    }
    features.push({
      id: f.id,
      score,
      basis,
      confidence,
      evidence: f.evidence?.slice(0, 300),
      spoiler: !!f.spoiler,
      sourceIds: cited,
    });
  }
  for (const id of ids) {
    if (!seen.has(id)) features.push({ id, score: null, basis: "pack", confidence: "low", evidence: "(not returned)", spoiler: false, sourceIds: [] });
  }
  const tags = (r.tags ?? [])
    .filter((t) => (tagIds.has(t.id) ? true : (warnings.push(`unknown tag ${t.id} (ignored)`), false)))
    .map((t) => ({ id: t.id, confidence: t.confidence ?? "medium" }));
  return { features, tags, warnings };
}

/** Why a judgement does not count toward the aggregate, or null when it does. */
export function ineligibleReason(j: Pick<Judgement, "rubricVersion" | "identity">, rubricVersion = RUBRIC_VERSION): string | null {
  if (j.rubricVersion !== rubricVersion) return `rubric ${j.rubricVersion} is not the current ${rubricVersion}`;
  if (j.identity === "conflicting") return "judge reported conflicting identity (wrong evidence)";
  return null;
}

const usable = (f: StoredFeature | undefined): f is StoredFeature => !!f && f.score !== null && f.confidence !== "low";

/** How many features a judge gave a usable score for, out of how many it was asked. */
export function judgeCoverage(j: Pick<Judgement, "features">): { scored: number; of: number } {
  return { scored: j.features.filter(usable).length, of: j.features.length };
}

/** Why an eligible judge does not count toward the quorum, or null when it does. */
export function thinReason(j: Pick<Judgement, "features">): string | null {
  const { scored, of } = judgeCoverage(j);
  return of > 0 && scored / of >= MIN_JUDGE_COVERAGE ? null : `scored only ${scored} of ${of} features`;
}

/**
 * Where one judge's answer stands for a book. `counts` is false when it is excluded or thin. `outdated`
 * means it was given under an older prompt or before the evidence pack last changed, so asking the same
 * judge again can come out differently; an answer that does not count and is not outdated will not
 * improve by asking again.
 */
export function judgeStanding(
  j: Pick<Judgement, "judge" | "rubricVersion" | "identity" | "features" | "promptVersion" | "createdAt">,
  ctx: { evidenceAt?: number; promptVersion?: string; rubricVersion?: string } = {},
): { judge: string; counts: boolean; reason?: string; outdated: boolean } {
  const reason = ineligibleReason(j, ctx.rubricVersion) ?? thinReason(j);
  const outdated =
    (j.promptVersion ?? "1") !== (ctx.promptVersion ?? PROMPT_VERSION) ||
    (ctx.evidenceAt !== undefined && j.createdAt !== undefined && j.createdAt < ctx.evidenceAt);
  return { judge: j.judge, counts: !reason, ...(reason ? { reason } : {}), outdated };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length / 2;
  return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2;
};

export type AggregateFeature = {
  id: string;
  score: number | null;
  basis?: string;
  confidence: string;
  evidence?: string;
  spoiler?: boolean;
  spread?: number;
  votes: (number | null)[];
  sourceIds: string[];
};

export function aggregateJudgements(all: Judgement[], rubricVersion = RUBRIC_VERSION) {
  const eligible = all.filter((j) => !ineligibleReason(j, rubricVersion));
  const excluded = all.filter((j) => ineligibleReason(j, rubricVersion)).map((j) => ({ judge: j.judge, reason: ineligibleReason(j, rubricVersion)! }));
  const n = eligible.length;
  const featureIds = [...new Set(eligible.flatMap((j) => j.features.map((f) => f.id)))];
  const features: AggregateFeature[] = featureIds.map((id) => {
    const per = eligible.map((j) => j.features.find((f) => f.id === id));
    const votes = per.map((f) => (usable(f) ? f.score : null));
    const known = votes.filter((x): x is number => x !== null);
    if (known.length === 0 || known.length * 2 < n) {
      return { id, score: null, votes, confidence: "low", evidence: per.find((f) => f?.evidence)?.evidence, sourceIds: [] };
    }
    const med = median(known);
    const scored = per.filter(usable);
    const best = scored.sort((a, b) => Math.abs(a.score! - med) - Math.abs(b.score! - med) || Number(!!a.spoiler) - Number(!!b.spoiler))[0];
    const memory = scored.filter((f) => f.basis === "memory").length;
    const spread = Math.max(...known) - Math.min(...known);
    return {
      id,
      score: Math.round(med * 2) / 2,
      basis: memory * 2 > known.length ? "memory" : (best.basis ?? "pack"),
      // High only when at least two judges scored it and they agree; one vote is not a consensus.
      confidence: known.length >= 2 && spread < 2 ? "high" : "medium",
      evidence: best.evidence,
      spoiler: best.spoiler,
      spread,
      votes,
      sourceIds: best.sourceIds ?? [],
    };
  });
  const tagVotes = new Map<string, number>();
  for (const j of eligible) for (const t of j.tags) if (t.confidence !== "low") tagVotes.set(t.id, (tagVotes.get(t.id) ?? 0) + 1);
  const need = n === 1 ? 1 : Math.ceil(n / 2);
  const tags = [...tagVotes].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).map(([id, votes]) => ({ id, votes, of: n }));
  const thin = eligible.filter((j) => thinReason(j)).map((j) => ({ judge: j.judge, ...judgeCoverage(j) }));
  const status = n - thin.length >= QUORUM ? "scored" : n > 0 ? "partial" : "awaiting";
  return {
    status,
    judges: eligible.map((j) => j.judge),
    excluded,
    thin,
    oneLine: eligible.find((j) => j.oneLine)?.oneLine,
    features,
    tags,
    proposedTags: [...new Set(eligible.flatMap((j) => j.proposedTags.map((p) => p.label)))],
  };
}

/** T3 Code starts a council run the moment the webhook lands, so the Run button refuses a second press for this long. */
export const RERUN_COOLDOWN_MS = 5 * 60_000;
