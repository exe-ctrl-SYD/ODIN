// @target: /packages/core/src/cognition/htn.ts [new file] | @lang: typescript | @theory: Automated Planning (HTN + STRIPS GOAP)
// @intent: Implement zero-clone checkpointed Hierarchical Task Network decomposition with optional GOAP leaf precondition repair.

import { FIXED_SCALE, TBD_SENTINEL } from '../kernel/fixedMath';
import {
  SIMULATION_CONTRACT_VERSION,
  type ActionDefinition,
  type ActionPlan,
  type FactPredicate,
  type PlanStep,
  type PlannerExtension,
  type PlannerExtensionRequest,
  type PlannerExtensionResult,
  type SimulationCycle,
} from '../sim/contracts';
import { planGoal } from '../sim/decisionPipeline';
import { FactArena, FactKind, applyFactEffectsToArena } from './arena';

export interface HtnMethodDef {
  readonly id: string;
  readonly taskId: string;
  readonly priority: number;
  readonly preconditions: readonly FactPredicate[];
  readonly subtasks: readonly string[];
}

export interface HtnTaskDef {
  readonly id: string;
  readonly label?: string;
  readonly domain?: string;
  readonly methods: readonly HtnMethodDef[];
}

export interface HtnDomain {
  readonly tasks: Record<string, HtnTaskDef>;
  readonly primitives: readonly ActionDefinition[];
}

export interface HtnDecompositionNode {
  readonly taskId: string;
  readonly methodId?: string;
  readonly kind: 'compound' | 'primitive' | 'goap_repair';
  readonly children: HtnDecompositionNode[];
  readonly cost: number;
}

export interface HtnPlanResult {
  ok: boolean;
  plan?: ActionPlan;
  trace: HtnDecompositionNode[];
  expansions: number;
  goapRepairs: number;
  reason?: string;
}

function factValuesEqual(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (expected === true && (actual === 1 || actual === 'true')) return true;
  if (expected === false && (actual === 0 || actual === 'false')) return true;
  if (actual === true && expected === 1) return true;
  if (actual === false && expected === 0) return true;
  return false;
}

function evaluatePredicateInArena(
  arena: FactArena,
  entityId: number,
  predicate: FactPredicate,
): boolean {
  const kid = arena.symbols.getKeyId(predicate.fact);
  if (kid < 0) {
    if (predicate.operator === 'not_equals') return predicate.value !== undefined;
    if (predicate.operator === 'falsy') return true;
    return false;
  }
  const fact = arena.getFact(entityId, kid);
  if (fact.kind === FactKind.TBD) {
    return false;
  }

  let actual: unknown;
  if (fact.kind === FactKind.UNSET) actual = undefined;
  else if (fact.kind === FactKind.BOOL) actual = fact.value !== 0;
  else if (fact.kind === FactKind.MILLI) actual = fact.value / FIXED_SCALE;
  else actual = arena.symbols.getSymbolName(fact.value) ?? '';

  switch (predicate.operator) {
    case 'equals':
      return factValuesEqual(actual, predicate.value);
    case 'not_equals':
      return !factValuesEqual(actual, predicate.value);
    case 'greater_than':
      return typeof actual === 'number' && typeof predicate.value === 'number' && actual > predicate.value;
    case 'greater_than_or_equal':
      return typeof actual === 'number' && typeof predicate.value === 'number' && actual >= predicate.value;
    case 'less_than':
      return typeof actual === 'number' && typeof predicate.value === 'number' && actual < predicate.value;
    case 'less_than_or_equal':
      return typeof actual === 'number' && typeof predicate.value === 'number' && actual <= predicate.value;
    case 'truthy':
      return Boolean(actual);
    case 'falsy':
      return !actual;
  }
}

export function satisfiesPredicatesInArena(
  arena: FactArena,
  entityId: number,
  predicates: readonly FactPredicate[],
): boolean {
  for (let i = 0; i < predicates.length; i += 1) {
    if (!evaluatePredicateInArena(arena, entityId, predicates[i])) return false;
  }
  return true;
}

type TraceOp =
  | { op: 'enter'; taskId: string; methodId: string }
  | { op: 'exit' }
  | { op: 'leaf'; kind: 'primitive' | 'goap_repair'; taskId: string; cost: number };

interface WorkFrame {
  readonly kind: 'task' | 'end_compound';
  readonly id: string;
  readonly depth: number;
  readonly methodId?: string;
}

function buildDecompositionTree(ops: readonly TraceOp[]): HtnDecompositionNode[] {
  const roots: HtnDecompositionNode[] = [];
  const stack: Array<{ taskId: string; methodId: string; children: HtnDecompositionNode[] }> = [];

  const pushNode = (node: HtnDecompositionNode) => {
    if (stack.length > 0) stack[stack.length - 1].children.push(node);
    else roots.push(node);
  };

  for (const op of ops) {
    if (op.op === 'enter') {
      stack.push({ taskId: op.taskId, methodId: op.methodId, children: [] });
    } else if (op.op === 'exit') {
      const done = stack.pop();
      if (done) {
        const totalCost = done.children.reduce((acc, c) => acc + c.cost, 0);
        pushNode({
          taskId: done.taskId,
          methodId: done.methodId,
          kind: 'compound',
          children: done.children,
          cost: totalCost,
        });
      }
    } else {
      pushNode({
        taskId: op.taskId,
        kind: op.kind,
        children: [],
        cost: op.cost,
      });
    }
  }
  return roots;
}

export function planHtnTask(options: {
  domain: HtnDomain;
  rootTaskId: string;
  arena: FactArena;
  entityId: number;
  cycle: SimulationCycle;
  maxDepth?: number;
  maxExpansions?: number;
  enableGoapRepair?: boolean;
  goapMaxExploredStates?: number;
  maxGoapRepairs?: number;
}): HtnPlanResult {
  const { domain, rootTaskId, arena, entityId, cycle } = options;
  const maxDepth = Math.max(1, Math.min(64, Math.trunc(options.maxDepth ?? 32)));
  const maxExpansions = Math.max(1, Math.min(2048, Math.trunc(options.maxExpansions ?? 256)));
  const enableGoapRepair = options.enableGoapRepair !== false;
  const goapMaxStates = Math.max(16, Math.min(1000, Math.trunc(options.goapMaxExploredStates ?? 256)));
  const maxGoapRepairs = options.maxGoapRepairs !== undefined
    ? Math.max(0, Math.trunc(options.maxGoapRepairs))
    : undefined;

  const primitiveById = new Map<string, ActionDefinition>();
  for (const act of domain.primitives) {
    primitiveById.set(act.id, act);
  }

  const steps: PlanStep[] = [];
  const traceOps: TraceOp[] = [];
  let expansions = 0;
  let goapRepairs = 0;
  let budgetExceeded = false;

  const rootMark = arena.checkpoint();
  const initialNuid = arena.symbols.getEntityName(entityId) ?? String(entityId);

  const solve = (frames: WorkFrame[]): boolean => {
    if (frames.length === 0) return true;
    const head = frames[0];
    const tail = frames.slice(1);

    if (head.kind === 'end_compound') {
      traceOps.push({ op: 'exit' });
      return solve(tail);
    }

    if (head.depth > maxDepth || expansions >= maxExpansions) {
      budgetExceeded = true;
      return false;
    }

    if (Object.prototype.hasOwnProperty.call(domain.tasks, head.id)) {
      const task = domain.tasks[head.id];
      const sortedMethods = [...task.methods].sort(
        (a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );

      for (const method of sortedMethods) {
        if (!satisfiesPredicatesInArena(arena, entityId, method.preconditions)) {
          continue;
        }
        expansions += 1;
        if (expansions > maxExpansions) {
          budgetExceeded = true;
          return false;
        }

        const mark = arena.checkpoint();
        const savedStepsLen = steps.length;
        const savedTraceLen = traceOps.length;

        traceOps.push({ op: 'enter', taskId: head.id, methodId: method.id });
        const childFrames: WorkFrame[] = method.subtasks.map((subId) => ({
          kind: 'task',
          id: subId,
          depth: head.depth + 1,
        }));
        childFrames.push({
          kind: 'end_compound',
          id: head.id,
          depth: head.depth,
          methodId: method.id,
        });

        if (solve([...childFrames, ...tail])) {
          return true;
        }

        arena.rollback(mark);
        steps.length = savedStepsLen;
        traceOps.length = savedTraceLen;
        if (budgetExceeded) return false;
      }

      return false;
    }

    const prim = primitiveById.get(head.id);
    if (!prim) {
      return false;
    }

    if (!satisfiesPredicatesInArena(arena, entityId, prim.preconditions)) {
      if (!enableGoapRepair) return false;
      const repair = planGoal({
        entityId: initialNuid,
        cycle,
        facts: arena.toFactStateForEntity(entityId),
        goal: { id: `htn_repair:${prim.id}`, desiredFacts: prim.preconditions },
        actions: domain.primitives,
        maxExploredStates: goapMaxStates,
      });
      if (!repair.ok) {
        return false;
      }
      if (maxGoapRepairs !== undefined && goapRepairs + repair.plan.steps.length > maxGoapRepairs) {
        return false;
      }
      goapRepairs += repair.plan.steps.length;
      for (const rStep of repair.plan.steps) {
        const rAct = primitiveById.get(rStep.actionId);
        if (!rAct) return false;
        applyFactEffectsToArena(arena, entityId, rAct.effects);
        steps.push({ actionId: rAct.id, cost: rAct.cost });
        traceOps.push({ op: 'leaf', kind: 'goap_repair', taskId: rAct.id, cost: rAct.cost });
      }
      if (!satisfiesPredicatesInArena(arena, entityId, prim.preconditions)) {
        return false;
      }
    }

    applyFactEffectsToArena(arena, entityId, prim.effects);
    steps.push({ actionId: prim.id, cost: prim.cost });
    traceOps.push({ op: 'leaf', kind: 'primitive', taskId: prim.id, cost: prim.cost });
    return solve(tail);
  };

  let solved = false;
  try {
    solved = solve([{ kind: 'task', id: rootTaskId, depth: 0 }]);
  } finally {
    arena.rollback(rootMark);
  }

  if (!solved) {
    return {
      ok: false,
      trace: [],
      expansions,
      goapRepairs,
      reason: budgetExceeded ? 'htn_budget_exceeded' : 'no_applicable_htn_method',
    };
  }

  const totalCost = steps.reduce((acc, s) => acc + s.cost, 0);
  return {
    ok: true,
    plan: {
      contractVersion: SIMULATION_CONTRACT_VERSION,
      id: `htn:${initialNuid}:${cycle.id}:${rootTaskId}:${steps.map((s) => s.actionId).join('>') || 'empty'}`,
      entityId: initialNuid,
      cycleId: cycle.id,
      goalId: rootTaskId,
      initialStateFingerprint: String(arena.computeStateFingerprint()),
      steps,
      totalCost,
    },
    trace: buildDecompositionTree(traceOps),
    expansions,
    goapRepairs,
  };
}

export class HtnPlannerExtension implements PlannerExtension {
  public readonly id = 'odin.htn';
  public readonly kind = 'htn' as const;
  public readonly contractVersion = SIMULATION_CONTRACT_VERSION;

  public constructor(
    private readonly domain: HtnDomain,
    private readonly goalToTaskMap: Record<string, string> = {},
  ) {}

  public plan(request: PlannerExtensionRequest): PlannerExtensionResult {
    const mappedTask = Object.prototype.hasOwnProperty.call(this.goalToTaskMap, request.goal.id)
      ? this.goalToTaskMap[request.goal.id]
      : request.goal.id;

    const hasTask = Object.prototype.hasOwnProperty.call(this.domain.tasks, mappedTask);
    if (!hasTask) {
      return { status: 'not_applicable', reason: `No HTN task registered for goal "${request.goal.id}".` };
    }

    const arena = new FactArena({ initialCapacity: 256 });
    const eid = arena.symbols.internEntity(String(request.entityId));
    for (const k of Object.keys(request.facts)) {
      const val = request.facts[k];
      if (val === undefined) continue;
      arena.setScalar(eid, arena.symbols.internKey(k), val === '[TBD]' ? TBD_SENTINEL : val);
    }

    const mergedPrimitives =
      request.actions.length > 0 ? request.actions : this.domain.primitives;

    const res = planHtnTask({
      domain: { tasks: this.domain.tasks, primitives: mergedPrimitives },
      rootTaskId: mappedTask,
      arena,
      entityId: eid,
      cycle: request.cycle,
    });

    if (res.ok && res.plan) {
      return { status: 'planned', plan: res.plan };
    }
    return { status: 'failed', reason: res.reason ?? 'HTN planning failed' };
  }
}
