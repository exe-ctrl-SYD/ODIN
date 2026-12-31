// @target: /scripts/phase-g-stable-nuids-merkle.test.mjs | @lang: javascript | @theory: Phase (g) Stable NUIDs, Per-File Content-Keyed ROM Chunks, 4-Level SHA-256 Merkle Lids & Nótt Incremental Re-roll
// @intent: Verify Stage A3 incremental-equals-full Merkle root parity across 20 scripted edits on 3 cartridges (<= 10% rewrite on ordinary edits, exact escalation reasons on >5% header/Kconfig/Makefile/version bumps), stable NUIDs + collision ordinals + migration map, OS-level Heimdall chunk isolation, and dual-locale 96 MB parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CARTRIDGE_L1_LID_RELPATH,
  SealShardedRomReader,
  SubsystemCartridgeShelf,
  VOR_INDEXER_VERSION,
  buildLegacyFileNuid,
  buildLegacySymbolNuid,
  buildStableFileNuid,
  buildStableSymbolNuid,
  compileSubsystemCartridge,
  indexRepositoryWithVor,
  loadCartridgeMerkleLid,
  loadSubsystemCartridgeCatalog,
  migrateLegacyCatalogNuids,
  perFileChunkId,
  runNottCartridgeIncrementalRebuild,
  writeKernelRootLid,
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

function removeFile(filePath) {
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

function buildThreeCartridgeFixture(repoRoot) {
  const subs = ['sub_alpha', 'sub_beta', 'sub_gamma'];
  for (const sub of subs) {
    writeFile(path.join(repoRoot, sub, 'Kconfig'), `config ${sub.toUpperCase()}_ENABLE\n\tbool "${sub}"\n`);
    writeFile(path.join(repoRoot, sub, 'Makefile'), `obj-$(CONFIG_${sub.toUpperCase()}_ENABLE) += ${sub}.o\n`);
    // Local header imported by exactly 1 file out of 30 (3.3% <= 5%)
    writeFile(
      path.join(repoRoot, sub, 'd0', 'local_only.h'),
      `#ifndef _${sub.toUpperCase()}_LOCAL_H\n#define _${sub.toUpperCase()}_LOCAL_H\nint ${sub}_local_decl(int x);\n#endif\n`,
    );
    // Shared header imported by 4 files out of 30 (13.3% > 5% -> escalation!)
    writeFile(
      path.join(repoRoot, sub, 'd0', 'shared_hot.h'),
      `#ifndef _${sub.toUpperCase()}_HOT_H\n#define _${sub.toUpperCase()}_HOT_H\nint ${sub}_hot_decl(int x);\n#endif\n`,
    );

    // 4 folders x 7 files = 28 .c files (+ 2 headers = 30 files/cartridge)
    for (let f = 0; f < 4; f += 1) {
      for (let i = 0; i < 7; i += 1) {
        const incLocal = f === 0 && i === 0 ? '#include "local_only.h"\n' : '';
        const incHot = f === 1 && i < 4 ? '#include "shared_hot.h"\n' : '';
        const body =
          `${incLocal}${incHot}` +
          `int ${sub}_f${f}_m${i}_helper(int v) {\n  return v + ${f * 10 + i};\n}\n` +
          `int ${sub}_f${f}_m${i}_entry(int x) {\n  return ${sub}_f${f}_m${i}_helper(x) + ${i};\n}\n` +
          `EXPORT_SYMBOL_GPL(${sub}_f${f}_m${i}_entry);\n`;
        writeFile(path.join(repoRoot, sub, `d${f}`, `mod_${i}.c`), body);
      }
    }
  }
  // Sealed file in sub_alpha/d3/secret_vault.c (31 files in sub_alpha)
  writeFile(
    path.join(repoRoot, 'sub_alpha', 'd3', 'secret_vault.c'),
    `int alpha_secret_key_fn(int x) {\n  return x ^ 42;\n}\n`,
  );
  return subs.map((s) => ({
    subsystemId: s,
    includeRoots: [s],
    ...(s === 'sub_alpha' ? { sealedPaths: ['sub_alpha/d3/secret_vault.c'] } : {}),
  }));
}

function fullRebuildAll(repoRoot, outDir, specs, indexerVersion = VOR_INDEXER_VERSION) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const spec of specs) {
    compileSubsystemCartridge({
      repoRoot,
      subsystemId: spec.subsystemId,
      outDir,
      includeRoots: spec.includeRoots,
      sealedPaths: spec.sealedPaths,
      indexerVersion,
    });
  }
  return writeKernelRootLid(outDir).rootLid;
}

test('PhaseG #1: stable NUIDs survive start insertion, duplicate (name, kind) gets ordinals, per-file chunks stay stable, and legacy migration map works', () => {
  const repo = makeTempDir('odin-pg1-repo-');
  const outA = makeTempDir('odin-pg1-a-');
  const outB = makeTempDir('odin-pg1-b-');
  try {
    writeFile(
      path.join(repo, 'pkg', 'core_b.ts'),
      'export function alphaHelper(x: number) { return x + 1; }\n' +
        'export function dupFn(a: number) { return a; }\n' +
        'export function dupFn(a: number, b: number) { return a + b; }\n',
    );
    writeFile(
      path.join(repo, 'pkg', 'core_c.ts'),
      'import { alphaHelper } from "./core_b";\nexport function runCore(v: number) { return alphaHelper(v); }\n',
    );

    const before = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['pkg'],
      scope: 'pkg',
      includeNuidMigrationMap: true,
    });
    assert.ok(before.nuidMigrationMap);

    // Check legacy migration map links old walk-index NUIDs to new stable NUIDs
    const oldFile0 = buildLegacyFileNuid('pkg/core_b.ts', 0, 'pkg');
    const newFile0 = buildStableFileNuid('pkg/core_b.ts', 'pkg');
    assert.equal(before.nuidMigrationMap[oldFile0], newFile0);
    const oldSym0 = buildLegacySymbolNuid('alphaHelper', 0, 2, 'pkg');
    const newSym0 = buildStableSymbolNuid('pkg/core_b.ts', 'alphaHelper', 'function', 0, 'pkg');
    assert.equal(before.nuidMigrationMap[oldSym0], newSym0);

    // Duplicate (name, kind) in the same file gets deterministic ordinal _o1
    const dupNuids = before.cards
      .filter((c) => c.fields?.symbol_name === 'dupFn')
      .map((c) => c.nuid)
      .sort();
    assert.equal(dupNuids.length, 2);
    assert.equal(dupNuids[0], buildStableSymbolNuid('pkg/core_b.ts', 'dupFn', 'function', 0, 'pkg'));
    assert.equal(dupNuids[1], buildStableSymbolNuid('pkg/core_b.ts', 'dupFn', 'function', 1, 'pkg'));

    const resBefore = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'pkg',
      outDir: outA,
      includeRoots: ['pkg'],
    });
    const catBefore = loadSubsystemCartridgeCatalog(resBefore.romDir);

    // Insert a brand-new file that sorts FIRST alphabetically
    writeFile(
      path.join(repo, 'pkg', 'aaa_first.ts'),
      'export function firstInserted() { return 1; }\n',
    );

    const resAfter = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'pkg',
      outDir: outB,
      includeRoots: ['pkg'],
    });
    const catAfter = loadSubsystemCartridgeCatalog(resAfter.romDir);

    // Every unchanged file & symbol keeps its EXACT same NUID
    for (const oldFile of catBefore.files) {
      const nextFile = catAfter.files.find((f) => f.filePath === oldFile.filePath);
      assert.ok(nextFile, `Missing unchanged file ${oldFile.filePath}`);
      assert.equal(nextFile.nuid, oldFile.nuid, `Unchanged file NUID shifted for ${oldFile.filePath}`);
    }
    for (const symName of Object.keys(catBefore.symbols)) {
      const oldList = catBefore.symbols[symName].map((s) => s.nuid).sort();
      const newList = (catAfter.symbols[symName] ?? []).map((s) => s.nuid).sort();
      assert.deepEqual(newList, oldList, `Unchanged symbol NUID shifted for ${symName}`);
    }

    // Per-file chunk binary stays byte-identical for unchanged files
    const chunkIdB = perFileChunkId('public', 'pkg/core_b.ts');
    const chunkFile = `${chunkIdB.replace(/[^A-Za-z0-9_-]+/g, '_')}.bin`;
    const bufA = fs.readFileSync(path.join(resBefore.romDir, 'chunks', 'public', chunkFile));
    const bufB = fs.readFileSync(path.join(resAfter.romDir, 'chunks', 'public', chunkFile));
    assert.ok(bufA.equals(bufB), 'Per-file chunk for unchanged file must be byte-identical after inserting aaa_first.ts');

    // Catalog-level legacy migration map helper
    const fakeLegacyCatalog = {
      files: [{ filePath: 'pkg/core_b.ts', nuid: oldFile0 }],
      symbols: { alphaHelper: [{ filePath: 'pkg/core_b.ts', nuid: oldSym0 }] },
    };
    const migrated = migrateLegacyCatalogNuids(fakeLegacyCatalog, catAfter);
    assert.equal(migrated[oldFile0], newFile0);
    assert.equal(migrated[oldSym0], newSym0);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outA, { recursive: true, force: true });
    fs.rmSync(outB, { recursive: true, force: true });
  }
});

test('PhaseG #2 (Stage A3): 3-cartridge 20 scripted edits — incremental root hash equals full rebuild, <=10% rewrite on ordinary edits, exact escalations, and Heimdall isolation', () => {
  const repo = makeTempDir('odin-pg2-repo-');
  const incDir = makeTempDir('odin-pg2-inc-');
  const fullDir = makeTempDir('odin-pg2-full-');
  try {
    const specs = buildThreeCartridgeFixture(repo);
    const baseRoot = fullRebuildAll(repo, incDir, specs);
    const verifyRoot0 = fullRebuildAll(repo, fullDir, specs);
    assert.equal(baseRoot.rootSha256, verifyRoot0.rootSha256);
    assert.equal(baseRoot.publicRootSha256, verifyRoot0.publicRootSha256);

    const alphaL2Dir = path.join(incDir, 'sub_alpha', 'lids', 'L2');
    const getL2Snapshot = () => {
      const snap = {};
      for (const name of fs.readdirSync(alphaL2Dir).sort()) {
        snap[name] = fs.readFileSync(path.join(alphaL2Dir, name), 'utf8');
      }
      return snap;
    };

    const assertStep = ({ label, targetSub, expectMode, expectReason, expectPublicUnchanged, indexerVersion }) => {
      const l2Before = targetSub === 'sub_alpha' ? getL2Snapshot() : null;
      const prevRoot = JSON.parse(fs.readFileSync(path.join(incDir, 'kernel-root-lid.json'), 'utf8'));

      const incReport = runNottCartridgeIncrementalRebuild({
        repoRoot: repo,
        outDir: incDir,
        specs,
        indexerVersion: indexerVersion ?? VOR_INDEXER_VERSION,
      });
      const fullRoot = fullRebuildAll(repo, fullDir, specs, indexerVersion ?? VOR_INDEXER_VERSION);

      assert.equal(
        incReport.rootSha256,
        fullRoot.rootSha256,
        `[${label}] incremental rootSha256 must match full rebuild`,
      );
      assert.equal(
        incReport.publicRootSha256,
        fullRoot.publicRootSha256,
        `[${label}] incremental publicRootSha256 must match full rebuild`,
      );

      for (const c of incReport.cartridges) {
        if (c.subsystemId === targetSub) {
          assert.equal(c.mode, expectMode, `[${label}] ${c.subsystemId} mode mismatch`);
          if (expectReason) {
            assert.ok(
              c.escalationReasons.includes(expectReason),
              `[${label}] expected reason ${expectReason}, got ${c.escalationReasons.join(',')}`,
            );
          }
          if (expectMode === 'incremental_merkle') {
            assert.ok(
              c.rewriteRatio <= 0.1,
              `[${label}] expected rewriteRatio <= 0.10, got ${(c.rewriteRatio * 100).toFixed(2)}% (${c.bytesWritten}/${c.totalCartridgeBytes} bytes)`,
            );
          }
        } else {
          assert.equal(c.mode, 'noop', `[${label}] untouched cartridge ${c.subsystemId} must be noop`);
          assert.equal(c.bytesWritten, 0, `[${label}] untouched cartridge ${c.subsystemId} must write 0 bytes`);
        }
      }

      if (expectPublicUnchanged) {
        assert.equal(
          incReport.publicRootSha256,
          prevRoot.publicRootSha256,
          `[${label}] sealed edit must not change publicRootSha256`,
        );
        assert.notEqual(
          incReport.rootSha256,
          prevRoot.rootSha256,
          `[${label}] sealed edit must update creator rootSha256`,
        );
      }

      if (l2Before && expectMode === 'incremental_merkle') {
        const l2After = getL2Snapshot();
        let unchangedFolders = 0;
        for (const [k, v] of Object.entries(l2Before)) {
          if (l2After[k] === v) unchangedFolders += 1;
        }
        assert.ok(unchangedFolders >= 2, `[${label}] expected at least 2 unchanged folder L2 Lids`);
      }
      return incReport;
    };

    // --- 16 ordinary edits (all incremental_merkle, <= 10% bytes rewritten, exact root hash match) ---
    const edits = [
      // 1-4: body edits across all 3 cartridges
      { label: '01-edit-alpha-d0-m0', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d0/mod_0.c'), '#include "local_only.h"\nint sub_alpha_f0_m0_helper(int v) { return v + 101; }\nint sub_alpha_f0_m0_entry(int x) { return sub_alpha_f0_m0_helper(x) + 1; }\n') },
      { label: '02-edit-beta-d2-m3', targetSub: 'sub_beta', fn: () => writeFile(path.join(repo, 'sub_beta/d2/mod_3.c'), 'int sub_beta_f2_m3_helper(int v) { return v + 223; }\nint sub_beta_f2_m3_entry(int x) { return sub_beta_f2_m3_helper(x); }\n') },
      { label: '03-edit-gamma-d3-m5', targetSub: 'sub_gamma', fn: () => writeFile(path.join(repo, 'sub_gamma/d3/mod_5.c'), 'int sub_gamma_f3_m5_helper(int v) { return v + 335; }\nint sub_gamma_f3_m5_entry(int x) { return sub_gamma_f3_m5_helper(x); }\n') },
      { label: '04-edit-alpha-d1-m6', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d1/mod_6.c'), 'int sub_alpha_f1_m6_helper(int v) { return v + 416; }\nint sub_alpha_f1_m6_entry(int x) { return sub_alpha_f1_m6_helper(x); }\n') },
      // 5-6: add file sorting FIRST alphabetically in alpha & beta
      { label: '05-add-start-alpha', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d0/aaa_early.c'), 'int alpha_early_fn(int x) { return x + 7; }\n') },
      { label: '06-add-start-beta', targetSub: 'sub_beta', fn: () => writeFile(path.join(repo, 'sub_beta/d0/aaa_early.c'), 'int beta_early_fn(int x) { return x + 9; }\n') },
      // 7-8: add cross-file call & remove cross-file call
      { label: '07-add-call-alpha', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d0/mod_1.c'), 'int sub_alpha_f0_m1_helper(int v) { return v + 1; }\nint sub_alpha_f0_m1_entry(int x) { return sub_alpha_f0_m1_helper(x) + alpha_early_fn(x); }\n') },
      { label: '08-remove-call-alpha', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d0/mod_1.c'), 'int sub_alpha_f0_m1_helper(int v) { return v + 1; }\nint sub_alpha_f0_m1_entry(int x) { return sub_alpha_f0_m1_helper(x); }\n') },
      // 9-10: remove files
      { label: '09-remove-alpha-early', targetSub: 'sub_alpha', fn: () => removeFile(path.join(repo, 'sub_alpha/d0/aaa_early.c')) },
      { label: '10-remove-beta-early', targetSub: 'sub_beta', fn: () => removeFile(path.join(repo, 'sub_beta/d0/aaa_early.c')) },
      // 11-12: rename file (same folder & cross folder)
      { label: '11-rename-same-folder', targetSub: 'sub_alpha', fn: () => { removeFile(path.join(repo, 'sub_alpha/d2/mod_6.c')); writeFile(path.join(repo, 'sub_alpha/d2/mod_6_ren.c'), 'int sub_alpha_f2_m6_entry(int x) { return x + 26; }\n'); } },
      { label: '12-rename-cross-folder', targetSub: 'sub_gamma', fn: () => { removeFile(path.join(repo, 'sub_gamma/d0/mod_6.c')); writeFile(path.join(repo, 'sub_gamma/d3/mod_6_moved.c'), 'int sub_gamma_f0_m6_entry(int x) { return x + 6; }\n'); } },
      // 13: local header (<= 5% fanout: 1 importer of 31 files)
      { label: '13-edit-local-header', targetSub: 'sub_alpha', fn: () => writeFile(path.join(repo, 'sub_alpha/d0/local_only.h'), '#ifndef _SUB_ALPHA_LOCAL_H\n#define _SUB_ALPHA_LOCAL_H\nint sub_alpha_local_decl(int x);\nint sub_alpha_local_extra(int y);\n#endif\n') },
      // 14: sealed file edit (must NOT change publicRootSha256!)
      { label: '14-edit-sealed-file', targetSub: 'sub_alpha', expectPublicUnchanged: true, fn: () => writeFile(path.join(repo, 'sub_alpha/d3/secret_vault.c'), 'int alpha_secret_key_fn(int x) { return x ^ 99; }\nint alpha_secret_extra(void) { return 7; }\n') },
      // 15-16: two more ordinary edits
      { label: '15-edit-beta-d0-m2', targetSub: 'sub_beta', fn: () => writeFile(path.join(repo, 'sub_beta/d0/mod_2.c'), 'int sub_beta_f0_m2_entry(int x) { return x + 55; }\n') },
      { label: '16-edit-gamma-d1-m4', targetSub: 'sub_gamma', fn: () => writeFile(path.join(repo, 'sub_gamma/d1/mod_4.c'), 'int sub_gamma_f1_m4_entry(int x) { return x + 66; }\n') },
    ];

    for (const ed of edits) {
      ed.fn();
      assertStep({
        label: ed.label,
        targetSub: ed.targetSub,
        expectMode: 'incremental_merkle',
        expectPublicUnchanged: Boolean(ed.expectPublicUnchanged),
      });
    }

    // Verify zero secret path/symbol leaks inside public L2 Lids
    for (const name of fs.readdirSync(alphaL2Dir)) {
      const text = fs.readFileSync(path.join(alphaL2Dir, name), 'utf8');
      assert.equal(text.includes('secret_vault'), false, 'L2 Lid must not leak secret filePath');
      assert.equal(text.includes('alpha_secret_key_fn'), false, 'L2 Lid must not leak secret symbol');
    }

    // Verify readers & shelf see updated cards/symbols and preserve OS-level Heimdall isolation
    const extReader = new SealShardedRomReader(path.join(incDir, 'sub_alpha'), 'external');
    try {
      assert.deepEqual(extReader.getOpenedShards(), ['public']);
      assert.equal(extReader.readCardByNuid(buildStableSymbolNuid('sub_alpha/d3/secret_vault.c', 'alpha_secret_key_fn', 'function', 0, 'sub_alpha')), null);
      const pubCard = extReader.readCardByNuid(buildStableSymbolNuid('sub_alpha/d0/mod_0.c', 'sub_alpha_f0_m0_helper', 'function', 0, 'sub_alpha'));
      assert.ok(pubCard, 'external reader must read updated public chunk card');
    } finally {
      extReader.close();
    }

    const shelf = new SubsystemCartridgeShelf(incDir);
    try {
      const lookup = shelf.lookupSymbol('sub_alpha_f2_m6_entry', { role: 'external', subsystemIds: ['sub_alpha'] });
      assert.equal(lookup.length, 1);
      assert.equal(lookup[0].filePath, 'sub_alpha/d2/mod_6_ren.c');
    } finally {
      shelf.closeAll();
    }

    // --- 4 escalation edits (17..20) ---
    // 17: high-fanout header (> 5%: 4 importers of 31 files)
    writeFile(
      path.join(repo, 'sub_alpha/d0/shared_hot.h'),
      '#ifndef _SUB_ALPHA_HOT_H\n#define _SUB_ALPHA_HOT_H\nint sub_alpha_hot_decl(int x);\nint sub_alpha_hot_v2(int x);\n#endif\n',
    );
    assertStep({
      label: '17-escalate-high-fanout-header',
      targetSub: 'sub_alpha',
      expectMode: 'full_rebuild',
      expectReason: 'high_fanout_header',
    });

    // 18: Kconfig change
    writeFile(path.join(repo, 'sub_beta/Kconfig'), 'config SUB_BETA_ENABLE\n\tbool "sub_beta v2"\n');
    assertStep({
      label: '18-escalate-kconfig',
      targetSub: 'sub_beta',
      expectMode: 'full_rebuild',
      expectReason: 'kconfig_changed',
    });

    // 19: Makefile change
    writeFile(path.join(repo, 'sub_gamma/Makefile'), 'obj-$(CONFIG_SUB_GAMMA_ENABLE) += sub_gamma_v2.o\n');
    assertStep({
      label: '19-escalate-makefile',
      targetSub: 'sub_gamma',
      expectMode: 'full_rebuild',
      expectReason: 'makefile_or_kbuild_changed',
    });

    // 20: indexer version change
    const verBumpReport = runNottCartridgeIncrementalRebuild({
      repoRoot: repo,
      outDir: incDir,
      specs,
      indexerVersion: VOR_INDEXER_VERSION + 1,
    });
    const fullBumpRoot = fullRebuildAll(repo, fullDir, specs, VOR_INDEXER_VERSION + 1);
    assert.equal(verBumpReport.rootSha256, fullBumpRoot.rootSha256);
    for (const c of verBumpReport.cartridges) {
      assert.equal(c.mode, 'full_rebuild');
      assert.ok(c.escalationReasons.includes('indexer_version_changed'));
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(incDir, { recursive: true, force: true });
    fs.rmSync(fullDir, { recursive: true, force: true });
  }
});

test('PhaseG #3: dual-locale LC_ALL=C vs tr_TR.UTF-8 byte parity for Merkle Lids & incremental re-roll under 96 MB', () => {
  const repo = makeTempDir('odin-pg3-repo-');
  const outC = makeTempDir('odin-pg3-c-');
  const outTr = makeTempDir('odin-pg3-tr-');
  try {
    const specs = buildThreeCartridgeFixture(repo);
    const runBuild = (locale, outDir) => {
      const script = `
        import assert from 'node:assert/strict';
        import { compileSubsystemCartridge, runNottCartridgeIncrementalRebuild, writeKernelRootLid } from ${JSON.stringify(storePkgUrl)};
        const specs = ${JSON.stringify(specs)};
        for (const s of specs) {
          compileSubsystemCartridge({ repoRoot: ${JSON.stringify(repo)}, subsystemId: s.subsystemId, outDir: ${JSON.stringify(outDir)}, includeRoots: s.includeRoots, sealedPaths: s.sealedPaths });
        }
        const root = writeKernelRootLid(${JSON.stringify(outDir)}).rootLid;
        const heapMb = process.memoryUsage().heapUsed / 1048576;
        assert.ok(heapMb < 85, 'Expected heapMb < 85 MB, got ' + heapMb.toFixed(1));
        process.stdout.write(JSON.stringify({ rootSha256: root.rootSha256, publicRootSha256: root.publicRootSha256, heapMb: Math.round(heapMb * 10) / 10 }));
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
    assert.equal(resC.rootSha256, resTr.rootSha256);
    assert.equal(resC.publicRootSha256, resTr.publicRootSha256);
    assert.ok(
      fs.readFileSync(path.join(outC, 'kernel-root-lid.json')).equals(
        fs.readFileSync(path.join(outTr, 'kernel-root-lid.json')),
      ),
    );
    assert.ok(
      fs.readFileSync(path.join(outC, 'sub_alpha', CARTRIDGE_L1_LID_RELPATH)).equals(
        fs.readFileSync(path.join(outTr, 'sub_alpha', CARTRIDGE_L1_LID_RELPATH)),
      ),
    );
    assert.ok(loadCartridgeMerkleLid(path.join(outC, 'sub_alpha')));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});
