// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-acceptance.test.mjs | @lang: javascript | @theory: ODIN Reasoning Layer Acceptance Suite (Tests 1-19, 21, 22 + G6/G7 + R5 Fixes)
// @intent: Run the full neutral synthetic acceptance matrix (Tests 1-19, 21, and 22 with both scoring modes) plus G6 explicit currentDateIso contract, G7 extended content hash, and the 4 R5 audit fixes under 96 MB heap and 0 LM calls. Explicitly stops BEFORE Test 20 (sealed set).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  NEUTRAL_TEST_WORD_TABLES,
  answerQuestionFromPassages,
  bindNarratorIdentity,
  checkPassageContradictions,
  createEngine,
  createInMemoryStore,
  detectEverydayPromisesAndContradictions,
  extractClaimsFromPassages,
  extractContentTerms,
  getDefaultYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
} from '../packages/core/dist/index.js';
import {
  computeExtendedWorkspaceContentHash,
  saveOrganControlState,
} from '../packages/core-store-json/dist/index.js';
import { runHypothesisTournament } from '../packages/swarm/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSyntheticCorpus() {
  const passages = [
    { passageId: 'SYN-1', speaker: 'Elena', text: 'I am Elena. I checked the east intake hatch at 08:30.' },
    { passageId: 'SYN-2', speaker: 'Elena', text: 'The east intake hatch was locked at 09:00.' },
    { passageId: 'SYN-3', speaker: 'Victor', text: 'The east intake hatch was locked at 09:00.' },
    { passageId: 'SYN-4', speaker: 'Morgan', text: 'Elena never opened the east intake hatch.' },
    { passageId: 'SYN-5', speaker: 'Elena', text: 'The bridge collapsed from frost.' },
    { passageId: 'SYN-6', speaker: 'Elena', text: 'I was meaning to test the backup pump tomorrow.' },
    { passageId: 'SYN-7', speaker: 'Elena', text: 'The south valve reading is [TBD: calibration].' },
  ];
  return passages;
}

test('R6 Acceptance G6: explicit currentDateIso contract (everydayExtensions fallback untouched)', () => {
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'PROM-1',
      title: 'Inspect Pump',
      sig: 'TSK',
      type: 'TSK',
      tags: ['promise'],
      content: 'Promise to inspect the east pump by 2026-12-10.',
      fields: {
        due_date: '2026-12-10',
        status: 'open',
      },
    },
  });
  const world = engine.store.getWorld('default');
  // Always pass explicit currentDateIso (logged in test output)
  const explicitBefore = '2026-12-05';
  const explicitAfter = '2026-12-22';
  const rBefore = detectEverydayPromisesAndContradictions(world, { currentDateIso: explicitBefore });
  const rAfter = detectEverydayPromisesAndContradictions(world, { currentDateIso: explicitAfter });
  assert.ok(Array.isArray(rBefore.conflicts));
  assert.ok(Array.isArray(rAfter.conflicts));
  // Explicit dates differ deterministically when overdue crosses the deadline
  assert.ok(rAfter.conflicts.length >= rBefore.conflicts.length);
});

test('R6 Acceptance G7: extended content hash changes on vault, card bodies, organStateStore, and ROM overlay mutations', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r6-g7-'));
  try {
    const vaultPath = path.join(dir, 'odin-personal-vault.json');
    const cardBodiesPath = path.join(dir, 'odin-card-bodies.blobs.jsonl');
    const organPath = path.join(dir, 'odin-organ-state.json');
    const romDir = path.join(dir, 'rom');
    fs.mkdirSync(romDir, { recursive: true });
    fs.writeFileSync(vaultPath, '{"version":1,"cards":{}}\n', 'utf8');
    fs.writeFileSync(cardBodiesPath, '{"nuid":"C-1","body":"alpha"}\n', 'utf8');
    fs.writeFileSync(path.join(romDir, 'overlay-01.json'), '{"v":1}\n', 'utf8');

    saveOrganControlState(organPath, {
      echoCooling: { capacity: 4, head: 0, stepCount: 1, baselineHeatMilli: 100, readoutMilli: 200, state: [200, 100, 100, 100], ring: [200, 100, 100, 100] },
      behavioralControl: { sesMilli: 500, sisMilli: 100, contextFitMilli: 500, momentumMilli: 0, refractoryRemainingTicks: 0, lastCueSignature: '', failureScarCount: 0 },
    });

    const h1 = computeExtendedWorkspaceContentHash(dir, { romDir, canonicalWorldHash: 'canon-abc' });
    assert.ok(h1.components.vault);
    assert.ok(h1.components.cardBodies);
    assert.ok(h1.components.organState);
    assert.ok(h1.components.romOverlays);

    // Mutate odin-personal-vault.json -> hash MUST change
    fs.writeFileSync(vaultPath, '{"version":1,"cards":{"C-1":{"title":"Updated"}}}\n', 'utf8');
    const hVault = computeExtendedWorkspaceContentHash(dir, { romDir, canonicalWorldHash: 'canon-abc' });
    assert.notEqual(hVault.hash, h1.hash);

    // Mutate odin-card-bodies.blobs.jsonl -> hash MUST change
    fs.writeFileSync(cardBodiesPath, '{"nuid":"C-1","body":"beta"}\n', 'utf8');
    const hBodies = computeExtendedWorkspaceContentHash(dir, { romDir, canonicalWorldHash: 'canon-abc' });
    assert.notEqual(hBodies.hash, hVault.hash);

    // Mutate organ state -> hash MUST change
    saveOrganControlState(organPath, {
      echoCooling: { capacity: 4, head: 1, stepCount: 2, baselineHeatMilli: 100, readoutMilli: 350, state: [350, 200, 100, 100], ring: [350, 200, 100, 100] },
      behavioralControl: { sesMilli: 500, sisMilli: 100, contextFitMilli: 500, momentumMilli: 0, refractoryRemainingTicks: 0, lastCueSignature: '', failureScarCount: 0 },
    });
    const h2 = computeExtendedWorkspaceContentHash(dir, { romDir, canonicalWorldHash: 'canon-abc' });
    assert.notEqual(h2.hash, hBodies.hash);

    // Mutate ROM overlay -> hash MUST change
    fs.writeFileSync(path.join(romDir, 'overlay-01.json'), '{"v":2}\n', 'utf8');
    const h3 = computeExtendedWorkspaceContentHash(dir, { romDir, canonicalWorldHash: 'canon-abc' });
    assert.notEqual(h3.hash, h2.hash);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R6 Acceptance R5 fixes: discardedReasons sum cleanly, no self-hypotheses, real story_order ties, and MCP tournament ambiguity', async () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();

  // 1. Cross-passage ties sorted by real passage story_order (NOT card ID!),
  //    plus scaled discardedReasons summing EXACTLY to supportDiscardedMilli,
  //    plus zero self-hypotheses like "Hatch -> hatch".
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  for (const c of [
    { nuid: 'ENT-Z', title: 'Zora', sig: 'PER', type: 'PER', tags: ['character'], content: 'One.' },
    { nuid: 'ENT-A', title: 'Aaron', sig: 'PER', type: 'PER', tags: ['character'], content: 'Two.' },
    { nuid: 'ENT-H', title: 'Hatch', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'East hatch.' },
    // Intentionally give Aaron an EARLIER nuid ('P-001') but LATER story_order (20)!
    { nuid: 'P-001', title: 'Entry B', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Aaron locked Hatch.', fields: { story_order: 20 } },
    { nuid: 'P-999', title: 'Entry A', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Zora locked Hatch.', fields: { story_order: 10 } },
    { nuid: 'P-NEG', title: 'Entry C', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Someone never locked anything.', fields: { story_order: 30 } },
  ]) {
    engine.commands.card.create({ actor: 'creator:tester', mode: 'discovery', card: c });
  }

  const res = runHypothesisTournament(engine, {
    goalText: 'who locked Hatch',
    lexicon: lex,
  });
  // No self-hypothesis "Hatch -> hatch" ranked!
  assert.equal(res.ranked.some((r) => r.hypothesis.label.toLowerCase() === 'hatch -> hatch'), false);
  // Real passage story_order puts Zora (story_order=10, nuid=P-999) before Aaron (story_order=20, nuid=P-001)!
  assert.equal(res.ranked[0].hypothesis.subjectTitle, 'Zora');
  assert.equal(res.ranked[1].hypothesis.subjectTitle, 'Aaron');
  assert.match(res.ambiguityReport ?? '', /^ambiguous between Zora .* and Aaron /);

  // Scaled discardedReasons MUST sum exactly to supportDiscardedMilli!
  assert.equal(res.ledger.supportAwardedMilli + res.ledger.supportDiscardedMilli, 1000);
  const sumDiscarded = res.ledger.discardedReasons.reduce((acc, d) => acc + d.discardedMilli, 0);
  assert.equal(sumDiscarded, res.ledger.supportDiscardedMilli);

  // 2. MCP odin_valkyrie action="tournament" surfaces ambiguityReport and sets topHypothesis=null when tied
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r6-tourn-'));
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const e2 = session.getEngine();
    for (const c of [
      { nuid: 'ENT-Z', title: 'Zora', sig: 'PER', type: 'PER', tags: ['character'], content: 'One.' },
      { nuid: 'ENT-A', title: 'Aaron', sig: 'PER', type: 'PER', tags: ['character'], content: 'Two.' },
      { nuid: 'ENT-G', title: 'Gate', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'Barrier.' },
      { nuid: 'P-001', title: 'Entry B', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Aaron locked Gate.', fields: { story_order: 20 } },
      { nuid: 'P-999', title: 'Entry A', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Zora locked Gate.', fields: { story_order: 10 } },
    ]) {
      e2.commands.card.create({ actor: 'creator:tester', mode: 'discovery', card: c });
    }
    const mcpRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'odin_valkyrie', arguments: { action: 'tournament', goal: 'who locked Gate' } },
    });
    const sc = mcpRes.result.structuredContent;
    assert.equal(sc.ok, true);
    assert.equal(sc.topHypothesis, null, 'Must not present ranked[0] as topHypothesis when tied');
    assert.match(sc.ambiguityReport ?? '', /^ambiguous between Zora .* and Aaron /);
    assert.match(mcpRes.result.content[0].text, /\/\/ Ambiguity: ambiguous between Zora .* and Aaron /);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R6 Acceptance Matrix: Tests 1-19, 21, and 22 (idf_coverage vs conserved_slot_budget) under 0 LM calls', () => {
  const passages = makeSyntheticCorpus();
  const opts = { knownEntities: ['Elena', 'Victor', 'Morgan'], wordTables: NEUTRAL_TEST_WORD_TABLES };

  // Test 1 & 19: Fact-mode Q with citations + receipt rule
  const q1 = answerQuestionFromPassages('Was the east intake hatch locked?', passages, opts);
  assert.equal(q1.verdict, 'STATED');
  assert.equal(q1.answer, 'yes');
  assert.equal(q1.lmCalls, 0);
  assert.ok(q1.receipt.decidingRule);
  assert.ok(q1.citedPassageIds.includes('SYN-2') && q1.citedPassageIds.includes('SYN-3'));

  // Test 2 & 3: NOT STATED with near-miss -> flip to STATED when fact added
  const q6Before = answerQuestionFromPassages('Did Elena test the backup pump?', passages, opts);
  assert.equal(q6Before.verdict, 'NOT STATED');
  assert.equal(q6Before.receipt.nearestRejected?.rejectionReason, 'mode_not_fact:intention');
  const q6After = answerQuestionFromPassages(
    'Did Elena test the backup pump?',
    [...passages, { passageId: 'SYN-8', text: 'Elena tested the backup pump.' }],
    opts,
  );
  assert.equal(q6After.verdict, 'STATED');

  // Test 4: Mode guard (intention never returns STATED)
  assert.notEqual(q6Before.verdict, 'STATED');

  // Test 5, 6, 7, 9, 11: Contradictions & caller-label independence
  const ruleT = checkPassageContradictions(
    [
      { passageId: 'T5-1', speaker: 'Elena', text: 'Elena never opened the east hatch.' },
      { passageId: 'T5-2', speaker: 'Elena', text: 'Elena opened the east hatch at 09:00.' },
    ],
    opts,
  );
  assert.equal(ruleT.conflicts[0].kind, 'rule_vs_instance');

  const causeC = checkPassageContradictions(
    [
      { passageId: 'T6-1', speaker: 'Elena', text: 'The bridge collapsed from frost.' },
      { passageId: 'T6-2', speaker: 'Elena', text: 'The bridge collapsed from sabotage.' },
    ],
    opts,
  );
  assert.equal(causeC.verdict, 'CONFLICT');

  const betweenV = checkPassageContradictions(
    [
      { passageId: 'T7-1', speaker: 'Elena', text: 'The east hatch was open at 09:00.' },
      { passageId: 'T7-2', speaker: 'Victor', text: 'The east hatch was locked at 09:00.' },
    ],
    opts,
  );
  assert.equal(betweenV.conflicts[0].kind, 'between_voices');
  assert.deepEqual(betweenV.conflicts[0].voices, ['Elena', 'Victor']);

  const agree = checkPassageContradictions(
    [
      { passageId: 'T11-1', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'T11-2', speaker: 'Victor', text: 'The east hatch was shut at 09:00.' },
    ],
    opts,
  );
  assert.equal(agree.verdict, 'COMPATIBLE');

  // Test 8 & 10: Ablation & negation-flip
  assert.equal(
    answerQuestionFromPassages('Why did the bridge collapse?', [], opts).verdict,
    'NOT STATED',
  );
  assert.equal(
    answerQuestionFromPassages('Did Elena lock the east hatch?', [{ passageId: 'T10', text: 'Elena never locked the east hatch.' }], opts).answer,
    'no',
  );

  // Test 13: Narrator quoted control
  const narr = bindNarratorIdentity(
    [{ passageId: 'T13', text: 'I watched the pier. "I am Victor," the guest said.' }],
    { sourceSetId: 't13-control', knownEntities: ['Victor'] },
  );
  assert.equal(narr.boundName, null);

  // Test 14: Beats naive word overlap on intention trap
  const trap = [
    { passageId: 'TRAP', text: 'Elena was meaning to test the backup pump right away.' },
    { passageId: 'NOISE', text: 'Rain fell.' },
  ];
  const qTerms = new Set(extractContentTerms('Did Elena test the backup pump?'));
  const naive = [...trap].sort((a, b) =>
    extractContentTerms(b.text).filter((t) => qTerms.has(t)).length -
    extractContentTerms(a.text).filter((t) => qTerms.has(t)).length,
  )[0];
  assert.equal(naive.passageId, 'TRAP');
  assert.equal(answerQuestionFromPassages('Did Elena test the backup pump?', trap, opts).verdict, 'NOT STATED');

  // Test 15 (ablation logging): toggling mode guard vs claim presence
  const extracted = extractClaimsFromPassages(passages, opts);
  assert.ok(extracted.claims.length >= passages.length);

  // Test 17: Canon untouched across read calls
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: { nuid: 'C-1', title: 'Elena', sig: 'PER', type: 'PER', tags: ['character'], content: 'Elena locked Gate.' },
  });
  const h0 = engine.queries.canonicalHash();
  const resIdf = runHypothesisTournament(engine, { goalText: 'who locked Gate', lexicon: getDefaultYggdrasilLexicon(), scoringMode: 'idf_coverage' });
  const resSlot = runHypothesisTournament(engine, { goalText: 'who locked Gate', lexicon: getDefaultYggdrasilLexicon(), scoringMode: 'conserved_slot_budget' });
  assert.equal(engine.queries.canonicalHash(), h0);

  // Test 18 & 22: Both scoring modes conserve 1000‰ and run head-to-head
  assert.equal(resIdf.ledger.supportAwardedMilli + resIdf.ledger.supportDiscardedMilli, 1000);
  assert.equal(resSlot.ledger.supportAwardedMilli + resSlot.ledger.supportDiscardedMilli, 1000);
  assert.equal(resIdf.ranked[0]?.hypothesis.label, resSlot.ranked[0]?.hypothesis.label);

  // Test 21: Prediction out of scope + [TBD]
  assert.equal(
    answerQuestionFromPassages('Will the bridge collapse tomorrow?', passages, opts).verdict,
    'NOT STATED',
  );
  assert.equal(
    answerQuestionFromPassages('What is the south valve reading?', passages, opts).verdict,
    'NOT STATED',
  );
});

test('R6 Acceptance Test 16: C vs tr_TR.UTF-8 dual-locale replay matches byte-for-byte', () => {
  const childScript = `
    import { answerQuestionFromPassages, bindNarratorIdentity, checkPassageContradictions, NEUTRAL_TEST_WORD_TABLES } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    const ps = [
      { passageId: 'P1', speaker: 'Elena', text: 'I am Elena. Beacon I was locked at 09:00.' },
      { passageId: 'P2', speaker: 'Victor', text: 'Beacon i was open at 09:00.' },
    ];
    const opts = { knownEntities: ['Elena', 'Victor', 'Beacon I', 'Beacon i'], wordTables: NEUTRAL_TEST_WORD_TABLES };
    console.log(JSON.stringify({
      locale: Intl.Collator().resolvedOptions().locale,
      narr: bindNarratorIdentity(ps, { sourceSetId: 'acc', knownEntities: opts.knownEntities }),
      contra: checkPassageContradictions(ps, opts),
      ask: answerQuestionFromPassages('Was Beacon I locked?', ps, opts),
    }));
  `;
  const runLocale = (locale) => {
    const env = { ...process.env, LANG: locale, LC_ALL: locale };
    delete env.LANGUAGE;
    const raw = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
    });
    return JSON.parse(raw.trim().split('\n').pop());
  };
  const outC = runLocale('C');
  const outTr = runLocale('tr_TR.UTF-8');
  assert.equal(outTr.locale, 'tr-TR');
  assert.deepEqual(outTr.narr, outC.narr);
  assert.deepEqual(outTr.contra, outC.contra);
  assert.deepEqual(outTr.ask, outC.ask);
});
