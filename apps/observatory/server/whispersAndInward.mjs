// @target: /apps/observatory/server/whispersAndInward.mjs | @lang: javascript
// @intent: Whisper queue grouping, Ymir organ steps, inward memory lookup, and deterministic gap harvesters.
import {
  buildYmirLoreScriptDraft,
  discoverSynthesizableClusters,
  filterCardForObserver,
  filterMemoriesForObserver,
  formatConceptId,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  isReservedSigOrSystemRef,
  isSystemProtectedCard,
  scanLexicalSeedAndGlossGaps,
} from '../../../packages/core/dist/index.js';
import {
  getLoopbackLmMutexStatus,
  segmentProseSentences,
  synthesizeCuriosityQuestion,
} from '../../../packages/linguistics/dist/index.js';
import { runYmirDraftInSandbox } from '../../../packages/swarm/dist/index.js';
import {
  EXTRA_NON_CONTENT_WORDS,
  isLikelyTypoOfKnownWord,
  stripContractionsForScan,
} from '../chatLoop.mjs';
import { listSourceBoxes } from '../sourceBoxes.mjs';
import { listTaskCards } from '../taskRunner.mjs';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  DEFAULT_WHISPER_HEAP_GUARD_MB,
  rt,
  whisperRunner,
} from './runtimeState.mjs';
import {
  CHAT_STOPWORDS,
  escapeWhisperAttr,
  findCardByRef,
  getActiveParsedWhispers,
  isAuthorObserver,
  parseWhisperRecord,
  slugifyToken,
} from './vaultSession.mjs';
export const WHISPER_SAFETY = {
  maxActiveWhispers: 150,
  minCooldownMs: 1500,
  maxCooldownMs: 30_000,
  defaultCooldownMs: 3500,
  maxPerRunCap: 25,
  defaultMaxPerRun: 5,
  heapGuardMb: DEFAULT_WHISPER_HEAP_GUARD_MB,
  maxConsecutiveErrors: 2,
};

export function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const WHISPER_GROUP_DEFINITIONS = [
  {
    key: 'fact_check',
    label: '1. Fact-Checks & Contradictions',
    shortLabel: 'Fact-Checks',
    color: 'crimson',
    kinds: ['contradiction'],
    defaultOrder: 1,
  },
  {
    key: 'sig_questions',
    label: '2. SIG & [TBD] Card Questions',
    shortLabel: 'SIG & [TBD]',
    color: 'gold',
    kinds: ['missing_sig_field', 'tbd_field'],
    defaultOrder: 2,
  },
  {
    key: 'unlinked_mention',
    label: '3. Unlinked [[Entity]] Mentions',
    shortLabel: 'Unlinked',
    color: 'safe',
    kinds: ['unlinked_mention'],
    defaultOrder: 3,
  },
  {
    key: 'lexical_gap',
    label: '4. Lexical Concept Gaps (Words)',
    shortLabel: 'Lexical Gaps',
    color: 'cyan',
    kinds: ['lexical_gap'],
    defaultOrder: 4,
  },
  {
    key: 'synset_enrichment',
    label: '5. Synset & Seed Enrichments',
    shortLabel: 'Synsets',
    color: 'teal',
    kinds: ['synset_enrichment'],
    defaultOrder: 5,
  },
];

export function classifyWhisperGroupKey(w) {
  if (w.kind === 'contradiction' || w.stagedProposal?.factCheckStatus) return 'fact_check';
  if (w.kind === 'missing_sig_field' || w.kind === 'tbd_field') return 'sig_questions';
  if (w.kind === 'synset_enrichment') return 'synset_enrichment';
  if (w.kind === 'lexical_gap') return 'lexical_gap';
  if (w.kind === 'unlinked_mention') return 'unlinked_mention';
  return 'lexical_gap';
}

export function buildGroupedWhisperQueue(rawWhispers = null) {
  const whispers = rawWhispers ?? getActiveParsedWhispers();
  const enabledSet = new Set(
    Array.isArray(whisperRunner.enabledGroups) && whisperRunner.enabledGroups.length > 0
      ? whisperRunner.enabledGroups
      : WHISPER_GROUP_DEFINITIONS.map((g) => g.key),
  );
  const orderList =
    Array.isArray(whisperRunner.groupOrder) && whisperRunner.groupOrder.length > 0
      ? whisperRunner.groupOrder
      : WHISPER_GROUP_DEFINITIONS.map((g) => g.key);
  const pinnedList = Array.isArray(whisperRunner.pinnedWhisperIds) ? whisperRunner.pinnedWhisperIds : [];
  const pinnedRank = new Map(pinnedList.map((id, idx) => [id, idx]));

  const groupMap = new Map();
  for (const def of WHISPER_GROUP_DEFINITIONS) {
    const orderIdx = orderList.indexOf(def.key);
    groupMap.set(def.key, {
      ...def,
      enabled: enabledSet.has(def.key),
      order: orderIdx === -1 ? def.defaultOrder : orderIdx + 1,
      totalCount: 0,
      queuedCount: 0,
      stagedCount: 0,
      deferredCount: 0,
      items: [],
    });
  }

  const stagedQueue = [];
  const deferredQueue = [];
  const worldForRevision = rt.state?.engine?.store?.getWorld('default') ?? null;
  const currentLinkCount = worldForRevision ? worldForRevision.links.length : 0;

  for (const w of whispers) {
    const gKey = classifyWhisperGroupKey(w);
    const grp = groupMap.get(gKey) ?? groupMap.get('lexical_gap');
    let attemptInfo = rt.state.whisperQueueAttempted?.get(w.id) ?? null;
    if (attemptInfo?.needsUserOrSource && worldForRevision && w.targetNuid) {
      const targetCard = worldForRevision.cards.get(w.targetNuid);
      const curRev = targetCard ? `${targetCard.updatedAt ?? ''}:${targetCard.version ?? 0}:${(targetCard.content ?? '').length}` : '';
      if (
        (curRev && attemptInfo.cardRevision && curRev !== attemptInfo.cardRevision) ||
        (Number.isFinite(attemptInfo.worldLinksCount) && currentLinkCount > attemptInfo.worldLinksCount)
      ) {
        rt.state.whisperQueueAttempted.delete(w.id);
        attemptInfo = null;
      }
    }
    // Keep all staged proposals (including fact-check-flagged ones) in 'staged' so they never loop back into 'queued'
    const isStaged = Boolean(w.stagedProposal);
    const isDeferred = !isStaged && Boolean(attemptInfo);

    w.groupKey = grp.key;
    w.groupLabel = grp.shortLabel;
    w.groupColor = grp.color;
    w.attemptInfo = attemptInfo;
    w.isPinned = pinnedRank.has(w.id);
    w.queueBucket = isStaged ? 'staged' : isDeferred ? 'deferred' : 'queued';

    grp.totalCount += 1;
    if (isStaged) {
      grp.stagedCount += 1;
      stagedQueue.push(w);
    } else if (isDeferred) {
      grp.deferredCount += 1;
      deferredQueue.push(w);
    } else {
      grp.queuedCount += 1;
    }
    grp.items.push(w);
  }

  const orderedGroups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);
  const mainQueue = [];

  for (const grp of orderedGroups) {
    grp.items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.isPinned && b.isPinned) return (pinnedRank.get(a.id) ?? 0) - (pinnedRank.get(b.id) ?? 0);
      return whisperAutoPriority(b) - whisperAutoPriority(a);
    });
    if (!grp.enabled) continue;
    for (const item of grp.items) {
      if (item.queueBucket !== 'queued') continue;
      if (whisperRunner.kindFilter && whisperRunner.kindFilter !== 'all') {
        if (whisperRunner.kindFilter === 'missing_sig_field' || whisperRunner.kindFilter === 'sig_questions') {
          if (item.kind !== 'missing_sig_field' && item.kind !== 'tbd_field') continue;
        } else if (whisperRunner.kindFilter === 'fact_check' || whisperRunner.kindFilter === 'contradiction') {
          if (item.groupKey !== 'fact_check') continue;
        } else if (item.kind !== whisperRunner.kindFilter && item.groupKey !== whisperRunner.kindFilter) {
          continue;
        }
      }
      mainQueue.push(item);
    }
  }

  // Pull any explicitly pinned queued items across enabled groups to the very top of mainQueue
  mainQueue.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isPinned && b.isPinned) return (pinnedRank.get(a.id) ?? 0) - (pinnedRank.get(b.id) ?? 0);
    return 0;
  });

  mainQueue.forEach((item, idx) => {
    item.queuePosition = idx + 1;
  });

  return {
    groups: orderedGroups.map((g) => ({
      key: g.key,
      label: g.label,
      shortLabel: g.shortLabel,
      color: g.color,
      enabled: g.enabled,
      order: g.order,
      totalCount: g.totalCount,
      queuedCount: g.queuedCount,
      stagedCount: g.stagedCount,
      deferredCount: g.deferredCount,
      itemIds: g.items.map((x) => x.id),
    })),
    mainQueueIds: mainQueue.map((x) => x.id),
    mainQueuePreview: mainQueue.slice(0, 16).map((x) => ({
      id: x.id,
      queuePosition: x.queuePosition,
      groupKey: x.groupKey,
      groupLabel: x.groupLabel,
      groupColor: x.groupColor,
      kind: x.kind,
      label: x.term || x.targetRef || (x.targetTitle ? `${x.targetTitle}.${x.fieldLabel || x.field}` : x.id),
      question: x.question,
      isPinned: x.isPinned,
    })),
    deferredCount: deferredQueue.length,
    stagedCount: stagedQueue.length,
    queuedCount: mainQueue.length,
    mainQueue,
    deferredQueue,
    stagedQueue,
  };
}

export function getWhisperRunnerStatus(rawWhispers = null) {
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const lmMutex = getLoopbackLmMutexStatus();
  return {
    running: whisperRunner.running,
    inFlight: whisperRunner.inFlight || lmMutex.inFlight,
    cooldownMs: whisperRunner.cooldownMs,
    maxPerRun: whisperRunner.maxPerRun,
    processedInRun: whisperRunner.processedInRun,
    succeededInRun: whisperRunner.succeededInRun,
    consecutiveErrors: whisperRunner.consecutiveErrors,
    approvalMode: whisperRunner.approvalMode,
    kindFilter: whisperRunner.kindFilter,
    enabledGroups: [...whisperRunner.enabledGroups],
    groupOrder: [...whisperRunner.groupOrder],
    pinnedWhisperIds: [...whisperRunner.pinnedWhisperIds],
    modelName: whisperRunner.modelName,
    endpointUrl: whisperRunner.endpointUrl,
    currentWhisperId: whisperRunner.currentWhisperId,
    currentTerm: whisperRunner.currentTerm || lmMutex.activeLabel,
    lastRunAt: whisperRunner.lastRunAt,
    pauseReason: whisperRunner.pauseReason,
    heapUsedMb,
    heapGuardMb: WHISPER_SAFETY.heapGuardMb,
    stagedCount: rt.state.stagedWhisperProposals.size,
    queuedCount: qInfo.queuedCount,
    deferredCount: qInfo.deferredCount,
    groupedQueue: {
      groups: qInfo.groups,
      mainQueueIds: qInfo.mainQueueIds,
      mainQueuePreview: qInfo.mainQueuePreview,
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
    },
    lmMutex,
    recentLog: whisperRunner.recentLog.slice(0, 12),
  };
}

export function pushWhisperLog(entry) {
  whisperRunner.recentLog.unshift({
    at: new Date().toISOString(),
    ...entry,
  });
  if (whisperRunner.recentLog.length > 20) whisperRunner.recentLog.length = 20;
}

export function publishYmirDualQueueRecords(dual) {
  if (!dual) return;
  const world = rt.state.engine.store.getWorld('default');
  const existingIdx = rt.state.ymirQueue.findIndex((q) => q.id === dual.ymirQueueRecord.id);
  if (existingIdx >= 0) rt.state.ymirQueue[existingIdx] = dual.ymirQueueRecord;
  else rt.state.ymirQueue.unshift(dual.ymirQueueRecord);

  const mw = dual.mainWhisperRecord;
  world.whispers.set(mw.id, {
    id: mw.id,
    targetNuid: mw.targetNuid,
    message: mw.message,
    actor: 'ymir:organ',
    tick: world.tick,
    dismissed: false,
  });
}

export function getEffectiveYmirDirectives() {
  const dirs = rt.state.ymirAppliedDirectives ?? [];
  const merged = {
    rumorTbdSinkMilli: 200,
    confidenceCapMilli: 780,
    maxFocusShareMilli: 300,
    coherenceAuditThresholdMilli: 650,
  };
  for (const d of dirs) {
    if (!d) continue;
    if (Number.isFinite(d.rumorTbdSinkMilli)) merged.rumorTbdSinkMilli = d.rumorTbdSinkMilli;
    if (Number.isFinite(d.confidenceCapMilli)) merged.confidenceCapMilli = d.confidenceCapMilli;
    if (Number.isFinite(d.maxFocusShareMilli)) merged.maxFocusShareMilli = d.maxFocusShareMilli;
    if (Number.isFinite(d.coherenceAuditThresholdMilli)) merged.coherenceAuditThresholdMilli = d.coherenceAuditThresholdMilli;
  }
  return merged;
}

export function runYmirOrganCycleStep(options = {}) {
  const world = rt.state.engine.store.getWorld('default');
  const rawGaps = rt.state.engine.queries.tbd.epistemicGaps({ observer: 'creator:odin', role: 'creator', maxTotal: 15 });
  const calDrive = rt.state.ymirCalibrationTally.computeCalibrationGapDrive();
  const curiosityMilli = Math.min(
    1000,
    Math.max(
      rawGaps.missingTemplateFields.length * 140 + rawGaps.unlinkedMentions.length * 90,
      Number(options.drives?.curiosity ?? 0),
    ),
  );
  const drives = {
    curiosity: Number.isFinite(Number(options.drives?.curiosity)) ? Number(options.drives.curiosity) : curiosityMilli,
    coherence: Number.isFinite(Number(options.drives?.coherence))
      ? Number(options.drives.coherence)
      : rt.state.stagedSynthesisProposals.size * 200,
    rest: Number.isFinite(Number(options.drives?.rest)) ? Number(options.drives.rest) : 150,
    calibration_gap: Number.isFinite(Number(options.drives?.calibration_gap))
      ? Number(options.drives.calibration_gap)
      : calDrive.intensityMilli,
  };
  const traces = Array.isArray(options.traces)
    ? options.traces
    : [
      ...(drives.calibration_gap > 0
        ? [{ id: 'want_cal', drive: 'calibration_gap', intensityMilli: drives.calibration_gap, traceRef: calDrive.traceReason, evidenceSummary: 'Calibration gap drive' }]
        : []),
      ...(drives.curiosity > 0
        ? [{ id: 'want_cur', drive: 'curiosity', intensityMilli: drives.curiosity, traceRef: `gaps:${rawGaps.missingTemplateFields.length + rawGaps.unlinkedMentions.length}`, evidenceSummary: 'Epistemic gap scan' }]
        : []),
      ...(drives.coherence > 0
        ? [{ id: 'want_coh', drive: 'coherence', intensityMilli: drives.coherence, traceRef: `synth:${rt.state.stagedSynthesisProposals.size}`, evidenceSummary: 'Synthesis coherence tension' }]
        : []),
    ];

  const stepRes = rt.state.ymirOrgan.stepMood(drives, traces, { proposalResolved: Boolean(options.proposalResolved) });
  let proposalOutcome = null;
  if (
    options.autoDraft !== false &&
    stepRes.selection.shouldDraft &&
    (stepRes.moodAfter === 'Curious' || stepRes.moodAfter === 'Focused')
  ) {
    const selectedDrive = stepRes.selection.selectedDrive ?? 'curiosity';
    let focalNuid;
    let gapTerm;
    let tensionA;
    let tensionB;

    if (selectedDrive === 'curiosity') {
      const topUnlinked = rawGaps.unlinkedMentions[0];
      const topMissing = rawGaps.missingTemplateFields[0];
      gapTerm = topUnlinked?.term ?? topMissing?.title;
      focalNuid = topUnlinked?.nuid ?? topMissing?.nuid;
    } else if (selectedDrive === 'coherence') {
      const visibleCards = [];
      for (const c of world.cards.values()) {
        if (!c.deleted) visibleCards.push(c);
        if (visibleCards.length >= 120) break;
      }
      const clusters = discoverSynthesizableClusters({
        cards: visibleCards,
        links: world.links,
        whispers: Array.from(world.whispers.values()).filter((w) => !w.dismissed),
        lexicon: rt.state.yggdrasilLexicon,
        maxClusters: 2,
      });
      if (clusters[0]) {
        tensionA = clusters[0].nodeTitles?.[0];
        tensionB = clusters[0].nodeTitles?.[1];
        focalNuid = clusters[0].nodeNuids?.[0];
      }
    }

    const effectiveDirs = getEffectiveYmirDirectives();
    const boundedShare = Math.min(
      stepRes.selection.attentionShareMilli,
      effectiveDirs.maxFocusShareMilli ?? 300,
    );
    const draftLoreScript = options.draftLoreScript !== undefined
      ? String(options.draftLoreScript)
      : buildYmirLoreScriptDraft({
        drive: selectedDrive,
        attentionShareMilli: boundedShare,
        traceRef: stepRes.selection.selectedTrace?.traceRef,
        gapTerm,
        tensionA,
        tensionB,
        calibrationHitMilli: Math.max(100, 1000 - calDrive.intensityMilli),
      });

    const proposalId = `ymir-tick-${rt.state.ymirOrgan.tick}-${selectedDrive}`;
    const verdict = runYmirDraftInSandbox(rt.state.engine, draftLoreScript, {
      worldId: 'default',
      seed: rt.state.ymirOrgan.seed,
      ...(focalNuid ? { focalNuid } : {}),
    });
    const rec = rt.state.ymirOrgan.recordDraftEvaluation({
      proposalId,
      wantId: stepRes.selection.selectedTrace?.id ?? selectedDrive,
      traceRef: stepRes.selection.selectedTrace?.traceRef ?? 'ymir:tick',
      attentionShareMilli: stepRes.selection.attentionShareMilli,
      draftLoreScript,
      sandboxId: verdict.sandboxId,
      hardVerifier: 'sealed_key',
      kitScores: verdict.kitScores,
      promisePassed: verdict.promisePassed,
      secrecyPassed: verdict.secrecyPassed,
      deterministic: verdict.deterministic,
      improvedOverBaseline: verdict.improvedOverBaseline,
      failureReason: verdict.passed ? undefined : verdict.reason,
      ...(focalNuid ? { targetNuid: focalNuid } : {}),
    });
    if (rec.accepted && rec.dualQueue) {
      publishYmirDualQueueRecords(rec.dualQueue);
    }
    proposalOutcome = rec;
  }

  return { step: stepRes, proposalOutcome };
}

export function getLinksByCardNuid(world) {
  if (!world || !Array.isArray(world.links)) return new Map();
  const links = world.links;
  const linksLen = links.length;
  const lastLinkId = linksLen > 0 ? String(links[linksLen - 1]?.id ?? '') : '';
  const tick = Number(world.tick ?? 0);
  if (
    rt.inwardLinkAdjCache &&
    rt.inwardLinkAdjCache.world === world &&
    rt.inwardLinkAdjCache.linksRef === links &&
    rt.inwardLinkAdjCache.linksLen === linksLen &&
    rt.inwardLinkAdjCache.lastLinkId === lastLinkId &&
    rt.inwardLinkAdjCache.tick === tick
  ) {
    return rt.inwardLinkAdjCache.byNuid;
  }
  const byNuid = new Map();
  for (let i = 0; i < linksLen; i += 1) {
    const l = links[i];
    if (!l) continue;
    if (l.sourceNuid) {
      let arr = byNuid.get(l.sourceNuid);
      if (!arr) {
        arr = [];
        byNuid.set(l.sourceNuid, arr);
      }
      arr.push(l);
    }
    if (l.targetNuid && l.targetNuid !== l.sourceNuid) {
      let arr = byNuid.get(l.targetNuid);
      if (!arr) {
        arr = [];
        byNuid.set(l.targetNuid, arr);
      }
      arr.push(l);
    }
  }
  rt.inwardLinkAdjCache = { world, linksRef: links, linksLen, lastLinkId, tick, byNuid };
  return byNuid;
}

export function normalizeLookupPhrase(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function collectIncidentRelationStrings(world, adjMap, card, maxRels = 6, options = {}) {
  const restrict = options?.actingForCreator === false;
  const rels = [];
  const incident = adjMap.get(card.nuid) ?? [];
  for (let i = 0; i < incident.length; i += 1) {
    const l = incident[i];
    if (restrict && l.isSecret) continue;
    if (l.sourceNuid === card.nuid) {
      const tgt = world.cards.get(l.targetNuid);
      if (tgt && !tgt.deleted && (!restrict || !isCardHeimdallBoundaryRestricted(world, tgt))) {
        rels.push(`${l.relationshipType} ${tgt.title}`);
      }
    } else if (l.targetNuid === card.nuid) {
      const src = world.cards.get(l.sourceNuid);
      if (src && !src.deleted && (!restrict || !isCardHeimdallBoundaryRestricted(world, src))) {
        rels.push(`${src.title} ${l.relationshipType}`);
      }
    }
    if (rels.length >= maxRels) break;
  }
  return rels;
}

export function gatherInwardMentionsForTerm(
  world,
  rawTerm,
  extraContext = '',
  { observer = 'external:inward', role = 'external', actingForCreator } = {},
) {
  const isCreator = role === 'creator' && actingForCreator !== false;
  const termLow = String(rawTerm ?? '').trim().toLowerCase();
  const termNorm = normalizeLookupPhrase(rawTerm);
  if (!termLow && !termNorm) return [];
  const termUnder = termNorm.replace(/\s+/g, '_');
  const termMatches = (textLow) =>
    Boolean(textLow) &&
    (textLow.includes(termLow) ||
      (termNorm !== termLow && textLow.includes(termNorm)) ||
      (termUnder !== termLow && textLow.includes(termUnder)));

  const adjMap = getLinksByCardNuid(world);
  const exactCardHits = [];
  const proseCardHits = [];
  const seen = new Set();

  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
    if (!isCreator) {
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (
        bState === 'sealed' ||
        bState === 'isolated' ||
        clearance === 'author-only' ||
        clearance === 'hidden' ||
        isCardHeimdallBoundaryRestricted(world, card)
      ) {
        continue;
      }
    }
    const visCard = world.settings
      ? filterCardForObserver(world, card, { observer, role, actingForCreator: isCreator })
      : card;
    if (!visCard || visCard.deleted) continue;
    const titleLow = String(visCard.title ?? '').toLowerCase();
    const titleNorm = normalizeLookupPhrase(visCard.title);
    const contentStr = String(visCard.content ?? '');
    const contentLow = contentStr.toLowerCase();
    const fieldAliases = typeof visCard.fields?.aliases === 'string'
      ? visCard.fields.aliases.split('|').map((a) => a.trim()).filter(Boolean)
      : [];
    const cardAliases = Array.isArray(visCard.aliases) ? [...visCard.aliases, ...fieldAliases] : fieldAliases;
    const exactAliasHit = cardAliases.some((a) => {
      const aNorm = normalizeLookupPhrase(a);
      return aNorm === termNorm || String(a).trim().toLowerCase() === termLow;
    });
    const exactTitleHit = titleLow === termLow || titleNorm === termNorm || titleLow === termUnder;
    const partialHit =
      termMatches(titleLow) ||
      termMatches(contentLow) ||
      cardAliases.some((a) => termMatches(String(a).toLowerCase()));
    if (!exactTitleHit && !exactAliasHit && !partialHit) continue;
    if (exactTitleHit || exactAliasHit) exactCardHits.push({ card: visCard, contentStr, cardAliases });
    else proseCardHits.push({ card: visCard, contentStr, cardAliases });
  }

  const mentions = [];
  for (const hit of [...exactCardHits, ...proseCardHits]) {
    if (mentions.length >= 6) break;
    const key = `card:${hit.card.nuid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mentions.push({
      sourceId: hit.card.nuid,
      title: hit.card.title,
      snippet: hit.contentStr.replace(/\s+/g, ' ').trim().slice(0, 220),
      relations: collectIncidentRelationStrings(world, adjMap, hit.card, 6, { actingForCreator: isCreator }),
      aliases: hit.cardAliases,
    });
  }

  const visibleMemories = isCreator
    ? (world.memories ?? [])
    : world.settings
      ? filterMemoriesForObserver(world, { observer, role, actingForCreator: false })
      : (world.memories ?? []).filter((m) => m && m.visibility !== 'author-only' && m.visibility !== 'hidden');
  for (const mem of visibleMemories) {
    if (mentions.length >= 8) break;
    const text = String(mem.summary ?? mem.content ?? '');
    if (!termMatches(text.toLowerCase())) continue;
    const key = `mem:${mem.id ?? mentions.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mentions.push({
      sourceId: key,
      snippet: text.replace(/\s+/g, ' ').trim().slice(0, 220),
    });
  }

  const trimmedExtra = String(extraContext ?? '').trim();
  if (trimmedExtra && mentions.length < 8) {
    const isBareQueryEcho =
      /^(?:do\s+you\s+(?:know|understand)\s+)?(?:what\s+(?:is|are|does)|learn|define|teach\s+yourself)\b/i.test(trimmedExtra) &&
      trimmedExtra.length <= termLow.length + 36;
    if (!isBareQueryEcho) {
      mentions.push({
        sourceId: 'whisper:context',
        snippet: trimmedExtra.replace(/\s+/g, ' ').trim().slice(0, 220),
      });
    }
  }
  return mentions;
}

export function extractWhatIsOrLearnPhrase(rawMsg, turnIntent) {
  if (turnIntent?.intent === 'tool_request') return null;
  if (turnIntent?.intent === 'concept_query' && turnIntent.targetPhrase) {
    return { kind: 'what_is', phrase: String(turnIntent.targetPhrase).trim() };
  }
  const candidates = Array.from(
    new Set([String(turnIntent?.strippedQuery ?? '').trim(), String(rawMsg ?? '').trim()].filter(Boolean)),
  );
  for (const candidate of candidates) {
    const learnMatch =
      /^(?:learn|define|teach\s+yourself)\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)[?!.\s]*$/i.exec(candidate);
    if (learnMatch && learnMatch[1]) {
      const phrase = learnMatch[1].trim().replace(/\s+/g, ' ');
      const words = phrase.split(' ').filter(Boolean);
      if (words.length >= 1 && words.length <= 4 && !/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b/.test(phrase)) {
        return { kind: 'explicit_learn', phrase };
      }
    }
    const whatMatch =
      /^(?:do\s+you\s+(?:know|understand)\s+)?what\s+(?:is|are)\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)(?:\s+(?:is|are))?(?:\s+now)?[?!.\s]*$/i.exec(candidate) ??
      /^what\s+does\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)\s+mean[?!.\s]*$/i.exec(candidate);
    if (whatMatch && whatMatch[1]) {
      const phrase = whatMatch[1].trim().replace(/\s+/g, ' ');
      const words = phrase.split(' ').filter(Boolean);
      if (
        words.length >= 1 &&
        words.length <= 4 &&
        !/\bof\b/i.test(phrase) &&
        !/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b/.test(phrase)
      ) {
        return { kind: 'what_is', phrase };
      }
    }
  }
  return null;
}

export function lookupVaultAndConceptInward(world, phrase, { message = '', observer = 'creator:odin', role = 'creator' } = {}) {
  const cleanPhrase = String(phrase ?? '').trim();
  const normPhrase = normalizeLookupPhrase(cleanPhrase);
  const tLemma = normPhrase.replace(/\s+/g, '_');
  const cards = [];
  const pushVisibleCard = (c) => {
    if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) return;
    if (cards.some((existing) => existing.nuid === c.nuid)) return;
    const vis = rt.state.engine.queries.card.get({ nuid: c.nuid, observer, role, actingForCreator: role === 'creator' });
    if (vis && !vis.deleted) cards.push(vis);
  };

  if (cleanPhrase) {
    pushVisibleCard(findCardByRef(world, formatConceptId(tLemma, 1)));
    pushVisibleCard(findCardByRef(world, cleanPhrase));
    for (const c of world.cards.values()) {
      if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) continue;
      const titleNorm = normalizeLookupPhrase(c.title);
      const aliasList = [
        ...(Array.isArray(c.aliases) ? c.aliases : []),
        ...(typeof c.fields?.aliases === 'string' ? c.fields.aliases.split('|') : []),
      ];
      const aliasExact = aliasList.some((a) => normalizeLookupPhrase(a) === normPhrase);
      if (titleNorm === normPhrase || aliasExact) {
        pushVisibleCard(c);
      }
    }
  }

  const lex = getDefaultYggdrasilLexicon();
  const synsets = [];
  if (tLemma) {
    const prof = lex.lookupWordProfile(tLemma, { contextText: message || cleanPhrase });
    if (prof) synsets.push(prof);
  }
  const inwardMentions = gatherInwardMentionsForTerm(world, cleanPhrase, '', {
    observer,
    role,
    actingForCreator: role === 'creator',
  });
  return { cards, synsets, inwardMentions };
}

export function dismissLexicalWhisperForTerm(rawTerm, actor = 'creator:odin') {
  const clean = String(rawTerm ?? '').trim().toLowerCase();
  if (!clean) return false;
  const wid = `whisper:lex:${clean}`;
  const world = rt.state.engine.store.getWorld('default');
  rt.state.stagedWhisperProposals.delete(wid);
  const existing = world.whispers.get(wid);
  if (existing && !existing.dismissed) {
    return rt.state.engine.commands.whisper.dismiss({ actor, whisperId: wid });
  }
  return false;
}

export function harvestWhispersFromText(
  text,
  { targetNuid = undefined, maxNew = 8, observer = 'yggdrasil:gap-scanner', allowReviveDismissed = false } = {},
) {
  const cleanText = String(text ?? '').trim();
  if (!cleanText || !rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  if (targetNuid && isSystemProtectedCard(world.cards.get(targetNuid))) return [];
  const lexicon = getDefaultYggdrasilLexicon();
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const created = [];
  const sentences = segmentProseSentences(cleanText).slice(0, 24);
  for (const sent of sentences) {
    if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const rawToks = stripContractionsForScan(sent)
      .toLowerCase()
      .replace(/@[a-z_]+(?::[a-z0-9_.-]+)?/gi, ' ')
      .split(/[^a-z]+/)
      .filter((t) => /^[a-z][a-z-]{2,26}$/.test(t) && !CHAT_STOPWORDS.has(t) && !/(.)\1{2,}/.test(t) && /[aeiouy]/.test(t));
    for (const tok of rawToks) {
      if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
      if (EXTRA_NON_CONTENT_WORDS.has(tok)) continue;
      if (isReservedSigOrSystemRef(tok, { strictUppercaseSig: false })) continue;
      if (isLikelyTypoOfKnownWord(tok, lexicon)) continue;
      const wid = `whisper:lex:${tok}`;
      const existing = world.whispers.get(wid);
      if (existing && (!existing.dismissed || !allowReviveDismissed)) continue;
      if (lexicon.lookupWordProfile(tok, { contextText: sent })) continue;
      if (findCardByRef(world, tok)) continue;
      const gap = lexicon.detectLexicalKnowledgeGap(tok, { contextText: sent });
      if (!gap.isGap) continue;
      const q = escapeWhisperAttr(gap.tbdQuestions?.[0] ?? `Define "${tok}" for Yggdrasil`, 140);
      const ctx = escapeWhisperAttr(sent, 200);
      const raised = rt.state.engine.commands.whisper.raise({
        id: wid,
        actor: observer,
        ...(targetNuid ? { targetNuid } : {}),
        message: `[LEXICAL_GAP] term="${tok}" | question="${q}" | context="${ctx}" | source="chat"`,
      });
      activeCount += 1;
      created.push(parseWhisperRecord(raised));
    }
  }
  return created;
}

export function synthesizeVaultCuriosityQuestionForCard(
  world,
  visibleCards,
  card,
  gap,
  { observer = 'creator:odin', role = 'creator', seed = undefined } = {},
) {
  const fallback = String(gap?.fallbackQuestion ?? '').trim();
  if (!card || card.deleted || !Array.isArray(visibleCards) || visibleCards.length === 0) {
    return { question: fallback, questionSource: 'catalog', grounded: false, patternId: null, referencedTitles: [] };
  }
  const visibleNuidSet = new Set(visibleCards.map((c) => c.nuid));
  if (!visibleNuidSet.has(card.nuid)) {
    return { question: fallback, questionSource: 'catalog', grounded: false, patternId: null, referencedTitles: [] };
  }
  const authorClearance = isAuthorObserver(observer, role);
  const toRef = (c) => ({
    nuid: c.nuid,
    title: c.title,
    sig: c.sig,
    tags: c.tags,
    sourceDoc: typeof c.fields?.source_doc === 'string' ? c.fields.source_doc : undefined,
    sourceDocs: typeof c.fields?.source_docs === 'string' ? c.fields.source_docs.split('|') : undefined,
    fields: c.fields,
    content: c.content,
  });
  const candidateRefs = [];
  for (const vc of visibleCards) {
    if (!vc || vc.deleted || vc.nuid === card.nuid) continue;
    if (String(vc.sig || '').toUpperCase() === 'RUNE') continue;
    candidateRefs.push(toRef(vc));
  }
  const visibleLinks = [];
  for (const l of world.links ?? []) {
    if (l.isSecret && !authorClearance) continue;
    if (!visibleNuidSet.has(l.sourceNuid) || !visibleNuidSet.has(l.targetNuid)) continue;
    visibleLinks.push({
      sourceNuid: l.sourceNuid,
      targetNuid: l.targetNuid,
      relationshipType: l.relationshipType,
      axis: l.axis,
    });
  }
  const res = synthesizeCuriosityQuestion({
    card: toRef(card),
    candidateCards: candidateRefs,
    links: visibleLinks,
    gap,
    seed: seed ?? `${card.nuid}:${gap?.fieldKey ?? gap?.targetRef ?? gap?.kind ?? 'gap'}`,
  });
  return {
    question: res.question || fallback,
    questionSource: res.grounded ? 'tracery' : 'catalog',
    grounded: res.grounded,
    patternId: res.patternId,
    referencedTitles: res.referencedTitles,
  };
}

export function harvestTbdFieldWhispers(observer = 'creator:odin', role = 'creator', maxNew = 12, targetNuid = undefined) {
  if (!rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const frontier = rt.state.engine.queries.tbd.frontier({ observer, role, actingForCreator: role === 'creator' });
  const created = [];
  for (const item of frontier) {
    if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    if (targetNuid && item.nuid !== targetNuid) continue;
    const wid = `whisper:tbd:${item.nuid}:${item.field}`;
    const sigWid = `whisper:sig:${item.nuid}:${item.field}`;
    if (world.whispers.has(wid) || world.whispers.has(sigWid)) continue;
    const targetCard = world.cards.get(item.nuid);
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      targetCard,
      {
        kind: 'tbd_field',
        fieldKey: item.field,
        fieldLabel: item.field,
        fallbackQuestion: item.question ?? `Resolve [TBD] field "${item.field}"`,
      },
      { observer, role, seed: wid },
    );
    const q = escapeWhisperAttr(qInfo.question || item.question || `Resolve [TBD] field "${item.field}"`, 180);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const raised = rt.state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:tbd-frontier',
      targetNuid: item.nuid,
      message: `[TBD_FIELD] field="${escapeWhisperAttr(item.field, 80)}" | question="${q}"${qsrcTag}`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

export const IGNORED_SLEEP_SIG_FIELDS = new Set([
  'status',
  'confidence_milli',
  'source_doc',
  'source_docs',
  'source_tier',
  'source_start',
  'source_end',
  'independent_sources',
  'cpt_counterexamples',
  'cpt_not_to_be_confused_with',
  'cpt_open_questions_debates',
  'cpt_origin',
  'mention_count',
  'domain_pack',
  'domain_category',
  'merge_candidates',
  'rejected_merge_candidates',
  'sleep_context_cues',
  'sleep_context_summary',
  'sleep_confidence_log',
]);

export function isIgnoredSleepSigField(fieldKey) {
  return IGNORED_SLEEP_SIG_FIELDS.has(String(fieldKey ?? '').trim().toLowerCase());
}

export function collectEntityAndSourceExclusionTerms(world) {
  const phrases = new Set();
  const singleTokens = new Set();
  if (!world) return { phrases, singleTokens };
  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
    const isBox = Boolean(card.tags?.includes('source-box') || card.fields?.odin_container_kind === 'source_box');
    const sig = String(card.sig || card.type || '').toUpperCase();
    const isProperEntity =
      isBox ||
      ['PER', 'CHA', 'LOC', 'ORG', 'REF', 'PRJ'].includes(sig) ||
      Boolean(card.tags?.includes('odin-task'));
    if (!isProperEntity) continue;
    const title = String(card.title ?? '').trim();
    if (!title) continue;
    phrases.add(title.toLowerCase());
    if (card.fields?.source_doc) phrases.add(String(card.fields.source_doc).trim().toLowerCase());
    for (const part of title.toLowerCase().replace(/[’']s\b/gi, '').split(/[^a-z]+/)) {
      if (part.length >= 3 && (isBox || /^[A-Z]/.test(title))) {
        singleTokens.add(part);
        singleTokens.add(`${part}s`);
      }
    }
  }
  return { phrases, singleTokens };
}

export function buildMissingSigExcludeSet(world, { includeAlreadyEstablished = false } = {}) {
  const excludeSet = new Set();
  if (!world) return excludeSet;
  for (const w of world.whispers.values()) {
    const msg = String(w.message ?? '');
    const m = /^\[(?:SIG_FIELD|TBD_FIELD)\][^|]*\bfield="([^"]+)"/i.exec(msg) || /\bfield="([^"]+)"/i.exec(msg);
    const target = w.targetNuid || (/^whisper:(?:sig|tbd):([^:]+):/i.exec(w.id)?.[1] ?? '');
    const fKey = m?.[1] || (/^whisper:(?:sig|tbd):[^:]+:(.+)$/i.exec(w.id)?.[1] ?? '');
    if (target && fKey) {
      excludeSet.add(`${target.toLowerCase()}::${fKey.toLowerCase()}`);
    }
  }
  if (includeAlreadyEstablished) {
    // Also skip any card that already has a contradiction whisper only if explicitly requested;
    // epistemicGapScanner already skips all non-empty non-[TBD] populated fields.
  }
  return excludeSet;
}

export function harvestMissingSigFieldWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxPerCard = 4, maxTotal = 20, targetNuid = undefined, preferNuids = undefined } = {},
) {
  if (!rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const excludeCardFieldKeys = buildMissingSigExcludeSet(world);
  const preferList = [];
  if (Array.isArray(preferNuids)) {
    for (const id of preferNuids) preferList.push(id);
  }
  for (const t of listTaskCards(world)) {
    if (t.status !== 'running' && t.status !== 'planned') continue;
    for (const boxId of t.scopeBoxes ?? []) preferList.push(boxId);
  }
  for (const b of listSourceBoxes(world)) {
    for (const c of visibleCards) {
      if (c.parentPlaceNuid === b.nuid) {
        preferList.push(c.nuid);
        if (preferList.length >= 60) break;
      }
    }
    if (preferList.length >= 60) break;
  }

  const scanOffset = !targetNuid ? (rt.state.sigFieldScanOffset ?? 0) : 0;
  const scan = rt.state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    actingForCreator: role === 'creator',
    ...(targetNuid ? { targetNuid } : {}),
    maxPerCard,
    maxTotal,
    excludeCardFieldKeys,
    ...(preferList.length > 0 ? { preferNuids: preferList } : {}),
    offset: scanOffset,
  });
  if (!targetNuid && visibleCards.length > 0) {
    rt.state.sigFieldScanOffset = (scanOffset + Math.max(5, maxTotal * 2)) % Math.max(1, visibleCards.length);
  }
  const created = [];
  for (const gap of scan.missingTemplateFields) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    if (isIgnoredSleepSigField(gap.fieldKey)) continue;
    const wid = `whisper:sig:${gap.cardNuid}:${gap.fieldKey}`;
    const legacyWid = `whisper:tbd:${gap.cardNuid}:${gap.fieldKey}`;
    if (world.whispers.has(wid) || world.whispers.has(legacyWid)) continue;
    const targetCard = world.cards.get(gap.cardNuid);
    const fallbackQ = gap.questions?.[0] ?? `Provide ${gap.fieldLabel} for ${gap.cardTitle}.`;
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      targetCard,
      {
        kind: 'missing_sig_field',
        fieldKey: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        fallbackQuestion: fallbackQ,
      },
      { observer, role, seed: wid },
    );
    const q = escapeWhisperAttr(qInfo.question || fallbackQ, 200);
    const linksStr = escapeWhisperAttr((gap.linksTo ?? []).join(','), 80);
    const exStr = escapeWhisperAttr((gap.examples ?? []).slice(0, 2).join('; '), 120);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const msg = `[SIG_FIELD] template="${escapeWhisperAttr(gap.templateId, 60)}" | field="${escapeWhisperAttr(gap.fieldKey, 80)}" | label="${escapeWhisperAttr(gap.fieldLabel, 80)}" | type="${gap.fieldType}" | question="${q}" | links="${linksStr}" | examples="${exStr}"${qsrcTag}`;
    const raised = rt.state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:sig-scanner',
      targetNuid: gap.cardNuid,
      message: msg,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

export function harvestUnlinkedMentionWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 10, targetNuid = undefined } = {},
) {
  if (!rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const scan = rt.state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    actingForCreator: role === 'creator',
    ...(targetNuid ? { targetNuid } : {}),
    maxTotal,
  });
  const created = [];
  for (const item of scan.unlinkedMentions) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
    if (world.whispers.has(wid)) continue;
    const sourceCard = world.cards.get(item.sourceNuid);
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      sourceCard,
      {
        kind: 'unlinked_mention',
        targetRef: item.targetRef,
        fallbackQuestion: item.question,
      },
      { observer, role, seed: wid },
    );
    const tSafe = escapeWhisperAttr(item.targetRef, 64);
    const qSafe = escapeWhisperAttr(qInfo.question || item.question, 200);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const raised = rt.state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:frontier-mapper',
      targetNuid: item.sourceNuid,
      message: `[UNLINKED] target="${tSafe}" | depth="0" | links="" | question="${qSafe}"${qsrcTag}`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

export function harvestSynsetEnrichmentWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 10, includeIncompleteMeronyms = true } = {},
) {
  if (!rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const scan = scanLexicalSeedAndGlossGaps(lexicon, visibleCards, {
    maxSynsetGaps: maxTotal * 2,
    maxGlossGaps: 0,
    includeSeedGlosses: false,
    includeVaultProse: false,
    includeIncompleteMeronyms,
  });
  const created = [];
  for (const gap of scan.synsetGaps) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const wid = `whisper:syn:${gap.synsetId}:${gap.field}`;
    if (world.whispers.has(wid)) continue;
    const qSafe = escapeWhisperAttr(gap.question, 200);
    const raised = rt.state.engine.commands.whisper.raise({
      id: wid,
      actor: 'yggdrasil:synset-auditor',
      message: `[SYNSET_GAP] synset="${escapeWhisperAttr(gap.synsetId, 60)}" | field="${gap.field}" | reason="${gap.reason}" | question="${qSafe}"`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

export function harvestSeededGlossClosureWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 15, includeSeedGlosses = true, includeVaultProse = true } = {},
) {
  if (!rt.state?.engine) return [];
  const world = rt.state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const { singleTokens: excludedEntityTokens } = collectEntityAndSourceExclusionTerms(world);
  const scan = scanLexicalSeedAndGlossGaps(
    lexicon,
    visibleCards.filter((c) => !isCardHeimdallBoundaryRestricted(world, c)),
    {
      maxSynsetGaps: 0,
      maxGlossGaps: maxTotal * 4,
      includeSeedGlosses,
      includeVaultProse,
      shadowEnabled: Boolean(world.settings.shadowEnabled),
    },
  );
  const created = [];
  for (const gap of scan.glossClosureGaps) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const termLow = String(gap.term ?? '').trim().toLowerCase();
    if (!termLow || excludedEntityTokens.has(termLow) || findCardByRef(world, termLow)) continue;
    const wid = `whisper:lex:${gap.term}`;
    if (world.whispers.has(wid)) continue;
    const qSafe = escapeWhisperAttr(gap.question, 180);
    const ctxSafe = escapeWhisperAttr(gap.sampleContext, 200);
    const srcSafe = escapeWhisperAttr(gap.sources.join('+'), 40);
    const raised = rt.state.engine.commands.whisper.raise({
      id: wid,
      actor: 'yggdrasil:gloss-closure',
      message: `[LEXICAL_GAP] term="${gap.term}" | question="${qSafe}" | context="${ctxSafe}" | freq="${gap.frequency}" | source="${srcSafe}"`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

export function whisperAutoPriority(w) {
  if (w.kind === 'missing_sig_field' || w.kind === 'tbd_field') return 300;
  if (w.kind === 'synset_enrichment') return 220;
  if (w.kind === 'lexical_gap') return 100 + Math.min(90, (w.frequency || 0) * 5);
  if (w.kind === 'unlinked_mention') return 50;
  if (w.kind === 'contradiction') return 40;
  return 0;
}
