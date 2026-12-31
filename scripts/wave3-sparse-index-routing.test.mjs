// @target: /scripts/wave3-sparse-index-routing.test.mjs | @lang: javascript | @theory: Wave 3 Dual-Bounded Sparse Name Index & (slotHint, stableNuid) Routing
// @intent: Verify W3-01..W3-04: SHELF_L0_VERSION=3 / SHELF_VERSION=3 fail-closed checks (rejecting v1 & v2), dual-bounded sparse L0 fences (<= 128 keys AND <= 16 KB, hub-key splitting), synthetic sparse fence RAM budgets (< 50 KB @ 100k, < 160 KB @ 500k, < 500 KB @ 1.5M), capped prefix search with truncated:true & Heimdall isolation, slot-independent stableNuid across CDC volume indices, live eager flattened rename chain a.c -> b.c -> c.c (redirectDepth === 1), tombstone compaction retention rules, SLOT_HINT_MISS counter/suggestion/reset on compaction, dual-locale byte parity, and MCP tools/list ceilings under 96 MB.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  DEFAULT_L0_BLOCK_MAX_KEYS,
  DEFAULT_L0_BLOCK_TARGET_BYTES,
  SHELF_L0_HEADER_BYTES,
  SHELF_L0_INDEX_FILENAME,
  SHELF_L0_MAGIC,
  SHELF_L0_VERSION,
  SHELF_VERSION,
  SubsystemCartridgeShelf,
  applyFlattenedRenameRedirects,
  buildShelfL0Index,
  compactRenameTombstones,
  compileSubsystemCartridge,
  computeSparseFenceTableBytes,
  loadCartridgeMerkleLid,
  loadCartridgeStackManifest,
  runNottCartridgeIncrementalRebuild,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function readL0Meta(indexPath) {
  const buf = fs.readFileSync(indexPath);
  const metaOffset = Number(buf.readBigUInt64LE(16));
  const metaLength = Number(buf.readBigUInt64LE(24));
  return JSON.parse(buf.subarray(metaOffset, metaOffset + metaLength).toString('utf8'));
}

function runCliRaw(args, envOverrides = {}) {
  return spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: { ...process.env, ...envOverrides },
    },
  );
}

test('Wave3 #1 (W3-01): version 3 fail-closed checks, dual-bounded 128-key/16KB blocks with hub split, and sparse fence RAM budgets', () => {
  const repo = makeTempDir('odin-w3-sparse-repo-');
  const out = makeTempDir('odin-w3-sparse-out-');
  const ext = makeTempDir('odin-w3-sparse-ext-');
  try {
    assert.equal(SHELF_VERSION, 3);
    assert.equal(SHELF_L0_VERSION, 3);
    assert.equal(DEFAULT_L0_BLOCK_MAX_KEYS, 128);
    assert.equal(DEFAULT_L0_BLOCK_TARGET_BYTES, 16_384);

    // Generate > 300 distinct symbols plus a high-fanout hub symbol spanning > 16 KB across subsystems.
    const lines = [];
    for (let i = 0; i < 320; i += 1) {
      lines.push(`int sym_${String(i).padStart(4, '0')}(int x) { return x + ${i}; }`);
    }
    writeFile(path.join(repo, 'alpha/many.c'), lines.join('\n') + '\n');
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'alpha',
      outDir: out,
      includeRoots: ['alpha'],
    });

    // Hub symbol repeated across 220 distinct files in hub_sub (220 * ~100B > 22 KB > 16 KB).
    for (let i = 0; i < 220; i += 1) {
      writeFile(
        path.join(repo, `hub_sub/pkg_${String(i).padStart(3, '0')}/impl_${String(i).padStart(3, '0')}.c`),
        `int hub_bus_fn(int x) { return x + ${i}; }\n`,
      );
    }
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'hub_sub',
      outDir: out,
      includeRoots: ['hub_sub'],
      maxFiles: 300,
    });

    // Reject v1 and v2 L0 headers fail-closed.
    for (const oldVer of [1, 2]) {
      const badPath = path.join(ext, `old-v${oldVer}.bin`);
      const buf = Buffer.alloc(SHELF_L0_HEADER_BYTES + 16, 0);
      buf.write(SHELF_L0_MAGIC, 0, 'ascii');
      buf.writeUInt32LE(oldVer, 8);
      fs.writeFileSync(badPath, buf);
      const q = runCliRaw(['cartridge', 'query', '--dir', out, '--symbol', 'sym_0001', '--l0-index', badPath]);
      assert.notEqual(q.status, 0);
      assert.equal(JSON.parse(q.stderr).errorCode, 'L0_VERSION_MISMATCH');
    }

    const report = buildShelfL0Index(out);
    assert.equal(report.ok, true);
    assert.equal(report.blockMaxKeys, 128);
    assert.ok(report.maxObservedBlockBytes <= 16_384, `expected <= 16384, got ${report.maxObservedBlockBytes}`);
    assert.ok(report.sparseFenceBytes > 0);

    // Inspect every raw fence block in l0-routing.bin: byteLen <= 16_384 and key lines <= 128.
    const meta = readL0Meta(report.indexPath);
    const rawBuf = fs.readFileSync(report.indexPath);
    for (const section of [meta.symbolFences, meta.fileFences, meta.nuidFences]) {
      for (const [firstKey, offset, byteLen] of section) {
        assert.ok(typeof firstKey === 'string' && firstKey.length > 0);
        assert.ok(byteLen <= 16_384, `block ${firstKey} exceeded 16KB: ${byteLen}`);
        const blockStr = rawBuf.subarray(offset, offset + byteLen).toString('utf8');
        const linesInBlock = blockStr.trimEnd().split('\n');
        assert.ok(linesInBlock.length <= 128, `block ${firstKey} exceeded 128 keys: ${linesInBlock.length}`);
      }
    }

    // Verify hub symbol split across multiple blocks still returns all 220 occurrences identically.
    const hubFences = meta.symbolFences.filter((f) => f[0] === 'hub_bus_fn');
    assert.ok(hubFences.length >= 2, `expected hub_bus_fn split across >= 2 blocks, got ${hubFences.length}`);

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const l0Res = shelf.querySymbolWithHonesty('hub_bus_fn', { autoMount: false });
      const scanRes = shelf.querySymbolWithHonesty('hub_bus_fn', { autoMount: false, useL0Index: false });
      assert.equal(l0Res.usedL0Index, true);
      assert.equal(l0Res.hits.length, 220);
      assert.equal(l0Res.hits.length, scanRes.hits.length);
    } finally {
      shelf.closeAll();
    }

    // Verify synthetic sparse fence RAM budgets at 100k, 500k, 1.5M keys (24-byte identifiers, stride 128).
    const makeFences = (totalKeys) => {
      const fenceCount = Math.ceil(totalKeys / 128);
      const fences = new Array(fenceCount);
      for (let i = 0; i < fenceCount; i += 1) {
        fences[i] = [`sym_${String(i * 128).padStart(10, '0')}_abcdef012`, i * 16_384, 16_000];
      }
      return fences;
    };
    const bytes100k = computeSparseFenceTableBytes(makeFences(100_000));
    const bytes500k = computeSparseFenceTableBytes(makeFences(500_000));
    const bytes1500k = computeSparseFenceTableBytes(makeFences(1_500_000));
    assert.ok(bytes100k < 50 * 1024, `expected 100k < 50KB, got ${bytes100k}`);
    assert.ok(bytes500k < 160 * 1024, `expected 500k < 160KB, got ${bytes500k}`);
    assert.ok(bytes1500k < 500 * 1024, `expected 1.5M < 500KB, got ${bytes1500k}`);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(ext, { recursive: true, force: true });
  }
});

test('Wave3 #2 (W3-02): prefix search respects maxPrefixHits / maxBlocksScanned budgets and Heimdall shard isolation', () => {
  const repo = makeTempDir('odin-w3-pfx-repo-');
  const out = makeTempDir('odin-w3-pfx-out-');
  try {
    const pubLines = [];
    for (let i = 0; i < 40; i += 1) {
      pubLines.push(`int pfx_item_${String(i).padStart(3, '0')}(int v) { return v + ${i}; }`);
    }
    writeFile(path.join(repo, 'pfx/pub.c'), pubLines.join('\n') + '\n');
    writeFile(path.join(repo, 'pfx/secret_pfx.c'), 'int pfx_secret_gate(void) { return 99; }\n');
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'pfx',
      outDir: out,
      includeRoots: ['pfx'],
      sealedPaths: ['pfx/secret_pfx.c'],
    });
    buildShelfL0Index(out, { blockMaxKeys: 8 });

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      // Complete prefix query
      const full = shelf.querySymbolPrefixWithHonesty('pfx_item_', {
        role: 'external',
        autoMount: false,
        maxPrefixHits: 100,
        maxBlocksScanned: 20,
      });
      assert.equal(full.usedL0Index, true);
      assert.equal(full.truncated, false);
      assert.equal(full.truncatedReason, null);
      assert.equal(full.hits.length, 40);
      assert.equal(full.matchedKeys.length, 40);

      // Hit cap
      const hitCap = shelf.querySymbolPrefixWithHonesty('pfx_item_', {
        role: 'external',
        autoMount: false,
        maxPrefixHits: 5,
        maxBlocksScanned: 20,
      });
      assert.equal(hitCap.truncated, true);
      assert.equal(hitCap.truncatedReason, 'MAX_PREFIX_HITS');
      assert.equal(hitCap.hits.length, 5);
      assert.equal(hitCap.canAssertAbsent, false);

      // Block scan cap
      const blkCap = shelf.querySymbolPrefixWithHonesty('pfx_item_', {
        role: 'external',
        autoMount: false,
        maxPrefixHits: 100,
        maxBlocksScanned: 1,
      });
      assert.equal(blkCap.truncated, true);
      assert.equal(blkCap.truncatedReason, 'MAX_BLOCKS_SCANNED');
      assert.equal(blkCap.blocksScanned, 1);

      // File prefix query
      const filePfx = shelf.queryFilePrefixWithHonesty('pfx/', {
        role: 'external',
        autoMount: false,
      });
      assert.equal(filePfx.usedL0Index, true);
      assert.deepEqual(filePfx.matchedKeys, ['pfx/pub.c']);

      // Heimdall isolation on prefix search
      const extSecret = shelf.querySymbolPrefixWithHonesty('pfx_secret_', {
        role: 'external',
        autoMount: false,
      });
      assert.equal(extSecret.hits.length, 0);
      const creatorSecret = shelf.querySymbolPrefixWithHonesty('pfx_secret_', {
        role: 'creator',
        autoMount: false,
      });
      assert.equal(creatorSecret.hits.length, 1);
      assert.equal(creatorSecret.hits[0].shard, 'secret');
    } finally {
      shelf.closeAll();
    }

    // CLI prefix query
    const cliHit = runCliRaw([
      'cartridge',
      'query',
      '--dir',
      out,
      '--symbol',
      'pfx_item_',
      '--prefix',
      '--max-hits',
      '3',
      '--max-blocks',
      '10',
    ]);
    assert.equal(cliHit.status, 0, cliHit.stderr);
    const hitJson = JSON.parse(cliHit.stdout);
    assert.equal(hitJson.truncated, true);
    assert.equal(hitJson.truncatedReason, 'MAX_PREFIX_HITS');
    assert.equal(hitJson.hits.length, 3);
    assert.equal(hitJson.usedL0Index, true);

    const cliBlk = runCliRaw([
      'cartridge',
      'query',
      '--dir',
      out,
      '--symbol-prefix',
      'pfx_item_',
      '--max-hits',
      '100',
      '--max-blocks',
      '1',
    ]);
    assert.equal(cliBlk.status, 0, cliBlk.stderr);
    const blkJson = JSON.parse(cliBlk.stdout);
    assert.equal(blkJson.truncated, true);
    assert.equal(blkJson.truncatedReason, 'MAX_BLOCKS_SCANNED');
    assert.equal(blkJson.blocksScanned, 1);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave3 #3 (W3-03): slot-independent stableNuid, eager flattened rename chain a.c -> b.c -> c.c, and tombstone retention', () => {
  const repo = makeTempDir('odin-w3-ren-repo-');
  const outA = makeTempDir('odin-w3-ren-outA-');
  const outB = makeTempDir('odin-w3-ren-outB-');
  const renRepo = makeTempDir('odin-w3-chain-repo-');
  const renOut = makeTempDir('odin-w3-chain-out-');
  try {
    // Slot independence across different CDC volume layouts.
    writeFile(path.join(repo, 's/00_pad.c'), 'int pad_fn_0(void) { return 0; }\n');
    writeFile(path.join(repo, 's/target.c'), 'int stable_target_fn(int x) { return x + 42; }\n');
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 's',
      outDir: outA,
      includeRoots: ['s'],
      enableMultiVolume: true,
      volumeBudget: { minVolumeBytes: 1, targetVolumeBytes: 1, maxVolumeBytes: 1, maxFilesPerVolume: 1 },
    });
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 's',
      outDir: outB,
      includeRoots: ['s'],
      enableMultiVolume: false,
    });
    buildShelfL0Index(outA);
    buildShelfL0Index(outB);
    const shelfA = new SubsystemCartridgeShelf(outA);
    const shelfB = new SubsystemCartridgeShelf(outB);
    try {
      const routeA = shelfA.routeSymbolInL0('stable_target_fn');
      const routeB = shelfB.routeSymbolInL0('stable_target_fn');
      assert.equal(routeA.entries.length, 1);
      assert.equal(routeB.entries.length, 1);
      assert.equal(routeA.entries[0].slotHint, 1);
      assert.equal(routeB.entries[0].slotHint, 0);
      assert.equal(routeA.entries[0].nuid, routeB.entries[0].nuid, 'stableNuid must not depend on volumeIndex/slotHint');
    } finally {
      shelfA.closeAll();
      shelfB.closeAll();
    }

    // Live rename chain: a.c -> b.c -> c.c with extra untouched files so incremental mode runs cleanly.
    const movedSrc = 'int moved_core_fn(int k) { return k * 7; }\n';
    writeFile(path.join(renRepo, 'm/a.c'), movedSrc);
    for (let i = 0; i < 8; i += 1) {
      writeFile(path.join(renRepo, `m/keep_${i}.c`), `int keep_fn_${i}(void) { return ${i}; }\n`);
    }
    const spec = { subsystemId: 'm', includeRoots: ['m'] };
    runNottCartridgeIncrementalRebuild({ repoRoot: renRepo, outDir: renOut, specs: [spec] });
    buildShelfL0Index(renOut);

    const shelfInit = new SubsystemCartridgeShelf(renOut);
    let nuidSymA;
    let nuidFileA;
    try {
      nuidSymA = shelfInit.routeSymbolInL0('moved_core_fn').entries[0].nuid;
      nuidFileA = shelfInit.routeFileInL0('m/a.c').entries[0].nuid;
    } finally {
      shelfInit.closeAll();
    }

    // Step 1: a.c -> b.c
    fs.renameSync(path.join(renRepo, 'm/a.c'), path.join(renRepo, 'm/b.c'));
    runNottCartridgeIncrementalRebuild({ repoRoot: renRepo, outDir: renOut, specs: [spec] });
    buildShelfL0Index(renOut);
    const shelfB2 = new SubsystemCartridgeShelf(renOut);
    let nuidSymB;
    try {
      nuidSymB = shelfB2.routeSymbolInL0('moved_core_fn').entries[0].nuid;
      assert.notEqual(nuidSymB, nuidSymA);
    } finally {
      shelfB2.closeAll();
    }

    // Step 2: b.c -> c.c
    fs.renameSync(path.join(renRepo, 'm/b.c'), path.join(renRepo, 'm/c.c'));
    runNottCartridgeIncrementalRebuild({ repoRoot: renRepo, outDir: renOut, specs: [spec] });
    buildShelfL0Index(renOut);

    const sm = loadCartridgeStackManifest(path.join(renOut, 'm'));
    assert.ok(sm && sm.redirects && sm.redirects.length >= 2);
    const fromSet = new Set(sm.redirects.map((r) => r.fromNuid));
    for (const r of sm.redirects) {
      assert.equal(r.redirectDepth, 1);
      assert.equal(fromSet.has(r.toNuid), false, 'redirect target must never itself be a redirect source (depth <= 1)');
    }

    const shelfFinal = new SubsystemCartridgeShelf(renOut);
    try {
      const nuidSymC = shelfFinal.routeSymbolInL0('moved_core_fn').entries[0].nuid;
      const redirA = shelfFinal.routeNuidInL0(nuidSymA);
      assert.equal(redirA.redirectedFrom, nuidSymA);
      assert.equal(redirA.entries.length, 1);
      assert.equal(redirA.entries[0].nuid, nuidSymC);
      assert.equal(redirA.entries[0].filePath, 'm/c.c');

      const redirFileA = shelfFinal.routeNuidInL0(nuidFileA);
      assert.equal(redirFileA.redirectedFrom, nuidFileA);
      assert.equal(redirFileA.entries[0].filePath, 'm/c.c');

      const resolved = shelfFinal.lookupNuid(nuidSymA);
      assert.ok(resolved);
      assert.equal(resolved.filePath, 'm/c.c');
    } finally {
      shelfFinal.closeAll();
    }

    // Unit test for cycle collapse & tombstone retention policy.
    const r1 = applyFlattenedRenameRedirects([], [{ fromNuid: 'A', toNuid: 'B', fromPath: 'a.c', toPath: 'b.c' }], 1);
    const r2 = applyFlattenedRenameRedirects(r1, [{ fromNuid: 'B', toNuid: 'C', fromPath: 'b.c', toPath: 'c.c' }], 2);
    assert.equal(r2.length, 2);
    assert.equal(r2.find((e) => e.fromNuid === 'A').toNuid, 'C');
    assert.equal(r2.find((e) => e.fromNuid === 'B').toNuid, 'C');

    // Too recent (delta 0 < 1) -> retain all
    const cTooSoon = compactRenameTombstones(r2, 2, new Set(), { retentionGenerations: 1 });
    assert.equal(cTooSoon.retainedCount, 2);
    assert.equal(cTooSoon.prunedCount, 0);

    // Generation advanced (delta 1 >= 1), but 'A' is still referenced live -> retain A, prune B
    const cRef = compactRenameTombstones(r2, 3, new Set(['A']), { retentionGenerations: 1 });
    assert.deepEqual(cRef.retained.map((e) => e.fromNuid), ['A']);
    assert.deepEqual(cRef.pruned.map((e) => e.fromNuid), ['B']);

    // Generation advanced and zero live references -> prune all
    const cClean = compactRenameTombstones(r2, 3, new Set(), { retentionGenerations: 1 });
    assert.equal(cClean.retainedCount, 0);
    assert.equal(cClean.prunedCount, 2);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outA, { recursive: true, force: true });
    fs.rmSync(outB, { recursive: true, force: true });
    fs.rmSync(renRepo, { recursive: true, force: true });
    fs.rmSync(renOut, { recursive: true, force: true });
  }
});

test('Wave3 #4 (W3-04): SLOT_HINT_MISS telemetry, 1-shot L0 fallback, and reset on compaction', () => {
  const repo = makeTempDir('odin-w3-slot-repo-');
  const out = makeTempDir('odin-w3-slot-out-');
  try {
    writeFile(path.join(repo, 'mv/a_first.c'), 'int mv_first_fn(void) { return 1; }\n');
    writeFile(path.join(repo, 'mv/b_second.c'), 'int mv_second_fn(void) { return 2; }\n');
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'mv',
      outDir: out,
      includeRoots: ['mv'],
      enableMultiVolume: true,
      volumeBudget: { minVolumeBytes: 1, targetVolumeBytes: 1, maxVolumeBytes: 1, maxFilesPerVolume: 1 },
    });
    buildShelfL0Index(out);

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const route = shelf.routeSymbolInL0('mv_second_fn');
      assert.equal(route.entries.length, 1);
      const trueEntry = route.entries[0];
      assert.equal(trueEntry.slotHint, 1);

      // Intentionally pass stale slotHint: 0 for a symbol living in volume 1.
      const missRes = shelf.resolveRoutingHeader({
        slotHint: 0,
        stableNuid: trueEntry.nuid,
        subsystemId: 'mv',
      });
      assert.ok(missRes.hit);
      assert.equal(missRes.hit.nuid, trueEntry.nuid);
      assert.equal(missRes.slotHintHit, false);
      assert.equal(missRes.slotHintMiss, true);
      assert.equal(missRes.resolvedSlotHint, 1);
      assert.equal(missRes.diagnostics.slotHintMissCount, 1);
      assert.equal(missRes.diagnostics.diagnosticCode, 'SLOT_HINT_MISS');
      assert.equal(missRes.diagnostics.compactionSuggested, true);

      // Compact resets SLOT_HINT_MISS counter to 0.
      const compactRes = shelf.compactL0Index();
      assert.equal(compactRes.ok, true);
      assert.equal(compactRes.slotHintMissesBefore, 1);
      assert.equal(compactRes.slotHintMissesAfter, 0);
      assert.equal(shelf.getSlotHintDiagnostics().slotHintMissCount, 0);
      assert.equal(shelf.getSlotHintDiagnostics().compactionSuggested, false);

      // Fresh slotHint hits directly with zero miss.
      const hitRes = shelf.resolveRoutingHeader({
        slotHint: 1,
        stableNuid: trueEntry.nuid,
        subsystemId: 'mv',
      });
      assert.ok(hitRes.hit);
      assert.equal(hitRes.slotHintHit, true);
      assert.equal(hitRes.slotHintMiss, false);
      assert.equal(hitRes.diagnostics.slotHintMissCount, 0);
    } finally {
      shelf.closeAll();
    }

    // CLI compact subcommand
    const cliCompact = runCliRaw(['cartridge', 'compact', '--dir', out]);
    assert.equal(cliCompact.status, 0, cliCompact.stderr);
    const compactJson = JSON.parse(cliCompact.stdout);
    assert.equal(compactJson.ok, true);
    assert.equal(compactJson.slotHintMissesAfter, 0);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave3 #5: dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) and MCP tools/list ceilings', async () => {
  const repo = makeTempDir('odin-w3-loc-repo-');
  const outC1 = makeTempDir('odin-w3-loc-c1-');
  const outC2 = makeTempDir('odin-w3-loc-c2-');
  const outTr = makeTempDir('odin-w3-loc-tr-');
  try {
    writeFile(
      path.join(repo, 'loc/turkish.c'),
      'int InitIndex(int IoctlInit) { return IoctlInit; }\nint index_item(int i) { return i; }\nint I_alpha(void) { return 1; }\n',
    );
    const buildSnippet = `
      import { compileSubsystemCartridge, buildShelfL0Index } from ${JSON.stringify(storePkgUrl)};
      const [repoRoot, outDir] = process.argv.slice(1);
      compileSubsystemCartridge({ repoRoot, subsystemId: 'loc', outDir, includeRoots: ['loc'] });
      const l0 = buildShelfL0Index(outDir);
      console.log(JSON.stringify({ fingerprint: l0.fingerprint, maxObservedBlockBytes: l0.maxObservedBlockBytes }));
    `;
    const runBuild = (outDir, locale) => {
      const r = spawnSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', buildSnippet, repo, outDir],
        { cwd: rootDir, encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout.trim());
    };
    const rC1 = runBuild(outC1, 'C');
    const rC2 = runBuild(outC2, 'C');
    const rTr = runBuild(outTr, 'tr_TR.UTF-8');

    assert.equal(rC1.fingerprint, rC2.fingerprint);
    assert.equal(rC1.fingerprint, rTr.fingerprint);
    assert.equal(
      Buffer.compare(
        fs.readFileSync(path.join(outC1, SHELF_L0_INDEX_FILENAME)),
        fs.readFileSync(path.join(outC2, SHELF_L0_INDEX_FILENAME)),
      ),
      0,
    );
    assert.equal(
      Buffer.compare(
        fs.readFileSync(path.join(outC1, SHELF_L0_INDEX_FILENAME)),
        fs.readFileSync(path.join(outTr, SHELF_L0_INDEX_FILENAME)),
      ),
      0,
    );

    // MCP tools/list ceilings unchanged (zero new MCP tools).
    const dataDir = makeTempDir('odin-w3-mcp-');
    try {
      for (const [profile, readOnly, ceiling] of [
        ['full', false, 22_500],
        ['lite', false, 10_800],
        ['lite', true, 5_800],
      ]) {
        const s = createHeadlessOdinSession({
          dataRootDir: dataDir,
          skipLockfile: true,
          security: { maxRole: 'creator', readOnly, profile, crucibleOptOut: true },
        });
        const m = createOdinMcpServer(s);
        const list = await m.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
        const chars = JSON.stringify(list.result.tools).length;
        s.close();
        assert.ok(chars <= ceiling, `${profile} readOnly=${readOnly} tools/list chars=${chars} > ${ceiling}`);
      }
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC1, { recursive: true, force: true });
    fs.rmSync(outC2, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});
