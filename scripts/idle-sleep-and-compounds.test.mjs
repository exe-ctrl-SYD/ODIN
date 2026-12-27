// @target: /scripts/idle-sleep-and-compounds.test.mjs | @lang: javascript | @theory: CONtextacy Compound Precision, Prose-Only Gap Scanning & Stage-Only Nótt Idle Sleep
// @intent: Verify tightened CONtextacy filters ("offload persistent", "mutate main", "graph/lid", backticks), AST-Ear code-card exclusion in scan_gaps, agenda hint when empty, and activity-debounced stage-only Nótt idle sleep lifecycle.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { extractCompoundConceptCandidates } from '../packages/linguistics/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeTempSession(overrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-idle-sleep-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'syd',
      readOnly: false,
      profile: 'full',
      ...(overrides.security ?? {}),
    },
    ...(overrides.idleSleep ? { idleSleep: overrides.idleSleep } : {}),
  });
  return { tmpDir, session, mcp: createOdinMcpServer(session) };
}

function cleanup(tmpDir, session) {
  session.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

test('CONtextacy 1: filters doc verb/adj noise, slashes, and backticks while preserving real compounds', () => {
  const noisy = extractCompoundConceptCandidates(
    'We offload persistent memory, mutate main canon, run graph/lid queries, and check `foo bar` spans.',
    { maxCompounds: 20, includeKnown: true },
  ).map((c) => c.phrase);

  assert.equal(noisy.includes('offload persistent'), false, `Unexpected offload persistent in ${JSON.stringify(noisy)}`);
  assert.equal(noisy.includes('mutate main'), false, `Unexpected mutate main in ${JSON.stringify(noisy)}`);
  assert.equal(noisy.includes('graph lid'), false, `Unexpected graph lid in ${JSON.stringify(noisy)}`);
  assert.equal(noisy.includes('foo bar'), false, `Unexpected backticked foo bar in ${JSON.stringify(noisy)}`);

  const signal = extractCompoundConceptCandidates(
    'A murder mystery involves a race car on taco tuesday. The system compiles a math dag, a cognitive block, a speculative branching, a data refinery, and a language model.',
    { maxCompounds: 25, includeKnown: true },
  ).map((c) => c.phrase);

  for (const expected of [
    'murder mystery',
    'race car',
    'taco tuesday',
    'math dag',
    'cognitive block',
    'speculative branching',
    'data refinery',
    'language model',
  ]) {
    assert.ok(signal.includes(expected), `Missing "${expected}" in ${JSON.stringify(signal)}`);
  }
});

test('Yggdrasil 2: scan_gaps skips AST-Ear MOD/TEC code cards and agenda emits helpful hint when empty', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const emptyAgenda = await callTool(mcp, 1, 'odin_yggdrasil', { action: 'agenda' });
    assert.equal(emptyAgenda.result.structuredContent.totalWhispers, 0);
    assert.match(emptyAgenda.result.content[0].text, /scan_gaps/);

    const world = session.getWorld();
    world.cards.set('MOD-CODE-1', {
      id: 'MOD-CODE-1',
      nuid: 'MOD-CODE-1',
      version: 1,
      title: 'packages/core/src/example.ts',
      sig: 'MOD',
      type: 'MOD',
      tags: ['ast-ear', 'module'],
      content: 'export function codeWidget() { return new quantum widget(); }',
      fields: { file_path: 'packages/core/src/example.ts' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('TEC-CODE-1', {
      id: 'TEC-CODE-1',
      nuid: 'TEC-CODE-1',
      version: 1,
      title: 'codeWidget (packages/core/src/example.ts:1)',
      sig: 'TEC',
      type: 'TEC',
      tags: ['ast-ear', 'function'],
      content: 'function codeWidget builds a plasma engine.',
      fields: { file_path: 'packages/core/src/example.ts', symbol_name: 'codeWidget' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('DOC-PROSE-1', {
      id: 'DOC-PROSE-1',
      nuid: 'DOC-PROSE-1',
      version: 1,
      title: 'Design Notes',
      sig: 'DOC',
      type: 'DOC',
      tags: ['docs'],
      content: 'The architecture builds a cognitive block and a data refinery for the language model.',
      fields: {},
      boundary: { state: 'open', clearance: 'public' },
    });

    const scan = await callTool(mcp, 2, 'odin_yggdrasil', { action: 'scan_gaps' });
    const ids = scan.result.structuredContent.whispers.map((w) => w.id);
    assert.ok(ids.includes('whisper:lex:cognitive_block'), `Expected cognitive_block in ${JSON.stringify(ids)}`);
    assert.ok(ids.includes('whisper:lex:data_refinery'), `Expected data_refinery in ${JSON.stringify(ids)}`);
    assert.equal(ids.some((id) => id.includes('quantum_widget') || id.includes('plasma_engine')), false, `Code card leaked into whispers: ${JSON.stringify(ids)}`);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Nótt Idle Sleep 3: debounces on activity, scans prose, wakes Ymir, stages Sleep receipt without mutating canon, rests at cap, and skips read-only', async () => {
  const { tmpDir, session, mcp } = makeTempSession({
    idleSleep: {
      enabled: true,
      idleAfterMs: 250,
      repeatIntervalMs: 120,
      maxCyclesPerIdle: 2,
      heapSoftLimitMb: 256,
    },
  });
  try {
    const world = session.getWorld();
    world.cards.set('DOC-IDLE-1', {
      id: 'DOC-IDLE-1',
      nuid: 'DOC-IDLE-1',
      version: 1,
      title: 'Architecture Brief',
      sig: 'DOC',
      type: 'DOC',
      tags: ['docs'],
      content: 'A speculative branching design feeds a data refinery and a cognitive block.',
      fields: {},
      boundary: { state: 'open', clearance: 'public' },
    });
    const cardCountBefore = world.cards.size;
    const docContentBefore = world.cards.get('DOC-IDLE-1').content;

    // Activity ping resets countdown before idle firing.
    await delay(50);
    await callTool(mcp, 1, 'odin_cortex', { action: 'ymir_status' });
    assert.equal(session.getIdleSleepStatus().cyclesCompleted, 0);

    // Wait long enough for 2 cycles + resting transition (250 + 120 + margin).
    await delay(650);
    const st = session.getIdleSleepStatus();
    assert.equal(st.cyclesCompleted, 2, `Expected 2 cycles, got ${JSON.stringify(st)}`);
    assert.equal(st.state, 'resting', `Expected resting state, got ${JSON.stringify(st)}`);
    assert.ok(session.getYmirOrgan().tick >= 1, 'Expected Ymir to have ticked during idle sleep');
    assert.ok(world.whispers.size >= 1, 'Expected idle prose scan to materialize whispers');
    assert.ok(st.lastReceiptDigest, 'Expected Nótt stage-review consolidation receipt');

    // Main canon remains unmutated.
    assert.equal(world.cards.size, cardCountBefore);
    assert.equal(world.cards.get('DOC-IDLE-1').content, docContentBefore);

    // Receipt & idle status are surfaced via odin_cortex(consolidation_status), and the call wakes Odin back up.
    const cStatus = await callTool(mcp, 2, 'odin_cortex', { action: 'consolidation_status' });
    assert.ok(cStatus.result.structuredContent.consolidationReceipt?.outputDigest);
    assert.match(cStatus.result.content[0].text, /idleSleep=resting\(cycles=2\)/);
    assert.equal(session.getIdleSleepStatus().state, 'awake');
  } finally {
    cleanup(tmpDir, session);
  }

  // Read-only session never runs idle sleep or mutates whispers.
  const ro = makeTempSession({
    security: { readOnly: true },
    idleSleep: { enabled: true, idleAfterMs: 30, repeatIntervalMs: 30, maxCyclesPerIdle: 1, heapSoftLimitMb: 256 },
  });
  try {
    ro.session.getWorld().cards.set('DOC-RO-1', {
      id: 'DOC-RO-1',
      nuid: 'DOC-RO-1',
      version: 1,
      title: 'Read-Only Note',
      sig: 'DOC',
      type: 'DOC',
      tags: ['docs'],
      content: 'A data refinery feeds a cognitive block.',
      fields: {},
      boundary: { state: 'open', clearance: 'public' },
    });
    await delay(100);
    assert.equal(ro.session.getIdleSleepStatus().cyclesCompleted, 0);
    assert.equal(ro.session.getWorld().whispers.size, 0);
  } finally {
    cleanup(ro.tmpDir, ro.session);
  }
});
