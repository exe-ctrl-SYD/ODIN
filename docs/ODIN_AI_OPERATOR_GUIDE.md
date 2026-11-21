# Odin Full-Stack AI Operator Manual

Odin is a **Neuro-Cognitive Contextual Language Model (NCCLM)** architecture built so any attached AI—from a tiny `0.5B` local model to a frontier agent over MCP or HTTP—acts strictly as a linguistic/code transducer while offloading memory, epistemic filtering, graph traversal, math, planning, and verification to Odin's deterministic core inside a **96 MB V8 heap budget**.

This guide documents **all 8 Odin organs**, **all 4 AI integration interfaces**, and **5 end-to-end operational playbooks** so an attached AI can use every capability in Odin—not just Huginn.

---

## 1. Full System Architecture & Organ Map

```mermaid
flowchart LR
  Raw["Raw Prose / MD / PDF / Graph"] --> Sensory["Sensory Layer: Textacy & Yggdrasil"]
  Sensory -->|"Zero-Write Dry Run & Commit"| Core["Canon Store & Hash-Chained Journal"]
  Core -->|"Fail-Closed Gate"| Huginn["Huginn: Epistemology, A*, D* Lite, Physarum, @QUERY, TBD Frontier"]
  Huginn -->|"@LORE_CONTEXT 1 & Huginn Recalled"| AI["Attached AI / Local SLM"]
  Core --> Muninn["Muninn: Horizon Compiler, Ripples & Salience Memory"]
  Muninn -->|"Non-Canon Recollections"| AI
  AI -->|"LoreScript @QUERY / @ACT / Writes"| Core
  Core --> Norn["Norn & RSP: 45 Elements, Utility AI, STRIPS GOAP"]
  Core --> UCS["UCS & SpatialSystem: 10-Category Container & 3D Containment"]
  Norn --> Swarm["Speculative Swarm: Isolated Branch Sandbox & 50/35/15 Scorer"]
  Swarm -->|"Cherry-Pick Batch & Undo"| Core
  Swarm --> Refinery["Training Refinery: Verified SFT / DPO JSONL"]
  AI -->|"Closed-Loop Cognitions"| Refinery
  Swarm --> Motor["Motor Layer: Seeded Tracery / Loopback SLM"]
```

### The 8 Odin Subsystems

| Organ | Package / Source | Exact Capabilities | When an AI Should Use It |
|---|---|---|---|
| **1. Sensory & Ingestion (Textacy + Yggdrasil)** | `@workspace/linguistics` (`textacyProseEngine.ts`) & `@workspace/core` (`import/index.ts`, `sigClassifier.ts`, `templateRegistry.ts`) | POS tagging, noun chunks, SVO triples (`[[A]] >>pred>> [[B]]`), pronoun resolution, quotes, SGRank keyterms, **101-SIG / 105-template** classification (`templateId`, `fieldMeta`, guiding `[TBD]` questions), `.md`/`.txt`/`.pdf` dry-run planning (`yggdrasil.plan`) + collision/TBD inspection + atomic commit (`yggdrasil.commit`). | Ingest unstructured documents, extract typed entities/relations, or bind cards to canonical templates. |
| **2. Canon Store & Hash-Chained Journal** | `@workspace/core` (`createEngine.ts`, `persistence/store.ts`, `time/journal.ts`) | Immutable canon vs runtime hash (`canonicalHash` / `runtimeHash`), `authoringMode` (`'discovery'` direct commit vs `'outline'` proposal queue), deterministic journal replay, single-batch cascade `undo` / `redo`. | Read/propose/write authoritative cards & links, inspect audit trails, revert changes cleanly. |
| **3. Huginn (Epistemic Gate, Navigation, GraphWalks & Frontier)** | `@workspace/core` (`chokePoint.ts`, `epistemology.ts`, `huginnNavigator.ts`, `graphWalkEngine.ts`, `tbdFrontierMapper.ts`) | **Single Fail-Closed Epistemic Choke Point** enforcing `{observer, role, purpose}` & `Shadow` opt-in across 4 visibility tiers (`public`, `known-to-related`, `hidden`, `author-only`) and 8 preset sensory lenses across 9 channels (`LENS_CATALOG`). Also runs **A\*/D\* Lite/Physarum** navigation, **exact `@QUERY` graph walks** (`DirectedGraphIndex`), and **TBD Frontier scanning**. | Filter secrets per viewer, route paths across weighted lore/spatial graphs, recall exact subgraphs via `@QUERY`, and discover `[TBD]` gaps without guessing. |
| **4. Muninn (Context Horizon, Ripples & Episodic Memory)** | `@workspace/core` (`contextHorizonAssembler.ts`, `muninnMemoryCompiler.ts`, `llm/index.ts`) | Assembles spatial vertical + neighbor horizons (`assembleContextHorizon`), compiles human/LoreScript compressed corridors (`compileCompressedHorizon`), computes `compileCausalRipples` across monitored routes, and scores episodic memories via weighted salience (`0.30` structural + `0.25` permanence + `0.20` agency + `0.15` novelty + `0.10` relationship, threshold `0.60`). | Compress multi-hop state for narration, evaluate ripple impact of changes, or record/recall non-canon memories (`memory_note` / `memory_recall`). |
| **5. Norn & RSP Simulation** | `@workspace/core` (`nornEngine.ts`, `sim/abilityCompiler.ts`, `sim/decisionPipeline.ts`, `sim/primitives.ts`, `sim/rsp/`) | Compiles `@ACT` blocks/attributes into STRIPS `ActionDefinition`s; runs deterministic fixed-point **Utility AI** (`scoreDrive`/`selectDrive`) + uniform-cost **STRIPS GOAP** (`planGoal`, max `1,000` states); evaluates **45 RSP Elements** across 9 domains (`TRACE`, `DILUTE`, `CONCENTRATED`, `CRITICAL`) and weaves plans (`weaveNornFate`) over `vtt_tactical`, `emergent_lore`, `cognitive` (`#graphwalk`, `#research`, `#verify`), or `hybrid` domains. | Decide goals under drives, verify preconditions (`[TBD]` never becomes `0`), generate multi-step action plans, or compile `@ACT` programs from LoreScript. |
| **6. UCS & Spatial Graph** | `@workspace/core` (`ucs/extractUniversalContainer.ts`, `time/systems/spatialGraph.ts`) | Projects any card + LoreScript rules/trackers into the validated 10-category **Universal Container** (`identity`, `attributes`, `vitals`, `morphology`, `envelope`, `psychology`, `demeanor`, `socialMatrix`, `contents`, `spatial`) with checksum; tracks 3D containment hierarchies and symmetric room adjacencies (`SpatialSystem`). | Check containment (`getContentsRecursive`), resolve world coordinates (`resolveMacroVector`), or inspect vitals burnout state. |
| **7. Speculative Swarm Sandbox** | `@workspace/swarm` (`packages/swarm/src/index.ts`) | Forks deep-cloned isolated worlds (`forkSpeculativeBranch`), runs competing sub-agent strategies (`deploySubAgent`, `runSpeculativeSwarm`), scores deterministically (**Goal 0–50 + Safety 0–35 + Efficiency 0–15**) enforcing `forbiddenFields` and `targetRiskCeiling` while keeping `mainCanonHashBefore === mainCanonHashAfter`, and promotes winning diffs under one undoable batch (`cherryPickBranchToCanon`). | Test alternative plans/writes safely, quarantine unsafe actions (`failed` verdict), promote only verified winners. |
| **8. Motor Synthesis & Verified Training Refinery** | `@workspace/linguistics` (`traceryEngine.ts`, `localModelBridge.ts`) & `@workspace/swarm` | Renders grounded text via SplitMix64 **Tracery** (`synthesizeGroundedResponse`) or **loopback-only** SLM (`127.0.0.1`/`localhost`/`::1`); exports verified winning SFT/DPO trajectories (`exportSwarmTrainingTrajectories`) and closed-loop/single-turn GraphWalk SFT (`exportGraphWalkTrainingTrajectory`) to JSONL. | Produce grounded narration offline, run strict closed-loop SLM evaluation, or distill verified trajectories into local weights without model collapse. |

---

## 2. All 4 AI Integration Interfaces

### Interface A — Closed-Loop Token Stream (`cognitiveLoop: true` in `@workspace/linguistics`)
Used when pairing a local LM (`Ollama` `/api/generate`, `OpenAI-compatible` `/v1/chat/completions`) directly with Huginn as working memory (`localModelBridge.ts`):

1. Odin strips the massive graph/document out of the prompt (`extractGraphWalkPromptParts` + `buildDirectedGraphIndex`), exposing only the question (~15–150 tokens) plus `COGNITIVE_LOOP_SYSTEM_CONTRACT`.
2. **LM Turn:** The LM thinks and emits `@QUERY:parents(...)`, `@QUERY:bfs(...)`, or `@QUERY:path(...)` (up to 12 deduplicated directives/turn) and **stops** (API stop sequences: `['Huginn Recalled:', '\nQuestion:']`).
3. **Huginn Injection:** Odin executes all emitted directives against memory and injects `Huginn Recalled:` lines (capped per query by `maxRecallNodesPerQuery`, default `40`, preserving exact node IDs). Repeated identical turns inject a loop-breaker cue.
4. **Repeat & Final Answer:** Up to `maxCognitiveTurns` (1–6, default `4`), the LM chains further hops or authors `Final Answer: [node1, node2]`.
5. **Strict Audit:** Odin scores `evaluation` strictly on the LM's own `Final Answer`, computes `hallucinatedNodes` (predicted IDs never returned by Huginn) & `groundedPct`, and credits `contextReductionPct` **only** when Huginn was actually queried and F1 > 0.

---

### Interface B — Headless MCP Tool Dispatcher (`createMcpToolDispatcher(engine)`)
Every tool call in `packages/core/src/llm/index.ts` requires `McpToolContext` (`{ observer, role, worldId?, modelId?, actor?, actingForCreator?, purpose? }`), writes a `McpToolCalled` journal event, and passes reads through Huginn's choke point:

| Tool / Method | Parameters | Underlying Engine Call & Notes |
|---|---|---|
| `lore_resolve` | `{ query: string }` | `queries.nuid.resolveDetail` — resolves NUID, alias, or title under observer clearance. |
| `lore_search` | `{ query?: string, sig?: string, tags?: string[] }` | `queries.card.search` — returns Huginn-filtered matching cards. |
| `lore_context` | `{ nuid: string, purpose?: ContextPurpose, hops?: number }` | `queries.context.loreContext` — compiles epistemic `@LORE_CONTEXT 1` (and `@SHADOW` if opted in). |
| `lore_perceive` | `{ targetNuid: string }` | `queries.epistemicView` — returns subjective view + revealed fields for observer. |
| `lore_write` | `{ targetNuid, field, value, rationale?, batchId?, mode? }` | `commands.authoring.write` (`kind: 'field.update'`, `source: 'bridge'`); returns `changeId` if applied (`mode: 'discovery' \| 'outline'`). |
| `lore_changes` | `{ sinceSeq?: number, actor?: string }` | `queries.changes.list` — lists recorded change diffs. |
| `lore_undo` | `{ changeId: string, cascade?: boolean }` | `commands.change.undo` — enforces actor ownership (`creator:*` can undo any; non-creators only their own changes, else returns `permission_denied`). |
| `tbd_frontier` | `(ctx)` | `queries.tbd.frontier` — inspects unresolved `[TBD]` targets visible to observer. |
| `plan_preview` | `{ entityNuid: string, drives?: Record<string, number> }` | Runs `planCoreNarrativeFromDrives` (`CORE_ACTION_PACK`: `go_to`, `talk`, `seek`, `avoid`, `hide`) on Huginn-visible card fields. |
| `memory_recall` | `{ query?: string }` | `queries.memory.recall` — returns Huginn-filtered `[NON-CANON MEMORY]` entries sorted by salience/tick. |
| `memory_note` | `{ summary, subjectNuid?, sourceFacts?, salience? }` | `commands.memory.record` — records episodic note (default `salience: 700`). |
| `lore_templates` | `{ id?, sig?, category?, domain?, kind?, query? }` | `queries.templates` — inspects the 105 canonical templates, sections, dotted paths, `links_to`, and questions (Shadow-filtered unless opted in). |
| `readResource` | `uri: string` | Supports `lore://world/<worldId>/card/<nuid>` and `lore://world/<worldId>/changes`. |

*Also in `packages/core/src/llm/index.ts`:* `runNarrationLoop(engine, params)` wraps synchronous LLM narration in `NarrativeCircuitBreaker` (`failureThreshold = 2`, `cooldownTicks = 5`), enforces `OBSERVER_CONTRACT`, and routes `writing-assistant` candidate writes through `authoring.write`.

---

### Interface C — Local Observatory HTTP API (`http://127.0.0.1:3100`)
Start with `npm run dev` (`PORT` defaults to `3100`; binds strictly `127.0.0.1`; body caps `1 MB` default, `20 MB` on `/api/yggdrasil/*` and `/api/graphwalks/run`):

| Category | Method | Endpoint | Key Payload / Query Params | Purpose |
|---|---|---|---|---|
| **Session & Swarm** | `GET` | `/api/state` | `?observer=&role=` | Full state: filtered cards/links, `observerView` (`@LORE_CONTEXT 1`), swarm, TBD frontier, proposals, journal tail, errors, heap metrics. |
| | `POST` | `/api/reset` | `{ scenarioId?: 'ops'\|'world'\|'blank', clearErrors?, clearErrorLogFile?, skipIngest? }` | Restore factory baseline (`ops` / `world`) or `blank` 0-card memory. |
| | `POST` | `/api/ingest` | `{ rawText? }` | Textacy extraction → create SIG cards/links + compute compression metrics. |
| | `POST` | `/api/swarm` | `{ seed? }` | Fork & score 3 speculative branches (`0` main-canon writes) + record SFT/DPO trajectories. |
| | `POST` | `/api/cherry-pick` | `{ branchId?, adaptParameters?, seed? }` | Commit winning branch under one undoable batch + adapt drive weights + synthesize Tracery output. |
| | `POST` | `/api/undo` | `{ batchId? }` | Cascade-undo `batchId` or latest merged swarm batch. |
| | `POST` | `/api/synthesize` | `{ seed?, useLoopbackModel?, endpointUrl?, modelName? }` | Re-synthesize grounded prose (offline Tracery or loopback SLM). |
| **Yggdrasil** | `POST` | `/api/yggdrasil/plan` | `{ files[], extractWithTextacy?, worldCode?, creatorCode? }` | Parse `.md`/`.txt`/`.pdf` cleanly (zero writes), return `ImportPlan`, collisions, TBD gaps, candidate links. |
| | `POST` | `/api/yggdrasil/commit` | `{ cards[], links?, mode?: 'discovery'\|'outline', batchId?, fileNames? }` | Atomic batch commit (or Outline proposals). |
| **Core Workbench** | `GET` | `/api/core/templates` | `?category=&sig=&domain=&kind=&q=` | List canonical templates (`105` total across `13` categories, Shadow-filtered unless enabled). |
| | `GET` | `/api/core/template` | `?id=&sig=` | Inspect full template sections, subsections, dotted field paths, types, questions, and add-on components. |
| | `GET` | `/api/core/card` | `?nuid=&observer=&role=` | Read Huginn-filtered card, ECS components, `template`, `templateValidation`, `@LORE_CONTEXT 1`, changes (`404` if blocked). |
| | `POST` | `/api/core/card` | `{ title, sig?, templateId?, nuid?, tags?, content?, fields?, mode?, replaceFields?, rationale? }` | Create/update card (`discovery` or `outline` proposal) with automatic `templateId`/`fieldMeta` enrichment. |
| | `DELETE` | `/api/core/card` | `?nuid=` or `{ nuid }` | Soft-delete card via journal command. |
| | `POST` | `/api/core/link` | `{ sourceNuid, targetNuid, relationshipType?, isBidirectional?, isSecret? }` | Create directed/bidirectional link (optionally epistemic secret). |
| | `POST` | `/api/core/settings` | `{ authoringMode?: 'outline'\|'discovery', shadowEnabled?, timeMode?: 'paused'\|'step'\|'live' }` | Update world policies & simulation clock mode. |
| | `POST` | `/api/core/proposal/decide` | `{ proposalId, decision: 'approve'\|'reject' }` | Approve or reject pending Outline proposal. |
| | `POST` | `/api/core/tick` | `{ ticks? }` | Advance simulation clock (`>= 1` tick). |
| | `POST` | `/api/core/undo` | `{ targetId, cascade? }` | Undo specific `changeId` or `batchId`. |
| | `GET` | `/api/core/export` | — | Download complete world JSON snapshot + journal. |
| **GraphWalks & Refinery** | `POST` | `/api/graphwalks/probe` | `{ endpointUrl?, apiFormat?: 'ollama'\|'openai-compat' }` | Probe local LM server reachability & installed models. |
| | `POST` | `/api/graphwalks/run` | `{ rawPrompt?, groundTruthNodes?, samplePreset?, paraphraseQuery?, useLoopbackModel?, strictLmOnly?, rawLmBaseline?, cognitiveLoop?, maxCognitiveTurns?, modelName?, endpointUrl?, apiFormat? }` | Run single GraphWalk (presets: `parents-16k`, `common-parents-16k`, `grandparents-16k`, `paraphrase-16k`, default `bfs`) and append verified trajectory. |
| | `POST` | `/api/graphwalks/benchmark` | `{ maxScale?: '128k'\|'256k'\|'compound-128k'\|'hf-real', seed?, paraphraseQuery?, useLoopbackModel?, strictLmOnly?, rawLmBaseline?, cognitiveLoop?, maxCognitiveTurns?, modelName?, endpointUrl?, apiFormat? }` | Run multi-scale synthetic, compound, or real HF benchmark; returns Macro F1, mean savings, heap peak, turn proofs. |
| | `GET` | `/api/training/export` | `?preview=1` (optional) | JSON preview of last 5 trajectories (`preview=1`) or full `.jsonl` download. |
| **Diagnostics & Telemetry** | `GET` | `/api/errors` | — | List logged errors & counts (`data/odin-error-log.jsonl`). |
| | `POST` | `/api/errors/report` | `{ severity?, source?, route?, statusCode?, code?, message?, stack?, context? }` | Record error with world telemetry snapshot. |
| | `POST` | `/api/errors/clear` | — | Clear in-memory diagnostic errors. |
| | `POST` | `/api/diagnostics/selftest` | — | Run isolated 5-part Core Self-Test suite (`Yggdrasil`, `Huginn`, `Textacy`, `Swarm`, `Journal`). |
| | `GET` / `POST` | `/api/diagnostics/ai-report` | `?note=&download=1` or `{ userNote? }` | Generate structured Markdown snapshot report for debugging agents. |

---

### Interface D — Headless Core CLI (`runCoreCliArgs`) & NPM Scripts
* **Core CLI (`packages/core/src/api/createEngine.ts`):**
  * `lore context <nuid> --observer <obs> [--role <role>] [--purpose <dialogue|combat|travel|writing>] [--world <id>]`
  * `lore check [worldId]` (reports unlinked epistemic entities)
  * `lore replay [worldId]` (verifies hash-chain & returns projection hash)
  * `lore changes [worldId] [--since <seq>]`
  * `lore undo <changeId|batchId> [--world <id>] [--cascade]`
  * `lore import|yggdrasil [--world <id>] [--json '{"cards":[...],"links":[...]}'] [--plan] [--mode discovery|outline]`
* **Workspace NPM Scripts (`package.json`, all enforcing `--max-old-space-size=96 --max-semi-space-size=2`):**
  * Builds (in order): `npm run build:core`, `npm run build:linguistics`, `npm run build:swarm`, `npm run build:store`, `npm run build:play`
  * Tests & Purity: `node packages/core/scripts/purity-guard.mjs`, `node --test packages/core/scripts/purity-guard.test.mjs`, `npm run test:odin`
  * Benchmarks: `npm run bench:graphwalks -- [--scales 4k,16k,128k] [--dataset file.jsonl] [--limit N] [--compound] [--cognitive-loop] [--max-turns N] [--strict-lm] [--raw-lm-baseline] [--paraphrase] [--loopback URL] [--model NAME] [--api-format ollama|openai-compat] [--show-work] [--export-jsonl out.jsonl] [--json]`
  * Dataset Fetcher: `npm run fetch:graphwalks -- [--stratified] [--limit N] [--offset N]`
  * Local Server: `npm run dev`

---

## 3. Five End-to-End AI Playbooks

### Playbook 1: Safe Unstructured Document Ingestion (Textacy + Yggdrasil)
1. **Plan first (`0` mutations):** Send prose/Markdown/PDF files to `POST /api/yggdrasil/plan` (or `engine.queries.yggdrasil.plan`). Books `> 20,000` chars automatically use memory-bounded `analyzeLargeProseInChunks`.
2. **Inspect diagnostics:** Check `plan.collisions`, `plan.tbdGaps`, `plan.errors`, and `canonHashUnchanged === true`.
3. **Commit or stage:** Call `POST /api/yggdrasil/commit` with `mode: 'discovery'` (direct single-batch commit, undoable via `batchId`) or `mode: 'outline'` (queues `CoreProposalRecord`s for human approval).

### Playbook 2: Closed-Loop Multi-Hop Reasoning (`LM ↔ Huginn`)
1. Activate `cognitiveLoop: true` (UI checkbox `Closed-Loop Cognitive Mind` or `--cognitive-loop`).
2. When given a multi-hop prompt (e.g., *"Find all grandparents of node X"*), **do not guess** from raw edges. Emit Turn 1 `@QUERY:parents(target: "X")` and stop.
3. Read Huginn's injected `Huginn Recalled:` lines (`- parents("X") => [p1, p2]`), emit Turn 2 `@QUERY:parents(target: "p1")` and `@QUERY:parents(target: "p2")`, and stop.
4. Synthesize `Final Answer: [...]` using **only** node IDs returned by Huginn (`groundedPct === 100%`, `hallucinatedNodes === []`).

### Playbook 3: Domain-General GOAP Planning & Speculative Swarm Verification
1. Author domain-general capabilities directly in LoreScript `@ACT:<id> { domain, cost, pre, eff }` or use Norn cognitive tags (`#graphwalk`, `#research`, `#verify`) via `weaveNornFate`.
2. When proposing risky state mutations, never write directly to main canon first—evaluate competing strategies inside `runSpeculativeSwarm` (isolated world forks).
3. Branches that touch `forbiddenFields`, exceed `targetRiskCeiling`, or fail `planGoal` score `'failed'` cleanly with zero pollution to `mainCanonHashAfter`.
4. Promote only the winning verified branch with `cherryPickBranchToCanon` under one atomic `batchId` (reversible anytime with `undo`).

### Playbook 4: Epistemic Secrecy Lenses & Non-Pushy `[TBD]` Discovery
1. Always pass `{ observer, role }` accurately on MCP/HTTP/CLI reads so Huginn enforces fail-closed secrecy (`'creator'`/`'writing-assistant'` unfiltered; NPCs/players filtered by shared place, non-secret links, or explicit `EpistemicEventRecord`s).
2. Enable `shadowEnabled: true` only when explicitly opted in; never strip `@SHADOW.systemNote` or downgrade hidden fields into public descriptions.
3. Run `tbdFrontierMapper.scanFrontier` or MCP `tbd_frontier` to surface unlinked mentions, orphan anchors, and missing SIG fields as non-pushy `[TBD]` questions rather than fabricating lore.

### Playbook 5: Exporting Verified SFT / DPO Datasets (Zero Synthetic Collapse)
1. **Swarm Refinery:** `exportSwarmTrainingTrajectories(swarm)` emits **SFT** records from verified winning branches and **DPO** pairs pitting `chosen` (winning constraint-safe plan + LoreScript diff) against every rejected/unsafe branch.
2. **Cognitive GraphWalk Refinery:** Both CLI (`--export-jsonl`) and Observatory (`/api/training/export`) strictly gate trajectory exports: `strict-lm-failed`, `cognitive-loop-failed`, and `raw-lm-baseline` are **never** exported, and `cognitive-loop` exports **only** when `f1 >= 0.999` and `hallucinatedNodes.length === 0`.
3. Train small local SLMs on exported `.jsonl` to replace system-prompted `@QUERY` compilation with native in-weight LoreScript emission.
