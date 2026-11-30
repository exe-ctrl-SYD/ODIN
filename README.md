# ODIN (v1.0.0) — Neuro-Cognitive Contextual Language Model Core

**Author & Copyright:** Sydian — Licensed under the [Apache License, Version 2.0](LICENSE) (see [NOTICE](NOTICE)).

**ODIN** is an open-source, CPU-and-RAM-first neuro-symbolic cognitive architecture designed to elevate lightweight local or frontier language models. Instead of forcing a transformer to hold whole documents, graph topology, deterministic math, planning, or access boundaries inside GPU context weights, ODIN keeps canonical memory, provenance, deterministic logic, and multi-hop reasoning inside a pure, data-oriented cognitive engine where the language model serves cleanly as a grounded linguistic and hypothesis transducer.

---

## Core Design & Safety Principles

- **Canon outranks model output:** Every asserted fact carries confidence (`0–1000`), provenance (`sourceDoc`, character offsets), epistemic status (`asserted`, `provisional`, `tbd`, `disputed`, `cold`), and full revision history across `FactArena`, `BeliefLedger`, and a hash-chained journal.
- **Terminal-Release Protocol (`@workspace/swarm`):** Speculative Valkyrie sub-agent branches (**Freya**, **Skuld**, **Sigrún**, **Brynhildr**, **Róta**, **Eir**) are strictly scope-fenced, bounded, and disposable. Workers never persist across sessions or chase open-ended survival rewards; instead, both successes and verified dead-ends distill cleanly onto Core `@SCOPE` lesson records before each branch terminates, keeping only transparent Core memory persistent.
- **Heimdall Epistemic Boundaries (`Box & Lid`):** Every container enforces downward seal inheritance (`open`, `sealed`, `isolated`, `breached`), field/component clearance filtering, `self:unaware` overrides, and `[TBD]` count masking for unauthorized observers.
- **Kleene Three-Valued `[TBD]` Logic:** Unknowns propagate explicitly as `[TBD]` superpositions and provenance-tracked placeholders rather than silently collapsing to `0`.
- **Norn STRIPS / GOAP Consolidation (`sleepCycle.ts` & `sleepGoapPlanner.ts`):** Adaptive multi-job Sleep cycles plan balanced budgets over `ActionRegistry` outcomes so discovery/reclassification never starves duplicate merges to non-destructive cold storage (`FactStatus.COLD`), semantic linking, or belief revision.
- **Deterministic & Air-Gapped by Default:** SplitMix64 counter-addressed RNG streams, fixed-point integer arithmetic (`x1000`), `96 MB` heap-budgeted core execution, and strict loopback-only (`127.0.0.1` / `localhost` / `::1`) external model connections.

---

## Architecture (Norse Pantheon & Workspace Packages)

| Subsystem | Role in ODIN |
|---|---|
| **Odin** (`@workspace/core`) | Unified Cognitive Core (`UnifiedCognitiveCore`), `FactArena` SoA table, `BeliefLedger`, hash-chained journal, Unified Cognitive Nodes (`Box & Lid`) |
| **Huginn** (`knowledge/huginn`) | Epistemic choke point (Heimdall visibility + component filtering + sealed containment), GraphWalks, incremental `DStarLitePlanner`, Physarum routing, TBD frontier |
| **Muninn** (`knowledge/muninn`) | Vertical horizon compression, `@LORE_CONTEXT 1` serialization, incremental causal ripples |
| **Norn & RSP** (`intent/norn`, `sim/rsp`) | F.E.A.R.-style compositional `@ACT` GOAP + HTN leaf repair, STRIPS Sleep planning, Smart Object Affordance Registry, Squad Tactics Board, chemical-physics RSP kinetics |
| **Yggdrasil & Mimir** (`cognition/yggdrasilLexicalGraph`, `canonReconciler`) | Fractal lexical graph, context-aware entity identity (`nameFold`), canon reconciliation, persistent `@workspace/core-store-json` |
| **Sleep Cycle & Immune Gate** (`cognition/sleepCycle`) | Adaptive 5-job consolidation + GOAP budget balancing + compounding measurement + Cold Storage |
| **Linguistics & Discovery** (`@workspace/linguistics`) | Unicode-safe Textacy NLP, full 9-POS profiling, Hearst + selectional + co-occurrence vocabulary discovery, `LocalSemanticIndex`, SplitMix64 Tracery, loopback bridge |
| **Valkyries** (`@workspace/swarm`) | Scope-fenced disposable speculative branches, durable `@SCOPE` win/dead-end distillation, SFT/DPO trajectory export |
| **Hlidskjalf** (`apps/observatory`) | Local Observatory web UI, HTTP API, and all-systems action telemetry (`odin-sleep-telemetry.jsonl`) |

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
- **Copyright 2026 Syd.** Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for third-party and fixture attributions.
