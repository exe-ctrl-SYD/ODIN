// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/mcp-retrieval-upgrades.test.mjs | @lang: javascript | @theory: Phase M1 Packet Envelope & Retrieval Exit Gate
// @intent: Verify shared @RUNE_CONTEXT 1 @PACKET_META/@PACKET_PAYLOAD round-trip, hard whole-block maxTokens + chars <= maxTokens*4 budget at 64/150/1200, passage-only retrieval + blob fallback, confirmed no-question focal-card rule, tokensIn/tokensOut accounting, dual-locale replay hash parity, and zero canon writes.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  LORE_CONTEXT_VERSION,
  parseRuneContext,
  serializeRuneContext,
} from '../packages/core/dist/index.js';
import { computeExtendedWorkspaceContentHash } from '../packages/core-store-json/dist/index.js';
import { estimateTokenCount } from '../packages/linguistics/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer, splitMarkdownByHeadings } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function callTool(mcp, name, args, id = 1) {
  const res = await mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  return res.result;
}

test('M1.1 parseRuneContext round-trips @PACKET_META/@PACKET_PAYLOAD, preserves legacy, and rejects invalid meta', () => {
  const doc = {
    version: LORE_CONTEXT_VERSION,
    packetMeta: {
      packetType: 'context',
      deliveryMode: 'full',
      epistemicAuthority: 'canon',
      canonMutationAllowed: false,
      contextRevision: 3,
      contentHash: '0123456789abcdef',
      producer: 'odin_muninn',
      sourceIds: ['P-2', 'P-1'],
      boundaryState: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      tokensIn: 5,
      tokensOut: 120,
      estimatedTokens: 120,
      maxTokens: 1200,
      truncated: false,
    },
    packetPayload: {
      passages: [{ passageId: 'P-1', sourceStart: 0, sourceTitle: 'Spec', text: 'Alpha beta.' }],
      query: 'alpha',
    },
    nodes: [
      { id: 'N-1', type: 'Entity', label: 'Pump', canonicalFacts: { status: 'open' }, tags: ['asset'], utilities: {} },
    ],
    edges: [],
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
  };

  const serialized = serializeRuneContext(doc, { header: '@RUNE_CONTEXT' });
  const parsed = parseRuneContext(serialized);
  assert.equal(parsed.valid, true, JSON.stringify(parsed.diagnostics));
  assert.equal(parsed.diagnostics.length, 0);
  const reserialized = serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' });
  assert.equal(reserialized, serialized, 'Re-serialization must be byte-identical');

  // Legacy packet without @PACKET_META/@PACKET_PAYLOAD remains valid
  const legacyText = '@RUNE_CONTEXT 1\n@NODE {"canonicalFacts":{},"id":"N-1","label":"Pump","tags":[],"type":"Asset","utilities":{}}';
  const legacyParsed = parseRuneContext(legacyText);
  assert.equal(legacyParsed.valid, true);
  assert.equal(legacyParsed.document.packetMeta, undefined);
  assert.equal(legacyParsed.document.packetPayload, undefined);

  // Reject canonMutationAllowed: true
  const badMeta = serialized.replace('"canonMutationAllowed":false', '"canonMutationAllowed":true');
  const badParsed = parseRuneContext(badMeta);
  assert.equal(badParsed.valid, false);
  assert.ok(badParsed.diagnostics.some((d) => d.code === 'INVALID_PACKET_META'));

  // Reject duplicate @PACKET_META
  const metaLine = serialized.split('\n').find((l) => l.startsWith('@PACKET_META '));
  const dupParsed = parseRuneContext(`${serialized}\n${metaLine}`);
  assert.equal(dupParsed.valid, false);
  assert.ok(dupParsed.diagnostics.some((d) => d.code === 'DUPLICATE_BLOCK'));

  // Reject delta without fromRevision/toRevision
  const badDelta = serialized.replace('"deliveryMode":"full"', '"deliveryMode":"delta"');
  const badDeltaParsed = parseRuneContext(badDelta);
  assert.equal(badDeltaParsed.valid, false);
  assert.ok(badDeltaParsed.diagnostics.some((d) => d.code === 'INVALID_PACKET_META'));
});

test('M1.2-M1.4 hard budget (64/150/1200), passage-only rule, focal-card rule, verbatim tables, blob fallback, and zero canon writes', async () => {
  const dir = makeTempDir('odin-m1-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);

  const mdTable = [
    '# East Station Intake Reference',
    '',
    '| Component | Pressure | Status |',
    '| --- | --- | --- |',
    '| Valve-A | 42 psi | verified |',
    '| Valve-B | 38 psi | standby |',
    '',
    '- Outer checklist item',
    '  - Nested gauge calibration check',
    '  - Nested bypass line check',
    '',
    'Additional calibration notes confirm nominal intake alignment across shifts. '.repeat(22) + 'FINAL_SENTINEL_MARKER',
  ].join('\n');

  try {
    const engine = session.getEngine();
    // 1. Non-passage entity card with >40 chars (must NOT enter passages[])
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-PUMP',
        title: 'Backup Pump',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        content: 'Backup Pump is a detailed non-passage entity description exceeding forty characters about east station intake Valve-A pressure.',
      },
    });
    // 2. Real passage card (inline verbatim markdown table + >1600 chars)
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-TABLE',
        title: 'Intake Reference',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage', 'yggdrasil-ingested'],
        fields: { source_title: 'station-spec.md', source_start: 0, source_span: [0, mdTable.length] },
        content: mdTable,
      },
    });
    // 3. Blob-backed passage card (spilled via real CardBodyBlobStore on persistVault(), then content cleared in memory)
    const blobText =
      'Blob-backed east station turbine maintenance log entry referencing Valve-A seal check. ' +
      'Recorded telemetry remains within nominal pressure envelope. '.repeat(8) +
      'BLOB_SENTINEL_OK';
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-BLOB',
        title: 'Turbine Log',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage', 'yggdrasil-ingested'],
        fields: { source_title: 'turbine-log.md', source_start: 120, source_span: [120, 120 + blobText.length] },
        content: blobText,
      },
    });
    // Link entity to passage to verify zero dangling edges under tight budgets
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: {
        id: 'L-1',
        sourceNuid: 'ENT-PUMP',
        targetNuid: 'PSG-TABLE',
        relationshipType: 'documented_in',
        direction: 'forward',
        axis: 'epistemic',
      },
    });
    session.persistVault();
    const blobCardInMem = session.findVisibleCardByRef('PSG-BLOB', 'creator:tester', 'creator');
    assert.ok(blobCardInMem);
    blobCardInMem.content = '';

    const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    // A. Query retrieval: strict passage-only + verbatim table > 1600 chars (no 1600-char clip!)
    const hit1200 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'Intake Reference Valve-A',
      maxTokens: 1200,
    }, 1);
    const sc1200 = hit1200.structuredContent;
    const text1200 = hit1200.content[0].text;
    assert.equal(sc1200.ok, true);
    assert.ok(sc1200.passages.every((p) => p.passageId.startsWith('PSG-')), 'Must never include ENT-PUMP in passages[]');
    assert.equal(sc1200.passages.some((p) => p.passageId === 'ENT-PUMP'), false);
    const tablePassage = sc1200.passages.find((p) => p.passageId === 'PSG-TABLE');
    assert.ok(tablePassage, 'PSG-TABLE must be returned');
    assert.equal(tablePassage.text, mdTable, 'Markdown table & nested lists must be verbatim byte-for-byte');
    assert.equal(tablePassage.sourceTitle, 'station-spec.md');
    assert.equal(tablePassage.sourceStart, 0);
    assert.ok(tablePassage.text.includes('FINAL_SENTINEL_MARKER'), 'Must not clip unconditionally at 1600 chars');
    assert.equal(sc1200.estimatedTokens, sc1200.tokensOut);
    assert.ok(sc1200.tokensOut <= 1200);
    assert.ok(text1200.length <= 1200 * 4);
    const p1200 = parseRuneContext(text1200);
    assert.equal(p1200.valid, true, JSON.stringify(p1200.diagnostics));
    assert.equal(serializeRuneContext(p1200.document, { header: '@RUNE_CONTEXT' }), text1200);
    assert.equal(sc1200.packetMeta.canonMutationAllowed, false);

    // B. Confirmed no-question focal-card rule:
    //    Non-passage focal entity -> appears in nodes[] ONLY, passages[] is []
    const entityFocal = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'Backup Pump',
      maxTokens: 1200,
    }, 2);
    const scEnt = entityFocal.structuredContent;
    assert.equal(scEnt.ok, true);
    assert.deepEqual(scEnt.passages, []);
    assert.deepEqual(scEnt.passageNuids, []);
    assert.ok(scEnt.nodes.some((n) => n.id === 'ENT-PUMP'));
    const pEnt = parseRuneContext(entityFocal.content[0].text);
    assert.equal(pEnt.valid, true);
    assert.equal(serializeRuneContext(pEnt.document, { header: '@RUNE_CONTEXT' }), entityFocal.content[0].text);

    //    Passage focal card -> emitted in passages[]
    const passageFocal = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'PSG-TABLE',
      maxTokens: 1200,
    }, 3);
    assert.equal(passageFocal.structuredContent.passages.length, 1);
    assert.equal(passageFocal.structuredContent.passages[0].passageId, 'PSG-TABLE');

    //    Blob-backed passage (empty card.content, body in odin-card-bodies.blobs.jsonl) -> retrieved verbatim
    const blobFocal = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'PSG-BLOB',
      maxTokens: 1200,
    }, 4);
    assert.equal(blobFocal.structuredContent.passages.length, 1);
    assert.equal(blobFocal.structuredContent.passages[0].passageId, 'PSG-BLOB');
    assert.equal(blobFocal.structuredContent.passages[0].text, blobText);
    assert.equal(blobFocal.structuredContent.passages[0].sourceStart, 120);

    // C. Tight budgets: maxTokens = 64, 150, 1200
    for (const budget of [64, 150, 1200]) {
      const res = await callTool(mcp, 'odin_muninn', {
        action: 'context',
        query: 'Valve-A pressure east station',
        maxTokens: budget,
      }, 10 + budget);
      const txt = res.content[0].text;
      const sc = res.structuredContent;
      assert.ok(sc.tokensOut <= budget, `budget=${budget}: tokensOut=${sc.tokensOut}`);
      assert.ok(estimateTokenCount(txt) <= budget, `budget=${budget}: measured tokens exceeded`);
      assert.ok(txt.length <= budget * 4, `budget=${budget}: chars=${txt.length} > ${budget * 4}`);
      assert.equal(sc.estimatedTokens, sc.tokensOut);
      const parsed = parseRuneContext(txt);
      assert.equal(parsed.valid, true, `budget=${budget}: ${JSON.stringify(parsed.diagnostics)}`);
      assert.equal(
        serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }),
        txt,
        `budget=${budget}: re-serialization must be byte-identical`,
      );
    }

    // D. tokensIn ignores numeric flags (maxTokens) and appears on empty-match return too
    const miss64 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'nonexistent_quantum_flux_token',
      maxTokens: 64,
    }, 40);
    const miss4000 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'nonexistent_quantum_flux_token',
      maxTokens: 4000,
    }, 41);
    assert.equal(miss64.structuredContent.matchCount, 0);
    assert.equal(miss4000.structuredContent.matchCount, 0);
    assert.equal(miss64.structuredContent.tokensIn, miss4000.structuredContent.tokensIn);
    assert.equal(miss64.structuredContent.tokensIn, estimateTokenCount('nonexistent_quantum_flux_token'));
    assert.equal(miss64.structuredContent.estimatedTokens, miss64.structuredContent.tokensOut);
    assert.ok(miss64.structuredContent.tokensOut <= 64);
    assert.ok(miss64.content[0].text.length <= 64 * 4);
    assert.equal(parseRuneContext(miss64.content[0].text).valid, true);
    assert.equal(parseRuneContext(miss4000.content[0].text).valid, true);

    // E. Zero canon writes across all read/context calls
    const hashAfter = computeExtendedWorkspaceContentHash(dir).hash;
    assert.equal(hashAfter, hashBefore, 'odin_muninn context must never mutate canon or workspace files');
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M1.5 dual-locale replay hash parity (LC_ALL=C vs LC_ALL=tr_TR.UTF-8) and blob fallback', () => {
  const childScript = `
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href)};
    import { parseRuneContext } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-m1-loc-'));
    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-I',
          title: 'Beacon I',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'beacon.md', source_start: 0 },
          content: 'Beacon I recorded valve state open.',
        },
      });
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-i',
          title: 'Beacon i',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'beacon.md', source_start: 40 },
          content: 'Beacon i recorded valve state locked.',
        },
      });
      const res = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_muninn', arguments: { action: 'context', query: 'Beacon valve', maxTokens: 1200 } },
      });
      const txt = res.result.content[0].text;
      const sc = res.result.structuredContent;
      const parsed = parseRuneContext(txt);
      if (!parsed.valid) throw new Error(JSON.stringify(parsed.diagnostics));
      process.stdout.write(JSON.stringify({ contentHash: sc.packetMeta.contentHash, tokensIn: sc.tokensIn, tokensOut: sc.tokensOut, text: txt }));
    } finally {
      session.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  `;

  const envC = { ...process.env, LC_ALL: 'C', LANG: 'C' };
  delete envC.LANGUAGE;
  const envTr = { ...process.env, LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' };
  delete envTr.LANGUAGE;

  const outC = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
    env: envC,
    encoding: 'utf8',
  });
  const outTr = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
    env: envTr,
    encoding: 'utf8',
  });
  assert.equal(outC, outTr, 'Packet output and contentHash must be byte-identical across C and tr_TR.UTF-8');
});

test('M2.1 splitByHeadings: exact offsets, fence/table safety, ask ordering & per-source cap', async () => {
  const doc = [
    'Intro preamble about turbine operations.',
    '',
    '# Alpha Section',
    'I am Elena. Alpha section describes intake pressure.',
    '',
    '```markdown',
    '# Not a heading inside fence',
    '## Also not a heading',
    '```',
    '',
    '## Beta Table',
    '| Valve | Setting |',
    '| --- | --- |',
    '| V-1 | open |',
    '### Gamma Notes',
    'Gamma section confirms V-1 remained locked at 09:00.',
  ].join('\n');

  const chunks = splitMarkdownByHeadings(doc);
  assert.equal(chunks.length, 4, 'Must split preamble + 3 real headings, ignoring fenced # lines');
  assert.equal(chunks[0].heading, null);
  assert.equal(chunks[1].heading, 'Alpha Section');
  assert.equal(chunks[2].heading, 'Beta Table');
  assert.equal(chunks[3].heading, 'Gamma Notes');
  for (const ch of chunks) {
    assert.equal(doc.slice(ch.sourceStart, ch.sourceEnd), ch.text, 'Offset slice must match chunk text verbatim');
    if (ch.heading) {
      assert.equal(doc.slice(ch.sourceStart, ch.sourceStart + 1), '#', 'Heading chunk sourceStart must point to #');
    }
  }
  assert.ok(chunks[1].text.includes('# Not a heading inside fence'), 'Fenced code block must stay intact');
  assert.ok(chunks[2].text.includes('| V-1 | open |'), 'Markdown table must stay intact');

  const dir = makeTempDir('odin-m21-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    // 1. Default ingest (splitByHeadings omitted) creates exactly 1 passage card
    const singleRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'SingleDoc',
      prose: '# One\nFirst sentence about valve calibration.\n## Two\nSecond sentence about valve pressure.',
    }, 1);
    assert.equal(singleRes.structuredContent.ok, true);
    assert.equal(singleRes.structuredContent.passageNuids.length, 1);

    // 2. Opt-in splitByHeadings: true creates 4 chunk cards sharing source_title with exact source_start
    const splitRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'SpecDoc',
      prose: doc,
      splitByHeadings: true,
    }, 2);
    assert.equal(splitRes.structuredContent.ok, true);
    assert.equal(splitRes.structuredContent.passageNuids.length, 4);
    const createdChunks = splitRes.structuredContent.passageNuids.map((id) =>
      session.findVisibleCardByRef(id, 'creator:tester', 'creator'),
    );
    for (let i = 0; i < createdChunks.length; i += 1) {
      const card = createdChunks[i];
      assert.ok(card);
      assert.equal(card.fields.source_title, 'SpecDoc');
      assert.equal(card.fields.source_start, chunks[i].sourceStart);
      assert.equal(card.fields.source_end, chunks[i].sourceEnd);
      assert.equal(card.fields.narrator, undefined, 'No narrator fields on canon cards');
      assert.equal(card.fields.bound_narrator, undefined, 'No narrator fields on canon cards');
    }

    // 3. Narrator binding stays per-document (SpecDoc bound to Elena)
    const nStore = session.getNarratorReadingStore?.();
    assert.ok(nStore);
    const active = nStore.getActive('SpecDoc');
    assert.equal(active?.boundName, 'Elena');

    // 4. Per-source cap: ingest a 6-heading doc + a short competing doc; short doc must not be starved
    const manyHeadings = Array.from({ length: 6 }, (_, i) => `# H${i + 1}\nZetaSignal valve telemetry record ${i + 1}.`).join('\n');
    await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'ManyDoc',
      prose: manyHeadings,
      splitByHeadings: true,
    }, 3);
    const shortRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'ShortDoc',
      prose: 'ZetaSignal valve telemetry concise summary.',
    }, 4);
    const shortNuid = shortRes.structuredContent.passageNuid;

    const ctxRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'ZetaSignal valve telemetry',
      maxTokens: 1600,
    }, 5);
    const returned = ctxRes.structuredContent.passages;
    const manyCount = returned.filter((p) => p.sourceTitle === 'ManyDoc').length;
    assert.ok(manyCount <= 2, `ManyDoc must be capped at <= 2 slots, got ${manyCount}`);
    assert.ok(returned.some((p) => p.passageId === shortNuid), 'ShortDoc must not be starved by ManyDoc');

    // 5. odin_huginn ask preserves document order (storyOrder follows source_start even when NUID order is inverted)
    const ordRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'OrderDoc',
      prose: [
        '# Part One',
        'Victor locked gate one at 09:00.',
        '## Part Two',
        'Clara locked gate two at 10:00.',
      ].join('\n'),
      splitByHeadings: true,
    }, 6);
    const askRes = await callTool(mcp, 'odin_huginn', {
      action: 'ask',
      query: 'Who locked gate one?',
    }, 7);
    assert.equal(askRes.structuredContent.ok, true);
    assert.equal(askRes.structuredContent.verdict, 'STATED');
    const firstMatch = askRes.structuredContent.receipt.matchedClaims[0];
    assert.ok(firstMatch, 'Expected matched claim for gate one');
    assert.equal(firstMatch.passageId, ordRes.structuredContent.passageNuids[0]);
    const askTwo = await callTool(mcp, 'odin_huginn', {
      action: 'ask',
      query: 'Who locked gate two?',
    }, 8);
    const secondMatch = askTwo.structuredContent.receipt.matchedClaims[0];
    assert.ok(secondMatch, 'Expected matched claim for gate two');
    assert.equal(secondMatch.passageId, ordRes.structuredContent.passageNuids[1]);
    assert.ok(
      firstMatch.storyOrder < secondMatch.storyOrder,
      `storyOrder must follow source_start (${firstMatch.storyOrder} < ${secondMatch.storyOrder})`,
    );
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M2.2-M2.3 typed Context/Reasoning/Gap packets, schema guards, A/B gap hook, Heimdall sealed-first mask & novelty-braked zoom', async () => {
  // Strict schema rejection tests
  const badAuthText = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"boundaryState":"open","canonMutationAllowed":false,"causalPermMilli":1000,"contentHash":"0123456789abcdef","contextRevision":1,"deliveryMode":"full","epistemicAuthority":"canon","epistemicPermMilli":1000,"estimatedTokens":10,"maxTokens":1200,"packetType":"reasoning","producer":"odin_muninn","sourceIds":[],"tokensIn":2,"tokensOut":10,"truncated":false}',
    '@PACKET_PAYLOAD {"answer":null,"attributedSpeaker":null,"claims":[],"contradictions":[],"decidingRule":"r","gapCount":0,"gapRef":null,"narratorBindings":[],"query":"q","receiptHash":"abcd","verdict":"NOT STATED","verdicts":[]}',
  ].join('\n');
  assert.equal(parseRuneContext(badAuthText).valid, false, 'Mismatched epistemicAuthority for reasoning must fail');

  const badGapText = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"boundaryState":"open","canonMutationAllowed":false,"causalPermMilli":1000,"contentHash":"0123456789abcdef","contextRevision":1,"deliveryMode":"full","epistemicAuthority":"absence_map","epistemicPermMilli":1000,"estimatedTokens":10,"maxTokens":1200,"packetType":"gap","producer":"odin_muninn","sourceIds":[],"tokensIn":2,"tokensOut":10,"truncated":false}',
    '@PACKET_PAYLOAD {"gaps":[]}',
  ].join('\n');
  assert.equal(parseRuneContext(badGapText).valid, false, 'Incomplete gap payload must fail schema validation');

  const dir = makeTempDir('odin-m22-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    // Public container + public passage + public TBD entity
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-PUBLIC',
        title: 'North Valve',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        fields: { pressure_psi: '[TBD:measure_pressure]', summary: 'Public intake valve assembly.' },
        content: 'North Valve has pressure [TBD:measure_pressure].',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-PUB',
        title: 'Public Log',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'public.md', source_start: 0 },
        content: 'North Valve was inspected on shift one.',
      },
    });
    // Sealed container + descendant secret passage/entity (must NEVER leak to player across Context/Reasoning/Gap)
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'BOX-SEALED',
        title: 'Vault Annex',
        sig: 'LOC',
        type: 'LOC',
        boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
        content: 'Top secret annex holding SEALED_CANARY_TOKEN.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-SECRET-CHILD',
        title: 'Annex Log',
        sig: 'SEC',
        type: 'SEC',
        parentPlaceNuid: 'BOX-SEALED',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'secret.md', source_start: 0, pressure_psi: '[TBD:SEALED_TBD_CANARY]' },
        content: 'SEALED_CANARY_TOKEN was logged inside the annex.',
      },
    });
    session.persistVault();
    const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    // 1. Reasoning packet (separate Gap) vs embedded Gap (A/B hook)
    const rSep = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      packetType: 'reasoning',
      query: 'Who repaired the turbine?',
      asObserver: 'player:auditor',
      asRole: 'player',
      maxTokens: 1200,
    }, 1);
    const rEmb = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      packetType: 'reasoning',
      embedGapsInReasoning: true,
      query: 'Who repaired the turbine?',
      asObserver: 'player:auditor',
      asRole: 'player',
      maxTokens: 1200,
    }, 2);
    const gapPkt = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      packetType: 'gap',
      query: 'Who repaired the turbine?',
      asObserver: 'player:auditor',
      asRole: 'player',
      maxTokens: 1200,
    }, 3);

    for (const [label, res] of [['reasoning-sep', rSep], ['reasoning-emb', rEmb], ['gap', gapPkt]]) {
      const txt = res.content[0].text;
      const sc = res.structuredContent;
      assert.equal(sc.ok, true, label);
      assert.ok(!txt.includes('SEALED_CANARY_TOKEN'), `${label} leaked sealed content`);
      assert.ok(!txt.includes('SEALED_TBD_CANARY'), `${label} leaked sealed TBD`);
      assert.ok(!txt.includes('PSG-SECRET-CHILD'), `${label} leaked sealed child ID`);
      assert.ok(!txt.includes('BOX-SEALED'), `${label} leaked sealed container ID`);
      const parsed = parseRuneContext(txt);
      assert.equal(parsed.valid, true, `${label}: ${JSON.stringify(parsed.diagnostics)}`);
      assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt, `${label} must round-trip byte-identically`);
      assert.equal(sc.packetMeta.canonMutationAllowed, false);
    }
    assert.equal(rSep.structuredContent.packetMeta.epistemicAuthority, 'derived_receipt');
    assert.equal(rSep.structuredContent.payload.embeddedGaps, undefined);
    assert.ok(Array.isArray(rEmb.structuredContent.payload.embeddedGaps));
    assert.ok(rEmb.structuredContent.tokensOut >= rSep.structuredContent.tokensOut, 'Embedded gaps carry extra tokens vs separate Gap');
    assert.equal(gapPkt.structuredContent.packetMeta.epistemicAuthority, 'absence_map');
    assert.ok(gapPkt.structuredContent.gapCount >= 1);
    assert.ok(gapPkt.structuredContent.nextProbes.length >= 1);

    // 2. Creator sees sealed passage in reasoning checkedPassageIds; player does not
    const rCreator = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      packetType: 'reasoning',
      query: 'Who repaired the turbine?',
      asObserver: 'creator:tester',
      asRole: 'creator',
      maxTokens: 1200,
    }, 4);
    assert.ok(rCreator.structuredContent.packetMeta.sourceIds.includes('PSG-SECRET-CHILD'));
    assert.ok(!rSep.structuredContent.packetMeta.sourceIds.includes('PSG-SECRET-CHILD'));

    // 3. Novelty-braked dynamic zoom: 1st call zoom:2 -> 2nd unchanged call cooled to zoom:1 -> after update back to zoom:2
    const z1 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-PUBLIC',
      maxTokens: 1200,
    }, 5);
    const z1Node = z1.structuredContent.nodes.find((n) => n.id === 'ENT-PUBLIC');
    assert.equal(z1Node.zoom, 2, 'First view of focal node must be zoom:2');
    assert.ok(z1Node.kinetics.salienceMilli >= 700);

    const z2 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-PUBLIC',
      maxTokens: 1200,
    }, 6);
    const z2Node = z2.structuredContent.nodes.find((n) => n.id === 'ENT-PUBLIC');
    assert.equal(z2Node.zoom, 1, 'Unchanged repeated focal node must cool to zoom:1 via novelty brake');

    // Zero canon mutation across all read/reasoning/gap/context calls before our explicit update
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore, 'M2 reads must never mutate canon');

    // Mutate focal card -> novelty brake lifts and zoom returns to 2
    engine.commands.card.update({
      actor: 'creator:tester',
      nuid: 'ENT-PUBLIC',
      patch: { content: 'North Valve pressure verified at 42 psi after seal replacement.' },
    });
    const z3 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-PUBLIC',
      maxTokens: 1200,
    }, 7);
    const z3Node = z3.structuredContent.nodes.find((n) => n.id === 'ENT-PUBLIC');
    assert.equal(z3Node.zoom, 2, 'Updated focal node must return to zoom:2');
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M2 dual-locale replay parity (LC_ALL=C vs LC_ALL=tr_TR.UTF-8) for Reasoning and Gap packets', () => {
  const childScript = `
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href)};
    import { parseRuneContext } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-m2-loc-'));
    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-I',
          title: 'Beacon I',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'beacon.md', source_start: 0 },
          content: 'Beacon I locked the gate at 09:00.',
        },
      });
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-i',
          title: 'Beacon i',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'beacon.md', source_start: 40 },
          content: 'Beacon i opened the gate at 09:00.',
        },
      });
      const r = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_muninn', arguments: { action: 'context', packetType: 'reasoning', query: 'Who locked the gate?', maxTokens: 1200 } },
      });
      const g = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_muninn', arguments: { action: 'context', packetType: 'gap', query: 'Who locked the gate?', maxTokens: 1200 } },
      });
      if (!parseRuneContext(r.result.content[0].text).valid) throw new Error('invalid reasoning');
      if (!parseRuneContext(g.result.content[0].text).valid) throw new Error('invalid gap');
      process.stdout.write(JSON.stringify({ r: r.result.content[0].text, g: g.result.content[0].text }));
    } finally {
      session.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  `;
  const envC = { ...process.env, LC_ALL: 'C', LANG: 'C' };
  delete envC.LANGUAGE;
  const envTr = { ...process.env, LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' };
  delete envTr.LANGUAGE;
  const outC = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], { env: envC, encoding: 'utf8' });
  const outTr = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], { env: envTr, encoding: 'utf8' });
  assert.equal(outC, outTr, 'M2 Reasoning/Gap packets must be byte-identical across C and tr_TR.UTF-8');
});
