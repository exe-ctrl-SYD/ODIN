// @target: /scripts/sidecar-v1-rest.test.mjs [new file] | @lang: javascript | @theory: Capability-Scoped REST Facade & Heimdall Regression Suite
// @intent: Verify /api/v1/openapi.json, all 7 /api/v1/sidecar/* endpoints, uniform envelopes, fail-closed role & anti-spoof clamping, opt-in ODIN_SIDECAR_TOKEN bearer auth, ODIN_BUILD_COMMIT, staged-only sleep, origin guards, and zero legacy /api/* or /mcp regressions.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SEALED_CANARY = 'CANARY_SIDECAR_SEALED_8842';
const EXPECTED_PATHS = [
  '/api/v1/sidecar/health',
  '/api/v1/sidecar/recall',
  '/api/v1/sidecar/context',
  '/api/v1/sidecar/ingest',
  '/api/v1/sidecar/lorescript',
  '/api/v1/sidecar/smart-actions',
  '/api/v1/sidecar/sleep',
];

function httpRequest(baseUrl, urlPath, { method = 'GET', body = null, rawBody = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = rawBody !== null ? rawBody : body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(payload !== null && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...(payload !== null ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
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

test('Sidecar REST v1 facade: OpenAPI 3.1, Heimdall anti-spoof, bearer auth, staged-only sleep & legacy parity', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-sidecar-v1-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;
  delete process.env.ODIN_SIDECAR_DEFAULT_ROLE;
  delete process.env.ODIN_BUILD_COMMIT;

  const serverMod = await import('../apps/observatory/server.mjs');
  const runtimeMod = await import('../apps/observatory/server/runtimeState.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  const { sleepCycleRunner } = runtimeMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-SC-PUB1',
        title: 'Sidecar Public Beacon',
        sig: 'CPT',
        type: 'CPT',
        tags: ['#verified', '#researcher'],
        content: 'Public beacon node visible to external observers.',
        fields: { summary: 'Open fact' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEC-SC-SEAL1',
        title: `Vault Key ${SEALED_CANARY}`,
        sig: 'SEC',
        type: 'SEC',
        tags: ['#leakage_risk', '#redacted_vault'],
        content: `Top secret payload ${SEALED_CANARY}.`,
        fields: { secret_val: SEALED_CANARY },
        boundary: {
          state: 'sealed',
          clearance: 'author-only',
          summaryDigest: 'Sealed secret',
        },
      },
    });

    // 1. OpenAPI 3.1.0 contract covering all 7 sidecar routes + bearerAuth
    const specRes = await httpRequest(baseUrl, '/api/v1/openapi.json');
    assert.equal(specRes.status, 200);
    assert.equal(specRes.json?.openapi, '3.1.0');
    assert.ok(specRes.json?.components?.securitySchemes?.bearerAuth);
    for (const expectedPath of EXPECTED_PATHS) {
      assert.ok(specRes.json?.paths?.[expectedPath], `Missing OpenAPI path ${expectedPath}`);
    }

    // 2. Health endpoint & ODIN_BUILD_COMMIT (no git shell-out)
    const healthDefault = await httpRequest(baseUrl, '/api/v1/sidecar/health');
    assert.equal(healthDefault.status, 200);
    assert.equal(healthDefault.json.ok, true);
    assert.equal(healthDefault.json.data.status, 'ok');
    assert.equal(healthDefault.json.data.version, '1.0.0');
    assert.equal(healthDefault.json.data.commit, 'unknown');
    assert.equal(healthDefault.json.data.mcpAvailable, true);
    assert.ok(healthDefault.json.data.vaultStatus.cards >= 2);
    assert.equal(typeof healthDefault.json.data.heapUsedMb, 'number');

    await withEnv({ ODIN_BUILD_COMMIT: '96df93c-test-sha' }, async () => {
      const healthSha = await httpRequest(baseUrl, '/api/v1/sidecar/health');
      assert.equal(healthSha.status, 200);
      assert.equal(healthSha.json.data.commit, '96df93c-test-sha');
    });

    // 3. Envelope errors: 400, 404, 405, 415
    const badRecall = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: '   ' },
    });
    assert.equal(badRecall.status, 400);
    assert.equal(badRecall.json.ok, false);
    assert.equal(badRecall.json.error.code, 'BAD_REQUEST');

    const unknownRoute = await httpRequest(baseUrl, '/api/v1/sidecar/does-not-exist');
    assert.equal(unknownRoute.status, 404);
    assert.equal(unknownRoute.json.ok, false);
    assert.equal(unknownRoute.json.error.code, 'NOT_FOUND');

    const wrongMethod = await httpRequest(baseUrl, '/api/v1/sidecar/health', { method: 'POST', body: {} });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.json.ok, false);
    assert.equal(wrongMethod.json.error.code, 'METHOD_NOT_ALLOWED');

    const badCtype = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      rawBody: 'query=hello',
      headers: { 'Content-Type': 'text/plain' },
    });
    assert.equal(badCtype.status, 415);
    assert.equal(badCtype.json.ok, false);
    assert.equal(badCtype.json.error.code, 'UNSUPPORTED_MEDIA_TYPE');

    // 4. Fail-closed Heimdall, default role, ODIN_SIDECAR_DEFAULT_ROLE override & anti-spoof
    const recallOmitted = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEALED_CANARY },
    });
    assert.equal(recallOmitted.status, 200);
    assert.equal(recallOmitted.json.ok, true);
    assert.equal(recallOmitted.json.data.role, 'external');
    assert.equal(recallOmitted.json.data.count, 0);
    assert.equal(JSON.stringify(recallOmitted.json.data.hits).includes(SEALED_CANARY), false);
    assert.equal(JSON.stringify(recallOmitted.json.data.memories).includes(SEALED_CANARY), false);

    const recallSpoof = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEALED_CANARY, role: 'player', observer: 'creator:spoof' },
    });
    assert.equal(recallSpoof.status, 200);
    assert.equal(recallSpoof.json.data.role, 'player');
    assert.equal(recallSpoof.json.data.observer, 'player:sidecar');
    assert.equal(recallSpoof.json.data.clampedFromEscalation, true);
    assert.equal(recallSpoof.json.data.count, 0);
    assert.equal(JSON.stringify(recallSpoof.json.data.hits).includes(SEALED_CANARY), false);
    assert.equal(JSON.stringify(recallSpoof.json.data.memories).includes(SEALED_CANARY), false);

    const recallInvalidRole = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: 'Sidecar Public', role: 'superadmin', observer: 'creator:odin' },
    });
    assert.equal(recallInvalidRole.status, 200);
    assert.equal(recallInvalidRole.json.data.role, 'external');
    assert.equal(recallInvalidRole.json.data.observer, 'external:sidecar');
    assert.equal(recallInvalidRole.json.data.clampedFromEscalation, true);

    await withEnv({ ODIN_SIDECAR_DEFAULT_ROLE: 'player' }, async () => {
      const recallEnvDefault = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
        method: 'POST',
        body: { query: 'Sidecar Public' },
      });
      assert.equal(recallEnvDefault.status, 200);
      assert.equal(recallEnvDefault.json.data.role, 'player');
      assert.equal(recallEnvDefault.json.data.observer, 'player:sidecar');
      assert.ok(recallEnvDefault.json.data.count >= 1);
      assert.equal(JSON.stringify(recallEnvDefault.json.data.hits).includes(SEALED_CANARY), false);
    });

    const recallCreator = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      body: { query: SEALED_CANARY, role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(recallCreator.status, 200);
    assert.ok(recallCreator.json.data.count >= 1);
    assert.ok(recallCreator.text.includes(SEALED_CANARY));

    // Context endpoint blocks sealed cards for non-creators & emits @RUNE_CONTEXT 1 for public cards
    const ctxBlocked = await httpRequest(baseUrl, '/api/v1/sidecar/context', {
      method: 'POST',
      body: { focalNuid: 'ODIN-SEC-SC-SEAL1', role: 'player', observer: 'creator:spoof' },
    });
    assert.equal(ctxBlocked.status, 404);
    assert.equal(ctxBlocked.json.ok, false);
    assert.equal(ctxBlocked.text.includes(SEALED_CANARY), false);

    const ctxPublic = await httpRequest(baseUrl, '/api/v1/sidecar/context', {
      method: 'POST',
      body: { focalNuid: 'ODIN-CPT-SC-PUB1', maxTokens: 512 },
    });
    assert.equal(ctxPublic.status, 200);
    assert.equal(ctxPublic.json.ok, true);
    assert.equal(ctxPublic.json.data.role, 'external');
    assert.equal(ctxPublic.json.data.allowed, true);
    assert.ok(ctxPublic.json.data.text.startsWith('@RUNE_CONTEXT 1'));
    assert.equal(ctxPublic.text.includes(SEALED_CANARY), false);

    // 5. Smart actions strictly read-only & role-filtered (#leakage_risk & #redacted_vault hidden from non-creators)
    const saQuery = new URLSearchParams({
      tags: '#leakage_risk,#redacted_vault,#researcher',
      blockers: 'unverified',
      observer: 'creator:spoof',
      role: 'player',
    }).toString();
    const saNonCreator = await httpRequest(baseUrl, `/api/v1/sidecar/smart-actions?${saQuery}`);
    assert.equal(saNonCreator.status, 200);
    assert.equal(saNonCreator.json.ok, true);
    assert.equal(saNonCreator.json.data.readOnly, true);
    assert.equal(saNonCreator.json.data.observer, 'player:sidecar');
    assert.equal(saNonCreator.json.data.clampedFromEscalation, true);
    assert.ok(saNonCreator.json.data.activePackDigest);
    assert.equal(
      saNonCreator.json.data.available.some((a) => a.safety?.privacyBoundary === 'sealed'),
      false,
    );
    assert.equal(saNonCreator.text.includes('audit_leakage_access_log'), false);
    assert.equal(saNonCreator.text.includes('enforce_sealed_barrier'), false);

    const saSealedCard = await httpRequest(
      baseUrl,
      '/api/v1/sidecar/smart-actions?cardNuid=ODIN-SEC-SC-SEAL1&role=external&observer=creator:spoof',
    );
    assert.equal(saSealedCard.status, 200);
    assert.equal(saSealedCard.json.data.cardVisible, false);
    assert.equal(saSealedCard.json.data.available.length, 0);
    assert.equal(saSealedCard.json.data.blocked.length, 0);

    const saCreatorQuery = new URLSearchParams({
      tags: '#leakage_risk,#redacted_vault',
      role: 'creator',
      observer: 'creator:odin',
    }).toString();
    const saCreator = await httpRequest(baseUrl, `/api/v1/sidecar/smart-actions?${saCreatorQuery}`);
    assert.equal(saCreator.status, 200);
    assert.ok(
      saCreator.json.data.available.some((a) => a.safety?.privacyBoundary === 'sealed'),
      'Creator must see sealed-privacy actions',
    );

    // 6. LoreScript compile/eval read-only by default (zero canon mutation)
    const hashBeforeLs = engine.queries.canonicalHash();
    const lsRes = await httpRequest(baseUrl, '/api/v1/sidecar/lorescript', {
      method: 'POST',
      body: {
        source: '@ACT:sidecar_probe { cost: 1; effects: probed }\n[[Alpha]]>>links_to>>[[Beta]]',
        role: 'external',
      },
    });
    assert.equal(lsRes.status, 200);
    assert.equal(lsRes.json.ok, true);
    assert.equal(lsRes.json.data.applied, false);
    assert.ok(Array.isArray(lsRes.json.data.actionsCompiled));
    assert.ok(Array.isArray(lsRes.json.data.diagnostics));
    assert.equal(engine.queries.canonicalHash(), hashBeforeLs, 'Read-only LoreScript eval must not mutate canon');

    // 7. Ingest role check (when token unset) & opt-in ODIN_SIDECAR_TOKEN bearer auth
    const ingestForbidden = await httpRequest(baseUrl, '/api/v1/sidecar/ingest', {
      method: 'POST',
      body: { rawText: 'External role should be rejected.' },
    });
    assert.equal(ingestForbidden.status, 403);
    assert.equal(ingestForbidden.json.ok, false);
    assert.equal(ingestForbidden.json.error.code, 'FORBIDDEN');

    const ingestNoToken = await httpRequest(baseUrl, '/api/v1/sidecar/ingest', {
      method: 'POST',
      body: {
        rawText: 'Helios Reactor cools coolant loops inside Sector Alpha.',
        sourceDoc: 'sidecar-test',
        role: 'creator',
        observer: 'creator:odin',
      },
    });
    assert.equal(ingestNoToken.status, 200);
    assert.equal(ingestNoToken.json.ok, true);
    assert.equal(ingestNoToken.json.data.sourceDoc, 'sidecar-test');

    await withEnv({ ODIN_SIDECAR_TOKEN: 's3cr3t-sidecar-token' }, async () => {
      const ingestMissing = await httpRequest(baseUrl, '/api/v1/sidecar/ingest', {
        method: 'POST',
        body: { rawText: 'Unauthorized note.', role: 'creator' },
      });
      assert.equal(ingestMissing.status, 401);
      assert.equal(ingestMissing.json.error.code, 'UNAUTHORIZED');

      const ingestWrong = await httpRequest(baseUrl, '/api/v1/sidecar/ingest', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
        body: { rawText: 'Unauthorized note.', role: 'creator' },
      });
      assert.equal(ingestWrong.status, 401);

      const sleepMissing = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
        method: 'POST',
        body: { role: 'creator' },
      });
      assert.equal(sleepMissing.status, 401);

      const sleepWrong = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
        body: { role: 'creator' },
      });
      assert.equal(sleepWrong.status, 401);

      const lsApplyMissing = await httpRequest(baseUrl, '/api/v1/sidecar/lorescript', {
        method: 'POST',
        body: { source: '[[Gamma]]>>links_to>>[[Delta]]', apply: true, role: 'creator' },
      });
      assert.equal(lsApplyMissing.status, 401);

      const ingestValid = await httpRequest(baseUrl, '/api/v1/sidecar/ingest', {
        method: 'POST',
        headers: { Authorization: 'Bearer s3cr3t-sidecar-token' },
        body: {
          rawText: 'Polaris Array monitors orbital telemetry inside Station Zero.',
          sourceDoc: 'sidecar-auth-test',
          role: 'creator',
        },
      });
      assert.equal(ingestValid.status, 200);
      assert.equal(ingestValid.json.ok, true);

      // 8. Sleep route runs strictly staged-only even if global runner policy was auto-high-confidence
      const prevPolicy = sleepCycleRunner.commitPolicy;
      sleepCycleRunner.commitPolicy = 'auto-high-confidence';
      const hashBeforeSleep = engine.queries.canonicalHash();
      try {
        const sleepValid = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
          method: 'POST',
          headers: { Authorization: 'Bearer s3cr3t-sidecar-token' },
          body: { role: 'creator' },
        });
        assert.equal(sleepValid.status, 200);
        assert.equal(sleepValid.json.ok, true);
        assert.equal(sleepValid.json.data.commitPolicy, 'stage');
        assert.equal(typeof sleepValid.json.data.stepAction, 'string');
        assert.equal(typeof sleepValid.json.data.appliedCount, 'number');
        assert.equal(typeof sleepValid.json.data.stagedCount, 'number');
        assert.equal(engine.queries.canonicalHash(), hashBeforeSleep, 'Staged-only sleep must not silently commit canon');
        assert.equal(sleepCycleRunner.commitPolicy, 'auto-high-confidence', 'Must restore prior sleepCycleRunner policy');
      } finally {
        sleepCycleRunner.commitPolicy = prevPolicy;
      }
    });

    // 9. Origin / Host security guards return 403
    const badHost = await httpRequest(baseUrl, '/api/v1/sidecar/health', {
      headers: { Host: 'evil.example.com' },
    });
    assert.equal(badHost.status, 403);

    const crossOrigin = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      headers: { Origin: 'https://evil.example.com' },
      body: { query: 'Sidecar' },
    });
    assert.equal(crossOrigin.status, 403);

    const crossSite = await httpRequest(baseUrl, '/api/v1/sidecar/recall', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' },
      body: { query: 'Sidecar' },
    });
    assert.equal(crossSite.status, 403);

    // 10. Zero legacy regressions on /api/health, /api/tags/behaviors, and /mcp
    const legacyHealth = await httpRequest(baseUrl, '/api/health');
    assert.equal(legacyHealth.status, 200);
    assert.equal(legacyHealth.json.ok, true);
    assert.equal(typeof legacyHealth.json.heapUsedMb, 'number');
    assert.equal(legacyHealth.json.data, undefined, 'Legacy /api/health response shape must stay unwrapped');

    const legacyTags = await httpRequest(baseUrl, '/api/tags/behaviors?role=external');
    assert.equal(legacyTags.status, 200);
    assert.equal(legacyTags.json.ok, true);
    assert.ok(Array.isArray(legacyTags.json.bundles));
    assert.equal(legacyTags.json.data, undefined, 'Legacy /api/tags/behaviors shape must stay unwrapped');

    const legacyMcp = await httpRequest(baseUrl, '/mcp', {
      method: 'POST',
      headers: { Accept: 'application/json, text/event-stream', 'Mcp-Session-Id': 'sidecar-parity-1' },
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'sidecar-v1-test', version: '1.0.0' },
        },
      },
    });
    assert.equal(legacyMcp.status, 200);
    assert.equal(legacyMcp.json?.result?.serverInfo?.name, 'odin-cognition');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
