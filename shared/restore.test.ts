import { describe, expect, it } from 'vitest';
import { planRestore, restoreBatch, remapRow, TABLE_ORDER, REFERENCES, type RestoreTable } from './restore';

function fixture() {
  const feature = { id: 'wonder', score: 3, confidence: 'high', sourceIds: ['source1'] };
  return { format: 'shelf-export@1', exportedAt: '2026-11-18T12:00:00Z', rubricVersion: '1', data: {
    books: [{ _id: 'b1', _creationTime: 1, title: 'A book', authors: ['An author'], creators: [{ name: 'An author', role: 'author' }], subjects: ['fantasy'], medium: 'fiction_book', evidenceStatus: 'ready', councilStatus: 'scored', addedAt: 1, coverStorageId: 'storage1', coverSourceUrl: 'https://example.org/cover.jpg', evidence: [{ id: 'source1', type: 'review', text: 'Evidence' }] }, { _id: 'b2', title: 'Another book', authors: [], subjects: [], medium: 'fiction_book', evidenceStatus: 'failed', councilStatus: 'awaiting', addedAt: 2 }],
    lists: [{ _id: 'l1', name: 'Next', color: 'lake', createdAt: 2 }],
    boards: [{ _id: 'd1', name: 'Ideas', createdAt: 2, updatedAt: 3 }],
    profile: [{ _id: 'p1', mbti: 'ESFJ', bigFive: { O: 80 }, overrides: { wonder: 1 } }],
    judgements: [{ _id: 'j1', bookId: 'b1', judge: 'judge1', rubricVersion: '1', identity: 'known', familiarity: 'read', features: [feature], tags: [{ id: 'fantasy', confidence: 'high' }], proposedTags: [], limitations: [], createdAt: 3 }],
    enrichments: [{ _id: 'e1', bookId: 'b1', rubricVersion: '1', judges: ['judge1'], features: [feature], tags: [{ id: 'fantasy', votes: 1, of: 1 }], proposedTags: [], updatedAt: 3 }],
    listBooks: [{ _id: 'lb1', bookId: 'b1', listId: 'l1', addedAt: 3 }],
    boardItems: [{ _id: 'i1', boardId: 'd1', bookId: 'b1', kind: 'book', x: 5, y: 6, z: 1 }, { _id: 'i2', boardId: 'd1', listId: 'l1', kind: 'zone', text: 'Next', x: 50, y: 60, z: 0 }, { _id: 'i3', boardId: 'd1', kind: 'note', text: 'Read soon', x: 8, y: 9, z: 2 }],
    boardLinks: [{ _id: 'link1', boardId: 'd1', from: 'i1', to: 'i3', createdAt: 4 }],
  }, assets: [{ bookId: 'b1', storageId: 'storage1', url: 'https://old.example/cover', sourceUrl: 'https://example.org/cover.jpg' }] };
}
describe('restore plan', () => {
  it('round trips every table with fresh IDs and resolved references', () => {
    const original = fixture(), plan = planRestore(original), ids = new Map<string, string>();
    const data: Record<string, Record<string, unknown>[]> = {};
    for (const [index, row] of plan.rows.entries()) {
      const value = remapRow(row, (table, id) => {
        const mapped = ids.get(`${table}:${id}`); expect(mapped).toBeDefined(); return mapped!;
      });
      const newId = `new${index}`; ids.set(`${row.table}:${row.oldId}`, newId);
      (data[row.table] ??= []).push({ ...value, _id: newId, _creationTime: 99 });
    }
    const restored = planRestore({ ...original, data, assets: plan.assets.map(a => ({ ...a, bookId: ids.get(`books:${a.bookId}`) })) });
    const reverse = new Map([...ids.entries()].map(([old, id]) => [id, old.slice(old.indexOf(':') + 1)]));
    expect(restored.rows.map(r => ({ ...r, oldId: reverse.get(r.oldId), value: remapRow(r, (_t, id) => reverse.get(id)!) }))).toEqual(plan.rows);
    for (const row of restored.rows) for (const [key, table] of Object.entries(REFERENCES[row.table] ?? {})) if (row.value[key]) expect(restored.rows.some(r => r.table === table && r.oldId === row.value[key])).toBe(true);
    expect(TABLE_ORDER.indexOf('boardItems')).toBeLessThan(TABLE_ORDER.indexOf('boardLinks'));
  });
  it('reports unknown tables and strips retired and nested fields', () => {
    const input = fixture(); Object.assign(input.data, { future: [{}], users: [{ _id: 'owner' }] });
    Object.assign(input.data.books[0], { retired: true }); Object.assign(input.data.books[0].evidence![0], { retired: true });
    const p = planRestore(input);
    expect(p.warnings).toContain('Skipped table future. Auth and users are never restored.');
    expect(p.warnings).toContain('Stripped books.retired');
    expect(p.warnings).toContain('Stripped books.evidence.retired');
    expect(p.rows[0].value).not.toHaveProperty('_id'); expect(p.rows[0].value).not.toHaveProperty('coverStorageId');
  });
  it('accepts older exports without board links and nullable expired cover URLs', () => {
    const f = fixture(); delete (f.data as Partial<typeof f.data>).boardLinks;
    Object.assign(f.assets[0], { url: null }); expect(planRestore(f).counts.boardLinks).toBe(0);
  });
  it.each(['format', 'exportedAt', 'rubricVersion', 'assets'])('rejects invalid %s', field => { expect(() => planRestore({ ...fixture(), [field]: null })).toThrow(); });
  it('rejects duplicate IDs, missing references and invalid field types', () => {
    const a = fixture(); a.data.books.push(a.data.books[0]); expect(() => planRestore(a)).toThrow(/duplicate/);
    const b = fixture(); b.data.listBooks[0].bookId = 'missing'; expect(() => planRestore(b)).toThrow(/Unresolved/);
    const c = fixture(); Object.assign(c.data.books[0], { authors: 'wrong' }); expect(() => planRestore(c)).toThrow(/authors/);
  });
  it('rejects links across boards', () => {
    const f = fixture(); f.data.boards.push({ ...f.data.boards[0], _id: 'd2' }); f.data.boardItems[0].boardId = 'd2';
    expect(() => planRestore(f)).toThrow(/crosses boards/);
  });
  it('drops orphaned board links and feedback with a warning instead of refusing the file', () => {
    const f = fixture() as ReturnType<typeof fixture> & { data: Record<string, unknown[]> };
    f.data.boardLinks.push({ _id: 'link2', boardId: 'd1', from: 'i1', to: 'gone', createdAt: 5 });
    f.data.feedback = [{ _id: 'f1', bookId: 'gone', disputes: [], grade: 70, drivers: [], rubricVersion: 'v', profileLabel: 'ESFJ', updatedAt: 1 },
      { _id: 'f2', bookId: 'b1', verdict: 'right', disputes: [], grade: 70, drivers: [], rubricVersion: 'v', profileLabel: 'ESFJ', updatedAt: 1 }];
    const p = planRestore(f);
    expect(p.counts.boardLinks).toBe(1);
    expect(p.counts.feedback).toBe(1);
    expect(p.warnings.some(w => w.startsWith('Dropped boardLinks'))).toBe(true);
    expect(p.warnings.some(w => w.startsWith('Dropped feedback'))).toBe(true);
  });
  it('preserves dependency order for all references', () => {
    for (const table of TABLE_ORDER) for (const target of Object.values(REFERENCES[table] ?? {})) expect(TABLE_ORDER.indexOf(target as RestoreTable)).toBeLessThan(TABLE_ORDER.indexOf(table));
  });
});

// Large restores cannot rely on a single mutation, even when individual documents fit.
it('bounds batches by document count and bytes', () => {
  const row = planRestore(fixture()).rows[0];
  const many = Array.from({ length: 200 }, (_, i) => ({ ...row, oldId: String(i) }));
  expect(restoreBatch(many, 0)).toHaveLength(32);
  expect(restoreBatch(many, 195)).toHaveLength(5);
  const big = { ...row, value: { ...row.value, description: 'a'.repeat(400_000) } };
  expect(restoreBatch([big, big], 0)).toHaveLength(1);
  const invalid = fixture(); Object.assign(invalid.data.books[0], { description: 'a'.repeat(700_000) });
  expect(() => planRestore(invalid)).toThrow(/too large/);
});
it('rejects duplicate cover assets', () => {
  const f = fixture(); f.assets.push(f.assets[0]); expect(() => planRestore(f)).toThrow(/Duplicate/);
});
