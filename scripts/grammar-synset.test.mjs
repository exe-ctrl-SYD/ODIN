import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  YggdrasilLexicalGraph,
  isSeedSynset,
  defaultRootSynsetForPos,
} from '../packages/core/dist/index.js';
import {
  tagSentencePOS,
  lemmatizeVerb,
  synthesizeScoredSentence,
} from '../packages/linguistics/dist/index.js';

const FORMER_DETERMINERS = [
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'every', 'each', 'some',
  'any', 'no', 'another', 'both', 'all',
];
const FORMER_PRONOUNS_SUBJECT = ['he', 'she', 'they', 'it', 'we', 'i', 'who'];
const FORMER_PRONOUNS_POSSESSIVE = ['his', 'her', 'their', 'its', 'our', 'my', 'whose'];
const FORMER_PRONOUNS_OBJECT = ['him', 'her', 'them', 'it', 'us', 'me', 'whom', 'which', 'itself'];
const FORMER_AUXILIARIES = [
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'has', 'have', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
];
const FORMER_PREPOSITIONS = [
  'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
  'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up',
  'down', 'of', 'off', 'over', 'under', 'near', 'inside', 'outside', 'within',
  'without', 'across', 'behind', 'beyond', 'upon', 'amid', 'among', 'beneath',
  'beside', 'toward', 'towards', 'unto', 'around', 'along',
];
const FORMER_COORDINATING_CONJ = ['and', 'but', 'or', 'nor', 'yet', 'so'];
const FORMER_SUBORDINATING_CONJ = [
  'while', 'although', 'though', 'because', 'since', 'unless', 'until',
  'when', 'whenever', 'where', 'wherever', 'whereas', 'if',
];
const FORMER_INTERJECTIONS = [
  'oh', 'ah', 'alas', 'hey', 'whoa', 'hush', 'hark', 'bravo', 'lo', 'behold', 'wow', 'ugh', 'oops',
];
const FORMER_NEGATIONS = ['not', 'never', 'no', 'neither', "n't", 'cannot'];

test('2.2 Closed-class seed completeness & seed-lock across all grammar categories', () => {
  const lex = new YggdrasilLexicalGraph();
  const grammar = lex.getClosedClassGrammarSets();

  const checkCategory = (words, set, posLabel) => {
    for (const w of words) {
      assert.ok(set.has(w), `Missing ${posLabel} token "${w}" in getClosedClassGrammarSets()`);
      if (w === "n't") continue;
      const syns = lex.lookupSynsetsForWord(w);
      assert.ok(syns.some((s) => isSeedSynset(s)), `Token "${w}" (${posLabel}) must back onto a locked seed synset`);
    }
  };

  checkCategory(FORMER_DETERMINERS, grammar.determiners, 'DET');
  checkCategory(FORMER_PRONOUNS_SUBJECT, grammar.pronounsSubject, 'PRON-SUBJ');
  checkCategory(FORMER_PRONOUNS_POSSESSIVE, grammar.pronounsPossessive, 'PRON-POSS');
  checkCategory(FORMER_PRONOUNS_OBJECT, grammar.pronounsObject, 'PRON-OBJ');
  checkCategory([...FORMER_AUXILIARIES, 'am'], grammar.auxiliaries, 'AUX');
  checkCategory(FORMER_PREPOSITIONS, grammar.prepositions, 'ADP');
  checkCategory(FORMER_COORDINATING_CONJ, grammar.coordinatingConjunctions, 'CCONJ');
  checkCategory(FORMER_SUBORDINATING_CONJ, grammar.subordinatingConjunctions, 'SCONJ');
  checkCategory(FORMER_INTERJECTIONS, grammar.interjections, 'INTJ');
  checkCategory(FORMER_NEGATIONS, grammar.negations, 'PART/negation');

  // Verify unseen word `amidst` was NOT baked into seeds (preserved for dynamic learning tests)
  assert.equal(grammar.prepositions.has('amidst'), false);
});

test('2.2 tagSentencePOS and lemmatizeVerb dynamically obey synset additions', () => {
  const lex = new YggdrasilLexicalGraph();

  // Before adding novel closed-class words and irregular verb
  const before = tagSentencePOS('prithee, yon scholar mote stride athwart glorb albeit thou glerb', { lexicon: lex });
  const beforePos = new Map(before.map((t) => [t.lower, t]));
  assert.notEqual(beforePos.get('yon')?.pos, 'DET');
  assert.notEqual(beforePos.get('athwart')?.pos, 'ADP');
  assert.notEqual(beforePos.get('thou')?.pos, 'PRON');
  assert.notEqual(beforePos.get('albeit')?.pos, 'SCONJ');
  assert.notEqual(beforePos.get('prithee')?.pos, 'INTJ');
  assert.notEqual(beforePos.get('mote')?.pos, 'AUX');
  assert.equal(lemmatizeVerb('glerb', { lexicon: lex }), 'glerb');

  // Commit them as learned synsets into the isolated lexicon
  const commits = [
    { lemma: 'yon', pos: 'DET', gloss: 'Archaic distal demonstrative determiner.', hypernymId: defaultRootSynsetForPos('DET') },
    { lemma: 'athwart', pos: 'ADP', gloss: 'Extending across from side to side.', hypernymId: defaultRootSynsetForPos('ADP') },
    { lemma: 'thou', pos: 'PRON', gloss: 'Archaic singular addressee pronoun.', hypernymId: defaultRootSynsetForPos('PRON'), tags: ['subject', 'obj:thee', 'poss:thy'], inflections: ['thee', 'thy'] },
    { lemma: 'albeit', pos: 'CONJ', gloss: 'Concessive subordinating conjunction meaning although.', hypernymId: defaultRootSynsetForPos('CONJ'), tags: ['subordinating'] },
    { lemma: 'prithee', pos: 'INTJ', gloss: 'Polite archaic interjection meaning please.', hypernymId: defaultRootSynsetForPos('INTJ') },
    { lemma: 'mote', pos: 'VERB', gloss: 'Archaic modal auxiliary meaning may or might.', hypernymId: defaultRootSynsetForPos('VERB'), tags: ['auxiliary', 'modal'] },
    { lemma: 'glorb', pos: 'VERB', gloss: 'Synthetic irregular test verb for lemma resolution.', hypernymId: defaultRootSynsetForPos('VERB'), inflections: ['glerb', 'glorbing'] },
  ];
  for (const proposal of commits) {
    const res = lex.commitLexicalProposal(proposal);
    assert.equal(res.evaluation.ok, true, `Failed to commit ${proposal.lemma}: ${res.evaluation.reasons.join('; ')}`);
  }

  const after = tagSentencePOS('prithee, yon scholar mote stride athwart glorb albeit thou glerb', { lexicon: lex });
  const afterPos = new Map(after.map((t) => [t.lower, t]));
  assert.equal(afterPos.get('yon')?.pos, 'DET');
  assert.equal(afterPos.get('yon')?.fromYggdrasil, true);
  assert.equal(afterPos.get('athwart')?.pos, 'ADP');
  assert.equal(afterPos.get('athwart')?.fromYggdrasil, true);
  assert.equal(afterPos.get('thou')?.pos, 'PRON');
  assert.equal(afterPos.get('albeit')?.pos, 'SCONJ');
  assert.equal(afterPos.get('prithee')?.pos, 'INTJ');
  assert.equal(afterPos.get('mote')?.pos, 'AUX');
  assert.equal(lemmatizeVerb('glerb', { lexicon: lex }), 'glorb');

  // Ensure default global singleton remained untouched by isolated test lexicon
  const defaultToks = tagSentencePOS('yon scholar athwart bridge');
  assert.notEqual(defaultToks[0]?.pos, 'DET');
  assert.notEqual(defaultToks[2]?.pos, 'ADP');
});

test('2.2 Textacy has no duplicate hardcoded closed-class Set declarations', () => {
  const srcPath = path.resolve(process.cwd(), 'packages/linguistics/src/textacyProseEngine.ts');
  const src = fs.readFileSync(srcPath, 'utf8');
  const forbidden = [
    /\bconst DETERMINERS\s*=\s*new Set\b/,
    /\bconst PRONOUNS_SUBJECT\s*=\s*new Set\b/,
    /\bconst PRONOUNS_POSSESSIVE\s*=\s*new Set\b/,
    /\bconst PRONOUNS_OBJECT\s*=\s*new Set\b/,
    /\bconst AUXILIARIES\s*=\s*new Set\b/,
    /\bconst PREPOSITIONS\s*=\s*new Set\b/,
    /\bconst COORDINATING_CONJUNCTIONS\s*=\s*new Set\b/,
    /\bconst SUBORDINATING_CONJUNCTIONS\s*=\s*new Set\b/,
    /\bconst CONJUNCTIONS\s*=\s*new Set\b/,
    /\bconst INTERJECTIONS\s*=\s*new Set\b/,
    /\bconst NEGATIONS\s*=\s*new Set\b/,
  ];
  for (const re of forbidden) {
    assert.equal(re.test(src), false, `Found forbidden duplicate set declaration matching ${re}`);
  }
  assert.match(src, /getClosedClassGrammarSets/);
});

test('2.2 Seed lock (Task 2.1) protects all newly added core grammar seeds', () => {
  const lex = new YggdrasilLexicalGraph();
  const protectedIds = [
    'the.d.01',
    'any.d.01',
    'no.d.01',
    'be.v.01',
    'must.v.01',
    'from.p.01',
    'if.c.01',
    'not.r.01',
    'oh.i.01',
    'i.prn.01',
    'lead.v.01',
  ];
  for (const id of protectedIds) {
    const before = lex.getSynset(id);
    assert.ok(before, `Expected seed ${id} to exist`);
    assert.equal(isSeedSynset(before), true);

    const res = lex.commitLexicalProposal({
      lemma: before.lemma,
      pos: before.pos,
      targetSynsetId: before.id,
      hypernymId: before.hypernymId,
      gloss: 'Corrupted overwrite definition from test.',
      overwrite: true,
    });
    assert.equal(res.evaluation.ok, false, `Expected overwrite of seed ${id} to fail`);
    assert.equal(res.evaluation.diagnosticCode, 'LS-LEX-SEED-LOCK');

    const after = lex.getSynset(id);
    assert.equal(after.gloss, before.gloss);
    assert.equal(after.status, 'seed');
    assert.deepEqual(after.tags, before.tags);
  }
});

test('2.2 POS precedence and Tracery slot scoring sanity with grammar in synset', () => {
  const tokens = tagSentencePOS(
    'Alas, neither he nor she could walk smoothly beneath the bridge because it was not safe.',
  );
  const byWord = new Map(tokens.map((t) => [t.lower, t.pos]));
  assert.equal(byWord.get('alas'), 'INTJ');
  assert.equal(byWord.get('neither'), 'PART');
  assert.equal(byWord.get('he'), 'PRON');
  assert.equal(byWord.get('nor'), 'CCONJ');
  assert.equal(byWord.get('she'), 'PRON');
  assert.equal(byWord.get('could'), 'AUX');
  assert.equal(byWord.get('walk'), 'VERB');
  assert.equal(byWord.get('beneath'), 'ADP');
  assert.equal(byWord.get('the'), 'DET');
  assert.equal(byWord.get('because'), 'SCONJ');
  assert.equal(byWord.get('it'), 'PRON');
  assert.equal(byWord.get('was'), 'AUX');
  assert.equal(byWord.get('not'), 'PART');

  const noToks = tagSentencePOS('No scholar can ignore this.');
  assert.equal(noToks[0]?.pos, 'DET');
  assert.equal(noToks[2]?.pos, 'AUX');

  const synthA = synthesizeScoredSentence({
    focusTerm: 'oak',
    seed: 42,
    includeInterjection: true,
    includeContrast: true,
  });
  const synthB = synthesizeScoredSentence({
    focusTerm: 'oak',
    seed: 42,
    includeInterjection: true,
    includeContrast: true,
  });
  assert.equal(synthA.text, synthB.text);
  assert.ok(synthA.posUsed.length >= 8);

  const verbDecision = synthA.slotDecisions.find((d) => d.slot === 'clause_verb');
  const advDecision = synthA.slotDecisions.find((d) => d.slot === 'clause_adv');
  const lex = new YggdrasilLexicalGraph();
  const grammar = lex.getClosedClassGrammarSets();
  if (verbDecision) {
    assert.equal(grammar.auxiliaries.has(verbDecision.chosen.toLowerCase()), false);
  }
  if (advDecision) {
    assert.equal(grammar.negations.has(advDecision.chosen.toLowerCase()), false);
  }
});
