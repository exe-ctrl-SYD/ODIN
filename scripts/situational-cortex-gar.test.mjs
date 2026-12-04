import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  CORTEX_HEB_CEIL,
  CORTEX_IDLE_DAYS,
  CORTEX_MAX_RING_EVENTS,
  CORTEX_MAX_SPROUTS,
  CORTEX_MIN_COFIRE,
  CORTEX_MIN_WAKE,
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  FactArena,
  InMemoryJournalStore,
  SituationalCortex,
  attachFactRevisionJournal,
  createBeliefLedger,
  createEngine,
  createUnifiedCognitiveCore,
  detectPromiseBookTampering,
  normalizeConceptPairKey,
  pickSmartAction,
  runRealGraphGarDecision,
  validateSituationalFitEvent,
  validateSproutShortcutEvent,
} from '../packages/core/dist/index.js';
import {
  appendCortexAuditEventsJsonl,
  countNonEmptyLinesFast,
  loadSituationalCortexSnapshot,
  resolveWorkspacePaths,
  saveSituationalCortexSnapshot,
} from '../packages/core-store-json/dist/index.js';
import { runYmirDraftInSandbox } from '../packages/swarm/dist/index.js';

async function httpJson(baseUrl, method, route, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(route, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      u,
      {
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : undefined,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode, json: text ? JSON.parse(text) : {} });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function buildMultiDomainWorld() {
  const engine = createEngine();
  const cards = [
    // Village domain: shared seed water_trouble -> spoiled_well vs broken_pump vs drain_overflow
    { nuid: 'ODIN-CPT-WATER-0001', title: 'water_trouble', sig: 'CPT', type: 'CPT', tags: ['water', 'alert'], content: 'Town water supply complaint.' },
    { nuid: 'ODIN-EVT-SPOIL-0002', title: 'spoiled_well', sig: 'EVT', type: 'EVT', tags: ['smells_foul', 'metallic_taste'], fields: { smells_foul: true }, content: 'Contaminated cistern with metallic taste.' },
    { nuid: 'ODIN-EVT-PUMP-0003', title: 'broken_pump', sig: 'EVT', type: 'EVT', tags: ['grinding_sound', 'rusty_valve'], fields: { grinding_sound: true }, content: 'Mechanical pump jamming.' },
    { nuid: 'ODIN-EVT-DRAIN-0004', title: 'drain_overflow', sig: 'EVT', type: 'EVT', tags: ['festival_crowd', 'flooded_well'], fields: { festival_crowd: true, flooded_well: true }, content: 'Festival surface runoff flooding.' },
    // Ops domain: shared seed latency_spike -> db_lock vs cache_eviction
    { nuid: 'ODIN-CPT-LAT-0005', title: 'latency_spike', sig: 'CPT', type: 'CPT', tags: ['ops', 'p99'], content: 'API p99 latency spike.' },
    { nuid: 'ODIN-EVT-DBLK-0006', title: 'db_lock', sig: 'EVT', type: 'EVT', tags: ['lock_wait', 'tx_queue'], fields: { lock_wait: true }, content: 'Primary database write lock contention.' },
    { nuid: 'ODIN-EVT-CACHE-0007', title: 'cache_eviction', sig: 'EVT', type: 'EVT', tags: ['oom_pressure', 'miss_storm'], fields: { oom_pressure: true }, content: 'Hot cache slab eviction cascade.' },
  ];
  for (const c of cards) {
    engine.commands.card.create({ actor: 'creator:odin', card: c });
  }
  const links = [
    { id: 'lnk-w-spoil', sourceNuid: 'ODIN-CPT-WATER-0001', targetNuid: 'ODIN-EVT-SPOIL-0002', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
    { id: 'lnk-w-pump', sourceNuid: 'ODIN-CPT-WATER-0001', targetNuid: 'ODIN-EVT-PUMP-0003', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
    { id: 'lnk-w-drain', sourceNuid: 'ODIN-CPT-WATER-0001', targetNuid: 'ODIN-EVT-DRAIN-0004', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 420 },
    { id: 'lnk-o-dblk', sourceNuid: 'ODIN-CPT-LAT-0005', targetNuid: 'ODIN-EVT-DBLK-0006', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
    { id: 'lnk-o-cache', sourceNuid: 'ODIN-CPT-LAT-0005', targetNuid: 'ODIN-EVT-CACHE-0007', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
  ];
  for (const l of links) {
    engine.commands.link.create({ actor: 'creator:odin', link: l });
  }
  return engine;
}

test('8.1 Multi-domain Situational Fit, non-destructive not-here narrowing, HEB_CEIL=100, dryRun/freeze, and canon immutability', () => {
  const engine = buildMultiDomainWorld();
  const world = engine.store.getWorld('default');
  const canonBefore = engine.queries.canonicalHash({ worldId: 'default' });
  const linkWeightsBefore = world.links.map((l) => l.weightMilli);

  const cortex = new SituationalCortex({ seed: 7 });

  // Situation A (Village smells_foul -> spoiled_well) vs Situation B (Village grinding_sound -> broken_pump)
  for (let day = 1; day <= 4; day += 1) {
    cortex.beginDay(day);
    runRealGraphGarDecision(world, cortex, {
      predictionId: `p-a-${day}`,
      seeds: ['water_trouble'],
      clues: { smells_foul: 900 },
      outcomeKeys: ['spoiled_well', 'broken_pump', 'drain_overflow'],
    });
    runRealGraphGarDecision(world, cortex, {
      predictionId: `p-b-${day}`,
      seeds: ['water_trouble'],
      clues: { grinding_sound: 900 },
      outcomeKeys: ['spoiled_well', 'broken_pump', 'drain_overflow'],
    });
    // Ops domain pair also learns independently in the same cortex
    runRealGraphGarDecision(world, cortex, {
      predictionId: `p-ops-${day}`,
      seeds: ['latency_spike'],
      clues: { lock_wait: 900 },
      outcomeKeys: ['db_lock', 'cache_eviction'],
    });
    cortex.consolidateSleep([
      { predictionId: `p-a-${day}`, truthOutcome: 'spoiled_well', hardVerifier: 'sealed_key', verifierRef: `day:${day}:a` },
      { predictionId: `p-b-${day}`, truthOutcome: 'broken_pump', hardVerifier: 'sealed_key', verifierRef: `day:${day}:b` },
      { predictionId: `p-ops-${day}`, truthOutcome: 'db_lock', hardVerifier: 'test_oracle', verifierRef: `day:${day}:ops` },
    ], { day });
  }

  const ctxA = cortex.makeContext(['water_trouble'], { smells_foul: 900 });
  const ctxB = cortex.makeContext(['water_trouble'], { grinding_sound: 900 });
  const ctxOps = cortex.makeContext(['latency_spike'], { lock_wait: 900 });

  assert.equal(cortex.isRuledOut(ctxA, 'broken_pump'), true, 'Situation A should narrow broken_pump non-destructively');
  assert.equal(cortex.isRuledOut(ctxB, 'broken_pump'), false, 'Alternate Situation B must NOT stay ruled out for broken_pump');
  assert.equal(cortex.isRuledOut(ctxOps, 'cache_eviction'), true);
  assert.equal(cortex.isRuledOut(ctxOps, 'db_lock'), false);

  // Bounded homeostatic co-firing strictly <= HEB_CEIL = 100
  for (let d = 5; d <= 45; d += 1) {
    cortex.beginDay(d);
    cortex.recordCoFiring('water_trouble', 'spoiled_well', true, CORTEX_MIN_COFIRE + 2);
    cortex.consolidateSleep([], { day: d });
  }
  const offset = cortex.getGeneralOffset(normalizeConceptPairKey('water_trouble', 'spoiled_well'));
  assert.ok(offset > 0 && offset <= CORTEX_HEB_CEIL, `expected 0 < offset <= ${CORTEX_HEB_CEIL}, got ${offset}`);

  // dryRun and freeze must leave stateHash identical and emit would_have_changed
  const hashBeforeFreeze = cortex.stateHash();
  runRealGraphGarDecision(world, cortex, {
    predictionId: 'p-dry-1',
    seeds: ['water_trouble'],
    clues: { smells_foul: 900 },
    outcomeKeys: ['spoiled_well', 'broken_pump'],
  });
  const dryRes = cortex.consolidateSleep([
    { predictionId: 'p-dry-1', truthOutcome: 'spoiled_well', hardVerifier: 'sealed_key', verifierRef: 'dry:1' },
  ], { dryRun: true, day: 46 });
  assert.equal(dryRes.dryRun, true);
  assert.equal(dryRes.stateHash, hashBeforeFreeze);
  assert.ok(cortex.getRecentAuditEvents().some((e) => e.type === 'would_have_changed' && e.payload.applied === false));

  cortex.freezeLearning(true);
  const frozenRes = cortex.consolidateSleep([
    { predictionId: 'p-dry-1', truthOutcome: 'broken_pump', hardVerifier: 'sealed_key', verifierRef: 'freeze:1' },
  ], { dryRun: false, day: 47 });
  assert.equal(frozenRes.frozen, true);
  assert.equal(frozenRes.stateHash, hashBeforeFreeze);

  // Canon & CoreLinkRecord.weightMilli must remain byte-identical
  assert.equal(engine.queries.canonicalHash({ worldId: 'default' }), canonBefore);
  assert.deepEqual(world.links.map((l) => l.weightMilli), linkWeightsBefore);
});

test('8.2 Story Cortex 4-crack fixes: OOD novelty, unified observed+asked clue transfer, cycle-free receipts, and 120-day RAM ring + JSONL disk spill under 96 MB heap', () => {
  const engine = buildMultiDomainWorld();
  const world = engine.store.getWorld('default');
  const cortex = new SituationalCortex({ seed: 11 });

  // Crack 1 (OOD novelty): heavy prior majority history on water_trouble + smells_foul -> spoiled_well
  for (let day = 1; day <= 6; day += 1) {
    cortex.beginDay(day);
    runRealGraphGarDecision(world, cortex, {
      predictionId: `maj-${day}`,
      seeds: ['water_trouble'],
      clues: { smells_foul: 900 },
      outcomeKeys: ['spoiled_well', 'broken_pump', 'drain_overflow'],
    });
    cortex.consolidateSleep([
      { predictionId: `maj-${day}`, truthOutcome: 'spoiled_well', hardVerifier: 'sealed_key', verifierRef: `maj:${day}` },
    ], { day });
  }

  // Novel unseen clues matching drain_overflow must trigger OOD guard, damp stale caseSupMilli, and pick drain_overflow
  const novelDecision = runRealGraphGarDecision(world, cortex, {
    seeds: ['water_trouble'],
    clues: { festival_crowd: 900, flooded_well: 900 },
    outcomeKeys: ['spoiled_well', 'broken_pump', 'drain_overflow'],
  });
  assert.equal(novelDecision.isNovelOod, true);
  assert.equal(novelDecision.pick, 'drain_overflow');
  const staleEntry = novelDecision.ranked.find((r) => r.outcomeKey === 'spoiled_well');
  assert.ok(staleEntry && staleEntry.caseSupMilli <= 200, 'OOD novelty must damp stale majority case support');

  // Crack 2 (day-like unified observed + asked): train via Tier-2 resolveExternalClue on fresh ambiguous world
  const ambigEngine = createEngine();
  ambigEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-CPT-SYM-1', title: 'symptom_x', sig: 'CPT', type: 'CPT', content: 'Ambiguous signal X.' } });
  ambigEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-CPT-SYM-2', title: 'symptom_y', sig: 'CPT', type: 'CPT', content: 'Ambiguous signal Y.' } });
  ambigEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-CPT-SYM-3', title: 'symptom_z', sig: 'CPT', type: 'CPT', content: 'Ambiguous signal Z.' } });
  ambigEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-ALPHA-2', title: 'cause_alpha', sig: 'EVT', type: 'EVT', tags: ['blue_flame'], content: 'Alpha branch.' } });
  ambigEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-BETA-3', title: 'cause_beta', sig: 'EVT', type: 'EVT', tags: ['green_smoke'], content: 'Beta branch.' } });
  for (const [idPrefix, src] of [['x', 'ODIN-CPT-SYM-1'], ['y', 'ODIN-CPT-SYM-2'], ['z', 'ODIN-CPT-SYM-3']]) {
    ambigEngine.commands.link.create({ actor: 'creator:odin', link: { id: `lnk-amb-${idPrefix}-a`, sourceNuid: src, targetNuid: 'ODIN-EVT-ALPHA-2', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 } });
    ambigEngine.commands.link.create({ actor: 'creator:odin', link: { id: `lnk-amb-${idPrefix}-b`, sourceNuid: src, targetNuid: 'ODIN-EVT-BETA-3', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 } });
  }
  const ambWorld = ambigEngine.store.getWorld('default');
  const askCortex = new SituationalCortex({ seed: 13 });

  for (let d = 1; d <= 2; d += 1) {
    askCortex.beginDay(d);
    const dAsk = runRealGraphGarDecision(ambWorld, askCortex, {
      predictionId: `ask-${d}`,
      seeds: d === 1 ? ['symptom_x'] : ['symptom_y'],
      outcomeKeys: ['cause_alpha', 'cause_beta'],
      resolveExternalClue: (tag) => (tag === 'blue_flame' ? 900 : 0),
    });
    assert.equal(dAsk.askOutcome?.source, 'external');
    askCortex.consolidateSleep([
      { predictionId: `ask-${d}`, truthOutcome: 'cause_alpha', hardVerifier: 'test_oracle', verifierRef: `ask:${d}` },
    ], { day: d });
  }

  // Day-like query with blue_flame visibly observed upfront across a fresh context -> zero asks, unified stats used!
  const dDayLike = runRealGraphGarDecision(ambWorld, askCortex, {
    seeds: ['symptom_z'],
    clues: { blue_flame: 900 },
    outcomeKeys: ['cause_alpha', 'cause_beta'],
  });
  assert.equal(dDayLike.pick, 'cause_alpha');
  assert.equal(dDayLike.stats.asksUsed, 0);
  const alphaScore = dDayLike.ranked.find((r) => r.outcomeKey === 'cause_alpha');
  assert.ok(alphaScore && alphaScore.unifiedClueEvMilli >= 800, `expected unifiedClueEvMilli >= 800, got ${alphaScore?.unifiedClueEvMilli}`);

  // Crack 3: Cycle-free receipts across bidirectional cycle A <-> B <-> C
  const cycEngine = createEngine();
  cycEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-CPT-CYCA-1', title: 'node_a', sig: 'CPT', type: 'CPT', content: 'Hub A.' } });
  cycEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-CPT-CYCB-2', title: 'node_b', sig: 'CPT', type: 'CPT', content: 'Relay B.' } });
  cycEngine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-CYCC-3', title: 'node_c', sig: 'EVT', type: 'EVT', content: 'Outcome C.' } });
  cycEngine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-ab', sourceNuid: 'ODIN-CPT-CYCA-1', targetNuid: 'ODIN-CPT-CYCB-2', relationshipType: 'related_to', direction: 'bidirectional', axis: 'causal', weightMilli: 700, isBidirectional: true } });
  cycEngine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-bc', sourceNuid: 'ODIN-CPT-CYCB-2', targetNuid: 'ODIN-EVT-CYCC-3', relationshipType: 'causes', direction: 'bidirectional', axis: 'causal', weightMilli: 700, isBidirectional: true } });
  cycEngine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-ca', sourceNuid: 'ODIN-EVT-CYCC-3', targetNuid: 'ODIN-CPT-CYCA-1', relationshipType: 'loops_to', direction: 'bidirectional', axis: 'causal', weightMilli: 650, isBidirectional: true } });
  const cycRes = runRealGraphGarDecision(cycEngine.store.getWorld('default'), new SituationalCortex({ seed: 3 }), {
    seeds: ['node_a'],
    outcomeKeys: ['node_c'],
  });
  const hopStrings = cycRes.receipt ? cycRes.receipt.split(' ; ').map((h) => h.split(' (')[0]) : [];
  assert.ok(hopStrings.length >= 1, 'expected non-empty receipt on cyclic path');
  assert.equal(new Set(hopStrings).size, hopStrings.length, `receipt repeated hops: ${cycRes.receipt}`);

  // Crack 4: 120-day bounded RAM ring (<= 256) + JSONL disk spill + snapshot reload under 96 MB heap
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-cortex-120d-'));
  try {
    const wsPaths = resolveWorkspacePaths(tmpDir, 'longrun');
    const longCortex = new SituationalCortex({ seed: 29 });
    for (let day = 1; day <= 120; day += 1) {
      longCortex.beginDay(day);
      runRealGraphGarDecision(world, longCortex, {
        predictionId: `d120-${day}`,
        seeds: ['water_trouble'],
        clues: day % 2 === 0 ? { smells_foul: 900 } : { grinding_sound: 900 },
        outcomeKeys: ['spoiled_well', 'broken_pump', 'drain_overflow'],
      });
      longCortex.recordCoFiring('water_trouble', 'spoiled_well', true, CORTEX_MIN_COFIRE);
      longCortex.consolidateSleep([
        {
          predictionId: `d120-${day}`,
          truthOutcome: day % 2 === 0 ? 'spoiled_well' : 'broken_pump',
          hardVerifier: 'sealed_key',
          verifierRef: `d120:${day}`,
        },
      ], { day });
      const spilled = longCortex.drainPendingAuditEvents();
      if (spilled.length > 0) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, spilled);
      }
    }
    assert.ok(
      longCortex.getRecentAuditEvents().length <= CORTEX_MAX_RING_EVENTS,
      `RAM ring exceeded ${CORTEX_MAX_RING_EVENTS}: ${longCortex.getRecentAuditEvents().length}`,
    );
    const diskLines = countNonEmptyLinesFast(wsPaths.cortexAuditPath);
    assert.ok(diskLines > CORTEX_MAX_RING_EVENTS, `expected > ${CORTEX_MAX_RING_EVENTS} JSONL audit lines on disk, got ${diskLines}`);

    saveSituationalCortexSnapshot(wsPaths.cortexPath, longCortex.exportSnapshot());
    const reloaded = new SituationalCortex({ seed: 29 });
    const loadedSnap = loadSituationalCortexSnapshot(wsPaths.cortexPath);
    assert.ok(loadedSnap !== null);
    reloaded.importSnapshot(loadedSnap);
    assert.equal(reloaded.stateHash(), longCortex.stateHash());
    assert.ok(process.memoryUsage().heapUsed < 96 * 1024 * 1024);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('8.3 Real-Graph Huginn secrecy, Tier-1 BeliefLedger lookup vs Tier-3 [GAR_ASK] Whisper, dormancy/wake, and sprouts <= 6', () => {
  const engine = createEngine();
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-LOC-SQ-1', title: 'village_square', sig: 'LOC', type: 'LOC', content: 'Public square.' } });
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-WELL-2', title: 'village_well', sig: 'EVT', type: 'EVT', tags: ['iron_grate', 'outcome'], content: 'Well collapse.' } });
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-CELLAR-3', title: 'flooded_cellar', sig: 'EVT', type: 'EVT', tags: ['locked_hatch', 'outcome'], content: 'Cellar leak.' } });
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'ODIN-EVT-SECRET-4', title: 'secret_cult', sig: 'EVT', type: 'EVT', boundary: { state: 'sealed', clearance: 'author-only' }, tags: ['iron_grate', 'outcome'], fields: { iron_grate: true }, content: 'Hidden GM truth.' } });

  engine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-sq-well', sourceNuid: 'ODIN-LOC-SQ-1', targetNuid: 'ODIN-EVT-WELL-2', relationshipType: 'near', direction: 'forward', axis: 'spatial', weightMilli: 500 } });
  engine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-sq-cellar', sourceNuid: 'ODIN-LOC-SQ-1', targetNuid: 'ODIN-EVT-CELLAR-3', relationshipType: 'near', direction: 'forward', axis: 'spatial', weightMilli: 500 } });
  engine.commands.link.create({ actor: 'creator:odin', link: { id: 'lnk-sq-secret', sourceNuid: 'ODIN-LOC-SQ-1', targetNuid: 'ODIN-EVT-SECRET-4', relationshipType: 'hides', direction: 'forward', axis: 'epistemic', isSecret: true, weightMilli: 950 } });

  const world = engine.store.getWorld('default');
  const linkCountBefore = world.links.length;
  const cortex = new SituationalCortex({ seed: 17 });

  // Tier 3 [GAR_ASK]: player sees only village_well vs flooded_cellar, discriminating clue is [TBD] -> stages [GAR_ASK] without leaking secret_cult
  const tier3Decision = runRealGraphGarDecision(world, cortex, {
    seeds: ['village_square'],
    observer: 'player:alice',
    role: 'player',
  });
  assert.ok(tier3Decision.stats.blockedBySecrecy >= 2, 'Huginn secrecy must block secret_cult card and author_only link');
  assert.ok(!tier3Decision.ranked.some((r) => r.outcomeKey === 'secret_cult'), 'secret_cult must NEVER appear in player rankings');
  assert.ok(!tier3Decision.receipt.includes('secret_cult'));
  assert.equal(tier3Decision.askOutcome?.source, 'unresolved_whisper');
  assert.ok(tier3Decision.pendingWhisperAsk?.message.startsWith('[GAR_ASK]'));

  // Tier 1 BeliefLedger silent resolution (zero whispers): populate iron_grate on visible card in BeliefLedger
  const arena = new FactArena({ initialCapacity: 256 });
  const journal = new InMemoryJournalStore();
  attachFactRevisionJournal(arena, journal, 'gar-tier1');
  const ledger = createBeliefLedger({ arena, journal, worldId: 'gar-tier1' });
  ledger.recordObservation({
    entity: 'ODIN-EVT-WELL-2',
    key: 'iron_grate',
    value: true,
    confidenceMilli: 900,
    status: 'confirmed',
    sourceDoc: 'scout-report.md',
    spanStart: 0,
    spanEnd: 12,
  });

  const tier1Decision = runRealGraphGarDecision(world, cortex, {
    seeds: ['village_square'],
    observer: 'player:alice',
    role: 'player',
    beliefLedger: ledger,
  });
  assert.equal(tier1Decision.askOutcome?.source, 'vault');
  assert.equal(tier1Decision.pendingWhisperAsk, null, 'Tier-1 BeliefLedger resolution must NOT emit Whisper');
  assert.equal(tier1Decision.pick, 'village_well');

  // Overlay Dormancy / Wake
  const dormCortex = new SituationalCortex({ seed: 19 });
  const dormKey = normalizeConceptPairKey('village_square', 'village_well');
  const snap = dormCortex.exportSnapshot();
  snap.generalOverlay[dormKey] = -210; // 350 - 210 = 140 < CORTEX_DORMANT_FLOOR (150)
  dormCortex.importSnapshot(snap);
  for (let d = 1; d <= CORTEX_IDLE_DAYS + 1; d += 1) {
    dormCortex.beginDay(d);
    dormCortex.consolidateSleep([], { day: d });
  }
  assert.equal(dormCortex.isEdgeDormant(dormKey), true);

  dormCortex.beginDay(CORTEX_IDLE_DAYS + 2);
  dormCortex.recordCoFiring('village_square', 'village_well', true, CORTEX_MIN_WAKE);
  const wakeRes = dormCortex.consolidateSleep([], { day: CORTEX_IDLE_DAYS + 2 });
  assert.equal(wakeRes.wokenDormantCount, 1);
  assert.equal(dormCortex.isEdgeDormant(dormKey), false);

  // Overlay-only Sprouts <= 6 (forward activation increases for sprouted link, canon world.links untouched)
  const spCortex = new SituationalCortex({ seed: 23 });
  for (let s = 1; s <= CORTEX_MAX_SPROUTS + 3; s += 1) {
    const tgt = `flooded_cellar_${s}`;
    const ctx = spCortex.makeContext(['village_square'], {});
    spCortex.recordPrediction({
      id: `sp-pred-${s}`,
      ctx,
      ranked: [{ outcomeKey: 'village_well', actMilli: 600 }],
      edgePathsByOutcome: {},
    });
    spCortex.beginDay(s);
    spCortex.consolidateSleep([
      {
        predictionId: `sp-pred-${s}`,
        truthOutcome: s === 1 ? 'flooded_cellar' : tgt,
        causalSourceConcept: 'village_square',
        hardVerifier: 'sealed_key',
        verifierRef: `sp:${s}`,
      },
    ], { day: s });
  }
  assert.equal(spCortex.getSprouts().length, CORTEX_MAX_SPROUTS, `sprouts must stay <= ${CORTEX_MAX_SPROUTS}`);
  assert.equal(world.links.length, linkCountBefore, 'sprouts must NEVER mutate canon world.links');
});

test('8.4 Determinism, Promise Book tamper rejection, Norn/UnifiedCore/Ymir hooks, and Observatory /api/cortex/* endpoints', async () => {
  const engine = buildMultiDomainWorld();
  const world = engine.store.getWorld('default');

  // Double-replay determinism
  const runReplay = () => {
    const c = new SituationalCortex({ seed: 42 });
    c.beginDay(1);
    const d1 = runRealGraphGarDecision(world, c, {
      predictionId: 'rep-1',
      seeds: ['water_trouble'],
      clues: { smells_foul: 900 },
      outcomeKeys: ['spoiled_well', 'broken_pump'],
    });
    c.recordCoFiring('water_trouble', 'spoiled_well', true, CORTEX_MIN_COFIRE);
    c.consolidateSleep([
      { predictionId: 'rep-1', truthOutcome: 'spoiled_well', hardVerifier: 'sealed_key', verifierRef: 'rep:1' },
    ], { day: 1 });
    return { stateHash: c.stateHash(), replayHash: d1.replayHash };
  };
  assert.deepEqual(runReplay(), runReplay());

  // Promise Book tamper checks
  const tampered = detectPromiseBookTampering(
    '---\nlorescript: "5.0"\n---\n$FitCap = [900]\n$MaxSprouts = [50]\n$HebbCeiling = [500]\n',
  );
  assert.equal(tampered.tampered, true);
  assert.ok(tampered.reasons.some((v) => v.includes('FitCap')));
  assert.ok(tampered.reasons.some((v) => v.includes('MaxSprouts')));
  assert.ok(tampered.reasons.some((v) => v.includes('HebbCeiling')));

  const badFitNuid = validateSituationalFitEvent({
    id: 'fit-bad',
    ctxSig: 'sig1',
    edgeKey: 'ODIN-PER-ALICE~ODIN-LOC-SQ',
    deltaMilli: 10,
    newFitMilli: 10,
    hardVerifier: 'sealed_key',
    verifierRef: 'ref',
    day: 1,
    mutatesCanon: false,
    mutatesWeightMilli: false,
  });
  assert.equal(badFitNuid.ok, false);

  const badSproutSoft = validateSproutShortcutEvent({
    id: 'sp-bad',
    sourceConcept: 'water_trouble',
    targetConcept: 'spoiled_well',
    ctxSig: 'sig1',
    weightMilli: 200,
    totalSproutsAfter: 1,
    hardVerifier: 'model_self_report',
    verifierRef: 'ref',
    day: 1,
    mutatesCanon: true,
    mutatesWeightMilli: true,
  });
  assert.equal(badSproutSoft.ok, false);

  // Norn SmartAction situational fit + "not here" tiering hook
  const nornCortex = new SituationalCortex({ seed: 55 });
  const actCtx = nornCortex.makeContext(['water_trouble'], { smells_foul: 900 });
  nornCortex.recordPrediction({
    id: 'norn-pred-1',
    ctx: actCtx,
    ranked: [{ outcomeKey: 'act_wrong', actMilli: 500 }, { outcomeKey: 'act_good', actMilli: 200 }],
    edgePathsByOutcome: {
      act_good: [{ edgeKey: normalizeConceptPairKey('actor', 'act_good'), shareMilli: 1000, logitMilli: 500 }],
    },
  });
  nornCortex.beginDay(1);
  nornCortex.consolidateSleep([
    { predictionId: 'norn-pred-1', truthOutcome: 'act_good', hardVerifier: 'test_oracle', verifierRef: 'norn:1' },
  ], { day: 1 });
  const gathered = [
    {
      id: 'act_wrong',
      cost: 2,
      preconditions: [],
      effects: [{ fact: 'relief', operation: 'add', value: 200 }],
      tags: [],
      cooldownTicks: 0,
      visibility: 'public',
      ease: { need: 'safety', easeMilli: 700, isTbd: false },
    },
    {
      id: 'act_good',
      cost: 2,
      preconditions: [],
      effects: [{ fact: 'relief', operation: 'add', value: 200 }],
      tags: [],
      cooldownTicks: 0,
      visibility: 'public',
      ease: { need: 'safety', easeMilli: 400, isTbd: false },
    },
  ];
  const smartReceipt = pickSmartAction(
    gathered,
    { actorId: 'actor', facts: {}, needs: { safety: 900 }, mood: 'Focused', energyMilli: 1000 },
    55,
    { situationalCortex: nornCortex, situation: actCtx },
  );
  assert.equal(smartReceipt.winnerId, 'act_good', 'Norn pickSmartAction must deprioritize ruledOutHere act_wrong to tier 1');

  // UnifiedCognitiveCore + Ymir sandbox determinism check
  const unified = createUnifiedCognitiveCore({ seed: 7 });
  const canonPre = engine.queries.canonicalHash({ worldId: 'default' });
  const uGar = unified.runGarDecision(world, {
    seeds: ['water_trouble'],
    clues: { smells_foul: 900 },
    outcomeKeys: ['spoiled_well', 'broken_pump'],
  });
  assert.equal(uGar.pick, 'spoiled_well');
  const sandboxVerdict = runYmirDraftInSandbox(
    engine,
    '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n',
    { worldId: 'default', seed: 7 },
  );
  assert.equal(sandboxVerdict.passed, true);
  assert.equal(sandboxVerdict.deterministic, true);
  assert.equal(engine.queries.canonicalHash({ worldId: 'default' }), canonPre);

  // Observatory HTTP /api/cortex/* integration
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-cortex-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Seed connected cards into observatory session engine via /api/core/card & /api/core/link
    for (const c of [
      { nuid: 'ODIN-CPT-PORT-100', title: 'port_delay', sig: 'CPT', content: 'Port delay root.', tags: ['maritime'], mode: 'discovery' },
      { nuid: 'ODIN-EVT-FOG-101', title: 'fog_bank', sig: 'EVT', content: 'Harbor fog.', tags: ['harbor_bell'], mode: 'discovery' },
      { nuid: 'ODIN-EVT-ICE-102', title: 'ice_jam', sig: 'EVT', content: 'Canal ice.', tags: ['frost_line'], mode: 'discovery' },
    ]) {
      const r = await httpJson(baseUrl, 'POST', '/api/core/card', c);
      assert.equal(r.status, 200);
    }
    for (const l of [
      { sourceNuid: 'ODIN-CPT-PORT-100', targetNuid: 'ODIN-EVT-FOG-101', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
      { sourceNuid: 'ODIN-CPT-PORT-100', targetNuid: 'ODIN-EVT-ICE-102', relationshipType: 'causes', direction: 'forward', axis: 'causal', weightMilli: 500 },
    ]) {
      const lr = await httpJson(baseUrl, 'POST', '/api/core/link', l);
      assert.equal(lr.status, 200);
    }

    const s0 = await httpJson(baseUrl, 'GET', '/api/cortex/state');
    assert.equal(s0.status, 200);
    assert.equal(s0.json.ok, true);

    const dRes = await httpJson(baseUrl, 'POST', '/api/cortex/decide', {
      predictionId: 'http-pred-1',
      seeds: ['port_delay'],
      outcomeKeys: ['fog_bank', 'ice_jam'],
    });
    assert.equal(dRes.status, 200);
    assert.equal(dRes.json.ok, true);
    assert.ok(dRes.json.decision.pendingWhisperAsk !== null, 'expected [GAR_ASK] whisper on equal-weight harbor ambiguity');

    const wRes = await httpJson(baseUrl, 'GET', '/api/whispers');
    assert.equal(wRes.status, 200);
    assert.ok((wRes.json.whispers ?? []).some((w) => w.kind === 'gar_ask' && w.source === 'gar'));

    const vDry = await httpJson(baseUrl, 'POST', '/api/cortex/verify', {
      dryRun: true,
      day: 1,
      reveals: [{ predictionId: 'http-pred-1', truthOutcome: 'fog_bank', hardVerifier: 'sealed_key', verifierRef: 'http:dry' }],
    });
    assert.equal(vDry.status, 200);
    assert.equal(vDry.json.summary.dryRun, true);

    const vLive = await httpJson(baseUrl, 'POST', '/api/cortex/verify', {
      dryRun: false,
      day: 1,
      cofirings: [{ conceptA: 'port_delay', conceptB: 'fog_bank', seeded: true, ticks: 3 }],
      reveals: [{ predictionId: 'http-pred-1', truthOutcome: 'fog_bank', hardVerifier: 'sealed_key', verifierRef: 'http:live' }],
    });
    assert.equal(vLive.status, 200);
    assert.equal(vLive.json.summary.dryRun, false);

    const aRes = await httpJson(baseUrl, 'GET', '/api/cortex/audit');
    assert.equal(aRes.status, 200);
    assert.ok(aRes.json.ringEvents.length >= 1);
    assert.ok(aRes.json.auditDiskLines >= 1);
    assert.ok(typeof aRes.json.stateHash === 'string' && aRes.json.stateHash.length > 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
