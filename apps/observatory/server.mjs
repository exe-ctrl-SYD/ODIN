// @target: /apps/observatory/server.mjs [modified] | @lang: javascript | @theory: Automata Theory & Operating Systems
// @intent: Thin local HTTP server facade and public test/CLI entrypoint for Odin Hlidskjalf Knowledge Studio (127.0.0.1 only), delegating state, domain engines, and routes to modular files under apps/observatory/server/.

import http from 'node:http';
import {
  HOST,
  PORT,
  isOriginAllowed,
  sendJson,
  serveStaticAsset,
} from './server/httpUtils.mjs';
import {
  registerUploadExitHandlers,
  sweepStartupUploadTempDir,
} from './server/uploadStore.mjs';
import {
  SLEEP_CYCLE_DEFAULTS,
  chatSession,
  errorStore,
  finishActiveJob,
  getActiveWorkspacePaths,
  getJobSnapshot,
  initObservatoryTelemetryHooks,
  jobs,
  requestStopActiveJob,
  rt,
  semanticIndex,
  sleepCycleRunner,
} from './server/runtimeState.mjs';
import {
  acquireObservatoryWorkspaceLock,
  closeActiveCartridgeConsole,
  createCleanVaultSession,
  currentDbUsage,
  ensureBeliefLedger,
  ensureFactBeliefStore,
  getExtrapolationLedgerSnapshot,
  getHeartbeatSnapshot,
  getSessionCore,
  getSessionEngine,
  loadWorkspaceIntoSession,
  releaseObservatoryWorkspaceLock,
  resetNuidAllocator,
  runIdleHeartbeatTick,
  setLearningFrozen,
  startIdleHeartbeatScheduler,
  stopIdleHeartbeatScheduler,
  syncSessionCoreDeltas,
} from './server/vaultSession.mjs';
import {
  gatherInwardMentionsForTerm,
} from './server/whispersAndInward.mjs';
import {
  getRawUnknownGapScan,
  mentionAliases,
  runIngestion,
  vaultCardTitles,
} from './server/ingestionEngine.mjs';
import {
  approveStagedWhisperById,
  resolveSingleWhisperWithLm,
  validateWhisperWithProprioception,
} from './server/whisperResolution.mjs';
import {
  runSingleSleepCycleStep,
} from './server/sleepAndSynthesis.mjs';
import {
  askOfflineGrounded,
} from './server/chatGrounding.mjs';
import { buildWorldTelemetry } from './server/statePayloads.mjs';
import { handleStateAndCoreRoutes } from './server/routes/stateAndCoreRoutes.mjs';
import { handleIngestAndVaultRoutes } from './server/routes/ingestAndVaultRoutes.mjs';
import { handleLexiconAndWhisperRoutes } from './server/routes/lexiconAndWhisperRoutes.mjs';
import { handleSleepAndCognitionRoutes } from './server/routes/sleepAndCognitionRoutes.mjs';
import { handleSwarmAndTaskRoutes } from './server/routes/swarmAndTaskRoutes.mjs';
import { handleChatRoutes } from './server/routes/chatRoutes.mjs';
import {
  getTaskWorkerSnapshot,
  resetTaskWorkerState,
  runBackgroundTaskWorkerTick,
  startBackgroundTaskWorker,
  stopBackgroundTaskWorker,
  syncBackgroundTaskWorker,
} from './server/taskWorker.mjs';
import { handleDiagnosticsAndEvalRoutes } from './server/routes/diagnosticsAndEvalRoutes.mjs';
import { handleMcpRoutes } from './server/routes/mcpRoutes.mjs';
import {
  handleSidecarV1Routes,
  requireSidecarWriteToken,
} from './server/routes/sidecarV1Routes.mjs';

function initObservatoryRuntime() {
  registerUploadExitHandlers();
  initObservatoryTelemetryHooks();
  if (!rt.state) {
    rt.state = createCleanVaultSession();
    loadWorkspaceIntoSession('default');
  }
}

initObservatoryRuntime();

const ROUTE_HANDLERS = [
  handleMcpRoutes,
  handleSidecarV1Routes,
  handleStateAndCoreRoutes,
  handleIngestAndVaultRoutes,
  handleLexiconAndWhisperRoutes,
  handleSleepAndCognitionRoutes,
  handleSwarmAndTaskRoutes,
  handleChatRoutes,
  handleDiagnosticsAndEvalRoutes,
];

const server = http.createServer(async (req, res) => {
  const securityViolation = isOriginAllowed(req);
  if (securityViolation) {
    sendJson(res, 403, { error: securityViolation });
    return;
  }
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);

  if (serveStaticAsset(req, res, url, errorStore)) {
    return;
  }

  // PB-1: Enforce opt-in ODIN_SIDECAR_TOKEN centrally on mutating legacy /api/* routes and HTTP /mcp.
  const isMutatingMethod = req.method !== 'GET' && req.method !== 'HEAD';
  const isLegacyApiMutation =
    isMutatingMethod && url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/');
  const isMcpMutation = isMutatingMethod && url.pathname === '/mcp';
  if (isLegacyApiMutation || isMcpMutation) {
    const tokenCheck = requireSidecarWriteToken(req);
    if (!tokenCheck.ok) {
      sendJson(res, tokenCheck.status, {
        ok: false,
        error: { code: tokenCheck.code, message: tokenCheck.message },
      });
      return;
    }
  }

  try {
    for (const handleRoute of ROUTE_HANDLERS) {
      if (await handleRoute(req, res, url)) {
        return;
      }
    }
    sendJson(res, 404, { error: `Not found: ${req.method} ${url.pathname}` });
  } catch (err) {
    const statusCode = Number(err?.statusCode ?? 500);
    const failedJob = jobs.getActiveJob();
    if (failedJob && failedJob.ownerReq === req) {
      finishActiveJob(failedJob, 'failed', { message: err instanceof Error ? err.message : String(err) });
    }
    const message = err instanceof Error ? err.message : String(err);
    const entry = errorStore.record({
      severity: 'error',
      source: 'server:route',
      route: `${req.method} ${url.pathname}`,
      statusCode,
      code: err?.code,
      message,
      stack: err instanceof Error ? err.stack : undefined,
      worldSnapshot: buildWorldTelemetry(),
    });
    sendJson(res, statusCode, {
      error: message,
      plainEnglish: entry.plainEnglish,
      suggestion: entry.suggestion,
      errorId: entry.id,
      errorCounts: errorStore.counts(),
    });
  }
});

export function resetIngestSession() {
  stopIdleHeartbeatScheduler();
  resetTaskWorkerState();
  closeActiveCartridgeConsole();
  jobs.reset();
  sleepCycleRunner.lmStatus = 'idle';
  sleepCycleRunner.lastStepSummary = { stepAction: 'idle', displayState: 'idle', displayReason: 'Idle', appliedCount: 0, stagedCount: 0 };
  sleepCycleRunner.workingEpisodicBuffer = [];
  sleepCycleRunner.workingBufferSeq = 0;
  sleepCycleRunner.lastConsolidationReceipt = null;
  sleepCycleRunner.lastConsolidationReceiptRole = null;
  sleepCycleRunner.lastWakeUpActionQueue = [];
  sleepCycleRunner.caps = { ...SLEEP_CYCLE_DEFAULTS.defaultCaps };
  rt.state = createCleanVaultSession();
  setLearningFrozen(false);
  semanticIndex.clear();
  rt.lastGeriFrekiIndexFp = '';
  rt.cachedJournalCheck = { count: -1, headHash: '', valid: true };
  rt.linkUidCounter = 0;
  rt.onlineResearchEnabled = false;
  rt.colanderPager = null;
  rt.colanderMaxHotCards = 0;
  rt.colanderStats = { hotCards: 0, coldCards: 0, coldBytes: 0 };
  resetNuidAllocator();
  getSessionCore({ forceFullSync: true });
  chatSession.clearMemoryOnly();
}

server.on('close', () => {
  stopBackgroundTaskWorker('server-close');
  closeActiveCartridgeConsole();
});

export {
  approveStagedWhisperById,
  askOfflineGrounded,
  closeActiveCartridgeConsole,
  currentDbUsage,
  ensureBeliefLedger,
  ensureFactBeliefStore,
  gatherInwardMentionsForTerm,
  getExtrapolationLedgerSnapshot,
  getHeartbeatSnapshot,
  getJobSnapshot,
  getRawUnknownGapScan,
  getSessionCore,
  getSessionEngine,
  getTaskWorkerSnapshot,
  loadWorkspaceIntoSession,
  mentionAliases,
  requestStopActiveJob,
  resolveSingleWhisperWithLm,
  runBackgroundTaskWorkerTick,
  runIdleHeartbeatTick,
  runIngestion,
  runSingleSleepCycleStep,
  server,
  setLearningFrozen,
  startBackgroundTaskWorker,
  startIdleHeartbeatScheduler,
  stopBackgroundTaskWorker,
  stopIdleHeartbeatScheduler,
  syncSessionCoreDeltas,
  validateWhisperWithProprioception,
  vaultCardTitles,
};

if (process.env.ODIN_NO_LISTEN !== '1') {
  sweepStartupUploadTempDir();
  if (!process.env.NODE_TEST_CONTEXT) {
    process.on('unhandledRejection', (reason) => {
      const msg = reason instanceof Error ? reason.message : String(reason);
      errorStore.record({
        severity: 'error',
        source: 'process:unhandledRejection',
        route: 'process',
        statusCode: 500,
        message: msg,
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    });
    process.on('uncaughtException', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      errorStore.record({
        severity: 'error',
        source: 'process:uncaughtException',
        route: 'process',
        statusCode: 500,
        message: msg,
        stack: err instanceof Error ? err.stack : undefined,
      });
    });
  }
  if (process.env.ODIN_SKIP_VAULT_LOCK !== '1') {
    acquireObservatoryWorkspaceLock(getActiveWorkspacePaths().dir);
    process.once('exit', releaseObservatoryWorkspaceLock);
    server.once('close', releaseObservatoryWorkspaceLock);
    const onShutdownSignal = () => {
      releaseObservatoryWorkspaceLock();
      process.exit(0);
    };
    process.once('SIGINT', onShutdownSignal);
    process.once('SIGTERM', onShutdownSignal);
  }
  server.listen(PORT, HOST, () => {
    startIdleHeartbeatScheduler();
    syncBackgroundTaskWorker();
    console.log(`Odin Observatory running (100% local) at http://${HOST}:${PORT}/`);
  });
}
