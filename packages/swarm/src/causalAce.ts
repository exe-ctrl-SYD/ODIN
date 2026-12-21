// @target: /packages/swarm/src/causalAce.ts [new file] | @lang: typescript | @theory: Pearl's do-Calculus via Isolated Speculative Forks
// @intent: Opt-in Valkyrie fork runner estimating integer-milli Average Causal Effect `ACE = E[Y|do(X=1)] - E[Y|do(X=0)]` with Heimdall clearance enforcement and guaranteed fork disposal.

import {
  evaluateDoCalculusAce,
  type DoCalculusAceResult,
  type LoreEngineInstance,
  type ObserverRole,
} from '@workspace/core';
import { disposeForkBranch, forkSpeculativeBranch } from './index';

export interface ValkyrieDoCalculusAceOptions {
  readonly worldId?: string;
  readonly treatmentNuid: string;
  readonly outcomeId: string;
  readonly scopeRootNuid?: string;
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly trials?: number;
  /** Applies the isolated intervention `do(X = value)` strictly inside the forked branch engine. */
  readonly applyIntervention: (forkEngine: LoreEngineInstance, value: 0 | 1, trialIndex: number) => void;
  /** Measures outcome `Y` in integer milli (or returns `TBD_SENTINEL` when unknown). */
  readonly measureOutcomeMilli: (forkEngine: LoreEngineInstance, trialIndex: number) => number;
}

export interface ValkyrieDoCalculusAceResult extends DoCalculusAceResult {
  readonly mainCanonHashBefore: string;
  readonly mainCanonHashAfter: string;
  readonly mainCanonHashUnchanged: boolean;
}

/**
 * Estimates Pearl's Average Causal Effect (`ACE`) inside isolated scope-fenced Valkyrie branches.
 * - Enforces Heimdall clearance on `treatmentNuid` BEFORE opening any fork.
 * - Always disposes forked branches in `finally`.
 * - Verifies `mainEngine` canon hash is completely untouched.
 */
export function runValkyrieDoCalculusAce(
  mainEngine: LoreEngineInstance,
  options: ValkyrieDoCalculusAceOptions,
): ValkyrieDoCalculusAceResult {
  const worldId = options.worldId ?? 'default';
  const role: ObserverRole = options.role ?? 'external';
  const world = mainEngine.store.getWorld(worldId);
  const mainCanonHashBefore = mainEngine.queries.canonicalHash({ worldId });

  const treatmentCard = world.cards.get(options.treatmentNuid);
  const isSealedTreatment = Boolean(treatmentCard && treatmentCard.boundary?.state === 'sealed');

  const aceResult = evaluateDoCalculusAce({
    treatmentId: options.treatmentNuid,
    outcomeId: options.outcomeId,
    trials: options.trials ?? 1,
    isSealedTreatment,
    observerRole: role,
    runFork: (interventionValue, trialIndex) => {
      const forkEngine = forkSpeculativeBranch(mainEngine, {
        worldId,
        scopeRootNuid: options.scopeRootNuid,
        observer: options.observer,
        role,
        forkId: `ace-${options.treatmentNuid}-do${interventionValue}-t${trialIndex}`,
      });
      try {
        options.applyIntervention(forkEngine, interventionValue, trialIndex);
        const outcomeMilli = options.measureOutcomeMilli(forkEngine, trialIndex);
        const branchHash = forkEngine.queries.canonicalHash({ worldId });
        return {
          outcomeMilli,
          provenanceTag: `do(${options.treatmentNuid}=${interventionValue})@t${trialIndex}:${branchHash.slice(0, 8)}`,
        };
      } finally {
        disposeForkBranch(forkEngine);
      }
    },
  });

  const mainCanonHashAfter = mainEngine.queries.canonicalHash({ worldId });
  return {
    ...aceResult,
    mainCanonHashBefore,
    mainCanonHashAfter,
    mainCanonHashUnchanged: mainCanonHashBefore === mainCanonHashAfter,
  };
}
