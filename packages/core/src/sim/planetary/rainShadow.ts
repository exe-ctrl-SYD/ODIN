// @target: /packages/core/src/sim/planetary/rainShadow.ts [new file] | @lang: typescript | @theory: Orographic Advection & Epistemic Uncertainty Pockets
// @intent: Opt-in pure integer prevailing-wind orographic moisture advection & leeward rain-shadow solver (replacing the noise-only stub at atlas.worker.ts:351-353) with epistemic [TBD] pocket mapping.

import { TBD_SENTINEL } from '../../kernel/fixedMath';
import { cosDegMilli, sinDegMilli } from './hillshade';

export interface RainShadowOptions {
  readonly width: number;
  readonly height: number;
  readonly elevationMilli: Int32Array | readonly number[];
  /** Compass direction wind blows FROM (0=N, 90=E, 180=S, 270=W->E default). */
  readonly windAzimuthDeg?: number;
  /** Boundary moisture entering the grid from upwind edge in [0, 1000] milli (default 800). */
  readonly initialMoistureMilli?: number;
  /** Elevation at or below which cells act as moisture-recharging ocean (default 250). */
  readonly seaLevelMilli?: number;
  /** Moisture gained per step over ocean cells in milli (default 120). */
  readonly evaporationRateMilli?: number;
  /** Multiplier controlling precipitation forced by positive elevation gradients (default 1800 milli = 1.8x). */
  readonly orographicLiftFactorMilli?: number;
  /** Baseline precipitation deposited on land cells in milli (default 40). */
  readonly basePrecipitationMilli?: number;
  /** Gentle evapotranspiration moisture recovery on flat land in milli (default 15). */
  readonly leewardRecoveryMilli?: number;
  /** Land moisture threshold at or below which a cell is classified as a rain shadow / [TBD] pocket (default 250). */
  readonly tbdMoistureThresholdMilli?: number;
}

export interface RainShadowResult {
  readonly width: number;
  readonly height: number;
  readonly windAzimuthDeg: number;
  /** Remaining atmospheric moisture carried past each cell in [0, 1000] milli. */
  readonly moistureMilli: Int32Array;
  /** Precipitation deposited at each cell in [0, 1000] milli. */
  readonly precipitationMilli: Int32Array;
  /** 1 where upslope forced orographic precipitation occurred. */
  readonly windwardMask: Uint8Array;
  /** 1 where land cell is moisture-depleted (<= tbdMoistureThresholdMilli). */
  readonly rainShadowMask: Uint8Array;
  /** 1 for epistemic [TBD] uncertainty pockets (dry leeward land zones). */
  readonly tbdPocketMask: Uint8Array;
  readonly rainShadowCount: number;
  readonly windwardCount: number;
  readonly meanMoistureMilli: number;
  readonly meanPrecipitationMilli: number;
}

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

function normalizeDeg(deg: number): number {
  const t = Math.trunc(deg);
  return ((t % 360) + 360) % 360;
}

/**
 * Computes true deterministic prevailing-wind orographic advection rain shadows.
 *
 * Sweeps strictly upwind-to-downwind along the prevailing wind vector:
 * - Ocean cells (`elev <= seaLevelMilli`) evaporate and recharge moisture.
 * - Windward upslopes (`deltaElev > 0`) force precipitation and deplete moisture.
 * - Leeward downslopes (`deltaElev < 0`) carry depleted dry air with suppressed rain,
 *   producing genuine leeward rain shadows and epistemic `[TBD]` pockets.
 */
export function computeOrographicRainShadow(options: RainShadowOptions): RainShadowResult {
  const { width, height } = options;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Grid width and height must be positive integers');
  }
  const size = width * height;
  if (options.elevationMilli.length !== size) {
    throw new Error(
      `elevationMilli length (${options.elevationMilli.length}) must equal width*height (${size})`,
    );
  }

  const elev = new Int32Array(size);
  for (let i = 0; i < size; i += 1) {
    elev[i] = clampMilli(options.elevationMilli[i]);
  }

  const windAzimuthDeg = normalizeDeg(options.windAzimuthDeg ?? 270);
  const initialMoistureMilli = clampMilli(options.initialMoistureMilli ?? 800);
  const seaLevelMilli = clampMilli(options.seaLevelMilli ?? 250);
  const evaporationRateMilli = Math.max(0, Math.trunc(options.evaporationRateMilli ?? 120));
  const orographicLiftFactorMilli = Math.max(
    0,
    Math.trunc(options.orographicLiftFactorMilli ?? 1800),
  );
  const basePrecipitationMilli = Math.max(0, Math.trunc(options.basePrecipitationMilli ?? 40));
  const leewardRecoveryMilli = Math.max(0, Math.trunc(options.leewardRecoveryMilli ?? 15));
  const tbdMoistureThresholdMilli = clampMilli(options.tbdMoistureThresholdMilli ?? 250);

  // Wind travel vector (+x East, +y South) from compass "blowing FROM" direction
  const wx = -sinDegMilli(windAzimuthDeg);
  const wy = cosDegMilli(windAzimuthDeg);
  const absWx = Math.abs(wx);
  const absWy = Math.abs(wy);
  const weightSum = Math.max(1, absWx + absWy);

  const stepX = wx >= 0 ? 1 : -1;
  const stepY = wy >= 0 ? 1 : -1;
  const xStart = stepX > 0 ? 0 : width - 1;
  const xEnd = stepX > 0 ? width : -1;
  const yStart = stepY > 0 ? 0 : height - 1;
  const yEnd = stepY > 0 ? height : -1;

  const moistureMilli = new Int32Array(size);
  const precipitationMilli = new Int32Array(size);
  const windwardMask = new Uint8Array(size);
  const rainShadowMask = new Uint8Array(size);
  const tbdPocketMask = new Uint8Array(size);

  let rainShadowCount = 0;
  let windwardCount = 0;
  let moistureSum = 0;
  let precipSum = 0;

  for (let y = yStart; y !== yEnd; y += stepY) {
    for (let x = xStart; x !== xEnd; x += stepX) {
      const idx = y * width + x;
      const cellElev = elev[idx];

      // Upwind neighbor coordinates
      const ux = x - stepX;
      const uy = y - stepY;

      const hasUpX = absWx > 0 && ux >= 0 && ux < width;
      const hasUpY = absWy > 0 && uy >= 0 && uy < height;

      let inMoisture = initialMoistureMilli;
      let inElev = cellElev;

      if (hasUpX && hasUpY) {
        const idxX = y * width + ux;
        const idxY = uy * width + x;
        inMoisture = Math.trunc(
          (moistureMilli[idxX] * absWx + moistureMilli[idxY] * absWy) / weightSum,
        );
        inElev = Math.trunc((elev[idxX] * absWx + elev[idxY] * absWy) / weightSum);
      } else if (hasUpX) {
        const idxX = y * width + ux;
        inMoisture = moistureMilli[idxX];
        inElev = elev[idxX];
      } else if (hasUpY) {
        const idxY = uy * width + x;
        inMoisture = moistureMilli[idxY];
        inElev = elev[idxY];
      } else if (absWx > 0 && absWy > 0) {
        inMoisture = initialMoistureMilli;
        inElev = cellElev;
      }

      const deltaElev = cellElev - inElev;
      let precip = 0;
      let outMoisture = inMoisture;

      if (cellElev <= seaLevelMilli) {
        // Ocean surface recharges moisture by evaporation with light maritime rain
        precip = Math.min(inMoisture, Math.trunc(basePrecipitationMilli / 2));
        outMoisture = clampMilli(inMoisture - precip + evaporationRateMilli);
      } else if (deltaElev > 0) {
        // Windward upslope: forced adiabatic cooling -> heavy orographic precipitation
        const liftPrecip =
          basePrecipitationMilli + Math.trunc((deltaElev * orographicLiftFactorMilli) / 1000);
        const maxShed = Math.trunc((inMoisture * 900) / 1000);
        precip = Math.min(liftPrecip, maxShed);
        outMoisture = clampMilli(inMoisture - precip);
        if (precip > basePrecipitationMilli) {
          windwardMask[idx] = 1;
          windwardCount += 1;
        }
      } else if (deltaElev < 0) {
        // Leeward downslope: adiabatic warming suppresses precipitation and prevents recharge
        precip = Math.min(inMoisture, Math.trunc(basePrecipitationMilli / 2));
        outMoisture = clampMilli(inMoisture - precip);
      } else {
        // Flat land: modest background rain with slight evapotranspiration recovery
        precip = Math.min(inMoisture, basePrecipitationMilli);
        outMoisture = clampMilli(inMoisture - precip + leewardRecoveryMilli);
      }

      moistureMilli[idx] = outMoisture;
      precipitationMilli[idx] = clampMilli(precip);

      if (cellElev > seaLevelMilli && windwardMask[idx] === 0 && outMoisture <= tbdMoistureThresholdMilli) {
        rainShadowMask[idx] = 1;
        tbdPocketMask[idx] = 1;
        rainShadowCount += 1;
      }

      moistureSum += outMoisture;
      precipSum += precipitationMilli[idx];
    }
  }

  return {
    width,
    height,
    windAzimuthDeg,
    moistureMilli,
    precipitationMilli,
    windwardMask,
    rainShadowMask,
    tbdPocketMask,
    rainShadowCount,
    windwardCount,
    meanMoistureMilli: clampMilli(Math.floor(moistureSum / size)),
    meanPrecipitationMilli: clampMilli(Math.floor(precipSum / size)),
  };
}

export interface EpistemicRainShadowProjection {
  /** Certainty values in [0, 1000] milli, or TBD_SENTINEL for rain-shadow/sealed pockets (never coerced to 0). */
  readonly effectiveCertainty: readonly number[];
  /** Grid indices mapped to TBD_SENTINEL due to leeward rain-shadow depletion or seal masking. */
  readonly tbdIndices: readonly number[];
  /** Count of cells masked because `sealedCellMask[i] === 1`. */
  readonly sealedSkippedCount: number;
}

/**
 * Projects a rain-shadow moisture depletion mask onto an epistemic certainty grid.
 * - Leeward dry pockets (`tbdPocketMask[i] === 1`) become `TBD_SENTINEL` (never coerced to `0`).
 * - Sealed cells (`sealedCellMask[i] === 1`) are masked as `TBD_SENTINEL` without exposing underlying certainty.
 */
export function mapRainShadowToEpistemicTbd(
  rainShadow: RainShadowResult,
  certaintyGridMilli: Int32Array | readonly number[],
  sealedCellMask?: Uint8Array,
): EpistemicRainShadowProjection {
  const size = rainShadow.width * rainShadow.height;
  if (certaintyGridMilli.length !== size) {
    throw new Error(
      `certaintyGridMilli length (${certaintyGridMilli.length}) must equal rainShadow grid size (${size})`,
    );
  }
  if (sealedCellMask && sealedCellMask.length !== size) {
    throw new Error(
      `sealedCellMask length (${sealedCellMask.length}) must equal rainShadow grid size (${size})`,
    );
  }

  const effectiveCertainty: number[] = new Array(size);
  const tbdIndices: number[] = [];
  let sealedSkippedCount = 0;

  for (let i = 0; i < size; i += 1) {
    if (sealedCellMask && sealedCellMask[i] === 1) {
      effectiveCertainty[i] = TBD_SENTINEL;
      tbdIndices.push(i);
      sealedSkippedCount += 1;
      continue;
    }
    if (rainShadow.tbdPocketMask[i] === 1) {
      effectiveCertainty[i] = TBD_SENTINEL;
      tbdIndices.push(i);
      continue;
    }
    effectiveCertainty[i] = clampMilli(certaintyGridMilli[i]);
  }

  return {
    effectiveCertainty,
    tbdIndices,
    sealedSkippedCount,
  };
}
