// The shelf as an agent reads it, for answering questions about the library from T3 Code.
// `librarySnapshot` is every book with its fit for the owner, small enough to hand over whole;
// `explainBook` is one book with the evidence behind each score. Both mirror what the app shows.
import { BAND_FLOOR, MIN_COVERAGE, computeFit, hasProfile, profileLabel, type Band, type Contribution, type FeatureScore, type Profile } from "./fit";
import { kindOf } from "./kind";
import { rubricFor, type Medium } from "./rubric";
import { TAG_BY_ID } from "./tropes";

type Feature = {
  id: string;
  score: number | null;
  basis?: string;
  confidence?: string;
  evidence?: string;
  spoiler?: boolean;
  spread?: number;
  votes?: (number | null)[];
  sourceIds?: string[];
};

export type LibraryBook = {
  _id: string;
  title: string;
  subtitle?: string;
  authors: string[];
  creators?: { name: string; role: string }[];
  year?: number;
  pages?: number;
  description?: string;
  subjects?: string[];
  medium?: string;
  evidence?: { id: string; type: string; url?: string }[];
  evidenceStatus: string;
  councilStatus: string;
  addedAt: number;
};

export type LibraryEnrichment = {
  bookId: string;
  judges: string[];
  excluded?: { judge: string; reason: string }[];
  thin?: { judge: string; scored: number; of: number }[];
  oneLine?: string;
  features: Feature[];
  tags: { id: string; votes: number; of: number }[];
  proposedTags?: string[];
};

export type LibraryInput = {
  books: LibraryBook[];
  enrichments: LibraryEnrichment[];
  lists: { _id: string; name: string; createdAt: number }[];
  listBooks: { listId: string; bookId: string }[];
  boards: { _id: string; name: string }[];
  boardItems: { boardId: string; kind: string; bookId?: string }[];
  profile: Profile | null;
};

const SCALE =
  `Fit is a grade from 0 to 100 for the owner's profile: Strong from ${BAND_FLOOR.Strong}, Promising from ${BAND_FLOOR.Promising}, ` +
  `Mixed from ${BAND_FLOOR.Mixed}, Weak below. 50 is a book at the baseline on everything the profile weighs. ` +
  `grade is null when the book is not judged yet, when no profile is set, or when under ${MIN_COVERAGE * 100}% of what matters is known. ` +
  `for/against name rubric features with the judges' score from 0 to 4 for how much of it is in the book. ` +
  `Unmarked features are ones the profile likes; "(disliked)" marks ones it avoids, so a low score on a liked feature counts against. ` +
  `unknown lists features that matter and that the judges found no evidence for. The grade models personality fit; it is not a quality rating. ` +
  `kind is "fiction" or "non-fiction". The two are judged on different rubrics against different baselines, and the owner never weighs one ` +
  `against the other: rank, recommend and compare within one kind, never across.`;

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const kindName = (b: { medium?: string }) => (kindOf(b) === "nonfiction_book" ? "non-fiction" : "fiction");
const reason = (c: Contribution) => `${c.label} ${c.score}/4${c.weight < 0 ? " (disliked)" : ""}`;
const tagLabel = (id: string) => TAG_BY_ID[id]?.label ?? id;

function index(input: LibraryInput) {
  const enrichment = new Map(input.enrichments.map((e) => [e.bookId, e]));
  const listName = new Map(input.lists.map((l) => [l._id, l.name]));
  const boardName = new Map(input.boards.map((b) => [b._id, b.name]));
  const lists = new Map<string, string[]>();
  for (const lb of input.listBooks) {
    const name = listName.get(lb.listId);
    if (name !== undefined) lists.set(lb.bookId, [...(lists.get(lb.bookId) ?? []), name]);
  }
  const boards = new Map<string, string[]>();
  for (const it of input.boardItems) {
    const name = boardName.get(it.boardId);
    if (it.kind !== "book" || !it.bookId || name === undefined) continue;
    const cur = boards.get(it.bookId) ?? [];
    if (!cur.includes(name)) boards.set(it.bookId, [...cur, name]);
  }
  const profile = hasProfile(input.profile) ? input.profile : null;
  const medium = new Map(input.books.map((b) => [b._id, b.medium]));
  const fitOf = (bookId: string) => {
    const e = enrichment.get(bookId);
    return e && profile ? computeFit(e.features as FeatureScore[], profile, medium.get(bookId)) : null;
  };
  return { enrichment, lists, boards, profile, fitOf };
}

export function librarySnapshot(input: LibraryInput) {
  const ix = index(input);
  const rows = input.books.map((b) => ({ b, e: ix.enrichment.get(b._id), fit: ix.fitOf(b._id) }));
  // The shelf's own "best fit" order: graded books from the top grade down, ungraded ones after, newest first.
  rows.sort(
    (x, y) =>
      Number(y.fit?.grade != null) - Number(x.fit?.grade != null) ||
      (y.fit?.grade ?? 0) - (x.fit?.grade ?? 0) ||
      (y.fit?.fit ?? 0) - (x.fit?.fit ?? 0) ||
      y.b.addedAt - x.b.addedAt,
  );
  const count = (status: string) => input.books.filter((b) => b.councilStatus === status).length;
  return {
    profile: ix.profile ? { label: profileLabel(ix.profile), ...ix.profile } : null,
    scale: SCALE,
    counts: {
      books: input.books.length,
      scored: count("scored"),
      partial: count("partial"),
      awaiting: count("awaiting"),
      fiction: input.books.filter((b) => kindOf(b) === "fiction_book").length,
      nonfiction: input.books.filter((b) => kindOf(b) === "nonfiction_book").length,
    },
    lists: [...input.lists]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((l) => ({ listId: l._id, name: l.name, books: input.listBooks.filter((x) => x.listId === l._id).length })),
    boards: input.boards.map((b) => ({
      boardId: b._id,
      name: b.name,
      books: input.boardItems.filter((i) => i.boardId === b._id && i.kind === "book").length,
    })),
    books: rows.map(({ b, e, fit }) => ({
      bookId: b._id,
      title: b.title,
      subtitle: b.subtitle,
      authors: b.authors,
      year: b.year,
      pages: b.pages,
      /** Which shelf it stands on. Grades are only comparable within one kind. */
      kind: kindName(b),
      added: day(b.addedAt),
      status: b.councilStatus,
      /** Judges that scored enough of the rubric to count; two make a book "scored". */
      judges: e ? e.judges.length - (e.thin?.length ?? 0) : 0,
      grade: fit?.grade ?? null,
      band: (fit?.band ?? null) as Band | null,
      known: fit ? Math.round(fit.coverage * 100) : undefined,
      oneLine: e?.oneLine,
      for: fit?.pros.map(reason) ?? [],
      against: fit?.cons.map(reason) ?? [],
      unknown: fit?.unknown.map((c) => c.label) ?? [],
      harmFlag: fit?.harmFlag || undefined,
      tags: (e?.tags ?? []).map((t) => tagLabel(t.id)),
      lists: ix.lists.get(b._id) ?? [],
      boards: ix.boards.get(b._id) ?? [],
    })),
  };
}

export type LibrarySnapshot = ReturnType<typeof librarySnapshot>;

/** One book in full. Evidence the judges marked as a spoiler is withheld: the shelf is a wishlist of unread books. */
export function explainBook(input: LibraryInput, bookId: string) {
  const b = input.books.find((x) => x._id === bookId);
  if (!b) return null;
  const ix = index(input);
  const e = ix.enrichment.get(bookId);
  const fit = ix.fitOf(bookId);
  const feature = new Map((e?.features ?? []).map((f) => [f.id, f]));
  const sourceOf = new Map((b.evidence ?? []).map((s) => [s.id, s]));
  const evidence = (id: string) => {
    const f = feature.get(id);
    if (!f?.evidence) return {};
    return f.spoiler ? { spoiler: true as const } : { evidence: f.evidence };
  };
  const contribution = (c: Contribution) => ({
    feature: c.feature,
    label: c.label,
    score: c.score,
    /** How much the profile cares, from -3 (avoids) to +3 (seeks). */
    weight: Math.round(c.weight * 100) / 100,
    mattersTo: c.sources,
    basis: c.basis,
    ...evidence(c.feature),
    sources: c.sourceIds.map((id) => sourceOf.get(id)?.url ?? id),
  });
  return {
    bookId: b._id,
    title: b.title,
    subtitle: b.subtitle,
    authors: b.authors,
    creators: b.creators?.filter((c) => c.role !== "author"),
    year: b.year,
    pages: b.pages,
    description: b.description,
    subjects: b.subjects?.slice(0, 12),
    kind: kindName(b),
    added: day(b.addedAt),
    status: b.councilStatus,
    evidenceStatus: b.evidenceStatus,
    oneLine: e?.oneLine,
    judges: e?.judges ?? [],
    excludedJudges: e?.excluded?.length ? e.excluded : undefined,
    /** Judges whose few votes are in the scores but who scored too little of the rubric to count. */
    thinJudges: e?.thin?.length ? e.thin : undefined,
    scale: SCALE,
    profile: ix.profile ? profileLabel(ix.profile) : null,
    fit: fit && {
      grade: fit.grade,
      band: fit.band,
      known: Math.round(fit.coverage * 100),
      harmFlag: fit.harmFlag,
      for: fit.pros.map(contribution),
      against: fit.cons.map(contribution),
      unknown: fit.unknown.map((c) => ({ feature: c.feature, label: c.label, weight: Math.round(c.weight * 100) / 100, mattersTo: c.sources })),
    },
    features: e
      ? rubricFor((b.medium ?? "fiction_book") as Medium)
          .filter((f) => !f.hidden)
          .map((f) => {
            const s = feature.get(f.id);
            return {
              id: f.id,
              label: f.label,
              definition: f.definition,
              score: s?.score ?? null,
              /** Highest minus lowest judge score; 2 or more means the judges disagreed. */
              spread: s?.spread,
              votes: s?.votes,
              basis: s?.basis,
              ...evidence(f.id),
            };
          })
      : [],
    tags: (e?.tags ?? []).map((t) => ({ id: t.id, label: tagLabel(t.id), category: TAG_BY_ID[t.id]?.category, votes: t.votes, of: t.of })),
    proposedTags: e?.proposedTags?.length ? e.proposedTags : undefined,
    lists: ix.lists.get(bookId) ?? [],
    boards: ix.boards.get(bookId) ?? [],
  };
}
