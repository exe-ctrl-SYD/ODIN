import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  CalibrationTally,
  ConceptHabitOverlay,
  SituationalCortex,
  YmirOrgan,
  checkTemplateSeamConsistencyAc3,
  createEngine,
  evaluateSleepImmuneGate,
  mineCodeTemplates,
  mineProseTemplates,
  parseWithBidirectionalTemplate,
  planGoal,
  realizeWithBidirectionalTemplate,
  runCoreSleepCycleStep,
  runSlimeMoldTemplateSelection,
  toGoapActionFromTemplate,
} from '../packages/core/dist/index.js';
import { runYmirDraftInSandbox } from '../packages/swarm/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function callMcpTool(server, name, args) {
  return server.router.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('4.1a YmirOrgan.stuckStreak increments on stalled ticks and rejections, resets on progress', () => {
  const ymir = new YmirOrgan({ mode: 'propose_only', seed: 11, initialMood: 'Idle' });
  const lowDrives = { curiosity: 100, coherence: 100, rest: 100, calibration_gap: 0 };

  const s1 = ymir.stepMood(lowDrives, []);
  assert.equal(s1.moodAfter, 'Idle');
  assert.equal(ymir.stuckStreak, 1);

  const s2 = ymir.stepMood(lowDrives, []);
  assert.equal(s2.moodAfter, 'Idle');
  assert.equal(ymir.stuckStreak, 2);

  const s3 = ymir.stepMood(lowDrives, []);
  assert.equal(s3.moodAfter, 'Stuck');
  assert.equal(ymir.stuckStreak, 3);
  assert.equal(s3.guard, 'stuck_streak >= 3 / mark_stuck');

  // Unsticking with a real traced want resets stuckStreak to 0
  const unstick = ymir.stepMood(
    { curiosity: 600, coherence: 100, rest: 100, calibration_gap: 0 },
    [{ id: 'w1', drive: 'curiosity', intensityMilli: 600, traceRef: 'gap:alpha', evidenceSummary: 'Open gap' }],
  );
  assert.equal(unstick.moodAfter, 'Curious');
  assert.equal(ymir.stuckStreak, 0);

  // Move to Focused, stall 3 unresolved ticks -> Stuck
  ymir.stepMood(
    { curiosity: 600, coherence: 100, rest: 100, calibration_gap: 0 },
    [{ id: 'w1', drive: 'curiosity', intensityMilli: 600, traceRef: 'gap:alpha', evidenceSummary: 'Open gap' }],
  );
  assert.equal(ymir.mood, 'Focused');
  assert.equal(ymir.stuckStreak, 0);
  ymir.stepMood(lowDrives, []);
  assert.equal(ymir.stuckStreak, 1);
  ymir.stepMood(lowDrives, []);
  assert.equal(ymir.stuckStreak, 2);
  const fStuck = ymir.stepMood(lowDrives, []);
  assert.equal(fStuck.moodAfter, 'Stuck');
  assert.equal(ymir.stuckStreak, 3);

  // Rejected draft increments stuckStreak; accepted draft resets to 0
  const ymir2 = new YmirOrgan({ mode: 'propose_only', seed: 12 });
  const rej = ymir2.recordDraftEvaluation({
    proposalId: 'p_rej',
    wantId: 'w_rej',
    traceRef: 't_rej',
    attentionShareMilli: 100,
    draftLoreScript: '$MaxWantShare = [900]',
    sandboxId: 'sb_rej',
    hardVerifier: 'sealed_key',
    kitScores: { baseline: 700, kitA: 600, kitB: 600 },
    promisePassed: false,
    secrecyPassed: true,
    deterministic: true,
    improvedOverBaseline: false,
  });
  assert.equal(rej.accepted, false);
  assert.equal(ymir2.stuckStreak, 1);

  const acc = ymir2.recordDraftEvaluation({
    proposalId: 'p_acc',
    wantId: 'w_acc',
    traceRef: 't_acc',
    attentionShareMilli: 200,
    draftLoreScript: '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n',
    sandboxId: 'sb_acc',
    hardVerifier: 'sealed_key',
    kitScores: { baseline: 700, kitA: 900, kitB: 900, heldOutDeltaMilli: 0 },
    promisePassed: true,
    secrecyPassed: true,
    deterministic: true,
    improvedOverBaseline: true,
  });
  assert.equal(acc.accepted, true);
  assert.equal(ymir2.stuckStreak, 0);
});

test('4.1b runYmirDraftInSandbox uses caller fixtures and live vault cards (no hardcoded Glassvein/Mirewick)', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-DOC-OBS1-FE-SYD',
      title: 'Sensor Log Alpha',
      sig: 'DOC',
      type: 'DOC',
      content: 'Verified observation.',
      fields: { status: 'asserted', source_tier: 'verified', confidence_milli: 800 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-DOC-RUM1-FE-SYD',
      title: 'Unverified Note Beta',
      sig: 'DOC',
      type: 'DOC',
      content: 'Single rumor.',
      fields: { status: 'provisional', source_tier: 'rumor', confidence_milli: 850 },
    },
  });

  const fixture = {
    name: 'custom-ops-calibration',
    cases: [
      { tier: 'rumor', baselineConfidenceMilli: 850, hit: false, kit: 'A' },
      { tier: 'rumor', baselineConfidenceMilli: 850, hit: false, kit: 'B' },
      { tier: 'rumor', baselineConfidenceMilli: 850, hit: true, kit: 'A' },
      { tier: 'verified', baselineConfidenceMilli: 800, hit: true, kit: 'B' },
      { tier: 'verified', baselineConfidenceMilli: 800, hit: true, kit: 'A' },
      { tier: 'verified', baselineConfidenceMilli: 800, hit: false, kit: 'B' },
    ],
  };

  const goodDraft = '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [220]\n$ConfidenceCap = [800]\n';
  const v1 = runYmirDraftInSandbox(engine, goodDraft, { worldId: 'default', seed: 9, fixtures: [fixture] });
  const v2 = runYmirDraftInSandbox(engine, goodDraft, { worldId: 'default', seed: 9, fixtures: [fixture] });
  assert.equal(v1.passed, true);
  assert.equal(v1.deterministic, true);
  assert.equal(v1.replayHash, v2.replayHash);
  assert.ok(v1.kitScores.kitA > 0 && v1.kitScores.kitB > 0);

  const badDraft = '---\nlorescript: "5.0"\ntbd_policy: allow\n---\n$RumorConfidenceBoost = [300]\n';
  const vBad = runYmirDraftInSandbox(engine, badDraft, { worldId: 'default', seed: 9, fixtures: [fixture] });
  assert.equal(vBad.passed, false);
});

test('4.1c MCP odin_cortex ymir_step derives drives dynamically and runs sandbox evaluation', async () => {
  const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p4-ymir-a-'));
  const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p4-ymir-b-'));
  const sessionA = createHeadlessOdinSession({
    dataRootDir: tmpA,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const serverA = createOdinMcpServer(sessionA);
  const sessionB = createHeadlessOdinSession({
    dataRootDir: tmpB,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const serverB = createOdinMcpServer(sessionB);
  try {
    const emptyRes = await callMcpTool(serverA, 'odin_cortex', { action: 'ymir_step' });
    const emptyBody = emptyRes.result;
    assert.equal(emptyBody.structuredContent.ok, true);
    assert.equal(emptyBody.structuredContent.drives.curiosity, 0);
    assert.equal(emptyBody.structuredContent.drives.rest, 700);
    assert.equal(emptyBody.structuredContent.stepped.moodAfter, 'Resting');

    const engineB = sessionB.getEngine();
    const worldB = sessionB.getWorld();
    engineB.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-CPT-GAP1-FE-SYD',
        title: 'Cooling Pump Valve',
        sig: 'CPT',
        type: 'CPT',
        content: 'Pressure reading is [TBD].',
        fields: { status: 'tbd' },
      },
    });
    engineB.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-CPT-DISP1-FE-SYD',
        title: 'Pump Duty Cycle',
        sig: 'CPT',
        type: 'CPT',
        content: 'Conflicting logs.',
        fields: { status: 'disputed' },
      },
    });
    worldB.whispers.set('w-mcp-1', {
      id: 'w-mcp-1',
      message: 'Unresolved conflict detected on Cooling Pump Valve.',
      createdAtTick: 1,
      dismissed: false,
    });
    const canonBefore = engineB.queries.canonicalHash({ worldId: sessionB.getWorldId() });
    const activeRes = await callMcpTool(serverB, 'odin_cortex', { action: 'ymir_step' });
    const activeBody = activeRes.result;
    assert.equal(activeBody.structuredContent.ok, true);
    assert.ok(activeBody.structuredContent.drives.curiosity > 0);
    assert.ok(activeBody.structuredContent.drives.coherence > 0);
    assert.notEqual(activeBody.structuredContent.drives.rest, 700);
    assert.ok(activeBody.structuredContent.draftLoreScript);
    assert.ok(activeBody.structuredContent.sandboxVerdict);
    assert.ok(activeBody.structuredContent.evaluation);
    assert.equal(engineB.queries.canonicalHash({ worldId: sessionB.getWorldId() }), canonBefore);
  } finally {
    serverA.close();
    serverB.close();
    fs.rmSync(tmpA, { recursive: true, force: true });
    fs.rmSync(tmpB, { recursive: true, force: true });
  }
});

test('4.2 Bidirectional template mining (prose + code), Ear/Mouth round-trip, GOAP & AC-3 seams', () => {
  const cards = [
    {
      id: 1,
      nuid: 'ODIN-SYS-AUTH-FE-SYD',
      title: 'Auth Service',
      sig: 'SYS',
      type: 'SYS',
      tags: [],
      content: 'Handles identity.',
      fields: { status: 'asserted', confidence_milli: 900, owner: 'Platform' },
      version: 1,
    },
    {
      id: 2,
      nuid: 'ODIN-SVC-TOKEN-FE-SYD',
      title: 'Token Store',
      sig: 'SVC',
      type: 'SVC',
      tags: [],
      content: 'Stores session tokens.',
      fields: { status: 'asserted', confidence_milli: 880 },
      version: 1,
    },
    {
      id: 3,
      nuid: 'ODIN-CPT-RUMOR-FE-SYD',
      title: 'Draft Hypothesis',
      sig: 'CPT',
      type: 'CPT',
      tags: [],
      content: 'Unverified [TBD].',
      fields: { status: 'provisional', confidence_milli: 300 },
      version: 1,
    },
  ];
  const links = [
    { id: 'l1', sourceNuid: 'ODIN-SYS-AUTH-FE-SYD', targetNuid: 'ODIN-SVC-TOKEN-FE-SYD', relationshipType: 'depends_on' },
    { id: 'l2', sourceNuid: 'ODIN-SYS-AUTH-FE-SYD', targetNuid: 'ODIN-CPT-RUMOR-FE-SYD', relationshipType: 'mentions' },
  ];

  const proseRules = mineProseTemplates(cards, links);
  const relRule = proseRules.find((r) => r.id === 'tpl:prose:rel:sys:depends_on:svc');
  assert.ok(relRule, 'Expected verified SYS->depends_on->SVC prose template');
  assert.equal(proseRules.some((r) => r.id.includes('mentions')), false, 'Must skip provisional/[TBD] cards');

  const realized = realizeWithBidirectionalTemplate(relRule, { SUBJ: 'Billing API', OBJ: 'Ledger DB' });
  assert.equal(realized.ok, true);
  assert.equal(realized.text, 'Billing API depends on Ledger DB.');
  const parsed = parseWithBidirectionalTemplate(relRule, realized.text);
  assert.equal(parsed.matched, true);
  assert.deepEqual(parsed.bindings, { SUBJ: 'Billing API', OBJ: 'Ledger DB' });

  const missing = realizeWithBidirectionalTemplate(relRule, { SUBJ: 'Billing API' });
  assert.equal(missing.ok, false);
  assert.ok(missing.text.includes('[TBD]'));
  assert.deepEqual(missing.missingSlots, ['OBJ']);

  const codeRules = mineCodeTemplates([
    {
      id: 'ok-fn',
      code: 'function doubleCount(n: number): number { return n * 2; }',
      astPassed: true,
      requires: ['type:number'],
      produces: ['type:scaled'],
      pure: true,
    },
    {
      id: 'bad-ast',
      code: 'function brokenFn(n: number): number { return n * 2; }',
      astPassed: false,
    },
    {
      id: 'bad-delim',
      code: 'function unbal(n: number): number { return (n * 2; }',
      astPassed: true,
    },
  ]);
  assert.equal(codeRules.length, 1);
  const codeRealized = realizeWithBidirectionalTemplate(codeRules[0], {
    FN: 'triple',
    ARG: 'x',
    IN_TYPE: 'number',
    OUT_TYPE: 'number',
    EXPR: 'x * 3',
  });
  assert.equal(codeRealized.ok, true);
  const codeParsed = parseWithBidirectionalTemplate(codeRules[0], codeRealized.text);
  assert.equal(codeParsed.matched, true);
  assert.equal(codeParsed.bindings.FN, 'triple');
  assert.equal(codeParsed.bindings.EXPR, 'x * 3');

  // GOAP composition + AC-3 seam checking
  const rStage1Good = {
    ...codeRules[0],
    id: 'stage1_good',
    contract: { requires: ['raw_text'], produces: ['ast_ok'], pure: true },
  };
  const rStage1Impure = {
    ...codeRules[0],
    id: 'stage1_impure',
    contract: { requires: ['raw_text'], produces: ['ast_ok'], pure: false },
  };
  const rStage2Good = {
    ...codeRules[0],
    id: 'stage2_good',
    contract: { requires: ['ast_ok'], produces: ['verified_rule'], pure: true },
  };
  const rStage2Bad = {
    ...codeRules[0],
    id: 'stage2_bad',
    contract: { requires: ['missing_fact'], produces: ['verified_rule'], pure: true },
  };

  const ac3 = checkTemplateSeamConsistencyAc3(
    [[rStage1Impure, rStage1Good], [rStage2Bad, rStage2Good]],
    { initialFacts: ['raw_text'], requirePure: true, seed: 3 },
  );
  assert.equal(ac3.consistent, true);
  assert.deepEqual(ac3.selectedChain.map((r) => r.id), ['stage1_good', 'stage2_good']);

  const ac3Fail = checkTemplateSeamConsistencyAc3(
    [[rStage1Good], [rStage2Bad]],
    { initialFacts: ['raw_text'], requirePure: true, seed: 3 },
  );
  assert.equal(ac3Fail.consistent, false);

  const planRes = planGoal({
    entityId: 'ymir',
    cycle: { contractVersion: 1, id: 'c-tpl', index: 1, seed: 7, elapsedMs: 0 },
    facts: { raw_text: true },
    goal: { id: 'g-tpl', desiredFacts: [{ fact: 'verified_rule', operator: 'equals', value: true }] },
    actions: [toGoapActionFromTemplate(rStage1Good), toGoapActionFromTemplate(rStage2Good)],
  });
  assert.equal(planRes.ok, true);
  if (planRes.ok) {
    assert.deepEqual(planRes.plan.steps.map((s) => s.actionId), ['stage1_good', 'stage2_good']);
  }
});

test('4.3 Slime-mold selection (+5 counterfactual) and Sleep Job 6 compact_and_seal', () => {
  const baseRule = (id, fitnessMilli) => ({
    id,
    modality: 'prose',
    pattern: '{{SUBJ:entity}} links {{OBJ:entity}}.',
    slots: [
      { name: 'SUBJ', kind: 'entity', required: true },
      { name: 'OBJ', kind: 'entity', required: true },
    ],
    contract: { requires: ['a'], produces: ['b'], pure: true },
    supportCount: 1,
    confidenceMilli: 700,
    fitnessMilli,
    provenance: ['p1'],
  });

  const overlay = new ConceptHabitOverlay();
  const tally = new CalibrationTally();
  const cortex = new SituationalCortex({ seed: 5 });

  const slime = runSlimeMoldTemplateSelection(
    [baseRule('win', 500), baseRule('missed_cf', 400), baseRule('wither', 160)],
    [
      {
        ruleId: 'win',
        hit: true,
        missedRuleId: 'missed_cf',
        conceptKeys: ['pressure', 'valve'],
        observedConceptKeys: ['pressure', 'valve', 'seal'],
        hardVerifier: 'sealed_key',
        citationId: 'cite:1',
      },
    ],
    {
      situationalCortex: cortex,
      habitOverlay: overlay,
      calibrationTally: tally,
      sleepStep: 1,
      pruneThresholdMilli: 150,
      decayMilli: 25,
    },
  );
  assert.deepEqual(slime.reinforcedRuleIds, ['win']);
  assert.deepEqual(slime.counterfactualRuleIds, ['missed_cf']);
  assert.deepEqual(slime.prunedRuleIds, ['wither']);
  assert.equal(slime.survivingRules.find((r) => r.id === 'win')?.fitnessMilli, 560);
  assert.equal(slime.survivingRules.find((r) => r.id === 'missed_cf')?.fitnessMilli, 405);
  assert.ok(slime.runeDescentEvents >= 1);

  // Sleep Job 6: Compact & Seal settled canon under one undoable batch
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-DOC-SETTLED-FE-SYD',
      title: 'Settled Canon Entry',
      sig: 'DOC',
      type: 'DOC',
      tags: ['verified', 'verified', 'canon'],
      content: 'Verified across independent sources.   ',
      fields: {
        status: 'asserted',
        confidence_milli: 920,
        source_docs: 'log-alpha.md | log-beta.md',
        source_tier: 'primary',
        independent_source_ids: 'src:a|src:b',
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-DOC-OPEN-FE-SYD',
      title: 'Open Draft Entry',
      sig: 'DOC',
      type: 'DOC',
      tags: ['draft'],
      content: 'Still has [TBD] detail.',
      fields: { status: 'provisional', confidence_milli: 400 },
    },
  });

  const world = engine.store.getWorld('default');
  const blockedVerdict = evaluateSleepImmuneGate(
    { action: 'compact_and_seal', targetNuid: 'ODIN-DOC-OPEN-FE-SYD' },
    world,
  );
  assert.equal(blockedVerdict.allowed, false);

  const step1 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    enableCompactAndSeal: true,
    enableTemplateMining: true,
    cycleNumber: 1,
    codeSnippets: [
      { id: 'c1', code: 'function inc(n: number): number { return n + 1; }', astPassed: true },
    ],
  });
  assert.equal(step1.ok, true);
  assert.equal(step1.summary.compactedAndSealed, 1);
  assert.ok(step1.summary.templatesMined >= 1);

  const sealed = engine.store.getWorld('default').cards.get('ODIN-DOC-SETTLED-FE-SYD');
  assert.equal(sealed.fields.canon_sealed, 'true');
  assert.match(String(sealed.fields.canon_seal_digest), /^[0-9a-f]{8}$/);
  assert.deepEqual(sealed.tags, ['canon', 'verified']);
  assert.equal(sealed.content, 'Verified across independent sources.');

  // Cycle 2 converges with zero redundant seals on the already-sealed card
  const step2 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    enableCompactAndSeal: true,
    cycleNumber: 2,
  });
  assert.equal(step2.summary.compactedAndSealed, 0);

  // Undo restores pre-seal state cleanly
  assert.ok(step1.batchId);
  const undoRes = engine.commands.change.undo({
    worldId: 'default',
    actor: 'creator:odin',
    targetId: step1.batchId,
    cascade: true,
  });
  assert.equal(undoRes.ok, true);
  const unsealed = engine.store.getWorld('default').cards.get('ODIN-DOC-SETTLED-FE-SYD');
  assert.notEqual(unsealed.fields.canon_sealed, 'true');
});
