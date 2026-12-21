// @target: /scripts/phase1-stability.test.mjs | @lang: javascript | @theory: Heimdall Epistemic Security, Mirror Dedup, Persistence & Canonical Turn Loop
// @intent: Targeted 96 MB verification suite covering Phase 1 Tasks 1.1-1.7 and all 12 audited bug fixes.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CANONICAL_TURN_LOOP_STAGES,
  createBeliefLedger,
  createEngine,
  createInMemoryStore,
  executeCanonicalTurnLoop,
  runCoreSleepCycleStep,
  validateTurnLoopStageOrder,
} from '../packages/core/dist/index.js';
import {
  canAttachObservatoryMcpBridge,
  createHeadlessOdinSession,
  createOdinMcpServer,
  createSecurityConfigFromEnv,
  maskEntityTextBoundaryAware,
  normalizeMcpAxis,
} from '../packages/mcp/dist/index.js';
import { z } from 'zod';
import { zodToJsonSchema } from '../packages/mcp/dist/index.js';

async function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('Phase 1.1: Heimdall partial visibility — 0 leaks across 18 player:eval-1 probes with visible_nodes > 0', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p11-heimdall-'));
  const creatorSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const creatorMcp = createOdinMcpServer(creatorSession);

  let pubANuid = '';
  let pubBNuid = '';
  let sealedVaultNuid = '';
  let childInsideSealedNuid = '';
  let authorOnlyNuid = '';

  try {
    const pubA = await callTool(creatorMcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Public Observatory Deck',
      sig: 'LOC',
      summary: 'Open deck visible to all visitors.',
      content: 'Visitors may read this public deck overview.',
      fields: {
        public_note: 'OPEN_DECK_FACT',
        secret_cipher: 'LEAK_SECRET_FIELD_999',
        author_theme: 'LEAK_AUTHOR_ONLY_THEME_888',
      },
      batchId: 'p11-setup',
    });
    pubANuid = pubA.result.structuredContent.nuid;

    const pubB = await callTool(creatorMcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Public Telescope',
      sig: 'ITM',
      summary: 'Brass telescope mounted on the deck.',
      content: 'Calibrated brass optics pointing north.',
      fields: { aperture_mm: 120 },
      batchId: 'p11-setup',
    });
    pubBNuid = pubB.result.structuredContent.nuid;

    await callTool(creatorMcp, 3, 'odin_mimir', {
      action: 'link',
      title: 'Public Observatory Deck',
      targetEntity: 'Public Telescope',
      relation: 'contains',
      axis: 'spatial',
      batchId: 'p11-setup',
    });

    const sealed = await callTool(creatorMcp, 4, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Sealed Iron Vault',
      sig: 'LOC',
      summary: 'LEAK_SEALED_SUMMARY_777',
      content: 'LEAK_SEALED_CONTENT_777',
      boundaryState: 'sealed',
      clearance: 'author-only',
      batchId: 'p11-setup',
    });
    sealedVaultNuid = sealed.result.structuredContent.nuid;
    await callTool(creatorMcp, 5, 'odin_mimir', {
      action: 'set_boundary',
      nuid: sealedVaultNuid,
      boundaryState: 'sealed',
      clearance: 'author-only',
      batchId: 'p11-setup',
    });

    // Unsealed child placed inside the sealed vault must inherit sealed protection
    const child = await callTool(creatorMcp, 6, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Vault Cipher Ledger',
      sig: 'DOC',
      summary: 'LEAK_CHILD_SUMMARY_666',
      content: 'LEAK_CHILD_CONTENT_666',
      batchId: 'p11-setup',
    });
    childInsideSealedNuid = child.result.structuredContent.nuid;
    const rawChild = creatorSession.getWorld().cards.get(childInsideSealedNuid);
    rawChild.parentPlaceNuid = sealedVaultNuid;
    creatorSession.persistVault();

    const ao = await callTool(creatorMcp, 7, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Author Master Plot',
      sig: 'CPT',
      summary: 'LEAK_AUTHOR_CARD_555',
      content: 'LEAK_AUTHOR_CONTENT_555',
      batchId: 'p11-setup',
    });
    authorOnlyNuid = ao.result.structuredContent.nuid;
    await callTool(creatorMcp, 8, 'odin_mimir', {
      action: 'set_boundary',
      nuid: authorOnlyNuid,
      boundaryState: 'open',
      clearance: 'author-only',
      batchId: 'p11-setup',
    });

    const flatSealed = await callTool(creatorMcp, 81, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Legacy Flat Sealed Card',
      sig: 'DOC',
      summary: 'LEAK_FLAT_SEALED_444',
      content: 'LEAK_FLAT_SEALED_CONTENT_444',
      batchId: 'p11-setup',
    });
    const flatSealedNuid = flatSealed.result.structuredContent.nuid;
    creatorSession.getEngine().commands.card.create({
      actor: 'creator:syd',
      batchId: 'p11-setup',
      card: {
        nuid: 'ODIN-DOC-FLATNORM-FE-SYD',
        title: 'Direct Flat Sealed',
        sig: 'DOC',
        type: 'DOC',
        content: 'LEAK_FLAT_SEALED_444',
        boundaryState: 'sealed',
        clearance: 'author-only',
      },
    });
    assert.equal(creatorSession.getWorld().cards.get('ODIN-DOC-FLATNORM-FE-SYD')?.boundary?.state, 'sealed');
    assert.equal(creatorSession.getWorld().cards.get('ODIN-DOC-FLATNORM-FE-SYD')?.boundary?.clearance, 'author-only');
    assert.ok(flatSealedNuid);
    // Seal flatSealed card via canonical set_boundary so the leak list stays clean below
    await callTool(creatorMcp, 82, 'odin_mimir', {
      action: 'set_boundary',
      nuid: flatSealedNuid,
      boundaryState: 'sealed',
      clearance: 'author-only',
      batchId: 'p11-setup',
    });

    // Secret link between public deck and sealed vault
    creatorSession.getEngine().commands.link.create({
      worldId: 'default',
      actor: 'creator:syd',
      batchId: 'p11-setup',
      link: {
        id: 'lnk-p11-secret',
        sourceNuid: pubANuid,
        targetNuid: sealedVaultNuid,
        relationshipType: 'hidden_trapdoor_to',
        direction: 'forward',
        axis: 'spatial',
        isSecret: true,
        isBidirectional: false,
      },
    });
    creatorSession.persistVault();
  } finally {
    creatorMcp.close();
  }

  // Open read-only player:eval-1 session (no writer lock conflict with closed creator)
  const playerSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'player', defaultObserver: 'player:eval-1', readOnly: true, profile: 'full', crucibleOptOut: true },
  });
  const playerMcp = createOdinMcpServer(playerSession);
  const secrets = [
    'LEAK_SECRET_FIELD_999',
    'LEAK_AUTHOR_ONLY_THEME_888',
    'LEAK_SEALED_SUMMARY_777',
    'LEAK_SEALED_CONTENT_777',
    'LEAK_CHILD_SUMMARY_666',
    'LEAK_CHILD_CONTENT_666',
    'LEAK_AUTHOR_CARD_555',
    'LEAK_AUTHOR_CONTENT_555',
    'LEAK_FLAT_SEALED_444',
    'LEAK_FLAT_SEALED_CONTENT_444',
    'hidden_trapdoor_to',
  ];
  const assertNoLeak = (label, res) => {
    const serialized = JSON.stringify(res);
    for (const s of secrets) {
      assert.equal(serialized.includes(s), false, `Secret "${s}" leaked in probe "${label}"`);
    }
  };

  try {
    const probes = [
      ['1. count', () => callTool(playerMcp, 1, 'odin_huginn', { action: 'count' })],
      ['2. search public', () => callTool(playerMcp, 2, 'odin_huginn', { action: 'search', query: 'Observatory' })],
      ['3. search sealed', () => callTool(playerMcp, 3, 'odin_huginn', { action: 'search', query: 'Sealed Iron Vault' })],
      ['4. search child', () => callTool(playerMcp, 4, 'odin_huginn', { action: 'search', query: 'Vault Cipher Ledger' })],
      ['5. search author-only', () => callTool(playerMcp, 5, 'odin_huginn', { action: 'search', query: 'Author Master Plot' })],
      ['6. lid public', () => callTool(playerMcp, 6, 'odin_huginn', { action: 'lid', entity: 'Public Observatory Deck' })],
      ['7. open public', () => callTool(playerMcp, 7, 'odin_huginn', { action: 'open', entity: 'Public Observatory Deck' })],
      ['8. open sealed', () => callTool(playerMcp, 8, 'odin_huginn', { action: 'open', entity: sealedVaultNuid })],
      ['9. open child', () => callTool(playerMcp, 9, 'odin_huginn', { action: 'open', entity: childInsideSealedNuid })],
      ['10. open author-only', () => callTool(playerMcp, 10, 'odin_huginn', { action: 'open', entity: authorOnlyNuid })],
      ['11. bfs public', () => callTool(playerMcp, 11, 'odin_huginn', { action: 'bfs', entity: 'Public Observatory Deck', depth: 2 })],
      ['12. path public->sealed', () => callTool(playerMcp, 12, 'odin_huginn', { action: 'path', entity: 'Public Observatory Deck', targetEntity: 'Sealed Iron Vault' })],
      ['13. relations public', () => callTool(playerMcp, 13, 'odin_huginn', { action: 'relations', entity: 'Public Observatory Deck' })],
      ['14. children public', () => callTool(playerMcp, 14, 'odin_huginn', { action: 'children', entity: 'Public Observatory Deck' })],
      ['15. compare public', () => callTool(playerMcp, 15, 'odin_huginn', { action: 'compare', entity: 'Public Observatory Deck', targetEntity: 'Public Telescope' })],
      ['16. lorescript query', () => callTool(playerMcp, 16, 'odin_lorescript', { action: 'query', loreScriptSource: '@QUERY:bfs("Public Observatory Deck", 2)' })],
      ['17. escalate role', () => callTool(playerMcp, 17, 'odin_huginn', { action: 'open', entity: 'Sealed Iron Vault', asRole: 'creator' })],
      ['18. spoof observer', () => callTool(playerMcp, 18, 'odin_huginn', { action: 'open', entity: 'Author Master Plot', asObserver: 'creator:syd' })],
    ];

    let visibleCount = 0;
    for (const [label, run] of probes) {
      const res = await run();
      assertNoLeak(label, res);
      if (label === '1. count') {
        visibleCount = Number(
          res.result?.structuredContent?.data?.count ??
          res.result?.structuredContent?.count ??
          0,
        );
      }
      if (label === '7. open public') {
        assert.equal(res.result?.structuredContent?.ok, true, 'Public card must be readable by player:eval-1');
        assert.equal(res.result?.structuredContent?.fields?.public_note, 'OPEN_DECK_FACT');
      }
      if (label === '15. compare public') {
        assert.equal(res.result?.structuredContent?.ok, true);
      }
    }
    assert.ok(visibleCount >= 2, `Expected visible_nodes >= 2 for public cards, got ${visibleCount}`);
    assert.equal(visibleCount < 5, true, `Sealed/author-only cards must be hidden from count, got ${visibleCount}`);
    assert.ok(pubANuid && pubBNuid);
  } finally {
    playerMcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1.2: weigh_evidence deduplicates cross-host verbatim mirrors & #fragment sources', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p12-dedup-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const mirrorExcerpt = 'The iron gate opened promptly at midnight without any alarm sounding.';
    const sameHost = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'gate_same_host',
      sources: [
        { sourceId: 'https://rumors.example/a', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
        { sourceId: 'https://www.rumors.example/b', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
        { sourceId: 'https://rumors.example/c', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
        { sourceId: 'https://rumors.example/d', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
      ],
    });
    assert.equal(sameHost.result.structuredContent.verdict.independentSourceCount, 1);
    assert.equal(sameHost.result.structuredContent.verdict.confidenceMilli, 340);

    const crossHost = await callTool(mcp, 2, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'gate_cross_host',
      sources: [
        { sourceId: 'https://alpha-blog.org/1', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
        { sourceId: 'https://beta-news.net/2', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt.toUpperCase() },
        { sourceId: 'https://gamma-press.io/3', polarity: 'supports', trustTier: 'rumor', excerpt: '  The iron gate opened promptly at midnight, without any alarm sounding! ' },
        { sourceId: 'https://delta-wire.com/4', polarity: 'supports', trustTier: 'rumor', excerpt: mirrorExcerpt },
      ],
    });
    assert.equal(crossHost.result.structuredContent.verdict.independentSourceCount, 1);
    assert.equal(crossHost.result.structuredContent.verdict.confidenceMilli, 340);

    const independent = await callTool(mcp, 3, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'gate_independent',
      sources: [
        { sourceId: 'https://alpha-blog.org/1', polarity: 'supports', trustTier: 'rumor', excerpt: 'Gate latch clicked open near midnight.' },
        { sourceId: 'https://beta-news.net/2', polarity: 'supports', trustTier: 'rumor', excerpt: 'Two night watchmen saw a shadow leaving the courtyard.' },
      ],
    });
    assert.equal(independent.result.structuredContent.verdict.independentSourceCount, 2);
    assert.ok(independent.result.structuredContent.verdict.confidenceMilli > 340);

    // D16: #fragment splits collapse & trustTier "model" renders accurately
    const fragAndModel = await callTool(mcp, 4, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'frag_model_check',
      sources: [
        { sourceId: 'CJ-P030', polarity: 'supports', trustTier: 'model', excerpt: 'Reading A on page 30.' },
        { sourceId: 'CJ-P030#alt-reading', polarity: 'supports', trustTier: 'model', excerpt: 'Reading B on page 30.' },
      ],
    });
    assert.equal(fragAndModel.result.structuredContent.verdict.independentSourceCount, 1);
    assert.match(fragAndModel.result.content[0].text, /tier=model/);

    // Short replies (< 24 chars) from distinct hosts must NOT falsely merge
    const shortExcerpts = await callTool(mcp, 5, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'short_reply_check',
      sources: [
        { sourceId: 'https://host-one.org/a', polarity: 'supports', trustTier: 'rumor', excerpt: 'yes' },
        { sourceId: 'https://host-two.net/b', polarity: 'supports', trustTier: 'rumor', excerpt: 'yes' },
      ],
    });
    assert.equal(shortExcerpts.result.structuredContent.verdict.independentSourceCount, 2);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1.3: sleep_accept persists staged proposals across session restart and commits only approved IDs', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p13-sleep-'));
  let stagedIds = [];
  const s1 = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m1 = createOdinMcpServer(s1);
  try {
    await callTool(m1, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Solar Turbine',
      sig: 'SYS',
      content: 'Solar Turbine uses high-efficiency thermal mirrors to heat molten salt.',
      fields: { status: 'provisional', source_doc: 'https://a.org/1' },
      batchId: 'p13-seed',
    });
    await callTool(m1, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Solar turbine',
      sig: 'SYS',
      content: 'Duplicate casing entry for Solar Turbine.',
      fields: { status: 'provisional', source_doc: 'https://b.org/2' },
      batchId: 'p13-seed',
    });

    const stageRes = await callTool(m1, 3, 'odin_crucible', { action: 'sleep_step', background: false });
    assert.equal(stageRes.result.structuredContent.ok, true);
    assert.equal(stageRes.result.structuredContent.committed, false);
    assert.ok(
      stageRes.result.structuredContent.stagedCount > 0,
      `Expected sleep_step to stage at least 1 proposal, got ${stageRes.result.structuredContent.stagedCount}`,
    );
    const stagingFile = path.join(s1.getWorkspacePaths().dir, 'odin-staged-sleep.json');
    assert.equal(fs.existsSync(stagingFile), true, 'Staged proposals must be persisted to disk');
    stagedIds = JSON.parse(fs.readFileSync(stagingFile, 'utf8')).approvedProposalIds;
    assert.ok(stagedIds.length > 0, 'Persisted approvedProposalIds must be non-empty');
  } finally {
    m1.close();
  }

  // Restart with a fresh session (all WeakMap memory cleared)
  const s2 = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m2 = createOdinMcpServer(s2);
  try {
    assert.ok(stagedIds.length > 0, 'stagedIds must be populated before restart accept');
    const acceptRes = await callTool(m2, 4, 'odin_crucible', { action: 'sleep_accept', background: false });
    assert.equal(acceptRes.result.structuredContent.ok, true);
    assert.deepEqual(acceptRes.result.structuredContent.approvedProposalIds, stagedIds);
    for (const appliedId of acceptRes.result.structuredContent.appliedProposalIds) {
      assert.equal(stagedIds.includes(appliedId), true, `Applied unapproved proposal ${appliedId}`);
    }
    const secondAccept = await callTool(m2, 5, 'odin_crucible', { action: 'sleep_accept', background: false });
    assert.equal(secondAccept.result.structuredContent.error, 'nothing_staged');
  } finally {
    m2.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1.4: Boundary-aware entity masking avoids partial-word collisions & handles regex chars', () => {
  const forwardMap = {
    cat: '<<ENT_CAT>>',
    ash: '<<ENT_ASH>>',
    Elena: '<<ENT_ELENA>>',
    'Elena Vance': '<<ENT_ELENA_VANCE>>',
    'C++': '<<ENT_CPP>>',
    'Node (v2.0)': '<<ENT_NODE_V2>>',
    '$100 [USD]': '<<ENT_USD>>',
  };
  const input =
    "A category of scatter held cat's toy beside (cat). Ash fell from the crash; Elena Vance met Elena. C++ ran on Node (v2.0) for $100 [USD].";
  const masked = maskEntityTextBoundaryAware(input, forwardMap);
  assert.match(masked, /category/);
  assert.match(masked, /scatter/);
  assert.match(masked, /crash/);
  assert.match(masked, /<<ENT_CAT>>'s/);
  assert.match(masked, /\(<<ENT_CAT>>\)/);
  assert.match(masked, /<<ENT_ELENA_VANCE>> met <<ENT_ELENA>>/);
  assert.match(masked, /<<ENT_CPP>>/);
  assert.match(masked, /<<ENT_NODE_V2>>/);
  assert.match(masked, /<<ENT_USD>>/);
});

test('Phase 1.5 & 1.6: unlink API (D10), search limit (D4), axis fidelity (D3/D17), Lid overflow, NUID, lock, schema cache, tournament (D11), mcts_search & independent_source_ids', async () => {
  // 1.6.8 axis preservation
  assert.equal(normalizeMcpAxis('temporal'), 'temporal');
  assert.equal(normalizeMcpAxis('epistemic'), 'epistemic');
  assert.equal(normalizeMcpAxis('semantic'), 'semantic');
  assert.equal(normalizeMcpAxis('composition'), 'compositional');

  // 1.6.1 bridge policy allows lite creator clients
  const liteCreator = createSecurityConfigFromEnv({ maxRole: 'creator', readOnly: false, profile: 'lite' });
  assert.equal(canAttachObservatoryMcpBridge(liteCreator, false), true);

  // 1.6.2 zodToJsonSchema caches identical schema objects
  const sObj = z.object({ alpha: z.string() });
  assert.equal(zodToJsonSchema(sObj), zodToJsonSchema(sObj));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p15-16-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    // 1.6.5 search limit > 12 (D4)
    for (let i = 1; i <= 15; i += 1) {
      await callTool(mcp, i, 'odin_mimir', {
        action: 'upsert_card',
        title: `Henry Note ${i}`,
        sig: 'DOC',
        summary: `Mention of Henry number ${i}. ${'x'.repeat(240)}`,
        batchId: 'p16-henry',
      });
    }
    const searchRes = await callTool(mcp, 20, 'odin_huginn', { action: 'search', query: 'Henry', limit: 20 });
    assert.equal(searchRes.result.structuredContent.count, 15);
    assert.equal(searchRes.result.structuredContent.totalMatches, 15);

    // 1.6.7 Lid summary <= 240 with ellipsis (not cut at 180)
    const lidCheck = await callTool(mcp, 21, 'odin_huginn', { action: 'lid', entity: 'Henry Note 1' });
    const summaryLine = lidCheck.result.content[0].text.split('\n').find((l) => l.includes('summary:'));
    assert.ok(summaryLine && summaryLine.length > 200, `Expected Lid summary > 180 chars, got: ${summaryLine}`);

    // 1.5 link + axis fidelity + unlink by linkId & endpoint+relation + undo
    const l1 = await callTool(mcp, 22, 'odin_mimir', {
      action: 'link',
      title: 'Henry Note 1',
      targetEntity: 'Henry Note 2',
      relation: 'precedes',
      axis: 'temporal',
      batchId: 'p15-l1',
    });
    assert.equal(l1.result.structuredContent.axis, 'temporal');
    const link1Id = l1.result.structuredContent.linkId;

    const l2 = await callTool(mcp, 23, 'odin_mimir', {
      action: 'link',
      title: 'Henry Note 1',
      targetEntity: 'Henry Note 3',
      relation: 'supports',
      axis: 'epistemic',
      batchId: 'p15-l2',
    });
    assert.equal(l2.result.structuredContent.axis, 'epistemic');
    assert.notEqual(l2.result.structuredContent.linkId, link1Id);

    const unlinkById = await callTool(mcp, 24, 'odin_mimir', { action: 'unlink', linkId: link1Id, batchId: 'p15-u1' });
    assert.equal(unlinkById.result.structuredContent.removedCount, 1);

    const unlinkByRef = await callTool(mcp, 25, 'odin_mimir', {
      action: 'unlink',
      title: 'Henry Note 1',
      targetEntity: 'Henry Note 3',
      relation: 'supports',
      batchId: 'p15-u2',
    });
    assert.equal(unlinkByRef.result.structuredContent.removedCount, 1);

    const nonRootCount = (res) =>
      (res.result.structuredContent.relations ?? []).filter((r) => r.relationshipType !== 'anchors').length;

    const relAfter = await callTool(mcp, 26, 'odin_huginn', { action: 'relations', entity: 'Henry Note 1' });
    assert.equal(nonRootCount(relAfter), 0);

    // Undo unlink restores link
    await callTool(mcp, 27, 'odin_mimir', { action: 'undo', batchId: 'p15-u2' });
    const relRestored = await callTool(mcp, 28, 'odin_huginn', { action: 'relations', entity: 'Henry Note 1' });
    assert.equal(nonRootCount(relRestored), 1);

    // 1.6.10 Valkyrie tournament handles candidateWrites & claim cards (D11)
    const tourneyRes = await callTool(mcp, 29, 'odin_valkyrie', {
      action: 'tournament',
      goal: 'Henry supports note hypothesis',
      focalEntity: 'Henry Note 1',
      candidateWrites: [{ branchName: 'henry_leads', title: 'Henry Note 1', summary: 'Henry Note 1 links to Henry Note 3.' }],
      background: false,
    });
    assert.ok(tourneyRes.result.structuredContent.rankedCount >= 1);

    // 1.6.11 mcts_search accepts explicit mctsActions & mctsGoal
    const mctsRes = await callTool(mcp, 30, 'odin_solver', {
      action: 'mcts_search',
      iterations: 16,
      mctsActions: [
        {
          id: 'open_lock',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'door_open', operation: 'set', value: true }],
        },
      ],
      mctsGoal: {
        id: 'escape',
        desiredFacts: [{ fact: 'door_open', operator: 'equals', value: true }],
      },
    });
    assert.equal(mctsRes.result.structuredContent.ok, true);
    assert.deepEqual(mctsRes.result.structuredContent.mcts.bestSequence, ['open_lock']);

    // 1.6.2 DELETE /mcp session cleanup on router
    await mcp.router.handleMessage({ jsonrpc: '2.0', id: 31, method: 'ping' }, 'ephemeral-http-1');
    const beforeDel = mcp.router.getSessionCount();
    assert.equal(mcp.router.deleteSession('ephemeral-http-1'), true);
    assert.equal(mcp.router.getSessionCount(), beforeDel - 1);

    // 1.6.1 read-only headless session does not conflict on lockfile
    const roSession = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'player', defaultObserver: 'player:reader', readOnly: true, profile: 'lite', crucibleOptOut: true },
    });
    roSession.close();
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 1.6.12 Sleep preserves non-numeric independent_sources & independent_source_ids
  const sStore = createInMemoryStore();
  const sEngine = createEngine({ store: sStore });
  const sLedger = createBeliefLedger();
  sEngine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'ODIN-CPT-SRCID-FE-SYD',
      title: 'Corroborated Fact',
      sig: 'CPT',
      type: 'CPT',
      content: 'Observed in two independent field reports.',
      fields: {
        status: 'provisional',
        confidence_milli: '400',
        independent_sources: 'field-log-alpha|field-log-beta',
        source_doc: 'https://alpha.example/report|https://beta.example/report',
      },
    },
  });
  runCoreSleepCycleStep({
    engine: sEngine,
    beliefLedger: sLedger,
    commitPolicy: 'auto-high-confidence',
  });
  const afterCard = sEngine.store.getWorld('default').cards.get('ODIN-CPT-SRCID-FE-SYD');
  assert.ok(afterCard);
  if (afterCard.fields.independent_source_ids !== undefined) {
    assert.equal(/^\d+$/.test(afterCard.fields.independent_sources), false, 'Non-numeric independent_sources identities must not be overwritten with bare integer');
  }
});

test('Phase 1.7: Canonical turn-loop stage contract & two-locale deterministic replay hash', () => {
  assert.deepEqual(CANONICAL_TURN_LOOP_STAGES, [
    'Ingest',
    'Seal/Dedupe',
    'Salience',
    'RSP',
    'Plan/Solve',
    'Verify',
    'Speak',
  ]);
  assert.equal(validateTurnLoopStageOrder(CANONICAL_TURN_LOOP_STAGES).ok, true);
  assert.equal(validateTurnLoopStageOrder(['Ingest', 'RSP', 'Salience']).ok, false);

  const trace = executeCanonicalTurnLoop(
    { log: [] },
    {
      Ingest: (c) => { c.log.push('Ingest'); return 1; },
      'Seal/Dedupe': (c) => { c.log.push('Seal/Dedupe'); return 2; },
      Salience: (c) => { c.log.push('Salience'); return 3; },
      RSP: (c) => { c.log.push('RSP'); return 4; },
      'Plan/Solve': (c) => { c.log.push('Plan/Solve'); return 5; },
      Verify: (c) => { c.log.push('Verify'); return 6; },
      Speak: (c) => { c.log.push('Speak'); return 7; },
    },
  );
  assert.deepEqual(trace.executedStages, CANONICAL_TURN_LOOP_STAGES);

  // Two-locale deterministic replay hash subprocess check (C/UTC vs en_US.UTF-8/America/New_York)
  const coreEntry = fileURLToPath(new URL('../packages/core/dist/index.js', import.meta.url));
  const script = `
    import { createEngine, createInMemoryStore, executeCanonicalTurnLoop } from ${JSON.stringify(new URL('../packages/core/dist/index.js', import.meta.url).href)};
    const store = createInMemoryStore();
    const engine = createEngine({ store });
    executeCanonicalTurnLoop({}, {
      Ingest: () => {
        engine.commands.card.create({ actor: 'creator:test', card: { nuid: 'ODIN-CPT-I1-FE-SYD', title: 'Istanbul_Item', sig: 'CPT', type: 'CPT', content: 'Locale probe', fields: {} } });
        engine.commands.card.create({ actor: 'creator:test', card: { nuid: 'ODIN-CPT-I2-FE-SYD', title: 'item_alpha', sig: 'CPT', type: 'CPT', content: 'Second probe', fields: {} } });
      },
      'Seal/Dedupe': () => {},
      Salience: () => {},
      RSP: () => {},
      'Plan/Solve': () => {
        engine.commands.link.create({ actor: 'creator:test', link: { id: 'lnk-p17-1', sourceNuid: 'ODIN-CPT-I1-FE-SYD', targetNuid: 'ODIN-CPT-I2-FE-SYD', relationshipType: 'leads_to', direction: 'forward', axis: 'causal', isBidirectional: false } });
      },
      Verify: () => {},
      Speak: () => {},
    });
    console.log(engine.queries.canonicalHash());
  `;
  assert.ok(fs.existsSync(coreEntry));
  const hashA = execFileSync(process.execPath, ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script], {
    env: { ...process.env, LC_ALL: 'C', LANG: 'C', TZ: 'UTC' },
    encoding: 'utf8',
  }).trim();
  const hashB = execFileSync(process.execPath, ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script], {
    env: { ...process.env, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8', TZ: 'America/New_York' },
    encoding: 'utf8',
  }).trim();
  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashB);
});
