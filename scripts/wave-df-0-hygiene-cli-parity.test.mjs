// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-df-0-hygiene-cli-parity.test.mjs | @lang: javascript | @theory: Dogfood Fixes Wave DF-0 (Hygiene, CLI Parity, TS/JSX Indexing, GeriFreki Surface matchedTerms)
// @intent: Verify DF-0.1 through DF-0.8 using strictly repo-agnostic synthetic fixtures, dual-locale byte parity, and MCP tools/list ceilings under the 96 MB heap gate.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts', 'odin-cli.mjs');

const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const storeUrl = pathToFileURL(path.join(rootDir, 'packages', 'core-store-json', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const {
  sanitizeCreditKey,
  YggdrasilLexicalGraph,
} = await import(coreUrl);

const {
  indexRepositoryWithVor,
  extractSourceFileAst,
} = await import(storeUrl);

const {
  runAdvisoryCodeCardContractCheck,
  buildGeriFrekiVector,
  GeriFrekiIndex,
} = await import(lingUrl);

const {
  createHeadlessOdinSession,
  createOdinMcpServer,
} = await import(mcpUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function runCli(args, envOverride = {}) {
  return spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: { ...process.env, ...envOverride },
    },
  );
}

function makeCodeCard(overrides = {}) {
  return {
    id: 'TEC-DF0-1',
    nuid: 'TEC-DF0-1',
    version: 1,
    title: 'parseConfig',
    type: 'TEC',
    content: '',
    tags: ['code'],
    fields: {
      symbol_name: 'parseConfig',
      symbol_kind: 'function',
      members_preview: 'parseAuth, parseConfig, ...',
      calls_preview: 'runCheck(), runAudit; …',
      ...(overrides.fields ?? {}),
    },
    links: [],
    ...overrides,
  };
}

function buildSyntheticVerbLexicon() {
  const lex = new YggdrasilLexicalGraph();
  lex.registerSynsetOverlay([
    {
      id: 'act.v.01',
      lemma: 'act',
      pos: 'VERB',
      gloss: 'Perform an action.',
      sig: 'CPT',
      hypernymId: null,
      hyponymIds: ['sprint.v.01', 'dash.v.01'],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: ['action'],
      antonyms: [],
      inflections: [],
      tags: ['verb', 'irregular', 'action'],
      contextCueTags: [],
      status: 'verified',
      provenance: 'test:df0',
    },
    {
      id: 'sprint.v.01',
      lemma: 'sprint',
      pos: 'VERB',
      gloss: 'Run at full speed.',
      sig: 'CPT',
      hypernymId: 'act.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: ['ran'],
      antonyms: [],
      inflections: [],
      tags: ['motion', 'verb'],
      contextCueTags: [],
      status: 'verified',
      provenance: 'test:df0',
    },
    {
      id: 'dash.v.01',
      lemma: 'dash',
      pos: 'VERB',
      gloss: 'Move swiftly.',
      sig: 'CPT',
      hypernymId: 'act.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['motion', 'verb'],
      contextCueTags: [],
      status: 'verified',
      provenance: 'test:df0',
    },
  ]);
  return lex;
}

test('DF-0.1: sanitizeCreditKey strips ASCII control chars and Unicode BiDi controls/isolates', () => {
  const bidiSamples = [
    '\u061calpha',
    'a\u200eb',
    'a\u200fc',
    'x\u202ay\u202bz\u202cw\u202dv\u202eu',
    'm\u2066n\u2067o\u2068p\u2069q',
    '\u0000\u0007hi\u001f\u007f!',
  ];
  assert.equal(sanitizeCreditKey(bidiSamples[0]), 'alpha');
  assert.equal(sanitizeCreditKey(bidiSamples[1]), 'ab');
  assert.equal(sanitizeCreditKey(bidiSamples[2]), 'ac');
  assert.equal(sanitizeCreditKey(bidiSamples[3]), 'xyzwvu');
  assert.equal(sanitizeCreditKey(bidiSamples[4]), 'mnopq');
  assert.equal(sanitizeCreditKey(bidiSamples[5]), 'hi!');
  // Preserves ordinary UTF-8 and enforces length cap
  assert.equal(sanitizeCreditKey('  café\u202e_\u2066key  ', 8), 'café_key');
});

test('DF-0.2: runAdvisoryCodeCardContractCheck uses exact token membership for previews', () => {
  const card = makeCodeCard();

  const partial = runAdvisoryCodeCardContractCheck({
    card,
    expectedMembers: ['parse'],
    expectedCalls: ['run'],
  });
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.missingMembers, ['parse']);
  assert.deepEqual(partial.missingCalls, ['run']);

  const exact = runAdvisoryCodeCardContractCheck({
    card,
    expectedMembers: ['parseAuth', 'parseConfig'],
    expectedCalls: ['runCheck', 'runAudit'],
  });
  assert.equal(exact.ok, true);
  assert.deepEqual(exact.missingMembers, []);
  assert.deepEqual(exact.missingCalls, []);
  assert.equal(exact.mismatches.length, 0);
});

test('DF-0.3: odin-cli supports --help, -h, and help with exit code 0', () => {
  for (const flag of ['--help', '-h', 'help']) {
    const res = runCli([flag]);
    assert.equal(res.status, 0, `${flag} stderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('Usage: odin-cli'));
    for (const sub of ['doctor', 'index-repo', 'export', 'cartridge', 'seams', 'ast-ear']) {
      assert.ok(res.stdout.includes(sub), `${flag} output missing ${sub}`);
    }
  }
});

test('DF-0.4 & DF-0.5: odin-cli export defaults to bfs and accepts --vault', () => {
  const repo = makeTempDir('odin-df0-exp-repo-');
  const dataDir = makeTempDir('odin-df0-exp-data-');
  const outDir = makeTempDir('odin-df0-exp-out-');
  try {
    writeFile(path.join(repo, 'src/a.ts'), 'export function alpha(): number { return 1; }\n');
    writeFile(path.join(repo, 'src/b.ts'), 'export function beta(): number { return 2; }\n');

    const idx = runCli(['index-repo', '--repo', repo, '--data-dir', dataDir, '--vault', 'alpha']);
    assert.equal(idx.status, 0, idx.stderr);
    const idxJson = JSON.parse(idx.stdout);
    assert.equal(idxJson.dryRun, false);

    const outDefault = path.join(outDir, 'default.mmd');
    const expDefault = runCli([
      'export',
      '--format', 'mmd',
      '--data-dir', dataDir,
      '--vault', 'alpha',
      '--max-nodes', '3',
      '--out', outDefault,
    ]);
    assert.equal(expDefault.status, 0, expDefault.stderr);
    const expDefaultJson = JSON.parse(expDefault.stdout);
    assert.equal(expDefaultJson.ok, true);
    assert.equal(expDefaultJson.order, 'bfs');

    const outDfs = path.join(outDir, 'explicit.mmd');
    const expDfs = runCli([
      'export',
      '--format', 'mmd',
      '--data-dir', dataDir,
      '--vault', 'alpha',
      '--order', 'dfs',
      '--max-nodes', '3',
      '--out', outDfs,
    ]);
    assert.equal(expDfs.status, 0, expDfs.stderr);
    const expDfsJson = JSON.parse(expDfs.stdout);
    assert.equal(expDfsJson.ok, true);
    assert.equal(expDfsJson.order, 'dfs');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('DF-0.6: index-repo with --data-dir and no --vault stays dry-run and emits notice', () => {
  const repo = makeTempDir('odin-df0-dry-repo-');
  const dataDir = makeTempDir('odin-df0-dry-data-');
  try {
    writeFile(path.join(repo, 'src/item.ts'), 'export function ping(): string { return "ok"; }\n');

    const res = runCli(['index-repo', '--repo', repo, '--data-dir', dataDir]);
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.dryRun, true);
    assert.equal(typeof parsed.note, 'string');
    assert.ok(parsed.note.includes('--vault'));
    assert.ok(res.stderr.includes('--vault'));
    assert.deepEqual(fs.readdirSync(dataDir), []);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('DF-0.7: SOURCE_EXT_RE includes .mts/.cts/.jsx and TEST_FILE_RE excludes .rs', () => {
  const repo = makeTempDir('odin-df0-ext-repo-');
  try {
    writeFile(path.join(repo, 'mod.mts'), 'export function mtsHelper(): number { return 1; }\n');
    writeFile(path.join(repo, 'cfg.cts'), 'export function ctsHelper(): number { return 2; }\n');
    writeFile(path.join(repo, 'view.jsx'), 'export function ViewBox() { return null; }\n');
    writeFile(path.join(repo, 'mod.test.mts'), 'export function testMts(): void {}\n');
    writeFile(path.join(repo, 'lib_test.rs'), 'fn helper() {}\n');
    writeFile(path.join(repo, 'test_crate.rs'), 'fn other() {}\n');

    const indexed = indexRepositoryWithVor({
      repoRoot: repo,
      includeTests: true,
      maxFiles: 50,
    });
    const relPaths = indexed.files.map((f) => f.relPath).sort();
    assert.deepEqual(relPaths, ['cfg.cts', 'mod.mts', 'mod.test.mts', 'view.jsx']);

    const mtsTest = indexed.files.find((f) => f.relPath === 'mod.test.mts');
    assert.equal(mtsTest?.isTestFile, true);
    for (const rel of ['mod.mts', 'cfg.cts', 'view.jsx']) {
      const f = indexed.files.find((x) => x.relPath === rel);
      assert.ok(f && f.symbols.length >= 1, `Expected symbols for ${rel}`);
    }

    assert.notEqual(extractSourceFileAst('lib_test.rs', 'fn a() {}').isTestFile, true);
    assert.notEqual(extractSourceFileAst('test_crate.rs', 'fn b() {}').isTestFile, true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DF-0.8: GeriFrekiIndex keeps matchedTerms free of phylum/POS tags while preserving y: recall', () => {
  const lexicon = buildSyntheticVerbLexicon();
  const vec = buildGeriFrekiVector('sprint across bridge', { lexicon });
  assert.equal(vec.tokens.has('irregular'), false);
  assert.equal(vec.tokens.has('verb'), false);
  assert.equal(vec.tokens.has('act'), false);
  assert.equal(vec.tokens.has('action'), false);
  assert.equal(vec.tokens.has('sprint'), true);
  assert.equal(vec.tokens.has('bridge'), true);

  const index = new GeriFrekiIndex({ lexicon });
  index.upsert(
    'CARD-1',
    'Courier Note',
    'The courier sprint across the stone bridge with the sealed ledger.',
    [],
    [],
  );

  const exactHits = index.search('sprint bridge', 5);
  assert.ok(exactHits.length >= 1);
  const top = exactHits[0];
  assert.equal(top.nuid, 'CARD-1');
  assert.ok(top.matchedTerms.includes('sprint'));
  assert.ok(top.matchedTerms.includes('bridge'));
  for (const leak of ['irregular', 'verb', 'act', 'action', 'motion']) {
    assert.equal(top.matchedTerms.includes(leak), false, `matchedTerms leaked ${leak}`);
  }

  // Synonym/sibling sharing hypernym act.v.01 still recalls via y: vector features
  const synHits = index.search('dash', 5);
  assert.ok(synHits.some((h) => h.nuid === 'CARD-1'), 'Expected y: vector recall for sibling verb');
  const synHit = synHits.find((h) => h.nuid === 'CARD-1');
  assert.equal(synHit.matchedTerms.includes('irregular'), false);
  assert.equal(synHit.matchedTerms.includes('action'), false);
});

test('DF-0 invariants: dual-locale byte parity and MCP tools/list ceilings', async () => {
  const probeScript = `
    import { pathToFileURL } from 'node:url';
    import path from 'node:path';
    const root = process.cwd();
    const core = await import(pathToFileURL(path.join(root, 'packages/core/dist/index.js')).href);
    const ling = await import(pathToFileURL(path.join(root, 'packages/linguistics/dist/index.js')).href);
    const lex = new core.YggdrasilLexicalGraph();
    const key = core.sanitizeCreditKey('I\\u202e\\u200fITEM_KEY\\u2066');
    const chk = ling.runAdvisoryCodeCardContractCheck({
      card: {
        id: 'TEC-LOC-1', nuid: 'TEC-LOC-1', version: 1, title: 'check', type: 'TEC', content: '', tags: [],
        fields: { symbol_name: 'check', symbol_kind: 'function', members_preview: 'initItem, runItem', calls_preview: 'callItem()' },
        links: [],
      },
      expectedMembers: ['init', 'initItem'],
      expectedCalls: ['callItem'],
    });
    const vec = ling.buildGeriFrekiVector('ITEM check', { lexicon: lex });
    process.stdout.write(JSON.stringify({ key, mismatches: chk.mismatches.length, tokens: Array.from(vec.tokens) }));
  `;
  const runLocale = (loc) =>
    execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', probeScript],
      { cwd: rootDir, env: { ...process.env, LC_ALL: loc, LANG: loc }, encoding: 'utf8' },
    );
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));

  const cases = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of cases) {
    const tmpDir = makeTempDir('odin-df0-mcp-');
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const server = createOdinMcpServer(session);
    try {
      const res = await server.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const size = JSON.stringify(res.result.tools).length;
      assert.ok(size <= ceiling, `${label} tools/list = ${size} > ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
