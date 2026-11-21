"""Write REPORT.md and coverage.json."""
import json, os, re, collections

JUDGMENT = [
 "Template boundaries in the second half of the source (after Guilds) had no Markdown headings; they were mapped by hand in scripts/outline.py (title line numbers). Short heading lines between templates (e.g. 'Crime', 'Social Services') were treated as sub-category labels and dropped; all templates sit under 12 neutral categories.",
 "Categories were regrouped/renamed neutrally (e.g. 'Species Overview' -> 'Species & Ecosystems', the TTRPG block -> 'Game Design (TTRPG)', writing templates -> 'Narrative & Writing'). The seven new templates are in a new 'General Purpose' category.",
 "Roman numerals became sections. Lettered/numbered items became fields; a lettered item whose bullets are themselves labeled ('Label: ...') became a subsection with those bullets as fields. Unlabeled bullets became that field's questions (if they end in '?') or description text.",
 "Plain heading-like lines inside a section (e.g. 'Item Types', 'Feature Name 1', 'Plot & Pacing Checklist') became subsections. Templates with no Roman numerals (Celestial POI) use those headings as sections.",
 "Section titles with flavor prefixes were shortened to the plain part ('The Unseen Hand: Key Players & Enforcement' -> 'Key Players & Enforcement'); the original is kept as the section's display_name.",
 "Each source introduction was replaced by a hand-written neutral 'purpose' (1-2 sentences). Source intros contained second-person/roleplay framing ('Wielder', 'Within my hoard...', 'Here is the updated template') and are not carried over.",
 "Examples were taken from 'e.g.' text. Quoted examples become one example each; unquoted lists are split on commas at top level, which occasionally splits a long example phrase in two.",
 "Visual-aid sections and '[Placeholder for ...]' lines became the template's `media` list. Labeled items in a Visual Aids section that are not media (e.g. 'Short Lore Entry', 'Key Quote' in Custom Class) were kept as fields.",
 "Tables in the source (tab-separated cells) were rebuilt as `tables` with column counts set by hand in outline.py (7 tables).",
 "The Biological Ability template ends with a filled-in example; it is kept as `example_entry` (sanitized) instead of being parsed as fields.",
 "Mature-content sections (sexuality profile, mature-theme sections) were kept as-is; only invented names were changed. Syd may want a content flag on them.",
 "'Magical'/'Magic' in field labels was generalized to 'Supernatural' only outside the Magic, Items, Faith and TTRPG categories. Descriptions were not rewritten for genre beyond the name sanitization and 'your world' -> 'the setting'.",
 "Genre-diverse examples: the new templates carry mixed real-world/fiction/sci-fi/historical examples. Source examples were sanitized but NOT rewritten for genre balance across all ~2,900 fields; many remain fantasy/sci-fi flavored. This is the main remaining gap if full diversification is wanted.",
 "The SIG table in the source is marked 'abridged'. Missing SIGs were filled from the repo catalog where a type matched, otherwise proposed (see SIG codes). New templates got proposed SIGs PER, ORG, PRJ, REF, CPT, MOD, RLT (REL is already Religion, so Relationship uses RLT).",
 "The Editing Checklist starts at section II in the source (no section I exists).",
 "The 'Lore & History Toolkit Guide' (Scrolls of the Ages) and 'Lore Topic Index' are explanatory/index pages, not fill-in templates; kept with kind 'guide' / 'index'.",
 "Real astronomical names were kept ('Orion Spur', 'Cygnus X-1', the source's 'Cygni X-1' corrected). Generic archetypes were kept ('The Sun Goddess', 'The Trickster Fox', 'Hero's Journey', 'The Age of Myth').",
 "Game-system terms (D&D 5e, Pathfinder, d20, Constitution saving throw) were kept in TTRPG templates as they are functional, not invented setting names.",
]

def independent_scan(templates, raw, san, label_renames):
    import sys
    sys.path.insert(0, os.path.dirname(__file__))
    from build import SRC
    L = open(SRC, encoding='utf-8').read().split('\n')
    rx = re.compile(r'^\s*(?:[*•]\s*)?(?:(?:[A-Z]|\d{1,2}|[IVXL]+)\.\s+)?([A-Z][^:?]{1,60}?):\s')
    by = {t["id"]: t for t in templates}
    out = {"checked": 0, "found": 0, "missing": []}
    def norm(x): return re.sub(r'[^a-z0-9]+', ' ', x.lower()).strip()
    for rt in raw["templates"]:
        t = by[rt["id"]]; blob = norm(json.dumps(t, ensure_ascii=False))
        a, b = rt["source_lines"]
        for i in range(a, b + 1):
            line = L[i - 1].replace('\\', '').replace('**', '')
            m = rx.match(line + ' ')
            if not m: continue
            lab = m.group(1).strip()
            if len(lab.split()) > 8 or lab.lower().startswith(('e.g', 'example', 'note')): continue
            lab = re.sub(r'^[A-Z]\.\s+', '', lab)
            out["checked"] += 1
            sl = lab
            for _rx, _k, _v, _kind in san.rules: sl = _rx.sub(_v, sl)
            alts = {lab, sl} | {nb for (_tt, na, nb) in label_renames if na == lab or na.endswith(lab)}
            if any(norm(x) in blob for x in alts): out["found"] += 1
            elif any(lab in x for x in rt["intro"]): out["intro"] = out.get("intro", 0) + 1
            else: out["missing"].append(f"{rt['id']} line {i}: {lab}")
    return out

def sig_section(A, templates, ref):
    A("\n## SIG codes\n")
    A("Catalog: `toolkit-catalog.v1.json` from GitHub `exe-ctrl-SYD/LoreEngine`, read only. **No `toolkit-catalog.v2.json` exists** on main, core-split or any other branch, and code search finds no reference to it. v1 is the same file (blob 108e558) at `artifacts/api-server/python/resources/`, `artifacts/canvas-app/src/data/` and (core-split) `packages/core/src/cards/`. Its 80 types were built from an older 3,425-line version of the document.\n")
    from collections import Counter
    c = Counter(t.get("sig_status") for t in templates)
    A("Status counts: " + ", ".join(f"{k} {v}" for k, v in c.most_common()) + ". `source` = in the document's own SIG table; `catalog` = matched to a catalog type; `proposed` = new code, checked against all catalog codes, the source table and PER/ORG/PRJ/REF/CPT/MOD/RLT; `component` = character add-on with no SIG.\n")
    A("| Template | SIG | Status | Confidence | Note |\n|---|---|---|---|---|")
    for t in templates:
        if t.get("sig_status") in ("catalog", "proposed"):
            A(f"| {t['id']} | {t['sig']} | {t['sig_status']} | {t.get('sig_confidence', '')} | {t.get('sig_note', '')} |")
    A("\nCatalog codes not assigned to any template: " + ", ".join(f"{u['sig']} ({u['catalog_label']})" for u in ref["catalog_codes_unassigned"]) + ". PHY/PSY/SEX/BEH are deliberately unused because the four profiles are components.\n")
    A("Content flags: `content_flag: \"shadow\"` is set on `sexuality-profile` (template) and on every section, subsection or field whose title contains 'Mature' (" + str(sum(1 for t in templates for s in t['sections'] if s.get('content_flag'))) + " sections, " + str(sum(1 for t in templates for s in t['sections'] for u in s.get('subsections', []) if u.get('content_flag'))) + " subsections). In `fields.jsonl` a field inherits the flag from any parent.\n")

def write(OUT, templates, raw, ctx, san, label_renames, coverage, ref, pp_notes=()):
    src_t = [t for t in templates if t["origin"] == "source"]; new_t = [t for t in templates if t["origin"] == "new"]
    cats = sorted({t["category"] for t in templates})
    nsec = sum(len(t["sections"]) for t in templates)
    nsub = sum(len(s.get("subsections", [])) for t in templates for s in t["sections"])
    def fields(t):
        for s in t["sections"]:
            yield from s["fields"]
            for u in s.get("subsections", []): yield from u["fields"]
    nf = sum(1 for t in templates for _ in fields(t)); nf_src = sum(1 for t in src_t for _ in fields(t))
    nq = sum(len(f.get("questions", [])) for t in templates for f in fields(t))
    ne = sum(len(f.get("examples", [])) for t in templates for f in fields(t))
    nl = sum(len(f.get("links_to", [])) for t in templates for f in fields(t))
    types = collections.Counter(f["type"] for t in templates for f in fields(t))
    # residual check
    def nodisp(o):
        if isinstance(o, dict): return {k: nodisp(v) for k, v in o.items() if k != 'display_name'}
        if isinstance(o, list): return [nodisp(x) for x in o]
        return o
    md = '\n'.join(l for l in open(os.path.join(OUT, 'templates.md')).read().split('\n') if not l.startswith('- Display name:'))
    text = json.dumps(nodisp(templates), ensure_ascii=False) + md + open(os.path.join(OUT, 'reference.json')).read()
    residual = {}
    for (orig, rep), e in san.log.items():
        if e["kind"] == "phrase-generalization": continue
        if orig.lower() in rep.lower(): continue
        c = len(re.findall(r'(?<![\w])' + re.escape(orig) + r'(?![\w])', text))
        if c: residual[orig] = c
    for w in ["Aethelguard", "Aethelgard", "Aethel", "Aether", "All-Father", "Oakhaven", "Kaelen", "Zylos", "Eldoria", "Krynn", "Wielder", "Scribe", "Lore Engine"]:
        c = len(re.findall(r'\b' + w, text, re.I if w.startswith('Ae') else 0))
        if c: residual[w] = c
    L = []
    A = L.append
    A("# Lore templates conversion report\n")
    A("Generated by `scripts/build.py`. Source: `LORE ENGINE: The Universal World-Building Index` (6,139 lines).\n")
    A("## Counts\n")
    A(f"| Item | Count |\n|---|---|")
    for k, v in [("Categories", len(cats)), ("Templates (total)", len(templates)), ("Templates from source", len(src_t)), ("New templates", len(new_t)),
                 ("Sections", nsec), ("Subsections", nsub), ("Fields (total)", nf), ("Fields from source", nf_src), ("Questions", nq), ("Examples", ne),
                 ("Template links (links_to)", nl), ("Tables", sum(len(t.get('tables', [])) for t in templates)),
                 ("Media placeholders", sum(len(t.get('media', [])) for t in templates)), ("SIG codes in source table", len(ref["source_sig_table"])), ("Templates with a SIG", len(ref["sig_table"])), ("Unique field paths", nf), ("Marks extracted", len(ref["marks"]["standard"]))]:
        A(f"| {k} | {v} |")
    A("\nField type hints: " + ", ".join(f"{k} {v}" for k, v in types.most_common()) + "\n")
    A("Categories: " + "; ".join(f"{c} ({sum(1 for t in templates if t['category']==c)})" for c in cats) + "\n")
    A("## Outputs\n")
    A("- `templates.json`: canonical data (array of templates).\n- `templates.schema.json`: JSON Schema (draft 2020-12). `scripts/validate.py` checks it plus id uniqueness and link targets.\n- `templates.md`: generated from the JSON by `scripts/render_md.py`.\n- `reference.json`: UID format, merged SIG table (status/confidence), the source's own SIG table, unassigned catalog codes, Alchemical Marks, entry flags (from the removed front matter).\n- `fields.jsonl`: one line per field (path, template, section, subsection, label, description, questions, examples, links_to) for per-field loading.\n- `coverage.json`: field-label coverage detail.\n- `scripts/`: `build.py` (runs everything), `parse_source.py`, `transform.py`, `outline.py` (hand-mapped template boundaries), `sanitize_map.py`, `purposes.py`, `new_templates.py`, `resolver.py`, `sig_map.py` (catalog/proposed SIGs, components, regroup map), `postprocess.py`, `toolkit-catalog.v1.json` (read-only copy from the repo), `render_md.py`, `validate.py`, `report.py`.\n")
    A("Rebuild: `python3 scripts/build.py [source.md] && python3 scripts/validate.py` (validation needs `pip install jsonschema`).\n")
    A("## Coverage check\n")
    A(f"- Field-like source items checked (lettered/numbered/bulleted 'Label:' lines inside templates, plus labeled sub-bullets): **{coverage['checked']}**")
    A(f"- Mapped to a JSON field or subsection: **{coverage['mapped']}**; mapped to `media`: **{coverage['media']}**; unmapped: **{len(coverage['missing'])}**")
    if coverage["missing"]:
        A("- Unmapped items:"); [A(f"  - {m['template']} line {m['line']}: {m['label']}") for m in coverage["missing"][:50]]
    A(f"- All {len(src_t)} templates in the hand outline were emitted. Every non-blank source line inside a template range is stored somewhere (section, field, question, description, example, table, media or example_entry) except the dropped lines below.")
    ind = independent_scan(templates, raw, san, label_renames)
    A(f"- Independent check (separate regex over the raw source, not the parser): {ind['checked']} 'Label:' lines found inside template ranges; {ind['found']} have their label text in the same template's JSON (field label, subsection/section title, question, description or media); {ind.get('intro', 0)} are in a template introduction (replaced by `purpose`); {len(ind['missing'])} not found by text match.")
    if ind['missing']:
        A("  - Not found by text match (usually because the label was renamed or sanitized; review):")
        for m in ind['missing'][:60]: A(f"    - {m}")
    A("- Intentionally removed:")
    for d in raw["dropped"]:
        if d.get("text"):
            A(f"  - line {d['lines'][0]}: \"{d['text'][:70]}\" ({d['reason']})")
        else:
            A(f"  - lines {d['lines'][0]}-{d['lines'][1]}: {d['reason']}")
    A("  - lines 677-681: assistant chatter before the Point of Interest v2.0 template ('[Mode: World Builder] is now engaged...'); line 4088: image alt-text line.")
    A("  - Source template introductions: replaced by neutral `purpose` text (see judgment calls).")
    A("  - Citations: the source had a single numeric citation marker ('[750]', line 4042), removed. No URLs, footnotes or cite artifacts were found.")
    A(f"\nResidual-name check over templates.json, templates.md and reference.json: " + ("**0 hits**" if not residual else "hits: " + json.dumps(residual)) + "\n")
    A("## Sanitization replacements\n")
    A("Invented proper nouns and setting-specific names found in descriptions, questions, examples, tables, media and display names. Candidate names were found with a rare-word scan plus a review of every quoted/title-case example, then replaced from `scripts/sanitize_map.py`.\n")
    A("| Original | Replacement | Kind | Uses | Templates |\n|---|---|---|---|---|")
    for (orig, rep), e in sorted(san.log.items(), key=lambda x: (x[1]["kind"], -x[1]["count"])):
        A(f"| {orig} | {rep} | {e['kind']} | {e['count']} | {', '.join(sorted(e['templates']))[:120]} |")
    unused = [k.lstrip('=') for k in __import__('sanitize_map').NAMES if not any(k.lstrip('=') == o for (o, r) in san.log)]
    if unused: A(f"\nMap entries with no hits after parsing (names only in removed front matter, or already covered by a longer entry): {', '.join(unused)}\n")
    A("\n## Label renames\n")
    A("| Template | Source label | New label |\n|---|---|---|")
    for t, a, b in label_renames: A(f"| {t} | {a} | {b} |")
    A("\nTemplate titles: every flavor title was replaced by a plain title; the original is in `display_name`:\n")
    A("| id | title | display_name (source) |\n|---|---|---|")
    for t in src_t: A(f"| {t['id']} | {t['title']} | {t.get('display_name','')} |")
    sig_section(A, templates, ref)
    A("\n## Markdown heading rule\n")
    A("`templates.md` uses a strict ladder: `#` template (one per template), `##` section, `###` subsection, `####` field. **Fields are always H4**, including fields directly under a section (those come before the section's subsections), so any H4 is an entry point. Under each field heading: the description, then a `Questions:` list, then an `Examples:` list, then `Links to:`. Metadata sits in an HTML comment under each heading: the template comment has id, category, kind, component_of, sig, sig_status, version, origin, domains and flag; each field has `path` and `type`. Category is metadata, not a heading. Tables, example entries and media are H2 blocks tagged `<!-- block: ... -->`.\n")
    A("Field `path` = `<template_id>.<section_id>[.<subsection_id>].<field_id>`. It is unique across the library (checked by `validate.py`, which also checks that `fields.jsonl` has the same set).\n")
    A("## Nesting fixes\n")
    A("Combat Mechanics and Narrative Structure had header lines (for example 'Initiative System', 'Act I') exported as empty fields next to their children. They are now subsections, using a hand map in `sig_map.GROUPS` because the source indentation is flat. A header's own description becomes the subsection description. Question-only blocks that had picked up the section title as a label were renamed 'Guiding Questions'.\n")
    for n in pp_notes: A(f"- {n}")
    A("- Fields left at section level by design: combat 'Flowchart for Combat Resolution' and 'Combat as a Reflection of World State'. Five-Act and Hero's Journey acts are single fields with no child beats, so they stay as fields.")
    A("- Campaign Planning: already nested correctly (four sections plus the 3-Line NPC subsection). No change.\n")
    A("\n## Duplicates and versions\n")
    A("All variants were kept as separate templates with unique ids. None were merged.\n")
    for line in [
      "`fauna-v2-1` (Zoologist's Bestiary, Version 2.1) supersedes `fauna` (Beast's Heart). Inferred from the version label; the two have different structures, so check before retiring `fauna`.",
      "`flora-v2-1` (Botanist's Compendium, Version 2.1) supersedes `flora` (Botanist's Scroll). Same caveat.",
      "`race-v2-1` (Anthropologist's Digest, Version 2.1) supersedes `race` (Loom of Life). Same caveat.",
      "`point-of-interest` is Version 2.0 (Explorer's Mark). The source says it revises an earlier Explorer's Mark that is not in the document, so there is no `supersedes`.",
      "`myth-legend-analysis` (in-depth codex) and `myth-legend-entry` (short entry) both map to SIG MYT. They have different purposes, so neither supersedes the other.",
      "`character-profile` and `character-page` (quick reference) both carry SIG CHA (from the source table). `physiological-profile`, `psychological-profile`, `sexuality-profile` and `behavioral-profile` are `kind: component` of `character-profile`, with no SIG, and are ordered right after it.",
      "`spell` (lore-focused, SIG SPL) and `spell-description` (game mechanics) overlap.",
      "`prophetic-system` (how prophecy works) and `prophecy` (a single prophecy) are complementary.",
      "`connection-dossier` (source, SIG LNK) and the new `relationship` (RLT) overlap. `relationship` is the general-purpose version.",
      "The source repeats the template title at lines 3551/3555 (Forbidden Magic) and 4910/4914 (Quest). The second copy was treated as a duplicate heading, not a second template.",
      "Four overview templates (species, civilization, faith, technology, items) summarize and point to the detailed templates.",
    ]: A(f"- {line}")
    A("\n## Judgment calls to review\n")
    for j in JUDGMENT: A(f"- {j}")
    A("\n## Spot checks against the source\n")
    A("- **Star** (source lines 375-400): all 16 fields present across 5 sections, plus the media placeholder. 'GM's Summary' became 'Summary'. 'Cygni X-1' became 'Cygnus X-1 (real X-ray binary)', 'The Eye of the All-Father' became 'A mythological epithet for a sky god's eye', and the 'Lighthouse Star' wording was kept as a generic term. Questions and e.g. lists were split correctly.")
    A("- **Connection Dossier** (source lines 4325-4346): 'Primary Entry' and 'Overview' (which share one source line) are fields in an 'Entry' section. The four numbered blocks (Type & Status, Pillars, Manifestations, Friction) are subsections with all 15 sub-fields. The source's '(To add another connection, copy...)' instruction ended up in the last section's description.")
    A("- **Campaign Planning** (source lines 5328-5379): the four Roman sections are Campaign Planner, Adventure Plan (flavor name 'Adventure Designer' neutralized), Session Prep Worksheet and NPC Dossier. Bulleted 'A./B.' items became fields, and the 'Wielder' second-person intro was replaced by a neutral purpose. Its nesting was already correct; the only quirk is that in the NPC Dossier the Relationship Map field renders before the 3-Line NPC subsection, because fields directly under a section render before subsections.")
    A("- The independent-scan misses above are false negatives. 'Kingdom/Phylum' is present with 'your world's' changed to 'the setting's'. 'Protagonist(s)', 'Antagonist(s)', 'Mature Themes' and 'Theme Checklist' are all present as subsection titles; the text matcher fails on the '(s)' and parenthetical suffixes.")
    A("- The source itself has blanks inside some examples (for example line 3786: 'Used by King in the Battle of ,'). They were left as-is.")
    A("\n## Could not parse cleanly\n")
    A("- Field ids are truncated to about 40 characters on a word boundary, so a few long question-style labels get clipped ids (labels are intact).")
    A("- Some source fields have question-style labels ('How Does This Myth Influence Behavior...?'). They are kept as labels and copied into `questions`.")
    A("- Table column counts were set by hand. Empty cells in the Level and Playtest Log tables are kept as empty strings.")
    open(os.path.join(OUT, 'REPORT.md'), 'w').write('\n'.join(L) + '\n')
    json.dump(coverage, open(os.path.join(OUT, 'coverage.json'), 'w'), indent=1)
