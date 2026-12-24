---
name: odin-sidecar
description: >-
  Attach to and operate ODIN as a local neuro-symbolic memory, Box-and-Lid graph,
  @RUNE_CONTEXT 1 compiler, LoreScript evaluator, solver, and read-only smart-action
  sidecar via its 11 Pantheon MCP tools (preferred) or REST v1 fallback endpoints.
---

# ODIN Sidecar Operating Skill

Prefer **MCP** (`odin_*` tools over stdio or `http://127.0.0.1:3100/mcp`) over REST v1. Use the REST v1 facade (`/api/v1/sidecar/*`) only when MCP is unavailable.

## 1. All 11 Pantheon MCP Tools

| Tool | `readOnlyHint` | Role & Key Actions |
|---|---|---|
| `odin_huginn` | `true` | Box-and-Lid graph navigator: `lid`, `search`, `relations`, `parents`, `children`, `bfs`, `path`, `compare`, `open` (raw Box only when needed), `mount_organ` (lite profile). |
| `odin_lorescript` | `true` | Compile, validate, and diagnose LoreScript / Rune v5 symbolic programs. |
| `odin_solver` | `true` | Deterministic symbolic co-processor: `csp_solve`, `next_best_clue`, `bayes_voi`, MCTS / influence fields. |
| `odin_muninn` | `false` | `@RUNE_CONTEXT 1` horizon compiler (`context`, `token_metrics`, `realize`), observer-scoped episodic memory (`recall`, `note`), and shadow proposals (`stage_proposal`, `list_proposals`). |
| `odin_mimir` | `false` | Persistent vault CRUD, ingestion, and undoable canon writes (`batchId`). |
| `odin_yggdrasil` | `false` | Fractal lexical graph and concept/synset curation. |
| `odin_norn` | `false` | GOAP/HTN fate weaver & task queue (`plan`, `htn_decompose`, `task_create`, `task_step`, `task_status`) plus **read-only** smart-action checks (`list_smart_actions` and `evaluate_tag_actions`, both return `readOnly: true`). |
| `odin_valkyrie` | `false` | Disposable speculative branches, 6-Valkyrie hypothesis tournaments, and Freya-gated promotion. |
| `odin_synthesis` | `false` | Dialectical evidence weighing and synthesis (`weigh_evidence`, cluster synthesis). |
| `odin_cortex` | `false` | Situational cortex telemetry, Ymir organ sandbox steps, and sleep-cycle controls. |
| `odin_crucible` | `false` | **Strictly opt-in** Rune Descent calibration & training trajectory capture (`ODIN_CRUCIBLE_OPT_IN=1`). |

## 2. REST v1 Fallback Mapping (Loopback Only)

| Capability | REST v1 Endpoint | Notes |
|---|---|---|
| OpenAPI 3.1 schema | `GET /api/v1/openapi.json` | Machine-readable contract for all 7 sidecar routes. |
| Health & commit | `GET /api/v1/sidecar/health` | Returns `status`, `version`, `commit`, `vaultStatus`, `heapUsedMb`, `heartbeat`. |
| Search & episodic recall | `POST /api/v1/sidecar/recall` | Heimdall-filtered; defaults `role` to `external`. |
| Working context | `POST /api/v1/sidecar/context` | Returns `@RUNE_CONTEXT 1` packet with `maxTokens` cap. |
| Ingest prose / LoreScript | `POST /api/v1/sidecar/ingest` | Requires `ODIN_SIDECAR_TOKEN` bearer auth when configured; writer roles only. |
| Compile / eval LoreScript | `POST /api/v1/sidecar/lorescript` | Read-only by default (`apply: false`); bearer auth + writer role required when `apply: true`. |
| Smart actions & tag BTs | `GET /api/v1/sidecar/smart-actions` | Strictly read-only (`readOnly: true`); hides sealed-privacy actions from non-creators. |
| Sleep consolidation step | `POST /api/v1/sidecar/sleep` | Strictly staged-only (`commitPolicy: "stage"`); requires `ODIN_SIDECAR_TOKEN` when set. |

All `/api/v1/sidecar/*` responses use `{ "ok": true, "data": ... }` or `{ "ok": false, "error": { "code", "message" } }`.

## 3. Mandatory Operating Rules

1. **Never fabricate vault state:** Only cite cards, NUIDs, links, and passages returned by ODIN in the current session.
2. **Honor `[TBD]` honestly:** Preserve `[TBD]` unknowns and missing-field diagnostics verbatim; never coerce them to `0` or guess.
3. **Separate epistemic tiers:** Explicitly distinguish `proposed`, `perceived`, and `believed` items from verified `canon`.
4. **Standardize on `@RUNE_CONTEXT 1`:** Use Box-and-Lid traversal (`lid`, `search`, `bfs`, `path`, `context`) before calling `odin_huginn({ action: "open" })`.
5. **Keep `odin_norn` smart-action calls read-only:** Use `list_smart_actions` and `evaluate_tag_actions` (or `GET /api/v1/sidecar/smart-actions`) strictly for inspection and `whyBlocked` / dry-run receipts.
6. **Keep `odin_crucible` strictly opt-in:** Never enable or record Crucible capture unless the user explicitly opted in (`ODIN_CRUCIBLE_OPT_IN=1`).
7. **Respect Heimdall boundaries:** Default unprivileged REST v1 calls to `external`, never attempt to spoof `creator:*` observer identities, and never touch protected/sealed paths.
