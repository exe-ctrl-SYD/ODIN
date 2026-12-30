// @target: /scripts/breaker-board.test.mjs | @lang: javascript | @theory: Falsifying Verification of Repo-Agnostic Auto-Breaker Board
// @intent: Verify false-green escalation (config, dynamic-suspect, >30% hub, unmapped orphan, TESTS_NOT_INDEXED), repo-agnostic zero-config execution & top-3 triage, human-first refResolver integration, Heimdall/cold-storage secrecy, dual-locale byte parity, tools/list ceilings, and symlink-escape containment.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  extractSourceFileAst,
  indexRepositoryWithVor,
} from '../packages/core-store-json/dist/index.js';
import {
  LOTO_STALE_FOOTER,
  classifyPackageJsonMainBusChange,
  createGjallarhornRouteCache,
  createHeadlessOdinSession,
  createOdinMcpServer,
  loadChangedFileContentsFromRepo,
  soundGjallarhornPlan,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'scripts/breaker-board.mjs');
const STORE_DIST_URL = pathToFileURL(path.join(REPO_ROOT, 'packages/core-store-json/dist/index.js')).href;
const MCP_DIST_URL = pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href;

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

function writeFile(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

function makeSyntheticRepo({ failingAlpha = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-repo-'));
  writeFile(
    dir,
    'src/alpha/alpha.mjs',
    `// Alpha isolated module\nexport function computeAlpha(x) {\n  return x + 1;\n}\n`,
  );
  writeFile(
    dir,
    'src/beta/beta.mjs',
    `// Beta isolated module\nexport function computeBeta(x) {\n  return x * 2;\n}\n`,
  );
  writeFile(
    dir,
    'src/alpha/alpha.test.mjs',
    `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { computeAlpha } from './alpha.mjs';\ntest('alpha adds one', () => {\n  assert.equal(computeAlpha(2), ${failingAlpha ? 99 : 3});\n});\n`,
  );
  writeFile(
    dir,
    'src/beta/beta.test.mjs',
    `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { computeBeta } from './beta.mjs';\ntest('beta doubles', () => {\n  assert.equal(computeBeta(3), 6);\n});\n`,
  );
  return dir;
}

test('BreakerBoard 1: False-green injection escalates to M0:master (config, dynamic-suspect, >30% hub, orphan, TESTS_NOT_INDEXED)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-fg-'));
  try {
    // Hub + 3 leaf modules + orphan + dynamic-wiring module + tests
    writeFile(dir, 'src/hub/hub.mjs', `export function sharedHub(x) { return x; }\n`);
    writeFile(dir, 'src/a/a.mjs', `import { sharedHub } from '../hub/hub.mjs';\nexport function runA() { return sharedHub(1); }\n`);
    writeFile(dir, 'src/b/b.mjs', `import { sharedHub } from '../hub/hub.mjs';\nexport function runB() { return sharedHub(2); }\n`);
    writeFile(dir, 'src/c/c.mjs', `import { sharedHub } from '../hub/hub.mjs';\nexport function runC() { return sharedHub(3); }\n`);
    writeFile(dir, 'src/orphan/orphan.mjs', `export function lonely() { return 42; }\n`);
    writeFile(dir, 'src/dyn/dyn.mjs', `export function readFlag() { return process.env.MY_FLAG; }\n`);
    writeFile(dir, 'src/a/a.test.mjs', `import test from 'node:test';\nimport { runA } from './a.mjs';\ntest('a', () => { runA(); });\n`);
    writeFile(dir, 'src/b/b.test.mjs', `import test from 'node:test';\nimport { runB } from './b.mjs';\ntest('b', () => { runB(); });\n`);
    writeFile(dir, 'src/c/c.test.mjs', `import test from 'node:test';\nimport { runC } from './c.mjs';\ntest('c', () => { runC(); });\n`);
    writeFile(dir, 'src/dyn/dyn.test.mjs', `import test from 'node:test';\nimport { readFlag } from './dyn.mjs';\ntest('dyn', () => { readFlag(); });\n`);

    // Verify dynamic-wiring single-pass detection across all 4 categories (and ignores comments/strings)
    const cleanAst = extractSourceFileAst('clean.mjs', `// process.env.NOPE import('./x') eval('1')\nconst s = "require(dyn)";\nexport const ok = 1;\n`);
    assert.equal(Boolean(cleanAst.dynamicSuspect), false);
    const dynAst = extractSourceFileAst('d.mjs', `export async function f(p) { const e = process.env.X; const r = require(p); const m = await import(p); return eval('1'); }\n`);
    assert.equal(dynAst.dynamicSuspect, true);
    assert.deepEqual(dynAst.dynamicReasons, ['computed_require', 'dynamic_import', 'eval_or_function', 'process_env']);

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    // 1a. Config edit -> M0:master
    const cfgPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['package.json'] });
    assert.equal(cfgPlan.escalatedToMaster, true);
    assert.equal(cfgPlan.mode, 'MAIN_BUS_ESCALATION');
    assert.ok(cfgPlan.reasons.some((r) => r.startsWith('CONFIG_FILE:')));

    // 1b. dynamic-suspect file -> M0:master
    const dynPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/dyn/dyn.mjs'] });
    assert.equal(dynPlan.escalatedToMaster, true);
    assert.ok(dynPlan.reasons.some((r) => r.startsWith('DYNAMIC_WIRING:src/dyn/dyn.mjs')));

    // 1c. >30% hub -> M0:master (compact receipt <= 14 lines)
    const hubPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/hub/hub.mjs'] });
    assert.equal(hubPlan.escalatedToMaster, true);
    assert.ok(hubPlan.reasons.some((r) => r.startsWith('HUB_BLAST_RADIUS:')));
    assert.ok(hubPlan.receipt.includes('[MAIN BUS] M0:master'));
    assert.ok(hubPlan.receipt.split('\n').length <= 14, `Expected compact receipt, got:\n${hubPlan.receipt}`);

    // 1d. Indexed file with no test circuit -> NO_TEST_CIRCUIT -> M0:master (LKI-054)
    const orphanPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/orphan/orphan.mjs'] });
    assert.equal(orphanPlan.escalatedToMaster, true);
    assert.ok(orphanPlan.reasons.includes('NO_TEST_CIRCUIT:src/orphan/orphan.mjs'));
    assert.equal(orphanPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')), false);

    // 1d-ii. Absent file not in vault -> NOT_IN_VAULT -> M0:master (LKI-054)
    const missingPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/missing/does-not-exist.mjs'] });
    assert.equal(missingPlan.escalatedToMaster, true);
    assert.equal(missingPlan.mode, 'MAIN_BUS_ESCALATION');
    assert.ok(missingPlan.reasons.includes('NOT_IN_VAULT:src/missing/does-not-exist.mjs'));
    assert.equal(missingPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')), false);

    // 1e. Vault indexed with includeTests: false -> TESTS_NOT_INDEXED
    const noTestsAst = indexRepositoryWithVor({ repoRoot: dir, includeTests: false });
    const noTestsWorld = noTestsAst.engine.store.getWorld('default');
    const noTestsPlan = soundGjallarhornPlan(noTestsWorld, creator, { changedPaths: ['src/a/a.mjs'] });
    assert.equal(noTestsPlan.escalatedToMaster, true);
    assert.ok(noTestsPlan.reasons.includes('TESTS_NOT_INDEXED'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BreakerBoard 2: Repo-agnostic zero-config CLI selects only impacted circuit, emits LOTO footer, captures failure logs & triage', () => {
  const passRepo = makeSyntheticRepo({ failingAlpha: false });
  const failRepo = makeSyntheticRepo({ failingAlpha: true });
  const createdLogs = [];
  try {
    // Passing partial run on synthetic non-ODIN repo (no breaker-board.json)
    const passRaw = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--repo-root', passRepo, '--changed', 'src/alpha/alpha.mjs', '--json'],
      { encoding: 'utf8' },
    );
    const passJson = JSON.parse(passRaw);
    assert.equal(passJson.plan.mode, 'PARTIAL_CIRCUITS');
    assert.equal(passJson.plan.escalatedToMaster, false);
    assert.deepEqual(passJson.plan.selectedCircuits.map((c) => c.id), ['src:alpha']);
    assert.equal(passJson.plan.coverage.mappedFiles, 2);
    assert.equal(passJson.plan.coverage.totalFiles, 2);
    assert.equal(passJson.plan.coverage.coveragePct, 100);
    assert.equal(passJson.executions.length, 1);
    assert.equal(passJson.executions[0].passed, true);
    createdLogs.push(passJson.executions[0].fullLogPath);
    assert.ok(fs.existsSync(passJson.executions[0].fullLogPath));
    assert.ok(passJson.receipt.includes(LOTO_STALE_FOOTER));

    // Failing partial run captures top failure + raw log + next_best_clue triage
    const failProc = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--repo-root', failRepo, '--changed', 'src/alpha/alpha.mjs', '--failing', 'computeAlpha', '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(failProc.status, 1, `Expected exit 1, got ${failProc.status}. stdout=${failProc.stdout} stderr=${failProc.stderr}`);
    const failJson = JSON.parse(failProc.stdout);
    assert.equal(failJson.executions[0].passed, false);
    assert.ok(failJson.executions[0].failures.length >= 1);
    assert.ok(failJson.plan.triage.length >= 1);
    assert.ok(failJson.receipt.includes('TRIAGE (next_best_clue):'));
    assert.ok(failJson.receipt.includes(LOTO_STALE_FOOTER));
    createdLogs.push(failJson.executions[0].fullLogPath);
  } finally {
    for (const lp of createdLogs) {
      try { fs.rmSync(lp, { force: true }); } catch { /* ignore */ }
    }
    fs.rmSync(passRepo, { recursive: true, force: true });
    fs.rmSync(failRepo, { recursive: true, force: true });
  }
});

test('BreakerBoard 3: MCP odin_solver(breaker_plan) resolves human-first refs & fails closed on ambiguous_ref', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-mcp-'));
  const repoDir = makeSyntheticRepo({ failingAlpha: false });
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'syd', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const ast = indexRepositoryWithVor({ repoRoot: repoDir, includeTests: true });
    const world = session.getWorld();
    for (const c of ast.cards) world.cards.set(c.nuid, c);
    for (const l of ast.links) world.links.push(l);

    // Add duplicate visible symbol card (same symbol_name, distinct titled line) to verify ambiguous_ref
    world.cards.set('DUP-1', {
      id: 'DUP-1',
      nuid: 'DUP-1',
      version: 1,
      title: 'computeAlpha (src/alpha/dup.mjs:1)',
      sig: 'TEC',
      type: 'TEC',
      fields: { file_path: 'src/alpha/dup.mjs', symbol_name: 'computeAlpha' },
      tags: ['ast-ear'],
    });
    const ambigRes = await callTool(mcp, 1, 'odin_solver', {
      action: 'breaker_plan',
      changedPaths: ['computeAlpha'],
    });
    assert.equal(ambigRes.result.isError, true);
    assert.equal(ambigRes.result.structuredContent.error, 'ambiguous_ref');
    assert.ok(ambigRes.result.structuredContent.candidates.length >= 2);

    // Disambiguated file path & sub_anchor resolve cleanly via refResolver.ts
    const okRes = await callTool(mcp, 2, 'odin_solver', {
      action: 'breaker_plan',
      changedPaths: ['src/beta/beta.mjs'],
    });
    assert.equal(okRes.result.structuredContent.ok, true);
    assert.equal(okRes.result.structuredContent.mode, 'PARTIAL_CIRCUITS');
    assert.deepEqual(okRes.result.structuredContent.selectedCircuits.map((c) => c.id), ['src:beta']);
    assert.ok(okRes.result.content[0].text.includes(LOTO_STALE_FOOTER));
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});

test('BreakerBoard 4: Heimdall sealed and cold-storage modules never leak into non-creator circuits, reasons, or coverage', () => {
  const dir = makeSyntheticRepo({ failingAlpha: false });
  try {
    writeFile(dir, 'src/secret/secret.mjs', `export function classified() { return process.env.KEY; }\n`);
    writeFile(dir, 'src/secret/secret.test.mjs', `import test from 'node:test';\nimport { classified } from './secret.mjs';\ntest('s', () => { classified(); });\n`);

    const ast = indexRepositoryWithVor({
      repoRoot: dir,
      includeTests: true,
      sealedPaths: ['src/secret'],
    });
    const world = ast.engine.store.getWorld('default');
    // Mark beta as cold-storage
    for (const c of world.cards.values()) {
      if (c.fields?.file_path === 'src/beta/beta.mjs') {
        c.tags = [...(c.tags ?? []), 'cold-storage'];
        c.fields = { ...c.fields, status: 'cold' };
      }
    }

    const external = { observer: 'guest', role: 'external', actingForCreator: false };
    const plan = soundGjallarhornPlan(world, external, { changedPaths: ['src/alpha/alpha.mjs'] });
    assert.equal(plan.allCircuits.some((c) => c.id.includes('secret')), false);
    assert.equal(plan.coverage.totalFiles, 1);
    assert.equal(plan.coverage.mappedFiles, 1);
    assert.equal(plan.receipt.includes('secret'), false);
    assert.equal(plan.receipt.includes('beta.mjs'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BreakerBoard 5: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 dual-locale byte parity', () => {
  const dir = makeSyntheticRepo({ failingAlpha: false });
  try {
    const snippet = `
      import { indexRepositoryWithVor } from ${JSON.stringify(STORE_DIST_URL)};
      import { soundGjallarhornPlan } from ${JSON.stringify(MCP_DIST_URL)};
      const ast = indexRepositoryWithVor({ repoRoot: ${JSON.stringify(dir)}, includeTests: true });
      const w = ast.engine.store.getWorld('default');
      const p = soundGjallarhornPlan(w, { observer: 'syd', role: 'creator', actingForCreator: true }, { changedPaths: ['src/alpha/alpha.mjs'] });
      console.log(JSON.stringify({ mode: p.mode, circuits: p.selectedCircuits.map(c => c.id), reasons: p.reasons, receipt: p.receipt }));
    `;
    const outC = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet],
      { env: { ...process.env, LC_ALL: 'C', LANG: 'C' }, encoding: 'utf8' },
    ).trim();
    const outTr = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet],
      { env: { ...process.env, LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' }, encoding: 'utf8' },
    ).trim();
    assert.equal(outC, outTr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BreakerBoard 6: PR #22 tools/list ceilings remain intact and CLI rejects path escape', async () => {
  for (const [label, sec, ceiling] of [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ]) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-budget-'));
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const mcp = createOdinMcpServer(session);
    try {
      const list = await rpc(mcp, 1, 'tools/list', {});
      const chars = JSON.stringify(list.result.tools).length;
      assert.ok(chars <= ceiling, `${label} tools/list=${chars} exceeded ceiling ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // CLI rejects changedPath / manifest escaping repoRoot
  const repoDir = makeSyntheticRepo({ failingAlpha: false });
  const outsideFile = path.join(os.tmpdir(), `outside-manifest-${Date.now()}.json`);
  fs.writeFileSync(outsideFile, '{}', 'utf8');
  try {
    assert.throws(() => {
      execFileSync(
        process.execPath,
        [CLI_PATH, '--repo-root', repoDir, '--manifest', outsideFile, '--dry-run'],
        { encoding: 'utf8', stdio: 'pipe' },
      );
    });
  } finally {
    fs.rmSync(outsideFile, { force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});

test('BreakerBoard 7: Huginn deep-trace (A* proof chains + fail-fast ordering, Physarum arteries, D* Lite incremental cache)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-gjallarhorn-huginn-'));
  try {
    // Chain: leaf <- mid <- far ; near.test imports leaf (1 hop), far.test imports far (3 hops)
    // Plus 5 isolated sibling modules so editing leaf stays strictly below the 30% hub threshold.
    writeFile(dir, 'src/leaf/leaf.mjs', `export function leafVal(x) { return x + 1; }\n`);
    writeFile(dir, 'src/mid/mid.mjs', `import { leafVal } from '../leaf/leaf.mjs';\nexport function midVal(x) { return leafVal(x) * 2; }\n`);
    writeFile(dir, 'src/far/far.mjs', `import { midVal } from '../mid/mid.mjs';\nexport function farVal(x) { return midVal(x) + 10; }\n`);
    writeFile(dir, 'src/near/near.test.mjs', `import test from 'node:test';\nimport { leafVal } from '../leaf/leaf.mjs';\ntest('near', () => { leafVal(1); });\n`);
    writeFile(dir, 'src/far/far.test.mjs', `import test from 'node:test';\nimport { farVal } from './far.mjs';\ntest('far', () => { farVal(1); });\n`);
    for (let i = 1; i <= 5; i += 1) {
      writeFile(dir, `src/iso${i}/iso${i}.mjs`, `export function iso${i}() { return ${i}; }\n`);
      writeFile(dir, `src/iso${i}/iso${i}.test.mjs`, `import test from 'node:test';\nimport { iso${i} } from './iso${i}.mjs';\ntest('iso${i}', () => { iso${i}(); });\n`);
    }

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };
    const routeCache = createGjallarhornRouteCache();

    // First run populates D* Lite sessions, Physarum conductivities, and A* proof chains
    const plan1 = soundGjallarhornPlan(world, creator, {
      changedPaths: ['src/leaf/leaf.mjs'],
      routeCache,
      hubThresholdPct: 45,
    });
    assert.equal(plan1.escalatedToMaster, false, `Unexpected escalation: ${plan1.reasons.join(', ')}`);
    const circuitOrder = plan1.selectedCircuits.map((c) => c.id);
    const nearIdx = circuitOrder.indexOf('src:near');
    const farIdx = circuitOrder.indexOf('src:far');
    assert.ok(nearIdx >= 0 && farIdx >= 0, `Expected both src:near and src:far in ${circuitOrder.join(',')}`);
    assert.ok(nearIdx < farIdx, `Expected fail-fast A* order src:near before src:far, got ${circuitOrder.join(',')}`);

    const nearChain = plan1.huginn.proofChains.find((p) => p.circuitId === 'src:near');
    const farChain = plan1.huginn.proofChains.find((p) => p.circuitId === 'src:far');
    assert.ok(nearChain && farChain, 'Expected A* proof chains for src:near and src:far');
    assert.ok(nearChain.hops < farChain.hops, `Expected near hops (${nearChain.hops}) < far hops (${farChain.hops})`);
    assert.ok(nearChain.chain.length >= 2);
    assert.ok(plan1.huginn.physarumCohesionMilli > 0);
    assert.ok(plan1.receipt.includes('HUGINN: A*'));

    // Second run reuses warm D* Lite cache and repairs an edge weight incrementally
    const plan2 = soundGjallarhornPlan(world, creator, {
      changedPaths: ['src/leaf/leaf.mjs'],
      routeCache,
      hubThresholdPct: 45,
      edgeUpdates: [{ sourcePath: 'src/mid/mid.mjs', targetPath: 'src/leaf/leaf.mjs', isBlocked: false, newWeight: 4.0 }],
    });
    assert.ok(plan2.huginn.dstarCacheHits >= 2, `Expected D* cache hits >= 2, got ${plan2.huginn.dstarCacheHits}`);
    assert.ok(plan2.huginn.dstarIncrementalExpansions >= 0);
    assert.ok(plan2.receipt.includes('D* hits='));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BreakerBoard 8: Symbol-level barrel piercing, directed impact isolation (no V-path bleed), and fail-closed fallbacks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-gjallarhorn-barrel-'));
  const dynDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-gjallarhorn-dynbarrel-'));
  try {
    // 1. Multi-hop barrel monorepo fixture (@demo/lib) + dist/ specifier consumer
    writeFile(dir, 'packages/lib/package.json', JSON.stringify({ name: '@demo/lib', main: 'dist/index.js' }, null, 2));
    writeFile(dir, 'packages/lib/src/sub/alpha.ts', `export function alphaFn(x: number) { return x + 1; }\n`);
    writeFile(dir, 'packages/lib/src/sub/beta.ts', `export function betaFn(x: number) { return x * 2; }\n`);
    writeFile(dir, 'packages/lib/src/sub/index.ts', `export * from './alpha';\nexport * from './beta';\n`);
    writeFile(dir, 'packages/lib/src/legacy/old.ts', `export function oldFn() { return 'legacy'; }\n`);
    writeFile(dir, 'packages/lib/src/legacy/index.ts', `export * from './old';\n`);
    writeFile(
      dir,
      'packages/lib/src/index.ts',
      `export * from './sub/index';\nexport * as legacy from './legacy/index';\n`,
    );

    // Targeted named-import consumers (dist/js path + workspace package specifier)
    writeFile(dir, 'tests/alpha.test.mjs', `import test from 'node:test';\nimport { alphaFn } from '../packages/lib/dist/index.js';\ntest('alpha', () => { alphaFn(1); });\n`);
    writeFile(dir, 'tests/beta.test.mjs', `import test from 'node:test';\nimport { betaFn } from '@demo/lib';\ntest('beta', () => { betaFn(2); });\n`);

    // Conservative fallback consumers
    writeFile(dir, 'tests/wild.test.mjs', `import test from 'node:test';\nimport * as lib from '@demo/lib';\ntest('wild', () => { void lib; });\n`);
    writeFile(dir, 'tests/unresolved.test.mjs', `import test from 'node:test';\nimport { missingDynamicExport } from '@demo/lib';\ntest('unresolved', () => { void missingDynamicExport; });\n`);
    writeFile(dir, 'tests/legacy.test.mjs', `import test from 'node:test';\nimport { legacy } from '@demo/lib';\ntest('legacy', () => { void legacy; });\n`);

    // V-path isolation fixture: wing1 and wing2 both import shared.mjs,
    // AND wing1 has a private local sharedHelper() colliding with wing2's exported sharedHelper().
    writeFile(dir, 'src/shared/shared.mjs', `export function sharedUtil() { return 1; }\n`);
    writeFile(dir, 'src/wing1/wing1.mjs', `import { sharedUtil } from '../shared/shared.mjs';\nfunction sharedHelper() { return 0; }\nexport function wing1Fn() { return sharedUtil() + sharedHelper() + 1; }\n`);
    writeFile(dir, 'src/wing2/wing2.mjs', `import { sharedUtil } from '../shared/shared.mjs';\nexport function sharedHelper() { return 99; }\nexport function wing2Fn() { return sharedUtil() + sharedHelper() + 2; }\n`);
    writeFile(dir, 'src/wing1/wing1.test.mjs', `import test from 'node:test';\nimport { wing1Fn } from './wing1.mjs';\ntest('wing1', () => { wing1Fn(); });\n`);
    writeFile(dir, 'src/wing2/wing2.test.mjs', `import test from 'node:test';\nimport { wing2Fn } from './wing2.mjs';\ntest('wing2', () => { wing2Fn(); });\n`);

    // 9 isolated sibling circuits => 16 total circuits:
    // 3/16 = 18.75% (partial) for pierced leaf edits, 5/16 = 31.25% (>30% escalation) for direct barrel edit.
    for (let i = 1; i <= 9; i += 1) {
      writeFile(dir, `src/iso${i}/iso${i}.mjs`, `export function iso${i}() { return ${i}; }\n`);
      writeFile(dir, `src/iso${i}/iso${i}.test.mjs`, `import test from 'node:test';\nimport { iso${i} } from './iso${i}.mjs';\ntest('iso${i}', () => { iso${i}(); });\n`);
    }

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    // Verify barrel_via pruning: alpha.test.mjs records ONLY index.ts & sub/index.ts, never legacy/index.ts.
    const alphaTestMod = ast.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'tests/alpha.test.mjs');
    const cardPathByNuid = new Map(ast.cards.map((c) => [c.nuid, c.fields?.file_path]));
    const alphaBarrelTargets = ast.links
      .filter((l) => l.relationshipType === 'barrel_via' && l.sourceNuid === alphaTestMod?.nuid)
      .map((l) => cardPathByNuid.get(l.targetNuid))
      .sort();
    assert.deepEqual(alphaBarrelTargets, ['packages/lib/src/index.ts', 'packages/lib/src/sub/index.ts']);

    // 8a. Multi-hop barrel piercing + fail-closed wild/unresolved
    const alphaPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['packages/lib/src/sub/alpha.ts'],
      hubThresholdPct: 30,
    });
    assert.equal(alphaPlan.escalatedToMaster, false, `Unexpected escalation: ${alphaPlan.reasons.join(', ')}`);
    const alphaIds = alphaPlan.selectedCircuits.map((c) => c.id);
    assert.ok(alphaIds.includes('tests:alpha'), `Missing tests:alpha in ${alphaIds.join(',')}`);
    assert.ok(alphaIds.includes('tests:wild'), `Missing fail-closed tests:wild in ${alphaIds.join(',')}`);
    assert.ok(alphaIds.includes('tests:unresolved'), `Missing fail-closed tests:unresolved in ${alphaIds.join(',')}`);
    assert.equal(alphaIds.includes('tests:beta'), false, `Did not pierce beta out: ${alphaIds.join(',')}`);
    assert.equal(alphaIds.includes('tests:legacy'), false, `Did not pierce legacy out: ${alphaIds.join(',')}`);

    // 8e. Proof chain causality: alpha.ts -> tests/alpha.test.mjs is strictly forward-impact
    const alphaChain = alphaPlan.huginn.proofChains.find((p) => p.circuitId === 'tests:alpha');
    assert.ok(alphaChain, 'Expected proof chain for tests:alpha');
    assert.deepEqual(alphaChain.chain, ['packages/lib/src/sub/alpha.ts', 'tests/alpha.test.mjs']);

    // 8b. Namespace re-export `export * as legacy`
    const legacyPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['packages/lib/src/legacy/old.ts'],
      hubThresholdPct: 30,
    });
    assert.equal(legacyPlan.escalatedToMaster, false, `Unexpected escalation: ${legacyPlan.reasons.join(', ')}`);
    const legacyIds = legacyPlan.selectedCircuits.map((c) => c.id);
    assert.ok(legacyIds.includes('tests:legacy'), `Missing tests:legacy in ${legacyIds.join(',')}`);
    assert.ok(legacyIds.includes('tests:wild'), `Missing fail-closed tests:wild in ${legacyIds.join(',')}`);
    assert.ok(legacyIds.includes('tests:unresolved'), `Missing fail-closed tests:unresolved in ${legacyIds.join(',')}`);
    assert.equal(legacyIds.includes('tests:alpha'), false, `Unexpected tests:alpha in ${legacyIds.join(',')}`);
    assert.equal(legacyIds.includes('tests:beta'), false, `Unexpected tests:beta in ${legacyIds.join(',')}`);

    // 8c. Direct barrel edit activates barrel_via consumers and escalates via HUB_BLAST_RADIUS
    const barrelPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['packages/lib/src/index.ts'],
      hubThresholdPct: 30,
    });
    assert.equal(barrelPlan.escalatedToMaster, true, 'Expected direct barrel edit to escalate');
    assert.ok(barrelPlan.reasons.some((r) => r.startsWith('HUB_BLAST_RADIUS:')));
    const barrelIds = barrelPlan.selectedCircuits.map((c) => c.id);
    for (const expectedId of ['tests:alpha', 'tests:beta', 'tests:wild', 'tests:unresolved', 'tests:legacy']) {
      assert.ok(barrelIds.includes(expectedId), `Missing ${expectedId} on direct barrel edit`);
    }

    // 8d. Strictly directed impact: zero V-path bleed & zero local-helper name-collision bleed
    const wing1Plan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['src/wing1/wing1.mjs'],
      hubThresholdPct: 30,
    });
    assert.equal(wing1Plan.escalatedToMaster, false, `Unexpected escalation: ${wing1Plan.reasons.join(', ')}`);
    assert.deepEqual(wing1Plan.selectedCircuits.map((c) => c.id), ['src:wing1']);
    assert.equal(wing1Plan.impactedFiles.includes('src/shared/shared.mjs'), false);
    assert.equal(wing1Plan.impactedFiles.includes('src/wing2/wing2.mjs'), false);

    const wing2Plan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['src/wing2/wing2.mjs'],
      hubThresholdPct: 30,
    });
    assert.equal(wing2Plan.escalatedToMaster, false, `Unexpected escalation: ${wing2Plan.reasons.join(', ')}`);
    assert.deepEqual(wing2Plan.selectedCircuits.map((c) => c.id), ['src:wing2']);

    // 8f. Dynamic-suspect barrel must never be pierced
    writeFile(dynDir, 'src/pkg/a.mjs', `export function aFn() { return 1; }\n`);
    writeFile(dynDir, 'src/pkg/b.mjs', `export function bFn() { return 2; }\n`);
    writeFile(dynDir, 'src/pkg/index.mjs', `export const flag = process.env.FEATURE_FLAG;\nexport * from './a.mjs';\nexport * from './b.mjs';\n`);
    writeFile(dynDir, 'tests/a.test.mjs', `import test from 'node:test';\nimport { aFn } from '../src/pkg/index.mjs';\ntest('a', () => { aFn(); });\n`);
    writeFile(dynDir, 'tests/b.test.mjs', `import test from 'node:test';\nimport { bFn } from '../src/pkg/index.mjs';\ntest('b', () => { bFn(); });\n`);

    const dynAst = indexRepositoryWithVor({ repoRoot: dynDir, includeTests: true });
    const dynWorld = dynAst.engine.store.getWorld('default');
    const dynBarrelImports = dynAst.links.filter((l) => l.relationshipType === 'barrel_via');
    assert.equal(dynBarrelImports.length, 0, 'Dynamic-suspect barrel must never emit barrel_via links');
    const dynPlan = soundGjallarhornPlan(dynWorld, creator, {
      changedPaths: ['src/pkg/a.mjs'],
      hubThresholdPct: 100,
    });
    const dynIds = dynPlan.selectedCircuits.map((c) => c.id);
    assert.ok(dynIds.includes('tests:a') && dynIds.includes('tests:b'), `Dynamic barrel should conservatively wire both consumers, got ${dynIds.join(',')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(dynDir, { recursive: true, force: true });
  }
});

function pkgJson(scripts, extra = {}) {
  return `${JSON.stringify({ name: 'demo', private: true, scripts, ...extra }, null, 2)}\n`;
}

function gitInitCommit(dir) {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'breaker@example.test'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'breaker'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

function gitCommitAll(dir, message) {
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', message], { cwd: dir, stdio: 'ignore' });
}

test('BreakerBoard 9: package.json test-add-only is not main bus; every other config change fail-closes', async () => {
  const dir = makeSyntheticRepo({ failingAlpha: false });
  const beforeScripts = {
    test: 'node --test --test-concurrency=1 src/alpha/alpha.test.mjs src/beta/beta.test.mjs',
    build: 'node build.mjs',
  };
  const beforePkg = pkgJson(beforeScripts, { dependencies: { leftpad: '1.0.0' } });
  try {
    writeFile(dir, 'src/gamma/gamma.mjs', `export function computeGamma(x) { return x + 3; }\n`);
    writeFile(
      dir,
      'src/gamma/gamma.test.mjs',
      `import test from 'node:test';\nimport { computeGamma } from './gamma.mjs';\ntest('gamma', () => { computeGamma(1); });\n`,
    );
    const afterAdd = pkgJson(
      {
        ...beforeScripts,
        test: `${beforeScripts.test} src/gamma/gamma.test.mjs`,
      },
      { dependencies: { leftpad: '1.0.0' } },
    );
    writeFile(dir, 'package.json', beforePkg);
    gitInitCommit(dir);
    writeFile(dir, 'package.json', afterAdd);
    execFileSync('git', ['add', 'package.json'], { cwd: dir, stdio: 'ignore' });

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    const allowed = classifyPackageJsonMainBusChange('package.json', { before: beforePkg, after: afterAdd });
    assert.equal(allowed.treatedAsMainBus, false);
    assert.equal(allowed.reason, 'test_add_only');
    assert.deepEqual(allowed.addedTestFiles, ['src/gamma/gamma.test.mjs']);

    const allowPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json'],
      changedFileContents: { 'package.json': { before: beforePkg, after: afterAdd } },
    });
    assert.equal(allowPlan.escalatedToMaster, false, `Unexpected escalation: ${allowPlan.reasons.join(', ')}`);
    assert.equal(allowPlan.mode, 'PARTIAL_CIRCUITS');
    assert.equal(allowPlan.reasons.some((r) => r.startsWith('CONFIG_FILE:')), false);
    assert.equal(allowPlan.packageJsonVerdicts[0].treatedAsMainBus, false);
    assert.equal(allowPlan.packageJsonVerdicts[0].reason, 'test_add_only');
    assert.ok(allowPlan.receipt.includes('PACKAGE.JSON: package.json mainBus=no reason=test_add_only'));
    assert.ok(allowPlan.selectedCircuits.some((c) => c.testFiles.includes('src/gamma/gamma.test.mjs')));

    const withLeaf = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json', 'src/alpha/alpha.mjs'],
      changedFileContents: { 'package.json': { before: beforePkg, after: afterAdd } },
    });
    assert.equal(withLeaf.escalatedToMaster, false, `Unexpected escalation: ${withLeaf.reasons.join(', ')}`);
    const leafIds = withLeaf.selectedCircuits.map((c) => c.id);
    assert.ok(leafIds.includes('src:alpha'), `missing src:alpha in ${leafIds.join(',')}`);
    assert.ok(leafIds.includes('src:gamma'), `missing added src:gamma in ${leafIds.join(',')}`);
    assert.equal(leafIds.includes('src:beta'), false, `beta leaked into ${leafIds.join(',')}`);

    const failCases = [
      ['content_unavailable', undefined],
      ['malformed_json', { before: beforePkg, after: '{not json' }],
      ['removed_tests', { before: afterAdd, after: beforePkg }],
      ['changed_runner_flags_or_commands', {
        before: beforePkg,
        after: pkgJson({ ...beforeScripts, test: `${beforeScripts.test} --watch` }, { dependencies: { leftpad: '1.0.0' } }),
      }],
      ['non_test_script_change', {
        before: beforePkg,
        after: pkgJson({ ...beforeScripts, build: 'node build.mjs --prod' }, { dependencies: { leftpad: '1.0.0' } }),
      }],
      ['dependency_or_field_change', {
        before: beforePkg,
        after: pkgJson(beforeScripts, { dependencies: { leftpad: '1.0.1' } }),
      }],
      ['unknown_or_removed_fields', {
        before: beforePkg,
        after: pkgJson(beforeScripts, { dependencies: { leftpad: '1.0.0' }, engines: { node: '>=20' } }),
      }],
      ['changed_runner_flags_or_commands', {
        before: beforePkg,
        after: pkgJson({ ...beforeScripts, test: `${beforeScripts.test} src/gamma/gamma.mjs` }, { dependencies: { leftpad: '1.0.0' } }),
      }],
    ];
    for (const [reason, contents] of failCases) {
      const verdict = classifyPackageJsonMainBusChange('package.json', contents);
      assert.equal(verdict.treatedAsMainBus, true, `expected fail-closed for ${reason}`);
      assert.equal(verdict.reason, reason);
      const plan = soundGjallarhornPlan(world, creator, {
        changedPaths: ['package.json'],
        ...(contents ? { changedFileContents: { 'package.json': contents } } : {}),
      });
      assert.equal(plan.escalatedToMaster, true, `expected escalation for ${reason}`);
      assert.ok(plan.reasons.some((r) => r.startsWith('CONFIG_FILE:')));
      assert.equal(plan.packageJsonVerdicts[0].treatedAsMainBus, true);
      assert.equal(plan.packageJsonVerdicts[0].reason, reason);
      assert.ok(plan.receipt.includes(`PACKAGE.JSON: package.json mainBus=yes reason=${reason}`));
    }

    const lockPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['package-lock.json'] });
    assert.equal(lockPlan.escalatedToMaster, true);
    assert.ok(lockPlan.reasons.some((r) => r.startsWith('CONFIG_FILE:package-lock.json')));

    const tsPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['tsconfig.json'] });
    assert.equal(tsPlan.escalatedToMaster, true);
    assert.ok(tsPlan.reasons.some((r) => r.startsWith('CONFIG_FILE:tsconfig.json')));

    const routeCache = createGjallarhornRouteCache();
    const cachedAllow = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json', 'src/alpha/alpha.mjs'],
      changedFileContents: { 'package.json': { before: beforePkg, after: afterAdd } },
      routeCache,
    });
    assert.equal(cachedAllow.escalatedToMaster, false);
    const firstFingerprint = routeCache.verdictFingerprint;
    assert.ok(firstFingerprint);
    const cachedFail = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json', 'src/alpha/alpha.mjs'],
      changedFileContents: {
        'package.json': {
          before: beforePkg,
          after: pkgJson(beforeScripts, { dependencies: { leftpad: '9.9.9' } }),
        },
      },
      routeCache,
    });
    assert.equal(cachedFail.escalatedToMaster, true);
    assert.notEqual(routeCache.verdictFingerprint, firstFingerprint);
    assert.equal(cachedFail.packageJsonVerdicts[0].reason, 'dependency_or_field_change');

    const loaded = loadChangedFileContentsFromRepo(dir, ['package.json']);
    assert.equal(loaded['package.json'].before, beforePkg);
    assert.equal(loaded['package.json'].after, afterAdd);

    const cliRaw = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--repo-root', dir, '--changed', 'package.json', '--dry-run', '--json'],
      { encoding: 'utf8' },
    );
    const cliJson = JSON.parse(cliRaw);
    assert.equal(cliJson.plan.escalatedToMaster, false, `CLI escalated: ${cliJson.plan.reasons.join(', ')}`);
    assert.equal(cliJson.plan.packageJsonVerdicts[0].reason, 'test_add_only');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-pkg-mcp-'));
    const prevRoot = process.env.ODIN_REPO_ROOT;
    process.env.ODIN_REPO_ROOT = dir;
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'creator', defaultObserver: 'syd', readOnly: false, profile: 'full' },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const mcpWorld = session.getWorld();
      for (const c of ast.cards) mcpWorld.cards.set(c.nuid, c);
      for (const l of ast.links) mcpWorld.links.push(l);
      const mcpRes = await callTool(mcp, 9, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['package.json'],
      });
      assert.equal(mcpRes.result.structuredContent.ok, true);
      assert.equal(mcpRes.result.structuredContent.escalatedToMaster, false);
      assert.equal(mcpRes.result.structuredContent.packageJsonVerdicts[0].reason, 'test_add_only');
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
      if (prevRoot === undefined) delete process.env.ODIN_REPO_ROOT;
      else process.env.ODIN_REPO_ROOT = prevRoot;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('BreakerBoard 10: package.json classifier LC_ALL=C vs tr_TR.UTF-8 byte parity', () => {
  const snippet = `
    import { classifyPackageJsonMainBusChange } from ${JSON.stringify(MCP_DIST_URL)};
    const before = ${JSON.stringify(pkgJson({ test: 'node --test src/alpha/alpha.test.mjs' }))};
    const after = ${JSON.stringify(pkgJson({ test: 'node --test src/alpha/alpha.test.mjs src/beta/beta.test.mjs' }))};
    const v = classifyPackageJsonMainBusChange('package.json', { before, after });
    console.log(JSON.stringify(v));
  `;
  const outC = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet],
    { env: { ...process.env, LC_ALL: 'C', LANG: 'C' }, encoding: 'utf8' },
  ).trim();
  const outTr = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet],
    { env: { ...process.env, LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' }, encoding: 'utf8' },
  ).trim();
  assert.equal(outC, outTr);
});

async function withMcpBreakerPlan(repoDir, ast, changedPaths, fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-breaker-pkg-mcp-'));
  const prevRoot = process.env.ODIN_REPO_ROOT;
  process.env.ODIN_REPO_ROOT = repoDir;
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'syd', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const mcpWorld = session.getWorld();
    for (const c of ast.cards) mcpWorld.cards.set(c.nuid, c);
    for (const l of ast.links) mcpWorld.links.push(l);
    const mcpRes = await callTool(mcp, 11, 'odin_solver', {
      action: 'breaker_plan',
      changedPaths,
    });
    await fn(mcpRes);
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevRoot === undefined) delete process.env.ODIN_REPO_ROOT;
    else process.env.ODIN_REPO_ROOT = prevRoot;
  }
}

function runCliPlan(repoDir, extraArgs = []) {
  const cliRaw = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--repo-root', repoDir, '--changed', 'package.json', '--dry-run', '--json', ...extraArgs],
    { encoding: 'utf8' },
  );
  return JSON.parse(cliRaw);
}

test('BreakerBoard 11: fail-closed package.json shell tokens, whole-diff base, staged index, and duplicate keys', async () => {
  const dir = makeSyntheticRepo({ failingAlpha: false });
  const beforeScripts = {
    test: 'node --test --test-concurrency=1 src/alpha/alpha.test.mjs src/beta/beta.test.mjs',
    build: 'node build.mjs',
  };
  const beforePkg = pkgJson(beforeScripts, { dependencies: { leftpad: '1.0.0' } });
  const afterAdd = pkgJson(
    { ...beforeScripts, test: `${beforeScripts.test} src/gamma/gamma.test.mjs` },
    { dependencies: { leftpad: '1.0.0' } },
  );
  try {
    writeFile(dir, 'src/gamma/gamma.mjs', `export function computeGamma(x) { return x + 3; }\n`);
    writeFile(dir, 'src/gamma/gamma.test.mjs', `import test from 'node:test';\ntest('gamma', () => {});\n`);
    writeFile(dir, 'src/gamma/g;touch_pwned.test.mjs', `import test from 'node:test';\ntest('pwn', () => {});\n`);
    writeFile(dir, 'package.json', beforePkg);
    gitInitCommit(dir);

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    const shellTokens = [
      'src/gamma/g;touch_pwned.test.mjs',
      'src/gamma/$(touch_pwned).test.mjs',
      'src/gamma/`touch_pwned`.test.mjs',
      'src/gamma/g&&touch.test.mjs',
      'src/gamma/g||touch.test.mjs',
      'src/gamma/g|touch.test.mjs',
      'src/gamma/g>pwn.test.mjs',
      'src/gamma/*.test.mjs',
      'src/gamma/{a,b}.test.mjs',
      'src/gamma/$HOME.test.mjs',
      '~/gamma.test.mjs',
      '/tmp/abs.test.mjs',
      '../escape.test.mjs',
      'src/../gamma/gamma.test.mjs',
    ];
    for (const tok of shellTokens) {
      const after = pkgJson(
        { ...beforeScripts, test: `${beforeScripts.test} ${tok}` },
        { dependencies: { leftpad: '1.0.0' } },
      );
      const verdict = classifyPackageJsonMainBusChange('package.json', { before: beforePkg, after });
      assert.equal(verdict.treatedAsMainBus, true, `expected fail-closed for token ${tok}`);
      assert.equal(verdict.reason, 'unsafe_test_path', `token ${tok} reason=${verdict.reason}`);
    }

    writeFile(
      dir,
      'package.json',
      pkgJson(
        { ...beforeScripts, test: `${beforeScripts.test} src/gamma/g;touch_pwned.test.mjs` },
        { dependencies: { leftpad: '1.0.0' } },
      ),
    );
    execFileSync('git', ['add', 'package.json'], { cwd: dir, stdio: 'ignore' });
    const shellPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json'],
      changedFileContents: loadChangedFileContentsFromRepo(dir, ['package.json']),
    });
    assert.equal(shellPlan.escalatedToMaster, true);
    assert.equal(shellPlan.packageJsonVerdicts[0].reason, 'unsafe_test_path');
    const shellCli = runCliPlan(dir);
    assert.equal(shellCli.plan.escalatedToMaster, true);
    assert.equal(shellCli.plan.packageJsonVerdicts[0].reason, 'unsafe_test_path');
    await withMcpBreakerPlan(dir, ast, ['package.json'], async (mcpRes) => {
      assert.equal(mcpRes.result.structuredContent.escalatedToMaster, true);
      assert.equal(mcpRes.result.structuredContent.packageJsonVerdicts[0].reason, 'unsafe_test_path');
    });

    writeFile(dir, 'package.json', beforePkg);
    execFileSync('git', ['checkout', '-b', 'feat-dep'], { cwd: dir, stdio: 'ignore' });
    const depBump = pkgJson(beforeScripts, { dependencies: { leftpad: '2.0.0' } });
    writeFile(dir, 'package.json', depBump);
    gitCommitAll(dir, 'dep bump');
    writeFile(
      dir,
      'package.json',
      pkgJson(
        { ...beforeScripts, test: `${beforeScripts.test} src/gamma/gamma.test.mjs` },
        { dependencies: { leftpad: '2.0.0' } },
      ),
    );
    execFileSync('git', ['add', 'package.json'], { cwd: dir, stdio: 'ignore' });
    const wholeDiff = loadChangedFileContentsFromRepo(dir, ['package.json']);
    assert.equal(wholeDiff['package.json'].before, beforePkg);
    const depPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json'],
      changedFileContents: wholeDiff,
    });
    assert.equal(depPlan.escalatedToMaster, true);
    assert.equal(depPlan.packageJsonVerdicts[0].reason, 'dependency_or_field_change');
    const depCli = runCliPlan(dir);
    assert.equal(depCli.plan.packageJsonVerdicts[0].reason, 'dependency_or_field_change');
    await withMcpBreakerPlan(dir, ast, ['package.json'], async (mcpRes) => {
      assert.equal(mcpRes.result.structuredContent.packageJsonVerdicts[0].reason, 'dependency_or_field_change');
    });

    execFileSync('git', ['reset', '--hard', 'HEAD'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'package.json', pkgJson(beforeScripts, { dependencies: { leftpad: '3.0.0' } }));
    execFileSync('git', ['add', 'package.json'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'package.json', afterAdd);
    const staged = loadChangedFileContentsFromRepo(dir, ['package.json']);
    assert.equal(staged['package.json'].before, undefined);
    const stagedPlan = soundGjallarhornPlan(world, creator, {
      changedPaths: ['package.json'],
      changedFileContents: staged,
    });
    assert.equal(stagedPlan.escalatedToMaster, true);
    assert.equal(stagedPlan.packageJsonVerdicts[0].reason, 'content_unavailable');
    const stagedCli = runCliPlan(dir);
    assert.equal(stagedCli.plan.packageJsonVerdicts[0].reason, 'content_unavailable');
    await withMcpBreakerPlan(dir, ast, ['package.json'], async (mcpRes) => {
      assert.equal(mcpRes.result.structuredContent.packageJsonVerdicts[0].reason, 'content_unavailable');
    });

    const dupAfter = `{
  "name": "demo",
  "private": true,
  "dependencies": { "leftpad": "9.9.9" },
  "dependencies": { "leftpad": "1.0.0" },
  "scripts": ${JSON.stringify({ ...beforeScripts, test: `${beforeScripts.test} src/gamma/gamma.test.mjs` })}
}
`;
    const dupVerdict = classifyPackageJsonMainBusChange('package.json', { before: beforePkg, after: dupAfter });
    assert.equal(dupVerdict.treatedAsMainBus, true);
    assert.equal(dupVerdict.reason, 'duplicate_json_keys');
    writeFile(dir, 'package.json', dupAfter);
    execFileSync('git', ['add', 'package.json'], { cwd: dir, stdio: 'ignore' });
    const dupCli = runCliPlan(dir);
    assert.equal(dupCli.plan.packageJsonVerdicts[0].reason, 'duplicate_json_keys');
    await withMcpBreakerPlan(dir, ast, ['package.json'], async (mcpRes) => {
      assert.equal(mcpRes.result.structuredContent.packageJsonVerdicts[0].reason, 'duplicate_json_keys');
    });

    const noBaseDir = makeSyntheticRepo({ failingAlpha: false });
    try {
      writeFile(noBaseDir, 'package.json', beforePkg);
      execFileSync('git', ['init', '-b', 'trunk'], { cwd: noBaseDir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'breaker@example.test'], { cwd: noBaseDir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 'breaker'], { cwd: noBaseDir, stdio: 'ignore' });
      gitCommitAll(noBaseDir, 'init');
      writeFile(noBaseDir, 'package.json', afterAdd);
      execFileSync('git', ['add', 'package.json'], { cwd: noBaseDir, stdio: 'ignore' });
      const noBase = loadChangedFileContentsFromRepo(noBaseDir, ['package.json']);
      assert.equal(noBase['package.json'].before, undefined);
      const noBaseCli = runCliPlan(noBaseDir);
      assert.equal(noBaseCli.plan.escalatedToMaster, true);
      assert.equal(noBaseCli.plan.packageJsonVerdicts[0].reason, 'content_unavailable');
    } finally {
      fs.rmSync(noBaseDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
