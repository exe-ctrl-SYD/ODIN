// @target: /packages/core/src/sim/planetary/constraintDebt.ts [new file] | @lang: typescript | @theory: Constraint Satisfaction & Epistemic Hygiene
// @intent: Opt-in pure integer ConstraintDebt / LoreDebt engine ported from LoreEngine's simulation_engine.py, covering both planetary physics Goldilocks bounds and Heimdall-safe epistemic domain checks.

import { TBD_SENTINEL, isTbdSentinel } from '../../kernel/fixedMath';
import { compareCodeUnit } from '../../kernel/fixedMath';

export type ViolationDirection = 'low' | 'high';
export type AnomalySeverity = 'warning' | 'critical';
export type ConstraintDomain = 'planetary' | 'epistemic';

export interface GoldilocksRangeMilli {
  readonly stat: string;
  readonly minMilli: number;
  readonly maxMilli: number;
  readonly unit: string;
  readonly domain: ConstraintDomain;
}

export interface AnomalyFlag {
  readonly stat: string;
  readonly domain: ConstraintDomain;
  readonly measuredValue: number;
  readonly minBound: number;
  readonly maxBound: number;
  readonly unit: string;
  readonly boundViolated: ViolationDirection;
  readonly severity: AnomalySeverity;
  readonly debtPointsMilli: number;
  readonly consequenceText: string;
  readonly resolverKeywords: readonly string[];
}

export interface ConstraintDebt {
  readonly anomalies: readonly AnomalyFlag[];
  readonly tbdStats: readonly string[];
  readonly hasDebt: boolean;
  readonly totalDebtMilli: number;
  readonly stabilityScoreMilli: number;
}

/** @deprecated Use `ConstraintDebt` instead. */
export type LoreDebt = ConstraintDebt;

export interface PlanetaryDebtMetrics {
  readonly surface_gravity_milli_g?: number | null;
  readonly surface_temp_mk?: number | null;
  readonly atmospheric_pressure_milli_atm?: number | null;
  readonly co2_ppm?: number | null;
}

export interface EpistemicDebtMetrics {
  readonly axiom_coherence_milli?: number | null;
  readonly contradiction_ratio_milli?: number | null;
  readonly provenance_coverage_milli?: number | null;
  readonly tbd_density_milli?: number | null;
}

export interface EpistemicCardInput {
  readonly id?: string;
  readonly title?: string;
  readonly boundary?: {
    readonly state?: string;
  } | null;
  readonly fields?: Record<string, unknown> | null;
  readonly provenance?: unknown;
  readonly contradicts?: readonly string[];
  readonly hasContradiction?: boolean;
  readonly axiomCoherenceMilli?: number;
}

/**
 * Physical Goldilocks windows scaled to pure integer units:
 * - surface_gravity_milli_g: 300..2500 (0.3..2.5 g)
 * - surface_temp_mk: 200_000..370_000 (200..370 K)
 * - atmospheric_pressure_milli_atm: 100..10_000 (0.1..10.0 atm)
 * - co2_ppm: 0..10_000 (0..1% CO2 by volume)
 */
export const PLANETARY_GOLDILOCKS_MILLI: Readonly<Record<string, GoldilocksRangeMilli>> = Object.freeze({
  surface_gravity_milli_g: Object.freeze({
    stat: 'surface_gravity_milli_g',
    minMilli: 300,
    maxMilli: 2500,
    unit: 'milli_g',
    domain: 'planetary',
  }),
  surface_temp_mk: Object.freeze({
    stat: 'surface_temp_mk',
    minMilli: 200_000,
    maxMilli: 370_000,
    unit: 'mK',
    domain: 'planetary',
  }),
  atmospheric_pressure_milli_atm: Object.freeze({
    stat: 'atmospheric_pressure_milli_atm',
    minMilli: 100,
    maxMilli: 10_000,
    unit: 'milli_atm',
    domain: 'planetary',
  }),
  co2_ppm: Object.freeze({
    stat: 'co2_ppm',
    minMilli: 0,
    maxMilli: 10_000,
    unit: 'ppm',
    domain: 'planetary',
  }),
});

/**
 * Domain-general epistemic Goldilocks windows in integer milli (0..1000).
 */
export const EPISTEMIC_GOLDILOCKS_MILLI: Readonly<Record<string, GoldilocksRangeMilli>> = Object.freeze({
  axiom_coherence_milli: Object.freeze({
    stat: 'axiom_coherence_milli',
    minMilli: 600,
    maxMilli: 1000,
    unit: 'milli',
    domain: 'epistemic',
  }),
  contradiction_ratio_milli: Object.freeze({
    stat: 'contradiction_ratio_milli',
    minMilli: 0,
    maxMilli: 150,
    unit: 'milli',
    domain: 'epistemic',
  }),
  provenance_coverage_milli: Object.freeze({
    stat: 'provenance_coverage_milli',
    minMilli: 500,
    maxMilli: 1000,
    unit: 'milli',
    domain: 'epistemic',
  }),
  tbd_density_milli: Object.freeze({
    stat: 'tbd_density_milli',
    minMilli: 0,
    maxMilli: 350,
    unit: 'milli',
    domain: 'epistemic',
  }),
});

function buildPrototypeSafeKeywords(): Record<string, readonly string[]> {
  const map: Record<string, readonly string[]> = Object.create(null);
  map.surface_gravity_milli_g = Object.freeze([
    'skeletal adaptation',
    'bone density',
    'physiological adaptation',
    'low gravity',
    'high gravity',
    'gravitational evolution',
  ]);
  map.surface_temp_mk = Object.freeze([
    'thermal adaptation',
    'thermophilic',
    'cryogenic metabolism',
    'cold adaptation',
    'heat adaptation',
    'biochemical adaptation',
  ]);
  map.atmospheric_pressure_milli_atm = Object.freeze([
    'pressure adaptation',
    'atmospheric suit',
    'sealed habitat',
    'decompression',
    'hyperbaric',
    'structural adaptation',
  ]);
  map.co2_ppm = Object.freeze([
    'respiratory adaptation',
    'co2 tolerance',
    'lung capacity',
    'botanical ecology',
    'atmospheric scrubbing',
    'hemoglobin affinity',
  ]);
  map.axiom_coherence_milli = Object.freeze([
    'axiom reconciliation',
    'constraint repair',
    'canonical revision',
    'consistency check',
    'invariant proof',
  ]);
  map.contradiction_ratio_milli = Object.freeze([
    'contradiction resolution',
    'dispute settled',
    'reconciled claim',
    'belief update',
    'source adjudication',
  ]);
  map.provenance_coverage_milli = Object.freeze([
    'source citation',
    'provenance attached',
    'primary evidence',
    'verified span',
    'audit trail',
  ]);
  map.tbd_density_milli = Object.freeze([
    'tbd resolved',
    'unknown filled',
    'evidence gathered',
    'open question closed',
    'measurement recorded',
  ]);
  return Object.freeze(map);
}

export const RESOLVER_KEYWORDS: Readonly<Record<string, readonly string[]>> = buildPrototypeSafeKeywords();

const WARNING_PENALTY_MILLI = 150;
const CRITICAL_PENALTY_MILLI = 300;

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getResolverKeywords(stat: string): readonly string[] {
  return hasOwn(RESOLVER_KEYWORDS, stat) ? RESOLVER_KEYWORDS[stat] : [];
}

function planetaryConsequenceText(stat: string, direction: ViolationDirection): string {
  if (stat === 'surface_gravity_milli_g') {
    if (direction === 'high') {
      return (
        'PHYSIOLOGICAL: Surface gravity exceeds 2.5 g. Vertebrate skeletons require ' +
        'fundamental architectural revision — denser bone matrix, shorter limbs, wider ' +
        'torso ratios. Cardiovascular systems must generate higher arterial pressure to ' +
        'perfuse extremities. Flight is energetically implausible for any organism above ' +
        'insect scale.'
      );
    }
    return (
      'PHYSIOLOGICAL: Surface gravity below 0.3 g. Without sufficient tidal pull, ' +
      'atmospheric bleed accelerates dramatically — this world is likely airless or ' +
      'trace-atmosphere within geological timescales unless a strong magnetosphere compensates. ' +
      'Long-term residents experience severe bone density loss and muscular atrophy.'
    );
  }
  if (stat === 'surface_temp_mk') {
    if (direction === 'high') {
      return (
        'BIOCHEMICAL: Surface temperature exceeds 370 K (97 C). Standard protein ' +
        'structures denature above 60-70 C; liquid water approaches boiling at 1 atm. ' +
        'Life here must be thermophilic or confined to subterranean/polar thermal habitats.'
      );
    }
    return (
      'BIOCHEMICAL: Surface temperature below 200 K (-73 C). Liquid water is frozen ' +
      'across most latitudes. Carbon-water biochemistry is suspended; colonists require ' +
      'heated pressure suits and enclosed thermal habitats.'
    );
  }
  if (stat === 'atmospheric_pressure_milli_atm') {
    if (direction === 'high') {
      return (
        'STRUCTURAL/ATMOSPHERIC: Atmospheric pressure exceeds 10 atm. Nitrogen narcosis ' +
        'becomes a concern above 3 atm and oxygen partial pressure becomes toxic above ' +
        '0.5 atm. Organisms require heavy structural reinforcement.'
      );
    }
    return (
      'STRUCTURAL/ATMOSPHERIC: Atmospheric pressure below 0.1 atm. Gas exchange across ' +
      'respiratory membranes fails and liquid water cannot persist stably at the surface. ' +
      'Sealed pressurized habitats are required.'
    );
  }
  if (stat === 'co2_ppm') {
    return (
      'BOTANICAL/RESPIRATORY: CO2 fraction exceeds 1% (10000 ppm) by volume. Sustained ' +
      'concentrations above 0.5% degrade mammalian cognition; above 5% is lethal. ' +
      'Photosynthetic biomass thrives; inhabitants need scrubbing or respiratory adaptations.'
    );
  }
  return `CONSTRAINT_DEBT: Planetary metric ${stat} violated ${direction} bound.`;
}

function epistemicConsequenceText(stat: string, direction: ViolationDirection): string {
  if (stat === 'axiom_coherence_milli') {
    return (
      'EPISTEMIC: Axiom coherence fell below threshold. Core invariants conflict with ' +
      'downstream assertions; reconcile foundational rules before promoting speculative branches.'
    );
  }
  if (stat === 'contradiction_ratio_milli') {
    return (
      'EPISTEMIC: Contradiction ratio exceeds threshold. Multiple claims oppose one another ' +
      'without adjudication; run hypothesis verification or cite decisive primary evidence.'
    );
  }
  if (stat === 'provenance_coverage_milli') {
    return (
      'EPISTEMIC: Provenance coverage fell below threshold. Too many active claims lack ' +
      'source spans or verifiable attribution; attach citations before treating as canon.'
    );
  }
  if (stat === 'tbd_density_milli') {
    return (
      'EPISTEMIC: [TBD] density exceeds threshold. Open unknowns dominate the active horizon; ' +
      'preserve [TBD] sentinels without coercing to zero and schedule targeted evidence gathering.'
    );
  }
  return `CONSTRAINT_DEBT: Epistemic metric ${stat} violated ${direction} bound.`;
}

export function isInGoldilocksBounds(range: GoldilocksRangeMilli, value: number): boolean {
  if (isTbdSentinel(value) || !Number.isFinite(value)) return false;
  const v = Math.trunc(value);
  return v >= range.minMilli && v <= range.maxMilli;
}

export function getGoldilocksViolation(
  range: GoldilocksRangeMilli,
  value: number,
): ViolationDirection | null {
  if (isTbdSentinel(value) || !Number.isFinite(value)) return null;
  const v = Math.trunc(value);
  if (v < range.minMilli) return 'low';
  if (v > range.maxMilli) return 'high';
  return null;
}

/**
 * Pure integer habitability/stability index in [0, 1000] milli.
 * 1000 = zero debt; -300 per critical anomaly, -150 per warning anomaly.
 */
export function computeHabitabilityScoreMilli(anomalies: readonly AnomalyFlag[]): number {
  let penalty = 0;
  for (let i = 0; i < anomalies.length; i += 1) {
    penalty += anomalies[i].severity === 'critical' ? CRITICAL_PENALTY_MILLI : WARNING_PENALTY_MILLI;
  }
  const score = 1000 - penalty;
  return score < 0 ? 0 : score > 1000 ? 1000 : score;
}

export type ConsequenceFormatter = (
  stat: string,
  direction: ViolationDirection,
  range: GoldilocksRangeMilli,
) => string;

function defaultConsequence(
  stat: string,
  direction: ViolationDirection,
  range: GoldilocksRangeMilli,
): string {
  return range.domain === 'epistemic'
    ? epistemicConsequenceText(stat, direction)
    : planetaryConsequenceText(stat, direction);
}

/**
 * Deterministic Goldilocks anomaly checker.
 * Iterates stats in ascending UTF-16 code-unit order.
 * Preserves TBD_SENTINEL / null / undefined in `tbdStats` without coercing to 0.
 */
export function checkGoldilocksAnomalies(
  measurements: Readonly<Record<string, number | null | undefined>>,
  ranges: Readonly<Record<string, GoldilocksRangeMilli>>,
  consequenceFn: ConsequenceFormatter = defaultConsequence,
): ConstraintDebt {
  const keys = Object.keys(ranges).sort(compareCodeUnit);
  const anomalies: AnomalyFlag[] = [];
  const tbdStats: string[] = [];
  let totalDebtMilli = 0;

  for (let i = 0; i < keys.length; i += 1) {
    const stat = keys[i];
    const range = ranges[stat];
    const raw = hasOwn(measurements, stat) ? measurements[stat] : undefined;

    if (raw === undefined || raw === null || isTbdSentinel(raw) || !Number.isFinite(raw)) {
      tbdStats.push(stat);
      continue;
    }

    const measuredValue = Math.trunc(raw);
    const direction = getGoldilocksViolation(range, measuredValue);
    if (direction === null) continue;

    const isCritical =
      direction === 'high'
        ? measuredValue > range.maxMilli * 2
        : measuredValue * 2 < range.minMilli;
    const severity: AnomalySeverity = isCritical ? 'critical' : 'warning';
    const debtPointsMilli = isCritical ? CRITICAL_PENALTY_MILLI : WARNING_PENALTY_MILLI;
    totalDebtMilli += debtPointsMilli;

    anomalies.push({
      stat,
      domain: range.domain,
      measuredValue,
      minBound: range.minMilli,
      maxBound: range.maxMilli,
      unit: range.unit,
      boundViolated: direction,
      severity,
      debtPointsMilli,
      consequenceText: consequenceFn(stat, direction, range),
      resolverKeywords: getResolverKeywords(stat),
    });
  }

  return {
    anomalies,
    tbdStats,
    hasDebt: anomalies.length > 0,
    totalDebtMilli,
    stabilityScoreMilli: computeHabitabilityScoreMilli(anomalies),
  };
}

export function checkPlanetaryConstraintDebt(metrics: PlanetaryDebtMetrics): ConstraintDebt {
  const table: Record<string, number | null | undefined> = Object.create(null);
  table.surface_gravity_milli_g = metrics.surface_gravity_milli_g;
  table.surface_temp_mk = metrics.surface_temp_mk;
  table.atmospheric_pressure_milli_atm = metrics.atmospheric_pressure_milli_atm;
  table.co2_ppm = metrics.co2_ppm;
  return checkGoldilocksAnomalies(table, PLANETARY_GOLDILOCKS_MILLI, planetaryConsequenceText);
}

export function checkEpistemicConstraintDebt(metrics: EpistemicDebtMetrics): ConstraintDebt {
  const table: Record<string, number | null | undefined> = Object.create(null);
  table.axiom_coherence_milli = metrics.axiom_coherence_milli;
  table.contradiction_ratio_milli = metrics.contradiction_ratio_milli;
  table.provenance_coverage_milli = metrics.provenance_coverage_milli;
  table.tbd_density_milli = metrics.tbd_density_milli;
  return checkGoldilocksAnomalies(table, EPISTEMIC_GOLDILOCKS_MILLI, epistemicConsequenceText);
}

function isTbdString(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed === '[TBD]' || trimmed.startsWith('[TBD:');
}

/**
 * Evaluates epistemic constraint debt across a collection of cards.
 * Enforces Heimdall sealed-boundary isolation: cards with `boundary.state === 'sealed'`
 * are completely skipped unless `observerRole === 'creator'`, ensuring sealed titles,
 * fields, contradictions, and [TBD] counts never leak into metrics or consequence text.
 */
export function evaluateCardsEpistemicDebt(
  cards: readonly EpistemicCardInput[],
  observerRole = 'external',
): ConstraintDebt & { readonly visibleCardCount: number; readonly maskedSealedCount: number } {
  const isCreator = observerRole === 'creator';
  let visibleCardCount = 0;
  let maskedSealedCount = 0;
  let contradictionCards = 0;
  let provenanceCards = 0;
  let totalFields = 0;
  let tbdFields = 0;
  let coherenceSum = 0;
  let coherenceCount = 0;

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    if (!card) continue;
    if (!isCreator && card.boundary?.state === 'sealed') {
      maskedSealedCount += 1;
      continue;
    }

    visibleCardCount += 1;
    if (
      card.hasContradiction === true ||
      (Array.isArray(card.contradicts) && card.contradicts.length > 0)
    ) {
      contradictionCards += 1;
    }

    const fields = card.fields && typeof card.fields === 'object' ? card.fields : null;
    const hasCardProvenance =
      Boolean(card.provenance) ||
      Boolean(fields && (hasOwn(fields, 'source_doc') || hasOwn(fields, 'provenance') || hasOwn(fields, 'source_span')));
    if (hasCardProvenance) {
      provenanceCards += 1;
    }

    if (typeof card.axiomCoherenceMilli === 'number' && Number.isFinite(card.axiomCoherenceMilli) && !isTbdSentinel(card.axiomCoherenceMilli)) {
      const clamped = Math.max(0, Math.min(1000, Math.trunc(card.axiomCoherenceMilli)));
      coherenceSum += clamped;
      coherenceCount += 1;
    }

    if (fields) {
      const fieldKeys = Object.keys(fields);
      for (let j = 0; j < fieldKeys.length; j += 1) {
        const val = fields[fieldKeys[j]];
        totalFields += 1;
        if ((typeof val === 'number' && isTbdSentinel(val)) || isTbdString(val)) {
          tbdFields += 1;
        }
      }
    }
  }

  const metrics: EpistemicDebtMetrics = {
    axiom_coherence_milli:
      visibleCardCount === 0
        ? TBD_SENTINEL
        : coherenceCount > 0
          ? Math.floor(coherenceSum / coherenceCount)
          : Math.max(0, 1000 - Math.floor((contradictionCards * 1000) / visibleCardCount)),
    contradiction_ratio_milli:
      visibleCardCount === 0 ? TBD_SENTINEL : Math.floor((contradictionCards * 1000) / visibleCardCount),
    provenance_coverage_milli:
      visibleCardCount === 0 ? TBD_SENTINEL : Math.floor((provenanceCards * 1000) / visibleCardCount),
    tbd_density_milli:
      totalFields === 0 ? (visibleCardCount === 0 ? TBD_SENTINEL : 0) : Math.floor((tbdFields * 1000) / totalFields),
  };

  const debt = checkEpistemicConstraintDebt(metrics);
  return {
    ...debt,
    visibleCardCount,
    maskedSealedCount,
  };
}

/**
 * Checks whether a resolution note contains any case-insensitive resolver keyword for the anomaly.
 */
export function canResolveAnomaly(flag: AnomalyFlag, resolutionText: string): boolean {
  if (typeof resolutionText !== 'string' || resolutionText.trim().length === 0) return false;
  const lower = resolutionText.toLowerCase();
  for (let i = 0; i < flag.resolverKeywords.length; i += 1) {
    if (lower.includes(flag.resolverKeywords[i].toLowerCase())) {
      return true;
    }
  }
  return false;
}
