// @target: /scripts/self-index-vault.test.mjs | @lang: javascript | @theory: Self-Referential Vault Indexing & Persistence
// @intent: Regression test verifying 96 MB-safe ODIN self-vault AST-Ear upgrades (multi-line imports, JSDoc/@intent, PANTHEON_MANIFEST table, includeTests default, 18 non-sealed docs, idempotent blob/link hygiene, odin doctor HEALTHY, and 5 live odin_huginn(ask) queries).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  indexRepositoryWithAstEar,
  loadWorldVaultFromDisk,
  runOdinDoctor,
} from '../packages/core-store-json/dist/index.js';
import {
  ROOT_ANCHOR_NUID,
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEXER_PATH = path.join(REPO_ROOT, 'scripts', 'index-self-vault.mjs');

const EXPECTED_DOCS = [
  '.agents/skills/devils-advocate-audit/SKILL.md',
  '.agents/skills/odin-build-and-graphwalks/SKILL.md',
  '.agents/skills/odin-sidecar/SKILL.md',
  '.github/ISSUE_TEMPLATE/feature_request.md',
  'AGENTS.md',
  'README.md',
  'docs/AGENT_SETUP.md',
  'docs/LORESCRIPT.md',
  'docs/LORESCRIPT_AI_CONTRACT.md',
  'docs/ODIN_AI_OPERATOR_GUIDE.md',
  'docs/ODIN_MCP_VOID_RND_REPORT.md',
  'docs/ODIN_STANDALONE_AI_RND.md',
  'docs/ODIN_TECHNICAL_REPORT.md',
  'docs/PHASE2_MODULE_DISPOSITION.md',
  'docs/README.md',
  'docs/TEST_GATE_MANIFEST.md',
  'packages/core/src/cards/lore-templates/REPORT.md',
  'packages/core/src/cards/lore-templates/templates.md',
];

const DENYLIST_PATHS = [
  'ODIN-sealed',
  'blackboard.md',
  'tests/three-pigs/key.md',
  'practice-world/key.md',
  'held-back.md',
  'cains-jawbone.txt',
];

const sharedTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-self-vault-test-'));
let sharedFirstRun = null;

after(() => {
  fs.rmSync(sharedTmpDir, { recursive: true, force: true });
});

function runIndexer(args) {
  const proc = spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', INDEXER_PATH, ...args],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    },
  );
  assert.equal(
    proc.status,
    0,
    `indexer exited with ${proc.status}\nstdout: ${proc.stdout}\nstderr: ${proc.stderr}`,
  );
  return JSON.parse(proc.stdout.trim());
}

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

test('self-vault Check 1-3, 5-6: AST-Ear extraction, 18 non-sealed docs, graph integrity, and doctor', () => {
  const first = runIndexer(['--data-dir', sharedTmpDir, '--json']);
  sharedFirstRun = first;
  assert.equal(first.ok, true);
  assert.equal(first.includeTests, false);
  assert.ok(first.fileCount >= 250, `expected fileCount >= 250, got ${first.fileCount}`);
  assert.ok(first.symbolCount >= 3000, `expected symbolCount >= 3000, got ${first.symbolCount}`);
  assert.equal(first.docFileCount, EXPECTED_DOCS.length, `expected exactly ${EXPECTED_DOCS.length} docs indexed`);
  assert.ok(first.docSectionCount >= 40, `expected docSectionCount >= 40, got ${first.docSectionCount}`);
  assert.ok(first.totalCards > 3500, `expected totalCards > 3500, got ${first.totalCards}`);
  assert.ok(first.totalLinks > 5000, `expected totalLinks > 5000, got ${first.totalLinks}`);
  assert.equal(first.blobStats.staleEntries, 0, 'expected 0 stale blob entries after initial run');
  assert.ok(first.heapUsedMb < 90, `expected heapUsedMb < 90, got ${first.heapUsedMb}`);

  const vault = loadWorldVaultFromDisk(first.vaultPath);
  assert.ok(vault, 'expected saved vault to load from disk');
  const cardByNuid = new Map(vault.cards.map((c) => [c.nuid, c]));

  // Check 1: Multi-line import edge textacyProseEngine.ts -> codeAwareScan.ts
  const textacyMod = vault.cards.find(
    (c) => c.sig === 'MOD' && c.fields?.file_path === 'packages/linguistics/src/textacyProseEngine.ts',
  );
  const codeAwareMod = vault.cards.find(
    (c) => c.sig === 'MOD' && c.fields?.file_path === 'packages/linguistics/src/codeAwareScan.ts',
  );
  assert.ok(textacyMod, 'expected MOD card for textacyProseEngine.ts');
  assert.ok(codeAwareMod, 'expected MOD card for codeAwareScan.ts');
  assert.ok(
    vault.links.some(
      (l) => l.sourceNuid === textacyMod.nuid && l.targetNuid === codeAwareMod.nuid && l.relationshipType === 'imports',
    ),
    'expected multi-line imports edge textacyProseEngine.ts -> codeAwareScan.ts',
  );
  assert.ok(
    vault.links.some(
      (l) => l.sourceNuid === textacyMod.nuid && l.targetNuid === codeAwareMod.nuid && l.relationshipType === 'depends_on',
    ),
    'expected depends_on edge textacyProseEngine.ts -> codeAwareScan.ts',
  );

  // Check 2: @intent: and JSDoc summaries bounded at <= 400 chars
  assert.ok(typeof textacyMod.fields?.intent === 'string' && textacyMod.fields.intent.length > 0);
  assert.ok(textacyMod.fields.intent.length <= 400, `intent exceeded 400 chars: ${textacyMod.fields.intent.length}`);
  assert.ok(String(textacyMod.fields?.summary ?? '').length <= 400);
  const docSummaryCards = vault.cards.filter(
    (c) => typeof c.fields?.doc_summary === 'string' && c.fields.doc_summary.length > 0,
  );
  assert.ok(docSummaryCards.length >= 20, `expected >= 20 JSDoc-captured symbols, got ${docSummaryCards.length}`);
  for (const c of docSummaryCards) {
    assert.ok(
      c.fields.doc_summary.length <= 400,
      `doc_summary exceeded 400 chars on ${c.title}: ${c.fields.doc_summary.length}`,
    );
  }

  // Check 3: PANTHEON_MANIFEST const-table summary contains ALL 26 entries (23 live / 3 opt-in) untruncated
  const manifestCard = vault.cards.find(
    (c) =>
      c.sig === 'TEC' &&
      c.fields?.symbol_name === 'PANTHEON_MANIFEST' &&
      c.fields?.file_path === 'packages/core/src/pantheon.ts',
  );
  assert.ok(manifestCard, 'expected PANTHEON_MANIFEST TEC card');
  const manifestSummary = String(manifestCard.fields?.const_table_summary ?? '');
  assert.ok(manifestSummary.length > 0 && manifestSummary.length <= 1600, `unexpected summary len=${manifestSummary.length}`);
  assert.ok(!manifestSummary.endsWith('…'), 'expected PANTHEON_MANIFEST summary to be untruncated');
  const manifestEntries = manifestSummary.split(',').map((s) => s.trim()).filter(Boolean);
  assert.equal(manifestEntries.length, 26, `expected 26 PANTHEON_MANIFEST entries, got ${manifestEntries.length}: ${manifestSummary}`);
  assert.equal(manifestEntries.filter((e) => e.endsWith('(live)')).length, 23, 'expected 23 live entries');
  assert.equal(manifestEntries.filter((e) => e.endsWith('(opt-in)')).length, 3, 'expected 3 opt-in entries');
  for (const optInName of ['Midgard (Planetary)', 'Hlidskjalf', 'Ratatoskr']) {
    assert.ok(manifestSummary.includes(`${optInName} (opt-in)`), `missing opt-in entry ${optInName}`);
  }

  // Default includeTests: false produces 0 test cards
  const defaultTestCards = vault.cards.filter(
    (c) => (Array.isArray(c.tags) && c.tags.includes('test')) || c.fields?.symbol_kind === 'test',
  );
  assert.equal(defaultTestCards.length, 0, 'expected 0 test cards when includeTests defaults to false');

  // Check 5: All 18 tracked non-sealed .md files indexed; 0 denylisted file_path / source_title
  const docPaths = new Set(
    vault.cards
      .filter((c) => c.sig === 'DOC' && typeof c.fields?.file_path === 'string')
      .map((c) => c.fields.file_path),
  );
  assert.equal(docPaths.size, EXPECTED_DOCS.length);
  for (const rel of EXPECTED_DOCS) {
    assert.ok(docPaths.has(rel), `missing indexed doc ${rel}`);
  }
  for (const c of vault.cards) {
    const fp = String(c.fields?.file_path ?? '').replace(/\\/g, '/').toLowerCase();
    const src = String(c.fields?.source_title ?? '').replace(/\\/g, '/').toLowerCase();
    for (const denied of DENYLIST_PATHS) {
      const dLower = denied.toLowerCase();
      assert.ok(
        !fp.includes(dLower) && !src.includes(dLower),
        `denylisted path ${denied} leaked into card ${c.nuid} (${c.title}, file_path=${fp})`,
      );
    }
  }

  // Check 6 (graph integrity): 0 duplicate links, 0 dangling links, 0 unreachable MOD orphans
  const seenLinkKeys = new Set();
  let dupLinks = 0;
  let danglingLinks = 0;
  const adjOut = new Map();
  for (const l of vault.links) {
    if (!cardByNuid.has(l.sourceNuid) || !cardByNuid.has(l.targetNuid)) danglingLinks += 1;
    const key = `${l.sourceNuid}|${l.targetNuid}|${l.relationshipType}`;
    if (seenLinkKeys.has(key)) dupLinks += 1;
    seenLinkKeys.add(key);
    let arr = adjOut.get(l.sourceNuid);
    if (!arr) { arr = []; adjOut.set(l.sourceNuid, arr); }
    arr.push(l.targetNuid);
  }
  assert.equal(dupLinks, 0, `expected 0 duplicate links, got ${dupLinks}`);
  assert.equal(danglingLinks, 0, `expected 0 dangling links, got ${danglingLinks}`);

  const reachableOut = new Set([ROOT_ANCHOR_NUID]);
  const queue = [ROOT_ANCHOR_NUID];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nxt of adjOut.get(cur) ?? []) {
      if (!reachableOut.has(nxt)) {
        reachableOut.add(nxt);
        queue.push(nxt);
      }
    }
  }
  const orphanMods = vault.cards.filter((c) => c.sig === 'MOD' && !reachableOut.has(c.nuid));
  assert.equal(
    orphanMods.length,
    0,
    `expected 0 unreachable MOD orphans from ROOT_ANCHOR_NUID, got ${orphanMods.slice(0, 5).map((c) => c.title).join(', ')}`,
  );

  const doctor = runOdinDoctor({ repoRoot: REPO_ROOT, dataDir: sharedTmpDir });
  assert.equal(doctor.ok, true, `expected doctor ok=true, got ${JSON.stringify(doctor.checks)}`);
  assert.equal(doctor.exitCode, 0, `expected doctor exitCode=0, got ${doctor.exitCode}`);
});

test('self-vault Check 4: --include-tests opts in, search ranks non-test above test, astEarIndexer defaults true', async () => {
  const tmpTestsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-self-vault-tests-flag-'));
  try {
    const withTestsRun = runIndexer(['--data-dir', tmpTestsDir, '--include-tests', '--json']);
    assert.equal(withTestsRun.includeTests, true);
    assert.ok(withTestsRun.heapUsedMb < 90, `expected --include-tests heapUsedMb < 90, got ${withTestsRun.heapUsedMb}`);

    const { session, mcp } = openSession(tmpTestsDir);
    try {
      const world = session.getWorld();
      let optedInTestCount = 0;
      for (const c of world.cards.values()) {
        if ((Array.isArray(c.tags) && c.tags.includes('test')) || c.fields?.symbol_kind === 'test') {
          optedInTestCount += 1;
        }
      }
      assert.ok(optedInTestCount > 0, 'expected > 0 test cards with --include-tests');

      const searchRes = await callTool(mcp, 30, 'odin_huginn', {
        action: 'search',
        query: 'chokePoint',
        limit: 10,
      });
      assert.equal(searchRes.result.isError, undefined);
      const lids = searchRes.result.structuredContent?.lids ?? [];
      assert.ok(lids.length > 0, 'expected search("chokePoint") results');
      assert.ok(
        !String(lids[0].category ?? '').toLowerCase().includes('test') &&
          !String(lids[0].sig ?? '').toLowerCase().includes('test'),
        `expected non-test top hit for search("chokePoint"), got ${JSON.stringify(lids[0])}`,
      );
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(tmpTestsDir, { recursive: true, force: true });
  }

  const directAstDefault = indexRepositoryWithAstEar({
    repoRoot: REPO_ROOT,
    includeRoots: ['scripts'],
    maxFiles: 80,
  });
  const directTestCards = directAstDefault.cards.filter((c) => c.fields?.symbol_kind === 'test');
  assert.ok(directTestCards.length > 0, 'expected indexRepositoryWithAstEar default includeTests to remain true');
});

test('self-vault Check 7: live navigation, 5 odin_huginn(ask) queries, and non-destructive user-note refresh', async () => {
  assert.ok(sharedFirstRun, 'expected sharedFirstRun from Test 1');
  const blobPath = path.join(sharedTmpDir, 'odin-card-bodies.blobs.jsonl');
  const blobBytesBefore = fs.existsSync(blobPath) ? fs.readFileSync(blobPath) : Buffer.alloc(0);

  const { session, mcp } = openSession(sharedTmpDir);
  try {
    const pathRes = await callTool(mcp, 1, 'odin_huginn', {
      action: 'path',
      entity: 'Hlidskjalf Observatory',
      targetEntity: '@workspace/core',
    });
    assert.equal(pathRes.result.isError, undefined);
    assert.equal(pathRes.result.structuredContent.ok, true);
    assert.match(pathRes.result.content[0].text, /@workspace\/core/);

    const bfsRes = await callTool(mcp, 2, 'odin_huginn', {
      action: 'bfs',
      entity: '@workspace/mcp',
      depth: 2,
      directionMode: 'outgoing',
    });
    assert.equal(bfsRes.result.isError, undefined);
    assert.equal(bfsRes.result.structuredContent.ok, true);
    assert.match(bfsRes.result.content[0].text, /packages\/mcp\/src\/cli\.ts/);

    const askQueries = [
      { q: 'chokePoint', expect: /chokePoint/i },
      { q: 'PANTHEON_MANIFEST', expect: /Ratatoskr|Hlidskjalf|PANTHEON_MANIFEST/i },
      { q: 'codeAwareScan', expect: /codeAwareScan/i },
      { q: 'sleepCycle Nótt', expect: /sleepCycle|Nótt|Nott/i },
      { q: 'ODIN_SIDECAR_TOKEN', expect: /ODIN_SIDECAR_TOKEN/i },
    ];
    let askId = 10;
    for (const aq of askQueries) {
      const res = await callTool(mcp, askId, 'odin_huginn', {
        action: 'ask',
        query: aq.q,
      });
      askId += 1;
      assert.equal(res.result.isError, undefined, `ask("${aq.q}") returned error`);
      const sc = res.result.structuredContent;
      assert.equal(sc.ok, true);
      assert.ok(res.result.content[0].text.length > 0, `ask("${aq.q}") returned empty text`);
      const excerpts = sc.groundedExcerpts ?? [];
      assert.ok(
        excerpts.length > 0 || sc.verdict !== 'NOT STATED',
        `expected grounded excerpts or stated verdict for ask("${aq.q}")`,
      );
      if (excerpts.length > 0) {
        assert.ok(excerpts.every((ex) => ex.citation && ex.excerpt), `missing citation/excerpt for ask("${aq.q}")`);
      }
      assert.match(res.result.content[0].text, aq.expect, `ask("${aq.q}") output did not match ${aq.expect}`);
    }

    const noteRes = await callTool(mcp, 20, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Custom Dev Note',
      summary: 'Keep across reindex',
      batchId: 'user-note-1',
    });
    assert.equal(noteRes.result.isError, undefined);
    assert.equal(noteRes.result.structuredContent.ok, true);
  } finally {
    session.close();
  }

  const second = runIndexer(['--data-dir', sharedTmpDir, '--json']);
  assert.equal(second.ok, true);
  assert.ok(
    second.preservedUserCards >= 1,
    `expected preservedUserCards >= 1, got ${second.preservedUserCards}`,
  );
  assert.equal(
    second.totalCards,
    sharedFirstRun.totalCards + 1,
    `expected stable card count after refresh (${sharedFirstRun.totalCards} + 1), got ${second.totalCards}`,
  );
  assert.equal(second.blobStats.staleEntries, 0);
  const blobBytesAfter = fs.existsSync(blobPath) ? fs.readFileSync(blobPath) : Buffer.alloc(0);
  assert.ok(blobBytesBefore.equals(blobBytesAfter), 'expected unchanged blob store when user note is small');
});

test('self-vault Check 7b: reopened session preserves user note across reindex', async () => {
  const reopened = openSession(sharedTmpDir);
  try {
    const lidRes = await callTool(reopened.mcp, 7, 'odin_huginn', {
      action: 'lid',
      entity: 'Custom Dev Note',
    });
    assert.equal(lidRes.result.isError, undefined);
    assert.equal(lidRes.result.structuredContent.ok, true);
    assert.match(lidRes.result.content[0].text, /Keep across reindex/);
  } finally {
    reopened.session.close();
  }
});

test('self-vault Check 6b: idempotent double-run produces byte-identical blob store and identical counts', () => {
  const cleanDoubleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-self-vault-idem-'));
  try {
    const idem1 = runIndexer(['--data-dir', cleanDoubleDir, '--json']);
    const idemBlobPath = path.join(cleanDoubleDir, 'odin-card-bodies.blobs.jsonl');
    const idemBytes1 = fs.readFileSync(idemBlobPath);
    const idem2 = runIndexer(['--data-dir', cleanDoubleDir, '--json']);
    const idemBytes2 = fs.readFileSync(idemBlobPath);
    assert.equal(idem2.totalCards, idem1.totalCards, 'expected identical card count on idempotent double-run');
    assert.equal(idem2.totalLinks, idem1.totalLinks, 'expected identical link count on idempotent double-run');
    assert.equal(idem2.spilledBodies, 0, 'expected 0 newly spilled blobs on unchanged double-run');
    assert.equal(idem2.blobStats.staleEntries, 0, 'expected 0 stale blob entries on double-run');
    assert.ok(idemBytes1.equals(idemBytes2), 'expected byte-identical blob store across idempotent double-run');
  } finally {
    fs.rmSync(cleanDoubleDir, { recursive: true, force: true });
  }
});
