import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIMULATION_CONTRACT_VERSION,
  compileLoreScriptGoapActionsWithDiagnostics,
  createEngine,
  evaluateUnifiedSmartActions,
  gatherSmartActions,
  pickSmartAction,
  planSmartActionsWithDepthCap,
  runNornSmartActionSelection,
  scoreSmartAction,
  OFFICIAL_SMART_ACTIONS_LORESCRIPT,
  OFFICIAL_SMART_ACTION_META,
  SMART_ACTION_MAX_PLAN_DEPTH,
  SMART_ACTION_MOOD_MILLI,
} from '../packages/core/dist/index.js';

const permsSealed = {
  ownerId: 'creator:odin',
  permissions: {
    creatorRead: true,
    creatorWrite: true,
    playerRead: false,
    playerWrite: false,
    agentRead: false,
    agentWrite: false,
    allowAiSynthesis: false,
  },
};

test('4.1 All 12 official @ACT smart actions compile cleanly without unknown-key diagnostics', () => {
  const { actions, diagnostics } = compileLoreScriptGoapActionsWithDiagnostics(OFFICIAL_SMART_ACTIONS_LORESCRIPT);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0);
  assert.equal(actions.length, 12);
  for (const meta of OFFICIAL_SMART_ACTION_META) {
    const compiled = actions.find((a) => a.id === meta.id);
    assert.ok(compiled, `missing compiled @ACT ${meta.id}`);
    assert.equal(compiled.cost, meta.cost);
  }
});

test('4.2 Market Stall scenario: card-carried smart actions score hungry actor cleanly', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-GSTAL-FE-SYD',
      title: 'Glassvein Market Stall',
      sig: 'LOC',
      type: 'LOC',
      content: `
$trade_eases_hunger = [400]
$drink_eases_thirst = [400]

@ACT:trade "Trade" {
  domain: commerce
  cost: 2
  tags: #commerce
  pre: at_place == true, has_trade_means == true
  eff: set traded = true, set has_food = true, set has_coin = true
  verb: trades_with
  primitive: UseSmartObject
}

@ACT:drink "Drink" {
  domain: general
  cost: 1
  tags: #item, #drink
  pre: has_coin == true, at_place == true
  eff: set drank = true, thirst_milli -= 400, has_coin = false
  verb: drinks_from
  primitive: UseSmartObject
}
`,
    },
  });

  const world = engine.store.getWorld('default');
  const out = runNornSmartActionSelection(
    world,
    {
      actorId: 'npc:traveler',
      role: 'agent',
      mood: 'Focused',
      energyMilli: 500,
      needs: { hunger: 800, thirst: 200 },
      facts: { at_place: true, has_trade_means: true, has_coin: true },
    },
    7,
  );
  assert.equal(out.gatheredCount, 2);
  // trade: eased=min(800,400)=400, mood=1000, cost=2 -> floor(400*1000/2000)=200
  // drink: eased=min(200,400)=200, mood=1000, cost=1 -> floor(200*1000/1000)=200 -> tie broken deterministically
  assert.ok(out.receipt.winnerId === 'trade' || out.receipt.winnerId === 'drink');
  assert.equal(out.receipt.utilityMilli, 200);

  // Higher thirst breaks tie cleanly for drink
  const thirstyOut = runNornSmartActionSelection(
    world,
    {
      actorId: 'npc:traveler',
      role: 'agent',
      mood: 'Focused',
      energyMilli: 500,
      needs: { hunger: 800, thirst: 350 },
      facts: { at_place: true, has_trade_means: true, has_coin: true },
    },
    7,
  );
  assert.equal(thirstyOut.receipt.winnerId, 'drink');
  assert.equal(thirstyOut.receipt.utilityMilli, 350);
});

test('4.3 Gather-time Huginn secrecy gate hides whisper_secret and sealed card offers from receipts', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-PER-SPY01-FE-SYD',
      title: 'Conspirator Note',
      sig: 'PER',
      type: 'PER',
      content: OFFICIAL_SMART_ACTIONS_LORESCRIPT,
      fieldMeta: { vault_code: { visibility: 'hidden' } },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-VAULT-FE-SYD',
      title: 'Sealed Sanctum Offer',
      sig: 'LOC',
      type: 'LOC',
      content: `
$sanctum_ritual_eases_curiosity = [900]
@ACT:sanctum_ritual "Sanctum Ritual" {
  domain: cognitive
  cost: 1
  pre: actor_can_see_target == true
  eff: set ritual_done = true
  verb: performs
  primitive: UseSmartObject
}
`,
      boundary: { state: 'sealed', ...permsSealed, clearance: 'author-only', summaryDigest: 'Sealed' },
    },
  });

  const world = engine.store.getWorld('default');
  const uninformed = gatherSmartActions(world, {
    actorId: 'npc:guard',
    role: 'agent',
    mood: 'Curious',
    needs: { curiosity: 900, loyalty: 900 },
    facts: { actor_can_see_target: true, actor_can_hear: true, ally_present: true, topic_available: true },
  });
  assert.ok(!uninformed.some((a) => a.id === 'whisper_secret'));
  assert.ok(!uninformed.some((a) => a.id === 'ask_about'));
  assert.ok(!uninformed.some((a) => a.id === 'sanctum_ritual'));

  const receipt = pickSmartAction(
    uninformed,
    {
      actorId: 'npc:guard',
      role: 'agent',
      mood: 'Curious',
      needs: { curiosity: 900, loyalty: 900 },
      facts: { actor_can_see_target: true, actor_can_hear: true, ally_present: true },
    },
    42,
  );
  assert.ok(!receipt.candidateIds.includes('whisper_secret'));
  assert.ok(!receipt.candidateIds.includes('sanctum_ritual'));
  assert.ok(!receipt.actionLog.some((e) => e.actionId === 'whisper_secret'));

  // Actor who knows the secret gathers whisper_secret, and public-fact overwrite is still blocked
  const insider = gatherSmartActions(world, {
    actorId: 'npc:insider',
    role: 'agent',
    mood: 'Focused',
    needs: { loyalty: 800, curiosity: 100 },
    facts: { actor_knows_secret: true, ally_present: true, actor_can_see_target: true },
  });
  const whisperAct = insider.find((a) => a.id === 'whisper_secret');
  assert.ok(whisperAct);
  const badWhisper = {
    ...whisperAct,
    effects: [{ fact: 'public_rumor', operation: 'set', value: 'leaked_code' }],
  };
  const blockedLeak = scoreSmartAction(badWhisper, {
    actorId: 'npc:insider',
    role: 'agent',
    mood: 'Focused',
    needs: { loyalty: 800 },
    facts: { actor_knows_secret: true, ally_present: true },
  });
  assert.equal(blockedLeak.ok, false);
  assert.equal(blockedLeak.blockedReason, 'whisper_secret_public_fact_forbidden');
});

test('4.4 Missing or [TBD] ease, need, mood, or low RSP energy blocks instead of coercing to 0', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-TBDCARD-SYD',
      title: 'Mystery Offer',
      sig: 'LOC',
      type: 'LOC',
      content: `
$probe_tbd_eases_curiosity = [TBD]
$rest_eases_fatigue = [700]

@ACT:probe_tbd "Probe TBD" {
  domain: cognitive
  cost: 1
  pre: actor_can_see_target == true
  eff: set probed = true
  verb: probes
  primitive: UseSmartObject
}

@ACT:rest "Rest" {
  domain: survival
  cost: 1
  pre: in_combat != true
  eff: set rested = true
  verb: rests_at
  primitive: UseSmartObject
}
`,
    },
  });
  const world = engine.store.getWorld('default');
  const gathered = gatherSmartActions(world, {
    actorId: 'npc:scholar',
    role: 'agent',
    mood: 'Focused',
    needs: { curiosity: 600, fatigue: 700 },
    facts: { actor_can_see_target: true },
  });
  const tbdAct = gathered.find((a) => a.id === 'probe_tbd');
  const restAct = gathered.find((a) => a.id === 'rest');
  assert.ok(tbdAct && restAct);

  const resTbdEase = scoreSmartAction(tbdAct, {
    actorId: 'npc:scholar',
    mood: 'Focused',
    needs: { curiosity: 600 },
    facts: { actor_can_see_target: true },
  });
  assert.equal(resTbdEase.ok, false);
  assert.equal(resTbdEase.blockedReason, 'missing_or_tbd_ease');

  const resTbdNeed = scoreSmartAction(restAct, {
    actorId: 'npc:scholar',
    mood: 'Focused',
    needs: { fatigue: '[TBD]' },
    facts: {},
  });
  assert.equal(resTbdNeed.ok, false);
  assert.equal(resTbdNeed.blockedReason, 'missing_or_tbd_need');

  const resLowEnergy = scoreSmartAction(restAct, {
    actorId: 'npc:scholar',
    moodMilli: SMART_ACTION_MOOD_MILLI.Curious,
    energyMilli: 50,
    needs: { fatigue: 700 },
    facts: {},
  });
  assert.equal(resLowEnergy.ok, false);
  assert.equal(resLowEnergy.blockedReason, 'insufficient_rsp_energy');
});

test('4.5 planSmartActionsWithDepthCap allows 3-step chain <= 4 and blocks 5-step chains; seeded ties replay identically', () => {
  const engine = createEngine();
  const world = engine.store.getWorld('default');
  const catalog = gatherSmartActions(
    world,
    {
      actorId: 'npc:planner',
      role: 'agent',
      mood: 'Curious',
      needs: { curiosity: 500 },
      facts: { actor_can_see_target: true, actor_can_hear: true },
    },
    { includeOfficialCatalog: true },
  );

  // Chain travel -> trade -> use_item (3 steps <= 4)
  const plan3 = planSmartActionsWithDepthCap({
    entityId: 'npc:planner',
    cycle: { contractVersion: SIMULATION_CONTRACT_VERSION, id: 'c1', index: 1, seed: 11, elapsedMs: 0 },
    facts: { destination_known: true, has_trade_means: true, hunger_milli: 800 },
    goal: { id: 'g_fed', desiredFacts: [{ fact: 'fed', operator: 'equals', value: true }] },
    actions: catalog,
  });
  assert.equal(plan3.ok, true);
  assert.deepEqual(
    plan3.plan.steps.map((s) => s.actionId),
    ['travel', 'trade', 'use_item'],
  );
  assert.ok(plan3.plan.steps.length <= SMART_ACTION_MAX_PLAN_DEPTH);

  // Synthetic 5-step chain must fail under $MaxPlanDepth = 4
  const stepActs = [1, 2, 3, 4, 5].map((i) => ({
    id: `step_${i}`,
    name: `Step ${i}`,
    domain: 'cognitive',
    cost: 1,
    preconditions: i === 1 ? [] : [{ fact: `s${i - 1}`, operator: 'equals', value: true }],
    effects: [{ fact: `s${i}`, operation: 'set', value: true }],
    tags: [],
    parents: [],
    author: 'system',
    status: 'approved',
    visibility: 'public',
  }));
  const plan5 = planSmartActionsWithDepthCap({
    entityId: 'npc:planner',
    cycle: { contractVersion: SIMULATION_CONTRACT_VERSION, id: 'c2', index: 2, seed: 11, elapsedMs: 0 },
    facts: {},
    goal: { id: 'g_5', desiredFacts: [{ fact: 's5', operator: 'equals', value: true }] },
    actions: stepActs,
  });
  assert.equal(plan5.ok, false);

  // Ymir curiosity boost & seeded tie determinacy between inspect and listen
  const tieCandidates = catalog.filter((a) => a.id === 'inspect' || a.id === 'listen');
  const tieActor = {
    actorId: 'npc:planner',
    role: 'agent',
    mood: 'Curious',
    energyMilli: 500,
    ymirDrives: { curiosity: 500 },
    needs: { curiosity: 300 },
    facts: { actor_can_see_target: true, actor_can_hear: true },
  };
  const r1 = pickSmartAction(tieCandidates, tieActor, 99);
  const r2 = pickSmartAction(tieCandidates, tieActor, 99);
  assert.equal(r1.winnerId, r2.winnerId);
  assert.deepEqual(r1, r2);
  // eased=300, ymirBonus=floor(500/10)=50, scoredNeed=350, mood=700, cost=1 -> floor(350*700/1000)=245
  assert.equal(r1.utilityMilli, 245);
});

test('Phase 0/3: evaluateUnifiedSmartActions preserves whisper_secret & hidden fieldMeta masking', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-SECRET-META',
      title: 'Vault Contact',
      sig: 'PER',
      type: 'PER',
      tags: ['public'],
      content: 'Public bio.',
      fields: { secret_code: 'ALPHA-99' },
      fieldMeta: { secret_code: { visibility: 'hidden' } },
    },
  });
  const world = engine.store.getWorld('default');
  const unaware = evaluateUnifiedSmartActions(
    world,
    {
      actorId: 'player:alice',
      role: 'player',
      mood: 'Focused',
      needs: { curiosity: 500, loyalty: 500 },
      facts: { actor_can_see_target: true, topic_available: true, ally_present: true },
    },
    { cardNuid: 'CARD-SECRET-META' },
  );
  assert.ok(!unaware.available.some((a) => a.actionId === 'whisper_secret'));
  assert.ok(!unaware.available.some((a) => a.actionId === 'ask_about'));

  const creator = evaluateUnifiedSmartActions(
    world,
    {
      actorId: 'creator:odin',
      role: 'creator',
      mood: 'Focused',
      needs: { curiosity: 500, loyalty: 500 },
      facts: { actor_can_see_target: true, topic_available: true, ally_present: true, actor_knows_secret: true },
    },
    { cardNuid: 'CARD-SECRET-META' },
  );
  assert.ok(creator.available.some((a) => a.actionId === 'whisper_secret'));
  assert.ok(creator.available.some((a) => a.actionId === 'ask_about'));
});
