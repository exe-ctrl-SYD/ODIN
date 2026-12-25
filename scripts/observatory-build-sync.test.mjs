// @target: /scripts/observatory-build-sync.test.mjs [new file] | @lang: javascript | @theory: End-to-End MCP Telemetry, Heimdall Isolation & Build Sync Verification
// @intent: Verify the updated main Observatory surfaces real Phases 0-7 build status, live MCP tool-call telemetry (Box & Lid audit), Doctor/Probe/Proof/ROM/Snapshot endpoints, 6/6 Core Self-Tests, zero sealed canary leakage, and updated Rune/185-file copy without altering the 7-workspace layout.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SEALED_CANARY = 'CANARY_BUILD_SYNC_9921';

function requestJson(baseUrl, urlPath, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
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
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Observatory build sync: real MCP telemetry, Phases 0-7 endpoints, 6/6 self-tests & Heimdall zero-leak', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-obs-sync-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Seed one public card + one sealed canary card
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-SYNC-PUB1',
        title: 'Odin Build Sync Node',
        sig: 'CPT',
        type: 'CPT',
        tags: ['sync'],
        content: 'Verified observable note for live MCP search.',
        fields: { summary: 'Open fact' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEC-SYNC-CAN1',
        title: `Secret ${SEALED_CANARY}`,
        sig: 'SEC',
        type: 'SEC',
        tags: ['secret'],
        content: `Hidden body containing ${SEALED_CANARY}.`,
        fields: { secret_val: SEALED_CANARY },
        boundary: {
          state: 'sealed',
          clearance: 'author-only',
          summaryDigest: 'Sealed item',
        },
      },
    });

    // 2. Verify updated HTML copy & preserved 7-workspace layout
    const html = await requestJson(baseUrl, '/');
    assert.equal(html.status, 200);
    assert.equal(html.text.includes('148 files'), false, 'Stale "148 files" copy should be removed');
    assert.equal(html.text.includes('20 Odin test suites'), false, 'Stale "20 Odin test suites" copy should be removed');
    assert.ok(html.text.includes('186 core files'));
    assert.ok(html.text.includes('Rune v5.1'));
    assert.ok(html.text.includes('id="metric-telemetry"'));
    assert.ok(html.text.includes('id="mon-telemetry-card"'));
    assert.ok(html.text.includes('id="mon-rom-mcp-card"'));
    assert.ok(html.text.includes('id="mon-doctor-proof-card"'));

    // 3. Real JSON-RPC 2.0 calls over /mcp (proves real AI MCP usage & live telemetry capture)
    const mcpInit = await requestJson(baseUrl, '/mcp', {
      method: 'POST',
      headers: { Accept: 'application/json, text/event-stream', 'Mcp-Session-Id': 'sync-test-1' },
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'sync-test', version: '1.0.0' },
        },
      },
    });
    assert.equal(mcpInit.status, 200);

    const mcpSearch = await requestJson(baseUrl, '/mcp', {
      method: 'POST',
      headers: { Accept: 'application/json, text/event-stream', 'Mcp-Session-Id': 'sync-test-1' },
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'odin_huginn',
          arguments: { action: 'search', query: 'Odin Build Sync', asObserver: 'external:untrusted', asRole: 'npc-agent' },
        },
      },
    });
    assert.equal(mcpSearch.status, 200);
    assert.equal(mcpSearch.text.includes(SEALED_CANARY), false);

    // 4. Live MCP self-test endpoint
    const mcpSelf = await requestJson(baseUrl, '/api/mcp/selftest', { method: 'POST', body: {} });
    assert.equal(mcpSelf.status, 200);
    assert.equal(mcpSelf.json.ok, true, JSON.stringify(mcpSelf.json.checks));
    assert.equal(mcpSelf.json.checks.length, 5);
    assert.equal(mcpSelf.text.includes(SEALED_CANARY), false);

    // 5. Verify /api/mcp/status and /api/telemetry/live recorded REAL MCP tool calls + Box/Lid audit
    const mcpStatus = await requestJson(baseUrl, '/api/mcp/status');
    assert.equal(mcpStatus.status, 200);
    assert.ok(mcpStatus.json.stats.totalCalls >= 4, `Expected >=4 MCP tool calls, got ${mcpStatus.json.stats.totalCalls}`);
    assert.ok(mcpStatus.json.stats.boxLidDiscipline.lidAndContextCalls >= 2);
    assert.equal(mcpStatus.text.includes(SEALED_CANARY), false);

    const liveTel = await requestJson(baseUrl, '/api/telemetry/live?filter=mcp');
    assert.equal(liveTel.status, 200);
    assert.ok(liveTel.json.kpis.mcpTotalCalls >= 4);
    assert.ok(liveTel.json.events.some((e) => e.source === 'mcp'));
    assert.equal(liveTel.text.includes(SEALED_CANARY), false);

    // 6. Verify Doctor, Phase 7 Probe, Proof Demo, ROM, Snapshot Diff, Pantheon & 6/6 Self-Tests
    const pantheon = await requestJson(baseUrl, '/api/core/pantheon');
    assert.equal(pantheon.status, 200);
    assert.ok(pantheon.json.pantheonCount >= 26);
    assert.ok(pantheon.json.liveOrganCount >= 24);
    assert.equal(pantheon.json.optInOrganCount, 2);
    assert.ok(pantheon.json.mcpTotalCalls >= 4);

    const doctor = await requestJson(baseUrl, '/api/doctor');
    assert.equal(doctor.status, 200);
    assert.equal(doctor.json.report.ok, true);

    const probe = await requestJson(baseUrl, '/api/organs/phase7-probe');
    assert.equal(probe.status, 200);
    assert.equal(probe.json.probe.ok, true);
    assert.ok(probe.json.liveOrgans, 'Expected liveOrgans telemetry on phase7-probe');
    assert.equal(probe.json.liveOrgans.manifestCounts.live, 24);
    assert.equal(probe.json.liveOrgans.manifestCounts.optIn, 2);
    assert.equal(probe.json.liveOrgans.ratatoskrActive, false);

    const proof = await requestJson(baseUrl, '/api/proof-demo/run', { method: 'POST', body: {} });
    assert.equal(proof.status, 200);
    assert.equal(proof.json.scorecard.odinPassed, 4);
    assert.equal(proof.text.includes('CANARY_SEALED_KEY_9917'), false);
    assert.equal(proof.text.includes(SEALED_CANARY), false);

    const rom = await requestJson(baseUrl, '/api/rom/status');
    assert.equal(rom.status, 200);
    assert.equal(rom.json.secretPayloadsExposed, false);

    const diff = await requestJson(baseUrl, '/api/vault/snapshot-diff', { method: 'POST', body: {} });
    assert.equal(diff.status, 200);
    assert.equal(diff.json.diff.equal, true);
    assert.equal(diff.text.includes(SEALED_CANARY), false);

    const selfTest = await requestJson(baseUrl, '/api/diagnostics/selftest', { method: 'POST', body: {} });
    assert.equal(selfTest.status, 200);
    assert.equal(selfTest.json.result.ok, true, JSON.stringify(selfTest.json.result.checks));
    assert.equal(selfTest.json.result.total, 6);
    assert.ok(selfTest.json.result.checks.some((c) => c.id === 'phase7-organs' && c.ok));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
