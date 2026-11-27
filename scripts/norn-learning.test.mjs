// Task 3.4: Norn learning working memory, GOAP learning actions, outcome track record adaptation,
// and server staged learning execution without unattended canon writes.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  DEFAULT_LEARNING_ACTIONS,
  LEARNING_ACTION_IDS,
  LEARNING_GOAL_CLOSE_GAP,
  buildLearningWorkingMemory,
  createActionRegistry,
  createBeliefLedger,
  createEngine,
  createInMemoryStore,
  registerLearningActions,
  weaveNornFate,
} from '../packages/core/dist/index.js';

process.env.ODIN_NO_LISTEN = '1';

const serverMod = await import('../apps/observatory/server.mjs');
const { server, resetIngestSession } = serverMod;

function requestJson(baseUrl, urlPath, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
          }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = text;
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Task 3.4 Core: empty-gap fixture sets tbd_gaps_present=false and threat_detected=false without forcing learn goal', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      tags: ['odin-core', 'root'],
      content: 'Root cognitive anchor.',
      fields: { role: 'Cognitive Root' },
    },
  });

  const world = engine.store.getWorld('default');
  const ledger = createBeliefLedger();
  const wm = buildLearningWorkingMemory(world, undefined, ledger);

  assert.equal(wm.facts.tbd_gaps_present, false);
  assert.equal(wm.facts.threat_detected, false);
  assert.equal(wm.facts.learning_gaps_present, false);
  assert.equal(wm.summary.totalLearningGaps, 0);
  assert.equal(wm.recommendedGoalId, null);
  assert.deepEqual(wm.recommendedTags, []);

  const registry = createActionRegistry();
  registerLearningActions(registry);
  const woven = weaveNornFate({
    actorName: 'Odin',
    tags: wm.recommendedTags,
    domain: 'cognitive',
    facts: wm.facts,
    actionRegistry: registry,
  });

  assert.equal(woven.facts.tbd_gaps_present, false);
  assert.equal(woven.facts.threat_detected, false);
  assert.equal(woven.selectedGoal, null);
  assert.equal(woven.plannedSteps.length, 0);
});

test('Task 3.4 Core: unlinked mentions & TBD fields produce a learning plan and adapt cost from ActionRegistry outcomes', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CON-AXON-FE-SYD',
      title: 'Axon',
      sig: 'CON',
      tags: ['neuroscience'],
      content: 'The Axon conducts impulses along [[Myelin Sheath]].',
      fields: {
        summary: 'Primary signal cable of a neuron.',
        conduction_velocity: '[TBD: Typical speed range?]',
      },
    },
  });

  const world = engine.store.getWorld('default');
  const wm = buildLearningWorkingMemory(world);

  assert.equal(wm.facts.tbd_gaps_present, true);
  assert.equal(wm.facts.unlinked_mentions_present, true);
  assert.equal(wm.facts.missing_fields_present, true);
  assert.equal(wm.facts.learning_gaps_present, true);
  assert.equal(wm.facts.threat_detected, false);
  assert.equal(wm.recommendedGoalId, LEARNING_GOAL_CLOSE_GAP.id);

  const registry = createActionRegistry();
  const regRecords = registerLearningActions(registry);
  assert.equal(regRecords.length, DEFAULT_LEARNING_ACTIONS.length);

  const plan1 = weaveNornFate({
    actorName: 'Odin',
    targetName: wm.summary.topTargetTitle ?? 'Axon',
    tags: wm.recommendedTags,
    domain: 'cognitive',
    facts: wm.facts,
    goal: LEARNING_GOAL_CLOSE_GAP,
    actionRegistry: registry,
  });
  assert.equal(plan1.planResult.ok, true);
  assert.ok(plan1.plannedSteps.length >= 1);
  const firstId = plan1.plannedSteps[0].id;
  assert.ok(LEARNING_ACTION_IDS.includes(firstId), `Expected learning action, got ${firstId}`);

  // Record 3 failures on whichever action won first so ActionRegistry raises its cost
  registry.recordOutcome(firstId, { ok: false, tick: 1, reason: 'no_response' });
  registry.recordOutcome(firstId, { ok: false, tick: 2, reason: 'no_response' });
  registry.recordOutcome(firstId, { ok: false, tick: 3, reason: 'no_response' });

  const plan2 = weaveNornFate({
    actorName: 'Odin',
    targetName: wm.summary.topTargetTitle ?? 'Axon',
    tags: wm.recommendedTags,
    domain: 'cognitive',
    facts: wm.facts,
    goal: LEARNING_GOAL_CLOSE_GAP,
    actionRegistry: registry,
  });
  assert.equal(plan2.planResult.ok, true);
  assert.notEqual(
    plan2.plannedSteps[0].id,
    firstId,
    `Expected Norn to pivot away from repeatedly failing ${firstId}`,
  );
});

test('Task 3.4 Core: BeliefLedger low-confidence rumor triggers learn_request_source', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      tags: ['root'],
      content: 'Root node.',
      fields: { role: 'Root' },
    },
  });

  const ledger = createBeliefLedger();
  ledger.recordObservation({
    entity: 'Cold Fusion Cell',
    key: 'efficiency',
    value: 'excess_heat_claimed',
    sourceDoc: 'rumor-forum-thread',
    sourceTier: 'rumor',
    spanStart: 0,
    spanEnd: 24,
  });

  const world = engine.store.getWorld('default');
  const wm = buildLearningWorkingMemory(world, undefined, ledger);
  assert.equal(wm.facts.low_confidence_beliefs_present, true);
  assert.equal(wm.facts.learning_gaps_present, true);

  const registry = createActionRegistry();
  registerLearningActions(registry);
  const woven = weaveNornFate({
    actorName: 'Odin',
    tags: wm.recommendedTags,
    domain: 'cognitive',
    facts: wm.facts,
    goal: LEARNING_GOAL_CLOSE_GAP,
    actionRegistry: registry,
  });
  assert.equal(woven.planResult.ok, true);
  assert.equal(woven.plannedSteps[0].id, 'learn_request_source');
});

test('Task 3.4 HTTP: /api/norn/plan uses real vault gaps and /api/norn/learn executes one staged step + auto-records ActionRegistry outcome', async () => {
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Clean vault has no fake gaps or forced learning goal
    const cleanPlan = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {},
    });
    assert.equal(cleanPlan.status, 200);
    assert.equal(cleanPlan.data.ok, true);
    assert.equal(cleanPlan.data.learningNeeded, false);
    assert.equal(cleanPlan.data.result.facts.tbd_gaps_present, false);
    assert.equal(cleanPlan.data.result.facts.threat_detected, false);
    assert.equal(cleanPlan.data.nextLearningAction, null);

    // 2. Add a card with both an unlinked [[Hippocampus]] mention and missing/[TBD] field
    const createRes = await requestJson(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        nuid: 'ODIN-CON-SYNAPSE-FE-SYD',
        title: 'Long Term Potentiation',
        sig: 'CON',
        tags: ['neuroscience'],
        content: 'Long Term Potentiation strengthens synapses in [[Hippocampus]] during memory consolidation.',
        fields: {
          mechanism: '[TBD: Which NMDA receptor subunit dominates?]',
        },
        mode: 'discovery',
      },
    });
    assert.equal(createRes.status, 200);
    const beforeState = await requestJson(baseUrl, '/api/state');
    const cardCountBefore = beforeState.data.cards.length;
    const linkCountBefore = beforeState.data.links.length;

    // 3. Ask Norn "What should we learn?"
    const gapPlan = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {},
    });
    assert.equal(gapPlan.status, 200);
    assert.equal(gapPlan.data.learningNeeded, true);
    assert.equal(gapPlan.data.result.facts.tbd_gaps_present, true);
    assert.equal(gapPlan.data.result.planResult.ok, true);
    assert.ok(gapPlan.data.nextLearningAction);
    assert.ok(LEARNING_ACTION_IDS.includes(gapPlan.data.nextLearningAction.id));
    assert.ok(gapPlan.data.workingMemorySummary.unlinkedMentionCount >= 1);

    // 4. Execute ONE staged learning step (stage-for-review, no unattended canon card/link writes)
    const step1 = await requestJson(baseUrl, '/api/norn/learn', {
      method: 'POST',
      body: {},
    });
    assert.equal(step1.status, 200);
    assert.equal(step1.data.ok, true);
    assert.equal(step1.data.executed, true);
    assert.equal(step1.data.stageOnly, true);
    assert.equal(step1.data.canonMutated, false);
    assert.ok(LEARNING_ACTION_IDS.includes(step1.data.actionId));
    assert.equal(step1.data.outcome.successCount, 1);
    assert.ok(step1.data.stagedItem && step1.data.stagedItem.stageOnly === true);

    const afterStep1State = await requestJson(baseUrl, '/api/state');
    assert.equal(afterStep1State.data.cards.length, cardCountBefore, 'staged learning step must not auto-create canon cards');
    assert.equal(afterStep1State.data.links.length, linkCountBefore, 'staged learning step must not auto-create canon links');

    // 5. Verify ActionRegistry recorded outcome automatically (without manual /api/actions/outcome call)
    const actionsRes = await requestJson(baseUrl, '/api/actions');
    assert.equal(actionsRes.status, 200);
    const executedRec = actionsRes.data.actions.find((a) => a.id === step1.data.actionId);
    assert.ok(executedRec, 'Executed learning action must appear in /api/actions');
    assert.equal(executedRec.successCount, 1);
    assert.ok(executedRec.recentOutcomes.length >= 1);

    // 6. Additional steps progress through unique gaps without duplicating staged whisper IDs, then verify staged items
    const seenStagedKeys = new Set([step1.data.stagedItem.whisperId]);
    let verifiedStep = null;
    for (let i = 0; i < 6; i += 1) {
      const nextStep = await requestJson(baseUrl, '/api/norn/learn', {
        method: 'POST',
        body: {},
      });
      assert.equal(nextStep.status, 200);
      assert.equal(nextStep.data.stageOnly, true);
      assert.equal(nextStep.data.canonMutated, false);
      if (!nextStep.data.executed) break;
      assert.ok(LEARNING_ACTION_IDS.includes(nextStep.data.actionId));
      assert.ok(nextStep.data.outcome.successCount >= 1);
      if (nextStep.data.actionId === 'learn_verify_staged') {
        verifiedStep = nextStep.data;
        break;
      }
      assert.ok(
        !seenStagedKeys.has(nextStep.data.stagedItem.whisperId),
        `Norn should not re-stage already staged gap ${nextStep.data.stagedItem.whisperId}`,
      );
      seenStagedKeys.add(nextStep.data.stagedItem.whisperId);
    }
    assert.ok(verifiedStep, 'Expected Norn to verify staged proposals once open unasked gaps are staged');
    assert.equal(verifiedStep.stagedItem.verifiedByNorn, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
