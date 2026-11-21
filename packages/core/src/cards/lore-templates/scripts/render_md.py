"""Render templates.json -> templates.md (generated; do not edit by hand).

Heading ladder (strict):
  #    template          (one per template; category is metadata, not a heading)
  ##   section
  ###  subsection        (only when the section has subsections)
  #### field             (ALWAYS H4, whether under a subsection or directly under a section)
Under each field heading: description paragraph, then "Questions:" list, then "Examples:" list, then "Links to:".
Machine metadata sits in an HTML comment right under each heading: <!-- key: value | ... -->.
Fields directly under a section are listed before that section's subsections.
Non-field blocks (tables, example entry, media) are H2 headings tagged <!-- block: ... -->."""
import json, sys

HEADER = """<!-- Generated from templates.json by scripts/render_md.py. Edit the JSON, not this file.
Heading ladder: # template | ## section | ### subsection | #### field (fields are always H4).
Under a field: description, then "Questions:" and "Examples:" lists. Metadata is in HTML comments (path = template.section[.subsection].field).
Category, sig, domains and flags are metadata on the template comment, not headings. -->"""

def esc(s): return s.replace('\n', ' ').strip()
def meta(**kw): return "<!-- " + " | ".join(f"{k}: {v}" for k, v in kw.items() if v not in (None, "", [])) + " -->"

def field_block(f, out):
    out += [f"#### {esc(f['label'])}", meta(path=f["path"], type=f.get("type", "text"), flag=f.get("content_flag")), ""]
    if f.get("description"): out += [esc(f["description"]), ""]
    if f.get("questions"): out += ["Questions:", ""] + [f"- {esc(q)}" for q in f["questions"]] + [""]
    if f.get("examples"): out += ["Examples:", ""] + [f"- {esc(e)}" for e in f["examples"]] + [""]
    if f.get("links_to"): out += ["Links to: " + ", ".join(f"`{x}`" for x in f["links_to"]), ""]

def render(templates, path):
    out = [HEADER, ""]
    for t in templates:
        out += [f"# {t['title']}", meta(id=t["id"], category=t["category"], kind=t.get("kind", "template"), component_of=t.get("component_of"),
                 sig=t.get("sig"), sig_status=t.get("sig_status"), version=t.get("version"), supersedes=t.get("supersedes"),
                 origin=t["origin"], domains=", ".join(t["domains"]), flag=t.get("content_flag")), ""]
        if t.get("display_name") and t["display_name"] != t["title"]: out += [f"*Display name: {esc(t['display_name'])}*", ""]
        out += [esc(t["purpose"]), ""]
        for s in t["sections"]:
            out += [f"## {s['title']}", meta(section=f"{t['id']}.{s['id']}", flag=s.get("content_flag")), ""]
            if s.get("description"): out += [esc(s["description"]), ""]
            if s.get("questions"): out += ["Questions:", ""] + [f"- {esc(q)}" for q in s["questions"]] + [""]
            for f in s["fields"]: field_block(f, out)
            for u in s.get("subsections", []):
                out += [f"### {u['title']}", meta(subsection=f"{t['id']}.{s['id']}.{u['id']}", flag=u.get("content_flag")), ""]
                if u.get("description"): out += [esc(u["description"]), ""]
                if u.get("questions"): out += ["Questions:", ""] + [f"- {esc(q)}" for q in u["questions"]] + [""]
                for f in u["fields"]: field_block(f, out)
        for tb in t.get("tables", []):
            out += [f"## Table: {', '.join(tb['columns'])}" + (f" ({tb['section']})" if tb.get('section') else ''), meta(block="table"), ""]
            out.append("| " + " | ".join(tb["columns"]) + " |")
            out.append("|" + "---|" * len(tb["columns"]))
            for r in tb["rows"]:
                r = list(r) + [''] * (len(tb["columns"]) - len(r))
                out.append("| " + " | ".join(c.replace('|', '/') for c in r) + " |")
            out.append("")
        if t.get("example_entry"): out += ["## Example Entry", meta(block="example_entry"), ""] + [f"- {esc(x)}" for x in t["example_entry"]] + [""]
        if t.get("media"): out += ["## Media", meta(block="media"), ""] + [f"- {esc(m)}" for m in t["media"]] + [""]
    open(path, 'w', encoding='utf-8').write('\n'.join(out).rstrip() + '\n')

if __name__ == '__main__':
    render(json.load(open(sys.argv[1])), sys.argv[2])
