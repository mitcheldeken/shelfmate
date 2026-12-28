import { expect, test } from "vitest";
import { computeFit } from "../shared/fit";
import { TAG_BY_ID } from "../shared/tropes";
import { board, books, lists, profile } from "./fixtures";
import { pages } from "./static";

const graded = books.flatMap((b) => (b.enrichment ? [{ b, e: b.enrichment, fit: computeFit(b.enrichment.features as never, profile, b.medium) }] : []));

test("every reason a sample book shows has evidence, and every tag exists", () => {
  const missing = graded.flatMap(({ b, fit }) => [...fit.pros, ...fit.cons].filter((c) => !c.evidence).map((c) => `${b.title}: ${c.feature} ${c.score}`));
  expect(missing).toEqual([]);
  expect(graded.flatMap(({ e }) => e.tags.filter((t) => !TAG_BY_ID[t.id]))).toEqual([]);
});

test("the sample shelf spreads over the bands and has a book in every council state", () => {
  expect(new Set(graded.map(({ fit }) => fit.band)).size).toBeGreaterThanOrEqual(3);
  expect(new Set(books.map((b) => b.councilStatus))).toEqual(new Set(["awaiting", "partial", "scored"]));
});

test("every list and board has a page in the static build", () => {
  expect(pages).toEqual(expect.arrayContaining([...lists.map((l) => `lists/${l._id}`), `boards/${board.board._id}`]));
});
