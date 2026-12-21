// @target: /scripts/phase3d-tracery.test.mjs | @lang: javascript | @theory: Formal Grammars, Grounded Realization & Phonetic Agreement
// @intent: Verify Phase 3D (3D.1-3D.3): realizeEvidencePacket & MCP exposure, behold removal & 4 domain-neutral registers, integer milli thresholds, dead extractCardSourceDocs removal, phonetic MODIFIERS.a, and nested bracket parsing.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  DEFAULT_ODIN_TRACERY_GRAMMAR,
  SCORED_SENTENCE_THRESHOLDS_MILLI,
  buildYggdrasilTraceryGrammar,
  expandTraceryGrammar,
  realizeEvidencePacket,
  selectRegisterFromRspModulation,
  synthesizeScoredSentence,
} from '../packages/linguistics/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('3D.1: realizeEvidencePacket cites [F1]/[S:...], preserves [TBD], abstains, and varies register by rspModulation', () => {
  const basePacket = {
    facts: [
      { id: 'F1', nuid: 'N1', line: 'Coolant loop stabilizes at 310K.', sourceSpanId: 'sp-alpha', salienceMilli: 820 },
      { id: 'F2', nuid: 'N2', line: 'Backup valve timing is [TBD].', sourceSpanId: 'sp-beta', salienceMilli: 640 },
    ],
    spans: [
      { id: 'sp-alpha', nuid: 'N1', title: 'Loop Spec', text: 'Thermal sensor log confirmed 310K steady state.' },
      { id: 'sp-beta', nuid: 'N2', title: 'Valve Note', text: 'Timing remains [TBD] pending calibration.' },
    ],
    hypotheses: [{ id: 'H1', line: 'Seal wear explains minor pressure drift.' }],
    gaps: ['Calibration schedule missing'],
    tokenBudget: 600,
    estimatedTokens: 120,
    packetHash: 'pkt3d100',
  };

  const analytical = realizeEvidencePacket({
    ...basePacket,
    hypotheses: [],
    rspModulation: { equilibriumStressMilli: 200, directorTensionMilli: 200, mctsExplorationMilli: 300, shouldTriggerVerificationAudit: false, shouldSuppressLowPriorityTbd: false },
  });
  assert.equal(analytical.register, 'analytical');
  assert.equal(analytical.abstained, false);
  assert.match(analytical.text, /\[F1\]/);
  assert.match(analytical.text, /\[S:sp-alpha\]/);
  assert.match(analytical.text, /\[TBD\]/);

  const audit = realizeEvidencePacket({
    ...basePacket,
    rspModulation: { equilibriumStressMilli: 720, directorTensionMilli: 400, mctsExplorationMilli: 300, shouldTriggerVerificationAudit: true, shouldSuppressLowPriorityTbd: false },
  });
  assert.equal(audit.register, 'audit');
  assert.match(audit.text, /Verification audit/);

  const concise = realizeEvidencePacket({
    ...basePacket,
    rspModulation: { equilibriumStressMilli: 300, directorTensionMilli: 750, mctsExplorationMilli: 300, shouldTriggerVerificationAudit: false, shouldSuppressLowPriorityTbd: true },
  });
  assert.equal(concise.register, 'concise');

  const exploratory = realizeEvidencePacket({
    ...basePacket,
    rspModulation: { equilibriumStressMilli: 200, directorTensionMilli: 200, mctsExplorationMilli: 750, shouldTriggerVerificationAudit: false, shouldSuppressLowPriorityTbd: false },
  });
  assert.equal(exploratory.register, 'exploratory');
  assert.match(exploratory.text, /Working synthesis/);
  assert.match(exploratory.text, /\[H1\]/);

  const emptyPacket = {
    facts: [],
    spans: [],
    hypotheses: [],
    gaps: ['No visible card matched "missing"'],
    tokenBudget: 600,
    estimatedTokens: 0,
    packetHash: 'pkt00000',
  };
  const empty = realizeEvidencePacket(emptyPacket);
  assert.equal(empty.abstained, true);
  assert.match(empty.text, /\[TBD\]/);
  assert.equal(selectRegisterFromRspModulation(emptyPacket), 'analytical');
});

test('3D.1: MCP odin_muninn action="realize" returns grounded EvidencePacket prose without leaking sealed cards', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3d-mcp-'));
  const creatorSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const creatorMcp = createOdinMcpServer(creatorSession);
  try {
    await callTool(creatorMcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Solar Array Alpha',
      sig: 'SYS',
      content: 'Solar Array Alpha outputs 42 kW nominal. Maintenance interval is [TBD].',
    });
    await callTool(creatorMcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Sealed Solar Override',
      sig: 'SYS',
      content: 'LEAK_SEALED_3D_OVERRIDE',
      boundaryState: 'sealed',
      clearance: 'author-only',
    });
  } finally {
    creatorMcp.close();
  }

  const extSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const extMcp = createOdinMcpServer(extSession);
  try {
    const res = await callTool(extMcp, 10, 'odin_muninn', {
      action: 'realize',
      focalEntity: 'Solar Array Alpha',
      asObserver: 'external:reader',
      asRole: 'external',
    });
    assert.equal(res.result.structuredContent.ok, true);
    assert.equal(res.result.structuredContent.realized.abstained, false);
    assert.match(res.result.content[0].text, /@RUNE_CONTEXT 1/);
    assert.match(res.result.content[0].text, /\[S:/);
    assert.match(res.result.content[0].text, /\[TBD\]/);
    assert.doesNotMatch(JSON.stringify(res), /LEAK_SEALED_3D_OVERRIDE/);
  } finally {
    extMcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('3D.2: behold excluded from Tracery INTJ pools and 4 domain-neutral origin registers present', () => {
  const gram = buildYggdrasilTraceryGrammar();
  assert.equal(gram.ygg_intj.includes('behold'), false, 'ygg_intj must not include archaic "behold"');
  assert.equal(gram.origin.length, 4, 'buildYggdrasilTraceryGrammar origin must expose 4 templates');

  for (let seed = 1; seed <= 25; seed += 1) {
    const synth = synthesizeScoredSentence({ focusTerm: 'oak', seed, includeInterjection: true });
    assert.doesNotMatch(synth.text, /\bbehold\b/i);
  }

  assert.equal(DEFAULT_ODIN_TRACERY_GRAMMAR.origin.length, 4);
  assert.ok(DEFAULT_ODIN_TRACERY_GRAMMAR.register_analytical);
  assert.ok(DEFAULT_ODIN_TRACERY_GRAMMAR.register_concise);
  assert.ok(DEFAULT_ODIN_TRACERY_GRAMMAR.register_audit);
  assert.ok(DEFAULT_ODIN_TRACERY_GRAMMAR.register_exploratory);
});

test('3D.3: integer milli thresholds, dead extractCardSourceDocs removed, phonetic MODIFIERS.a, nested brackets', () => {
  const vals = Object.values(SCORED_SENTENCE_THRESHOLDS_MILLI);
  assert.equal(vals.length, 4);
  for (const v of vals) {
    assert.ok(Number.isInteger(v) && v >= 0 && v <= 1000, `Expected int milli threshold, got ${v}`);
  }

  const src = fs.readFileSync(path.resolve('packages/linguistics/src/traceryEngine.ts'), 'utf8');
  assert.equal(src.includes('function extractCardSourceDocs'), false, 'Dead extractCardSourceDocs must be deleted');

  // Phonetic a/an cases
  const cases = [
    ['hour', 'an hour'],
    ['honest', 'an honest'],
    ['university', 'a university'],
    ['one', 'a one'],
    ['one-way street', 'a one-way street'],
    ['apple', 'an apple'],
    ['system', 'a system'],
    ['unusual case', 'an unusual case'],
    ['MRI scan', 'an MRI scan'],
    ['URL', 'a URL'],
  ];
  for (const [word, expected] of cases) {
    const res = expandTraceryGrammar({ term: word, origin: '#term.a#' }, 'origin', 1);
    assert.equal(res.text, expected, `Expected MODIFIERS.a("${word}") === "${expected}", got "${res.text}"`);
  }

  // Nested bracket variable actions must not truncate at inner ']'
  const nestedTbd = expandTraceryGrammar({ origin: '[note:status [TBD] pending]#note#' }, 'origin', 1);
  assert.equal(nestedTbd.text, 'status [TBD] pending');

  const nestedPush = expandTraceryGrammar({ origin: '[outer:[inner:ok]#inner#]#outer#' }, 'origin', 1);
  assert.equal(nestedPush.text, 'ok');
});
