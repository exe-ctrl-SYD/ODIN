// @target: /packages/core/src/sim/replay.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Reconstruct authoritative simulation fact state deterministically from ordered command outcomes.

import {
  applyEffects,
  fingerprintFacts,
  type AuthoritativeOutcome,
  type FactState,
  type SimulationCycle,
} from './contracts';

export interface ReplayFrame {
  sequence: number;
  outcome: AuthoritativeOutcome;
}

export interface ReplayResult {
  cycle: SimulationCycle;
  finalFacts: FactState;
  fingerprint: string;
  appliedCommandIds: readonly string[];
}

/**
 * Reconstructs authoritative state from accepted outcomes only. Sequence and
 * command IDs are validated so duplicate or reordered delivery cannot diverge.
 */
export function replayOutcomes(
  cycle: SimulationCycle,
  initialFacts: FactState,
  frames: readonly ReplayFrame[],
): ReplayResult {
  let facts = initialFacts;
  let lastSequence = -1;
  const applied = new Set<string>();

  for (const frame of frames) {
    if (!Number.isInteger(frame.sequence) || frame.sequence <= lastSequence) {
      throw new Error('Replay frames must have unique, ascending sequence numbers');
    }
    lastSequence = frame.sequence;
    const outcome = frame.outcome;
    if (outcome.cycleId !== cycle.id) throw new Error('Replay outcome belongs to another cycle');
    if (applied.has(outcome.commandId)) throw new Error(`Duplicate replay command: ${outcome.commandId}`);
    if (fingerprintFacts(facts) !== fingerprintFacts(outcome.before)) {
      throw new Error(`Replay state mismatch before command: ${outcome.commandId}`);
    }
    applied.add(outcome.commandId);
    if (outcome.accepted) {
      facts = { ...outcome.after };
    }
  }

  return {
    cycle,
    finalFacts: facts,
    fingerprint: fingerprintFacts(facts),
    appliedCommandIds: [...applied],
  };
}

export function resolveCommandEffects(
  commandId: string,
  facts: FactState,
  effects: Parameters<typeof applyEffects>[1],
): { before: FactState; after: FactState; commandId: string } {
  return { before: facts, after: applyEffects(facts, effects), commandId };
}
