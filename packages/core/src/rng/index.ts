// @target: /packages/core/src/rng/index.ts [new file] | @lang: typescript | @theory: Computability Theory
// @intent: Export deterministic seed derivation, named counter-addressed RNG sub-streams, SplitMix64 draws, and tie-breaking comparators.

export { deriveSeed, mesoPath, parseMesoPath, resolvePathContext } from './seedDerivation';
export {
  compareRank,
  openStream,
  pickLowestId,
  requireSeed,
  SeedRequiredError,
  sortedKeys,
  type RngStream,
} from './stream';
export {
  MAX_DICE,
  MAX_DICE_SIDES,
  drawCounterDie,
  poolCountRange,
  rollCounterPool,
  splitMix64Draw,
  type CounterDieDraw,
  type CounterPoolResult,
  type RollTrapCode,
} from './splitmix64';
