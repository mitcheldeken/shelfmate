import clsx from "clsx";
import { CARD_BY_ID } from "../../shared/cards";
import { FEATURE_BY_ID } from "../../shared/rubric";
import { BAND_FLOOR, type Band } from "../../shared/fit";

const BAND_STYLE: Record<Band, string> = {
  Strong: "bg-pro-bg text-pro",
  Promising: "bg-pro-bg/60 text-pro",
  Mixed: "bg-sunken text-ink-2",
  Weak: "bg-con-bg text-con",
  "Not enough evidence": "bg-sunken text-muted",
};

type Status = Band | "Awaiting council" | "Scoring";

/**
 * A book's fit in one pill. With a grade it shows the number on its band's colour, and the band name
 * goes to the tooltip and to screen readers. Without one it shows the status in words.
 */
export function BandPill({ band, grade, className }: { band: Status; grade?: number | null; className?: string }) {
  const style = band === "Awaiting council" || band === "Scoring" ? "bg-warn-bg text-warn" : BAND_STYLE[band];
  const graded = typeof grade === "number";
  const label = graded ? `Fit ${grade} out of 100, ${band.toLowerCase()}` : undefined;
  return (
    <span
      className={clsx("inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap", graded && "tabular", style, className)}
      title={label}
      aria-label={label}
      role={graded ? "img" : undefined}
    >
      {graded ? grade : band}
    </span>
  );
}

/** A grade is a whole number from 0 to 100, so the ruler has 101 cells and 50 is its exact middle. */
const CELLS = 101;
const RULER_BANDS = [
  { name: "Weak", from: BAND_FLOOR.Weak, to: BAND_FLOOR.Mixed, track: "bg-[color-mix(in_oklab,var(--con)_28%,var(--surface))]" },
  { name: "Mixed", from: BAND_FLOOR.Mixed, to: BAND_FLOOR.Promising, track: "bg-line-strong" },
  { name: "Promising", from: BAND_FLOOR.Promising, to: BAND_FLOOR.Strong, track: "bg-[color-mix(in_oklab,var(--pro)_28%,var(--surface))]" },
  { name: "Strong", from: BAND_FLOOR.Strong, to: CELLS, track: "bg-[color-mix(in_oklab,var(--pro)_54%,var(--surface))]" },
] as const;

/**
 * Where a grade sits: the four bands to scale, a tick at 50 (a book that is ordinary on everything
 * the profile weighs) and an ink marker at the grade. It stands in for a "/ 100" label, which read
 * as a percentage. Neither end of the ruler is a score a real book gets.
 */
export function FitRuler({ grade, className }: { grade: number; className?: string }) {
  const width = (b: (typeof RULER_BANDS)[number]) => `${((b.to - b.from) / CELLS) * 100}%`;
  const at = ((Math.max(0, Math.min(100, grade)) + 0.5) / CELLS) * 100;
  return (
    <div
      className={clsx("select-none", className)}
      role="img"
      aria-label={`Scale: weak under ${BAND_FLOOR.Mixed}, mixed from ${BAND_FLOOR.Mixed}, promising from ${BAND_FLOOR.Promising}, strong from ${BAND_FLOOR.Strong}. 50 is a book that is ordinary for you.`}
    >
      <div className="flex text-[11px] leading-none text-muted" aria-hidden>
        {RULER_BANDS.map((b) => (
          <span key={b.name} className="flex justify-center whitespace-nowrap" style={{ width: width(b) }}>
            {b.name}
          </span>
        ))}
      </div>
      <div className="relative mt-1.5 flex h-[7px]" aria-hidden>
        {RULER_BANDS.map((b, i) => (
          <span key={b.name} className={clsx("h-full", i < RULER_BANDS.length - 1 && "pr-[3px]")} style={{ width: width(b) }}>
            <span className={clsx("block h-full rounded-full", b.track)} />
          </span>
        ))}
        <span
          className="absolute top-1/2 h-[15px] w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-surface"
          style={{ left: `${at}%` }}
        />
      </div>
      <div className="relative mt-0.5 h-[18px]" aria-hidden>
        <span className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-[3px] text-[11px] leading-none text-muted tabular" title="50 is a book that is ordinary on everything you care about">
          <span className="h-1 w-px bg-current opacity-60" />
          50
        </span>
      </div>
    </div>
  );
}

/** Four segments per feature. Known = solid, unknown = dashed outline, half scores half-filled. */
export function ScoreBar({ score, spread }: { score: number | null; spread?: number }) {
  return (
    <div className="flex items-center gap-[3px]" aria-label={score === null ? "unknown" : `${score} of 4`}>
      {[0, 1, 2, 3].map((i) => {
        const fill = score === null ? 0 : Math.max(0, Math.min(1, score - i));
        return (
          <span
            key={i}
            className={clsx("relative h-[7px] w-[22px] overflow-hidden rounded-full", score === null ? "border border-dashed border-line-strong" : "bg-sunken")}
          >
            {fill > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${fill * 100}%` }} />}
          </span>
        );
      })}
      {spread !== undefined && spread >= 2 && (
        <span className="ml-1 text-[11px] text-warn" title="Judges disagreed by 2+ points">
          split
        </span>
      )}
    </div>
  );
}

export const featureLabel = (id: string) => FEATURE_BY_ID[id]?.label ?? id;

/** The parts of the profile a feature matters to, by name: "Extraverted feeling · Type 2", not "Fe · 2". */
export const sourceNames = (ids: string[]) => ids.map((id) => CARD_BY_ID[id]?.label ?? "you").join(" · ") || "you";
