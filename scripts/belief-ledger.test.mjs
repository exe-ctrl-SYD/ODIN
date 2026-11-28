// Task 3.2: Source-weighted BeliefLedger, independent-source deduplication, sleep ledger sync, and grounded chat trust tags.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FactStatus,
  SOURCE_TRUST_TIERS,
  SOURCE_TRUST_TIER_META,
  TBD_SENTINEL,
  canonicalIndependentSourceId,
  combineSourceEvidence,
  createBeliefLedger,
  createEngine,
  createInMemoryStore,
  inferSourceTrustTier,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

test('3.2 combineSourceEvidence orders source tiers, deduplicates 10 copies of one rumor, and keeps [TBD] & model bounds', () => {
  // Tier baseline hierarchy: peer-reviewed > textbook > report > user-note > rumor >= model
  const ordered = SOURCE_TRUST_TIERS.map((tier) => SOURCE_TRUST_TIER_META[tier].baseConfidenceMilli);
  for (let i = 0; i < ordered.length - 1; i += 1) {
    assert.ok(ordered[i] >= ordered[i + 1], `Expected monotonic tier confidence: ${ordered.join(' > ')}`);
  }
  assert.ok(SOURCE_TRUST_TIER_META.textbook.baseConfidenceMilli > SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli);
  assert.ok(SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli >= SOURCE_TRUST_TIER_META.model.baseConfidenceMilli);

  // Two independent textbooks > one textbook > one rumor
  const oneRumor = combineSourceEvidence([
    { sourceDoc: 'tavern-gossip.txt', tier: 'rumor', value: 'Secret door' },
  ]);
  const oneTextbook = combineSourceEvidence([
    { sourceDoc: 'anatomy-textbook.pdf', tier: 'textbook', value: 'Valve closes' },
  ]);
  const twoTextbooks = combineSourceEvidence([
    { sourceDoc: 'anatomy-textbook.pdf', tier: 'textbook', value: 'Valve closes' },
    { sourceDoc: 'guyton-physiology.pdf', tier: 'textbook', value: 'Valve closes' },
  ]);
  assert.ok(twoTextbooks.confidenceMilli > oneTextbook.confidenceMilli);
  assert.ok(oneTextbook.confidenceMilli > oneRumor.confidenceMilli);
  assert.equal(twoTextbooks.status, FactStatus.ASSERTED);
  assert.equal(oneRumor.status, FactStatus.PROVISIONAL);

  // Ten copies of one rumor count strictly as ONE independent source
  assert.equal(canonicalIndependentSourceId('tavern-rumor (copy 1).txt'), 'tavern-rumor');
  assert.equal(canonicalIndependentSourceId('tavern-rumor (copy 10).txt'), 'tavern-rumor');
  const tenCopies = combineSourceEvidence(
    Array.from({ length: 10 }, (_, idx) => ({
      sourceDoc: `tavern-rumor (copy ${idx + 1}).txt`,
      tier: 'rumor',
      value: 'Hidden passage',
    })),
  );
  assert.equal(tenCopies.independentSourceCount, 1);
  assert.equal(tenCopies.supportingCount, 1);
  assert.equal(tenCopies.confidenceMilli, oneRumor.confidenceMilli);

  // A rumor backed by two independent user notes climbs
  const rumorPlusTwoNotes = combineSourceEvidence([
    { sourceDoc: 'tavern-rumor.txt', tier: 'rumor', value: 'Hidden passage' },
    { sourceDoc: 'ranger-field-note.md', tier: 'user-note', value: 'Hidden passage' },
    { sourceDoc: 'scout-journal.md', tier: 'user-note', value: 'Hidden passage' },
  ]);
  assert.equal(rumorPlusTwoNotes.independentSourceCount, 3);
  assert.ok(
    rumorPlusTwoNotes.confidenceMilli > SOURCE_TRUST_TIER_META['user-note'].baseConfidenceMilli,
    `Expected rumor + 2 notes (${rumorPlusTwoNotes.confidenceMilli}) to climb above single user note`,
  );

  // Model-only answers never outrank rumor alone
  const modelSingle = combineSourceEvidence([
    { sourceDoc: 'model:qwen2.5', tier: 'model', value: 'Speculation' },
  ]);
  const modelRepeated = combineSourceEvidence([
    { sourceDoc: 'model:run-1', tier: 'model', value: 'Speculation' },
    { sourceDoc: 'model:run-2', tier: 'model', value: 'Speculation' },
    { sourceDoc: 'model:run-3', tier: 'model', value: 'Speculation' },
    { sourceDoc: 'model:run-4', tier: 'model', value: 'Speculation' },
  ]);
  assert.ok(modelSingle.confidenceMilli <= SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli);
  assert.ok(modelRepeated.confidenceMilli <= SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli);
  assert.notEqual(modelRepeated.status, FactStatus.ASSERTED);
  assert.equal(modelRepeated.hasNonModelSupport, false);

  // Disagreement marks disputed and lowers net confidence
  const contested = combineSourceEvidence([
    { sourceDoc: 'anatomy-textbook.pdf', tier: 'textbook', value: 'Chamber pressure' },
    { sourceDoc: 'gossip-log.txt', tier: 'rumor', value: 'Chamber pressure', stance: 'contradict' },
  ]);
  assert.equal(contested.disputed, true);
  assert.equal(contested.status, FactStatus.DISPUTED);
  assert.ok(contested.confidenceMilli < oneTextbook.confidenceMilli);

  // Kleene conservatism: [TBD] never coerces to 0 or asserted
  const tbdOnly = combineSourceEvidence([
    { sourceDoc: 'anatomy-textbook.pdf', tier: 'textbook', value: '[TBD]' },
  ]);
  assert.equal(tbdOnly.isTbd, true);
  assert.equal(tbdOnly.tbdSentinel, TBD_SENTINEL);
  assert.equal(tbdOnly.status, FactStatus.TBD);
  assert.equal(tbdOnly.confidenceMilli, 0);

  assert.equal(inferSourceTrustTier('arxiv:2401.00001'), 'peer-reviewed');
  assert.equal(inferSourceTrustTier('anatomy-textbook.txt'), 'textbook');
  assert.equal(inferSourceTrustTier('dockside-rumor.txt'), 'rumor');
  assert.equal(inferSourceTrustTier('model:qwen'), 'model');
});

test('3.2 sleep revise_confidence reads and writes BeliefLedger & FactArena without inflating duplicates or model claims', () => {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });
  const ledger = createBeliefLedger();

  // 1) Rumor card corroborated by two independent user notes in the ledger
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-VALVE-FE-SYD',
      title: 'Aortic Valve',
      sig: 'PHY',
      type: 'PHY',
      tags: ['cardiac'],
      content: 'Aortic Valve prevents retrograde blood flow back into the left ventricle.',
      fields: {
        status: 'provisional',
        confidence_milli: '340',
        source_doc: 'clinic-rumor.txt',
        source_docs: 'clinic-rumor.txt | intern-note-a.md | intern-note-b.md',
        source_tier: 'rumor',
        source_start: '0',
        source_end: '65',
      },
    },
  });
  ledger.recordObservation({
    entity: 'Aortic Valve',
    key: 'identity',
    value: 'Aortic Valve',
    confidenceMilli: 340,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'clinic-rumor.txt',
    sourceTier: 'rumor',
    spanStart: 0,
    spanEnd: 65,
  });
  ledger.recordObservation({
    entity: 'Aortic Valve',
    key: 'identity',
    value: 'Aortic Valve',
    confidenceMilli: 560,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'intern-note-a.md',
    sourceTier: 'user-note',
    spanStart: 0,
    spanEnd: 40,
  });
  ledger.recordObservation({
    entity: 'Aortic Valve',
    key: 'identity',
    value: 'Aortic Valve',
    confidenceMilli: 560,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'intern-note-b.md',
    sourceTier: 'user-note',
    spanStart: 10,
    spanEnd: 55,
  });

  // 2) Duplicate rumor card (10 copies of one source)
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-ECHO-FE-SYD',
      title: 'Repeated Rumor',
      sig: 'CPT',
      type: 'CPT',
      tags: ['rumor'],
      content: 'Unverified repeated dockside rumor without independent corroboration.',
      fields: {
        status: 'provisional',
        confidence_milli: '340',
        source_doc: 'harbor-rumor (copy 1)',
        source_docs: Array.from({ length: 10 }, (_, i) => `harbor-rumor (copy ${i + 1})`).join(' | '),
        source_tier: 'rumor',
      },
    },
  });

  // 3) Model-origin card with inflated initial confidence
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-MODL-FE-SYD',
      title: 'Model Hypothesis',
      sig: 'CPT',
      type: 'CPT',
      tags: ['speculative'],
      content: 'Generated hypothesis from local model.',
      fields: {
        status: 'provisional',
        source: 'model',
        source_tier: 'model',
        confidence_milli: '880',
      },
    },
  });

  const step = runCoreSleepCycleStep({
    engine,
    arena: ledger.arena,
    beliefLedger: ledger,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 20,
    cycleNumber: 1,
  });
  assert.equal(step.ok, true);

  const world = engine.store.getWorld('default');
  const valveCard = world.cards.get('ODIN-CPT-VALVE-FE-SYD');
  const repeatedCard = world.cards.get('ODIN-CPT-ECHO-FE-SYD');
  const modelCard = world.cards.get('ODIN-CPT-MODL-FE-SYD');

  // Corroborated rumor + 2 notes rises in both card fields and FactArena!
  assert.ok(Number(valveCard.fields.confidence_milli) > 750, `Expected valve confidence > 750, got ${valveCard.fields.confidence_milli}`);
  const valveArenaEid = ledger.arena.symbols.getEntityId('ODIN-CPT-VALVE-FE-SYD');
  const statusKid = ledger.arena.symbols.getKeyId('status');
  const valveStatusFact = ledger.arena.getFact(valveArenaEid, statusKid);
  assert.equal(valveStatusFact.confidenceMilli, Number(valveCard.fields.confidence_milli));
  const valveIdentEid = ledger.arena.symbols.getEntityId('Aortic Valve');
  const identKid = ledger.arena.symbols.getKeyId('identity');
  assert.equal(ledger.arena.getFact(valveIdentEid, identKid).confidenceMilli, Number(valveCard.fields.confidence_milli));
  assert.ok(ledger.arena.readFactHistory(valveIdentEid, identKid).length >= 1);

  // 10 duplicate copies of one rumor never inflate confidence
  assert.equal(repeatedCard.fields.status, 'provisional');
  assert.ok(Number(repeatedCard.fields.confidence_milli) <= 340, `Expected <= 340, got ${repeatedCard.fields.confidence_milli}`);

  // Model hypothesis gets revised down and never auto-asserted
  assert.notEqual(modelCard.fields.status, 'asserted');
  assert.ok(Number(modelCard.fields.confidence_milli) <= 340, `Expected model <= 340, got ${modelCard.fields.confidence_milli}`);
});

test('3.2 Observatory ingest writes source-weighted beliefs with spans into ledger and chat exposes trust tier & confidence', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  const server = await import('../apps/observatory/server.mjs');
  server.resetIngestSession();

  const textbookText = 'Mitral Valve regulates oxygenated blood flow between left atrium and left ventricle.';
  const rumorText = 'Shadow Keep guards ancient blueprints inside the northern valley.';

  await server.runIngestion(textbookText, {
    sourceDoc: 'anatomy-textbook.txt',
    domainPack: 'science',
    sourceTier: 'textbook',
  });
  await server.runIngestion(rumorText, {
    sourceDoc: 'dockside-rumor.txt',
    sourceTier: 'rumor',
  });

  const ledger = server.ensureBeliefLedger();
  const arena = server.ensureFactBeliefStore();

  const mitralBelief = ledger.getBelief('Mitral Valve', 'identity');
  const rumorBelief = ledger.getBelief('Shadow Keep', 'identity');
  assert.ok(mitralBelief, 'Expected Mitral Valve belief in ledger');
  assert.ok(rumorBelief, 'Expected Shadow Keep belief in ledger');
  assert.equal(mitralBelief.dominantTier, 'textbook');
  assert.equal(rumorBelief.dominantTier, 'rumor');
  assert.ok(mitralBelief.confidenceMilli > rumorBelief.confidenceMilli);
  assert.ok(mitralBelief.spanStart >= 0 && mitralBelief.spanEnd > mitralBelief.spanStart);

  // Verify direct FactArena readback matches ledger and preserves source span
  const mitralEid = arena.symbols.getEntityId('Mitral Valve');
  const identKid = arena.symbols.getKeyId('identity');
  const mitralArenaFact = arena.getFact(mitralEid, identKid);
  assert.equal(mitralArenaFact.confidenceMilli, mitralBelief.confidenceMilli);
  assert.equal(mitralArenaFact.sourceDoc, 'anatomy-textbook.txt');
  assert.ok(mitralArenaFact.spanStart >= 0 && mitralArenaFact.spanEnd > mitralArenaFact.spanStart);

  // Five duplicate copies of the rumor do not raise confidence or independentSourceCount
  for (let copy = 2; copy <= 5; copy += 1) {
    await server.runIngestion(rumorText, {
      sourceDoc: `dockside-rumor (copy ${copy}).txt`,
      sourceTier: 'rumor',
    });
  }
  const afterDupes = ledger.getBelief('Shadow Keep', 'identity');
  assert.equal(afterDupes.independentSourceCount, 1);
  assert.equal(afterDupes.confidenceMilli, rumorBelief.confidenceMilli);

  // Two independent user notes backing Shadow Keep raise its confidence cleanly
  await server.runIngestion(rumorText, { sourceDoc: 'survey-note-1.md', sourceTier: 'user-note' });
  await server.runIngestion(rumorText, { sourceDoc: 'survey-note-2.md', sourceTier: 'user-note' });
  const afterCorroboration = ledger.getBelief('Shadow Keep', 'identity');
  assert.equal(afterCorroboration.independentSourceCount, 3);
  assert.ok(afterCorroboration.confidenceMilli > rumorBelief.confidenceMilli);

  // Chat context surfaces confidence + source tier clearly
  const mitralChat = server.askOfflineGrounded('How does Mitral Valve regulate blood flow?');
  assert.match(mitralChat.reply, /trust=textbook\s+\d+\/1000/i);
  assert.ok(Array.isArray(mitralChat.beliefContext) && mitralChat.beliefContext.length >= 1);
  assert.equal(mitralChat.beliefContext[0].dominantTier, 'textbook');
});
