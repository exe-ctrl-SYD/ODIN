import { Worker } from 'node:worker_threads';

export const JOB_YIELD_MS = 45;
export const GRAPH_BATCH_MAX_CARDS = 24;
export const GRAPH_BATCH_MAX_LINKS = 48;
const JOB_BROADCAST_MIN_MS = 100;
const GRAPH_BATCH_MIN_MS = 60;

export class JobStoppedError extends Error {
  constructor(message = 'Stopped by user') {
    super(message);
    this.name = 'JobStoppedError';
    this.isJobStopped = true;
  }
}

export function yieldEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

function makeIdleJobStatus() {
  return {
    jobId: null,
    kind: null,
    active: false,
    phase: 'idle',
    cardsSoFar: 0,
    linksSoFar: 0,
    filesDone: 0,
    totalFiles: 0,
    bytesDone: 0,
    totalBytes: 0,
    chunksDone: 0,
    totalChunks: 0,
    elapsedMs: 0,
    stopRequested: false,
    stopped: false,
    rolledBack: false,
    startedAtMs: 0,
    message: 'Idle',
  };
}

export function createJobRunner({ onStopSleep } = {}) {
  const progressSseClients = new Set();
  let activeJob = null;
  let lastProgressBroadcastMs = 0;
  let lastJobStatus = makeIdleJobStatus();
  let pendingGraphCards = [];
  let pendingGraphLinks = [];
  let graphBatchSeq = 0;
  let lastGraphBroadcastMs = 0;

  const clearPendingGraphBatches = () => {
    pendingGraphCards.length = 0;
    pendingGraphLinks.length = 0;
    graphBatchSeq = 0;
    lastGraphBroadcastMs = 0;
  };

  const getActiveJob = () => activeJob;

  const getJobSnapshot = () => {
    const src = activeJob ?? lastJobStatus;
    return {
      jobId: src.jobId,
      kind: src.kind,
      active: Boolean(activeJob),
      phase: src.phase,
      cardsSoFar: src.cardsSoFar,
      linksSoFar: src.linksSoFar,
      filesDone: src.filesDone ?? 0,
      totalFiles: src.totalFiles ?? 0,
      bytesDone: src.bytesDone ?? 0,
      totalBytes: src.totalBytes ?? 0,
      chunksDone: src.chunksDone,
      totalChunks: src.totalChunks,
      elapsedMs: activeJob ? Date.now() - activeJob.startedAtMs : src.elapsedMs,
      stopRequested: src.stopRequested,
      stopped: src.stopped,
      rolledBack: Boolean(src.rolledBack),
      message: src.message,
    };
  };

  const writeSseFrame = (payloadObj) => {
    if (progressSseClients.size === 0) return;
    const payload = `data: ${JSON.stringify(payloadObj)}\n\n`;
    for (const client of progressSseClients) {
      try {
        client.write(payload);
      } catch {
        progressSseClients.delete(client);
      }
    }
  };

  const broadcastJobProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - lastProgressBroadcastMs < JOB_BROADCAST_MIN_MS) return;
    lastProgressBroadcastMs = now;
    writeSseFrame(getJobSnapshot());
  };

  const flushGraphBatch = (job, force = false) => {
    if (!job || activeJob !== job) return false;
    if (pendingGraphCards.length === 0 && pendingGraphLinks.length === 0) return false;
    const now = Date.now();
    if (!force && now - lastGraphBroadcastMs < GRAPH_BATCH_MIN_MS) return false;
    let emitted = false;
    while (pendingGraphCards.length > 0 || pendingGraphLinks.length > 0) {
      const batchCards = pendingGraphCards.splice(0, GRAPH_BATCH_MAX_CARDS);
      const batchLinks = pendingGraphLinks.splice(0, GRAPH_BATCH_MAX_LINKS);
      graphBatchSeq += 1;
      lastGraphBroadcastMs = Date.now();
      emitted = true;
      writeSseFrame({
        ...getJobSnapshot(),
        type: 'graph_batch',
        batchSeq: graphBatchSeq,
        cards: batchCards,
        links: batchLinks,
      });
      if (!force) break;
    }
    return emitted;
  };

  const queueGraphItems = (job, { cards = [], links = [] } = {}) => {
    if (!job || activeJob !== job) return false;
    if (Array.isArray(cards)) {
      for (const c of cards) {
        if (c && c.id) pendingGraphCards.push(c);
      }
    }
    if (Array.isArray(links)) {
      for (const l of links) {
        if (l && l.source && l.target && l.source !== l.target) pendingGraphLinks.push(l);
      }
    }
    if (
      pendingGraphCards.length >= GRAPH_BATCH_MAX_CARDS ||
      pendingGraphLinks.length >= GRAPH_BATCH_MAX_LINKS
    ) {
      return flushGraphBatch(job, true);
    }
    if (
      (pendingGraphCards.length > 0 || pendingGraphLinks.length > 0) &&
      Date.now() - lastGraphBroadcastMs >= GRAPH_BATCH_MIN_MS
    ) {
      return flushGraphBatch(job, false);
    }
    return false;
  };

  const startActiveJob = (kind, phase, extra = {}) => {
    if (activeJob) return null;
    clearPendingGraphBatches();
    activeJob = {
      ...makeIdleJobStatus(),
      jobId: `${kind}-${Date.now().toString(36)}`,
      kind,
      active: true,
      phase,
      startedAtMs: Date.now(),
      message: `${kind} running`,
      ...extra,
    };
    broadcastJobProgress(true);
    return activeJob;
  };

  const updateActiveJob = (job, patch) => {
    if (!job || activeJob !== job) return;
    const force =
      (patch.phase !== undefined && patch.phase !== job.phase) ||
      (job.totalChunks === 0 && Number(patch.totalChunks) > 0) ||
      (job.totalFiles === 0 && Number(patch.totalFiles) > 0) ||
      (job.totalBytes === 0 && Number(patch.totalBytes) > 0);
    Object.assign(job, patch);
    broadcastJobProgress(force);
  };

  const finishActiveJob = (job, finalPhase, extra = {}) => {
    if (!job || activeJob !== job) return;
    if (finalPhase === 'completed') {
      flushGraphBatch(job, true);
    } else {
      clearPendingGraphBatches();
    }
    const { ownerReq: _ownerReq, activeWorker: _activeWorker, ...rest } = job;
    lastJobStatus = {
      ...rest,
      ...extra,
      active: false,
      phase: finalPhase,
      elapsedMs: Date.now() - job.startedAtMs,
    };
    activeJob = null;
    broadcastJobProgress(true);
  };

  const requestStopActiveJob = (reason = 'Stopped by user') => {
    const hadJob = Boolean(activeJob);
    if (activeJob) {
      activeJob.stopRequested = true;
      activeJob.message = `${reason} — stopping...`;
      if (activeJob.activeWorker) {
        const worker = activeJob.activeWorker;
        activeJob.activeWorker = null;
        worker.terminate().catch(() => { });
      }
      broadcastJobProgress(true);
    }
    onStopSleep?.(reason);
    return hadJob;
  };

  const rejectIfJobActive = (res, sendJson) => {
    if (!activeJob) return false;
    sendJson(res, 409, {
      error: `A ${activeJob.kind} job is already running (${activeJob.phase}). Stop it or wait for it to finish.`,
      job: getJobSnapshot(),
    });
    return true;
  };

  const attachProgressSse = (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff',
    });
    res.write('retry: 2000\n\n');
    res.write(`data: ${JSON.stringify(getJobSnapshot())}\n\n`);
    progressSseClients.add(res);
    req.on('close', () => progressSseClients.delete(res));
  };

  const reset = () => {
    if (activeJob?.activeWorker) {
      activeJob.activeWorker.terminate().catch(() => { });
      activeJob.activeWorker = null;
    }
    clearPendingGraphBatches();
    activeJob = null;
    lastJobStatus = makeIdleJobStatus();
  };

  const analyzeProseOffThread = (rawText, { sourceDoc = 'ingest', domainPack = undefined, maxChunkChars = 16000, job = null, onProgress = null } = {}) =>
    new Promise((resolve, reject) => {
      if (job?.stopRequested) {
        reject(new JobStoppedError('Ingest stopped by user'));
        return;
      }
      const worker = new Worker(new URL('./ingestWorker.mjs', import.meta.url), {
        workerData: { rawText, sourceDoc, domainPack, maxChunkChars },
      });
      if (job) job.activeWorker = worker;
      let settled = false;
      const clearWorker = () => {
        if (job && job.activeWorker === worker) job.activeWorker = null;
      };
      worker.on('message', (msg) => {
        if (msg?.type === 'progress') {
          onProgress?.(msg.info);
          return;
        }
        if (msg?.type === 'done') {
          settled = true;
          clearWorker();
          resolve(msg.result);
          return;
        }
        if (msg?.type === 'error') {
          settled = true;
          clearWorker();
          reject(new Error(msg.message || 'Prose worker failed'));
        }
      });
      worker.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearWorker();
        reject(job?.stopRequested ? new JobStoppedError('Ingest stopped by user') : err);
      });
      worker.on('exit', (code) => {
        if (settled) return;
        settled = true;
        clearWorker();
        if (job?.stopRequested) {
          reject(new JobStoppedError('Ingest stopped by user'));
          return;
        }
        reject(new Error(`Prose worker exited unexpectedly with code ${code}`));
      });
    });

  setInterval(() => {
    for (const client of progressSseClients) {
      try {
        client.write(': keep-alive\n\n');
      } catch {
        progressSseClients.delete(client);
      }
    }
  }, 15_000).unref();

  return {
    getActiveJob,
    getJobSnapshot,
    startActiveJob,
    updateActiveJob,
    finishActiveJob,
    requestStopActiveJob,
    rejectIfJobActive,
    attachProgressSse,
    queueGraphItems,
    flushGraphBatch,
    reset,
    analyzeProseOffThread,
  };
}
