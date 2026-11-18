// @target: /packages/core/src/sim/extensions.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Provide an explicit non-authoritative planner extension adapter for deferred planner families.

import {
  SIMULATION_CONTRACT_VERSION,
  type PlannerExtension,
  type PlannerExtensionRequest,
  type PlannerExtensionResult,
} from './contracts';

/**
 * Explicit non-authoritative adapter for deferred planner families. It cannot
 * return a plan, which prevents a placeholder from masquerading as simulation.
 */
export class DeferredPlannerExtension implements PlannerExtension {
  public readonly contractVersion = SIMULATION_CONTRACT_VERSION;

  public constructor(
    public readonly id: string,
    public readonly kind: 'mcts' | 'htn' | 'navmesh',
    private readonly reason = `${kind} planning is not implemented`,
  ) {}

  public plan(_request: PlannerExtensionRequest): PlannerExtensionResult {
    return { status: 'not_applicable', reason: this.reason };
  }
}
