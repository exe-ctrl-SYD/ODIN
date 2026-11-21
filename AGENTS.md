# Odin Workspace Guidelines

## 1. Mission & Architecture (Neuro-Cognitive Contextual LM)
- Odin evolved from LoreEngine (TTRPG) into a general-purpose **Neuro-Cognitive Contextual Language Model (NCCLM)**: offload persistent memory, indexing, graph traversal, math, spatial topology, and planning out of the transformer context window so lightweight local LMs act strictly as linguistic/code transducers.
- Keep new actions, Norn cartridges, and schemas **domain-general** (research, engineering, ops, knowledge synthesis, GraphWalks) rather than restricting logic to legacy TTRPG combat SIGs or `health`/`attack`/`flee` assumptions.

## 2. LoreScript as an Executable Symbolic Language
- Treat **LoreScript** as a full executable, prose-embedded programming language—not passive Mermaid-like formatting. It compiles directly into reactive math DAGs (`loreScriptRuleset`), immutable semantic graphs (`v3/builder`), 3D/topological containment (`spatialGraph`), state machines (`@FSM`), graph queries (`@QUERY:parents|bfs|path`), and domain-general STRIPS GOAP actions (`@ACT`).
- Never silently coerce `[TBD]` unknowns to `0` or strip provenance; preserve `TBD_SENTINEL` and `LS*` diagnostics.

## 3. Speculative Branching & Verified Training Data Refinery
- Never let speculative sub-agent branches (`@workspace/swarm`) mutate main canon before scoring and verification.
- Promote accepted outcomes into main canon under a single undoable `batchId`, and export verified winning/rejected trajectories (`exportSwarmTrainingTrajectories`, `exportGraphWalkTrainingTrajectory`) as SFT/DPO JSONL to prevent synthetic-data model collapse.

## 4. 96 MB Heap Budget & Zero-Allocation Discipline
- All Odin runtime and test scripts run under `--max-old-space-size=96 --max-semi-space-size=2`.
- On large prompts (128k–256k+ tokens) or full-book inputs, **avoid** whole-document `.split('\n')` or global `.match(/.../g)` arrays. Use single-pass `indexOf('\n')` / char-code scanning, integer-interned adjacency buffers (`DirectedGraphIndex`), and paragraph-chunked ingestion (`analyzeLargeProseInChunks`).

## 5. `@workspace/core` Purity Guard Invariants & Scanner Quirks
- Never use `localStorage`, `window`, `fetch`, `Math.random`, `Date.now`, `new Date(`, lint/TS suppression comments (`@ts-ignore`, `eslint-disable`, etc.), or imports outside relative core files and `zod` inside `packages/core/src/`.
- **Purity scanner quirks (`packages/core/scripts/purity-guard.mjs`):**
  1. `maskNonCode()` does not parse regex literals, so literal quotes (`"`, `'`, `` ` ``) inside `/.../` desync string masking—use hex escapes (`\x22`, `\x27`, `\x60`) inside regex literals instead.
  2. `importSpecifiers()` scans unmasked source across `export ... from '...'`, so avoid placing a bare `'from'` string literal after an `export` statement that lacks `from` (e.g., compose the lookup key or bind a variable).

## 6. Air-Gap & Prototype-Safe Lookup Maps
- Keep any external LM HTTP calls gated by `isLoopbackEndpoint()` (`127.0.0.1`, `localhost`, `::1` only) with deterministic offline fallback when unreachable or syntactically invalid.
- Construct prose-keyed dictionary objects (such as `VERB_LEMMA_MAP`) with `Object.create(null)` and guard lookups with `Object.prototype.hasOwnProperty.call(...)` so English/code tokens like `constructor` or `toString` never resolve to `Object.prototype` functions.
