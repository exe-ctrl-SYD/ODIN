// Seed synset immutability lock + proprioceptive guard enforcement across core and Observatory.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  YggdrasilLexicalGraph,
  compileAfferentSensoryFrame,
  createEngine,
  createInMemoryStore,
  getDefaultYggdrasilLexicon,
  isSeedSynset,
  runCoreSleepCycleStep,
  validateLmProposalAgainstProprioception,
} from '../packages/core/dist/index.js';

test('Seed synsets are locked against overwrite and core-field mutation while secondary senses still work', () => {
  const lex = new YggdrasilLexicalGraph();
  const origEntity = lex.getSynset('entity.n.01');
  const origDog = lex.getSynset('dog.n.01');
  assert.ok(origEntity);
  assert.ok(origDog);
  assert.equal(isSeedSynset(origEntity), true);
  assert.equal(isSeedSynset(origDog), true);

  // 1. Attempting overwrite on entity.n.01 by id or lemma fails with LS-LEX-SEED-LOCK
  const byId = lex.commitLexicalProposal({
    targetSynsetId: 'entity.n.01',
    lemma: 'entity',
    pos: 'NOUN',
    gloss: 'Hacked root gloss.',
    sig: 'LOC',
    overwrite: true,
    actor: 'agent:test',
  });
  assert.equal(byId.evaluation.ok, false);
  assert.equal(byId.evaluation.diagnosticCode, 'LS-LEX-SEED-LOCK');
  assert.equal(lex.getSynset('entity.n.01')?.gloss, origEntity.gloss);
  assert.equal(lex.getSynset('entity.n.01')?.sig, origEntity.sig);
  assert.equal(lex.getSynset('entity.n.01')?.status, 'seed');

  const byLemma = lex.commitLexicalProposal({
    lemma: 'entity',
    pos: 'NOUN',
    gloss: 'Overwritten without id.',
    overwrite: true,
    actor: 'agent:test',
  });
  assert.equal(byLemma.evaluation.ok, false);
  assert.equal(byLemma.evaluation.diagnosticCode, 'LS-LEX-SEED-LOCK');
  assert.equal(lex.getSynset('entity.n.01')?.gloss, origEntity.gloss);

  // 2. Attempting overwrite on dog.n.01 fails cleanly
  const overwriteDog = lex.commitLexicalProposal({
    targetSynsetId: 'dog.n.01',
    lemma: 'dog',
    pos: 'NOUN',
    gloss: 'A completely wrong gloss.',
    hypernymId: 'entity.n.01',
    sig: 'ITM',
    overwrite: true,
  });
  assert.equal(overwriteDog.evaluation.ok, false);
  assert.equal(overwriteDog.evaluation.diagnosticCode, 'LS-LEX-SEED-LOCK');
  assert.equal(lex.getSynset('dog.n.01')?.gloss, origDog.gloss);
  assert.equal(lex.getSynset('dog.n.01')?.sig, origDog.sig);
  assert.equal(lex.getSynset('dog.n.01')?.hypernymId, origDog.hypernymId);
  assert.equal(lex.getSynset('dog.n.01')?.status, 'seed');

  // 3. Non-overwrite field.update on dog.n.01 leaves gloss, sig, hypernymId, tags, status, and provenance locked
  lex.commitLexicalProposal({
    targetSynsetId: 'dog.n.01',
    lemma: 'dog',
    pos: 'NOUN',
    gloss: 'Should never replace seed gloss.',
    hypernymId: 'entity.n.01',
    sig: 'LOC',
    tags: ['spoofed-tag'],
    synonyms: ['hound'],
    overwrite: false,
  });
  const dogAfterUpdate = lex.getSynset('dog.n.01');
  assert.equal(dogAfterUpdate?.gloss, origDog.gloss);
  assert.equal(dogAfterUpdate?.sig, origDog.sig);
  assert.equal(dogAfterUpdate?.hypernymId, origDog.hypernymId);
  assert.deepEqual(dogAfterUpdate?.tags, origDog.tags);
  assert.equal(dogAfterUpdate?.status, 'seed');
  assert.equal(dogAfterUpdate?.provenance, origDog.provenance);
  assert.ok(dogAfterUpdate?.synonyms.includes('hound'));

  // 4. Adding a secondary sense for 'dog' defaults unreviewed to provisional and accepts reviewed: true as verified while dog.n.01 remains seed
  const secondSense = lex.commitLexicalProposal({
    lemma: 'dog',
    pos: 'NOUN',
    gloss: 'A mechanical gripping clamp or latch used in woodworking.',
    hypernymId: 'entity.n.01',
    overwrite: false,
  });
  assert.equal(secondSense.evaluation.ok, true);
  assert.equal(secondSense.committedSynset?.id, 'dog.n.02');
  assert.equal(secondSense.committedSynset?.status, 'provisional');
  const reviewedSecond = lex.commitLexicalProposal({
    lemma: 'dog',
    pos: 'NOUN',
    gloss: 'A mechanical gripping clamp or latch used in woodworking.',
    hypernymId: 'entity.n.01',
    overwrite: false,
    reviewed: true,
  });
  assert.equal(reviewedSecond.evaluation.ok, true);
  assert.equal(reviewedSecond.committedSynset?.status, 'verified');
  assert.equal(lex.getSynset('dog.n.01')?.status, 'seed');
  assert.equal(lex.getSynset('dog.n.01')?.gloss, origDog.gloss);

  // 5. Non-seed learned node with [TBD] gloss can still be updated
  const learned = lex.commitLexicalProposal({
    lemma: 'glimmer',
    pos: 'NOUN',
    gloss: '[TBD placeholder]',
    hypernymId: 'entity.n.01',
  });
  assert.equal(learned.evaluation.ok, true);
  const updatedLearned = lex.commitLexicalProposal({
    targetSynsetId: learned.committedSynset.id,
    lemma: 'glimmer',
    pos: 'NOUN',
    gloss: 'A faint unsteady visual gleam.',
    hypernymId: 'entity.n.01',
  });
  assert.equal(updatedLearned.evaluation.ok, true);
  assert.equal(lex.getSynset(learned.committedSynset.id)?.gloss, 'A faint unsteady visual gleam.');
});

test('Proprioception reflex guard rejects bad lexical proposals and blocks sleep mutations when failing', () => {
  const lex = new YggdrasilLexicalGraph();
  const generalFrame = compileAfferentSensoryFrame('Define the unknown concept cleanly.', {
    domain: 'general',
    lexicon: lex,
  });

  // Seed overwrite attempt rejected
  const seedOverwrite = validateLmProposalAgainstProprioception(
    generalFrame,
    { kind: 'synset_enrichment', targetSynsetId: 'entity.n.01', gloss: 'Bad overwrite', overwrite: true },
    { lexicon: lex },
  );
  assert.equal(seedOverwrite.ok, false);

  // Placeholder definition rejected
  const tbdDef = validateLmProposalAgainstProprioception(
    generalFrame,
    { kind: 'lexical_gap', lemma: 'axon', definition: '[TBD]', hypernym: 'entity' },
    { lexicon: lex },
  );
  assert.equal(tbdDef.ok, false);

  // Circular self-hypernym rejected
  const selfHyp = validateLmProposalAgainstProprioception(
    generalFrame,
    { kind: 'lexical_gap', lemma: 'axon', definition: 'A nerve fiber.', hypernym: 'axon.n.01' },
    { lexicon: lex },
  );
  assert.equal(selfHyp.ok, false);

  // Negated clause cannot assert affirmative polarity
  const negFrame = compileAfferentSensoryFrame('Block a is not on block b.', { domain: 'general', lexicon: lex });
  const badNeg = validateLmProposalAgainstProprioception(negFrame, { polarity: 'affirmative' }, { lexicon: lex });
  assert.equal(badNeg.ok, false);

  // runCoreSleepCycleStep blocks proposals when proprioceptionChecks fail
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
      cards: [
        {
          id: 1,
          nuid: 'ODIN-CPT-PCHECK-FE-SYD',
          title: 'Dendrite',
          sig: 'CPT',
          type: 'CPT',
          tags: ['biology'],
          content: 'Dendrite receives synaptic signals from nearby axons.',
          fields: { status: 'provisional', confidence_milli: '550', source_doc: 'neuro' },
        },
      ],
      links: [],
    },
  });
  const engine = createEngine({ store });
  const badSpatialFrame = compileAfferentSensoryFrame('Block a is on block b.', { domain: 'blocksworld', lexicon: lex });
  const sleepRes = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
    cycleNumber: 1,
    proprioceptionChecks: [
      {
        frame: badSpatialFrame,
        lmProposal: { predicate: 'ontable', arg1: 'b', arg2: '' },
      },
    ],
  });
  assert.equal(sleepRes.ok, true);
  assert.ok(sleepRes.blockedCount >= 1);
  assert.ok(sleepRes.summary.immuneBlocked >= 1);
});

test('Observatory HTTP routes, client commit defaults, and whisper validator enforce seed lock', async () => {
  const appJs = fs.readFileSync(path.resolve('apps/observatory/app.js'), 'utf8');
  assert.equal(appJs.includes('overwrite: true'), false, 'Client app.js must not send overwrite: true');

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-synset-lock-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession, validateWhisperWithProprioception } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const beforeEntity = getDefaultYggdrasilLexicon().getSynset('entity.n.01');
    const beforeDog = getDefaultYggdrasilLexicon().getSynset('dog.n.01');
    assert.ok(beforeEntity && beforeDog);

    // 1. HTTP overwrite attempt on seed 'entity' -> 400 + unchanged seed
    const hackRes = await fetch(`${base}/api/lexicon/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lemma: 'entity',
        pos: 'NOUN',
        gloss: 'Hacked root definition from HTTP.',
        overwrite: true,
      }),
    });
    const hackBody = await hackRes.json();
    assert.equal(hackRes.status, 400);
    assert.equal(hackBody.ok, false);
    assert.equal(getDefaultYggdrasilLexicon().getSynset('entity.n.01')?.gloss, beforeEntity.gloss);
    assert.equal(getDefaultYggdrasilLexicon().getSynset('entity.n.01')?.status, 'seed');

    // 2. Non-overwrite HTTP commit on 'dog' adds dog.n.02 while dog.n.01 stays seed
    const addSenseRes = await fetch(`${base}/api/lexicon/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lemma: 'dog',
        pos: 'NOUN',
        gloss: 'A mechanical holding latch.',
        hypernymId: 'entity.n.01',
        overwrite: false,
      }),
    });
    const addSenseBody = await addSenseRes.json();
    assert.equal(addSenseRes.status, 200);
    assert.equal(addSenseBody.ok, true);
    assert.equal(addSenseBody.synset?.id, 'dog.n.02');
    assert.equal(getDefaultYggdrasilLexicon().getSynset('dog.n.01')?.gloss, beforeDog.gloss);
    assert.equal(getDefaultYggdrasilLexicon().getSynset('dog.n.01')?.status, 'seed');

    // 3. Staged whisper proprioception validator rejects [TBD] / seed-overwrite proposals
    const lex = getDefaultYggdrasilLexicon();
    const badProp = validateWhisperWithProprioception(
      { kind: 'lexical_gap', label: 'bad-term' },
      { lemma: 'badterm', definition: '[TBD]', hypernym: 'entity' },
      lex,
    );
    assert.equal(badProp.ok, false);
    const badSeedProp = validateWhisperWithProprioception(
      { kind: 'synset_enrichment', label: 'entity.n.01' },
      { synsetId: 'entity.n.01', definition: 'Bad seed rewrite.', overwrite: true },
      lex,
    );
    assert.equal(badSeedProp.ok, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
