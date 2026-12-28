import { describe, expect, it } from "vitest";
import { guessMedium } from "./medium";

const m = (input: Parameters<typeof guessMedium>[0]) => guessMedium(input)?.medium ?? null;

describe("guessMedium", () => {
  it("keeps novels whose subjects name history or places as fiction", () => {
    expect(m({ subjects: ["Fiction", "History", "Thomas Cromwell", "Great Britain"], categories: ["Fiction"] })).toBe("fiction_book");
    expect(m({ subjects: ["Science fiction", "Planets", "Ecology"], categories: [] })).toBe("fiction_book");
    expect(m({ subjects: [], categories: ["Fiction / Science Fiction / General"] })).toBe("fiction_book");
  });

  it("recognises non-fiction from Google categories and catalogue subjects", () => {
    expect(m({ subjects: [], categories: ["Science"] })).toBe("nonfiction_book");
    expect(m({ subjects: ["Popular works", "Human evolution"], categories: ["History"] })).toBe("nonfiction_book");
    expect(m({ subjects: ["Biography", "Mountaineering"], categories: ["Biography & Autobiography"] })).toBe("nonfiction_book");
    expect(m({ subjects: ["Juvenile nonfiction"], categories: [] })).toBe("nonfiction_book");
  });

  it("uses the Wikipedia lead", () => {
    expect(m({ lead: "Sapiens: A Brief History of Humankind is a 2011 book by Yuval Noah Harari." })).toBe("nonfiction_book");
    expect(m({ lead: "The Very Hungry Caterpillar is a 1969 children's picture book by Eric Carle." })).toBeNull();
    expect(m({ lead: "Runaway: Stories is a collection of short stories by Alice Munro." })).toBe("fiction_book");
    expect(m({ lead: "In Cold Blood is a non-fiction novel by Truman Capote" })).toBe("nonfiction_book");
    expect(m({ subjects: ["Fiction"], categories: ["True Crime"], lead: "In Cold Blood is a non-fiction novel by Truman Capote" })).toBe("nonfiction_book");
    expect(m({ lead: "Educated is a 2018 memoir by the American author Tara Westover." })).toBe("nonfiction_book");
    expect(m({ lead: "Piranesi is a 2020 fantasy novel by Susanna Clarke." })).toBe("fiction_book");
  });

  it("reads a long subject list without any fiction mark as topics, and trade headings as non-fiction", () => {
    const topics = ["Post-traumatic stress disorder", "Treatment", "Physiopathology", "Therapy", "Psychotherapie", "Neurology", "Mental Health", "Neuroscience"];
    expect(m({ subjects: topics })).toBe("nonfiction_book");
    expect(m({ subjects: topics.slice(0, 5) })).toBeNull();
    expect(m({ subjects: [...topics, "Fiction"] })).toBe("fiction_book");
    expect(m({ subjects: ["Mental work", "Distraction", "BUSINESS & ECONOMICS / Time Management"] })).toBe("nonfiction_book");
    expect(m({ subjects: ["FICTION / Fantasy / Epic", "Magic"] })).toBe("fiction_book");
  });

  it("does not act on a tie or on no evidence", () => {
    expect(m({})).toBeNull();
    expect(m({ subjects: ["Fiction"], categories: ["Biography & Autobiography", "Science"] })).toBeNull();
  });
});
