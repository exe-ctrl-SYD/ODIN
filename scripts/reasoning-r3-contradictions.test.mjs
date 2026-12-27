// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-r3-contradictions.test.mjs | @lang: javascript | @theory: Claim-Level Contradiction Detection & Caller-Label Closure
// @intent: Verify Phase R3 all 4 contradiction kinds, all 3 verdicts, Test 5/6/7/9/11/17 invariants, caller-label independence in both core contradictionChecker and MCP odin_synthesis weigh_evidence, voice-level witness counting, Heimdall sealed filtering, unchanged canon hash, and locale determinism.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  NEUTRAL_TEST_WORD_TABLES,
  assessClaimPairContradiction,
  checkClaimContradictions,
  checkPassageContradictions,
  countDistinctWitnessVoices,
  createEngine,
  createInMemoryStore,
  deriveTextPolarityForEvidence,
  extractClaimsFromPassages,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function openSession(dataRootDir) {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: 'creator',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: true,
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

test('R3 detects all 4 contradiction kinds (Test 5, Test 6, Test 7) with staged non-canon notes', () => {
  // 1. opposite_claims: within-voice overlapping time-window conflict + fate/cause conflict (Test 6)
  const timeWindowConflict = checkPassageContradictions(
    [
      { passageId: 'P-T1', speaker: 'Morgan', text: 'The east hatch was open from 08:00 to 12:00.' },
      { passageId: 'P-T2', speaker: 'Morgan', text: 'The east hatch was locked at 10:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(timeWindowConflict.verdict, 'CONFLICT');
  assert.equal(timeWindowConflict.canonWrite, false);
  assert.equal(timeWindowConflict.staged, true);
  assert.equal(timeWindowConflict.conflicts.length, 1);
  assert.equal(timeWindowConflict.conflicts[0].kind, 'opposite_claims');
  assert.equal(timeWindowConflict.conflicts[0].attribution, 'unreliable_narration');
  assert.equal(timeWindowConflict.conflicts[0].timeRelation, 'overlapping');
  assert.equal(timeWindowConflict.conflicts[0].staged, true);
  assert.equal(timeWindowConflict.conflicts[0].canonWrite, false);

  const locationConflict = checkPassageContradictions(
    [
      { passageId: 'P-L1', speaker: 'Morgan', text: 'Elena was in the dock at 09:00.' },
      { passageId: 'P-L2', speaker: 'Morgan', text: 'Elena was in the lighthouse at 09:00.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(locationConflict.verdict, 'CONFLICT');
  assert.equal(locationConflict.conflicts[0].kind, 'opposite_claims');
  assert.equal(locationConflict.conflicts[0].attribution, 'unreliable_narration');
  assert.equal(locationConflict.conflicts[0].slotFamily, 'location');

  const causeConflict = checkPassageContradictions(
    [
      { passageId: 'P-C1', speaker: 'Morgan', text: 'The bridge collapsed from frost.' },
      { passageId: 'P-C2', speaker: 'Morgan', text: 'The bridge collapsed from sabotage.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(causeConflict.verdict, 'CONFLICT');
  assert.equal(causeConflict.conflicts[0].kind, 'opposite_claims');
  assert.equal(causeConflict.conflicts[0].attribution, 'unreliable_narration');
  assert.equal(causeConflict.conflicts[0].slotFamily, 'fate_cause');

  const vitalityOverlap = checkPassageContradictions(
    [
      { passageId: 'P-V1', speaker: 'Morgan', text: 'Victor was alive at dusk.' },
      { passageId: 'P-V2', speaker: 'Morgan', text: 'Victor was dead at dusk.' },
    ],
    { knownEntities: ['Victor'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(vitalityOverlap.verdict, 'CONFLICT');
  assert.equal(vitalityOverlap.conflicts[0].kind, 'opposite_claims');
  assert.equal(vitalityOverlap.conflicts[0].attribution, 'unreliable_narration');

  // 2. rule_vs_instance (Test 5: negation kept and surfaced, zero false match on different target)
  const ruleVsInstance = checkPassageContradictions(
    [
      { passageId: 'P-R1', speaker: 'Elena', text: 'Elena never opened the east hatch.' },
      { passageId: 'P-R2', speaker: 'Elena', text: 'Elena opened the east hatch at 09:00.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(ruleVsInstance.verdict, 'CONFLICT');
  assert.equal(ruleVsInstance.conflicts[0].kind, 'rule_vs_instance');
  assert.equal(ruleVsInstance.conflicts[0].attribution, 'unreliable_narration');

  const pronounRuleVsInstance = checkPassageContradictions(
    [
      { passageId: 'P-PR1', speaker: 'Elena', text: 'She never went back.' },
      { passageId: 'P-PR2', speaker: 'Elena', text: 'She went back on Tuesday.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(pronounRuleVsInstance.verdict, 'CONFLICT');
  assert.equal(pronounRuleVsInstance.conflicts[0].kind, 'rule_vs_instance');

  // Negative control: different object ("east hatch" vs "west hatch") -> COMPATIBLE
  const diffObject = checkPassageContradictions(
    [
      { passageId: 'P-DO1', speaker: 'Elena', text: 'Elena never opened the east hatch.' },
      { passageId: 'P-DO2', speaker: 'Elena', text: 'Elena opened the west hatch at 09:00.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(diffObject.verdict, 'COMPATIBLE');
  assert.equal(diffObject.conflicts.length, 0);

  // 3. state_ended_then_recurs (plus normal forward transition and passive post-death control)
  const endedThenActive = checkPassageContradictions(
    [
      { passageId: 'P-E1', speaker: 'Morgan', text: 'The backup valve was no longer active at 08:00.' },
      { passageId: 'P-E2', speaker: 'Morgan', text: 'The backup valve was active at 11:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(endedThenActive.verdict, 'CONFLICT');
  assert.equal(endedThenActive.conflicts[0].kind, 'state_ended_then_recurs');

  const stoppedThenRunning = checkPassageContradictions(
    [
      { passageId: 'P-S1', speaker: 'Morgan', text: 'The generator stopped running at 08:00.' },
      { passageId: 'P-S2', speaker: 'Morgan', text: 'The generator was running at 10:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(stoppedThenRunning.verdict, 'CONFLICT');
  assert.equal(stoppedThenRunning.conflicts[0].kind, 'state_ended_then_recurs');

  const deathThenAction = checkPassageContradictions(
    [
      { passageId: 'P-D1', speaker: 'Morgan', text: 'Victor died on Monday.' },
      { passageId: 'P-D2', speaker: 'Morgan', text: 'Victor opened the door on Tuesday.' },
    ],
    { knownEntities: ['Victor'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(deathThenAction.verdict, 'CONFLICT');
  assert.equal(deathThenAction.conflicts[0].kind, 'state_ended_then_recurs');

  // Forward transition active -> stopped is COMPATIBLE
  const normalStop = checkPassageContradictions(
    [
      { passageId: 'P-NS1', speaker: 'Morgan', text: 'The generator was running at 08:00.' },
      { passageId: 'P-NS2', speaker: 'Morgan', text: 'The generator stopped running at 10:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(normalStop.verdict, 'COMPATIBLE');

  // Passive event after death ("was buried") is COMPATIBLE
  const buriedAfterDeath = checkPassageContradictions(
    [
      { passageId: 'P-BD1', speaker: 'Morgan', text: 'Victor died on Monday.' },
      { passageId: 'P-BD2', speaker: 'Morgan', text: 'Victor was buried on Tuesday.' },
    ],
    { knownEntities: ['Victor'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(buriedAfterDeath.verdict, 'COMPATIBLE');

  // 4. between_voices (Test 7: tagged competing_accounts and cites both voices)
  const betweenVoices = checkPassageContradictions(
    [
      { passageId: 'P-BV1', speaker: 'Elena', text: 'The intake hatch was open at 09:00.' },
      { passageId: 'P-BV2', speaker: 'Victor', text: 'The intake hatch was locked at 09:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(betweenVoices.verdict, 'CONFLICT');
  assert.equal(betweenVoices.conflicts.length, 1);
  const bv = betweenVoices.conflicts[0];
  assert.equal(bv.kind, 'between_voices');
  assert.equal(bv.underlyingKind, 'opposite_claims');
  assert.equal(bv.attribution, 'competing_accounts');
  assert.deepEqual(bv.voices, ['Elena', 'Victor']);
  assert.equal(bv.distinctVoiceCount, 2);
  assert.match(bv.summary, /Elena/);
  assert.match(bv.summary, /Victor/);
});

test('R3 returns COMPATIBLE on agreeing/disjoint/non-fact controls (Test 11) and UNKNOWN when time order is missing', () => {
  // Agreeing control (locked vs shut map to same canonical value 'closed')
  const agreeing = checkPassageContradictions(
    [
      { passageId: 'P-A1', speaker: 'Elena', text: 'The hatch was locked at 09:00.' },
      { passageId: 'P-A2', speaker: 'Victor', text: 'The hatch was shut at 09:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(agreeing.verdict, 'COMPATIBLE');
  assert.equal(agreeing.conflicts.length, 0);

  // Disjoint time windows
  const disjoint = checkPassageContradictions(
    [
      { passageId: 'P-DJ1', speaker: 'Elena', text: 'The hatch was open at 08:00.' },
      { passageId: 'P-DJ2', speaker: 'Elena', text: 'The hatch was locked at 14:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(disjoint.verdict, 'COMPATIBLE');
  assert.equal(disjoint.conflicts.length, 0);

  // Non-fact modes never trigger contradiction
  const nonFact = checkPassageContradictions(
    [
      { passageId: 'P-NF1', speaker: 'Elena', text: 'I was meaning to lock the hatch.' },
      { passageId: 'P-NF2', speaker: 'Elena', text: 'I expect the hatch is open.' },
      { passageId: 'P-NF3', speaker: 'Elena', text: 'If the hatch is locked, wait outside.' },
      { passageId: 'P-NF4', speaker: 'Elena', text: 'The hatch looked as if it was open.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(nonFact.verdict, 'COMPATIBLE');
  assert.equal(nonFact.conflicts.length, 0);

  // UNKNOWN when time order is missing or cross-domain unorderable
  const unknownEndedOrder = checkPassageContradictions(
    [
      { passageId: 'P-U1', speaker: 'Morgan', text: 'The backup valve was no longer active.' },
      { passageId: 'P-U2', speaker: 'Morgan', text: 'The backup valve was active.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(unknownEndedOrder.verdict, 'UNKNOWN');
  assert.equal(unknownEndedOrder.conflicts.length, 0);
  assert.equal(unknownEndedOrder.unknowns.length, 1);

  const unknownCrossDomain = checkPassageContradictions(
    [
      { passageId: 'P-U3', speaker: 'Morgan', text: 'The hatch was open at 09:00.' },
      { passageId: 'P-U4', speaker: 'Morgan', text: 'The hatch was locked on Tuesday.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(unknownCrossDomain.verdict, 'UNKNOWN');

  const unknownOneAnchored = checkPassageContradictions(
    [
      { passageId: 'P-U5', speaker: 'Morgan', text: 'The hatch was open at 09:00.' },
      { passageId: 'P-U6', speaker: 'Morgan', text: 'The hatch was locked.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(unknownOneAnchored.verdict, 'UNKNOWN');

  const unknownLocNoTime = checkPassageContradictions(
    [
      { passageId: 'P-U7', speaker: 'Morgan', text: 'Elena was in the dock.' },
      { passageId: 'P-U8', speaker: 'Morgan', text: 'Elena was in the lighthouse.' },
    ],
    { knownEntities: ['Elena'], wordTables: NEUTRAL_TEST_WORD_TABLES },
  );
  assert.equal(unknownLocNoTime.verdict, 'UNKNOWN');

  // "without" polarity nuance
  assert.equal(
    deriveTextPolarityForEvidence('The iron gate opened promptly at midnight without any alarm sounding.'),
    'yes',
  );
  assert.equal(deriveTextPolarityForEvidence('The cabinet was without power.'), 'no');
  assert.equal(deriveTextPolarityForEvidence('The door was not locked.'), 'no');
});

test('R3 counts witnesses strictly by distinct voice and stays immune to caller labels (Test 9)', () => {
  const extracted = extractClaimsFromPassages(
    [
      { passageId: 'W-1', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'W-2', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'W-3', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'W-4', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'W-5', speaker: 'Elena', text: 'The east hatch was locked at 09:00.' },
      { passageId: 'W-6', speaker: 'Victor', text: 'The east hatch was not locked at 09:00.' },
    ],
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  ).claims;

  const voiceCount = countDistinctWitnessVoices(extracted);
  assert.deepEqual(voiceCount.supportingVoices, ['Elena']);
  assert.deepEqual(voiceCount.contradictingVoices, ['Victor']);
  assert.equal(voiceCount.distinctVoiceCount, 2);
  assert.equal(voiceCount.supportingPassageCount, 5);
  assert.equal(voiceCount.contradictingPassageCount, 1);

  // Flip claim.polarity & claim.mode labels + attach bogus caller metadata: output MUST stay identical
  const baseResult = checkClaimContradictions(extracted, { wordTables: NEUTRAL_TEST_WORD_TABLES });
  const tamperedClaims = extracted.map((c) => ({
    ...c,
    polarity: c.polarity === 'yes' ? 'no' : 'yes',
    mode: 'hypothetical',
    callerLabel: 'override-compatible',
  }));
  const tamperedResult = checkClaimContradictions(tamperedClaims, { wordTables: NEUTRAL_TEST_WORD_TABLES });
  assert.deepEqual(tamperedResult, baseResult);

  // Single pair assessment ignores caller labels
  const pairBase = assessClaimPairContradiction(extracted[0], extracted[5], {
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  const pairTampered = assessClaimPairContradiction(tamperedClaims[0], tamperedClaims[5], {
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  assert.deepEqual(pairTampered, pairBase);
});

test('R3 MCP odin_synthesis weigh_evidence ignores caller-supplied polarity labels and leaves canon untouched (Test 9, Test 17)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r3-weigh-'));
  const { session, mcp } = openSession(dir);
  try {
    const hashBefore = session.getEngine().queries.canonicalHash();
    const scenarios = [
      {
        name: 'negated_pair',
        claimSubject: 'east_hatch_status',
        excerpts: ['The east hatch was locked.', 'The east hatch was not locked.'],
        expectedDisputed: true,
        expectedSupporting: 1,
        expectedContradicting: 1,
      },
      {
        name: 'slot_conflict_pair',
        claimSubject: 'intake_hatch_status',
        excerpts: ['The intake hatch was locked.', 'The intake hatch was open.'],
        expectedDisputed: true,
        expectedSupporting: 1,
        expectedContradicting: 1,
      },
      {
        name: 'agreeing_pair',
        claimSubject: 'north_hatch_status',
        excerpts: ['The north hatch was locked.', 'The north hatch was shut.'],
        expectedDisputed: false,
        expectedSupporting: 2,
        expectedContradicting: 0,
      },
    ];
    const labelPermutations = [
      ['supports', 'supports'],
      ['contradicts', 'contradicts'],
      ['contradicts', 'supports'],
      [undefined, undefined],
    ];

    let reqId = 1;
    for (const sc of scenarios) {
      let baseline = null;
      for (const perm of labelPermutations) {
        const sources = sc.excerpts.map((excerpt, idx) => ({
          sourceId: `https://witness-${idx}.example/log`,
          trustTier: 'report',
          excerpt,
          ...(perm[idx] !== undefined ? { polarity: perm[idx] } : {}),
        }));
        const res = await callTool(mcp, reqId++, 'odin_synthesis', {
          action: 'weigh_evidence',
          claimSubject: sc.claimSubject,
          sources,
        });
        assert.equal(res.result.structuredContent.ok, true);
        assert.equal(res.result.structuredContent.polaritySource, 'text_derived');
        assert.equal(res.result.structuredContent.verdict.disputed, sc.expectedDisputed, sc.name);
        assert.equal(res.result.structuredContent.verdict.supportingCount, sc.expectedSupporting, sc.name);
        assert.equal(res.result.structuredContent.verdict.contradictingCount, sc.expectedContradicting, sc.name);

        const snapshot = {
          text: res.result.content[0].text,
          structured: res.result.structuredContent,
        };
        if (!baseline) {
          baseline = snapshot;
        } else {
          assert.deepEqual(snapshot, baseline, `Caller label permutation changed output for ${sc.name}`);
        }
      }
    }

    assert.equal(session.getEngine().queries.canonicalHash(), hashBefore);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R3 respects Heimdall sealed filtering, preserves canon hash (Test 17), and is locale-deterministic', () => {
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  const world = engine.store.getWorld('default');
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'P-SEAL-C',
      title: 'Sealed Log',
      sig: 'SEC',
      type: 'SEC',
      tags: ['passage'],
      content: 'The east hatch was locked at 09:00.',
      boundary: {
        state: 'sealed',
        clearance: 'hidden',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        shadowGated: false,
      },
    },
  });
  const hashBefore = engine.queries.canonicalHash();

  const passages = [
    { passageId: 'P-PUB-C', speaker: 'Elena', text: 'The east hatch was open at 09:00.' },
    {
      passageId: 'P-SEAL-C',
      speaker: 'Victor',
      boundary: { state: 'sealed' },
      text: 'The east hatch was locked at 09:00.',
    },
  ];
  const readerRes = checkPassageContradictions(passages, {
    observerRole: 'reader',
    world,
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  assert.equal(readerRes.verdict, 'COMPATIBLE');
  assert.equal(readerRes.conflicts.length, 0);

  const creatorRes = checkPassageContradictions(passages, {
    observerRole: 'creator',
    world,
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  assert.equal(creatorRes.verdict, 'CONFLICT');
  assert.equal(creatorRes.conflicts.length, 1);
  assert.equal(engine.queries.canonicalHash(), hashBefore);

  // Dual-locale C vs tr_TR.UTF-8 byte-identical check
  const childScript = `
    import { checkPassageContradictions, NEUTRAL_TEST_WORD_TABLES } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    const res = checkPassageContradictions([
      { passageId: 'P1', speaker: 'Elena', text: 'The intake hatch was open at 09:00.' },
      { passageId: 'P2', speaker: 'Victor', text: 'The intake hatch was locked at 09:00.' },
      { passageId: 'P3', speaker: 'Elena', text: 'Beacon I stayed open at dusk.' },
      { passageId: 'P4', speaker: 'Elena', text: 'Beacon i was dead at dusk.' },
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

test('R3 weigh_evidence compares excerpts against propositional claimSubject and keeps unrelated statements neutral', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r3-weigh-claim-'));
  const { session, mcp } = openSession(dir);
  try {
    const hashBefore = session.getEngine().queries.canonicalHash();
    const claimSubject = 'The east hatch was locked.';

    // 1. Single meaning-opposite excerpt counts as contradicting (even when caller says supports)
    const singleContra = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject,
      sources: [
        { sourceId: 'https://w1.example/log', polarity: 'supports', trustTier: 'report', excerpt: 'The east hatch was open.' },
      ],
    });
    assert.equal(singleContra.result.structuredContent.verdict.supportingCount, 0);
    assert.equal(singleContra.result.structuredContent.verdict.contradictingCount, 1);
    assert.equal(singleContra.result.structuredContent.neutralCount, 0);

    // 2. Two meaning-opposite excerpts both count as contradicting
    const doubleContra = await callTool(mcp, 2, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject,
      sources: [
        { sourceId: 'https://w1.example/log', polarity: 'supports', trustTier: 'report', excerpt: 'The east hatch was open.' },
        { sourceId: 'https://w2.example/log', polarity: 'supports', trustTier: 'report', excerpt: 'The east hatch was unlocked.' },
      ],
    });
    assert.equal(doubleContra.result.structuredContent.verdict.supportingCount, 0);
    assert.equal(doubleContra.result.structuredContent.verdict.contradictingCount, 2);
    assert.equal(doubleContra.result.structuredContent.neutralCount, 0);

    // 3. Unrelated excerpt stays neutral (isTbd: true, zero support/contradict)
    const unrelated = await callTool(mcp, 3, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject,
      sources: [
        { sourceId: 'https://w1.example/log', polarity: 'supports', trustTier: 'report', excerpt: 'Rain fell softly over the harbor.' },
      ],
    });
    assert.equal(unrelated.result.structuredContent.verdict.supportingCount, 0);
    assert.equal(unrelated.result.structuredContent.verdict.contradictingCount, 0);
    assert.equal(unrelated.result.structuredContent.neutralCount, 1);
    assert.equal(unrelated.result.structuredContent.verdict.isTbd, true);

    // 4. Subject-only unrelated attribute stays neutral
    const unrelatedAttr = await callTool(mcp, 4, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject,
      sources: [
        { sourceId: 'https://w1.example/log', polarity: 'supports', trustTier: 'report', excerpt: 'The east hatch was painted blue.' },
      ],
    });
    assert.equal(unrelatedAttr.result.structuredContent.verdict.supportingCount, 0);
    assert.equal(unrelatedAttr.result.structuredContent.verdict.contradictingCount, 0);
    assert.equal(unrelatedAttr.result.structuredContent.neutralCount, 1);

    // 5. Mixed trio (supporting + contradicting + neutral) invariant across caller polarity permutations
    const labelPerms = [
      ['supports', 'supports', 'supports'],
      ['contradicts', 'contradicts', 'contradicts'],
      ['contradicts', 'supports', 'contradicts'],
      [undefined, undefined, undefined],
    ];
    let baseline = null;
    let id = 10;
    for (const perm of labelPerms) {
      const res = await callTool(mcp, id++, 'odin_synthesis', {
        action: 'weigh_evidence',
        claimSubject,
        sources: [
          { sourceId: 'https://a.example/1', trustTier: 'report', excerpt: 'The east hatch was shut.', ...(perm[0] ? { polarity: perm[0] } : {}) },
          { sourceId: 'https://b.example/2', trustTier: 'report', excerpt: 'The east hatch was open.', ...(perm[1] ? { polarity: perm[1] } : {}) },
          { sourceId: 'https://c.example/3', trustTier: 'report', excerpt: 'The bakery closed early on Friday.', ...(perm[2] ? { polarity: perm[2] } : {}) },
        ],
      });
      const sc = res.result.structuredContent;
      assert.equal(sc.verdict.supportingCount, 1);
      assert.equal(sc.verdict.contradictingCount, 1);
      assert.equal(sc.neutralCount, 1);
      assert.equal(sc.verdict.disputed, true);
      const snap = { text: res.result.content[0].text, structured: sc };
      if (!baseline) baseline = snap;
      else assert.deepEqual(snap, baseline);
    }

    assert.equal(session.getEngine().queries.canonicalHash(), hashBefore);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

