// Converts crawled Satflow collections into the common ordinals metadata format qord reads
// ([{id, meta: {name, attributes: [{trait_type, value}]}}]) and writes sources.json, the `collectionSources` list for
// the signed qord config. Usage: node scripts/convert.mjs <rawDir>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = process.argv[2];
const BASE = 'https://raw.githubusercontent.com/Trac-Systems/qord-collections/main/';
const only = process.env.ONLY?.split(',');
const all = JSON.parse(readFileSync(join(root, 'collections.json'), 'utf8'));

// ONLY converts some collections again; sources.json always lists every collection in collections.json.
// Collections without a `satflow` slug come from their own source (see `from` in collections.json).
for (const c of all.filter(c => c.satflow && (!only || only.includes(c.slug)))) {
  const crawl = JSON.parse(readFileSync(join(raw, c.satflow + '.json'), 'utf8'));
  const seen = new Set();
  const rows = [];
  for (const t of crawl.tokens) {
    if (!/^[0-9a-f]{64}i\d+$/.test(t.id) || seen.has(t.id)) continue;
    seen.add(t.id);
    const attributes = (t.attributes ?? []).map(a => ({ trait_type: String(a.key), value: a.value }));
    rows.push({ id: t.id, meta: { name: t.name ?? undefined, attributes } });
  }
  writeFileSync(join(root, 'collections', c.slug + '.json'), JSON.stringify(rows));
  console.log(c.slug, rows.length, 'items of', crawl.collection.total_items);
}

const sources = all.map(c => {
  if (!existsSync(join(root, 'collections', c.slug + '.json'))) throw new Error(`collections/${c.slug}.json is missing`);
  const icon = ['png', 'jpg', 'webp', 'avif', 'gif'].map(ext => `icons/${c.slug}.${ext}`).find(p => existsSync(join(root, p)));
  return { slug: c.slug, name: c.name, kind: c.kind, ...(c.ticker ? { ticker: c.ticker } : {}),
    items: BASE + 'collections/' + c.slug + '.json', ...(icon ? { icon: BASE + icon } : {}) };
});
writeFileSync(join(root, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
