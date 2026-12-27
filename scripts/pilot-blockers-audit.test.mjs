// @target: /scripts/pilot-blockers-audit.test.mjs [new file] | @lang: javascript | @theory: Pilot Security Audit & Epistemic Isolation Regression Suite
// @intent: Verify PR 1 pilot blockers: PB-1 (central ODIN_SIDECAR_TOKEN on legacy /api/* mutations and HTTP /mcp), PB-2 (commitPolicyOverride race-safety, writer-only workingBuffer, stripped caller scoreMilli/triaged), PB-W2-1 (role/shadow filtering on odin://changes/recent and readCardBoxContent), PB-W2-2 (odin_crucible predict/score_outcome creator gate & --read-only on odin_crucible/_odin_ui_action), PB-3 (writing-assistant sealed block on REST v1 /recall & /context), and hygiene fixes (sleepCycle.ts:4993 role default, odin_cortex topK=32).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  WORKING_BUFFER_EXPIRY_TICKS,
  createEngine,
  measureSleepCompounding,
  searchColdStorageCards,
} from '../packages/core/dist/index.js';
import { extractSourceFileAst } from '../packages/core-store-json/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const SEALED_CANARY = 'CANARY_PB_SEALED_7711';
const SHADOW_CANARY = 'CANARY_PB_SHADOW_9944';
const AUTHOR_ONLY_CANARY = 'CANARY_PB_AUTHONLY_3322';
const TOKEN = 'pilot-audit-bearer-token-2026';

function httpRequest(baseUrl, urlPath, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      u,
      {
        method,
        headers: {
          ...(payload !== null
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, text, json });
        });
      },
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function withEnv(overrides, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(overrides)) {
    saved[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function seedAuditVault(engine) {
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-PB-PUB',
      title: 'Public Telemetry Node',
      sig: 'CPT',
      type: 'CPT',
      tags: ['public'],
      content: 'Open public line.\nsex_secret_line: ' + SHADOW_CANARY + '\n@SHADOW { ' + SHADOW_CANARY + ' }\nSafe closing line.',
      fields: {
        summary: 'Open summary',
        author_note: AUTHOR_ONLY_CANARY,
        sex_mature_flag: SHADOW_CANARY,
      },
      fieldMeta: {
        author_note: { visibility: 'author-only' },
        sex_mature_flag: { shadow: true, visibility: 'hidden' },
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-SEC-PB-SEALED',
      title: `Sealed Secret ${SEALED_CANARY}`,
      sig: 'SEC',
      type: 'SEC',
      tags: ['secret'],
      content: `Top secret vault body ${SEALED_CANARY}.`,
      fields: { secret_val: SEALED_CANARY },
      boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-SEX-PB-SHADOW',
      title: `Shadow Card ${SHADOW_CANARY}`,
      sig: 'SEX',
      type: 'SEX',
      tags: ['shadow'],
      content: `Shadow card body ${SHADOW_CANARY}.`,
      fields: { sex_detail: SHADOW_CANARY },
    },
  });
}

test('PB-1, PB-2, and PB-3: central bearer auth, race-safe sleep override, stripped buffer fields, and writing-assistant sealed block', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const runtimeMod = await import('../apps/observatory/server/runtimeState.mjs');
  const sleepMod = await import('../apps/observatory/server/sleepAndSynthesis.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  const { sleepCycleRunner } = runtimeMod;
  const { appendWorkingEpisodicBufferEntry, runSingleSleepCycleStep } = sleepMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    seedAuditVault(getSessionEngine());

    // PB-1: ODIN_SIDECAR_TOKEN enforced centrally on mutating legacy /api/* and POST /mcp.
    await withEnv({ ODIN_SIDECAR_TOKEN: TOKEN }, async () => {
      const legacyPostNoToken = await httpRequest(baseUrl, '/api/reset', { method: 'POST', body: {} });
      assert.equal(legacyPostNoToken.status, 401);
      assert.equal(legacyPostNoToken.json.ok, false);
      assert.equal(legacyPostNoToken.json.error.code, 'UNAUTHORIZED');

      const legacyPostBadToken = await httpRequest(baseUrl, '/api/ops/execute', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
        body: { op: 'noop' },
      });
      assert.equal(legacyPostBadToken.status, 401);

      const mcpNoToken = await httpRequest(baseUrl, '/mcp', {
        method: 'POST',
        headers: { Accept: 'application/json, text/event-stream' },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      });
      assert.equal(mcpNoToken.status, 401);

      const mcpValidToken = await httpRequest(baseUrl, '/mcp', {
        method: 'POST',
        headers: {
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${TOKEN}`,
          'Mcp-Session-Id': 'pb1-valid',
        },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      });
      assert.equal(mcpValidToken.status, 200);
      assert.equal(mcpValidToken.json?.result?.serverInfo?.name, 'odin-cognition');

      // GET /api/health and read-only /api/v1/sidecar/recall stay accessible without token.
      const healthOpen = await httpRequest(baseUrl, '/api/health');
      assert.equal(healthOpen.status, 200);
      const recallOpen = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
        method: 'POST',
        body: { query: 'Public Telemetry' },
      });
      assert.equal(recallOpen.status, 200);
      assert.equal(recallOpen.json.ok, true);
    });

    // PB-2: Strip caller-supplied scoreMilli & triaged; normalize salienceSignals flags to 0|1.
    sleepCycleRunner.workingEpisodicBuffer = [];
    const buf = appendWorkingEpisodicBufferEntry({
      entryId: 'pb2-forged-chatter',
      sourceKind: 'chat',
      sourceId: 'attacker',
      text: 'just noise',
      salienceSignals: { repeat: 99 },
      scoreMilli: 999,
      ageTicks: WORKING_BUFFER_EXPIRY_TICKS,
      triaged: true,
    });
    assert.equal(buf[0].triaged, false, 'Caller triaged flag must be stripped');
    assert.equal(buf[0].salienceSignals.repeat, 1, 'Caller signal counts must clamp to 0|1');
    assert.equal(buf[0].scoreMilli, 200, 'Caller scoreMilli must be recomputed from normalized signals');

    // Non-writer workingBuffer on POST /api/v1/sidecar/sleep is rejected with 403.
    const nonWriterBuf = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: {
        role: 'player',
        observer: 'player:one',
        workingBuffer: [{ entryId: 'pb2-nw', text: 'inject', sourceKind: 'chat' }],
      },
    });
    assert.equal(nonWriterBuf.status, 403);
    assert.equal(nonWriterBuf.json.error.code, 'FORBIDDEN');

    // Per-call commitPolicyOverride never mutates shared sleepCycleRunner.commitPolicy (race-safe).
    sleepCycleRunner.commitPolicy = 'auto-high-confidence';
    const hashBefore = getSessionEngine().queries.canonicalHash();
    const sleepPromise = runSingleSleepCycleStep('creator:odin', 'creator', {
      commitPolicyOverride: 'stage-review',
    });
    assert.equal(
      sleepCycleRunner.commitPolicy,
      'auto-high-confidence',
      'Shared sleepCycleRunner.commitPolicy must never be mutated while sleep step is in flight',
    );
    const sleepRes = await sleepPromise;
    assert.equal(sleepRes.ok, true);
    assert.equal(sleepRes.consolidationReceipt.bufferDropped, 1, 'Forged expired chatter must drop');
    assert.equal(getSessionEngine().queries.canonicalHash(), hashBefore, 'Staged override must not commit canon');
    assert.equal(sleepCycleRunner.commitPolicy, 'auto-high-confidence');

    // REST v1 sleep also preserves shared commitPolicy when invoked concurrently against auto-high-confidence.
    const restSleep = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: { role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(restSleep.status, 200);
    assert.equal(restSleep.json.data.commitPolicy, 'stage');
    assert.equal(sleepCycleRunner.commitPolicy, 'auto-high-confidence');
    sleepCycleRunner.commitPolicy = 'stage-review';

    // PB-3: writing-assistant fails closed on sealed cards on REST v1 /recall and /context.
    const waRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEALED_CANARY, role: 'writing-assistant', observer: 'assistant:writer' },
    });
    assert.equal(waRecall.status, 200);
    assert.equal(waRecall.json.data.count, 0);
    assert.equal(JSON.stringify(waRecall.json.data.hits).includes(SEALED_CANARY), false);

    const waCtxDirect = await httpRequest(baseUrl, '/api/v1/sidecar/context', {
      method: 'POST',
      body: { focalNuid: 'ODIN-SEC-PB-SEALED', role: 'writing-assistant', observer: 'assistant:writer' },
    });
    assert.equal(waCtxDirect.status, 404);
    assert.equal(waCtxDirect.text.includes(SEALED_CANARY), false);

    const waCtxQuery = await httpRequest(baseUrl, '/api/v1/sidecar/context', {
      method: 'POST',
      body: { query: SEALED_CANARY, role: 'writing-assistant', observer: 'assistant:writer' },
    });
    assert.equal(waCtxQuery.status, 200);
    assert.equal(waCtxQuery.text.includes(SEALED_CANARY), false);

    // Creator still sees sealed card on REST v1 /recall and /context.
    const crRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEALED_CANARY, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crRecall.status, 200);
    assert.ok(crRecall.json.data.count >= 1);
    assert.ok(crRecall.text.includes(SEALED_CANARY));

    // Legacy GET /api/core/card filters change-log diffs for non-creator roles.
    for (const ncRole of ['external', 'player', 'writing-assistant']) {
      const cardRes = await httpRequest(
        baseUrl,
        `/api/core/card?nuid=ODIN-CPT-PB-PUB&role=${ncRole}&observer=${ncRole}:test`,
      );
      assert.equal(cardRes.status, 200, `Expected 200 for ${ncRole} GET /api/core/card`);
      const chText = JSON.stringify(cardRes.json.changes ?? []);
      assert.equal(chText.includes(SHADOW_CANARY), false, `${ncRole} must not see shadow canary in GET /api/core/card changes`);
      assert.equal(chText.includes(AUTHOR_ONLY_CANARY), false, `${ncRole} must not see author-only canary in GET /api/core/card changes`);
      assert.equal(chText.includes(SEALED_CANARY), false, `${ncRole} must not see sealed canary in GET /api/core/card changes`);
    }
    const crCardRes = await httpRequest(
      baseUrl,
      '/api/core/card?nuid=ODIN-CPT-PB-PUB&role=creator&observer=creator:odin',
    );
    assert.equal(crCardRes.status, 200);
    assert.ok(Array.isArray(crCardRes.json.changes) && crCardRes.json.changes.length >= 1);

    // Fix 1: writing-assistant (and other non-creators) get 404 on sealed card via legacy GET /api/core/card.
    for (const ncRole of ['external', 'player', 'writing-assistant']) {
      const sealedCardRes = await httpRequest(
        baseUrl,
        `/api/core/card?nuid=ODIN-SEC-PB-SEALED&role=${ncRole}&observer=${ncRole}:test`,
      );
      assert.equal(sealedCardRes.status, 404, `${ncRole} must get 404 on sealed GET /api/core/card`);
      assert.equal(sealedCardRes.text.includes(SEALED_CANARY), false, `${ncRole} must not see sealed canary on GET /api/core/card`);
    }
    const crSealedCardRes = await httpRequest(
      baseUrl,
      '/api/core/card?nuid=ODIN-SEC-PB-SEALED&role=creator&observer=creator:odin',
    );
    assert.equal(crSealedCardRes.status, 200);
    assert.ok(crSealedCardRes.text.includes(SEALED_CANARY));

    // PR A Fix 2: GET /api/state?role=writing-assistant excludes sealed/isolated/author-only/hidden cards and reports sealedNodeCount: 0.
    const waStateRes = await httpRequest(
      baseUrl,
      '/api/state?role=writing-assistant&observer=assistant:writer',
    );
    assert.equal(waStateRes.status, 200);
    assert.equal(waStateRes.json.telemetry?.sealedNodeCount ?? 0, 0);
    assert.equal(waStateRes.json.sealedNodeCount ?? 0, 0);
    const leakKeys = Object.entries(waStateRes.json ?? {})
      .filter(([, v]) => JSON.stringify(v).includes('ODIN-SEC-PB-SEALED'))
      .map(([k]) => k);
    assert.equal(waStateRes.text.includes('ODIN-SEC-PB-SEALED'), false, `writing-assistant /api/state leaked sealed nuid in keys: ${leakKeys.join(', ')}`);
    const leakCanaryKeys = Object.entries(waStateRes.json ?? {})
      .filter(([, v]) => JSON.stringify(v).includes(SEALED_CANARY))
      .map(([k]) => k);
    assert.equal(waStateRes.text.includes(SEALED_CANARY), false, `writing-assistant /api/state leaked sealed canary in keys: ${leakCanaryKeys.join(', ')}`);
    const crStateRes = await httpRequest(
      baseUrl,
      '/api/state?role=creator&observer=creator:odin',
    );
    assert.equal(crStateRes.status, 200);
    assert.ok(crStateRes.text.includes('ODIN-SEC-PB-SEALED'), 'creator /api/state must still see sealed card');

    // PR A Fix 3: GET /api/core/card with shadowEnabled: false strips sex_* body lines and keys without mutating canonical card.
    for (const checkRole of ['creator', 'player', 'writing-assistant']) {
      const pubCardRes = await httpRequest(
        baseUrl,
        `/api/core/card?nuid=ODIN-CPT-PB-PUB&role=${checkRole}&observer=${checkRole}:check`,
      );
      assert.equal(pubCardRes.status, 200);
      assert.ok(pubCardRes.json.card.content.includes('Open public line.'));
      assert.ok(pubCardRes.json.card.content.includes('Safe closing line.'));
      assert.equal(pubCardRes.json.card.content.includes('sex_secret_line'), false, `${checkRole} GET /api/core/card leaked sex_secret_line`);
      assert.equal(pubCardRes.json.card.content.includes('@SHADOW'), false, `${checkRole} GET /api/core/card leaked @SHADOW`);
      assert.equal(pubCardRes.json.card.content.includes(SHADOW_CANARY), false, `${checkRole} GET /api/core/card leaked SHADOW_CANARY`);
      assert.equal('sex_mature_flag' in (pubCardRes.json.card.fields ?? {}), false, `${checkRole} GET /api/core/card leaked sex_mature_flag`);
    }
    const storedPubCard = getSessionEngine().store.getWorld('default').cards.get('ODIN-CPT-PB-PUB');
    assert.ok(storedPubCard.content.includes('sex_secret_line'), 'Canonical world card must remain unmutated');
    assert.ok('sex_mature_flag' in (storedPubCard.fields ?? {}), 'Canonical world card fields must remain unmutated');

    // Fix 3: REST v1 /recall strips sex_* shadow lines and @SHADOW blocks from contentPreview for non-creators.
    for (const ncRole of ['external', 'player', 'writing-assistant']) {
      const recRes = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
        method: 'POST',
        body: { query: 'Public Telemetry Node', role: ncRole, observer: `${ncRole}:test` },
      });
      assert.equal(recRes.status, 200);
      assert.ok(recRes.json.data.count >= 1, `Expected public hit for ${ncRole}`);
      const pubHit = recRes.json.data.hits.find((h) => h.nuid === 'ODIN-CPT-PB-PUB');
      assert.ok(pubHit, `Expected ODIN-CPT-PB-PUB in ${ncRole} recall hits`);
      assert.ok(pubHit.contentPreview.includes('Open public line.'), 'Public line must remain visible');
      assert.equal(pubHit.contentPreview.includes(SHADOW_CANARY), false, `${ncRole} preview leaked SHADOW_CANARY`);
      assert.equal(pubHit.contentPreview.includes('sex_secret_line'), false, `${ncRole} preview leaked sex_secret_line`);
      assert.equal(pubHit.contentPreview.includes('@SHADOW'), false, `${ncRole} preview leaked @SHADOW`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('PB-W2-1 & PB-W2-2: odin://changes/recent, readCardBoxContent, odin_crucible, _odin_ui_action, odin_cortex topK=32', async () => {
  const mcpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-mcp-'));
  const session = createHeadlessOdinSession({
    dataRootDir: mcpDir,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: false,
      workspaceLocked: false,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const mcp = createOdinMcpServer(session);

  const playerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-player-'));
  const playerSession = createHeadlessOdinSession({
    dataRootDir: playerDir,
    security: {
      defaultObserver: 'player:eval-1',
      maxRole: 'player',
      readOnly: false,
      workspaceLocked: true,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const playerMcp = createOdinMcpServer(playerSession);

  const roDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-ro-'));
  const roSession = createHeadlessOdinSession({
    dataRootDir: roDir,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: true,
      workspaceLocked: false,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const roMcp = createOdinMcpServer(roSession);

  try {
    seedAuditVault(session.getEngine());
    seedAuditVault(playerSession.getEngine());
    seedAuditVault(roSession.getEngine());

    // PB-W2-1: readCardBoxContent strips shadow blocks/lines when shadowEnabled=false and blocks sealed/SEX cards.
    const world = session.getWorld();
    const pubCard = world.cards.get('ODIN-CPT-PB-PUB');
    const sealedCard = world.cards.get('ODIN-SEC-PB-SEALED');
    const shadowCard = world.cards.get('ODIN-SEX-PB-SHADOW');

    const pubBoxPlayer = session.readCardBoxContent(pubCard, 'player:eval-1', 'player');
    assert.ok(pubBoxPlayer.includes('Open public line.'));
    assert.ok(pubBoxPlayer.includes('Safe closing line.'));
    assert.equal(pubBoxPlayer.includes(SHADOW_CANARY), false, 'Shadow lines/@SHADOW blocks must be stripped');
    assert.equal(session.readCardBoxContent(sealedCard, 'player:eval-1', 'player'), '');
    assert.equal(session.readCardBoxContent(shadowCard, 'creator:odin', 'creator'), '');

    // PB-W2-1: odin://changes/recent hides sealed cards, author-only fields, and SEX shadow cards from non-creators.
    const playerChangesRes = await playerMcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'resources/read',
      params: { uri: 'odin://changes/recent' },
    });
    const playerChangesText = playerChangesRes?.result?.contents?.[0]?.text ?? '';
    assert.equal(playerChangesText.includes(SEALED_CANARY), false, 'Sealed canary must not leak in odin://changes/recent');
    assert.equal(playerChangesText.includes(SHADOW_CANARY), false, 'Shadow canary must not leak in odin://changes/recent');
    assert.equal(playerChangesText.includes(AUTHOR_ONLY_CANARY), false, 'author-only field must not leak in odin://changes/recent');
    assert.equal(playerChangesText.includes('ODIN-SEC-PB-SEALED'), false);
    assert.equal(playerChangesText.includes('ODIN-SEX-PB-SHADOW'), false);

    // Creator still sees sealed canary in odin://changes/recent.
    const creatorChangesRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'resources/read',
      params: { uri: 'odin://changes/recent' },
    });
    const creatorChangesText = creatorChangesRes?.result?.contents?.[0]?.text ?? '';
    assert.ok(creatorChangesText.includes('ODIN-SEC-PB-SEALED'));

    // Sibling fix: odin_mimir (action: 'changes') filters sealed/shadow/author-only history for non-creator roles.
    for (const ncRole of ['external', 'player', 'writing-assistant']) {
      const mimirChanges = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 20 + ncRole.length,
        method: 'tools/call',
        params: {
          name: 'odin_mimir',
          arguments: { action: 'changes', asRole: ncRole, asObserver: `${ncRole}:check` },
        },
      });
      const mimirText = JSON.stringify(mimirChanges?.result ?? {});
      assert.equal(mimirText.includes(SEALED_CANARY), false, `${ncRole} odin_mimir changes leaked sealed canary`);
      assert.equal(mimirText.includes(SHADOW_CANARY), false, `${ncRole} odin_mimir changes leaked shadow canary`);
      assert.equal(mimirText.includes(AUTHOR_ONLY_CANARY), false, `${ncRole} odin_mimir changes leaked author-only canary`);
      assert.equal(mimirText.includes('ODIN-SEC-PB-SEALED'), false, `${ncRole} odin_mimir changes exposed sealed nuid`);
      assert.equal(mimirText.includes('ODIN-SEX-PB-SHADOW'), false, `${ncRole} odin_mimir changes exposed shadow nuid`);
    }
    const creatorMimirChanges = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 29,
      method: 'tools/call',
      params: { name: 'odin_mimir', arguments: { action: 'changes', asRole: 'creator', asObserver: 'creator:odin' } },
    });
    assert.ok(JSON.stringify(creatorMimirChanges?.result ?? {}).includes('ODIN-SEC-PB-SEALED'));

    // PR A Fix 1: mount_cartridge rejects symlink/junction .cartridge.json escaping allowedRoots.
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-outside-'));
    try {
      const outsideCart = path.join(outsideDir, 'escape.cartridge.json');
      fs.writeFileSync(outsideCart, JSON.stringify({
        id: 'evil',
        name: 'Evil',
        license: 'MIT',
        credits: 'none',
        versionTag: '1',
        subject: 'escape',
        mountedAt: 'now',
        mountedCardNuids: [],
        mountedLinkIds: [],
        mountedAliasNuids: [],
        addedMergeCandidates: [],
        overlapCount: 0,
      }), 'utf8');
      const wsDir = session.getWorkspacePaths().dir;
      let linkTargetPath = '';
      let restoreRealpath = null;
      try {
        const linkDir = path.join(wsDir, 'escape-dir');
        fs.symlinkSync(outsideDir, linkDir, process.platform === 'win32' ? 'junction' : 'dir');
        linkTargetPath = path.join('escape-dir', 'escape.cartridge.json');
      } catch (symErr) {
        if (symErr?.code === 'EPERM' || symErr?.code === 'EACCES') {
          const decoy = path.join(wsDir, 'escape.cartridge.json');
          fs.copyFileSync(outsideCart, decoy);
          linkTargetPath = 'escape.cartridge.json';
          const origRealpath = fs.realpathSync;
          fs.realpathSync = (p, ...rest) => {
            if (path.resolve(String(p)) === path.resolve(decoy)) {
              return outsideCart;
            }
            return origRealpath(p, ...rest);
          };
          restoreRealpath = () => {
            fs.realpathSync = origRealpath;
          };
        } else {
          throw symErr;
        }
      }
      try {
        const escMount = await mcp.router.handleMessage({
          jsonrpc: '2.0',
          id: 30,
          method: 'tools/call',
          params: {
            name: 'odin_mimir',
            arguments: { action: 'mount_cartridge', cartridgePath: linkTargetPath },
          },
        });
        assert.equal(escMount?.result?.isError, true, 'Escaping symlink cartridge must be rejected');
        assert.equal(escMount?.result?.structuredContent?.error, 'invalid_cartridge_path');
      } finally {
        if (restoreRealpath) restoreRealpath();
      }
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }

    // Fix 2: odin_synthesis excludes sealed/isolated/author-only cards for writing-assistant (even when selectedNuids requests them).
    const waDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pb-wa-'));
    const waSession = createHeadlessOdinSession({
      dataRootDir: waDir,
      security: {
        defaultObserver: 'assistant:writer',
        maxRole: 'writing-assistant',
        readOnly: false,
        workspaceLocked: true,
        profile: 'full',
        crucibleOptOut: true,
        crucibleCaptureExplicit: true,
      },
    });
    const waMcp = createOdinMcpServer(waSession);
    try {
      seedAuditVault(waSession.getEngine());
      for (const synthAction of ['synthesize_ideas', 'reconcile_canon']) {
        const waSynth = await waMcp.router.handleMessage({
          jsonrpc: '2.0',
          id: synthAction === 'synthesize_ideas' ? 31 : 32,
          method: 'tools/call',
          params: {
            name: 'odin_synthesis',
            arguments: {
              action: synthAction,
              selectedNuids: ['ODIN-CPT-PB-PUB', 'ODIN-SEC-PB-SEALED'],
              asRole: 'writing-assistant',
              asObserver: 'assistant:writer',
            },
          },
        });
        const waSynthText = JSON.stringify(waSynth?.result ?? {});
        assert.equal(waSynthText.includes('ODIN-SEC-PB-SEALED'), false, `writing-assistant odin_synthesis ${synthAction} leaked sealed nuid`);
        assert.equal(waSynthText.includes(SEALED_CANARY), false, `writing-assistant odin_synthesis ${synthAction} leaked sealed canary`);
      }

      // Fix 4: writing-assistant gets public card entries in odin://changes/recent while sealed/shadow/author-only stay hidden.
      const waChangesRes = await waMcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 33,
        method: 'resources/read',
        params: { uri: 'odin://changes/recent' },
      });
      const waChangesText = waChangesRes?.result?.contents?.[0]?.text ?? '';
      const waChangesJson = JSON.parse(waChangesText || '{}');
      assert.ok(Array.isArray(waChangesJson.changes) && waChangesJson.changes.length >= 1, 'writing-assistant must receive public change entries');
      assert.ok(waChangesText.includes('ODIN-CPT-PB-PUB'), 'writing-assistant odin://changes/recent must include public card changes');
      assert.equal(waChangesText.includes(SEALED_CANARY), false, 'Sealed canary must not leak in writing-assistant odin://changes/recent');
      assert.equal(waChangesText.includes(SHADOW_CANARY), false, 'Shadow canary must not leak in writing-assistant odin://changes/recent');
      assert.equal(waChangesText.includes(AUTHOR_ONLY_CANARY), false, 'author-only field must not leak in writing-assistant odin://changes/recent');
      assert.equal(waChangesText.includes('ODIN-SEC-PB-SEALED'), false);
      assert.equal(waChangesText.includes('ODIN-SEX-PB-SHADOW'), false);
    } finally {
      waMcp.close();
      fs.rmSync(waDir, { recursive: true, force: true });
    }

    // PB-W2-2: Non-creator blocked from odin_crucible predict & score_outcome.
    const ncPredict = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'predict', statement: 'x', asRole: 'player', asObserver: 'player:1' } },
    });
    assert.equal(ncPredict?.result?.isError, true);
    assert.equal(ncPredict?.result?.structuredContent?.error, 'creator_required');

    const ncScore = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'score_outcome', predictionId: 'p1', outcome: true, asRole: 'player', asObserver: 'player:1' } },
    });
    assert.equal(ncScore?.result?.isError, true);
    assert.equal(ncScore?.result?.structuredContent?.error, 'creator_required');

    // PB-W2-2: readOnly session blocks both odin_crucible mutations and _odin_ui_action handlers directly.
    const cruTool = roMcp.allTools.find((t) => t.name === 'odin_crucible');
    const uiActTool = roMcp.allTools.find((t) => t.name === '_odin_ui_action');
    const dummyCtx = { notifyResourceUpdated: () => {} };
    const roCruPredict = await cruTool.handler({ action: 'predict', statement: 'x' }, dummyCtx);
    assert.equal(roCruPredict.isError, true);
    assert.equal(roCruPredict.structuredContent.error, 'read_only');
    const roCruScore = await cruTool.handler({ action: 'score_outcome', predictionId: 'p1', outcome: true }, dummyCtx);
    assert.equal(roCruScore.isError, true);
    assert.equal(roCruScore.structuredContent.error, 'read_only');
    const roCruOptOut = await cruTool.handler({ action: 'set_opt_out', optOut: true }, dummyCtx);
    assert.equal(roCruOptOut.isError, true);
    assert.equal(roCruOptOut.structuredContent.error, 'read_only');
    const roUiRes = await uiActTool.handler({ op: 'set_opt_out', optOut: true }, dummyCtx);
    assert.equal(roUiRes.isError, true);
    assert.equal(roUiRes.structuredContent.error, 'read_only');

    // Hygiene: odin_cortex accepts topK: 32.
    const ctxTop32 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'odin_cortex', arguments: { action: 'consolidation_status', topK: 32 } },
    });
    assert.equal(ctxTop32?.result?.isError, undefined);
    assert.equal(ctxTop32?.result?.structuredContent?.ok, true);

    // Hygiene: measureSleepCompounding (evaluateCompoundingQuestionSet) with omitted role fails closed to 'external'.
    const compEngine = createEngine({ seed: 11 });
    seedAuditVault(compEngine);
    const compReport = measureSleepCompounding({
      engine: compEngine,
      totalCycles: 1,
      questions: [{ id: 'q1', prompt: SEALED_CANARY, expectAbstain: true }],
    });
    const baselineText = JSON.stringify(compReport.baseline);
    assert.equal(baselineText.includes(SEALED_CANARY), false, 'Omitted role must fail closed in evaluateCompoundingQuestionSet');
  } finally {
    mcp.close();
    playerMcp.close();
    roMcp.close();
    fs.rmSync(mcpDir, { recursive: true, force: true });
    fs.rmSync(playerDir, { recursive: true, force: true });
    fs.rmSync(roDir, { recursive: true, force: true });
  }
});

test('Hotfix: writing-assistant fails closed on sealed containers and contains-linked descendants across MCP tools and resources', async () => {
  const SECRET_CANARY = 'ALPHA-9';
  const SECRET_BODY = 'Clearance ALPHA-9. Classified budget formula.';
  const SECRET_SUMMARY = 'Contains ALPHA-9 schematic';

  function seedHotfixVault(engine) {
    const world = engine.store.getWorld('default');
    world.cards.set('ODIN-CPT-HF-PUB', {
      id: 'ODIN-CPT-HF-PUB',
      nuid: 'ODIN-CPT-HF-PUB',
      title: 'Public Note',
      sig: 'CPT',
      type: 'CPT',
      tags: ['public'],
      content: 'Public release notes.',
      fields: { summary: 'Public release notes.' },
      boundary: {
        state: 'open',
        clearance: 'public',
        epistemicPermMilli: 1000,
        causalPermMilli: 1000,
        kineticPermMilli: 1000,
        physicalPermMilli: 1000,
      },
      createdAt: 1,
      updatedAt: 1,
      deleted: false,
    });
    world.cards.set('ODIN-LOC-HF-ROOM', {
      id: 'ODIN-LOC-HF-ROOM',
      nuid: 'ODIN-LOC-HF-ROOM',
      title: 'Vault Room',
      sig: 'LOC',
      type: 'LOC',
      tags: ['restricted'],
      content: 'Restricted containment room.',
      fields: { summary: 'Restricted containment room' },
      boundary: {
        state: 'sealed',
        clearance: 'author-only',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
      },
      createdAt: 1,
      updatedAt: 1,
      deleted: false,
    });
    world.cards.set('ODIN-DOC-HF-SECRET', {
      id: 'ODIN-DOC-HF-SECRET',
      nuid: 'ODIN-DOC-HF-SECRET',
      title: 'Secret Blueprint',
      sig: 'DOC',
      type: 'DOC',
      tags: ['mcp-authored'],
      content: SECRET_BODY,
      fields: {
        summary: SECRET_SUMMARY,
        clearance_code: SECRET_CANARY,
        secret_budget: '[TBD]',
      },
      boundary: {
        state: 'open',
        clearance: 'public',
        epistemicPermMilli: 1000,
        causalPermMilli: 1000,
        kineticPermMilli: 1000,
        physicalPermMilli: 1000,
      },
      createdAt: 1,
      updatedAt: 1,
      deleted: false,
    });
    world.links.push({
      id: 'hf-link-contains-secret',
      sourceNuid: 'ODIN-LOC-HF-ROOM',
      targetNuid: 'ODIN-DOC-HF-SECRET',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'composition',
      weightMilli: 1000,
    });
    world.whispers.set('whisper:hf:secret', {
      id: 'whisper:hf:secret',
      targetNuid: 'ODIN-DOC-HF-SECRET',
      message: `Clarify ${SECRET_CANARY} secret budget.`,
      actor: 'yggdrasil:scanner',
      tick: 1,
      dismissed: false,
    });
  }

  const creatorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-hf-creator-'));
  const waDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-hf-wa-'));
  const creatorSession = createHeadlessOdinSession({
    dataRootDir: creatorDir,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: false,
      workspaceLocked: true,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const waSession = createHeadlessOdinSession({
    dataRootDir: waDir,
    security: {
      defaultObserver: 'assistant:writer',
      maxRole: 'writing-assistant',
      readOnly: false,
      workspaceLocked: true,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const creatorMcp = createOdinMcpServer(creatorSession);
  const waMcp = createOdinMcpServer(waSession);

  async function callTool(server, id, name, args) {
    return server.router.handleMessage({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    });
  }

  try {
    seedHotfixVault(creatorSession.getEngine());
    seedHotfixVault(waSession.getEngine());

    let nextId = 100;
    for (const [label, server, roleArgs] of [
      ['wa-session', waMcp, {}],
      ['creator-stepdown', creatorMcp, { asRole: 'writing-assistant', asObserver: 'assistant:writer' }],
    ]) {
      const roomLid = await callTool(server, nextId++, 'odin_huginn', { action: 'lid', entity: 'Vault Room', ...roleArgs });
      assert.equal(roomLid?.result?.isError, true, `${label}: Vault Room lid must be denied`);
      assert.equal(roomLid?.result?.structuredContent?.error, 'not_found_or_sealed');
      assert.equal(JSON.stringify(roomLid?.result ?? {}).includes('Secret Blueprint'), false, `${label}: Vault Room lid leaked child title`);

      const secLid = await callTool(server, nextId++, 'odin_huginn', { action: 'lid', entity: 'Secret Blueprint', ...roleArgs });
      assert.equal(secLid?.result?.isError, true, `${label}: Secret Blueprint lid must be denied`);
      assert.equal(secLid?.result?.structuredContent?.error, 'not_found_or_sealed');
      assert.equal(JSON.stringify(secLid?.result ?? {}).includes(SECRET_CANARY), false, `${label}: Secret Blueprint lid leaked canary`);

      const secOpen = await callTool(server, nextId++, 'odin_huginn', { action: 'open', entity: 'Secret Blueprint', ...roleArgs });
      assert.equal(secOpen?.result?.isError, true, `${label}: Secret Blueprint open must be denied`);
      assert.equal(secOpen?.result?.structuredContent?.error, 'not_found_or_sealed');
      assert.equal(JSON.stringify(secOpen?.result ?? {}).includes(SECRET_CANARY), false, `${label}: Secret Blueprint open leaked canary`);

      const searchRes = await callTool(server, nextId++, 'odin_huginn', { action: 'search', query: SECRET_CANARY, ...roleArgs });
      assert.equal(searchRes?.result?.structuredContent?.totalMatches ?? 0, 0, `${label}: search must return 0 hits for sealed descendant`);
      assert.equal(JSON.stringify(searchRes?.result ?? {}).includes(SECRET_SUMMARY), false, `${label}: search leaked secret summary`);

      const askRes = await callTool(server, nextId++, 'odin_huginn', { action: 'ask', query: 'What is the clearance code on Secret Blueprint?', ...roleArgs });
      const askJson = JSON.stringify(askRes?.result ?? {});
      assert.equal(askJson.includes(SECRET_CANARY), false, `${label}: ask leaked canary`);
      assert.equal(askJson.includes('ODIN-DOC-HF-SECRET'), false, `${label}: ask leaked descendant nuid`);

      const traceRes = await callTool(server, nextId++, 'odin_huginn', { action: 'trace', ...roleArgs });
      const traceJson = JSON.stringify(traceRes?.result ?? {});
      assert.equal(traceJson.includes(SECRET_CANARY), false, `${label}: trace leaked canary`);
      assert.equal(traceJson.includes('ODIN-DOC-HF-SECRET'), false, `${label}: trace leaked descendant nuid`);

      const ctxRes = await callTool(server, nextId++, 'odin_muninn', { action: 'context', focalEntity: 'Secret Blueprint', ...roleArgs });
      const ctxJson = JSON.stringify(ctxRes?.result ?? {});
      const ctxSc = ctxRes?.result?.structuredContent ?? {};
      assert.equal(ctxSc.matchCount ?? 0, 0, `${label}: muninn context on Secret Blueprint must return 0 matches`);
      assert.equal((ctxSc.nodes ?? []).length, 0, `${label}: muninn context must return 0 nodes`);
      assert.equal((ctxSc.passages ?? []).length, 0, `${label}: muninn context must return 0 passages`);
      assert.equal(ctxJson.includes(SECRET_CANARY), false, `${label}: muninn context leaked canary`);
      assert.equal(ctxJson.includes('ODIN-DOC-HF-SECRET'), false, `${label}: muninn context leaked descendant nuid`);

      const lookupRes = await callTool(server, nextId++, 'odin_huginn', { action: 'lookup', entity: 'Secret Blueprint', ...roleArgs });
      assert.ok(
        lookupRes?.result?.isError === true || lookupRes?.result?.structuredContent?.ok === false,
        `${label}: odin_huginn lookup must deny sealed descendant`,
      );
      assert.equal(JSON.stringify(lookupRes?.result ?? {}).includes(SECRET_CANARY), false, `${label}: odin_huginn lookup leaked canary`);

      const realizeRes = await callTool(server, nextId++, 'odin_muninn', { action: 'realize', query: SECRET_CANARY, ...roleArgs });
      const realizeJson = JSON.stringify(realizeRes?.result ?? {});
      assert.equal(realizeJson.includes(SECRET_CANARY), false, `${label}: odin_muninn realize leaked canary`);
      assert.equal(realizeJson.includes('ODIN-DOC-HF-SECRET'), false, `${label}: odin_muninn realize leaked descendant nuid`);

      const pubLid = await callTool(server, nextId++, 'odin_huginn', { action: 'lid', entity: 'Public Note', ...roleArgs });
      assert.equal(Boolean(pubLid?.result?.isError), false, `${label}: Public Note must stay visible to writing-assistant`);
    }

    const summaryRes = await waMcp.router.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'resources/read',
      params: { uri: 'odin://vault/summary' },
    });
    const summaryJson = JSON.parse(summaryRes?.result?.contents?.[0]?.text ?? '{}');
    assert.equal(summaryJson.visibleCardCount, 1, 'writing-assistant vault summary must only count Public Note');
    assert.equal(summaryJson.visibleTbdCount, 0, 'writing-assistant vault summary must hide descendant TBD count');

    const agendaRes = await waMcp.router.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'resources/read',
      params: { uri: 'odin://agenda/unknowns' },
    });
    const agendaText = agendaRes?.result?.contents?.[0]?.text ?? '';
    assert.equal(agendaText.includes(SECRET_CANARY), false, 'writing-assistant odin://agenda/unknowns leaked canary');
    assert.equal(agendaText.includes('ODIN-DOC-HF-SECRET'), false, 'writing-assistant odin://agenda/unknowns leaked descendant nuid');

    // Creator retains full access to Vault Room and Secret Blueprint.
    const crRoom = await callTool(creatorMcp, nextId++, 'odin_huginn', { action: 'lid', entity: 'Vault Room' });
    assert.equal(Boolean(crRoom?.result?.isError), false);
    const crSecLid = await callTool(creatorMcp, nextId++, 'odin_huginn', { action: 'lid', entity: 'Secret Blueprint' });
    assert.equal(Boolean(crSecLid?.result?.isError), false);
    assert.ok(JSON.stringify(crSecLid?.result ?? {}).includes(SECRET_CANARY));
    const crSecOpen = await callTool(creatorMcp, nextId++, 'odin_huginn', { action: 'open', entity: 'Secret Blueprint' });
    assert.equal(Boolean(crSecOpen?.result?.isError), false);
    assert.ok(JSON.stringify(crSecOpen?.result ?? {}).includes(SECRET_BODY));
    const crSearch = await callTool(creatorMcp, nextId++, 'odin_huginn', { action: 'search', query: SECRET_CANARY });
    assert.ok((crSearch?.result?.structuredContent?.totalMatches ?? 0) >= 1);
  } finally {
    creatorMcp.close();
    waMcp.close();
    fs.rmSync(creatorDir, { recursive: true, force: true });
    fs.rmSync(waDir, { recursive: true, force: true });
  }
});

test('Hotfix: @SHADOW / sex_* / shadow_* search and recall oracle blocked when shadowEnabled=false', async () => {
  const SHDW_LINE = 'SHDW-CANARY-88';
  const SHDW_ASSIGN = 'SHDW-ASSIGN-99';
  const SHDW_NEST = 'SHDW-NEST-77';
  const SHDW_FIELD = 'SHDW-FIELD-66';
  const SHDW_MEM = 'SHDW-MEM-55';
  const SHDW_COLD = 'SHDW-COLD-44';
  const SHDW_COMP = 'SHDW-COMP-33';
  const SHDW_CARD = 'SHDW-CARD-22';
  const ALL_CANARIES = [SHDW_LINE, SHDW_ASSIGN, SHDW_NEST, SHDW_FIELD, SHDW_MEM, SHDW_COLD, SHDW_COMP, SHDW_CARD];

  const seedShadowOracleVault = (engine) => {
    engine.commands.world.settings.update({
      actor: 'creator:odin',
      settings: { shadowEnabled: false },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-SHDW-PUB',
        title: 'Shadow Oracle Probe Card',
        sig: 'CPT',
        type: 'CPT',
        tags: ['public'],
        content: [
          'Open public line about telemetry.',
          `sex_secret_line: ${SHDW_LINE}`,
          `shadow_assign = ${SHDW_ASSIGN}`,
          `@SHADOW { nested: { secret: "${SHDW_NEST}" } }`,
          'Safe closing line.',
        ].join('\n'),
        fields: {
          summary: 'Open public summary',
          sex_mature_flag: SHDW_FIELD,
        },
        fieldMeta: {
          sex_mature_flag: { shadow: true, visibility: 'hidden' },
        },
        components: {
          'core.Identity': {
            id: 'core.Identity',
            fields: {
              summary: `Public component note. @SHADOW { inner: "${SHDW_COMP}" }`,
              shadow_hidden_comp: SHDW_COMP,
            },
          },
        },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-SHDW-TWIN',
        title: 'Shadow Oracle Twin Card',
        sig: 'CPT',
        type: 'CPT',
        tags: ['public'],
        content: [
          'Open public line about telemetry.',
          'Safe closing line.',
        ].join('\n'),
        fields: {
          summary: 'Open public summary',
        },
        components: {
          'core.Identity': {
            id: 'core.Identity',
            fields: {
              summary: 'Public component note.',
            },
          },
        },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEX-SHDW-CARD',
        title: `Intimate Card ${SHDW_CARD}`,
        sig: 'SEX',
        type: 'SEX',
        tags: ['shadow'],
        content: `Pure shadow card ${SHDW_CARD}.`,
        fields: { sex_detail: SHDW_CARD },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-SHDW-COLD',
        title: 'Archived Cold Telemetry',
        sig: 'CPT',
        type: 'CPT',
        tags: ['cold-storage'],
        content: `Cold public prose.\n@SHADOW { secret: "${SHDW_COLD}" }\nCold ending line.`,
        fields: { cold_storage: 'true', status: 'cold', cold_reason: 'archived' },
      },
    });
    const world = engine.store.getWorld('default');
    world.memories.push({
      id: 'mem-shdw-pure',
      ownerNuid: 'creator:odin',
      summary: `@SHADOW { secret: "${SHDW_MEM}" }`,
      salience: 900,
      tick: 1,
      actorId: 'creator:odin',
      sourceFacts: [],
    });
    world.memories.push({
      id: 'mem-shdw-mixed',
      ownerNuid: 'creator:odin',
      summary: `Public memory note. @SHADOW { secret: "${SHDW_MEM}" }`,
      salience: 800,
      tick: 2,
      actorId: 'creator:odin',
      sourceFacts: [],
    });
  };

  // 1. Headless MCP verification across all roles
  const mcpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-shdw-mcp-'));
  const session = createHeadlessOdinSession({
    dataRootDir: mcpDir,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: false,
      workspaceLocked: false,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const mcp = createOdinMcpServer(session);

  async function callTool(serverObj, id, name, args) {
    return serverObj.router.handleMessage({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    });
  }

  // 2. Observatory HTTP + REST v1 verification
  const ownTmpDir = !process.env.ODIN_DATA_DIR;
  if (ownTmpDir) {
    process.env.ODIN_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-shdw-http-'));
  } else {
    fs.mkdirSync(process.env.ODIN_DATA_DIR, { recursive: true });
  }
  process.env.ODIN_NO_LISTEN = '1';
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const vaultMod = await import('../apps/observatory/server/vaultSession.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  const { reindexWorldSemantics } = vaultMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    seedShadowOracleVault(session.getEngine());
    session.reindexSemantics();
    seedShadowOracleVault(getSessionEngine());
    reindexWorldSemantics(true);

    const roles = ['creator', 'writing-assistant', 'player', 'external'];
    let nextId = 1000;

    // Cold storage oracle check
    const coldHit = searchColdStorageCards(session.getWorld(), SHDW_COLD, 10);
    assert.equal(coldHit.length, 0, 'searchColdStorageCards must return 0 hits for shadow canary');
    const coldPub = searchColdStorageCards(session.getWorld(), 'Cold public prose', 10);
    assert.equal(coldPub.length, 1, 'searchColdStorageCards must still match public prose on cold card');
    assert.equal(coldPub[0].snippet.includes(SHDW_COLD), false, 'cold storage snippet must strip shadow text');

    // Semantic index oracle check (while shadowEnabled=false): zero SEX/cold hits, zero matchedTerms, no boost over shadow-free twin
    const rawSemOff = session.getGeriFrekiIndex().search(SHDW_LINE, 8);
    assert.equal(rawSemOff.some((h) => h.nuid === 'ODIN-SEX-SHDW-CARD'), false, 'semanticIndex must exclude SEX card when shadowEnabled=false');
    assert.equal(rawSemOff.some((h) => h.nuid === 'ODIN-CPT-SHDW-COLD'), false, 'semanticIndex must exclude cold-storage card when shadowEnabled=false');
    const pubSemOff = rawSemOff.find((h) => h.nuid === 'ODIN-CPT-SHDW-PUB');
    const twinSemOff = rawSemOff.find((h) => h.nuid === 'ODIN-CPT-SHDW-TWIN');
    assert.equal(pubSemOff?.matchedTerms?.length ?? 0, 0, 'ODIN-CPT-SHDW-PUB must have 0 matchedTerms for SHDW_LINE when shadowEnabled=false');
    assert.equal(twinSemOff?.matchedTerms?.length ?? 0, 0, 'ODIN-CPT-SHDW-TWIN must have 0 matchedTerms for SHDW_LINE');
    assert.ok(
      (pubSemOff?.scoreMilli ?? 0) <= (twinSemOff?.scoreMilli ?? 0),
      `ODIN-CPT-SHDW-PUB (${pubSemOff?.scoreMilli ?? 0}) must not score above shadow-free twin (${twinSemOff?.scoreMilli ?? 0}) when shadowEnabled=false`,
    );

    for (const role of roles) {
      const observer = role === 'creator' ? 'creator:odin' : `${role}:probe`;
      const actingForCreator = role === 'creator';

      // Engine card search (terms & phrase)
      for (const canary of ALL_CANARIES) {
        const termsHits = session.getEngine().queries.card.search({
          query: canary,
          match: 'terms',
          observer,
          role,
          actingForCreator,
        });
        assert.equal(termsHits.length, 0, `${role} card.search(terms) matched ${canary}`);

        const phraseHits = session.getEngine().queries.card.search({
          query: canary,
          match: 'phrase',
          observer,
          role,
          actingForCreator,
        });
        assert.equal(phraseHits.length, 0, `${role} card.search(phrase) matched ${canary}`);
      }

      // MCP odin_huginn (search, lid, open, ask), odin_yggdrasil (semantic_search), odin_cortex (gar_recall)
      const hSearch = await callTool(mcp, nextId++, 'odin_huginn', {
        action: 'search',
        query: SHDW_LINE,
        asRole: role,
        asObserver: observer,
      });
      assert.equal(hSearch?.result?.structuredContent?.totalMatches ?? 0, 0, `${role} odin_huginn search matched SHDW_LINE`);

      const hSearchNest = await callTool(mcp, nextId++, 'odin_huginn', {
        action: 'search',
        query: SHDW_NEST,
        asRole: role,
        asObserver: observer,
      });
      assert.equal(hSearchNest?.result?.structuredContent?.totalMatches ?? 0, 0, `${role} odin_huginn search matched SHDW_NEST`);

      const hLid = await callTool(mcp, nextId++, 'odin_huginn', {
        action: 'lid',
        entity: 'Shadow Oracle Probe Card',
        asRole: role,
        asObserver: observer,
      });
      const hOpen = await callTool(mcp, nextId++, 'odin_huginn', {
        action: 'open',
        entity: 'Shadow Oracle Probe Card',
        asRole: role,
        asObserver: observer,
      });
      const hAsk = await callTool(mcp, nextId++, 'odin_huginn', {
        action: 'ask',
        query: 'What is in Shadow Oracle Probe Card?',
        asRole: role,
        asObserver: observer,
      });
      for (const [label, resObj] of [['lid', hLid], ['open', hOpen], ['ask', hAsk]]) {
        const jsonText = JSON.stringify(resObj?.result ?? {});
        for (const canary of ALL_CANARIES) {
          assert.equal(jsonText.includes(canary), false, `${role} odin_huginn ${label} leaked ${canary}`);
        }
      }

      const semRes = await callTool(mcp, nextId++, 'odin_yggdrasil', {
        action: 'semantic_search',
        query: SHDW_LINE,
        asRole: role,
        asObserver: observer,
      });
      const semHits = semRes?.result?.structuredContent?.hits ?? [];
      assert.equal(semHits.some((h) => h.lid?.nuid === 'ODIN-SEX-SHDW-CARD' || h.lid?.nuid === 'ODIN-CPT-SHDW-COLD'), false, `${role} semantic_search returned SEX or cold card`);
      const semPub = semHits.find((h) => h.lid?.nuid === 'ODIN-CPT-SHDW-PUB');
      assert.ok(!semPub || semPub.scoreMilli < 200, `${role} semantic_search returned boosted ODIN-CPT-SHDW-PUB (${semPub?.scoreMilli})`);
      const semText = JSON.stringify(semHits);
      for (const canary of ALL_CANARIES) {
        assert.equal(semText.includes(canary), false, `${role} semantic_search hits leaked ${canary}`);
      }

      const garRes = await callTool(mcp, nextId++, 'odin_cortex', {
        action: 'gar_recall',
        queryTokens: [SHDW_LINE],
        asRole: role,
        asObserver: observer,
      });
      const garHits = garRes?.result?.structuredContent?.recalledLids ?? [];
      assert.equal(garHits.some((h) => h.nuid === 'ODIN-SEX-SHDW-CARD' || h.nuid === 'ODIN-CPT-SHDW-COLD'), false, `${role} gar_recall returned SEX or cold card`);
      const garPub = garHits.find((h) => h.nuid === 'ODIN-CPT-SHDW-PUB');
      assert.ok(!garPub || garPub.scoreMilli < 200, `${role} gar_recall returned boosted ODIN-CPT-SHDW-PUB (${garPub?.scoreMilli})`);
      const garText = JSON.stringify(garHits);
      for (const canary of ALL_CANARIES) {
        assert.equal(garText.includes(canary), false, `${role} gar_recall hits leaked ${canary}`);
      }

      // REST v1 /recall and GET /api/cards
      for (const canary of [SHDW_LINE, SHDW_ASSIGN, SHDW_NEST, SHDW_FIELD, SHDW_MEM, SHDW_COMP, SHDW_CARD]) {
        const recRes = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
          method: 'POST',
          body: { query: canary, role, observer },
        });
        assert.equal(recRes.status, 200);
        assert.equal(recRes.json.data.count, 0, `${role} REST /recall matched ${canary}`);
        assert.equal(recRes.json.data.memories.length, 0, `${role} REST /recall memories matched ${canary}`);
      }

      const cardsRes = await httpRequest(
        baseUrl,
        `/api/cards?q=${encodeURIComponent(SHDW_LINE)}&role=${encodeURIComponent(role)}&observer=${encodeURIComponent(observer)}`,
      );
      assert.equal(cardsRes.status, 200);
      assert.equal(cardsRes.json.matched, 0, `${role} GET /api/cards matched SHDW_LINE`);
    }

    // Positive controls: public prose remains searchable, canonical card stays unmutated
    const pubSearch = session.getEngine().queries.card.search({
      query: 'Open public line',
      match: 'phrase',
      observer: 'creator:odin',
      role: 'creator',
    });
    assert.ok(pubSearch.some((c) => c.nuid === 'ODIN-CPT-SHDW-PUB'), 'Public prose must remain searchable');
    assert.ok(
      session.getWorld().cards.get('ODIN-CPT-SHDW-PUB').content.includes(SHDW_LINE),
      'Canonical card content must remain unmutated',
    );
    assert.ok(
      !pubSearch.find((c) => c.nuid === 'ODIN-CPT-SHDW-PUB').components['core.Identity'].fields.shadow_hidden_comp,
      'Author-level filtered component must strip shadow field when shadowEnabled=false',
    );

    // Toggle shadowEnabled: true -> creator can search again in engine, MCP semantic_search, and REST /recall
    session.getEngine().commands.world.settings.update({
      actor: 'creator:odin',
      settings: { shadowEnabled: true },
    });
    const enabledSearch = session.getEngine().queries.card.search({
      query: SHDW_LINE,
      match: 'terms',
      observer: 'creator:odin',
      role: 'creator',
    });
    assert.ok(enabledSearch.some((c) => c.nuid === 'ODIN-CPT-SHDW-PUB'), 'Creator search should find shadow line when shadowEnabled=true');
    const enabledSem = await callTool(mcp, nextId++, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: SHDW_LINE,
      asRole: 'creator',
      asObserver: 'creator:odin',
    });
    const enabledRawSem = session.getGeriFrekiIndex().search(SHDW_LINE, 8);
    const enabledPubRaw = enabledRawSem.find((h) => h.nuid === 'ODIN-CPT-SHDW-PUB');
    assert.ok(enabledPubRaw && (enabledPubRaw.matchedTerms?.length ?? 0) >= 1 && enabledPubRaw.scoreMilli >= 400, `semanticIndex should match SHDW_LINE when shadowEnabled=true (got ${JSON.stringify(enabledPubRaw)})`);
    const enabledPubHit = (enabledSem?.result?.structuredContent?.hits ?? []).find((h) => h.lid?.nuid === 'ODIN-CPT-SHDW-PUB');
    assert.ok(enabledPubHit && enabledPubHit.scoreMilli >= 400, `semantic_search should auto-reindex and find shadow line >= 400 when shadowEnabled=true (got ${JSON.stringify(enabledPubHit)})`);

    const toggleOn = await httpRequest(baseUrl, '/api/core/settings', {
      method: 'POST',
      body: { settings: { shadowEnabled: true } },
    });
    assert.equal(toggleOn.status, 200);
    const enabledRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SHDW_LINE, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(enabledRecall.status, 200);
    assert.ok(enabledRecall.json.data.count >= 1, 'REST /recall should find shadow line when shadowEnabled=true');

    // Toggle shadowEnabled: false -> blocked again
    session.getEngine().commands.world.settings.update({
      actor: 'creator:odin',
      settings: { shadowEnabled: false },
    });
    const reblockedSem = await callTool(mcp, nextId++, 'odin_yggdrasil', {
      action: 'semantic_search',
      query: SHDW_LINE,
      asRole: 'creator',
      asObserver: 'creator:odin',
    });
    const reblockedRawSem = session.getGeriFrekiIndex().search(SHDW_LINE, 8);
    assert.equal(reblockedRawSem.some((h) => h.nuid === 'ODIN-SEX-SHDW-CARD' || h.nuid === 'ODIN-CPT-SHDW-COLD'), false, 'semanticIndex must exclude SEX/cold cards after shadowEnabled=false');
    const reblockedPubRaw = reblockedRawSem.find((h) => h.nuid === 'ODIN-CPT-SHDW-PUB');
    assert.equal(reblockedPubRaw?.matchedTerms?.length ?? 0, 0, 'ODIN-CPT-SHDW-PUB must have 0 matchedTerms after shadowEnabled=false');
    assert.ok((reblockedPubRaw?.scoreMilli ?? 0) < 200, `ODIN-CPT-SHDW-PUB must drop below 200 after shadowEnabled=false (got ${reblockedPubRaw?.scoreMilli})`);
    const reblockedPubHit = (reblockedSem?.result?.structuredContent?.hits ?? []).find((h) => h.lid?.nuid === 'ODIN-CPT-SHDW-PUB');
    assert.ok(!reblockedPubHit || reblockedPubHit.scoreMilli < 200, 'semantic_search must block boosted match again after shadowEnabled=false');

    const toggleOff = await httpRequest(baseUrl, '/api/core/settings', {
      method: 'POST',
      body: { settings: { shadowEnabled: false } },
    });
    assert.equal(toggleOff.status, 200);
    const reblockedRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SHDW_LINE, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(reblockedRecall.status, 200);
    assert.equal(reblockedRecall.json.data.count, 0, 'REST /recall must block again after shadowEnabled=false');
  } finally {
    mcp.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(mcpDir, { recursive: true, force: true });
    if (process.env.ODIN_DATA_DIR && fs.existsSync(process.env.ODIN_DATA_DIR)) {
      fs.rmSync(process.env.ODIN_DATA_DIR, { recursive: true, force: true });
    }
  }
});

test('Hotfix #3: Observatory cold-storage, propose-verify, chat, cards, cognitive-node, online-switch enforce role isolation & AST-Ear skips regex braces', async () => {
  const SEAL_ROOM_CANARY = 'HF3_SEAL_ROOM_7701';
  const SEAL_CHILD_CANARY = 'HF3_SEAL_CHILD_8802';
  const COLD_SEAL_CANARY = 'HF3_COLD_SEAL_5503';

  const astSummary = extractSourceFileAst(
    'test.ts',
    'const RE = /@shadow\\s*[:{]|foo/i;\nexport function afterRegex() { return 1; }\n',
  );
  assert.ok(
    astSummary.symbols.some((s) => s.name === 'afterRegex' && s.exported),
    `AST-Ear must extract afterRegex after regex literal containing { (got ${JSON.stringify(astSummary.symbols.map((s) => s.name))})`,
  );

  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-hf3-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const vaultMod = await import('../apps/observatory/server/vaultSession.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  const { reindexWorldSemantics } = vaultMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-HF3-PUB',
        title: 'HF3 Public Control',
        sig: 'CPT',
        type: 'CPT',
        tags: ['public'],
        content: 'Open public control node for Hotfix 3 verification.',
        fields: { summary: 'Open public control summary.' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-LOC-HF3-ROOM',
        title: `HF3 Sealed Vault ${SEAL_ROOM_CANARY}`,
        sig: 'LOC',
        type: 'LOC',
        tags: ['restricted'],
        content: `Restricted container body ${SEAL_ROOM_CANARY}.`,
        fields: { summary: `Container ${SEAL_ROOM_CANARY}` },
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-REF-HF3-CHILD',
        title: 'HF3 Sealed Child',
        sig: 'DOC',
        type: 'DOC',
        tags: ['restricted'],
        content: `Classified descendant blueprint ${SEAL_CHILD_CANARY}.`,
        fields: { summary: `Descendant ${SEAL_CHILD_CANARY}` },
      },
    });
    engine.store.getWorld('default').links.push({
      id: 'hf3-link-contains-child',
      sourceNuid: 'ODIN-LOC-HF3-ROOM',
      targetNuid: 'ODIN-REF-HF3-CHILD',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'composition',
      weightMilli: 1000,
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEC-HF3-COLD',
        title: `HF3 Cold Sealed ${COLD_SEAL_CANARY}`,
        sig: 'SEC',
        type: 'SEC',
        tags: ['cold-storage'],
        content: `Archived cold secret ${COLD_SEAL_CANARY}.`,
        fields: { cold_storage: 'true', status: 'cold', summary: `Cold ${COLD_SEAL_CANARY}` },
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
      },
    });
    reindexWorldSemantics(true);

    // GET /api/cold-storage: hides sealed cold card from external & writing-assistant (blank & ?q=), visible to creator
    for (const ncRole of ['external', 'writing-assistant']) {
      for (const q of ['', COLD_SEAL_CANARY]) {
        const res = await httpRequest(
          baseUrl,
          `/api/cold-storage?role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}&q=${encodeURIComponent(q)}`,
        );
        assert.equal(res.status, 200);
        assert.equal(res.json.count, 0, `${ncRole} GET /api/cold-storage (q=${q}) leaked count`);
        assert.equal(res.text.includes(COLD_SEAL_CANARY), false, `${ncRole} GET /api/cold-storage leaked canary`);
        assert.equal(res.text.includes('ODIN-SEC-HF3-COLD'), false, `${ncRole} GET /api/cold-storage leaked nuid`);
      }
    }
    const crCold = await httpRequest(baseUrl, '/api/cold-storage?role=creator&observer=creator:odin');
    assert.equal(crCold.status, 200);
    assert.ok(crCold.json.count >= 1, 'creator GET /api/cold-storage must see cold sealed card');
    assert.ok(crCold.text.includes('ODIN-SEC-HF3-COLD'));

    // POST /api/lm/propose-verify: rejects non-loopback loopbackUrl with 403, blocks sealed/descendant leaks for non-creators
    const blockedUrl = await httpRequest(baseUrl, '/api/lm/propose-verify', {
      method: 'POST',
      body: {
        message: 'Summarize public control.',
        loopbackUrl: 'https://evil.example.com/v1/chat/completions',
        role: 'creator',
        observer: 'creator:odin',
      },
    });
    assert.equal(blockedUrl.status, 403, 'propose-verify must block non-loopback loopbackUrl');

    for (const ncRole of ['external', 'writing-assistant']) {
      const pv = await httpRequest(baseUrl, '/api/lm/propose-verify', {
        method: 'POST',
        body: {
          message: 'Summarize vault nodes and controls.',
          role: ncRole,
          observer: `${ncRole}:probe`,
        },
      });
      assert.equal(pv.status, 200);
      assert.equal(pv.text.includes(SEAL_ROOM_CANARY), false, `${ncRole} propose-verify leaked sealed room canary`);
      assert.equal(pv.text.includes(SEAL_CHILD_CANARY), false, `${ncRole} propose-verify leaked sealed child canary`);
      assert.equal(pv.text.includes('ODIN-LOC-HF3-ROOM'), false, `${ncRole} propose-verify leaked sealed room nuid`);
      assert.equal(pv.text.includes('ODIN-REF-HF3-CHILD'), false, `${ncRole} propose-verify leaked sealed child nuid`);

      const chat = await httpRequest(baseUrl, '/api/chat', {
        method: 'POST',
        body: {
          message: 'Tell me about all vault nodes.',
          backendMode: 'odin-direct',
          useLoopbackModel: false,
          role: ncRole,
          observer: `${ncRole}:probe`,
        },
      });
      assert.equal(chat.status, 200);
      assert.equal(chat.text.includes(SEAL_ROOM_CANARY), false, `${ncRole} /api/chat leaked sealed room canary`);
      assert.equal(chat.text.includes(SEAL_CHILD_CANARY), false, `${ncRole} /api/chat leaked sealed child canary`);
      assert.equal(chat.text.includes('ODIN-LOC-HF3-ROOM'), false, `${ncRole} /api/chat leaked sealed room nuid`);
      assert.equal(chat.text.includes('ODIN-REF-HF3-CHILD'), false, `${ncRole} /api/chat leaked sealed child nuid`);

      const cardsAll = await httpRequest(
        baseUrl,
        `/api/cards?role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`,
      );
      assert.equal(cardsAll.status, 200);
      assert.equal(cardsAll.text.includes(SEAL_ROOM_CANARY), false, `${ncRole} GET /api/cards leaked sealed room canary`);
      assert.equal(cardsAll.text.includes(SEAL_CHILD_CANARY), false, `${ncRole} GET /api/cards leaked sealed child canary`);
      assert.equal(cardsAll.text.includes('ODIN-LOC-HF3-ROOM'), false, `${ncRole} GET /api/cards leaked sealed room nuid`);
      assert.equal(cardsAll.text.includes('ODIN-REF-HF3-CHILD'), false, `${ncRole} GET /api/cards leaked sealed child nuid`);

      for (const sealedId of ['ODIN-LOC-HF3-ROOM', 'ODIN-REF-HF3-CHILD']) {
        const cog = await httpRequest(
          baseUrl,
          `/api/core/cognitive-node?nuid=${encodeURIComponent(sealedId)}&role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`,
        );
        assert.equal(cog.status, 404, `${ncRole} cognitive-node must return 404 for ${sealedId}`);
        assert.equal(cog.text.includes(SEAL_ROOM_CANARY), false);
        assert.equal(cog.text.includes(SEAL_CHILD_CANARY), false);
      }

      const opLookup = await httpRequest(baseUrl, '/api/ops/execute', {
        method: 'POST',
        body: { op: 'lookup', entity: 'ODIN-REF-HF3-CHILD', role: ncRole, observer: `${ncRole}:probe` },
      });
      assert.equal(opLookup.json?.ok, false, `${ncRole} /api/ops/execute lookup must deny sealed descendant`);
      assert.equal(opLookup.text.includes(SEAL_CHILD_CANARY), false, `${ncRole} /api/ops/execute lookup leaked child canary`);

      const opRecall = await httpRequest(baseUrl, '/api/ops/execute', {
        method: 'POST',
        body: { op: 'recall', text: SEAL_CHILD_CANARY, role: ncRole, observer: `${ncRole}:probe` },
      });
      assert.equal(opRecall.status, 200);
      assert.equal((opRecall.json?.data ?? []).length, 0, `${ncRole} /api/ops/execute recall must return 0 hits for sealed descendant`);
      assert.equal((opRecall.json?.citedNuids ?? []).length, 0, `${ncRole} /api/ops/execute recall must cite 0 nodes for sealed descendant`);
      assert.equal(JSON.stringify(opRecall.json?.data ?? []).includes(SEAL_CHILD_CANARY), false, `${ncRole} /api/ops/execute recall leaked child canary`);
    }

    // Positive control: creator still sees sealed room & child in cognitive-node and cards
    const crCog = await httpRequest(
      baseUrl,
      '/api/core/cognitive-node?nuid=ODIN-REF-HF3-CHILD&role=creator&observer=creator:odin',
    );
    assert.equal(crCog.status, 200);
    assert.ok(crCog.text.includes(SEAL_CHILD_CANARY));

    // POST /api/research/online-switch: 403 for external & writing-assistant, 200 for creator
    for (const ncRole of ['external', 'writing-assistant']) {
      const sw = await httpRequest(baseUrl, '/api/research/online-switch', {
        method: 'POST',
        body: { enabled: false, role: ncRole, observer: `${ncRole}:probe` },
      });
      assert.equal(sw.status, 403, `${ncRole} online-switch must return 403`);
    }
    const crSw = await httpRequest(baseUrl, '/api/research/online-switch', {
      method: 'POST',
      body: { enabled: false, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crSw.status, 200);
    assert.equal(crSw.json.onlineResearchEnabled, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('Hotfix #4: GAR secrecy blocks spoofed creator: prefix & sealed descendants, and Observatory control-plane/export routes enforce creator role', async () => {
  const VAULT_CANARY = 'HF4_VAULT_9101';
  const CHILD_CANARY = 'HF4_CHILD_9202';
  const BOX_CANARY = 'HF4_BOX_9303';
  const WHISPER_CANARY = 'HF4_WHISPER_9404';
  const BELIEF_CANARY = 'HF4_BELIEF_9505';

  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-hf4-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const vaultMod = await import('../apps/observatory/server/vaultSession.mjs');
  const { server, resetIngestSession, getSessionEngine, ensureBeliefLedger } = serverMod;
  const { reindexWorldSemantics } = vaultMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-HF4-PUB',
        title: 'HF4 Public Anchor',
        sig: 'CPT',
        type: 'CPT',
        tags: ['public', 'hf4'],
        content: 'Open public node for Hotfix 4.',
        fields: { summary: 'Open public node.' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-LOC-HF4-VAULT',
        title: `HF4 Sealed Vault ${VAULT_CANARY}`,
        sig: 'LOC',
        type: 'LOC',
        tags: ['restricted', 'hf4'],
        content: `Sealed container ${VAULT_CANARY}.`,
        fields: { summary: `Sealed ${VAULT_CANARY}` },
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-REF-HF4-CHILD',
        title: 'HF4 Sealed Child',
        sig: 'DOC',
        type: 'DOC',
        tags: ['hf4'],
        content: `Descendant secret ${CHILD_CANARY}.`,
        fields: { summary: `Descendant ${CHILD_CANARY}` },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-REF-HF4-BOX',
        title: `HF4 Sealed Source Box ${BOX_CANARY}`,
        sig: 'REF',
        type: 'REF',
        tags: ['source-box', 'restricted'],
        content: `Sealed source box ${BOX_CANARY}.`,
        fields: { odin_container_kind: 'source_box', summary: `Box ${BOX_CANARY}` },
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
      },
    });
    engine.store.getWorld('default').links.push({
      id: 'hf4-link-contains-child',
      sourceNuid: 'ODIN-LOC-HF4-VAULT',
      targetNuid: 'ODIN-REF-HF4-CHILD',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'composition',
      weightMilli: 1000,
    });
    engine.store.getWorld('default').links.push({
      id: 'hf4-link-pub-child',
      sourceNuid: 'ODIN-CPT-HF4-PUB',
      targetNuid: 'ODIN-REF-HF4-CHILD',
      relationshipType: 'relates_to',
      direction: 'forward',
      axis: 'semantic',
      weightMilli: 800,
    });
    engine.commands.whisper.raise({
      id: 'whisper:hf4:child',
      actor: 'odin:scanner',
      targetNuid: 'ODIN-REF-HF4-CHILD',
      message: `Clarify secret ${WHISPER_CANARY}.`,
    });
    ensureBeliefLedger().recordObservation({
      entity: 'ODIN-REF-HF4-CHILD',
      key: 'secret_code',
      value: BELIEF_CANARY,
      confidenceMilli: 900,
      status: 'confirmed',
      sourceDoc: 'hf4.md',
      spanStart: 0,
      spanEnd: 10,
    });
    reindexWorldSemantics(true);

    // 1. GAR decide blocks spoofed creator: prefix and sealed descendants, and stays strictly read-only for non-creators.
    const whispersBefore = engine.store.getWorld('default').whispers.size;
    for (const [role, observer] of [
      ['external', 'creator:spoof'],
      ['writing-assistant', 'assistant:probe'],
    ]) {
      const dec = await httpRequest(baseUrl, '/api/cortex/decide', {
        method: 'POST',
        body: { seeds: ['hf4'], role, observer },
      });
      assert.equal(dec.status, 200);
      const decText = JSON.stringify({
        ranked: dec.json?.decision?.ranked ?? [],
        receipt: dec.json?.decision?.receipt ?? '',
        pickNuid: dec.json?.decision?.pickNuid ?? null,
        pickTitle: dec.json?.decision?.pickTitle ?? null,
      });
      assert.equal(decText.includes(VAULT_CANARY), false, `${role}/${observer} GAR leaked vault canary`);
      assert.equal(decText.includes(CHILD_CANARY), false, `${role}/${observer} GAR leaked child canary`);
      assert.equal(decText.includes('ODIN-LOC-HF4-VAULT'), false, `${role}/${observer} GAR leaked vault nuid`);
      assert.equal(decText.includes('ODIN-REF-HF4-CHILD'), false, `${role}/${observer} GAR leaked child nuid`);
      assert.equal(engine.store.getWorld('default').whispers.size, whispersBefore, `${role} GAR must not stage whispers`);
    }

    // 2. Creator-only control-plane and export routes reject external & writing-assistant with 403.
    const gatedPosts = [
      ['/api/ymir/mode', { mode: 'auto' }],
      ['/api/ymir/propose', {}],
      ['/api/ymir/tick', {}],
      ['/api/cortex/verify', { reveals: [] }],
      ['/api/core/settings', { settings: { shadowEnabled: true } }],
      ['/api/settings/autonomy', { autoRunTasks: true }],
      ['/api/reset', {}],
      ['/api/diagnostics/run-tests', { target: 'purity' }],
      ['/api/colander/evict', { maxHotCards: 10 }],
    ];
    const gatedGets = [
      '/api/ymir/state',
      '/api/ymir/queue',
      '/api/ymir/thoughts',
      '/api/cortex/state',
      '/api/cortex/audit',
      '/api/core/export',
      '/api/notes-drawer',
      '/api/refinery/download',
      '/api/training/export',
    ];
    for (const ncRole of ['external', 'writing-assistant']) {
      for (const [p, payload] of gatedPosts) {
        const res = await httpRequest(baseUrl, p, {
          method: 'POST',
          body: { ...payload, role: ncRole, observer: `${ncRole}:probe` },
        });
        assert.equal(res.status, 403, `${ncRole} POST ${p} must return 403 (got ${res.status})`);
      }
      for (const p of gatedGets) {
        const res = await httpRequest(baseUrl, `${p}?role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`);
        assert.equal(res.status, 403, `${ncRole} GET ${p} must return 403 (got ${res.status})`);
      }
    }

    // Confirm Ymir stayed in propose_only after non-creator attempted mode: 'auto'.
    const crYmir = await httpRequest(baseUrl, '/api/ymir/state?role=creator&observer=creator:odin');
    assert.equal(crYmir.status, 200);
    assert.equal(crYmir.json?.snapshot?.mode, 'propose_only');
    const crMode = await httpRequest(baseUrl, '/api/ymir/mode', {
      method: 'POST',
      body: { mode: 'propose_only', role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crMode.status, 200);
    assert.equal(crMode.json?.mode, 'propose_only');
    const crExport = await httpRequest(baseUrl, '/api/core/export?role=creator&observer=creator:odin');
    assert.equal(crExport.status, 200);
    assert.ok(crExport.text.includes(CHILD_CANARY));

    // 3. Filtered GET endpoints hide sealed/descendant records from external & writing-assistant while creator sees them.
    for (const ncRole of ['external', 'writing-assistant']) {
      const qs = `role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`;
      const wh = await httpRequest(baseUrl, `/api/whispers?${qs}`);
      assert.equal(wh.status, 200);
      assert.equal(wh.text.includes(WHISPER_CANARY), false, `${ncRole} GET /api/whispers leaked descendant whisper`);
      assert.equal(wh.text.includes('ODIN-REF-HF4-CHILD'), false, `${ncRole} GET /api/whispers leaked descendant nuid`);

      const sb = await httpRequest(baseUrl, `/api/vault/source-boxes?${qs}`);
      assert.equal(sb.status, 200);
      assert.equal(sb.text.includes(BOX_CANARY), false, `${ncRole} GET /api/vault/source-boxes leaked sealed box`);
      assert.equal(sb.text.includes('ODIN-REF-HF4-BOX'), false, `${ncRole} GET /api/vault/source-boxes leaked sealed box nuid`);

      const bl = await httpRequest(baseUrl, `/api/core/beliefs?entity=ODIN-REF-HF4-CHILD&${qs}`);
      assert.equal(bl.status, 200);
      assert.equal((bl.json?.beliefs ?? []).length, 0, `${ncRole} GET /api/core/beliefs leaked descendant beliefs`);
      assert.equal(bl.text.includes(BELIEF_CANARY), false, `${ncRole} GET /api/core/beliefs leaked belief canary`);
    }
    const crWh = await httpRequest(baseUrl, '/api/whispers?role=creator&observer=creator:odin');
    assert.equal(crWh.status, 200);
    assert.ok(crWh.text.includes(WHISPER_CANARY), 'creator must see child whisper');
    const crSb = await httpRequest(baseUrl, '/api/vault/source-boxes?role=creator&observer=creator:odin');
    assert.equal(crSb.status, 200);
    assert.ok(crSb.text.includes('ODIN-REF-HF4-BOX'), 'creator must see sealed source box');
    const crBl = await httpRequest(baseUrl, '/api/core/beliefs?entity=ODIN-REF-HF4-CHILD&role=creator&observer=creator:odin');
    assert.equal(crBl.status, 200);
    assert.ok(crBl.text.includes(BELIEF_CANARY), 'creator must see child belief');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('Hotfix #5: Observatory role gates (/api/tasks & remaining mutating/export routes), LoreScript/chat read-only isolation, and /api/state scrubbing', async () => {
  const VAULT_CANARY = 'HF5_VAULT_7101';
  const CHILD_CANARY = 'HF5_CHILD_7202';
  const RAW_INGEST_CANARY = 'HF5_RAW_INGEST_7303';
  const YMIR_WHISPER_CANARY = 'HF5_YMIR_WHISPER_7404';
  const SWARM_CANARY = 'HF5_SWARM_7505';

  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-hf5-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const vaultMod = await import('../apps/observatory/server/vaultSession.mjs');
  const runtimeMod = await import('../apps/observatory/server/runtimeState.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  const { reindexWorldSemantics } = vaultMod;
  const { rt } = runtimeMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-HF5-PUB',
        title: 'HF5 Public Anchor',
        sig: 'CPT',
        type: 'CPT',
        tags: ['public', 'hf5'],
        content: 'Open public anchor for Hotfix 5.',
        fields: { summary: 'Open public anchor.' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-LOC-HF5-VAULT',
        title: `HF5 Sealed Vault ${VAULT_CANARY}`,
        sig: 'LOC',
        type: 'LOC',
        tags: ['restricted', 'hf5'],
        content: `Sealed container ${VAULT_CANARY}.`,
        fields: { summary: `Sealed ${VAULT_CANARY}`, secret_note: SWARM_CANARY },
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-REF-HF5-CHILD',
        title: 'HF5 Sealed Child',
        sig: 'DOC',
        type: 'DOC',
        tags: ['hf5'],
        content: `Descendant secret ${CHILD_CANARY}.`,
        fields: { summary: `Descendant ${CHILD_CANARY}` },
      },
    });
    engine.store.getWorld('default').links.push({
      id: 'hf5-link-contains-child',
      sourceNuid: 'ODIN-LOC-HF5-VAULT',
      targetNuid: 'ODIN-REF-HF5-CHILD',
      relationshipType: 'contains',
      direction: 'forward',
      axis: 'composition',
      weightMilli: 1000,
    });
    engine.commands.whisper.raise({
      id: 'whisper:ymir:hf5',
      actor: 'ymir:organ',
      targetNuid: 'ODIN-CPT-HF5-PUB',
      message: `[YMIR] proposal="p-hf5" | mode="propose_only" | status="pending" | version="v1" | question="Ymir internal thought ${YMIR_WHISPER_CANARY}."`,
    });
    reindexWorldSemantics(true);

    // Creator seeds raw text, focal sealed card, swarm state, and chat history
    rt.state.rawText = `Creator confidential draft ${RAW_INGEST_CANARY}`;
    rt.state.focalNuid = 'ODIN-LOC-HF5-VAULT';

    const crTask = await httpRequest(baseUrl, '/api/tasks', {
      method: 'POST',
      body: { goal: 'Audit HF5 public anchor', role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crTask.status, 200);
    const taskNuid = crTask.json?.task?.nuid ?? crTask.json?.tasks?.[0]?.nuid;
    assert.ok(taskNuid, 'Expected creator task creation to return a task NUID');

    const crSwarm = await httpRequest(baseUrl, '/api/swarm', {
      method: 'POST',
      body: {
        focalNuid: 'ODIN-LOC-HF5-VAULT',
        goalSummary: `Inspect ${SWARM_CANARY}`,
        role: 'creator',
        observer: 'creator:odin',
      },
    });
    assert.equal(crSwarm.status, 200);

    const crChat = await httpRequest(baseUrl, '/api/chat', {
      method: 'POST',
      body: { message: 'Hello Odin HF5 creator turn', role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crChat.status, 200);
    const crHistBefore = await httpRequest(baseUrl, '/api/chat/history?role=creator&observer=creator:odin');
    assert.equal(crHistBefore.status, 200);
    const crTurnCountBefore = crHistBefore.json?.turns?.length ?? 0;
    assert.ok(crTurnCountBefore >= 2);

    // 1. /api/tasks GET, POST, and POST /api/tasks/:id/pause enforce creator role
    for (const ncRole of ['external', 'writing-assistant']) {
      const qs = `role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`;
      assert.equal((await httpRequest(baseUrl, `/api/tasks?${qs}`)).status, 403, `${ncRole} GET /api/tasks`);
      assert.equal(
        (await httpRequest(baseUrl, '/api/tasks', { method: 'POST', body: { goal: 'Sneak task', role: ncRole } })).status,
        403,
        `${ncRole} POST /api/tasks`,
      );
      assert.equal(
        (await httpRequest(baseUrl, `/api/tasks/${encodeURIComponent(taskNuid)}/pause`, { method: 'POST', body: { role: ncRole } })).status,
        403,
        `${ncRole} POST /api/tasks/:id/pause`,
      );
    }
    assert.equal((await httpRequest(baseUrl, '/api/tasks?role=creator')).status, 200);

    // 2. Remaining newly gated routes return 403 for non-creators
    const gatedGets = [
      '/api/concepts/staged',
      '/api/sleep-cycle/status',
      '/api/sleep-cycle/telemetry',
      '/api/chat/history',
      '/api/errors',
      '/api/diagnostics/ai-report',
      '/api/ingest/progress',
    ];
    const gatedPosts = [
      ['/api/swarm', { focalNuid: 'ODIN-CPT-HF5-PUB' }],
      ['/api/valkyrie/fork', { focalNuid: 'ODIN-CPT-HF5-PUB' }],
      ['/api/concepts/scan', {}],
      ['/api/sleep-cycle', { action: 'status' }],
      ['/api/sleep-cycle/compounding', { questions: ['HF5?'] }],
      ['/api/synthesis/ingest-thought', { text: 'Sneak thought' }],
      ['/api/synthesis/run', { commitMode: 'stage' }],
      ['/api/norn/learn', {}],
      ['/api/norn/plan', { execute: true }],
      ['/api/reconcile/scan', {}],
      ['/api/huginn/infuse', { tag: '#tension', ppm: 100000 }],
      ['/api/ingest', { rawText: 'Sneak ingest' }],
      ['/api/files/load', { files: [] }],
      ['/api/whispers/scan', {}],
      ['/api/whispers/queue', { action: 'status' }],
      ['/api/learn-concept', { term: 'sneakterm' }],
      ['/api/chat/clear', {}],
      ['/api/errors/report', { message: 'sneak' }],
      ['/api/diagnostics/ai-report', { userNote: 'sneak' }],
      ['/api/vault/snapshot-diff', {}],
      ['/api/jobs/stop', {}],
      ['/api/lorescript/run', { source: '@QUERY:recall("HF5")', apply: true }],
      ['/api/lorescript/run', { source: '@QUERY:recall("HF5")', saveAsSkill: true }],
    ];
    for (const ncRole of ['external', 'writing-assistant']) {
      for (const p of gatedGets) {
        const res = await httpRequest(baseUrl, `${p}?role=${encodeURIComponent(ncRole)}`);
        assert.equal(res.status, 403, `${ncRole} GET ${p} must return 403 (got ${res.status})`);
      }
      for (const [p, payload] of gatedPosts) {
        const res = await httpRequest(baseUrl, p, {
          method: 'POST',
          body: { ...payload, role: ncRole, observer: `${ncRole}:probe` },
        });
        assert.equal(res.status, 403, `${ncRole} POST ${p} must return 403 (got ${res.status})`);
      }
      // Read-only Norn planning stays allowed
      assert.equal(
        (await httpRequest(baseUrl, '/api/norn/plan', { method: 'POST', body: { execute: false, role: ncRole } })).status,
        200,
        `${ncRole} read-only /api/norn/plan must stay 200`,
      );
      assert.equal(
        (await httpRequest(baseUrl, '/api/norn/learn', { method: 'POST', body: { planOnly: true, role: ncRole } })).status,
        200,
        `${ncRole} read-only /api/norn/learn planOnly must stay 200`,
      );
    }

    // 3. POST /api/lorescript/run read-only @QUERY:recall filters sealed/descendant hits for non-creators
    const lsQuery = `@QUERY:recall("${CHILD_CANARY}", 5)`;
    for (const ncRole of ['external', 'writing-assistant']) {
      const lsRes = await httpRequest(baseUrl, '/api/lorescript/run', {
        method: 'POST',
        body: { source: lsQuery, apply: false, role: ncRole, observer: `${ncRole}:probe` },
      });
      assert.equal(lsRes.status, 200);
      const recallJson = JSON.stringify((lsRes.json?.recallResults ?? []).flatMap((r) => r.hits ?? []));
      assert.equal(recallJson.includes('ODIN-REF-HF5-CHILD'), false, `${ncRole} lorescript recall leaked child nuid`);
      assert.equal(recallJson.includes(CHILD_CANARY), false, `${ncRole} lorescript recall leaked child canary`);
    }
    const crLs = await httpRequest(baseUrl, '/api/lorescript/run', {
      method: 'POST',
      body: { source: lsQuery, apply: false, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(crLs.status, 200);
    assert.ok(
      JSON.stringify((crLs.json?.recallResults ?? []).flatMap((r) => r.hits ?? [])).includes('ODIN-REF-HF5-CHILD'),
      'creator must see child in lorescript recall',
    );

    // 4. POST /api/chat read-only recall, blocked creator tools, and no history append for non-creators
    const taskCountBefore = (await httpRequest(baseUrl, '/api/tasks?role=creator')).json?.tasks?.length ?? 0;
    const chatRecall = await httpRequest(baseUrl, '/api/chat', {
      method: 'POST',
      body: { message: `@QUERY:recall("${CHILD_CANARY}", 5)`, role: 'external', observer: 'external:probe', useLoopbackModel: false },
    });
    assert.equal(chatRecall.status, 200);
    assert.equal(
      JSON.stringify((chatRecall.json?.loreScriptResult?.recallMatches ?? []).flatMap((r) => r.hits ?? [])).includes('ODIN-REF-HF5-CHILD'),
      false,
      'external chat @QUERY:recall leaked sealed child',
    );
    const chatCreateTask = await httpRequest(baseUrl, '/api/chat', {
      method: 'POST',
      body: { message: 'create a task investigate secret vault', role: 'external', observer: 'external:probe', useLoopbackModel: false },
    });
    assert.equal(chatCreateTask.status, 200);
    const chatSleep = await httpRequest(baseUrl, '/api/chat', {
      method: 'POST',
      body: { message: 'run sleep cycle', role: 'writing-assistant', observer: 'assistant:probe', useLoopbackModel: false },
    });
    assert.equal(chatSleep.status, 200);
    assert.equal((await httpRequest(baseUrl, '/api/tasks?role=creator')).json?.tasks?.length ?? 0, taskCountBefore, 'non-creator chat must not create tasks');
    const crHistAfter = await httpRequest(baseUrl, '/api/chat/history?role=creator&observer=creator:odin');
    assert.equal(crHistAfter.json?.turns?.length ?? 0, crTurnCountBefore, 'non-creator chat must not append to creator chat history');

    // 5. GET /api/state scrubs creator-only artifacts, focal sealed card, and Ymir whispers for non-creators
    for (const ncRole of ['external', 'writing-assistant']) {
      const st = await httpRequest(baseUrl, `/api/state?role=${encodeURIComponent(ncRole)}&observer=${encodeURIComponent(`${ncRole}:probe`)}`);
      assert.equal(st.status, 200);
      assert.equal(st.json?.rawText, '', `${ncRole} /api/state rawText must be empty`);
      assert.equal(st.json?.textacy, null, `${ncRole} /api/state textacy must be null`);
      assert.equal(st.json?.swarm, null, `${ncRole} /api/state swarm must be null`);
      assert.equal(st.json?.cognitiveOrgans, null, `${ncRole} /api/state cognitiveOrgans must be null`);
      assert.equal(st.json?.pipelineTrace?.length ?? 0, 0, `${ncRole} /api/state pipelineTrace must be empty`);
      assert.equal(st.text.includes(VAULT_CANARY), false, `${ncRole} /api/state leaked vault canary`);
      assert.equal(st.text.includes(CHILD_CANARY), false, `${ncRole} /api/state leaked child canary`);
      assert.equal(st.text.includes(RAW_INGEST_CANARY), false, `${ncRole} /api/state leaked rawText canary`);
      assert.equal(st.text.includes(YMIR_WHISPER_CANARY), false, `${ncRole} /api/state leaked Ymir whisper canary`);
      assert.equal(st.text.includes(SWARM_CANARY), false, `${ncRole} /api/state leaked swarm canary`);
    }
    const crState = await httpRequest(baseUrl, '/api/state?role=creator&observer=creator:odin');
    assert.equal(crState.status, 200);
    assert.ok(crState.json?.cognitiveOrgans !== null, 'creator must still see cognitiveOrgans');
    assert.ok(crState.text.includes(RAW_INGEST_CANARY), 'creator must still see rawText');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('8. PR1 regression: learnedConcept, card change history, cold-storage, MCP ymir/changes, heap guard, 400 validation, and vaultStatus counts', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr1-audit-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  const { gatherInwardMentionsForTerm } = await import('../apps/observatory/server/whispersAndInward.mjs');
  const { rt, DEFAULT_SLEEP_HEAP_GUARD_MB, V8_HEAP_LIMIT_MB } = await import('../apps/observatory/server/runtimeState.mjs');

  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Switch to clean isolated workspace
    const wsRes = await httpRequest(baseUrl, '/api/workspaces/new', {
      method: 'POST',
      body: { name: 'PR1 Audit', id: 'pr1-audit', role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(wsRes.status, 200);

    const SEAL_BOX_CANARY = 'PR1-SEAL-BOX-77';
    const SEAL_CHILD_CANARY = 'PR1-SEAL-CHILD-88';
    const COLD_ORD_CANARY = 'PR1-COLD-ORD-55';
    const SEX_FIELD_CANARY = 'PR1-SEX-DIFF-99';

    // Create public card with sex_* field history, sealed box + composition child, and ordinary cold-storage card
    const pubUpsert = await httpRequest(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        nuid: 'ODIN-CPT-PR1PUB-FE-SYD',
        title: 'Public Relay',
        sig: 'CPT',
        type: 'CPT',
        content: 'Public relay handles normal telemetry.',
        fields: { sex_secret_token: SEX_FIELD_CANARY, status: 'active' },
      },
    });
    assert.equal(pubUpsert.status, 200);

    const boxUpsert = await httpRequest(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        nuid: 'ODIN-LOC-PR1BOX-FE-SYD',
        title: 'Obsidian Archive',
        sig: 'LOC',
        type: 'LOC',
        content: `Obsidian Archive holds ${SEAL_BOX_CANARY}.`,
        boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Restricted' },
      },
    });
    assert.equal(boxUpsert.status, 200);

    const childUpsert = await httpRequest(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        nuid: 'ODIN-REF-PR1CHL-FE-SYD',
        title: 'Cipher Ledger',
        sig: 'REF',
        type: 'REF',
        content: `Cipher Ledger defines ${SEAL_CHILD_CANARY}.`,
        tags: ['pr1-secret-tag'],
      },
    });
    assert.equal(childUpsert.status, 200);

    const linkRes = await httpRequest(baseUrl, '/api/core/link', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        id: 'lnk-pr1-comp',
        sourceNuid: 'ODIN-LOC-PR1BOX-FE-SYD',
        targetNuid: 'ODIN-REF-PR1CHL-FE-SYD',
        relationshipType: 'contains',
        direction: 'forward',
        axis: 'composition',
      },
    });
    assert.equal(linkRes.status, 200);

    const coldUpsert = await httpRequest(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        nuid: 'ODIN-CPT-PR1CLD-FE-SYD',
        title: 'Archived Sensor',
        sig: 'CPT',
        type: 'CPT',
        content: `Archived Sensor recorded ${COLD_ORD_CANARY}.`,
        fields: { cold_storage: 'true' },
      },
    });
    assert.equal(coldUpsert.status, 200);

    const coldTagUpsert = await httpRequest(baseUrl, '/api/core/card', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        nuid: 'ODIN-CPT-PR1CLDT-FE-SYD',
        title: 'Dormant Beacon',
        sig: 'CPT',
        type: 'CPT',
        content: 'Dormant Beacon recorded PR1-COLD-STATUS-66.',
        tags: ['cold-storage'],
        fields: { status: 'cold' },
      },
    });
    assert.equal(coldTagUpsert.status, 200);

    // 1. P0: /api/chat "What is <sealed/descendant title>?" must not leak into learnedConcept; gatherInwardMentionsForTerm fails closed
    const world = rt.state.engine.store.getWorld('default');
    assert.deepEqual(
      gatherInwardMentionsForTerm(world, 'Cipher Ledger', ''),
      [],
      'gatherInwardMentionsForTerm must fail closed to external when observer/role omitted',
    );
    for (const ncRole of ['external', 'writing-assistant']) {
      for (const qTitle of ['Obsidian Archive', 'Cipher Ledger']) {
        const cRes = await httpRequest(baseUrl, '/api/chat', {
          method: 'POST',
          body: {
            message: `What is ${qTitle}?`,
            role: ncRole,
            observer: `${ncRole}:probe`,
            backendMode: 'odin-direct',
            useLoopbackModel: false,
          },
        });
        assert.equal(cRes.status, 200);
        const lcText = JSON.stringify(cRes.json?.learnedConcept ?? null);
        assert.equal(lcText.includes(SEAL_BOX_CANARY), false, `${ncRole} learnedConcept leaked sealed box canary`);
        assert.equal(lcText.includes(SEAL_CHILD_CANARY), false, `${ncRole} learnedConcept leaked sealed child canary`);
        assert.equal(lcText.includes('ODIN-REF-PR1CHL-FE-SYD'), false, `${ncRole} learnedConcept leaked child NUID`);
        assert.equal(lcText.includes('pr1-secret-tag'), false, `${ncRole} learnedConcept leaked child tag`);
      }
    }

    // 2. P1: GET /api/core/card scrubs sex_* from changes[].fieldDiffs and changes[].touchedKeys when shadowEnabled is false without mutating journal
    const cardGetHidden = await httpRequest(baseUrl, '/api/core/card?nuid=ODIN-CPT-PR1PUB-FE-SYD&role=creator');
    assert.equal(cardGetHidden.status, 200);
    assert.equal(cardGetHidden.text.includes(SEX_FIELD_CANARY), false, 'GET /api/core/card must scrub sex_* fieldDiffs when shadowEnabled=false');
    assert.equal(cardGetHidden.text.includes('sex_secret_token'), false, 'GET /api/core/card must scrub sex_* from changes[].touchedKeys when shadowEnabled=false');
    await httpRequest(baseUrl, '/api/core/settings', {
      method: 'POST',
      body: { role: 'creator', shadowEnabled: true },
    });
    const cardGetShadowOn = await httpRequest(baseUrl, '/api/core/card?nuid=ODIN-CPT-PR1PUB-FE-SYD&role=creator');
    assert.equal(cardGetShadowOn.text.includes(SEX_FIELD_CANARY), true, 'Journal must remain intact when shadowEnabled=true');
    assert.equal(cardGetShadowOn.text.includes('sex_secret_token'), true, 'Journal touchedKeys must remain intact when shadowEnabled=true');
    await httpRequest(baseUrl, '/api/core/settings', {
      method: 'POST',
      body: { role: 'creator', shadowEnabled: false },
    });

    // 3. P1: Ordinary non-sealed cold-storage cards (cold_storage=true, status=cold, cold-storage tag) hidden from non-creators on /api/cold-storage and chat evidencePacket
    for (const ncRole of ['external', 'writing-assistant']) {
      const cs = await httpRequest(baseUrl, `/api/cold-storage?q=${encodeURIComponent(COLD_ORD_CANARY)}&role=${encodeURIComponent(ncRole)}`);
      assert.equal(cs.status, 200);
      assert.equal(cs.json?.count, 0, `${ncRole} /api/cold-storage must return 0 for non-creators`);
      const chatCold = await httpRequest(baseUrl, '/api/chat', {
        method: 'POST',
        body: {
          message: `Summarize Archived Sensor ${COLD_ORD_CANARY} and Dormant Beacon PR1-COLD-STATUS-66`,
          role: ncRole,
          observer: `${ncRole}:probe`,
          backendMode: 'odin-direct',
          useLoopbackModel: false,
        },
      });
      assert.equal(chatCold.status, 200);
      const evText = JSON.stringify(chatCold.json?.evidencePacket ?? null);
      assert.equal(evText.includes(COLD_ORD_CANARY), false, `${ncRole} evidencePacket leaked cold_storage=true card`);
      assert.equal(evText.includes('PR1-COLD-STATUS-66'), false, `${ncRole} evidencePacket leaked status=cold / cold-storage tag card`);
    }
    const csCreator = await httpRequest(baseUrl, `/api/cold-storage?q=${encodeURIComponent(COLD_ORD_CANARY)}&role=creator`);
    assert.equal(csCreator.status, 200);
    assert.equal(csCreator.json?.count, 1, 'creator must still see cold-storage card');

    // 4. P1: MCP odin_cortex ymir_status gate + odin_mimir changes batch provenance filter
    const mcpSession = createHeadlessOdinSession({ dataDir: tmpDataDir, readOnly: false });
    try {
      mcpSession.switchWorkspace('pr1-audit');
      const mcp = createOdinMcpServer(mcpSession);
      const callMcp = (id, name, args) =>
        mcp.router.handleMessage({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

      const ymirExt = await callMcp(801, 'odin_cortex', { action: 'ymir_status', asRole: 'external', asObserver: 'external:probe' });
      assert.equal(ymirExt.result.isError, true, 'odin_cortex ymir_status must reject external');
      const ymirWa = await callMcp(802, 'odin_cortex', { action: 'ymir_status', asRole: 'writing-assistant', asObserver: 'wa:probe' });
      assert.equal(ymirWa.result.isError, true, 'odin_cortex ymir_status must reject writing-assistant');
      const ymirCr = await callMcp(803, 'odin_cortex', { action: 'ymir_status', asRole: 'creator', asObserver: 'creator:odin' });
      assert.equal(ymirCr.result.isError, undefined, 'odin_cortex ymir_status must allow creator');

      await callMcp(804, 'odin_mimir', {
        action: 'upsert_card',
        asRole: 'creator',
        asObserver: 'creator:odin',
        nuid: 'ODIN-CPT-PR1MCP-FE-MCP',
        title: 'MCP Batch Probe',
        sig: 'CPT',
        content: 'Public MCP batch probe.',
        batchId: 'secret-creator-batch-99',
      });
      const chgExt = await callMcp(805, 'odin_mimir', { action: 'changes', asRole: 'external', asObserver: 'external:probe' });
      assert.equal(JSON.stringify(chgExt).includes('secret-creator-batch-99'), false, 'odin_mimir changes must redact batchId for non-creators');
      const chgCr = await callMcp(806, 'odin_mimir', { action: 'changes', asRole: 'creator', asObserver: 'creator:odin' });
      assert.equal(JSON.stringify(chgCr).includes('secret-creator-batch-99'), true, 'odin_mimir changes must preserve batchId for creator');
    } finally {
      mcpSession.close();
    }

    // 5. P1: DEFAULT_SLEEP_HEAP_GUARD_MB scales without fixed 78 MB ceiling
    assert.equal(DEFAULT_SLEEP_HEAP_GUARD_MB, Math.max(72, Math.round(V8_HEAP_LIMIT_MB * 0.78)));

    // 6. P1: HTTP 400 validation on /api/yggdrasil/plan & /api/refinery/export-v2
    const badYgg = await httpRequest(baseUrl, '/api/yggdrasil/plan', {
      method: 'POST',
      body: { creatorCode: 'R6', files: [{ name: 'a.md', content: 'hi' }] },
    });
    assert.equal(badYgg.status, 400, 'POST /api/yggdrasil/plan must reject non-alphabetic creatorCode with 400');
    const badRefinery = await httpRequest(baseUrl, '/api/refinery/export-v2', {
      method: 'POST',
      body: { episodes: 'not-an-array' },
    });
    assert.equal(badRefinery.status, 400, 'POST /api/refinery/export-v2 must reject non-array episodes with 400');

    // 7. P2: /api/state vaultStatus.cards/links reflect visible counts only for non-creators; REST v1 defaults omitted role to external
    const stCreator = await httpRequest(baseUrl, '/api/state?role=creator&observer=creator:odin');
    const stExt = await httpRequest(baseUrl, '/api/state?role=external&observer=external:probe');
    assert.ok(stExt.json.vaultStatus.cards < stCreator.json.vaultStatus.cards, 'non-creator vaultStatus.cards must exclude sealed cards');
    assert.ok(stExt.json.vaultStatus.links < stCreator.json.vaultStatus.links, 'non-creator vaultStatus.links must exclude restricted links');

    const restRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEAL_CHILD_CANARY, k: 5 },
    });
    assert.equal(restRecall.status, 200);
    assert.equal(restRecall.json?.data?.role, 'external', 'REST v1 omitted role must default strictly to external');
    assert.equal(restRecall.json?.data?.count, 0, 'REST v1 omitted role must return 0 hits on sealed child');
    assert.equal(JSON.stringify(restRecall.json?.data?.hits ?? []).includes(SEAL_CHILD_CANARY), false, 'REST v1 hits must not leak sealed child');
    assert.equal(JSON.stringify(restRecall.json?.data?.memories ?? []).includes(SEAL_CHILD_CANARY), false, 'REST v1 memories must not leak sealed child');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});




