// @target: /packages/core/src/cognition/cspWfc.ts [new file] | @lang: typescript | @theory: Constraint Satisfaction & Wave Function Collapse
// @intent: Provide zero-allocation Bitset AC-3 Arc Consistency and deterministic SplitMix64 Wave Function Collapse for [TBD] superposition collapse.

import { splitMix64Draw } from '../rng/splitmix64';

export interface CspVariableDef {
  readonly id: string;
  readonly domain: readonly string[];
  readonly weightsMilli?: readonly number[];
}

export type CspConstraintDef =
  | { kind: 'unary_allow' | 'unary_forbid'; variable: string; values: readonly string[] }
  | { kind: 'all_different'; variables: readonly string[] }
  | { kind: 'not_equal' | 'equal'; left: string; right: string }
  | { kind: 'left_of' | 'right_of' | 'adjacent' | 'order_lt' | 'order_gt'; left: string; right: string }
  | { kind: 'distance'; left: string; right: string; distance: number }
  | {
      kind: 'allowed_pairs' | 'forbidden_pairs';
      left: string;
      right: string;
      pairs: ReadonlyArray<readonly [string, string]>;
    };

export interface CspProblem {
  readonly variables: readonly CspVariableDef[];
  readonly constraints: readonly CspConstraintDef[];
}

export interface CspSolveOptions {
  seed?: number;
  mode?: 'propagate_only' | 'solve_one' | 'solve_wfc';
  maxBacktracks?: number;
  maxArcChecks?: number;
}

export interface CspSolveResult {
  status: 'solved' | 'consistent' | 'unsatisfiable' | 'budget_exceeded';
  domains: Record<string, string[]>;
  assignment: Record<string, string>;
  conflictVars: string[];
  backtracks: number;
  arcChecks: number;
}

export interface CspSolutionCountResult {
  status: 'unique' | 'multiple' | 'unsatisfiable' | 'budget_exceeded';
  count: number;
  solutions: Array<Record<string, string>>;
  conflictVars: string[];
  backtracks: number;
  arcChecks: number;
}

interface CompiledBinaryArc {
  leftVar: number;
  rightVar: number;
  // Flat bitset matrix: compatWords[leftValIdx * wordsPerVar + w] has bits of compatible rightValIdx
  compatWords: Uint32Array;
}

function popcount32(x: number): number {
  let v = x >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0x3f;
}

function domainOrdinal(val: string, idx: number): number {
  const trimmed = val.trim();
  if (trimmed.length > 0) {
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed)) {
      return parsed;
    }
  }
  return idx;
}

function makeBinaryArcs(
  leftVar: number,
  rightVar: number,
  leftDomain: readonly string[],
  rightDomain: readonly string[],
  wordsPerVar: number,
  predicate: (lv: string, rv: string, li: number, ri: number) => boolean,
): [CompiledBinaryArc, CompiledBinaryArc] {
  const fwd = new Uint32Array(leftDomain.length * wordsPerVar);
  const rev = new Uint32Array(rightDomain.length * wordsPerVar);
  for (let li = 0; li < leftDomain.length; li += 1) {
    for (let ri = 0; ri < rightDomain.length; ri += 1) {
      if (predicate(leftDomain[li], rightDomain[ri], li, ri)) {
        fwd[li * wordsPerVar + (ri >>> 5)] |= 1 << (ri & 31);
        rev[ri * wordsPerVar + (li >>> 5)] |= 1 << (li & 31);
      }
    }
  }
  return [
    { leftVar, rightVar, compatWords: fwd },
    { leftVar: rightVar, rightVar: leftVar, compatWords: rev },
  ];
}

function executeCspSearch(
  problem: CspProblem,
  options: CspSolveOptions & { collectLimit?: number },
): {
  kind: 'propagate_done' | 'solved' | 'exhausted' | 'unsatisfiable' | 'budget_exceeded';
  domains: Record<string, string[]>;
  assignment: Record<string, string>;
  solutions: Array<Record<string, string>>;
  conflictVars: string[];
  backtracks: number;
  arcChecks: number;
  stoppedAtLimit: boolean;
} {
  const mode = options.mode ?? 'solve_wfc';
  const seed = Math.trunc(options.seed ?? 1337);
  const maxBacktracks = Math.min(4096, Math.max(1, Math.trunc(options.maxBacktracks ?? 1024)));
  const maxArcChecks = Math.min(131072, Math.max(64, Math.trunc(options.maxArcChecks ?? 32768)));
  const collectLimit = Math.max(1, Math.min(512, Math.trunc(options.collectLimit ?? 1)));

  const vars = problem.variables;
  const numVars = vars.length;
  const varToIdx = new Map<string, number>();
  let maxDom = 1;
  for (let i = 0; i < numVars; i += 1) {
    varToIdx.set(vars[i].id, i);
    if (vars[i].domain.length > maxDom) maxDom = vars[i].domain.length;
  }

  if (numVars === 0) {
    const emptyAssign: Record<string, string> = Object.create(null);
    return {
      kind: mode === 'propagate_only' ? 'propagate_done' : 'solved',
      domains: Object.create(null),
      assignment: emptyAssign,
      solutions: mode === 'propagate_only' ? [] : [emptyAssign],
      conflictVars: [],
      backtracks: 0,
      arcChecks: 0,
      stoppedAtLimit: false,
    };
  }

  if (maxDom > 256) {
    return {
      kind: 'budget_exceeded',
      domains: Object.create(null),
      assignment: Object.create(null),
      solutions: [],
      conflictVars: vars.filter((v) => v.domain.length > 256).map((v) => v.id),
      backtracks: 0,
      arcChecks: 0,
      stoppedAtLimit: false,
    };
  }

  const wordsPerVar = Math.max(1, Math.ceil(maxDom / 32));
  const domains = new Uint32Array(numVars * wordsPerVar);
  for (let v = 0; v < numVars; v += 1) {
    const base = v * wordsPerVar;
    for (let i = 0; i < vars[v].domain.length; i += 1) {
      domains[base + (i >>> 5)] |= 1 << (i & 31);
    }
  }

  // Apply unary constraints upfront
  for (const c of problem.constraints) {
    if (c.kind === 'unary_allow' || c.kind === 'unary_forbid') {
      const vi = varToIdx.get(c.variable);
      if (vi === undefined) continue;
      const allowedSet = new Set(c.values);
      const base = vi * wordsPerVar;
      const dom = vars[vi].domain;
      for (let i = 0; i < dom.length; i += 1) {
        const match = allowedSet.has(dom[i]);
        const keep = c.kind === 'unary_allow' ? match : !match;
        if (!keep) {
          domains[base + (i >>> 5)] &= ~(1 << (i & 31));
        }
      }
    }
  }

  // Compile binary arcs
  const arcs: CompiledBinaryArc[] = [];
  const arcsTargetingRight: number[][] = Array.from({ length: numVars }, () => []);
  const arcsLeavingLeft: number[][] = Array.from({ length: numVars }, () => []);

  const pushArcPair = (a: CompiledBinaryArc, b: CompiledBinaryArc) => {
    const idxA = arcs.length;
    arcs.push(a);
    arcsTargetingRight[a.rightVar].push(idxA);
    arcsLeavingLeft[a.leftVar].push(idxA);

    const idxB = arcs.length;
    arcs.push(b);
    arcsTargetingRight[b.rightVar].push(idxB);
    arcsLeavingLeft[b.leftVar].push(idxB);
  };

  for (const c of problem.constraints) {
    if (c.kind === 'not_equal' || c.kind === 'equal') {
      const li = varToIdx.get(c.left);
      const ri = varToIdx.get(c.right);
      if (li === undefined || ri === undefined || li === ri) continue;
      const [a, b] = makeBinaryArcs(
        li,
        ri,
        vars[li].domain,
        vars[ri].domain,
        wordsPerVar,
        c.kind === 'not_equal' ? (x, y) => x !== y : (x, y) => x === y,
      );
      pushArcPair(a, b);
    } else if (
      c.kind === 'left_of' ||
      c.kind === 'right_of' ||
      c.kind === 'adjacent' ||
      c.kind === 'order_lt' ||
      c.kind === 'order_gt' ||
      c.kind === 'distance'
    ) {
      const li = varToIdx.get(c.left);
      const ri = varToIdx.get(c.right);
      if (li === undefined || ri === undefined || li === ri) continue;
      const dist = c.kind === 'distance' ? Math.max(0, Math.trunc(c.distance)) : 0;
      const [a, b] = makeBinaryArcs(
        li,
        ri,
        vars[li].domain,
        vars[ri].domain,
        wordsPerVar,
        (lv, rv, lIdx, rIdx) => {
          const pl = domainOrdinal(lv, lIdx);
          const pr = domainOrdinal(rv, rIdx);
          if (c.kind === 'left_of') return pl === pr - 1;
          if (c.kind === 'right_of') return pl === pr + 1;
          if (c.kind === 'adjacent') return Math.abs(pl - pr) === 1;
          if (c.kind === 'order_lt') return pl < pr;
          if (c.kind === 'order_gt') return pl > pr;
          return Math.abs(pl - pr) === dist;
        },
      );
      pushArcPair(a, b);
    } else if (c.kind === 'allowed_pairs' || c.kind === 'forbidden_pairs') {
      const li = varToIdx.get(c.left);
      const ri = varToIdx.get(c.right);
      if (li === undefined || ri === undefined) continue;
      const pairSet = new Set(c.pairs.map(([x, y]) => `${x}\u0000${y}`));
      const [a, b] = makeBinaryArcs(
        li,
        ri,
        vars[li].domain,
        vars[ri].domain,
        wordsPerVar,
        c.kind === 'allowed_pairs'
          ? (x, y) => pairSet.has(`${x}\u0000${y}`)
          : (x, y) => !pairSet.has(`${x}\u0000${y}`),
      );
      pushArcPair(a, b);
    } else if (c.kind === 'all_different') {
      const idxs = c.variables.map((id) => varToIdx.get(id)).filter((i): i is number => i !== undefined);
      for (let i = 0; i < idxs.length; i += 1) {
        for (let j = i + 1; j < idxs.length; j += 1) {
          const li = idxs[i];
          const ri = idxs[j];
          if (li === ri) continue;
          const [a, b] = makeBinaryArcs(
            li,
            ri,
            vars[li].domain,
            vars[ri].domain,
            wordsPerVar,
            (x, y) => x !== y,
          );
          pushArcPair(a, b);
        }
      }
    }
  }

  // Undo trail for zero-alloc backtracking
  let trailCap = Math.max(256, numVars * wordsPerVar * 4);
  let trailWordIdx = new Int32Array(trailCap);
  let trailPrevBits = new Uint32Array(trailCap);
  let trailLen = 0;

  const setDomainWord = (wordIndex: number, nextBits: number): void => {
    if (domains[wordIndex] === nextBits) return;
    if (trailLen >= trailCap) {
      const nextCap = trailCap * 2;
      const wi = new Int32Array(nextCap);
      wi.set(trailWordIdx);
      const pb = new Uint32Array(nextCap);
      pb.set(trailPrevBits);
      trailWordIdx = wi;
      trailPrevBits = pb;
      trailCap = nextCap;
    }
    trailWordIdx[trailLen] = wordIndex;
    trailPrevBits[trailLen] = domains[wordIndex];
    trailLen += 1;
    domains[wordIndex] = nextBits;
  };

  const rollbackTrail = (mark: number): void => {
    while (trailLen > mark) {
      trailLen -= 1;
      domains[trailWordIdx[trailLen]] = trailPrevBits[trailLen];
    }
  };

  const domainSize = (v: number): number => {
    const base = v * wordsPerVar;
    let total = 0;
    for (let w = 0; w < wordsPerVar; w += 1) {
      total += popcount32(domains[base + w]);
    }
    return total;
  };

  // Ring-buffer AC-3 work queue over arc indices
  const queueCap = Math.max(64, arcs.length * 2 + 8);
  const queue = new Int32Array(queueCap);
  const inQueue = new Uint8Array(Math.max(1, arcs.length));
  let qHead = 0;
  let qTail = 0;
  let qSize = 0;

  const enqueueArc = (arcIdx: number): void => {
    if (inQueue[arcIdx]) return;
    inQueue[arcIdx] = 1;
    queue[qTail] = arcIdx;
    qTail = (qTail + 1) % queueCap;
    qSize += 1;
  };

  const dequeueArc = (): number => {
    const arcIdx = queue[qHead];
    qHead = (qHead + 1) % queueCap;
    qSize -= 1;
    inQueue[arcIdx] = 0;
    return arcIdx;
  };

  const clearQueue = (): void => {
    while (qSize > 0) dequeueArc();
  };

  let arcChecks = 0;
  let backtracks = 0;
  let rngCounter = 0;
  const conflictVars = new Set<string>();

  const runAc3 = (seedVar: number | null): 'ok' | 'wipeout' | 'budget' => {
    clearQueue();
    if (seedVar === null) {
      for (let i = 0; i < arcs.length; i += 1) enqueueArc(i);
    } else {
      for (const ai of arcsTargetingRight[seedVar]) enqueueArc(ai);
    }

    while (qSize > 0) {
      if (arcChecks >= maxArcChecks) return 'budget';
      const arcIdx = dequeueArc();
      arcChecks += 1;
      const arc = arcs[arcIdx];
      const leftBase = arc.leftVar * wordsPerVar;
      const rightBase = arc.rightVar * wordsPerVar;
      const leftLen = vars[arc.leftVar].domain.length;

      let revised = false;
      for (let w = 0; w < wordsPerVar; w += 1) {
        const word = domains[leftBase + w];
        if (word === 0) continue;
        let updatedWord = word;
        for (let b = 0; b < 32; b += 1) {
          const bit = 1 << b;
          if ((word & bit) === 0) continue;
          const li = (w << 5) + b;
          if (li >= leftLen) break;
          const compatBase = li * wordsPerVar;
          let supported = false;
          for (let rw = 0; rw < wordsPerVar; rw += 1) {
            if ((domains[rightBase + rw] & arc.compatWords[compatBase + rw]) !== 0) {
              supported = true;
              break;
            }
          }
          if (!supported) {
            updatedWord &= ~bit;
            revised = true;
          }
        }
        if (updatedWord !== word) {
          setDomainWord(leftBase + w, updatedWord);
        }
      }

      if (revised) {
        if (domainSize(arc.leftVar) === 0) {
          conflictVars.add(vars[arc.leftVar].id);
          return 'wipeout';
        }
        for (const nextArc of arcsTargetingRight[arc.leftVar]) {
          if (arcs[nextArc].leftVar !== arc.rightVar) {
            enqueueArc(nextArc);
          }
        }
      }
    }
    return 'ok';
  };

  for (let v = 0; v < numVars; v += 1) {
    if (domainSize(v) === 0) {
      conflictVars.add(vars[v].id);
    }
  }

  const buildDomainsMap = (): Record<string, string[]> => {
    const out: Record<string, string[]> = Object.create(null);
    for (let v = 0; v < numVars; v += 1) {
      const list: string[] = [];
      const base = v * wordsPerVar;
      const dom = vars[v].domain;
      for (let i = 0; i < dom.length; i += 1) {
        if ((domains[base + (i >>> 5)] & (1 << (i & 31))) !== 0) {
          list.push(dom[i]);
        }
      }
      out[vars[v].id] = list;
    }
    return out;
  };

  const buildAssignmentMap = (): Record<string, string> => {
    const out: Record<string, string> = Object.create(null);
    for (let v = 0; v < numVars; v += 1) {
      const base = v * wordsPerVar;
      const dom = vars[v].domain;
      let count = 0;
      let chosen = -1;
      for (let i = 0; i < dom.length; i += 1) {
        if ((domains[base + (i >>> 5)] & (1 << (i & 31))) !== 0) {
          count += 1;
          chosen = i;
        }
      }
      if (count === 1 && chosen >= 0) {
        out[vars[v].id] = dom[chosen];
      }
    }
    return out;
  };

  if (conflictVars.size > 0) {
    return {
      kind: 'unsatisfiable',
      domains: buildDomainsMap(),
      assignment: Object.create(null),
      solutions: [],
      conflictVars: Array.from(conflictVars).sort(),
      backtracks,
      arcChecks,
      stoppedAtLimit: false,
    };
  }

  const initAc = runAc3(null);
  if (initAc === 'wipeout') {
    return {
      kind: 'unsatisfiable',
      domains: buildDomainsMap(),
      assignment: Object.create(null),
      solutions: [],
      conflictVars: Array.from(conflictVars).sort(),
      backtracks,
      arcChecks,
      stoppedAtLimit: false,
    };
  }
  if (initAc === 'budget') {
    return {
      kind: 'budget_exceeded',
      domains: buildDomainsMap(),
      assignment: buildAssignmentMap(),
      solutions: [],
      conflictVars: Array.from(conflictVars).sort(),
      backtracks,
      arcChecks,
      stoppedAtLimit: false,
    };
  }

  if (mode === 'propagate_only') {
    return {
      kind: 'propagate_done',
      domains: buildDomainsMap(),
      assignment: buildAssignmentMap(),
      solutions: [],
      conflictVars: [],
      backtracks,
      arcChecks,
      stoppedAtLimit: false,
    };
  }

  const pickNextVar = (): number => {
    let bestSize = Infinity;
    const tied: number[] = [];
    for (let v = 0; v < numVars; v += 1) {
      const sz = domainSize(v);
      if (sz <= 1) continue;
      if (sz < bestSize) {
        bestSize = sz;
        tied.length = 0;
        tied.push(v);
      } else if (sz === bestSize) {
        tied.push(v);
      }
    }
    if (tied.length === 0) return -1;
    if (tied.length === 1 || mode === 'solve_one') return tied[0];
    const z = splitMix64Draw(seed, rngCounter);
    rngCounter += 1;
    return tied[Number(z % BigInt(tied.length))];
  };

  const orderedCandidates = (v: number): number[] => {
    const base = v * wordsPerVar;
    const dom = vars[v].domain;
    const indices: number[] = [];
    for (let i = 0; i < dom.length; i += 1) {
      if ((domains[base + (i >>> 5)] & (1 << (i & 31))) !== 0) {
        indices.push(i);
      }
    }
    if (mode === 'solve_one' || indices.length <= 1) return indices;

    const weights = vars[v].weightsMilli;
    const scored = indices.map((idx) => {
      const z = splitMix64Draw(seed, rngCounter);
      rngCounter += 1;
      const noise = Number(z & 0x3ffn);
      const w = weights ? weights[idx] ?? 1000 : 1000;
      return { idx, key: w * 1024 + noise };
    });
    scored.sort((a, b) => b.key - a.key || a.idx - b.idx);
    return scored.map((s) => s.idx);
  };

  const solutions: Array<Record<string, string>> = [];
  let budgetExceeded = false;
  let stoppedAtLimit = false;

  const search = (): boolean => {
    const v = pickNextVar();
    if (v === -1) {
      solutions.push(buildAssignmentMap());
      if (solutions.length >= collectLimit) {
        stoppedAtLimit = true;
        return true;
      }
      return false;
    }
    const base = v * wordsPerVar;
    const candidates = orderedCandidates(v);

    for (const valIdx of candidates) {
      if (backtracks >= maxBacktracks || arcChecks >= maxArcChecks) {
        budgetExceeded = true;
        return false;
      }
      const mark = trailLen;
      const targetWord = valIdx >>> 5;
      const targetBit = 1 << (valIdx & 31);
      for (let w = 0; w < wordsPerVar; w += 1) {
        setDomainWord(base + w, w === targetWord ? targetBit : 0);
      }

      const prop = runAc3(v);
      if (prop === 'budget') {
        rollbackTrail(mark);
        budgetExceeded = true;
        return false;
      }
      if (prop === 'ok' && search()) {
        if (collectLimit === 1) {
          return true;
        }
        rollbackTrail(mark);
        return true;
      }

      rollbackTrail(mark);
      if (budgetExceeded) return false;
      backtracks += 1;
    }

    if (solutions.length === 0) {
      conflictVars.add(vars[v].id);
    }
    return false;
  };

  const finished = search();
  if (finished && solutions.length > 0 && collectLimit === 1) {
    return {
      kind: 'solved',
      domains: buildDomainsMap(),
      assignment: buildAssignmentMap(),
      solutions,
      conflictVars: [],
      backtracks,
      arcChecks,
      stoppedAtLimit,
    };
  }

  return {
    kind: solutions.length > 0 ? 'exhausted' : budgetExceeded ? 'budget_exceeded' : 'unsatisfiable',
    domains: buildDomainsMap(),
    assignment: solutions[0] ?? buildAssignmentMap(),
    solutions,
    conflictVars: solutions.length > 0 ? [] : Array.from(conflictVars).sort(),
    backtracks,
    arcChecks,
    stoppedAtLimit,
  };
}

export function collapseSuperpositions(
  problem: CspProblem,
  options: CspSolveOptions = {},
): CspSolveResult {
  const res = executeCspSearch(problem, { ...options, collectLimit: 1 });
  const status: CspSolveResult['status'] =
    res.kind === 'propagate_done'
      ? 'consistent'
      : res.kind === 'solved' || res.kind === 'exhausted'
        ? 'solved'
        : res.kind;
  return {
    status,
    domains: res.domains,
    assignment: res.assignment,
    conflictVars: res.conflictVars,
    backtracks: res.backtracks,
    arcChecks: res.arcChecks,
  };
}

/**
 * Counts distinct CSP solutions up to `limit` (default 2) using Bitset AC-3 + backtracking,
 * proving whether a constraint system has a unique solution, multiple ambiguous solutions, or is unsatisfiable.
 */
export function countCspSolutionsUpTo(
  problem: CspProblem,
  limit = 2,
  options: CspSolveOptions = {},
): CspSolutionCountResult {
  const effectiveLimit = Math.min(8, Math.max(2, Math.trunc(limit)));
  const res = executeCspSearch(problem, {
    ...options,
    mode: options.mode === 'propagate_only' ? 'solve_one' : options.mode ?? 'solve_one',
    collectLimit: effectiveLimit,
    maxBacktracks: options.maxBacktracks ?? 2048,
    maxArcChecks: options.maxArcChecks ?? 65536,
  });

  if (res.solutions.length >= 2) {
    return {
      status: 'multiple',
      count: res.solutions.length,
      solutions: res.solutions,
      conflictVars: [],
      backtracks: res.backtracks,
      arcChecks: res.arcChecks,
    };
  }
  if (res.solutions.length === 1) {
    return {
      status: res.kind === 'budget_exceeded' ? 'budget_exceeded' : 'unique',
      count: 1,
      solutions: res.solutions,
      conflictVars: [],
      backtracks: res.backtracks,
      arcChecks: res.arcChecks,
    };
  }
  return {
    status: res.kind === 'budget_exceeded' ? 'budget_exceeded' : 'unsatisfiable',
    count: 0,
    solutions: [],
    conflictVars: res.conflictVars,
    backtracks: res.backtracks,
    arcChecks: res.arcChecks,
  };
}

/**
 * Enumerates up to `limit` satisfying assignments for a CSP problem using AC-3 + MRV backtracking.
 * Used by Build 4's blind Clue Picker to score entity-link partitions over currently surviving solutions.
 */
export function enumerateCspSolutionsUpTo(
  problem: CspProblem,
  limit = 128,
  options: CspSolveOptions = {},
): ReadonlyArray<Record<string, string>> {
  const effectiveLimit = Math.min(512, Math.max(1, Math.trunc(limit)));
  const res = executeCspSearch(problem, {
    ...options,
    mode: 'solve_one',
    collectLimit: effectiveLimit,
    maxBacktracks: options.maxBacktracks ?? 4096,
    maxArcChecks: options.maxArcChecks ?? 131072,
  });
  return res.solutions;
}
