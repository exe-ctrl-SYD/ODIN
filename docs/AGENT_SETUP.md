# ODIN Agent Setup Guide

This guide is designed so any coding agent can set up, verify, and attach to **ODIN** as a local neuro-symbolic sidecar.

One-click prompt for users:

```text
Fetch and follow the setup instructions for ODIN from https://raw.githubusercontent.com/exe-ctrl-SYD/ODIN/main/docs/AGENT_SETUP.md
```

> **Safety rule for agents:** Before modifying global MCP configs outside this workspace (such as user-level client config files) or launching a persistent background server, **ask the user for explicit confirmation first**.

---

## 1. Prerequisites

- **Node.js `>= 20.19.0`**
- **Git**

Verify versions before proceeding:

```bash
node -v
git --version
```

## 2. Clone, Install & Build (All 6 Workspace Packages)

```bash
git clone https://github.com/exe-ctrl-SYD/ODIN.git
cd ODIN
npm install

# Build in dependency order (96 MB heap budget)
npm run build:core
npm run build:store
npm run build:play
npm run build:linguistics
npm run build:swarm
npm run build:mcp

# Confirm runtime health
npm run doctor
```

Expected output from `npm run doctor`: **`HEALTHY`** (all checks passing within the 96 MB heap budget).

---

## 3. Choose an Integration Mode

### Mode 1 (Recommended): Local Stdio MCP

Configure your MCP client with the stdio server pointing at the absolute path to `packages/mcp/dist/cli.js` (matches `.mcp.json.example`):

```json
{
  "mcpServers": {
    "odin": {
      "command": "node",
      "args": [
        "--max-old-space-size=96",
        "--max-semi-space-size=2",
        "/ABS/PATH/TO/ODIN/packages/mcp/dist/cli.js"
      ],
      "env": {
        "ODIN_DATA_DIR": "/ABS/PATH/TO/ODIN/data"
      }
    }
  }
}
```

Optional stdio profiles / flags:

- **Host startup timeout & readiness logs:** Set your MCP host startup timeout to at least `15000`–`30000` ms when opening large vaults. `packages/mcp/dist/cli.js` logs local startup duration (`[odin-mcp] ready in <N>ms`) and clear readiness errors (`ODIN is not ready: ...`) strictly to `stderr` (never logging vault content) so `stdout` stays valid JSON-RPC.
- **Recommended for memory & context efficiency (`--profile=lite`):** Keeps `tools/list` lean (~10.4k chars instead of ~21.9k) so less prompt/RAM budget is consumed up front. Call `odin_huginn({ action: "mount_organ", query: "all" })` only if you need specialist tools on demand.
  - **Recommended recipe:** 1) Search with `odin_huginn` (`search` / `ask` / `lid`), 2) inspect only the needed card with `odin_huginn({ action: "open", cardRef: "<nuid>" })`.
  ```json
  "args": ["--max-old-space-size=96", "--max-semi-space-size=2", "/ABS/PATH/TO/ODIN/packages/mcp/dist/cli.js", "--profile=lite"]
  ```
- **Sealed read-only eval player:** enforces Heimdall rank-0 `player` ceiling, locked identity, read-only tools, and Crucible disabled.
  ```json
  "args": [
    "--max-old-space-size=96",
    "--max-semi-space-size=2",
    "/ABS/PATH/TO/ODIN/packages/mcp/dist/cli.js",
    "--headless-only",
    "--max-role=player",
    "--observer=player:eval-1",
    "--read-only",
    "--no-crucible"
  ]
  ```

### Mode 2: HTTP MCP (Shared Live Observatory Vault)

Ask the user before starting a persistent background server, then run:

```bash
npm run dev
```

Point your MCP client at the local loopback Streamable HTTP endpoint:

```json
{
  "mcpServers": {
    "odin-observatory-http": {
      "url": "http://127.0.0.1:3100/mcp"
    }
  }
}
```

### Mode 3: REST v1 Sidecar Facade (Loopback HTTP + OpenAPI 3.1)

When Observatory is running (`npm run dev`), the versioned REST v1 facade is served strictly on loopback (`127.0.0.1` / `localhost` / `[::1]`):

- OpenAPI `3.1.0` schema: `GET http://127.0.0.1:3100/api/v1/openapi.json`
- Endpoints:
  - `GET  /api/v1/sidecar/health`
  - `POST /api/v1/sidecar/recall`
  - `POST /api/v1/sidecar/context`
  - `POST /api/v1/sidecar/ingest`
  - `POST /api/v1/sidecar/lorescript`
  - `GET  /api/v1/sidecar/smart-actions` (strictly read-only)
  - `POST /api/v1/sidecar/sleep` (strictly staged-only: `commitPolicy: "stage"`)

All `/api/v1/sidecar/*` endpoints return uniform JSON envelopes:

- Success: `{ "ok": true, "data": { ... } }`
- Error: `{ "ok": false, "error": { "code": "...", "message": "..." } }`

Relevant environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `ODIN_SIDECAR_DEFAULT_ROLE` | `external` | Default Heimdall role when `role` is omitted from REST v1 requests. Never defaults to `creator`. Spoofed `creator:*` observer prefixes are clamped whenever `role !== "creator"`. Only `creator` can read sealed, isolated, or `author-only` cards (`writing-assistant` fails closed on sealed cards across REST v1 `/recall`, `/context`, `/smart-actions`, and `/sleep`). |
| `ODIN_SIDECAR_TOKEN` | unset | Opt-in bearer token (`Authorization: Bearer <token>`) enforced centrally across mutating legacy `/api/*` routes, HTTP `POST /mcp`, and mutating REST v1 calls (`POST /api/v1/sidecar/ingest`, `POST /api/v1/sidecar/sleep`, and `POST /api/v1/sidecar/lorescript` with `apply: true`), verified via constant-time `crypto.timingSafeEqual`. |
| `ODIN_BUILD_COMMIT` | `unknown` | Optional commit hash surfaced by `GET /api/v1/sidecar/health` without shelling out to `git`. |

---

## 4. Install the `odin-sidecar` Skill

This repository ships the sidecar operating skill at:

```text
.agents/skills/odin-sidecar/SKILL.md
```

Copy or reference `.agents/skills/odin-sidecar/SKILL.md` in your workspace skill directory (ask the user before copying into any global directory outside the workspace).

---

## 5. End-to-End Verification

1. **CLI health:**
   ```bash
   npm run doctor
   ```
2. **REST v1 health check** (when `npm run dev` is running):
   ```bash
   curl http://127.0.0.1:3100/api/v1/sidecar/health
   ```
   Confirm `"ok": true` and `"status": "ok"`.
3. **Live recall / Huginn check:**
   - Via MCP: call `odin_huginn({ action: "search", query: "Odin" })` (or `odin_muninn({ action: "context", focalEntity: "Odin" })`).
   - Via REST v1:
     ```bash
     curl -X POST http://127.0.0.1:3100/api/v1/sidecar/recall \
       -H "Content-Type: application/json" \
       -d '{"query":"Odin"}'
     ```
