// @target: /packages/core/src/cognition/relevance/cmi.ts [new file] | @lang: typescript | @theory: Discrete Information Theory & Conditional Mutual Information
// @intent: Pure BigInt integer-milli mutual information I(X; Y) and conditional mutual information I(X; Y | Z) reusing fxLog2Micro, plus opt-in Muninn horizon deduplication.

import { compareCodeUnit, floorDivBig } from '../../kernel/fixedMath';
import { fxLog2Micro } from '../../sim/planetary/equilibrium';

const MICRO = 1_000_000n;

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

function isAsciiWordCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 // _
  );
}

/**
 * Single-pass char-code tokenizer returning lowercase alphanumeric terms (length >= 2).
 * Zero whole-document `.split('\n')` or global `.match(/.../g)` allocations (96 MB heap safe).
 */
export function tokenizeRelevanceTerms(text: string): string[] {
  const tokens: string[] = [];
  if (!text) return tokens;

  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const code = i < text.length ? text.charCodeAt(i) : 0;
    const isWord = i < text.length && (isAsciiWordCode(code) || code >= 0xc0);
    if (isWord) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      if (i - start >= 2) {
        tokens.push(text.slice(start, i).toLowerCase());
      }
      start = -1;
    }
  }
  return tokens;
}

function incCount(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function log2CountMicro(count: number): bigint {
  return fxLog2Micro(BigInt(Math.max(1, count)) * MICRO);
}

export interface DiscretePairSample {
  readonly x: string | number;
  readonly y: string | number;
}

export interface MutualInformationResult {
  readonly miMilliBits: number;
  readonly hXMilliBits: number;
  readonly hYMilliBits: number;
  readonly normalizedMiMilli: number;
  readonly sampleCount: number;
}

/**
 * Computes exact discrete empirical mutual information `I(X; Y)` and entropies `H(X), H(Y)`
 * in integer milli-bits using `BigInt` `fxLog2Micro` (zero floating-point `Math.log`).
 */
export function computeMutualInformationMilli(
  samples: readonly DiscretePairSample[],
): MutualInformationResult {
  const n = samples.length;
  if (n === 0) {
    return {
      miMilliBits: 0,
      hXMilliBits: 0,
      hYMilliBits: 0,
      normalizedMiMilli: 0,
      sampleCount: 0,
    };
  }

  const cX = new Map<string, number>();
  const cY = new Map<string, number>();
  const cXY = new Map<string, number>();

  for (let i = 0; i < n; i += 1) {
    const xk = String(samples[i].x);
    const yk = String(samples[i].y);
    incCount(cX, xk);
    incCount(cY, yk);
    incCount(cXY, `${xk}\x00${yk}`);
  }

  const nBig = BigInt(n);
  const logN = log2CountMicro(n);

  let hXSum = 0n;
  for (const [, count] of cX.entries()) {
    hXSum += BigInt(count) * (logN - log2CountMicro(count));
  }
  const hXMilliBits = Math.max(0, Number(floorDivBig(hXSum, nBig * 1000n)));

  let hYSum = 0n;
  for (const [, count] of cY.entries()) {
    hYSum += BigInt(count) * (logN - log2CountMicro(count));
  }
  const hYMilliBits = Math.max(0, Number(floorDivBig(hYSum, nBig * 1000n)));

  let miSum = 0n;
  const xyKeys = [...cXY.keys()].sort(compareCodeUnit);
  for (let i = 0; i < xyKeys.length; i += 1) {
    const key = xyKeys[i];
    const sep = key.indexOf('\x00');
    const xk = key.slice(0, sep);
    const yk = key.slice(sep + 1);
    const countXY = cXY.get(key)!;
    const countX = cX.get(xk)!;
    const countY = cY.get(yk)!;
    const deltaMicro = log2CountMicro(countXY) + logN - log2CountMicro(countX) - log2CountMicro(countY);
    miSum += BigInt(countXY) * deltaMicro;
  }

  const miMilliBits = Math.max(0, Number(floorDivBig(miSum, nBig * 1000n)));
  const minH = Math.min(hXMilliBits, hYMilliBits);
  const normalizedMiMilli = minH === 0 ? 0 : clampMilli(Math.floor((miMilliBits * 1000) / minH));

  return {
    miMilliBits,
    hXMilliBits,
    hYMilliBits,
    normalizedMiMilli,
    sampleCount: n,
  };
}

export interface DiscreteTripleSample {
  readonly x: string | number;
  readonly y: string | number;
  readonly z: string | number;
}

export interface ConditionalMutualInformationResult {
  readonly cmiMilliBits: number;
  readonly hYGivenZMilliBits: number;
  readonly normalizedCmiMilli: number;
  readonly sampleCount: number;
}

/**
 * Computes exact discrete empirical conditional mutual information `I(X; Y | Z)`
 * in integer milli-bits using `BigInt` `fxLog2Micro`.
 */
export function computeConditionalMutualInformationMilli(
  samples: readonly DiscreteTripleSample[],
): ConditionalMutualInformationResult {
  const n = samples.length;
  if (n === 0) {
    return {
      cmiMilliBits: 0,
      hYGivenZMilliBits: 0,
      normalizedCmiMilli: 0,
      sampleCount: 0,
    };
  }

  const cZ = new Map<string, number>();
  const cXZ = new Map<string, number>();
  const cYZ = new Map<string, number>();
  const cXYZ = new Map<string, number>();

  for (let i = 0; i < n; i += 1) {
    const xk = String(samples[i].x);
    const yk = String(samples[i].y);
    const zk = String(samples[i].z);
    incCount(cZ, zk);
    incCount(cXZ, `${xk}\x00${zk}`);
    incCount(cYZ, `${yk}\x00${zk}`);
    incCount(cXYZ, `${xk}\x00${yk}\x00${zk}`);
  }

  const nBig = BigInt(n);

  let hYZSum = 0n;
  const yzKeys = [...cYZ.keys()].sort(compareCodeUnit);
  for (let i = 0; i < yzKeys.length; i += 1) {
    const key = yzKeys[i];
    const sep = key.indexOf('\x00');
    const zk = key.slice(sep + 1);
    const countYZ = cYZ.get(key)!;
    const countZ = cZ.get(zk)!;
    hYZSum += BigInt(countYZ) * (log2CountMicro(countZ) - log2CountMicro(countYZ));
  }
  const hYGivenZMilliBits = Math.max(0, Number(floorDivBig(hYZSum, nBig * 1000n)));

  let cmiSum = 0n;
  const xyzKeys = [...cXYZ.keys()].sort(compareCodeUnit);
  for (let i = 0; i < xyzKeys.length; i += 1) {
    const key = xyzKeys[i];
    const sep1 = key.indexOf('\x00');
    const sep2 = key.indexOf('\x00', sep1 + 1);
    const xk = key.slice(0, sep1);
    const yk = key.slice(sep1 + 1, sep2);
    const zk = key.slice(sep2 + 1);

    const countXYZ = cXYZ.get(key)!;
    const countZ = cZ.get(zk)!;
    const countXZ = cXZ.get(`${xk}\x00${zk}`)!;
    const countYZ = cYZ.get(`${yk}\x00${zk}`)!;

    const deltaMicro =
      log2CountMicro(countXYZ) +
      log2CountMicro(countZ) -
      log2CountMicro(countXZ) -
      log2CountMicro(countYZ);
    cmiSum += BigInt(countXYZ) * deltaMicro;
  }

  const cmiMilliBits = Math.max(0, Number(floorDivBig(cmiSum, nBig * 1000n)));
  const normalizedCmiMilli =
    hYGivenZMilliBits === 0
      ? 0
      : clampMilli(Math.floor((cmiMilliBits * 1000) / hYGivenZMilliBits));

  return {
    cmiMilliBits,
    hYGivenZMilliBits,
    normalizedCmiMilli,
    sampleCount: n,
  };
}

export interface CardResidualInfoResult {
  readonly cmiMilliBits: number;
  readonly normalizedResidualMilli: number;
  readonly novelGoalTokenCount: number;
  readonly redundantGoalTokenCount: number;
}

/**
 * Measures residual information card `X` adds about goal `Y` conditioned on parent Lid `Z`.
 * Uses binary vocabulary presence over the deterministic union vocabulary + a background absence sample.
 */
export function scoreCardResidualInfoMilli(
  cardText: string,
  goalText: string,
  parentLidText: string,
): CardResidualInfoResult {
  const cardSet = new Set(tokenizeRelevanceTerms(cardText));
  const goalSet = new Set(tokenizeRelevanceTerms(goalText));
  const lidSet = new Set(tokenizeRelevanceTerms(parentLidText));

  const vocabSet = new Set<string>();
  for (const t of cardSet) vocabSet.add(t);
  for (const t of goalSet) vocabSet.add(t);
  for (const t of lidSet) vocabSet.add(t);

  if (vocabSet.size === 0 || cardSet.size === 0 || goalSet.size === 0) {
    return {
      cmiMilliBits: 0,
      normalizedResidualMilli: 0,
      novelGoalTokenCount: 0,
      redundantGoalTokenCount: 0,
    };
  }

  let novelGoalTokenCount = 0;
  let redundantGoalTokenCount = 0;
  const vocab = [...vocabSet].sort(compareCodeUnit);
  const samples: DiscreteTripleSample[] = [];

  for (let i = 0; i < vocab.length; i += 1) {
    const term = vocab[i];
    const x = cardSet.has(term) ? 1 : 0;
    const y = goalSet.has(term) ? 1 : 0;
    const z = lidSet.has(term) ? 1 : 0;
    if (x === 1 && y === 1) {
      if (z === 0) novelGoalTokenCount += 1;
      else redundantGoalTokenCount += 1;
    }
    samples.push({ x, y, z });
  }
  // Background absence sample ensures non-degenerate joint support
  samples.push({ x: 0, y: 0, z: 0 });

  const cmi = computeConditionalMutualInformationMilli(samples);
  // Zero novel positive goal overlap (redundant restatement OR disjoint noise) scores 0 residual
  const normalizedResidualMilli =
    novelGoalTokenCount === 0 ? 0 : cmi.normalizedCmiMilli;

  return {
    cmiMilliBits: novelGoalTokenCount === 0 ? 0 : cmi.cmiMilliBits,
    normalizedResidualMilli,
    novelGoalTokenCount,
    redundantGoalTokenCount,
  };
}

export interface HorizonDedupCandidate {
  readonly id: string;
  readonly text: string;
  readonly baseScoreMilli?: number;
  readonly boundary?: { readonly state?: string } | null;
}

export interface HorizonDedupScoredItem<T extends HorizonDedupCandidate> {
  readonly candidate: T;
  readonly cmiMilliBits: number;
  readonly normalizedResidualMilli: number;
  readonly novelGoalTokenCount: number;
  readonly redundantGoalTokenCount: number;
}

export interface HorizonDedupOptions {
  readonly goalText: string;
  readonly parentLidText?: string;
  readonly minResidualMilli?: number;
  readonly maxSelected?: number;
  readonly observerRole?: string;
}

export interface HorizonDedupResult<T extends HorizonDedupCandidate> {
  readonly selected: Array<HorizonDedupScoredItem<T>>;
  readonly suppressed: Array<HorizonDedupScoredItem<T>>;
  readonly sealedSkippedCount: number;
}

/**
 * Opt-in Muninn horizon deduplication hook using greedy sequential CMI conditioning.
 * Enforces Heimdall sealed-boundary isolation: sealed candidates are skipped unless
 * `observerRole === 'creator'`.
 */
export function deduplicateHorizonByCmi<T extends HorizonDedupCandidate>(
  candidates: readonly T[],
  options: HorizonDedupOptions,
): HorizonDedupResult<T> {
  const isCreator = options.observerRole === 'creator';
  const minResidualMilli = Math.max(0, Math.trunc(options.minResidualMilli ?? 1));
  const maxSelected =
    options.maxSelected !== undefined
      ? Math.max(0, Math.trunc(options.maxSelected))
      : candidates.length;

  const remaining: T[] = [];
  let sealedSkippedCount = 0;

  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    if (!isCreator && c.boundary?.state === 'sealed') {
      sealedSkippedCount += 1;
      continue;
    }
    remaining.push(c);
  }

  let conditionedText = options.parentLidText ?? '';
  const selected: Array<HorizonDedupScoredItem<T>> = [];
  const suppressed: Array<HorizonDedupScoredItem<T>> = [];

  while (remaining.length > 0 && selected.length < maxSelected) {
    let bestIdx = -1;
    let bestScore: HorizonDedupScoredItem<T> | null = null;

    for (let i = 0; i < remaining.length; i += 1) {
      const cand = remaining[i];
      const info = scoreCardResidualInfoMilli(cand.text, options.goalText, conditionedText);
      const item: HorizonDedupScoredItem<T> = {
        candidate: cand,
        ...info,
      };
      if (bestScore === null) {
        bestIdx = i;
        bestScore = item;
        continue;
      }
      if (item.normalizedResidualMilli !== bestScore.normalizedResidualMilli) {
        if (item.normalizedResidualMilli > bestScore.normalizedResidualMilli) {
          bestIdx = i;
          bestScore = item;
        }
        continue;
      }
      const baseA = cand.baseScoreMilli ?? 0;
      const baseB = bestScore.candidate.baseScoreMilli ?? 0;
      if (baseA !== baseB) {
        if (baseA > baseB) {
          bestIdx = i;
          bestScore = item;
        }
        continue;
      }
      if (compareCodeUnit(cand.id, bestScore.candidate.id) < 0) {
        bestIdx = i;
        bestScore = item;
      }
    }

    if (bestIdx < 0 || !bestScore) break;
    if (bestScore.normalizedResidualMilli < minResidualMilli) {
      // Suppress all remaining redundant/zero-residual items deterministically
      for (let i = 0; i < remaining.length; i += 1) {
        const cand = remaining[i];
        const info = scoreCardResidualInfoMilli(cand.text, options.goalText, conditionedText);
        suppressed.push({ candidate: cand, ...info });
      }
      remaining.length = 0;
      break;
    }

    selected.push(bestScore);
    conditionedText = conditionedText
      ? `${conditionedText} ${bestScore.candidate.text}`
      : bestScore.candidate.text;
    remaining.splice(bestIdx, 1);
  }

  for (let i = 0; i < remaining.length; i += 1) {
    const cand = remaining[i];
    const info = scoreCardResidualInfoMilli(cand.text, options.goalText, conditionedText);
    suppressed.push({ candidate: cand, ...info });
  }

  suppressed.sort((a, b) => compareCodeUnit(a.candidate.id, b.candidate.id));
  return { selected, suppressed, sealedSkippedCount };
}
