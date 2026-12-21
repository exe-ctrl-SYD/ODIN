// Regression tests for LEFT #7 (PR #10): Incremental D* Lite, RSP Chemical-Physics Reactions, Smart Object Affordances, Squad Tactics Blackboard, and SO-ISMCTS.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CognitiveSymbolTable,
  DEFAULT_RSP_CHEMICAL_REACTIONS,
  DStarLitePlanner,
  FactArena,
  HuginnNavigator,
  MuninnMemoryCompiler,
  RSP_ELEMENTS,
  RSP_ELEMENT_MAP,
  SmartObjectAffordanceRegistry,
  SquadTacticsBoard,
  evaluateChemicalReactions,
  initializeTagVocabulary,
  runSoIsmctsSearch,
  stepRspMedium,
  weaveNornFate,
} from '../packages/core/dist/index.js';

function buildSixtyNodeCorridorGraph() {
  const nodes = new Map();
  for (let i = 0; i < 60; i += 1) {
    nodes.set(`N${i}`, {
      id: `N${i}`,
      nuid: `N${i}`,
      title: `Node ${i}`,
      sigType: 'LOC',
      tags: i === 59 ? ['destination', 'exit'] : ['corridor'],
      coordinates: { x: (i % 30) * 15, y: Math.floor(i / 30) * 15 },
      isTbd: false,
      authorityLayer: 'Authored',
    });
  }

  const edges = [];
  // Primary upper corridor N0 -> N1 -> ... -> N29 -> N59
  for (let i = 0; i < 29; i += 1) {
    edges.push({
      id: `up-${i}`,
      source: `N${i}`,
      target: `N${i + 1}`,
      relationshipType: 'corridor',
      direction: 'forward',
      baseWeight: 1.0,
    });
  }
  edges.push({
    id: 'up-goal',
    source: 'N29',
    target: 'N59',
    relationshipType: 'corridor',
    direction: 'forward',
    baseWeight: 1.0,
  });

  // Lower secondary corridor N30 -> ... -> N58 -> N59 (longer start cost)
  edges.push({
    id: 'low-enter',
    source: 'N0',
    target: 'N30',
    relationshipType: 'bridge',
    direction: 'forward',
    baseWeight: 8.0,
  });
  for (let i = 30; i < 58; i += 1) {
    edges.push({
      id: `low-${i}`,
      source: `N${i}`,
      target: `N${i + 1}`,
      relationshipType: 'corridor',
      direction: 'forward',
      baseWeight: 1.0,
    });
  }
  edges.push({
    id: 'low-goal',
    source: 'N58',
    target: 'N59',
    relationshipType: 'corridor',
    direction: 'forward',
    baseWeight: 1.0,
  });

  // Local detour around N25->N26 (N24 -> N54 -> N55 -> N27) so single edge damage repairs locally
  edges.push({
    id: 'detour-in',
    source: 'N24',
    target: 'N54',
    relationshipType: 'side_passage',
    direction: 'forward',
    baseWeight: 1.5,
  });
  edges.push({
    id: 'detour-mid',
    source: 'N54',
    target: 'N55',
    relationshipType: 'side_passage',
    direction: 'forward',
    baseWeight: 1.0,
  });
  edges.push({
    id: 'detour-out',
    source: 'N55',
    target: 'N27',
    relationshipType: 'side_passage',
    direction: 'forward',
    baseWeight: 1.5,
  });

  return { nodes, edges };
}

test('Incremental D* Lite locally repairs paths with fewer expansions than A* and powers Muninn causal ripples', () => {
  const { nodes, edges } = buildSixtyNodeCorridorGraph();
  const nav = new HuginnNavigator();
  const muninn = new MuninnMemoryCompiler();

  const planner = nav.createDStarLiteSession('N0', 'N59', nodes, edges);
  const initial = planner.getCurrentPath();
  assert.equal(initial.found, true);
  assert.equal(initial.totalCost, 30);
  assert.ok(initial.pathNuids.includes('N25') && initial.pathNuids.includes('N26'));

  // Block a single edge near the goal end of the corridor
  const repaired = planner.updateEdgeCost('up-25', true);
  assert.equal(repaired.found, true);
  assert.equal(repaired.repairedLocally, true);
  assert.deepEqual(repaired.pathNuids.includes('N54'), true);
  assert.deepEqual(repaired.pathNuids.includes('N55'), true);

  const mutatedEdges = edges.map((e) => (e.id === 'up-25' ? { ...e, isBlocked: true } : e));
  const fullAStar = nav.findLorePath('N0', 'N59', nodes, mutatedEdges);
  assert.equal(fullAStar.found, true);
  assert.equal(repaired.totalCost, fullAStar.totalCost);
  assert.deepEqual(repaired.pathNuids, fullAStar.pathNuids);
  assert.ok(
    repaired.nodesExpandedThisRepair < planner.nodesExpandedInitial,
    `Expected repair expansions (${repaired.nodesExpandedThisRepair}) < initial (${planner.nodesExpandedInitial})`,
  );
  assert.ok(
    repaired.nodesExpandedThisRepair < fullAStar.nodesVisited,
    `Expected repair expansions (${repaired.nodesExpandedThisRepair}) < full A* (${fullAStar.nodesVisited})`,
  );

  // Moving start along path advances km monotonically using admissible heuristic
  const stepped = planner.moveStart('N1');
  assert.equal(stepped.found, true);
  assert.ok(planner.getKm() > 0, `Expected km > 0 after start move, got ${planner.getKm()}`);

  // Huginn dynamic ripple & Muninn causal ripple use incremental sessions cleanly
  const sessions = new Map();
  const dyn = nav.evaluateDynamicRipple(
    'up-25',
    true,
    1.0,
    nodes,
    edges,
    [{ fromNuid: 'N0', toNuid: 'N59', currentPath: initial.pathNuids }],
    sessions,
  );
  assert.equal(dyn.rerouted.length, 1);
  assert.equal(dyn.brokenRoutes.length, 0);
  assert.ok(dyn.incrementalExpansions > 0);

  const causalSessions = new Map();
  causalSessions.set('N0=>N59', nav.createDStarLiteSession('N0', 'N59', nodes, edges));
  const ripple = muninn.compileCausalRipples(
    'N25',
    'Bridge at N25 collapsed',
    nodes,
    edges,
    [{ fromNuid: 'N0', toNuid: 'N59', currentPath: initial.pathNuids }],
    { dStarSessions: causalSessions, isBlocked: true },
  );
  assert.equal(ripple.reroutedPaths.length, 1);
  assert.equal(ripple.invalidatedNodes.length, 0);
  assert.ok((ripple.incrementalExpansions ?? 0) < fullAStar.nodesVisited);
});

test('RSP chemical-physics reactions consume reactants, synthesize products, obey catalysts/inhibitors, and modulate stress', () => {
  const trace = (tag, ppm, elemId = tag.slice(1).toLowerCase()) => ({
    elementId: elemId,
    tag,
    ppm,
    volatility: 0.05,
    binding: 0.8,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.45,
  });

  // Case A: #Curiosity + #Clue + #Focus catalyst -> #Insight (endothermic dH = -40)
  const catalyzed = evaluateChemicalReactions({
    activeBuffer: [trace('#Curiosity', 300000), trace('#Clue', 250000), trace('#Focus', 100000)],
    coreReservoir: [],
    equilibriumStress: 0.2,
  });
  assert.equal(catalyzed.firedReactions.length, 1);
  assert.equal(catalyzed.firedReactions[0].ruleId, 'rx_curiosity_clue_insight');
  assert.deepEqual(catalyzed.firedReactions[0].catalyzedBy, ['#Focus']);
  assert.ok(catalyzed.firedReactions[0].effectiveActivationMilli < 450);
  assert.equal(catalyzed.enthalpyStressDelta, -40);
  const insight = catalyzed.updatedBuffer.find((t) => t.tag === '#Insight');
  const remCuriosity = catalyzed.updatedBuffer.find((t) => t.tag === '#Curiosity');
  assert.equal(insight?.ppm, 140000);
  assert.equal(catalyzed.heatSinkPpm, 10000);
  assert.equal(remCuriosity?.ppm, 230000);

  // Case B: #Fatigue inhibitor raises Ea above default ambient energy, suppressing reaction
  const inhibited = evaluateChemicalReactions({
    activeBuffer: [trace('#Curiosity', 300000), trace('#Clue', 250000), trace('#Fatigue', 100000)],
    coreReservoir: [],
    equilibriumStress: 0.2,
  });
  assert.equal(inhibited.firedReactions.length, 0);
  assert.equal(inhibited.updatedBuffer.find((t) => t.tag === '#Insight'), undefined);

  // Case C: stepRspMedium with enableChemistry fires exothermic #Pride + #Disgrace -> #Wrath
  const stepped = stepRspMedium(
    {
      activeBuffer: [
        { ...trace('#Pride', 280000), polarity: '+' },
        { ...trace('#Disgrace', 240000), polarity: '-' },
      ],
      coreReservoir: [],
      equilibriumStress: 0,
    },
    1,
    { enableChemistry: true },
  );
  assert.equal(stepped.firedReactions?.length, 1);
  assert.equal(stepped.firedReactions?.[0].ruleId, 'rx_pride_disgrace_wrath');
  assert.equal(stepped.enthalpyStressDelta, 180);
  assert.ok(stepped.updatedBuffer.some((t) => t.tag === '#Wrath'));
  assert.ok(stepped.kinetics.equilibriumStress > 0.15);

  // Backward-compatible 2-arg stepRspMedium stays untouched
  const legacy = stepRspMedium(
    { activeBuffer: [trace('#Curiosity', 200000)], coreReservoir: [], equilibriumStress: 0 },
    1,
  );
  assert.equal(legacy.firedReactions, undefined);
  assert.equal(legacy.ticksElapsed, 1);
});

test('Smart Object Affordance Registry and Squad Tactics Blackboard integrate cleanly into Norn GOAP', () => {
  const affordances = new SmartObjectAffordanceRegistry();
  affordances.registerAffordance({
    id: 'inspect_codex',
    objectNuid: 'OBJ-CODEX-FE',
    objectTitle: 'Ancient Codex',
    affordanceTag: '#research',
    label: 'Inspect Ancient Codex',
    cost: 1.5,
    preconditions: [{ fact: 'codex_open', operator: 'equals', value: true }],
    effects: [{ fact: 'truth_revealed', operation: 'set', value: true }],
    requiredActorTags: ['#research'],
    loreScriptVerb: 'inspects',
  });
  affordances.registerAffordance({
    id: 'breach_vault',
    objectNuid: 'OBJ-VAULT-FE',
    objectTitle: 'Iron Vault',
    affordanceTag: '#combat',
    label: 'Breach Vault',
    cost: 2,
    preconditions: [],
    effects: [{ fact: 'vault_breached', operation: 'set', value: true }],
    requiredActorTags: ['#combat_only'],
  });

  const board = new SquadTacticsBoard();
  board.postFact({
    id: 'f1',
    squadId: 'valkyrie-alpha',
    authorId: 'Rota',
    key: 'codex_open',
    value: true,
    confidenceMilli: 950,
    postedAtTick: 10,
    ttlTicks: 20,
  });
  board.postFact({
    id: 'f-other-squad',
    squadId: 'valkyrie-beta',
    authorId: 'Eir',
    key: 'enemy_flank',
    value: true,
    confidenceMilli: 900,
    postedAtTick: 10,
    ttlTicks: 20,
  });
  assert.equal(
    board.claimGoal({
      squadId: 'valkyrie-alpha',
      goalId: 'decoy_goal',
      claimerId: 'Rota',
      claimedAtTick: 10,
      ttlTicks: 20,
    }),
    true,
  );
  assert.equal(
    board.claimGoal({
      squadId: 'valkyrie-alpha',
      goalId: 'decoy_goal',
      claimerId: 'Skuld',
      claimedAtTick: 12,
      ttlTicks: 20,
    }),
    false,
  );

  const res = weaveNornFate({
    actorName: 'Skuld',
    targetName: 'Ancient Codex',
    locationName: 'Archive Wing',
    tags: ['#research'],
    domain: 'cognitive',
    affordanceRegistry: affordances,
    squadBoard: board,
    squadId: 'valkyrie-alpha',
    currentTick: 15,
    goals: [
      {
        id: 'decoy_goal',
        desiredFacts: [{ fact: 'truth_revealed', operator: 'equals', value: true }],
      },
      {
        id: 'reveal_truth',
        desiredFacts: [{ fact: 'truth_revealed', operator: 'equals', value: true }],
      },
    ],
  });

  assert.equal(res.selectedGoal?.id, 'reveal_truth');
  assert.equal(res.planResult.ok, true);
  assert.equal(res.plannedSteps[0]?.id, 'inspect_codex');
  assert.equal(res.plannedSteps[0]?.primitive, 'UseSmartObject');
  assert.equal(res.facts.codex_open, true);
  assert.equal(res.facts.enemy_flank, undefined);
  assert.equal(
    res.workingMemory.some((w) => w.key === 'affordance_breach_vault'),
    false,
  );

  // Expire TTL cleanly
  assert.equal(board.queryFactsForAgent('valkyrie-alpha', 35).length, 0);
});

test('SO-ISMCTS determinization samples consistent observer belief worlds without mutating FactArena', () => {
  const arena = new FactArena({ initialCapacity: 256, symbols: new CognitiveSymbolTable() });
  const eid = arena.symbols.internEntity('Scout');
  arena.setBool(eid, arena.symbols.internKey('has_torch'), true);

  const fpBefore = arena.computeStateFingerprint();

  const actions = [
    {
      id: 'rush_door',
      cost: 1,
      preconditions: [
        { fact: 'door_weak', operator: 'equals', value: true },
        { fact: 'guard_awake', operator: 'equals', value: false },
      ],
      effects: [{ fact: 'escaped', operation: 'set', value: true }],
    },
    {
      id: 'secret_tunnel',
      cost: 2,
      preconditions: [{ fact: 'has_torch', operator: 'equals', value: true }],
      effects: [{ fact: 'escaped', operation: 'set', value: true }],
    },
  ];
  const goal = {
    id: 'escape_cell',
    desiredFacts: [{ fact: 'escaped', operator: 'equals', value: true }],
  };
  const hiddenCandidates = [
    {
      factKey: 'door_weak',
      values: [
        { value: true, weightMilli: 300 },
        { value: false, weightMilli: 700 },
      ],
    },
    {
      factKey: 'guard_awake',
      values: [
        { value: true, weightMilli: 800 },
        { value: false, weightMilli: 200 },
      ],
    },
  ];

  const run1 = runSoIsmctsSearch({
    arena,
    entityId: eid,
    actions,
    goal,
    hiddenCandidates,
    maxIterations: 48,
    maxRolloutDepth: 4,
    seed: 1337,
  });
  const run2 = runSoIsmctsSearch({
    arena,
    entityId: eid,
    actions,
    goal,
    hiddenCandidates,
    maxIterations: 48,
    maxRolloutDepth: 4,
    seed: 1337,
  });

  assert.equal(arena.computeStateFingerprint(), fpBefore);
  assert.equal(run1.ok, true);
  assert.ok(run1.determinizationsSampled > 1);
  assert.deepEqual(run1.bestSequence, ['secret_tunnel']);
  assert.deepEqual(run1.bestSequence, run2.bestSequence);
  assert.ok(run1.worldsAgreementMilli > 500);
});

test('Phase 0.3: RSP elementCatalog typo fix and dangling reference baseline integrity', () => {
  // Hydrate full tag vocabulary so hydrated dangling-ref ceilings are deterministic standalone or in-suite
  initializeTagVocabulary();

  // 1. Typo '#Abdicaton' must not appear anywhere; '#Abdication' must be present on #Crown
  for (const el of RSP_ELEMENTS) {
    const refs = [el.tag, ...(el.catalysts ?? []), ...(el.inhibitors ?? []), ...(el.counterparts ?? [])];
    for (const ref of refs) {
      assert.equal(ref.toLowerCase().includes('abdicaton'), false, `Found typo '#Abdicaton' on ${el.tag}`);
    }
  }
  const crown = RSP_ELEMENTS.find((e) => e.tag.toLowerCase() === '#crown');
  assert.ok(
    crown?.catalysts?.some((c) => c.toLowerCase() === '#abdication'),
    '#Crown.catalysts must include #Abdication (case-insensitive)',
  );

  // 2. Enumerate unique and total dangling references without mutating existing catalog debt
  const scanElementField = (field) => {
    const missingUnique = new Set();
    let missingOccurrences = 0;
    let totalOccurrences = 0;
    for (const el of RSP_ELEMENTS) {
      for (const tag of el[field] ?? []) {
        totalOccurrences += 1;
        const key = tag.toLowerCase();
        if (!RSP_ELEMENT_MAP.has(key)) {
          missingOccurrences += 1;
          missingUnique.add(key);
        }
      }
    }
    return { missingUnique: missingUnique.size, missingOccurrences, totalOccurrences };
  };

  const rxRpMissing = new Set();
  let rxRpOccurrences = 0;
  const rxCiMissing = new Set();
  let rxCiOccurrences = 0;
  for (const rule of DEFAULT_RSP_CHEMICAL_REACTIONS) {
    for (const spec of [...rule.reactants, ...rule.products]) {
      const key = spec.tag.toLowerCase();
      if (!RSP_ELEMENT_MAP.has(key)) {
        rxRpOccurrences += 1;
        rxRpMissing.add(key);
      }
    }
    for (const tag of [...(rule.catalysts ?? []), ...(rule.inhibitors ?? [])]) {
      const key = tag.toLowerCase();
      if (!RSP_ELEMENT_MAP.has(key)) {
        rxCiOccurrences += 1;
        rxCiMissing.add(key);
      }
    }
  }

  const report = {
    catalysts: scanElementField('catalysts'),
    inhibitors: scanElementField('inhibitors'),
    counterparts: scanElementField('counterparts'),
    rxReactantProduct: { missingUnique: rxRpMissing.size, missingOccurrences: rxRpOccurrences },
    rxCatalystInhibitor: { missingUnique: rxCiMissing.size, missingOccurrences: rxCiOccurrences },
  };
  console.log('[Phase 0.3 RSP catalog baseline]', JSON.stringify(report));

  // Tightened hydrated baseline ceiling assertions: fail immediately if any new dangling ref/typo is introduced
  assert.ok(report.catalysts.missingUnique <= 18, `New dangling catalyst tag detected: ${report.catalysts.missingUnique} > 18`);
  assert.ok(report.inhibitors.missingUnique <= 10, `New dangling inhibitor tag detected: ${report.inhibitors.missingUnique} > 10`);
  assert.ok(report.counterparts.missingUnique <= 1, `New dangling counterpart tag detected: ${report.counterparts.missingUnique} > 1`);
  assert.ok(report.rxReactantProduct.missingUnique <= 3, `New dangling reaction reactant/product tag: ${report.rxReactantProduct.missingUnique} > 3`);
  assert.ok(report.rxCatalystInhibitor.missingUnique <= 11, `New dangling reaction catalyst/inhibitor tag: ${report.rxCatalystInhibitor.missingUnique} > 11`);
});
