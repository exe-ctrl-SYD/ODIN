// @target: /packages/core/src/rng/splitmix64.ts [new file] | @lang: typescript | @theory: Computability Theory
// @intent: Implement LoreScript v4.1 Addendum A2.5 counter-addressed SplitMix64 RNG with unbiased rejection sampling.

import { isTbdSentinel } from '../kernel/fixedMath';

const MASK_64 = (1n << 64n) - 1n;
const TWO_64 = 1n << 64n;
const GOLDEN_GAMMA = 0x9e3779b97f4a7c15n;
const MIX_C1 = 0xbf58476d1ce4e5b9n;
const MIX_C2 = 0x94d049bb133111ebn;

export const MAX_DICE = 100 as const;
export const MAX_DICE_SIDES = 10_000 as const;

export type RollTrapCode = 'LS5103' | 'LS5105' | 'LS5112' | 'LS5201';

export interface CounterDieDraw {
  face: number;
  counterStart: number;
  counterEnd: number;
}

export interface CounterPoolResult {
  faces: number[];
  sum: number;
  counterStart: number;
  counterEnd: number;
  diagnostic?: RollTrapCode;
}

/**
 * Addendum A2.5: Draw k is SplitMix64(seed + (k + 1) * 0x9E3779B97F4A7C15).
 * Sanity check: seed 0, draw 0 = 0xe220a8397b1dcdaf.
 */
export function splitMix64Draw(seed: bigint | number, counter: number): bigint {
  const baseSeed = typeof seed === 'bigint' ? seed & MASK_64 : BigInt(Math.trunc(seed)) & MASK_64;
  const step = BigInt(Math.trunc(counter) + 1);
  let z = (baseSeed + step * GOLDEN_GAMMA) & MASK_64;
  z = ((z ^ (z >> 30n)) * MIX_C1) & MASK_64;
  z = ((z ^ (z >> 27n)) * MIX_C2) & MASK_64;
  return (z ^ (z >> 31n)) & MASK_64;
}

/**
 * Addendum A2.5: Unbiased face mapping in [1, sides].
 * Rejects draw z if z >= 2^64 - (2^64 mod S) and advances counter.
 */
export function drawCounterDie(
  seed: bigint | number,
  counter: number,
  sides: number,
): CounterDieDraw {
  const intSides = Math.trunc(sides);
  if (intSides < 1 || intSides > MAX_DICE_SIDES) {
    throw new RangeError(`dice_sides must be in 1..${MAX_DICE_SIDES}, got ${sides}`);
  }
  const s = BigInt(intSides);
  const limit = TWO_64 - (TWO_64 % s);
  let current = Math.trunc(counter);
  while (true) {
    const z = splitMix64Draw(seed, current);
    current += 1;
    if (z < limit) {
      return {
        face: Number(1n + (z % s)),
        counterStart: Math.trunc(counter),
        counterEnd: current,
      };
    }
  }
}

/**
 * Addendum A2.3 & B.6: Rolls N dice of S sides from counter-addressed SplitMix64.
 * - TBD count or sides refuses the roll with LS5112 and consumes 0 draws.
 * - N <= 0 rolls nothing, returns empty faces and LS5103.
 * - N > MAX_DICE traps with LS5105 and consumes 0 draws.
 */
export function rollCounterPool(
  seed: bigint | number,
  counter: number,
  count: number,
  sides: number,
): CounterPoolResult {
  const start = Math.trunc(counter);
  if (isTbdSentinel(count) || isTbdSentinel(sides)) {
    return { faces: [], sum: 0, counterStart: start, counterEnd: start, diagnostic: 'LS5112' };
  }
  const intCount = Math.trunc(count);
  const intSides = Math.trunc(sides);
  if (intCount <= 0) {
    return { faces: [], sum: 0, counterStart: start, counterEnd: start, diagnostic: 'LS5103' };
  }
  if (intCount > MAX_DICE) {
    return { faces: [], sum: 0, counterStart: start, counterEnd: start, diagnostic: 'LS5105' };
  }
  const faces: number[] = [];
  let sum = 0;
  let cursor = start;
  for (let i = 0; i < intCount; i += 1) {
    const draw = drawCounterDie(seed, cursor, intSides);
    faces.push(draw.face);
    sum += draw.face;
    cursor = draw.counterEnd;
  }
  return { faces, sum, counterStart: start, counterEnd: cursor };
}

/** Counts faces inside an inclusive range [lo..hi]. */
export function poolCountRange(faces: readonly number[], lo: number, hi = lo): number {
  let count = 0;
  for (const face of faces) {
    if (face >= lo && face <= hi) count += 1;
  }
  return count;
}
