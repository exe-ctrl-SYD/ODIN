// @target: /packages/core/src/sim/contracts.ts [new file] | @lang: typescript | @theory: Deterministic Agent Simulation & STRIPS Planning
// @intent: Defines versioned simulation cycle, fact state, utility drive, GOAP plan, and authoritative outcome contracts.

import { isTbdSentinel } from '../kernel/fixedMath';
import type { EntityId } from '../time/types';

export const SIMULATION_CONTRACT_VERSION = 1 as const;

export type SimulationContractVersion = typeof SIMULATION_CONTRACT_VERSION;
export type FactValue = string | number | boolean | null;
export type FactState = Readonly<Record<string, FactValue>>;

export interface SimulationCycle {
  contractVersion: SimulationContractVersion;
  id: string;
  index: number;
  seed: number;
  elapsedMs: number;
}

export interface SimulationEntity {
  id: EntityId;
  facts: FactState;
}

export type FactOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'greater_than_or_equal'
  | 'less_than'
  | 'less_than_or_equal'
  | 'truthy'
  | 'falsy';

export interface FactPredicate {
  fact: string;
  operator: FactOperator;
  value?: FactValue;
}

export type FactEffect =
  | { fact: string; operation: 'set'; value: FactValue }
  | { fact: string; operation: 'remove' }
  | { fact: string; operation: 'increment'; value: number };

export interface FuzzyUtilityCurve {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly leftShoulder?: boolean;
  readonly rightShoulder?: boolean;
}

export interface UtilityConsideration {
  id: string;
  predicate: FactPredicate;
  weight: number;
  scoreWhenTrue: number;
  scoreWhenFalse: number;
  fuzzyCurve?: FuzzyUtilityCurve;
}

export interface UtilityDrive {
  id: string;
  goalId: string;
  baseScore: number;
  considerations: readonly UtilityConsideration[];
}

export interface UtilityScoreContribution {
  considerationId: string;
  matched: boolean;
  weight: number;
  score: number;
  weightedScore: number;
}

export interface UtilityScoreExplanation {
  driveId: string;
  goalId: string;
  baseScore: number;
  score: number;
  contributions: readonly UtilityScoreContribution[];
}

export interface GoalDefinition {
  id: string;
  desiredFacts: readonly FactPredicate[];
}

export interface ActionDefinition {
  id: string;
  cost: number;
  preconditions: readonly FactPredicate[];
  effects: readonly FactEffect[];
  blockedBy?: readonly string[];
}

export interface PlanStep {
  actionId: string;
  cost: number;
}

export interface ActionPlan {
  contractVersion: SimulationContractVersion;
  id: string;
  entityId: EntityId;
  cycleId: string;
  goalId: string;
  initialStateFingerprint: string;
  steps: readonly PlanStep[];
  totalCost: number;
}

export interface PlanFailure {
  entityId: EntityId;
  cycleId: string;
  goalId: string;
  reason: 'unknown_goal' | 'goal_already_satisfied' | 'no_plan' | 'search_limit_reached';
  exploredStates: number;
}

export type PlanResult =
  | { ok: true; plan: ActionPlan }
  | { ok: false; failure: PlanFailure };

export interface BehaviorCommand {
  contractVersion: SimulationContractVersion;
  commandId: string;
  entityId: EntityId;
  cycleId: string;
  planId: string;
  goalId: string;
  stepIndex: number;
  actionId: string;
  expectedStateFingerprint: string;
  effects: readonly FactEffect[];
}

export interface AuthoritativeOutcome {
  contractVersion: SimulationContractVersion;
  commandId: string;
  entityId: EntityId;
  cycleId: string;
  planId: string;
  stepIndex: number;
  actionId: string;
  accepted: boolean;
  reason?: string;
  before: FactState;
  after: FactState;
}

export interface SimulationInterrupt {
  id: string;
  entityId: EntityId;
  cycleId: string;
  kind: 'survival' | 'hazard' | 'combat' | 'scripted';
  priority: number;
  reason: string;
}

export interface PlannerExtensionRequest {
  contractVersion: SimulationContractVersion;
  entityId: EntityId;
  cycle: SimulationCycle;
  facts: FactState;
  goal: GoalDefinition;
  actions: readonly ActionDefinition[];
}

export interface PlannerExtensionResult {
  status: 'planned' | 'not_applicable' | 'failed';
  plan?: ActionPlan;
  reason?: string;
}

/**
 * Extension contract for optional or specialized planners.
 *
 * `@deferred` **`navmesh`** (Post-Phase 5 — Optional Spatial Locomotion Pack):
 * Core NCCLM prioritizes graph/epistemic/symbolic reasoning; 2D/3D mesh pathfinding
 * stays explicitly deferred to an optional spatial domain pack via `DeferredPlannerExtension`.
 */
export interface PlannerExtension {
  readonly id: string;
  readonly kind: 'mcts' | 'htn' | 'navmesh';
  readonly contractVersion: SimulationContractVersion;
  plan(request: PlannerExtensionRequest): PlannerExtensionResult;
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function evaluatePredicate(facts: FactState, predicate: FactPredicate): boolean {
  const actual = facts[predicate.fact];
  if (
    actual === '[TBD]' ||
    (typeof actual === 'string' && actual.trim().startsWith('[TBD')) ||
    (typeof actual === 'number' && isTbdSentinel(actual))
  ) {
    return false;
  }
  switch (predicate.operator) {
    case 'equals':
      return actual === predicate.value;
    case 'not_equals':
      return actual !== predicate.value;
    case 'greater_than':
      return (
        typeof actual === 'number' &&
        typeof predicate.value === 'number' &&
        actual > predicate.value
      );
    case 'greater_than_or_equal':
      return (
        typeof actual === 'number' &&
        typeof predicate.value === 'number' &&
        actual >= predicate.value
      );
    case 'less_than':
      return (
        typeof actual === 'number' &&
        typeof predicate.value === 'number' &&
        actual < predicate.value
      );
    case 'less_than_or_equal':
      return (
        typeof actual === 'number' &&
        typeof predicate.value === 'number' &&
        actual <= predicate.value
      );
    case 'truthy':
      return Boolean(actual);
    case 'falsy':
      return !actual;
  }
}

export function satisfiesAll(facts: FactState, predicates: readonly FactPredicate[]): boolean {
  return predicates.every((predicate) => evaluatePredicate(facts, predicate));
}

export function applyEffects(facts: FactState, effects: readonly FactEffect[]): FactState {
  const next: Record<string, FactValue> = { ...facts };
  for (const effect of effects) {
    if (effect.operation === 'remove') {
      delete next[effect.fact];
    } else if (effect.operation === 'increment') {
      const current = next[effect.fact];
      next[effect.fact] = (typeof current === 'number' ? current : 0) + effect.value;
    } else {
      next[effect.fact] = effect.value;
    }
  }
  return next;
}

export function fingerprintFacts(facts: FactState): string {
  return JSON.stringify(
    Object.keys(facts)
      .sort()
      .map((key) => [key, facts[key]]),
  );
}
