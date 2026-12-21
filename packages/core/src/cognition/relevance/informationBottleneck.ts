// @target: /packages/core/src/cognition/relevance/informationBottleneck.ts [new file] | @lang: typescript | @theory: Information Bottleneck Principle (Tishby et al.)
// @intent: Pure integer-milli Information Bottleneck scorer L = I(X; T) - beta * I(T; Y) evaluating how well a compressed Lid or EvidencePacket T compresses Box X while preserving goal signal Y.

import { compareCodeUnit, floorDivBig } from '../../kernel/fixedMath';
import { computeMutualInformationMilli, tokenizeRelevanceTerms } from './cmi';

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

export interface InformationBottleneckSample {
  readonly x: string | number;
  readonly t: string | number;
  readonly y: string | number;
}

export interface InformationBottleneckResult {
  readonly betaMilli: number;
  readonly iXTMilliBits: number;
  readonly iTYMilliBits: number;
  readonly iXYMilliBits: number;
  readonly hXMilliBits: number;
  /** Exact Lagrangian `I(X; T) - (betaMilli / 1000) * I(T; Y)` in milli-bits (lower is better). */
  readonly lagrangianMilliBits: number;
  /** Compression ratio `1000 - I(X; T)/H(X)` in [0, 1000] milli (higher = more compressed). */
  readonly compressionMilli: number;
  /** Goal signal retention `I(T; Y)/I(X; Y)` in [0, 1000] milli (higher = preserves more goal info). */
  readonly relevanceRetentionMilli: number;
  /** Balanced integer quality score in [0, 1000] milli weighted by `betaMilli`. */
  readonly qualityScoreMilli: number;
  readonly sampleCount: number;
}

/**
 * Evaluates the Information Bottleneck objective in pure integer milli-bits:
 *   L(T) = I(X; T) - (betaMilli / 1000) * I(T; Y)
 */
export function computeInformationBottleneckMilli(
  samples: readonly InformationBottleneckSample[],
  betaMilli = 2000,
): InformationBottleneckResult {
  const beta = Math.max(0, Math.trunc(betaMilli));
  if (samples.length === 0) {
    return {
      betaMilli: beta,
      iXTMilliBits: 0,
      iTYMilliBits: 0,
      iXYMilliBits: 0,
      hXMilliBits: 0,
      lagrangianMilliBits: 0,
      compressionMilli: 1000,
      relevanceRetentionMilli: 1000,
      qualityScoreMilli: 1000,
      sampleCount: 0,
    };
  }

  const xtSamples = samples.map((s) => ({ x: s.x, y: s.t }));
  const tySamples = samples.map((s) => ({ x: s.t, y: s.y }));
  const xySamples = samples.map((s) => ({ x: s.x, y: s.y }));

  const miXT = computeMutualInformationMilli(xtSamples);
  const miTY = computeMutualInformationMilli(tySamples);
  const miXY = computeMutualInformationMilli(xySamples);

  const betaTerm = Number(floorDivBig(BigInt(beta) * BigInt(miTY.miMilliBits), 1000n));
  const lagrangianMilliBits = miXT.miMilliBits - betaTerm;

  const compressionMilli =
    miXT.hXMilliBits === 0
      ? 1000
      : clampMilli(1000 - Math.floor((miXT.miMilliBits * 1000) / miXT.hXMilliBits));

  const relevanceRetentionMilli =
    miXY.miMilliBits === 0
      ? 1000
      : clampMilli(Math.floor((miTY.miMilliBits * 1000) / miXY.miMilliBits));

  const denom = 1000 + beta;
  const qualityScoreMilli = clampMilli(
    Math.floor((1000 * compressionMilli + beta * relevanceRetentionMilli) / denom),
  );

  return {
    betaMilli: beta,
    iXTMilliBits: miXT.miMilliBits,
    iTYMilliBits: miTY.miMilliBits,
    iXYMilliBits: miXY.miMilliBits,
    hXMilliBits: miXT.hXMilliBits,
    lagrangianMilliBits,
    compressionMilli,
    relevanceRetentionMilli,
    qualityScoreMilli,
    sampleCount: samples.length,
  };
}

export interface LidBottleneckOptions {
  readonly betaMilli?: number;
}

export interface LidBottleneckResult extends InformationBottleneckResult {
  readonly boxTokenCount: number;
  readonly lidTokenCount: number;
  readonly goalTokenCount: number;
}

/**
 * Scores how efficiently a compressed Lid / EvidencePacket `T` summarizes a raw Box `X`
 * with respect to a target goal `Y`.
 */
export function scoreLidBottleneckMilli(
  boxText: string,
  lidText: string,
  goalText: string,
  options: LidBottleneckOptions = {},
): LidBottleneckResult {
  const boxSet = new Set(tokenizeRelevanceTerms(boxText));
  const lidSet = new Set(tokenizeRelevanceTerms(lidText));
  const goalSet = new Set(tokenizeRelevanceTerms(goalText));

  const vocabSet = new Set<string>();
  for (const t of boxSet) vocabSet.add(t);
  for (const t of lidSet) vocabSet.add(t);
  for (const t of goalSet) vocabSet.add(t);

  const vocab = [...vocabSet].sort(compareCodeUnit);
  const samples: InformationBottleneckSample[] = [];
  for (let i = 0; i < vocab.length; i += 1) {
    const term = vocab[i];
    samples.push({
      x: boxSet.has(term) ? 1 : 0,
      t: lidSet.has(term) ? 1 : 0,
      y: goalSet.has(term) ? 1 : 0,
    });
  }
  // Background absence sample ensures non-degenerate support when all tokens overlap
  samples.push({ x: 0, t: 0, y: 0 });

  const base = computeInformationBottleneckMilli(samples, options.betaMilli ?? 2000);
  return {
    ...base,
    boxTokenCount: boxSet.size,
    lidTokenCount: lidSet.size,
    goalTokenCount: goalSet.size,
  };
}
