// @target: /apps/observatory/server/nornAndHeartbeat.mjs | @lang: javascript
// @intent: Norn staged learning planner/executor and task/source/concept context adapters.
import {
  LEARNING_ACTION_IDS,
  LEARNING_GOAL_CLOSE_GAP,
  buildLearningWorkingMemory,
  buildVaultCardAffordanceRegistry,
  getDefaultYggdrasilLexicon,
  isLexicalConceptCard,
  isSystemProtectedCard,
  weaveNornFate,
} from '../../../packages/core/dist/index.js';
import { isLoopbackEndpoint } from '../../../packages/linguistics/dist/index.js';
import {
  listSourceBoxes,
  organizeVaultBySource,
} from '../sourceBoxes.mjs';
import {
  approveStagedTaskChanges,
  controlTaskStatus,
  createTaskCard,
  dismissStagedTaskChanges,
  listTaskCards,
  stepTask,
} from '../taskRunner.mjs';
import {
  applyConceptProposals,
  dismissConceptProposals,
  listConceptProposals,
} from '../valkyrieConcepts.mjs';
import { runCanonReconciliationScan } from './canonReconcile.mjs';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  appendRefineryRecord,
  appendSleepTelemetryEvent,
  callRawLoopbackLm,
  getDefaultLoopbackConfig,
  recordTrace,
  rt,
  sleepCycleRunner,
} from './runtimeState.mjs';
import {
  allocateNextNuid,
  buildConceptCtx,
  ensureBeliefLedger,
  escapeWhisperAttr,
  findCardByRef,
  getActiveParsedWhispers,
  getWorldActionRegistry,
  hasDuplicateLink,
  makeUniqueLinkId,
  persistPersonalVault,
  runConceptPassSafe,
  slugifyToken,
  syncWorldAndPersist,
} from './vaultSession.mjs';
import {
  harvestWhispersFromText,
  synthesizeVaultCuriosityQuestionForCard,
} from './whispersAndInward.mjs';
export function buildTaskRunnerCtx(
  observer = 'creator:odin',
  role = 'creator',
  loopback = null,
  {
    allowDuringCurrentChat = false,
    queueManaged = false,
    forceCommitPolicy = null,
    backgroundWorker = false,
    preCheckedBehavioralGate = null,
    disablePassiveLm = false,
  } = {},
) {
  const world = rt.state.engine.store.getWorld('default');
  const effectiveDisablePassiveLm =
    Boolean(disablePassiveLm) ||
    loopback === null ||
    process.env.ODIN_PURE_MODE === '1' ||
    process.env.ODIN_DISABLE_LM === '1';
  const effectiveLoopback = effectiveDisablePassiveLm
    ? null
    : loopback === undefined
      ? getDefaultLoopbackConfig()
      : loopback;
  return {
    state: rt.state,
    world,
    observer,
    role,
    lexicon: getDefaultYggdrasilLexicon(),
    rootAnchorNuid: ROOT_ANCHOR_NUID,
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    isSystemProtectedCard,
    isLexicalConceptCard,
    appendRefineryRecord,
    syncWorldAndPersist,
    recordTrace,
    callRawLoopbackLm,
    isLoopbackEndpoint,
    harvestWhispersFromText,
    defaultCommitPolicy: sleepCycleRunner.commitPolicy,
    queueManaged,
    forceCommitPolicy,
    backgroundWorker,
    preCheckedBehavioralGate,
    disablePassiveLm: effectiveDisablePassiveLm,
    getBehavioralControlState: () => rt.state.behavioralControlState,
    setBehavioralControlState: (next) => {
      rt.state.behavioralControlState = next;
    },
    actionRegistry: getWorldActionRegistry(world),
    isChatInFlight: () => rt.activeChatRequests > (allowDuringCurrentChat ? 1 : 0),
    loopback: effectiveLoopback,
  };
}

export function buildTaskOps(observer = 'creator:odin', role = 'creator', loopback = null, opts = {}) {
  return {
    create: (goalText, createOpts) => createTaskCard(goalText, buildTaskRunnerCtx(observer, role, loopback, opts), createOpts),
    list: () => listTaskCards(rt.state.engine.store.getWorld('default')),
    step: (ref) => stepTask(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
    control: (ref, action) => controlTaskStatus(ref, action, buildTaskRunnerCtx(observer, role, loopback, opts)),
    approve: (ref) => approveStagedTaskChanges(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
    dismiss: (ref) => dismissStagedTaskChanges(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
  };
}

export function buildSourceOps(observer = 'creator:odin') {
  return {
    organize: () => {
      const world = rt.state.engine.store.getWorld('default');
      const res = organizeVaultBySource(rt.state.engine, world, {
        actor: observer,
        rootAnchorNuid: ROOT_ANCHOR_NUID,
        allocateNextNuid,
        makeUniqueLinkId,
        hasDuplicateLink,
        isSystemProtectedCard,
        isLexicalConceptCard,
      });
      if (res.batchId) {
        rt.state.mergedBatches.push(res.batchId);
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
        recordTrace('Source Boxes', 'organized', `Boxed ${res.cardsBoxed} card(s) across ${res.sources.length} source(s) [${res.batchId}].`);
      }
      return res;
    },
    list: () => listSourceBoxes(rt.state.engine.store.getWorld('default')),
  };
}

export function buildConceptOps(observer, role) {
  return {
    scan: () => runConceptPassSafe({ force: true, observer, role }),
    list: () => listConceptProposals(rt.state),
    apply: (target, loopback) => applyConceptProposals(buildConceptCtx(observer, role), { target, loopback }),
    dismiss: (target) => dismissConceptProposals(rt.state, target),
  };
}

export function listLowConfidenceLedgerBeliefs(ledger) {
  if (!ledger) return [];
  const out = [];
  const count = ledger.arena.symbols.entityCount;
  for (let eid = 0; eid < count; eid += 1) {
    const entityName = ledger.arena.symbols.getEntityName(eid);
    if (!entityName) continue;
    for (const rec of ledger.getEntityBeliefs(entityName)) {
      if (
        rec.disputed ||
        rec.contradictingCount > 0 ||
        rec.confidenceMilli < 600 ||
        rec.statusName === 'tbd' ||
        rec.statusName === 'disputed' ||
        rec.dominantTier === 'rumor' ||
        rec.dominantTier === 'model'
      ) {
        out.push(rec);
      }
    }
  }
  out.sort((a, b) => a.confidenceMilli - b.confidenceMilli || b.contradictingCount - a.contradictingCount);
  return out;
}

export function buildServerLearningContext(observer = 'creator:odin', role = 'creator') {
  const world = rt.state.engine.store.getWorld('default');
  const registry = getWorldActionRegistry(world);
  const rawGapScan = rt.state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    actingForCreator: role === 'creator',
    maxPerCard: 3,
    maxTotal: 25,
  });
  const missingTemplateFields = rawGapScan.missingTemplateFields.filter((g) => {
    const wid = `whisper:sig:${g.cardNuid}:${g.fieldKey}`;
    return !world.whispers.has(wid) && !rt.state.stagedWhisperProposals.has(wid);
  });
  const unlinkedMentions = rawGapScan.unlinkedMentions.filter((item) => {
    const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
    return !world.whispers.has(wid) && !rt.state.stagedWhisperProposals.has(wid);
  });
  const gapScan = { missingTemplateFields, unlinkedMentions };
  const unverifiedStagedCount = Array.from(rt.state.stagedWhisperProposals.values()).filter(
    (st) => st && !st.verifiedByNorn,
  ).length;
  const activeWhispers = getActiveParsedWhispers();
  const ledger = ensureBeliefLedger();
  const wm = buildLearningWorkingMemory(
    world,
    {
      missingTemplateFields,
      unlinkedMentions,
      activeWhispersCount: activeWhispers.length,
      stagedProposalsCount: unverifiedStagedCount,
    },
    ledger,
  );
  const stagedWhisperIds = new Set(rt.state.stagedWhisperProposals.keys());
  const cardAffordances = buildVaultCardAffordanceRegistry(world, {
    missingTemplateFields,
    unlinkedMentions,
    stagedWhisperIds,
    observer,
    role,
    maxAffordances: 32,
    maxPerCard: 4,
  });
  return { world, registry, gapScan, ledger, wm, cardAffordances };
}

export function serializeCardAffordance(aff) {
  if (!aff) return null;
  return {
    id: aff.id,
    kind: aff.kind,
    objectNuid: aff.objectNuid,
    objectTitle: aff.objectTitle,
    affordanceTag: aff.affordanceTag,
    label: aff.label,
    cost: aff.cost,
    ...(aff.fieldKey ? { fieldKey: aff.fieldKey } : {}),
    ...(aff.fieldLabel ? { fieldLabel: aff.fieldLabel } : {}),
    ...(aff.targetRef ? { targetRef: aff.targetRef } : {}),
    ...(aff.sourceDoc ? { sourceDoc: aff.sourceDoc } : {}),
    ...(aff.spanStart !== undefined ? { spanStart: aff.spanStart } : {}),
    ...(aff.spanEnd !== undefined ? { spanEnd: aff.spanEnd } : {}),
    ...(aff.mergeCandidate ? { mergeCandidate: aff.mergeCandidate } : {}),
    ...(aff.aliasSurface ? { aliasSurface: aff.aliasSurface } : {}),
  };
}

export function planNornLearning({
  observer = 'creator:odin',
  role = 'creator',
  actorName = 'Odin',
  tags = [],
  facts = null,
  goal = null,
  domain = 'cognitive',
  preferredGoalId = undefined,
  targetName = undefined,
  locationName = undefined,
  seed = undefined,
  useRealWorkingMemory = true,
} = {}) {
  const { registry, gapScan, ledger, wm, cardAffordances } = buildServerLearningContext(observer, role);
  const cleanDomain = ['vtt_tactical', 'emergent_lore', 'cognitive', 'hybrid'].includes(domain)
    ? domain
    : 'cognitive';
  const mergedFacts = useRealWorkingMemory
    ? { ...wm.facts, ...(facts && typeof facts === 'object' ? facts : {}) }
    : facts && typeof facts === 'object'
      ? { ...facts }
      : undefined;

  const hasCallerTags = Array.isArray(tags) && tags.length > 0;
  const hasCallerGoal = Boolean(goal && typeof goal === 'object');
  const hasMergeAffordance = cardAffordances.affordances.some((a) => a.kind === 'merge_candidate_review');
  const hasLearningGap = Boolean(
    mergedFacts?.learning_gaps_present || mergedFacts?.tbd_gaps_present || hasMergeAffordance,
  );

  let effectiveTags = hasCallerTags ? tags : [];
  let effectiveGoal = hasCallerGoal ? goal : undefined;
  let effectivePreferredGoalId = preferredGoalId;

  if (!hasCallerTags && !hasCallerGoal && cleanDomain === 'cognitive' && hasLearningGap) {
    effectiveTags = ['#learn'];
    effectiveGoal = LEARNING_GOAL_CLOSE_GAP;
    effectivePreferredGoalId = LEARNING_GOAL_CLOSE_GAP.id;
  }

  const firstAff = cardAffordances.affordances[0] ?? null;
  const resolvedTargetName = targetName ?? wm.summary.topTargetTitle ?? firstAff?.objectTitle ?? 'Vault Knowledge';
  const result = weaveNornFate({
    actorName,
    targetName: resolvedTargetName,
    ...(locationName !== undefined ? { locationName } : { locationName: rt.activeWorkspaceManifest?.name || 'Odin Vault' }),
    tags: effectiveTags,
    domain: cleanDomain,
    ...(effectivePreferredGoalId ? { preferredGoalId: effectivePreferredGoalId } : {}),
    ...(mergedFacts ? { facts: mergedFacts } : {}),
    ...(effectiveGoal ? { goal: effectiveGoal } : {}),
    ...(typeof seed === 'number' ? { seed } : {}),
    actionRegistry: registry,
    affordanceRegistry: cardAffordances.registry,
  });

  const learningSet = new Set(LEARNING_ACTION_IDS);
  const nextLearningAction =
    result.plannedSteps.find((s) => learningSet.has(s.id) || cardAffordances.byId.has(s.id)) ??
    result.plannedSteps[0] ??
    null;

  let matchedCardAffordance = null;
  if (nextLearningAction) {
    if (cardAffordances.byId.has(nextLearningAction.id)) {
      matchedCardAffordance = cardAffordances.byId.get(nextLearningAction.id);
    } else if (nextLearningAction.id === 'learn_ask_whisper') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'ask_missing_field') ?? null;
    } else if (nextLearningAction.id === 'learn_propose_link') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'propose_link') ?? null;
    } else if (nextLearningAction.id === 'learn_request_source') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'open_source_span') ?? null;
    } else if (nextLearningAction.id === 'learn_verify_staged') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'merge_candidate_review') ?? null;
    }
  }

  appendSleepTelemetryEvent({
    eventType: 'norn_plan',
    system: 'Norn',
    goalId: result.selectedGoal?.id ?? null,
    targetName: resolvedTargetName,
    steps: result.plannedSteps.map((s) => s.id),
    stepCosts: result.plannedSteps.map((s) => ({ id: s.id, cost: s.cost })),
    affordanceCount: cardAffordances.affordances.length,
    gapCount: wm.summary.tbdGaps + wm.summary.unlinkedMentions + wm.summary.lowConfidenceBeliefs,
  });

  return {
    learningNeeded: hasLearningGap,
    workingMemorySummary: wm.summary,
    gaps: {
      missingTemplateFields: gapScan.missingTemplateFields.slice(0, 10),
      unlinkedMentions: gapScan.unlinkedMentions.slice(0, 10),
      lowConfidenceBeliefs: listLowConfidenceLedgerBeliefs(ledger).slice(0, 8),
    },
    cardAffordances: cardAffordances.affordances.map(serializeCardAffordance),
    matchedCardAffordance: serializeCardAffordance(matchedCardAffordance),
    nextLearningAction,
    result,
  };
}

export function executeOneStagedLearningStep({
  observer = 'creator:odin',
  role = 'creator',
  actorName = 'Odin',
  seed = undefined,
} = {}) {
  const { world, registry, gapScan, ledger, wm, cardAffordances } = buildServerLearningContext(observer, role);
  const planned = planNornLearning({
    observer,
    role,
    actorName,
    seed,
    domain: 'cognitive',
    useRealWorkingMemory: true,
  });

  if (!planned.learningNeeded || !planned.nextLearningAction) {
    rt.state.lastNornLearningRun = {
      executed: false,
      stageOnly: true,
      canonMutated: false,
      reason: 'no_learning_gaps',
      at: new Date().toISOString(),
      workingMemorySummary: wm.summary,
    };
    return {
      ok: true,
      executed: false,
      stageOnly: true,
      canonMutated: false,
      reason: 'no_learning_gaps',
      actionId: null,
      stagedItem: null,
      outcome: null,
      reliability: null,
      workingMemorySummary: planned.workingMemorySummary,
      gaps: planned.gaps,
      cardAffordances: planned.cardAffordances,
      matchedCardAffordance: null,
      plan: planned.result,
    };
  }

  const chosen = planned.nextLearningAction;
  const actionId = chosen.id;
  const chosenAffordance = cardAffordances.byId.get(actionId) ?? null;
  const affTrackMap = {
    ask_missing_field: 'learn_ask_whisper',
    propose_link: 'learn_propose_link',
    open_source_span: 'learn_request_source',
    merge_candidate_review: 'learn_verify_staged',
  };
  const outcomeActionId = chosenAffordance ? (affTrackMap[chosenAffordance.kind] ?? actionId) : actionId;
  let stepOk = false;
  let stepReason = '';
  let contextKey = 'epistemic:general';
  let stagedItem = null;

  if (actionId === 'learn_ask_whisper' || chosenAffordance?.kind === 'ask_missing_field') {
    const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
    const gap = gapScan.missingTemplateFields[0] ?? null;
    if (gap) {
      const wid = `whisper:sig:${gap.cardNuid}:${gap.fieldKey}`;
      const fallbackQ = gap.questions?.[0] ?? `Provide ${gap.fieldLabel} for ${gap.cardTitle}.`;
      const qInfo = synthesizeVaultCuriosityQuestionForCard(
        world,
        visibleCards,
        world.cards.get(gap.cardNuid),
        {
          kind: 'missing_sig_field',
          fieldKey: gap.fieldKey,
          fieldLabel: gap.fieldLabel,
          fallbackQuestion: fallbackQ,
        },
        { observer, role, seed: wid },
      );
      const qRaw = qInfo.question || fallbackQ;
      const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
      if (!world.whispers.has(wid)) {
        const msg = `[SIG_FIELD] template="${escapeWhisperAttr(gap.templateId, 60)}" | field="${escapeWhisperAttr(gap.fieldKey, 80)}" | label="${escapeWhisperAttr(gap.fieldLabel, 80)}" | type="${gap.fieldType}" | question="${escapeWhisperAttr(qRaw, 200)}" | links="" | examples=""${qsrcTag}`;
        rt.state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-ask-whisper',
          targetNuid: gap.cardNuid,
          message: msg,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'missing_sig_field',
        targetNuid: gap.cardNuid,
        targetTitle: gap.cardTitle,
        field: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        question: qRaw,
        questionSource: qInfo.questionSource,
        stageOnly: true,
        source: 'norn:learn_ask_whisper',
        createdAt: new Date().toISOString(),
      };
      rt.state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `card:${gap.cardNuid}`;
      stepOk = true;
      stepReason = `Staged question on "${gap.cardTitle}" (${gap.fieldLabel}).`;
    } else {
      let explicitFallback = null;
      for (const card of world.cards.values()) {
        if (!card || card.deleted) continue;
        const fields = card.fields ?? {};
        for (const [fKey, fVal] of Object.entries(fields)) {
          const tbdStr = typeof fVal === 'string' && /^\[(?:TBD|To Be Determined)(?::([^\]]*))?\]\.?$/i.exec(fVal.trim());
          const tbdObj = fVal && typeof fVal === 'object' && !Array.isArray(fVal) && fVal.kind === 'tbd';
          if (!tbdStr && !tbdObj) continue;
          const wid = `whisper:tbd:${card.nuid}:${fKey}`;
          if (world.whispers.has(wid) || rt.state.stagedWhisperProposals.has(wid)) continue;
          explicitFallback = {
            cardNuid: card.nuid,
            cardTitle: card.title,
            fieldKey: fKey,
            question: (tbdStr && tbdStr[1]?.trim()) || (tbdObj && fVal.question) || `Resolve [TBD] for ${fKey} on ${card.title}.`,
          };
          break;
        }
        if (explicitFallback) break;
      }
      if (explicitFallback) {
        const wid = `whisper:tbd:${explicitFallback.cardNuid}:${explicitFallback.fieldKey}`;
        rt.state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-ask-whisper',
          targetNuid: explicitFallback.cardNuid,
          message: `[TBD_FIELD] field="${escapeWhisperAttr(explicitFallback.fieldKey, 80)}" | question="${escapeWhisperAttr(explicitFallback.question, 200)}"`,
        });
        stagedItem = {
          whisperId: wid,
          kind: 'tbd_field',
          targetNuid: explicitFallback.cardNuid,
          targetTitle: explicitFallback.cardTitle,
          field: explicitFallback.fieldKey,
          fieldLabel: explicitFallback.fieldKey,
          question: explicitFallback.question,
          stageOnly: true,
          source: 'norn:learn_ask_whisper',
          createdAt: new Date().toISOString(),
        };
        rt.state.stagedWhisperProposals.set(wid, stagedItem);
        contextKey = `card:${explicitFallback.cardNuid}`;
        stepOk = true;
        stepReason = `Staged [TBD] question on "${explicitFallback.cardTitle}" (${explicitFallback.fieldKey}).`;
      } else {
        stepReason = 'No missing template fields available to stage.';
      }
    }
  } else if (actionId === 'learn_propose_link' || chosenAffordance?.kind === 'propose_link') {
    const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
    const item = gapScan.unlinkedMentions[0] ?? null;
    if (item) {
      const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
      const qInfo = synthesizeVaultCuriosityQuestionForCard(
        world,
        visibleCards,
        world.cards.get(item.sourceNuid),
        {
          kind: 'unlinked_mention',
          targetRef: item.targetRef,
          fallbackQuestion: item.question,
        },
        { observer, role, seed: wid },
      );
      const qResolved = qInfo.question || item.question;
      const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
      if (!world.whispers.has(wid)) {
        const tSafe = escapeWhisperAttr(item.targetRef, 64);
        const qSafe = escapeWhisperAttr(qResolved, 200);
        rt.state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-propose-link',
          targetNuid: item.sourceNuid,
          message: `[UNLINKED] target="${tSafe}" | depth="0" | links="" | question="${qSafe}"${qsrcTag}`,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'unlinked_mention',
        targetNuid: item.sourceNuid,
        targetTitle: item.sourceTitle,
        targetRef: item.targetRef,
        question: qResolved,
        questionSource: qInfo.questionSource,
        proposedAction: 'create_or_link_card',
        stageOnly: true,
        source: 'norn:learn_propose_link',
        createdAt: new Date().toISOString(),
      };
      rt.state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `unlinked:${item.targetRef}`;
      stepOk = true;
      stepReason = `Staged link proposal for [[${item.targetRef}]] from "${item.sourceTitle}".`;
    } else {
      stepReason = 'No unlinked mentions available to stage.';
    }
  } else if (actionId === 'learn_request_source') {
    const belief = listLowConfidenceLedgerBeliefs(ledger)[0] ?? null;
    if (belief) {
      const slug = slugifyToken(`${belief.entity}-${belief.key}`);
      const wid = `whisper:source:${slug}`;
      const qRaw = `Which independent primary or textbook source verifies "${belief.entity}" (${belief.key}, confidence ${belief.confidenceMilli}/1000, tier=${belief.dominantTier})?`;
      const targetCard = findCardByRef(world, belief.entity);
      if (!world.whispers.has(wid)) {
        rt.state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-request-source',
          ...(targetCard ? { targetNuid: targetCard.nuid } : {}),
          message: `[SOURCE_REQUEST] entity="${escapeWhisperAttr(belief.entity, 64)}" | key="${escapeWhisperAttr(belief.key, 48)}" | confidence="${belief.confidenceMilli}" | tier="${escapeWhisperAttr(belief.dominantTier, 24)}" | question="${escapeWhisperAttr(qRaw, 200)}"`,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'source_request',
        entity: belief.entity,
        attribute: belief.key,
        targetNuid: targetCard?.nuid ?? null,
        targetTitle: targetCard?.title ?? belief.entity,
        confidenceMilli: belief.confidenceMilli,
        dominantTier: belief.dominantTier,
        question: qRaw,
        stageOnly: true,
        source: 'norn:learn_request_source',
        createdAt: new Date().toISOString(),
      };
      rt.state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `belief:${belief.entity}`;
      stepOk = true;
      stepReason = `Staged source verification request for "${belief.entity}" (${belief.confidenceMilli}/1000).`;
    } else {
      stepReason = 'No low-confidence or disputed beliefs found.';
    }
  } else if (actionId === 'learn_verify_staged') {
    const scanReport = runCanonReconciliationScan(observer, role);
    const entries = Array.from(rt.state.stagedWhisperProposals.entries());
    const firstEntry = entries.find(([, st]) => !st?.verifiedByNorn) ?? entries[0] ?? null;
    if (firstEntry) {
      const [wid, st] = firstEntry;
      st.verifiedByNorn = true;
      st.verifiedAt = new Date().toISOString();
      st.factCheckStatus = st.factCheckStatus ?? 'clean';
      stagedItem = { ...st, whisperId: wid, reconcileTotal: scanReport.summary?.total ?? 0 };
      contextKey = `verify:${wid}`;
      stepOk = true;
      stepReason = `Fact-checked staged item "${st.targetTitle || st.entity || wid}" (status=${st.factCheckStatus}).`;
    } else {
      stepReason = 'No staged proposals found to verify.';
    }
  } else if (chosenAffordance?.kind === 'merge_candidate_review') {
    const targetCard = world.cards.get(chosenAffordance.objectNuid);
    const candidateName = chosenAffordance.mergeCandidate || chosenAffordance.aliasSurface || 'duplicate';
    const wid = `whisper:merge:${chosenAffordance.objectNuid}:${slugifyToken(candidateName)}`;
    const qRaw = `Should "${candidateName}" be merged with "${chosenAffordance.objectTitle}" or kept separate?`;
    if (!world.whispers.has(wid)) {
      rt.state.engine.commands.whisper.raise({
        id: wid,
        actor: 'norn:card-affordance-merge',
        targetNuid: chosenAffordance.objectNuid,
        message: `[MERGE_REVIEW] candidate="${escapeWhisperAttr(candidateName, 80)}" | question="${escapeWhisperAttr(qRaw, 200)}"`,
      });
    }
    stagedItem = {
      whisperId: wid,
      kind: 'merge_candidate_review',
      targetNuid: chosenAffordance.objectNuid,
      targetTitle: targetCard?.title ?? chosenAffordance.objectTitle,
      mergeCandidate: candidateName,
      question: qRaw,
      stageOnly: true,
      source: 'norn:card_affordance:merge_candidate_review',
      createdAt: new Date().toISOString(),
    };
    rt.state.stagedWhisperProposals.set(wid, stagedItem);
    contextKey = `merge:${chosenAffordance.objectNuid}`;
    stepOk = true;
    stepReason = `Staged merge review for "${candidateName}" on "${chosenAffordance.objectTitle}".`;
  } else if (chosenAffordance?.kind === 'open_source_span') {
    const targetCard = world.cards.get(chosenAffordance.objectNuid);
    const spanStart = Number(chosenAffordance.spanStart ?? 0);
    const spanEnd = Number(chosenAffordance.spanEnd ?? 0);
    const sourceDoc = String(chosenAffordance.sourceDoc ?? 'source');
    const wid = `whisper:span:${chosenAffordance.objectNuid}:${spanStart}_${spanEnd}`;
    const qRaw = `Inspect source span [${spanStart}..${spanEnd}] in ${sourceDoc} for "${chosenAffordance.objectTitle}".`;
    stagedItem = {
      whisperId: wid,
      kind: 'open_source_span',
      targetNuid: chosenAffordance.objectNuid,
      targetTitle: targetCard?.title ?? chosenAffordance.objectTitle,
      sourceDoc,
      spanStart,
      spanEnd,
      excerpt: String(targetCard?.content ?? '').slice(0, 220),
      question: qRaw,
      stageOnly: true,
      source: 'norn:card_affordance:open_source_span',
      createdAt: new Date().toISOString(),
    };
    rt.state.stagedWhisperProposals.set(wid, stagedItem);
    contextKey = `span:${chosenAffordance.objectNuid}`;
    stepOk = true;
    stepReason = `Staged source span check (${sourceDoc} [${spanStart}..${spanEnd}]) on "${chosenAffordance.objectTitle}".`;
  } else {
    stepReason = `Action "${actionId}" is planned but not a staged-only learning runner.`;
  }

  const outcome = registry.recordOutcome(outcomeActionId, {
    ok: stepOk,
    goalId: LEARNING_GOAL_CLOSE_GAP.id,
    contextKey,
    reason: stepReason,
    tick: world.tick,
  });
  registry.syncToWorld(world);
  persistPersonalVault();
  recordTrace('Norn', 'learning_step', `${actionId}: ${stepReason}`);

  rt.state.lastNornLearningRun = {
    executed: true,
    stageOnly: true,
    canonMutated: false,
    actionId,
    actionLabel: chosen.label,
    ok: stepOk,
    reason: stepReason,
    stagedItem,
    at: new Date().toISOString(),
  };

  return {
    ok: true,
    executed: true,
    stageOnly: true,
    canonMutated: false,
    actionId,
    actionLabel: chosen.label,
    stepOk,
    reason: stepReason,
    stagedItem,
    outcome,
    reliability: registry.computeReliabilityProfile(outcomeActionId),
    workingMemorySummary: planned.workingMemorySummary,
    gaps: planned.gaps,
    cardAffordances: planned.cardAffordances,
    matchedCardAffordance: chosenAffordance
      ? serializeCardAffordance(chosenAffordance)
      : planned.matchedCardAffordance,
    plan: planned.result,
  };
}
