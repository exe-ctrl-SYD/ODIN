// @target: /scripts/inverted-transducer-round3.test.mjs | @lang: javascript | @theory: Round 3 Inverted-Transducer Verification
// @intent: Verify boilerplate-tag synthesis fix, backtick-aware TBD template mining, Inverted-Transducer Blackboard ($rN registers + Heimdall + LM fallback), TBD Frontier Scout, Valkyrie Self-Evolution + Niflheim cooling, Ratatoskr Mycelium rebalance, and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const core = await import(pathToFileURL(path.join(rootDir, 'packages/core/dist/index.js')).href);
const mcp = await import(pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSeededSession(dataRootDir, overrides = {}) {
  return mcp.createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    idleSleep: { enabled: false },
    ...overrides,
  });
}

function callTool(server, name, args) {
  return server.router.handleMessage(
    {
      jsonrpc: '2.0',
      id: Math.floor(Math.random() * 100000),
      method: 'tools/call',
      params: { name, arguments: args },
    },
    'test-round3',
  );
}

test('Round3 #1: Synthesizer drops boilerplate index tags and templateMining skips backticked [TBD]', () => {
  const lex = core.getDefaultYggdrasilLexicon();
  const cards = [
    {
      id: 'DOC-A',
      nuid: 'DOC-A',
      title: 'AGENTS.md — Mission & Architecture',
      sig: 'DOC',
      type: 'DOC',
      tags: ['self-vault-auto', 'odin-doc', 'passage', 'cognitive', 'memory'],
      fields: {
        status: 'asserted',
        confidence_milli: 900,
        summary: 'Cognitive memory architecture documenting unknown-value sentinels.',
      },
      content: 'Cognitive memory architecture documents the `[TBD]` sentinel without leaving gaps.',
      boundary: { state: 'open', clearance: 'public' },
      deleted: false,
    },
    {
      id: 'DOC-B',
      nuid: 'DOC-B',
      title: 'docs/LORESCRIPT.md — Reference',
      sig: 'DOC',
      type: 'DOC',
      tags: ['self-vault-auto', 'odin-doc', 'passage', 'cognitive', 'memory'],
      fields: {
        status: 'asserted',
        confidence_milli: 900,
        summary: 'Executable symbolic language for cognitive memory.',
      },
      content: 'LoreScript expresses cognitive memory constraints cleanly.',
      boundary: { state: 'open', clearance: 'public' },
      deleted: false,
    },
    {
      id: 'DOC-TBD',
      nuid: 'DOC-TBD',
      title: 'Draft Specification',
      sig: 'DOC',
      type: 'DOC',
      tags: ['self-vault-auto', 'odin-doc', 'passage'],
      fields: {
        status: 'asserted',
        confidence_milli: 900,
        summary: 'Pending draft.',
      },
      content: 'This specification still has [TBD] open fields to fill later.',
      boundary: { state: 'open', clearance: 'public' },
      deleted: false,
    },
  ];
  const links = [
    {
      id: 'L1',
      sourceNuid: 'DOC-A',
      targetNuid: 'DOC-B',
      relationshipType: 'documents',
      direction: 'forward',
      axis: 'semantic',
      isSecret: false,
    },
    {
      id: 'L2',
      sourceNuid: 'DOC-TBD',
      targetNuid: 'DOC-B',
      relationshipType: 'drafts',
      direction: 'forward',
      axis: 'semantic',
      isSecret: false,
    },
  ];

  const clusters = core.discoverSynthesizableClusters({
    cards,
    links,
    whispers: [],
    lexicon: lex,
    selectedNuids: ['DOC-A', 'DOC-B'],
    maxClusters: 6,
  });
  assert.ok(clusters.length >= 1, 'Expected at least one cross-doc cluster');
  for (const cl of clusters) {
    assert.ok(!cl.sharedAnchors.includes('self-vault-auto'), 'boilerplate tag self-vault-auto must be excluded');
    assert.ok(!cl.sharedAnchors.includes('odin-doc'), 'boilerplate tag odin-doc must be excluded');
    assert.ok(!cl.sharedAnchors.includes('passage'), 'boilerplate tag passage must be excluded');
  }
  assert.ok(
    clusters.some((c) => c.sharedAnchors.includes('cognitive') || c.sharedAnchors.includes('memory')),
    'Real semantic anchors cognitive/memory should remain',
  );

  const rules = core.mineProseTemplates(cards, links, { minSupport: 1 });
  const ruleIds = rules.map((r) => r.id);
  assert.ok(
    ruleIds.some((id) => id.includes(':documents:')),
    'Verified doc mentioning `[TBD]` in backticks must still mine relational templates',
  );
  assert.ok(
    !ruleIds.some((id) => id.includes(':drafts:')),
    'Doc containing unbackticked unresolved [TBD] must be rejected',
  );
});

test('Round3 #2: Inverted-Transducer Blackboard ($rN registers, HybridScorer, LM fallback, Heimdall)', async () => {
  const tmp = makeTempDir('odin-round3-bb-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-HYBRID-A',
      title: 'Hybrid Retrieval Architecture',
      sig: 'DOC',
      summary: 'Pure integer BM25 CMI NCD and Pearl ACE hybrid retrieval engine.',
      content: 'Pure integer BM25 CMI NCD and Pearl ACE hybrid retrieval engine eliminates vector DB fluff.',
      fields: { status: 'asserted', confidence_milli: 920 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-HYBRID-B',
      title: 'Binary ROM Sharding',
      sig: 'DOC',
      summary: 'Seal-sharded binary ROM keeps settled canon outside the 96 MB V8 heap.',
      content: 'Seal-sharded binary ROM shards isolate public guild and secret data at the OS layer.',
      fields: { status: 'asserted', confidence_milli: 910 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-SECRET-X',
      title: 'Vault Secret Cipher',
      sig: 'DOC',
      summary: 'Confidential internal cipher rotation schedule.',
      content: 'Top secret cipher material that must never appear to external observers.',
      boundaryState: 'sealed',
      clearance: 'author-only',
    });
    await callTool(server, 'odin_mimir', {
      action: 'link',
      title: 'CARD-HYBRID-A',
      targetEntity: 'CARD-HYBRID-B',
      relation: 'depends_on',
      direction: 'forward',
      axis: 'causal',
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-GAP-TBD',
      title: 'Quantum Bridge Calibration',
      sig: 'CPT',
      summary: '[TBD] pending measurement',
      content: 'Quantum bridge calibration factor is [TBD] until tested.',
      fields: { status: 'tbd', calibration: '[TBD]' },
    });

    // High-confidence query resolves symbolically with zero LM fallback
    const solvedResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: 'hybrid retrieval BM25 CMI NCD Pearl ACE',
    });
    const solved = solvedResp.result.structuredContent;
    assert.equal(solved.ok, true);
    assert.equal(solved.resolved, true);
    assert.equal(solved.lmFallbackInvoked, false);
    assert.equal(solved.canonUnmutated, true);
    assert.ok(solved.registers.r0.length >= 1, 'Register $r0 must be populated');
    assert.ok(solved.registers.r3.length >= 1, 'Register $r3 union must be populated');
    assert.ok(typeof solved.pointerLockedAnswer === 'string' && solved.pointerLockedAnswer.includes('CARD-HYBRID-A'));

    // Unresolved [TBD] query escalates to LM fallback with compact residual packet
    const tbdResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: '[TBD]',
    });
    const tbdRes = tbdResp.result.structuredContent;
    assert.equal(tbdRes.lmFallbackInvoked, true);
    assert.ok(typeof tbdRes.residualContextPacket === 'string' && tbdRes.residualContextPacket.includes('@RUNE_CONTEXT 1'));

    // External observer must never see sealed card in blackboard results
    const extResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: 'secret cipher rotation',
      asObserver: 'external-probe',
      asRole: 'external',
    });
    const extText = JSON.stringify(extResp.result.structuredContent);
    assert.ok(!extText.includes('CARD-SECRET-X'), 'Sealed card must not leak to external observer');
    assert.ok(!extText.includes('Vault Secret Cipher'), 'Sealed card title must not leak');

    // Huginn search attaches hybridTopHits without schema bloat
    const searchResp = await callTool(server, 'odin_huginn', {
      action: 'search',
      query: 'hybrid retrieval binary ROM',
    });
    const searchData = searchResp.result.structuredContent;
    assert.ok(Array.isArray(searchData.hybridTopHits) && searchData.hybridTopHits.length >= 1);
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3 #3: TBD Frontier Scout discovers gaps and masks sealed cards', async () => {
  const tmp = makeTempDir('odin-round3-frontier-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-ISO-1',
      title: 'Isolated Beacon Anchor',
      sig: 'CPT',
      summary: 'An isolated anchor with no links.',
      content: 'Standalone concept awaiting links.',
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-OPEN-TBD',
      title: 'Unknown Relay Protocol',
      sig: 'CPT',
      summary: '[TBD] unresolved protocol',
      content: 'Details are [TBD].',
      fields: { status: 'tbd', latency: '[TBD]' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-SEALED-TBD',
      title: 'Hidden Vault Key',
      sig: 'CPT',
      summary: '[TBD] hidden key',
      content: 'Secret [TBD] material.',
      boundaryState: 'sealed',
      clearance: 'author-only',
      fields: { status: 'tbd' },
    });

    const extResp = await callTool(server, 'odin_solver', {
      action: 'frontier_scan',
      asObserver: 'guest',
      asRole: 'external',
    });
    const extData = extResp.result.structuredContent;
    assert.equal(extData.ok, true);
    assert.equal(extData.canonUnmutated, true);
    assert.ok(extData.totalGapsDiscovered >= 1, 'Expected at least 1 visible TBD/isolated frontier gap');
    assert.ok(!JSON.stringify(extData).includes('Hidden Vault Key'), 'Sealed frontier card must not leak');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3 #4: Valkyrie Self-Evolution + Nótt Idle Sleep Steps F/G/H + Niflheim cooling', async () => {
  const tmp = makeTempDir('odin-round3-evo-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'BOX-A-1',
      title: 'Signal Filter',
      sig: 'DOC',
      summary: 'Filters redundant noise from incoming packets.',
      content: 'A predictive filter extracts structured tokens and removes redundant noise from incoming packets.',
      fields: { source_title: 'BoxA', status: 'asserted', confidence_milli: 880 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'BOX-B-1',
      title: 'Noise Gate',
      sig: 'DOC',
      summary: 'Removes redundant noise from incoming packets.',
      content: 'A structured gate removes redundant noise from incoming packets before downstream scoring.',
      fields: { source_title: 'BoxB', status: 'asserted', confidence_milli: 880 },
    });

    // Compile ROM so Step F (Niflheim) & Step H (Ratatoskr) run against a live cartridge
    const romResp = await callTool(server, 'odin_mimir', { action: 'compile_rom' });
    assert.equal(romResp.result.structuredContent.ok, true);

    const evoResp = await callTool(server, 'odin_cortex', {
      action: 'ymir_evolve',
      draftLoreScript: '// safe sanity draft\n$confidence = [750]\n',
    });
    const evo = evoResp.result.structuredContent;
    assert.equal(evo.ok, true);
    assert.equal(evo.canonUnmutated, true);
    assert.ok(evo.scannedProseCards >= 2);
    assert.ok(evo.crossBoxBridges.length >= 1, 'Expected cross-box bridge discovery between BoxA and BoxB');
    assert.ok(evo.sandboxVerdict !== null && evo.sandboxVerdict.secrecyPassed === true);

    const sleepStatus = session.runIdleSleepNow();
    assert.equal(sleepStatus.cyclesCompleted, 1);
    assert.equal(typeof sleepStatus.lastNiflheimCooledBeacons, 'number');
    assert.equal(typeof sleepStatus.lastValkyrieStagedConcepts, 'number');
    assert.equal(typeof sleepStatus.lastCrossBoxBridges, 'number');
    assert.equal(typeof sleepStatus.lastRatatoskrTransfers, 'number');
    assert.ok(sleepStatus.lastCrossBoxBridges >= 1);

    const statusResp = await callTool(server, 'odin_cortex', { action: 'consolidation_status' });
    const statusText = statusResp.result.content[0].text;
    assert.ok(statusText.includes('niflheim=') && statusText.includes('bridges='));
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3 #5: Ratatoskr Mycelium rebalance conserves bandwidth and isolates external role', async () => {
  const tmp = makeTempDir('odin-round3-mycelium-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'CARD-PUB-1',
      title: 'Public Index Entry',
      sig: 'DOC',
      summary: 'Open canon entry.',
      content: 'Open canon content for ROM shard verification.',
    });
    await callTool(server, 'odin_mimir', { action: 'compile_rom' });

    const creatorResp = await callTool(server, 'odin_mimir', { action: 'mycelium_rebalance' });
    const creator = creatorResp.result.structuredContent;
    assert.equal(creator.ok, true);
    assert.equal(creator.codename, 'Ratatoskr');
    assert.equal(creator.totalBandwidthBeforeMilli, creator.totalBandwidthAfterMilli);

    const extResp = await callTool(server, 'odin_mimir', {
      action: 'mycelium_rebalance',
      asObserver: 'external-probe',
      asRole: 'external',
    });
    const ext = extResp.result.structuredContent;
    assert.equal(ext.ok, true);
    assert.deepEqual(ext.visibleShards, ['public']);
    assert.equal(ext.ledgerSnapshot.secret, undefined);
    assert.equal(ext.ledgerSnapshot.guild, undefined);
    assert.equal(ext.totalBandwidthBeforeMilli, ext.totalBandwidthAfterMilli);
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3 #6: PR #22 tools/list schema character ceilings remain intact', async () => {
  const checkProfile = async (profile, readOnly, ceiling) => {
    const tmp = makeTempDir(`odin-round3-budget-${profile}-`);
    const session = mcp.createHeadlessOdinSession({
      dataRootDir: tmp,
      skipLockfile: true,
      idleSleep: { enabled: false },
      security: {
        maxRole: readOnly ? 'player' : 'creator',
        defaultObserver: readOnly ? 'player:eval' : 'creator:syd',
        readOnly,
        profile,
        crucibleOptOut: true,
      },
    });
    const server = mcp.createOdinMcpServer(session);
    try {
      const resp = await server.router.handleMessage(
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        'budget',
      );
      const serialized = JSON.stringify(resp.result.tools);
      console.log(`[Round3 budget] ${profile}${readOnly ? ' --read-only' : ''}: chars=${serialized.length} (ceiling ${ceiling})`);
      assert.ok(
        serialized.length <= ceiling,
        `tools/list ${profile}${readOnly ? ' --read-only' : ''} exceeded ceiling: ${serialized.length} > ${ceiling}`,
      );
    } finally {
      session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  };

  await checkProfile('full', false, 22500);
  await checkProfile('lite', false, 10800);
  await checkProfile('lite', true, 5800);
});
