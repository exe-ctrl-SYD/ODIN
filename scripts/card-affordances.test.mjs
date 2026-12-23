// Task 3.6b: Cards as Sims-style SmartObjectAffordances in Norn working memory and server planning.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  LEARNING_GOAL_CLOSE_GAP,
  buildLearningWorkingMemory,
  buildVaultCardAffordanceRegistry,
  createEngine,
  createInMemoryStore,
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

test('Task 3.6b Core: 2-card vault advertises card affordances into weaveNornFate working memory', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      tags: ['odin-core', 'root'],
      content: 'Protected root anchor.',
      fields: { odin_system_protected: true, status: '[TBD]' },
    },
  });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CON-AXON-FE-SYD',
      title: 'Axon',
      sig: 'CON',
      type: 'CON',
      tags: ['neuroscience'],
      content: 'Axon propagates signals along [[Myelin Sheath]].',
      fields: {
        conduction_velocity: '[TBD: Typical myelinated speed?]',
        source_doc: 'neuro-ch2.pdf',
        source_start: '12',
        source_end: '96',
      },
    },
  });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CON-HIPP-FE-SYD',
      title: 'Hippocampus',
      sig: 'CON',
      type: 'CON',
      tags: ['neuroscience'],
      content: 'Consolidates declarative memories.',
      fields: {
        merge_candidates: 'Hippocampal Formation',
        source_doc: 'neuro-ch2.pdf',
      },
    },
  });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CON-COLD-FE-SYD',
      title: 'Archived Draft',
      sig: 'CON',
      type: 'CON',
      tags: ['cold-storage'],
      content: 'Draft [[Phantom Target]] retired to cold storage.',
      fields: { status: 'cold', cold_storage: 'true', role: '[TBD]' },
    },
  });

  const world = engine.store.getWorld('default');
  const wm = buildLearningWorkingMemory(world);
  const bundle = buildVaultCardAffordanceRegistry(world);

  const kinds = new Set(bundle.affordances.map((a) => a.kind));
  assert.ok(kinds.has('ask_missing_field'));
  assert.ok(kinds.has('propose_link'));
  assert.ok(kinds.has('open_source_span'));
  assert.ok(kinds.has('merge_candidate_review'));

  assert.equal(
    bundle.affordances.some((a) => a.objectNuid === 'ODIN-RUNE-ROOT-FE-SYD'),
    false,
    'Protected system root must not advertise affordances',
  );
  assert.equal(
    bundle.affordances.some((a) => a.objectNuid === 'ODIN-CON-COLD-FE-SYD'),
    false,
    'Cold-storage card must not advertise affordances',
  );

  // Verify alias collision adds merge_candidate_review when an alias matches another active card
  const storeAlias = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engineAlias = createEngine({ store: storeAlias });
  engineAlias.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-CON-A-FE-SYD', title: 'Dopamine', sig: 'CON', content: 'Catecholamine neurotransmitter.' },
  });
  engineAlias.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-CON-B-FE-SYD', title: 'Catecholamine', sig: 'CON', content: 'Monoamine family.' },
  });
  engineAlias.commands.alias.noteSurface({
    actor: 'creator:odin',
    targetNuid: 'ODIN-CON-A-FE-SYD',
    surface: 'Catecholamine',
    scope: 'CON',
  });
  const aliasBundle = buildVaultCardAffordanceRegistry(engineAlias.store.getWorld('default'));
  assert.ok(
    aliasBundle.affordances.some(
      (a) => a.kind === 'merge_candidate_review' && a.objectNuid === 'ODIN-CON-A-FE-SYD' && a.aliasSurface === 'Catecholamine',
    ),
    'Colliding alias surface should advertise merge_candidate_review affordance',
  );

  const woven = weaveNornFate({
    actorName: 'Odin',
    targetName: wm.summary.topTargetTitle ?? 'Axon',
    tags: ['#learn'],
    domain: 'cognitive',
    facts: wm.facts,
    goal: LEARNING_GOAL_CLOSE_GAP,
    affordanceRegistry: bundle.registry,
  });

  const smartWmItems = woven.workingMemory.filter((entry) => entry.category === 'smart_object');
  assert.ok(smartWmItems.length >= 4, 'Expected real card smart_object entries in Norn working memory');
  for (const item of smartWmItems) {
    assert.ok(item.key.startsWith('affordance_'), `Expected affordance_* key, got ${item.key}`);
    assert.equal(woven.facts[item.key], true);
    assert.ok(item.targetEntity === 'Axon' || item.targetEntity === 'Hippocampus');
  }

  // Goal targeting card_source_span_opened should select Axon's UseSmartObject affordance
  const spanPlan = weaveNornFate({
    actorName: 'Odin',
    targetName: 'Axon',
    tags: ['#learn'],
    domain: 'cognitive',
    facts: wm.facts,
    goal: {
      id: 'goal_open_axon_span',
      desiredFacts: [{ fact: 'card_source_span_opened', operator: 'equals', value: true }],
    },
    affordanceRegistry: bundle.registry,
  });
  assert.equal(spanPlan.planResult.ok, true);
  assert.equal(spanPlan.plannedSteps[0]?.primitive, 'UseSmartObject');
  assert.ok(spanPlan.plannedSteps[0]?.id.startsWith('open_source_span_axon'));
  assert.ok(spanPlan.plannedSteps[0]?.label.includes('Axon'));
});

test('Task 3.6b HTTP: /api/norn/plan and /api/norn/learn surface affordance_* keys and stage card actions', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-36b-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession } = serverMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Two-card fixture with missing field, unlinked mention, source span, and merge candidate
    const commitRes = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        batchId: 'test-36b-batch-1',
        source: 'neuro-ch4.pdf',
        cards: [
          {
            nuid: 'ODIN-CON-LTP36B-FE-SYD',
            title: 'Long Term Potentiation',
            sig: 'CON',
            tags: ['neuroscience'],
            content: 'Persistent strengthening of synapses inside [[Hippocampus]].',
            fields: {
              mechanism: '[TBD: Dominant receptor?]',
              source_doc: 'neuro-ch4.pdf',
              source_start: '0',
              source_end: '64',
            },
          },
          {
            nuid: 'ODIN-CON-PLAST36B-FE-SYD',
            title: 'Synaptic Plasticity',
            sig: 'CON',
            tags: ['neuroscience'],
            content: 'Activity-dependent change in synaptic efficacy.',
            fields: {
              merge_candidates: 'Neural Plasticity',
              source_doc: 'neuro-ch4.pdf',
            },
          },
        ],
        links: [],
      },
    });
    assert.equal(commitRes.status, 200);

    const planRes = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {},
    });
    assert.equal(planRes.status, 200);
    assert.equal(planRes.data.ok, true);
    assert.equal(planRes.data.learningNeeded, true);

    const smartItems = planRes.data.result.workingMemory.filter((w) => w.category === 'smart_object');
    assert.ok(smartItems.length >= 3, 'Expected smart_object affordance_* entries from real vault cards');
    for (const sItem of smartItems) {
      assert.ok(sItem.key.startsWith('affordance_'));
      assert.equal(planRes.data.result.facts[sItem.key], true);
      assert.ok(
        sItem.targetEntity === 'Long Term Potentiation' || sItem.targetEntity === 'Synaptic Plasticity',
      );
    }
    assert.ok(Array.isArray(planRes.data.cardAffordances) && planRes.data.cardAffordances.length >= 3);
    assert.ok(planRes.data.matchedCardAffordance?.objectTitle);

    // Explicitly plan for open_source_span affordance over HTTP
    const spanPlanRes = await requestJson(baseUrl, '/api/norn/plan', {
      method: 'POST',
      body: {
        goal: {
          id: 'goal_open_span_http',
          desiredFacts: [{ fact: 'card_source_span_opened', operator: 'equals', value: true }],
        },
      },
    });
    assert.equal(spanPlanRes.status, 200);
    assert.equal(spanPlanRes.data.result.planResult.ok, true);
    assert.equal(spanPlanRes.data.result.plannedSteps[0]?.primitive, 'UseSmartObject');
    assert.ok(spanPlanRes.data.result.plannedSteps[0]?.id.startsWith('open_source_span_'));
    assert.equal(spanPlanRes.data.matchedCardAffordance?.kind, 'open_source_span');

    // 2. Merge-candidate-only fixture: GOAP plans UseSmartObject directly and /api/norn/learn stages review without mutating canon
    resetIngestSession();
    const mergeCommit = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        batchId: 'test-36b-batch-merge',
        source: 'neuro-ch4.pdf',
        cards: [
          {
            nuid: 'ODIN-CPT-DOPA36B-FE-SYD',
            title: 'Dopamine Reward',
            sig: 'CPT',
            type: 'CPT',
            content: 'Signals reward prediction error across striatal circuits.',
            fields: {
              cpt_term: 'Dopamine Reward',
              cpt_definition: 'Prediction-error signaling across striatal dopaminergic projections.',
              cpt_scope_domain: 'neuroscience',
              cpt_not_to_be_confused_with: 'Serotonin Baseline',
              cpt_key_properties: 'Phasic firing burst',
              cpt_examples: 'Pavlovian reward cue learning',
              cpt_counterexamples: 'Motor tonic drift',
              cpt_origin: 'Schultz 1997',
              cpt_related_concepts: 'Reinforcement Learning',
              cpt_applications: 'Temporal difference learning',
              cpt_open_questions_debates: 'Slow ramp vs phasic burst encoding',
              merge_candidates: 'Dopamine Pathway',
              source_doc: 'neuro-ch4.pdf',
            },
          },
        ],
        links: [],
      },
    });
    assert.equal(mergeCommit.status, 200);

    const beforeState = await requestJson(baseUrl, '/api/state');
    const cardCountBefore = beforeState.data.cards.length;

    const mergeLearn = await requestJson(baseUrl, '/api/norn/learn', {
      method: 'POST',
      body: {},
    });
    assert.equal(mergeLearn.status, 200);
    assert.equal(mergeLearn.data.ok, true);
    assert.equal(mergeLearn.data.executed, true);
    assert.equal(mergeLearn.data.stageOnly, true);
    assert.equal(mergeLearn.data.canonMutated, false);
    assert.ok(mergeLearn.data.actionId.startsWith('merge_candidate_review_'));
    assert.equal(mergeLearn.data.matchedCardAffordance?.kind, 'merge_candidate_review');
    assert.equal(mergeLearn.data.matchedCardAffordance?.objectTitle, 'Dopamine Reward');
    assert.equal(mergeLearn.data.stagedItem?.kind, 'merge_candidate_review');
    assert.equal(mergeLearn.data.stagedItem?.stageOnly, true);
    assert.equal(mergeLearn.data.outcome?.successCount, 1);

    const afterState = await requestJson(baseUrl, '/api/state');
    assert.equal(afterState.data.cards.length, cardCountBefore, 'Stage-only merge review must not mutate canon');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('Phase 0 Security & Slot Budgets: fail-closed role check, live blockers, whyBlocked receipts & balanced slots', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-SEALED',
      title: 'Secret Blueprint',
      sig: 'OBJ',
      type: 'OBJ',
      tags: ['#sealed'],
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
      content: 'Classified schematic.',
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-PUBLIC',
      title: 'Errand Truck',
      sig: 'OBJ',
      type: 'OBJ',
      tags: ['#driving_errand', '#archer'],
      content: 'Vehicle ready for errands.',
      fields: {
        fuel_level: '[TBD: current tank level?]',
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-FUEL',
      title: 'Diesel Tank',
      sig: 'OBJ',
      type: 'OBJ',
      content: 'Backup diesel reservoir.',
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'L-TRUCK-FUEL',
      sourceNuid: 'CARD-PUBLIC',
      targetNuid: 'CARD-FUEL',
      relationshipType: 'powered_by',
      direction: 'forward',
      axis: 'causal',
    },
  });

  const world = engine.store.getWorld('default');

  // 1. P0 Fail-closed: role undefined or observer spoofing 'creator:' NEVER sees sealed cards
  const noRole = buildVaultCardAffordanceRegistry(world, { observer: 'anon:1' });
  assert.ok(!noRole.affordances.some((a) => a.objectNuid === 'CARD-SEALED'), 'role:undefined must fail closed');
  const spoofed = buildVaultCardAffordanceRegistry(world, { observer: 'creator:spoof', role: 'external' });
  assert.ok(!spoofed.affordances.some((a) => a.objectNuid === 'CARD-SEALED'), 'creator:spoof must fail closed');
  const creator = buildVaultCardAffordanceRegistry(world, { observer: 'creator:odin', role: 'creator' });
  assert.ok(creator.affordances.some((a) => a.objectNuid === 'CARD-SEALED'), 'Explicit creator sees sealed card');

  // 2. Live blockers prune #driving_errand action and emit whyBlocked receipt
  const blocked = buildVaultCardAffordanceRegistry(world, {
    observer: 'player:alice',
    role: 'player',
    activeBlockers: ['car_in_shop'],
    maxPerCard: 4,
  });
  assert.ok(!blocked.affordances.some((a) => a.actionId === '@ACT:drive_errand'));
  assert.ok(blocked.whyBlocked.some((r) => r.actionId === '@ACT:drive_errand' && r.blockedBy.includes('car_in_shop')));

  // 3. Balanced slot budget: even with maxPerCard=3 and 6 #archer tag actions, ask_missing_field & link_relation_affordance keep slots
  const kinds = new Set(blocked.affordances.filter((a) => a.objectNuid === 'CARD-PUBLIC').map((a) => a.kind));
  assert.ok(kinds.has('ask_missing_field'), 'Balanced budget must reserve ask_missing_field slot');
  assert.ok(kinds.has('link_relation_affordance'), 'Balanced budget must reserve link_relation_affordance slot');
  assert.ok(kinds.has('tag_dynamic_action'), 'Remaining slots hold tag_dynamic_action');
});
