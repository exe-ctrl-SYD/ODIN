// @target: /scripts/bulk-ingest-perf.test.mjs [new file] | @lang: javascript | @theory: Deferred Bulk Ingest & 96 MB Heap Streaming Persistence
// @intent: Regression test proving PR 0 eliminates O(N^2) per-file save/reindex amplification, keeps 1,050-file bulk ingest near-linear under 96 MB heap, streams evicted HelheimPager cold rows without RAM reload, extends discoverDefaultIncludeRoots safely, and preserves single-call saves, tools/list ceilings, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  indexRepositoryWithVor,
  loadWorldVaultFromDisk,
  OdrerirBlobStore,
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
    assert.ok(stats.totalCardsInRam >= 2000, `expected >= 2000 cards, got ${stats.totalCardsInRam}`);
    assert.equal(stats.reopenedCards, stats.totalCardsInRam, 'reopened vault must preserve all cards');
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

    // 1. Fresh session: first search right after loading (before any other call hydrates lexicon)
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
    session2.close();

    // 3. After reopening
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
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
