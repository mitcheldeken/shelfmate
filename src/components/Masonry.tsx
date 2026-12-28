import { useCallback, useEffect, useRef, useState } from "react";
import { recall, remember } from "@/lib/cache";

const colsFor = (w: number) => (w < 640 ? 2 : w < 900 ? 3 : w < 1200 ? 4 : w < 1500 ? 5 : 6);

/**
 * What the last grid on screen measured: card heights, the column count, and the window width they belong to.
 * A grid starts from these, so its cards open in the columns they were left in instead of being dealt out again
 * as they are measured. A card that changes column is remounted, and its cover is decoded again.
 * Kept in the device snapshot, so it also holds across a reload and is dropped on sign-out.
 */
type Seen = { heights: Record<string, number>; cols: number; width: number };
const KEY = "grid";
let seen: Seen | undefined;

/** The last layout, if it was measured at this window width. Heights from another width would deal the cards wrongly. */
function last() {
  seen ??= recall<Seen>(KEY);
  return seen && seen.width === window.innerWidth ? seen : undefined;
}

/**
 * Masonry that keeps rank order readable left-to-right and columns level:
 * each item goes to the currently shortest column (ties break left), using measured heights.
 */
export function Masonry<T>({ items, render, keyOf }: { items: T[]; render: (item: T, index: number) => React.ReactNode; keyOf: (item: T) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(() => last()?.cols || colsFor(window.innerWidth - 64));
  const [heights, setHeights] = useState(() => last()?.heights ?? {});
  useEffect(() => {
    seen = { heights, cols: n, width: window.innerWidth };
    remember(KEY, seen);
  }, [heights, n]);
  const observers = useRef(new Map<string, ResizeObserver>());

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setN(colsFor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => observers.current.forEach((o) => o.disconnect()), []);

  const measure = useCallback((key: string) => (node: HTMLDivElement | null) => {
    observers.current.get(key)?.disconnect();
    observers.current.delete(key);
    if (!node) return;
    const ro = new ResizeObserver(([e]) => {
      const h = Math.round(e.contentRect.height);
      setHeights((prev) => (Math.abs((prev[key] ?? 0) - h) > 2 ? { ...prev, [key]: h } : prev));
    });
    ro.observe(node);
    observers.current.set(key, ro);
  }, []);

  const cols: { it: T; i: number }[][] = Array.from({ length: n }, () => []);
  const sums = new Array(n).fill(0);
  items.forEach((it, i) => {
    let c = 0;
    for (let k = 1; k < n; k++) if (sums[k] < sums[c] - 1) c = k;
    cols[c].push({ it, i });
    sums[c] += heights[keyOf(it)] ?? 420;
  });
  return (
    <div ref={ref} className="flex items-start gap-3 sm:gap-4 md:gap-5">
      {cols.map((col, ci) => (
        <div key={ci} className="flex min-w-0 flex-1 flex-col">
          {col.map(({ it, i }) => (
            <div key={keyOf(it)} ref={measure(keyOf(it))}>
              {render(it, i)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
