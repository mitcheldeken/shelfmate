/**
 * A board's changes, each made and recorded for undo in one call. The canvas calls these instead of the mutations.
 *
 * An entry holds only ids and values, never component state, so the history outlives the screen: leave a board,
 * come back, and undo still works until the page is reloaded.
 */
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { createHistory, createIds, type Entry } from "./history";
import { isPending } from "./optimistic";

type Item = Doc<"boardItems">;
type Link = Doc<"boardLinks">;
type ItemId = Id<"boardItems">;
type Call<M extends FunctionReference<"mutation">> = (args: FunctionArgs<M>) => Promise<FunctionReturnType<M>>;

/** The mutations a board uses, as `useMutation` hands them out. */
export type BoardApi = {
  addItem: Call<typeof api.boards.addItem>;
  moveItems: Call<typeof api.boards.moveItems>;
  updateItem: Call<typeof api.boards.updateItem>;
  removeItems: Call<typeof api.boards.removeItems>;
  restoreItems: Call<typeof api.boards.restoreItems>;
  addLink: Call<typeof api.boards.addLink>;
  removeLink: Call<typeof api.boards.removeLink>;
  rename: Call<typeof api.boards.rename>;
  setMembership: Call<typeof api.lists.setMembership>;
};

export type Move = FunctionArgs<typeof api.boards.moveItems>["moves"][number];
export type ItemPatch = { text?: string; color?: string; listId?: Id<"lists"> | null };
export type Filed = { listId: Id<"lists">; bookId: Id<"books"> };
type NewItem = Omit<FunctionArgs<typeof api.boards.addItem>, "boardId">;

export type BoardSession = ReturnType<typeof createBoardSession>;

export function createBoardSession(boardId: Id<"boards">) {
  const history = createHistory();
  const ids = createIds();
  /** Items whose add is the latest entry: writing a new note's first text belongs to adding it. */
  const adds = new WeakMap<Entry, { id: ItemId; item: NewItem }>();
  let call!: BoardApi;

  const now = <T extends string>(id: T) => ids.resolve(id);
  /** The add entry of this item, if nothing has been done since. */
  const justAdded = (id: ItemId) => {
    const top = history.peek();
    const add = top && adds.get(top);
    return top && add && now(add.id) === id ? { entry: top, item: add.item } : null;
  };

  const session = {
    history,
    /** Hand over the mutations. Called on every render, so entries always reach a live client. */
    connect(mutations: BoardApi) {
      call = mutations;
    },

    add(item: NewItem) {
      const spec = { ...item };
      const made = call.addItem({ boardId, ...item });
      const entry = history.push({
        label: "add",
        undo: async () => {
          const id = await made;
          if (id) void call.removeItems({ ids: [now(id)] });
        },
        // An item that comes back gets a new id; every entry that knew the old one follows it from here.
        redo: async () => {
          const id = await made;
          if (!id) return;
          const [again] = await call.restoreItems({ boardId, items: [{ key: now(id), ...spec }], links: [] });
          if (again) ids.alias(id, again);
        },
      });
      made.then(
        (id) => (id ? void adds.set(entry, { id, item: spec }) : history.drop(entry)), // null: the book was already here
        () => history.drop(entry),
      );
      return made;
    },

    /** Remove items, remembering them and the links that go with them exactly as they are. */
    remove(items: Item[], links: Link[]) {
      const gone = items.filter((i) => !isPending(i._id));
      if (!gone.length) return;
      const goneIds = new Set<string>(gone.map((i) => i._id));
      const cut = links.filter((l) => goneIds.has(l.from) || goneIds.has(l.to));
      void call.removeItems({ ids: gone.map((i) => i._id) });
      history.push({
        label: "delete",
        undo: async () => {
          const made = await call.restoreItems({
            boardId,
            items: gone.map((i) => ({ key: now(i._id), kind: i.kind, bookId: i.bookId, listId: i.listId, text: i.text, color: i.color, x: i.x, y: i.y, w: i.w, h: i.h, z: i.z })),
            links: cut.map((l) => ({ from: now(l.from), to: now(l.to), createdAt: l.createdAt })),
          });
          made.forEach((id, n) => id && ids.alias(gone[n]._id, id));
        },
        redo: () => void call.removeItems({ ids: gone.map((i) => now(i._id)) }),
      });
    },

    /**
     * Move or resize. `before` and `after` list the same items. `filed` names the books this move puts into a list
     * (dropped inside a linked zone); undo takes them out again.
     */
    move(before: Move[], after: Move[], label: "move" | "resize" = "move", filed: Filed[] = []) {
      const same = (a: Move, b: Move | undefined) => !!b && a.id === b.id && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
      if (before.length === after.length && before.every((m, n) => same(m, after[n]))) return Promise.resolve();
      const at = (moves: Move[]) => moves.map((m) => ({ ...m, id: now(m.id) }));
      history.push({
        label,
        undo: () => {
          void call.moveItems({ moves: at(before) });
          for (const f of filed) void call.setMembership({ ...f, member: false });
        },
        redo: () => void call.moveItems({ moves: at(after) }),
      });
      return call.moveItems({ moves: after }).then(() => {});
    },

    /** Change an item's text, colour or linked list. `before` holds the same fields as they were. */
    update(id: ItemId, before: ItemPatch, after: ItemPatch, label: string) {
      void call.updateItem({ id, ...after });
      history.push({
        label,
        undo: () => void call.updateItem({ id: now(id), ...before }),
        redo: () => void call.updateItem({ id: now(id), ...after }),
      });
    },

    setText(item: Item, text: string, label = "edit") {
      if (text === (item.text ?? "")) return;
      const add = justAdded(item._id);
      if (add && !add.item.text) {
        add.item.text = text; // one step: undo takes the new note away, redo brings it back written
        return void call.updateItem({ id: item._id, text });
      }
      session.update(item._id, { text: item.text ?? "" }, { text }, label);
    },

    /** Remove a note that was left empty. One that was only just added leaves no trace in the history. */
    discard(item: Item, links: Link[]) {
      const add = justAdded(item._id);
      if (!add || add.item.text) return session.remove([item], links);
      history.drop(add.entry);
      void call.removeItems({ ids: [item._id] });
    },

    /** Draw a read-after arrow: read `to` after `from`. */
    link(from: ItemId, to: ItemId) {
      const createdAt = Date.now();
      const made = call.addLink({ boardId, from, to, createdAt });
      const entry = history.push({
        label: "link",
        undo: () => void call.removeLink({ boardId, from: now(from), to: now(to) }),
        redo: () => void call.addLink({ boardId, from: now(from), to: now(to), createdAt }),
      });
      made.then(
        (id) => id ?? history.drop(entry), // null: the server would not draw it
        () => history.drop(entry),
      );
      return made;
    },

    unlink(link: Pick<Link, "from" | "to" | "createdAt">) {
      const { from, to, createdAt } = link;
      void call.removeLink({ boardId, from, to });
      history.push({
        label: "delete",
        undo: () => void call.addLink({ boardId, from: now(from), to: now(to), createdAt }),
        redo: () => void call.removeLink({ boardId, from: now(from), to: now(to) }),
      });
    },

    rename(before: string, after: string) {
      void call.rename({ boardId, name: after });
      history.push({
        label: "rename",
        undo: () => void call.rename({ boardId, name: before }),
        redo: () => void call.rename({ boardId, name: after }),
      });
    },
  };
  return session;
}

const sessions = new Map<string, BoardSession>();

/** The board's history for this visit to the app: the same one every time the board is opened. */
export function boardSession(boardId: Id<"boards">) {
  let s = sessions.get(boardId);
  if (!s) sessions.set(boardId, (s = createBoardSession(boardId)));
  return s;
}

export const forgetBoard = (boardId: Id<"boards">) => void sessions.delete(boardId);

/**
 * The books a move files into a list: those that land inside a zone linked to a list they are not in yet.
 * Mirrors `moveItems` in convex/boards.ts.
 */
export function newlyFiled(items: Item[], moves: Move[], listsOf: (bookId: Id<"books">) => readonly string[] | undefined): Filed[] {
  const byId = new Map(moves.map((m) => [m.id, m]));
  const after = items.map((i) => {
    const m = byId.get(i._id);
    return m ? { ...i, x: Math.round(m.x), y: Math.round(m.y), w: m.w !== undefined ? Math.round(m.w) : i.w, h: m.h !== undefined ? Math.round(m.h) : i.h } : i;
  });
  const zones = after.filter((i) => i.kind === "zone" && i.listId);
  const filed: Filed[] = [];
  for (const it of after) {
    if (!byId.has(it._id) || it.kind !== "book" || !it.bookId) continue;
    const cx = it.x + 50, cy = it.y + 75;
    const lists = listsOf(it.bookId);
    for (const zn of zones) {
      const inside = cx > zn.x && cx < zn.x + (zn.w ?? 0) && cy > zn.y && cy < zn.y + (zn.h ?? 0);
      if (inside && lists && !lists.includes(zn.listId!) && !filed.some((f) => f.listId === zn.listId && f.bookId === it.bookId)) filed.push({ listId: zn.listId!, bookId: it.bookId });
    }
  }
  return filed;
}
