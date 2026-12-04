// Legitimacy verification for Phase 1 ingestion: narrator isolation, domain-general default pack,
// blank grow-from-one-word lexicon, Latin vs British surname SIG guards, quotes, plurals, wrapped spans, and chunked SVO yield.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyEdgeVerbToAxis,
  createBlankYggdrasilLexicon,
  resolveDomainPack,
  singularizeCommonNounWord,
} from '../packages/core/dist/index.js';
import {
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  chooseIngestSig,
  extractSubjectVerbObjectTriples,
  isJunkEntityName,
  segmentProseSentencesWithSpans,
} from '../packages/linguistics/dist/index.js';

test('1.1 Default domain pack is general and blank lexicon starts seedless', () => {
  assert.equal(resolveDomainPack({}), 'general');
  assert.equal(resolveDomainPack({ domainPack: 'blank' }), 'blank');
  assert.equal(
    resolveDomainPack({
      sampleText:
        'The myocardium contracts during systole as blood pressure rises across the mitral valve and pulmonary artery.',
    }),
    'science',
  );

  const blank = createBlankYggdrasilLexicon();
  assert.equal(blank.listSynsets().length, 0);
  const analysis = analyzeProseWithTextacy('Aether binds Quantum.', {
    domainPack: 'blank',
    lexicon: blank,
  });
  assert.ok(analysis.entities.some((e) => e.name === 'Aether'));
  assert.equal(
    chooseIngestSig('Aether', 'Aether binds Quantum.', { domainPack: 'blank' }),
    'CPT',
  );
});

test('1.2 Narrator/first-person I never collapses onto preceding 3rd-person noun', () => {
  const prose = [
    'Mary entered the conservatory at dawn.',
    'I examined the poisoned decanter on the table.',
    'John Hill shouted, "I found the torn envelope beside the hearth!"',
  ].join(' ');
  const analysis = analyzeProseWithTextacy(prose, { domainPack: 'general', sourceDoc: 'mystery' });
  const decanters = analysis.svoTriples.filter((t) => /decanter/i.test(t.object));
  assert.ok(decanters.length >= 1, 'Expected triple for decanter');
  assert.equal(
    decanters.some((t) => t.subject === 'Mary'),
    false,
    'First-person I must never rewrite to Mary',
  );
  assert.ok(
    decanters.some((t) => t.subject === 'Narrator'),
    `Expected Narrator subject, got: ${decanters.map((t) => t.subject).join(', ')}`,
  );
  const quoteTriples = analysis.svoTriples.filter((t) => t.inQuote);
  assert.ok(quoteTriples.some((t) => /envelope/i.test(t.object)));
  assert.ok(quoteTriples.some((t) => /John Hill/i.test(t.subject)));
});

test('1.3 Multi-word interior-of phrases, short tokens, Latin binomials vs British surnames, and irregular plurals', () => {
  assert.equal(isJunkEntityName('Loop of Henle'), false);
  assert.equal(isJunkEntityName('Circle of Willis'), false);
  assert.equal(isJunkEntityName('SA node'), false);
  assert.equal(isJunkEntityName('pH'), false);
  assert.equal(isJunkEntityName('Mr. Smith'), false);
  assert.equal(isJunkEntityName('St. John'), false);
  assert.equal(isJunkEntityName('Henry II'), false);

  assert.notEqual(chooseIngestSig('Corpus Callosum', 'Corpus Callosum connects the cerebral hemispheres.', { domainPack: 'science' }), 'PER');
  assert.notEqual(chooseIngestSig('Vena Cava', 'Vena Cava returns venous blood to the right atrium.', { domainPack: 'science' }), 'PER');
  assert.notEqual(chooseIngestSig('Medulla Oblongata', 'Medulla Oblongata regulates autonomic breathing.', { domainPack: 'science' }), 'PER');

  assert.equal(chooseIngestSig('John Hill', 'John Hill walked down the lane.', { domainPack: 'general' }), 'PER');
  assert.equal(chooseIngestSig('Henry Hall', 'Henry Hall signed the will.', { domainPack: 'general' }), 'PER');
  assert.equal(chooseIngestSig('William Cross', 'William Cross bought the ticket.', { domainPack: 'general' }), 'PER');

  assert.equal(singularizeCommonNounWord('alveoli'), 'alveolus');
  assert.equal(singularizeCommonNounWord('vertebrae'), 'vertebra');
  assert.equal(singularizeCommonNounWord('nuclei'), 'nucleus');
  assert.equal(singularizeCommonNounWord('teeth'), 'tooth');
});

test('1.4 British single quotes, wrapped-PDF spans, axis classification, and chunked SVO yield', () => {
  const quoted = " Inspector Frost observed, 'Colonel March poisoned the brandy before midnight.' ";
  const triples = extractSubjectVerbObjectTriples(quoted, { sourceDoc: 'british-quote' });
  assert.ok(
    triples.some((t) => /Colonel March/i.test(t.subject) && /brandy/i.test(t.object)),
    `Expected SVO inside British single quotes, got: ${JSON.stringify(triples)}`,
  );

  const wrapped = 'The pulmonary\nveins carry oxygenated\nblood back into the left atrium.';
  const spans = segmentProseSentencesWithSpans(wrapped);
  assert.equal(spans.length, 1);
  assert.ok(spans[0].start >= 0 && spans[0].end > spans[0].start);

  assert.equal(classifyEdgeVerbToAxis('contains'), 'spatial');
  assert.equal(classifyEdgeVerbToAxis('composed_of'), 'compositional');
  assert.equal(classifyEdgeVerbToAxis('causes'), 'causal');
  assert.equal(classifyEdgeVerbToAxis('is_a'), 'taxonomic');

  const blocks = [];
  for (let i = 0; i < 6; i += 1) {
    blocks.push(`Doctor Evans-${i} examined Specimen-${i} inside Ward-${i}. ` + 'Filler observation sentence recorded carefully. '.repeat(60));
  }
  const bigText = blocks.join('\n\n');
  const chunked = analyzeLargeProseInChunks(bigText, { maxChunkChars: 4000, domainPack: 'general', sourceDoc: 'chunked-doc' });
  assert.ok(chunked.ingestion.chunksRead >= 3, `Expected >= 3 chunks, got ${chunked.ingestion.chunksRead}`);
  assert.ok(chunked.svoTriples.length >= 6, `Expected SVO triples across chunks, got ${chunked.svoTriples.length}`);
});

test('1.5 Observatory ingestion preserves axis mapping without duplicate links', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  const server = await import('../apps/observatory/server.mjs');
  server.resetIngestSession();
  const res = await server.runIngestion(
    'Left Ventricle pumps Blood. Blood nourishes Myocardium. Myocardium contracts Heart.',
    { sourceDoc: 'cardio-test', domainPack: 'science' },
  );
  assert.equal(res.domainPack, 'science');
  assert.ok(res.linkedSvoCount >= 1);
  const world = server.getDefaultWorld?.() ?? null;
  if (world) {
    const linkPairs = new Set();
    for (const card of world.cards.values()) {
      for (const link of card.links ?? []) {
        const key = `${link.sourceNuid}|${link.relationshipType}|${link.targetNuid}`;
        assert.equal(linkPairs.has(key), false, `Duplicate link detected: ${key}`);
        linkPairs.add(key);
      }
    }
  }
});
