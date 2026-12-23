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
  applyRuneContextDelta,
  parseRuneContext,
  serializeRuneContext,
} from '../packages/core/dist/index.js';
import {
  computeExtendedWorkspaceContentHash,
  loadProposalShadowSidecar,
} from '../packages/core-store-json/dist/index.js';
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

test('M3.1 Proposal two-way staging: 3-tier immune gate, shadowBlock quarantine, zero auto-commit & parser guards', async () => {
  // Strict parser rejects proposal with commitOpsCount !== 0
  const badPropText = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"boundaryState":"open","canonMutationAllowed":false,"causalPermMilli":0,"contentHash":"0123456789abcdef","contextRevision":1,"deliveryMode":"full","epistemicAuthority":"unverified_proposal","epistemicPermMilli":500,"estimatedTokens":10,"maxTokens":1200,"packetType":"proposal","producer":"agent:ext","sourceIds":[],"tokensIn":2,"tokensOut":10,"truncated":false}',
    '@PACKET_PAYLOAD {"candidates":[{"evidenceRefs":["P1"]}],"commitOpsCount":1,"origin":"agent:ext","parentEnvelopeDigest":"0123456789abcdef","riskFlags":[],"targetScope":"scope"}',
  ].join('\n');
  assert.equal(parseRuneContext(badPropText).valid, false, 'Proposal with commitOpsCount !== 0 must fail');

  const dir = makeTempDir('odin-m31-');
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
        nuid: 'ENT-VALVE',
        title: 'Main Valve',
        sig: 'FAC',
        type: 'FAC',
        fields: { rating: '[TBD:pressure_rating]' },
        content: 'Main Valve rating is [TBD:pressure_rating].',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-CLEAN',
        title: 'Clean Log',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'clean.md', source_start: 0 },
        content: 'Main Valve operated normally on Tuesday.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-C1',
        title: 'Log A',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'a.md', source_start: 0 },
        content: 'Beacon gate was locked at 09:00.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-C2',
        title: 'Log B',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'b.md', source_start: 0 },
        content: 'Beacon gate was not locked at 09:00.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-SEALED',
        title: 'Sealed Note',
        sig: 'SEC',
        type: 'SEC',
        boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
        tags: ['yggdrasil-passage'],
        content: 'SECRET_PROPOSAL_CANARY',
      },
    });
    session.persistVault();
    const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    // Emit valid Context envelope to get current parentEnvelopeDigest
    const ctx = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-VALVE',
      maxTokens: 1200,
    }, 1);
    const digest = ctx.structuredContent.packetMeta.contentHash;

    // Tier 1 hard rejects (BEFORE shadowBlock)
    const rejects = [
      { label: 'missing origin', args: { origin: '', parentEnvelopeDigest: digest, targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-CLEAN'] }] }, reason: 'missing_origin' },
      { label: 'spoofed origin', args: { origin: 'creator:odin', parentEnvelopeDigest: digest, targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-CLEAN'] }] }, reason: 'spoofed_origin_creator_odin' },
      { label: 'missing digest', args: { origin: 'agent:alpha', targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-CLEAN'] }] }, reason: 'missing_parent_envelope_digest' },
      { label: 'unknown digest', args: { origin: 'agent:alpha', parentEnvelopeDigest: 'deadbeefdeadbeef', targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-CLEAN'] }] }, reason: 'unknown_parent_envelope_digest' },
      { label: 'nonexistent ref', args: { origin: 'agent:alpha', parentEnvelopeDigest: digest, targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-NOPE'] }] }, reason: 'nonexistent_or_sealed_evidence_ref:PSG-NOPE' },
      { label: 'sealed ref for player', asRole: 'player', args: { origin: 'agent:alpha', parentEnvelopeDigest: digest, targetScope: 'ENT-VALVE', candidates: [{ evidenceRefs: ['PSG-SEALED'] }] }, reason: 'nonexistent_or_sealed_evidence_ref:PSG-SEALED' },
    ];
    for (let i = 0; i < rejects.length; i += 1) {
      const r = rejects[i];
      const res = await callTool(mcp, 'odin_muninn', {
        action: 'stage_proposal',
        proposal: r.args,
        ...(r.asRole ? { asRole: r.asRole, asObserver: 'player:ext' } : {}),
        maxTokens: 1200,
      }, 10 + i);
      assert.equal(res.structuredContent.ok, false, r.label);
      assert.equal(res.structuredContent.status, 'rejected', r.label);
      assert.equal(res.structuredContent.stagedInShadow, false, r.label);
      assert.equal(res.structuredContent.commitOpsCount, 0, r.label);
      assert.ok(res.structuredContent.rejectReasons.includes(r.reason), `${r.label}: got ${res.structuredContent.rejectReasons}`);
    }

    // Valid staged proposal -> shadowBlock only, commitOpsCount === 0
    const okProp = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-VALVE',
        candidates: [{ id: 'c1', targetNuid: 'ENT-VALVE', claim: 'Routine check completed.', evidenceRefs: ['PSG-CLEAN'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 30);
    assert.equal(okProp.structuredContent.ok, true);
    assert.equal(okProp.structuredContent.status, 'staged');
    assert.equal(okProp.structuredContent.stagedInShadow, true);
    assert.equal(okProp.structuredContent.commitOpsCount, 0);
    const parsedOk = parseRuneContext(okProp.content[0].text);
    assert.equal(parsedOk.valid, true, JSON.stringify(parsedOk.diagnostics));
    assert.equal(parsedOk.document.shadowBlock?.purpose, 'proposal_staging');
    assert.equal(parsedOk.document.shadowBlock?.fields.commitOpsCount, '0');
    assert.equal(serializeRuneContext(parsedOk.document, { header: '@RUNE_CONTEXT' }), okProp.content[0].text);

    // Tier 2 quarantine: uncited [TBD] fill + exceeds role perm
    const qProp = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'player:ext',
      asRole: 'player',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-VALVE',
        candidates: [{ id: 'c2', targetNuid: 'ENT-VALVE', field: 'rating', proposedValue: '90 psi', fillsTbd: true, requiredPermMilli: 800, evidenceRefs: [] }],
        riskFlags: ['uncited'],
      },
      maxTokens: 1200,
    }, 31);
    assert.equal(qProp.structuredContent.ok, true);
    assert.equal(qProp.structuredContent.status, 'quarantined');
    assert.equal(qProp.structuredContent.stagedInShadow, true);
    assert.equal(qProp.structuredContent.commitOpsCount, 0);
    assert.ok(qProp.structuredContent.quarantineReasons.some((x) => x.startsWith('uncited_tbd_fill')));
    assert.ok(qProp.structuredContent.quarantineReasons.some((x) => x.startsWith('exceeds_role_perm')));

    // Tier 2 quarantine: contested passage citation
    const qContra = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'beacon',
        candidates: [{ id: 'c3', claim: 'Beacon gate stayed locked.', evidenceRefs: ['PSG-C1'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 32);
    assert.equal(qContra.structuredContent.status, 'quarantined');
    assert.equal(qContra.structuredContent.commitOpsCount, 0);
    assert.ok(qContra.structuredContent.quarantineReasons.some((x) => x.includes('contested')));

    // Zero canon writes across all proposal calls
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore, 'Proposals must never mutate canon');

    // Stale digest rejected after canon write bumps contextRevision
    engine.commands.card.update({
      actor: 'creator:tester',
      nuid: 'ENT-VALVE',
      patch: { content: 'Main Valve updated inspection note.' },
    });
    const staleRes = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-VALVE',
        candidates: [{ id: 'c4', evidenceRefs: ['PSG-CLEAN'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 33);
    assert.equal(staleRes.structuredContent.ok, false);
    assert.equal(staleRes.structuredContent.status, 'rejected');
    assert.ok(staleRes.structuredContent.rejectReasons.some((x) => x.startsWith('stale_parent_envelope_digest')));
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M3.2 opt-in Delta packets: endpoint stubs, byte-identical applyRuneContextDelta & stale fallback', async () => {
  const dir = makeTempDir('odin-m32-');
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
        nuid: 'ENT-A',
        title: 'Primary Turbine',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        fields: { status: 'online' },
        content: 'Primary Turbine online.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-N1',
        title: 'Auxiliary Feedwater Pump',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        fields: { status: 'nominal', sector: 'north' },
        content: 'Auxiliary Feedwater Pump operating nominally in north sector.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-N2',
        title: 'Steam Pressure Manifold',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        fields: { status: 'nominal', sector: 'central' },
        content: 'Steam Pressure Manifold regulated at standard operating pressure.',
      },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: {
        id: 'L-AN1',
        sourceNuid: 'ENT-A',
        targetNuid: 'ENT-N1',
        relationshipType: 'supplied_by',
        direction: 'forward',
        axis: 'causal',
      },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: {
        id: 'L-AN2',
        sourceNuid: 'ENT-A',
        targetNuid: 'ENT-N2',
        relationshipType: 'regulated_by',
        direction: 'forward',
        axis: 'causal',
      },
    });
    session.persistVault();

    // 1. Emit Context(r1)
    const r1Res = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-A',
      maxTokens: 1600,
    }, 1);
    const r1Text = r1Res.content[0].text;
    const r1Doc = parseRuneContext(r1Text).document;
    const r1Rev = r1Res.structuredContent.packetMeta.contextRevision;

    // 2. Mutate canon: add ENT-B and link ENT-A -> ENT-B (leaving ENT-A unchanged!)
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-B',
        title: 'Backup Condenser',
        sig: 'FAC',
        type: 'FAC',
        tags: ['asset'],
        fields: { status: 'standby' },
        content: 'Backup Condenser standby.',
      },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: {
        id: 'L-AB',
        sourceNuid: 'ENT-A',
        targetNuid: 'ENT-B',
        relationshipType: 'feeds',
        direction: 'forward',
        axis: 'causal',
      },
    });
    session.persistVault();
    const hashAfterMut = computeExtendedWorkspaceContentHash(dir).hash;

    // 3. Emit Delta(r1 -> r2)
    const deltaRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-A',
      deliveryMode: 'delta',
      fromRevision: r1Rev,
      maxTokens: 1600,
    }, 2);
    const deltaText = deltaRes.content[0].text;
    const deltaSc = deltaRes.structuredContent;
    assert.equal(deltaSc.ok, true);
    assert.equal(deltaSc.deliveryMode, 'delta');
    assert.equal(deltaSc.fallbackToFull, false);
    assert.equal(deltaSc.fromRevision, r1Rev);
    const parsedDelta = parseRuneContext(deltaText);
    assert.equal(parsedDelta.valid, true, JSON.stringify(parsedDelta.diagnostics));
    const stubs = parsedDelta.document.packetPayload.endpointStubs;
    assert.ok(
      stubs.some((s) => s.id === 'ENT-A' && s.revision === r1Rev && s.zoom === 0 && s.stub === true),
      `Expected endpoint stub for unchanged ENT-A, got ${JSON.stringify(stubs)}`,
    );

    // 4. Reconstruct Context(r2) via applyRuneContextDelta and verify byte-identical match with an independent full Context(r2) session
    const rebuiltDoc = applyRuneContextDelta(r1Doc, parsedDelta.document);
    const rebuiltText = serializeRuneContext(rebuiltDoc, { header: '@RUNE_CONTEXT' });
    const freshSession = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const freshMcp = createOdinMcpServer(freshSession);
    let independentR2Text = '';
    try {
      const freshRes = await callTool(freshMcp, 'odin_muninn', {
        action: 'context',
        focalEntity: 'ENT-A',
        maxTokens: 1600,
      }, 99);
      independentR2Text = freshRes.content[0].text;
    } finally {
      freshSession.close();
    }
    assert.equal(rebuiltText, independentR2Text, 'Rebuilt Context(r2) must match independent full Context(r2) byte-for-byte');
    assert.equal(rebuiltDoc.packetMeta.deliveryMode, 'full');
    assert.equal(rebuiltDoc.packetMeta.contextRevision, deltaSc.toRevision);
    assert.equal(rebuiltDoc.packetMeta.contentHash, deltaSc.snapshotHash);
    assert.ok(rebuiltDoc.nodes.some((n) => n.id === 'ENT-A' && n.label === 'Primary Turbine' && n.zoom === 2));
    assert.ok(rebuiltDoc.nodes.some((n) => n.id === 'ENT-B' && n.label === 'Backup Condenser'));
    assert.ok(rebuiltDoc.edges.some((e) => e.id === 'L-AB'));
    assert.equal(parseRuneContext(rebuiltText).valid, true);

    // 5. Unknown/stale fromRevision automatically falls back to full Context
    const fallbackRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-A',
      deliveryMode: 'delta',
      fromRevision: 99999,
      maxTokens: 1600,
    }, 3);
    assert.equal(fallbackRes.structuredContent.ok, true);
    assert.equal(fallbackRes.structuredContent.deliveryMode, 'full');
    assert.equal(fallbackRes.structuredContent.fallbackToFull, true);
    assert.equal(fallbackRes.structuredContent.fallbackReason, 'stale_or_unknown_from_revision');
    assert.equal(parseRuneContext(fallbackRes.content[0].text).valid, true);

    // Zero canon mutation on delta or fallback reads
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashAfterMut);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M3 dual-locale replay parity (LC_ALL=C vs LC_ALL=tr_TR.UTF-8) for Proposal and Delta packets', () => {
  const childScript = `
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href)};
    import { applyRuneContextDelta, parseRuneContext, serializeRuneContext } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-m3-loc-'));
    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'ENT-I', title: 'Beacon I', sig: 'FAC', type: 'FAC', content: 'Beacon I active.' } });
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'ENT-N1', title: 'Relay Station Alpha', sig: 'FAC', type: 'FAC', fields: { status: 'nominal', sector: 'west' }, content: 'Relay Station Alpha online.' } });
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'ENT-N2', title: 'Relay Station Beta', sig: 'FAC', type: 'FAC', fields: { status: 'nominal', sector: 'east' }, content: 'Relay Station Beta online.' } });
      engine.commands.link.create({ actor: 'creator:t', mode: 'discovery', link: { id: 'L-IN1', sourceNuid: 'ENT-I', targetNuid: 'ENT-N1', relationshipType: 'relays', direction: 'forward', axis: 'causal' } });
      engine.commands.link.create({ actor: 'creator:t', mode: 'discovery', link: { id: 'L-IN2', sourceNuid: 'ENT-I', targetNuid: 'ENT-N2', relationshipType: 'relays', direction: 'forward', axis: 'causal' } });
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'PSG-i', title: 'Log i', sig: 'SEC', type: 'SEC', tags: ['yggdrasil-passage'], content: 'Beacon I verified.' } });
      const r1 = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'context', focalEntity: 'ENT-I', maxTokens: 1600 } } });
      const prop = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'stage_proposal', proposal: { origin: 'agent:loc', parentEnvelopeDigest: r1.result.structuredContent.packetMeta.contentHash, targetScope: 'ENT-I', candidates: [{ id: 'c1', claim: 'Verified.', evidenceRefs: ['PSG-i'] }], riskFlags: [] }, maxTokens: 1600 } } });
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'ENT-i', title: 'Beacon i', sig: 'FAC', type: 'FAC', content: 'Beacon i standby.' } });
      engine.commands.link.create({ actor: 'creator:t', mode: 'discovery', link: { id: 'L-Ii', sourceNuid: 'ENT-I', targetNuid: 'ENT-i', relationshipType: 'links', direction: 'forward', axis: 'causal' } });
      const d = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'context', focalEntity: 'ENT-I', deliveryMode: 'delta', fromRevision: r1.result.structuredContent.packetMeta.contextRevision, maxTokens: 1600 } } });
      const rebuilt = serializeRuneContext(applyRuneContextDelta(parseRuneContext(r1.result.content[0].text).document, parseRuneContext(d.result.content[0].text).document), { header: '@RUNE_CONTEXT' });
      process.stdout.write(JSON.stringify({ prop: prop.result.content[0].text, delta: d.result.content[0].text, rebuilt }));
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
  assert.equal(outC, outTr, 'M3 Proposal/Delta packets must be byte-identical across C and tr_TR.UTF-8');
});

test('Pre-Merge Polish Fixes 1-6: compact @PACKET_META, sentence prefix trim, content-body hash, dual proposal intake + targetNuid guard, slim delta & unconditional parser invariants', async () => {
  // Fix 6: parser rejects meta invariants even WITHOUT @PACKET_PAYLOAD (legacy packets without @PACKET_META stay valid)
  const noPayloadBadEst = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"canonMutationAllowed":false,"epistemicAuthority":"canon","estimatedTokens":99,"maxTokens":150,"packetType":"context","producer":"odin_muninn","tokensOut":90,"truncated":true}',
  ].join('\n');
  assert.equal(parseRuneContext(noPayloadBadEst).valid, false, 'Must reject estimatedTokens !== tokensOut without payload');
  assert.ok(parseRuneContext(noPayloadBadEst).diagnostics.some((d) => d.code === 'INVALID_PACKET_META'));

  const noPayloadOverBudget = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"canonMutationAllowed":false,"maxTokens":64,"packetType":"context","tokensOut":70,"truncated":true}',
  ].join('\n');
  assert.equal(parseRuneContext(noPayloadOverBudget).valid, false, 'Must reject tokensOut > maxTokens without payload');

  const noPayloadBadAuth = [
    '@RUNE_CONTEXT 1',
    '@PACKET_META {"canonMutationAllowed":false,"epistemicAuthority":"canon","estimatedTokens":90,"maxTokens":150,"packetType":"reasoning","producer":"odin_muninn","tokensOut":90,"truncated":true}',
  ].join('\n');
  assert.equal(parseRuneContext(noPayloadBadAuth).valid, false, 'Must reject mismatched packetType/epistemicAuthority without payload');

  const legacyNoMeta = '@RUNE_CONTEXT 1\n@NODE {"canonicalFacts":{},"id":"N-LEG","label":"Legacy","tags":[],"type":"Asset","utilities":{}}';
  assert.equal(parseRuneContext(legacyNoMeta).valid, true, 'Legacy packet without @PACKET_META must stay valid');

  const dir = makeTempDir('odin-polish-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    // Create ~2,950-char multi-sentence passage + focal & neighbor nodes
    const longSentence = 'Turbine intake pressure remained steady at 42.5 psi during inspection cycle. ';
    const longPassage = longSentence.repeat(Math.ceil(2950 / longSentence.length)).slice(0, 2950).replace(/[^.]*$/, '').trim();
    assert.ok(longPassage.length >= 2850, `Expected ~2950 chars, got ${longPassage.length}`);

    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-MAIN', title: 'Main Turbine', sig: 'FAC', type: 'FAC', tags: ['asset'], fields: { status: 'nominal' }, content: 'Main Turbine nominal.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-AUX', title: 'Aux Pump', sig: 'FAC', type: 'FAC', tags: ['asset'], fields: { status: 'standby' }, content: 'Aux Pump standby.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-COOL', title: 'Cooler Loop', sig: 'FAC', type: 'FAC', tags: ['asset'], fields: { status: 'active' }, content: 'Cooler Loop active.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-LONG',
        title: 'Long Inspection Report',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'long-report.md', source_start: 0 },
        content: longPassage,
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-SEAL',
        title: 'Sealed Core',
        sig: 'FAC',
        type: 'FAC',
        boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
        content: 'SEALED_TARGET_CANARY',
      },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: { id: 'L-MA', sourceNuid: 'ENT-MAIN', targetNuid: 'ENT-AUX', relationshipType: 'feeds', direction: 'forward', axis: 'causal' },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: { id: 'L-MC', sourceNuid: 'ENT-MAIN', targetNuid: 'ENT-COOL', relationshipType: 'uses', direction: 'forward', axis: 'causal' },
    });
    session.persistVault();

    // Fix 1: compact @PACKET_META preserved & valid at maxTokens 64 and 150 across context, reasoning, gap, and proposal (<300)
    const ctxBase = await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'ENT-MAIN', maxTokens: 1600 }, 1);
    const baseDigest = ctxBase.structuredContent.packetMeta.contentHash;
    for (const budget of [64, 150]) {
      for (const pt of ['context', 'reasoning', 'gap']) {
        const res = await callTool(mcp, 'odin_muninn', {
          action: 'context',
          packetType: pt,
          query: 'turbine intake pressure',
          maxTokens: budget,
        }, 10 + budget + pt.length);
        const txt = res.content[0].text;
        const sc = res.structuredContent;
        assert.ok(txt.includes('@PACKET_META '), `${pt}@${budget} must preserve @PACKET_META line`);
        assert.ok(sc.tokensOut <= budget, `${pt}@${budget}: tokensOut=${sc.tokensOut}`);
        assert.ok(txt.length <= budget * 4, `${pt}@${budget}: chars=${txt.length}`);
        const parsed = parseRuneContext(txt);
        assert.equal(parsed.valid, true, `${pt}@${budget}: ${JSON.stringify(parsed.diagnostics)}`);
        assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt, `${pt}@${budget} round-trip`);
      }
      const propRes = await callTool(mcp, 'odin_muninn', {
        action: 'stage_proposal',
        proposal: {
          origin: 'agent:tight',
          parentEnvelopeDigest: baseDigest,
          targetScope: 'ENT-MAIN',
          candidates: [{ id: 'c1', targetNuid: 'ENT-MAIN', claim: 'Steady.', evidenceRefs: ['PSG-LONG'] }],
          riskFlags: [],
        },
        maxTokens: budget,
      }, 200 + budget);
      const pTxt = propRes.content[0].text;
      assert.ok(pTxt.includes('@PACKET_META '), `proposal@${budget} must preserve @PACKET_META line`);
      assert.ok(propRes.structuredContent.tokensOut <= budget, `proposal@${budget}`);
      assert.ok(pTxt.length <= budget * 4, `proposal@${budget} chars`);
      const pParsed = parseRuneContext(pTxt);
      assert.equal(pParsed.valid, true, `proposal@${budget}: ${JSON.stringify(pParsed.diagnostics)}`);
      assert.equal(serializeRuneContext(pParsed.document, { header: '@RUNE_CONTEXT' }), pTxt);
    }

    // Fix 2: ~2,950-char passage at maxTokens=1200 keeps a clean sentence/line-bounded prefix (never empty!)
    const longRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'turbine intake pressure steady',
      maxTokens: 1200,
    }, 30);
    const longSc = longRes.structuredContent;
    const longTxt = longRes.content[0].text;
    assert.ok(longSc.passages.length >= 1, 'Top passage must keep a clean prefix instead of dropping to []');
    const keptText = longSc.passages[0].text;
    assert.ok(keptText.length < longPassage.length, 'Prefix must be shorter than full passage');
    assert.ok(/[.!?\n]$/.test(keptText), `Prefix must end on sentence/line boundary, got: ...${keptText.slice(-24)}`);
    assert.equal(longSc.truncated, true);
    assert.ok(longSc.tokensOut <= 1200);
    assert.ok(longTxt.length <= 4800);
    assert.equal(parseRuneContext(longTxt).valid, true);

    // Fix 3: 1-char same-length passage mutation AND 1-fact node edit change contentHash deterministically
    const hashP1 = (await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'PSG-LONG', maxTokens: 2000 }, 40)).structuredContent.packetMeta.contentHash;
    const flippedPassage = `${longPassage.slice(0, -2)}${longPassage.slice(-2, -1) === 'e' ? 'a' : 'e'}.`;
    assert.equal(flippedPassage.length, longPassage.length, 'Same-length 1-char mutation');
    engine.commands.card.update({ actor: 'creator:tester', nuid: 'PSG-LONG', patch: { content: flippedPassage } });
    const hashP2 = (await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'PSG-LONG', maxTokens: 2000 }, 41)).structuredContent.packetMeta.contentHash;
    assert.notEqual(hashP1, hashP2, '1-char same-length passage edit must change contentHash');

    const ctxN1 = await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'ENT-MAIN', maxTokens: 1600 }, 42);
    const n1Hash = ctxN1.structuredContent.packetMeta.contentHash;
    const n1Rev = ctxN1.structuredContent.packetMeta.contextRevision;
    engine.commands.card.update({ actor: 'creator:tester', nuid: 'ENT-MAIN', patch: { fields: { status: 'degraded' } } });
    const ctxN2 = await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'ENT-MAIN', maxTokens: 1600 }, 43);
    const n2Hash = ctxN2.structuredContent.packetMeta.contentHash;
    assert.notEqual(n1Hash, n2Hash, '1-field node edit must change contentHash');

    // Fix 4: Fail-closed targetNuid check + dual @RUNE_CONTEXT text proposal intake + session persistence note
    const badTarget = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: {
        origin: 'agent:check',
        parentEnvelopeDigest: n2Hash,
        targetScope: 'ENT-NOPE',
        candidates: [{ id: 'c1', targetNuid: 'ENT-NOPE', claim: 'Check.', evidenceRefs: ['PSG-LONG'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 50);
    assert.equal(badTarget.structuredContent.ok, false);
    assert.equal(badTarget.structuredContent.stagedInShadow, false);
    assert.ok(badTarget.structuredContent.rejectReasons.includes('nonexistent_or_sealed_target_nuid:ENT-NOPE'));

    const sealedTarget = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'player:ext',
      asRole: 'player',
      proposal: {
        origin: 'agent:check',
        parentEnvelopeDigest: n2Hash,
        targetScope: 'ENT-SEAL',
        candidates: [{ id: 'c2', targetNuid: 'ENT-SEAL', claim: 'Peek.', evidenceRefs: ['PSG-LONG'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 51);
    assert.equal(sealedTarget.structuredContent.ok, false);
    assert.ok(sealedTarget.structuredContent.rejectReasons.includes('nonexistent_or_sealed_target_nuid:ENT-SEAL'));

    // Valid serialized @RUNE_CONTEXT 1 Proposal text accepted & staged session-memory-only
    const textProposal = serializeRuneContext({
      version: LORE_CONTEXT_VERSION,
      nodes: [],
      edges: [],
      simulationState: null,
      activeEvent: null,
      memoryReferences: [],
      packetMeta: {
        packetType: 'proposal',
        deliveryMode: 'full',
        epistemicAuthority: 'unverified_proposal',
        canonMutationAllowed: false,
        contextRevision: ctxN2.structuredContent.packetMeta.contextRevision,
        contentHash: '0123456789abcdef',
        producer: 'agent:text-intake',
        sourceIds: ['PSG-LONG'],
        boundaryState: 'open',
        epistemicPermMilli: 800,
        causalPermMilli: 0,
        tokensIn: 5,
        tokensOut: 100,
        estimatedTokens: 100,
        maxTokens: 1200,
        truncated: false,
      },
      packetPayload: {
        candidates: [{ evidenceRefs: ['PSG-LONG'], id: 'ct1', targetNuid: 'ENT-MAIN', claim: 'Verified via text.' }],
        commitOpsCount: 0,
        origin: 'agent:text-intake',
        parentEnvelopeDigest: n2Hash,
        riskFlags: [],
        targetScope: 'ENT-MAIN',
      },
    }, { header: '@RUNE_CONTEXT' });
    const textPropRes = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: textProposal,
      maxTokens: 1200,
    }, 52);
    assert.equal(textPropRes.structuredContent.ok, true);
    assert.equal(textPropRes.structuredContent.stagedInShadow, true);
    assert.equal(textPropRes.structuredContent.commitOpsCount, 0);
    assert.equal(textPropRes.structuredContent.stagingPersistence, 'disk_shadow_sidecar');
    assert.equal(textPropRes.structuredContent.stagingFile, 'odin-proposal-shadow-queue.json');
    assert.equal(textPropRes.structuredContent.stagingCap, 32);

    const badTextProp = await callTool(mcp, 'odin_muninn', {
      action: 'stage_proposal',
      proposal: '@RUNE_CONTEXT 1\n@PACKET_META {"broken":true}',
      maxTokens: 1200,
    }, 53);
    assert.equal(badTextProp.structuredContent.ok, false);
    assert.equal(badTextProp.structuredContent.stagedInShadow, false);

    // Fix 5: Slim Delta payload (no full targetMeta) is STRICTLY smaller than full Context on a 1-field edit
    const slimDelta = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-MAIN',
      deliveryMode: 'delta',
      fromRevision: n1Rev,
      maxTokens: 1600,
    }, 60);
    assert.equal(slimDelta.structuredContent.deliveryMode, 'delta');
    assert.equal(slimDelta.structuredContent.noveltyCoolingApplied, false);
    const deltaDoc = parseRuneContext(slimDelta.content[0].text).document;
    assert.equal(deltaDoc.packetPayload.targetMeta, undefined, 'Delta must not embed full targetMeta');
    assert.ok(
      slimDelta.content[0].text.length < ctxN2.content[0].text.length,
      `Slim delta (${slimDelta.content[0].text.length} ch) must be smaller than full Context (${ctxN2.content[0].text.length} ch)`,
    );
    const rebuiltFromSlim = serializeRuneContext(
      applyRuneContextDelta(parseRuneContext(ctxN1.content[0].text).document, deltaDoc),
      { header: '@RUNE_CONTEXT' },
    );
    assert.equal(rebuiltFromSlim, ctxN2.content[0].text, 'Slim delta reconstruction must match full Context(r2) byte-for-byte');
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M4 shared @RUNE_CONTEXT envelope for huginn ask/search/open & muninn recall + persistent non-canon proposal shadow queue', async () => {
  const dir = makeTempDir('odin-m4-');
  let hashBeforeQueue = '';
  let firstDigest = '';

  const s1 = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m1 = createOdinMcpServer(s1);
  try {
    const engine = s1.getEngine();
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-HARBOR',
        title: 'Harbor Watch Log',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'harbor.md', source_start: 0 },
        content: 'Elena locked the east harbor gate at 09:00. '.repeat(12),
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-ELENA',
        title: 'Elena',
        sig: 'CHA',
        type: 'CHA',
        content: 'Harbor watch officer.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-GATE',
        title: 'East Harbor Gate',
        sig: 'LOC',
        type: 'LOC',
        content: 'Heavy iron gate at the east harbor pier.',
      },
    });
    // Episodic memory note for recall envelope check
    await callTool(m1, 'odin_muninn', {
      action: 'note',
      summary: 'Elena checked the east harbor gate latch.',
      focalEntity: 'ENT-GATE',
      salience: 800,
    }, 1);
    s1.persistVault();
    hashBeforeQueue = computeExtendedWorkspaceContentHash(dir).hash;

    // 1. odin_huginn ask -> valid Reasoning @RUNE_CONTEXT 1 envelope
    const askRes = await callTool(m1, 'odin_huginn', {
      action: 'ask',
      query: 'Who locked the east harbor gate?',
    }, 2);
    const askTxt = askRes.content[0].text;
    assert.equal(askRes.structuredContent.ok, true);
    assert.equal(askRes.structuredContent.verdict, 'STATED');
    assert.equal(askRes.structuredContent.answer, 'Elena');
    assert.equal(askRes.structuredContent.packetMeta.packetType, 'reasoning');
    assert.equal(askRes.structuredContent.packetMeta.epistemicAuthority, 'derived_receipt');
    assert.equal(askRes.structuredContent.packetMeta.canonMutationAllowed, false);
    const askParsed = parseRuneContext(askTxt);
    assert.equal(askParsed.valid, true, JSON.stringify(askParsed.diagnostics));
    assert.equal(serializeRuneContext(askParsed.document, { header: '@RUNE_CONTEXT' }), askTxt);

    // 2. odin_huginn search -> valid Context @RUNE_CONTEXT 1 envelope
    const searchRes = await callTool(m1, 'odin_huginn', {
      action: 'search',
      query: 'east harbor gate',
    }, 3);
    const searchTxt = searchRes.content[0].text;
    assert.equal(searchRes.structuredContent.ok, true);
    assert.ok(searchRes.structuredContent.count >= 1);
    assert.equal(searchRes.structuredContent.packetMeta.packetType, 'context');
    const searchParsed = parseRuneContext(searchTxt);
    assert.equal(searchParsed.valid, true, JSON.stringify(searchParsed.diagnostics));
    assert.equal(serializeRuneContext(searchParsed.document, { header: '@RUNE_CONTEXT' }), searchTxt);

    // 3. odin_huginn open (paged) -> valid Context @RUNE_CONTEXT 1 envelope preserving offset/hasMore
    const openRes = await callTool(m1, 'odin_huginn', {
      action: 'open',
      entity: 'PSG-HARBOR',
      maxChars: 160,
      offsetChars: 0,
    }, 4);
    const openTxt = openRes.content[0].text;
    assert.equal(openRes.structuredContent.ok, true);
    assert.equal(openRes.structuredContent.hasMore, true);
    assert.equal(openRes.structuredContent.offsetChars, 0);
    assert.equal(openRes.structuredContent.content.length, 160);
    const openParsed = parseRuneContext(openTxt);
    assert.equal(openParsed.valid, true, JSON.stringify(openParsed.diagnostics));
    assert.equal(serializeRuneContext(openParsed.document, { header: '@RUNE_CONTEXT' }), openTxt);

    // 4. odin_muninn recall -> valid Context @RUNE_CONTEXT 1 envelope with @MEMORY_REFERENCES
    const recallRes = await callTool(m1, 'odin_muninn', {
      action: 'recall',
      query: 'harbor gate',
    }, 5);
    const recallTxt = recallRes.content[0].text;
    assert.equal(recallRes.structuredContent.ok, true);
    assert.ok(recallRes.structuredContent.count >= 1);
    assert.ok(recallTxt.includes('@MEMORY_REFERENCES '));
    const recallParsed = parseRuneContext(recallTxt);
    assert.equal(recallParsed.valid, true, JSON.stringify(recallParsed.diagnostics));
    assert.equal(serializeRuneContext(recallParsed.document, { header: '@RUNE_CONTEXT' }), recallTxt);
    firstDigest = recallRes.structuredContent.packetMeta.contentHash;

    // 5. Stage 35 proposals -> persists atomically to non-canon sidecar, caps at 32, zero G7 hash drift
    for (let i = 0; i < 35; i += 1) {
      const pRes = await callTool(m1, 'odin_muninn', {
        action: 'stage_proposal',
        proposal: {
          origin: 'agent:m4',
          parentEnvelopeDigest: firstDigest,
          targetScope: 'ENT-GATE',
          candidates: [{ id: `m4-${i}`, targetNuid: 'ENT-GATE', claim: `Observation ${i}.`, evidenceRefs: ['PSG-HARBOR'] }],
          riskFlags: [],
        },
        maxTokens: 1200,
      }, 100 + i);
      assert.equal(pRes.structuredContent.ok, true);
      assert.equal(pRes.structuredContent.stagingPersistence, 'disk_shadow_sidecar');
      assert.equal(pRes.structuredContent.commitOpsCount, 0);
    }
    const queueFile = path.join(dir, 'odin-proposal-shadow-queue.json');
    assert.equal(fs.existsSync(queueFile), true, 'Sidecar file must exist on disk');
    assert.equal(
      computeExtendedWorkspaceContentHash(dir).hash,
      hashBeforeQueue,
      'M4 reads and proposal sidecar staging must NOT change canon or G7 extended content hash',
    );
  } finally {
    s1.close();
  }

  // 6. Restart session -> list_proposals hydrates last 32 entries from disk sidecar cleanly
  const s2 = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m2 = createOdinMcpServer(s2);
  try {
    const listRes = await callTool(m2, 'odin_muninn', {
      action: 'list_proposals',
      maxTokens: 16384,
    }, 1);
    const lSc = listRes.structuredContent;
    assert.equal(lSc.ok, true);
    assert.equal(lSc.queuedCount, 32, 'Sidecar queue must be capped at 32 entries');
    assert.equal(lSc.stagingPersistence, 'disk_shadow_sidecar');
    assert.equal(lSc.commitOpsCount, 0);
    assert.equal(lSc.proposals[0].candidates[0].id, 'm4-3', 'Oldest 3 entries must have been evicted');
    assert.equal(lSc.proposals[31].candidates[0].id, 'm4-34', 'Newest entry must be preserved across restart');
    assert.equal(parseRuneContext(listRes.content[0].text).valid, true);
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBeforeQueue);
  } finally {
    s2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M4 dual-locale replay parity (LC_ALL=C vs LC_ALL=tr_TR.UTF-8) for ask, search, open, recall & list_proposals', () => {
  const childScript = `
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href)};
    import { parseRuneContext } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-m4-loc-'));
    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'ENT-I', title: 'Beacon I', sig: 'FAC', type: 'FAC', content: 'Beacon I active.' } });
      engine.commands.card.create({ actor: 'creator:t', mode: 'discovery', card: { nuid: 'PSG-i', title: 'Log i', sig: 'SEC', type: 'SEC', tags: ['yggdrasil-passage'], fields: { source_title: 'beacon.md', source_start: 0 }, content: 'Beacon I locked the gate at 09:00.' } });
      await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'note', summary: 'Checked Beacon I.', focalEntity: 'ENT-I', salience: 700 } } });
      const ask = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'odin_huginn', arguments: { action: 'ask', query: 'Who locked the gate?' } } });
      const search = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'odin_huginn', arguments: { action: 'search', query: 'Beacon' } } });
      const open = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'odin_huginn', arguments: { action: 'open', entity: 'PSG-i', maxChars: 128 } } });
      const recall = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'recall', query: 'Beacon' } } });
      const list = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'odin_muninn', arguments: { action: 'list_proposals' } } });
      for (const [k, r] of [['ask', ask], ['search', search], ['open', open], ['recall', recall], ['list', list]]) {
        if (!parseRuneContext(r.result.content[0].text).valid) throw new Error('invalid ' + k);
      }
      process.stdout.write(JSON.stringify({
        ask: ask.result.content[0].text,
        search: search.result.content[0].text,
        open: open.result.content[0].text,
        recall: recall.result.content[0].text,
        list: list.result.content[0].text,
      }));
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
  assert.equal(outC, outTr, 'M4 envelopes must be byte-identical across C and tr_TR.UTF-8');
});

test('M-Series P0: list_proposals Heimdall role-masking & unverified_proposal authority badge', async () => {
  const dir = makeTempDir('odin-m-p0-');
  let hashBefore = '';
  const s1 = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m1 = createOdinMcpServer(s1);
  try {
    const engine = s1.getEngine();
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-PUB',
        title: 'Public Pier',
        sig: 'LOC',
        type: 'LOC',
        content: 'Open public pier.',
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
        content: 'Public Pier was inspected at noon.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-SEALED-TARGET',
        title: 'Sealed Vault Room',
        sig: 'LOC',
        type: 'LOC',
        boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
        content: 'SEALED_TARGET_SECRET_CONTENT',
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-SECRET',
        title: 'Sealed Ledger',
        sig: 'SEC',
        type: 'SEC',
        boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'sealed.md', source_start: 0 },
        content: 'SEALED_PASSAGE_SECRET is the answer.',
      },
    });
    s1.persistVault();
    hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    const ctx = await callTool(m1, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-PUB',
      asObserver: 'creator:tester',
      asRole: 'creator',
      maxTokens: 1200,
    }, 1);
    const digest = ctx.structuredContent.packetMeta.contentHash;

    // 1. Public proposal
    const pPub = await callTool(m1, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'creator:tester',
      asRole: 'creator',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-PUB',
        candidates: [{ id: 'p-pub', targetNuid: 'ENT-PUB', claim: 'Pier inspected.', evidenceRefs: ['PSG-PUB'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 2);
    assert.equal(pPub.structuredContent.ok, true);

    // 2. Proposal citing sealed passage
    const pSecret = await callTool(m1, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'creator:tester',
      asRole: 'creator',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-PUB',
        candidates: [{ id: 'p-sec', targetNuid: 'ENT-PUB', claim: 'SEALED_PASSAGE_SECRET is the answer.', evidenceRefs: ['PSG-SECRET'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 3);
    assert.equal(pSecret.structuredContent.ok, true);

    // 3. Proposal targeting sealed card
    const pTarget = await callTool(m1, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'creator:tester',
      asRole: 'creator',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-SEALED-TARGET',
        candidates: [{ id: 'p-tgt', targetNuid: 'ENT-SEALED-TARGET', claim: 'Hidden target check.', evidenceRefs: ['PSG-PUB'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 4);
    assert.equal(pTarget.structuredContent.ok, true);

    // 4. Proposal with public targetNuid & public evidenceRefs whose claim quotes sealed content
    const pClaimLeak = await callTool(m1, 'odin_muninn', {
      action: 'stage_proposal',
      asObserver: 'creator:tester',
      asRole: 'creator',
      proposal: {
        origin: 'agent:reviewer',
        parentEnvelopeDigest: digest,
        targetScope: 'ENT-PUB',
        candidates: [{ id: 'p-claim-leak', targetNuid: 'ENT-PUB', claim: 'SEALED_CLAIM_SIDE_CHANNEL quoted in public-target claim.', evidenceRefs: ['PSG-PUB'] }],
        riskFlags: [],
      },
      maxTokens: 1200,
    }, 5);
    assert.equal(pClaimLeak.structuredContent.ok, true);
  } finally {
    s1.close();
  }

  // Restart session so sidecar hydration runs
  const s2 = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const m2 = createOdinMcpServer(s2);
  try {
    for (const [idx, role] of ['external', 'player', 'character'].entries()) {
      const res = await callTool(m2, 'odin_muninn', {
        action: 'list_proposals',
        asObserver: `obs:${role}`,
        asRole: role,
        maxTokens: 4096,
      }, 10 + idx);
      const txt = res.content[0].text;
      const sc = res.structuredContent;
      const scJson = JSON.stringify(sc);

      assert.equal(sc.ok, true, role);
      assert.equal(sc.commitOpsCount, 0, role);
      assert.equal(sc.queuedCount, 0, `${role} must receive empty restricted queue`);
      assert.equal(sc.proposals.length, 0, `${role} must receive zero proposals`);
      assert.equal(sc.restricted, true, `${role} must be flagged restricted`);
      assert.equal(sc.packetMeta.packetType, 'proposal', role);
      assert.equal(sc.packetMeta.epistemicAuthority, 'unverified_proposal', role);
      assert.notEqual(sc.packetMeta.epistemicAuthority, 'canon', role);
      assert.equal(sc.packetMeta.canonMutationAllowed, false, role);

      for (const secret of ['PSG-SECRET', 'SEALED_PASSAGE_SECRET', 'ENT-SEALED-TARGET', 'SEALED_CLAIM_SIDE_CHANNEL', 'Pier inspected.']) {
        assert.equal(txt.includes(secret), false, `${role} packet text leaked ${secret}`);
        assert.equal(scJson.includes(secret), false, `${role} structuredContent leaked ${secret}`);
      }

      const parsed = parseRuneContext(txt);
      assert.equal(parsed.valid, true, `${role}: ${JSON.stringify(parsed.diagnostics)}`);
      assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt, `${role} round-trip`);
    }

    const creatorRes = await callTool(m2, 'odin_muninn', {
      action: 'list_proposals',
      asObserver: 'creator:tester',
      asRole: 'creator',
      maxTokens: 4096,
    }, 20);
    assert.equal(creatorRes.structuredContent.ok, true);
    assert.equal(creatorRes.structuredContent.queuedCount, 4);
    assert.equal(creatorRes.structuredContent.restricted, undefined);
    assert.equal(creatorRes.structuredContent.packetMeta.packetType, 'proposal');
    assert.equal(creatorRes.structuredContent.packetMeta.epistemicAuthority, 'unverified_proposal');
    assert.equal(creatorRes.structuredContent.packetMeta.canonMutationAllowed, false);
    assert.equal(parseRuneContext(creatorRes.content[0].text).valid, true);
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore, 'list_proposals must never mutate canon');
  } finally {
    s2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Bug 6.2: odin_muninn recall single-copy serialization, progressive trim under maxTokens=1200, and empty recall', async () => {
  const dir = makeTempDir('odin-b6-recall-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    // Empty recall emits valid compact @PACKET_META with count: 0
    const emptyRes = await callTool(mcp, 'odin_muninn', { action: 'recall' }, 1);
    assert.equal(emptyRes.structuredContent.ok, true);
    assert.equal(emptyRes.structuredContent.count, 0);
    assert.equal(emptyRes.structuredContent.returnedCount, 0);
    assert.equal(emptyRes.structuredContent.totalCount, 0);
    assert.equal(parseRuneContext(emptyRes.content[0].text).valid, true);

    // Record 18 memories of ~200 chars each
    const filler = 'Calibration reading remained within expected tolerances across all intake valves during scheduled audit. ';
    for (let i = 0; i < 18; i += 1) {
      const marker = `MEM_UNIQUE_${String(i).padStart(2, '0')}`;
      const summary = `${marker} ${filler.repeat(2)}`.slice(0, 200);
      await callTool(mcp, 'odin_muninn', {
        action: 'note',
        summary,
        salience: 750,
      }, 10 + i);
    }

    const recallRes = await callTool(mcp, 'odin_muninn', {
      action: 'recall',
      maxTokens: 1200,
    }, 50);
    const txt = recallRes.content[0].text;
    const sc = recallRes.structuredContent;
    assert.equal(sc.ok, true);
    assert.ok(sc.memories.length >= 1, `Expected >= 1 memory kept under maxTokens=1200, got ${sc.memories.length}`);
    assert.equal(sc.returnedCount, sc.memories.length);
    assert.equal(sc.totalCount, 18);
    assert.equal(sc.truncated, true);
    assert.ok(sc.tokensOut <= 1200, `tokensOut=${sc.tokensOut} > 1200`);
    assert.ok(txt.length <= 4800, `chars=${txt.length} > 4800`);

    const parsed = parseRuneContext(txt);
    assert.equal(parsed.valid, true, JSON.stringify(parsed.diagnostics));
    assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt);
    assert.equal(parsed.document.memoryReferences.length, sc.returnedCount);
    assert.equal(parsed.document.packetPayload.memories, undefined, 'memories must NOT be duplicated in @PACKET_PAYLOAD');

    // Verify marker from first returned memory appears exactly once
    const firstMarker = sc.memories[0].summary.slice(0, 13);
    const occurrences = txt.split(firstMarker).length - 1;
    assert.equal(occurrences, 1, `Expected marker "${firstMarker}" exactly once, got ${occurrences}`);

    // Tight budget (maxTokens=300) where 0 memories fit reports count=0 / returnedCount=0
    const tightRecall = await callTool(mcp, 'odin_muninn', {
      action: 'recall',
      maxTokens: 300,
    }, 51);
    const tSc = tightRecall.structuredContent;
    const tTxt = tightRecall.content[0].text;
    assert.equal(tSc.ok, true);
    assert.equal(tSc.count, 0);
    assert.equal(tSc.returnedCount, 0);
    assert.equal(tSc.totalCount, 18);
    assert.ok(tSc.tokensOut <= 300, `tight recall tokensOut=${tSc.tokensOut} > 300`);
    const tParsed = parseRuneContext(tTxt);
    assert.equal(tParsed.valid, true, JSON.stringify(tParsed.diagnostics));
    if (tParsed.document.packetPayload) {
      assert.equal(tParsed.document.packetPayload.count, 0);
      assert.equal(tParsed.document.packetPayload.returnedCount, 0);
    }
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Bug 6.3-6.4: odin_huginn search (60+ hits slim/truncated/budget), open paging hint, and ask caller maxTokens', async () => {
  const dir = makeTempDir('odin-b6-huginn-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    for (let i = 0; i < 65; i += 1) {
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: `DOC-${String(i).padStart(3, '0')}`,
          title: `Turbine Report ${i}`,
          sig: 'DOC',
          type: 'DOC',
          tags: ['inspection'],
          fields: { summary: `Turbine telemetry entry ${i}. ${'Extra diagnostic context '.repeat(8)}` },
          content: `Turbine telemetry entry ${i}. ${'Detailed pump inspection record. '.repeat(20)}`,
        },
      });
    }
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'PSG-ASK',
        title: 'Gate Log',
        sig: 'SEC',
        type: 'SEC',
        tags: ['yggdrasil-passage'],
        fields: { source_title: 'gate.md', source_start: 0 },
        content: 'Elena locked the turbine room gate at 08:30. '.repeat(12),
      },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ENT-ELENA',
        title: 'Elena',
        sig: 'CHA',
        type: 'CHA',
        content: 'Chief technician.',
      },
    });

    // 1. 3-hit search stays compact (< 600 tokens)
    const threeRes = await callTool(mcp, 'odin_huginn', {
      action: 'search',
      query: 'Turbine',
      limit: 3,
    }, 1);
    assert.equal(threeRes.structuredContent.ok, true);
    assert.equal(threeRes.structuredContent.count, 3);
    assert.ok(threeRes.structuredContent.tokensOut < 600, `Expected 3-hit search < 600 tokens, got ${threeRes.structuredContent.tokensOut}`);
    assert.equal(parseRuneContext(threeRes.content[0].text).valid, true);

    // 2. 60+ matches honor caller maxTokens and retain trimmed payload with query/count/totalMatches/results
    for (const budget of [600, 1200]) {
      const sRes = await callTool(mcp, 'odin_huginn', {
        action: 'search',
        query: 'Turbine',
        limit: 65,
        maxTokens: budget,
      }, 10 + budget);
      const txt = sRes.content[0].text;
      const sc = sRes.structuredContent;
      assert.equal(sc.ok, true);
      assert.equal(sc.maxTokens, budget);
      assert.ok(sc.tokensOut <= budget, `search@${budget}: tokensOut=${sc.tokensOut}`);
      assert.ok(txt.length <= budget * 4, `search@${budget}: chars=${txt.length}`);
      assert.ok(sc.totalMatches >= 60);
      const parsed = parseRuneContext(txt);
      assert.equal(parsed.valid, true, `search@${budget}: ${JSON.stringify(parsed.diagnostics)}`);
      assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt);
      const payload = parsed.document.packetPayload;
      assert.ok(payload, `search@${budget} must preserve @PACKET_PAYLOAD`);
      assert.equal(payload.query, 'Turbine');
      assert.ok(payload.totalMatches >= 60);
      assert.ok(Array.isArray(payload.results) && payload.results.length >= 1, `search@${budget} must retain >=1 result`);
      assert.equal(payload.count, payload.results.length);
      assert.equal(sc.returnedCount, payload.results.length);
    }

    // 3. open includes paging hint in packet text when hasMore=true
    const openRes = await callTool(mcp, 'odin_huginn', {
      action: 'open',
      entity: 'DOC-001',
      maxChars: 140,
      offsetChars: 0,
    }, 20);
    const openTxt = openRes.content[0].text;
    const openSc = openRes.structuredContent;
    assert.equal(openSc.hasMore, true);
    assert.equal(openSc.nextOffsetChars, 140);
    assert.ok(openTxt.includes('nextOffsetChars'), 'open packet text must include nextOffsetChars paging hint');
    assert.ok(openTxt.includes('totalChars'), 'open packet text must include totalChars paging hint');
    assert.ok(openTxt.includes('hasMore'), 'open packet text must include hasMore paging hint');
    const openParsed = parseRuneContext(openTxt);
    assert.equal(openParsed.valid, true, JSON.stringify(openParsed.diagnostics));
    assert.equal(serializeRuneContext(openParsed.document, { header: '@RUNE_CONTEXT' }), openTxt);

    // 4. ask honors caller maxTokens
    for (const askBudget of [250, 400]) {
      const askRes = await callTool(mcp, 'odin_huginn', {
        action: 'ask',
        query: 'Who locked the turbine room gate?',
        maxTokens: askBudget,
      }, 30 + askBudget);
      const askTxt = askRes.content[0].text;
      const askSc = askRes.structuredContent;
      assert.equal(askSc.ok, true);
      assert.equal(askSc.maxTokens, askBudget);
      assert.ok(askSc.tokensOut <= askBudget, `ask@${askBudget}: tokensOut=${askSc.tokensOut}`);
      assert.ok(askTxt.length <= askBudget * 4, `ask@${askBudget}: chars=${askTxt.length}`);
      assert.equal(parseRuneContext(askTxt).valid, true, `ask@${askBudget}`);
    }
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Bug 6.5-6.6: compact proposal_staging @SHADOW at 150/250/299 & Delta size guard (delta_not_smaller fallback)', async () => {
  const dir = makeTempDir('odin-b6-prop-delta-');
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
      card: { nuid: 'ENT-TINY', title: 'Tiny Valve', sig: 'FAC', type: 'FAC', fields: { status: 'ok' }, content: 'Tiny Valve ok.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'PSG-REF', title: 'Ref Log', sig: 'SEC', type: 'SEC', tags: ['yggdrasil-passage'], content: 'Tiny Valve checked.' },
    });
    session.persistVault();

    const r1 = await callTool(mcp, 'odin_muninn', { action: 'context', focalEntity: 'ENT-TINY', maxTokens: 1200 }, 1);
    const digest = r1.structuredContent.packetMeta.contentHash;
    const r1Rev = r1.structuredContent.packetMeta.contextRevision;

    // Bug 6.5: Proposal replies at 150, 250, 299 keep BOTH @PACKET_META and compact proposal_staging @SHADOW
    for (const budget of [150, 250, 299]) {
      const pRes = await callTool(mcp, 'odin_muninn', {
        action: 'stage_proposal',
        proposal: {
          origin: 'agent:compact',
          parentEnvelopeDigest: digest,
          targetScope: 'ENT-TINY',
          candidates: [{ id: `cp-${budget}`, targetNuid: 'ENT-TINY', claim: 'Verified.', evidenceRefs: ['PSG-REF'] }],
          riskFlags: [],
        },
        maxTokens: budget,
      }, 10 + budget);
      const txt = pRes.content[0].text;
      assert.ok(txt.includes('@PACKET_META '), `proposal@${budget} must keep @PACKET_META`);
      assert.ok(txt.includes('@SHADOW '), `proposal@${budget} must keep @SHADOW`);
      assert.ok(pRes.structuredContent.tokensOut <= budget, `proposal@${budget}: tokensOut=${pRes.structuredContent.tokensOut}`);
      assert.ok(txt.length <= budget * 4, `proposal@${budget}: chars=${txt.length}`);
      const parsed = parseRuneContext(txt);
      assert.equal(parsed.valid, true, `proposal@${budget}: ${JSON.stringify(parsed.diagnostics)}`);
      assert.equal(parsed.document.shadowBlock?.purpose, 'proposal_staging', `proposal@${budget} shadow purpose`);
      assert.equal(parsed.document.shadowBlock?.fields.commitOpsCount, '0', `proposal@${budget} commitOpsCount=0`);
      assert.equal(serializeRuneContext(parsed.document, { header: '@RUNE_CONTEXT' }), txt, `proposal@${budget} round-trip`);
    }

    // Bug 6.6: Tiny 1-node world where adding node+link has delta >= full triggers clean delta_not_smaller fallback
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-ADDED', title: 'Added Sensor', sig: 'FAC', type: 'FAC', fields: { status: 'online' }, content: 'Added Sensor online.' },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: { id: 'L-TA', sourceNuid: 'ENT-TINY', targetNuid: 'ENT-ADDED', relationshipType: 'monitors', direction: 'forward', axis: 'causal' },
    });
    const fbRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-TINY',
      deliveryMode: 'delta',
      fromRevision: r1Rev,
      maxTokens: 1600,
    }, 400);
    assert.equal(fbRes.structuredContent.ok, true);
    assert.equal(fbRes.structuredContent.deliveryMode, 'full');
    assert.equal(fbRes.structuredContent.fallbackToFull, true);
    assert.equal(fbRes.structuredContent.fallbackReason, 'delta_not_smaller');
    assert.equal(parseRuneContext(fbRes.content[0].text).valid, true);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Bug 6.7: proposalShadowSidecar per-entry schema sanitization drops malformed entries while preserving valid siblings', async () => {
  const dir = makeTempDir('odin-b6-sidecar-');
  const queueFile = path.join(dir, 'odin-proposal-shadow-queue.json');
  try {
    const seededSession = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    seededSession.persistVault();
    seededSession.close();
    const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    const mixedQueue = {
      schemaVersion: 1,
      canonWrite: false,
      commitOpsCount: 0,
      entries: [
        {
          origin: 'agent:good',
          status: 'staged',
          parentEnvelopeDigest: '0123456789abcdef',
          targetScope: 'ENT-A',
          candidates: [{ id: 'ok-1', targetNuid: 'ENT-A', claim: 'Valid entry.', evidenceRefs: ['PSG-1'] }],
          riskFlags: [],
          quarantineReasons: [],
          commitOpsCount: 9,
          _evil: 'drop',
        },
        {
          // missing origin
          status: 'staged',
          parentEnvelopeDigest: '0123456789abcdef',
          targetScope: 'ENT-A',
          candidates: [{ evidenceRefs: ['PSG-1'] }],
        },
        {
          // bad status
          origin: 'agent:bad-status',
          status: 'committed',
          parentEnvelopeDigest: '0123456789abcdef',
          targetScope: 'ENT-A',
          candidates: [{ evidenceRefs: ['PSG-1'] }],
        },
        {
          // non-array evidenceRefs
          origin: 'agent:bad-refs',
          status: 'quarantined',
          parentEnvelopeDigest: '0123456789abcdef',
          targetScope: 'ENT-A',
          candidates: [{ evidenceRefs: 'PSG-1' }],
        },
      ],
    };
    fs.writeFileSync(queueFile, `${JSON.stringify(mixedQueue)}\n`, 'utf8');

    const loaded = loadProposalShadowSidecar(queueFile);
    assert.ok(loaded);
    assert.equal(loaded.droppedMalformedCount, 3);
    assert.equal(loaded.entries.length, 1);
    assert.equal(loaded.entries[0].origin, 'agent:good');
    assert.equal(loaded.entries[0].commitOpsCount, 0);
    assert.equal(loaded.entries[0]._evil, undefined);

    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const listRes = await callTool(mcp, 'odin_muninn', {
        action: 'list_proposals',
        maxTokens: 2048,
      }, 1);
      assert.equal(listRes.structuredContent.ok, true);
      assert.equal(listRes.structuredContent.queuedCount, 1);
      assert.equal(listRes.structuredContent.proposals[0].commitOpsCount, 0);
      assert.equal(listRes.structuredContent.proposals[0]._evil, undefined);
      assert.equal(parseRuneContext(listRes.content[0].text).valid, true);
      assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore);
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function buildMultiSectionSpecDoc() {
  const markers = [
    'SEC-01', 'SEC-1', 'SEC-05', 'SEC-09', 'SEC-13', 'SEC-17',
    'SEC-170', 'SEC-21', 'SEC-25', 'SEC-29', 'SEC-33', 'SEC-37',
  ];
  const fillerSentence =
    'Standard telemetry cadence remains nominal across all relay junctions during routine operational monitoring and calibration reviews. ';
  // ~7.2 KB per section * 12 sections ≈ ~87 KB
  const filler = fillerSentence.repeat(55);
  const sections = markers.map((marker, idx) => {
    const special =
      marker === 'SEC-21'
        ? 'Primary diagnostic run recorded sweep 48 with stable harmonics. '
        : marker === 'SEC-25'
          ? 'Extended diagnostic run recorded sweep 480 with nominal damping. '
          : '';
    return `# Section ${idx + 1} Reference\n\nSection marker ${marker} identifies this section uniquely. ${special}\n\n${filler}\n`;
  });
  return { doc: sections.join('\n'), markers };
}

test('Retrieval Gap 1: mixed keyword/NL queries, whole-token boundaries, and numeric pairs on ~87KB doc', async () => {
  const dir = makeTempDir('odin-gap1-87k-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const { doc, markers } = buildMultiSectionSpecDoc();
    assert.ok(doc.length >= 80000 && doc.length <= 100000, `Expected ~87KB doc, got ${doc.length}`);
    const chunks = splitMarkdownByHeadings(doc);
    assert.equal(chunks.length, 12);

    const ingestRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'OpsManual87K',
      prose: doc,
      splitByHeadings: true,
    }, 1);
    assert.equal(ingestRes.structuredContent.ok, true);
    assert.equal(ingestRes.structuredContent.passageNuids.length, 12);
    const nuidByMarker = new Map();
    for (let i = 0; i < markers.length; i += 1) {
      nuidByMarker.set(markers[i], ingestRes.structuredContent.passageNuids[i]);
    }
    const sec17Nuid = nuidByMarker.get('SEC-17');
    const sec170Nuid = nuidByMarker.get('SEC-170');
    const sec1Nuid = nuidByMarker.get('SEC-1');
    const sweep48Nuid = nuidByMarker.get('SEC-21');
    const sweep480Nuid = nuidByMarker.get('SEC-25');

    session.persistVault();
    const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

    // 1. Keyword + NL queries for every marker / SEC-17 at both maxTokens 4000 and 1200
    const sec17Queries = [
      'SEC-17',
      'section marker SEC-17',
      'Section marker SEC-17 identifies this section uniquely',
      'What does section marker SEC-17 say?',
      'Which section has marker SEC-17?',
      'Tell me about SEC-17',
    ];
    let reqId = 10;
    for (const budget of [4000, 1200]) {
      for (const query of sec17Queries) {
        const res = await callTool(mcp, 'odin_muninn', {
          action: 'context',
          query,
          maxTokens: budget,
        }, reqId++);
        assert.equal(res.structuredContent.ok, true, `${query}@${budget}`);
        assert.equal(
          res.structuredContent.passages[0]?.passageId,
          sec17Nuid,
          `Expected SEC-17 #1 for "${query}"@${budget}, got ${res.structuredContent.passages[0]?.passageId}`,
        );
      }
      // All 12 markers rank #1 for both keyword and NL question queries
      for (const marker of markers) {
        const expected = nuidByMarker.get(marker);
        const kw = await callTool(mcp, 'odin_muninn', { action: 'context', query: marker, maxTokens: budget }, reqId++);
        assert.equal(kw.structuredContent.passages[0]?.passageId, expected, `kw ${marker}@${budget}`);
        const nl = await callTool(mcp, 'odin_muninn', {
          action: 'context',
          query: `What does section marker ${marker} say?`,
          maxTokens: budget,
        }, reqId++);
        assert.equal(nl.structuredContent.passages[0]?.passageId, expected, `nl ${marker}@${budget}`);
      }
    }

    // 2. Whole-token boundary: SEC-1 must rank SEC-1 #1 (never SEC-17 or SEC-170)
    const sec1Res = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'SEC-1',
      maxTokens: 1200,
    }, reqId++);
    assert.equal(sec1Res.structuredContent.passages[0]?.passageId, sec1Nuid);
    const engine = session.getEngine();
    const sec1Matches = engine.queries.card
      .search({ observer: 'creator:tester', role: 'creator', query: 'SEC-1', match: 'terms' });
    const sec1PassageOnly = sec1Matches
      .filter((c) => (c.tags ?? []).includes('yggdrasil-passage'))
      .map((c) => c.nuid);
    assert.deepEqual(sec1PassageOnly, [sec1Nuid], `SEC-1 must match only SEC-1 passage, got ${JSON.stringify(sec1PassageOnly)}`);
    assert.ok(!sec1PassageOnly.includes(sec17Nuid), 'SEC-1 must not match SEC-17');
    assert.ok(!sec1PassageOnly.includes(sec170Nuid), 'SEC-1 must not match SEC-170');

    // 3. Code+number pair: "sweep 48" must rank SEC-21 (#1) strictly ahead of SEC-25 ("sweep 480")
    //    (SEC-25 may appear lower in the tail only because it shares the generic word "sweep".)
    const sweepRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'sweep 48',
      maxTokens: 1200,
    }, reqId++);
    assert.equal(sweepRes.structuredContent.passages[0]?.passageId, sweep48Nuid);
    const sweepCards = engine.queries.card
      .search({ observer: 'creator:tester', role: 'creator', query: 'sweep 48', match: 'terms' });
    const sweepPassages = sweepCards
      .filter((c) => (c.tags ?? []).includes('yggdrasil-passage'))
      .map((c) => c.nuid);
    assert.equal(sweepPassages[0], sweep48Nuid);
    const sweep480Idx = sweepPassages.indexOf(sweep480Nuid);
    assert.ok(sweep480Idx === -1 || sweep480Idx > 0, 'sweep 480 must never outrank sweep 48');

    // 4. Zero canon writes across all reads
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Retrieval Gap 1 & 2: odin_huginn search NL parity and odin_huginn open sourceEnd slice', async () => {
  const dir = makeTempDir('odin-gap1-huginn-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const doc = [
      '# Section 1 Reference',
      'Section marker SEC-01 identifies this section uniquely. Routine notes alpha beta gamma.',
      '# Section 2 Reference',
      'Section marker SEC-17 identifies this section uniquely. Target notes delta epsilon zeta.',
      '# Section 3 Reference',
      'Section marker SEC-170 identifies this section uniquely. Decoy notes eta theta iota.',
    ].join('\n\n');
    const ingestRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'HuginnDoc',
      prose: doc,
      splitByHeadings: true,
    }, 1);
    const sec17Nuid = ingestRes.structuredContent.passageNuids[1];

    const searchRes = await callTool(mcp, 'odin_huginn', {
      action: 'search',
      query: 'Which section has marker SEC-17?',
    }, 2);
    assert.equal(searchRes.structuredContent.ok, true);
    const searchLids = searchRes.structuredContent.lids;
    assert.ok(searchLids.length >= 1);
    const topLid = searchLids[0];
    assert.ok(
      topLid.nuid === sec17Nuid || /\bSEC-17\b/.test(String(topLid.title ?? '')),
      `Expected #1 hit to be SEC-17 passage or extracted SEC-17 card, got ${JSON.stringify(topLid)}`,
    );
    assert.ok(searchLids.some((l) => l.nuid === sec17Nuid), 'SEC-17 passage must be in search results');
    const sec170Nuid = ingestRes.structuredContent.passageNuids[2];
    const sec170SearchIdx = searchLids.findIndex((l) => l.nuid === sec170Nuid);
    const sec17SearchIdx = searchLids.findIndex((l) => l.nuid === sec17Nuid);
    assert.ok(sec170SearchIdx === -1 || sec170SearchIdx > sec17SearchIdx, 'SEC-170 must rank strictly below SEC-17');
    const engineHuginn = session.getEngine();
    const huginnPassageHits = engineHuginn.queries.card
      .search({ observer: 'creator:tester', role: 'creator', query: 'Which section has marker SEC-17?', match: 'terms' })
      .filter((c) => (c.tags ?? []).includes('yggdrasil-passage'))
      .map((c) => c.nuid);
    assert.equal(huginnPassageHits[0], sec17Nuid);
    // Standalone identifier SEC-17 must NOT falsely match SEC-170
    const idOnlyHits = engineHuginn.queries.card
      .search({ observer: 'creator:tester', role: 'creator', query: 'SEC-17', match: 'terms' })
      .filter((c) => (c.tags ?? []).includes('yggdrasil-passage'))
      .map((c) => c.nuid);
    assert.deepEqual(idOnlyHits, [sec17Nuid], `SEC-17 must match only SEC-17 passage, got ${JSON.stringify(idOnlyHits)}`);
    const parsedSearch = parseRuneContext(searchRes.content[0].text);
    assert.equal(parsedSearch.valid, true, JSON.stringify(parsedSearch.diagnostics));
    assert.equal(parsedSearch.document.packetPayload?.results?.[0]?.nuid, topLid.nuid);

    // Non-existent SEC-1 must NOT falsely match SEC-17 or SEC-170
    const missRes = await callTool(mcp, 'odin_huginn', {
      action: 'search',
      query: 'SEC-1',
    }, 3);
    assert.equal(missRes.structuredContent.lids.length, 0);

    // odin_huginn open emits sourceStart: offset and sourceEnd: offset + slice.length
    const openRes = await callTool(mcp, 'odin_huginn', {
      action: 'open',
      entity: sec17Nuid,
      offsetChars: 10,
      maxTokens: 1200,
    }, 4);
    assert.equal(openRes.structuredContent.ok, true);
    const parsedOpen = parseRuneContext(openRes.content[0].text);
    assert.equal(parsedOpen.valid, true, JSON.stringify(parsedOpen.diagnostics));
    const openItem = parsedOpen.document.packetPayload?.passages?.[0];
    assert.ok(openItem);
    assert.equal(openItem.sourceStart, 10);
    assert.equal(openItem.sourceEnd, 10 + openItem.text.length);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Retrieval Gap 2: sourceEnd round-trip, prefix-trim retention, contentHash sensitivity, delta reconstruction & legacy parse', async () => {
  const dir = makeTempDir('odin-gap2-sourceend-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    const doc = [
      '# Alpha Intake',
      'Section marker SEC-10 documents intake valve pressure calibration. ' +
        'Additional reference measurements confirm steady-state flow across primary and backup lines. '.repeat(12),
      '# Beta Exhaust',
      'Section marker SEC-20 documents exhaust damper alignment and baseline checks.',
    ].join('\n\n');
    const chunks = splitMarkdownByHeadings(doc);
    assert.equal(chunks.length, 2);

    const ingestRes = await callTool(mcp, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'SpanSpec',
      prose: doc,
      splitByHeadings: true,
    }, 1);
    const p1Nuid = ingestRes.structuredContent.passageNuids[0];
    const p2Nuid = ingestRes.structuredContent.passageNuids[1];

    // 1. Untruncated context preserves exact sourceStart/sourceEnd matching doc.slice
    const ctx1 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'SEC-20',
      maxTokens: 1600,
    }, 2);
    assert.equal(ctx1.structuredContent.ok, true);
    const parsed1 = parseRuneContext(ctx1.content[0].text);
    assert.equal(parsed1.valid, true, JSON.stringify(parsed1.diagnostics));
    const scP2 = ctx1.structuredContent.passages[0];
    const wireP2 = parsed1.document.packetPayload.passages[0];
    assert.equal(scP2.sourceStart, chunks[1].sourceStart);
    assert.equal(scP2.sourceEnd, chunks[1].sourceEnd);
    assert.equal(wireP2.sourceStart, chunks[1].sourceStart);
    assert.equal(wireP2.sourceEnd, chunks[1].sourceEnd);
    assert.equal(doc.slice(wireP2.sourceStart, wireP2.sourceEnd), wireP2.text);
    // Canonical alphabetical key order check
    assert.deepEqual(Object.keys(wireP2), ['passageId', 'sourceEnd', 'sourceStart', 'sourceTitle', 'text']);

    // 2. Prefix-trimmed context under tight maxTokens keeps the card's FULL sourceEnd with truncated: true
    const tight = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      query: 'SEC-10',
      maxTokens: 320,
    }, 3);
    assert.equal(tight.structuredContent.ok, true);
    assert.equal(tight.structuredContent.truncated, true);
    const parsedTight = parseRuneContext(tight.content[0].text);
    assert.equal(parsedTight.valid, true, JSON.stringify(parsedTight.diagnostics));
    assert.equal(tight.structuredContent.passages[0].sourceStart, chunks[0].sourceStart);
    assert.equal(tight.structuredContent.passages[0].sourceEnd, chunks[0].sourceEnd);
    assert.equal(parsedTight.document.packetPayload.passages[0].sourceEnd, chunks[0].sourceEnd);
    assert.ok(tight.structuredContent.passages[0].text.length < chunks[0].text.length);

    // 3. Delta(r1 -> r2) preserves sourceEnd byte-identically
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-D-FOCAL', title: 'Span Hub', sig: 'FAC', type: 'FAC', fields: { status: 'nominal' }, content: 'Span Hub monitors valves.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-D-NB1', title: 'Neighbor One', sig: 'FAC', type: 'FAC', fields: { status: 'nominal' }, content: 'Neighbor One.' },
    });
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: { nuid: 'ENT-D-NB2', title: 'Neighbor Two', sig: 'FAC', type: 'FAC', fields: { status: 'nominal' }, content: 'Neighbor Two.' },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: { id: 'L-DH1', sourceNuid: 'ENT-D-FOCAL', targetNuid: 'ENT-D-NB1', relationshipType: 'monitors', direction: 'forward', axis: 'causal' },
    });
    engine.commands.link.create({
      actor: 'creator:tester',
      mode: 'discovery',
      link: { id: 'L-DH2', sourceNuid: 'ENT-D-FOCAL', targetNuid: 'ENT-D-NB2', relationshipType: 'monitors', direction: 'forward', axis: 'causal' },
    });
    const r1 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-D-FOCAL',
      query: 'SEC-20',
      maxTokens: 2048,
    }, 4);
    const r1Rev = r1.structuredContent.packetMeta.contextRevision;
    const r1Doc = parseRuneContext(r1.content[0].text).document;
    assert.equal(r1Doc.packetPayload.passages[0].sourceEnd, chunks[1].sourceEnd);

    // Mutate only a non-passage field to trigger r2 delta while retaining p2 passage verbatim
    engine.commands.card.update({
      actor: 'creator:tester',
      mode: 'discovery',
      nuid: 'ENT-D-FOCAL',
      patch: { fields: { status: 'active' } },
    });
    const deltaRes = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-D-FOCAL',
      query: 'SEC-20',
      deliveryMode: 'delta',
      fromRevision: r1Rev,
      maxTokens: 2048,
    }, 5);
    const fullR2 = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-D-FOCAL',
      query: 'SEC-20',
      maxTokens: 2048,
    }, 6);
    if (deltaRes.structuredContent.deliveryMode === 'delta') {
      const deltaDoc = parseRuneContext(deltaRes.content[0].text).document;
      const reconstructed = applyRuneContextDelta(r1Doc, deltaDoc);
      assert.equal(
        serializeRuneContext(reconstructed, { header: '@RUNE_CONTEXT' }),
        fullR2.content[0].text,
        'Delta reconstruction must be byte-identical and preserve sourceEnd',
      );
      assert.equal(reconstructed.packetPayload.passages[0].sourceEnd, chunks[1].sourceEnd);
    } else {
      assert.equal(fullR2.structuredContent.passages[0].sourceEnd, chunks[1].sourceEnd);
    }

    // 4. contentHash changes when source_end changes on the passage card
    const hashBefore = fullR2.structuredContent.packetMeta.contentHash;
    const p2Card = session.findVisibleCardByRef(p2Nuid, 'creator:tester', 'creator');
    engine.commands.card.update({
      actor: 'creator:tester',
      mode: 'discovery',
      nuid: p2Nuid,
      patch: { fields: { ...p2Card.fields, source_end: chunks[1].sourceEnd + 1 } },
    });
    const afterSpanEdit = await callTool(mcp, 'odin_muninn', {
      action: 'context',
      focalEntity: 'ENT-D-FOCAL',
      query: 'SEC-20',
      maxTokens: 2048,
    }, 7);
    assert.notEqual(afterSpanEdit.structuredContent.packetMeta.contentHash, hashBefore, 'contentHash must depend on sourceEnd');

    // 5. Legacy @RUNE_CONTEXT 1 packet without sourceEnd still parses valid: true
    const legacyNoSourceEnd = fullR2.content[0].text.replace(`"sourceEnd":${chunks[1].sourceEnd},`, '');
    assert.ok(!legacyNoSourceEnd.includes('"sourceEnd"'));
    const legacyParsed = parseRuneContext(legacyNoSourceEnd);
    assert.equal(legacyParsed.valid, true, JSON.stringify(legacyParsed.diagnostics));
    assert.equal(legacyParsed.diagnostics.length, 0);
    assert.ok(p1Nuid);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Retrieval Gap 1: Heimdall DF isolation prevents sealed passages from shifting visible rankings or contentHash', async () => {
  const runScenario = async (includeSealed) => {
    const dir = makeTempDir('odin-gap1-df-');
    const session = createHeadlessOdinSession({
      dataRootDir: dir,
      skipLockfile: true,
      security: { maxRole: 'player', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-VIS-1',
          title: 'Public Alpha',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'pub.md', source_start: 0, source_end: 40 },
          content: 'Section marker SEC-17 describes turbine flow baseline.',
        },
      });
      engine.commands.card.create({
        actor: 'creator:tester',
        mode: 'discovery',
        card: {
          nuid: 'PSG-VIS-2',
          title: 'Public Beta',
          sig: 'SEC',
          type: 'SEC',
          tags: ['yggdrasil-passage'],
          fields: { source_title: 'pub.md', source_start: 41, source_end: 90 },
          content: 'Routine turbine inspection notes for manifold bay.',
        },
      });
      for (let i = 0; i < 6; i += 1) {
        engine.commands.card.create({
          actor: 'creator:tester',
          mode: 'discovery',
          card: includeSealed
            ? {
                nuid: `PSG-SEAL-${i}`,
                title: `Sealed ${i}`,
                sig: 'SEC',
                type: 'SEC',
                tags: ['yggdrasil-passage'],
                boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
                fields: { source_title: 'secret.md', source_start: i * 50, source_end: i * 50 + 40 },
                content: 'Section marker SEC-17 SEALED_DF_CANARY turbine inspection.',
              }
            : {
                nuid: `PSG-PAD-${i}`,
                title: `Unrelated ${i}`,
                sig: 'SEC',
                type: 'SEC',
                tags: ['yggdrasil-passage'],
                fields: { source_title: 'other.md', source_start: i * 50, source_end: i * 50 + 40 },
                content: 'Completely unrelated archive catalog entry about masonry.',
              },
        });
      }
      const res = await callTool(mcp, 'odin_muninn', {
        action: 'context',
        query: 'What does SEC-17 turbine inspection say?',
        observer: 'player:alice',
        role: 'player',
        maxTokens: 1200,
      }, 1);
      assert.equal(res.structuredContent.ok, true);
      assert.ok(!res.content[0].text.includes('SEALED_DF_CANARY'));
      return {
        passageIds: res.structuredContent.passages.map((p) => p.passageId),
        contentHash: res.structuredContent.packetMeta.contentHash,
        text: res.content[0].text,
      };
    } finally {
      session.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };

  const withoutSealed = await runScenario(false);
  const withSealed = await runScenario(true);
  assert.deepEqual(withSealed.passageIds, withoutSealed.passageIds);
  assert.equal(withSealed.contentHash, withoutSealed.contentHash);
  assert.equal(withSealed.text, withoutSealed.text);
});
