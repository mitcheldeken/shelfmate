import { afterEach, describe, expect, it, vi } from "vitest";
import { appleCovers } from "../convex/sources";

const EN = "The award-winning novel of a man who lives in the House, a world of endless halls and the tides that sweep through them.";
const IT = "Piranesi vive nella Casa. Forse da sempre. Giorno dopo giorno ne esplora gli infiniti saloni, i corridoi e le scale.";
const hit = (trackId: number, trackName: string, artistName: string, description = EN, userRatingCount = 0) => ({
  trackId,
  trackName,
  artistName,
  description,
  userRatingCount,
  releaseDate: "2020-09-15T07:00:00Z",
  artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/x/${trackId}.jpg/100x100bb.jpg`,
});

function stubItunes(results: ReturnType<typeof hit>[]) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ results }), { status: 200 })));
}

afterEach(() => vi.unstubAllGlobals());

describe("appleCovers", () => {
  it("keeps English matches of the same title and author, most-rated first, at 800×1200", async () => {
    stubItunes([
      hit(1, "Piranesi", "Susanna Clarke", EN, 40),
      hit(2, "Piranesi", "Susanna Clarke", IT, 900), // translation
      hit(3, "Piranesi (Deluxe Edition)", "Susanna Clarke", EN, 5000),
      hit(4, "Piranesi", "Someone Else", EN, 10),
    ]);
    const r = await appleCovers({ title: "Piranesi", author: "Susanna Clarke" });
    expect(r.map((c) => c.key)).toEqual(["apple:3", "apple:1"]);
    expect(r[0].url).toMatch(/\/800x1200bb\.jpg$/);
    expect(r[0].thumb).toMatch(/\/200x300bb\.jpg$/);
    expect(r[0].source).toBe("apple");
  });

  it("does not confuse sequels, series titles or collections with the book", async () => {
    stubItunes([
      hit(1, "Dune: House Atreides", "Brian Herbert & Kevin J. Anderson"),
      hit(2, "Chapterhouse: Dune", "Frank Herbert"),
      hit(3, "Frank Herbert's Dune Saga Collection: Books 1-3", "Frank Herbert"),
      hit(4, "Dune", "Frank Herbert"),
    ]);
    const r = await appleCovers({ title: "Dune", author: "Frank Herbert" });
    expect(r.map((c) => c.key)).toEqual(["apple:4"]);
  });

  it("returns nothing when the store is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await appleCovers({ title: "Dune", author: "Frank Herbert" })).toEqual([]);
  });
});
