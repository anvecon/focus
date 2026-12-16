"""Fills a Partner Center listing export (Store listings > Export listings) from docs/store/listing-*.md,
ready for Store listings > Import listings (upload the .csv alone).

Usage: python docs/store/tools/build.py <exported listingData-....csv> [lang-column ...]
  With column names (e.g. de-de fr-fr) only those languages are written; the others keep the
  exported values. Output: docs/store/import/ (git-ignored)

Partner Center rules learned the hard way (see also Anvecon PDF):
- Line breaks inside cells must be CRLF, like the row ends; bare LF makes the whole file fail
  ("We couldn't process this .csv file").
- Screenshots: upload them once by hand in one language, export, and reuse that language's
  DesktopScreenshotN URLs for the others (the export's en-us URLs are copied by this script).
  Local file names only work for a folder upload, which the browser automation cannot do.
"""
import csv, io, os, re, shutil, sys

STORE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(STORE, 'import')
LANGS = {'en-us': 'en', 'tr-tr': 'tr', 'ru-ru': 'ru', 'uk-ua': 'uk', 'az-latn-az': 'az', 'kk-kz': 'kk', 'uz-latn-uz': 'uz',
         'de-de': 'de', 'fr-fr': 'fr', 'es-es': 'es', 'it-it': 'it', 'pt-br': 'pt-BR', 'zh-hans-cn': 'zh-CN', 'ja-jp': 'ja'}
SHOTS = ['1-timer', '2-break', '3-mini', '4-settings', '5-tray']
NAME = 'Anvecon Focus'
CJK = re.compile(r'[　-鿿＀-￯]')


def join(lines):
    out = ''
    for l in lines:
        l = l.strip()
        if not out:
            out = l
        elif CJK.search(out[-1:]) or CJK.search(l[:1]):
            out += l
        else:
            out += ' ' + l
    return out


def plain(s):
    return s.replace('**', '').replace('`', '')


def sections(path):
    secs = {}
    cur = None
    for line in open(path, encoding='utf-8').read().split('\n'):
        if line.startswith('## '):
            cur = re.sub(r' \(.*', '', line[3:]).strip()
            secs[cur] = []
        elif cur is not None:
            secs[cur].append(line.rstrip())
    return secs


def blocks(lines):
    bl, cur = [], []
    for l in lines:
        if l.strip():
            cur.append(l)
        elif cur:
            bl.append(cur)
            cur = []
    if cur:
        bl.append(cur)
    return bl


def paragraph(lines):
    """Bullets ("- ") each on their own line; other lines wrap into one."""
    items = []
    for l in lines:
        if l.startswith('- '):
            items.append(['• ', [l[2:]]])
        elif items and items[-1][0] and l.startswith('  '):
            items[-1][1].append(l)
        elif items and not items[-1][0]:
            items[-1][1].append(l)
        else:
            items.append(['', [l]])
    return '\n'.join(p + join(ls) for p, ls in items)


def is_heading(line):
    t = re.sub(r'[(（][^)）]*[)）]', '', line).strip()
    return len(t) < 60 and t == t.upper() and re.search(r'\w', t) and not t.startswith(('-', '>'))


def description(lines):
    paras = []
    for b in blocks(lines):
        if len(b) > 1 and is_heading(b[0]):
            paras.append(b[0].strip() + '\n' + paragraph(b[1:]))
        else:
            paras.append(paragraph(b))
    return plain('\n\n'.join(paras))


def numbered(lines):
    items = []
    for l in lines:
        m = re.match(r'^\s*(\d+)\.\s+(.*)$', l)
        if m:
            items.append([m.group(2)])
        elif items and l.startswith('   ') and l.strip():
            items[-1].append(l)
    return [plain(join(i)) for i in items]


def captions(lines):
    caps = {}
    for l in lines:
        m = re.match(r'^\|\s*`([^`]+)\.png`\s*\|\s*(.*?)\s*\|\s*$', l)
        if m:
            caps[m.group(1)] = plain(m.group(2))
    return [caps[s] for s in SHOTS]


def main(template, only=None):
    data = {}
    for col, code in LANGS.items():
        if only and col not in only:
            continue
        s = sections(os.path.join(STORE, f'listing-{code}.md'))
        name = join([l for l in s['Product name'] if l.strip()])
        assert name == NAME, (code, name)
        data[col] = dict(
            short=plain(join([l for l in s['Short description'] if l.strip()])),
            desc=description(s['Description']),
            news=plain(join([l for l in s["What's new in this version"] if l.strip()])),
            feats=numbered(s['Product features']),
            terms=numbered(s['Search terms']),
            caps=captions(s['Screenshots']),
        )

    raw = open(template, 'rb').read()
    assert raw.startswith(b'\xef\xbb\xbf'), 'expected the UTF-8 BOM of a Partner Center export'
    rows = list(csv.reader(io.StringIO(raw[3:].decode('utf-8'), newline='')))
    colidx = {c: i for i, c in enumerate(rows[0])}
    missing = [c for c in LANGS if c not in colidx]
    if missing:
        sys.exit(f'export has no column for {missing}: add those languages in Partner Center first')

    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    en_shots = {r[0]: r[colidx['en-us']] for r in rows[1:] if re.fullmatch(r'DesktopScreenshot\d+', r[0])}

    for r in rows[1:]:
        f = r[0]
        for col, d in data.items():
            i = colidx[col]
            v = None
            if f == 'Description':
                v = d['desc']
            elif f == 'ReleaseNotes':
                v = d['news']
            elif f in ('Title', 'ShortTitle'):
                v = NAME
            elif f == 'ShortDescription':
                v = d['short']
            elif f == 'DevStudio':
                v = 'Anvecon'
            elif f == 'CopyrightTrademarkInformation':
                v = 'Copyright © 2026 Anvecon'
            elif f == 'AdditionalLicenseTerms':
                v = 'Licensed under the Apache License 2.0: https://github.com/anvecon/focus/blob/main/LICENSE'
            elif (m := re.fullmatch(r'Feature(\d+)', f)):
                n = int(m.group(1))
                v = d['feats'][n - 1] if n <= len(d['feats']) else None
            elif (m := re.fullmatch(r'SearchTerm(\d+)', f)):
                n = int(m.group(1))
                v = d['terms'][n - 1] if n <= len(d['terms']) else None
            elif (m := re.fullmatch(r'DesktopScreenshot(\d+)', f)):
                n = int(m.group(1))
                if n <= len(SHOTS) and col != 'tr-tr':
                    v = en_shots[f] or None
            elif (m := re.fullmatch(r'DesktopScreenshotCaption(\d+)', f)):
                n = int(m.group(1))
                v = d['caps'][n - 1] if n <= len(SHOTS) else None
            if v is not None:
                r[i] = v.replace('\r\n', '\n').replace('\n', '\r\n')

    # Every line break inside a cell must be CRLF, also in cells kept from the export.
    rows = [[c.replace('\r\n', '\n').replace('\n', '\r\n') for c in r] for r in rows]
    buf = io.StringIO(newline='')
    csv.writer(buf, lineterminator='\r\n', quoting=csv.QUOTE_MINIMAL).writerows(rows)
    text = buf.getvalue()
    if not raw.endswith(b'\n'):
        text = text[:-2]
    out = os.path.join(OUT, os.path.basename(template))
    open(out, 'wb').write(b'\xef\xbb\xbf' + text.encode('utf-8'))
    print('written', out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:] or None)
