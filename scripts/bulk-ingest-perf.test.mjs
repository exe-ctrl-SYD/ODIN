// @target: /scripts/bulk-ingest-perf.test.mjs [new file] | @lang: javascript | @theory: Deferred Bulk Ingest & 96 MB Heap Streaming Persistence
// @intent: Regression test proving PR 0 eliminates O(N^2) per-file save/reindex amplification, keeps 1,050-file bulk ingest near-linear under 96 MB heap, streams evicted HelheimPager cold rows without RAM reload, extends discoverDefaultIncludeRoots safely, and preserves single-call saves, tools/list ceilings, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { resetDefaultYggdrasilLexicon } from '../packages/core/dist/index.js';
import {
  appendVaultWalDelta,
  forEachJsonlLineChunked,
  indexRepositoryWithVor,
  loadWorldVaultFromDisk,
  OdrerirBlobStore,
  saveWorldVaultToDisk,
  VaultDeltaOverlay,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function writeFixture(root, relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('PR0 #1: 1,050-file bulk ingest is near-linear, bounded under 96 MB heap, and persists losslessly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr0-bulk-'));
  try {
    const childCode = `
      import fs from 'node:fs';
      import path from 'node:path';
      import { createHeadlessOdinSession, createOdinMcpServer } from './packages/mcp/dist/index.js';

      const dataRootDir = process.argv[1];
      const session = createHeadlessOdinSession({
        dataRootDir,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const mcp = createOdinMcpServer(session);

      let peakHeapBytes = process.memoryUsage().heapUsed;
      const trackHeap = () => {
        const h = process.memoryUsage().heapUsed;
        if (h > peakHeapBytes) peakHeapBytes = h;
      };

      session.beginBulkIngest({ chunkSize: 250 });
      const totalFiles = 1050;
      let t0 = performance.now();
      let tHalf = 0;
      for (let i = 0; i < totalFiles; i += 1) {
        if (i === 500) tHalf = performance.now() - t0;
        const prose = [
          '// @intent: Synthetic module ' + i + ' for bulk ingest linearity check.',
          'export function computeMetric' + i + '(input: number): number {',
          '  return input + ' + i + ';',
          '}',
          'export const TAG_' + i + ' = "synthetic_' + 'x'.repeat(540) + '_' + i + '";',
        ].join('\\n');
        const res = await mcp.router.handleMessage({
          jsonrpc: '2.0',
          id: i + 1,
          method: 'tools/call',
          params: {
            name: 'odin_yggdrasil',
            arguments: {
              action: 'ingest',
              sourceTitle: 'src/mod_' + i + '.ts',
              contentMode: 'code',
              prose,
            },
          },
        });
        if (res?.result?.isError) {
          throw new Error('ingest failed at ' + i + ': ' + JSON.stringify(res.result));
        }
        if (i % 50 === 0) trackHeap();
      }
      const tSecondHalfStart = t0 + tHalf;
      const tSecondHalf = performance.now() - tSecondHalfStart;
      const flushInfo = session.endBulkIngest({ flush: true });
      trackHeap();

      const totalCardsInRam = session.getWorld().cards.size;
      const coldCards = session.getHelheimPager().getColdCardCount();
      const totalCards = totalCardsInRam + coldCards;
      const vaultPath = session.getWorkspacePaths().vaultPath;
      const blobPath = path.join(session.getWorkspacePaths().dir, 'odin-card-bodies.blobs.jsonl');
      session.close();

      const reopened = createHeadlessOdinSession({
        dataRootDir,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: true, profile: 'full', crucibleOptOut: true },
      });
      const reopenedMcp = createOdinMcpServer(reopened);
      const reopenedCards = reopened.getWorld().cards.size;
      const searchRes = await reopenedMcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 9999,
        method: 'tools/call',
        params: {
          name: 'odin_huginn',
          arguments: { action: 'search', query: 'computeMetric999', limit: 5 },
        },
      });
      const searchHits = searchRes?.result?.structuredContent?.lids?.length ?? 0;
      reopened.close();

      console.log(JSON.stringify({
        ok: true,
        flushInfo,
        totalCardsInRam,
        coldCards,
        totalCards,
        reopenedCards,
        searchHits,
        tFirstHalfMs: Math.round(tHalf),
        tSecondHalfMs: Math.round(tSecondHalf),
        peakHeapMb: Math.round((peakHeapBytes / (1024 * 1024)) * 10) / 10,
        vaultExists: fs.existsSync(vaultPath),
        blobExists: fs.existsSync(blobPath),
      }));
    `;
    const out = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', childCode, tmpDir],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 120000 },
    );
    const stats = JSON.parse(out.trim().split('\n').at(-1));
    assert.equal(stats.ok, true);
    assert.equal(stats.vaultExists, true);
    assert.equal(stats.blobExists, true);
    assert.equal(stats.flushInfo.flushed, true);
    assert.equal(stats.flushInfo.pendingOps, 1050);
    assert.ok(stats.totalCards >= 2000, `expected >= 2000 total cards, got ${stats.totalCards}`);
    assert.equal(stats.reopenedCards, stats.totalCards, 'reopened vault must preserve all cards');
    assert.ok(stats.searchHits > 0, 'reopened search must find ingested symbol');
    assert.ok(stats.peakHeapMb < 90, `expected peakHeapMb < 90 MB under 96 MB cap, got ${stats.peakHeapMb} MB`);
    const maxSecondHalf = Math.max(stats.tFirstHalfMs * 3.0, stats.tFirstHalfMs + 1500);
    assert.ok(
      stats.tSecondHalfMs <= maxSecondHalf,
      `expected near-linear runtime (firstHalf=${stats.tFirstHalfMs}ms, secondHalf=${stats.tSecondHalfMs}ms, limit=${maxSecondHalf}ms)`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR0 #2: HelheimPager streaming save preserves cold evicted cards without reloading them, and BlobStore LRU stays byte-bounded', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr0-cold-'));
  try {
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    const engine = session.getEngine();
    const worldId = session.getWorldId();

    // Seed 35 cards so eviction moves low-salience cards to Helheim disk JSONL
    const seededNuids = [];
    for (let i = 0; i < 35; i += 1) {
      const nuid = `ODIN-CPT-COLD_${i}`;
      seededNuids.push(nuid);
      engine.commands.card.create({
        worldId,
        actor: 'test',
        batchId: 'seed',
        card: {
          id: nuid,
          nuid,
          title: `Cold Candidate ${i}`,
          sig: 'CPT',
          type: 'CPT',
          content: `Body for cold candidate ${i} ${'z'.repeat(120)}`,
          tags: ['cold-test'],
          fields: { summary: `Cold summary ${i}`, salience: 10 + i },
        },
      });
    }
    session.persistVault();

    const pager = session.getHelheimPager();
    const evictRes = pager.evictToHelheim(engine, { maxHotCards: 10 });
    assert.ok(evictRes.evictedCount > 0, `expected evictedCount > 0, got ${evictRes.evictedCount}`);
    const hotBefore = session.getWorld().cards.size;
    assert.ok(pager.hasColdStubs(), 'expected cold stubs after eviction');

    let streamedCount = 0;
    pager.forEachColdRow(() => {
      streamedCount += 1;
    });
    assert.equal(streamedCount, evictRes.evictedCount, 'forEachColdRow must visit every evicted row');

    // Bulk ingest additional cards while cold stubs live on disk
    session.beginBulkIngest({ chunkSize: 2 });
    for (let i = 0; i < 4; i += 1) {
      const res = await callTool(mcp, i + 1, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: `src/hot_${i}.ts`,
        contentMode: 'code',
        prose: `export function hotFn${i}() { return ${i}; }\n`,
      });
      assert.equal(res.result.isError, undefined);
    }
    session.endBulkIngest({ flush: true });

    // Confirm hot RAM did NOT reload evicted cold cards during streaming save
    assert.ok(
      session.getWorld().cards.size < hotBefore + 35,
      'streaming save must not reload all evicted cold cards into hot world.cards',
    );
    const vaultPath = session.getWorkspacePaths().vaultPath;
    session.close();

    const reloaded = loadWorldVaultFromDisk(vaultPath);
    assert.ok(reloaded, 'expected vault to load');
    const reloadedNuids = new Set(reloaded.cards.map((c) => c.nuid));
    for (const nuid of seededNuids) {
      assert.ok(reloadedNuids.has(nuid), `expected evicted cold card ${nuid} to survive streaming save`);
    }

    // Verify OdrerirBlobStore byte cap & cacheInLru: false
    const blobFile = path.join(tmpDir, 'lru-cap.blobs.jsonl');
    const blob = new OdrerirBlobStore(blobFile, { lruMaxEntries: 128, lruMaxBytes: 32 * 1024 });
    for (let i = 0; i < 40; i += 1) {
      blob.spillIfChanged(`B_${i}`, 'a'.repeat(1024));
    }
    assert.ok(blob.getStats().lruBytes <= 32 * 1024, `LRU exceeded byte cap: ${blob.getStats().lruBytes}`);
    const beforeSkip = blob.getStats().lruSize;
    blob.spillIfChanged('B_NO_CACHE', 'b'.repeat(2048), { cacheInLru: false });
    assert.equal(blob.getStats().lruSize, beforeSkip, 'cacheInLru:false must not add to LRU');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR0 #3: discoverDefaultIncludeRoots finds non-standard source roots and skips secrets/.env', () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr0-roots-'));
  try {
    writeFixture(repoDir, 'web-console/src/App.tsx', 'export function App() { return null; }\n');
    writeFixture(repoDir, 'cmd/cli/main.ts', 'export function main() { return 0; }\n');
    writeFixture(repoDir, 'internal/core/mod.ts', 'export const INTERNAL = 1;\n');
    writeFixture(repoDir, 'pkg/util/helper.ts', 'export function helper() { return 2; }\n');
    writeFixture(repoDir, 'bot/index.js', 'export const bot = true;\n');
    writeFixture(repoDir, 'custom-worker/run.ts', 'export function runWorker() { return 3; }\n');
    writeFixture(repoDir, '.env', 'SECRET_KEY=never_index\n');
    writeFixture(repoDir, '.env.local', 'LOCAL_SECRET=never_index\n');
    writeFixture(repoDir, 'secrets/leak.ts', 'export const LEAK = "never";\n');
    writeFixture(repoDir, 'credentials/key.js', 'export const KEY = "never";\n');
    writeFixture(repoDir, 'node_modules/x/index.js', 'module.exports = {};\n');

    const res = indexRepositoryWithVor({ repoRoot: repoDir });
    const files = res.files.map((f) => f.relPath).sort();
    for (const expected of [
      'bot/index.js',
      'cmd/cli/main.ts',
      'custom-worker/run.ts',
      'internal/core/mod.ts',
      'pkg/util/helper.ts',
      'web-console/src/App.tsx',
    ]) {
      assert.ok(files.includes(expected), `expected ${expected} to be discovered, got ${JSON.stringify(files)}`);
    }
    for (const forbidden of ['.env', '.env.local', 'secrets/leak.ts', 'credentials/key.js', 'node_modules/x/index.js']) {
      assert.equal(files.includes(forbidden), false, `forbidden path ${forbidden} must not be indexed`);
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});

test('PR0 #4: single-call save unchanged, PR #22 tools/list ceilings intact, and dual-locale root discovery byte parity', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr0-parity-'));
  try {
    // 1. Single-call ingest persists immediately without beginBulkIngest
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    const res = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'src/single.ts',
      contentMode: 'code',
      prose: 'export function singleCallFn() { return 42; }\n',
    });
    assert.equal(res.result.isError, undefined);
    assert.ok(fs.existsSync(session.getWorkspacePaths().vaultPath), 'single-call ingest must persist immediately');
    session.close();

    // 2. PR #22 tools/list ceilings unchanged
    for (const [profile, readOnly, ceiling] of [
      ['full', false, 22500],
      ['lite', false, 10800],
      ['lite', true, 5800],
    ]) {
      const s = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly, profile, crucibleOptOut: true },
      });
      const m = createOdinMcpServer(s);
      const list = await m.router.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const chars = JSON.stringify(list.result.tools).length;
      s.close();
      assert.ok(chars <= ceiling, `${profile} readOnly=${readOnly} tools/list chars=${chars} > ${ceiling}`);
    }

    // 3. Dual-locale byte parity on discoverDefaultIncludeRoots (Turkish I / dotted i sensitivity)
    const repoDir = path.join(tmpDir, 'locale-repo');
    writeFixture(repoDir, 'Internal/Items/index.ts', 'export const ITEM = 1;\n');
    writeFixture(repoDir, 'Web-Console/src/Info.ts', 'export const INFO = 2;\n');
    writeFixture(repoDir, 'secrets/Ignore.ts', 'export const IGNORE = 3;\n');
    const probe = `
      import { indexRepositoryWithVor } from './packages/core-store-json/dist/index.js';
      const r = indexRepositoryWithVor({ repoRoot: process.argv[1] });
      console.log(JSON.stringify(r.files.map((f) => f.relPath)));
    `;
    const outC = execFileSync(process.execPath, ['--input-type=module', '-e', probe, repoDir], {
      cwd: REPO_ROOT,
      env: { ...process.env, LC_ALL: 'C' },
      encoding: 'utf8',
    });
    const outTr = execFileSync(process.execPath, ['--input-type=module', '-e', probe, repoDir], {
      cwd: REPO_ROOT,
      env: { ...process.env, LC_ALL: 'tr_TR.UTF-8' },
      encoding: 'utf8',
    });
    assert.equal(outTr, outC, 'discoverDefaultIncludeRoots output must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR1 #1: deferSave schema, mid-batch semantic_search, bulk_begin/bulk_end 300-file MCP ingest under 96 MB', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr1-300-'));
  try {
    // 1. deferSave: true without bulk_begin activates bulk caches, skips per-call rewrite, and mid-batch semantic_search finds pending cards
    {
      const session = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        workspaceId: 'defer-check',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const mcp = createOdinMcpServer(session);
      const vaultPath = session.getWorkspacePaths().vaultPath;

      for (let i = 0; i < 5; i += 1) {
        const res = await callTool(mcp, i + 1, 'odin_yggdrasil', {
          action: 'ingest',
          sourceTitle: `src/def_${i}.ts`,
          contentMode: 'code',
          deferSave: true,
          prose: `export function computeDeferred${i}(x: number): number { return x + ${i}; }\n`,
        });
        assert.equal(res.result.isError, undefined);
      }
      assert.equal(session.isBulkIngestActive(), true, 'deferSave: true must activate bulk mode');
      assert.equal(fs.existsSync(vaultPath), false, 'deferred calls below chunkSize must not rewrite vault per call');

      // Mid-batch semantic_search must flush/rebuild index and still keep batch active
      const midSearch = await callTool(mcp, 100, 'odin_yggdrasil', {
        action: 'semantic_search',
        query: 'computeDeferred4',
        topK: 5,
      });
      assert.ok((midSearch.result.structuredContent?.hits?.length ?? 0) >= 1, 'mid-batch semantic_search must find pending cards');
      assert.equal(session.isBulkIngestActive(), true, 'mid-batch semantic_search must keep batch open');

      const endRes = await callTool(mcp, 101, 'odin_yggdrasil', { action: 'bulk_end' });
      assert.equal(endRes.result.structuredContent?.ok, true);
      assert.equal(endRes.result.structuredContent?.flushed, true);
      assert.ok(fs.existsSync(vaultPath), 'bulk_end must persist deferred cards');
      session.close();
    }

    // 2. 300 synthetic files via bulk_begin -> ingest -> bulk_end in 96 MB subprocess
    const childCode = `
      import { createHeadlessOdinSession, createOdinMcpServer } from './packages/mcp/dist/index.js';
      const dataRootDir = process.argv[1];
      const session = createHeadlessOdinSession({
        dataRootDir,
        workspaceId: 'bulk-300',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const mcp = createOdinMcpServer(session);
      const t0 = performance.now();
      const beginRes = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'odin_yggdrasil', arguments: { action: 'bulk_begin' } } });
      if (!beginRes?.result?.structuredContent?.ok) throw new Error('bulk_begin failed');
      for (let i = 0; i < 300; i += 1) {
        const res = await mcp.router.handleMessage({
          jsonrpc: '2.0',
          id: i + 2,
          method: 'tools/call',
          params: {
            name: 'odin_yggdrasil',
            arguments: {
              action: 'ingest',
              sourceTitle: 'src/b300_' + i + '.ts',
              contentMode: 'code',
              prose: 'export function fn300_' + i + '(n: number): number { return n + ' + i + '; }\\n',
            },
          },
        });
        if (res?.result?.isError) throw new Error('ingest 300 failed at ' + i);
      }
      const endRes = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 999, method: 'tools/call', params: { name: 'odin_yggdrasil', arguments: { action: 'bulk_end' } } });
      const elapsedMs = Math.round(performance.now() - t0);
      const heapMb = Math.round(process.memoryUsage().heapUsed / 104857.6) / 10;
      const cardsInRam = session.getWorld().cards.size;
      session.close();
      console.log(JSON.stringify({ flushed: endRes?.result?.structuredContent?.flushed, pendingOps: endRes?.result?.structuredContent?.pendingOps, elapsedMs, heapMb, cardsInRam }));
    `;
    const out = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', childCode, tmpDir],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    const parsed = JSON.parse(out.trim().split(/\r?\n/).pop());
    assert.equal(parsed.flushed, true);
    assert.equal(parsed.pendingOps, 300);
    assert.ok(parsed.cardsInRam >= 300);
    assert.ok(parsed.heapMb < 96);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR1 #2: 1,200 synthetic files via odin_yggdrasil bulk_begin/bulk_end finish under 60s at 96 MB / 2 MB cap and survive reopen', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr1-1200-'));
  try {
    const childCode = `
      import { createHeadlessOdinSession, createOdinMcpServer } from './packages/mcp/dist/index.js';
      const dataRootDir = process.argv[1];
      const session = createHeadlessOdinSession({
        dataRootDir,
        workspaceId: 'bulk-1200',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const mcp = createOdinMcpServer(session);
      const t0 = performance.now();
      let peakHeapMb = 0;
      await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'odin_yggdrasil', arguments: { action: 'bulk_begin' } } });
      for (let i = 0; i < 1200; i += 1) {
        const res = await mcp.router.handleMessage({
          jsonrpc: '2.0',
          id: i + 2,
          method: 'tools/call',
          params: {
            name: 'odin_yggdrasil',
            arguments: {
              action: 'ingest',
              sourceTitle: 'src/m1200_' + i + '.ts',
              contentMode: 'code',
              prose: 'export function fn1200_' + i + '(n: number): number { return n + ' + i + '; }\\nexport const PAYLOAD_' + i + ' = "' + 'p'.repeat(420) + '";\\n',
            },
          },
        });
        if (res?.result?.isError) throw new Error('ingest 1200 failed at ' + i);
        if (i % 100 === 0) {
          const mb = process.memoryUsage().heapUsed / (1024 * 1024);
          if (mb > peakHeapMb) peakHeapMb = mb;
        }
      }
      const endRes = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 5000, method: 'tools/call', params: { name: 'odin_yggdrasil', arguments: { action: 'bulk_end' } } });
      const mbEnd = process.memoryUsage().heapUsed / (1024 * 1024);
      if (mbEnd > peakHeapMb) peakHeapMb = mbEnd;
      const elapsedMs = Math.round(performance.now() - t0);
      const totalCards = session.getWorld().cards.size;
      const coldCount = session.getHelheimPager()?.getColdCardCount?.() ?? 0;
      session.close();

      // Reopen and verify survival (including cold cards via lookup)
      const reopened = createHeadlessOdinSession({
        dataRootDir,
        workspaceId: 'bulk-1200',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: true, profile: 'full', crucibleOptOut: true },
      });
      const hit0 = reopened.findVisibleCardByRef('src/m1200_0.ts', 'creator:test', 'creator');
      const hitLast = reopened.findVisibleCardByRef('src/m1200_1199.ts', 'creator:test', 'creator');
      reopened.close();
      console.log(JSON.stringify({
        flushed: endRes?.result?.structuredContent?.flushed,
        pendingOps: endRes?.result?.structuredContent?.pendingOps,
        elapsedMs,
        peakHeapMb: Math.round(peakHeapMb * 10) / 10,
        totalCards,
        coldCount,
        foundFirst: Boolean(hit0),
        foundLast: Boolean(hitLast),
      }));
    `;
    const out = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', childCode, tmpDir],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    const parsed = JSON.parse(out.trim().split(/\r?\n/).pop());
    assert.equal(parsed.flushed, true);
    assert.equal(parsed.pendingOps, 1200);
    assert.ok(parsed.elapsedMs < 60000, `1,200-file bulk ingest took ${parsed.elapsedMs}ms (>= 60,000ms)`);
    assert.ok(parsed.peakHeapMb < 96, `peak heap ${parsed.peakHeapMb}MB >= 96MB`);
    assert.equal(parsed.foundFirst, true, 'first ingested card must survive reopen (including cold paging)');
    assert.equal(parsed.foundLast, true, 'last ingested card must survive reopen');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR1 #3: flush on close, switchWorkspace, stdin close, auto-batch idle, and read-only guard', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr1-hooks-'));
  try {
    // 1. Read-only session rejects bulk_begin/bulk_end and never writes on deferSave
    {
      const ro = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        workspaceId: 'ro-ws',
        skipLockfile: true,
        security: { maxRole: 'external', readOnly: true, profile: 'full', crucibleOptOut: true },
      });
      const roMcp = createOdinMcpServer(ro);
      const b = await callTool(roMcp, 1, 'odin_yggdrasil', { action: 'bulk_begin' });
      assert.ok(Boolean(b.error) || b.result?.isError === true);
      const e = await callTool(roMcp, 2, 'odin_yggdrasil', { action: 'bulk_end' });
      assert.ok(Boolean(e.error) || e.result?.isError === true);
      await callTool(roMcp, 3, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/ro.ts',
        deferSave: true,
        prose: 'export const RO = 1;\n',
      });
      assert.equal(ro.isBulkIngestActive(), false);
      assert.equal(fs.existsSync(ro.getWorkspacePaths().vaultPath), false);
      ro.close();
    }

    // 2. switchWorkspace flushes pending writes to original workspace BEFORE switching
    {
      const sw = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        workspaceId: 'ws-orig',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const swMcp = createOdinMcpServer(sw);
      const origVaultPath = sw.getWorkspacePaths().vaultPath;
      await callTool(swMcp, 1, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/sw_pending.ts',
        contentMode: 'code',
        deferSave: true,
        prose: 'export function swPendingFn() { return 7; }\n',
      });
      assert.equal(fs.existsSync(origVaultPath), false);
      sw.switchWorkspace('ws-next');
      assert.ok(fs.existsSync(origVaultPath), 'switchWorkspace must flush pending writes to original workspace');
      const loadedOrig = loadWorldVaultFromDisk(origVaultPath);
      assert.ok(loadedOrig.cards.some((c) => c.fields?.file_path === 'src/sw_pending.ts' || c.title === 'src/sw_pending.ts'));
      sw.close();
    }

    // 3. close() flushes pending deferred writes once cleanly
    {
      const cl = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        workspaceId: 'ws-close',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const clMcp = createOdinMcpServer(cl);
      const clVaultPath = cl.getWorkspacePaths().vaultPath;
      await callTool(clMcp, 1, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/on_close.ts',
        contentMode: 'code',
        deferSave: true,
        prose: 'export function onCloseFn() { return 9; }\n',
      });
      assert.equal(fs.existsSync(clVaultPath), false);
      cl.close();
      assert.ok(fs.existsSync(clVaultPath), 'close() must flush pending deferred writes');
    }

    // 4. Auto-batch idle flush after rapid default calls
    {
      const ab = createHeadlessOdinSession({
        dataRootDir: tmpDir,
        workspaceId: 'ws-autobatch',
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
      });
      const abMcp = createOdinMcpServer(ab);
      await callTool(abMcp, 1, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/ab_1.ts',
        contentMode: 'code',
        prose: 'export function ab1() { return 1; }\n',
      });
      await callTool(abMcp, 2, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/ab_2.ts',
        contentMode: 'code',
        prose: 'export function ab2() { return 2; }\n',
      });
      assert.equal(ab.isBulkIngestActive(), true, 'closely-spaced default calls should auto-batch');
      await new Promise((r) => setTimeout(r, 1500));
      assert.equal(ab.isBulkIngestActive(), false, 'idle timer should auto-flush and close auto-batch');
      const v = loadWorldVaultFromDisk(ab.getWorkspacePaths().vaultPath);
      assert.ok(v.cards.some((c) => c.title === 'src/ab_2.ts' || c.fields?.file_path === 'src/ab_2.ts'));
      ab.close();
    }

    // 5. Stdio CLI stdin-close flushes pending deferred writes
    {
      const cliInput = [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'odin_yggdrasil', arguments: { action: 'ingest', sourceTitle: 'src/stdin_close.ts', contentMode: 'code', deferSave: true, prose: 'export function stdinCloseFn() { return 11; }\n' } } }),
      ].join('\n') + '\n';
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', 'packages/mcp/dist/cli.js', '--data-dir', tmpDir, '--workspace', 'ws-stdin', '--profile', 'full'],
        { cwd: REPO_ROOT, input: cliInput, encoding: 'utf8' },
      );
      const stdinVault = loadWorldVaultFromDisk(path.join(tmpDir, 'workspaces', 'ws-stdin', 'vault.json'));
      assert.ok(stdinVault && stdinVault.cards.some((c) => c.title === 'src/stdin_close.ts' || c.fields?.file_path === 'src/stdin_close.ts'), 'stdin close must flush deferred writes');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR5_8 #1: intermediate bulk checkpoints append vault_checkpoint records to workspace WAL without rewriting base vault, replay on load, and compact on endBulkIngest', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr58-wal-'));
  try {
    // 1. Seed initial base vault
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp = createOdinMcpServer(session);
    await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'src/base.ts',
      contentMode: 'code',
      prose: 'export function baseFn() { return 1; }\n',
    });
    const wsPaths = session.getWorkspacePaths();
    const vaultPath = wsPaths.vaultPath;
    const walPath = wsPaths.walPath;
    const legacyDeltaPath = `${vaultPath}.delta.jsonl`;
    assert.equal(fs.existsSync(vaultPath), true);
    assert.equal(fs.existsSync(legacyDeltaPath), false, 'Must not create legacy .delta.jsonl');
    const baseMtimeBefore = fs.statSync(vaultPath).mtimeMs;

    // 2. Bulk ingest with chunkSize=20 over 35 files -> triggers intermediate WAL checkpoint without rewriting base vault
    session.beginBulkIngest({ chunkSize: 20 });
    for (let i = 0; i < 35; i += 1) {
      await callTool(mcp, 10 + i, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: `src/inc_${i}.ts`,
        contentMode: 'code',
        deferSave: true,
        prose: `export function incFn${i}() { return ${i}; }\n`,
      });
    }
    assert.equal(fs.existsSync(legacyDeltaPath), false, 'Intermediate checkpoint must NOT create legacy .delta.jsonl');
    assert.equal(fs.existsSync(walPath), true, 'Intermediate checkpoint must append to workspace WAL');
    let checkpointLines = 0;
    forEachJsonlLineChunked(walPath, (line) => {
      const rec = JSON.parse(line);
      if (rec.type === 'vault_checkpoint') checkpointLines += 1;
    });
    assert.ok(checkpointLines > 0, 'Workspace WAL must contain type: vault_checkpoint entries');
    assert.equal(fs.statSync(vaultPath).mtimeMs, baseMtimeBefore, 'Base vault must NOT be rewritten during intermediate WAL checkpoint');

    // 3. loadWorldVaultFromDisk must replay base + WAL checkpoints losslessly
    const replayed = loadWorldVaultFromDisk(vaultPath);
    assert.ok(replayed.cards.some((c) => c.title === 'src/inc_0.ts' || c.fields?.file_path === 'src/inc_0.ts'));

    // 4. endBulkIngest compacts vault_checkpoint records into base vault and removes them from WAL
    session.endBulkIngest();
    assert.equal(fs.existsSync(legacyDeltaPath), false);
    let remainingCheckpoints = 0;
    if (fs.existsSync(walPath)) {
      forEachJsonlLineChunked(walPath, (line) => {
        const rec = JSON.parse(line);
        if (rec.type === 'vault_checkpoint') remainingCheckpoints += 1;
      });
    }
    assert.equal(remainingCheckpoints, 0, 'Full flush/compaction must remove vault_checkpoint lines from WAL');
    const compacted = loadWorldVaultFromDisk(vaultPath);
    assert.ok(compacted.cards.some((c) => c.title === 'src/inc_34.ts' || c.fields?.file_path === 'src/inc_34.ts'));
    session.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR5_8 #1b: crash-simulated WAL checkpoint replay matches full-flush run and keeps ROM overlay isolated from checkpoints and changes_spill', async () => {
  const dirCrash = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr58-crash-'));
  const dirFull = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr58-full-'));
  try {
    const buildFixture = (i) => {
      const lines = [`import { dep_${i} } from './dep_${i % 10}';`];
      for (let j = 0; j < 4; j += 1) {
        lines.push(`export function fn_${i}_${j}(arg_${j}: string): string { return "val_${i}_${j}_" + arg_${j}; }`);
      }
      return lines.join('\n');
    };

    const run = async (dir, crashBeforeFlush) => {
      const s = createHeadlessOdinSession({ dataRootDir: dir, skipLockfile: true });
      const m = createOdinMcpServer(s);
      await callTool(m, 1, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: 'src/seed.ts',
        contentMode: 'code',
        prose: 'export function seedFn() { return 0; }\n',
      });
      const ws = s.getWorkspacePaths();
      const baseMtime = fs.statSync(ws.vaultPath).mtimeMs;
      s.beginBulkIngest({ chunkSize: 10 });
      for (let i = 0; i < 30; i += 1) {
        const res = await callTool(m, 10 + i, 'odin_yggdrasil', {
          action: 'ingest',
          title: `src/crash_mod_${i}.ts`,
          prose: buildFixture(i),
          contentMode: 'code',
        });
        assert.equal(res.error, undefined);
      }
      const peakHeapMb = process.memoryUsage().heapUsed / (1024 * 1024);
      if (crashBeforeFlush) {
        assert.equal(fs.statSync(ws.vaultPath).mtimeMs, baseMtime, 'Crash-sim base vault mtime must stay unchanged');
        assert.equal(fs.existsSync(ws.walPath), true, 'Crash-sim WAL must exist with checkpoint records');
        // Snapshot vault before calling close() (which would flush pending writes)
        const snap = loadWorldVaultFromDisk(ws.vaultPath, { walPath: ws.walPath });
        return { snap, ws, session: s, peakHeapMb };
      }
      s.endBulkIngest();
      const snap = loadWorldVaultFromDisk(ws.vaultPath, { walPath: ws.walPath });
      s.close();
      return { snap, ws, session: null, peakHeapMb };
    };

    const crash = await run(dirCrash, true);
    const full = await run(dirFull, false);
    try {
      assert.ok(crash.peakHeapMb < 92, `Expected peak heap < 92 MB, got ${crash.peakHeapMb.toFixed(1)} MB`);
      assert.ok(full.peakHeapMb < 92, `Expected peak heap < 92 MB, got ${full.peakHeapMb.toFixed(1)} MB`);

      const normCards = (v) =>
        v.cards
          .filter((c) => c && !c.deleted)
          .map((c) => `${c.title}\0${c.sig}\0${c.content ?? ''}`)
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const normLinks = (v) => {
        const titleByNuid = new Map(v.cards.map((c) => [c.nuid, c.title]));
        return v.links
          .map((l) => `${titleByNuid.get(l.sourceNuid) ?? l.sourceNuid}\0${l.relationshipType}\0${titleByNuid.get(l.targetNuid) ?? l.targetNuid}`)
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      };
      assert.deepEqual(normCards(crash.snap), normCards(full.snap), 'Crash-replayed cards must equal full-flush cards');
      assert.deepEqual(normLinks(crash.snap), normLinks(full.snap), 'Crash-replayed links must equal full-flush links');

      // Coexistence check: ROM overlay records and changes_spill survive checkpoint compaction and do not mix
      const walPath = crash.ws.walPath;
      const romOverlay = new VaultDeltaOverlay({ walPath });
      romOverlay.putCard({
        id: 'ODIN-CPT-ROM1-FE-SYD',
        nuid: 'ODIN-CPT-ROM1-FE-SYD',
        title: 'ROM Overlay Live Card',
        type: 'CPT',
        sig: 'CPT',
        tags: [],
        content: 'Kept isolated from vault_checkpoint and changes_spill.',
        fields: {},
        parentPlaceNuid: null,
        factionId: null,
        version: 1,
        deleted: false,
      });
      appendVaultWalDelta(walPath, {
        type: 'changes_spill',
        count: 1,
        lastSeq: 123,
        records: [{ changeId: 'chg-123', seq: 123 }],
      });
      const replayedOverlay = new VaultDeltaOverlay({ walPath });
      const overlayCounts = replayedOverlay.getDeltaCounts();
      assert.equal(overlayCounts.edits, 1, 'VaultDeltaOverlay must ignore vault_checkpoint and changes_spill lines');
      assert.equal(overlayCounts.tombstones, 0);
      assert.equal(replayedOverlay.getCard('ODIN-CPT-ROM1-FE-SYD')?.title, 'ROM Overlay Live Card');

      // Compacting vault checkpoints via endBulkIngest must preserve ROM put and changes_spill
      crash.session.endBulkIngest();
      let checkpointLeft = 0;
      let changesSpillLeft = 0;
      let sentinelSpillLeft = 0;
      let romOverlayLeft = 0;
      forEachJsonlLineChunked(walPath, (line) => {
        const rec = JSON.parse(line);
        if (rec.type === 'vault_checkpoint') checkpointLeft += 1;
        if (rec.type === 'changes_spill') {
          changesSpillLeft += 1;
          if (rec.lastSeq === 123) sentinelSpillLeft += 1;
        }
        if (rec.type === 'rom_overlay' && rec.op === 'put' && rec.nuid === 'ODIN-CPT-ROM1-FE-SYD') romOverlayLeft += 1;
      });
      assert.equal(checkpointLeft, 0, 'Checkpoint lines must be compacted away');
      assert.ok(changesSpillLeft >= 1, 'changes_spill lines must survive checkpoint compaction');
      assert.equal(sentinelSpillLeft, 1, 'Synthetic changes_spill sentinel must survive checkpoint compaction');
      assert.equal(romOverlayLeft, 1, 'ROM overlay put line must survive checkpoint compaction');
    } finally {
      crash.session?.close();
    }
  } finally {
    fs.rmSync(dirCrash, { recursive: true, force: true });
    fs.rmSync(dirFull, { recursive: true, force: true });
  }
});

test('PR5_8 #1c: legacy .delta.jsonl migrates once into workspace WAL on load, deletes legacy file, and compacts on save', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr58-mig-'));
  try {
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp = createOdinMcpServer(session);
    await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'src/mig_base.ts',
      contentMode: 'code',
      prose: 'export function migBase() { return 1; }\n',
    });
    const ws = session.getWorkspacePaths();
    const world = session.getEngine().store.getWorld('default');
    const baseCard = Array.from(world.cards.values()).find((c) => c.title === 'src/mig_base.ts');
    assert.ok(baseCard);
    session.close();

    const legacyDeltaPath = `${ws.vaultPath}.delta.jsonl`;
    const migCard = {
      id: 'ODIN-CPT-MIG1-FE-SYD',
      nuid: 'ODIN-CPT-MIG1-FE-SYD',
      title: 'Migrated Legacy Card',
      type: 'CPT',
      sig: 'CPT',
      tags: ['migrated'],
      content: 'Came from 655116a .delta.jsonl.',
      fields: {},
      parentPlaceNuid: null,
      factionId: null,
      version: 1,
      deleted: false,
    };
    const migLink = {
      id: 'lnk-mig-1',
      sourceNuid: baseCard.nuid,
      targetNuid: migCard.nuid,
      relationshipType: 'migrated_to',
      direction: 'forward',
      axis: 'semantic',
      weightMilli: 1000,
    };
    fs.writeFileSync(
      legacyDeltaPath,
      [
        JSON.stringify({ op: 'card', card: migCard }),
        JSON.stringify({ op: 'link', link: migLink }),
        JSON.stringify({ op: 'meta', tick: 77 }),
      ].join('\n') + '\n',
      'utf8',
    );

    const loaded1 = loadWorldVaultFromDisk(ws.vaultPath);
    assert.equal(fs.existsSync(legacyDeltaPath), false, 'Legacy .delta.jsonl must be deleted after migration');
    assert.equal(fs.existsSync(ws.walPath), true, 'Migrated entries must live in workspace WAL');
    assert.equal(loaded1.tick, 77);
    assert.ok(loaded1.cards.some((c) => c.nuid === 'ODIN-CPT-MIG1-FE-SYD' && c.title === 'Migrated Legacy Card'));
    assert.ok(loaded1.links.some((l) => l.id === 'lnk-mig-1'));

    let migratedCheckpoints = 0;
    forEachJsonlLineChunked(ws.walPath, (line) => {
      const rec = JSON.parse(line);
      if (rec.type === 'vault_checkpoint') migratedCheckpoints += 1;
    });
    assert.equal(migratedCheckpoints, 3);

    // Reloading again reads from WAL identically
    const loaded2 = loadWorldVaultFromDisk(ws.vaultPath);
    assert.equal(loaded2.tick, 77);
    assert.ok(loaded2.cards.some((c) => c.nuid === 'ODIN-CPT-MIG1-FE-SYD'));
    assert.ok(loaded2.links.some((l) => l.id === 'lnk-mig-1'));

    // Full save compacts the migrated vault_checkpoint records out of WAL
    const reloadedSession = createHeadlessOdinSession({ dataRootDir: tmpDir });
    try {
      saveWorldVaultToDisk(ws.vaultPath, reloadedSession.getEngine().store.getWorld('default'), {
        walPath: ws.walPath,
      });
      let afterSaveCheckpoints = 0;
      if (fs.existsSync(ws.walPath)) {
        forEachJsonlLineChunked(ws.walPath, (line) => {
          const rec = JSON.parse(line);
          if (rec.type === 'vault_checkpoint') afterSaveCheckpoints += 1;
        });
      }
      assert.equal(afterSaveCheckpoints, 0, 'Full save must compact migrated vault_checkpoint rows');
    } finally {
      reloadedSession.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR5_9 #1: incremental semantic index updates only touched cards without clearing untouched entries', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr59-sem-'));
  try {
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp = createOdinMcpServer(session);

    await callTool(mcp, 1, 'odin_yggdrasil', { action: 'bulk_begin' });
    for (let i = 0; i < 40; i += 1) {
      await callTool(mcp, 10 + i, 'odin_yggdrasil', {
        action: 'ingest',
        sourceTitle: `src/existing_${i}.ts`,
        contentMode: 'code',
        deferSave: true,
        prose: `export function existingFn${i}() { return ${i}; }\n`,
      });
    }
    await callTool(mcp, 99, 'odin_yggdrasil', { action: 'bulk_end' });

    const idx = session.getGeriFrekiIndex();
    const initialSize = idx.size;
    assert.ok(initialSize >= 40);

    // Spy on clear() to verify incremental ingest does NOT clear & rebuild all cards
    let clearCalls = 0;
    const origClear = idx.clear.bind(idx);
    idx.clear = () => {
      clearCalls += 1;
      origClear();
    };

    await callTool(mcp, 200, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'src/touched_new.ts',
      contentMode: 'code',
      prose: 'export function astrolabeSignal() { return 777; }\n',
    });
    assert.equal(clearCalls, 0, 'Incremental ingest must NOT clear the entire semantic index');
    assert.ok(idx.size > initialSize, 'Incremental ingest must add new touched card to semantic index');

    const searchRes = await callTool(mcp, 201, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'astrolabeSignal',
      topK: 5,
    });
    assert.ok(searchRes.result.structuredContent.hits.length >= 1, 'semantic_search must find incrementally indexed card');
    session.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PR1 #4: 1,200 realistic-size (2-3 KB) source files page to Helheim cold storage and stay under 96 MB heap cap', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-real1200-'));
  const parityPagedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-real40-paged-'));
  const parityHotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-real40-hot-'));
  try {
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp = createOdinMcpServer(session);

    // Record an explicit idempotencyKey event at seq 1 so it spills to disk during the 1,200-file bulk run
    const firstExplicit = session.getEngine().journal.append({
      worldId: 'default',
      tick: 0,
      type: 'NoteAdded',
      actor: 'test:pr1',
      idempotencyKey: 'pr1-spilled-idem-key-1',
      payload: { marker: 'pr1-restart-check' },
    });
    assert.equal(firstExplicit.seq, 1);

    await callTool(mcp, 1, 'odin_yggdrasil', { action: 'bulk_begin' });
    let peakHeapMb = 0;
    for (let i = 0; i < 1200; i += 1) {
      const lines = [`import { dep_${i} } from './dep_${i % 40}';`];
      for (let j = 0; j < 26; j += 1) {
        lines.push(`export function fn_${i}_${j}(arg_${j}: string): string { return "val_${i}_${j}_" + arg_${j}; }`);
      }
      const prose = lines.join('\n');
      assert.ok(prose.length >= 2048 && prose.length <= 3500, `Expected 2-3 KB file, got ${prose.length}`);
      const res = await callTool(mcp, i + 2, 'odin_yggdrasil', {
        action: 'ingest',
        title: `src/real_mod_${i}.ts`,
        prose,
        contentMode: 'code',
      });
      assert.equal(res.error, undefined);
      if ((i + 1) % 200 === 0) {
        const mb = process.memoryUsage().heapUsed / (1024 * 1024);
        if (mb > peakHeapMb) peakHeapMb = mb;
      }
    }
    const endRes = await callTool(mcp, 2000, 'odin_yggdrasil', { action: 'bulk_end' });
    assert.equal(endRes.error, undefined);
    const coldCount = session.getHelheimPager().getColdCardCount();
    assert.ok(coldCount > 0, `Expected cold cards > 0 during realistic 1,200-file bulk ingest, got ${coldCount}`);
    assert.ok(peakHeapMb < 92, `Expected peak heapUsed < 92 MB, got ${peakHeapMb.toFixed(1)} MB`);

    // 1. Journal stays contiguous across disk spilling, list() is bounded, and spilled idempotencyKey deduplicates
    const jv = session.getEngine().journal.verify('default');
    assert.equal(jv.valid, true, `Expected contiguous journal, got: ${jv.error}`);
    assert.ok(jv.count >= 31201, `Expected >= 31201 journal events, got ${jv.count}`);
    const boundedList = session.getEngine().journal.list('default');
    assert.ok(boundedList.length <= 2000, `Expected bounded journal.list() <= 2000, got ${boundedList.length}`);
    const retrySameSession = session.getEngine().journal.append({
      worldId: 'default',
      tick: 5,
      type: 'NoteAdded',
      actor: 'test:pr1-retry',
      idempotencyKey: 'pr1-spilled-idem-key-1',
      payload: { marker: 'duplicate-attempt' },
    });
    assert.equal(retrySameSession.seq, 1, 'Spilled idempotency retry must return seq 1');
    assert.equal(retrySameSession.hash, firstExplicit.hash, 'Spilled idempotency retry must return original envelope hash');
    assert.equal(session.getEngine().journal.count('default'), jv.count, 'Spilled idempotency retry must not append a duplicate');

    // 2. Trimmed changes are spilled to workspace WAL (no separate odin-changes.archive.jsonl)
    const wsPaths = session.getWorkspacePaths();
    const archivePath = path.join(wsPaths.dir, 'odin-changes.archive.jsonl');
    assert.equal(fs.existsSync(archivePath), false, 'Must not create legacy odin-changes.archive.jsonl');
    assert.ok(fs.existsSync(wsPaths.walPath), 'Expected workspace WAL when bulk trims world.changes');
    assert.ok(fs.statSync(wsPaths.walPath).size > 0, 'Expected non-empty workspace WAL');
    let changesSpillEntries = 0;
    let spilledChangeRecords = 0;
    let remainingVaultCheckpoints = 0;
    forEachJsonlLineChunked(wsPaths.walPath, (line) => {
      const rec = JSON.parse(line);
      if (rec.type === 'changes_spill') {
        changesSpillEntries += 1;
        spilledChangeRecords += Array.isArray(rec.records) ? rec.records.length : 0;
      } else if (rec.type === 'vault_checkpoint') {
        remainingVaultCheckpoints += 1;
      }
    });
    assert.ok(changesSpillEntries > 0, 'Expected changes_spill records in workspace WAL');
    assert.ok(spilledChangeRecords > 0, 'Expected preserved change records inside changes_spill WAL entries');
    assert.equal(remainingVaultCheckpoints, 0, 'Expected zero uncompacted vault_checkpoint lines after bulk_end');
    assert.ok(session.getEngine().store.getWorld('default').changes.length > 0, 'world.changes must keep newest entries');

    // Incremental semantic index still finds new symbol ingested after change spill
    const postSpillIngest = await callTool(mcp, 2001, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'src/post_spill_beacon.ts',
      contentMode: 'code',
      prose: 'export function postSpillBeaconFn() { return 909; }\n',
    });
    assert.equal(postSpillIngest.error, undefined);
    const postSpillSearch = await callTool(mcp, 2002, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'postSpillBeaconFn',
      topK: 5,
    });
    assert.ok(postSpillSearch.result.structuredContent.hits.length >= 1, 'semantic_search must work after change spill');

    const beforeCloseJv = session.getEngine().journal.verify('default');
    assert.equal(beforeCloseJv.valid, true, `Pre-close journal verify failed: ${beforeCloseJv.error}`);

    const vaultPath = wsPaths.vaultPath;
    session.close();

    // 3. Reopen in a fresh 96 MB subprocess and verify zero lost cards, zero duplicate NUIDs, spot-checks, and contiguous restart journal
    const storeUrl = new URL('../packages/core-store-json/dist/index.js', import.meta.url).href;
    const mcpUrl = new URL('../packages/mcp/dist/index.js', import.meta.url).href;
    const verifyScript = `
      import assert from 'node:assert/strict';
      import { loadWorldVaultFromDisk } from ${JSON.stringify(storeUrl)};
      import { createHeadlessOdinSession } from ${JSON.stringify(mcpUrl)};

      const vaultPath = ${JSON.stringify(vaultPath)};
      const dataRootDir = ${JSON.stringify(tmpDir)};
      const beforeCloseCount = ${JSON.stringify(beforeCloseJv.count)};
      const beforeCloseHeadHash = ${JSON.stringify(beforeCloseJv.headHash)};
      const firstExplicitHash = ${JSON.stringify(firstExplicit.hash)};
      (() => {
        const v = loadWorldVaultFromDisk(vaultPath);
        assert.ok(v && Array.isArray(v.cards), 'Vault must load');
        const nuids = new Set();
        const fnTitles = new Set();
        const depTitles = new Map();
        for (const c of v.cards) {
          assert.ok(c?.nuid, 'Every card must have a nuid');
          assert.equal(nuids.has(c.nuid), false, 'Duplicate NUID detected: ' + c.nuid);
          nuids.add(c.nuid);
          if (/^fn_\\d+_\\d+$/.test(c.title)) {
            fnTitles.add(c.title);
          } else if (/^\\.\\/dep_\\d+$/.test(c.title)) {
            depTitles.set(c.title, (depTitles.get(c.title) ?? 0) + 1);
          }
        }
        assert.equal(fnTitles.size, 31200, 'Expected all 31,200 functions to survive reopen, got ' + fnTitles.size);
        for (let i = 0; i < 1200; i += 1) {
          for (let j = 0; j < 26; j += 1) {
            const expected = 'fn_' + i + '_' + j;
            if (!fnTitles.has(expected)) assert.fail('Missing function card: ' + expected);
          }
        }
        assert.equal(depTitles.size, 40, 'Expected all 40 shared dep cards, got ' + depTitles.size);
        for (const [dep, cnt] of depTitles) {
          assert.equal(cnt, 1, 'Expected single dep card for ' + dep + ', got ' + cnt);
        }
      })();
      const nextEvHash = (() => {
        const reopened = createHeadlessOdinSession({ dataRootDir });
        try {
          for (const t of ['fn_0_0', 'fn_599_13', 'fn_1199_25']) {
            const hit = reopened.findVisibleCardByRef(t, 'creator', 'creator');
            assert.ok(hit, 'Spot-check card missing on reopen: ' + t);
            assert.equal(hit.title, t, 'Spot-check title mismatch for ' + t + ': got ' + hit.title);
            assert.notEqual(hit.sig, 'DOC', 'Spot-check resolved to DOC card instead of function: ' + t);
          }
          const j = reopened.getEngine().journal;
          const jv1 = j.verify('default');
          assert.equal(jv1.valid, true, 'Reopened journal must stay contiguous from seq 1: ' + jv1.error);
          assert.equal(jv1.count, beforeCloseCount, 'Reopened journal count must include all earlier session events');
          assert.equal(jv1.headHash, beforeCloseHeadHash, 'Reopened journal headHash must match prior session');

          const retry = j.append({
            worldId: 'default',
            tick: 100,
            type: 'NoteAdded',
            actor: 'test:pr1-s2-retry',
            idempotencyKey: 'pr1-spilled-idem-key-1',
            payload: { marker: 'duplicate-after-restart' },
          });
          assert.equal(retry.seq, 1, 'Cross-restart spilled idempotency retry must return seq 1');
          assert.equal(retry.hash, firstExplicitHash, 'Cross-restart spilled idempotency retry must return original envelope hash');
          assert.equal(j.count('default'), beforeCloseCount, 'Cross-restart retry must not duplicate event');

          const nextEv = j.append({
            worldId: 'default',
            tick: 101,
            type: 'NoteAdded',
            actor: 'test:pr1-s2',
            payload: { marker: 'session-2-event' },
          });
          assert.equal(nextEv.seq, beforeCloseCount + 1);
          assert.equal(nextEv.prevHash, beforeCloseHeadHash);

          const jv2 = j.verify('default');
          assert.equal(jv2.valid, true, 'Journal must stay valid after session-2 append: ' + jv2.error);
          assert.equal(jv2.count, beforeCloseCount + 1);
          assert.ok(j.list('default').length <= 2000, 'Reopened journal.list() must remain bounded');
          assert.deepEqual(j.list('default', beforeCloseCount).map((e) => e.hash), [nextEv.hash]);
          return nextEv.hash;
        } finally {
          reopened.close();
        }
      })();
      (() => {
        const third = createHeadlessOdinSession({ dataRootDir });
        try {
          const jv3 = third.getEngine().journal.verify('default');
          assert.equal(jv3.valid, true, 'Third session journal must remain contiguous (append-only, never truncated): ' + jv3.error);
          assert.equal(jv3.count, beforeCloseCount + 1);
          assert.equal(jv3.headHash, nextEvHash);
        } finally {
          third.close();
        }
      })();
    `;
    execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', verifyScript],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    );

    // 4. Paged vs non-paged exact card-set parity (40 realistic files)
    const runParity = async (dir, bulkMaxHotCards) => {
      const s = createHeadlessOdinSession({ dataRootDir: dir, bulkMaxHotCards });
      const m = createOdinMcpServer(s);
      await callTool(m, 1, 'odin_yggdrasil', { action: 'bulk_begin' });
      for (let i = 0; i < 40; i += 1) {
        const lines = [`import { dep_${i} } from './dep_${i % 10}';`];
        for (let j = 0; j < 26; j += 1) {
          lines.push(`export function fn_${i}_${j}(arg_${j}: string): string { return "val_${i}_${j}_" + arg_${j}; }`);
        }
        const res = await callTool(m, i + 2, 'odin_yggdrasil', {
          action: 'ingest',
          title: `src/parity_mod_${i}.ts`,
          prose: lines.join('\n'),
          contentMode: 'code',
        });
        assert.equal(res.error, undefined);
      }
      await callTool(m, 999, 'odin_yggdrasil', { action: 'bulk_end' });
      const cold = s.getHelheimPager().getColdCardCount();
      const jCheck = s.getEngine().journal.verify('default');
      assert.equal(jCheck.valid, true, `Parity journal failed: ${jCheck.error}`);
      const vp = s.getWorkspacePaths().vaultPath;
      s.close();
      return { cold, vp };
    };
    const paged = await runParity(parityPagedDir, 250);
    const hot = await runParity(parityHotDir, 10000);
    assert.ok(paged.cold > 0, `Expected paged parity run to evict cold cards, got ${paged.cold}`);
    assert.equal(hot.cold, 0, `Expected hot parity run to keep 0 cold cards, got ${hot.cold}`);
    const sigList = (vp) =>
      loadWorldVaultFromDisk(vp)
        .cards.map((c) => `${c.title}\0${c.sig}`)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    assert.deepEqual(sigList(paged.vp), sigList(hot.vp), 'Paged and non-paged vaults must contain identical card sets');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(parityPagedDir, { recursive: true, force: true });
    fs.rmSync(parityHotDir, { recursive: true, force: true });
  }
});

test('PR4 #1: semantic_search loads saved lexicon before first search and preserves exact score across load, batch flush, and reopen', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr4-lex-'));
  try {
    const lexPath = path.join(tmpDir, 'odin-yggdrasil-lexicon.json');
    fs.writeFileSync(
      lexPath,
      JSON.stringify({
        version: 1,
        synsets: [
          {
            id: 'vault_root.n.01',
            lemma: 'vault_root',
            pos: 'NOUN',
            gloss: 'Synthetic root taxon for lexicon load-order verification',
            sig: 'OBJ',
            hypernymId: null,
            hyponymIds: ['zephyrium.n.01', 'chronovault.n.01'],
            meronymPartIds: [],
            holonymIds: [],
            synonyms: [],
            antonyms: [],
            inflections: [],
            tags: ['temporal_anchor', 'zephyr_class', 'chronometry'],
            contextCueTags: [],
            status: 'canonical',
            provenance: 'test',
          },
          {
            id: 'zephyrium.n.01',
            lemma: 'zephyrium',
            pos: 'NOUN',
            gloss: 'Synthetic query term',
            sig: 'OBJ',
            hypernymId: 'vault_root.n.01',
            hyponymIds: [],
            meronymPartIds: [],
            holonymIds: [],
            synonyms: ['chronovault'],
            antonyms: [],
            inflections: [],
            tags: ['temporal_anchor', 'zephyr_class', 'chronometry'],
            contextCueTags: [],
            status: 'canonical',
            provenance: 'test',
          },
          {
            id: 'chronovault.n.01',
            lemma: 'chronovault',
            pos: 'NOUN',
            gloss: 'Synthetic target term',
            sig: 'OBJ',
            hypernymId: 'vault_root.n.01',
            hyponymIds: [],
            meronymPartIds: [],
            holonymIds: [],
            synonyms: ['zephyrium'],
            antonyms: [],
            inflections: [],
            tags: ['temporal_anchor', 'zephyr_class', 'chronometry'],
            contextCueTags: [],
            status: 'canonical',
            provenance: 'test',
          },
        ],
      }),
      'utf8',
    );

    // Seed workspace with one card containing "chronovault" (synonym of query "zephyrium")
    resetDefaultYggdrasilLexicon();
    const seedSession = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const seedMcp = createOdinMcpServer(seedSession);
    const ingestRes = await callTool(seedMcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'Archive Vault Alpha',
      prose: 'The chronovault mechanism stores encrypted temporal checkpoints.',
    });
    assert.ok(ingestRes?.result && !ingestRes.result.isError);
    // Compute baseline score with lexicon explicitly hydrated before search
    seedSession.getLexicon();
    seedSession.reindexSemantics();
    const baselineRes = await callTool(seedMcp, 2, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'zephyrium',
      topK: 5,
    });
    const baselinePayload = baselineRes.result.structuredContent;
    assert.ok(baselinePayload.hits.length >= 1, 'Baseline semantic_search must find Archive Vault Alpha via saved synset');
    const expectedScore = baselinePayload.hits[0].scoreMilli;
    assert.ok(expectedScore > 0, `Expected positive scoreMilli, got ${expectedScore}`);
    seedSession.close();

    // 1. Fresh session: reset global lexicon to simulate a fresh process before opening session1
    resetDefaultYggdrasilLexicon();
    const session1 = createHeadlessOdinSession({ dataRootDir: tmpDir });
    assert.equal(session1.isLexiconLoaded(), false, 'Lexicon must start unloaded');
    const mcp1 = createOdinMcpServer(session1);
    const firstSearchRes = await callTool(mcp1, 3, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'zephyrium',
      topK: 5,
    });
    const firstPayload = firstSearchRes.result.structuredContent;
    assert.ok(firstPayload.hits.length >= 1, 'First semantic_search after load must find Archive Vault Alpha');
    assert.equal(
      firstPayload.hits[0].scoreMilli,
      expectedScore,
      'First semantic_search score after load must match lexicon-hydrated baseline',
    );

    // 2. After a deferred batch flush on a fresh session
    session1.close();
    resetDefaultYggdrasilLexicon();
    const session2 = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp2 = createOdinMcpServer(session2);
    session2.beginBulkIngest({ chunkSize: 10 });
    await callTool(mcp2, 4, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'Secondary Relay',
      prose: 'Auxiliary relay node.',
    });
    session2.endBulkIngest();
    const postBatchRes = await callTool(mcp2, 5, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'zephyrium',
      topK: 5,
    });
    const postBatchPayload = postBatchRes.result.structuredContent;
    assert.ok(postBatchPayload.hits.length >= 1);
    const postBatchScore = postBatchPayload.hits[0].scoreMilli;
    assert.ok(postBatchScore > 0, `Expected positive scoreMilli after batch flush, got ${postBatchScore}`);
    session2.getLexicon();
    session2.reindexSemantics();
    const reindexedBatchRes = await callTool(mcp2, 51, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'zephyrium',
      topK: 5,
    });
    assert.equal(
      postBatchScore,
      reindexedBatchRes.result.structuredContent.hits[0].scoreMilli,
      'Post-batch semantic_search score must match lexicon-hydrated reindex',
    );
    session2.close();

    // 3. After reopening in a fresh process state
    resetDefaultYggdrasilLexicon();
    const session3 = createHeadlessOdinSession({ dataRootDir: tmpDir });
    const mcp3 = createOdinMcpServer(session3);
    const reopenRes = await callTool(mcp3, 6, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: 'zephyrium',
      topK: 5,
    });
    const reopenPayload = reopenRes.result.structuredContent;
    assert.ok(reopenPayload.hits.length >= 1);
    assert.equal(reopenPayload.hits[0].scoreMilli, postBatchScore);
    session3.close();
  } finally {
    resetDefaultYggdrasilLexicon();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
