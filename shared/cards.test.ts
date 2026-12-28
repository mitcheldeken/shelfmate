import { describe, expect, it } from "vitest";
import { BIG_FIVE_CARDS, ENNEAGRAM_CARDS, FUNCTION_CARDS, INSTINCT_CARDS } from "./cards";
import { MODULE_FEATURES } from "./rubric";

describe("preference cards", () => {
  it("keep medium-module weight at or under 20% of each card and at most 2 entries", () => {
    const moduleIds = new Set(MODULE_FEATURES.map((f) => f.id));
    for (const card of [...FUNCTION_CARDS, ...ENNEAGRAM_CARDS, ...INSTINCT_CARDS, ...BIG_FIVE_CARDS]) {
      const total = card.entries.reduce((s, e) => s + Math.abs(e.w), 0);
      const mod = card.entries.filter((e) => moduleIds.has(e.f));
      expect(mod.length, card.id).toBeLessThanOrEqual(2);
      expect(mod.reduce((s, e) => s + Math.abs(e.w), 0) / total, card.id).toBeLessThanOrEqual(0.2);
    }
  });
});
