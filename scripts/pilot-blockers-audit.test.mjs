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
} from '../packages/core/dist/index.js';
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
    assert.equal(waStateRes.text.includes(SEALED_CANARY), false, 'writing-assistant /api/state leaked sealed canary');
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
