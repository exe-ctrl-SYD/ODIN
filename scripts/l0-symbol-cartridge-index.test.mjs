// @target: /scripts/l0-symbol-cartridge-index.test.mjs | @lang: javascript | @theory: Sparse Fence L0 Routing Index & Subsystem Pre-Filter
// @intent: Verify Phase (b) (Section 4, replaces LKI-049): subsystemIds catalog pre-filter, deterministic L0 binary routing index (symbol/file/nuid blocks, bounded external K-way merge parity, Heimdall shard filtering), deletion fallback to full scan, staleness rebuild, external l0IndexPath support, truncation honesty, CLI subcommands, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  SHELF_L0_INDEX_FILENAME,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSubsystemCartridge,
} from '../packages/core-store-json/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildTwelveCartridgeShelf(repoDir, cartDir) {
  writeFile(
    path.join(repoDir, 'kernel/sched/core.c'),
    `int schedule(int cpu)\n{\n  return cpu;\n}\nint shared_helper(int x)\n{\n  return x + 1;\n}\nEXPORT_SYMBOL_GPL(schedule);\n`,
  );
  writeFile(
    path.join(repoDir, 'sched/secret_policy.c'),
    `int sched_secret_policy(void)\n{\n  return 42;\n}\n`,
  );
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'kernel_sched',
    outDir: cartDir,
    includeRoots: ['kernel/sched', 'sched'],
    sealedPaths: ['sched/secret_policy.c'],
  });

  for (let i = 1; i <= 11; i += 1) {
    const id = `sub_${String(i).padStart(2, '0')}`;
    const extraShared = i <= 2 ? `\nint shared_helper(int x)\n{\n  return x + ${i + 1};\n}\n` : '';
    const extraInit = i === 3 ? `\nint InitIndex(int IoctlInit)\n{\n  return IoctlInit;\n}\n` : '';
    writeFile(
      path.join(repoDir, `${id}/mod.c`),
      `int ${id}_entry(int v)\n{\n  return v + ${i};\n}\nint ${id}_aux(int v)\n{\n  return v * 2;\n}${extraShared}${extraInit}`,
    );
    compileSubsystemCartridge({
      repoRoot: repoDir,
      subsystemId: id,
      outDir: cartDir,
      includeRoots: [id],
    });
  }
}

test('L0Index #1: subsystemIds pre-filter loads only matching catalog before parsing siblings', () => {
  const repoDir = makeTempDir('odin-l0-pre-repo-');
  const cartDir = makeTempDir('odin-l0-pre-cart-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const symRes = shelf.querySymbolWithHonesty('schedule', {
        subsystemIds: ['kernel_sched'],
        role: 'external',
        autoMount: false,
      });
      assert.equal(symRes.usedL0Index, false);
      assert.equal(symRes.catalogsLoaded, 1, 'filtered lookupSymbol must load exactly 1 catalog, not 12');
      assert.equal(symRes.hits.length, 1);
      assert.equal(symRes.hits[0].subsystemId, 'kernel_sched');
      assert.deepEqual(symRes.openedCartridges, ['kernel_sched']);
      assert.equal(symRes.answerLabel, 'Lid-routed, Box-confirmed');

      const fileRes = shelf.queryFileWithHonesty('kernel/sched/core.c', {
        subsystemIds: ['kernel_sched'],
        role: 'external',
        autoMount: false,
      });
      assert.equal(fileRes.usedL0Index, false);
      assert.equal(fileRes.catalogsLoaded, 1, 'filtered lookupFile must load exactly 1 catalog, not 12');
      assert.equal(fileRes.hits.length, 1);
      assert.equal(fileRes.hits[0].subsystemId, 'kernel_sched');
      assert.deepEqual(fileRes.openedCartridges, ['kernel_sched']);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('L0Index #2: L0 sorted binary index, multi-run external merge parity, path/nuid blocks, and Heimdall isolation', () => {
  const repoDir = makeTempDir('odin-l0-idx-repo-');
  const cartDir = makeTempDir('odin-l0-idx-cart-');
  const tmpMultiDir = makeTempDir('odin-l0-idx-multi-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    const report = buildShelfL0Index(cartDir);
    assert.equal(report.ok, true);
    assert.equal(report.indexPath, path.join(cartDir, SHELF_L0_INDEX_FILENAME));
    assert.ok(fs.existsSync(report.indexPath));
    assert.ok(report.metaBytes < 3 * 1024 * 1024, `expected metaBytes < 3 MB, got ${report.metaBytes}`);
    assert.equal(report.cartridgeCount, 12);

    // Multi-run external K-way merge must be byte-identical to single-run build
    const multiOut = path.join(tmpMultiDir, 'l0-multi.bin');
    const multiReport = buildShelfL0Index(cartDir, { outPath: multiOut, maxRunEntries: 12 });
    assert.equal(multiReport.ok, true);
    assert.ok(multiReport.spilledRunCount > 0, 'expected maxRunEntries=12 to spill sorted run files');
    const singleBytes = fs.readFileSync(report.indexPath);
    const multiBytes = fs.readFileSync(multiOut);
    assert.equal(Buffer.compare(singleBytes, multiBytes), 0, 'single-run and multi-run L0 index must be byte-identical');

    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      // Unfiltered symbol lookup via L0 opens only kernel_sched and loads 0 JSON catalogs
      const schedL0 = shelf.querySymbolWithHonesty('schedule', { role: 'external', autoMount: false });
      const schedScan = shelf.querySymbolWithHonesty('schedule', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(schedL0.usedL0Index, true);
      assert.equal(schedL0.catalogsLoaded, 0);
      assert.deepEqual(schedL0.openedCartridges, ['kernel_sched']);
      assert.equal(schedL0.answerLabel, 'Lid-routed, Box-confirmed');
      assert.deepEqual(schedL0.hits, schedScan.hits);

      // Shared symbol across 3 cartridges
      const sharedL0 = shelf.querySymbolWithHonesty('shared_helper', { role: 'external', autoMount: false });
      const sharedScan = shelf.querySymbolWithHonesty('shared_helper', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(sharedL0.usedL0Index, true);
      assert.equal(sharedL0.catalogsLoaded, 0);
      assert.deepEqual(sharedL0.openedCartridges, ['kernel_sched', 'sub_01', 'sub_02']);
      assert.deepEqual(sharedL0.hits, sharedScan.hits);

      // Backward-compatible lookupSymbol/lookupFile match L0 results exactly
      assert.deepEqual(
        shelf.lookupSymbol('shared_helper', { role: 'external', autoMount: false }),
        sharedScan.hits,
      );

      // Path block
      const fileL0 = shelf.queryFileWithHonesty('kernel/sched/core.c', { role: 'external', autoMount: false });
      const fileScan = shelf.queryFileWithHonesty('kernel/sched/core.c', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(fileL0.usedL0Index, true);
      assert.equal(fileL0.catalogsLoaded, 0);
      assert.deepEqual(fileL0.openedCartridges, ['kernel_sched']);
      assert.deepEqual(fileL0.hits, fileScan.hits);

      // NUID block
      const nuidHit = shelf.lookupNuid(schedL0.hits[0].nuid, { role: 'external', autoMount: false });
      assert.ok(nuidHit);
      assert.equal(nuidHit.nuid, schedL0.hits[0].nuid);
      assert.equal(nuidHit.subsystemId, 'kernel_sched');

      // Heimdall shard isolation: external sees 0 hits & opens 0 cartridges; creator sees 1
      const extSecret = shelf.querySymbolWithHonesty('sched_secret_policy', { role: 'external', autoMount: false });
      const extSecretScan = shelf.querySymbolWithHonesty('sched_secret_policy', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(extSecret.usedL0Index, true);
      assert.equal(extSecret.hits.length, 0);
      assert.deepEqual(extSecret.openedCartridges, []);
      assert.deepEqual(extSecret.hits, extSecretScan.hits);

      const creatorSecret = shelf.querySymbolWithHonesty('sched_secret_policy', { role: 'creator', autoMount: false });
      assert.equal(creatorSecret.usedL0Index, true);
      assert.equal(creatorSecret.hits.length, 1);
      assert.equal(creatorSecret.hits[0].shard, 'secret');

      // Check stats show sparse block reads worked
      const stats = shelf.getStats();
      assert.ok(stats.l0BlockReads > 0);
      assert.equal(stats.l0IndexActive, true);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
    fs.rmSync(tmpMultiDir, { recursive: true, force: true });
  }
});

test('L0Index #3: deleting l0-routing.bin on a live shelf falls back cleanly to full scan with identical hits', () => {
  const repoDir = makeTempDir('odin-l0-del-repo-');
  const cartDir = makeTempDir('odin-l0-del-cart-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    buildShelfL0Index(cartDir);

    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const beforeSym = shelf.querySymbolWithHonesty('shared_helper', { role: 'external', autoMount: false });
      const beforeFile = shelf.queryFileWithHonesty('kernel/sched/core.c', { role: 'external', autoMount: false });
      assert.equal(beforeSym.usedL0Index, true);
      assert.equal(beforeFile.usedL0Index, true);

      fs.unlinkSync(shelf.l0IndexPath);

      const afterSym = shelf.querySymbolWithHonesty('shared_helper', { role: 'external', autoMount: false });
      const afterFile = shelf.queryFileWithHonesty('kernel/sched/core.c', { role: 'external', autoMount: false });
      assert.equal(afterSym.usedL0Index, false);
      assert.equal(afterSym.catalogsLoaded, 12);
      assert.deepEqual(afterSym.hits, beforeSym.hits);

      assert.equal(afterFile.usedL0Index, false);
      assert.equal(afterFile.catalogsLoaded, 12);
      assert.deepEqual(afterFile.hits, beforeFile.hits);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('L0Index #4: staleness auto-rebuild on added cartridge and external read-only l0IndexPath', () => {
  const repoDir = makeTempDir('odin-l0-stale-repo-');
  const cartDir = makeTempDir('odin-l0-stale-cart-');
  const extDir = makeTempDir('odin-l0-ext-dir-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    buildShelfL0Index(cartDir);

    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      assert.equal(shelf.querySymbolWithHonesty('schedule', { autoMount: false }).usedL0Index, true);

      // Add 13th cartridge after index build
      writeFile(
        path.join(repoDir, 'sub_13/fresh.c'),
        `int fresh_added_sym(int x)\n{\n  return x + 13;\n}\n`,
      );
      compileSubsystemCartridge({
        repoRoot: repoDir,
        subsystemId: 'sub_13',
        outDir: cartDir,
        includeRoots: ['sub_13'],
      });

      const freshRes = shelf.querySymbolWithHonesty('fresh_added_sym', { autoMount: false });
      assert.equal(freshRes.usedL0Index, true);
      assert.equal(freshRes.hits.length, 1);
      assert.equal(freshRes.hits[0].subsystemId, 'sub_13');
    } finally {
      shelf.closeAll();
    }

    // External l0IndexPath (Stage B read-only shelf pattern)
    const extIdx = path.join(extDir, 'ext-l0.bin');
    buildShelfL0Index(cartDir, { outPath: extIdx });
    fs.unlinkSync(path.join(cartDir, SHELF_L0_INDEX_FILENAME));

    const roShelf = new SubsystemCartridgeShelf(cartDir, { l0IndexPath: extIdx });
    try {
      const res = roShelf.querySymbolWithHonesty('schedule', { role: 'external', autoMount: false });
      assert.equal(res.usedL0Index, true);
      assert.equal(res.catalogsLoaded, 0);
      assert.equal(res.hits.length, 1);
      assert.equal(fs.existsSync(path.join(cartDir, SHELF_L0_INDEX_FILENAME)), false, 'read-only shelf dir must stay untouched');
    } finally {
      roShelf.closeAll();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
    fs.rmSync(extDir, { recursive: true, force: true });
  }
});

test('L0Index #5: TRUNCATED cartridge in L0 prevents asserting absent across whole shelf', () => {
  const repoDir = makeTempDir('odin-l0-trunc-repo-');
  const cartDir = makeTempDir('odin-l0-trunc-cart-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    const sub1CatPath = path.join(cartDir, 'sub_01', 'cartridge-catalog.json');
    const sub1Cat = JSON.parse(fs.readFileSync(sub1CatPath, 'utf8'));
    sub1Cat.indexStatus = 'TRUNCATED';
    sub1Cat.symbolsTruncated = true;
    sub1Cat.truncatedSymbolFilesCount = 1;
    fs.writeFileSync(sub1CatPath, `${JSON.stringify(sub1Cat, null, 2)}\n`, 'utf8');

    buildShelfL0Index(cartDir);
    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const missAll = shelf.querySymbolWithHonesty('nonexistent_sym_xyz', { role: 'external', autoMount: false });
      assert.equal(missAll.hits.length, 0);
      assert.equal(missAll.usedL0Index, true);
      assert.equal(missAll.indexStatus, 'TRUNCATED');
      assert.equal(missAll.canAssertAbsent, false);
      assert.equal(missAll.answerLabel, 'Lid-only (unconfirmed)');
      assert.deepEqual(missAll.truncatedCartridges, ['sub_01']);

      const missIndexed = shelf.querySymbolWithHonesty('nonexistent_sym_xyz', {
        role: 'external',
        subsystemIds: ['kernel_sched'],
        autoMount: false,
      });
      assert.equal(missIndexed.hits.length, 0);
      assert.equal(missIndexed.usedL0Index, true);
      assert.equal(missIndexed.indexStatus, 'INDEXED');
      assert.equal(missIndexed.canAssertAbsent, true);
      assert.equal(missIndexed.answerLabel, 'Lid-exact');
      assert.deepEqual(missIndexed.truncatedCartridges, []);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('L0Index #6: CLI build-all/build-index/query and dual-locale byte-identical l0-routing.bin', () => {
  const repoDir = makeTempDir('odin-l0-cli-repo-');
  const cartDir = makeTempDir('odin-l0-cli-cart-');
  const locDir = makeTempDir('odin-l0-loc-');
  try {
    buildTwelveCartridgeShelf(repoDir, cartDir);
    // Test build-index CLI to custom path
    const extIdx = path.join(locDir, 'cli-l0.bin');
    const idxOut = JSON.parse(
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, 'cartridge', 'build-index', '--dir', cartDir, '--out', extIdx],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(idxOut.ok, true);
    assert.equal(fs.existsSync(extIdx), true);

    // Test query CLI with --subsystem and --l0-index
    const qOut = JSON.parse(
      execFileSync(
        process.execPath,
        [
          '--max-old-space-size=96',
          '--max-semi-space-size=2',
          cliPath,
          'cartridge',
          'query',
          '--dir',
          cartDir,
          '--symbol',
          'schedule',
          '--subsystem',
          'kernel_sched',
          '--l0-index',
          extIdx,
        ],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(qOut.ok, true);
    assert.equal(qOut.hits.length, 1);
    assert.equal(qOut.hits[0].subsystemId, 'kernel_sched');
    assert.equal(qOut.usedL0Index, true);
    assert.equal(qOut.catalogsLoaded, 0);

    // Test build-all writes l0-routing.bin
    const baOutDir = path.join(locDir, 'build-all-out');
    const baRes = JSON.parse(
      execFileSync(
        process.execPath,
        [
          '--max-old-space-size=96',
          '--max-semi-space-size=2',
          cliPath,
          'cartridge',
          'build-all',
          '--repo',
          repoDir,
          '--out-dir',
          baOutDir,
          '--subsystems',
          'sub_01,sub_02,sub_03',
          '--jobs',
          '2',
        ],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(baRes.ok, true);
    assert.ok(baRes.l0Index && baRes.l0Index.ok);
    assert.equal(fs.existsSync(path.join(baOutDir, SHELF_L0_INDEX_FILENAME)), true);

    // Dual-locale byte-identical buildShelfL0Index
    const buildInLocale = (locale, outFile) => {
      const script = `
        import { buildShelfL0Index } from ${JSON.stringify(storePkgUrl)};
        buildShelfL0Index(${JSON.stringify(cartDir)}, { outPath: ${JSON.stringify(outFile)}, maxRunEntries: 16 });
      `;
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, LC_ALL: locale, LANG: locale },
      });
      return fs.readFileSync(outFile);
    };
    const bufC = buildInLocale('C', path.join(locDir, 'l0-c.bin'));
    const bufTr = buildInLocale('tr_TR.UTF-8', path.join(locDir, 'l0-tr.bin'));
    assert.equal(Buffer.compare(bufC, bufTr), 0, 'l0-routing.bin must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
    fs.rmSync(locDir, { recursive: true, force: true });
  }
});
