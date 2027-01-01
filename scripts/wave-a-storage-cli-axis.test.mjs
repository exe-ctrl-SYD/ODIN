// @target: /scripts/wave-a-storage-cli-axis.test.mjs [new file] | @lang: javascript | @theory: Storage Deduplication, CLI Validation & Axis Unification
// @intent: Targeted Wave A verification covering OdrerirBlobStore contentRef, compact cartridge catalogs, build-all --include-excluded-dirs parity, fail-closed CLI JSON errors, and compositional axis normalization.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  FractalTopologyIndex,
  extractCognitiveNode,
  normalizeContainmentAxis,
} from '../packages/core/dist/index.js';
import {
  OdrerirBlobStore,
  compileSubsystemCartridge,
  formatOdrerirContentRef,
  loadWorldVaultFromDisk,
} from '../packages/core-store-json/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';
import { persistVorIndexToVault } from './index-self-vault.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'scripts', 'odin-cli.mjs');

function runCli(args) {
  return spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, ...args],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    },
  );
}

test('Wave A1: OdrerirBlobStore emits stable contentRef across spill, reload, and compact', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a1-blob-'));
  try {
    const blobPath = path.join(tmpDir, 'odin-card-bodies.blobs.jsonl');
    const store = new OdrerirBlobStore(blobPath, { thresholdChars: 128 });
    const bodyA = 'Alpha line. '.repeat(20);
    const bodyB = 'Beta line. '.repeat(25);
    const resA1 = store.spillIfChanged('NUID_A', bodyA);
    assert.equal(resA1.spilled, true);
    assert.equal(
      resA1.meta.contentRef,
      formatOdrerirContentRef('NUID_A', resA1.meta.byteLen, resA1.meta.offset),
    );
    const resA2 = store.spillIfChanged('NUID_A', bodyA);
    assert.equal(resA2.spilled, false);
    assert.equal(resA2.meta.contentRef, resA1.meta.contentRef);

    const resB = store.spillIfChanged('NUID_B', bodyB);
    assert.equal(resB.spilled, true);
    // Overwrite NUID_A so compaction shifts offsets
    const bodyAUpdated = 'Alpha updated. '.repeat(30);
    store.spillIfChanged('NUID_A', bodyAUpdated);
    const compacted = store.compact({ liveNuids: new Set(['NUID_A', 'NUID_B']) });
    assert.equal(compacted.compactedCount, 2);

    const reloaded = new OdrerirBlobStore(blobPath, { thresholdChars: 128 });
    const metaA = reloaded.getMeta('NUID_A');
    const metaB = reloaded.getMeta('NUID_B');
    assert.ok(metaA && metaB);
    assert.equal(metaA.contentRef, store.getMeta('NUID_A').contentRef);
    assert.equal(metaB.contentRef, store.getMeta('NUID_B').contentRef);
    assert.equal(reloaded.read('NUID_A'), bodyAUpdated);
    assert.equal(reloaded.read('NUID_B'), bodyB);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Wave A1: persistVorIndexToVault deduplicates spilled card bodies using contentRef and preserves MCP reads', async () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a1-repo-'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a1-data-'));
  try {
    const srcDir = path.join(repoDir, 'pkg');
    fs.mkdirSync(srcDir, { recursive: true });
    // Generate a function whose card content (signature + calls preview + JSDoc) exceeds the 512-char spill threshold
    const paramList = Array.from({ length: 18 }, (_, i) => `paramNumber${i}Alpha: number`).join(', ');
    const helperDefs = Array.from(
      { length: 24 },
      (_, i) => `export function helperCallAlpha${i}LongName(x: number): number { return x + ${i}; }`,
    ).join('\n');
    const helperCalls = Array.from(
      { length: 24 },
      (_, i) => `  acc += helperCallAlpha${i}LongName(paramNumber${i % 18}Alpha);`,
    ).join('\n');
    const longDoc = 'Long synthetic documentation explaining contentRef deduplication semantics. '.repeat(6);
    fs.writeFileSync(
      path.join(srcDir, 'big.ts'),
      `/**\n * ${longDoc}\n */\n${helperDefs}\nexport function computeHugeBatch(${paramList}): number {\n  let acc = 0;\n${helperCalls}\n  return acc;\n}\n`,
      'utf8',
    );

    const first = persistVorIndexToVault({
      repoRoot: repoDir,
      dataDir,
      workspaceId: 'wavea',
      scope: 'wavea',
      includeRoots: ['pkg'],
    });
    assert.equal(first.ok, true);
    assert.ok(first.spilledBodies >= 1, `expected >= 1 spilled body, got ${first.spilledBodies}`);

    const vault = loadWorldVaultFromDisk(first.vaultPath);
    const blobStore = new OdrerirBlobStore(path.join(path.dirname(first.vaultPath), 'odin-card-bodies.blobs.jsonl'));
    const spilledCards = vault.cards.filter((c) => typeof c.fields?.contentRef === 'string');
    assert.ok(spilledCards.length >= 1, 'expected at least one card with fields.contentRef');
    for (const c of spilledCards) {
      assert.equal(c.content, '', `expected empty inline content for spilled card ${c.nuid}`);
      const meta = blobStore.getMeta(c.nuid);
      assert.ok(meta, `expected blob meta for ${c.nuid}`);
      assert.equal(c.fields.contentRef, meta.contentRef);
      const body = blobStore.read(c.nuid);
      assert.ok(typeof body === 'string' && body.length >= blobStore.thresholdChars);
    }

    // Verify headless MCP reader still hydrates spilled content transparently
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      workspaceId: 'wavea',
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp = createOdinMcpServer(session);
      const target = spilledCards[0];
      const res = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'odin_huginn',
          arguments: { action: 'open', entity: target.nuid, maxChars: 4000 },
        },
      });
      assert.equal(res.result.isError, undefined, JSON.stringify(res.result.content));
      assert.match(res.result.content[0].text, /Long synthetic documentation|computeHugeBatch/);
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Wave A2: compileSubsystemCartridge emits compact cartridge-catalog.json', () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a2-repo-'));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a2-out-'));
  try {
    fs.mkdirSync(path.join(repoDir, 'svc'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, 'svc', 'math.ts'),
      'export function add(a: number, b: number): number { return a + b; }\nexport function mul(a: number, b: number): number { return a * b; }\n',
      'utf8',
    );
    const report = compileSubsystemCartridge({
      repoRoot: repoDir,
      subsystemId: 'svc',
      outDir,
      includeRoots: ['svc'],
    });
    const raw = fs.readFileSync(report.catalogPath, 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(raw, `${JSON.stringify(parsed)}\n`);
    assert.equal(raw.includes('\n  '), false, 'expected no pretty-print indentation in catalog JSON');
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('Wave A3 & A4: build-all forwards --include-excluded-dirs (jobs=1,2) and CLI fails closed with JSON errors', () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a34-repo-'));
  const outDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a34-out1-'));
  const outDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wave-a34-out2-'));
  try {
    fs.mkdirSync(path.join(repoDir, 'alpha', 'vendor'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, 'alpha', 'main.ts'),
      'export function mainAlpha(): number { return 1; }\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(repoDir, 'alpha', 'vendor', 'helper.ts'),
      'export function vendorHelper(): number { return 42; }\n',
      'utf8',
    );

    // Without --include-excluded-dirs, vendor/ is excluded
    const defaultRun = runCli(['cartridge', 'build-all', '--repo', repoDir, '--out-dir', outDir1, '--jobs', '1']);
    assert.equal(defaultRun.status, 0, defaultRun.stderr);
    const defaultJson = JSON.parse(defaultRun.stdout);
    const defaultCatalog = JSON.parse(fs.readFileSync(defaultJson.cartridges[0].catalogPath, 'utf8'));
    assert.equal(defaultCatalog.symbols.vendorHelper, undefined, 'vendorHelper should be excluded by default');

    // With --include-excluded-dirs vendor on jobs=1
    const incl1 = runCli([
      'cartridge',
      'build-all',
      '--repo',
      repoDir,
      '--out-dir',
      outDir1,
      '--jobs',
      '1',
      '--include-excluded-dirs',
      'vendor',
    ]);
    assert.equal(incl1.status, 0, incl1.stderr);
    const incl1Json = JSON.parse(incl1.stdout);
    const incl1Catalog = JSON.parse(fs.readFileSync(incl1Json.cartridges[0].catalogPath, 'utf8'));
    assert.ok(incl1Catalog.symbols.vendorHelper, 'expected vendorHelper with --include-excluded-dirs (jobs=1)');

    // With --include-excluded-dirs vendor on jobs=2
    const incl2 = runCli([
      'cartridge',
      'build-all',
      '--repo',
      repoDir,
      '--out-dir',
      outDir2,
      '--jobs',
      '2',
      '--include-excluded-dirs',
      'vendor',
    ]);
    assert.equal(incl2.status, 0, incl2.stderr);
    const incl2Json = JSON.parse(incl2.stdout);
    const incl2Catalog = JSON.parse(fs.readFileSync(incl2Json.cartridges[0].catalogPath, 'utf8'));
    assert.ok(incl2Catalog.symbols.vendorHelper, 'expected vendorHelper with --include-excluded-dirs (jobs=2)');

    // A4: path-traversal --id
    const badId = runCli(['cartridge', 'build', '--repo', repoDir, '--id', '../escape', '--out-dir', outDir1]);
    assert.equal(badId.status, 1);
    const badIdJson = JSON.parse(badId.stderr.trim());
    assert.equal(badIdJson.ok, false);
    assert.equal(badIdJson.errorCode, 'INVALID_SUBSYSTEM_ID');

    // A4: invalid --max-files
    const badMax = runCli([
      'cartridge',
      'build',
      '--repo',
      repoDir,
      '--id',
      'alpha',
      '--out-dir',
      outDir1,
      '--max-files',
      '0',
    ]);
    assert.equal(badMax.status, 1);
    const badMaxJson = JSON.parse(badMax.stderr.trim());
    assert.equal(badMaxJson.ok, false);
    assert.equal(badMaxJson.errorCode, 'INVALID_FLAG_VALUE');

    // A4: build-all with invalid manifest subsystem ID
    const badManifest = path.join(repoDir, 'bad-manifest.json');
    fs.writeFileSync(
      badManifest,
      JSON.stringify({ subsystems: [{ subsystemId: '../escape', includeRoots: ['alpha'] }] }),
      'utf8',
    );
    const badAll = runCli(['cartridge', 'build-all', '--repo', repoDir, '--out-dir', outDir1, '--manifest', badManifest]);
    assert.equal(badAll.status, 1);
    const badAllJson = JSON.parse(badAll.stdout.trim());
    assert.equal(badAllJson.ok, false);
    assert.equal(badAllJson.failedSubsystems[0].errorCode, 'INVALID_SUBSYSTEM_ID');
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(outDir1, { recursive: true, force: true });
    fs.rmSync(outDir2, { recursive: true, force: true });
  }
});

test('Wave A5: legacy axis "composition" normalizes to canonical "compositional" in core', () => {
  assert.equal(normalizeContainmentAxis('composition'), 'compositional');
  assert.equal(normalizeContainmentAxis('COMPOSITION'), 'compositional');
  assert.equal(normalizeContainmentAxis('compositional'), 'compositional');
  assert.equal(normalizeContainmentAxis('unknown_axis'), undefined);

  const topo = new FractalTopologyIndex();
  topo.addEdge({
    source: 'CHILD',
    target: 'PARENT',
    relType: 'part_of',
    axis: 'composition',
    direction: 'forward',
  });
  assert.deepEqual(topo.getParents('CHILD', 'compositional'), ['PARENT']);
  assert.deepEqual(topo.getChildren('PARENT', 'compositional'), ['CHILD']);

  const node = extractCognitiveNode(
    {
      nuid: 'CHILD',
      id: 'CHILD',
      title: 'Child Node',
      sig: 'CPT',
      version: 1,
      content: 'Part of parent.',
      tags: [],
      fields: {},
    },
    {
      links: [
        {
          id: 'l1',
          sourceNuid: 'CHILD',
          targetNuid: 'PARENT',
          relationshipType: 'part_of',
          direction: 'forward',
          axis: 'composition',
        },
      ],
    },
  );
  assert.deepEqual(node.topology.parentsByAxis.compositional, ['PARENT']);
});
