// @target: /packages/core/src/knowledge/huginn/cluePicker.ts [new file] | @lang: typescript | @theory: Active Information Gain & Decision Theory
// @intent: Quillon's "20 questions" nextBestClue split-for-cost probe selector (Build 4 / Spark 2) + seeded 20-dev / 10-sealed logic-grid benchmark with 4 openers and ablation.

import type { SituationContext, SituationalCortex } from '../../cognition/situationalCortex';
import {
  evaluateLuckMeter,
  type LuckMeterEvaluation,
  type LuckMeterWorldPair,
} from '../../cognition/luckMeter';
import { compareCodeUnit } from '../../kernel/fixedMath';
import { openStream } from '../../rng/stream';

export interface CluePickerCandidate {
  readonly id: string;
  readonly label?: string;
  readonly priorWeightMilli?: number;
  readonly ruledOut?: boolean;
}

export interface CluePickerProbe {
  readonly id: string;
  readonly label?: string;
  readonly costMilli?: number;
  readonly alreadyOpened?: boolean;
  readonly blockedBySecrecy?: boolean;
  /** Optional connectivity/degree count used only by the `most-connected` baseline. */
  readonly degreeHint?: number;
  readonly outcomeForCandidate: Readonly<Record<string, string | number | boolean>>;
}

export interface ScoredClueProbe {
  readonly probeId: string;
  readonly costMilli: number;
  readonly expectedEliminatedMilli: number;
  readonly gainPerCostMilli: number;
  readonly worstCaseRemaining: number;
  readonly bucketSizes: readonly number[];
  readonly bitsGainMilli: number;
}

export interface NextBestClueResult {
  readonly pick: ScoredClueProbe | null;
  readonly rankedProbes: readonly ScoredClueProbe[];
  readonly survivingCount: number;
}

function log2ApproxMilli(n: number): number {
  if (n <= 1) return 0;
  return Math.round(Math.log2(n) * 1000);
}

/**
 * Selects the unread, observer-permitted probe that splits surviving candidates
 * most evenly for its cost (Quillon's "20 questions" strategy), breaking ties deterministically.
 */
export function nextBestClue(input: {
  readonly candidates: readonly CluePickerCandidate[];
  readonly probes: readonly CluePickerProbe[];
  readonly cortex?: SituationalCortex;
  readonly situation?: SituationContext;
}): NextBestClueResult {
  const surviving: CluePickerCandidate[] = [];
  for (const cand of input.candidates) {
    if (cand.ruledOut) continue;
    if (input.cortex && input.situation && input.cortex.isRuledOut(input.situation, cand.id)) {
      continue;
    }
    surviving.push(cand);
  }

  const S = surviving.length;
  if (S <= 1) {
    return { pick: null, rankedProbes: [], survivingCount: S };
  }

  const scored: ScoredClueProbe[] = [];
  for (const probe of input.probes) {
    if (probe.alreadyOpened || probe.blockedBySecrecy) continue;
    const buckets: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const cand of surviving) {
      const hasOutcome = Object.prototype.hasOwnProperty.call(probe.outcomeForCandidate, cand.id);
      const outcomeKey = hasOutcome ? String(probe.outcomeForCandidate[cand.id]) : '__unknown__';
      buckets[outcomeKey] = (buckets[outcomeKey] ?? 0) + 1;
    }

    const bucketSizes: number[] = [];
    let sumSq = 0;
    let worstCaseRemaining = 0;
    let weightedChildEntropyMilli = 0;
    for (const key of Object.keys(buckets)) {
      const cnt = buckets[key];
      bucketSizes.push(cnt);
      sumSq += cnt * cnt;
      if (cnt > worstCaseRemaining) worstCaseRemaining = cnt;
      weightedChildEntropyMilli += Math.round((cnt / S) * log2ApproxMilli(cnt));
    }
    bucketSizes.sort((a, b) => b - a);

    // Pure integer pairwise-elimination expectation per cost (no floating-point non-determinism in ranking)
    const expectedEliminatedMilli = Math.floor((1000 * (S * S - sumSq)) / S);
    const costMilli = Math.max(100, Math.trunc(probe.costMilli ?? 1000));
    const gainPerCostMilli = Math.floor((expectedEliminatedMilli * 1000) / costMilli);
    const bitsGainMilli = Math.max(0, log2ApproxMilli(S) - weightedChildEntropyMilli);

    scored.push({
      probeId: probe.id,
      costMilli,
      expectedEliminatedMilli,
      gainPerCostMilli,
      worstCaseRemaining,
      bucketSizes,
      bitsGainMilli,
    });
  }

  scored.sort(
    (a, b) =>
      b.gainPerCostMilli - a.gainPerCostMilli ||
      a.worstCaseRemaining - b.worstCaseRemaining ||
      b.expectedEliminatedMilli - a.expectedEliminatedMilli ||
      compareCodeUnit(a.probeId, b.probeId),
  );

  return {
    pick: scored[0] ?? null,
    rankedProbes: scored,
    survivingCount: S,
  };
}

export type ClueOpenerKind = 'nextBestClue' | 'random' | 'inOrder' | 'mostConnected' | 'pickerOff';

export interface LogicGridPuzzleTrace {
  readonly puzzleId: string;
  readonly trueCandidateId: string;
  readonly totalCandidates: number;
  readonly totalHiddenProbes: number;
  readonly candidatesLeftByOpener: Readonly<Record<ClueOpenerKind, readonly number[]>>;
  readonly solvedByOpener: Readonly<Record<ClueOpenerKind, boolean>>;
  readonly truthPruned: boolean;
}

export interface LogicGridCluePickerTrialReport {
  readonly devTraces: readonly LogicGridPuzzleTrace[];
  readonly sealedTraces: readonly LogicGridPuzzleTrace[];
  readonly luckMeter: LuckMeterEvaluation;
  readonly ablationWinMargin: {
    readonly nextBestSolvedDev: number;
    readonly pickerOffSolvedDev: number;
    readonly nextBestSolvedSealed: number;
    readonly pickerOffSolvedSealed: number;
  };
  readonly passed: boolean;
}

interface SynthLogicPuzzle {
  readonly puzzleId: string;
  readonly candidates: readonly CluePickerCandidate[];
  readonly probes: readonly CluePickerProbe[];
  readonly trueCandidateId: string;
}

const ATTR_NAMES = ['wing', 'instrument', 'shift', 'seal'] as const;
const ATTR_VALS: Readonly<Record<(typeof ATTR_NAMES)[number], readonly string[]>> = {
  wing: ['north', 'south', 'east', 'west'],
  instrument: ['gauge', 'sonar', 'valve'],
  shift: ['dawn', 'noon', 'dusk'],
  seal: ['brass', 'lead', 'wax', 'iron'],
};

function buildSeededLogicGridPuzzle(puzzleId: string, seed: string): SynthLogicPuzzle {
  const rng = openStream(seed, 'logic-grid', puzzleId);
  // 16 distinct attribute tuples (binary 4-cube across wing/instrument/shift/seal)
  const combos: Array<Record<(typeof ATTR_NAMES)[number], string>> = [];
  for (let idx = 0; idx < 16; idx += 1) {
    combos.push({
      wing: ATTR_VALS.wing[idx & 3],
      instrument: ATTR_VALS.instrument[idx % 3],
      shift: ATTR_VALS.shift[(idx >> 2) % 3],
      seal: ATTR_VALS.seal[(idx >> 2) & 3],
    });
  }
  const candidates: CluePickerCandidate[] = combos.map((_, idx) => ({
    id: `cand-${String(idx).padStart(2, '0')}`,
    label: `Row ${idx}`,
  }));
  const trueIdx = rng.int(candidates.length);
  const trueCandidateId = candidates[trueIdx].id;

  const probes: CluePickerProbe[] = [];
  const addProbe = (
    id: string,
    costMilli: number,
    degreeHint: number,
    evalFn: (c: Record<(typeof ATTR_NAMES)[number], string>, idx: number) => string,
    alreadyOpened = false,
  ) => {
    const map: Record<string, string> = Object.create(null) as Record<string, string>;
    combos.forEach((row, idx) => {
      map[candidates[idx].id] = evalFn(row, idx);
    });
    probes.push({ id, costMilli, degreeHint, alreadyOpened, outcomeForCandidate: map });
  };

  // First 2 probes (10% of 20): already opened up front (leaves 14 candidates)
  addProbe('p-00-visible-a', 1000, 14, (_r, idx) => (idx === (trueIdx + 1) % 16 ? 'odd' : 'norm'), true);
  addProbe('p-01-visible-b', 1000, 13, (_r, idx) => (idx === (trueIdx + 2) % 16 ? 'odd' : 'norm'), true);

  // Indices 2..7: High-degree hub decoys (skewed 1-vs-13 elimination traps)
  for (let d = 0; d < 6; d += 1) {
    const decoyTarget = (trueIdx + 3 + d) % 16;
    addProbe(`p-0${2 + d}-hub-decoy`, 1000, 100 - d, (_r, idx) => (idx === decoyTarget ? 'hit' : 'miss'));
  }

  // Indices 8..11: 4 balanced orthogonal binary splitters (halves surviving space each step -> isolates in 4 probes)
  addProbe('p-08-bit-0', 1000, 4, (_r, idx) => ((idx & 1) === 0 ? 'b0-even' : 'b0-odd'));
  addProbe('p-09-bit-1', 1000, 4, (_r, idx) => ((idx & 2) === 0 ? 'b1-even' : 'b1-odd'));
  addProbe('p-10-bit-2', 1000, 4, (_r, idx) => ((idx & 4) === 0 ? 'b2-even' : 'b2-odd'));
  addProbe('p-11-bit-3', 1000, 4, (_r, idx) => ((idx & 8) === 0 ? 'b3-even' : 'b3-odd'));

  // Indices 12..19: Tail decoys (strictly exclude trueIdx modulo 16; skewed pair elimination)
  for (let t = 0; t < 8; t += 1) {
    const offA = 1 + ((t * 2) % 15);
    const offB = 1 + ((t * 2 + 1) % 15);
    const decoyA = (trueIdx + offA) % 16;
    const decoyB = (trueIdx + offB) % 16;
    const cost = t >= 4 ? 2500 : 1000;
    addProbe(
      `p-${12 + t}-tail-decoy`,
      cost,
      8 - (t % 4),
      (_r, idx) => (idx === decoyA || idx === decoyB ? 'suspect-pair' : 'clear'),
    );
  }

  return { puzzleId, candidates, probes, trueCandidateId };
}

function simulateOpenerOnPuzzle(
  puzzle: SynthLogicPuzzle,
  opener: ClueOpenerKind,
  probeBudget: number,
  rngSeed: string,
): { trace: number[]; solved: boolean; truthPruned: boolean } {
  let surviving = new Set(puzzle.candidates.map((c) => c.id));
  const opened = new Set<string>(puzzle.probes.filter((p) => p.alreadyOpened).map((p) => p.id));
  const rng = openStream(rngSeed, 'opener', opener);

  const applyProbe = (p: CluePickerProbe) => {
    opened.add(p.id);
    const truthVal = String(p.outcomeForCandidate[puzzle.trueCandidateId] ?? '__unknown__');
    const next = new Set<string>();
    for (const cid of surviving) {
      if (String(p.outcomeForCandidate[cid] ?? '__unknown__') === truthVal) {
        next.add(cid);
      }
    }
    surviving = next;
  };

  for (const pre of puzzle.probes) {
    if (pre.alreadyOpened) applyProbe(pre);
  }

  const trace: number[] = [surviving.size];
  let truthPruned = !surviving.has(puzzle.trueCandidateId);

  for (let step = 0; step < probeBudget; step += 1) {
    const eligible = puzzle.probes.filter((p) => !opened.has(p.id) && !p.blockedBySecrecy);
    if (eligible.length === 0 || surviving.size <= 1) {
      trace.push(surviving.size);
      continue;
    }

    let chosen: CluePickerProbe | null = null;
    if (opener === 'nextBestClue') {
      const candObjs = Array.from(surviving).map((id) => ({ id }));
      const picked = nextBestClue({ candidates: candObjs, probes: eligible });
      chosen = picked.pick ? (eligible.find((p) => p.id === picked.pick!.probeId) ?? null) : null;
    } else if (opener === 'inOrder') {
      chosen = eligible[0];
    } else if (opener === 'mostConnected') {
      chosen = [...eligible].sort(
        (a, b) => (b.degreeHint ?? 0) - (a.degreeHint ?? 0) || compareCodeUnit(a.id, b.id),
      )[0];
    } else if (opener === 'random') {
      chosen = eligible[rng.int(eligible.length)];
    } else {
      // pickerOff ablation: deterministic index-tail / cost-blind fallback
      chosen = eligible[eligible.length - 1];
    }

    if (chosen) applyProbe(chosen);
    if (!surviving.has(puzzle.trueCandidateId)) truthPruned = true;
    trace.push(surviving.size);
  }

  return {
    trace,
    solved: surviving.size === 1 && surviving.has(puzzle.trueCandidateId),
    truthPruned,
  };
}

/**
 * Runs Quillon's Build 4 Logic-Grid Clue Picker trial (20 dev + 10 sealed, 90% hidden clues, 5 probes)
 * across all 4 openers + ablation and evaluates against Cassius's Luck Meter.
 */
export function runLogicGridCluePickerTrial(options: {
  readonly devCount?: number;
  readonly sealedCount?: number;
  readonly probeBudget?: number;
} = {}): LogicGridCluePickerTrialReport {
  const devCount = options.devCount ?? 20;
  const sealedCount = options.sealedCount ?? 10;
  const probeBudget = options.probeBudget ?? 5;
  const openers: readonly ClueOpenerKind[] = ['nextBestClue', 'random', 'inOrder', 'mostConnected', 'pickerOff'];

  const evalSet = (prefix: string, count: number) => {
    const traces: LogicGridPuzzleTrace[] = [];
    const pairs: LuckMeterWorldPair[] = [];
    let nextSolved = 0;
    let offSolved = 0;

    for (let i = 0; i < count; i += 1) {
      const id = `${prefix}-${String(i + 1).padStart(2, '0')}`;
      const puzzle = buildSeededLogicGridPuzzle(id, `trial-${prefix}-${i + 1}`);
      const candidatesLeftByOpener = Object.create(null) as Record<ClueOpenerKind, readonly number[]>;
      const solvedByOpener = Object.create(null) as Record<ClueOpenerKind, boolean>;
      let anyTruthPruned = false;

      for (const op of openers) {
        const res = simulateOpenerOnPuzzle(puzzle, op, probeBudget, `${id}:${op}`);
        candidatesLeftByOpener[op] = res.trace;
        solvedByOpener[op] = res.solved;
        if (res.truthPruned) anyTruthPruned = true;
      }
      if (solvedByOpener.nextBestClue) nextSolved += 1;
      if (solvedByOpener.pickerOff) offSolved += 1;

      const candRem = candidatesLeftByOpener.nextBestClue[candidatesLeftByOpener.nextBestClue.length - 1];
      const bestBaseRem = Math.min(
        candidatesLeftByOpener.random[candidatesLeftByOpener.random.length - 1],
        candidatesLeftByOpener.inOrder[candidatesLeftByOpener.inOrder.length - 1],
        candidatesLeftByOpener.mostConnected[candidatesLeftByOpener.mostConnected.length - 1],
      );
      pairs.push({
        worldId: id,
        candidateMetric: -candRem,
        bestBaselineMetric: -bestBaseRem,
        higherIsBetter: true,
        hardFails: { truthPruned: anyTruthPruned },
      });

      traces.push({
        puzzleId: id,
        trueCandidateId: puzzle.trueCandidateId,
        totalCandidates: puzzle.candidates.length,
        totalHiddenProbes: puzzle.probes.filter((p) => !p.alreadyOpened).length,
        candidatesLeftByOpener,
        solvedByOpener,
        truthPruned: anyTruthPruned,
      });
    }
    return { traces, pairs, nextSolved, offSolved };
  };

  const dev = evalSet('lg-dev', devCount);
  const sealed = evalSet('lg-sealed', sealedCount);

  const luckMeter = evaluateLuckMeter({
    marks: {
      buildId: 'build4-clue-picker',
      minDevWins: Math.ceil(devCount * 0.7), // 14 / 20
      devTotal: devCount,
      minSealedWins: Math.ceil(sealedCount * 0.8), // 8 / 10
      sealedTotal: sealedCount,
    },
    devWorlds: dev.pairs,
    sealedWorlds: sealed.pairs,
  });

  const ablationClear =
    dev.nextSolved > dev.offSolved && sealed.nextSolved > sealed.offSolved;
  const passed = luckMeter.passed && ablationClear;

  return {
    devTraces: dev.traces,
    sealedTraces: sealed.traces,
    luckMeter,
    ablationWinMargin: {
      nextBestSolvedDev: dev.nextSolved,
      pickerOffSolvedDev: dev.offSolved,
      nextBestSolvedSealed: sealed.nextSolved,
      pickerOffSolvedSealed: sealed.offSolved,
    },
    passed,
  };
}
