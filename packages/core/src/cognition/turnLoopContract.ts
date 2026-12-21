// @target: /packages/core/src/cognition/turnLoopContract.ts | @lang: typescript | @theory: Canonical Neuro-Cognitive Turn Pipeline
// @intent: Lock Odin's single canonical turn-loop stage ordering (Ingest -> Seal/Dedupe -> Salience -> RSP -> Plan/Solve -> Verify -> Speak) with pure order validation and fail-closed execution.

export const CANONICAL_TURN_LOOP_STAGES = [
  'Ingest',
  'Seal/Dedupe',
  'Salience',
  'RSP',
  'Plan/Solve',
  'Verify',
  'Speak',
] as const;

export type CanonicalTurnLoopStage = (typeof CANONICAL_TURN_LOOP_STAGES)[number];

export interface TurnLoopOrderValidation {
  readonly ok: boolean;
  readonly error?: string;
}

export interface TurnLoopExecutionTrace<TOutputs extends Partial<Record<CanonicalTurnLoopStage, unknown>> = Record<CanonicalTurnLoopStage, unknown>> {
  readonly executedStages: readonly CanonicalTurnLoopStage[];
  readonly outputs: TOutputs;
}

/**
 * Validates that an observed stage list matches Odin's exact canonical turn-loop order
 * with zero skipped, duplicated, or reordered stages.
 */
export function validateTurnLoopStageOrder(observed: readonly string[]): TurnLoopOrderValidation {
  if (observed.length !== CANONICAL_TURN_LOOP_STAGES.length) {
    return {
      ok: false,
      error: `Expected ${CANONICAL_TURN_LOOP_STAGES.length} stages (${CANONICAL_TURN_LOOP_STAGES.join(' -> ')}), got ${observed.length} (${observed.join(' -> ')})`,
    };
  }
  for (let i = 0; i < CANONICAL_TURN_LOOP_STAGES.length; i += 1) {
    if (observed[i] !== CANONICAL_TURN_LOOP_STAGES[i]) {
      return {
        ok: false,
        error: `Stage mismatch at index ${i}: expected "${CANONICAL_TURN_LOOP_STAGES[i]}", got "${observed[i]}"`,
      };
    }
  }
  return { ok: true };
}

/**
 * Executes a turn strictly through all 7 canonical stages in order, failing closed
 * if any required stage handler is missing.
 */
export function executeCanonicalTurnLoop<TCtx, TResult = unknown>(
  ctx: TCtx,
  handlers: Record<CanonicalTurnLoopStage, (ctx: TCtx, prevOutputs: Readonly<Partial<Record<CanonicalTurnLoopStage, unknown>>>) => TResult>,
): TurnLoopExecutionTrace<Record<CanonicalTurnLoopStage, TResult>> {
  const executedStages: CanonicalTurnLoopStage[] = [];
  const outputs = {} as Record<CanonicalTurnLoopStage, TResult>;

  for (const stage of CANONICAL_TURN_LOOP_STAGES) {
    const handler = handlers[stage];
    if (typeof handler !== 'function') {
      throw new Error(`Canonical turn loop missing required handler for stage "${stage}".`);
    }
    outputs[stage] = handler(ctx, outputs);
    executedStages.push(stage);
  }

  return {
    executedStages,
    outputs,
  };
}
