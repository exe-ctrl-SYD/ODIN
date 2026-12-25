// @target: /scripts/sleep-consolidation-ring1.test.mjs [new file] | @lang: javascript | @theory: Sleep Consolidation Hub (Nótt v2) Ring 1 Verification
// @intent: Verify P0 fail-closed role default in sleepCycle.ts, Job 0 bounded working-buffer triage (256 cap, 20-tick expiry, >=500 milli stage), consolidationReceipt determinism across LANG=C vs tr_TR.UTF-8, wakeUpActionQueue ranking/limits (12 default / 32 max), GOAP non-starvation, and zero canary leakage across Core, REST v1, and MCP.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  WORKING_BUFFER_EXPIRY_TICKS,
  WORKING_BUFFER_MAX_ENTRIES,
  appendToWorkingBuffer,
  buildWakeUpActionQueueFromWorld,
  createEngine,
  planSleepConsolidationGoap,
  runCoreSleepCycleStep,
  scoreWorkingBufferEntryMilli,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const CANARY_ID = 'CANARY-SLEEP-R1';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function httpRequest(baseUrl, urlPath, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      u,
      {
        method,
        headers: {
          ...(payload !== null ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, text, json });
        });
      },
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function seedRing1Fixture(engine) {
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-SEC-R1-CANARY',
      title: `Secret ${CANARY_ID}`,
      sig: 'SEC',
      type: 'SEC',
      tags: ['#contradiction_detected', '#needs_review', '#leakage_risk'],
      content: `Hidden sealed canary ${CANARY_ID}.`,
      fields: { status: 'disputed', contradiction_flag: 'true', secret_val: CANARY_ID },
      boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed canary' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-R1-CONTRA-B',
      title: 'Valve Pressure Beta',
      sig: 'CPT',
      type: 'CPT',
      tags: ['#contradiction_detected', 'human_canon'],
      content: 'Valve pressure reads 420 kPa in log B.',
      fields: { status: 'disputed', contradiction_flag: 'true' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-R1-CONTRA-A',
      title: 'Valve Pressure Alpha',
      sig: 'CPT',
      type: 'CPT',
      tags: ['#contradiction_detected', 'human_canon'],
      content: 'Valve pressure reads 120 kPa in log A.',
      fields: { status: 'disputed', contradiction_flag: 'true' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-R1-REVIEW',
      title: 'Thermal Sensor Calibration',
      sig: 'CPT',
      type: 'CPT',
      tags: ['#needs_review', 'human_canon'],
      content: 'Needs calibration review after drift alert.',
      fields: { status: 'provisional' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-R1-STALE',
      title: 'Archive Mirror Note',
      sig: 'CPT',
      type: 'CPT',
      tags: ['#stale_claim', 'human_canon'],
      content: 'Old mirror location may be stale.',
      fields: { status: 'provisional' },
    },
  });
}

function buildRing1Buffer() {
  return [
    {
      entryId: 'wb-chatter-old',
      sourceKind: 'chat',
      sourceId: 'ws-default',
      text: 'ok cool thanks!',
      salienceSignals: {},
      scoreMilli: 0,
      ageTicks: WORKING_BUFFER_EXPIRY_TICKS,
      triaged: false,
    },
    {
      entryId: 'wb-chatter-fresh',
      sourceKind: 'chat',
      sourceId: 'ws-default',
      text: 'brb checking coffee',
      salienceSignals: { repeat: 1 },
      scoreMilli: 200,
      ageTicks: 3,
      triaged: false,
    },
    {
      entryId: 'wb-rumor-1',
      sourceKind: 'sidecar',
      sourceId: 'doc-copy-a',
      text: 'Relay 7 switched to backup bus.',
      salienceSignals: { explicitFact: 1, newEntity: 1 },
      scoreMilli: 600,
      ageTicks: 1,
      triaged: false,
      sourceFamilyId: 'fam-rumor-relay7',
    },
    {
      entryId: 'wb-rumor-2',
      sourceKind: 'sidecar',
      sourceId: 'doc-copy-b',
      text: 'Quoted copy: Relay 7 switched to backup bus.',
      salienceSignals: { explicitFact: 1, repeat: 1 },
      scoreMilli: 500,
      ageTicks: 1,
      triaged: false,
      sourceFamilyId: 'fam-rumor-relay7',
    },
  ];
}

test('Ring 1 core: P0 fail-closed role, Job 0 triage/expiry, 256 cap, sourceFamilyId hook & GOAP balance', () => {
  const engine = createEngine({ seed: 42 });
  seedRing1Fixture(engine);
  const world = engine.store.getWorld('default');
  const tagsBefore = Array.from(world.cards.values()).map((c) => [c.nuid, [...c.tags]]);

  // Pure integer salience formula check
  assert.equal(scoreWorkingBufferEntryMilli({ newEntity: 1, explicitFact: 1 }), 600);
  assert.equal(scoreWorkingBufferEntryMilli({ correction: 1, decision: 1, repeat: 2 }), 1000);
  assert.equal(scoreWorkingBufferEntryMilli({}), 0);

  // Working buffer strict 256 cap (drops oldest expired/triaged first)
  let buf = [];
  for (let i = 0; i < 300; i += 1) {
    buf = appendToWorkingBuffer(buf, {
      entryId: `cap-${i}`,
      sourceKind: 'chat',
      sourceId: 'cap-test',
      text: `msg ${i}`,
      salienceSignals: {},
      scoreMilli: 0,
      ageTicks: i === 5 ? 25 : 0,
      triaged: false,
    });
  }
  assert.equal(buf.length, WORKING_BUFFER_MAX_ENTRIES);
  assert.equal(buf.some((e) => e.entryId === 'cap-5'), false, 'Expired entry must be evicted first');

  // Missing role MUST fail closed to 'external' and hide CANARY-SLEEP-R1 completely
  const noRoleStep = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    observer: 'creator:spoof',
    // role intentionally omitted
    workingBuffer: buildRing1Buffer(),
    cycleNumber: 1,
  });
  assert.equal(noRoleStep.commitPolicy, 'stage-review');
  assert.equal(noRoleStep.consolidationReceipt.bufferDropped, 1);
  assert.equal(noRoleStep.summary.workingBufferStaged, 2);
  assert.equal(noRoleStep.summary.workingBufferDropped, 1);

  // sourceFamilyId hook preserved on staged provisional shadowBlock proposals
  const rumorProps = noRoleStep.proposals.filter((p) => p.job === 'triage_working_buffer');
  assert.equal(rumorProps.length, 2);
  for (const rp of rumorProps) {
    assert.equal(rp.safeToAutoApply, false);
    assert.equal(rp.applied, false);
    assert.equal(rp.detail?.shadowBlock, true);
    assert.equal(rp.detail?.provisionalStatus, 'provisional');
    assert.equal(rp.detail?.sourceFamilyId, 'fam-rumor-relay7');
  }

  // Fresh chatter aged by +1 tick, not dropped
  const freshAfter = noRoleStep.workingBufferAfter?.find((e) => e.entryId === 'wb-chatter-fresh');
  assert.equal(freshAfter?.ageTicks, 4);
  assert.equal(freshAfter?.triaged, false);

  // Zero canary leaks in wakeUpActionQueue or proposals for omitted role / spoofed observer
  const noRoleText = JSON.stringify({
    receipt: noRoleStep.consolidationReceipt,
    queue: noRoleStep.wakeUpActionQueue,
    proposals: noRoleStep.proposals,
  });
  assert.equal(noRoleText.includes(CANARY_ID), false);
  assert.equal(noRoleText.includes('ODIN-SEC-R1-CANARY'), false);

  // Contradiction priority order + compareCodeUnit(cardNuid) tie-break
  assert.equal(noRoleStep.wakeUpActionQueue[0]?.cardNuid, 'ODIN-CPT-R1-CONTRA-A');
  assert.equal(noRoleStep.wakeUpActionQueue[0]?.priorityMilli, 950);
  assert.equal(noRoleStep.wakeUpActionQueue[1]?.cardNuid, 'ODIN-CPT-R1-CONTRA-B');
  assert.equal(noRoleStep.wakeUpActionQueue[1]?.priorityMilli, 950);

  // Creator sees canary; non-creator never does
  const creatorStep = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    observer: 'creator:odin',
    role: 'creator',
    workingBuffer: buildRing1Buffer(),
    cycleNumber: 1,
  });
  assert.ok(
    creatorStep.wakeUpActionQueue.some((q) => q.cardNuid === 'ODIN-SEC-R1-CANARY'),
    'Creator must see sealed canary in wakeUpActionQueue',
  );
  assert.notEqual(
    creatorStep.consolidationReceipt.inputDigest,
    noRoleStep.consolidationReceipt.inputDigest,
    'Non-creator inputDigest must not include sealed canary card',
  );

  // Human card.tags completely unchanged under default stage-review
  for (const [nuid, beforeTags] of tagsBefore) {
    assert.deepEqual(world.cards.get(nuid)?.tags, beforeTags);
  }

  // GOAP planner schedules Job 0 without starving merge/link/confidence
  const goap = planSleepConsolidationGoap({
    actionBudget: 12,
    pressure: {
      workingBufferPresent: true,
      duplicatesPresent: true,
      unlinkedPresent: true,
      confidenceWorkPresent: true,
      tbdOrDiscoveryPresent: true,
      contextWorkPresent: true,
    },
    cycleNumber: 1,
    tick: 1,
  });
  assert.ok(goap.jobOrder.includes('triage_working_buffer'));
  assert.ok(goap.budgetByJob.triage_working_buffer >= 1);
  assert.ok(goap.budgetByJob.triage_working_buffer <= 3, 'Job 0 must not starve merges/links/confidence');
  assert.ok(goap.budgetByJob.merge_duplicates >= 1);
  assert.ok(goap.budgetByJob.link_ideas >= 1);
  assert.ok(goap.budgetByJob.revise_confidence >= 1);
});

test('Ring 1 wakeUpActionQueue enforces default cap 12 and hard max 32 plus settled [TBD] ordering', () => {
  const engine = createEngine({ seed: 7 });
  const world = engine.store.getWorld('default');
  for (let i = 0; i < 40; i += 1) {
    const pad = String(i).padStart(2, '0');
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: `ODIN-CPT-LIM-${pad}`,
        title: `Review Node ${pad}`,
        sig: 'CPT',
        type: 'CPT',
        tags: [i % 2 === 0 ? '#needs_review' : '#stale_claim'],
        content: `Public node ${pad}.`,
        fields: {},
      },
    });
  }
  const defaultQueue = buildWakeUpActionQueueFromWorld(world, {
    observer: 'external:reader',
    role: 'external',
  });
  assert.equal(defaultQueue.length, 12);
  assert.ok(defaultQueue.every((q) => q.reason === 'needs_review'));

  const maxQueue = buildWakeUpActionQueueFromWorld(world, {
    observer: 'external:reader',
    role: 'external',
    settledTbdNuids: ['ODIN-CPT-LIM-39'],
    limit: 99,
  });
  assert.equal(maxQueue.length, 32);
  assert.equal(maxQueue[0].cardNuid, 'ODIN-CPT-LIM-39');
  assert.equal(maxQueue[0].priorityMilli, 850);
  assert.equal(maxQueue[0].reason, 'tbd_settled');
});

test('Ring 1 consolidationReceipt digests match byte-for-byte across LANG=C and tr_TR.UTF-8', () => {
  const coreUrl = pathToFileURL(path.join(REPO_ROOT, 'packages', 'core', 'dist', 'index.js')).href;
  const snippet = `
    import { createEngine, runCoreSleepCycleStep } from ${JSON.stringify(coreUrl)};
    const engine = createEngine({ seed: 101 });
    for (const c of [
      { nuid: 'ODIN-CPT-LOC-A', title: 'Istanbul Beacon', sig: 'CPT', type: 'CPT', tags: ['#contradiction_detected'], content: 'Signal i.', fields: { status: 'disputed' } },
      { nuid: 'ODIN-CPT-LOC-B', title: 'Izmir Relay', sig: 'CPT', type: 'CPT', tags: ['#needs_review'], content: 'Signal I.', fields: { status: 'provisional' } },
    ]) engine.commands.card.create({ actor: 'creator:odin', mode: 'discovery', card: c });
    const step = runCoreSleepCycleStep({
      engine,
      worldId: 'default',
      observer: 'external:parity',
      role: 'external',
      cycleNumber: 1,
      workingBuffer: [
        { entryId: 'loc-1', sourceKind: 'chat', sourceId: 's', text: 'noise', salienceSignals: {}, scoreMilli: 0, ageTicks: 20, triaged: false },
        { entryId: 'loc-2', sourceKind: 'sidecar', sourceId: 's', text: 'fact', salienceSignals: { explicitFact: 1, newEntity: 1 }, scoreMilli: 600, ageTicks: 0, triaged: false, sourceFamilyId: 'fam-i' },
      ],
    });
    console.log(JSON.stringify({ receipt: step.consolidationReceipt, queue: step.wakeUpActionQueue }));
  `;
  const runLocale = (lang) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', snippet], {
      env: { ...process.env, LANG: lang, LC_ALL: lang },
      encoding: 'utf8',
    }).trim();

  const outC = runLocale('C');
  const outTr = runLocale('tr_TR.UTF-8');
  assert.equal(outC, outTr, 'consolidationReceipt and wakeUpActionQueue must match byte-for-byte across locales');
});

test('Ring 1 REST v1 & MCP: zero canary leaks on /api/v1/sidecar/sleep, smart-actions, odin_norn & odin_cortex', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r1-integ-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;
  delete process.env.ODIN_SIDECAR_TOKEN;

  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession, getSessionEngine } = serverMod;
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const mcpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r1-mcp-'));
  const mcpSession = createHeadlessOdinSession({
    dataRootDir: mcpDataDir,
    security: {
      defaultObserver: 'creator:odin',
      maxRole: 'creator',
      readOnly: false,
      workspaceLocked: false,
      profile: 'full',
      crucibleOptOut: true,
      crucibleCaptureExplicit: true,
    },
  });
  const mcpServer = createOdinMcpServer(mcpSession);

  try {
    seedRing1Fixture(getSessionEngine());
    seedRing1Fixture(mcpSession.getEngine());

    // PB-2: Non-writer cannot append workingBuffer via REST v1 sleep (403 FORBIDDEN).
    const restSleepRejectBuf = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: {
        role: 'player',
        observer: 'creator:spoof',
        limit: 12,
        workingBuffer: buildRing1Buffer(),
      },
    });
    assert.equal(restSleepRejectBuf.status, 403);
    assert.equal(restSleepRejectBuf.json.error.code, 'FORBIDDEN');

    // Seed buffer as writer, then trigger staged-only sleep as non-creator with spoofed creator observer.
    const restSleepWriter = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: {
        role: 'creator',
        observer: 'creator:odin',
        limit: 12,
        workingBuffer: buildRing1Buffer(),
      },
    });
    assert.equal(restSleepWriter.status, 200);
    assert.equal(restSleepWriter.json.data.consolidationReceipt.bufferDropped, 1);

    const restSleep = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: {
        role: 'player',
        observer: 'creator:spoof',
        limit: 12,
      },
    });
    assert.equal(restSleep.status, 200);
    assert.equal(restSleep.json.ok, true);
    assert.equal(restSleep.json.data.commitPolicy, 'stage');
    assert.equal(restSleep.json.data.observer, 'player:sidecar');
    assert.equal(restSleep.json.data.clampedFromEscalation, true);
    assert.ok(restSleep.json.data.consolidationReceipt);
    assert.equal(restSleep.text.includes(CANARY_ID), false);
    assert.equal(restSleep.text.includes('ODIN-SEC-R1-CANARY'), false);
    assert.equal(restSleep.json.data.wakeUpActionQueue[0]?.cardNuid, 'ODIN-CPT-R1-CONTRA-A');

    // REST v1 creator sleep saves creator receipt; subsequent non-creator smart-actions must NOT receive it
    const creatorRestSleep = await httpRequest(baseUrl, '/api/v1/sidecar/sleep', {
      method: 'POST',
      body: { role: 'creator', observer: 'creator:odin' },
    });
    assert.equal(creatorRestSleep.status, 200);
    assert.ok(creatorRestSleep.text.includes('ODIN-SEC-R1-CANARY'));

    const restSmartNonCreator = await httpRequest(
      baseUrl,
      '/api/v1/sidecar/smart-actions?role=player&observer=creator:spoof&limit=5',
    );
    assert.equal(restSmartNonCreator.status, 200);
    assert.equal(restSmartNonCreator.json.data.readOnly, true);
    assert.equal(restSmartNonCreator.json.data.consolidationReceipt, null, 'Creator receipt must not leak to non-creators');
    assert.ok(restSmartNonCreator.json.data.wakeUpActionQueue.length <= 5);
    assert.equal(restSmartNonCreator.text.includes(CANARY_ID), false);
    assert.equal(restSmartNonCreator.text.includes('ODIN-SEC-R1-CANARY'), false);

    // MCP: odin_crucible sleep_step (creator) -> odin_cortex consolidation_status (spoofed player) & odin_norn list_smart_actions
    const callMcp = (id, name, args) =>
      mcpServer.router.handleMessage(
        { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } },
        'r1-test',
      );
    const cruSleep = await callMcp(1, 'odin_crucible', { action: 'sleep_step', maxActions: 6 });
    assert.ok(cruSleep?.result?.structuredContent?.consolidationReceipt);
    assert.ok(Array.isArray(cruSleep?.result?.structuredContent?.wakeUpActionQueue));

    const ctxSpoof = await callMcp(2, 'odin_cortex', {
      action: 'consolidation_status',
      asObserver: 'creator:spoof',
      asRole: 'player',
      topK: 4,
    });
    assert.equal(ctxSpoof?.result?.structuredContent?.readOnly, true);
    assert.equal(ctxSpoof?.result?.structuredContent?.consolidationReceipt, null);
    assert.equal(JSON.stringify(ctxSpoof?.result).includes(CANARY_ID), false);
    assert.equal(JSON.stringify(ctxSpoof?.result).includes('ODIN-SEC-R1-CANARY'), false);

    const nornSpoof = await callMcp(3, 'odin_norn', {
      action: 'list_smart_actions',
      asObserver: 'creator:spoof',
      asRole: 'player',
      maxActions: 8,
    });
    assert.equal(nornSpoof?.result?.structuredContent?.readOnly, true);
    assert.ok(Array.isArray(nornSpoof?.result?.structuredContent?.wakeUpActionQueue));
    assert.equal(JSON.stringify(nornSpoof?.result).includes(CANARY_ID), false);
    assert.equal(JSON.stringify(nornSpoof?.result).includes('ODIN-SEC-R1-CANARY'), false);
  } finally {
    mcpServer.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    fs.rmSync(mcpDataDir, { recursive: true, force: true });
  }
});
