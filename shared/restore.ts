import { RUBRIC_VERSION } from "./rubric";
/** Portable export planning. Keep these allowlists aligned with convex/schema.ts. */
export const TABLE_ORDER = ['books', 'lists', 'boards', 'profile', 'judgements', 'enrichments', 'listBooks', 'boardItems', 'boardLinks', 'feedback', 'tuning'] as const;
/** Tables added after the first export format: an older file without them restores them as empty, silently. */
const LATER_TABLES: readonly string[] = ['boardLinks', 'feedback', 'tuning'];
export type RestoreTable = typeof TABLE_ORDER[number];
export type Row = Record<string, unknown>;
export const REFERENCES: Partial<Record<RestoreTable, Record<string, RestoreTable>>> = {
  judgements: { bookId: 'books' }, enrichments: { bookId: 'books' },
  listBooks: { listId: 'lists', bookId: 'books' },
  boardItems: { boardId: 'boards', bookId: 'books', listId: 'lists' },
  boardLinks: { boardId: 'boards', from: 'boardItems', to: 'boardItems' },
  feedback: { bookId: 'books' },
};
// A trailing ? means optional; [] means an array. Object descriptors recursively strip retired fields.
type Shape = Record<string, string | { shape: Shape; array?: boolean; optional?: boolean }>;
const feature: Shape = { id: 'string', score: 'nullableNumber', basis: 'string?', confidence: 'string?', evidence: 'string?', spoiler: 'boolean?', spread: 'number?', votes: 'nullableNumber[]?', sourceIds: 'string[]?' };
const shapes: Record<RestoreTable, Shape> = {
  books: { title: 'string', subtitle: 'string?', authors: 'string[]', creators: { shape: { name: 'string', role: 'string' }, array: true, optional: true }, locked: 'string[]?', year: 'number?', pages: 'number?', isbn: 'string?', olWorkKey: 'string?', olCoverId: 'number?', googleId: 'string?', coverSourceUrl: 'string?', coverColor: 'string?', coverAspect: 'number?', description: 'string?', subjects: 'string[]', medium: 'string', evidence: { shape: { id: 'string', type: 'string', url: 'string?', text: 'string' }, array: true, optional: true }, evidenceAt: 'number?', evidenceStatus: 'string', councilStatus: 'string', addedAt: 'number' },
  judgements: { bookId: 'string', judge: 'string', rubricVersion: 'string', promptVersion: 'string?', identity: 'string', familiarity: 'string', oneLine: 'string?', features: { shape: feature, array: true }, tags: { shape: { id: 'string', confidence: 'string' }, array: true }, proposedTags: { shape: { label: 'string', why: 'string?' }, array: true }, limitations: 'string[]', warnings: 'string[]?', createdAt: 'number' },
  enrichments: { bookId: 'string', rubricVersion: 'string', judges: 'string[]', excluded: { shape: { judge: 'string', reason: 'string' }, array: true, optional: true }, thin: { shape: { judge: 'string', scored: 'number', of: 'number' }, array: true, optional: true }, oneLine: 'string?', features: { shape: feature, array: true }, tags: { shape: { id: 'string', votes: 'number', of: 'number' }, array: true }, proposedTags: 'string[]', updatedAt: 'number' },
  lists: { name: 'string', color: 'string', createdAt: 'number' }, listBooks: { listId: 'string', bookId: 'string', addedAt: 'number' },
  boards: { name: 'string', createdAt: 'number', updatedAt: 'number' },
  boardItems: { boardId: 'string', kind: 'string', bookId: 'string?', listId: 'string?', text: 'string?', color: 'string?', x: 'number', y: 'number', w: 'number?', h: 'number?', z: 'number' },
  boardLinks: { boardId: 'string', from: 'string', to: 'string', createdAt: 'number' },
  feedback: { bookId: 'string', verdict: 'string?', disputes: { shape: { feature: 'string', kind: 'string' }, array: true }, note: 'string?', grade: 'nullableNumber', drivers: { shape: { feature: 'string', value: 'number' }, array: true }, rubricVersion: 'string', profileLabel: 'string', updatedAt: 'number' },
  tuning: { feature: 'string', decision: 'string', from: 'number', to: 'number?', at: 'number' },
  profile: { mbti: 'string?', enneagram: 'number?', wing: 'number?', tritype: 'number[]?', instincts: 'string[]?', bigFive: { shape: { O: 'number?', C: 'number?', E: 'number?', A: 'number?', N: 'number?' }, optional: true }, overrides: 'numberRecord?', harmTolerance: 'number?' },
};
function object(value: unknown, path: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} must be an object.`);
  return value as Row;
}
function scalar(value: unknown, type: string): boolean {
  if (type.endsWith('[]')) return Array.isArray(value) && value.every(v => scalar(v, type.slice(0, -2)));
  if (type === 'nullableNumber') return value === null || scalar(value, 'number');
  if (type === 'numberRecord') return !!value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(v => scalar(v, 'number'));
  return typeof value === type && (type !== 'number' || Number.isFinite(value));
}
function strip(value: unknown, shape: Shape, path: string, warnings: Set<string>): Row {
  const row = object(value, path), clean: Row = {};
  for (const key of Object.keys(row)) if (!(key in shape)) warnings.add(`Stripped ${path}.${key}`);
  for (const [key, rule] of Object.entries(shape)) {
    const v = row[key], at = `${path}.${key}`;
    const optional = typeof rule === 'string' ? rule.endsWith('?') : rule.optional;
    if (v === undefined && optional) continue;
    if (typeof rule === 'string') {
      if (!scalar(v, rule.replace(/\?$/, ''))) throw new Error(`Invalid ${at}.`);
      clean[key] = v;
    } else if (rule.array) {
      if (!Array.isArray(v)) throw new Error(`${at} must be an array.`);
      clean[key] = v.map(x => strip(x, rule.shape, at, warnings));
    } else clean[key] = strip(v, rule.shape, at, warnings);
  }
  return clean;
}
export type PlannedRow = { table: RestoreTable; oldId: string; value: Row };
export type Asset = { bookId: string; url?: string; sourceUrl?: string };
export function planRestore(input: unknown) {
  const file = object(input, 'Export');
  if (file.format !== 'shelf-export@1') throw new Error('Expected a shelf-export@1 file.');
  if (typeof file.exportedAt !== 'string' || !Number.isFinite(Date.parse(file.exportedAt))) throw new Error('Invalid export date.');
  if (typeof file.rubricVersion !== 'string') throw new Error('Missing rubric version.');
  const data = object(file.data, 'data'), warnings = new Set<string>(), rows: PlannedRow[] = [];
  if (file.rubricVersion !== RUBRIC_VERSION) warnings.add(`Export rubric ${file.rubricVersion} differs from this shelf's ${RUBRIC_VERSION}. Scores are preserved as exported.`);
  for (const name of Object.keys(data)) if (!TABLE_ORDER.includes(name as RestoreTable)) warnings.add(`Skipped table ${name}. Auth and users are never restored.`);
  const ids = new Map<RestoreTable, Set<string>>();
  const counts = {} as Record<RestoreTable, number>;
  for (const table of TABLE_ORDER) {
    if (!(table in data) && !LATER_TABLES.includes(table)) warnings.add(`Missing table ${table}; restoring it as empty.`);
    const source = table in data ? data[table] : [];
    if (!Array.isArray(source)) throw new Error(`${table} must be an array.`);
    if (table === 'profile' && source.length > 1) throw new Error('Only one profile can be restored.');
    const seen = new Set<string>(); ids.set(table, seen); counts[table] = source.length;
    for (const raw of source) {
      const row = object(raw, table);
      if (typeof row._id !== 'string' || !row._id || seen.has(row._id)) throw new Error(`Missing or duplicate id in ${table}.`);
      seen.add(row._id);
      const value = strip(row, shapes[table], table, warnings);
      if (new TextEncoder().encode(JSON.stringify(value)).length > 650_000) throw new Error(`A row in ${table} is too large to restore safely.`);
      rows.push({ table, oldId: row._id, value });
    }
  }
  // Derived rows (a board arrow, a reaction to a grade) whose target is gone are dropped with a warning:
  // one orphan must not make a whole backup unrestorable. Core rows stay strict.
  const resolves = (row: PlannedRow) => Object.entries(REFERENCES[row.table] ?? {}).every(([key, target]) => row.value[key] === undefined || ids.get(target)?.has(row.value[key] as string));
  for (let i = rows.length - 1; i >= 0; i--) {
    if ((rows[i].table === 'boardLinks' || rows[i].table === 'feedback') && !resolves(rows[i])) {
      warnings.add(`Dropped ${rows[i].table} rows that point at missing rows.`);
      counts[rows[i].table]--;
      rows.splice(i, 1);
    }
  }
  for (const row of rows) for (const [key, target] of Object.entries(REFERENCES[row.table] ?? {})) {
    const id = row.value[key];
    if (id !== undefined && !ids.get(target)?.has(id as string)) throw new Error(`Unresolved ${row.table}.${key}: ${String(id)}`);
  }
  const items = new Map(rows.filter(r => r.table === 'boardItems').map(r => [r.oldId, r.value]));
  for (const r of rows.filter(r => r.table === 'boardLinks')) for (const key of ['from', 'to']) {
    if (items.get(r.value[key] as string)?.boardId !== r.value.boardId) throw new Error('A board link crosses boards.');
  }
  if (!Array.isArray(file.assets)) throw new Error('Missing cover manifest.');
  const assetBooks = new Set<string>();
  const assets: Asset[] = file.assets.map(raw => {
    const a = object(raw, 'asset');
    if (typeof a.bookId !== 'string' || !ids.get('books')!.has(a.bookId)) throw new Error('Cover refers to a missing book.');
    if (assetBooks.has(a.bookId)) throw new Error('Duplicate book in cover manifest.');
    assetBooks.add(a.bookId);
    for (const k of ['url', 'sourceUrl']) if (a[k] != null && typeof a[k] !== 'string') throw new Error(`Invalid cover ${k}.`);
    return { bookId: a.bookId, ...(typeof a.url === 'string' ? { url: a.url } : {}), ...(typeof a.sourceUrl === 'string' ? { sourceUrl: a.sourceUrl } : {}) };
  });
  return { rows, assets, counts, warnings: [...warnings], exportedAt: file.exportedAt, rubricVersion: file.rubricVersion };
}
export function remapRow(row: PlannedRow, resolve: (table: RestoreTable, oldId: string) => string): Row {
  const value = { ...row.value };
  for (const [key, target] of Object.entries(REFERENCES[row.table] ?? {})) if (value[key] !== undefined) value[key] = resolve(target, value[key] as string);
  return value;
}

/** Bound both document count and encoded payload, leaving room for remapped IDs. */
export function restoreBatch(rows: PlannedRow[], cursor: number): PlannedRow[] {
  const batch: PlannedRow[] = []; let bytes = 0;
  for (const row of rows.slice(cursor, cursor + 32)) {
    const size = new TextEncoder().encode(JSON.stringify(row)).length;
    if (batch.length && bytes + size > 700_000) break;
    batch.push(row); bytes += size;
  }
  return batch;
}
