import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/live";
import { ArrowLeft, ArrowRight, Grid3x3, Hand, Library as LibraryIcon, Maximize, Minus, MousePointer2, Plus, RectangleHorizontal, Redo2, Search, Spline, StickyNote, Trash2, Undo2, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { PALETTE } from "../../shared/palette";
import { Book } from "@/components/Book";
import { BandPill } from "@/components/Fit";
import { bookStatus } from "@/components/BookCard";
import { useAddTarget } from "@/components/CommandPalette";
import { arrowBetween, type Box } from "@/lib/arrow";
import { boardSession, forgetBoard, newlyFiled, type Move } from "@/lib/boardHistory";
import { useProfile, type ShelfBook } from "@/lib/data";
import { isPending } from "@/lib/optimistic";
import { SAMPLE } from "@/lib/sample";
import { COMPACT, PHONE, useMedia } from "@/lib/viewport";

export const Route = createFileRoute("/boards/$boardId")({ component: BoardPage });

type Item = Doc<"boardItems">;
type ItemId = Id<"boardItems">;
type Link = Doc<"boardLinks">;
type Placed = Item & { x: number; y: number };
type Tool = "select" | "hand" | "zone" | "note" | "link";
type View = { x: number; y: number; k: number };
type Rect = { x: number; y: number; w: number; h: number };
const BOOK_W = 104;
const GRID = 24;
/** A link is known by its two ends: its row id changes when an undo draws it again. */
const linkKey = (l: Pick<Link, "from" | "to">) => `${l.from}>${l.to}`;
const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const KEYS = MAC ? { undo: "⌘Z", redo: "⇧⌘Z" } : { undo: "Ctrl+Z", redo: "Ctrl+Shift+Z" };

function BoardPage() {
  const { boardId } = Route.useParams();
  const id = boardId as Id<"boards">;
  const data = useQuery(api.boards.get, { boardId: id });
  const books = useQuery(api.books.list);
  if (data === undefined || books === undefined) return <div className="board-grid flex-1" />;
  if (data === null) return <main className="px-8 pt-10 text-muted">This board no longer exists.</main>;
  // `links` is missing only while the backend is a deploy behind this page.
  return <Canvas board={data.board} items={data.items} links={data.links ?? NO_LINKS} books={books} />;
}
const NO_LINKS: Link[] = [];

function Canvas({ board, items, links, books }: { board: Doc<"boards">; items: Item[]; links: Link[]; books: ShelfBook[] }) {
  const profile = useProfile();
  const lists = useQuery(api.lists.all) ?? [];
  const removeBoard = useMutation(api.boards.remove);
  const toFront = useMutation(api.boards.bringToFront);
  // Every change to the board goes through its session, which makes it and records how to undo it.
  const session = boardSession(board._id);
  session.connect({
    addItem: useMutation(api.boards.addItem),
    moveItems: useMutation(api.boards.moveItems),
    updateItem: useMutation(api.boards.updateItem),
    removeItems: useMutation(api.boards.removeItems),
    restoreItems: useMutation(api.boards.restoreItems),
    addLink: useMutation(api.boards.addLink),
    removeLink: useMutation(api.boards.removeLink),
    rename: useMutation(api.boards.rename),
    setMembership: useMutation(api.lists.setMembership),
  });
  const history = useSyncExternalStore(session.history.subscribe, session.history.state);
  const navigate = useNavigate();
  const { setTarget, open: openPalette } = useAddTarget();
  // `phone`: any phone, landscape too: touch-sized panels instead of in-place editing. `narrow`: portrait width,
  // where the shelf becomes a strip along the bottom; a landscape phone keeps the side tray, which suits its shape.
  const phone = useMedia(COMPACT);
  const narrow = useMedia(PHONE);

  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [tool, setTool] = useState<Tool>("select");
  const [snap, setSnap] = useState(true);
  const [selected, setSelected] = useState<ItemId[]>([]);
  const [pickedLink, setPickedLink] = useState<string | null>(null);
  const [editing, setEditing] = useState<ItemId | null>(null);
  // The shelf tray starts open beside the canvas on desk screens, closed on phones where it would cover the board.
  const [tray, setTray] = useState(() => !window.matchMedia(COMPACT).matches);
  const [local, setLocal] = useState<Record<string, { x: number; y: number; w?: number; h?: number }>>({});
  const [draft, setDraft] = useState<Rect | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  // Drawing a link: `linkFrom` is the book it starts at, `linkTo` where the pointer is (and the book under it).
  const [linkFrom, setLinkFrom] = useState<ItemId | null>(null);
  const [linkTo, setLinkTo] = useState<{ x: number; y: number; over: ItemId | null } | null>(null);
  const [name, setName] = useState(board.name);
  useEffect(() => setName(board.name), [board.name]); // an undone rename shows in the field
  const fitted = useRef(false);

  const bookById = useMemo(() => new Map(books.map((b) => [b._id, b])), [books]);
  const placed: Placed[] = items.map((it) => ({ ...it, ...local[it._id] }));
  const onBoard = new Set(items.map((i) => i.bookId).filter(Boolean));
  // Once a move shows in the data, the position held during the drag has done its job.
  useEffect(() => {
    setLocal((l) => {
      const keep = Object.entries(l).filter(([id, at]) => {
        const it = items.find((i) => i._id === id);
        return it && !(it.x === Math.round(at.x) && it.y === Math.round(at.y) && (at.w === undefined || it.w === Math.round(at.w)) && (at.h === undefined || it.h === Math.round(at.h)));
      });
      return keep.length === Object.keys(l).length ? l : Object.fromEntries(keep);
    });
  }, [items]);
  const release = (ids: string[]) =>
    setLocal((l) => {
      const n = { ...l };
      for (const id of ids) delete n[id];
      return n;
    });

  // ---- selection: any number of items, or one link ----
  const selectedSet = new Set<string>(selected);
  const sel = items.filter((i) => selectedSet.has(i._id)); // as stored, without a drag in progress
  const one = sel.length === 1 ? placed.find((i) => i._id === sel[0]._id) : undefined;
  const select = (ids: ItemId[]) => (setSelected(ids), setPickedLink(null));
  const toggle = (id: ItemId) => (setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])), setPickedLink(null));
  const itemIds = new Set<string>(items.map((i) => i._id));
  const drawn = links.filter((l) => itemIds.has(l.from) && itemIds.has(l.to));
  const link = drawn.find((l) => linkKey(l) === pickedLink);
  const removeSelection = () => {
    if (link) session.unlink(link);
    else session.remove(sel, drawn);
    select([]);
  };
  const pickTool = (t: Tool) => (setTool(t), setLinkFrom(null), setLinkTo(null), void (t === "link" && select([])));

  const snapV = useCallback((v: number) => (snap ? Math.round(v / GRID) * GRID : v), [snap]);
  const toWorld = (cx: number, cy: number) => {
    const r = rootRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k };
  };
  const center = () => {
    const r = rootRef.current!.getBoundingClientRect();
    return toWorld(r.left + r.width / 2, r.top + r.height / 2);
  };

  // Fit the content once on first render.
  const fitAll = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!items.length) return setView({ x: r.width / 2 - 300, y: 80, k: 1 });
    const xs = items.flatMap((i) => [i.x, i.x + (i.w ?? BOOK_W)]);
    const ys = items.flatMap((i) => [i.y, i.y + (i.h ?? 190)]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(1.2, Math.max(0.25, Math.min((r.width - 120) / (maxX - minX || 1), (r.height - 160) / (maxY - minY || 1))));
    // On a phone, fitting everything makes books unreadable: start at a legible zoom from the top-left instead,
    // under the board's name and (on a narrow screen) the undo buttons beneath it.
    if (r.width < 700 && k < 0.55) return setView({ k: 0.55, x: 16 - minX * 0.55, y: (r.width < 520 ? 124 : 76) - minY * 0.55 });
    setView({ k, x: (r.width - (maxX - minX) * k) / 2 - minX * k, y: (r.height - (maxY - minY) * k) / 2 - minY * k - 20 });
  }, [items]);
  useEffect(() => {
    if (!fitted.current && rootRef.current) {
      fitted.current = true;
      fitAll();
    }
  }, [fitAll]);

  // Books added from the palette land in the middle of the view.
  useEffect(() => {
    setTarget({
      label: board.name,
      place: (bookId) => {
        const c = center();
        void session.add({ kind: "book", bookId, x: snapV(c.x - BOOK_W / 2), y: snapV(c.y - 90) });
      },
    });
    return () => setTarget(null);
  }, [board._id, board.name, snapV]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wheel: pinch / ctrl-scroll zooms around the pointer, plain scroll pans.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const k = Math.min(2.5, Math.max(0.2, v.k * Math.exp(-e.deltaY * 0.01)));
        const px = e.clientX - r.left, py = e.clientY - r.top;
        setView({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (f: number) => {
    const r = rootRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    const k = Math.min(2.5, Math.max(0.2, v.k * f));
    const px = r.width / 2, py = r.height / 2;
    setView({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
  };

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      // Typing has its own undo, handled by the field (returned above).
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "z" || (key === "y" && !e.shiftKey))) {
        e.preventDefault();
        void (key === "y" || e.shiftKey ? session.history.redo() : session.history.undo());
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        select(items.filter((i) => !isPending(i._id)).map((i) => i._id));
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && (sel.length || link)) {
        e.preventDefault();
        removeSelection();
      }
      if (e.key === "Escape") (select([]), pickTool("select"));
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "v") pickTool("select");
      if (e.key === "h") pickTool("hand");
      if (e.key === "z") pickTool("zone");
      if (e.key === "n") pickTool("note");
      if (e.key === "l") pickTool("link");
      if (e.key === "g") setSnap((s) => !s);
      if (e.key === "=" || e.key === "+") zoomBy(1.2);
      if (e.key === "-") zoomBy(1 / 1.2);
      if (e.key === "0") fitAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- touch: two fingers pinch-zoom and pan around their midpoint ----
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef(0); // bumped when a pinch takes over, cancelling whatever one finger had started
  const pinch = useRef<{ d0: number; k0: number; wx: number; wy: number } | null>(null);
  const onPointerDownCapture = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size !== 2) return;
    gesture.current++;
    setDraft(null);
    const [a, b] = [...touches.current.values()];
    const r = rootRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: v.k, wx: (mx - v.x) / v.k, wy: (my - v.y) / v.k };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const t = touches.current;
      if (!t.has(e.pointerId)) return;
      t.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pc = pinch.current;
      if (!pc || t.size < 2 || !rootRef.current) return;
      const [a, b] = [...t.values()];
      const r = rootRef.current.getBoundingClientRect();
      const k = Math.min(2.5, Math.max(0.2, (pc.k0 * Math.hypot(a.x - b.x, a.y - b.y)) / pc.d0));
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      setView({ k, x: mx - pc.wx * k, y: my - pc.wy * k });
    };
    const up = (e: PointerEvent) => {
      touches.current.delete(e.pointerId);
      if (touches.current.size < 2) pinch.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);
  const secondFinger = () => touches.current.size > 1;

  // Items run on pointer events alone. A tap selects on pointerdown and the phone inspector appears under the finger,
  // so the browser's click that follows the tap would land on that panel ("Open book", the name field). Cancel it.
  const world = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = world.current;
    if (!el) return;
    const swallow = (e: TouchEvent) => {
      if (!e.cancelable || (e.target as HTMLElement).closest("input,textarea,select,button,a")) return; // in-place editors and Open keep their taps
      e.preventDefault();
    };
    el.addEventListener("touchend", swallow);
    return () => el.removeEventListener("touchend", swallow);
  }, []);

  /** Follow one pointer until it lifts. A pinch starting meanwhile cancels the gesture through onAbort. */
  const follow = (e: React.PointerEvent, onMove: (ev: PointerEvent) => void, onUp: (ev: PointerEvent) => void, onAbort?: () => void) => {
    const id = e.pointerId, g = gesture.current;
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (gesture.current !== g) return void (stop(), onAbort?.());
      onMove(ev);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      if (gesture.current !== g) onAbort?.();
      else onUp(ev);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // ---- pointer interactions ----
  /** Pan the canvas with this pointer. `onTap` runs instead if it lifts without having moved. */
  const startPan = (e: React.PointerEvent, onTap?: () => void) => {
    const start = { cx: e.clientX, cy: e.clientY, ...viewRef.current };
    let moved = false;
    follow(
      e,
      (ev) => {
        if (Math.abs(ev.clientX - start.cx) + Math.abs(ev.clientY - start.cy) > 6) moved = true;
        if (moved || !onTap) setView((v) => ({ ...v, x: start.x + ev.clientX - start.cx, y: start.y + ev.clientY - start.cy }));
      },
      () => void (moved || onTap?.()),
    );
  };

  /** Every item's box as laid out, in board units. Books and notes take their height from their content. */
  const boxes = () =>
    [...(world.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])].map((el) => ({
      id: el.dataset.item as ItemId,
      zone: el.dataset.kind === "zone",
      x: el.offsetLeft,
      y: el.offsetTop,
      w: el.offsetWidth,
      h: el.offsetHeight,
    }));

  /** Drag a rectangle to add what it catches to the selection. `onTap` runs if the pointer never moved. */
  const startMarquee = (e: React.PointerEvent, onTap?: () => void) => {
    const p0 = toWorld(e.clientX, e.clientY);
    const base = selected;
    const all = boxes().filter((b) => !isPending(b.id));
    let moved = false;
    follow(
      e,
      (ev) => {
        const p = toWorld(ev.clientX, ev.clientY);
        const r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
        if ((r.w + r.h) * viewRef.current.k > 4) moved = true;
        if (!moved) return;
        setMarquee(r);
        // Books and notes are caught when touched. A zone only when it is wholly inside, so a rectangle drawn
        // within a zone picks up its books and not the zone.
        const caught = all.filter((b) =>
          b.zone ? b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h : b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y,
        );
        select([...new Set([...base, ...caught.map((b) => b.id)])]);
      },
      () => (setMarquee(null), void (moved || onTap?.())),
      () => (setMarquee(null), select(base)),
    );
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if ((e.button !== 0 && e.button !== 1) || secondFinger()) return;
    setEditing(null);
    if (tool === "note") {
      select([]);
      const p = toWorld(e.clientX, e.clientY);
      // Phones write in the inspector panel (screen-sized text); desk screens edit in place.
      void session.add({ kind: "note", text: "", x: snapV(p.x), y: snapV(p.y), w: 216 }).then((nid) => nid && (phone || setEditing(nid), select([nid])));
      setTool("select");
      return;
    }
    if (tool === "zone") {
      select([]);
      const p0 = toWorld(e.clientX, e.clientY);
      // The colour is chosen here, not left to the server, so a redo brings the zone back in the same one.
      const color = PALETTE[items.filter((i) => i.kind === "zone").length % PALETTE.length];
      follow(
        e,
        (ev) => {
          const p = toWorld(ev.clientX, ev.clientY);
          setDraft({ x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) });
        },
        (ev) => {
          const p = toWorld(ev.clientX, ev.clientY);
          let r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
          if (r.w < 40 || r.h < 40) r = { x: p0.x, y: p0.y, w: 480, h: 300 };
          setDraft(null);
          setTool("select");
          void session.add({ kind: "zone", text: "New zone", color, x: snapV(r.x), y: snapV(r.y), w: snapV(r.w), h: snapV(r.h) }).then((zid) => zid && select([zid]));
        },
        () => setDraft(null),
      );
      return;
    }
    if (tool === "link") return startPan(e); // the book to link from stays chosen while the canvas is moved
    // Shift-drag draws a selection rectangle. A plain drag pans, as it always has.
    if (tool === "select" && e.shiftKey && e.button === 0) return startMarquee(e);
    select([]);
    startPan(e);
  };

  // ---- read-after links ----
  const bookAt = (cx: number, cy: number) => {
    const el = (document.elementFromPoint(cx, cy) as HTMLElement | null)?.closest<HTMLElement>("[data-kind=book]");
    const id = el?.dataset.item as ItemId | undefined;
    return id && !isPending(id) ? id : null;
  };
  /** Draw the arrow "read `to` after `from`" and show it selected; a pair that is already linked shows its arrow. */
  const connect = (from: ItemId, to: ItemId) => {
    pickTool("select");
    const made = drawn.find((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from));
    if (!made) void session.link(from, to);
    setSelected([]);
    setPickedLink(linkKey(made ?? { from, to }));
  };
  /** Pull an arrow out of a book. Let go over another book to link them. */
  const startLink = (e: React.PointerEvent, it: Placed) => {
    if (e.button !== 0 || secondFinger() || isPending(it._id)) return;
    e.stopPropagation();
    const stay = tool === "link"; // with the link tool the book stays chosen, so a tap on a second book also works
    setLinkFrom(it._id);
    const end = () => (setLinkTo(null), void (stay || setLinkFrom(null)));
    follow(
      e,
      (ev) => {
        const over = bookAt(ev.clientX, ev.clientY);
        setLinkTo({ ...toWorld(ev.clientX, ev.clientY), over: over === it._id ? null : over });
      },
      (ev) => {
        const over = bookAt(ev.clientX, ev.clientY);
        if (over && over !== it._id) connect(it._id, over);
        else end();
      },
      end,
    );
  };

  const startDrag = (e: React.PointerEvent, it: Placed) => {
    if (e.button !== 0 || tool === "zone" || tool === "note") return; // let the canvas draw/place
    if (secondFinger()) return;
    e.stopPropagation();
    if (tool === "hand") return startPan(e);
    if (tool === "link") {
      if (it.kind !== "book" || isPending(it._id)) return startPan(e);
      if (linkFrom && linkFrom !== it._id) return startPan(e, () => connect(linkFrom, it._id));
      return startLink(e, it);
    }
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      // Shift-drag inside a zone draws a selection rectangle over its books; a click still toggles the zone.
      if (it.kind === "zone" && e.shiftKey) return startMarquee(e, () => toggle(it._id));
      if (!isPending(it._id)) toggle(it._id);
      return;
    }
    if (isPending(it._id)) return; // placed a moment ago: it can be moved once the server has given it an id
    const together = selectedSet.has(it._id) && sel.length > 1;
    if (!together) {
      select([it._id]);
      if (it.kind !== "zone") void toFront({ id: it._id });
    }
    // Everything selected moves with the item under the pointer, and a zone carries what sits inside it.
    const group = together ? [it, ...placed.filter((o) => o._id !== it._id && selectedSet.has(o._id) && !isPending(o._id))] : [it];
    for (const zn of group.filter((g) => g.kind === "zone")) {
      for (const o of placed) {
        if (o.kind === "zone" || group.includes(o) || isPending(o._id)) continue;
        const cx = o.x + (o.w ?? BOOK_W) / 2, cy = o.y + (o.kind === "book" ? 80 : 40);
        if (cx > zn.x && cx < zn.x + (zn.w ?? 0) && cy > zn.y && cy < zn.y + (zn.h ?? 0)) group.push(o);
      }
    }
    const start = toWorld(e.clientX, e.clientY);
    const origin: Move[] = group.map((g) => ({ id: g._id, x: g.x, y: g.y }));
    const ids = origin.map((o) => o.id);
    let by: { x: number; y: number } | null = null; // how far the group has gone, snapped
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const dx = p.x - start.x, dy = p.y - start.y;
      if (!by && Math.abs(dx) + Math.abs(dy) <= 2) return;
      const lead = origin[0];
      const d = (by = { x: snapV(lead.x + dx) - lead.x, y: snapV(lead.y + dy) - lead.y });
      setLocal((l) => {
        const n = { ...l };
        for (const o of origin) n[o.id] = { ...n[o.id], x: o.x + d.x, y: o.y + d.y };
        return n;
      });
    };
    const up = () => {
      const d = by;
      if (!d) return void (together && select([it._id])); // a click on one of several keeps just that one
      // One step for the whole group, whether it was one book or a zone with everything in it.
      const after = origin.map((o) => ({ id: o.id, x: o.x + d.x, y: o.y + d.y }));
      const filed = newlyFiled(items, after, (bookId) => bookById.get(bookId)?.listIds);
      void session.move(origin, after, "move", filed).then(() => release(ids), () => release(ids));
    };
    follow(e, move, up, () => release(ids)); // a pinch mid-drag puts the items back where they were
  };

  const startResize = (e: React.PointerEvent, it: Placed) => {
    if (secondFinger() || isPending(it._id)) return;
    e.stopPropagation();
    const start = toWorld(e.clientX, e.clientY);
    const w0 = it.w ?? 400, h0 = it.h ?? 260;
    let size: { w: number; h: number } | null = null;
    follow(
      e,
      (ev) => {
        const p = toWorld(ev.clientX, ev.clientY);
        const next = (size = { w: Math.max(160, snapV(w0 + p.x - start.x)), h: Math.max(120, snapV(h0 + p.y - start.y)) });
        setLocal((l) => ({ ...l, [it._id]: { x: it.x, y: it.y, ...next } }));
      },
      () => {
        const to = size;
        if (!to) return;
        const done = () => release([it._id]);
        void session.move([{ id: it._id, x: it.x, y: it.y, w: w0, h: h0 }], [{ id: it._id, x: it.x, y: it.y, ...to }], "resize").then(done, done);
      },
      () => release([it._id]),
    );
  };

  const onDrop = (e: React.DragEvent) => {
    const bookId = e.dataTransfer.getData("application/x-shelf-book") as Id<"books">;
    if (!bookId) return;
    e.preventDefault();
    const p = toWorld(e.clientX, e.clientY);
    void session.add({ kind: "book", bookId, x: snapV(p.x - BOOK_W / 2), y: snapV(p.y - 80) });
  };

  // ---- edits to one item ----
  /** A note left empty is removed; a zone left nameless gets a plain name. */
  const writeText = (it: Item, text: string) => {
    if (it.kind === "note") return text.trim() ? session.setText(it, text) : session.discard(it, drawn);
    session.setText(it, text.trim() || "Untitled zone", "rename");
  };
  const change = (it: Item, patch: { color?: string; listId?: Id<"lists"> | null }) => {
    if (patch.color !== undefined && patch.color !== it.color) session.update(it._id, { color: it.color ?? PALETTE[0] }, { color: patch.color }, "colour");
    if (patch.listId !== undefined && patch.listId !== (it.listId ?? null)) session.update(it._id, { listId: it.listId ?? null }, { listId: patch.listId }, "list change");
  };
  const openBook = (bookId?: Id<"books">) => bookId && void navigate({ to: ".", search: (p: Record<string, unknown>) => ({ ...p, book: bookId }) });

  const zones = placed.filter((i) => i.kind === "zone");
  const others = placed.filter((i) => i.kind !== "zone").sort((a, b) => a.z - b.z);
  const gridPx = GRID * view.k;
  const byId = new Map(placed.map((i) => [i._id as string, i]));
  /** The cover of a book on the board, which is what an arrow leaves from and arrives at, and the title under it. */
  const coverBox = (id: string): Box | null => {
    const it = byId.get(id);
    const book = it?.bookId && bookById.get(it.bookId);
    if (!it || !book) return null;
    const titleLines = book.title.length > 16 ? 2 : 1; // 12px type in the width of a cover
    return { x: it.x, y: it.y, w: BOOK_W, h: BOOK_W / ((book.coverUrl && book.coverAspect) || 2 / 3), foot: 10 + titleLines * 15 };
  };
  const titleOf = (id: string) => bookById.get(byId.get(id)?.bookId as Id<"books">)?.title ?? "a book";
  const linkFromBox = linkFrom && linkTo ? coverBox(linkFrom) : null;
  // The arrow being drawn: dashed to the pointer, solid once it is over a book it can land on.
  const drawing = linkFromBox && linkTo ? arrowBetween(linkFromBox, (linkTo.over && coverBox(linkTo.over)) || { x: linkTo.x, y: linkTo.y, w: 0, h: 0 }) : null;
  const deskPanel = "pop-in absolute top-3 right-3 w-[248px] rounded-[16px] bg-surface p-3 shadow-pop ring-1 ring-line";
  const phonePanel =
    "pop-in absolute inset-x-3 bottom-[calc(max(16px,env(safe-area-inset-bottom))+64px)] z-10 mx-auto max-w-[440px] rounded-[16px] bg-surface p-3 shadow-pop ring-1 ring-line";
  const deskDelete = "mt-3 inline-flex items-center gap-1.5 rounded-[10px] px-2 py-1 text-[13px] text-muted hover:bg-con-bg hover:text-con";
  const phoneDelete = "mt-2 inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] text-muted active:bg-con-bg active:text-con";
  const onlyBooks = sel.every((i) => i.kind === "book");
  const undoRedo = (className?: string) => (
    <>
      <ToolBtn onClick={() => void session.history.undo()} disabled={!history.undo} label={history.undo ? `Undo ${history.undo} (${KEYS.undo})` : "Nothing to undo"} className={className}>
        <Undo2 size={16} />
      </ToolBtn>
      <ToolBtn onClick={() => void session.history.redo()} disabled={!history.redo} label={history.redo ? `Redo ${history.redo} (${KEYS.redo})` : "Nothing to redo"} className={className}>
        <Redo2 size={16} />
      </ToolBtn>
    </>
  );

  const placeFromShelf = (bookId: Id<"books">) => {
    const c = center();
    void session.add({ kind: "book", bookId, x: snapV(c.x - BOOK_W / 2), y: snapV(c.y - 90) });
  };
  const offBoard = books.filter((b) => !onBoard.has(b._id) && !isPending(b._id));
  const iconBtn = "grid size-8 place-items-center rounded-[10px] text-ink-2 hover:bg-surface-2 active:bg-surface-2 pointer-coarse:size-10";

  return (
    <div className="relative flex min-h-0 flex-1">
      {tray && !narrow && <Tray books={offBoard} onAdd={placeFromShelf} onClose={() => setTray(false)} />}
      {/* Phones share the space above the tools: a selection's panel takes it, the shelf strip returns after. */}
      {tray && narrow && !sel.length && !link && <ShelfStrip books={offBoard} onAdd={placeFromShelf} onClose={() => setTray(false)} />}
      <div
        ref={rootRef}
        onPointerDownCapture={onPointerDownCapture}
        onPointerDown={onBackgroundDown}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className={clsx("board-grid @container relative min-w-0 flex-1 touch-none overflow-hidden select-none", tool === "hand" ? "cursor-grab" : tool === "select" ? "cursor-default" : "cursor-crosshair")}
        style={{ backgroundSize: `${gridPx}px ${gridPx}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      >
        <div ref={world} className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {zones.map((z) => (
            <div
              key={z._id}
              data-item={z._id}
              data-kind="zone"
              onPointerDown={(e) => startDrag(e, z)}
              className={clsx("zone absolute rounded-[22px]", selectedSet.has(z._id) && "outline-2 outline-offset-4 outline-ink")}
              style={{ left: z.x, top: z.y, width: z.w, height: z.h, ["--z" as string]: z.color ?? PALETTE[0] }}
            >
              <div className="flex items-center justify-between gap-3 px-5 pt-3.5">
                {editing === z._id ? (
                  <InlineEditor
                    initial={z.text ?? ""}
                    onCommit={(text) => writeText(z, text)}
                    onDone={() => setEditing(null)}
                    className="zone-title w-full bg-transparent text-[15px] font-semibold outline-none"
                  />
                ) : (
                  <span onDoubleClick={() => !phone && setEditing(z._id)} className="zone-title truncate text-[15px] font-semibold">
                    {z.text || "Untitled zone"}
                  </span>
                )}
                {z.listId && <span className="zone-title shrink-0 text-[12px] opacity-80">list · {lists.find((l) => l._id === z.listId)?.count ?? 0}</span>}
              </div>
              {/* Sized in screen pixels (÷ zoom) so the grip stays a finger-sized target at any zoom. */}
              <div
                onPointerDown={(e) => startResize(e, z)}
                className="zone-title absolute right-0 bottom-0 grid cursor-nwse-resize place-items-center opacity-50"
                style={{ width: 36 / view.k, height: 36 / view.k }}
                aria-label="Resize zone"
              >
                <svg viewBox="0 0 14 14" style={{ width: 16 / view.k, height: 16 / view.k }} aria-hidden>
                  <path d="M13 5L5 13M13 9L9 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </div>
            </div>
          ))}
          {draft && (
            <div className="absolute rounded-[22px] border-2 border-dashed border-ink/40 bg-ink/5" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }} />
          )}
          {/* Read-after arrows: above the zones, under the books and notes they run between. */}
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden={!drawn.length}>
            {drawn.map((l) => {
              const a = coverBox(l.from), b = coverBox(l.to);
              const arrow = a && b && arrowBetween(a, b);
              if (!arrow) return null;
              const on = pickedLink === linkKey(l);
              return (
                <g
                  key={linkKey(l)}
                  data-link={linkKey(l)}
                  role="button"
                  aria-label={`Read ${titleOf(l.to)} after ${titleOf(l.from)}`}
                  // The hand tool pans from anywhere; drawing tools start on the canvas beneath.
                  onPointerDown={(e) => {
                    if (e.button !== 0 || tool !== "select" || secondFinger()) return;
                    e.stopPropagation();
                    setEditing(null);
                    setSelected([]);
                    setPickedLink(linkKey(l));
                  }}
                  className={clsx("cursor-pointer", on ? "text-ink" : "text-muted hover:text-ink-2")}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* A wide unseen stroke, so the thin arrow is easy to hit. */}
                  <path d={arrow.line} stroke="transparent" strokeWidth={22} pointerEvents="stroke" />
                  <path d={`${arrow.line}${arrow.head}`} stroke="currentColor" strokeWidth={on ? 2.5 : 1.75} opacity={on ? 1 : 0.75} />
                </g>
              );
            })}
            {drawing && (
              <path
                d={`${drawing.line}${drawing.head}`}
                className="text-ink"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeDasharray={linkTo?.over ? undefined : "5 6"}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
          {others.map((it) =>
            it.kind === "book" ? (
              <BoardBook
                key={it._id}
                it={it}
                book={it.bookId ? bookById.get(it.bookId) : undefined}
                profile={profile}
                selected={selectedSet.has(it._id) || linkFrom === it._id || linkTo?.over === it._id}
                showActions={!phone && one?._id === it._id && tool === "select" && !linkTo}
                onPointerDown={(e) => startDrag(e, it)}
                onOpen={() => openBook(it.bookId)}
                onLink={(e) => startLink(e, it)}
              />
            ) : (
              <div
                key={it._id}
                data-item={it._id}
                data-kind="note"
                onPointerDown={(e) => editing !== it._id && startDrag(e, it)}
                onDoubleClick={() => !phone && setEditing(it._id)}
                className={clsx("absolute rounded-[14px] bg-surface p-3.5 text-[14px] leading-relaxed shadow-card", selectedSet.has(it._id) && "outline-2 outline-offset-2 outline-ink")}
                style={{ left: it.x, top: it.y, width: it.w ?? 216, zIndex: it.z }}
              >
                {editing === it._id ? (
                  <InlineEditor
                    multiline
                    initial={it.text ?? ""}
                    onCommit={(text) => writeText(it, text)}
                    onDone={() => setEditing(null)}
                    placeholder="Write a note…"
                    className="block w-full resize-none bg-transparent outline-none placeholder:text-muted"
                  />
                ) : (
                  <p className="whitespace-pre-wrap">
                    {it.text || <span className="text-muted">{phone ? "Tap to write" : "Double-click to write"}</span>}
                  </p>
                )}
              </div>
            ),
          )}
        </div>

        {/* The selection rectangle, in screen pixels so it lies over every item. */}
        {marquee && (
          <div
            className="pointer-events-none absolute rounded-[4px] border border-ink/50 bg-ink/5"
            style={{ left: view.x + marquee.x * view.k, top: view.y + marquee.y * view.k, width: marquee.w * view.k, height: marquee.h * view.k }}
          />
        )}

        {/* Board header */}
        <div
          className="absolute top-[max(12px,env(safe-area-inset-top))] left-3 flex items-center gap-1 rounded-[14px] bg-surface p-1 shadow-card ring-1 ring-line compact:right-3"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Link to="/boards" className={iconBtn} aria-label="All boards">
            <ArrowLeft size={16} />
          </Link>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== board.name && session.rename(board.name, name)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label="Board name"
            className="w-[min(40vw,220px)] min-w-0 rounded-[8px] bg-transparent px-2 py-1 text-[14px] font-semibold text-ellipsis outline-none focus:bg-surface-2 compact:w-auto compact:flex-1 pointer-coarse:text-[16px]"
          />
          {!tray && (
            <button onClick={() => (setTray(true), select([]))} className={iconBtn} title="Show your shelf" aria-label="Show your shelf">
              <LibraryIcon size={16} />
            </button>
          )}
          {/* The app's top bar (and its search) steps aside for the canvas on phones; search lives here instead. */}
          {!SAMPLE && (
            <button onClick={openPalette} className={clsx(iconBtn, "roomy:hidden")} title={`Add a book to ${board.name}`} aria-label={`Add a book to ${board.name}`}>
              <Search size={16} />
            </button>
          )}
          <button
            onClick={() => {
              if (confirm(`Delete the board “${board.name}”? Books stay on your shelf.`)) {
                void removeBoard({ boardId: board._id });
                forgetBoard(board._id);
                void navigate({ to: "/boards" });
              }
            }}
            className="grid size-8 place-items-center rounded-[10px] text-muted hover:bg-con-bg hover:text-con active:bg-con-bg active:text-con pointer-coarse:size-10"
            aria-label="Delete board"
          >
            <Trash2 size={15} />
          </button>
        </div>

        {/* A narrow canvas has no room in the tool bar for undo and redo: they sit under the board's name. */}
        <div
          className="absolute top-[calc(max(12px,env(safe-area-inset-top))+56px)] left-3 flex gap-0.5 rounded-[14px] bg-surface p-1 shadow-card ring-1 ring-line @min-[520px]:hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {undoRedo()}
        </div>

        {/* Selection inspector. Phones get a full-width panel that also carries text editing and book actions. */}
        {one && phone && (
          <PhoneInspector
            key={one._id}
            item={one}
            book={one.bookId ? bookById.get(one.bookId) : undefined}
            profile={profile}
            lists={lists}
            linking={tool === "link" && linkFrom === one._id}
            onText={(text) => writeText(one, text)}
            onChange={(patch) => change(one, patch)}
            onRemove={removeSelection}
            onOpen={() => openBook(one.bookId)}
            onLink={() => (setTool("link"), setLinkFrom(one._id))}
            onCancelLink={() => pickTool("select")}
          />
        )}
        {one && !phone && one.kind !== "book" && (
          <div className={deskPanel} onPointerDown={(e) => e.stopPropagation()}>
            <p className="mb-2 text-[12px] text-muted">{one.kind === "zone" ? "Zone" : "Note"}</p>
            {one.kind === "zone" && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {PALETTE.map((c) => (
                    <button
                      key={c}
                      aria-label={`Colour ${c}`}
                      onClick={() => change(one, { color: c })}
                      className={clsx("size-6 rounded-[6px] ring-offset-2 ring-offset-surface", one.color === c && "ring-2 ring-ink")}
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <label className="mt-3 block text-[12.5px] text-ink-2">
                  Linked list
                  <select
                    value={one.listId ?? ""}
                    onChange={(e) => change(one, { listId: (e.target.value || null) as Id<"lists"> | null })}
                    className="mt-1 block w-full rounded-[10px] bg-surface-2 px-2.5 py-1.5 text-[13px] ring-1 ring-line outline-none"
                  >
                    <option value="">None</option>
                    {lists.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mt-1.5 text-[11.5px] leading-snug text-muted">Books dropped into a linked zone are added to that list.</p>
              </>
            )}
            <button onClick={removeSelection} className={deskDelete}>
              <Trash2 size={14} /> Delete {one.kind}
            </button>
          </div>
        )}
        {sel.length > 1 && (
          <div className={phone ? phonePanel : deskPanel} onPointerDown={(e) => e.stopPropagation()}>
            <p className="text-[12px] text-muted pointer-coarse:text-[13px]">
              <span className="tabular">{sel.length}</span> selected. Drag one to move them all.
            </p>
            <button onClick={removeSelection} className={phone ? phoneDelete : deskDelete}>
              {onlyBooks ? <X size={14} /> : <Trash2 size={14} />} {onlyBooks ? "Take off board" : "Delete"}
            </button>
          </div>
        )}
        {link && (
          <div className={phone ? phonePanel : deskPanel} onPointerDown={(e) => e.stopPropagation()}>
            <p className="mb-1.5 text-[12px] text-muted pointer-coarse:text-[13px]">Reading order</p>
            <p className="text-[13.5px] leading-snug pointer-coarse:text-[15px]">
              <span className="font-semibold">{titleOf(link.from)}</span>, then <span className="font-semibold">{titleOf(link.to)}</span>.
            </p>
            <button onClick={removeSelection} className={phone ? phoneDelete : deskDelete}>
              <Trash2 size={14} /> Delete link
            </button>
          </div>
        )}

        {/* What the link tool expects next. A phone says it in the selected book's panel instead. */}
        {tool === "link" && !one && (
          <p className="pointer-events-none absolute bottom-[calc(max(16px,env(safe-area-inset-bottom))+62px)] left-1/2 w-max max-w-[calc(100%-24px)] -translate-x-1/2 rounded-[14px] bg-surface px-3.5 py-1.5 text-center text-[12.5px] text-balance text-ink-2 shadow-card ring-1 ring-line">
            {linkFrom && !linkTo ? "Now pick the book to read after it." : "Drag from a book to the one to read after it."}
          </p>
        )}

        {/* Toolbar */}
        <div
          className="absolute bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-[16px] bg-surface p-1.5 shadow-pop ring-1 ring-line"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <ToolBtn on={tool === "select"} onClick={() => pickTool("select")} label="Select (V). Shift-drag to select several">
            <MousePointer2 size={16} />
          </ToolBtn>
          <ToolBtn on={tool === "hand"} onClick={() => pickTool("hand")} label="Pan (H)">
            <Hand size={16} />
          </ToolBtn>
          <ToolBtn on={tool === "zone"} onClick={() => pickTool("zone")} label="Zone (Z)">
            <RectangleHorizontal size={16} /> <span className="hidden @2xl:inline">Zone</span>
          </ToolBtn>
          <ToolBtn on={tool === "note"} onClick={() => pickTool("note")} label="Note (N)">
            <StickyNote size={16} /> <span className="hidden @2xl:inline">Note</span>
          </ToolBtn>
          <ToolBtn on={tool === "link"} onClick={() => pickTool("link")} label="Link: read one book after another (L)" className="@max-[520px]:hidden">
            <Spline size={16} /> <span className="hidden @2xl:inline">Link</span>
          </ToolBtn>
          <span className="mx-1 h-5 w-px bg-line" />
          <ToolBtn on={snap} onClick={() => setSnap((s) => !s)} label="Snap to grid (G)">
            <Grid3x3 size={16} /> <span className="hidden @2xl:inline">Snap</span>
          </ToolBtn>
          <span className="mx-1 h-5 w-px bg-line @max-[520px]:hidden" />
          {undoRedo("@max-[520px]:hidden")}
          <span className="mx-1 h-5 w-px bg-line" />
          {/* Touch zooms with a pinch, so the stepper buttons give their room back on phones. */}
          <ToolBtn onClick={() => zoomBy(1 / 1.2)} label="Zoom out (−)" className="pointer-coarse:hidden">
            <Minus size={16} />
          </ToolBtn>
          <span className="w-11 text-center text-[12.5px] text-ink-2 tabular">{Math.round(view.k * 100)}%</span>
          <ToolBtn onClick={() => zoomBy(1.2)} label="Zoom in (+)" className="pointer-coarse:hidden">
            <Plus size={16} />
          </ToolBtn>
          <ToolBtn onClick={fitAll} label="Fit everything (0)">
            <Maximize size={16} />
          </ToolBtn>
        </div>

        {items.length === 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            {phone ? (
              <p className="max-w-[30ch] px-6 text-center text-[15px] text-muted">
                Open your shelf from the top bar to place books, or pick a zone or a note from the tools below. Pinch to zoom.
              </p>
            ) : (
              <p className="max-w-[40ch] text-center text-[14.5px] text-muted">
                Drag books in from your shelf, draw a zone with <kbd className="font-sans font-semibold">Z</kbd>, or drop a note with{" "}
                <kbd className="font-sans font-semibold">N</kbd>.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolBtn({ on, onClick, label, disabled, className, children }: { on?: boolean; onClick: () => void; label: string; disabled?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      className={clsx(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-[11px] px-2.5 text-[13px] disabled:opacity-35 pointer-coarse:h-10 pointer-coarse:min-w-10",
        on ? "bg-ink text-bg" : "text-ink-2 enabled:hover:bg-surface-2 enabled:active:bg-surface-2",
        className,
      )}
    >
      {children}
    </button>
  );
}

function StatusPill({ book, profile }: { book: ShelfBook; profile: ReturnType<typeof useProfile> }) {
  const { band, fit } = bookStatus(book, profile);
  return <BandPill band={band} grade={fit?.grade} className="mt-1" />;
}

function BoardBook({
  it,
  book,
  profile,
  selected,
  showActions,
  onPointerDown,
  onOpen,
  onLink,
}: {
  it: Placed;
  book: ShelfBook | undefined;
  profile: ReturnType<typeof useProfile>;
  selected: boolean;
  /** The one selected book on a desk screen: its fit, an Open link and the handle that draws a read-after arrow. */
  showActions: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onOpen: () => void;
  onLink: (e: React.PointerEvent) => void;
}) {
  if (!book) return null;
  const { band, fit } = bookStatus(book, profile);
  return (
    <div
      data-item={it._id}
      data-kind="book"
      onPointerDown={onPointerDown}
      onDoubleClick={onOpen}
      className="group absolute cursor-grab active:cursor-grabbing"
      style={{ left: it.x, top: it.y, width: BOOK_W, zIndex: it.z }}
    >
      <div className={clsx("relative rounded-[4px] transition-transform", selected && "outline-2 outline-offset-4 outline-ink")}>
        <Book bookId={book._id} title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} />
        {showActions && !isPending(it._id) && (
          <span
            onPointerDown={onLink}
            title="Drag to the book to read after this one"
            aria-label="Drag to the book to read after this one"
            className="pop-in absolute top-1/2 -right-[30px] grid size-5 -translate-y-1/2 cursor-crosshair place-items-center rounded-full bg-surface text-ink-2 shadow-card ring-1 ring-line-strong hover:bg-ink hover:text-bg hover:ring-ink"
          >
            <ArrowRight size={12} strokeWidth={2.25} />
          </span>
        )}
      </div>
      <p className="mt-2.5 line-clamp-2 text-center text-[12px] leading-tight font-medium text-ink-2">{book.title}</p>
      {selected && showActions && (
        <div className="pop-in mt-1.5 flex flex-col items-center gap-1">
          <BandPill band={band} grade={fit?.grade} className="text-[11px]" />
          <button onPointerDown={(e) => e.stopPropagation()} onClick={onOpen} className="text-[11.5px] text-muted underline underline-offset-2 hover:text-ink">
            Open
          </button>
        </div>
      )}
    </div>
  );
}

function Tray({ books, onAdd, onClose }: { books: ShelfBook[]; onAdd: (id: Id<"books">) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const shown = books.filter((b) => (b.title + b.authors.join(" ")).toLowerCase().includes(q.toLowerCase()));
  return (
    <aside className="hidden w-[232px] shrink-0 flex-col border-r border-line bg-surface md:flex" aria-label="Your shelf">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <p className="text-[13px] font-semibold">Your shelf</p>
        <button onClick={onClose} className="rounded-full p-1 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Hide shelf">
          <X size={15} />
        </button>
      </div>
      <div className="px-3 pb-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter"
          className="h-8 w-full rounded-full bg-surface-2 px-3 text-[13px] ring-1 ring-line outline-none focus:ring-ink"
        />
      </div>
      <p className="px-4 pb-2 text-[11.5px] text-muted">
        <span className="pointer-coarse:hidden">Drag onto the board, or click to place in the middle.</span>
        <span className="hidden pointer-coarse:inline">Tap a book to place it in the middle of the view.</span>
      </p>
      <div className="grid flex-1 auto-rows-min grid-cols-2 gap-x-3 gap-y-4 overflow-y-auto px-4 pt-1 pb-6">
        {shown.map((b) => (
          <button
            key={b._id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-shelf-book", b._id);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onAdd(b._id)}
            className="card-hover text-left"
            title={`${b.title} · ${b.authors[0] ?? ""}`}
          >
            <Book title={b.title} authors={b.authors} coverUrl={b.coverUrl} color={b.coverColor} aspect={b.coverAspect} pages={b.pages} />
            <span className="mt-1.5 line-clamp-2 block text-[11.5px] leading-tight text-ink-2">{b.title}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="col-span-2 text-[12.5px] text-muted">{books.length ? "No matches." : "Every book is on this board."}</p>}
      </div>
    </aside>
  );
}

/** Phone tray: a shelf strip floating above the tools. Tap a cover to place it in the middle of the view. */
function ShelfStrip({ books, onAdd, onClose }: { books: ShelfBook[]; onAdd: (id: Id<"books">) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const shown = books.filter((b) => (b.title + b.authors.join(" ")).toLowerCase().includes(q.toLowerCase()));
  return (
    <section
      aria-label="Your shelf"
      className="pop-in absolute inset-x-3 bottom-[calc(max(16px,env(safe-area-inset-bottom))+64px)] z-10 rounded-[16px] bg-surface shadow-pop ring-1 ring-line"
    >
      <div className="flex items-center gap-2 pt-2 pr-1.5 pl-4">
        <h2 className="text-[14px] font-semibold">Your shelf</h2>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter"
          aria-label="Filter your shelf"
          enterKeyHint="done"
          className="ml-auto h-9 w-[132px] rounded-full bg-surface-2 px-3 text-[16px] ring-1 ring-line outline-none placeholder:text-muted focus:ring-ink"
        />
        <button onClick={onClose} className="grid size-10 place-items-center rounded-full text-muted active:bg-surface-2" aria-label="Hide shelf">
          <X size={18} />
        </button>
      </div>
      <div className="flex gap-3 overflow-x-auto overscroll-contain px-4 pt-2.5 pb-1 [scrollbar-width:none]">
        {shown.map((b) => (
          <button
            key={b._id}
            onClick={() => onAdd(b._id)}
            className="w-[58px] shrink-0 text-left transition-[scale] duration-150 active:scale-95"
            aria-label={`Place ${b.title} on the board`}
          >
            <Book title={b.title} authors={b.authors} coverUrl={b.coverUrl} color={b.coverColor} aspect={b.coverAspect} pages={b.pages} />
            <span className="mt-1.5 line-clamp-2 block text-[11px] leading-tight text-ink-2">{b.title}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="py-6 text-[13px] text-muted">{books.length ? "No matches." : "Every book is on this board."}</p>}
      </div>
      <p className="px-4 pt-1 pb-3 text-[12px] text-muted">Tap a book to place it in the middle of the view.</p>
    </section>
  );
}

/** Phone selection panel: screen-sized controls for what desk screens do in place (rename, write, open, link). */
function PhoneInspector({
  item,
  book,
  profile,
  lists,
  linking,
  onText,
  onChange,
  onRemove,
  onOpen,
  onLink,
  onCancelLink,
}: {
  item: Item;
  book: ShelfBook | undefined;
  profile: ReturnType<typeof useProfile>;
  lists: { _id: Id<"lists">; name: string }[];
  /** This book is the start of a read-after arrow, waiting for a tap on the book it points to. */
  linking: boolean;
  /** Text as written; an empty note is the canvas's to remove. */
  onText: (text: string) => void;
  onChange: (patch: { color?: string; listId?: Id<"lists"> | null }) => void;
  onRemove: () => void;
  onOpen: () => void;
  onLink: () => void;
  onCancelLink: () => void;
}) {
  const removed = useRef(false);
  const remove = () => {
    removed.current = true;
    onRemove();
  };
  const save = (text: string) => !removed.current && onText(text);
  const quiet = "inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] text-muted active:bg-con-bg active:text-con";
  return (
    <div
      className="pop-in absolute inset-x-3 bottom-[calc(max(16px,env(safe-area-inset-bottom))+64px)] z-10 mx-auto max-w-[440px] rounded-[16px] bg-surface p-3 shadow-pop ring-1 ring-line"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {item.kind === "book" && book ? (
        <>
          <div className="flex items-center gap-3">
            <div className="w-9 shrink-0">
              <Book title={book.title} authors={book.authors} coverUrl={book.coverUrl} color={book.coverColor} aspect={book.coverAspect} pages={book.pages} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{book.title}</p>
              <StatusPill book={book} profile={profile} />
            </div>
          </div>
          {linking ? (
            <div className="mt-3 flex items-center gap-2">
              <p className="min-w-0 flex-1 text-[14px] leading-snug text-ink-2">Tap the book to read after this one.</p>
              <button onClick={onCancelLink} className="h-10 shrink-0 rounded-full bg-surface px-4 text-[14px] ring-1 ring-line active:ring-line-strong">
                Cancel
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button onClick={onOpen} className="h-10 rounded-full bg-ink px-4 text-[14px] font-medium text-bg active:opacity-90">
                Open book
              </button>
              <button onClick={onLink} disabled={isPending(item._id)} className="h-10 rounded-full bg-surface px-4 text-[14px] ring-1 ring-line active:ring-line-strong disabled:opacity-60">
                Then read…
              </button>
              <button onClick={remove} className={clsx(quiet, "ml-auto")}>
                <X size={16} /> Take off board
              </button>
            </div>
          )}
        </>
      ) : item.kind === "note" ? (
        <>
          <PanelText multiline initial={item.text ?? ""} placeholder="Write a note…" autoFocus={!item.text} onSave={save} onEmpty={() => save("")} />
          <div className="mt-2 flex justify-end">
            <button onClick={remove} className={quiet}>
              <Trash2 size={15} /> Delete note
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <PanelText initial={item.text ?? ""} placeholder="Zone name" onSave={save} />
            <button onClick={remove} className="grid size-10 shrink-0 place-items-center rounded-full text-muted active:bg-con-bg active:text-con" aria-label="Delete zone">
              <Trash2 size={17} />
            </button>
          </div>
          <div className="mt-3 flex justify-between" role="radiogroup" aria-label="Zone colour">
            {PALETTE.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={item.color === c}
                aria-label={`Colour ${c}`}
                onClick={() => onChange({ color: c })}
                className={clsx("size-8 rounded-[8px] ring-offset-2 ring-offset-surface", item.color === c && "ring-2 ring-ink")}
                style={{ background: c }}
              />
            ))}
          </div>
          <label className="mt-3 flex items-center gap-3 text-[14px] text-ink-2">
            <span className="shrink-0">Linked list</span>
            <select
              value={item.listId ?? ""}
              onChange={(e) => onChange({ listId: (e.target.value || null) as Id<"lists"> | null })}
              className="h-10 min-w-0 flex-1 rounded-[10px] bg-surface-2 px-2.5 text-[16px] text-ink ring-1 ring-line outline-none"
            >
              <option value="">None</option>
              {lists.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-[12.5px] leading-snug text-muted">Books dropped into a linked zone are added to that list.</p>
        </>
      )}
    </div>
  );
}

/** A 16px field (no iOS focus zoom) that saves on blur and when the panel closes; an emptied note is removed. */
function PanelText({
  initial,
  multiline,
  placeholder,
  autoFocus,
  onSave,
  onEmpty,
}: {
  initial: string;
  multiline?: boolean;
  placeholder: string;
  autoFocus?: boolean;
  onSave: (text: string) => void;
  onEmpty?: () => void;
}) {
  const [value, setValue] = useState(initial);
  const latest = useRef(value);
  latest.current = value;
  const saved = useRef(initial);
  const cb = useRef({ onSave, onEmpty });
  cb.current = { onSave, onEmpty };
  const save = useCallback(() => {
    const t = latest.current;
    if (t.trim() && t !== saved.current) {
      saved.current = t;
      cb.current.onSave(t);
    }
  }, []);
  // Same real-unmount check as InlineEditor: StrictMode's synchronous remount must not count as closing.
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      setTimeout(() => {
        if (alive.current) return;
        if (!latest.current.trim()) cb.current.onEmpty?.();
        else save();
      }, 0);
    };
  }, [save]);
  const cls = "w-full rounded-[10px] bg-surface-2 px-3 text-[16px] text-ink ring-1 ring-line outline-none placeholder:text-muted focus:ring-ink";
  return multiline ? (
    <textarea
      rows={3}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      className={clsx(cls, "block resize-none py-2.5 leading-relaxed")}
    />
  ) : (
    <input
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      enterKeyHint="done"
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={clsx(cls, "h-10 min-w-0 flex-1 font-semibold")}
    />
  );
}

/**
 * Text editor for zone titles and notes. Commits on Enter (single line), on blur, and on unmount,
 * so clicking the canvas or switching items never drops what was typed.
 */
function InlineEditor({
  initial,
  multiline,
  placeholder,
  className,
  onCommit,
  onDone,
}: {
  initial: string;
  multiline?: boolean;
  placeholder?: string;
  className: string;
  onCommit: (text: string) => void;
  onDone: () => void;
}) {
  const value = useRef(initial);
  const committed = useRef(false);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const finish = useCallback(() => {
    if (committed.current) return;
    committed.current = true;
    if (value.current !== initial || !initial.trim()) commit.current(value.current);
  }, [initial]);
  // Commit on real unmount only: StrictMode's mount→unmount→mount check remounts synchronously,
  // so a deferred check sees the editor alive again and skips.
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      setTimeout(() => !alive.current && finish(), 0);
    };
  }, [finish]);
  const props = {
    autoFocus: true,
    defaultValue: initial,
    placeholder,
    className,
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => (value.current = e.target.value),
    onBlur: () => (finish(), onDone()),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape" || (!multiline && e.key === "Enter") || (multiline && e.key === "Enter" && (e.metaKey || e.ctrlKey)))
        (e.target as HTMLElement).blur();
    },
  };
  // A note longer than four lines would shrink to four lines with an inner scrollbar while it is edited: grow instead.
  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  return multiline ? <textarea rows={4} {...props} ref={grow} onInput={(e) => grow(e.currentTarget)} /> : <input {...props} />;
}
