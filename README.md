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

| Subsystem | Path / Package | Role in ODIN |
|---|---|---|
| **Odin** | `@workspace/core` | Unified Cognitive Core (`UnifiedCognitiveCore`), `FactArena` SoA table, `BeliefLedger`, hash-chained journal, Unified Cognitive Nodes (`Box & Lid`) |
| **Heimdall** | `knowledge/huginn/chokePoint.ts`, `NodeBoundaryTable` | Sealed/isolated boundary enforcement, clearance filtering, downward seal inheritance & `[TBD]` masking |
| **Huginn** | `knowledge/huginn/` | Graph traversal, GraphWalks, incremental `DStarLitePlanner`, Physarum routing, TBD frontier |
| **Muninn** | `knowledge/muninn/` | Vertical horizon compression, `@LORE_CONTEXT 1` / `@RUNE_CONTEXT` serialization, incremental causal ripples |
| **Mimir** | `@workspace/core-store-json` | Persistent disk snapshots, hash-chained journal persistence & verified knowledge assimilation |
| **Norn & RSP** | `intent/norn/`, `sim/rsp/` | F.E.A.R.-style compositional `@ACT` GOAP + HTN leaf repair, STRIPS Sleep planning, Smart Object Affordance Registry, chemical-physics RSP kinetics |
| **Yggdrasil** | `cognition/yggdrasilLexicalGraph.ts` | Fractal lexical graph, hypernym/meronym inheritance & context-aware entity identity (`nameFold`) |
| **Ymir** | `cognition/ymirOrgan.ts` | Awakened inner drive & mood FSM proposing sandboxed Rune v5.1 overlays under `ImmutablePromiseBook` brakes |
| **Valkyries** | `@workspace/swarm` | Scope-fenced disposable speculative branches (Freya, Skuld, Sigrún, Brynhildr, Róta, Eir), durable `@SCOPE` distillation, SFT/DPO trajectory export |
| **Rune** | `lorescript/` (`Rune`) | Domain-neutral executable symbolic language compiling math DAGs, semantic graphs, `@ACT`, and `@QUERY` |
| **Gungnir & Edda** | `time/commandBus.ts`, `time/worldRegistry.ts` | Authoritative `@ACT` command execution bus & flat Data-Oriented entity/component pool registry |
| **Midgard** | `WorldRuntime` & `sim/planetary/` (`MidgardPlanetary`) | Active simulation loop plus opt-in planetary equilibrium, constraint debt, hydraulic erosion, hillshade & rain shadow physics |
| **Bifröst** | `EventBus` & `cognition/optics.ts` (`BifrostOptics`) | Deterministic pub/sub event backbone plus opt-in Snell refraction & total internal reflection `[BIAS/TIR]` echo-chamber guard |
| **Ratatoskr** | `core-store-json/src/myceliumNetwork.ts` | Opt-in mycelium shard trust & verification-bandwidth trading with Heimdall-scoped Foundry logging |
| **Sköll & Hati** | `cognition/behavioralControl.ts` (`SkollHati`) | Opt-in Dual Control `SES`/`SIS` brake, Basson circular activation & refractory cooldown |
| **Niflheim** | `cognition/relevance/echoStateCooling.ts` | Opt-in fixed `Int32Array` Echo State reservoir cooling foreground relevance heat (`FactArena` non-decay) |
| **Syn** | `infra/dataJitsuDefense.ts` | Opt-in deterministic ingress sanitizer & threshold guard |
| **Nótt** | `cognition/sleepCycle.ts` (`Nott`) | Adaptive Sleep Cycle consolidation, immune gate, template mining & non-destructive cold-storage compaction |
| **Urðarbrunnr** | `core-store-json/src/cartridgeRomVault.ts` (`Urd`) | Seal-sharded immutable binary ROM vault (`public.bin`/`guild.bin`/`secret.bin`), LOD 2 beacons & delta overlays |
| **Forseti** | `cognition/relevance/` | Opt-in 4-framework mathematical relevance arbiter (`BM25`, `CMI`, `NCD`, `IB`, Pearl `do`-calculus `ACE`) |
| **Linguistics & Discovery** | `@workspace/linguistics` | Unicode-safe Textacy NLP, full 9-POS profiling, Hearst + selectional + co-occurrence vocabulary discovery, `LocalSemanticIndex`, SplitMix64 Tracery, loopback bridge |
| **Hlidskjalf** | `apps/observatory` | Local Observatory web UI, HTTP API, and all-systems action telemetry (`odin-sleep-telemetry.jsonl`) |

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
npm run build:mcp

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

## MCP Quickstart

Build `@workspace/mcp` on Node `>=20.19.0`, then point your MCP client (`mcpServers`) at `packages/mcp/dist/cli.js`:

```bash
npm run build:mcp
```

```json
{
  "mcpServers": {
    "odin": {
      "command": "node",
      "args": [
        "--max-old-space-size=96",
        "--max-semi-space-size=2",
        "/ABSOLUTE/PATH/TO/ODIN/packages/mcp/dist/cli.js"
      ],
      "env": {
        "ODIN_DATA_DIR": "/ABSOLUTE/PATH/TO/ODIN/data",
        "ODIN_MCP_HEADLESS_ONLY": "1",
        "ODIN_MCP_PROFILE": "full",
        "ODIN_MCP_MAX_ROLE": "creator",
        "ODIN_MCP_READ_ONLY": "0"
      }
    }
  }
}
```

## Documentation & License

- [docs/AGENT_SETUP.md](docs/AGENT_SETUP.md) — Self-contained agent onboarding guide (Stdio MCP, HTTP MCP, REST v1 facade, and `odin-sidecar` skill).
- [docs/ODIN_AI_OPERATOR_GUIDE.md](docs/ODIN_AI_OPERATOR_GUIDE.md) — Architecture overview and integration surfaces (Token Loop, MCP, HTTP, CLI).
- [docs/LORESCRIPT.md](docs/LORESCRIPT.md) — LoreScript syntax, compilers, fixed-point math, `[TBD]` logic, and diagnostics.
- [docs/LORESCRIPT_AI_CONTRACT.md](docs/LORESCRIPT_AI_CONTRACT.md) — Compact prompt contract for attached local or frontier LMs.
- **Copyright 2026 Syd.** Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for third-party and fixture attributions.
