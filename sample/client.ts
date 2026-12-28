/**
 * Stands in for `convex/react` and `@convex-dev/auth` in sample mode (see vite.config.ts). Queries answer from
 * the fixtures. Mutations run the app's own optimistic updates (src/lib/optimistic.ts) and keep the result in
 * memory, so lists, boards, feedback and the profile can be changed until the page is reloaded. The interface
 * hides what needs a server: searching the catalogues, running judges, covers, export and sign-in.
 */
import { createElement, Fragment, useCallback, useSyncExternalStore, type ReactNode } from "react";
import type { OptimisticLocalStore, OptimisticUpdate } from "convex/browser";
import { getFunctionName, type FunctionReference, type FunctionReturnType } from "convex/server";
import type { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { layOutLists } from "../shared/boardLayout";
import { QUORUM } from "../shared/council";
import { FEATURE_BY_ID, RUBRIC_VERSION } from "../shared/rubric";
import { board, books, lists, profile } from "./fixtures";

type Args = Record<string, unknown>;
type Board = NonNullable<FunctionReturnType<typeof api.boards.get>>;
type Card = FunctionReturnType<typeof api.boards.all>[number];

const initial = {
  books,
  lists,
  boards: [board],
  profile: { _id: "sample-profile", _creationTime: 0, ...profile } as Args,
  feedback: { feedback: [] as Args[], decisions: [] as Args[] },
};
type State = typeof initial;

/** What convex/boards.ts `all` returns for a board: its name and a small preview. */
function card({ board, items }: Board, shelf: State["books"]): Card {
  const of = (kind: string) => items.filter((i) => i.kind === kind);
  const colorOf = (id?: string) => shelf.find((b) => b._id === id)?.coverColor;
  return {
    ...board,
    bookCount: of("book").length,
    preview: {
      zones: of("zone").map((i) => ({ x: i.x, y: i.y, w: i.w ?? 400, h: i.h ?? 260, color: i.color })),
      notes: of("note").map((i) => ({ x: i.x, y: i.y, w: i.w ?? 216 })),
      books: of("book").slice(0, 18).map((i) => ({ x: i.x, y: i.y, z: i.z, coverUrl: null, color: colorOf(i.bookId) })),
    },
  };
}

/** Answers worked out from the state once per change: a query must return the same object until something changes. */
function derive(s: State) {
  const count = (status: string) => s.books.filter((b) => b.councilStatus === status).length;
  return {
    boards: s.boards.map((b) => card(b, s.books)),
    queue: { awaiting: count("awaiting"), partial: count("partial"), scored: count("scored"), rubricVersion: RUBRIC_VERSION, quorum: QUORUM, featureCount: Object.keys(FEATURE_BY_ID).length },
  };
}

let state = initial;
let derived = derive(state);
const listeners = new Set<() => void>();
const trigger = { configured: false, autoRun: false };

const queries: Record<string, (s: State, args: Args) => unknown> = {
  "books:list": (s) => s.books,
  "books:get": (s, { bookId }) => s.books.find((b) => b._id === bookId) ?? null,
  "lists:all": (s) => s.lists,
  "profile:get": (s) => s.profile,
  "feedback:all": (s) => s.feedback,
  "council:queue": () => derived.queue,
  "council:trigger": () => trigger,
  "boards:all": () => derived.boards,
  "boards:get": (s, { boardId }) => s.boards.find((b) => b.board._id === boardId) ?? null,
};

/** Where an optimistic update's result goes. Queries missing here are derived from the others and need no write. */
const writes: Record<string, (s: State, args: Args, value: never) => Partial<State>> = {
  "books:list": (_, __, books: State["books"]) => ({ books }),
  "books:get": (s, { bookId }, book: State["books"][number]) => ({ books: s.books.map((b) => (b._id === bookId ? book : b)) }),
  "lists:all": (_, __, lists: State["lists"]) => ({ lists }),
  "profile:get": (_, __, profile: Args) => ({ profile }),
  "feedback:all": (_, __, feedback: State["feedback"]) => ({ feedback }),
  "boards:all": (s, _, cards: Card[]) => ({ boards: s.boards.filter((b) => cards.some((c) => c._id === b.board._id)) }),
  "boards:get": (s, { boardId }, next: Board) => ({ boards: s.boards.map((b) => (b.board._id === boardId ? next : b)) }),
};

let made = 0;

/** Give the rows an update created real ids, as the server would. Untouched parts keep their identity. */
function confirm<T>(value: T, ids: Map<string, string>): T {
  if (typeof value === "string") {
    if (!value.startsWith("pending:")) return value;
    if (!ids.has(value)) ids.set(value, `sample-${++made}`);
    return ids.get(value) as T;
  }
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value).map(([k, v]) => [k, confirm(v, ids)] as const);
  if (entries.every(([k, v]) => v === (value as Args)[k])) return value;
  return (Array.isArray(value) ? entries.map(([, v]) => v) : Object.fromEntries(entries)) as T;
}

function commit(next: State) {
  state = next;
  derived = derive(state);
  for (const l of listeners) l();
}

/** Run an optimistic update for good. Returns the ids given to the rows it created, by the id it gave them. */
function run(update: OptimisticUpdate<never>, args: Args) {
  let draft = state;
  const store = {
    getQuery: (q: FunctionReference<"query">, a: Args = {}) => queries[getFunctionName(q)]?.(draft, a) ?? undefined,
    getAllQueries: (q: FunctionReference<"query">) => {
      const name = getFunctionName(q);
      if (name === "boards:get") return draft.boards.map((value) => ({ args: { boardId: value.board._id }, value }));
      if (name === "books:get") return draft.books.map((value) => ({ args: { bookId: value._id }, value }));
      return [];
    },
    setQuery: (q: FunctionReference<"query">, a: Args, value: unknown) => {
      draft = { ...draft, ...writes[getFunctionName(q)]?.(draft, a, value as never) };
    },
  };
  update(store as unknown as OptimisticLocalStore, args as never);
  const ids = new Map<string, string>();
  commit(confirm(draft, ids));
  return ids;
}

/** Making a board has no optimistic update, because the app waits for its id. Mirrors convex/boards.ts `create`. */
function createBoard({ name, fromLists }: { name: string; fromLists?: boolean }) {
  const _id = `sample-${++made}` as Id<"boards">;
  const now = Date.now();
  const held = state.lists.map((l) => ({ id: l._id, name: l.name, color: l.color, books: state.books.filter((b) => b.listIds.includes(l._id)).map((b) => b._id) }));
  const items = (fromLists ? layOutLists(held) : []).map((i) => ({ ...i, _id: `sample-${++made}` as Id<"boardItems">, _creationTime: now, boardId: _id }));
  commit({ ...state, boards: [{ board: { _id, _creationTime: now, name, createdAt: now, updatedAt: now }, items, links: [] }, ...state.boards] });
  return _id;
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useQuery(query: FunctionReference<"query">, args: Args | "skip" = {}) {
  return useSyncExternalStore(subscribe, () => (args === "skip" ? undefined : queries[getFunctionName(query)]?.(state, args)));
}

export function useMutation(mutation: FunctionReference<"mutation">) {
  const name = getFunctionName(mutation);
  const withOptimisticUpdate = useCallback(
    (update: OptimisticUpdate<never>) => async (args: Args = {}) => {
      const ids = run(update, args);
      // Undo needs to know which of the restored items came back, in the order given.
      if (name === "boards:restoreItems") return (args.items as { key: string }[]).map(({ key }) => ids.get(`pending:restore:${key}`) ?? null);
      return ids.values().next().value ?? null;
    },
    [name],
  );
  const plain = useCallback(async (args: Args = {}) => (name === "boards:create" ? createBoard(args as { name: string }) : unavailable()), [name]);
  return Object.assign(plain, { withOptimisticUpdate });
}

const unavailable = async (): Promise<never> => {
  throw new Error("Not available with sample data.");
};
const SESSION = { isLoading: false, isAuthenticated: true };
export const useAction = () => unavailable;
export const useConvex = () => ({ query: unavailable, mutation: unavailable, action: unavailable });
export const useConvexAuth = () => SESSION;

export class ConvexReactClient {
  connectionState = () => ({ hasInflightRequests: false });
}

export const ConvexAuthProvider = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children);
export const useAuthActions = () => ({ signOut: unavailable });
export const useSignInWithUsernamePassword = () => ({ pending: false, signIn: unavailable });
export const useSignUpWithUsernamePassword = () => ({ pending: false, signUp: unavailable });
