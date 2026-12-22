// @target: /packages/core/src/cognition/behavioralControl.ts [new file] | @lang: typescript | @theory: Dual Control (SES/SIS), Circular Responsive Activation & Refractory Dynamics
// @intent: Opt-in pure integer-milli Behavioral Control organ (Norse codename: **Sköll & Hati** / `SkollHati`) pairing independent excitation (SES gas) and inhibition (SIS brake) dials, Basson circular activation, and post-completion refractory cooldown with novelty reset.

export type BehavioralControlDecisionKind =
  | 'proceed'
  | 'halt_brake'
  | 'defer_brake'
  | 'defer_context'
  | 'refractory_cooldown'
  | 'idle';

export interface DualControlState {
  readonly sesMilli: number;
  readonly sisMilli: number;
  readonly contextFitMilli: number;
  readonly momentumMilli: number;
  readonly refractoryRemainingTicks: number;
  readonly lastCueSignature: string | null;
  readonly failureScarCount: number;
}

export interface BehavioralControlStepInput {
  /** Excitation / curiosity drive (`SES` gas) in [0, 1000] milli. */
  readonly sesMilli?: number;
  /** Inhibition / risk brake (`SIS` brake) in [0, 1000] milli. */
  readonly sisMilli?: number;
  /** Incoming stimulus / cue intensity in [0, 1000] milli. */
  readonly cueMilli?: number;
  /** Deterministic identifier for the cue (used for novelty reset detection). */
  readonly cueSignature?: string;
  /** Contextual appropriateness / fit score in [0, 1000] milli. */
  readonly contextFitMilli?: number;
  /** Novelty score in [0, 1000] milli (can reset refractory cooldown when cue signature changes). */
  readonly noveltyMilli?: number;
  /** Incremental persistent failure scars folded into `SIS` brake. */
  readonly failureScarsDelta?: number;
  /** Set true immediately after completing an action/proposal to enter refractory cooldown. */
  readonly markCompleted?: boolean;
  /** Hard `SIS` brake ceiling: >= this value halts unconditionally regardless of `SES`. Default 700. */
  readonly brakeHaltThresholdMilli?: number;
  /** Soft `SIS` brake threshold: defer when `SIS >= threshold && SIS >= SES`. Default 550. */
  readonly brakeDeferThresholdMilli?: number;
  /** Minimum contextual fit required for Basson circular activation. Default 350. */
  readonly minContextFitMilli?: number;
  /** Minimum net drive required to return `proceed`. Default 300. */
  readonly activationThresholdMilli?: number;
  /** Post-completion refractory cooldown duration in ticks. Default 3. */
  readonly refractoryDurationTicks?: number;
  /** Minimum novelty score required to break refractory cooldown on a new cue. Default 700. */
  readonly noveltyResetThresholdMilli?: number;
  /** `SIS` milli boost per persistent failure scar. Default 120. */
  readonly scarBrakeWeightMilli?: number;
  /** Deterministic failure-scar decay per clean tick without new scars. Default 1. */
  readonly scarDecayPerTick?: number;
}

export interface BehavioralControlStepResult {
  readonly decision: BehavioralControlDecisionKind;
  readonly allowed: boolean;
  readonly effectiveSesMilli: number;
  readonly effectiveSisMilli: number;
  readonly netDriveMilli: number;
  readonly refractoryResetByNovelty: boolean;
  readonly reason: string;
  readonly nextState: DualControlState;
}

export interface MimirLessonsBrakeSummary {
  readonly scarCount: number;
  readonly blockedFieldsCount: number;
  readonly abandonedApproachesCount: number;
  readonly sisBoostMilli: number;
}

function clampMilli(val: number): number {
  const t = Math.trunc(val);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

export function createDualControlState(
  initial: Partial<DualControlState> = {},
): DualControlState {
  return {
    sesMilli: clampMilli(initial.sesMilli ?? 500),
    sisMilli: clampMilli(initial.sisMilli ?? 100),
    contextFitMilli: clampMilli(initial.contextFitMilli ?? 600),
    momentumMilli: clampMilli(initial.momentumMilli ?? 0),
    refractoryRemainingTicks: Math.max(0, Math.trunc(initial.refractoryRemainingTicks ?? 0)),
    lastCueSignature: initial.lastCueSignature ?? null,
    failureScarCount: Math.max(0, Math.trunc(initial.failureScarCount ?? 0)),
  };
}

/**
 * Parses `odin_mimir_lessons_json` (JSON string or object) into deterministic `SIS` brake inputs
 * from persistent `blockedFields` and `abandonedApproaches` failure scars.
 */
export function computeSisBrakeFromMimirLessons(
  rawLessonsJson: unknown,
  scarWeightMilli = 120,
): MimirLessonsBrakeSummary {
  let parsed: { blockedFields?: unknown; abandonedApproaches?: unknown } | null = null;
  if (typeof rawLessonsJson === 'string' && rawLessonsJson.trim().length > 0) {
    try {
      const val = JSON.parse(rawLessonsJson);
      if (val && typeof val === 'object') {
        parsed = val as { blockedFields?: unknown; abandonedApproaches?: unknown };
      }
    } catch {
      parsed = null;
    }
  } else if (rawLessonsJson && typeof rawLessonsJson === 'object') {
    parsed = rawLessonsJson as { blockedFields?: unknown; abandonedApproaches?: unknown };
  }

  const blockedFieldsCount = Array.isArray(parsed?.blockedFields)
    ? parsed!.blockedFields.length
    : 0;
  const abandonedApproachesCount = Array.isArray(parsed?.abandonedApproaches)
    ? parsed!.abandonedApproaches.length
    : 0;
  const scarCount = blockedFieldsCount + abandonedApproachesCount;
  const weight = Math.max(0, Math.trunc(scarWeightMilli));

  return {
    scarCount,
    blockedFieldsCount,
    abandonedApproachesCount,
    sisBoostMilli: clampMilli(scarCount * weight),
  };
}

/**
 * Steps Dual Control (`SES` gas vs `SIS` brake) + Basson circular activation +
 * post-completion refractory cooldown with novelty reset.
 *
 * Invariant: A slammed `SIS` brake (`>= brakeHaltThresholdMilli`) always halts/defers,
 * even when `SES` curiosity is at maximum (`1000`).
 */
export function evaluateBehavioralControlStep(
  state: DualControlState,
  input: BehavioralControlStepInput = {},
): BehavioralControlStepResult {
  const brakeHaltThreshold = clampMilli(input.brakeHaltThresholdMilli ?? 700);
  const brakeDeferThreshold = clampMilli(input.brakeDeferThresholdMilli ?? 550);
  const minContextFit = clampMilli(input.minContextFitMilli ?? 350);
  const activationThreshold = clampMilli(input.activationThresholdMilli ?? 300);
  const refractoryDuration = Math.max(0, Math.trunc(input.refractoryDurationTicks ?? 3));
  const noveltyResetThreshold = clampMilli(input.noveltyResetThresholdMilli ?? 700);
  const scarWeight = Math.max(0, Math.trunc(input.scarBrakeWeightMilli ?? 120));
  const rawScarDelta = Math.trunc(input.failureScarsDelta ?? 0);
  const scarDecay = Math.max(0, Math.trunc(input.scarDecayPerTick ?? 1));

  const nextScars = Math.max(0, Math.trunc(state.failureScarCount + rawScarDelta));
  // Fresh failure scars hold full brake weight on the current step; clean ticks without new scars gently decay.
  const decayedScars = rawScarDelta <= 0 && nextScars > 0
    ? Math.max(0, nextScars - scarDecay)
    : nextScars;
  const effectiveSesMilli = clampMilli(input.sesMilli ?? state.sesMilli);
  const baseSis = clampMilli(input.sisMilli ?? state.sisMilli);
  const effectiveSisMilli = clampMilli(baseSis + nextScars * scarWeight);
  const contextFitMilli = clampMilli(input.contextFitMilli ?? state.contextFitMilli);
  const cueMilli = clampMilli(input.cueMilli ?? effectiveSesMilli);
  const noveltyMilli = clampMilli(input.noveltyMilli ?? 0);
  const cueSig = input.cueSignature !== undefined ? input.cueSignature : state.lastCueSignature;

  // 1. Dual Control hard/soft SIS brake overrides even maximum SES curiosity
  if (effectiveSisMilli >= brakeHaltThreshold) {
    return {
      decision: 'halt_brake',
      allowed: false,
      effectiveSesMilli,
      effectiveSisMilli,
      netDriveMilli: 0,
      refractoryResetByNovelty: false,
      reason: `SIS brake slammed (${effectiveSisMilli} >= ${brakeHaltThreshold}); halting despite SES=${effectiveSesMilli}.`,
      nextState: {
        sesMilli: effectiveSesMilli,
        sisMilli: baseSis,
        contextFitMilli,
        momentumMilli: 0,
        refractoryRemainingTicks: state.refractoryRemainingTicks,
        lastCueSignature: cueSig,
        failureScarCount: decayedScars,
      },
    };
  }

  if (effectiveSisMilli >= brakeDeferThreshold && effectiveSisMilli >= effectiveSesMilli) {
    return {
      decision: 'defer_brake',
      allowed: false,
      effectiveSesMilli,
      effectiveSisMilli,
      netDriveMilli: 0,
      refractoryResetByNovelty: false,
      reason: `SIS brake dominates (${effectiveSisMilli} >= ${effectiveSesMilli}); deferring action.`,
      nextState: {
        sesMilli: effectiveSesMilli,
        sisMilli: baseSis,
        contextFitMilli,
        momentumMilli: Math.floor(state.momentumMilli / 2),
        refractoryRemainingTicks: state.refractoryRemainingTicks,
        lastCueSignature: cueSig,
        failureScarCount: decayedScars,
      },
    };
  }

  // 2. Post-completion refractory cooldown + novelty reset
  if (input.markCompleted === true) {
    return {
      decision: 'refractory_cooldown',
      allowed: false,
      effectiveSesMilli,
      effectiveSisMilli,
      netDriveMilli: 0,
      refractoryResetByNovelty: false,
      reason: `Action completed; entering refractory cooldown for ${refractoryDuration} tick(s).`,
      nextState: {
        sesMilli: effectiveSesMilli,
        sisMilli: baseSis,
        contextFitMilli,
        momentumMilli: 0,
        refractoryRemainingTicks: refractoryDuration,
        lastCueSignature: cueSig,
        failureScarCount: decayedScars,
      },
    };
  }

  let refractoryRemaining = Math.max(0, Math.trunc(state.refractoryRemainingTicks));
  let refractoryResetByNovelty = false;

  if (refractoryRemaining > 0) {
    const isNewCue = cueSig !== null && cueSig !== state.lastCueSignature;
    if (noveltyMilli >= noveltyResetThreshold && isNewCue) {
      refractoryResetByNovelty = true;
      refractoryRemaining = 0;
    } else {
      const nextRemaining = refractoryRemaining - 1;
      return {
        decision: 'refractory_cooldown',
        allowed: false,
        effectiveSesMilli,
        effectiveSisMilli,
        netDriveMilli: 0,
        refractoryResetByNovelty: false,
        reason: `Refractory cooldown active (${refractoryRemaining} tick(s) remaining; novelty=${noveltyMilli}).`,
        nextState: {
          sesMilli: effectiveSesMilli,
          sisMilli: baseSis,
          contextFitMilli,
          momentumMilli: 0,
          refractoryRemainingTicks: nextRemaining,
          lastCueSignature: state.lastCueSignature,
          failureScarCount: decayedScars,
        },
      };
    }
  }

  // 3. Basson circular / responsive activation: cue -> context check -> momentum
  if (contextFitMilli < minContextFit) {
    return {
      decision: 'defer_context',
      allowed: false,
      effectiveSesMilli,
      effectiveSisMilli,
      netDriveMilli: 0,
      refractoryResetByNovelty,
      reason: `Context fit too low (${contextFitMilli} < ${minContextFit}); deferring activation.`,
      nextState: {
        sesMilli: effectiveSesMilli,
        sisMilli: baseSis,
        contextFitMilli,
        momentumMilli: Math.floor(state.momentumMilli / 2),
        refractoryRemainingTicks: refractoryRemaining,
        lastCueSignature: cueSig,
        failureScarCount: decayedScars,
      },
    };
  }

  const cueResponseMilli = Math.floor((cueMilli * contextFitMilli) / 1000);
  const nextMomentumMilli = clampMilli(
    cueResponseMilli + Math.floor(state.momentumMilli / 2) - Math.floor(effectiveSisMilli / 2),
  );
  const netDriveMilli = clampMilli(
    Math.floor((effectiveSesMilli + nextMomentumMilli) / 2) - Math.floor(effectiveSisMilli / 2),
  );

  if (netDriveMilli >= activationThreshold) {
    return {
      decision: 'proceed',
      allowed: true,
      effectiveSesMilli,
      effectiveSisMilli,
      netDriveMilli,
      refractoryResetByNovelty,
      reason: refractoryResetByNovelty
        ? `Novelty reset cleared cooldown; Basson activation proceeding (netDrive=${netDriveMilli}).`
        : `Dual Control cleared activation (netDrive=${netDriveMilli}, momentum=${nextMomentumMilli}).`,
      nextState: {
        sesMilli: effectiveSesMilli,
        sisMilli: baseSis,
        contextFitMilli,
        momentumMilli: nextMomentumMilli,
        refractoryRemainingTicks: refractoryRemaining,
        lastCueSignature: cueSig,
        failureScarCount: decayedScars,
      },
    };
  }

  return {
    decision: 'idle',
    allowed: false,
    effectiveSesMilli,
    effectiveSisMilli,
    netDriveMilli,
    refractoryResetByNovelty,
    reason: `Net drive below activation threshold (${netDriveMilli} < ${activationThreshold}).`,
    nextState: {
      sesMilli: effectiveSesMilli,
      sisMilli: baseSis,
      contextFitMilli,
      momentumMilli: nextMomentumMilli,
      refractoryRemainingTicks: refractoryRemaining,
      lastCueSignature: cueSig,
      failureScarCount: decayedScars,
    },
  };
}

/** Norse organ codename for `cognition/behavioralControl.ts` (Dual Control SES/SIS, Basson loop & refractory cooldown). */
export const SKOLL_HATI_CODENAME = 'Sköll & Hati' as const;

/** Sköll & Hati (`SkollHati`) — ASCII-safe Norse codename namespace for Behavioral Control. */
export const SkollHati = {
  codename: SKOLL_HATI_CODENAME,
  createDualControlState,
  computeSisBrakeFromMimirLessons,
  evaluateBehavioralControlStep,
} as const;
