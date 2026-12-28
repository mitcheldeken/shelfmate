import { describe, expect, it } from "vitest";
import { bandAt, bandError, fitFloors, medianScores, spearman, type Pair } from "./calibration";

const prior = { Strong: 75, Promising: 60, Mixed: 40 };

describe("calibration helpers", () => {
  it("ranks with ties", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1);
    expect(spearman([1, 1, 2, 2], [1, 1, 2, 2])).toBeCloseTo(1);
  });

  it("keeps the prior when it already explains the data", () => {
    const pairs: Pair[] = [
      { grade: 80, expected: "Strong" },
      { grade: 65, expected: "Promising" },
      { grade: 50, expected: "Mixed" },
      { grade: 30, expected: "Weak" },
    ];
    expect(fitFloors(pairs, prior).floors).toEqual(prior);
  });

  it("moves a floor only as far as the data asks", () => {
    // Raters call a 72 strong: the Strong floor comes down to exactly 72.
    const pairs: Pair[] = [
      { grade: 72, expected: "Strong" },
      { grade: 70, expected: "Promising" },
      { grade: 50, expected: "Mixed" },
    ];
    const { floors, error } = fitFloors(pairs, prior);
    expect(error).toBe(0);
    expect(floors.Strong).toBe(72);
    expect(bandAt(72, floors)).toBe("Strong");
    expect(bandError(pairs, prior)).toBeGreaterThan(0);
  });

  it("takes medians per feature, ignoring unknowns", () => {
    expect(medianScores([[{ id: "a", score: 1 }, { id: "b", score: null }], [{ id: "a", score: 2 }], [{ id: "a", score: 4 }]])).toEqual({ a: { median: 2, n: 3 } });
  });
});
