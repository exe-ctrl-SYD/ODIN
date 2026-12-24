// Honest sleep-cycle defaults, 1,000-card consolidation, offline continuation, idle/capped states, and link index parity.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  DEFAULT_SLEEP_CYCLE_CONFIG,
  createEngine,
  createInMemoryStore,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

function buildThousandCardVaultInputs() {
  const cards = [
    {
      id: 1,
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['odin-core', 'root'],
      content: 'Root system anchor.',
      fields: { odin_system_protected: true },
    },
    {
      id: 2,
      nuid: 'ODIN-CPT-NEUR1-FE-SYD',
      title: 'Neuron',
      sig: 'CPT',
      type: 'CPT',
      tags: ['biology'],
      content: 'A Neuron transmits electrochemical signals across synapses.',
      fields: { status: 'provisional', confidence_milli: '540', source_doc: 'neuro-text', source_start: '10', source_end: '60' },
    },
    {
      id: 3,
      nuid: 'ODIN-CPT-NEUR2-FE-SYD',
      title: 'Neurons',
      sig: 'CPT',
      type: 'CPT',
      tags: ['biology'],
      content: 'Neurons relay action potentials across synaptic junctions.',
      fields: { status: 'provisional', confidence_milli: '510', source_doc: 'neuro-text' },
    },
    {
      id: 4,
      nuid: 'ODIN-CPT-TBD1-FE-SYD',
      title: 'Synapse Gate',
      sig: 'CPT',
      type: 'CPT',
      tags: ['tbd'],
      content: 'Synapse Gate modulates neurotransmitter release between axon terminals and dendrites.',
      fields: { status: 'tbd', confidence_milli: '240', source_doc: 'neuro-text' },
    },
  ];
  const links = [];

  for (let i = 5; i <= 1005; i += 1) {
    cards.push({
      id: i,
      nuid: `ODIN-CPT-B${i}-FE-SYD`,
      title: `Circuit Element ${i}`,
      sig: 'CPT',
      type: 'CPT',
      tags: ['settled'],
      content: `Circuit Element ${i} participates in signal pathway ${i % 25}.`,
      fields: {
        status: 'provisional',
        confidence_milli: '620',
        source_doc: 'circuits-doc',
        source_start: String(i * 10),
        source_end: String(i * 10 + 35),
      },
    });
    if (i > 5 && i % 4 === 0) {
      links.push({
        id: `lnk-init-${i}`,
        sourceNuid: `ODIN-CPT-B${i - 1}-FE-SYD`,
        targetNuid: `ODIN-CPT-B${i}-FE-SYD`,
        relationshipType: 'connects_to',
        direction: 'forward',
        axis: 'causal',
        isBidirectional: false,
      });
    }
  }
  return { cards, links };
}

test('core sleep cycle runs cleanly past 1,000 cards using inverted link index without hitting legacy 500-card cap', () => {
  assert.ok(DEFAULT_SLEEP_CYCLE_CONFIG.caps.maxTotalCards >= 50_000);
  const { cards, links } = buildThousandCardVaultInputs();
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
      cards,
      links,
    },
  });
  const engine = createEngine({ store });

  const startedAt = Date.now();
  const res = runCoreSleepCycleStep({
    engine,
    role: 'creator',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 16,
    cycleNumber: 1,
  });
  const elapsedMs = Date.now() - startedAt;

  assert.equal(res.ok, true);
  assert.ok(res.appliedCount > 0, `Expected appliedCount > 0 on 1,000-card vault, got ${res.appliedCount}`);
  assert.equal(res.progressed, true);
  assert.ok(elapsedMs < 2000, `Expected 1,000-card sleep step < 2000ms, took ${elapsedMs}ms`);
  assert.notEqual(res.capped, true);

  // Confirm stage-review on the same 1,000-card vault stages proposals cleanly without stalling
  const staged = runCoreSleepCycleStep({
    engine,
    role: 'creator',
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 16,
    cycleNumber: 2,
  });
  assert.equal(staged.ok, true);
  assert.ok(staged.stagedCount > 0);

  // Verify link index integrity across all links after core consolidation steps
  const worldAfter = engine.store.getWorld('default');
  const seenIds = new Set();
  const seenUndirectedTriples = new Set();
  for (const lnk of worldAfter.links.values()) {
    assert.ok(typeof lnk.id === 'string' && lnk.id.length > 0, 'Every link must have a non-empty id');
    assert.equal(seenIds.has(lnk.id), false, `Duplicate link id found: ${lnk.id}`);
    seenIds.add(lnk.id);
    assert.ok(typeof lnk.sourceNuid === 'string' && lnk.sourceNuid.length > 0);
    assert.ok(typeof lnk.targetNuid === 'string' && lnk.targetNuid.length > 0);
    assert.notEqual(lnk.sourceNuid, lnk.targetNuid);
    const a = lnk.sourceNuid < lnk.targetNuid ? lnk.sourceNuid : lnk.targetNuid;
    const b = lnk.sourceNuid < lnk.targetNuid ? lnk.targetNuid : lnk.sourceNuid;
    const triple = `${a}::${b}::${lnk.relationshipType}`;
    assert.equal(seenUndirectedTriples.has(triple), false, `Duplicate undirected link triple found: ${triple}`);
    seenUndirectedTriples.add(triple);
  }
});

test('Observatory sleep-cycle continues offline on 1,000-card vault and reports idle/capped/waiting_on_model honestly', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-sleep-honesty-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession } = serverMod;
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    // 1. Zero-work clean vault with no whispers -> must report idle, NEVER progressed
    const idleStep = await fetch(`${base}/api/sleep-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'step',
        commitPolicy: 'auto-high-confidence',
        useLoopbackLm: false,
      }),
    }).then((r) => r.json());
    assert.equal(idleStep.ok, true);
    assert.equal(idleStep.appliedCount, 0);
    assert.equal(idleStep.stagedCount, 0);
    assert.equal(idleStep.progressed, false);
    assert.equal(idleStep.stepAction, 'idle');
    assert.equal(idleStep.displayState, 'idle');
    assert.equal(idleStep.status.stats.recentLog[0]?.action, 'idle');

    // 2. Import 1,005-card vault into clean workspace and run with unreachable loopback LM
    const { cards, links } = buildThousandCardVaultInputs();
    const importRes = await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          settings: { authoringMode: 'discovery' },
          cards,
          links,
        },
      }),
    }).then((r) => r.json());
    assert.equal(importRes.ok, true);
    assert.ok(importRes.importedCards >= 1000);

    const largeOfflineStep = await fetch(`${base}/api/sleep-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'step',
        commitPolicy: 'auto-high-confidence',
        maxActionsPerCycle: 10,
        useLoopbackLm: true,
        loopbackUrl: 'http://127.0.0.1:1/api/generate',
      }),
    }).then((r) => r.json());

    assert.equal(largeOfflineStep.ok, true);
    assert.ok(
      largeOfflineStep.appliedCount + largeOfflineStep.stagedCount > 0,
      'Expected offline core consolidation to make real progress on 1,000-card vault even with LM unreachable',
    );
    assert.equal(largeOfflineStep.stepAction, 'progressed');
    assert.equal(largeOfflineStep.progressed, true);
    assert.match(largeOfflineStep.displayState, /^(?:applied|staged) \d+$/);
    assert.ok(largeOfflineStep.status.caps.maxTotalCards >= 50_000);

    // 3. Explicit small card cap when no non-creation updates apply reports 'capped' cleanly
    resetIngestSession();
    const smallVault = [];
    for (let i = 1; i <= 12; i += 1) {
      smallVault.push({
        id: i + 10,
        nuid: `ODIN-CPT-CAP${i}-FE-SYD`,
        title: `Settled Node ${i}`,
        sig: 'CPT',
        type: 'CPT',
        tags: ['settled'],
        content: `Settled Node ${i} is grounded.`,
        fields: {
          status: 'asserted',
          confidence_milli: '920',
          source_doc: 'doc-a',
          source_start: '0',
          source_end: '20',
          sleep_context_cues: 'grounded',
          sleep_context_summary: `Settled Node ${i} (CPT) | cues: grounded`,
        },
      });
    }
    await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: true,
        snapshot: { version: 1, tick: 1, cards: smallVault, links: [] },
      }),
    });

    const cappedStep = await fetch(`${base}/api/sleep-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'step',
        commitPolicy: 'auto-high-confidence',
        useLoopbackLm: false,
        caps: { maxTotalCards: 10 },
      }),
    }).then((r) => r.json());
    assert.equal(cappedStep.ok, true);
    assert.equal(cappedStep.status.capStatus.canCreateCard, false);
    assert.equal(cappedStep.displayState, 'capped');
    assert.match(cappedStep.displayReason, /Cards \d+ >= 10 cap/);

    // 4. Settled vault with queued whisper & unreachable loopback LM reports waiting_on_model honestly
    resetIngestSession();
    await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          cards: [
            {
              id: 501,
              nuid: 'ODIN-CPT-WAIT1-FE-SYD',
              title: 'WaitCheck',
              sig: 'CPT',
              type: 'CPT',
              tags: ['settled', 'physics', 'quantum', 'phase'],
              content: 'WaitCheck calibrates flux modulators during dark cycles.',
              fields: {
                status: 'asserted',
                confidence_milli: '920',
                source_doc: 'doc-w',
                source_start: '0',
                source_end: '30',
                sleep_context_cues: 'flux',
                sleep_context_summary: 'WaitCheck (CPT) | cues: flux',
                odin_tags: 'settled, physics, quantum, phase',
              },
            },
          ],
          links: [],
        },
      }),
    });
    for (let s = 0; s < 3; s += 1) {
      const settle = await fetch(`${base}/api/sleep-cycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'step', commitPolicy: 'auto-high-confidence', useLoopbackLm: false }),
      }).then((r) => r.json());
      if (settle.appliedCount === 0 && settle.stagedCount === 0) break;
    }
    const waitingStep = await fetch(`${base}/api/sleep-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'step',
        commitPolicy: 'auto-high-confidence',
        useLoopbackLm: true,
        loopbackUrl: 'http://127.0.0.1:1/api/generate',
      }),
    }).then((r) => r.json());
    assert.equal(waitingStep.ok, true);
    assert.equal(waitingStep.appliedCount, 0);
    assert.equal(waitingStep.stagedCount, 0);
    assert.equal(waitingStep.progressed, false);
    assert.equal(waitingStep.stepAction, 'idle');
    assert.equal(waitingStep.status.lmStatus, 'waiting_on_model');
    assert.equal(waitingStep.displayState, 'waiting_on_model');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
