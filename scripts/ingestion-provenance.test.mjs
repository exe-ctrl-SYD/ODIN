// Whole-book ingestion: coverage, Unicode names, relation yield, fact provenance, and arena growth.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ARENA_GROWTH_CEILING,
  FactArena,
  FactArenaFullError,
  FactKind,
  FactStatus,
  TBD_SENTINEL,
  attachFactRevisionJournal,
  commitIngestedFacts,
  edgeIntroducedCardFields,
  foldEntityName,
  verifyJournalHashChain,
} from '../packages/core/dist/index.js';
import {
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  tagSentencePOS,
} from '../packages/linguistics/dist/index.js';

const fixturePath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../packages/linguistics/fixtures/monte-cristo-opening.txt',
);

// Measured on this fixture before the ingestion fixes (ASCII tokenizer, no copula/possessive pass):
// 76 sentences, 47 triples (62% of sentences), and accented names split
// ('Dantès' -> Dant + s, entities included 'Dant s' and 'Merc d s').
const BASELINE_SENTENCES = 76;
const BASELINE_TRIPLES = 47;

test('default chunked ingestion reads every chunk unless a cap is explicit', () => {
  const pad = 'The clerk copied the ledger into the archive beside the harbor. '.repeat(40);
  const chapters = [];
  for (let c = 0; c < 20; c += 1) {
    const lines = [];
    for (let i = 0; i < 4; i += 1) {
      const n = c * 4 + i;
      lines.push(`Captain Name${n} commanded Ship${n} in Port${n}.`);
    }
    chapters.push(`${lines.join(' ')} ${pad}`);
  }
  const book = chapters.join('\n\n');
  assert.ok(book.length > 40000);

  const full = analyzeLargeProseInChunks(book, { maxChunkChars: 2000, sourceDoc: 'coverage-book' });
  assert.ok(full.ingestion.chunksTotal > 12, `expected more than 12 chunks, got ${full.ingestion.chunksTotal}`);
  assert.equal(full.ingestion.chunksRead, full.ingestion.chunksTotal);
  assert.equal(full.ingestion.fullyRead, true);
  assert.equal(full.ingestion.coverage, 1);
  assert.equal(full.ingestion.explicitCaps.maxChunks, null);
  assert.equal(full.chunkCount, full.ingestion.chunksTotal);
  assert.ok(full.entities.length > 60, `entity cap must not silently stop at 60, kept ${full.entities.length}`);
  assert.ok(full.loreScriptContext.includes('full document'));

  const capped = analyzeLargeProseInChunks(book, { maxChunkChars: 2000, maxChunks: 3, maxEntities: 4 });
  assert.equal(capped.ingestion.fullyRead, false);
  assert.equal(capped.ingestion.chunksRead, 3);
  assert.equal(capped.ingestion.explicitCaps.maxChunks, 3);
  assert.equal(capped.ingestion.explicitCaps.maxEntities, 4);
  assert.equal(capped.entities.length, 4);
  assert.ok(capped.ingestion.entitiesBeforeCap > 4);
  assert.ok(capped.ingestion.coverage < 1);
  assert.ok(capped.sentenceCount < full.sentenceCount);
  assert.ok(capped.loreScriptContext.includes('CAPPED'));
});

test('Unicode names stay whole and accent or case variants fold to one entity', () => {
  const tokens = tagSentencePOS('Edmond Dantès loved Mercédès beside the Château.');
  assert.ok(tokens.some((t) => t.text === 'Dantès'), tokens.map((t) => t.text).join(' '));
  assert.ok(tokens.some((t) => t.text === 'Mercédès'), tokens.map((t) => t.text).join(' '));
  assert.ok(tokens.some((t) => t.text === 'Château'));
  assert.equal(tokens.some((t) => t.text === 'Dant'), false);

  const text = [
    'Dantès loved Mercédès.',
    'DANTES betrayed Dantes.',
    'Mercédès loved Dantès.',
  ].join(' ');
  const analysis = analyzeProseWithTextacy(text, { sourceDoc: 'names' });
  const dantes = analysis.entities.filter((e) => foldEntityName(e.name) === 'dantes');
  assert.equal(dantes.length, 1);
  assert.equal(dantes[0].name, 'Dantès');
  assert.ok(dantes[0].aliases.length >= 1);
  assert.ok(dantes[0].mergeCandidates.every((c) => c.reason === 'accent-or-case'));
  const mercedes = analysis.entities.filter((e) => foldEntityName(e.name) === 'mercedes');
  assert.equal(mercedes.length, 1);
  assert.equal(mercedes[0].name, 'Mercédès');

  const loved = analysis.svoTriples.find(
    (t) => foldEntityName(t.subject) === 'dantes' && t.predicate === 'loves' && foldEntityName(t.object) === 'mercedes',
  );
  assert.ok(loved, analysis.svoTriples.map((t) => `${t.subject} ${t.predicate} ${t.object}`).join(' | '));
  assert.equal(loved.subject, 'Dantès');
  assert.equal(loved.object, 'Mercédès');
});

test('prose relation yield on the Monte Cristo opening fixture beats the previous extractor', () => {
  const text = fs.readFileSync(fixturePath, 'utf8');
  const analysis = analyzeProseWithTextacy(text, { sourceDoc: 'monte-cristo-opening' });
  assert.equal(analysis.sentenceCount, BASELINE_SENTENCES);
  assert.ok(
    analysis.svoTriples.length > BASELINE_TRIPLES,
    `triples ${analysis.svoTriples.length} did not rise above the baseline ${BASELINE_TRIPLES}`,
  );
  const ratio = analysis.svoTriples.length / analysis.sentenceCount;
  const baselineRatio = BASELINE_TRIPLES / BASELINE_SENTENCES;
  assert.ok(ratio > baselineRatio);

  const names = analysis.entities.map((e) => e.name);
  assert.equal(names.includes('Dant s'), false);
  assert.equal(names.includes('Merc d s'), false);
  assert.ok(names.some((n) => n === 'Dantès' || n.includes('Dantès')));
  assert.ok(names.some((n) => n.includes('Mercédès')));

  const owns = analysis.svoTriples.some(
    (t) => foldEntityName(t.subject) === 'morrel' && /own/.test(t.predicate) && foldEntityName(t.object) === 'pharaon',
  );
  assert.equal(owns, true);
  const withSpan = analysis.svoTriples.filter((t) => t.spanStart >= 0 && t.spanEnd > t.spanStart);
  assert.ok(withSpan.length >= analysis.svoTriples.length * 0.9);
  assert.ok(analysis.svoTriples.every((t) => t.status === 'provisional' && t.confidence > 0));
});

test('ingested facts keep provenance and prior values in the hash-chained journal', () => {
  const arena = new FactArena({ initialCapacity: 64 });
  const { journal, worldId } = attachFactRevisionJournal(arena);
  const written = commitIngestedFacts(arena, [
    {
      entity: 'Dantès',
      key: 'profession',
      value: '[TBD]',
      confidenceMilli: 200,
      status: FactStatus.TBD,
      sourceDoc: 'monte-cristo-opening',
      spanStart: 12,
      spanEnd: 18,
    },
  ]);
  assert.equal(written, 1);
  const eid = arena.symbols.getEntityId('Dantès');
  const kid = arena.symbols.getKeyId('profession');
  const first = arena.getFact(eid, kid);
  assert.equal(first.kind, FactKind.TBD);
  assert.equal(arena.getFactValue(eid, kid), '[TBD]');
  assert.equal(arena.getNumericMilli(eid, kid), TBD_SENTINEL);
  assert.equal(first.status, FactStatus.TBD);
  assert.equal(first.confidenceMilli, 200);
  assert.equal(first.sourceDoc, 'monte-cristo-opening');
  assert.equal(first.spanStart, 12);
  assert.equal(first.spanEnd, 18);
  assert.equal(journal.list(worldId).length, 0);

  commitIngestedFacts(arena, [
    {
      entity: 'Dantès',
      key: 'profession',
      value: 'sailor',
      confidenceMilli: 860,
      status: FactStatus.PROVISIONAL,
      sourceDoc: 'monte-cristo-opening',
      spanStart: 40,
      spanEnd: 46,
    },
  ]);
  const current = arena.getFact(eid, kid);
  assert.equal(arena.getFactValue(eid, kid), 'sailor');
  assert.equal(current.status, FactStatus.PROVISIONAL);
  assert.equal(current.confidenceMilli, 860);
  assert.equal(current.spanStart, 40);
  assert.equal(arena.getNumericMilli(eid, kid), TBD_SENTINEL);

  const history = arena.readFactHistory(eid, kid);
  assert.equal(history.length, 1);
  assert.equal(history[0].kind, FactKind.TBD);
  assert.equal(history[0].valueLabel, '[TBD]');
  assert.equal(history[0].sourceDoc, 'monte-cristo-opening');
  assert.equal(history[0].spanStart, 12);

  const events = journal.list(worldId);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'fact.revise');
  assert.equal(events[0].payload.value, '[TBD]');
  assert.equal(events[0].payload.kind, 'tbd');
  assert.equal(events[0].payload.status, 'tbd');
  assert.equal(events[0].payload.sourceDoc, 'monte-cristo-opening');
  assert.equal(events[0].payload.spanStart, 12);
  assert.equal(events[0].payload.spanEnd, 18);
  const check = verifyJournalHashChain(events);
  assert.equal(check.valid, true);

  const mark = arena.checkpoint();
  commitIngestedFacts(arena, [
    {
      entity: 'Dantès',
      key: 'profession',
      value: 'captain',
      confidenceMilli: 500,
      status: FactStatus.DISPUTED,
      sourceDoc: 'monte-cristo-opening',
      spanStart: 80,
      spanEnd: 87,
    },
  ]);
  arena.rollback(mark);
  assert.equal(arena.getFactValue(eid, kid), 'sailor');
  assert.equal(arena.readFactHistory(eid, kid).length, 1);
});

test('an edge to an unknown name is a TBD card with a source span', () => {
  const source = '[[Edmond Dantès]] >>loves>> [[Mercédès]]';
  const fields = edgeIntroducedCardFields(source, 'Mercédès', { sourceDoc: 'chapter-1' });
  assert.equal(fields.status, 'tbd');
  assert.equal(fields.created_by, 'edge');
  assert.equal(fields.source_doc, 'chapter-1');
  const at = source.indexOf('[[Mercédès]]');
  assert.equal(fields.source_start, at);
  assert.equal(fields.source_end, at + '[[Mercédès]]'.length);
  assert.equal(fields.source_span, `${fields.source_start}:${fields.source_end}`);
});

test('the fact table grows past 262144 slots and throws when it cannot grow', () => {
  assert.ok(ARENA_GROWTH_CEILING > 262144);

  const tiny = new FactArena({ initialCapacity: 64, growthCeiling: 64 });
  const tinyKey = tiny.symbols.internKey('k');
  assert.throws(
    () => {
      for (let i = 0; i < 200; i += 1) {
        tiny.setSymbol(tiny.symbols.internEntity(`t${i}`), tinyKey, 'v');
      }
    },
    (err) => err instanceof FactArenaFullError,
  );

  const arena = new FactArena({ initialCapacity: 524288 });
  const key = arena.symbols.internKey('mentioned');
  const count = 262144 + 2048;
  for (let i = 0; i < count; i += 1) {
    arena.setSymbol(arena.symbols.internEntity(`n${i}`), key, '1');
  }
  assert.equal(arena.getTelemetry().activeCount, count);
  assert.ok(arena.getTelemetry().capacity >= 524288);
  const sample = arena.symbols.getEntityId('n262200');
  assert.equal(arena.getFactValue(sample, key), '1');
});
