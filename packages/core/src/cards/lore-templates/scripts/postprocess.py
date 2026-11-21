import re, json, os
import sig_map as SM
HERE = os.path.dirname(os.path.abspath(__file__))
CORE = {"PER", "ORG", "PRJ", "REF", "CPT", "MOD", "RLT"}

def slug(s): return re.sub(r'_+', '_', re.sub(r'[^a-z0-9]+', '_', s.lower())).strip('_')

def regroup(t, notes):
    spec = SM.GROUPS.get(t["id"]);
    if not spec: return
    for s in t["sections"]:
        hs = spec.get(s["id"])
        if not hs: continue
        keep, subs, cur, need = [], [], None, []
        for f in s["fields"]:
            if f["label"] in hs and (cur is None or f["label"] not in need):
                cur = {"id": slug(f["label"]), "title": f["label"]}
                if f.get("description"): cur["description"] = f["description"]
                extra = {k: f[k] for k in ("questions", "examples", "links_to") if f.get(k)}
                cur["fields"] = []
                if extra:  # header carried its own prompts: keep them as an overview field
                    cur["fields"].append(dict({"id": "overview", "label": "Overview", "description": "", "type": f.get("type", "text")}, **extra))
                need = list(hs[f["label"]]); subs.append(cur); continue
            if cur is not None and f["label"] in need:
                need.remove(f["label"]); cur["fields"].append(f); continue
            cur, need = None, []; keep.append(f)
        for u in subs:
            if not u["fields"]: notes.append(f"{t['id']}.{s['id']}: header '{u['title']}' had no children")
            seen = {}
            for f in u["fields"]:  # unique ids inside subsection
                if f["label"] == s["title"] or f["label"] in ("Thematic Integration & Mature Themes", "Combat Encounter Design"):
                    f["label"] = "Guiding Questions"
                b = slug(f["label"]); n = seen.get(b, 0); seen[b] = n + 1
                f["id"] = b if n == 0 else f"{b}_{n+1}"
        s["fields"] = keep
        s["subsections"] = subs + s.get("subsections", [])
        notes.append(f"{t['id']}.{s['id']}: {len(subs)} subsections from header fields")

def mature(x): return bool(re.search(r'\bmature\b', x or '', re.I))

def flag(t):
    if t["id"] == "sexuality-profile": t["content_flag"] = "shadow"
    for s in t["sections"]:
        if mature(s.get("title")): s["content_flag"] = "shadow"
        for u in s.get("subsections", []):
            if mature(u.get("title")): u["content_flag"] = "shadow"
            for f in u.get("fields", []):
                if mature(f.get("label")): f["content_flag"] = "shadow"
        for f in s.get("fields", []):
            if mature(f.get("label")): f["content_flag"] = "shadow"

def paths(t):
    for s in t["sections"]:
        for f in s.get("fields", []): f["path"] = f"{t['id']}.{s['id']}.{f['id']}"
        for u in s.get("subsections", []):
            for f in u.get("fields", []): f["path"] = f"{t['id']}.{s['id']}.{u['id']}.{f['id']}"

def sigs(t):
    i = t["id"]
    if i in SM.COMPONENTS:
        t["kind"] = "component"; t["component_of"] = SM.COMPONENT_OF; t["sig"] = None; t["sig_status"] = "component"
    elif t.get("origin") == "new": t["sig_status"] = "proposed"; t["sig_note"] = "new general-purpose template"
    elif i in SM.CATALOG:
        t["sig"], t["sig_confidence"], t["sig_note"] = SM.CATALOG[i]; t["sig_status"] = "catalog"
    elif i in SM.PROPOSED:
        t["sig"], t["sig_note"] = SM.PROPOSED[i]; t["sig_status"] = "proposed"
    elif t.get("sig"): t["sig_status"] = "source"
    else: raise SystemExit(f"no SIG for {i}")

def catalog_codes():
    c = json.load(open(os.path.join(HERE, "toolkit-catalog.v1.json")))
    return {x["sig"]: x.get("label") for x in c["types"]}

def run(templates):
    notes = []
    for t in templates:
        regroup(t, notes); sigs(t); flag(t); paths(t)
    # collision check for proposed codes
    cat = catalog_codes()
    used = {}
    for t in templates:
        if t.get("sig"): used.setdefault(t["sig"], []).append(t["id"])
    for t in templates:
        if t.get("sig_status") == "proposed" and t["sig"] in cat and t.get("origin") != "new":
            raise SystemExit(f"proposed {t['sig']} collides with catalog")
    # character group: components follow character-profile
    order = ["character-profile", "physiological-profile", "psychological-profile", "sexuality-profile", "behavioral-profile"]
    grp = [next(t for t in templates if t["id"] == i) for i in order]
    rest = [t for t in templates if t["id"] not in order]
    k = next(n for n, t in enumerate(rest) if t["category"] == grp[0]["category"])
    templates = rest[:k] + grp + rest[k:]
    return templates, notes, cat, used
