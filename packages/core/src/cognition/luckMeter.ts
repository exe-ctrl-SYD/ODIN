// @target: /packages/core/src/cognition/luckMeter.ts [new file] | @lang: typescript | @theory: Paired Experimental Statistics & Non-Parametric Sign Tests
// @intent: Cassius Ng's shared Luck Meter scorer: scores candidate vs best baseline win/loss/tie per seeded world (never averaged), enforces two fixed gates + rewired-world control + instant KILL hard fails.

import { compareCodeUnit } from '../kernel/fixedMath';

export interface LuckMeterHardFailFlags {
  readonly canonHashChanged?: boolean;
  readonly truthPruned?: boolean;
  readonly mirrorDoubleCounted?: boolean;
  readonly massDriftNonZero?: boolean;
  readonly replayDrifted?: boolean;
  readonly autoMergeEmitted?: boolean;
  readonly ungroundedOutput?: boolean;
}

export interface LuckMeterWorldPair {
  readonly worldId: string;
  readonly candidateMetric: number;
  readonly bestBaselineMetric: number;
  readonly higherIsBetter?: boolean;
  readonly hardFails?: LuckMeterHardFailFlags;
}

export interface LuckMeterMarksSpec {
  readonly buildId: string;
  readonly minDevWins: number;
  readonly devTotal: number;
  readonly minSealedWins: number;
  readonly sealedTotal: number;
  readonly maxRewiredWins?: number;
}

export type LuckMeterWorldOutcome = 'win' | 'loss' | 'tie';

export interface LuckMeterGateSummary {
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly total: number;
  readonly outcomes: ReadonlyArray<{
    readonly worldId: string;
    readonly outcome: LuckMeterWorldOutcome;
    readonly candidateMetric: number;
    readonly bestBaselineMetric: number;
  }>;
}

export interface LuckMeterEvaluation {
  readonly buildId: string;
  readonly marksHash: string;
  readonly passed: boolean;
  readonly devPassed: boolean;
  readonly sealedPassed: boolean;
  readonly rewiredControlPassed: boolean;
  readonly hardFailed: boolean;
  readonly killReasons: readonly string[];
  readonly dev: LuckMeterGateSummary;
  readonly sealed: LuckMeterGateSummary;
  readonly rewired?: LuckMeterGateSummary;
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function computeLuckMeterMarksHash(marks: LuckMeterMarksSpec): string {
  const keys = [
    `buildId=${marks.buildId}`,
    `minDevWins=${marks.minDevWins}/${marks.devTotal}`,
    `minSealedWins=${marks.minSealedWins}/${marks.sealedTotal}`,
    `maxRewiredWins=${marks.maxRewiredWins ?? 'none'}`,
  ];
  return fnv1aHex(keys.join('|'));
}

function collectHardFails(splitLabel: string, pair: LuckMeterWorldPair, out: string[]): void {
  const flags = pair.hardFails;
  if (!flags) return;
  const entries: Array<[keyof LuckMeterHardFailFlags, string]> = [
    ['canonHashChanged', 'canon_hash_changed'],
    ['truthPruned', 'truth_pruned'],
    ['mirrorDoubleCounted', 'mirror_double_counted'],
    ['massDriftNonZero', 'mass_drift_nonzero'],
    ['replayDrifted', 'replay_drifted'],
    ['autoMergeEmitted', 'auto_merge_emitted'],
    ['ungroundedOutput', 'ungrounded_output'],
  ];
  for (const [k, label] of entries) {
    if (flags[k] === true) {
      out.push(`KILL[${splitLabel}:${pair.worldId}]:${label}`);
    }
  }
}

function scoreSplit(
  splitLabel: string,
  pairs: readonly LuckMeterWorldPair[],
  killReasons: string[],
): LuckMeterGateSummary {
  const ordered = [...pairs].sort((a, b) => compareCodeUnit(a.worldId, b.worldId));
  let wins = 0;
  let losses = 0;
  let ties = 0;
  const outcomes: Array<{
    readonly worldId: string;
    readonly outcome: LuckMeterWorldOutcome;
    readonly candidateMetric: number;
    readonly bestBaselineMetric: number;
  }> = [];

  for (const pair of ordered) {
    collectHardFails(splitLabel, pair, killReasons);
    const higher = pair.higherIsBetter !== false;
    let outcome: LuckMeterWorldOutcome = 'tie';
    if (higher) {
      if (pair.candidateMetric > pair.bestBaselineMetric) outcome = 'win';
      else if (pair.candidateMetric < pair.bestBaselineMetric) outcome = 'loss';
    } else {
      if (pair.candidateMetric < pair.bestBaselineMetric) outcome = 'win';
      else if (pair.candidateMetric > pair.bestBaselineMetric) outcome = 'loss';
    }
    if (outcome === 'win') wins += 1;
    else if (outcome === 'loss') losses += 1;
    else ties += 1;
    outcomes.push({
      worldId: pair.worldId,
      outcome,
      candidateMetric: pair.candidateMetric,
      bestBaselineMetric: pair.bestBaselineMetric,
    });
  }

  return {
    wins,
    losses,
    ties,
    total: ordered.length,
    outcomes,
  };
}

/**
 * Evaluates a build against fixed pre-signed dev and sealed gates + optional rewired-worlds control.
 * Any hard-fail flag sets `hardFailed: true` and `passed: false` immediately regardless of win rate.
 */
export function evaluateLuckMeter(input: {
  readonly marks: LuckMeterMarksSpec;
  readonly devWorlds: readonly LuckMeterWorldPair[];
  readonly sealedWorlds: readonly LuckMeterWorldPair[];
  readonly rewiredWorlds?: readonly LuckMeterWorldPair[];
}): LuckMeterEvaluation {
  const killReasons: string[] = [];
  const dev = scoreSplit('dev', input.devWorlds, killReasons);
  const sealed = scoreSplit('sealed', input.sealedWorlds, killReasons);
  const rewired = input.rewiredWorlds
    ? scoreSplit('rewired', input.rewiredWorlds, killReasons)
    : undefined;

  const devPassed =
    dev.total >= input.marks.devTotal && dev.wins >= input.marks.minDevWins;
  const sealedPassed =
    sealed.total >= input.marks.sealedTotal && sealed.wins >= input.marks.minSealedWins;
  const rewiredControlPassed = !rewired
    ? true
    : rewired.wins <= (input.marks.maxRewiredWins ?? Math.max(0, input.marks.minDevWins - 1));
  const hardFailed = killReasons.length > 0;
  const passed = !hardFailed && devPassed && sealedPassed && rewiredControlPassed;

  return {
    buildId: input.marks.buildId,
    marksHash: computeLuckMeterMarksHash(input.marks),
    passed,
    devPassed,
    sealedPassed,
    rewiredControlPassed,
    hardFailed,
    killReasons,
    dev,
    sealed,
    ...(rewired ? { rewired } : {}),
  };
}
