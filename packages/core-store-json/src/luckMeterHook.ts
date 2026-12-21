// @target: /packages/core-store-json/src/luckMeterHook.ts [new file] | @lang: typescript | @theory: Paired Experimental Statistics & Regression Gating
// @intent: Deterministic Cassius's Luck Meter regression hook wrapping @workspace/core evaluateLuckMeter for >= 14/20 dev gates, rewired-worlds control deltas, and optional caller-supplied sealed eval slot (never touching ODIN-sealed).

import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateLuckMeter,
  type LuckMeterEvaluation,
  type LuckMeterMarksSpec,
  type LuckMeterWorldPair,
} from '@workspace/core';

export interface LuckMeterHookInput {
  readonly buildId?: string;
  readonly minDevWins?: number;
  readonly devTotal?: number;
  readonly minSealedWins?: number;
  readonly sealedTotal?: number;
  readonly maxRewiredWins?: number;
  readonly devWorlds: readonly LuckMeterWorldPair[];
  readonly rewiredWorlds?: readonly LuckMeterWorldPair[];
  readonly sealedWorlds?: readonly LuckMeterWorldPair[];
}

export interface LuckMeterHookReport {
  readonly ok: boolean;
  readonly exitCode: 0 | 1;
  readonly buildId: string;
  readonly marksHash: string;
  readonly devPassRateMilli: number;
  readonly rewiredPassRateMilli: number | null;
  readonly rewiredDeltaMilli: number | null;
  readonly sealedPassRateMilli: number | null;
  readonly sealedSlotAttached: boolean;
  readonly evaluation: LuckMeterEvaluation;
}

function toRateMilli(wins: number, total: number): number {
  if (total <= 0) return 0;
  return Math.floor((wins * 1000) / total);
}

/**
 * Builds a deterministic 20-world dev + 20-world rewired-control fixture for regression checks.
 */
export function buildDefaultLuckMeterDevControlFixture(options: {
  readonly buildId?: string;
  readonly devWins?: number;
  readonly devTotal?: number;
  readonly rewiredWins?: number;
  readonly rewiredTotal?: number;
  readonly minDevWins?: number;
  readonly maxRewiredWins?: number;
} = {}): LuckMeterHookInput {
  const devTotal = Math.max(1, Math.trunc(options.devTotal ?? 20));
  const rewiredTotal = Math.max(1, Math.trunc(options.rewiredTotal ?? devTotal));
  const devWins = Math.max(0, Math.min(devTotal, Math.trunc(options.devWins ?? 15)));
  const rewiredWins = Math.max(0, Math.min(rewiredTotal, Math.trunc(options.rewiredWins ?? 6)));

  const devWorlds: LuckMeterWorldPair[] = [];
  for (let i = 0; i < devTotal; i += 1) {
    devWorlds.push({
      worldId: `dev-${String(i + 1).padStart(2, '0')}`,
      candidateMetric: i < devWins ? 900 : 400,
      bestBaselineMetric: 650,
    });
  }

  const rewiredWorlds: LuckMeterWorldPair[] = [];
  for (let i = 0; i < rewiredTotal; i += 1) {
    rewiredWorlds.push({
      worldId: `rewired-${String(i + 1).padStart(2, '0')}`,
      candidateMetric: i < rewiredWins ? 800 : 300,
      bestBaselineMetric: 650,
    });
  }

  return {
    buildId: options.buildId ?? 'odin-phase6c',
    minDevWins: options.minDevWins ?? 14,
    devTotal,
    maxRewiredWins: options.maxRewiredWins ?? 10,
    devWorlds,
    rewiredWorlds,
  };
}

/**
 * Runs Cassius's Luck Meter regression gate with integer milli pass-rate reporting
 * and optional caller-supplied sealed eval slot (never reads `ODIN-sealed`).
 */
export function runLuckMeterRegressionHook(input: LuckMeterHookInput): LuckMeterHookReport {
  const devTotal = Math.max(1, Math.trunc(input.devTotal ?? input.devWorlds.length));
  const minDevWins = Math.max(0, Math.trunc(input.minDevWins ?? 14));
  const sealedWorlds = input.sealedWorlds ?? [];
  const sealedSlotAttached = Array.isArray(input.sealedWorlds) && input.sealedWorlds.length > 0;
  const sealedTotal = sealedSlotAttached
    ? Math.max(0, Math.trunc(input.sealedTotal ?? sealedWorlds.length))
    : 0;
  const minSealedWins = sealedSlotAttached
    ? Math.max(0, Math.trunc(input.minSealedWins ?? Math.ceil(sealedTotal * 0.7)))
    : 0;
  const maxRewiredWins = Math.max(0, Math.trunc(input.maxRewiredWins ?? 10));

  const marks: LuckMeterMarksSpec = {
    buildId: input.buildId ?? 'odin-build',
    minDevWins,
    devTotal,
    minSealedWins,
    sealedTotal,
    maxRewiredWins,
  };

  const evaluation = evaluateLuckMeter({
    marks,
    devWorlds: input.devWorlds,
    sealedWorlds,
    rewiredWorlds: input.rewiredWorlds,
  });

  const devPassRateMilli = toRateMilli(evaluation.dev.wins, evaluation.dev.total);
  const rewiredPassRateMilli = evaluation.rewired
    ? toRateMilli(evaluation.rewired.wins, evaluation.rewired.total)
    : null;
  const rewiredDeltaMilli =
    rewiredPassRateMilli !== null ? devPassRateMilli - rewiredPassRateMilli : null;
  const sealedPassRateMilli = sealedSlotAttached
    ? toRateMilli(evaluation.sealed.wins, evaluation.sealed.total)
    : null;

  return {
    ok: evaluation.passed,
    exitCode: evaluation.passed ? 0 : 1,
    buildId: evaluation.buildId,
    marksHash: evaluation.marksHash,
    devPassRateMilli,
    rewiredPassRateMilli,
    rewiredDeltaMilli,
    sealedPassRateMilli,
    sealedSlotAttached,
    evaluation,
  };
}

export function runLuckMeterFromJsonFile(filePath: string): LuckMeterHookReport {
  const raw = fs.readFileSync(path.resolve(filePath), 'utf8');
  const parsed = JSON.parse(raw) as LuckMeterHookInput;
  return runLuckMeterRegressionHook(parsed);
}

export function formatLuckMeterHookReport(report: LuckMeterHookReport): string {
  const ev = report.evaluation;
  const lines = [
    `luck-meter (${report.buildId}): ${report.ok ? 'PASS' : 'FAIL'} (exit ${report.exitCode}, marksHash=${report.marksHash})`,
    `  dev: ${ev.dev.wins}/${ev.dev.total} (${report.devPassRateMilli}‰) [${ev.devPassed ? 'PASS' : 'FAIL'}]`,
  ];
  if (ev.rewired) {
    lines.push(
      `  rewired control: ${ev.rewired.wins}/${ev.rewired.total} (${report.rewiredPassRateMilli}‰, delta=${report.rewiredDeltaMilli}‰) [${ev.rewiredControlPassed ? 'PASS' : 'FAIL'}]`,
    );
  }
  if (report.sealedSlotAttached) {
    lines.push(
      `  sealed slot: ${ev.sealed.wins}/${ev.sealed.total} (${report.sealedPassRateMilli}‰) [${ev.sealedPassed ? 'PASS' : 'FAIL'}]`,
    );
  } else {
    lines.push('  sealed slot: not attached (caller-supplied only; ODIN-sealed untouched)');
  }
  if (ev.hardFailed) {
    lines.push(`  KILL flags: ${ev.killReasons.join(', ')}`);
  }
  return lines.join('\n');
}
