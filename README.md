# qord collections

Collection metadata that [Qord](https://github.com/Trac-Systems/intercom-qord) reads at runtime. Qord never ships
collection data: the owner-signed market config lists these files (`collectionSources`), and every app fetches,
caches and refreshes them, so adding or changing a collection needs no app release.

`collections/<slug>.json` uses the common ordinals format:

```json
[{"id": "<inscription id>", "meta": {"name": "NodeMonke #1", "attributes": [{"trait_type": "Body", "value": "Dark"}]}}]
```

`sources.json` is the `collectionSources` list for the signed config. Items render from the inscription itself;
DMT collections (`kind: "dmt"`) apply only to verified mints of their ticker.

## Where the data comes from

Items, names and traits come from Satflow's public collection data, the market where these collections trade.
`collections.json` lists the collections: the 20 most traded listed collections on Satflow by all-time volume, plus
every collection of Satflow's top-10 table (OnChainMonkey Genesis, The Wizards of Ord).

**Bitcoin Apes** come from the collection's own provenance (`bitcoinapes.com/data/provenance.json` and
`/data/traits.json`, used with their permission), converted by `scripts/bitcoin-apes.py`: one item per ape, its FIRST
byte-perfect inscription (the site counts an ape at its first match; later ones are reinscriptions and are left out),
named `Bitcoin Ape #<token id>`. The trait string is split by the BAYC category order (values contain spaces), and
every one of the 10,000 apes must split exactly one way. Icon: the site's mascot.

Collections defined by a rule need no file here and never could have one: **Bitmap** grows by one item per block and
counts only the first valid `<block>.bitmap` inscription of each block. Qord checks the format itself and asks the TAP
indexer's bitmap index (`/getBitmapByInscription/<id>` on the TAP reader, the index DMT builds on) whether this
inscription is that first one. **<10k / <100k** are inscription numbers 0–99,999 (not cursed ones).

Satflow shows no rarity rank for ordinals, only how many items have each trait value. Qord ranks items by
statistical rarity from exactly those counts: the sum of items / items with that value over an item's traits, rank 1
the rarest, equal scores sharing a rank. Collections whose items carry no traits on Satflow (Quantum Cats, Pizza
Ninjas, Runestone and others) are listed without traits and without a rank.

## Refresh

```sh
node scripts/satflow-crawl.mjs <rawDir> <satflow slug>...   # one request at a time, slow on purpose
node scripts/convert.mjs <rawDir>                           # writes collections/*.json and sources.json
node scripts/qord-ranks.mjs <qordDir> <ranksDir>            # what Qord shows for every item
python3 -I scripts/verify.py <rawDir> <ranksDir>            # item counts, every trait count and every rank checked
```

`verify.py` checks every collection against Satflow: same item count, the same count for every trait value, and
every rank Qord computes equal to an independent exact (fraction) computation.

Changing an existing file needs nothing else: apps refresh every 6 hours. A new collection needs a new signed config
(`scripts/publish-config.mjs`, root key holders only).
