import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  YggdrasilLexicalGraph,
  createEngine,
  createInMemoryStore,
  defaultPermsForBoundaryState,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

function makeCard(nuid, title, content, extra = {}) {
  const perms = defaultPermsForBoundaryState('open');
  return {
    nuid,
    id: nuid,
    sig: extra.sig ?? 'CPT',
    type: extra.sig ?? 'CPT',
    templateId: extra.templateId ?? 'concept',
    title,
    content,
    tags: extra.tags ?? ['biology'],
    fields: {
      source_doc: extra.sourceDoc ?? 'anatomy-notes.md',
      source_tier: extra.sourceTier ?? 'textbook',
      status: extra.status ?? 'provisional',
      confidence_milli: String(extra.confidenceMilli ?? 780),
      source_start: '0',
      source_end: String(content.length),
      ...(extra.fields ?? {}),
    },
    boundary: {
      state: 'open',
      ...perms,
      clearance: 'public',
      summaryDigest: title,
    },
  };
}

test('Core Sleep runs merges and link discovery BEFORE build_context metadata under tight action budget', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const engine = createEngine({ store });
  const perms = defaultPermsForBoundaryState('open');
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['root'],
      content: 'Root anchor.',
      fields: { role: 'Root' },
      boundary: { state: 'open', ...perms, clearance: 'public', summaryDigest: 'Odin Core' },
    },
  });

  // Duplicate pair + linkable pair that all lack sleep_context_cues
  engine.commands.yggdrasil.commit({
    actor: 'creator:odin',
    batchId: 'b-prio-1',
    cards: [
      makeCard(
        'ODIN-CPT-SM01-FE-SYD',
        'Vagus Nerve',
        'Cranial nerve X carrying parasympathetic fibers to the heart and digestive tract.',
      ),
      makeCard(
        'ODIN-CPT-SM02-FE-SYD',
        'vagus nerves',
        'Plural duplicate entry for Vagus Nerve regulating cardiac rate and gut motility.',
      ),
      makeCard(
        'ODIN-CPT-SM03-FE-SYD',
        'Cardiac Plexus',
        'Autonomic nerve plexus receiving branches from Vagus Nerve to modulate heart rate.',
      ),
      makeCard(
        'ODIN-CPT-SM04-FE-SYD',
        'Sinoatrial Node',
        'Natural pacemaker tissue of the heart modulated by Cardiac Plexus.',
      ),
      makeCard(
        'ODIN-CPT-SM05-FE-SYD',
        'Medulla Oblongata',
        'Brainstem structure containing the dorsal motor nucleus of Vagus Nerve.',
      ),
    ],
    links: [],
  });

  const lexicon = new YggdrasilLexicalGraph();
  const res = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    lexicon,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 5,
    highConfidenceThreshold: 0.85,
  });

  assert.equal(res.ok, true);
  assert.ok(res.appliedCount >= 2, `Expected real actions applied, got ${res.appliedCount}`);
  assert.ok(
    res.summary.duplicatesMerged >= 1 || res.summary.linksAdded >= 1,
    `Expected merges or links BEFORE build_context starved budget, got summary=${JSON.stringify(res.summary)}`,
  );
  assert.ok(
    res.summary.duplicatesMerged + res.summary.linksAdded >= res.summary.contextBuilt,
    `Real merges+links should lead over context indexing: ${JSON.stringify(res.summary)}`,
  );
});

test('Bounded full-scan sweep scans configured batch without multi-minute stalls on 1,200 cards', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const engine = createEngine({ store });
  const batch = [];
  for (let i = 0; i < 1200; i += 1) {
    const id = `ODIN-CPT-SW${String(i).padStart(4, '0')}-SYD`;
    batch.push(
      makeCard(id, `Anatomical Structure ${i}`, `Structure ${i} contributes to systemic physiological function.`),
    );
  }
  engine.commands.yggdrasil.commit({ actor: 'creator:odin', batchId: 'b-1200', cards: batch, links: [] });

  const lexicon = new YggdrasilLexicalGraph();
  const t0 = performance.now();
  const res = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    lexicon,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 12,
    maxFullScanBatch: 250,
    sweepOffset: 0,
  });
  const ms = performance.now() - t0;

  assert.equal(res.ok, true);
  assert.equal(res.incremental.cardsScanned, 250);
  assert.equal(res.incremental.totalActiveCards, 1200);
  assert.equal(res.incremental.sweepOffsetNext, 250);
  assert.equal(res.incremental.sweepComplete, false);
  assert.ok(ms < 2500, `Bounded 250-card sweep took unexpectedly long: ${ms.toFixed(1)}ms`);
});

test('Observatory POST /api/sleep-cycle cleans ignored SIG/status whispers, prioritizes fact checks, and logs breakdown', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-sleep-fix-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function reqJson(route, method = 'GET', body = undefined) {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  }

  try {
    // Seed cards with unlinked mention + obsolete internal/essay whispers
    const commitRes = await reqJson('/api/yggdrasil/commit', 'POST', {
      cards: [
        {
          nuid: 'ODIN-CPT-SF01-FE-SYD',
          title: 'Abducens Nerve',
          sig: 'CPT',
          type: 'CPT',
          templateId: 'concept',
          tags: ['anatomy'],
          content: 'Controls the lateral rectus muscle of the eye.',
          fields: { source_doc: 'anatomy.md', status: '[TBD]' },
        },
        {
          nuid: 'ODIN-CPT-SF02-FE-SYD',
          title: 'Lateral Rectus Muscle',
          sig: 'CPT',
          type: 'CPT',
          templateId: 'concept',
          tags: ['anatomy'],
          content: 'Extraocular muscle innervated by Abducens Nerve.',
          fields: { source_doc: 'anatomy.md' },
        },
      ],
      links: [],
    });
    assert.equal(commitRes.status, 200);

    // Raise an ignored status whisper and counterexamples whisper plus an unlinked mention whisper
    const statusRes = await reqJson('/api/sleep-cycle/status', 'GET');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.status.whisperQueue.groupOrder[0], 'fact_check');
    assert.ok(statusRes.data.status.whisperQueue.groupOrder.includes('sig_questions'));
    assert.equal(
      statusRes.data.status.whisperQueue.groupOrder[statusRes.data.status.whisperQueue.groupOrder.length - 1],
      'synset_enrichment',
    );
    assert.equal(statusRes.data.status.maxActionsPerCycle, 12);

    const stepRes = await reqJson('/api/sleep-cycle', 'POST', {
      action: 'step',
      commitPolicy: 'auto-high-confidence',
      useLoopbackLm: false,
    });
    assert.equal(stepRes.status, 200);
    assert.ok(stepRes.data.coreSleep?.summary, 'Expected coreSleep summary in step response');
    assert.ok(
      stepRes.data.coreSleep.summary.linksAdded >= 1,
      `Expected linksAdded >= 1 on unlinked anatomy cards, got ${JSON.stringify(stepRes.data.coreSleep.summary)}`,
    );
    const activeWhispers = stepRes.data.whispers ?? [];
    assert.equal(
      activeWhispers.some((w) => w.kind === 'missing_sig_field' && ['status', 'cpt_counterexamples'].includes(String(w.field).toLowerCase())),
      false,
      'Ignored status / cpt_counterexamples whispers must never remain active',
    );
    const logLine = String(stepRes.data.status?.stats?.recentLog?.[0]?.detail ?? '');
    assert.match(logLine, /merges=\d+, links=\d+, tbds=\d+/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
