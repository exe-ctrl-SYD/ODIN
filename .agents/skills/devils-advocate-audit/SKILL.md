---
name: devils-advocate-audit
description: >-
  Run an honest, evidence-backed devil's advocate architecture audit on the
  codebase, exposing hidden scaling cliffs, duplicate state, transducer
  bottlenecks, metaphor-vs-mechanism gaps, and untested real-world workflows.
  Use when the user asks for honest opinions, devil's advocacy, a sanity check,
  or a critical review before starting a new phase.
---

# Devil's Advocate Architecture Audit

## Rules of Engagement
- **Zero flattery, zero hype**: Every strength and every critique must cite real files, line counts, memory profiles, or observed failure modes from the workspace.
- **Inspect before judging**: Read the actual source files, bundle sizes, and recent test/error logs before forming conclusions. Never give generic textbook advice.
- **Actionable, not cynical**: Every risk must point to a concrete engineering tradeoff or fix that can be turned into a `/plan`.

## 6-Axis Adversarial Audit Checklist

1. **The Transducer / Input Bottleneck**
   - Where do messy, ambiguous real-world inputs (prose, PDFs, tiny local LM outputs) enter clean deterministic/symbolic engines?
   - What happens when the front-end drops or mis-parses 20% of entities/edges?
2. **Parallel Representations & Maintenance Gravity**
   - Are multiple subsystems storing the same concept in incompatible shapes (e.g. cards vs. ECS pools vs. typed-array arenas)?
   - Are large static JSON blobs, legacy modules, or duplicate engines inflating complexity for a solo developer?
3. **Memory & Scaling Cliffs**
   - Look for hidden `JSON.parse(JSON.stringify(...))` deep clones, whole-document `.split()` / `.match(/.../g)` arrays, or unbounded maps that break the `96 MB` heap budget at 5k–100k nodes.
4. **Metaphor vs. Mechanism**
   - Separate conceptual metaphors from actual runtime behavior (e.g., control-flow cleanup vs. actual model weight updates or persistent policy learning).
5. **Synthetic Unit Tests vs. Real Dogfooding**
   - Green unit tests prove isolated invariants, not daily usability. Check whether the actual front-door UX (Observatory / Hlidskjalf, chat, file ingestion, diff review) exercises the core on messy real-world inputs.
6. **Naming & Debugging Friction**
   - Verify domain/Pantheon aliases stay cleanly mapped to stack traces, logs, and file paths without creating ambiguous third names.

## Required Output Structure
1. **What Is Genuinely Strong** (max 3 evidence-backed bullets — no fluff).
2. **Devil's Advocacy: Real Risks & Blind Spots** (numbered, ranked by real impact, citing exact files/mechanisms).
3. **Pragmatic Recommendation** (one clear highest-leverage next move — ready to hand off to `/plan` to "beat the devil").
