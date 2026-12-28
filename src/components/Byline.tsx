import clsx from "clsx";

/**
 * A meta line of parts joined by middle dots: "Neal Stephenson · 2008 · 400 pp". When it is too long for its
 * column, a part moves to the next line whole and the dot in front of it is clipped off (see `.byline` in
 * styles.css), so a narrow card never strands a dot at a line's end or starts a line with one.
 */
export function Byline({ parts, className }: { parts: (string | number | false | null | undefined)[]; className?: string }) {
  const shown = parts.filter((p): p is string | number => p !== false && p !== null && p !== undefined && p !== "");
  return (
    <p className={clsx("byline", className)}>
      <span>
        {shown.map((p, i) => (
          <span key={i}>{p}</span>
        ))}
      </span>
    </p>
  );
}
