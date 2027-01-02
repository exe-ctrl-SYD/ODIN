// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-w4-sim-and-dialectical-fork.test.mjs | @lang: javascript | @theory: Checkpointed Counterfactual Rollouts & Clearance-Safe DialecticalForks
// @intent: Verify Wave W4 (White-Team Doc 3 Leaps 1 & 4): 5-frame FactArena rollout with byte-identical rollback & <= 64 KB footprint, FactArenaFullError fail-closed trap, bounded MCTS multi-hop rollout + topography ordering, two-clearance DialecticalFork non-interference (zero averaged scores, maxOpenForks=8 cap, kill-switch, superseded archive), dual-locale byte parity, and MCP tools/list ceilings.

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
  DEFAULT_COUNTERFACTUAL_MAX_ROLLOUTS,
  DEFAULT_COUNTERFACTUAL_MAX_STEPS,
  DEFAULT_MAX_OPEN_FORKS_PER_CONTAINER,
  FactArena,
  FactArenaFullError,
  FactKind,
  YggdrasilLexicalGraph,
  buildDialecticalForksForContradictions,
  computeFactArenaDigestHex,
  defaultPermsForBoundaryState,
  resolveDialecticalFork,
  runBoundedCounterfactualMctsRollout,
  runCounterfactualFrameRollout,
} = corePkg;

const {
  createHeadlessOdinSession,
  createOdinMcpServer,
  orderCandidateIdsByEpistemicTopography,
} = mcpPkg;

function openBnd(clearance = 'public') {
  return { state: 'open', ...defaultPermsForBoundaryState('open'), clearance };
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

function makeConflict(idx, overrides = {}) {
  return {
    noteId: `conflict:cA${idx}:cB${idx}`,
    verdict: 'CONFLICT',
    kind: 'between_voices',
    underlyingKind: 'direct_polarity',
    attribution: 'asserted',
    timeRelation: 'overlapping',
    subject: `subject_${idx}`,
    slot: 'state',
    slotFamily: 'status',
    claimAId: `cA${idx}`,
    claimBId: `cB${idx}`,
    passageAId: `pA${idx}`,
    passageBId: `pB${idx}`,
    voiceA: 'witness_alpha',
    voiceB: 'witness_beta',
    quoteA: `Subject ${idx} is active.`,
    quoteB: `Subject ${idx} is not active.`,
    derivedPolarityA: 'yes',
    derivedPolarityB: 'no',
    voices: ['witness_alpha', 'witness_beta'],
    distinctVoiceCount: 2,
    summary: `Conflict ${idx}`,
    reason: 'direct_polarity',
    staged: true,
    canonWrite: false,
    ...overrides,
  };
}

test('Wave W4 (Leap 1): 5-frame rollout fixture, unknown_tbd, byte-identical FactArena rollback, and <= 64 KB footprint', () => {
  const arena = new FactArena({ capacity: 128 });
  const e = arena.symbols.internEntity('node:reactor');
  const kPower = arena.symbols.internKey('power_milli');
  const kGate = arena.symbols.internKey('gate_open');
  const kTemp = arena.symbols.internKey('temp_milli');
  const kMystery = arena.symbols.internKey('mystery_milli');

  arena.setFact(e, kPower, FactKind.MILLI, 800);
  arena.setFact(e, kGate, FactKind.BOOL, 1);
  arena.setFact(e, kTemp, FactKind.MILLI, 300);

  const beforeDigest = computeFactArenaDigestHex(arena, [e]);
  const invariants = [
    { ruleId: 'temp_ceiling', entityId: e, keyId: kTemp, op: 'lte', valueMilli: 1000 },
    { ruleId: 'power_floor', entityId: e, keyId: kPower, op: 'gte', valueMilli: 0 },
  ];

  // Frame 1: valid
  const rValid = runCounterfactualFrameRollout({
    arena,
    invariants,
    steps: [{
      stepId: 's1_valid',
      preconditions: [{ ruleId: 'gate_req', entityId: e, keyId: kGate, op: 'eq', valueMilli: 1000 }],
      effects: [{ entityId: e, keyId: kTemp, kind: FactKind.MILLI, value: 650 }],
    }],
  });
  assert.equal(rValid.outcome, 'consistent');
  assert.equal(rValid.rollbackVerified, true);
  assert.equal(rValid.afterDigest, beforeDigest);

  // Frame 2 & 3: precondition fails
  const rPre1 = runCounterfactualFrameRollout({
    arena,
    invariants,
    steps: [{
      stepId: 's2_pre_fail_power',
      preconditions: [{ ruleId: 'min_power_950', entityId: e, keyId: kPower, op: 'gte', valueMilli: 950 }],
      effects: [{ entityId: e, keyId: kTemp, kind: FactKind.MILLI, value: 400 }],
    }],
  });
  assert.equal(rPre1.outcome, 'violates_invariant');
  assert.equal(rPre1.failingStepId, 's2_pre_fail_power');
  assert.equal(rPre1.failedRuleId, 'min_power_950');
  assert.equal(rPre1.rollbackVerified, true);

  const rPre2 = runCounterfactualFrameRollout({
    arena,
    invariants,
    steps: [{
      stepId: 's3_pre_fail_gate',
      preconditions: [{ ruleId: 'gate_closed', entityId: e, keyId: kGate, op: 'eq', valueMilli: 0 }],
      effects: [],
    }],
  });
  assert.equal(rPre2.outcome, 'violates_invariant');
  assert.equal(rPre2.failingStepId, 's3_pre_fail_gate');
  assert.equal(rPre2.rollbackVerified, true);

  // Frame 4 & 5: effect/invariant fails
  const rInv1 = runCounterfactualFrameRollout({
    arena,
    invariants,
    steps: [{
      stepId: 's4_inv_temp',
      effects: [{ entityId: e, keyId: kTemp, kind: FactKind.MILLI, value: 1200 }],
    }],
  });
  assert.equal(rInv1.outcome, 'violates_invariant');
  assert.equal(rInv1.failedRuleId, 'temp_ceiling');
  assert.equal(rInv1.rollbackVerified, true);

  const rInv2 = runCounterfactualFrameRollout({
    arena,
    invariants,
    steps: [{
      stepId: 's5_inv_power',
      effects: [{ entityId: e, keyId: kPower, kind: FactKind.MILLI, value: -50 }],
    }],
  });
  assert.equal(rInv2.outcome, 'violates_invariant');
  assert.equal(rInv2.failedRuleId, 'power_floor');
  assert.equal(rInv2.rollbackVerified, true);

  // Unmodeled side effect / TBD sentinel must return unknown_tbd (never fake consistent)
  const rUnmodeled = runCounterfactualFrameRollout({
    arena,
    steps: [{ stepId: 's_unmodeled', effects: [], unmodeledSideEffect: true }],
  });
  assert.equal(rUnmodeled.outcome, 'unknown_tbd');
  assert.equal(rUnmodeled.rollbackVerified, true);

  const rTbd = runCounterfactualFrameRollout({
    arena,
    steps: [{
      stepId: 's_tbd',
      preconditions: [{ ruleId: 'needs_mystery', entityId: e, keyId: kMystery, op: 'eq', valueMilli: 1 }],
      effects: [],
    }],
  });
  assert.equal(rTbd.outcome, 'unknown_tbd');
  assert.equal(rTbd.rollbackVerified, true);

  // Confirm serialized rollout footprint stays far below 64 KB
  const bytes = Buffer.byteLength(JSON.stringify([rValid, rPre1, rPre2, rInv1, rInv2, rUnmodeled, rTbd]), 'utf8');
  assert.ok(bytes <= 64 * 1024, `expected rollout footprint <= 64 KB, got ${bytes} B`);
  assert.equal(computeFactArenaDigestHex(arena, [e]), beforeDigest);
});

test('Wave W4 (Leap 1): FactArenaFullError fails closed and bounded MCTS honors caps + topography ordering', () => {
  const arena = new FactArena({ capacity: 64 });
  const e = arena.symbols.internEntity('node:cap');
  const k = arena.symbols.internKey('val');
  arena.setFact(e, k, FactKind.MILLI, 100);
  const origSetFact = arena.setFact.bind(arena);
  arena.setFact = () => {
    throw new FactArenaFullError(64, 64);
  };
  const trapped = runCounterfactualFrameRollout({
    arena,
    steps: [{ stepId: 'overflow', effects: [{ entityId: e, keyId: k, kind: FactKind.MILLI, value: 200 }] }],
  });
  arena.setFact = origSetFact;
  assert.equal(trapped.outcome, 'violates_invariant');
  assert.equal(trapped.arenaFullFailedClosed, true);
  assert.equal(trapped.failedRuleId, 'FACT_ARENA_FULL');
  assert.equal(trapped.rollbackVerified, true);

  // Topography ordering + bounded MCTS
  assert.equal(DEFAULT_COUNTERFACTUAL_MAX_STEPS, 16);
  assert.equal(DEFAULT_COUNTERFACTUAL_MAX_ROLLOUTS, 8);
  const ordered = orderCandidateIdsByEpistemicTopography(
    {
      rainShadowedCards: [{ nuid: 'shadow_b', title: 'B', certaintyMilli: 100 }],
      erosionBasins: [{ nuid: 'basin_a', title: 'A' }],
    },
    ['plain_c', 'basin_a', 'shadow_b'],
  );
  assert.deepEqual(ordered, ['shadow_b', 'basin_a', 'plain_c']);

  const mctsRes = runBoundedCounterfactualMctsRollout({
    arena,
    entityId: e,
    actions: [
      { id: 'act_raise', label: 'Raise', preconditions: [], effects: [{ key: 'val', op: 'set', value: 1 }], cost: 1 },
    ],
    goal: { id: 'g1', desiredFacts: [{ key: 'val', op: 'eq', value: 1 }] },
    leverageOrderIds: ordered,
    maxSteps: 99,
    maxRollouts: 99,
    seed: 7,
  });
  assert.equal(mctsRes.rollbackVerified, true);
  assert.ok(mctsRes.search.iterationsRun <= 8);
});

test('Wave W4 (Leap 4): DialecticalFork clearance non-interference, maxOpenForks cap, kill-switch, and resolution archive', () => {
  assert.equal(DEFAULT_MAX_OPEN_FORKS_PER_CONTAINER, 8);
  const baseLex = new YggdrasilLexicalGraph();
  const baseSize = baseLex.size;

  const publicConflict = makeConflict(0);
  const secretConflict = makeConflict(1);

  const pubBefore = buildDialecticalForksForContradictions({
    conflicts: [publicConflict],
    baseLexicon: baseLex,
    containerId: 'box:shared',
    observerClearance: 'public',
    branchMetaByClaimId: {
      cA0: { containerId: 'box:shared', boundary: openBnd('public'), actorKind: 'user', modelOrAuthorTag: 'w1' },
      cB0: { containerId: 'box:shared', boundary: openBnd('public'), actorKind: 'user', modelOrAuthorTag: 'w2' },
    },
  });

  const pubAfterSecretAdded = buildDialecticalForksForContradictions({
    conflicts: [publicConflict, secretConflict],
    baseLexicon: baseLex,
    containerId: 'box:shared',
    observerClearance: 'public',
    branchMetaByClaimId: {
      cA0: { containerId: 'box:shared', boundary: openBnd('public'), actorKind: 'user', modelOrAuthorTag: 'w1' },
      cB0: { containerId: 'box:shared', boundary: openBnd('public'), actorKind: 'user', modelOrAuthorTag: 'w2' },
      cA1: { containerId: 'box:secret', boundary: sealedBnd('author-only'), actorKind: 'creator', modelOrAuthorTag: 'author' },
      cB1: { containerId: 'box:secret', boundary: sealedBnd('author-only'), actorKind: 'creator', modelOrAuthorTag: 'author' },
    },
  });

  assert.equal(pubAfterSecretAdded.forks.length, 1);
  assert.equal(
    pubAfterSecretAdded.visibilityDigest,
    pubBefore.visibilityDigest,
    'public observer hash MUST stay byte-identical when author-only branch is added/mutated',
  );

  // Author-only observer sees both forks intact with isolated overlays and zero averaged scores
  const authorView = buildDialecticalForksForContradictions({
    conflicts: [publicConflict, secretConflict],
    baseLexicon: baseLex,
    containerId: 'box:shared',
    observerClearance: 'author-only',
    branchMetaByClaimId: {
      cA0: { containerId: 'box:shared', boundary: openBnd('public') },
      cB0: { containerId: 'box:shared', boundary: openBnd('public') },
      cA1: {
        containerId: 'box:secret',
        boundary: sealedBnd('author-only'),
        synsets: [{
          id: 'branch_a_term.n.01', lemma: 'branch_a_term', pos: 'NOUN', gloss: 'Only on branch A.',
          sig: 'LOR', hypernymId: 'entity.n.01', hyponymIds: [], meronymPartIds: [], holonymIds: [],
          synonyms: [], antonyms: [], inflections: [], tags: [], contextCueTags: [],
          status: 'provisional', provenance: 'fork:A',
        }],
      },
      cB1: { containerId: 'box:secret', boundary: sealedBnd('author-only') },
    },
  });
  assert.equal(authorView.forks.length, 2);
  const secretFork = authorView.forks.find((f) => f.branchA.claimId === 'cA1');
  assert.ok(secretFork);
  assert.ok(secretFork.branchA.overlay.getSynset('branch_a_term.n.01'));
  assert.equal(secretFork.branchB.overlay.getSynset('branch_a_term.n.01'), undefined);
  assert.equal(baseLex.size, baseSize, 'base lexicon must remain immutable');
  assert.equal('averagedScore' in secretFork, false);

  // Cap at 8 open forks per container + kill-switch at 0
  const twelve = Array.from({ length: 12 }, (_, i) => makeConflict(i + 10));
  const capped = buildDialecticalForksForContradictions({ conflicts: twelve, baseLexicon: baseLex });
  assert.equal(capped.forks.length, 8);
  assert.equal(capped.skippedByCapCount, 4);

  const disabled = buildDialecticalForksForContradictions({ conflicts: twelve, baseLexicon: baseLex, maxOpenForks: 0 });
  assert.equal(disabled.forks.length, 0);

  // Resolution requires receipt or human ruling and archives loser as superseded
  const unbacked = resolveDialecticalFork(secretFork, { winningBranchId: secretFork.branchA.branchId });
  assert.equal(unbacked.ok, false);
  const resolved = resolveDialecticalFork(secretFork, {
    winningBranchId: secretFork.branchA.branchId,
    evidenceReceiptId: 'rcpt-42',
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.fork.branchA.status, 'resolved');
  assert.equal(resolved.fork.branchB.status, 'superseded');
});

test('Wave W4 (Parity & Ceilings): LC_ALL=C === tr_TR.UTF-8 byte parity and MCP tools/list ceilings intact', async () => {
  const parityScript = `
    import { FactArena, FactKind, YggdrasilLexicalGraph, buildDialecticalForksForContradictions, runCounterfactualFrameRollout } from ${JSON.stringify(coreUrl)};
    const arena = new FactArena({ capacity: 64 });
    const e = arena.symbols.internEntity('e:I');
    const k = arena.symbols.internKey('k:I');
    arena.setFact(e, k, FactKind.MILLI, 500);
    const sim = runCounterfactualFrameRollout({ arena, steps: [{ stepId: 's1', effects: [{ entityId: e, keyId: k, kind: FactKind.MILLI, value: 900 }] }], invariants: [{ ruleId: 'r1', entityId: e, keyId: k, op: 'lte', valueMilli: 700 }] });
    const forks = buildDialecticalForksForContradictions({
      baseLexicon: new YggdrasilLexicalGraph(),
      conflicts: [{ noteId: 'c:1', verdict: 'CONFLICT', kind: 'between_voices', underlyingKind: 'direct_polarity', attribution: 'asserted', timeRelation: 'overlapping', subject: 'Item', slot: 's', slotFamily: 's', claimAId: 'a', claimBId: 'b', passageAId: 'pa', passageBId: 'pb', voiceA: 'vA', voiceB: 'vB', quoteA: 'yes', quoteB: 'no', derivedPolarityA: 'yes', derivedPolarityB: 'no', voices: ['vA', 'vB'], distinctVoiceCount: 2, summary: 'sum', reason: 'direct_polarity', staged: true, canonWrite: false }],
    });
    process.stdout.write(JSON.stringify({ sim, digest: forks.visibilityDigest, forkCount: forks.forks.length }));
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
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w4-mcp-ceilings-'));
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
