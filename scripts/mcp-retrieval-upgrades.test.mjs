// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/mcp-retrieval-upgrades.test.mjs | @lang: javascript | @theory: Phase M1 Packet Envelope & Retrieval Exit Gate
// @intent: Verify shared @RUNE_CONTEXT 1 @PACKET_META/@PACKET_PAYLOAD round-trip, hard whole-block maxTokens + chars <= maxTokens*4 budget at 64/150/1200, passage-only retrieval + blob fallback, confirmed no-question focal-card rule, tokensIn/tokensOut accounting, dual-locale replay hash parity, and zero canon writes.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LORE_CONTEXT_VERSION,
  parseRuneContext,
  serializeRuneContext,
} from '../packages/core/dist/index.js';
import { computeExtendedWorkspaceContentHash } from '../packages/core-store-json/dist/index.js';
import { estimateTokenCount } from '../packages/linguistics/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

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
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(path.join(REPO_ROOT, 'packages/mcp/dist/index.js'))};
    import { parseRuneContext } from ${JSON.stringify(path.join(REPO_ROOT, 'packages/core/dist/index.js'))};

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
