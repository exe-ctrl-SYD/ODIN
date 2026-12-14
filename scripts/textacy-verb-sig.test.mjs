import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ExtrapolationPredictionLedger,
  FactArena,
  classifyEntitySig,
  createBeliefLedger,
  createEngine,
  evaluateVerbRolesForSig,
  getDefaultYggdrasilLexicon,
  migrateCardFieldsForSig,
  reconcileCanon,
  resetDefaultYggdrasilLexicon,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  chooseIngestSig,
  extractEntityVerbRoles,
} from '../packages/linguistics/dist/index.js';

/**
 * Step 6 Acceptance Dataset (30 misleading names for Verb-Votes-on-SIG + baselines).
 */
export const STEP_6_MISLEADING_NAMES_ROWS = [
  { id: 1, name: 'Glimmerwick', sentence: 'The Glimmerwick swallowed the lantern.', expected: ['BEI', 'CHA'] },
  { id: 2, name: 'Glimmerwick', sentence: 'The Glimmerwick waited by the gate.', expected: ['BEI', 'CHA'] },
  { id: 3, name: 'Silverport', sentence: 'Silverport swallowed the raft.', expected: ['BEI', 'CHA'] },
  { id: 4, name: 'Lantern', sentence: 'The lantern hunted the velm.', expected: ['BEI'] },
  { id: 5, name: 'Bridge', sentence: 'The bridge fled inland.', expected: ['BEI'] },
  { id: 6, name: 'Market', sentence: 'The market marched on the quay.', expected: ['FAC', 'BEI'] },
  { id: 7, name: 'Quay', sentence: 'The quay whispered her name.', expected: ['BEI'] },
  { id: 8, name: 'Gate', sentence: 'The gate refused the chain.', expected: ['BEI'] },
  { id: 9, name: 'Tide-gate', sentence: 'The tide-gate ate a boat.', expected: ['BEI'] },
  { id: 10, name: 'Building', sentence: 'The old building walked into the water.', expected: ['BEI'] },
  { id: 11, name: 'Port Ossa', sentence: 'Port Ossa sent no boats.', expected: ['LOC'] },
  { id: 12, name: 'Port Ossa', sentence: 'Port Ossa slept.', expected: ['LOC'] },
  { id: 13, name: 'Kel', sentence: 'Kel barred the chain.', expected: ['CHA', 'PER'] },
  { id: 14, name: 'Ferryman', sentence: 'The ferryman poled away.', expected: ['CHA'] },
  { id: 15, name: 'Velm', sentence: "The velm don't trust the ferryman.", expected: ['BEI', 'FAC', 'RAC'] },
  { id: 16, name: 'Velm', sentence: 'The velm stopped trading with Port Ossa.', expected: ['BEI', 'FAC', 'RAC'] },
  { id: 17, name: "Mara's lantern", sentence: "The Glimmerwick swallowed Mara's lantern.", expected: ['ITM'] },
  { id: 18, name: 'Oil', sentence: 'The market stopped trading in oil.', expected: ['ITM', 'CPT'] },
  { id: 19, name: 'Note', sentence: "Kel's sister left a note.", expected: ['ITM', 'CPT'] },
  { id: 20, name: 'Letter', sentence: 'The letter was never answered.', expected: ['ITM', 'CPT'] },
  { id: 21, name: 'Clockwork Beetle', sentence: 'The Clockwork Beetle whispered.', expected: ['BEI', 'CHA'] },
  { id: 22, name: 'Guild', sentence: 'The Guild rusted in the rain.', expected: ['ITM', 'LOC', 'FAC', 'CPT'] },
  { id: 23, name: 'Guild', sentence: 'The Guild bought a name.', expected: ['FAC'] },
  { id: 24, name: 'Harbor', sentence: 'The harbor opened its mouth and spoke.', expected: ['BEI'] },
  { id: 25, name: 'Bells', sentence: "Port Ossa's bells rang.", expected: ['ITM'] },
  { id: 26, name: 'Chain', sentence: 'Because the chain held, Port Ossa slept.', expected: ['ITM'] },
  { id: 27, name: 'Sister', sentence: "Kel's sister left a note.", expected: ['CHA'] },
  { id: 28, name: 'Cousin', sentence: "Mara's cousin found the cage.", expected: ['CHA'] },
  { id: 29, name: 'Boy', sentence: 'A boy said the Glimmerwick waited.', expected: ['CHA', 'PER'] },
  { id: 30, name: 'Glimmerwick', sentence: 'The name was Glimmerwick.', expected: ['CPT', 'BEI', 'LOC'] },
];

test('Step 6.1: 30 misleading names verb-vote SIG beats name-only and most-common baselines', () => {
  resetDefaultYggdrasilLexicon();

  let verbVoteHits = 0;
  let nameOnlyHits = 0;
  let mostCommonHits = 0;
  const misses = [];

  for (const row of STEP_6_MISLEADING_NAMES_ROWS) {
    const verbVoteSig = chooseIngestSig(row.name, row.sentence);
    const nameOnlySig = chooseIngestSig(row.name, '');
    const mostCommonSig = 'BEI';

    if (row.expected.includes(verbVoteSig)) {
      verbVoteHits += 1;
    } else {
      misses.push({ id: row.id, name: row.name, got: verbVoteSig, expected: row.expected });
    }
    if (row.expected.includes(nameOnlySig)) nameOnlyHits += 1;
    if (row.expected.includes(mostCommonSig)) mostCommonHits += 1;
  }

  console.log(
    `[Step 6.1 Misleading Names 30] verbVote=${verbVoteHits}/30 | nameOnly=${nameOnlyHits}/30 | mostCommon=${mostCommonHits}/30`,
  );
  assert.deepEqual(misses, [], `Unexpected Step 6.1 misses: ${JSON.stringify(misses)}`);
  assert.equal(verbVoteHits, 30);
  assert.ok(verbVoteHits > nameOnlyHits, `Verb vote (${verbVoteHits}) must beat name-only (${nameOnlyHits})`);
  assert.ok(verbVoteHits > mostCommonHits, `Verb vote (${verbVoteHits}) must beat most-common (${mostCommonHits})`);

  // Row 30 copula naming does not force animate upgrade, and honors priorSig if already filed
  assert.equal(chooseIngestSig('Glimmerwick', 'The name was Glimmerwick.'), 'CPT');
  assert.equal(chooseIngestSig('Glimmerwick', 'The name was Glimmerwick.', { priorSig: 'BEI' }), 'BEI');
});

test('Step 6.2: World-pack verb roles never dump full sentence into body; Glimmerwick + Mara\'s lantern stay distinct', () => {
  resetDefaultYggdrasilLexicon();
  const sentence = "The Glimmerwick swallowed Mara's lantern.";
  const roles = extractEntityVerbRoles(sentence, 'Glimmerwick');
  assert.ok(roles.some((r) => r.verb === 'swallow' && r.role === 'subject'));

  const nameOnlyCls = classifyEntitySig({ title: 'Glimmerwick', body: '' });
  assert.ok(['LOR', 'CPT'].includes(nameOnlyCls.sig));

  const verbCls = classifyEntitySig({
    title: 'Glimmerwick',
    body: '',
    verbRoles: roles,
  });
  assert.equal(verbCls.sig, 'BEI');

  const vote = evaluateVerbRolesForSig('Port Ossa', [{ verb: 'send', role: 'subject' }]);
  assert.equal(vote.voteSig, 'LOC');
  assert.equal(vote.strongOverride, false);

  const analysis = analyzeProseWithTextacy(sentence);
  const glim = analysis.entities.find((e) => e.name === 'Glimmerwick');
  assert.ok(glim, 'Expected Glimmerwick entity');
  assert.ok(['BEI', 'CHA'].includes(glim.sig), `Expected BEI/CHA for Glimmerwick, got ${glim.sig}`);
  assert.notEqual(glim.sig, 'ITM', 'Nearby lantern must not pull Glimmerwick into ITM');
});

test('Step 6.3: Re-SIG hysteresis, field migration, sigFlipLog, odin_sig_locked, and weak-verb protection', () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();

  // 1) Locked card refuses re-SIG even when strong animate link exists
  const lockedEngine = createEngine();
  lockedEngine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-GLIMLOCK-FE-SYD',
      title: 'Glimmerwick',
      sig: 'CPT',
      type: 'CPT',
      content: 'Custom concept note.',
      fields: {
        odin_sig_locked: 'true',
        status: 'asserted',
      },
    },
  });
  lockedEngine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-ITM-LANT-FE-SYD',
      title: 'lantern',
      sig: 'ITM',
      type: 'ITM',
      content: 'Brass lantern.',
    },
  });
  lockedEngine.commands.link.create({
    actor: 'creator:odin',
    mode: 'discovery',
    link: {
      id: 'lnk-locked-swallow',
      sourceNuid: 'ODIN-CPT-GLIMLOCK-FE-SYD',
      targetNuid: 'ODIN-ITM-LANT-FE-SYD',
      relationshipType: 'swallowed',
      direction: 'forward',
      axis: 'causal',
      weightMilli: 900,
    },
  });
  const lockedRecon = reconcileCanon({
    cards: Array.from(lockedEngine.store.getWorld('default').cards.values()),
    links: lockedEngine.store.getWorld('default').links,
    lexicon: lex,
  });
  assert.equal(
    lockedRecon.proposals.some((p) => p.kind === 'reclassify_sig' && p.targetCardNuid === 'ODIN-CPT-GLIMLOCK-FE-SYD'),
    false,
    'odin_sig_locked card must never receive reclassify_sig proposals',
  );

  // 2) Unlocked CPT card with strong animate verb link upgrades & migrates fields + records sigFlipLog
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-GLIM-FE-SYD',
      title: 'Glimmerwick',
      sig: 'CPT',
      type: 'CPT',
      content: 'Observed near the north gate.',
      fields: {
        status: 'asserted',
        source_doc: 'witness-log-1',
        independent_sources: 'witness-log-1',
        custom_note: 'preserve-me',
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-ITM-LANT2-FE-SYD',
      title: 'lantern',
      sig: 'ITM',
      type: 'ITM',
      content: 'Harbor lantern.',
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    mode: 'discovery',
    link: {
      id: 'lnk-glim-swallow',
      sourceNuid: 'ODIN-CPT-GLIM-FE-SYD',
      targetNuid: 'ODIN-ITM-LANT2-FE-SYD',
      relationshipType: 'swallowed',
      direction: 'forward',
      axis: 'causal',
      weightMilli: 900,
    },
  });
  // Weak single-verb protection: LOC card with a weak non-visceral link must NOT flip SIG
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-LOC-OSSA-FE-SYD',
      title: 'Port Ossa',
      sig: 'LOC',
      type: 'LOC',
      content: 'Coastal harbor town.',
      fields: { status: 'asserted', loc_location_name: 'Port Ossa' },
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    mode: 'discovery',
    link: {
      id: 'lnk-ossa-sent',
      sourceNuid: 'ODIN-LOC-OSSA-FE-SYD',
      targetNuid: 'ODIN-ITM-LANT2-FE-SYD',
      relationshipType: 'sent',
      direction: 'forward',
      axis: 'causal',
      weightMilli: 700,
    },
  });

  const sleepRes = runCoreSleepCycleStep({
    engine,
    lexicon: lex,
    arena: new FactArena(),
    beliefLedger: createBeliefLedger({ lexicon: lex }),
    commitPolicy: 'auto-high-confidence',
    highConfidenceThreshold: 0.72,
    cycleNumber: 1,
  });
  const glimAfter = engine.store.getWorld('default').cards.get('ODIN-CPT-GLIM-FE-SYD');
  assert.equal(glimAfter?.sig, 'BEI', 'Unlocked CPT card with swallowed link must upgrade to BEI');
  assert.equal(glimAfter?.fields?.custom_note, 'preserve-me', 'Field migration must keep custom & provenance fields');
  assert.equal(glimAfter?.fields?.source_doc, 'witness-log-1');
  assert.ok(String(glimAfter?.fields?.sig_flip_history ?? '').includes('CPT->BEI'), 'sig_flip_history must log CPT->BEI');
  assert.ok(sleepRes.summary.sigFlipLog.some((f) => f.nuid === 'ODIN-CPT-GLIM-FE-SYD' && f.prevSig === 'CPT' && f.nextSig === 'BEI'));

  // Weak single verb on LOC must NOT flip Port Ossa away from LOC
  assert.equal(engine.store.getWorld('default').cards.get('ODIN-LOC-OSSA-FE-SYD')?.sig, 'LOC');

  // 3) Anti flip-flop hysteresis: a card whose sig_flip_history includes BEI->... cannot flip back to BEI
  const flipBackCard = {
    nuid: 'ODIN-CPT-BOUNCE-FE-SYD',
    title: 'Glimmerwick',
    sig: 'CPT',
    type: 'CPT',
    tags: [],
    content: 'Bounce check.',
    fields: {
      status: 'asserted',
      sig_flip_history: 'BEI->CPT@t1',
      sig_flip_count: '1',
    },
  };
  const bounceRecon = reconcileCanon({
    cards: [flipBackCard],
    links: [
      {
        id: 'lnk-bounce',
        sourceNuid: 'ODIN-CPT-BOUNCE-FE-SYD',
        targetNuid: 'ODIN-ITM-LANT2-FE-SYD',
        relationshipType: 'swallowed',
        direction: 'forward',
        axis: 'causal',
        weightMilli: 900,
      },
    ],
    lexicon: lex,
  });
  assert.equal(
    bounceRecon.proposals.some((p) => p.kind === 'reclassify_sig' && p.targetCardNuid === 'ODIN-CPT-BOUNCE-FE-SYD'),
    false,
    'Anti-flip-flop hysteresis must prevent flipping back to a prior SIG (BEI)',
  );

  // Direct migrateCardFieldsForSig check preserves old keys + maps new SIG keys
  const mig = migrateCardFieldsForSig(
    { loc_location_name: 'Old Harbor', source_doc: 'doc1', name: 'Harbor' },
    'LOC',
    'BEI',
    'Harbor',
    'Spoke aloud.',
    5,
  );
  assert.equal(mig.fields.source_doc, 'doc1');
  assert.equal(mig.fields.sig_flip_history, 'LOC->BEI@t5');
  assert.equal(mig.fields.sig_flip_count, '1');
});

test('Step 6.4: SIG category_guess stays separate from is_a fact_triple in ExtrapolationPredictionLedger', () => {
  const ledger = new ExtrapolationPredictionLedger();
  ledger.recordPrediction({
    id: 'pred:sig:glimmerwick',
    kind: 'category_guess',
    source: 'ingest',
    subject: 'glimmerwick',
    expectedPredicate: 'predicted_sig',
    expectedObject: 'cpt',
    justifyingMentionIds: ['box:1'],
    confidenceMilli: 600,
    createdTick: 1,
  });
  ledger.recordPrediction({
    id: 'pred:isa:glimmerwick',
    kind: 'fact_triple',
    source: 'ingest',
    subject: 'glimmerwick',
    expectedPredicate: 'is_a',
    expectedObject: 'leviathan',
    justifyingMentionIds: ['box:1'],
    confidenceMilli: 750,
    createdTick: 1,
  });

  // Confirming is_a must NOT settle predicted_sig, and vice versa
  const stepA = ledger.recheckPredictionsAgainstTriples(
    [{ subject: 'glimmerwick', predicate: 'is_a', object: 'leviathan', kind: 'fact_triple' }],
    2,
  );
  assert.equal(stepA.confirmed.length, 1);
  assert.equal(stepA.confirmed[0].id, 'pred:isa:glimmerwick');
  assert.equal(ledger.listAll().find((p) => p.id === 'pred:sig:glimmerwick')?.status, 'open');

  const stepB = ledger.recheckPredictionsAgainstTriples(
    [{ subject: 'glimmerwick', predicate: 'predicted_sig', object: 'bei', kind: 'category_guess' }],
    3,
  );
  assert.equal(stepB.refuted.length, 1);
  assert.equal(stepB.refuted[0].id, 'pred:sig:glimmerwick');
});
