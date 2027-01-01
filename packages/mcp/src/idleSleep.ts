// @target: /packages/mcp/src/idleSleep.ts | @lang: typescript | @theory: Adaptive Idle Sleep Consolidation & Stage-Only Autonomy
// @intent: Shared prose-only Yggdrasil gap scanner and activity-debounced Nótt idle sleep scheduler for MCP sessions (propose-only Ymir + stage-review Sleep + Norn wakeup queue, zero silent canon mutation).

import {
  buildWakeUpActionQueueFromWorld,
  getDomainGeneralGapQuestion,
  resolvePantheonOrganToggles,
  runCoreSleepCycleStep,
  type CoreCardRecord,
  type ObserverRole,
  type SleepConsolidationReceipt,
} from '@workspace/core';
import { extractCompoundConceptCandidates } from '@workspace/linguistics';
import type { OdinMcpSession } from './headlessSession';
import {
  runRatatoskrMyceliumRebalance,
  runValkyrieSelfEvolutionPass,
} from './gladsheimBlackboard';
import { canDirectlyCommitCanon } from './security';

const ROOT_ANCHOR_ID = 'ODIN-RUNE-ROOT-FE-SYD';

export const DEFAULT_IDLE_SLEEP_MS = 60_000;
export const DEFAULT_IDLE_REPEAT_MS = 300_000;
export const DEFAULT_IDLE_MAX_CYCLES = 3;
export const DEFAULT_IDLE_HEAP_SOFT_LIMIT_MB = 76;
export const DEFAULT_IDLE_SCAN_CARDS = 15;
export const DEFAULT_IDLE_MAX_ACTIONS = 10;

export interface ProseGapScanOptions {
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly actingForCreator?: boolean;
  readonly maxCards?: number;
  readonly cursorOffset?: number;
}

export interface ProseGapScanResult {
  readonly cardsScanned: number;
  readonly newWhispersAdded: number;
  readonly nextCursorOffset: number;
  readonly totalProseCards: number;
}

export function isCodeStructureCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  if (sig === 'MOD' || sig === 'TEC') return true;
  return (card.tags ?? []).includes('ast-ear');
}

/**
 * Scan visible prose/doc cards (skipping raw AST-Ear MOD/TEC code cards) with CONtextacy
 * and record non-duplicate `whisper:lex:*` entries into `world.whispers`.
 */
export function scanVisibleProseWhispers(
  session: OdinMcpSession,
  options: ProseGapScanOptions = {},
): ProseGapScanResult {
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const lexicon = session.getLexicon();
  const role: ObserverRole = options.role ?? session.security.maxRole;
  const observer = options.observer ?? session.security.defaultObserver;
  const actingForCreator = options.actingForCreator ?? role === 'creator';

  const visibleCards = engine.queries.card
    .list({ worldId, observer, role, actingForCreator })
    .filter((c) => c.nuid !== ROOT_ANCHOR_ID && !c.deleted);

  const proseCards = visibleCards.filter((c) => !isCodeStructureCard(c));
  const totalProseCards = proseCards.length;
  if (totalProseCards === 0) {
    return { cardsScanned: 0, newWhispersAdded: 0, nextCursorOffset: 0, totalProseCards: 0 };
  }

  const existingCardTitles = proseCards.map((c) => c.title).filter(Boolean);
  const maxCards = Math.max(1, Math.min(totalProseCards, Math.trunc(options.maxCards ?? 30)));
  const start = ((Math.trunc(options.cursorOffset ?? 0) % totalProseCards) + totalProseCards) % totalProseCards;

  let newWhispersAdded = 0;
  for (let i = 0; i < maxCards; i += 1) {
    const c = proseCards[(start + i) % totalProseCards];
    const body = session.readCardBoxContent(c, observer, role);
    if (!body || !body.trim()) continue;
    const compounds = extractCompoundConceptCandidates(body, {
      lexicon,
      maxCompounds: 3,
      existingCardTitles,
    });
    for (const cand of compounds) {
      const term = cand.phrase.toLowerCase();
      const wid = `whisper:lex:${term.replace(/\s+/g, '_')}`;
      if (!world.whispers.has(wid)) {
        world.whispers.set(wid, {
          id: wid,
          targetNuid: c.nuid,
          message: getDomainGeneralGapQuestion('CPT', term),
          actor: 'yggdrasil:mcp-scanner',
          tick: world.tick,
          dismissed: false,
        });
        newWhispersAdded += 1;
      }
    }
  }

  const nextCursorOffset = (start + maxCards) % totalProseCards;
  return {
    cardsScanned: maxCards,
    newWhispersAdded,
    nextCursorOffset,
    totalProseCards,
  };
}

export interface IdleSleepOptions {
  readonly enabled?: boolean;
  readonly idleAfterMs?: number;
  readonly repeatIntervalMs?: number;
  readonly maxCyclesPerIdle?: number;
  readonly heapSoftLimitMb?: number;
  readonly maxScanCardsPerCycle?: number;
  readonly maxSleepActions?: number;
}

export type IdleSleepState = 'disabled' | 'awake' | 'sleeping' | 'resting' | 'closed';

export interface IdleSleepStatus {
  readonly enabled: boolean;
  readonly state: IdleSleepState;
  readonly idleAfterMs: number;
  readonly repeatIntervalMs: number;
  readonly maxCyclesPerIdle: number;
  readonly cyclesThisIdle: number;
  readonly cyclesCompleted: number;
  readonly lastTrigger: 'idle_timer' | 'manual' | null;
  readonly lastSkippedReason: string | null;
  readonly lastCycleAtMs: number | null;
  readonly lastNewWhispers: number;
  readonly lastStagedCount: number;
  readonly lastYmirMood: string | null;
  readonly lastWakeUpCount: number;
  readonly lastSleipnirRuleCount: number;
  readonly lastReflexTokensSaved: number;
  readonly lastNiflheimCooledBeacons: number;
  readonly lastValkyrieStagedConcepts: number;
  readonly lastCrossBoxBridges: number;
  readonly lastRatatoskrTransfers: number;
  readonly lastDiscoveredWords: number;
  readonly lastHelheimColdCards: number;
  readonly lastReceiptDigest: string | null;
}

export interface IdleSleepScheduler {
  touchActivity(): void;
  runCycleNow(trigger?: 'idle_timer' | 'manual'): IdleSleepStatus;
  getStatus(): IdleSleepStatus;
  getLastConsolidationReceipt(): { receipt: SleepConsolidationReceipt; role: ObserverRole } | null;
  setLastConsolidationReceipt(entry: { receipt: SleepConsolidationReceipt; role: ObserverRole }): void;
  close(): void;
}

export function createIdleSleepScheduler(
  session: OdinMcpSession,
  options: IdleSleepOptions = {},
): IdleSleepScheduler {
  const enabled = Boolean(options.enabled) && !session.security.readOnly;
  const idleAfterMs = Math.max(20, Math.trunc(options.idleAfterMs ?? DEFAULT_IDLE_SLEEP_MS));
  const repeatIntervalMs = Math.max(20, Math.trunc(options.repeatIntervalMs ?? DEFAULT_IDLE_REPEAT_MS));
  const maxCyclesPerIdle = Math.max(1, Math.min(20, Math.trunc(options.maxCyclesPerIdle ?? DEFAULT_IDLE_MAX_CYCLES)));
  const heapSoftLimitBytes = Math.max(32, options.heapSoftLimitMb ?? DEFAULT_IDLE_HEAP_SOFT_LIMIT_MB) * 1024 * 1024;
  const maxScanCardsPerCycle = Math.max(1, Math.min(50, Math.trunc(options.maxScanCardsPerCycle ?? DEFAULT_IDLE_SCAN_CARDS)));
  const maxSleepActions = Math.max(1, Math.min(50, Math.trunc(options.maxSleepActions ?? DEFAULT_IDLE_MAX_ACTIONS)));

  let closed = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let state: IdleSleepState = enabled ? 'awake' : 'disabled';
  let cyclesThisIdle = 0;
  let cyclesCompleted = 0;
  let scanCursorOffset = 0;
  let sinceChangeCursor = 0;
  let lastTrigger: 'idle_timer' | 'manual' | null = null;
  let lastSkippedReason: string | null = null;
  let lastCycleAtMs: number | null = null;
  let lastNewWhispers = 0;
  let lastStagedCount = 0;
  let lastYmirMood: string | null = null;
  let lastWakeUpCount = 0;
  let lastSleipnirRuleCount = 0;
  let lastReflexTokensSaved = 0;
  let lastNiflheimCooledBeacons = 0;
  let lastValkyrieStagedConcepts = 0;
  let lastCrossBoxBridges = 0;
  let lastRatatoskrTransfers = 0;
  let lastDiscoveredWords = 0;
  let lastHelheimColdCards = 0;
  let lastReceiptEntry: { receipt: SleepConsolidationReceipt; role: ObserverRole } | null = null;

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const getStatus = (): IdleSleepStatus => ({
    enabled,
    state,
    idleAfterMs,
    repeatIntervalMs,
    maxCyclesPerIdle,
    cyclesThisIdle,
    cyclesCompleted,
    lastTrigger,
    lastSkippedReason,
    lastCycleAtMs,
    lastNewWhispers,
    lastStagedCount,
    lastYmirMood,
    lastWakeUpCount,
    lastSleipnirRuleCount,
    lastReflexTokensSaved,
    lastNiflheimCooledBeacons,
    lastValkyrieStagedConcepts,
    lastCrossBoxBridges,
    lastRatatoskrTransfers,
    lastDiscoveredWords,
    lastHelheimColdCards,
    lastReceiptDigest: lastReceiptEntry?.receipt.outputDigest ?? null,
  });

  const armTimer = (delayMs: number): void => {
    clearTimer();
    if (!enabled || closed || session.security.readOnly) return;
    timer = setTimeout(() => {
      timer = null;
      if (closed) return;
      runCycleNow('idle_timer');
      if (closed) return;
      if (cyclesThisIdle < maxCyclesPerIdle) {
        armTimer(repeatIntervalMs);
      } else {
        state = 'resting';
      }
    }, delayMs);
    timer.unref();
  };

  const runCycleNow = (trigger: 'idle_timer' | 'manual' = 'manual'): IdleSleepStatus => {
    if (closed || running) {
      return getStatus();
    }
    lastTrigger = trigger;
    if (session.security.readOnly) {
      lastSkippedReason = 'read_only';
      return getStatus();
    }
    const activeJob = session.jobs.listJobs().some((j) => j.status === 'running' || j.status === 'queued');
    if (activeJob) {
      lastSkippedReason = 'active_job';
      return getStatus();
    }
    if (process.memoryUsage().heapUsed > heapSoftLimitBytes) {
      lastSkippedReason = 'heap_guard';
      return getStatus();
    }

    running = true;
    const prevState = state;
    state = 'sleeping';
    lastSkippedReason = null;

    try {
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const role: ObserverRole = session.security.maxRole;
      const observer = session.security.defaultObserver;
      const actingForCreator = role === 'creator';

      // A. Yggdrasil prose/doc scan (never scans AST-Ear MOD/TEC code cards).
      let newWhispersAdded = 0;
      if (canDirectlyCommitCanon(role, false)) {
        const scanRes = scanVisibleProseWhispers(session, {
          observer,
          role,
          actingForCreator,
          maxCards: maxScanCardsPerCycle,
          cursorOffset: scanCursorOffset,
        });
        scanCursorOffset = scanRes.nextCursorOffset;
        newWhispersAdded = scanRes.newWhispersAdded;
      }

      // B. Ymir propose_only mood/want FSM step.
      const visibleCards = engine.queries.card
        .list({ worldId, observer, role, actingForCreator })
        .filter((c) => c.nuid !== ROOT_ANCHOR_ID && !c.deleted);
      const activeWhispers = [...world.whispers.values()].filter((w) => {
        if (w.dismissed) return false;
        if (actingForCreator) return true;
        if (!w.targetNuid) return true;
        return Boolean(session.findVisibleCardByRef(w.targetNuid, observer, role));
      });
      const tbdCards = visibleCards.filter((c) => {
        const st = String(c.fields?.status ?? '').toLowerCase();
        if (st === 'tbd') return true;
        let body = typeof c.content === 'string' ? c.content : '';
        if (!body && typeof c.fields?.contentRef === 'string' && c.fields.contentRef.trim().length > 0) {
          try {
            body = session.readCardBoxContent(c, observer, role);
          } catch {
            body = typeof c.fields?.summary === 'string' ? c.fields.summary : '';
          }
        }
        if (body.includes('[TBD')) return true;
        return Object.values(c.fields ?? {}).some((v) => typeof v === 'string' && v.includes('[TBD'));
      });
      const disputedCards = visibleCards.filter(
        (c) => String(c.fields?.status ?? '').toLowerCase() === 'disputed',
      );
      const calSnap = session.crucible.calibrationTally.getSnapshot();
      const ymir = session.getYmirOrgan();
      const curiosity = Math.min(1000, activeWhispers.length * 140 + tbdCards.length * 120);
      const hasConflictWhisper = activeWhispers.some((w) => /conflict|contradict|disput/i.test(w.message));
      const coherence = Math.min(1000, disputedCards.length * 250 + (hasConflictWhisper ? 200 : 0));
      const noOpenGaps =
        activeWhispers.length === 0 &&
        tbdCards.length === 0 &&
        disputedCards.length === 0 &&
        calSnap.eceMilli === 0;
      const rest = Math.min(1000, ymir.proposalsUsed * 250 + (noOpenGaps ? 700 : 50));
      const traces: Array<{
        id: string;
        drive: 'curiosity' | 'coherence' | 'rest' | 'calibration_gap';
        intensityMilli: number;
        traceRef: string;
        evidenceSummary: string;
      }> = [];
      for (let i = 0; i < Math.min(4, activeWhispers.length); i += 1) {
        const w = activeWhispers[i];
        traces.push({
          id: `want_whisper_${i + 1}`,
          drive: /conflict|contradict|disput/i.test(w.message) ? 'coherence' : 'curiosity',
          intensityMilli: Math.min(950, 420 + (w.message.length % 180)),
          traceRef: w.id,
          evidenceSummary: w.message,
        });
      }
      for (let i = 0; i < Math.min(3, tbdCards.length); i += 1) {
        const card = tbdCards[i];
        traces.push({
          id: `want_tbd_${i + 1}`,
          drive: 'curiosity',
          intensityMilli: Math.min(900, 450 + i * 50),
          traceRef: `tbd:${card.nuid}`,
          evidenceSummary: `Unresolved [TBD] on ${card.title}`,
        });
      }
      for (let i = 0; i < Math.min(2, disputedCards.length); i += 1) {
        const card = disputedCards[i];
        traces.push({
          id: `want_disputed_${i + 1}`,
          drive: 'coherence',
          intensityMilli: Math.min(950, 600 + i * 50),
          traceRef: `disputed:${card.nuid}`,
          evidenceSummary: `Disputed status on ${card.title}`,
        });
      }
      if (calSnap.eceMilli > 0) {
        traces.push({
          id: 'want_calibration_ece',
          drive: 'calibration_gap',
          intensityMilli: Math.min(1000, calSnap.eceMilli),
          traceRef: `ece:${calSnap.eceMilli}`,
          evidenceSummary: `Crucible ECE calibration gap=${calSnap.eceMilli} milli`,
        });
      }
      ymir.stepMood({ curiosity, coherence, rest, calibration_gap: calSnap.eceMilli }, traces);
      lastYmirMood = ymir.mood;

      // C. Nótt CPU Sleep consolidation strictly in stage-review mode (never mutates main canon).
      const sleepRes = runCoreSleepCycleStep({
        engine,
        worldId,
        lexicon: session.getLexicon(),
        beliefLedger: session.getBeliefLedger(),
        commitPolicy: 'stage-review',
        incremental: true,
        sinceChangeCursor,
        maxActionsPerCycle: maxSleepActions,
        observer: 'odin:idle-sleep',
        role,
        readCardContent: (card) => session.readCardBoxContent(card, observer, role),
        organToggles: resolvePantheonOrganToggles(process.env),
        ...(session.getEchoCooling ? { echoCooling: session.getEchoCooling() } : {}),
        ...(session.getBehavioralControlState ? { behavioralControl: session.getBehavioralControlState() } : {}),
      });
      lastReceiptEntry = { receipt: sleepRes.consolidationReceipt, role };
      if (sleepRes.behavioralDecision?.nextState && session.setBehavioralControlState) {
        session.setBehavioralControlState(sleepRes.behavioralDecision.nextState);
      }
      sinceChangeCursor = sleepRes.incremental?.changeCursorAfter ?? world.changes.length;
      lastStagedCount = sleepRes.stagedCount;

      // D. Refresh Norn wakeup queue snapshot count.
      const wakeUp = buildWakeUpActionQueueFromWorld(world, { observer, role, limit: 12 });
      lastWakeUpCount = wakeUp.length;

      // E. Zero-LLM reflex mining (Template Mining + Forseti NCD + Bifröst Optics + Slime-Mold).
      const reflexRegistry = session.getSleipnirRegistry?.();
      if (reflexRegistry && canDirectlyCommitCanon(role, false)) {
        const reflexReport = reflexRegistry.mineFromWorld(engine, worldId, observer, role);
        lastSleipnirRuleCount = reflexReport.activeRuleCount;
        lastReflexTokensSaved = reflexRegistry.getMetrics().estimatedLlmTokensSaved;
      }

      // F. Niflheim EchoStateReservoir foreground beacon cooling (never decays FactArena truth).
      const echoCooling = session.getEchoCooling?.();
      const primaryRom = session.getCartridgeConsole?.().getCartridge('primary');
      if (echoCooling && primaryRom) {
        const beacons = primaryRom.getPinnedLod2Beacons().map((b) => ({
          chunkId: b.chunkId,
          heatMilli: b.heatMilli,
        }));
        const cooled = echoCooling.coolBeaconList(beacons, 1);
        lastNiflheimCooledBeacons = cooled.cooledCount;
      }

      // G. Zero-LM 6-Valkyrie concept pass & cross-box structural bridge discovery (stage-only).
      if (canDirectlyCommitCanon(role, false)) {
        const evo = runValkyrieSelfEvolutionPass(session, {
          observer,
          role,
          actingForCreator,
          maxCards: Math.min(12, maxScanCardsPerCycle),
          runSandbox: false,
        });
        lastValkyrieStagedConcepts = evo.stagedConcepts.length;
        lastCrossBoxBridges = evo.crossBoxBridges.length;
        lastDiscoveredWords = evo.discoveredWords.length;
      }

      // H. Ratatoskr Mycelium shard trust & verification-bandwidth rebalance.
      if (primaryRom) {
        const rebal = runRatatoskrMyceliumRebalance(session, role);
        lastRatatoskrTransfers = rebal.transfers.length;
      }

      // I. Colander cold-storage telemetry (auto-evicts strictly under extreme heap pressure on large vaults).
      const colander = session.getHelheimPager?.();
      if (colander) {
        let colStatus = colander.getStatus(engine, worldId);
        if (
          canDirectlyCommitCanon(role, false) &&
          !session.security.readOnly &&
          process.memoryUsage().heapUsed > heapSoftLimitBytes * 0.9 &&
          colStatus.hotCardCount > 2500
        ) {
          colander.evictToHelheim(engine, { worldId, maxHotCards: 2000 });
          colStatus = colander.getStatus(engine, worldId);
        }
        lastHelheimColdCards = colStatus.coldCardCount;
      }

      lastNewWhispers = newWhispersAdded;
      lastCycleAtMs = Date.now();
      cyclesCompleted += 1;
      if (trigger === 'idle_timer') {
        cyclesThisIdle += 1;
      }

      if (newWhispersAdded > 0) {
        session.persistVault();
      }
    } catch (err) {
      lastSkippedReason = err instanceof Error ? `error:${err.message}` : 'error:unknown';
    } finally {
      running = false;
      if (!closed) {
        state = trigger === 'idle_timer' && cyclesThisIdle >= maxCyclesPerIdle
          ? 'resting'
          : enabled
            ? 'awake'
            : prevState;
      }
    }
    return getStatus();
  };

  const touchActivity = (): void => {
    if (closed) return;
    cyclesThisIdle = 0;
    if (!enabled) {
      state = 'disabled';
      return;
    }
    state = 'awake';
    armTimer(idleAfterMs);
  };

  const close = (): void => {
    closed = true;
    state = 'closed';
    clearTimer();
  };

  if (enabled) {
    armTimer(idleAfterMs);
  }

  return {
    touchActivity,
    runCycleNow,
    getStatus,
    getLastConsolidationReceipt: () => lastReceiptEntry,
    setLastConsolidationReceipt(entry) {
      lastReceiptEntry = entry;
    },
    close,
  };
}
