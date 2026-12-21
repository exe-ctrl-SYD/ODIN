// @target: /packages/core/src/sim/planetary/equilibrium.ts [new file] | @lang: typescript | @theory: Fixed-Point Astrophysics & Equilibrium Stability
// @intent: Opt-in pure BigInt/integer-milli Goldilocks equilibrium solver (Stefan-Boltzmann, greenhouse, mass-radius, gravity, pressure, habitable zone & sensitivity deltas) ported from LoreEngine's simulation_engine.py.

import { floorDivBig, isqrtBig } from '../../kernel/fixedMath';
import { openStream } from '../../rng/stream';
import {
  type ConstraintDebt,
  checkPlanetaryConstraintDebt,
} from './constraintDebt';

export type StellarClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';
export type StabilityBand = 'optimal' | 'habitable' | 'marginal' | 'hostile';

export interface StellarClassParamsMilli {
  readonly luminosityMilli: number;
  readonly effectiveTempMk: number;
  readonly massSolarMilli: number;
}

export const EARTH_ALBEDO_MILLI = 306 as const;
export const EARTH_CO2_PPM = 400 as const;
export const EARTH_CH4_PPM = 2 as const;
export const GREENHOUSE_CAP_MK = 200_000 as const;

const MICRO = 1_000_000n;
const MILLI = 1000n;
const Q_BITS = 30n;
const Q_ONE = 1n << Q_BITS;

/**
 * Pure BigInt root table: ROOT_TABLE_Q30[k] = floor(2^(1/2^(k+1)) * 2^30)
 * Computed deterministically with iterated isqrtBig — zero floating-point math.
 */
const ROOT_TABLE_Q30: readonly bigint[] = (() => {
  const table: bigint[] = [];
  let prev = 2n * Q_ONE;
  for (let k = 0; k < 30; k += 1) {
    prev = isqrtBig(prev * Q_ONE);
    table.push(prev);
  }
  return table;
})();

/**
 * Deterministic fixed-point base-2 logarithm: floor(log2(valueMicro / 1e6) * 1e6).
 * Requires valueMicro > 0n.
 */
export function fxLog2Micro(valueMicro: bigint): bigint {
  if (valueMicro <= 0n) {
    throw new Error('fxLog2Micro requires a strictly positive input');
  }
  let x = valueMicro;
  let intPart = 0n;
  while (x >= 2n * MICRO) {
    x >>= 1n;
    intPart += 1n;
  }
  while (x < MICRO) {
    x <<= 1n;
    intPart -= 1n;
  }

  let xQ = (x * Q_ONE) / MICRO;
  let fracQ = 0n;
  for (let b = 29; b >= 0; b -= 1) {
    xQ = (xQ * xQ) / Q_ONE;
    if (xQ >= 2n * Q_ONE) {
      fracQ |= 1n << BigInt(b);
      xQ >>= 1n;
    }
  }
  return intPart * MICRO + (fracQ * MICRO) / Q_ONE;
}

/**
 * Deterministic fixed-point base-2 exponential: floor(2^(expMicro / 1e6) * 1e6).
 * Clamps integer exponent to [-60, 60] to prevent unbounded BigInt shifts.
 */
export function fxExp2Micro(expMicro: bigint): bigint {
  let intPart = floorDivBig(expMicro, MICRO);
  if (intPart > 60n) intPart = 60n;
  if (intPart < -60n) intPart = -60n;
  const remMicro = expMicro - intPart * MICRO;
  const remQ = remMicro > 0n ? (remMicro * Q_ONE) / MICRO : 0n;

  let res = Q_ONE;
  for (let k = 0; k < 30; k += 1) {
    const bit = 1n << BigInt(29 - k);
    if ((remQ & bit) !== 0n) {
      res = (res * ROOT_TABLE_Q30[k]) / Q_ONE;
    }
  }

  if (intPart >= 0n) {
    res <<= intPart;
  } else {
    res >>= -intPart;
  }
  return (res * MICRO) / Q_ONE;
}

/**
 * Deterministic integer milli power: (baseMilli / 1000)^(expMilli / 1000) scaled to milli.
 */
export function fxPowMilli(baseMilli: number, expMilli: number): number {
  const b = Math.trunc(baseMilli);
  const e = Math.trunc(expMilli);
  if (b <= 0) {
    if (b === 0 && e > 0) return 0;
    throw new Error('fxPowMilli requires a positive baseMilli');
  }
  if (e === 0 || b === 1000) return 1000;
  const log2Base = fxLog2Micro(BigInt(b) * MILLI);
  const prodMicro = floorDivBig(log2Base * BigInt(e), MILLI);
  const powMicro = fxExp2Micro(prodMicro);
  return Number(floorDivBig(powMicro, MILLI));
}

/**
 * Deterministic integer milli square root: floor(sqrt(valueMilli / 1000) * 1000).
 */
export function fxSqrtMilli(valueMilli: number): number {
  const v = Math.trunc(valueMilli);
  if (v < 0 || !Number.isFinite(v)) {
    throw new Error('fxSqrtMilli requires a non-negative finite integer');
  }
  return Number(isqrtBig(BigInt(v) * MILLI));
}

/**
 * Deterministic integer milli fourth root: floor((valueMilli / 1000)^0.25 * 1000).
 */
export function fxFourthRootMilli(valueMilli: number): number {
  const v = Math.trunc(valueMilli);
  if (v < 0 || !Number.isFinite(v)) {
    throw new Error('fxFourthRootMilli requires a non-negative finite integer');
  }
  if (v === 0) return 0;
  // Scale by 10^21 so double isqrt yields micro-units (10^6), then floor to milli.
  const micro = isqrtBig(isqrtBig(BigInt(v) * 1_000_000_000_000_000_000_000n));
  return Number(floorDivBig(micro, MILLI));
}

function fxFourthRootMicro(valueMilli: number): bigint {
  const v = BigInt(Math.trunc(valueMilli));
  if (v <= 0n) return 0n;
  return isqrtBig(isqrtBig(v * 1_000_000_000_000_000_000_000n));
}

function fxSqrtMicro(valueMilli: number): bigint {
  const v = BigInt(Math.trunc(valueMilli));
  if (v <= 0n) return 0n;
  return isqrtBig(v * 1_000_000_000n);
}

/**
 * Midpoint stellar class parameters scaled to integer milli/mK units.
 * Mirrors `_STELLAR_PARAMS` in simulation_engine.py.
 */
export const STELLAR_CLASS_PARAMS_MILLI: Readonly<Record<StellarClass, StellarClassParamsMilli>> =
  Object.freeze({
    O: Object.freeze({ luminosityMilli: 150_000_000, effectiveTempMk: 40_000_000, massSolarMilli: 30_000 }),
    B: Object.freeze({ luminosityMilli: 1_000_000, effectiveTempMk: 20_000_000, massSolarMilli: 7_000 }),
    A: Object.freeze({ luminosityMilli: 25_000, effectiveTempMk: 8_500_000, massSolarMilli: 1_900 }),
    F: Object.freeze({ luminosityMilli: 3_500, effectiveTempMk: 6_500_000, massSolarMilli: 1_300 }),
    G: Object.freeze({ luminosityMilli: 1_000, effectiveTempMk: 5_778_000, massSolarMilli: 1_000 }),
    K: Object.freeze({ luminosityMilli: 200, effectiveTempMk: 4_500_000, massSolarMilli: 700 }),
    M: Object.freeze({ luminosityMilli: 10, effectiveTempMk: 3_000_000, massSolarMilli: 300 }),
  });

function assertPositiveInt(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be finite and positive`);
  }
  const t = Math.trunc(value);
  if (t <= 0) {
    throw new Error(`${label} must be at least 1`);
  }
  return t;
}

function assertNonNegativeInt(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`);
  }
  return Math.trunc(value);
}

/**
 * Empirical mass-radius relation in milli Earth units:
 * - Rocky (M <= 10 M_Earth): R = M^0.27
 * - Gas/transition (M > 10 M_Earth): R = 10^0.27 + 0.5 * (M - 10)^0.15
 */
export function computeRadiusFromMassMilli(massEarthMilli: number): number {
  const m = assertPositiveInt(massEarthMilli, 'massEarthMilli');
  if (m <= 10_000) {
    return fxPowMilli(m, 270);
  }
  const base = fxPowMilli(10_000, 270);
  const excess = fxPowMilli(m - 10_000, 150);
  return base + Math.floor(excess / 2);
}

/**
 * Surface gravity in milli-g: g = M_earth / R_earth^2 (1.0 M_Earth, 1.0 R_Earth -> 1000 milli_g).
 */
export function computeSurfaceGravityMilliG(
  massEarthMilli: number,
  radiusEarthMilli: number,
): number {
  const m = assertPositiveInt(massEarthMilli, 'massEarthMilli');
  const r = assertPositiveInt(radiusEarthMilli, 'radiusEarthMilli');
  const num = BigInt(m) * 1_000_000n;
  const denom = BigInt(r) * BigInt(r);
  return Number(floorDivBig(num, denom));
}

/**
 * Stefan-Boltzmann + inverse-square equilibrium temperature in integer milli-Kelvin (mK):
 * T_eq = 278_500 * L^0.25 * (1 - A)^0.25 / sqrt(a)
 */
export function computeEquilibriumTempMk(
  luminosityMilli: number,
  orbitalRadiusMilliAu: number,
  albedoMilli: number = EARTH_ALBEDO_MILLI,
): number {
  const l = assertPositiveInt(luminosityMilli, 'luminosityMilli');
  const a = assertPositiveInt(orbitalRadiusMilliAu, 'orbitalRadiusMilliAu');
  if (!Number.isFinite(albedoMilli)) {
    throw new Error('albedoMilli must be finite');
  }
  const clampedAlbedo = Math.max(50, Math.min(900, Math.trunc(albedoMilli)));
  const oneMinusA = 1000 - clampedAlbedo;

  const lQuarterMicro = fxFourthRootMicro(l);
  const aReflectQuarterMicro = fxFourthRootMicro(oneMinusA);
  const sqrtDistMicro = fxSqrtMicro(a);

  const num = 278_500n * lQuarterMicro * aReflectQuarterMicro;
  const denom = sqrtDistMicro * MICRO;
  if (denom === 0n) return 0;
  return Number(floorDivBig(num, denom));
}

/**
 * Greenhouse warming in integer milli-Kelvin (mK).
 * Mirrors simulation_engine.py:
 *   co2_warming = 33 K * ln(1 + co2 / 0.0004) / ln(2) = 33_000 mK * log2(1 + co2Ppm / 400)
 *   ch4_warming = 5 K * ch4 / 0.000002 = 5_000 mK * ch4Ppm / 2
 * Capped at 200_000 mK (200 K).
 */
export function computeGreenhouseWarmingMk(co2Ppm: number, ch4Ppm: number): number {
  const co2 = assertNonNegativeInt(co2Ppm, 'co2Ppm');
  const ch4 = assertNonNegativeInt(ch4Ppm, 'ch4Ppm');

  let co2WarmingMk = 0n;
  if (co2 > 0) {
    // 1 + co2 / 400 in micro-units = 1_000_000 + floor(co2 * 1_000_000 / 400)
    const ratioMicro = MICRO + floorDivBig(BigInt(co2) * MICRO, BigInt(EARTH_CO2_PPM));
    const log2Micro = fxLog2Micro(ratioMicro);
    co2WarmingMk = floorDivBig(33_000n * log2Micro, MICRO);
  }
  const ch4WarmingMk = floorDivBig(5_000n * BigInt(ch4), BigInt(EARTH_CH4_PPM));
  const total = co2WarmingMk + ch4WarmingMk;
  return total > BigInt(GREENHOUSE_CAP_MK) ? GREENHOUSE_CAP_MK : Number(total);
}

/**
 * Atmospheric pressure in milli-atm:
 * P = sqrt(mass_earth) * volatile_fraction * surface_gravity_g
 */
export function computeAtmosphericPressureMilliAtm(
  massEarthMilli: number,
  surfaceGravityMilliG: number,
  volatileFractionMilli: number,
): number {
  const m = assertPositiveInt(massEarthMilli, 'massEarthMilli');
  const g = assertNonNegativeInt(surfaceGravityMilliG, 'surfaceGravityMilliG');
  const v = assertNonNegativeInt(volatileFractionMilli, 'volatileFractionMilli');
  const sqrtMassMilli = BigInt(fxSqrtMilli(m));
  return Number(floorDivBig(sqrtMassMilli * BigInt(v) * BigInt(g), 1_000_000n));
}

/**
 * Conservative habitable zone bounds in milli-AU (Kopparapu et al. 2013 simplified):
 * inner = 0.75 * sqrt(L), outer = 1.77 * sqrt(L)
 */
export function computeHabitableZoneMilliAu(luminosityMilli: number): {
  readonly innerMilliAu: number;
  readonly outerMilliAu: number;
} {
  const l = assertPositiveInt(luminosityMilli, 'luminosityMilli');
  const sqrtL = BigInt(fxSqrtMilli(l));
  return {
    innerMilliAu: Number(floorDivBig(750n * sqrtL, MILLI)),
    outerMilliAu: Number(floorDivBig(1770n * sqrtL, MILLI)),
  };
}

export interface PlanetaryEquilibriumInput {
  readonly massEarthMilli: number;
  readonly orbitalRadiusMilliAu: number;
  readonly luminosityMilli: number;
  readonly albedoMilli?: number;
  readonly co2Ppm?: number;
  readonly ch4Ppm?: number;
  readonly volatileFractionMilli?: number;
}

export interface PlanetaryEquilibriumResult {
  readonly massEarthMilli: number;
  readonly radiusEarthMilli: number;
  readonly orbitalRadiusMilliAu: number;
  readonly luminosityMilli: number;
  readonly albedoMilli: number;
  readonly co2Ppm: number;
  readonly ch4Ppm: number;
  readonly volatileFractionMilli: number;
  readonly surfaceGravityMilliG: number;
  readonly equilibriumTempMk: number;
  readonly greenhouseWarmingMk: number;
  readonly surfaceTempMk: number;
  readonly atmosphericPressureMilliAtm: number;
  readonly habitableZoneInnerMilliAu: number;
  readonly habitableZoneOuterMilliAu: number;
  readonly inHabitableZone: boolean;
  readonly constraintDebt: ConstraintDebt;
  readonly stabilityScoreMilli: number;
  readonly isHabitable: boolean;
  readonly stabilityBand: StabilityBand;
}

export function evaluatePlanetaryEquilibrium(
  input: PlanetaryEquilibriumInput,
): PlanetaryEquilibriumResult {
  const massEarthMilli = assertPositiveInt(input.massEarthMilli, 'massEarthMilli');
  const orbitalRadiusMilliAu = assertPositiveInt(
    input.orbitalRadiusMilliAu,
    'orbitalRadiusMilliAu',
  );
  const luminosityMilli = assertPositiveInt(input.luminosityMilli, 'luminosityMilli');
  const albedoRaw = input.albedoMilli ?? EARTH_ALBEDO_MILLI;
  if (!Number.isFinite(albedoRaw)) {
    throw new Error('albedoMilli must be finite');
  }
  const albedoMilli = Math.max(50, Math.min(900, Math.trunc(albedoRaw)));
  const co2Ppm = assertNonNegativeInt(input.co2Ppm ?? EARTH_CO2_PPM, 'co2Ppm');
  const ch4Ppm = assertNonNegativeInt(input.ch4Ppm ?? EARTH_CH4_PPM, 'ch4Ppm');
  const volatileFractionMilli = assertNonNegativeInt(
    input.volatileFractionMilli ?? 800,
    'volatileFractionMilli',
  );

  const radiusEarthMilli = computeRadiusFromMassMilli(massEarthMilli);
  const surfaceGravityMilliG = computeSurfaceGravityMilliG(massEarthMilli, radiusEarthMilli);
  const equilibriumTempMk = computeEquilibriumTempMk(
    luminosityMilli,
    orbitalRadiusMilliAu,
    albedoMilli,
  );
  const greenhouseWarmingMk = computeGreenhouseWarmingMk(co2Ppm, ch4Ppm);
  const surfaceTempMk = equilibriumTempMk + greenhouseWarmingMk;
  const atmosphericPressureMilliAtm = computeAtmosphericPressureMilliAtm(
    massEarthMilli,
    surfaceGravityMilliG,
    volatileFractionMilli,
  );

  const hz = computeHabitableZoneMilliAu(luminosityMilli);
  const inHabitableZone =
    orbitalRadiusMilliAu >= hz.innerMilliAu && orbitalRadiusMilliAu <= hz.outerMilliAu;

  const constraintDebt = checkPlanetaryConstraintDebt({
    surface_gravity_milli_g: surfaceGravityMilliG,
    surface_temp_mk: surfaceTempMk,
    atmospheric_pressure_milli_atm: atmosphericPressureMilliAtm,
    co2_ppm: co2Ppm,
  });

  const stabilityScoreMilli = constraintDebt.stabilityScoreMilli;
  const hasCritical = constraintDebt.anomalies.some((a) => a.severity === 'critical');
  const isHabitable = !hasCritical && stabilityScoreMilli >= 700;

  let stabilityBand: StabilityBand;
  if (stabilityScoreMilli === 1000 && inHabitableZone) {
    stabilityBand = 'optimal';
  } else if (stabilityScoreMilli >= 700) {
    stabilityBand = 'habitable';
  } else if (stabilityScoreMilli >= 400) {
    stabilityBand = 'marginal';
  } else {
    stabilityBand = 'hostile';
  }

  return {
    massEarthMilli,
    radiusEarthMilli,
    orbitalRadiusMilliAu,
    luminosityMilli,
    albedoMilli,
    co2Ppm,
    ch4Ppm,
    volatileFractionMilli,
    surfaceGravityMilliG,
    equilibriumTempMk,
    greenhouseWarmingMk,
    surfaceTempMk,
    atmosphericPressureMilliAtm,
    habitableZoneInnerMilliAu: hz.innerMilliAu,
    habitableZoneOuterMilliAu: hz.outerMilliAu,
    inHabitableZone,
    constraintDebt,
    stabilityScoreMilli,
    isHabitable,
    stabilityBand,
  };
}

export interface EquilibriumPerturbation {
  readonly deltaCo2Ppm?: number;
  readonly deltaCh4Ppm?: number;
  readonly deltaAlbedoMilli?: number;
  readonly deltaLuminosityMilli?: number;
}

export interface EquilibriumSensitivityDelta {
  readonly baseline: PlanetaryEquilibriumResult;
  readonly perturbed: PlanetaryEquilibriumResult;
  readonly deltaEquilibriumTempMk: number;
  readonly deltaGreenhouseWarmingMk: number;
  readonly deltaSurfaceTempMk: number;
  readonly deltaPressureMilliAtm: number;
  readonly deltaStabilityScoreMilli: number;
  readonly bandChanged: boolean;
}

export function computeEquilibriumSensitivity(
  baseInput: PlanetaryEquilibriumInput,
  perturbations: EquilibriumPerturbation,
): EquilibriumSensitivityDelta {
  const baseline = evaluatePlanetaryEquilibrium(baseInput);
  const nextCo2 = Math.max(0, baseline.co2Ppm + Math.trunc(perturbations.deltaCo2Ppm ?? 0));
  const nextCh4 = Math.max(0, baseline.ch4Ppm + Math.trunc(perturbations.deltaCh4Ppm ?? 0));
  const nextAlbedo = Math.max(
    50,
    Math.min(900, baseline.albedoMilli + Math.trunc(perturbations.deltaAlbedoMilli ?? 0)),
  );
  const nextLum = Math.max(
    1,
    baseline.luminosityMilli + Math.trunc(perturbations.deltaLuminosityMilli ?? 0),
  );

  const perturbed = evaluatePlanetaryEquilibrium({
    massEarthMilli: baseline.massEarthMilli,
    orbitalRadiusMilliAu: baseline.orbitalRadiusMilliAu,
    luminosityMilli: nextLum,
    albedoMilli: nextAlbedo,
    co2Ppm: nextCo2,
    ch4Ppm: nextCh4,
    volatileFractionMilli: baseline.volatileFractionMilli,
  });

  return {
    baseline,
    perturbed,
    deltaEquilibriumTempMk: perturbed.equilibriumTempMk - baseline.equilibriumTempMk,
    deltaGreenhouseWarmingMk: perturbed.greenhouseWarmingMk - baseline.greenhouseWarmingMk,
    deltaSurfaceTempMk: perturbed.surfaceTempMk - baseline.surfaceTempMk,
    deltaPressureMilliAtm:
      perturbed.atmosphericPressureMilliAtm - baseline.atmosphericPressureMilliAtm,
    deltaStabilityScoreMilli: perturbed.stabilityScoreMilli - baseline.stabilityScoreMilli,
    bandChanged: perturbed.stabilityBand !== baseline.stabilityBand,
  };
}

export interface PlanetaryProfileInput {
  readonly name: string;
  readonly seed: string | number;
  readonly massEarthMilli?: number;
  readonly orbitalRadiusMilliAu?: number;
  readonly stellarLuminosityMilli?: number;
  readonly stellarClass?: StellarClass;
  readonly albedoMilli?: number;
  readonly volatileFractionMilli?: number;
  readonly n2Seed?: number;
  readonly o2Seed?: number;
  readonly co2Seed?: number;
  readonly ch4Seed?: number;
  readonly h2oSeed?: number;
}

export interface PlanetaryProfileResult extends PlanetaryEquilibriumResult {
  readonly name: string;
  readonly seed: string;
  readonly stellarClass: StellarClass;
  readonly compositionPpm: Readonly<Record<string, number>>;
}

function normalizeCompositionPpm(
  n2Seed: number,
  o2Seed: number,
  co2Seed: number,
  ch4Seed: number,
  h2oSeed: number,
): Record<string, number> {
  const n2 = assertNonNegativeInt(n2Seed, 'n2Seed');
  const o2 = assertNonNegativeInt(o2Seed, 'o2Seed');
  const co2 = assertNonNegativeInt(co2Seed, 'co2Seed');
  const ch4 = assertNonNegativeInt(ch4Seed, 'ch4Seed');
  const h2o = assertNonNegativeInt(h2oSeed, 'h2oSeed');
  const total = BigInt(n2) + BigInt(o2) + BigInt(co2) + BigInt(ch4) + BigInt(h2o);
  if (total === 0n) {
    return { N2: 1_000_000, O2: 0, CO2: 0, CH4: 0, H2O: 0 };
  }
  const n2Ppm = Number(floorDivBig(BigInt(n2) * MICRO, total));
  const o2Ppm = Number(floorDivBig(BigInt(o2) * MICRO, total));
  const co2Ppm = Number(floorDivBig(BigInt(co2) * MICRO, total));
  const ch4Ppm = Number(floorDivBig(BigInt(ch4) * MICRO, total));
  const h2oPpm = 1_000_000 - (n2Ppm + o2Ppm + co2Ppm + ch4Ppm);
  return { N2: n2Ppm, O2: o2Ppm, CO2: co2Ppm, CH4: ch4Ppm, H2O: h2oPpm };
}

/**
 * Generates a full deterministic planetary profile using ODIN's seeded RNG stream
 * (`openStream`) for albedo jitter when `albedoMilli` is omitted.
 */
export function generatePlanetaryProfile(input: PlanetaryProfileInput): PlanetaryProfileResult {
  const stellarClass: StellarClass = input.stellarClass ?? 'G';
  const defaultLum = STELLAR_CLASS_PARAMS_MILLI[stellarClass].luminosityMilli;
  const rng = openStream(input.seed, 'planetary:equilibrium', input.name);

  // Albedo jitter in [-100, +100] milli around EARTH_ALBEDO_MILLI (306)
  const albedoMilli =
    input.albedoMilli !== undefined
      ? Math.max(50, Math.min(900, Math.trunc(input.albedoMilli)))
      : Math.max(50, Math.min(900, EARTH_ALBEDO_MILLI + rng.int(201) - 100));

  const compositionPpm = normalizeCompositionPpm(
    input.n2Seed ?? 780_000,
    input.o2Seed ?? 210_000,
    input.co2Seed ?? 400,
    input.ch4Seed ?? 2,
    input.h2oSeed ?? 10_000,
  );

  const result = evaluatePlanetaryEquilibrium({
    massEarthMilli: input.massEarthMilli ?? 1000,
    orbitalRadiusMilliAu: input.orbitalRadiusMilliAu ?? 1000,
    luminosityMilli: input.stellarLuminosityMilli ?? defaultLum,
    albedoMilli,
    co2Ppm: compositionPpm.CO2,
    ch4Ppm: compositionPpm.CH4,
    volatileFractionMilli: input.volatileFractionMilli ?? 800,
  });

  return {
    ...result,
    name: input.name,
    seed: String(input.seed),
    stellarClass,
    compositionPpm,
  };
}
