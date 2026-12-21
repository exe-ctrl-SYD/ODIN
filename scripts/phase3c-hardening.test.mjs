// @target: /scripts/phase3c-hardening.test.mjs | @lang: javascript | @theory: Epistemic Security, Axis Scoping & Rollup Coherence
// @intent: Verify Phase 3C (3C.1-3C.9): Valkyrie axis-aware scoping, Heimdall fork filtering & caller role forwarding, sealed boundary guard, cherry-pick rollup recomputation, odin_huginn lid projection, Muninn edge.isSecret + maxCorridorHops + CoreWorldState unification, and EvidencePacket NodeBoundaryTable.tbdRollupCount wiring.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CognitiveSymbolTable,
  FractalTopologyIndex,
  NodeBoundaryTable,
  WorldRegistry,
  buildEvidencePacket,
  createEngine,
  createInMemoryStore,
  muninnMemoryCompiler,
} from '../packages/core/dist/index.js';
import {
  cherryPickBranchToCanon,
  deploySubAgent,
  forkSpeculativeBranch,
  validateSwarmBoundaryInvariants,
} from '../packages/swarm/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('3C.1: forkSpeculativeBranch scopes by explicit link.axis instead of hardcoded verb names', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  const create = (nuid, title) =>
    engine.commands.card.create({ actor: 'creator:syd', card: { nuid, title, sig: 'SYS', fields: {} } });
  create('ROOT', 'Root System');
  create('COMP-CHILD', 'Custom Verb Compositional Node');
  create('CAUSAL-CHILD', 'Custom Verb Causal Node');
  create('UNRELATED', 'Unrelated Node');

  // Custom verb names NOT in the old 8-string hardcoded list
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'l-comp',
      sourceNuid: 'ROOT',
      targetNuid: 'COMP-CHILD',
      relationshipType: 'bundles_subsystem',
      axis: 'compositional',
      direction: 'forward',
    },
  });
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'l-causal',
      sourceNuid: 'ROOT',
      targetNuid: 'CAUSAL-CHILD',
      relationshipType: 'sparks_cascade',
      axis: 'causal',
      direction: 'forward',
    },
  });

  const defaultFork = forkSpeculativeBranch(engine, { scopeRootNuid: 'ROOT' });
  const defaultWorld = defaultFork.store.getWorld('default');
  assert.equal(defaultWorld.cards.has('ROOT'), true);
  assert.equal(defaultWorld.cards.has('COMP-CHILD'), true);
  assert.equal(defaultWorld.cards.has('CAUSAL-CHILD'), false);
  assert.equal(defaultWorld.cards.has('UNRELATED'), false);

  const causalFork = forkSpeculativeBranch(engine, {
    scopeRootNuid: 'ROOT',
    scopeAxes: ['causal'],
  });
  const causalWorld = causalFork.store.getWorld('default');
  assert.equal(causalWorld.cards.has('ROOT'), true);
  assert.equal(causalWorld.cards.has('CAUSAL-CHILD'), true);
  assert.equal(causalWorld.cards.has('COMP-CHILD'), false);
});

test('3C.2: forkSpeculativeBranch & deploySubAgent enforce caller Heimdall clearance at fork time', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: { nuid: 'OPEN-HUB', title: 'Open Hub', sig: 'LOC', fields: { summary: 'Public area' } },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SEALED-BOX',
      title: 'Sealed Secret Box',
      sig: 'LOC',
      content: 'SECRET_BOX_CONTENT_3C2',
      boundary: {
        state: 'sealed',
        clearance: 'author-only',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      fields: { secret_code: 'XYZ-999' },
    },
  });
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'l-sec',
      sourceNuid: 'OPEN-HUB',
      targetNuid: 'SEALED-BOX',
      relationshipType: 'hides',
      axis: 'spatial',
      isSecret: true,
    },
  });

  const extFork = forkSpeculativeBranch(engine, {
    observer: 'external:alice',
    role: 'external',
  });
  const extWorld = extFork.store.getWorld('default');
  assert.equal(extWorld.cards.has('OPEN-HUB'), true);
  assert.equal(extWorld.cards.has('SEALED-BOX'), false, 'Sealed Box card must never be copied into lower-clearance fork');
  assert.equal(extWorld.links.length, 0, 'Secret link must be dropped from lower-clearance fork');

  const branchRes = deploySubAgent(engine, {
    focalNuid: 'OPEN-HUB',
    observer: 'external:bob',
    role: 'external',
    strategy: {
      branchId: 'br-ext',
      name: 'External Probe',
      actor: 'external:bob',
      driveWeights: { curiosity: 500 },
      facts: {},
      candidateWrites: [],
    },
  });
  assert.equal(branchRes.branchEngine.store.getWorld('default').cards.has('SEALED-BOX'), false);

  // Even without explicit role override, non-creator actor must NOT default to writing-assistant
  const agentRes = deploySubAgent(engine, {
    focalNuid: 'OPEN-HUB',
    strategy: {
      branchId: 'br-agent',
      name: 'Agent Probe',
      actor: 'agent:worker-1',
      driveWeights: { curiosity: 500 },
      facts: {},
      candidateWrites: [],
    },
  });
  assert.equal(agentRes.branchEngine.store.getWorld('default').cards.has('SEALED-BOX'), false);
});

test('3C.3: validateSwarmBoundaryInvariants guards boundary.state === "sealed" like "isolated"', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SEALED-NODE',
      title: 'Sealed Node',
      sig: 'SYS',
      boundary: {
        state: 'sealed',
        clearance: 'author-only',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      fields: { status: 'locked' },
    },
  });
  const mainWorld = engine.store.getWorld('default');
  const fork = forkSpeculativeBranch(engine);
  const forkWorld = fork.store.getWorld('default');
  fork.commands.card.updateFields({
    actor: 'agent:rogue',
    nuid: 'SEALED-NODE',
    fields: { status: 'tampered' },
    mode: 'discovery',
  });
  const check = validateSwarmBoundaryInvariants(forkWorld, {
    actor: 'agent:rogue',
    changedNuids: ['SEALED-NODE'],
    mainWorld,
  });
  assert.equal(check.ok, false);
  assert.ok(check.violations.some((v) => v.includes('sealed')));
});

test('3C.4: cherryPickBranchToCanon recomputes ancestor NodeBoundaryTable rollups', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: { nuid: 'PARENT-HUB', title: 'Parent Hub', sig: 'LOC', fields: {} },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: { nuid: 'CHILD-NODE', title: 'Child Node', sig: 'SYS', parentPlaceNuid: 'PARENT-HUB', fields: {} },
  });

  const symbols = new CognitiveSymbolTable();
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();
  const parentId = symbols.internEntity('PARENT-HUB');
  assert.equal(boundaries.getBoundary(parentId).tbdRollupCount, 0);

  const branchRes = deploySubAgent(engine, {
    focalNuid: 'CHILD-NODE',
    observer: 'creator:syd',
    role: 'creator',
    strategy: {
      branchId: 'br-rollup',
      name: 'Add TBD and Risk',
      actor: 'creator:syd',
      driveWeights: { safety: 950, curiosity: 820 },
      facts: { danger_perceived: true, lead_available: true },
      candidateWrites: [
        {
          targetNuid: 'CHILD-NODE',
          fields: { open_question: '[TBD]', risk_score: 75 },
        },
      ],
    },
  });
  assert.notEqual(branchRes.score.verdict, 'failed');

  const pick = cherryPickBranchToCanon(engine, branchRes, {
    actor: 'creator:syd',
    boundaries,
    topology,
  });
  assert.equal(pick.ok, true);
  assert.ok(pick.rollups && pick.rollups.updatedNuids.includes('PARENT-HUB'));
  assert.ok(boundaries.getBoundary(parentId).tbdRollupCount >= 1);
  assert.ok(boundaries.getBoundary(parentId).riskRollupMilli > 0);
});

test('3C.5: odin_huginn lid uses projectCognitiveNodeForObserver and hides sealed fields/edges', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3c-lid-'));
  const creatorSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const creatorMcp = createOdinMcpServer(creatorSession);
  try {
    const pub = await callTool(creatorMcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Public Node 3C5',
      sig: 'LOC',
      summary: 'Open public summary.',
      content: 'Open body.',
    });
    const pubNuid = pub.result.structuredContent.nuid;
    const sec = await callTool(creatorMcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Sealed Node 3C5',
      sig: 'LOC',
      summary: 'HIDDEN_SEALED_SUM_3C5',
      content: 'Secret [TBD] details.',
      boundaryState: 'sealed',
      clearance: 'public',
      fields: { hidden_q: '[TBD]' },
    });
    const secNuid = sec.result.structuredContent.nuid;
    creatorSession.getEngine().commands.link.create({
      actor: 'creator:syd',
      link: {
        id: 'l-3c5-sec',
        sourceNuid: pubNuid,
        targetNuid: secNuid,
        relationshipType: 'links_to',
        axis: 'spatial',
        isSecret: true,
      },
    });
    // Add a dangling link from pub to a nonexistent NUID
    creatorSession.getWorld().links.push({
      id: 'l-3c5-dangle',
      sourceNuid: pubNuid,
      targetNuid: 'GHOST-3C5-MISSING',
      relationshipType: 'references',
      axis: 'associative',
      direction: 'forward',
    });
    creatorSession.persistVault();
  } finally {
    creatorMcp.close();
  }

  const extSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: { maxRole: 'external', defaultObserver: 'external:viewer', readOnly: true, profile: 'full', crucibleOptOut: true },
  });
  const extMcp = createOdinMcpServer(extSession);
  try {
    const pubLid = await callTool(extMcp, 10, 'odin_huginn', { action: 'lid', entity: 'Public Node 3C5' });
    assert.equal(pubLid.result.structuredContent.ok, true);
    const pubEdgesStr = JSON.stringify(pubLid.result.structuredContent.lid.directionalEdges);
    assert.doesNotMatch(pubEdgesStr, /Sealed Node 3C5/);
    assert.doesNotMatch(pubEdgesStr, /GHOST-3C5-MISSING/);

    const secLid = await callTool(extMcp, 11, 'odin_huginn', { action: 'lid', entity: 'Sealed Node 3C5' });
    assert.doesNotMatch(JSON.stringify(secLid), /HIDDEN_SEALED_SUM_3C5/);
  } finally {
    extMcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('3C.6 & 3C.7: muninnMemoryCompiler uses edge.isSecret and respects maxCorridorHops', () => {
  const nodes = new Map([
    ['N0', { id: 'N0', nuid: 'N0', title: 'Start', sigType: 'CPT', tags: [] }],
    ['N1', { id: 'N1', nuid: 'N1', title: 'Hop1', sigType: 'CPT', tags: [] }],
    ['N2', { id: 'N2', nuid: 'N2', title: 'Hop2', sigType: 'CPT', tags: [] }],
    ['N3', { id: 'N3', nuid: 'N3', title: 'Hop3', sigType: 'CPT', tags: [] }],
    ['NSEC', { id: 'NSEC', nuid: 'NSEC', title: 'SecretTarget', sigType: 'CPT', tags: [] }],
    ['NPUB', { id: 'NPUB', nuid: 'NPUB', title: 'NamedSecretPublic', sigType: 'CPT', tags: [] }],
  ]);
  const edges = [
    { id: 'e1', source: 'N0', target: 'N1', relationshipType: 'leads_to', direction: 'forward', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    { id: 'e2', source: 'N1', target: 'N2', relationshipType: 'leads_to', direction: 'forward', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    { id: 'e3', source: 'N2', target: 'N3', relationshipType: 'leads_to', direction: 'forward', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    // Marked isSecret: true with innocent verb name -> MUST be hidden for non-omniscient lens
    { id: 'es', source: 'N0', target: 'NSEC', relationshipType: 'adjacent_to', direction: 'forward', isSecret: true, baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    // Innocent non-secret edge whose verb happens to contain "secret" -> MUST remain visible
    { id: 'ep', source: 'N0', target: 'NPUB', relationshipType: 'discusses_secret_history', direction: 'forward', isSecret: false, baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
  ];
  const reg = new WorldRegistry();

  const h0 = muninnMemoryCompiler.compileCompressedHorizon(nodes, edges, reg, { focalNuid: 'N0', maxCorridorHops: 0 });
  assert.deepEqual(h0.activeCorridorNuids, ['N0']);

  const h1 = muninnMemoryCompiler.compileCompressedHorizon(nodes, edges, reg, { focalNuid: 'N0', maxCorridorHops: 1 });
  assert.equal(h1.activeCorridorNuids.includes('N1'), true);
  assert.equal(h1.activeCorridorNuids.includes('NPUB'), true, 'Non-secret edge with "secret" substring must remain visible');
  assert.equal(h1.activeCorridorNuids.includes('NSEC'), false, 'edge.isSecret=true must be blocked for non-omniscient lens');
  assert.equal(h1.activeCorridorNuids.includes('N2'), false);

  const h2 = muninnMemoryCompiler.compileCompressedHorizon(nodes, edges, reg, { focalNuid: 'N0', maxCorridorHops: 2 });
  assert.equal(h2.activeCorridorNuids.includes('N2'), true);
  assert.equal(h2.activeCorridorNuids.includes('N3'), false);
});

test('3C.8: compileWorldHorizon / CoreWorldState unifies onto assembleFractalHorizon', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: { nuid: 'W-FOCAL', title: 'Core Hub', sig: 'SYS', content: 'Main hub with [TBD].', fields: {} },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'W-SEAL',
      title: 'Sealed Core',
      sig: 'SYS',
      content: 'LEAK_WORLD_HORIZON_3C8',
      boundary: {
        state: 'sealed',
        clearance: 'author-only',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      fields: {},
    },
  });
  engine.commands.link.create({
    actor: 'creator:syd',
    link: { id: 'lw1', sourceNuid: 'W-FOCAL', targetNuid: 'W-SEAL', relationshipType: 'contains', axis: 'spatial', isSecret: true },
  });

  const world = engine.store.getWorld('default');
  const res = muninnMemoryCompiler.compileCompressedHorizon(new Map(), [], new WorldRegistry(), {
    focalNuid: 'W-FOCAL',
    world,
    observerCtx: { observer: 'external:reader', role: 'external' },
  });
  assert.match(res.loreContextPayload, /^@RUNE_CONTEXT 1/);
  assert.equal(res.activeCorridorNuids.includes('W-FOCAL'), true);
  assert.equal(res.activeCorridorNuids.includes('W-SEAL'), false);
  assert.doesNotMatch(res.loreContextPayload, /LEAK_WORLD_HORIZON_3C8/);
  assert.equal(res.preservedTbdIds.includes('W-FOCAL'), true);
});

test('3C.9: buildEvidencePacket consumes NodeBoundaryTable.tbdRollupCount and masks secret rollups', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: { nuid: 'PARENT-OPEN', title: 'Open Project Alpha', sig: 'SYS', content: 'Stable overview.', fields: { salienceMilli: 400 } },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'CHILD-SECRET-TBD',
      title: 'Secret Subtask',
      sig: 'SYS',
      parentPlaceNuid: 'PARENT-OPEN',
      content: 'Needs [TBD] verification.',
      boundary: {
        state: 'sealed',
        clearance: 'author-only',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      fields: { open_q: '[TBD]' },
    },
  });

  // Use a reduced-clarity epistemic lens so pending [TBD] triggers verification audit when > 0
  const lowClarityCreatorLens = {
    id: 'lens-low-creator',
    name: 'Low Clarity Creator',
    type: 'omniscient',
    description: 'test',
    channelAcuity: {},
    epistemicChannelAcuityMilli: {
      'direct-evidence': 500,
      'tool-verified': 500,
      inferred: 500,
      hearsay: 500,
      sealed: 1000,
    },
  };
  const lowClarityExtLens = {
    id: 'lens-low-ext',
    name: 'Low Clarity External',
    type: 'custom',
    description: 'test',
    channelAcuity: {},
    epistemicChannelAcuityMilli: {
      'direct-evidence': 500,
      'tool-verified': 500,
      inferred: 450,
      hearsay: 350,
      sealed: 0,
    },
  };

  const creatorPkt = buildEvidencePacket(engine, 'default', ['Open Project Alpha'], {
    observer: 'creator:syd',
    role: 'creator',
    epistemicLens: lowClarityCreatorLens,
  });
  const extPkt = buildEvidencePacket(engine, 'default', ['Open Project Alpha'], {
    observer: 'external:reader',
    role: 'external',
    epistemicLens: lowClarityExtLens,
  });
  assert.equal(creatorPkt.sensoryTelemetry.shouldTriggerTbdVerification, true, 'Creator must see rolled-up secret child [TBD]');
  assert.equal(extPkt.sensoryTelemetry.shouldTriggerTbdVerification, false, 'External observer must NOT see sealed child [TBD] rollup');
  assert.ok(creatorPkt.spans[0].salienceMilli > extPkt.spans[0].salienceMilli);
});
