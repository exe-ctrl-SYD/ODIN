// @target: /packages/core/src/sim/planetary/hydraulicErosion.ts [new file] | @lang: typescript | @theory: Discrete Particle Hydrology & Epistemic Flow
// @intent: Opt-in pure Int32Array milli hydraulic belief erosion ported from LoreEngine's proceduralGen.ts, using ODIN's seeded RNG stream (openStream) with zero Float32Array allocations.

import { openStream } from '../../rng/stream';

export const DEFAULT_EROSION_ITERATIONS = 8000 as const;
export const DEFAULT_EROSION_MAX_STEPS = 30 as const;

const NEIGHBORS_8: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export interface HydraulicErosionOptions {
  readonly width: number;
  readonly height: number;
  readonly seed: string | number;
  readonly streamEntity?: string;
  readonly initialElevationMilli?: Int32Array | readonly number[];
  readonly iterations?: number;
  readonly maxSteps?: number;
  readonly dropletWaterMilli?: number;
  readonly capacityMilli?: number;
  readonly depositionMilli?: number;
  readonly erosionRateMilli?: number;
  readonly riverThresholdMilli?: number;
  readonly minLakePools?: number;
}

export interface ErosionSynthesisHub {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly certaintyMilli: number;
  readonly waterVolumeMilli: number;
  readonly normalizedFlowMilli: number;
  readonly pooledDroplets: number;
}

export interface HydraulicErosionResult {
  readonly width: number;
  readonly height: number;
  readonly iterations: number;
  /** Foundational certainty grid in [0, 1000] milli. */
  readonly elevationMilli: Int32Array;
  /** Raw cumulative causal evidence flow in integer milli units. */
  readonly waterVolumeMilli: Int32Array;
  /** Evidence flow normalized to [0, 1000] milli relative to maxWaterVolumeMilli. */
  readonly waterFlowMilli: Int32Array;
  /** Number of droplets that terminated at each cell as a local minimum lake/hub. */
  readonly lakePoolCount: Int32Array;
  /** Local-minimum synthesis hubs ordered deterministically by flow desc, pool count desc, index asc. */
  readonly synthesisHubs: readonly ErosionSynthesisHub[];
  /** Cell indices exceeding riverThresholdMilli. */
  readonly riverIndices: readonly number[];
  readonly totalErodedMilli: number;
  readonly totalDepositedMilli: number;
  readonly maxWaterVolumeMilli: number;
}

function assertGridDims(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Grid width and height must be positive integers');
  }
}

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

function buildCoarseValueNoiseMilli(
  width: number,
  height: number,
  cellSize: number,
  rng: ReturnType<typeof openStream>,
): Int32Array {
  const cw = Math.ceil(width / cellSize) + 2;
  const ch = Math.ceil(height / cellSize) + 2;
  const coarse = new Int32Array(cw * ch);
  for (let i = 0; i < coarse.length; i += 1) {
    coarse[i] = rng.int(1001);
  }
  const out = new Int32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const gy = Math.floor(y / cellSize);
    const fy = y - gy * cellSize;
    for (let x = 0; x < width; x += 1) {
      const gx = Math.floor(x / cellSize);
      const fx = x - gx * cellSize;
      const v00 = coarse[gy * cw + gx];
      const v10 = coarse[gy * cw + gx + 1];
      const v01 = coarse[(gy + 1) * cw + gx];
      const v11 = coarse[(gy + 1) * cw + gx + 1];
      const top = Math.trunc((v00 * (cellSize - fx) + v10 * fx) / cellSize);
      const bot = Math.trunc((v01 * (cellSize - fx) + v11 * fx) / cellSize);
      out[y * width + x] = Math.trunc((top * (cellSize - fy) + bot * fy) / cellSize);
    }
  }
  return out;
}

/**
 * Generates a deterministic integer multi-octave certainty/elevation grid in [0, 1000] milli
 * using ODIN's seeded RNG stream (`openStream`) and pure integer bilinear interpolation.
 */
export function generateDeterministicCertaintyGrid(
  width: number,
  height: number,
  seed: string | number,
  streamEntity = 'grid',
): Int32Array {
  assertGridDims(width, height);
  const rng = openStream(seed, 'planetary:certainty-grid', streamEntity);
  const size = width * height;
  const oct1 = buildCoarseValueNoiseMilli(width, height, 6, rng);
  const oct2 = buildCoarseValueNoiseMilli(width, height, 3, rng);
  const oct3 = buildCoarseValueNoiseMilli(width, height, 1, rng);
  const out = new Int32Array(size);
  for (let i = 0; i < size; i += 1) {
    out[i] = clampMilli(Math.trunc((oct1[i] * 5 + oct2[i] * 3 + oct3[i] * 2) / 10));
  }
  return out;
}

/**
 * Runs deterministic integer-milli hydraulic belief erosion on an Int32Array grid.
 * - `elevationMilli` = foundational certainty (0..1000)
 * - `waterVolumeMilli` = causal evidence flow
 * - local minima / pooled lakes = synthesis hubs
 */
export function runHydraulicBeliefErosion(
  options: HydraulicErosionOptions,
): HydraulicErosionResult {
  const { width, height } = options;
  assertGridDims(width, height);
  const size = width * height;

  const elevationMilli = new Int32Array(size);
  if (options.initialElevationMilli) {
    if (options.initialElevationMilli.length !== size) {
      throw new Error(
        `initialElevationMilli length (${options.initialElevationMilli.length}) must equal width*height (${size})`,
      );
    }
    for (let i = 0; i < size; i += 1) {
      elevationMilli[i] = clampMilli(options.initialElevationMilli[i]);
    }
  } else {
    const generated = generateDeterministicCertaintyGrid(
      width,
      height,
      options.seed,
      options.streamEntity ?? 'grid',
    );
    elevationMilli.set(generated);
  }

  const waterVolumeMilli = new Int32Array(size);
  const lakePoolCount = new Int32Array(size);

  const iterations = Math.max(0, Math.trunc(options.iterations ?? DEFAULT_EROSION_ITERATIONS));
  const maxSteps = Math.max(1, Math.trunc(options.maxSteps ?? DEFAULT_EROSION_MAX_STEPS));
  const dropletWaterMilli = Math.max(1, Math.trunc(options.dropletWaterMilli ?? 1000));
  const capacityMilli = Math.max(0, Math.trunc(options.capacityMilli ?? 50));
  const depositionMilli = Math.max(0, Math.trunc(options.depositionMilli ?? 100));
  const erosionRateMilli = Math.max(0, Math.trunc(options.erosionRateMilli ?? 100));
  const riverThresholdMilli = Math.max(0, Math.trunc(options.riverThresholdMilli ?? 5000));
  const minLakePools = Math.max(1, Math.trunc(options.minLakePools ?? 1));

  const rng = openStream(options.seed, 'planetary:erosion', options.streamEntity ?? 'grid');

  let totalErodedMilli = 0;
  let totalDepositedMilli = 0;

  for (let iter = 0; iter < iterations; iter += 1) {
    let x = rng.int(width);
    let y = rng.int(height);
    let sediment = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const idx = y * width + x;
      let minZ = elevationMilli[idx];
      let nx = x;
      let ny = y;

      for (let n = 0; n < NEIGHBORS_8.length; n += 1) {
        const cx = x + NEIGHBORS_8[n][0];
        const cy = y + NEIGHBORS_8[n][1];
        if (cx >= 0 && cx < width && cy >= 0 && cy < height) {
          const cElev = elevationMilli[cy * width + cx];
          if (cElev < minZ) {
            minZ = cElev;
            nx = cx;
            ny = cy;
          }
        }
      }

      if (nx === x && ny === y) {
        const deposited = Math.trunc((sediment * depositionMilli) / 1000);
        const nextElev = clampMilli(elevationMilli[idx] + deposited);
        totalDepositedMilli += nextElev - elevationMilli[idx];
        elevationMilli[idx] = nextElev;
        waterVolumeMilli[idx] += dropletWaterMilli;
        lakePoolCount[idx] += 1;
        break;
      }

      const diff = elevationMilli[idx] - minZ;
      if (sediment > capacityMilli) {
        const rawDeposit = Math.trunc(((sediment - capacityMilli) * depositionMilli) / 1000);
        const nextElev = clampMilli(elevationMilli[idx] + rawDeposit);
        const actualDeposit = nextElev - elevationMilli[idx];
        elevationMilli[idx] = nextElev;
        sediment -= actualDeposit;
        totalDepositedMilli += actualDeposit;
      } else {
        const headroom = Math.max(0, 1000 - elevationMilli[idx]);
        const rawErode = Math.trunc((diff * erosionRateMilli) / 1000);
        const boundedErode = Math.min(rawErode, headroom, elevationMilli[idx]);
        elevationMilli[idx] -= boundedErode;
        sediment += boundedErode;
        totalErodedMilli += boundedErode;
      }

      waterVolumeMilli[idx] += dropletWaterMilli;
      x = nx;
      y = ny;
    }
  }

  let maxWaterVolumeMilli = 0;
  for (let i = 0; i < size; i += 1) {
    if (waterVolumeMilli[i] > maxWaterVolumeMilli) {
      maxWaterVolumeMilli = waterVolumeMilli[i];
    }
  }

  const waterFlowMilli = new Int32Array(size);
  const riverIndices: number[] = [];
  const synthesisHubs: ErosionSynthesisHub[] = [];

  for (let i = 0; i < size; i += 1) {
    const w = waterVolumeMilli[i];
    const norm = maxWaterVolumeMilli > 0 ? Math.trunc((w * 1000) / maxWaterVolumeMilli) : 0;
    waterFlowMilli[i] = clampMilli(norm);
    if (w > riverThresholdMilli) {
      riverIndices.push(i);
    }
    if (lakePoolCount[i] >= minLakePools) {
      synthesisHubs.push({
        index: i,
        x: i % width,
        y: Math.floor(i / width),
        certaintyMilli: elevationMilli[i],
        waterVolumeMilli: w,
        normalizedFlowMilli: waterFlowMilli[i],
        pooledDroplets: lakePoolCount[i],
      });
    }
  }

  synthesisHubs.sort((a, b) => {
    if (b.waterVolumeMilli !== a.waterVolumeMilli) return b.waterVolumeMilli - a.waterVolumeMilli;
    if (b.pooledDroplets !== a.pooledDroplets) return b.pooledDroplets - a.pooledDroplets;
    return a.index - b.index;
  });

  return {
    width,
    height,
    iterations,
    elevationMilli,
    waterVolumeMilli,
    waterFlowMilli,
    lakePoolCount,
    synthesisHubs,
    riverIndices,
    totalErodedMilli,
    totalDepositedMilli,
    maxWaterVolumeMilli,
  };
}
