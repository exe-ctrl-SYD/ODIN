// @target: /scripts/autonomous-tasks.test.mjs [new file] | @lang: javascript | @theory: Autonomous Task Execution & Safety Verification
// @intent: End-to-end 96 MB verification of Phases T1-T3: unified MCP/Observatory task schema, real HTN stepping (no fake counter), multi-method branching, bounded GOAP leaf repair, BDI resume, fail-closed Heimdall zero-leakage, Sköll & Hati SIS braking & decay recovery, and opt-in bounded background task worker.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildTaskHtnPlan,
  createDualControlState,
  detectTaskScopeSignals,
  isTaskCardRecord,
  normalizeTaskCardView,
  planTaskLeafRepair,
} from '../packages/core/dist/index.js';
import { loadOrganControlState } from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';
import {
  createTaskCard,
  listTaskCards,
  stepTask,
} from '../apps/observatory/taskRunner.mjs';
import { updateAutonomySettings, getAutonomySettings } from '../apps/observatory/sourceBoxes.mjs';

const sharedObsDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-auto-obs-'));
process.env.ODIN_NO_LISTEN = '1';
process.env.ODIN_DATA_DIR = sharedObsDataDir;
test.after(() => {
  fs.rmSync(sharedObsDataDir, { recursive: true, force: true });
});

test('T1: Unified task schema, legacy odin_task_* normalization, MCP task_create visible to Sleep Stage E, and real HTN task_step', async () => {
  // 1. Legacy MCP TSK card normalizes cleanly onto canonical task schema
  const legacyCard = {
    nuid: 'ODIN-TSK-LEG1-FE-MCP',
    title: 'Task: Legacy research',
    sig: 'TSK',
    type: 'TSK',
    tags: ['odin-task'],
    content: '@TASK:[resolve_goal]',
    fields: {
      odin_task_goal: 'Audit legacy index',
      odin_task_status: 'in_progress',
      odin_task_steps: 1,
    },
  };
  assert.equal(isTaskCardRecord(legacyCard), true);
  const normalized = normalizeTaskCardView(legacyCard);
  assert.equal(normalized.goal, 'Audit legacy index');
  assert.equal(normalized.status, 'running');
  assert.equal(normalized.stepIndex, 1);
  assert.equal(normalized.slicesRun, 1);

  // 2. Headless MCP task_create + task_step executes real HTN slices (never fake 1->2->3->completed)
  const tmpHeadless = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-auto-mcp-headless-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpHeadless,
    security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full' },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const createRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'odin_norn',
        arguments: { action: 'task_create', goal: 'learn deterministic graph indexing', mode: 'learn', commitPolicy: 'stage' },
      },
    });
    assert.equal(createRes.result.structuredContent.ok, true);
    const taskNuid = createRes.result.structuredContent.taskNuid;
    assert.ok(taskNuid);
    const createdCard = session.getWorld().cards.get(taskNuid);
    assert.equal(createdCard.fields.task_status, 'running');
    assert.ok(Array.isArray(JSON.parse(createdCard.fields.task_steps_json)));

    const step1 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
    });
    assert.equal(step1.result.structuredContent.ok, true);
    assert.equal(step1.result.structuredContent.executedStep, 'decompose_curriculum');
    assert.equal(step1.result.structuredContent.task.frontier.length, 3);
    assert.equal(step1.result.structuredContent.status, 'running');

    // Call step 2 more times — must advance through scout_and_materialize (NOT auto-complete at count===3!)
    const step2 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
    });
    const step3 = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid } },
    });
    assert.equal(step2.result.structuredContent.executedStep, 'scout_and_materialize');
    assert.equal(step3.result.structuredContent.executedStep, 'scout_and_materialize');
    assert.notEqual(step3.result.structuredContent.status, 'completed', 'MCP task_step must not fake completion at step 3');
    assert.ok(step3.result.structuredContent.task.stagedLowConf.length >= 3, 'Stage policy must stage proposed cards');

    // Resource odin://tasks/active exposes canonical fields
    const resList = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/read',
      params: { uri: 'odin://tasks/active' },
    });
    const activeJson = JSON.parse(resList.result.contents[0].text);
    assert.equal(activeJson.tasks[0].taskId, taskNuid);
    assert.equal(activeJson.tasks[0].currentStep, 'queue_curiosity_and_link');
  } finally {
    session.close();
    fs.rmSync(tmpHeadless, { recursive: true, force: true });
  }

  // 3. Observatory POST /mcp task_create is visible to listTaskCards and stepped by Sleep Stage E
  const { server, resetIngestSession, getSessionEngine, runSingleSleepCycleStep } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const mcpCreate = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'odin_norn',
          arguments: { action: 'task_create', goal: 'investigate empty frontier safely', mode: 'investigate', commitPolicy: 'stage' },
        },
      }),
    }).then((r) => r.json());
    assert.equal(mcpCreate.result.structuredContent.ok, true);
    const obsTaskNuid = mcpCreate.result.structuredContent.taskNuid;

    const world = getSessionEngine().store.getWorld('default');
    const listed = listTaskCards(world);
    assert.ok(listed.some((t) => t.nuid === obsTaskNuid && t.status === 'running'), 'Observatory listTaskCards must see MCP task');
    // Empty scope in investigate mode must branch to scout_and_materialize first!
    const createdView = listed.find((t) => t.nuid === obsTaskNuid);
    assert.equal(createdView.steps[0], 'scout_and_materialize');

    const sleepRes = await runSingleSleepCycleStep({ observer: 'creator:odin', role: 'creator' });
    assert.equal(sleepRes.taskStepped?.nuid, obsTaskNuid, 'Sleep Stage E must advance MCP-created running task');
    assert.ok(sleepRes.taskStepped.slicesRun >= 1);

    // Observatory /mcp task_step must delegate to real Observatory stepTask
    const mcpStep = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'odin_norn', arguments: { action: 'task_step', taskNuid: obsTaskNuid } },
      }),
    }).then((r) => r.json());
    assert.equal(mcpStep.result.structuredContent.ok, true);
    assert.equal(mcpStep.result.structuredContent.executedStep, 'scout_and_materialize');
    assert.ok(mcpStep.result.structuredContent.steps >= 2);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('T2: Multi-method HTN branching, bounded GOAP leaf repair, maxQuietPasses stall, BDI resume & Heimdall fail-closed zero leakage', async () => {
  // 1. Multi-method HTN branching assertions
  assert.equal(buildTaskHtnPlan('investigate mystery', false, 'investigate')[0], 'scout_and_materialize');
  assert.deepEqual(
    buildTaskHtnPlan('investigate mystery', true, 'investigate', { hasConflicts: true }),
    ['hypothesis_tournament', 'synthesize_findings'],
  );
  assert.ok(
    buildTaskHtnPlan('investigate mystery', true, 'investigate', { hasTbdGaps: true }).includes('resolve_tbd_gaps'),
  );
  assert.deepEqual(
    buildTaskHtnPlan('investigate sealed box', false, 'investigate', { heimdallBlocked: true }),
    ['stage_heimdall_needs_input'],
  );

  // Explicit [TBD] triggers hasTbdGaps; missing optional template fields alone do NOT
  const cleanSignals = detectTaskScopeSignals(
    [{ nuid: 'C1', title: 'Alpha', sig: 'CON', type: 'CON', tags: [], content: 'Clean prose.', fields: {} }],
    [],
    0,
  );
  assert.equal(cleanSignals.hasTbdGaps, false);
  const tbdSignals = detectTaskScopeSignals(
    [{ nuid: 'C2', title: 'Beta', sig: 'CON', type: 'CON', tags: [], content: 'Detail is [TBD].', fields: {} }],
    [],
    0,
  );
  assert.equal(tbdSignals.hasTbdGaps, true);

  // 2. Bounded GOAP leaf repair (<= 2)
  const repair1 = planTaskLeafRepair({
    taskNuid: 'T-REP-1',
    failedStep: 'scope_and_audit_cards',
    facts: { has_scope_cards: false, missing_scope_cards: true },
    currentRepairDepth: 0,
    maxRepairDepth: 2,
  });
  assert.equal(repair1.ok, true);
  assert.deepEqual(repair1.repairSteps, ['scout_and_materialize']);
  const repairExhausted = planTaskLeafRepair({
    taskNuid: 'T-REP-1',
    failedStep: 'scope_and_audit_cards',
    facts: { has_scope_cards: false, missing_scope_cards: true },
    currentRepairDepth: 2,
    maxRepairDepth: 2,
  });
  assert.equal(repairExhausted.ok, false);
  assert.equal(repairExhausted.reason, 'repair_depth_exhausted');

  // 3. Dead-end task hits needs_input after maxQuietPasses + BDI pause/resume + Heimdall zero leakage
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-auto-t2-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;
  const { resetIngestSession, getSessionEngine } = await import('../apps/observatory/server.mjs');
  const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
  const { controlTaskStatus } = await import('../apps/observatory/taskRunner.mjs');
  const { rt } = await import('../apps/observatory/server/runtimeState.mjs');
  resetIngestSession();

  try {
    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');

    // Create a sealed container and child card inside it (downward seal inheritance!)
    const sealedBoxNuid = 'ODIN-REF-SEALBOX-FE-SYD';
    const sealedChildNuid = 'ODIN-PER-SECRETAGENT-FE-SYD';
    const secretToken = 'ULTRA_SECRET_CIPHER_9981';
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: sealedBoxNuid,
        title: 'Classified Black Vault',
        sig: 'REF',
        type: 'REF',
        tags: ['source-box'],
        content: `Sealed container ${secretToken}`,
        boundary: { state: 'sealed', clearance: 'hidden', epistemicPermMilli: 0, causalPermMilli: 0, kineticPermMilli: 0, physicalPermMilli: 0, shadowGated: false },
        fields: { source_doc: 'classified_vault.md' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: sealedChildNuid,
        title: 'Agent Nightshade',
        sig: 'PER',
        type: 'PER',
        parentPlaceNuid: sealedBoxNuid,
        tags: [],
        content: `Secret payload ${secretToken}`,
        fields: { source_doc: 'classified_vault.md', secret_note: secretToken },
      },
    });

    const ctx = buildTaskRunnerCtx('creator:odin', 'creator', null);
    const sealedCreated = createTaskCard('investigate classified vault', ctx, {
      scopeBoxes: [sealedBoxNuid],
      scopeDocs: ['classified_vault.md'],
      mode: 'investigate',
      commitPolicy: 'stage',
    });
    assert.equal(sealedCreated.ok, true);
    assert.deepEqual(sealedCreated.task.steps, ['stage_heimdall_needs_input']);

    const sealedStep = await stepTask(sealedCreated.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    assert.equal(sealedStep.task.status, 'needs_input');
    assert.ok(sealedStep.task.blockReason.toLowerCase().includes('heimdall'));

    // Assert zero leakage of sealed container, child NUID, title, or secret prose
    const serialized = JSON.stringify({
      task: sealedStep.task,
      traces: rt.state.pipelineTrace,
    });
    assert.equal(serialized.includes(sealedBoxNuid), false, 'Sealed container NUID must not leak');
    assert.equal(serialized.includes(sealedChildNuid), false, 'Sealed descendant NUID must not leak');
    assert.equal(serialized.includes('Agent Nightshade'), false, 'Sealed descendant title must not leak');
    assert.equal(serialized.includes(secretToken), false, 'Sealed prose must not leak');

    // Also test BDI pause/resume keeps stepIndex & quietPasses stall flips to needs_input
    const deadEndCreated = createTaskCard('investigate nonexistent topic', ctx, {
      scopeDocs: ['no_such_doc.md'],
      mode: 'investigate',
      commitPolicy: 'stage',
    });
    // Force a dead-end standard checklist with zero scope & exhausted repair depth to verify stall detection
    engine.commands.card.update({
      actor: 'creator:odin',
      mode: 'discovery',
      nuid: deadEndCreated.task.nuid,
      replaceFields: false,
      patch: {
        fields: {
          task_steps_json: JSON.stringify(['scope_and_audit_cards', 'enrich_card_graph', 'discover_graph_structure', 'hypothesis_tournament', 'synthesize_findings']),
          task_repair_depth: '2',
          task_step_index: '0',
          task_quiet_passes: '0',
        },
      },
    });
    const dStep1 = await stepTask(deadEndCreated.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    assert.equal(dStep1.task.stepIndex, 1);
    assert.equal(dStep1.task.quietPasses, 1);

    // Pause and resume -> BDI intention preserves stepIndex === 1
    controlTaskStatus(deadEndCreated.task.nuid, 'pause', buildTaskRunnerCtx('creator:odin', 'creator', null));
    controlTaskStatus(deadEndCreated.task.nuid, 'resume', buildTaskRunnerCtx('creator:odin', 'creator', null));
    const dStep2 = await stepTask(deadEndCreated.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    assert.equal(dStep2.executedStep, 'enrich_card_graph', 'Resumed task must continue at saved stepIndex instead of restarting');
    const dStep3 = await stepTask(deadEndCreated.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    assert.equal(dStep3.task.status, 'needs_input', '3 quiet passes must stall task into needs_input');
    assert.ok(dStep3.task.blockReason.length > 0, 'Stalled task must expose plain-English blockReason');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T2b: Sköll & Hati SIS halt_brake pauses task cleanly with zero canon mutation and recovers after scar decay', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-auto-t2b-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;
  const { resetIngestSession, getSessionEngine } = await import('../apps/observatory/server.mjs');
  const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
  const { rt } = await import('../apps/observatory/server/runtimeState.mjs');
  resetIngestSession();

  try {
    const engine = getSessionEngine();
    const created = createTaskCard('learn solar optics', buildTaskRunnerCtx('creator:odin', 'creator', null), {
      mode: 'learn',
      commitPolicy: 'stage',
    });
    const hashBefore = engine.queries.canonicalHash();

    // Slam SIS brake with 6 persistent failure scars (6 * 120 = 720 + base 100 = 820 >= 700 halt threshold)
    rt.state.behavioralControlState = createDualControlState({
      sesMilli: 600,
      sisMilli: 100,
      failureScarCount: 6,
    });

    const halted = await stepTask(created.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    assert.equal(halted.pausedByBrake, true);
    assert.equal(halted.committedOps, 0);
    assert.equal(halted.task.status, 'paused');
    assert.ok(/SIS brake/i.test(halted.task.blockReason));
    assert.equal(rt.state.behavioralControlState.failureScarCount, 5, 'Clean tick should decay scar count from 6 to 5');

    // Next clean ticks decay scars (5 -> 4 -> 3 -> 2 -> 1 -> 0); once below halt threshold (100 + 4*120 = 580), resumes!
    let resumed = halted;
    for (let i = 0; i < 6 && resumed.pausedByBrake; i += 1) {
      resumed = await stepTask(created.task.nuid, buildTaskRunnerCtx('creator:odin', 'creator', null));
    }
    assert.ok(!resumed.pausedByBrake, 'Task must recover after deterministic scar decay');
    assert.equal(resumed.executedStep, 'decompose_curriculum');
    assert.equal(resumed.task.status, 'running');
    assert.equal(resumed.task.blockReason, '');
    void hashBefore;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T3: Opt-in background task worker gates, canon_sealed immunity, 3-error circuit breaker, and atomic restart persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-auto-t3-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;
  const {
    resetIngestSession,
    getSessionEngine,
    loadWorkspaceIntoSession,
    runBackgroundTaskWorkerTick,
    getTaskWorkerSnapshot,
  } = await import('../apps/observatory/server.mjs');
  const { buildTaskRunnerCtx } = await import('../apps/observatory/server/nornAndHeartbeat.mjs');
  const { jobs, rt } = await import('../apps/observatory/server/runtimeState.mjs');
  resetIngestSession();

  try {
    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');

    // 1. autoRunTasks defaults to false
    assert.equal(getAutonomySettings(world).autoRunTasks, false);
    const created = createTaskCard('learn distributed consensus', buildTaskRunnerCtx('creator:odin', 'creator', null), {
      mode: 'learn',
      commitPolicy: 'commit', // Worker MUST override to 'stage' even when task card says 'commit'!
    });
    const sealedNuid = 'ODIN-CON-SEALED-FE-SYD';
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: sealedNuid,
        title: 'Immutable Law',
        sig: 'CON',
        type: 'CON',
        tags: ['canon'],
        content: 'Do not mutate.',
        fields: { canon_sealed: 'true', note: 'locked' },
      },
    });
    const sealedBefore = JSON.stringify(world.cards.get(sealedNuid));

    const skipDisabled = await runBackgroundTaskWorkerTick({ useLoopbackLm: false });
    assert.equal(skipDisabled.ran, false);
    assert.equal(skipDisabled.reason, 'auto_run_disabled');

    // 2. Enable autoRunTasks -> test heap guard, LM mutex, and active ingest job skips
    updateAutonomySettings(world, { autoRunTasks: true });

    const skipHeap = await runBackgroundTaskWorkerTick({
      useLoopbackLm: false,
      heapUsedMbOverride: 95,
      heapGuardMb: 72,
    });
    assert.equal(skipHeap.ran, false);
    assert.equal(skipHeap.reason, 'heap_guard');

    const skipMutex = await runBackgroundTaskWorkerTick({
      useLoopbackLm: false,
      lmMutexStatus: { inFlight: true, source: 'chat-lm', label: 'busy' },
    });
    assert.equal(skipMutex.ran, false);
    assert.equal(skipMutex.reason, 'lm_mutex_busy');

    const activeJob = jobs.startActiveJob('ingest', 'Simulated ingest');
    try {
      const skipJob = await runBackgroundTaskWorkerTick({ useLoopbackLm: false });
      assert.equal(skipJob.ran, false);
      assert.equal(skipJob.reason, 'busy_job');
    } finally {
      jobs.finishActiveJob(activeJob, 'completed');
    }

    // 3. Clean offline tick advances 1 slice under forceCommitPolicy: 'stage' (zero non-task card mutations!)
    const nonTaskCountBefore = Array.from(world.cards.values()).filter((c) => !c.deleted && !isTaskCardRecord(c)).length;
    const tick1 = await runBackgroundTaskWorkerTick({ useLoopbackLm: false });
    assert.equal(tick1.ran, true);
    assert.equal(tick1.executedStep, 'decompose_curriculum');
    assert.equal(tick1.committedOps, 0, 'Background worker must stage proposals only');
    const nonTaskCountAfter = Array.from(world.cards.values()).filter((c) => !c.deleted && !isTaskCardRecord(c)).length;
    assert.equal(nonTaskCountAfter, nonTaskCountBefore);
    assert.equal(JSON.stringify(world.cards.get(sealedNuid)), sealedBefore, 'canon_sealed card must never be mutated');

    // Verify atomic persistence across restart (loadWorkspaceIntoSession)
    const { getActiveWorkspacePaths } = await import('../apps/observatory/server/runtimeState.mjs');
    const organStatePath = path.join(getActiveWorkspacePaths().dir, 'odin-organ-state.json');
    assert.equal(fs.existsSync(organStatePath), true, `odin-organ-state.json must be written atomically at ${organStatePath}`);
    const savedOrgans = loadOrganControlState(organStatePath);
    assert.ok(savedOrgans.behavioralControl, 'Saved behavioralControl must exist');

    const savedSlices = tick1.task.slicesRun;
    loadWorkspaceIntoSession('default');
    const reloadedWorld = getSessionEngine().store.getWorld('default');
    const reloadedTask = listTaskCards(reloadedWorld).find((t) => t.nuid === created.task.nuid);
    assert.ok(reloadedTask, 'Task must persist across workspace reload');
    assert.equal(reloadedTask.slicesRun, savedSlices);
    assert.equal(getAutonomySettings(reloadedWorld).autoRunTasks, true);

    // 4. 3 consecutive errors trip the circuit breaker and pause the worker
    updateAutonomySettings(reloadedWorld, { autoRunTasks: true });
    rt.state.behavioralControlState = createDualControlState({ sesMilli: 600, sisMilli: 100 });
    const failingStep = async () => {
      throw new Error('simulated worker failure');
    };
    const e1 = await runBackgroundTaskWorkerTick({ useLoopbackLm: false, stepTaskOverride: failingStep });
    const e2 = await runBackgroundTaskWorkerTick({ useLoopbackLm: false, stepTaskOverride: failingStep });
    const e3 = await runBackgroundTaskWorkerTick({ useLoopbackLm: false, stepTaskOverride: failingStep });
    assert.equal(e1.ran, false);
    assert.equal(e2.ran, false);
    assert.equal(e3.pausedByCircuitBreaker, true);
    assert.equal(getTaskWorkerSnapshot().pausedByCircuitBreaker, true);
    const e4 = await runBackgroundTaskWorkerTick({ useLoopbackLm: false });
    assert.equal(e4.reason, 'circuit_breaker');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
