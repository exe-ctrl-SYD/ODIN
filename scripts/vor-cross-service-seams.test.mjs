// @target: /scripts/vor-cross-service-seams.test.mjs [new file] | @lang: javascript | @theory: Cross-Service Seam Verification & Secret Exclusion Security Tests
// @intent: Verify PR 3 multi-service TS/Python/Go seam linking, unmatched seam receipts, hard secret-exclusion guarantees, idempotent --fresh re-indexing, and dual-locale byte parity under the 96 MB heap gate.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractSourceFileAst } from '../packages/core-store-json/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'scripts', 'odin-cli.mjs');

function runCli(args, extraEnv = {}) {
  return execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_PATH, ...args],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, ...extraEnv },
      encoding: 'utf8',
    },
  );
}

function writeFixture(root, relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function findVaultFile(dataDir, workspaceId) {
  const candidates = [
    path.join(dataDir, 'workspaces', workspaceId, 'world.vault.json'),
    path.join(dataDir, 'workspaces', workspaceId, 'vault.json'),
    path.join(dataDir, workspaceId, 'world.vault.json'),
    path.join(dataDir, workspaceId, 'vault.json'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const hit = walk(p);
        if (hit) return hit;
      } else if (ent.name.endsWith('.json') && !ent.name.includes('manifest')) {
        return p;
      }
    }
    return null;
  };
  return walk(dataDir);
}

test('VorSeams #1: multi-service TS + Python + Go seam linking, unmatched receipts, and idempotent --fresh re-index', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vor-seams-1-'));
  try {
    const botDir = path.join(tmp, 'service-bot');
    const backendDir = path.join(tmp, 'service-backend');
    const dataDir = path.join(tmp, 'data');

    writeFixture(
      botDir,
      'bot/commands.py',
      [
        'import os',
        'import requests',
        '',
        '@bot.command(name="deploy")',
        'async def deploy_cmd(ctx):',
        '    redis_url = os.getenv("REDIS_URL")',
        '    requests.post("http://backend:8080/api/users/42")',
        '    redis_client.rpush("jobs", "payload")',
        '    query = "SELECT id FROM users WHERE active = 1"',
        '    requests.get("https://api.stripe.com/v1/charges")',
        '    return redis_url',
        '',
      ].join('\n'),
    );
    writeFixture(
      botDir,
      '.env.example',
      'REDIS_URL=redis://example_placeholder_never_store\nAPI_KEY=placeholder_key_value\n',
    );

    writeFixture(
      backendDir,
      'src/server.ts',
      [
        'import express from "express";',
        'const app = express();',
        'const redis = process.env.REDIS_URL;',
        'const usersTable = Table("users");',
        'app.post("/api/users/:id", (req, res) => res.send(usersTable));',
        'app.get("/api/orphan", (req, res) => res.send("unused"));',
        'app.post("/webhook/stripe", (req, res) => res.send("ok"));',
        'const worker = new Worker("jobs", async () => {});',
        'export async function callMissing() {',
        '  return fetch("/api/dangling");',
        '}',
        '',
      ].join('\n'),
    );
    writeFixture(
      backendDir,
      'cmd/worker/main.go',
      [
        'package main',
        'import (',
        '  "net/http"',
        '  "os"',
        ')',
        'func main() {',
        '  _ = os.Getenv("REDIS_URL")',
        '  http.Get("https://api.github.com/repos")',
        '}',
        '',
      ].join('\n'),
    );

    const botIdx = JSON.parse(
      runCli(['index-repo', '--repo', botDir, '--vault', 'multi-svc', '--data-dir', dataDir, '--scope', 'bot']),
    );
    assert.equal(botIdx.ok, true);

    const backendIdx = JSON.parse(
      runCli(['index-repo', '--repo', backendDir, '--vault', 'multi-svc', '--data-dir', dataDir, '--scope', 'backend']),
    );
    assert.equal(backendIdx.ok, true);

    const report = JSON.parse(runCli(['seams', '--vault', 'multi-svc', '--data-dir', dataDir, '--json']));

    // Matched route:POST:/api/users/{*} (bot -> backend)
    const routeMatch = report.matchedConnections.find(
      (m) => m.channel === 'route' && m.seamKey === 'route:POST:/api/users/{*}',
    );
    assert.ok(routeMatch, `Expected matched route:POST:/api/users/{*}, got ${JSON.stringify(report.matchedConnections)}`);
    assert.equal(routeMatch.outScope, 'bot');
    assert.equal(routeMatch.inScope, 'backend');
    assert.equal(routeMatch.outSeam.span, 'bot/commands.py:7');
    assert.equal(routeMatch.inSeam.span, 'src/server.ts:5');

    // Matched queue:jobs (bot -> backend)
    const queueMatch = report.matchedConnections.find(
      (m) => m.channel === 'queue' && m.seamKey === 'queue:jobs',
    );
    assert.ok(queueMatch, `Expected matched queue:jobs, got ${JSON.stringify(report.matchedConnections)}`);
    assert.equal(queueMatch.outScope, 'bot');
    assert.equal(queueMatch.inScope, 'backend');

    // Unmatched Ways In: /api/orphan and /webhook/stripe
    const orphanIn = report.unmatchedWaysIn.find((u) => u.seam.key === 'route:GET:/api/orphan');
    assert.ok(orphanIn, 'Expected route:GET:/api/orphan in unmatchedWaysIn');
    assert.equal(orphanIn.seam.span, 'src/server.ts:6');
    const webhookIn = report.unmatchedWaysIn.find((u) => u.seam.key === 'webhook:/webhook/stripe');
    assert.ok(webhookIn, 'Expected webhook:/webhook/stripe in unmatchedWaysIn');

    // Unmatched Ways Out: /api/dangling
    const danglingOut = report.unmatchedWaysOut.find((u) => u.seam.key === 'route:ANY:/api/dangling');
    assert.ok(danglingOut, 'Expected route:ANY:/api/dangling in unmatchedWaysOut');
    assert.equal(danglingOut.seam.span, 'src/server.ts:10');

    // Shared DB table: users across both scopes
    const usersTable = report.sharedTables.find((t) => t.key === 'table:users');
    assert.ok(usersTable, 'Expected table:users in sharedTables');
    assert.deepEqual(usersTable.scopes, ['backend', 'bot']);

    // Shared Env name: REDIS_URL across both scopes (and .env.example)
    const redisEnv = report.sharedEnvNames.find((e) => e.key === 'env:REDIS_URL');
    assert.ok(redisEnv, 'Expected env:REDIS_URL in sharedEnvNames');
    assert.deepEqual(redisEnv.scopes, ['backend', 'bot']);
    assert.ok(
      redisEnv.occurrences.some((o) => o.file === '.env.example'),
      'Expected .env.example occurrence for env:REDIS_URL',
    );

    // Exposed Discord command: deploy
    assert.ok(report.exposedCommands.some((c) => c.key === 'cmd:deploy'), 'Expected cmd:deploy');

    // External APIs: api.stripe.com and api.github.com
    assert.ok(report.externalCalls.some((e) => e.key === 'ext:api.stripe.com'), 'Expected ext:api.stripe.com');
    assert.ok(report.externalCalls.some((e) => e.key === 'ext:api.github.com'), 'Expected ext:api.github.com');

    // Cross-service links persisted in vault
    const vaultFile = findVaultFile(dataDir, 'multi-svc');
    assert.ok(vaultFile, 'Expected persisted vault file');
    const vaultJson = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
    const seamLinks = (vaultJson.links ?? []).filter((l) => String(l.id).startsWith('seam-'));
    assert.ok(seamLinks.some((l) => l.relationshipType === 'calls_route'), 'Expected persisted calls_route seam link');
    assert.ok(seamLinks.some((l) => l.relationshipType === 'publishes_queue'), 'Expected persisted publishes_queue seam link');

    // Re-index bot with --fresh: preserves backend cards and recomputes seam-* links without duplicates
    const prevSeamLinkCount = seamLinks.length;
    runCli(['index-repo', '--repo', botDir, '--vault', 'multi-svc', '--data-dir', dataDir, '--scope', 'bot', '--fresh']);
    const vaultJsonAfter = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
    const backendCardsAfter = (vaultJsonAfter.cards ?? []).filter((c) => c.fields?.repo_scope === 'backend');
    assert.ok(backendCardsAfter.length > 0, 'Backend cards must be preserved on bot --fresh');
    const seamLinksAfter = (vaultJsonAfter.links ?? []).filter((l) => String(l.id).startsWith('seam-'));
    assert.equal(seamLinksAfter.length, prevSeamLinkCount, 'Seam links must not duplicate on --fresh');

    // Human-readable output smoke check
    const human = runCli(['seams', '--vault', 'multi-svc', '--data-dir', dataDir]);
    assert.match(human, /Vor Cross-Service Seam Report/);
    assert.match(human, /route:POST:\/api\/users\/\{\*\}/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('VorSeams #2: hard secret-exclusion proof (secret files never read, values never persisted)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vor-seams-sec-'));
  try {
    const repoDir = path.join(tmp, 'secret-repo');
    const dataDir = path.join(tmp, 'data');

    writeFixture(repoDir, '.env', 'TOP_SECRET_KEY=super_secret_value_12345\n');
    writeFixture(repoDir, '.env.production', 'PROD_TOKEN=xyz_never_read_999\n');
    writeFixture(repoDir, 'server.pem', '-----BEGIN PRIVATE KEY-----\nPEM_SECRET_BODY\n');
    writeFixture(repoDir, 'private.key', 'KEY_SECRET_BODY_888\n');
    writeFixture(repoDir, 'credentials.json', '{"client_secret":"cred_secret_777"}\n');
    writeFixture(repoDir, 'secrets.yaml', 'db_password: yaml_secret_666\n');
    writeFixture(repoDir, '.env.example', 'REDIS_URL=redis://example_placeholder_never_store\n');
    writeFixture(repoDir, 'src/app.ts', 'export const cfg = process.env.REDIS_URL;\n');

    const idx = JSON.parse(
      runCli(['index-repo', '--repo', repoDir, '--vault', 'sec-test', '--data-dir', dataDir, '--scope', 'svc']),
    );
    assert.equal(idx.ok, true);
    assert.ok(
      idx.skippedSecretFilesCount >= 6,
      `Expected skippedSecretFilesCount >= 6, got ${idx.skippedSecretFilesCount}`,
    );

    const vaultFile = findVaultFile(dataDir, 'sec-test');
    assert.ok(vaultFile, 'Expected persisted vault file');
    const rawVault = fs.readFileSync(vaultFile, 'utf8');
    const rawSeams = runCli(['seams', '--vault', 'sec-test', '--data-dir', dataDir, '--json']);

    const forbidden = [
      'super_secret_value_12345',
      'TOP_SECRET_KEY',
      'xyz_never_read_999',
      'PROD_TOKEN',
      'PEM_SECRET_BODY',
      'KEY_SECRET_BODY_888',
      'cred_secret_777',
      'yaml_secret_666',
      'example_placeholder_never_store',
      '.env.production',
      'server.pem',
      'private.key',
      'credentials.json',
      'secrets.yaml',
    ];
    for (const token of forbidden) {
      assert.equal(rawVault.includes(token), false, `Secret token leaked into vault: ${token}`);
      assert.equal(rawSeams.includes(token), false, `Secret token leaked into seam report: ${token}`);
    }

    const report = JSON.parse(rawSeams);
    const redisEnv = report.sharedEnvNames.find((e) => e.key === 'env:REDIS_URL');
    assert.ok(redisEnv, 'Expected env:REDIS_URL (name only) from .env.example and src/app.ts');
    assert.ok(redisEnv.occurrences.some((o) => o.file === '.env.example'));
    assert.ok(redisEnv.occurrences.some((o) => o.file === 'src/app.ts'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('VorSeams #3: dual-locale byte parity (LC_ALL=C vs LC_ALL=tr_TR.UTF-8)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vor-seams-loc-'));
  try {
    const repoDir = path.join(tmp, 'locale-repo');
    const dataDir = path.join(tmp, 'data');

    writeFixture(
      repoDir,
      'src/items.ts',
      [
        'const info = process.env.INFO_ID;',
        'app.get("/api/Items/:Id", (req, res) => res.send(info));',
        'export const callIt = () => fetch("/api/Items/7");',
        '',
      ].join('\n'),
    );
    writeFixture(
      repoDir,
      'bot/worker.py',
      [
        'import os, requests',
        'val = os.getenv("INFO_ID")',
        'requests.get("http://internal:8080/api/Items/9")',
        '',
      ].join('\n'),
    );

    runCli(['index-repo', '--repo', repoDir, '--vault', 'loc-test', '--data-dir', dataDir, '--scope', 'app']);

    const outC = runCli(['seams', '--vault', 'loc-test', '--data-dir', dataDir, '--json'], { LC_ALL: 'C' });
    const outTr = runCli(['seams', '--vault', 'loc-test', '--data-dir', dataDir, '--json'], { LC_ALL: 'tr_TR.UTF-8' });
    assert.equal(outTr, outC, 'Seam report JSON must be byte-identical across LC_ALL=C and LC_ALL=tr_TR.UTF-8');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('VorSeams #4: single-line semicolon-separated imports are all extracted by Vor', () => {
  const ast = extractSourceFileAst(
    'src/multi.ts',
    "import a from './a.js'; import { b } from './b.js'; export { c } from './c.js';\n",
  );
  assert.deepEqual(
    ast.imports.map((imp) => ({ specifier: imp.specifier, kind: imp.kind })),
    [
      { specifier: './a.js', kind: 'import' },
      { specifier: './b.js', kind: 'import' },
      { specifier: './c.js', kind: 'reexport' },
    ],
  );
});
