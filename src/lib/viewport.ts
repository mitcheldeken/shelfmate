import { useEffect, useSyncExternalStore, type RefObject } from "react";

/** Phone width: layouts that need the full narrow column (bottom sheet, the board's shelf strip). */
export const PHONE = "(max-width: 767px)";
/** Any phone, landscape included. Mirrors the `compact` CSS variant in styles.css; keep the two in step. */
export const COMPACT = "(max-width: 767px), (max-height: 500px) and (pointer: coarse)";

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * A popover that opens low in a scrolling panel (the book sheet) can start below the panel's visible edge, cut off
 * until the panel is scrolled; on a landscape phone that was nearly the whole picker. Scroll it into view as it opens.
 */
export function useRevealOnOpen(ref: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" }));
    return () => cancelAnimationFrame(id);
  }, [open, ref]);
}

let locks = 0;
/** Stop the page behind a modal surface from scrolling. Counted, so stacked surfaces release in any order. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const el = document.documentElement;
    if (locks++ === 0) el.style.overflow = "hidden";
    return () => {
      if (--locks === 0) el.style.overflow = "";
    };
  }, [active]);
}
