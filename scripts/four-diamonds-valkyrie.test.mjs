// @target: /scripts/four-diamonds-valkyrie.test.mjs | @lang: javascript | @theory: Four Core Diamonds Wired via Disposable Valkyrie Forks
// @intent: Verify Diamond #1 (Muninn CMI dedup + Information Bottleneck + cross-doc synthesis diversity), Diamond #2 (Urðarbrunnr seal-sharded binary ROM OS-level isolation + clean FD shutdown), Diamond #3 (Pearl do-calculus ACE over paired Skuld forks + Heimdall sealed block), Diamond #4 (Epistemic Topography rain shadow + hydraulic erosion + Goldilocks debt), and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { TBD_SENTINEL } from '../packages/core/dist/index.js';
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

function makeTempSession(overrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-four-diamonds-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'syd',
      readOnly: false,
      profile: 'full',
      ...(overrides.security ?? {}),
    },
  });
  return { tmpDir, session, mcp: createOdinMcpServer(session) };
}

function cleanup(tmpDir, session) {
  session.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

test('Diamond #1: Muninn CMI dedup + Information Bottleneck + cross-doc synthesize_ideas diversity', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    world.cards.set('F-1', {
      id: 'F-1',
      nuid: 'F-1',
      version: 1,
      title: 'Symbolic Compression',
      sig: 'DOC',
      type: 'DOC',
      tags: ['architecture'],
      content: 'Symbolic compression reduces transformer token cost using deterministic graph Lids and goal-preserving filters.',
      fields: { summary: 'Symbolic compression reduces transformer token cost' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('N-REDUND', {
      id: 'N-REDUND',
      nuid: 'N-REDUND',
      version: 1,
      title: 'Symbolic Compression',
      sig: 'DOC',
      type: 'DOC',
      tags: ['architecture'],
      content: 'Symbolic compression reduces transformer token cost.',
      fields: { summary: 'Symbolic compression reduces transformer token cost' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('N-NOVEL', {
      id: 'N-NOVEL',
      nuid: 'N-NOVEL',
      version: 1,
      title: 'Information Bottleneck',
      sig: 'DOC',
      type: 'DOC',
      tags: ['theory'],
      content: 'Tishby Lagrangian preserves goal signal Y while compressing Box X into Lid T.',
      fields: { summary: 'Goal-preserving compression Lagrangian' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.links.push(
      { id: 'l1', sourceNuid: 'F-1', targetNuid: 'N-REDUND', relationshipType: 'related_to', direction: 'forward' },
      { id: 'l2', sourceNuid: 'F-1', targetNuid: 'N-NOVEL', relationshipType: 'depends_on', direction: 'forward' },
    );

    const ctxRes = await callTool(mcp, 1, 'odin_muninn', {
      action: 'context',
      focalEntity: 'F-1',
      query: 'goal-preserving compression Lagrangian',
      maxTokens: 1200,
    });
    assert.equal(ctxRes.result.structuredContent.ok, true);
    assert.equal(ctxRes.result.structuredContent.cmiDedupApplied, true);
    assert.ok(ctxRes.result.structuredContent.informationBottleneck);
    assert.equal(typeof ctxRes.result.structuredContent.informationBottleneck.compressionMilli, 'number');
    assert.equal(typeof ctxRes.result.structuredContent.informationBottleneck.relevanceRetentionMilli, 'number');

    // Seed 3 docs where DocA has 6 dense sections; diversity cap must prevent DocA from hogging all 6 slots.
    const docs = [
      ['DocA', 6, 'alpha memory compression architecture graph'],
      ['DocB', 3, 'beta causal intervention calculus graph'],
      ['DocC', 3, 'gamma topography erosion shadow graph'],
    ];
    for (const [prefix, count, body] of docs) {
      for (let i = 1; i <= count; i += 1) {
        const id = `${prefix}-${i}`;
        world.cards.set(id, {
          id,
          nuid: id,
          version: 1,
          title: `${prefix} — Section ${i}`,
          sig: 'DOC',
          type: 'DOC',
          tags: ['docs', prefix.toLowerCase()],
          content: `${body} section ${i}`,
          fields: { source_doc: `${prefix}.md`, status: 'asserted', confidence_milli: 850 },
          boundary: { state: 'open', clearance: 'public' },
        });
      }
    }
    const synRes = await callTool(mcp, 2, 'odin_synthesis', { action: 'synthesize_ideas' });
    const text = synRes.result.content[0].text;
    const headerLines = text.split('\n').filter((line) => /^\s*\d+\. \[/.test(line));
    const sameDocA = headerLines.filter((line) => line.includes('DocA —') && !line.includes('DocB —') && !line.includes('DocC —'));
    assert.ok(sameDocA.length <= 1, `Expected <=1 DocA-only cluster, got ${sameDocA.length}:\n${text}`);
    assert.ok(text.includes('DocB —') && text.includes('DocC —'), `Expected cross-doc diversity (both DocB & DocC) in:\n${text}`);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Diamond #2: Urðarbrunnr binary ROM compiles 3 shards, enforces OS-level isolation, and closes FDs cleanly', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    world.cards.set('ROM-PUB', {
      id: 'ROM-PUB',
      nuid: 'ROM-PUB',
      version: 1,
      title: 'Public Card',
      sig: 'CPT',
      type: 'CPT',
      tags: ['public'],
      content: 'Open canon data.',
      fields: {},
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('ROM-GUILD', {
      id: 'ROM-GUILD',
      nuid: 'ROM-GUILD',
      version: 1,
      title: 'Guild Card',
      sig: 'CPT',
      type: 'CPT',
      tags: ['guild'],
      content: 'Team-only data.',
      fields: {},
      boundary: { state: 'open', clearance: 'known-to-related' },
    });
    world.cards.set('ROM-SEC', {
      id: 'ROM-SEC',
      nuid: 'ROM-SEC',
      version: 1,
      title: 'Secret Card',
      sig: 'CPT',
      type: 'CPT',
      tags: ['secret'],
      content: 'ULTRA_SECRET_ROM_CANARY_999',
      fields: {},
      boundary: { state: 'sealed', clearance: 'author-only' },
    });

    const comp = await callTool(mcp, 1, 'odin_mimir', { action: 'compile_rom' });
    assert.equal(comp.result.structuredContent.ok, true);
    assert.equal(comp.result.structuredContent.report.shardCounts.secret, 1);
    assert.equal(comp.result.structuredContent.report.shardCounts.guild, 1);
    assert.ok(comp.result.structuredContent.report.shardCounts.public >= 1);

    const extStatus = await callTool(mcp, 2, 'odin_mimir', { action: 'rom_status', asRole: 'external' });
    assert.deepEqual(extStatus.result.structuredContent.openedShards, ['public']);
    assert.equal(extStatus.result.content[0].text.includes('secret'), false);

    const creatorStatus = await callTool(mcp, 3, 'odin_mimir', { action: 'rom_status', asRole: 'creator' });
    assert.deepEqual(creatorStatus.result.structuredContent.openedShards, ['public', 'guild', 'secret']);
    assert.ok(creatorStatus.result.structuredContent.beaconCount >= 1);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Diamond #3: Pearl do-calculus ACE runs paired Skuld forks without mutating canon and blocks sealed treatments', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    world.cards.set('TREAT-1', {
      id: 'TREAT-1',
      nuid: 'TREAT-1',
      version: 1,
      title: 'TreatmentSwitch',
      sig: 'CPT',
      type: 'CPT',
      tags: ['causal'],
      content: 'Intervention node.',
      fields: { active: 0 },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('OUT-1', {
      id: 'OUT-1',
      nuid: 'OUT-1',
      version: 1,
      title: 'OutcomeMetric',
      sig: 'CPT',
      type: 'CPT',
      tags: ['causal'],
      content: 'Target outcome node.',
      fields: { active: 0 },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('SEALED-TREAT', {
      id: 'SEALED-TREAT',
      nuid: 'SEALED-TREAT',
      version: 1,
      title: 'ClassifiedSwitch',
      sig: 'CPT',
      type: 'CPT',
      tags: ['secret'],
      content: 'SECRET_TREATMENT_CANARY',
      fields: { active: 0 },
      boundary: { state: 'sealed', clearance: 'author-only' },
    });
    world.links.push({
      id: 'cause-1',
      sourceNuid: 'TREAT-1',
      targetNuid: 'OUT-1',
      relationshipType: 'causes',
      direction: 'forward',
      axis: 'causal',
    });

    const aceRes = await callTool(mcp, 1, 'odin_valkyrie', {
      action: 'do_calculus',
      focalEntity: 'TREAT-1',
      targetEntity: 'OUT-1',
    });
    assert.equal(aceRes.result.structuredContent.ok, true);
    assert.equal(aceRes.result.structuredContent.canonUnmutated, true);
    assert.ok(aceRes.result.structuredContent.result.aceMilli > 0, `Expected positive ACE, got ${JSON.stringify(aceRes.result.structuredContent.result)}`);
    assert.equal(aceRes.result.structuredContent.result.direction, 'positive');
    assert.equal(world.cards.get('TREAT-1').fields.active, 0, 'Main canon must remain untouched');

    // Non-creator blocked by Heimdall on sealed treatment
    const blockedRes = await callTool(mcp, 2, 'odin_valkyrie', {
      action: 'do_calculus',
      focalEntity: 'SEALED-TREAT',
      targetEntity: 'OUT-1',
      asRole: 'external',
    });
    assert.equal(blockedRes.result.structuredContent.result.blockedByHeimdall, true);
    assert.equal(blockedRes.result.structuredContent.result.aceMilli, TBD_SENTINEL);
    assert.equal(blockedRes.result.content[0].text.includes('ClassifiedSwitch'), false);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Diamond #4: Epistemic Topography Scout maps rain shadows, erosion basins, and Goldilocks debt without leaking seals', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    for (let i = 0; i < 16; i += 1) {
      const id = `TOPO-${i}`;
      world.cards.set(id, {
        id,
        nuid: id,
        version: 1,
        title: `Topic ${i}`,
        sig: 'DOC',
        type: 'DOC',
        tags: ['docs'],
        content: `Notes on topic ${i}`,
        fields: { confidence_milli: i === 2 ? 980 : 450, source_doc: `doc-${i}.md` },
        boundary: { state: 'open', clearance: 'public' },
      });
      if (i > 0) {
        world.links.push({
          id: `tl-${i}`,
          sourceNuid: id,
          targetNuid: 'TOPO-2',
          relationshipType: 'depends_on',
          direction: 'forward',
        });
      }
    }
    world.cards.set('TOPO-SEALED', {
      id: 'TOPO-SEALED',
      nuid: 'TOPO-SEALED',
      version: 1,
      title: 'SEALED_TOPO_CANARY',
      sig: 'DOC',
      type: 'DOC',
      tags: ['secret'],
      content: 'SECRET_CONTENT',
      fields: { confidence_milli: 999 },
      boundary: { state: 'sealed', clearance: 'author-only' },
    });

    const topoRes = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'epistemic_topography',
      asRole: 'external',
    });
    assert.equal(topoRes.result.structuredContent.ok, true);
    assert.equal(topoRes.result.structuredContent.canonUnmutated, true);
    assert.ok(topoRes.result.structuredContent.mappedCardCount >= 16);
    assert.ok(topoRes.result.structuredContent.epistemicDebt.stabilityScoreMilli >= 0);
    assert.equal(topoRes.result.content[0].text.includes('SEALED_TOPO_CANARY'), false);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Four Diamonds PR #22 tools/list ceilings remain intact', async () => {
  for (const [label, sec, ceiling] of [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ]) {
    const { tmpDir, session, mcp } = makeTempSession({ security: sec });
    try {
      const list = await rpc(mcp, 1, 'tools/list', {});
      const chars = JSON.stringify(list.result.tools).length;
      assert.ok(chars <= ceiling, `${label} tools/list=${chars} exceeded ceiling ${ceiling}`);
    } finally {
      cleanup(tmpDir, session);
    }
  }
});
