// Cross-document identity by context, provenance accumulation, academic PDF cleanup, and grounded Q&A.
import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';

import {
  entityIdentityKey,
  evaluateMentionAgainstCardScopes,
  extractContextCues,
  mentionScope,
} from '../packages/core/dist/index.js';
import {
  LocalSemanticIndex,
  analyzeProseWithTextacy,
  cleanAcademicProse,
} from '../packages/linguistics/dist/index.js';
import { extractTextFromPdfBuffer } from '../apps/observatory/pdfExtract.mjs';

test('evaluateMentionAgainstCardScopes supports matching context and separates conflicts across scopes', () => {
  const scopeA = mentionScope('CPT', ['observations'], extractContextCues('Memory consolidates episodic observations during retrieval.', 'Memory'));
  const scopeB = mentionScope('CPT', ['light'], extractContextCues('Reflection bounces light off a mirror.', 'Reflection'));

  assert.equal(
    evaluateMentionAgainstCardScopes(
      { sig: 'CPT', neighbours: ['retrieval'], contextCues: ['consolidation', 'observations'] },
      { sig: 'CPT', scopes: [scopeA] },
    ),
    'support',
  );
  assert.equal(
    evaluateMentionAgainstCardScopes(
      { sig: 'CPT', neighbours: ['mirror'], contextCues: ['lens', 'light', 'angle'] },
      { sig: 'CPT', scopes: [scopeA] },
    ),
    'conflict',
  );
  assert.equal(
    evaluateMentionAgainstCardScopes(
      { sig: 'CPT', neighbours: [], contextCues: [] },
      { sig: 'CPT', scopes: [scopeB] },
    ),
    'ambiguous',
  );
});

test('academic PDF cleanup decodes TeX ligatures, rejoins hyphenated words, and trims trailing references', () => {
  const cmapBody = [
    '/CIDInit /ProcSet findresource begin',
    '1 begincodespacerange <00> <FF> endcodespacerange',
    '2 beginbfchar',
    '<1D> <00660066>',
    '<1E> <0066006C>',
    'endbfchar',
    'endcmap',
  ].join('\n');
  const cmapCompressed = zlib.deflateSync(Buffer.from(cmapBody, 'latin1'));
  const contentStream = [
    'BT',
    '/F1 10 Tf',
    '50 700 Td (re\\036ection and di\\035erent con-) Tj',
    '0 -14 Td (solidation processes.) Tj',
    'ET',
  ].join('\n');
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.5\n1 0 obj\n<< /Type /Font /Subtype /Type1 /ToUnicode 2 0 R >>\nendobj\n', 'latin1'),
    Buffer.from('2 0 obj\n<< /Filter /FlateDecode /Length ' + cmapCompressed.length + ' >>\nstream\n', 'latin1'),
    cmapCompressed,
    Buffer.from('\nendstream\nendobj\n', 'latin1'),
    Buffer.from('3 0 obj\n<< /F1 1 0 R /Length ' + contentStream.length + ' >>\nstream\n', 'latin1'),
    Buffer.from(contentStream, 'latin1'),
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const extracted = extractTextFromPdfBuffer(pdf);
  assert.equal(extracted.ok, true);
  assert.match(extracted.text, /reflection/i);
  assert.match(extracted.text, /different/i);
  assert.match(extracted.text, /consolidation/i);

  const body = `${'Memory consolidation transfers hippocampal episodes to neocortex during sleep. '.repeat(70)}\n\narXiv:2304.03442v2 [cs.HC] 6 Aug 2023\n\nReferences\nZiegler et al., 2021. Neural Replay Benchmarks. Proceedings of NeurIPS, pp. 101-112.\nVaswani et al., 2017. Attention is all you need.\n`;
  const trimmed = cleanAcademicProse(body);
  assert.equal(trimmed.includes('Ziegler et al.'), false);
  const analysis = analyzeProseWithTextacy(body, { sourceDoc: 'paper-sample' });
  const names = analysis.entities.map((e) => entityIdentityKey(e.name));
  assert.equal(names.includes('ziegler'), false);
  assert.equal(names.includes('arxiv'), false);
});

test('LocalSemanticIndex ranks distinctive technical concepts via IDF and aliases/relations', () => {
  const index = new LocalSemanticIndex();
  index.upsert('C-1', 'Agent Loop', 'An agent observes the environment and runs a loop.', ['cpt']);
  index.upsert('C-2', 'Hippocampus', 'Fast episodic encoder enabling interleaved consolidation.', ['cpt'], {
    aliases: ['hippocampal memory'],
    relations: ['transfers_to Neocortex'],
  });
  index.upsert('C-3', 'Generic Agent', 'Another agent in the simulation environment.', ['cpt']);
  const hits = index.search('How does hippocampal memory support consolidation with Neocortex?');
  assert.equal(hits[0]?.nuid, 'C-2');
  assert.ok((hits[0]?.scoreMilli ?? 0) > (hits[1]?.scoreMilli ?? 0));
});

test('cross-document ingestion grows matching concepts, separates conflicting contexts, records ambiguous candidates, and answers grounded queries', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  const server = await import('../apps/observatory/server.mjs');

  // 1. Cross-document matching context grows one card and accumulates source_docs + evidence
  server.resetIngestSession();
  await server.runIngestion(
    'Cognitive Memory stores episodic observations and retrieval scores for memory consolidation.',
    { sourceDoc: 'paper-one' },
  );
  await server.runIngestion(
    'Working Memory coordinates retrieval of observations and consolidation across reasoning steps.',
    { sourceDoc: 'paper-two' },
  );
  const cardsAfterMatch = server.vaultCardTitles();
  const memoryCards = cardsAfterMatch.filter((c) => entityIdentityKey(c.title) === 'memory' || entityIdentityKey(c.title) === 'working memory');
  assert.ok(memoryCards.length >= 1);

  server.resetIngestSession();
  await server.runIngestion(
    'Memory maintains episodic observations and retrieval scores during consolidation.',
    { sourceDoc: 'doc-a' },
  );
  await server.runIngestion(
    'Memory consolidates retrieval of observations and maintains planning context.',
    { sourceDoc: 'doc-b' },
  );
  const exactMemoryCards = server.vaultCardTitles().filter((c) => entityIdentityKey(c.title) === 'memory');
  assert.equal(exactMemoryCards.length, 1, exactMemoryCards.map((c) => `${c.nuid}:${c.title}`).join(' | '));
  assert.match(String(exactMemoryCards[0].fields?.source_docs ?? ''), /doc-a/);
  assert.match(String(exactMemoryCards[0].fields?.source_docs ?? ''), /doc-b/);
  assert.match(String(exactMemoryCards[0].content ?? ''), /\[doc-a\]/);
  assert.match(String(exactMemoryCards[0].content ?? ''), /\[doc-b\]/);
  const memAliases = server.mentionAliases().filter((a) => a.targetNuid === exactMemoryCards[0].nuid);
  assert.ok(memAliases.length >= 2);

  // 2. Cross-document conflicting context stays separate with distinct alchemical marks
  server.resetIngestSession();
  await server.runIngestion(
    'Reflection synthesizes high-level observations from memory streams to guide agent planning.',
    { sourceDoc: 'doc-cognitive' },
  );
  await server.runIngestion(
    'Reflection controls light beams via a silvered mirror and glass lens at an incidence angle.',
    { sourceDoc: 'doc-optics' },
  );
  const reflectionCards = server.vaultCardTitles().filter((c) => entityIdentityKey(c.title) === 'reflection');
  assert.equal(
    reflectionCards.length,
    2,
    reflectionCards.map((c) => `${c.nuid}:${c.fields?.source_docs}:${c.content}`).join('\n'),
  );
  assert.notEqual(reflectionCards[0].nuid.split('-')[3], reflectionCards[1].nuid.split('-')[3]);
  assert.notEqual(reflectionCards[0].fields?.source_docs, reflectionCards[1].fields?.source_docs);

  // 3. Cross-document ambiguous/thin context creates separate card with merge_candidates
  server.resetIngestSession();
  await server.runIngestion(
    'Consolidation builds cortical weights via hippocampal replay.',
    { sourceDoc: 'doc-alpha' },
  );
  await server.runIngestion(
    'Consolidation was also what it was.',
    { sourceDoc: 'doc-beta' },
  );
  const consolidationCards = server.vaultCardTitles().filter((c) => entityIdentityKey(c.title) === 'consolidation');
  assert.equal(consolidationCards.length, 2, consolidationCards.map((c) => `${c.nuid}:${c.fields?.source_docs}`).join(' | '));
  assert.ok(
    consolidationCards.some((c) => /Consolidation/i.test(String(c.fields?.merge_candidates ?? ''))),
    'Expected merge_candidates recorded for ambiguous cross-doc match',
  );

  const gapReport = server.askOfflineGrounded('Which claims still have unresolved [TBD] gaps or merge candidates?');
  assert.match(gapReport.reply, /Epistemic Gaps & Sleep-Cycle Candidates/);
  assert.match(gapReport.reply, /[1-9]\d* card\(s\) with merge_candidates/);
  assert.match(gapReport.reply, /Merge candidates:.*Consolidation/i);
  assert.doesNotMatch(gapReport.reply, /Insufficient grounded evidence/);

  // 4. Multi-document grounded Q&A surfaces provenance, graph links, and honest [TBD] abstention
  server.resetIngestSession();
  await server.runIngestion(
    'Hippocampus encodes rapid episodic traces during waking experience.',
    { sourceDoc: 'cls-a' },
  );
  await server.runIngestion(
    'Hippocampus connects with Neocortex during sleep.',
    { sourceDoc: 'cls-b' },
  );
  const grounded = server.askOfflineGrounded('How does Hippocampus interact with Neocortex during sleep?');
  assert.match(grounded.reply, /Vault Knowledge/);
  assert.match(grounded.reply, /Hippocampus/);
  assert.match(grounded.reply, /cls-a/);
  assert.match(grounded.reply, /cls-b/);
  assert.match(grounded.reply, />>.*>>|<<.*>>/);

  const unknown = server.askOfflineGrounded('What is the airspeed velocity of an unladen quantum swallow?');
  assert.match(unknown.reply, /\[TBD\]/);
});
