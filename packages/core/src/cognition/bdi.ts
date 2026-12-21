// @target: /packages/core/src/cognition/bdi.ts [new file] | @lang: typescript | @theory: Modal Epistemic Logic & Practical Reasoning (BDI)
// @intent: Provide subjective per-agent belief overlays (supporting stale/false beliefs behind Huginn) and persistent intention commitment stacks.

import { FIXED_SCALE, isTbdSentinel } from '../kernel/fixedMath';
import { filterCardForObserver, type ReadObserverContext } from '../knowledge/huginn/chokePoint';
import type { CoreWorldState } from '../persistence/store';
import {
  satisfiesAll,
  type ActionDefinition,
  type FactPredicate,
  type FactState,
  type FactValue,
  type GoalDefinition,
  type PlanResult,
  type SimulationCycle,
  type UtilityDrive,
} from '../sim/contracts';
import { planGoal, scoreDrive, scoreDriveFuzzy, type DriveSelection } from '../sim/decisionPipeline';
import { FactKind, isTbdMarker, type FactKindValue } from './arena';
import type { MetacognitiveModulationProfile } from './metacognitiveRsp';
import {
  evaluateBehavioralControlStep,
  type BehavioralControlStepInput,
  type BehavioralControlStepResult,
  type DualControlState,
} from './behavioralControl';

export interface BeliefEntry {
  readonly entityNuid: string;
  readonly key: string;
  readonly kind: FactKindValue;
  readonly value: FactValue;
  readonly milliValue: number;
  readonly confidenceMilli: number;
  readonly sourceTick: number;
  readonly sourceEventId?: string;
  readonly authority: 'perceived' | 'believed';
}

export type IntentionCommitmentMode = 'blind' | 'single_minded' | 'open_minded';

export interface BdiIntention {
  readonly id: string;
  readonly desireId: string;
  readonly goalId: string;
  readonly taskId?: string;
  readonly steps: readonly string[];
  currentStepIndex: number;
  readonly commitment: IntentionCommitmentMode;
  readonly dropConditions: readonly FactPredicate[];
  readonly reconsiderConditions: readonly FactPredicate[];
  readonly createdTick: number;
}

export interface BdiEvaluationResult {
  agentNuid: string;
  status: 'maintained' | 'committed' | 'dropped' | 'completed' | 'reconsidered' | 'idle';
  activeIntention: BdiIntention | null;
  replanned: boolean;
  driveSelection: DriveSelection | null;
  planResult: PlanResult | null;
  subjectiveFacts: FactState;
}

function classifyScalarForBelief(raw: unknown): { kind: FactKindValue; value: FactValue; milliValue: number } {
  if (isTbdMarker(raw)) {
    return { kind: FactKind.TBD, value: '[TBD]', milliValue: 0 };
  }
  if (typeof raw === 'boolean') {
    return { kind: FactKind.BOOL, value: raw, milliValue: raw ? FIXED_SCALE : 0 };
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && !isTbdSentinel(raw)) {
    return { kind: FactKind.MILLI, value: raw, milliValue: Math.round(raw * FIXED_SCALE) };
  }
  if (typeof raw === 'string') {
    return { kind: FactKind.SYMBOL, value: raw, milliValue: 0 };
  }
  if (raw === null) {
    return { kind: FactKind.UNSET, value: null, milliValue: 0 };
  }
  return { kind: FactKind.SYMBOL, value: JSON.stringify(raw), milliValue: 0 };
}

export class BdiAgentRuntime {
  // agentNuid -> subjectEntityNuid -> fieldKey -> BeliefEntry
  private readonly beliefs = new Map<string, Map<string, Map<string, BeliefEntry>>>();
  private readonly intentions = new Map<string, BdiIntention[]>();
  private intentionSeq = 0;

  private ensureEntityBeliefMap(agentNuid: string, entityNuid: string): Map<string, BeliefEntry> {
    let byEntity = this.beliefs.get(agentNuid);
    if (!byEntity) {
      byEntity = new Map();
      this.beliefs.set(agentNuid, byEntity);
    }
    let byKey = byEntity.get(entityNuid);
    if (!byKey) {
      byKey = new Map();
      byEntity.set(entityNuid, byKey);
    }
    return byKey;
  }

  public assertBelief(
    agentNuid: string,
    entityNuid: string,
    key: string,
    value: unknown,
    options: {
      confidenceMilli?: number;
      tick?: number;
      authority?: 'perceived' | 'believed';
      sourceEventId?: string;
    } = {},
  ): BeliefEntry {
    const map = this.ensureEntityBeliefMap(agentNuid, entityNuid);
    const classified = classifyScalarForBelief(value);
    const entry: BeliefEntry = {
      entityNuid,
      key,
      kind: classified.kind,
      value: classified.value,
      milliValue: classified.milliValue,
      confidenceMilli: Math.max(0, Math.min(FIXED_SCALE, Math.trunc(options.confidenceMilli ?? FIXED_SCALE))),
      sourceTick: options.tick ?? 0,
      ...(options.sourceEventId ? { sourceEventId: options.sourceEventId } : {}),
      authority: options.authority ?? 'believed',
    };
    map.set(key, entry);
    return entry;
  }

  /**
   * Opt-in Phase 7C Behavioral Control gate evaluating Dual Control (SES/SIS), Basson circular
   * activation, and refractory cooldown before committing or executing an agent intention.
   */
  public evaluateIntentionGate(
    _agentNuid: string,
    controlState: DualControlState,
    input?: BehavioralControlStepInput,
  ): BehavioralControlStepResult {
    return evaluateBehavioralControlStep(controlState, input);
  }

  public getBelief(agentNuid: string, entityNuid: string, key: string): BeliefEntry | undefined {
    return this.beliefs.get(agentNuid)?.get(entityNuid)?.get(key);
  }

  public getAllBeliefsForAgent(agentNuid: string): BeliefEntry[] {
    const byEntity = this.beliefs.get(agentNuid);
    if (!byEntity) return [];
    const out: BeliefEntry[] = [];
    for (const keyMap of byEntity.values()) {
      for (const entry of keyMap.values()) out.push(entry);
    }
    out.sort((a, b) => (a.entityNuid !== b.entityNuid ? (a.entityNuid < b.entityNuid ? -1 : 1) : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return out;
  }

  /**
   * Updates agent beliefs ONLY from Huginn-filtered observations of `world`.
   * Cards or fields blocked by Huginn leave existing beliefs untouched (preserving honest stale/false beliefs).
   */
  public observeFromCanon(
    agentNuid: string,
    world: CoreWorldState,
    ctx: ReadObserverContext,
    tick: number,
  ): { observedEntities: string[]; updatedBeliefCount: number } {
    const observedEntities: string[] = [];
    let updatedBeliefCount = 0;

    for (const card of world.cards.values()) {
      if (card.deleted) continue;
      const filtered = filterCardForObserver(world, card, ctx);
      if (!filtered) continue;

      observedEntities.push(filtered.nuid);
      if (filtered.parentPlaceNuid !== undefined && filtered.parentPlaceNuid !== null) {
        this.assertBelief(agentNuid, filtered.nuid, '__place', filtered.parentPlaceNuid, {
          confidenceMilli: FIXED_SCALE,
          tick,
          authority: 'perceived',
        });
        updatedBeliefCount += 1;
      }
      if (filtered.factionId !== undefined && filtered.factionId !== null) {
        this.assertBelief(agentNuid, filtered.nuid, '__faction', filtered.factionId, {
          confidenceMilli: FIXED_SCALE,
          tick,
          authority: 'perceived',
        });
        updatedBeliefCount += 1;
      }
      for (const key of Object.keys(filtered.fields)) {
        this.assertBelief(agentNuid, filtered.nuid, key, filtered.fields[key], {
          confidenceMilli: FIXED_SCALE,
          tick,
          authority: 'perceived',
        });
        updatedBeliefCount += 1;
      }
    }

    return { observedEntities: observedEntities.sort(), updatedBeliefCount };
  }

  /**
   * Projects Bayesian posterior distributions into an agent's probabilistic beliefs (MAP state + confidence).
   */
  public reviseBeliefsFromBayes(
    agentNuid: string,
    entityNuid: string,
    posteriors: Record<string, Record<string, number>>,
    tick: number,
  ): void {
    for (const nodeId of Object.keys(posteriors)) {
      const dist = posteriors[nodeId];
      let bestState = '';
      let bestProb = -1;
      for (const st of Object.keys(dist)) {
        const p = dist[st];
        if (p > bestProb || (p === bestProb && st < bestState)) {
          bestProb = p;
          bestState = st;
        }
      }
      if (bestState) {
        this.assertBelief(agentNuid, entityNuid, nodeId, bestState, {
          confidenceMilli: bestProb,
          tick,
          authority: 'believed',
        });
      }
    }
  }

  public getSubjectiveFacts(agentNuid: string, entityNuid: string): FactState {
    const out: Record<string, FactValue> = Object.create(null);
    const keyMap = this.beliefs.get(agentNuid)?.get(entityNuid);
    if (!keyMap) return out;
    for (const [k, entry] of keyMap.entries()) {
      if (entry.kind !== FactKind.UNSET) {
        out[k] = entry.value;
      }
    }
    return out;
  }

  public pushIntention(agentNuid: string, intention: BdiIntention): void {
    let stack = this.intentions.get(agentNuid);
    if (!stack) {
      stack = [];
      this.intentions.set(agentNuid, stack);
    }
    stack.push(intention);
  }

  public getIntentions(agentNuid: string): readonly BdiIntention[] {
    return this.intentions.get(agentNuid) ?? [];
  }

  public evaluateDesiresAndIntentions(
    agentNuid: string,
    options: {
      entityNuid: string;
      drives: readonly UtilityDrive[];
      goals: readonly GoalDefinition[];
      actions: readonly ActionDefinition[];
      cycle: SimulationCycle;
      commitment?: IntentionCommitmentMode;
      dropConditions?: readonly FactPredicate[];
      reconsiderConditions?: readonly FactPredicate[];
      useFuzzyScoring?: boolean;
      maxExploredStates?: number;
      rspModulation?: MetacognitiveModulationProfile;
      allowRspReconsider?: boolean;
    },
  ): BdiEvaluationResult {
    const facts = this.getSubjectiveFacts(agentNuid, options.entityNuid);
    const rspMod = options.rspModulation?.hasActiveTraces ? options.rspModulation : undefined;
    let stack = this.intentions.get(agentNuid);
    if (!stack) {
      stack = [];
      this.intentions.set(agentNuid, stack);
    }

    const goalById = new Map(options.goals.map((g) => [g.id, g]));

    if (stack.length > 0) {
      const top = stack[stack.length - 1];
      const topGoal = goalById.get(top.goalId);
      const goalCompleted = Boolean(topGoal && satisfiesAll(facts, topGoal.desiredFacts));
      const dropped = top.dropConditions.length > 0 && satisfiesAll(facts, top.dropConditions);

      if (goalCompleted) {
        stack.pop();
        return {
          agentNuid,
          status: 'completed',
          activeIntention: null,
          replanned: false,
          driveSelection: null,
          planResult: null,
          subjectiveFacts: facts,
        };
      }
      if (dropped) {
        stack.pop();
        return {
          agentNuid,
          status: 'dropped',
          activeIntention: null,
          replanned: false,
          driveSelection: null,
          planResult: null,
          subjectiveFacts: facts,
        };
      }

      const rspForcesAuditReconsider =
        Boolean(
          rspMod &&
          options.allowRspReconsider !== false &&
          top.commitment !== 'blind' &&
          (rspMod.shouldTriggerVerificationAudit || rspMod.recommendedBdiCommitment === 'open_minded'),
        );
      const shouldReconsider =
        (top.commitment === 'open_minded' &&
          top.reconsiderConditions.length > 0 &&
          satisfiesAll(facts, top.reconsiderConditions)) ||
        rspForcesAuditReconsider;

      if (!shouldReconsider) {
        return {
          agentNuid,
          status: 'maintained',
          activeIntention: top,
          replanned: false,
          driveSelection: null,
          planResult: null,
          subjectiveFacts: facts,
        };
      }

      stack.pop();
      // Proceed below to reconsider and commit new intention
    }

    const scorer = options.useFuzzyScoring !== false ? scoreDriveFuzzy : scoreDrive;
    const scores = options.drives.map((d) => scorer(d, facts));
    const ranked = [...scores].sort((a, b) => {
      const diff = Math.round(b.score * 1000) - Math.round(a.score * 1000);
      return diff !== 0 ? diff : a.driveId < b.driveId ? -1 : a.driveId > b.driveId ? 1 : 0;
    });
    const selected = ranked[0] && Math.round(ranked[0].score * 1000) > 0 ? ranked[0] : null;
    const driveSelection: DriveSelection = { selected, scores };

    if (!selected) {
      return {
        agentNuid,
        status: 'idle',
        activeIntention: null,
        replanned: false,
        driveSelection,
        planResult: null,
        subjectiveFacts: facts,
      };
    }

    const goal = goalById.get(selected.goalId);
    const planResult = planGoal({
      entityId: options.entityNuid,
      cycle: options.cycle,
      facts,
      goal,
      actions: options.actions,
      maxExploredStates: options.maxExploredStates ?? 256,
    });

    if (!planResult.ok) {
      return {
        agentNuid,
        status: 'idle',
        activeIntention: null,
        replanned: false,
        driveSelection,
        planResult,
        subjectiveFacts: facts,
      };
    }

    this.intentionSeq += 1;
    const intention: BdiIntention = {
      id: `intent:${agentNuid}:${this.intentionSeq}`,
      desireId: selected.driveId,
      goalId: selected.goalId,
      steps: planResult.plan.steps.map((s) => s.actionId),
      currentStepIndex: 0,
      commitment: options.commitment ?? (rspMod ? rspMod.recommendedBdiCommitment : 'single_minded'),
      dropConditions: options.dropConditions ?? [],
      reconsiderConditions: options.reconsiderConditions ?? [],
      createdTick: options.cycle.index,
    };
    stack.push(intention);

    return {
      agentNuid,
      status: 'committed',
      activeIntention: intention,
      replanned: true,
      driveSelection,
      planResult,
      subjectiveFacts: facts,
    };
  }
}
