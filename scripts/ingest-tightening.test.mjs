// Alchemical marks, conservative name folding, junk filtering, and ingest rollback.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  NexusRegistry,
  clusterPersonalNames,
  entityIdentityKey,
  stripTrailingPossessive,
  validateUID,
} from '../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  chooseIngestSig,
  isJunkEntityName,
  lemmatizeVerb,
  segmentProseSentences,
} from '../packages/linguistics/dist/index.js';

test('alchemical marks keep the world order, then the periodic table, then numeric suffixes', () => {
  const registry = new NexusRegistry();
  registry.setWorldMarkSequence('ODIN', ['FE', 'SE', 'TE']);
  const ids = [];
  for (let i = 0; i < 121; i += 1) {
    ids.push(registry.register('ODIN', 'CHA', 'Same Name', 'SYD'));
  }
  assert.equal(new Set(ids).size, 121);
  assert.equal(ids[0].split('-')[3], 'FE');
  assert.equal(ids[1].split('-')[3], 'SE');
  assert.equal(ids[2].split('-')[3], 'TE');
  assert.equal(ids[3].split('-')[3], 'H');
  assert.equal(ids[4].split('-')[3], 'HE');
  assert.equal(ids[120].endsWith('-SYD'), true);
  const suffixed = ids.find((id) => /-FE2-/.test(id));
  assert.ok(suffixed, ids.slice(-3).join(', '));

  for (const id of ids) {
    const parsed = validateUID(id, { allowedMarks: ['FE', 'SE', 'TE'] });
    assert.equal(parsed.isValid, true, parsed.errors.join('; '));
    registry.registerExplicit(id);
  }

  const legacy = validateUID('ODIN-CHA-VALE-FE-SYD');
  assert.equal(legacy.isValid, true);
  assert.equal(validateUID('ODIN-CHA-VALE-FE1-SYD').isValid, false);
  assert.equal(validateUID('ODIN-CHA-VALE-ZZ-SYD').isValid, false);
  assert.equal(stripTrailingPossessive("Freud's"), 'Freud');
  assert.equal(stripTrailingPossessive('Rogers’s'), 'Rogers');
  assert.equal(entityIdentityKey("Freud's"), entityIdentityKey('Freud'));
});

test('the same person in several forms becomes one identity, and two same-named people do not', () => {
  const merged = clusterPersonalNames([
    { name: 'Freud', personal: true, sig: 'PER', neighbours: ['dreams', 'Breuer'] },
    { name: "Freud's", personal: true, sig: 'PER', neighbours: ['unconscious'] },
    { name: 'Sigmund Freud', personal: true, sig: 'PER', neighbours: ['Breuer', 'Vienna'] },
    { name: 'Anna Freud', personal: true, sig: 'PER', neighbours: ['psychoanalysts'] },
    { name: 'Pavlov', personal: true, sig: 'PER' },
    { name: 'Ivan Pavlov', personal: true, sig: 'PER', neighbours: ['digestion'] },
  ]);
  const freud = merged.clusters.find((cluster) => cluster.canonical === 'Sigmund Freud');
  assert.ok(freud, merged.clusters.map((cluster) => cluster.canonical).join(', '));
  assert.ok(freud.aliases.some((alias) => entityIdentityKey(alias) === 'freud'));
  assert.ok(merged.clusters.some((cluster) => cluster.canonical === 'Anna Freud'));
  assert.equal(merged.clusters.some((cluster) => cluster.canonical === 'Freud'), false);
  const pavlov = merged.clusters.find((cluster) => cluster.canonical === 'Ivan Pavlov');
  assert.ok(pavlov);
  assert.ok(pavlov.aliases.includes('Pavlov'));

  const ambiguous = clusterPersonalNames([
    { name: 'Smith', personal: true, sig: 'PER' },
    { name: 'Ada Smith', personal: true, sig: 'PER', neighbours: ['algebra'] },
    { name: 'Bea Smith', personal: true, sig: 'PER', neighbours: ['boats'] },
  ]);
  assert.ok(ambiguous.clusters.some((cluster) => cluster.canonical === 'Smith'));
  assert.ok(ambiguous.candidates.some((pair) => pair.reason === 'surname-full-name' && pair.name === 'Smith'));

  const johns = clusterPersonalNames([
    { id: 'smith', name: 'John', personal: true, sig: 'PER', neighbours: ['sword', 'forge'] },
    { id: 'priest', name: 'John', personal: true, sig: 'PER', neighbours: ['chapel', 'blessing'] },
  ]);
  assert.equal(johns.clusters.length, 2);
  assert.equal(johns.clusters.every((cluster) => cluster.canonical === 'John'), true);

  const reflections = clusterPersonalNames([
    { id: 'optics', name: 'reflection', sig: 'CPT', neighbours: ['mirror', 'lens'] },
    { id: 'memory', name: 'reflection', sig: 'CPT', neighbours: ['memory', 'log'] },
  ]);
  assert.equal(reflections.clusters.length, 2);
});

test('verb lemmas stay whole words and headings do not glue onto the next sentence', () => {
  assert.equal(lemmatizeVerb('theorizes'), 'theorize');
  assert.equal(lemmatizeVerb('realizes'), 'realize');
  assert.equal(lemmatizeVerb('compares'), 'compare');
  assert.equal(lemmatizeVerb('based'), 'base');
  assert.equal(lemmatizeVerb('involves'), 'involve');
  assert.match(lemmatizeVerb('walked'), /^walks?$/);

  const sentences = segmentProseSentences(
    'Classical Conditioning\nAs soon as they reached Stingray City, the boat stopped.\n\nLEARNING OBJECTIVES\nName the stimulus.',
  );
  assert.ok(sentences.some((sentence) => sentence === 'Classical Conditioning'));
  assert.ok(sentences.some((sentence) => sentence.startsWith('As soon as they reached Stingray City')));
  assert.equal(sentences.some((sentence) => sentence.includes('Classical Conditioning') && sentence.includes('Stingray')), false);
  assert.equal(sentences.some((sentence) => /learning objectives/i.test(sentence)), false);
});

test('junk titles are refused and people are not filed under a stray keyword', () => {
  assert.equal(isJunkEntityName('dog'), true);
  assert.equal(isJunkEntityName('Skinner used'), true);
  assert.equal(isJunkEntityName('Review Questions'), true);
  assert.equal(isJunkEntityName('Figure'), true);
  assert.equal(isJunkEntityName('Psychology 2e'), true);
  assert.equal(isJunkEntityName('Sigmund Freud'), false);
  assert.equal(isJunkEntityName('Hippocampus'), false);

  assert.equal(chooseIngestSig('Sigmund Freud', 'Sigmund Freud was a highly influential figure in psychology.'), 'PER');
  assert.equal(chooseIngestSig('Ivan Pavlov', 'Food followed the bell in Pavlov\'s lab.'), 'PER');
  assert.equal(chooseIngestSig('Hippocampus', 'The hippocampus supports memory.'), 'CPT');
  assert.equal(chooseIngestSig('Classical Conditioning', 'Classical Conditioning reaches Stingray City.'), 'CPT');

  const analysis = analyzeProseWithTextacy(
    [
      'Sigmund Freud was a neurologist in Vienna.',
      "Freud's theory described the unconscious.",
      'Anna Freud trained psychoanalysts.',
      'Ivan Pavlov was a physiologist.',
      'Pavlov studied digestion in dogs.',
      '(Anderson, 2012) reviewed the same finding.',
      'LEARNING OBJECTIVES',
      'Schizophrenia learn OBJECTIVES',
    ].join('\n'),
  );
  const names = analysis.entities.map((entity) => entity.name);
  assert.equal(names.filter((name) => entityIdentityKey(name) === 'sigmund freud').length, 1);
  assert.equal(names.includes('Anna Freud'), true);
  assert.equal(names.includes("Freud's"), false);
  assert.equal(names.includes('Anderson'), false);
  assert.equal(names.some((name) => /objectives/i.test(name)), false);
  const freud = analysis.entities.find((entity) => entity.name === 'Sigmund Freud');
  assert.equal(freud.sig, 'PER');
  assert.ok(freud.spanStart >= 0 && freud.spanEnd > freud.spanStart);
  assert.equal(analysis.svoTriples.some((triple) => /objectives/i.test(triple.object)), false);
  const pavlov = analysis.entities.find((entity) => entity.name === 'Ivan Pavlov' || entity.name === 'Pavlov');
  assert.ok(pavlov);
  assert.equal(pavlov.sig, 'PER');
  assert.equal(analysis.entities.some((entity) => entity.name === 'Pavlov' && entity.name !== pavlov.name), false);
});

test('a failed ingest removes the cards it already created', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_INGEST_FAIL_AFTER = '2';
  const server = await import('../apps/observatory/server.mjs');
  server.resetIngestSession();
  const before = server.vaultCardTitles().length;
  await assert.rejects(
    () => server.runIngestion(
      'Sigmund Freud studied dreams. Ivan Pavlov studied digestion. Jean Piaget studied children. B. F. Skinner studied behavior.',
    ),
    /Ingest stopped after 2 cards/,
  );
  assert.equal(server.vaultCardTitles().length, before);
  const incomplete = server.vaultCardTitles().filter((card) => card.fields?.ingest_status === 'incomplete');
  assert.equal(incomplete.length, 0);

  delete process.env.ODIN_INGEST_FAIL_AFTER;
  server.resetIngestSession();
  const text = 'Sigmund Freud was a neurologist. Freud studied dreams. Ivan Pavlov was a physiologist.';
  const first = await server.runIngestion(text);
  const second = await server.runIngestion('Freud studied dreams. Pavlov rang a bell.');
  const titles = server.vaultCardTitles().map((card) => card.title);
  const freudCards = titles.filter((title) => /freud/i.test(title));
  assert.equal(freudCards.length, 1, titles.join(' | '));
  assert.ok(second.updatedNuids.length >= 1 || first.createdNuids.length >= 1);
  const freudCard = server.vaultCardTitles().find((card) => /freud/i.test(card.title));
  assert.equal(freudCard.sig, 'PER');
  assert.ok(Number(freudCard.fields.source_start) >= 0);
  const freudAliases = server.mentionAliases().filter((alias) => alias.targetNuid === freudCard.nuid);
  assert.ok(freudAliases.some((alias) => entityIdentityKey(alias.surface) === 'freud'));
  assert.ok(freudAliases.some((alias) => /sigmund freud/i.test(alias.surface)));

  server.resetIngestSession();
  await server.runIngestion('John loves a sword. John guards a harbor.');
  const johns = server.vaultCardTitles().filter((card) => entityIdentityKey(card.title) === 'john');
  assert.equal(johns.length, 2, server.vaultCardTitles().map((card) => card.title).join(' | '));
  assert.notEqual(johns[0].nuid.split('-')[3], johns[1].nuid.split('-')[3]);
  const johnAliases = server.mentionAliases().filter((alias) => entityIdentityKey(alias.surface) === 'john');
  assert.equal(new Set(johnAliases.map((alias) => alias.targetNuid)).size, 2);
  assert.equal(new Set(johnAliases.map((alias) => alias.scope)).size, 2);
});
