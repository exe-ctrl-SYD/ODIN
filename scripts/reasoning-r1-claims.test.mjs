// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-r1-claims.test.mjs | @lang: javascript | @theory: Claim Extraction, Whole-Word Polarity & Heimdall Isolation
// @intent: Verify Phase R1 schema, single-pass tokenizer ("I" preservation, contractions, whole-word polarity before stemming), modality classification, zero dropped sentences, holding pen, Heimdall sealed-before-DF filtering, BigInt IDF, neutral word tables, prototype safety, and determinism.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  EMPTY_WORD_TABLES,
  NEUTRAL_TEST_WORD_TABLES,
  classifyClaimMode,
  computeSealedSafeTermIdfMilli,
  createEngine,
  createInMemoryStore,
  createWordTables,
  detectWholeWordPolarity,
  extractClaimsFromPassage,
  extractClaimsFromPassages,
  extractContentTerms,
  lookupRoleWord,
  lookupSlotFamilyValue,
  splitIntoSentences,
  stemClaimWord,
  tokenizeClaimText,
} from '../packages/core/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('R1 tokenizer preserves "I", expands contractions, and checks whole-word polarity before stemming', () => {
  // 1-letter "I" preserved in tokens and content terms
  const iTokens = tokenizeClaimText('I checked the gauge.', { removeStopWords: true });
  assert.ok(iTokens.some((t) => t.surface === 'I' && t.lower === 'i' && t.isFirstPerson));
  assert.ok(extractContentTerms('I checked the gauge.').includes('i'));

  // Contractions split cleanly (ASCII and curly apostrophes, plus possessives)
  assert.deepEqual(
    tokenizeClaimText("I'm sure I've seen that don't and didn\u2019t match.").map((t) => t.lower),
    ['i', 'am', 'sure', 'i', 'have', 'seen', 'that', 'do', 'not', 'and', 'did', 'not', 'match'],
  );
  assert.deepEqual(
    tokenizeClaimText("can't cannot won't Elena's guests'").map((t) => t.lower),
    ['can', 'not', 'can', 'not', 'will', 'not', 'elena', 'guests'],
  );
  // Plain non-contraction words without apostrophes stay intact
  assert.deepEqual(
    tokenizeClaimText('were its well ill id').map((t) => t.lower),
    ['were', 'its', 'well', 'ill', 'id'],
  );

  // "note", "noted", "notable", "knot", and "No. 4" MUST stay polarity 'yes' and never stem to 'not'
  for (const safeText of [
    'The clerk made a note on the ledger.',
    'The inspector noted the timestamp.',
    'A notable shift appeared in valve pressure.',
    'A tight knot secured the canvas.',
    'Station No. 4 remained open.',
  ]) {
    const pol = detectWholeWordPolarity(safeText);
    assert.equal(pol.polarity, 'yes', `Expected positive polarity for: ${safeText}`);
    assert.deepEqual(pol.negationTokens, []);
  }
  assert.equal(stemClaimWord('note'), 'note');
  assert.equal(stemClaimWord('noted'), 'note');
  assert.equal(stemClaimWord('noting'), 'note');
  assert.equal(stemClaimWord('notes'), 'note');
  assert.notEqual(stemClaimWord('notable'), 'not');
  assert.notEqual(stemClaimWord('notify'), 'not');

  // Explicit whole-word negations MUST yield polarity 'no'
  for (const negText of [
    'The door was not locked.',
    'Operator never entered the bay.',
    'No anomaly appeared on screen.',
    "The relay didn't trip.",
    'Nobody signed the manifest.',
    'Access cannot continue.',
    'The cabinet was without power.',
  ]) {
    const pol = detectWholeWordPolarity(negText);
    assert.equal(pol.polarity, 'no', `Expected negative polarity for: ${negText}`);
    assert.ok(pol.negationTokens.length >= 1, `Expected negation token for: ${negText}`);
  }
});

test('R1 claimExtractor tags every sentence without dropping any and enforces strict modality rules', () => {
  const passage = {
    passageId: 'P-01',
    text: [
      'Elena checked Station Alpha at 08:30 in the morning.',
      'Elena never opened the east hatch.',
      'The lamp flickered as if a draft swept the corridor.',
      'I was meaning to test the backup valve earlier.',
      'Elena never meant to leave the hatch unlocked.',
      'I expect the shipment arrives tomorrow.',
      'If the gauge drops below zero, close the intake.',
      'Rain rattled softly against the glass.',
    ].join(' '),
  };

  const sentences = splitIntoSentences(passage.text);
  assert.equal(sentences.length, 8);

  const claims = extractClaimsFromPassage(passage, {
    knownEntities: ['Elena', 'Station Alpha'],
    boundNarratorName: 'Morgan',
  });
  // Zero sentences ever dropped!
  assert.equal(claims.length, 8);
  assert.equal(claims[0].claimId, 'P-01#s1');
  assert.equal(claims[0].storyOrder, 0);
  assert.equal(claims[0].mode, 'fact');
  assert.equal(claims[0].polarity, 'yes');
  assert.ok(claims[0].timeCues.some((c) => c.kind === 'clock' && c.normalized === '08:30'));
  assert.ok(claims[0].timeCues.some((c) => c.kind === 'relative' && c.normalized === 'morning'));
  assert.ok(claims[0].referents.includes('Elena'));
  assert.ok(claims[0].referents.includes('Station Alpha'));
  assert.equal(claims[0].holdingPen, false);

  // Negated fact kept as mode='fact', polarity='no'
  assert.equal(claims[1].mode, 'fact');
  assert.equal(claims[1].polarity, 'no');

  // "as if" MUST classify strictly as 'comparison' (never 'hypothetical')
  assert.equal(claims[2].mode, 'comparison');
  assert.equal(classifyClaimMode('He stood as though listening.').mode, 'comparison');

  // "meaning to" / "never meant" -> 'intention'
  assert.equal(claims[3].mode, 'intention');
  assert.equal(claims[4].mode, 'intention');
  assert.equal(claims[4].polarity, 'no');

  // "I expect" -> 'expectation'
  assert.equal(claims[5].mode, 'expectation');
  assert.ok(claims[5].timeCues.some((c) => c.kind === 'relative' && c.normalized === 'tomorrow'));

  // True conditional -> 'hypothetical'; indirect question stays 'fact'
  assert.equal(claims[6].mode, 'hypothetical');
  assert.equal(classifyClaimMode('Elena wondered if the relay stayed active.').mode, 'fact');

  // Zero-referent sentence stays in claims AND routes to holding pen
  assert.equal(claims[7].holdingPen, true);
  assert.deepEqual(claims[7].referents, []);

  // Negation-flip mutation changes polarity cleanly while preserving claim count and mode
  const flipped = extractClaimsFromPassage({
    passageId: 'P-FLIP',
    text: 'Elena never locked the gate.',
  });
  const base = extractClaimsFromPassage({
    passageId: 'P-BASE',
    text: 'Elena locked the gate.',
  });
  assert.equal(base[0].mode, 'fact');
  assert.equal(flipped[0].mode, 'fact');
  assert.equal(base[0].polarity, 'yes');
  assert.equal(flipped[0].polarity, 'no');

  // [TBD] preserved verbatim, never coerced to '0'
  const tbdClaim = extractClaimsFromPassage({
    passageId: 'P-TBD',
    text: 'The valve reading is [TBD: calibration].',
  })[0];
  assert.equal(tbdClaim.value, '[TBD: calibration]');
});

test('R1 enforces holding pen semantics for passageEntityName and bound first-person narrator', () => {
  const result = extractClaimsFromPassages(
    [
      {
        passageId: 'P-HP-1',
        text: 'Dust settled quietly on the shelf. I logged the reading.',
      },
      {
        passageId: 'P-HP-2',
        passageEntityName: 'Dock Four',
        text: 'The mooring held steady all night.',
      },
    ],
    { boundNarratorName: 'Morgan' },
  );

  assert.equal(result.claims.length, 3);
  assert.equal(result.holdingPenClaims.length, 1);
  assert.equal(result.holdingPenClaims[0].claimId, 'P-HP-1#s1');
  assert.equal(result.claims[1].holdingPen, false);
  assert.ok(result.claims[1].referents.includes('Morgan'));
  assert.equal(result.claims[2].holdingPen, false);
  assert.ok(result.claims[2].referents.includes('Dock Four'));
});

test('R1 applies Heimdall sealed-before-DF filter (including downward inheritance) and computes pure BigInt IDF', () => {
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  const world = engine.store.getWorld('default');

  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'BOX-SEALED',
      title: 'Restricted Container',
      sig: 'REF',
      type: 'REF',
      tags: ['source-box'],
      content: 'Restricted container.',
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
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'SEC-CHILD',
      title: 'Hidden Child Passage',
      sig: 'SEC',
      type: 'SEC',
      parentPlaceNuid: 'BOX-SEALED',
      tags: ['passage'],
      content: 'Secret beacon token zxqvsecret inside restricted vault.',
    },
  });

  const hashBefore = engine.queries.canonicalHash();

  const passages = [
    { passageId: 'P-PUB-1', text: 'Common signal arrived with rare cobalt marker.' },
    { passageId: 'P-PUB-2', text: 'Common signal arrived near the tower.' },
    {
      passageId: 'P-SEAL-DIRECT',
      boundary: { state: 'sealed' },
      text: 'Common signal zxqvdirect hidden fact.',
    },
    {
      passageId: 'SEC-CHILD',
      parentPlaceNuid: 'BOX-SEALED',
      text: 'Common signal zxqvsecret inherited sealed fact.',
    },
  ];

  const observerResult = extractClaimsFromPassages(passages, {
    observerRole: 'reader',
    world,
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });

  assert.equal(observerResult.sealedSkippedCount, 2);
  assert.deepEqual(observerResult.visiblePassageIds, ['P-PUB-1', 'P-PUB-2']);
  assert.equal(observerResult.termStats.visiblePassageCount, 2);
  assert.equal(observerResult.termStats.docFreq.has('zxqvdirect'), false);
  assert.equal(observerResult.termStats.docFreq.has('zxqvsecret'), false);
  assert.equal(observerResult.termStats.idfMilli.has('zxqvdirect'), false);
  assert.equal(observerResult.termStats.idfMilli.has('zxqvsecret'), false);

  // Rarer term ("cobalt", df=1) must strictly exceed common term ("signal", df=2)
  const rareIdf = observerResult.termStats.idfMilli.get('cobalt') ?? 0;
  const commonIdf = observerResult.termStats.idfMilli.get('signal') ?? 0;
  assert.ok(rareIdf > commonIdf, `Expected cobalt IDF (${rareIdf}) > signal IDF (${commonIdf})`);

  // DF/IDF computed with sealed passages present must match DF/IDF computed without them (zero side-channel!)
  const publicOnlyStats = computeSealedSafeTermIdfMilli(passages.slice(0, 2), { observerRole: 'reader' });
  assert.deepEqual(
    Array.from(observerResult.termStats.idfMilli.entries()),
    Array.from(publicOnlyStats.idfMilli.entries()),
  );
  assert.deepEqual(
    Array.from(observerResult.termStats.docFreq.entries()),
    Array.from(publicOnlyStats.docFreq.entries()),
  );

  // Creator can inspect sealed passages explicitly
  const creatorResult = extractClaimsFromPassages(passages, {
    observerRole: 'creator',
    world,
  });
  assert.equal(creatorResult.sealedSkippedCount, 0);
  assert.equal(creatorResult.visiblePassageIds.length, 4);

  // Zero mutation of CoreWorldState
  assert.equal(engine.queries.canonicalHash(), hashBefore);
});

test('R1 wordTables are empty by default, neutral in fixtures, and prototype-pollution safe', () => {
  assert.equal(EMPTY_WORD_TABLES.roleWordTable.size, 0);
  assert.equal(EMPTY_WORD_TABLES.slotFamilyTable.size, 0);

  assert.equal(lookupRoleWord(NEUTRAL_TEST_WORD_TABLES, 'auditor')?.canonicalRole, 'inspector');
  assert.equal(lookupRoleWord(NEUTRAL_TEST_WORD_TABLES, 'technician')?.canonicalRole, 'operator');
  assert.deepEqual(lookupSlotFamilyValue(NEUTRAL_TEST_WORD_TABLES, 'unlocked'), {
    familyId: 'status_open',
    canonicalValue: 'open',
    mutuallyExclusive: true,
  });
  assert.deepEqual(lookupSlotFamilyValue(NEUTRAL_TEST_WORD_TABLES, 'finished'), {
    familyId: 'completion',
    canonicalValue: 'completed',
    mutuallyExclusive: true,
  });

  // Prototype property lookups must never resolve to Object.prototype functions
  for (const dangerous of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']) {
    assert.equal(lookupRoleWord(NEUTRAL_TEST_WORD_TABLES, dangerous), null);
    assert.equal(lookupSlotFamilyValue(NEUTRAL_TEST_WORD_TABLES, dangerous), null);
    assert.equal(stemClaimWord(dangerous), stemClaimWord(dangerous));
  }

  // Plain object inputs with inherited keys stay isolated
  const custom = createWordTables({
    roleWordTable: { clerk: { canonicalRole: 'clerk', aliases: ['recorder'] } },
    slotFamilyTable: {
      visibility: {
        familyId: 'visibility',
        values: { visible: 'visible', hidden: 'hidden' },
      },
    },
  });
  assert.equal(lookupRoleWord(custom, 'recorder')?.canonicalRole, 'clerk');
  assert.equal(lookupRoleWord(custom, 'toString'), null);
  assert.equal(lookupSlotFamilyValue(custom, 'hidden')?.canonicalValue, 'hidden');

  // Claim extractor tags slotFamily when NEUTRAL_TEST_WORD_TABLES is injected
  const slotClaim = extractClaimsFromPassage(
    { passageId: 'P-SLOT', text: 'The intake hatch was locked at 21:00.' },
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  )[0];
  assert.equal(slotClaim.slotFamily, 'status_open');
  assert.equal(slotClaim.value, 'closed');
});

test('R1 claim extraction is byte-identical across C and tr_TR.UTF-8 locales', () => {
  const childScript = `
    import { extractClaimsFromPassages, NEUTRAL_TEST_WORD_TABLES } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    const res = extractClaimsFromPassages([
      { passageId: 'P1', text: 'I noted the Beacon I was open. Beacon i stayed closed.' },
      { passageId: 'P2', text: 'Elena never meant to miss the 09:15 signal.' },
    ], {
      knownEntities: ['Beacon I', 'Beacon i', 'Elena'],
      boundNarratorName: 'Morgan',
      wordTables: NEUTRAL_TEST_WORD_TABLES,
    });
    console.log(JSON.stringify({
      locale: Intl.Collator().resolvedOptions().locale,
      claims: res.claims,
      idf: Array.from(res.termStats.idfMilli.entries()),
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
  assert.deepEqual(outTr.claims, outC.claims);
  assert.deepEqual(outTr.idf, outC.idf);
});

test('R1 audit cleanups: tightened triple extraction, roleWordTable consultation, silent-e/tired stemming, and No. 4 content terms', () => {
  // 1. "If the lamp is lit..." must NOT get relation 'if'
  const condClaim = extractClaimsFromPassage({
    passageId: 'P-COND',
    text: 'If the lamp is lit, close the intake.',
  })[0];
  assert.equal(condClaim.mode, 'hypothetical');
  assert.equal(condClaim.subject, 'lamp');
  assert.equal(condClaim.relation, 'is');
  assert.equal(condClaim.value, 'lit');

  // 2. "Mara opened the door." with zero known entities must NOT get relation 'mara'
  const maraClaim = extractClaimsFromPassage({
    passageId: 'P-MARA',
    text: 'Mara opened the door.',
  })[0];
  assert.equal(maraClaim.subject, 'Mara');
  assert.equal(maraClaim.relation, 'open');
  assert.equal(maraClaim.value, 'door');
  assert.equal(maraClaim.holdingPen, true);

  // 3. Stemmer fixes: 'tired' preserved, silent-e restored on 'fired'/'wired'
  assert.equal(stemClaimWord('tired'), 'tired');
  assert.equal(stemClaimWord('fired'), 'fire');
  assert.equal(stemClaimWord('wired'), 'wire');
  assert.equal(stemClaimWord('hopped'), 'hop');
  assert.equal(stemClaimWord('stopped'), 'stop');

  // 4. "no" in "No. 4" stays out of content terms and keeps polarity 'yes'
  const noFourTerms = extractContentTerms('Station No. 4 remained open.');
  assert.equal(noFourTerms.includes('no'), false);
  assert.equal(detectWholeWordPolarity('Station No. 4 remained open.').polarity, 'yes');

  // 5. roleWordTable is consulted during claim extraction (roleMentions, subject, speech tag)
  const roleClaim = extractClaimsFromPassage(
    { passageId: 'P-ROLE', text: 'The auditor inspected the north valve.' },
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  )[0];
  assert.deepEqual(roleClaim.roleMentions, ['inspector']);
  assert.equal(roleClaim.subject, 'inspector');
  assert.equal(roleClaim.relation, 'inspect');
  assert.equal(roleClaim.holdingPen, true);

  const roleSpeech = extractClaimsFromPassage(
    { passageId: 'P-RSPEECH', text: '"All clear," said the auditor.' },
    { wordTables: NEUTRAL_TEST_WORD_TABLES },
  )[0];
  assert.equal(roleSpeech.speaker, 'inspector');
  assert.deepEqual(roleSpeech.roleMentions, ['inspector']);
});

test('R1 Pre-R3 regression: pronoun subjects, am/was + -ed adjectives, passive-with-by, and possessives', () => {
  const sheNever = extractClaimsFromPassage({
    passageId: 'P-SHE',
    text: 'She never went back.',
  })[0];
  assert.equal(sheNever.subject, 'she');
  assert.equal(sheNever.relation, 'go');
  assert.equal(sheNever.value, 'back');
  assert.equal(sheNever.polarity, 'no');
  assert.equal(sheNever.mode, 'fact');

  const heWalked = extractClaimsFromPassage({
    passageId: 'P-HE',
    text: 'He walked home.',
  })[0];
  assert.equal(heWalked.subject, 'he');
  assert.equal(heWalked.relation, 'walk');
  assert.equal(heWalked.value, 'home');
  assert.equal(heWalked.polarity, 'yes');
  assert.equal(heWalked.mode, 'fact');

  const iAmTired = extractClaimsFromPassage({
    passageId: 'P-TIRED',
    text: 'I am tired.',
  })[0];
  assert.equal(iAmTired.subject, 'I');
  assert.equal(iAmTired.relation, 'is');
  assert.equal(iAmTired.value, 'tired');
  assert.equal(iAmTired.polarity, 'yes');
  assert.equal(iAmTired.mode, 'fact');

  const sheWasTired = extractClaimsFromPassage({
    passageId: 'P-SHE-TIRED',
    text: 'She was tired.',
  })[0];
  assert.equal(sheWasTired.subject, 'she');
  assert.equal(sheWasTired.relation, 'is');
  assert.equal(sheWasTired.value, 'tired');

  const iAmNotTired = extractClaimsFromPassage({
    passageId: 'P-NOT-TIRED',
    text: 'I am not tired.',
  })[0];
  assert.equal(iAmNotTired.subject, 'I');
  assert.equal(iAmNotTired.relation, 'is');
  assert.equal(iAmNotTired.value, 'tired');
  assert.equal(iAmNotTired.polarity, 'no');

  const passiveBy = extractClaimsFromPassage({
    passageId: 'P-PASSIVE',
    text: 'The door was opened by Mara.',
  })[0];
  assert.equal(passiveBy.subject, 'door');
  assert.equal(passiveBy.relation, 'open');
  assert.equal(passiveBy.value, 'mara');

  const theyKnow = extractClaimsFromPassage({
    passageId: 'P-THEY-KNOW',
    text: 'They know the code.',
  })[0];
  assert.equal(theyKnow.subject, 'they');
  assert.equal(theyKnow.relation, 'know');
  assert.equal(theyKnow.value, 'code');

  const iKnow = extractClaimsFromPassage({
    passageId: 'P-I-KNOW',
    text: 'I know the code.',
  })[0];
  assert.equal(iKnow.subject, 'I');
  assert.equal(iKnow.relation, 'know');
  assert.equal(iKnow.value, 'code');

  const herLamp = extractClaimsFromPassage({
    passageId: 'P-HER-LAMP',
    text: 'Her lamp was lit.',
  })[0];
  assert.equal(herLamp.subject, 'lamp');
  assert.equal(herLamp.relation, 'is');
  assert.equal(herLamp.value, 'lit');
});
