// Crawl every item (id, name, traits) of the given Satflow collections plus Satflow's own trait counts.
// One request at a time, a pause between requests, 30 s timeout, 4 tries per page. Usage: node crawl.mjs <outDir> slug...
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const [out, ...slugs] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const API = 'https://backend.satflow.com/trpc/';
const PAUSE = 1500;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let limited = 0;
async function call(proc, input) {
  const url = API + proc + '?input=' + encodeURIComponent(JSON.stringify({ json: input }));
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30_000) });
      if (res.status === 429) { console.log(new Date().toISOString().slice(11, 19), '429, waiting 120 s'); await sleep(120_000); attempt = 0; if (++limited > 15) throw new Error('rate limited too often'); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!j.result?.data?.json) throw new Error('no data');
      return j.result.data.json;
    } catch (e) {
      if (attempt >= 4) throw new Error(`${proc} ${JSON.stringify(input)}: ${e.message}`);
      await sleep(2000 * attempt);
    }
  }
}

for (const slug of slugs) {
  const file = join(out, slug + '.json');
  if (existsSync(file)) { console.log(slug, 'already done'); continue; }
  const many = await call('collections.getMany', { collectionIds: [slug], includeAttributes: true });
  const collection = many.collections?.[0];
  if (!collection) throw new Error('no collection ' + slug);
  const part = file + '.part';
  let { tokens, cursor } = existsSync(part) ? JSON.parse(readFileSync(part, 'utf8')) : { tokens: [], cursor: 0 };
  const started = Date.now();
  for (; cursor !== null && cursor !== undefined;) {
    await sleep(PAUSE);
    const page = await call('inscriptions.getInscriptions', { collection_id: slug, limit: 50, cursor });
    for (const t of page.tokens) tokens.push({ id: t.inscription_id, number: t.inscription_number, name: t.name, item_id: t.item_id, content_type: t.content_type, attributes: t.attributes, listed: !!t.listing });
    cursor = page.tokens.length ? page.nextCursor : null;
    if (cursor % 20 === 0) writeFileSync(part, JSON.stringify({ tokens, cursor }));
    if (cursor % 200 === 0) console.log(new Date().toISOString().slice(11, 19), slug, tokens.length, '/', collection.total_items);
  }
  rmSync(part, { force: true });
  writeFileSync(file, JSON.stringify({ fetchedAt: new Date().toISOString(), collection, tokens }));
  console.log(new Date().toISOString().slice(11, 19), slug, 'done', tokens.length, 'of', collection.total_items, Math.round((Date.now() - started) / 1000) + 's');
}
console.log('ALL DONE');
