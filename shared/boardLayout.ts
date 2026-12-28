/** The first layout of a "board from my lists": every list as a coloured zone holding its books, in rows. */
export type LaidOut<L, B> =
  | { kind: "zone"; listId: L; text: string; color: string; x: number; y: number; w: number; h: number; z: number }
  | { kind: "book"; bookId: B; x: number; y: number; z: number };

export function layOutLists<L, B>(lists: { id: L; name: string; color: string; books: B[] }[]): LaidOut<L, B>[] {
  const items: LaidOut<L, B>[] = [];
  let x = 80, y = 80, rowH = 0, z = 1;
  for (const l of lists) {
    const cols = Math.min(Math.max(l.books.length, 2), 5);
    const w = cols * 120 + 40, h = Math.ceil(Math.max(l.books.length, 1) / cols) * 200 + 70;
    if (x + w > 1800) {
      x = 80;
      y += rowH + 60;
      rowH = 0;
    }
    items.push({ kind: "zone", listId: l.id, text: l.name, color: l.color, x, y, w, h, z: 0 });
    l.books.forEach((bookId, i) => items.push({ kind: "book", bookId, x: x + 24 + (i % cols) * 120, y: y + 56 + Math.floor(i / cols) * 200, z: z++ }));
    x += w + 60;
    rowH = Math.max(rowH, h);
  }
  return items;
}
