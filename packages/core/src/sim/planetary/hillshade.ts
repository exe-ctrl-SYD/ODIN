// @target: /packages/core/src/sim/planetary/hillshade.ts [new file] | @lang: typescript | @theory: Discrete Differential Geometry & Line-of-Sight Occlusion
// @intent: Opt-in pure integer Horn's 3x3 finite-difference hillshading, slope/aspect, and cast-shadow sightline blind-spot detector ported from LoreEngine's azgaarTransmuter.ts:1067-1105.

import { floorDivBig, isqrtBig } from '../../kernel/fixedMath';

/**
 * Exact rounded integer sine table for degrees 0..90 scaled to [0, 1000] milli.
 * Eliminates runtime floating-point trig for bit-exact cross-platform replay.
 */
const SIN_DEG_MILLI: readonly number[] = [
  0, 17, 35, 52, 70, 87, 105, 122, 139, 156, 174, 191, 208, 225, 242, 259,
  276, 292, 309, 326, 342, 358, 375, 391, 407, 423, 438, 454, 469, 485, 500,
  515, 530, 545, 559, 574, 588, 602, 616, 629, 643, 656, 669, 682, 695, 707,
  719, 731, 743, 755, 766, 777, 788, 799, 809, 819, 829, 839, 848, 857, 866,
  875, 883, 891, 899, 906, 914, 921, 927, 934, 940, 946, 951, 956, 961, 966,
  970, 974, 978, 982, 985, 988, 990, 993, 995, 996, 998, 999, 999, 1000, 1000,
];

function normalizeDeg(deg: number): number {
  const t = Math.trunc(deg);
  return ((t % 360) + 360) % 360;
}

/** Integer sine in [-1000, 1000] milli for any integer degree. */
export function sinDegMilli(deg: number): number {
  const d = normalizeDeg(deg);
  if (d <= 90) return SIN_DEG_MILLI[d];
  if (d <= 180) return SIN_DEG_MILLI[180 - d];
  if (d <= 270) return -SIN_DEG_MILLI[d - 180];
  return -SIN_DEG_MILLI[360 - d];
}

/** Integer cosine in [-1000, 1000] milli for any integer degree. */
export function cosDegMilli(deg: number): number {
  return sinDegMilli(deg + 90);
}

/**
 * Pure integer compass aspect (0..359 deg, where 0=N, 90=E, 180=S, 270=W)
 * for a downhill gradient vector (vx East, vy South). Returns -1 for flat terrain.
 */
function compassAspectDeg(vx: number, vy: number): number {
  if (vx === 0 && vy === 0) return -1;
  const absX = Math.abs(vx);
  const absY = Math.abs(vy);
  const len = Number(isqrtBig(BigInt(absX) * BigInt(absX) + BigInt(absY) * BigInt(absY)));
  if (len === 0) return -1;
  const sinTarget = Math.min(1000, Math.floor((absX * 1000) / len));

  // Binary search SIN_DEG_MILLI[0..90] for closest match
  let lo = 0;
  let hi = 90;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (SIN_DEG_MILLI[mid] < sinTarget) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  let baseDeg = lo;
  if (
    baseDeg > 0 &&
    Math.abs(SIN_DEG_MILLI[baseDeg - 1] - sinTarget) < Math.abs(SIN_DEG_MILLI[baseDeg] - sinTarget)
  ) {
    baseDeg -= 1;
  }

  // Map quadrant from (vx=East, vy=South) to compass degrees (0=N => vy<0, 90=E => vx>0)
  if (vx >= 0 && vy <= 0) return baseDeg % 360; // NE
  if (vx >= 0 && vy > 0) return 180 - baseDeg; // SE
  if (vx < 0 && vy > 0) return 180 + baseDeg; // SW
  return (360 - baseDeg) % 360; // NW
}

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

export interface HillshadeOptions {
  readonly width: number;
  readonly height: number;
  readonly elevationMilli: Int32Array | readonly number[];
  /** Observer/light compass azimuth in degrees (0=N, 90=E, 180=S, 270=W, 315=NW default). */
  readonly azimuthDeg?: number;
  /** Observer/light elevation angle in degrees (0..90, default 45). */
  readonly altitudeDeg?: number;
  /** Vertical exaggeration factor in milli (default 12, matching Azgaar's 0.12 on 0..100 mapped to 0..1000). */
  readonly zFactorMilli?: number;
  /** Optional ocean threshold in milli (-1 disabled; e.g. 200 enables Azgaar coastal/trench override). */
  readonly oceanThresholdMilli?: number;
  /** Illumination threshold at or below which a cell is flagged as a blind spot (default 350 milli). */
  readonly blindSpotThresholdMilli?: number;
  /** Whether to ray-march terrain cast shadows toward the observer azimuth/altitude (default true). */
  readonly includeCastShadows?: boolean;
}

export interface HillshadeResult {
  readonly width: number;
  readonly height: number;
  readonly azimuthDeg: number;
  readonly altitudeDeg: number;
  /** Illumination in [0, 1000] milli (500 = flat terrain). */
  readonly illuminationMilli: Int32Array;
  /** Sine of terrain slope angle scaled to [0, 1000] milli. */
  readonly slopeMilli: Int32Array;
  /** Downhill compass aspect in [0..359] degrees, or -1 for flat terrain. */
  readonly aspectDeg: Int32Array;
  /** 1 if line-of-sight to the observer is blocked by higher terrain along the ray. */
  readonly occludedMask: Uint8Array;
  /** 1 if cell is shadowed (illumination <= blindSpotThresholdMilli) or occluded. */
  readonly blindSpotMask: Uint8Array;
  readonly blindSpotCount: number;
  readonly blindSpotRatioMilli: number;
  readonly meanIlluminationMilli: number;
}

/**
 * Computes pure integer Horn's 3x3 finite-difference hillshading, slope/aspect,
 * and optional line-of-sight cast-shadow occlusion over an elevation/certainty grid.
 */
export function computeHillshadeGridMilli(options: HillshadeOptions): HillshadeResult {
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

  const azimuthDeg = normalizeDeg(options.azimuthDeg ?? 315);
  const rawAlt = Math.trunc(options.altitudeDeg ?? 45);
  const altitudeDeg = rawAlt < 0 ? 0 : rawAlt > 90 ? 90 : rawAlt;
  const zFactorMilli = Math.max(1, Math.trunc(options.zFactorMilli ?? 12));
  const oceanThresholdMilli = Math.trunc(options.oceanThresholdMilli ?? -1);
  const blindSpotThresholdMilli = clampMilli(options.blindSpotThresholdMilli ?? 350);
  const includeCastShadows = options.includeCastShadows ?? true;

  const sinAlt = sinDegMilli(altitudeDeg);
  const cosAlt = cosDegMilli(altitudeDeg);
  const sinAz = sinDegMilli(azimuthDeg);
  const cosAz = cosDegMilli(azimuthDeg);

  // Light/observer unit vector in grid coords (+x East, +y South, +z Up), scaled 1000
  const lx = Math.trunc((cosAlt * sinAz) / 1000);
  const ly = Math.trunc((-cosAlt * cosAz) / 1000);
  const lz = sinAlt;

  // Ray-march unit step toward observer in grid coords (+x East, +y South), scaled 1000
  const rayDx = sinAz;
  const rayDy = -cosAz;
  const maxRaySteps = Math.max(width, height) * 2;
  const safeCosAlt = Math.max(1, cosAlt);
  const riseDenom = BigInt(safeCosAlt) * BigInt(zFactorMilli);

  const illuminationMilli = new Int32Array(size);
  const slopeMilli = new Int32Array(size);
  const aspectDeg = new Int32Array(size);
  const occludedMask = new Uint8Array(size);
  const blindSpotMask = new Uint8Array(size);

  let blindSpotCount = 0;
  let illumSum = 0;

  for (let r = 0; r < height; r += 1) {
    const rPrev = r > 0 ? r - 1 : 0;
    const rNext = r < height - 1 ? r + 1 : height - 1;
    for (let c = 0; c < width; c += 1) {
      const idx = r * width + c;
      const hC = elev[idx];

      if (oceanThresholdMilli >= 0 && hC < oceanThresholdMilli) {
        const halfOcean = Math.trunc(oceanThresholdMilli / 2);
        const shade = hC < halfOcean ? 350 : 500;
        illuminationMilli[idx] = shade;
        slopeMilli[idx] = 0;
        aspectDeg[idx] = -1;
        occludedMask[idx] = 0;
        if (shade <= blindSpotThresholdMilli) {
          blindSpotMask[idx] = 1;
          blindSpotCount += 1;
        }
        illumSum += shade;
        continue;
      }

      const cPrev = c > 0 ? c - 1 : 0;
      const cNext = c < width - 1 ? c + 1 : width - 1;

      const zNW = elev[rPrev * width + cPrev];
      const zN = elev[rPrev * width + c];
      const zNE = elev[rPrev * width + cNext];
      const zW = elev[r * width + cPrev];
      const zE = elev[r * width + cNext];
      const zSW = elev[rNext * width + cPrev];
      const zS = elev[rNext * width + c];
      const zSE = elev[rNext * width + cNext];

      // Horn's 3x3 finite differences (x8 numerator)
      const dzDx8 = zNE + 2 * zE + zSE - (zNW + 2 * zW + zSW);
      const dzDy8 = zSW + 2 * zS + zSE - (zNW + 2 * zN + zNE);

      const gx = Math.trunc((dzDx8 * zFactorMilli) / 8);
      const gy = Math.trunc((dzDy8 * zFactorMilli) / 8);

      const gSq = BigInt(gx) * BigInt(gx) + BigInt(gy) * BigInt(gy);
      const normLen = isqrtBig(gSq + 1_000_000n);
      const gLen = isqrtBig(gSq);

      const slopeVal = normLen > 0n ? Number(floorDivBig(gLen * 1000n, normLen)) : 0;
      slopeMilli[idx] = clampMilli(slopeVal);
      aspectDeg[idx] = compassAspectDeg(-dzDx8, -dzDy8);

      // Dot product of surface normal (-gx, -gy, 1000) with light vector (lx, ly, lz)
      const dot =
        BigInt(-gx) * BigInt(lx) + BigInt(-gy) * BigInt(ly) + 1000n * BigInt(lz);
      const rawShadeMilli = normLen > 0n ? Number(floorDivBig(dot, normLen)) : lz;

      // Center flat terrain at 500 milli (mirroring Azgaar's 0.5 + (rawShade - sinAlt) * 1.35)
      let normalized = clampMilli(500 + Math.trunc(((rawShadeMilli - sinAlt) * 1350) / 1000));

      let occluded = 0;
      if (includeCastShadows && altitudeDeg < 90) {
        const originX = c * 1000;
        const originY = r * 1000;
        for (let step = 1; step <= maxRaySteps; step += 1) {
          const sx = originX + step * rayDx;
          const sy = originY + step * rayDy;
          const cx = Math.floor((sx + 500) / 1000);
          const cy = Math.floor((sy + 500) / 1000);
          if (cx < 0 || cx >= width || cy < 0 || cy >= height) break;
          if (cx === c && cy === r) continue;

          const requiredRiseMilli = Number(
            floorDivBig(BigInt(step) * BigInt(sinAlt) * 1000n, riseDenom),
          );
          if (elev[cy * width + cx] > hC + requiredRiseMilli) {
            occluded = 1;
            break;
          }
        }
      }

      if (occluded === 1) {
        normalized = Math.min(normalized, Math.trunc(normalized / 2));
      }

      illuminationMilli[idx] = normalized;
      occludedMask[idx] = occluded;

      if (occluded === 1 || normalized <= blindSpotThresholdMilli) {
        blindSpotMask[idx] = 1;
        blindSpotCount += 1;
      }
      illumSum += normalized;
    }
  }

  return {
    width,
    height,
    azimuthDeg,
    altitudeDeg,
    illuminationMilli,
    slopeMilli,
    aspectDeg,
    occludedMask,
    blindSpotMask,
    blindSpotCount,
    blindSpotRatioMilli: clampMilli(Math.floor((blindSpotCount * 1000) / size)),
    meanIlluminationMilli: clampMilli(Math.floor(illumSum / size)),
  };
}
