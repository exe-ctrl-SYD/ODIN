// @target: /scripts/wave4-boundaries-and-extractors.test.mjs | @lang: javascript | @theory: Wave 4 K-Way External Boundary Merge, MAIN_BUS Hysteresis & Language-Class Extractors
// @intent: Verify W4-01..W4-04: BFS transitive #include rebuild escalation and <=3% incremental rewriteRatio with exact merkleLidSha256 & L3 parity, static:<repoRelPath>:<name> AST qualification with zero static-symbol boundary collisions, O(N log k) k-way external boundary merge with stackLidSha256 cache skip, MAIN_BUS posting-list hysteresis (16 promote / 12 demote / 256 count-only), C/C++ + JS/TS (ESM & CJS) + Python + ODIN self-shelf boundary extractors, dual-locale byte parity, and MCP tools/list ceilings under 96 MB.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  BOUNDARY_CACHE_DIRNAME,
  DEFAULT_MAIN_BUS_DEMOTE_THRESHOLD,
  DEFAULT_MAIN_BUS_PROMOTE_THRESHOLD,
  MAIN_BUS_MAX_LIST,
  SubsystemCartridgeShelf,
  classifyMainBusSymbolWithHysteresis,
  collectTransitiveHeaderImporters,
  compileSubsystemCartridge,
  extractSourceFileAst,
  loadCartridgeMerkleLid,
  loadSubsystemCartridgeCatalog,
  qualifyStaticSymbolName,
  runNottCartridgeIncrementalRebuild,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave4 #1 (W4-04): BFS transitive header escalation and incremental <=3% rewriteRatio with exact merkleLidSha256 & L3 parity', () => {
  const repo = makeTempDir('odin-w4-bfs-repo-');
  const outInc = makeTempDir('odin-w4-bfs-inc-');
  const outFull = makeTempDir('odin-w4-bfs-full-');
  try {
    writeFile(path.join(repo, 'sub/include/leaf.h'), 'int leaf_val(void);\n');
    writeFile(path.join(repo, 'sub/include/mid.h'), '#include "leaf.h"\nint mid_val(void);\n');
    writeFile(path.join(repo, 'sub/src/user.c'), '#include "../include/mid.h"\nint use_mid(void) { return leaf_val() + mid_val(); }\n');
    for (let i = 0; i < 45; i += 1) {
      const fns = [];
      for (let j = 0; j < 20; j += 1) {
        fns.push(`int mod_fn_${i}_${j}(int x) { return x + ${i * 20 + j}; }`);
      }
      writeFile(
        path.join(repo, `sub/src/mod_${String(i).padStart(2, '0')}.c`),
        fns.join('\n') + '\n',
      );
    }

    const spec = { subsystemId: 'sub', includeRoots: ['sub'], maxFiles: 100 };
    const init = runNottCartridgeIncrementalRebuild({ repoRoot: repo, outDir: outInc, specs: [spec] });
    assert.equal(init.ok, true);

    // 1. Ordinary non-header edit -> incremental_merkle, rewriteRatio <= 0.03, exact parity vs fresh full rebuild
    writeFile(
      path.join(repo, 'sub/src/mod_00.c'),
      'int mod_fn_0_0(int x) { return x + 999; }\n',
    );
    const incRes = runNottCartridgeIncrementalRebuild({ repoRoot: repo, outDir: outInc, specs: [spec] });
    const fullRes = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub',
      outDir: outFull,
      includeRoots: ['sub'],
      maxFiles: 100,
    });
    const r0 = incRes.cartridges[0];
    assert.equal(r0.mode, 'incremental_merkle');
    assert.ok(r0.rewriteRatio <= 0.03, `expected rewriteRatio <= 0.03, got ${r0.rewriteRatio}`);
    assert.equal(r0.publicLidSha256, fullRes.merkleLidSha256);

    const incL1 = loadCartridgeMerkleLid(path.join(outInc, 'sub'));
    const fullL1 = loadCartridgeMerkleLid(path.join(outFull, 'sub'));
    assert.equal(incL1.publicLidSha256, fullL1.publicLidSha256);
    assert.equal(incL1.lidSha256, fullL1.lidSha256);

    // 2. Mutate nested header leaf.h -> BFS finds mid.h & user.c and escalates to full_rebuild
    writeFile(path.join(repo, 'sub/include/leaf.h'), 'int leaf_val(void);\nint leaf_extra(void);\n');
    const hdrRes = runNottCartridgeIncrementalRebuild({ repoRoot: repo, outDir: outInc, specs: [spec] });
    const h0 = hdrRes.cartridges[0];
    assert.equal(h0.mode, 'full_rebuild');
    assert.ok(
      h0.escalationReasons.includes('high_fanout_header'),
      `expected high_fanout_header, got ${JSON.stringify(h0.escalationReasons)}`,
    );

    // Unit check of BFS helper
    const bfs = collectTransitiveHeaderImporters(
      ['include/leaf.h'],
      new Map([
        ['include/mid.h', ['leaf.h']],
        ['src/user.c', ['../include/mid.h']],
        ['src/unrelated.c', ['other.h']],
      ]),
      40,
      50,
    );
    assert.equal(bfs.nestedHeaderDetected, true);
    assert.deepEqual(bfs.nestedHeaders, ['include/mid.h']);
    assert.equal(bfs.headerImportersCountByPath['include/leaf.h'], 2);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outInc, { recursive: true, force: true });
    fs.rmSync(outFull, { recursive: true, force: true });
  }
});

test('Wave4 #2 (W4-03): static symbols are qualified as static:<relPath>:<name> and excluded from cross-stack boundaries', () => {
  const repo = makeTempDir('odin-w4-stat-repo-');
  const out = makeTempDir('odin-w4-stat-out-');
  try {
    // Verify AST qualification directly across C, TS/JS, and Python
    const cAst = extractSourceFileAst('sub_a/a.c', 'static int shared_local_helper(void) { return 1; }\nint public_c_api(void) { return shared_local_helper(); }\n');
    const cStatic = cAst.symbols.find((s) => s.name === 'shared_local_helper');
    const cPublic = cAst.symbols.find((s) => s.name === 'public_c_api');
    assert.equal(cStatic.visibility, 'static');
    assert.equal(cStatic.qualifiedName, qualifyStaticSymbolName('sub_a/a.c', 'shared_local_helper'));
    assert.equal(cPublic.visibility, 'public');

    const tsAst = extractSourceFileAst('sub_a/mod.ts', 'function internalHelper() { return 1; }\nexport function publicTsApi() { return internalHelper(); }\n');
    const tsStatic = tsAst.symbols.find((s) => s.name === 'internalHelper');
    const tsPublic = tsAst.symbols.find((s) => s.name === 'publicTsApi');
    assert.equal(tsStatic.visibility, 'static');
    assert.equal(tsStatic.qualifiedName, 'static:sub_a/mod.ts:internalHelper');
    assert.equal(tsPublic.visibility, 'public');

    const pyAst = extractSourceFileAst('sub_a/mod.py', 'def _priv_helper():\n    return 1\ndef pub_py_api():\n    return _priv_helper()\n');
    const pyStatic = pyAst.symbols.find((s) => s.name === '_priv_helper');
    const pyPublic = pyAst.symbols.find((s) => s.name === 'pub_py_api');
    assert.equal(pyStatic.visibility, 'static');
    assert.equal(pyStatic.qualifiedName, 'static:sub_a/mod.py:_priv_helper');
    assert.equal(pyPublic.visibility, 'public');

    // Two subsystems with duplicate static helpers + one real exported cross-stack function
    writeFile(
      path.join(repo, 'sub_a/a.c'),
      'static int dup_helper(void) { return 1; }\nint real_api(void) { return dup_helper(); }\nEXPORT_SYMBOL(real_api);\n',
    );
    writeFile(
      path.join(repo, 'sub_b/b.c'),
      'static int dup_helper(void) { return 2; }\nint caller_b(void) { return dup_helper() + real_api(); }\n',
    );
    compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'sub_a', outDir: out, includeRoots: ['sub_a'] });
    compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'sub_b', outDir: out, includeRoots: ['sub_b'] });

    const catA = loadSubsystemCartridgeCatalog(path.join(out, 'sub_a'));
    assert.equal(catA.exportedKsyms.includes('dup_helper'), false);
    assert.equal(catA.symbols.dup_helper[0].visibility, 'static');
    assert.equal(catA.symbols.dup_helper[0].qualifiedName, 'static:sub_a/a.c:dup_helper');

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const bounds = shelf.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(bounds.matchedKsyms.some((m) => m.symbol === 'dup_helper'), false);
      assert.equal(bounds.mainBus.some((m) => m.symbol === 'dup_helper'), false);
      assert.ok(bounds.matchedKsyms.some((m) => m.symbol === 'real_api'));
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave4 #3 (W4-01, W4-02): k-way cache skips unchanged stacks and MAIN_BUS hysteresis avoids 15<->16 flapping', () => {
  const repo = makeTempDir('odin-w4-bus-repo-');
  const out = makeTempDir('odin-w4-bus-out-');
  try {
    assert.equal(DEFAULT_MAIN_BUS_PROMOTE_THRESHOLD, 16);
    assert.equal(DEFAULT_MAIN_BUS_DEMOTE_THRESHOLD, 12);
    assert.equal(MAIN_BUS_MAX_LIST, 256);

    // 1 producer + 16 consumers -> promoted to MAIN_BUS
    writeFile(path.join(repo, 'hub_prod/p.c'), 'int hub_sym(void) { return 42; }\nEXPORT_SYMBOL(hub_sym);\n');
    compileSubsystemCartridge({ repoRoot: repo, subsystemId: 'hub_prod', outDir: out, includeRoots: ['hub_prod'] });
    for (let i = 0; i < 16; i += 1) {
      const id = `cons_${String(i).padStart(2, '0')}`;
      writeFile(path.join(repo, `${id}/c.c`), `int call_${i}(void) { return hub_sym(); }\n`);
      compileSubsystemCartridge({ repoRoot: repo, subsystemId: id, outDir: out, includeRoots: [id] });
    }

    const shelf1 = new SubsystemCartridgeShelf(out);
    try {
      const b1 = shelf1.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(b1.mergeStats.algorithm, 'kway_merge');
      assert.equal(b1.mergeStats.totalStacks, 17);
      assert.equal(b1.mergeStats.recomputedStacks, 17);
      assert.equal(b1.mergeStats.cachedStacksSkipped, 0);
      assert.ok(b1.mainBus.some((m) => m.symbol === 'hub_sym' && m.consumerCount === 16 && m.countOnly === false));
      assert.equal(b1.matchedKsyms.some((m) => m.symbol === 'hub_sym'), false);
    } finally {
      shelf1.closeAll();
    }

    // Fresh shelf instance hits .boundary-cache/ and skips all 17 unchanged stacks
    const shelf2 = new SubsystemCartridgeShelf(out);
    try {
      const b2 = shelf2.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(b2.mergeStats.cachedStacksSkipped, 17);
      assert.equal(b2.mergeStats.recomputedStacks, 0);
      assert.ok(b2.mainBus.some((m) => m.symbol === 'hub_sym'));
    } finally {
      shelf2.closeAll();
    }

    // Remove 3 consumers (16 -> 13): hysteresis keeps hub_sym on MAIN_BUS (> 12)
    for (let i = 13; i < 16; i += 1) {
      fs.rmSync(path.join(out, `cons_${String(i).padStart(2, '0')}`), { recursive: true, force: true });
    }
    const shelf3 = new SubsystemCartridgeShelf(out);
    try {
      const b3 = shelf3.analyzeCrossCartridgeBoundaries('creator');
      assert.ok(b3.mainBus.some((m) => m.symbol === 'hub_sym' && m.consumerCount === 13));
      assert.equal(b3.mergeStats.mainBusDemotedCount, 0);
    } finally {
      shelf3.closeAll();
    }

    // Remove 1 more consumer (13 -> 12): demotes back to matchedKsyms (<= 12)
    fs.rmSync(path.join(out, 'cons_12'), { recursive: true, force: true });
    const shelf4 = new SubsystemCartridgeShelf(out);
    try {
      const b4 = shelf4.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(b4.mainBus.some((m) => m.symbol === 'hub_sym'), false);
      assert.ok(b4.matchedKsyms.some((m) => m.symbol === 'hub_sym' && m.consumers.length === 12));
      assert.equal(b4.mergeStats.mainBusDemotedCount, 1);
    } finally {
      shelf4.closeAll();
    }

    // MAIN_BUS_MAX_LIST count-only summary (> 256)
    const manyConsumers = Array.from({ length: 260 }, (_, i) => `c_${i}`);
    const bigBus = classifyMainBusSymbolWithHysteresis('mega_sym', ['p0'], manyConsumers, new Set());
    assert.equal(bigBus.isMainBus, true);
    assert.equal(bigBus.promoted, true);
    assert.equal(bigBus.entry.countOnly, true);
    assert.equal(bigBus.entry.producerStacks.length, 0);
    assert.equal(bigBus.entry.consumerStacks.length, 0);
    assert.equal(bigBus.entry.consumerCount, 260);
    assert.equal(bigBus.entry.totalCount, 261);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave4 #4 (W4-04): C/C++, JS/TS (ESM & CJS), Python extractors and ODIN self-shelf emit non-zero cross-boundary links', () => {
  const repo = makeTempDir('odin-w4-lang-repo-');
  const out = makeTempDir('odin-w4-lang-out-');
  const selfOut = makeTempDir('odin-w4-self-out-');
  try {
    // C/C++ (.hpp prototype + .cpp extern, zero EXPORT_SYMBOL)
    writeFile(path.join(repo, 'cpp_lib/api.hpp'), 'int cpp_engine_run(int mode);\n');
    writeFile(path.join(repo, 'cpp_lib/api.cpp'), 'int cpp_engine_run(int mode) { return mode * 2; }\n');
    writeFile(path.join(repo, 'cpp_app/main.cpp'), 'extern int cpp_engine_run(int mode);\nint app_main() { return cpp_engine_run(1); }\n');

    // JS/TS (ESM + CJS)
    writeFile(path.join(repo, 'ts_lib/index.ts'), 'export function computeWave(n: number) { return n + 1; }\n');
    writeFile(path.join(repo, 'ts_app/use.ts'), "import { computeWave } from '../ts_lib/index';\nexport const out = computeWave(3);\n");
    writeFile(path.join(repo, 'cjs_lib/helper.js'), 'function cjsFormat(x) { return String(x); }\nmodule.exports = { cjsFormat };\n');
    writeFile(path.join(repo, 'cjs_app/run.js'), "const { cjsFormat } = require('../cjs_lib/helper');\nmodule.exports.res = cjsFormat(1);\n");

    // Python
    writeFile(path.join(repo, 'py_lib/calc.py'), 'def py_score(x):\n    return x * 10\n');
    writeFile(path.join(repo, 'py_app/driver.py'), 'from py_lib.calc import py_score\ndef run_driver():\n    return py_score(2)\n');

    for (const sub of ['cpp_lib', 'cpp_app', 'ts_lib', 'ts_app', 'cjs_lib', 'cjs_app', 'py_lib', 'py_app']) {
      compileSubsystemCartridge({ repoRoot: repo, subsystemId: sub, outDir: out, includeRoots: [sub] });
    }

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const b = shelf.analyzeCrossCartridgeBoundaries('creator');
      assert.ok(b.boundaryByLanguage.c_cpp > 0, `expected c_cpp boundaries > 0, got ${JSON.stringify(b.boundaryByLanguage)}`);
      assert.ok(b.boundaryByLanguage.js_ts >= 2, `expected js_ts boundaries >= 2 (ESM+CJS), got ${JSON.stringify(b.boundaryByLanguage)}`);
      assert.ok(b.boundaryByLanguage.python > 0, `expected python boundaries > 0, got ${JSON.stringify(b.boundaryByLanguage)}`);
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'cpp_engine_run'));
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'computeWave'));
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'cjsFormat'));
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'py_score'));
    } finally {
      shelf.closeAll();
    }

    // ODIN self-shelf (apps, packages, scripts) under 96 MB heap must report non-zero real JS/TS boundaries
    compileSubsystemCartridge({
      repoRoot: rootDir,
      subsystemId: 'packages',
      outDir: selfOut,
      includeRoots: ['packages/core/src'],
      maxFiles: 80,
    });
    compileSubsystemCartridge({
      repoRoot: rootDir,
      subsystemId: 'store',
      outDir: selfOut,
      includeRoots: ['packages/core-store-json/src'],
      maxFiles: 20,
    });
    compileSubsystemCartridge({
      repoRoot: rootDir,
      subsystemId: 'scripts',
      outDir: selfOut,
      includeRoots: ['scripts'],
      maxFiles: 30,
    });
    const selfShelf = new SubsystemCartridgeShelf(selfOut);
    try {
      const selfBounds = selfShelf.analyzeCrossCartridgeBoundaries('creator');
      assert.ok(
        selfBounds.boundaryByLanguage.js_ts > 0,
        `expected ODIN self-shelf js_ts boundaries > 0, got ${JSON.stringify(selfBounds.boundaryByLanguage)}`,
      );
      assert.ok(selfBounds.matchedKsyms.length + selfBounds.mainBus.length > 0);
    } finally {
      selfShelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(selfOut, { recursive: true, force: true });
  }
});

test('Wave4 #5: dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) on boundaries & cache and MCP tools/list ceilings', async () => {
  const repo = makeTempDir('odin-w4-loc-repo-');
  const outC1 = makeTempDir('odin-w4-loc-c1-');
  const outC2 = makeTempDir('odin-w4-loc-c2-');
  const outTr = makeTempDir('odin-w4-loc-tr-');
  const mcpData = makeTempDir('odin-w4-mcp-');
  try {
    writeFile(path.join(repo, 'a/mod.ts'), 'export function InitIndex() { return 1; }\nexport function indexItem() { return 2; }\n');
    writeFile(path.join(repo, 'b/use.ts'), "import { InitIndex, indexItem } from '../a/mod';\nexport const v = InitIndex() + indexItem();\n");
    const snippet = `
      import { compileSubsystemCartridge, SubsystemCartridgeShelf } from ${JSON.stringify(storePkgUrl)};
      const [repoRoot, outDir] = process.argv.slice(1);
      compileSubsystemCartridge({ repoRoot, subsystemId: 'a', outDir, includeRoots: ['a'] });
      compileSubsystemCartridge({ repoRoot, subsystemId: 'b', outDir, includeRoots: ['b'] });
      const shelf = new SubsystemCartridgeShelf(outDir);
      const report = shelf.analyzeCrossCartridgeBoundaries('creator');
      shelf.closeAll();
      console.log(JSON.stringify(report));
    `;
    const run = (outDir, locale) => {
      const r = spawnSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet, repo, outDir],
        { cwd: rootDir, encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    const sC1 = run(outC1, 'C');
    const sC2 = run(outC2, 'C');
    const sTr = run(outTr, 'tr_TR.UTF-8');
    assert.equal(sC1, sC2);
    assert.equal(sC1, sTr);

    for (const file of ['contributions.creator.json', 'merge-state.creator.json']) {
      assert.equal(
        Buffer.compare(
          fs.readFileSync(path.join(outC1, BOUNDARY_CACHE_DIRNAME, file)),
          fs.readFileSync(path.join(outTr, BOUNDARY_CACHE_DIRNAME, file)),
        ),
        0,
      );
    }

    for (const [profile, readOnly, ceiling] of [
      ['full', false, 22_500],
      ['lite', false, 10_800],
      ['lite', true, 5_800],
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
    fs.rmSync(outC1, { recursive: true, force: true });
    fs.rmSync(outC2, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
    fs.rmSync(mcpData, { recursive: true, force: true });
  }
});

test('PR45-Fix Items 1, 4, 5, 6: cross-language boundary rejection, CJS comment/string masking, vanished MAIN_BUS demotion count, and header suffix boundary', () => {
  const repo = makeTempDir('odin-w4-fixes-repo-');
  const out = makeTempDir('odin-w4-fixes-out-');
  try {
    // Item 1: JS export `shared_name` vs Python import `shared_name` must NOT match.
    writeFile(path.join(repo, 'js_prod/m.js'), 'export function shared_name() { return 1; }\n');
    writeFile(path.join(repo, 'py_cons/u.py'), 'from other import shared_name\ndef run():\n    return shared_name()\n');
    // Positive pair: JS producer + JS consumer still match.
    writeFile(path.join(repo, 'js_cons/u.js'), "import { js_real_api } from '../js_prod/api';\nexport const v = js_real_api();\n");
    writeFile(path.join(repo, 'js_prod/api.js'), 'export function js_real_api() { return 2; }\n');
    // Positive pair: Linux ksym producer + C consumer still match.
    writeFile(path.join(repo, 'k_prod/p.c'), 'int k_real_fn(void) { return 3; }\nEXPORT_SYMBOL(k_real_fn);\n');
    writeFile(path.join(repo, 'c_cons/c.c'), 'int call_k(void) { return k_real_fn(); }\n');

    for (const sub of ['js_prod', 'py_cons', 'js_cons', 'k_prod', 'c_cons']) {
      compileSubsystemCartridge({ repoRoot: repo, subsystemId: sub, outDir: out, includeRoots: [sub] });
    }

    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const b = shelf.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(b.matchedKsyms.some((m) => m.symbol === 'shared_name'), false, 'JS export must not match Python import');
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'js_real_api' && m.languageClass === 'js_ts'));
      assert.ok(b.matchedKsyms.some((m) => m.symbol === 'k_real_fn' && m.languageClass === 'ksym'));
      assert.equal(b.boundaryByLanguage.js_ts, 1);
      assert.equal(b.boundaryByLanguage.ksym, 1);
      assert.equal(b.boundaryByLanguage.python, 0);
    } finally {
      shelf.closeAll();
    }

    // Separate pure JS->Python shelf must report all-zero boundaryByLanguage.
    const polyRepo = makeTempDir('odin-w4-poly-repo-');
    const polyOut = makeTempDir('odin-w4-poly-out-');
    try {
      writeFile(path.join(polyRepo, 'a/a.js'), 'export function shared_name() { return 1; }\n');
      writeFile(path.join(polyRepo, 'b/b.py'), 'from x import shared_name\n');
      compileSubsystemCartridge({ repoRoot: polyRepo, subsystemId: 'a', outDir: polyOut, includeRoots: ['a'] });
      compileSubsystemCartridge({ repoRoot: polyRepo, subsystemId: 'b', outDir: polyOut, includeRoots: ['b'] });
      const polyShelf = new SubsystemCartridgeShelf(polyOut);
      try {
        const pb = polyShelf.analyzeCrossCartridgeBoundaries('creator');
        assert.equal(pb.matchedKsyms.length, 0);
        assert.deepEqual(pb.boundaryByLanguage, { ksym: 0, c_cpp: 0, js_ts: 0, python: 0 });
      } finally {
        polyShelf.closeAll();
      }

      // Item 5: vanished MAIN_BUS symbol increments mainBusDemotedCount.
      const cacheDir = path.join(polyOut, BOUNDARY_CACHE_DIRNAME);
      fs.mkdirSync(cacheDir, { recursive: true });
      const mergeStatePath = path.join(cacheDir, 'merge-state.creator.json');
      fs.writeFileSync(
        mergeStatePath,
        JSON.stringify({ version: 1, mainBusSymbols: ['vanished_bus_symbol'] }),
        'utf8',
      );
      const demShelf = new SubsystemCartridgeShelf(polyOut);
      try {
        const db = demShelf.analyzeCrossCartridgeBoundaries('creator', {
          previousMainBusSymbols: new Set(['vanished_bus_symbol']),
        });
        assert.equal(db.mergeStats.mainBusDemotedCount, 1);
      } finally {
        demShelf.closeAll();
      }
      // Also verify cache-seeded path (no explicit previousMainBusSymbols option).
      fs.writeFileSync(
        mergeStatePath,
        JSON.stringify({ version: 1, mainBusSymbols: ['vanished_bus_symbol'] }),
        'utf8',
      );
      const demShelf2 = new SubsystemCartridgeShelf(polyOut);
      try {
        const db2 = demShelf2.analyzeCrossCartridgeBoundaries('creator');
        assert.equal(db2.mergeStats.mainBusDemotedCount, 1);
        const saved = JSON.parse(fs.readFileSync(mergeStatePath, 'utf8'));
        assert.equal(saved.mainBusSymbols.includes('vanished_bus_symbol'), false);
      } finally {
        demShelf2.closeAll();
      }
    } finally {
      fs.rmSync(polyRepo, { recursive: true, force: true });
      fs.rmSync(polyOut, { recursive: true, force: true });
    }

    // Item 4: CJS require()/exports.* inside comments and strings must be ignored.
    const cjsSrc = [
      '// require("fake_comment")',
      'const s = "module.exports.fakeExport = 1; require(\'fake_string\')";',
      "/* require('fake_block') */",
      "const { realDep } = require('./real');",
      'module.exports.realExport = realDep;',
    ].join('\n');
    const cjsAst = extractSourceFileAst('mod/app.js', cjsSrc);
    assert.deepEqual(cjsAst.imports.map((i) => i.specifier), ['./real']);
    assert.equal(cjsAst.localExports?.includes('fakeExport') ?? false, false);
    assert.ok(cjsAst.localExports?.includes('realExport'));

    // Item 6: importSpecMatchesHeader requires `/` boundary (no partial dir suffix match).
    const negBfs = collectTransitiveHeaderImporters(
      ['src/ba/foo.h'],
      new Map([
        ['src/ba/foo.h', []],
        ['src/consumer.c', ['../a/foo.h']],
      ]),
      2,
      500,
    );
    assert.equal(negBfs.headerImportersCountByPath['src/ba/foo.h'], 0);
    assert.equal(negBfs.importersByHeader.get('src/ba/foo.h').size, 0);

    const posBfs = collectTransitiveHeaderImporters(
      ['src/ba/foo.h'],
      new Map([
        ['src/ba/foo.h', []],
        ['src/c1.c', ['../ba/foo.h']],
        ['src/c2.c', ['ba/foo.h']],
      ]),
      3,
      500,
    );
    assert.equal(posBfs.headerImportersCountByPath['src/ba/foo.h'], 2);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});
