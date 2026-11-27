// Task 3.6c: Valkyrie forks as the SquadTacticsBoard + rejected/accepted fork outcomes updating ActionRegistry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  SquadTacticsBoard,
  VALKYRIE_FORK_GOAL,
  coordinateValkyrieSquadAgent,
  createActionRegistry,
  recordValkyrieForkOutcomes,
  registerValkyrieStrategyActions,
  weaveNornFate,
} from '../packages/core/dist/index.js';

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

test('Task 3.6c Core: SquadTacticsBoard claims prevent two agents owning the same goal and share blackboard facts', () => {
  const board = new SquadTacticsBoard();
  const registry = createActionRegistry();
  registerValkyrieStrategyActions(registry);

  const candidateGoals = [
    {
      id: 'goal_gap_alpha',
      desiredFacts: [{ fact: 'fork_resolution_found', operator: 'truthy' }],
    },
    {
      id: 'goal_gap_beta',
      desiredFacts: [{ fact: 'fork_resolution_found', operator: 'truthy' }],
    },
  ];

  const skuldCoord = coordinateValkyrieSquadAgent({
    squadBoard: board,
    squadId: 'valkyrie-squad-1',
    agentId: 'valkyrie:skuld',
    targetName: 'Neurovascular Unit',
    candidateGoals,
    sharedFacts: { bridge_blocked: true },
    actionRegistry: registry,
    currentTick: 10,
  });

  assert.equal(skuldCoord.claimedGoalId, 'goal_gap_alpha');
  assert.deepEqual(skuldCoord.claimRejectedGoalIds, []);
  assert.equal(skuldCoord.selectedGoalId, 'goal_gap_alpha');

  const eirCoord = coordinateValkyrieSquadAgent({
    squadBoard: board,
    squadId: 'valkyrie-squad-1',
    agentId: 'valkyrie:eir',
    targetName: 'Neurovascular Unit',
    candidateGoals,
    actionRegistry: registry,
    currentTick: 12,
  });

  assert.deepEqual(eirCoord.claimRejectedGoalIds, ['goal_gap_alpha']);
  assert.equal(eirCoord.claimedGoalId, 'goal_gap_beta');
  assert.equal(eirCoord.selectedGoalId, 'goal_gap_beta');
  assert.equal(eirCoord.plan.facts.bridge_blocked, true);
  assert.ok(
    eirCoord.plan.workingMemory.some(
      (wm) => wm.key === 'bridge_blocked' && wm.category === 'squad_blackboard',
    ),
  );
});

test('Task 3.6c Core: rejected/null fork outcome raises ActionRegistry cost and steers next weaveNornFate plan', () => {
  const registry = createActionRegistry();
  const board = new SquadTacticsBoard();
  registerValkyrieStrategyActions(registry);

  // Baseline: cheapest strategy is valkyrie_skuld_explore (cost=1.0)
  const beforePlan = weaveNornFate({
    actorName: 'Skuld',
    targetName: 'Neurovascular Unit',
    tags: ['#research'],
    domain: 'cognitive',
    facts: { fork_exploration_ready: true },
    goal: VALKYRIE_FORK_GOAL,
    actionRegistry: registry,
    squadBoard: board,
    squadId: 'sq-adapt',
    currentTick: 1,
  });
  assert.equal(beforePlan.planResult.ok, true);
  assert.equal(beforePlan.plannedSteps[0]?.id, 'valkyrie_skuld_explore');

  // Record a rejected Skuld fork attempt
  const recorded = recordValkyrieForkOutcomes({
    registry,
    squadBoard: board,
    squadId: 'sq-adapt',
    focalNuid: 'ODIN-CON-NVU-FE-SYD',
    tick: 2,
    outcomes: [
      {
        branchId: 'skuld-r1-proposal',
        actor: 'valkyrie:skuld',
        goalId: VALKYRIE_FORK_GOAL.id,
        ok: false,
        reason: 'Forbidden field mutation violated Heimdall boundary',
        blockedFields: ['secret_key'],
      },
    ],
  });
  assert.equal(recorded.recorded.length, 1);
  assert.equal(recorded.recorded[0].actionId, 'valkyrie_skuld_explore');
  assert.equal(recorded.recorded[0].failureCount, 1);
  assert.ok(
    recorded.recorded[0].effectiveCost > 1.4,
    `Expected failed Skuld cost > 1.4, got ${recorded.recorded[0].effectiveCost}`,
  );

  // Next weaveNornFate plan sees higher cost on valkyrie_skuld_explore and picks valkyrie_eir_repair (1.4)
  const afterPlan = weaveNornFate({
    actorName: 'Eir',
    targetName: 'Neurovascular Unit',
    tags: ['#research'],
    domain: 'cognitive',
    facts: { fork_exploration_ready: true },
    goal: VALKYRIE_FORK_GOAL,
    actionRegistry: registry,
    squadBoard: board,
    squadId: 'sq-adapt',
    currentTick: 3,
  });
  assert.equal(afterPlan.planResult.ok, true);
  assert.equal(afterPlan.plannedSteps[0]?.id, 'valkyrie_eir_repair');
  assert.equal(afterPlan.facts.dead_end_valkyrie_skuld_explore, true);
  assert.equal(afterPlan.facts.blocked_fields_detected, true);
});

test('Task 3.6c HTTP: /api/valkyrie/fork, /api/swarm, and /api/cherry-pick coordinate claims and adapt Norn costs', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-36c-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession } = serverMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const commitRes = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        batchId: 'test-36c-batch',
        source: 'neuro-study',
        cards: [
          {
            nuid: 'ODIN-CON-FORK36C-FE-SYD',
            title: 'Neurovascular Unit',
            sig: 'CON',
            content: 'Couples neuronal activity to local cerebral blood flow.',
            fields: {
              secret_key: 'classified-protocol-hash',
              source_doc: 'neuro-study',
            },
          },
        ],
        links: [],
      },
    });
    assert.equal(commitRes.status, 200);

    // Baseline plan before any fork failure chooses valkyrie_skuld_explore
    const baselinePlan = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {
        goal: VALKYRIE_FORK_GOAL,
        facts: { fork_exploration_ready: true },
        tags: ['#research'],
      },
    });
    assert.equal(baselinePlan.status, 200);
    assert.equal(baselinePlan.data.result.plannedSteps[0]?.id, 'valkyrie_skuld_explore');

    // Fork 1 (Skuld) hits forbidden field in round 1 and holds claim on goal_gap_shared
    const fork1 = await requestJson(baseUrl, '/api/valkyrie/fork', {
      method: 'POST',
      body: {
        focalNuid: 'ODIN-CON-FORK36C-FE-SYD',
        squadId: 'sq-http-36c',
        agentId: 'valkyrie:skuld',
        goalId: 'goal_gap_shared',
        forbiddenFields: ['secret_key'],
        proposedWrites: { secret_key: 'attempt-leak' },
        maxRounds: 1,
        autoCanonicalizeOnPass: false,
      },
    });
    assert.equal(fork1.status, 200);
    assert.equal(fork1.data.fork.squadCoordination.claimedGoalId, 'goal_gap_shared');
    const skuldOutcome = fork1.data.fork.recordedOutcomes.find(
      (o) => o.actionId === 'valkyrie_skuld_explore' && o.ok === false,
    );
    assert.ok(skuldOutcome, 'Expected rejected Skuld fork branch outcome to be recorded');
    assert.ok(skuldOutcome.failureCount >= 1);
    assert.ok(skuldOutcome.effectiveCost > 1.4);

    // Fork 2 (Eir) on the same squad/goal cannot claim goal_gap_shared and sees adapted cost selecting Eir
    const fork2 = await requestJson(baseUrl, '/api/valkyrie/fork', {
      method: 'POST',
      body: {
        focalNuid: 'ODIN-CON-FORK36C-FE-SYD',
        squadId: 'sq-http-36c',
        agentId: 'valkyrie:eir',
        goalId: 'goal_gap_shared',
        maxRounds: 1,
        autoCanonicalizeOnPass: false,
      },
    });
    assert.equal(fork2.status, 200);
    assert.ok(fork2.data.fork.squadCoordination.claimRejectedGoalIds.includes('goal_gap_shared'));
    assert.notEqual(fork2.data.fork.squadCoordination.claimedGoalId, 'goal_gap_shared');
    assert.equal(fork2.data.fork.squadCoordination.selectedActionId, 'valkyrie_eir_repair');

    // Subsequent Norn plan avoids failed valkyrie_skuld_explore and picks valkyrie_eir_repair
    const adaptedPlan = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {
        goal: VALKYRIE_FORK_GOAL,
        facts: { fork_exploration_ready: true },
        tags: ['#research'],
      },
    });
    assert.equal(adaptedPlan.status, 200);
    assert.equal(adaptedPlan.data.result.plannedSteps[0]?.id, 'valkyrie_eir_repair');

    const actionsRes = await requestJson(baseUrl, '/api/actions');
    assert.equal(actionsRes.status, 200);
    const skuldAct = actionsRes.data.actions.find((a) => a.id === 'valkyrie_skuld_explore');
    assert.ok(skuldAct && skuldAct.failureCount >= 1);
    assert.ok(skuldAct.reliability.effectiveCost > 1.4);

    // Swarm + Cherry-pick records a positive outcome and releases squad claim
    const swarmRes = await requestJson(baseUrl, '/api/swarm', {
      method: 'POST',
      body: {
        focalNuid: 'ODIN-CON-FORK36C-FE-SYD',
        squadId: 'sq-swarm-36c',
        forbiddenFields: ['secret_key'],
        proposedWrites: { secret_key: 'blocked', safe_note: 'verified' },
      },
    });
    assert.equal(swarmRes.status, 200);
    assert.equal(swarmRes.data.squadCoordination.squadId, 'sq-swarm-36c');
    assert.equal(swarmRes.data.squadCoordination.claims[0]?.claimedGoalId, 'goal_valkyrie_fork_resolution');
    assert.ok(swarmRes.data.squadCoordination.claims[1]?.claimRejectedGoalIds.includes('goal_valkyrie_fork_resolution'));

    const pickRes = await requestJson(baseUrl, '/api/cherry-pick', {
      method: 'POST',
      body: {},
    });
    assert.equal(pickRes.status, 200);
    assert.ok(Array.isArray(pickRes.data.recordedOutcomes) && pickRes.data.recordedOutcomes.length === 1);
    assert.equal(pickRes.data.recordedOutcomes[0].ok, true);
    assert.ok(pickRes.data.recordedOutcomes[0].successCount >= 1);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
