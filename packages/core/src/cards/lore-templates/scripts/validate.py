"""Validate templates.json against templates.schema.json plus integrity checks.
Needs `jsonschema` (pip install jsonschema). Exit code 1 on any failure."""
import json, sys, os, re
OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def main():
    data = json.load(open(os.path.join(OUT, 'templates.json')))
    schema = json.load(open(os.path.join(OUT, 'templates.schema.json')))
    errors = []
    try:
        import jsonschema
        v = jsonschema.Draft202012Validator(schema)
        errors += [f"schema: {'/'.join(map(str, e.path))}: {e.message}" for e in v.iter_errors(data)]
    except ImportError:
        errors.append("jsonschema not installed")
    ids = [t["id"] for t in data]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup: errors.append(f"duplicate template ids: {dup}")
    idset = set(ids)
    paths = set()
    sigs = {}
    for t in data:
        if t.get("sig"):
            o = sigs.get(t["sig"])
            if o and t.get("supersedes") != o: print(f"WARN shared sig {t['sig']}: {o}, {t['id']} (both from source table)")
            sigs[t["sig"]] = t["id"]
        if t.get("component_of") and t["component_of"] not in idset: errors.append(f"{t['id']}: bad component_of")
        for s in t["sections"]:
            sub = [u["id"] for u in s.get("subsections", [])]
            if len(sub) != len(set(sub)): errors.append(f"{t['id']}.{s['id']}: duplicate subsection id")
            rows = [(f"{t['id']}.{s['id']}", f) for f in s["fields"]] + [(f"{t['id']}.{s['id']}.{u['id']}", f) for u in s.get("subsections", []) for f in u["fields"]]
            for pre, f in rows:
                if f["path"] != f"{pre}.{f['id']}": errors.append(f"bad path {f['path']} (expected {pre}.{f['id']})")
                if f["path"] in paths: errors.append(f"duplicate path {f['path']}")
                paths.add(f["path"])
                for l in f.get("links_to", []):
                    if l not in idset: errors.append(f"{t['id']}.{f['id']}: unknown link target {l}")
        if t.get("supersedes") and t["supersedes"] not in idset: errors.append(f"{t['id']}: bad supersedes")
    sec = [(t["id"], s["id"]) for t in data for s in t["sections"]]
    if len(sec) != len(set(sec)): errors.append("duplicate section ids within a template")
    jl = os.path.join(OUT, 'fields.jsonl')
    if os.path.exists(jl):
        rows = [json.loads(x) for x in open(jl)]
        if {r["path"] for r in rows} != paths or len(rows) != len(paths): errors.append("fields.jsonl does not match templates.json paths")
    print(f"unique field paths: {len(paths)}")
    for e in errors[:50]: print("ERROR", e)
    print(f"validated {len(data)} templates: {'OK' if not errors else str(len(errors)) + ' errors'}")
    return 1 if errors else 0
if __name__ == '__main__':
    sys.exit(main())
