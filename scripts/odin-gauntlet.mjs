// @target: /scripts/odin-gauntlet.mjs [new file] | @lang: javascript | @theory: Empirical Neuro-Symbolic Benchmarking
// @intent: Unified multi-organ CLI benchmark harness ("Odin Cognitive Gauntlet") testing CSP/WFC, 1M-token BABILong streaming, Theory-of-Mind BDI+Huginn, PlanBench/Mystery STRIPS+HTN, and CLadder Bayesian do-calculus under 96 MB heap limits.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

import {
  buildBabiLongBuiltInTasks,
  buildCladderBuiltInTasks,
  buildPlanBenchBuiltInTasks,
  buildTheoryOfMindBuiltInTasks,
  buildZebraLogicBuiltInTasks,
  runBabiLongTask,
  runCladderTask,
  runPlanBenchTask,
  runTheoryOfMindTask,
  runZebraLogicTask,
} from '../packages/linguistics/dist/index.js';
import { serializeTrainingTrajectoriesJsonl } from '../packages/swarm/dist/index.js';

const ALL_SUITES = ['zebralogic', 'babilong', 'tom', 'planbench', 'cladder'];

function parseCliArgs(argv) {
  const opts = {
    suite: 'all',
    dataset: null,
    include1M: true,
    limit: Infinity,
    loopback: null,
    model: 'qwen2.5:0.5b',
    apiFormat: 'ollama',
    strictLm: false,
    cognitiveLoop: false,
    maxTurns: 3,
    rawLmBaseline: false,
    compareBaseline: false,
    atomic: null,
    extractMode: 'streaming-symbolic',
    showWork: false,
    exportJsonl: null,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--suite' && argv[i + 1]) opts.suite = argv[++i].toLowerCase();
    else if (arg === '--dataset' && argv[i + 1]) opts.dataset = argv[++i];
    else if (arg === '--no-1m') opts.include1M = false;
    else if (arg === '--limit' && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0) opts.limit = n;
    } else if (arg === '--loopback') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) opts.loopback = argv[++i];
      else opts.loopback = 'http://127.0.0.1:11434/api/generate';
    } else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (arg === '--api-format' && argv[i + 1]) {
      opts.apiFormat = argv[++i] === 'openai-compat' ? 'openai-compat' : 'ollama';
    } else if (arg === '--strict-lm') opts.strictLm = true;
    else if (arg === '--cognitive-loop') opts.cognitiveLoop = true;
    else if (arg === '--max-turns' && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0) opts.maxTurns = n;
    } else if (arg === '--raw-lm-baseline') opts.rawLmBaseline = true;
    else if (arg === '--compare-baseline') opts.compareBaseline = true;
    else if (arg === '--atomic') opts.atomic = true;
    else if (arg === '--no-atomic') opts.atomic = false;
    else if (arg === '--extract-mode' && argv[i + 1]) opts.extractMode = argv[++i];
    else if (arg === '--show-work') opts.showWork = true;
    else if (arg === '--export-jsonl' && argv[i + 1]) opts.exportJsonl = argv[++i];
    else if (arg === '--json') opts.json = true;
  }

  return opts;
}

async function loadDatasetRows(datasetPath) {
  const abs = path.resolve(datasetPath);
  if (abs.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    return Array.isArray(parsed) ? parsed : Array.isArray(parsed.rows) ? parsed.rows : [];
  }
  const rows = [];
  const rl = readline.createInterface({
    input: fs.createReadStream(abs, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    const t = line.trim();
    if (t) rows.push(JSON.parse(t));
  }
  return rows;
}

async function runSuiteTasks(suiteName, opts, lmOpts) {
  let tasks;
  if (opts.dataset) {
    tasks = await loadDatasetRows(opts.dataset);
  } else if (suiteName === 'zebralogic') {
    tasks = buildZebraLogicBuiltInTasks();
  } else if (suiteName === 'babilong') {
    tasks = buildBabiLongBuiltInTasks({ include1M: opts.include1M }).map((t) => ({
      ...t,
      extractMode: opts.extractMode,
    }));
  } else if (suiteName === 'tom') {
    tasks = buildTheoryOfMindBuiltInTasks();
  } else if (suiteName === 'planbench') {
    tasks = buildPlanBenchBuiltInTasks();
  } else if (suiteName === 'cladder') {
    tasks = buildCladderBuiltInTasks();
  } else {
    throw new Error(`Unknown benchmark suite "${suiteName}". Valid: ${ALL_SUITES.join(', ')}`);
  }

  if (Number.isFinite(opts.limit)) {
    tasks = tasks.slice(0, opts.limit);
  }

  const runners = {
    zebralogic: runZebraLogicTask,
    babilong: runBabiLongTask,
    tom: runTheoryOfMindTask,
    planbench: runPlanBenchTask,
    cladder: runCladderTask,
  };
  const runTask = runners[suiteName];
  const results = [];

  for (const task of tasks) {
    if (opts.dataset && suiteName === 'babilong') {
      task.extractMode = opts.extractMode;
    }
    const res = await runTask(task, lmOpts);
    results.push({ task, res });
  }
  return results;
}

function formatPredictedBrief(val) {
  if (typeof val === 'string') return val.slice(0, 22);
  if (Array.isArray(val)) return `[${val.length} steps]`;
  if (val && typeof val === 'object') return `{${Object.keys(val).length} vars}`;
  return String(val ?? '');
}

function buildSftRecordFromBench(res, task) {
  return {
    format: 'sft',
    prompt: String(task.question ?? task.prosePrompt ?? task.story ?? (task.clues ? task.clues.join(' ') : task.id)),
    chosen: String(res.compiledSpec ?? res.rawModelReply ?? JSON.stringify(res.predicted)),
    metadata: {
      suite: res.suite,
      taskId: res.taskId,
      mode: res.mode,
      score: res.score,
      contextReductionPct: res.contextReductionPct,
    },
  };
}

function buildDpoRecordFromComparison(odinRes, rawRes, task) {
  return {
    format: 'dpo',
    prompt: String(task.question ?? task.prosePrompt ?? task.story ?? (task.clues ? task.clues.join(' ') : task.id)),
    chosen: String(odinRes.compiledSpec ?? odinRes.rawModelReply ?? JSON.stringify(odinRes.predicted)),
    rejected: String(rawRes.rawModelReply ?? JSON.stringify(rawRes.predicted)),
    metadata: {
      suite: odinRes.suite,
      taskId: odinRes.taskId,
      odinScore: odinRes.score,
      rawScore: rawRes.score,
      contextReductionPct: odinRes.contextReductionPct,
    },
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const targetSuites = opts.suite === 'all' ? ALL_SUITES : [opts.suite];

  if (opts.dataset && targetSuites.length > 1) {
    throw new Error('--dataset requires specifying a single --suite <name>.');
  }

  let peakHeapMB = 0;
  const trackHeap = () => {
    const mb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
    if (mb > peakHeapMB) peakHeapMB = mb;
  };

  const baseLmOpts = {
    useLoopbackModel: Boolean(opts.loopback),
    strictLmOnly: opts.strictLm,
    cognitiveLoop: opts.cognitiveLoop,
    atomicTransducer: opts.atomic ?? Boolean(opts.loopback),
    maxCognitiveTurns: opts.maxTurns,
    rawLmBaseline: opts.rawLmBaseline,
    endpointUrl: opts.loopback ?? undefined,
    modelName: opts.model,
    apiFormat: opts.apiFormat,
  };

  const suiteSummaries = [];
  const allRows = [];
  const trajectories = [];

  for (const suiteName of targetSuites) {
    const odinLmOpts = opts.compareBaseline ? { ...baseLmOpts, rawLmBaseline: false } : baseLmOpts;
    const odinPairs = await runSuiteTasks(suiteName, opts, odinLmOpts);
    trackHeap();

    let baselineMap = null;
    if (opts.compareBaseline) {
      const rawPairs = await runSuiteTasks(suiteName, opts, {
        ...baseLmOpts,
        rawLmBaseline: true,
        cognitiveLoop: false,
      });
      trackHeap();
      baselineMap = new Map(rawPairs.map((p) => [p.res.taskId, p.res]));
    }

    const passedCount = odinPairs.filter((p) => p.res.passed).length;
    const avgScore = odinPairs.length > 0 ? odinPairs.reduce((a, p) => a + p.res.score, 0) / odinPairs.length : 0;
    const avgReduction =
      odinPairs.length > 0
        ? odinPairs.reduce((a, p) => a + p.res.contextReductionPct, 0) / odinPairs.length
        : 0;
    const totalMs = odinPairs.reduce((a, p) => a + p.res.timingMs, 0);

    let baselineAvgScore = null;
    if (baselineMap) {
      const vals = Array.from(baselineMap.values());
      baselineAvgScore = vals.length > 0 ? vals.reduce((a, r) => a + r.score, 0) / vals.length : 0;
    }

    suiteSummaries.push({
      suite: suiteName,
      tasks: odinPairs.length,
      passed: passedCount,
      accuracy: Math.round(avgScore * 10000) / 10000,
      ...(baselineAvgScore !== null
        ? {
            rawLmAccuracy: Math.round(baselineAvgScore * 10000) / 10000,
            deltaAccuracy: Math.round((avgScore - baselineAvgScore) * 10000) / 10000,
          }
        : {}),
      meanContextSavedPct: Math.round(avgReduction * 100) / 100,
      totalMs: Math.round(totalMs * 100) / 100,
    });

    for (const { task, res } of odinPairs) {
      const rawRes = baselineMap?.get(res.taskId);
      allRows.push({ ...res, ...(rawRes ? { rawBaseline: { passed: rawRes.passed, score: rawRes.score, predicted: rawRes.predicted } } : {}) });

      // Gated SFT/DPO export: strictly skip failed or raw baseline trajectories
      if (res.passed && res.mode !== 'raw-lm-baseline') {
        trajectories.push(buildSftRecordFromBench(res, task));
        if (rawRes && !rawRes.passed) {
          trajectories.push(buildDpoRecordFromComparison(res, rawRes, task));
        }
      }
      // Clear giant raw contexts immediately to preserve 96 MB heap headroom
      if (typeof task.context === 'string' && task.context.length > 50_000) {
        task.context = '';
      }
    }

    if (!opts.json) {
      console.log(`\n=== Suite: ${suiteName.toUpperCase()} (${passedCount}/${odinPairs.length} passed | Accuracy=${(avgScore * 100).toFixed(1)}%${baselineAvgScore !== null ? ` vs RawLM=${(baselineAvgScore * 100).toFixed(1)}%` : ''}) ===`);
      const tableRows = odinPairs.map(({ res }) => {
        const rawRes = baselineMap?.get(res.taskId);
        return {
          task: res.taskId,
          mode: res.mode,
          pass: res.passed ? 'PASS' : 'FAIL',
          rawTok: res.rawPromptTokens,
          lmIn: res.lmInputTokens,
          savedPct: `${res.contextReductionPct}%`,
          pred: formatPredictedBrief(res.predicted),
          ...(rawRes ? { rawLM: rawRes.passed ? 'PASS' : 'FAIL' } : {}),
          ms: res.timingMs,
        };
      });
      console.table(tableRows);

      if (opts.showWork) {
        for (const { res } of odinPairs) {
          console.log(`\n[${res.suite}:${res.taskId}] mode=${res.mode} pass=${res.passed} pred=${JSON.stringify(res.predicted)} exp=${JSON.stringify(res.expected)}`);
          if (res.compiledSpec) console.log(`Compiled Spec:\n${res.compiledSpec.slice(0, 600)}`);
          if (!res.passed && res.rawModelReply) console.log(`Raw Reply (preview):\n${res.rawModelReply.slice(0, 400)}`);
          if (res.fallbackReason) console.log(`Reason: ${res.fallbackReason}`);
          if (res.turns?.length) {
            for (const t of res.turns) {
              console.log(`  Turn ${t.turn} accepted=${t.accepted}${t.diagnostic ? ` diag="${t.diagnostic}"` : ''}`);
            }
          }
        }
      }
    }
  }

  trackHeap();
  const totalTasks = suiteSummaries.reduce((a, s) => a + s.tasks, 0);
  const totalPassed = suiteSummaries.reduce((a, s) => a + s.passed, 0);
  const overallAccuracy = totalTasks > 0 ? Math.round((totalPassed / totalTasks) * 10000) / 10000 : 0;

  if (opts.exportJsonl) {
    const outPath = path.resolve(opts.exportJsonl);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const serialized = serializeTrainingTrajectoriesJsonl(trajectories);
    fs.writeFileSync(outPath, serialized ? `${serialized}\n` : '', 'utf8');
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          summary: {
            totalTasks,
            totalPassed,
            overallAccuracy,
            peakHeapMB,
            exportedRecords: trajectories.length,
          },
          suites: suiteSummaries,
          results: allRows,
        },
        null,
        2,
      ),
    );
  } else {
    console.log('\n=== Odin Cognitive Gauntlet Summary ===');
    console.table(
      suiteSummaries.map((s) => ({
        suite: s.suite,
        passed: `${s.passed}/${s.tasks}`,
        accuracy: `${(s.accuracy * 100).toFixed(1)}%`,
        ...(s.rawLmAccuracy !== undefined ? { rawLm: `${(s.rawLmAccuracy * 100).toFixed(1)}%` } : {}),
        ...(s.deltaAccuracy !== undefined ? { delta: `${s.deltaAccuracy >= 0 ? '+' : ''}${(s.deltaAccuracy * 100).toFixed(1)}%` } : {}),
        savedPct: `${s.meanContextSavedPct}%`,
        ms: s.totalMs,
      })),
    );
    console.log(
      `Overall: ${totalPassed}/${totalTasks} passed (${(overallAccuracy * 100).toFixed(1)}%) | Peak V8 Heap: ${peakHeapMB} MB / 96 MB cap` +
        (opts.exportJsonl ? ` | Exported: ${trajectories.length} verified records` : ''),
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
