// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-r5-tournament.test.mjs | @lang: javascript | @theory: Conserved 1000‰ Tournament Scoring, Holding Pen & Story-Order Ambiguity
// @intent: Verify Phase R5 switchable scoringMode (idf_coverage default vs conserved_slot_budget), 1000‰ conservation ledger (Test 18), holding pen & "as if" comparison preservation, name-rename invariance (Test 12), story-order ambiguity tie reporting (no alphabetical tie-break), correlated-sentence voice capping, flat vs IDF switch (Test 22), unchanged canon hash (Test 17), and locale determinism.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createEngine,
  createInMemoryStore,
  getDefaultYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
} from '../packages/core/dist/index.js';
import { runHypothesisTournament } from '../packages/swarm/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeEngineWithCards(cards) {
  resetDefaultYggdrasilLexicon();
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  for (const card of cards) {
    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card,
    });
  }
  return engine;
}

test('R5 enforces 1000‰ conservation ledger in BOTH scoring modes (default idf_coverage and conserved_slot_budget) (Test 18)', () => {
  const engine = makeEngineWithCards([
    { nuid: 'ENT-ELENA', title: 'Elena', sig: 'PER', type: 'PER', tags: ['character'], content: 'Station inspector.' },
    { nuid: 'ENT-VICTOR', title: 'Victor', sig: 'PER', type: 'PER', tags: ['character'], content: 'Shift operator.' },
    { nuid: 'ENT-HATCH', title: 'Hatch', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'East intake hatch.' },
    { nuid: 'P-1', title: 'Log 1', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch at 09:00.' },
    { nuid: 'P-2', title: 'Log 2', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch after inspection.' },
    { nuid: 'P-3', title: 'Log 3', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Victor never locked Hatch.' },
    { nuid: 'P-4', title: 'Log 4', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Somebody locked the valve quickly.' },
    { nuid: 'P-5', title: 'Log 5', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'It looked as if Victor locked Hatch.' },
  ]);
  const hashBefore = engine.queries.canonicalHash();

  for (const mode of [undefined, 'idf_coverage', 'conserved_slot_budget']) {
    const res = runHypothesisTournament(engine, {
      goalText: 'who locked Hatch',
      lexicon: getDefaultYggdrasilLexicon(),
      ...(mode ? { scoringMode: mode } : {}),
    });
    const expectedMode = mode ?? 'idf_coverage';
    assert.equal(res.scoringMode, expectedMode);
    assert.equal(res.nameBonusMilli, 0);
    assert.equal(res.ledger.scoringMode, expectedMode);
    assert.equal(res.ledger.totalBudgetMilli, 1000);
    assert.equal(
      res.ledger.supportAwardedMilli + res.ledger.supportDiscardedMilli,
      1000,
      `Conservation invariant violated for mode=${expectedMode}`,
    );
    const sumHyp = res.ledger.perHypothesisMilli.reduce((acc, h) => acc + h.awardedMilli, 0);
    assert.equal(sumHyp, res.ledger.supportAwardedMilli);
    assert.equal(res.ranked[0].hypothesis.subjectTitle, 'Elena');
    assert.equal(res.ranked[0].hypothesis.objectTitle, 'Hatch');
    assert.equal(res.mainCanonHashAfter, hashBefore);
  }

  // Zero-grounded-hypothesis corpus still conserves 1000‰ (all discarded)
  const emptyEngine = makeEngineWithCards([
    { nuid: 'P-EMPTY', title: 'Empty', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Rain drifted over the harbor.' },
  ]);
  const emptyRes = runHypothesisTournament(emptyEngine, {
    goalText: 'who locked Hatch',
    lexicon: getDefaultYggdrasilLexicon(),
  });
  assert.equal(emptyRes.ranked.length, 0);
  assert.equal(emptyRes.ledger.supportAwardedMilli, 0);
  assert.equal(emptyRes.ledger.supportDiscardedMilli, 1000);
  assert.equal(emptyRes.ledger.supportAwardedMilli + emptyRes.ledger.supportDiscardedMilli, 1000);
});

test('R5 routes zero-referent sentences to holdingPen and keeps "as if" as comparison (never rejection)', () => {
  const engine = makeEngineWithCards([
    { nuid: 'ENT-A', title: 'Elena', sig: 'PER', type: 'PER', tags: ['character'], content: 'Inspector.' },
    { nuid: 'ENT-B', title: 'Gate', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'East barrier.' },
    { nuid: 'P-1', title: 'Note 1', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Someone never locked anything nearby.' },
    { nuid: 'P-2', title: 'Note 2', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'The door looked as if Elena locked Gate.' },
    { nuid: 'P-3', title: 'Note 3', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena was meaning to lock Gate.' },
  ]);

  const res = runHypothesisTournament(engine, {
    goalText: 'who locked Gate',
    lexicon: getDefaultYggdrasilLexicon(),
  });

  // Zero positive fact claims -> ranked MUST stay empty (holdingPen & comparison never lift a claim above 0)
  assert.equal(res.ranked.length, 0);
  assert.equal(res.rejected.length, 0, '"as if" comparison must never collapse into a rejection');
  assert.ok(res.holdingPen.some((h) => h.reason === 'zero_referents_rule_out' && h.polarity === 'no'));
  assert.ok(res.holdingPen.some((h) => h.mode === 'intention'));
  assert.equal(res.comparisons.length, 1);
  assert.equal(res.comparisons[0].mode, 'comparison');
});

test('R5 name-rename invariance (Test 12) and story-order ambiguity tie reporting (no alphabetical tie-break)', () => {
  const runWithNames = (first, second) => {
    const engine = makeEngineWithCards([
      { nuid: 'ENT-1', title: first, sig: 'PER', type: 'PER', tags: ['character'], content: 'Worker one.' },
      { nuid: 'ENT-2', title: second, sig: 'PER', type: 'PER', tags: ['character'], content: 'Worker two.' },
      { nuid: 'ENT-H', title: 'Gate', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'East barrier.' },
      { nuid: 'P-1', title: 'First Entry', sig: 'SEC', type: 'SEC', tags: ['passage'], content: `${first} locked Gate.` },
      { nuid: 'P-2', title: 'Second Entry', sig: 'SEC', type: 'SEC', tags: ['passage'], content: `${second} locked Gate.` },
    ]);
    return runHypothesisTournament(engine, {
      goalText: 'who locked Gate',
      lexicon: getDefaultYggdrasilLexicon(),
    });
  };

  // Zora appears FIRST in story order (P-1), Aaron SECOND (P-2).
  // Old alphabetical tie-break put Aaron first; R5 puts Zora first by story order AND reports ambiguity!
  const resZA = runWithNames('Zora', 'Aaron');
  assert.equal(resZA.ranked.length, 2);
  assert.equal(resZA.ranked[0].hypothesis.subjectTitle, 'Zora');
  assert.equal(resZA.ranked[1].hypothesis.subjectTitle, 'Aaron');
  assert.ok(resZA.ambiguityReport, 'Expected explicit ambiguity report for tied candidates');
  assert.match(resZA.ambiguityReport, /^ambiguous between Zora .* and Aaron /);

  // Renaming Zora -> Bella and Aaron -> Yvette preserves exact scores, confidence, and ledger!
  const resBY = runWithNames('Bella', 'Yvette');
  assert.equal(resBY.ranked[0].hypothesis.subjectTitle, 'Bella');
  assert.equal(resBY.ranked[0].score, resZA.ranked[0].score);
  assert.equal(resBY.ranked[0].confidenceMilli, resZA.ranked[0].confidenceMilli);
  assert.equal(resBY.ranked[1].score, resZA.ranked[1].score);
  assert.equal(resBY.ledger.supportAwardedMilli, resZA.ledger.supportAwardedMilli);
  assert.equal(resBY.ledger.supportDiscardedMilli, resZA.ledger.supportDiscardedMilli);
});

test('R5 caps correlated same-voice restatements so repeated claims from one voice do not stack', () => {
  const engine = makeEngineWithCards([
    { nuid: 'ENT-ELENA', title: 'Elena', sig: 'PER', type: 'PER', tags: ['character'], content: 'Inspector.' },
    { nuid: 'ENT-VICTOR', title: 'Victor', sig: 'PER', type: 'PER', tags: ['character'], content: 'Operator.' },
    { nuid: 'ENT-HATCH', title: 'Hatch', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'Intake hatch.' },
    // Same voice ("Elena") repeats her own claim across 4 passages
    { nuid: 'P-E1', title: 'E1', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch.' },
    { nuid: 'P-E2', title: 'E2', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch.' },
    { nuid: 'P-E3', title: 'E3', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch.' },
    { nuid: 'P-E4', title: 'E4', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Elena locked Hatch.' },
    // Two distinct voices ("Morgan", "Claire") corroborate Victor
    { nuid: 'P-V1', title: 'V1', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Victor locked Hatch.' },
    { nuid: 'P-V2', title: 'V2', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Victor locked Hatch.' },
  ]);

  const res = runHypothesisTournament(engine, {
    goalText: 'who locked Hatch',
    lexicon: getDefaultYggdrasilLexicon(),
    speakerByCardNuid: {
      'P-E1': 'Elena',
      'P-E2': 'Elena',
      'P-E3': 'Elena',
      'P-E4': 'Elena',
      'P-V1': 'Morgan',
      'P-V2': 'Claire',
    },
  });

  const elena = res.ranked.find((r) => r.hypothesis.subjectTitle === 'Elena');
  const victor = res.ranked.find((r) => r.hypothesis.subjectTitle === 'Victor');
  assert.ok(elena && victor);
  assert.equal(elena.supports.length, 1, 'Same-voice restatements must be capped to 1');
  assert.equal(elena.correlatedCappedCount, 3);
  assert.equal(victor.supports.length, 2, 'Two distinct voices must both count');
  assert.equal(res.ranked[0].hypothesis.subjectTitle, 'Victor');
  assert.ok(res.ledger.discardedReasons.some((d) => d.reason === 'correlated_same_voice_cap'));
  assert.equal(res.ledger.supportAwardedMilli + res.ledger.supportDiscardedMilli, 1000);
});

test('R5 tournament scoring and ledger are byte-identical across C and tr_TR.UTF-8 locales', () => {
  const childScript = `
    import { createEngine, createInMemoryStore, getDefaultYggdrasilLexicon, resetDefaultYggdrasilLexicon } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    import { runHypothesisTournament } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/swarm/dist/index.js')).href)};
    resetDefaultYggdrasilLexicon();
    const engine = createEngine({ store: createInMemoryStore({ default: {} }) });
    for (const c of [
      { nuid: 'ENT-I', title: 'Beacon I', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'Upper.' },
      { nuid: 'ENT-i', title: 'Beacon i', sig: 'FAC', type: 'FAC', tags: ['asset'], content: 'Lower.' },
      { nuid: 'P-1', title: 'P1', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Beacon I locked gate.' },
      { nuid: 'P-2', title: 'P2', sig: 'SEC', type: 'SEC', tags: ['passage'], content: 'Beacon i locked gate.' },
    ]) {
      engine.commands.card.create({ actor: 'creator:tester', mode: 'discovery', card: c });
    }
    const res = runHypothesisTournament(engine, { goalText: 'who locked gate', lexicon: getDefaultYggdrasilLexicon() });
    console.log(JSON.stringify({
      locale: Intl.Collator().resolvedOptions().locale,
      ranked: res.ranked.map((r) => [r.hypothesis.label, r.score, r.confidenceMilli, r.ledgerAwardedMilli]),
      ledger: res.ledger,
      ambiguityReport: res.ambiguityReport,
    }));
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
  assert.deepEqual(outTr.ranked, outC.ranked);
  assert.deepEqual(outTr.ledger, outC.ledger);
  assert.equal(outTr.ambiguityReport, outC.ambiguityReport);
});
