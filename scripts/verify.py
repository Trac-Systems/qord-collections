"""Independent check of what qord shows for each collection.

For every collection: qord's item count equals Satflow's total; every trait value's count from qord's parsed traits
equals Satflow's published count (category_attributes); qord's rank of every item equals statistical rarity computed
here with exact fractions (score = sum of items / count over the item's traits, equal scores share a rank, no rank
without traits). Usage: python3 -I scripts/verify.py <rawDir> <qordRanksDir>
"""
import json, re, sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

root = Path(__file__).resolve().parent.parent
raw, ranks = Path(sys.argv[1]), Path(sys.argv[2])
derived = re.compile(r'(^|\s)rarity(\s|$)|trait count', re.I)
failed = False
import os
only = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None
for c in [c for c in json.loads((root / 'collections.json').read_text()) if not only or c['slug'] in only]:
    crawl = json.loads((raw / (c['satflow'] + '.json')).read_text())
    q = json.loads((ranks / (c['slug'] + '.json')).read_text())
    rows = q['rows']
    problems = []
    total = crawl['collection']['total_items']
    if q['count'] != total:
        problems.append(f"items {q['count']} vs Satflow {total}")
    ours = Counter((a['name'], a['value']) for r in rows.values() for a in r['attrs'])
    theirs = Counter()
    for cat in crawl['collection'].get('category_attributes') or []:
        if cat['key'] == 'rare sat types':  # Satflow's sat-rarity filter, not a trait of the collection
            continue
        for v in cat['values']:
            theirs[(str(cat['key'])[:60], str(v['key'])[:200])] += v['count']
    diff = [(k, ours.get(k, 0), theirs.get(k, 0)) for k in set(ours) | set(theirs) if ours.get(k, 0) != theirs.get(k, 0)]
    note = ''
    if diff and not ours and not any(t.get('attributes') for t in crawl['tokens']):
        note = f' | NOTE Satflow lists {len(theirs)} trait values but no item carries traits there; published without traits'
        diff = []
    if diff:
        problems.append(f"{len(diff)} trait counts differ, e.g. {sorted(diff, key=str)[:3]}")
    # Exact statistical rarity.
    n = len(rows)
    counted = Counter((a['name'], a['value']) for r in rows.values() for a in r['attrs'] if not derived.search(a['name']))
    if counted:
        score = {i: sum((Fraction(n, counted[(a['name'], a['value'])]) for a in r['attrs'] if not derived.search(a['name'])), Fraction(0)) for i, r in rows.items()}
        ordered = sorted(score.values(), reverse=True)
        first = {}
        for pos, s in enumerate(ordered, 1):
            first.setdefault(s, pos)
        expect = {i: first[s] for i, s in score.items()}
    else:
        expect = {i: None for i in rows}
    wrong = [i for i in rows if rows[i]['rank'] != expect[i]]
    if wrong:
        problems.append(f"{len(wrong)} ranks differ, e.g. {[(i, rows[i]['rank'], expect[i]) for i in wrong[:3]]}")
    distinct = len(set(expect.values()))
    print(f"{'OK  ' if not problems else 'FAIL'} {c['slug']:<18} items {q['count']:>6}/{total:<6} trait values {len(ours):>5} ranks {distinct:>5} distinct" + note + ('' if not problems else ' | ' + '; '.join(problems)))
    failed = failed or bool(problems)
sys.exit(1 if failed else 0)
