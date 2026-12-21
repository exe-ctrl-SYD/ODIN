// @target: /packages/core/src/cognition/relevance/pearlAce.ts [new file] | @lang: typescript | @theory: Pearl's do-Calculus & Average Causal Effect
// @intent: Pure integer-milli Pearl do-calculus ACE estimator (`E[Y|do(X=1)] - E[Y|do(X=0)]`) with Heimdall sealed-treatment fail-closed blocking and TBD_SENTINEL preservation.

import { TBD_SENTINEL, isTbdSentinel } from '../../kernel/fixedMath';

export type CausalEffectDirection = 'positive' | 'negative' | 'neutral' | 'tbd';

export interface DoCalculusAceResult {
  readonly treatmentId: string;
  readonly outcomeId: string;
  readonly expectedDo1Milli: number;
  readonly expectedDo0Milli: number;
  /** Signed Average Causal Effect in [-1000, 1000] milli, or `TBD_SENTINEL`. */
  readonly aceMilli: number;
  /** Unsigned magnitude `|ACE|` in [0, 1000] milli, or `TBD_SENTINEL`. */
  readonly causalLeverageMilli: number;
  readonly direction: CausalEffectDirection;
  readonly trialsExecuted: number;
  readonly blockedByHeimdall: boolean;
  readonly provenance: readonly string[];
}

export interface DoCalculusForkOutput {
  readonly outcomeMilli: number;
  readonly provenanceTag?: string;
}

export interface DoCalculusAceInput {
  readonly treatmentId: string;
  readonly outcomeId: string;
  readonly trials?: number;
  readonly isSealedTreatment?: boolean;
  readonly observerRole?: string;
  readonly runFork: (interventionValue: 0 | 1, trialIndex: number) => DoCalculusForkOutput;
}

export interface DoCalculusAceAsyncInput {
  readonly treatmentId: string;
  readonly outcomeId: string;
  readonly trials?: number;
  readonly isSealedTreatment?: boolean;
  readonly observerRole?: string;
  readonly runFork: (interventionValue: 0 | 1, trialIndex: number) => Promise<DoCalculusForkOutput>;
}

function clampSignedMilli(value: number): number {
  const t = Math.trunc(value);
  return t < -1000 ? -1000 : t > 1000 ? 1000 : t;
}

function finalizeAce(
  treatmentId: string,
  outcomeId: string,
  do1Values: number[],
  do0Values: number[],
  provenance: string[],
  sawTbd: boolean,
): DoCalculusAceResult {
  if (sawTbd || do1Values.length === 0 || do0Values.length === 0) {
    return {
      treatmentId,
      outcomeId,
      expectedDo1Milli: TBD_SENTINEL,
      expectedDo0Milli: TBD_SENTINEL,
      aceMilli: TBD_SENTINEL,
      causalLeverageMilli: TBD_SENTINEL,
      direction: 'tbd',
      trialsExecuted: Math.min(do1Values.length, do0Values.length),
      blockedByHeimdall: false,
      provenance,
    };
  }

  let sum1 = 0;
  for (let i = 0; i < do1Values.length; i += 1) sum1 += Math.trunc(do1Values[i]);
  let sum0 = 0;
  for (let i = 0; i < do0Values.length; i += 1) sum0 += Math.trunc(do0Values[i]);

  const expectedDo1Milli = Math.floor(sum1 / do1Values.length);
  const expectedDo0Milli = Math.floor(sum0 / do0Values.length);
  const aceMilli = clampSignedMilli(expectedDo1Milli - expectedDo0Milli);
  const causalLeverageMilli = Math.abs(aceMilli);
  const direction: CausalEffectDirection =
    aceMilli > 0 ? 'positive' : aceMilli < 0 ? 'negative' : 'neutral';

  return {
    treatmentId,
    outcomeId,
    expectedDo1Milli,
    expectedDo0Milli,
    aceMilli,
    causalLeverageMilli,
    direction,
    trialsExecuted: do1Values.length,
    blockedByHeimdall: false,
    provenance,
  };
}

function blockedResult(treatmentId: string, outcomeId: string): DoCalculusAceResult {
  return {
    treatmentId,
    outcomeId,
    expectedDo1Milli: TBD_SENTINEL,
    expectedDo0Milli: TBD_SENTINEL,
    aceMilli: TBD_SENTINEL,
    causalLeverageMilli: TBD_SENTINEL,
    direction: 'tbd',
    trialsExecuted: 0,
    blockedByHeimdall: true,
    provenance: ['heimdall:sealed_treatment_blocked'],
  };
}

/**
 * Estimates Pearl's Average Causal Effect (`ACE = E[Y|do(X=1)] - E[Y|do(X=0)]`)
 * by executing paired isolated fork interventions.
 * Enforces Heimdall clearance before invoking `runFork` and never coerces `TBD_SENTINEL` to `0`.
 */
export function evaluateDoCalculusAce(input: DoCalculusAceInput): DoCalculusAceResult {
  if (input.isSealedTreatment === true && input.observerRole !== 'creator') {
    return blockedResult(input.treatmentId, input.outcomeId);
  }

  const trials = Math.max(1, Math.trunc(input.trials ?? 1));
  const do1Values: number[] = [];
  const do0Values: number[] = [];
  const provenance: string[] = [];
  let sawTbd = false;

  for (let t = 0; t < trials; t += 1) {
    const out1 = input.runFork(1, t);
    const out0 = input.runFork(0, t);
    provenance.push(out1.provenanceTag ?? `do(${input.treatmentId}=1)@t${t}`);
    provenance.push(out0.provenanceTag ?? `do(${input.treatmentId}=0)@t${t}`);

    if (
      isTbdSentinel(out1.outcomeMilli) ||
      isTbdSentinel(out0.outcomeMilli) ||
      !Number.isFinite(out1.outcomeMilli) ||
      !Number.isFinite(out0.outcomeMilli)
    ) {
      sawTbd = true;
      continue;
    }
    do1Values.push(Math.trunc(out1.outcomeMilli));
    do0Values.push(Math.trunc(out0.outcomeMilli));
  }

  return finalizeAce(input.treatmentId, input.outcomeId, do1Values, do0Values, provenance, sawTbd);
}

/**
 * Async variant of `evaluateDoCalculusAce` for async Valkyrie fork runners.
 */
export async function evaluateDoCalculusAceAsync(
  input: DoCalculusAceAsyncInput,
): Promise<DoCalculusAceResult> {
  if (input.isSealedTreatment === true && input.observerRole !== 'creator') {
    return blockedResult(input.treatmentId, input.outcomeId);
  }

  const trials = Math.max(1, Math.trunc(input.trials ?? 1));
  const do1Values: number[] = [];
  const do0Values: number[] = [];
  const provenance: string[] = [];
  let sawTbd = false;

  for (let t = 0; t < trials; t += 1) {
    const out1 = await input.runFork(1, t);
    const out0 = await input.runFork(0, t);
    provenance.push(out1.provenanceTag ?? `do(${input.treatmentId}=1)@t${t}`);
    provenance.push(out0.provenanceTag ?? `do(${input.treatmentId}=0)@t${t}`);

    if (
      isTbdSentinel(out1.outcomeMilli) ||
      isTbdSentinel(out0.outcomeMilli) ||
      !Number.isFinite(out1.outcomeMilli) ||
      !Number.isFinite(out0.outcomeMilli)
    ) {
      sawTbd = true;
      continue;
    }
    do1Values.push(Math.trunc(out1.outcomeMilli));
    do0Values.push(Math.trunc(out0.outcomeMilli));
  }

  return finalizeAce(input.treatmentId, input.outcomeId, do1Values, do0Values, provenance, sawTbd);
}
