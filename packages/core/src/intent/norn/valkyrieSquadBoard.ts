// @target: /packages/core/src/intent/norn/valkyrieSquadBoard.ts [new file] | @lang: typescript | @theory: Multi-Agent Coordination & Utility Track-Record Adaptation
// @intent: Connect Valkyrie speculative forks to Norn's SquadTacticsBoard (exclusive claims & shared facts) and record rejected/null outcomes in ActionRegistry so subsequent plans avoid failed branches.

import type { CoreCardRecord } from '../../persistence/store';
import type { ActionRegistry, RegisterActionInput, RegisteredActionRecord } from '../../sim/actionRegistry';
import type { FactValue, GoalDefinition } from '../../sim/contracts';
import {
  SquadTacticsBoard,
  weaveNornFate,
  type NornGoapGoal,
  type NornWeaveResult,
  type SmartObjectAffordanceRegistry,
} from './nornEngine';

export const VALKYRIE_STRATEGY_ACTION_IDS = [
  'valkyrie_skuld_explore',
  'valkyrie_eir_repair',
  'valkyrie_sigrun_verify',
] as const;

export type ValkyrieStrategyActionId = (typeof VALKYRIE_STRATEGY_ACTION_IDS)[number];

export const VALKYRIE_FORK_GOAL: NornGoapGoal = {
  id: 'goal_valkyrie_fork_resolution',
  label: 'Resolve Speculative Fork Hypothesis',
  sourceTag: '#research',
  domain: 'cognitive',
  description: 'Select the best Valkyrie branch strategy based on squad board claims and prior fork outcomes.',
  desiredFacts: [{ fact: 'fork_resolution_found', operator: 'truthy' }],
};

// Distinct parents/tags keep sibling-transfer math independent so one strategy's failure raises only its cost.
export const DEFAULT_VALKYRIE_STRATEGY_ACTIONS: readonly RegisterActionInput[] = [
  {
    id: 'valkyrie_skuld_explore',
    name: 'Skuld Exploratory Fork',
    domain: 'cognitive',
    cost: 1,
    pre: ['fork_exploration_ready == true'],
    eff: ['set fork_resolution_found = true', 'set hypothesis_explored = true'],
    tags: ['skuld_explore'],
    parents: ['skuld_exploratory'],
    author: 'system',
    status: 'approved',
    verb: 'explores_fork_on',
    primitive: 'SynthesizeKnowledge',
    bark: 'Skuld branching an exploratory what-if hypothesis inside isolated memory.',
    beat: 'explores an unfiltered hypothesis in a disposable speculative fork',
  },
  {
    id: 'valkyrie_eir_repair',
    name: 'Eir Boundary-Safe Repair Fork',
    domain: 'cognitive',
    cost: 1.4,
    pre: ['fork_exploration_ready == true'],
    eff: ['set fork_resolution_found = true', 'set boundary_repaired = true'],
    tags: ['eir_repair'],
    parents: ['eir_boundary_repair'],
    author: 'system',
    status: 'approved',
    verb: 'repairs_safely_on',
    primitive: 'SynthesizeKnowledge',
    bark: 'Eir pivoting to a boundary-safe repair fork.',
    beat: 'executes a boundary-safe repair after filtering blocked fields',
  },
  {
    id: 'valkyrie_sigrun_verify',
    name: 'Sigrun Invariant Verification Fork',
    domain: 'cognitive',
    cost: 1.8,
    pre: ['fork_exploration_ready == true'],
    eff: ['set fork_resolution_found = true', 'set invariant_verified = true'],
    tags: ['sigrun_verify'],
    parents: ['sigrun_invariant_audit'],
    author: 'system',
    status: 'approved',
    verb: 'verifies_invariants_on',
    primitive: 'GraphWalk',
    bark: 'Sigrun auditing structural invariants across speculative diffs.',
    beat: 'verifies structural and epistemic invariants inside a speculative fork',
  },
];

/** Registers default Valkyrie fork strategy @ACTs in an ActionRegistry without erasing outcome history. */
export function registerValkyrieStrategyActions(
  registry: ActionRegistry,
  options: { tick?: number } = {},
): RegisteredActionRecord[] {
  const out: RegisteredActionRecord[] = [];
  const tick = options.tick ?? 0;
  for (const act of DEFAULT_VALKYRIE_STRATEGY_ACTIONS) {
    const existing = registry.getAction(act.id);
    if (existing) {
      out.push(existing);
      continue;
    }
    const res = registry.registerAction(act, { allowOverwrite: false, tick });
    if (res.ok && res.record) {
      out.push(res.record);
    }
  }
  return out;
}

export function resolveValkyrieActionIdForBranch(
  branchId: string,
  actor?: string,
  explicitActionId?: string,
): string {
  const explicit = String(explicitActionId ?? '').trim();
  if (explicit) return explicit;
  const combined = `${branchId} ${actor ?? ''}`.toLowerCase();
  if (combined.includes('eir')) return 'valkyrie_eir_repair';
  if (combined.includes('sigrun') || combined.includes('sigr\u00fan')) return 'valkyrie_sigrun_verify';
  return 'valkyrie_skuld_explore';
}

export interface CoordinateValkyrieAgentInput {
  squadBoard: SquadTacticsBoard;
  squadId: string;
  agentId: string;
  targetName: string;
  locationName?: string;
  candidateGoals: readonly (GoalDefinition | NornGoapGoal)[];
  sharedFacts?: Record<string, FactValue>;
  actionRegistry: ActionRegistry;
  affordanceRegistry?: SmartObjectAffordanceRegistry;
  currentTick: number;
  claimTtlTicks?: number;
  seed?: number;
}

export interface CoordinateValkyrieAgentResult {
  agentId: string;
  squadId: string;
  claimedGoalId: string | null;
  claimRejectedGoalIds: string[];
  selectedGoalId: string | null;
  selectedActionId: string | null;
  selectedActionCost: number | null;
  plan: NornWeaveResult;
}

/**
 * Claims an available goal on `SquadTacticsBoard` for a concurrent Valkyrie agent,
 * posts shared situational facts, and plans the next action via `weaveNornFate`.
 */
export function coordinateValkyrieSquadAgent(
  input: CoordinateValkyrieAgentInput,
): CoordinateValkyrieAgentResult {
  const ttlTicks = Math.max(1, Math.trunc(input.claimTtlTicks ?? 30));
  const sharedFacts = input.sharedFacts ?? {};
  for (const key of Object.keys(sharedFacts)) {
    if (!Object.prototype.hasOwnProperty.call(sharedFacts, key)) continue;
    const val = sharedFacts[key];
    if (val === undefined) continue;
    input.squadBoard.postFact({
      id: `${input.squadId}:${input.agentId}:${key}:${input.currentTick}`,
      squadId: input.squadId,
      authorId: input.agentId,
      key,
      value: val,
      confidenceMilli: 900,
      postedAtTick: input.currentTick,
      ttlTicks,
    });
  }

  let claimedGoalId: string | null = null;
  const claimRejectedGoalIds: string[] = [];
  for (const g of input.candidateGoals) {
    const claimed = input.squadBoard.claimGoal({
      squadId: input.squadId,
      goalId: g.id,
      claimerId: input.agentId,
      claimedAtTick: input.currentTick,
      ttlTicks,
    });
    if (claimed) {
      claimedGoalId = g.id;
      break;
    }
    claimRejectedGoalIds.push(g.id);
  }

  registerValkyrieStrategyActions(input.actionRegistry, { tick: input.currentTick });
  const plan = weaveNornFate({
    actorName: input.agentId,
    targetName: input.targetName,
    locationName: input.locationName ?? 'Valkyrie Fork Scope',
    tags: ['#research'],
    domain: 'cognitive',
    facts: {
      fork_exploration_ready: true,
      ...sharedFacts,
    },
    goals: input.candidateGoals,
    ...(claimedGoalId ? { preferredGoalId: claimedGoalId } : {}),
    actionRegistry: input.actionRegistry,
    affordanceRegistry: input.affordanceRegistry,
    squadBoard: input.squadBoard,
    squadId: input.squadId,
    currentTick: input.currentTick,
    seed: input.seed ?? 1337,
  });

  const firstStep = plan.plannedSteps[0] ?? null;
  return {
    agentId: input.agentId,
    squadId: input.squadId,
    claimedGoalId,
    claimRejectedGoalIds,
    selectedGoalId: plan.selectedGoal?.id ?? null,
    selectedActionId: firstStep?.id ?? null,
    selectedActionCost: firstStep?.cost ?? null,
    plan,
  };
}

export interface ValkyrieForkOutcomeEntry {
  branchId: string;
  actor: string;
  actionId?: string;
  goalId?: string;
  ok: boolean;
  reason: string;
  blockedFields?: readonly string[];
  releaseClaim?: boolean;
}

export interface ValkyrieOutcomeRecordSummary {
  branchId: string;
  actor: string;
  actionId: string;
  ok: boolean;
  reason: string;
  successCount: number;
  failureCount: number;
  effectiveCost: number;
}

/**
 * Records accepted and rejected/null fork branch outcomes into `ActionRegistry`
 * and posts dead-end / resolution telemetry onto `SquadTacticsBoard`.
 */
export function recordValkyrieForkOutcomes(params: {
  registry: ActionRegistry;
  squadBoard?: SquadTacticsBoard;
  squadId?: string;
  focalNuid: string;
  tick: number;
  outcomes: readonly ValkyrieForkOutcomeEntry[];
}): { recorded: ValkyrieOutcomeRecordSummary[] } {
  registerValkyrieStrategyActions(params.registry, { tick: params.tick });
  const recorded: ValkyrieOutcomeRecordSummary[] = [];

  for (const entry of params.outcomes) {
    const actionId = resolveValkyrieActionIdForBranch(entry.branchId, entry.actor, entry.actionId);
    const goalId = entry.goalId ?? VALKYRIE_FORK_GOAL.id;
    const rec = params.registry.recordOutcome(actionId, {
      ok: entry.ok,
      tick: params.tick,
      goalId,
      contextKey: `fork:${params.focalNuid}`,
      reason: entry.reason,
    });
    const profile = params.registry.computeReliabilityProfile(actionId);
    if (rec) {
      recorded.push({
        branchId: entry.branchId,
        actor: entry.actor,
        actionId,
        ok: entry.ok,
        reason: entry.reason,
        successCount: rec.successCount,
        failureCount: rec.failureCount,
        effectiveCost: profile?.effectiveCost ?? rec.cost,
      });
    }

    if (params.squadBoard && params.squadId) {
      if (!entry.ok) {
        params.squadBoard.postFact({
          id: `${params.squadId}:deadend:${actionId}:${params.tick}`,
          squadId: params.squadId,
          authorId: entry.actor,
          key: `dead_end_${actionId}`,
          value: true,
          confidenceMilli: 920,
          postedAtTick: params.tick,
          ttlTicks: 30,
        });
        if (entry.blockedFields && entry.blockedFields.length > 0) {
          params.squadBoard.postFact({
            id: `${params.squadId}:blocked:${params.tick}`,
            squadId: params.squadId,
            authorId: entry.actor,
            key: 'blocked_fields_detected',
            value: true,
            confidenceMilli: 950,
            postedAtTick: params.tick,
            ttlTicks: 30,
          });
        }
      } else {
        params.squadBoard.postFact({
          id: `${params.squadId}:resolved:${actionId}:${params.tick}`,
          squadId: params.squadId,
          authorId: entry.actor,
          key: `resolved_${actionId}`,
          value: true,
          confidenceMilli: 950,
          postedAtTick: params.tick,
          ttlTicks: 30,
        });
      }
      if (entry.releaseClaim === true) {
        params.squadBoard.releaseClaim(params.squadId, goalId, entry.actor);
      }
    }
  }

  return { recorded };
}

export interface ValkyrieScopeLessonRecord {
  id: string;
  scopeRootNuid: string;
  waveIndex: number;
  branchId: string;
  actor: string;
  actionId: string;
  outcome: 'success' | 'dead_end';
  reason: string;
  blockedFields?: string[];
  structuralTags: string[];
  tick: number;
}

export function parseValkyrieScopeLessons(
  card: CoreCardRecord | undefined,
): ValkyrieScopeLessonRecord[] {
  const raw = card?.fields?.odin_scope_lessons_json;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: ValkyrieScopeLessonRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<ValkyrieScopeLessonRecord>;
      if (typeof rec.id !== 'string' || typeof rec.branchId !== 'string') continue;
      out.push({
        id: rec.id,
        scopeRootNuid: String(rec.scopeRootNuid ?? card?.nuid ?? ''),
        waveIndex: Number.isFinite(Number(rec.waveIndex)) ? Math.max(1, Math.trunc(Number(rec.waveIndex))) : 1,
        branchId: rec.branchId,
        actor: String(rec.actor ?? 'valkyrie'),
        actionId: String(rec.actionId ?? ''),
        outcome: rec.outcome === 'success' ? 'success' : 'dead_end',
        reason: String(rec.reason ?? ''),
        ...(Array.isArray(rec.blockedFields) ? { blockedFields: rec.blockedFields.map(String) } : {}),
        structuralTags: Array.isArray(rec.structuralTags) ? rec.structuralTags.map(String) : [],
        tick: Number.isFinite(Number(rec.tick)) ? Math.trunc(Number(rec.tick)) : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function appendValkyrieScopeLessons(
  existing: readonly ValkyrieScopeLessonRecord[],
  incoming: readonly ValkyrieScopeLessonRecord[],
  maxEntries = 50,
): ValkyrieScopeLessonRecord[] {
  const cap = Math.max(1, Math.trunc(maxEntries));
  const byId = new Map<string, ValkyrieScopeLessonRecord>();
  for (const item of existing) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && item.id) byId.set(item.id, item);
  }
  const merged = Array.from(byId.values());
  return merged.length <= cap ? merged : merged.slice(merged.length - cap);
}

export function buildScopeLessonsPromptContext(
  lessons: readonly ValkyrieScopeLessonRecord[],
): Record<string, FactValue> {
  const facts: Record<string, FactValue> = {};
  let deadEndCount = 0;
  let successCount = 0;
  for (const lesson of lessons) {
    if (lesson.outcome === 'dead_end') {
      deadEndCount += 1;
      if (lesson.actionId) {
        facts[`avoid_action_${lesson.actionId}`] = true;
      }
      if (lesson.blockedFields && lesson.blockedFields.length > 0) {
        facts.prior_blocked_fields_detected = true;
      }
    } else {
      successCount += 1;
      if (lesson.actionId) {
        facts[`proven_action_${lesson.actionId}`] = true;
      }
    }
  }
  facts.prior_dead_end_count = deadEndCount;
  facts.prior_success_count = successCount;
  return facts;
}
