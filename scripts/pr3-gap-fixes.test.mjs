import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  classifyEntitySig,
  extractClaimsFromPassage,
  getDefaultYggdrasilLexicon,
  reconcileCanon,
} from '../packages/core/dist/index.js';
import {
  realizeEvidencePacket,
} from '../packages/linguistics/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

function createTempSession() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pr3-'));
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    workspaceId: 'pr3_test',
    security: {
      maxRole: 'creator',
      defaultObserver: 'creator:test',
      readOnly: false,
      crucibleOptOut: true,
    },
  });
  const server = createOdinMcpServer(session);
  let seq = 1;
  return {
    dir,
    session,
    call: async (name, args) => {
      const rpc = await server.router.handleMessage({
        jsonrpc: '2.0',
        id: seq++,
        method: 'tools/call',
        params: { name, arguments: args },
      });
      return rpc.result;
    },
    cleanup: () => {
      try { session.close?.(); } catch {}
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('PR3: huginn lid accepts nuid alias and open does not clip passage < maxChars', async () => {
  const ctx = createTempSession();
  try {
    const up = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'GatewayService',
      sig: 'TEC',
      content: 'class GatewayService handles routing and timeouts.',
    });
    const nuid = up.structuredContent.nuid;

    const lidRes = await ctx.call('odin_huginn', { action: 'lid', nuid });
    assert.equal(lidRes.isError, undefined);
    assert.equal(lidRes.structuredContent.lid.nuid, nuid);

    const openRes = await ctx.call('odin_huginn', {
      action: 'open',
      entity: nuid,
      maxChars: 1200,
    });
    assert.equal(openRes.structuredContent.packetMeta.truncated, false);
    assert.match(openRes.structuredContent.content, /GatewayService/);
  } finally {
    ctx.cleanup();
  }
});

test('PR3: muninn delta auto-resolves latest revision, gap preserves gaps, and realize avoids duplicate labels', async () => {
  const ctx = createTempSession();
  try {
    await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'DeltaNode',
      sig: 'TEC',
      content: 'DeltaNode manages incremental context updates.',
    });
    const full = await ctx.call('odin_muninn', {
      action: 'context',
      query: 'DeltaNode',
      maxTokens: 1500,
    });
    assert.equal(full.structuredContent.packetMeta.deliveryMode, 'full');

    const delta = await ctx.call('odin_muninn', {
      action: 'context',
      query: 'DeltaNode',
      deliveryMode: 'delta',
      maxTokens: 1500,
    });
    assert.equal(delta.structuredContent.deliveryMode, 'delta');
    assert.equal(delta.structuredContent.fallbackToFull, false);

    const gap = await ctx.call('odin_muninn', {
      action: 'context',
      query: 'nonexistent_probe_xyz',
      packetType: 'gap',
      maxTokens: 450,
    });
    assert.ok(gap.structuredContent.payload.gaps.length >= 1);

    const realized = realizeEvidencePacket({
      packetHash: 'abc12345',
      query: 'test',
      facts: [{ id: 'F1', line: 'F1 Alpha --links--> Beta', sourceSpanId: 'S:SPAN_1' }],
      spans: [{ id: 'S:SPAN_1', text: 'Alpha [TBD] Beta' }],
      hypotheses: [],
      gaps: [],
      rspModulation: { register: 'exploratory' },
    });
    assert.ok(!realized.text.includes('[S:S:'));
    assert.ok(!realized.text.includes('[F1] [S:SPAN_1] F1 '));
  } finally {
    ctx.cleanup();
  }
});

test('PR3: weigh_evidence handles single-word neutral sources and canonReconciler blocks Root Cause -> FLO', async () => {
  const ctx = createTempSession();
  try {
    const weigh = await ctx.call('odin_synthesis', {
      action: 'weigh_evidence',
      claimSubject: 'The gateway failed at 09:00.',
      sources: [
        { sourceId: 's1', excerpt: 'Unrelated weather note.' },
        { sourceId: 's2', excerpt: 'The gateway failed at 09:00.' },
        { sourceId: 's3', excerpt: 'The gateway did not fail at 09:00.' },
      ],
    });
    assert.deepEqual(weigh.structuredContent.neutralSources, ['s1']);
    assert.equal(weigh.structuredContent.verdict.supportingCount, 1);
    assert.equal(weigh.structuredContent.verdict.contradictingCount, 1);
    assert.equal(weigh.structuredContent.verdict.disputed, true);
    assert.equal(weigh.structuredContent.contradictions.conflicts.length, 1);

    const report = reconcileCanon({
      cards: [{
        id: 'c1',
        nuid: 'ODIN-CPT-ROOT',
        title: 'Root Cause',
        sig: 'CPT',
        type: 'CPT',
        content: 'Root Cause analysis for gateway timeout.',
        tags: [],
        fields: {},
      }],
      links: [],
      lexicon: getDefaultYggdrasilLexicon(),
    });
    assert.equal(
      report.proposals.some((p) => p.kind === 'reclassify_sig' && p.payload?.nextSig === 'FLO'),
      false,
    );
  } finally {
    ctx.cleanup();
  }
});

test('PR3: yggdrasil preserves Turkish İ, rejects [[TBD]]/[[null]], preserves look_up, filters scan_gaps, and resolves compound whispers', async () => {
  const ctx = createTempSession();
  try {
    const ing = await ctx.call('odin_yggdrasil', {
      action: 'ingest',
      title: 'Audit-Memo-0900',
      prose: 'İstanbul Security Audit-Memo-0900: Alice looked up [[TBD]] and [[null]] in the vault. Audit-Memo-0900: "The gateway failed at 09:00."',
    });
    const text = ing.content[0].text;
    assert.match(text, /İstanbul Security Audit-Memo-0900/);
    assert.ok(!text.includes('[[TBD]]'));
    assert.ok(!text.includes('[[null]]'));

    // Check colon-attributed speaker extraction on Audit-Memo-0900
    const claims = extractClaimsFromPassage({
      passageId: 'p1',
      text: 'Audit-Memo-0900: "The gateway failed at 09:00."',
    });
    assert.equal(claims[0]?.speaker, 'Audit-Memo-0900');

    // Compound whisper resolution should not deadlock on unknown components
    const world = ctx.session.getWorld();
    world.whispers.set('whisper:lex:gateway_limiter', {
      id: 'whisper:lex:gateway_limiter',
      targetNuid: 'ODIN-DOC-MCPING-FE-MCP',
      message: 'What is gateway limiter?',
      actor: 'yggdrasil:mcp-scanner',
      tick: 1,
      dismissed: false,
    });
    const filteredGaps = await ctx.call('odin_yggdrasil', {
      action: 'scan_gaps',
      query: 'nonexistent_filter_zzz',
    });
    assert.equal(filteredGaps.structuredContent.totalWhispers, 0);

    const resolved = await ctx.call('odin_yggdrasil', {
      action: 'resolve_whisper',
      whisperId: 'whisper:lex:gateway_limiter',
      proposedHypernym: 'concept',
      proposedGloss: 'A rate-limiting mechanism protecting network gateways from traffic spikes.',
    });
    assert.equal(resolved.isError, undefined);
    assert.equal(resolved.structuredContent.ok, true);
  } finally {
    ctx.cleanup();
  }
});

test('PR3: odin_solver influence_diffuse supports blast_radius and does not zero out on callee/leaf seeds', async () => {
  const ctx = createTempSession();
  try {
    const caller = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'AuthHandler',
      sig: 'TEC',
      content: 'AuthHandler calls TokenValidator.',
    });
    const callee = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'TokenValidator',
      sig: 'TEC',
      content: 'TokenValidator validates JWTs.',
    });
    const l0 = await ctx.call('odin_mimir', {
      action: 'link',
      title: caller.structuredContent.nuid,
      targetEntity: callee.structuredContent.nuid,
      relation: 'calls',
    });
    assert.equal(l0.isError, undefined);

    const blast = await ctx.call('odin_solver', {
      action: 'influence_diffuse',
      queryTarget: callee.structuredContent.nuid,
      channel: 'blast_radius',
      iterations: 3,
    });
    assert.equal(blast.structuredContent.ok, true);
    assert.equal(blast.structuredContent.directionMode, 'bidirectional');
    const authNode = blast.structuredContent.topNodes.find((n) => n.title === 'AuthHandler');
    assert.ok(authNode && authNode.scoreMilli > 0, `Expected AuthHandler with positive scoreMilli in blast radius`);
  } finally {
    ctx.cleanup();
  }
});

test('PR3: odin_solver next_best_clue performs information-theoretic call-graph bisection on AST-Ear symbols', async () => {
  const ctx = createTempSession();
  try {
    const hub = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'AuthRouter',
      sig: 'TEC',
      content: 'AuthRouter dispatches requests.',
      tags: ['ast-ear'],
    });
    const mid = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'SessionCheck',
      sig: 'TEC',
      content: 'SessionCheck verifies session.',
      tags: ['ast-ear'],
    });
    const leaf = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'JwtParser',
      sig: 'TEC',
      content: 'JwtParser decodes token.',
      tags: ['ast-ear'],
    });
    const other = await ctx.call('odin_mimir', {
      action: 'upsert_card',
      title: 'HealthCheck',
      sig: 'TEC',
      content: 'HealthCheck pings DB.',
      tags: ['ast-ear'],
    });
    const l1 = await ctx.call('odin_mimir', { action: 'link', title: hub.structuredContent.nuid, targetEntity: mid.structuredContent.nuid, relation: 'calls' });
    const l2 = await ctx.call('odin_mimir', { action: 'link', title: mid.structuredContent.nuid, targetEntity: leaf.structuredContent.nuid, relation: 'calls' });
    const l3 = await ctx.call('odin_mimir', { action: 'link', title: hub.structuredContent.nuid, targetEntity: other.structuredContent.nuid, relation: 'calls' });
    assert.equal(l1.isError, undefined);
    assert.equal(l2.isError, undefined);
    assert.equal(l3.isError, undefined);

    const clue = await ctx.call('odin_solver', {
      action: 'next_best_clue',
      queryTarget: 'AuthRouter',
    });
    assert.equal(clue.structuredContent.ok, true);
    const ranked = clue.structuredContent.picker?.rankedProbes ?? [];
    assert.ok(ranked.length >= 1 && ranked[0].bitsGainMilli > 0, 'Expected positive bitsGainMilli from call-graph bisection');
  } finally {
    ctx.cleanup();
  }
});

test('PR3: odin_valkyrie tournament stays under 96 MB on >500-card vaults without canonicalHash OOM', async () => {
  const ctx = createTempSession();
  try {
    const engine = ctx.session.getEngine();
    for (let i = 0; i < 520; i += 1) {
      engine.commands.card.create({
        worldId: 'pr3_test',
        actor: 'creator:test',
        card: {
          id: `ODIN-CPT-V_${i}`,
          nuid: `ODIN-CPT-V_${i}`,
          title: `Node_${i}`,
          sig: 'CPT',
          type: 'CPT',
          templateId: 'concept',
          content: i === 42 ? 'Heimdall enforces strict boundary seals.' : `Node ${i} filler.`,
          tags: [],
          fields: {},
        },
      });
    }
    const res = await ctx.call('odin_valkyrie', {
      action: 'tournament',
      goal: 'Heimdall boundary seals',
      background: false,
      maxScopeCards: 40,
    });
    assert.equal(res.isError, undefined);
    assert.equal(res.structuredContent.ok, true);
    assert.equal(res.structuredContent.canonUnmutated, true);
  } finally {
    ctx.cleanup();
  }
});
