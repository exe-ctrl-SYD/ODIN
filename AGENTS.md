# Odin Workspace Guidelines

## 1. Mission & Architecture (Neuro-Cognitive Contextual LM)
- Odin evolved from LoreEngine (TTRPG) into a general-purpose **Neuro-Cognitive Contextual Language Model (NCCLM)**: offload persistent memory, indexing, graph traversal, math, spatial topology, and planning out of the transformer context window so lightweight local LMs act strictly as linguistic/code transducers.
- Keep new actions, Norn cartridges, and schemas **domain-general** (research, engineering, ops, knowledge synthesis, GraphWalks) rather than restricting logic to legacy TTRPG combat SIGs or `health`/`attack`/`flee` assumptions.
- **Unified Cognitive Node ("Box & Lid" Paradigm)**:
  - **Card = The Box**: Stores raw prose and executable LoreScript source.
  - **UCS (`CognitiveNodeView`) = The Label on the Lid**: Projects every node into 5 universal domain-general pillars (`identity`, `state`, `boundary`, `topology`, `kinetics`) via `extractCognitiveNode`, keeping legacy VTT sheets/stats strictly opt-in under `facets.legacyVtt` (`toLegacyUniversalContainer`).
  - **Sealed Boundary Inheritance**: `FractalTopologyIndex`, `NodeBoundaryTable`, `propagateContainerRollups`, and Huginn `chokePoint` must enforce downward seal inheritance so sealed containers mask internal/descendant `[TBD]` counts and secret facts from unauthorized observers.

## 2. LoreScript as an Executable Symbolic Language
- Treat **LoreScript** as Odin's internal executable symbolic language—not passive Mermaid-like formatting. It compiles directly into reactive math DAGs (`loreScriptRuleset`), unified cognitive blocks (`@SCOPE`, `@TRAIT`, `@TAGSET`, `@TRACE`, `@FSM`, `@TASK`, `@METHOD`, `@STORYLET`, `@FUZZY`, `@BAYES`, `@CONSTRAINT`, `@RSP`), immutable semantic graphs (`v3/builder`), 3D/topological containment (`spatialGraph`), graph/lid queries (`@QUERY:parents|bfs|path|lid|children|open`), and STRIPS GOAP actions (`@ACT`).
- **Directional Edge Syntax**: Always preserve exact directional link operators across Huginn, Muninn, and `@LORE_CONTEXT 1` serialization: forward (`[[A]]>>rel>>[[B]]`), reverse (`[[A]]<<rel<<[[B]]`), and bidirectional (`[[A]]<<rel>>[[B]]`), along with link `axis` (`spatial`, `causal`, `composition`, `taxonomic`, `epistemic`, `temporal`, `semantic`) and `weightMilli`.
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

## 7. Verification Discipline & No-Benchmark Guardrail
- **Standard Verification Gate**: Verify changes using `node packages/core/scripts/purity-guard.mjs`, `node --test packages/core/scripts/purity-guard.test.mjs`, dependency-ordered `npm run build:*`, and `npm run test:odin`.
- **Benchmarks Are Strictly Manual-Only (Never Run by Agent)**: Never execute `npm run bench:gauntlet`, `npm run bench:graphwalks`, `scripts/odin-gauntlet.mjs`, `scripts/graphwalks-bench.mjs`, or Observatory benchmark endpoints (`/api/graphwalks/benchmark`). The user runs all benchmarks manually out-of-band to avoid excessive token consumption.

## 8. Norse Pantheon & Valkyrie Swarm Vocabulary (Never Rename)
- Keep every system's Norse identity intact (`packages/core/src/pantheon.ts`): **Odin** (Unified Core / long-term canon), **Huginn** (Graph navigation & GraphWalks), **Muninn** (Context horizon & memory compiler), **Norn** (GOAP/HTN fate weaving), **Yggdrasil** (Fractal lexical graph), **Mimir** (Persistent store), **Gungnir** (`CommandBus`), **Bifröst** (`EventBus`), **Midgard** (`WorldRuntime`), **Edda** (`WorldRegistry`), **Heimdall** (Boundary/choke-point guard), and **Hlidskjalf** (Observatory UI).
- **Valkyries (`@workspace/swarm`)**: Disposable, scope-fenced speculative branch & goal-bound fork workers (**Freya** Arbiter, **Skuld** Explorer, **Sigrún** Verifier, **Brynhildr** Boundary Auditor, **Róta** Scout, **Eir** Reflex Repair). Only Odin's core holds long-term memory; forks use ephemeral holdover learning, collapse through Freya, and are **deleted as terminal reinforcement**.

## 9. Syd's Core Ideas & Communication Archive
- **Source archive**: `C:/Users/DsyD2/.gemini/antigravity/brain/92ee7f2d-ec80-4584-9726-f0c7c2d66266/.user_uploaded/media_1796414750212_df827ecb.zip` (`Mobile_Devices.zip`)
- **Extracted reference directory**: `C:/Users/DsyD2/.gemini/antigravity/brain/92ee7f2d-ec80-4584-9726-f0c7c2d66266/scratch/Mobile_Devices`
- Key design & review files inside: `ODIN_CONCEPTS.md` (concepts #1–#10), `ODIN_HANDOFF_PLAN.md`, `REPORT_v2.md`, `ALIGNMENT.md`, `GAME_AI_INVENTORY.md`, `LLM_ASM_LESSONS.md`, `LORESCRIPT_REVIEW.md`, `READING_LIST.md`, `inward-lookup-loop-map.md`, `13-ymir-sketch.md`, plus `lorescript-attention/`, `lorescript-norn-actions/`, `lorescript-snippets/`, and `lorescript-story-cortex/`. Do **not** commit copyrighted texts from this archive (e.g., `cains jawbone.pdf`) into the repository.
- **Google Drive Team Communication Port (`ODIN development`):** Folder ID `18XW3DhsDLYrD58DroXmdG0hjfA3JAL1W` (`textacy-fix-brief.md` ID `1p-P20JP47qBWDyvSdZaG3NibPCCiMNn1`; `odin-issue-hunt-report.md` ID `12aD4kYx0v5V8A0bTdEFa1ZG1Kupb6Mxp`). Never open `three-pigs/key.md` or `practice-world/key.md`.
