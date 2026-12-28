import { describe, expect, it } from "vitest";
import { isSubtitledNonFiction, wikiBaseTitle, wikiPlot, wikiTitleMatch } from "../convex/sources";

describe("wikiTitleMatch", () => {
  it("accepts the bare title, with or without a book qualifier", () => {
    expect(wikiTitleMatch("Dune (novel)", "Dune")).toBe("base");
    expect(wikiTitleMatch("The Three-Body Problem (novel)", "The Three-Body Problem")).toBe("base");
    expect(wikiTitleMatch("Hobbit", "The Hobbit")).toBe("base");
  });
  it("prefers the page that carries the book's own subtitle over the series page", () => {
    expect(wikiTitleMatch("Mistborn: The Final Empire", "Mistborn", "The Final Empire")).toBe("full");
    expect(wikiTitleMatch("Mistborn", "Mistborn", "The Final Empire")).toBe("base");
    expect(wikiTitleMatch("Mistborn: The Well of Ascension", "Mistborn", "The Final Empire")).toBeNull();
  });
  it("ignores edition notes and alternative titles in the catalogue title", () => {
    expect(wikiBaseTitle("Jane Eyre (Centennial Ed. HC)")).toBe("Jane Eyre");
    expect(wikiTitleMatch("Jane Eyre", "Jane Eyre (Centennial Ed. HC)")).toBe("base");
    expect(wikiTitleMatch("Frankenstein", "Frankenstein; or, The Modern Prometheus")).toBe("base");
  });
  it("accepts a generic subtitle on the article, not another book of the series", () => {
    expect(wikiTitleMatch("Runaway: Stories", "Runaway")).toBe("base");
    expect(wikiTitleMatch("Dune: House Atreides", "Dune")).toBeNull();
    expect(wikiTitleMatch("Chapterhouse: Dune", "Dune")).toBeNull();
  });
  it("rejects adaptations and single stories that share the title", () => {
    expect(wikiTitleMatch("Jane Eyre (film series)", "Jane Eyre")).toBeNull();
    expect(wikiTitleMatch("Dune (2021 film)", "Dune")).toBeNull();
    expect(wikiTitleMatch("Runaway (short story)", "Runaway")).toBeNull();
    expect(wikiTitleMatch("Redwall (novel series)", "Redwall")).toBe("base");
  });
});

describe("isSubtitledNonFiction", () => {
  it("takes the article under a non-fiction book's full title", () => {
    expect(isSubtitledNonFiction("The Gene: An Intimate History", "The Gene: An Intimate History is a book written by Siddhartha Mukherjee.", "The Gene")).toBe(true);
    expect(isSubtitledNonFiction("Endurance: Shackleton's Incredible Voyage", "Endurance is a 1959 non-fiction book by Alfred Lansing.", "Endurance")).toBe(true);
  });
  it("leaves another novel of the series alone", () => {
    expect(isSubtitledNonFiction("Dune: House Atreides", "Dune: House Atreides is a 1999 science fiction novel by Brian Herbert and Kevin J. Anderson.", "Dune")).toBe(false);
    expect(isSubtitledNonFiction("Mistborn: The Well of Ascension", "Mistborn: The Well of Ascension is a fantasy novel by Brandon Sanderson.", "Mistborn")).toBe(false);
    expect(isSubtitledNonFiction("Sapiens: A Brief History of Humankind", "Sapiens is a book by Yuval Noah Harari.", "Homo Deus")).toBe(false);
  });
});

describe("wikiPlot", () => {
  const article = (sections: string) => `Lead paragraph.\n\n\n${sections}\n\n\n== Reception ==\nWell received.`;
  it("prefers Plot over an earlier Premise", () => {
    expect(wikiPlot(article("== Premise ==\nShort teaser.\n\n\n== Conception ==\nNotes.\n\n\n== Plot ==\nThe whole story."))).toBe("The whole story.");
  });
  it("finds a plot that is a subsection and stops at the next heading of its level or above", () => {
    const text = article("== Narrative ==\n\n\n=== Characters ===\nBilbo.\n\n\n=== Plot ===\nThere and back again.\n\n\n== Concept ==\nBackground.");
    expect(wikiPlot(text)).toBe("There and back again.");
    expect(wikiPlot(article("== Narrative ==\n\n\n=== Plot ===\nPart one.\n\n\n=== Style ===\nPlain."))).toBe("Part one.");
  });
  it("keeps the text of nested parts and drops their headings", () => {
    const plot = wikiPlot(article("== Plot ==\nOpening.\n\n\n=== Part two ===\nMiddle."))!;
    expect(plot.split(/\n+/)).toEqual(["Opening.", "Middle."]);
  });
  it("falls back to Premise, and gives nothing when there is no such section", () => {
    expect(wikiPlot(article("== Premise ==\nShort teaser."))).toBe("Short teaser.");
    expect(wikiPlot(article("== Reviews ==\nA list."))).toBeUndefined();
    expect(wikiPlot(article("== Contents ==\nEight stories."))).toBe("Eight stories.");
  });
});
