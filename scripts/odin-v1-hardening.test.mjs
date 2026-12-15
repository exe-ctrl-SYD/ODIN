// @target: /scripts/odin-v1-hardening.test.mjs [new file] | @lang: javascript | @theory: Epistemic Security, Control Theory & Determinism
// @intent: Regression suite verifying ODIN v1.0.0 hardening across Heimdall boundaries, BeliefLedger, LoreScript fixed-point math, GOAP optimality, Huginn/Muninn, WorldRegistry snapshots, and durable Valkyrie @SCOPE lessons.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CognitiveSymbolTable,
  FactArena,
  FactStatus,
  FractalTopologyIndex,
  HuginnNavigator,
  NodeBoundaryTable,
  WorldRegistry,
  buildScopeLessonsPromptContext,
  clusterPersonalNames,
  createBeliefLedger,
  createEngine,
  evaluateLoreScript,
  extractCognitiveNode,
  filterCardForObserver,
  parseAndEvaluateInteger,
  parseValkyrieScopeLessons,
  planGoal,
  projectCognitiveNodeForObserver,
  propagateContainerRollups,
  repairHubRoutesWithDStarLite,
  selectDrive,
} from '../packages/core/dist/index.js';
import {
  distillSwarmWaveLessonsToCore,
  getValkyrieScopeLessons,
  runSpeculativeSwarm,
} from '../packages/swarm/dist/index.js';

test('Heimdall filters component secrets, enforces runtime NodeBoundaryTable seals, masks sealed TBD counts, and blocks secret containment edges', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ROOM-SEALED',
      title: 'Sealed Vault',
      sig: 'PLC',
      fields: { status: 'locked' },
      components: {
        'core.Secrets': {
          def: 'core.Secrets',
          version: 1,
          layer: 'authored',
          fields: { vault_code: '9912' },
        },
        'core.Hooks': {
          def: 'core.Hooks',
          version: 1,
          layer: 'authored',
          fields: { author_plot_hook: 'trapdoor opens in act 3' },
        },
        'core.Identity': {
          def: 'core.Identity',
          version: 1,
          layer: 'authored',
          fields: { name: 'Sealed Vault' },
        },
      },
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ITEM-INSIDE',
      title: 'Secret Blueprint',
      sig: 'ITM',
      parentPlaceNuid: 'ROOM-SEALED',
      content: '$UnknownCode = [TBD]\n[[ROOM-SEALED]] <<contains<< [[ITEM-INSIDE]]',
      fields: { clearance_note: 'secret override' },
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'OBS-1',
      title: 'Outsider',
      sig: 'CHA',
      fields: {},
    },
    mode: 'discovery',
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-secret-parent',
      sourceNuid: 'ROOM-SEALED',
      targetNuid: 'ITEM-INSIDE',
      relationshipType: 'contains',
      isSecret: true,
    },
    mode: 'discovery',
  });

  const world = engine.store.getWorld('default');
  world.epistemicEvents.push({
    id: 'ev-obs-vault',
    kind: 'observed',
    observerNuid: 'OBS-1',
    subjectNuid: 'ROOM-SEALED',
    tick: 1,
  });

  // 1. filterCardForObserver removes core.Hooks and hidden core.Secrets for outsider
  const filtered = filterCardForObserver(world, world.cards.get('ROOM-SEALED'), {
    observer: 'OBS-1',
    role: 'npc-agent',
  });
  assert.ok(filtered);
  assert.equal(filtered.components['core.Secrets'].fields.vault_code, undefined);
  assert.equal(filtered.components['core.Hooks'].fields.author_plot_hook, undefined);
  assert.equal(filtered.components['core.Identity'].fields.name, 'Sealed Vault');

  // 2. Runtime NodeBoundaryTable dynamically seals a card whose rawCard.boundary is open
  const symbols = new CognitiveSymbolTable();
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();
  const vaultId = symbols.internEntity('ROOM-SEALED');
  boundaries.setBoundary(vaultId, { state: 'sealed', epistemicPermMilli: 0 });
  boundaries.setSelfMetrics(vaultId, { tbdSelfCount: 2, riskSelfMilli: 500 });

  const rtSealed = projectCognitiveNodeForObserver(
    world,
    'ROOM-SEALED',
    { observer: 'OBS-1', role: 'npc-agent' },
    { topology, boundaries },
  );
  assert.ok(rtSealed);
  assert.equal(rtSealed.boundary.state, 'sealed');
  assert.deepEqual(rtSealed.topology.childrenByAxis, {});
  assert.deepEqual(rtSealed.state.unresolvedTbd, []);

  // 3. Static sealed container without NodeBoundaryTable masks rolledUpTbdCount and tbdUncertaintyMilli
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'BOX-STATIC',
      title: 'Static Sealed Box',
      sig: 'PLC',
      content: '$SecretVar = [TBD]',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      fields: {},
    },
    mode: 'discovery',
  });
  world.epistemicEvents.push({
    id: 'ev-obs-static',
    kind: 'observed',
    observerNuid: 'OBS-1',
    subjectNuid: 'BOX-STATIC',
    tick: 2,
  });
  const staticMasked = projectCognitiveNodeForObserver(world, 'BOX-STATIC', {
    observer: 'OBS-1',
    role: 'npc-agent',
  });
  assert.ok(staticMasked);
  assert.equal(staticMasked.boundary.rolledUpTbdCount, 0);
  assert.equal(staticMasked.kinetics.influence.tbdUncertaintyMilli, 0);

  // 4. Secret containment edge is omitted from childrenByAxis even if target is otherwise visible
  world.epistemicEvents.push({
    id: 'ev-obs-item',
    kind: 'observed',
    observerNuid: 'OBS-1',
    subjectNuid: 'ITEM-INSIDE',
    tick: 3,
  });
  const openVault = projectCognitiveNodeForObserver(world, 'ROOM-SEALED', {
    observer: 'OBS-1',
    role: 'npc-agent',
  });
  assert.ok(openVault);
  assert.equal(
    (openVault.topology.childrenByAxis.spatial ?? []).includes('ITEM-INSIDE'),
    false,
  );
});

test('propagateContainerRollups blocks descendant causal risk across an intermediate isolated container', () => {
  const symbols = new CognitiveSymbolTable();
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();

  const grand = symbols.internEntity('GRAND');
  const mid = symbols.internEntity('MID-ISOLATED');
  const child = symbols.internEntity('CHILD-RISK');

  boundaries.setBoundary(grand, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
  boundaries.setBoundary(mid, { state: 'isolated', epistemicPermMilli: 0, causalPermMilli: 0 });
  boundaries.setBoundary(child, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
  boundaries.setSelfMetrics(child, { tbdSelfCount: 0, riskSelfMilli: 900 });

  topology.addEdge({ source: 'GRAND', target: 'MID-ISOLATED', relType: 'contains', direction: 'forward' });
  topology.addEdge({ source: 'MID-ISOLATED', target: 'CHILD-RISK', relType: 'contains', direction: 'forward' });

  propagateContainerRollups(topology, boundaries);
  assert.equal(boundaries.getBoundary(grand).riskRollupMilli, 0);
});

test('BeliefLedger preserves Sleep confidence revisions and keeps primary supported value on contradiction', () => {
  const arena = new FactArena();
  const ledger = createBeliefLedger({ arena });

  const first = ledger.recordObservation({
    entity: 'Reactor',
    key: 'coolant_state',
    value: 'nominal',
    sourceDoc: 'sensor-log-a.md',
    sourceTier: 'primary_text',
  });
  assert.ok(first);
  const initialConf = first.confidenceMilli;

  const disputed = ledger.recordObservation({
    entity: 'Reactor',
    key: 'coolant_state',
    value: 'leaking',
    sourceDoc: 'rumor-b.md',
    sourceTier: 'secondary_note',
    stance: 'contradict',
  });
  assert.ok(disputed);
  assert.equal(disputed.disputed, true);
  assert.equal(disputed.value, 'nominal');

  ledger.syncRevisionFromSleep({
    entity: 'Reactor',
    key: 'coolant_state',
    value: 'nominal',
    confidenceMilli: Math.min(1000, initialConf + 180),
    status: FactStatus.ASSERTED,
    sourceDoc: 'sleep-audit.md',
  });

  const revised = ledger.getBelief('Reactor', 'coolant_state');
  assert.ok(revised);
  assert.equal(revised.status, FactStatus.ASSERTED);
  assert.equal(revised.confidenceMilli, Math.min(1000, initialConf + 180));
});

test('LoreScript fixed-point arithmetic handles mixed int+milli, decimal powers, and milli floor/ceil/round', () => {
  const res = evaluateLoreScript([
    '$Sum = { 1 + 1.5 }',
    '$Diff = { 2.5 - 1 }',
    '$Pow = { 1.5 ** 2 }',
    '$Flr = { floor(1.5) }',
    '$Cil = { ceil(1.5) }',
    '$IntFlr = { floor(5) }',
  ].join('\n'));
  assert.equal(res.bindings.Sum, 2500);
  assert.equal(res.bindings.Diff, 1500);
  assert.equal(res.bindings.Pow, 2250);
  assert.equal(res.bindings.Flr, 1000);
  assert.equal(res.bindings.Cil, 2000);
  assert.equal(res.bindings.IntFlr, 5);

  assert.equal(parseAndEvaluateInteger('1 + 1.5'), 2500);
  assert.equal(parseAndEvaluateInteger('2.5 - 1'), 1500);
  assert.equal(parseAndEvaluateInteger('1.5 ** 2'), 2250);
  assert.equal(parseAndEvaluateInteger('floor(1.5)'), 1000);
  assert.equal(parseAndEvaluateInteger('ceil(1.5)'), 2000);
});

test('planGoal finds minimum total cost across multi-step paths and selectDrive uses fuzzyCurve', () => {
  const res = planGoal({
    entityId: 'agent-1',
    cycle: { contractVersion: 1, id: 'c1', index: 1, seed: 7, elapsedMs: 1 },
    facts: { ready: true },
    goal: { id: 'g-done', desiredFacts: [{ fact: 'done', operator: 'truthy' }] },
    actions: [
      {
        id: 'expensive_direct',
        name: 'Direct Shortcut',
        cost: 5,
        preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
        effects: [{ fact: 'done', operator: 'set', value: true }],
      },
      {
        id: 'cheap_step_1',
        name: 'Prep',
        cost: 1,
        preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
        effects: [{ fact: 'prepped', operator: 'set', value: true }],
      },
      {
        id: 'cheap_step_2',
        name: 'Finish',
        cost: 1,
        preconditions: [{ fact: 'prepped', operator: 'equals', value: true }],
        effects: [{ fact: 'done', operator: 'set', value: true }],
      },
    ],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(
    res.plan.steps.map((s) => s.actionId),
    ['cheap_step_1', 'cheap_step_2'],
  );
  assert.equal(res.plan.totalCost, 2);

  const drivePick = selectDrive(
    [
      {
        id: 'drive_heat',
        goalId: 'goal_cool',
        baseScore: 0,
        considerations: [
          {
            id: 'temp_curve',
            predicate: { fact: 'heat', operator: 'gt', value: 0 },
            fuzzyCurve: { a: 0, b: 0, c: 500, d: 1000 },
            weight: 1,
            scoreWhenTrue: 1,
            scoreWhenFalse: 0,
          },
        ],
      },
    ],
    { heat: 0.25 },
    1,
  );
  assert.ok(drivePick.selected);
  assert.equal(drivePick.selected.goalId, 'goal_cool');
  assert.ok(drivePick.selected.score > 0.2 && drivePick.selected.score < 0.8);
});

test('nameFold refuses conflicting surname merges even when only one full name exists, and extractCognitiveNode keeps sig', () => {
  const folded = clusterPersonalNames([
    { name: 'Elena Vance', sig: 'CHA', context: 'surgeon in orbital ward' },
    { name: 'Vance', sig: 'ORG', context: 'corporate mining syndicate' },
  ]);
  assert.equal(folded.clusters.length, 2);

  const node = extractCognitiveNode({
    id: 'raw-module-99',
    title: 'Telemetry Buffer',
    sig: 'MOD',
    content: '',
    fields: {},
  });
  assert.equal(node.identity.sig, 'MOD');
  assert.match(node.identity.nuid, /-MOD-/);
});

test('Huginn findSpatialPath returns [] on unreachable targets and D* Lite preserves edge direction', () => {
  const nav = new HuginnNavigator();
  const registry = new WorldRegistry(() => 100);
  registry.createEntity('CELL-A');
  registry.createEntity('CELL-B');
  registry.setComponent('CELL-A', 'spatial', {
    entityId: 'CELL-A',
    parentContainerId: 'CELL-A',
    posX: 0,
    posY: 0,
    posZ: 0,
    adjacentEntityIds: [],
    coordinates: [0, 0],
    adjacency: [],
  });
  registry.setComponent('CELL-B', 'spatial', {
    entityId: 'CELL-B',
    parentContainerId: 'CELL-B',
    posX: 100,
    posY: 100,
    posZ: 0,
    adjacentEntityIds: [],
    coordinates: [100, 100],
    adjacency: [],
  });
  assert.deepEqual(nav.findSpatialPath('CELL-A', 'CELL-B', registry), []);

  // Forward-only route from HUB -> A and B -> HUB: HUB cannot reach B backward!
  const cards = new Map([
    ['HUB', { id: 'HUB', nuid: 'HUB', title: 'Hub', sig: 'CPT', tags: [], content: '', fields: {}, version: 1 }],
    ['NODE-A', { id: 'NODE-A', nuid: 'NODE-A', title: 'Node A', sig: 'CPT', tags: [], content: '', fields: {}, version: 1 }],
    ['NODE-B', { id: 'NODE-B', nuid: 'NODE-B', title: 'Node B', sig: 'CPT', tags: [], content: '', fields: {}, version: 1 }],
  ]);
  const links = [
    { id: 'l1', sourceNuid: 'NODE-A', targetNuid: 'HUB', relationshipType: 'feeds', direction: 'forward' },
    { id: 'l2', sourceNuid: 'HUB', targetNuid: 'NODE-B', relationshipType: 'feeds', direction: 'forward' },
  ];
  const rep = repairHubRoutesWithDStarLite({
    cards,
    links,
    dirtyNuids: ['HUB', 'NODE-A', 'NODE-B'],
  });
  // NODE-A -> HUB succeeds (1 route), NODE-B -> HUB fails because l2 is forward HUB -> NODE-B (not bidirectional)
  assert.equal(rep.routesChecked, 2);
  assert.equal(rep.brokenCount, 1);

  // WorldRegistry snapshot preserves knowledgeStore
  registry.setComponent('CELL-A', 'knowledge', {
    entityId: 'CELL-A',
    knownFactIds: ['f1'],
    secretIds: ['s1'],
  });
  const snap = registry.exportSnapshot();
  const restored = new WorldRegistry(() => 200);
  restored.importSnapshot(snap);
  assert.deepEqual(restored.getComponent('CELL-A', 'knowledge'), {
    entityId: 'CELL-A',
    knownFactIds: ['f1'],
    secretIds: ['s1'],
  });
});

test('Terminal-Release Valkyrie Wave 1 distills wins and dead-ends to Core @SCOPE without mutating canon with failed writes', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'SCOPE-ROOT',
      title: 'Coolant Manifold',
      sig: 'MOD',
      fields: { pressure: 'nominal', locked_secret: 'keep-me' },
    },
    mode: 'discovery',
  });

  const hashBeforeSwarm = engine.queries.canonicalHash();
  const wave1 = runSpeculativeSwarm(engine, {
    focalNuid: 'SCOPE-ROOT',
    strategies: [
      {
        branchId: 'skuld-bad',
        name: 'Skuld Unsafe Override',
        actor: 'valkyrie:skuld',
        scopeRootNuid: 'SCOPE-ROOT',
        driveWeights: { curiosity: 1 },
        customDrives: [{ id: 'd_override', goalId: 'g_override', baseScore: 0.9, considerations: [] }],
        facts: { ready: true },
        goals: [{ id: 'g_override', desiredFacts: [{ fact: 'done', operator: 'truthy' }] }],
        customActions: [
          {
            id: 'valkyrie_skuld_explore',
            name: 'Unsafe Probe',
            cost: 1,
            preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
            effects: [{ fact: 'done', operator: 'set', value: true }],
          },
        ],
        candidateWrites: [
          {
            targetNuid: 'SCOPE-ROOT',
            fields: { locked_secret: 'CORRUPTED' },
          },
        ],
        constraints: { forbiddenFields: ['locked_secret'], requirePlanSuccess: true },
      },
      {
        branchId: 'eir-good',
        name: 'Eir Safe Repair',
        actor: 'valkyrie:eir',
        scopeRootNuid: 'SCOPE-ROOT',
        driveWeights: { safety: 1 },
        customDrives: [{ id: 'd_repair', goalId: 'g_repair', baseScore: 0.9, considerations: [] }],
        facts: { ready: true },
        goals: [{ id: 'g_repair', desiredFacts: [{ fact: 'repaired', operator: 'truthy' }] }],
        customActions: [
          {
            id: 'valkyrie_eir_repair',
            name: 'Safe Diagnostic',
            cost: 1,
            preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
            effects: [{ fact: 'repaired', operator: 'set', value: true }],
          },
        ],
        candidateWrites: [
          {
            targetNuid: 'SCOPE-ROOT',
            fields: { diagnostic_status: 'verified' },
          },
        ],
        constraints: { forbiddenFields: ['locked_secret'], requirePlanSuccess: true },
      },
    ],
  });

  assert.equal(wave1.winner?.branchId, 'eir-good');
  const distilled = distillSwarmWaveLessonsToCore(engine, wave1, {
    scopeRootNuid: 'SCOPE-ROOT',
    waveIndex: 1,
  });
  assert.equal(distilled.addedCount, 2);
  // (a) Distilling lessons must NOT mutate canon card fields or canonicalHash()
  assert.equal(engine.queries.canonicalHash(), hashBeforeSwarm);

  const rootCard = engine.store.getWorld('default').cards.get('SCOPE-ROOT');
  // Failed branch mutation must NEVER touch main canon!
  assert.equal(rootCard.fields.locked_secret, 'keep-me');
  assert.equal(rootCard.fields.odin_scope_lessons_json, undefined);

  // Wave 2 reads sidecar lesson record and immediately sees dead-ends & proven actions
  const persistedLessons = getValkyrieScopeLessons(engine, 'SCOPE-ROOT');
  assert.equal(persistedLessons.length, 2);
  assert.ok(persistedLessons.some((l) => l.outcome === 'dead_end' && l.actionId === 'valkyrie_skuld_explore'));
  assert.ok(persistedLessons.some((l) => l.outcome === 'success' && l.actionId === 'valkyrie_eir_repair'));

  const wave2Facts = buildScopeLessonsPromptContext(persistedLessons);
  assert.equal(wave2Facts.prior_dead_end_count, 1);
  assert.equal(wave2Facts.prior_success_count, 1);
  assert.equal(wave2Facts.avoid_action_valkyrie_skuld_explore, true);
  assert.equal(wave2Facts.proven_action_valkyrie_eir_repair, true);
  assert.equal(wave2Facts.prior_blocked_fields_detected, true);
});
