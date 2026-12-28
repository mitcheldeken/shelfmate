import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const vSource = v.object({ id: v.string(), type: v.string(), url: v.optional(v.string()), text: v.string() });

export const vFeature = v.object({
  id: v.string(),
  score: v.union(v.number(), v.null()),
  basis: v.optional(v.string()),
  confidence: v.optional(v.string()),
  evidence: v.optional(v.string()),
  spoiler: v.optional(v.boolean()),
  spread: v.optional(v.number()),
  votes: v.optional(v.array(v.union(v.number(), v.null()))),
  sourceIds: v.optional(v.array(v.string())),
});

export default defineSchema({
  /** Restore journal and per-row ID map keep batches idempotent across reloads. */
  restoreRuns: defineTable({
    fileId: v.id("_storage"), phase: v.union(v.literal("rows"), v.literal("covers"), v.literal("done")),
    cursor: v.number(), total: v.number(), coverCursor: v.number(), coverTotal: v.number(),
    failures: v.number(), exportedAt: v.string(),
  }),
  restoreRows: defineTable({ runId: v.id("restoreRuns"), table: v.string(), oldId: v.string(), newId: v.string() })
    .index("by_run_table_old", ["runId", "table", "oldId"]),
  restoreFailures: defineTable({ runId: v.id("restoreRuns"), bookId: v.string(), message: v.string() })
    .index("by_run", ["runId"]),

  users: defineTable({ name: v.optional(v.string()), createdAt: v.number() }),

  books: defineTable({
    title: v.string(),
    subtitle: v.optional(v.string()),
    authors: v.array(v.string()),
    /** Everyone credited, with their role; `authors` mirrors the role "author" entries. */
    creators: v.optional(v.array(v.object({ name: v.string(), role: v.string() }))),
    /** Fields the owner corrected by hand; evidence refreshes never overwrite these. */
    locked: v.optional(v.array(v.string())),
    year: v.optional(v.number()),
    pages: v.optional(v.number()),
    isbn: v.optional(v.string()),
    olWorkKey: v.optional(v.string()),
    olCoverId: v.optional(v.number()),
    googleId: v.optional(v.string()),
    coverSourceUrl: v.optional(v.string()),
    coverStorageId: v.optional(v.id("_storage")),
    coverColor: v.optional(v.string()),
    /** Width / height of the cover image, so its space is held before the image has loaded. */
    coverAspect: v.optional(v.number()),
    description: v.optional(v.string()),
    subjects: v.array(v.string()),
    medium: v.string(),
    evidence: v.optional(v.array(vSource)),
    /** When the evidence pack last changed; judgements older than this were made on another pack. */
    evidenceAt: v.optional(v.number()),
    evidenceStatus: v.string(), // fetching | ready | failed
    councilStatus: v.string(), // awaiting | partial | scored
    addedAt: v.number(),
  })
    .index("by_added", ["addedAt"])
    .index("by_council", ["councilStatus"])
    .index("by_ol", ["olWorkKey"]),

  judgements: defineTable({
    bookId: v.id("books"),
    judge: v.string(),
    rubricVersion: v.string(),
    /** shared/prompt.ts PROMPT_VERSION the judge answered; absent on rows from before it existed ("1"). */
    promptVersion: v.optional(v.string()),
    identity: v.string(),
    familiarity: v.string(),
    oneLine: v.optional(v.string()),
    features: v.array(vFeature),
    tags: v.array(v.object({ id: v.string(), confidence: v.string() })),
    proposedTags: v.array(v.object({ label: v.string(), why: v.optional(v.string()) })),
    limitations: v.array(v.string()),
    warnings: v.optional(v.array(v.string())),
    createdAt: v.number(),
  }).index("by_book", ["bookId"]),

  enrichments: defineTable({
    bookId: v.id("books"),
    rubricVersion: v.string(),
    judges: v.array(v.string()),
    excluded: v.optional(v.array(v.object({ judge: v.string(), reason: v.string() }))),
    /** Judges in `judges` that scored too few features to count toward the quorum. */
    thin: v.optional(v.array(v.object({ judge: v.string(), scored: v.number(), of: v.number() }))),
    oneLine: v.optional(v.string()),
    features: v.array(vFeature),
    tags: v.array(v.object({ id: v.string(), votes: v.number(), of: v.number() })),
    proposedTags: v.array(v.string()),
    updatedAt: v.number(),
  }).index("by_book", ["bookId"]),

  lists: defineTable({ name: v.string(), color: v.string(), createdAt: v.number() }),
  listBooks: defineTable({ listId: v.id("lists"), bookId: v.id("books"), addedAt: v.number() })
    .index("by_list", ["listId"])
    .index("by_book", ["bookId"])
    .index("by_list_book", ["listId", "bookId"]),

  boards: defineTable({ name: v.string(), createdAt: v.number(), updatedAt: v.number() }),
  boardItems: defineTable({
    boardId: v.id("boards"),
    kind: v.string(), // book | note | zone
    bookId: v.optional(v.id("books")),
    listId: v.optional(v.id("lists")),
    text: v.optional(v.string()),
    color: v.optional(v.string()),
    x: v.number(),
    y: v.number(),
    w: v.optional(v.number()),
    h: v.optional(v.number()),
    z: v.number(),
  })
    .index("by_board", ["boardId"])
    .index("by_book", ["bookId"]),
  /** A read-after arrow between two books on a board: read `to` after `from`. */
  boardLinks: defineTable({ boardId: v.id("boards"), from: v.id("boardItems"), to: v.id("boardItems"), createdAt: v.number() }).index("by_board", ["boardId"]),

  /** Singleton: the T3 Code webhook that starts a council run on the owner's machine. */
  councilTrigger: defineTable({
    autoRun: v.boolean(),
    lastAt: v.optional(v.number()),
    lastSource: v.optional(v.string()), // button | auto
    lastOk: v.optional(v.boolean()), // unset while a send is in flight
    lastError: v.optional(v.string()),
    autoJob: v.optional(v.id("_scheduled_functions")),
  }),

  /** The owner's reaction to a book's fit: one row per book (shared/feedback.ts). */
  feedback: defineTable({
    bookId: v.id("books"),
    verdict: v.optional(v.string()), // too_high | right | too_low
    disputes: v.array(v.object({ feature: v.string(), kind: v.string() })), // kind: less | more | wrong
    note: v.optional(v.string()),
    /** The grade and the feature contributions the owner reacted to, for later calibration. */
    grade: v.union(v.number(), v.null()),
    drivers: v.array(v.object({ feature: v.string(), value: v.number() })),
    rubricVersion: v.string(),
    profileLabel: v.string(),
    updatedAt: v.number(),
  }).index("by_book", ["bookId"]),

  /** What the owner did with a weight proposal built from feedback; older signals stop counting. */
  tuning: defineTable({
    feature: v.string(),
    decision: v.string(), // applied | dismissed
    from: v.number(),
    to: v.optional(v.number()),
    at: v.number(),
  }),

  profile: defineTable({
    mbti: v.optional(v.string()),
    enneagram: v.optional(v.number()),
    wing: v.optional(v.number()),
    tritype: v.optional(v.array(v.number())),
    instincts: v.optional(v.array(v.string())),
    bigFive: v.optional(v.object({ O: v.optional(v.number()), C: v.optional(v.number()), E: v.optional(v.number()), A: v.optional(v.number()), N: v.optional(v.number()) })),
    overrides: v.optional(v.record(v.string(), v.number())),
    harmTolerance: v.optional(v.number()),
  }),
});
