# Odin & LoreScript Documentation Suite

Odin is a **Neuro-Cognitive Contextual Language Model (NCCLM)** runtime that offloads persistent graph memory, epistemic access control, fixed-point math DAGs, spatial containment, GOAP planning, and speculative sandbox verification out of the transformer context window. **LoreScript** is both Odin's human-readable executable symbolic language and the compact wire IR between attached AIs and Odin's deterministic subsystems.

---

## Which Document Should My Attached AI Load?

| Attached AI / Use Case | Context Budget | Document to Load | What It Gives the Model |
|---|---|---|---|
| **Local SLM / Closed-Loop Runtime Prompt** (`qwen2.5:0.5b`, Ollama, vLLM, LM Studio) | ~1k–1.5k tokens | [`LORESCRIPT_AI_CONTRACT.md`](./LORESCRIPT_AI_CONTRACT.md) | Copy-paste system prompt covering LoreScript v4.1 syntax, `@QUERY` closed-loop Huginn recall, `@ACT` / `@FSM`, `@LORE_CONTEXT 1`, and non-negotiable invariants. |
| **Autonomous Agent / MCP / HTTP / CLI Operator** | Medium–Large | [`ODIN_AI_OPERATOR_GUIDE.md`](./ODIN_AI_OPERATOR_GUIDE.md) | Full architecture map of all 8 Odin organs, all 4 integration interfaces (Token Loop, 13 MCP tools, 29 HTTP routes, CLI), and 5 end-to-end operational playbooks. |
| **Language Compiler / Full Syntax & Diagnostics Reference** | Full Reference | [`LORESCRIPT.md`](./LORESCRIPT.md) | Complete grammar from v3.0 through v4.1: all 24 inline/block tokens, v3 lossless Source/SemanticGraph, fixed-point math/Kleene `[TBD]`, `@QUERY`, `@ACT`, `@FSM`, `SpatialSystem`, `@LORE_CONTEXT 1`, and every `LS*` diagnostic code. |

---

## Quick Architecture Map

* **Language & IR:** [`LORESCRIPT.md`](./LORESCRIPT.md) — Executable syntax compiled in `packages/core/src/lorescript/`, `sim/abilityCompiler.ts`, and `knowledge/huginn/graphWalkEngine.ts`.
* **Runtime & Subsystems:** [`ODIN_AI_OPERATOR_GUIDE.md`](./ODIN_AI_OPERATOR_GUIDE.md) — Operating guide for **Textacy/Yggdrasil** (ingestion), **Core Engine & Hash-Chained Journal** (canon/undo), **Huginn** (epistemic choke point, A*/D* Lite/Physarum, GraphWalks, TBD frontier), **Muninn** (horizon compression, ripples, salience memory), **Norn + RSP** (STRIPS GOAP, 45 kinetic tags, cognitive cartridges), **UCS + SpatialSystem**, **Speculative Swarm** (branch sandboxing & cherry-picking), and the **Training Data Refinery** (verified SFT/DPO JSONL export).
* **Drop-In Prompt Contract:** [`LORESCRIPT_AI_CONTRACT.md`](./LORESCRIPT_AI_CONTRACT.md) — Compact system contract ready to inject verbatim into a model's system message.
