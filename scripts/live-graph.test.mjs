// Task 3.3: Live-growing graph SSE streaming, lightweight ingest, server cluster capping/expansion,
// and pure client-side clustering + 10k-node visible-node capping tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

process.env.ODIN_NO_LISTEN = '1';

const serverMod = await import('../apps/observatory/server.mjs');
const { server, resetIngestSession } = serverMod;

function buildSyntheticMultiEntityProse(entityCount = 260) {
  const prefixes = [
    'Amber', 'Basalt', 'Cobalt', 'Delta', 'Emerald',
    'Ferrite', 'Granite', 'Helium', 'Iridium', 'Jasper',
    'Krypton', 'Lunar', 'Marble', 'Nickel', 'Obsidian',
    'Plasma', 'Quartz', 'Radium', 'Sapphire', 'Titanium',
  ];
  const nouns = [
    'Turbine', 'Condenser', 'Conduit', 'Reactor', 'Sensor',
    'Manifold', 'Prism', 'Gyroscope', 'Catalyst', 'Oscillator',
    'Relay', 'Separator', 'Thruster', 'Collector',
  ];
  const verbs = ['powers', 'regulates', 'stabilizes', 'calibrates', 'feeds'];
  const entities = [];
  for (let p = 0; p < prefixes.length && entities.length < entityCount; p += 1) {
    for (let n = 0; n < nouns.length && entities.length < entityCount; n += 1) {
      entities.push(`${prefixes[p]} ${nouns[n]}`);
    }
  }
  const paragraphs = [];
  for (let i = 0; i < entities.length; i += 2) {
    const a = entities[i];
    const b = entities[(i + 1) % entities.length];
    const c = entities[(i + 3) % entities.length];
    const v1 = verbs[i % verbs.length];
    const v2 = verbs[(i + 2) % verbs.length];
    paragraphs.push(
      `Section ${(i >> 1) + 1}: ${a} ${v1} ${b} during continuous operation. Meanwhile, ${b} ${v2} ${c} inside the main assembly.`,
    );
  }
  return {
    text: paragraphs.join('\n\n'),
    expectedNames: entities,
  };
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
          resolve({ status: res.statusCode, data: parsed, rawBytes: Buffer.byteLength(text, 'utf8') });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function openSseRecorder(baseUrl, urlPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const events = [];
    const req = http.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Expected 200 from SSE, got ${res.statusCode}`));
        return;
      }
      res.setEncoding('utf8');
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk;
        let idx = buffer.indexOf('\n\n');
        while (idx !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue;
            try {
              events.push(JSON.parse(line.slice(5).trim()));
            } catch {
              // ignore non-JSON frame
            }
          }
          idx = buffer.indexOf('\n\n');
        }
      });
      resolve({
        events,
        close() {
          req.destroy();
        },
      });
    });
    req.on('error', reject);
  });
}

function loadLiveGraphModelInVm() {
  const filePath = path.resolve('apps/observatory/liveGraphModel.js');
  const code = fs.readFileSync(filePath, 'utf8');
  const sandbox = { globalThis: {} };
  vm.runInNewContext(code, sandbox, { filename: 'liveGraphModel.js' });
  return sandbox.globalThis.OdinLiveGraphModel;
}

test('Task 3.3 HTTP/SSE: 200-500 card ingest streams incremental graph_batch events, supports lightweight response, and caps/expands knowledge map', async () => {
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  let sse = null;

  try {
    sse = await openSseRecorder(baseUrl, '/api/progress');
    await new Promise((r) => setTimeout(r, 80));

    const { text } = buildSyntheticMultiEntityProse(270);
    const ingestRes = await requestJson(baseUrl, '/api/ingest', {
      method: 'POST',
      body: {
        rawText: text,
        sourceDoc: 'live-graph-synthetic.txt',
        lightweight: true,
      },
    });
    assert.equal(ingestRes.status, 200);
    assert.equal(ingestRes.data.ok, true);
    assert.equal(ingestRes.data.lightweight, true);
    assert.equal(ingestRes.data.journalValid, true);
    // Full buildStatePayload is NOT included in lightweight mode
    assert.equal(ingestRes.data.cards, undefined, 'lightweight ingest response must omit full cards array');
    assert.equal(ingestRes.data.links, undefined, 'lightweight ingest response must omit full links array');
    assert.ok(
      ingestRes.data.ingestResult.createdNuids.length >= 200,
      `Expected >=200 created cards for synthetic 200-500 card ingest, got ${ingestRes.data.ingestResult.createdNuids.length}`,
    );

    // Give final SSE chunks one tick to drain
    await new Promise((r) => setTimeout(r, 60));

    const batches = sse.events.filter((ev) => ev.type === 'graph_batch');
    assert.ok(batches.length >= 5, `Expected multiple incremental graph_batch SSE events (>=5), got ${batches.length}`);

    let prevSeq = 0;
    const streamedCardIds = new Set();
    const streamedLinkKeys = new Set();
    for (const batch of batches) {
      assert.ok(batch.batchSeq > prevSeq, 'batchSeq must strictly increase');
      prevSeq = batch.batchSeq;
      assert.ok(Array.isArray(batch.cards) && batch.cards.length <= 24, `batch.cards exceeded cap 24: ${batch.cards?.length}`);
      assert.ok(Array.isArray(batch.links) && batch.links.length <= 48, `batch.links exceeded cap 48: ${batch.links?.length}`);
      for (const c of batch.cards) streamedCardIds.add(c.id);
      for (const l of batch.links) streamedLinkKeys.add(`${l.source}::${l.target}::${l.relation}`);
    }

    assert.ok(
      streamedCardIds.size >= 200,
      `Expected >=200 streamed cards across SSE batches, got ${streamedCardIds.size}`,
    );
    assert.ok(
      streamedLinkKeys.size >= 50,
      `Expected >=50 streamed links across SSE batches, got ${streamedLinkKeys.size}`,
    );

    // Confirm a pure client-side model can build the graph purely from SSE batches without buildStatePayload
    const model = loadLiveGraphModelInVm();
    const clientGraph = model.createLiveGraphState({ maxVisibleNodes: 150, collapseThreshold: 120 });
    clientGraph.beginLiveJob();
    for (const batch of batches) {
      clientGraph.appendBatch({ cards: batch.cards, links: batch.links });
    }
    const clientProj = clientGraph.getProjection();
    assert.equal(clientProj.totalNodes, streamedCardIds.size);
    assert.equal(clientProj.clusterMode, true);
    assert.ok(clientProj.visibleNodes.length <= 150, `Expected client cap <=150, got ${clientProj.visibleNodes.length}`);
    assert.ok(clientProj.clusters.length >= 1);

    // Verify server-side capped /api/knowledge-map
    const cappedKm = await requestJson(baseUrl, '/api/knowledge-map?scope=vault&maxNodes=60&includeWhispers=false');
    assert.equal(cappedKm.status, 200);
    assert.equal(cappedKm.data.summary.capped, true);
    assert.ok(cappedKm.data.nodes.length <= 60, `Expected <=60 capped nodes, got ${cappedKm.data.nodes.length}`);
    assert.ok(cappedKm.data.summary.totalVaultNodes >= 200);
    assert.ok(Array.isArray(cappedKm.data.swarmClusters) && cappedKm.data.swarmClusters.length >= 1);

    // Verify on-demand expandCluster endpoint returns nodes belonging to the requested cluster
    const targetCluster = cappedKm.data.swarmClusters[0];
    const expandedKm = await requestJson(
      baseUrl,
      `/api/knowledge-map?scope=vault&expandCluster=${encodeURIComponent(targetCluster.id)}&clusterLimit=80&includeWhispers=false`,
    );
    assert.equal(expandedKm.status, 200);
    assert.equal(expandedKm.data.ok, true);
    assert.equal(expandedKm.data.clusterId, targetCluster.id);
    assert.ok(expandedKm.data.nodes.length >= 1 && expandedKm.data.nodes.length <= 80);
    assert.ok(expandedKm.data.nodes.every((n) => n.swarmId === targetCluster.id));

    // Verify uncapped /api/knowledge-map remains backwards-compatible
    const fullKm = await requestJson(baseUrl, '/api/knowledge-map?scope=vault&includeWhispers=false');
    assert.equal(fullKm.status, 200);
    assert.equal(fullKm.data.summary.capped, false);
    assert.ok(fullKm.data.nodes.length >= 200);
  } finally {
    serverMod.requestStopActiveJob('Test cleanup');
    sse?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Task 3.3 Model: preserves existing node coordinates across live appends, scales to 10k nodes with category clustering + click-to-expand, and rolls back aborted jobs', () => {
  const model = loadLiveGraphModelInVm();
  const state = model.createLiveGraphState({ maxVisibleNodes: 320, collapseThreshold: 120 });

  // 1. Incremental append must not move already-placed nodes
  state.appendBatch({
    cards: [
      { id: 'N-1', label: 'Heart', sig: 'CON', category: 'Life & Medicine' },
      { id: 'N-2', label: 'Valve', sig: 'OBJ', category: 'Mechanics & Physics' },
    ],
    links: [{ id: 'E-1', source: 'N-1', target: 'N-2', relation: 'contains' }],
  });
  const pos1Before = { x: state.nodesById.get('N-1').x, y: state.nodesById.get('N-1').y };
  const pos2Before = { x: state.nodesById.get('N-2').x, y: state.nodesById.get('N-2').y };

  state.appendBatch({
    cards: [
      { id: 'N-3', label: 'Aorta', sig: 'LOC', category: 'Life & Medicine' },
      { id: 'N-4', label: 'Turbine', sig: 'DEV', category: 'Mechanics & Physics' },
    ],
    links: [{ id: 'E-2', source: 'N-1', target: 'N-3', relation: 'feeds' }],
  });
  assert.deepEqual({ x: state.nodesById.get('N-1').x, y: state.nodesById.get('N-1').y }, pos1Before);
  assert.deepEqual({ x: state.nodesById.get('N-2').x, y: state.nodesById.get('N-2').y }, pos2Before);

  // 2. 10,000-node stress test: fast clustering by category, bounded visible cap, click-to-expand
  const categories = [
    'Life & Medicine',
    'Mechanics & Physics',
    'Earth & Climate',
    'Mind & Behavior',
    'Society & Institutions',
    'Numbers & Logic',
    'Language & Literature',
    'Culture & History',
  ];
  const startedAt = Date.now();
  for (let offset = 0; offset < 10_000; offset += 250) {
    const cards = [];
    const links = [];
    for (let i = 0; i < 250; i += 1) {
      const idx = offset + i;
      const cat = categories[idx % categories.length];
      const id = `N10K-${idx}`;
      cards.push({ id, label: `Concept ${idx}`, sig: 'CPT', category: cat });
      if (i > 0) {
        links.push({ id: `L10K-${idx}`, source: `N10K-${idx - 1}`, target: id, relation: 'connects' });
      }
    }
    state.appendBatch({ cards, links });
  }
  const proj = state.getProjection();
  const elapsedMs = Date.now() - startedAt;

  assert.ok(elapsedMs < 2000, `Expected 10k append+project in <2000ms, took ${elapsedMs}ms`);
  assert.equal(proj.clusterMode, true);
  assert.equal(proj.totalNodes, 10_004);
  assert.ok(proj.visibleNodes.length <= 320, `Visible nodes must remain capped at 320, got ${proj.visibleNodes.length}`);
  assert.ok(proj.cappedOutCount >= 9_684);
  assert.equal(proj.clusters.length, categories.length);
  const sumMembers = proj.clusters.reduce((acc, c) => acc + c.memberCount, 0);
  assert.equal(sumMembers, 10_004);

  // Expand one cluster on click and confirm its members enter the visible slice while cap holds
  const targetCluster = proj.clusters[0];
  state.expandCluster(targetCluster.id);
  const expandedProj = state.getProjection();
  assert.ok(expandedProj.expandedClusterIds.includes(targetCluster.id));
  assert.ok(expandedProj.visibleNodes.length <= 320);
  const expandedClusterCount = expandedProj.visibleNodes.filter((n) => n.swarmId === targetCluster.id).length;
  assert.ok(expandedClusterCount >= 100, `Expected expanded cluster members prioritized in view, got ${expandedClusterCount}`);

  // 3. Rollback on aborted live job removes only that job's tentative nodes/links
  state.beginLiveJob();
  state.appendBatch({
    cards: [
      { id: 'ABORT-1', label: 'Temp One', sig: 'CPT', category: 'Life & Medicine' },
      { id: 'ABORT-2', label: 'Temp Two', sig: 'CPT', category: 'Life & Medicine' },
    ],
    links: [{ id: 'ABORT-E1', source: 'ABORT-1', target: 'ABORT-2', relation: 'test' }],
  });
  assert.equal(state.nodesById.has('ABORT-1'), true);
  const rb = state.rollbackLiveJob();
  assert.equal(rb.removedNodes, 2);
  assert.equal(rb.removedEdges, 1);
  assert.equal(state.nodesById.has('ABORT-1'), false);
  assert.equal(state.nodesById.has('N-1'), true);
});
