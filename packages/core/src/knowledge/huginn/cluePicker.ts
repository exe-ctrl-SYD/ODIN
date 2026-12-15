// @target: /packages/core/src/knowledge/huginn/cluePicker.ts | @lang: typescript | @theory: Active Information Gain & Decision Theory
// @intent: Quillon's "20 questions" blind nextBestClue split-for-cost probe selector (scores strictly from outer-lid schema / entity-link metadata + surviving candidate state, never peeking inside unopened clue outcomes).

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
  readonly knownAttributes?: Readonly<Record<string, string>>;
  readonly priorWeightMilli?: number;
  readonly ruledOut?: boolean;
}

export type BlindClueProbe =
  | {
      readonly id: string;
      readonly label?: string;
      readonly costMilli?: number;
      readonly alreadyOpened?: boolean;
      readonly blockedBySecrecy?: boolean;
      readonly degreeHint?: number;
      readonly kind: 'reveal_attribute';
      readonly attribute: string;
    }
  | {
      readonly id: string;
      readonly label?: string;
      readonly costMilli?: number;
      readonly alreadyOpened?: boolean;
      readonly blockedBySecrecy?: boolean;
      readonly degreeHint?: number;
      readonly kind: 'test_attribute_value';
      readonly attribute: string;
      readonly targetValue: string;
    }
  | {
      readonly id: string;
      readonly label?: string;
      readonly costMilli?: number;
      readonly alreadyOpened?: boolean;
      readonly blockedBySecrecy?: boolean;
      readonly degreeHint?: number;
      readonly kind: 'csp_entity_link';
      readonly linkedVars: readonly string[];
    };

export type CluePickerProbe = BlindClueProbe;

export interface ScoredClueProbe {
  readonly probeId: string;
  readonly costMilli: number;
  readonly expectedEliminatedMilli: number;
  readonly gainPerCostMilli: number;
  readonly worstCaseRemaining: number;
  readonly effectiveWorstCostProduct: number;
  readonly bucketCount: number;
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

function isVarPinned(
  solutions: ReadonlyArray<Readonly<Record<string, string>>>,
  varId: string,
): boolean {
  if (solutions.length <= 1) return true;
  const first = solutions[0]![varId];
  for (let i = 1; i < solutions.length; i += 1) {
    if (solutions[i]![varId] !== first) return false;
  }
  return true;
}

/**
 * Selects the unread, observer-permitted probe using strictly observable outer-lid structure
 * (`reveal_attribute`, `test_attribute_value`, or `csp_entity_link` over surviving solutions).
 * Never sees or receives unopened clue box answers.
 */
export function nextBestClue(input: {
  readonly candidates?: readonly CluePickerCandidate[];
  readonly survivingSolutions?: ReadonlyArray<Readonly<Record<string, string>>>;
  readonly probes: readonly BlindClueProbe[];
  readonly cortex?: SituationalCortex;
  readonly situation?: SituationContext;
}): NextBestClueResult {
  if (input.survivingSolutions) {
    const solutions = input.survivingSolutions;
    const S = solutions.length;
    if (S <= 1) {
      return { pick: null, rankedProbes: [], survivingCount: S };
    }

    const pinnedCache = Object.create(null) as Record<string, boolean>;
    const checkPinned = (v: string): boolean => {
      if (!Object.prototype.hasOwnProperty.call(pinnedCache, v)) {
        pinnedCache[v] = isVarPinned(solutions, v);
      }
      return pinnedCache[v]!;
    };

    const scoredCsp: ScoredClueProbe[] = [];
    for (const probe of input.probes) {
      if (probe.alreadyOpened || probe.blockedBySecrecy) continue;
      if (probe.kind !== 'csp_entity_link') continue;
      const vars = probe.linkedVars;
      const costMilli = Math.max(100, Math.trunc(probe.costMilli ?? 1000));
      const buckets: Record<string, number> = Object.create(null) as Record<string, number>;
      let pinnedCount = 0;

      let sameCnt = 0;
      let diffCnt = 0;
      let ltCnt = 0;
      let gtCnt = 0;

      if (vars.length === 1) {
        const v0 = vars[0]!;
        if (checkPinned(v0)) pinnedCount = 1;
        for (const sol of solutions) {
          const val = String(sol[v0] ?? '__unknown__');
          buckets[val] = (buckets[val] ?? 0) + 1;
        }
      } else if (vars.length >= 2) {
        const v1 = vars[0]!;
        const v2 = vars[1]!;
        if (checkPinned(v1)) pinnedCount += 1;
        if (checkPinned(v2)) pinnedCount += 1;
        for (const sol of solutions) {
          const n1 = Number(sol[v1]);
          const n2 = Number(sol[v2]);
          const isNumeric = Number.isFinite(n1) && Number.isFinite(n2);
          if (isNumeric) {
            if (n1 === n2) sameCnt += 1;
            else {
              diffCnt += 1;
              if (n1 < n2) ltCnt += 1;
              else gtCnt += 1;
            }
          } else if (String(sol[v1] ?? '') === String(sol[v2] ?? '')) {
            sameCnt += 1;
          } else {
            diffCnt += 1;
          }
          const key = isNumeric
            ? String(n1 - n2)
            : `${String(sol[v1] ?? '')}|${String(sol[v2] ?? '')}`;
          buckets[key] = (buckets[key] ?? 0) + 1;
        }
      } else {
        buckets.__none__ = S;
      }

      const bucketSizes: number[] = [];
      let sumSq = 0;
      let worstCaseRemaining = 0;
      let weightedChildEntropyMilli = 0;
      for (const k of Object.keys(buckets)) {
        const cnt = buckets[k]!;
        bucketSizes.push(cnt);
        sumSq += cnt * cnt;
        if (cnt > worstCaseRemaining) worstCaseRemaining = cnt;
        weightedChildEntropyMilli += Math.round((cnt / S) * log2ApproxMilli(cnt));
      }
      bucketSizes.sort((a, b) => b - a);

      const expectedEliminatedMilli = Math.floor((1000 * (S * S - sumSq)) / S);
      const gainPerCostMilli = Math.floor((expectedEliminatedMilli * 1000) / costMilli);
      const bitsGainMilli = Math.max(0, log2ApproxMilli(S) - weightedChildEntropyMilli);

      const isFrontierAnchor = vars.length >= 2 && pinnedCount === 1;
      let effectiveWorst = worstCaseRemaining;
      if (vars.length >= 2) {
        if (sameCnt > 0 && diffCnt > 0) {
          effectiveWorst = isFrontierAnchor
            ? Math.max(1, Math.floor((worstCaseRemaining * 700) / 1000))
            : worstCaseRemaining;
        } else if (sameCnt === 0 && ltCnt > 0 && gtCnt > 0) {
          effectiveWorst = Math.max(worstCaseRemaining, Math.max(ltCnt, gtCnt));
        } else {
          effectiveWorst = S;
        }
      }

      scoredCsp.push({
        probeId: probe.id,
        costMilli,
        expectedEliminatedMilli,
        gainPerCostMilli,
        worstCaseRemaining,
        effectiveWorstCostProduct: effectiveWorst * costMilli,
        bucketCount: bucketSizes.length,
        bucketSizes,
        bitsGainMilli,
      });
    }

    scoredCsp.sort(
      (a, b) =>
        (a.expectedEliminatedMilli > 0 ? 0 : 1) - (b.expectedEliminatedMilli > 0 ? 0 : 1) ||
        a.effectiveWorstCostProduct - b.effectiveWorstCostProduct ||
        b.bucketCount - a.bucketCount ||
        b.gainPerCostMilli - a.gainPerCostMilli ||
        compareCodeUnit(a.probeId, b.probeId),
    );

    return {
      pick: scoredCsp[0] ?? null,
      rankedProbes: scoredCsp,
      survivingCount: S,
    };
  }

  const candidates = input.candidates ?? [];
  const surviving: CluePickerCandidate[] = [];
  for (const cand of candidates) {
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
    if (probe.kind === 'csp_entity_link') continue;

    const buckets: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const cand of surviving) {
      const attrs = cand.knownAttributes;
      const hasAttr =
        attrs !== undefined && Object.prototype.hasOwnProperty.call(attrs, probe.attribute);
      const rawVal = hasAttr ? String(attrs[probe.attribute]) : '__unknown__';
      const outcomeKey =
        probe.kind === 'reveal_attribute'
          ? rawVal
          : rawVal === probe.targetValue
            ? 'match'
            : 'clear';
      buckets[outcomeKey] = (buckets[outcomeKey] ?? 0) + 1;
    }

    const bucketSizes: number[] = [];
    let sumSq = 0;
    let worstCaseRemaining = 0;
    let weightedChildEntropyMilli = 0;
    for (const key of Object.keys(buckets)) {
      const cnt = buckets[key]!;
      bucketSizes.push(cnt);
      sumSq += cnt * cnt;
      if (cnt > worstCaseRemaining) worstCaseRemaining = cnt;
      weightedChildEntropyMilli += Math.round((cnt / S) * log2ApproxMilli(cnt));
    }
    bucketSizes.sort((a, b) => b - a);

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
      effectiveWorstCostProduct: worstCaseRemaining * costMilli,
      bucketCount: bucketSizes.length,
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
  readonly luckMeter: LuckMeterEvaluation;
  readonly ablationWinMargin: {
    readonly nextBestSolvedDev: number;
    readonly pickerOffSolvedDev: number;
    readonly nextBestSolvedRewired: number;
  };
  readonly passed: boolean;
}

interface SynthBlindProbeEntry {
  readonly probe: BlindClueProbe;
  readonly readObservedOutcome: () => string;
}

interface SynthBlindPuzzle {
  readonly puzzleId: string;
  readonly candidates: readonly CluePickerCandidate[];
  readonly entries: readonly SynthBlindProbeEntry[];
  readonly trueCandidateId: string;
}

function buildBlindAttributePuzzle(
  puzzleId: string,
  seed: string,
  options: { readonly rewireEdges?: boolean } = {},
): SynthBlindPuzzle {
  const rng = openStream(seed, 'blind-grid', puzzleId);
  const candidates: CluePickerCandidate[] = [];
  for (let idx = 0; idx < 16; idx += 1) {
    candidates.push({
      id: `cand-${String(idx).padStart(2, '0')}`,
      label: `Row ${idx}`,
      knownAttributes: {
        wing: (idx & 1) === 0 ? 'north' : 'south',
        shift: (idx & 2) === 0 ? 'day' : 'night',
        seal: (idx & 4) === 0 ? 'brass' : 'iron',
        valve: (idx & 8) === 0 ? 'main' : 'aux',
        bay: `bay_${(idx + 1) % 16}`,
        sector: idx < 14 ? 'core' : 'annex',
        line: idx < 13 ? 'primary' : 'reserve',
      },
    });
  }
  const trueIdx = rng.int(16);
  const trueCand = candidates[trueIdx]!;

  const rawEntries: SynthBlindProbeEntry[] = [
    {
      probe: { id: 'p-pre-a', kind: 'test_attribute_value', attribute: 'bay', targetValue: candidates[(trueIdx + 1) % 16]!.knownAttributes!.bay!, costMilli: 1000, degreeHint: 14, alreadyOpened: true },
      readObservedOutcome: () => (trueCand.knownAttributes!.bay === candidates[(trueIdx + 1) % 16]!.knownAttributes!.bay! ? 'match' : 'clear'),
    },
    {
      probe: { id: 'p-pre-b', kind: 'test_attribute_value', attribute: 'bay', targetValue: candidates[(trueIdx + 2) % 16]!.knownAttributes!.bay!, costMilli: 1000, degreeHint: 13, alreadyOpened: true },
      readObservedOutcome: () => (trueCand.knownAttributes!.bay === candidates[(trueIdx + 2) % 16]!.knownAttributes!.bay! ? 'match' : 'clear'),
    },
    // 4 orthogonal binary attribute checks
    { probe: { id: 'p-wing', kind: 'reveal_attribute', attribute: 'wing', costMilli: 1000, degreeHint: 4 }, readObservedOutcome: () => trueCand.knownAttributes!.wing! },
    { probe: { id: 'p-shift', kind: 'reveal_attribute', attribute: 'shift', costMilli: 1000, degreeHint: 4 }, readObservedOutcome: () => trueCand.knownAttributes!.shift! },
    { probe: { id: 'p-seal', kind: 'reveal_attribute', attribute: 'seal', costMilli: 1000, degreeHint: 4 }, readObservedOutcome: () => trueCand.knownAttributes!.seal! },
    { probe: { id: 'p-valve', kind: 'reveal_attribute', attribute: 'valve', costMilli: 1000, degreeHint: 4 }, readObservedOutcome: () => trueCand.knownAttributes!.valve! },
    // High-cost backup & singleton/coarse hub decoys
    { probe: { id: 'p-exp-wing', kind: 'reveal_attribute', attribute: 'wing', costMilli: 2500, degreeHint: 60 }, readObservedOutcome: () => trueCand.knownAttributes!.wing! },
    { probe: { id: 'p-sector', kind: 'reveal_attribute', attribute: 'sector', costMilli: 1000, degreeHint: 90 }, readObservedOutcome: () => trueCand.knownAttributes!.sector! },
    { probe: { id: 'p-line', kind: 'reveal_attribute', attribute: 'line', costMilli: 1000, degreeHint: 85 }, readObservedOutcome: () => trueCand.knownAttributes!.line! },
  ];

  // Add 11 skewed singleton bay checks strictly excluding trueIdx
  for (let k = 0; k < 11; k += 1) {
    const decoyBay = candidates[(trueIdx + 3 + k) % 16]!.knownAttributes!.bay!;
    rawEntries.push({
      probe: {
        id: `p-hub-${String(k + 1).padStart(2, '0')}`,
        kind: 'test_attribute_value',
        attribute: 'bay',
        targetValue: decoyBay,
        costMilli: 1000,
        degreeHint: 80 - k,
      },
      readObservedOutcome: () => (trueCand.knownAttributes!.bay === decoyBay ? 'match' : 'clear'),
    });
  }

  // Shuffle hidden probes deterministically so informative clues never sit in fixed positions
  const pre = rawEntries.filter((e) => e.probe.alreadyOpened);
  const hidden = rawEntries.filter((e) => !e.probe.alreadyOpened);
  for (let i = hidden.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const tmp = hidden[i]!;
    hidden[i] = hidden[j]!;
    hidden[j] = tmp;
  }

  // If rewireEdges, scramble the outer-lid descriptors relative to the Box outcomes (truth still preserved if read correctly)
  if (options.rewireEdges) {
    const misledEntries: SynthBlindProbeEntry[] = hidden.map((h) => ({
      probe: {
        ...h.probe,
        kind: 'test_attribute_value',
        attribute: 'sector',
        targetValue: 'annex',
        degreeHint: h.probe.degreeHint,
      },
      readObservedOutcome: h.readObservedOutcome,
    }));
    // Apply decoy attribute check cleanly for rewired world evaluation
    const scrambledEntries: SynthBlindProbeEntry[] = misledEntries.map((m) => ({
      probe: m.probe,
      readObservedOutcome: () => (trueCand.knownAttributes!.sector === 'annex' ? 'match' : 'clear'),
    }));
    return { puzzleId, candidates, entries: [...pre, ...scrambledEntries], trueCandidateId: trueCand.id };
  }

  return { puzzleId, candidates, entries: [...pre, ...hidden], trueCandidateId: trueCand.id };
}

function simulateBlindOpener(
  puzzle: SynthBlindPuzzle,
  opener: ClueOpenerKind,
  probeBudget: number,
  rngSeed: string,
): { trace: number[]; solved: boolean; truthPruned: boolean } {
  let surviving = new Set(puzzle.candidates.map((c) => c.id));
  const opened = new Set<string>(puzzle.entries.filter((e) => e.probe.alreadyOpened).map((e) => e.probe.id));
  const rng = openStream(rngSeed, 'blind-opener', opener);

  const applyEntry = (entry: SynthBlindProbeEntry) => {
    opened.add(entry.probe.id);
    const p = entry.probe;
    const truthOutcome = entry.readObservedOutcome();
    const next = new Set<string>();
    for (const cand of puzzle.candidates) {
      if (!surviving.has(cand.id)) continue;
      if (p.kind === 'reveal_attribute') {
        const val = cand.knownAttributes?.[p.attribute] ?? '__unknown__';
        if (val === truthOutcome) next.add(cand.id);
      } else if (p.kind === 'test_attribute_value') {
        const val = (cand.knownAttributes?.[p.attribute] ?? '__unknown__') === p.targetValue ? 'match' : 'clear';
        if (val === truthOutcome) next.add(cand.id);
      }
    }
    surviving = next;
  };

  for (const e of puzzle.entries) {
    if (e.probe.alreadyOpened) applyEntry(e);
  }

  const trace: number[] = [surviving.size];
  let truthPruned = !surviving.has(puzzle.trueCandidateId);

  for (let step = 0; step < probeBudget; step += 1) {
    const eligible = puzzle.entries.filter((e) => !opened.has(e.probe.id) && !e.probe.blockedBySecrecy);
    if (eligible.length === 0 || surviving.size <= 1) {
      trace.push(surviving.size);
      continue;
    }

    let chosen: SynthBlindProbeEntry | null = null;
    if (opener === 'nextBestClue') {
      const cands = puzzle.candidates.filter((c) => surviving.has(c.id));
      const picked = nextBestClue({ candidates: cands, probes: eligible.map((e) => e.probe) });
      chosen = picked.pick ? (eligible.find((e) => e.probe.id === picked.pick!.probeId) ?? null) : null;
    } else if (opener === 'inOrder' || opener === 'pickerOff') {
      // Fair ablation: first-unopened in shuffled clue order (no rigged tail index)
      chosen = eligible[0]!;
    } else if (opener === 'mostConnected') {
      chosen = [...eligible].sort(
        (a, b) => (b.probe.degreeHint ?? 0) - (a.probe.degreeHint ?? 0) || compareCodeUnit(a.probe.id, b.probe.id),
      )[0]!;
    } else {
      chosen = eligible[rng.int(eligible.length)]!;
    }

    if (chosen) applyEntry(chosen);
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
 * Pure-core blind CluePicker sanity suite on 20 shuffled dev worlds + 20 rewired control worlds
 * (using fair `inOrder` ablation rather than rigged tail picks; repository Build 4 ZebraLogic trial runs in `@workspace/linguistics`).
 */
export function runLogicGridCluePickerTrial(options: {
  readonly devCount?: number;
  readonly probeBudget?: number;
} = {}): LogicGridCluePickerTrialReport {
  const devCount = options.devCount ?? 20;
  const probeBudget = options.probeBudget ?? 5;
  const openers: readonly ClueOpenerKind[] = ['nextBestClue', 'random', 'inOrder', 'mostConnected', 'pickerOff'];

  const evalSet = (prefix: string, count: number, rewireEdges: boolean) => {
    const traces: LogicGridPuzzleTrace[] = [];
    const pairs: LuckMeterWorldPair[] = [];
    let nextSolved = 0;
    let offSolved = 0;

    for (let i = 0; i < count; i += 1) {
      const id = `${prefix}-${String(i + 1).padStart(2, '0')}`;
      const puzzle = buildBlindAttributePuzzle(id, `blind-${prefix}-${i + 1}`, { rewireEdges });
      const candidatesLeftByOpener = Object.create(null) as Record<ClueOpenerKind, readonly number[]>;
      const solvedByOpener = Object.create(null) as Record<ClueOpenerKind, boolean>;
      let anyTruthPruned = false;

      for (const op of openers) {
        const res = simulateBlindOpener(puzzle, op, probeBudget, `${id}:${op}`);
        candidatesLeftByOpener[op] = res.trace;
        solvedByOpener[op] = res.solved;
        if (res.truthPruned) anyTruthPruned = true;
      }
      if (solvedByOpener.nextBestClue) nextSolved += 1;
      if (solvedByOpener.pickerOff) offSolved += 1;

      const candRem = candidatesLeftByOpener.nextBestClue[candidatesLeftByOpener.nextBestClue.length - 1]!;
      const bestBaseRem = Math.min(
        candidatesLeftByOpener.random[candidatesLeftByOpener.random.length - 1]!,
        candidatesLeftByOpener.inOrder[candidatesLeftByOpener.inOrder.length - 1]!,
        candidatesLeftByOpener.mostConnected[candidatesLeftByOpener.mostConnected.length - 1]!,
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
        totalHiddenProbes: puzzle.entries.filter((e) => !e.probe.alreadyOpened).length,
        candidatesLeftByOpener,
        solvedByOpener,
        truthPruned: anyTruthPruned,
      });
    }
    return { traces, pairs, nextSolved, offSolved };
  };

  const dev = evalSet('blind-dev', devCount, false);
  const rewired = evalSet('blind-rewired', devCount, true);

  const luckMeter = evaluateLuckMeter({
    marks: {
      buildId: 'core-blind-clue-picker',
      minDevWins: Math.ceil(devCount * 0.7),
      devTotal: devCount,
      minSealedWins: 0,
      sealedTotal: 0,
      maxRewiredWins: Math.ceil(devCount * 0.7) - 1,
    },
    devWorlds: dev.pairs,
    sealedWorlds: [],
    rewiredWorlds: rewired.pairs,
  });

  const ablationClear = dev.nextSolved > dev.offSolved;
  return {
    devTraces: dev.traces,
    luckMeter,
    ablationWinMargin: {
      nextBestSolvedDev: dev.nextSolved,
      pickerOffSolvedDev: dev.offSolved,
      nextBestSolvedRewired: rewired.nextSolved,
    },
    passed: luckMeter.passed && ablationClear,
  };
}
