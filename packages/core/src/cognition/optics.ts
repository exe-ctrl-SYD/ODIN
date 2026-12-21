// @target: /packages/core/src/cognition/optics.ts [new file] | @lang: typescript | @theory: Snell's Law Refraction & Total Internal Reflection
// @intent: Opt-in pure integer-milli Optics & Refraction organ (Norse codename: **Bifröst** / `BifrostOptics`) computing observer/source refractive index deltas and flagging echo chambers ([BIAS/TIR]) without ever loosening Heimdall access checks.

import { sinDegMilli, cosDegMilli } from '../sim/planetary/hillshade';
import {
  type EpistemicRainShadowProjection,
  type RainShadowResult,
  mapRainShadowToEpistemicTbd,
} from '../sim/planetary/rainShadow';

export type OpticsBiasFlag = 'none' | '[BIAS]' | '[BIAS/TIR]';

export interface OpticalRefractionInput {
  /** Observer lens/stance refractive index scaled to milli (default range 500..3000, 1000 = neutral medium). */
  readonly observerIndexMilli: number;
  /** Source boundary refractive index scaled to milli (500..3000, 1000 = neutral medium). */
  readonly sourceIndexMilli: number;
  /** Incidence angle in integer degrees [0..89] (default 45). */
  readonly incidenceDeg?: number;
  /** True when evaluating a transition inside a closed/self-reinforcing claim loop. */
  readonly isClosedLoop?: boolean;
  /** Delta threshold at or above which non-TIR transitions emit `[BIAS]` (default 250 milli). */
  readonly biasDeltaThresholdMilli?: number;
  readonly observerLabel?: string;
  readonly sourceLabel?: string;
}

export interface OpticalRefractionResult {
  readonly observerIndexMilli: number;
  readonly sourceIndexMilli: number;
  readonly refractiveIndexDeltaMilli: number;
  readonly incidenceDeg: number;
  readonly sinIncidenceMilli: number;
  readonly cosIncidenceMilli: number;
  readonly sinCriticalMilli: number;
  readonly sinRefractedMilli: number;
  readonly refractedDeg: number;
  readonly totalInternalReflection: boolean;
  readonly biasFlag: OpticsBiasFlag;
  readonly requiresVerification: boolean;
  readonly detail: string;
}

export interface EchoChamberLoopNode {
  readonly id: string;
  readonly indexMilli: number;
  readonly incidenceDeg?: number;
}

export interface TrappedTirTransition {
  readonly fromId: string;
  readonly toId: string;
  readonly result: OpticalRefractionResult;
}

export interface EchoChamberTirReport {
  readonly isClosedLoop: boolean;
  readonly tirDetected: boolean;
  readonly flags: readonly string[];
  readonly trappedTransitions: readonly TrappedTirTransition[];
  readonly maxIndexDeltaMilli: number;
}

function clampInt(value: number, min: number, max: number): number {
  const t = Math.trunc(value);
  return t < min ? min : t > max ? max : t;
}

/**
 * Pure integer inverse sine returning degrees in [0..90] by binary search over `sinDegMilli`.
 */
export function asinDegMilli(sinMilli: number): number {
  const target = clampInt(sinMilli, 0, 1000);
  let lo = 0;
  let hi = 90;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sinDegMilli(mid) < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (
    lo > 0 &&
    Math.abs(sinDegMilli(lo - 1) - target) <= Math.abs(sinDegMilli(lo) - target)
  ) {
    return lo - 1;
  }
  return lo;
}

/**
 * Evaluates Snell's law refraction in pure integer milli between observer stance/lens `n1`
 * and source boundary `n2`. Flags `[BIAS/TIR]` when `sin(theta_c)` is exceeded.
 */
export function evaluateOpticalRefraction(input: OpticalRefractionInput): OpticalRefractionResult {
  const n1 = clampInt(input.observerIndexMilli, 500, 3000);
  const n2 = clampInt(input.sourceIndexMilli, 500, 3000);
  const incidenceDeg = clampInt(input.incidenceDeg ?? 45, 0, 89);
  const biasThreshold = clampInt(input.biasDeltaThresholdMilli ?? 250, 1, 2500);

  const sinIncidenceMilli = sinDegMilli(incidenceDeg);
  const cosIncidenceMilli = cosDegMilli(incidenceDeg);
  const refractiveIndexDeltaMilli = Math.abs(n1 - n2);

  // Critical angle ratio sin(theta_c) = n2 / n1 when moving from denser (biased) to sparser medium
  const sinCriticalMilli = n1 > n2 ? Math.floor((n2 * 1000) / n1) : 1000;
  const sinRefractedMilli = Math.floor((n1 * sinIncidenceMilli) / n2);

  const totalInternalReflection =
    n1 > n2 &&
    (sinRefractedMilli > 1000 ||
      (input.isClosedLoop === true && sinIncidenceMilli >= sinCriticalMilli));

  const refractedDeg = totalInternalReflection
    ? 90
    : asinDegMilli(Math.min(1000, Math.max(0, sinRefractedMilli)));

  const biasFlag: OpticsBiasFlag = totalInternalReflection
    ? '[BIAS/TIR]'
    : refractiveIndexDeltaMilli >= biasThreshold
      ? '[BIAS]'
      : 'none';

  const requiresVerification = biasFlag !== 'none';
  const obsName = input.observerLabel ?? 'observer';
  const srcName = input.sourceLabel ?? 'source';
  const detail = totalInternalReflection
    ? `[BIAS/TIR] Total internal reflection (${obsName} n=${n1} -> ${srcName} n=${n2}, sin=${sinIncidenceMilli} >= sinC=${sinCriticalMilli})`
    : biasFlag === '[BIAS]'
      ? `[BIAS] Refractive index delta ${refractiveIndexDeltaMilli} milli (${obsName} n=${n1} -> ${srcName} n=${n2})`
      : `Clear refraction (delta=${refractiveIndexDeltaMilli} milli, refractedDeg=${refractedDeg})`;

  return {
    observerIndexMilli: n1,
    sourceIndexMilli: n2,
    refractiveIndexDeltaMilli,
    incidenceDeg,
    sinIncidenceMilli,
    cosIncidenceMilli,
    sinCriticalMilli,
    sinRefractedMilli,
    refractedDeg,
    totalInternalReflection,
    biasFlag,
    requiresVerification,
    detail,
  };
}

/**
 * Evaluates a closed loop of claims/nodes for total internal reflection (echo chambers).
 */
export function detectEchoChamberTir(
  loopNodes: readonly EchoChamberLoopNode[],
): EchoChamberTirReport {
  if (loopNodes.length < 2) {
    return {
      isClosedLoop: false,
      tirDetected: false,
      flags: [],
      trappedTransitions: [],
      maxIndexDeltaMilli: 0,
    };
  }

  const trappedTransitions: TrappedTirTransition[] = [];
  const flagSet = new Set<string>();
  let maxIndexDeltaMilli = 0;

  for (let i = 0; i < loopNodes.length; i += 1) {
    const from = loopNodes[i];
    const to = loopNodes[(i + 1) % loopNodes.length];
    const result = evaluateOpticalRefraction({
      observerIndexMilli: from.indexMilli,
      sourceIndexMilli: to.indexMilli,
      incidenceDeg: from.incidenceDeg ?? 45,
      isClosedLoop: true,
      observerLabel: from.id,
      sourceLabel: to.id,
    });
    if (result.refractiveIndexDeltaMilli > maxIndexDeltaMilli) {
      maxIndexDeltaMilli = result.refractiveIndexDeltaMilli;
    }
    if (result.biasFlag !== 'none') {
      flagSet.add(result.biasFlag);
    }
    if (result.totalInternalReflection) {
      trappedTransitions.push({ fromId: from.id, toId: to.id, result });
    }
  }

  const tirDetected = trappedTransitions.length > 0;
  return {
    isClosedLoop: true,
    tirDetected,
    flags: Array.from(flagSet),
    trappedTransitions,
    maxIndexDeltaMilli,
  };
}

/**
 * Composes Optics refraction metadata over an existing orographic `[TBD]` rain-shadow projection
 * by reusing `mapRainShadowToEpistemicTbd` directly (zero duplicate masking logic).
 */
export function projectOpticsOverRainShadow(
  rainShadow: RainShadowResult,
  certaintyGridMilli: Int32Array | readonly number[],
  opticsInput: OpticalRefractionInput,
  sealedCellMask?: Uint8Array,
): {
  readonly projection: EpistemicRainShadowProjection;
  readonly optics: OpticalRefractionResult;
} {
  const projection = mapRainShadowToEpistemicTbd(rainShadow, certaintyGridMilli, sealedCellMask);
  const optics = evaluateOpticalRefraction(opticsInput);
  return { projection, optics };
}

/** Norse organ codename for `cognition/optics.ts` (refraction & TIR echo-chamber guard). */
export const BIFROST_OPTICS_CODENAME = 'Bifröst' as const;

/**
 * Bifröst (`BifrostOptics`) — Norse codename namespace for integer Snell refraction & TIR echo-chamber detection.
 * Note: Kept distinct from `Bifrost` (`EventBus`) in `pantheon.ts` to preserve full compatibility.
 */
export const BifrostOptics = {
  codename: BIFROST_OPTICS_CODENAME,
  asinDegMilli,
  evaluateOpticalRefraction,
  detectEchoChamberTir,
  projectOpticsOverRainShadow,
} as const;
