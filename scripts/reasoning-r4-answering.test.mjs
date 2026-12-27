// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-r4-answering.test.mjs | @lang: javascript | @theory: Two-Signal Question Answering, 4 Verdicts & Deterministic Receipts
// @intent: Verify Phase R4 all 4 verdicts (STATED, ATTRIBUTED, CONFLICTED, NOT STATED), Tests 1/2/3/4/8/10/14/17/19/21, mode guard, near-miss rejection reasons, minFitMilli dial snapping (300..900 step 100), read-only MCP odin_huginn ask action with Heimdall sealing & narrator attribution, zero LM calls, unchanged canon hash, and locale determinism.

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
  extractContentTerms,
  normalizeMinFitMilli,
  parseQuestion,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function openSession(dataRootDir, extraSecurity = {}) {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: 'creator',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: true,
      ...extraSecurity,
    },
  });
  return { session, mcp: createOdinMcpServer(session) };
}

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('R4 covers all 4 verdicts (STATED neutral & multi-voice, ATTRIBUTED, CONFLICTED, NOT STATED) and receipts (Tests 1, 2, 19)', () => {
  // 1. STATED via neutral voice (no speaker)
  const neutralRes = answerQuestionFromPassages(
    'Who locked the east hatch?',
    [
      { passageId: 'P-1', text: 'Elena locked the east hatch at 09:00.' },
      { passageId: 'P-2', text: 'Rain drifted over the harbor.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(neutralRes.verdict, 'STATED');
  assert.equal(neutralRes.answer, 'Elena');
  assert.deepEqual(neutralRes.citedPassageIds, ['P-1']);
  assert.equal(neutralRes.receipt.decidingRule, 'stated_neutral_voice');
  assert.equal(neutralRes.receipt.lmCalls, 0);
  assert.equal(neutralRes.canonWrite, false);
  assert.match(neutralRes.receipt.contentHash, /^[0-9a-f]{16}$/);

  // 2. STATED via multi-voice corroboration (2 distinct speakers agree)
  const multiRes = answerQuestionFromPassages(
    'Was the intake hatch locked?',
    [
      { passageId: 'P-M1', speaker: 'Elena', text: 'The intake hatch was locked at 09:00.' },
      { passageId: 'P-M2', speaker: 'Victor', text: 'The intake hatch was shut at 09:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(multiRes.verdict, 'STATED');
  assert.equal(multiRes.answer, 'yes');
  assert.equal(multiRes.receipt.decidingRule, 'stated_multi_voice_corroborated');
  assert.deepEqual(multiRes.citedVoices, ['Elena', 'Victor']);

  // 3. ATTRIBUTED when exactly 1 speaker speaks (even across 3 passages!)
  const attrRes = answerQuestionFromPassages(
    'What did Morgan find in the north conduit?',
    [
      { passageId: 'P-A1', speaker: 'Elena', text: 'Morgan found a brass seal in the north conduit.' },
      { passageId: 'P-A2', speaker: 'Elena', text: 'Morgan found a brass seal in the north conduit.' },
      { passageId: 'P-A3', speaker: 'Elena', text: 'Morgan found a brass seal in the north conduit.' },
    ],
    { knownEntities: ['Morgan'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(attrRes.verdict, 'ATTRIBUTED');
  assert.equal(attrRes.attributedSpeaker, 'Elena');
  assert.match(attrRes.answer ?? '', /brass seal/i);
  assert.equal(attrRes.receipt.decidingRule, 'attributed_single_speaker');

  // 4. CONFLICTED shows both quotes and never picks a side
  const confRes = answerQuestionFromPassages(
    'Was the intake hatch locked?',
    [
      { passageId: 'P-C1', speaker: 'Elena', text: 'The intake hatch was locked at 09:00.' },
      { passageId: 'P-C2', speaker: 'Victor', text: 'The intake hatch was open at 09:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(confRes.verdict, 'CONFLICTED');
  assert.equal(confRes.answer, null);
  assert.equal(confRes.conflicts.length, 1);
  assert.deepEqual(confRes.citedPassageIds, ['P-C1', 'P-C2']);
  assert.match(confRes.receipt.decidingRule, /^conflicted_r3:/);

  // 5. CONFLICTED on who-question when positive + negated claims disagree
  const whoConf = answerQuestionFromPassages(
    'Who locked the east hatch?',
    [
      { passageId: 'P-WC1', speaker: 'Elena', text: 'Elena locked the east hatch.' },
      { passageId: 'P-WC2', speaker: 'Victor', text: 'Elena never locked the east hatch.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(whoConf.verdict, 'CONFLICTED');
  assert.equal(whoConf.answer, null);

  // 6. NOT STATED lists every checked passage + nearest rejected quote & exact reason
  const nsRes = answerQuestionFromPassages(
    'Did Elena open the east hatch?',
    [
      { passageId: 'P-N1', text: 'Elena inspected the north valve.' },
      { passageId: 'P-N2', text: 'Elena opened the west hatch.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(nsRes.verdict, 'NOT STATED');
  assert.equal(nsRes.answer, null);
  assert.deepEqual(nsRes.receipt.checkedPassageIds, ['P-N1', 'P-N2']);
  assert.equal(nsRes.receipt.nearestRejected?.passageId, 'P-N2');
  assert.match(nsRes.receipt.nearestRejected?.rejectionReason ?? '', /^missing_asked_relation:/);
  assert.match(nsRes.receipt.decidingRule, /^not_stated_rejected:/);
});

test('R4 enforces flip test (Test 3), mode guard (Test 4), ablation (Test 8), negation-flip (Test 10), and prediction/TBD guards (Test 21)', () => {
  // Test 3: adding explicit fact-mode finding flips NOT STATED -> STATED
  const basePassages = [
    { passageId: 'P-F1', text: 'Morgan was meaning to check the east gauge.' },
  ];
  const beforeFlip = answerQuestionFromPassages('Did Morgan check the east gauge?', basePassages, {
    knownEntities: ['Morgan'],
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  assert.equal(beforeFlip.verdict, 'NOT STATED');
  assert.equal(beforeFlip.receipt.nearestRejected?.rejectionReason, 'mode_not_fact:intention');

  const afterFlip = answerQuestionFromPassages(
    'Did Morgan check the east gauge?',
    [...basePassages, { passageId: 'P-F2', text: 'Morgan checked the east gauge.' }],
    { knownEntities: ['Morgan'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(afterFlip.verdict, 'STATED');
  assert.equal(afterFlip.answer, 'yes');
  assert.deepEqual(afterFlip.citedPassageIds, ['P-F2']);

  // Test 4: mode guard rejects intention, expectation, hypothetical, comparison
  for (const [label, sentence, expectedMode] of [
    ['intention', 'Elena was meaning to lock the east hatch.', 'intention'],
    ['expectation', 'I expect Elena locked the east hatch.', 'expectation'],
    ['hypothetical', 'If Elena locked the east hatch, ring the bell.', 'hypothetical'],
    ['comparison', 'The east hatch looked as if Elena locked it.', 'comparison'],
  ]) {
    const res = answerQuestionFromPassages(
      'Did Elena lock the east hatch?',
      [{ passageId: `P-M-${label}`, text: sentence }],
      { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
    );
    assert.equal(res.verdict, 'NOT STATED', `Mode guard failed for ${label}`);
    assert.equal(res.receipt.nearestRejected?.rejectionReason, `mode_not_fact:${expectedMode}`);
  }

  // Test 8: reading ablation flips STATED -> NOT STATED (silence never answers 'no')
  const sole = [{ passageId: 'P-S1', text: 'Elena opened the east hatch.' }];
  assert.equal(
    answerQuestionFromPassages('Did Elena open the east hatch?', sole, { knownEntities: ['Elena'] }).verdict,
    'STATED',
  );
  const ablated = answerQuestionFromPassages('Did Elena open the east hatch?', [], { knownEntities: ['Elena'] });
  assert.equal(ablated.verdict, 'NOT STATED');
  assert.notEqual(ablated.answer, 'no');

  // Test 10: negation-flip mutation flips yes <-> no
  const posAns = answerQuestionFromPassages(
    'Did Elena lock the east hatch?',
    [{ passageId: 'P-POS', text: 'Elena locked the east hatch.' }],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  const negAns = answerQuestionFromPassages(
    'Did Elena lock the east hatch?',
    [{ passageId: 'P-NEG', text: 'Elena never locked the east hatch.' }],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(posAns.verdict, 'STATED');
  assert.equal(posAns.answer, 'yes');
  assert.equal(negAns.verdict, 'STATED');
  assert.equal(negAns.answer, 'no');
  assert.equal(negAns.receipt.decidingRule, 'stated_neutral_voice_negated_fact');

  // Test 21: prediction ask returns NOT STATED; [TBD] fact returns NOT STATED
  const pred = answerQuestionFromPassages(
    'Will the intake hatch fail tomorrow?',
    [{ passageId: 'P-PR', text: 'The intake hatch failed yesterday.' }],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(pred.verdict, 'NOT STATED');
  assert.equal(pred.receipt.decidingRule, 'prediction_out_of_scope');

  const predWhat = answerQuestionFromPassages(
    'What will happen next?',
    [{ passageId: 'P-PW', text: 'The intake hatch locked.' }],
  );
  assert.equal(predWhat.verdict, 'NOT STATED');
  assert.equal(predWhat.receipt.decidingRule, 'prediction_out_of_scope');

  const tbd = answerQuestionFromPassages(
    'What is the valve reading?',
    [{ passageId: 'P-TBD', text: 'The valve reading is [TBD: calibration].' }],
  );
  assert.equal(tbd.verdict, 'NOT STATED');
  assert.equal(tbd.receipt.nearestRejected?.rejectionReason, 'value_is_tbd');

  // Additional question forms: why/cause, where/location, when/time, what happened, who-is role
  const whyRes = answerQuestionFromPassages(
    'Why did the bridge collapse?',
    [{ passageId: 'P-WHY', text: 'The bridge collapsed from frost.' }],
  );
  assert.equal(whyRes.verdict, 'STATED');
  assert.equal(whyRes.answer, 'frost');

  const whereRes = answerQuestionFromPassages(
    'Where was Elena at 09:00?',
    [{ passageId: 'P-WHR', text: 'Elena was in the dock at 09:00.' }],
    { knownEntities: ['Elena'] },
  );
  assert.equal(whereRes.verdict, 'STATED');
  assert.equal(whereRes.answer, 'dock');

  const whenRes = answerQuestionFromPassages(
    'When did Elena check Station Alpha?',
    [{ passageId: 'P-WHN', text: 'Elena checked Station Alpha at 08:30.' }],
    { knownEntities: ['Elena', 'Station Alpha'] },
  );
  assert.equal(whenRes.verdict, 'STATED');
  assert.match(whenRes.answer ?? '', /08:30/);

  const happenRes = answerQuestionFromPassages(
    'What happened to the bridge?',
    [{ passageId: 'P-HAP', text: 'The bridge collapsed from frost.' }],
  );
  assert.equal(happenRes.verdict, 'STATED');
  assert.equal(happenRes.answer, 'The bridge collapsed from frost.');

  const whoRoleRes = answerQuestionFromPassages(
    'Who is the caretaker?',
    [{ passageId: 'P-ROLE', text: 'Elena is the steward.' }],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(whoRoleRes.verdict, 'STATED');
  assert.equal(whoRoleRes.answer, 'Elena');
});

test('R4 minFitMilli dial snaps to 300..900 step 100 and beats naive word-overlap baseline on trap corpus (Test 14)', () => {
  assert.equal(normalizeMinFitMilli(undefined), 500);
  assert.equal(normalizeMinFitMilli(100), 300);
  assert.equal(normalizeMinFitMilli(640), 600);
  assert.equal(normalizeMinFitMilli(660), 700);
  assert.equal(normalizeMinFitMilli(1200), 900);

  const parsed = parseQuestion('Who locked the east hatch?', { wordTables: NEUTRAL_TEST_WORD_TABLES });
  assert.equal(parsed.slotType, 'who');
  assert.equal(parsed.askedRelation, 'lock');

  // At minFitMilli=900, an indirect happening (900) passes while a lower-scoring match is rejected
  const dialRes = answerQuestionFromPassages(
    'Did Elena open the east hatch?',
    [{ passageId: 'P-D1', text: 'Elena opened the east hatch.' }],
    { knownEntities: ['Elena'], minFitMilli: 940 },
  );
  assert.equal(dialRes.receipt.thresholdMilli, 900);
  assert.equal(dialRes.verdict, 'STATED');

  // Test 14: Naive word-overlap picks the intention trap (higher lexical overlap),
  // while R4 rejects it via mode_not_fact:intention and abstains honestly.
  const q = 'Did Elena open the east hatch?';
  const trapCorpus = [
    { passageId: 'P-TRAP', text: 'Elena was meaning to open the east hatch right away.' },
    { passageId: 'P-UNREL', text: 'The harbor bell rang at noon.' },
  ];
  const qTerms = new Set(extractContentTerms(q));
  const naiveTop = [...trapCorpus].sort((a, b) => {
    const sa = extractContentTerms(a.text).filter((t) => qTerms.has(t)).length;
    const sb = extractContentTerms(b.text).filter((t) => qTerms.has(t)).length;
    return sb - sa;
  })[0];
  assert.equal(naiveTop.passageId, 'P-TRAP'); // naive word-overlap falls for the trap!

  const r4Res = answerQuestionFromPassages(q, trapCorpus, {
    knownEntities: ['Elena'],
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  assert.equal(r4Res.verdict, 'NOT STATED');
  assert.equal(r4Res.receipt.nearestRejected?.passageId, 'P-TRAP');
  assert.equal(r4Res.receipt.nearestRejected?.rejectionReason, 'mode_not_fact:intention');
});

test('R4 MCP odin_huginn ask is read-only, Heimdall-sealed, narrator-attributed, and leaves canon hash unchanged (Test 17)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r4-mcp-'));
  const { session, mcp } = openSession(dir);
  try {
    // 1. Ingest a passage with narrator self-intro so narrator sidecar binds Elena
    await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-report',
      prose: 'I am Elena. I inspected the intake valve.',
    });
    await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-report',
      prose: 'The intake hatch was locked at 09:00.',
    });
    // 2. Add a sealed card visible only to creator
    await callTool(mcp, 3, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Sealed Vault Entry',
      sig: 'DOC',
      tags: ['yggdrasil-passage'],
      content: 'Victor repaired the backup pump.',
      boundaryState: 'sealed',
      clearance: 'hidden',
    });

    const hashBefore = session.getEngine().queries.canonicalHash();

    // Attributed single-speaker answer via narrator sidecar
    const askAttr = await callTool(mcp, 4, 'odin_huginn', {
      action: 'ask',
      query: 'Was the intake hatch locked?',
    });
    const attrSc = askAttr.result.structuredContent;
    assert.equal(attrSc.ok, true);
    assert.equal(attrSc.verdict, 'ATTRIBUTED');
    assert.equal(attrSc.answer, 'yes');
    assert.equal(attrSc.attributedSpeaker, 'Elena');
    assert.equal(attrSc.lmCalls, 0);
    assert.equal(attrSc.canonWrite, false);

    // Heimdall sealed isolation: reader gets NOT STATED, creator gets STATED
    const askReader = await callTool(mcp, 5, 'odin_huginn', {
      action: 'ask',
      query: 'Who repaired the backup pump?',
      asRole: 'external',
    });
    assert.equal(askReader.result.structuredContent.verdict, 'NOT STATED');

    const askCreator = await callTool(mcp, 6, 'odin_huginn', {
      action: 'ask',
      query: 'Who repaired the backup pump?',
    });
    assert.equal(askCreator.result.structuredContent.verdict, 'STATED');
    assert.equal(askCreator.result.structuredContent.answer, 'Victor');

    assert.equal(session.getEngine().queries.canonicalHash(), hashBefore);
  } finally {
    session.close();
  }

  // Read-only session still permits odin_huginn action="ask"
  const ro = openSession(dir, { maxRole: 'creator', readOnly: true, profile: 'lite' });
  try {
    const hashBefore = ro.session.getEngine().queries.canonicalHash();
    const res = await callTool(ro.mcp, 10, 'odin_huginn', {
      action: 'ask',
      query: 'Was the intake hatch locked?',
    });
    assert.equal(res.result.structuredContent.ok, true);
    assert.equal(res.result.structuredContent.verdict, 'ATTRIBUTED');
    assert.equal(ro.session.getEngine().queries.canonicalHash(), hashBefore);
  } finally {
    ro.session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R4 question answering and receipt contentHash are byte-identical across C and tr_TR.UTF-8 locales', () => {
  const childScript = `
    import { answerQuestionFromPassages, NEUTRAL_TEST_WORD_TABLES } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    const res = answerQuestionFromPassages('Was Beacon I locked?', [
      { passageId: 'P1', speaker: 'Elena', text: 'Beacon I was locked at 09:00.' },
      { passageId: 'P2', speaker: 'Victor', text: 'Beacon i was open at 09:00.' },
    ], {
      knownEntities: ['Beacon I', 'Beacon i'],
      wordTables: NEUTRAL_TEST_WORD_TABLES,
    });
    console.log(JSON.stringify({ locale: Intl.Collator().resolvedOptions().locale, result: res }));
  `;

  function runLocale(locale) {
    const env = { ...process.env, LANG: locale, LC_ALL: locale };
    delete env.LANGUAGE;
    const raw = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
    });
    return JSON.parse(raw.trim().split('\n').pop());
  }

  const outC = runLocale('C');
  const outTr = runLocale('tr_TR.UTF-8');
  assert.equal(outTr.locale, 'tr-TR');
  assert.deepEqual(outTr.result, outC.result);
});

test('R4 edge-case fixes: stored "?" questions stay non-fact, odin_huginn ask excludes entity cards, and coordinated subjects keep both actors', async () => {
  // 1. Stored question ending in '?' must NEVER answer STATED
  const storedQ = answerQuestionFromPassages(
    'Did Elena lock the east hatch?',
    [{ passageId: 'P-Q', text: 'Did Elena lock the east hatch?' }],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(storedQ.verdict, 'NOT STATED');
  assert.equal(storedQ.receipt.nearestRejected?.rejectionReason, 'mode_not_fact:hypothetical');

  // 2. Coordinated subjects ("Elena and Victor locked...") must return both actors
  const coord = answerQuestionFromPassages(
    'Who locked the east hatch?',
    [{ passageId: 'P-COORD', text: 'Elena and Victor locked the east hatch.' }],
    { knownEntities: ['Elena', 'Victor'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(coord.verdict, 'STATED');
  assert.equal(coord.answer, 'Elena and Victor');

  // 3. odin_huginn ask filters to yggdrasil-passage cards only (no duplicate hits from yggdrasil-ingested entity cards)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r4-dedup-'));
  const { session, mcp } = openSession(dir);
  try {
    await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'hatch-log',
      prose: 'Elena locked the east hatch at 09:00.',
    });
    const res = await callTool(mcp, 2, 'odin_huginn', {
      action: 'ask',
      query: 'Who locked the east hatch?',
    });
    const sc = res.result.structuredContent;
    assert.equal(sc.verdict, 'STATED');
    assert.equal(sc.answer, 'Elena');
    assert.equal(sc.citedPassageIds.length, 1);
    assert.equal(sc.receipt.matchedClaims.length, 1);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

