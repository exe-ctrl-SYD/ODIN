// Full 9-POS Textacy extraction, Hearst + selectional + co-occurrence vocabulary discovery, and formal non-destructive Cold Storage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CognitiveSymbolTable,
  FactArena,
  FactStatus,
  YggdrasilLexicalGraph,
  attachFactRevisionJournal,
  commitIngestedFacts,
  createEngine,
  createInMemoryStore,
} from '../packages/core/dist/index.js';
import {
  LoreDatabase,
  filterColdCards,
  loadWorldVaultFromDisk,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  analyzeProseWithLanguageDiscovery,
  discoverVocabularyFromProse,
  extractNinePosProfile,
} from '../packages/linguistics/dist/index.js';

test('extractNinePosProfile covers all 9 canonical POS categories with structured records', () => {
  const prose =
    'Alas! Because the brave scholar quickly examined every ancient tablet inside a vaulted archive, he discovered hidden runes, and they glowed softly under pale lantern light.';
  const profile = extractNinePosProfile(prose);

  assert.equal(profile.coveredPosCount, 9, `Expected all 9 POS, got ${profile.coveredPos.join(', ')}`);
  assert.ok(profile.nouns.length >= 2);
  assert.ok(profile.pronouns.some((p) => p.pronoun === 'he' || p.pronoun === 'they'));
  assert.ok(profile.verbs.some((v) => v.lemma === 'examine' || v.lemma === 'discovers' || v.verb.toLowerCase() === 'glowed'));
  assert.ok(profile.adjectives.some((a) => a.adjective === 'brave' || a.adjective === 'ancient'));
  assert.ok(profile.adverbs.some((a) => a.adverb === 'quickly' || a.adverb === 'softly'));
  assert.ok(profile.prepositions.some((p) => p.preposition === 'inside' || p.preposition === 'under'));
  assert.ok(profile.conjunctions.some((c) => c.conjunction === 'because' || c.conjunction === 'and'));
  assert.ok(profile.determiners.some((d) => d.determiner === 'the' && d.kind === 'definite'));
  assert.ok(profile.interjections.some((i) => i.word === 'alas'));
});

test('discoverVocabularyFromProse infers unseen words via Hearst patterns, selectional slots, and co-occurrence into FactArena', () => {
  const lexicon = new YggdrasilLexicalGraph({ minimalGlueOnly: false });
  const text = [
    'Minerals such as glinthstone and thalassite are mined from deep strata.',
    'Zorvak is a kind of weapon with obsidian edge and leather hilt.',
    'Mirek argued about ancient treaties in the citadel.',
    'Kael forged a vorpaline before dawn.',
    'Marin entered Karvath at dusk.',
    'The brumous mist drifted veloxly across the harbor while Elena glimmed the lantern.',
    'Scholars brew coffee and kvasir with roasted grain inside monastery cellars.',
  ].join(' ');

  const full = analyzeProseWithLanguageDiscovery(text, {
    sourceDoc: 'lexicon-test-doc',
    lexicon,
  });
  const byLemma = new Map(full.discoveredVocabulary.words.map((w) => [w.lemma, w]));

  // Hearst patterns
  assert.ok(full.discoveredVocabulary.hearstMatches >= 2);
  const glinth = byLemma.get('glinthstone');
  assert.ok(glinth, 'Expected glinthstone from Hearst "such as"');
  assert.equal(glinth.inferredPos, 'NOUN');
  assert.equal(glinth.status, 'provisional');
  assert.ok(glinth.sourceSentences[0].spanStart >= 0);

  const zorvak = byLemma.get('zorvak');
  assert.ok(zorvak, 'Expected zorvak from "is a kind of weapon"');
  assert.equal(zorvak.inferredPos, 'NOUN');
  assert.ok(zorvak.relatedParts.includes('obsidian edge'));

  // Selectional preferences
  assert.ok(full.discoveredVocabulary.selectionalMatches >= 3);
  assert.equal(byLemma.get('vorpaline')?.inferredSig, 'ITM');
  assert.equal(byLemma.get('vorpaline')?.inferredPos, 'NOUN');
  assert.equal(byLemma.get('karvath')?.inferredSig, 'LOC');
  assert.equal(byLemma.get('mirek')?.inferredSig, 'PER');
  assert.equal(byLemma.get('brumous')?.inferredPos, 'ADJ');
  assert.equal(byLemma.get('veloxly')?.inferredPos, 'ADV');
  assert.equal(byLemma.get('glimmed')?.inferredPos, 'VERB');

  // Co-occurrence vector similarity ("kvasir" co-occurs with brew / coffee / roasted grain)
  const kvasir = byLemma.get('kvasir');
  assert.ok(kvasir, 'Expected kvasir via selectional + co-occurrence similarity');
  assert.ok(kvasir.methods.includes('cooccurrence_vector') || kvasir.inferredSig === 'CUI');

  // Commit discovered words to FactArena as provisional beliefs with source spans & journal provenance
  const arena = new FactArena(128, new CognitiveSymbolTable());
  const { journal } = attachFactRevisionJournal(arena);
  const written = commitIngestedFacts(arena, full.discoveredVocabulary.provisionalFacts);
  assert.ok(written >= 5);
  const eid = arena.symbols.getEntityId('LEX:glinthstone');
  const kid = arena.symbols.getKeyId('pos:NOUN:hypernym');
  const factView = arena.getFact(eid, kid);
  assert.equal(factView.status, FactStatus.PROVISIONAL);
  assert.equal(factView.sourceDoc, 'lexicon-test-doc');
  assert.ok(factView.spanStart >= 0 && factView.spanEnd > factView.spanStart);
  assert.equal(journal.list('fact-arena').length, 0); // first write has no prior overwritten yet
});

test('formal cold storage operates across FactArena, createEngine, and core-store-json without losing history', () => {
  // 1. FactArena level cold storage + history + search + revive
  const arena = new FactArena(64, new CognitiveSymbolTable());
  const { journal } = attachFactRevisionJournal(arena);
  const eid = arena.symbols.internEntity('ODIN-CPT-OLD1-FE-SYD');
  const kid = arena.symbols.internKey('claim');
  arena.setSymbol(eid, kid, 'Outdated hypothesis', {
    confidenceMilli: 820,
    status: FactStatus.ASSERTED,
    sourceDoc: 'paper-v1',
    spanStart: 0,
    spanEnd: 20,
  });

  assert.equal(arena.toFactStateForEntity(eid).claim, 'Outdated hypothesis');
  assert.equal(arena.moveFactToCold(eid, kid), true);
  assert.equal(arena.getFact(eid, kid).status, FactStatus.COLD);
  assert.equal(arena.toFactStateForEntity(eid).claim, undefined);
  assert.equal(arena.toFactStateForEntity(eid, { includeCold: true }).claim, 'Outdated hypothesis');

  const coldFactHits = arena.searchColdFacts('hypothesis');
  assert.equal(coldFactHits.length, 1);
  assert.equal(coldFactHits[0].sourceDoc, 'paper-v1');

  assert.equal(arena.reviveColdFact(eid, kid, FactStatus.PROVISIONAL, { confidenceMilli: 640 }), true);
  assert.equal(arena.toFactStateForEntity(eid).claim, 'Outdated hypothesis');
  assert.equal(arena.getFact(eid, kid).status, FactStatus.PROVISIONAL);
  const hist = arena.readFactHistory(eid, kid);
  assert.deepEqual(
    hist.map((h) => h.statusName),
    ['asserted', 'cold'],
  );
  assert.equal(journal.list('fact-arena').length, 2);

  // 2. Engine level card cold storage (Huginn visibility + searchCold + reviveFromCold + undo) + disk round-trip
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
      cards: [
        {
          id: 10,
          nuid: 'ODIN-CPT-ARCH1-FE-SYD',
          title: 'Early Phlogiston Theory',
          sig: 'CPT',
          type: 'CPT',
          tags: ['chemistry'],
          content: 'Superseded combustion hypothesis stored for provenance.',
          fields: { status: 'provisional', source_doc: 'hist-1700' },
        },
        {
          id: 11,
          nuid: 'ODIN-CPT-SEC1-FE-SYD',
          title: 'Secret Alchemical Formula',
          sig: 'CPT',
          type: 'CPT',
          tags: ['secret'],
          content: 'Hidden recipe.',
          fields: { status: 'provisional', source_doc: 'secret-doc' },
          fieldMeta: {
            source_doc: { visibility: 'hidden' },
          },
          boundary: {
            state: 'sealed',
            epistemicPermMilli: 0,
            causalPermMilli: 0,
            kineticPermMilli: 0,
            physicalPermMilli: 0,
            clearance: 'author-only',
          },
        },
      ],
    },
  });
  const engine = createEngine({ store });
  const batchId = 'cold-batch-1';
  const moved = engine.commands.card.moveToCold({
    actor: 'creator:syd',
    nuid: 'ODIN-CPT-ARCH1-FE-SYD',
    reason: 'Superseded by oxygen theory',
    batchId,
  });
  assert.equal(moved?.fields.status, 'cold');
  assert.equal(engine.queries.card.list({ observer: 'creator:syd', role: 'creator' }).some((c) => c.nuid === 'ODIN-CPT-ARCH1-FE-SYD'), false);
  assert.equal(engine.queries.card.list({ observer: 'creator:syd', role: 'creator', includeCold: true }).some((c) => c.nuid === 'ODIN-CPT-ARCH1-FE-SYD'), true);
  assert.equal(engine.queries.card.search({ observer: 'creator:syd', role: 'creator', query: 'Phlogiston' }).length, 0);

  const coldSearch = engine.queries.card.searchCold({ observer: 'creator:syd', role: 'creator', query: 'Phlogiston' });
  assert.equal(coldSearch.length, 1);
  assert.equal(coldSearch[0].coldReason, 'Superseded by oxygen theory');

  // Secret sealed card moved to cold must NOT leak to non-creator player in searchCold!
  engine.commands.card.moveToCold({ actor: 'creator:syd', nuid: 'ODIN-CPT-SEC1-FE-SYD', reason: 'sealed archive' });
  const playerCold = engine.queries.card.searchCold({ observer: 'player:alice', role: 'player', query: '' });
  assert.equal(playerCold.some((h) => h.nuid === 'ODIN-CPT-SEC1-FE-SYD'), false);

  // Vault save/reload preserves cold cards without data loss
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-cold-store-'));
  try {
    const vaultPath = path.join(tmpDir, 'vault.json');
    saveWorldVaultToDisk(vaultPath, engine.store.getWorld('default'));
    const reloaded = loadWorldVaultFromDisk(vaultPath);
    assert.ok(reloaded);
    assert.equal(filterColdCards(reloaded.cards).length, 2);

    // Undo restores active card cleanly
    const undo = engine.commands.change.undo({ actor: 'creator:syd', targetId: batchId, cascade: true });
    assert.equal(undo.ok, true);
    assert.equal(engine.queries.card.list({ observer: 'creator:syd', role: 'creator' }).some((c) => c.nuid === 'ODIN-CPT-ARCH1-FE-SYD'), true);

    // LoreDatabase helpers
    const dbPath = path.join(tmpDir, 'local_database.json');
    const journalPath = path.join(tmpDir, 'local_database.journal.json');
    const db = new LoreDatabase('cold-db', { dbPath, journalPath });
    const e1 = db.createEntry({ title: 'Old Spec', type: 'concept', content: 'Superseded draft spec.' });
    assert.ok(db.moveEntryToCold(e1.id, 'Superseded draft'));
    assert.equal(db.listColdEntries('Old Spec').length, 1);
    assert.ok(db.reviveEntryFromCold(e1.id, 'provisional'));
    assert.equal(db.listColdEntries('Old Spec').length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
