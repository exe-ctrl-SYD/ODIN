// @target: /packages/core/src/sim/planetary/index.ts [new file] | @lang: typescript | @theory: Planetary Physics & Deterministic Terrain Semantics
// @intent: Opt-in barrel export for Phase 7A planetary, climate, and terrain physics modules (Norse codename: **Midgard** / `MidgardPlanetary`; pure integer milli, zero default hot-path coupling).

import {
  checkEpistemicConstraintDebt,
  checkPlanetaryConstraintDebt,
  evaluateCardsEpistemicDebt,
} from './constraintDebt';
import {
  evaluatePlanetaryEquilibrium,
  generatePlanetaryProfile,
} from './equilibrium';
import { runHydraulicBeliefErosion } from './hydraulicErosion';
import {
  computeHillshadeGridMilli,
  cosDegMilli,
  sinDegMilli,
} from './hillshade';
import {
  computeOrographicRainShadow,
  mapRainShadowToEpistemicTbd,
} from './rainShadow';

export * from './constraintDebt';
export * from './equilibrium';
export * from './hydraulicErosion';
export * from './hillshade';
export * from './rainShadow';

/** Norse organ codename for `sim/planetary/` (planetary, climate & terrain physics). */
export const MIDGARD_PLANETARY_CODENAME = 'Midgard' as const;

/**
 * Midgard (`MidgardPlanetary`) — Norse codename namespace for planetary, climate & terrain physics.
 * Note: Kept distinct from `Midgard` (`WorldRuntime`) in `pantheon.ts` to preserve full compatibility.
 */
export const MidgardPlanetary = {
  codename: MIDGARD_PLANETARY_CODENAME,
  checkPlanetaryConstraintDebt,
  checkEpistemicConstraintDebt,
  evaluateCardsEpistemicDebt,
  evaluatePlanetaryEquilibrium,
  generatePlanetaryProfile,
  runHydraulicBeliefErosion,
  computeHillshadeGridMilli,
  sinDegMilli,
  cosDegMilli,
  computeOrographicRainShadow,
  mapRainShadowToEpistemicTbd,
} as const;
