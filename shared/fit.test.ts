import { describe, expect, it } from "vitest";
import { bandOf, computeFit, functionStack, gradeOf, profileWeights, type FeatureScore, type Profile } from "./fit";
import { BASELINES, CORE_FEATURES } from "./rubric";

const all = (score: number | null, extra: Partial<FeatureScore> = {}): FeatureScore[] =>
  CORE_FEATURES.map((f) => ({ id: f.id, score, basis: "pack", confidence: "high", sourceIds: ["S1"], ...extra }));
const at = (scores: Record<string, number | null>, base: number | null = null) =>
  all(base).map((f) => (f.id in scores ? { ...f, score: scores[f.id] } : f));

describe("functionStack", () => {
  it.each([
    ["ESFJ", ["Fe", "Si", "Ne", "Ti"]],
    ["ENTP", ["Ne", "Ti", "Fe", "Si"]],
    ["INFJ", ["Ni", "Fe", "Ti", "Se"]],
    ["ESTJ", ["Te", "Si", "Ne", "Fi"]],
    ["ISFP", ["Fi", "Se", "Ni", "Te"]],
  ])("%s → %j", (t, stack) => expect(functionStack(t)).toEqual(stack));
  it("rejects nonsense", () => expect(functionStack("XYZQ")).toBeNull());
});

describe("profileWeights", () => {
  it("caps each feature at ±3", () => {
    const w = profileWeights({ mbti: "ESFJ", enneagram: 2, wing: 1, instincts: ["so"] });
    for (const x of Object.values(w)) expect(Math.abs(x.weight)).toBeLessThanOrEqual(3);
  });
  it("never weights the graphic-harm gate", () => {
    const w = profileWeights({ mbti: "ESTP", enneagram: 8 });
    expect(w.graphic_harm).toBeUndefined();
  });
  it("lets a direct override replace the cards for that feature", () => {
    const w = profileWeights({ mbti: "ESFJ", overrides: { romance: 2 } });
    expect(w.romance.weight).toBe(3);
    expect(w.romance.from.map((f) => f.card)).toEqual(["you"]);
  });
  it("scales supplied Big Five to the same mass as the type cards", () => {
    const types = profileWeights({ mbti: "ESFJ" });
    const both = profileWeights({ mbti: "ESFJ", bigFive: { O: 100 } });
    const mass = (w: typeof types) => Object.values(w).reduce((s, x) => s + Math.abs(x.weight), 0);
    expect(mass(both)).toBeGreaterThan(mass(types));
  });
  it("produces clearly different weights for contrasting profiles", () => {
    const a = profileWeights({ mbti: "ESFJ", enneagram: 2 });
    const b = profileWeights({ mbti: "ESTP", enneagram: 8 });
    expect(a.warmth?.weight ?? 0).toBeGreaterThan(b.warmth?.weight ?? 0);
    expect(b.power_status?.weight ?? 0).toBeGreaterThan(a.power_status?.weight ?? 0);
  });
});

describe("computeFit", () => {
  const reader = { mbti: "ESFJ", enneagram: 2 };
  it("needs 60% weighted coverage before giving a grade", () => {
    const f = computeFit(all(null), reader);
    expect(f.band).toBe("Not enough evidence");
    expect(f.grade).toBeNull();
    expect(f.coverage).toBe(0);
  });
  it("treats low-confidence scores as unknown", () => {
    expect(computeFit(all(4, { confidence: "low" }), reader).coverage).toBe(0);
  });
  it("is neutral when every feature sits at its baseline", () => {
    const f = computeFit(CORE_FEATURES.map((x) => ({ id: x.id, score: BASELINES[x.id], basis: "pack", confidence: "high" })), reader);
    expect(f.fit).toBeCloseTo(0, 6);
    expect(f.grade).toBe(50);
    expect(f.band).toBe("Mixed");
  });
  it("ranks a warm family story above a bleak experiment for an ESFJ 2", () => {
    const family = computeFit(at({ warmth: 4, collective: 4, close_bonds: 4, bleakness: 0, formal_experiment: 0 }, 1), reader);
    const experiment = computeFit(at({ warmth: 0, collective: 0, close_bonds: 0, bleakness: 4, formal_experiment: 4 }, 1), reader);
    expect(family.fit).toBeGreaterThan(experiment.fit);
    expect(family.grade).toBeGreaterThan(50);
    expect(experiment.grade).toBeLessThan(50);
    expect(family.pros[0].sourceIds).toEqual(["S1"]);
  });
  it("discounts memory-based scores to 0.7", () => {
    const liked = CORE_FEATURES.map((f): FeatureScore => ({ id: f.id, score: f.id === "warmth" ? 4 : BASELINES[f.id], basis: "pack", confidence: "high" }));
    const pack = computeFit(liked, reader).fit;
    const mem = computeFit(liked.map((f) => (f.id === "warmth" ? { ...f, basis: "memory" as const } : f)), reader).fit;
    expect(mem).toBeLessThan(pack);
    expect(mem).toBeGreaterThan(0);
  });
  it("flags graphic harm above tolerance without changing fit", () => {
    const base = at({ graphic_harm: 0 }, 1);
    const harsh = at({ graphic_harm: 4 }, 1);
    const a = computeFit(base, { ...reader, harmTolerance: 2 });
    const b = computeFit(harsh, { ...reader, harmTolerance: 2 });
    expect(b.harmFlag).toBe(true);
    expect(a.harmFlag).toBe(false);
    expect(b.fit).toBeCloseTo(a.fit, 9);
  });
});

describe("grade", () => {
  it("puts neutral at 50 and moves one point per hundredth of fit", () => {
    expect(gradeOf(0)).toBe(50);
    expect(gradeOf(0.257)).toBe(76);
    expect(gradeOf(-0.12)).toBe(38);
  });
  it("stays inside 0..100", () => {
    expect(gradeOf(0.72)).toBe(100);
    expect(gradeOf(-0.9)).toBe(0);
  });
  it("names the band from the grade", () => {
    expect([100, 75, 74, 60, 59, 40, 39, 0].map(bandOf)).toEqual(["Strong", "Strong", "Promising", "Promising", "Mixed", "Mixed", "Weak", "Weak"]);
  });
  it("gives a whole number for every book it grades", () => {
    const g = computeFit(at({ warmth: 4, collective: 4, close_bonds: 4, emotional_intensity: 4, rootedness: 4, bleakness: 0 }, 1), { mbti: "ESFJ", enneagram: 2 }).grade;
    expect(Number.isInteger(g)).toBe(true);
    expect(g).toBeGreaterThanOrEqual(75);
  });
});

describe("fit per medium", () => {
  const p: Profile = { mbti: "ESFJ", enneagram: 2, wing: 1 };
  it("ignores non-fiction features for a novel instead of counting them unknown", () => {
    const novel = computeFit([{ id: "warmth", score: 4 }, { id: "close_bonds", score: 4 }], p, "fiction_book");
    expect(novel.unknown.some((u) => ["practical", "argument_support", "narrative"].includes(u.feature))).toBe(false);
    const nf = computeFit([{ id: "warmth", score: 4 }, { id: "close_bonds", score: 4 }], p, "nonfiction_book");
    expect([...nf.unknown].some((u) => u.feature === "narrative")).toBe(true);
  });
  it("uses the non-fiction baselines", () => {
    // factual 3 is ordinary in non-fiction and notable in fiction
    const scores = [{ id: "factual", score: 3 }];
    const w = { mbti: "ISTJ" } as Profile;
    expect(computeFit(scores, w, "fiction_book").fit).toBeGreaterThan(computeFit(scores, w, "nonfiction_book").fit);
  });
});
