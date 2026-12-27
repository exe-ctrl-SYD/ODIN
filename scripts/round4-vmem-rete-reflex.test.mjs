// @target: /scripts/round4-vmem-rete-reflex.test.mjs | @lang: javascript | @theory: Round 4 Virtual Cognitive Memory, Rete & Reflex Compilation
// @intent: Verify lossless Colander hydration & persistVault merge, transparent demand paging across lid/search/blackboard under Heimdall isolation, live workspace reflex compilation + Step-1 Ear resolution, live LeanReteEngine deduction in Blackboard, and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const mcp = await import(pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href);
const storePkg = await import(pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href);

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
    'test-round4',
  );
}

test('Round4 #1: Colander hydrateStubsFromDisk and buildLosslessWorldForSave prevent data loss across restart', async () => {
  const tmp = makeTempDir('odin-r4-lossless-');
  const s1 = makeSeededSession(tmp);
  const srv1 = mcp.createOdinMcpServer(s1);
  try {
    for (let i = 1; i <= 15; i += 1) {
      await callTool(srv1, 'odin_mimir', {
        action: 'upsert_card',
        nuid: `R4-MEM-${String(i).padStart(2, '0')}`,
        title: `Memory Shard ${i}`,
        sig: 'DOC',
        summary: `Lossless record ${i}.`,
        content: `Content payload for lossless record ${i}.`,
      });
    }
    const evRes = await callTool(srv1, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'evict', maxHotCards: 8 },
    });
    assert.ok(evRes.result.structuredContent.evictedCount >= 1);
    const coldBefore = evRes.result.structuredContent.coldCardCount;
    assert.ok(coldBefore >= 1);

    // persistVault must merge cold stubs back into disk JSON without mutating hot RAM
    s1.persistVault();
    assert.equal(s1.getColanderPager().getColdCardCount(), coldBefore);

    // Direct hydrateStubsFromDisk test on a fresh ColanderPager pointing at the cold JSONL
    const freshPager = new storePkg.ColanderPager(path.join(tmp, 'colander.cold.jsonl'));
    const hydrated = freshPager.hydrateStubsFromDisk(new Set());
    assert.ok(hydrated >= coldBefore, `Expected >= ${coldBefore} hydrated stubs, got ${hydrated}`);
  } finally {
    s1.close();
  }

  // Reopen fresh session from disk and confirm all 15 cards survived
  const s2 = makeSeededSession(tmp);
  const srv2 = mcp.createOdinMcpServer(s2);
  try {
    let found = 0;
    for (let i = 1; i <= 15; i += 1) {
      const r = await callTool(srv2, 'odin_huginn', {
        action: 'lid',
        entity: `R4-MEM-${String(i).padStart(2, '0')}`,
      });
      if (!r.result.isError) found += 1;
    }
    assert.equal(found, 15, 'All 15 cards (hot + cold) must survive persistVault and restart');
  } finally {
    s2.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round4 #2: Transparent demand paging restores cold cards on lid/search/blackboard without leaking secrets', async () => {
  const tmp = makeTempDir('odin-r4-demand-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    // Seed 14 low-degree cards including distinct public and sealed targets
    for (let i = 1; i <= 12; i += 1) {
      await callTool(server, 'odin_mimir', {
        action: 'upsert_card',
        nuid: `HUB-${String(i).padStart(2, '0')}`,
        title: `Anchor Hub ${i}`,
        sig: 'DOC',
        summary: `Hub ${i} summary.`,
        content: `Hub ${i} content.`,
      });
    }
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'AAA-COLD-PUB',
      title: 'Zephyr Telemetry Relay',
      sig: 'DOC',
      summary: 'Zephyr telemetry relay streams crisp integer packets.',
      content: 'Zephyr telemetry relay streams crisp integer packets.',
      fields: { status: 'asserted', confidence_milli: 910 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'AAA-COLD-SEC',
      title: 'Hidden Cipher Vault',
      sig: 'DOC',
      summary: 'Top secret cipher vault keys.',
      content: 'Top secret cipher vault keys.',
      boundaryState: 'sealed',
      clearance: 'author-only',
    });

    // Evict down to 8 hot cards so low-degree targets move to cold disk
    const ev = await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'evict', maxHotCards: 8 },
    });
    assert.ok(ev.result.structuredContent.coldCardCount >= 1);

    // 1. Transparent lid page-in
    const lidResp = await callTool(server, 'odin_huginn', {
      action: 'lid',
      entity: 'Zephyr Telemetry Relay',
    });
    assert.equal(lidResp.result.isError ?? false, false, 'lid must transparently page in cold public card');
    assert.equal(lidResp.result.structuredContent.lid.nuid, 'AAA-COLD-PUB');

    // Re-evict and test transparent search page-in
    await callTool(server, 'odin_mimir', {
      action: 'colander_page',
      fields: { mode: 'evict', maxHotCards: 8 },
    });
    const searchResp = await callTool(server, 'odin_huginn', {
      action: 'search',
      query: 'Zephyr Telemetry Relay',
    });
    assert.ok(
      searchResp.result.structuredContent.lids.some((l) => l.nuid === 'AAA-COLD-PUB'),
      'search must transparently find cold public card',
    );

    // External observer must NEVER see sealed cold card even after demand-paging attempts
    const extLid = await callTool(server, 'odin_huginn', {
      action: 'lid',
      entity: 'Hidden Cipher Vault',
      asObserver: 'guest',
      asRole: 'external',
    });
    assert.equal(extLid.result.isError, true, 'Sealed cold card must never leak to external observer via lid');

    const extBb = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: 'Hidden Cipher Vault',
      asObserver: 'guest',
      asRole: 'external',
    });
    const extData = extBb.result.structuredContent;
    const extPayloadWithoutQuery = JSON.stringify({
      registers: extData.registers,
      hybridTopHits: extData.hybridTopHits,
      frontierGaps: extData.frontierGaps,
      reteFiredRules: extData.reteFiredRules,
      pointerLockedAnswer: extData.pointerLockedAnswer,
      traceryProse: extData.traceryProse,
      residualBody: (extData.residualContextPacket ?? '')
        .split('\n')
        .filter((line) => !line.startsWith('// query:'))
        .join('\n'),
    });
    assert.ok(!extPayloadWithoutQuery.includes('AAA-COLD-SEC'), 'Sealed card NUID must never leak');
    assert.ok(!extPayloadWithoutQuery.includes('Hidden Cipher Vault'), 'Sealed card title must never leak');
    assert.ok(!extPayloadWithoutQuery.includes('Top secret cipher vault keys'), 'Sealed card prose must never leak');
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round4 #3: Live workspace reflex mining compiles odin-doc/ast-ear rules and resolves at Step 1', async () => {
  const tmp = makeTempDir('odin-r4-reflex-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    // 4 open workspace odin-doc cards with NO explicit fields.status or confidence_milli
    for (let i = 1; i <= 4; i += 1) {
      await callTool(server, 'odin_mimir', {
        action: 'upsert_card',
        nuid: `WDOC-${i}`,
        title: `SpecDoc${i}`,
        sig: 'DOC',
        tags: ['odin-doc', 'self-vault-auto'],
        summary: `Documentation section ${i}.`,
        content: `SpecDoc${i} documents Module${i}.`,
      });
      await callTool(server, 'odin_mimir', {
        action: 'upsert_card',
        nuid: `WMOD-${i}`,
        title: `Module${i}`,
        sig: 'MOD',
        tags: ['ast-ear'],
        summary: `Source module ${i}.`,
        content: `export const mod${i} = ${i};`,
      });
      await callTool(server, 'odin_mimir', {
        action: 'link',
        title: `WDOC-${i}`,
        targetEntity: `WMOD-${i}`,
        relation: 'documents',
        direction: 'forward',
        axis: 'semantic',
      });
    }
    // Provisional rumor card must remain strictly excluded
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'RUMOR-1',
      title: 'RumorCard',
      sig: 'DOC',
      tags: ['odin-doc'],
      content: 'Unverified rumor claim.',
      fields: { status: 'provisional' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'link',
      title: 'RUMOR-1',
      targetEntity: 'WMOD-1',
      relation: 'gossips',
      direction: 'forward',
      axis: 'semantic',
    });

    const mineResp = await callTool(server, 'odin_crucible', { action: 'reflex_mine' });
    const mine = mineResp.result.structuredContent;
    assert.ok(mine.report.activeRuleCount >= 1, `Expected >= 1 active reflex rule, got ${mine.report.activeRuleCount}`);
    assert.ok(!JSON.stringify(mine).includes('gossips'), 'Provisional rumor edge must not compile into a reflex');

    // Blackboard Step 1 ks:reflex_ear resolves immediately
    const bbResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: 'AlphaSpec documents BetaMod.',
    });
    const bb = bbResp.result.structuredContent;
    assert.equal(bb.resolved, true);
    assert.equal(bb.lmFallbackInvoked, false);
    assert.equal(bb.stepsExecuted, 1, 'Expected Step-1 ks:reflex_ear resolution');
    assert.deepEqual(bb.executedKsIds, ['ks:reflex_ear']);
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round4 #4: Live LeanReteEngine forward-chaining runs inside Blackboard without mutating canon', async () => {
  const tmp = makeTempDir('odin-r4-rete-');
  const session = makeSeededSession(tmp);
  const server = mcp.createOdinMcpServer(session);
  try {
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'RETE-HUB-1',
      title: 'Core Hub Engine',
      sig: 'SYS',
      summary: 'Deterministic core hub engine for symbolic deduction.',
      content: 'Deterministic core hub engine.',
      fields: { status: 'asserted', confidence_milli: 950 },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'RETE-TBD-1',
      title: 'Open Unknown Link',
      sig: 'CPT',
      summary: '[TBD] unresolved detail.',
      content: 'Pending measurement [TBD].',
      fields: { status: 'tbd' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'RETE-DISP-1',
      title: 'Disputed Timing Claim',
      sig: 'CPT',
      summary: 'Conflicting latency timing claim.',
      content: 'Timing disputed across notes.',
      fields: { status: 'disputed' },
    });
    await callTool(server, 'odin_mimir', {
      action: 'link',
      title: 'RETE-HUB-1',
      targetEntity: 'RETE-TBD-1',
      relation: 'depends_on',
      direction: 'forward',
      axis: 'causal',
    });
    await callTool(server, 'odin_mimir', {
      action: 'link',
      title: 'RETE-HUB-1',
      targetEntity: 'RETE-DISP-1',
      relation: 'conflicts_with',
      direction: 'forward',
      axis: 'epistemic',
    });

    const bbResp = await callTool(server, 'odin_solver', {
      action: 'blackboard_solve',
      queryTarget: 'core hub engine symbolic deduction',
    });
    const bb = bbResp.result.structuredContent;
    assert.equal(bb.canonUnmutated, true);
    assert.ok(bb.executedKsIds.includes('ks:rete_deduce'), 'ks:rete_deduce must execute in Blackboard cycle');
    const ruleIds = bb.reteFiredRules.map((r) => r.ruleId);
    assert.ok(ruleIds.includes('rete:grounded_hub'), `Expected rete:grounded_hub in ${JSON.stringify(ruleIds)}`);
    assert.ok(ruleIds.includes('rete:tbd_blocker'), `Expected rete:tbd_blocker in ${JSON.stringify(ruleIds)}`);
    assert.ok(ruleIds.includes('rete:disputed_tension'), `Expected rete:disputed_tension in ${JSON.stringify(ruleIds)}`);
    assert.ok(bbResp.result.content[0].text.includes('reteRules='));
  } finally {
    session.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Round4 #5: PR #22 tools/list schema character ceilings remain intact (zero schema growth)', async () => {
  const checkProfile = async (profile, readOnly, ceiling) => {
    const tmp = makeTempDir(`odin-r4-budget-${profile}-`);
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
      console.log(`[Round4 budget] ${profile}${readOnly ? ' --read-only' : ''}: chars=${serialized.length} (ceiling ${ceiling})`);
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
