# ODIN: Technical Architecture Specification & Devil's-Advocate Audit

**Branch:** `release/odin-v1.0` | **Commit:** `93f3837` | **Generated:** 2026-12-04  
**Scope:** System-wide engineering blueprint + honest adversarial audit for Odin's creator

---

## Executive TL;DR

**What Odin Is:** A 100% local, deterministic **Neuro-Cognitive Contextual Language Model (NCCLM)** architecture (**187 source files / 152,302 LOC** across 6 workspaces) that offloads persistent memory, symbolic graph traversal, fixed-point math, spatial containment, GOAP/HTN planning, Behavior Trees, chemical/equilibrium kinetics, and epistemic secrecy out of transformer attention into a typed, hash-chained symbolic engine (`@workspace/core`), constraining local LMs (`127.0.0.1`) to act as pure linguistic/code transducers.

**The Good:**
- `@workspace/core` enforces an impressive **zero-dependency, deterministic purity boundary** (153 files / 82,505 LOC verified by `purity-guard.mjs`, fixed-point integers, integer-interned `FactArena` SoA + CSR graphs, and Huginn downward seal enforcement).
- Recent wiring closes major historical blind spots: tag-attached smart actions + Behavior Trees (`#archer`, `#researcher`, `#engineer`, +15 more), link-derived affordances (`made_of`, `worn_on`, `powered_by`, etc.), Ymir overlay directive persistence (`odin-learning-state.json`), push `EvidencePacket` immune checking, and non-taxonomic non-reparenting guards.

**The Bad (Devil's Advocacy — Top 3 Risks):**
1. **Maintenance Gravity & Monolith Fragility:** `apps/observatory/server.mjs` is **18,522 LOC (716.6 KB)** with **125 HTTP routes**, paired with a **7,457-LOC** `app.js` and **~3.96 MB** of overlapping JSON card catalogs. Even minor edits carry high blast radius (as seen during recent sessions when an external save truncated ~500 lines mid-file).
2. **Parallel State & Heap Cliffs under 96 MB:** Odin maintains **7 overlapping representations** of world knowledge (`CoreWorldState`, `FactArena`, `Edda`, `DirectedGraphIndex`, `LocalSemanticIndex`, `SituationalCortex`, `CardBodyBlobStore`) alongside **21 `JSON.parse(JSON.stringify(...))` deep clones** and **25 `.split`/`.match(/g)` calls**.
3. **25 Excluded Test Files & Transducer Fragility:** Only **23 of 48** `scripts/*.test.mjs` files run in `npm run test:odin` — **25 test suites are silently excluded**, while messy real-world ingestion still bottlenecks on regex/heuristic extraction in a 4,352-LOC `textacyProseEngine.ts`.

---

## Table of Contents

1. [Executive Overview & The NCCLM Thesis](#chapter-1-executive-overview--the-ncclm-thesis)
2. [Data Model, Memory Architecture & Persistence](#chapter-2-data-model-memory-architecture--persistence)
3. [End-to-End Ingestion, Linguistics & Relationship Pipeline](#chapter-3-end-to-end-ingestion-linguistics--relationship-pipeline)
4. [LoreScript v5 Executable Symbolic Language](#chapter-4-lorescript-v5-executable-symbolic-language)
5. [Huginn, Muninn & Heimdall: Navigation, Attention & Secrecy](#chapter-5-huginn-muninn--heimdall-navigation-attention--secrecy)
6. [Norn Planning, Tag Behavior Trees & Smart-Object Affordances](#chapter-6-norn-planning-tag-behavior-trees--smart-object-affordances)
7. [Autonomous Cognition: Sleep Cycle, Ymir, Rune Descent & Cortex/GAR](#chapter-7-autonomous-cognition-sleep-cycle-ymir-rune-descent--cortexgar)
8. [Valkyrie Speculative Swarm, Local LM Bridge & SFT/DPO Refinery](#chapter-8-valkyrie-speculative-swarm-local-lm-bridge--sftdpo-refinery)
9. [Observatory (Hlidskjalf): HTTP Control Plane, Chat & UI](#chapter-9-observatory-hlidskjalf-http-control-plane-chat--ui)
10. [Verification, Test-Gap & Benchmark Harness Inventory](#chapter-10-verification-test-gap--benchmark-harness-inventory)
11. [NCCLM Positioning vs. GraphRAG, MemGPT/Letta & LangGraph](#chapter-11-ncclm-positioning-vs-graphrag-memgptletta--langgraph)
12. [Ruthless 6-Axis Devil's-Advocate Audit & Hardening Roadmap](#chapter-12-ruthless-6-axis-devils-advocate-audit--hardening-roadmap)

---

## Chapter 1: Executive Overview & The NCCLM Thesis

### 1.1 Architectural Thesis
Odin evolved from a tabletop RPG engine (LoreEngine) into a domain-general **Neuro-Cognitive Contextual Language Model (NCCLM)**. Instead of stuffing megabytes of prose into an LLM context window and hoping soft attention performs exact counting, state tracking, pathfinding, and access control, Odin keeps the model **outside the kernel**:

```
┌──────────────────────────────────────────────────────────────────────┐
│                         UNTRUSTED / LOSSY EDGE                       │
│  Raw Prose / PDFs ──▶ Textacy & Yggdrasil ──▶ Proposals / Whispers   │
│  Local LM (127.0.0.1) ◀── Push EvidencePacket ──▶ Immune Gate/Verif  │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │
                         Gungnir (CommandBus)
                         & Bifrost (EventBus)
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    DETERMINISTIC SYMBOLIC KERNEL                     │
│  @workspace/core (Zero external deps except zod, 96 MB heap target)  │
│  • Box & Lid (Cards + UCS 5-pillar view + Hash-chained Journal)      │
│  • FactArena (Int32Array SoA) + Huginn (CSR Graph + Heimdall Seals)  │
│  • Muninn (@LORE_CONTEXT 1 + WorkingDesk Attention + EvidencePacket) │
│  • Norn (GOAP/HTN + 18 Tag Behavior Trees + Link Affordances + RSP)  │
│  • Autonomous Organs (Sleep 5-Jobs, Ymir FSM, Rune Descent, GAR)     │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │
                    Valkyrie Branches (@workspace/swarm)
                    & Mimir Store (@workspace/core-store-json)
```

### 1.2 Workspace Footprint (`187 Files / 152,302 LOC`)

Measured across source trees (excluding `dist/` and `node_modules/`):

| Workspace Package | Files | Lines (LOC) | Role & Dependency Boundary |
|---|---:|---:|---|
| `@workspace/core` | 153 | 82,505 | Pure kernel; only `zod` + relative imports allowed |
| `apps/observatory` | 15 | 39,835 | Hlidskjalf local HTTP server, vanilla UI, PDF/task workers |
| `packages/linguistics` | 11 | 20,715 | Textacy parser, Tracery, Compounder, Local LM bridge, Benchmarks |
| `packages/core-store-json` | 2 | 4,613 | Mimir atomic JSON persistence, body blob store, WAL |
| `packages/swarm` | 5 | 4,015 | Valkyrie speculative forks, Ymir sandbox, Hypothesis Tournament |
| `packages/play` | 1 | 619 | Optional decoupled TTRPG / Ember & Ash host |
| **Total** | **187** | **152,302** | Built in dependency order: core -> store -> play -> linguistics -> swarm |

Inside `packages/core/src`, `cognition` alone accounts for **30,159 LOC across 29 files** (36.6% of core), followed by `time` (22 / 8,570), `knowledge` (21 / 8,460), `tags` (11 / 5,470), `lorescript` (16 / 5,237), `cards` (7 / 4,740), `sim` (13 / 4,640), `intent` (7 / 4,192), `api` (2 / 3,862), `ucs` (4 / 2,063), and `legacy` (7 / 1,977).

### 1.3 Complete Norse Pantheon Mapping (`packages/core/src/pantheon.ts`)

| Norse Name | Technical Implementation | Responsibility |
|---|---|---|
| **Odin** | `UnifiedCognitiveCore` | Central orchestrator & long-term canon memory |
| **Huginn** | `HuginnNavigator` / `GraphWalkEngine` | CSR graph traversal, GraphWalks, symbolic retrieval |
| **Muninn** | `ContextHorizonAssembler` / `MuninnMemoryCompiler` | `@LORE_CONTEXT` horizon assembly & push compression |
| **Norn** | `NornEngine` | GOAP/HTN planning, drives, cognitive cartridges |
| **Yggdrasil** | `YggdrasilLexicalGraph` | Fractal lexical taxonomy & hypernym inheritance |
| **Mimir** | `CoreStoreJson` / `CardBodyBlobStore` | Atomic disk snapshots, WAL, verified assimilation |
| **Gungnir** | `CommandBus` | Authoritative `@ACT` execution & transactional writes |
| **Bifröst** | `EventBus` | Pan-systemic deterministic pub/sub backbone |
| **Midgard** | `WorldRuntime` | Simulation loop (CognitiveNode, OsmoticBleed, Spatial) |
| **Edda** | `WorldRegistry` | Flat Data-Oriented entity & component pool registry |
| **Heimdall** | `NodeBoundaryTable` / `ChokePoint` | Sealed/isolated boundaries & clearance enforcement |
| **Hlidskjalf** | `apps/observatory` | Local web Observatory inspecting graphs & organs |
| **Valkyries** | `@workspace/swarm` | Disposable speculative branches (Freya, Skuld, Sigrún, Brynhildr, Róta, Eir) |
| **Ymir** | `YmirOrgan` / `CalibrationTally` | Inner drive & mood FSM proposing sandboxed LoreScript overlays |
| **Situational Cortex** | `SituationalCortex` / `Huginn GarEngine` | Situation-indexed associative overlay + 5-stage GAR loop |
| **Working Desk & RSP** | `WorkingDesk v5` / `MetacognitiveRspEngine` | Fixed-point attention, RSP kinetics & Rune Descent calibration |

---

## Chapter 2: Data Model, Memory Architecture & Persistence

### 2.1 The "Box & Lid" Unified Cognitive Node Paradigm
Every knowledge unit in Odin separates raw authoritative storage from typed structural projection:
- **Card = The Box (`CoreCardRecord`):** Holds raw prose (`content`), tags (`tags`), extensible key-value `fields`, field provenance (`fieldMeta`), boundary descriptor (`open | sealed | isolated` + clearance), and inline LoreScript source (`--- lorescript: "5.0" ---`).
- **UCS (`CognitiveNodeView`) = The Label on the Lid:** Projected on demand via `extractCognitiveNode` (`packages/core/src/cognition/cognitiveNode.ts`) into **5 universal domain-general pillars**:
  1. `identity` (`nuid`, `title`, `sig`, `tags`, `version`)
  2. `state` (`facts`, explicit `[TBD]` preservation via `TBD_SENTINEL`)
  3. `boundary` (`state`, `clearance`, sealed rollups masking descendant counts)
  4. `topology` (`parentNuid`, `childrenCount`, typed directional links across axes)
  5. `kinetics` (behavior trees, RSP state, active affordances)
- **Legacy VTT Isolation:** Historical RPG stats (`health`, `attack`, `flee`) live opt-in under `facets.legacyVtt` (`packages/core/src/legacy/universalContainer.ts`), keeping core scheduling domain-general.

### 2.2 Storage Engines, SoA Arenas & Disk Persistence
1. **Authoritative Store (`CoreWorldState`, `packages/core/src/persistence/store.ts`):**
   Contains 20 top-level structures per world: `cards` (`Map<nuid, CoreCardRecord>`), `links` (`CoreLinkRecord[]`), `epistemicEvents`, `memories`, `intents`, `personas`, `proposals`, `backlog`, `whispers`, `changes` (append-only undo log), `nuidAliases`, `actions`, `runtimeTrackers`, `scheduledEvents`, `runtimeState` (`drives`, `catchupSummaries`), `narrations`, `mcpToolAudit`, and `ecsStateCache`.
2. **`FactArena`Typed-Array SoA (`packages/core/src/cognition/arena.ts`):**
   Interns strings via `CognitiveSymbolTable` and packs facts into typed arrays (`Int32Array`) up to `ARENA_GROWTH_CEILING = 1 << 20` (1,048,576 slots), throwing `FactArenaFullError` rather than silently corrupting heap. Distinguishes `FactKind`, `FactAuthority` (user/canon > model > rumor), `FactVisibilityCode`, and `FactStatus` (`asserted | provisional | tbd | disputed | retired | cold`).
3. **Hash-Chained Change Journal (`packages/core/src/time/journal.ts`):**
   Every mutation in `discovery` mode records a reversible delta tagged by `batchId`; batch undo reverses an entire ingestion or swarm cherry-pick atomically.
4. **Mimir Disk Store & Sidecars (`packages/core-store-json/`):**
   - `CoreStoreJson`: Atomic JSON vault writes, knowledge cartridge mount/unmount (`packages/core/src/cognition/`), and workspace isolation.
   - `CardBodyBlobStore` (`bodyBlobStore.ts`): Externalizes large card prose to disk blobs to keep the 96 MB heap lean, plus `readTailLinesSync`, `rotateLogIfLarge` (2 MB cap), and `appendVaultWalDelta`.
   - **`odin-learning-state.json` Sidecar:** Persists approved `ymirAppliedDirectives` and `ConceptHabitOverlay` snapshots (`offsets`, `weightChangeLog`) next to `vaultPath` across restarts (`persistPersonalVault` / `hydrateVaultFileIntoSession`).

> **Reality Check (Chapter 2 — Parallel Representations & Clone Tax):**  
> Keeping `CoreWorldState` (JS Maps/Arrays), `FactArena` (Int32Array SoA), `Edda` (ECS pools), `DirectedGraphIndex` (CSR), `LocalSemanticIndex` (BM25/IDF vectors), `SituationalCortex` (associative graph), and `CardBodyBlobStore` in sync introduces ongoing synchronization overhead. Worse, **`21` calls to `JSON.parse(JSON.stringify(...))`** still remain (`core-store-json/src/index.ts`: 16, `store.ts`: 3, `swarm/src/index.ts`: 2) — on a 10,000+ card snapshot under a 96 MB heap limit, one full-world JSON round-trip clone can spike semi-space/old-space GC and trigger OOM.

---

## Chapter 3: End-to-End Ingestion, Linguistics & Relationship Pipeline

Odin refuses to feed raw prose directly into canonical state without passing through deterministic linguistics, lexical resolution, non-reparenting guards, and source provenance tracking.

### 3.1 Ingestion & Extraction Pipeline

```
  PDF / Markdown / TXT / Raw Text
         │
         ▼ [pdfExtract.mjs] (streams PDF, skips multi-MB image streams, decodes TeX ligatures)
  Chunked Prose Stream  ──▶ [GET /api/ingest/progress] (live card/link counters, cooperative stop)
         │
         ▼ [analyzeLargeProseInChunks — textacyProseEngine.ts]
  Sentence-by-Sentence Pass (avoids whole-book split allocations on clean paths)
    ├─ Entities + junk filter (`isJunkEntityName`) + accent/case folding (`nameFold.ts`)
    ├─ Transparent partitive heads ("piece of armor" ──▶ is_a armor, NOT piece)
    ├─ PASSIVE_PREP_RELATION_MAP ("is worn on", "is crafted from", "is housed in"...)
    └─ Relative-clause verb inheritance + primarySubject carry across compound sentences
         │
         ├──▶ ExtrapolationPredictionLedger.recheckPredictionsAgainstTriples() ──▶ CalibrationTally
         │
         ▼ [CanonReconciler (`canonReconciler.ts`)]
    ├─ Pass 1/2: Synset match & non-reparenting guard (blocks reparenting armor -> chest/steel)
    └─ Pass 2b: Emits typed `auto_link` proposals (`worn_on`, `made_of`, `located_in`, `powered_by`)
         │
         ├──▶ Mode = discovery ──▶ [Single undoable batchId] + `commitTextacyBeliefs` + Vault Box
         └──▶ Mode = outline   ──▶ [Staged Proposals / Whispers] (awaiting human or auto approval)
```

### 3.2 Key Linguistic Subsystems
- **Domain-General Relationship Classification (`packages/core/src/cognition/cognitiveNode.ts`):** Maps verbs and prepositional cues via `classifyEdgeVerbToAxis` onto 7 structured axes (`spatial`, `causal`, `compositional`, `taxonomic`, `epistemic`, `scope`, normalized cleanly to core containment/graph axes).
- **Yggdrasil Lexical Graph (`yggdrasilLexicalGraph.ts`, 4,849 LOC):** Combines seedless-capable concept discovery (`languageDiscovery.ts`: 9-POS Hearst patterns, selectional slots, co-occurrence) with locked seed synsets and hypernym trees.
- **Compound Phrases (`contextacyCompounds.ts`):** Recognizes and decomposes multi-word technical/world terms into structural concept cards without external NLP runtimes.

> **Reality Check (Chapter 3 — The Transducer Bottleneck):**  
> `textacyProseEngine.ts` (4,352 LOC) and `yggdrasilLexicalGraph.ts` (4,849 LOC) are hand-built JS heuristic/regex parsers with **25 `.split('\n')` / global `.match(/.../g)` calls** across `core` and `linguistics`. While domain benchmarks pass and the breastplate reparenting bug is fixed, arbitrary messy fiction (`cains-jawbone.txt`), ellipses, nested appositives, or domain jargon still stress-test brittle regex rules. If upstream extraction drops or mis-types 20% of entities/edges, every downstream organ (Huginn, Muninn, GAR, Norn) reasons over an incomplete graph until Sleep/Valkyries patch it.

---

## Chapter 4: LoreScript v5 Executable Symbolic Language

LoreScript is Odin's **compiled symbolic intermediate representation**, never passive documentation (`packages/core/src/lorescript/`).

### 4.1 Syntax & Cognitive Blocks
- **Frontmatter & Migration Conformance:** Defaults to `lorescript: "5.0"` (`v4/conformance.ts` emits `LS*` diagnostics); detects legacy TTRPG stat assumptions without crashing.
- **Directional Edge Syntax:** Preserved bit-for-bit across Huginn, Muninn, and `@LORE_CONTEXT 1`:
  - Forward: `[[A]]>>rel>>[[B]]`
  - Reverse: `[[A]]<<rel<<[[B]]`
  - Bidirectional: `[[A]]<<rel>>[[B]]`
  - Explicit axis & milli-weight annotations supported.
- **Reactive Math DAG (`fixedMath.ts`, `loreScriptRuleset.ts`):** Integer fixed-point arithmetic (`MILLI_SCALE = 1000`, `isqrt`, cosine/softmax LUTs). Crucially, **`[TBD]` (`TBD_SENTINEL`) never silently coerces to `0`** — unresolved expressions propagate `[TBD]` along dependencies and raise explicit errors on undeclared variables.
- **Unified Cognitive Blocks (`v5/compiler.ts`):** `@SCOPE`, `@TRAIT`, `@TAGSET`, `@TRACE`, `@FSM`, `@TASK`, `@METHOD`, `@STORYLET`, `@FUZZY`, `@BAYES`, `@CONSTRAINT`, `@RSP`, `@ACT`, `@FORK` (speculative sandbox blocks with `auto_merge` defaulting `false`), and `@QUERY:parents|bfs|path|lid|children|open`.

### 4.2 Kleene Promise Book & GBNF Constrained Decoding
- **ImmutablePromiseBook (`v5/promises.ts`):** Enforces 3-valued Kleene invariants (`true | false | unknown`) against tampering (`detectPromiseBookTampering`), validating weight changes, proposal ceilings, situational fit bounds, and sprout shortcuts before Ymir or Sleep overlays apply.
- **GBNF Grammars (`v5/gbnfGrammar.ts`):** Exports `LORESCRIPT_V5_GBNF_GRAMMAR` and `buildOpCallGbnfGrammar(candidateIds)` so Ollama/llama.cpp loopback calls can grammar-constrain small LMs to valid LoreScript v5 or enum-locked `OdinOpCall` JSON.

> **Reality Check (Chapter 4 — Grammar vs. OpenAI-Compat Endpoints):**  
> `callRawLoopbackLm` in `server.mjs` attaches `payload.grammar = grammar` for native Ollama `/api/generate`, **but strips/ignores `grammar` when `isOpenAi` (`/chat/completions`) is used** (`server.mjs` lines 10915–10934). If a user points Observatory at LM Studio or vLLM via `openai-compat`, small 1.7B–4B models fall back to unconstrained text generation and rely solely on post-hoc parser rejection + retries.

---

## Chapter 5: Huginn, Muninn & Heimdall: Navigation, Attention & Secrecy

### 5.1 Heimdall Boundary & Secrecy Gate
`NodeBoundaryTable`, `chokePoint.ts`, and `systemBoundaryGuard.ts` enforce downward **sealed boundary inheritance**. Any card with `boundary.state = 'sealed' | 'isolated'` or `clearance = 'author-only'`, or any link with `isSecret = true`, is filtered out of queries (`filterCardForObserver`), hidden from descendent `[TBD]` counts, redacted from curiosity follow-up questions (`sleep-anti-spiral`), and stripped from non-creator card affordances.

### 5.2 Huginn Symbolic Graph Navigation & Op Catalogue
- **CSR Adjacency (`DirectedGraphIndex`, `graphWalkEngine.ts`):** Integer-interned forward/reverse adjacency supporting `parents`, `common_parents`, `grandparents`, exact-depth `bfs`, `shortest_path`, and cognitive-lid queries.
- **Incremental D\* Lite (`huginnNavigator.ts`):** Locally repairs shortest paths when Sleep/Yggdrasil adds or removes edges without re-running full-graph Dijkstra/A\*.
- **Bounded Op Catalogue (`opCatalogue.ts`):** 13 enum-constrained read-only ops (`lookup`, `relations`, `parents`, `children`, `bfs`, `path`, `recall`, `count`, `compare`, `timeline`, `who_knows`, `plan`, `roll`), all gated through `filterCardForObserver` and an optional `candidateIds` allowlist, exposed to Observatory Chat (`chatTools.mjs` `catalogue_op`) and `POST /api/ops/execute`.

### 5.3 Muninn Horizons, Working Desk Attention & Push `EvidencePacket`
1. **`@LORE_CONTEXT 1` Assembly (`contextHorizonAssembler.ts`):** Packages hierarchical zoom-level context (card summary, visible neighbors, active traits/FSMs, `[TBD]` warnings) within token budgets.
2. **Working Desk v5 & `salience_attention` (`workingDesk.ts`, `graphInfluence.ts`):** Fixed-point integer cosine attention + Top-3 eviction + softmax LUT coupled with RSP stress. `computeSalienceAttention` runs over the `salience_attention` CSR channel preserving per-node outgoing mass conservation while dumping unresolved mass into a `[TBD]` sink to drive abstention.
3. **Push-Based `EvidencePacket` & Immune Check (`evidencePacket.ts`):** `buildEvidencePacket` compiles a strictly budgeted (`tokenBudget = 600`), hash-stamped bundle of Huginn-filtered `facts` (`F1..Fn`), `spans` (`S1..Sn`), `hypotheses`, and `gaps`. Before returning an LM-synthesized reply in `POST /api/chat`, `verifyAnswerAgainstEvidencePacket` checks citations — flagging fabricated `[F99]` IDs or ungrounded prose, forcing `chatAbstained = true`, and falling back to deterministic `odinDirectReply`.

> **Reality Check (Chapter 5 — Citation Matching Heuristic):**  
> Because small local chat LMs rarely emit explicit `[F1]`/`[S1]` markers in natural prose unless forced by system/GBNF constraints, `server.mjs` infers implicit citations by checking whether fact head titles or span titles appear as case-insensitive substrings in the reply before calling `verifyAnswerAgainstEvidencePacket`. Explicit fake `[F99]` tags are strictly caught and rejected, but if a short common card title appears accidentally in an unrelated hallucinated sentence, substring matching can credit a citation undeservedly unless strict structured JSON output is enforced.

---

## Chapter 6: Norn Planning, Tag Behavior Trees & Smart-Object Affordances

### 6.1 Dynamic Tag-Attached Actions & Behavior Trees (`tagActionBehaviors.ts`)
Addressing the core design where **tags dynamically attach sets of `@ACT` actions AND deterministic Behavior Trees**:
- **18 Pre-Registered Tag Bundles (`DEFAULT_TAG_BEHAVIOR_REGISTRY`):**
  - *Tactical/Simulation:* `#archer` (6 actions: `@ACT:check_quiver`, `@ACT:kite_and_reposition`, `@ACT:take_high_ground`, `@ACT:nock_arrow`, `@ACT:loose_volley`, `@ACT:suppressing_fire`), `#guard`, `#medic`, `#scout`.
  - *Research/Knowledge/Ops:* `#researcher` (`@ACT:verify_citation`, `@ACT:cross_reference`, `@ACT:gather_sources`, `@ACT:formulate_hypothesis`, `@ACT:publish_synthesis`), `#investigator`, `#engineer`, `#architect`, `#curator`, `#diplomat`, `#merchant`, `#craftsman`, `#navigator`, `#alchemist`, `#historian`.
  - *Object/Material States:* `#powered`, `#flammable`, `#sealed`.
- **Deterministic BT Evaluator (`evaluateBehaviorTree`):** Walks `selector`, `sequence`, `condition` (`<`, `<=`, `>`, `>=`, `==`, `!=`, `truthy`, `falsy`), `action`, and `inverter` nodes with full decision trace (`trace`), allowing custom runtime `register(bundle)` calls and live testing via `GET /api/tags/behaviors` and `POST /api/tags/behaviors/tick`.

### 6.2 Smart Objects & Link-Derived Affordances (`cardAffordances.ts`)
`buildVaultCardAffordanceRegistry` projects live world cards into Sims-style Norn smart-object affordances across 6 generators:
1. `ask_missing_field` (template/SIG gaps & `[TBD]` fields)
2. `propose_link` (unlinked card mentions)
3. `merge_candidate_review` (alias surface collisions)
4. `inspect_card` / staged whisper resolution
5. **`tag_dynamic_action`**: Unlocks dynamic `@ACT` specs from each card's tags via `DEFAULT_TAG_BEHAVIOR_REGISTRY`.
6. **`link_relation_affordance`**: Turns graph relationships into executable affordances — e.g. `made_of`/`crafted_from` (`inspect_material_composition`), `worn_on`/`protects` (`equip_or_protect`), `powered_by`/`requires` (`verify_power_dependency`), `located_in`/`contains` (`locate_or_retrieve`), `causes`/`triggers`/`inhibits` (`trace_causal_effect`) — **strictly Huginn-filtered** so secret links and `sealed`/`isolated`/`author-only` endpoints never become affordances for non-creator observers.

### 6.3 GOAP / HTN, Squad Board & RSP Chemistry
- **`NornEngine` (`nornEngine.ts`) + `sleepGoapPlanner.ts`:** Combines STRIPS-style GOAP action chaining with HTN decomposition and `ValkyrieSquadBoard` multi-agent claim coordination (`@workspace/core`).
- **RSP Equilibrium Chemistry (`sim/rsp/` & `metacognitiveRsp.ts`):** Models physical/cognitive state modulation (reactants, catalysts, inhibitors, equilibrium stress), unified with Working Desk attention via `unifyAttentionAndRspParameters` (mapping `temperatureMilli` and `dropThresholdMilli` to `ambientEnergyMilli` and `activationEnergyMilli`).

> **Reality Check (Chapter 6 — `maxPerCard` Contention & API vs. Sim Loop):**  
> First, `buildVaultCardAffordanceRegistry` caps affordances at `maxPerCard` (default `6`, hard max `12`). Because `tag_dynamic_action` runs before `link_relation_affordance`, a single card with `#archer` (6 actions) hits the default cap of `6` before any link affordances on that card are emitted unless `maxPerCard` is raised. Second, while the 18 Tag Behavior Trees execute cleanly in `evaluateTagsBehavior` and surface in Workbench UI, live autonomous background actors in `Midgard` (`WorldRuntime`) do not yet tick entity BTs every simulation frame on arbitrary vault entities without explicit Norn/UI invocation.

---

## Chapter 7: Autonomous Cognition: Sleep Cycle, Ymir, Rune Descent & Cortex/GAR

### 7.1 Sleep Consolidation Loop (`sleepCycle.ts` + `server.mjs`)

```
  Wake/Ingest Mutations ──▶ Dirty Nuids (Rete / Journal Delta)
         │
         ▼ [computeAdaptiveSleepSchedule] (burst, exp backoff, heap/convergence caps)
  ┌─────────────────────────────────────────────────────────────────────┐
  │ CORE 5-JOB SLEEP CYCLE (under `evaluateSleepImmuneGate` & Promise)  │
  │  Job 1: Merge/reconcile duplicate identities & synsets              │
  │  Job 2: Infer / repair missing links & non-taxonomic relations      │
  │  Job 3: Curiosity / missing-SIG whisper generation (gap-bounded)    │
  │  Job 4: Confidence promotion/decay in BeliefLedger (no model rumor) │
  │  Job 5: Cold-storage archival & revival (`isColdStorageCard`)       │
  └──────────────────────────┬──────────────────────────────────────────┘
                             ▼
  Stage D1: `Plan` (`planSleepConsolidationGoap`) + Outcome Recording
  Stage D2: `YmirOrgan` (1 speculative step/cycle; sandboxed replay -> Dual Queues)
  Stage D3: `tickEpisodicMemoryDecay` + `runRuneDescentSleepStep` (Habit Calibration)
  Audit   : `measureSleepCompounding` (tracks accuracy ↑, TBDs ↓, links ↑)
```

### 7.2 Ymir: Awakened Inner Drive & Dual-Queue Proposal Organ
- **FSM & Drives (`ymirOrgan.ts`):** Transitions across `Idle -> Curious -> Focused -> Stuck -> Resting` (`YMIR_CURIOUS_AT = 400`, `YMIR_REST_AT = 700`, `YMIR_WAKE_AT = 200`, `YMIR_STUCK_AT = 3`). Every proposed focus requires a non-empty `traceRef`, caps attention share at **`YMIR_MAX_WANT_SHARE = 300` (30%)**, and hard-limits autonomous drafts to **`YMIR_PROPOSAL_BUDGET = 3`** per sleep cycle.
- **Sandboxed Verification (`packages/swarm/src/ymirSandbox.ts`):** `runYmirDraftInSandbox` compiles `buildYmirLoreScriptDraft`, executes focal-sliced Kit A/B shadow replays, enforces live `@QUERY` grounding and `ConfidenceCap` checks, checks `detectPromiseBookTampering`, and publishes accepted drafts into **both** `ymirQueue` and the main Whisper queue for user review.
- **Approved Directive Application:** Approving via `POST /api/ymir/approve` runs `extractYmirOverlayDirectives` (tuning `rumorTbdSinkMilli`, `confidenceCapMilli`, `maxFocusShareMilli`, `coherenceAuditThresholdMilli`) and persists immediately to `odin-learning-state.json`.

### 7.3 Rune Descent & Situational Cortex / GAR
- **Rune Descent & Habit Calibration (`runeDescent.ts`, `conceptHabitOverlay.ts`):** `CalibrationTally` scores real outcomes across Whisper approvals/rejections, CanonReconciler merges, and `ExtrapolationPredictionLedger` confirmations/refutations. `runRuneDescentSleepStep` adjusts bounded `ConceptHabitOverlay` weights (concept-only, `±10` cap, gentle decay, rollback-safe, persisted in `odin-learning-state.json`).
- **Situational Cortex & 5-Stage GAR (`situationalCortex.ts`, `garEngine.ts`):**
  - Situation-indexed Hebbian co-activation overlay (`CORTEX_HEB_CAP = 8`, `CORTEX_HEB_CEIL = 100`, non-destructive `not-here` narrowing, OOD novelty damping, max `6` sprouts, `256`-event RAM ring + JSONL audit spill).
  - `Huginn GarEngine` runs a bounded 3-layer cortex forward pass (`GAR_TOP_K_PER_NODE = 3`), 2-hop Huginn hypothesis crawl (`GAR_CRAWL_NODE_BUDGET = 40`), unified clue+case scoring, and Muninn desk pruning (`GAR_DESK_MAX = 6`), emitting Tier-1 ledger answers or Tier-3 `[GAR_ASK]` whispers.

> **Reality Check (Chapter 7 — Metaphor vs. Mechanism):**  
> Ymir, Rune Descent, and `ConceptHabitOverlay` are genuinely deterministic, tamper-resistant, and cleanly persisted — **but they tune bounded scalar thresholds and concept ranking offsets (`±10`), NOT neural weights or new symbolic rules**. Calling them "compounding learning" is accurate at the memory/graph curation level (more links, fewer `[TBD]`s, calibrated confidence tiers), provided expectations stay grounded that local LM weights themselves only change if you externally fine-tune on Odin's exported SFT/DPO JSONL files.

---

## Chapter 8: Valkyrie Speculative Swarm, Local LM Bridge & SFT/DPO Refinery

### 8.1 Valkyrie Disposable Swarm (`packages/swarm/src/`)
Six specialized Valkyrie personas run inside isolated forked worlds (`forkSpeculativeBranch` using `computeSalienceAttention` Top-K slicing when seeds are provided, never mutating main canon directly):
1. **Róta** (Scout): Concept/entity discovery (`rotaScoutConcepts`).
2. **Sigrún** (Verifier): Grounded span & entailment verification (`sigrunVerifyConcept`).
3. **Eir** (Reflex Repair): Bounded single-pivot repair on failed candidates (`eirRepairConcept`).
4. **Brynhildr** (Boundary Auditor): Huginn/Heimdall leak & promise auditing (`brynhildrAuditConcept`).
5. **Skuld** (Explorer): Multi-branch `runHypothesisTournament` tree exploration.
6. **Freya** (Arbiter): Arbitrates tournament/branch scores (`freyaArbitrateConcepts`), promoting winning deltas under a single undoable `batchId` via `cherryPickBranchToCanon`, distilling lessons (`distillSwarmWaveLessonsToCore`), and terminating forks.

### 8.2 Air-Gapped Local LM Bridge & Training Refinery (`localModelBridge.ts`)
- **Strict Loopback Air-Gap:** Every outbound LM request passes `isLoopbackEndpoint()` (`127.0.0.1`, `localhost`, `::1` only, `redirect: 'error'`), serialized via `withLoopbackLmLock` with deterministic offline fallback.
- **Inward-Lookup-First + Propose-Verify-Refine:** Before querying any local LM on an unknown concept, `learnUnknownConceptLoop` checks `resolveConceptInwardFirst` and `interpolateConstrainedGap` against existing memory passages (`gatherInwardMentionsForTerm`). When an LM call runs, the verifier rejects hallucinated quotes, negation flips, or sealed title leaks.
- **Training Data Refinery:** Accepted & rejected trajectories from `Valkyrie` waves, `GraphWalks`, and verified LM turns export as SFT and DPO preference JSONL (`exportSwarmTrainingTrajectories`, `exportGraphWalkTrainingTrajectory`, `/api/refinery/*`, `/api/training/export`) to train future student models without synthetic model collapse.

> **Reality Check (Chapter 8 — Loopback Serialization & Small-Model Throughput):**  
> Single-lane loopback serialization (`withLoopbackLmLock`) prevents OOM/thrashing on consumer GPUs, which is smart — but when Chat, `taskRunner` investigations, and Sleep LM refinement compete for the same 1.7B–4B local endpoint, background tasks block interactive turns if queue priority isn't respected or if slow timeouts (45s–60s) stall the pipeline.

---

## Chapter 9: Observatory (Hlidskjalf): HTTP Control Plane, Chat & UI

### 9.1 Control-Plane Architecture (`apps/observatory/`)
`apps/observatory` serves the local workbench UI and coordinates all subsystems without requiring external cloud dependencies.

**125 Exact `/api/*` Endpoints (plus `/api/state`, `/api/state/summary`, and static assets) grouped into 14 families:**

| Route Family | Count | Representative Endpoints |
|---|---:|---|
| Core Workbench & UCS | 12 | `GET/POST/DELETE /api/core/card`, `POST/DELETE /api/core/link`, `/api/core/cognitive-node`, `/api/core/beliefs`, `/api/core/undo` |
| Workspaces, Vault & Cartridges | 13 | `/api/workspaces/*`, `/api/cartridges/*`, `/api/vault/save|import|source-boxes|organize-sources` |
| Ingest, Files & Yggdrasil | 8 | `POST /api/ingest`, `GET /api/ingest/progress`, `/api/files/load`, `/api/uploads/binary`, `/api/yggdrasil/plan|commit` |
| Whispers & Reconciler | 11 | `/api/whispers/*` (`scan|approve|dismiss|resolve|auto`), `/api/reconcile/*` (`scan|apply|dismiss|undo|verify-reparent`) |
| Sleep Cycle & Cold Storage | 7 | `/api/sleep-cycle`, `/api/sleep-cycle/compounding`, `/api/sleep-cycle/telemetry`, `/api/cold-storage`, `/api/cold-storage/revive` |
| Ymir Organ | 8 | `/api/ymir/state`, `/api/ymir/propose`, `/api/ymir/tick`, `/api/ymir/approve|dismiss|mode|queue|thoughts` |
| Situational Cortex & GAR | 4 | `/api/cortex/state`, `/api/cortex/audit`, `/api/cortex/decide`, `/api/cortex/verify` |
| Chat, Tools & Op Catalogue | 4 | `POST /api/chat`, `GET /api/chat/history`, `POST /api/chat/clear`, `POST /api/ops/execute` |
| Norn, Actions & Tag Behaviors | 6 | `/api/norn/plan`, `/api/norn/learn`, `/api/actions`, `/api/actions/outcome`, `GET /api/tags/behaviors`, `POST /api/tags/behaviors/tick` |
| Lexicon & Concepts | 9 | `/api/lexicon/*`, `/api/concepts/staged`, `/api/concepts/scan|apply|dismiss`, `/api/learn-concept` |
| Synthesis & Training Refinery | 9 | `/api/synthesis/*` (`run|promote|mode|canvas`), `/api/synthesize`, `/api/refinery/*`, `/api/training/export` |
| Swarm, Valkyries & Tasks | 5 | `POST /api/swarm`, `POST /api/cherry-pick`, `POST /api/valkyrie/fork`, `GET/POST /api/tasks` |
| LoreScript, Linguistics & LM | 4 | `POST /api/lorescript/run`, `POST /api/lm/propose-verify`, `POST /api/linguistics/lab` |
| Benchmarks, GraphWalks & Diag | 10 | `/api/graphwalks/*`, `/api/gauntlet/run`, `/api/diagnostics/*`, `/api/errors/*`, `/api/settings/autonomy` |

### 9.2 UI Surface (`index.html` + `app.js` + `knowledgeMap.js`)
- **7 Primary Workspaces:** `Knowledge Map`, `Chat & Files`, `Cards (Box & Lid)`, `Lexicon & Import`, `Brain & Organs`, `Benchmarks & GraphWalks`, and `Vault, Refinery & Tests`.
- **6 Live Inspector Sub-Tabs:** `Organ`, `Ymir`, `Cortex/GAR`, `Stream`, `Tokens`, `Chain`.
- **Chat Pipeline (`chatLoop.mjs` + `chatTools.mjs` + `taskRunner.mjs`):** Classifies intent (`conversational`, `tool_request`, `concept_query`, `task`, `command`, `question`), intercepts embedded `@QUERY` / `catalogue_op` tools, runs grounded `EvidencePacket` verification, and supports three chat modes (`odin-direct`, `odin-plus-ai`, `lm-first` with automatic scoped-source abstinence).

> **Reality Check (Chapter 9 — The 18,522-LOC Single-File Monolith Cliff):**  
> `apps/observatory/server.mjs` is **18,522 LOC (716.6 KB)** in one `http.createServer` handler chain with inline helpers, and `app.js` is **7,457 LOC (354.3 KB)** of vanilla DOM manipulation. Practically, this is Odin's #1 development velocity & stability hazard: in fact, during this very week an external save/truncation spliced ~500 lines inside `server.mjs` (deleting `/api/yggdrasil/commit` through `POST /api/core/card` until caught by git diff + `node --check`). Zero build-time UI component checking means HTML/DOM ID mismatches or stale API field reads fail silently in the browser unless covered by explicit static parity tests.

---

## Chapter 10: Verification, Test-Gap & Benchmark Harness Inventory

*Note: Per workspace discipline, benchmark scripts were inspected statically and NOT executed.*

### 10.1 Automated Tests (`48 Test Files Total -> 23 Active / 25 Excluded`)
- **Core Purity Gate (`purity-guard.mjs` + `purity-guard.test.mjs`):** Verified `153 files ok` + `3/3` purity unit tests after latest edits. Also verified `@workspace/core-store-json`, `@workspace/play`, `@workspace/linguistics`, and `@workspace/swarm` build cleanly in dependency order.
- **Active `npm run test:odin` Suite (`23 files`):** Latest verified run under `--max-old-space-size=96 --max-semi-space-size=2` passed **135/135 (`0` failed, `0` skipped)**, covering Core Engine, LoreScript Safety & Provability, Relationship Extraction, Cognitive Concepts, Tag Actions & Observatory Wiring, Norn Registry & Smart Actions, Sleep Cycle & Anti-Spiral, Working Desk Attention, Ymir Organ, Rune Descent Calibration, Situational Cortex/GAR, Valkyrie Duties, and Task Tournament.
- **`npm run test:core` (`2 files`):** `purity-guard.test.mjs` + `core-engine.test.mjs`.

**CRITICAL GAP — 25 `*.test.mjs` files in `scripts/` are NOT in `test:odin` (nor `test:core`):**

| Risk Group | Excluded Test Files in `scripts/` |
|---|---|
| Chat & Grounding UX | `chat-abstain.test.mjs`, `chat-loop.test.mjs`, `chat-tools.test.mjs`, `tracery-questions.test.mjs` |
| Live Observatory & UI | `knowledge-first-ui.test.mjs`, `live-graph.test.mjs`, `responsiveness.test.mjs`, `heartbeat-core.test.mjs` |
| Sleep, Memory & Storage | `belief-ledger.test.mjs`, `incremental-sleep.test.mjs`, `sleep-goap-telemetry.test.mjs`, `sleep-honesty.test.mjs`, `sleep-real-work.test.mjs`, `sleep-stability-blobstore.test.mjs` |
| Ingestion & Lexicon | `domain-pack.test.mjs`, `grammar-synset.test.mjs`, `ingest-cleanup.test.mjs`, `synset-lock.test.mjs`, `neuro-cognitive-lm-bridge.test.mjs` |
| Planning, Swarm & Hardening | `card-affordances.test.mjs`, `cartridge-mount.test.mjs`, `norn-learning.test.mjs`, `odin-v1-hardening.test.mjs`, `task-modes-queue.test.mjs`, `valkyrie-squad-board.test.mjs` |

### 10.2 Manual Benchmark Harnesses (`packages/linguistics` & `scripts/`)
- **Cognitive Gauntlet (`odin-gauntlet.mjs` / `cognitiveBenchmarks.ts`, 5,089 LOC):** `ZebraLogic` (deterministic CSP constraint extraction), `BABILong` (up to 1M token context scaling), `Theory of Mind` (observer belief isolation), `PlanBench` (Blocksworld / Mystery STRIPS verification), `CLadder` (causal graphs).
- **Odin Book/Coder/Writer Suite (`odin-benchmarks.mjs` / `odinBenchmarks.ts`, 2,614 LOC):** Whole-book chunked ingest (`ingestBookIntoOdinEngine`) vs. naive keyword baselines, coding AI fidelity under strict API contracts, writer continuity, and 10-question A/B headline specs.
- **GraphWalks (`graphwalks-bench.mjs`):** Evaluates `HuginnNavigator` CSR walkers on `openai/graphwalks` (`parents`, `bfs`) with `scoreSetF1`.

---

## Chapter 11: Honest NCCLM Positioning vs. GraphRAG, MemGPT/Letta & LangGraph

| Dimension | Odin (NCCLM) | Microsoft GraphRAG | MemGPT / Letta | LangGraph |
|---|---|---|---|---|
| **Core Thesis** | Transformer is an untrusted stateless transducer around a symbolic kernel | Hierarchical LLM-summarized communities for global QA | OS-style virtual context paging driven by LLM tool calls | Explicit stateful agent DAGs & checkpoints |
| **Memory Determinism** | **Very High:** Int32 SoA + hash-chained undoable Journal + fixed-point math | **Low-Med:** Depends heavily on LLM extraction/community summaries | **Medium:** Agent-edited blocks; relies on LLM remembering to page | **High** at graph flow level; unstructured inside state |
| **Epistemic Secrecy** | **Strongest Differentiator:** Huginn/Heimdall filter every hop, affordance, packet & whisper | Not native (assumes single-tenant index) | User/agent isolation, no structural subgraph seal inheritance | Manual developer guardrails |
| **Edge / Local Heap Cost** | **Verified under 96 MB V8 heap** (`0` cloud deps, air-gapped loopback only) | Heavy indexing LLM token cost + Python/Parquet stack | Assumes capable tool-calling LLM (~8B–70B+ or API) | Light core, requires external Python/JS runtime ecosystem |
| **Solo Maintenance Burden** | **High** (`152k LOC` custom parser, custom server, custom vanilla UI) | Moderate (backed by MS team + ecosystems) | Moderate (focused runtime + SDK) | Low-Mod (declarative orchestration library) |

**Verdict:** Odin legitimately beats GraphRAG, MemGPT, and LangGraph on **multi-observer secrecy, exact fixed-point/symbolic invariants under 96 MB RAM, undoable canon hygiene, and 100% offline/air-gap operation**. Conversely, Odin pays a steep **NIH ("Not Invented Here") tax** in Observatory plumbing (`18.5k-LOC server.mjs`, `7.4k-LOC app.js`) and hand-rolled NLP rules (`textacyProseEngine.ts`), which absorb disproportionate solo-developer attention compared to advancing core NCCLM reasoning.

---

## Chapter 12: Ruthless 6-Axis Devil's-Advocate Audit & Hardening Roadmap

### 12.1 What Is Genuinely Strong (Evidence-Backed)
1. **Air-Tight Core Purity & Memory Ceilings:** `@workspace/core` (`153` files, `82,505` LOC) builds zero-dependency TypeScript with `zod` as its lone external runtime import, passes `purity-guard.mjs`, caps `FactArena` at `1 << 20` slots, offloads card bodies via `CardBodyBlobStore`, and executes all 135 `test:odin` tests inside **`--max-old-space-size=96 --max-semi-space-size=2`**.
2. **Real Epistemic & Symbolic Differentiation:** Huginn CSR walks + Heimdall downward seal inheritance + `ImmutablePromiseBook` Kleene invariants + push `EvidencePacket` verification solve structural AI problems (secrecy leaks, `[TBD]`-as-`0` coercion, ungrounded citations, non-reparenting corruption) that vector RAG and unconstrained agent loops fail at fundamentally.
3. **Recently Closed End-to-End Loops:** Unlike many research prototypes where organs live in isolation, tag-driven Behavior Trees (`DEFAULT_TAG_BEHAVIOR_REGISTRY`), link-derived affordances, Ymir directive persistence (`odin-learning-state.json`), Swarm distillation, Calibration tracking, and Sleep Stage D2/D3 are now wired all the way to HTTP routes and Observatory controls.

### 12.2 Devil's Advocacy: Ranked Real Risks & Blind Spots

1. **[Axis 2 — Maintenance Gravity] Monolithic `server.mjs` (18,522 LOC) & `app.js` (7,457 LOC):**  
   A single HTTP router switch-block holding **125 routes** and a single 7.5k-LOC frontend file create severe cognitive overload, merge hazards, and zero module boundaries. Furthermore, `packages/core/src/cards/` ships **~3.96 MB across 4 overlapping static JSON template catalogs** (`toolkit-catalog.v2.json` 1.73 MB, `templates.json` 1.52 MB, plus two copies of `toolkit-catalog.v1.json` totaling 722 KB), and `packages/play` (`619` LOC) sits completely unreferenced by Observatory.
2. **[Axis 3 — Memory & Scaling Cliffs] 21 Hidden Full-Graph Clones & 25 Unchunked Regex Scans:**  
   Despite the 96 MB badge of honor, `packages/core-store-json/src/index.ts` still contains **16** `JSON.parse(JSON.stringify(...))` calls (`store.ts`: 3, `swarm`: 2), and `core` + `linguistics` contain **25** whole-string `.split('/n')` or `.match(/.../g)` allocations. At 25k+ cards or concurrent swarm branching + disk save, these allocate huge temporary heap spikes.
3. **[Axis 2 & 3 — Parallel State Drift] 7 Overlapping World Representations:**  
   Cards, links, beliefs, and vectors live across `CoreWorldState`, `FactArena`, `Edda`, `DirectedGraphIndex`, `LocalSemanticIndex`, `SituationalCortex`, and `CardBodyBlobStore`. Every new write path (ingest, card edit, sleep merge, cartridge mount, undo) risks silently leaving one index stale — especially `LocalSemanticIndex` or `FactArena` incremental caches.
4. **[Axis 5 — False Green Confidence] 25 Orphaned Test Suites Out of 48:**  
   With **52% (`25/48`) of `*.test.mjs` files excluded from `npm run test:odin`**, core regressions in `chat-abstain`, `chat-loop`, `belief-ledger`, `incremental-sleep`, `card-affordances`, `knowledge-first-ui`, or `live-graph` will go completely unnoticed unless you manually invoke those files. Moreover, many unit tests run on synthetic fixtures rather than multi-pass messy document -> chat -> sleep -> reload dogfooding flows (e.g., running full `cains-jawbone.txt` in Observatory UI without hitting stalls).
5. **[Axis 1 — Transducer Fragility] Small-LM & Regex Limits at the Edge:**  
   When OpenAI-compat local endpoints are used, `callRawLoopbackLm` drops `grammar` constraints (`server.mjs`), and free-text chat verification falls back to substring title matching (`EvidencePacket`). On the text side, Odin's entire ingest quality depends on a single 4,352-LOC `textacyProseEngine.ts`.
6. **[Axis 4 & 6 — Metaphor vs. Mechanism & Naming Friction]:**  
   Odin mixes **16 Norse names**, technical names (`FactArena`, `DirectedGraphIndex`), and legacy VTT terms (`UniversalContainer`, `vttCartridges`) — doubling onboarding friction when debugging deep stack traces. Meanwhile, `ConceptHabitOverlay` (`±10` offsets) and `Ymir` scalar directives are sound parameter adapters, not genuine policy learning unless external SFT/DPO model fine-tuning runs on the exported refinery JSONL, and Tag Behavior Trees do not yet drive autonomous frame-by-frame ticks on `Midgard` entities out of the box.

### 12.3 Highest-Leverage Recommendation & Hardening Roadmap

**Single Highest-Leverage Move:** **Carve `apps/observatory/server.mjs` (18,522 LOC) into domain route modules and absorb the 25 excluded `*.test.mjs` files into tiered CI gates** before adding any major new features. Until the HTTP control plane and test gate match `@workspace/core`'s modular discipline, adding capabilities increases regression probability faster than capability value.

| Priority | Ready-to-Plan Scope (`/plan`) | Concrete Target & Success Check |
|---|---|---|
| **P0 — Immediate Safety** | **Test Gate Consolidation:** Audit and merge the 25 excluded `scripts/*.test.mjs` files into `test:odin` (or `test:odin:extended` + `test:observatory`) and fix any bit-rot uncovered. | `48/48` test files actively passing under 96 MB heap; zero orphaned suites. |
| **P0 — Stability** | **Decompose `apps/observatory/server.mjs`:** Split the 125 routes into thin route modules (`routes/core.mjs`, `routes/ingest.mjs`, `routes/sleepYmir.mjs`, `routes/chat.mjs`, `routes/swarm.mjs`, etc.) with zero behavior changes. | No file in `apps/observatory/` exceeds ~1,500 LOC; `test:odin` + `app.js` UI parity pass 100%. |
| **P1 — True 96 MB Scale** | **Eliminate Deep Clones & Legacy Catalog Bloat:** Replace the 21 `JSON.parse(JSON.stringify)` clones with `structuredClone` or copy-on-write deltas; remove duplicate `toolkit-catalog.v1.json` in `lore-templates/scripts/` and lazy-load `v2`/`templates.json`. | Zero `JSON.parse(JSON.stringify)` in hot paths; verified 10k-card save/fork memory profile well under 96 MB. |
| **P1 — Transducer Tightening** | **Structured Citation Decoding & `maxPerCard` Reservation:** Add structured JSON / tool schema enforcement for OpenAI-compat local LMs (matching GBNF behavior) and reserve explicit `link_relation_affordance` slots in `collectCardAffordancesForCard` so `#archer`-sized tag sets never starve link affordances. | Citation immune check cannot pass via accidental title substring collisions; cards always expose both tag & link affordances. |
| **P2 — Live Execution Loop** | **Unified State Sync Verification + Midgard BT Stepper:** Build an invariant assertion check verifying `CoreWorldState == FactArena == DirectedGraphIndex` after Sleep/Ingest/Undo, and optionally wire `DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior` into `WorldRuntime` actor ticks. | Zero stale index drift across chaotic ingest -> sleep -> fork -> undo cycles; live BT actor ticks observable in Hlidskjalf. |
