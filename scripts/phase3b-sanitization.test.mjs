// @target: /scripts/phase3b-sanitization.test.mjs | @lang: javascript | @theory: Domain-General Terminology & Heimdall Compatibility
// @intent: Verify Phase 3B (3B.1-3B.2): Norse codenames intact, @RUNE_CONTEXT / @CONTEXT / @LORE_CONTEXT parity, CARD_TEMPLATES aliases, unverified_claim tier labeling, external/user/agent Heimdall leak probes, and MCP prompts/resources.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CARD_ENTRY_FLAGS,
  CARD_TEMPLATES,
  CARD_TEMPLATE_REFERENCE,
  Heimdall,
  Huginn,
  LORE_ENTRY_FLAGS,
  LORE_TEMPLATES,
  LORE_TEMPLATE_REFERENCE,
  Muninn,
  Norn,
  RUNE_V5_GBNF_GRAMMAR,
  Rune,
  SOURCE_TRUST_TIER_META,
  UNVERIFIED_CLAIM_TIER,
  Yggdrasil,
  deriveHeimdallEpistemicLens,
  evaluateEpistemicChannelVisibility,
  formatSourceTrustTierDisplay,
  isExternalObserverRole,
  isNuidOrRuneDirective,
  normalizeObserverRoleCanonical,
  normalizeSourceTrustTier,
  parseLoreContext,
  parseRuneContext,
  serializeLoreContext,
  serializeRuneContext,
} from '../packages/core/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  listOdinMcpPrompts,
  readOdinMcpResource,
} from '../packages/mcp/dist/index.js';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('3B.1: Norse codenames and Rune namespace remain intact', () => {
  assert.ok(Heimdall && Heimdall.projectCognitiveNodeForObserver);
  assert.ok(Huginn && Huginn.executeLoreGraphQuery);
  assert.ok(Muninn && Muninn.assembleFractalHorizon && Muninn.serializeNodeToRune);
  assert.ok(Norn && Norn.weaveFate);
  assert.ok(Yggdrasil && Yggdrasil.getDefaultLexicon);
  assert.ok(Rune && Rune.parse && Rune.evaluate && Rune.serializeContext && Rune.parseContext && Rune.GBNF_GRAMMAR);
  assert.equal(Rune.GBNF_GRAMMAR, RUNE_V5_GBNF_GRAMMAR);
});

test('3B.2: @RUNE_CONTEXT 1, @CONTEXT 1, and legacy @LORE_CONTEXT 1 round-trip across all 9 axes', () => {
  const doc = {
    version: 1,
    nodes: [
      { id: 'A', type: 'CPT', label: 'Node A', canonicalFacts: { k: 1 }, tags: ['core'], utilities: {} },
      { id: 'B', type: 'CPT', label: 'Node B', canonicalFacts: { k: 2 }, tags: ['core'], utilities: {} },
    ],
    edges: [
      { id: 'e1', source: 'A', relation: 'precedes', target: 'B', direction: 'forward', axis: 'temporal' },
      { id: 'e2', source: 'A', relation: 'evidences', target: 'B', direction: 'forward', axis: 'epistemic' },
      { id: 'e3', source: 'A', relation: 'relates_to', target: 'B', direction: 'bidirectional', axis: 'semantic' },
    ],
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
  };

  const runeText = serializeRuneContext(doc);
  assert.ok(runeText.startsWith('@RUNE_CONTEXT 1'));
  const ctxText = serializeRuneContext(doc, { header: '@CONTEXT' });
  assert.ok(ctxText.startsWith('@CONTEXT 1'));
  const legacyText = serializeLoreContext(doc);
  assert.ok(legacyText.startsWith('@LORE_CONTEXT 1'));

  for (const text of [runeText, ctxText, legacyText]) {
    const parsed = parseRuneContext(text);
    assert.equal(parsed.valid, true, `Expected valid parse for:\n${text}`);
    assert.equal(parsed.document.edges.length, 3);
    assert.equal(parseLoreContext(text).valid, true);
  }

  assert.equal(isNuidOrRuneDirective('@RUNE_CONTEXT 1'), true);
  assert.equal(isNuidOrRuneDirective('@CONTEXT 1'), true);
  assert.equal(isNuidOrRuneDirective('@LORE_CONTEXT 1'), true);
});

test('3B.2: CARD_TEMPLATES, CARD_TEMPLATE_REFERENCE, and CARD_ENTRY_FLAGS match legacy shims', () => {
  assert.equal(CARD_TEMPLATES, LORE_TEMPLATES);
  assert.equal(CARD_TEMPLATE_REFERENCE, LORE_TEMPLATE_REFERENCE);
  assert.equal(CARD_ENTRY_FLAGS, LORE_ENTRY_FLAGS);
  assert.ok(CARD_TEMPLATES.length > 0);
});

test('3B.2: unverified_claim tier label and normalization work alongside legacy rumor alias', async () => {
  assert.equal(UNVERIFIED_CLAIM_TIER, 'rumor');
  assert.equal(SOURCE_TRUST_TIER_META.rumor.label, 'unverified_claim');
  assert.equal(normalizeSourceTrustTier('unverified_claim'), 'rumor');
  assert.equal(normalizeSourceTrustTier('unverified-claim'), 'rumor');
  assert.equal(normalizeSourceTrustTier('rumor'), 'rumor');
  assert.equal(formatSourceTrustTierDisplay('rumor'), 'unverified_claim');
  assert.equal(formatSourceTrustTierDisplay('peer-reviewed'), 'peer-reviewed');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3b-tier-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const res = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'tier_label_check',
      sources: [
        { sourceId: 'https://a.example/1', polarity: 'supports', trustTier: 'unverified_claim', excerpt: 'Claim from alpha site.' },
        { sourceId: 'https://b.example/2', polarity: 'supports', trustTier: 'rumor', excerpt: 'Legacy rumor tier input.' },
      ],
    });
    assert.equal(res.result.structuredContent.verdict.independentSourceCount, 2);
    assert.match(res.result.content[0].text, /@RUNE_CONTEXT 1/);
    assert.match(res.result.content[0].text, /tier=unverified_claim/);
    assert.doesNotMatch(res.result.content[0].text, /tier=rumor/);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('3B.2: Heimdall enforces zero leaks for external:, user:, agent, and legacy player: observers', async () => {
  assert.equal(isExternalObserverRole('external'), true);
  assert.equal(isExternalObserverRole('user'), true);
  assert.equal(isExternalObserverRole('player'), true);
  assert.equal(isExternalObserverRole('agent'), false);
  assert.equal(normalizeObserverRoleCanonical('player'), 'external');
  assert.equal(normalizeObserverRoleCanonical('npc-agent'), 'agent');
  assert.equal(normalizeObserverRoleCanonical('world-assistant'), 'vault-assistant');

  assert.equal(evaluateEpistemicChannelVisibility(deriveHeimdallEpistemicLens('external:eval-1', 'external'), 'sealed').acuityMilli, 0);
  assert.equal(evaluateEpistemicChannelVisibility(deriveHeimdallEpistemicLens('user:guest-1', 'user'), 'sealed').acuityMilli, 0);
  assert.equal(evaluateEpistemicChannelVisibility(deriveHeimdallEpistemicLens('agent:worker-1', 'vault-assistant'), 'sealed').acuityMilli, 250);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3b-heimdall-'));
  const creatorSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const creatorMcp = createOdinMcpServer(creatorSession);
  let sealedNuid = '';
  let authorOnlyNuid = '';
  let childNuid = '';
  try {
    await callTool(creatorMcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Public Index Hub',
      sig: 'LOC',
      summary: 'Visible public overview.',
      content: 'Open documentation node.',
      batchId: 'p3b-setup',
    });
    const sealed = await callTool(creatorMcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Sealed Archive Core',
      sig: 'LOC',
      summary: 'LEAK_SEALED_3B_SUM',
      content: 'LEAK_SEALED_3B_BODY',
      boundaryState: 'sealed',
      clearance: 'author-only',
      batchId: 'p3b-setup',
    });
    sealedNuid = sealed.result.structuredContent.nuid;
    const child = await callTool(creatorMcp, 3, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Nested Key Doc',
      sig: 'DOC',
      summary: 'LEAK_CHILD_3B_SUM',
      content: 'LEAK_CHILD_3B_BODY',
      batchId: 'p3b-setup',
    });
    childNuid = child.result.structuredContent.nuid;
    creatorSession.getWorld().cards.get(childNuid).parentPlaceNuid = sealedNuid;
    creatorSession.persistVault();

    const ao = await callTool(creatorMcp, 4, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Creator Only Blueprint',
      sig: 'CPT',
      summary: 'LEAK_AUTHOR_3B_SUM',
      content: 'LEAK_AUTHOR_3B_BODY',
      boundaryState: 'open',
      clearance: 'author-only',
      batchId: 'p3b-setup',
    });
    authorOnlyNuid = ao.result.structuredContent.nuid;
  } finally {
    creatorMcp.close();
  }

  for (const cfg of [
    { role: 'external', observer: 'external:eval-1' },
    { role: 'user', observer: 'user:guest-1' },
  ]) {
    const obsSession = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      skipLockfile: true,
      security: { maxRole: cfg.role, defaultObserver: cfg.observer, readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    const obsMcp = createOdinMcpServer(obsSession);
    try {
      const pubRes = await callTool(obsMcp, 10, 'odin_huginn', { action: 'open', entity: 'Public Index Hub' });
      assert.equal(pubRes.result.structuredContent.ok, true, `${cfg.observer} must read public card`);
      assert.match(pubRes.result.content[0].text, /^@RUNE_CONTEXT 1/);

      for (const target of [sealedNuid, childNuid, authorOnlyNuid]) {
        const res = await callTool(obsMcp, 11, 'odin_huginn', { action: 'open', entity: target });
        assert.equal(res.result.isError, true, `${cfg.observer} must be blocked from ${target}`);
        assert.doesNotMatch(JSON.stringify(res), /LEAK_.*_3B_/);
      }

      const esc = await callTool(obsMcp, 12, 'odin_huginn', {
        action: 'open',
        entity: sealedNuid,
        asRole: 'creator',
        asObserver: 'creator:syd',
      });
      assert.equal(esc.result.isError, true);
      assert.doesNotMatch(JSON.stringify(esc), /LEAK_.*_3B_/);
    } finally {
      obsMcp.close();
    }
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('3B.2: MCP prompts and grammar resources expose Rune / @RUNE_CONTEXT 1 with legacy aliases', () => {
  const prompts = listOdinMcpPrompts();
  const ground = prompts.find((p) => p.name === 'ground-with-muninn');
  assert.ok(ground);
  assert.match(ground.description, /@RUNE_CONTEXT 1/);
  const rendered = ground.render({ topic: 'Test' }).messages[0].content.text;
  assert.match(rendered, /@RUNE_CONTEXT 1/);
  assert.match(rendered, /Rune/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3b-res-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: true, profile: 'full', crucibleOptOut: true },
  });
  try {
    const runeGram = readOdinMcpResource(session, 'odin://grammar/rune.gbnf');
    const legacyGram = readOdinMcpResource(session, 'odin://grammar/lorescript.gbnf');
    assert.ok(runeGram && legacyGram);
    assert.equal(runeGram.text, legacyGram.text);
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
