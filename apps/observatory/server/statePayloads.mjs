// @target: /apps/observatory/server/statePayloads.mjs | @lang: javascript
// @intent: Observatory state snapshot serialization, compact ingest payloads, and cached journal/world telemetry.
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { countNonEmptyLinesFast } from '../../../packages/core-store-json/dist/index.js';
import {
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  getCategoryForSig,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  stripShadowBoxText,
  unifyAttentionAndRspParameters,
  verifyJournalHashChain,
} from '../../../packages/core/dist/index.js';
import { OBSERVATORY_DIR } from './httpUtils.mjs';
import {
  AVAILABLE_SIGS,
  countRefineryRecords,
  errorStore,
  getActiveWorkspacePaths,
  resolveActiveDomainPack,
  rt,
  semanticIndex,
} from './runtimeState.mjs';
import {
  cardHasTbd,
  getActiveParsedWhispers,
  getFocalNuid,
  getHeartbeatSnapshot,
  isAuthorObserver,
} from './vaultSession.mjs';
import { getTaskWorkerSnapshot } from './taskWorker.mjs';
import {
  clampInt,
  getEffectiveYmirDirectives,
  getWhisperRunnerStatus,
} from './whispersAndInward.mjs';
export function getJournalVerificationCached() {
  const count = rt.state.engine.journal.count
    ? rt.state.engine.journal.count('default')
    : rt.state.engine.journal.list('default').length;
  const tailSlice = count > 0 ? rt.state.engine.journal.list('default', Math.max(0, count - 1)) : [];
  const headHash = tailSlice.length > 0 ? tailSlice[tailSlice.length - 1].hash : '';
  if (count === rt.cachedJournalCheck.count && headHash === rt.cachedJournalCheck.headHash) {
    return rt.cachedJournalCheck;
  }
  const events = rt.state.engine.journal.list('default');
  const res = verifyJournalHashChain(events);
  rt.cachedJournalCheck = { count: res.count, headHash, valid: res.valid };
  return rt.cachedJournalCheck;
}

export function buildWorldTelemetry() {
  const world = rt.state.engine.store.getWorld('default');
  const journalVerification = getJournalVerificationCached();
  const activeCards = Array.from(world.cards.values()).filter((c) => !c.deleted);
  const pendingProposals = rt.state.engine.queries.proposals.list({ status: 'pending' }).length;
  const tbdCount = rt.state.engine.queries.tbd.frontier({ observer: 'creator:odin', role: 'creator' }).length;
  return {
    scenarioId: 'vault',
    stage: rt.state.stage,
    tick: world.tick,
    authoringMode: world.settings.authoringMode,
    shadowEnabled: world.settings.shadowEnabled,
    timeMode: world.settings.timeMode,
    canonicalHash: rt.state.engine.queries.canonicalHash(),
    runtimeHash: rt.state.engine.queries.time.runtimeHash(),
    totalCards: activeCards.length,
    totalLinks: world.links.length,
    pendingProposals,
    tbdCount,
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
    romVaultMounted: Boolean(rt.state.romVaultStatus?.mounted),
  };
}

export const STATE_SUMMARY_CARD_CAP = 60;

export const STATE_SUMMARY_LINK_CAP = 80;

export const STATE_SUMMARY_TBD_CAP = 60;

export const STATE_SUMMARY_PROPOSAL_CAP = 60;

export const STATE_SUMMARY_RAW_TEXT_CAP = 8192;

export function stripShadowLinesFromPreview(rawText) {
  return stripShadowBoxText(String(rawText ?? ''));
}

export function formatStateCardSummary(c, activeDomainPack, previewMax = 240, options = {}) {
  const resolvedPack = c.fields?.domain_pack === 'science' || c.fields?.domain_pack === 'world'
    ? c.fields.domain_pack
    : activeDomainPack;
  const shouldMaskShadow = options?.maskShadow === true || options?.shadowEnabled === false;
  const rawPreview = String(c.content ?? '');
  const contentPreview = (shouldMaskShadow ? stripShadowLinesFromPreview(rawPreview) : rawPreview).slice(0, previewMax);
  return {
    nuid: c.nuid,
    title: c.title,
    sig: c.sig,
    category: c.fields?.domain_category || getCategoryForSig(c.sig, { domainPack: resolvedPack }),
    type: c.type,
    parentPlaceNuid: c.parentPlaceNuid ?? null,
    tags: [...c.tags],
    fieldCount: Object.keys(c.fields ?? {}).length,
    hasTbd: cardHasTbd(c),
    boundaryState: c.boundary?.state ?? 'open',
    contentPreview,
    version: c.version,
  };
}

export function buildStatePayload(observer = 'creator:odin', role = 'creator', options = {}) {
  const fullDump = options?.full === true;
  const world = rt.state.engine.store.getWorld('default');
  const focalNuid = getFocalNuid(world);
  rt.state.focalNuid = focalNuid;
  const focalRaw = world.cards.get(focalNuid);
  const actingForCreator = role === 'creator';
  const isRestrictedForNonCreator = (c) => {
    if (actingForCreator || !c) return false;
    const bState = c.boundary?.state ?? 'open';
    const clearance = c.boundary?.clearance ?? 'public';
    return (
      bState === 'sealed' ||
      bState === 'isolated' ||
      clearance === 'author-only' ||
      clearance === 'hidden' ||
      isCardHeimdallBoundaryRestricted(world, c)
    );
  };
  let focalVisible = rt.state.engine.queries.card.get({
    nuid: focalNuid,
    observer,
    role,
    actingForCreator,
  });
  if (isRestrictedForNonCreator(focalVisible)) {
    focalVisible = null;
  }
  const ctx = focalRaw && !isRestrictedForNonCreator(focalRaw)
    ? rt.state.engine.queries.context.loreContext({
      focalNuid,
      observer,
      role,
      actingForCreator,
      purpose: 'writing',
    })
    : { allowed: false, text: '' };
  const journalVerification = getJournalVerificationCached();

  const activeDomainPack = resolveActiveDomainPack();
  const visibleCardsRaw = rt.state.engine.queries.card
    .list({ observer, role, actingForCreator })
    .filter((c) => !isRestrictedForNonCreator(c));
  const visibleNuidSet = new Set(visibleCardsRaw.map((c) => c.nuid));
  const sigDistribution = {};
  let sealedNodeCount = 0;

  for (const c of visibleCardsRaw) {
    sigDistribution[c.sig] = (sigDistribution[c.sig] ?? 0) + 1;
    if (c.boundary?.state === 'sealed' || c.boundary?.state === 'isolated') {
      sealedNodeCount += 1;
    }
  }

  const cardLimit = fullDump
    ? visibleCardsRaw.length
    : clampInt(options?.cardLimit, 1, 500, STATE_SUMMARY_CARD_CAP);
  const cardsTruncated = !fullDump && visibleCardsRaw.length > cardLimit;
  const previewMax = fullDump || !cardsTruncated ? 240 : 120;

  let selectedRawCards = visibleCardsRaw;
  if (cardsTruncated) {
    const picked = [];
    const pickedSet = new Set();
    if (focalVisible && visibleNuidSet.has(focalVisible.nuid)) {
      picked.push(focalVisible);
      pickedSet.add(focalVisible.nuid);
    }
    for (const c of visibleCardsRaw) {
      if (picked.length >= cardLimit) break;
      if (pickedSet.has(c.nuid)) continue;
      picked.push(c);
      pickedSet.add(c.nuid);
    }
    selectedRawCards = picked;
  }

  const shadowEnabled = Boolean(world.settings?.shadowEnabled);
  const cards = selectedRawCards.map((c) => formatStateCardSummary(c, activeDomainPack, previewMax, { role, shadowEnabled }));
  const returnedCardSet = new Set(cards.map((c) => c.nuid));
  const focalCard = focalVisible ? formatStateCardSummary(focalVisible, activeDomainPack, 240, { role, shadowEnabled }) : null;

  const authorClearance = actingForCreator;
  const visibleLinksAll = world.links.filter((l) => {
    if (l.isSecret && !authorClearance) return false;
    const srcCard = world.cards.get(l.sourceNuid);
    const tgtCard = world.cards.get(l.targetNuid);
    if (srcCard?.deleted || tgtCard?.deleted) return false;
    if (authorClearance) return true;
    return visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid);
  });

  const linkLimit = fullDump
    ? visibleLinksAll.length
    : clampInt(options?.linkLimit, 0, 1000, STATE_SUMMARY_LINK_CAP);
  const linksTruncated = !fullDump && visibleLinksAll.length > linkLimit;
  let selectedLinks = visibleLinksAll;
  if (linksTruncated) {
    const prioritized = [];
    const usedIds = new Set();
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (l.sourceNuid === focalNuid || l.targetNuid === focalNuid) {
        prioritized.push(l);
        usedIds.add(l.id);
      }
    }
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (usedIds.has(l.id)) continue;
      if (returnedCardSet.has(l.sourceNuid) && returnedCardSet.has(l.targetNuid)) {
        prioritized.push(l);
        usedIds.add(l.id);
      }
    }
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (usedIds.has(l.id)) continue;
      prioritized.push(l);
      usedIds.add(l.id);
    }
    selectedLinks = prioritized;
  }
  const links = selectedLinks.map((l) => ({ ...l }));

  const allProposals = rt.state.engine.queries.proposals.list();
  const pendingProposals = allProposals.filter((p) => p.status === 'pending').length;
  const proposals =
    fullDump || allProposals.length <= STATE_SUMMARY_PROPOSAL_CAP
      ? allProposals
      : allProposals.slice(-STATE_SUMMARY_PROPOSAL_CAP);

  const tbdFrontierAll = rt.state.engine.queries.tbd.frontier({ observer, role, actingForCreator });
  const tbdFrontierTruncated = !fullDump && tbdFrontierAll.length > STATE_SUMMARY_TBD_CAP;
  const tbdFrontier = tbdFrontierTruncated ? tbdFrontierAll.slice(0, STATE_SUMMARY_TBD_CAP) : tbdFrontierAll;
  const changes = rt.state.engine.queries.changes
    .list({ includeUndone: true, observer, role, actingForCreator })
    .slice(-25)
    .reverse()
    .map((c) => ({
      changeId: c.changeId,
      batchId: c.batchId,
      seq: c.seq,
      actor: c.actor,
      mode: c.mode,
      tick: c.tick,
      command: c.command,
      status: c.status,
      touchedKeys: c.touchedKeys.slice(0, 12),
      allocatedNuids:
        !fullDump && Array.isArray(c.allocatedNuids) && c.allocatedNuids.length > 25
          ? c.allocatedNuids.slice(0, 25)
          : c.allocatedNuids,
    }));

  const mem = process.memoryUsage();
  const heapUsedMB = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;
  const heapTotalMB = Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10;
  const rssMB = Math.round((mem.rss / (1024 * 1024)) * 10) / 10;

  const branches = rt.state.lastSwarm
    ? rt.state.lastSwarm.branches.map((b) => ({
      branchId: b.branchId,
      name: b.name,
      actor: b.actor,
      selectedDriveId: b.selectedDriveId,
      selectedGoalId: b.selectedGoalId,
      planSteps: b.planSteps,
      planCost: b.planCost,
      score: b.score,
      synthesisProse: b.synthesisProse,
      corticalActivation: b.corticalActivation,
      branchCanonHash: b.branchCanonHash,
      changes: b.changes.map((c) => ({
        changeId: c.changeId,
        batchId: c.batchId,
        fieldDiffs: c.fieldDiffs,
        cardDiffs: c.cardDiffs.map((cd) => ({ nuid: cd.nuid, existedBefore: cd.existedBefore, existedAfter: cd.existedAfter })),
      })),
    }))
    : [];

  let hiddenFieldKeysCount = 0;
  for (const card of world.cards.values()) {
    if (card.deleted || !card.fieldMeta) continue;
    for (const meta of Object.values(card.fieldMeta)) {
      if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') {
        hiddenFieldKeysCount += 1;
      }
    }
  }

  const activePaths = getActiveWorkspacePaths();
  const vaultStatus = {
    exists: fs.existsSync(activePaths.vaultPath),
    hydratedFromVault: rt.personalVaultLoaded,
    path: path.relative(path.resolve(OBSERVATORY_DIR, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
    cards: actingForCreator ? Array.from(world.cards.values()).filter((c) => !c.deleted).length : visibleCardsRaw.length,
    links: actingForCreator ? world.links.length : visibleLinksAll.length,
    yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
    refineryCount: countRefineryRecords(),
    semanticIndexedCards: semanticIndex.size,
  };
  const heapCapMB = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024));
  const heapPct = heapCapMB > 0 ? Math.min(100, Math.round((heapUsedMB / heapCapMB) * 100)) : 0;
  const heapTier = heapPct >= 90 ? 'critical' : heapPct >= 80 ? 'warn' : 'safe';

  const allActiveWhispers = getActiveParsedWhispers();
  const visibleWhispers = actingForCreator
    ? allActiveWhispers.slice(0, 100)
    : allActiveWhispers
        .filter((w) => {
          if (w?.source === 'ymir' || w?.kind === 'ymir_proposal') return false;
          return !w?.targetNuid || visibleNuidSet.has(w.targetNuid);
        })
        .slice(0, 100);

  return {
    activeWorkspace: {
      id: rt.activeWorkspaceId,
      name: rt.activeWorkspaceManifest.name,
      subject: rt.activeWorkspaceManifest.subject,
      templateId: rt.activeWorkspaceManifest.templateId,
      lexiconMode: rt.activeWorkspaceManifest.lexiconMode,
      domainPack: activeDomainPack,
    },
    scenario: {
      id: 'vault',
      label: rt.activeWorkspaceManifest.name || 'Odin Personal Cognitive Vault',
      focalNuid: actingForCreator ? focalNuid : (focalVisible?.nuid ?? null),
      focalTitle: (actingForCreator ? focalRaw : focalVisible)?.title ?? 'Odin Core',
      secretField: '',
    },
    vaultStatus,
    romVault: rt.state.romVaultStatus ?? {
      mounted: false,
      romDir: null,
      cartridgeId: null,
      role: null,
      openedShards: [],
      indexedCardCount: 0,
      beaconCount: 0,
      walPath: null,
    },
    worldSettings: {
      authoringMode: world.settings.authoringMode,
      shadowEnabled: world.settings.shadowEnabled,
      timeMode: world.settings.timeMode,
    },
    stage: rt.state.stage,
    tick: world.tick,
    canonicalHash: rt.state.engine.queries.canonicalHash(),
    runtimeHash: rt.state.engine.queries.time.runtimeHash(),
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
    journalTail: rt.state.engine.journal
      .list('default', Math.max(0, journalVerification.count - 12))
      .slice(-12)
      .map((ev) => ({
        seq: ev.seq,
        type: ev.type,
        actor: ev.actor,
        tick: ev.tick,
        hash: ev.hash.slice(0, 12),
      })),
    observerView: {
      observer,
      role,
      allowed: ctx.allowed,
      secretVisible: authorClearance,
      hiddenFieldKeysCount: actingForCreator ? hiddenFieldKeysCount : 0,
      sealedNodeCount,
      focalFields: focalVisible?.fields ?? {},
      loreContextText:
        !fullDump && ctx.text.length > STATE_SUMMARY_RAW_TEXT_CAP
          ? ctx.text.slice(0, STATE_SUMMARY_RAW_TEXT_CAP)
          : ctx.text,
      loreContextTruncated: !fullDump && ctx.text.length > STATE_SUMMARY_RAW_TEXT_CAP,
    },
    stateMode: fullDump ? 'full' : 'summary',
    totalVisibleCards: visibleCardsRaw.length,
    cardsTruncated,
    totalVisibleLinks: visibleLinksAll.length,
    linksTruncated,
    totalTbdFrontier: tbdFrontierAll.length,
    tbdFrontierTruncated,
    rawTextTruncated: actingForCreator ? (!fullDump && rt.state.rawText.length > STATE_SUMMARY_RAW_TEXT_CAP) : false,
    focalCard,
    rawText: actingForCreator
      ? (fullDump ? rt.state.rawText : rt.state.rawText.slice(0, STATE_SUMMARY_RAW_TEXT_CAP))
      : '',
    textacy: actingForCreator && rt.state.textacy
      ? {
        sentenceCount: rt.state.textacy.sentenceCount,
        ingestion: rt.state.textacy.ingestion ?? null,
        svoTriples: rt.state.textacy.svoTriples ?? [],
        keyterms: (rt.state.textacy.keyterms ?? []).slice(0, 8),
        entities: (rt.state.textacy.entities ?? []).map((e) => ({ name: e.name, sig: e.sig, sigLabel: e.sigLabel, confidence: e.confidence })),
        loreScriptContext: rt.state.textacy.loreScriptContext ?? '',
      }
      : null,
    compression: rt.state.compression,
    sigDistribution,
    swarm: actingForCreator && rt.state.lastSwarm
      ? {
        mainCanonHashBefore: rt.state.lastSwarm.mainCanonHashBefore,
        mainCanonHashAfter: rt.state.lastSwarm.mainCanonHashAfter,
        winnerBranchId: rt.state.lastSwarm.winner?.branchId ?? null,
        marginOverRunnerUp: rt.state.lastSwarm.marginOverRunnerUp,
        recommendAutoCherryPick: rt.state.lastSwarm.recommendAutoCherryPick,
        branches,
      }
      : null,
    lastCherryPick: actingForCreator ? rt.state.lastCherryPick : null,
    lastFork: actingForCreator ? rt.state.lastFork : null,
    mergedBatches: actingForCreator ? rt.state.mergedBatches : [],
    lastSynthesis: actingForCreator ? rt.state.lastSynthesis : null,
    cards,
    links,
    proposals: actingForCreator ? proposals : [],
    tbdFrontier,
    changes,
    yggdrasilHistory: actingForCreator
      ? rt.state.yggdrasilHistory.slice(0, 20).map((h) =>
        fullDump
          ? h
          : {
            ...h,
            importedCount: Array.isArray(h?.importedNuids) ? h.importedNuids.length : (h?.importedCount ?? 0),
            importedNuids: Array.isArray(h?.importedNuids) ? h.importedNuids.slice(0, 25) : [],
          },
      )
      : [],
    lastYggdrasilPlan: actingForCreator ? rt.state.lastYggdrasilPlan : null,
    lastSelfTest: rt.state.lastSelfTest,
    trainingTrajectoryCount: rt.state.trainingTrajectories.length,
    lastGraphWalk: rt.state.lastGraphWalk,
    lastBenchmark: rt.state.lastBenchmark,
    lastGraphWalkView: rt.state.lastGraphWalkView,
    lastNornLearningRun: rt.state.lastNornLearningRun,
    pipelineTrace: actingForCreator ? rt.state.pipelineTrace.slice(0, 40) : [],
    errorCounts: errorStore.counts(),
    recentErrors: actingForCreator ? errorStore.list().slice(0, 20) : [],
    whispers: visibleWhispers,
    whisperRunner: actingForCreator
      ? getWhisperRunnerStatus()
      : (() => {
        const wr = getWhisperRunnerStatus();
        return {
          running: Boolean(wr?.running),
          inFlight: Boolean(wr?.inFlight),
          queueCount: 0,
        };
      })(),
    taskWorker: getTaskWorkerSnapshot(),
    mountedCartridges: rt.state.mountedCartridges
      ? rt.state.mountedCartridges.list().map((m) => ({
        id: m.id,
        name: m.name,
        license: m.license,
        credits: m.credits,
        versionTag: m.versionTag,
        subject: m.subject,
        mountedAt: m.mountedAt,
        cardCount: m.mountedCardNuids.length,
        linkCount: m.mountedLinkIds.length,
        aliasCount: m.mountedAliasNuids.length,
        overlapCount: m.overlapCount,
      }))
      : [],
    availableSigs: AVAILABLE_SIGS,
    cognitiveOrgans: actingForCreator
      ? (() => {
        const ySnap = rt.state.ymirOrgan.getStateSnapshot();
        const yOverlay = rt.state.ymirOrgan.getVersionedOverlay();
        const calSnap = rt.state.ymirCalibrationTally.getSnapshot();
        const calDrive = rt.state.ymirCalibrationTally.computeCalibrationGapDrive();
        const cortexTelemetry = rt.state.situationalCortex.getTelemetry();
        return {
          ymir: {
            ...ySnap,
            overlayCounts: {
              pending: yOverlay.filter((e) => e.approvalState === 'pending').length,
              approved: yOverlay.filter((e) => e.approvalState === 'approved').length,
              dismissed: yOverlay.filter((e) => e.approvalState === 'dismissed').length,
            },
            lessonCount: rt.state.ymirOrgan.getLessonDiary().length,
            thoughtCount: rt.state.ymirOrgan.getThoughtLog().length,
            replayHash: rt.state.ymirOrgan.computeReplayHash(),
            calibration: {
              totalSamples: calSnap.totalSamples,
              brierMilli: calSnap.brierMilli,
              eceMilli: calSnap.eceMilli,
              gapDriveMilli: calDrive.intensityMilli,
              traceReason: calDrive.traceReason,
              overconfidentTier: calDrive.overconfidentTier,
            },
          },
          cortex: {
            ...cortexTelemetry,
            auditDiskLines: activePaths.cortexAuditPath ? countNonEmptyLinesFast(activePaths.cortexAuditPath) : 0,
          },
          rsp: {
            stressMilli: rt.state.heartbeat?.lastRspStressMilli ?? 0,
            dominantTag: rt.state.heartbeat?.lastRspDominantTag ?? 'neutral',
            focalNuid: rt.state.heartbeat?.lastFocalNuid ?? focalNuid,
          },
          promiseBook: {
            maxWantShareMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxWantShareMilli,
            proposalBudget: DEFAULT_IMMUTABLE_PROMISE_BOOK.proposalBudget,
            maxHabitStepMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxHabitStepMilli,
            fitCapMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.fitCapMilli,
            fitStepMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.fitStepMilli,
            hebbCeilingMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.hebbCeilingMilli,
            maxSprouts: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxSprouts,
            maxContexts: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxContexts,
            maxFitEntries: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxFitEntries,
            forbidCanonDirectWrite: DEFAULT_IMMUTABLE_PROMISE_BOOK.forbidCanonDirectWrite,
            forbidWeightMilliMutation: DEFAULT_IMMUTABLE_PROMISE_BOOK.forbidWeightMilliMutation,
          },
          sleepImmuneGate: {
            quarantineModelArtifacts: true,
            separateSleepRevisions: true,
            domainPack: activeDomainPack,
            lexiconMode: rt.activeWorkspaceManifest.lexiconMode ?? 'seeded-9pos',
          },
          appliedDirectives: rt.state.ymirAppliedDirectives ?? [],
          effectiveDirectives: getEffectiveYmirDirectives(),
          habitOverlay: {
            conceptCount: rt.state.conceptHabitOverlay?.getKeys?.().length ?? 0,
            snapshotHash: rt.state.conceptHabitOverlay?.snapshotHash?.() ?? '00000000',
            logCount: rt.state.conceptHabitOverlay?.getWeightChangeLog?.().length ?? 0,
          },
          extrapolation: rt.state.extrapolationLedger?.getStats?.() ?? { open: 0, confirmed: 0, refuted: 0, total: 0 },
          episodicDecay: rt.state.lastEpisodicDecayReport,
          runeDescent: rt.state.lastRuneDescentReport,
          salienceAttention: unifyAttentionAndRspParameters({
            ambientEnergyMilli: Math.max(200, 650 - Math.trunc((rt.state.heartbeat?.lastRspStressMilli ?? 0) / 4)),
            dropThresholdMilli: getEffectiveYmirDirectives().rumorTbdSinkMilli ?? 350,
            overlayDeltaMilli: 0,
          }),
          tagBehaviors: {
            count: DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags().length,
            tags: DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags(),
          },
        };
      })()
      : null,
    systemHealth: {
      heapUsedMB,
      heapTotalMB,
      rssMB,
      heapCapMB,
      heapPct,
      heapTier,
      uptimeSec: Math.round(process.uptime()),
      totalCards: visibleCardsRaw.length,
      totalLinks: visibleLinksAll.length,
      pendingProposals: actingForCreator ? pendingProposals : 0,
      tbdCount: tbdFrontierAll.length,
      activeWhispers: actingForCreator ? allActiveWhispers.length : visibleWhispers.length,
      journalValid: journalVerification.valid,
      journalCount: journalVerification.count,
      yggdrasilSynsets: vaultStatus.yggdrasilSynsets,
      refineryCount: vaultStatus.refineryCount,
      heartbeat: getHeartbeatSnapshot(),
    },
  };
}

export function buildCompactIngestState(observer = 'creator:odin', role = 'creator') {
  const world = rt.state.engine.store.getWorld('default');
  const activeDomainPack = resolveActiveDomainPack();
  const journalVerification = getJournalVerificationCached();
  let visibleCardCount = 0;
  for (const card of world.cards.values()) {
    if (!card.deleted) visibleCardCount += 1;
  }
  const activePaths = getActiveWorkspacePaths();
  return {
    lightweight: true,
    activeWorkspace: {
      id: rt.activeWorkspaceId,
      name: rt.activeWorkspaceManifest.name,
      subject: rt.activeWorkspaceManifest.subject,
      templateId: rt.activeWorkspaceManifest.templateId,
      lexiconMode: rt.activeWorkspaceManifest.lexiconMode,
      domainPack: activeDomainPack,
    },
    vaultStatus: {
      exists: fs.existsSync(activePaths.vaultPath),
      hydratedFromVault: rt.personalVaultLoaded,
      path: path.relative(path.resolve(OBSERVATORY_DIR, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
      cards: visibleCardCount,
      links: world.links.length,
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      refineryCount: countRefineryRecords(),
      semanticIndexedCards: semanticIndex.size,
    },
    stage: rt.state.stage,
    observer,
    role,
    tick: world.tick,
    canonicalHash: rt.state.engine.queries.canonicalHash(),
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
    compression: rt.state.compression,
    textacy: rt.state.textacy,
    systemHealth: {
      totalCards: visibleCardCount,
      totalLinks: world.links.length,
      journalValid: journalVerification.valid,
      journalCount: journalVerification.count,
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      refineryCount: countRefineryRecords(),
      activeWhispers: getActiveParsedWhispers().length,
      heartbeat: getHeartbeatSnapshot(),
    },
  };
}
