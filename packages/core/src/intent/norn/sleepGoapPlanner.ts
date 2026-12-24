// @target: /packages/core/src/intent/norn/sleepGoapPlanner.ts | @lang: typescript | @theory: STRIPS Planning, Utility Cost Adaptation & Budgeted Consolidation
// @intent: Use Odin's core STRIPS GOAP planner (`planGoal` + `ActionRegistry`) to schedule Sleep consolidation jobs, balance budgets so discovery cannot starve merges/links, and adapt future job costs from real outcomes.

import {
  ActionRegistry,
  type RegisterActionInput,
  type RegisteredActionRecord,
} from '../../sim/actionRegistry';
import {
  SIMULATION_CONTRACT_VERSION,
  type ActionDefinition,
  type FactState,
  type GoalDefinition,
  type SimulationCycle,
} from '../../sim/contracts';
import { compareCodeUnit } from '../../kernel/fixedMath';
import { planGoal } from '../../sim/decisionPipeline';

export type SleepGoapJobKind =
  | 'triage_working_buffer'
  | 'merge_duplicates'
  | 'link_ideas'
  | 'revise_confidence'
  | 'discover_and_settle_tbd'
  | 'build_context';

export const SLEEP_GOAP_ACTION_IDS = [
  'sleep_merge_duplicates',
  'sleep_link_ideas',
  'sleep_revise_confidence',
  'sleep_discover_and_settle_tbd',
  'sleep_build_context',
  'sleep_triage_working_buffer',
] as const;

export type SleepGoapActionId = (typeof SLEEP_GOAP_ACTION_IDS)[number];

const ACTION_TO_JOB: Record<string, SleepGoapJobKind> = {
  sleep_triage_working_buffer: 'triage_working_buffer',
  sleep_merge_duplicates: 'merge_duplicates',
  sleep_link_ideas: 'link_ideas',
  sleep_revise_confidence: 'revise_confidence',
  sleep_discover_and_settle_tbd: 'discover_and_settle_tbd',
  sleep_build_context: 'build_context',
};

const JOB_TO_ACTION: Record<SleepGoapJobKind, SleepGoapActionId> = {
  triage_working_buffer: 'sleep_triage_working_buffer',
  merge_duplicates: 'sleep_merge_duplicates',
  link_ideas: 'sleep_link_ideas',
  revise_confidence: 'sleep_revise_confidence',
  discover_and_settle_tbd: 'sleep_discover_and_settle_tbd',
  build_context: 'sleep_build_context',
};

// Distinct parents/tags isolate ActionRegistry failure/success track-record adjustments per Sleep job.
export const DEFAULT_SLEEP_GOAP_ACTIONS: readonly RegisterActionInput[] = [
  {
    id: 'sleep_triage_working_buffer',
    name: 'Triage Working Episodic Buffer (Job 0)',
    domain: 'cognitive',
    cost: 0.95,
    pre: ['working_buffer_present == true'],
    eff: ['set working_buffer_triaged = true', 'set consolidation_progressed = true'],
    tags: ['sleep_triage'],
    parents: ['sleep_triage_family'],
    author: 'system',
    status: 'approved',
    verb: 'triages_working_buffer',
    primitive: 'ConsolidateCanon',
    bark: 'Sleep triaging bounded working buffer entries into staged proposals or expiry.',
    beat: 'stages salient working-buffer entries and drops expired chatter',
  },
  {
    id: 'sleep_merge_duplicates',
    name: 'Merge Duplicate & Scope-Confirmed Cards',
    domain: 'cognitive',
    cost: 1.0,
    pre: ['duplicates_present == true'],
    eff: ['set duplicates_resolved = true', 'set consolidation_progressed = true'],
    tags: ['sleep_merge'],
    parents: ['sleep_merge_family'],
    author: 'system',
    status: 'approved',
    verb: 'merges_duplicates',
    primitive: 'ConsolidateCanon',
    bark: 'Sleep merging duplicate identities while preserving provenance and scope.',
    beat: 'merges safe duplicate cards under one undoable batch',
  },
  {
    id: 'sleep_link_ideas',
    name: 'Link Related Entities & Reconcile Relations',
    domain: 'cognitive',
    cost: 1.1,
    pre: ['unlinked_cards_present == true'],
    eff: ['set graph_connected = true', 'set consolidation_progressed = true'],
    tags: ['sleep_link'],
    parents: ['sleep_link_family'],
    author: 'system',
    status: 'approved',
    verb: 'links_related_cards',
    primitive: 'GraphWalk',
    bark: 'Sleep connecting grounded concepts across prose and shared cues.',
    beat: 'creates verified directed semantic links across active cards',
  },
  {
    id: 'sleep_revise_confidence',
    name: 'Calibrate Belief Confidence & Dispute Contradictions',
    domain: 'cognitive',
    cost: 1.2,
    pre: ['confidence_work_present == true'],
    eff: ['set beliefs_calibrated = true', 'set consolidation_progressed = true'],
    tags: ['sleep_confidence'],
    parents: ['sleep_confidence_family'],
    author: 'system',
    status: 'approved',
    verb: 'calibrates_beliefs',
    primitive: 'AuditBeliefs',
    bark: 'Sleep updating belief confidence and disputing conflicting evidence.',
    beat: 'revises confidence and flags contradictions via BeliefLedger',
  },
  {
    id: 'sleep_discover_and_settle_tbd',
    name: 'Settle [TBD] Stubs & Discover Compound Concepts',
    domain: 'cognitive',
    cost: 1.4,
    pre: ['tbd_or_discovery_present == true'],
    eff: ['set tbds_settled = true', 'set consolidation_progressed = true'],
    tags: ['sleep_discover'],
    parents: ['sleep_discover_family'],
    author: 'system',
    status: 'approved',
    verb: 'settles_tbds',
    primitive: 'SynthesizeKnowledge',
    bark: 'Sleep settling open [TBD] placeholders and multi-word concept stubs.',
    beat: 'settles resolvable [TBD] stubs cleanly',
  },
  {
    id: 'sleep_build_context',
    name: 'Build Sleep Context Cue Indexes',
    domain: 'cognitive',
    cost: 1.8,
    pre: ['context_work_present == true'],
    eff: ['set context_indexed = true', 'set consolidation_progressed = true'],
    tags: ['sleep_context'],
    parents: ['sleep_context_family'],
    author: 'system',
    status: 'approved',
    verb: 'indexes_context_cues',
    primitive: 'IndexContext',
    bark: 'Sleep indexing residual context cues and neighbor summaries.',
    beat: 'refreshes context cue summaries on leftover cycle budget',
  },
];

export interface SleepGoapPressureSnapshot {
  workingBufferPresent?: boolean;
  duplicatesPresent: boolean;
  unlinkedPresent: boolean;
  confidenceWorkPresent: boolean;
  tbdOrDiscoveryPresent: boolean;
  contextWorkPresent: boolean;
}

export interface SleepGoapPlanReport {
  goalId: string;
  plannedActionIds: string[];
  jobOrder: SleepGoapJobKind[];
  budgetByJob: Record<SleepGoapJobKind, number>;
  effectiveCosts: Record<string, number>;
  totalPlanCost: number;
  exploredStates: number;
  usedRegistry: boolean;
}

/** Registers Sleep STRIPS/GOAP actions into an `ActionRegistry` without resetting outcome history. */
export function registerSleepGoapActions(
  registry: ActionRegistry,
  options: { tick?: number } = {},
): RegisteredActionRecord[] {
  const out: RegisteredActionRecord[] = [];
  const tick = options.tick ?? 0;
  for (const act of DEFAULT_SLEEP_GOAP_ACTIONS) {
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

function emptyBudgetMap(): Record<SleepGoapJobKind, number> {
  return {
    triage_working_buffer: 0,
    merge_duplicates: 0,
    link_ideas: 0,
    revise_confidence: 0,
    discover_and_settle_tbd: 0,
    build_context: 0,
  };
}

function allocateBalancedBudgets(
  actionBudget: number,
  jobOrder: readonly SleepGoapJobKind[],
  pressure: SleepGoapPressureSnapshot,
): Record<SleepGoapJobKind, number> {
  const budgets = emptyBudgetMap();
  const safeBudget = Math.max(1, Math.trunc(actionBudget));

  const primaryJobs = jobOrder.filter((j) => j !== 'build_context');
  if (primaryJobs.length === 0) {
    if (pressure.contextWorkPresent) {
      budgets.build_context = safeBudget;
    }
    return budgets;
  }

  if (safeBudget < primaryJobs.length) {
    for (let i = 0; i < safeBudget; i += 1) {
      budgets[primaryJobs[i]] = 1;
    }
    return budgets;
  }

  const baseShare = Math.floor(safeBudget / primaryJobs.length);
  let remainder = safeBudget - baseShare * primaryJobs.length;
  for (const job of primaryJobs) {
    budgets[job] = baseShare;
  }
  for (const job of primaryJobs) {
    if (remainder <= 0) break;
    budgets[job] += 1;
    remainder -= 1;
  }

  // Cap Job 0 triage budget when higher-priority consolidation jobs are active so it never starves merges/links/confidence.
  const highPriorityRecipients = primaryJobs.filter(
    (j) => j === 'merge_duplicates' || j === 'link_ideas' || j === 'revise_confidence',
  );
  if (highPriorityRecipients.length > 0 && budgets.triage_working_buffer > 0) {
    const maxTriageShare = Math.max(1, Math.floor(safeBudget / 4));
    if (budgets.triage_working_buffer > maxTriageShare) {
      const surplus = budgets.triage_working_buffer - maxTriageShare;
      budgets.triage_working_buffer = maxTriageShare;
      for (let i = 0; i < surplus; i += 1) {
        budgets[highPriorityRecipients[i % highPriorityRecipients.length]] += 1;
      }
    }
  }

  // Prevent discovery from crowding out higher-priority merges/links when both are active.
  const hasMergesOrLinks =
    budgets.merge_duplicates > 0 || budgets.link_ideas > 0;
  if (hasMergesOrLinks && budgets.discover_and_settle_tbd > 0) {
    const maxDiscoveryShare = Math.max(1, Math.floor(safeBudget / 3));
    if (budgets.discover_and_settle_tbd > maxDiscoveryShare) {
      const surplus = budgets.discover_and_settle_tbd - maxDiscoveryShare;
      budgets.discover_and_settle_tbd = maxDiscoveryShare;
      const recipients = primaryJobs.filter((j) => j === 'merge_duplicates' || j === 'link_ideas');
      for (let i = 0; i < surplus; i += 1) {
        budgets[recipients[i % recipients.length]] += 1;
      }
    }
  }

  // Reserve a modest slice for context indexing only as a cap when primary jobs yield leftovers.
  budgets.build_context = pressure.contextWorkPresent
    ? Math.max(1, Math.ceil(safeBudget / 4))
    : 0;

  return budgets;
}

/**
 * Plans Sleep consolidation priorities and per-job action budgets using STRIPS (`planGoal`)
 * and `ActionRegistry` track-record costs.
 */
export function planSleepConsolidationGoap(params: {
  actionBudget: number;
  pressure: SleepGoapPressureSnapshot;
  registry?: ActionRegistry;
  cycleNumber?: number;
  tick?: number;
}): SleepGoapPlanReport {
  const { actionBudget, pressure, registry } = params;
  const tick = Math.max(0, Math.trunc(params.tick ?? 0));
  const cycleNumber = Math.max(1, Math.trunc(params.cycleNumber ?? 1));

  const effectiveRegistry = registry ?? new ActionRegistry();
  registerSleepGoapActions(effectiveRegistry, { tick });

  const sleepActionSet = new Set<string>(SLEEP_GOAP_ACTION_IDS);
  const plannerActions: ActionDefinition[] = effectiveRegistry
    .toPlanningActions({ domain: 'cognitive', adjustCostsByHistory: true })
    .filter((a) => sleepActionSet.has(a.id));

  const effectiveCosts: Record<string, number> = {};
  for (const act of plannerActions) {
    effectiveCosts[act.id] = Math.round(act.cost * 1000) / 1000;
  }

  const facts: FactState = {
    working_buffer_present: Boolean(pressure.workingBufferPresent),
    duplicates_present: pressure.duplicatesPresent,
    unlinked_cards_present: pressure.unlinkedPresent,
    confidence_work_present: pressure.confidenceWorkPresent,
    tbd_or_discovery_present: pressure.tbdOrDiscoveryPresent,
    context_work_present: pressure.contextWorkPresent,
    working_buffer_triaged: false,
    duplicates_resolved: false,
    graph_connected: false,
    beliefs_calibrated: false,
    tbds_settled: false,
    context_indexed: false,
    consolidation_progressed: false,
  };

  const desiredFacts: GoalDefinition['desiredFacts'][number][] = [];
  if (pressure.workingBufferPresent) desiredFacts.push({ fact: 'working_buffer_triaged', operator: 'truthy' });
  if (pressure.duplicatesPresent) desiredFacts.push({ fact: 'duplicates_resolved', operator: 'truthy' });
  if (pressure.unlinkedPresent) desiredFacts.push({ fact: 'graph_connected', operator: 'truthy' });
  if (pressure.confidenceWorkPresent) desiredFacts.push({ fact: 'beliefs_calibrated', operator: 'truthy' });
  if (pressure.tbdOrDiscoveryPresent) desiredFacts.push({ fact: 'tbds_settled', operator: 'truthy' });
  if (pressure.contextWorkPresent) desiredFacts.push({ fact: 'context_indexed', operator: 'truthy' });

  const goal: GoalDefinition = {
    id: 'goal_sleep_consolidate_vault',
    desiredFacts:
      desiredFacts.length > 0
        ? desiredFacts
        : [{ fact: 'consolidation_progressed', operator: 'truthy' }],
  };

  const cycle: SimulationCycle = {
    contractVersion: SIMULATION_CONTRACT_VERSION,
    id: `sleep-cycle-${cycleNumber}`,
    index: cycleNumber,
    seed: tick,
    elapsedMs: 0,
  };

  const planRes = planGoal({
    entityId: 'odin:sleep',
    cycle,
    facts,
    goal,
    actions: plannerActions,
    maxExploredStates: 256,
  });

  const plannedActionIds: string[] = [];
  const jobOrder: SleepGoapJobKind[] = [];
  let totalPlanCost = 0;
  let exploredStates = 0;

  if (planRes.ok) {
    exploredStates = planRes.plan.steps.length;
    const sortedSteps = [...planRes.plan.steps].sort(
      (a, b) => a.cost - b.cost || compareCodeUnit(a.actionId, b.actionId),
    );
    for (const step of sortedSteps) {
      plannedActionIds.push(step.actionId);
      totalPlanCost += step.cost;
      const job = ACTION_TO_JOB[step.actionId];
      if (job && !jobOrder.includes(job)) {
        jobOrder.push(job);
      }
    }
  } else {
    // Fallback ordering by lowest effective cost if goal had zero active signals
    const activeFallbackJobs: SleepGoapJobKind[] = [];
    if (pressure.workingBufferPresent) activeFallbackJobs.push('triage_working_buffer');
    if (pressure.duplicatesPresent) activeFallbackJobs.push('merge_duplicates');
    if (pressure.unlinkedPresent) activeFallbackJobs.push('link_ideas');
    if (pressure.confidenceWorkPresent) activeFallbackJobs.push('revise_confidence');
    if (pressure.tbdOrDiscoveryPresent) activeFallbackJobs.push('discover_and_settle_tbd');
    if (pressure.contextWorkPresent) activeFallbackJobs.push('build_context');
    activeFallbackJobs.sort(
      (a, b) =>
        (effectiveCosts[JOB_TO_ACTION[a]] ?? 1) - (effectiveCosts[JOB_TO_ACTION[b]] ?? 1),
    );
    for (const job of activeFallbackJobs) {
      const aid = JOB_TO_ACTION[job];
      plannedActionIds.push(aid);
      jobOrder.push(job);
      totalPlanCost += effectiveCosts[aid] ?? 1;
    }
    exploredStates = 'failure' in planRes ? planRes.failure.exploredStates : 0;
  }

  return {
    goalId: goal.id,
    plannedActionIds,
    jobOrder,
    budgetByJob: allocateBalancedBudgets(actionBudget, jobOrder, pressure),
    effectiveCosts,
    totalPlanCost: Math.round(totalPlanCost * 1000) / 1000,
    exploredStates,
    usedRegistry: Boolean(registry),
  };
}

/**
 * Feeds real Sleep job outcomes back into `ActionRegistry` so consistently blocked or idle
 * jobs increase cost while productive consolidation jobs retain priority.
 */
export function recordSleepGoapOutcomes(params: {
  registry: ActionRegistry;
  plan: SleepGoapPlanReport;
  byJob: Partial<Record<SleepGoapJobKind | string, number>>;
  blockedCount: number;
  blockedByJob?: Partial<Record<SleepGoapJobKind | string, number>>;
  tick: number;
}): Array<{ actionId: string; job: SleepGoapJobKind; outcome: 'succeeded' | 'failed'; count: number }> {
  const { registry, plan, byJob, blockedCount, blockedByJob, tick } = params;
  registerSleepGoapActions(registry, { tick });
  const recorded: Array<{
    actionId: string;
    job: SleepGoapJobKind;
    outcome: 'succeeded' | 'failed';
    count: number;
  }> = [];

  let anyJobHadBlocks = false;
  if (blockedByJob) {
    for (const v of Object.values(blockedByJob)) {
      if ((v ?? 0) > 0) {
        anyJobHadBlocks = true;
        break;
      }
    }
  }

  for (const job of plan.jobOrder) {
    const actionId = JOB_TO_ACTION[job];
    const count = Math.max(0, Math.trunc(byJob[job] ?? 0));
    const allocated = Math.max(0, Math.trunc(plan.budgetByJob[job] ?? 0));
    const jobBlocked = blockedByJob ? Math.max(0, Math.trunc(blockedByJob[job] ?? 0)) : blockedCount;
    if (count > 0) {
      registry.recordOutcome(actionId, {
        ok: true,
        tick,
        goalId: plan.goalId,
        reason: `applied=${count}`,
      });
      recorded.push({ actionId, job, outcome: 'succeeded', count });
    } else if (jobBlocked > 0 && allocated > 0 && (!anyJobHadBlocks || (blockedByJob?.[job] ?? 0) > 0)) {
      registry.recordOutcome(actionId, {
        ok: false,
        tick,
        goalId: plan.goalId,
        reason: `no_progress_blocked=${jobBlocked}`,
      });
      recorded.push({ actionId, job, outcome: 'failed', count: 0 });
    }
  }

  return recorded;
}
