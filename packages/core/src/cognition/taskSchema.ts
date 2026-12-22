// @target: /packages/core/src/cognition/taskSchema.ts [new file] | @lang: typescript | @theory: Unified Task Schema & HTN Planning
// @intent: Provide a single domain-general canonical task card schema shared by Observatory, Sleep Stage E, and MCP with backward-compatible normalization for legacy odin_task_* cards and Heimdall boundary checks.

import { CognitiveSymbolTable, FactArena } from './arena';
import { planHtnTask, type HtnDomain } from './htn';
import type { CoreCardRecord, CoreWorldState } from '../persistence/store';
import { SIMULATION_CONTRACT_VERSION } from '../sim/contracts';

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

function makeBasicHtnDomain(rootTaskId: string, label: string, steps: readonly string[]): HtnDomain {
  return {
    tasks: {
      [rootTaskId]: {
        id: rootTaskId,
        label,
        domain: 'general',
        methods: [
          {
            id: `m_${rootTaskId}`,
            taskId: rootTaskId,
            priority: 10,
            preconditions: [{ fact: 'has_goal', operator: 'equals', value: true }],
            subtasks: [...steps],
          },
        ],
      },
    },
    primitives: steps.map((id) => ({
      id,
      name: id,
      cost: 1,
      preconditions: [],
      effects: [{ fact: `${id}_done`, operation: 'set' as const, value: true }],
    })),
  };
}

const INVESTIGATE_HTN_DOMAIN = makeBasicHtnDomain('investigate_cards', 'Investigate Scoped Cards', INVESTIGATE_HTN_STEPS);
const LEARN_HTN_DOMAIN = makeBasicHtnDomain('learn_domain', 'Learn & Materialize Domain Knowledge', LEARN_HTN_STEPS);
const CREATE_HTN_DOMAIN = makeBasicHtnDomain('create_domain', 'Architect & Populate World or System', CREATE_HTN_STEPS);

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

export function isCardHeimdallBoundaryRestricted(
  world: CoreWorldState | null | undefined,
  card: CoreCardRecord | null | undefined,
): boolean {
  if (!card) return false;
  const visited = new Set<string>();
  let current: CoreCardRecord | undefined = card;
  while (current) {
    if (visited.has(current.nuid)) break;
    visited.add(current.nuid);
    const bState = current.boundary?.state;
    const clearance = current.boundary?.clearance;
    if (
      bState === 'sealed' ||
      bState === 'isolated' ||
      clearance === 'hidden' ||
      clearance === 'author-only'
    ) {
      return true;
    }
    const parentId = current.parentPlaceNuid;
    if (!parentId || !world?.cards) break;
    current = world.cards.get(parentId);
  }
  return false;
}

export function buildTaskHtnPlan(
  goalText: unknown,
  hasScopeCards = true,
  mode: TaskMode = 'investigate',
  _context: TaskPlanContext = {},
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
  arena.setBool(eid, symbols.internKey('has_goal'), Boolean(String(goalText ?? '').trim()));
  arena.setBool(eid, symbols.internKey('has_cards'), Boolean(hasScopeCards));

  const res = planHtnTask({
    domain,
    rootTaskId,
    arena,
    entityId: eid,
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

export function normalizeTaskCardView(card: CoreCardRecord): CanonicalTaskView {
  const f = (card.fields ?? {}) as Record<string, unknown>;
  const goal = String(f.task_goal ?? f.odin_task_goal ?? f.summary ?? '').trim();
  const mode: TaskMode =
    f.task_mode === 'learn' || f.task_mode === 'create' || f.task_mode === 'investigate'
      ? f.task_mode
      : classifyTaskMode(goal);
  const commitPolicy: TaskCommitPolicy = f.task_commit_policy === 'stage' ? 'stage' : 'commit';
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
    `mode: ${view.mode || 'investigate'} (${view.commitPolicy || 'commit'})`,
    `status: ${view.status}`,
    `scope: ${scopeLabel}`,
    `steps: [${view.steps.join(' -> ')}] (${view.stepIndex}/${view.steps.length})`,
    ...(view.blockReason ? [`block_reason: "${String(view.blockReason).replace(/\x22/g, '\x27')}"`] : []),
    ...(view.findingsSummary ? ['', `Summary: ${view.findingsSummary}`] : []),
    ...(findingsLines.length > 0 ? ['', 'Findings:', ...findingsLines] : []),
    ...(gapLines.length > 0 ? ['', 'Open Gaps:', ...gapLines] : []),
  ].join('\n');
}
