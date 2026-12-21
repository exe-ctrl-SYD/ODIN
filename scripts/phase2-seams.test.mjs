// @target: /scripts/phase2-seams.test.mjs | @lang: javascript | @theory: Neuro-Cognitive Integration & Conservation Testing
// @intent: Verify Phase 2 (Tasks 2.1-2.5) seams: salience-ranked EvidencePacket, wiki-grade passage ingest, RSP bug fixes & live modulation, Heimdall EpistemicLens & active [TBD] sensory trigger, and dormant module dispositions.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';

import {
  BdiAgentRuntime,
  CognitiveSymbolTable,
  DeferredPlannerExtension,
  EPISTEMIC_CHANNELS,
  FactArena,
  MetacognitiveRspEngine,
  RSP_CATALYST_EA_MULTIPLIER_MILLI,
  RSP_INHIBITOR_EA_MULTIPLIER_MILLI,
  SENSORY_SCALE,
  SensorySystem,
  analyzeCognitiveNodeRole,
  auditRspMassBalance,
  buildEvidencePacket,
  checkLineOfSight,
  createEngine,
  createInMemoryStore,
  createMcpToolDispatcher,
  createMctsTreePool,
  deriveHeimdallEpistemicLens,
  diffuseTraces,
  evaluateChemicalReactions,
  evaluateEpistemicChannelVisibility,
  evaluateMediumKinetics,
  getDefaultYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
  runMctsSearch,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const isIntMilli = (v) => Number.isInteger(v) && v >= 0 && v <= 1000;

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function openSession(dataRootDir, role = 'creator') {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: role,
      readOnly: false,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  return { session, mcp: createOdinMcpServer(session) };
}

test('Task 2.1: buildEvidencePacket ranks high-salience cards above earlier low-salience cards with integer 0..1000 milli & deterministic replay', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  // Insert 18 low-salience decoy cards BEFORE the high-salience target cards
  for (let i = 1; i <= 18; i += 1) {
    engine.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: `LOW-${String(i).padStart(2, '0')}`,
        title: `Topic Note ${i}`,
        sig: 'CPT',
        type: 'CPT',
        content: `Routine note ${i}.`,
        tags: [],
        fields: { salienceMilli: 120 },
      },
    });
  }
  // High-salience cards inserted AFTER the 16-card insertion window
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'HIGH-B',
      title: 'Topic Anchor Beta',
      sig: 'CPT',
      type: 'CPT',
      content: 'Critical architectural invariant with rich cross-references.',
      tags: ['core', 'invariant', 'verified'],
      fields: { salienceMilli: 920 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'HIGH-A',
      title: 'Topic Anchor Alpha',
      sig: 'CPT',
      type: 'CPT',
      content: 'Critical architectural invariant with identical salience for tie-break check.',
      tags: ['core', 'invariant', 'verified'],
      fields: { salienceMilli: 920 },
    },
  });

  const p1 = buildEvidencePacket(engine, 'default', ['Topic'], {
    observer: 'creator:odin',
    role: 'creator',
    tokenBudget: 1200,
    maxCards: 16,
  });
  const p2 = buildEvidencePacket(engine, 'default', ['Topic'], {
    observer: 'creator:odin',
    role: 'creator',
    tokenBudget: 1200,
    maxCards: 16,
  });

  assert.equal(p1.packetHash, p2.packetHash, 'EvidencePacket replay hash must be deterministic');
  assert.ok(p1.spans.length >= 2);
  assert.equal(p1.spans[0].nuid, 'HIGH-A', 'Canonical NUID tie-break should place HIGH-A before HIGH-B');
  assert.equal(p1.spans[1].nuid, 'HIGH-B');
  assert.ok(p1.spans[0].salienceMilli > p1.spans[p1.spans.length - 1].salienceMilli);
  for (const s of p1.spans) assert.ok(isIntMilli(s.salienceMilli), `Span salienceMilli must be int 0..1000, got ${s.salienceMilli}`);
  for (const f of p1.facts) assert.ok(isIntMilli(f.salienceMilli), `Fact salienceMilli must be int 0..1000, got ${f.salienceMilli}`);

  // memory_note computes dynamic salience (not hardcoded 700)
  const dispatcher = createMcpToolDispatcher(engine);
  const shortNote = dispatcher.memory_note({ observer: 'player:1', role: 'player' }, { summary: 'hi' });
  const richNote = dispatcher.memory_note(
    { observer: 'creator:odin', role: 'creator' },
    {
      summary: 'Confirmed critical invariant linking Alpha and Beta with unresolved [TBD] edge cases requiring audit.',
      subjectNuid: 'HIGH-A',
      sourceFacts: ['f1', 'f2', 'f3', 'f4'],
    },
  );
  assert.ok(isIntMilli(shortNote.salience));
  assert.ok(isIntMilli(richNote.salience));
  assert.ok(richNote.salience > shortNote.salience, 'memory_note must dynamically score salience');
  assert.notEqual(shortNote.salience, 700, 'memory_note must not hardcode 700');

  // cognitiveIdeaSynthesizer salienceScore is unified integer 0..1000 milli
  const lex = resetDefaultYggdrasilLexicon();
  try {
    const roleProf = analyzeCognitiveNodeRole({
      card: engine.store.getWorld('default').cards.get('HIGH-A'),
      lexicon: lex,
      precomputedDegree: 3,
      precomputedWhisperCount: 1,
    });
    assert.ok(isIntMilli(roleProf.salienceScore), `Expected int 0..1000 salienceScore, got ${roleProf.salienceScore}`);
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Task 2.2: wiki-grade passage ingest merges stubs, rejects junk fragments, promotes definition, attaches source_span, and lifts semantic links', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-wiki-ingest-'));
  const { session, mcp } = openSession(dir);
  try {
    const prose =
      'The human heart is a muscular organ in the thoracic cavity that pumps blood through arteries and veins of the cardiovascular system. ' +
      'The heart has four chambers: the right atrium, right ventricle, left atrium, and left ventricle. ' +
      'The mitral valve separates the left atrium and left ventricle and prevents backflow of blood. ' +
      'Deoxygenated blood enters the right atrium and is pumped by the right ventricle to the lungs for oxygenation. ' +
      'Oxygenated blood returns to the left atrium and is pumped by the left ventricle into the aorta to nourish the body.';

    const resp = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'human-heart-wiki',
      prose,
    });
    const body = resp.result.structuredContent;
    assert.equal(body.ok, true);

    const cards = [...session.getWorld().cards.values()].filter((c) => c && !c.deleted);
    const titlesLow = cards.map((c) => c.title.toLowerCase());

    // 1. Stub merge: no separate "heart" stub card; merged into "human heart"
    assert.equal(titlesLow.includes('heart'), false, 'Standalone "heart" stub should merge into "human heart"');
    const heartCard = cards.find((c) => c.title.toLowerCase() === 'human heart');
    assert.ok(heartCard, 'Expected "human heart" card');
    assert.equal(body.mergedStubs.heart?.toLowerCase(), 'human heart');
    assert.ok(Array.isArray(heartCard.fields.aliases) && heartCard.fields.aliases.includes('heart'));

    // 2. Junk fragment rejection
    assert.equal(titlesLow.includes('pumps blood'), false, 'Junk VP fragment "pumps blood" must be rejected');
    assert.equal(titlesLow.includes('blood through arteries'), false, 'Junk PP fragment "blood through arteries" must be rejected');

    // 3. mitral valve extracted with semantic links
    const mitralCard = cards.find((c) => c.title.toLowerCase() === 'mitral valve');
    assert.ok(mitralCard, 'Expected "mitral valve" card');
    const mitralLinks = session.getWorld().links.filter((l) => l.sourceNuid === mitralCard.nuid);
    assert.ok(mitralLinks.some((l) => l.relationshipType === 'separates'), 'mitral valve should have separates link');
    assert.ok(mitralLinks.some((l) => l.relationshipType === 'prevents'), 'mitral valve should have prevents link');

    // 4. Sentence 1 definition promotion
    assert.match(String(heartCard.fields.definition ?? ''), /muscular organ/i);
    assert.match(String(heartCard.fields.summary ?? ''), /muscular organ/i);

    // 5. Exact [start, end] source_span offsets
    assert.ok(Array.isArray(heartCard.fields.source_span) && heartCard.fields.source_span.length === 2);
    const [hs, he] = heartCard.fields.source_span;
    assert.equal(prose.slice(hs, he).toLowerCase(), 'human heart');
    assert.ok(Object.keys(body.sourceSpans).length >= 5);

    // 6. Rich link yield across taxonomic, composition, spatial, causal axes
    const allLinks = session.getWorld().links;
    const semanticAxes = new Set(allLinks.filter((l) => l.relationshipType !== 'mentioned_in').map((l) => l.axis));
    assert.ok(allLinks.length >= 25, `Expected >= 25 total links, got ${allLinks.length}`);
    assert.ok(body.semanticLinks >= 15, `Expected >= 15 semantic links, got ${body.semanticLinks}`);
    assert.ok(semanticAxes.has('taxonomic'), 'Expected taxonomic axis links');
    assert.ok(semanticAxes.has('compositional'), 'Expected compositional axis links');
    assert.ok(semanticAxes.has('spatial'), 'Expected spatial axis links');
    assert.ok(semanticAxes.has('causal'), 'Expected causal axis links');
  } finally {
    session.close();
  }
});

test('Task 2.3: RSP integer multiplier parity, merged kinetics, diffuseTraces overflow sink, 20-seed mass audit, and live modulation', async () => {
  // 1. Shared pure-integer multiplier parity
  assert.equal(RSP_CATALYST_EA_MULTIPLIER_MILLI, 200);
  assert.equal(RSP_INHIBITOR_EA_MULTIPLIER_MILLI, 2200);

  const trace = (tag, ppm, elemId = tag.slice(1).toLowerCase()) => ({
    elementId: elemId,
    tag,
    ppm,
    volatility: 0.05,
    binding: 0.85,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.45,
  });

  const catRes = evaluateChemicalReactions({
    activeBuffer: [trace('#Curiosity', 300_000), trace('#Clue', 250_000), trace('#Focus', 100_000)],
    coreReservoir: [],
    equilibriumStress: 0.2,
  });
  assert.equal(catRes.firedReactions[0].effectiveActivationMilli, Math.floor((450 * 200) / 1000));

  const inhRes = evaluateChemicalReactions({
    activeBuffer: [trace('#Curiosity', 300_000), trace('#Clue', 250_000), trace('#Fatigue', 100_000)],
    coreReservoir: [],
    equilibriumStress: 0.2,
  });
  assert.equal(inhRes.firedReactions.length, 0);

  // 2. evaluateMediumKinetics merges activeBuffer + coreReservoir by normalized tag (no double counting)
  const kin = evaluateMediumKinetics({
    activeBuffer: [trace('#Curiosity', 200_000)],
    coreReservoir: [trace('#curiosity', 150_000)],
    equilibriumStress: 0,
  });
  const curEntries = kin.rankedTraces.filter((t) => t.tag.toLowerCase() === '#curiosity');
  assert.equal(curEntries.length, 1, 'Leached tag in both buffer & reservoir must appear once');
  assert.equal(curEntries[0].ppm, 350_000);

  // 3. diffuseTraces explicit overflow sink (0 PPM drift)
  const src = [trace('#Curiosity', 600_000)];
  const dst = [trace('#Curiosity', 900_000)];
  const diff = diffuseTraces(src, dst, 0.5, 1.0);
  const initTotal = 600_000 + 900_000;
  const finalTotal =
    diff.updatedSource.reduce((s, t) => s + t.ppm, 0) +
    diff.updatedTarget.reduce((s, t) => s + t.ppm, 0) +
    diff.overflowSinkPpm;
  assert.ok(diff.overflowSinkPpm > 0, 'Expected overflow sink to record clamped PPM');
  assert.equal(finalTotal, initTotal, 'diffuseTraces must conserve mass with 0 PPM drift');

  // 4. 20-seed mass balance audit
  const audit = auditRspMassBalance({ seedCount: 20 });
  assert.equal(audit.passed, true, '20-seed RSP mass audit must pass');
  assert.equal(audit.maxAbsDriftPpm, 0, 'Expected 0 PPM drift across 20 seeds');
  assert.equal(audit.maxAbsSpreadDriftMilli, 0);
  assert.equal(audit.replayIdentical, true);

  // 5. Live RSP modulation alters EvidencePacket ordering, BDI commitment, and MCTS exploration/depth
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-FACT',
      title: 'Stable Fact',
      sig: 'CPT',
      type: 'CPT',
      content: 'Completely settled fact with plenty of verified detail and provenance notes.',
      tags: ['verified'],
      fields: { salienceMilli: 520 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-TBD',
      title: 'Open Question',
      sig: 'CPT',
      type: 'CPT',
      content: 'Contains unresolved [TBD] claim.',
      tags: [],
      fields: { salienceMilli: 480 },
    },
  });
  const calmRsp = new MetacognitiveRspEngine();
  const stressRsp = new MetacognitiveRspEngine();
  stressRsp.stimulate('#Skepticism', 800_000);
  stressRsp.stimulate('#Contradicted', 700_000);
  stressRsp.evaluateKinetics();
  const stressMod = stressRsp.computeModulation();
  assert.equal(stressMod.shouldTriggerVerificationAudit, true);
  assert.equal(stressMod.recommendedBdiCommitment, 'open_minded');

  const arena = new FactArena({ symbols: new CognitiveSymbolTable() });
  const calmPkt = buildEvidencePacket(engine, 'default', [], { rspEngine: calmRsp, arena });
  const stressPkt = buildEvidencePacket(engine, 'default', [], { rspModulation: stressMod, arena });
  assert.equal(calmPkt.spans[0].nuid, 'CARD-FACT');
  assert.equal(stressPkt.spans[0].nuid, 'CARD-TBD', 'Audit modulation must elevate [TBD] card');
  assert.equal(arena.getFactValue(1, arena.symbols.internKey('rsp:audit_needed')), true);

  // BDI commitment responds to RSP modulation
  const bdi = new BdiAgentRuntime();
  bdi.assertBelief('agent:1', 'agent:1', 'ready', true);
  const bdiRes = bdi.evaluateDesiresAndIntentions('agent:1', {
    entityNuid: 'agent:1',
    drives: [{ id: 'd1', goalId: 'g1', baseScore: 0.8, considerations: [] }],
    goals: [{ id: 'g1', desiredFacts: [{ fact: 'done', operator: 'equals', value: true }] }],
    actions: [
      {
        id: 'act_finish',
        cost: 1,
        preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
        effects: [{ fact: 'done', operation: 'set', value: true }],
      },
    ],
    cycle: { contractVersion: 1, id: 'c1', index: 1, seed: 1, elapsedMs: 1 },
    rspModulation: stressMod,
  });
  assert.equal(bdiRes.activeIntention?.commitment, 'open_minded');

  // MCTS exploration/depth respond to RSP modulation
  const mctsArena = new FactArena({ symbols: new CognitiveSymbolTable() });
  mctsArena.setBool(1, mctsArena.symbols.internKey('ready'), true);
  const mctsPool = createMctsTreePool(256);
  const mctsRes = runMctsSearch({
    arena: mctsArena,
    entityId: 1,
    pool: mctsPool,
    actions: [
      {
        id: 'act_finish',
        cost: 1,
        preconditions: [{ fact: 'ready', operator: 'equals', value: true }],
        effects: [{ fact: 'done', operation: 'set', value: true }],
      },
    ],
    goal: { id: 'g1', desiredFacts: [{ fact: 'done', operator: 'equals', value: true }] },
    maxIterations: 16,
    rspModulation: stressMod,
    seed: 7,
  });
  assert.equal(mctsRes.appliedExplorationMilli, stressMod.mctsExplorationMilli);
  assert.equal(mctsRes.appliedMaxRolloutDepth, stressMod.mctsRecommendedDepth);

  // 6. Observatory POST /api/huginn/infuse flashpoint trigger + stepRspMedium live wiring
  const { rt } = await import('../apps/observatory/server/runtimeState.mjs');
  const { handleSleepAndCognitionRoutes } = await import('../apps/observatory/server/routes/sleepAndCognitionRoutes.mjs');
  const prevState = rt.state;
  rt.state = { engine, stage: 'test', traceSeq: 0, pipelineTrace: [], heartbeat: { lastRspStressMilli: 0 } };
  try {
    const reqBody = JSON.stringify({
      traces: [
        { tag: '#Skepticism', ppm: 850_000 },
        { tag: '#Urgency', ppm: 750_000 },
        { tag: '#Contradicted', ppm: 650_000 },
      ],
      ticks: 1,
      enableChemistry: true,
    });
    const req = Readable.from([Buffer.from(reqBody)]);
    req.method = 'POST';
    req.headers = { 'content-type': 'application/json' };
    let statusCode = 0;
    let payload = '';
    const res = {
      writeHead(code) { statusCode = code; },
      end(chunk) { payload = String(chunk ?? ''); },
      setHeader() {},
    };
    const handled = await handleSleepAndCognitionRoutes(req, res, new URL('http://127.0.0.1/api/huginn/infuse'));
    assert.equal(handled, true);
    assert.equal(statusCode, 200);
    const json = JSON.parse(payload);
    assert.equal(json.ok, true);
    assert.equal(json.flashpointTriggered, true);
    assert.equal(json.shouldTriggerVerificationAudit, true);
    assert.ok(json.mediumStep.ticksElapsed >= 1);
    assert.ok(rt.state.heartbeat.lastRspStressMilli >= 0);
  } finally {
    rt.state = prevState;
  }
});

test('Task 2.4: sensory suite has zero Tailwind strings, uses integer 0..1000 milli, enforces Heimdall EpistemicLens, and triggers active [TBD] verification', () => {
  // 1. Source scan for zero Tailwind remnants in migrated headless sensory modules
  const sensoryFiles = [
    path.resolve('packages/core/src/time/systems/sensorySystem.ts'),
    path.resolve('packages/core/src/time/systems/epistemology.ts'),
    path.resolve('packages/core/src/time/services/proximitySensor.ts'),
  ];
  const forbidden = ['colorClass', 'badgeClass', 'SENSE_ACUITY_BADGE_STYLES', 'bg-slate-', 'text-rose-', 'border-emerald-'];
  for (const full of sensoryFiles) {
    const txt = fs.readFileSync(full, 'utf8');
    for (const tok of forbidden) {
      assert.equal(txt.includes(tok), false, `Found Tailwind remnant "${tok}" in ${full}`);
    }
  }

  // 2. Integer 0..1000 milli scales across SENSORY_SCALE, predictBehavior, and proximitySensor fractionMilli
  assert.ok(Number.isInteger(SENSORY_SCALE[3].multiplierMilli));
  const impaired = { sight: 1, sound: 4, smell: 3, taste: 3, touch: 3, specialTraits: [] };
  const pred = SensorySystem.predictBehavior(
    impaired,
    { visualIntensityMilli: 200, auditoryIntensityMilli: 900, pendingTbdCount: 2 },
    { lighting: 'dim' },
    3,
  );
  assert.ok(isIntMilli(pred.sensoryCertaintyMilli));
  assert.ok(isIntMilli(pred.ambushVulnerabilityMilli));
  assert.ok(isIntMilli(pred.paranoiaBiasMilli));
  assert.ok(isIntMilli(pred.tbdVerificationPriorityMilli));
  assert.equal(pred.shouldTriggerTbdVerification, true);
  assert.ok(pred.actionUtilityModifiers['@ACT:verify_tbd'] > 0);
  for (const r of Object.values(pred.readouts)) {
    assert.ok(isIntMilli(r.clarityMilli));
    assert.ok(isIntMilli(r.effectiveAcuityMilli));
  }

  const los = checkLineOfSight(
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    [{ id: 'w1', type: 'wall', bounds: { min: { x: 45, y: -5 }, max: { x: 55, y: 5 } }, blocksMovement: true, occludesSight: true, cover: 'full' }],
  );
  assert.equal(los.hasLineOfSight, false);
  assert.ok(isIntMilli(los.closestHit.fractionMilli));

  // 3. Heimdall EpistemicLens enforces abstract channel visibility
  assert.deepEqual([...EPISTEMIC_CHANNELS], ['direct-evidence', 'hearsay', 'inferred', 'sealed', 'tool-verified']);
  const creatorLens = deriveHeimdallEpistemicLens('creator:odin', 'creator');
  const factionLens = deriveHeimdallEpistemicLens('narrator:alpha', 'narrator', { clearance: 'faction' });
  const playerLens = deriveHeimdallEpistemicLens('player:1', 'player');
  assert.equal(evaluateEpistemicChannelVisibility(creatorLens, 'sealed').visible, true);
  assert.equal(evaluateEpistemicChannelVisibility(creatorLens, 'sealed').acuityMilli, 1000);
  assert.equal(evaluateEpistemicChannelVisibility(factionLens, 'sealed').acuityMilli, 250);
  assert.equal(evaluateEpistemicChannelVisibility(factionLens, 'sealed').visible, false);
  assert.equal(evaluateEpistemicChannelVisibility(playerLens, 'sealed').acuityMilli, 0);
  assert.equal(evaluateEpistemicChannelVisibility(playerLens, 'sealed').visible, false);
  assert.equal(evaluateEpistemicChannelVisibility(playerLens, 'direct-evidence').visible, true);
});

test('Task 2.5: dormant module dispositions (stepRspMedium wired, runSoIsmctsSearch wired, navmesh deferred)', async () => {
  // Disposition doc exists
  const doc = fs.readFileSync('docs/PHASE2_MODULE_DISPOSITION.md', 'utf8');
  assert.match(doc, /stepRspMedium.*WIRED/);
  assert.match(doc, /runSoIsmctsSearch.*WIRED/);
  assert.match(doc, /navmesh.*DEFERRED/);

  // navmesh stays explicitly guarded via DeferredPlannerExtension
  const nav = new DeferredPlannerExtension('ext.navmesh', 'navmesh');
  assert.equal(nav.plan({ contractVersion: 1, entityId: 'e1', cycle: { contractVersion: 1, id: 'c', index: 1, seed: 1, elapsedMs: 1 }, facts: {}, goal: { id: 'g', desiredFacts: [] }, actions: [] }).status, 'not_applicable');

  // runSoIsmctsSearch wired into non-creator odin_solver mcts_search
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-soismcts-'));
  const { session, mcp } = openSession(dir, 'player');
  try {
    const resp = await callTool(mcp, 1, 'odin_solver', {
      action: 'mcts_search',
      asRole: 'player',
      iterations: 16,
      mctsActions: [
        {
          id: 'verify_clue',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'clue_verified', operation: 'set', value: true }],
        },
      ],
      mctsGoal: {
        id: 'verify',
        desiredFacts: [{ fact: 'clue_verified', operator: 'equals', value: true }],
      },
    });
    const body = resp.result.structuredContent;
    assert.equal(body.ok, true);
    assert.ok(body.mcts.determinizationsSampled >= 1, 'Non-creator mcts_search should invoke SO-ISMCTS');
    assert.ok(isIntMilli(body.mcts.worldsAgreementMilli));
  } finally {
    session.close();
  }
});
