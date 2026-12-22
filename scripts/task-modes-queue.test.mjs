import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Multi-mode tasks (learn/create/investigate), commit-or-stage policy, and priority LM queue', async () => {
  const { sanitizeChatInput, classifyChatTurnIntent } = await import('../apps/observatory/chatLoop.mjs');
  const {
    classifyTaskMode,
    buildTaskHtnPlan,
    createTaskCard,
    stepTask,
    approveStagedTaskChanges,
  } = await import('../apps/observatory/taskRunner.mjs');
  const { withLoopbackLmLock } = await import('../packages/linguistics/dist/index.js');

  // 1. Natural language intent + mode classification
  assert.equal(classifyTaskMode('learn the python coding language'), 'learn');
  assert.equal(classifyTaskMode('make up a town and its residents'), 'create');
  assert.equal(classifyTaskMode('solve the murder mystery'), 'investigate');

  const learnIntent = classifyChatTurnIntent(sanitizeChatInput('learn the python coding language'));
  assert.equal(learnIntent.subIntent, 'task_create');
  assert.equal(learnIntent.mode, 'learn');

  const createIntent = classifyChatTurnIntent(sanitizeChatInput('make up a town and its residents'));
  assert.equal(createIntent.subIntent, 'task_create');
  assert.equal(createIntent.mode, 'create');

  const solveIntent = classifyChatTurnIntent(sanitizeChatInput('solve the murder mystery'));
  assert.equal(solveIntent.subIntent, 'task_create');
  assert.equal(solveIntent.mode, 'investigate');

  const cardIntent = classifyChatTurnIntent(sanitizeChatInput('create a card called Foo'));
  assert.equal(cardIntent.subIntent, 'mimir_create_card');

  assert.deepEqual(buildTaskHtnPlan('learn python', true, 'learn'), [
    'decompose_curriculum',
    'scout_and_materialize',
    'queue_curiosity_and_link',
    'synthesize_findings',
  ]);
  assert.deepEqual(buildTaskHtnPlan('make up a town', true, 'create'), [
    'architect_blueprint',
    'populate_entities_and_lore',
    'valkyrie_consistency_audit',
    'synthesize_findings',
  ]);

  // 2. Priority LM Queue ordering: 'high' chat preempts 'passive' background waiter
  const runOrder = [];
  let releaseFirst;
  const firstGate = new Promise((r) => {
    releaseFirst = r;
  });

  const p1 = withLoopbackLmLock({ source: 'task-bg', label: 'slot-1', priority: 'passive' }, async () => {
    runOrder.push('first-active');
    await firstGate;
  });
  // Yield one microtask so p1 enters inFlight
  await Promise.resolve();
  const pPassive = withLoopbackLmLock({ source: 'task-bg', label: 'slot-2', priority: 'passive' }, async () => {
    runOrder.push('passive-waiter');
  });
  const pHigh = withLoopbackLmLock({ source: 'chat-lm', label: 'Direct Chat', priority: 'high' }, async () => {
    runOrder.push('high-chat');
  });
  releaseFirst();
  await Promise.all([p1, pPassive, pHigh]);
  assert.deepEqual(runOrder, ['first-active', 'high-chat', 'passive-waiter']);

  // 3. End-to-end learn (commit) and create (stage -> approve) via server state helpers
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-task-modes-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  const { createEngine, JsonWorldStore } = await import('../packages/core-store-json/dist/index.js');
  // Test against isolated server.mjs engine by using /api/tasks routes
  let base = '';
  const post = (p, body) =>
    fetch(`${base}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;

    // A) Chat task_create now defaults to stage (G1); verify commit lifecycle with explicit commitPolicy: 'commit'
    const learnChat = await post('/api/chat', {
      message: 'learn the python coding language',
      backendMode: 'odin-direct',
    });
    assert.equal(learnChat.toolResult?.tool, 'task_create');
    assert.equal(learnChat.toolResult?.data?.task?.mode, 'learn');
    assert.equal(learnChat.toolResult?.data?.task?.commitPolicy, 'stage');

    const learnCommitCreate = await post('/api/tasks', {
      goal: 'learn the python coding language',
      mode: 'learn',
      commitPolicy: 'commit',
    });
    assert.equal(learnCommitCreate.ok, true);
    assert.equal(learnCommitCreate.task.commitPolicy, 'commit');
    const learnNuid = learnCommitCreate.task.nuid;

    let learnTask = learnCommitCreate.task;
    for (let i = 0; i < 8 && learnTask.status !== 'completed'; i += 1) {
      const stepRes = await post(`/api/tasks/${encodeURIComponent(learnNuid)}/step`, {});
      assert.equal(stepRes.ok, true);
      learnTask = stepRes.task;
    }
    assert.equal(learnTask.status, 'completed');
    assert.ok(learnTask.artifacts.length >= 5, `Expected root + 5 frontier artifacts, got ${learnTask.artifacts.length}`);
    assert.ok(learnTask.findings.length >= 1, 'Expected synthesis findings populated from artifacts');

    const stateAfterLearn = await fetch(`${base}/api/state`).then((r) => r.json());
    assert.ok(
      stateAfterLearn.cards.some((c) => c.title.startsWith('Synthesis: learn the python')),
      'Expected master Synthesis card created',
    );

    // B) Create task with explicit stage policy -> pauses at needs_input until approved
    const createRes = await post('/api/tasks', {
      goal: 'make up a town and its residents',
      mode: 'create',
      commitPolicy: 'stage',
    });
    assert.equal(createRes.ok, true);
    assert.equal(createRes.task.mode, 'create');
    assert.equal(createRes.task.commitPolicy, 'stage');
    const createNuid = createRes.task.nuid;

    let createTask = createRes.task;
    for (let i = 0; i < 8 && createTask.status === 'running'; i += 1) {
      const stepRes = await post(`/api/tasks/${encodeURIComponent(createNuid)}/step`, {});
      assert.equal(stepRes.ok, true);
      createTask = stepRes.task;
    }
    assert.equal(createTask.status, 'needs_input');
    assert.equal(createTask.stagedLowConf.filter((x) => x.kind === 'card').length, 5);

    const approveRes = await post(`/api/tasks/${encodeURIComponent(createNuid)}/approve`, {});
    assert.equal(approveRes.ok, true);
    assert.equal(approveRes.applied, 5);
    assert.equal(approveRes.task.status, 'completed');
    assert.ok(approveRes.task.artifacts.length >= 5);

    void createEngine;
    void JsonWorldStore;
    void createTaskCard;
    void stepTask;
    void approveStagedTaskChanges;
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

