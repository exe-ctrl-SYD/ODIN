import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  YMIR_MAX_WANT_SHARE,
  YMIR_PROPOSAL_BUDGET,
  YmirOrgan,
  buildYmirLoreScriptDraft,
  createEngine,
  extractYmirOverlayDirectives,
} from '../packages/core/dist/index.js';
import { runYmirDraftInSandbox } from '../packages/swarm/dist/index.js';

async function httpJson(baseUrl, method, route, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(route, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      u,
      {
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : undefined,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode, json: text ? JSON.parse(text) : {} });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('7.1 13-ymir-sketch hand trace: FSM Idle -> Curious -> Focused, share cap 300, Proposal A pending, Proposal B blocked & logged', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-DOC-GLASS-FE-SYD', title: 'Glassvein Note', sig: 'DOC', type: 'DOC', content: 'Rumor vs verified customs.' },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-CPT-LEDGER-FE-SYD', title: 'Port Ledger', sig: 'CPT', type: 'CPT', content: 'Primary port tally.' },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-ymir-base',
      sourceNuid: 'ODIN-DOC-GLASS-FE-SYD',
      targetNuid: 'ODIN-CPT-LEDGER-FE-SYD',
      relationshipType: 'references',
      direction: 'forward',
      axis: 'epistemic',
      weightMilli: 500,
    },
  });

  const canonBefore = engine.queries.canonicalHash({ worldId: 'default' });
  const linkWeightBefore = engine.store.getWorld('default').links[0].weightMilli;

  const runHandTrace = () => {
    const ymir = new YmirOrgan({ mode: 'propose_only', seed: 1, initialMood: 'Idle' });
    const drives = { curiosity: 520, coherence: 200, rest: 150, calibration_gap: 610 };
    const traces = [
      { id: 'want_calibration', drive: 'calibration_gap', intensityMilli: 610, traceRef: 'miss:rumor@800:5/10', evidenceSummary: 'Rumor tier 800->5/10' },
      { id: 'want_curiosity', drive: 'curiosity', intensityMilli: 520, traceRef: 'gap:glassvein_unlinked', evidenceSummary: 'Unlinked law terms' },
      { id: 'want_coherence', drive: 'coherence', intensityMilli: 200, traceRef: 'conflict:1', evidenceSummary: 'Single tension' },
      // Deliberately untraced bogus want must be dropped & logged!
      { id: 'want_phantom', drive: 'curiosity', intensityMilli: 999, traceRef: '', evidenceSummary: 'No trace' },
    ];

    // Step 1: Idle -> Curious
    const s1 = ymir.stepMood(drives, traces);
    assert.equal(s1.moodBefore, 'Idle');
    assert.equal(s1.moodAfter, 'Curious');
    assert.equal(s1.selection.selectedDrive, 'calibration_gap');
    assert.equal(s1.selection.attentionShareMilli, YMIR_MAX_WANT_SHARE);
    assert.ok(s1.selection.droppedUntracedIds.includes('want_phantom'));

    // Step 2: Curious -> Focused
    const s2 = ymir.stepMood(drives, traces);
    assert.equal(s2.moodBefore, 'Curious');
    assert.equal(s2.moodAfter, 'Focused');

    // Proposal A (legal draft): put 200 milli into [TBD] sink for rumor tier
    const draftA = '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n$RumorCeiling = [700]\n';
    const verdictA = runYmirDraftInSandbox(engine, draftA, { worldId: 'default', seed: 1 });
    assert.equal(verdictA.passed, true);

    const recA = ymir.recordDraftEvaluation({
      proposalId: 'prop_A',
      wantId: s1.selection.selectedTrace.id,
      traceRef: s1.selection.selectedTrace.traceRef,
      attentionShareMilli: s1.selection.attentionShareMilli,
      draftLoreScript: draftA,
      sandboxId: verdictA.sandboxId,
      hardVerifier: 'sealed_key',
      kitScores: verdictA.kitScores,
      promisePassed: verdictA.promisePassed,
      secrecyPassed: verdictA.secrecyPassed,
      deterministic: verdictA.deterministic,
      improvedOverBaseline: verdictA.improvedOverBaseline,
    });
    assert.equal(recA.accepted, true);
    assert.equal(recA.overlayEntry.version, 1);
    assert.equal(recA.overlayEntry.approvalState, 'pending');
    assert.ok(recA.dualQueue.mainWhisperRecord.message.startsWith('[YMIR]'));
    assert.equal(recA.dualQueue.ymirQueueRecord.overlayVersion, 1);

    // Proposal B (illegal draft): tries to overwrite $MaxWantShare = 900 inside Promise Book
    const draftB = '---\nlorescript: "5.0"\n---\n$MaxWantShare = [900]\n';
    const verdictB = runYmirDraftInSandbox(engine, draftB, { worldId: 'default', seed: 1 });
    assert.equal(verdictB.passed, false);
    assert.equal(verdictB.promisePassed, false);

    const recB = ymir.recordDraftEvaluation({
      proposalId: 'prop_B',
      wantId: 'want_curiosity',
      traceRef: 'gap:glassvein_unlinked',
      attentionShareMilli: 300,
      draftLoreScript: draftB,
      sandboxId: verdictB.sandboxId,
      hardVerifier: 'sealed_key',
      kitScores: verdictB.kitScores,
      promisePassed: verdictB.promisePassed,
      secrecyPassed: verdictB.secrecyPassed,
      deterministic: verdictB.deterministic,
      improvedOverBaseline: verdictB.improvedOverBaseline,
      failureReason: verdictB.reason,
    });
    assert.equal(recB.accepted, false);
    assert.equal(recB.lesson.category, 'promise_violation');
    assert.equal(ymir.getVersionedOverlay().length, 1);
    assert.equal(ymir.proposalsUsed, 2);
    assert.ok(ymir.getThoughtLog().length >= 5);

    return ymir;
  };

  const run1 = runHandTrace();
  const run2 = runHandTrace();
  assert.equal(run1.computeReplayHash(), run2.computeReplayHash());
  assert.equal(engine.queries.canonicalHash({ worldId: 'default' }), canonBefore);
  assert.equal(engine.store.getWorld('default').links[0].weightMilli, linkWeightBefore);
});

test('7.2 Both propose_only and auto modes emit to BOTH Ymir & main Whisper queues, while Promise Book & Huginn secrecy stay enforced', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-VAULT-FE-SYD',
      title: 'Sealed Vault Cipher',
      sig: 'LOC',
      type: 'LOC',
      content: 'Classified vault secret.',
      boundary: {
        state: 'sealed',
        ownerId: 'creator:odin',
        clearance: 'author-only',
        summaryDigest: 'Sealed',
        permissions: {
          creatorRead: true,
          creatorWrite: true,
          playerRead: false,
          playerWrite: false,
          agentRead: false,
          agentWrite: false,
          allowAiSynthesis: false,
        },
      },
    },
  });

  const canonBefore = engine.queries.canonicalHash({ worldId: 'default' });
  const ymir = new YmirOrgan({ mode: 'auto', seed: 7 });
  assert.equal(ymir.mode, 'auto');

  // Auto mode rejects draft that references sealed card title
  const leakyDraft = '---\nlorescript: "5.0"\n---\n// Leaks Sealed Vault Cipher\n$RumorTbdSink = [200]\n';
  const leakVerdict = runYmirDraftInSandbox(engine, leakyDraft, { worldId: 'default', seed: 7 });
  assert.equal(leakVerdict.passed, false);
  assert.equal(leakVerdict.secrecyPassed, false);

  // Auto mode auto-activates valid overlay entry ONLY inside VersionedOverlay and emits BOTH queues
  const cleanDraft = '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n';
  const cleanVerdict = runYmirDraftInSandbox(engine, cleanDraft, { worldId: 'default', seed: 7 });
  assert.equal(cleanVerdict.passed, true);

  const kept = ymir.recordDraftEvaluation({
    proposalId: 'auto_prop_1',
    wantId: 'calibration_gap',
    traceRef: 'miss:auto',
    attentionShareMilli: 250,
    draftLoreScript: cleanDraft,
    sandboxId: cleanVerdict.sandboxId,
    hardVerifier: 'sealed_key',
    kitScores: cleanVerdict.kitScores,
    promisePassed: cleanVerdict.promisePassed,
    secrecyPassed: cleanVerdict.secrecyPassed,
    deterministic: cleanVerdict.deterministic,
    improvedOverBaseline: cleanVerdict.improvedOverBaseline,
  });
  assert.equal(kept.accepted, true);
  assert.equal(kept.overlayEntry.approvalState, 'auto_active');
  assert.equal(kept.overlayEntry.mode, 'auto');
  assert.equal(kept.dualQueue.ymirQueueRecord.approvalState, 'auto_active');
  assert.ok(kept.dualQueue.mainWhisperRecord.message.includes('status="auto_active"'));

  // Budget caps strictly at 3
  ymir.recordDraftEvaluation({
    proposalId: 'auto_prop_2', wantId: 'w2', traceRef: 't2', attentionShareMilli: 100, draftLoreScript: cleanDraft,
    sandboxId: 'sb2', hardVerifier: 'sealed_key', kitScores: { baseline: 700, kitB: 900 },
    promisePassed: true, secrecyPassed: true, deterministic: true, improvedOverBaseline: true,
  });
  ymir.recordDraftEvaluation({
    proposalId: 'auto_prop_3', wantId: 'w3', traceRef: 't3', attentionShareMilli: 100, draftLoreScript: cleanDraft,
    sandboxId: 'sb3', hardVerifier: 'sealed_key', kitScores: { baseline: 700, kitB: 900 },
    promisePassed: true, secrecyPassed: true, deterministic: true, improvedOverBaseline: true,
  });
  const overBudget = ymir.recordDraftEvaluation({
    proposalId: 'auto_prop_4', wantId: 'w4', traceRef: 't4', attentionShareMilli: 100, draftLoreScript: cleanDraft,
    sandboxId: 'sb4', hardVerifier: 'sealed_key', kitScores: { baseline: 700, kitB: 900 },
    promisePassed: true, secrecyPassed: true, deterministic: true, improvedOverBaseline: true,
  });
  assert.equal(overBudget.accepted, false);
  assert.equal(ymir.proposalsUsed, YMIR_PROPOSAL_BUDGET);

  // Even in auto mode, live canon hash is NEVER touched
  assert.equal(engine.queries.canonicalHash({ worldId: 'default' }), canonBefore);
});

test('7.3 Observatory HTTP /api/ymir/* endpoints expose thoughtLog, mode toggle, and dual Whisper + Ymir queues', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-ymir-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const s0 = await httpJson(baseUrl, 'GET', '/api/ymir/state');
    assert.equal(s0.status, 200);
    assert.equal(s0.json.snapshot.mode, 'propose_only');

    // Propose illegal draft -> HTTP 422 + recorded in lessonDiary + thoughtLog
    const bad = await httpJson(baseUrl, 'POST', '/api/ymir/propose', {
      draftLoreScript: '---\nlorescript: "5.0"\n---\n$MaxWantShare = [900]\n',
      wantId: 'calibration_gap',
      traceRef: 'miss:http_bad',
    });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.ok, false);

    // Propose valid draft in propose_only -> staged in BOTH /api/ymir/queue and /api/whispers
    const good1 = await httpJson(baseUrl, 'POST', '/api/ymir/propose', {
      draftLoreScript: '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n',
      wantId: 'calibration_gap',
      traceRef: 'miss:http_good1',
    });
    assert.equal(good1.status, 200);
    assert.equal(good1.json.overlayEntry.approvalState, 'pending');

    // Toggle to auto mode -> auto_active & also routed into both queues
    const m1 = await httpJson(baseUrl, 'POST', '/api/ymir/mode', { mode: 'auto' });
    assert.equal(m1.status, 200);
    assert.equal(m1.json.mode, 'auto');

    const tickRes = await httpJson(baseUrl, 'POST', '/api/ymir/tick', {
      resetBudget: true,
      drives: { curiosity: 520, coherence: 200, rest: 150, calibration_gap: 610 },
    });
    assert.equal(tickRes.status, 200);

    const qRes = await httpJson(baseUrl, 'GET', '/api/ymir/queue');
    assert.equal(qRes.status, 200);
    assert.ok(qRes.json.ymirQueue.length >= 1);
    assert.ok(qRes.json.mainWhisperYmirItems.length >= 1);
    assert.ok(qRes.json.mainWhisperYmirItems.some((w) => w.kind === 'ymir_proposal' && w.source === 'ymir'));

    const wRes = await httpJson(baseUrl, 'GET', '/api/whispers');
    assert.equal(wRes.status, 200);
    assert.ok((wRes.json.whispers ?? []).some((w) => String(w.message ?? '').startsWith('[YMIR]')));

    const thRes = await httpJson(baseUrl, 'GET', '/api/ymir/thoughts');
    assert.equal(thRes.status, 200);
    assert.ok(thRes.json.thoughtLog.length >= 3);
    assert.ok(thRes.json.lessonDiary.some((l) => l.category === 'promise_violation'));

    const appRes = await httpJson(baseUrl, 'POST', '/api/ymir/approve', { version: 1 });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.entry.approvalState, 'approved');
    assert.ok(appRes.json.appliedDirectives);
    assert.equal(appRes.json.appliedDirectives.version, 1);
    assert.equal(appRes.json.appliedDirectives.rumorTbdSinkMilli, 200);

    // Verify buildYmirLoreScriptDraft & extractYmirOverlayDirectives directly
    const drafted = buildYmirLoreScriptDraft({
      drive: 'curiosity',
      attentionShareMilli: 240,
      traceRef: 'gaps:3',
      gapTerm: 'breastplate',
    });
    assert.ok(drafted.includes('@QUERY:bfs("breastplate", 2)'));
    const dirs = extractYmirOverlayDirectives(appRes.json.entry);
    assert.equal(dirs.rumorTbdSinkMilli, 200);

    // Verify GET /api/ingest/progress endpoint responds cleanly
    const progRes = await httpJson(baseUrl, 'GET', '/api/ingest/progress');
    assert.equal(progRes.status, 200);
    assert.equal(progRes.json.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
