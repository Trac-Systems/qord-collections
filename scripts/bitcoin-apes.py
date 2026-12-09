# Converts Bitcoin Apes' own provenance (https://bitcoinapes.com/data/provenance.json + /data/traits.json) into
# collections/bitcoin-apes.json. Run with: python3 -I scripts/bitcoin-apes.py <dir with provenance.json and traits.json>
#
# What the data is (checked on all 10,000 entries, not assumed):
# - One entry per ape: token_id 0-9999 is the Bored Ape number; the site names it "Ape #<token_id>".
# - `inscriptions` lists every byte-perfect inscription of that ape, earliest first. The site counts an ape as
#   inscribed at its FIRST match and labels the others "Reinscription", so only inscriptions[0] is the collection item.
# - `traits` is "<trait count> <values...>" separated by single spaces, but values contain spaces themselves
#   ("Sea Captain's Hat"), so it cannot be split on whitespace. Values come in fixed category order
#   Background, Clothes, Earring, Eyes, Fur, Hat, Mouth; Background, Eyes, Fur and Mouth are always present.
# - traits.json is the value vocabulary without categories. In the strings, the "Bayc " prefix is dropped
#   ("T Red" = "Bayc T Red") and "Phoneme  ooo" has one space instead of two.
# Every ape must split into exactly one (values, categories) reading; the script stops otherwise.
import json, sys, collections

src = sys.argv[1]
vocab = json.load(open(src + '/traits.json'))['traits']
prov = json.load(open(src + '/provenance.json'))['provenance']
CATS = ['Background', 'Clothes', 'Earring', 'Eyes', 'Fur', 'Hat', 'Mouth']
REQUIRED = {'Background', 'Eyes', 'Fur', 'Mouth'}

canon = {}
for v in vocab:
    norm = ' '.join(v.split())
    canon[norm] = norm
    if norm.startswith('Bayc '): canon[norm[5:]] = norm
words_of = {alias: alias.split(' ') for alias in canon}

def splits(words, n):
    out = set()
    def go(i, acc):
        if len(acc) > n: return
        if i == len(words):
            if len(acc) == n: out.add(tuple(acc))
            return
        for alias, w in words_of.items():
            if words[i:i + len(w)] == w: go(i + len(w), acc + [canon[alias]])
    go(0, [])
    return [list(x) for x in out]

def placements(values, known):
    out = []
    def go(i, start, acc):
        if i == len(values):
            if REQUIRED <= set(acc): out.append(acc)
            return
        for c in range(start, len(CATS)):
            if known is None or values[i] in known[CATS[c]]: go(i + 1, c + 1, acc + [CATS[c]])
    go(0, 0, [])
    return out

parsed = {}
for e in prov:
    head, _, rest = e['traits'].partition(' ')
    s = splits(rest.split(), int(head))
    if len(s) != 1: sys.exit(f'ape {e["token_id"]}: {len(s)} ways to split {e["traits"]!r}')
    parsed[e['token_id']] = (int(head), s[0])

# Category vocabulary: apes with all 7 traits fix it; then apes whose placement is the only one possible.
known = {c: set() for c in CATS}
for n, vals in parsed.values():
    if n == 7:
        for c, v in zip(CATS, vals): known[c].add(v)
while True:
    added = 0
    every = {v for c in CATS for v in known[c]}
    for n, vals in parsed.values():
        opts = [p for p in placements(vals, None) if all(v in known[c] or v not in every for v, c in zip(vals, p))]
        if len(opts) == 1:
            for v, c in zip(vals, opts[0]):
                if v not in known[c]: known[c].add(v); added += 1
    if not added: break

items, seen = [], set()
for e in prov:
    n, vals = parsed[e['token_id']]
    opts = placements(vals, known)
    if len(opts) != 1: sys.exit(f'ape {e["token_id"]}: {len(opts)} category readings of {vals}')
    first = e['inscriptions'][0]['inscription']['id']
    if first in seen: sys.exit(f'inscription {first} used twice')
    seen.add(first)
    attrs = [{'trait_type': c, 'value': v} for v, c in zip(vals, opts[0])]
    attrs.append({'trait_type': 'Trait Count', 'value': str(n)})
    items.append({'id': first, 'meta': {'name': f'Bitcoin Ape #{e["token_id"]}', 'attributes': attrs}})

if len(items) != 10000: sys.exit(f'{len(items)} apes, expected 10,000')
items.sort(key=lambda x: x['id'])
json.dump(items, open('collections/bitcoin-apes.json', 'w'), separators=(',', ':'))
counts = {c: len(known[c]) for c in CATS}
reins = sum(len(e['inscriptions']) - 1 for e in prov)
print(json.dumps({'items': len(items), 'categories': counts, 'reinscriptions_left_out': reins}))
