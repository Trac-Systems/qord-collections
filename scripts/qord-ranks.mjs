// Runs every converted collection through qord's own parser and writes what qord would show:
// per item rank and traits, plus the source check. Usage: node scripts/qord-ranks.mjs <qordDir> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [qordDir, out] = process.argv.slice(2);
const { parseItems, validSource } = await import(pathToFileURL(resolve(qordDir, 'src/collections/external.js')));
mkdirSync(out, { recursive: true });
const sources = JSON.parse(readFileSync(join(root, 'sources.json'), 'utf8'));
for (const s of sources) {
  if (!validSource(s)) throw new Error('qord refuses source ' + s.slug);
  const bytes = readFileSync(join(root, 'collections', s.slug + '.json'));
  const t0 = performance.now();
  const { items, count } = parseItems(JSON.parse(bytes));
  const ms = Math.round(performance.now() - t0);
  const rows = {};
  for (const [id, it] of items) rows[id] = { rank: it.rank ?? null, attrs: it.attrs };
  writeFileSync(join(out, s.slug + '.json'), JSON.stringify({ count, rows }));
  console.log(s.slug, 'items', count, 'bytes', bytes.length, 'parse ms', ms);
}
