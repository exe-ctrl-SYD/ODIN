import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  compileLoreScriptProgram,
  createActionRegistry,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  planHtnTask,
  weaveCognitiveNodeFate,
  weaveNornFate,
} from '../packages/core/dist/index.js';
import {
  loadWorldVaultFromDisk,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';

test('@ACT blocks chain F.E.A.R.-style prerequisites directly inside Norn planning', () => {
  const registry = createActionRegistry();
  const source = [
    '@ACT:stand_up "Stand Up" {',
    '  domain: movement',
    '  cost: 1',
    '  pre: seated == true',
    '  eff: set standing = true, set seated = false',
    '  verb: stands_up_before',
    '}',
    '@ACT:jump "Leap Clear" {',
    '  domain: movement',
    '  cost: 1',
    '  pre: standing == true',
    '  eff: set airborne = true',
    '  verb: leaps_over',
    '}',
  ].join('\n');

  const regRes = registry.registerFromLoreScript(source);
  assert.equal(regRes.ok, true);
  assert.equal(regRes.registered.length, 2);

  const woven = weaveNornFate({
    actorName: 'Runner',
    targetName: 'Barricade',
    locationName: 'Courtyard',
    tags: ['#combat'],
    facts: { seated: true, standing: false },
    goal: {
      id: 'goal_clear_barricade',
      desiredFacts: [{ fact: 'airborne', operator: 'truthy' }],
    },
    actionRegistry: registry,
  });

  assert.equal(woven.planResult.ok, true);
  assert.deepEqual(
    woven.planResult.plan.steps.map((s) => s.actionId),
    ['stand_up', 'jump'],
  );
  assert.equal(woven.plannedSteps.length, 2);
  assert.match(woven.loreScriptMutations.join('\n'), /stands_up_before/);
  assert.match(woven.loreScriptMutations.join('\n'), /leaps_over/);
});

test('strict @ACT validation rejects typos and duplicates and fails closed on registration', () => {
  const typoSource = [
    '@ACT:bad_key "Broken Action" {',
    '  domain: ops',
    '  cost: 1',
    '  prec: ready == true',
    '  eff: set done = true',
    '}',
  ].join('\n');

  const typoProgram = compileLoreScriptProgram(typoSource);
  assert.equal(typoProgram.ok, false);
  assert.ok(typoProgram.actionDiagnostics.some((d) => d.code === 'ACT_UNKNOWN_KEY' && d.severity === 'error'));

  const registry = createActionRegistry();
  const typoReg = registry.registerFromLoreScript(typoSource);
  assert.equal(typoReg.ok, false);
  assert.equal(registry.size, 0);

  const dupSource = [
    '@ACT:dup_act {',
    '  pre: a == true',
    '  eff: set b = true',
    '}',
    '@ACT:dup_act {',
    '  pre: b == true',
    '  eff: set c = true',
    '}',
  ].join('\n');

  const dupProgram = compileLoreScriptProgram(dupSource);
  assert.equal(dupProgram.ok, false);
  assert.ok(dupProgram.actionDiagnostics.some((d) => d.code === 'ACT_DUPLICATE_ID' && d.severity === 'error'));

  const dupReg = registry.registerFromLoreScript(dupSource);
  assert.equal(dupReg.ok, false);
  assert.equal(registry.size, 0);
});

test('model-proposed @ACTs stay unapproved until dry-run validation and approval before reaching Norn', () => {
  const registry = createActionRegistry();
  const proposedSource = [
    '@ACT:model_repair "Model Auto Repair" {',
    '  author: model',
    '  domain: ops',
    '  cost: 1',
    '  pre: broken == true',
    '  eff: set fixed = true',
    '}',
  ].join('\n');

  const reg = registry.registerFromLoreScript(proposedSource);
  assert.equal(reg.ok, true);
  assert.equal(registry.getAction('model_repair')?.status, 'proposed');

  const goal = { id: 'goal_fix', desiredFacts: [{ fact: 'fixed', operator: 'truthy' }] };
  const blockedPlan = weaveNornFate({
    actorName: 'Odin',
    tags: [],
    facts: { broken: true },
    goal,
    actionRegistry: registry,
  });
  assert.equal(blockedPlan.planResult.ok, false);

  const dryRun = registry.dryRunAction('model_repair', { broken: true }, goal);
  assert.equal(dryRun.ok, true);
  assert.equal(dryRun.preconditionsMet, true);
  assert.equal(dryRun.goalSatisfied, true);

  const approval = registry.approveAction('model_repair', {
    sampleFacts: { broken: true },
    goal,
    requirePreconditionsMet: true,
  });
  assert.equal(approval.ok, true);
  assert.equal(registry.getAction('model_repair')?.status, 'approved');

  const approvedPlan = weaveNornFate({
    actorName: 'Odin',
    tags: [],
    facts: { broken: true },
    goal,
    actionRegistry: registry,
  });
  assert.equal(approvedPlan.planResult.ok, true);
  assert.deepEqual(
    approvedPlan.planResult.plan.steps.map((s) => s.actionId),
    ['model_repair'],
  );
});

test('TypeScript registerAction hook gates external side effects behind explicit permission', () => {
  const registry = createActionRegistry();
  let calls = 0;
  const res = registry.registerAction({
    id: 'send_email',
    name: 'Send Dispatch Email',
    domain: 'ops',
    pre: ['draft_ready == true'],
    eff: ['set email_sent = true'],
    run: () => {
      calls += 1;
      return { ok: true, result: { messageId: 'msg-001' } };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.record?.requiresPermission, true);

  const deniedNoPerm = registry.executeAction('send_email', {
    entityId: 'odin',
    facts: { draft_ready: true },
  });
  assert.equal(deniedNoPerm.ok, false);
  assert.equal(deniedNoPerm.refused, true);
  assert.equal(deniedNoPerm.reason, 'permission_denied');
  assert.equal(calls, 0);

  const deniedFalse = registry.executeAction('send_email', {
    entityId: 'odin',
    facts: { draft_ready: true },
    permission: { granted: false, actor: 'user:syd' },
  });
  assert.equal(deniedFalse.ok, false);
  assert.equal(deniedFalse.reason, 'permission_denied');
  assert.equal(calls, 0);

  const permitted = registry.executeAction('send_email', {
    entityId: 'odin',
    facts: { draft_ready: true },
    permission: { granted: true, actor: 'user:syd', allowedActionIds: ['send_email'] },
  });
  assert.equal(permitted.ok, true);
  assert.equal(calls, 1);
  assert.equal(permitted.after.email_sent, true);
  assert.equal(registry.getAction('send_email')?.successCount, 1);
});

test('failures on one @ACT transfer across parent skill links to guide Norn choice', () => {
  const registry = createActionRegistry();
  registry.registerFromLoreScript([
    '@ACT:flip_table "Flip Heavy Table" {',
    '  parents: [forceful_move]',
    '  cost: 1',
    '  pre: near_table == true',
    '  eff: set cover_created = true',
    '}',
    '@ACT:kick_door "Kick Reinforced Door" {',
    '  parents: [forceful_move]',
    '  cost: 1',
    '  pre: door_locked == true',
    '  eff: set door_open = true',
    '}',
    '@ACT:pick_lock "Pick Door Lock" {',
    '  parents: [precision_tool]',
    '  cost: 1',
    '  pre: door_locked == true',
    '  eff: set door_open = true',
    '}',
  ].join('\n'));

  registry.recordOutcome('flip_table', { ok: false, tick: 1, reason: 'bolted_to_floor' });
  registry.recordOutcome('flip_table', { ok: false, tick: 2, reason: 'too_heavy' });

  const kickProfile = registry.computeReliabilityProfile('kick_door');
  const pickProfile = registry.computeReliabilityProfile('pick_lock');
  assert.ok(kickProfile);
  assert.ok(pickProfile);
  assert.ok(kickProfile.transferSources.some((s) => s.actionId === 'flip_table' && s.relationship === 'sibling_family'));
  assert.ok(kickProfile.transferredSuccessRateMilli < 500);
  assert.ok(kickProfile.effectiveCost > pickProfile.effectiveCost);

  const woven = weaveNornFate({
    actorName: 'Scout',
    tags: [],
    facts: { door_locked: true },
    goal: { id: 'goal_enter', desiredFacts: [{ fact: 'door_open', operator: 'truthy' }] },
    actionRegistry: registry,
  });
  assert.equal(woven.planResult.ok, true);
  assert.deepEqual(
    woven.planResult.plan.steps.map((s) => s.actionId),
    ['pick_lock'],
  );
});

test('saved @ACT skill cards and track records survive disk save/reload and reach Norn and HTN', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-act-norn-'));
  const vaultPath = path.join(tmpDir, 'vault.json');

  try {
    const store1 = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
    const engine1 = createEngine({ store: store1 });
    engine1.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-SKL-DIAG-FE-SYD',
        title: 'Sensor Diagnostic Skill',
        sig: 'SKL',
        type: 'SKL',
        tags: ['skill', 'diagnostics'],
        content: [
          '@ACT:calibrate_sensor "Calibrate Sensor" {',
          '  domain: ops',
          '  cost: 1',
          '  pre: power_on == true',
          '  eff: set sensor_calibrated = true',
          '}',
          '@ACT:scan_anomaly "Scan Anomaly" {',
          '  domain: ops',
          '  cost: 1',
          '  pre: sensor_calibrated == true',
          '  eff: set anomaly_scanned = true',
          '}',
          '@TASK:run_scan "Run Full Scan" { domain: ops }',
          '@METHOD:m_scan {',
          '  task: run_scan',
          '  priority: 10',
          '  subtasks: [scan_anomaly]',
          '}',
        ].join('\n'),
        fields: {},
      },
      mode: 'discovery',
    });

    const core1 = createUnifiedCognitiveCore();
    core1.syncFromEngine(engine1, 'default');
    core1.actionRegistry.recordOutcome('calibrate_sensor', { ok: true, tick: 1 });
    core1.actionRegistry.recordOutcome('calibrate_sensor', { ok: true, tick: 2 });
    core1.actionRegistry.syncToWorld(engine1.store.getWorld('default'));

    saveWorldVaultToDisk(vaultPath, engine1.store.getWorld('default'));
    const reloaded = loadWorldVaultFromDisk(vaultPath);
    assert.ok(reloaded);
    assert.ok(Array.isArray(reloaded.actions));
    assert.ok(reloaded.actions.some((a) => a.id === 'calibrate_sensor' && a.successCount === 2));

    const store2 = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
    const engine2 = createEngine({ store: store2 });
    const world2 = engine2.store.getWorld('default');
    for (const card of reloaded.cards) world2.cards.set(card.nuid, card);
    for (const act of reloaded.actions) world2.actions.set(act.id, act);

    const core2 = createUnifiedCognitiveCore();
    core2.syncFromEngine(engine2, 'default');

    const cal = core2.actionRegistry.getAction('calibrate_sensor');
    assert.equal(cal?.successCount, 2);
    assert.equal(cal?.sourceCardNuid, 'ODIN-SKL-DIAG-FE-SYD');

    const woven = core2.weaveNorn({
      actorName: 'Odin',
      tags: [],
      facts: { power_on: true },
      goal: { id: 'goal_scan', desiredFacts: [{ fact: 'anomaly_scanned', operator: 'truthy' }] },
    });
    assert.equal(woven.planResult.ok, true);
    assert.deepEqual(
      woven.planResult.plan.steps.map((s) => s.actionId),
      ['calibrate_sensor', 'scan_anomaly'],
    );

    const htnExec = core2.executeLoreScriptProgram([
      '---',
      'lorescript: "5.0"',
      '---',
      '$power_on = [true]',
      '@TASK:follow_up {',
      '  domain: ops',
      '}',
      '@METHOD:m_follow {',
      '  task: follow_up',
      '  priority: 5',
      '  subtasks: [scan_anomaly]',
      '}',
    ].join('\n'));
    assert.equal(htnExec.htnPlan?.ok, true);
    assert.deepEqual(
      htnExec.htnPlan?.plan?.steps.map((s) => s.actionId),
      ['calibrate_sensor', 'scan_anomaly'],
    );

    // Ensure weaveCognitiveNodeFate also forwards custom action registries
    const nodeView = core2.projectNode(world2, 'ODIN-SKL-DIAG-FE-SYD', {
      observer: 'creator:odin',
      role: 'creator',
    });
    assert.ok(nodeView);
    const nodeWoven = weaveCognitiveNodeFate(nodeView, {
      facts: { power_on: true },
      goal: { id: 'goal_scan', desiredFacts: [{ fact: 'anomaly_scanned', operator: 'truthy' }] },
      actionRegistry: core2.actionRegistry,
    });
    assert.equal(nodeWoven.planResult.ok, true);
    assert.deepEqual(
      nodeWoven.planResult.plan.steps.map((s) => s.actionId),
      ['calibrate_sensor', 'scan_anomaly'],
    );

    // Ensure planHtnTask can execute using restored primitives directly too
    const eid = core2.arena.symbols.internEntity('tester');
    core2.arena.setBool(eid, core2.arena.symbols.internKey('power_on'), true);
    const directHtn = planHtnTask({
      domain: core2.getHtnDomain(),
      rootTaskId: 'follow_up',
      arena: core2.arena,
      entityId: eid,
      cycle: { contractVersion: 1, id: 'c1', index: 1, seed: 1, elapsedMs: 1 },
    });
    assert.equal(directHtn.ok, true);
    assert.deepEqual(
      directHtn.plan?.steps.map((s) => s.actionId),
      ['calibrate_sensor', 'scan_anomaly'],
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
