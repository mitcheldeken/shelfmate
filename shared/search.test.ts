import { afterEach, describe, expect, it, vi } from "vitest";
import { searchOpenLibrary, type SearchHit } from "../convex/sources";
import { bookKey, isbnOf, matchScore, mergeHits, normQuery } from "./search";

const hit = (source: "openlibrary" | "google", title: string, author: string, extra: Partial<SearchHit> = {}): SearchHit => ({
  key: `${source === "google" ? "g" : "ol"}:${title}:${author}:${extra.year ?? ""}`,
  title,
  authors: author ? [author] : [],
  subjects: [],
  source,
  ...(source === "openlibrary" ? { olWorkKey: `/works/${title}`, olCoverId: 1, coverUrl: "ol.jpg" } : { googleId: title, coverUrl: "g.jpg" }),
  ...extra,
});

describe("query helpers", () => {
  it("normalizes case and spacing", () => expect(normQuery("  The  Fifth Season ")).toBe("the fifth season"));
  it("recognizes ISBNs", () => {
    expect(isbnOf("978-1-63557-563-7")).toBe("9781635575637");
    expect(isbnOf("044117271x")).toBe("044117271X");
    expect(isbnOf("dune 1965")).toBeNull();
  });
  it("scores word-prefix matches over title and authors", () => {
    expect(matchScore("gideon the nin", { title: "Gideon the Ninth", authors: ["Tamsyn Muir"] })).toBe(1);
    expect(matchScore("perdido mieville", { title: "Perdido Street Station", authors: ["China Miéville"] })).toBe(1);
    expect(matchScore("gideon the nin", { title: "Wir Kinder vom Bahnhof Zoo", authors: ["Kai Hermann"] })).toBe(0);
  });
  it("keys the same book alike across providers and name orders", () => {
    expect(bookKey("Foundation", "Isaac Asimov")).toBe(bookKey("Foundation (Foundation, 1)", "Asimov Isaac"));
    expect(bookKey("The Fifth Season", "N. K. Jemisin")).toBe(bookKey("Fifth Season", "N.K. Jemisin"));
    expect(bookKey("Dune", "Frank Herbert")).not.toBe(bookKey("Dune: House Atreides", "Brian Herbert"));
    expect(bookKey("The", "A")).toBe("the|a");
  });
});

describe("mergeHits", () => {
  it("keeps the Open Library work for a duplicate and takes over what only Google knew", () => {
    const out = mergeHits("dune", [hit("openlibrary", "Dune", "Frank Herbert", { year: 1965 })], [hit("google", "Dune", "Frank Herbert", { year: 2005, isbn: "9780441013593", pages: 528 })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ source: "openlibrary", olWorkKey: "/works/Dune", year: 1965, isbn: "9780441013593", pages: 528, googleId: "Dune" });
  });
  it("gives the same list whichever provider is merged first", () => {
    const ol = [hit("openlibrary", "Anathem", "Neal Stephenson")];
    const g = [hit("google", "Anathem", "Neal Stephenson"), hit("google", "Anathem Companion", "Someone Else")];
    expect(mergeHits("anathem", ol, g).map((h) => h.source)).toEqual(["openlibrary", "google"]);
  });
  it("ranks full matches above provider noise, and Google above junk when Open Library misses", () => {
    const ol = [hit("openlibrary", "Wir Kinder vom Bahnhof Zoo", "Kai Hermann"), hit("openlibrary", "Bible", "Bible")];
    const g = [hit("google", "Gideon the Ninth", "Tamsyn Muir")];
    expect(mergeHits("gideon the nin", ol, g)[0].title).toBe("Gideon the Ninth");
  });
  it("demotes coverless Open Library stubs and prefers the duplicate that has a cover", () => {
    const stub = hit("openlibrary", "Embassytown", "", { olCoverId: undefined, coverUrl: undefined });
    const out = mergeHits("embassytown", [stub, hit("openlibrary", "Embassytown", "China Miéville")], []);
    expect(out.map((h) => h.authors[0])).toEqual(["China Miéville", undefined]);
    const twin = hit("openlibrary", "Foundation", "Asimov Isaac", { olCoverId: undefined, coverUrl: undefined, olWorkKey: "/works/stub" });
    expect(mergeHits("foundation", [twin, hit("openlibrary", "Foundation", "Isaac Asimov")], [])).toMatchObject([{ olWorkKey: "/works/Foundation" }]);
  });
  it("trusts the providers for ISBN queries", () => {
    const out = mergeHits("9781635575637", [hit("openlibrary", "Piranesi", "Susanna Clarke")], [hit("google", "Piranesi", "Susanna Clarke", { isbn: "9781635575637" })]);
    expect(out).toMatchObject([{ source: "openlibrary", isbn: "9781635575637" }]);
  });
});

describe("searchOpenLibrary", () => {
  afterEach(() => vi.unstubAllGlobals());
  type Doc = [title: string, author: string, editionTitle?: string];
  const docs = (...ds: Doc[]) =>
    new Response(
      JSON.stringify({
        docs: ds.map(([title, a, edition]) => ({
          key: `/works/${title}`,
          title,
          author_name: [a],
          cover_i: 7,
          language: ["fre", "eng"],
          ...(edition ? { editions: { docs: [{ title: edition, language: ["eng"] }] } } : {}),
        })),
      }),
    );
  const stub = (answer: (url: string) => Response) => {
    const fetchMock = vi.fn(async (url: string) => answer(decodeURIComponent(url)));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("routes ISBNs to isbn= and stamps the ISBN on the work", async () => {
    const fetchMock = stub(() => docs(["Piranesi", "Susanna Clarke"]));
    const out = await searchOpenLibrary("978-1635575637");
    expect(String(fetchMock.mock.calls[0][0])).toContain("search.json?isbn=9781635575637&");
    expect(out).toMatchObject([{ title: "Piranesi", isbn: "9781635575637", language: "English", olWorkKey: "/works/Piranesi" }]);
  });
  it("makes one lean request when the top hit matches", async () => {
    const fetchMock = stub(() => docs(["Dune", "Frank Herbert"], ["Dune Messiah", "Frank Herbert"]));
    expect((await searchOpenLibrary("dune")).map((h) => h.title)).toEqual(["Dune", "Dune Messiah"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("editions");
  });
  it("asks again right away when the first request fails", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValueOnce(docs(["Dune", "Frank Herbert"]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchOpenLibrary("dune")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("finds a half-typed title through a prefix wildcard", async () => {
    const fetchMock = stub((url) => (url.includes("nin*") ? docs(["Bible", "Bible"], ["Gideon the Ninth", "Tamsyn Muir"]) : docs(["Zoo", "Kai Hermann"])));
    expect((await searchOpenLibrary("gideon the nin")).map((h) => h.title)).toEqual(["Gideon the Ninth", "Zoo", "Bible"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it("shows a translated work under the edition title that was searched for", async () => {
    stub((url) => (url.includes("editions") ? docs(["三体", "刘慈欣", "The Three-Body  Problem"]) : docs(["三体", "刘慈欣"], ["Three-Body Problem Series", "刘慈欣"])));
    const out = await searchOpenLibrary("three body problem");
    expect(out.map((h) => h.title)).toEqual(["The Three-Body Problem", "Three-Body Problem Series"]);
    expect(out[0].olWorkKey).toBe("/works/三体");
  });
  it("keeps Open Library's order when the follow-ups find nothing better", async () => {
    stub((url) => (url.includes("*") ? docs() : docs(["Zoo", "Kai Hermann"], ["Bible", "Bible"])));
    expect((await searchOpenLibrary("gideon the nin")).map((h) => h.title)).toEqual(["Zoo", "Bible"]);
  });
  it("fails when both attempts fail", async () => {
    stub(() => new Response("", { status: 503 }));
    await expect(searchOpenLibrary("dune")).rejects.toThrow("Open Library 503");
  });
});
