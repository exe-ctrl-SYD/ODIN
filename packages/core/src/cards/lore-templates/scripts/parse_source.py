"""Parse the LoreEngine source markdown into a raw (unsanitized) template structure.
Usage: python3 parse_source.py SOURCE.md raw.json
"""
import re, json, sys
from outline import CATEGORIES, T, TABLES

DROP_LINES = set(range(677, 682)) | {4088}   # assistant chatter / image alt text between templates

ROMAN = re.compile(r'^(?P<n>[IVXL]+)\.\s+(?P<t>.+)$')
LETTER = re.compile(r'^(?P<n>[A-Z])\.\s+(?P<t>.+)$')
NUM = re.compile(r'^(?P<n>\d{1,2})\.\s+(?P<t>.+)$')
BULLET = re.compile(r'^[*•\-–]\s*(?P<t>.*)$')
CHECK = re.compile(r'^\[ ?\]\s*(?P<t>.+)$')
RULE = re.compile(r'^(_{3,}|-{3}.*-{3})$')

def clean(s):
    s = s.replace('\\', '')
    s = s.replace('**', '')
    s = re.sub(r'(?<!\w)\*(\S[^*]*?)\*(?!\w)', r'\1', s)  # *italic*
    s = re.sub(r'\[\d{1,4}\]', '', s)                       # numeric citation markers
    s = s.replace('\u00a0', ' ')
    s = re.sub(r'[ \t]+$', '', s)
    return s

def heading_like(t):
    return (len(t.split()) <= 8 and not re.search(r'[.?!:;,]$', t) and not t.startswith(('[', '('))
            and t[:1].isupper() or t.startswith('Area #'))

def split_label(t):
    """'Label: rest' -> (label, rest) when the prefix looks like a label."""
    m = re.match(r'^([^:?]{1,80}?):\s*(.*)$', t) or re.match(r'^([^:?]{1,80}\?):\s*(.*)$', t)
    if not m: return None, t
    lab = m.group(1).strip()
    if len(lab.split()) > 10 or '(' in lab and ')' not in lab: return None, t
    if re.match(r'^(e\.g|i\.e)', lab, re.I): return None, t
    if lab.endswith('?') and len(lab.split()) <= 9: return lab, m.group(2).strip()
    if re.match(r'^(What|How|Why|Who|When|Where|Is|Are|Does|Do|Can|Could|Should|Has|Have|Will|Would|Did|Was|Were)\b', lab) : return None, t
    return lab, m.group(2).strip()

def main(src, out):
    L = open(src, encoding='utf-8').read().split('\n')
    n = len(L)
    starts = sorted([(t[0], 'tpl', t) for t in T] + [(c[0], 'cat', c) for c in CATEGORIES])
    bounds = [s[0] for s in starts] + [n + 1]
    cat = None
    templates, dropped = [], []
    # front matter (1..first category) is intentionally removed
    dropped.append({"lines": [1, CATEGORIES[0][0] - 1], "reason": "instructional front matter (sections I-IX)"})
    for idx, (ln, kind, info) in enumerate(starts):
        if kind == 'cat':
            cat = info
            # lines between category start and first template are headings
            continue
        end = bounds[idx + 1] - 1
        # trim trailing heading/blank/rule lines that belong to the next block
        while end > ln:
            t = clean(L[end - 1]).strip()
            if t == '' or RULE.match(t) or t.startswith('#') or (heading_like(t) and not ROMAN.match(t) and not LETTER.match(t) and (end - 1) not in TABLES and not BULLET.match(t)):
                if t and not RULE.match(t): dropped.append({"lines": [end, end], "text": t, "reason": "category/sub-heading or duplicate title between templates"})
                end -= 1
            else:
                break
        tid, title, sig, version, extra = info[1], info[2], info[3], info[4], info[5]
        display = clean(L[ln - 1]).strip().lstrip('#').strip()
        tpl = parse_template(L, ln + 1, end, display, dropped)
        tpl.update({"id": tid, "title": title, "display_name": display, "category": cat[1],
                    "sig": sig, "version": version, "source_lines": [ln, end]})
        if extra: tpl.update(extra)
        templates.append(tpl)
    json.dump({"templates": templates, "dropped": dropped}, open(out, 'w'), indent=1, ensure_ascii=False)
    print(len(templates), 'templates parsed')

def parse_template(L, a, b, display, dropped):
    tpl = {"intro": [], "sections": [], "media": [], "tables": [], "example_entry": [], "unparsed": []}
    sec = None; sub = None; item = None
    mode = 'normal'; roman_seen = [False]
    i = a
    def new_section(title, ln):
        nonlocal sec, sub, item
        sec = {"title": title, "src": ln, "desc": [], "items": [], "subsections": []}
        tpl["sections"].append(sec); sub = None; item = None
    def container():
        return sub if sub is not None else sec
    while i <= b:
        raw = L[i - 1]
        if (i) in DROP_LINES: i += 1; continue
        # table blocks
        if i in TABLES:
            ncol = TABLES[i]
            cells = [clean(raw).strip()]
            j = i + 1
            while j <= b and (L[j-1].startswith('\t') or L[j-1].strip() == '') :
                c = clean(L[j-1])
                if c.strip() and ROMAN.match(c.strip()): break
                if L[j-1].startswith('\t'): cells.append(c.strip())
                j += 1
            while cells and cells[-1] == '' and len(cells) % ncol: cells.pop()
            rows = [cells[k:k+ncol] for k in range(0, len(cells), ncol)]
            tbl = {"columns": rows[0], "rows": [r for r in rows[1:] if any(x for x in r)], "src": i,
                   "section": sec["title"] if sec else None}
            tpl["tables"].append(tbl)
            i = j; continue
        t = clean(raw).strip()
        i += 1
        if not t or RULE.match(t) or t == display or re.fullmatch(r'\d{1,3}', t):
            if re.fullmatch(r'\d{1,3}', t or 'x'): dropped.append({"lines": [i-1, i-1], "text": t, "reason": "page-number artifact"})
            continue
        if t.startswith('---') and t.endswith('---'):
            continue
        if re.match(r'^Example Application:?$', t, re.I):
            mode = 'example'; continue
        if mode == 'example':
            tpl["example_entry"].append(re.sub(r'^[*•]\s*', '', t)); continue
        # placeholders -> media
        mph = re.match(r'^[*•]?\s*\[(place ?holder[^\]]*)\]\.?$', t, re.I)
        if mph:
            tpl["media"].append(mph.group(1)); continue
        m = ROMAN.match(t)
        if m and not (len(m.group('n')) == 1 and m.group('n') in 'IVXL' and LETTER.match(t) and sec and sec_is_letters(sec)):
            roman_seen[0] = True
            new_section(m.group('t').strip(), i - 1); continue
        if sec is None and re.match(r'^([A-Z][A-Za-z ]{1,25}):\s', t) and not re.match(r'^(Purpose|Instructions|Note|This)\b', t):
            new_section('Entry', i - 1)
            for part in re.split(r'(?<=\])\s+(?=[A-Z][a-z]+: \[)', t):
                lab, rest = split_label(part)
                item = {"label": lab, "inline": rest, "children": [], "src": i - 1}
                sec["items"].append(item)
            item = None
            continue
        if sec is None and not BULLET.match(t) and not LETTER.match(t) and not NUM.match(t):
            if heading_like(t) and i <= b and next_is_item(L, i, b):
                new_section(t, i - 1); continue
            tpl["intro"].append(t); continue
        if sec is None:
            new_section('General', i - 1)
        # checklist
        mb = BULLET.match(t)
        body = mb.group('t').strip() if mb else t
        mc = CHECK.match(body)
        if mc:
            target = item if item is not None else None
            if target is None:
                item = {"label": None, "inline": "", "children": [], "src": i - 1, "kind": "checklist"}
                container()["items"].append(item)
            item["children"].append({"text": mc.group('t').strip(), "src": i - 1, "check": True})
            continue
        ml = LETTER.match(body) or (NUM.match(body) if not mb else None)
        if ml and not ml.group('t').startswith('['):
            lab, rest = split_label(ml.group('t').strip())
            if lab is None:
                lab, rest = ml.group('t').strip().rstrip(':'), ''
                if rest == '' and ml.group('t').strip().endswith('?'):
                    pass
            item = {"label": lab, "inline": rest, "children": [], "src": i - 1, "marker": ml.group('n')}
            container()["items"].append(item)
            continue
        if mb or NUM.match(body):
            if NUM.match(body) and not mb: body = NUM.match(body).group('t')
            if body.startswith('[') and item is not None:
                item["children"].append({"text": body, "src": i - 1, "plain": True}); continue
            lab, rest = split_label(body)
            if item is not None and item.get("marker") and (lab is None or (item["inline"] == '' )):
                item["children"].append({"text": body, "label": lab, "rest": rest, "src": i - 1})
                continue
            if lab is None and item is not None and item.get("kind") == "questions":
                item["children"].append({"text": body, "src": i - 1}); continue
            if lab is None:
                if body.startswith('[') and item is not None:
                    item["children"].append({"text": body, "src": i - 1}); continue
                item = {"label": None, "inline": "", "children": [{"text": body, "src": i - 1}], "src": i - 1, "kind": "questions"}
                container()["items"].append(item); continue
            item = {"label": lab, "inline": rest, "children": [], "src": i - 1}
            container()["items"].append(item)
            continue
        # plain line
        if re.match(r'^[A-Z][^:?]{0,50}:$', t) and len(t.split()) <= 6 and next_is_item(L, i, b) and not t.startswith('Example'):
            t = t[:-1]
            if not roman_seen[0]:
                new_section(t, i - 1); continue
            sub = {"title": t, "src": i - 1, "desc": [], "items": []}
            sec["subsections"].append(sub); item = None; continue
        if heading_like(t) and next_is_item(L, i, b) and not roman_seen[0]:
            new_section(t, i - 1); continue
        if heading_like(t) and next_is_item(L, i, b):
            sub = {"title": t, "src": i - 1, "desc": [], "items": []}
            sec["subsections"].append(sub); item = None; continue
        ml2 = re.match(r'^([A-Z][A-Za-z ]{1,25}):\s+(.+)$', t)
        if item is None and ml2 and len(ml2.group(1).split()) <= 3 and ml2.group(1) not in ('Note', 'Example', 'Purpose', 'Instructions'):
            item = {"label": ml2.group(1), "inline": ml2.group(2), "children": [], "src": i - 1}
            container()["items"].append(item); continue
        if item is not None:
            item["children"].append({"text": t, "src": i - 1, "plain": True})
        else:
            container()["desc"].append(t)
    return tpl

def sec_is_letters(sec):
    return False

def next_is_item(L, i, b):
    j = i
    while j <= b and clean(L[j-1]).strip() == '': j += 1
    if j > b: return False
    t = clean(L[j-1]).strip()
    return bool(BULLET.match(t) or LETTER.match(t) or NUM.match(t) or CHECK.match(t)) or L[j-1].startswith('\t')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
