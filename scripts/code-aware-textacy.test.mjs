// @target: /scripts/code-aware-textacy.test.mjs | @lang: javascript | @theory: Lexical Scanning & Code-Aware Neuro-Symbolic Ingest
// @intent: Regression checks for single-pass code-block masking (fenced markdown + braced Rune blocks), deterministic source-code extraction, exact @-scoped symbol preservation, and contentMode overrides.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  analyzeProseWithTextacy,
  scanAndMaskEmbeddedCodeBlocks,
} from '../packages/linguistics/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function openSession(dataRootDir) {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: 'creator',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  return { session, mcp: createOdinMcpServer(session) };
}

function liveCards(session) {
  return [...session.getWorld().cards.values()].filter((c) => c && !c.deleted);
}

test('scanAndMaskEmbeddedCodeBlocks masks fences, unclosed fences, and braced Rune blocks with exact offsets', () => {
  const plain = 'Plain prose without fences or directives. Keep this exact string reference.';
  const plainRes = scanAndMaskEmbeddedCodeBlocks(plain);
  assert.equal(plainRes.maskedText, plain);
  assert.equal(plainRes.codeBlocks.length, 0);
  assert.equal(plainRes.maskedCharCount, 0);

  const sample = [
    'Before block.',
    '```typescript',
    'export function FakeSymbolAlpha(x: number) { return x + 1; }',
    '```',
    'Middle sentence mentions Harbor Relay with `InlineFakeToken(x)` and ``double `backtick` span`` plus a`lone tick.',
    '~~~python',
    'class GhostTildeWidget:',
    '    pass',
    '~~~',
    '@SCOPE: vault.alpha {',
    '  @BAYES: belief_one { prior = 0.7; }',
    '  @TASK: check_latch { pre = ["locked"]; }',
    '}',
    'Afterward sentinel prose remains intact.',
    '```bash',
    'echo UnclosedFenceToken should be masked to EOF',
  ].join('\n');

  const res = scanAndMaskEmbeddedCodeBlocks(sample);
  assert.equal(res.maskedText.length, sample.length, 'masked text must preserve exact byte/char length');
  assert.equal(res.codeBlocks.length, 4);
  assert.equal(res.inlineCodeCount, 2);
  assert.deepEqual(
    res.codeBlocks.map((b) => [b.kind, b.language]),
    [
      ['fenced', 'typescript'],
      ['fenced', 'python'],
      ['rune_block', 'lorescript'],
      ['fenced', 'bash'],
    ],
  );
  assert.ok(res.maskedCharCount > 100);
  assert.equal(
    res.maskedText.indexOf('Middle sentence mentions Harbor Relay'),
    sample.indexOf('Middle sentence mentions Harbor Relay'),
  );
  assert.equal(
    res.maskedText.indexOf('plus a`lone tick.'),
    sample.indexOf('plus a`lone tick.'),
  );
  assert.equal(
    res.maskedText.indexOf('Afterward sentinel prose remains intact.'),
    sample.indexOf('Afterward sentinel prose remains intact.'),
  );
  assert.equal(res.maskedText.includes('FakeSymbolAlpha'), false);
  assert.equal(res.maskedText.includes('InlineFakeToken'), false);
  assert.equal(res.maskedText.includes('double `backtick` span'), false);
  assert.equal(res.maskedText.includes('GhostTildeWidget'), false);
  assert.equal(res.maskedText.includes('belief_one'), false);
  assert.equal(res.maskedText.includes('UnclosedFenceToken'), false);

  const analysis = analyzeProseWithTextacy(sample, { sourceDoc: 'notes.md' });
  assert.equal(analysis.codeMeta?.mode, 'prose');
  assert.equal(analysis.codeMeta?.codeBlockCount, 4);
  assert.equal(analysis.codeMeta?.inlineCodeCount, 2);
  assert.equal(analysis.entities.some((e) => e.name.includes('FakeSymbolAlpha')), false);
  assert.equal(analysis.entities.some((e) => e.name.includes('InlineFakeToken')), false);
  assert.equal(analysis.entities.some((e) => e.name.includes('GhostTildeWidget')), false);
  assert.equal(analysis.entities.some((e) => e.name.includes('UnclosedFenceToken')), false);
});

test('real docs/LORESCRIPT.md ingest masks embedded blocks while keeping Box content verbatim', async () => {
  const docText = fs.readFileSync(path.join(REPO_ROOT, 'docs/LORESCRIPT.md'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-code-doc-'));
  const { session, mcp } = openSession(dir);
  try {
    const res = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'docs/LORESCRIPT.md',
      prose: docText,
      splitByHeadings: true,
    });
    assert.equal(res.result.isError, undefined);
    const body = res.result.structuredContent;
    assert.equal(body.ok, true);
    assert.equal(body.codeMeta?.mode, 'prose');
    assert.equal(
      body.codeMeta?.codeBlockCount,
      9,
      `expected exactly 9 fenced/Rune blocks in docs/LORESCRIPT.md, got ${body.codeMeta?.codeBlockCount}`,
    );
    assert.ok(
      (body.codeMeta?.inlineCodeCount ?? 0) >= 500,
      `expected >= 500 masked inline code spans in docs/LORESCRIPT.md, got ${body.codeMeta?.inlineCodeCount}`,
    );
    assert.ok(
      body.createdCardCount < 280,
      `expected < 280 created cards for docs/LORESCRIPT.md (down from 430), got ${body.createdCardCount}`,
    );

    const cardTitles = new Set(liveCards(session).map((c) => c.title));
    for (const noisy of ['ODIN-CHA-REYES-FE-SYD', 'CircuitBreaker', 'LS1303', 'LEGACY_CONTEXT']) {
      assert.equal(cardTitles.has(noisy), false, `masked code token "${noisy}" must not become a standalone entity card`);
    }

    const fencedPassage = liveCards(session).find(
      (c) => body.passageNuids.includes(c.nuid) && String(c.content ?? '').includes('```'),
    );
    assert.ok(fencedPassage, 'expected at least one passage card retaining verbatim fenced code');
    const opened = await callTool(mcp, 2, 'odin_huginn', {
      action: 'open',
      entity: fencedPassage.nuid,
    });
    assert.equal(opened.result.isError, undefined);
    assert.ok(
      opened.result.content[0].text.includes('```'),
      'odin_huginn(open) must preserve verbatim fenced code block inside Box content',
    );

    const lsSearch = await callTool(mcp, 3, 'odin_huginn', {
      action: 'search',
      query: 'LS1303',
    });
    assert.equal(lsSearch.result.isError, undefined);
    assert.ok(
      (lsSearch.result.structuredContent?.count ?? 0) >= 1,
      'verbatim inline code token LS1303 must remain searchable from the Box',
    );
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real pantheon.ts and cli.ts auto-detect code mode and emit deterministic module graphs', async () => {
  const pantheonSrc = fs.readFileSync(path.join(REPO_ROOT, 'packages/core/src/pantheon.ts'), 'utf8');
  const cliSrc = fs.readFileSync(path.join(REPO_ROOT, 'packages/mcp/src/cli.ts'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-code-src-'));
  const { session, mcp } = openSession(dir);
  try {
    const pRes = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'packages/core/src/pantheon.ts',
      prose: pantheonSrc,
    });
    assert.equal(pRes.result.isError, undefined);
    const pBody = pRes.result.structuredContent;
    assert.equal(pBody.ok, true);
    assert.equal(pBody.codeMeta?.mode, 'code');
    assert.equal(pBody.codeMeta?.language, 'typescript');
    assert.equal(pBody.discoveredWhispers.length, 0);
    assert.ok(
      pBody.createdCardCount <= 65,
      `expected <= 65 created cards for pantheon.ts (down from 157), got ${pBody.createdCardCount}`,
    );

    const pPassage = liveCards(session).find((c) => c.nuid === pBody.passageNuid);
    assert.ok(pPassage);
    assert.ok(pPassage.tags.includes('code-module'));
    assert.equal(pPassage.fields.code_language, 'typescript');
    assert.equal(pPassage.content.includes(pantheonSrc.slice(0, 120)), true);

    const pLinks = session.getWorld().links.filter((l) => l.sourceNuid === pPassage.nuid);
    assert.ok(
      pLinks.some((l) => l.relationshipType === 'defines'),
      'pantheon.ts must emit defines edges from its module card',
    );

    const cRes = await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'packages/mcp/src/cli.ts',
      prose: cliSrc,
    });
    assert.equal(cRes.result.isError, undefined);
    const cBody = cRes.result.structuredContent;
    assert.equal(cBody.ok, true);
    assert.equal(cBody.codeMeta?.mode, 'code');
    assert.equal(cBody.codeMeta?.language, 'typescript');
    assert.equal(cBody.discoveredWhispers.length, 0);

    const scopedDep = liveCards(session).find((c) => c.title === '@workspace/core-store-json');
    assert.ok(scopedDep, 'exact @-scoped package dependency title must be preserved');
    assert.ok(scopedDep.tags.includes('code-symbol'));

    const cPassage = liveCards(session).find((c) => c.nuid === cBody.passageNuid);
    assert.ok(cPassage);
    const depLinks = session
      .getWorld()
      .links.filter((l) => l.sourceNuid === cPassage.nuid && l.relationshipType === 'depends_on');
    assert.ok(
      depLinks.some((l) => l.targetNuid === scopedDep.nuid),
      'cli.ts must link depends_on -> @workspace/core-store-json',
    );
    assert.ok(
      session.getWorld().links.some((l) => l.sourceNuid === cPassage.nuid && l.relationshipType === 'defines'),
      'cli.ts must emit defines edges',
    );

    const bfs = await callTool(mcp, 3, 'odin_huginn', {
      action: 'bfs',
      entity: '@workspace/core-store-json',
      depth: 2,
    });
    assert.equal(bfs.result.isError, undefined);
    assert.equal(bfs.result.structuredContent.ok, true);
    assert.ok(
      bfs.result.content[0].text.includes('packages/mcp/src/cli.ts'),
      'odin_huginn(bfs) from @workspace/core-store-json must reach packages/mcp/src/cli.ts',
    );
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Python inheritance and explicit contentMode overrides work cleanly', async () => {
  const pySrc = [
    '"""Worker pool coordinator for scheduled jobs."""',
    'import os',
    'from asyncio import Queue',
    '',
    'class PriorityWorker(BaseWorker):',
    '    pass',
    '',
    'def run_batch(limit):',
    '    return limit',
  ].join('\n');

  const tsSnippet = [
    'import { z } from "zod";',
    'export class RelayAdapter extends BaseAdapter {}',
    'export function buildSchema() { return z.string(); }',
  ].join('\n');

  const proseInTsName = 'Lina carries the brass lantern across the quiet stone harbor pier.';

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-code-override-'));
  const { session, mcp } = openSession(dir);
  try {
    const pyRes = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'workers/priority_worker.py',
      prose: pySrc,
    });
    const pyBody = pyRes.result.structuredContent;
    assert.equal(pyBody.ok, true);
    assert.equal(pyBody.codeMeta?.mode, 'code');
    assert.equal(pyBody.codeMeta?.language, 'python');
    assert.equal(pyBody.discoveredWhispers.length, 0);

    const cards = liveCards(session);
    const links = session.getWorld().links;
    const byTitle = (t) => cards.find((c) => c.title === t);
    const pyMod = cards.find((c) => c.nuid === pyBody.passageNuid);
    assert.ok(pyMod);
    assert.ok(byTitle('os'));
    assert.ok(byTitle('asyncio'));
    assert.ok(byTitle('PriorityWorker'));
    assert.ok(byTitle('BaseWorker'));
    assert.ok(byTitle('run_batch'));
    assert.ok(links.some((l) => l.sourceNuid === pyMod.nuid && l.targetNuid === byTitle('os').nuid && l.relationshipType === 'depends_on'));
    assert.ok(links.some((l) => l.sourceNuid === pyMod.nuid && l.targetNuid === byTitle('asyncio').nuid && l.relationshipType === 'depends_on'));
    assert.ok(links.some((l) => l.sourceNuid === pyMod.nuid && l.targetNuid === byTitle('PriorityWorker').nuid && l.relationshipType === 'defines'));
    assert.ok(links.some((l) => l.sourceNuid === pyMod.nuid && l.targetNuid === byTitle('run_batch').nuid && l.relationshipType === 'defines'));
    assert.ok(links.some((l) => l.sourceNuid === byTitle('PriorityWorker').nuid && l.targetNuid === byTitle('BaseWorker').nuid && l.relationshipType === 'is_a'));

    const tsRes = await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'untitled-snippet',
      prose: tsSnippet,
      contentMode: 'code',
    });
    const tsBody = tsRes.result.structuredContent;
    assert.equal(tsBody.ok, true);
    assert.equal(tsBody.codeMeta?.mode, 'code');
    assert.equal(tsBody.codeMeta?.language, 'typescript');
    assert.equal(tsBody.discoveredWhispers.length, 0);
    assert.ok(liveCards(session).some((c) => c.title === 'RelayAdapter'));
    assert.ok(liveCards(session).some((c) => c.title === 'buildSchema'));
    assert.ok(liveCards(session).some((c) => c.title === 'zod'));

    const forcedProse = await callTool(mcp, 3, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'journal-note.ts',
      prose: proseInTsName,
      contentMode: 'prose',
    });
    const fpBody = forcedProse.result.structuredContent;
    assert.equal(fpBody.ok, true);
    assert.notEqual(fpBody.codeMeta?.mode, 'code');
    const fpPassage = liveCards(session).find((c) => c.nuid === fpBody.passageNuid);
    assert.ok(fpPassage);
    assert.equal(fpPassage.tags.includes('code-module'), false);
    assert.ok(liveCards(session).some((c) => c.title === 'Lina'));
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
