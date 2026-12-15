// Attention Engine v5 Working Desk tests:
// Exact integer cosine & softmax checks from attention-engine-v5, Huginn secrecy gating,
// [TBD] feature sink, RSP temperature/activation modulation, and Top-K Valkyrie fork slicing.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MetacognitiveRspEngine,
  TBD_SENTINEL,
  attendWorkingDesk,
  buildCsrFromWorld,
  createEngine,
  createInfluenceFieldSet,
  defaultPermsForBoundaryState,
  diffuseChannel,
  fxSoftmaxMilli,
  intCosineMilli,
  isqrt,
  projectCognitiveNodeForObserver,
  seedChannel,
  softmaxBin,
} from '../packages/core/dist/index.js';
import { forkSpeculativeBranch } from '../packages/swarm/dist/index.js';

test('3.1 Exact integer cosine similarity, isqrt, and softmax LUT match attention-engine-v5 goldens', () => {
  assert.equal(isqrt(0), 0);
  assert.equal(isqrt(15), 3);
  assert.equal(isqrt(16), 4);
  assert.equal(isqrt(TBD_SENTINEL), TBD_SENTINEL);

  const cosineCases = [
    { a: [1, 0], b: [1, 0], milli: 1000 },
    { a: [1, 0], b: [0, 1], milli: 0 },
    { a: [1, 0], b: [-1, 0], milli: -1000 },
    { a: [3, 4], b: [3, 4], milli: 1000 },
    { a: [3, 4], b: [6, 8], milli: 1000 },
    { a: [3, 4], b: [-3, -4], milli: -1000 },
    { a: [1, 2, 3], b: [1, 2, 3], milli: 1000 },
    { a: [1, 2, 3], b: [3, 2, 1], milli: 714 },
    { a: [1, 2, 3], b: [0, 0, 0], milli: 0 },
    { a: [850, 0, 150], b: [800, 50, 150], milli: 998 },
    { a: [1, 1, 1], b: [1, 1, 0], milli: 816 },
  ];
  for (const c of cosineCases) {
    assert.equal(intCosineMilli(c.a, c.b).milli, c.milli);
  }
  assert.equal(softmaxBin(998, 1), 99);
  const softZero = fxSoftmaxMilli([]);
  assert.equal(softZero.sum, 0);
});

test('3.2 Worked Working Desk walk: secrecy gating, [TBD] feature sink, Top-3 eviction, and exact softmax shares', () => {
  const query = [850, 0, 150];
  const records = [
    { id: 'Well', concept: 'well', features: [800, 50, 150], visibility: 'public' },
    { id: 'Tavern', concept: 'tavern', features: [700, 200, 100], visibility: 'public' },
    { id: 'Cellar', concept: 'cellar', features: [850, 0, 150], visibility: 'hidden' },
    { id: 'Rumor', concept: 'rumor', features: [0, 1000, 0], visibility: 'public' },
    { id: 'Opposite', concept: 'opposite', features: [-850, 0, -150], visibility: 'public' },
    { id: 'Market', concept: 'market', features: [400, 400, 400], visibility: 'public' },
    { id: 'UnknownSlot', concept: 'unknown', features: [850, '[TBD]', 150], visibility: 'public' },
  ];
  const observer = { id: 'Mara', role: 'player', relatedIds: [] };

  const walked = attendWorkingDesk({
    query,
    records,
    observer,
    activationEnergy: 0,
    defaultTop: 3,
    temperature: 1,
  });
  assert.deepEqual(walked.gated, ['Cellar']);
  assert.deepEqual(walked.tbdSinkIds, ['UnknownSlot']);
  assert.deepEqual(walked.evicted, ['Rumor']);
  assert.deepEqual(walked.desk.map((r) => r.id), ['Well', 'Tavern', 'Market']);
  assert.deepEqual(walked.desk.map((r) => r.milli), [998, 961, 668]);
  assert.deepEqual(walked.bins, [99, 96, 66]);
  assert.deepEqual(walked.shares, [952, 47, 1]);
  assert.equal(walked.shares.reduce((a, b) => a + b, 0), 1000);

  const t10 = attendWorkingDesk({ query, records, observer, activationEnergy: 0, defaultTop: 3, temperature: 10 });
  assert.deepEqual(t10.bins, [9, 9, 6]);
  assert.deepEqual(t10.shares, [487, 487, 26]);

  const t20 = attendWorkingDesk({ query, records, observer, activationEnergy: 0, defaultTop: 3, temperature: 20 });
  assert.deepEqual(t20.bins, [4, 4, 3]);
  assert.deepEqual(t20.shares, [422, 422, 156]);

  assert.throws(
    () => attendWorkingDesk({ query, records, observer, temperature: 0 }),
    /greater than zero/i,
  );
});

test('3.3 RSP coupling modulates Working Desk and chokePoint salience without leaking sealed nodes', () => {
  const engine = createEngine();
  const permsOpen = defaultPermsForBoundaryState('open');
  const permsSealed = defaultPermsForBoundaryState('sealed');
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-VAULT-FE-SYD',
      title: 'Archive Chamber',
      sig: 'LOC',
      type: 'LOC',
      content: 'Open archive room.',
      boundary: { state: 'open', ...permsOpen, clearance: 'public', summaryDigest: 'Archive' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-SECRET-FE-SYD',
      title: 'Hidden Vault',
      sig: 'LOC',
      type: 'LOC',
      content: 'Classified vault secret.',
      boundary: { state: 'sealed', ...permsSealed, clearance: 'author-only', summaryDigest: 'Sealed' },
    },
  });
  const world = engine.store.getWorld('default');
  const rsp = new MetacognitiveRspEngine();
  rsp.stimulate('urgency', 950_000);
  rsp.stimulate('exploration', 950_000);
  rsp.stimulate('rigor', 950_000);
  rsp.stimulate('velocity', 950_000);
  rsp.step(1);
  const mod = rsp.computeModulation();
  assert.equal(mod.hasActiveTraces, true);
  assert.ok(mod.equilibriumStressMilli > 450);

  const deskOut = attendWorkingDesk({
    query: [1, 0],
    records: [
      { id: 'A', concept: 'archive', features: [9, 1], visibility: 'public' },
      { id: 'S', concept: 'secret', features: [1, 0], visibility: 'author-only' },
    ],
    observer: { id: 'player:bob', role: 'player' },
    temperature: 1,
    activationEnergy: 100,
    rspProfile: mod,
  });
  assert.ok(deskOut.effectiveTemperature >= 2);
  assert.deepEqual(deskOut.gated, ['S']);

  const sealedBlocked = projectCognitiveNodeForObserver(world, 'ODIN-LOC-SECRET-FE-SYD', {
    observer: 'player:bob',
    role: 'player',
  });
  assert.equal(sealedBlocked, null);

  const baselineNode = projectCognitiveNodeForObserver(world, 'ODIN-LOC-VAULT-FE-SYD', {
    observer: 'creator:odin',
    role: 'creator',
  });
  const modulatedNode = projectCognitiveNodeForObserver(
    world,
    'ODIN-LOC-VAULT-FE-SYD',
    { observer: 'creator:odin', role: 'creator' },
    { rsp },
  );
  assert.ok(baselineNode && modulatedNode);
  assert.ok(modulatedNode.kinetics.influence.salienceMilli > baselineNode.kinetics.influence.salienceMilli);
});

test('3.4 Top-K Valkyrie fork slicing selects relevant target nodes on a 650-card vault cleanly', () => {
  const engine = createEngine();
  const batch = [];
  for (let i = 0; i < 645; i += 1) {
    batch.push({
      nuid: `ODIN-CPT-BG${String(i).padStart(4, '0')}-SYD`,
      title: `Background Node ${i}`,
      sig: 'CPT',
      type: 'CPT',
      content: 'Unrelated generic filler item.',
    });
  }
  batch.push({
    nuid: 'ODIN-PER-TARGET1-FE-SYD',
    title: 'Atropine Poisoning',
    sig: 'PER',
    type: 'PER',
    content: 'Key toxic compound investigated at the conservatory table.',
    fields: { confidence_milli: '920' },
  });
  batch.push({
    nuid: 'ODIN-LOC-TARGET2-FE-SYD',
    title: 'Conservatory Table',
    sig: 'LOC',
    type: 'LOC',
    content: 'Contains vial of Atropine Poisoning.',
    fields: { confidence_milli: '900' },
  });
  engine.commands.yggdrasil.commit({
    actor: 'creator:odin',
    batchId: 'b-topk-650',
    cards: batch,
    links: [
      {
        id: 'lnk-topk-1',
        sourceNuid: 'ODIN-PER-TARGET1-FE-SYD',
        targetNuid: 'ODIN-LOC-TARGET2-FE-SYD',
        relationshipType: 'found_at',
        direction: 'forward',
        axis: 'spatial',
      },
    ],
  });

  const fork = forkSpeculativeBranch(engine, {
    maxForkCards: 50,
    queryText: 'Atropine Poisoning conservatory vial',
    observer: 'creator:odin',
    role: 'creator',
  });
  const forkWorld = fork.store.getWorld('default');
  assert.equal(forkWorld.cards.size, 50);
  assert.equal(forkWorld.cards.has('ODIN-PER-TARGET1-FE-SYD'), true);
  assert.equal(forkWorld.cards.has('ODIN-LOC-TARGET2-FE-SYD'), true);
});

test('3.5 diffuseChannel enforces mass conservation (retentionMilli + spreadMilli <= 1000)', () => {
  const engine = createEngine();
  engine.commands.yggdrasil.commit({
    actor: 'creator:odin',
    batchId: 'b-diffuse-conserve',
    cards: [
      { nuid: 'ODIN-LOC-A1-FE-SYD', title: 'Alpha', sig: 'LOC', type: 'LOC', content: 'node a' },
      { nuid: 'ODIN-LOC-B1-FE-SYD', title: 'Beta', sig: 'LOC', type: 'LOC', content: 'node b' },
    ],
    links: [
      { id: 'lnk-dc-1', sourceNuid: 'ODIN-LOC-A1-FE-SYD', targetNuid: 'ODIN-LOC-B1-FE-SYD', relationshipType: 'leads_to', direction: 'forward', axis: 'spatial' },
    ],
  });
  const world = engine.store.getWorld('default');
  const csr = buildCsrFromWorld(world);
  const fields = createInfluenceFieldSet(csr.nodeCount);
  const idxA = csr.nodeToId.get('ODIN-LOC-A1-FE-SYD') ?? 0;
  seedChannel(fields, 'salience_attention', [{ nodeIdx: idxA, valueMilli: 1000 }]);
  const before = Array.from(fields.channels.get('salience_attention')).reduce((s, v) => s + v, 0);
  diffuseChannel(csr, fields, 'salience_attention', { retentionMilli: 750, spreadMilli: 500, iterations: 6 });
  const after = Array.from(fields.channels.get('salience_attention')).reduce((s, v) => s + v, 0);
  assert.ok(after <= before, `Expected conserved mass after=${after} <= before=${before}`);
});
