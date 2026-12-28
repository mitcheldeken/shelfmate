import { describe, expect, it } from "vitest";
import { arrowBetween } from "./arrow";

const box = (x: number, y: number, w = 104, h = 156) => ({ x, y, w, h });
/** Start and end points of the curve. */
const ends = (line: string) => {
  const [, x0, y0, , , x1, y1] = line.match(/^M(\S+) (\S+)Q(\S+) (\S+) (\S+) (\S+)$/)!.map(Number);
  return { x0, y0, x1, y1 };
};

describe("arrowBetween", () => {
  it("runs from the facing edge of one box to the facing edge of the other, clear of both", () => {
    const { x0, y0, x1, y1 } = ends(arrowBetween(box(0, 0), box(400, 0))!.line);
    expect(x0).toBe(104 + 9);
    expect(x1).toBe(400 - 9);
    expect(y0).toBe(78);
    expect(y1).toBe(78);
  });

  it("leaves through the top or bottom when the other box is above or below", () => {
    const { x0, y0, y1 } = ends(arrowBetween(box(0, 0), box(0, 400))!.line);
    expect(x0).toBe(52);
    expect(y0).toBe(156 + 9);
    expect(y1).toBe(400 - 9);
  });

  it("stays clear of what sits under a box, on the way out and on the way in", () => {
    const titled = { ...box(0, 0), foot: 30 };
    expect(ends(arrowBetween(titled, box(0, 400))!.line).y0).toBe(156 + 30 + 9);
    expect(ends(arrowBetween(box(0, 400), titled)!.line).y1).toBe(156 + 30 + 9);
    expect(ends(arrowBetween(titled, box(0, -400))!.line).y0).toBe(-9); // nothing above it to clear
    expect(ends(arrowBetween(titled, box(400, 0))!.line).x0).toBe(104 + 9);
  });

  it("bows the two directions to opposite sides", () => {
    const control = (line: string) => Number(line.match(/Q\S+ (\S+)/)![1]);
    const there = control(arrowBetween(box(0, 0), box(400, 0))!.line);
    const back = control(arrowBetween(box(400, 0), box(0, 0))!.line);
    expect(there).toBeGreaterThan(78);
    expect(back).toBeLessThan(78);
  });

  it("points its head at the box it arrives at", () => {
    const { head, line } = arrowBetween(box(0, 0), box(400, 0))!;
    const { x1, y1 } = ends(line);
    const [, wx, , tx, ty] = head.match(/^M(\S+) (\S+)L(\S+) (\S+)L/)!.map(Number);
    expect([tx, ty]).toEqual([x1, y1]);
    expect(wx).toBeLessThan(x1); // the wings trail behind the tip
  });

  it("draws nothing between boxes that overlap or all but touch", () => {
    expect(arrowBetween(box(0, 0), box(0, 0))).toBeNull();
    expect(arrowBetween(box(0, 0), box(50, 20))).toBeNull();
    expect(arrowBetween(box(0, 0), box(120, 0))).toBeNull();
  });

  it("reaches a bare point, for the arrow being drawn", () => {
    const { x1, y1 } = ends(arrowBetween(box(0, 0), { x: 300, y: 78, w: 0, h: 0 })!.line);
    expect(x1).toBe(300 - 9);
    expect(y1).toBe(78);
  });
});
