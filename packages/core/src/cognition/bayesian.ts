// @target: /packages/core/src/cognition/bayesian.ts [new file] | @lang: typescript | @theory: Probabilistic Graphical Models & Information Theory
// @intent: Provide deterministic fixed-point Bayesian Belief Networks (Variable Elimination + damped Loopy BP fallback) and Value-of-Information [TBD] ranking.

import { FIXED_SCALE, isTbdSentinel } from '../kernel/fixedMath';
import { isTbdMarker } from './arena';

export interface BayesNodeDef {
  readonly id: string;
  readonly states: readonly string[];
  readonly parents: readonly string[];
  readonly cptMilli: readonly number[];
}

export interface CompiledBayesNet {
  readonly nodeCount: number;
  readonly nodeIds: string[];
  readonly nodeToIndex: Map<string, number>;
  readonly statesByNode: string[][];
  readonly stateCounts: Uint8Array;
  readonly parentOffsets: Int32Array;
  readonly parentIds: Uint16Array;
  readonly childOffsets: Int32Array;
  readonly childIds: Uint16Array;
  readonly cptOffsets: Int32Array;
  readonly cptMilli: Int32Array;
  readonly topoOrder: Uint16Array;
}

export interface BayesInferenceResult {
  method: 'exact_ve' | 'loopy_bp';
  posteriors: Record<string, Record<string, number>>;
  entropyMilli: Record<string, number>;
  budgetCapped: boolean;
  inconsistentEvidence: boolean;
}

export interface BayesVoiCandidate {
  nodeId: string;
  infoGainMilli: number;
  priorEntropyMilli: number;
  expectedPosteriorEntropyMilli: number;
}

const PROB_SCALE = 100_000;

/** Static 1001-entry table of round(-p * log2(p) * 1000) for p = i / 1000. */
const ENTROPY_TERM_MILLI: Int32Array = (() => {
  const table = new Int32Array(1001);
  for (let i = 1; i < 1000; i += 1) {
    const p = i / 1000;
    table[i] = Math.round(-p * Math.log2(p) * 1000);
  }
  return table;
})();

export function computeEntropyMilliFromDistribution(probsMilli: readonly number[] | Int32Array): number {
  let h = 0;
  for (let i = 0; i < probsMilli.length; i += 1) {
    const p = Math.max(0, Math.min(1000, Math.trunc(probsMilli[i])));
    h += ENTROPY_TERM_MILLI[p];
  }
  return h;
}

function normalizeToMilli(weights: readonly number[] | Float64Array | Int32Array): Int32Array {
  const n = weights.length;
  const out = new Int32Array(n);
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    if (weights[i] > 0) total += weights[i];
  }
  if (total <= 0) {
    if (n > 0) {
      const base = Math.floor(FIXED_SCALE / n);
      out.fill(base);
      out[0] += FIXED_SCALE - base * n;
    }
    return out;
  }

  let assigned = 0;
  const remainders: Array<{ idx: number; rem: number }> = [];
  for (let i = 0; i < n; i += 1) {
    const raw = Math.max(0, weights[i]);
    const exact = (raw * FIXED_SCALE) / total;
    const floored = Math.floor(exact);
    out[i] = floored;
    assigned += floored;
    remainders.push({ idx: i, rem: exact - floored });
  }
  remainders.sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  let left = FIXED_SCALE - assigned;
  let rIdx = 0;
  while (left > 0 && remainders.length > 0) {
    out[remainders[rIdx % remainders.length].idx] += 1;
    left -= 1;
    rIdx += 1;
  }
  return out;
}

export function compileBayesianNetwork(defs: readonly BayesNodeDef[]): CompiledBayesNet {
  const nodeCount = defs.length;
  const nodeIds = defs.map((d) => d.id);
  const nodeToIndex = new Map<string, number>();
  for (let i = 0; i < nodeCount; i += 1) {
    if (nodeToIndex.has(defs[i].id)) {
      throw new Error(`Duplicate Bayesian node "${defs[i].id}".`);
    }
    nodeToIndex.set(defs[i].id, i);
  }

  const statesByNode = defs.map((d) => [...d.states]);
  const stateCounts = new Uint8Array(nodeCount);
  const parentOffsets = new Int32Array(nodeCount + 1);
  const totalParents = defs.reduce((acc, d) => acc + d.parents.length, 0);
  const parentIds = new Uint16Array(totalParents);

  const childrenLists: number[][] = Array.from({ length: nodeCount }, () => []);
  const inDegree = new Int32Array(nodeCount);

  let pCursor = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    const def = defs[i];
    if (def.states.length < 2 || def.states.length > 32) {
      throw new Error(`Bayesian node "${def.id}" must define 2..32 states.`);
    }
    stateCounts[i] = def.states.length;
    parentOffsets[i] = pCursor;
    for (const pId of def.parents) {
      const pIdx = nodeToIndex.get(pId);
      if (pIdx === undefined) {
        throw new Error(`Bayesian node "${def.id}" references unknown parent "${pId}".`);
      }
      parentIds[pCursor] = pIdx;
      pCursor += 1;
      childrenLists[pIdx].push(i);
      inDegree[i] += 1;
    }
  }
  parentOffsets[nodeCount] = pCursor;

  const childOffsets = new Int32Array(nodeCount + 1);
  const childIds = new Uint16Array(totalParents);
  let cCursor = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    childOffsets[i] = cCursor;
    for (const ch of childrenLists[i]) {
      childIds[cCursor] = ch;
      cCursor += 1;
    }
  }
  childOffsets[nodeCount] = cCursor;

  // Kahn topological sort
  const queue: number[] = [];
  for (let i = 0; i < nodeCount; i += 1) {
    if (inDegree[i] === 0) queue.push(i);
  }
  queue.sort((a, b) => a - b);
  const topoOrder = new Uint16Array(nodeCount);
  let topoCount = 0;
  while (queue.length > 0) {
    const u = queue.shift()!;
    topoOrder[topoCount] = u;
    topoCount += 1;
    for (let e = childOffsets[u]; e < childOffsets[u + 1]; e += 1) {
      const v = childIds[e];
      inDegree[v] -= 1;
      if (inDegree[v] === 0) {
        queue.push(v);
        queue.sort((a, b) => a - b);
      }
    }
  }
  if (topoCount !== nodeCount) {
    throw new Error('Bayesian network contains a cycle.');
  }

  // Validate and pack CPTs
  const cptOffsets = new Int32Array(nodeCount + 1);
  let totalCptEntries = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    let rows = 1;
    for (let p = parentOffsets[i]; p < parentOffsets[i + 1]; p += 1) {
      rows *= stateCounts[parentIds[p]];
    }
    const expected = rows * stateCounts[i];
    if (defs[i].cptMilli.length !== expected) {
      throw new Error(
        `Bayesian node "${defs[i].id}" expected ${expected} CPT entries, got ${defs[i].cptMilli.length}.`,
      );
    }
    cptOffsets[i] = totalCptEntries;
    totalCptEntries += expected;
  }
  cptOffsets[nodeCount] = totalCptEntries;

  const cptMilli = new Int32Array(totalCptEntries);
  for (let i = 0; i < nodeCount; i += 1) {
    const k = stateCounts[i];
    const start = cptOffsets[i];
    const len = cptOffsets[i + 1] - start;
    const raw = defs[i].cptMilli;
    for (let r = 0; r < len; r += k) {
      const slice = raw.slice(r, r + k);
      const norm = normalizeToMilli(slice);
      for (let s = 0; s < k; s += 1) {
        cptMilli[start + r + s] = norm[s];
      }
    }
  }

  return {
    nodeCount,
    nodeIds,
    nodeToIndex,
    statesByNode,
    stateCounts,
    parentOffsets,
    parentIds,
    childOffsets,
    childIds,
    cptOffsets,
    cptMilli,
    topoOrder,
  };
}

interface Factor {
  vars: number[];
  strides: number[];
  values: Int32Array;
}

function buildFactorStrides(vars: readonly number[], stateCounts: Uint8Array): { strides: number[]; size: number } {
  const strides = new Array<number>(vars.length);
  let stride = 1;
  for (let i = vars.length - 1; i >= 0; i -= 1) {
    strides[i] = stride;
    stride *= stateCounts[vars[i]];
  }
  return { strides, size: stride };
}

function scaleFactorValues(raw: Float64Array): { values: Int32Array; zeroSum: boolean } {
  const out = new Int32Array(raw.length);
  let sum = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] > 0) sum += raw[i];
  }
  if (sum <= 0) {
    return { values: out, zeroSum: true };
  }
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw[i] > 0 ? Math.max(0, Math.round((raw[i] * PROB_SCALE) / sum)) : 0;
  }
  return { values: out, zeroSum: false };
}

function restrictCptFactor(
  net: CompiledBayesNet,
  nodeIdx: number,
  evidenceState: Int32Array,
): Factor {
  const pStart = net.parentOffsets[nodeIdx];
  const pEnd = net.parentOffsets[nodeIdx + 1];
  const allVars: number[] = [];
  for (let p = pStart; p < pEnd; p += 1) {
    allVars.push(net.parentIds[p]);
  }
  allVars.push(nodeIdx);

  const freeVars = allVars.filter((v) => evidenceState[v] < 0);
  const { strides: fullStrides, size: fullSize } = buildFactorStrides(allVars, net.stateCounts);
  const { strides: freeStrides, size: freeSize } = buildFactorStrides(freeVars, net.stateCounts);
  const values = new Int32Array(freeSize);
  const cptBase = net.cptOffsets[nodeIdx];

  const coords = new Int32Array(allVars.length);
  for (let fullIdx = 0; fullIdx < fullSize; fullIdx += 1) {
    let rem = fullIdx;
    let matchesEvidence = true;
    for (let k = 0; k < allVars.length; k += 1) {
      const st = Math.floor(rem / fullStrides[k]);
      rem -= st * fullStrides[k];
      coords[k] = st;
      const ev = evidenceState[allVars[k]];
      if (ev >= 0 && ev !== st) {
        matchesEvidence = false;
        break;
      }
    }
    if (!matchesEvidence) continue;
    let freeIdx = 0;
    let fi = 0;
    for (let k = 0; k < allVars.length; k += 1) {
      if (evidenceState[allVars[k]] < 0) {
        freeIdx += coords[k] * freeStrides[fi];
        fi += 1;
      }
    }
    values[freeIdx] = net.cptMilli[cptBase + fullIdx];
  }

  return { vars: freeVars, strides: freeStrides, values };
}

function multiplyFactors(
  a: Factor,
  b: Factor,
  stateCounts: Uint8Array,
  maxFactorSize: number,
): { ok: true; factor: Factor } | { ok: false } {
  const unionVars = [...a.vars];
  const bPosInUnion: number[] = [];
  for (const v of b.vars) {
    let idx = unionVars.indexOf(v);
    if (idx === -1) {
      idx = unionVars.length;
      unionVars.push(v);
    }
    bPosInUnion.push(idx);
  }
  unionVars.sort((x, y) => x - y);

  let size = 1;
  for (const v of unionVars) {
    size *= stateCounts[v];
    if (size > maxFactorSize) return { ok: false };
  }

  const { strides } = buildFactorStrides(unionVars, stateCounts);
  const aMap = a.vars.map((v) => unionVars.indexOf(v));
  const bMap = b.vars.map((v) => unionVars.indexOf(v));
  const raw = new Float64Array(size);
  const coords = new Int32Array(unionVars.length);

  for (let idx = 0; idx < size; idx += 1) {
    let rem = idx;
    for (let k = 0; k < unionVars.length; k += 1) {
      const c = Math.floor(rem / strides[k]);
      rem -= c * strides[k];
      coords[k] = c;
    }
    let aIdx = 0;
    for (let k = 0; k < a.vars.length; k += 1) {
      aIdx += coords[aMap[k]] * a.strides[k];
    }
    let bIdx = 0;
    for (let k = 0; k < b.vars.length; k += 1) {
      bIdx += coords[bMap[k]] * b.strides[k];
    }
    raw[idx] = a.values[aIdx] * b.values[bIdx];
  }

  const scaled = scaleFactorValues(raw);
  return { ok: true, factor: { vars: unionVars, strides, values: scaled.values } };
}

function sumOutVar(factor: Factor, targetVar: number, stateCounts: Uint8Array): Factor {
  const pos = factor.vars.indexOf(targetVar);
  if (pos === -1) return factor;
  const nextVars = factor.vars.filter((v) => v !== targetVar);
  const { strides, size } = buildFactorStrides(nextVars, stateCounts);
  const raw = new Float64Array(size);

  const coords = new Int32Array(factor.vars.length);
  for (let fullIdx = 0; fullIdx < factor.values.length; fullIdx += 1) {
    let rem = fullIdx;
    for (let k = 0; k < factor.vars.length; k += 1) {
      const c = Math.floor(rem / factor.strides[k]);
      rem -= c * factor.strides[k];
      coords[k] = c;
    }
    let outIdx = 0;
    let ni = 0;
    for (let k = 0; k < factor.vars.length; k += 1) {
      if (k === pos) continue;
      outIdx += coords[k] * strides[ni];
      ni += 1;
    }
    raw[outIdx] += factor.values[fullIdx];
  }

  const scaled = scaleFactorValues(raw);
  return { vars: nextVars, strides, values: scaled.values };
}

function resolveEvidenceArray(
  net: CompiledBayesNet,
  evidence: Record<string, string | number>,
): Int32Array {
  const ev = new Int32Array(net.nodeCount).fill(-1);
  for (const nodeId of Object.keys(evidence)) {
    const raw = evidence[nodeId];
    if (raw === undefined || raw === null || isTbdMarker(raw)) continue;
    if (typeof raw === 'number' && isTbdSentinel(raw)) continue;
    const idx = net.nodeToIndex.get(nodeId);
    if (idx === undefined) continue;
    if (typeof raw === 'number') {
      const stIdx = Math.trunc(raw);
      if (stIdx >= 0 && stIdx < net.stateCounts[idx]) ev[idx] = stIdx;
    } else {
      const stIdx = net.statesByNode[idx].indexOf(String(raw));
      if (stIdx >= 0) ev[idx] = stIdx;
    }
  }
  return ev;
}

function runLoopyBp(
  net: CompiledBayesNet,
  evidenceState: Int32Array,
  maxBpIterations: number,
): { distributions: Int32Array[]; inconsistent: boolean } {
  const n = net.nodeCount;
  const maxIter = Math.min(24, Math.max(1, Math.trunc(maxBpIterations)));
  const beliefs = Array.from({ length: n }, (_, i) => {
    const k = net.stateCounts[i];
    const arr = new Int32Array(k);
    if (evidenceState[i] >= 0) {
      arr[evidenceState[i]] = FIXED_SCALE;
    } else {
      const base = Math.floor(FIXED_SCALE / k);
      arr.fill(base);
      arr[0] += FIXED_SCALE - base * k;
    }
    return arr;
  });

  // Damped factor-message updates using current node beliefs in topological + reverse sweeps
  const tmpRaw = Array.from({ length: n }, (_, i) => new Float64Array(net.stateCounts[i]));

  for (let it = 0; it < maxIter; it += 1) {
    let maxChange = 0;
    for (let pass = 0; pass < 2; pass += 1) {
      for (let t = 0; t < n; t += 1) {
        const i = pass === 0 ? net.topoOrder[t] : net.topoOrder[n - 1 - t];
        if (evidenceState[i] >= 0) continue;

        const k = net.stateCounts[i];
        const scores = tmpRaw[i];
        scores.fill(0);

        // Prior/CPT expectation given parents
        const pStart = net.parentOffsets[i];
        const pEnd = net.parentOffsets[i + 1];
        const numParents = pEnd - pStart;
        const cptBase = net.cptOffsets[i];
        let parentRows = 1;
        for (let p = pStart; p < pEnd; p += 1) parentRows *= net.stateCounts[net.parentIds[p]];

        for (let row = 0; row < parentRows; row += 1) {
          let rowWeight = 1;
          let rem = row;
          for (let p = numParents - 1; p >= 0; p -= 1) {
            const pNode = net.parentIds[pStart + p];
            const pK = net.stateCounts[pNode];
            const st = rem % pK;
            rem = Math.floor(rem / pK);
            rowWeight *= beliefs[pNode][st] / FIXED_SCALE;
          }
          for (let s = 0; s < k; s += 1) {
            scores[s] += rowWeight * net.cptMilli[cptBase + row * k + s];
          }
        }

        // Likelihood from children
        for (let c = net.childOffsets[i]; c < net.childOffsets[i + 1]; c += 1) {
          const ch = net.childIds[c];
          const chK = net.stateCounts[ch];
          const chPStart = net.parentOffsets[ch];
          const chPEnd = net.parentOffsets[ch + 1];
          const chNumP = chPEnd - chPStart;
          const chCptBase = net.cptOffsets[ch];
          let chRows = 1;
          let myPos = -1;
          for (let p = chPStart; p < chPEnd; p += 1) {
            const pn = net.parentIds[p];
            if (pn === i) myPos = p - chPStart;
            chRows *= net.stateCounts[pn];
          }
          if (myPos < 0) continue;

          const chLike = new Float64Array(k);
          for (let row = 0; row < chRows; row += 1) {
            let rem = row;
            let otherWeight = 1;
            let myState = 0;
            for (let p = chNumP - 1; p >= 0; p -= 1) {
              const pn = net.parentIds[chPStart + p];
              const pK = net.stateCounts[pn];
              const st = rem % pK;
              rem = Math.floor(rem / pK);
              if (p === myPos) myState = st;
              else otherWeight *= beliefs[pn][st] / FIXED_SCALE;
            }
            let sumChild = 0;
            for (let cs = 0; cs < chK; cs += 1) {
              sumChild += (beliefs[ch][cs] / FIXED_SCALE) * net.cptMilli[chCptBase + row * chK + cs];
            }
            chLike[myState] += otherWeight * sumChild;
          }
          for (let s = 0; s < k; s += 1) {
            scores[s] *= Math.max(0.001, chLike[s]);
          }
        }

        const nextDist = normalizeToMilli(scores);
        for (let s = 0; s < k; s += 1) {
          const damped = Math.floor((beliefs[i][s] + nextDist[s]) / 2);
          const diff = Math.abs(damped - beliefs[i][s]);
          if (diff > maxChange) maxChange = diff;
          beliefs[i][s] = damped;
        }
        const reNorm = normalizeToMilli(beliefs[i]);
        beliefs[i].set(reNorm);
      }
    }
    if (maxChange <= 1) break;
  }

  return { distributions: beliefs, inconsistent: false };
}

export function inferPosteriors(
  net: CompiledBayesNet,
  evidence: Record<string, string | number> = {},
  options: { maxFactorSize?: number; maxBpIterations?: number; method?: 'auto' | 'loopy_bp' } = {},
): BayesInferenceResult {
  const maxFactorSize = Math.max(2, Math.min(16384, Math.trunc(options.maxFactorSize ?? 4096)));
  const maxBpIterations = Math.min(24, Math.max(1, Math.trunc(options.maxBpIterations ?? 24)));
  const ev = resolveEvidenceArray(net, evidence);

  const posteriors: Record<string, Record<string, number>> = Object.create(null);
  const entropyMilli: Record<string, number> = Object.create(null);

  let usedLoopyBp = options.method === 'loopy_bp';
  let budgetCapped = false;
  let inconsistentEvidence = false;

  const baseFactors: Factor[] = [];
  for (let i = 0; i < net.nodeCount; i += 1) {
    const restricted = restrictCptFactor(net, i, ev);
    if (!usedLoopyBp && restricted.values.length > maxFactorSize) {
      usedLoopyBp = true;
      budgetCapped = true;
    }
    baseFactors.push(restricted);
  }

  for (let queryIdx = 0; queryIdx < net.nodeCount; queryIdx += 1) {
    const id = net.nodeIds[queryIdx];
    if (ev[queryIdx] >= 0) {
      const dist = new Int32Array(net.stateCounts[queryIdx]);
      dist[ev[queryIdx]] = FIXED_SCALE;
      const stateMap: Record<string, number> = Object.create(null);
      for (let s = 0; s < dist.length; s += 1) stateMap[net.statesByNode[queryIdx][s]] = dist[s];
      posteriors[id] = stateMap;
      entropyMilli[id] = 0;
      continue;
    }

    let factors: Factor[] = baseFactors.map((f) => ({
      vars: [...f.vars],
      strides: [...f.strides],
      values: new Int32Array(f.values),
    }));

    let veOk = !usedLoopyBp;
    if (veOk) {
      for (let t = net.nodeCount - 1; t >= 0; t -= 1) {
        const elimVar = net.topoOrder[t];
        if (elimVar === queryIdx || ev[elimVar] >= 0) continue;

        const containing: Factor[] = [];
        const remaining: Factor[] = [];
        for (const f of factors) {
          if (f.vars.includes(elimVar)) containing.push(f);
          else remaining.push(f);
        }
        if (containing.length === 0) continue;

        let prod = containing[0];
        for (let k = 1; k < containing.length; k += 1) {
          const mulRes = multiplyFactors(prod, containing[k], net.stateCounts, maxFactorSize);
          if (!mulRes.ok) {
            veOk = false;
            budgetCapped = true;
            break;
          }
          prod = mulRes.factor;
        }
        if (!veOk) break;
        const summed = sumOutVar(prod, elimVar, net.stateCounts);
        if (summed.vars.length > 0) {
          remaining.push(summed);
        }
        factors = remaining;
      }
    }

    if (!veOk) {
      usedLoopyBp = true;
      break;
    }

    const finalFactors = factors.filter((f) => f.vars.includes(queryIdx));
    let combined: Factor = finalFactors[0];
    for (let k = 1; k < finalFactors.length; k += 1) {
      const mulRes = multiplyFactors(combined, finalFactors[k], net.stateCounts, maxFactorSize);
      if (!mulRes.ok) {
        usedLoopyBp = true;
        budgetCapped = true;
        break;
      }
      combined = mulRes.factor;
    }
    if (usedLoopyBp) break;

    if (!combined || combined.values.every((v) => v === 0)) {
      inconsistentEvidence = true;
      const uniform = normalizeToMilli(new Int32Array(net.stateCounts[queryIdx]).fill(1));
      const stateMap: Record<string, number> = Object.create(null);
      for (let s = 0; s < uniform.length; s += 1) stateMap[net.statesByNode[queryIdx][s]] = uniform[s];
      posteriors[id] = stateMap;
      entropyMilli[id] = computeEntropyMilliFromDistribution(uniform);
    } else {
      const norm = normalizeToMilli(combined.values);
      const stateMap: Record<string, number> = Object.create(null);
      for (let s = 0; s < norm.length; s += 1) stateMap[net.statesByNode[queryIdx][s]] = norm[s];
      posteriors[id] = stateMap;
      entropyMilli[id] = computeEntropyMilliFromDistribution(norm);
    }
  }

  if (usedLoopyBp) {
    const bp = runLoopyBp(net, ev, maxBpIterations);
    for (let i = 0; i < net.nodeCount; i += 1) {
      const id = net.nodeIds[i];
      const dist = bp.distributions[i];
      const stateMap: Record<string, number> = Object.create(null);
      for (let s = 0; s < dist.length; s += 1) stateMap[net.statesByNode[i][s]] = dist[s];
      posteriors[id] = stateMap;
      entropyMilli[id] = computeEntropyMilliFromDistribution(dist);
    }
  }

  return {
    method: usedLoopyBp ? 'loopy_bp' : 'exact_ve',
    posteriors,
    entropyMilli,
    budgetCapped,
    inconsistentEvidence,
  };
}

/**
 * Ranks candidate unobserved [TBD] variables by Expected Information Gain E[IG]
 * on `targetNodeId` given current `evidence`.
 */
export function computeValueOfInformation(
  net: CompiledBayesNet,
  targetNodeId: string,
  evidence: Record<string, string | number>,
  candidateIds?: readonly string[],
): BayesVoiCandidate[] {
  const targetIdx = net.nodeToIndex.get(targetNodeId);
  if (targetIdx === undefined) return [];

  const prior = inferPosteriors(net, evidence);
  const priorEntropyMilli = prior.entropyMilli[targetNodeId] ?? 0;

  const candidates = candidateIds ?? net.nodeIds.filter((id) => id !== targetNodeId);
  const out: BayesVoiCandidate[] = [];

  for (const candId of candidates) {
    if (candId === targetNodeId) continue;
    const candIdx = net.nodeToIndex.get(candId);
    if (candIdx === undefined) continue;
    const evVal = evidence[candId];
    if (evVal !== undefined && evVal !== null && !isTbdMarker(evVal)) continue;

    const candPosterior = prior.posteriors[candId];
    if (!candPosterior) continue;

    let expectedPosteriorEntropy = 0;
    for (const state of net.statesByNode[candIdx]) {
      const pState = candPosterior[state] ?? 0;
      if (pState <= 0) continue;
      const hypEvidence: Record<string, string | number> = { ...evidence, [candId]: state };
      const hyp = inferPosteriors(net, hypEvidence);
      const hypEntropy = hyp.entropyMilli[targetNodeId] ?? 0;
      expectedPosteriorEntropy += Math.floor((pState * hypEntropy) / FIXED_SCALE);
    }

    const infoGainMilli = Math.max(0, priorEntropyMilli - expectedPosteriorEntropy);
    out.push({
      nodeId: candId,
      infoGainMilli,
      priorEntropyMilli,
      expectedPosteriorEntropyMilli: expectedPosteriorEntropy,
    });
  }

  out.sort((a, b) => b.infoGainMilli - a.infoGainMilli || (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0));
  return out;
}

function buildIntervenedDefs(
  defs: readonly BayesNodeDef[],
  interventions: Record<string, string>,
): BayesNodeDef[] {
  return defs.map((def) => {
    if (!Object.prototype.hasOwnProperty.call(interventions, def.id)) {
      return {
        id: def.id,
        states: [...def.states],
        parents: [...def.parents],
        cptMilli: [...def.cptMilli],
      };
    }
    const targetState = interventions[def.id];
    const stIdx = def.states.indexOf(targetState);
    if (stIdx < 0) {
      throw new Error(
        `Invalid intervention state "${targetState}" for node "${def.id}" (valid: ${def.states.join(', ')}).`,
      );
    }
    const clampedCpt = new Array<number>(def.states.length).fill(0);
    clampedCpt[stIdx] = FIXED_SCALE;
    return {
      id: def.id,
      states: [...def.states],
      parents: [],
      cptMilli: clampedCpt,
    };
  });
}

/**
 * Graph Mutilation (Pearl do-calculus): removes incoming edges into every intervened node `X`
 * and clamps `P(X = x) = 1` without mutating caller definitions.
 */
export function interveneOnNetwork(
  defs: readonly BayesNodeDef[],
  interventions: Record<string, string>,
): CompiledBayesNet {
  return compileBayesianNetwork(buildIntervenedDefs(defs, interventions));
}

/**
 * Pearl Rung 2 Interventional Inference (`P(Y | do(X = x), E)`).
 */
export function interveneAndInfer(
  defs: readonly BayesNodeDef[],
  interventions: Record<string, string>,
  evidence: Record<string, string | number> = {},
  options: { maxFactorSize?: number; maxBpIterations?: number; method?: 'auto' | 'loopy_bp' } = {},
): BayesInferenceResult {
  const mutilated = interveneOnNetwork(defs, interventions);
  return inferPosteriors(mutilated, evidence, options);
}

/**
 * Pearl Rung 3 Counterfactual Inference (`P(Y_x | E_factual)`) via Abduction -> Action -> Prediction.
 */
export function evaluateCounterfactual(
  defs: readonly BayesNodeDef[],
  req: {
    factualEvidence: Record<string, string | number>;
    interventions: Record<string, string>;
    queryNodeId: string;
    exogenousNodeIds?: readonly string[];
  },
): {
  distribution: Record<string, number>;
  inconsistentFactual: boolean;
  exogenousCount: number;
  method: 'exact_joint_abduction' | 'marginal_abduction';
} {
  const origNet = compileBayesianNetwork(defs);
  const queryDef = defs.find((d) => d.id === req.queryNodeId);
  if (!queryDef) {
    throw new Error(`Counterfactual query references unknown node "${req.queryNodeId}".`);
  }

  const baseFactual = inferPosteriors(origNet, req.factualEvidence);
  const inconsistentFactual = baseFactual.inconsistentEvidence;
  const intervenedDefs = buildIntervenedDefs(defs, req.interventions);
  const mutilatedNet = compileBayesianNetwork(intervenedDefs);

  const exoIds = req.exogenousNodeIds
    ? defs.filter((d) => req.exogenousNodeIds!.includes(d.id)).map((d) => d.id)
    : defs
        .filter(
          (d) =>
            d.parents.length === 0 && !Object.prototype.hasOwnProperty.call(req.interventions, d.id),
        )
        .map((d) => d.id);

  let jointCount = 1;
  for (const id of exoIds) {
    const idx = origNet.nodeToIndex.get(id);
    if (idx === undefined) continue;
    jointCount *= origNet.stateCounts[idx];
    if (jointCount > 64) break;
  }

  const toStateMap = (norm: Int32Array): Record<string, number> => {
    const out: Record<string, number> = Object.create(null);
    for (let s = 0; s < queryDef.states.length; s += 1) {
      out[queryDef.states[s]] = norm[s];
    }
    return out;
  };

  if (exoIds.length > 0 && jointCount <= 64 && !inconsistentFactual) {
    const evEntries = Object.entries(req.factualEvidence).filter(([k, v]) => {
      if (v === undefined || v === null || isTbdMarker(v)) return false;
      return origNet.nodeToIndex.has(k);
    });
    const exoDefs = exoIds.map((id) => defs.find((d) => d.id === id)!).filter(Boolean);
    const accum = new Float64Array(queryDef.states.length);
    let totalJointWeight = 0;

    const currentU: Record<string, string> = Object.create(null);
    const enumerate = (depth: number, priorProd: number): void => {
      if (priorProd <= 0) return;
      if (depth >= exoDefs.length) {
        let lik = 1;
        const cond: Record<string, string> = { ...currentU };
        for (const [evKey, evRaw] of evEntries) {
          const evIdx = origNet.nodeToIndex.get(evKey)!;
          const evStr =
            typeof evRaw === 'number'
              ? origNet.statesByNode[evIdx][Math.trunc(evRaw)] ?? String(evRaw)
              : String(evRaw);
          if (Object.prototype.hasOwnProperty.call(cond, evKey)) {
            if (cond[evKey] !== evStr) {
              lik = 0;
              break;
            }
            continue;
          }
          const stepRes = inferPosteriors(origNet, cond);
          if (stepRes.inconsistentEvidence) {
            lik = 0;
            break;
          }
          const p = (stepRes.posteriors[evKey]?.[evStr] ?? 0) / FIXED_SCALE;
          lik *= p;
          if (lik <= 0) break;
          cond[evKey] = evStr;
        }
        const weight = priorProd * lik;
        if (weight <= 0) return;
        const cfRes = inferPosteriors(mutilatedNet, currentU);
        const cfDist = cfRes.posteriors[req.queryNodeId];
        if (!cfDist) return;
        totalJointWeight += weight;
        for (let s = 0; s < queryDef.states.length; s += 1) {
          const st = queryDef.states[s];
          accum[s] += weight * ((cfDist[st] ?? 0) / FIXED_SCALE);
        }
        return;
      }

      const rootDef = exoDefs[depth];
      const rootIdx = origNet.nodeToIndex.get(rootDef.id)!;
      const cptBase = origNet.cptOffsets[rootIdx];
      for (let s = 0; s < rootDef.states.length; s += 1) {
        const pU = origNet.cptMilli[cptBase + s] / FIXED_SCALE;
        if (pU <= 0) continue;
        currentU[rootDef.id] = rootDef.states[s];
        enumerate(depth + 1, priorProd * pU);
      }
      delete currentU[rootDef.id];
    };

    enumerate(0, 1);
    if (totalJointWeight > 0) {
      return {
        distribution: toStateMap(normalizeToMilli(accum)),
        inconsistentFactual: false,
        exogenousCount: exoDefs.length,
        method: 'exact_joint_abduction',
      };
    }
  }

  // Fallback: marginal abduction updates root priors from factual posterior before mutilation
  const marginalDefs = intervenedDefs.map((d) => {
    if (!exoIds.includes(d.id)) return d;
    const post = baseFactual.posteriors[d.id];
    if (!post) return d;
    return {
      ...d,
      cptMilli: d.states.map((st) => post[st] ?? 0),
    };
  });
  const cfMarginalNet = compileBayesianNetwork(marginalDefs);
  const cfMarginal = inferPosteriors(cfMarginalNet, {});
  const distMap = cfMarginal.posteriors[req.queryNodeId] ?? Object.create(null);
  const outDist: Record<string, number> = Object.create(null);
  for (const st of queryDef.states) {
    outDist[st] = distMap[st] ?? 0;
  }
  return {
    distribution: outDist,
    inconsistentFactual,
    exogenousCount: exoIds.length,
    method: 'marginal_abduction',
  };
}

/**
 * Computes signed causal effect (`P(Y=y|treat) - P(Y=y|control)`) in milli-units across Pearl Rungs 1-3.
 */
export function computeCausalEffectMilli(
  defs: readonly BayesNodeDef[],
  req: {
    treatmentNode: string;
    treatState: string;
    controlState: string;
    outcomeNode: string;
    outcomeState: string;
    rung: 'association' | 'intervention' | 'counterfactual';
    conditioningEvidence?: Record<string, string | number>;
    factualEvidence?: Record<string, string | number>;
  },
): {
  treatProbMilli: number;
  controlProbMilli: number;
  effectMilli: number;
  direction: 'positive' | 'negative' | 'none';
} {
  let treatProbMilli = 0;
  let controlProbMilli = 0;

  if (req.rung === 'association') {
    const net = compileBayesianNetwork(defs);
    const baseEv = req.conditioningEvidence ?? {};
    const resTreat = inferPosteriors(net, { ...baseEv, [req.treatmentNode]: req.treatState });
    const resCtrl = inferPosteriors(net, { ...baseEv, [req.treatmentNode]: req.controlState });
    treatProbMilli = resTreat.posteriors[req.outcomeNode]?.[req.outcomeState] ?? 0;
    controlProbMilli = resCtrl.posteriors[req.outcomeNode]?.[req.outcomeState] ?? 0;
  } else if (req.rung === 'intervention') {
    const baseEv = req.conditioningEvidence ?? {};
    const resTreat = interveneAndInfer(defs, { [req.treatmentNode]: req.treatState }, baseEv);
    const resCtrl = interveneAndInfer(defs, { [req.treatmentNode]: req.controlState }, baseEv);
    treatProbMilli = resTreat.posteriors[req.outcomeNode]?.[req.outcomeState] ?? 0;
    controlProbMilli = resCtrl.posteriors[req.outcomeNode]?.[req.outcomeState] ?? 0;
  } else {
    const factual = req.factualEvidence ?? {};
    const cfTreat = evaluateCounterfactual(defs, {
      factualEvidence: factual,
      interventions: { [req.treatmentNode]: req.treatState },
      queryNodeId: req.outcomeNode,
    });
    const cfCtrl = evaluateCounterfactual(defs, {
      factualEvidence: factual,
      interventions: { [req.treatmentNode]: req.controlState },
      queryNodeId: req.outcomeNode,
    });
    treatProbMilli = cfTreat.distribution[req.outcomeState] ?? 0;
    controlProbMilli = cfCtrl.distribution[req.outcomeState] ?? 0;
  }

  const effectMilli = treatProbMilli - controlProbMilli;
  const direction: 'positive' | 'negative' | 'none' =
    effectMilli > 0 ? 'positive' : effectMilli < 0 ? 'negative' : 'none';
  return { treatProbMilli, controlProbMilli, effectMilli, direction };
}
