// @target: /scripts/wave-b-multivolume-and-spill.test.mjs [new file] | @lang: javascript | @theory: Wave B Streaming Multi-Volume Routing, L0 File Parity & Continuation Spill Pages
// @intent: Verify B1 (thin multi-volume root catalog with zero vol_XXX flattening), B2 (streaming L0 index + L0_FILE_PARITY_GAP + legacy migration fixture), B3 (symbols/seams/unresolved continuation spill pages with Heimdall isolation and opt-in preview caps), and dual-locale byte parity under 96 MB heap.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME,
  SHELF_L0_INDEX_FILENAME,
  ShelfL0Error,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSubsystemCartridge,
  loadCartridgeStackManifest,
  loadSubsystemCartridgeCatalog,
  readCartridgeContinuationPages,
} from '../packages/core-store-json/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave B1 & B2: thin multi-volume root catalog, L0 streaming parity, non-L0 fallback, hydrateWorkingSet, and call-bridge rollup', () => {
  const repo = makeTempDir('odin-wb-mv-repo-');
  const out = makeTempDir('odin-wb-mv-out-');
  try {
    for (let i = 0; i < 36; i += 1) {
      const idx = String(i).padStart(3, '0');
      const extraCall = i > 0 ? `  kern_fn_${String(i - 1).padStart(3, '0')}(x);\n` : '';
      writeFile(
        path.join(repo, `kern/mod_${idx}.c`),
        `int kern_fn_${idx}(int x) {\n${extraCall}  return x + ${i};\n}\nEXPORT_SYMBOL_GPL(kern_fn_${idx});\n`,
      );
    }

    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'kern',
      outDir: out,
      includeRoots: ['kern'],
      enableMultiVolume: true,
      volumeBudget: {
        minVolumeBytes: 1024,
        targetVolumeBytes: 8192,
        maxVolumeBytes: 16384,
        maxFilesPerVolume: 10,
        maxSymbolsPerVolume: 500,
        maxUnresolvedCallsPerVolume: 4096,
      },
    });
    assert.equal(report.ok, true);
    assert.equal(report.routedViaVolumes, true);
    assert.ok(report.volumeCount >= 4, `expected >= 4 volumes, got ${report.volumeCount}`);
    assert.equal(report.fileCount, 36);

    // B1: Root catalog MUST be thin (zero flattened files or symbols)
    const rootCatRaw = fs.readFileSync(report.catalogPath, 'utf8');
    const rootCat = JSON.parse(rootCatRaw);
    assert.equal(rootCat.routedViaVolumes, true);
    assert.equal(rootCat.fileCount, 36);
    assert.equal(rootCat.files.length, 0, 'root multi-volume catalog must not duplicate files[]');
    assert.equal(Object.keys(rootCat.symbols).length, 0, 'root multi-volume catalog must not duplicate symbols{}');
    assert.ok(rootCatRaw.length < 4096, `expected thin root catalog < 4096 B, got ${rootCatRaw.length} B`);

    // B2: L0 index streams volumes and asserts exact file-entry parity
    const l0 = buildShelfL0Index(out);
    assert.equal(l0.ok, true);
    assert.equal(l0.fileEntryCount, 36);
    assert.equal(l0.totalCatalogFileCount, 36);
    assert.equal(l0.fileKeyCount, 36);

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      // With L0
      const l0Sym = shelf.querySymbolWithHonesty('kern_fn_035', { role: 'external', autoMount: false, useL0Index: true });
      assert.equal(l0Sym.usedL0Index, true);
      assert.equal(l0Sym.hits.length, 1);

      // Without L0 (fallback must stream volumes via forEachVolumeCatalog)
      const fbSym = shelf.querySymbolWithHonesty('kern_fn_035', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(fbSym.usedL0Index, false);
      assert.equal(fbSym.hits.length, 1);
      assert.equal(fbSym.hits[0].nuid, l0Sym.hits[0].nuid);

      const fbFile = shelf.queryFileWithHonesty('kern/mod_022.c', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(fbFile.hits.length, 1);

      const fbSymPref = shelf.querySymbolPrefixWithHonesty('kern_fn_03', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(fbSymPref.hits.length, 6, 'expected kern_fn_030..035 across fallback volumes');

      const fbFilePref = shelf.queryFilePrefixWithHonesty('kern/mod_03', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(fbFilePref.hits.length, 6, 'expected mod_030..035 across fallback volumes');

      const fbNuid = shelf.lookupNuid(l0Sym.hits[0].nuid, { role: 'external', autoMount: false, useL0Index: false });
      assert.ok(fbNuid && fbNuid.nuid === l0Sym.hits[0].nuid);

      // hydrateWorkingSet across volumes
      const mockWorld = { cards: new Map() };
      const hyd = shelf.hydrateWorkingSet('kern', mockWorld, {
        role: 'external',
        symbolNames: ['kern_fn_000', 'kern_fn_035'],
        filePaths: ['kern/mod_015.c'],
      });
      assert.equal(hyd.hydratedCount, 3);
      assert.equal(mockWorld.cards.size, 3);

      // Call bridge rollup streams per-volume catalogs & call-links
      const bridges = shelf.buildCallBridgeRollup({ role: 'external' });
      assert.equal(bridges.conservationOk, true);
      assert.ok(
        bridges.totalAccountedEdges >= 30,
        `expected >= 30 accounted call edges across volumes, got ${bridges.totalAccountedEdges}`,
      );
    } finally {
      shelf.closeAll();
    }

    // B2 negative test: missing volume catalog throws L0_FILE_PARITY_GAP
    const missingVolCat = path.join(report.romDir, 'vol_002', 'cartridge-catalog.json');
    const savedVolCat = fs.readFileSync(missingVolCat);
    fs.unlinkSync(missingVolCat);
    assert.throws(
      () => buildShelfL0Index(out),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_FILE_PARITY_GAP',
    );
    fs.writeFileSync(missingVolCat, savedVolCat);

    // B2 negative test: root fileCount mismatch throws L0_FILE_PARITY_GAP
    const tamperedRoot = { ...rootCat, fileCount: 37 };
    fs.writeFileSync(report.catalogPath, `${JSON.stringify(tamperedRoot)}\n`, 'utf8');
    assert.throws(
      () => buildShelfL0Index(out),
      (err) => err instanceof ShelfL0Error && err.code === 'L0_FILE_PARITY_GAP',
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave B2 migration: pre-Wave-B legacy multi-volume fixture with inline files/symbols still opens cleanly', () => {
  const repo = makeTempDir('odin-wb-mig-repo-');
  const out = makeTempDir('odin-wb-mig-out-');
  try {
    for (let i = 0; i < 6; i += 1) {
      writeFile(
        path.join(repo, `leg/m_${i}.c`),
        `int leg_fn_${i}(void) { return ${i}; }\n`,
      );
    }
    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'leg',
      outDir: out,
      includeRoots: ['leg'],
      enableMultiVolume: true,
      volumeBudget: {
        minVolumeBytes: 128,
        targetVolumeBytes: 512,
        maxVolumeBytes: 4096,
        maxFilesPerVolume: 3,
        maxSymbolsPerVolume: 100,
        maxUnresolvedCallsPerVolume: 4096,
      },
    });
    const sm = loadCartridgeStackManifest(report.romDir);
    const rootCat = loadSubsystemCartridgeCatalog(report.romDir);
    // Simulate a pre-Wave-B flattened root catalog (no routedViaVolumes, inline files & symbols)
    const legacyFiles = [];
    const legacySymbols = {};
    for (const v of sm.volumes) {
      const vc = loadSubsystemCartridgeCatalog(path.join(report.romDir, v.relDir));
      legacyFiles.push(...vc.files);
      for (const [k, list] of Object.entries(vc.symbols)) {
        legacySymbols[k] = [...(legacySymbols[k] ?? []), ...list];
      }
    }
    const legacyRoot = { ...rootCat, files: legacyFiles, symbols: legacySymbols };
    delete legacyRoot.routedViaVolumes;
    fs.writeFileSync(report.catalogPath, `${JSON.stringify(legacyRoot)}\n`, 'utf8');

    const l0 = buildShelfL0Index(out);
    assert.equal(l0.ok, true);
    assert.equal(l0.fileEntryCount, 6);
    assert.equal(l0.totalCatalogFileCount, 6);

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const hits = shelf.querySymbolWithHonesty('leg_fn_5', { role: 'external', autoMount: false, useL0Index: false });
      assert.equal(hits.hits.length, 1);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave B3: continuation spill pages capture overflow symbols, seams, and unresolved calls with Heimdall isolation and opt-in caps', () => {
  const repo = makeTempDir('odin-wb-spill-repo-');
  const out = makeTempDir('odin-wb-spill-out-');
  try {
    const bigCLines = [];
    for (let i = 0; i < 600; i += 1) {
      bigCLines.push(`int pub_fn_${i}(void) { return ext_unres_${i % 120}(); }`);
    }
    const seamLines = [];
    for (let i = 0; i < 50; i += 1) {
      seamLines.push(`int pub_seam_${i}(void) { return IS_ENABLED(CONFIG_WB_SEAM_${i}); }`);
    }
    const secretLines = [];
    for (let i = 0; i < 600; i += 1) {
      secretLines.push(`int secret_spill_fn_${i}(void) { return ${i}; }`);
    }
    writeFile(path.join(repo, 'sub/big.c'), `${bigCLines.join('\n')}\n`);
    writeFile(path.join(repo, 'sub/seams.c'), `${seamLines.join('\n')}\n`);
    writeFile(path.join(repo, 'sub/secret_big.c'), `${secretLines.join('\n')}\n`);

    // Default build (no explicit preview cap): spills overflow instead of dropping!
    const spilled = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub_spill',
      outDir: out,
      includeRoots: ['sub'],
      sealedPaths: ['sub/secret_big.c'],
      volumeBudget: {
        minVolumeBytes: 1024,
        targetVolumeBytes: 8192,
        maxVolumeBytes: 16 * 1024 * 1024,
        maxFilesPerVolume: 250,
        maxSymbolsPerVolume: 8000,
        maxUnresolvedCallsPerVolume: 64,
      },
    });
    assert.equal(spilled.indexStatus, 'INDEXED');
    assert.equal(spilled.symbolsTruncated, false);
    assert.equal(spilled.seamsTruncated, false);
    assert.equal(spilled.consumedKsymsTruncated, false);
    assert.equal(spilled.unresolvedDroppedCount, 0);
    assert.equal(spilled.spilledSymbolsCount, 88, 'expected 600 - 512 spilled public symbols');
    assert.equal(spilled.spilledSeamsCount, 10, 'expected 50 - 40 spilled public seams');
    assert.equal(spilled.spilledUnresolvedCount, 56, 'expected 120 - 64 spilled unresolved calls');
    assert.ok(Array.isArray(spilled.continuationPages) && spilled.continuationPages.length >= 3);

    // Public reader sees ALL public spilled entries and ZERO secret entries
    const pubSym = readCartridgeContinuationPages(spilled.romDir, { kind: 'symbols', role: 'external' });
    assert.equal(pubSym.entries.length, 88);
    assert.equal(pubSym.entries.some((e) => String(e.name).startsWith('secret_spill_fn_')), false);
    assert.equal(pubSym.entries.some((e) => e.name === 'pub_fn_599'), true);

    const pubSeams = readCartridgeContinuationPages(spilled.romDir, { kind: 'seams', role: 'external' });
    assert.equal(pubSeams.entries.length, 10);
    assert.equal(pubSeams.entries.some((e) => e.key === 'kconfig:CONFIG_WB_SEAM_49'), true);

    const pubUnres = readCartridgeContinuationPages(spilled.romDir, { kind: 'unresolved', role: 'external' });
    assert.equal(pubUnres.entries.length, 56);
    assert.equal(pubUnres.entries.some((e) => e.symbol === 'ext_unres_99'), true);

    // Secret continuation pages exist on disk (in root or volume dir) and are visible only to creator
    const spillManifest = loadCartridgeStackManifest(spilled.romDir);
    const hasSecretMeta =
      fs.existsSync(path.join(spilled.romDir, CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME)) ||
      (spillManifest?.volumes ?? []).some((v) =>
        fs.existsSync(path.join(spilled.romDir, v.relDir, CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME)),
      );
    assert.ok(hasSecretMeta, 'expected secret-continuation-pages.json in cartridge or volume directory');
    const creatorSym = readCartridgeContinuationPages(spilled.romDir, { kind: 'symbols', role: 'creator' });
    assert.equal(creatorSym.entries.length, 88 + 88);
    assert.equal(creatorSym.entries.some((e) => e.name === 'secret_spill_fn_599'), true);

    // Explicit opt-in preview cap preserves TRUNCATED honesty flags
    const capped = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub_capped',
      outDir: out,
      includeRoots: ['sub'],
      sealedPaths: ['sub/secret_big.c'],
      maxUnresolvedCalls: 32,
      disableContinuationSpill: true,
    });
    assert.equal(capped.indexStatus, 'TRUNCATED');
    assert.equal(capped.symbolsTruncated, true);
    assert.equal(capped.seamsTruncated, true);
    assert.equal(capped.consumedKsymsTruncated, true);
    assert.ok(
      capped.unresolvedDroppedCount >= 88,
      `expected unresolvedDroppedCount >= 88, got ${capped.unresolvedDroppedCount}`,
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave B dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) on thin multi-volume root, l0-routing.bin, and continuation pages', () => {
  const repo = makeTempDir('odin-wb-loc-repo-');
  const outC = makeTempDir('odin-wb-loc-c-');
  const outTr = makeTempDir('odin-wb-loc-tr-');
  try {
    const names = ['Alpha_Init.c', 'alpha_io.c', 'Index_Item.c', 'index_item.c', 'Zed_End.c', 'zed_aux.c'];
    for (let i = 0; i < names.length; i += 1) {
      writeFile(
        path.join(repo, `sub/${names[i]}`),
        `int fn_loc_${i}(void) { return ext_loc_${i}() + IS_ENABLED(CONFIG_LOC_${i}); }\n`,
      );
    }
    const bigLines = [];
    for (let i = 0; i < 530; i += 1) bigLines.push(`int big_loc_${i}(void) { return ${i}; }`);
    writeFile(path.join(repo, 'sub/Big_Spill.c'), `${bigLines.join('\n')}\n`);

    const runBuild = (locale, outDir) => {
      const script = `
        import { compileSubsystemCartridge, buildShelfL0Index } from ${JSON.stringify(storePkgUrl)};
        const r = compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'sub',
          outDir: ${JSON.stringify(outDir)},
          includeRoots: ['sub'],
          enableMultiVolume: true,
          volumeBudget: { minVolumeBytes: 128, targetVolumeBytes: 512, maxVolumeBytes: 65536, maxFilesPerVolume: 3, maxSymbolsPerVolume: 800, maxUnresolvedCallsPerVolume: 4096 },
        });
        const l0 = buildShelfL0Index(${JSON.stringify(outDir)});
        process.stdout.write(JSON.stringify({ volumeCount: r.volumeCount, spilledSymbolsCount: r.spilledSymbolsCount, fingerprint: l0.fingerprint }));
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
      fs.readFileSync(path.join(outC, 'sub', 'cartridge-catalog.json')).equals(
        fs.readFileSync(path.join(outTr, 'sub', 'cartridge-catalog.json')),
      ),
    );
    assert.ok(
      fs.readFileSync(path.join(outC, 'sub', 'stack-manifest.json')).equals(
        fs.readFileSync(path.join(outTr, 'sub', 'stack-manifest.json')),
      ),
    );
    assert.ok(
      fs.readFileSync(path.join(outC, SHELF_L0_INDEX_FILENAME)).equals(
        fs.readFileSync(path.join(outTr, SHELF_L0_INDEX_FILENAME)),
      ),
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});
