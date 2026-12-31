// @target: /scripts/wave1-stack-manifest.test.mjs | @lang: javascript | @theory: Wave 1 Uniform Stack Manifest Envelope, 1-Volume Default & Fail-Closed Honesty Guards
// @intent: Verify W1-01..W1-04: stack-manifest.json emission with volumeCount=1/volumeIndex=0 & deterministic stackLidSha256, PR #40 single-volume v1 compatibility adapter, fail-closed L0_VERSION_MISMATCH / L0_CORRUPT checks across stack manifest/catalog/L0 binary, machine-readable SINGLE_FILE_SPLIT / CHUNK_OVERFLOW / MISSING_ROOT flags, dual-locale byte parity, and MCP tools/list ceilings under 96 MB.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  SHELF_L0_HEADER_BYTES,
  SHELF_L0_INDEX_FILENAME,
  SHELF_L0_MAGIC,
  SHELF_L0_VERSION,
  SHELF_VERSION,
  STACK_MANIFEST_VERSION,
  ShelfL0Error,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSealShardedRom,
  compileSubsystemCartridge,
  computeStackLidSha256,
  loadCartridgeMerkleLid,
  loadCartridgeStackManifest,
  loadSubsystemCartridgeCatalog,
  loadSubsystemCartridgeLidHeader,
  validateCatalogShelfVersion,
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

test('Wave1 #1 (W1-01): emits stack-manifest.json and adapts PR #40 single-volume v1 fixtures as volumeCount=1, volumeIndex=0', () => {
  const repo = makeTempDir('odin-w1-env-repo-');
  const out = makeTempDir('odin-w1-env-out-');
  const v1Dir = makeTempDir('odin-w1-v1-');
  try {
    writeFile(path.join(repo, 'alpha/core.c'), 'int alpha_entry(int x) { return x + 1; }\nEXPORT_SYMBOL_GPL(alpha_entry);\n');
    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'alpha',
      outDir: out,
      includeRoots: ['alpha'],
    });
    assert.equal(report.shelfVersion, SHELF_VERSION);
    assert.equal(report.volumeCount, 1);
    assert.equal(report.volumeIndex, 0);
    assert.ok(report.stackLidSha256);

    const manifestPath = path.join(report.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    assert.equal(fs.existsSync(manifestPath), true);
    const sm = loadCartridgeStackManifest(report.romDir);
    assert.ok(sm);
    assert.equal(sm.version, STACK_MANIFEST_VERSION);
    assert.equal(sm.shelfVersion, SHELF_VERSION);
    assert.equal(sm.volumeCount, 1);
    assert.equal(sm.volumes.length, 1);
    assert.equal(sm.volumes[0].volumeIndex, 0);
    assert.equal(sm.compatAdaptedFromV1, undefined);
    const l1 = loadCartridgeMerkleLid(report.romDir);
    assert.equal(sm.publicStackLidSha256, computeStackLidSha256('alpha', [l1.publicLidSha256]));
    assert.equal(sm.stackLidSha256, computeStackLidSha256('alpha', [l1.lidSha256]));

    // Synthetic PR #40 v1 cartridge (no stack-manifest.json, no shelfVersion/volumeCount)
    const legacyRom = path.join(v1Dir, 'legacy_sub');
    const modCard = {
      id: 'ODIN-MOD-LEGACY_1',
      nuid: 'ODIN-MOD-LEGACY_1',
      version: 1,
      title: 'legacy/mod.c',
      sig: 'MOD',
      type: 'MOD',
      tags: ['ast-ear'],
      content: 'int legacy_fn(void) { return 7; }\n',
      fields: { file_path: 'legacy/mod.c', summary: 'Legacy module' },
      boundary: { state: 'open', clearance: 'public', summaryDigest: 'Legacy module' },
    };
    const symCard = {
      id: 'ODIN-TEC-LEGACY_FN',
      nuid: 'ODIN-TEC-LEGACY_FN',
      version: 1,
      title: 'legacy_fn',
      sig: 'TEC',
      type: 'TEC',
      parentPlaceNuid: modCard.nuid,
      tags: ['ast-ear'],
      content: 'int legacy_fn(void) { return 7; }',
      fields: { file_path: 'legacy/mod.c', symbol_name: 'legacy_fn', summary: 'Legacy fn' },
      boundary: { state: 'open', clearance: 'public', summaryDigest: 'Legacy fn' },
    };
    compileSealShardedRom(legacyRom, [modCard, symCard], []);
    fs.writeFileSync(
      path.join(legacyRom, 'cartridge-catalog.json'),
      JSON.stringify({
        version: 1,
        subsystemId: 'legacy_sub',
        scope: 'legacy-sub',
        includeRoots: ['legacy'],
        fileCount: 1,
        symbolCount: 1,
        cardCount: 2,
        linkCount: 1,
        shardCounts: { public: 2, guild: 0, secret: 0 },
        shardBytes: { public: 100, guild: 0, secret: 0 },
        exportedKsyms: [],
        consumedKsyms: [],
        kconfigSymbols: [],
        syscalls: [],
        uapiEndpoints: [],
        opsTables: [],
        indexStatus: 'INDEXED',
        files: [{ filePath: 'legacy/mod.c', nuid: modCard.nuid, shard: 'public' }],
        symbols: { legacy_fn: [{ nuid: symCard.nuid, filePath: 'legacy/mod.c', shard: 'public' }] },
      }),
      'utf8',
    );

    const adapted = loadCartridgeStackManifest(legacyRom);
    assert.ok(adapted);
    assert.equal(adapted.compatAdaptedFromV1, true);
    assert.equal(adapted.shelfVersion, 1);
    assert.equal(adapted.volumeCount, 1);
    assert.equal(adapted.volumes[0].volumeIndex, 0);

    const adaptedCat = loadSubsystemCartridgeCatalog(legacyRom);
    assert.equal(adaptedCat.shelfVersion, 1);
    assert.equal(adaptedCat.volumeCount, 1);
    assert.equal(adaptedCat.volumeIndex, 0);
    assert.ok(adaptedCat.stackLidSha256);

    const adaptedHdr = loadSubsystemCartridgeLidHeader(legacyRom);
    assert.equal(adaptedHdr.shelfVersion, 1);
    assert.equal(adaptedHdr.volumeCount, 1);
    assert.equal(adaptedHdr.volumeIndex, 0);
    assert.ok(adaptedHdr.stackLidSha256);

    const l0 = buildShelfL0Index(v1Dir);
    assert.equal(l0.ok, true);
    const shelf = new SubsystemCartridgeShelf(v1Dir);
    try {
      const summaries = shelf.listAvailable('creator');
      assert.equal(summaries.length, 1);
      assert.equal(summaries[0].volumeCount, 1);
      assert.equal(summaries[0].volumeIndex, 0);
      assert.equal(summaries[0].shelfVersion, 1);
      assert.equal(summaries[0].truncated, false);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(v1Dir, { recursive: true, force: true });
  }
});

test('Wave1 #2 (W1-02, W1-04): fails closed on mismatched shelfVersion, corrupt stack-manifest.json, and v1 L0 binary header', () => {
  const repo = makeTempDir('odin-w1-ver-repo-');
  const out = makeTempDir('odin-w1-ver-out-');
  const extDir = makeTempDir('odin-w1-ver-ext-');
  try {
    assert.equal(validateCatalogShelfVersion(undefined, 'x'), 1);
    assert.equal(validateCatalogShelfVersion(1, 'x'), 1);
    assert.equal(validateCatalogShelfVersion(SHELF_VERSION, 'x'), SHELF_VERSION);
    assert.throws(
      () => validateCatalogShelfVersion(99, 'x'),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_VERSION_MISMATCH',
    );

    writeFile(path.join(repo, 'beta/mod.c'), 'int beta_fn(void) { return 2; }\n');
    const built = compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'beta', outDir: out, includeRoots: ['beta'] });
    const smPath = path.join(built.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const origSm = fs.readFileSync(smPath, 'utf8');

    // 1. Corrupt stack-manifest.json -> L0_CORRUPT across API & CLI
    fs.writeFileSync(smPath, '{broken json', 'utf8');
    assert.throws(
      () => loadCartridgeStackManifest(built.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_CORRUPT',
    );
    const listCorrupt = runCliRaw(['cartridge', 'list', '--dir', out]);
    assert.notEqual(listCorrupt.status, 0);
    assert.equal(JSON.parse(listCorrupt.stderr).errorCode, 'L0_CORRUPT');

    // 2. Mismatched shelfVersion in stack-manifest.json -> L0_VERSION_MISMATCH across API & CLI
    const badSm = JSON.parse(origSm);
    badSm.shelfVersion = SHELF_VERSION + 7;
    fs.writeFileSync(smPath, JSON.stringify(badSm), 'utf8');
    assert.throws(
      () => loadCartridgeStackManifest(built.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_VERSION_MISMATCH',
    );
    const idxBadSm = runCliRaw(['cartridge', 'build-index', '--dir', out]);
    assert.notEqual(idxBadSm.status, 0);
    assert.equal(JSON.parse(idxBadSm.stderr).errorCode, 'L0_VERSION_MISMATCH');
    const listBadSm = runCliRaw(['cartridge', 'list', '--dir', out]);
    assert.notEqual(listBadSm.status, 0);
    assert.equal(JSON.parse(listBadSm.stderr).errorCode, 'L0_VERSION_MISMATCH');

    // Restore valid stack manifest, corrupt catalog shelfVersion -> L0_VERSION_MISMATCH
    fs.writeFileSync(smPath, origSm, 'utf8');
    const catPath = built.catalogPath;
    const origCat = fs.readFileSync(catPath, 'utf8');
    const badCat = JSON.parse(origCat);
    badCat.shelfVersion = 999;
    fs.writeFileSync(catPath, JSON.stringify(badCat), 'utf8');
    assert.throws(
      () => loadSubsystemCartridgeCatalog(built.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_VERSION_MISMATCH',
    );
    assert.throws(
      () => loadSubsystemCartridgeLidHeader(built.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_VERSION_MISMATCH',
    );
    fs.writeFileSync(catPath, origCat, 'utf8');

    // 3. Old v1 L0 binary header rejected fail-closed with L0_VERSION_MISMATCH
    assert.equal(SHELF_L0_VERSION, 2);
    const oldL0 = path.join(extDir, 'old-v1-l0.bin');
    const oldBuf = Buffer.alloc(SHELF_L0_HEADER_BYTES + 16, 0);
    oldBuf.write(SHELF_L0_MAGIC, 0, 'ascii');
    oldBuf.writeUInt32LE(1, 8); // v1
    fs.writeFileSync(oldL0, oldBuf);
    const qOld = runCliRaw(['cartridge', 'query', '--dir', out, '--symbol', 'beta_fn', '--l0-index', oldL0]);
    assert.notEqual(qOld.status, 0);
    assert.equal(JSON.parse(qOld.stderr).errorCode, 'L0_VERSION_MISMATCH');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(extDir, { recursive: true, force: true });
  }
});

test('Wave1 #3 (W1-03): SINGLE_FILE_SPLIT stays INDEXED while CHUNK_OVERFLOW sets truncated=true and warns loudly', () => {
  const repo = makeTempDir('odin-w1-flag-repo-');
  const out = makeTempDir('odin-w1-flag-out-');
  try {
    writeFile(path.join(repo, 'split_sub/big.c'), 'int big_fn(void) { return 1; }\n');
    const built = compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'split_sub', outDir: out, includeRoots: ['split_sub'] });
    const cat = JSON.parse(fs.readFileSync(built.catalogPath, 'utf8'));
    cat.files[0].flags = ['SINGLE_FILE_SPLIT'];
    cat.files[0].chunkCount = 2;
    cat.flags = ['SINGLE_FILE_SPLIT'];
    fs.writeFileSync(built.catalogPath, JSON.stringify(cat, null, 2), 'utf8');
    const smPath = path.join(built.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const sm = JSON.parse(fs.readFileSync(smPath, 'utf8'));
    sm.flags = ['SINGLE_FILE_SPLIT'];
    sm.volumes[0].flags = ['SINGLE_FILE_SPLIT'];
    fs.writeFileSync(smPath, JSON.stringify(sm), 'utf8');

    const listSplit = runCliRaw(['cartridge', 'list', '--dir', out]);
    assert.equal(listSplit.status, 0, listSplit.stderr);
    const splitJson = JSON.parse(listSplit.stdout);
    assert.equal(splitJson.shelfVersion, SHELF_VERSION);
    assert.equal(splitJson.truncated, false);
    assert.equal(splitJson.truncatedReason, null);
    assert.deepEqual(splitJson.flags, ['SINGLE_FILE_SPLIT']);
    assert.equal(splitJson.cartridges[0].indexStatus, 'INDEXED');

    // Now set CHUNK_OVERFLOW -> must force truncated=true, indexStatus=TRUNCATED, and loud stderr warning
    cat.files[0].flags = ['SINGLE_FILE_SPLIT', 'CHUNK_OVERFLOW'];
    cat.flags = ['CHUNK_OVERFLOW', 'SINGLE_FILE_SPLIT'];
    fs.writeFileSync(built.catalogPath, JSON.stringify(cat, null, 2), 'utf8');
    sm.flags = ['CHUNK_OVERFLOW', 'SINGLE_FILE_SPLIT'];
    sm.volumes[0].flags = ['CHUNK_OVERFLOW', 'SINGLE_FILE_SPLIT'];
    fs.writeFileSync(smPath, JSON.stringify(sm), 'utf8');

    const listOverflow = runCliRaw(['cartridge', 'list', '--dir', out]);
    assert.equal(listOverflow.status, 0);
    assert.ok(listOverflow.stderr.includes('TRUNCATED'));
    assert.ok(listOverflow.stderr.includes('CHUNK_OVERFLOW'));
    const ovJson = JSON.parse(listOverflow.stdout);
    assert.equal(ovJson.truncated, true);
    assert.equal(ovJson.truncatedReason, 'CHUNK_OVERFLOW');
    assert.deepEqual(ovJson.flags, ['CHUNK_OVERFLOW', 'SINGLE_FILE_SPLIT']);
    assert.equal(ovJson.cartridges[0].indexStatus, 'TRUNCATED');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave1 #4: dual-locale LC_ALL=C vs tr_TR.UTF-8 byte parity on stack-manifest.json & l0-routing.bin and MCP tools/list ceilings under 96 MB', async () => {
  const repo = makeTempDir('odin-w1-loc-repo-');
  const outC = makeTempDir('odin-w1-loc-c-');
  const outTr = makeTempDir('odin-w1-loc-tr-');
  const mcpData = makeTempDir('odin-w1-mcp-');
  try {
    writeFile(path.join(repo, 'sub/InitIndex.c'), 'int InitIndex(void) { return 1; }\nEXPORT_SYMBOL_GPL(InitIndex);\n');
    writeFile(path.join(repo, 'sub/item_io.c'), 'int item_io(void) { return InitIndex(); }\n');

    const runBuild = (locale, outDir) => {
      const script = `
        import assert from 'node:assert/strict';
        import { compileSubsystemCartridge, buildShelfL0Index, loadCartridgeStackManifest } from ${JSON.stringify(storePkgUrl)};
        const r = compileSubsystemCartridge({ repoRoot: ${JSON.stringify(repo)}, subsystemId: 'sub', outDir: ${JSON.stringify(outDir)}, includeRoots: ['sub'], scope: 'Sub_Init' });
        const l0 = buildShelfL0Index(${JSON.stringify(outDir)});
        const sm = loadCartridgeStackManifest(r.romDir);
        const heapMb = process.memoryUsage().heapUsed / 1048576;
        assert.ok(heapMb < 85, 'Expected heapMb < 85 MB, got ' + heapMb.toFixed(1));
        process.stdout.write(JSON.stringify({ stackLidSha256: sm.stackLidSha256, publicStackLidSha256: sm.publicStackLidSha256, fingerprint: l0.fingerprint }));
      `;
      return JSON.parse(
        execFileSync(
          process.execPath,
          ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
          { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
        ),
      );
    };

    const resC = runBuild('C', outC);
    const resTr = runBuild('tr_TR.UTF-8', outTr);
    assert.deepEqual(resTr, resC);
    assert.ok(
      fs.readFileSync(path.join(outC, 'sub', CARTRIDGE_STACK_MANIFEST_FILENAME)).equals(
        fs.readFileSync(path.join(outTr, 'sub', CARTRIDGE_STACK_MANIFEST_FILENAME)),
      ),
    );
    assert.ok(
      fs.readFileSync(path.join(outC, SHELF_L0_INDEX_FILENAME)).equals(
        fs.readFileSync(path.join(outTr, SHELF_L0_INDEX_FILENAME)),
      ),
    );

    // MCP tools/list ceilings unchanged (zero new MCP tools)
    for (const [profile, readOnly, ceiling] of [
      ['full', false, 22500],
      ['lite', false, 10800],
      ['lite', true, 5800],
    ]) {
      const s = createHeadlessOdinSession({
        dataRootDir: mcpData,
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
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
    fs.rmSync(mcpData, { recursive: true, force: true });
  }
});
