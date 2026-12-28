import { expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { optimisticUpdateFor } from "../src/lib/optimistic";
import { board, books, lists } from "./fixtures";

// The client's hooks without a renderer: a query reads the current answer, a mutation is the function it returns.
vi.mock("react", async (original) => ({ ...(await original<object>()), useCallback: (f: unknown) => f, useSyncExternalStore: (_: unknown, read: () => unknown) => read() }));
const { useMutation, useQuery } = await import("./client");

type Ref = Parameters<typeof useMutation>[0];
const call = (ref: Ref, args: Record<string, unknown>) => useMutation(ref).withOptimisticUpdate(optimisticUpdateFor(ref) as never)(args);
const shelf = () => useQuery(api.books.list) as typeof books;
const all = () => useQuery(api.lists.all) as typeof lists;
const onBoard = (boardId: string) => useQuery(api.boards.get, { boardId }) as typeof board;

test("a query keeps returning the same object until something changes", () => {
  for (const q of [api.books.list, api.boards.all, api.council.queue]) expect(useQuery(q)).toBe(useQuery(q));
});

test("a new list gets a usable id and holds the book filed in it", async () => {
  const listId = await call(api.lists.create, { name: "Spring" });
  expect(listId).toMatch(/^sample-/);
  await call(api.lists.setMembership, { listId, bookId: "the-hobbit", member: true });
  expect(all().find((l) => l._id === listId)).toMatchObject({ name: "Spring", count: 1 });
  expect(shelf().find((b) => b._id === "the-hobbit")!.listIds).toEqual([listId]);
});

test("removing a book takes it off its lists and boards", async () => {
  await call(api.books.remove, { bookId: "beloved" });
  expect(shelf()).toHaveLength(books.length - 1);
  expect(onBoard(board.board._id).items.some((i) => i.bookId === "beloved")).toBe(false);
});

test("a board can be made from the lists, changed, undone and deleted", async () => {
  const boardId = (await useMutation(api.boards.create)({ name: "Mine", fromLists: true })) as string;
  const zones = onBoard(boardId).items.filter((i) => i.kind === "zone");
  expect(zones.map((z) => z.text)).toEqual(all().map((l) => l.name));
  const note = await call(api.boards.addItem, { boardId, kind: "note", text: "hi", x: 0, y: 0 });
  await call(api.boards.removeItems, { ids: [note] });
  const back = await call(api.boards.restoreItems, { boardId, items: [{ key: "k", kind: "note", text: "hi", x: 0, y: 0 }, { key: "gone", kind: "book", bookId: "beloved" as Id<"books">, x: 0, y: 0 }], links: [] });
  expect(back).toEqual([expect.stringMatching(/^sample-/), null]);
  await call(api.boards.remove, { boardId });
  expect(onBoard(boardId)).toBeNull();
});
