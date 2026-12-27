// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/phase-g-guardrails.test.mjs | @lang: javascript | @theory: Deterministic Reasoning Layer Prerequisites (G1-G4)
// @intent: Verify Phase G hard guardrails G1 (stage default), G2 (wall-clock determinism), G3 (locale-safe compareCodeUnit ranking), and G4 (zero-LM pure ODIN enforcement) using neutral synthetic fixtures only.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createDualControlState,
  normalizeTaskCardView,
  renderTaskLoreScriptBlock,
} from '../packages/core/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';
import {
  createTaskCard,
  isPassiveLmDisabled,
  stepTask,
} from '../apps/observatory/taskRunner.mjs';
import { updateAutonomySettings } from '../apps/observatory/sourceBoxes.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('G1: missing task_commit_policy defaults to stage with zero canon writes', async () => {
  const tmpDir = makeTempDir('odin-g1-');
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'creator:tester', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    const world = session.getWorld();
    const taskNuid = 'ODIN-PRJ-G1STAGE-FE-TST';

    // Deliberately omit task_commit_policy
    engine.commands.card.create({
      worldId: session.getWorldId(),
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        id: taskNuid,
        nuid: taskNuid,
        title: 'Task: G1 Missing Policy',
        sig: 'PRJ',
        type: 'PRJ',
        tags: ['odin-task'],
        content: '@TASK ODIN-PRJ-G1STAGE-FE-TST',
        fields: {
          task_id: taskNuid,
          task_goal: 'learn neutral index structures',
          task_mode: 'learn',
          task_status: 'running',
          task_steps_json: JSON.stringify(['scout_and_materialize', 'synthesize_findings']),
          task_step_index: '0',
          task_slices_run: '0',
          task_frontier_json: JSON.stringify([
            {
              id: 'slot-1',
              title: 'Alpha Index Node',
              sig: 'CON',
              summary: 'Neutral synthetic concept for G1 verification.',
              relation: 'part_of',
              done: false,
            },
          ]),
        },
      },
    });

    const normalized = normalizeTaskCardView(world.cards.get(taskNuid));
    assert.equal(normalized.commitPolicy, 'stage');
    assert.ok(renderTaskLoreScriptBlock({
      nuid: taskNuid,
      goal: normalized.goal,
      mode: normalized.mode,
      status: normalized.status,
      steps: normalized.steps,
      stepIndex: normalized.stepIndex,
    }).includes('(stage)'));

    const nonTaskCardsBefore = Array.from(world.cards.values()).filter((c) => !c.deleted && c.nuid !== taskNuid).length;
    const linksBefore = world.links.length;

    const stepRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
    });
    const out = stepRes.result.structuredContent;
    assert.equal(out.ok, true);
    assert.equal(out.committedOps, 0);
    assert.equal(out.batchId, null);
    assert.equal(out.task.commitPolicy, 'stage');
    assert.equal(out.task.stagedLowConf.length, 1);

    const nonTaskCardsAfter = Array.from(world.cards.values()).filter((c) => !c.deleted && c.nuid !== taskNuid).length;
    assert.equal(nonTaskCardsAfter, nonTaskCardsBefore);
    assert.equal(world.links.length, linksBefore);
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Observatory createTaskCard with omitted commitPolicy must also default to 'stage'
  const tmpObs = makeTempDir('odin-g1-obs-');
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpObs;
  try {
    const { resetIngestSession, getSessionEngine } = await import('../apps/observatory/server.mjs');
    const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
    resetIngestSession();
    const obsWorld = getSessionEngine().store.getWorld('default');
    const ctx = buildTaskRunnerCtx('creator:tester', 'creator', null);
    const created = createTaskCard('learn neutral observatory policy', ctx, { mode: 'learn' });
    assert.equal(created.ok, true);
    assert.equal(created.task.commitPolicy, 'stage');
    assert.equal(obsWorld.cards.get(created.task.nuid).fields.task_commit_policy, 'stage');
    const step1 = await stepTask(created.task.nuid, buildTaskRunnerCtx('creator:tester', 'creator', null));
    assert.equal(step1.ok, true);
    assert.equal(step1.committedOps, 0);
  } finally {
    fs.rmSync(tmpObs, { recursive: true, force: true });
  }
});

test('G2: task batch IDs, link IDs, and task_updated_at are deterministic across repeated runs', async () => {
  async function runHeadlessSequence() {
    const tmpDir = makeTempDir('odin-g2-mcp-');
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'creator', defaultObserver: 'creator:tester', readOnly: false, profile: 'full' },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const created = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'odin_norn',
          arguments: {
            action: 'task_create',
            goal: 'learn neutral ledger mechanics',
            mode: 'learn',
            commitPolicy: 'commit',
          },
        },
      });
      const taskNuid = created.result.structuredContent.taskNuid;
      const createCard = session.getWorld().cards.get(taskNuid);
      const createBatchId = createCard.fields.task_last_batch_id;
      const createUpdatedAt = createCard.fields.task_updated_at;

      await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
      });
      const step2 = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
      });
      const out2 = step2.result.structuredContent;
      const linkIds = session.getWorld().links.map((l) => l.id);
      const updatedCard = session.getWorld().cards.get(taskNuid);
      return {
        taskNuid,
        createBatchId,
        createUpdatedAt,
        stepBatchId: out2.batchId,
        stepUpdatedAt: updatedCard.fields.task_updated_at,
        linkIds,
        canonicalHash: session.getEngine().queries.canonicalHash(),
      };
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const runA = await runHeadlessSequence();
  await delay(25);
  const runB = await runHeadlessSequence();
  assert.deepEqual(runB, runA);
  assert.ok(!/^\d{4}-\d{2}-\d{2}T/.test(runA.createUpdatedAt), 'createUpdatedAt must not be wall-clock ISO');
  assert.ok(!/^\d{4}-\d{2}-\d{2}T/.test(runA.stepUpdatedAt), 'stepUpdatedAt must not be wall-clock ISO');
  assert.ok(runA.linkIds.length >= 1, 'Expected at least one created task link ID');

  // Verify Observatory taskWorker SIS halt-brake timestamps are deterministic across two fresh runs
  async function runWorkerHaltOnce() {
    const tmpDir = makeTempDir('odin-g2-obs-');
    process.env.ODIN_NO_LISTEN = '1';
    process.env.ODIN_DATA_DIR = tmpDir;
    const {
      resetIngestSession,
      getSessionEngine,
      runBackgroundTaskWorkerTick,
      getTaskWorkerSnapshot,
    } = await import('../apps/observatory/server.mjs');
    const { resetTaskWorkerState } = await import('../apps/observatory/server/taskWorker.mjs');
    const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
    const { rt } = await import('../apps/observatory/server/runtimeState.mjs');
    resetTaskWorkerState();
    resetIngestSession();
    try {
      const world = getSessionEngine().store.getWorld('default');
      updateAutonomySettings(world, { autoRunTasks: true });
      const created = createTaskCard(
        'learn neutral scheduler invariants',
        buildTaskRunnerCtx('creator:tester', 'creator', null),
        { mode: 'learn', commitPolicy: 'stage' },
      );
      rt.state.behavioralControlState = createDualControlState({
        sesMilli: 600,
        sisMilli: 100,
        failureScarCount: 6,
      });
      const res = await runBackgroundTaskWorkerTick({ useLoopbackLm: false });
      const card = world.cards.get(created.task.nuid);
      return {
        reason: res.reason,
        lastRunAt: getTaskWorkerSnapshot().lastRunAt,
        taskUpdatedAt: card.fields.task_updated_at,
      };
    } finally {
      resetTaskWorkerState();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const wA = await runWorkerHaltOnce();
  await delay(25);
  const wB = await runWorkerHaltOnce();
  assert.equal(wA.reason, 'halt_brake');
  assert.deepEqual(wB, wA);
});

test('G3: semantic_search and next_best_clue tie-breaks match across LANG=C and LANG=tr_TR.UTF-8', () => {
  const childScript = `
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href)};

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-g3-'));
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: { maxRole: 'creator', defaultObserver: 'creator:tester', readOnly: false, profile: 'full' },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const engine = session.getEngine();
      const worldId = session.getWorldId();
      const titles = ['Beacon i', 'Beacon \\u0131', 'Beacon \\u0130', 'Beacon I'];
      for (let idx = 0; idx < titles.length; idx += 1) {
        const nuid = 'ODIN-CON-BCN0' + idx + '-FE-TST';
        engine.commands.card.create({
          worldId,
          actor: 'creator:tester',
          mode: 'discovery',
          card: {
            id: nuid,
            nuid,
            title: titles[idx],
            sig: 'CON',
            type: 'CON',
            tags: ['signal'],
            content: 'Neutral beacon signal marker.',
            fields: { status: 'asserted', detail: '[TBD]' },
          },
        });
      }
      session.reindexSemantics();
      const ygg = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_yggdrasil', arguments: { action: 'semantic_search', query: 'beacon', topK: 8 } },
      });
      const solver = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_solver', arguments: { action: 'next_best_clue', queryTarget: 'beacon signal' } },
      });
      const output = {
        collatorLocale: Intl.Collator().resolvedOptions().locale,
        canonicalHash: engine.queries.canonicalHash(),
        yggText: ygg.result.content[0].text,
        yggTitles: ygg.result.structuredContent.hits.map((h) => h.lid?.title ?? h.lid?.identity?.title ?? ''),
        yggScores: ygg.result.structuredContent.hits.map((h) => h.scoreMilli),
        solverText: solver.result.content[0].text,
      };
      console.log(JSON.stringify(output));
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  `;

  function runWithLocale(locale) {
    const env = { ...process.env, LANG: locale, LC_ALL: locale };
    delete env.LANGUAGE;
    const raw = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
    });
    const lastLine = raw.trim().split('\n').pop();
    return JSON.parse(lastLine);
  }

  const outC = runWithLocale('C');
  const outTr = runWithLocale('tr_TR.UTF-8');

  assert.equal(outTr.collatorLocale, 'tr-TR', 'Child process must actually activate tr-TR ICU locale');
  assert.equal(outTr.canonicalHash, outC.canonicalHash);
  assert.equal(outTr.yggText, outC.yggText);
  assert.deepEqual(outTr.yggTitles, outC.yggTitles);
  assert.equal(outTr.solverText, outC.solverText);

  const idxUpperI = outC.yggTitles.indexOf('Beacon I');
  const idxLowerI = outC.yggTitles.indexOf('Beacon i');
  assert.ok(idxUpperI >= 0 && idxLowerI >= 0, `Expected both Beacon I and Beacon i in ${JSON.stringify(outC.yggTitles)}`);
  assert.ok(idxUpperI < idxLowerI, `Expected UTF-16 code-unit order (Beacon I before Beacon i), got ${JSON.stringify(outC.yggTitles)}`);
});

test('G4: pure ODIN mode enforces zero outbound/loopback LM calls across MCP, stepTask, and taskWorker', async () => {
  let lmRequestCount = 0;
  const mockLm = http.createServer((req, res) => {
    lmRequestCount += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ response: '[]' }));
  });
  await new Promise((resolve) => mockLm.listen(0, '127.0.0.1', resolve));
  const mockUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;

  const prevPureMode = process.env.ODIN_PURE_MODE;
  const tmpMcp = makeTempDir('odin-g4-mcp-');
  const tmpObs = makeTempDir('odin-g4-obs-');

  try {
    // 1. Headless MCP task_create + task_step makes 0 LM calls
    const session = createHeadlessOdinSession({
      dataRootDir: tmpMcp,
      security: { maxRole: 'creator', defaultObserver: 'creator:tester', readOnly: false, profile: 'full' },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const c1 = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_create', goal: 'learn neutral graph laws', mode: 'learn', commitPolicy: 'stage' } },
      });
      await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid: c1.result.structuredContent.taskNuid } },
      });
      const c2 = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_create', goal: 'investigate neutral station logs', mode: 'investigate', commitPolicy: 'stage' } },
      });
      const s2 = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid: c2.result.structuredContent.taskNuid } },
      });
      assert.equal(s2.result.structuredContent.task.lmCalls, 0);
    } finally {
      session.close();
    }

    // 2. Observatory stepTask & taskWorker under ODIN_PURE_MODE=1 make 0 LM calls even with live loopback config
    process.env.ODIN_PURE_MODE = '1';
    process.env.ODIN_NO_LISTEN = '1';
    process.env.ODIN_DATA_DIR = tmpObs;
    const {
      resetIngestSession,
      getSessionEngine,
      runBackgroundTaskWorkerTick,
    } = await import('../apps/observatory/server.mjs');
    const {
      resetTaskWorkerState,
      startBackgroundTaskWorker,
    } = await import('../apps/observatory/server/taskWorker.mjs');
    const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
    const { sleepCycleRunner } = await import('../apps/observatory/server/runtimeState.mjs');
    resetTaskWorkerState();
    resetIngestSession();

    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');
    sleepCycleRunner.endpointUrl = mockUrl;
    updateAutonomySettings(world, { autoRunTasks: true, passiveLmEnabled: true, passiveLmCapPerTask: 10 });

    engine.commands.card.create({
      actor: 'creator:tester',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEC-G4DENSE-FE-TST',
        title: 'Station Telemetry Note',
        sig: 'SEC',
        type: 'SEC',
        tags: ['passage'],
        content: 'Sensor Array Four reported nominal thermal balance across all conduits during morning calibration, and Inspector Reed logged the completed verification stamp without noting anomalies.',
        fields: { source_doc: 'station_log.md' },
      },
    });

    // Explicit loopback=null must NOT fall back to sleepCycleRunner.endpointUrl
    const nullCtx = buildTaskRunnerCtx('creator:tester', 'creator', null);
    assert.equal(nullCtx.loopback, null);
    assert.equal(nullCtx.disablePassiveLm, true);
    assert.equal(isPassiveLmDisabled(nullCtx, { passiveLmEnabled: true }), true);

    const liveLoopback = { endpointUrl: mockUrl, apiFormat: 'ollama', modelName: 'test-model' };
    const createdLearn = createTaskCard(
      'learn neutral thermodynamics',
      buildTaskRunnerCtx('creator:tester', 'creator', liveLoopback),
      { mode: 'learn', commitPolicy: 'stage' },
    );
    const learnStep = await stepTask(
      createdLearn.task.nuid,
      buildTaskRunnerCtx('creator:tester', 'creator', liveLoopback),
    );
    assert.equal(learnStep.task.lmCalls, 0);

    const createdInv = createTaskCard(
      'investigate station_log.md',
      buildTaskRunnerCtx('creator:tester', 'creator', liveLoopback),
      { scopeDocs: ['station_log.md'], mode: 'investigate', commitPolicy: 'stage' },
    );
    // Advance directly to enrich_card_graph step with a live loopback config passed directly
    engine.commands.card.update({
      actor: 'creator:tester',
      mode: 'discovery',
      nuid: createdInv.task.nuid,
      replaceFields: false,
      patch: {
        fields: {
          task_steps_json: JSON.stringify(['enrich_card_graph', 'synthesize_findings']),
          task_step_index: '0',
        },
      },
    });
    const invStep = await stepTask(createdInv.task.nuid, {
      ...buildTaskRunnerCtx('creator:tester', 'creator', liveLoopback),
      loopback: liveLoopback,
      disablePassiveLm: false,
    });
    assert.equal(invStep.ok, true);
    assert.equal(invStep.task.lmCalls, 0);

    assert.equal(startBackgroundTaskWorker(), false);
    const workerTick = await runBackgroundTaskWorkerTick({ useLoopbackLm: true });
    assert.equal(workerTick.ran, false);
    assert.equal(workerTick.reason, 'pure_odin_mode');

    // Also verify loopback=null without ODIN_PURE_MODE still suppresses fallback
    delete process.env.ODIN_PURE_MODE;
    const nullCtxNoEnv = buildTaskRunnerCtx('creator:tester', 'creator', null);
    assert.equal(nullCtxNoEnv.loopback, null);
    assert.equal(nullCtxNoEnv.disablePassiveLm, true);

    assert.equal(lmRequestCount, 0, 'Expected zero outbound/loopback HTTP calls to mock LM');
  } finally {
    if (prevPureMode === undefined) delete process.env.ODIN_PURE_MODE;
    else process.env.ODIN_PURE_MODE = prevPureMode;
    mockLm.closeAllConnections?.();
    await new Promise((resolve) => mockLm.close(resolve));
    fs.rmSync(tmpMcp, { recursive: true, force: true });
    fs.rmSync(tmpObs, { recursive: true, force: true });
  }
});
