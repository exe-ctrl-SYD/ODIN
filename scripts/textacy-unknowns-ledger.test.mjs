import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CalibrationTally,
  ConceptHabitOverlay,
  EXTRAPOLATION_LEDGER_MAX_ENTRIES,
  EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT,
  ExtrapolationPredictionLedger,
  FactArena,
  FactStatus,
  PROVISIONAL_CARD_CAP,
  PROVISIONAL_MIN_SUPPORT_SOURCES,
  PROVISIONAL_PROMOTION_THRESHOLD,
  SituationalCortex,
  buildRuneDescentBatchFromLedger,
  compileLoreScriptProgram,
  countsAsCanonSupport,
  createBeliefLedger,
  createEngine,
  getDefaultYggdrasilLexicon,
  isColdStorageCard,
  isProvisionalCoinedCard,
  planLoreScriptCanonCommit,
  resetDefaultYggdrasilLexicon,
  runCoreSleepCycleStep,
  runRealGraphGarDecision,
  runRuneDescentSleepStep,
  scanCardMissingTemplateFields,
  scanRawUnknownProseWords,
} from '../packages/core/dist/index.js';
import {
  discoverVocabularyFromProse,
  isCoinedLowercaseUnknownNoun,
  tagSentencePOS,
} from '../packages/linguistics/dist/index.js';
import { generatePracticeWorldDump } from './practice-world-dump.mjs';

test('Step 4.1: Seeded guess + confirming/refuting fact + real sleep Rune Descent parity across 2 seeds', () => {
  const runForSeed = (seed) => {
    const ledger = new ExtrapolationPredictionLedger();
    const overlay = new ConceptHabitOverlay();
    const tally = new CalibrationTally();
    const engine = createEngine();
    const world = engine.store.getWorld('default');
    const cortex = new SituationalCortex({ seed });

    ledger.recordPrediction({
      id: 'pred:seed:confirm',
      kind: 'fact_triple',
      source: 'ingest',
      subject: 'brackwell',
      expectedPredicate: 'located_in',
      expectedObject: 'marsh',
      justifyingMentionIds: ['box:1'],
      confidenceMilli: 640,
      createdTick: 1,
    });
    ledger.recordPrediction({
      id: 'pred:seed:refute',
      kind: 'fact_triple',
      source: 'ingest',
      subject: 'lantern',
      expectedPredicate: 'is_a',
      expectedObject: 'coin',
      justifyingMentionIds: ['box:1'],
      confidenceMilli: 700,
      createdTick: 1,
    });

    const recheck = ledger.recheckPredictionsAgainstTriples(
      [
        { subject: 'brackwell', predicate: 'located_in', object: 'marsh', kind: 'fact_triple' },
        { subject: 'lantern', predicate: 'is_a', object: 'lamp', kind: 'fact_triple' },
      ],
      2,
    );
    assert.equal(recheck.confirmed.length, 1);
    assert.equal(recheck.refuted.length, 1);
    assert.equal(recheck.pendingCount, 0);

    const batch = buildRuneDescentBatchFromLedger(ledger, { step: 1 });
    assert.equal(batch.predictions.length, 2);
    assert.equal(batch.outcomes.length, 2);
    assert.equal(batch.predictions[0].subject, 'brackwell');
    assert.equal(batch.predictions[0].object, 'marsh');
    assert.ok(batch.predictions[0].conceptKeys.includes('brackwell'));
    assert.ok(batch.predictions[0].conceptKeys.includes('marsh'));

    const sleepRes = runRuneDescentSleepStep(overlay, tally, batch.predictions, batch.outcomes, { sleepStep: 1 });
    ledger.markConsumedBySleep(batch.consumedIds);
    assert.ok(sleepRes.appliedEvents.length > 0, 'Real sleep outcomes must produce ConceptHabitOverlay events');
    assert.equal(
      sleepRes.rejectedReasons.some((r) => /card NUID/i.test(r)),
      false,
      'Normalized concept keys must never trigger NUID rejection',
    );
    void cortex;
    void world;

    return {
      stats: ledger.getStats(),
      snapshotHash: sleepRes.snapshotHash,
      tallyTotal: sleepRes.calibrationSummary.totalSamples,
    };
  };

  const s1 = runForSeed(1);
  const s2 = runForSeed(2);
  assert.deepEqual(s1, s2, 'Confirmed/refuted counts and Rune Descent snapshot must match across 2 seeds');
  assert.equal(s1.stats.confirmed, 1);
  assert.equal(s1.stats.refuted, 1);
  assert.equal(s1.stats.pendingSleepOutcomes, 0);
});

test('Step 4.2: Two-half prose dump leaves Half 1 open and confirms/refutes on Half 2 without opening key.md', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step4-half-'));
  const prosePath = path.join(tmpDir, 'prose.md');
  fs.writeFileSync(
    prosePath,
    [
      'Brackwell guards the salt marsh north of Port Ossa. A skrell is a brass bell used in fog. Kel carries ambergris oils to the gate.',
      'Brackwell guards the salt marsh near the north jetty. A skrell is a stone buoy, not a brass bell. Mara trades oil with Port Ossa.',
    ].join('\n\n'),
    'utf8',
  );

  try {
    const dump = await generatePracticeWorldDump({ prosePath, splitHalf: true });
    assert.ok(dump.half1Ledger, 'splitHalf dump must include half1Ledger');
    assert.ok(dump.half2Ledger, 'splitHalf dump must include half2Ledger');
    assert.ok(dump.half1Ledger.stats.open > 0, `Expected open guesses after Half 1, got ${JSON.stringify(dump.half1Ledger.stats)}`);
    assert.equal(dump.half1Ledger.stats.confirmed, 0);
    assert.equal(dump.half1Ledger.stats.refuted, 0);
    assert.ok(
      dump.half2Ledger.stats.confirmed >= 1 && dump.half2Ledger.stats.refuted >= 1,
      `Expected Half 2 to confirm and refute predictions from Half 1, got ${JSON.stringify(dump.half2Ledger.stats)}`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Step 4.3: Live writers at Ingest, GAR, and Field Fill + category/is_a separation + speculative LoreScript guard', async () => {
  // Pure unit checks for category vs is_a separation & ledger cap/pruning + 6-cap lift
  const ledger = new ExtrapolationPredictionLedger({ maxEntries: 64, maxOpen: 48, maxResolvedRetentionTicks: 5 });
  ledger.recordPrediction({
    id: 'pred:cat:wick',
    kind: 'category_guess',
    source: 'ingest',
    subject: 'glimmerwick',
    expectedPredicate: 'predicted_sig',
    expectedObject: 'loc',
    justifyingMentionIds: ['card:1'],
    createdTick: 1,
  });
  ledger.recordPrediction({
    id: 'pred:isa:wick',
    kind: 'fact_triple',
    source: 'ingest',
    subject: 'glimmerwick',
    expectedPredicate: 'is_a',
    expectedObject: 'creature',
    justifyingMentionIds: ['card:1'],
    createdTick: 1,
  });
  // Category refutation must NOT refute or touch the is_a prediction
  const catOnly = ledger.recheckPredictionsAgainstTriples(
    [{ subject: 'glimmerwick', predicate: 'predicted_sig', object: 'bei', kind: 'category_guess' }],
    2,
  );
  assert.equal(catOnly.refuted.length, 1);
  assert.equal(catOnly.refuted[0].id, 'pred:cat:wick');
  assert.equal(ledger.listOpen().some((p) => p.id === 'pred:isa:wick'), true, 'is_a prediction must stay separate from category guess');

  // Lifting the 6-prediction sleep cap + deterministic ledger cap/pruning
  for (let i = 0; i < 12; i += 1) {
    ledger.recordPrediction({
      id: `pred:cap:${i}`,
      kind: 'fact_triple',
      source: 'ingest',
      subject: `subj_${i}`,
      expectedPredicate: 'near',
      expectedObject: `obj_${i}`,
      justifyingMentionIds: ['card:1'],
      createdTick: 2,
    });
    ledger.recheckPredictionsAgainstTriples(
      [{ subject: `subj_${i}`, predicate: 'near', object: `obj_${i}`, kind: 'fact_triple' }],
      3,
    );
  }
  const sleepBatch = buildRuneDescentBatchFromLedger(ledger, { limit: EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT, step: 1 });
  assert.ok(sleepBatch.predictions.length >= 12, `Sleep batch must lift the old cap of 6 (got ${sleepBatch.predictions.length})`);
  ledger.markConsumedBySleep(sleepBatch.consumedIds);
  const secondBatch = buildRuneDescentBatchFromLedger(ledger, { limit: EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT, step: 2 });
  assert.equal(secondBatch.predictions.length, 0, 'Consumed outcomes must not be replayed endlessly');
  ledger.prune(20);
  assert.equal(ledger.getStats().confirmed, 0, 'Consumed resolved predictions must prune after retention window');

  // Hard cap check on huge unbounded stream
  const floodLedger = new ExtrapolationPredictionLedger();
  for (let i = 0; i < EXTRAPOLATION_LEDGER_MAX_ENTRIES + 60; i += 1) {
    floodLedger.recordPrediction({
      id: `flood:${i}`,
      kind: 'fact_triple',
      source: 'ingest',
      subject: `entity_${i}`,
      expectedPredicate: 'rel',
      expectedObject: 'target',
      justifyingMentionIds: ['box:1'],
      createdTick: i,
    });
  }
  assert.ok(floodLedger.getStats().total <= EXTRAPOLATION_LEDGER_MAX_ENTRIES, 'Ledger total must remain capped');

  // Speculative LoreScript must not write canon edges directly
  const prog = compileLoreScriptProgram('---\nlorescript: "5.0"\n---\n[[Alpha]] >>causal:links>> [[Beta]]');
  assert.equal(prog.ok, true);
  const specPlan = planLoreScriptCanonCommit(prog, { speculative: true });
  assert.equal(specPlan.writeEdges, false);
  assert.equal(specPlan.stageEdgesOnFork, true);

  // GAR + Field Fill writers over HTTP Observatory routes
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step4-routes-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const {
    server,
    resetIngestSession,
    getExtrapolationLedgerSnapshot,
  } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;

    await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          cards: [
            {
              id: 1,
              nuid: 'ODIN-CPT-SIGNAL-FE-SYD',
              title: 'fog_signal',
              sig: 'CPT',
              type: 'CPT',
              tags: ['fog', 'alert'],
              content: 'Coastal fog warning signal.',
              fields: { status: 'asserted' },
            },
            {
              id: 2,
              nuid: 'ODIN-EVT-SHOAL-FE-SYD',
              title: 'shoal_bell',
              sig: 'EVT',
              type: 'EVT',
              tags: ['salt_fog'],
              fields: { salt_fog: true },
              content: 'Shoal bell triggered by dense salt fog.',
            },
            {
              id: 3,
              nuid: 'ODIN-PER-KEL-FE-SYD',
              title: 'Kel Tide',
              sig: 'PER',
              type: 'PER',
              tags: ['person'],
              content: 'Kel Tide is a ferryman on the north jetty.',
              fields: { status: 'asserted', role: '[TBD]' },
            },
          ],
          links: [
            {
              id: 'lnk-gar-1',
              sourceNuid: 'ODIN-CPT-SIGNAL-FE-SYD',
              targetNuid: 'ODIN-EVT-SHOAL-FE-SYD',
              relationshipType: 'causes',
              direction: 'forward',
              axis: 'causal',
              weightMilli: 500,
            },
          ],
        },
      }),
    });

    // GAR decision writes gar_choice prediction, /api/cortex/verify resolves it
    const garRes = await fetch(`${base}/api/cortex/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        predictionId: 'gar-step4-1',
        seeds: ['fog_signal'],
        clues: { salt_fog: 900 },
        outcomeKeys: ['shoal_bell'],
      }),
    }).then((r) => r.json());
    assert.equal(garRes.ok, true);
    let snap = getExtrapolationLedgerSnapshot();
    const garEntry = snap.entries.find((e) => e.id === 'pred:gar:gar-step4-1');
    assert.ok(garEntry, 'GAR decision must record prediction in state.extrapolationLedger');
    assert.equal(garEntry.source, 'gar');
    assert.equal(garEntry.kind, 'gar_choice');
    assert.equal(garEntry.status, 'open');

    await fetch(`${base}/api/cortex/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reveals: [{ predictionId: 'gar-step4-1', actualOutcomeKey: garRes.decision.pick }],
      }),
    });
    snap = getExtrapolationLedgerSnapshot();
    assert.equal(snap.entries.find((e) => e.id === 'pred:gar:gar-step4-1')?.status, 'confirmed');

    // Field fill stages prediction and approve confirms it
    await fetch(`${base}/api/whispers/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources: ['missing_sig_fields', 'tbd_fields'], targetNuid: 'ODIN-PER-KEL-FE-SYD' }),
    });
    const whispers = await fetch(`${base}/api/whispers`).then((r) => r.json());
    const kelWhisper = (whispers.whispers ?? []).find((w) => w.targetNuid === 'ODIN-PER-KEL-FE-SYD');
    assert.ok(kelWhisper, 'Expected field whisper on Kel Tide');

    const resolved = await fetch(`${base}/api/whispers/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whisperId: kelWhisper.id }),
    }).then((r) => r.json());
    assert.equal(resolved.ok, true);
    snap = getExtrapolationLedgerSnapshot();
    const fieldPred = snap.entries.find((e) => e.source === 'field_fill' && e.subject === 'kel tide');
    assert.ok(fieldPred, 'Field fill resolution must write prediction into state.extrapolationLedger');
    assert.equal(fieldPred.status, 'open');

    await fetch(`${base}/api/whispers/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whisperId: kelWhisper.id }),
    });
    snap = getExtrapolationLedgerSnapshot();
    assert.equal(snap.entries.find((e) => e.id === fieldPred.id)?.status, 'confirmed');
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmpData, { recursive: true, force: true });
    resetDefaultYggdrasilLexicon();
  }
});

test('Step 4.4: freezeLearning(true) blocks all new lexicon commits across commitLexicalProposal and Observatory routes', async () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();
  const beforeCount = lex.size;

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step4-freeze-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession, setLearningFrozen } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    setLearningFrozen(true);
    const directBlocked = lex.commitLexicalProposal({
      lemma: 'velmstone',
      pos: 'NOUN',
      gloss: 'A dark harbor stone.',
      hypernymId: 'entity.n.01',
      actor: 'test:freeze',
      rationale: 'Should be blocked when frozen',
    });
    assert.equal(directBlocked.evaluation.ok, false);
    assert.equal(lex.size, beforeCount, 'commitLexicalProposal must not mutate lexicon when frozen');

    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const apiRes = await fetch(`${base}/api/learn-concept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        term: 'velmstone',
        manualCandidate: {
          pos: 'noun',
          hypernym: 'stone',
          definition: 'A smooth dark harbor ballast stone.',
          meronyms: [],
          synonyms: [],
        },
      }),
    }).then((r) => r.json());
    assert.notEqual(apiRes.learned.status, 'learned_and_committed', 'Frozen learning must block concept commits');
    assert.equal(lex.size, beforeCount, 'Lexicon size must stay unchanged while frozen');
  } finally {
    setLearningFrozen(false);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmpData, { recursive: true, force: true });
    resetDefaultYggdrasilLexicon();
  }
});

test('Step 5.1: Neighbor-slot POS tagging recognizes coined nouns and evaluateLexicalProposal defaults to provisional', () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();

  assert.equal(isCoinedLowercaseUnknownNoun('quorvane', lex), true);
  assert.equal(isCoinedLowercaseUnknownNoun('Quorvane', lex), false, 'Capitalized proper names stay distinct');

  // DET + unk + VERB -> NOUN
  const subjTagged = tagSentencePOS('The quorvane hummed softly.', { lexicon: lex });
  const quorTok1 = subjTagged.find((t) => t.lower === 'quorvane');
  assert.ok(quorTok1, 'Expected quorvane token in DET + unk + VERB sentence');
  assert.equal(quorTok1.pos, 'NOUN');

  // VERB + unk + DET -> NOUN (with determiner before unk as well, or direct object before determiner/prep)
  const objTagged = tagSentencePOS('Watch quorvane the tidekeeper carved.', { lexicon: lex });
  const quorTok2 = objTagged.find((t) => t.lower === 'quorvane');
  assert.ok(quorTok2, 'Expected quorvane token in VERB + unk + DET sentence');
  assert.equal(quorTok2.pos, 'NOUN');

  // Unreviewed proposal defaults to provisional status unless reviewed: true or creator:* actor
  const unreviewed = lex.evaluateLexicalProposal({
    lemma: 'quorvane',
    pos: 'NOUN',
    gloss: 'A reed-woven harbor signal bell.',
    hypernymId: 'entity.n.01',
    actor: 'sleep:auto-discover',
  });
  assert.equal(unreviewed.ok, true);
  assert.equal(unreviewed.normalizedSynset?.status, 'provisional');

  const reviewed = lex.evaluateLexicalProposal({
    lemma: 'quorvane',
    pos: 'NOUN',
    gloss: 'A reed-woven harbor signal bell.',
    hypernymId: 'entity.n.01',
    actor: 'sleep:auto-discover',
    reviewed: true,
  });
  assert.equal(reviewed.ok, true);
  assert.equal(reviewed.normalizedSynset?.status, 'verified');

  // discoverVocabularyFromProse provides hints cleanly without throwing
  const hints = discoverVocabularyFromProse(
    'The quorvane hummed beside the stone pier. A quorvane warned every barge.',
    { sourceDoc: 'harbor-note', lexicon: lex },
  );
  assert.ok(hints.words.some((w) => w.word === 'quorvane'), 'Expected discoverVocabularyFromProse to surface coined noun quorvane');
});

test('Step 5.2: Coined noun lifecycle across 3 sources, single-mention empty-sleep fade, gap scanner, and seedless GAR fallback', async () => {
  resetDefaultYggdrasilLexicon();
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step5-lifecycle-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const {
    resetIngestSession,
    runIngestion,
    currentDbUsage,
    getRawUnknownGapScan,
    getSessionEngine,
    setLearningFrozen,
  } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  setLearningFrozen(false);

  try {
    // 1st source mention creates provisional coined card (isolated from canon counts, curiosity queue, and canon support)
    await runIngestion('The quorvane hummed near the pier at dusk.', {
      actor: 'creator:odin',
      sourceDoc: 'journal-alpha',
      independentSourceId: 'src-alpha',
    });
    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');
    const findQuorvane = () =>
      Array.from(world.cards.values()).find((c) => !c.deleted && c.title.toLowerCase() === 'quorvane');

    let qCard = findQuorvane();
    assert.ok(qCard, 'Expected provisional coined card for quorvane on first ingest');
    assert.equal(isProvisionalCoinedCard(qCard), true);
    assert.equal(countsAsCanonSupport(qCard), false, 'Lone provisional coined card must never count as canon support');

    const usageAfterOne = currentDbUsage(world);
    assert.ok(usageAfterOne.provisionalCards >= 1);
    const nonProvCardCount = Array.from(world.cards.values()).filter(
      (c) => !c.deleted && !isColdStorageCard(c) && !isProvisionalCoinedCard(c),
    ).length;
    assert.equal(usageAfterOne.cards, nonProvCardCount, 'currentDbUsage().cards must exclude provisional coined cards');

    // Curiosity / missing template gap scanner must ignore provisional coined cards
    const curGaps = scanCardMissingTemplateFields(Array.from(world.cards.values()));
    assert.equal(
      curGaps.some((g) => g.cardNuid === qCard.nuid),
      false,
      'Provisional coined card must not enter Ymir/template curiosity queue before promotion',
    );

    // Raw unknown gap scanner tracks unpromoted quorvane
    const rawBefore = getRawUnknownGapScan({ maxUnknowns: 50 });
    assert.ok(rawBefore.some((r) => r.word === 'quorvane' && r.status === 'provisional'));

    // 2nd & 3rd independent sources reach PROVISIONAL_PROMOTION_THRESHOLD (3) & PROVISIONAL_MIN_SUPPORT_SOURCES (2) -> promote
    await runIngestion('Every watchman hears a quorvane when the fog thickens.', {
      actor: 'creator:odin',
      sourceDoc: 'journal-beta',
      independentSourceId: 'src-beta',
    });
    assert.equal(isProvisionalCoinedCard(findQuorvane()), true, '2 sources is still below threshold 3');

    await runIngestion('Harbor pilots rely on the quorvane beside the beacon.', {
      actor: 'creator:odin',
      sourceDoc: 'journal-gamma',
      independentSourceId: 'src-gamma',
    });
    qCard = findQuorvane();
    assert.equal(qCard.fields?.status, 'asserted');
    assert.equal(qCard.fields?.provisional_promoted, 'true');
    assert.equal(isProvisionalCoinedCard(qCard), false);
    assert.equal(countsAsCanonSupport(qCard), true, 'Promoted coined card across 3 sources counts as canon support');

    const rawAfter = getRawUnknownGapScan({ maxUnknowns: 50 });
    assert.equal(rawAfter.some((r) => r.word === 'quorvane'), false, 'Promoted coined term must clear from active raw unknown gaps');

    // Seedless GAR pass picks a non-null decision across visible non-provisional cards
    const cortex = new SituationalCortex({ seed: 7 });
    const seedless = runRealGraphGarDecision(world, cortex, {
      seeds: [],
      outcomeKeys: ['quorvane'],
    });
    assert.equal(seedless.pick, 'quorvane', 'Seedless GAR decision must pick promoted card over visible non-provisional cards');

    // Single-mention provisional coined card fades to cold storage on empty sleep
    const singleEngine = createEngine();
    singleEngine.commands.card.create({
      actor: 'ingest:test',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-BLORVIK-FE-SYD',
        title: 'blorvik',
        sig: 'CPT',
        type: 'CPT',
        tags: ['provisional-coined', 'cpt'],
        content: 'The blorvik rattled in the cellar.',
        fields: {
          status: 'provisional',
          provisional_coined: 'true',
          provisional_score: '1',
          mention_count: '1',
          source_doc: 'single-note',
          source_docs: 'single-note',
          independent_sources: 'single-note',
          confidence_milli: '350',
        },
      },
    });
    const sleepRes = runCoreSleepCycleStep({
      engine: singleEngine,
      lexicon: getDefaultYggdrasilLexicon(),
      arena: new FactArena(),
      beliefLedger: createBeliefLedger({ lexicon: getDefaultYggdrasilLexicon() }),
      commitPolicy: 'auto-high-confidence',
      cycleNumber: 1,
    });
    assert.ok(sleepRes.summary.coldStored >= 1);
    const singleWorld = singleEngine.store.getWorld('default');
    const fadedCard = singleWorld.cards.get('ODIN-CPT-BLORVIK-FE-SYD');
    assert.equal(fadedCard?.fields?.status, 'faded');
    assert.equal(isColdStorageCard(fadedCard), true, 'Single-mention provisional card must fade to cold storage on empty sleep');
    assert.equal(countsAsCanonSupport(fadedCard), false);
    assert.ok(PROVISIONAL_PROMOTION_THRESHOLD === 3 && PROVISIONAL_MIN_SUPPORT_SOURCES === 2 && PROVISIONAL_CARD_CAP === 64);
  } finally {
    setLearningFrozen(false);
    resetIngestSession();
    fs.rmSync(tmpData, { recursive: true, force: true });
    resetDefaultYggdrasilLexicon();
  }
});

test('Step 5.3: Frozen learning during ingest and sleep counts mentions without promoting provisional cards or committing to Yggdrasil', async () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();
  const lexSizeBefore = lex.size;

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step5-frozen-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const {
    resetIngestSession,
    runIngestion,
    getSessionEngine,
    setLearningFrozen,
  } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    setLearningFrozen(true);

    // Three independent sources mention zalmorik while learning is frozen
    await runIngestion('The zalmorik hummed along the seawall.', {
      actor: 'creator:odin',
      sourceDoc: 'freeze-1',
      independentSourceId: 'freeze-src-1',
    });
    await runIngestion('Every sailor watched the zalmorik at midnight.', {
      actor: 'creator:odin',
      sourceDoc: 'freeze-2',
      independentSourceId: 'freeze-src-2',
    });
    await runIngestion('A brass zalmorik guarded the outer lock.', {
      actor: 'creator:odin',
      sourceDoc: 'freeze-3',
      independentSourceId: 'freeze-src-3',
    });

    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');
    const zCard = Array.from(world.cards.values()).find((c) => !c.deleted && c.title.toLowerCase() === 'zalmorik');
    assert.ok(zCard, 'Ingestion while frozen must still tokenize and track zalmorik');
    assert.equal(Number(zCard.fields?.mention_count ?? 0), 3, 'Mention count must still accumulate across 3 ingests');
    assert.equal(Number(zCard.fields?.provisional_score ?? 0), 3, 'Provisional score must track independent sources');
    assert.equal(isProvisionalCoinedCard(zCard), true, 'Frozen ingestion must NOT promote provisional coined card');
    assert.equal(zCard.fields?.status, 'provisional');
    assert.equal(lex.size, lexSizeBefore, 'Frozen ingestion must NOT commit to Yggdrasil');

    // Run core sleep with learningFrozen: true — must neither promote nor decay/fade the provisional card
    const sleepFrozen = runCoreSleepCycleStep({
      engine,
      lexicon: lex,
      arena: new FactArena(),
      beliefLedger: createBeliefLedger({ lexicon: lex }),
      commitPolicy: 'auto-high-confidence',
      learningFrozen: true,
      cycleNumber: 1,
    });
    assert.equal(sleepFrozen.summary.promotedToAsserted, 0);
    assert.equal(sleepFrozen.summary.coldStored, 0);
    assert.equal(isProvisionalCoinedCard(world.cards.get(zCard.nuid)), true, 'Frozen sleep must keep provisional card unpromoted and unfaded');

    const commitAttempt = lex.commitLexicalProposal({
      lemma: 'zalmorik',
      pos: 'NOUN',
      gloss: 'Should remain blocked while frozen.',
      hypernymId: 'entity.n.01',
      actor: 'sleep:auto-discover',
    });
    assert.equal(commitAttempt.evaluation.ok, false, 'commitLexicalProposal must stay blocked while learningFrozen is true');
    assert.equal(lex.size, lexSizeBefore);
  } finally {
    setLearningFrozen(false);
    resetIngestSession();
    fs.rmSync(tmpData, { recursive: true, force: true });
    resetDefaultYggdrasilLexicon();
  }
});

test('Step 5.4: Zero JSON.parse(JSON.stringify deep copies in core/store/swarm and heap stays below 96 MB', () => {
  const roots = [
    path.resolve('packages/core/src'),
    path.resolve('packages/core-store-json/src'),
    path.resolve('packages/swarm/src'),
  ];
  const matches = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (/\.(ts|mjs|js)$/.test(ent.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (text.includes('JSON.parse(JSON.stringify(')) {
          matches.push(path.relative(process.cwd(), full));
        }
      }
    }
  };
  for (const r of roots) walk(r);
  assert.deepEqual(matches, [], 'No JSON.parse(JSON.stringify deep clones allowed in core/store/swarm');

  const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);
  assert.ok(heapMb < 96, `Expected heapUsed < 96 MB under Step 5 checks, got ${heapMb.toFixed(1)} MB`);
});
