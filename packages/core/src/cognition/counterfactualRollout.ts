// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/counterfactualRollout.ts | @lang: typescript | @theory: Checkpointed Counterfactual Frame Rollouts & Bounded MCTS Lookahead
// @intent: Wave W4 Frontier Leap 1 — Run deterministic, zero-clone dry-run rollouts over FactArena savepoints using integer IDs only, failing closed on FactArenaFullError and returning unknown_tbd for unmodeled side effects.

import { isTbdSentinel } from '../kernel/fixedMath';
import type { ActionDefinition, GoalDefinition } from '../sim/contracts';
import {
  FactArena,
  FactArenaFullError,
  type FactKindValue,
} from './arena';
import {
  createMctsTreePool,
  runMctsSearch,
  type MctsSearchResult,
  type MctsTreePool,
} from './mcts';

export const DEFAULT_COUNTERFACTUAL_MAX_STEPS = 16 as const;
export const DEFAULT_COUNTERFACTUAL_MAX_ROLLOUTS = 8 as const;

export type CounterfactualComparator = 'eq' | 'neq' | 'gte' | 'lte' | 'gt' | 'lt';

export interface CounterfactualCondition {
  readonly ruleId: string;
  readonly entityId: number;
  readonly keyId: number;
  readonly op: CounterfactualComparator;
  readonly valueMilli: number;
}

export interface CounterfactualEffect {
  readonly entityId: number;
  readonly keyId: number;
  readonly kind: FactKindValue;
  readonly value: number;
  readonly unmodeled?: boolean;
}

export interface CounterfactualFrameStep {
  readonly stepId: string;
  readonly preconditions?: readonly CounterfactualCondition[];
  readonly effects: readonly CounterfactualEffect[];
  readonly unmodeledSideEffect?: boolean;
}

export interface CounterfactualInvariantRule {
  readonly ruleId: string;
  readonly entityId: number;
  readonly keyId: number;
  readonly op: CounterfactualComparator;
  readonly valueMilli: number;
}

export type CounterfactualRolloutOutcome = 'consistent' | 'violates_invariant' | 'unknown_tbd';

export interface CounterfactualRolloutResult {
  readonly outcome: CounterfactualRolloutOutcome;
  readonly failingStepId: string | null;
  readonly failedRuleId: string | null;
  readonly minimalWitness: string | null;
  readonly stepsEvaluated: number;
  readonly rollbackVerified: boolean;
  readonly arenaFullFailedClosed: boolean;
  readonly beforeDigest: string;
  readonly afterDigest: string;
}

function compareMilli(actual: number, op: CounterfactualComparator, target: number): boolean {
  if (op === 'eq') return actual === target;
  if (op === 'neq') return actual !== target;
  if (op === 'gte') return actual >= target;
  if (op === 'lte') return actual <= target;
  if (op === 'gt') return actual > target;
  return actual < target;
}

function collectTrackedEntityIds(
  steps: readonly CounterfactualFrameStep[],
  invariants: readonly CounterfactualInvariantRule[],
  extra?: readonly number[],
): number[] {
  const seen = new Set<number>();
  if (extra) {
    for (let i = 0; i < extra.length; i += 1) {
      const id = extra[i];
      if (Number.isInteger(id) && id >= 0) seen.add(id);
    }
  }
  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    if (st.preconditions) {
      for (let j = 0; j < st.preconditions.length; j += 1) seen.add(st.preconditions[j].entityId);
    }
    for (let j = 0; j < st.effects.length; j += 1) seen.add(st.effects[j].entityId);
  }
  for (let i = 0; i < invariants.length; i += 1) seen.add(invariants[i].entityId);
  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Computes a deterministic integer-only FNV-1a digest across the active fact slots of
 * `entityIds` in `arena` to verify byte-identical rollback with zero graph cloning.
 */
export function computeFactArenaDigestHex(
  arena: FactArena,
  entityIds: readonly number[],
): string {
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x01000193 | 0;
  const mixInt = (n: number): void => {
    const v = Math.trunc(n) | 0;
    h1 ^= v;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= v + (h1 >>> 16);
    h2 = Math.imul(h2, 0x85ebca6b);
  };
  const sortedIds = entityIds.slice().sort((a, b) => a - b);
  for (let i = 0; i < sortedIds.length; i += 1) {
    const eid = sortedIds[i];
    const rows: number[] = [];
    arena.forEachEntityFact(eid, (keyId, kind, value, rev, authority, visibility) => {
      rows.push(keyId, kind, value, rev, authority, visibility);
    });
    // Sort records by keyId (stride 6) for deterministic order regardless of hash-table slot order
    const count = rows.length / 6;
    const order: number[] = [];
    for (let r = 0; r < count; r += 1) order.push(r);
    order.sort((a, b) => rows[a * 6] - rows[b * 6]);
    mixInt(eid);
    mixInt(count);
    for (let r = 0; r < count; r += 1) {
      const base = order[r] * 6;
      mixInt(rows[base]);
      mixInt(rows[base + 1]);
      mixInt(rows[base + 2]);
      mixInt(rows[base + 3]);
      mixInt(rows[base + 4]);
      mixInt(rows[base + 5]);
    }
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Runs a bounded checkpointed counterfactual dry-run rollout directly on `FactArena`
 * using integer IDs only. Always rolls back in `finally` and verifies post-rollback
 * digest parity; fails closed on `FactArenaFullError` and returns `unknown_tbd` for
 * unmodeled side effects or `[TBD]` sentinel operands.
 */
export function runCounterfactualFrameRollout(options: {
  readonly arena: FactArena;
  readonly steps: readonly CounterfactualFrameStep[];
  readonly invariants?: readonly CounterfactualInvariantRule[];
  readonly trackedEntityIds?: readonly number[];
  readonly maxSteps?: number;
}): CounterfactualRolloutResult {
  const { arena, steps } = options;
  const invariants = options.invariants ?? [];
  const stepCap = Math.max(
    1,
    Math.min(DEFAULT_COUNTERFACTUAL_MAX_STEPS, Math.trunc(options.maxSteps ?? DEFAULT_COUNTERFACTUAL_MAX_STEPS)),
  );
  const boundedSteps = steps.slice(0, stepCap);
  const trackedIds = collectTrackedEntityIds(boundedSteps, invariants, options.trackedEntityIds);

  const beforeDigest = computeFactArenaDigestHex(arena, trackedIds);
  const mark = arena.checkpoint();

  let outcome: CounterfactualRolloutOutcome = 'consistent';
  let failingStepId: string | null = null;
  let failedRuleId: string | null = null;
  let minimalWitness: string | null = null;
  let stepsEvaluated = 0;
  let arenaFullFailedClosed = false;

  try {
    for (let i = 0; i < boundedSteps.length; i += 1) {
      const step = boundedSteps[i];
      stepsEvaluated += 1;

      if (step.preconditions) {
        let stopped = false;
        for (let p = 0; p < step.preconditions.length; p += 1) {
          const cond = step.preconditions[p];
          const actual = arena.getNumericMilli(cond.entityId, cond.keyId);
          if (isTbdSentinel(actual)) {
            outcome = 'unknown_tbd';
            failingStepId = step.stepId;
            failedRuleId = cond.ruleId;
            minimalWitness = `pre:${cond.entityId}:${cond.keyId}=TBD`;
            stopped = true;
            break;
          }
          if (!compareMilli(actual, cond.op, Math.trunc(cond.valueMilli))) {
            outcome = 'violates_invariant';
            failingStepId = step.stepId;
            failedRuleId = cond.ruleId;
            minimalWitness = `pre:${cond.entityId}:${cond.keyId}=${actual}`;
            stopped = true;
            break;
          }
        }
        if (stopped) break;
      }

      if (step.unmodeledSideEffect === true) {
        outcome = 'unknown_tbd';
        failingStepId = step.stepId;
        failedRuleId = 'UNMODELED_SIDE_EFFECT';
        minimalWitness = `step:${step.stepId}:unmodeled`;
        break;
      }

      let unmodeledEffect = false;
      for (let e = 0; e < step.effects.length; e += 1) {
        const eff = step.effects[e];
        if (eff.unmodeled === true) {
          outcome = 'unknown_tbd';
          failingStepId = step.stepId;
          failedRuleId = 'UNMODELED_EFFECT';
          minimalWitness = `eff:${eff.entityId}:${eff.keyId}:unmodeled`;
          unmodeledEffect = true;
          break;
        }
        arena.setFact(eff.entityId, eff.keyId, eff.kind, Math.trunc(eff.value));
      }
      if (unmodeledEffect) break;

      let invStopped = false;
      for (let r = 0; r < invariants.length; r += 1) {
        const inv = invariants[r];
        const actual = arena.getNumericMilli(inv.entityId, inv.keyId);
        if (isTbdSentinel(actual)) {
          outcome = 'unknown_tbd';
          failingStepId = step.stepId;
          failedRuleId = inv.ruleId;
          minimalWitness = `inv:${inv.entityId}:${inv.keyId}=TBD`;
          invStopped = true;
          break;
        }
        if (!compareMilli(actual, inv.op, Math.trunc(inv.valueMilli))) {
          outcome = 'violates_invariant';
          failingStepId = step.stepId;
          failedRuleId = inv.ruleId;
          minimalWitness = `inv:${inv.entityId}:${inv.keyId}=${actual}`;
          invStopped = true;
          break;
        }
      }
      if (invStopped) break;
    }
  } catch (err) {
    if (err instanceof FactArenaFullError) {
      outcome = 'violates_invariant';
      failedRuleId = 'FACT_ARENA_FULL';
      minimalWitness = `arena:${err.activeCount}/${err.capacity}`;
      arenaFullFailedClosed = true;
    } else {
      throw err;
    }
  } finally {
    arena.rollback(mark);
  }

  const afterDigest = computeFactArenaDigestHex(arena, trackedIds);
  const afterMark = arena.checkpoint();
  const rollbackVerified = afterDigest === beforeDigest && afterMark.revision === mark.revision;

  return {
    outcome,
    failingStepId,
    failedRuleId,
    minimalWitness,
    stepsEvaluated,
    rollbackVerified,
    arenaFullFailedClosed,
    beforeDigest,
    afterDigest,
  };
}

/**
 * Multi-hop bounded counterfactual search reusing Odin's existing flat-typed-array
 * `mcts.ts` pool, strictly capped at `maxSteps <= 16` and `maxRollouts <= 8`.
 */
export function runBoundedCounterfactualMctsRollout(options: {
  readonly arena: FactArena;
  readonly entityId: number;
  readonly actions: readonly ActionDefinition[];
  readonly goal: GoalDefinition;
  readonly leverageOrderIds?: readonly string[];
  readonly maxSteps?: number;
  readonly maxRollouts?: number;
  readonly seed?: number;
  readonly pool?: MctsTreePool;
}): {
  readonly search: MctsSearchResult;
  readonly rollbackVerified: boolean;
  readonly beforeDigest: string;
  readonly afterDigest: string;
} {
  const maxSteps = Math.max(
    1,
    Math.min(DEFAULT_COUNTERFACTUAL_MAX_STEPS, Math.trunc(options.maxSteps ?? DEFAULT_COUNTERFACTUAL_MAX_STEPS)),
  );
  const maxRollouts = Math.max(
    1,
    Math.min(DEFAULT_COUNTERFACTUAL_MAX_ROLLOUTS, Math.trunc(options.maxRollouts ?? DEFAULT_COUNTERFACTUAL_MAX_ROLLOUTS)),
  );
  let orderedActions = options.actions.slice();
  if (options.leverageOrderIds && options.leverageOrderIds.length > 0) {
    const rankById = new Map<string, number>();
    for (let i = 0; i < options.leverageOrderIds.length; i += 1) {
      if (!rankById.has(options.leverageOrderIds[i])) {
        rankById.set(options.leverageOrderIds[i], i);
      }
    }
    orderedActions.sort((a, b) => {
      const ra = rankById.get(a.id) ?? 1_000_000;
      const rb = rankById.get(b.id) ?? 1_000_000;
      return ra - rb;
    });
  }

  const beforeDigest = computeFactArenaDigestHex(options.arena, [options.entityId]);
  const mark = options.arena.checkpoint();
  let search: MctsSearchResult;
  try {
    const pool = options.pool ?? createMctsTreePool(256);
    search = runMctsSearch({
      arena: options.arena,
      entityId: options.entityId,
      actions: orderedActions,
      goal: options.goal,
      maxIterations: maxRollouts,
      maxRolloutDepth: maxSteps,
      seed: options.seed ?? 1337,
      pool,
    });
  } finally {
    options.arena.rollback(mark);
  }
  const afterDigest = computeFactArenaDigestHex(options.arena, [options.entityId]);
  const rollbackVerified = afterDigest === beforeDigest && options.arena.checkpoint().revision === mark.revision;
  return { search, rollbackVerified, beforeDigest, afterDigest };
}
