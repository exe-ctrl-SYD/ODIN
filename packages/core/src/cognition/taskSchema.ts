// @target: /packages/core/src/cognition/taskSchema.ts [new file] | @lang: typescript | @theory: Unified Task Schema & HTN Planning
// @intent: Provide a single domain-general canonical task card schema shared by Observatory, Sleep Stage E, and MCP with backward-compatible normalization for legacy odin_task_* cards and Heimdall boundary checks.

import { CognitiveSymbolTable, FactArena } from './arena';
import { planHtnTask, type HtnDomain } from './htn';
import { getDirectContainerParents, type EpistemicWorldIndex } from '../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreLinkRecord, CoreWorldState } from '../persistence/store';
import { createActionRegistry, type ActionRegistry } from '../sim/actionRegistry';
import {
  SIMULATION_CONTRACT_VERSION,
  type ActionDefinition,
  type FactState,
  type GoalDefinition,
} from '../sim/contracts';
import { planGoal } from '../sim/decisionPipeline';

export type TaskMode = 'investigate' | 'learn' | 'create';
export type TaskStatus = 'planned' | 'running' | 'paused' | 'needs_input' | 'completed' | 'cancelled';
export type TaskCommitPolicy = 'stage' | 'commit';

export interface TaskPlanContext {
  readonly hasGoal?: boolean;
  readonly hasScopeCards?: boolean;
  readonly hasTbdGaps?: boolean;
  readonly hasConflicts?: boolean;
  readonly heimdallBlocked?: boolean;
}

export interface TaskFindingRecord {
  label: string;
  confidenceMilli: number;
  commitTier: string;
  sources: string[];
  contradictions?: string[];
  claimText?: string;
}

export interface TaskFrontierItem {
  id: string;
  title: string;
  sig: string;
  summary: string;
  relation: string;
  done: boolean;
}

export interface TaskStagedItem {
  kind: string;
  title?: string;
  sig?: string;
  content?: string;
  parentPlaceNuid?: string;
  sourceNuid?: string;
  targetNuid?: string;
  rel?: string;
  label?: string;
  confidenceMilli?: number;
  reason?: string;
  sources?: string[];
}

export interface CanonicalTaskView {
  nuid: string;
  taskId: string;
  title: string;
  goal: string;
  mode: TaskMode;
  commitPolicy: TaskCommitPolicy;
  status: TaskStatus;
  steps: string[];
  stepIndex: number;
  currentStep: string;
  slicesRun: number;
  quietPasses: number;
  lmCalls: number;
  scopeBoxes: string[];
  scopeDocs: string[];
  frontier: TaskFrontierItem[];
  artifacts: string[];
  rootArtifactNuid: string | null;
  findings: TaskFindingRecord[];
  findingsSummary: string;
  openGaps: string[];
  stagedLowConf: TaskStagedItem[];
  blockReason: string;
  lastBatchId: string | null;
  updatedAt: string;
  repairDepth: number;
  intentionId: string | null;
}

export const INVESTIGATE_HTN_STEPS: readonly string[] = Object.freeze([
  'scope_and_audit_cards',
  'enrich_card_graph',
  'discover_graph_structure',
  'hypothesis_tournament',
  'synthesize_findings',
]);

export const LEARN_HTN_STEPS: readonly string[] = Object.freeze([
  'decompose_curriculum',
  'scout_and_materialize',
  'queue_curiosity_and_link',
  'synthesize_findings',
]);

export const CREATE_HTN_STEPS: readonly string[] = Object.freeze([
  'architect_blueprint',
  'populate_entities_and_lore',
  'valkyrie_consistency_audit',
  'synthesize_findings',
]);

export const TASK_DEFAULT_MAX_QUIET_PASSES = 3 as const;
export const TASK_MAX_REPAIR_DEPTH = 2 as const;

const VALID_TASK_STATUSES: Readonly<Record<string, TaskStatus>> = Object.assign(Object.create(null), {
  planned: 'planned',
  running: 'running',
  paused: 'paused',
  needs_input: 'needs_input',
  completed: 'completed',
  cancelled: 'cancelled',
  in_progress: 'running',
  active: 'running',
  done: 'completed',
});

const ALL_TASK_PRIMITIVE_IDS: readonly string[] = Object.freeze([
  'scope_and_audit_cards',
  'enrich_card_graph',
  'discover_graph_structure',
  'hypothesis_tournament',
  'synthesize_findings',
  'decompose_curriculum',
  'scout_and_materialize',
  'queue_curiosity_and_link',
  'architect_blueprint',
  'populate_entities_and_lore',
  'valkyrie_consistency_audit',
  'resolve_tbd_gaps',
  'stage_heimdall_needs_input',
]);

function makeTaskPrimitives(): readonly ActionDefinition[] {
  return ALL_TASK_PRIMITIVE_IDS.map((id) => ({
    id,
    name: id,
    cost: 1,
    preconditions: [],
    effects: [{ fact: `${id}_done`, operation: 'set' as const, value: true }],
  }));
}

const INVESTIGATE_HTN_DOMAIN: HtnDomain = {
  tasks: {
    investigate_cards: {
      id: 'investigate_cards',
      label: 'Investigate Scoped Cards',
      domain: 'general',
      methods: [
        {
          id: 'm_investigate_heimdall_blocked',
          taskId: 'investigate_cards',
          priority: 100,
          preconditions: [{ fact: 'heimdall_blocked', operator: 'equals', value: true }],
          subtasks: ['stage_heimdall_needs_input'],
        },
        {
          id: 'm_investigate_missing_scope',
          taskId: 'investigate_cards',
          priority: 80,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'missing_scope_cards', operator: 'equals', value: true },
          ],
          subtasks: [
            'scout_and_materialize',
            'scope_and_audit_cards',
            'enrich_card_graph',
            'hypothesis_tournament',
            'synthesize_findings',
          ],
        },
        {
          id: 'm_investigate_conflicts',
          taskId: 'investigate_cards',
          priority: 60,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_scope_cards', operator: 'equals', value: true },
            { fact: 'has_conflicts', operator: 'equals', value: true },
          ],
          subtasks: ['hypothesis_tournament', 'synthesize_findings'],
        },
        {
          id: 'm_investigate_tbd_gaps',
          taskId: 'investigate_cards',
          priority: 40,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_scope_cards', operator: 'equals', value: true },
            { fact: 'has_tbd_gaps', operator: 'equals', value: true },
          ],
          subtasks: [
            'scope_and_audit_cards',
            'resolve_tbd_gaps',
            'enrich_card_graph',
            'discover_graph_structure',
            'hypothesis_tournament',
            'synthesize_findings',
          ],
        },
        {
          id: 'm_investigate_standard',
          taskId: 'investigate_cards',
          priority: 10,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_scope_cards', operator: 'equals', value: true },
          ],
          subtasks: [...INVESTIGATE_HTN_STEPS],
        },
      ],
    },
  },
  primitives: makeTaskPrimitives(),
};

const LEARN_HTN_DOMAIN: HtnDomain = {
  tasks: {
    learn_domain: {
      id: 'learn_domain',
      label: 'Learn & Materialize Domain Knowledge',
      domain: 'general',
      methods: [
        {
          id: 'm_learn_heimdall_blocked',
          taskId: 'learn_domain',
          priority: 100,
          preconditions: [{ fact: 'heimdall_blocked', operator: 'equals', value: true }],
          subtasks: ['stage_heimdall_needs_input'],
        },
        {
          id: 'm_learn_conflicts',
          taskId: 'learn_domain',
          priority: 60,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_conflicts', operator: 'equals', value: true },
          ],
          subtasks: ['hypothesis_tournament', 'queue_curiosity_and_link', 'synthesize_findings'],
        },
        {
          id: 'm_learn_tbd_gaps',
          taskId: 'learn_domain',
          priority: 40,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_tbd_gaps', operator: 'equals', value: true },
          ],
          subtasks: [
            'decompose_curriculum',
            'resolve_tbd_gaps',
            'scout_and_materialize',
            'queue_curiosity_and_link',
            'synthesize_findings',
          ],
        },
        {
          id: 'm_learn_standard',
          taskId: 'learn_domain',
          priority: 10,
          preconditions: [{ fact: 'has_goal', operator: 'equals', value: true }],
          subtasks: [...LEARN_HTN_STEPS],
        },
      ],
    },
  },
  primitives: makeTaskPrimitives(),
};

const CREATE_HTN_DOMAIN: HtnDomain = {
  tasks: {
    create_domain: {
      id: 'create_domain',
      label: 'Architect & Populate World or System',
      domain: 'general',
      methods: [
        {
          id: 'm_create_heimdall_blocked',
          taskId: 'create_domain',
          priority: 100,
          preconditions: [{ fact: 'heimdall_blocked', operator: 'equals', value: true }],
          subtasks: ['stage_heimdall_needs_input'],
        },
        {
          id: 'm_create_conflicts',
          taskId: 'create_domain',
          priority: 60,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_conflicts', operator: 'equals', value: true },
          ],
          subtasks: ['hypothesis_tournament', 'valkyrie_consistency_audit', 'synthesize_findings'],
        },
        {
          id: 'm_create_tbd_gaps',
          taskId: 'create_domain',
          priority: 40,
          preconditions: [
            { fact: 'has_goal', operator: 'equals', value: true },
            { fact: 'has_tbd_gaps', operator: 'equals', value: true },
          ],
          subtasks: [
            'architect_blueprint',
            'resolve_tbd_gaps',
            'populate_entities_and_lore',
            'valkyrie_consistency_audit',
            'synthesize_findings',
          ],
        },
        {
          id: 'm_create_standard',
          taskId: 'create_domain',
          priority: 10,
          preconditions: [{ fact: 'has_goal', operator: 'equals', value: true }],
          subtasks: [...CREATE_HTN_STEPS],
        },
      ],
    },
  },
  primitives: makeTaskPrimitives(),
};

const CONFLICT_LINK_VERBS: Readonly<Record<string, true>> = Object.assign(Object.create(null), {
  contradicts: true,
  refutes: true,
  disputes: true,
});

export interface TaskScopeSignals {
  readonly hasScopeCards: boolean;
  readonly missingScopeCards: boolean;
  readonly hasTbdGaps: boolean;
  readonly hasConflicts: boolean;
  readonly heimdallBlocked: boolean;
}

/**
 * Computes branch-gating HTN signals exclusively from visible, non-sealed cards & links.
 * Only explicit `[TBD` markers (or explicit task `openGaps`) trigger `hasTbdGaps`.
 */
export function detectTaskScopeSignals(
  scopedCards: readonly CoreCardRecord[],
  scopedLinks: readonly CoreLinkRecord[],
  heimdallBlockedCount = 0,
  openGaps: readonly string[] = [],
  disputedEntityTitles: readonly string[] = [],
): TaskScopeSignals {
  const hasScopeCards = scopedCards.length > 0;
  let hasTbdGaps = Array.isArray(openGaps) && openGaps.length > 0;
  const disputedSet = new Set(disputedEntityTitles.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean));
  let hasConflicts = false;

  for (const card of scopedCards) {
    if (!card || card.deleted || isCanonSealedCard(card)) continue;
    const bState = card.boundary?.state;
    const clearance = card.boundary?.clearance;
    if (bState === 'sealed' || bState === 'isolated' || clearance === 'hidden' || clearance === 'author-only') {
      continue;
    }

    if (!hasTbdGaps) {
      if (typeof card.content === 'string' && card.content.includes('[TBD')) {
        hasTbdGaps = true;
      } else if (card.fields) {
        for (const key of Object.keys(card.fields)) {
          const metaVis = card.fieldMeta?.[key]?.visibility;
          if (metaVis === 'hidden' || metaVis === 'author-only') continue;
          const val = card.fields[key];
          if (typeof val === 'string' && val.includes('[TBD')) {
            hasTbdGaps = true;
            break;
          }
        }
      }
    }

    if (!hasConflicts) {
      const st = String(card.fields?.status ?? '').trim().toLowerCase();
      if (st === 'disputed') {
        hasConflicts = true;
      } else if (Array.isArray(card.tags)) {
        for (const tag of card.tags) {
          const tLow = String(tag).trim().toLowerCase();
          if (tLow === 'contested' || tLow === 'contradiction') {
            hasConflicts = true;
            break;
          }
        }
      }
      if (!hasConflicts && disputedSet.has(String(card.title ?? '').trim().toLowerCase())) {
        hasConflicts = true;
      }
    }
    if (hasTbdGaps && hasConflicts) break;
  }

  if (!hasConflicts) {
    for (const link of scopedLinks) {
      const rel = String(link?.relationshipType ?? '').trim().toLowerCase();
      if (rel && Object.prototype.hasOwnProperty.call(CONFLICT_LINK_VERBS, rel)) {
        hasConflicts = true;
        break;
      }
    }
  }

  return {
    hasScopeCards,
    missingScopeCards: !hasScopeCards,
    hasTbdGaps,
    hasConflicts,
    heimdallBlocked: !hasScopeCards && heimdallBlockedCount > 0,
  };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function classifyTaskMode(
  goalText: unknown,
  explicitMode: unknown = null,
  hasExplicitScope = false,
): TaskMode {
  const normExplicit = String(explicitMode ?? '').trim().toLowerCase();
  if (normExplicit === 'learn' || normExplicit === 'create' || normExplicit === 'investigate') {
    return normExplicit;
  }
  const clean = String(goalText ?? '').trim();
  const isStrongLearn = /^(?:learn|study|research|understand|master|teach\s+yourself)\b/i.test(clean);
  const isStrongCreate = /^(?:make\s+up|invent|worldbuild|build|design|architect|generate)\b/i.test(clean);
  if (hasExplicitScope && !isStrongLearn && !isStrongCreate) {
    return 'investigate';
  }
  if (/\b(?:learn|study|research|understand|master|curriculum|tutorial)\b/i.test(clean)) {
    return 'learn';
  }
  if (/\b(?:make\s+up|build|create|design|invent|worldbuild|generate|architect)\b/i.test(clean)) {
    return 'create';
  }
  return 'investigate';
}

export function normalizeTaskStatus(raw: unknown, fallback: TaskStatus = 'planned'): TaskStatus {
  const key = String(raw ?? '').trim().toLowerCase();
  if (key && Object.prototype.hasOwnProperty.call(VALID_TASK_STATUSES, key)) {
    return VALID_TASK_STATUSES[key];
  }
  return fallback;
}

export function isTaskCardRecord(card: CoreCardRecord | null | undefined): boolean {
  if (!card || card.deleted) return false;
  if (Array.isArray(card.tags) && card.tags.includes('odin-task')) return true;
  const f = card.fields;
  if (!f) return false;
  return Boolean(f.task_goal) || Boolean(f.odin_task_goal);
}

export function isCanonSealedCard(card: CoreCardRecord | null | undefined): boolean {
  if (!card) return false;
  return String(card.fields?.canon_sealed ?? '').trim().toLowerCase() === 'true';
}

export function isDirectlyHeimdallRestricted(
  card: CoreCardRecord | null | undefined,
  shadowEnabled = false,
): boolean {
  if (!card) return false;
  const b = card.boundary;
  const bState = b?.state;
  const clearance = b?.clearance;
  return (
    bState === 'sealed' ||
    bState === 'isolated' ||
    b?.epistemicPermMilli === 0 ||
    clearance === 'hidden' ||
    clearance === 'author-only' ||
    (Boolean(b?.shadowGated) && !shadowEnabled)
  );
}

export function isCardHeimdallBoundaryRestricted(
  world: CoreWorldState | null | undefined,
  card: CoreCardRecord | null | undefined,
  index?: EpistemicWorldIndex,
): boolean {
  if (!card) return false;
  const shadowEnabled = Boolean(world?.settings?.shadowEnabled);
  const visited = new Set<string>([card.nuid]);
  const queue: CoreCardRecord[] = [card];
  while (queue.length > 0 && visited.size <= 64) {
    const current = queue.shift()!;
    if (isDirectlyHeimdallRestricted(current, shadowEnabled)) {
      return true;
    }
    if (!world?.cards) continue;
    if (current.parentPlaceNuid) {
      const placeParent = world.cards.get(current.parentPlaceNuid);
      if (placeParent && !visited.has(placeParent.nuid) && visited.size < 64) {
        visited.add(placeParent.nuid);
        queue.push(placeParent);
      }
    }
    if (Array.isArray(world.links)) {
      for (const parent of getDirectContainerParents(world, current, index)) {
        if (!visited.has(parent.nuid) && visited.size < 64) {
          visited.add(parent.nuid);
          queue.push(parent);
        }
      }
    }
  }
  return false;
}

export function buildTaskHtnPlan(
  goalText: unknown,
  hasScopeCards = true,
  mode: TaskMode = 'investigate',
  context: TaskPlanContext = {},
): string[] {
  const normMode: TaskMode = mode === 'learn' || mode === 'create' ? mode : 'investigate';
  const domain =
    normMode === 'learn' ? LEARN_HTN_DOMAIN : normMode === 'create' ? CREATE_HTN_DOMAIN : INVESTIGATE_HTN_DOMAIN;
  const rootTaskId =
    normMode === 'learn' ? 'learn_domain' : normMode === 'create' ? 'create_domain' : 'investigate_cards';
  const fallbackSteps =
    normMode === 'learn' ? LEARN_HTN_STEPS : normMode === 'create' ? CREATE_HTN_STEPS : INVESTIGATE_HTN_STEPS;

  const symbols = new CognitiveSymbolTable();
  const arena = new FactArena({ symbols, initialCapacity: 32 });
  const eid = symbols.internEntity('ODIN-TASK-PLAN');
  const hasGoal = context.hasGoal !== undefined ? Boolean(context.hasGoal) : Boolean(String(goalText ?? '').trim());
  const effScopeCards = context.hasScopeCards !== undefined ? Boolean(context.hasScopeCards) : Boolean(hasScopeCards);

  arena.setBool(eid, symbols.internKey('has_goal'), hasGoal);
  arena.setBool(eid, symbols.internKey('has_cards'), effScopeCards);
  arena.setBool(eid, symbols.internKey('has_scope_cards'), effScopeCards);
  arena.setBool(eid, symbols.internKey('missing_scope_cards'), !effScopeCards);
  arena.setBool(eid, symbols.internKey('has_tbd_gaps'), Boolean(context.hasTbdGaps));
  arena.setBool(eid, symbols.internKey('has_conflicts'), Boolean(context.hasConflicts));
  arena.setBool(eid, symbols.internKey('heimdall_blocked'), Boolean(context.heimdallBlocked));

  const res = planHtnTask({
    domain,
    rootTaskId,
    arena,
    entityId: eid,
    maxGoapRepairs: TASK_MAX_REPAIR_DEPTH,
    cycle: {
      contractVersion: SIMULATION_CONTRACT_VERSION,
      id: 'odin-task-plan',
      index: 1,
      seed: 1337,
      elapsedMs: 0,
    },
  });
  return res.ok && res.plan ? res.plan.steps.map((s) => s.actionId) : [...fallbackSteps];
}

export interface TaskLeafRepairResult {
  readonly ok: boolean;
  readonly repairSteps: string[];
  readonly reason: string;
}

const DEFAULT_TASK_REPAIR_ACTION_DEFS: readonly {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly pre: readonly string[];
  readonly eff: readonly string[];
}[] = [
  {
    id: 'scout_and_materialize',
    name: 'Scout and Materialize Scope',
    cost: 1,
    pre: [],
    eff: ['set has_scope_cards = true', 'set missing_scope_cards = false'],
  },
  {
    id: 'resolve_tbd_gaps',
    name: 'Resolve TBD Gaps',
    cost: 1,
    pre: ['has_scope_cards == true'],
    eff: ['set has_tbd_gaps = false'],
  },
  {
    id: 'enrich_card_graph',
    name: 'Enrich Card Graph',
    cost: 1,
    pre: ['has_scope_cards == true'],
    eff: ['set graph_enriched = true'],
  },
  {
    id: 'hypothesis_tournament',
    name: 'Run Hypothesis Tournament',
    cost: 2,
    pre: ['has_scope_cards == true'],
    eff: ['set has_conflicts = false'],
  },
];

function buildRepairActionDefinitions(registry: ActionRegistry): ActionDefinition[] {
  for (const def of DEFAULT_TASK_REPAIR_ACTION_DEFS) {
    if (!registry.getAction(def.id)) {
      registry.registerAction({
        id: def.id,
        name: def.name,
        domain: 'general',
        cost: def.cost,
        pre: [...def.pre],
        eff: [...def.eff],
        tags: ['task-repair'],
        author: 'system',
        status: 'approved',
      });
    }
  }
  const allowedIds = new Set(DEFAULT_TASK_REPAIR_ACTION_DEFS.map((d) => d.id));
  return registry
    .listActions({ status: 'approved' })
    .filter((rec) => allowedIds.has(rec.id))
    .map((rec) => ({
      id: rec.id,
      name: rec.name,
      cost: rec.cost,
      preconditions: rec.preconditions,
      effects: rec.effects,
    }));
}

/**
 * Uses STRIPS/GOAP (`planGoal`) via `ActionRegistry` to synthesize up to
 * `maxRepairDepth - currentRepairDepth` bounded leaf repair steps when a step stalls or misses preconditions.
 */
export function planTaskLeafRepair(options: {
  taskNuid: string;
  failedStep: string;
  facts: FactState;
  currentRepairDepth: number;
  maxRepairDepth?: number;
  world?: CoreWorldState | null;
  actionRegistry?: ActionRegistry;
  tick?: number;
}): TaskLeafRepairResult {
  const maxDepth = Math.max(0, Math.min(TASK_MAX_REPAIR_DEPTH, Math.trunc(options.maxRepairDepth ?? TASK_MAX_REPAIR_DEPTH)));
  const currentDepth = Math.max(0, Math.trunc(options.currentRepairDepth ?? 0));
  const remainingBudget = maxDepth - currentDepth;
  if (remainingBudget <= 0) {
    return { ok: false, repairSteps: [], reason: 'repair_depth_exhausted' };
  }

  const facts: FactState = { ...options.facts };
  let goal: GoalDefinition | null = null;
  if (facts.heimdall_blocked === true) {
    return { ok: false, repairSteps: [], reason: 'heimdall_blocked' };
  }
  if (facts.missing_scope_cards === true || facts.has_scope_cards === false) {
    goal = {
      id: `repair:${options.failedStep}:scope`,
      desiredFacts: [{ fact: 'has_scope_cards', operator: 'equals', value: true }],
    };
  } else if (facts.has_tbd_gaps === true) {
    goal = {
      id: `repair:${options.failedStep}:tbd`,
      desiredFacts: [{ fact: 'has_tbd_gaps', operator: 'equals', value: false }],
    };
  } else if (facts.has_conflicts === true) {
    goal = {
      id: `repair:${options.failedStep}:conflicts`,
      desiredFacts: [{ fact: 'has_conflicts', operator: 'equals', value: false }],
    };
  } else if (options.failedStep === 'discover_graph_structure' || options.failedStep === 'hypothesis_tournament') {
    goal = {
      id: `repair:${options.failedStep}:enrich`,
      desiredFacts: [{ fact: 'graph_enriched', operator: 'equals', value: true }],
    };
  }

  if (!goal) {
    return { ok: false, repairSteps: [], reason: 'no_repair_goal' };
  }

  const registry = options.actionRegistry ?? createActionRegistry();
  const actions = buildRepairActionDefinitions(registry);
  const res = planGoal({
    entityId: options.taskNuid,
    cycle: {
      contractVersion: SIMULATION_CONTRACT_VERSION,
      id: `task-repair:${options.taskNuid}:${options.tick ?? 1}`,
      index: Math.max(1, Math.trunc(options.tick ?? 1)),
      seed: 1337,
      elapsedMs: 0,
    },
    facts,
    goal,
    actions,
    maxExploredStates: 64,
    maxDepth: remainingBudget,
  });

  if (!res.ok) {
    return {
      ok: false,
      repairSteps: [],
      reason: 'failure' in res ? (res.failure?.reason ?? 'goap_repair_failed') : 'goap_repair_failed',
    };
  }
  const repairSteps = res.plan.steps.slice(0, remainingBudget).map((s) => s.actionId);
  if (repairSteps.length === 0) {
    return { ok: false, repairSteps: [], reason: 'already_satisfied' };
  }
  return { ok: true, repairSteps, reason: `goap_repair:${goal.id}` };
}

export function normalizeTaskCardView(card: CoreCardRecord): CanonicalTaskView {
  const f = (card.fields ?? {}) as Record<string, unknown>;
  const goal = String(f.task_goal ?? f.odin_task_goal ?? f.summary ?? '').trim();
  const mode: TaskMode =
    f.task_mode === 'learn' || f.task_mode === 'create' || f.task_mode === 'investigate'
      ? f.task_mode
      : classifyTaskMode(goal);
  const commitPolicy: TaskCommitPolicy = f.task_commit_policy === 'commit' ? 'commit' : 'stage';
  const defaultSteps =
    mode === 'learn' ? LEARN_HTN_STEPS : mode === 'create' ? CREATE_HTN_STEPS : INVESTIGATE_HTN_STEPS;
  const parsedSteps = safeJsonParse<unknown>(f.task_steps_json, defaultSteps);
  const steps = Array.isArray(parsedSteps) && parsedSteps.length > 0
    ? parsedSteps.map((s) => String(s))
    : [...defaultSteps];

  const legacyStepsNum = f.odin_task_steps !== undefined ? Number(f.odin_task_steps) : NaN;
  const rawStepIndex = f.task_step_index !== undefined ? Number(f.task_step_index) : legacyStepsNum;
  const stepIndex = Number.isFinite(rawStepIndex)
    ? Math.max(0, Math.min(steps.length, Math.trunc(rawStepIndex)))
    : 0;

  const rawSlices = f.task_slices_run !== undefined ? Number(f.task_slices_run) : legacyStepsNum;
  const slicesRun = Number.isFinite(rawSlices) ? Math.max(0, Math.trunc(rawSlices)) : 0;

  const rawStatus = f.task_status !== undefined ? f.task_status : f.odin_task_status;
  const status = normalizeTaskStatus(rawStatus, 'planned');

  const openGapsRaw = safeJsonParse<unknown>(f.task_open_gaps_json, []);
  const findingsRaw = safeJsonParse<unknown>(f.task_findings_json, []);
  const stagedRaw = safeJsonParse<unknown>(f.task_staged_low_conf_json, []);
  const scopeBoxesRaw = safeJsonParse<unknown>(f.task_scope_boxes, []);
  const scopeDocsRaw = safeJsonParse<unknown>(f.task_scope_docs, []);
  const frontierRaw = safeJsonParse<unknown>(f.task_frontier_json, []);
  const artifactsRaw = safeJsonParse<unknown>(f.task_artifacts_json, []);

  const repairDepthRaw = Number(f.task_repair_depth ?? 0);
  const quietRaw = Number(f.task_quiet_passes ?? 0);
  const lmRaw = Number(f.task_lm_calls ?? 0);

  return {
    nuid: card.nuid,
    taskId: String(f.task_id ?? card.nuid),
    title: card.title,
    goal,
    mode,
    commitPolicy,
    status,
    steps,
    stepIndex,
    currentStep: steps[stepIndex] ?? 'done',
    slicesRun,
    quietPasses: Number.isFinite(quietRaw) ? Math.max(0, Math.trunc(quietRaw)) : 0,
    lmCalls: Number.isFinite(lmRaw) ? Math.max(0, Math.trunc(lmRaw)) : 0,
    scopeBoxes: Array.isArray(scopeBoxesRaw) ? scopeBoxesRaw.map((x) => String(x)) : [],
    scopeDocs: Array.isArray(scopeDocsRaw) ? scopeDocsRaw.map((x) => String(x)) : [],
    frontier: Array.isArray(frontierRaw) ? (frontierRaw as TaskFrontierItem[]) : [],
    artifacts: Array.isArray(artifactsRaw) ? artifactsRaw.map((x) => String(x)) : [],
    rootArtifactNuid: f.task_root_artifact_nuid ? String(f.task_root_artifact_nuid) : null,
    findings: Array.isArray(findingsRaw) ? (findingsRaw as TaskFindingRecord[]) : [],
    findingsSummary: String(f.task_findings_summary ?? ''),
    openGaps: Array.isArray(openGapsRaw) ? openGapsRaw.map((x) => String(x)) : [],
    stagedLowConf: Array.isArray(stagedRaw) ? (stagedRaw as TaskStagedItem[]) : [],
    blockReason: String(f.task_block_reason ?? ''),
    lastBatchId: f.task_last_batch_id ? String(f.task_last_batch_id) : null,
    updatedAt: String(f.task_updated_at ?? ''),
    repairDepth: Number.isFinite(repairDepthRaw) ? Math.max(0, Math.trunc(repairDepthRaw)) : 0,
    intentionId: f.task_intention_id ? String(f.task_intention_id) : null,
  };
}

export interface BuildCanonicalTaskFieldsInput {
  taskId: string;
  goal: string;
  mode: TaskMode;
  status: TaskStatus;
  commitPolicy: TaskCommitPolicy;
  steps: readonly string[];
  stepIndex?: number;
  slicesRun?: number;
  quietPasses?: number;
  lmCalls?: number;
  scopeBoxes?: readonly string[];
  scopeDocs?: readonly string[];
  frontier?: readonly TaskFrontierItem[];
  artifacts?: readonly string[];
  rootArtifactNuid?: string | null;
  findings?: readonly TaskFindingRecord[];
  findingsSummary?: string;
  openGaps?: readonly string[];
  stagedLowConf?: readonly TaskStagedItem[];
  blockReason?: string;
  lastBatchId?: string | null;
  updatedAt: string;
  repairDepth?: number;
  intentionId?: string | null;
}

export function buildCanonicalTaskFields(input: BuildCanonicalTaskFieldsInput): Record<string, string> {
  const fields: Record<string, string> = {
    task_id: input.taskId,
    task_goal: input.goal,
    task_mode: input.mode,
    task_commit_policy: input.commitPolicy,
    task_status: input.status,
    task_scope_boxes: JSON.stringify(input.scopeBoxes ?? []),
    task_scope_docs: JSON.stringify(input.scopeDocs ?? []),
    task_steps_json: JSON.stringify(input.steps),
    task_step_index: String(Math.max(0, Math.trunc(input.stepIndex ?? 0))),
    task_slices_run: String(Math.max(0, Math.trunc(input.slicesRun ?? 0))),
    task_quiet_passes: String(Math.max(0, Math.trunc(input.quietPasses ?? 0))),
    task_lm_calls: String(Math.max(0, Math.trunc(input.lmCalls ?? 0))),
    task_frontier_json: JSON.stringify(input.frontier ?? []),
    task_artifacts_json: JSON.stringify(input.artifacts ?? []),
    task_findings_json: JSON.stringify(input.findings ?? []),
    task_findings_summary: input.findingsSummary ?? '',
    task_open_gaps_json: JSON.stringify(input.openGaps ?? []),
    task_staged_low_conf_json: JSON.stringify(input.stagedLowConf ?? []),
    task_block_reason: input.blockReason ?? '',
    task_last_batch_id: input.lastBatchId ?? '',
    task_updated_at: input.updatedAt,
    task_repair_depth: String(Math.max(0, Math.trunc(input.repairDepth ?? 0))),
    task_intention_id: input.intentionId ?? '',
    status: 'asserted',
    confidence_milli: '900',
  };
  if (input.rootArtifactNuid) {
    fields.task_root_artifact_nuid = input.rootArtifactNuid;
  }
  return fields;
}

export function renderTaskLoreScriptBlock(view: {
  nuid: string;
  goal: string;
  mode?: TaskMode;
  commitPolicy?: TaskCommitPolicy;
  status: TaskStatus | string;
  scopeDocs?: readonly string[];
  steps: readonly string[];
  stepIndex: number;
  findingsSummary?: string;
  findings?: readonly TaskFindingRecord[];
  openGaps?: readonly string[];
  blockReason?: string;
}): string {
  const scopeDocs = view.scopeDocs ?? [];
  const findings = view.findings ?? [];
  const openGaps = view.openGaps ?? [];
  const scopeLabel = scopeDocs.length > 0 ? scopeDocs.join(', ') : 'all visible cards';
  const findingsLines = findings.slice(0, 6).map(
    (f) => `  - [${f.confidenceMilli}/1000 ${f.commitTier}] ${f.label} (cards: ${(f.sources ?? []).join(', ')})`,
  );
  const gapLines = openGaps.slice(0, 6).map((g) => `  - [TBD] ${g}`);
  return [
    `@TASK ${view.nuid}`,
    `goal: "${String(view.goal ?? '').replace(/\x22/g, '\x27')}"`,
    `mode: ${view.mode || 'investigate'} (${view.commitPolicy || 'stage'})`,
    `status: ${view.status}`,
    `scope: ${scopeLabel}`,
    `steps: [${view.steps.join(' -> ')}] (${view.stepIndex}/${view.steps.length})`,
    ...(view.blockReason ? [`block_reason: "${String(view.blockReason).replace(/\x22/g, '\x27')}"`] : []),
    ...(view.findingsSummary ? ['', `Summary: ${view.findingsSummary}`] : []),
    ...(findingsLines.length > 0 ? ['', 'Findings:', ...findingsLines] : []),
    ...(gapLines.length > 0 ? ['', 'Open Gaps:', ...gapLines] : []),
  ].join('\n');
}
