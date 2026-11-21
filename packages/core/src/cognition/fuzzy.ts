// @target: /packages/core/src/cognition/fuzzy.ts [new file] | @lang: typescript | @theory: Neutrosophic Fuzzy Logic & Fixed-Point Arithmetic
// @intent: Provide pure integer milli-unit fuzzy membership evaluation, Kleene-orthogonal TBD propagation, Sugeno rule inference, and bidirectional linguistic calibration.

import { FIXED_SCALE, TBD_SENTINEL, fxMul, isTbdSentinel } from '../kernel/fixedMath';
import { FactArena } from './arena';

export interface FuzzyTrapezoid {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly leftShoulder?: boolean;
  readonly rightShoulder?: boolean;
}

export type FuzzyHedgeKind = 'none' | 'very' | 'somewhat' | 'barely';

export interface FuzzyTermDef {
  readonly key: string;
  readonly curve: FuzzyTrapezoid;
  readonly hedge?: FuzzyHedgeKind;
  readonly negated?: boolean;
}

export interface FuzzyRuleDef {
  readonly id: string;
  readonly aggregator: 'and' | 'or';
  readonly terms: readonly FuzzyTermDef[];
  readonly outputMilli: number;
  readonly weightMilli?: number;
}

export interface FuzzyEvaluationResult {
  crispMilli: number;
  linguisticLabel: LinguisticDegreeLabel;
  activeRules: Array<{ ruleId: string; firingMilli: number; outputMilli: number }>;
  tbdBlockedRules: string[];
}

export type LinguisticDegreeLabel =
  | 'negligible'
  | 'low'
  | 'moderate'
  | 'elevated'
  | 'high'
  | 'critical'
  | '[TBD]';

const LINGUISTIC_CALIBRATION: Record<string, number> = Object.assign(Object.create(null), {
  negligible: 50,
  minimal: 100,
  low: 200,
  mild: 300,
  moderate: 500,
  partial: 500,
  elevated: 680,
  substantial: 750,
  high: 840,
  severe: 900,
  critical: 960,
  extreme: 990,
});

export function clampMilli(value: number): number {
  if (isTbdSentinel(value)) return TBD_SENTINEL;
  if (!Number.isFinite(value)) return 0;
  const n = Math.trunc(value);
  return n < 0 ? 0 : n > FIXED_SCALE ? FIXED_SCALE : n;
}

/**
 * Pure deterministic integer floor square root: floor(sqrt(n)).
 */
export function intSqrt(n: number): number {
  if (n <= 0) return 0;
  const x0 = Math.trunc(n);
  let x = x0;
  let y = Math.floor((x + 1) / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(x0 / x)) / 2);
  }
  return x;
}

/**
 * Evaluates trapezoidal fuzzy membership in [0..1000] milli-units.
 * TBD_SENTINEL never coerces to 0; it propagates cleanly as TBD_SENTINEL.
 */
export function evalFuzzyMembership(xMilli: number, curve: FuzzyTrapezoid): number {
  if (isTbdSentinel(xMilli)) return TBD_SENTINEL;
  const x = Math.trunc(xMilli);
  if (x <= curve.a) {
    if (curve.leftShoulder) return FIXED_SCALE;
    return x === curve.a && curve.a === curve.b ? FIXED_SCALE : 0;
  }
  if (x >= curve.d) {
    if (curve.rightShoulder) return FIXED_SCALE;
    return x === curve.d && curve.c === curve.d ? FIXED_SCALE : 0;
  }
  if (x >= curve.b && x <= curve.c) {
    return FIXED_SCALE;
  }
  if (x < curve.b) {
    const span = Math.max(1, curve.b - curve.a);
    return clampMilli(Math.floor(((x - curve.a) * FIXED_SCALE) / span));
  }
  const span = Math.max(1, curve.d - curve.c);
  return clampMilli(Math.floor(((curve.d - x) * FIXED_SCALE) / span));
}

export function fuzzyNot(mu: number): number {
  if (isTbdSentinel(mu)) return TBD_SENTINEL;
  return FIXED_SCALE - clampMilli(mu);
}

export function fuzzyAnd(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  const ca = clampMilli(a);
  const cb = clampMilli(b);
  return ca < cb ? ca : cb;
}

export function fuzzyOr(a: number, b: number): number {
  if (a === FIXED_SCALE || b === FIXED_SCALE) return FIXED_SCALE;
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  const ca = clampMilli(a);
  const cb = clampMilli(b);
  return ca > cb ? ca : cb;
}

export function fuzzyHedge(mu: number, hedge: FuzzyHedgeKind): number {
  if (isTbdSentinel(mu)) return TBD_SENTINEL;
  const m = clampMilli(mu);
  if (hedge === 'very') return clampMilli(fxMul(m, m));
  if (hedge === 'somewhat') return clampMilli(intSqrt(m * FIXED_SCALE));
  if (hedge === 'barely') return clampMilli(fxMul(m, FIXED_SCALE - m) * 4);
  return m;
}

export function milliToLinguisticLabel(milli: number): LinguisticDegreeLabel {
  if (isTbdSentinel(milli)) return '[TBD]';
  const m = clampMilli(milli);
  if (m < 120) return 'negligible';
  if (m < 320) return 'low';
  if (m < 560) return 'moderate';
  if (m < 750) return 'elevated';
  if (m < 900) return 'high';
  return 'critical';
}

export function linguisticLabelToMilli(label: string): number {
  const norm = label.trim().toLowerCase();
  if (norm === '[tbd]' || norm === 'tbd' || norm === 'unknown') return TBD_SENTINEL;
  if (Object.prototype.hasOwnProperty.call(LINGUISTIC_CALIBRATION, norm)) {
    return LINGUISTIC_CALIBRATION[norm];
  }
  return TBD_SENTINEL;
}

/**
 * Evaluates a Sugeno zero-order fuzzy rule base over an entity's facts in `FactArena`.
 */
export function evaluateFuzzyRuleSet(
  rules: readonly FuzzyRuleDef[],
  arena: FactArena,
  entityId: number,
): FuzzyEvaluationResult {
  const activeRules: Array<{ ruleId: string; firingMilli: number; outputMilli: number }> = [];
  const tbdBlockedRules: string[] = [];

  let weightedSum = 0;
  let totalWeight = 0;

  for (const rule of rules) {
    if (rule.terms.length === 0) continue;
    let combined = rule.aggregator === 'and' ? FIXED_SCALE : 0;

    for (const term of rule.terms) {
      const keyId = arena.symbols.getKeyId(term.key);
      const rawMilli = keyId >= 0 ? arena.getNumericMilli(entityId, keyId) : TBD_SENTINEL;
      let mu = evalFuzzyMembership(rawMilli, term.curve);
      if (term.hedge && term.hedge !== 'none') {
        mu = fuzzyHedge(mu, term.hedge);
      }
      if (term.negated) {
        mu = fuzzyNot(mu);
      }
      combined = rule.aggregator === 'and' ? fuzzyAnd(combined, mu) : fuzzyOr(combined, mu);
      if ((rule.aggregator === 'and' && combined === 0) || (rule.aggregator === 'or' && combined === FIXED_SCALE)) {
        break;
      }
    }

    if (isTbdSentinel(combined)) {
      tbdBlockedRules.push(rule.id);
      continue;
    }

    const weightMilli = clampMilli(rule.weightMilli ?? FIXED_SCALE);
    const effectiveFire = fxMul(combined, weightMilli);
    if (effectiveFire > 0) {
      const outClamped = clampMilli(rule.outputMilli);
      activeRules.push({ ruleId: rule.id, firingMilli: effectiveFire, outputMilli: outClamped });
      weightedSum += effectiveFire * outClamped;
      totalWeight += effectiveFire;
    }
  }

  if (totalWeight === 0) {
    const crispMilli = tbdBlockedRules.length > 0 ? TBD_SENTINEL : 0;
    return {
      crispMilli,
      linguisticLabel: milliToLinguisticLabel(crispMilli),
      activeRules,
      tbdBlockedRules,
    };
  }

  const crispMilli = clampMilli(Math.floor(weightedSum / totalWeight));
  return {
    crispMilli,
    linguisticLabel: milliToLinguisticLabel(crispMilli),
    activeRules,
    tbdBlockedRules,
  };
}
