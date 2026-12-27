// @target: /apps/observatory/server/sleepAndSynthesis.mjs | @lang: javascript
// @intent: Single-step Sleep Cycle orchestration, telemetry diagnostics, scheduler, and in-house cognitive synthesis.
import fs from 'node:fs';
import {
  EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT,
  WORKING_BUFFER_MAX_ENTRIES,
  appendToWorkingBuffer,
  buildRuneDescentBatchFromLedger,
  computeAdaptiveSleepSchedule,
  createSleepDStarRouteCache,
  discoverSynthesizableClusters,
  evaluateDatabaseCapStatus,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  isLexicalConceptCard,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  isSeedSynset,
  isSystemProtectedCard,
  normalizeLexicalPos,
  EchoStateReservoir,
  applyDataJitsuShield,
  createDualControlState,
  createPantheonOrganFireCounts,
  resolvePantheonOrganToggles,
  runCoreSleepCycleStep,
  runRuneDescentSleepStep,
  tickEpisodicMemoryDecay,
} from '../../../packages/core/dist/index.js';
import {
  getLoopbackLmMutexStatus,
  hasCorruptedOrForeignScript,
  isLoopbackEndpoint,
  stripBpeGlitchPrefixes,
  synthesizeCognitiveThesisFromCluster,
} from '../../../packages/linguistics/dist/index.js';
import { verifySynthesisCandidateInYmirSandbox } from '../../../packages/swarm/dist/index.js';
import { yieldEventLoop } from '../jobRunner.mjs';
import {
  listTaskCards,
  stepTask,
} from '../taskRunner.mjs';
import {
  applyReconciliationBatch,
  runCanonReconciliationScan,
  runScopedCanonCheckForWhisper,
  verifyReparentProposalWithLm,
} from './canonReconcile.mjs';
import { buildTaskRunnerCtx } from './nornAndHeartbeat.mjs';
import {
  SLEEP_CYCLE_DEFAULTS,
  appendRefineryRecord,
  appendSleepTelemetryEvent,
  callRawLoopbackLm,
  errorStore,
  finishActiveJob,
  getActiveWorkspacePaths,
  getDefaultLoopbackConfig,
  jobs,
  recordTrace,
  rt,
  sleepCycleRunner,
  sleepTelemetryEvents,
  startActiveJob,
  stopSleepCycleRunner,
  updateActiveJob,
  whisperRunner,
} from './runtimeState.mjs';
import {
  allocateNextNuid,
  buildCompactFrontierIndex,
  countUndoneChanges,
  currentDbUsage,
  ensureBeliefLedger,
  ensureFactBeliefStore,
  escapeWhisperAttr,
  findCardByRef,
  getActiveParsedWhispers,
  getWorkspaceOdrerirBlobStore,
  getWorldActionRegistry,
  hasDuplicateLink,
  makeUniqueLinkId,
  resolveRecognizedSigil,
  runConceptPassSafe,
  slugifyToken,
  spillColdCardBodies,
  syncSessionCoreDeltas,
  syncWorldAndPersist,
} from './vaultSession.mjs';
import {
  approveStagedWhisperById,
  resolveSingleWhisperWithLm,
  validateWhisperWithProprioception,
} from './whisperResolution.mjs';
import {
  buildGroupedWhisperQueue,
  harvestMissingSigFieldWhispers,
  harvestSeededGlossClosureWhispers,
  harvestSynsetEnrichmentWhispers,
  harvestUnlinkedMentionWhispers,
  isIgnoredSleepSigField,
  runYmirOrganCycleStep,
} from './whispersAndInward.mjs';
export function appendWorkingEpisodicBufferEntry(entry, opts = {}) {
  const cur = Array.isArray(sleepCycleRunner.workingEpisodicBuffer)
    ? sleepCycleRunner.workingEpisodicBuffer
    : [];
  const organToggles = resolvePantheonOrganToggles(process.env);
  let effectiveText = String(entry?.text ?? '');
  let synReport = null;
  if (organToggles.syn && !opts.synAlreadyApplied && effectiveText.length > 0) {
    const shield = applyDataJitsuShield(effectiveText);
    effectiveText = shield.sanitizedText;
    synReport = shield.report;
    if (rt.state) {
      rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
      rt.state.organFireCounts.syn += 1;
    }
  }
  sleepCycleRunner.workingBufferSeq = (sleepCycleRunner.workingBufferSeq ?? 0) + 1;
  const entryId =
    typeof entry?.entryId === 'string' && entry.entryId.trim()
      ? entry.entryId.trim()
      : `wb-${String(sleepCycleRunner.workingBufferSeq).padStart(6, '0')}`;
  const rawSignals = entry?.salienceSignals && typeof entry.salienceSignals === 'object'
    ? entry.salienceSignals
    : {};
  // PB-2: Strip caller-supplied scoreMilli/triaged and normalize salience signal flags to 0 | 1.
  const salienceSignals = {
    newEntity: rawSignals.newEntity ? 1 : 0,
    explicitFact: rawSignals.explicitFact ? 1 : 0,
    correction: rawSignals.correction ? 1 : 0,
    decision: rawSignals.decision ? 1 : 0,
    repeat: rawSignals.repeat ? 1 : 0,
  };
  const next = appendToWorkingBuffer(
    cur,
    {
      entryId,
      sourceKind: entry?.sourceKind ?? 'chat',
      sourceId: String(entry?.sourceId ?? rt.activeWorkspaceId ?? 'default'),
      text: effectiveText,
      salienceSignals,
      scoreMilli: 0,
      ageTicks: Number(entry?.ageTicks ?? 0),
      triaged: false,
      ...(entry?.sourceFamilyId ? { sourceFamilyId: String(entry.sourceFamilyId) } : {}),
    },
    WORKING_BUFFER_MAX_ENTRIES,
  );
  sleepCycleRunner.workingEpisodicBuffer = next;
  return next;
}

export function computeSleepDisplayState({ capStatus, appliedCount = 0, stagedCount = 0, lmStatus = 'idle', queuedWhispers = 0, deferredWhispers = 0 }) {
  if (capStatus?.heapExceeded || (capStatus?.anyGrowthCapHit && appliedCount === 0 && stagedCount === 0)) {
    return { displayState: 'capped', displayReason: capStatus.reasons?.[0] || 'Database cap reached' };
  }
  if (appliedCount > 0) {
    return { displayState: `applied ${appliedCount}`, displayReason: `Applied ${appliedCount} update(s)` };
  }
  if (stagedCount > 0) {
    return { displayState: `staged ${stagedCount}`, displayReason: `Staged ${stagedCount} proposal(s) for review` };
  }
  if (lmStatus === 'waiting_on_model' && (queuedWhispers > 0 || deferredWhispers > 0)) {
    return { displayState: 'waiting_on_model', displayReason: 'Core jobs finished; waiting on local model for whisper queue' };
  }
  return { displayState: 'idle', displayReason: 'Idle — no new consolidation work' };
}

export function getSleepCycleStatus(rawWhispers = null) {
  const world = rt.state.engine.store.getWorld('default');
  const dbUsage = currentDbUsage(world);
  const capStatus = evaluateDatabaseCapStatus(dbUsage, sleepCycleRunner.caps);
  const lmMutex = getLoopbackLmMutexStatus();
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const tasks = listTaskCards(world);
  const activeTask = tasks.find((t) => t.status === 'running') ?? tasks.find((t) => t.status === 'planned') ?? null;
  const activeTaskSummary = activeTask
    ? {
      nuid: activeTask.nuid,
      title: activeTask.title,
      status: activeTask.status,
      stepIndex: activeTask.stepIndex,
      totalSteps: activeTask.steps?.length ?? 0,
      currentStep: activeTask.currentStep,
      slicesRun: activeTask.slicesRun,
      findingsCount: activeTask.findings?.length ?? 0,
      topConfidenceMilli: activeTask.findings?.[0]?.confidenceMilli ?? 0,
      stagedLowConfCount: activeTask.stagedLowConf?.length ?? 0,
    }
    : null;
  const adaptiveSchedule = computeAdaptiveSleepSchedule({
    world,
    activeWhispersCount: qInfo.queuedCount,
    idleCycles: sleepCycleRunner.stats.idleCycles,
    consecutiveErrors: sleepCycleRunner.stats.consecutiveErrors,
    usage: dbUsage,
    config: {
      minCooldownMs: SLEEP_CYCLE_DEFAULTS.minCooldownMs,
      maxCooldownMs: SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
      baseCooldownMs: sleepCycleRunner.cooldownMs,
      maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
      highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
      caps: sleepCycleRunner.caps,
    },
  });
  return {
    running: sleepCycleRunner.running,
    inFlight: sleepCycleRunner.inFlight || lmMutex.inFlight,
    commitPolicy: sleepCycleRunner.commitPolicy,
    cooldownMs: sleepCycleRunner.cooldownMs,
    maxCycles: sleepCycleRunner.maxCycles,
    maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
    highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
    useLoopbackLm: sleepCycleRunner.useLoopbackLm,
    modelName: sleepCycleRunner.modelName,
    passiveSynthesisMode: rt.state.passiveSynthesisMode ?? 'manual',
    lmMutex,
    adaptiveSchedule,
    activeTaskSummary,
    whisperQueue: {
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
      nextWhisper: qInfo.mainQueuePreview[0] ?? null,
      mainQueuePreview: qInfo.mainQueuePreview.slice(0, 6),
      enabledGroups: [...whisperRunner.enabledGroups],
      groupOrder: [...whisperRunner.groupOrder],
      kindFilter: whisperRunner.kindFilter,
    },
    caps: { ...sleepCycleRunner.caps },
    dbUsage,
    capStatus,
    frontierSummary: buildCompactFrontierIndex(world),
    blobStore: getWorkspaceOdrerirBlobStore().getStats(),
    lmStatus: sleepCycleRunner.lmStatus,
    stepAction: sleepCycleRunner.lastStepSummary.stepAction,
    displayState: capStatus.heapExceeded ? 'capped' : sleepCycleRunner.lastStepSummary.displayState,
    displayReason: capStatus.heapExceeded ? (capStatus.reasons?.[0] || 'Heap guard reached') : sleepCycleRunner.lastStepSummary.displayReason,
    workingBufferCount: Array.isArray(sleepCycleRunner.workingEpisodicBuffer)
      ? sleepCycleRunner.workingEpisodicBuffer.length
      : 0,
    workingBufferMax: WORKING_BUFFER_MAX_ENTRIES,
    stats: {
      ...sleepCycleRunner.stats,
      recentLog: sleepCycleRunner.stats.recentLog.slice(0, 15),
    },
  };
}

export function pushSleepLog(entry) {
  sleepCycleRunner.stats.recentLog.unshift({
    at: new Date().toISOString(),
    ...entry,
  });
  if (sleepCycleRunner.stats.recentLog.length > 25) sleepCycleRunner.stats.recentLog.length = 25;
}

export async function runSingleSleepCycleStep(observer = 'odin:sleep-cycle', role = 'creator', options = {}) {
  const effectiveCommitPolicy =
    options?.commitPolicyOverride === 'stage-review' ||
    options?.commitPolicyOverride === 'auto-high-confidence' ||
    options?.commitPolicyOverride === 'apply-approved'
      ? options.commitPolicyOverride
      : sleepCycleRunner.commitPolicy;
  if (sleepCycleRunner.inFlight || whisperRunner.inFlight) {
    return { ok: false, busy: true, status: getSleepCycleStatus(), error: 'A background cycle or LM request is already in flight.' };
  }
  const currentJob = jobs.getActiveJob();
  if (currentJob && currentJob.kind !== 'sleep') {
    return { ok: false, busy: true, status: getSleepCycleStatus(), error: `Waiting: a ${currentJob.kind} job is running.` };
  }
  const sleepJob = currentJob ? null : startActiveJob('sleep', 'sleep_hygiene', {
    message: `Sleep cycle ${sleepCycleRunner.stats.cyclesRun + 1}`,
  });
  let sleepStopped = false;
  const sleepCheckpoint = async (phase) => {
    updateActiveJob(sleepJob, { phase });
    await yieldEventLoop();
    if (sleepJob?.stopRequested) sleepStopped = true;
    return sleepStopped;
  };
  const stoppedStepResult = () => ({
    ok: false,
    stopped: true,
    status: getSleepCycleStatus(),
    error: 'Sleep step stopped by user between stages.',
  });
  sleepCycleRunner.inFlight = true;
  const stepStartMs = Date.now();
  sleepCycleRunner.stats.lastCycleAt = new Date().toISOString();
  try {
    const world = rt.state.engine.store.getWorld('default');
    const preCap = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    if (preCap.heapExceeded) {
      const msg = preCap.reasons[0] || 'Heap guard reached.';
      stopSleepCycleRunner(msg);
      sleepCycleRunner.lastStepSummary = { stepAction: 'idle', displayState: 'capped', displayReason: msg, appliedCount: 0, stagedCount: 0 };
      pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'paused_heap', detail: msg });
      return {
        ok: false,
        heapGuard: true,
        stepAction: 'idle',
        progressed: false,
        appliedCount: 0,
        stagedCount: 0,
        lmStatus: sleepCycleRunner.lmStatus,
        displayState: 'capped',
        displayReason: msg,
        status: getSleepCycleStatus(),
        error: msg,
      };
    }

    const cycleNum = sleepCycleRunner.stats.cyclesRun + 1;
    let cycleActions = 0;
    let stagedThisStep = 0;
    let lmTransportFailed = false;
    let lmOnlineSeen = false;
    let promotedWhisper = null;
    let dequeuedWhisper = null;

    // Stage A0: Epistemic System Boundary Hygiene Sweep (auto-dismiss obsolete/protected/reserved whispers & repair CONCEPT:* template/BPE glitches)
    const lexicon = getDefaultYggdrasilLexicon();
    const isStubSyn = (s) => Boolean(s && (s.id.endsWith('.part') || s.tags?.includes('auto-hypernym') || s.status === 'tbd'));
    let hygieneDismissed = 0;
    let hygieneCardsRepaired = 0;
    let hygieneLexiconRepaired = false;

    for (const card of world.cards.values()) {
      if (!card || card.deleted || !isLexicalConceptCard(card)) continue;
      const needsTemplateFix = card.templateId !== 'yggdrasil-lexical-node';
      const cleanedContent = stripBpeGlitchPrefixes(card.content ?? '');
      const needsBpeFix = Boolean(cleanedContent && cleanedContent !== card.content);
      if (needsTemplateFix || needsBpeFix) {
        rt.state.engine.commands.card.update({
          actor: observer,
          mode: 'discovery',
          nuid: card.nuid,
          patch: {
            ...(needsTemplateFix ? { templateId: 'yggdrasil-lexical-node' } : {}),
            ...(needsBpeFix ? { content: cleanedContent } : {}),
          },
          replaceFields: false,
        });
        hygieneCardsRepaired += 1;
        if (needsBpeFix && card.fields?.cpt_synset_id && !rt.state.situationalCortex?.isFrozen?.()) {
          const syn = lexicon.getSynset(String(card.fields.cpt_synset_id));
          if (syn && !isSeedSynset(syn)) {
            lexicon.commitLexicalProposal({
              targetSynsetId: syn.id,
              lemma: syn.lemma,
              pos: syn.pos,
              gloss: cleanedContent,
              sig: syn.sig,
              hypernymId: syn.hypernymId,
              meronymParts: (syn.meronymPartIds ?? []).map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.split('.')[0]),
              synonyms: syn.synonyms,
              tags: syn.tags,
              contextCueTags: syn.contextCueTags,
              materializeMeronymStubs: false,
              overwrite: !isSeedSynset(syn),
              actor: observer,
              rationale: 'Sanitized leading BPE diacritic prefix artifact',
            });
            hygieneLexiconRepaired = true;
          }
        }
      }
    }

    for (const pw of getActiveParsedWhispers()) {
      const targetCard = pw.targetNuid ? world.cards.get(pw.targetNuid) : null;
      const isProtectedTarget = isSystemProtectedCard(targetCard);
      const isConceptTemplateLeak = pw.kind === 'missing_sig_field' && isLexicalConceptCard(targetCard);
      const isReservedLex = pw.kind === 'lexical_gap' && Boolean(pw.term) && isReservedSigOrSystemRef(pw.term, { strictUppercaseSig: false });
      const isAlreadyKnownLex =
        pw.kind === 'lexical_gap' &&
        Boolean(pw.term) &&
        lexicon.lookupSynsetsForWord(pw.term.trim().toLowerCase()).some((s) => !isStubSyn(s));
      const isAbstractMeronymWhisper =
        pw.kind === 'synset_enrichment' &&
        pw.field === 'meronym_parts' &&
        Boolean(pw.synsetId && ['LAN', 'CPT'].includes(lexicon.getSynset(pw.synsetId)?.sig ?? ''));
      const isReservedUnlinked =
        pw.kind === 'unlinked_mention' && Boolean(pw.targetRef) && isReservedSigOrSystemRef(pw.targetRef, { strictUppercaseSig: true });
      const isIgnoredSigFieldWhisper =
        (pw.kind === 'missing_sig_field' || pw.kind === 'tbd_field') && isIgnoredSleepSigField(pw.field);
      if (isProtectedTarget || isConceptTemplateLeak || isReservedLex || isAlreadyKnownLex || isAbstractMeronymWhisper || isReservedUnlinked || isIgnoredSigFieldWhisper) {
        rt.state.stagedWhisperProposals.delete(pw.id);
        rt.state.whisperQueueAttempted.delete(pw.id);
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: pw.id });
        hygieneDismissed += 1;
      }
    }
    let stepMutatedVault = hygieneDismissed > 0 || hygieneCardsRepaired > 0;
    let stepMutatedLexicon = hygieneLexiconRepaired;
    let stepNeedsReindex = hygieneCardsRepaired > 0;
    if (hygieneDismissed > 0 || hygieneCardsRepaired > 0) {
      sleepCycleRunner.stats.whispersDismissedStale += hygieneDismissed;
      cycleActions += hygieneDismissed + hygieneCardsRepaired;
    }

    const isCleanStagedForAutoPromote = (wid) => {
      const st = rt.state.stagedWhisperProposals.get(wid);
      if (!st || st.factCheckStatus) return false;
      const pr = st.proposal ?? {};
      const labelToCheck = String(pr.lemma ?? pr.title ?? pr.targetRef ?? '').trim();
      if (labelToCheck && isReservedSigOrSystemRef(labelToCheck, { strictUppercaseSig: st.kind === 'unlinked_mention' })) {
        return false;
      }
      const textToCheck = String(pr.definition ?? pr.suggestedValue ?? pr.summary ?? '').trim();
      if (!textToCheck || hasCorruptedOrForeignScript(textToCheck) || isNuidOrLoreDirective(textToCheck)) {
        return false;
      }
      if (st.kind === 'synset_enrichment' && pr.synsetId && isSeedSynset(lexicon.getSynset(String(pr.synsetId)))) {
        return false;
      }
      if (st.kind === 'lexical_gap' && pr.lemma) {
        const posHint = normalizeLexicalPos(String(pr.pos ?? 'NOUN')) ?? 'NOUN';
        if (isSeedSynset(lexicon.lookupSynsetsForWord(String(pr.lemma).trim().toLowerCase(), posHint)[0])) {
          return false;
        }
      }
      if (!validateWhisperWithProprioception(st, pr, lexicon).ok) {
        return false;
      }
      if (st.kind === 'missing_sig_field' || st.kind === 'tbd_field') {
        const tc = pr.targetNuid ? world.cards.get(pr.targetNuid) : null;
        if (!tc || isSystemProtectedCard(tc)) return false;
        const tcStatus = String(tc.fields?.status ?? '').trim().toLowerCase();
        if (tcStatus === 'disputed' || String(tc.fields?.contradiction_flag ?? '') === 'true') return false;
        if (st.mode === 'loopback-slm' && (!pr.evidenceQuote || String(pr.evidenceQuote).trim().length < 6)) {
          return false;
        }
      }
      const stagedConf = Number(pr.confidence ?? st.confidence ?? 0.9);
      if (Number.isFinite(stagedConf) && stagedConf < sleepCycleRunner.highConfidenceThreshold) {
        return false;
      }
      return true;
    };

    if (await sleepCheckpoint('sleep_consolidate')) return stoppedStepResult();
    // Stage A: Core 5-Job Sleep Consolidation & Canon Reconciliation
    const sleepProprioceptionChecks = [];
    for (const stItem of rt.state.stagedWhisperProposals.values()) {
      if (stItem?.proprioceptionCheck?.frame && stItem?.proprioceptionCheck?.lmProposal) {
        sleepProprioceptionChecks.push(stItem.proprioceptionCheck);
      }
    }
    syncSessionCoreDeltas();
    const reteDirtyEntityNames = rt.state.unifiedCore?.consumePendingSleepDirtyEntities?.() ?? [];
    const currentSleepUndone = countUndoneChanges(world);
    const canRunIncrementalSleep =
      rt.state.sleepSyncedEpoch === rt.sessionEpoch &&
      Number.isInteger(rt.state.sleepChangeCursor) &&
      rt.state.sleepChangeCursor >= 0 &&
      rt.state.sleepChangeCursor <= world.changes.length &&
      currentSleepUndone === (rt.state.sleepUndoneCount ?? 0);
    if (!canRunIncrementalSleep || !rt.state.sleepDStarCache) {
      rt.state.sleepDStarCache = createSleepDStarRouteCache();
    }
    const stepOrganToggles = resolvePantheonOrganToggles(process.env);
    const coreSleep = runCoreSleepCycleStep({
      engine: rt.state.engine,
      worldId: 'default',
      lexicon,
      arena: ensureFactBeliefStore(),
      beliefLedger: ensureBeliefLedger(),
      commitPolicy: effectiveCommitPolicy,
      maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
      highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
      caps: sleepCycleRunner.caps,
      usage: currentDbUsage(world),
      cycleNumber: cycleNum,
      observer,
      role,
      actionRegistry: getWorldActionRegistry(world),
      dstarCache: rt.state.sleepDStarCache,
      situationalCortex: rt.state.situationalCortex,
      echoCooling: (rt.state.echoCooling ??= new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 400 })),
      behavioralControl: (rt.state.behavioralControlState ??= createDualControlState({ sesMilli: 500, sisMilli: 100 })),
      organToggles: stepOrganToggles,
      ...(sleepCycleRunner.enableTemplateMining !== undefined ? { enableTemplateMining: Boolean(sleepCycleRunner.enableTemplateMining) } : {}),
      ...(sleepCycleRunner.enableCompactAndSeal !== undefined ? { enableCompactAndSeal: Boolean(sleepCycleRunner.enableCompactAndSeal) } : {}),
      workingBuffer: Array.isArray(sleepCycleRunner.workingEpisodicBuffer)
        ? sleepCycleRunner.workingEpisodicBuffer
        : [],
      enableWorkingBufferTriage: true,
      wakeUpQueueLimit: 12,
      learningFrozen: Boolean(rt.state.situationalCortex?.isFrozen?.()),
      ...(canRunIncrementalSleep
        ? {
          incremental: true,
          sinceChangeCursor: rt.state.sleepChangeCursor,
          ...(reteDirtyEntityNames.length > 0 ? { reteDirtyEntityNames } : {}),
        }
        : world.cards.size > 600
          ? { maxFullScanBatch: 300, sweepOffset: rt.state.sleepSweepOffset ?? 0 }
          : {}),
      ...(sleepProprioceptionChecks.length > 0 ? { proprioceptionChecks: sleepProprioceptionChecks } : {}),
    });
    if (Array.isArray(coreSleep.workingBufferAfter)) {
      sleepCycleRunner.workingEpisodicBuffer = coreSleep.workingBufferAfter;
    }
    if (coreSleep.consolidationReceipt) {
      sleepCycleRunner.lastConsolidationReceipt = coreSleep.consolidationReceipt;
      sleepCycleRunner.lastConsolidationReceiptRole = role;
    }
    if (Array.isArray(coreSleep.wakeUpActionQueue)) {
      sleepCycleRunner.lastWakeUpActionQueue = coreSleep.wakeUpActionQueue;
    }
    if (coreSleep.ok && coreSleep.incremental) {
      rt.state.sleepSyncedEpoch = rt.sessionEpoch;
      rt.state.sleepSweepOffset = coreSleep.incremental.sweepOffsetNext ?? 0;
      const hitAutoApplyBudget =
        effectiveCommitPolicy === 'auto-high-confidence' &&
        coreSleep.appliedCount >= sleepCycleRunner.maxActionsPerCycle;
      const sweepStillRunning = coreSleep.incremental.sweepComplete === false;
      const backlogRemains = hitAutoApplyBudget || sweepStillRunning;
      rt.state.sleepChangeCursor = backlogRemains ? -1 : coreSleep.incremental.changeCursorAfter;
      rt.state.sleepUndoneCount = countUndoneChanges(world);
      sleepCycleRunner.stats.lastIncremental = coreSleep.incremental;
      if (coreSleep.incremental.incremental) {
        sleepCycleRunner.stats.incrementalSteps = (sleepCycleRunner.stats.incrementalSteps ?? 0) + 1;
      }
      sleepCycleRunner.stats.dstarRepairsTotal =
        (sleepCycleRunner.stats.dstarRepairsTotal ?? 0) + (coreSleep.incremental.dstarRepairsRun ?? 0);
      sleepCycleRunner.stats.dstarReroutedTotal =
        (sleepCycleRunner.stats.dstarReroutedTotal ?? 0) + (coreSleep.incremental.dstarReroutedCount ?? 0);
    }
    sleepCycleRunner.stats.contextBuilt += coreSleep.summary.contextBuilt;
    sleepCycleRunner.stats.confidenceRevisedUp += coreSleep.summary.confidenceRevisedUp;
    sleepCycleRunner.stats.confidenceRevisedDown += coreSleep.summary.confidenceRevisedDown;
    sleepCycleRunner.stats.tbdsSettled += coreSleep.summary.tbdsSettled;
    sleepCycleRunner.stats.cardsDiscovered += coreSleep.summary.cardsDiscovered;
    sleepCycleRunner.stats.duplicatesMerged += coreSleep.summary.duplicatesMerged;
    sleepCycleRunner.stats.coldStored += coreSleep.summary.coldStored;
    sleepCycleRunner.stats.immuneBlocked += coreSleep.summary.immuneBlocked;
    sleepCycleRunner.stats.compactedAndSealed = (sleepCycleRunner.stats.compactedAndSealed ?? 0) + (coreSleep.summary.compactedAndSealed ?? 0);
    sleepCycleRunner.stats.templatesMined = (sleepCycleRunner.stats.templatesMined ?? 0) + (coreSleep.summary.templatesMined ?? 0);
    sleepCycleRunner.stats.templatesPruned = (sleepCycleRunner.stats.templatesPruned ?? 0) + (coreSleep.summary.templatesPruned ?? 0);
    if (coreSleep.cortexSummary?.echoCoolingHeatMilli !== undefined) {
      sleepCycleRunner.stats.echoCoolingHeatMilli = coreSleep.cortexSummary.echoCoolingHeatMilli;
    }
    if (coreSleep.behavioralDecision) {
      rt.state.behavioralControlState = coreSleep.behavioralDecision.nextState;
      sleepCycleRunner.stats.behavioralDecision = coreSleep.behavioralDecision.decision;
    }
    if (rt.state) {
      const counts = (rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts());
      if (coreSleep.organTelemetry?.skollHatiFired || coreSleep.behavioralDecision) counts.skollHati += 1;
      if ((coreSleep.organTelemetry?.forsetiEvaluated ?? 0) > 0) counts.forseti += 1;
      if (coreSleep.niflheimCooling?.stepped || coreSleep.organTelemetry?.niflheimStepped) counts.niflheim += 1;
      if ((coreSleep.organTelemetry?.bifrostOpticsEvaluated ?? 0) > 0) counts.bifrostOptics += 1;
    }
    sleepCycleRunner.stats.linksAdded += coreSleep.summary.linksAdded;
    sleepCycleRunner.stats.reconciliationsApplied += coreSleep.summary.reconcilerApplied;
    sleepCycleRunner.stats.sigsUpdated += coreSleep.summary.reconcilerApplied;
    sleepCycleRunner.stats.adaptiveDelayMs = coreSleep.schedule.nextCooldownMs;
    stagedThisStep += coreSleep.stagedCount ?? 0;
    if (coreSleep.appliedCount > 0) {
      cycleActions += coreSleep.appliedCount;
      if (coreSleep.batchId) sleepCycleRunner.stats.lastBatchId = coreSleep.batchId;
      stepMutatedVault = true;
      stepNeedsReindex = true;
    }

    const obtainStepReconcileScan = () => {
      if (world.cards.size > 600 && coreSleep.reconciliation) {
        rt.state.reconciliationProposals = coreSleep.reconciliation.proposals;
        rt.state.reconciliationSummary = coreSleep.reconciliation.summary;
        rt.state.reconciliationLastScanAt = new Date().toISOString();
        return {
          ...coreSleep.reconciliation,
          lastScanAt: rt.state.reconciliationLastScanAt,
          canUndo: (rt.state.reconcileUndoStack?.length ?? 0) > 0,
          lastUndoBatchId: rt.state.reconcileUndoStack?.[0]?.batchId ?? null,
        };
      }
      return runCanonReconciliationScan(observer, role);
    };

    let cachedReconcileScan = obtainStepReconcileScan();
    const staleIds = cachedReconcileScan.proposals
      .filter((p) => p.kind === 'whisper_fact_check' && p.payload.whisperAction === 'dismiss_resolved')
      .map((p) => p.id);
    if (staleIds.length > 0) {
      const staleRes = applyReconciliationBatch({
        proposalIds: staleIds,
        caps: sleepCycleRunner.caps,
        observer,
        role,
      });
      sleepCycleRunner.stats.whispersDismissedStale += staleRes.applied.length;
      cycleActions += staleRes.applied.length;
      if (staleRes.applied.length > 0) {
        stepMutatedVault = true;
        cachedReconcileScan = obtainStepReconcileScan();
      }
    }

    if (await sleepCheckpoint('sleep_whisper_queue')) return stoppedStepResult();
    // Stage B: Consume #1 from the Main Whisper Linear Queue (respecting enabled groups, group order, pinned #1, and kindFilter)
    const capAfterA = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    const queueBeforeB = buildGroupedWhisperQueue();
    const nextW = queueBeforeB.mainQueue[0] ?? null;
    const nextPreview = queueBeforeB.mainQueuePreview[0] ?? null;

    if (nextW && !capAfterA.heapExceeded && (capAfterA.canCreateCard || capAfterA.canCreateSynset)) {
      const groundingTripped = (sleepCycleRunner.stats.consecutiveGroundingRejections ?? 0) >= 5;
      const canRunOnWhisper =
        !groundingTripped &&
        ((sleepCycleRunner.useLoopbackLm &&
          sleepCycleRunner.endpointUrl &&
          isLoopbackEndpoint(sleepCycleRunner.endpointUrl)) ||
          nextW.kind === 'contradiction');

      if (canRunOnWhisper) {
        const wLabel = nextPreview?.label || nextW.term || nextW.targetRef || nextW.fieldLabel || nextW.id;
        sleepCycleRunner.stats.lastWhisperId = nextW.id;
        sleepCycleRunner.stats.lastWhisperLabel = wLabel;

        const runAtt = (sleepCycleRunner.runAttemptsByWhisperId?.get(nextW.id) ?? 0) + 1;
        sleepCycleRunner.runAttemptsByWhisperId?.set(nextW.id, runAtt);
        if (runAtt > 2) {
          sleepCycleRunner.stats.whispersDeferred = (sleepCycleRunner.stats.whispersDeferred ?? 0) + 1;
          rt.state.whisperQueueAttempted.set(nextW.id, {
            status: 'spin_guard_deferred',
            error: `Spin-loop guard: whisper "${wLabel}" exceeded 2 attempts in one sleep run without advancing.`,
            at: new Date().toISOString(),
            attempts: runAtt,
            transportError: false,
          });
          dequeuedWhisper = {
            id: nextW.id,
            label: wLabel,
            groupKey: nextW.groupKey,
            groupLabel: nextW.groupLabel,
            kind: nextW.kind,
            queuePosition: 1,
            status: 'spin_guard_deferred',
          };
        } else {
          const lmRes = await resolveSingleWhisperWithLm(nextW.id, {
            endpointUrl: sleepCycleRunner.useLoopbackLm ? sleepCycleRunner.endpointUrl : '',
            apiFormat: sleepCycleRunner.apiFormat,
            modelName: sleepCycleRunner.modelName,
            approvalMode: 'stage-review',
            observer,
            deferIfBusy: true,
          });
          if (lmRes.abortedBySessionSwitch) {
            return { ok: false, abortedBySessionSwitch: true, status: getSleepCycleStatus(), error: 'Workspace changed while sleep step was in flight.' };
          }

          dequeuedWhisper = {
            id: nextW.id,
            label: wLabel,
            groupKey: nextW.groupKey,
            groupLabel: nextW.groupLabel,
            kind: nextW.kind,
            queuePosition: 1,
            status: lmRes.status || (lmRes.busy ? 'busy_deferred' : lmRes.ok ? 'staged_for_review' : 'deferred'),
          };

          if (lmRes.busy) {
            // Single-flight LM mutex is currently held; yield without counting as idle or error
          } else if (lmRes.ok) {
            lmOnlineSeen = true;
            rt.state.whisperQueueAttempted.delete(nextW.id);
            sleepCycleRunner.stats.whispersResolved += 1;
            sleepCycleRunner.stats.consecutiveErrors = 0;
            sleepCycleRunner.stats.consecutiveGroundingRejections = 0;
            if (lmRes.status === 'staged_for_review' && effectiveCommitPolicy === 'auto-high-confidence') {
              const postStageScan = runScopedCanonCheckForWhisper(nextW.id, observer, role);
              const hasConflict = postStageScan.proposals.some(
                (p) =>
                  p.sourceWhisperId === nextW.id &&
                  (p.kind === 'contradiction_flag' || p.payload.whisperAction === 'repair_hypernym'),
              );
              const capCheck = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
              if (!hasConflict && isCleanStagedForAutoPromote(nextW.id) && (capCheck.canCreateSynset || capCheck.canCreateCard)) {
                const appRes = approveStagedWhisperById(nextW.id, { observer });
                if (appRes.ok) {
                  if (appRes.mutatedVault) stepMutatedVault = true;
                  if (appRes.mutatedLexicon) stepMutatedLexicon = true;
                  stepNeedsReindex = true;
                  promotedWhisper = nextW.id;
                  cycleActions += 1;
                  sleepCycleRunner.stats.whispersPromoted = (sleepCycleRunner.stats.whispersPromoted ?? 0) + 1;
                  dequeuedWhisper.status = 'promoted_to_canon';
                } else {
                  dequeuedWhisper.status = 'staged_needs_review';
                  stagedThisStep += 1;
                }
              } else {
                dequeuedWhisper.status = 'staged_needs_review';
                stagedThisStep += 1;
              }
            } else if (lmRes.status === 'staged_for_review') {
              stagedThisStep += 1;
            } else {
              cycleActions += 1;
            }
          } else {
            // Failed or unreachable model: defer whisper without claiming progress
            sleepCycleRunner.stats.whispersDeferred = (sleepCycleRunner.stats.whispersDeferred ?? 0) + 1;
            const prevAtt = rt.state.whisperQueueAttempted.get(nextW.id);
            const isTransportErr =
              lmRes.transportError === true ||
              /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
                String(lmRes.error ?? ''),
              );
            rt.state.whisperQueueAttempted.set(nextW.id, {
              status: lmRes.status || 'failed',
              error: String(lmRes.error ?? 'Unresolved').slice(0, 180),
              at: new Date().toISOString(),
              attempts: prevAtt?.attempts ?? 1,
              transportError: isTransportErr,
            });
            if (isTransportErr) {
              lmTransportFailed = true;
              if (cycleActions === 0 && stagedThisStep === 0) {
                sleepCycleRunner.stats.consecutiveErrors += 1;
              } else {
                sleepCycleRunner.stats.consecutiveErrors = 0;
              }
            } else {
              sleepCycleRunner.stats.consecutiveErrors = 0;
            }
            if (!isTransportErr && /ungrounded|hallucinat|rejected|contradict/i.test(String(lmRes.error ?? ''))) {
              sleepCycleRunner.stats.consecutiveGroundingRejections =
                (sleepCycleRunner.stats.consecutiveGroundingRejections ?? 0) + 1;
            } else if (!isTransportErr) {
              sleepCycleRunner.stats.consecutiveGroundingRejections = 0;
            }
          }
        }
      }
    }

    // If auto-high-confidence is active and no newly staged whisper was promoted above, promote up to 1 conflict-free staged whisper from stagedQueue
    if (!promotedWhisper && effectiveCommitPolicy === 'auto-high-confidence') {
      const capCheck = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
      if (!capCheck.heapExceeded && (capCheck.canCreateSynset || capCheck.canCreateCard)) {
        const verifyScan = world.cards.size <= 600 && rt.state.stagedWhisperProposals.size > 0
          ? runCanonReconciliationScan(observer, role)
          : cachedReconcileScan;
        const conflictWhisperIds = new Set(
          verifyScan.proposals
            .filter((p) => p.sourceWhisperId && (p.kind === 'contradiction_flag' || p.payload.whisperAction === 'repair_hypernym'))
            .map((p) => p.sourceWhisperId),
        );
        const postQueueB = buildGroupedWhisperQueue();
        const readyStaged = postQueueB.stagedQueue.find(
          (w) => !conflictWhisperIds.has(w.id) && isCleanStagedForAutoPromote(w.id),
        );
        if (readyStaged) {
          const appRes = approveStagedWhisperById(readyStaged.id, { observer });
          if (appRes.ok) {
            if (appRes.mutatedVault) stepMutatedVault = true;
            if (appRes.mutatedLexicon) stepMutatedLexicon = true;
            stepNeedsReindex = true;
            promotedWhisper = readyStaged.id;
            sleepCycleRunner.stats.whispersPromoted = (sleepCycleRunner.stats.whispersPromoted ?? 0) + 1;
            cycleActions += 1;
          }
        }
      }
    }

    if (await sleepCheckpoint('sleep_discovery')) return stoppedStepResult();
    // Stage C: Bounded closed-loop epistemic discovery (SIG fields first + vault-prose scan + periodic Valkyrie concepts)
    const capAfterB = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    let newlyDiscovered = 0;
    let newlyContradicted = 0;
    if (capAfterB.canRaiseWhisper && (capAfterB.canCreateCard || capAfterB.canCreateSynset)) {
      const remainingHeadroom = Math.max(0, sleepCycleRunner.caps.maxActiveWhispers - currentDbUsage(world).whispers);
      if (remainingHeadroom > 0) {
        const c1 = harvestMissingSigFieldWhispers(observer, role, { maxPerCard: 2, maxTotal: Math.min(4, remainingHeadroom) });
        const remAfterSig = remainingHeadroom - c1.length;
        const c2 = remAfterSig > 0 ? harvestUnlinkedMentionWhispers(observer, role, { maxTotal: Math.min(2, remAfterSig) }) : [];
        const remAfterUnl = remAfterSig - c2.length;
        const c3 = remAfterUnl > 0 ? harvestSynsetEnrichmentWhispers(observer, role, { maxTotal: Math.min(2, remAfterUnl) }) : [];
        const remAfterSyn = remAfterUnl - c3.length;
        const c4 = remAfterSyn > 0
          ? harvestSeededGlossClosureWhispers(observer, role, {
            maxTotal: Math.min(2, remAfterSyn),
            includeVaultProse: true,
            includeSeedGlosses: cycleNum % 2 === 1,
          })
          : [];
        newlyDiscovered = c1.length + c2.length + c3.length + c4.length;
      }

      const finalScan = cachedReconcileScan;
      for (const p of finalScan.proposals) {
        if (p.kind !== 'contradiction_flag') continue;
        const cWid = `whisper:contra:${slugifyToken(p.id).slice(0, 64)}`;
        if (world.whispers.has(cWid)) continue;
        if (currentDbUsage(world).whispers >= sleepCycleRunner.caps.maxActiveWhispers) break;
        rt.state.engine.commands.whisper.raise({
          id: cWid,
          actor: 'odin:fact-checker',
          ...(p.targetCardNuid ? { targetNuid: p.targetCardNuid } : {}),
          message: `[CONTRADICTION] target="${escapeWhisperAttr(p.targetTitle, 64)}" | conflict="${escapeWhisperAttr(p.payload.contradiction?.conflictType || 'conflict', 40)}" | question="${escapeWhisperAttr(p.summary, 190)}"`,
        });
        newlyContradicted += 1;
      }
      if (newlyDiscovered > 0 || newlyContradicted > 0) {
        stepMutatedVault = true;
      }
    }
    if (!capAfterB.heapExceeded && cycleNum % 3 === 1 && world.cards.size >= 5) {
      runConceptPassSafe({ observer, role });
    }

    // Ask local LLM to verify at most 1 pending reparent_synset proposal per Sleep step & calibrate weights
    if (
      sleepCycleRunner.useLoopbackLm &&
      sleepCycleRunner.endpointUrl &&
      isLoopbackEndpoint(sleepCycleRunner.endpointUrl) &&
      !capAfterB.heapExceeded
    ) {
      const pendingReparent = cachedReconcileScan.proposals.find((p) => p.kind === 'reparent_synset');
      if (pendingReparent) {
        const verRes = await verifyReparentProposalWithLm(pendingReparent, {
          observer,
          role,
          config: {
            endpointUrl: sleepCycleRunner.endpointUrl,
            apiFormat: sleepCycleRunner.apiFormat || 'ollama',
            modelName: sleepCycleRunner.modelName || 'qwen3:1.7b',
          },
        });
        if (verRes.ok && verRes.decision === 'APPROVE') {
          sleepCycleRunner.stats.reparentsApplied += verRes.applied?.length ?? 0;
          sleepCycleRunner.stats.reconciliationsApplied += verRes.applied?.length ?? 0;
          cycleActions += verRes.applied?.length ?? 0;
          stepMutatedLexicon = true;
          stepMutatedVault = true;
          stepNeedsReindex = true;
        }
      }
    }

    if (await sleepCheckpoint('sleep_synthesis')) return stoppedStepResult();
    // Stage D: Optional Passive In-House Idea Synthesis (100% deterministic neuro-symbolic, zero LM collision)
    let passiveSynthesized = 0;
    if (
      rt.state.passiveSynthesisMode === 'passive' &&
      !capAfterB.heapExceeded &&
      capAfterB.canCreateCard &&
      rt.state.stagedSynthesisProposals.size < 12
    ) {
      const synthRes = await runInHouseCognitiveSynthesisPass({
        observer,
        role,
        commitMode: effectiveCommitPolicy === 'auto-high-confidence' ? 'commit' : 'stage',
        useLoopbackLm: false,
        maxNew: 1,
      });
      const synthStaged = synthRes.staged?.length ?? 0;
      const synthCommitted = synthRes.committed?.length ?? 0;
      passiveSynthesized = synthStaged + synthCommitted;
      if (synthCommitted > 0) cycleActions += synthCommitted;
      if (synthStaged > 0) stagedThisStep += synthStaged;
    }

    // Stage D2: Ymir Organ sleep-budgeted speculative imagination step (1 budgeted step, never mutates canon)
    if (
      !capAfterB.heapExceeded &&
      !capAfterB.anyGrowthCapHit &&
      rt.state.ymirOrgan.proposalsUsed < rt.state.ymirOrgan.promiseBook.proposalBudget &&
      world.cards.size > 0
    ) {
      const ymirCycle = runYmirOrganCycleStep({ autoDraft: true });
      if (ymirCycle.proposalOutcome?.accepted) {
        stagedThisStep += 1;
        stepMutatedVault = true;
      }
    }

    // Stage D3: Episodic decay clock & concept-level Rune Descent step (never mutates canon or weightMilli)
    if (Array.isArray(world.memories) && world.memories.length > 0) {
      rt.state.lastEpisodicDecayReport = tickEpisodicMemoryDecay(world.memories, {
        currentTick: world.tick,
        decayPerTickMilli: 10,
        archiveThresholdMilli: 150,
      });
    }
    if (rt.state.conceptHabitOverlay && rt.state.extrapolationLedger && world.cards.size > 0) {
      const learningFrozen = Boolean(rt.state.situationalCortex?.isFrozen?.());
      const batch = buildRuneDescentBatchFromLedger(rt.state.extrapolationLedger, {
        limit: EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT,
        step: sleepCycleRunner.stats.cyclesRun + 1,
      });
      if (!learningFrozen && batch.predictions.length > 0) {
        rt.state.lastRuneDescentReport = runRuneDescentSleepStep(
          rt.state.conceptHabitOverlay,
          rt.state.ymirCalibrationTally,
          batch.predictions,
          batch.outcomes,
          { sleepStep: sleepCycleRunner.stats.cyclesRun + 1 },
        );
        rt.state.extrapolationLedger.markConsumedBySleep(batch.consumedIds);
      }
      rt.state.extrapolationLedger.prune(world.tick);
    }

    if (await sleepCheckpoint('sleep_tasks')) return stoppedStepResult();
    // Stage E: Active Task Card Stepping (advance 1 slice of highest-priority running task so Sleep drives tasks)
    let taskStepped = null;
    if (!capAfterB.heapExceeded && !getLoopbackLmMutexStatus().inFlight) {
      const runningTask = listTaskCards(world).find((t) => t.status === 'running');
      if (runningTask) {
        const loopbackCfg = sleepCycleRunner.useLoopbackLm ? getDefaultLoopbackConfig() : null;
        const stepRes = await stepTask(
          runningTask.nuid,
          buildTaskRunnerCtx(observer, role, loopbackCfg, { queueManaged: true }),
        );
        if (stepRes?.ok && !stepRes.unchanged && stepRes.task) {
          taskStepped = {
            nuid: stepRes.task.nuid,
            title: stepRes.task.title,
            status: stepRes.task.status,
            stepIndex: stepRes.task.stepIndex,
            totalSteps: stepRes.task.steps?.length ?? 0,
            currentStep: stepRes.task.currentStep,
            slicesRun: stepRes.task.slicesRun,
            topConfidenceMilli: stepRes.task.findings?.[0]?.confidenceMilli ?? 0,
          };
          sleepCycleRunner.stats.lastTaskStep = taskStepped;
          cycleActions += 1;
          stepMutatedVault = true;
          stepNeedsReindex = true;
        }
      }
    }

    sleepCycleRunner.lmStatus = !sleepCycleRunner.useLoopbackLm
      ? 'offline'
      : lmTransportFailed
        ? 'waiting_on_model'
        : lmOnlineSeen
          ? 'online'
          : sleepCycleRunner.lmStatus;
    const appliedThisStep = cycleActions;
    const progressed = appliedThisStep > 0 || stagedThisStep > 0;
    const stepAction = progressed ? 'progressed' : 'idle';

    sleepCycleRunner.stats.cyclesRun += 1;
    sleepCycleRunner.stats.newWhispersDiscovered += newlyDiscovered;
    sleepCycleRunner.stats.contradictionsFlagged += newlyContradicted;
    if (!progressed) {
      sleepCycleRunner.stats.idleCycles += 1;
    } else {
      sleepCycleRunner.stats.idleCycles = 0;
    }

    if (world.cards.size >= 80) {
      const spillRes = spillColdCardBodies(world, { thresholdChars: 1200, maxPerPass: 40 });
      if (spillRes.spilled > 0) {
        stepMutatedVault = true;
      }
    }
    if (stepMutatedVault || stepMutatedLexicon) {
      syncWorldAndPersist({
        reindex: stepNeedsReindex && world.cards.size <= 2000,
        saveVault: stepMutatedVault,
        saveLexicon: stepMutatedLexicon,
      });
    }
    const finalScanOut = world.cards.size <= 600 && promotedWhisper
      ? runCanonReconciliationScan(observer, role)
      : cachedReconcileScan;
    const postWhispers = getActiveParsedWhispers();
    const postDbUsage = currentDbUsage(world);
    const postCapStatus = evaluateDatabaseCapStatus(postDbUsage, sleepCycleRunner.caps);
    const postQueue = buildGroupedWhisperQueue(postWhispers);
    const { displayState, displayReason } = computeSleepDisplayState({
      capStatus: postCapStatus,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
      lmStatus: sleepCycleRunner.lmStatus,
      queuedWhispers: postQueue.queuedCount,
      deferredWhispers: postQueue.deferredCount,
    });
    sleepCycleRunner.lastStepSummary = {
      stepAction,
      displayState,
      displayReason,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
    };
    const stepDurationMs = Date.now() - stepStartMs;
    const cSum = coreSleep.summary;
    const incInfo = coreSleep.incremental;
    const goapPlan = coreSleep.goapPlan ?? null;
    const appliedActions = coreSleep.proposals
      .filter((p) => p.applied)
      .slice(0, 30)
      .map((p) => ({
        job: p.job,
        targetNuid: p.targetNuid ?? null,
        summary: p.summary,
        confidenceMilli: p.confidenceMilli,
      }));
    const goapOrderNote = goapPlan?.jobOrder?.length ? `, goap=[${goapPlan.jobOrder.join('>')}]` : '';
    const workBreakdown = `merges=${cSum.duplicatesMerged}, links=${cSum.linksAdded}, tbds=${cSum.tbdsSettled}, conf=${cSum.confidenceRevisedUp + cSum.confidenceRevisedDown}, ctx=${cSum.contextBuilt}, scan=${incInfo?.cardsScanned ?? 0}/${incInfo?.totalActiveCards ?? 0}${goapOrderNote}`;
    pushSleepLog({
      cycle: cycleNum,
      action: stepAction,
      detail: `${displayState} · ${workBreakdown}, staged=${stagedThisStep}${dequeuedWhisper ? `, queue#1=${dequeuedWhisper.label}(${dequeuedWhisper.status})` : ''}${taskStepped ? `, task=${taskStepped.nuid}[${taskStepped.stepIndex}/${taskStepped.totalSteps} ${taskStepped.currentStep}]` : ''}, remQueue=${postQueue.queuedCount}${promotedWhisper ? `, promoted=${promotedWhisper}` : ''} (${stepDurationMs}ms)`,
    });
    const postStatus = getSleepCycleStatus(postWhispers);
    appendSleepTelemetryEvent({
      eventType: 'sleep_cycle_step',
      system: 'Sleep Cycle',
      cycle: cycleNum,
      action: stepAction,
      displayState,
      durationMs: stepDurationMs,
      heapUsedMb: postStatus.dbUsage.heapUsedMb,
      cycleActions,
      stagedThisStep,
      hygieneDismissed,
      hygieneCardsRepaired,
      coreSleepSummary: cSum,
      goapPlan,
      appliedActions,
      incremental: incInfo ?? null,
      dequeuedWhisper,
      promotedWhisper,
      newlyDiscovered,
      newlyContradicted,
      taskStepped,
      queueSnapshot: {
        queuedCount: postStatus.whisperQueue.queuedCount,
        stagedCount: postStatus.whisperQueue.stagedCount,
        deferredCount: postStatus.whisperQueue.deferredCount,
      },
      dbUsage: postStatus.dbUsage,
    });
    return {
      ok: true,
      cycle: cycleNum,
      durationMs: stepDurationMs,
      stepAction,
      progressed,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
      lmStatus: sleepCycleRunner.lmStatus,
      displayState,
      displayReason,
      cycleActions,
      newlyDiscovered,
      newlyContradicted,
      dequeuedWhisper,
      promotedWhisper,
      taskStepped,
      coreSleep,
      consolidationReceipt: coreSleep.consolidationReceipt ?? null,
      wakeUpActionQueue: coreSleep.wakeUpActionQueue ?? [],
      reconcile: finalScanOut,
      status: postStatus,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sleepCycleRunner.stats.consecutiveErrors += 1;
    sleepCycleRunner.lastStepSummary = {
      stepAction: 'error',
      displayState: 'error',
      displayReason: msg,
      appliedCount: 0,
      stagedCount: 0,
    };
    pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'step_error', error: msg });
    errorStore.record({
      severity: 'error',
      source: 'sleep-cycle:step',
      route: 'runSingleSleepCycleStep',
      statusCode: 500,
      message: msg,
      stack: err instanceof Error ? err.stack : undefined,
    });
    return {
      ok: false,
      error: msg,
      status: getSleepCycleStatus(),
    };
  } finally {
    sleepCycleRunner.inFlight = false;
    if (sleepJob) {
      finishActiveJob(sleepJob, sleepStopped ? 'stopped' : 'completed', {
        stopped: sleepStopped,
        message: sleepStopped ? 'Sleep step stopped between stages.' : 'Sleep step complete.',
      });
    }
  }
}

export function classifyFailureBucket(rawReason) {
  const r = String(rawReason ?? '').toLowerCase();
  if (!r) return 'unspecified';
  if (r.includes('context bleed')) return 'context_bleed';
  if (r.includes('corrupted') || r.includes('non-english') || r.includes('foreign')) return 'corrupted_script';
  if (r.includes('meta-placeholder')) return 'meta_placeholder';
  if (r.includes('circular') || r.includes('substantive definition')) return 'circular_or_low_info';
  if (r.includes('no valid distinct meronym')) return 'no_distinct_meronyms';
  if (r.includes('bad whisper hypernym') || r.includes('repair bad whisper hypernym')) return 'bad_hypernym';
  if (r.includes('contradiction') || r.includes('opposing tokens')) return 'antonym_contradiction';
  if (r.includes('non-json')) return 'non_json_output';
  if (r.includes('spin-loop')) return 'spin_guard_deferred';
  if (r.includes('econnrefused') || r.includes('timeout') || r.includes('fetch failed') || r.includes('http 5')) return 'transport_error';
  return 'other_verifier_rejection';
}

export function buildSleepTelemetryAnalysisReport() {
  const world = rt.state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const rawWhispers = getActiveParsedWhispers();
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const sleepStatus = getSleepCycleStatus(rawWhispers);

  // 1. Transducer Event Aggregation (persisted + in-memory, scoped to activeWorkspaceId)
  const wsId = rt.activeWorkspaceId || 'default';
  const scopedEvents = sleepTelemetryEvents.filter((e) => !e.workspaceId || e.workspaceId === wsId);
  const transducerEvents = scopedEvents.filter((e) => e.eventType === 'lm_transducer');
  const cycleEvents = scopedEvents.filter((e) => e.eventType === 'sleep_cycle_step');
  const systemActionCounts = {};
  const recentGoapPlans = [];
  const recentSystemEvents = [];
  for (const ev of scopedEvents) {
    const sysName = String(ev.system || ev.source || ev.eventType || 'Odin');
    systemActionCounts[sysName] = (systemActionCounts[sysName] ?? 0) + 1;
    if (recentSystemEvents.length < 40) {
      recentSystemEvents.push({
        id: ev.id,
        timestamp: ev.timestamp,
        eventType: ev.eventType,
        system: sysName,
        stage: ev.stage ?? ev.action ?? ev.outcome ?? ev.trigger ?? 'event',
        summary:
          ev.summary ??
          (ev.eventType === 'sleep_cycle_step'
            ? `Cycle #${ev.cycle ?? '?'}: merges=${ev.coreSleepSummary?.duplicatesMerged ?? 0}, links=${ev.coreSleepSummary?.linksAdded ?? 0}, tbds=${ev.coreSleepSummary?.tbdsSettled ?? 0}, ctx=${ev.coreSleepSummary?.contextBuilt ?? 0}`
            : ev.eventType === 'norn_plan'
              ? `Goal ${ev.goalId || 'none'} -> [${(ev.steps ?? []).join(', ')}]`
              : ev.eventType === 'heartbeat_tick'
                ? `Tick #${ev.tick}: agenda=${ev.agendaCount ?? 0}, storylets=${ev.storyletCount ?? 0}, dirty=${ev.dirtySlots ?? 0}`
                : ev.eventType === 'lm_transducer'
                  ? `${ev.target || 'term'} -> ${ev.outcome || 'staged'} (${ev.latencyMs ?? 0}ms)`
                  : String(ev.eventType ?? 'event')),
        durationMs: ev.durationMs ?? ev.latencyMs ?? null,
        appliedCount: Array.isArray(ev.appliedActions) ? ev.appliedActions.length : undefined,
      });
    }
    if (recentGoapPlans.length < 15) {
      if (ev.eventType === 'sleep_cycle_step' && ev.goapPlan) {
        recentGoapPlans.push({
          timestamp: ev.timestamp,
          system: 'Sleep STRIPS/GOAP',
          cycle: ev.cycle ?? null,
          goalId: ev.goapPlan.goalId,
          steps: ev.goapPlan.plannedActionIds ?? [],
          budgetByJob: ev.goapPlan.budgetByJob ?? {},
          totalPlanCost: ev.goapPlan.totalPlanCost ?? 0,
        });
      } else if (ev.eventType === 'norn_plan') {
        recentGoapPlans.push({
          timestamp: ev.timestamp,
          system: 'Norn GOAP',
          cycle: null,
          goalId: ev.goalId ?? null,
          steps: ev.steps ?? [],
          affordanceCount: ev.affordanceCount ?? 0,
          gapCount: ev.gapCount ?? 0,
        });
      }
    }
  }

  const latencies = transducerEvents
    .map((e) => Number(e.latencyMs))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0 ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length) : 0;
  const p95LatencyMs =
    latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;

  const outcomeCounts = {
    accepted: 0,
    staged: 0,
    rejected_by_verifier: 0,
    unresolved: 0,
    transport_error: 0,
  };
  const rejectionPareto = {};
  const rejectionSamples = [];

  for (const ev of transducerEvents) {
    const out = ev.outcome || 'unresolved';
    outcomeCounts[out] = (outcomeCounts[out] ?? 0) + 1;
    if (out === 'rejected_by_verifier' || out === 'unresolved' || out === 'transport_error') {
      const bucket = ev.rejectionCategory || classifyFailureBucket(ev.errorReason || (ev.violations ?? []).join('; '));
      rejectionPareto[bucket] = (rejectionPareto[bucket] ?? 0) + 1;
      if (rejectionSamples.length < 25) {
        rejectionSamples.push({
          id: ev.id,
          at: ev.timestamp,
          source: ev.source,
          target: ev.target,
          bucket,
          latencyMs: ev.latencyMs ?? 0,
          reason: ev.errorReason || (ev.violations ?? []).join('; '),
          rawResponse: String(ev.rawResponse ?? '').slice(0, 260),
          promptPreview: String(ev.prompt ?? '').slice(0, 220),
          parsedCandidate: ev.parsedCandidate ?? null,
        });
      }
    }
  }

  // 2. Also fold in currently active deferred & fact-check-flagged whispers (captures retrospective runs)
  const liveDeferredBreakdown = {};
  const liveDeferredItems = [];
  for (const w of rawWhispers) {
    if (w.attemptInfo) {
      const bucket = classifyFailureBucket(w.attemptInfo.error || w.attemptInfo.status);
      liveDeferredBreakdown[bucket] = (liveDeferredBreakdown[bucket] ?? 0) + 1;
      liveDeferredItems.push({
        whisperId: w.id,
        kind: w.kind,
        term: w.term || w.targetTitle || w.field || w.id,
        status: w.attemptInfo.status,
        bucket,
        error: w.attemptInfo.error,
        attempts: w.attemptInfo.attempts ?? 1,
        at: w.attemptInfo.at,
      });
    }
    if (w.stagedProposal?.factCheckStatus) {
      const bucket = classifyFailureBucket((w.stagedProposal.factCheckNotes ?? []).join('; ') || w.stagedProposal.factCheckStatus);
      liveDeferredBreakdown[bucket] = (liveDeferredBreakdown[bucket] ?? 0) + 1;
      liveDeferredItems.push({
        whisperId: w.id,
        kind: w.kind,
        term: w.term || w.targetTitle || w.field || w.id,
        status: `staged_${w.stagedProposal.factCheckStatus}`,
        bucket,
        error: (w.stagedProposal.factCheckNotes ?? []).join('; ') || w.stagedProposal.factCheckStatus,
        attempts: 1,
        at: w.stagedProposal.createdAt,
      });
    }
  }

  // 3. Vault, Lexicon & Link Quality Forensics
  const cardSigDist = {};
  const corruptedGlossCards = [];
  const templateDriftConceptCards = [];
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    cardSigDist[c.sig || 'CPT'] = (cardSigDist[c.sig || 'CPT'] ?? 0) + 1;
    if (hasCorruptedOrForeignScript(c.content ?? '')) {
      corruptedGlossCards.push({ nuid: c.nuid, title: c.title, sig: c.sig, sample: String(c.content ?? '').slice(0, 120) });
    }
    if (isLexicalConceptCard(c) && c.templateId !== 'yggdrasil-lexical-node') {
      templateDriftConceptCards.push({ nuid: c.nuid, title: c.title, sig: c.sig, templateId: c.templateId });
    }
  }

  const allSynsets = lexicon.listSynsets();
  const seedSynsetCount = allSynsets.filter((s) => s.status === 'seed' || s.provenance === 'yggdrasil-seed').length;
  const autoHypernymStubs = allSynsets
    .filter((s) => s.tags?.includes('auto-hypernym') || s.id.endsWith('.part'))
    .map((s) => ({ id: s.id, lemma: s.lemma, pos: s.pos, hyponymCount: (s.hyponymIds ?? []).length, gloss: s.gloss }));
  const verifiedLearnedCount = allSynsets.length - seedSynsetCount - autoHypernymStubs.length;

  const linkVerbDist = {};
  for (const l of world.links) {
    if (!l) continue;
    const key = `${l.axis || 'associative'}:${l.relationshipType || 'relates_to'}`;
    linkVerbDist[key] = (linkVerbDist[key] ?? 0) + 1;
  }

  // 4. Training Refinery Summary
  let refineryTotal = 0;
  const refineryBySource = {};
  try {
    const refPath = getActiveWorkspacePaths().refineryPath;
    if (fs.existsSync(refPath)) {
      const lines = fs.readFileSync(refPath, 'utf8').trim().split('\n').filter(Boolean);
      refineryTotal = lines.length;
      for (const line of lines) {
        try {
          const row = JSON.parse(line);
          const src = row.source || row.format || 'unknown';
          refineryBySource[src] = (refineryBySource[src] ?? 0) + 1;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }

  const totalTransducerCalls = transducerEvents.length;
  const passCount = outcomeCounts.accepted + outcomeCounts.staged;
  const acceptanceRatePct =
    totalTransducerCalls > 0 ? Math.round((passCount / totalTransducerCalls) * 1000) / 10 : null;

  const combinedPareto = { ...liveDeferredBreakdown };
  for (const [k, v] of Object.entries(rejectionPareto)) {
    combinedPareto[k] = Math.max(combinedPareto[k] ?? 0, v);
  }
  const sortedPareto = Object.entries(combinedPareto)
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));

  const mdLines = [
    '# Odin Sleep Cycle & 0.5B Transducer Telemetry Report',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## 1. Sleep Runner & LM Throughput',
    `- Cycles Run (last session): ${sleepStatus.stats.cyclesRun} (stopReason: "${sleepStatus.stats.stopReason || (sleepStatus.running ? 'running' : 'idle')}")`,
    `- Whispers Resolved / Promoted / Deferred: ${sleepStatus.stats.whispersResolved} resolved, ${sleepStatus.stats.whispersPromoted ?? 0} promoted, ${sleepStatus.stats.whispersDeferred ?? 0} deferred`,
    `- Reconciliations Applied: ${sleepStatus.stats.reconciliationsApplied} (links: +${sleepStatus.stats.linksAdded}, reparents: ${sleepStatus.stats.reparentsApplied}, re-SIG: ${sleepStatus.stats.sigsUpdated})`,
    `- LM Single-Flight Mutex: ${sleepStatus.lmMutex.totalCompleted} total completed, maxConcurrent=${sleepStatus.lmMutex.maxConcurrentObserved}`,
    `- Transducer Telemetry Calls Logged: ${totalTransducerCalls} (avg=${avgLatencyMs}ms, p95=${p95LatencyMs}ms${acceptanceRatePct !== null ? `, passRate=${acceptanceRatePct}%` : ''})`,
    `- Memory Footprint: ${sleepStatus.dbUsage.heapUsedMb} MB / ${sleepStatus.caps.heapGuardMb} MB guard`,
    '',
    '## 2. Canon & Yggdrasil Quality Metrics',
    `- Vault Cards: ${sleepStatus.dbUsage.cards} (${Object.entries(cardSigDist).map(([k, v]) => `${k}:${v}`).join(', ')})`,
    `- Yggdrasil Synsets: ${allSynsets.length} (${seedSynsetCount} seed, ${verifiedLearnedCount} verified learned, ${autoHypernymStubs.length} auto-hypernym/part stubs)`,
    `- Semantic Links: ${sleepStatus.dbUsage.links} (${Object.entries(linkVerbDist).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    `- Training Refinery SFT Rows: ${refineryTotal} (${Object.entries(refineryBySource).map(([k, v]) => `${k}:${v}`).join(', ')})`,
    `- Corrupted Gloss Cards Detected: ${corruptedGlossCards.length}`,
    `- Concept Card Template Drift Detected: ${templateDriftConceptCards.length}`,
    '',
    '## 3. Verifier Rejection & Quarantine Pareto Breakdown',
    ...(sortedPareto.length > 0
      ? sortedPareto.map((p) => `- **${p.category}**: ${p.count}`)
      : ['- No rejections or quarantined whispers active.']),
    '',
    '## 4. Sample Quarantined / Deferred Whispers',
    ...(liveDeferredItems.slice(0, 12).map((item) => `- \`${item.whisperId}\` (${item.term}) -> [${item.bucket}] ${item.error}`)),
    '',
    '## 5. All-Systems Activity & STRIPS/GOAP Plans',
    `- Activity Counts: ${Object.entries(systemActionCounts).map(([k, v]) => `${k}:${v}`).join(', ') || 'none'}`,
    ...(recentGoapPlans.slice(0, 6).map((gp) => `- [${gp.system}] goal=${gp.goalId} steps=[${(gp.steps ?? []).join(' -> ')}]`)),
  ];

  return {
    generatedAt: new Date().toISOString(),
    logFilePath: 'data/odin-sleep-telemetry.jsonl',
    totalEventsLogged: sleepTelemetryEvents.length,
    systemActionCounts,
    recentGoapPlans,
    recentSystemEvents,
    runnerStats: sleepStatus.stats,
    lmMutex: sleepStatus.lmMutex,
    queueCounts: {
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
    },
    transducerMetrics: {
      totalCalls: totalTransducerCalls,
      avgLatencyMs,
      p95LatencyMs,
      acceptanceRatePct,
      outcomeCounts,
    },
    canonQuality: {
      cards: sleepStatus.dbUsage.cards,
      cardSigDistribution: cardSigDist,
      totalSynsets: allSynsets.length,
      seedSynsetCount,
      verifiedLearnedCount,
      autoHypernymStubCount: autoHypernymStubs.length,
      autoHypernymStubs: autoHypernymStubs.slice(0, 15),
      links: sleepStatus.dbUsage.links,
      linkVerbDistribution: linkVerbDist,
      refineryTotal,
      refineryBySource,
      corruptedGlossCards,
      templateDriftConceptCards,
    },
    rejectionPareto: sortedPareto,
    liveDeferredItems: liveDeferredItems.slice(0, 30),
    recentTransducerEvents: transducerEvents.slice(0, 25),
    recentCycleEvents: cycleEvents.slice(0, 25),
    markdownReport: mdLines.join('\n'),
  };
}

export function scheduleNextSleepCycle(delayMs) {
  if (!sleepCycleRunner.running || sleepCycleRunner.stopRequested) return;
  if (sleepCycleRunner.timer) {
    clearTimeout(sleepCycleRunner.timer);
    sleepCycleRunner.timer = null;
  }
  sleepCycleRunner.timer = setTimeout(async () => {
    sleepCycleRunner.timer = null;
    if (!sleepCycleRunner.running || sleepCycleRunner.stopRequested) return;
    try {
      const runningJob = jobs.getActiveJob();
      if (runningJob && runningJob.kind !== 'sleep') {
        // An ingest or import is running; wait for it instead of competing for writes.
        scheduleNextSleepCycle(1000);
        return;
      }
      if (sleepCycleRunner.stats.cyclesRun >= sleepCycleRunner.maxCycles) {
        stopSleepCycleRunner(`Completed max cycle limit (${sleepCycleRunner.stats.cyclesRun}/${sleepCycleRunner.maxCycles})`);
        return;
      }
      const res = await runSingleSleepCycleStep();
      if (res.heapGuard) return;
      if (sleepCycleRunner.stats.consecutiveErrors >= 3) {
        stopSleepCycleRunner(`Circuit breaker paused after ${sleepCycleRunner.stats.consecutiveErrors} LM errors`);
        return;
      }
      if (sleepCycleRunner.stats.idleCycles >= 3) {
        stopSleepCycleRunner('Canon converged — no remaining safe actions or discoveries');
        return;
      }
      if (sleepCycleRunner.stats.cyclesRun >= sleepCycleRunner.maxCycles) {
        stopSleepCycleRunner(`Completed max cycle limit (${sleepCycleRunner.stats.cyclesRun}/${sleepCycleRunner.maxCycles})`);
        return;
      }
      if (sleepCycleRunner.running && !sleepCycleRunner.stopRequested) {
        const worldNow = rt.state.engine.store.getWorld('default');
        const dbUsageNow = currentDbUsage(worldNow);
        const qNow = buildGroupedWhisperQueue();
        const adaptive = computeAdaptiveSleepSchedule({
          world: worldNow,
          activeWhispersCount: qNow.queuedCount,
          idleCycles: sleepCycleRunner.stats.idleCycles,
          consecutiveErrors: sleepCycleRunner.stats.consecutiveErrors,
          usage: dbUsageNow,
          config: {
            minCooldownMs: SLEEP_CYCLE_DEFAULTS.minCooldownMs,
            maxCooldownMs: SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
            baseCooldownMs: sleepCycleRunner.cooldownMs,
            maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
            highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
            caps: sleepCycleRunner.caps,
          },
        });
        sleepCycleRunner.stats.adaptiveDelayMs = adaptive.nextCooldownMs;
        if (adaptive.converged) {
          stopSleepCycleRunner(adaptive.stopReason || 'Canon converged — adaptive sleep schedule resting');
          return;
        }
        scheduleNextSleepCycle(adaptive.nextCooldownMs);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'timer_error', error: msg });
      stopSleepCycleRunner(`Sleep timer paused safely: ${msg}`);
    }
  }, Math.max(250, delayMs));
}

export function promoteStagedSynthesisById(proposalId, { observer = 'creator:odin' } = {}) {
  const st = rt.state.stagedSynthesisProposals.get(proposalId);
  if (!st) {
    return { ok: false, error: `Staged synthesis "${proposalId}" not found.` };
  }
  const world = rt.state.engine.store.getWorld('default');
  const ymirGate = verifySynthesisCandidateInYmirSandbox(
    world,
    { title: st.title, thesisStatement: st.thesisStatement, loreScript: st.loreScript },
    { observer, role: observer.startsWith('creator:') ? 'creator' : 'agent' },
  );
  if (!ymirGate.ok) {
    return { ok: false, error: `Ymir sandbox brake blocked promotion: ${ymirGate.reasons.join(' | ')}` };
  }
  const lexicon = getDefaultYggdrasilLexicon();
  const safeSig = resolveRecognizedSigil(st.sig ?? 'CPT', 'CPT');
  const batchId = `synth-prom-${Date.now().toString(36)}`;

  const existingCard = findCardByRef(world, st.title);
  const thesisNuid = existingCard
    ? existingCard.nuid
    : allocateNextNuid(world, 'ODIN', safeSig, st.title, 'SYD');

  const cleanSynthTags = (st.tags ?? []).filter(
    (t) => !['source-box', 'odin-task', 'source-passage', 'auto-ingested'].includes(String(t).trim().toLowerCase()),
  );
  const derivedTags = lexicon.deriveSemanticTagsForSynset({
    lemma: st.title,
    pos: 'NOUN',
    gloss: st.thesisStatement,
    sig: safeSig,
    hypernymId: st.sharedAnchors?.[0] ?? null,
    existingTags: [...cleanSynthTags, 'emergent-thesis', st.kind.replace(/_/g, '-')],
  });

  const focalTitles = (st.focalNodes ?? []).map((f) => f.title).filter(Boolean);
  const fields = {
    ...(existingCard?.fields ?? {}),
    odin_epistemic_role: 'emergent_thesis',
    odin_synthesis_kind: st.kind,
    synthesized_sources: focalTitles.join(', '),
    ...(st.sharedAnchors?.length ? { shared_anchors: st.sharedAnchors.join(', ') } : {}),
    ...(st.tensionTokens?.length ? { dialectical_tensions: st.tensionTokens.join(', ') } : {}),
  };

  if (existingCard) {
    rt.state.engine.commands.card.update({
      actor: observer,
      batchId,
      mode: 'discovery',
      nuid: thesisNuid,
      patch: {
        title: st.title,
        sig: safeSig,
        type: safeSig,
        tags: derivedTags.tags,
        content: st.thesisStatement,
        fields,
      },
      replaceFields: false,
    });
  } else {
    rt.state.engine.commands.card.create({
      actor: observer,
      batchId,
      mode: 'discovery',
      card: {
        nuid: thesisNuid,
        title: st.title,
        sig: safeSig,
        type: safeSig,
        templateId: getDefaultTemplateForSig(safeSig)?.id,
        tags: derivedTags.tags,
        content: st.thesisStatement,
        fields,
      },
    });
  }

  let linksCreated = 0;
  for (const fn of st.focalNodes ?? []) {
    const tgtCard =
      (fn.cardNuid ? world.cards.get(fn.cardNuid) : null) ??
      findCardByRef(world, fn.title);
    if (tgtCard && tgtCard.nuid !== thesisNuid) {
      if (!hasDuplicateLink(world, thesisNuid, tgtCard.nuid, 'synthesizes', 'forward', 'epistemic')) {
        rt.state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-syn'),
            sourceNuid: thesisNuid,
            targetNuid: tgtCard.nuid,
            relationshipType: 'synthesizes',
            direction: 'forward',
            axis: 'epistemic',
            isBidirectional: false,
          },
        });
        linksCreated += 1;
      }
    }
  }

  for (const pe of st.proposedEdges ?? []) {
    if (world.cards.has(pe.sourceNuid) && world.cards.has(pe.targetNuid)) {
      if (!hasDuplicateLink(world, pe.sourceNuid, pe.targetNuid, pe.relationshipType, pe.direction, pe.axis)) {
        rt.state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-brg'),
            sourceNuid: pe.sourceNuid,
            targetNuid: pe.targetNuid,
            relationshipType: pe.relationshipType,
            direction: pe.direction,
            axis: pe.axis,
            isBidirectional: pe.direction === 'bidirectional',
          },
        });
        linksCreated += 1;
      }
    }
  }

  appendRefineryRecord({
    id: `sft-thesis-${slugifyToken(st.title)}-${Date.now().toString(36)}`,
    format: 'sft',
    source: 'inhouse_cognitive_synthesis',
    system: 'Odin In-House Cognitive Synthesizer: weave emergent thesis card and directional edges from resonant or dialectically contrasting nodes.',
    prompt: `Synthesize ${st.kind} across ${focalTitles.join(' and ')} (anchors: ${(st.sharedAnchors ?? []).join(', ')}).`,
    chosen: st.loreScript || st.thesisStatement,
    metadata: { thesisNuid, kind: st.kind, sig: safeSig, linksCreated },
  });

  rt.state.stagedSynthesisProposals.delete(proposalId);
  syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
  recordTrace('Cognitive Synthesis', 'promoted', `Promoted emergent thesis "${st.title}" (${thesisNuid}) with ${linksCreated} link(s).`);

  return {
    ok: true,
    promotedId: proposalId,
    thesisNuid,
    title: st.title,
    sig: safeSig,
    tags: derivedTags.tags,
    linksCreated,
    batchId,
  };
}

export async function runInHouseCognitiveSynthesisPass({
  observer = 'creator:odin',
  role = 'creator',
  selectedNuids = [],
  clusterId = null,
  commitMode = 'stage',
  useLoopbackLm = false,
  endpointUrl = '',
  apiFormat = 'ollama',
  modelName = 'qwen2.5:0.5b',
  maxNew = 2,
} = {}) {
  const world = rt.state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const rawWhispers = Array.from(world.whispers.values()).filter((w) => !w.dismissed);

  let clusters = discoverSynthesizableClusters({
    cards: visibleCards,
    links: world.links,
    whispers: rawWhispers,
    lexicon,
    ...(selectedNuids.length > 0 ? { selectedNuids } : {}),
    maxClusters: Math.max(4, maxNew * 3),
  });

  if (clusterId) {
    const exact = clusters.find((c) => c.clusterId === clusterId);
    if (exact) clusters = [exact];
  }

  const staged = [];
  const committed = [];

  for (const cl of clusters) {
    if (staged.length + committed.length >= maxNew) break;
    if (!clusterId && selectedNuids.length === 0 && rt.state.stagedSynthesisProposals.has(cl.clusterId)) {
      continue;
    }
    if (findCardByRef(world, cl.proposedThesisTitle)) {
      continue;
    }

    const woven = synthesizeCognitiveThesisFromCluster(cl);
    let finalStatement = woven.thesisStatement;
    let synthMode = 'inhouse-neuro-symbolic';

    // Optional single-flight Loopback LM linguistic refinement (only if requested and LM is idle or normal priority)
    if (useLoopbackLm && endpointUrl && isLoopbackEndpoint(endpointUrl) && !getLoopbackLmMutexStatus().inFlight) {
      const lmRes = await callRawLoopbackLm({
        endpointUrl,
        apiFormat,
        modelName,
        timeoutMs: 35_000,
        lockSource: 'cognitive-synthesis',
        lockLabel: woven.title,
        lockPriority: 'passive',
        systemPrompt:
          'You refine an Odin neuro-symbolic thesis synthesis into 1-2 crisp analytical sentences preserving all named concepts and domain relationships.',
        prompt: [
          `Thesis Title: ${woven.title} (${woven.sig})`,
          `Source Concepts: ${cl.focalNodes.map((f) => `${f.title} [${f.sig}]`).join(' + ')}`,
          `Shared Anchors: ${cl.sharedAnchors.join(', ') || 'domain affinity'}`,
          cl.tensionTokens.length > 0 ? `Dialectical Contrast: ${cl.tensionTokens.join(', ')}` : '',
          `In-House Tracery Draft: ${woven.thesisStatement}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      if (lmRes.ok && lmRes.text.length >= 20) {
        finalStatement = lmRes.text.replace(/^["']|["']$/g, '').trim();
        synthMode = 'inhouse+loopback-slm';
      }
    }

    const ymirCheck = verifySynthesisCandidateInYmirSandbox(
      world,
      { title: woven.title, thesisStatement: finalStatement, loreScript: woven.loreScript },
      { observer, role },
    );
    if (!ymirCheck.ok) {
      recordTrace('Cognitive Synthesis', 'ymir_blocked', ymirCheck.reasons.join(' | '));
      continue;
    }

    const proposalObj = {
      id: cl.clusterId,
      clusterId: cl.clusterId,
      kind: cl.kind,
      title: woven.title,
      sig: woven.sig,
      thesisStatement: finalStatement,
      tags: woven.tags,
      loreScript: woven.loreScript,
      scoredSentence: woven.scoredSentence,
      focalNodes: cl.focalNodes,
      sharedAnchors: cl.sharedAnchors,
      tensionTokens: cl.tensionTokens,
      proposedEdges: cl.proposedEdges,
      confidence: woven.confidence,
      rationale: cl.rationale,
      wantTraceRef: cl.wantTraceRef ?? `synth:${cl.clusterId}`,
      mode: synthMode,
      createdAt: new Date().toISOString(),
    };

    rt.state.stagedSynthesisProposals.set(cl.clusterId, proposalObj);
    if (commitMode === 'commit') {
      const prom = promoteStagedSynthesisById(cl.clusterId, { observer });
      if (prom.ok) committed.push(prom);
    } else {
      staged.push(proposalObj);
    }
  }

  return {
    ok: true,
    discoveredClusters: clusters.length,
    staged,
    committed,
  };
}
