// @target: /packages/core/src/rng/stream.ts [new file] | @lang: typescript | @theory: Computability Theory
// @intent: Open independent counter-addressed PRNG streams per world, system, and entity so draws in one system never shift another stream.

import { deriveSeed } from './seedDerivation';

export class SeedRequiredError extends Error {
  constructor(label: string) {
    super(`${label} requires a seed`);
    this.name = 'SeedRequiredError';
  }
}

/** Rejects a missing seed. Callers derive one from stable inputs before they draw. */
export function requireSeed(seed: string | number | null | undefined, label: string): string {
  if (seed === undefined || seed === null || String(seed).trim() === '') {
    throw new SeedRequiredError(label);
  }
  return String(seed);
}

export interface RngStream {
  /** Uniform float in [0, 1). Each call advances this stream only. */
  next(): number;
  /** Integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Integer in [1, sides]. Drawn in ascending iteration order, one per call. */
  die(sides: number): number;
}

/**
 * Named sub-stream. The address is deriveSeed(worldSeed, `${system}:${entity}`).
 * Opening the same address again restarts that stream. Another system or entity
 * starts from a different address.
 */
export function openStream(worldSeed: string | number, system: string, entity: string): RngStream {
  const address = deriveSeed(requireSeed(worldSeed, system), `${system}:${entity}`);
  let state = Number.parseInt(address, 16) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(maxExclusive: number) {
      return Math.floor(this.next() * maxExclusive);
    },
    die(sides: number) {
      return Math.floor(this.next() * sides) + 1;
    },
  };
}

/** Higher score wins. Equal scores break by key, ascending, so the order does not depend on input order. */
export function compareRank(scoreA: number, scoreB: number, keyA: string, keyB: string): number {
  if (scoreA !== scoreB) return scoreB - scoreA;
  if (keyA < keyB) return -1;
  if (keyA > keyB) return 1;
  return 0;
}

/** Sorts Map/Set string keys lexicographically before iteration for deterministic traversal. */
export function sortedKeys(keys: Iterable<string>): string[] {
  return [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** When several records match, break ties by NUID (if present) then lowest numeric id. */
export function pickLowestId<
  T extends { id: number; fields?: { nexus_uid?: unknown } | null },
>(items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined;
  return [...items].sort((a, b) => {
    const nuidA = typeof a.fields?.nexus_uid === 'string' ? a.fields.nexus_uid : '';
    const nuidB = typeof b.fields?.nexus_uid === 'string' ? b.fields.nexus_uid : '';
    if (nuidA && nuidB && nuidA !== nuidB) {
      return nuidA < nuidB ? -1 : 1;
    }
    return a.id - b.id || 0;
  })[0];
}
