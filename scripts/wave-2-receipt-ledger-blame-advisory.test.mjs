// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-2-receipt-ledger-blame-advisory.test.mjs | @lang: javascript | @theory: Bounded Receipt Ledger, Safe DAG Blame Walk, Anti-DoS Quarantine & Advisory Round-Trips
// @intent: Verify Wave 2 hardening (RT-06 through RT-11, RT-13, RT-18) including container partitioning, DAG/truncation blame safety, conjunctive MULTI_CAUSE_COMPOSITION, anti-DoS quarantine, opaque cross-envelope stops, interleaved/evicted rollback, <= 0.5 MB resident overhead, read-only advisory round-trips, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const lingPkg = await import(lingUrl);

const {
  CollocationRing,
  DEFAULT_RECEIPT_RING_CAP,
  LexicalReceiptRing,
  MAX_BLAME_WALK_DEPTH,
  MAX_CREDIT_KEY_CHARS,
  ProvisionalQuarantineTracker,
  YggdrasilLexicalGraph,
  LexicalOverlayView,
  appendDerivationStep,
  defaultPermsForBoundaryState,
  deriveWriteBoundarySourceFamilyId,
  sanitizeCreditKey,
  validateDerivationStep,
  walkBlameChain,
} = corePkg;

const {
  ADVISORY_AUTO_SCAR_MAX_FP_MILLI,
  runAdvisoryBragiSagaRoundTrip,
  runAdvisoryCodeCardContractCheck,
} = lingPkg;

function openBnd(clearance = 'public') {
  return {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance,
  };
}

function sealedBnd(clearance = 'author-only') {
  return {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 0,
    kineticPermMilli: 0,
    physicalPermMilli: 0,
    clearance,
  };
}

test('Wave 2 (RT-06): write-boundary provenance IDs and container-partitioned CollocationRing with authorized seam grants and depth cap 4', () => {
  const sfA = deriveWriteBoundarySourceFamilyId({
    actorKind: 'loopback-slm',
    containerId: 'box:alpha',
    modelOrAuthorTag: 'qwen-local',
  });
  const sfB = deriveWriteBoundarySourceFamilyId({
    actorKind: 'loopback-slm',
    containerId: 'box:beta',
    modelOrAuthorTag: 'qwen-local',
  });
  const sfCreator = deriveWriteBoundarySourceFamilyId({
    actorKind: 'creator',
    containerId: 'box:alpha',
    modelOrAuthorTag: 'author-1',
  });
  assert.ok(sfA.startsWith('sf:loopback-slm:'));
  assert.notEqual(sfA, sfB, 'distinct containers must produce distinct sourceFamilyIds');
  assert.notEqual(sfA, sfCreator);

  const ring = new CollocationRing();
  ring.record('box:child', 'iron', 'lantern', 100);
  ring.record('box:parent', 'iron', 'lantern', 250);
  ring.record('box:sibling', 'iron', 'lantern', 999);

  assert.equal(ring.queryContainer('box:child', 'iron', 'lantern'), 100);
  assert.equal(ring.queryContainer('box:parent', 'iron', 'lantern'), 250);

  // Without explicit seam grant, upward aggregation MUST stop at start container.
  const noGrant = ring.queryWithSeamGrants({
    startContainerId: 'box:child',
    ancestorChain: ['box:parent'],
    seamGrants: [],
    observerClearance: 'public',
    termA: 'iron',
    termB: 'lantern',
  });
  assert.equal(noGrant.totalWeightMilli, 100);
  assert.deepEqual(noGrant.visitedContainerIds, ['box:child']);

  // With unauthorized seam grant (author-only), public observer MUST NOT aggregate parent.
  const deniedGrant = ring.queryWithSeamGrants({
    startContainerId: 'box:child',
    ancestorChain: ['box:parent'],
    seamGrants: [
      {
        fromContainerId: 'box:child',
        toContainerId: 'box:parent',
        lcaContainerId: 'box:parent',
        clearance: 'author-only',
      },
    ],
    observerClearance: 'public',
    termA: 'iron',
    termB: 'lantern',
  });
  assert.equal(deniedGrant.totalWeightMilli, 100);

  // With authorized seam grant, aggregates cleanly.
  const okGrant = ring.queryWithSeamGrants({
    startContainerId: 'box:child',
    ancestorChain: ['box:parent'],
    seamGrants: [
      {
        fromContainerId: 'box:child',
        toContainerId: 'box:parent',
        lcaContainerId: 'box:parent',
        clearance: 'public',
      },
    ],
    observerClearance: 'public',
    termA: 'iron',
    termB: 'lantern',
  });
  assert.equal(okGrant.totalWeightMilli, 350);
  assert.deepEqual(okGrant.visitedContainerIds, ['box:child', 'box:parent']);

  // Depth cap 4 enforced across 6 chained containers with grants.
  const chain = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];
  const grants = [];
  for (let i = 0; i < chain.length - 1; i += 1) {
    ring.record(chain[i], 'alpha', 'beta', 10);
    grants.push({
      fromContainerId: chain[i],
      toContainerId: chain[i + 1],
      lcaContainerId: 'c5',
      clearance: 'public',
    });
  }
  ring.record('c5', 'alpha', 'beta', 10);
  const capped = ring.queryWithSeamGrants({
    startContainerId: 'c0',
    ancestorChain: chain.slice(1),
    seamGrants: grants,
    observerClearance: 'public',
    termA: 'alpha',
    termB: 'beta',
  });
  assert.equal(capped.truncatedByDepthCap, true);
  assert.equal(capped.visitedContainerIds.length, 4);
  assert.equal(capped.totalWeightMilli, 40);
});

test('Wave 2 (RT-07): DAG invariant rejects parentStep >= stepId and >16-step walk fails closed with TRACE_TRUNCATED_UNLOCALIZED', () => {
  assert.equal(MAX_BLAME_WALK_DEPTH, 16);
  const trace = [];
  const rootOk = appendDerivationStep(trace, {
    stepId: 0,
    parentStep: null,
    kind: 'root',
    nodeId: 'root:0',
    containerId: 'box:a',
    boundary: openBnd(),
    contractSatisfied: true,
  });
  assert.equal(rootOk.ok, true);

  // Cycle / forward parent rejected at append time.
  const badSelf = validateDerivationStep({
    stepId: 1,
    parentStep: 1,
    kind: 'leaf',
    nodeId: 'n:1',
    containerId: 'box:a',
    contractSatisfied: false,
  });
  assert.equal(badSelf.ok, false);
  assert.equal(badSelf.code, 'INVALID_STEP_DAG');

  const badForward = appendDerivationStep(trace, {
    stepId: 1,
    parentStep: 2,
    kind: 'leaf',
    nodeId: 'n:1',
    containerId: 'box:a',
    contractSatisfied: false,
  });
  assert.equal(badForward.ok, false);
  assert.equal(badForward.code, 'INVALID_STEP_DAG');
  assert.equal(trace.length, 1);

  // Valid 20-step chain exceeding depth cap 16 must fail closed with zero scars.
  const longTrace = [];
  for (let i = 0; i < 20; i += 1) {
    appendDerivationStep(longTrace, {
      stepId: i,
      parentStep: i === 0 ? null : i - 1,
      kind: i === 0 ? 'root' : 'leaf',
      nodeId: `node:${i}`,
      containerId: 'box:long',
      boundary: openBnd(),
      contractSatisfied: true,
    });
  }
  const truncated = walkBlameChain(longTrace, 19, { observerClearance: 'public' });
  assert.deepEqual(truncated, {
    outcome: 'TRACE_TRUNCATED_UNLOCALIZED',
    blamedNodeId: null,
    compositionEdgeId: null,
    scarDelta: 0,
  });
});

test('Wave 2 (RT-08): conjunctive composition failure emits MULTI_CAUSE_COMPOSITION with zero scars on valid child leaves', () => {
  const trace = [];
  appendDerivationStep(trace, {
    stepId: 0,
    parentStep: null,
    kind: 'root',
    nodeId: 'root:comp',
    containerId: 'box:c',
    boundary: openBnd(),
    contractSatisfied: true,
  });
  appendDerivationStep(trace, {
    stepId: 1,
    parentStep: 0,
    kind: 'leaf',
    nodeId: 'leaf:left',
    containerId: 'box:c',
    boundary: openBnd(),
    contractSatisfied: true,
  });
  appendDerivationStep(trace, {
    stepId: 2,
    parentStep: 0,
    kind: 'leaf',
    nodeId: 'leaf:right',
    containerId: 'box:c',
    boundary: openBnd(),
    contractSatisfied: true,
  });
  appendDerivationStep(trace, {
    stepId: 3,
    parentStep: 0,
    childStepIds: [1, 2],
    kind: 'composition',
    nodeId: 'comp:pair',
    compositionEdgeId: 'edge:pair_arity',
    containerId: 'box:c',
    boundary: openBnd(),
    contractSatisfied: false,
  });

  const out = walkBlameChain(trace, 3, { observerClearance: 'public' });
  assert.deepEqual(out, {
    outcome: 'MULTI_CAUSE_COMPOSITION',
    blamedNodeId: null,
    compositionEdgeId: 'edge:pair_arity',
    scarDelta: 0,
  });

  // Single failing leaf still localizes properly.
  const leafTrace = [
    ...trace.slice(0, 1),
    {
      stepId: 4,
      parentStep: 0,
      kind: 'leaf',
      nodeId: 'leaf:broken',
      containerId: 'box:c',
      boundary: openBnd(),
      contractSatisfied: false,
    },
  ];
  assert.deepEqual(walkBlameChain(leafTrace, 4), {
    outcome: 'LOCALIZED_LEAF_VIOLATION',
    blamedNodeId: 'leaf:broken',
    compositionEdgeId: null,
    scarDelta: 1,
  });
});

test('Wave 2 (RT-09): anti-DoS quarantine requires distinctOriginCount >= 2 and isolates session-tier scars', () => {
  const tracker = new ProvisionalQuarantineTracker({ minDistinctOrigins: 2, minScarCount: 2 });

  // 10 failures from the exact same origin must NOT quarantine a shared provisional node.
  for (let i = 0; i < 10; i += 1) {
    const st = tracker.recordFailure({
      nodeId: 'prov:widget',
      actorKind: 'loopback-slm',
      containerId: 'sess:one',
      modelOrAuthorTag: 'slm-a',
      tier: 'shared-provisional',
    });
    assert.equal(st.distinctOriginCount, 1);
    assert.equal(st.quarantined, false);
  }
  assert.equal(tracker.getStatus('prov:widget').scarCount, 10);

  // Session-tier scars MUST NOT affect shared provisional quarantine state.
  tracker.recordFailure({
    nodeId: 'prov:session_only',
    actorKind: 'loopback-slm',
    containerId: 'sess:two',
    modelOrAuthorTag: 'slm-b',
    tier: 'session',
  });
  const sessOnlyStatus = tracker.getStatus('prov:session_only', 'sess:two');
  assert.equal(sessOnlyStatus.sessionScarCount, 1);
  assert.equal(sessOnlyStatus.scarCount, 0);
  assert.equal(sessOnlyStatus.quarantined, false);

  // A failure from a 2nd distinct origin triggers quarantine.
  const secondOrigin = tracker.recordFailure({
    nodeId: 'prov:widget',
    actorKind: 'loopback-slm',
    containerId: 'sess:two',
    modelOrAuthorTag: 'slm-b',
    tier: 'shared-provisional',
  });
  assert.equal(secondOrigin.distinctOriginCount, 2);
  assert.equal(secondOrigin.quarantined, true);
  assert.deepEqual(tracker.listQuarantinedNodeIds(), ['prov:widget']);
});

test('Wave 2 (RT-10): opaque UNLOCALIZED_EXTERNAL_BOUNDARY is byte-identical across root and sealed parent', () => {
  const rootTrace = [
    {
      stepId: 0,
      parentStep: null,
      kind: 'root',
      nodeId: 'root:pub',
      containerId: 'box:pub',
      boundary: openBnd(),
      contractSatisfied: true,
    },
    {
      stepId: 1,
      parentStep: 0,
      kind: 'leaf',
      nodeId: 'leaf:ok',
      containerId: 'box:pub',
      boundary: openBnd(),
      contractSatisfied: true,
    },
  ];
  const sealedTrace = [
    {
      stepId: 0,
      parentStep: null,
      kind: 'leaf',
      nodeId: 'SECRET_UPSTREAM_NODE',
      containerId: 'box:sealed_vault',
      boundary: sealedBnd('author-only'),
      contractSatisfied: false,
    },
    {
      stepId: 1,
      parentStep: 0,
      kind: 'leaf',
      nodeId: 'leaf:ok',
      containerId: 'box:pub',
      boundary: openBnd(),
      contractSatisfied: true,
    },
  ];

  const pubAudit = [];
  const resRoot = walkBlameChain(rootTrace, 1, {
    observerClearance: 'public',
    auditSink: (d) => pubAudit.push(d),
  });
  const resSealed = walkBlameChain(sealedTrace, 1, {
    observerClearance: 'public',
    auditSink: (d) => pubAudit.push(d),
  });
  assert.equal(JSON.stringify(resRoot), JSON.stringify(resSealed));
  assert.equal(resRoot.outcome, 'UNLOCALIZED_EXTERNAL_BOUNDARY');
  assert.equal(pubAudit.length, 0, 'public observer must receive zero seam audit diagnostics');

  // Out-of-band author-only audit channel receives granular SEALED_BOUNDARY diagnostic while public return stays opaque.
  const authorAudit = [];
  const resWithAudit = walkBlameChain(sealedTrace, 1, {
    observerClearance: 'public',
    auditClearance: 'author-only',
    auditSink: (d) => authorAudit.push(d),
  });
  assert.equal(JSON.stringify(resWithAudit), JSON.stringify(resRoot));
  assert.equal(authorAudit.length, 1);
  assert.equal(authorAudit[0].containerId, 'box:sealed_vault');
  assert.equal(authorAudit[0].reason, 'SEALED_BOUNDARY');
});

test('Wave 2 (RT-11): interleaved rollback preserves R-2 via recompute, supports lifo-only blocking, and returns RECEIPT_EVICTED on evicted entries', () => {
  const ring = new LexicalReceiptRing({ maxSlots: DEFAULT_RECEIPT_RING_CAP });
  const r1 = ring.append({
    nodeId: 'syn:lantern',
    containerId: 'box:a',
    actorKind: 'user',
    modelOrAuthorTag: 'u1',
    deltaMilli: 50,
    kind: 'weight',
  });
  const r2 = ring.append({
    nodeId: 'syn:lantern',
    containerId: 'box:a',
    actorKind: 'user',
    modelOrAuthorTag: 'u1',
    deltaMilli: 50,
    kind: 'weight',
  });
  assert.equal(ring.getNodeWeightMilli('box:a', 'syn:lantern', 100), 200);

  // lifo-only blocks rolling back r1 while newer r2 is active.
  const blocked = ring.rollbackReceiptDelta(r1.receiptId, { policy: 'lifo-only', initialBaselineMilli: 100 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'NON_LIFO_ROLLBACK_BLOCKED');
  assert.equal(blocked.newWeightMilli, 200);

  // Recompute rolls back r1 cleanly while keeping r2 intact (100 + 50 = 150).
  const rolled = ring.rollbackReceiptDelta(r1.receiptId, { policy: 'recompute', initialBaselineMilli: 100 });
  assert.equal(rolled.ok, true);
  assert.equal(rolled.newWeightMilli, 150);
  assert.equal(ring.getNodeWeightMilli('box:a', 'syn:lantern', 100), 150);

  // Saturate beyond 256 slots to evict r2 and verify RECEIPT_EVICTED + sealed baseline compaction.
  for (let i = 0; i < DEFAULT_RECEIPT_RING_CAP + 5; i += 1) {
    ring.append({
      nodeId: `syn:filler_${i}`,
      containerId: 'box:a',
      actorKind: 'system',
      modelOrAuthorTag: 'sys',
      deltaMilli: 1,
      kind: 'reward',
    });
  }
  assert.equal(ring.size, DEFAULT_RECEIPT_RING_CAP);
  const evictedRes = ring.rollbackReceiptDelta(r2.receiptId, { initialBaselineMilli: 100 });
  assert.equal(evictedRes.ok, false);
  assert.equal(evictedRes.code, 'RECEIPT_EVICTED');
  // r2 (+50) remains compacted inside sealed baseline even after eviction.
  assert.equal(ring.getNodeWeightMilli('box:a', 'syn:lantern', 100), 150);
});

test('Wave 2 (RT-13): saturated 256-slot receipt ring, 512-slot collocation ring, and 64-step trace stay <= 0.5 MB', () => {
  assert.equal(sanitizeCreditKey('x'.repeat(200)).length, MAX_CREDIT_KEY_CHARS);
  const oversizedStep = validateDerivationStep({
    stepId: 0,
    parentStep: null,
    kind: 'root',
    nodeId: 'n'.repeat(80),
    containerId: 'box:mem',
    contractSatisfied: true,
  });
  assert.equal(oversizedStep.ok, false);
  assert.equal(oversizedStep.code, 'INVALID_STEP_KEY');

  const receiptRing = new LexicalReceiptRing({ maxSlots: 256 });
  const collocationRing = new CollocationRing({ maxGlobalSlots: 512 });
  const trace = [];
  for (let i = 0; i < 256; i += 1) {
    receiptRing.append({
      nodeId: `node:${i}`,
      containerId: `box:${i % 8}`,
      actorKind: 'system',
      modelOrAuthorTag: 'bench',
      deltaMilli: 10,
      kind: 'weight',
    });
  }
  for (let i = 0; i < 512; i += 1) {
    collocationRing.record(`box:${i % 8}`, `t${i}`, `u${i}`, 5);
  }
  for (let i = 0; i < 64; i += 1) {
    appendDerivationStep(trace, {
      stepId: i,
      parentStep: i === 0 ? null : i - 1,
      kind: i === 0 ? 'root' : 'leaf',
      nodeId: `node:${i}`,
      containerId: `box:${i % 8}`,
      contractSatisfied: true,
    });
  }
  const serializedBytes = Buffer.byteLength(
    JSON.stringify({
      receipts: Array.from({ length: 8 }, (_, k) => receiptRing.getContainerReceipts(`box:${k}`)),
      trace,
    }),
    'utf8',
  );
  assert.ok(
    serializedBytes <= 512 * 1024,
    `expected serialized ring+trace footprint <= 0.5 MB (524288 B), got ${serializedBytes} B`,
  );
});

test('Wave 2 (RT-18): read-only advisory round-trip applies zero scars and dual-locale byte parity holds', () => {
  assert.equal(ADVISORY_AUTO_SCAR_MAX_FP_MILLI, 50);
  const base = new YggdrasilLexicalGraph();
  const view = new LexicalOverlayView(base, {
    observerClearance: 'public',
    containerId: 'box:adv',
    boundary: openBnd(),
  });
  const sizeBefore = view.size;
  const rt = runAdvisoryBragiSagaRoundTrip({
    focusTitle: 'lantern',
    targetSig: 'ITM',
    promptText: 'The lantern stands beside the dark harbor dock.',
    seed: 'wave2-rt18',
    lexicon: view,
  });
  assert.equal(rt.mode, 'read-only-advisory');
  assert.equal(rt.autoScarringEnabled, false);
  assert.equal(rt.scarsApplied, 0);
  assert.equal(rt.demotionsApplied, 0);
  assert.equal(rt.requiresHumanApprovalForVerified, true);
  assert.equal(view.size, sizeBefore);

  // Slim TEC card contract check binds strictly to typed fields (ignoring empty content)
  const slimCard = {
    id: 'ODIN-TEC-DEMO',
    nuid: 'ODIN-TEC-DEMO',
    title: 'demoFn',
    type: 'TEC',
    sig: 'TEC',
    tags: ['ast-ear'],
    content: '',
    fields: {
      symbol_name: 'demoFn',
      symbol_kind: 'function',
      members_preview: 'alpha, beta',
      calls_preview: 'validateInput, commitRecord',
    },
    version: 1,
  };
  const okCheck = runAdvisoryCodeCardContractCheck({
    card: slimCard,
    expectedMembers: ['alpha'],
    expectedCalls: ['validateInput'],
  });
  assert.equal(okCheck.ok, true);
  assert.equal(okCheck.scarsApplied, 0);
  const missCheck = runAdvisoryCodeCardContractCheck({
    card: slimCard,
    expectedMembers: ['missingMember'],
  });
  assert.equal(missCheck.ok, false);
  assert.deepEqual(missCheck.missingMembers, ['missingMember']);
  assert.equal(missCheck.scarsApplied, 0);

  // Dual-locale byte parity across Wave 2 primitives
  const parityScript = `
    import { LexicalReceiptRing, ProvisionalQuarantineTracker, YggdrasilLexicalGraph, walkBlameChain } from ${JSON.stringify(coreUrl)};
    import { runAdvisoryBragiSagaRoundTrip } from ${JSON.stringify(lingUrl)};
    const r = new LexicalReceiptRing();
    const a = r.append({ nodeId: 'InitItem', containerId: 'BoxI', actorKind: 'user', modelOrAuthorTag: 'U', deltaMilli: 25, kind: 'weight' });
    const q = new ProvisionalQuarantineTracker();
    const qs = q.recordFailure({ nodeId: 'InitItem', actorKind: 'loopback-slm', containerId: 'BoxI', modelOrAuthorTag: 'M', tier: 'shared-provisional' });
    const bw = walkBlameChain([{ stepId: 0, parentStep: null, kind: 'root', nodeId: 'R', containerId: 'BoxI', contractSatisfied: true }], 0);
    const lex = new YggdrasilLexicalGraph();
    const adv = runAdvisoryBragiSagaRoundTrip({ focusTitle: 'lantern', targetSig: 'ITM', promptText: 'Iron lantern beside harbor.', seed: 'loc', lexicon: lex });
    process.stdout.write(JSON.stringify({ a, qs, bw, adv }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
});
