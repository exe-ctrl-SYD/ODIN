// @target: /scripts/round3b-polish-and-organs.test.mjs | @lang: javascript | @theory: Round 3B Polish & Organs Verification
// @intent: Verify Polish #1 (non-test preference in Blackboard + grounded Tracery mouth), Polish #2 (frontier boilerplate tag stripping), ColanderPager hot/cold eviction & restore, 9-POS/Hearst discovery in ymir_evolve & Nótt sleep, NeuroCognitiveBridge PVR verifier, and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const mcp = await import(pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSeededSession(dataRootDir, overrides = {}) {
  return mcp.createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    idleSleep: { enabled: false },
    ...overrides,
  });
}

function callTool(server, name, args) {
  return server.router.handleMessage(
    {
      jsonrpc: '2.0',
      id: Math.floor(Math.random() * 100000),
      method: 'tools/call',
      params: { name, arguments: args },
    },
    'test-round3b',
  );
}

test('Round3B #1: Blackboard prefers non-test cards, emits grounded Tracery prose, and frontier_scan ignores boilerplate tags', async () => {
  const tmp = makeTempDir('odin-r3b-polish-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'PROD-HEAP-DOC',
      title: '96 MB Heap Discipline Guide',
      sig: 'DOC',
      tags: ['self-vault-auto', 'odin-doc', 'passage'],
      summary: 'Production runtime memory discipline keeps Odin under 96 MB heap budget.',
      content: 'Production runtime memory discipline keeps Odin under 96 MB heap budget.',
      fields: { status: 'asserted', confidence_milli: 950 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'TEST-HEAP-SPEC',
      title: 'scripts/heap-budget.test.mjs',
      sig: 'TEC',
      tags: ['ast-ear', 'test'],
      summary: 'Test verifying 96 MB heap budget discipline memory runtime.',
      content: 'test 96 MB heap budget discipline memory runtime',
      fields: { file_path: 'scripts/heap-budget.test.mjs' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'UNRELATED-DOC-B',
      title: 'Unrelated Onboarding Note',
      sig: 'DOC',
      tags: ['self-vault-auto', 'odin-doc', 'passage'],
      summary: 'Install prerequisites before running local commands.',
      content: 'Install prerequisites before running local commands.',
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'SEALED-MEM',
      title: 'Secret Cipher Key',
      sig: 'DOC',
      summary: 'Secret memory cipher rotation.',
      content: 'Classified heap cipher key.',
      boundaryState: 'sealed',
      clearance: 'author-only',
    });

    const bbResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: '96 MB heap budget memory runtime discipline',
      asObserver: 'guest',
      asRole: 'external',
    });
    const bb = bbResp.result.structuredContent;
    assert.equal(bb.ok, true);
    assert.equal(bb.resolved, true);
    assert.equal(bb.hybridTopHits[0].id, 'PROD-HEAP-DOC', 'Production doc must outrank .test.mjs card');
    assert.ok(!bb.hybridTopHits.some((h) => h.id === 'TEST-HEAP-SPEC'), 'Test card must be skipped when non-test matches exist');
    assert.ok(typeof bb.traceryProse === 'string' && bb.traceryProse.length > 0, 'Tracery prose should be emitted');
    assert.equal(bb.traceryAbstained, false);
    assert.ok(!bb.traceryProse.includes('Secret Cipher Key'), 'Tracery prose must never leak sealed card titles');

    const frontierResp = await callTool(server, 'odin_solver', {
      action: 'frontier_scan',
    });
    const frontier = frontierResp.result.structuredContent;
    assert.equal(frontier.counts.interpolations, 0, 'Boilerplate tags alone must produce 0 pairwise interpolations');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3B #2: ColanderPager evicts cold cards, restores on demand, and guards external role', async () => {
  const tmp = makeTempDir('odin-r3b-colander-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    for (let i = 1; i <= 15; i += 1) {
      await callTool(server, 'odin_mimir', {
        action: 'upsert_card',
        nuid: `COL-CARD-${String(i).padStart(2, '0')}`,
        title: `Archive Topic ${i}`,
        sig: 'CPT',
        summary: `Archive summary for topic ${i}.`,
        content: `Detailed archive content for topic ${i}.`,
      });
    }

    const evictResp = await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'evict', maxHotCards: 8 },
    });
    const evict = evictResp.result.structuredContent;
    assert.equal(evict.ok, true);
    assert.ok(evict.evictedCount >= 1, 'Expected at least 1 card evicted to cold storage');
    assert.ok(evict.coldCardCount >= 1);
    assert.ok(evict.coldBytesOnDisk > 0);

    const extStatusResp = await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'status' },
      asObserver: 'guest',
      asRole: 'external',
    });
    const extStatus = extStatusResp.result.structuredContent;
    assert.equal(extStatus.ok, true);
    assert.equal(extStatus.pageFilePath, undefined, 'External role must not see local filesystem path');

    const extEvictResp = await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'evict', maxHotCards: 8 },
      asObserver: 'guest',
      asRole: 'external',
    });
    assert.equal(extEvictResp.result.isError, true, 'External role must be blocked from evicting');

    const coldTarget = 'Archive Topic';
    const restoreResp = await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'page_in', query: coldTarget },
    });
    const restored = restoreResp.result.structuredContent;
    assert.equal(restored.ok, true);
    assert.ok(restored.restoredNuids.length >= 1, 'Expected evicted card(s) restored into hot RAM');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3B #3: 9-POS + Hearst Language Discovery runs in ymir_evolve and Nótt Idle Sleep', async () => {
  const tmp = makeTempDir('odin-r3b-lang-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'LANG-DOC-1',
      title: 'Symbolic Reasoning Primer',
      sig: 'DOC',
      summary: 'Overview of symbolic engines.',
      content: 'Oh! Deterministic symbolic engines such as LoreScript and Rete swiftly evaluate complex rules across graphs.',
      fields: { status: 'asserted', confidence_milli: 900 },
    });

    const evoResp = await callTool(server, 'odin_cortex', { action: 'ymir_evolve' });
    const evo = evoResp.result.structuredContent;
    assert.equal(evo.ok, true);
    assert.equal(evo.canonUnmutated, true);
    assert.ok(evo.ninePosCoverage >= 4, `Expected >= 4 POS classes covered, got ${evo.ninePosCoverage}`);
    assert.ok(Array.isArray(evo.discoveredWords));
    assert.ok(evoResp.result.content[0].text.includes('pos9='));

    const sleepSt = session.runIdleSleepNow();
    assert.equal(sleepSt.cyclesCompleted, 1);
    assert.equal(typeof sleepSt.lastDiscoveredWords, 'number');
    assert.equal(typeof sleepSt.lastColanderColdCards, 'number');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3B #4: NeuroCognitiveBridge PVR verifier via odin_synthesis(verify_proposal) enforces citations and Heimdall', async () => {
  const tmp = makeTempDir('odin-r3b-pvr-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'PVR-CARD-1',
      title: 'Heimdall Gate',
      sig: 'SYS',
      summary: 'Enforces strict observer isolation.',
      content: 'Heimdall Gate enforces strict observer isolation.',
      fields: { status: 'asserted', role: 'boundary_guard' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'PVR-SEALED-1',
      title: 'Obsidian Keyvault',
      sig: 'SYS',
      summary: 'Hidden rotation key.',
      content: 'Secret Obsidian Keyvault payload.',
      boundaryState: 'sealed',
      clearance: 'author-only',
    });

    const badProposal = JSON.stringify({
      answer: 'Heimdall Gate isolates observers, and Obsidian Keyvault stores the rotation key.',
      claims: [
        { subject: 'Heimdall Gate', key: 'role', value: 'boundary_guard', citations: ['PVR-CARD-1'] },
        { subject: 'Ghost Entity', key: 'fact', value: 'hallucinated', citations: [] },
        { subject: 'Obsidian Keyvault', key: 'summary', value: 'Hidden rotation key.', citations: ['PVR-SEALED-1'] },
      ],
      relations: [],
      tbdHonored: [],
      followUpQuestions: [],
    });

    const verifyResp = await callTool(server, 'odin_synthesis', {
      action: 'verify_proposal',
      claimSubject: badProposal,
      asObserver: 'guest',
      asRole: 'external',
    });
    const res = verifyResp.result.structuredContent;
    assert.equal(res.ok, true);
    assert.equal(res.canonUnmutated, true);
    assert.equal(res.verified.accepted, false, 'Proposal with uncited/sealed claims must not be accepted');
    assert.ok(res.verified.rejectedClaims.length >= 2, 'Uncited and sealed claims must be rejected');
    assert.ok(!res.verified.repairedAnswer.includes('Obsidian Keyvault'), 'Repaired answer must redact sealed title');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round3B #5: PR #22 tools/list schema character ceilings remain intact', async () => {
  const checkProfile = async (profile, readOnly, ceiling) => {
    const tmp = makeTempDir(`odin-r3b-budget-${profile}-`);
    const session = mcp.createHeadlessOdinSession({
      dataRootDir: tmp,
      skipLockfile: true,
      idleSleep: { enabled: false },
      security: {
        maxRole: readOnly ? 'player' : 'creator',
        defaultObserver: readOnly ? 'player:eval' : 'creator:syd',
        readOnly,
        profile,
        crucibleOptOut: true,
      },
    });
    const server = mcp.createOdinMcpServer(session);
    try {
      const resp = await server.router.handleMessage(
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        'budget',
      );
      const serialized = JSON.stringify(resp.result.tools);
      console.log(`[Round3B budget] ${profile}${readOnly ? ' --read-only' : ''}: chars=${serialized.length} (ceiling ${ceiling})`);
      assert.ok(
        serialized.length <= ceiling,
        `tools/list ${profile}${readOnly ? ' --read-only' : ''} exceeded ceiling: ${serialized.length} > ${ceiling}`,
      );
    } finally {
      session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  };

  await checkProfile('full', false, 22500);
  await checkProfile('lite', false, 10800);
  await checkProfile('lite', true, 5800);
});
