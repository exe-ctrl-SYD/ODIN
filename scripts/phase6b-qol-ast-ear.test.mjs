// @target: /scripts/phase6b-qol-ast-ear.test.mjs [new file] | @lang: javascript | @theory: Deterministic Observability, Cryptographic Diffing & Self-Referential Indexing
// @intent: Verify Phase 6B: odin doctor (CLI + MCP read-only), bounded deterministic --trace, sealed-safe vault snapshot/diff, byte-identical status Markdown generator, and live AST-Ear dogfooding under the 96 MB heap profile.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  captureDeterministicTurnTrace,
  createEngine,
  defaultPermsForBoundaryState,
} from '../packages/core/dist/index.js';
import {
  VaultDeltaOverlay,
  compileSealShardedRom,
  createVaultSnapshot,
  diffVaultSnapshots,
  generateRepoStatusMarkdown,
  indexRepositoryWithAstEar,
  runOdinDoctor,
  saveVaultSnapshot,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'scripts', 'odin-cli.mjs');

function makeCard(nuid, title, opts = {}) {
  const state = opts.boundary?.state ?? 'open';
  return {
    id: nuid,
    nuid,
    title,
    type: opts.sig ?? 'CPT',
    sig: opts.sig ?? 'CPT',
    tags: opts.tags ?? ['canon'],
    content: opts.content ?? `Body for ${title}`,
    fields: opts.fields ?? {},
    boundary: opts.boundary ?? {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance: 'public',
      summaryDigest: title,
    },
    version: 1,
  };
}

test('6B.1 odin doctor exits 0 on healthy vault/checkout, fails on corruption/old Node/stale lock/broken symlink, and works read-only via MCP', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6b-doctor-'));
  const romDir = path.join(tmpDir, 'rom');

  try {
    compileSealShardedRom(romDir, [
      makeCard('ODIN-CPT-DOC1-FE-SYD', 'Doctor Probe Card'),
    ], []);

    // Healthy report
    const okReport = runOdinDoctor({ repoRoot: REPO_ROOT, dataDir: tmpDir, romDir });
    assert.equal(okReport.ok, true, JSON.stringify(okReport.checks));
    assert.equal(okReport.exitCode, 0);
    for (const id of [
      'heap_headroom',
      'node_version',
      'shard_manifest_integrity',
      'template_registry_lazy_load',
      'rsp_dangling_refs',
      'symlinks_and_stale_locks',
    ]) {
      assert.equal(okReport.checks.find((c) => c.id === id)?.ok, true, `Expected ${id} ok`);
    }

    // CLI exits 0 on healthy checkout
    const cliOk = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, 'doctor', '--repo-root', REPO_ROOT, '--data-dir', tmpDir, '--rom-dir', romDir, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(cliOk.status, 0, cliOk.stderr);
    assert.equal(JSON.parse(cliOk.stdout).ok, true);

    // MCP read-only action works cleanly inside readOnly: true server
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'external', defaultObserver: 'external:doc', readOnly: true, profile: 'lite', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const res = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_huginn', arguments: { action: 'doctor' } },
      });
      assert.equal(res.result.structuredContent.action, 'doctor');
      assert.equal(res.result.structuredContent.report.ok, true);
    } finally {
      mcp.close();
    }

    // Failing Node version check
    const oldNode = runOdinDoctor({ repoRoot: REPO_ROOT, nodeVersionOverride: '18.20.0' });
    assert.equal(oldNode.ok, false);
    assert.equal(oldNode.exitCode, 1);
    assert.equal(oldNode.checks.find((c) => c.id === 'node_version')?.ok, false);

    // Corrupt shard + stale lock + broken symlink (if platform allows symlink creation)
    fs.writeFileSync(path.join(romDir, 'public.bin'), 'CORRUPT');
    fs.writeFileSync(path.join(tmpDir, 'stale.lock'), 'pid=99999');
    let symlinkCreated = false;
    try {
      fs.symlinkSync(path.join(tmpDir, 'does-not-exist-target'), path.join(tmpDir, 'broken-link'));
      symlinkCreated = true;
    } catch {
      // Windows without Developer Mode / admin may throw EPERM on symlink creation
    }

    const badReport = runOdinDoctor({ repoRoot: REPO_ROOT, dataDir: tmpDir, romDir });
    assert.equal(badReport.ok, false);
    assert.equal(badReport.exitCode, 1);
    assert.equal(badReport.checks.find((c) => c.id === 'shard_manifest_integrity')?.ok, false);
    const lockCheck = badReport.checks.find((c) => c.id === 'symlinks_and_stale_locks');
    assert.equal(lockCheck?.ok, false);
    assert.match(lockCheck?.detail ?? '', /stale\.lock/);
    if (symlinkCreated) {
      assert.match(lockCheck?.detail ?? '', /broken-link/);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6B.2 --trace is bounded, deterministic, non-mutating, never leaks sealed payloads, and works via CLI + MCP', async () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-CPT-PUBA-FE-SYD', 'Solar Collector', {
      content: 'Public energy collector with [TBD:efficiency] rating.',
      fields: { efficiency: '[TBD:efficiency]' },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-CPT-PUBB-FE-SYD', 'Battery Bank', {
      content: 'Public storage module.',
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-CPT-SECA-FE-SYD', 'Classified Cipher', {
      content: 'SUPER_SECRET_TRACE_LEAK_TOKEN_9876',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
        summaryDigest: 'Sealed summary',
      },
    }),
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'l-pub',
      sourceNuid: 'ODIN-CPT-PUBA-FE-SYD',
      targetNuid: 'ODIN-CPT-PUBB-FE-SYD',
      relationshipType: 'charges',
      direction: 'forward',
      axis: 'causal',
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'l-sec',
      sourceNuid: 'ODIN-CPT-PUBA-FE-SYD',
      targetNuid: 'ODIN-CPT-SECA-FE-SYD',
      relationshipType: 'protects',
      direction: 'forward',
      axis: 'causal',
      isSecret: true,
    },
  });

  const hashBefore = engine.queries.canonicalHash();
  const world = engine.store.getWorld('default');

  const t1 = captureDeterministicTurnTrace(world, {
    observer: 'external:guest',
    role: 'external',
    focalNuid: 'ODIN-CPT-PUBA-FE-SYD',
    maxBytes: 8192,
  });
  const t2 = captureDeterministicTurnTrace(world, {
    observer: 'external:guest',
    role: 'external',
    focalNuid: 'ODIN-CPT-PUBA-FE-SYD',
    maxBytes: 8192,
  });
  const hashAfter = engine.queries.canonicalHash();

  assert.equal(hashBefore, hashAfter, 'Trace must never mutate canon');
  assert.deepEqual(t1, t2, 'Trace must be deterministic across repeated runs');
  assert.equal(JSON.stringify(t1), JSON.stringify(t2));
  assert.ok(t1.byteLength <= 8192);
  assert.ok(t1.heimdallDecisions.length >= 2);
  assert.ok(t1.rspDeltas.length >= 1);
  assert.ok(t1.huginnHops.some((h) => h.toNuid === 'ODIN-CPT-PUBB-FE-SYD'));
  assert.ok(t1.muninnSlots.length >= 1);
  assert.ok(t1.ymirSleepChoices.length >= 1);
  for (const d of t1.rspDeltas) {
    assert.equal(Number.isInteger(d.deltaPpm), true);
    assert.equal(Number.isInteger(d.stressDeltaMilli), true);
  }
  const serialized = JSON.stringify(t1);
  assert.equal(serialized.includes('SUPER_SECRET_TRACE_LEAK_TOKEN_9876'), false);
  assert.equal(serialized.includes('Classified Cipher'), false);
  assert.equal(serialized.includes('ODIN-CPT-SECA-FE-SYD'), false);

  // Tight maxBytes forces bounded truncation
  const tiny = captureDeterministicTurnTrace(world, {
    observer: 'external:guest',
    role: 'external',
    focalNuid: 'ODIN-CPT-PUBA-FE-SYD',
    maxBytes: 600,
  });
  assert.ok(tiny.byteLength <= 600, `Expected <= 600 bytes, got ${tiny.byteLength}`);
  assert.equal(tiny.truncated, true);

  // CLI --trace + MCP trace read-only check
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6b-trace-'));
  try {
    saveWorldVaultToDisk(path.join(tmpDir, 'odin-personal-vault.json'), world);
    const cliTraceRaw = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--trace', '--data-dir', tmpDir, '--observer', 'external:cli', '--role', 'external', '--max-bytes', '4096'],
      { encoding: 'utf8' },
    );
    const cliTrace = JSON.parse(cliTraceRaw);
    assert.equal(cliTrace.schemaVersion, 1);
    assert.ok(cliTrace.byteLength <= 4096);
    assert.equal(cliTraceRaw.includes('SUPER_SECRET_TRACE_LEAK_TOKEN_9876'), false);

    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'external', defaultObserver: 'external:mcp', readOnly: true, profile: 'lite', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const mRes = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_huginn', arguments: { action: 'trace', maxChars: 4096 } },
      });
      assert.equal(mRes.result.structuredContent.ok, true);
      assert.equal(mRes.result.structuredContent.trace.schemaVersion, 1);
      assert.ok(mRes.result.structuredContent.trace.byteLength <= 4096);
    } finally {
      mcp.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6B.3 vault snapshot/diff tracks manifest, shards, and WAL delta hashes with zero leaked sealed content', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6b-snap-'));
  const romDir = path.join(tmpDir, 'rom');
  const walPath = path.join(tmpDir, 'delta.wal.jsonl');
  const snapAPath = path.join(tmpDir, 'snap-a.json');
  const snapBPath = path.join(tmpDir, 'snap-b.json');

  try {
    compileSealShardedRom(romDir, [
      makeCard('ODIN-CPT-P1-FE-SYD', 'Public One'),
      makeCard('ODIN-CPT-S1-FE-SYD', 'Secret One', {
        content: 'SEALED_SNAPSHOT_CANARY_XYZZY',
        boundary: {
          state: 'sealed',
          epistemicPermMilli: 0,
          causalPermMilli: 0,
          kineticPermMilli: 0,
          physicalPermMilli: 0,
          clearance: 'author-only',
        },
      }),
    ], []);

    const snapA = createVaultSnapshot({ romDir, walPath });
    saveVaultSnapshot(snapAPath, snapA);

    // Mutate public shard & add both public and sealed WAL entries
    compileSealShardedRom(romDir, [
      makeCard('ODIN-CPT-P1-FE-SYD', 'Public One Updated'),
      makeCard('ODIN-CPT-S1-FE-SYD', 'Secret One', {
        content: 'SEALED_SNAPSHOT_CANARY_XYZZY',
        boundary: {
          state: 'sealed',
          epistemicPermMilli: 0,
          causalPermMilli: 0,
          kineticPermMilli: 0,
          physicalPermMilli: 0,
          clearance: 'author-only',
        },
      }),
    ], []);
    const delta = new VaultDeltaOverlay({ walPath });
    delta.putCard(makeCard('ODIN-CPT-WAL-PUB', 'Public WAL Card', { content: 'public edit' }));
    delta.putCard(makeCard('ODIN-CPT-WAL-SEC', 'Secret WAL Title', {
      content: 'SECRET_WAL_BODY_CANARY_4242',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
      },
    }));

    const snapB = createVaultSnapshot({ romDir, walPath });
    saveVaultSnapshot(snapBPath, snapB);

    const diff = diffVaultSnapshots(snapA, snapB);
    assert.equal(diff.equal, false);
    assert.deepEqual(diff.shards.modified, ['public.bin']);
    assert.equal(diff.deltaEntries.added.length, 2);
    assert.ok(diff.deltaEntries.added.includes('ODIN-CPT-WAL-PUB'));
    assert.ok(diff.deltaEntries.added.some((k) => k.startsWith('sealed:')));

    const allSerialized = JSON.stringify({ snapA, snapB, diff });
    assert.equal(allSerialized.includes('SEALED_SNAPSHOT_CANARY_XYZZY'), false);
    assert.equal(allSerialized.includes('SECRET_WAL_BODY_CANARY_4242'), false);
    assert.equal(allSerialized.includes('Secret WAL Title'), false);
    assert.equal(allSerialized.includes('ODIN-CPT-WAL-SEC'), false);

    // CLI diff works cleanly
    const cliDiffRaw = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, 'diff', snapAPath, snapBPath, '--json'],
      { encoding: 'utf8' },
    );
    const cliDiff = JSON.parse(cliDiffRaw);
    assert.deepEqual(cliDiff, diff);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6B.4 status markdown generator is byte-identical across repeated runs', () => {
  const md1 = generateRepoStatusMarkdown({ repoRoot: REPO_ROOT });
  const md2 = generateRepoStatusMarkdown({ repoRoot: REPO_ROOT });
  assert.equal(md1, md2);
  assert.match(md1, /# ODIN Repository Status/);
  assert.match(md1, /\*\*HEAD SHA:\*\*/);
  assert.match(md1, /`test:odin`/);
  assert.match(md1, /## Organ Maturity Table/);
  assert.match(md1, /\*\*Heimdall\*\*/);

  const cli1 = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, 'status', '--repo-root', REPO_ROOT],
    { encoding: 'utf8' },
  );
  const cli2 = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, 'status', '--repo-root', REPO_ROOT],
    { encoding: 'utf8' },
  );
  assert.equal(cli1, cli2);
  assert.equal(cli1, md1);
});

test('6B.5 AST-Ear dogfooding indexes live ODIN repo under 96 MB heap with exact file:line spans and Heimdall isolation', () => {
  const res = indexRepositoryWithAstEar({
    repoRoot: REPO_ROOT,
    sealedPaths: ['packages/core/src/llm/colibriGuard.ts'],
  });
  const heapUsedMb = process.memoryUsage().heapUsed / (1024 * 1024);

  assert.ok(res.fileCount >= 100, `Expected >= 100 indexed source files, got ${res.fileCount}`);
  assert.ok(res.symbolCount >= 300, `Expected >= 300 indexed symbols, got ${res.symbolCount}`);
  assert.ok(res.linkCount >= res.symbolCount, `Expected links >= symbols`);
  assert.ok(res.arenaFactCount >= res.fileCount * 4);
  assert.ok(heapUsedMb < 90, `Expected heap < 90 MB, got ${heapUsedMb.toFixed(1)} MB`);

  // Verify hard exclusions
  const paths = new Set(res.files.map((f) => f.relPath));
  for (const p of paths) {
    assert.equal(p.includes('ODIN-sealed'), false, `Must exclude ODIN-sealed: ${p}`);
    assert.equal(p.endsWith('blackboard.md'), false, `Must exclude blackboard.md: ${p}`);
    assert.equal(p.endsWith('cains-jawbone.txt'), false, `Must exclude cains-jawbone.txt: ${p}`);
  }

  // Verify exact file:line span for compileSealShardedRom
  const romCard = res.cards.find(
    (c) => c.fields.symbol_name === 'compileSealShardedRom' && c.fields.file_path === 'packages/core-store-json/src/cartridgeRomVault.ts',
  );
  assert.ok(romCard, 'Expected compileSealShardedRom symbol card');
  const romSrcLines = fs
    .readFileSync(path.join(REPO_ROOT, 'packages/core-store-json/src/cartridgeRomVault.ts'), 'utf8')
    .split(/\r?\n/);
  const startLineText = romSrcLines[romCard.fields.start_line - 1] ?? '';
  assert.match(startLineText, /export function compileSealShardedRom/);

  // Verify Heimdall hides sealed file/symbol from external observers while creator can inspect it
  const coliCard = res.cards.find(
    (c) => c.fields.symbol_name === 'evaluateColibriGuardrails',
  );
  assert.ok(coliCard, 'Expected evaluateColibriGuardrails symbol card');
  assert.equal(coliCard.boundary?.state, 'sealed');
  assert.equal(
    res.engine.queries.card.get({ nuid: coliCard.nuid, observer: 'external:audit', role: 'external' }),
    null,
  );
  assert.equal(
    res.engine.queries.card.get({ nuid: coliCard.nuid, observer: 'creator:syd', role: 'creator' })?.fields.symbol_name,
    'evaluateColibriGuardrails',
  );
});
