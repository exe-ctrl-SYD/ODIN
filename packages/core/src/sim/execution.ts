// @target: /packages/core/src/sim/execution.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Convert validated GOAP/utility plan steps into authoritative behavior commands and handle HFSM interrupt preemption.

import type { EventBus } from '../time/eventBus';
import {
  SIMULATION_CONTRACT_VERSION,
  fingerprintFacts,
  satisfiesAll,
  type ActionDefinition,
  type ActionPlan,
  type AuthoritativeOutcome,
  type BehaviorCommand,
  type FactState,
  type SimulationInterrupt,
} from './contracts';
import { validatePlan } from './decisionPipeline';

export type ExecutionResult =
  | { status: 'complete' }
  | { status: 'blocked'; reason: 'unknown_action' | 'precondition_failed' | 'state_mismatch' }
  | { status: 'requested'; command: BehaviorCommand };

/**
 * Converts validated plan steps into commands. It publishes intent only:
 * authoritative systems must resolve each command and provide an outcome.
 */
export class BehaviorPlanExecutor {
  private stepIndex = 0;
  private pendingCommand: BehaviorCommand | null = null;

  public constructor(
    private readonly plan: ActionPlan,
    private readonly actions: readonly ActionDefinition[],
    private readonly bus: EventBus,
  ) {}

  public get nextStepIndex(): number {
    return this.stepIndex;
  }

  public requestNext(facts: FactState): ExecutionResult {
    if (this.stepIndex >= this.plan.steps.length) return { status: 'complete' };
    if (this.pendingCommand) return { status: 'requested', command: this.pendingCommand };
    if (this.stepIndex === 0 && fingerprintFacts(facts) !== this.plan.initialStateFingerprint) {
      return { status: 'blocked', reason: 'state_mismatch' };
    }
    const actionId = this.plan.steps[this.stepIndex].actionId;
    const action = this.actions.find(candidate => candidate.id === actionId);
    if (!action) return { status: 'blocked', reason: 'unknown_action' };
    if (!satisfiesAll(facts, action.preconditions)) {
      return { status: 'blocked', reason: 'precondition_failed' };
    }
    const command: BehaviorCommand = {
      contractVersion: SIMULATION_CONTRACT_VERSION,
      commandId: `${this.plan.id}:step:${this.stepIndex}`,
      entityId: this.plan.entityId,
      cycleId: this.plan.cycleId,
      planId: this.plan.id,
      goalId: this.plan.goalId,
      stepIndex: this.stepIndex,
      actionId,
      expectedStateFingerprint: fingerprintFacts(facts),
      effects: action.effects,
    };
    this.pendingCommand = command;
    this.bus.publish('simulation:behavior_step_requested', command);
    return { status: 'requested', command };
  }

  public acceptOutcome(outcome: AuthoritativeOutcome): boolean {
    const pending = this.pendingCommand;
    if (!pending) return false;
    const matches =
      outcome.commandId === pending.commandId
      && outcome.entityId === pending.entityId
      && outcome.cycleId === pending.cycleId
      && outcome.planId === this.plan.id
      && outcome.stepIndex === this.stepIndex
      && outcome.actionId === pending.actionId
      && fingerprintFacts(outcome.before) === pending.expectedStateFingerprint;
    if (!matches) return false;
    this.bus.publish('simulation:authoritative_outcome', outcome);
    this.pendingCommand = null;
    if (outcome.accepted) {
      this.stepIndex += 1;
    }
    return true;
  }
}

export type InterruptResolution =
  | { status: 'ignored'; reason: 'lower_priority' }
  | { status: 'preempted'; interrupt: SimulationInterrupt }
  | { status: 'resumed'; plan: ActionPlan; stepIndex: number }
  | { status: 'invalidated'; plan: ActionPlan };

export class HfsmInterruptController {
  private activeInterrupt: SimulationInterrupt | null = null;

  public constructor(
    private readonly plan: ActionPlan,
    private readonly executor: BehaviorPlanExecutor,
    private readonly actions: readonly ActionDefinition[],
    private readonly bus: EventBus,
  ) {}

  public interrupt(interrupt: SimulationInterrupt): InterruptResolution {
    if (this.activeInterrupt && this.activeInterrupt.priority >= interrupt.priority) {
      return { status: 'ignored', reason: 'lower_priority' };
    }
    this.activeInterrupt = interrupt;
    this.bus.publish('simulation:interrupt_triggered', interrupt);
    this.bus.publish('simulation:plan_preempted', {
      entityId: this.plan.entityId,
      cycleId: this.plan.cycleId,
      planId: this.plan.id,
      interruptId: interrupt.id,
      stepIndex: this.executor.nextStepIndex,
    });
    return { status: 'preempted', interrupt };
  }

  public resolve(facts: FactState): InterruptResolution {
    if (!this.activeInterrupt) return { status: 'resumed', plan: this.plan, stepIndex: this.executor.nextStepIndex };
    const interruptId = this.activeInterrupt.id;
    this.activeInterrupt = null;
    const stepIndex = this.executor.nextStepIndex;
    if (validatePlan(this.plan, facts, this.actions, stepIndex)) {
      this.bus.publish('simulation:plan_resumed', {
        entityId: this.plan.entityId,
        cycleId: this.plan.cycleId,
        planId: this.plan.id,
        interruptId,
        stepIndex,
      });
      return { status: 'resumed', plan: this.plan, stepIndex };
    }
    this.bus.publish('simulation:plan_invalidated', {
      entityId: this.plan.entityId,
      cycleId: this.plan.cycleId,
      planId: this.plan.id,
      interruptId,
      stepIndex,
      reason: 'preconditions_changed',
    });
    return { status: 'invalidated', plan: this.plan };
  }
}
