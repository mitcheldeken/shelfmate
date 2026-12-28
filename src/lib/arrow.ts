/** Geometry for the board's read-after arrows: a gently bowed curve from the edge of one box to the edge of another. */
export type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Room under the box that belongs to it (a book's title): an arrow leaving or arriving underneath stays clear of it. */
  foot?: number;
};
export type Arrow = {
  /** SVG path of the curve. */
  line: string;
  /** SVG path of the open arrowhead at the far end. */
  head: string;
};

const GAP = 9; // clear of the selection outline (2px at 4px offset)
const HEAD = 9;

/** Where the ray from a box's centre towards (dx, dy) leaves the box grown by `gap`, as a distance along the ray. */
function exit(box: Box, dx: number, dy: number, gap: number) {
  const tx = dx ? (box.w / 2 + gap) / Math.abs(dx) : Infinity;
  const ty = dy ? (box.h / 2 + gap + (dy > 0 ? (box.foot ?? 0) : 0)) / Math.abs(dy) : Infinity;
  return Math.min(tx, ty);
}

const n = (v: number) => Math.round(v * 10) / 10;

/** The arrow from `a` to `b`, or `null` when they overlap or all but touch and there is no room to draw one. */
export function arrowBetween(a: Box, b: Box): Arrow | null {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const dx = bx - ax, dy = by - ay;
  if (!dx && !dy) return null;
  const t0 = exit(a, dx, dy, GAP), t1 = 1 - exit(b, -dx, -dy, GAP);
  const span = Math.hypot(dx, dy) * (t1 - t0);
  if (span < HEAD * 2) return null;
  const x0 = ax + dx * t0, y0 = ay + dy * t0;
  const x1 = ax + dx * t1, y1 = ay + dy * t1;
  // Bow to one side of the straight line, more for longer arrows, so the curve reads as drawn by hand.
  const bow = Math.min(34, span * 0.16);
  const len = Math.hypot(dx, dy);
  const cx = (x0 + x1) / 2 + (-dy / len) * bow, cy = (y0 + y1) / 2 + (dx / len) * bow;
  // The head lies along the curve's direction where it arrives.
  const angle = Math.atan2(y1 - cy, x1 - cx);
  const wing = (turn: number) => `${n(x1 - HEAD * Math.cos(angle + turn))} ${n(y1 - HEAD * Math.sin(angle + turn))}`;
  return {
    line: `M${n(x0)} ${n(y0)}Q${n(cx)} ${n(cy)} ${n(x1)} ${n(y1)}`,
    head: `M${wing(0.5)}L${n(x1)} ${n(y1)}L${wing(-0.5)}`,
  };
}
