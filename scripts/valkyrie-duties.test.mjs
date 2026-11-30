import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  defaultRootSynsetForPos,
  getDefaultYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
} from '../packages/core/dist/index.js';
import {
  brynhildrAuditConcept,
  eirRepairConcept,
  freyaArbitrateConcepts,
  rotaScoutConcepts,
  runConceptPass,
  sigrunVerifyConcept,
} from '../packages/swarm/dist/index.js';

function teach(lex, lemma, gloss) {
  const res = lex.commitLexicalProposal({
    lemma,
    pos: 'NOUN',
    gloss,
    hypernymId: defaultRootSynsetForPos('NOUN'),
    tags: [],
    materializeMeronymStubs: false,
    overwrite: true,
    actor: 'user:manual',
    rationale: 'valkyrie duties test fixture',
  });
  assert.equal(res.evaluation.ok, true, `teach(${lemma}) failed: ${(res.evaluation.reasons ?? []).join('; ')}`);
}

test('Valkyrie duties: Rota scouts, Sigrun verifies, Eir pivots once, Brynhildr audits, Freya stages; deterministic and zero-mutation', () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();
  teach(lex, 'murder', 'The unlawful killing of one person by another person.');
  teach(lex, 'mystery', 'A story or puzzle dealing with unexplained events and their eventual solution.');
  const synsetsBefore = lex.listSynsets().length;

  const texts = [
    { text: 'I really enjoy a good murder mystery.' },
    { text: 'The murder mystery had a hard ending.', sourceNuid: 'N-OK' },
    { text: 'kinda together thing aren\'t you' },
  ];

  // Rota scouts recurring compounds and ignores filler / contractions
  const scouted = rotaScoutConcepts(texts, { lexicon: lex });
  assert.deepEqual(scouted.map((p) => p.lemma), ['murder_mystery']);
  assert.equal(scouted[0].recurrence, 2);
  assert.deepEqual(scouted[0].sourceNuids, ['N-OK']);

  // Full pass stages it with every Valkyrie verdict ok and a ready offline gloss
  const pass = runConceptPass(texts, { lexicon: lex });
  assert.equal(pass.staged.length, 1);
  assert.equal(pass.rejected.length, 0);
  const staged = pass.staged[0];
  assert.equal(staged.status, 'staged');
  assert.equal(staged.glossSource, 'offline-compositional');
  assert.deepEqual(
    staged.verdicts.map((v) => [v.valkyrie, v.ok]),
    [['rota', true], ['sigrun', true], ['brynhildr', true], ['freya', true]],
  );

  // Deterministic and zero mutation of the lexicon
  assert.deepEqual(runConceptPass(texts, { lexicon: lex }), pass);
  assert.equal(lex.listSynsets().length, synsetsBefore);

  // Sigrun: unknown component is rejected with a clear code and Eir cannot repair it
  const rc = runConceptPass([{ text: 'A fast race car sped by.' }, { text: 'The race car won.' }], { lexicon: lex });
  const rcRejected = rc.rejected.find((p) => p.lemma === 'race_car');
  assert.ok(rcRejected, 'race car should be rejected while its words are unknown');
  assert.ok(rcRejected.verdicts.find((v) => v.valkyrie === 'sigrun').codes.includes('unknown_component'));
  assert.equal(rc.staged.some((p) => p.lemma === 'race_car'), false);

  // Eir: a gloss that only restates its components pivots to LM-assisted exactly once
  teach(lex, 'race', 'a car of the race');
  teach(lex, 'car', 'a race of the car');
  const thin = scouted.length ? rotaScoutConcepts([{ text: 'A fast race car sped by.' }, { text: 'The race car won.' }], { lexicon: lex }) : [];
  const thinCand = thin.find((p) => p.lemma === 'race_car');
  assert.ok(thinCand, 'race car should be scouted once words exist');
  const sig = sigrunVerifyConcept(thinCand, lex);
  assert.equal(sig.ok, false);
  assert.deepEqual(sig.codes, ['circular_gloss']);
  const repaired = eirRepairConcept(thinCand, sig, new Set());
  assert.ok(repaired);
  assert.equal(repaired.proposal.glossSource, 'needs-lm');
  assert.equal(repaired.failedApproachKey, 'race_car:offline-gloss');
  assert.equal(eirRepairConcept(thinCand, sig, new Set([repaired.failedApproachKey])), null);

  const pivoted = runConceptPass(
    [{ text: 'A fast race car sped by.' }, { text: 'The race car won.' }],
    { lexicon: lex },
  );
  const pivotedStaged = pivoted.staged.find((p) => p.lemma === 'race_car');
  assert.ok(pivotedStaged);
  assert.equal(pivotedStaged.glossSource, 'needs-lm');
  assert.deepEqual(pivoted.failedApproaches, ['race_car:offline-gloss']);

  const retried = runConceptPass(
    [{ text: 'A fast race car sped by.' }, { text: 'The race car won.' }],
    { lexicon: lex, failedApproaches: new Set(['race_car:offline-gloss']) },
  );
  assert.equal(retried.staged.some((p) => p.lemma === 'race_car'), false);
  assert.ok(retried.rejected.some((p) => p.lemma === 'race_car'));

  // Brynhildr: sealed-only sources are rejected; a chat mention keeps it alive; hidden terms leak-block
  const sealedOnly = runConceptPass(
    [{ text: 'The murder mystery is sealed in the vault.', sourceNuid: 'N-SEALED' }],
    { lexicon: lex, blockedSourceNuids: new Set(['N-SEALED']) },
  );
  assert.equal(sealedOnly.staged.length, 0);
  assert.ok(sealedOnly.rejected[0].verdicts.find((v) => v.valkyrie === 'brynhildr').codes.includes('sealed_source'));

  const mixed = runConceptPass(
    [
      { text: 'My murder mystery night is planned.' },
      { text: 'The murder mystery is sealed in the vault.', sourceNuid: 'N-SEALED' },
    ],
    { lexicon: lex, blockedSourceNuids: new Set(['N-SEALED']) },
  );
  assert.equal(mixed.staged.length, 1);
  assert.deepEqual(mixed.staged[0].sourceNuids, []);

  const leaky = runConceptPass(texts, { lexicon: lex, hiddenTerms: new Set(['unlawful']) });
  assert.equal(leaky.staged.length, 0);
  assert.ok(leaky.rejected[0].verdicts.find((v) => v.valkyrie === 'brynhildr').codes.includes('hidden_term_leak'));

  // Freya never promotes a proposal that carries a failed verdict
  const arbitrated = freyaArbitrateConcepts([
    { ...staged, verdicts: [...staged.verdicts.slice(0, 2), { valkyrie: 'brynhildr', ok: false, reasons: ['x'], codes: ['x'] }] },
  ]);
  assert.equal(arbitrated.staged.length, 0);
  assert.equal(arbitrated.rejected[0].status, 'rejected');
  assert.equal(brynhildrAuditConcept(staged, {}).ok, true);

  resetDefaultYggdrasilLexicon();
});

test('Observatory Valkyrie concept pass: stages from chat with zero LM calls, apply is one undoable batch, dismiss sticks, valkyrie_fork reports evidence', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-valkyrie-concepts-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;

  let lmCalls = 0;
  const mockLm = http.createServer(async (req, res) => {
    for await (const _ of req) { /* drain */ }
    lmCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ response: 'unused' }));
  });

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();
  teach(lex, 'murder', 'The unlawful killing of one person by another person.');
  teach(lex, 'mystery', 'A story or puzzle dealing with unexplained events and their eventual solution.');
  teach(lex, 'night', 'The period of darkness between sunset and sunrise each day.');
  teach(lex, 'owl', 'A nocturnal bird of prey with large forward facing eyes.');

  const chat = (message) =>
    fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, backendMode: 'odin-direct' }),
    }).then((r) => r.json());
  let base = '';

  try {
    await new Promise((resolve) => mockLm.listen(0, '127.0.0.1', resolve));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;

    await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          cards: [
            {
              id: 1,
              nuid: 'ODIN-CPT-ORBIT-FE-SYD',
              title: 'Orbital Cavity',
              sig: 'CPT',
              type: 'CPT',
              tags: ['anatomy'],
              content: 'The Orbital Cavity protects the optic globe.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
          ],
          links: [],
        },
      }),
    });

    await chat('I enjoy a good murder mystery on a quiet evening.');
    await chat('This murder mystery has a hard puzzle.');

    // Scan + list via chat
    const listRes = await chat('what concepts have you noticed?');
    assert.equal(listRes.toolResult?.tool, 'concept_proposals');
    assert.ok(listRes.toolResult.data.staged.includes('murder mystery'), listRes.reply);

    // Staging never created a vault card
    const stagedApi = await fetch(`${base}/api/concepts/staged`).then((r) => r.json());
    assert.ok(stagedApi.staged.some((p) => p.lemma === 'murder_mystery'));

    // Apply commits one undoable batch with a materialized concept card
    const applyRes = await chat('apply concept murder mystery');
    assert.equal(applyRes.toolResult?.tool, 'concept_apply');
    assert.equal(applyRes.toolResult?.mutated, true);
    assert.match(applyRes.toolResult.batchId, /^concept-pass-/);
    assert.ok(applyRes.toolResult.cardNuid);
    const afterApply = await fetch(`${base}/api/concepts/staged`).then((r) => r.json());
    assert.equal(afterApply.staged.some((p) => p.lemma === 'murder_mystery'), false);
    assert.equal(lex.lookupSynsetsForWord('murder_mystery').some((s) => !s.id.endsWith('.part')), true);

    const present = await chat('neighbors of murder mystery');
    assert.equal(present.toolResult?.tool, 'huginn_parents');
    assert.equal(present.toolResult?.ok, true, present.reply);

    const undoRes = await chat('undo last change');
    assert.equal(undoRes.toolResult?.tool, 'mimir_undo');
    assert.equal(undoRes.toolResult?.mutated, true);
    const gone = await chat('neighbors of murder mystery');
    assert.equal(gone.toolResult?.ok, false, 'concept card should be gone after undoing the apply batch');

    // Dismiss sticks across re-scans
    await chat('The night owl hooted at the barn.');
    await chat('That night owl was loud.');
    const scan2 = await chat('list concepts');
    assert.ok(scan2.toolResult.data.staged.includes('night owl'), scan2.reply);
    const dismissRes = await chat('dismiss concept night owl');
    assert.equal(dismissRes.toolResult?.tool, 'concept_dismiss');
    assert.equal(dismissRes.toolResult?.ok, true);
    const scan3 = await fetch(`${base}/api/concepts/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).then((r) => r.json());
    assert.equal(scan3.staged.some((p) => p.lemma === 'night_owl'), false);

    // valkyrie_fork now reports concrete evidence, still dry-run by default
    const valkRes = await chat('run a valkyrie check on Orbital Cavity');
    assert.equal(valkRes.toolResult?.tool, 'valkyrie_fork');
    assert.equal(valkRes.toolResult?.data?.dryRun, true);
    assert.equal(valkRes.toolResult?.mutated, false);
    assert.equal(typeof valkRes.toolResult?.data?.audit?.tbdCount, 'number');
    assert.match(valkRes.toolResult.summary, /Sigrún: \d+ unresolved \[TBD\]/);

    // The whole Valkyrie concept path used zero LM calls
    assert.equal(lmCalls, 0);
  } finally {
    server.closeAllConnections?.();
    mockLm.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockLm.close(resolve));
    resetDefaultYggdrasilLexicon();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
