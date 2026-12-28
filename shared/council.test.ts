import { describe, expect, it } from "vitest";
import { aggregateJudgements, ineligibleReason, judgeStanding, MIN_JUDGE_COVERAGE, QUORUM, validateJudgement, type Judgement, type RawResult } from "./council";
import { PROMPT_VERSION } from "./prompt";
import { RUBRIC_VERSION } from "./rubric";

const ctx = { featureIds: ["ideas", "romance", "threat"], sourceIds: ["S1", "S2"], tagIds: ["labyrinth", "chosen-one"] };
const raw = (over: Partial<RawResult> = {}): RawResult => ({
  rubric_version: RUBRIC_VERSION,
  identity: "confirmed",
  familiarity: "well_known",
  features: [
    { id: "ideas", score: 3, basis: "pack", confidence: "high", source_ids: ["S1"] },
    { id: "romance", score: 0, basis: "excluded_by_kind", confidence: "high", source_ids: [] },
    { id: "threat", score: 2, basis: "memory", confidence: "medium", source_ids: [] },
  ],
  tags: [{ id: "labyrinth", confidence: "high" }],
  ...over,
});

describe("validateJudgement", () => {
  it("keeps valid citations", () => {
    const v = validateJudgement(raw(), ctx);
    expect(v.features.find((f) => f.id === "ideas")?.sourceIds).toEqual(["S1"]);
    expect(v.warnings).toEqual([]);
  });
  it("treats a pack score without a valid source as unknown", () => {
    const v = validateJudgement(raw({ features: [{ id: "ideas", score: 3, basis: "pack", confidence: "high", source_ids: ["S9"] }] }), ctx);
    const f = v.features.find((x) => x.id === "ideas")!;
    expect(f.confidence).toBe("low");
    expect(f.sourceIds).toEqual([]);
    expect(v.warnings.join(" ")).toMatch(/unknown source S9/);
  });
  it("refuses memory when identity is not confirmed", () => {
    const v = validateJudgement(raw({ identity: "ambiguous" }), ctx);
    expect(v.features.find((x) => x.id === "threat")?.confidence).toBe("low");
  });
  it("fills missing features with unknowns and drops unknown ids and tags", () => {
    const v = validateJudgement(raw({ features: [{ id: "bogus", score: 2 }], tags: [{ id: "nope" }] }), ctx);
    expect(v.features.map((f) => f.id).sort()).toEqual(["ideas", "romance", "threat"]);
    expect(v.features.every((f) => f.score === null)).toBe(true);
    expect(v.tags).toEqual([]);
  });
  it("rejects out-of-range scores", () => {
    const v = validateJudgement(raw({ features: [{ id: "ideas", score: 7, basis: "pack", source_ids: ["S1"] }] }), ctx);
    expect(v.features.find((f) => f.id === "ideas")?.score).toBeNull();
  });
});

const judgement = (judge: string, scores: Record<string, number | null>, over: Partial<Judgement> = {}): Judgement => ({
  judge,
  rubricVersion: RUBRIC_VERSION,
  identity: "confirmed",
  familiarity: "well_known",
  features: Object.entries(scores).map(([id, score]) => ({ id, score, basis: "pack", confidence: "high", spoiler: false, sourceIds: ["S1"] })),
  tags: [{ id: "labyrinth", confidence: "high" }],
  proposedTags: [],
  ...over,
});

describe("aggregateJudgements", () => {
  it("takes the median and records the spread", () => {
    const a = aggregateJudgements([judgement("a", { ideas: 1 }), judgement("b", { ideas: 4 }), judgement("c", { ideas: 3 })]);
    const f = a.features.find((x) => x.id === "ideas")!;
    expect(f.score).toBe(3);
    expect(f.spread).toBe(3);
    expect(f.sourceIds).toEqual(["S1"]);
  });
  it(`needs ${QUORUM} eligible judges to count as scored`, () => {
    expect(aggregateJudgements([judgement("a", { ideas: 2 })]).status).toBe("partial");
    expect(aggregateJudgements([judgement("a", { ideas: 2 }), judgement("b", { ideas: 2 })]).status).toBe("scored");
  });
  it("excludes old rubric versions and conflicting identity from the median and quorum", () => {
    const a = aggregateJudgements([
      judgement("a", { ideas: 2 }),
      judgement("old", { ideas: 4 }, { rubricVersion: "core-0.9" }),
      judgement("wrong-book", { ideas: 4 }, { identity: "conflicting" }),
    ]);
    expect(a.status).toBe("partial");
    expect(a.judges).toEqual(["a"]);
    expect(a.excluded.map((x) => x.judge)).toEqual(["old", "wrong-book"]);
    expect(a.features.find((x) => x.id === "ideas")?.score).toBe(2);
    expect(ineligibleReason({ rubricVersion: RUBRIC_VERSION, identity: "ambiguous" })).toBeNull();
  });
  it("does not count a judge that scored under half the features toward the quorum, but keeps its votes", () => {
    const full = { ideas: 3, systems: 3, romance: 1, threat: 2 };
    const a = aggregateJudgements([judgement("a", full), judgement("thin", { ideas: 1, systems: null, romance: null, threat: null })]);
    expect(MIN_JUDGE_COVERAGE).toBe(0.5);
    expect(a.status).toBe("partial");
    expect(a.judges).toEqual(["a", "thin"]);
    expect(a.thin).toEqual([{ judge: "thin", scored: 1, of: 4 }]);
    expect(a.features.find((x) => x.id === "ideas")?.score).toBe(2);
    // Exactly half is enough, and a third judge that scores fully completes the quorum.
    expect(aggregateJudgements([judgement("a", full), judgement("b", { ...full, romance: null, threat: null })]).status).toBe("scored");
    expect(aggregateJudgements([judgement("a", full), judgement("thin", { ideas: 1 , systems: null, romance: null, threat: null }), judgement("c", full)]).status).toBe("scored");
  });
  it("is only highly confident in a score two judges agree on", () => {
    const a = aggregateJudgements([judgement("a", { ideas: 3, systems: 2, threat: 1 }), judgement("b", { ideas: 3, systems: null, threat: 3 })]);
    const confidence = (id: string) => a.features.find((x) => x.id === id)?.confidence;
    expect(confidence("ideas")).toBe("high");
    expect(confidence("systems")).toBe("medium");
    expect(confidence("threat")).toBe("medium");
  });
  it("leaves a feature unknown when fewer than half the judges know it", () => {
    const a = aggregateJudgements([judgement("a", { ideas: 3 }), judgement("b", { ideas: null }), judgement("c", { ideas: null })]);
    expect(a.features.find((x) => x.id === "ideas")?.score).toBeNull();
  });
  it("keeps tags with a majority of eligible judges", () => {
    const a = aggregateJudgements([
      judgement("a", { ideas: 2 }),
      judgement("b", { ideas: 2 }, { tags: [{ id: "chosen-one", confidence: "high" }] }),
      judgement("c", { ideas: 2 }),
    ]);
    expect(a.tags.map((t) => t.id)).toEqual(["labyrinth"]);
  });
});

describe("judgeStanding", () => {
  const now = { promptVersion: PROMPT_VERSION, createdAt: 2000 };
  const thin = { ideas: 1, systems: null, romance: null };
  it("counts a full, eligible answer and never asks for it again", () => {
    expect(judgeStanding(judgement("a", { ideas: 2 }, now))).toEqual({ judge: "a", counts: true, outdated: false });
  });
  it("gives the reason an answer does not count", () => {
    expect(judgeStanding(judgement("a", thin, now))).toMatchObject({ counts: false, reason: "scored only 1 of 3 features", outdated: false });
    expect(judgeStanding(judgement("a", { ideas: 2 }, { ...now, identity: "conflicting" }))).toMatchObject({ counts: false, outdated: false });
  });
  it("marks an answer outdated when the prompt or the evidence changed after it", () => {
    expect(judgeStanding(judgement("a", thin, { createdAt: 2000 })).outdated).toBe(true); // rows from before prompt versions
    expect(judgeStanding(judgement("a", thin, { ...now, promptVersion: "1" })).outdated).toBe(true);
    expect(judgeStanding(judgement("a", thin, now), { evidenceAt: 3000 }).outdated).toBe(true);
    expect(judgeStanding(judgement("a", thin, now), { evidenceAt: 1000 }).outdated).toBe(false);
  });
});
