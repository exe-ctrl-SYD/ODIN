// Anti-spiral quarantine tests for Phase 2:
// BeliefLedger sleepRevisedSlots + rollback/snapshot, immune gate blocking model/rumor assertions,
// concept mining exclusions, curiosity connectivity without shared_source_doc hallucinations,
// verifier negation/collision rejection, no auto-hypernym stub minting, and Observatory safe defaults.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import {
  YggdrasilLexicalGraph,
  createEngine,
  createBeliefLedger,
  evaluateSleepImmuneGate,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';
import {
  checkCuriosityCardConnectivity,
  learnUnknownConceptLoop,
  parseLmCognitiveProposal,
  verifyLmCognitiveProposal,
} from '../packages/linguistics/dist/index.js';
import { resolveTemplateFieldGapWithLoopback } from '../packages/linguistics/dist/index.js';

test('2.1 BeliefLedger separates ingest observations from sleep revisions and restores sleepRevisedSlots on rollback & snapshot', () => {
  const ledger = createBeliefLedger();
  const cp0 = ledger.checkpoint();
  ledger.recordObservation({
    entity: 'Left Atrium',
    key: 'identity',
    value: 'Left Atrium',
    sourceDoc: 'anatomy.txt',
    sourceTier: 'textbook',
    spanStart: 0,
    spanEnd: 11,
  });
  const cp1 = ledger.checkpoint();
  assert.deepEqual(cp1.sleepRevisedSlots, []);

  ledger.syncRevisionFromSleep({
    entity: 'Left Atrium',
    key: 'identity',
    value: 'Left Atrium',
    confidenceMilli: 760,
    status: 1,
    sourceDoc: 'anatomy.txt',
    sourceTier: 'textbook',
  });
  const cp2 = ledger.checkpoint();
  assert.equal(cp2.sleepRevisedSlots.length, 1);

  const snap = ledger.exportSnapshot();
  ledger.rollback(cp1);
  assert.equal(ledger.checkpoint().sleepRevisedSlots.length, 0);

  const restored = createBeliefLedger();
  restored.importSnapshot(snap);
  assert.equal(restored.getBelief('Left Atrium', 'identity')?.confidenceMilli, 760);
  ledger.rollback(cp0);
});

test('2.2 Sleep immune gate blocks model/rumor assertion and concept discovery skips model/whisper/thesis cards', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'test',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-RUMOR-FE-SYD',
      title: 'Hallucinated Bridge',
      sig: 'CPT',
      type: 'CPT',
      tags: ['whisper-discovered', 'emergent-thesis'],
      content: 'Speculative Plasma Conduit and Whisper Synthesis Theory.',
      fields: {
        status: 'provisional',
        source: 'model',
        source_tier: 'model',
        confidence_milli: '920',
      },
    },
  });
  const world = engine.store.getWorld('default');
  const verdict = evaluateSleepImmuneGate(
    { action: 'promote_asserted', targetNuid: 'ODIN-CPT-RUMOR-FE-SYD', sourceOrigin: 'model', nextStatus: 'asserted' },
    world,
  );
  assert.equal(verdict.allowed, false);

  const step = runCoreSleepCycleStep({ engine, maxActionsPerCycle: 6 });
  assert.equal(step.proposals.some((p) => p.job === 'discover_and_settle_tbd' && /Plasma Conduit/i.test(p.targetTitle ?? '')), false);
});

test('2.3 Curiosity connectivity rejects unrelated cards sharing only a sourceDoc filename', () => {
  const aorta = {
    nuid: 'ODIN-STR-AORTA-FE-SYD',
    title: 'Aorta',
    sig: 'STR',
    content: 'Largest elastic artery leaving the left ventricle.',
    sourceDoc: 'anatomy-vol1.txt',
  };
  const tibia = {
    nuid: 'ODIN-STR-TIBIA-FE-SYD',
    title: 'Tibia',
    sig: 'STR',
    content: 'Medial shinbone supporting weight in the lower leg.',
    sourceDoc: 'anatomy-vol1.txt',
  };
  const check = checkCuriosityCardConnectivity(aorta, tibia, []);
  assert.equal(check.connected, false);
  assert.equal(check.reason, 'unconnected');
});

test('2.4 Verifier rejects negation flips and uncited claims while redacting sealed titles in followUpQuestions', async () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-ENZYME-FE-SYD',
      title: 'Catalase',
      sig: 'CPT',
      type: 'CPT',
      content: 'Catalase breaks down hydrogen peroxide cleanly.',
      fields: { source_doc: 'biochem.txt', role: '[TBD]' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-PER-SECRET-FE-SYD',
      title: 'Secret Killer',
      sig: 'PER',
      type: 'PER',
      content: 'Sealed culprit identity.',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
      },
    },
  });
  const world = engine.store.getWorld('default');
  const visible = engine.queries.card.list({ observer: 'player:alice', role: 'player' });

  const parsed = parseLmCognitiveProposal(
    JSON.stringify({
      answer: 'Catalase stabilizes hydrogen peroxide.',
      claims: [{ subject: 'Catalase', key: 'description', value: 'Catalase breaks down H2O2', citations: [] }],
      relations: [],
      tbdHonored: [],
      followUpQuestions: ['Did Secret Killer alter Catalase?'],
    }),
  );
  assert.equal(parsed.ok, true);
  const verified = verifyLmCognitiveProposal({
    proposal: parsed.proposal,
    world,
    lexicon: { lookupSynsetsForWord: () => [] },
    observer: 'player:alice',
    role: 'player',
    visibleCards: visible,
    fallbackGroundedAnswer: 'Catalase breaks down hydrogen peroxide cleanly.',
  });
  assert.equal(verified.accepted, false);
  assert.ok(verified.rejectedClaims.length >= 1);
  assert.equal(verified.followUpQuestions.some((q) => /Secret Killer/i.test(q)), false);

  // Negation flip rejection via loopback mock
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            value: 'Catalase does not break down hydrogen peroxide',
            evidenceQuote: 'Catalase breaks down hydrogen peroxide cleanly.',
            linkedTargets: [],
            confidence: 0.9,
          }),
        }),
      );
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    const gapRes = await resolveTemplateFieldGapWithLoopback(
      {
        cardNuid: 'ODIN-CPT-ENZYME-FE-SYD',
        cardTitle: 'Catalase',
        cardSig: 'CPT',
        templateId: 'concept',
        fieldKey: 'role',
        fieldLabel: 'Role',
        fieldType: 'text',
        questions: ['What is the role of Catalase?'],
        linksTo: [],
        priority: 80,
        question: 'What is the role of Catalase?',
      },
      {
        endpointUrl: `http://127.0.0.1:${port}/api/generate`,
        modelName: 'mock-slm',
        apiFormat: 'ollama',
        loreContextText:
          'Catalase breaks down hydrogen peroxide cleanly inside peroxisomes across aerobic mammalian cells without generating free hydroxyl radicals.',
      },
    );
    assert.equal(gapRes.ok, false);
    assert.match(String(gapRes.errorReason ?? ''), /negation|ungrounded/i);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('2.5 learnUnknownConceptLoop mints zero auto-hypernym stubs and Observatory uses safe sleep defaults', async () => {
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            word: 'ziggurat',
            pos: 'NOUN',
            sig: 'LOC',
            hypernym: 'unseenparentxyz',
            definition: 'Stepped temple tower built of baked brick in ancient Mesopotamia.',
            meronyms: ['terrace'],
            synonyms: [],
          }),
        }),
      );
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    const lex = new YggdrasilLexicalGraph();
    const learnRes = await learnUnknownConceptLoop('ziggurat', {
      lexicon: lex,
      endpointUrl: `http://127.0.0.1:${port}/api/generate`,
      modelName: 'mock-slm',
      apiFormat: 'ollama',
      strictLoopbackOnly: true,
    });
    assert.equal(learnRes.status, 'learned_and_committed');
    assert.equal(
      lex.listSynsets().some((s) => s.tags.includes('auto-hypernym')),
      false,
    );
  } finally {
    await new Promise((r) => srv.close(r));
  }

  process.env.ODIN_NO_LISTEN = '1';
  const serverMod = await import('../apps/observatory/server.mjs');
  await new Promise((r) => serverMod.server.listen(0, '127.0.0.1', r));
  const obsPort = serverMod.server.address().port;
  try {
    const resp = await fetch(`http://127.0.0.1:${obsPort}/api/sleep-cycle/status`);
    assert.equal(resp.status, 200);
    const payload = await resp.json();
    assert.equal(payload.status.useLoopbackLm, false);
    assert.equal(payload.status.caps.maxActiveWhispers, 150);
  } finally {
    await new Promise((r) => serverMod.server.close(r));
  }
});
