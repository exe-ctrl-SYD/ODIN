// Core 5-job Sleep Cycle, adaptive scheduling, immune gating, non-destructive cold storage, and compounding measurement.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CognitiveSymbolTable,
  FactArena,
  FactStatus,
  attachFactRevisionJournal,
  compileAfferentSensoryFrame,
  computeAdaptiveSleepSchedule,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  evaluateSleepImmuneGate,
  isColdStorageCard,
  measureSleepCompounding,
  reviveColdStorageCard,
  runCoreSleepCycleStep,
  runCoreSleepCycles,
  searchColdStorageCards,
} from '../packages/core/dist/index.js';

function createTestWorldEngine(cards = [], links = [], extraSettings = {}) {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', ...extraSettings },
      cards: [
        {
          id: 1,
          nuid: 'ODIN-RUNE-ROOT-FE-SYD',
          title: 'Odin Core',
          sig: 'RUNE',
          type: 'RUNE',
          templateId: 'odin-rune',
          tags: ['odin-core', 'root'],
          content: 'Root system anchor.',
          fields: { odin_system_protected: true },
        },
        ...cards,
      ],
      links,
    },
  });
  return createEngine({ store });
}

test('adaptive sleep schedule adapts burst cadence, exponential backoff, convergence, and pause caps', () => {
  const highPressureCards = [];
  for (let i = 0; i < 6; i += 1) {
    highPressureCards.push({
      id: i + 10,
      nuid: `ODIN-CPT-P0${i}-FE-SYD`,
      title: `Concept ${i}`,
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: '',
      fields: { status: 'tbd', merge_candidates: `Concept Alt ${i} (plural)` },
    });
  }
  const busyEngine = createTestWorldEngine(highPressureCards);
  const busyWorld = busyEngine.store.getWorld('default');

  const burst = computeAdaptiveSleepSchedule({
    world: busyWorld,
    activeWhispersCount: 4,
    idleCycles: 0,
    usage: { heapUsedMb: 42 },
  });
  assert.equal(burst.shouldRun, true);
  assert.equal(burst.mode, 'burst');
  assert.equal(burst.nextCooldownMs, 1500);
  assert.ok(burst.recommendedMaxActions >= 12);
  assert.ok(burst.workPressure.totalPressure >= 10);

  const calmEngine = createTestWorldEngine([
    {
      id: 20,
      nuid: 'ODIN-PER-SABL-FE-SYD',
      title: 'Sable Rook',
      sig: 'PER',
      type: 'PER',
      tags: ['asserted'],
      content: 'Grounded entry.',
      fields: { status: 'asserted', confidence_milli: '900', source_doc: 'doc1' },
    },
  ]);
  const calmWorld = calmEngine.store.getWorld('default');

  const backoff1 = computeAdaptiveSleepSchedule({ world: calmWorld, idleCycles: 1 });
  const backoff2 = computeAdaptiveSleepSchedule({ world: calmWorld, idleCycles: 2 });
  assert.equal(backoff1.shouldRun, true);
  assert.equal(backoff1.mode, 'backoff');
  assert.ok(backoff2.nextCooldownMs > backoff1.nextCooldownMs);

  const converged = computeAdaptiveSleepSchedule({ world: calmWorld, idleCycles: 3 });
  assert.equal(converged.shouldRun, false);
  assert.equal(converged.converged, true);
  assert.equal(converged.mode, 'converged');

  const heapPaused = computeAdaptiveSleepSchedule({
    world: busyWorld,
    usage: { heapUsedMb: 79 },
  });
  assert.equal(heapPaused.shouldRun, false);
  assert.equal(heapPaused.mode, 'paused');
  assert.match(heapPaused.stopReason, /Heap guard/i);

  const errPaused = computeAdaptiveSleepSchedule({
    world: busyWorld,
    consecutiveErrors: 3,
  });
  assert.equal(errPaused.shouldRun, false);
  assert.equal(errPaused.mode, 'paused');
  assert.match(errPaused.stopReason, /Circuit breaker/i);
});

test('immune gate blocks protected cards, unprovenanced promotions, proprioception errors, and conflicting-context merges', () => {
  const engine = createTestWorldEngine([
    {
      id: 10,
      nuid: 'ODIN-CPT-MODL-FE-SYD',
      title: 'Unsupported Hypothesis',
      sig: 'CPT',
      type: 'CPT',
      tags: ['provisional'],
      content: 'Maybe true.',
      fields: { status: 'provisional', source: 'model', confidence_milli: '880' },
    },
    {
      id: 11,
      nuid: 'ODIN-CPT-REFL1-FE-SYD',
      title: 'Reflection',
      sig: 'CPT',
      type: 'CPT',
      tags: ['memory', 'cognitive'],
      content: 'Reflection summarizes episodic memory traces into higher-level observations.',
      fields: { status: 'provisional', source_doc: 'agents-2023', source_start: '0', source_end: '60' },
    },
    {
      id: 12,
      nuid: 'ODIN-CPT-REFL2-FE-SYD',
      title: 'Reflection',
      sig: 'CPT',
      type: 'CPT',
      tags: ['optics', 'physics'],
      content: 'Reflection bounces light photons off a mirror surface at an angle of incidence.',
      fields: { status: 'provisional', source_doc: 'optics-101', source_start: '0', source_end: '60' },
    },
    {
      id: 13,
      nuid: 'ODIN-CPT-CONTRA-FE-SYD',
      title: 'Disputed Claim',
      sig: 'CPT',
      type: 'CPT',
      tags: ['disputed'],
      content: 'Claim with unresolved dispute.',
      fields: {
        status: 'disputed',
        contradiction_flag: 'true',
        source_doc: 'paper-a',
        source_docs: 'paper-a | paper-b',
        source_start: '0',
        source_end: '20',
      },
    },
  ]);
  const world = engine.store.getWorld('default');

  const rootVerdict = evaluateSleepImmuneGate(
    { action: 'context', targetNuid: 'ODIN-RUNE-ROOT-FE-SYD' },
    world,
  );
  assert.equal(rootVerdict.allowed, false);

  const reservedVerdict = evaluateSleepImmuneGate(
    { action: 'discover_card', targetTitle: 'Huginn' },
    world,
  );
  assert.equal(reservedVerdict.allowed, false);

  const ungroundedPromote = evaluateSleepImmuneGate(
    {
      action: 'promote_asserted',
      targetNuid: 'ODIN-CPT-MODL-FE-SYD',
      sourceOrigin: 'model',
      nextStatus: 'asserted',
    },
    world,
  );
  assert.equal(ungroundedPromote.allowed, false);

  const contraPromote = evaluateSleepImmuneGate(
    {
      action: 'promote_asserted',
      targetNuid: 'ODIN-CPT-CONTRA-FE-SYD',
      nextStatus: 'asserted',
    },
    world,
  );
  assert.equal(contraPromote.allowed, false);

  const conflictMerge = evaluateSleepImmuneGate(
    {
      action: 'merge_duplicate',
      sourceNuid: 'ODIN-CPT-REFL1-FE-SYD',
      targetNuid: 'ODIN-CPT-REFL2-FE-SYD',
    },
    world,
  );
  assert.equal(conflictMerge.allowed, false);
  assert.match(conflictMerge.reasons.join(' '), /Context conflict/i);

  const frame = compileAfferentSensoryFrame('Block A is on Block B.', { domain: 'blocksworld' });
  const badProp = evaluateSleepImmuneGate(
    {
      action: 'discover_card',
      targetTitle: 'Block State',
      proprioceptionCheck: {
        frame,
        lmProposal: { predicate: 'ontable', arg1: 'a', arg2: '' },
      },
    },
    world,
  );
  assert.equal(badProp.allowed, false);
  assert.match(badProp.reasons.join(' '), /Proprioceptive Reflex Error/i);
});

test('core 5-job sleep cycle handles PR #3 leftovers, confidence up/down with FactArena history, cold storage, and batch undo', () => {
  const engine = createTestWorldEngine([
    {
      id: 10,
      nuid: 'ODIN-PER-PAVL-FE-SYD',
      title: 'Ivan Pavlov',
      sig: 'PER',
      type: 'PER',
      tags: ['person'],
      content: 'Ivan Pavlov studied Classical Conditioning and physiology in dogs.',
      fields: {
        status: 'provisional',
        confidence_milli: '500',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook | neuro-history',
        source_start: '10',
        source_end: '90',
        mention_count: '3',
      },
    },
    {
      id: 11,
      nuid: 'ODIN-CPT-PAVW-FE-SYD',
      title: "Pavlov's experiments",
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested'],
      content: "Pavlov's experiments measured salivary responses during Classical Conditioning trials.",
      fields: {
        status: 'provisional',
        confidence_milli: '520',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook',
      },
    },
    {
      id: 12,
      nuid: 'ODIN-CPT-PAVV-FE-SYD',
      title: 'Pavlovian',
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested'],
      content: 'Derived reference to Pavlov in conditioning studies.',
      fields: { status: 'provisional', confidence_milli: '450', source_doc: 'psychology-textbook' },
    },
    {
      id: 13,
      nuid: 'ODIN-PER-FREU-FE-SYD',
      title: 'Sigmund Freud',
      sig: 'PER',
      type: 'PER',
      tags: ['person'],
      content: 'Sigmund Freud developed psychoanalysis and studied unconscious motivation.',
      fields: {
        status: 'provisional',
        confidence_milli: '520',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook',
        source_start: '120',
        source_end: '210',
      },
    },
    {
      id: 14,
      nuid: 'ODIN-CPT-FREP-FE-SYD',
      title: "Freud's psychoanalysis",
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested'],
      content: "Freud's psychoanalysis examines defense mechanisms and early childhood experiences.",
      fields: {
        status: 'provisional',
        confidence_milli: '540',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook',
      },
    },
    {
      id: 15,
      nuid: 'ODIN-CPT-CLAS-FE-SYD',
      title: 'Classical',
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested'],
      content: 'Classical Conditioning pairs a neutral stimulus with an unconditioned stimulus.',
      fields: { status: 'provisional', confidence_milli: '500', source_doc: 'psychology-textbook' },
    },
    {
      id: 16,
      nuid: 'ODIN-CPT-COND-FE-SYD',
      title: 'Conditioning',
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested'],
      content: 'Classical Conditioning creates learned stimulus-response associations.',
      fields: { status: 'provisional', confidence_milli: '500', source_doc: 'psychology-textbook' },
    },
    {
      id: 17,
      nuid: 'ODIN-CPT-NEUR1-FE-SYD',
      title: 'Neuron',
      sig: 'CPT',
      type: 'CPT',
      tags: ['biology'],
      content: 'A Neuron transmits electrochemical signals across synapses.',
      fields: {
        status: 'provisional',
        confidence_milli: '540',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook',
        source_start: '300',
        source_end: '360',
      },
    },
    {
      id: 18,
      nuid: 'ODIN-CPT-NEUR2-FE-SYD',
      title: 'Neurons',
      sig: 'CPT',
      type: 'CPT',
      tags: ['biology'],
      content: 'Neurons communicate across neural networks and synaptic junctions.',
      fields: {
        status: 'provisional',
        confidence_milli: '510',
        source_doc: 'psychology-textbook',
        source_docs: 'psychology-textbook',
      },
    },
    {
      id: 19,
      nuid: 'ODIN-PER-PHAR1-FE-SYD',
      title: 'Pharaon',
      sig: 'PER',
      type: 'PER',
      tags: ['merchant'],
      content: 'Pharaon owns the merchant ship arriving at Marseille.',
      fields: {
        status: 'provisional',
        confidence_milli: '560',
        source_doc: 'monte-cristo',
        source_start: '400',
        source_end: '460',
      },
    },
    {
      id: 20,
      nuid: 'ODIN-CPT-PHAR2-FE-SYD',
      title: 'Pharoan',
      sig: 'CPT',
      type: 'CPT',
      tags: ['ingested', 'tbd'],
      content: 'Node introduced via edge reference "Pharoan".',
      fields: {
        status: 'tbd',
        created_by: 'edge',
        confidence_milli: '200',
        source_doc: 'monte-cristo',
      },
    },
    {
      id: 21,
      nuid: 'ODIN-CPT-TBDEV-FE-SYD',
      title: 'Synapse Bridge',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Synapse Bridge connects axon terminals to postsynaptic dendrites during signaling.',
      fields: { status: 'tbd', confidence_milli: '250', source_doc: 'psychology-textbook' },
    },
    {
      id: 22,
      nuid: 'ODIN-CPT-RFLA-FE-SYD',
      title: 'Reflection',
      sig: 'CPT',
      type: 'CPT',
      tags: ['cognition'],
      content: 'Reflection integrates episodic memory and metacognitive review.',
      fields: {
        status: 'provisional',
        confidence_milli: '550',
        merge_candidates: 'Reflection (context)',
        source_doc: 'agents-paper',
      },
    },
    {
      id: 23,
      nuid: 'ODIN-CPT-RFLB-FE-SYD',
      title: 'Reflection',
      sig: 'CPT',
      type: 'CPT',
      tags: ['optics'],
      content: 'Reflection bounces mirror light waves across glass surfaces.',
      fields: {
        status: 'provisional',
        confidence_milli: '550',
        source_doc: 'optics-paper',
      },
    },
    {
      id: 24,
      nuid: 'ODIN-CPT-DONT-FE-SYD',
      title: 'Hippocampus Claim',
      sig: 'CPT',
      type: 'CPT',
      tags: ['neuro'],
      content: 'Hippocampus claim contradicted by opposing measurements.',
      fields: {
        status: 'provisional',
        confidence_milli: '720',
        contradiction_flag: 'true',
        source_doc: 'paper-x',
      },
    },
    {
      id: 25,
      nuid: 'ODIN-CPT-UNGR-FE-SYD',
      title: 'Speculative Guess',
      sig: 'CPT',
      type: 'CPT',
      tags: ['provisional'],
      content: 'Guess.',
      fields: {
        status: 'provisional',
        confidence_milli: '880',
        source: 'model',
      },
    },
  ]);

  const arena = new FactArena(64, new CognitiveSymbolTable());
  const { journal } = attachFactRevisionJournal(arena);
  const world = engine.store.getWorld('default');
  const pavId = arena.symbols.internEntity('ODIN-PER-PAVL-FE-SYD');
  const statusKeyId = arena.symbols.internKey('status');
  arena.setSymbol(pavId, statusKeyId, 'provisional', {
    confidenceMilli: 500,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'psychology-textbook',
  });

  // First test stage-review makes zero mutations while flagging candidates
  const stageRes = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 20,
    cycleNumber: 1,
  });
  assert.equal(stageRes.ok, true);
  assert.equal(stageRes.appliedCount, 0);
  assert.ok(stageRes.proposals.length >= 5);
  assert.equal(stageRes.blockedCount >= 1, true); // Conflicting Reflection + model promotion blocked
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-PAVW-FE-SYD')), false);

  // Now run adaptive multi-cycle consolidation with auto-high-confidence
  const runRes = runCoreSleepCycles({
    engine,
    arena,
    commitPolicy: 'auto-high-confidence',
    maxCycles: 4,
    maxActionsPerCycle: 25,
    convergeAfterIdleCycles: 2,
  });
  assert.ok(runRes.cyclesRun >= 1);
  assert.ok(runRes.batchIds.length >= 1);

  // PR #3 leftover checks:
  // 1) Wrapper phrase "Pavlov's experiments" merged into Ivan Pavlov and moved to cold storage
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-PAVW-FE-SYD')), true);
  assert.equal(world.cards.get('ODIN-CPT-PAVW-FE-SYD')?.fields.cold_merged_into, 'ODIN-PER-PAVL-FE-SYD');
  // 2) "Pavlovian" folded into Ivan Pavlov and cold-stored
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-PAVV-FE-SYD')), true);
  // 3) Distinct concept "Freud's psychoanalysis" NOT collapsed into Sigmund Freud; linked instead!
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-FREP-FE-SYD')), false);
  assert.ok(
    world.links.some(
      (l) =>
        l.sourceNuid === 'ODIN-CPT-FREP-FE-SYD' &&
        l.targetNuid === 'ODIN-PER-FREU-FE-SYD' &&
        l.relationshipType === 'developed_by',
    ),
  );
  // 4) "Classical Conditioning" discovered as one concept & fragments moved to cold storage
  const ccCard = Array.from(world.cards.values()).find(
    (c) => !c.deleted && !isColdStorageCard(c) && c.title === 'Classical Conditioning',
  );
  assert.ok(ccCard, 'Expected Classical Conditioning concept card to be discovered');
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-CLAS-FE-SYD')), true);
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-COND-FE-SYD')), true);
  // Richer relation check: Ivan Pavlov linked to Classical Conditioning!
  assert.ok(
    world.links.some(
      (l) =>
        (l.sourceNuid === 'ODIN-PER-PAVL-FE-SYD' && l.targetNuid === ccCard.nuid) ||
        (l.sourceNuid === ccCard.nuid && l.targetNuid === 'ODIN-PER-PAVL-FE-SYD'),
    ),
  );
  // 5) Plural "Neurons" merged into "Neuron" -> cold storage
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-NEUR2-FE-SYD')), true);
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-NEUR1-FE-SYD')), false);
  // 6) Typo TBD "Pharoan" folded into "Pharaon", and grounded TBD "Synapse Bridge" settled to provisional
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-PHAR2-FE-SYD')), true);
  assert.equal(world.cards.get('ODIN-CPT-TBDEV-FE-SYD')?.fields.status, 'provisional');
  // 7) Conflicting "Reflection" cards stay separate!
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-RFLA-FE-SYD')), false);
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-RFLB-FE-SYD')), false);

  // 8) Confidence revision UP & DOWN + FactArena revision history preserved
  const pavAfter = world.cards.get('ODIN-PER-PAVL-FE-SYD');
  assert.ok(Number(pavAfter?.fields.confidence_milli) >= 850);
  assert.equal(pavAfter?.fields.status, 'asserted');
  const pavHistory = arena.readFactHistory(pavId, statusKeyId);
  assert.ok(pavHistory.length >= 1);
  assert.equal(pavHistory[0].valueLabel, 'provisional');
  assert.ok(journal.list('fact-arena').length >= 1);

  const disputedAfter = world.cards.get('ODIN-CPT-DONT-FE-SYD');
  assert.equal(disputedAfter?.fields.status, 'disputed');
  assert.ok(Number(disputedAfter?.fields.confidence_milli) < 720);

  const ungroundedAfter = world.cards.get('ODIN-CPT-UNGR-FE-SYD');
  assert.notEqual(ungroundedAfter?.fields.status, 'asserted');
  assert.ok(Number(ungroundedAfter?.fields.confidence_milli) < 880);

  // 9) Non-destructive Cold Storage search & revive
  const coldHits = searchColdStorageCards(world, 'Pavlov');
  assert.ok(coldHits.some((h) => h.nuid === 'ODIN-CPT-PAVW-FE-SYD'));
  const revived = reviveColdStorageCard(engine, {
    nuid: 'ODIN-CPT-PAVW-FE-SYD',
    actor: 'creator:syd',
  });
  assert.equal(revived.ok, true);
  assert.equal(isColdStorageCard(world.cards.get('ODIN-CPT-PAVW-FE-SYD')), false);

  // 10) Batch undo reverts sleep batch cleanly
  const firstBatch = runRes.batchIds[0];
  const undoRes = engine.commands.change.undo({
    actor: 'creator:syd',
    targetId: firstBatch,
    cascade: true,
  });
  assert.equal(undoRes.ok, true);
});

test('measureSleepCompounding tracks rising accuracy, falling TBDs, growing links, and zero fabrication across cycles', () => {
  const engine = createTestWorldEngine([
    {
      id: 30,
      nuid: 'ODIN-PER-PAVL-FE-SYD',
      title: 'Ivan Pavlov',
      sig: 'PER',
      type: 'PER',
      tags: ['person'],
      content: 'Russian physiologist who investigated salivary reflexes in dogs.',
      fields: { status: 'provisional', confidence_milli: '500', source_doc: 'psych-2e', source_start: '0', source_end: '45' },
    },
    {
      id: 31,
      nuid: 'ODIN-CPT-CLAS-FE-SYD',
      title: 'Classical',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Classical Conditioning pairs a bell with food.',
      fields: { status: 'tbd', confidence_milli: '200', source_doc: 'psych-2e' },
    },
    {
      id: 32,
      nuid: 'ODIN-CPT-COND-FE-SYD',
      title: 'Conditioning',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Classical Conditioning produces a learned salivary reflex studied by Ivan Pavlov.',
      fields: { status: 'tbd', confidence_milli: '200', source_doc: 'psych-2e' },
    },
    {
      id: 33,
      nuid: 'ODIN-PER-PHAR-FE-SYD',
      title: 'Pharaon',
      sig: 'PER',
      type: 'PER',
      tags: ['person'],
      content: 'Pharaon owns a merchant barque docking at Marseille.',
      fields: { status: 'provisional', confidence_milli: '520', source_doc: 'monte-cristo', source_start: '10', source_end: '60' },
    },
    {
      id: 34,
      nuid: 'ODIN-CPT-PHARX-FE-SYD',
      title: 'Pharoan',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Node introduced via edge reference "Pharoan".',
      fields: { status: 'tbd', created_by: 'edge', confidence_milli: '200', source_doc: 'monte-cristo' },
    },
    {
      id: 35,
      nuid: 'ODIN-CPT-SYNAP-FE-SYD',
      title: 'Synapse Bridge',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Synapse Bridge connects axon terminals to postsynaptic dendrites.',
      fields: { status: 'tbd', confidence_milli: '240', source_doc: 'psych-2e', source_start: '90', source_end: '150' },
    },
  ]);

  const report = measureSleepCompounding({
    engine,
    totalCycles: 3,
    checkpoints: [0, 1, 3],
    maxActionsPerCycle: 20,
    questions: [
      {
        id: 'q-cc',
        prompt: 'What concept studied by Ivan Pavlov is called Classical Conditioning?',
        expectedKeywords: ['Classical Conditioning', 'Ivan Pavlov'],
      },
      {
        id: 'q-syn',
        prompt: 'What connects axon terminals to postsynaptic dendrites?',
        expectedKeywords: ['Synapse Bridge'],
      },
      {
        id: 'q-typo',
        prompt: 'Who owns the merchant barque docking at Marseille?',
        expectedKeywords: ['Pharaon'],
      },
      {
        id: 'q-abstain',
        prompt: 'What is the quantum warp frequency of Alpha Centauri sector 9?',
        expectAbstain: true,
      },
    ],
  });

  assert.equal(report.checkpoints.length, 3);
  assert.equal(report.final.fabricationMilli, 0);
  assert.ok(report.deltas.accuracyDeltaMilli > 0, `Expected positive accuracy delta, got ${JSON.stringify(report.deltas)}`);
  assert.ok(report.deltas.tbdDelta < 0);
  assert.ok(report.deltas.linkDelta > 0);
  assert.equal(report.improved, true);
});

test('UnifiedCognitiveCore.runSleepCycle and Observatory HTTP sleep/cold-storage routes operate end-to-end', async () => {
  const engine = createTestWorldEngine([
    {
      id: 40,
      nuid: 'ODIN-CPT-MEM1-FE-SYD',
      title: 'Memory',
      sig: 'CPT',
      type: 'CPT',
      tags: ['concept'],
      content: 'Memory stores episodic observations.',
      fields: { status: 'provisional', confidence_milli: '500', source_doc: 'paper-1', source_start: '0', source_end: '30' },
    },
    {
      id: 41,
      nuid: 'ODIN-CPT-MEM2-FE-SYD',
      title: 'Memories',
      sig: 'CPT',
      type: 'CPT',
      tags: ['concept'],
      content: 'Memories consolidate during sleep.',
      fields: { status: 'provisional', confidence_milli: '490', source_doc: 'paper-1' },
    },
  ]);

  const core = createUnifiedCognitiveCore();
  core.syncFromEngine(engine, 'default');
  const coreStep = core.runSleepCycle({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
  });
  assert.equal(coreStep.ok, true);
  assert.ok(coreStep.appliedCount >= 1);
  assert.equal(isColdStorageCard(engine.store.getWorld('default').cards.get('ODIN-CPT-MEM2-FE-SYD')), true);

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-sleep-obs-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const ingestRes = await fetch(`${base}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'Memory consolidates during sleep. Memories are retrieved by Working Memory.',
        sourceDoc: 'sleep-smoke',
      }),
    });
    assert.equal(ingestRes.status, 200);
    const ingestJson = await ingestRes.json();
    assert.ok((ingestJson.ingestResult?.createdNuids?.length ?? 0) >= 1);

    const stepResp = await fetch(`${base}/api/sleep-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'step',
        commitPolicy: 'auto-high-confidence',
        maxActionsPerCycle: 15,
        useLoopbackLm: false,
      }),
    }).then((r) => r.json());
    assert.equal(stepResp.ok, true);
    assert.ok(stepResp.coreSleep);
    assert.ok(stepResp.status.adaptiveSchedule);

    const coldResp = await fetch(`${base}/api/cold-storage?q=`).then((r) => r.json());
    assert.equal(coldResp.ok, true);
    assert.ok(Array.isArray(coldResp.hits));
    if (coldResp.hits.length > 0) {
      const targetNuid = coldResp.hits[0].nuid;
      const revResp = await fetch(`${base}/api/cold-storage/revive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nuid: targetNuid }),
      }).then((r) => r.json());
      assert.equal(revResp.ok, true);
    }

    const compResp = await fetch(`${base}/api/sleep-cycle/compounding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalCycles: 2,
        measureEvery: 1,
        questions: [
          { id: 'q1', prompt: 'What happens to Memory during sleep?', expectedKeywords: ['Memory'] },
          { id: 'q2', prompt: 'What does nonexistent flux capacitor Z9 do?', expectAbstain: true },
        ],
      }),
    }).then((r) => r.json());
    assert.equal(compResp.ok, true);
    assert.equal(compResp.report.checkpoints.length, 3);
    assert.equal(compResp.report.final.fabricationMilli, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
