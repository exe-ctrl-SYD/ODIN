// @target: /packages/core/src/sim/decisionPipeline.ts [new file] | @lang: typescript | @theory: Deterministic Agent Simulation & Fixed-Point Utility AI
// @intent: Score drives in fixed-point milli-units, select drives with deterministic tie-breaking, and plan GOAP goals.

import { FIXED_SCALE, compareCodeUnit, isTbdSentinel } from '../kernel/fixedMath';
import type { EventBus } from '../time/eventBus';
import {
  SIMULATION_CONTRACT_VERSION,
  applyEffects,
  clampUnit,
  fingerprintFacts,
  satisfiesAll,
  type ActionDefinition,
  type ActionPlan,
  type FactState,
  type FuzzyUtilityCurve,
  type GoalDefinition,
  type PlanResult,
  type SimulationCycle,
  type UtilityDrive,
  type UtilityScoreExplanation,
} from './contracts';

export interface DriveSelection {
  selected: UtilityScoreExplanation | null;
  scores: readonly UtilityScoreExplanation[];
}

function deterministicRank(seed: number, key: string): number {
  let hash = seed | 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x45d9f3b);
    hash ^= hash >>> 16;
  }
  return hash >>> 0;
}

export function scoreDrive(drive: UtilityDrive, facts: FactState): UtilityScoreExplanation {
  const baseScoreMilli = Math.max(0, Math.min(1000, Math.round(clampUnit(drive.baseScore) * 1000)));
  const baseScore = baseScoreMilli / 1000;
  let totalWeightMilli = 1000;
  let totalWeightedScoreMilli = baseScoreMilli;

  const contributions = drive.considerations.map((consideration) => {
    const matched = satisfiesAll(facts, [consideration.predicate]);
    const weightMilli = Math.max(
      0,
      Number.isFinite(consideration.weight) ? Math.round(consideration.weight * 1000) : 0,
    );
    const scoreMilli = Math.max(
      0,
      Math.min(
        1000,
        Math.round(
          clampUnit(matched ? consideration.scoreWhenTrue : consideration.scoreWhenFalse) * 1000,
        ),
      ),
    );
    const weightedScoreMilli = Math.floor((weightMilli * scoreMilli) / 1000);
    totalWeightMilli += weightMilli;
    totalWeightedScoreMilli += weightedScoreMilli;

    return {
      considerationId: consideration.id,
      matched,
      weight: weightMilli / 1000,
      score: scoreMilli / 1000,
      weightedScore: weightedScoreMilli / 1000,
    };
  });

  const finalScoreMilli = Math.max(
    0,
    Math.min(1000, Math.floor((totalWeightedScoreMilli * 1000) / totalWeightMilli)),
  );

  return {
    driveId: drive.id,
    goalId: drive.goalId,
    baseScore,
    score: finalScoreMilli / 1000,
    contributions,
  };
}

function evalCurveMilli(xMilli: number, curve: FuzzyUtilityCurve): number {
  const x = Math.trunc(xMilli);
  if (x <= curve.a) {
    if (curve.leftShoulder) return FIXED_SCALE;
    return x === curve.a && curve.a === curve.b ? FIXED_SCALE : 0;
  }
  if (x >= curve.d) {
    if (curve.rightShoulder) return FIXED_SCALE;
    return x === curve.d && curve.c === curve.d ? FIXED_SCALE : 0;
  }
  if (x >= curve.b && x <= curve.c) return FIXED_SCALE;
  if (x < curve.b) {
    const span = Math.max(1, curve.b - curve.a);
    return Math.max(0, Math.min(FIXED_SCALE, Math.floor(((x - curve.a) * FIXED_SCALE) / span)));
  }
  const span = Math.max(1, curve.d - curve.c);
  return Math.max(0, Math.min(FIXED_SCALE, Math.floor(((curve.d - x) * FIXED_SCALE) / span)));
}

/**
 * Evaluates a UtilityDrive with smooth trapezoidal fuzzy curves when `consideration.fuzzyCurve`
 * is provided, preserving crisp `[TBD]` non-coercion (`[TBD]` never collapses to `0` input).
 */
export function scoreDriveFuzzy(drive: UtilityDrive, facts: FactState): UtilityScoreExplanation {
  const baseScoreMilli = Math.max(0, Math.min(1000, Math.round(clampUnit(drive.baseScore) * 1000)));
  const baseScore = baseScoreMilli / 1000;
  let totalWeightMilli = 1000;
  let totalWeightedScoreMilli = baseScoreMilli;

  const contributions = drive.considerations.map((consideration) => {
    const weightMilli = Math.max(
      0,
      Number.isFinite(consideration.weight) ? Math.round(consideration.weight * 1000) : 0,
    );
    const rawVal = facts[consideration.predicate.fact];
    const isTbdVal =
      rawVal === '[TBD]' ||
      (typeof rawVal === 'string' && rawVal.trim().startsWith('[TBD')) ||
      (typeof rawVal === 'number' && isTbdSentinel(rawVal));

    let matched = false;
    let scoreMilli = 0;

    if (consideration.fuzzyCurve && !isTbdVal && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      const muMilli = evalCurveMilli(Math.round(rawVal * FIXED_SCALE), consideration.fuzzyCurve);
      matched = muMilli > 0;
      const falseMilli = Math.max(0, Math.min(1000, Math.round(clampUnit(consideration.scoreWhenFalse) * 1000)));
      const trueMilli = Math.max(0, Math.min(1000, Math.round(clampUnit(consideration.scoreWhenTrue) * 1000)));
      scoreMilli = Math.max(
        0,
        Math.min(1000, Math.floor((falseMilli * (1000 - muMilli) + trueMilli * muMilli) / 1000)),
      );
    } else if (!isTbdVal) {
      matched = satisfiesAll(facts, [consideration.predicate]);
      scoreMilli = Math.max(
        0,
        Math.min(
          1000,
          Math.round(clampUnit(matched ? consideration.scoreWhenTrue : consideration.scoreWhenFalse) * 1000),
        ),
      );
    }

    const weightedScoreMilli = Math.floor((weightMilli * scoreMilli) / 1000);
    totalWeightMilli += weightMilli;
    totalWeightedScoreMilli += weightedScoreMilli;

    return {
      considerationId: consideration.id,
      matched,
      weight: weightMilli / 1000,
      score: scoreMilli / 1000,
      weightedScore: weightedScoreMilli / 1000,
    };
  });

  const finalScoreMilli = Math.max(
    0,
    Math.min(1000, Math.floor((totalWeightedScoreMilli * 1000) / totalWeightMilli)),
  );

  return {
    driveId: drive.id,
    goalId: drive.goalId,
    baseScore,
    score: finalScoreMilli / 1000,
    contributions,
  };
}

export function selectDrive(
  drives: readonly UtilityDrive[],
  facts: FactState,
  seed: number,
): DriveSelection {
  const scores = drives.map((drive) =>
    drive.considerations.some((c) => Boolean(c.fuzzyCurve))
      ? scoreDriveFuzzy(drive, facts)
      : scoreDrive(drive, facts),
  );
  const ranked = [...scores].sort((left, right) => {
    const leftMilli = Math.round(left.score * 1000);
    const rightMilli = Math.round(right.score * 1000);
    if (rightMilli !== leftMilli) return rightMilli - leftMilli;
    const rankDifference =
      deterministicRank(seed, left.driveId) - deterministicRank(seed, right.driveId);
    return rankDifference || compareCodeUnit(left.driveId, right.driveId);
  });
  return {
    selected: ranked[0] && Math.round(ranked[0].score * 1000) > 0 ? ranked[0] : null,
    scores,
  };
}

interface SearchNode {
  facts: FactState;
  steps: string[];
  cost: number;
}

function makePlanId(
  entityId: string,
  cycleId: string,
  goalId: string,
  actionIds: readonly string[],
): string {
  return `plan:${entityId}:${cycleId}:${goalId}:${actionIds.join('>') || 'satisfied'}`;
}

export function pruneActionsByBlockers(
  actions: readonly ActionDefinition[],
  facts: FactState,
  activeBlockers?: readonly string[],
): { allowed: ActionDefinition[]; prunedIds: string[] } {
  const blockerSet = new Set<string>();
  for (const raw of activeBlockers ?? []) {
    const clean = String(raw ?? '').trim().toLowerCase().replace(/^#/, '');
    if (clean) blockerSet.add(clean);
  }
  const allowed: ActionDefinition[] = [];
  const prunedIds: string[] = [];
  for (const action of actions) {
    const blockers = action.blockedBy;
    if (!blockers || blockers.length === 0) {
      allowed.push(action);
      continue;
    }
    let blocked = false;
    for (const rawBlocker of blockers) {
      const norm = String(rawBlocker ?? '').trim().toLowerCase().replace(/^#/, '');
      if (!norm) continue;
      const factVal = Object.prototype.hasOwnProperty.call(facts, norm)
        ? facts[norm]
        : Object.prototype.hasOwnProperty.call(facts, `#${norm}`)
          ? facts[`#${norm}`]
          : undefined;
      if (blockerSet.has(norm) || factVal === true || factVal === 1) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      prunedIds.push(action.id);
    } else {
      allowed.push(action);
    }
  }
  return { allowed, prunedIds };
}

export function planGoal(options: {
  entityId: string;
  cycle: SimulationCycle;
  facts: FactState;
  goal: GoalDefinition | undefined;
  actions: readonly ActionDefinition[];
  activeBlockers?: readonly string[];
  maxExploredStates?: number;
  maxDepth?: number;
}): PlanResult {
  const { entityId, cycle, facts, goal } = options;
  if (!goal) {
    return {
      ok: false,
      failure: {
        entityId,
        cycleId: cycle.id,
        goalId: 'unknown',
        reason: 'unknown_goal',
        exploredStates: 0,
      },
    };
  }
  if (satisfiesAll(facts, goal.desiredFacts)) {
    return {
      ok: false,
      failure: {
        entityId,
        cycleId: cycle.id,
        goalId: goal.id,
        reason: 'goal_already_satisfied',
        exploredStates: 0,
      },
    };
  }

  const { allowed: unblockedActions } = pruneActionsByBlockers(
    options.actions,
    facts,
    options.activeBlockers,
  );
  const actionById = new Map(unblockedActions.map((action) => [action.id, action]));
  const orderedActions = [...unblockedActions].sort(
    (left, right) => left.cost - right.cost || compareCodeUnit(left.id, right.id),
  );
  const searchLimit = Math.max(1, options.maxExploredStates ?? 1_000);
  const frontier: SearchNode[] = [{ facts, steps: [], cost: 0 }];
  const bestCostByState = new Map([[fingerprintFacts(facts), 0]]);
  let exploredStates = 0;

  while (frontier.length > 0 && exploredStates < searchLimit) {
    frontier.sort(
      (left, right) =>
        left.cost - right.cost || compareCodeUnit(left.steps.join('>'), right.steps.join('>')),
    );
    const current = frontier.shift()!;
    exploredStates += 1;

    if (satisfiesAll(current.facts, goal.desiredFacts)) {
      const plan: ActionPlan = {
        contractVersion: SIMULATION_CONTRACT_VERSION,
        id: makePlanId(entityId, cycle.id, goal.id, current.steps),
        entityId,
        cycleId: cycle.id,
        goalId: goal.id,
        initialStateFingerprint: fingerprintFacts(facts),
        steps: current.steps.map((actionId) => ({
          actionId,
          cost: actionById.get(actionId)!.cost,
        })),
        totalCost: current.cost,
      };
      return { ok: true, plan };
    }

    if (options.maxDepth !== undefined && current.steps.length >= Math.max(0, Math.trunc(options.maxDepth))) {
      continue;
    }

    for (const action of orderedActions) {
      if (
        !Number.isFinite(action.cost) ||
        action.cost < 0 ||
        !satisfiesAll(current.facts, action.preconditions)
      ) {
        continue;
      }
      const nextFacts = applyEffects(current.facts, action.effects);
      const nextSteps = [...current.steps, action.id];
      const nextCost = current.cost + action.cost;
      const fingerprint = fingerprintFacts(nextFacts);
      const knownCost = bestCostByState.get(fingerprint);
      if (knownCost !== undefined && knownCost <= nextCost) continue;
      bestCostByState.set(fingerprint, nextCost);
      frontier.push({ facts: nextFacts, steps: nextSteps, cost: nextCost });
    }
  }

  return {
    ok: false,
    failure: {
      entityId,
      cycleId: cycle.id,
      goalId: goal.id,
      reason: frontier.length > 0 ? 'search_limit_reached' : 'no_plan',
      exploredStates,
    },
  };
}

export function validatePlan(
  plan: ActionPlan,
  facts: FactState,
  actions: readonly ActionDefinition[],
  fromStep = 0,
): boolean {
  if (fromStep === 0 && plan.initialStateFingerprint !== fingerprintFacts(facts)) return false;
  const actionById = new Map(actions.map((action) => [action.id, action]));
  let projected = facts;
  for (let index = fromStep; index < plan.steps.length; index += 1) {
    const action = actionById.get(plan.steps[index].actionId);
    if (!action || !satisfiesAll(projected, action.preconditions)) return false;
    projected = applyEffects(projected, action.effects);
  }
  return true;
}

export function runDecisionCycle(options: {
  entityId: string;
  cycle: SimulationCycle;
  facts: FactState;
  drives: readonly UtilityDrive[];
  goals: readonly GoalDefinition[];
  actions: readonly ActionDefinition[];
  bus: EventBus;
  maxExploredStates?: number;
}): { selection: DriveSelection; planResult: PlanResult | null } {
  const selection = selectDrive(options.drives, options.facts, options.cycle.seed);
  options.bus.publish('simulation:utility_evaluated', {
    entityId: options.entityId,
    cycleId: options.cycle.id,
    selectedDriveId: selection.selected?.driveId ?? null,
    scores: selection.scores,
  });
  if (!selection.selected) return { selection, planResult: null };

  const goal = options.goals.find((candidate) => candidate.id === selection.selected!.goalId);
  const planResult = planGoal({
    entityId: options.entityId,
    cycle: options.cycle,
    facts: options.facts,
    goal,
    actions: options.actions,
    maxExploredStates: options.maxExploredStates,
  });
  if (planResult.ok === true) {
    options.bus.publish('simulation:plan_created', planResult.plan);
  } else if ('failure' in planResult) {
    options.bus.publish('simulation:plan_failed', planResult.failure);
  }
  return { selection, planResult };
}
