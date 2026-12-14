import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProseWithTextacy,
  extractAdverbialModifiers,
  extractClauseRelations,
  extractNounChunks,
  extractPrepositionalPhrases,
  extractSubjectVerbObjectTriples,
  lemmatizeVerb,
  tagSentencePOS,
} from '../packages/linguistics/dist/index.js';

export const STEP_1_REGRESSION_SENTENCES = [
  "1. The velm don't trust the ferryman.",
  "2. Ugh, they don't trust him.",
  "3. Mara's lantern went out.",
  "4. Kel's sister left a note.",
  "5. The Glimmerwick swallowed Mara's lantern near the old building.",
  '6. The building collapsed.',
  '7. They are building a wall.',
  '8. No one was building there.',
  '9. Because the tide-gate broke, the velm stopped trading with Port Ossa.',
  '10. The market closed because the gate broke.',
  '11. Because the chain held, Port Ossa slept.',
  '12. The velm stopped trading with Port Ossa.',
  '13. The traders were trading in oil.',
  '14. She trades with Port Ossa.',
  "15. It won't open.",
  "16. They can't follow it.",
  "17. It's late.",
  '18. The old building leaned toward the water.',
  "19. Don't follow it.",
  "20. The Glimmerwick quietly swallowed Mara's lantern near the old building.",
];

test('Step 1.1-1.2 & 15-17,19: Contractions split cleanly (don\'t, won\'t, can\'t, It\'s) with PART not.r.01 & VERB following', () => {
  const s1 = "The velm don't trust the ferryman.";
  const t1 = tagSentencePOS(s1);
  assert.ok(t1.some((t) => t.lower === 'do' && t.pos === 'AUX'), `Expected AUX 'do' in: ${JSON.stringify(t1)}`);
  const nt1 = t1.find((t) => t.lower === "n't");
  assert.ok(nt1 && nt1.pos === 'PART' && nt1.synsetId === 'not.r.01', `Expected PART not.r.01 for n't: ${JSON.stringify(nt1)}`);
  const trust1 = t1.find((t) => t.lower === 'trust');
  assert.equal(trust1?.pos, 'VERB');

  const svo1 = extractSubjectVerbObjectTriples(s1);
  assert.ok(
    svo1.some(
      (t) =>
        t.subject.toLowerCase().includes('velm') &&
        t.object.toLowerCase().includes('ferryman') &&
        t.negated === true &&
        t.predicate.includes('trust'),
    ),
    `Expected velm -> negated trust -> ferryman SVO in: ${JSON.stringify(svo1)}`,
  );

  const t2 = tagSentencePOS("Ugh, they don't trust him.");
  assert.equal(t2.find((t) => t.lower === "n't")?.pos, 'PART');
  assert.equal(t2.find((t) => t.lower === 'trust')?.pos, 'VERB');

  const t15 = tagSentencePOS("It won't open.");
  assert.ok(t15.some((t) => t.lower === 'will' && t.pos === 'AUX'));
  assert.equal(t15.find((t) => t.lower === "n't")?.pos, 'PART');
  assert.equal(t15.find((t) => t.lower === 'open')?.pos, 'VERB');

  const t16 = tagSentencePOS("They can't follow it.");
  assert.ok(t16.some((t) => t.lower === 'can' && t.pos === 'AUX'));
  assert.equal(t16.find((t) => t.lower === "n't")?.pos, 'PART');
  assert.equal(t16.find((t) => t.lower === 'follow')?.pos, 'VERB');

  const t17 = tagSentencePOS("It's late.");
  assert.ok(t17.some((t) => t.lower === 'it' && t.pos === 'PRON'));
  assert.ok(t17.some((t) => t.lower === "'s" && t.pos === 'AUX'));

  const t19 = tagSentencePOS("Don't follow it.");
  assert.ok(t19.some((t) => t.lower === 'do' && t.pos === 'AUX'));
  assert.equal(t19.find((t) => t.lower === "n't")?.pos, 'PART');
  assert.equal(t19.find((t) => t.lower === 'follow')?.pos, 'VERB');
});

test('Step 1.3-1.4: Possessives (Mara\'s, Kel\'s) split owner PROPN from possessed NOUN and preserve standalone owner entities', () => {
  const s3 = "Mara's lantern went out.";
  const t3 = tagSentencePOS(s3);
  assert.ok(t3.some((t) => t.text === 'Mara' && t.pos === 'PROPN'), `Expected standalone PROPN Mara: ${JSON.stringify(t3)}`);
  assert.ok(t3.some((t) => t.lower === 'lantern' && t.pos === 'NOUN'));
  const a3 = analyzeProseWithTextacy(s3, { sourceDoc: 'step1-s3' });
  assert.ok(
    a3.entities.some((e) => e.name === 'Mara'),
    `Expected separate entity "Mara", got: ${a3.entities.map((e) => e.name).join(', ')}`,
  );

  const s4 = "Kel's sister left a note.";
  const t4 = tagSentencePOS(s4);
  assert.ok(t4.some((t) => t.text === 'Kel' && t.pos === 'PROPN'));
  assert.ok(t4.some((t) => t.lower === 'sister' && t.pos === 'NOUN'));
  const a4 = analyzeProseWithTextacy(s4, { sourceDoc: 'step1-s4' });
  assert.ok(
    a4.entities.some((e) => e.name === 'Kel'),
    `Expected separate entity "Kel", got: ${a4.entities.map((e) => e.name).join(', ')}`,
  );
  assert.ok(
    extractNounChunks(s4).some((c) => c.head.toLowerCase() === 'sister' || c.head.toLowerCase() === 'kel'),
  );
});

test('Step 1.5-1.8 & 18: "building" resolves to NOUN (building.n.01) after DET/ADJ and VERB (build.v.01) in progressive verb use', () => {
  for (const s of [
    "The Glimmerwick swallowed Mara's lantern near the old building.",
    'The building collapsed.',
    'The old building leaned toward the water.',
  ]) {
    const toks = tagSentencePOS(s);
    const b = toks.find((t) => t.lower === 'building');
    assert.equal(b?.pos, 'NOUN', `Expected NOUN for "building" in "${s}", got ${JSON.stringify(b)}`);
    assert.equal(b?.synsetId, 'building.n.01', `Expected synset building.n.01 in "${s}", got ${JSON.stringify(b)}`);
  }

  const pps = extractPrepositionalPhrases("The Glimmerwick swallowed Mara's lantern near the old building.");
  const nearPp = pps.find((p) => p.preposition === 'near');
  assert.ok(
    nearPp && nearPp.objectPhrase.toLowerCase().includes('old building'),
    `Expected near PP to include "old building", got: ${JSON.stringify(pps)}`,
  );

  for (const s of ['They are building a wall.', 'No one was building there.']) {
    const toks = tagSentencePOS(s);
    const b = toks.find((t) => t.lower === 'building');
    assert.equal(b?.pos, 'VERB', `Expected VERB for "building" in "${s}", got ${JSON.stringify(b)}`);
    assert.equal(b?.synsetId, 'build.v.01', `Expected synset build.v.01 in "${s}", got ${JSON.stringify(b)}`);
  }
});

test('Step 1.9-1.11: Fronted "Because A, B" and mid-sentence "because" both emit causal clause relations', () => {
  const r9 = extractClauseRelations('Because the tide-gate broke, the velm stopped trading with Port Ossa.');
  assert.ok(
    r9.some((r) => r.relationType === 'causal' && r.conjunction === 'because'),
    `Expected fronted causal relation in s9: ${JSON.stringify(r9)}`,
  );

  const r10 = extractClauseRelations('The market closed because the gate broke.');
  assert.ok(
    r10.some((r) => r.relationType === 'causal' && r.conjunction === 'because'),
    `Expected mid-sentence causal relation in s10: ${JSON.stringify(r10)}`,
  );

  const r11 = extractClauseRelations('Because the chain held, Port Ossa slept.');
  assert.ok(
    r11.some((r) => r.relationType === 'causal' && r.conjunction === 'because'),
    `Expected fronted causal relation in s11: ${JSON.stringify(r11)}`,
  );
});

test('Step 1.12-1.14: lemmatizeVerb / restoreSilentE lemmas "trading", "traded", and "trades" to "trade"', () => {
  assert.equal(lemmatizeVerb('trading'), 'trade');
  assert.equal(lemmatizeVerb('traded'), 'trade');
  assert.equal(lemmatizeVerb('trades'), 'trade');

  for (const s of [
    'The velm stopped trading with Port Ossa.',
    'The traders were trading in oil.',
    'She trades with Port Ossa.',
  ]) {
    const toks = tagSentencePOS(s);
    const tradeTok = toks.find((t) => t.lower === 'trading' || t.lower === 'trades');
    assert.equal(tradeTok?.pos, 'VERB', `Expected VERB in "${s}": ${JSON.stringify(tradeTok)}`);
    assert.equal(tradeTok?.lemma, 'trade', `Expected lemma 'trade' in "${s}": ${JSON.stringify(tradeTok)}`);
  }
});

test('Step 1.20: Quietly adverbial modifier + Glimmerwick swallow Mara\'s lantern SVO + near old building', () => {
  const s20 = "The Glimmerwick quietly swallowed Mara's lantern near the old building.";
  const svo20 = extractSubjectVerbObjectTriples(s20);
  assert.ok(
    svo20.some(
      (t) =>
        t.subject.toLowerCase().includes('glimmerwick') &&
        t.predicate.includes('swallow') &&
        t.object.toLowerCase().includes('lantern'),
    ),
    `Expected Glimmerwick -> swallow -> lantern in s20: ${JSON.stringify(svo20)}`,
  );
  const adv20 = extractAdverbialModifiers(s20);
  assert.ok(
    adv20.some((a) => a.adverb === 'quietly' && a.targetPos === 'VERB'),
    `Expected quietly ADV modifier on verb in s20: ${JSON.stringify(adv20)}`,
  );
});
