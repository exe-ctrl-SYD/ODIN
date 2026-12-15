// @target: /packages/linguistics/src/zebraCluePicker.ts | @lang: typescript | @theory: Active CSP Information Gain
// @intent: Build 4 (Spark 2): Blind nextBestClue over the repository's real parseZebraCluesDeterministic + AC-3 CSP solver
//          with shuffled clues, 90% hidden budget, fair random/inOrder(pickerOff)/mostConnected baselines, rewired control, and external sealed hook.

import {
  compareCodeUnit,
  enumerateCspSolutionsUpTo,
  evaluateLuckMeter,
  nextBestClue,
  openStream,
  type BlindClueProbe,
  type CspConstraintDef,
  type CspProblem,
  type CspVariableDef,
  type LuckMeterEvaluation,
  type LuckMeterWorldPair,
} from '@workspace/core';
import { buildZebraLogicBuiltInTasks, parseZebraCluesDeterministic, type ZebraLogicTask } from './cognitiveBenchmarks';

export type ZebraClueOpenerKind = 'nextBestClue' | 'random' | 'inOrder' | 'mostConnected';

export interface ZebraPuzzleRunTrace {
  readonly puzzleId: string;
  readonly houses: number;
  readonly totalClues: number;
  readonly initialOpenedCount: number;
  readonly hiddenCount: number;
  readonly survivingByOpener: Readonly<Record<ZebraClueOpenerKind, readonly number[]>>;
  readonly solvedByOpener: Readonly<Record<ZebraClueOpenerKind, boolean>>;
  readonly truthPruned: boolean;
}

export interface ZebraCluePickerSuiteReport {
  readonly devTraces: readonly ZebraPuzzleRunTrace[];
  readonly sealedTraces: readonly ZebraPuzzleRunTrace[];
  readonly luckMeter: LuckMeterEvaluation;
  readonly ablationWinMargin: {
    readonly nextBestSolvedDev: number;
    readonly pickerOffSolvedDev: number;
    readonly nextBestWinsDev: number;
    readonly nextBestSolvedRewired: number;
    readonly nextBestWinsRewired: number;
    readonly nextBestSolvedSealed: number;
    readonly pickerOffSolvedSealed: number;
    readonly nextBestWinsSealed: number;
  };
  readonly devSolvedCount: number;
  readonly sealedSolvedCount: number;
  readonly rewiredSolvedCount: number;
  readonly passed: boolean;
}

interface LockedZebraClueEnvelope {
  readonly id: string;
  readonly costMilli: number;
  readonly degreeHint: number;
  readonly linkedVars: readonly string[];
  readonly openBoxText: () => string;
}

const DEV_CATEGORY_POOLS: ReadonlyArray<Readonly<Record<string, readonly string[]>>> = [
  { person: ['alice', 'bob', 'carol'], color: ['red', 'blue', 'green'], pet: ['cat', 'dog', 'bird'] },
  { keeper: ['nora', 'eli', 'sam'], drink: ['tea', 'coffee', 'milk'], tool: ['wrench', 'gauge', 'meter'] },
  { guard: ['ida', 'leo', 'vera'], gate: ['north', 'south', 'east'], key: ['brass', 'iron', 'copper'] },
  { pilot: ['zane', 'faye', 'omar'], craft: ['skiff', 'barge', 'tug'], radio: ['alpha', 'bravo', 'charlie'] },
  { clerk: ['maya', 'ivan', 'june'], desk: ['amber', 'cedar', 'slate'], ledger: ['cyan', 'indigo', 'ochre'] },
  { chemist: ['ruth', 'noah', 'claire'], vial: ['cobalt', 'zinc', 'boron'], burner: ['low', 'medium', 'high'] },
  { archivist: ['otto', 'lena', 'seth'], shelf: ['oak', 'pine', 'birch'], folio: ['folio', 'scroll', 'codex'] },
  { diver: ['tessa', 'miles', 'cora'], suit: ['kelp', 'coral', 'pearl'], valve: ['intake', 'bypass', 'vent'] },
  { mason: ['hugo', 'gwen', 'reid'], stone: ['basalt', 'marble', 'granite'], chisel: ['flat', 'point', 'tooth'] },
  { weaver: ['iris', 'jude', 'daphne'], loom: ['linen', 'wool', 'silk'], dye: ['saffron', 'madder', 'woad'] },
];

function extractVarsInClue(clueText: string, categories: Readonly<Record<string, readonly string[]>>): string[] {
  const low = clueText.toLowerCase();
  const matched: string[] = [];
  for (const vals of Object.values(categories)) {
    for (const v of vals) {
      const sym = v.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      if (!sym) continue;
      const re = new RegExp(`(^|[^a-z0-9_])${sym.replace(/_/g, '[_\\s]+')}([^a-z0-9_]|$)`, 'i');
      if (re.test(low)) matched.push(sym);
    }
  }
  return Array.from(new Set(matched)).sort(compareCodeUnit);
}

function buildProblemForOpenedClues(
  task: ZebraLogicTask,
  openedClues: readonly string[],
): CspProblem {
  const houseDomain = Array.from({ length: task.houses }, (_, i) => String(i + 1));
  const variables: CspVariableDef[] = [];
  const constraints: CspConstraintDef[] = [];

  for (const vals of Object.values(task.categories)) {
    const groupVars: string[] = [];
    for (const v of vals) {
      const id = v.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      variables.push({ id, domain: [...houseDomain] });
      groupVars.push(id);
    }
    if (groupVars.length >= 2) {
      constraints.push({ kind: 'all_different', variables: groupVars });
    }
  }

  const partialTask: ZebraLogicTask = {
    ...task,
    clues: [...openedClues],
  };
  constraints.push(...parseZebraCluesDeterministic(partialTask));
  return { variables, constraints };
}

function assignMatchesTruth(
  sol: Readonly<Record<string, string>>,
  truth: Readonly<Record<string, string>>,
): boolean {
  for (const [k, v] of Object.entries(truth)) {
    if (String(sol[k] ?? '') !== String(v)) return false;
  }
  return true;
}

function buildSeededZebraTask3x3x3(
  puzzleId: string,
  title: string,
  cats: Readonly<Record<string, readonly string[]>>,
  seed: string,
): ZebraLogicTask {
  const rng = openStream(seed, 'zebra-gen', puzzleId);
  const houses = 3;
  const categories: Record<string, string[]> = {};
  const groundTruth: Record<string, string> = {};
  const byHouseByCat: Array<string[]> = [[], [], []];
  const catNames = Object.keys(cats);

  for (const cName of catNames) {
    const arr = [...cats[cName]!];
    categories[cName] = arr;
    const perm = [1, 2, 3];
    for (let i = perm.length - 1; i > 0; i -= 1) {
      const j = rng.int(i + 1);
      const t = perm[i]!;
      perm[i] = perm[j]!;
      perm[j] = t;
    }
    for (let k = 0; k < 3; k += 1) {
      const sym = arr[k]!.toLowerCase();
      const h = perm[k]!;
      groundTruth[sym] = String(h);
      byHouseByCat[h - 1]!.push(sym);
    }
  }

  // Construct 12 non-redundant ZebraLogic clues matching standard 3x3 puzzle structure
  // (10 positive pinning/relational clues + 2 negative hub decoys, shuffled uniformly by openStream)
  const h1 = byHouseByCat[0]!; // [cat0, cat1, cat2] at house 1
  const h2 = byHouseByCat[1]!; // at house 2
  const h3 = byHouseByCat[2]!; // at house 3
  const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);

  const rawClues: string[] = [
    `${cap(h1[0]!)} lives in the first house.`,
    `${cap(h3[0]!)} is in the third house.`,
    `${cap(h1[0]!)} is directly to the left of ${h2[0]!}.`,
    `${cap(h3[1]!)} is somewhere to the right of ${h2[1]!}.`,
    `${cap(h1[0]!)} owns ${h1[1]!}.`,
    `${cap(h1[1]!)} matches ${h1[2]!}.`,
    `${cap(h2[0]!)} owns ${h2[1]!}.`,
    `${cap(h2[0]!)} matches ${h2[2]!}.`,
    `${cap(h3[0]!)} owns ${h3[1]!}.`,
    `${cap(h3[1]!)} matches ${h3[2]!}.`,
    `${cap(h1[0]!)} does not own ${h3[2]!}.`,
    `${cap(h2[1]!)} is not in the first house.`,
  ];

  // Deterministic seeded shuffle so informative vs negative clues never sit at fixed positions
  const clues = [...rawClues];
  for (let i = clues.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const t = clues[i]!;
    clues[i] = clues[j]!;
    clues[j] = t;
  }

  return {
    id: puzzleId,
    title,
    houses,
    categories,
    clues,
    groundTruth,
  };
}

export function buildDevZebraTasks20(): readonly ZebraLogicTask[] {
  const out: ZebraLogicTask[] = [];
  const builtIn4x4 = buildZebraLogicBuiltInTasks().filter((t) => t.houses === 4);
  for (let idx = 0; idx < builtIn4x4.length; idx += 1) {
    const base = builtIn4x4[idx]!;
    const rng = openStream(`zebra-bi-seed-${idx}`, 'zebra-gen', base.id);
    const clues = [...base.clues];
    for (let i = clues.length - 1; i > 0; i -= 1) {
      const j = rng.int(i + 1);
      const t = clues[i]!;
      clues[i] = clues[j]!;
      clues[j] = t;
    }
    out.push({ ...base, clues });
  }
  const rem = Math.max(0, 20 - out.length);
  for (let i = 0; i < rem; i += 1) {
    const pool = DEV_CATEGORY_POOLS[i % DEV_CATEGORY_POOLS.length]!;
    out.push(
      buildSeededZebraTask3x3x3(
        `zebra-dev-${String(i + 1).padStart(2, '0')}`,
        `Dev Zebra Grid ${i + 1}`,
        pool,
        `zebra-dev-seed-${i + 1}`,
      ),
    );
  }
  return out;
}

function runSingleZebraPuzzleWithOpener(
  task: ZebraLogicTask,
  opener: ZebraClueOpenerKind,
  probeBudget: number,
  options: { readonly rewireEdges?: boolean; readonly rngSeed: string },
): { trace: number[]; solved: boolean; truthPruned: boolean; initialOpenedCount: number } {
  const rng = openStream(options.rngSeed, 'zebra-run', `${task.id}:${opener}`);

  // Compute entity mention degree across clues strictly for the mostConnected baseline
  const varFreq: Record<string, number> = Object.create(null) as Record<string, number>;
  const varsPerClue = task.clues.map((c) => extractVarsInClue(c, task.categories));
  for (const vs of varsPerClue) {
    for (const v of vs) varFreq[v] = (varFreq[v] ?? 0) + 1;
  }

  const varListsForEnvelopes = varsPerClue.map((vs) => [...vs]);
  if (options.rewireEdges && varListsForEnvelopes.length >= 2) {
    // Scramble the outer-lid variable links on hidden envelopes while keeping the box clue texts intact
    const first = varListsForEnvelopes[0]!;
    for (let i = 0; i < varListsForEnvelopes.length - 1; i += 1) {
      varListsForEnvelopes[i] = varListsForEnvelopes[i + 1]!;
    }
    varListsForEnvelopes[varListsForEnvelopes.length - 1] = first;
  }

  const envelopes: LockedZebraClueEnvelope[] = task.clues.map((clueText, idx) => {
    const linkedVars = varListsForEnvelopes[idx]!;
    const degreeHint = linkedVars.reduce((acc, v) => acc + (varFreq[v] ?? 0), 0);
    return {
      id: `clue-${String(idx + 1).padStart(2, '0')}`,
      costMilli: 1000,
      degreeHint,
      linkedVars,
      // Closure prevents outer picker from ever reading unopened clue text
      openBoxText: () => clueText,
    };
  });

  // Open 10% up front (minimum 1); ~90% remain hidden inside locked envelopes
  const initialOpenedCount = Math.max(1, Math.min(2, Math.round(envelopes.length * 0.1)));
  const openedIds = new Set<string>();
  const openedTexts: string[] = [];
  for (let i = 0; i < initialOpenedCount; i += 1) {
    const env = envelopes[i]!;
    openedIds.add(env.id);
    openedTexts.push(env.openBoxText());
  }

  const effectiveBudget = task.houses >= 4 ? Math.max(probeBudget, 8) : probeBudget;
  const solveCurrent = () => {
    const prob = buildProblemForOpenedClues(task, openedTexts);
    return enumerateCspSolutionsUpTo(prob, 512);
  };

  let sols = solveCurrent();
  const trace: number[] = [sols.length];
  let truthPruned = sols.length === 0 || (sols.length < 512 && !sols.some((s) => assignMatchesTruth(s, task.groundTruth)));

  for (let step = 0; step < effectiveBudget; step += 1) {
    if (sols.length <= 1) {
      trace.push(sols.length);
      continue;
    }
    const eligible = envelopes.filter((e) => !openedIds.has(e.id));
    if (eligible.length === 0) {
      trace.push(sols.length);
      continue;
    }

    let chosen: LockedZebraClueEnvelope | null = null;
    if (opener === 'nextBestClue') {
      const blindProbes: BlindClueProbe[] = eligible.map((e) => ({
        id: e.id,
        costMilli: e.costMilli,
        degreeHint: e.degreeHint,
        kind: 'csp_entity_link',
        linkedVars: e.linkedVars,
      }));
      const picked = nextBestClue({ survivingSolutions: sols, probes: blindProbes });
      chosen = picked.pick ? (eligible.find((e) => e.id === picked.pick!.probeId) ?? null) : null;
    } else if (opener === 'inOrder') {
      chosen = eligible[0]!;
    } else if (opener === 'mostConnected') {
      chosen = [...eligible].sort(
        (a, b) => b.degreeHint - a.degreeHint || compareCodeUnit(a.id, b.id),
      )[0]!;
    } else {
      chosen = eligible[rng.int(eligible.length)]!;
    }

    if (chosen) {
      openedIds.add(chosen.id);
      openedTexts.push(chosen.openBoxText());
      sols = solveCurrent();
    }
    if (sols.length === 0 || (sols.length < 512 && !sols.some((s) => assignMatchesTruth(s, task.groundTruth)))) truthPruned = true;
    trace.push(sols.length);
  }

  const solved = sols.length === 1 && assignMatchesTruth(sols[0]!, task.groundTruth);
  return { trace, solved, truthPruned, initialOpenedCount };
}

/**
 * Runs Build 4 (Spark 2) across the 20 dev ZebraLogic tasks, 20 rewired control worlds,
 * and optional externally loaded sealed tasks (`ODIN_SEALED_DIR`).
 */
export function runZebraLogicCluePickerSuite(options: {
  readonly devTasks?: readonly ZebraLogicTask[];
  readonly sealedTasks?: readonly ZebraLogicTask[];
  readonly probeBudget?: number;
} = {}): ZebraCluePickerSuiteReport {
  const devTasks = options.devTasks ?? buildDevZebraTasks20();
  const sealedTasks = options.sealedTasks ?? [];
  const probeBudget = options.probeBudget ?? 5;
  const openers: readonly ZebraClueOpenerKind[] = ['nextBestClue', 'random', 'inOrder', 'mostConnected'];

  const evaluateTaskList = (tasks: readonly ZebraLogicTask[], prefix: string, rewireEdges: boolean) => {
    const traces: ZebraPuzzleRunTrace[] = [];
    const pairs: LuckMeterWorldPair[] = [];
    let nextSolved = 0;
    let inOrderSolved = 0;

    for (const task of tasks) {
      const survivingByOpener = Object.create(null) as Record<ZebraClueOpenerKind, readonly number[]>;
      const solvedByOpener = Object.create(null) as Record<ZebraClueOpenerKind, boolean>;
      let anyTruthPruned = false;
      let initOpened = 1;

      for (const op of openers) {
        const res = runSingleZebraPuzzleWithOpener(task, op, probeBudget, {
          rewireEdges,
          rngSeed: `${prefix}:${task.id}`,
        });
        survivingByOpener[op] = res.trace;
        solvedByOpener[op] = res.solved;
        initOpened = res.initialOpenedCount;
        if (res.truthPruned) anyTruthPruned = true;
      }
      if (solvedByOpener.nextBestClue) nextSolved += 1;
      if (solvedByOpener.inOrder) inOrderSolved += 1;

      const metricOf = (op: ZebraClueOpenerKind) => {
        const tr = survivingByOpener[op]!;
        const finalRem = tr[tr.length - 1]!;
        const auc = tr.slice(1).reduce((acc, x) => acc + x, 0);
        return (solvedByOpener[op] ? 1000000 : 0) - finalRem * 1000 - auc;
      };

      const candMetric = metricOf('nextBestClue');
      const bestBaseMetric = Math.max(metricOf('random'), metricOf('inOrder'), metricOf('mostConnected'));

      pairs.push({
        worldId: `${prefix}:${task.id}`,
        candidateMetric: candMetric,
        bestBaselineMetric: bestBaseMetric,
        higherIsBetter: true,
        hardFails: { truthPruned: anyTruthPruned },
      });

      traces.push({
        puzzleId: task.id,
        houses: task.houses,
        totalClues: task.clues.length,
        initialOpenedCount: initOpened,
        hiddenCount: task.clues.length - initOpened,
        survivingByOpener,
        solvedByOpener,
        truthPruned: anyTruthPruned,
      });
    }

    return { traces, pairs, nextSolved, inOrderSolved };
  };

  const dev = evaluateTaskList(devTasks, 'dev', false);
  const rewired = evaluateTaskList(devTasks, 'rewired', true);
  const sealed =
    sealedTasks.length > 0
      ? evaluateTaskList(sealedTasks, 'sealed', false)
      : { traces: [], pairs: [], nextSolved: 0, inOrderSolved: 0 };

  const minDevWins = Math.ceil(devTasks.length * 0.7); // 14 / 20
  const minSealedWins = sealedTasks.length > 0 ? Math.ceil(sealedTasks.length * 0.8) : 0;

  const luckMeter = evaluateLuckMeter({
    marks: {
      buildId: 'build4-zebra-clue-picker',
      minDevWins,
      devTotal: devTasks.length,
      minSealedWins,
      sealedTotal: sealedTasks.length,
      maxRewiredWins: minDevWins - 1,
    },
    devWorlds: dev.pairs,
    sealedWorlds: sealed.pairs,
    rewiredWorlds: rewired.pairs,
  });

  const ablationClear =
    dev.nextSolved > dev.inOrderSolved &&
    (sealedTasks.length === 0 || sealed.nextSolved > sealed.inOrderSolved);

  return {
    devTraces: dev.traces,
    sealedTraces: sealed.traces,
    luckMeter,
    ablationWinMargin: {
      nextBestSolvedDev: dev.nextSolved,
      pickerOffSolvedDev: dev.inOrderSolved,
      nextBestWinsDev: luckMeter.dev.wins,
      nextBestSolvedRewired: rewired.nextSolved,
      nextBestWinsRewired: luckMeter.rewired?.wins ?? 0,
      nextBestSolvedSealed: sealed.nextSolved,
      pickerOffSolvedSealed: sealed.inOrderSolved,
      nextBestWinsSealed: luckMeter.sealed.wins,
    },
    devSolvedCount: dev.nextSolved,
    sealedSolvedCount: sealed.nextSolved,
    rewiredSolvedCount: rewired.nextSolved,
    passed: luckMeter.passed && ablationClear,
  };
}
