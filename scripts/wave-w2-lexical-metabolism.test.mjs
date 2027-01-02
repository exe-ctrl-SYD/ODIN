// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-w2-lexical-metabolism.test.mjs | @lang: javascript | @theory: Closed-Loop Lexical Metabolism, Provenance Quarantine, Sleep Consolidation & Round-Trip Sweep
// @intent: Verify Wave W2 (White-Team Doc 1 Concepts 4 & 5) reusing PR #52 rings: pure Bragi pendingReceipts, loopback:slm provenance/provisional cap, contested duplicate detection, receipt-protected stub pruning, deterministic Sleep replay with dual-locale byte parity, <= 0.5 MB resident overhead, seed Bragi-to-Saga FP baseline sweep, and MCP tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const lingPkg = await import(lingUrl);
const mcpPkg = await import(mcpUrl);

const {
  CollocationRing,
  LexicalReceiptRing,
  MAX_CREDIT_KEY_CHARS,
  ProvisionalQuarantineTracker,
  YggdrasilLexicalGraph,
  createEngine,
  runCoreSleepCycleStep,
} = corePkg;

const {
  ADVISORY_AUTO_SCAR_MAX_FP_MILLI,
  learnUnknownConceptLoop,
  runAdvisorySeedRoundTripSweep,
  synthesizeScoredSentence,
} = lingPkg;

const { createHeadlessOdinSession, createOdinMcpServer } = mcpPkg;

test('Wave W2 (Bragi): pure synthesis emits bounded pendingReceipts with zero lexicon mutation', () => {
  const lex = new YggdrasilLexicalGraph();
  const snapBefore = JSON.stringify(lex.exportSnapshot());

  const longContainer = 'container:'.padEnd(96, 'x');
  const res = synthesizeScoredSentence({
    focusTerm: 'oak',
    targetSig: 'FLO',
    seed: 'w2-pure-receipt',
    containerId: longContainer,
    actorKind: 'user',
    modelOrAuthorTag: 'reviewer-a',
    lexicon: lex,
  });

  assert.ok(Array.isArray(res.pendingReceipts) && res.pendingReceipts.length > 0);
  for (const r of res.pendingReceipts) {
    assert.ok(r.nodeId.length > 0 && r.nodeId.length <= MAX_CREDIT_KEY_CHARS);
    assert.ok(r.containerId.length > 0 && r.containerId.length <= MAX_CREDIT_KEY_CHARS);
    assert.ok(r.sourceFamilyId.startsWith('sf:user:'));
    assert.equal(Number.isInteger(r.deltaMilli), true);
    assert.equal(r.rolledBack, false);
  }
  assert.equal(JSON.stringify(lex.exportSnapshot()), snapBefore, 'pure synthesis must not mutate lexicon');
});

test('Wave W2 (Bridge & Anti-Echo): loopback:slm writes stay provisional and 10x echoed claim counts as 1 origin', async () => {
  const lex = new YggdrasilLexicalGraph();

  // Direct evaluateLexicalProposal cap even if reviewed: true is forged on loopback:slm
  const forged = lex.evaluateLexicalProposal({
    lemma: 'quasar_probe',
    pos: 'NOUN',
    gloss: 'Compact hypothetical instrument for spectral probing.',
    hypernymId: 'entity.n.01',
    actor: 'loopback:slm',
    reviewed: true,
  });
  assert.equal(forged.ok, true);
  assert.equal(forged.normalizedSynset?.status, 'provisional', 'loopback:slm must never self-promote to verified');

  // Staged learnUnknownConceptLoop attaches sourceFamilyId and stays provisional
  const staged = await learnUnknownConceptLoop('bramble_gate', {
    lexicon: lex,
    stageOnly: true,
    allowLocalFallback: false,
    manualCandidate: {
      pos: 'NOUN',
      hypernym: 'entity',
      definition: 'A narrow barrier woven from thorny branches.',
      meronyms: ['branch'],
      synonyms: ['thorn_gate'],
    },
  });
  assert.equal(staged.status, 'staged_for_review');
  assert.equal(staged.lexicalStatus, 'provisional');
  assert.ok(typeof staged.sourceFamilyId === 'string' && staged.sourceFamilyId.startsWith('sf:user:'));

  // Commit a provisional synset via loopback:slm, then echo 10 identical loopback:slm accepted outcomes
  lex.registerSynsetOverlay([
    {
      id: 'echo_term.n.01',
      lemma: 'echo_term',
      pos: 'NOUN',
      gloss: 'Provisional term echoed by one loopback model.',
      sig: 'CPT',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['sf:loopback-slm:deadbeef'],
      contextCueTags: [],
      status: 'provisional',
      provenance: 'loopback:slm',
    },
  ]);

  const outcomes = Array.from({ length: 10 }, (_, i) => ({
    receiptId: i + 1,
    nodeId: 'echo_term.n.01',
    containerId: 'lexicon:default',
    focusTerm: 'echo_term',
    outcome: 'accepted',
    actorKind: 'loopback-slm',
    modelOrAuthorTag: 'qwen-local',
  }));

  const engine = createEngine();
  const sleepRes = runCoreSleepCycleStep({
    engine,
    lexicon: lex,
    commitPolicy: 'stage-review',
    lexicalReceiptOutcomes: outcomes,
    collocationRing: new CollocationRing(),
    quarantineTracker: new ProvisionalQuarantineTracker(),
    pruneExpiredLexicalStubs: false,
  });

  assert.equal(sleepRes.lexiconConsolidation?.enabled, true);
  assert.equal(
    sleepRes.lexiconConsolidation?.stagedPromotionIds.includes('echo_term.n.01'),
    false,
    '10x echoed loopback:slm claim must count as 1 origin and never stage verified promotion',
  );
  assert.equal(lex.getSynset('echo_term.n.01')?.status, 'provisional');
});

test('Wave W2 (Sleep): contested duplicate senses preserved, receipt-protected stubs skipped, shadowBlock promotion, kill-switch & locale parity', () => {
  const lex = new YggdrasilLexicalGraph();
  lex.registerSynsetOverlay([
    // Conflicting duplicate senses (same lemma+POS, incompatible antonyms)
    {
      id: 'ember_mark.n.01',
      lemma: 'ember_mark',
      pos: 'NOUN',
      gloss: 'Hot glowing ash signifier.',
      sig: 'ENV',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: ['flare_sign'],
      antonyms: ['frost_sign'],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'provisional',
      provenance: 'test:a',
    },
    {
      id: 'ember_mark.n.02',
      lemma: 'ember_mark',
      pos: 'NOUN',
      gloss: 'Cold frozen ash signifier.',
      sig: 'ENV',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: ['frost_sign'],
      antonyms: ['flare_sign'],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'provisional',
      provenance: 'test:b',
    },
    // Eligible provisional synset with 2 distinct origins (including non-SLM)
    {
      id: 'cobalt_valve.n.01',
      lemma: 'cobalt_valve',
      pos: 'NOUN',
      gloss: 'Hardened control valve used in fluid conduits.',
      sig: 'ITM',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'provisional',
      provenance: 'test:a',
    },
    // Protected stub (has incoming receipt) vs unreferenced stub (must be pruned)
    {
      id: 'kept_stub.n.part',
      lemma: 'kept_stub',
      pos: 'NOUN',
      gloss: 'Component/phase of test_parent',
      sig: 'CPT',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'tbd',
      provenance: 'test:stub',
    },
    {
      id: 'dead_stub.n.part',
      lemma: 'dead_stub',
      pos: 'NOUN',
      gloss: 'Component/phase of expired_parent',
      sig: 'CPT',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'tbd',
      provenance: 'test:stub',
    },
  ]);

  const receiptRing = new LexicalReceiptRing();
  receiptRing.append({
    nodeId: 'kept_stub.n.part',
    containerId: 'lexicon:default',
    actorKind: 'user',
    modelOrAuthorTag: 'reviewer-1',
    deltaMilli: 10,
    kind: 'weight',
  });
  const colRing = new CollocationRing();
  const qTracker = new ProvisionalQuarantineTracker();
  const engine = createEngine();

  // Kill-switch test
  const disabled = runCoreSleepCycleStep({
    engine,
    lexicon: lex,
    commitPolicy: 'stage-review',
    enableLexiconConsolidation: false,
    lexicalReceiptRing: receiptRing,
    collocationRing: colRing,
    quarantineTracker: qTracker,
  });
  assert.equal(disabled.lexiconConsolidation?.enabled, false);
  assert.equal(disabled.lexiconConsolidation?.receiptsReplayed, 0);
  assert.ok(lex.getSynset('dead_stub.n.part'), 'disabled kill-switch must not prune stubs');

  // Enabled consolidation test
  const step = runCoreSleepCycleStep({
    engine,
    lexicon: lex,
    commitPolicy: 'stage-review',
    lexicalReceiptRing: receiptRing,
    collocationRing: colRing,
    quarantineTracker: qTracker,
    lexicalReceiptOutcomes: [
      {
        receiptId: 1,
        nodeId: 'cobalt_valve.n.01',
        containerId: 'lexicon:default',
        focusTerm: 'valve',
        outcome: 'accepted',
        actorKind: 'user',
        modelOrAuthorTag: 'human-1',
      },
      {
        receiptId: 2,
        nodeId: 'cobalt_valve.n.01',
        containerId: 'lexicon:default',
        focusTerm: 'valve',
        outcome: 'accepted',
        actorKind: 'creator',
        modelOrAuthorTag: 'author-2',
      },
    ],
  });

  const rep = step.lexiconConsolidation;
  assert.ok(rep && rep.enabled === true);
  assert.deepEqual(rep.contestedIds, ['ember_mark.n.01', 'ember_mark.n.02']);
  assert.equal(lex.getSynset('ember_mark.n.01')?.status, 'contested');
  assert.equal(lex.getSynset('ember_mark.n.02')?.status, 'contested');
  assert.deepEqual(rep.stagedPromotionIds, ['cobalt_valve.n.01']);
  // Promotion MUST remain staged behind shadowBlock: true (never auto-mutated)
  assert.equal(lex.getSynset('cobalt_valve.n.01')?.status, 'provisional');
  const promoProp = step.proposals.find((p) => p.id === 'lex-promote:cobalt_valve.n.01');
  assert.equal(promoProp?.detail?.shadowBlock, true);
  assert.equal(promoProp?.applied, false);
  // Receipt-protected stub kept; unreferenced stub pruned
  assert.ok(rep.skippedReceiptProtectedStubIds.includes('kept_stub.n.part'));
  assert.ok(lex.getSynset('kept_stub.n.part'));
  assert.ok(rep.prunedStubIds.includes('dead_stub.n.part'));
  assert.equal(lex.getSynset('dead_stub.n.part'), undefined);
  assert.ok(colRing.queryContainer('lexicon:default', 'valve', 'cobalt_valve') > 0);

  // Dual-locale byte parity on Sleep replay digest
  const parityScript = `
    import { CollocationRing, LexicalReceiptRing, ProvisionalQuarantineTracker, YggdrasilLexicalGraph, createEngine, runCoreSleepCycleStep } from ${JSON.stringify(coreUrl)};
    const lex = new YggdrasilLexicalGraph();
    lex.registerSynsetOverlay([{
      id: 'Iron_Valve.n.01', lemma: 'iron_valve', pos: 'NOUN', gloss: 'Valve fixture.', sig: 'ITM',
      hypernymId: 'entity.n.01', hyponymIds: [], meronymPartIds: [], holonymIds: [],
      synonyms: [], antonyms: [], inflections: [], tags: [], contextCueTags: [],
      status: 'provisional', provenance: 'parity',
    }]);
    const r = new LexicalReceiptRing();
    r.append({ nodeId: 'iron_valve.n.01', containerId: 'lex:a', actorKind: 'user', modelOrAuthorTag: 'u1', deltaMilli: 50, kind: 'reward' });
    const out = runCoreSleepCycleStep({
      engine: createEngine(), lexicon: lex, commitPolicy: 'stage-review',
      lexicalReceiptRing: r, collocationRing: new CollocationRing(), quarantineTracker: new ProvisionalQuarantineTracker(),
      lexicalReceiptOutcomes: [{ receiptId: 2, nodeId: 'iron_valve.n.01', containerId: 'lex:a', outcome: 'accepted', actorKind: 'creator', modelOrAuthorTag: 'c1' }],
      pruneExpiredLexicalStubs: false,
    });
    process.stdout.write(JSON.stringify(out.lexiconConsolidation));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
});

test('Wave W2 (Heap, Sweep & Ceilings): <= 0.5 MB resident overhead, seed Bragi-to-Saga advisory sweep, and MCP tools/list ceilings', async () => {
  const rRing = new LexicalReceiptRing();
  const cRing = new CollocationRing();
  const qTracker = new ProvisionalQuarantineTracker();
  for (let i = 0; i < 256; i += 1) {
    rRing.append({
      nodeId: `node_${i}.n.01`,
      containerId: `box:${i % 4}`,
      actorKind: i % 2 === 0 ? 'user' : 'loopback-slm',
      modelOrAuthorTag: `m${i % 3}`,
      deltaMilli: 10,
      kind: 'weight',
    });
  }
  const collocationSnapshot = [];
  for (let i = 0; i < 512; i += 1) {
    const w = cRing.record(`box:${i % 4}`, `t_${i}`, `u_${i % 32}`, 5);
    collocationSnapshot.push([i % 4, `t_${i}`, `u_${i % 32}`, w]);
  }
  qTracker.recordFailure({ nodeId: 'node_1.n.01', actorKind: 'user', containerId: 'box:0', modelOrAuthorTag: 'u1', tier: 'shared-provisional' });
  const serializedBytes = Buffer.byteLength(
    JSON.stringify({ receipts: rRing.getAllReceipts(), collocations: collocationSnapshot, quarantined: qTracker.listQuarantinedNodeIds() }),
    'utf8',
  );
  assert.ok(serializedBytes <= 512 * 1024, `expected <= 0.5 MB (524288 B) resident footprint, got ${serializedBytes} B`);

  // Seed Bragi-to-Saga advisory round-trip sweep (read-only, auto-scarring OFF)
  const lex = new YggdrasilLexicalGraph();
  const snapBefore = JSON.stringify(lex.exportSnapshot());
  const sweep = runAdvisorySeedRoundTripSweep({ lexicon: lex, maxPerPos: 12, seed: 'w2-baseline' });
  assert.equal(sweep.mode, 'read-only-advisory');
  assert.equal(sweep.autoScarringEnabled, false);
  assert.equal(sweep.scarsApplied, 0);
  assert.equal(sweep.demotionsApplied, 0);
  assert.equal(sweep.fpGateMaxMilli, ADVISORY_AUTO_SCAR_MAX_FP_MILLI);
  assert.ok(sweep.totalChecked > 0);
  assert.equal(JSON.stringify(lex.exportSnapshot()), snapBefore, 'advisory sweep must not mutate lexicon');
  console.log(
    `[W2 Seed Round-Trip Sweep] checked=${sweep.totalChecked} mismatches=${sweep.mismatchCount} fpRateMilli=${sweep.fpRateMilli} (<${sweep.fpGateMaxMilli}? ${sweep.passesFpGate}) histogram=${JSON.stringify(sweep.histogram)}`,
  );

  // MCP tools/list ceilings remain intact
  const configs = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of configs) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w2-mcp-ceilings-'));
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const mcp = createOdinMcpServer(session);
    try {
      const res = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const chars = JSON.stringify(res.result.tools).length;
      assert.ok(chars <= ceiling, `${label} tools/list=${chars} exceeded ceiling ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
