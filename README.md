# ODIN

[![CI](https://github.com/exe-ctrl-SYD/ODIN/actions/workflows/ci.yml/badge.svg)](https://github.com/exe-ctrl-SYD/ODIN/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

**ODIN is a fast, local, deterministic memory and reasoning sidecar for AI agents.** It keeps facts, files, and relationships on your machine so language models can look things up instead of forgetting them, re-reading whole files, or guessing.

Coding agents (Cursor, Antigravity, and other MCP clients) and writers can attach ODIN as a sidecar. The language model stays the writer. ODIN stays the memory.

## What it actually does

### For coding agents

ODIN maps your repository locally with **Vör**, its AST indexer. **Kvasir** then resolves plain symbol names and file paths to the matching cards. When you change a file, **Gjallarhorn** and `odin_solver` compute the blast radius and pick the targeted test circuits to run. **Muninn** packs the result into compact delta packets so the agent spends fewer tokens on context.

Index this repository, including tests:

```bash
npm run index:self -- --include-tests
```

### For writers and worldbuilders

ODIN tracks canon, timelines, and relationships as a living graph. **Heimdall** enforces hard secrecy boundaries, so players and assistants only see what they are allowed to see. Hidden spoilers stay behind sealed lids.

### Deterministic and lightweight

The core engine is pure, local, and deterministic. It runs under a strict **96 MB** Node heap cap, is checked by `purity-guard`, and is tested for byte-identical results under both `LC_ALL=C` and `tr_TR.UTF-8`. The core engine makes zero LLM calls and zero network calls.

## Quick start

Requires **Node.js 20.19+**. Continuous integration runs on Node 22.

```bash
# 1. Install
npm ci

# 2. Typecheck and build all 6 packages (96 MB heap)
npx tsc -b
npm run build:core
npm run build:store
npm run build:play
npm run build:linguistics
npm run build:swarm
npm run build:mcp

# 3. Index this repo and confirm health
npm run index:self -- --include-tests
npm run doctor
```

`npm run doctor` should print **HEALTHY**.

### Index any external repository (Vor CLI)

`odin-cli index-repo` runs Vor directly on any external repository with no custom driver script and zero ODIN-only cards. Without `--vault`, it runs strictly read-only (`--dry-run`).

```bash
# Read-only dry-run summary
npm run odin -- index-repo --repo /path/to/repo

# Persist multiple services into one shared vault without NUID collisions
npm run odin -- index-repo --repo /path/to/service-a --vault my-stack --scope service-a
npm run odin -- index-repo --repo /path/to/service-b --vault my-stack --scope service-b --include-roots src,cmd --max-files 1000 --no-tests

# Refresh only one service scope inside a shared vault
npm run odin -- index-repo --repo /path/to/service-a --vault my-stack --scope service-a --fresh
```

### Attach an MCP client

Point Cursor (`.cursor/mcp.json`), Antigravity, or any MCP stdio client at the built CLI. Replace the absolute path with your clone. `--no-crucible` keeps training capture off.

```json
{
  "mcpServers": {
    "odin": {
      "command": "node",
      "args": [
        "--max-old-space-size=96",
        "--max-semi-space-size=2",
        "/ABSOLUTE/PATH/TO/ODIN/packages/mcp/dist/cli.js",
        "--no-crucible"
      ],
      "env": {
        "ODIN_DATA_DIR": "/ABSOLUTE/PATH/TO/ODIN/data"
      }
    }
  }
}
```

A fuller set of sample configs lives in [`.mcp.json.example`](.mcp.json.example). Agent setup, including HTTP MCP and the REST sidecar, is in [`docs/AGENT_SETUP.md`](docs/AGENT_SETUP.md).

### Launch Observatory

```bash
npm run dev
```

Then open [http://127.0.0.1:3100/](http://127.0.0.1:3100/). Observatory (**Hlidskjalf**) is the local web UI for the vault, graph, and diagnostics.

## The Pantheon

ODIN names its organs after the Norse pantheon. The live map is `PANTHEON_MANIFEST` in [`packages/core/src/pantheon.ts`](packages/core/src/pantheon.ts): **37 live** organs and **4 opt-in**.

<details>
<summary>Plain-English map of every live and opt-in organ</summary>

| Organ | Status | What it does |
|---|---|---|
| **Odin** | live | Central orchestrator and long-term canon memory |
| **Huginn** | live | Graph walks and exact symbolic retrieval |
| **Muninn** | live | Compact context packets and memory compilation |
| **Norn** | live | Planning, drives, and reusable task cartridges |
| **Yggdrasil** | live | Lexical taxonomy and concept inheritance |
| **Mimir** | live | Persistent disk snapshots and verified knowledge |
| **Gungnir** | live | Authoritative command execution |
| **Bifrost** | live | Deterministic event backbone |
| **Bifröst (Optics)** | live | Echo-chamber guard for refracted signals |
| **Midgard** | live | Active simulation loop |
| **Midgard (Planetary)** | opt-in | Planetary physics: erosion, hillshade, rain shadow |
| **Edda** | live | Entity and component registry |
| **Heimdall** | live | Secrecy boundaries, clearance, and sealed lids |
| **Hlidskjalf** | opt-in | Local Observatory UI |
| **Valkyries** | live | Disposable speculative branch workers |
| **Rune** | live | Executable symbolic language (LoreScript) |
| **Ymir** | live | Inner drive and sandboxed overlay proposals |
| **Snotra** | live | Situation recall, clue evidence, and GAR loop |
| **Iðunn** | live | Attention, equilibrium, and habit calibration |
| **Ratatoskr** | opt-in | Shard trust and verification-bandwidth trading |
| **Sköll & Hati** | live | Pursuit and restraint brakes |
| **Niflheim** | live | Relevance cooling for foreground heat |
| **Syn** | live | Ingress sanitizer and threshold guard |
| **Nótt** | live | Sleep-cycle consolidation and cold storage |
| **Urðarbrunnr** | live | Seal-sharded immutable ROM vault |
| **Forseti** | live | Mathematical relevance arbiter |
| **Kvasir** | live | Resolves human names and file paths to cards |
| **Gjallarhorn** | live | Change blast radius, test circuits, and receipts |
| **Helheim** | live | Demand paging for cold vault neighborhoods |
| **Bragi** | live | Deterministic grounded prose realization |
| **Vör** | live | AST codebase symbol indexer |
| **Sága** | live | Prose analysis and compound concept synthesis |
| **Gladsheim** | live | Blackboard solver with hybrid relevance |
| **Sleipnir** | live | Reflex mining and fast Ear/Mouth path |
| **Sindri** | opt-in | Training capture and verified trajectory export |
| **Vár** | live | Vault integrity and workspace readiness checks |
| **Geri & Freki** | live | Quantized semantic similarity search |
| **Víðarr** | live | Zero-LLM weaning loop and savings gauge |
| **Týr** | live | Verification, investigation, and deterministic fuzzing |
| **Óðrerir** | live | Off-RAM store for large card bodies |
| **Fensalir** | live | Staging veil for non-canon proposals |

</details>

## Deep docs

- [`docs/README.md`](docs/README.md) — which document an attached AI should load
- [`docs/AGENT_SETUP.md`](docs/AGENT_SETUP.md) — clone, build, MCP, HTTP, and REST setup
- [`docs/ODIN_AI_OPERATOR_GUIDE.md`](docs/ODIN_AI_OPERATOR_GUIDE.md) — operator map of organs and interfaces
- [`docs/ODIN_TECHNICAL_REPORT.md`](docs/ODIN_TECHNICAL_REPORT.md) — architecture specification
- [`docs/LORESCRIPT.md`](docs/LORESCRIPT.md) — LoreScript language reference
- [`docs/LORESCRIPT_AI_CONTRACT.md`](docs/LORESCRIPT_AI_CONTRACT.md) — compact prompt contract for attached models
- [`docs/TEST_GATE_MANIFEST.md`](docs/TEST_GATE_MANIFEST.md) — frozen and extended test gates
- [`NOTICE`](NOTICE) — copyright and third-party attributions

## License

Copyright 2026 Sydian. Licensed under the [Apache License, Version 2.0](LICENSE).
