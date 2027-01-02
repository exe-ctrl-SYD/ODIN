// @target: /packages/core/src/time/systems/episodicDecay.ts [new file] | @lang: typescript | @theory: Cognitive Memory Decay & Cold Storage
// @intent: Provide a deterministic fixed-point decay clock for ephemeral episodic memories without ever deleting canon cards.

import type { EpisodicMemoryRecord } from '../../persistence/store';

export interface EpisodicDecayOptions {
  readonly currentTick: number;
  readonly decayPerTickMilli?: number;
  readonly archiveThresholdMilli?: number;
}

export interface EpisodicDecayReport {
  readonly inspectedCount: number;
  readonly decayedCount: number;
  readonly archivedIds: readonly string[];
  readonly activeIds: readonly string[];
}

/**
 * Deterministically decays ephemeral episodic memory salience in fixed-point integer milli
 * based on tick age, marking memories below `archiveThresholdMilli` for cold archival
 * while preserving canon cards untouched.
 */
export function tickEpisodicMemoryDecay(
  memories: readonly EpisodicMemoryRecord[],
  options: EpisodicDecayOptions,
): EpisodicDecayReport {
  const currentTick = Math.max(0, Math.trunc(options.currentTick));
  const decayPerTickMilli = Math.max(1, Math.min(250, Math.trunc(options.decayPerTickMilli ?? 10)));
  const archiveThresholdMilli = Math.max(0, Math.min(900, Math.trunc(options.archiveThresholdMilli ?? 150)));

  let decayedCount = 0;
  const archivedIds: string[] = [];
  const activeIds: string[] = [];

  for (const mem of memories) {
    const isUnitScale = mem.salience >= 0 && mem.salience <= 1;
    const currentSalienceMilli = isUnitScale
      ? Math.round(mem.salience * 1000)
      : Math.max(0, Math.min(1000, Math.trunc(mem.salience)));
    let nextSalienceMilli: number;
    if (typeof mem.baseSalienceMilli === 'number' && Number.isFinite(mem.baseSalienceMilli)) {
      const clampedBase = Math.max(0, Math.min(1000, Math.trunc(mem.baseSalienceMilli)));
      const ageTicks = Math.max(0, currentTick - Math.trunc(mem.tick ?? 0));
      nextSalienceMilli = Math.max(0, clampedBase - ageTicks * decayPerTickMilli);
      mem.lastDecayTick = Math.max(Math.trunc(mem.lastDecayTick ?? mem.tick ?? 0), currentTick);
    } else {
      const priorTick = Math.trunc(mem.lastDecayTick ?? mem.tick ?? 0);
      const deltaTicks = Math.max(0, currentTick - priorTick);
      nextSalienceMilli = Math.max(0, currentSalienceMilli - deltaTicks * decayPerTickMilli);
      mem.lastDecayTick = Math.max(priorTick, currentTick);
    }
    if (nextSalienceMilli < currentSalienceMilli) {
      mem.salience = isUnitScale ? nextSalienceMilli / 1000 : nextSalienceMilli;
      decayedCount += 1;
    }
    if (nextSalienceMilli <= archiveThresholdMilli) {
      archivedIds.push(mem.id);
    } else {
      activeIds.push(mem.id);
    }
  }

  return {
    inspectedCount: memories.length,
    decayedCount,
    archivedIds,
    activeIds,
  };
}
