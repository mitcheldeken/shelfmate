import { describe, expect, it } from "vitest";
import { currentNudge, proposals, summarize, type FeedbackRow } from "./feedback";
import { computeFit, profileWeights, type Profile } from "./fit";

const READER: Profile = { mbti: "ESFJ", enneagram: 2, wing: 1 };
const heaviest = Object.values(profileWeights(READER)).sort((a, b) => b.weight - a.weight)[0].feature;

const row = (bookId: string, rest: Partial<FeedbackRow> = {}): FeedbackRow => ({ bookId, title: bookId, disputes: [], grade: 70, drivers: [], updatedAt: 10, ...rest });

describe("feedback proposals", () => {
  it("never proposes from a single book, however strongly disputed", () => {
    expect(proposals([row("a", { disputes: [{ feature: heaviest, kind: "less" }], verdict: "too_high", drivers: [{ feature: heaviest, value: 0.3 }] })], READER)).toEqual([]);
  });

  it("proposes one step toward zero after two books say a feature matters less", () => {
    const [p, ...rest] = proposals([row("a", { disputes: [{ feature: heaviest, kind: "less" }] }), row("b", { disputes: [{ feature: heaviest, kind: "less" }] })], READER);
    expect(rest).toEqual([]);
    expect(p.feature).toBe(heaviest);
    expect(p.direction).toBe("less");
    expect(p.from).toBe(currentNudge(READER, heaviest));
    expect(Math.abs(p.to)).toBe(Math.abs(p.from) - 1);
    expect(p.reasons.map((r) => r.bookId)).toEqual(["a", "b"]);
  });

  it("counts a verdict as half a signal on the grade's main reason", () => {
    const tooHigh = (id: string) => row(id, { verdict: "too_high", drivers: [{ feature: heaviest, value: 0.2 }, { feature: "threat", value: -0.05 }] });
    expect(proposals([tooHigh("a"), tooHigh("b"), tooHigh("c")], READER)).toEqual([]);
    expect(proposals([tooHigh("a"), tooHigh("b"), tooHigh("c"), tooHigh("d")], READER)[0]?.feature).toBe(heaviest);
  });

  it("ignores 'judges got this wrong' and 'about right' for weights", () => {
    const rows = ["a", "b", "c"].map((id) => row(id, { verdict: "right", disputes: [{ feature: heaviest, kind: "wrong" }] }));
    expect(proposals(rows, READER)).toEqual([]);
    expect(summarize(rows)).toMatchObject({ total: 3, right: 3, wrongScores: [{ feature: heaviest }, { feature: heaviest }, { feature: heaviest }] });
  });

  it("lets opposing signals cancel", () => {
    const rows = [
      row("a", { disputes: [{ feature: heaviest, kind: "less" }] }),
      row("b", { disputes: [{ feature: heaviest, kind: "less" }] }),
      row("c", { disputes: [{ feature: heaviest, kind: "more" }] }),
    ];
    expect(proposals(rows, READER)).toEqual([]);
  });

  it("forgets signals older than the owner's last decision on that feature", () => {
    const rows = [row("a", { disputes: [{ feature: heaviest, kind: "less" }], updatedAt: 5 }), row("b", { disputes: [{ feature: heaviest, kind: "less" }], updatedAt: 6 })];
    expect(proposals(rows, READER, [{ feature: heaviest, decision: "dismissed", at: 7 }])).toEqual([]);
    expect(proposals(rows, READER, [{ feature: heaviest, decision: "dismissed", at: 5 }])).toEqual([]); // only b is newer: one book
  });

  it("moves a disliked feature further down when it matters more", () => {
    const disliked = Object.values(profileWeights(READER)).sort((a, b) => a.weight - b.weight)[0];
    expect(disliked.weight).toBeLessThan(0);
    const rows = ["a", "b"].map((id) => row(id, { disputes: [{ feature: disliked.feature, kind: "more" }] }));
    const p = proposals(rows, READER)[0];
    if (currentNudge(READER, disliked.feature) > -2) expect(p.to).toBe(currentNudge(READER, disliked.feature) - 1);
    else expect(p).toBeUndefined();
  });
});

describe("a zero nudge", () => {
  it("switches a feature off instead of falling back to the cards", () => {
    const off = { ...READER, overrides: { [heaviest]: 0 } };
    expect(profileWeights(off)[heaviest]).toBeUndefined();
    const fit = computeFit([{ id: heaviest, score: 4 }], off);
    expect([...fit.pros, ...fit.cons].some((c) => c.feature === heaviest)).toBe(false);
  });
});
