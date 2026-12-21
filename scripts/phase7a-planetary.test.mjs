// @target: /scripts/phase7a-planetary.test.mjs [new file] | @lang: javascript | @theory: Deterministic Fixed-Point Physics & Epistemic Hygiene
// @intent: Verify Phase 7A opt-in planetary, climate, and terrain physics modules: ConstraintDebt/LoreDebt, Goldilocks equilibrium & sensitivity deltas, Int32Array hydraulic belief erosion, Horn's 3x3 hillshade sightlines, true orographic rain shadows, replay parity, integer milli bounds, and zero Heimdall sealed leaks.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EPISTEMIC_GOLDILOCKS_MILLI,
  PLANETARY_GOLDILOCKS_MILLI,
  TBD_SENTINEL,
  canResolveAnomaly,
  checkEpistemicConstraintDebt,
  checkPlanetaryConstraintDebt,
  computeEquilibriumSensitivity,
  computeEquilibriumTempMk,
  computeGreenhouseWarmingMk,
  computeHabitableZoneMilliAu,
  computeHillshadeGridMilli,
  computeOrographicRainShadow,
  computeRadiusFromMassMilli,
  computeSurfaceGravityMilliG,
  cosDegMilli,
  evaluateCardsEpistemicDebt,
  evaluatePlanetaryEquilibrium,
  fxFourthRootMilli,
  fxPowMilli,
  fxSqrtMilli,
  generatePlanetaryProfile,
  mapRainShadowToEpistemicTbd,
  runHydraulicBeliefErosion,
  sinDegMilli,
} from '../packages/core/dist/index.js';

function assertAllIntegersInBounds(arr, min, max, label) {
  for (let i = 0; i < arr.length; i += 1) {
    const v = arr[i];
    assert.equal(Number.isInteger(v), true, `${label}[${i}] must be an integer, got ${v}`);
    assert.equal(v >= min && v <= max, true, `${label}[${i}]=${v} out of [${min}, ${max}]`);
  }
}

test('7A.1 ConstraintDebt / LoreDebt: Earth baseline, warning/critical bounds, [TBD] preservation & Heimdall isolation', () => {
  // Earth-like baseline -> zero debt, stability 1000
  const earthDebt = checkPlanetaryConstraintDebt({
    surface_gravity_milli_g: 1000,
    surface_temp_mk: 288_000,
    atmospheric_pressure_milli_atm: 1000,
    co2_ppm: 400,
  });
  assert.equal(earthDebt.hasDebt, false);
  assert.equal(earthDebt.anomalies.length, 0);
  assert.equal(earthDebt.tbdStats.length, 0);
  assert.equal(earthDebt.totalDebtMilli, 0);
  assert.equal(earthDebt.stabilityScoreMilli, 1000);

  // Warning vs critical severities & resolver keyword matching
  const extreme = checkPlanetaryConstraintDebt({
    surface_gravity_milli_g: 3000, // high warning (<= 2 * 2500)
    surface_temp_mk: 800_000, // high critical (> 2 * 370_000)
    atmospheric_pressure_milli_atm: 40, // low critical (40 * 2 < 100)
    co2_ppm: 15_000, // high warning (<= 2 * 10_000)
  });
  assert.equal(extreme.hasDebt, true);
  assert.equal(extreme.anomalies.length, 4);
  const byStat = new Map(extreme.anomalies.map((a) => [a.stat, a]));
  assert.equal(byStat.get('surface_gravity_milli_g').severity, 'warning');
  assert.equal(byStat.get('surface_temp_mk').severity, 'critical');
  assert.equal(byStat.get('atmospheric_pressure_milli_atm').severity, 'critical');
  assert.equal(byStat.get('co2_ppm').severity, 'warning');
  assert.equal(extreme.totalDebtMilli, 900);
  assert.equal(extreme.stabilityScoreMilli, 100);
  assert.equal(
    canResolveAnomaly(byStat.get('surface_gravity_milli_g'), 'Dense skeletal adaptation evolved'),
    true,
  );
  assert.equal(
    canResolveAnomaly(byStat.get('surface_gravity_milli_g'), 'Irrelevant note'),
    false,
  );
  for (const flag of extreme.anomalies) {
    assert.ok(flag.consequenceText.length > 20);
  }

  // TBD_SENTINEL must never coerce to 0 or fire false low-bound violations
  const withTbd = checkPlanetaryConstraintDebt({
    surface_gravity_milli_g: TBD_SENTINEL,
    surface_temp_mk: 290_000,
    atmospheric_pressure_milli_atm: null,
    co2_ppm: undefined,
  });
  assert.equal(withTbd.hasDebt, false);
  assert.equal(withTbd.anomalies.length, 0);
  assert.deepEqual(withTbd.tbdStats, [
    'atmospheric_pressure_milli_atm',
    'co2_ppm',
    'surface_gravity_milli_g',
  ]);
  assert.equal(withTbd.stabilityScoreMilli, 1000);

  // Epistemic Goldilocks ranges sanity
  assert.equal(PLANETARY_GOLDILOCKS_MILLI.co2_ppm.maxMilli, 10_000);
  assert.equal(EPISTEMIC_GOLDILOCKS_MILLI.axiom_coherence_milli.minMilli, 600);
  const badEpistemic = checkEpistemicConstraintDebt({
    axiom_coherence_milli: 200, // low critical (200 * 2 < 600)
    contradiction_ratio_milli: 250, // high warning
    provenance_coverage_milli: 800,
    tbd_density_milli: 100,
  });
  assert.equal(badEpistemic.hasDebt, true);
  assert.equal(badEpistemic.stabilityScoreMilli, 550);

  // Heimdall sealed boundary isolation: sealed contradictions/[TBD] never leak to external observers
  const cards = [
    {
      id: 'PUB-1',
      title: 'Public Ledger',
      boundary: { state: 'open' },
      provenance: { doc: 'public.md' },
      axiomCoherenceMilli: 900,
      fields: { note: 'verified' },
    },
    {
      id: 'SECRET-1',
      title: 'TOP_SECRET_OMEGA_TOKEN',
      boundary: { state: 'sealed' },
      hasContradiction: true,
      axiomCoherenceMilli: 0,
      fields: { secret_field: '[TBD:TOP_SECRET_OMEGA_TOKEN]', hidden: TBD_SENTINEL },
    },
  ];
  const extDebt = evaluateCardsEpistemicDebt(cards, 'external');
  assert.equal(extDebt.visibleCardCount, 1);
  assert.equal(extDebt.maskedSealedCount, 1);
  assert.equal(extDebt.hasDebt, false);
  assert.equal(extDebt.stabilityScoreMilli, 1000);
  assert.equal(JSON.stringify(extDebt).includes('TOP_SECRET_OMEGA_TOKEN'), false);

  const creatorDebt = evaluateCardsEpistemicDebt(cards, 'creator');
  assert.equal(creatorDebt.visibleCardCount, 2);
  assert.equal(creatorDebt.maskedSealedCount, 0);
  assert.equal(creatorDebt.hasDebt, true);
});

test('7A.2 Goldilocks equilibrium solver: pure BigInt fixed-point Earth baseline, sensitivity deltas & replay parity', () => {
  // Core fixed-point primitives
  assert.equal(fxSqrtMilli(1000), 1000);
  assert.equal(fxSqrtMilli(4000), 2000);
  assert.equal(fxFourthRootMilli(1000), 1000);
  assert.equal(fxFourthRootMilli(16_000), 2000);
  assert.equal(fxPowMilli(1000, 270), 1000);

  // Earth baseline checks
  assert.equal(computeRadiusFromMassMilli(1000), 1000);
  assert.equal(computeSurfaceGravityMilliG(1000, 1000), 1000);
  const tEq = computeEquilibriumTempMk(1000, 1000, 306);
  assert.ok(tEq >= 250_000 && tEq <= 258_000, `Unexpected Earth T_eq: ${tEq} mK`);
  const gh = computeGreenhouseWarmingMk(400, 2);
  assert.ok(gh >= 35_000 && gh <= 41_000, `Unexpected Earth greenhouse: ${gh} mK`);
  const hz = computeHabitableZoneMilliAu(1000);
  assert.deepEqual(hz, { innerMilliAu: 750, outerMilliAu: 1770 });

  const earth = evaluatePlanetaryEquilibrium({
    massEarthMilli: 1000,
    orbitalRadiusMilliAu: 1000,
    luminosityMilli: 1000,
    albedoMilli: 306,
    co2Ppm: 400,
    ch4Ppm: 2,
    volatileFractionMilli: 800,
  });
  assert.equal(earth.inHabitableZone, true);
  assert.equal(earth.isHabitable, true);
  assert.equal(earth.stabilityBand, 'optimal');
  assert.equal(earth.stabilityScoreMilli, 1000);
  assert.equal(Number.isInteger(earth.surfaceTempMk), true);

  // Sensitivity deltas: raising CO2 increases greenhouse & surface temp; raising albedo cools equilibrium temp
  const co2Shift = computeEquilibriumSensitivity(
    {
      massEarthMilli: 1000,
      orbitalRadiusMilliAu: 1000,
      luminosityMilli: 1000,
    },
    { deltaCo2Ppm: 20_000 },
  );
  assert.ok(co2Shift.deltaGreenhouseWarmingMk > 50_000);
  assert.ok(co2Shift.deltaSurfaceTempMk > 50_000);
  assert.equal(co2Shift.perturbed.constraintDebt.hasDebt, true);

  const albedoShift = computeEquilibriumSensitivity(
    {
      massEarthMilli: 1000,
      orbitalRadiusMilliAu: 1000,
      luminosityMilli: 1000,
    },
    { deltaAlbedoMilli: 300 },
  );
  assert.ok(albedoShift.deltaEquilibriumTempMk < -20_000);

  const lumShift = computeEquilibriumSensitivity(
    {
      massEarthMilli: 1000,
      orbitalRadiusMilliAu: 1000,
      luminosityMilli: 1000,
    },
    { deltaLuminosityMilli: 2000 },
  );
  assert.ok(lumShift.deltaEquilibriumTempMk > 50_000);

  // Input validation rejects non-positive mass/distance/luminosity
  assert.throws(() =>
    evaluatePlanetaryEquilibrium({
      massEarthMilli: 0,
      orbitalRadiusMilliAu: 1000,
      luminosityMilli: 1000,
    }),
  );

  // Deterministic replay parity via openStream
  const p1 = generatePlanetaryProfile({ name: 'Midgard-Prime', seed: 'odin-7a-seed', stellarClass: 'G' });
  const p2 = generatePlanetaryProfile({ name: 'Midgard-Prime', seed: 'odin-7a-seed', stellarClass: 'G' });
  assert.deepEqual(p1, p2);
  const compSum = Object.values(p1.compositionPpm).reduce((acc, v) => acc + v, 0);
  assert.equal(compSum, 1_000_000);
});

test('7A.3 hydraulic belief erosion: Int32Array bounds, basin synthesis hubs & bit-exact replay parity', () => {
  const w = 11;
  const h = 11;
  const bowl = new Int32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dist = Math.abs(x - 5) + Math.abs(y - 5);
      bowl[y * w + x] = Math.min(1000, 100 + dist * 90);
    }
  }

  const run1 = runHydraulicBeliefErosion({
    width: w,
    height: h,
    seed: 'erosion-replay-seed',
    initialElevationMilli: bowl,
    iterations: 600,
  });
  const run2 = runHydraulicBeliefErosion({
    width: w,
    height: h,
    seed: 'erosion-replay-seed',
    initialElevationMilli: bowl,
    iterations: 600,
  });

  // Strict Int32Array types & [0, 1000] bounds
  assert.equal(run1.elevationMilli instanceof Int32Array, true);
  assert.equal(run1.waterVolumeMilli instanceof Int32Array, true);
  assert.equal(run1.waterFlowMilli instanceof Int32Array, true);
  assertAllIntegersInBounds(run1.elevationMilli, 0, 1000, 'elevationMilli');
  assertAllIntegersInBounds(run1.waterFlowMilli, 0, 1000, 'waterFlowMilli');

  // Bit-exact replay parity
  assert.deepEqual(run1.elevationMilli, run2.elevationMilli);
  assert.deepEqual(run1.waterVolumeMilli, run2.waterVolumeMilli);
  assert.deepEqual(run1.lakePoolCount, run2.lakePoolCount);
  assert.deepEqual(run1.synthesisHubs, run2.synthesisHubs);

  // Center basin around (5, 5) must pool into the dominant synthesis hub (sediment fills the exact pit)
  assert.ok(run1.synthesisHubs.length >= 1);
  const topHub = run1.synthesisHubs[0];
  assert.ok(Math.abs(topHub.x - 5) <= 1 && Math.abs(topHub.y - 5) <= 1, `Expected topHub near (5,5), got (${topHub.x},${topHub.y})`);
  assert.ok(topHub.pooledDroplets > 50);

  // Seed sensitivity on generated terrain
  const g1 = runHydraulicBeliefErosion({ width: 12, height: 12, seed: 'seed-A', iterations: 200 });
  const g2 = runHydraulicBeliefErosion({ width: 12, height: 12, seed: 'seed-B', iterations: 200 });
  assert.notDeepEqual(g1.elevationMilli, g2.elevationMilli);
});

test('7A.4 Horn 3x3 hillshade: flat neutral terrain, NW-lit ridge vs SE shadow/occlusion & trig table checks', () => {
  assert.equal(sinDegMilli(0), 0);
  assert.equal(sinDegMilli(90), 1000);
  assert.equal(sinDegMilli(270), -1000);
  assert.equal(cosDegMilli(0), 1000);
  assert.equal(cosDegMilli(180), -1000);

  // Flat terrain yields uniform 500 milli illumination and 0 blind spots
  const flat = new Int32Array(9 * 9).fill(500);
  const flatShade = computeHillshadeGridMilli({
    width: 9,
    height: 9,
    elevationMilli: flat,
    azimuthDeg: 315,
    altitudeDeg: 45,
  });
  assertAllIntegersInBounds(flatShade.illuminationMilli, 0, 1000, 'flat.illuminationMilli');
  for (let i = 0; i < flatShade.illuminationMilli.length; i += 1) {
    assert.equal(flatShade.illuminationMilli[i], 500);
    assert.equal(flatShade.aspectDeg[i], -1);
    assert.equal(flatShade.blindSpotMask[i], 0);
  }

  // Diagonal ridge from SW to NE: NW face faces NW light (315°), SE face falls in shadow & occlusion
  const w = 13;
  const h = 13;
  const ridge = new Int32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const distFromDiag = Math.abs(x + y - 12);
      ridge[y * w + x] = Math.max(200, 950 - distFromDiag * 140);
    }
  }

  const nwLit = computeHillshadeGridMilli({
    width: w,
    height: h,
    elevationMilli: ridge,
    azimuthDeg: 315,
    altitudeDeg: 30,
    zFactorMilli: 12,
    includeCastShadows: true,
  });
  const seLit = computeHillshadeGridMilli({
    width: w,
    height: h,
    elevationMilli: ridge,
    azimuthDeg: 135,
    altitudeDeg: 30,
    zFactorMilli: 12,
    includeCastShadows: true,
  });

  assertAllIntegersInBounds(nwLit.illuminationMilli, 0, 1000, 'nwLit.illuminationMilli');
  assertAllIntegersInBounds(nwLit.slopeMilli, 0, 1000, 'nwLit.slopeMilli');

  const nwSlopeIdx = 4 * w + 4;
  const seSlopeIdx = 8 * w + 8;
  assert.ok(
    nwLit.illuminationMilli[nwSlopeIdx] > nwLit.illuminationMilli[seSlopeIdx],
    `Expected NW slope (${nwLit.illuminationMilli[nwSlopeIdx]}) brighter than SE slope (${nwLit.illuminationMilli[seSlopeIdx]})`,
  );
  assert.equal(nwLit.blindSpotMask[seSlopeIdx], 1);
  assert.equal(nwLit.occludedMask[seSlopeIdx], 1);

  // Flipping azimuth 180° flips illumination dominance
  assert.ok(
    seLit.illuminationMilli[seSlopeIdx] > seLit.illuminationMilli[nwSlopeIdx],
    `Expected SE slope (${seLit.illuminationMilli[seSlopeIdx]}) brighter than NW slope (${seLit.illuminationMilli[nwSlopeIdx]}) when SE-lit`,
  );

  // Replay parity
  const nwLit2 = computeHillshadeGridMilli({
    width: w,
    height: h,
    elevationMilli: ridge,
    azimuthDeg: 315,
    altitudeDeg: 30,
    zFactorMilli: 12,
    includeCastShadows: true,
  });
  assert.deepEqual(nwLit.illuminationMilli, nwLit2.illuminationMilli);
  assert.deepEqual(nwLit.blindSpotMask, nwLit2.blindSpotMask);
});

test('7A.5 true orographic rain shadow: windward rain vs leeward [TBD] depletion, wind reversal & Heimdall seal masking', () => {
  const w = 12;
  const h = 5;
  const profile = [100, 100, 150, 300, 300, 620, 960, 560, 300, 300, 300, 300];
  const elev = new Int32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      elev[y * w + x] = profile[x];
    }
  }

  // Prevailing West -> East wind (blowing FROM 270°)
  const westWind = computeOrographicRainShadow({
    width: w,
    height: h,
    elevationMilli: elev,
    windAzimuthDeg: 270,
    initialMoistureMilli: 800,
    seaLevelMilli: 250,
    tbdMoistureThresholdMilli: 250,
  });

  assertAllIntegersInBounds(westWind.moistureMilli, 0, 1000, 'westWind.moistureMilli');
  assertAllIntegersInBounds(westWind.precipitationMilli, 0, 1000, 'westWind.precipitationMilli');

  const midY = 2;
  const windwardIdx = midY * w + 5;
  const leewardIdx = midY * w + 8;
  assert.ok(
    westWind.precipitationMilli[windwardIdx] > westWind.precipitationMilli[leewardIdx] * 3,
    `Expected strong windward precipitation (${westWind.precipitationMilli[windwardIdx]}) vs leeward (${westWind.precipitationMilli[leewardIdx]})`,
  );
  assert.equal(westWind.windwardMask[windwardIdx], 1);
  assert.equal(westWind.rainShadowMask[leewardIdx], 1);
  assert.equal(westWind.tbdPocketMask[leewardIdx], 1);
  assert.ok(westWind.rainShadowCount >= 10);

  // Reversing wind to East -> West (blowing FROM 90°) reverses the shadow onto the western side
  const eastWind = computeOrographicRainShadow({
    width: w,
    height: h,
    elevationMilli: elev,
    windAzimuthDeg: 90,
    initialMoistureMilli: 800,
    seaLevelMilli: 250,
    tbdMoistureThresholdMilli: 250,
  });
  const eastWindwardIdx = midY * w + 7;
  const westLeewardIdx = midY * w + 4;
  assert.ok(
    eastWind.precipitationMilli[eastWindwardIdx] > eastWind.precipitationMilli[westLeewardIdx],
    `Expected reversed windward rain (${eastWind.precipitationMilli[eastWindwardIdx]}) > leeward (${eastWind.precipitationMilli[westLeewardIdx]})`,
  );
  assert.ok(eastWind.moistureMilli[westLeewardIdx] < eastWind.moistureMilli[eastWindwardIdx]);

  // Replay parity
  const westWind2 = computeOrographicRainShadow({
    width: w,
    height: h,
    elevationMilli: elev,
    windAzimuthDeg: 270,
    initialMoistureMilli: 800,
    seaLevelMilli: 250,
    tbdMoistureThresholdMilli: 250,
  });
  assert.deepEqual(westWind.moistureMilli, westWind2.moistureMilli);
  assert.deepEqual(westWind.precipitationMilli, westWind2.precipitationMilli);
  assert.deepEqual(westWind.tbdPocketMask, westWind2.tbdPocketMask);

  // Epistemic [TBD] projection + Heimdall sealed-cell masking
  const certainty = new Int32Array(w * h).fill(850);
  const sealed = new Uint8Array(w * h);
  const sealedIdx = midY * w + 3; // normally visible & wet
  certainty[sealedIdx] = 999;
  sealed[sealedIdx] = 1;

  const projected = mapRainShadowToEpistemicTbd(westWind, certainty, sealed);
  assert.equal(projected.effectiveCertainty[leewardIdx], TBD_SENTINEL);
  assert.equal(projected.effectiveCertainty[sealedIdx], TBD_SENTINEL);
  assert.equal(projected.effectiveCertainty[windwardIdx], 850);
  assert.equal(projected.sealedSkippedCount, 1);
  assert.equal(projected.tbdIndices.includes(leewardIdx), true);
  assert.equal(projected.tbdIndices.includes(sealedIdx), true);
});
