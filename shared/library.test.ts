import { describe, expect, it } from "vitest";
import { computeFit, type Profile } from "./fit";
import { explainBook, librarySnapshot, type LibraryInput } from "./library";
import { BASELINES, CORE_FEATURES } from "./rubric";

const PROFILE: Profile = { mbti: "ESFJ", enneagram: 2, wing: 1 };
const features = (scores: Record<string, number | null>, extra: Record<string, object> = {}) =>
  CORE_FEATURES.map((f) => ({
    id: f.id,
    score: f.id in scores ? scores[f.id] : BASELINES[f.id],
    basis: "pack",
    confidence: "high",
    evidence: `evidence for ${f.id}`,
    sourceIds: ["S1"],
    ...extra[f.id],
  }));
const book = (id: string, title: string, extra: object = {}) => ({
  _id: id,
  title,
  authors: ["An Author"],
  evidenceStatus: "ready",
  councilStatus: "scored",
  addedAt: Date.UTC(2026, 10, 1),
  ...extra,
});
const enrichment = (bookId: string, scores: Record<string, number | null>, extra: Record<string, object> = {}) => ({
  bookId,
  judges: ["claude-opus", "gpt-6.1-sol"],
  oneLine: `About ${bookId}`,
  features: features(scores, extra),
  tags: [{ id: "chosen-one", votes: 2, of: 2 }, { id: "made-up-tag", votes: 1, of: 2 }],
});

const input = (over: Partial<LibraryInput> = {}): LibraryInput => ({
  books: [
    book("weak", "Formula", { addedAt: Date.UTC(2026, 10, 3) }),
    book("new", "Unjudged", { councilStatus: "awaiting", addedAt: Date.UTC(2026, 10, 9) }),
    book("strong", "Hearth", { year: 2006, pages: 384, description: "A long description." }),
  ],
  enrichments: [
    enrichment("weak", { warmth: 0, bleakness: 4 }),
    enrichment("strong", { warmth: 4, collective: 4, emotional_intensity: 4, bleakness: 0 }, { collective: { spoiler: true }, warmth: { spread: 2, votes: [3, 5] } }),
  ],
  lists: [
    { _id: "l2", name: "Later", createdAt: 2 },
    { _id: "l1", name: "Read next", createdAt: 1 },
  ],
  listBooks: [{ listId: "l1", bookId: "strong" }, { listId: "gone", bookId: "strong" }],
  boards: [{ _id: "b1", name: "2027" }],
  boardItems: [
    { boardId: "b1", kind: "book", bookId: "strong" },
    { boardId: "b1", kind: "book", bookId: "weak" },
    { boardId: "b1", kind: "note" },
  ],
  profile: PROFILE,
  ...over,
});

describe("librarySnapshot", () => {
  const lib = librarySnapshot(input());

  it("orders best fit first, with ungraded books last", () => {
    expect(lib.books.map((b) => b.bookId)).toEqual(["strong", "weak", "new"]);
  });

  it("gives every book the grade the app shows", () => {
    const strong = lib.books[0];
    const fit = computeFit(input().enrichments[1].features as never, PROFILE);
    expect(strong.grade).toBe(fit.grade);
    expect(strong.band).toBe(fit.band);
    expect(strong.grade).toBeGreaterThan(lib.books[1].grade!);
  });

  it("says which way each reason cuts", () => {
    const [strong, weak] = lib.books;
    expect(strong.for).toContain("Groups & belonging 4/4");
    expect(strong.for).toContain("Bleakness 0/4 (disliked)");
    expect(weak.against).toContain("Warmth 0/4");
    expect(weak.against).toContain("Bleakness 4/4 (disliked)");
  });

  it("leaves an unjudged book without a grade or reasons", () => {
    expect(lib.books[2]).toMatchObject({ status: "awaiting", judges: 0, grade: null, band: null, for: [], against: [], tags: [] });
  });

  it("names tags, lists and boards the way the owner sees them", () => {
    expect(lib.books[0]).toMatchObject({ tags: ["Chosen one", "made-up-tag"], lists: ["Read next"], boards: ["2027"], added: "2026-11-01" });
    expect(lib.lists).toEqual([
      { listId: "l1", name: "Read next", books: 1 },
      { listId: "l2", name: "Later", books: 0 },
    ]);
    expect(lib.boards).toEqual([{ boardId: "b1", name: "2027", books: 2 }]);
    expect(lib.counts).toEqual({ books: 3, scored: 2, partial: 0, awaiting: 1, fiction: 3, nonfiction: 0 });
  });

  it("counts only judges that scored enough of the rubric, and names the thin ones", () => {
    const base = input();
    const thin = [{ judge: "gpt-6.1-sol", scored: 3, of: 26 }];
    const enrichments = base.enrichments.map((e) => (e.bookId === "strong" ? { ...e, thin } : e));
    const partly = { ...base, enrichments };
    expect(librarySnapshot(partly).books.find((b) => b.bookId === "strong")?.judges).toBe(1);
    expect(explainBook(partly, "strong")).toMatchObject({ judges: ["claude-opus", "gpt-6.1-sol"], thinJudges: thin });
    expect(explainBook(base, "strong")?.thinJudges).toBeUndefined();
  });

  it("says which shelf each book stands on", () => {
    const base = input();
    const mixed = { ...base, books: base.books.map((b) => (b._id === "weak" ? { ...b, medium: "nonfiction_book" } : b)) };
    const snap = librarySnapshot(mixed);
    expect(snap.counts).toMatchObject({ fiction: 2, nonfiction: 1 });
    expect(snap.books.find((b) => b.bookId === "weak")?.kind).toBe("non-fiction");
    expect(snap.books.find((b) => b.bookId === "strong")?.kind).toBe("fiction");
    expect(explainBook(mixed, "weak")?.kind).toBe("non-fiction");
    expect(snap.scale).toMatch(/never across/);
  });

  it("grades nothing without a profile", () => {
    const blank = librarySnapshot(input({ profile: {} }));
    expect(blank.profile).toBeNull();
    expect(blank.books.every((b) => b.grade === null && b.band === null)).toBe(true);
    // Still the judges' description of each book: tags do not depend on the profile.
    expect(blank.books.find((b) => b.bookId === "strong")!.tags).toContain("Chosen one");
  });

  it("stays small enough to hand over whole", () => {
    const many = input();
    many.books = Array.from({ length: 300 }, (_, i) => book(`b${i}`, `Book ${i}`));
    many.enrichments = many.books.map((b) => enrichment(b._id, { warmth: 4, collective: 3 }));
    expect(JSON.stringify(librarySnapshot(many)).length).toBeLessThan(300 * 700);
  });
});

describe("explainBook", () => {
  const detail = explainBook(input(), "strong")!;

  it("returns null for a book that is not on the shelf", () => {
    expect(explainBook(input(), "nope")).toBeNull();
  });

  it("carries the evidence behind each reason", () => {
    const warmth = detail.fit!.for.find((c) => c.feature === "warmth")!;
    expect(warmth).toMatchObject({ label: "Warmth", score: 4, evidence: "evidence for warmth" });
    expect(warmth.mattersTo).toEqual(expect.arrayContaining(["Fe", "2"]));
    expect(warmth.weight).toBeGreaterThan(0);
  });

  it("withholds evidence the judges marked as a spoiler", () => {
    const collective = detail.fit!.for.find((c) => c.feature === "collective")!;
    expect(collective).toMatchObject({ spoiler: true });
    expect(collective).not.toHaveProperty("evidence");
    expect(JSON.stringify(detail)).not.toContain("evidence for collective");
  });

  it("lists every visible rubric feature with the judges' disagreement", () => {
    expect(detail.features.map((f) => f.id)).toEqual(CORE_FEATURES.filter((f) => !f.hidden).map((f) => f.id));
    expect(detail.features.find((f) => f.id === "warmth")).toMatchObject({ spread: 2, votes: [3, 5] });
  });

  it("describes an unjudged book without inventing a fit", () => {
    expect(explainBook(input(), "new")).toMatchObject({ status: "awaiting", fit: null, features: [], tags: [], judges: [] });
  });
});
