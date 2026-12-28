import { useLayoutEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/live";
import { LayoutGrid, Plus } from "lucide-react";
import { api } from "../../convex/_generated/api";

export const Route = createFileRoute("/boards/")({ component: Boards });

function Boards() {
  const boards = useQuery(api.boards.all);
  const lists = useQuery(api.lists.all) ?? [];
  const create = useMutation(api.boards.create);
  const navigate = useNavigate();
  // A board's id comes from the server, so opening it is the one step here that waits. The buttons answer at once.
  const [creating, setCreating] = useState(false);
  const make = async (fromLists: boolean) => {
    setCreating(true);
    try {
      const boardId = await create({ name: fromLists ? "My lists" : "Untitled board", fromLists });
      void navigate({ to: "/boards/$boardId", params: { boardId } });
    } finally {
      setCreating(false);
    }
  };
  return (
    <main className="mx-auto max-w-[1280px] px-4 pt-4 pb-[var(--page-end)] md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Boards</h1>
        <div className="flex gap-2">
          {lists.length > 0 && (
            <button onClick={() => void make(true)} disabled={creating} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-[14px] ring-1 ring-line hover:ring-line-strong active:ring-line-strong disabled:opacity-60 pointer-coarse:h-11">
              <LayoutGrid size={16} /> Board from my lists
            </button>
          )}
          <button onClick={() => void make(false)} disabled={creating} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-medium text-bg active:opacity-90 disabled:opacity-60 pointer-coarse:h-11">
            <Plus size={16} /> New board
          </button>
        </div>
      </div>
      {boards?.length === 0 && (
        <p className="max-w-[54ch] text-[15px] text-ink-2">
          A board is a free canvas for thinking with books: draw coloured zones, drop books in, add notes. A zone linked to a list files every book you drop into it.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {boards?.map((b) => (
          <Link key={b._id} to="/boards/$boardId" params={{ boardId: b._id }} className="group overflow-hidden rounded-[20px] bg-surface shadow-card transition-[scale] duration-200 ease-out active:scale-[0.99]">
            <BoardPreview preview={b.preview} />
            <div className="px-5 py-4">
              <p className="truncate text-[15px] font-semibold">{b.name}</p>
              <p className="mt-0.5 text-[12.5px] text-muted tabular">
                {b.bookCount} {b.bookCount === 1 ? "book" : "books"} · edited {new Date(b.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}

type Preview = {
  zones: { x: number; y: number; w: number; h: number; color?: string }[];
  notes: { x: number; y: number; w: number }[];
  books: { x: number; y: number; z: number; coverUrl: string | null; color?: string }[];
};

/** A scaled-down drawing of the board: zones, notes and covers where they actually sit. */
function BoardPreview({ preview }: { preview: Preview }) {
  const H = 160;
  // Scale to the tile's real width: tiles run from ~294px (two-up at 640) to 392px, and a wide board drawn for a
  // fixed 380 ran past the edges of the narrower ones and lost its outer zones.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(380);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rects = [
    ...preview.zones.map((z) => [z.x, z.y, z.x + z.w, z.y + z.h]),
    ...preview.notes.map((n) => [n.x, n.y, n.x + n.w, n.y + 90]),
    ...preview.books.map((b) => [b.x, b.y, b.x + 104, b.y + 160]),
  ];
  if (!rects.length)
    return (
      <div className="board-grid grid h-[160px] place-items-center [background-size:22px_22px]">
        <span className="text-[13px] text-muted">Empty board</span>
      </div>
    );
  const minX = Math.min(...rects.map((r) => r[0])), minY = Math.min(...rects.map((r) => r[1]));
  const maxX = Math.max(...rects.map((r) => r[2])), maxY = Math.max(...rects.map((r) => r[3]));
  const pad = 18;
  const k = Math.min(1, (H - pad * 2) / (maxY - minY || 1), (W - pad * 2) / (maxX - minX || 1));
  return (
    <div ref={box} className="board-grid relative h-[160px] overflow-hidden [background-size:16px_16px]" aria-hidden>
      <div
        className="absolute top-1/2 left-1/2"
        style={{ width: (maxX - minX) * k, height: (maxY - minY) * k, transform: "translate(-50%, -50%)" }}
      >
        {preview.zones.map((z, i) => (
          <span
            key={`z${i}`}
            className="zone absolute rounded-[8px]"
            style={{ left: (z.x - minX) * k, top: (z.y - minY) * k, width: z.w * k, height: z.h * k, ["--z" as string]: z.color ?? "#7a6a58" }}
          />
        ))}
        {preview.notes.map((n, i) => (
          <span key={`n${i}`} className="absolute rounded-[3px] bg-surface shadow-card" style={{ left: (n.x - minX) * k, top: (n.y - minY) * k, width: n.w * k, height: 70 * k }} />
        ))}
        {[...preview.books].sort((a, b) => a.z - b.z).map((b, i) => (
          <span
            key={`b${i}`}
            className="absolute overflow-hidden rounded-[1px_2px_2px_1px] shadow-[0_2px_4px_-1px_rgb(0_0_0/0.35)]"
            style={{ left: (b.x - minX) * k, top: (b.y - minY) * k, width: 104 * k, height: 156 * k, background: b.color ?? "#8a8070" }}
          >
            {b.coverUrl && <img src={b.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
          </span>
        ))}
      </div>
    </div>
  );
}
