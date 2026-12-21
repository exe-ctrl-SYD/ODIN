// @target: /scripts/phase7d-relevance.test.mjs [new file] | @lang: javascript | @theory: Algorithmic Information Theory, CMI, Information Bottleneck, Pearl ACE & BM25
// @intent: Verify Phase 7D opt-in 4-framework mathematical relevance hybrid: NCD (+ optional zlib port), pure BigInt CMI & Muninn dedup hook, Information Bottleneck, Pearl do-calculus ACE via Valkyrie forks, BM25 front-door + hybrid combiner, replay parity, and Heimdall zero-leak isolation.

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {
  TBD_SENTINEL,
  assembleFractalHorizon,
  computeConditionalMutualInformationMilli,
  computeInformationBottleneckMilli,
  computeMutualInformationMilli,
  computeNcdMilli,
  createEngine,
  deduplicateHorizonByCmi,
  defaultPermsForBoundaryState,
  evaluateDoCalculusAce,
  rankByHybridRelevance,
  scoreBm25FrontDoorMilli,
  scoreCardResidualInfoMilli,
  scoreLidBottleneckMilli,
  scoreTemplateCompressionSavings,
} from '../packages/core/dist/index.js';
import { runValkyrieDoCalculusAce } from '../packages/swarm/dist/index.js';

function assertMilli(value, label) {
  assert.equal(Number.isInteger(value), true, `${label} must be integer, got ${value}`);
  assert.equal(value >= 0 && value <= 1000, true, `${label}=${value} out of [0, 1000]`);
}

test('7D.1 NCD: identity, symmetry, zlib port, template compression savings & Heimdall isolation', () => {
  const base =
    'Pump manifold pressure exceeded safe threshold after coolant valve seized during thermal cycle.';
  const nearDup =
    'Pump manifold pressure exceeded safe threshold after coolant valve jammed during thermal cycle.';
  const unrelated = 'Botanical moss thrives on granite cliffs near foggy coastal fjords in autumn.';

  // Pure runtime-agnostic LZ77 default
  const idRes = computeNcdMilli(base, base);
  assert.equal(idRes.distanceMilli, 0);
  assert.equal(idRes.similarityMilli, 1000);

  const ab = computeNcdMilli(base, nearDup);
  const ba = computeNcdMilli(nearDup, base);
  const un = computeNcdMilli(base, unrelated);
  assertMilli(ab.distanceMilli, 'ab.distanceMilli');
  assertMilli(un.distanceMilli, 'un.distanceMilli');
  assert.equal(ab.distanceMilli, ba.distanceMilli); // exact symmetry
  assert.ok(
    ab.distanceMilli < un.distanceMilli,
    `Expected near-dup distance (${ab.distanceMilli}) < unrelated (${un.distanceMilli})`,
  );

  // Node zlib.deflateSync injected through optional compressor port
  const zlibPort = (bytes) => zlib.deflateSync(bytes, { level: 6 }).length;
  const zNear = computeNcdMilli(base, nearDup, { compressor: zlibPort });
  const zUnrel = computeNcdMilli(base, unrelated, { compressor: zlibPort });
  assertMilli(zNear.distanceMilli, 'zNear.distanceMilli');
  assertMilli(zUnrel.distanceMilli, 'zUnrel.distanceMilli');
  assert.ok(zNear.distanceMilli < zUnrel.distanceMilli);

  // Template compression savings K(y|x)
  const template = 'INCIDENT_REPORT sector=NORTH subsystem=COOLANT severity=HIGH summary=';
  const corpus = [
    `${template}valve_A_stuck_open`,
    `${template}valve_B_stuck_closed`,
    `${template}sensor_C_drift_detected`,
    `${template}pump_D_cavitation_spike`,
    `${template}TOP_SECRET_SEALED_PAYLOAD`,
  ];
  const score = scoreTemplateCompressionSavings(template, corpus, {
    sealedIndices: new Set([4]),
    observerRole: 'external',
  });
  assert.equal(score.sealedSkippedCount, 1);
  assert.equal(score.compressesCorpus, true);
  assert.ok(score.netSavingsBytes > 0);
  assert.ok(score.compressionSavingsMilli > 0);

  const noiseScore = scoreTemplateCompressionSavings(unrelated, corpus.slice(0, 4));
  assert.ok(score.compressionSavingsMilli > noiseScore.compressionSavingsMilli);
});

test('7D.2 CMI & Muninn opt-in dedup hook: pure BigInt I(X; Y | Z), redundancy suppression & Heimdall safety', () => {
  // Exact conditional independence: given Z, X and Y are independent -> CMI == 0
  const indepSamples = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 1, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 1, z: 1 },
    { x: 1, y: 0, z: 1 },
    { x: 1, y: 1, z: 1 },
  ];
  const indep = computeConditionalMutualInformationMilli(indepSamples);
  assert.equal(indep.cmiMilliBits, 0);
  assert.equal(indep.normalizedCmiMilli, 0);

  // Direct mutual info sanity: perfect copy X == Y -> MI ~ 1000 milli-bits (1 bit)
  const copyMi = computeMutualInformationMilli([
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ]);
  assert.ok(copyMi.miMilliBits >= 995 && copyMi.miMilliBits <= 1000);
  assert.equal(copyMi.normalizedMiMilli, 1000);

  // Card residual info: redundant restatement of parent Lid -> 0 residual
  const redundant = scoreCardResidualInfoMilli(
    'pump coolant failure valve',
    'pump coolant failure',
    'pump coolant failure valve',
  );
  assert.equal(redundant.cmiMilliBits, 0);
  assert.equal(redundant.normalizedResidualMilli, 0);
  assert.equal(redundant.novelGoalTokenCount, 0);

  const novel = scoreCardResidualInfoMilli(
    'bypass manifold pressure drop',
    'pump coolant bypass pressure drop',
    'pump coolant',
  );
  assert.ok(novel.cmiMilliBits > 0);
  assert.ok(novel.normalizedResidualMilli > 0);
  assert.equal(novel.novelGoalTokenCount, 3);

  // Muninn horizon dedup skips sealed & suppresses exact restatements
  const dedup = deduplicateHorizonByCmi(
    [
      { id: 'c-dup', text: 'pump coolant', baseScoreMilli: 900 },
      { id: 'c-novel', text: 'bypass pressure valve', baseScoreMilli: 700 },
      { id: 'c-secret', text: 'bypass pressure secret', boundary: { state: 'sealed' }, baseScoreMilli: 999 },
    ],
    { goalText: 'pump coolant bypass pressure valve', parentLidText: 'pump coolant', observerRole: 'external' },
  );
  assert.equal(dedup.sealedSkippedCount, 1);
  assert.deepEqual(
    dedup.selected.map((s) => s.candidate.id),
    ['c-novel'],
  );
  assert.deepEqual(
    dedup.suppressed.map((s) => s.candidate.id),
    ['c-dup'],
  );

  // Opt-in wire inside assembleFractalHorizon (default behavior untouched!)
  const engine = createEngine();
  const makeCard = (nuid, title, summaryDigest, state = 'open') => ({
    id: nuid,
    nuid,
    title,
    sig: 'CPT',
    type: 'CPT',
    tags: [],
    content: summaryDigest,
    fields: {},
    boundary: {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance: state === 'sealed' ? 'secret' : 'public',
      summaryDigest,
    },
    version: 1,
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-ROOT', 'Coolant Root', 'coolant pump loop'),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-DUP', 'Coolant Copy', 'coolant pump loop'),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-NOVEL', 'Bypass Valve', 'bypass valve pressure surge'),
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: { sourceNuid: 'ODIN-ROOT', targetNuid: 'ODIN-DUP', relationshipType: 'related_to', axis: 'semantic', direction: 'forward' },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: { sourceNuid: 'ODIN-ROOT', targetNuid: 'ODIN-NOVEL', relationshipType: 'related_to', axis: 'semantic', direction: 'forward' },
  });

  const world = engine.store.getWorld('default');
  const obs = { observer: 'external:reader', role: 'external' };

  const defaultHorizon = assembleFractalHorizon(world, 'ODIN-ROOT', obs, { maxZoom: 1 });
  assert.equal(defaultHorizon.document.nodes.length, 3);

  const dedupHorizon = assembleFractalHorizon(world, 'ODIN-ROOT', obs, {
    maxZoom: 1,
    queryText: 'coolant pump loop bypass valve pressure surge',
    enableCmiDedup: true,
    cmiMinResidualMilli: 1,
  });
  const ids = dedupHorizon.document.nodes.map((n) => n.id);
  assert.equal(ids.includes('ODIN-ROOT'), true);
  assert.equal(ids.includes('ODIN-NOVEL'), true);
  assert.equal(ids.includes('ODIN-DUP'), false);
});

test('7D.3 Information Bottleneck: compact goal-preserving Lid beats bloated Box copy', () => {
  const boxText =
    'coolant valve pressure failure monday shift coffee break weather forecast hallway paint audit notes';
  const compactLid = 'coolant valve pressure failure';
  const bloatedLid = boxText;
  const goalText = 'coolant valve pressure failure';

  const compact = scoreLidBottleneckMilli(boxText, compactLid, goalText, { betaMilli: 2000 });
  const bloated = scoreLidBottleneckMilli(boxText, bloatedLid, goalText, { betaMilli: 2000 });

  assert.equal(Number.isInteger(compact.lagrangianMilliBits), true);
  assertMilli(compact.compressionMilli, 'compact.compressionMilli');
  assertMilli(compact.relevanceRetentionMilli, 'compact.relevanceRetentionMilli');
  assertMilli(compact.qualityScoreMilli, 'compact.qualityScoreMilli');

  assert.ok(compact.compressionMilli > bloated.compressionMilli);
  assert.ok(compact.lagrangianMilliBits < bloated.lagrangianMilliBits);
  assert.ok(compact.qualityScoreMilli > bloated.qualityScoreMilli);

  // Direct discrete IB sample check
  const direct = computeInformationBottleneckMilli(
    [
      { x: 0, t: 0, y: 0 },
      { x: 1, t: 0, y: 0 },
      { x: 2, t: 1, y: 1 },
      { x: 3, t: 1, y: 1 },
    ],
    2000,
  );
  assert.equal(direct.compressionMilli, 500);
  assert.equal(direct.relevanceRetentionMilli, 1000);
});

test('7D.4 Pearl do-calculus ACE: pure estimator, Valkyrie isolated forks, [TBD] & Heimdall blocking', () => {
  // Pure estimator: positive ACE
  const pos = evaluateDoCalculusAce({
    treatmentId: 'valve_open',
    outcomeId: 'cooling_ok',
    trials: 2,
    runFork: (val, trial) => ({
      outcomeMilli: val === 1 ? 800 + trial * 20 : 200 + trial * 20,
    }),
  });
  assert.equal(pos.aceMilli, 600);
  assert.equal(pos.causalLeverageMilli, 600);
  assert.equal(pos.direction, 'positive');
  assert.equal(pos.blockedByHeimdall, false);
  assert.equal(pos.trialsExecuted, 2);

  // TBD_SENTINEL propagates without coercing to 0
  const tbd = evaluateDoCalculusAce({
    treatmentId: 'unknown_factor',
    outcomeId: 'cooling_ok',
    runFork: (val) => ({ outcomeMilli: val === 1 ? TBD_SENTINEL : 300 }),
  });
  assert.equal(tbd.aceMilli, TBD_SENTINEL);
  assert.equal(tbd.direction, 'tbd');

  // Heimdall blocks sealed treatment before calling runFork
  let forkCalled = false;
  const blocked = evaluateDoCalculusAce({
    treatmentId: 'secret_lever',
    outcomeId: 'cooling_ok',
    isSealedTreatment: true,
    observerRole: 'external',
    runFork: () => {
      forkCalled = true;
      return { outcomeMilli: 900 };
    },
  });
  assert.equal(forkCalled, false);
  assert.equal(blocked.blockedByHeimdall, true);
  assert.equal(blocked.aceMilli, TBD_SENTINEL);

  // Real @workspace/swarm Valkyrie fork ACE runner
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      id: 'ODIN-VALVE',
      nuid: 'ODIN-VALVE',
      title: 'Bypass Valve',
      sig: 'OBJ',
      type: 'OBJ',
      tags: [],
      content: 'Controls thermal bypass.',
      fields: { open: 0 },
      boundary: { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public', summaryDigest: 'Bypass Valve' },
      version: 1,
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      id: 'ODIN-SEALED-VALVE',
      nuid: 'ODIN-SEALED-VALVE',
      title: 'Secret Valve',
      sig: 'OBJ',
      type: 'OBJ',
      tags: [],
      content: 'TOP_SECRET',
      fields: { open: 0 },
      boundary: { state: 'sealed', ...defaultPermsForBoundaryState('sealed'), clearance: 'author-only', summaryDigest: 'Sealed' },
      version: 1,
    },
  });

  const liveAce = runValkyrieDoCalculusAce(engine, {
    treatmentNuid: 'ODIN-VALVE',
    outcomeId: 'stability_milli',
    observer: 'external:analyst',
    role: 'external',
    applyIntervention: (forkEngine, val) => {
      forkEngine.commands.card.update({
        actor: 'creator:odin',
        nuid: 'ODIN-VALVE',
        patch: { fields: { open: val } },
      });
    },
    measureOutcomeMilli: (forkEngine) => {
      const c = forkEngine.store.getWorld('default').cards.get('ODIN-VALVE');
      return c?.fields?.open === 1 ? 850 : 250;
    },
  });
  assert.equal(liveAce.aceMilli, 600);
  assert.equal(liveAce.causalLeverageMilli, 600);
  assert.equal(liveAce.mainCanonHashUnchanged, true);
  assert.equal(engine.store.getWorld('default').cards.get('ODIN-VALVE').fields.open, 0);

  // Sealed treatment blocked for external observer on live engine
  let liveForkCalled = false;
  const sealedLiveAce = runValkyrieDoCalculusAce(engine, {
    treatmentNuid: 'ODIN-SEALED-VALVE',
    outcomeId: 'stability_milli',
    observer: 'external:analyst',
    role: 'external',
    applyIntervention: () => {
      liveForkCalled = true;
    },
    measureOutcomeMilli: () => 999,
  });
  assert.equal(liveForkCalled, false);
  assert.equal(sealedLiveAce.blockedByHeimdall, true);
  assert.equal(sealedLiveAce.aceMilli, TBD_SENTINEL);
});

test('7D.5 hybrid relevance combiner: BM25 front door, zero sealed side-channel, [TBD] preservation & replay parity', () => {
  const candidates = [
    { id: 'dup', text: 'coolant pump loop failure', aceMilli: TBD_SENTINEL },
    { id: 'novel-causal', text: 'coolant bypass valve pressure spike relief', aceMilli: 800 },
    { id: 'noise', text: 'botanical moss granite cliff autumn fjord', aceMilli: 50 },
    { id: 'sealed-doc', text: 'coolant bypass valve TOP_SECRET_TOKEN', boundary: { state: 'sealed' }, aceMilli: 999 },
  ];

  const bm = scoreBm25FrontDoorMilli(candidates, 'coolant bypass valve pressure', {
    observerRole: 'external',
  });
  assert.equal(bm.sealedSkippedCount, 1);
  assert.equal(bm.visibleCount, 3);
  assert.equal(JSON.stringify(bm).includes('TOP_SECRET_TOKEN'), false);

  const r1 = rankByHybridRelevance(candidates, {
    queryText: 'coolant bypass valve pressure spike',
    parentLidText: 'coolant pump loop failure',
    observerRole: 'external',
  });
  const r2 = rankByHybridRelevance(candidates, {
    queryText: 'coolant bypass valve pressure spike',
    parentLidText: 'coolant pump loop failure',
    observerRole: 'external',
  });

  assert.deepEqual(r1, r2); // bit-exact replay parity
  assert.equal(r1.sealedSkippedCount, 1);
  assert.equal(r1.ranked[0].candidate.id, 'novel-causal');
  assert.equal(r1.ranked[r1.ranked.length - 1].candidate.id, 'noise');

  // [TBD] ACE preserved explicitly instead of coerced to 0
  const dupEntry = r1.ranked.find((e) => e.candidate.id === 'dup');
  assert.equal(dupEntry.aceLeverageMilli, TBD_SENTINEL);
  assert.deepEqual(dupEntry.tbdComponents, ['ace']);
  assertMilli(dupEntry.scoreMilli, 'dup.scoreMilli');

  // [TBD] query preserves TBD_SENTINEL across results
  const tbdQuery = rankByHybridRelevance(candidates, {
    queryText: '[TBD:goal]',
    observerRole: 'external',
  });
  assert.equal(tbdQuery.sealedSkippedCount, 1);
  assert.equal(tbdQuery.ranked[0].scoreMilli, TBD_SENTINEL);
  assert.ok(tbdQuery.ranked[0].tbdComponents.includes('query'));
});
