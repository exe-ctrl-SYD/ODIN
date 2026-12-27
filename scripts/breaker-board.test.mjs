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
  indexRepositoryWithAstEar,
} from '../packages/core-store-json/dist/index.js';
import {
  LOTO_STALE_FOOTER,
  createGjallarhornRouteCache,
  createHeadlessOdinSession,
  createOdinMcpServer,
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

    const ast = indexRepositoryWithAstEar({ repoRoot: dir, includeTests: true });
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

    // 1d. Unmapped orphan -> M0:master
    const orphanPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/orphan/orphan.mjs'] });
    assert.equal(orphanPlan.escalatedToMaster, true);
    assert.ok(orphanPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')));

    // 1e. Vault indexed with includeTests: false -> TESTS_NOT_INDEXED
    const noTestsAst = indexRepositoryWithAstEar({ repoRoot: dir, includeTests: false });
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
    const ast = indexRepositoryWithAstEar({ repoRoot: repoDir, includeTests: true });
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

    const ast = indexRepositoryWithAstEar({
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
      import { indexRepositoryWithAstEar } from ${JSON.stringify(STORE_DIST_URL)};
      import { soundGjallarhornPlan } from ${JSON.stringify(MCP_DIST_URL)};
      const ast = indexRepositoryWithAstEar({ repoRoot: ${JSON.stringify(dir)}, includeTests: true });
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

    const ast = indexRepositoryWithAstEar({ repoRoot: dir, includeTests: true });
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
