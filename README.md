# ODIN — Neuro-Cognitive Contextual Language Model Core

**ODIN** is an open-source (Apache-2.0), CPU-first neuro-symbolic cognition core designed to pair with any local or frontier language model. Instead of forcing a transformer to hold long documents, graph topology, math, planning, or secrets inside its attention window, ODIN offloads persistent memory, provenance, deterministic logic, and multi-hop reasoning into deterministic data-oriented structures.

- **Canon outranks model output:** Every fact carries confidence (`0–1000`), provenance (`sourceDoc`, character offsets), epistemic status (`asserted`, `provisional`, `tbd`, `disputed`, `cold`), and full revision history in `FactArena` and a hash-chained journal.
- **Kleene three-valued `[TBD]` logic:** Unknown states propagate explicitly as `[TBD]` superpositions and placeholder cards (`created_by: 'edge'`) instead of silently collapsing to `0`.
- **Non-destructive Cold Storage:** Merged duplicates and retired facts leave active working memory cleanly (`FactStatus.COLD`, `moveToCold`, `reviveFromCold`) while remaining searchable and revivable without losing history.
- **Deterministic & Air-Gapped by Default:** SplitMix64 counter-addressed RNG streams, fixed-point integer math (`x1000`), and strict loopback-only (`127.0.0.1` / `localhost` / `::1`) external model connections.

---

## Architecture (Norse Pantheon & Workspace Packages)

| Subsystem | Role in ODIN |
|---|---|
| **Odin** (`@workspace/core`) | Unified Cognitive Core (`UnifiedCognitiveCore`), `FactArena` SoA table, hash-chained journal, Unified Cognitive Nodes (`Box & Lid`) |
| **Huginn** (`knowledge/huginn`) | Epistemic choke point (RBAC + `self:unaware` + sealed containment), GraphWalks, incremental `DStarLitePlanner`, Physarum routing, TBD frontier |
| **Muninn** (`knowledge/muninn`) | Vertical horizon compression, `@LORE_CONTEXT 1` serialization, incremental causal ripples |
| **Norn & RSP** (`intent/norn`, `sim/rsp`) | F.E.A.R.-style compositional `@ACT` GOAP + HTN leaf repair, Smart Object Affordance Registry, Squad Tactics Board, chemical-physics RSP tag reactions |
| **Yggdrasil & Mimir** (`cognition/yggdrasilLexicalGraph`, `canonReconciler`) | Fractal lexical graph, context-aware entity identity (`nameFold`), canon reconciliation, persistent `@workspace/core-store-json` |
| **Sleep Cycle & Immune Gate** (`cognition/sleepCycle`) | Adaptive 5-job consolidation (context, discovery/TBD settlement, duplicate merge to cold storage, linking, confidence revision) + compounding measurement |
| **Linguistics & Discovery** (`@workspace/linguistics`) | Unicode-safe Textacy NLP, full 9-POS profiling, Hearst + selectional + co-occurrence vocabulary discovery, `LocalSemanticIndex`, SplitMix64 Tracery |
| **Valkyries** (`@workspace/swarm`) | Scope-fenced speculative forks (**Freya**, **Skuld**, **Sigrún**, **Brynhildr**, **Róta**, **Eir**), per-scope trial logs, SFT/DPO trajectory export |
| **Hlidskjalf** (`apps/observatory`) | Local Observatory web UI and HTTP API built around `@workspace/core` |

---

## Quickstart

Requires **Node.js >= 20.19.0**.

```bash
# 1. Install dependencies
npm install

# 2. Build packages in dependency order
npm run build:core
npm run build:store
npm run build:play
npm run build:linguistics
npm run build:swarm

# 3. Verify static purity, full TypeScript check, core tests, and full integration suite
node packages/core/scripts/purity-guard.mjs
npm run typecheck
npm run test:core
npm run test:odin

# 4. (Optional) Start the local Hlidskjalf Observatory server
npm run dev
```

### Benchmark Entrypoints (Run Manually)

```bash
# 3-pillar synthetic benchmark runner (11-metric Book suite, Coding AI whole-file suite, Writer suite)
npm run bench:odin -- --suite all

# Multi-organ cognitive gauntlet & GraphWalks benchmarks
npm run bench:gauntlet
npm run bench:graphwalks
```

---

## Documentation & License

- [docs/ODIN_AI_OPERATOR_GUIDE.md](docs/ODIN_AI_OPERATOR_GUIDE.md) — Architecture overview and integration surfaces (Token Loop, MCP, HTTP, CLI).
- [docs/LORESCRIPT.md](docs/LORESCRIPT.md) — LoreScript syntax, compilers, fixed-point math, `[TBD]` logic, and diagnostics.
- [docs/LORESCRIPT_AI_CONTRACT.md](docs/LORESCRIPT_AI_CONTRACT.md) — Compact prompt contract for attached local or frontier LMs.
- Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for third-party and fixture attributions.
