"""Turn raw parsed items into the canonical field structure (pre-sanitization)."""
import re

LABEL_RENAMES = {
    "GM's Summary": "Summary", "GM Summary": "Summary", "GM's Notes": "Notes",
    "GM Notes": "Notes", "Story Hooks": "Narrative Hooks", "Adventure Hooks": "Narrative Hooks",
    "Hooks for Adventure & Intrigue": "Narrative Hooks", "Hooks for Adventure or Intrigue": "Narrative Hooks",
    "Kingdom": "Polity / Organization", "Kingdom Name": "Polity / Organization Name",
    "Character Name": "Name", "Character's Full Name": "Full Name",
}
NOT_LABELS = {"example", "examples", "note", "e.g", "eg", "i.e", "tip"}
NUMBER_LABELS = re.compile(r'^(age|height|weight|population( size)?|cost|price|level|diameter|mass|lifespan|year|cost \(gp\)|hp|hit points|armor class|number of .*)$', re.I)
LIST_HINT = re.compile(r'\b(list|bulleted|names? of the|key [a-z]+s\b)', re.I)

def snake(s, maxlen=40):
    s = re.sub(r"[’']", '', s.lower())
    s = re.sub(r'\(s\)', 's', s)
    s = re.sub(r'[^a-z0-9]+', '_', s).strip('_')
    if len(s) > maxlen:
        cut = s[:maxlen]
        s = cut[:cut.rfind('_')] if '_' in cut else cut
    return s.strip('_') or 'field'

def kebab(s):
    return snake(s).replace('_', '-')

def neutral_section_title(t):
    t = t.strip().rstrip(':').strip()
    paren = None
    m = re.match(r'^(.*?)\s*\(([^)]*)\)\s*$', t)
    if m and m.group(1):
        t, paren = m.group(1).strip(), m.group(2)
    if ':' in t:
        pre, post = [x.strip() for x in t.split(':', 1)]
        if re.match(r'^(Pass|Part|Step|Phase|Act|Stage)\s+\d', pre):
            t = f"{pre}: {post}"
        elif post:
            t = post
    return t, paren

def split_top(s, seps=',;'):
    out, depth, cur, q = [], 0, '', False
    for ch in s:
        if ch in '"“”': q = not q if ch == '"' else (ch == '“')
        if ch in '([': depth += 1
        if ch in ')]': depth = max(0, depth - 1)
        if ch in seps and depth == 0 and not q:
            out.append(cur); cur = ''
        else: cur += ch
    out.append(cur)
    return out

def clean_example(x):
    x = x.strip().strip('.').strip()
    x = re.sub(r'^(or|and|etc)\s+', '', x).strip()
    x = re.sub(r'\s+etc\.?$', '', x).strip()
    x = x.strip('"“” ').strip().rstrip(',').strip('"“” ')
    return x

def extract_examples(text):
    """Return (text_without_examples, examples[])."""
    exs = []
    def grab(seg):
        quoted = re.findall(r'[“"]([^”"]{1,200})[”"]', seg)
        if len(quoted) >= 1 and len(''.join(quoted)) > 0.5 * len(re.sub(r'\W', '', seg)):
            return [clean_example(q) for q in quoted if clean_example(q)]
        parts = [clean_example(p) for p in split_top(seg)]
        return [p for p in parts if p and p.lower() != 'etc']
    out = text
    # parenthesised e.g. blocks
    while True:
        m = re.search(r'[(\[]\s*e\.g\.?,?\s*', out)
        if not m: break
        start = m.start(); j = m.end(); depth = 1
        while j < len(out) and depth:
            if out[j] in '([': depth += 1
            elif out[j] in ')]': depth -= 1
            j += 1
        seg = out[m.end(): j - 1 if depth == 0 else j]
        exs += grab(seg)
        out = (out[:start] + out[j:]).strip()
    # inline e.g. (no parenthesis) -> rest of sentence/line
    m = re.search(r'\b(e\.g\.?|for example|such as)\s*,?\s*', out, re.I)
    if m and m.group(1).lower().startswith('e.g'):
        seg = out[m.end():]
        exs += grab(seg)
        out = out[:m.start()].rstrip(' ,;(')
    return out.strip(), exs

TITLES = {}
LINK_RE = re.compile(r'\[([^\]]{2,120})\]')

def extract_links(text, resolve):
    links, unresolved = [], []
    def rep(m):
        inner = m.group(1).strip()
        low = inner.lower()
        if low.startswith('placeholder') or low.startswith('place holder'):
            return m.group(0)
        tgt = None
        key = re.sub(r'^(see:\s*|link to (the |a |an |relevant |any )?|link to:\s*)', '', inner, flags=re.I)
        tgt = resolve(key)
        if tgt:
            links.append(tgt)
            rest = ''
            mr = re.search(r':\s*(enter .*)$', key, re.I)
            if mr: rest = ': ' + mr.group(1)
            if 'link' in low:
                return f"Link to the {TITLES.get(tgt, key)} template{rest}"
            return f"{TITLES.get(tgt, key)} template{rest}" if ('see' in low or 'template' in low or 'codex' in low) else key
        if 'link' in low or 'template' in low or 'codex' in low:
            unresolved.append(inner)
            return key
        return inner   # plain bracket placeholder like [Name of the region]
    out = LINK_RE.sub(rep, text)
    # bare references "Link to Faction Template"
    for mm in re.finditer(r'(?:link(?:ed)? to|see)\s+(?:the\s+|a\s+|an\s+|relevant\s+)?([A-Z][\w&/\'’ -]{2,60}?(?:Template|Codex|Profile|Dossier|Chronicle|Guide|Entry|Entries))', out):
        t = resolve(mm.group(1))
        if t: links.append(t)
    return out, links, unresolved

def parse_text(text, resolve):
    t = text.strip()
    t = re.sub(r'(^|(?<=[.;]\s))Examples?:\s*', 'e.g., ', t)
    t, links, unresolved = extract_links(t, resolve)
    if re.fullmatch(r'\((.*)\)\.?', t, re.S):
        inner = t.strip('.')[1:-1]
        if inner.count('(') == inner.count(')'): t = inner
    t, exs = extract_examples(t)
    t = re.sub(r'\(\s*\)', '', t).strip()
    sents = re.split(r'(?<=[.?!])\s+(?=[A-Z(\["“])', t)
    qs, desc = [], []
    for s in sents:
        s = s.strip()
        while s.startswith('(') and s.count('(') > s.count(')'): s = s[1:].strip()
        while s.endswith(')') and s.count(')') > s.count('('): s = s[:-1].strip()
        while s.endswith(').') and s.count(')') > s.count('('): s = s[:-2].strip() + '.'
        if not s or s in '.': continue
        if s.endswith('?'): qs.append(s)
        else: desc.append(s)
    d = ' '.join(desc).strip()
    if d and not re.search(r'[.!?]$', d): d += '.'
    if d == '.': d = ''
    return d, qs, exs, links, unresolved

def type_hint(label, desc, links):
    if NUMBER_LABELS.match(label.strip()): return 'number'
    if re.search(r'\blist\b', desc, re.I) or re.match(r'^(key|major|notable|primary) .*s$', label, re.I): return 'list'
    if links and len(desc) < 160 and re.search(r'parent|link|belongs|orbits|location|affiliat', desc + ' ' + label, re.I):
        return 'link'
    return 'text'

class Ctx:
    def __init__(self, resolve):
        self.resolve = resolve
        self.unresolved = []
        self.renames = []
        self.coverage = []   # (template, src_line, raw_label, field_id or reason)

def make_field(ctx, tid, label, texts, used, src):
    raw_label = label
    label = re.sub(r'\s+', ' ', label).strip().rstrip(':').strip()
    label = re.sub(r'^\[(.*)\]$', r'\1', label)
    label = re.sub(r'^[A-Z]\.\s+', '', label)
    if label in LABEL_RENAMES:
        ctx.renames.append((tid, label, LABEL_RENAMES[label])); label = LABEL_RENAMES[label]
    desc_all, qs, exs, links = [], [], [], []
    for t in texts:
        if not t: continue
        d, q, e, l, u = parse_text(t, ctx.resolve)
        if d: desc_all.append(d)
        qs += q; exs += e; links += l; ctx.unresolved += [(tid, x) for x in u]
    fid = snake(label); base = fid; k = 2
    while fid in used: fid = f"{base}_{k}"; k += 1
    used.add(fid)
    f = {"id": fid, "label": label, "description": ' '.join(desc_all)}
    if qs: f["questions"] = list(dict.fromkeys(qs))
    if exs: f["examples"] = list(dict.fromkeys(exs))
    if links: f["links_to"] = list(dict.fromkeys(links))
    f["type"] = type_hint(label, f["description"], links)
    f["_src"] = src
    ctx.coverage.append((tid, src, raw_label, fid))
    return f

def convert_items(ctx, tid, items, used, fallback_label):
    fields, subs = [], []
    for it in items:
        ch = it.get("children", [])
        lab = it.get("label")
        if lab is None:
            # question block / checklist
            texts = [c["text"] for c in ch]
            f = make_field(ctx, tid, fallback_label if it.get("kind") != "checklist" else fallback_label + " Checklist", [], used, it["src"])
            qs = []
            for c in ch:
                d, q, e, l, u = parse_text(c["text"], ctx.resolve)
                if c.get("check"):
                    qs.append(c["text"].strip())
                else:
                    qs += q or ([d] if d else [])
                    if e: f.setdefault("examples", []).extend(e)
                    if l: f.setdefault("links_to", []).extend(l)
            if qs: f["questions"] = qs
            if it.get("kind") == "checklist": f["type"] = "checklist"
            fields.append(f); continue
        labeled = [c for c in ch if c.get("label") and not c["label"].startswith('[') and c["label"].lower().strip('. ') not in NOT_LABELS and not c.get("plain")]
        if it.get("marker") and labeled:
            sub_used = used
            sub = {"id": snake(lab), "title": neutral_section_title(lab)[0], "description": "", "fields": [], "_src": it["src"]}
            if it.get("inline"):
                d, q, e, l, u = parse_text(it["inline"], ctx.resolve)
                sub["description"] = d
                if q: sub["questions"] = q
            ctx.coverage.append((tid, it["src"], lab, "subsection:" + sub["id"]))
            for c in ch:
                if c.get("label") and c in labeled:
                    sub["fields"].append(make_field(ctx, tid, c["label"], [c.get("rest", "")], sub_used, c["src"]))
                else:
                    if sub["fields"]:
                        f = sub["fields"][-1]
                        d, q, e, l, u = parse_text(c["text"], ctx.resolve)
                        if q: f.setdefault("questions", []).extend(q)
                        if e: f.setdefault("examples", []).extend(e)
                        if d: f["description"] = (f["description"] + ' ' + d).strip()
                    else:
                        d, q, e, l, u = parse_text(c["text"], ctx.resolve)
                        if q: sub.setdefault("questions", []).extend(q)
                        if d: sub["description"] = (sub["description"] + ' ' + d).strip()
            subs.append(sub); continue
        texts = [it.get("inline", "")] + [c["text"] for c in ch]
        fields.append(make_field(ctx, tid, lab, texts, used, it["src"]))
    return fields, subs

def transform(raw_tpl, ctx):
    tid = raw_tpl["id"]
    used = set()
    out_sections = []
    used_sec = set()
    for s in raw_tpl["sections"]:
        title, paren = neutral_section_title(s["title"])
        is_media = bool(re.search(r'visual aids?|illustrations?', title, re.I))
        sid = snake(title); k = 2; base = sid
        while sid in used_sec: sid = f"{base}_{k}"; k += 1
        used_sec.add(sid)
        if is_media:
            keep = [it for it in s["items"] if it.get("label") and not re.search(r'illustrat|sketch|image|map|art\b|diagram|visual|portrait|photo|reference|mood|concept|layout|schematic|blueprint|placeholder', (it.get("label") or '') + ' ' + (it.get("inline") or ''), re.I)]
            if keep:
                f2, s2 = convert_items(ctx, tid, keep, used, title)
                out_sections.append({"id": sid, "title": title, "fields": f2, **({"subsections": s2} if s2 else {}), "_src": s["src"]})
            for it in [x for x in s["items"] if x not in keep]:
                txt = (it.get("label") or '') + (': ' + it.get("inline") if it.get("inline") else '')
                for c in it.get("children", []): txt += ' ' + c["text"]
                if txt.strip(): raw_tpl["media"].append(txt.strip())
                ctx.coverage.append((tid, it["src"], it.get("label") or '(media)', "media"))
            for d in s["desc"]: raw_tpl["media"].append(d)
            continue
        sec = {"id": sid, "title": title}
        if paren: sec["display_name"] = s["title"].strip().rstrip(':')
        elif title != s["title"].strip().rstrip(':'): sec["display_name"] = s["title"].strip().rstrip(':')
        desc = ' '.join(s["desc"]).strip()
        if desc:
            d, q, e, l, u = parse_text(desc, ctx.resolve)
            sec["description"] = d
            if q: sec["questions"] = q
        fields, subs = convert_items(ctx, tid, s["items"], used, title)
        for u in s["subsections"]:
            uf, us = convert_items(ctx, tid, u["items"], used, neutral_section_title(u["title"])[0])
            sub = {"id": snake(u["title"]), "title": neutral_section_title(u["title"])[0], "description": ' '.join(u["desc"]), "fields": uf, "_src": u["src"]}
            ctx.coverage.append((tid, u["src"], u["title"], "subsection:" + sub["id"]))
            subs.append(sub); subs.extend(us)
        sec["fields"] = fields
        if subs: sec["subsections"] = subs
        sec["_src"] = s["src"]
        out_sections.append(sec)
    return out_sections
