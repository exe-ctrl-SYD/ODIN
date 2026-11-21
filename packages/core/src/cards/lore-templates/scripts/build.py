"""Rebuild everything: python3 build.py [SOURCE.md]
Outputs (in ..): templates.json, templates.schema.json (static), templates.md, reference.json, REPORT.md, coverage.json
"""
import json, re, sys, os, collections, copy
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import parse_source, transform as TR
from outline import CATEGORIES, DOMAINS
from resolver import make_resolver
from sanitize_map import NAMES, FLAVOR_TEMPLATE_NAMES, PHRASES
from purposes import P
from new_templates import NEW

SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/box/agent-data/agents/9848d908-a7fa-43dd-ba57-4906d02d6529/attachments/9cf5f0fd19dd7d599f3eb2d2d9cb8ca4dd4c7d18add8cd6eb2658a3cc9ebd2ee.md'

GENRE_LABEL_RULES = [  # (regex, replacement, applies_to_categories or None=all)
 (r"\s*\(GM's Summary\)", "", None), (r"^GM's (Executive |Tactical )?Summary$", r"\1Summary", None),
 (r"^GM's Choice", "Choice", None),
 (r"^Hooks for (Exploration, )?Adventure,? (or|&) (Intrigue|Revelation)( in a Narrative)?$", "Narrative Hooks", None),
 (r"^Hooks for Investigation, Adventure, or Revelation in a Narrative$", "Narrative Hooks", None),
 (r"^Opportunities for Adventure$", "Narrative Opportunities", None),
 (r"^Adventure & Story Potential$", "Story Potential", None),
 (r"\bMagical\b", "Supernatural", "nonmagic"), (r"\bMagic\b", "Supernatural", "nonmagic"),
 (r"^Kingdom$", "Polity / Organization", None),
]
MAGIC_CATS = {"Magic & Supernatural Systems", "Items & Objects", "Game Design (TTRPG)", "Faith & Belief"}

def load_raw():
    tmp = os.path.join(OUT, '.raw.json')
    parse_source.main(SRC, tmp)
    raw = json.load(open(tmp)); os.remove(tmp)
    return raw

def iter_fields(t):
    for s in t["sections"]:
        for f in s["fields"]: yield s, None, f
        for u in s.get("subsections", []):
            for f in u["fields"]: yield s, u, f

# ---------- sanitization ----------
class Sanitizer:
    def __init__(self, extra_titles):
        items = [(k, v, 'name') for k, v in NAMES.items()] + [(k, v, 'template-flavor-name') for k, v in FLAVOR_TEMPLATE_NAMES.items()]
        items.sort(key=lambda x: -len(x[0]))
        self.rules = [(re.compile('^' + re.escape(k[1:]) + '$') if k.startswith('=') else re.compile(r'(?<![\w])' + re.escape(k) + r'(?![\w])'), k.lstrip('='), v, kind) for k, v, kind in items]
        self.phrases = [(re.compile(p), p, r) for p, r in PHRASES]
        self.log = collections.defaultdict(lambda: {"count": 0, "templates": set(), "kind": ""})
    def __call__(self, s, tid):
        if not isinstance(s, str) or not s: return s
        orig = s
        for rx, k, v, kind in self.rules:
            if rx.search(s):
                n = len(rx.findall(s)); s = rx.sub(v, s)
                e = self.log[(k, v)]; e["count"] += n; e["templates"].add(tid); e["kind"] = kind
        for rx, p, r in self.phrases:
            if rx.search(s):
                n = len(rx.findall(s)); s = rx.sub(r, s)
                e = self.log[(p, r)]; e["count"] += n; e["templates"].add(tid); e["kind"] = "phrase-generalization"
        if s != orig and orig[:1].isupper() and s[:1].islower():
            s = s[0].upper() + s[1:]
        s = re.sub(r'\b([Aa]) (?!one|uni|use|usu|eu)([aeiou])', lambda m: m.group(1) + 'n ' + m.group(2), s) if s != orig else s
        s = re.sub(r'\b(the|a|an) (the|a|an) ', r'\2 ', s, flags=re.I) if s != orig else s
        return s

def sanitize_obj(o, fn, tid, skip=("id", "links_to", "type", "sig", "version", "supersedes", "category", "origin", "kind", "domains", "source_lines", "display_name")):
    if isinstance(o, dict):
        return {k: (v if k in skip else sanitize_obj(v, fn, tid, skip)) for k, v in o.items()}
    if isinstance(o, list): return [sanitize_obj(x, fn, tid, skip) for x in o]
    if isinstance(o, str): return fn(o, tid)
    return o

def strip_private(o):
    if isinstance(o, dict): return {k: strip_private(v) for k, v in o.items() if not k.startswith('_')}
    if isinstance(o, list): return [strip_private(x) for x in o]
    return o

def tidy_field(f):
    d = re.sub(r'\s+', ' ', f.get("description", "")).strip()
    d = re.sub(r'\s+([.,;])', r'\1', d); d = re.sub(r'([?!])\.', r'\1', d); d = re.sub(r'\.\.+', '.', d)
    d = re.sub(r'\b(the|a|an) the\b', 'the', d); d = re.sub(r'[,;:]\.$', '.', d)
    f["description"] = d
    for k in ("questions", "examples"):
        if k in f:
            vals = [re.sub(r'\s+', ' ', x).strip() for x in f[k]]
            vals = [re.sub(r'([?!])\s*\.$', r'\1', re.sub(r'\s+([.,;])', r'\1', v)) for v in vals]
            vals = [v[0].upper() + v[1:] if v and k == "examples" and v[0].islower() and not v.startswith(('e.g', 'i.e')) else v for v in vals]
            vals = [v for v in dict.fromkeys(vals) if v and v not in ('.', 'etc')]
            if vals: f[k] = vals
            else: del f[k]
    if f["label"].endswith('?') and not f.get("questions"):
        f["questions"] = [f["label"]]
    order = ["id", "label", "description", "questions", "examples", "links_to", "type", "_src"]
    return {k: f[k] for k in order if k in f}

def main():
    raw = load_raw()
    TR.TITLES.update({t["id"]: t["title"] for t in raw["templates"]})
    TR.TITLES.update({t["id"]: t["title"] for t in NEW})
    res = make_resolver(raw["templates"] + [{"id": t["id"], "title": t["title"], "display_name": t["title"]} for t in NEW])
    ctx = TR.Ctx(res)
    cat_domains = {c[1]: c[2] for c in CATEGORIES}
    templates, label_renames = [], []
    for rt in raw["templates"]:
        secs = TR.transform(rt, ctx)
        t = {"id": rt["id"], "title": rt["title"], "display_name": rt["display_name"], "category": rt["category"],
             "sig": rt["sig"], "version": rt["version"], "origin": "source",
             "domains": DOMAINS.get(rt["id"], cat_domains[rt["category"]]),
             "purpose": P[rt["id"]], "sections": secs}
        if rt.get("kind"): t["kind"] = rt["kind"]
        if rt["media"]: t["media"] = [re.sub(r'^(place ?holder( for)?:?\s*)', '', m, flags=re.I).strip(' .').rstrip(']') for m in rt["media"]]
        if rt["tables"]: t["tables"] = [{"columns": x["columns"], "rows": x["rows"], **({"section": TR.neutral_section_title(x["section"])[0]} if x["section"] else {})} for x in rt["tables"]]
        if rt["example_entry"]: t["example_entry"] = rt["example_entry"]
        t["source_lines"] = rt["source_lines"]
        for s in t["sections"]:   # bracket-placeholder section titles
            if s["title"].startswith('['):
                s.setdefault("display_name", s["title"]); s["title"] = "Connection" if t["id"] == "connection-dossier" else s["title"].strip('[]')
        # genre-specific label renames
        for s, u, f in iter_fields(t):
            new = f["label"]
            for rx, rep, scope in GENRE_LABEL_RULES:
                if scope == "nonmagic" and t["category"] in MAGIC_CATS: continue
                new = re.sub(rx, rep, new)
            new = new.strip()
            if new != f["label"]:
                label_renames.append((t["id"], f["label"], new)); f["label"] = new
        templates.append(t)
    label_renames = [(a, b, c) for a, b, c in ctx.renames] + label_renames
    # versions / supersedes
    for t in templates:
        if t["id"].endswith("-v2-1"):
            t["supersedes"] = t["id"][:-5]
    # field tidy + coverage of labels (before sanitization)
    for t in templates:
        for s in t["sections"]:
            s["fields"] = [tidy_field(f) for f in s["fields"]]
            for u in s.get("subsections", []): u["fields"] = [tidy_field(f) for f in u["fields"]]
    coverage = label_coverage(raw, templates)
    # sanitize
    san = Sanitizer(None)
    templates = [sanitize_obj(t, san, t["id"]) for t in templates]
    names_only = Sanitizer(None); names_only.rules = [r for r in names_only.rules if r[3] == 'name']; names_only.phrases = []
    for t in templates:
        t["display_name"] = names_only(t["display_name"], t["id"])
        for s in t["sections"]:
            if s.get("display_name"): s["display_name"] = names_only(s["display_name"], t["id"])
    for k, e in names_only.log.items():
        m = san.log[k]; m["count"] += e["count"]; m["templates"] |= e["templates"]; m["kind"] = e["kind"]
    # new templates
    for nt in NEW:
        t = {"id": nt["id"], "title": nt["title"], "display_name": nt["title"], "category": nt["category"], "sig": nt["sig"],
             "version": "1.0", "origin": "new", "domains": nt["domains"], "purpose": nt["purpose"], "sections": copy.deepcopy(nt["sections"])}
        templates.append(t)
    # final key order + strip private
    order = ["id", "title", "display_name", "category", "sig", "version", "supersedes", "origin", "kind", "domains", "purpose", "sections", "media", "tables", "example_entry", "source_lines"]
    templates = [{k: t[k] for k in order if k in t} for t in templates]
    clean = strip_private(templates)
    def punct(o):
        if isinstance(o, dict): return {k: (v if k in ("id", "links_to") else punct(v)) for k, v in o.items()}
        if isinstance(o, list): return [punct(x) for x in o]
        if isinstance(o, str): return re.sub(r'\s*:\.$', '', re.sub(r'([?!])\s*\.$', r'\1', re.sub(r'\s+([.,;])(?=\s|$)', r'\1', o)))
        return o
    clean = punct(clean)
    import postprocess; clean, pp_notes, catalog, used = postprocess.run(clean)
    order = ["id", "title", "display_name", "category", "kind", "component_of", "sig", "sig_status", "sig_confidence", "sig_note", "content_flag", "version", "supersedes", "origin", "domains", "purpose", "sections", "media", "tables", "example_entry", "source_lines"]
    clean = [{k: t[k] for k in order if k in t} for t in clean]
    with open(os.path.join(OUT, 'fields.jsonl'), 'w') as fh:
        for t in clean:
            for sct in t["sections"]:
                rows = [(None, f) for f in sct.get("fields", [])] + [(u, f) for u in sct.get("subsections", []) for f in u.get("fields", [])]
                for u, f in rows:
                    fh.write(json.dumps({"path": f["path"], "template": t["id"], "template_title": t["title"], "sig": t.get("sig"),
                        "section": sct["title"], "subsection": u["title"] if u else None, "label": f["label"],
                        "description": f.get("description", ""), "questions": f.get("questions", []), "examples": f.get("examples", []),
                        "links_to": f.get("links_to", []), **({"content_flag": "shadow"} if "shadow" in (t.get("content_flag"), sct.get("content_flag"), (u or {}).get("content_flag"), f.get("content_flag")) else {})}, ensure_ascii=False) + "\n")
    json.dump(clean, open(os.path.join(OUT, 'templates.json'), 'w'), indent=2, ensure_ascii=False)
    ref = build_reference(clean, catalog)
    json.dump(ref, open(os.path.join(OUT, 'reference.json'), 'w'), indent=2, ensure_ascii=False)
    import render_md; render_md.render(clean, os.path.join(OUT, 'templates.md'))
    import report; report.write(OUT, clean, raw, ctx, san, label_renames, coverage, ref, pp_notes)
    print('templates:', len(clean))

def norm_label(l):
    l = re.sub(r'^[A-Z]\.\s+', '', l.strip().rstrip(':')).lower()
    return re.sub(r'[^a-z0-9]+', ' ', l).strip()

def label_coverage(raw, templates):
    """Every labeled item in the source (field-like lines) must map to a field, subsection, or media entry."""
    out = {"checked": 0, "mapped": 0, "media": 0, "missing": []}
    renames = dict((k.lower(), v.lower()) for k, v in TR.LABEL_RENAMES.items())
    for rt, t in zip(raw["templates"], templates):
        have = {}
        for s in t["sections"]:
            for f in s["fields"]: have[f.get("_src")] = f["id"]
            for u in s.get("subsections", []):
                have[u.get("_src")] = "subsection:" + u["id"]
                for f in u["fields"]: have[f.get("_src")] = f["id"]
        media_secs = 0
        def items(container):
            for it in container["items"]:
                yield it
        for s in rt["sections"]:
            is_media = bool(re.search(r'visual aids?|illustrations?', s["title"], re.I))
            conts = [s] + s["subsections"]
            for c in conts:
                for it in c["items"]:
                    if it.get("label") is None and not it.get("children"): continue
                    out["checked"] += 1
                    if it["src"] in have: out["mapped"] += 1
                    elif is_media: out["media"] += 1
                    else: out["missing"].append({"template": rt["id"], "line": it["src"], "label": it.get("label")})
                    for ch in it.get("children", []):
                        if ch.get("label") and not ch["label"].startswith('[') and ch["label"].lower().strip('. ') not in TR.NOT_LABELS and not ch.get("plain") and it.get("marker"):
                            out["checked"] += 1
                            if ch["src"] in have: out["mapped"] += 1
                            elif is_media: out["media"] += 1
                            else: out["missing"].append({"template": rt["id"], "line": ch["src"], "label": ch["label"]})
    return out

def build_reference(clean, catalog):
    L = open(SRC, encoding='utf-8').read().split('\n')
    # SIG table: lines 34-184 (section III), tab-indented cells
    cells = [parse_source.clean(x).strip() for x in L[36:183]]
    cells = [c for c in cells if c]
    cats = {"Cosmic Bodies", "Locations", "Species/Ecosystems", "Lore & History", "Society/Civilization", "Magic & Items", "Characters", "TTRPG Homebrew", "Narrative"}
    sigs, cat, pending = [], None, None
    for c in cells:
        if c in cats: cat = c; continue
        if re.fullmatch(r'[A-Z]{3}', c) and pending:
            sigs.append({"category": cat, "template": pending, "sig": c}); pending = None
        else:
            pending = c
    marks = []
    for x in L[196:204]:
        m = re.match(r'^\s*(\d+)\\?\.\s+([A-Z]{2})\s+\((\w+)\)', x)
        if m: marks.append({"order": int(m.group(1)), "code": m.group(2), "name": m.group(3)})
    merged = [{"sig": t["sig"], "template_id": t["id"], "template": t["title"], "category": t["category"], "status": t["sig_status"],
               **({"confidence": t["sig_confidence"]} if t.get("sig_confidence") else {}), **({"note": t["sig_note"]} if t.get("sig_note") else {})}
              for t in clean if t.get("sig")]
    assigned = {m["sig"] for m in merged}
    unassigned = [{"sig": k, "catalog_label": v, "note": "character add-on component; components carry no SIG" if k in ("PHY","PSY","SEX","BEH") else "in catalog, no matching template in this document"} for k, v in catalog.items() if k not in assigned]
    components = [{"template_id": t["id"], "component_of": t["component_of"]} for t in clean if t.get("kind") == "component"]
    return {
      "uid_format": {"pattern": "WORLD-SIG-NAME-MARK-CREATOR",
                     "parts": {"WORLD": "3-4 letter code for the setting or collection", "SIG": "3-letter template code (see sig_table)",
                               "NAME": "4-6 letters derived from the entry name", "MARK": "disambiguator for entries with the same NAME (see marks)",
                               "CREATOR": "3-4 letter author code"}},
      "sig_table": merged,
      "sig_table_note": "One SIG per template. status: source = from the document's SIG table; catalog = matched from toolkit-catalog.v1.json (LoreEngine repo); proposed = new code, not in the catalog. Components carry no SIG.",
      "source_sig_table": sigs,
      "catalog_codes_unassigned": unassigned,
      "components": components,
      "marks": {"description": "Assigned sequentially to entries that share a WORLD-SIG-NAME. A collection may define its own sequence.", "standard": marks},
      "entry_flags": ["CONTINUITY CHECK", "LORE EXTRAPOLATION", "LORE GAP", "TO BE DETERMINED"],
    }

if __name__ == '__main__':
    main()
