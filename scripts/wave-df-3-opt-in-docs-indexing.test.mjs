// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-df-3-opt-in-docs-indexing.test.mjs | @lang: javascript | @theory: Opt-In Deterministic Markdown Doc Section Indexing (--include-docs)
// @intent: Verify DF-3.1 through DF-3.3 using strictly repo-agnostic synthetic repos, fail-closed security (sealedPaths, EXCLUDED_FILES, secrets), CLI round-trip, dual-locale byte parity, and MCP tools/list ceilings under the 96 MB heap gate.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts', 'odin-cli.mjs');
const storeUrl = pathToFileURL(path.join(rootDir, 'packages', 'core-store-json', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const {
  extractMarkdownSections,
  indexRepositoryWithVor,
  loadWorldVaultFromDisk,
  resolveWorkspacePaths,
} = await import(storeUrl);
const { createHeadlessOdinSession, createOdinMcpServer } = await import(mcpUrl);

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

function buildSyntheticRepoWithDocs(dir) {
  writeFile(path.join(dir, 'src/app.ts'), 'export function runApp(): number { return 1; }\n');
  writeFile(
    path.join(dir, 'README.md'),
    [
      '# Project Overview',
      'Core service overview paragraph.',
      '',
      '## Usage',
      '```bash',
      '# comment inside fence must not become a heading',
      'npm start',
      '```',
      '',
    ].join('\n'),
  );
  writeFile(
    path.join(dir, 'docs/arch.md'),
    [
      '# Architecture',
      'Top-level component layout.',
      '',
      '## Storage',
      'Persists records deterministically.',
      '',
      '### Indexing',
      'Uses single-pass scans.',
      '',
    ].join('\n'),
  );
  writeFile(
    path.join(dir, 'docs/nested/spec.md'),
    [
      '# Protocol Spec',
      'Wire format notes.',
      '',
      '## Frames',
      'Bounded payload frames.',
      '',
    ].join('\n'),
  );
  // Fail-closed excluded/secret/sealed files
  writeFile(path.join(dir, 'docs/blackboard.md'), '# Excluded\nBLACKBOARD_CANARY_881\n');
  writeFile(path.join(dir, 'docs/secrets_notes.md'), '# Secret\nSECRET_FILE_CANARY_882\n');
  writeFile(path.join(dir, 'docs/private.md'), '# Private\nSEALED_DOC_CANARY_991\n');
}

test('DF-3.1: default indexRepositoryWithVor skips docs/ and emits zero DOC cards', () => {
  const repo = makeTempDir('odin-df3-default-');
  try {
    buildSyntheticRepoWithDocs(repo);
    const res = indexRepositoryWithVor({ repoRoot: repo, includeTests: true, maxFiles: 50 });
    assert.equal(res.docFileCount, undefined);
    assert.equal(res.docSectionCount, undefined);
    const docCards = res.cards.filter((c) => c.type === 'DOC' || c.sig === 'DOC');
    assert.equal(docCards.length, 0);
    assert.equal(res.fileCount, 1);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DF-3.2: extractMarkdownSections handles h1-h3, fenced code blocks, and caps', () => {
  const md = [
    'Intro line before heading.',
    '# Heading One',
    'Summary one.',
    '```python',
    '# Not a heading',
    'def x(): pass',
    '```',
    '## Heading Two ##',
    'Summary two.',
    '### Heading Three',
    'A'.repeat(200),
  ].join('\n');

  const secs = extractMarkdownSections('docs/sample.md', md, { maxSections: 4, maxBodyChars: 120 });
  assert.equal(secs.length, 4);
  assert.equal(secs[0].heading, 'sample.md');
  assert.equal(secs[0].level, 1);
  assert.equal(secs[0].startLine, 1);
  assert.equal(secs[1].heading, 'Heading One');
  assert.equal(secs[1].level, 1);
  assert.equal(secs[1].startLine, 2);
  assert.equal(secs[2].heading, 'Heading Two');
  assert.equal(secs[2].level, 2);
  assert.equal(secs[2].startLine, 8);
  assert.equal(secs[3].heading, 'Heading Three');
  assert.equal(secs[3].level, 3);
  assert.ok(secs[3].body.length <= 120);
  assert.ok(secs.every((s) => s.heading !== 'Not a heading'));
  assert.equal(secs[1].span, 'docs/sample.md:2-7');
});

test('DF-3.1 & DF-3.2: includeDocs indexes root + docs/*.md with parentContainerId and fail-closed exclusions', () => {
  const repo = makeTempDir('odin-df3-optin-');
  try {
    buildSyntheticRepoWithDocs(repo);
    const res = indexRepositoryWithVor({
      repoRoot: repo,
      includeTests: true,
      includeDocs: true,
      sealedPaths: ['docs/private.md'],
      maxFiles: 50,
    });
    assert.equal(res.docFileCount, 3);
    assert.equal(res.docSectionCount, 7);

    const cardByNuid = new Map(res.cards.map((c) => [c.nuid, c]));
    const docFileCards = res.cards.filter((c) => c.tags?.includes('vor-doc'));
    const docSecCards = res.cards.filter((c) => c.tags?.includes('vor-doc-section'));
    assert.equal(docFileCards.length, 3);
    assert.equal(docSecCards.length, 7);

    assert.deepEqual(
      docFileCards.map((c) => c.title).sort(),
      ['README.md', 'docs/arch.md', 'docs/nested/spec.md'],
    );

    // Every section card has a valid parentContainerId pointing to its DOC file card
    for (const sec of docSecCards) {
      assert.ok(sec.parentContainerId, `Missing parentContainerId on ${sec.nuid}`);
      const parent = cardByNuid.get(sec.parentContainerId);
      assert.ok(parent && parent.tags?.includes('vor-doc'), `Invalid parentContainerId ${sec.parentContainerId}`);
      assert.equal(parent.fields?.file_path, sec.fields?.file_path);
    }

    // Contains links exist and zero dangling links exist across the entire graph
    const containsLinks = res.links.filter((l) => l.relationshipType === 'contains');
    assert.equal(containsLinks.length, 7);
    for (const l of res.links) {
      assert.ok(cardByNuid.has(l.sourceNuid), `Dangling sourceNuid ${l.sourceNuid}`);
      assert.ok(cardByNuid.has(l.targetNuid), `Dangling targetNuid ${l.targetNuid}`);
    }

    // Fail-closed: excluded, secret, and sealed docs must never appear
    const serialized = JSON.stringify(res.cards);
    for (const canary of ['BLACKBOARD_CANARY_881', 'SECRET_FILE_CANARY_882', 'SEALED_DOC_CANARY_991', 'docs/private.md', 'docs/blackboard.md', 'docs/secrets_notes.md']) {
      assert.equal(serialized.includes(canary), false, `Security leak: found ${canary}`);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DF-3.3: odin-cli --help documents --include-docs and index-repo dry-run + persist round-trip', () => {
  const helpRes = runCli(['--help']);
  assert.equal(helpRes.status, 0, helpRes.stderr);
  assert.ok(helpRes.stdout.includes('--include-docs'));

  const repo = makeTempDir('odin-df3-cli-repo-');
  const dataDir = makeTempDir('odin-df3-cli-data-');
  try {
    buildSyntheticRepoWithDocs(repo);
    const dryRes = runCli(['index-repo', '--repo', repo, '--include-docs']);
    assert.equal(dryRes.status, 0, dryRes.stderr);
    const dryJson = JSON.parse(dryRes.stdout);
    assert.equal(dryJson.ok, true);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.includeDocs, true);
    assert.ok(dryJson.docFileCount >= 2);
    assert.ok(dryJson.docSectionCount >= 4);

    const saveRes = runCli([
      'index-repo',
      '--repo', repo,
      '--data-dir', dataDir,
      '--vault', 'docs-test',
      '--include-docs',
    ]);
    assert.equal(saveRes.status, 0, saveRes.stderr);
    const saveJson = JSON.parse(saveRes.stdout);
    assert.equal(saveJson.ok, true);
    assert.equal(saveJson.includeDocs, true);
    assert.ok(saveJson.heapUsedMb < 96);

    const { vaultPath } = resolveWorkspacePaths(dataDir, 'docs-test');
    const vault = loadWorldVaultFromDisk(vaultPath);
    assert.ok(vault);
    const byNuid = new Map((vault.cards ?? []).map((c) => [c.nuid, c]));
    const secCards = (vault.cards ?? []).filter((c) => c.tags?.includes('vor-doc-section'));
    assert.ok(secCards.length >= 4);
    for (const sec of secCards) {
      const parent = byNuid.get(sec.parentContainerId);
      assert.ok(parent && parent.tags?.includes('vor-doc'), `Persisted DOC section lost parentContainerId: ${sec.nuid}`);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('DF-3 invariants: dual-locale byte parity and MCP tools/list ceilings', async () => {
  const repo = makeTempDir('odin-df3-parity-');
  try {
    buildSyntheticRepoWithDocs(repo);
    const script = `
      import { indexRepositoryWithVor } from ${JSON.stringify(storeUrl)};
      const res = indexRepositoryWithVor({ repoRoot: ${JSON.stringify(repo)}, includeTests: true, includeDocs: true, sealedPaths: ['docs/private.md'], maxFiles: 50 });
      process.stdout.write(JSON.stringify({
        docFileCount: res.docFileCount,
        docSectionCount: res.docSectionCount,
        cards: res.cards.map((c) => ({ nuid: c.nuid, title: c.title, parent: c.parentContainerId, span: c.fields?.span })),
        links: res.links.map((l) => ({ s: l.sourceNuid, t: l.targetNuid, r: l.relationshipType })),
      }));
    `;
    const runLocale = (loc) =>
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { cwd: rootDir, env: { ...process.env, LC_ALL: loc, LANG: loc }, encoding: 'utf8' },
      );
    assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }

  const cases = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of cases) {
    const tmpDir = makeTempDir('odin-df3-mcp-');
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
