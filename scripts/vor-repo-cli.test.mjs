// @target: /scripts/vor-repo-cli.test.mjs | @lang: javascript | @theory: Repo-Agnostic Vor CLI Verification
// @intent: Verify index-repo persists external TS/JS repos without ODIN-SYS cards, supports multi-service --scope isolation and scope-only --fresh, defaults to read-only --dry-run, discovers fallback include roots, and reports truncatedByCap.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkg = await import(pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href);
const mcpPkg = await import(pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runCli(args) {
  const stdout = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
    { encoding: 'utf8', cwd: rootDir },
  );
  return JSON.parse(stdout);
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('VorCLI #1: persists external TS/JS repo with --scope and zero ODIN-SYS leakage', () => {
  const tmpRepo = makeTempDir('odin-vor-ext-a-');
  const tmpData = makeTempDir('odin-vor-data-');
  try {
    writeFile(
      path.join(tmpRepo, 'src/util.ts'),
      'export function addValues(a: number, b: number): number { return a + b; }\n',
    );
    writeFile(
      path.join(tmpRepo, 'src/index.ts'),
      "import { addValues } from './util';\nexport function runMain(): number { return addValues(2, 3); }\n",
    );

    const res = runCli([
      'index-repo',
      '--repo', tmpRepo,
      '--vault', 'test-ext',
      '--data-dir', tmpData,
      '--scope', 'web',
    ]);
    assert.equal(res.ok, true);
    assert.equal(res.dryRun, false);
    assert.equal(res.scope, 'web');
    assert.equal(res.fileCount, 2);
    assert.ok(res.symbolCount >= 2);
    assert.ok(res.linkCount >= 2);
    assert.equal(res.truncatedByCap, false);
    assert.ok(fs.existsSync(res.vaultPath), 'vault file must be persisted');

    const vault = storePkg.loadWorldVaultFromDisk(res.vaultPath);
    const cards = vault.cards ?? [];
    assert.ok(cards.length >= 4);
    assert.ok(!cards.some((c) => c.nuid.startsWith('ODIN-SYS-')), 'No ODIN-SYS-* cards allowed');
    assert.ok(!cards.some((c) => c.nuid.startsWith('ODIN-DOC-SELF_')), 'No ODIN-DOC-SELF_* cards allowed');
    const modCards = cards.filter((c) => c.sig === 'MOD');
    assert.equal(modCards.length, 2);
    assert.ok(modCards.every((c) => c.fields?.repo_scope === 'web'));
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorCLI #2: multi-service --scope coexists cleanly and --fresh wipes only target scope', () => {
  const repoA = makeTempDir('odin-vor-svc-a-');
  const repoB = makeTempDir('odin-vor-svc-b-');
  const tmpData = makeTempDir('odin-vor-shared-');
  try {
    writeFile(path.join(repoA, 'src/index.ts'), 'export function alphaSvc(): number { return 1; }\n');
    writeFile(path.join(repoA, 'src/old.ts'), 'export function staleHelper(): number { return 0; }\n');
    writeFile(path.join(repoB, 'src/index.ts'), 'export function betaSvc(): number { return 2; }\n');

    runCli([
      'index-repo', '--repo', repoA, '--vault', 'stack', '--data-dir', tmpData, '--scope', 'web',
    ]);
    const resB = runCli([
      'index-repo', '--repo', repoB, '--vault', 'stack', '--data-dir', tmpData, '--scope', 'service-b',
    ]);

    let vault = storePkg.loadWorldVaultFromDisk(resB.vaultPath);
    const webBefore = vault.cards.filter((c) => c.fields?.repo_scope === 'web');
    const betaBefore = vault.cards.filter((c) => c.fields?.repo_scope === 'service-b');
    assert.ok(webBefore.some((c) => c.title === 'src/index.ts'));
    assert.ok(webBefore.some((c) => c.title === 'src/old.ts'));
    assert.ok(betaBefore.some((c) => c.title === 'src/index.ts'));

    // Remove old.ts from repoA and re-index --scope web --fresh
    fs.rmSync(path.join(repoA, 'src/old.ts'));
    writeFile(path.join(repoA, 'src/fresh.ts'), 'export function freshHelper(): number { return 3; }\n');
    runCli([
      'index-repo', '--repo', repoA, '--vault', 'stack', '--data-dir', tmpData, '--scope', 'web', '--fresh',
    ]);

    vault = storePkg.loadWorldVaultFromDisk(resB.vaultPath);
    const webAfter = vault.cards.filter((c) => c.fields?.repo_scope === 'web');
    const betaAfter = vault.cards.filter((c) => c.fields?.repo_scope === 'service-b');
    assert.ok(!webAfter.some((c) => c.title === 'src/old.ts'), 'Stale file in refreshed scope must be cleared');
    assert.ok(webAfter.some((c) => c.title === 'src/fresh.ts'), 'New file in refreshed scope must appear');
    assert.equal(betaAfter.length, betaBefore.length, 'Other service scope must remain untouched');
  } finally {
    fs.rmSync(repoA, { recursive: true, force: true });
    fs.rmSync(repoB, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorCLI #3: omitting --vault defaults to read-only dry-run without creating disk files', () => {
  const tmpRepo = makeTempDir('odin-vor-dry-');
  const tmpData = makeTempDir('odin-vor-empty-data-');
  try {
    writeFile(path.join(tmpRepo, 'src/entry.ts'), 'export const answer = 42;\n');
    const res = runCli([
      'index-repo', '--repo', tmpRepo, '--data-dir', tmpData,
    ]);
    assert.equal(res.dryRun, true);
    assert.equal(res.fileCount, 1);
    assert.equal(res.truncatedByCap, false);
    assert.deepEqual(res.includeRoots, ['src']);
    assert.deepEqual(fs.readdirSync(tmpData), [], 'Dry-run must write zero files');
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorCLI #4: discovers fallback include roots (app, cmd, dot) and sets truncatedByCap', () => {
  const repoRoots = makeTempDir('odin-vor-roots-');
  const repoFlat = makeTempDir('odin-vor-flat-');
  try {
    writeFile(path.join(repoRoots, 'app/worker.ts'), 'export function work(): number { return 1; }\n');
    writeFile(path.join(repoRoots, 'cmd/cli.ts'), 'export function cli(): number { return 2; }\n');
    writeFile(path.join(repoRoots, 'pkg/core.ts'), 'export function coreFn(): number { return 3; }\n');

    const full = runCli(['index-repo', '--repo', repoRoots]);
    assert.equal(full.fileCount, 3);
    assert.equal(full.truncatedByCap, false);
    assert.ok(full.includeRoots.includes('app') && full.includeRoots.includes('cmd') && full.includeRoots.includes('pkg'));

    const capped = runCli(['index-repo', '--repo', repoRoots, '--max-files', '2']);
    assert.equal(capped.fileCount, 2);
    assert.equal(capped.truncatedByCap, true);

    writeFile(path.join(repoFlat, 'main.ts'), 'export function flatEntry(): number { return 7; }\n');
    const flat = runCli(['index-repo', '--repo', repoFlat]);
    assert.deepEqual(flat.includeRoots, ['.']);
    assert.equal(flat.fileCount, 1);
    assert.equal(flat.truncatedByCap, false);
  } finally {
    fs.rmSync(repoRoots, { recursive: true, force: true });
    fs.rmSync(repoFlat, { recursive: true, force: true });
  }
});

test('VorCLI #5: skips vendor/build/out/target/third_party in nested and top-level walks, supports --include-excluded-dirs without unlocking sealed/secrets, and reports empty scans', () => {
  const tmpRepo = makeTempDir('odin-vor-excludes-');
  const tmpEmpty = makeTempDir('odin-vor-empty-');
  try {
    writeFile(path.join(tmpRepo, 'src/main.ts'), 'export function mainEntry(): number { return 1; }\n');
    writeFile(path.join(tmpRepo, 'src/vendor/x.py'), 'def vendored():\n  return 1\n');
    writeFile(path.join(tmpRepo, 'src/build/x.js'), 'export function built() { return 2; }\n');
    writeFile(path.join(tmpRepo, 'src/out/x.ts'), 'export function outFn(): number { return 3; }\n');
    writeFile(path.join(tmpRepo, 'src/target/x.ts'), 'export function targetFn(): number { return 4; }\n');
    writeFile(path.join(tmpRepo, 'src/target/x.rs'), 'pub fn target_rs() -> i32 { 4 }\n');
    writeFile(path.join(tmpRepo, 'src/third_party/x.go'), 'package tp\nfunc Tp() int { return 5 }\n');
    writeFile(path.join(tmpRepo, 'target/top.ts'), 'export function topTarget(): number { return 6; }\n');
    writeFile(path.join(tmpRepo, 'third_party/top.py'), 'def top_tp():\n  return 7\n');
    writeFile(path.join(tmpRepo, 'ODIN-sealed/secret.ts'), 'export function sealedFn(): number { return 99; }\n');
    writeFile(path.join(tmpRepo, 'secrets/creds.ts'), 'export function secretFn(): number { return 100; }\n');
    writeFile(path.join(tmpRepo, '.env/prod.ts'), 'export function envFn(): number { return 101; }\n');

    const defaultScan = runCli(['index-repo', '--repo', tmpRepo]);
    assert.equal(defaultScan.fileCount, 1);
    assert.ok(!defaultScan.includeRoots.includes('target'));
    assert.ok(!defaultScan.includeRoots.includes('third_party'));
    assert.ok(!defaultScan.includeRoots.includes('ODIN-sealed'));
    assert.ok(!defaultScan.includeRoots.includes('secrets'));
    assert.ok(defaultScan.skippedExcludedDirs.includes('target'));
    assert.ok(defaultScan.skippedExcludedDirs.includes('third_party'));
    assert.ok(!defaultScan.skippedExcludedDirs.some((d) => d.includes('ODIN-sealed') || d.includes('secrets') || d.includes('.env')));

    const overrideScan = runCli([
      'index-repo',
      '--repo',
      tmpRepo,
      '--include-excluded-dirs',
      'target,build,ODIN-sealed,secrets,.env',
    ]);
    assert.equal(overrideScan.fileCount, 4, 'Should include src/main.ts, src/build/x.js, src/target/x.ts, and target/top.ts');
    assert.ok(overrideScan.includeRoots.includes('target'));
    assert.ok(!overrideScan.includeRoots.includes('ODIN-sealed'));
    assert.ok(!overrideScan.includeRoots.includes('secrets'));
    assert.ok(!overrideScan.includeRoots.includes('.env'));

    // Empty scan with only excluded folders + sealed folder
    writeFile(path.join(tmpEmpty, 'build/only.js'), 'export function onlyBuilt() { return 1; }\n');
    writeFile(path.join(tmpEmpty, 'target/only.ts'), 'export function onlyTarget(): number { return 2; }\n');
    writeFile(path.join(tmpEmpty, 'ODIN-sealed/hidden.ts'), 'export function hidden(): number { return 3; }\n');

    const emptyScan = runCli(['index-repo', '--repo', tmpEmpty]);
    assert.equal(emptyScan.fileCount, 0);
    assert.ok(emptyScan.skippedExcludedDirs.includes('build'));
    assert.ok(emptyScan.skippedExcludedDirs.includes('target'));
    assert.ok(!emptyScan.skippedExcludedDirs.some((d) => d.includes('ODIN-sealed')));
    assert.ok(typeof emptyScan.emptyScanHint === 'string' && emptyScan.emptyScanHint.includes('--include-excluded-dirs'));
    assert.ok(!emptyScan.emptyScanHint.includes('ODIN-sealed'));
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
    fs.rmSync(tmpEmpty, { recursive: true, force: true });
  }
});

test('VorCLI #6: odin_yggdrasil(ingest) routes supported code files to Vör, warns on repeated slow-path calls, and honors contentMode="prose"', async () => {
  const tmpData = makeTempDir('odin-vor-mcp-route-');
  const session = mcpPkg.createHeadlessOdinSession({ dataRootDir: tmpData });
  const mcp = mcpPkg.createOdinMcpServer(session);
  try {
    const r1 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'src/math.ts',
          prose: 'export function addFn(a: number, b: number): number { return a + b; }\n',
        },
      },
    });
    const p1 = r1.result.structuredContent;
    assert.equal(p1.routedToVor, true);
    assert.ok(p1.createdCardCount >= 2, 'Must create MOD + TEC card via Vör');
    assert.equal(p1.warning, undefined, 'First call must not emit repeated slow-path warning');

    const r2 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'src/util.ts',
          prose: 'export function utilFn(): number { return 42; }\n',
        },
      },
    });
    const p2 = r2.result.structuredContent;
    assert.equal(p2.routedToVor, true);
    assert.ok(typeof p2.warning === 'string' && p2.warning.includes('index-repo'), 'Repeated source ingest must warn and point to index-repo');

    const r3 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'src/notes.ts',
          contentMode: 'prose',
          prose: 'Alice builds a telescope in the observatory.',
        },
      },
    });
    const p3 = r3.result.structuredContent;
    assert.equal(p3.routedToVor, undefined, 'Explicit contentMode="prose" must bypass Vör routing');
    assert.ok(p3.passageNuid, 'Prose mode must create passage card');
  } finally {
    session.close();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorCLI #7: odin_yggdrasil(ingest) routes .py, .go, and .c files to Vör and emits expected symbols', async () => {
  const tmpData = makeTempDir('odin-vor-mcp-langs-');
  const session = mcpPkg.createHeadlessOdinSession({ dataRootDir: tmpData });
  const mcp = mcpPkg.createOdinMcpServer(session);
  try {
    const pyRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'pkg/worker.py',
          prose: 'import os\nclass JobRunner(BaseRunner):\n    pass\ndef start_jobs():\n    return 1\n',
        },
      },
    });
    const pyBody = pyRes.result.structuredContent;
    assert.equal(pyBody.routedToVor, true);
    assert.equal(pyBody.codeMeta?.language, 'python');
    const pyCards = Array.from(session.getWorld().cards.values()).filter((c) => !c.deleted);
    assert.ok(pyCards.some((c) => c.title === 'JobRunner'));
    assert.ok(pyCards.some((c) => c.title === 'start_jobs'));
    assert.ok(pyCards.some((c) => c.title === 'BaseRunner'));

    const goRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'cmd/server.go',
          prose: 'package main\nimport "fmt"\ntype Server struct {\n    Port int\n}\nfunc StartServer() {\n    fmt.Println("hi")\n}\n',
        },
      },
    });
    const goBody = goRes.result.structuredContent;
    assert.equal(goBody.routedToVor, true);
    assert.equal(goBody.codeMeta?.language, 'go');
    const goCards = Array.from(session.getWorld().cards.values()).filter((c) => !c.deleted);
    assert.ok(goCards.some((c) => c.title === 'Server'));
    assert.ok(goCards.some((c) => c.title === 'StartServer'));

    const cRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'kernel/alloc.c',
          prose: '#include "alloc.h"\nint alloc_page(int order) {\n    return order + 1;\n}\n',
        },
      },
    });
    const cBody = cRes.result.structuredContent;
    assert.equal(cBody.routedToVor, true);
    assert.equal(cBody.codeMeta?.language, 'c');
    const cCards = Array.from(session.getWorld().cards.values()).filter((c) => !c.deleted);
    assert.ok(cCards.some((c) => c.title === 'alloc_page'));
    assert.ok(cCards.some((c) => c.title === 'alloc.h'));
  } finally {
    session.close();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

