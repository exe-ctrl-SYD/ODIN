// @target: /packages/core/src/cognition/mcts.ts [new file] | @lang: typescript | @theory: Monte Carlo Tree Search (PUCT & SO-ISMCTS)
// @intent: Provide deterministic flat-typed-array MCTS and Huginn-aware ISMCTS lookahead over FactArena checkpoints with zero JSON cloning.

import { FIXED_SCALE, compareCodeUnit } from '../kernel/fixedMath';
import { splitMix64Draw } from '../rng/splitmix64';
import {
  SIMULATION_CONTRACT_VERSION,
  type ActionDefinition,
  type ActionPlan,
  type GoalDefinition,
  type PlannerExtension,
  type PlannerExtensionRequest,
  type PlannerExtensionResult,
} from '../sim/contracts';
import { FactArena, applyFactEffectsToArena } from './arena';
import { intSqrt } from './fuzzy';
import { satisfiesPredicatesInArena } from './htn';
import type { MetacognitiveModulationProfile } from './metacognitiveRsp';

export interface MctsTreePool {
  readonly capacity: number;
  count: number;
  readonly parentIdx: Int32Array;
  readonly firstChild: Int32Array;
  readonly nextSibling: Int32Array;
  readonly actionIdx: Int32Array;
  readonly visits: Int32Array;
  readonly valueSumMilli: Int32Array;
  readonly priorMilli: Int32Array;
}

export interface MctsEvaluationOutcome {
  readonly scoreMilli: number;
  readonly terminal?: boolean;
  readonly violation?: string;
}

export interface MctsAlternativeBranch {
  readonly actionSequence: string[];
  readonly visits: number;
  readonly meanValueMilli: number;
  readonly violation?: string;
  readonly reason: string;
}

export interface MctsSearchResult {
  ok: boolean;
  bestSequence: string[];
  bestScoreMilli: number;
  bestVisits: number;
  bestVerdict: 'overwhelming_success' | 'viable' | 'failed';
  alternatives: MctsAlternativeBranch[];
  iterationsRun: number;
  treeNodesUsed: number;
  appliedExplorationMilli?: number;
  appliedMaxRolloutDepth?: number;
  plan?: ActionPlan;
  reason?: string;
}

export function createMctsTreePool(capacity = 2048): MctsTreePool {
  const cap = Math.max(64, Math.min(32768, Math.trunc(capacity)));
  return {
    capacity: cap,
    count: 0,
    parentIdx: new Int32Array(cap),
    firstChild: new Int32Array(cap),
    nextSibling: new Int32Array(cap),
    actionIdx: new Int32Array(cap),
    visits: new Int32Array(cap),
    valueSumMilli: new Int32Array(cap),
    priorMilli: new Int32Array(cap),
  };
}

export function resetMctsTreePool(pool: MctsTreePool): void {
  pool.count = 0;
}

function allocPoolNode(
  pool: MctsTreePool,
  parentIdx: number,
  actionIdx: number,
  priorMilli: number,
): number {
  if (pool.count >= pool.capacity) return -1;
  const idx = pool.count;
  pool.count += 1;
  pool.parentIdx[idx] = parentIdx;
  pool.firstChild[idx] = -1;
  pool.nextSibling[idx] = -1;
  pool.actionIdx[idx] = actionIdx;
  pool.visits[idx] = 0;
  pool.valueSumMilli[idx] = 0;
  pool.priorMilli[idx] = Math.max(1, Math.min(FIXED_SCALE, Math.trunc(priorMilli)));

  if (parentIdx >= 0) {
    // Append in order or prepend: prepend keeps O(1), ties broken deterministically on actionIdx
    pool.nextSibling[idx] = pool.firstChild[parentIdx];
    pool.firstChild[parentIdx] = idx;
  }
  return idx;
}

function defaultEvaluateState(
  arena: FactArena,
  entityId: number,
  goal: GoalDefinition,
  depth: number,
): MctsEvaluationOutcome {
  const total = goal.desiredFacts.length;
  if (total === 0) {
    return { scoreMilli: Math.max(0, 700 - depth * 40), terminal: true };
  }
  let matched = 0;
  for (let i = 0; i < total; i += 1) {
    if (satisfiesPredicatesInArena(arena, entityId, [goal.desiredFacts[i]])) {
      matched += 1;
    }
  }
  if (matched === total) {
    return { scoreMilli: Math.max(500, FIXED_SCALE - depth * 45), terminal: true };
  }
  const partial = Math.floor((matched * 550) / total) - depth * 25;
  return { scoreMilli: Math.max(0, partial), terminal: false };
}

export function runMctsSearch(options: {
  arena: FactArena;
  entityId: number;
  actions: readonly ActionDefinition[];
  goal: GoalDefinition;
  evaluator?: (
    arena: FactArena,
    entityId: number,
    steps: readonly ActionDefinition[],
    depth: number,
  ) => MctsEvaluationOutcome;
  priorScorer?: (arena: FactArena, entityId: number, action: ActionDefinition) => number;
  maxIterations?: number;
  maxRolloutDepth?: number;
  explorationMilli?: number;
  rspModulation?: MetacognitiveModulationProfile;
  seed?: number;
  pool?: MctsTreePool;
  determinize?: (arena: FactArena, iterSeed: number) => void;
  cycleId?: string;
}): MctsSearchResult {
  const { arena, entityId, actions, goal } = options;
  const rspMod = options.rspModulation?.hasActiveTraces ? options.rspModulation : undefined;
  const maxIterations = Math.max(1, Math.min(1024, Math.trunc(options.maxIterations ?? 128)));
  const maxRolloutDepth = Math.max(
    1,
    Math.min(24, Math.trunc(options.maxRolloutDepth ?? (rspMod ? rspMod.mctsRecommendedDepth : 8))),
  );
  const explorationMilli = Math.max(
    100,
    Math.trunc(options.explorationMilli ?? (rspMod ? rspMod.mctsExplorationMilli : 1414)),
  );
  const seed = Math.trunc(options.seed ?? 1337);
  const pool = options.pool ?? createMctsTreePool(2048);
  resetMctsTreePool(pool);

  if (actions.length === 0) {
    return {
      ok: false,
      bestSequence: [],
      bestScoreMilli: 0,
      bestVisits: 0,
      bestVerdict: 'failed',
      alternatives: [],
      iterationsRun: 0,
      treeNodesUsed: 0,
      reason: 'no_actions_available',
    };
  }

  const rootNode = allocPoolNode(pool, -1, -1, FIXED_SCALE);
  const rootMark = arena.checkpoint();
  arena.setDirtyTracking(false);

  const violationsBySeq = new Map<string, string>();
  const pathNodes: number[] = [];
  const appliedSteps: ActionDefinition[] = [];
  const childIndicesBuf: number[] = [];
  const existingActionFlags = new Uint8Array(actions.length);
  const legalActionIndices: number[] = [];

  const getPriorMilli = (act: ActionDefinition): number => {
    if (options.priorScorer) {
      return Math.max(1, Math.min(FIXED_SCALE, Math.trunc(options.priorScorer(arena, entityId, act))));
    }
    const costPenalty = Math.min(700, Math.max(0, Math.trunc(act.cost * 80)));
    return Math.max(100, FIXED_SCALE - costPenalty);
  };

  const evaluate = (depth: number): MctsEvaluationOutcome => {
    if (options.evaluator) {
      return options.evaluator(arena, entityId, appliedSteps, depth);
    }
    return defaultEvaluateState(arena, entityId, goal, depth);
  };

  let rngCounter = 0;

  try {
    for (let iter = 0; iter < maxIterations; iter += 1) {
      const iterMark = arena.checkpoint();
      pathNodes.length = 0;
      appliedSteps.length = 0;

      if (options.determinize) {
        const detSeed = Number(splitMix64Draw(seed, iter) & 0x7fffffffn);
        options.determinize(arena, detSeed);
      }

      let curNode = rootNode;
      pathNodes.push(curNode);
      let depth = 0;
      let terminalOutcome: MctsEvaluationOutcome | null = null;

      // Selection + Incremental Expansion
      while (depth < maxRolloutDepth) {
        const evalNow = evaluate(depth);
        if (evalNow.terminal) {
          terminalOutcome = evalNow;
          break;
        }

        // Collect legal actions in current arena state
        legalActionIndices.length = 0;
        for (let ai = 0; ai < actions.length; ai += 1) {
          if (satisfiesPredicatesInArena(arena, entityId, actions[ai].preconditions)) {
            legalActionIndices.push(ai);
          }
        }
        if (legalActionIndices.length === 0) {
          break;
        }

        // Check if any legal action is not yet expanded under curNode
        existingActionFlags.fill(0);
        childIndicesBuf.length = 0;
        let ch = pool.firstChild[curNode];
        while (ch !== -1) {
          const actIdx = pool.actionIdx[ch];
          if (actIdx >= 0 && actIdx < actions.length) {
            existingActionFlags[actIdx] = 1;
            if (satisfiesPredicatesInArena(arena, entityId, actions[actIdx].preconditions)) {
              childIndicesBuf.push(ch);
            }
          }
          ch = pool.nextSibling[ch];
        }

        let unexpandedActIdx = -1;
        let bestUnexpandedPrior = -1;
        for (let li = 0; li < legalActionIndices.length; li += 1) {
          const ai = legalActionIndices[li];
          if (existingActionFlags[ai] === 0) {
            const p = getPriorMilli(actions[ai]);
            if (p > bestUnexpandedPrior || (p === bestUnexpandedPrior && ai < unexpandedActIdx)) {
              bestUnexpandedPrior = p;
              unexpandedActIdx = ai;
            }
          }
        }

        if (unexpandedActIdx >= 0) {
          const newNode = allocPoolNode(pool, curNode, unexpandedActIdx, bestUnexpandedPrior);
          if (newNode >= 0) {
            const act = actions[unexpandedActIdx];
            applyFactEffectsToArena(arena, entityId, act.effects);
            appliedSteps.push(act);
            pathNodes.push(newNode);
            depth += 1;
            curNode = newNode;
            break; // Transition to rollout from newly expanded node
          }
        }

        if (childIndicesBuf.length === 0) {
          break;
        }

        // Select best existing legal child via deterministic fixed-point PUCT
        const parentVisits = Math.max(1, pool.visits[curNode]);
        const sqrtVisits100 = intSqrt(parentVisits * 10000);
        let chosenChild = -1;
        let bestPuct = -Infinity;
        let chosenActIdx = Infinity;

        for (let ci = 0; ci < childIndicesBuf.length; ci += 1) {
          const c = childIndicesBuf[ci];
          const cVisits = pool.visits[c];
          const avgMilli = cVisits > 0 ? Math.floor(pool.valueSumMilli[c] / cVisits) : 0;
          const explore = Math.floor(
            (explorationMilli * pool.priorMilli[c] * sqrtVisits100) / ((1 + cVisits) * 100 * FIXED_SCALE),
          );
          const puct = avgMilli + explore;
          const actIdx = pool.actionIdx[c];
          if (puct > bestPuct || (puct === bestPuct && actIdx < chosenActIdx)) {
            bestPuct = puct;
            chosenChild = c;
            chosenActIdx = actIdx;
          }
        }

        if (chosenChild < 0) break;
        const chosenAct = actions[pool.actionIdx[chosenChild]];
        applyFactEffectsToArena(arena, entityId, chosenAct.effects);
        appliedSteps.push(chosenAct);
        pathNodes.push(chosenChild);
        depth += 1;
        curNode = chosenChild;
      }

      // Rollout from leaf
      let leafEval = terminalOutcome ?? evaluate(depth);
      while (!leafEval.terminal && depth < maxRolloutDepth) {
        legalActionIndices.length = 0;
        for (let ai = 0; ai < actions.length; ai += 1) {
          if (satisfiesPredicatesInArena(arena, entityId, actions[ai].preconditions)) {
            legalActionIndices.push(ai);
          }
        }
        if (legalActionIndices.length === 0) break;

        let bestIdx = legalActionIndices[0];
        let bestScore = -1;
        for (let li = 0; li < legalActionIndices.length; li += 1) {
          const ai = legalActionIndices[li];
          const z = splitMix64Draw(seed + iter * 31, rngCounter);
          rngCounter += 1;
          const jitter = Number(z & 0xffn);
          const sc = getPriorMilli(actions[ai]) * 256 + jitter;
          if (sc > bestScore) {
            bestScore = sc;
            bestIdx = ai;
          }
        }
        const act = actions[bestIdx];
        applyFactEffectsToArena(arena, entityId, act.effects);
        appliedSteps.push(act);
        depth += 1;
        leafEval = evaluate(depth);
      }

      if (leafEval.violation) {
        const key = appliedSteps.map((s) => s.id).join('>');
        if (!violationsBySeq.has(key)) violationsBySeq.set(key, leafEval.violation);
      }

      const backpropScore = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(leafEval.scoreMilli)));
      for (let pi = 0; pi < pathNodes.length; pi += 1) {
        const pn = pathNodes[pi];
        pool.visits[pn] += 1;
        pool.valueSumMilli[pn] += backpropScore;
      }

      arena.rollback(iterMark);
    }

    // Extract Principal Variation (highest visits -> highest mean score)
    const pvSequence: string[] = [];
    const pvActionObjs: ActionDefinition[] = [];
    let bestVisits = 0;
    const pvMark = arena.checkpoint();
    let walkNode = rootNode;
    let pvDepth = 0;

    while (pvDepth < maxRolloutDepth) {
      let bestChild = -1;
      let maxVisits = -1;
      let bestMean = -1;
      let bestAct = Infinity;

      let ch = pool.firstChild[walkNode];
      while (ch !== -1) {
        const v = pool.visits[ch];
        const mean = v > 0 ? Math.floor(pool.valueSumMilli[ch] / v) : 0;
        const ai = pool.actionIdx[ch];
        if (
          v > maxVisits ||
          (v === maxVisits && mean > bestMean) ||
          (v === maxVisits && mean === bestMean && ai < bestAct)
        ) {
          maxVisits = v;
          bestMean = mean;
          bestChild = ch;
          bestAct = ai;
        }
        ch = pool.nextSibling[ch];
      }

      if (bestChild < 0 || maxVisits <= 0) break;
      const act = actions[pool.actionIdx[bestChild]];
      if (!satisfiesPredicatesInArena(arena, entityId, act.preconditions)) break;
      applyFactEffectsToArena(arena, entityId, act.effects);
      pvSequence.push(act.id);
      pvActionObjs.push(act);
      if (pvDepth === 0) bestVisits = maxVisits;
      pvDepth += 1;
      walkNode = bestChild;

      const pvEval = options.evaluator
        ? options.evaluator(arena, entityId, pvActionObjs, pvDepth)
        : defaultEvaluateState(arena, entityId, goal, pvDepth);
      if (pvEval.terminal) break;
    }

    const finalPvEval = options.evaluator
      ? options.evaluator(arena, entityId, pvActionObjs, pvSequence.length)
      : defaultEvaluateState(arena, entityId, goal, pvSequence.length);
    arena.rollback(pvMark);

    const bestScoreMilli = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(finalPvEval.scoreMilli)));
    const bestVerdict: MctsSearchResult['bestVerdict'] = finalPvEval.violation
      ? 'failed'
      : bestScoreMilli >= 750
        ? 'overwhelming_success'
        : bestScoreMilli >= 400
          ? 'viable'
          : 'failed';

    // Collect top alternative branches from tree for DPO / diagnostics
    const alternatives: MctsAlternativeBranch[] = [];
    const seenAltKeys = new Set<string>([pvSequence.join('>')]);

    let rootCh = pool.firstChild[rootNode];
    while (rootCh !== -1) {
      const seq: string[] = [];
      let cur = rootCh;
      let guard = 0;
      while (cur !== -1 && guard < maxRolloutDepth) {
        seq.push(actions[pool.actionIdx[cur]].id);
        let nextBest = -1;
        let nv = 0;
        let sub = pool.firstChild[cur];
        while (sub !== -1) {
          if (pool.visits[sub] > nv) {
            nv = pool.visits[sub];
            nextBest = sub;
          }
          sub = pool.nextSibling[sub];
        }
        cur = nextBest;
        guard += 1;
      }

      const key = seq.join('>');
      if (!seenAltKeys.has(key) && pool.visits[rootCh] > 0) {
        seenAltKeys.add(key);
        const mean = Math.floor(pool.valueSumMilli[rootCh] / pool.visits[rootCh]);
        const viol = violationsBySeq.get(key);
        alternatives.push({
          actionSequence: seq,
          visits: pool.visits[rootCh],
          meanValueMilli: mean,
          ...(viol ? { violation: viol } : {}),
          reason: viol ? `Violation: ${viol}` : `Lower MCTS visit/value branch (${mean}/1000)`,
        });
      }
      rootCh = pool.nextSibling[rootCh];
    }

    for (const [vSeq, viol] of violationsBySeq.entries()) {
      if (!seenAltKeys.has(vSeq) && alternatives.length < 8) {
        seenAltKeys.add(vSeq);
        alternatives.push({
          actionSequence: vSeq.split('>').filter(Boolean),
          visits: 1,
          meanValueMilli: 0,
          violation: viol,
          reason: `Violation: ${viol}`,
        });
      }
    }

    alternatives.sort(
      (a, b) =>
        b.meanValueMilli - a.meanValueMilli ||
        b.visits - a.visits ||
        compareCodeUnit(a.actionSequence.join('>'), b.actionSequence.join('>')),
    );

    const nuid = arena.symbols.getEntityName(entityId) ?? String(entityId);
    const totalCost = pvActionObjs.reduce((acc, a) => acc + a.cost, 0);
    const plan: ActionPlan | undefined =
      pvActionObjs.length > 0
        ? {
            contractVersion: SIMULATION_CONTRACT_VERSION,
            id: `mcts:${nuid}:${options.cycleId ?? 'cycle'}:${goal.id}:${pvSequence.join('>')}`,
            entityId: nuid,
            cycleId: options.cycleId ?? 'cycle',
            goalId: goal.id,
            initialStateFingerprint: String(arena.computeStateFingerprint()),
            steps: pvActionObjs.map((a) => ({ actionId: a.id, cost: a.cost })),
            totalCost,
          }
        : undefined;

    return {
      ok: bestVerdict !== 'failed' && pvSequence.length > 0,
      bestSequence: pvSequence,
      bestScoreMilli,
      bestVisits,
      bestVerdict,
      alternatives,
      iterationsRun: maxIterations,
      treeNodesUsed: pool.count,
      appliedExplorationMilli: explorationMilli,
      appliedMaxRolloutDepth: maxRolloutDepth,
      ...(plan ? { plan } : {}),
      ...(finalPvEval.violation ? { reason: finalPvEval.violation } : {}),
    };
  } finally {
    arena.setDirtyTracking(true);
    arena.rollback(rootMark);
  }
}

export interface HiddenFactCandidate {
  entityId?: number;
  factKey: string;
  values: ReadonlyArray<{ value: boolean | number | string; weightMilli: number }>;
}

export interface SoIsmctsResult extends MctsSearchResult {
  determinizationsSampled: number;
  worldsAgreementMilli: number;
}

/**
 * Single-Observer Information-Set MCTS: samples determinized belief worlds across
 * unknown/[TBD] hidden candidates strictly consistent with what the observer knows,
 * leaving the caller's FactArena byte-identical on return.
 *
 * @wiring Wired live into MCP `odin_solver` `mcts_search` for non-creator observers with hidden/[TBD] facts (Phase 2 Task 2.5).
 */
export function runSoIsmctsSearch(options: {
  arena: FactArena;
  entityId: number;
  actions: readonly ActionDefinition[];
  goal: GoalDefinition;
  hiddenCandidates: readonly HiddenFactCandidate[];
  evaluator?: (
    arena: FactArena,
    entityId: number,
    steps: readonly ActionDefinition[],
    depth: number,
  ) => MctsEvaluationOutcome;
  priorScorer?: (arena: FactArena, entityId: number, action: ActionDefinition) => number;
  maxIterations?: number;
  maxRolloutDepth?: number;
  explorationMilli?: number;
  rspModulation?: MetacognitiveModulationProfile;
  seed?: number;
  pool?: MctsTreePool;
  cycleId?: string;
}): SoIsmctsResult {
  const maxIterations = Math.max(1, Math.min(1024, Math.trunc(options.maxIterations ?? 96)));
  const candidates = options.hiddenCandidates;
  const sampledWorlds = new Set<string>();

  const res = runMctsSearch({
    arena: options.arena,
    entityId: options.entityId,
    actions: options.actions,
    goal: options.goal,
    evaluator: options.evaluator,
    priorScorer: options.priorScorer,
    maxIterations,
    maxRolloutDepth: options.maxRolloutDepth,
    explorationMilli: options.explorationMilli,
    rspModulation: options.rspModulation,
    seed: options.seed,
    pool: options.pool,
    cycleId: options.cycleId,
    determinize: (arena, iterSeed) => {
      const worldSignature: string[] = [];
      for (let cIdx = 0; cIdx < candidates.length; cIdx += 1) {
        const cand = candidates[cIdx];
        if (!cand.values.length) continue;
        const targetEid = cand.entityId ?? options.entityId;
        const keyId = arena.symbols.internKey(cand.factKey);
        let totalW = 0;
        for (const opt of cand.values) {
          totalW += Math.max(1, Math.trunc(opt.weightMilli));
        }
        const draw = Number(splitMix64Draw(iterSeed, cIdx + 1) % BigInt(totalW));
        let cum = 0;
        let chosen = cand.values[0].value;
        for (const opt of cand.values) {
          cum += Math.max(1, Math.trunc(opt.weightMilli));
          if (draw < cum) {
            chosen = opt.value;
            break;
          }
        }
        arena.setScalar(targetEid, keyId, chosen);
        worldSignature.push(`${cand.factKey}=${String(chosen)}`);
      }
      sampledWorlds.add(worldSignature.join('|'));
    },
  });

  const agreement = Math.max(
    0,
    Math.min(FIXED_SCALE, Math.round((res.bestVisits * FIXED_SCALE) / Math.max(1, res.iterationsRun))),
  );
  return {
    ...res,
    determinizationsSampled: Math.max(sampledWorlds.size, res.iterationsRun > 0 ? 1 : 0),
    worldsAgreementMilli: agreement,
  };
}

export class MctsPlannerExtension implements PlannerExtension {
  public readonly id = 'odin.mcts';
  public readonly kind = 'mcts' as const;
  public readonly contractVersion = SIMULATION_CONTRACT_VERSION;
  private readonly pool: MctsTreePool;

  public constructor(
    private readonly defaultIterations = 96,
    private readonly defaultDepth = 6,
    poolCapacity = 2048,
  ) {
    this.pool = createMctsTreePool(poolCapacity);
  }

  public plan(request: PlannerExtensionRequest): PlannerExtensionResult {
    const arena = new FactArena({ initialCapacity: 256 });
    const eid = arena.symbols.internEntity(String(request.entityId));
    for (const k of Object.keys(request.facts)) {
      const v = request.facts[k];
      if (v !== undefined) arena.setScalar(eid, arena.symbols.internKey(k), v);
    }

    const res = runMctsSearch({
      arena,
      entityId: eid,
      actions: request.actions,
      goal: request.goal,
      maxIterations: this.defaultIterations,
      maxRolloutDepth: this.defaultDepth,
      seed: request.cycle.seed,
      pool: this.pool,
      cycleId: request.cycle.id,
    });

    if (res.ok && res.plan) {
      return { status: 'planned', plan: res.plan };
    }
    return { status: 'failed', reason: res.reason ?? 'MCTS failed to find satisfying plan' };
  }
}
