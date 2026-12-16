"""Checks every docs/store/listing-*.md against Partner Center limits and house rules.
Usage: python docs/store/tools/validate.py   (exit code 1 on any problem)"""
import pathlib, re, sys

STORE = pathlib.Path(__file__).resolve().parent.parent
LIMITS = {'Short description': 1000, 'Description': 10000, "What's new in this version": 1500}
problems = []
heads = None
for f in sorted(STORE.glob('listing-*.md')):
    text = f.read_text(encoding='utf-8')
    secs = {}
    cur = None
    for line in text.split('\n'):
        if line.startswith('## '):
            cur = re.sub(r' \(.*', '', line[3:]).strip()
            secs[cur] = []
        elif cur:
            secs[cur].append(line)
    names = list(secs)
    if heads is None and f.name == 'listing-tr.md':
        heads = names
    if re.search('pomodoro', text.replace('"Pomodoro" is a registered trademark', ''), re.I):
        problems.append(f'{f.name}: uses "Pomodoro"')
    for name, limit in LIMITS.items():
        body = '\n'.join(secs.get(name, [])).strip()
        if not body:
            problems.append(f'{f.name}: {name} is empty')
        elif len(body) > limit:
            problems.append(f'{f.name}: {name} has {len(body)} chars (max {limit})')
    feats = [l for l in secs.get('Product features', []) if re.match(r'\d+\. ', l)]
    if not 1 <= len(feats) <= 20 or any(len(l.split('. ', 1)[1]) > 200 for l in feats):
        problems.append(f'{f.name}: product features count or length')
    terms = [l.split('. ', 1)[1].strip() for l in secs.get('Search terms', []) if re.match(r'\d+\. ', l)]
    if len(terms) > 7 or any(len(t) > 30 for t in terms):
        problems.append(f'{f.name}: search terms {[t for t in terms if len(t) > 30]} (max 7 x 30 chars)')
    if sum(len(t.split()) for t in terms) > 21:
        problems.append(f'{f.name}: search terms exceed 21 words')
    for must in ('Anvecon Focus', 'Ctrl+Alt+P'):
        if must not in text:
            problems.append(f'{f.name}: missing {must}')
    print(f'{f.name}: short {len(chr(10).join(secs.get("Short description", [])).strip())}, '
          f'description {len(chr(10).join(secs.get("Description", [])).strip())}, '
          f'{len(feats)} features, {len(terms)} terms')
for f in sorted(STORE.glob('listing-*.md')):
    if f.name not in ('listing-en.md', 'listing-tr.md'):
        text = f.read_text(encoding='utf-8')
        names = [re.sub(r' \(.*', '', l[3:]).strip() for l in text.split('\n') if l.startswith('## ')]
        if names != heads:
            problems.append(f'{f.name}: headings differ from listing-tr.md: {names}')
print('\n'.join(problems) or 'OK')
sys.exit(1 if problems else 0)
