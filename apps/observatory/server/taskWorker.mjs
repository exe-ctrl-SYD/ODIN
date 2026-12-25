// @target: /apps/observatory/server/taskWorker.mjs [new file] | @lang: javascript | @theory: Bounded Opt-In Autonomous Task Execution
// @intent: Dedicated setTimeout().unref() background task worker that advances at most 1 HTN slice per tick in stage-only mode under heap guard, LM mutex, active-job guard, Sköll & Hati brake, and 3-error circuit breaker.

import path from 'node:path';
import {
  createDualControlState,
  createPantheonOrganFireCounts,
  evaluateBehavioralControlStep,
  resolvePantheonOrganToggles,
} from '../../../packages/core/dist/index.js';
import { saveOrganControlState } from '../../../packages/core-store-json/dist/index.js';
import { getLoopbackLmMutexStatus } from '../../../packages/linguistics/dist/index.js';
import { getAutonomySettings } from '../sourceBoxes.mjs';
import {
  controlTaskStatus,
  listTaskCards,
  stepTask,
} from '../taskRunner.mjs';
import { buildTaskRunnerCtx } from './nornAndHeartbeat.mjs';
import {
  DEFAULT_SLEEP_HEAP_GUARD_MB,
  getActiveWorkspacePaths,
  getDefaultLoopbackConfig,
  jobs,
  recordTrace,
  registerTaskWorkerStopHook,
  rt,
  sleepCycleRunner,
  whisperRunner,
} from './runtimeState.mjs';
import {
  currentDbUsage,
  persistPersonalVault,
} from './vaultSession.mjs';

export const TASK_WORKER_MIN_COOLDOWN_MS = 5000;
export const TASK_WORKER_MAX_CONSECUTIVE_ERRORS = 3;

export const taskWorkerState = {
  running: false,
  inFlight: false,
  timer: null,
  ticksRun: 0,
  slicesExecuted: 0,
  consecutiveErrors: 0,
  pausedByCircuitBreaker: false,
  lastDecision: 'idle',
  lastSkipReason: null,
  lastTaskNuid: null,
  lastRunAt: null,
  lastError: null,
  cooldownMs: TASK_WORKER_MIN_COOLDOWN_MS,
  heapGuardMb: DEFAULT_SLEEP_HEAP_GUARD_MB,
};

function persistOrganControlSnapshotSafe() {
  try {
    const wsPaths = getActiveWorkspacePaths();
    if (!wsPaths?.dir) return;
    const organStatePath = path.join(wsPaths.dir, 'odin-organ-state.json');
    saveOrganControlState(organStatePath, {
      echoCooling: rt.state?.echoCooling ? rt.state.echoCooling.getSnapshot() : null,
      behavioralControl: rt.state?.behavioralControlState ?? null,
    });
  } catch {
    // non-fatal organ state write
  }
}

export function getTaskWorkerSnapshot() {
  const world = rt.state?.engine?.store?.getWorld('default');
  const autonomy = getAutonomySettings(world);
  return {
    autoRunTasks: autonomy.autoRunTasks,
    running: taskWorkerState.running,
    inFlight: taskWorkerState.inFlight,
    ticksRun: taskWorkerState.ticksRun,
    slicesExecuted: taskWorkerState.slicesExecuted,
    consecutiveErrors: taskWorkerState.consecutiveErrors,
    pausedByCircuitBreaker: taskWorkerState.pausedByCircuitBreaker,
    lastDecision: taskWorkerState.lastDecision,
    lastSkipReason: taskWorkerState.lastSkipReason,
    lastTaskNuid: taskWorkerState.lastTaskNuid,
    lastRunAt: taskWorkerState.lastRunAt,
    lastError: taskWorkerState.lastError,
    cooldownMs: Math.max(TASK_WORKER_MIN_COOLDOWN_MS, autonomy.taskWorkerCooldownMs || taskWorkerState.cooldownMs),
    heapGuardMb: sleepCycleRunner.caps?.heapGuardMb ?? DEFAULT_SLEEP_HEAP_GUARD_MB,
  };
}

export function stopBackgroundTaskWorker(reason = '') {
  if (taskWorkerState.timer) {
    clearTimeout(taskWorkerState.timer);
    taskWorkerState.timer = null;
  }
  taskWorkerState.running = false;
  if (reason) {
    taskWorkerState.lastSkipReason = String(reason);
  }
}

export function resetTaskWorkerState() {
  stopBackgroundTaskWorker('');
  taskWorkerState.inFlight = false;
  taskWorkerState.ticksRun = 0;
  taskWorkerState.slicesExecuted = 0;
  taskWorkerState.consecutiveErrors = 0;
  taskWorkerState.pausedByCircuitBreaker = false;
  taskWorkerState.lastDecision = 'idle';
  taskWorkerState.lastSkipReason = null;
  taskWorkerState.lastTaskNuid = null;
  taskWorkerState.lastRunAt = null;
  taskWorkerState.lastError = null;
  taskWorkerState.cooldownMs = TASK_WORKER_MIN_COOLDOWN_MS;
  taskWorkerState.heapGuardMb = DEFAULT_SLEEP_HEAP_GUARD_MB;
}

registerTaskWorkerStopHook((reason) => stopBackgroundTaskWorker(reason));

function scheduleNextTaskWorkerTick(delayMs) {
  if (!taskWorkerState.running || taskWorkerState.pausedByCircuitBreaker) return;
  if (taskWorkerState.timer) {
    clearTimeout(taskWorkerState.timer);
    taskWorkerState.timer = null;
  }
  const waitMs = Math.max(TASK_WORKER_MIN_COOLDOWN_MS, Math.trunc(Number(delayMs) || TASK_WORKER_MIN_COOLDOWN_MS));
  taskWorkerState.timer = setTimeout(async () => {
    taskWorkerState.timer = null;
    if (!taskWorkerState.running || taskWorkerState.pausedByCircuitBreaker) return;
    try {
      await runBackgroundTaskWorkerTick();
    } catch {
      // handled inside runBackgroundTaskWorkerTick
    }
    const world = rt.state?.engine?.store?.getWorld('default');
    const autonomy = getAutonomySettings(world);
    if (autonomy.autoRunTasks && taskWorkerState.running && !taskWorkerState.pausedByCircuitBreaker) {
      scheduleNextTaskWorkerTick(autonomy.taskWorkerCooldownMs);
    } else {
      stopBackgroundTaskWorker(autonomy.autoRunTasks ? 'paused' : 'auto_run_disabled');
    }
  }, waitMs);
  taskWorkerState.timer.unref();
}

function isPureOdinHeadlessMode(options = {}) {
  return Boolean(
    options?.pureOdin === true ||
    process.env.ODIN_PURE_MODE === '1' ||
    process.env.ODIN_DISABLE_LM === '1',
  );
}

export function startBackgroundTaskWorker() {
  if (isPureOdinHeadlessMode()) {
    stopBackgroundTaskWorker('pure_odin_mode');
    return false;
  }
  const world = rt.state?.engine?.store?.getWorld('default');
  const autonomy = getAutonomySettings(world);
  if (!autonomy.autoRunTasks || taskWorkerState.pausedByCircuitBreaker) {
    stopBackgroundTaskWorker(taskWorkerState.pausedByCircuitBreaker ? 'circuit_breaker' : 'auto_run_disabled');
    return false;
  }
  taskWorkerState.cooldownMs = Math.max(TASK_WORKER_MIN_COOLDOWN_MS, autonomy.taskWorkerCooldownMs);
  if (!taskWorkerState.running) {
    taskWorkerState.running = true;
    scheduleNextTaskWorkerTick(taskWorkerState.cooldownMs);
  }
  return true;
}

export function syncBackgroundTaskWorker({ clearCircuitBreaker = false } = {}) {
  if (isPureOdinHeadlessMode()) {
    stopBackgroundTaskWorker('pure_odin_mode');
    return false;
  }
  if (clearCircuitBreaker) {
    taskWorkerState.pausedByCircuitBreaker = false;
    taskWorkerState.consecutiveErrors = 0;
    taskWorkerState.lastError = null;
  }
  const world = rt.state?.engine?.store?.getWorld('default');
  const autonomy = getAutonomySettings(world);
  if (autonomy.autoRunTasks && !taskWorkerState.pausedByCircuitBreaker) {
    return startBackgroundTaskWorker();
  }
  stopBackgroundTaskWorker(taskWorkerState.pausedByCircuitBreaker ? 'circuit_breaker' : 'auto_run_disabled');
  return false;
}

/**
 * Executes a single bounded background task worker tick enforcing all 7 safety gates:
 * 1. Opt-in autoRunTasks === true
 * 2. No active ingest/import job, sleep step, whisper step, or chat turn
 * 3. Heap guard (usedMb <= heapGuardMb)
 * 4. LM mutex not inFlight (still runs deterministic symbolic steps offline when no loopback LM is configured)
 * 5. Sköll & Hati Dual Control brake check (preCheckedBehavioralGate passed down so stepTask does not double-tick)
 * 6. At most 1 slice of highest-priority running task with forceCommitPolicy: 'stage'
 * 7. Atomic persistence of vault + odin-organ-state.json
 */
export async function runBackgroundTaskWorkerTick(options = {}) {
  if (isPureOdinHeadlessMode(options)) {
    taskWorkerState.lastDecision = 'skipped';
    taskWorkerState.lastSkipReason = 'pure_odin_mode';
    return { ran: false, reason: 'pure_odin_mode' };
  }
  const world = rt.state?.engine?.store?.getWorld('default');
  if (!world) {
    return { ran: false, reason: 'no_world' };
  }
  if (taskWorkerState.inFlight) {
    taskWorkerState.lastSkipReason = 'in_flight';
    return { ran: false, reason: 'in_flight' };
  }
  if (taskWorkerState.pausedByCircuitBreaker && !options.ignoreCircuitBreaker) {
    taskWorkerState.lastSkipReason = 'circuit_breaker';
    return { ran: false, reason: 'circuit_breaker' };
  }

  // Gate 1: Opt-in toggle
  const autonomy = getAutonomySettings(world);
  if (autonomy.autoRunTasks !== true) {
    taskWorkerState.lastDecision = 'skipped';
    taskWorkerState.lastSkipReason = 'auto_run_disabled';
    return { ran: false, reason: 'auto_run_disabled' };
  }

  // Gate 2: Active job / busy session
  if (
    jobs.getActiveJob() ||
    sleepCycleRunner.inFlight ||
    whisperRunner.inFlight ||
    rt.activeChatRequests > 0
  ) {
    taskWorkerState.lastDecision = 'skipped';
    taskWorkerState.lastSkipReason = 'busy_job';
    return { ran: false, reason: 'busy_job' };
  }

  // Gate 3: Heap guard
  const heapGuardMb = Number.isFinite(Number(options.heapGuardMb))
    ? Number(options.heapGuardMb)
    : (sleepCycleRunner.caps?.heapGuardMb ?? DEFAULT_SLEEP_HEAP_GUARD_MB);
  const usedMb = Number.isFinite(Number(options.heapUsedMbOverride))
    ? Number(options.heapUsedMbOverride)
    : currentDbUsage(world).heapUsedMb;
  taskWorkerState.heapGuardMb = heapGuardMb;
  if (usedMb > heapGuardMb) {
    taskWorkerState.lastDecision = 'skipped';
    taskWorkerState.lastSkipReason = 'heap_guard';
    recordTrace('Task Worker', 'heap_guard', `Skipped background slice (${usedMb} MB > ${heapGuardMb} MB guard).`);
    return { ran: false, reason: 'heap_guard', heapUsedMb: usedMb, heapGuardMb };
  }

  // Gate 4: LM mutex (deterministic steps still proceed when loopback LM is unconfigured)
  const lmMutex = options.lmMutexStatus ?? getLoopbackLmMutexStatus();
  if (lmMutex?.inFlight) {
    taskWorkerState.lastDecision = 'skipped';
    taskWorkerState.lastSkipReason = 'lm_mutex_busy';
    return { ran: false, reason: 'lm_mutex_busy' };
  }

  const runningTask = listTaskCards(world).find((t) => t.status === 'running');
  if (!runningTask) {
    taskWorkerState.lastDecision = 'idle';
    taskWorkerState.lastSkipReason = 'no_running_tasks';
    return { ran: false, reason: 'no_running_tasks' };
  }

  // Gate 5: Sköll & Hati brake check (never double-tick inside stepTask; shares rt.state.behavioralControlState)
  const skollHatiEnabled = resolvePantheonOrganToggles(process.env).skollHati;
  let gate = { allowed: true, decision: 'allow', reason: 'killed_by_toggle', nextState: rt.state.behavioralControlState };
  if (skollHatiEnabled) {
    const controlState =
      rt.state.behavioralControlState ?? createDualControlState({ sesMilli: 500, sisMilli: 100 });
    gate = evaluateBehavioralControlStep(controlState, {
      cueSignature: `bg-task-worker:${runningTask.nuid}:${runningTask.stepIndex}`,
      contextFitMilli: 700,
      sesMilli: Math.max(controlState.sesMilli ?? 500, 550),
      noveltyMilli: 300,
    });
    rt.state.behavioralControlState = gate.nextState;
    if (rt.state) {
      rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
      rt.state.organFireCounts.skollHati += 1;
    }
  }
  taskWorkerState.ticksRun += 1;
  const workerStamp = `tick:${String(Math.max(0, Math.trunc(world.tick ?? 0)) + 1).padStart(8, '0')}:worker:${String(taskWorkerState.ticksRun).padStart(6, '0')}`;
  taskWorkerState.lastRunAt = workerStamp;

  if (!gate.allowed) {
    taskWorkerState.lastDecision = gate.decision;
    taskWorkerState.lastSkipReason = gate.decision;
    if (gate.decision === 'halt_brake') {
      const pauseReason = `Paused: SIS brake active (${gate.reason})`;
      const taskCard = world.cards.get(runningTask.nuid);
      if (taskCard) {
        rt.state.engine.commands.card.update({
          actor: 'system:task-worker',
          mode: 'discovery',
          nuid: runningTask.nuid,
          replaceFields: false,
          patch: {
            fields: {
              task_status: 'paused',
              task_block_reason: pauseReason,
              task_updated_at: workerStamp,
            },
          },
        });
      }
      recordTrace('Task Worker', 'halt_brake', `${runningTask.nuid}: ${pauseReason}`);
    }
    persistOrganControlSnapshotSafe();
    persistPersonalVault();
    return {
      ran: false,
      reason: gate.decision,
      behavioralDecision: gate,
      taskNuid: runningTask.nuid,
    };
  }

  // Gate 6 & 7: Execute at most 1 bounded slice in stage-only mode + atomic persist
  taskWorkerState.inFlight = true;
  try {
    const observer = options.observer ?? 'creator:odin';
    const role = options.role ?? 'creator';
    const disablePassiveLm = options.useLoopbackLm === false || options.disablePassiveLm === true;
    const loopbackCfg = disablePassiveLm ? null : getDefaultLoopbackConfig();
    const runnerCtx = buildTaskRunnerCtx(observer, role, loopbackCfg, {
      queueManaged: true,
      forceCommitPolicy: 'stage',
      backgroundWorker: true,
      preCheckedBehavioralGate: gate,
      disablePassiveLm,
    });
    const stepFn = options.stepTaskOverride ?? stepTask;
    const stepRes = await stepFn(runningTask.nuid, runnerCtx);

    if (!stepRes?.ok) {
      throw new Error(String(stepRes?.error ?? 'Task slice failed'));
    }

    taskWorkerState.consecutiveErrors = 0;
    taskWorkerState.lastError = null;
    taskWorkerState.slicesExecuted += 1;
    taskWorkerState.lastDecision = 'stepped';
    taskWorkerState.lastSkipReason = null;
    taskWorkerState.lastTaskNuid = runningTask.nuid;

    persistOrganControlSnapshotSafe();
    persistPersonalVault();

    return {
      ran: true,
      reason: 'ok',
      taskNuid: runningTask.nuid,
      executedStep: stepRes.executedStep ?? null,
      committedOps: stepRes.committedOps ?? 0,
      behavioralDecision: gate,
      task: stepRes.task ?? listTaskCards(world).find((t) => t.nuid === runningTask.nuid) ?? null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    taskWorkerState.consecutiveErrors += 1;
    taskWorkerState.lastError = message;
    taskWorkerState.lastDecision = 'error';
    taskWorkerState.lastSkipReason = 'error';

    // Record failure scar into Sköll & Hati so repeated failures brake cleanly.
    if (resolvePantheonOrganToggles(process.env).skollHati) {
      const scarGate = evaluateBehavioralControlStep(
        rt.state.behavioralControlState ?? createDualControlState({ sesMilli: 500, sisMilli: 100 }),
        {
          failureScarsDelta: 1,
          cueSignature: 'bg-task-worker-error',
          contextFitMilli: 700,
          sesMilli: Math.max(rt.state.behavioralControlState?.sesMilli ?? 500, 550),
          noveltyMilli: 300,
        },
      );
      rt.state.behavioralControlState = scarGate.nextState;
      if (rt.state) {
        rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
        rt.state.organFireCounts.skollHati += 1;
      }
    }

    if (taskWorkerState.consecutiveErrors >= TASK_WORKER_MAX_CONSECUTIVE_ERRORS) {
      taskWorkerState.pausedByCircuitBreaker = true;
      stopBackgroundTaskWorker('circuit_breaker');
      recordTrace(
        'Task Worker',
        'paused',
        `Circuit breaker paused background task worker after ${taskWorkerState.consecutiveErrors} consecutive error(s): ${message}`,
      );
    } else {
      recordTrace('Task Worker', 'error', `Task slice error (${taskWorkerState.consecutiveErrors}/${TASK_WORKER_MAX_CONSECUTIVE_ERRORS}): ${message}`);
    }

    persistOrganControlSnapshotSafe();
    persistPersonalVault();

    void controlTaskStatus;
    return {
      ran: false,
      reason: 'error',
      error: message,
      consecutiveErrors: taskWorkerState.consecutiveErrors,
      pausedByCircuitBreaker: taskWorkerState.pausedByCircuitBreaker,
    };
  } finally {
    taskWorkerState.inFlight = false;
  }
}
