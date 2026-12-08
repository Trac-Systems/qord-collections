// Builds the owner-signed qord market config (qord/v1/ctl) with sources.json as collectionSources and, with
// --send, publishes it from the root identity (same steps as `gator root publish`). Prints the message and the
// peer count only, never key material.
// Usage: node scripts/publish-config.mjs --qord <qordDir> --gator <gatorDir> --seq N [--fee-bps B] [--send --seed-file FILE] [--wait S]
// --fee-bps: the market fee in basis points (0 = no fee; default: the release's default).
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { qord: { type: 'string' }, gator: { type: 'string' }, seq: { type: 'string' },
  send: { type: 'boolean' }, 'seed-file': { type: 'string' }, wait: { type: 'string' }, linger: { type: 'string' }, 'fee-bps': { type: 'string' } } });
const load = (dir, path) => import(pathToFileURL(resolve(dir, path)));
const { DEFAULT_CONFIG, validConfig } = await load(values.qord, 'src/market.js');
const { validSource } = await load(values.qord, 'src/collections/external.js');
const { ROOT_KEY } = await load(values.qord, 'packages/bundle/src/root-key.js');

const sources = JSON.parse(readFileSync(join(root, 'sources.json'), 'utf8'));
const bad = sources.filter(s => !validSource(s)).map(s => s.slug);
if (bad.length) throw new Error('qord refuses sources: ' + bad.join(', '));
const seq = Number(values.seq);
const { relays, ...base } = DEFAULT_CONFIG;   // no relays: apps keep their release relay list
const feeBps = values['fee-bps'] === undefined ? base.feeBps : Number(values['fee-bps']);
const message = { ...base, feeBps, seq, collectionSources: sources, ts: Date.now() };
if (!validConfig(message)) throw new Error('qord refuses this config');
const size = Buffer.byteLength(JSON.stringify(message));
console.log(JSON.stringify({ seq, sources: sources.length, bytes: size, feeBps: message.feeBps, feeAddress: message.feeAddress, feeXpub: message.feeXpub }));
if (size > 60_000) throw new Error('config too large for the 64 KiB channel limit');
if (!values.send) process.exit(0);

const { readSeedFile, seedPublicKey } = await load(values.gator, 'packages/engine/src/patches/root.js');
const { keyFromSeed, SwarmTransport } = await load(values.qord, 'packages/net/src/index.js');
const { RELAYS } = await load(values.qord, 'packages/bundle/src/relays.js');
const seed = readSeedFile(resolve(values['seed-file']));
let wallet;
try {
  if (seedPublicKey(seed) !== ROOT_KEY) throw new Error('The seed file does not belong to the qord root key');
  wallet = keyFromSeed(seed.toString('hex'));
} finally { seed.fill(0); }
const temp = mkdtempSync(join(tmpdir(), 'qord-root-'));
let transport;
try {
  transport = new SwarmTransport({ dataDir: temp, wallet, blindRelay: { serve: false, relays: [], defaults: RELAYS } });
  if (transport.publicKey !== ROOT_KEY) throw new Error('transport identity is not the root key');
  if (!(await transport.join('qord/v1/ctl', { maxReceiveBytes: 65536 }))) throw new Error('Cannot join qord/v1/ctl');
  const deadline = Date.now() + Number(values.wait ?? 60) * 1000;
  while (!transport.peerCount()) {
    if (Date.now() >= deadline) throw new Error('No peer joined in time; nothing was sent');
    await delay(200);
  }
  await delay(5000);   // let the channel handshakes finish
  if (!transport.send('qord/v1/ctl', message)) throw new Error('The transport refused the config message');
  await delay(Number(values.linger ?? 20) * 1000);
  console.log(JSON.stringify({ sent: true, seq, peers: transport.peerCount() }));
} finally {
  try { await transport?.close(); } finally { rmSync(temp, { recursive: true, force: true }); }
}
