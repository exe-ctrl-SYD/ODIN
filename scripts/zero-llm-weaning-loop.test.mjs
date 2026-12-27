// @target: /scripts/zero-llm-weaning-loop.test.mjs | @lang: javascript | @theory: Zero-LLM Symbolic Reflex Compilation & Conceptual Synthesis
// @intent: Verify prose-focused synthesize_ideas (skipping ast-ear MOD/TEC plumbing), 4-gate reflex mining (Template Mining + Forseti NCD + Bifröst [BIAS/TIR] + Slime-Mold), Heimdall sealed immunity, Ear/Mouth zero-LLM roundtrip with token savings on weaning_gauge, Nótt idle sleep automatic mining, and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-weaning-loop-'));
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

function seedVerifiedConcept(world, nuid, title, sig, extraFields = {}, boundary = { state: 'open', clearance: 'public' }) {
  world.cards.set(nuid, {
    id: nuid,
    nuid,
    version: 1,
    title,
    sig,
    type: sig,
    tags: ['canon', 'verified'],
    content: `${title} is a verified architecture component.`,
    fields: {
      status: 'asserted',
      confidence_milli: 900,
      source_tier: 'report',
      ...extraFields,
    },
    boundary,
  });
}

test('Weaning 1: synthesize_ideas skips ast-ear MOD/TEC plumbing and synthesizes conceptual DOC/CPT cards', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    // Add 520 high-degree ast-ear MOD code cards
    for (let i = 0; i < 520; i += 1) {
      const id = `MOD-${i}`;
      world.cards.set(id, {
        id,
        nuid: id,
        version: 1,
        title: `packages/core/src/mod_${i}.ts`,
        sig: 'MOD',
        type: 'MOD',
        tags: ['ast-ear', 'module'],
        content: `Source module ${i}`,
        fields: { file_path: `packages/core/src/mod_${i}.ts` },
        boundary: { state: 'open', clearance: 'public' },
      });
      if (i > 0) {
        world.links.push({
          id: `ml-${i}`,
          sourceNuid: id,
          targetNuid: 'MOD-0',
          relationshipType: 'imports',
          direction: 'forward',
        });
      }
    }
    // Add 6 conceptual DOC/CPT cards
    const docData = [
      ['DOC-1', 'Symbolic Memory', 'memory graph compression deterministic context'],
      ['DOC-2', 'Context Horizon', 'memory graph compression deterministic context'],
      ['DOC-3', 'Reflex Compiler', 'template compression zero token cpu'],
      ['DOC-4', 'Compression Gate', 'template compression zero token cpu'],
      ['DOC-5', 'Echo Chamber Guard', 'refraction verification bias independence'],
      ['DOC-6', 'Source Independence', 'refraction verification bias independence'],
    ];
    for (const [id, title, body] of docData) {
      world.cards.set(id, {
        id,
        nuid: id,
        version: 1,
        title,
        sig: 'DOC',
        type: 'DOC',
        tags: ['architecture', 'docs'],
        content: body,
        fields: { status: 'asserted', confidence_milli: 900, source_tier: 'report' },
        boundary: { state: 'open', clearance: 'public' },
      });
    }

    const res = await callTool(mcp, 1, 'odin_synthesis', { action: 'synthesize_ideas' });
    assert.equal(res.result.structuredContent.ok, true);
    const outText = res.result.content[0].text;
    assert.equal(outText.includes('packages/core/src/mod_'), false, `Should not synthesize MOD plumbing:\n${outText}`);
    assert.match(outText, /scanned 7 cards/); // 6 DOC cards + Yggdrasil Root Anchor
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Weaning 2 & 3: 4-gate reflex mining (NCD + [BIAS/TIR] + Heimdall), Ear/Mouth roundtrip, and weaning_gauge savings', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    // Repeated verified depends_on pattern across 4 open CPT pairs (source_tier=report)
    const pairs = [
      ['C-HUG', 'Huginn', 'C-MIM', 'Mimir'],
      ['C-MUN', 'Muninn', 'C-MIM', 'Mimir'],
      ['C-NOR', 'Norn', 'C-YGG', 'Yggdrasil'],
      ['C-GJA', 'Gjallarhorn', 'C-HUG', 'Huginn'],
      ['C-VAL', 'Valkyries', 'C-FRE', 'Freya'],
    ];
    for (const [aId, aTitle, bId, bTitle] of pairs) {
      if (!world.cards.has(aId)) seedVerifiedConcept(world, aId, aTitle, 'CPT');
      if (!world.cards.has(bId)) seedVerifiedConcept(world, bId, bTitle, 'CPT');
      world.links.push({
        id: `rel-${aId}-${bId}`,
        sourceNuid: aId,
        targetNuid: bId,
        relationshipType: 'depends_on',
        direction: 'forward',
      });
    }

    // 1-off unique relation (must be rejected — never memorize 1-off noise)
    seedVerifiedConcept(world, 'C-ONE-A', 'OneOffA', 'DOC');
    seedVerifiedConcept(world, 'C-ONE-B', 'OneOffB', 'SYS');
    world.links.push({
      id: 'rel-oneoff',
      sourceNuid: 'C-ONE-A',
      targetNuid: 'C-ONE-B',
      relationshipType: 'obscure_link',
      direction: 'forward',
    });

    // Pure model-only echo loop (must be rejected by Bifröst Optics [BIAS/TIR])
    for (let i = 0; i < 4; i += 1) {
      seedVerifiedConcept(world, `M-A-${i}`, `ModelEchoA${i}`, 'ARC', { source_tier: 'model' });
      seedVerifiedConcept(world, `M-B-${i}`, `ModelEchoB${i}`, 'ARC', { source_tier: 'model' });
      world.links.push({
        id: `rel-echo-${i}`,
        sourceNuid: `M-A-${i}`,
        targetNuid: `M-B-${i}`,
        relationshipType: 'echoes_model',
        direction: 'forward',
      });
    }

    // Sealed secret card (must never leak into any mined template)
    seedVerifiedConcept(
      world,
      'S-1',
      'SUPER_SECRET_REFLEX_CANARY',
      'TEC',
      { secret_attr: 'CANARY_VAL' },
      { state: 'sealed', clearance: 'author-only' },
    );

    const mineRes = await callTool(mcp, 1, 'odin_crucible', { action: 'reflex_mine' });
    assert.equal(mineRes.result.structuredContent.ok, true);
    const report = mineRes.result.structuredContent.report;
    assert.ok(report.activeRuleCount >= 1, `Expected >=1 accepted rule, got ${JSON.stringify(report)}`);
    assert.ok(report.rejectedByNcd >= 1, `Expected 1-off rejected by NCD, got ${JSON.stringify(report)}`);
    assert.ok(report.rejectedByTir >= 1, `Expected model echo rejected by Bifröst TIR, got ${JSON.stringify(report)}`);
    assert.equal(JSON.stringify(report).includes('SUPER_SECRET_REFLEX_CANARY'), false);
    assert.equal(JSON.stringify(report).includes('echoes_model'), false);

    const depRule = report.rules.find((e) => e.rule.id === 'tpl:prose:rel:cpt:depends_on:cpt');
    assert.ok(depRule, `Expected depends_on reflex rule, got ${JSON.stringify(report.rules.map((r) => r.rule.id))}`);
    assert.ok(depRule.compressionSavingsMilli > 0, `Expected positive NCD savings, got ${depRule.compressionSavingsMilli}`);

    // Zero-LLM Ear parse
    const earRes = await callTool(mcp, 2, 'odin_crucible', {
      action: 'reflex_run',
      inputText: 'Huginn depends on Mimir.',
    });
    assert.equal(earRes.result.structuredContent.matched, true);
    assert.deepEqual(earRes.result.structuredContent.bindings, { SUBJ: 'Huginn', OBJ: 'Mimir' });
    assert.ok(earRes.result.structuredContent.tokensSavedEstimate > 0);

    // Zero-LLM Mouth realize
    const mouthRes = await callTool(mcp, 3, 'odin_crucible', {
      action: 'reflex_run',
      conceptId: depRule.rule.id,
      bindings: { SUBJ: 'Norn', OBJ: 'Yggdrasil' },
    });
    assert.equal(mouthRes.result.structuredContent.ok, true);
    assert.equal(mouthRes.result.structuredContent.text, 'Norn depends on Yggdrasil.');
    assert.ok(mouthRes.result.structuredContent.tokensSavedEstimate > 0);

    // Live weaning_gauge surfaces reflex count, hits, and estimated token savings
    const gauge = await callTool(mcp, 4, 'odin_crucible', { action: 'weaning_gauge' });
    const rm = gauge.result.structuredContent.reflexMetrics;
    assert.ok(rm.activeRuleCount >= 1);
    assert.equal(rm.reflexParseHits, 1);
    assert.equal(rm.reflexRealizeHits, 1);
    assert.ok(rm.estimatedLlmTokensSaved >= 24);
    assert.match(gauge.result.content[0].text, /tokensSaved=~/);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Weaning 4: Nótt idle sleep automatically mines reflexes without mutating main canon', async () => {
  const { tmpDir, session } = makeTempSession({
    idleSleep: {
      enabled: true,
      idleAfterMs: 120,
      repeatIntervalMs: 120,
      maxCyclesPerIdle: 1,
      heapSoftLimitMb: 256,
    },
  });
  try {
    const world = session.getWorld();
    const pairs = [
      ['I-A1', 'Alpha', 'I-B1', 'Base'],
      ['I-A2', 'Beta', 'I-B2', 'Core'],
      ['I-A3', 'Gamma', 'I-B3', 'Grid'],
      ['I-A4', 'Delta', 'I-B4', 'Mesh'],
    ];
    for (const [aId, aTitle, bId, bTitle] of pairs) {
      seedVerifiedConcept(world, aId, aTitle, 'CPT');
      seedVerifiedConcept(world, bId, bTitle, 'CPT');
      world.links.push({
        id: `idle-rel-${aId}`,
        sourceNuid: aId,
        targetNuid: bId,
        relationshipType: 'depends_on',
        direction: 'forward',
      });
    }
    const cardCountBefore = world.cards.size;

    await delay(320);
    const st = session.getIdleSleepStatus();
    assert.equal(st.cyclesCompleted, 1);
    assert.ok(st.lastReflexRuleCount >= 1, `Expected idle sleep to mine reflexes, got ${JSON.stringify(st)}`);
    assert.equal(world.cards.size, cardCountBefore, 'Idle reflex mining must not mutate main canon');
  } finally {
    cleanup(tmpDir, session);
  }
});

test('Weaning 5: PR #22 tools/list schema ceilings remain intact', async () => {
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
