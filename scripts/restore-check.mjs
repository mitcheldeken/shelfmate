#!/usr/bin/env node
// Usage: node scripts/restore-check.mjs before.json after.json
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const refs = { judgements: { bookId: 'books' }, enrichments: { bookId: 'books' }, listBooks: { bookId: 'books', listId: 'lists' }, boardItems: { boardId: 'boards', bookId: 'books', listId: 'lists' }, boardLinks: { boardId: 'boards', from: 'boardItems', to: 'boardItems' }, feedback: { bookId: 'books' } };
const tables = ['books', 'lists', 'boards', 'profile', 'judgements', 'enrichments', 'listBooks', 'boardItems', 'boardLinks', 'feedback', 'tuning'];
const ignored = new Set(['_id', '_creationTime', 'coverStorageId', 'addedAt', 'createdAt', 'updatedAt', 'at']);
const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)])) : v;
export function comparable(file) {
  if (file.format !== 'shelf-export@1' || !file.data) throw new Error('Expected shelf-export@1.');
  const maps = Object.fromEntries(tables.map(t => [t, new Map((file.data[t] ?? []).map(r => [r._id, r]))]));
  const memo = new Map();
  function row(table, value) {
    const key = `${table}:${value._id}`;
    if (memo.has(key)) return memo.get(key);
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (ignored.has(k)) continue;
      const target = refs[table]?.[k];
      if (target) {
        const referenced = maps[target].get(v);
        if (!referenced) throw new Error(`Unresolved ${table}.${k}: ${v}`);
        clean[k] = row(target, referenced);
      } else clean[k] = v;
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(stable(clean))).digest('hex');
    memo.set(key, fingerprint); return fingerprint;
  }
  const data = Object.fromEntries(tables.map(t => [t, [...maps[t].values()].map(v => row(t, v)).sort()]));
  // Check that every previously stored cover still has a stored file after restore.
  const covers = (file.assets ?? []).map(a => {
    const book = maps.books.get(a.bookId);
    if (!book) throw new Error(`Cover refers to missing book ${a.bookId}`);
    return row('books', book);
  }).sort();
  return { rubricVersion: file.rubricVersion, data, covers };
}
export function differences(before, after) {
  const a = comparable(before), b = comparable(after), result = [];
  if (a.rubricVersion !== b.rubricVersion) result.push(`Rubric changed: ${a.rubricVersion} → ${b.rubricVersion}`);
  for (const t of tables) {
    const left = [...a.data[t]], right = [...b.data[t]];
    for (const hash of a.data[t]) { const i = right.indexOf(hash); if (i >= 0) { right.splice(i, 1); left.splice(left.indexOf(hash), 1); } }
    if (left.length || right.length) result.push(`${t}: ${a.data[t].length} → ${b.data[t].length} rows; ${left.length} missing or changed, ${right.length} new or changed`);
  }
  if (JSON.stringify(a.covers) !== JSON.stringify(b.covers)) result.push(`Stored cover manifests differ (${a.covers.length} → ${b.covers.length}). Check restore's cover failure list.`);
  for (const t of new Set([...Object.keys(before.data), ...Object.keys(after.data)])) if (!tables.includes(t)) result.push(`Ignored unsupported table: ${t}`);
  return result;
}
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node scripts/restore-check.mjs before.json after.json');
    const result = differences(...process.argv.slice(2).map(p => JSON.parse(readFileSync(p, 'utf8'))));
    console.log(result.length ? result.join('\n') : 'Restore matches: rows, references and stored cover manifest. IDs, storage URLs and timestamps ignored.');
    process.exitCode = result.length ? 1 : 0;
  } catch (error) { console.error(error.message); process.exitCode = 2; }
}
