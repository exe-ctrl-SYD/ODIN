import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionRegistry,
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  KLEENE_FALSE,
  KLEENE_TRUE,
  KLEENE_UNKNOWN,
  TBD_SENTINEL,
  compileLoreScriptProgram,
  createEngine,
  detectPromiseBookTampering,
  evaluateLorePromise,
  evaluateRuleset,
  kleenePromiseAnd,
  kleenePromiseNot,
  kleenePromiseOr,
  parseAndEvaluateInteger,
  parseLoreScript,
  validateProposalEvent,
  validateWeightChangeEvent,
  verifyLoreScriptPromises,
} from '../packages/core/dist/index.js';
import { deploySubAgent, validateSwarmBoundaryInvariants } from '../packages/swarm/dist/index.js';

test('5.1 isqrt formula helper computes integer roots, propagates [TBD], and rejects negative inputs cleanly', () => {
  const src = `---
lorescript: "5.0"
---
$A = [900]
$B = [1000000]
$T = [TBD]
$RootA = { isqrt($A) }
$RootB = { isqrt($B) }
$RootT = { isqrt($T) }
`;
  const tokens = parseLoreScript(src);
  const res = evaluateRuleset(tokens, { versionMode: '5.0' });
  assert.equal(res.errors.length, 0);
  assert.equal(res.bindings.RootA, 30);
  assert.equal(res.bindings.RootB, 1000);
  assert.equal(res.bindings.RootT, TBD_SENTINEL);

  assert.equal(parseAndEvaluateInteger('isqrt(900)', {}), 30);
  assert.equal(parseAndEvaluateInteger('isqrt(1000000)', {}), 1000);
  assert.equal(parseAndEvaluateInteger('isqrt(x)', { x: TBD_SENTINEL }), TBD_SENTINEL);

  const negRuleset = evaluateRuleset(
    parseLoreScript('---\nlorescript: "5.0"\n---\n$Bad = { isqrt(-4) }\n'),
    { versionMode: '5.0' },
  );
  assert.ok(negRuleset.errors.length > 0);
  assert.throws(() => parseAndEvaluateInteger('isqrt(-4)', {}));
});

test('5.2 Kleene 3-valued logic and evaluateLorePromise preserve UNKNOWN across [TBD] values', () => {
  assert.equal(kleenePromiseAnd(KLEENE_TRUE, KLEENE_UNKNOWN), KLEENE_UNKNOWN);
  assert.equal(kleenePromiseAnd(KLEENE_FALSE, KLEENE_UNKNOWN), KLEENE_FALSE);
  assert.equal(kleenePromiseOr(KLEENE_TRUE, KLEENE_UNKNOWN), KLEENE_TRUE);
  assert.equal(kleenePromiseOr(KLEENE_FALSE, KLEENE_UNKNOWN), KLEENE_UNKNOWN);
  assert.equal(kleenePromiseNot(KLEENE_UNKNOWN), KLEENE_UNKNOWN);

  const bindings = { share: 250, budget: '[TBD]', safe: true };
  assert.equal(evaluateLorePromise({ key: 'share', op: 'lte', target: 300 }, bindings), KLEENE_TRUE);
  assert.equal(evaluateLorePromise({ key: 'budget', op: 'gte', target: 1 }, bindings), KLEENE_UNKNOWN);
  assert.equal(evaluateLorePromise({ key: 'share', op: 'gt', target: 300 }, bindings), KLEENE_FALSE);
});

test('5.3 ImmutablePromiseBook is frozen and rejects tampering, card NUIDs, >10 step, and soft verifiers', () => {
  assert.equal(Object.isFrozen(DEFAULT_IMMUTABLE_PROMISE_BOOK), true);

  for (const badDraft of [
    '$MaxWantShare = [900]',
    '$ProposalBudget = [99]',
    'promise_checker = disabled',
    'weightMilli = 999',
  ]) {
    const check = detectPromiseBookTampering(badDraft);
    assert.equal(check.tampered, true, `expected tamper rejection for ${badDraft}`);
    const prog = compileLoreScriptProgram(`---\nlorescript: "5.0"\n---\n${badDraft}\n`);
    assert.equal(prog.ok, false);
  }

  const goodWeight = validateWeightChangeEvent({
    id: 'wc_1',
    conceptKey: 'rumor',
    synsetId: 'SYN-RUMOR',
    deltaMilli: 10,
    previousOffsetMilli: 0,
    newOffsetMilli: 10,
    hardVerifier: 'sealed_key',
    verifierRef: 'kitB:day6',
    snapshotId: 'snap_1',
    sleepStep: 1,
    mutatesCanon: false,
    mutatesWeightMilli: false,
  });
  assert.equal(goodWeight.ok, true);

  assert.equal(
    validateWeightChangeEvent({
      id: 'wc_card',
      conceptKey: 'ODIN-PER-GROCER-FE-SYD',
      deltaMilli: 5,
      previousOffsetMilli: 0,
      newOffsetMilli: 5,
      hardVerifier: 'sealed_key',
      verifierRef: 'kitB',
      snapshotId: 'snap_1',
      sleepStep: 1,
    }).ok,
    false,
  );
  assert.equal(
    validateWeightChangeEvent({
      id: 'wc_step',
      conceptKey: 'rumor',
      deltaMilli: 25,
      previousOffsetMilli: 0,
      newOffsetMilli: 25,
      hardVerifier: 'citation_check',
      verifierRef: 'cit_1',
      snapshotId: 'snap_1',
      sleepStep: 1,
    }).ok,
    false,
  );
  assert.equal(
    validateWeightChangeEvent({
      id: 'wc_soft',
      conceptKey: 'rumor',
      deltaMilli: 5,
      previousOffsetMilli: 0,
      newOffsetMilli: 5,
      hardVerifier: 'freya_rubric',
      verifierRef: 'score_1',
      snapshotId: 'snap_1',
      sleepStep: 1,
    }).ok,
    false,
  );
  assert.equal(
    validateProposalEvent({
      id: 'p_bad',
      wantId: 'w1',
      traceRef: 't1',
      sandboxId: 'sb1',
      attentionShareMilli: 450,
      overlayVersion: 1,
      approvalState: 'pending',
      hardVerifier: 'sealed_key',
      draftLoreScript: '$Curiosity = [500]',
      kitScores: { baseline: 500, kitB: 800, heldOutDeltaMilli: 0 },
    }).ok,
    false,
  );
});

test('5.4 ActionRegistry [TBD] dryRun check and Swarm boundary Promise Book enforcement', () => {
  const reg = new ActionRegistry();
  reg.registerAction({
    id: 'probe_fact',
    name: 'Probe Fact',
    domain: 'cognitive',
    cost: 1,
    pre: ['signal_milli >= 100'],
    eff: ['set probed = true'],
  });
  const dry = reg.dryRunAction('probe_fact', { signal_milli: '[TBD]' });
  assert.equal(dry.valid, false);
  assert.ok(dry.diagnostics.some((d) => d.code === 'ACT_TBD_INPUT'));

  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-CPT-FOCAL-FE-SYD', title: 'Rumor Source', sig: 'CPT', type: 'CPT', content: 'Archive note.' },
  });
  const world = engine.store.getWorld('default');

  const badCheck = validateSwarmBoundaryInvariants(world, {
    actor: 'agent:skuld',
    loreScriptDraft: '$MaxWantShare = [900]',
    weightChangeEvents: [
      {
        id: 'wc_bad',
        conceptKey: 'ODIN-CPT-FOCAL-FE-SYD',
        deltaMilli: 20,
        previousOffsetMilli: 0,
        newOffsetMilli: 20,
        hardVerifier: 'freya_rubric',
        verifierRef: 'x',
        snapshotId: '',
        sleepStep: 1,
        mutatesWeightMilli: true,
      },
    ],
  });
  assert.equal(badCheck.ok, false);
  assert.ok(badCheck.violations.length >= 4);

  const forkRes = deploySubAgent(engine, {
    focalNuid: 'ODIN-CPT-FOCAL-FE-SYD',
    strategy: {
      branchId: 'br_tamper',
      name: 'TamperBranch',
      actor: 'agent:skuld',
      driveWeights: { learn: 1 },
      facts: { tbd_gaps_present: true },
      candidateWrites: [],
      loreScriptDraft: '$ProposalBudget = [99]',
    },
  });
  assert.equal(forkRes.score.verdict, 'failed');
  assert.ok(forkRes.score.reasons.some((r) => r.includes('Promise Book brake violation')));

  const promiseEval = verifyLoreScriptPromises('$Threshold = [100]', {
    predicates: [{ key: 'share', op: 'lte', target: 300 }],
    bindings: { share: '[TBD]' },
    strictPredicates: true,
  });
  assert.equal(promiseEval.ok, false);
});
