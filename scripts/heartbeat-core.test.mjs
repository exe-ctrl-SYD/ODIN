// Task 3.1: Heartbeat core (session-scoped UnifiedCognitiveCore, incremental journal delta sync, and read-only idle deliberation tick).
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

process.env.ODIN_NO_LISTEN = '1';

import {
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
} from '../packages/core/dist/index.js';

const serverMod = await import('../apps/observatory/server.mjs');
const {
  askOfflineGrounded,
  getHeartbeatSnapshot,
  getSessionCore,
  resetIngestSession,
  runIdleHeartbeatTick,
  server,
} = serverMod;

function requestJson(baseUrl, pathname, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathname, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const startedAt = Date.now();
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
          resolve({ status: res.statusCode, data: parsed, elapsedMs: Date.now() - startedAt });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('3.1 two mutations + ingestJournalChanges matches a full syncFromEngine on a small vault', () => {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CPT-ALPHA-FE-SYD',
      title: 'Alpha',
      sig: 'CPT',
      type: 'CPT',
      tags: ['baseline'],
      content: 'Baseline concept Alpha.',
      fields: { score: '10' },
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CPT-BETA-FE-SYD',
      title: 'Beta',
      sig: 'CPT',
      type: 'CPT',
      tags: ['baseline'],
      content: 'Baseline concept Beta.',
      fields: { status: 'active' },
    },
    mode: 'discovery',
  });

  const coreDelta = createUnifiedCognitiveCore();
  coreDelta.syncFromEngine(engine, 'default');
  const world = engine.store.getWorld('default');
  const beforeCursor = world.changes.length;

  // Mutation 1: create card with TBD field, numeric scalar, and tags
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-PHY-GAMMA-FE-SYD',
      title: 'Gamma',
      sig: 'PHY',
      type: 'PHY',
      tags: ['science', 'temp'],
      content: 'Observed anatomical node Gamma.',
      fields: { mass: '12', mechanism: '[TBD]' },
    },
    mode: 'discovery',
  });

  // Mutation 2: update card (modify scalar, swap tags, update boundary) + add link
  engine.commands.card.update({
    actor: 'creator:odin',
    nuid: 'ODIN-PHY-GAMMA-FE-SYD',
    patch: {
      tags: ['science', 'verified'],
      fields: { mass: '18', role: 'conduit' },
    },
    replaceFields: false,
    mode: 'discovery',
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-alpha-gamma',
      sourceNuid: 'ODIN-CPT-ALPHA-FE-SYD',
      targetNuid: 'ODIN-PHY-GAMMA-FE-SYD',
      relationshipType: 'connects_to',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
    },
    mode: 'discovery',
  });

  const delta = world.changes.slice(beforeCursor);
  assert.ok(delta.length >= 2);
  const deltaRes = coreDelta.ingestJournalChanges(delta);
  assert.ok(deltaRes.dirtySlotCount > 0, `Expected non-zero dirty slots, got ${deltaRes.dirtySlotCount}`);

  const coreFull = createUnifiedCognitiveCore();
  coreFull.syncFromEngine(engine, 'default');

  for (const nuid of ['ODIN-CPT-ALPHA-FE-SYD', 'ODIN-CPT-BETA-FE-SYD', 'ODIN-PHY-GAMMA-FE-SYD']) {
    const dEid = coreDelta.symbols.getEntityId(nuid);
    const fEid = coreFull.symbols.getEntityId(nuid);
    assert.ok(dEid >= 0 && fEid >= 0, `Missing entity ${nuid}`);
    const dState = coreDelta.arena.toFactStateForEntity(dEid);
    const fState = coreFull.arena.toFactStateForEntity(fEid);
    assert.deepEqual(dState, fState, `Fact state mismatch for ${nuid}`);
    if (nuid === 'ODIN-PHY-GAMMA-FE-SYD') {
      assert.equal(dState['tag:temp'], undefined, 'Removed tag should be unset in incremental arena');
      assert.equal(dState['tag:verified'], true, 'Added tag should be present in incremental arena');
      assert.equal(dState.mechanism, '[TBD]');
      assert.equal(dState.mass, '18');
      assert.equal(dState.role, 'conduit');
    }
  }
  assert.equal(coreDelta.topology.edgeCount, coreFull.topology.edgeCount);
});

test('3.1 Observatory preserves session core identity, uses delta sync, and ticks stepCognitiveCycle read-only while keeping /api/health < 1s', async () => {
  resetIngestSession();
  const coreBefore = getSessionCore();
  assert.ok(coreBefore);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Request 1: create card via API -> session core identity stays identical and delta sync fires with non-zero dirty slots
    const createRes = await requestJson(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        title: 'Valves',
        sig: 'PHY',
        content: 'Cardiac valves regulate one-way blood flow.',
        fields: { location: 'heart' },
      },
    });
    assert.equal(createRes.status, 200);
    assert.equal(getSessionCore(), coreBefore, 'Session core instance must be reused after card create');
    const createdNuid = createRes.data.result?.card?.nuid ?? createRes.data.result?.nuid;
    assert.ok(createdNuid);

    const hbAfterCreate = getHeartbeatSnapshot();
    assert.equal(hbAfterCreate.lastSyncMode, 'delta');
    assert.ok(hbAfterCreate.lastDirtySlotCount > 0, `Expected non-zero dirtySlotCount, got ${hbAfterCreate.lastDirtySlotCount}`);

    // Request 2 & 3: cognitive node projection and offline grounded chat preserve the same core instance
    const nodeRes = await requestJson(baseUrl, `/api/core/cognitive-node?nuid=${encodeURIComponent(createdNuid)}`);
    assert.equal(nodeRes.status, 200);
    assert.equal(getSessionCore(), coreBefore, 'Session core instance must be reused on /api/core/cognitive-node');

    const chatRes = await requestJson(baseUrl, '/api/chat', {
      method: 'POST',
      body: { message: 'Valves', useLoopbackModel: false, backendMode: 'odin-direct' },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(getSessionCore(), coreBefore, 'Session core instance must be reused on /api/chat');

    askOfflineGrounded('Valves');
    assert.equal(getSessionCore(), coreBefore, 'Session core instance must be reused on askOfflineGrounded');

    // Idle read-only stepCognitiveCycle helper runs without mutating canon
    const beforeState = await requestJson(baseUrl, '/api/state');
    assert.equal(beforeState.status, 200);
    const hashBefore = beforeState.data.canonicalHash;
    const totalCardsBefore = beforeState.data.totalCards;
    const tickBefore = beforeState.data.tick;

    const tickRes = runIdleHeartbeatTick({ trigger: 'test-idle' });
    assert.equal(tickRes.ran, true);
    assert.equal(tickRes.cycleResult.readOnly, true);
    assert.equal(tickRes.cycleResult.mctsResult, null);
    assert.equal(tickRes.heartbeat.tickCount, 1);
    assert.equal(tickRes.heartbeat.lastTrigger, 'test-idle');

    const afterState = await requestJson(baseUrl, '/api/state');
    assert.equal(afterState.status, 200);
    assert.equal(afterState.data.canonicalHash, hashBefore, 'Read-only idle heartbeat must not mutate canon');
    assert.equal(afterState.data.totalCards, totalCardsBefore);
    assert.equal(afterState.data.tick, tickBefore);
    assert.equal(afterState.data.systemHealth.heartbeat.tickCount, 1);

    // Health and status endpoints stay < 1000 ms and surface heartbeat telemetry
    const [hbRoute, healthRoute, statusRoute] = await Promise.all([
      requestJson(baseUrl, '/api/core/heartbeat'),
      requestJson(baseUrl, '/api/health'),
      requestJson(baseUrl, '/api/progress/status'),
    ]);
    assert.equal(hbRoute.status, 200);
    assert.equal(hbRoute.data.heartbeat.tickCount, 1);
    assert.equal(healthRoute.status, 200);
    assert.ok(healthRoute.elapsedMs < 1000, `/api/health took ${healthRoute.elapsedMs}ms (>= 1000ms)`);
    assert.equal(healthRoute.data.heartbeat.tickCount, 1);
    assert.equal(statusRoute.status, 200);
    assert.ok(statusRoute.elapsedMs < 1000, `/api/progress/status took ${statusRoute.elapsedMs}ms (>= 1000ms)`);

    // Active job suppresses idle heartbeat tick
    const bigText = Array.from(
      { length: 70 },
      (_, i) => `Researcher_${i} tested Membrane_${i} at Laboratory_${i} during protocol ${i}. `.repeat(12),
    ).join('\n\n');
    const ingestPromise = requestJson(baseUrl, '/api/ingest', {
      method: 'POST',
      body: { rawText: bigText, sourceDoc: 'heartbeat-busy-check.txt' },
    });
    for (let i = 0; i < 40; i += 1) {
      const snap = await requestJson(baseUrl, '/api/progress/status');
      if (snap.data?.job?.active) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    const busyStatus = await requestJson(baseUrl, '/api/progress/status');
    assert.ok(busyStatus.elapsedMs < 1000);
    if (busyStatus.data?.job?.active) {
      const skipRes = runIdleHeartbeatTick({ trigger: 'during-job' });
      assert.equal(skipRes.ran, false);
      assert.equal(skipRes.reason, 'job_active');
      await requestJson(baseUrl, '/api/jobs/stop', { method: 'POST', body: {} });
    }
    await ingestPromise;

    // Session reset allocates a fresh core
    resetIngestSession();
    assert.notEqual(getSessionCore(), coreBefore, 'resetIngestSession must allocate a fresh core for the new session');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
