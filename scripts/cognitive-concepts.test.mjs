import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ExtrapolationPredictionLedger,
  LORESCRIPT_V5_GBNF_GRAMMAR,
  buildCsrFromWorld,
  buildEvidencePacket,
  buildOpCallGbnfGrammar,
  computeSalienceAttention,
  createBlankYggdrasilLexicon,
  createEngine,
  createInfluenceFieldSet,
  executeCatalogueOp,
  tickEpisodicMemoryDecay,
  unifyAttentionAndRspParameters,
  verifyAnswerAgainstEvidencePacket,
} from '../packages/core/dist/index.js';
import {
  learnUnknownConceptLoop,
  resolveConceptInwardFirst,
} from '../packages/linguistics/dist/index.js';

test('Inward-lookup-first + interpolation resolves concepts from own memory before calling any LM', async () => {
  const mentions = [
    {
      sourceId: 'card:1',
      title: 'halberd',
      snippet: 'A halberd is a polearm carried by castle guards.',
      relations: ['carried_by castle guards', 'made_of steel'],
    },
    {
      sourceId: 'card:2',
      title: 'watch',
      snippet: 'Guards carried a halberd at the north gate.',
      relations: ['located_in north gate'],
    },
  ];
  const inward = resolveConceptInwardFirst('halberd', mentions);
  assert.equal(inward.resolved, true);
  assert.equal(inward.hypernym, 'polearm');

  const lex = createBlankYggdrasilLexicon();
  const learned = await learnUnknownConceptLoop('halberd', {
    inwardMentions: mentions,
    lexicon: lex,
    stageOnly: true,
  });
  assert.equal(learned.mode, 'inward-memory');
  assert.equal(learned.status, 'staged_for_review');
});

test('ExtrapolationPredictionLedger confirms and refutes predictions cleanly on subsequent triples', () => {
  const ledger = new ExtrapolationPredictionLedger();
  ledger.recordPrediction({
    id: 'pred:1',
    subject: 'halberd',
    expectedPredicate: 'made_of',
    expectedObject: 'steel',
    justifyingMentionIds: ['card:1'],
  });
  ledger.recordPrediction({
    id: 'pred:2',
    subject: 'halberd',
    expectedPredicate: 'is_a',
    expectedObject: 'potion',
    justifyingMentionIds: ['card:2'],
  });

  const check = ledger.recheckPredictionsAgainstTriples(
    [
      { subject: 'halberd', predicate: 'made_of', object: 'steel' },
      { subject: 'halberd', predicate: 'is_a', object: 'polearm' },
    ],
    5,
  );
  assert.equal(check.confirmed.length, 1);
  assert.equal(check.confirmed[0].id, 'pred:1');
  assert.equal(check.refuted.length, 1);
  assert.equal(check.refuted[0].id, 'pred:2');
  assert.equal(check.pendingCount, 0);
});

test('computeSalienceAttention conserves mass, uses [TBD] sink, and unifies with RSP', () => {
  const engine = createEngine();
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'N1', title: 'Watchtower', sig: 'LOC', type: 'LOC', content: 'North watchtower.' } });
  engine.commands.card.create({ actor: 'creator:odin', card: { nuid: 'N2', title: 'Beacon', sig: 'REL', type: 'REL', content: 'Signal beacon.' } });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: { id: 'l1', sourceNuid: 'N1', targetNuid: 'N2', relationshipType: 'contains', direction: 'forward', axis: 'spatial' },
  });

  const world = engine.store.getWorld('default');
  const csr = buildCsrFromWorld(world);
  const fs = createInfluenceFieldSet(csr.nodeCount);

  const sal1 = computeSalienceAttention(csr, fs, { seedNodeIds: ['N1'], topK: 5 });
  const sal2 = computeSalienceAttention(csr, fs, { seedNodeIds: ['N1'], topK: 5 });
  assert.equal(sal1.attentionHash, sal2.attentionHash);
  assert.ok(sal1.totalSignalMilli <= 1000);
  assert.ok(sal1.tbdSinkMilli >= 100);

  const emptySal = computeSalienceAttention(csr, fs, { seedNodeIds: ['MISSING'], topK: 5 });
  assert.equal(emptySal.shouldAbstain, true);
  assert.equal(emptySal.tbdSinkMilli, 1000);

  const unified = unifyAttentionAndRspParameters({ temperatureMilli: 700, dropThresholdMilli: 300, overlayDeltaMilli: -25 });
  assert.equal(unified.ambientEnergyMilli, 700);
  assert.equal(unified.activationEnergyMilli, 275);
  assert.equal(unified.spreadMilli + unified.retentionMilli, 1000);
});

test('Op Catalogue, Push EvidencePacket + Immune Check, GBNF Grammar, and Episodic Decay work end-to-end', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'C1',
      title: 'Morrel',
      sig: 'ACT',
      type: 'ACT',
      content: 'Morrel owns the Pharaon.',
      boundary: { state: 'open', clearance: 'public' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'C2',
      title: 'Pharaon',
      sig: 'LOC',
      type: 'LOC',
      content: 'Merchant vessel Pharaon.',
      boundary: { state: 'open', clearance: 'public' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'C3',
      title: 'Secret Ledger',
      sig: 'DOC',
      type: 'DOC',
      content: 'Author only secret.',
      boundary: { state: 'sealed', clearance: 'author-only' },
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: { id: 'lnk1', sourceNuid: 'C1', targetNuid: 'C2', relationshipType: 'owns', direction: 'forward', axis: 'compositional' },
  });
  const world = engine.store.getWorld('default');
  world.epistemicEvents.push(
    { id: 'ev-c1', kind: 'common_knowledge', subjectNuid: 'C1', scope: { worldWide: true }, revealedVisibility: 'public', tick: 1 },
    { id: 'ev-c2', kind: 'common_knowledge', subjectNuid: 'C2', scope: { worldWide: true }, revealedVisibility: 'public', tick: 1 },
  );

  // Op Catalogue respects Huginn wall & candidate allowlist
  const opOk = executeCatalogueOp(engine, 'default', { op: 'relations', entity: 'Morrel' });
  assert.equal(opOk.ok, true);
  assert.ok(opOk.summary.includes('1 relation'));

  const opSealed = executeCatalogueOp(engine, 'default', { op: 'lookup', entity: 'Secret Ledger' }, { observer: 'player:1', role: 'player' });
  assert.equal(opSealed.ok, false);
  assert.equal(opSealed.error, 'entity_not_visible');

  const opRoll = executeCatalogueOp(engine, 'default', { op: 'roll', expr: '2d6' });
  assert.equal(opRoll.ok, true);

  // EvidencePacket + Immune verification
  const packet = buildEvidencePacket(engine, 'default', ['Morrel'], { observer: 'player:1', role: 'player' });
  assert.ok(packet.facts.some((f) => f.line.includes('owns') && f.line.includes('Pharaon')));
  assert.ok(!packet.spans.some((s) => s.nuid === 'C3'));

  const goodCheck = verifyAnswerAgainstEvidencePacket(
    { answer: 'Morrel owns Pharaon.', citations: [packet.facts[0].id] },
    packet,
  );
  assert.equal(goodCheck.ok, true);
  assert.equal(goodCheck.abstainRecommended, false);

  const badCheck = verifyAnswerAgainstEvidencePacket(
    { answer: 'Morrel owns Pharaon.', citations: ['F999'] },
    packet,
  );
  assert.equal(badCheck.ok, false);
  assert.equal(badCheck.abstainRecommended, true);

  // GBNF grammar
  assert.ok(LORESCRIPT_V5_GBNF_GRAMMAR.includes('@QUERY:'));
  const opGbnf = buildOpCallGbnfGrammar(['C1', 'C2']);
  assert.ok(opGbnf.includes('op-call ::='));
  assert.ok(opGbnf.includes('C1'));

  // Episodic decay
  const memories = [
    { id: 'm1', ownerNuid: 'C1', summary: 'Old note', salience: 0.3, tick: 0, actorId: 'creator:odin', sourceFacts: [] },
    { id: 'm2', ownerNuid: 'C1', summary: 'Fresh note', salience: 0.9, tick: 20, actorId: 'creator:odin', sourceFacts: [] },
  ];
  const dec = tickEpisodicMemoryDecay(memories, { currentTick: 20, decayPerTickMilli: 10, archiveThresholdMilli: 150 });
  assert.equal(dec.decayedCount, 1);
  assert.deepEqual(dec.archivedIds, ['m1']);
  assert.deepEqual(dec.activeIds, ['m2']);
});
