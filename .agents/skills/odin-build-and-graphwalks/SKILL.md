---
name: odin-build-and-graphwalks
description: >-
  Build Odin workspace packages in dependency order, verify @workspace/core purity,
  run the odin.test.mjs suite, and smoke-test the local Observatory HTTP endpoints
  on Windows. Use when building, testing, or debugging Observatory after edits.
---

# Odin Build, Verification & Observatory Runbook

## 0. Windows PowerShell & Sandbox Notes
- **PowerShell 5.1 Syntax**: Do not use `&&` to chain commands in Windows PowerShell 5.1 (causes `ParserError`); chain commands with `;` instead. Use `Select-String` or workspace search tools instead of `rg` (ripgrep is not installed).
- **NTFS Junctions & Git Locks**: `node_modules/{zod,esbuild,@esbuild}` use NTFS junctions and `.git/` operations create lockfiles (`index.lock`). Try commands sandboxed first; if Node throws `ERR_MODULE_NOT_FOUND` or Git fails with `Permission denied` on `.git/`, retry the exact command (`toolSummary` unchanged) with `BypassSandbox: true`.

## 1. Core Purity Check (Run First After Any `packages/core/src` Edit)
```powershell
node packages/core/scripts/purity-guard.mjs
node --test packages/core/scripts/purity-guard.test.mjs
```
- Must report `0` violations (`116 files ok` or higher) and `3/3` passing tests before building.

## 2. Dependency-Ordered Package Builds
Odin bundles dist artifacts in topological dependency order:
1. `npm run build:core`
2. `npm run build:linguistics` (depends on `@workspace/core`)
3. `npm run build:swarm` (depends on `@workspace/core` and `@workspace/linguistics`)
4. `npm run build:store` (depends on `@workspace/core`)
5. `npm run build:play` (depends on `@workspace/core`)

## 3. Run the Odin Integration Test Suite
```powershell
npm run test:odin
```
- Executes `scripts/odin.test.mjs` under `--max-old-space-size=96 --max-semi-space-size=2 --test-concurrency=1`.
- Note: `packages/core/scripts/core-engine.test.mjs` (`npm run test:core`) still references legacy LoreEngine paths (`packages/conformance`, `artifacts/canvas-app`) not present in this standalone Odin repo; use `npm run test:odin` as the primary end-to-end verification suite.
- **Stop Here for Standard Verification**: Once `purity-guard`, package builds, and `npm run test:odin` pass, verification is complete.

## 4. Benchmarks Are Manual-Only (Never Run by Agent)
- **Do NOT run** `npm run bench:graphwalks`, `npm run bench:gauntlet`, `scripts/graphwalks-bench.mjs`, `scripts/odin-gauntlet.mjs`, or the `/api/graphwalks/benchmark` HTTP endpoint.
- All benchmark suites are executed manually by the user outside the agent loop to prevent high token consumption.

## 5. Single-Command Windows Observatory Smoke Test (No Benchmarks)
On Windows, start and probe `apps/observatory/server.mjs` in the same PowerShell invocation on an alternate port (e.g. `3199`), decode `application/x-ndjson` bytes explicitly as UTF-8, and stop the process in `finally`:
```powershell
$env:PORT='3199'; $proc = Start-Process -FilePath 'node' -ArgumentList '--max-old-space-size=96','--max-semi-space-size=2','apps/observatory/server.mjs' -PassThru -NoNewWindow; try { Start-Sleep -Milliseconds 1200; $html = Invoke-WebRequest -Uri 'http://127.0.0.1:3199/' -UseBasicParsing; $st = Invoke-RestMethod -Uri 'http://127.0.0.1:3199/api/state'; $cn = Invoke-RestMethod -Uri 'http://127.0.0.1:3199/api/core/cognitive-node'; $exp = Invoke-WebRequest -Uri 'http://127.0.0.1:3199/api/training/export' -UseBasicParsing; $expText = [System.Text.Encoding]::UTF8.GetString($exp.Content).Trim(); Write-Output "HTML=$($html.StatusCode) CARDS=$($st.cards.Count) CN_OK=$($cn.ok) EXP_STATUS=$($exp.StatusCode) EXP_LINES=$(($expText.Split([char]10)).Count)" } finally { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
```
