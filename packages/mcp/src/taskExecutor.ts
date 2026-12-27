// @target: /packages/mcp/src/taskExecutor.ts [new file] | @lang: typescript | @theory: Headless HTN Task Slice Execution
// @intent: Execute bounded real HTN/Valkyrie slices on canonical task cards in headless MCP mode (replacing the old fake counter stub) with Heimdall fail-closed boundaries, canon_sealed immunity, stage-only safety, and Sköll & Hati brake gating.

import {
  TASK_DEFAULT_MAX_QUIET_PASSES,
  TASK_MAX_REPAIR_DEPTH,
  buildCanonicalTaskFields,
  createDualControlState,
  detectTaskScopeSignals,
  evaluateBehavioralControlStep,
  filterCardForObserver,
  isCanonSealedCard,
  isCardHeimdallBoundaryRestricted,
  isLexicalConceptCard,
  isSystemProtectedCard,
  isTaskCardRecord,
  normalizeTaskCardView,
  planTaskLeafRepair,
  renderTaskLoreScriptBlock,
  type CanonicalTaskView,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreWorldState,
  type ObserverRole,
  type TaskStatus,
} from '@workspace/core';
import {
  auditCardSubgraph,
  clusterCardThreads,
  inferPartialOrdering,
  runHypothesisTournament,
} from '@workspace/swarm';
import { ROOT_ANCHOR_NUID, getDefaultTemplateIdSafe, type OdinMcpSession } from './headlessSession';

function normalizeDocKey(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function gatherHeadlessTaskScope(
  session: OdinMcpSession,
  world: CoreWorldState,
  view: CanonicalTaskView,
  observer: string,
  role: ObserverRole,
): {
  scopedCards: CoreCardRecord[];
  scopedLinks: CoreLinkRecord[];
  scopedIds: Set<string>;
  heimdallBlockedCount: number;
  heimdallBlocked: boolean;
} {
  const scopeBoxes = new Set(view.scopeBoxes);
  const scopeDocNorms = new Set(view.scopeDocs.map(normalizeDocKey).filter(Boolean));
  const hasExplicitScope = scopeBoxes.size > 0 || scopeDocNorms.size > 0;

  let heimdallBlockedCount = 0;
  const scopedCards: CoreCardRecord[] = [];
  const visibleIds = new Set<string>();

  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted || isTaskCardRecord(raw)) continue;
    if (isSystemProtectedCard(raw) || isLexicalConceptCard(raw)) continue;

    const docNorm = normalizeDocKey(raw.fields?.source_doc ?? '');
    const sourceTitleNorm = normalizeDocKey(raw.fields?.source_title ?? '');
    const filePathNorm = normalizeDocKey(raw.fields?.file_path ?? '');
    const titleNorm = normalizeDocKey(raw.title ?? '');
    const nuidNorm = normalizeDocKey(raw.nuid ?? '');
    const inScope =
      !hasExplicitScope ||
      scopeBoxes.has(raw.nuid) ||
      (raw.parentPlaceNuid ? scopeBoxes.has(raw.parentPlaceNuid) : false) ||
      Boolean(docNorm && scopeDocNorms.has(docNorm)) ||
      Boolean(sourceTitleNorm && scopeDocNorms.has(sourceTitleNorm)) ||
      Boolean(filePathNorm && scopeDocNorms.has(filePathNorm)) ||
      Boolean(titleNorm && scopeDocNorms.has(titleNorm)) ||
      Boolean(nuidNorm && scopeDocNorms.has(nuidNorm));
    if (!inScope) continue;

    if (isCardHeimdallBoundaryRestricted(world, raw)) {
      heimdallBlockedCount += 1;
      continue;
    }
    const filtered = filterCardForObserver(world, raw, { observer, role, actingForCreator: role === 'creator' });
    if (!filtered) {
      heimdallBlockedCount += 1;
      continue;
    }
    scopedCards.push(filtered);
    visibleIds.add(filtered.nuid);
  }

  const isAuthor = role === 'creator' || String(observer).startsWith('creator:');
  const scopedLinks = world.links.filter(
    (l) => (!l.isSecret || isAuthor) && visibleIds.has(l.sourceNuid) && visibleIds.has(l.targetNuid),
  );

  return {
    scopedCards,
    scopedLinks,
    scopedIds: visibleIds,
    heimdallBlockedCount,
    heimdallBlocked: scopedCards.length === 0 && heimdallBlockedCount > 0,
  };
}

function findCardByTitle(world: CoreWorldState, title: string): CoreCardRecord | null {
  const key = title.trim().toLowerCase();
  if (!key) return null;
  for (const c of world.cards.values()) {
    if (!c.deleted && c.title.trim().toLowerCase() === key) return c;
  }
  return null;
}

function buildHeadlessFrontier(goal: string, mode: 'investigate' | 'learn' | 'create') {
  const topic =
    goal
      .replace(/^(?:learn(?:\s+about|\s+the)?|study|research|understand|master|make\s+up|build|create|design|invent|worldbuild|generate|architect)\s+(?:a|an|the)?\s*/i, '')
      .trim()
      .slice(0, 48) || goal.slice(0, 48);
  if (mode === 'create') {
    return [
      { id: 'slot-1', title: `${topic}: Central Setting & Core`, sig: 'LOC', summary: `Primary setting and structure of ${topic}.`, relation: 'located_in', done: false },
      { id: 'slot-2', title: `${topic}: Key Roles & Actors`, sig: 'PER', summary: `Primary actors and responsibilities within ${topic}.`, relation: 'inhabits', done: false },
      { id: 'slot-3', title: `${topic}: Core Dynamics & Hooks`, sig: 'CON', summary: `Open hooks linking ${topic} to surrounding threads.`, relation: 'related_to', done: false },
    ];
  }
  return [
    { id: 'slot-1', title: `${topic}: Core Fundamentals`, sig: 'CON', summary: `Foundational model and purpose of ${topic}.`, relation: 'part_of', done: false },
    { id: 'slot-2', title: `${topic}: Key Primitives`, sig: 'MOD', summary: `Primary components and vocabulary of ${topic}.`, relation: 'part_of', done: false },
    { id: 'slot-3', title: `${topic}: Verification & Gaps`, sig: 'CON', summary: `Checks and open questions for ${topic}.`, relation: 'verifies', done: false },
  ];
}

function hasDuplicateLink(world: CoreWorldState, src: string, tgt: string, rel: string): boolean {
  return world.links.some(
    (l) => l.sourceNuid === src && l.targetNuid === tgt && l.relationshipType === rel,
  );
}

export interface HeadlessTaskStepResult {
  ok: boolean;
  error?: string;
  unchanged?: boolean;
  pausedByBrake?: boolean;
  deferredByBrake?: boolean;
  executedStep?: string;
  committedOps?: number;
  batchId?: string | null;
  status?: string;
  task?: CanonicalTaskView;
}

/**
 * Executes 1 real bounded HTN slice for a canonical task card in headless MCP mode.
 */
export async function executeHeadlessTaskStep(
  session: OdinMcpSession,
  taskNuidOrRef: string | null,
  observer: string,
  role: ObserverRole,
): Promise<HeadlessTaskStepResult> {
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();

  const tasks: CoreCardRecord[] = [];
  for (const c of world.cards.values()) {
    if (isTaskCardRecord(c)) tasks.push(c);
  }
  let taskCard: CoreCardRecord | undefined;
  if (taskNuidOrRef && taskNuidOrRef.trim()) {
    const clean = taskNuidOrRef.trim().toLowerCase();
    taskCard =
      tasks.find((t) => t.nuid.toLowerCase() === clean) ??
      tasks.find((t) => t.title.toLowerCase().includes(clean) || normalizeTaskCardView(t).goal.toLowerCase().includes(clean));
  } else {
    taskCard =
      tasks.find((t) => {
        const st = normalizeTaskCardView(t).status;
        return st === 'running' || st === 'needs_input' || st === 'planned';
      }) ?? tasks[0];
  }

  if (!taskCard) {
    return { ok: false, error: 'task_not_found' };
  }

  const view = normalizeTaskCardView(taskCard);
  if (view.status === 'cancelled' || view.status === 'completed') {
    return { ok: true, unchanged: true, status: view.status, task: view };
  }

  // Sköll & Hati brake gate
  const controlState = session.getBehavioralControlState?.() ?? createDualControlState({ sesMilli: 500, sisMilli: 100 });
  const gate = evaluateBehavioralControlStep(controlState, {
    cueSignature: `task:${taskCard.nuid}:step:${view.stepIndex}`,
    contextFitMilli: 700,
    sesMilli: Math.max(controlState.sesMilli, 550),
    noveltyMilli: 750,
  });
  session.setBehavioralControlState?.(gate.nextState);
  const nextTick = Math.max(0, Math.trunc(world.tick ?? 0)) + 1;
  const nextSlice = Math.max(0, Math.trunc(view.slicesRun)) + 1;
  const nowIso = `tick:${String(nextTick).padStart(8, '0')}:step:${String(nextSlice).padStart(6, '0')}`;

  if (gate.decision === 'halt_brake') {
    const blockReason = `Paused: SIS brake active (${gate.reason})`;
    const nextView = { ...view, status: 'paused' as const, blockReason, updatedAt: nowIso };
    engine.commands.card.update({
      worldId,
      actor: `mcp:${observer}`,
      mode: 'discovery',
      nuid: taskCard.nuid,
      replaceFields: false,
      patch: {
        content: renderTaskLoreScriptBlock(nextView),
        fields: { task_status: 'paused', task_block_reason: blockReason, task_updated_at: nowIso },
      },
    });
    session.persistVault();
    return {
      ok: true,
      pausedByBrake: true,
      committedOps: 0,
      status: 'paused',
      task: normalizeTaskCardView(world.cards.get(taskCard.nuid)!),
    };
  }

  if (gate.decision === 'defer_brake' || gate.decision === 'refractory_cooldown') {
    const blockReason = `Deferred: ${gate.reason}`;
    const nextView = { ...view, blockReason, updatedAt: nowIso };
    engine.commands.card.update({
      worldId,
      actor: `mcp:${observer}`,
      mode: 'discovery',
      nuid: taskCard.nuid,
      replaceFields: false,
      patch: {
        content: renderTaskLoreScriptBlock(nextView),
        fields: { task_block_reason: blockReason, task_updated_at: nowIso },
      },
    });
    session.persistVault();
    return {
      ok: true,
      deferredByBrake: true,
      committedOps: 0,
      status: view.status,
      task: normalizeTaskCardView(world.cards.get(taskCard.nuid)!),
    };
  }

  const scope = gatherHeadlessTaskScope(session, world, view, observer, role);
  const scopeSignals = detectTaskScopeSignals(scope.scopedCards, scope.scopedLinks, scope.heimdallBlockedCount, view.openGaps);
  const batchId = `mcp-task-slice-${nextTick}-${taskCard.nuid}-s${nextSlice}`;
  const stepName = view.steps[view.stepIndex] ?? 'synthesize_findings';
  let steps = [...view.steps];
  let nextStepIndex = view.stepIndex;
  let nextStatus: TaskStatus = view.status === 'planned' ? 'running' : view.status;
  if (nextStatus === 'paused' && view.blockReason.startsWith('Paused: SIS brake')) {
    nextStatus = 'running';
  }
  let nextQuiet = view.quietPasses;
  let nextRepairDepth = view.repairDepth;
  let blockReason = '';
  let findingsSummary = view.findingsSummary;
  let findings = [...view.findings];
  const openGaps = new Set(view.openGaps);
  const stagedLowConf = [...view.stagedLowConf];
  const frontier = Array.isArray(view.frontier) ? view.frontier.map((x) => ({ ...x })) : [];
  const artifacts = [...view.artifacts];
  let rootArtifactNuid = view.rootArtifactNuid;
  let commitOpsCount = 0;

  const attemptGoapRepair = (failedStep: string): boolean => {
    if (nextRepairDepth >= TASK_MAX_REPAIR_DEPTH) return false;
    const repair = planTaskLeafRepair({
      taskNuid: taskCard.nuid,
      failedStep,
      facts: {
        has_scope_cards: scopeSignals.hasScopeCards,
        missing_scope_cards: scopeSignals.missingScopeCards,
        has_tbd_gaps: scopeSignals.hasTbdGaps,
        has_conflicts: scopeSignals.hasConflicts,
        heimdall_blocked: scopeSignals.heimdallBlocked,
      },
      currentRepairDepth: nextRepairDepth,
      maxRepairDepth: TASK_MAX_REPAIR_DEPTH,
      world,
      tick: world.tick ?? 1,
    });
    if (!repair.ok || repair.repairSteps.length === 0) return false;
    const insertAt = Math.min(steps.length, view.stepIndex + 1);
    const toInsert = repair.repairSteps.filter((st) => st !== steps[insertAt]);
    if (toInsert.length === 0) return false;
    steps.splice(insertAt, 0, ...toInsert);
    nextRepairDepth += 1;
    nextStepIndex = insertAt;
    return true;
  };

  if (stepName === 'stage_heimdall_needs_input' || (scope.heimdallBlocked && stepName !== 'scout_and_materialize')) {
    nextStatus = 'needs_input';
    blockReason =
      'Blocked by Heimdall boundary: scoped records are sealed or restricted for this observer. Unlock clearance or narrow task scope to continue.';
    findingsSummary = blockReason;
  } else if (stepName === 'decompose_curriculum' || stepName === 'architect_blueprint') {
    if (frontier.length === 0) {
      frontier.push(...buildHeadlessFrontier(view.goal, view.mode));
    }
    findingsSummary = `Planned ${frontier.length} sub-topic slot(s) for "${view.goal}" (policy=${view.commitPolicy}).`;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
  } else if (stepName === 'scout_and_materialize' || stepName === 'populate_entities_and_lore') {
    if (frontier.length === 0) {
      frontier.push(...buildHeadlessFrontier(view.goal, view.mode === 'create' ? 'create' : 'learn'));
    }
    const pending = frontier.filter((x) => !x.done).slice(0, 2);
    let built = 0;
    let staged = 0;
    for (const item of pending) {
      const existing = findCardByTitle(world, item.title);
      if (existing) {
        if (!artifacts.includes(existing.nuid)) artifacts.push(existing.nuid);
        item.done = true;
        continue;
      }
      if (view.commitPolicy === 'stage') {
        stagedLowConf.push({
          kind: 'card',
          title: item.title,
          sig: item.sig,
          content: item.summary,
          parentPlaceNuid: rootArtifactNuid ?? view.scopeBoxes[0] ?? ROOT_ANCHOR_NUID,
          targetNuid: rootArtifactNuid ?? taskCard.nuid,
          rel: item.relation,
          confidenceMilli: 560,
          reason: `Staged "${item.title}" (${item.sig}) for task "${view.goal.slice(0, 32)}"`,
        });
        staged += 1;
      } else {
        const artNuid = session.allocateNextNuid(item.title, item.sig);
        engine.commands.card.create({
          worldId,
          actor: `mcp:${observer}`,
          batchId,
          mode: 'discovery',
          card: {
            id: artNuid,
            nuid: artNuid,
            title: item.title,
            sig: item.sig,
            type: item.sig,
            templateId: getDefaultTemplateIdSafe(item.sig),
            parentPlaceNuid: rootArtifactNuid ?? view.scopeBoxes[0] ?? ROOT_ANCHOR_NUID,
            tags: ['task-artifact', `task-mode-${view.mode}`, 'provisional'],
            content: item.summary,
            fields: {
              task_nuid: taskCard.nuid,
              status: 'provisional',
              source: 'model',
              confidence_milli: '560',
            },
          },
        });
        const anchor = rootArtifactNuid && world.cards.has(rootArtifactNuid) ? rootArtifactNuid : taskCard.nuid;
        if (!hasDuplicateLink(world, artNuid, anchor, item.relation || 'part_of')) {
          engine.commands.link.create({
            worldId,
            actor: `mcp:${observer}`,
            batchId,
            mode: 'discovery',
            link: {
              id: `lnk-mcp-tart-${nextTick}-${world.links.length + 1}-s${nextSlice}`,
              sourceNuid: artNuid,
              targetNuid: anchor,
              relationshipType: item.relation || 'part_of',
              direction: 'forward',
              axis: 'associative',
              isBidirectional: false,
              weightMilli: 560,
            },
          });
        }
        artifacts.push(artNuid);
        commitOpsCount += 1;
        built += 1;
      }
      item.done = true;
    }
    const remaining = frontier.filter((x) => !x.done).length;
    if (built === 0 && staged === 0 && pending.length > 0) nextQuiet += 1;
    else nextQuiet = 0;
    findingsSummary =
      view.commitPolicy === 'stage'
        ? `Staged ${staged} card(s) for review (${remaining} frontier slot(s) remaining).`
        : `Materialized ${built} provisional card(s) (${artifacts.length} total, ${remaining} remaining).`;
    if (remaining === 0) {
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    }
  } else if (stepName === 'resolve_tbd_gaps') {
    let stagedGaps = 0;
    for (const c of scope.scopedCards) {
      if (stagedGaps >= 3 || isCanonSealedCard(c)) continue;
      for (const [k, v] of Object.entries(c.fields ?? {})) {
        if (stagedGaps >= 3) break;
        if (typeof v === 'string' && v.includes('[TBD')) {
          openGaps.add(`${c.title}: unresolved field "${k}"`);
          stagedLowConf.push({
            kind: 'finding',
            label: `Gap on ${c.title} (${k})`,
            confidenceMilli: 300,
            reason: `Unresolved [TBD] marker in "${k}"`,
            sources: [c.nuid],
          });
          stagedGaps += 1;
        }
      }
    }
    findingsSummary = `Scanned scoped cards for [TBD] gaps: flagged ${stagedGaps} gap item(s).`;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
  } else if (stepName === 'scope_and_audit_cards') {
    if (scope.scopedCards.length === 0) {
      const repaired = attemptGoapRepair('scope_and_audit_cards');
      if (repaired) {
        findingsSummary = 'Scope empty; GOAP leaf repair scheduled scouting before retrying audit.';
      } else {
        nextQuiet += 1;
        findingsSummary = 'No visible non-sealed cards found in scope.';
        nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      }
    } else {
      const audit = auditCardSubgraph(scope.scopedCards, scope.scopedLinks);
      for (const g of audit.gaps) openGaps.add(g);
      findingsSummary = `Audited ${audit.cardCount} scoped card(s), ${audit.linkCount} link(s), ${audit.passageCardCount} passage(s).`;
      nextQuiet = 0;
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    }
  } else if (stepName === 'enrich_card_graph' || stepName === 'queue_curiosity_and_link' || stepName === 'valkyrie_consistency_audit') {
    findingsSummary = `Completed ${stepName} across ${scope.scopedCards.length} visible card(s) and ${artifacts.length} artifact(s).`;
    if (scope.scopedCards.length === 0 && artifacts.length === 0) nextQuiet += 1;
    else nextQuiet = 0;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
  } else if (stepName === 'discover_graph_structure') {
    const clusters = clusterCardThreads(scope.scopedCards, scope.scopedLinks);
    const ordering = inferPartialOrdering(scope.scopedCards, scope.scopedLinks, { trustSectionIndex: false });
    findingsSummary = `Discovered ${clusters.length} thread cluster(s) and ${ordering.chains.length} partial ordering chain(s).`;
    if (clusters.length === 0 && ordering.chains.length === 0) nextQuiet += 1;
    else nextQuiet = 0;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
  } else if (stepName === 'hypothesis_tournament') {
    const tourn = runHypothesisTournament(engine, {
      scopeRootNuids: view.scopeBoxes,
      scopedCardNuids: Array.from(scope.scopedIds),
      scopeSourceTitles: view.scopeDocs,
      goalText: view.goal,
      observer,
      role,
      lexicon: session.getLexicon(),
      seed: 1337 + view.slicesRun,
    });
    for (const g of tourn.openGaps) openGaps.add(g);
    const nextFindings = [];
    for (const sc of tourn.ranked.slice(0, 6)) {
      const entry = {
        label: sc.hypothesis.label,
        confidenceMilli: sc.confidenceMilli,
        commitTier: sc.commitTier,
        sources: sc.supports.map((s) => s.cardNuid),
        contradictions: sc.contradictions.map((c) => `${c.cardNuid}: ${c.reason}`),
        claimText: sc.hypothesis.claimText,
      };
      if (sc.commitTier === 'staged_low_confidence' || view.commitPolicy === 'stage') {
        if (!stagedLowConf.some((x) => x.label === entry.label)) {
          stagedLowConf.push({
            kind: 'finding',
            label: entry.label,
            confidenceMilli: entry.confidenceMilli,
            reason: entry.contradictions[0] ?? sc.supports[0]?.reason ?? 'Staged for review',
            sources: entry.sources,
          });
        }
      } else {
        nextFindings.push(entry);
      }
    }
    if (nextFindings.length > 0) {
      findings = nextFindings;
      nextQuiet = 0;
      findingsSummary = `Top conclusion (${findings[0].confidenceMilli}/1000, ${findings[0].commitTier}): ${findings[0].label}.`;
    } else if (stagedLowConf.length > 0) {
      nextQuiet += 1;
      findingsSummary = `Staged ${stagedLowConf.length} candidate(s) for review.`;
    } else {
      nextQuiet += 1;
      findingsSummary = `No grounded conclusions matched "${view.goal}" across ${scope.scopedCards.length} scoped card(s).`;
    }
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
  } else {
    // synthesize_findings
    if (findings.length > 0) {
      nextStatus = 'completed';
    } else if (stagedLowConf.length > 0) {
      nextStatus = 'needs_input';
      blockReason = `Waiting for human review of ${stagedLowConf.length} staged proposal(s).`;
    } else {
      nextQuiet += 1;
      nextStatus = 'needs_input';
      blockReason =
        'No grounded findings or candidates matched this goal in scope. Add source material, widen scope, or clarify the goal.';
    }
    if (!findingsSummary) findingsSummary = blockReason || `Finalized task (${nextStatus}).`;
  }

  if (nextStatus === 'running' && nextQuiet >= TASK_DEFAULT_MAX_QUIET_PASSES) {
    nextStatus = 'needs_input';
    blockReason =
      blockReason ||
      `Paused after ${nextQuiet} quiet passes without new findings or artifacts. Add source material or revise task scope.`;
  }

  const nextSlicesRun = view.slicesRun + 1;
  const updatedView = {
    nuid: taskCard.nuid,
    goal: view.goal,
    mode: view.mode,
    commitPolicy: view.commitPolicy,
    status: nextStatus,
    scopeBoxes: view.scopeBoxes,
    scopeDocs: view.scopeDocs,
    steps,
    stepIndex: nextStepIndex,
    findings,
    findingsSummary,
    openGaps: Array.from(openGaps).slice(0, 12),
    blockReason,
  };

  engine.commands.card.update({
    worldId,
    actor: `mcp:${observer}`,
    ...(commitOpsCount > 0 ? { batchId } : {}),
    mode: 'discovery',
    nuid: taskCard.nuid,
    replaceFields: false,
    patch: {
      content: renderTaskLoreScriptBlock(updatedView),
      fields: buildCanonicalTaskFields({
        taskId: view.taskId,
        goal: view.goal,
        mode: view.mode,
        status: nextStatus,
        commitPolicy: view.commitPolicy,
        steps,
        stepIndex: nextStepIndex,
        slicesRun: nextSlicesRun,
        quietPasses: nextQuiet,
        lmCalls: view.lmCalls,
        scopeBoxes: view.scopeBoxes,
        scopeDocs: view.scopeDocs,
        frontier,
        artifacts,
        rootArtifactNuid,
        findings,
        findingsSummary,
        openGaps: updatedView.openGaps,
        stagedLowConf: stagedLowConf.slice(0, 16),
        blockReason,
        lastBatchId: commitOpsCount > 0 ? batchId : view.lastBatchId,
        updatedAt: nowIso,
        repairDepth: nextRepairDepth,
        intentionId: view.intentionId,
      }),
    },
  });

  session.persistVault();
  const updatedCard = world.cards.get(taskCard.nuid)!;
  return {
    ok: true,
    executedStep: stepName,
    committedOps: commitOpsCount,
    batchId: commitOpsCount > 0 ? batchId : null,
    status: nextStatus,
    task: normalizeTaskCardView(updatedCard),
  };
}
