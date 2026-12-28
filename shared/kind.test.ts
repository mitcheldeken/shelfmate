import { describe, expect, it } from "vitest";
import { kindOf, sameKind, scopeToKind } from "./kind";

const novel = { id: "n", medium: "fiction_book" };
const essay = { id: "e", medium: "nonfiction_book" };
const old: { id: string; medium?: string } = { id: "o" }; // rows from before books had a medium

describe("kind", () => {
  it("files anything that is not non-fiction with the fiction", () => {
    expect(kindOf(novel)).toBe("fiction_book");
    expect(kindOf(essay)).toBe("nonfiction_book");
    expect(kindOf(old)).toBe("fiction_book");
    expect(kindOf({ medium: "screen" })).toBe("fiction_book");
    expect(sameKind(novel, old)).toBe(true);
    expect(sameKind(novel, essay)).toBe(false);
  });

  it("keeps the two shelves apart", () => {
    const s = scopeToKind([novel, essay, old], "nonfiction_book");
    expect(s.books).toEqual([essay]);
    expect(s.counts).toEqual({ fiction_book: 2, nonfiction_book: 1 });
    expect(s.both).toBe(true);
    expect(scopeToKind([novel, essay, old], "fiction_book").books).toEqual([novel, old]);
  });

  it("never shows an empty shelf while the other one has books", () => {
    const s = scopeToKind([novel], "nonfiction_book");
    expect(s.kind).toBe("fiction_book");
    expect(s.books).toEqual([novel]);
    expect(s.both).toBe(false);
    expect(scopeToKind([], "nonfiction_book")).toMatchObject({ kind: "nonfiction_book", books: [], both: false });
  });
});
