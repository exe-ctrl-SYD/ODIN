// @target: /scripts/phase3a-hygiene.test.mjs | @lang: javascript | @theory: Epistemic Security, Fixed-Point Precision & Schema Parity
// @intent: Verify Phase 3A (3A.1-3A.5): fail-closed extractCardLid, dangling-ref denial, 9-axis ContainmentAxisSchema parity, strict normalizePermeabilityToMilli, and all 6 Phase 2 minor nits.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CONTAINMENT_AXES,
  ContainmentAxisSchema,
  LORE_DOMAINS,
  buildEvidencePacket,
  createEngine,
  createInMemoryStore,
  evaluateMediumKinetics,
  normalizePermeabilityToMilli,
  parseLegacyPermeabilityToMilli,
  projectCognitiveNodeForObserver,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';
import { rt } from '../apps/observatory/server/runtimeState.mjs';
import { createObservatoryMcpSessionAdapter } from '../apps/observatory/server/routes/mcpRoutes.mjs';
import { buildKnowledgeMapPayload } from '../apps/observatory/server/knowledgeMapBuilder.mjs';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function readResource(mcp, id, uri) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'resources/read',
    params: { uri },
  });
}

test('3A.1: extractCardLid fails closed (returns null) on both headless MCP and Observatory routes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3a-lid-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: {
      maxRole: 'player',
      defaultObserver: 'external:alice',
      readOnly: true,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  const mcp = createOdinMcpServer(session);

  try {
    const eng = session.getEngine();
    eng.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid: 'ODIN-LOC-SECRET3A-FE-SYD',
        title: 'Secret Chamber 3A',
        sig: 'LOC',
        type: 'LOC',
        content: 'TOP_SECRET_BOX_BODY_3A',
        boundary: {
          state: 'sealed',
          clearance: 'author-only',
          epistemicPermMilli: 0,
          causalPermMilli: 0,
          kineticPermMilli: 0,
          physicalPermMilli: 0,
        },
        fields: { summary: 'TOP_SECRET_LID_SUMMARY_3A' },
      },
    });
    const rawSecret = session.getWorld().cards.get('ODIN-LOC-SECRET3A-FE-SYD');

    // Headless MCP session adapter must return null (never raw ?? card)
    assert.equal(session.extractCardLid(rawSecret, 'external:alice', 'player'), null);
    assert.equal(session.extractCardLid(rawSecret, 'external:alice', 'npc-agent'), null);
    assert.ok(session.extractCardLid(rawSecret, 'creator:syd', 'creator'));

    // Observatory HTTP MCP adapter shares projectCognitiveNodeForObserver and also fails closed
    const prevRtState = rt.state;
    try {
      rt.state = {
        engine: eng,
        situationalCortex: session.getSituationalCortex(),
        ymirOrgan: session.getYmirOrgan(),
        mountedCartridges: session.getMountedCartridges(),
      };
      const obsAdapter = createObservatoryMcpSessionAdapter('test-3a', { dir: tmpDir });
      assert.equal(obsAdapter.extractCardLid(rawSecret, 'external:alice', 'player'), null);
      assert.equal(obsAdapter.extractCardLid(rawSecret, 'external:alice', 'npc-agent'), null);
      assert.ok(obsAdapter.extractCardLid(rawSecret, 'creator:syd', 'creator'));
      obsAdapter.close();
    } finally {
      rt.state = prevRtState;
    }

    // MCP tool & resource endpoints fail closed with zero leak
    const lidToolRes = await callTool(mcp, 1, 'odin_huginn', {
      action: 'lid',
      entity: 'ODIN-LOC-SECRET3A-FE-SYD',
    });
    assert.equal(lidToolRes.result.isError, true);
    assert.doesNotMatch(JSON.stringify(lidToolRes), /TOP_SECRET_/);

    const lidResRead = await readResource(mcp, 2, 'odin://card/ODIN-LOC-SECRET3A-FE-SYD/lid');
    assert.ok(lidResRead.error || !lidResRead.result?.contents?.[0]?.text?.includes('TOP_SECRET_'));
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('3A.2: projectCognitiveNodeForObserver fails closed on dangling/unresolvable refs', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'PUB-ROOM',
      title: 'Public Room',
      sig: 'LOC',
      type: 'LOC',
      content: '[[GHOST-MISSING-REF]] >>adjacent_to>> [[PUB-ROOM]]',
      fields: {},
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'PUB-ITEM',
      title: 'Public Item',
      sig: 'ITM',
      type: 'ITM',
      fields: {},
    },
  });
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'lnk-dangling',
      sourceNuid: 'PUB-ROOM',
      targetNuid: 'DANGLING-NONEXISTENT-NUID',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'spatial',
      isBidirectional: false,
    },
  });
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'lnk-valid',
      sourceNuid: 'PUB-ROOM',
      targetNuid: 'PUB-ITEM',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'spatial',
      isBidirectional: false,
    },
  });
  const world = engine.store.getWorld('default');
  world.epistemicEvents.push(
    { id: 'ev-1', kind: 'observed', observerNuid: 'external:bob', subjectNuid: 'PUB-ROOM', tick: 1 },
    { id: 'ev-2', kind: 'observed', observerNuid: 'external:bob', subjectNuid: 'PUB-ITEM', tick: 1 },
  );

  const view = projectCognitiveNodeForObserver(world, 'PUB-ROOM', {
    observer: 'external:bob',
    role: 'npc-agent',
  });
  assert.ok(view);
  const spatialChildren = view.topology.childrenByAxis.spatial ?? [];
  assert.equal(spatialChildren.includes('PUB-ITEM'), true);
  assert.equal(spatialChildren.includes('DANGLING-NONEXISTENT-NUID'), false);
  assert.equal(view.topology.lateralEdges.some((e) => e.targetNuid === 'DANGLING-NONEXISTENT-NUID'), false);
  assert.equal(view.topology.lateralEdges.some((e) => e.targetNuid === 'GHOST-MISSING-REF'), false);
  assert.equal(view.topology.adjacentNodes.includes('DANGLING-NONEXISTENT-NUID'), false);
  assert.equal(view.topology.closedRefs.includes('DANGLING-NONEXISTENT-NUID'), false);
});

test('3A.3: ContainmentAxisSchema matches store.ts CONTAINMENT_AXES (all 9 axes)', () => {
  const schemaAxes = ContainmentAxisSchema.options;
  assert.equal(CONTAINMENT_AXES.length, 9);
  assert.deepEqual([...schemaAxes].sort(), [...CONTAINMENT_AXES].sort());
  for (const ax of ['temporal', 'epistemic', 'semantic', 'spatial', 'causal', 'taxonomic', 'compositional', 'scope', 'associative']) {
    assert.equal(ContainmentAxisSchema.parse(ax), ax);
  }
  assert.throws(() => ContainmentAxisSchema.parse('invalid_axis'));
});

test('3A.4: normalizePermeabilityToMilli enforces strict integer [0, 1000] and isolates legacy parser', () => {
  assert.equal(normalizePermeabilityToMilli(undefined, 500), 500);
  assert.equal(normalizePermeabilityToMilli(0), 0);
  assert.equal(normalizePermeabilityToMilli(1), 1);
  assert.equal(normalizePermeabilityToMilli(5), 5);
  assert.equal(normalizePermeabilityToMilli(50), 50);
  assert.equal(normalizePermeabilityToMilli(100), 100);
  assert.equal(normalizePermeabilityToMilli(1000), 1000);

  for (const bad of [-1, 1001, 0.5, 1.25, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => normalizePermeabilityToMilli(bad), RangeError, `Expected RangeError for ${bad}`);
  }

  assert.equal(parseLegacyPermeabilityToMilli(undefined, 'percent', 300), 300);
  assert.equal(parseLegacyPermeabilityToMilli(0.5, 'fraction'), 500);
  assert.equal(parseLegacyPermeabilityToMilli(0, 'fraction'), 0);
  assert.equal(parseLegacyPermeabilityToMilli(1, 'fraction'), 1000);
  assert.equal(parseLegacyPermeabilityToMilli(50, 'percent'), 500);
  assert.equal(parseLegacyPermeabilityToMilli(20, 'percent'), 200);
  assert.equal(parseLegacyPermeabilityToMilli(100, 'percent'), 1000);
  assert.throws(() => parseLegacyPermeabilityToMilli(1.5, 'fraction'), RangeError);
  assert.throws(() => parseLegacyPermeabilityToMilli(-0.1, 'fraction'), RangeError);
  assert.throws(() => parseLegacyPermeabilityToMilli(101, 'percent'), RangeError);
  assert.throws(() => parseLegacyPermeabilityToMilli(-5, 'percent'), RangeError);
});

test('3A.5.1: LORE_DOMAINS omits leftover Tailwind accentClass and bgClass fields', () => {
  assert.ok(LORE_DOMAINS.length > 0);
  for (const domain of LORE_DOMAINS) {
    assert.equal('accentClass' in domain, false, `Unexpected accentClass on ${domain.id}`);
    assert.equal('bgClass' in domain, false, `Unexpected bgClass on ${domain.id}`);
  }
});

test('3A.5.2: extractExplicitSalienceMilli preserves small salienceMilli values without rescaling', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SAL-EXPLICIT-5',
      title: 'Signal Alpha',
      sig: 'CPT',
      type: 'CPT',
      content: 'Low explicit milli salience.',
      fields: { salienceMilli: 5 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SAL-EXPLICIT-1',
      title: 'Signal Beta',
      sig: 'CPT',
      type: 'CPT',
      content: 'Tiny explicit milli salience.',
      fields: { salienceMilli: 1 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SAL-LEGACY-FRAC',
      title: 'Signal Gamma',
      sig: 'CPT',
      type: 'CPT',
      content: 'Legacy fractional salience.',
      fields: { salience: 0.75 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'SAL-LEGACY-TEN',
      title: 'Signal Delta',
      sig: 'CPT',
      type: 'CPT',
      content: 'Legacy 0..10 salienceScore.',
      fields: { salienceScore: 8 },
    },
  });

  const packet = buildEvidencePacket(engine, 'default', ['Signal'], {
    observer: 'creator:syd',
    role: 'creator',
  });
  const byTitle = new Map(packet.spans.map((s) => [s.title, s.salienceMilli]));
  const alpha = byTitle.get('Signal Alpha');
  const beta = byTitle.get('Signal Beta');
  const gamma = byTitle.get('Signal Gamma');
  const delta = byTitle.get('Signal Delta');
  // Explicit small salienceMilli must NOT be rescaled (5 -> 500 or 1 -> 1000)
  assert.ok(alpha !== undefined && alpha < 100, `Expected unrescaled low salienceMilli for 5, got ${alpha}`);
  assert.ok(beta !== undefined && beta < 100, `Expected unrescaled low salienceMilli for 1, got ${beta}`);
  assert.ok(alpha > beta, `Expected salienceMilli=5 (${alpha}) > salienceMilli=1 (${beta})`);
  // Legacy float/10-point salience fields still rescale (0.75 -> 750, 8 -> 800)
  assert.ok(gamma !== undefined && gamma > 500, `Expected legacy salience=0.75 to rescale high, got ${gamma}`);
  assert.ok(delta !== undefined && delta > gamma, `Expected legacy salienceScore=8 (${delta}) > 0.75 (${gamma})`);
});

test('3A.5.3: evaluateMediumKinetics clamps merged and invalid PPM to [0, 1_000_000]', () => {
  const mkTrace = (tag, ppm) => ({
    elementId: tag.slice(1).toLowerCase(),
    tag,
    ppm,
    volatility: 0.05,
    binding: 0.8,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.4,
  });
  const kin = evaluateMediumKinetics({
    activeBuffer: [
      mkTrace('#Curiosity', 850_000),
      mkTrace('#Focus', 1_500_000),
      mkTrace('#Noise', Number.NaN),
    ],
    coreReservoir: [
      mkTrace('#curiosity', 600_000),
      mkTrace('#Dread', -25_000),
    ],
    equilibriumStress: 0,
  });
  const byTag = new Map(kin.rankedTraces.map((t) => [t.tag.toLowerCase(), t.ppm]));
  assert.equal(byTag.get('#curiosity'), 1_000_000);
  assert.equal(byTag.get('#focus'), 1_000_000);
  assert.equal(byTag.get('#noise'), 0);
  assert.equal(byTag.get('#dread'), 0);
});

test('3A.5.4: knowledgeMapBuilder emits integer milli antonymTensionScore (2000/2200)', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'CARD-TENSION-A',
      title: 'Thermal Expansion',
      sig: 'CPT',
      type: 'CPT',
      content: 'Whereas rapid cooling contracts the alloy, heating drives expansion.',
      tags: ['dialectical-tension'],
      fields: {},
    },
  });
  const prevState = rt.state;
  const prevEpoch = rt.sessionEpoch;
  const prevCache = rt.cachedKnowledgeMap;
  try {
    rt.state = {
      engine,
      activeWhispers: [],
      stagedSynthesisProposals: new Map([
        [
          'THS-3A-TENSION',
          {
            id: 'THS-3A-TENSION',
            title: 'Expansion vs Contraction',
            kind: 'dialectical_tension',
            thesisStatement: 'Opposing thermal regimes create structural fatigue.',
            confidence: 0.9,
            tags: ['emergent-thesis'],
            focalNodes: [{ id: 'CARD-TENSION-A', title: 'Thermal Expansion' }],
            tensionTokens: ['expansion', 'contraction'],
          },
        ],
      ]),
      passiveSynthesisMode: 'manual',
    };
    rt.sessionEpoch = prevEpoch + 100;
    rt.cachedKnowledgeMap = { key: '', payload: null };

    const payload = buildKnowledgeMapPayload({
      observer: 'creator:syd',
      role: 'creator',
      scope: 'vault',
      includeWhispers: true,
    });
    assert.ok(payload.nodes.length > 0);
    for (const n of payload.nodes) {
      if (n.antonymTensionScore !== undefined) {
        assert.equal(
          Number.isInteger(n.antonymTensionScore),
          true,
          `Expected integer milli antonymTensionScore on ${n.id}, got ${n.antonymTensionScore}`,
        );
      }
    }
    const thesisNode = payload.nodes.find((n) => n.id === 'THS-3A-TENSION');
    assert.ok(thesisNode, 'Expected staged dialectical_tension thesis preview node');
    assert.equal(thesisNode.antonymTensionScore, 2200);
  } finally {
    rt.state = prevState;
    rt.sessionEpoch = prevEpoch;
    rt.cachedKnowledgeMap = prevCache;
  }
});

test('3A.5.5: normalizeFlatBoundaryInput fails closed on boundaryState/clearance typos', () => {
  const engine = createEngine({ store: createInMemoryStore() });
  assert.throws(
    () =>
      engine.commands.card.create({
        actor: 'creator:syd',
        card: {
          nuid: 'TYPO-CARD',
          title: 'Typo Sealed',
          sig: 'DOC',
          boundaryState: 'seled',
        },
      }),
    /Invalid boundaryState/,
  );
  assert.equal(engine.store.getWorld('default').cards.has('TYPO-CARD'), false);

  assert.throws(
    () =>
      engine.commands.card.create({
        actor: 'creator:syd',
        card: {
          nuid: 'TYPO-CLR',
          title: 'Typo Clearance',
          sig: 'DOC',
          clearance: 'auther-only',
        },
      }),
    /Invalid clearance/,
  );
  assert.equal(engine.store.getWorld('default').cards.has('TYPO-CLR'), false);

  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'VALID-BOUND',
      title: 'Valid Boundary',
      sig: 'DOC',
      boundaryState: 'sealed',
      clearance: 'author-only',
    },
  });
  assert.throws(
    () =>
      engine.commands.card.update({
        actor: 'creator:syd',
        nuid: 'VALID-BOUND',
        patch: { boundaryState: 'opne' },
      }),
    /Invalid boundaryState/,
  );
  assert.equal(engine.store.getWorld('default').cards.get('VALID-BOUND').boundary.state, 'sealed');
  assert.equal(engine.store.getWorld('default').cards.get('VALID-BOUND').boundary.clearance, 'author-only');
});

test('3A.5.6: weigh_evidence reports highest-ranked effective tier and discloses mixed-tier families', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p3a-weigh-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    skipLockfile: true,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const res = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'mixed_tier_family',
      sources: [
        {
          sourceId: 'https://journal.example/a',
          polarity: 'supports',
          trustTier: 'rumor',
          excerpt: 'Lower tier rumor claim from same host.',
        },
        {
          sourceId: 'https://journal.example/b',
          polarity: 'supports',
          trustTier: 'peer-reviewed',
          excerpt: 'Higher tier peer-reviewed study from same host.',
        },
      ],
    });
    assert.equal(res.result.structuredContent.verdict.independentSourceCount, 1);
    assert.match(res.result.content[0].text, /tier=peer-reviewed \(mixed: peer-reviewed\/unverified_claim\)/);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
