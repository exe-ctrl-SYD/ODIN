// @target: /apps/observatory/server/runtimeState.mjs | @lang: javascript
// @intent: Shared mutable runtime container (rt), isolated DATA_ROOT_DIR, singletons, job runner hooks, and loopback LLM client.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import {
  countNonEmptyLinesFast,
  readTailLinesSync,
  resolveWorkspacePaths,
  rotateLogIfLarge,
} from '../../../packages/core-store-json/dist/index.js';
import {
  ALL_RECOGNIZED_SIGILS,
  compareCodeUnit,
  resolveDomainPack,
} from '../../../packages/core/dist/index.js';
import {
  LocalSemanticIndex,
  isLoopbackEndpoint,
  setLoopbackTransducerTelemetryListener,
  withLoopbackLmLock,
} from '../../../packages/linguistics/dist/index.js';
import { createChatSessionStore } from '../chatLoop.mjs';
import { createErrorLogStore } from '../diagnostics.mjs';
import { createJobRunner } from '../jobRunner.mjs';
import {
  OBSERVATORY_DIR,
  sendJson,
} from './httpUtils.mjs';

const _autoTestDataDir =
  !process.env.ODIN_DATA_DIR && process.env.NODE_TEST_CONTEXT
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'odin-test-data-'))
    : null;
if (_autoTestDataDir) {
  process.on('exit', () => {
    try {
      fs.rmSync(_autoTestDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  });
}

export const rt = {
  state: null,
  personalVaultLoaded: false,
  sessionEpoch: 1,
  cachedKnowledgeMap: { key: '', payload: null },
  activeWorkspaceId: 'default',
  activeWorkspaceManifest: {
    version: 1,
    id: 'default',
    name: 'Default Canon Vault',
    subject: 'Primary Odin Knowledge Canon',
    templateId: 'blank',
    lexiconMode: 'seeded-9pos',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  activeChatRequests: 0,
  idleTaskInFlight: false,
  lastSemanticIndexFp: '',
  refineryCountCache: { path: '', size: -1, mtimeMs: -1, count: 0 },
  idleHeartbeatTimer: null,
  nuidAllocator: null,
  linkUidCounter: 0,
  cachedJournalCheck: { count: -1, headHash: '', valid: true },
  inwardLinkAdjCache: null,
  onlineResearchEnabled: false,
  colanderStats: { hotCards: 0, coldCards: 0, coldBytes: 0 },
};
export function bumpSessionEpoch() {
  rt.sessionEpoch += 1;
  rt.cachedKnowledgeMap = { key: '', payload: null };
  return rt.sessionEpoch;
}

export const DATA_ROOT_DIR = process.env.ODIN_DATA_DIR
  ? path.resolve(process.env.ODIN_DATA_DIR)
  : (_autoTestDataDir ?? path.resolve(OBSERVATORY_DIR, '../../data'));

export const errorStore = createErrorLogStore({
  logFilePath: path.resolve(DATA_ROOT_DIR, 'odin-error-log.jsonl'),
  maxEntries: 150,
});

export const SLEEP_TELEMETRY_LOG_PATH = path.resolve(DATA_ROOT_DIR, 'odin-sleep-telemetry.jsonl');

export const MAX_SLEEP_TELEMETRY_MEMORY = 400;

export const sleepTelemetryEvents = [];

export function loadSleepTelemetryFromDisk() {
  sleepTelemetryEvents.length = 0;
  try {
    if (!fs.existsSync(SLEEP_TELEMETRY_LOG_PATH)) return;
    const tail = readTailLinesSync(SLEEP_TELEMETRY_LOG_PATH, 65_536, MAX_SLEEP_TELEMETRY_MEMORY);
    for (let i = tail.length - 1; i >= 0; i -= 1) {
      try {
        sleepTelemetryEvents.push(JSON.parse(tail[i]));
      } catch {
        // skip malformed line
      }
    }
  } catch {
    // non-fatal
  }
}

export function appendSleepTelemetryEvent(event) {
  const entry = {
    id: event.id || `slp-tel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: event.timestamp || new Date().toISOString(),
    workspaceId: rt.activeWorkspaceId || 'default',
    ...event,
  };
  sleepTelemetryEvents.unshift(entry);
  if (sleepTelemetryEvents.length > MAX_SLEEP_TELEMETRY_MEMORY) {
    sleepTelemetryEvents.length = MAX_SLEEP_TELEMETRY_MEMORY;
  }
  try {
    fs.mkdirSync(DATA_ROOT_DIR, { recursive: true });
    rotateLogIfLarge(SLEEP_TELEMETRY_LOG_PATH, 2 * 1024 * 1024);
    fs.appendFileSync(SLEEP_TELEMETRY_LOG_PATH, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // non-fatal
  }
  return entry;
}

export function clearSleepTelemetry({ clearDisk = true } = {}) {
  sleepTelemetryEvents.length = 0;
  if (clearDisk) {
    try {
      if (fs.existsSync(SLEEP_TELEMETRY_LOG_PATH)) {
        fs.writeFileSync(SLEEP_TELEMETRY_LOG_PATH, '', 'utf8');
      }
    } catch {
      // non-fatal
    }
  }
}

export const semanticIndex = new LocalSemanticIndex();

export function getActiveWorkspacePaths() {
  return resolveWorkspacePaths(DATA_ROOT_DIR, rt.activeWorkspaceId);
}

export const chatSession = createChatSessionStore({ maxTurns: 24 });

export function getActiveChatHistoryPath() {
  const wsPaths = getActiveWorkspacePaths();
  return wsPaths.isDefault
    ? path.resolve(DATA_ROOT_DIR, 'odin-chat-history.json')
    : path.join(wsPaths.dir, 'chat-history.json');
}

export function resolveActiveDomainPack(explicitDomainPack = undefined, sourceDoc = '', sampleText = '') {
  return resolveDomainPack({
    domainPack: explicitDomainPack,
    templateId: rt.activeWorkspaceManifest?.templateId,
    subject: rt.activeWorkspaceManifest?.subject,
    sourceDoc,
    sampleText,
  });
}

export function getDefaultLoopbackConfig() {
  const raw = String(sleepCycleRunner.endpointUrl ?? '').trim();
  if (!raw || !isLoopbackEndpoint(raw)) return null;
  return {
    endpointUrl: raw,
    modelName: sleepCycleRunner.modelName || 'qwen2.5:0.5b',
    modelName: sleepCycleRunner.modelName || 'qwen3:1.7b',
    apiFormat: sleepCycleRunner.apiFormat || 'ollama',
  };
}

export function appendRefineryRecord(record) {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    fs.mkdirSync(path.dirname(refineryPath), { recursive: true });
    fs.appendFileSync(refineryPath, `${JSON.stringify(record)}\n`, 'utf8');
  } catch {
    // non-fatal
  }
}

export function readRefineryRecords() {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    if (!fs.existsSync(refineryPath)) return [];
    const raw = fs.readFileSync(refineryPath, 'utf8').trim();
    if (!raw) return [];
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        out.push(JSON.parse(t));
      } catch {
        // skip malformed line
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function countRefineryRecords() {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    if (!fs.existsSync(refineryPath)) return 0;
    const st = fs.statSync(refineryPath);
    if (
      rt.refineryCountCache.path === refineryPath &&
      rt.refineryCountCache.size === st.size &&
      rt.refineryCountCache.mtimeMs === st.mtimeMs
    ) {
      return rt.refineryCountCache.count;
    }
    const count = countNonEmptyLinesFast(refineryPath);
    rt.refineryCountCache = { path: refineryPath, size: st.size, mtimeMs: st.mtimeMs, count };
    return count;
  } catch {
    return 0;
  }
}

export const AVAILABLE_SIGS = Object.values(ALL_RECOGNIZED_SIGILS)
  .map((s) => ({ sig: s.sigil, label: s.label, category: s.category }))
  .sort((a, b) => compareCodeUnit(a.sig, b.sig));

export const whisperRunner = {
  running: false,
  inFlight: false,
  stopRequested: false,
  timer: null,
  cooldownMs: 3500,
  maxPerRun: 5,
  processedInRun: 0,
  succeededInRun: 0,
  consecutiveErrors: 0,
  approvalMode: 'stage-review',
  kindFilter: 'all',
  enabledGroups: ['fact_check', 'sig_questions', 'unlinked_mention', 'lexical_gap', 'synset_enrichment'],
  groupOrder: ['fact_check', 'sig_questions', 'unlinked_mention', 'lexical_gap', 'synset_enrichment'],
  pinnedWhisperIds: [],
  endpointUrl: '',
  apiFormat: 'ollama',
  modelName: 'qwen2.5:0.5b',
  currentWhisperId: null,
  currentTerm: null,
  lastRunAt: null,
  pauseReason: '',
  recentLog: [],
};

export const V8_HEAP_LIMIT_MB = Math.max(
  96,
  Math.round((v8.getHeapStatistics().heap_size_limit || 96 * 1024 * 1024) / (1024 * 1024)),
);

export const DEFAULT_SLEEP_HEAP_GUARD_MB = Math.min(78, Math.max(72, Math.round(V8_HEAP_LIMIT_MB * 0.75)));

export const DEFAULT_WHISPER_HEAP_GUARD_MB = Math.min(82, Math.max(76, Math.round(V8_HEAP_LIMIT_MB * 0.78)));

export const MAX_SLEEP_HEAP_GUARD_MB = Math.max(86, Math.round(V8_HEAP_LIMIT_MB * 0.88));

export const nodeRoleCache = new Map();

export const SLEEP_CYCLE_DEFAULTS = {
  minCooldownMs: 2000,
  maxCooldownMs: 60_000,
  defaultCooldownMs: 6000,
  maxCyclesCap: 500,
  defaultMaxCycles: 40,
  defaultMaxActionsPerCycle: 12,
  defaultHighConfidence: 0.85,
  defaultCaps: {
    maxTotalCards: 50_000,
    maxTotalSynsets: 50_000,
    maxTotalLinks: 200_000,
    maxActiveWhispers: 150,
    heapGuardMb: DEFAULT_SLEEP_HEAP_GUARD_MB,
  },
};

export const sleepCycleRunner = {
  running: false,
  inFlight: false,
  stopRequested: false,
  timer: null,
  commitPolicy: 'stage-review',
  cooldownMs: SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
  maxCycles: SLEEP_CYCLE_DEFAULTS.defaultMaxCycles,
  maxActionsPerCycle: SLEEP_CYCLE_DEFAULTS.defaultMaxActionsPerCycle,
  highConfidenceThreshold: SLEEP_CYCLE_DEFAULTS.defaultHighConfidence,
  caps: { ...SLEEP_CYCLE_DEFAULTS.defaultCaps },
  useLoopbackLm: false,
  endpointUrl: 'http://127.0.0.1:11434/api/generate',
  apiFormat: 'ollama',
  modelName: 'qwen2.5:0.5b',
  lmStatus: 'idle',
  lastStepSummary: { stepAction: 'idle', displayState: 'idle', displayReason: 'Idle', appliedCount: 0, stagedCount: 0 },
  workingEpisodicBuffer: [],
  workingBufferSeq: 0,
  lastConsolidationReceipt: null,
  lastConsolidationReceiptRole: null,
  lastWakeUpActionQueue: [],
  runAttemptsByWhisperId: new Map(),
  stats: {
    cyclesRun: 0,
    idleCycles: 0,
    consecutiveErrors: 0,
    consecutiveGroundingRejections: 0,
    whispersResolved: 0,
    whispersPromoted: 0,
    whispersDeferred: 0,
    whispersDismissedStale: 0,
    reconciliationsApplied: 0,
    linksAdded: 0,
    reparentsApplied: 0,
    sigsUpdated: 0,
    appendsApplied: 0,
    contradictionsFlagged: 0,
    newWhispersDiscovered: 0,
    contextBuilt: 0,
    confidenceRevisedUp: 0,
    confidenceRevisedDown: 0,
    tbdsSettled: 0,
    cardsDiscovered: 0,
    duplicatesMerged: 0,
    coldStored: 0,
    immuneBlocked: 0,
    compactedAndSealed: 0,
    templatesMined: 0,
    templatesPruned: 0,
    echoCoolingHeatMilli: null,
    behavioralDecision: null,
    incrementalSteps: 0,
    dstarRepairsTotal: 0,
    dstarReroutedTotal: 0,
    lastIncremental: null,
    adaptiveDelayMs: SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
    lastWhisperId: null,
    lastWhisperLabel: null,
    lastBatchId: null,
    startedAt: null,
    lastCycleAt: null,
    stopReason: '',
    recentLog: [],
  },
};

export function unloadOllamaModel(endpointUrl, modelName) {
  const cleanUrl = String(endpointUrl ?? '').trim();
  const cleanModel = String(modelName ?? '').trim();
  if (!cleanUrl || !cleanModel || !isLoopbackEndpoint(cleanUrl) || process.env.NODE_TEST_CONTEXT) {
    return;
  }
  if (cleanUrl.includes('/chat/completions')) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3000);
  fetch(cleanUrl, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cleanModel, prompt: '', keep_alive: 0, stream: false }),
    signal: ctrl.signal,
  })
    .catch(() => { })
    .finally(() => clearTimeout(t));
}

export function stopSleepCycleRunner(reason = '') {
  if (sleepCycleRunner.timer) {
    clearTimeout(sleepCycleRunner.timer);
    sleepCycleRunner.timer = null;
  }
  sleepCycleRunner.running = false;
  sleepCycleRunner.stopRequested = true;
  if (reason) sleepCycleRunner.stats.stopReason = String(reason);
  if (sleepCycleRunner.useLoopbackLm && sleepCycleRunner.endpointUrl) {
    unloadOllamaModel(sleepCycleRunner.endpointUrl, sleepCycleRunner.modelName || 'qwen3:1.7b');
  }
}

let taskWorkerStopHook = null;

export function registerTaskWorkerStopHook(fn) {
  taskWorkerStopHook = typeof fn === 'function' ? fn : null;
}

export function stopRegisteredTaskWorker(reason = '') {
  if (taskWorkerStopHook) taskWorkerStopHook(reason);
}

export function stopWhisperAutoRunner(reason = '') {
  if (whisperRunner.timer) {
    clearTimeout(whisperRunner.timer);
    whisperRunner.timer = null;
  }
  whisperRunner.running = false;
  whisperRunner.stopRequested = true;
  if (reason) whisperRunner.pauseReason = String(reason);
  stopSleepCycleRunner(reason);
}

export const jobs = createJobRunner({
  onStopSleep: (reason) => {
    if (sleepCycleRunner.running) stopSleepCycleRunner(reason);
  },
});

export const {
  getJobSnapshot,
  startActiveJob,
  updateActiveJob,
  finishActiveJob,
  requestStopActiveJob,
  queueGraphItems,
  flushGraphBatch,
  analyzeProseOffThread,
} = jobs;

export const rejectIfJobActive = (res) => jobs.rejectIfJobActive(res, sendJson);

export const HEARTBEAT_IDLE_INTERVAL_MS = 15_000;

export const bodyBlobStoresByPath = new Map();

export function appendTrainingTrajectories(records) {
  if (!Array.isArray(records) || records.length === 0) return;
  for (const r of records) {
    rt.state.trainingTrajectories.push(r);
  }
  if (rt.state.trainingTrajectories.length > 300) {
    rt.state.trainingTrajectories.splice(0, rt.state.trainingTrajectories.length - 300);
  }
}

export function recordTrace(module, stage, summary, detail = undefined) {
  rt.state.traceSeq += 1;
  const timestamp = new Date().toISOString();
  rt.state.pipelineTrace.unshift({
    id: `tr-${rt.state.traceSeq}`,
    timestamp,
    stage,
    module,
    summary,
    ...(detail !== undefined ? { detail } : {}),
  });
  if (rt.state.pipelineTrace.length > 100) {
    rt.state.pipelineTrace.length = 100;
  }
  appendSleepTelemetryEvent({
    eventType: 'system_action',
    timestamp,
    system: String(module || 'Odin'),
    stage: String(stage || 'event'),
    summary: String(summary || ''),
    ...(detail !== undefined ? { detail } : {}),
  });
}

export async function callRawLoopbackLm({
  endpointUrl,
  apiFormat = 'ollama',
  modelName = 'qwen2.5:0.5b',
  prompt,
  systemPrompt = 'You are a helpful local AI assistant. Answer the user directly and concisely.',
  timeoutMs = 60_000,
  lockSource = 'loopback-lm',
  lockLabel = '',
  lockPriority = 'normal',
  statelessWipe = false,
  numCtx = undefined,
  temperature = undefined,
  keepAlive = undefined,
  grammar = undefined,
}) {
  const cleanUrl = String(endpointUrl ?? '').trim();
  if (!cleanUrl || !isLoopbackEndpoint(cleanUrl)) {
    return { ok: false, error: 'Blocked non-loopback or missing endpoint URL', latencyMs: 0 };
  }
  const isOpenAi = apiFormat === 'openai-compat' || cleanUrl.includes('/chat/completions');
  const effTemp = Number.isFinite(Number(temperature)) ? Number(temperature) : (statelessWipe ? 0.15 : 0.3);
  const effNumCtx = Number.isFinite(Number(numCtx)) ? Math.max(256, Math.trunc(Number(numCtx))) : (statelessWipe ? 2048 : undefined);
  const startedAt = Date.now();
  try {
    return await withLoopbackLmLock(
      { source: lockSource, label: lockLabel || modelName, priority: lockPriority },
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const ollamaOptions = { temperature: effTemp, num_predict: 384 };
          if (effNumCtx !== undefined) ollamaOptions.num_ctx = effNumCtx;
          const ollamaPayload = {
            model: modelName,
            system: systemPrompt,
            prompt,
            stream: false,
            options: ollamaOptions,
          };
          if (grammar && typeof grammar === 'string') ollamaPayload.grammar = grammar;
          if (statelessWipe) ollamaPayload.context = [];
          if (keepAlive !== undefined) ollamaPayload.keep_alive = keepAlive;

          const resp = await fetch(cleanUrl, {
            method: 'POST',
            redirect: 'error',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              isOpenAi
                ? {
                  model: modelName,
                  temperature: effTemp,
                  messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt },
                  ],
                }
                : ollamaPayload,
            ),
            signal: controller.signal,
          });
          if (!resp.ok) {
            const errTxt = await resp.text().catch(() => '');
            return {
              ok: false,
              error: `Loopback HTTP ${resp.status}: ${errTxt.slice(0, 140) || resp.statusText}`,
              latencyMs: Date.now() - startedAt,
            };
          }
          const data = await resp.json();
          const rawText = isOpenAi ? data?.choices?.[0]?.message?.content : data?.response;
          const text = String(rawText ?? '').trim();
          if (!text) {
            return { ok: false, error: 'Empty response from local LM', latencyMs: Date.now() - startedAt };
          }
          return { ok: true, text, latencyMs: Date.now() - startedAt };
        } finally {
          clearTimeout(timer);
        }
      },
    );
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - startedAt };
  }
}

let _runtimeInitialized = false;
export function initObservatoryTelemetryHooks() {
  if (_runtimeInitialized) return;
  _runtimeInitialized = true;
  loadSleepTelemetryFromDisk();
  setLoopbackTransducerTelemetryListener((ev) => {
    appendSleepTelemetryEvent({
      eventType: 'lm_transducer',
      ...ev,
    });
  });
}
