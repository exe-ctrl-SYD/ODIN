// @target: /apps/observatory/server/routes/sleepAndCognitionRoutes.mjs | @lang: javascript
// @intent: HTTP routes for reconciliation, Sleep Cycle control/telemetry, cold storage, synthesis canvas, Ymir, Situational Cortex, and Norn.

import {
  appendCortexAuditEventsJsonl,
  countNonEmptyLinesFast,
  saveSituationalCortexSnapshot,
} from '../../../../packages/core-store-json/dist/index.js';
import {
  CognitiveSymbolTable,
  FactArena,
  MetacognitiveRspEngine,
  ODIN_EPISTEMIC_ROLE_META,
  analyzeCognitiveNodeRole,
  buildYmirDualQueueRecords,
  classifyEntitySig,
  defaultRootSynsetForPos,
  enumerateCspSolutionsUpTo,
  extractYmirOverlayDirectives,
  filterCardForObserver,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  injectModulationIntoArena,
  isCardHeimdallBoundaryRestricted,
  isSeedSynset,
  measureSleepCompounding,
  nextBestClue,
  reconcileCanon,
  reviveColdStorageCard,
  runEightSleepForgettingCheck,
  runRealGraphGarDecision,
  searchColdStorageCards,
  stepRspMedium,
} from '../../../../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  buildSeededTrivetMysteryWorld,
  generateGroundedOrLoopback,
  getLoopbackLmMutexStatus,
  isLoopbackEndpoint,
  preExtractDeterministicScaffold,
  runHostileWedgeCanonTest,
  runStrainerFuzzAudit,
  runTrivetInvestigation,
} from '../../../../packages/linguistics/dist/index.js';
import {
  exportRefineryV2Dataset,
  runRefinerySieveCensus,
  runYmirDraftInSandbox,
} from '../../../../packages/swarm/dist/index.js';
import {
  applyReconciliationBatch,
  calibrateReparentWeights,
  runCanonReconciliationScan,
  undoLastReconciliationBatch,
  verifyReparentProposalWithLm,
} from '../canonReconcile.mjs';
import {
  ROOT_ANCHOR_NUID,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import { buildKnowledgeMapPayload } from '../knowledgeMapBuilder.mjs';
import {
  executeOneStagedLearningStep,
  planNornLearning,
} from '../nornAndHeartbeat.mjs';
import { getRawUnknownGapScan } from '../ingestionEngine.mjs';
import {
  MAX_SLEEP_HEAP_GUARD_MB,
  SLEEP_CYCLE_DEFAULTS,
  clearSleepTelemetry,
  getActiveWorkspacePaths,
  recordTrace,
  rt,
  sleepCycleRunner,
  stopSleepCycleRunner,
  stopWhisperAutoRunner,
} from '../runtimeState.mjs';
import {
  buildSleepTelemetryAnalysisReport,
  getSleepCycleStatus,
  promoteStagedSynthesisById,
  runInHouseCognitiveSynthesisPass,
  runSingleSleepCycleStep,
  scheduleNextSleepCycle,
} from '../sleepAndSynthesis.mjs';
import { buildStatePayload } from '../statePayloads.mjs';
import {
  allocateNextNuid,
  ensureFactBeliefStore,
  evictVaultToColander,
  findCardByRef,
  getActiveParsedWhispers,
  getFocalNuid,
  getOrCreateColanderPager,
  getWorldActionRegistry,
  hasDuplicateLink,
  makeUniqueLinkId,
  materializeConceptCardIntoVault,
  pageInVaultFromColander,
  persistPersonalVault,
  resolveRecognizedSigil,
  setLearningFrozen,
  syncWorldAndPersist,
} from '../vaultSession.mjs';
import {
  clampInt,
  getEffectiveYmirDirectives,
  getWhisperRunnerStatus,
  publishYmirDualQueueRecords,
  runYmirOrganCycleStep,
} from '../whispersAndInward.mjs';

export async function handleSleepAndCognitionRoutes(req, res, url) {
if (req.method === 'POST' && url.pathname === '/api/synthesize') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const actingForCreator = role === 'creator';
    const world = rt.state.engine.store.getWorld('default');
    const focalNuid = body.focalNuid && world.cards.has(body.focalNuid) ? body.focalNuid : getFocalNuid(world);
    const visibleFocal = world.cards.has(focalNuid)
      ? rt.state.engine.queries.card.get({ nuid: focalNuid, observer, role, actingForCreator })
      : null;
    const ctx = world.cards.has(focalNuid)
      ? rt.state.engine.queries.context.loreContext({
        focalNuid,
        observer,
        role,
        actingForCreator,
        purpose: 'writing',
      })
      : { text: '' };
    const winner = rt.state.lastSwarm?.winner;
    const synth = await generateGroundedOrLoopback({
      seed: Number(body.seed ?? 42),
      loreContextText: ctx.text,
      actorLabel: winner?.name ?? visibleFocal?.title ?? 'Odin',
      goalSummary: winner?.selectedGoalId ?? 'vault synthesis',
      planSteps: winner?.planSteps ?? [],
      branchId: winner?.branchId ?? 'canon',
      branchScore: winner?.score.totalScore ?? 100,
      useLoopbackModel: Boolean(body.useLoopbackModel),
      endpointUrl: body.endpointUrl,
      modelName: body.modelName,
    });
    rt.state.lastSynthesis = synth;
    recordTrace('Synthesis', rt.state.stage, `Synthesized view of ${focalNuid} (${synth.mode}).`);
    sendJson(res, 200, buildStatePayload(observer, role));
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/actions') {
    const world = rt.state.engine.store.getWorld('default');
    const registry = getWorldActionRegistry(world);
    const actions = registry.listActions().map((act) => ({
      ...act,
      reliability: registry.computeReliabilityProfile(act.id),
    }));
    sendJson(res, 200, { ok: true, count: actions.length, actions });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/actions/outcome') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/actions/outcome')) return true;
    const actionId = String(body.actionId ?? '').trim();
    if (!actionId) {
      sendJson(res, 400, { error: 'actionId is required.' });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const registry = getWorldActionRegistry(world);
    const updated = registry.recordOutcome(actionId, {
      ok: body.ok !== false,
      ...(typeof body.goalId === 'string' ? { goalId: body.goalId } : {}),
      ...(typeof body.contextKey === 'string' ? { contextKey: body.contextKey } : {}),
      ...(typeof body.reason === 'string' ? { reason: body.reason } : {}),
      tick: typeof body.tick === 'number' ? body.tick : world.tick,
    });
    if (!updated) {
      sendJson(res, 404, { error: `Action "${actionId}" is not registered in the current vault.` });
      return true;
    }
    registry.syncToWorld(world);
    persistPersonalVault();
    sendJson(res, 200, {
      ok: true,
      action: updated,
      reliability: registry.computeReliabilityProfile(actionId),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/norn/plan') {
    const body = await readJsonBody(req);
    if (body.execute === true && rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/norn/plan (execute)')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const actorName = String(body.actorName ?? 'Odin').trim() || 'Odin';
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const planned = planNornLearning({
      observer,
      role,
      actorName,
      tags,
      facts: body.facts && typeof body.facts === 'object' ? body.facts : null,
      goal: body.goal && typeof body.goal === 'object' ? body.goal : null,
      domain: typeof body.domain === 'string' ? body.domain : 'cognitive',
      preferredGoalId: typeof body.preferredGoalId === 'string' ? body.preferredGoalId : undefined,
      targetName: typeof body.targetName === 'string' ? body.targetName : undefined,
      locationName: typeof body.locationName === 'string' ? body.locationName : undefined,
      seed: typeof body.seed === 'number' ? body.seed : undefined,
      useRealWorkingMemory: body.useRealWorkingMemory !== false,
    });
    let execution = null;
    if (body.execute === true) {
      execution = executeOneStagedLearningStep({
        observer,
        role,
        actorName,
        seed: typeof body.seed === 'number' ? body.seed : undefined,
      });
    }
    sendJson(res, 200, {
      ok: true,
      ...planned,
      ...(execution ? { execution } : {}),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/norn/learn') {
    const body = await readJsonBody(req);
    if (body.planOnly !== true && rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/norn/learn')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const actorName = String(body.actorName ?? 'Odin').trim() || 'Odin';
    const world = rt.state.engine.store.getWorld('default');
    if (body.planOnly === true) {
      const planned = planNornLearning({
        observer,
        role,
        actorName,
        seed: typeof body.seed === 'number' ? body.seed : undefined,
        useRealWorkingMemory: true,
      });
      const registry = getWorldActionRegistry(world);
      const actions = registry.listActions().map((act) => ({
        ...act,
        reliability: registry.computeReliabilityProfile(act.id),
      }));
      sendJson(res, 200, { ok: true, executed: false, ...planned, actions });
      return true;
    }
    const execution = executeOneStagedLearningStep({
      observer,
      role,
      actorName,
      seed: typeof body.seed === 'number' ? body.seed : undefined,
    });
    const registry = getWorldActionRegistry(world);
    const actions = registry.listActions().map((act) => ({
      ...act,
      reliability: registry.computeReliabilityProfile(act.id),
    }));
    sendJson(res, 200, {
      ...execution,
      actions,
      whispers: getActiveParsedWhispers().slice(0, 100),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reconcile/scan') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reconcile/scan')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const scan = runCanonReconciliationScan(observer, role, body.options ?? {});
    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, 200, {
      ok: true,
      ...scan,
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reconcile/apply') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reconcile/apply')) return true;
    const applyHighConfidence = Boolean(body.applyHighConfidence);
    const minConfidence = Number.isFinite(Number(body.minConfidence)) ? Number(body.minConfidence) : 0.85;
    const result = applyReconciliationBatch({
      proposalIds: Array.isArray(body.proposalIds) ? body.proposalIds : null,
      applyHighConfidence,
      minConfidence,
      caps: sleepCycleRunner.caps,
      observer,
      role,
    });
    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, 200, {
      ...result,
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reconcile/undo') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reconcile/undo')) return true;
    const result = undoLastReconciliationBatch({
      batchId: body.batchId ? String(body.batchId) : null,
      observer,
      role,
    });
    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, result.ok ? 200 : 400, {
      ...result,
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reconcile/dismiss') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reconcile/dismiss')) return true;
    if (body.lockSigNuid) {
      const world = rt.state.engine.store.getWorld('default');
      const nuid = String(body.lockSigNuid).trim();
      if (world.cards.has(nuid)) {
        rt.state.engine.commands.card.update({
          actor: observer,
          mode: 'discovery',
          nuid,
          patch: { fields: { odin_sig_locked: 'true' } },
          replaceFields: false,
        });
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
      }
    }
    const ids = Array.isArray(body.proposalIds) ? body.proposalIds : body.proposalId ? [body.proposalId] : [];
    for (const id of ids) {
      const sid = String(id);
      rt.state.dismissedReconcileIds.add(sid);
      const matchedProp = rt.state.reconciliationProposals.find((p) => p.id === sid);
      if (matchedProp && matchedProp.kind === 'reparent_synset') {
        calibrateReparentWeights(matchedProp, false, 'manual_dismiss');
      }
    }
    const scan = runCanonReconciliationScan(observer, role);
    sendJson(res, 200, {
      ok: true,
      ...scan,
      reconcileCalibration: rt.state.reconcileCalibration,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reconcile/verify-reparent') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reconcile/verify-reparent')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const scanBefore = runCanonReconciliationScan(observer, role);
    const proposalId = body.proposalId ? String(body.proposalId) : null;
    const target = proposalId
      ? scanBefore.proposals.find((p) => p.id === proposalId && p.kind === 'reparent_synset')
      : scanBefore.proposals.find((p) => p.kind === 'reparent_synset');
    if (!target) {
      sendJson(res, 200, {
        ok: true,
        decision: 'NONE',
        reason: 'No pending reparent_synset proposals.',
        reconcileCalibration: rt.state.reconcileCalibration,
      });
      return true;
    }
    const verRes = await verifyReparentProposalWithLm(target, { observer, role });
    const scanAfter = runCanonReconciliationScan(observer, role);
    sendJson(res, 200, {
      ...verRes,
      ...scanAfter,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/sleep-cycle/telemetry') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/sleep-cycle/telemetry')) return true;
    sendJson(res, 200, {
      ok: true,
      telemetry: buildSleepTelemetryAnalysisReport(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/sleep-cycle/telemetry/clear') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/sleep-cycle/telemetry/clear')) return true;
    clearSleepTelemetry({ clearDisk: body.clearDisk !== false });
    sendJson(res, 200, {
      ok: true,
      telemetry: buildSleepTelemetryAnalysisReport(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/sleep-cycle/status') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/sleep-cycle/status')) return true;
    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, 200, {
      ok: true,
      status: getSleepCycleStatus(rawWhispers),
      reconcile: {
        proposals: rt.state.reconciliationProposals,
        summary: rt.state.reconciliationSummary,
        lastScanAt: rt.state.reconciliationLastScanAt,
        canUndo: (rt.state.reconcileUndoStack?.length ?? 0) > 0,
      },
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/sleep-cycle') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/sleep-cycle')) return true;
    const observer = body.observer ?? 'odin:sleep-cycle';
    const role = body.role ?? 'creator';
    const action = String(body.action ?? 'status').trim().toLowerCase();

    if (body.commitPolicy === 'auto-high-confidence' || body.commitPolicy === 'stage-review') {
      sleepCycleRunner.commitPolicy = body.commitPolicy;
    }
    if (body.cooldownMs !== undefined) {
      sleepCycleRunner.cooldownMs = clampInt(
        body.cooldownMs,
        SLEEP_CYCLE_DEFAULTS.minCooldownMs,
        SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
        SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
      );
    }
    if (body.maxCycles !== undefined) {
      sleepCycleRunner.maxCycles = clampInt(
        body.maxCycles,
        1,
        SLEEP_CYCLE_DEFAULTS.maxCyclesCap,
        SLEEP_CYCLE_DEFAULTS.defaultMaxCycles,
      );
    }
    if (body.maxActionsPerCycle !== undefined) {
      sleepCycleRunner.maxActionsPerCycle = clampInt(
        body.maxActionsPerCycle,
        1,
        40,
        SLEEP_CYCLE_DEFAULTS.defaultMaxActionsPerCycle,
      );
    }
    if (body.highConfidenceThreshold !== undefined) {
      const thr = Number(body.highConfidenceThreshold);
      if (Number.isFinite(thr)) {
        sleepCycleRunner.highConfidenceThreshold = Math.max(0.7, Math.min(0.99, thr));
      }
    }
    if (body.caps && typeof body.caps === 'object') {
      sleepCycleRunner.caps = {
        maxTotalCards: clampInt(body.caps.maxTotalCards, 10, 250_000, sleepCycleRunner.caps.maxTotalCards),
        maxTotalSynsets: clampInt(body.caps.maxTotalSynsets, 20, 250_000, sleepCycleRunner.caps.maxTotalSynsets),
        maxTotalLinks: clampInt(body.caps.maxTotalLinks, 20, 500_000, sleepCycleRunner.caps.maxTotalLinks),
        maxActiveWhispers: clampInt(body.caps.maxActiveWhispers, 5, 500, sleepCycleRunner.caps.maxActiveWhispers),
        heapGuardMb: clampInt(body.caps.heapGuardMb, 40, MAX_SLEEP_HEAP_GUARD_MB, sleepCycleRunner.caps.heapGuardMb),
      };
    }
    if (typeof body.useLoopbackLm === 'boolean') {
      sleepCycleRunner.useLoopbackLm = body.useLoopbackLm;
    }
    if (body.loopbackUrl) {
      const ep = String(body.loopbackUrl).trim();
      if (!isLoopbackEndpoint(ep)) {
        sendJson(res, 400, { error: 'Only 127.0.0.1 / localhost endpoints are allowed for Sleep Cycle.' });
        return true;
      }
      sleepCycleRunner.endpointUrl = ep;
    }
    if (body.apiFormat === 'ollama' || body.apiFormat === 'openai-compat') {
      sleepCycleRunner.apiFormat = body.apiFormat;
    }
    if (body.model) {
      sleepCycleRunner.modelName = String(body.model).trim() || 'qwen2.5:0.5b';
    }

    if (action === 'stop') {
      stopSleepCycleRunner('Stopped by user');
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        status: getSleepCycleStatus(rawWhispers),
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
      });
      return true;
    }

    if (action === 'step') {
      const stepRes = await runSingleSleepCycleStep(observer, role);
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, stepRes.busy ? 409 : 200, {
        ...stepRes,
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
        state: buildStatePayload(observer, role),
      });
      return true;
    }

    if (action === 'start') {
      if (sleepCycleRunner.useLoopbackLm && (!sleepCycleRunner.endpointUrl || !isLoopbackEndpoint(sleepCycleRunner.endpointUrl))) {
        sendJson(res, 400, { error: 'Enable a valid 127.0.0.1 loopback LM endpoint or disable "Run on Main Whisper Queue".' });
        return true;
      }
      stopWhisperAutoRunner('Switched to Closed-Loop Sleep Cycle');
      sleepCycleRunner.stopRequested = false;
      sleepCycleRunner.running = true;
      sleepCycleRunner.runAttemptsByWhisperId.clear();
      sleepCycleRunner.stats = {
        cyclesRun: 0,
        idleCycles: 0,
        consecutiveErrors: 0,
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
        incrementalSteps: 0,
        dstarRepairsTotal: 0,
        dstarReroutedTotal: 0,
        lastIncremental: null,
        adaptiveDelayMs: sleepCycleRunner.cooldownMs,
        lastWhisperId: null,
        lastWhisperLabel: null,
        lastBatchId: null,
        startedAt: new Date().toISOString(),
        lastCycleAt: null,
        stopReason: '',
        recentLog: [],
      };
      scheduleNextSleepCycle(250);
      recordTrace(
        'Sleep Cycle',
        'started',
        `Started Closed-Loop Sleep Cycle on Main Whisper Queue (policy=${sleepCycleRunner.commitPolicy}, maxCycles=${sleepCycleRunner.maxCycles}, cooldown=${sleepCycleRunner.cooldownMs}ms, caps=${sleepCycleRunner.caps.maxTotalCards}c/${sleepCycleRunner.caps.maxTotalSynsets}s/${sleepCycleRunner.caps.maxTotalLinks}l).`,
      );
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        status: getSleepCycleStatus(rawWhispers),
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
      });
      return true;
    }

    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, 200, {
      ok: true,
      status: getSleepCycleStatus(rawWhispers),
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/cold-storage') {
    const world = rt.state.engine.store.getWorld('default');
    const q = String(url.searchParams.get('q') ?? '').trim();
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const observer = String(url.searchParams.get('observer') ?? 'creator:odin');
    const role = String(url.searchParams.get('role') ?? 'creator');
    const actingForCreator = role === 'creator';
    if (!actingForCreator) {
      sendJson(res, 200, { ok: true, count: 0, hits: [] });
      return true;
    }
    const hits = searchColdStorageCards(world, q, Number.isFinite(limit) ? limit : 50).filter((hit) => {
      const card = world.cards.get(hit.nuid);
      return Boolean(
        card &&
        filterCardForObserver(world, card, { observer, role, actingForCreator }) &&
        (actingForCreator || !isCardHeimdallBoundaryRestricted(world, card)),
      );
    });
    sendJson(res, 200, { ok: true, count: hits.length, hits });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cold-storage/revive') {
    const body = await readJsonBody(req);
    if (body.role !== undefined && String(body.role) !== 'creator') {
      sendJson(res, 403, { ok: false, error: 'Creator role required to revive cold-storage cards.' });
      return true;
    }
    const nuid = String(body.nuid ?? '').trim();
    if (!nuid) {
      sendJson(res, 400, { ok: false, error: 'Missing required "nuid" to revive from cold storage.' });
      return true;
    }
    const actor = String(body.actor ?? 'creator:odin');
    const revived = reviveColdStorageCard(rt.state.engine, {
      worldId: 'default',
      nuid,
      actor,
      ...(body.restoredStatus === 'asserted' || body.restoredStatus === 'provisional'
        ? { restoredStatus: body.restoredStatus }
        : {}),
    });
    if (revived.ok) {
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
    }
    sendJson(res, revived.ok ? 200 : 404, {
      ...revived,
      state: buildStatePayload(actor, 'creator'),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/sleep-cycle/compounding') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/sleep-cycle/compounding')) return true;
    const questions = Array.isArray(body.questions) ? body.questions : [];
    if (questions.length === 0) {
      sendJson(res, 400, { ok: false, error: 'Provide a non-empty "questions" array to measure compounding.' });
      return true;
    }
    const report = measureSleepCompounding({
      engine: rt.state.engine,
      worldId: 'default',
      lexicon: getDefaultYggdrasilLexicon(),
      questions,
      totalCycles: Number.isFinite(Number(body.totalCycles)) ? Number(body.totalCycles) : 4,
      measureEvery: Number.isFinite(Number(body.measureEvery)) ? Number(body.measureEvery) : 2,
      commitPolicy: body.commitPolicy === 'stage-review' ? 'stage-review' : 'auto-high-confidence',
      observer: String(body.observer ?? 'odin:sleep-cycle'),
      role: String(body.role ?? 'creator'),
    });
    if (body.commitPolicy !== 'stage-review') {
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
    }
    sendJson(res, 200, { ok: true, report });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/synthesis/canvas') {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const km = buildKnowledgeMapPayload({ observer, role, scope: 'unified' });
    sendJson(res, 200, {
      ok: true,
      mode: rt.state.passiveSynthesisMode ?? 'manual',
      epistemicRoles: ODIN_EPISTEMIC_ROLE_META,
      bspTiling: km.bspTiling,
      epistemicKanban: km.epistemicKanban,
      clusters: km.synthesisClusters,
      stagedTheses: km.stagedTheses,
      lmMutex: getLoopbackLmMutexStatus(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/synthesis/mode') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/synthesis/mode')) return true;
    const nextMode = body.mode === 'passive' ? 'passive' : 'manual';
    rt.state.passiveSynthesisMode = nextMode;
    let passivePass = null;
    if (nextMode === 'passive') {
      passivePass = await runInHouseCognitiveSynthesisPass({
        observer,
        role,
        commitMode: 'stage',
        useLoopbackLm: false,
        maxNew: 2,
      });
    }
    sendJson(res, 200, {
      ok: true,
      mode: rt.state.passiveSynthesisMode,
      passivePass,
      stagedTheses: Array.from(rt.state.stagedSynthesisProposals.values()),
      lmMutex: getLoopbackLmMutexStatus(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/synthesis/ingest-thought') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/synthesis/ingest-thought')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const rawText = String(body.text ?? '').trim();
    const rawTitle = String(body.title ?? '').trim();
    if (!rawText && !rawTitle) {
      sendJson(res, 400, { error: 'Thought text or title is required.' });
      return true;
    }

    const world = rt.state.engine.store.getWorld('default');
    const lexicon = getDefaultYggdrasilLexicon();
    const analysis = analyzeProseWithTextacy(rawText || rawTitle);
    const scaffold = preExtractDeterministicScaffold(rawText || rawTitle);

    // Derive clean title if not explicitly supplied
    const derivedTitle =
      rawTitle ||
      analysis.taxonomicAssertions?.[0]?.subject ||
      analysis.entities?.[0]?.name ||
      analysis.keyterms?.[0]?.term ||
      rawText
        .replace(/[@[\]#]/g, '')
        .split(/[.!?:;\n]/)[0]
        .trim()
        .split(/\s+/)
        .slice(0, 5)
        .join(' ') ||
      'Cognitive Thought';

    const cls = classifyEntitySig({
      title: derivedTitle,
      body: rawText,
      tags: Array.isArray(body.tags) ? body.tags : [],
    });
    const resolvedSig = resolveRecognizedSigil(
      body.sig && body.sig !== 'AUTO' ? body.sig : cls.sig !== 'LOR' ? cls.sig : 'CPT',
      'CPT',
    );
    const hypernymHint = analysis.taxonomicAssertions?.[0]?.hypernym ?? null;
    const meronymHints = analysis.taxonomicAssertions?.[0]?.meronyms ?? [];

    const derivedTags = lexicon.deriveSemanticTagsForSynset({
      lemma: derivedTitle,
      pos: 'NOUN',
      gloss: rawText || derivedTitle,
      sig: resolvedSig,
      hypernymId: hypernymHint,
      meronymParts: meronymHints,
      existingTags: Array.isArray(body.tags) ? body.tags : [],
    });

    const batchId = `thought-${Date.now().toString(36)}`;
    let committedConceptId = null;

    // If single-word or taxonomic definition, also register/update in Yggdrasil
    const singleLemma = derivedTitle.trim().toLowerCase().replace(/\s+/g, '_');
    if (/^[a-z][a-z0-9_-]{1,28}$/.test(singleLemma) && rawText.length >= 8) {
      const parentSynId =
        (hypernymHint && lexicon.lookupSynsetsForWord(hypernymHint, 'NOUN')[0]?.id) ||
        defaultRootSynsetForPos('NOUN');
      const cRes = lexicon.commitLexicalProposal({
        lemma: singleLemma,
        pos: 'NOUN',
        gloss: rawText,
        sig: resolvedSig,
        hypernymId: parentSynId,
        meronymParts: meronymHints,
        tags: derivedTags.tags,
        contextCueTags: derivedTags.contextCueTags,
        materializeMeronymStubs: false,
        overwrite: !isSeedSynset(lexicon.lookupSynsetsForWord(singleLemma, 'NOUN')[0]),
        actor: observer,
        rationale: 'Ingested via In-House Cognitive Canvas',
      });
      if (cRes.committedSynset) {
        committedConceptId = materializeConceptCardIntoVault(cRes.committedSynset, { actor: observer, lexicon });
      }
    }

    const existingCard =
      (committedConceptId ? world.cards.get(committedConceptId) : null) ?? findCardByRef(world, derivedTitle);
    const cardNuid = existingCard
      ? existingCard.nuid
      : allocateNextNuid(world, 'ODIN', resolvedSig, derivedTitle, 'SYD');

    const cardFields = {
      ...(existingCard?.fields ?? {}),
      ...scaffold.facts,
      ...(hypernymHint ? { cpt_hypernym: hypernymHint } : {}),
      ...(meronymHints.length > 0 ? { cpt_meronyms: meronymHints.join(', ') } : {}),
    };

    if (existingCard) {
      rt.state.engine.commands.card.update({
        actor: observer,
        batchId,
        mode: 'discovery',
        nuid: cardNuid,
        patch: {
          title: derivedTitle,
          sig: resolvedSig,
          type: resolvedSig,
          tags: Array.from(new Set([...(existingCard.tags ?? []), ...derivedTags.tags])).slice(0, 14),
          content: rawText || existingCard.content,
          fields: cardFields,
        },
        replaceFields: false,
      });
    } else {
      rt.state.engine.commands.card.create({
        actor: observer,
        batchId,
        mode: 'discovery',
        card: {
          nuid: cardNuid,
          title: derivedTitle,
          sig: resolvedSig,
          type: resolvedSig,
          templateId: getDefaultTemplateForSig(resolvedSig)?.id,
          tags: derivedTags.tags,
          content: rawText || derivedTitle,
          fields: cardFields,
        },
      });
    }

    // Materialize any explicit [[A]] >>rel>> [[B]] directional edges in the thought
    let edgesCreated = 0;
    for (const de of scaffold.directionalEdges) {
      const srcCard = findCardByRef(world, de.source) ?? world.cards.get(cardNuid);
      const tgtCard = findCardByRef(world, de.target);
      if (srcCard && tgtCard && srcCard.nuid !== tgtCard.nuid) {
        if (!hasDuplicateLink(world, srcCard.nuid, tgtCard.nuid, de.relation, de.direction, 'semantic')) {
          rt.state.engine.commands.link.create({
            actor: observer,
            batchId,
            mode: 'discovery',
            link: {
              id: makeUniqueLinkId('lnk-th'),
              sourceNuid: srcCard.nuid,
              targetNuid: tgtCard.nuid,
              relationshipType: de.relation,
              direction: de.direction,
              axis: 'semantic',
              isBidirectional: de.direction === 'bidirectional',
            },
          });
          edgesCreated += 1;
        }
      }
    }

    // Auto-link resonant existing cards discovered by reconcileCanon for this card
    const rec = reconcileCanon({
      cards: Array.from(world.cards.values()),
      links: world.links,
      lexicon,
      options: { includeKinds: ['auto_link'], maxLinksPerCard: 3 },
    });
    for (const lp of rec.proposals) {
      const lnk = lp.payload.link;
      if (!lnk || (lnk.sourceNuid !== cardNuid && lnk.targetNuid !== cardNuid)) continue;
      if (!hasDuplicateLink(world, lnk.sourceNuid, lnk.targetNuid, lnk.relationshipType, lnk.direction, lnk.axis)) {
        rt.state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-res'),
            sourceNuid: lnk.sourceNuid,
            targetNuid: lnk.targetNuid,
            relationshipType: lnk.relationshipType,
            direction: lnk.direction,
            axis: lnk.axis,
            isBidirectional: lnk.direction === 'bidirectional',
          },
        });
        edgesCreated += 1;
      }
    }

    const createdCard = world.cards.get(cardNuid);
    const roleProfile = analyzeCognitiveNodeRole({
      card: createdCard,
      lexicon,
      links: world.links,
    });

    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: Boolean(committedConceptId) });

    let passivePass = null;
    if (rt.state.passiveSynthesisMode === 'passive') {
      passivePass = await runInHouseCognitiveSynthesisPass({
        observer,
        role,
        commitMode: 'stage',
        useLoopbackLm: false,
        maxNew: 1,
      });
    }

    sendJson(res, 200, {
      ok: true,
      cardNuid,
      title: derivedTitle,
      sig: resolvedSig,
      epistemicRole: roleProfile.epistemicRole,
      roleLabel: roleProfile.roleLabel,
      muninnAnnotation: roleProfile.muninnAnnotation,
      tags: derivedTags.tags,
      edgesCreated,
      passivePass,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/synthesis/run') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/synthesis/run')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const selectedNuids = Array.isArray(body.selectedNuids)
      ? body.selectedNuids.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const clusterId = body.clusterId ? String(body.clusterId).trim() : null;
    const commitMode = body.commitMode === 'commit' ? 'commit' : 'stage';
    const useLoopbackLm = Boolean(body.useLoopbackLm);

    const synthRes = await runInHouseCognitiveSynthesisPass({
      observer,
      role,
      selectedNuids,
      clusterId,
      commitMode,
      useLoopbackLm,
      endpointUrl: body.loopbackUrl ? String(body.loopbackUrl).trim() : sleepCycleRunner.endpointUrl,
      apiFormat: body.apiFormat || sleepCycleRunner.apiFormat,
      modelName: body.model || sleepCycleRunner.modelName,
      maxNew: clampInt(body.maxNew, 1, 6, selectedNuids.length >= 2 ? 1 : 2),
    });

    sendJson(res, 200, {
      ...synthRes,
      stagedTheses: Array.from(rt.state.stagedSynthesisProposals.values()),
      lmMutex: getLoopbackLmMutexStatus(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/synthesis/promote') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/synthesis/promote')) return true;
    const proposalId = String(body.proposalId ?? body.clusterId ?? '').trim();
    const action = body.action === 'dismiss' ? 'dismiss' : 'promote';

    if (!proposalId) {
      sendJson(res, 400, { error: 'proposalId is required.' });
      return true;
    }
    if (action === 'dismiss') {
      rt.state.stagedSynthesisProposals.delete(proposalId);
      sendJson(res, 200, {
        ok: true,
        dismissedId: proposalId,
        stagedTheses: Array.from(rt.state.stagedSynthesisProposals.values()),
        state: buildStatePayload(observer, role),
      });
      return true;
    }

    const prom = promoteStagedSynthesisById(proposalId, { observer });
    if (!prom.ok) {
      sendJson(res, 400, { error: prom.error || 'Could not promote synthesis proposal.' });
      return true;
    }
    sendJson(res, 200, {
      ...prom,
      stagedTheses: Array.from(rt.state.stagedSynthesisProposals.values()),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/ymir/state') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/ymir/state')) return true;
    const calSnap = rt.state.ymirCalibrationTally.getSnapshot();
    const calDrive = rt.state.ymirCalibrationTally.computeCalibrationGapDrive();
    sendJson(res, 200, {
      ok: true,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
      overlay: rt.state.ymirOrgan.getVersionedOverlay(),
      queueCount: rt.state.ymirQueue.length,
      lessonCount: rt.state.ymirOrgan.getLessonDiary().length,
      appliedDirectives: rt.state.ymirAppliedDirectives,
      effectiveDirectives: getEffectiveYmirDirectives(),
      calibration: {
        ...calSnap,
        gapDriveMilli: calDrive.intensityMilli,
        traceReason: calDrive.traceReason,
        overconfidentTier: calDrive.overconfidentTier,
      },
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ymir/mode') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ymir/mode')) return true;
    const nextMode = body.mode === 'auto' ? 'auto' : 'propose_only';
    rt.state.ymirOrgan.setMode(nextMode);
    sendJson(res, 200, {
      ok: true,
      mode: rt.state.ymirOrgan.mode,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/ymir/queue') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/ymir/queue')) return true;
    const mainWhisperYmirItems = getActiveParsedWhispers().filter(
      (w) => w.kind === 'ymir_proposal' || w.source === 'ymir',
    );
    sendJson(res, 200, {
      ok: true,
      mode: rt.state.ymirOrgan.mode,
      ymirQueue: rt.state.ymirQueue,
      mainWhisperYmirItems,
      overlay: rt.state.ymirOrgan.getVersionedOverlay(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/ymir/thoughts') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/ymir/thoughts')) return true;
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') ?? 100) || 100));
    sendJson(res, 200, {
      ok: true,
      mood: rt.state.ymirOrgan.mood,
      mode: rt.state.ymirOrgan.mode,
      thoughtLog: rt.state.ymirOrgan.getThoughtLog(limit),
      lessonDiary: rt.state.ymirOrgan.getLessonDiary(),
      replayHash: rt.state.ymirOrgan.computeReplayHash(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ymir/propose') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ymir/propose')) return true;
    if (body.resetBudget) rt.state.ymirOrgan.resetSleepBudget();
    const draftLoreScript = String(
      body.draftLoreScript ??
      '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n$ConfidenceCap = [780]\n',
    );
    const wantId = String(body.wantId ?? 'calibration_gap').trim() || 'calibration_gap';
    const traceRef = String(body.traceRef ?? 'ymir:manual_propose').trim() || 'ymir:manual_propose';
    const shareMilli = Number.isFinite(Number(body.attentionShareMilli))
      ? Math.min(300, Math.max(0, Math.trunc(Number(body.attentionShareMilli))))
      : 300;
    const proposalId = String(body.proposalId ?? `ymir-prop-${rt.state.ymirOrgan.tick + 1}-${Date.now().toString(36)}`);
    const verdict = runYmirDraftInSandbox(rt.state.engine, draftLoreScript, {
      worldId: 'default',
      seed: Number(body.seed ?? rt.state.ymirOrgan.seed),
    });
    const rec = rt.state.ymirOrgan.recordDraftEvaluation({
      proposalId,
      wantId,
      traceRef,
      attentionShareMilli: shareMilli,
      draftLoreScript,
      sandboxId: verdict.sandboxId,
      hardVerifier: String(body.hardVerifier ?? 'sealed_key'),
      kitScores: verdict.kitScores,
      promisePassed: verdict.promisePassed,
      secrecyPassed: verdict.secrecyPassed,
      deterministic: verdict.deterministic,
      improvedOverBaseline: verdict.improvedOverBaseline,
      failureReason: verdict.passed ? undefined : verdict.reason,
      targetNuid: body.targetNuid ? String(body.targetNuid) : undefined,
    });
    if (rec.accepted && rec.dualQueue) {
      publishYmirDualQueueRecords(rec.dualQueue);
    }
    sendJson(res, rec.accepted ? 200 : 422, {
      ok: rec.accepted,
      verdict,
      overlayEntry: rec.overlayEntry ?? null,
      lesson: rec.lesson ?? null,
      dualQueue: rec.dualQueue ?? null,
      thought: rec.thought,
      reasons: rec.reasons,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ymir/tick') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ymir/tick')) return true;
    if (body.resetBudget) rt.state.ymirOrgan.resetSleepBudget();
    const { step: stepRes, proposalOutcome } = runYmirOrganCycleStep({
      drives: body.drives,
      traces: body.traces,
      proposalResolved: body.proposalResolved,
      autoDraft: body.autoDraft,
      draftLoreScript: body.draftLoreScript,
    });

    sendJson(res, 200, {
      ok: true,
      step: stepRes,
      proposalOutcome,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ymir/approve') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ymir/approve')) return true;
    const version = Number(body.version);
    const entry = rt.state.ymirOrgan.approveOverlayVersion(version);
    if (!entry) {
      sendJson(res, 404, { error: `Ymir overlay version ${version} not found or already dismissed.` });
      return true;
    }
    const appliedDirectives = extractYmirOverlayDirectives(entry);
    const prevIdx = rt.state.ymirAppliedDirectives.findIndex((d) => d.version === appliedDirectives.version);
    if (prevIdx >= 0) rt.state.ymirAppliedDirectives[prevIdx] = appliedDirectives;
    else rt.state.ymirAppliedDirectives.push(appliedDirectives);
    const dual = buildYmirDualQueueRecords(entry, rt.state.ymirOrgan.getThoughtLog().length);
    publishYmirDualQueueRecords(dual);
    persistPersonalVault();
    sendJson(res, 200, {
      ok: true,
      entry,
      appliedDirectives,
      dualQueue: dual,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ymir/dismiss') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ymir/dismiss')) return true;
    const version = Number(body.version);
    const reason = String(body.reason ?? 'Dismissed by reviewer');
    const entry = rt.state.ymirOrgan.dismissOverlayVersion(version, reason);
    if (!entry) {
      sendJson(res, 404, { error: `Ymir overlay version ${version} not found.` });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const w = world.whispers.get(entry.mainWhisperId);
    if (w) w.dismissed = true;
    const qIdx = rt.state.ymirQueue.findIndex((q) => q.overlayVersion === entry.version);
    if (qIdx >= 0) rt.state.ymirQueue[qIdx] = { ...rt.state.ymirQueue[qIdx], approvalState: 'dismissed' };
    sendJson(res, 200, {
      ok: true,
      entry,
      snapshot: rt.state.ymirOrgan.getStateSnapshot(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/cortex/state') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/cortex/state')) return true;
    const wsPaths = getActiveWorkspacePaths();
    const auditDiskLines = wsPaths.cortexAuditPath ? countNonEmptyLinesFast(wsPaths.cortexAuditPath) : 0;
    sendJson(res, 200, {
      ok: true,
      telemetry: rt.state.situationalCortex.getTelemetry(),
      snapshot: rt.state.situationalCortex.exportSnapshot(),
      auditDiskLines,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cortex/decide') {
    const body = await readJsonBody(req);
    const role = typeof body.role === 'string' ? body.role : 'creator';
    const isCreator = role === 'creator';
    const world = rt.state.engine.store.getWorld('default');
    ensureFactBeliefStore();
    const decision = runRealGraphGarDecision(world, rt.state.situationalCortex, {
      predictionId: typeof body.predictionId === 'string' ? body.predictionId : undefined,
      seeds: Array.isArray(body.seeds) ? body.seeds.map(String) : [],
      clues: body.clues && typeof body.clues === 'object' ? body.clues : undefined,
      observer: typeof body.observer === 'string' ? body.observer : 'creator:odin',
      role,
      outcomeNuids: Array.isArray(body.outcomeNuids) ? body.outcomeNuids.map(String) : undefined,
      outcomeKeys: Array.isArray(body.outcomeKeys) ? body.outcomeKeys.map(String) : undefined,
      lexicon: getDefaultYggdrasilLexicon(),
      beliefLedger: rt.state.beliefLedger ?? undefined,
      predictionLedger: rt.state.extrapolationLedger ?? undefined,
      temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : undefined,
    });
    if (isCreator && decision.pendingWhisperAsk && body.stageWhisper !== false) {
      const ask = decision.pendingWhisperAsk;
      world.whispers.set(ask.id, {
        id: ask.id,
        targetNuid: ROOT_ANCHOR_NUID,
        message: ask.message,
        actor: 'gar:huginn',
        tick: world.tick,
        dismissed: false,
      });
    }
    const wsPaths = getActiveWorkspacePaths();
    if (isCreator) {
      const pendingEvents = rt.state.situationalCortex.drainPendingAuditEvents();
      if (wsPaths.cortexAuditPath && pendingEvents.length > 0) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, pendingEvents);
      }
      if (wsPaths.cortexPath) {
        saveSituationalCortexSnapshot(wsPaths.cortexPath, rt.state.situationalCortex.exportSnapshot());
      }
    }
    sendJson(res, 200, {
      ok: true,
      decision,
      telemetry: rt.state.situationalCortex.getTelemetry(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cortex/verify') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cortex/verify')) return true;
    const world = rt.state.engine.store.getWorld('default');
    if (typeof body.freeze === 'boolean') {
      setLearningFrozen(body.freeze);
    }
    if (Array.isArray(body.cofirings)) {
      for (const cf of body.cofirings) {
        if (cf && typeof cf.conceptA === 'string' && typeof cf.conceptB === 'string') {
          rt.state.situationalCortex.recordCoFiring(
            cf.conceptA,
            cf.conceptB,
            Boolean(cf.seeded),
            Number.isFinite(Number(cf.ticks)) ? Number(cf.ticks) : 1,
          );
        }
      }
    }
    const reveals = Array.isArray(body.reveals) ? body.reveals : [];
    if (rt.state.extrapolationLedger && reveals.length > 0) {
      const garRecheck = [];
      const openGar = rt.state.extrapolationLedger.listOpen().filter((p) => p.kind === 'gar_choice');
      for (const rev of reveals) {
        if (!rev || typeof rev.actualOutcomeKey !== 'string') continue;
        const targetId = rev.predictionId ? `pred:gar:${String(rev.predictionId).trim()}` : '';
        const matched = openGar.find((p) => (targetId && p.id === targetId) || (rev.seed && p.subject === String(rev.seed).trim().toLowerCase()));
        if (matched) {
          garRecheck.push({
            subject: matched.subject,
            predicate: matched.expectedPredicate,
            object: rev.actualOutcomeKey,
            negated: false,
            kind: 'gar_choice',
          });
        }
      }
      if (garRecheck.length > 0) {
        rt.state.extrapolationLedger.recheckPredictionsAgainstTriples(garRecheck, world.tick);
      }
    }
    const summary = rt.state.situationalCortex.consolidateSleep(reveals, {
      dryRun: Boolean(body.dryRun),
      day: Number.isFinite(Number(body.day)) ? Number(body.day) : world.tick,
      lexicon: getDefaultYggdrasilLexicon(),
    });
    const wsPaths = getActiveWorkspacePaths();
    const pendingEvents = rt.state.situationalCortex.drainPendingAuditEvents();
    if (wsPaths.cortexAuditPath && pendingEvents.length > 0) {
      appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, pendingEvents);
    }
    if (wsPaths.cortexPath && !body.dryRun) {
      saveSituationalCortexSnapshot(wsPaths.cortexPath, rt.state.situationalCortex.exportSnapshot());
    }
    sendJson(res, 200, {
      ok: true,
      summary,
      telemetry: rt.state.situationalCortex.getTelemetry(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/cortex/audit') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/cortex/audit')) return true;
    const wsPaths = getActiveWorkspacePaths();
    const auditDiskLines = wsPaths.cortexAuditPath ? countNonEmptyLinesFast(wsPaths.cortexAuditPath) : 0;
    sendJson(res, 200, {
      ok: true,
      ringEvents: rt.state.situationalCortex.getRecentAuditEvents(),
      auditDiskLines,
      stateHash: rt.state.situationalCortex.stateHash(),
    });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/notes-drawer') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/notes-drawer')) return true;
    const gapScan = getRawUnknownGapScan({ maxUnknowns: 24, includePromoted: false });
    const rawWhispers = getActiveParsedWhispers();
    const studying = (gapScan.unknowns ?? []).slice(0, 12).map((u) => ({
      nuid: u.nuid ?? '',
      label: u.label ?? u.nuid ?? 'unknown',
      reason: u.reason ?? 'open gap',
      provisional: true,
    }));
    const wantToCheck = [
      ...rawWhispers
        .filter((w) => w.status === 'pending' || w.status === 'staged')
        .slice(0, 8)
        .map((w) => ({
          id: w.id,
          title: w.title ?? w.targetTitle ?? w.id,
          kind: w.kind ?? 'whisper',
          provisional: true,
        })),
      ...(rt.state.quarantinedResearch ?? []).slice(-8).map((q) => ({
        id: q.sourceId,
        title: `${q.title} [${q.independentFamilyId}]`,
        kind: 'quarantine',
        provisional: true,
      })),
    ];
    const proposedRules = [...rt.state.stagedSynthesisProposals.values()]
      .slice(0, 12)
      .map((p) => ({
        proposalId: p.proposalId ?? p.clusterId ?? '',
        title: p.title ?? p.proposalId ?? 'Staged synthesis',
        status: p.status ?? 'staged',
        provisional: true,
      }));
    sendJson(res, 200, {
      ok: true,
      totalCount: studying.length + wantToCheck.length + proposedRules.length,
      onlineResearchEnabled: Boolean(rt.onlineResearchEnabled),
      studying,
      wantToCheck,
      proposedRules,
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/research/online-switch') {
    const body = await readJsonBody(req);
    const role = String(body?.role ?? 'creator');
    if (role !== 'creator') {
      sendJson(res, 403, {
        ok: false,
        error: 'Creator role required to change online research access.',
      });
      return true;
    }
    const wantEnabled = Boolean(body?.enabled);
    if (wantEnabled && body?.confirmed !== true) {
      sendJson(res, 400, {
        ok: false,
        requiresConfirmation: true,
        onlineResearchEnabled: Boolean(rt.onlineResearchEnabled),
        error: 'Explicit confirmation (confirmed: true) required to enable Online research access.',
      });
      return true;
    }
    rt.onlineResearchEnabled = wantEnabled;
    sendJson(res, 200, {
      ok: true,
      onlineResearchEnabled: rt.onlineResearchEnabled,
    });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/colander/status') {
    const pager = getOrCreateColanderPager();
    const liveStatus = pager.getStatus(rt.state.engine);
    rt.colanderStats = liveStatus;
    sendJson(res, 200, {
      ok: true,
      ...liveStatus,
      maxHotCardsCap: rt.colanderMaxHotCards ?? 0,
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/colander/evict') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/colander/evict')) return true;
    const maxHot = Math.max(1, Math.trunc(Number(body?.maxHotCards ?? 128)));
    if (body?.autoCap === true) rt.colanderMaxHotCards = maxHot;
    const ev = evictVaultToColander(maxHot);
    sendJson(res, 200, { ok: true, ...ev, status: rt.colanderStats });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/colander/page-in') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/colander/page-in')) return true;
    const paged = pageInVaultFromColander(body?.query ?? body?.nuids ?? '', {
      includeOneHopNeighbors: body?.includeOneHopNeighbors !== false,
      maxRestore: Number(body?.maxRestore ?? 16),
    });
    sendJson(res, 200, { ok: true, ...paged, status: rt.colanderStats });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/trivet/investigate') {
    const body = await readJsonBody(req);
    const worldId = String(body?.worldId ?? 'api-trivet');
    const seed = String(body?.seed ?? 'trivet-api-1');
    const question = String(body?.question ?? 'Who caused Substation Relay Tampering?');
    const opener = body?.opener ?? 'nextBestClue';
    const fixture = buildSeededTrivetMysteryWorld(worldId, seed, { rewireEdges: Boolean(body?.rewireEdges) });
    const result = runTrivetInvestigation(fixture, question, {
      opener,
      maxLooks: Number(body?.maxLooks ?? 5),
      observer: String(body?.observer ?? 'agent:ops-gamma'),
      role: body?.role ?? 'npc-agent',
    });
    sendJson(res, 200, { ok: true, result });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/huginn/next-best-clue') {
    const body = await readJsonBody(req);
    const pickRes = nextBestClue({
      ...(Array.isArray(body?.candidates) ? { candidates: body.candidates } : {}),
      ...(Array.isArray(body?.survivingSolutions) ? { survivingSolutions: body.survivingSolutions } : {}),
      probes: Array.isArray(body?.probes) ? body.probes : [],
    });
    sendJson(res, 200, { ok: true, result: pickRes });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/cognition/forgetting-audit') {
    const report = runEightSleepForgettingCheck();
    sendJson(res, 200, { ok: true, report });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/strainer/audit') {
    const body = await readJsonBody(req);
    const iterations = Math.max(1, Math.min(200, Math.trunc(Number(body?.iterations ?? 25))));
    const fuzz = runStrainerFuzzAudit({ iterations });
    const wedge = runHostileWedgeCanonTest();
    sendJson(res, 200, { ok: true, fuzz, wedge });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/refinery/export-v2') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body?.episodes)) {
      sendJson(res, 400, { ok: false, error: 'Invalid request: "episodes" must be an array.' });
      return true;
    }
    const episodes = body.episodes;
    const exported = exportRefineryV2Dataset(episodes);
    const allRows = [...exported.trainRows, ...exported.devRows];
    const census = runRefinerySieveCensus(allRows, Number(body?.holdoutCount ?? 50));
    sendJson(res, 200, {
      ok: true,
      datasetHash: exported.datasetHash,
      holdoutManifestHash: exported.holdoutManifestHash,
      skippedHoldoutCount: exported.skippedHoldoutCount,
      leakedRealIdCount: exported.leakedRealIdCount,
      census,
      trainCount: exported.trainRows.length,
      devCount: exported.devRows.length,
    });
    return true;
  }

  // LoreEngine-ported flashpoint trigger: infuse RSP trace(s), step kinetic medium, inject modulation, and flag audit/tension flashpoints.
  if (req.method === 'POST' && url.pathname === '/api/huginn/infuse') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/huginn/infuse')) return true;
    if (!rt.state.rspEngine) {
      rt.state.rspEngine = new MetacognitiveRspEngine();
    }
    if (!rt.state.rspMediumState) {
      rt.state.rspMediumState = {
        activeBuffer: [],
        coreReservoir: [],
        equilibriumStress: 0,
        heatSinkPpm: 0,
      };
    }

    const incomingTraces = Array.isArray(body?.traces) && body.traces.length > 0
      ? body.traces
      : (typeof body?.tag === 'string' && body.tag.trim()
        ? [{ tag: body.tag.trim(), ppm: Number(body?.ppm ?? 250_000) }]
        : []);

    if (incomingTraces.length === 0) {
      sendJson(res, 400, { ok: false, error: 'Provide either { tag, ppm } or non-empty { traces: [...] }.' });
      return true;
    }

    const infused = [];
    for (const tr of incomingTraces) {
      const rawTag = String(tr?.tag ?? '').trim();
      const rawPpm = Math.max(0, Math.min(1_000_000, Math.trunc(Number(tr?.ppm ?? 0))));
      if (!rawTag || rawPpm <= 0) continue;
      const normTag = rawTag.startsWith('#') ? rawTag : `#${rawTag}`;
      rt.state.rspEngine.stimulate(normTag, rawPpm);

      const existing = rt.state.rspMediumState.activeBuffer.find(
        (t) => t.tag.toLowerCase() === normTag.toLowerCase(),
      );
      if (existing) {
        existing.ppm = Math.min(1_000_000, existing.ppm + rawPpm);
      } else {
        rt.state.rspMediumState.activeBuffer.push({
          elementId: normTag.slice(1).toLowerCase(),
          tag: normTag,
          ppm: rawPpm,
          volatility: Math.max(0, Math.min(1, Number(tr?.volatility ?? 0.08))),
          binding: Math.max(0, Math.min(1, Number(tr?.binding ?? 0.78))),
          valence: Math.trunc(Number(tr?.valence ?? 2)),
          polarity: tr?.polarity === '-' || tr?.polarity === '0' || tr?.polarity === '+/-' ? tr.polarity : '+',
          activationEnergy: Math.max(0, Math.min(1, Number(tr?.activationEnergy ?? 0.4))),
        });
      }
      infused.push({ tag: normTag, ppm: rawPpm });
    }

    const ticks = Math.max(1, Math.min(20, Math.trunc(Number(body?.ticks ?? 1))));
    const enableChemistry = body?.enableChemistry !== false;
    rt.state.rspEngine.step(ticks);
    const modulation = rt.state.rspEngine.computeModulation();
    const mediumStep = stepRspMedium(rt.state.rspMediumState, ticks, { enableChemistry });
    rt.state.rspMediumState = {
      activeBuffer: mediumStep.updatedBuffer,
      coreReservoir: mediumStep.coreReservoir,
      equilibriumStress: mediumStep.kinetics.equilibriumStress,
      heatSinkPpm: mediumStep.heatSinkPpm,
    };

    const arena = new FactArena({ symbols: new CognitiveSymbolTable() });
    const entityNuid = typeof body?.entityNuid === 'string' && body.entityNuid.trim()
      ? body.entityNuid.trim()
      : ROOT_ANCHOR_NUID;
    const eid = arena.symbols.internEntity(entityNuid);
    injectModulationIntoArena(arena, eid, modulation);

    if (rt.state.heartbeat) {
      rt.state.heartbeat.lastRspStressMilli = modulation.equilibriumStressMilli;
    }

    const flashpointTriggered = Boolean(
      modulation.shouldTriggerVerificationAudit || modulation.directorTensionMilli >= 700,
    );
    if (flashpointTriggered) {
      recordTrace(
        'Huginn',
        rt.state.stage,
        `RSP flashpoint triggered on ${entityNuid}: dominant=${modulation.dominantTag}, tensionMilli=${modulation.directorTensionMilli}, audit=${modulation.shouldTriggerVerificationAudit}.`,
      );
    }

    sendJson(res, 200, {
      ok: true,
      entityNuid,
      infused,
      ticks,
      flashpointTriggered,
      shouldTriggerVerificationAudit: modulation.shouldTriggerVerificationAudit,
      directorTensionMilli: modulation.directorTensionMilli,
      modulation,
      mediumStep: {
        ticksElapsed: mediumStep.ticksElapsed,
        heatSinkPpm: mediumStep.heatSinkPpm,
        equilibriumStress: mediumStep.kinetics.equilibriumStress,
        dominantTag: mediumStep.kinetics.activeDominantDrive.tag,
        firedReactions: mediumStep.firedReactions ?? [],
      },
      activeTraces: modulation.activeTraces,
    });
    return true;
  }

  return false;
}
