// Task 3.6a: Incremental Sleep (Rete + Journal dirty-set neighborhood) & live D* Lite route repair.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  collectSleepDirtySet,
  createEngine,
  createInMemoryStore,
  createSleepDStarRouteCache,
  createUnifiedCognitiveCore,
  repairHubRoutesWithDStarLite,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

function createRootEngine(cards = [], links = []) {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
      cards: [
        {
          id: 1,
          nuid: 'ODIN-RUNE-ROOT-FE-SYD',
          title: 'Odin Core',
          sig: 'RUNE',
          type: 'RUNE',
          templateId: 'odin-rune',
          tags: ['odin-core', 'root'],
          content: 'Root system anchor.',
          fields: { odin_system_protected: true },
        },
        ...cards,
      ],
      links,
    },
  });
  return createEngine({ store });
}

function buildClusteredGraph(totalCards = 240, clusterSize = 15) {
  const cards = [];
  const links = [];
  const hubCount = Math.max(1, Math.floor(totalCards / clusterSize));

  for (let i = 0; i < totalCards; i += 1) {
    const cluster = Math.floor(i / clusterSize);
    const localIdx = i % clusterSize;
    const nuid = `ODIN-CPT-N${String(i).padStart(4, '0')}-FE-SYD`;
    cards.push({
      id: i + 10,
      nuid,
      title: `Node Alpha_${cluster}_${localIdx}`,
      sig: localIdx === 0 ? 'LOC' : 'CPT',
      type: localIdx === 0 ? 'LOC' : 'CPT',
      tags: ['synthetic', `cluster-${cluster}`],
      content: `Synthetic unit ${i} stationed inside cluster ${cluster} sector ${localIdx}.`,
      fields: {
        status: 'provisional',
        source_doc: `doc-cluster-${cluster}`,
        source_docs: `doc-cluster-${cluster}`,
        confidence_milli: '760',
      },
    });
  }

  for (let c = 0; c < hubCount; c += 1) {
    const hubStart = c * clusterSize;
    if (hubStart >= totalCards) break;
    const hubNuid = cards[hubStart].nuid;
    links.push({
      id: `lnk-root-${c}`,
      sourceNuid: hubNuid,
      targetNuid: 'ODIN-RUNE-ROOT-FE-SYD',
      relationshipType: 'anchored_in',
      direction: 'forward',
      axis: 'spatial',
      isBidirectional: false,
      weightMilli: 1000,
    });
    for (let k = 1; k < clusterSize && hubStart + k < totalCards; k += 1) {
      links.push({
        id: `lnk-c${c}-${k}`,
        sourceNuid: cards[hubStart + k].nuid,
        targetNuid: hubNuid,
        relationshipType: 'located_in',
        direction: 'forward',
        axis: 'spatial',
        isBidirectional: false,
        weightMilli: 1000,
      });
    }
  }

  return { cards, links };
}

function requestJson(baseUrl, urlPath, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = text;
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Task 3.6a Neighborhood: 1 new link or 1 card edit scans only a bounded neighborhood and proposes local links', () => {
  const { cards, links } = buildClusteredGraph(240, 15);
  // Add an unlinked distant card so prose mutation can still match it by title without full-scanning jobs
  const distantTarget = {
    id: 5000,
    nuid: 'ODIN-PER-SOLON-FE-SYD',
    title: 'Archon Solon',
    sig: 'PER',
    type: 'PER',
    tags: ['founder'],
    content: 'Architect of ancient civic charters.',
    fields: { status: 'asserted', source_doc: 'archive-9', source_docs: 'archive-9', confidence_milli: '880' },
  };
  const engine = createRootEngine([...cards, distantTarget], links);
  const dstarCache = createSleepDStarRouteCache();

  // Pass 1: full baseline pass
  const fullStep = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 6,
    cycleNumber: 1,
    dstarCache,
  });
  assert.equal(fullStep.ok, true);
  assert.equal(fullStep.incremental.fullScan, true);
  assert.equal(fullStep.incremental.cardsScanned, 241);

  const cursorAfterFull = fullStep.incremental.changeCursorAfter;

  // Add 1 new link between cluster 3 leaf and cluster 4 leaf
  const leafA = cards[3 * 15 + 4].nuid;
  const leafB = cards[4 * 15 + 7].nuid;
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-bridge-single-1',
      sourceNuid: leafA,
      targetNuid: leafB,
      relationshipType: 'interacts_with',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 1000,
    },
  });

  const dirtyPreview = collectSleepDirtySet({
    world: engine.store.getWorld('default'),
    sinceChangeCursor: cursorAfterFull,
    incremental: true,
    maxHops: 2,
    maxNeighborhood: 64,
  });
  assert.equal(dirtyPreview.fullScan, false);
  assert.ok(dirtyPreview.dirtyNuids.includes(leafA));
  assert.ok(dirtyPreview.dirtyNuids.includes(leafB));
  assert.ok(dirtyPreview.neighborhoodNuids.length <= 64);
  assert.ok(dirtyPreview.neighborhoodNuids.length < 60);

  // Pass 2: incremental step after 1 link
  const stepAfterLink = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 6,
    cycleNumber: 2,
    incremental: true,
    sinceChangeCursor: cursorAfterFull,
    maxHops: 2,
    maxNeighborhood: 64,
    dstarCache,
  });
  assert.equal(stepAfterLink.ok, true);
  assert.equal(stepAfterLink.incremental.incremental, true);
  assert.equal(stepAfterLink.incremental.fullScan, false);
  assert.equal(stepAfterLink.incremental.shortCircuitedIdle, false);
  assert.ok(stepAfterLink.incremental.cardsScanned > 0);
  assert.ok(
    stepAfterLink.incremental.cardsScanned <= 64,
    `Expected bounded <= 64 cards scanned, got ${stepAfterLink.incremental.cardsScanned}`,
  );
  assert.ok(stepAfterLink.incremental.dstarRepairsRun >= 1);

  // Pass 3: idle incremental step short-circuits with 0 cards scanned
  const idleStep = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 6,
    cycleNumber: 3,
    incremental: true,
    sinceChangeCursor: stepAfterLink.incremental.changeCursorAfter,
    dstarCache,
  });
  assert.equal(idleStep.ok, true);
  assert.equal(idleStep.incremental.shortCircuitedIdle, true);
  assert.equal(idleStep.incremental.cardsScanned, 0);

  // Pass 4: editing prose on one isolated card still proposes a link to the referenced card while bounded
  const editedNuid = cards[8 * 15 + 2].nuid;
  engine.commands.card.update({
    actor: 'creator:odin',
    nuid: editedNuid,
    patch: {
      content: 'This facility preserves charters crafted by Archon Solon during reconstruction.',
    },
  });
  const stepAfterEdit = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 6,
    cycleNumber: 4,
    incremental: true,
    sinceChangeCursor: idleStep.incremental.changeCursorAfter,
    maxHops: 1,
    maxNeighborhood: 40,
    dstarCache,
  });
  assert.equal(stepAfterEdit.ok, true);
  assert.equal(stepAfterEdit.incremental.incremental, true);
  assert.ok(stepAfterEdit.incremental.cardsScanned <= 40);
  const solonLinkProp = stepAfterEdit.proposals.find(
    (p) =>
      p.job === 'link_ideas' &&
      ((p.targetNuid === editedNuid && p.secondaryNuid === distantTarget.nuid) ||
        (p.targetNuid === distantTarget.nuid && p.secondaryNuid === editedNuid)),
  );
  assert.ok(solonLinkProp, 'Expected incremental sleep to still propose local link to mentioned entity');
});

test('Task 3.6a D* Lite Live Caller: cached hub routes repair via updateEdgeCost when edge weights spike or break', () => {
  const cards = [
    {
      id: 10,
      nuid: 'ODIN-LOC-HUB-FE-SYD',
      title: 'Central Relay Hub',
      sig: 'LOC',
      type: 'LOC',
      tags: ['hub'],
      content: 'Primary structural hub connected to multiple relays.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 11,
      nuid: 'ODIN-CON-ORIGIN-FE-SYD',
      title: 'Origin Sensor',
      sig: 'CON',
      type: 'CON',
      tags: ['sensor'],
      content: 'Measures telemetry routed to Central Relay Hub.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 12,
      nuid: 'ODIN-CON-PRIMARY-FE-SYD',
      title: 'Primary Bridge',
      sig: 'CON',
      type: 'CON',
      tags: ['bridge'],
      content: 'Fastest bridge into Central Relay Hub.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 13,
      nuid: 'ODIN-CON-DETOUR1-FE-SYD',
      title: 'Detour One',
      sig: 'CON',
      type: 'CON',
      tags: ['detour'],
      content: 'Secondary relay link.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 14,
      nuid: 'ODIN-CON-DETOUR2-FE-SYD',
      title: 'Detour Two',
      sig: 'CON',
      type: 'CON',
      tags: ['detour'],
      content: 'Backup relay link into Central Relay Hub.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 15,
      nuid: 'ODIN-CON-SPUR1-FE-SYD',
      title: 'Hub Spur 1',
      sig: 'CON',
      type: 'CON',
      tags: ['spur'],
      content: 'Attached spur ensuring Hub stays highest degree.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
    {
      id: 16,
      nuid: 'ODIN-CON-SPUR2-FE-SYD',
      title: 'Hub Spur 2',
      sig: 'CON',
      type: 'CON',
      tags: ['spur'],
      content: 'Attached spur ensuring Hub stays highest degree.',
      fields: { status: 'asserted', source_doc: 'topo-1', source_docs: 'topo-1' },
    },
  ];
  const links = [
    {
      id: 'lnk-fast-1',
      sourceNuid: 'ODIN-CON-ORIGIN-FE-SYD',
      targetNuid: 'ODIN-CON-PRIMARY-FE-SYD',
      relationshipType: 'routes_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 1000,
    },
    {
      id: 'lnk-fast-2',
      sourceNuid: 'ODIN-CON-PRIMARY-FE-SYD',
      targetNuid: 'ODIN-LOC-HUB-FE-SYD',
      relationshipType: 'routes_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 1000,
    },
    {
      id: 'lnk-det-1',
      sourceNuid: 'ODIN-CON-ORIGIN-FE-SYD',
      targetNuid: 'ODIN-CON-DETOUR1-FE-SYD',
      relationshipType: 'routes_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 900,
    },
    {
      id: 'lnk-det-2',
      sourceNuid: 'ODIN-CON-DETOUR1-FE-SYD',
      targetNuid: 'ODIN-CON-DETOUR2-FE-SYD',
      relationshipType: 'routes_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 900,
    },
    {
      id: 'lnk-det-3',
      sourceNuid: 'ODIN-CON-DETOUR2-FE-SYD',
      targetNuid: 'ODIN-LOC-HUB-FE-SYD',
      relationshipType: 'routes_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 900,
    },
    {
      id: 'lnk-spur-1',
      sourceNuid: 'ODIN-CON-SPUR1-FE-SYD',
      targetNuid: 'ODIN-LOC-HUB-FE-SYD',
      relationshipType: 'anchored_in',
      direction: 'forward',
      axis: 'spatial',
      isBidirectional: false,
      weightMilli: 1000,
    },
    {
      id: 'lnk-spur-2',
      sourceNuid: 'ODIN-CON-SPUR2-FE-SYD',
      targetNuid: 'ODIN-LOC-HUB-FE-SYD',
      relationshipType: 'anchored_in',
      direction: 'forward',
      axis: 'spatial',
      isBidirectional: false,
      weightMilli: 1000,
    },
  ];
  const engine = createRootEngine(cards, links);
  const dstarCache = createSleepDStarRouteCache();
  const world = engine.store.getWorld('default');

  // Seed D* Lite session on primary path ORIGIN -> PRIMARY -> HUB
  const r1 = repairHubRoutesWithDStarLite({
    cards: world.cards,
    links: world.links,
    dirtyNuids: ['ODIN-CON-ORIGIN-FE-SYD'],
    cache: dstarCache,
  });
  assert.equal(r1.hubNuid, 'ODIN-LOC-HUB-FE-SYD');
  assert.equal(r1.repairedRoutes, 1);
  assert.deepEqual(r1.repairedPaths[0].pathNuids, [
    'ODIN-CON-ORIGIN-FE-SYD',
    'ODIN-CON-PRIMARY-FE-SYD',
    'ODIN-LOC-HUB-FE-SYD',
  ]);

  // Now sever primary bridge edge via engine command & run incremental sleep step using cached D* Lite session
  const cursorBeforeDelete = world.changes.length;
  engine.commands.link.delete({ actor: 'creator:odin', id: 'lnk-fast-2' });

  const sleepRepairStep = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    cycleNumber: 2,
    incremental: true,
    sinceChangeCursor: cursorBeforeDelete,
    dirtyNuids: ['ODIN-CON-ORIGIN-FE-SYD'],
    dstarCache,
  });

  assert.equal(sleepRepairStep.ok, true);
  assert.ok(sleepRepairStep.incremental.dstarRepairsRun >= 1);
  assert.ok(sleepRepairStep.incremental.dstarUsedCachedSessions >= 1, 'Expected cached D* Lite session updateEdgeCost');
  assert.ok(sleepRepairStep.incremental.dstarNodesExpanded >= 1);
  assert.ok(sleepRepairStep.incremental.dstarReroutedCount >= 1);

  const cachedSess = dstarCache.sessions.get('ODIN-CON-ORIGIN-FE-SYD=>ODIN-LOC-HUB-FE-SYD');
  assert.ok(cachedSess);
  assert.deepEqual(cachedSess.lastPath, [
    'ODIN-CON-ORIGIN-FE-SYD',
    'ODIN-CON-DETOUR1-FE-SYD',
    'ODIN-CON-DETOUR2-FE-SYD',
    'ODIN-LOC-HUB-FE-SYD',
  ]);
});

test('Task 3.6a Scale Timing: 1,000-node synthetic graph full rescan vs incremental sleep', () => {
  const { cards, links } = buildClusteredGraph(1000, 20);
  const engine = createRootEngine(cards, links);
  const dstarCache = createSleepDStarRouteCache();

  const tFull0 = performance.now();
  const fullStep = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 6,
    cycleNumber: 1,
    dstarCache,
  });
  const fullMs = performance.now() - tFull0;
  assert.equal(fullStep.ok, true);
  assert.equal(fullStep.incremental.fullScan, true);
  assert.equal(fullStep.incremental.cardsScanned, 1000);

  const cursorAfterFull = fullStep.incremental.changeCursorAfter;
  const srcNuid = cards[12 * 20 + 3].nuid;
  const tgtNuid = cards[12 * 20 + 8].nuid;
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-1k-inc-test',
      sourceNuid: srcNuid,
      targetNuid: tgtNuid,
      relationshipType: 'supports',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      weightMilli: 1000,
    },
  });

  const tInc0 = performance.now();
  const incStep = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 6,
    cycleNumber: 2,
    incremental: true,
    sinceChangeCursor: cursorAfterFull,
    maxHops: 2,
    maxNeighborhood: 64,
    dstarCache,
  });
  const incMs = performance.now() - tInc0;

  console.log(
    `[3.6a 1k-node timing] fullRescan=${fullMs.toFixed(2)}ms (${fullStep.incremental.cardsScanned}/1000 cards) | incremental=${incMs.toFixed(2)}ms (${incStep.incremental.cardsScanned}/1000 cards, dstarNodesExpanded=${incStep.incremental.dstarNodesExpanded})`,
  );

  assert.equal(incStep.ok, true);
  assert.equal(incStep.incremental.incremental, true);
  assert.equal(incStep.incremental.fullScan, false);
  assert.ok(incStep.incremental.cardsScanned <= 64);
  assert.ok(incStep.incremental.cardsScanned < 100);
  assert.ok(incStep.incremental.dstarRepairsRun >= 1);
  assert.ok(incMs < fullMs, `Expected incremental (${incMs.toFixed(2)}ms) < full rescan (${fullMs.toFixed(2)}ms)`);
});

test('Task 3.6a Rete + Observatory: Rete deltas drive UnifiedCognitiveCore sleep and /api/sleep-cycle honors stop/status', async () => {
  const { cards, links } = buildClusteredGraph(60, 15);
  const engine = createRootEngine(cards, links);
  const core = createUnifiedCognitiveCore();
  core.syncFromEngine(engine, 'default');
  const world = engine.store.getWorld('default');
  const baselineCursor = world.changes.length;

  // Mutate a card and ingest journal deltas into Rete + Arena
  const dirtyTarget = cards[2 * 15 + 3].nuid;
  engine.commands.card.update({
    actor: 'creator:odin',
    nuid: dirtyTarget,
    patch: {
      fields: { status: 'asserted', confidence_milli: '890' },
    },
  });
  const journalSlice = world.changes.slice(baselineCursor);
  core.ingestJournalChanges(journalSlice);
  const pendingRete = core.getPendingSleepDirtyEntities();
  assert.ok(pendingRete.length >= 1, 'Expected Rete delta sync to queue dirty sleep entities');

  // Run incremental sleep using ONLY Rete dirty nerve (sinceChangeCursor at end of changes)
  const coreSleepStep = core.runSleepCycle({
    engine,
    commitPolicy: 'stage-review',
    incremental: true,
    sinceChangeCursor: world.changes.length,
    maxHops: 1,
    maxNeighborhood: 24,
  });
  assert.equal(coreSleepStep.ok, true);
  assert.equal(coreSleepStep.incremental.incremental, true);
  assert.ok(coreSleepStep.incremental.cardsScanned > 0);
  assert.ok(coreSleepStep.incremental.cardsScanned <= 24);
  assert.equal(core.getPendingSleepDirtyEntities().length, 0);

  // Observatory HTTP integration on isolated temp ODIN_DATA_DIR
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-36a-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession } = serverMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    const commitCards = cards.slice(0, 50);
    const commitSet = new Set(commitCards.map((c) => c.nuid));
    commitSet.add('ODIN-RUNE-ROOT-FE-SYD');
    const commitRes = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        batchId: 'test-36a-batch-1',
        source: 'topo-study',
        cards: commitCards,
        links: links.filter((l) => commitSet.has(l.sourceNuid) && commitSet.has(l.targetNuid)),
      },
    });
    assert.equal(commitRes.status, 200);

    // Step 1: full pass
    const httpStep1 = await requestJson(baseUrl, '/api/sleep-cycle', {
      method: 'POST',
      body: { action: 'step', commitPolicy: 'stage-review', useLoopbackLm: false },
    });
    assert.equal(httpStep1.status, 200);
    assert.equal(httpStep1.data.ok, true);
    assert.equal(httpStep1.data.coreSleep.incremental.fullScan, true);

    // Add 1 card + 1 link then run Step 2 -> incremental
    const addRes = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        batchId: 'test-36a-batch-2',
        source: 'topo-study',
        cards: [cards[52]],
        links: [
          {
            id: 'lnk-http-36a-1',
            sourceNuid: cards[52].nuid,
            targetNuid: commitCards[3].nuid,
            relationshipType: 'connects_to',
            axis: 'causal',
            direction: 'forward',
          },
        ],
      },
    });
    assert.equal(addRes.status, 200);

    const httpStep2 = await requestJson(baseUrl, '/api/sleep-cycle', {
      method: 'POST',
      body: { action: 'step', commitPolicy: 'stage-review', useLoopbackLm: false },
    });
    assert.equal(httpStep2.status, 200);
    assert.equal(httpStep2.data.coreSleep.incremental.incremental, true);
    assert.equal(httpStep2.data.coreSleep.incremental.fullScan, false);
    assert.ok(
      httpStep2.data.coreSleep.incremental.cardsScanned < httpStep1.data.coreSleep.incremental.totalActiveCards,
    );

    const statusRes = await requestJson(baseUrl, '/api/sleep-cycle/status');
    assert.equal(statusRes.status, 200);
    assert.ok(statusRes.data.status.stats.incrementalSteps >= 1);

    const stopRes = await requestJson(baseUrl, '/api/sleep-cycle', {
      method: 'POST',
      body: { action: 'stop' },
    });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.data.ok, true);
    assert.equal(stopRes.data.status.running, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
