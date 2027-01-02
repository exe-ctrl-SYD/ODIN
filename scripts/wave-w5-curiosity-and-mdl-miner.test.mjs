// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-w5-curiosity-and-mdl-miner.test.mjs | @lang: javascript | @theory: Budgeted Active Inquiry CuriosityQueue & MDL Residual Schema Miner
// @intent: Verify Wave W5 (White-Team Doc 3 Leaps 2 & 3): 30-gap ranking/cooldown/islandQuota/cap/clearance/kill-switch test, 12-receipt MDL noise-rejection & duplicate-axis suppression test with zero auto-mutation in Sleep, dual-locale byte parity, and MCP tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const mcpPkg = await import(mcpUrl);

const {
  CuriosityQueue,
  DEFAULT_CURIOSITY_QUEUE_CAP,
  YggdrasilLexicalGraph,
  aggregateCuriosityGaps,
  compileBayesianNetwork,
  computeCuriosityScoreMilli,
  createEngine,
  defaultPermsForBoundaryState,
  mineResidualSchemaProposals,
  runCoreSleepCycleStep,
} = corePkg;

const { createHeadlessOdinSession, createOdinMcpServer } = mcpPkg;

function sealedBnd() {
  return {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 0,
    kineticPermMilli: 0,
    physicalPermMilli: 0,
    clearance: 'author-only',
  };
}

test('Wave W5 (Leap 2): 30-gap CuriosityQueue ranking, 1/5 islandQuota, exponential cooldown, clearance, VOI, cap 64 & kill-switch', () => {
  assert.equal(DEFAULT_CURIOSITY_QUEUE_CAP, 64);
  assert.equal(
    computeCuriosityScoreMilli({ downstreamBlastRadius: 10, uncertaintyMilli: 800, clearancePermitted: true, probeCostMilli: 200 }),
    40,
  );
  assert.equal(
    computeCuriosityScoreMilli({ downstreamBlastRadius: 10, uncertaintyMilli: 800, clearancePermitted: false, probeCostMilli: 200 }),
    0,
  );

  const q = new CuriosityQueue({ maxEntries: 64, baseCooldownTicks: 2, islandQuotaInterval: 5 });

  // 24 connected hub gaps with descending blast radius (25..2) + 5 low-score disconnected island gaps + 1 sealed gap
  const candidates = [];
  for (let i = 0; i < 24; i += 1) {
    candidates.push({
      gapId: `hub:${String(i).padStart(2, '0')}`,
      source: 'tbd_frontier',
      nodeId: `node:hub_${i}`,
      question: `Hub question ${i}?`,
      downstreamBlastRadius: 30 - i,
      uncertaintyMilli: 800,
      probeCostMilli: 200,
      isDisconnectedComponent: false,
    });
  }
  for (let i = 0; i < 5; i += 1) {
    candidates.push({
      gapId: `island:${i}`,
      source: 'orphan_zero_receipt',
      nodeId: `node:island_${i}`,
      question: `Island question ${i}?`,
      downstreamBlastRadius: 1,
      uncertaintyMilli: 500,
      probeCostMilli: 500,
      isDisconnectedComponent: true,
    });
  }
  candidates.push({
    gapId: 'sealed:secret_gap',
    source: 'low_corroboration_provisional',
    nodeId: 'node:secret',
    question: 'Secret question?',
    downstreamBlastRadius: 999,
    uncertaintyMilli: 1000,
    probeCostMilli: 1,
    boundary: sealedBnd(),
  });

  assert.equal(candidates.length, 30);
  q.enqueueBatch(candidates);
  assert.equal(q.size, 30);

  // Kill-switch check
  const off = q.selectTopK({ topK: 3, currentTick: 0, enableCuriosityQueue: false });
  assert.equal(off.enabled, false);
  assert.equal(off.selected.length, 0);

  // Cycle 1 (slots 1, 2, 3): exact top-3 blast-radius ranking; sealed gap excluded
  const c1 = q.selectTopK({ topK: 3, currentTick: 0, observerClearance: 'public' });
  assert.equal(c1.skippedClearanceCount, 1);
  assert.deepEqual(c1.selected.map((g) => g.gapId), ['hub:00', 'hub:01', 'hub:02']);

  // Mark hub:00 as attempted at tick 0 -> exponential cooldown (2 ticks first, 4 ticks second)
  q.recordAttempt('hub:00', 0);
  assert.equal(q.getCooldownTicks(1), 2);
  assert.equal(q.getCooldownTicks(2), 4);
  assert.equal(q.getCooldownTicks(3), 8);

  // Cycle 2 at tick 1 (slots 4, 5, 6): hub:00 skipped on cooldown; slot 5 MUST pick island:0 (1/5 islandQuota!)
  const c2 = q.selectTopK({ topK: 3, currentTick: 1, observerClearance: 'public' });
  assert.ok(c2.skippedCooldownIds.includes('hub:00'));
  assert.equal(c2.selected[0].gapId, 'hub:01');
  assert.equal(c2.selected[1].gapId, 'island:0', '5th emitted slot must honor 1/5 islandQuota');
  assert.equal(c2.selected[2].gapId, 'hub:02');

  // After cooldown expires at tick 2, hub:00 is eligible again; attempt #2 doubles cooldown to 4 ticks
  const c3 = q.selectTopK({ topK: 1, currentTick: 2, observerClearance: 'public' });
  assert.equal(c3.selected[0].gapId, 'hub:00');
  q.recordAttempt('hub:00', 2);
  const c4 = q.selectTopK({ topK: 1, currentTick: 5, observerClearance: 'public' });
  assert.ok(c4.skippedCooldownIds.includes('hub:00'));

  // Aggregate helper + Bayesian VOI boost
  const aggregated = aggregateCuriosityGaps({
    bragiSkippedTbdIds: ['gap_alpha.n.01'],
    orphanZeroReceiptIds: ['orphan_beta'],
    lowCorroborationProvisionals: [{ nodeId: 'prov_gamma', distinctOriginCount: 1 }],
    opaqueAssertionTargets: ['regex_delta'],
    blastRadiusByNodeId: { 'gap_alpha.n.01': 12 },
  });
  assert.equal(aggregated.length, 4);

  const net = compileBayesianNetwork([
    { id: 'cause_node', states: ['low', 'high'], parents: [], cptMilli: [500, 500] },
    { id: 'target_node', states: ['ok', 'fail'], parents: ['cause_node'], cptMilli: [900, 100, 100, 900] },
  ]);
  const voiQ = new CuriosityQueue();
  voiQ.enqueue({
    gapId: 'voi:cause',
    source: 'tbd_frontier',
    nodeId: 'cause_node',
    question: 'What is cause_node?',
    downstreamBlastRadius: 10,
    uncertaintyMilli: 200,
    probeCostMilli: 100,
  });
  const withoutVoi = voiQ.selectTopK({ topK: 1 }).selected[0].curiosityScoreMilli;
  const withVoi = voiQ.selectTopK({
    topK: 1,
    bayesNet: net,
    bayesTargetNodeId: 'target_node',
    bayesEvidence: {},
  }).selected[0].curiosityScoreMilli;
  assert.ok(withVoi > withoutVoi, `expected Bayesian VOI boost (${withVoi} > ${withoutVoi})`);

  // Queue cap 64 enforcement
  const bigQ = new CuriosityQueue();
  for (let i = 0; i < 80; i += 1) {
    bigQ.enqueue({
      gapId: `cap:${i}`,
      source: 'tbd_frontier',
      nodeId: `n:${i}`,
      question: `Q${i}`,
      downstreamBlastRadius: i + 1,
      uncertaintyMilli: 500,
      probeCostMilli: 100,
    });
  }
  assert.equal(bigQ.size, 64);
});

test('Wave W5 (Leap 3): 12-receipt MDL miner emits 1 shadowBlock proposal, rejects 8 noise receipts, suppresses duplicate axes, zero auto-mutation', () => {
  const lex = new YggdrasilLexicalGraph();
  const snapBefore = JSON.stringify(lex.exportSnapshot());

  // 4 repeated receipts across 4 independent sourceFamilyIds (should emit 1 SchemaProposal)
  // + 8 one-off noise receipts (must ALL be rejected)
  const receipts = [
    { receiptId: 'w1', mismatchClass: 'missing_unit', role: 'patient', overlayTier: 'domain', sourceFamilyId: 'sf:user:1', candidateAxisName: 'measureUnit', primitiveKind: 'enum' },
    { receiptId: 'w2', mismatchClass: 'missing_unit', role: 'patient', overlayTier: 'domain', sourceFamilyId: 'sf:user:2', candidateAxisName: 'measureUnit', primitiveKind: 'enum' },
    { receiptId: 'w3', mismatchClass: 'missing_unit', role: 'patient', overlayTier: 'domain', sourceFamilyId: 'sf:creator:3', candidateAxisName: 'measureUnit', primitiveKind: 'enum' },
    { receiptId: 'w4', mismatchClass: 'missing_unit', role: 'patient', overlayTier: 'domain', sourceFamilyId: 'sf:swarm:4', candidateAxisName: 'measureUnit', primitiveKind: 'enum' },
    ...Array.from({ length: 8 }, (_, i) => ({
      receiptId: `noise_${i}`,
      mismatchClass: `one_off_${i}`,
      role: 'instrument',
      overlayTier: 'session',
      sourceFamilyId: `sf:user:n${i}`,
      candidateAxisName: `noiseAxis${i}`,
      primitiveKind: 'edge',
    })),
  ];
  assert.equal(receipts.length, 12);

  // Kill-switch check
  const disabled = mineResidualSchemaProposals({ receipts, lexicon: lex, enableResidualSchemaMiner: false });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.proposals.length, 0);

  // Run via Sleep cycle step
  const engine = createEngine();
  const step = runCoreSleepCycleStep({
    engine,
    lexicon: lex,
    commitPolicy: 'stage-review',
    residualReceipts: receipts,
  });

  const rep = step.residualSchemaMining;
  assert.ok(rep && rep.enabled === true);
  assert.equal(rep.receiptsInspected, 12);
  assert.equal(rep.proposals.length, 1);
  assert.equal(rep.rejectedNoiseCount, 8);

  const prop = rep.proposals[0];
  assert.equal(prop.status, 'proposed');
  assert.equal(prop.shadowBlock, true);
  assert.equal(prop.candidatePrimitiveId, 'measureunit');
  assert.equal(prop.failuresCollapsed, 4);
  assert.ok(prop.compressionGain > 0);
  assert.equal(prop.distinctOriginCount, 4);
  assert.deepEqual(prop.witnessReceiptIds, ['w1', 'w2', 'w3', 'w4']);
  assert.equal(prop.counterexampleCheckPassed, true);

  // Zero auto-mutation of lexicon or Sleep applied count
  assert.equal(JSON.stringify(lex.exportSnapshot()), snapBefore);
  const sleepProp = step.proposals.find((p) => p.id === prop.proposalId);
  assert.equal(sleepProp?.job, 'mine_residual_schemas');
  assert.equal(sleepProp?.detail?.shadowBlock, true);
  assert.equal(sleepProp?.applied, false);

  // Duplicate existing axis suppression (e.g., causes, troponymOf)
  const dupRes = mineResidualSchemaProposals({
    receipts: [
      { receiptId: 'd1', mismatchClass: 'dup', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:1', candidateAxisName: 'causes', primitiveKind: 'edge' },
      { receiptId: 'd2', mismatchClass: 'dup', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:2', candidateAxisName: 'causes', primitiveKind: 'edge' },
      { receiptId: 'd3', mismatchClass: 'dup', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:3', candidateAxisName: 'causes', primitiveKind: 'edge' },
    ],
    lexicon: lex,
  });
  assert.equal(dupRes.proposals.length, 0);
  assert.deepEqual(dupRes.suppressedDuplicates, ['causes']);
});

test('Wave W5 (Parity & Ceilings): LC_ALL=C === tr_TR.UTF-8 byte parity and MCP tools/list ceilings intact', async () => {
  const parityScript = `
    import { CuriosityQueue, mineResidualSchemaProposals } from ${JSON.stringify(coreUrl)};
    const q = new CuriosityQueue();
    q.enqueueBatch([
      { gapId: 'I:a', source: 'tbd_frontier', nodeId: 'n:I', question: 'Q?', downstreamBlastRadius: 5, uncertaintyMilli: 800, probeCostMilli: 100 },
      { gapId: 'i:b', source: 'orphan_zero_receipt', nodeId: 'n:i', question: 'Q2?', downstreamBlastRadius: 1, uncertaintyMilli: 500, probeCostMilli: 100, isDisconnectedComponent: true },
    ]);
    const sel = q.selectTopK({ topK: 2 });
    const mdl = mineResidualSchemaProposals({
      receipts: [
        { receiptId: 'r1', mismatchClass: 'I_ERR', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:1', candidateAxisName: 'axisI', primitiveKind: 'enum' },
        { receiptId: 'r2', mismatchClass: 'I_ERR', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:2', candidateAxisName: 'axisI', primitiveKind: 'enum' },
        { receiptId: 'r3', mismatchClass: 'I_ERR', role: 'agent', overlayTier: 'domain', sourceFamilyId: 'sf:3', candidateAxisName: 'axisI', primitiveKind: 'enum' },
      ],
    });
    process.stdout.write(JSON.stringify({ sel, mdl }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));

  const configs = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of configs) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w5-mcp-ceilings-'));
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
