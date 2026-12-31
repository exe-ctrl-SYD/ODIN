// @target: /scripts/wave0-fail-closed-sensors.test.mjs | @lang: javascript | @theory: Wave 0 Fail-Closed Sensors, Scope Parity, CLI Decoupling & Honesty Guards
// @intent: Verify all 12 Wave 0 items (W0-01..W0-12): fail-closed --manifest MISSING_ROOT, fail-closed L0_MISSING/L0_CORRUPT/L0_VERSION_MISMATCH/L0_STALE with Merkle freshness, maxFiles > 2000 & truncated/flags honesty in cartridge list, MAX_UNRESOLVED_CALL_KSYMS=4096 with exact unresolvedDroppedCount, catalog.fileCount===l0.fileKeyCount invariant, normalizeRepoScope parity, cartridge rebuild --incremental / reroll CLI, ast-ear --file fail-closed guard, breaker-board vault.json default, standalone CLI decoupling from @workspace/mcp, Node 18 fileURLToPath compat, root-level source discovery, dual-locale byte parity, and MCP tools/list ceilings under 96 MB.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  MAX_UNRESOLVED_CALL_KSYMS,
  SHELF_L0_HEADER_BYTES,
  SHELF_L0_INDEX_FILENAME,
  SHELF_L0_MAGIC,
  SHELF_L0_VERSION,
  ShelfL0Error,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSubsystemCartridge,
  discoverVorSourceFiles,
  extractSingleFileWithVor,
  indexRepositoryWithVor,
  loadCartridgeMerkleLid,
  loadSubsystemCartridgeCatalog,
  normalizeRepoScope,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const breakerCliPath = path.join(rootDir, 'scripts/breaker-board.mjs');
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

test('Wave0 #1 (W0-02): --manifest fails closed with MISSING_ROOT unless --allow-missing is passed', () => {
  const repo = makeTempDir('odin-w0-man-repo-');
  const out = makeTempDir('odin-w0-man-out-');
  const manifestPath = path.join(repo, 'manifest.json');
  try {
    writeFile(path.join(repo, 'alpha/mod.c'), 'int alpha_fn(void) { return 1; }\nEXPORT_SYMBOL_GPL(alpha_fn);\n');
    writeFile(
      manifestPath,
      JSON.stringify({
        subsystems: [
          { subsystemId: 'alpha', includeRoots: ['alpha'] },
          { subsystemId: 'fs_tmpfs', includeRoots: ['fs/tmpfs'] },
        ],
      }),
    );

    const failRes = runCliRaw([
      'cartridge', 'build-all',
      '--repo', repo,
      '--out-dir', out,
      '--manifest', manifestPath,
    ]);
    assert.notEqual(failRes.status, 0, 'manifest with missing root must exit non-zero');
    const parsedFail = JSON.parse(failRes.stdout);
    assert.equal(parsedFail.ok, false);
    assert.equal(parsedFail.failedCount, 1);
    assert.equal(parsedFail.failedSubsystems[0].subsystemId, 'fs_tmpfs');
    assert.equal(parsedFail.failedSubsystems[0].errorCode, 'MISSING_ROOT');
    assert.ok(failRes.stderr.includes('MISSING_ROOT'));
    assert.equal(fs.existsSync(path.join(out, 'fs_tmpfs')), false, 'must not emit 0-file cartridge for absent root');

    const allowOut = makeTempDir('odin-w0-man-allow-');
    try {
      const okRes = runCliRaw([
        'cartridge', 'build-all',
        '--repo', repo,
        '--out-dir', allowOut,
        '--manifest', manifestPath,
        '--allow-missing',
      ]);
      assert.equal(okRes.status, 0, okRes.stderr);
      const parsedOk = JSON.parse(okRes.stdout);
      assert.equal(parsedOk.ok, true);
      assert.equal(parsedOk.succeededCount, 1);
      assert.ok(okRes.stderr.includes('MISSING_ROOT'));
    } finally {
      fs.rmSync(allowOut, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave0 #2 (W0-01): explicit --l0-index fails closed on L0_MISSING, L0_CORRUPT, L0_VERSION_MISMATCH, and L0_STALE (Merkle Lid)', () => {
  const repo = makeTempDir('odin-w0-l0-repo-');
  const cartDir = makeTempDir('odin-w0-l0-cart-');
  const extDir = makeTempDir('odin-w0-l0-ext-');
  try {
    writeFile(path.join(repo, 'sub/core.c'), 'int sub_core_fn(int x) { return x + 1; }\nEXPORT_SYMBOL_GPL(sub_core_fn);\n');
    compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'sub', outDir: cartDir, includeRoots: ['sub'] });

    // 1. L0_MISSING
    const missingIdx = path.join(extDir, 'does-not-exist.bin');
    const missRes = runCliRaw(['cartridge', 'query', '--dir', cartDir, '--symbol', 'sub_core_fn', '--l0-index', missingIdx]);
    assert.notEqual(missRes.status, 0);
    const missJson = JSON.parse(missRes.stderr);
    assert.equal(missJson.errorCode, 'L0_MISSING');

    // 2. L0_CORRUPT (bad magic)
    const corruptIdx = path.join(extDir, 'corrupt.bin');
    const badBuf = Buffer.alloc(SHELF_L0_HEADER_BYTES + 8, 0x42);
    fs.writeFileSync(corruptIdx, badBuf);
    const corruptRes = runCliRaw(['cartridge', 'query', '--dir', cartDir, '--symbol', 'sub_core_fn', '--l0-index', corruptIdx]);
    assert.notEqual(corruptRes.status, 0);
    assert.equal(JSON.parse(corruptRes.stderr).errorCode, 'L0_CORRUPT');

    // 3. L0_VERSION_MISMATCH
    const verIdx = path.join(extDir, 'bad-version.bin');
    const verBuf = Buffer.alloc(SHELF_L0_HEADER_BYTES + 16, 0);
    verBuf.write(SHELF_L0_MAGIC, 0, 'ascii');
    verBuf.writeUInt32LE(SHELF_L0_VERSION + 99, 8);
    fs.writeFileSync(verIdx, verBuf);
    const verRes = runCliRaw(['cartridge', 'query', '--dir', cartDir, '--symbol', 'sub_core_fn', '--l0-index', verIdx]);
    assert.notEqual(verRes.status, 0);
    assert.equal(JSON.parse(verRes.stderr).errorCode, 'L0_VERSION_MISMATCH');

    // 4. L0_STALE via Merkle Lid mismatch even when catalog size & mtime appear unchanged
    const goodIdx = path.join(extDir, 'good.bin');
    buildShelfL0Index(cartDir, { outPath: goodIdx });
    const l1Path = path.join(cartDir, 'sub', 'lids', 'L1', 'cartridge-lid.json');
    const l1 = JSON.parse(fs.readFileSync(l1Path, 'utf8'));
    l1.publicLidSha256 = '0'.repeat(64);
    fs.writeFileSync(l1Path, JSON.stringify(l1), 'utf8');
    const idxBytesBefore = fs.readFileSync(goodIdx);

    const staleRes = runCliRaw(['cartridge', 'query', '--dir', cartDir, '--symbol', 'sub_core_fn', '--l0-index', goodIdx]);
    assert.notEqual(staleRes.status, 0);
    assert.equal(JSON.parse(staleRes.stderr).errorCode, 'L0_STALE');
    assert.ok(idxBytesBefore.equals(fs.readFileSync(goodIdx)), 'read-only query must not silently rebuild L0 index');

    // Direct ShelfL0Error class check
    const strictShelf = new SubsystemCartridgeShelf(cartDir, { l0IndexPath: missingIdx });
    try {
      assert.throws(
        () => strictShelf.querySymbolWithHonesty('sub_core_fn'),
        (err) => err instanceof ShelfL0Error && err.code === 'L0_MISSING',
      );
    } finally {
      strictShelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
    fs.rmSync(extDir, { recursive: true, force: true });
  }
});

test('Wave0 #3 (W0-03, W0-04, W0-05): 250-file C fixture + 300 external calls has truncated=false, exact L0 fileKeyCount parity, unclamped maxFiles > 2000, and loud list warning', () => {
  assert.equal(MAX_UNRESOLVED_CALL_KSYMS, 4096);
  const repo = makeTempDir('odin-w0-250-repo-');
  const cartDir = makeTempDir('odin-w0-250-cart-');
  try {
    writeFile(path.join(repo, 'sub/Kconfig'), 'config SUB_W0\n\tbool "w0"\n');
    writeFile(path.join(repo, 'sub/Makefile'), 'obj-$(CONFIG_SUB_W0) += core.o\n');
    for (let i = 0; i < 250; i += 1) {
      const extra = i < 30
        ? Array.from({ length: 10 }, (_, j) => `  ext_callee_${i * 10 + j}();`).join('\n') + '\n'
        : '';
      writeFile(
        path.join(repo, `sub/mod_${String(i).padStart(3, '0')}.c`),
        `int mod_fn_${i}(void) {\n${extra}  return ${i};\n}\n`,
      );
    }

    // Explicit --max-files 3000 must NOT clamp to 2000
    const disc = discoverVorSourceFiles({ repoRoot: repo, includeRoots: ['sub'], maxFiles: 3000 });
    assert.equal(disc.maxFiles, 3000);

    const buildRes = runCliRaw([
      'cartridge', 'build',
      '--repo', repo,
      '--id', 'sub',
      '--out-dir', cartDir,
      '--include-roots', 'sub',
      '--max-files', '3000',
    ]);
    assert.equal(buildRes.status, 0, buildRes.stderr);
    const report = JSON.parse(buildRes.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.indexStatus, 'INDEXED');
    assert.equal(report.truncatedByCap, false);
    assert.equal(report.consumedKsymsTruncated, false);
    assert.equal(report.consumedKsymsKept, 300);
    assert.equal(report.unresolvedDroppedCount, 0);

    const cat = loadSubsystemCartridgeCatalog(report.romDir);
    const l0 = buildShelfL0Index(cartDir);
    assert.equal(cat.fileCount, l0.fileKeyCount, 'catalog.fileCount must equal l0 fileKeyCount exactly');
    assert.equal(l0.totalCatalogFileCount, l0.fileKeyCount);

    // cartridge list emits top-level truncated=false and flags=[]
    const listClean = runCliRaw(['cartridge', 'list', '--dir', cartDir]);
    assert.equal(listClean.status, 0, listClean.stderr);
    const cleanJson = JSON.parse(listClean.stdout);
    assert.equal(cleanJson.truncated, false);
    assert.equal(cleanJson.truncatedReason, null);
    assert.deepEqual(cleanJson.flags, []);

    // Build a capped cartridge (--max-files 5) and verify loud stderr warning & top-level flags
    const truncDir = makeTempDir('odin-w0-trunc-');
    try {
      const truncBuild = runCliRaw([
        'cartridge', 'build',
        '--repo', repo,
        '--id', 'sub_cap',
        '--out-dir', truncDir,
        '--include-roots', 'sub',
        '--max-files', '5',
      ]);
      assert.equal(truncBuild.status, 0);
      assert.ok(truncBuild.stderr.includes('TRUNCATED'));
      const listTrunc = runCliRaw(['cartridge', 'list', '--dir', truncDir]);
      assert.equal(listTrunc.status, 0);
      assert.ok(listTrunc.stderr.includes('TRUNCATED'));
      const truncJson = JSON.parse(listTrunc.stdout);
      assert.equal(truncJson.truncated, true);
      assert.ok(truncJson.flags.includes('MAX_FILES_CAP'));
      assert.deepEqual(truncJson.truncatedCartridges, ['sub_cap']);
    } finally {
      fs.rmSync(truncDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('Wave0 #4 (W0-06, W0-07, W0-08, W0-09): scope parity, rebuild/reroll CLI, ast-ear --file guard, and breaker-board vault.json', () => {
  assert.equal(normalizeRepoScope('drivers_base'), 'drivers-base');
  assert.equal(normalizeRepoScope('SubSys_Core'), 'subsys-core');

  const repo = makeTempDir('odin-w0-misc-repo-');
  const cartDir = makeTempDir('odin-w0-misc-cart-');
  const dataDir = makeTempDir('odin-w0-misc-data-');
  try {
    const filePath = path.join(repo, 'drivers/base/bus.c');
    writeFile(filePath, 'int bus_register_item(int v) { return v + 1; }\n');
    for (let i = 0; i < 5; i += 1) {
      writeFile(path.join(repo, `drivers/base/aux_${i}.c`), `int aux_fn_${i}(int v) { return v + ${i}; }\n`);
    }

    // W0-06: tags scope: and fields.repo_scope / fields.service_box match identically
    const single = extractSingleFileWithVor({
      relPath: 'drivers/base/bus.c',
      sourceText: fs.readFileSync(filePath, 'utf8'),
      scope: 'drivers_base',
      serviceBox: 'Drivers_Core',
    });
    const modCard = single.cards.find((c) => c.sig === 'MOD');
    assert.ok(modCard.tags.includes('scope:drivers-base'));
    assert.ok(modCard.tags.includes('box:drivers-core'));
    assert.equal(modCard.fields.repo_scope, 'drivers-base');
    assert.equal(modCard.fields.service_box, 'drivers-core');

    // W0-08: ast-ear --file and --repo-root fail closed on missing paths, succeed on valid file
    const badFile = runCliRaw(['ast-ear', '--repo-root', repo, '--file', 'drivers/base/nope.c']);
    assert.notEqual(badFile.status, 0);
    const badRepo = runCliRaw(['ast-ear', '--repo-root', path.join(repo, 'missing-root')]);
    assert.notEqual(badRepo.status, 0);
    const goodFile = runCliRaw(['ast-ear', '--repo-root', repo, '--file', 'drivers/base/bus.c']);
    assert.equal(goodFile.status, 0, goodFile.stderr);
    const goodFileJson = JSON.parse(goodFile.stdout);
    assert.equal(goodFileJson.ok, true);
    assert.equal(goodFileJson.fileCount, 1);

    // W0-07: cartridge rebuild --incremental / reroll CLI wrapper
    compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'drv', outDir: cartDir, includeRoots: ['drivers'] });
    writeFile(filePath, 'int bus_register_item(int v) { return v + 99; }\n');
    const rbRes = runCliRaw(['cartridge', 'rebuild', '--incremental', '--repo', repo, '--dir', cartDir]);
    assert.equal(rbRes.status, 0, rbRes.stderr);
    const rbJson = JSON.parse(rbRes.stdout);
    assert.equal(rbJson.ok, true);
    assert.equal(rbJson.mode, 'incremental_merkle');
    assert.ok(Array.isArray(rbJson.escalationReasons));
    assert.ok(rbJson.bytesWritten > 0);
    assert.ok(rbJson.merkleLidSha256);

    const rerollNoop = runCliRaw(['cartridge', 'reroll', '--repo', repo, '--dir', cartDir]);
    assert.equal(rerollNoop.status, 0, rerollNoop.stderr);
    assert.equal(JSON.parse(rerollNoop.stdout).mode, 'noop');

    // W0-09: breaker-board loads vault.json by default from --vault-dir (and honors --vault)
    const vorRes = indexRepositoryWithVor({ repoRoot: repo, includeRoots: ['drivers'] });
    const vaultPayload = JSON.stringify({
      version: 1,
      cards: vorRes.cards,
      links: vorRes.links,
      epistemicEvents: [],
      memories: [],
      recentChanges: [],
      tick: 0,
      settings: {},
    });
    writeFile(path.join(dataDir, 'vault.json'), vaultPayload);
    const bbDefault = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', breakerCliPath, '--repo-root', repo, '--vault-dir', dataDir, '--changed', 'drivers/base/bus.c', '--dry-run', '--json'],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(bbDefault.status, 0, bbDefault.stderr);
    assert.ok(JSON.parse(bbDefault.stdout).plan?.mode);

    writeFile(path.join(dataDir, 'custom-vault.json'), vaultPayload);
    const bbCustom = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', breakerCliPath, '--repo-root', repo, '--vault-dir', dataDir, '--vault', 'custom-vault.json', '--changed', 'drivers/base/bus.c', '--dry-run', '--json'],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(bbCustom.status, 0, bbCustom.stderr);
    assert.ok(JSON.parse(bbCustom.stdout).plan?.mode);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Wave0 #5 (W0-10, W0-12): CLI decoupling, root-level source discovery, dual-locale byte parity, and MCP tools/list ceilings', async () => {
  // W0-10: no static import of index-self-vault.mjs or @workspace/mcp in odin-cli.mjs
  const cliSrc = fs.readFileSync(cliPath, 'utf8');
  assert.equal(/from\s+['"][^'"]*index-self-vault\.mjs['"]/.test(cliSrc), false, 'odin-cli.mjs must not statically import index-self-vault.mjs');
  assert.ok(cliSrc.includes("await import('./index-self-vault.mjs')"), 'odin-cli.mjs must lazy-load index-self-vault.mjs');
  assert.equal(cliSrc.includes("packages/mcp"), false, 'odin-cli.mjs must not import packages/mcp directly');

  const repo = makeTempDir('odin-w0-root-repo-');
  const outC = makeTempDir('odin-w0-loc-c-');
  const outTr = makeTempDir('odin-w0-loc-tr-');
  const mcpData = makeTempDir('odin-w0-mcp-');
  try {
    // W0-12: root-level files discovered alongside subdirectories
    writeFile(path.join(repo, 'src/mod.ts'), 'export function subMod() { return 1; }\n');
    writeFile(path.join(repo, 'entry.ts'), 'export function rootEntry() { return 2; }\n');
    writeFile(path.join(repo, 'helper.h'), 'int root_hdr_fn(void);\n');
    writeFile(path.join(repo, 'InitIndex.ts'), 'export function initIdx() { return 3; }\n');

    const res = indexRepositoryWithVor({ repoRoot: repo });
    const files = res.files.map((f) => f.relPath).sort();
    assert.ok(files.includes('src/mod.ts'));
    assert.ok(files.includes('entry.ts'), 'root-level entry.ts must be discovered');
    assert.ok(files.includes('helper.h'), 'root-level helper.h must be discovered');
    assert.ok(files.includes('InitIndex.ts'), 'root-level InitIndex.ts must be discovered');

    // Dual-locale byte parity on publicLidSha256 and l0-routing.bin
    const runLocaleBuild = (locale, outDir) => {
      const script = `
        import { compileSubsystemCartridge, buildShelfL0Index, loadCartridgeMerkleLid } from ${JSON.stringify(storePkgUrl)};
        const r = compileSubsystemCartridge({ repoRoot: ${JSON.stringify(repo)}, subsystemId: 'root_sub', outDir: ${JSON.stringify(outDir)}, includeRoots: ['src', 'entry.ts', 'helper.h', 'InitIndex.ts'], scope: 'Root_Sub' });
        const l0 = buildShelfL0Index(${JSON.stringify(outDir)});
        const l1 = loadCartridgeMerkleLid(r.romDir);
        process.stdout.write(JSON.stringify({ publicLidSha256: l1.publicLidSha256, fingerprint: l0.fingerprint, fileKeyCount: l0.fileKeyCount }));
      `;
      return JSON.parse(
        execFileSync(
          process.execPath,
          ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
          { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
        ),
      );
    };
    const c = runLocaleBuild('C', outC);
    const tr = runLocaleBuild('tr_TR.UTF-8', outTr);
    assert.deepEqual(tr, c);
    assert.ok(
      fs.readFileSync(path.join(outC, SHELF_L0_INDEX_FILENAME)).equals(
        fs.readFileSync(path.join(outTr, SHELF_L0_INDEX_FILENAME)),
      ),
    );

    // MCP tools/list ceilings unchanged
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

test('PR45-Fix Item 7: CLI rejects invalid --subsystem IDs, index-self-vault rejects unknown flags, and usage includes compact', () => {
  const shelfDir = makeTempDir('odin-fix7-shelf-');
  const selfVaultScript = path.join(rootDir, 'scripts/index-self-vault.mjs');
  try {
    // 1. Invalid --subsystem fails closed with INVALID_SUBSYSTEM_ID
    const badSub = runCliRaw(['cartridge', 'query', '--dir', shelfDir, '--subsystem', '../evil', '--symbol', 'foo']);
    assert.equal(badSub.status, 1, `expected exit 1, got ${badSub.status}`);
    assert.equal(JSON.parse(badSub.stderr).errorCode, 'INVALID_SUBSYSTEM_ID');

    // 2. index-self-vault rejects unknown --vault flag without falling back to data/
    const badVault = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', selfVaultScript, '--vault', path.join(shelfDir, 'nonexistent')],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(badVault.status, 1, `expected exit 1, got ${badVault.status}`);
    assert.ok(badVault.stderr.includes('--vault'), `expected error naming --vault, got: ${badVault.stderr}`);

    // 3. cartridge list without --dir prints usage containing compact
    const usage = runCliRaw(['cartridge', 'list']);
    assert.equal(usage.status, 1);
    assert.ok(usage.stderr.includes('compact'), `expected usage to include compact, got: ${usage.stderr}`);
  } finally {
    fs.rmSync(shelfDir, { recursive: true, force: true });
  }
});
