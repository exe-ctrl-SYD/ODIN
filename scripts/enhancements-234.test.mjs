// @target: /scripts/enhancements-234.test.mjs [new file] | @lang: javascript | @theory: Lazy 96 MB Heap, Structured Code QA & Clean Seams
// @intent: Regression tests for #2 (GeriFreki integer interning + lazy tbdCount keeping fullCatalogLoaded=false and live MCP under 96 MB), #3 (structured const_table_summary & symbol Lid QA in odin_huginn ask), and #4 (clean default seams excluding test files and RFC 2606 TLDs).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { GeriFrekiIndex } from '../packages/linguistics/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'scripts', 'odin-cli.mjs');

function writeFixture(root, relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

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

test('Enhancement #2: 3,000-card MCP server opens & runs doctor under 96 MB with fullCatalogLoaded=false', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-enh2-'));
  try {
    const childCode = `
      import { getTemplateCatalogTelemetry } from './packages/core/dist/index.js';
      import { saveWorldVaultToDisk } from './packages/core-store-json/dist/index.js';
      import { createEngine } from './packages/core/dist/index.js';
      import { createHeadlessOdinSession, createOdinMcpServer } from './packages/mcp/dist/index.js';

      const dataRootDir = process.argv[1];
      const engine = createEngine();
      const world = engine.store.getWorld('default');
      for (let i = 0; i < 3000; i += 1) {
        const nuid = 'ODIN-TEC-SYM_PERF_' + i;
        world.cards.set(nuid, {
          id: nuid,
          nuid,
          version: 1,
          title: 'computeNode' + i + ' (packages/core/src/mod' + (i % 50) + '.ts:' + (i + 1) + ')',
          sig: 'TEC',
          type: 'TEC',
          tags: ['ast-ear', 'function', 'exported'],
          content: 'function computeNode' + i + ' computes deterministic metric ' + (i % 17) + ' for cognitive subsystem ' + (i % 11) + ' '.repeat(12),
          fields: {
            file_path: 'packages/core/src/mod' + (i % 50) + '.ts',
            summary: 'Deterministic helper computeNode' + i + ' in module ' + (i % 50),
          },
          boundary: {
            state: 'open',
            epistemicPermMilli: 1000,
            causalPermMilli: 1000,
            kineticPermMilli: 1000,
            physicalPermMilli: 1000,
            clearance: 'public',
            summaryDigest: 'Deterministic helper computeNode' + i,
          },
        });
      }
      saveWorldVaultToDisk(dataRootDir + '/odin-personal-vault.json', world, { skipContentHash: true });

      const session = createHeadlessOdinSession({
        dataRootDir,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly: true, profile: 'full', crucibleOptOut: true },
      });
      const mcp = createOdinMcpServer(session);
      const docRes = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_huginn', arguments: { action: 'doctor' } },
      });
      const tel = getTemplateCatalogTelemetry();
      const report = docRes.result.structuredContent.report;
      session.close();
      console.log(JSON.stringify({
        ok: report.ok,
        heapUsedMb: report.heapUsedMb,
        fullCatalogLoaded: tel.fullCatalogLoaded,
        lazyBacked: tel.lazyBacked,
      }));
    `;
    const out = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', childCode, tmpDir],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60000 },
    );
    const parsed = JSON.parse(out.trim().split('\n').at(-1));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.lazyBacked, true);
    assert.equal(parsed.fullCatalogLoaded, false, 'doctor must NOT trigger full 1.5 MB template catalog load');
    assert.ok(parsed.heapUsedMb < 85, `expected heapUsedMb < 85 MB under 96 MB cap, got ${parsed.heapUsedMb}`);

    // Confirm interned GeriFrekiIndex preserves deterministic ranking
    const idx = new GeriFrekiIndex();
    idx.upsert('A', 'chokePoint', 'Heimdall boundary guard enforcing seal inheritance', ['core', 'security']);
    idx.upsert('B', 'renderBanner', 'Observatory visual banner styling helper', ['ui']);
    const hits = idx.search('chokePoint boundary guard', 2);
    assert.ok(hits.length >= 1);
    assert.equal(hits[0].nuid, 'A');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Enhancement #3: odin_huginn(ask) answers structured const_table_summary & symbol Lid questions and fails closed otherwise', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-enh3-'));
  try {
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      skipLockfile: true,
      security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    const mcp = createOdinMcpServer(session);
    const engine = session.getEngine();
    const worldId = session.getWorldId();

    const makeOpenBoundary = (digest) => ({
      state: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      kineticPermMilli: 1000,
      physicalPermMilli: 1000,
      clearance: 'public',
      summaryDigest: digest,
    });

    // Seed enough cards to trigger the >64 card architectural search branch inside ask
    for (let i = 0; i < 66; i += 1) {
      const nuid = `ODIN-TEC-SYM_FILL_${i}`;
      engine.commands.card.create({
        worldId,
        actor: 'test',
        batchId: 'seed',
        card: {
          id: nuid,
          nuid,
          title: `helperFn${i} (packages/core/src/util.ts:${i + 1})`,
          sig: 'TEC',
          type: 'TEC',
          tags: ['ast-ear', 'function'],
          content: `function helperFn${i} at packages/core/src/util.ts:${i + 1}`,
          fields: { file_path: 'packages/core/src/util.ts', symbol_name: `helperFn${i}`, span: `packages/core/src/util.ts:${i + 1}` },
          boundary: makeOpenBoundary(`helperFn${i}`),
        },
      });
    }

    engine.commands.card.create({
      worldId,
      actor: 'test',
      batchId: 'seed',
      card: {
        id: 'ODIN-TEC-SYM_PANTHEON_MANIFEST',
        nuid: 'ODIN-TEC-SYM_PANTHEON_MANIFEST',
        title: 'PANTHEON_MANIFEST (packages/core/src/pantheon.ts:231)',
        sig: 'TEC',
        type: 'TEC',
        tags: ['ast-ear', 'const', 'exported'],
        content: 'const PANTHEON_MANIFEST at packages/core/src/pantheon.ts:231-273\nEntries: Odin (live), Midgard (Planetary) (opt-in), Hlidskjalf (opt-in), Ratatoskr (opt-in), Sindri (opt-in)',
        fields: {
          file_path: 'packages/core/src/pantheon.ts',
          symbol_name: 'PANTHEON_MANIFEST',
          span: 'packages/core/src/pantheon.ts:231-273',
          const_table_summary: 'Odin (live), Midgard (Planetary) (opt-in), Hlidskjalf (opt-in), Ratatoskr (opt-in), Sindri (opt-in)',
          summary: 'PANTHEON_MANIFEST entries table',
        },
        boundary: makeOpenBoundary('PANTHEON_MANIFEST entries table'),
      },
    });

    engine.commands.card.create({
      worldId,
      actor: 'test',
      batchId: 'seed',
      card: {
        id: 'ODIN-TEC-SYM_CHOKEPOINT',
        nuid: 'ODIN-TEC-SYM_CHOKEPOINT',
        title: 'chokePoint (packages/core/src/knowledge/huginn/chokePoint.ts:10)',
        sig: 'TEC',
        type: 'TEC',
        tags: ['ast-ear', 'function', 'exported'],
        content: 'function chokePoint at packages/core/src/knowledge/huginn/chokePoint.ts:10-40\nSummary: Enforces observer role and downward seal inheritance.',
        fields: {
          file_path: 'packages/core/src/knowledge/huginn/chokePoint.ts',
          symbol_name: 'chokePoint',
          span: 'packages/core/src/knowledge/huginn/chokePoint.ts:10-40',
          doc_summary: 'Enforces observer role and downward seal inheritance.',
          signature: 'export function chokePoint(world, card, ctx)',
          summary: 'Enforces observer role and downward seal inheritance.',
        },
        boundary: makeOpenBoundary('Enforces observer role and downward seal inheritance.'),
      },
    });

    session.reindexSemantics();

    // 1. Table filter question ("opt-in")
    const optInRes = await callTool(mcp, 1, 'odin_huginn', {
      action: 'ask',
      query: 'Which Pantheon organs are opt-in?',
    });
    const optInSc = optInRes.result.structuredContent;
    assert.equal(optInSc.verdict, 'STATED');
    assert.equal(optInSc.decidingRule, 'structured_code_table_match');
    assert.equal(optInSc.gapCount, 0);
    for (const name of ['Midgard (Planetary)', 'Hlidskjalf', 'Ratatoskr', 'Sindri']) {
      assert.ok(optInSc.answer.includes(name), `expected ${name} in answer: ${optInSc.answer}`);
    }
    assert.equal(optInSc.answer.includes('Odin (live)'), false, 'live entry should not appear in opt-in answer');
    assert.ok(optInSc.answer.includes('packages/core/src/pantheon.ts:231-273'));

    // 2. Exact symbol question
    const symRes = await callTool(mcp, 2, 'odin_huginn', {
      action: 'ask',
      query: 'What does chokePoint do?',
    });
    const symSc = symRes.result.structuredContent;
    assert.equal(symSc.verdict, 'STATED');
    assert.equal(symSc.decidingRule, 'structured_code_symbol_match');
    assert.ok(symSc.answer.includes('downward seal inheritance'));
    assert.ok(symSc.answer.includes('packages/core/src/knowledge/huginn/chokePoint.ts:10-40'));

    // 3. Unanswerable question must still fail closed
    const missRes = await callTool(mcp, 3, 'odin_huginn', {
      action: 'ask',
      query: 'What is the secret launch code?',
    });
    assert.equal(missRes.result.structuredContent.verdict, 'NOT STATED');

    session.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Enhancement #4: seams excludes test files & RFC 2606 TLDs by default, supports --include-tests, and keeps parity + tools/list ceilings', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-enh4-'));
  try {
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'data');

    writeFixture(
      repoDir,
      'src/server.ts',
      [
        'import express from "express";',
        'const app = express();',
        'app.get("/api/live", (req, res) => res.send("ok"));',
        'export const callReal = () => fetch("https://api.stripe.com/v1/charges");',
        'export const callExample = () => fetch("https://evil.example.com/fake");',
        'export const callInvalid = () => fetch("https://foo.invalid/x");',
        '',
      ].join('\n'),
    );
    writeFixture(
      repoDir,
      'src/server.test.ts',
      [
        'app.get("/api/test-only", (req, res) => res.send("test"));',
        'export const callFake = () => fetch("https://rumor-mill.blog/fake");',
        '',
      ].join('\n'),
    );

    runCli(['index-repo', '--repo', repoDir, '--vault', 'clean-seams', '--data-dir', dataDir, '--scope', 'svc']);

    // Default: excludes test cards and RFC 2606 TLDs
    const defaultOutC = runCli(['seams', '--vault', 'clean-seams', '--data-dir', dataDir, '--json'], { LC_ALL: 'C' });
    const defaultOutTr = runCli(['seams', '--vault', 'clean-seams', '--data-dir', dataDir, '--json'], { LC_ALL: 'tr_TR.UTF-8' });
    assert.equal(defaultOutTr, defaultOutC, 'seams JSON must be byte-identical across C and tr_TR.UTF-8');

    const defaultReport = JSON.parse(defaultOutC);
    assert.ok(defaultReport.summary.skippedTestCards >= 1, 'expected skippedTestCards >= 1');
    assert.ok(defaultReport.externalCalls.some((e) => e.key === 'ext:api.stripe.com'));
    assert.ok(defaultReport.unmatchedWaysIn.some((u) => u.seam.key === 'route:GET:/api/live'));
    assert.equal(defaultReport.externalCalls.some((e) => e.key === 'ext:evil.example.com'), false);
    assert.equal(defaultReport.externalCalls.some((e) => e.key === 'ext:foo.invalid'), false);
    assert.equal(defaultReport.externalCalls.some((e) => e.key === 'ext:rumor-mill.blog'), false);
    assert.equal(defaultReport.unmatchedWaysIn.some((u) => u.seam.key === 'route:GET:/api/test-only'), false);

    // Opt-in --include-tests restores test file seams while still filtering RFC 2606 TLDs
    const withTestsReport = JSON.parse(
      runCli(['seams', '--vault', 'clean-seams', '--data-dir', dataDir, '--include-tests', '--json']),
    );
    assert.equal(withTestsReport.summary.skippedTestCards, 0);
    assert.ok(withTestsReport.unmatchedWaysIn.some((u) => u.seam.key === 'route:GET:/api/test-only'));
    assert.ok(withTestsReport.externalCalls.some((e) => e.key === 'ext:rumor-mill.blog'));
    assert.equal(withTestsReport.externalCalls.some((e) => e.key === 'ext:evil.example.com'), false);
    assert.equal(withTestsReport.externalCalls.some((e) => e.key === 'ext:foo.invalid'), false);

    // PR #22 tools/list ceilings unchanged
    for (const [profile, readOnly, ceiling] of [
      ['full', false, 22500],
      ['lite', false, 10800],
      ['lite', true, 5800],
    ]) {
      const s = createHeadlessOdinSession({
        dataRootDir: dataDir,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly, profile, crucibleOptOut: true },
      });
      const m = createOdinMcpServer(s);
      const list = await m.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const chars = JSON.stringify(list.result.tools).length;
      s.close();
      assert.ok(chars <= ceiling, `${profile} readOnly=${readOnly} chars=${chars} > ${ceiling}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
