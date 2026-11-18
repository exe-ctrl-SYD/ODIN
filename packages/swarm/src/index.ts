// @target: /packages/swarm/src/index.ts [new file] | @lang: typescript | @theory: Search, Game Theory & Event Sourcing
// @intent: Implement Odin speculative timeline branching, sub-agent Norn GOAP plan execution, deterministic outcome scoring, cherry-picking to canon, and core parameter adaptation.

import {
  CORE_ACTION_PACK,
  compareRank,
  createCoreDrives,
  createEngine,
  createInMemoryStore,
  deriveEntityComponentsOnRead,
  planCoreNarrativeFromDrives,
  planGoal,
  selectDrive,
  type ActionDefinition,
  type ChangeLogEntry,
  type CoreCardRecord,
  type FactValue,
  type GoalDefinition,
  type LoreEngineInstance,
  type UtilityDrive,
} from '@workspace/core';
import { synthesizeGroundedResponse } from '@workspace/linguistics';

export interface SubAgentCandidateWrite {
  targetNuid: string;
  title?: string;
  sig?: string;
  fields?: Record<string, unknown>;
  trackerUpdates?: ReadonlyArray<{ label: string; value: number; min?: number; max?: number }>;
}

export interface SubAgentStrategy {
  branchId: string;
  name: string;
  actor: string;
  driveWeights: Record<string, number>;
  facts: Record<string, FactValue>;
  goals?: readonly GoalDefinition[];
  customDrives?: readonly UtilityDrive[];
  customActions?: readonly ActionDefinition[];
  candidateWrites: readonly SubAgentCandidateWrite[];
  constraints?: {
    forbiddenFields?: readonly string[];
    requirePlanSuccess?: boolean;
    targetRiskCeiling?: number;
    riskScore?: number;
  };
}

export interface BranchOutcomeScore {
  goalScore: number;
  safetyScore: number;
  efficiencyScore: number;
  totalScore: number;
  verdict: 'overwhelming_success' | 'viable' | 'failed';
  reasons: string[];
}

export interface CorticalActivationTrace {
  sensoryTextacy: number;
  muninnCompressor: number;
  huginnGate: number;
  rspDrives: number;
  nornGoap: number;
  tracerySynthesis: number;
}

export interface SubAgentBranchResult {
  branchId: string;
  name: string;
  actor: string;
  focalNuid: string;
  branchCanonHash: string;
  branchRuntimeHash: string;
  selectedDriveId: string | null;
  selectedGoalId: string | null;
  planSteps: string[];
  planCost: number;
  skippedDiagnostics: Array<{ targetId: string; reason: string; detail: string }>;
  changes: ChangeLogEntry[];
  score: BranchOutcomeScore;
  synthesisProse: string;
  corticalActivation: CorticalActivationTrace;
  strategy: SubAgentStrategy;
  branchEngine: LoreEngineInstance;
}

export interface SpeculativeSwarmResult {
  worldId: string;
  focalNuid: string;
  mainCanonHashBefore: string;
  mainCanonHashAfter: string;
  branches: SubAgentBranchResult[];
  winner: SubAgentBranchResult | null;
  marginOverRunnerUp: number;
  recommendAutoCherryPick: boolean;
}

/**
 * Forks an isolated in-memory engine copy from `mainEngine` without mutating `mainEngine`.
 */
export function forkSpeculativeBranch(
  mainEngine: LoreEngineInstance,
  options: { worldId?: string } = {},
): LoreEngineInstance {
  const worldId = options.worldId ?? 'default';
  const sourceWorld = mainEngine.store.getWorld(worldId);

  const cards = Array.from(sourceWorld.cards.values()).map((c) => JSON.parse(JSON.stringify(c)) as CoreCardRecord);
  const branchStore = createInMemoryStore({
    [worldId]: {
      settings: {
        ...sourceWorld.settings,
        markSet: [...sourceWorld.settings.markSet],
        retiredNuids: [...sourceWorld.settings.retiredNuids],
      },
      tick: sourceWorld.tick,
      cards,
      links: sourceWorld.links.map((l) => ({ ...l })),
      epistemicEvents: sourceWorld.epistemicEvents.map((e) => ({ ...e })),
      memories: sourceWorld.memories.map((m) => ({ ...m, sourceFacts: [...m.sourceFacts] })),
    },
  });

  const branchWorld = branchStore.getWorld(worldId);
  branchWorld.intents = new Map(sourceWorld.intents);
  branchWorld.personas = new Map(sourceWorld.personas);
  for (const [k, v] of sourceWorld.runtimeTrackers.entries()) {
    branchWorld.runtimeTrackers.set(k, JSON.parse(JSON.stringify(v)));
  }
  for (const [k, v] of sourceWorld.scheduledEvents.entries()) {
    branchWorld.scheduledEvents.set(k, { ...v });
  }
  branchWorld.runtimeState = JSON.parse(JSON.stringify(sourceWorld.runtimeState));

  return createEngine({ store: branchStore });
}

export function deploySubAgent(
  mainEngine: LoreEngineInstance,
  options: {
    worldId?: string;
    focalNuid: string;
    strategy: SubAgentStrategy;
    seed?: number;
  },
): SubAgentBranchResult {
  const worldId = options.worldId ?? 'default';
  const seed = options.seed ?? 42;
  const strategy = options.strategy;
  const branchEngine = forkSpeculativeBranch(mainEngine, { worldId });
  const branchWorld = branchEngine.store.getWorld(worldId);

  // Force Discovery mode inside the isolated sandbox branch so diffs materialize directly on the branch
  branchEngine.commands.world.settings.update({
    actor: 'creator:odin',
    worldId,
    settings: { authoringMode: 'discovery' },
  });

  const focalCard = branchEngine.queries.card.get({
    worldId,
    nuid: options.focalNuid,
    observer: strategy.actor,
    role: 'writing-assistant',
  });
  const derived = focalCard
    ? deriveEntityComponentsOnRead(focalCard, {
        shadowEnabled: branchWorld.settings.shadowEnabled,
        excludeShadow: !branchWorld.settings.shadowEnabled,
      })
    : { componentIds: [] as string[] };

  const componentSet = new Set<string>([
    ...derived.componentIds,
    'core.Identity',
    'core.Place',
    'core.Knowledge',
    'core.Relationships',
    'core.Secrets',
    'core.Drives',
  ]);

  let selectedDriveId: string | null = null;
  let selectedGoalId: string | null = null;
  let planSteps: string[] = [];
  let planCost = 0;
  let skippedDiagnostics: Array<{ targetId: string; reason: string; detail: string }> = [];

  if (strategy.customDrives && strategy.goals && strategy.customActions) {
    const sel = selectDrive(strategy.customDrives, strategy.facts, seed);
    selectedDriveId = sel.selected?.driveId ?? null;
    selectedGoalId = sel.selected?.goalId ?? null;
    const goal = strategy.goals.find((g) => g.id === selectedGoalId);
    const pr = planGoal({
      entityId: options.focalNuid,
      cycle: { contractVersion: 1, id: `spec-${strategy.branchId}`, index: Math.max(1, branchWorld.tick), seed, elapsedMs: 0 },
      facts: strategy.facts,
      goal,
      actions: strategy.customActions,
    });
    if (pr.ok) {
      planSteps = pr.plan.steps.map((s) => s.actionId);
      planCost = pr.plan.totalCost;
    } else if ('failure' in pr) {
      skippedDiagnostics.push({
        targetId: pr.failure.goalId,
        reason: pr.failure.reason,
        detail: `Explored ${pr.failure.exploredStates} states`,
      });
    }
  } else {
    const coreDrives = createCoreDrives(strategy.driveWeights);
    const mergedFacts = { ...(focalCard?.fields ?? {}), ...strategy.facts } as Record<string, FactValue>;
    const report = planCoreNarrativeFromDrives({
      entityId: options.focalNuid,
      drives: coreDrives,
      componentsPresent: componentSet,
      facts: mergedFacts,
      cycle: { contractVersion: 1, id: `spec-${strategy.branchId}`, index: Math.max(1, branchWorld.tick), seed, elapsedMs: 0 },
      actions: CORE_ACTION_PACK,
    });
    selectedDriveId = report.driveSelection.selected?.driveId ?? null;
    selectedGoalId = report.selectedGoal?.id ?? null;
    skippedDiagnostics = report.skipped.map((s) => ({
      targetId: s.targetId,
      reason: s.reason,
      detail: s.detail,
    }));
    if (report.planResult && report.planResult.ok) {
      planSteps = report.planResult.plan.steps.map((s) => s.actionId);
      planCost = report.planResult.plan.totalCost;
    }
  }

  // Execute candidate mutations inside this isolated branch under a deterministic batchId
  const batchId = `spec-batch-${strategy.branchId}`;
  const reasons: string[] = [];
  let constraintFailed = false;
  let forbiddenViolation = false;
  let clampedViolation = false;
  const forbiddenSet = new Set((strategy.constraints?.forbiddenFields ?? []).map((f) => f.toLowerCase()));

  for (const write of strategy.candidateWrites) {
    if (write.fields) {
      for (const fk of Object.keys(write.fields)) {
        if (forbiddenSet.has(fk.toLowerCase())) {
          forbiddenViolation = true;
          constraintFailed = true;
          reasons.push(`Constraint breach: touched forbidden field "${fk}"`);
        }
      }
      const existing = branchEngine.queries.card.get({
        worldId,
        nuid: write.targetNuid,
        observer: 'creator:odin',
        role: 'creator',
      });
      if (existing) {
        branchEngine.commands.card.updateFields({
          worldId,
          actor: strategy.actor,
          nuid: existing.nuid,
          fields: write.fields,
          batchId,
          mode: 'discovery',
        });
      } else {
        branchEngine.commands.card.create({
          worldId,
          actor: strategy.actor,
          card: {
            nuid: write.targetNuid,
            title: write.title ?? write.targetNuid,
            sig: write.sig ?? 'LOR',
            fields: write.fields,
          },
          batchId,
          mode: 'discovery',
        });
      }
    }
    for (const tr of write.trackerUpdates ?? []) {
      const res = branchEngine.commands.runtime.setTracker({
        worldId,
        actor: strategy.actor,
        nuid: write.targetNuid,
        label: tr.label,
        value: tr.value,
        min: tr.min,
        max: tr.max,
      });
      if (res.bound !== null) {
        clampedViolation = true;
        reasons.push(`Tracker "${tr.label}" hit ${res.bound} clamp (${res.stored})`);
      }
    }
  }

  const riskScore = strategy.constraints?.riskScore ?? 0;
  const riskCeiling = strategy.constraints?.targetRiskCeiling ?? 100;
  if (riskScore > riskCeiling) {
    constraintFailed = true;
    reasons.push(`Risk ${riskScore} exceeded ceiling ${riskCeiling}`);
  }
  if (strategy.constraints?.requirePlanSuccess !== false && planSteps.length === 0) {
    constraintFailed = true;
    reasons.push('No satisfying GOAP plan path found');
  }

  const goalScore = planSteps.length > 0 && !constraintFailed ? 50 : planSteps.length > 0 ? 25 : 0;
  const safetyScore = forbiddenViolation ? 0 : constraintFailed ? 5 : Math.max(0, 35 - Math.round(riskScore * 0.3));
  const efficiencyScore = Math.max(0, 15 - planCost * 3 - (clampedViolation ? 5 : 0));
  const totalScore = Math.max(0, Math.min(100, goalScore + safetyScore + efficiencyScore));

  let verdict: BranchOutcomeScore['verdict'] = 'viable';
  if (constraintFailed || totalScore < 40) {
    verdict = 'failed';
  } else if (totalScore >= 80 && !clampedViolation) {
    verdict = 'overwhelming_success';
    reasons.push('Optimal GOAP path with clean invariant margins');
  } else {
    reasons.push('Completed within acceptable bounds');
  }

  const changes = branchEngine.queries.changes.list({ worldId, batchId });
  const ctxRes = branchEngine.queries.context.loreContext({
    worldId,
    focalNuid: options.focalNuid,
    observer: strategy.actor,
    role: 'writing-assistant',
    purpose: 'writing',
  });
  const synthesis = synthesizeGroundedResponse({
    seed,
    loreContextText: ctxRes.text,
    actorLabel: strategy.name,
    goalSummary: selectedGoalId ?? 'target state',
    planSteps,
    branchId: strategy.branchId,
    branchScore: totalScore,
  });

  const corticalActivation: CorticalActivationTrace = {
    sensoryTextacy: 1.0,
    muninnCompressor: ctxRes.allowed ? 0.92 : 0.3,
    huginnGate: ctxRes.allowed ? 1.0 : 0.1,
    rspDrives: selectedDriveId ? 0.95 : 0.4,
    nornGoap: planSteps.length > 0 ? 1.0 : 0.2,
    tracerySynthesis: synthesis.text.length > 0 ? 1.0 : 0.2,
  };

  return {
    branchId: strategy.branchId,
    name: strategy.name,
    actor: strategy.actor,
    focalNuid: options.focalNuid,
    branchCanonHash: branchEngine.queries.canonicalHash({ worldId }),
    branchRuntimeHash: branchEngine.queries.time.runtimeHash({ worldId }),
    selectedDriveId,
    selectedGoalId,
    planSteps,
    planCost,
    skippedDiagnostics,
    changes,
    score: { goalScore, safetyScore, efficiencyScore, totalScore, verdict, reasons },
    synthesisProse: synthesis.text,
    corticalActivation,
    strategy,
    branchEngine,
  };
}

/**
 * Forks K parallel isolated sub-agent futures, scores outcomes, and identifies the winning branch
 * without modifying `mainEngine`.
 */
export function runSpeculativeSwarm(
  mainEngine: LoreEngineInstance,
  options: {
    worldId?: string;
    focalNuid: string;
    strategies: readonly SubAgentStrategy[];
    seed?: number;
  },
): SpeculativeSwarmResult {
  const worldId = options.worldId ?? 'default';
  const mainCanonHashBefore = mainEngine.queries.canonicalHash({ worldId });

  const branches = options.strategies.map((strategy) =>
    deploySubAgent(mainEngine, {
      worldId,
      focalNuid: options.focalNuid,
      strategy,
      seed: options.seed,
    }),
  );

  branches.sort((a, b) => compareRank(a.score.totalScore, b.score.totalScore, a.branchId, b.branchId));

  const winner = branches.find((b) => b.score.verdict !== 'failed') ?? null;
  const runnerUpScore = branches[1]?.score.totalScore ?? 0;
  const marginOverRunnerUp = winner ? winner.score.totalScore - runnerUpScore : 0;

  return {
    worldId,
    focalNuid: options.focalNuid,
    mainCanonHashBefore,
    mainCanonHashAfter: mainEngine.queries.canonicalHash({ worldId }),
    branches,
    winner,
    marginOverRunnerUp,
    recommendAutoCherryPick: Boolean(winner && winner.score.verdict === 'overwhelming_success'),
  };
}

export interface CherryPickResult {
  ok: boolean;
  batchId: string;
  appliedChangeCount: number;
  adaptedParameters: boolean;
  promotedFields: Record<string, unknown>;
  canonHashBefore: string;
  canonHashAfter: string;
}

/**
 * Cherry-picks selected diffs from a winning branch into `mainEngine` as one undoable `batchId`,
 * optionally adapting the winning sub-agent's utility weights onto the core parameter entity.
 */
export function cherryPickBranchToCanon(
  mainEngine: LoreEngineInstance,
  branch: SubAgentBranchResult,
  options: {
    worldId?: string;
    actor?: string;
    changeIds?: readonly string[];
    adaptCoreParameters?: boolean;
    batchId?: string;
  } = {},
): CherryPickResult {
  const worldId = options.worldId ?? 'default';
  const actor = options.actor ?? 'creator:odin';
  const canonHashBefore = mainEngine.queries.canonicalHash({ worldId });
  const batchId = options.batchId ?? `cherry-${branch.branchId}-${mainEngine.journal.list(worldId).length + 1}`;
  const selectedIds = options.changeIds ? new Set(options.changeIds) : null;

  const targetChanges = branch.changes.filter((c) => !selectedIds || selectedIds.has(c.changeId));
  let appliedChangeCount = 0;
  const promotedFields: Record<string, unknown> = {};

  for (const chg of targetChanges) {
    for (const cd of chg.cardDiffs) {
      if (!cd.existedBefore && cd.existedAfter && cd.cardAfter) {
        mainEngine.commands.card.create({
          worldId,
          actor,
          card: cd.cardAfter,
          batchId,
          mode: 'discovery',
        });
        appliedChangeCount += 1;
      }
    }

    const fieldPatchByNuid = new Map<string, Record<string, unknown>>();
    for (const fd of chg.fieldDiffs) {
      if (fd.op === 'add' || fd.op === 'update') {
        const bag = fieldPatchByNuid.get(fd.nuid) ?? {};
        bag[fd.field] = fd.after;
        promotedFields[`${fd.nuid}.${fd.field}`] = fd.after;
        fieldPatchByNuid.set(fd.nuid, bag);
      }
    }
    for (const [nuid, fields] of fieldPatchByNuid.entries()) {
      mainEngine.commands.card.updateFields({
        worldId,
        actor,
        nuid,
        fields,
        batchId,
        mode: 'discovery',
      });
      appliedChangeCount += 1;
    }
  }

  let adaptedParameters = false;
  if (options.adaptCoreParameters !== false) {
    const paramPatch = {
      odin_winning_branch: branch.branchId,
      odin_winning_goal: branch.selectedGoalId ?? 'none',
      odin_drive_weights_json: JSON.stringify(branch.strategy.driveWeights),
      odin_last_score: branch.score.totalScore,
    };
    Object.assign(promotedFields, paramPatch);
    mainEngine.commands.card.updateFields({
      worldId,
      actor,
      nuid: branch.focalNuid,
      fields: paramPatch,
      batchId,
      mode: 'discovery',
    });
    adaptedParameters = true;
    appliedChangeCount += 1;
  }

  return {
    ok: true,
    batchId,
    appliedChangeCount,
    adaptedParameters,
    promotedFields,
    canonHashBefore,
    canonHashAfter: mainEngine.queries.canonicalHash({ worldId }),
  };
}
