import clsx from "clsx";
import { KINDS, KIND_LABEL, type Kind } from "../../shared/kind";
import { setKind } from "@/lib/kind";

/**
 * Fiction or non-fiction: the two shelves, named side by side, the one in view in ink. It is the page's
 * title on the shelf itself (`title`) and a quieter pair beside the title elsewhere (`inline`).
 * Render it only when both shelves hold books; with one shelf there is nothing to choose.
 */
export function KindSwitch({
  kind,
  counts,
  size = "title",
  onSwitch,
  className,
}: {
  kind: Kind;
  counts: Record<Kind, number>;
  size?: "title" | "inline";
  /** Called after the shelf changed, for a page that has to drop state belonging to the old one. */
  onSwitch?: (kind: Kind) => void;
  className?: string;
}) {
  const title = size === "title";
  return (
    <div role="group" aria-label="Shelf" className={clsx("flex items-baseline", title ? "gap-5" : "gap-3.5", className)}>
      {KINDS.map((k) => {
        const on = k === kind;
        const text = clsx(
          "inline-flex items-baseline rounded-md whitespace-nowrap transition-colors duration-150",
          title ? "gap-2 text-[26px] font-semibold tracking-[-0.02em]" : "gap-1.5 text-[15px] font-medium pointer-coarse:py-2",
          on ? "text-ink" : "text-muted hover:text-ink-2 active:text-ink-2",
        );
        const count = <span className={clsx("font-normal tracking-normal text-muted tabular", title ? "text-[14px]" : "text-[12.5px]")}>{counts[k]}</span>;
        // The shelf in view is the heading; the other one is the way over to it.
        if (on && title)
          return (
            <h1 key={k} className={text}>
              {KIND_LABEL[k]} {count}
            </h1>
          );
        return (
          <button key={k} type="button" aria-pressed={on} onClick={() => {
              if (on) return;
              setKind(k);
              onSwitch?.(k);
            }} className={text}>
            {KIND_LABEL[k]} {count}
          </button>
        );
      })}
    </div>
  );
}
