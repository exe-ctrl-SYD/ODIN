---
name: odin-build-and-graphwalks
description: >-
  Build Odin workspace packages in dependency order, verify @workspace/core purity,
  run the odin.test.mjs suite, execute multi-scale GraphWalks NCCLM benchmarks, and
  smoke-test the local Observatory HTTP endpoints on Windows. Use when building,
  testing, benchmarking GraphWalks, or debugging Observatory after edits.
---

# Odin Build, GraphWalks Benchmark & Observatory Runbook

## 1. Core Purity Check (Run First After Any `packages/core/src` Edit)
```powershell
node packages/core/scripts/purity-guard.mjs
node --test packages/core/scripts/purity-guard.test.mjs
```
- Must report `0` violations (`95 files ok` or higher) and `3/3` passing tests before building.

## 2. Dependency-Ordered Package Builds
Odin bundles dist artifacts in topological dependency order:
1. `npm run build:core`
2. `npm run build:linguistics` (depends on `@workspace/core`)
3. `npm run build:swarm` (depends on `@workspace/core` and `@workspace/linguistics`)
4. `npm run build:store` (depends on `@workspace/core`)
5. `npm run build:play` (depends on `@workspace/core`)

> **Windows NTFS Junction Note:** In this workspace, `node_modules/zod`, `node_modules/esbuild`, and `node_modules/@esbuild` are NTFS junctions pointing to `..\LoreEngine\node_modules\`. Run commands sandboxed first; if Node throws `ERR_MODULE_NOT_FOUND` for `zod` or `esbuild`, retry the exact same command (`toolSummary` unchanged) with `BypassSandbox: true`.

## 3. Run the Odin Integration Test Suite
```powershell
npm run test:odin
```
- Executes `scripts/odin.test.mjs` under `--max-old-space-size=96 --max-semi-space-size=2 --test-concurrency=1`.
- Note: `packages/core/scripts/core-engine.test.mjs` (`npm run test:core`) still references legacy LoreEngine paths (`packages/conformance`, `artifacts/canvas-app`) not present in this standalone Odin repo; use `npm run test:odin` as the primary end-to-end verification suite.

## 4. Run the GraphWalks Multi-Scale Benchmark
- **Default synthetic suite (8k, 32k, 128k, 256k tokens with few-shot decoy isolation):**
  ```powershell
  npm run bench:graphwalks
  ```
- **Evaluate a local `openai/graphwalks` dataset or live tiny loopback LM + export SFT JSONL:**
  ```powershell
  npm run bench:graphwalks -- --dataset path/to/graphwalks.jsonl --limit 50 --loopback http://127.0.0.1:11434/api/generate --model qwen2.5:0.5b --api-format ollama --export-jsonl data/graphwalks-sft.jsonl
  ```
  (`--api-format openai-compat` is also supported for `/v1/chat/completions` endpoints.)

## 5. Single-Command Windows Observatory Smoke Test
On Windows, start and probe `apps/observatory/server.mjs` in the same PowerShell invocation on an alternate port (e.g. `3199`), decode `application/x-ndjson` bytes explicitly as UTF-8, and stop the process in `finally`:
```powershell
$env:PORT='3199'; $proc = Start-Process -FilePath 'node' -ArgumentList '--max-old-space-size=96','--max-semi-space-size=2','apps/observatory/server.mjs' -PassThru -NoNewWindow; try { Start-Sleep -Milliseconds 1200; $html = Invoke-WebRequest -Uri 'http://127.0.0.1:3199/' -UseBasicParsing; $st = Invoke-RestMethod -Uri 'http://127.0.0.1:3199/api/state'; $gw = Invoke-RestMethod -Uri 'http://127.0.0.1:3199/api/graphwalks/run' -Method Post -ContentType 'application/json' -Body '{"samplePreset":"bfs-16k"}'; $bm = Invoke-RestMethod -Uri 'http://127.0.0.1:3199/api/graphwalks/benchmark' -Method Post -ContentType 'application/json' -Body '{"maxScale":"128k"}'; $exp = Invoke-WebRequest -Uri 'http://127.0.0.1:3199/api/training/export' -UseBasicParsing; $expText = [System.Text.Encoding]::UTF8.GetString($exp.Content).Trim(); Write-Output "HTML=$($html.StatusCode) CARDS=$($st.cards.Count) GW_F1=$($gw.result.evaluation.f1) BM_F1=$($bm.benchmark.macroF1) EXP_STATUS=$($exp.StatusCode) EXP_LINES=$(($expText.Split([char]10)).Count)" } finally { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
```
