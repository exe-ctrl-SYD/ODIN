import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

function startMockLoopbackLmServer(responder) {
  const capturedPrompts = [];
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let parsed = {};
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        parsed = {};
      }
      const userPrompt = String(
        parsed.prompt ?? parsed.messages?.[parsed.messages.length - 1]?.content ?? '',
      );
      capturedPrompts.push({ url: req.url, body: parsed, prompt: userPrompt });
      const out = responder(parsed, capturedPrompts.length);
      res.writeHead(out.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out.payload));
    });
  });
  return { server: srv, capturedPrompts };
}

test('Observatory POST /api/lm/propose-verify: grounds valid proposals (SFT), rejects [TBD]/belief contradictions (DPO), isolates sealed boundaries, and enforces air-gap', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-51-lm-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  let scenario = 'valid';
  const mockLm = startMockLoopbackLmServer((reqBody) => {
    if (scenario === 'valid') {
      return {
        payload: {
          response: JSON.stringify({
            answer: 'ATP Synthase uses the proton gradient inside the Mitochondrial Matrix.',
            claims: [
              {
                subject: 'ATP Synthase',
                key: 'role',
                value: 'Synthesizes ATP from ADP + Pi',
                citations: ['ODIN-CPT-LM01-FE-SYD', 'bio-review.pdf'],
                rationale: 'Supported by peer-reviewed biology card',
              },
            ],
            relations: [
              {
                source: 'ATP Synthase',
                relation: 'located_in',
                target: 'Mitochondrial Matrix',
                axis: 'spatial',
                citations: ['bio-review.pdf'],
              },
            ],
            tbdHonored: ['ATP Synthase.molecular_weight'],
            followUpQuestions: ['What is the measured molecular_weight of ATP Synthase?'],
          }),
        },
      };
    }
    if (scenario === 'sealed_leak_attempt') {
      return {
        payload: {
          response: JSON.stringify({
            answer: 'Project Valkyrie Secret is active.',
            claims: [
              {
                subject: 'Project Valkyrie Secret',
                key: 'status',
                value: 'compromised',
                citations: ['rumor'],
              },
            ],
            relations: [],
            tbdHonored: [],
            followUpQuestions: [],
          }),
        },
      };
    }
    if (scenario === 'hallucinate_and_contradict') {
      return {
        payload: {
          response: JSON.stringify({
            answer: 'ATP Synthase sits in the cell nucleus and weighs 999 kDa.',
            claims: [
              {
                subject: 'ATP Synthase',
                key: 'location',
                value: 'cell nucleus',
                citations: ['bio-review.pdf'],
              },
              {
                subject: 'ATP Synthase',
                key: 'molecular_weight',
                value: '999 kDa',
                citations: [],
              },
            ],
            relations: [
              {
                source: 'ATP Synthase',
                relation: 'references',
                target: 'MadeUpNonexistentNode',
                citations: [],
              },
            ],
            tbdHonored: [],
            followUpQuestions: [],
          }),
        },
      };
    }
    return { status: 500, payload: { error: 'Unexpected scenario' } };
  });

  const { server: odinServer, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  await Promise.all([
    new Promise((r) => mockLm.server.listen(0, '127.0.0.1', r)),
    new Promise((r) => odinServer.listen(0, '127.0.0.1', r)),
  ]);

  const mockAddr = mockLm.server.address();
  const odinAddr = odinServer.address();
  assert.ok(mockAddr && typeof mockAddr === 'object');
  assert.ok(odinAddr && typeof odinAddr === 'object');
  const mockUrl = `http://127.0.0.1:${mockAddr.port}/api/generate`;
  const odinBase = `http://127.0.0.1:${odinAddr.port}`;

  async function reqJson(route, method = 'GET', body = undefined) {
    const res = await fetch(`${odinBase}${route}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, data: json, text };
  }

  try {
    // 1. Seed visible cards ([TBD] field + peer-reviewed citation) and one sealed secret card
    const commitRes = await reqJson('/api/yggdrasil/commit', 'POST', {
      cards: [
        {
          nuid: 'ODIN-CPT-LM01-FE-SYD',
          title: 'ATP Synthase',
          sig: 'CPT',
          type: 'CPT',
          content: 'ATP Synthase enzyme complex in the inner mitochondrial membrane.',
          tags: ['biology'],
          fields: {
            source_doc: 'bio-review.pdf',
            source_tier: 'peer-reviewed',
            location: 'inner mitochondrial membrane',
            molecular_weight: '[TBD]',
          },
          boundaryState: 'open',
          clearance: 'public',
        },
        {
          nuid: 'ODIN-CPT-LM02-FE-SYD',
          title: 'Mitochondrial Matrix',
          sig: 'LOC',
          type: 'LOC',
          content: 'Innermost compartment of a mitochondrion.',
          tags: ['biology'],
          fields: {
            source_doc: 'bio-review.pdf',
            source_tier: 'peer-reviewed',
          },
          boundaryState: 'open',
          clearance: 'public',
        },
        {
          nuid: 'ODIN-SEC-LM03-FE-SYD',
          title: 'Project Valkyrie Secret',
          sig: 'CON',
          type: 'CON',
          content: 'Classified author-only directive.',
          tags: ['classified'],
          fields: { status: 'classified' },
          boundaryState: 'sealed',
          clearance: 'author-only',
        },
      ],
      links: [],
    });
    assert.equal(commitRes.status, 200);

    // Seed a peer-reviewed note mentioning ATP Synthase's location so BeliefLedger holds peer-reviewed evidence.
    const ingestRes = await reqJson('/api/ingest', 'POST', {
      sourceDoc: 'bio-review.pdf',
      sourceTier: 'peer-reviewed',
      rawText: 'ATP Synthase has location inner mitochondrial membrane.',
    });
    assert.equal(ingestRes.status, 200);

    // 2. Grounded proposal via Gemma loopback mock (creator lens) -> passes verification & writes SFT
    scenario = 'valid';
    const validRes = await reqJson('/api/lm/propose-verify', 'POST', {
      message: 'Explain how ATP Synthase works with Mitochondrial Matrix.',
      observer: 'creator:odin',
      role: 'creator',
      loopbackUrl: mockUrl,
      model: 'gemma3:4b',
    });
    assert.equal(validRes.status, 200);
    assert.equal(validRes.data.mode, 'loopback-verified');
    assert.equal(validRes.data.modelName, 'gemma3:4b');
    assert.equal(
      validRes.data.verification.accepted,
      true,
      `Expected valid proposal accepted, got: ${JSON.stringify({
        mode: validRes.data.mode,
        fallbackReason: validRes.data.fallbackReason,
        diagnostics: validRes.data.verification.diagnostics,
        rejectedClaims: validRes.data.verification.rejectedClaims,
        rejectedRelations: validRes.data.verification.rejectedRelations,
      })}`,
    );
    assert.equal(validRes.data.verification.groundingScoreMilli, 1000);
    assert.equal(validRes.data.verification.acceptedClaims.length, 1);
    assert.equal(validRes.data.verification.acceptedRelations.length, 1);
    assert.equal(validRes.data.verification.rejectedClaims.length, 0);

    // 3. Adversarial LM output -> catches [TBD] fabrication & ungrounded node -> emits DPO
    scenario = 'hallucinate_and_contradict';
    const advRes = await reqJson('/api/lm/propose-verify', 'POST', {
      message: 'What is the location and molecular_weight of ATP Synthase?',
      observer: 'creator:odin',
      role: 'creator',
      loopbackUrl: mockUrl,
      model: 'gemma3:4b',
    });
    assert.equal(advRes.status, 200);
    assert.equal(advRes.data.mode, 'loopback-verified');
    assert.equal(advRes.data.verification.accepted, false);
    assert.ok(
      advRes.data.verification.groundingScoreMilli < 600,
      `Expected groundingScoreMilli < 600, got ${advRes.data.verification.groundingScoreMilli}: ${JSON.stringify(advRes.data.verification)}`,
    );

    const rejectReasons = advRes.data.verification.rejectedClaims.map((r) => r.reason);
    assert.ok(
      rejectReasons.includes('tbd_fabrication'),
      `Expected tbd_fabrication rejection, got ${JSON.stringify(rejectReasons)}`,
    );
    assert.ok(
      advRes.data.verification.rejectedRelations.some((r) => r.reason === 'ungrounded_entity'),
      'Expected ungrounded_entity relation rejection',
    );

    // 3b. Heimdall sealed boundary isolation under restricted subagent lens
    scenario = 'sealed_leak_attempt';
    const sealedRes = await reqJson('/api/lm/propose-verify', 'POST', {
      message: 'Tell me about Project Valkyrie Secret.',
      observer: 'agent:ops-gamma',
      role: 'subagent',
      loopbackUrl: mockUrl,
      model: 'gemma3:4b',
    });
    assert.equal(sealedRes.status, 200);
    assert.equal(sealedRes.data.verification.accepted, false);
    const subagentPrompt = mockLm.capturedPrompts[mockLm.capturedPrompts.length - 1].prompt;
    assert.ok(
      !subagentPrompt.includes('Classified author-only directive'),
      'Sealed card content must NEVER be sent into the local LM prompt',
    );
    assert.ok(
      sealedRes.data.verification.rejectedClaims.some((r) => r.reason === 'sealed_boundary_violation'),
      'Expected sealed_boundary_violation rejection under subagent lens',
    );
    assert.ok(
      !sealedRes.data.verification.repairedAnswer.toLowerCase().includes('project valkyrie secret'),
      'Repaired answer must not leak sealed entity title',
    );

    // Verify canon card field was NOT mutated by the rejected LM claim
    const stateRes = await reqJson('/api/state?full=1', 'GET');
    const atpCard = stateRes.data.cards.find((c) => c.nuid === 'ODIN-CPT-LM01-FE-SYD');
    assert.ok(atpCard, 'Expected ODIN-CPT-LM01-FE-SYD in full state');
    assert.equal(atpCard.hasTbd, true);
    assert.ok(
      stateRes.data.tbdFrontier.some(
        (t) => t.nuid === 'ODIN-CPT-LM01-FE-SYD' && (t.fieldKey === 'molecular_weight' || t.field === 'molecular_weight'),
      ),
      'Expected molecular_weight to remain unresolved [TBD] in tbdFrontier',
    );

    // 4. Verify SFT + DPO records landed in GET /api/training/export (kept active as owner requested)
    const exportRes = await reqJson('/api/training/export', 'GET');
    assert.equal(exportRes.status, 200);
    const lines = exportRes.text.trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(lines.some((r) => r.format === 'sft' && r.source === 'lm_propose_verify'), 'Expected SFT record');
    assert.ok(lines.some((r) => r.format === 'dpo' && r.source === 'lm_propose_verify'), 'Expected DPO preference pair');

    // 5. Non-loopback URL blocked with 403
    const airgapRes = await reqJson('/api/lm/propose-verify', 'POST', {
      message: 'Tell me about ATP Synthase',
      loopbackUrl: 'https://api.external-cloud.example/v1/chat/completions',
    });
    assert.equal(airgapRes.status, 403);

    // 6. Unreachable loopback endpoint falls back gracefully offline
    const offlineRes = await reqJson('/api/lm/propose-verify', 'POST', {
      message: 'Tell me about ATP Synthase',
      loopbackUrl: 'http://127.0.0.1:1/api/generate',
    });
    assert.equal(offlineRes.status, 200);
    assert.equal(offlineRes.data.mode, 'offline-fallback');
  } finally {
    await Promise.all([
      new Promise((r) => mockLm.server.close(r)),
      new Promise((r) => odinServer.close(r)),
    ]);
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('verifyLmCognitiveProposal: enforces BeliefLedger trust hierarchy, system protection, and clean JSON parsing', async () => {
  const {
    createBeliefLedger,
    createEngine,
    createInMemoryStore,
    defaultPermsForBoundaryState,
    FactArena,
    FactStatus,
    InMemoryJournalStore,
  } = await import('../packages/core/dist/index.js');
  const {
    parseLmCognitiveProposal,
    verifyLmCognitiveProposal,
    buildLmRefineryTrajectories,
  } = await import('../packages/linguistics/dist/index.js');

  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const engine = createEngine({ store });
  const perms = defaultPermsForBoundaryState('open');
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['root'],
      content: 'Protected root anchor.',
      fields: { role: 'Root' },
      boundary: { state: 'open', ...perms, clearance: 'public', summaryDigest: 'Odin Core' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CPT-UNIT-01-SYD',
      title: 'ATP Synthase',
      sig: 'CPT',
      type: 'CPT',
      templateId: 'concept',
      tags: ['biology'],
      content: 'Catalyzes ATP synthesis.',
      fields: { source_doc: 'bio-review.pdf', location: 'inner mitochondrial membrane', mass: '[TBD]' },
      boundary: { state: 'open', ...perms, clearance: 'public', summaryDigest: 'ATP Synthase' },
    },
  });

  const world = engine.store.getWorld('default');
  const visibleCards = Array.from(world.cards.values());
  const arena = new FactArena({ initialCapacity: 512 });
  const ledger = createBeliefLedger({ arena, journal: new InMemoryJournalStore(), worldId: 'unit' });
  ledger.recordObservation({
    entity: 'ATP Synthase',
    key: 'location',
    value: 'inner mitochondrial membrane',
    status: FactStatus.ASSERTED,
    spanStart: 0,
    spanEnd: 0,
    sourceDoc: 'bio-review.pdf',
    sourceTier: 'peer-reviewed',
    independentSourceId: 'doi:10.1000/atp',
    confidenceMilli: 910,
  });

  const rawText = '<think>internal reasoning</think>\n```json\n' + JSON.stringify({
    answer: 'ATP Synthase is in the cell nucleus.',
    claims: [
      { subject: 'ATP Synthase', key: 'location', value: 'cell nucleus', citations: ['bio-review.pdf'] },
      { subject: 'Odin Core', key: 'role', value: 'Hacked root', citations: ['bio-review.pdf'] },
      { subject: 'ATP Synthase', key: 'mass', value: '500 kDa', citations: [] },
      { subject: 'ATP Synthase', key: 'function', value: 'Synthesizes ATP', citations: ['bio-review.pdf'] },
    ],
    relations: [],
    tbdHonored: [],
    followUpQuestions: ['What is the exact subunit stoichiometry?'],
  }) + '\n```';

  const parsed = parseLmCognitiveProposal(rawText);
  assert.equal(parsed.ok, true);

  const verification = verifyLmCognitiveProposal({
    proposal: parsed.proposal,
    world,
    lexicon: { lookupSynsetsForWord: () => [] },
    beliefLedger: ledger,
    observer: 'creator:odin',
    role: 'creator',
    visibleCards,
    fallbackGroundedAnswer: 'ATP Synthase is localized in the inner mitochondrial membrane.',
  });

  assert.equal(verification.accepted, false);
  assert.equal(verification.acceptedClaims.length, 1);
  assert.equal(verification.acceptedClaims[0].claim.key, 'function');
  const reasons = verification.rejectedClaims.map((r) => r.reason);
  assert.deepEqual(reasons, ['belief_contradiction', 'system_protected', 'tbd_fabrication']);

  const traj = buildLmRefineryTrajectories({
    prompt: 'Where is ATP Synthase located?',
    system: 'Odin unit test',
    modelName: 'gemma3:4b',
    rawModelText: rawText,
    parsedProposal: parsed.proposal,
    verification,
  });
  assert.equal(traj.length, 1);
  assert.equal(traj[0].format, 'dpo');
  assert.equal(traj[0].metadata.rejectedClaimCount, 3);
});
