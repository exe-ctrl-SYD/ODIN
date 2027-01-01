// @target: /scripts/coding-agent-bridge.test.mjs | @lang: javascript
// @intent: Verify PR 2 coding-agent bridge (contentMode auto TS/JS detection, AST-Ear member/calls/sub-anchor depth) and LoreScript/Solver/HTN MCP parity.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  analyzeProseWithSaga,
  detectSourceCodeLanguageFromContent,
} from '../packages/linguistics/dist/index.js';
import {
  extractSourceFileAst,
  indexRepositoryWithVor,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

test('1. contentMode auto detects TS/JS modules without file extension while keeping English prose in prose mode', () => {
  const tsSnippet = [
    "import { clampMilli } from './math';",
    'export interface TokenBucketConfig {',
    '  readonly capacity: number;',
    '  readonly refillPerSec: number;',
    '}',
    'export class TokenBucketLimiter {',
    '  private tokens: number;',
    '  consume(cost: number): number {',
    '    return clampMilli(this.tokens - cost);',
    '  }',
    '}',
  ].join('\n');

  assert.equal(detectSourceCodeLanguageFromContent(tsSnippet), 'typescript');

  const autoRes = analyzeProseWithSaga(tsSnippet, {
    sourceDoc: 'TokenBucketLimiter',
    contentMode: 'auto',
  });
  assert.equal(autoRes.codeMeta?.language, 'typescript');
  assert.ok(
    autoRes.entities.some((e) => e.name === 'TokenBucketLimiter'),
    'auto mode should extract TokenBucketLimiter class symbol',
  );
  assert.ok(
    autoRes.svoTriples.some((r) => r.predicate === 'depends_on' && r.object === './math'),
    'auto mode should extract depends_on ./math edge',
  );

  const proseText =
    'In engineering operations, we often import telemetry from external services and export a summary report for the team.';
  assert.equal(detectSourceCodeLanguageFromContent(proseText), null);
  const proseRes = analyzeProseWithSaga(proseText, {
    sourceDoc: 'Ops Notes',
    contentMode: 'auto',
  });
  assert.equal(proseRes.codeMeta, undefined, 'natural English prose must stay in prose mode');
});

test('2. AST-Ear extracts interface/class membersPreview, function calls_preview, and factory sub-anchors', () => {
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-ast-depth-'));
  try {
    const srcDir = path.join(tmpRepo, 'packages', 'demo', 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    const sampleTs = [
      'export interface RelayConfig {',
      '  readonly endpoint: string;',
      '  timeoutMs?: number;',
      '  connect(): boolean;',
      '}',
      'export function orchestrateRelay(cfg: RelayConfig): boolean {',
      '  validateConfig(cfg);',
      '  return cfg.connect();',
      '}',
      'export function createDemoTools() {',
      '  return [',
      '    {',
      "      name: 'odin_demo_probe',",
      '      description: "probe",',
      '    },',
      '  ];',
      '}',
    ].join('\n');
    fs.writeFileSync(path.join(srcDir, 'relay.ts'), sampleTs, 'utf8');

    const ast = extractSourceFileAst('packages/demo/src/relay.ts', sampleTs);
    const cfgSym = ast.symbols.find((s) => s.name === 'RelayConfig');
    assert.ok(cfgSym);
    assert.match(cfgSym.membersPreview ?? '', /endpoint/);
    assert.match(cfgSym.membersPreview ?? '', /timeoutMs/);
    assert.match(cfgSym.membersPreview ?? '', /connect\(\)/);

    const fnSym = ast.symbols.find((s) => s.name === 'orchestrateRelay');
    assert.ok(fnSym);
    assert.ok(fnSym.calls.includes('validateConfig'));

    const subAnchor = ast.symbols.find((s) => s.name === 'createDemoTools::odin_demo_probe');
    assert.ok(subAnchor, 'expected sub-anchor for odin_demo_probe inside createDemoTools');

    const idx = indexRepositoryWithVor({
      repoRoot: tmpRepo,
      includeRoots: ['packages/demo/src'],
      includeTests: false,
    });
    const cfgCard = idx.cards.find((c) => c.fields?.symbol_name === 'RelayConfig');
    assert.ok(cfgCard?.fields?.members_preview?.includes('endpoint'));
    assert.ok(cfgCard?.fields?.members_preview?.includes('connect()'));
    assert.equal(cfgCard?.content, '');

    const fnCard = idx.cards.find((c) => c.fields?.symbol_name === 'orchestrateRelay');
    assert.ok(fnCard?.fields?.calls_preview?.includes('validateConfig'));
    assert.equal(fnCard?.content, '');
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test('3. MCP parity: odin_lorescript eval/query (children + title path), odin_solver csp_solve error, and odin_norn htn_decompose facts', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr2-mcp-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpData,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: false,
      workspaceLocked: false,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  try {
    const mcp = createOdinMcpServer(session);
    const callMcp = (id, name, args) =>
      mcp.router.handleMessage({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      });

    // A. odin_lorescript eval evaluates v5 math DAG and masks TBD_SENTINEL
    const evalRes = await callMcp(1, 'odin_lorescript', {
      action: 'eval',
      source: [
        '$base = [12]',
        '$known_tax = [3]',
        '$subtotal = [$base + $known_tax]',
        '$unknown_mult = [TBD]',
        '$result = [$subtotal * $unknown_mult]',
      ].join('\n'),
    });
    const evalSc = evalRes.result.structuredContent;
    assert.equal(evalSc.bindings.base, 12);
    assert.equal(evalSc.bindings.known_tax, 3);
    assert.equal(evalSc.bindings.unknown_mult, '[TBD]');
    assert.equal(evalSc.tbdBindings.unknown_mult, 'TBD');

    // B. Create two linked cards and verify @QUERY:children + title-based @QUERY:path
    await callMcp(2, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'ODIN-CPT-PR2A-FE-MCP',
      title: 'NodeA',
      sig: 'CPT',
      content: 'Start node A',
    });
    await callMcp(3, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'ODIN-CPT-PR2B-FE-MCP',
      title: 'NodeB',
      sig: 'CPT',
      content: 'Target node B',
    });
    await callMcp(4, 'odin_mimir', {
      action: 'link',
      nuid: 'ODIN-CPT-PR2A-FE-MCP',
      targetEntity: 'ODIN-CPT-PR2B-FE-MCP',
      relation: 'drives',
      axis: 'causal',
    });

    const childRes = await callMcp(5, 'odin_lorescript', {
      action: 'query',
      source: '@QUERY:children("NodeA")',
    });
    assert.equal(childRes.result.isError, undefined);
    assert.ok(
      childRes.result.structuredContent.resolvedAnswers.some((a) => a.title === 'NodeB'),
      '@QUERY:children("NodeA") must return NodeB',
    );

    const pathRes = await callMcp(6, 'odin_lorescript', {
      action: 'query',
      source: '@QUERY:path("NodeA", "NodeB")',
    });
    assert.equal(pathRes.result.isError, undefined);
    assert.equal(pathRes.result.structuredContent.resolvedAnswers.length, 2);

    // C. odin_solver csp_solve rejects malformed @CONSTRAINT with 0 variables
    const badCsp = await callMcp(7, 'odin_solver', {
      action: 'csp_solve',
      loreScriptSource: '@CONSTRAINT:pair { vars: a, b; domain: 1, 2; a != b }',
    });
    assert.equal(badCsp.result.isError, true);
    assert.equal(badCsp.result.structuredContent.error, 'missing_csp');

    // D. odin_norn htn_decompose loads args.facts and solves HTN_SYNTAX_GUIDE
    const htnRes = await callMcp(8, 'odin_norn', {
      action: 'htn_decompose',
      goal: 'diagnose',
      facts: { ready: true },
      loreScriptHtn: [
        '@TASK:diagnose { label: "Diagnose System" }',
        '@METHOD:m_diag { task: diagnose; priority: 10; pre: ready; subtasks: [inspect, verify] }',
        '@ACT:inspect { cost: 1; effects: inspected }',
        '@ACT:verify { cost: 1; pre: inspected; effects: verified }',
      ].join('\n'),
    });
    assert.equal(htnRes.result.isError, undefined);
    assert.deepEqual(htnRes.result.structuredContent.steps, ['inspect', 'verify']);
  } finally {
    session.close();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
