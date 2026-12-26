// @target: /scripts/mcp-hardening-fixes.test.mjs | @lang: javascript | @theory: Neuro-Cognitive Verification & Epistemic Security
// @intent: Regression suite guarding MCP hardening fixes: upsert_card update/undo, @BAYES semicolon syntax (D12), blob dedup & vault hash cache, HTTP /mcp unified sessions, dual-mode bridge auth + non-hang errors + stdio EOF drain, and --read-only mount_organ + mount_cartridge containment.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  attachStdioTransport,
  createHeadlessOdinSession,
  createMcpProtocolRouter,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';
import { createEngine } from '../packages/core/dist/index.js';
import {
  hashWorldVaultContent,
  loadWorldVaultFromDisk,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'packages/mcp/dist/cli.js');
const SERVER_PATH = path.join(REPO_ROOT, 'apps/observatory/server.mjs');

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

async function waitForHealth(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test('Hardening 1: odin_mimir(upsert_card) commits updates to existing ingested cards and undoes cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h1-upsert-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'caller', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const ingest = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'Outage Report',
      prose: 'On Tuesday, the Primary Queue Broker ran out of heap space. Engineers traced the outage to Telemetry Relay.',
    });
    assert.equal(ingest.result.structuredContent.ok, true);

    const createdEntityCard = [...session.getWorld().cards.values()].find(
      (c) => !c.deleted && c.title !== 'Yggdrasil Root Anchor' && c.title !== 'Outage Report' && !(c.tags ?? []).includes('yggdrasil-passage'),
    );
    assert.ok(createdEntityCard, 'Expected ingest to create at least one entity card');
    const entityTitle = createdEntityCard.title;

    const beforeLid = await callTool(mcp, 2, 'odin_huginn', {
      action: 'lid',
      entity: entityTitle,
    });
    assert.equal(beforeLid.result.structuredContent.ok, true);
    const beforeSig = beforeLid.result.structuredContent.lid.sig;
    const beforeSummary = beforeLid.result.structuredContent.lid.summary;
    const nextSig = beforeSig === 'SYS' ? 'CPT' : 'SYS';

    const updated = await callTool(mcp, 3, 'odin_mimir', {
      action: 'upsert_card',
      title: entityTitle,
      sig: nextSig,
      summary: 'Updated broker summary with explicit TBD field.',
      content: 'Updated broker prose verifying card.update applies immediately.',
      fields: { backup_socket_buffer: '[TBD]' },
      batchId: 'hardening-upsert-1',
    });
    assert.equal(updated.result.structuredContent.ok, true);
    assert.equal(updated.result.structuredContent.created, false);

    const afterLid = await callTool(mcp, 4, 'odin_huginn', {
      action: 'lid',
      entity: entityTitle,
    });
    assert.equal(afterLid.result.structuredContent.lid.sig, nextSig);
    assert.equal(afterLid.result.structuredContent.lid.summary, 'Updated broker summary with explicit TBD field.');
    assert.ok(afterLid.result.structuredContent.lid.tbdCount >= 1, `Expected tbdCount >= 1, got ${afterLid.result.structuredContent.lid.tbdCount}`);

    const afterOpen = await callTool(mcp, 5, 'odin_huginn', {
      action: 'open',
      entity: entityTitle,
    });
    assert.match(afterOpen.result.content[0].text, /Updated broker prose verifying card\.update applies immediately\./);

    const undone = await callTool(mcp, 6, 'odin_mimir', {
      action: 'undo',
      batchId: 'hardening-upsert-1',
    });
    assert.equal(undone.result.structuredContent.ok, true);

    const revertedLid = await callTool(mcp, 7, 'odin_huginn', {
      action: 'lid',
      entity: entityTitle,
    });
    assert.equal(revertedLid.result.structuredContent.lid.sig, beforeSig);
    assert.equal(revertedLid.result.structuredContent.lid.summary, beforeSummary);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Hardening 2 (D12): odin_solver(bayes_voi) parses its documented single-line semicolon @BAYES syntax', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h2-bayes-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'caller', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const res = await callTool(mcp, 1, 'odin_solver', {
      action: 'bayes_voi',
      loreScriptSource: [
        '@BAYES:rain { states: yes, no; parents: none; cpt: 300, 700 }',
        '@BAYES:wet { states: yes, no; parents: rain; cpt: 900, 100 | 100, 900 }',
      ].join('\n'),
      queryTarget: 'rain',
      evidence: { wet: 'yes' },
    });
    assert.equal(Boolean(res.result.isError), false, res.result.content[0].text);
    assert.equal(res.result.structuredContent.ok, true);
    assert.ok(res.result.structuredContent.posteriors?.posteriors?.rain);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Hardening 3: persistVault deduplicates unchanged card blobs and saveWorldVaultToDisk caches hashes cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h3-blob-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'caller', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const longBody = 'Repeated canonical telemetry payload line for blob deduplication check. '.repeat(12);
    const up = await callTool(mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Long Blob Node',
      sig: 'SYS',
      summary: 'Large body node.',
      content: longBody,
    });
    assert.equal(up.result.structuredContent.ok, true);

    for (let i = 1; i <= 5; i += 1) {
      const note = await callTool(mcp, 10 + i, 'odin_muninn', {
        action: 'note',
        focalEntity: 'Long Blob Node',
        summary: `Diagnostic note #${i}`,
      });
      assert.equal(note.result.structuredContent.ok, true);
    }

    const blobPath = path.join(tmpDir, 'odin-card-bodies.blobs.jsonl');
    const lines = fs.readFileSync(blobPath, 'utf8').split('\n').filter(Boolean);
    const uniqueNuids = new Set(lines.map((l) => JSON.parse(l).nuid));
    assert.equal(lines.length, uniqueNuids.size, `Expected zero duplicate blob lines, got ${lines.length} lines for ${uniqueNuids.size} nuids`);

    // Update content once -> should append exactly one new record (staleEntries=1)
    const up2 = await callTool(mcp, 20, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Long Blob Node',
      content: `${longBody} v2`,
    });
    assert.equal(up2.result.structuredContent.ok, true);
    const linesAfterEdit = fs.readFileSync(blobPath, 'utf8').split('\n').filter(Boolean);
    assert.equal(linesAfterEdit.length, uniqueNuids.size + 1);

    // Direct saveWorldVaultToDisk idempotency & dirty update check
    const vaultPath = path.join(tmpDir, 'cache-check.json');
    const eng = createEngine();
    eng.commands.card.create({
      actor: 'creator:test',
      card: { nuid: 'ODIN-CPT-A-FE-T', title: 'Alpha', sig: 'CPT', type: 'CPT', content: 'v1' },
    });
    const w = eng.store.getWorld('default');
    saveWorldVaultToDisk(vaultPath, w);
    const firstBytes = fs.readFileSync(vaultPath);
    saveWorldVaultToDisk(vaultPath, w);
    const secondBytes = fs.readFileSync(vaultPath);
    assert.equal(firstBytes.equals(secondBytes), true);
    const h1 = hashWorldVaultContent(loadWorldVaultFromDisk(vaultPath));
    w.cards.get('ODIN-CPT-A-FE-T').content = 'v2';
    saveWorldVaultToDisk(vaultPath, w);
    const h2 = hashWorldVaultContent(loadWorldVaultFromDisk(vaultPath));
    assert.notEqual(h1, h2);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Hardening 4: Observatory HTTP /mcp keeps initialize -> mount_organ -> tools/list on one unified session', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h4-http-'));
  const port = 3294;
  const proc = spawn(process.execPath, ['--max-old-space-size=96', '--max-semi-space-size=2', SERVER_PATH], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      ODIN_DATA_DIR: tmpData,
      ODIN_MCP_PROFILE: 'lite',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await waitForHealth(`http://127.0.0.1:${port}/api/v1/sidecar/health`);
    const initRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'h4-test', version: '1.0.0' } },
      }),
    });
    assert.equal(initRes.status, 200);
    const sid = initRes.headers.get('mcp-session-id');
    assert.ok(sid && sid.startsWith('http-'), `Expected http-* session ID, got ${sid}`);

    const mountRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': sid },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_huginn', arguments: { action: 'mount_organ', query: 'all' } },
      }),
    });
    assert.equal(mountRes.headers.get('mcp-session-id'), sid);
    const mountJson = await mountRes.json();
    assert.equal(mountJson.result.structuredContent.ok, true);

    const listRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': sid },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }),
    });
    const listJson = await listRes.json();
    assert.equal(listJson.result.tools.length, 13);

    const statusJson = await fetch(`http://127.0.0.1:${port}/api/mcp/status`).then((r) => r.json());
    assert.equal(statusJson.activeSessions, 1);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(() => { proc.kill('SIGKILL'); resolve(); }, 2000);
      proc.once('exit', () => { clearTimeout(t); resolve(); });
    });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Hardening 5: cli.js forwards ODIN_SIDECAR_TOKEN, fails closed on 401, surfaces non-200 errors, and stdio drains on EOF', async () => {
  // 5a. Token-protected mock loopback /mcp server
  const token = 'test-sidecar-secret-token';
  const server = http.createServer(async (req, res) => {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${token}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: { code: 'unauthorized', message: 'bad token' } }));
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body.method === 'ping') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'mock-sid' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }));
      return;
    }
    // Return HTTP 500 to verify cli.js emits JSON-RPC error instead of hanging
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'boom' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h5-cli-'));

  try {
    // Missing token -> exit 1, must NOT create headless lock/vault
    const badProc = spawn(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--port', String(port), '--data-dir', tmpData],
      { env: { ...process.env, ODIN_SIDECAR_TOKEN: '' }, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let badStderr = '';
    badProc.stderr.on('data', (c) => { badStderr += c.toString('utf8'); });
    const badCode = await new Promise((resolve) => badProc.once('exit', resolve));
    assert.equal(badCode, 1);
    assert.match(badStderr, /rejected authentication/i);
    assert.equal(fs.existsSync(path.join(tmpData, 'odin.mcp-vault.lock')), false);

    // Valid token + non-200 HTTP 500 -> returns JSON-RPC -32603 error cleanly before EOF exit
    const okProc = spawn(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, '--port', String(port), '--data-dir', tmpData],
      { env: { ...process.env, ODIN_SIDECAR_TOKEN: token }, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let okStdout = '';
    okProc.stdout.on('data', (c) => { okStdout += c.toString('utf8'); });
    okProc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 77, method: 'tools/list' })}\n`);
    okProc.stdin.end();
    const okCode = await new Promise((resolve) => okProc.once('exit', resolve));
    assert.equal(okCode, 0);
    const errLine = JSON.parse(okStdout.trim());
    assert.equal(errLine.id, 77);
    assert.equal(errLine.error.code, -32603);
    assert.match(errLine.error.message, /HTTP 500/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }

  // 5b. attachStdioTransport drains async queue before onClose fires on EOF
  const input = new PassThrough();
  const output = new PassThrough();
  let outBuf = '';
  output.on('data', (c) => { outBuf += c.toString('utf8'); });
  let closedAt = 0;
  let respondedAt = 0;
  const router = createMcpProtocolRouter({
    instructions: 'test',
    getVisibleTools: () => [{
      name: 'slow_tool',
      description: 'slow',
      schema: { safeParse: () => ({ success: true, data: {} }), _def: { typeName: 'ZodObject', shape: {} } },
      organGroup: 'core',
      handler: async () => {
        await new Promise((r) => setTimeout(r, 60));
        respondedAt = Date.now();
        return { content: [{ type: 'text', text: 'done' }] };
      },
    }],
    findToolForExecution: () => ({
      name: 'slow_tool',
      description: 'slow',
      schema: { safeParse: () => ({ success: true, data: {} }), _def: { typeName: 'ZodObject', shape: {} } },
      organGroup: 'core',
      handler: async () => {
        await new Promise((r) => setTimeout(r, 60));
        respondedAt = Date.now();
        return { content: [{ type: 'text', text: 'done' }] };
      },
    }),
    listResources: () => [],
    listResourceTemplates: () => [],
    readResource: () => null,
    listPrompts: () => [],
  });
  const closedPromise = new Promise((resolve) => {
    attachStdioTransport(router, {
      input,
      output,
      onClose: () => {
        closedAt = Date.now();
        resolve();
      },
    });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'slow_tool', arguments: {} } })}\n`);
    input.end();
  });
  await closedPromise;
  assert.ok(respondedAt > 0 && closedAt >= respondedAt, 'Expected response before onClose');
  assert.match(outBuf, /"text":"done"/);
});

test('Hardening 6: --read-only mount_organ stays truthful and mount_cartridge enforces path/schema containment', async () => {
  const roDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h6-ro-'));
  const roSession = createHeadlessOdinSession({
    dataRootDir: roDir,
    security: { maxRole: 'player', defaultObserver: 'player:eval', readOnly: true, profile: 'lite' },
  });
  const roMcp = createOdinMcpServer(roSession);
  try {
    const init = await rpc(roMcp, 1, 'initialize', { protocolVersion: '2025-03-26' });
    assert.match(init.result.instructions, /READ-ONLY/);

    const mount = await callTool(roMcp, 2, 'odin_huginn', { action: 'mount_organ', query: 'all' });
    assert.deepEqual(mount.result.structuredContent.mounted, ['odin_lorescript']);
    assert.deepEqual(mount.result.structuredContent.activeOrgans, ['odin_lorescript']);
    assert.ok(mount.result.structuredContent.skippedReadOnly.includes('odin_yggdrasil'));
    assert.ok(mount.result.structuredContent.skippedReadOnly.includes('odin_norn'));

    const list = await rpc(roMcp, 3, 'tools/list');
    const names = list.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['_odin_ui_snapshot', 'odin_huginn', 'odin_lorescript', 'odin_solver']);
  } finally {
    roMcp.close();
    fs.rmSync(roDir, { recursive: true, force: true });
  }

  const rwDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h6-cart-'));
  const rwSession = createHeadlessOdinSession({
    dataRootDir: rwDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:test', readOnly: false, profile: 'full' },
  });
  const rwMcp = createOdinMcpServer(rwSession);
  try {
    const traversal = await callTool(rwMcp, 1, 'odin_mimir', {
      action: 'mount_cartridge',
      cartridgePath: '../../etc/passwd',
    });
    assert.equal(Boolean(traversal.result.isError), true);
    assert.equal(traversal.result.structuredContent.error, 'invalid_cartridge_path');

    const badExt = path.join(rwDir, 'not-a-cartridge.json');
    fs.writeFileSync(badExt, '{}', 'utf8');
    const badExtRes = await callTool(rwMcp, 2, 'odin_mimir', {
      action: 'mount_cartridge',
      cartridgePath: badExt,
    });
    assert.equal(Boolean(badExtRes.result.isError), true);
    assert.equal(badExtRes.result.structuredContent.error, 'invalid_cartridge_path');

    const badSchemaPath = path.join(rwDir, 'broken.cartridge.json');
    fs.writeFileSync(badSchemaPath, JSON.stringify({ id: 'x' }), 'utf8');
    const badSchemaRes = await callTool(rwMcp, 3, 'odin_mimir', {
      action: 'mount_cartridge',
      cartridgePath: badSchemaPath,
    });
    assert.equal(Boolean(badSchemaRes.result.isError), true);
    assert.equal(badSchemaRes.result.structuredContent.error, 'invalid_cartridge_schema');

    const goodPath = path.join(rwDir, 'valid.cartridge.json');
    fs.writeFileSync(
      goodPath,
      JSON.stringify({
        id: 'cart-ok',
        name: 'Valid Cartridge',
        license: 'Apache-2.0',
        credits: 'Test',
        versionTag: '1.0.0',
        subject: 'testing',
        mountedAt: '2026-12-26T00:00:00.000Z',
        mountedCardNuids: [],
        mountedLinkIds: [],
        mountedAliasNuids: [],
        addedMergeCandidates: [],
        overlapCount: 0,
      }),
      'utf8',
    );
    const okRes = await callTool(rwMcp, 4, 'odin_mimir', {
      action: 'mount_cartridge',
      cartridgePath: goodPath,
    });
    assert.equal(okRes.result.structuredContent.ok, true);
  } finally {
    rwMcp.close();
    fs.rmSync(rwDir, { recursive: true, force: true });
  }
});

test('Hardening 7: doctor ignores live MCP lockfile while flagging dead locks, and ask preserves @PACKET_PAYLOAD with many passages', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-h7-doc-ask-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'caller', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    // 1. Live odin.mcp-vault.lock held by this process must NOT fail doctor
    const docLive = await callTool(mcp, 1, 'odin_huginn', { action: 'doctor' });
    assert.equal(docLive.result.structuredContent.ok, true, docLive.result.content[0].text);

    // 2. Dead-PID lockfile MUST still be flagged by doctor
    const deadLock = path.join(tmpDir, 'dead.lock');
    fs.writeFileSync(deadLock, JSON.stringify({ pid: 999999999 }), 'utf8');
    const docDead = await callTool(mcp, 2, 'odin_huginn', { action: 'doctor' });
    assert.equal(docDead.result.structuredContent.ok, false);
    assert.match(docDead.result.content[0].text, /stale locks:.*dead\.lock/);
    fs.unlinkSync(deadLock);

    // 3. 70 passages with tight maxTokens=900 must keep @PACKET_PAYLOAD (not drop to 92-token empty @PACKET_META)
    const eng = session.getEngine();
    for (let i = 0; i < 70; i += 1) {
      eng.commands.card.create({
        actor: 'creator:test',
        card: {
          nuid: `ODIN-DOC-P${String(i).padStart(3, '0')}-FE-T`,
          title: `Passage ${i}`,
          sig: 'DOC',
          type: 'DOC',
          tags: ['yggdrasil-passage'],
          content: `Section ${i} discusses unrelated subsystem detail ${i}.`,
        },
      });
    }
    const askRes = await callTool(mcp, 3, 'odin_huginn', {
      action: 'ask',
      query: 'How does Heimdall enforce sealed boundaries?',
      maxTokens: 900,
    });
    const text = askRes.result.content[0].text;
    assert.match(text, /@PACKET_PAYLOAD /);
    assert.match(text, /"verdict":/);
    assert.ok(askRes.result.structuredContent.tokensOut <= 900);
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
