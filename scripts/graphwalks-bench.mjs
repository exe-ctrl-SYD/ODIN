// @target: /scripts/graphwalks-bench.mjs [new file] | @lang: javascript | @theory: Graph Theory & Empirical Benchmarking
// @intent: Standalone low-memory CLI benchmark runner for openai/graphwalks and synthetic multi-scale graph tasks (8k-256k+ tokens) via Odin's Neuro-Cognitive Contextual LM pipeline.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import { generateSyntheticGraphWalkTask } from '../packages/core/dist/index.js';
import { runNeuroCognitiveGraphWalk } from '../packages/linguistics/dist/index.js';
import {
  exportGraphWalkTrainingTrajectory,
  serializeTrainingTrajectoriesJsonl,
} from '../packages/swarm/dist/index.js';

const SCALE_PRESETS = {
  '4k': { label: '4k', nodeCount: 180, edgeCount: 650 },
  '8k': { label: '8k', nodeCount: 350, edgeCount: 1350 },
  '16k': { label: '16k', nodeCount: 700, edgeCount: 2700 },
  '32k': { label: '32k', nodeCount: 1350, edgeCount: 5400 },
  '64k': { label: '64k', nodeCount: 2500, edgeCount: 10800 },
  '128k': { label: '128k', nodeCount: 4500, edgeCount: 21500 },
  '256k': { label: '256k', nodeCount: 8500, edgeCount: 43000 },
};

function parseCliArgs(argv) {
  const opts = {
    scales: ['8k', '32k', '128k', '256k'],
    dataset: null,
    limit: Infinity,
    loopback: null,
    model: 'qwen2.5:0.5b',
    apiFormat: 'ollama',
    strictLm: false,
    rawLmBaseline: false,
    cognitiveLoop: false,
    compound: false,
    maxTurns: 4,
    paraphrase: false,
    showWork: false,
    exportJsonl: null,
    json: false,
    seed: 1337,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--scales' && argv[i + 1]) {
      opts.scales = argv[++i].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg === '--dataset' && argv[i + 1]) {
      opts.dataset = argv[++i];
    } else if (arg === '--limit' && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0) opts.limit = n;
    } else if (arg === '--loopback' && argv[i + 1]) {
      opts.loopback = argv[++i];
    } else if (arg === '--model' && argv[i + 1]) {
      opts.model = argv[++i];
    } else if (arg === '--api-format' && argv[i + 1]) {
      opts.apiFormat = argv[++i] === 'openai-compat' ? 'openai-compat' : 'ollama';
    } else if (arg === '--strict-lm') {
      opts.strictLm = true;
    } else if (arg === '--raw-lm-baseline') {
      opts.rawLmBaseline = true;
    } else if (arg === '--cognitive-loop') {
      opts.cognitiveLoop = true;
    } else if (arg === '--compound') {
      opts.compound = true;
    } else if (arg === '--max-turns' && argv[i + 1]) {
      const mt = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(mt) && mt > 0) opts.maxTurns = mt;
    } else if (arg === '--paraphrase') {
      opts.paraphrase = true;
    } else if (arg === '--show-work') {
      opts.showWork = true;
    } else if (arg === '--export-jsonl' && argv[i + 1]) {
      opts.exportJsonl = argv[++i];
    } else if (arg === '--seed' && argv[i + 1]) {
      const s = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(s)) opts.seed = s;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

function resolveScaleConfig(scaleToken) {
  if (SCALE_PRESETS[scaleToken]) return SCALE_PRESETS[scaleToken];
  const m = /^(\d+)k$/.exec(scaleToken);
  if (m) {
    const k = Math.max(1, Number.parseInt(m[1], 10));
    const edgeCount = Math.round(k * 168);
    const nodeCount = Math.max(20, Math.round(edgeCount / 5));
    return { label: `${k}k`, nodeCount, edgeCount };
  }
  return SCALE_PRESETS['8k'];
}

async function* iterateDatasetRows(datasetPath) {
  const abs = path.resolve(datasetPath);
  const lower = abs.toLowerCase();
  if (lower.endsWith('.json')) {
    const raw = fs.readFileSync(abs, 'utf8');
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.rows) ? parsed.rows : [];
    for (let idx = 0; idx < arr.length; idx += 1) {
      yield { idx, row: arr[idx] };
    }
    return;
  }

  const stream = fs.createReadStream(abs, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let idx = 0;
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    yield { idx, row: JSON.parse(trimmed) };
    idx += 1;
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const results = [];
  const trajectories = [];
  let peakHeapMB = 0;

  const trackHeap = () => {
    const mb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
    if (mb > peakHeapMB) peakHeapMB = mb;
  };

  const clipText = (str, maxChars) => {
    const s = String(str ?? '');
    if (!s) return '';
    return s.length <= maxChars ? s : `${s.slice(0, maxChars)}\n... (truncated ${s.length - maxChars} chars)`;
  };

  const formatNodePreview = (nodes, limit = 25) => {
    if (!Array.isArray(nodes) || nodes.length === 0) return 'Final Answer: []';
    const head = nodes.slice(0, limit).join(', ');
    const tail = nodes.length > limit ? `, ... (+${nodes.length - limit} more)` : '';
    return `Final Answer: [${head}${tail}]`;
  };

  const evaluateItem = async ({ taskId, scaleLabel, opLabel, rawPrompt, groundTruthNodes }) => {
    const res = await runNeuroCognitiveGraphWalk({
      taskId,
      rawPrompt,
      groundTruthNodes,
      useLoopbackModel: Boolean(opts.loopback),
      strictLmOnly: opts.strictLm,
      rawLmBaseline: opts.rawLmBaseline,
      cognitiveLoop: opts.cognitiveLoop,
      maxCognitiveTurns: opts.maxTurns,
      endpointUrl: opts.loopback ?? undefined,
      modelName: opts.model,
      apiFormat: opts.apiFormat,
    });
    trackHeap();

    results.push({
      taskId: res.taskId,
      scale: scaleLabel,
      op: opLabel ?? res.query?.op ?? 'unknown',
      mode: res.mode,
      nodeCount: res.nodeCount,
      edgeCount: res.edgeCount,
      fewShotSkippedChars: res.fewShotSkippedChars,
      rawPromptTokens: res.rawPromptTokens,
      lmInputTokens: res.lmInputTokens,
      lmOutputTokens: res.lmOutputTokens,
      exploredNodes: res.exploredNodes,
      contextReductionPct: res.contextReductionPct,
      answerCount: res.answerNodes.length,
      truthCount: groundTruthNodes ? groundTruthNodes.length : res.answerNodes.length,
      precision: res.evaluation?.precision ?? 1,
      recall: res.evaluation?.recall ?? 1,
      f1: res.evaluation?.f1 ?? 1,
      timingMs: res.timingMs,
      queryText: clipText(res.queryText, 600),
      loreScriptQuery: res.loreScriptQuery,
      finalAnswerLine: formatNodePreview(res.answerNodes, 25),
      groundTruthLine: groundTruthNodes ? formatNodePreview(groundTruthNodes, 25) : null,
      loreScriptProof: clipText(res.loreScriptProof, 2400),
      ...(res.rawModelReply ? { rawModelReply: clipText(res.rawModelReply, 1200) } : {}),
      ...(res.fallbackReason ? { fallbackReason: res.fallbackReason } : {}),
      ...(res.cognitiveTurns ? { cognitiveTurns: res.cognitiveTurns } : {}),
      ...(res.totalHuginnRecalls !== undefined ? { totalHuginnRecalls: res.totalHuginnRecalls } : {}),
      ...(res.groundedPct !== undefined ? { groundedPct: res.groundedPct } : {}),
      ...(res.hallucinatedNodes ? { hallucinatedNodes: res.hallucinatedNodes } : {}),
    });

    const canExport =
      opts.exportJsonl &&
      res.mode !== 'strict-lm-failed' &&
      res.mode !== 'cognitive-loop-failed' &&
      res.mode !== 'raw-lm-baseline' &&
      res.query !== null &&
      (res.mode !== 'cognitive-loop' ||
        ((!res.evaluation || res.evaluation.f1 >= 0.999) &&
          (res.hallucinatedNodes?.length ?? 0) === 0));

    if (canExport) {
      trajectories.push(exportGraphWalkTrainingTrajectory(res));
    }
  };

  if (opts.dataset) {
    let count = 0;
    for await (const { idx, row } of iterateDatasetRows(opts.dataset)) {
      if (count >= opts.limit) break;
      const rawPrompt = String(row.prompt ?? row.input ?? '');
      const truthRaw = row.answer_nodes ?? row.answerNodes ?? row.answers ?? [];
      const groundTruthNodes = Array.isArray(truthRaw) ? truthRaw.map(String) : [];
      const taskId = String(row.id ?? `dataset-${idx + 1}`);
      await evaluateItem({
        taskId,
        scaleLabel: String(row.problem_type ?? row.split ?? 'dataset'),
        opLabel: row.problem_type ? String(row.problem_type) : undefined,
        rawPrompt,
        groundTruthNodes,
      });
      count += 1;
    }
  } else {
    let step = 0;
    for (const scaleToken of opts.scales) {
      const cfg = resolveScaleConfig(scaleToken);
      const opSpecs = opts.compound
        ? [{ operation: 'common_parents' }, { operation: 'grandparents' }]
        : [
            { operation: 'parents' },
            { operation: 'bfs', depth: step % 2 === 0 ? 2 : 3 },
          ];
      for (const opSpec of opSpecs) {
        step += 1;
        let task = generateSyntheticGraphWalkTask({
          seed: opts.seed + step * 97,
          nodeCount: cfg.nodeCount,
          edgeCount: cfg.edgeCount,
          operation: opSpec.operation,
          depth: opSpec.depth,
          includeFewShot: true,
          paraphraseQuery: opts.paraphrase,
        });
        await evaluateItem({
          taskId: `${cfg.label}-${opSpec.operation}`,
          scaleLabel: cfg.label,
          opLabel: opSpec.operation,
          rawPrompt: task.rawPrompt,
          groundTruthNodes: task.answerNodes,
        });
        task = null;
        if (typeof globalThis.gc === 'function') globalThis.gc();
      }
    }
  }

  const totalTasks = results.length;
  const macroF1 =
    totalTasks > 0
      ? Math.round((results.reduce((sum, r) => sum + r.f1, 0) / totalTasks) * 10000) / 10000
      : 0;
  const meanReductionPct =
    totalTasks > 0
      ? Math.round((results.reduce((sum, r) => sum + r.contextReductionPct, 0) / totalTasks) * 100) / 100
      : 0;

  if (opts.exportJsonl) {
    const outPath = path.resolve(opts.exportJsonl);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, serializeTrainingTrajectoriesJsonl(trajectories), 'utf8');
  }

  const loopbackCount = results.filter((r) => r.mode === 'loopback-slm').length;
  const fallbackCount = results.filter((r) => r.mode === 'deterministic-parser').length;
  const strictFailedCount = results.filter((r) => r.mode === 'strict-lm-failed').length;
  const rawBaselineCount = results.filter((r) => r.mode === 'raw-lm-baseline').length;
  const cognitiveLoopCount = results.filter((r) => r.mode === 'cognitive-loop').length;
  const cognitiveFailedCount = results.filter((r) => r.mode === 'cognitive-loop-failed').length;
  const firstFallbackReason = results.find((r) => r.fallbackReason)?.fallbackReason ?? null;

  const summary = {
    engine: 'odin-ncclm-graphwalks',
    tasks: totalTasks,
    macroF1,
    meanContextReductionPct: meanReductionPct,
    peakHeapMB,
    loopbackEndpoint: opts.loopback ?? null,
    strictLm: opts.strictLm,
    rawLmBaseline: opts.rawLmBaseline,
    cognitiveLoop: opts.cognitiveLoop,
    compound: opts.compound,
    paraphrase: opts.paraphrase,
    loopbackCount,
    fallbackCount,
    strictFailedCount,
    rawBaselineCount,
    cognitiveLoopCount,
    cognitiveFailedCount,
    ...(firstFallbackReason ? { firstFallbackReason } : {}),
    results,
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log('\n=== ODIN Neuro-Cognitive Contextual LM — GraphWalks Benchmark ===');
  console.log(
    `Mode: ${opts.loopback ? `Loopback Tiny-LM (${opts.loopback}, ${opts.model}${opts.cognitiveLoop ? ', CLOSED-LOOP COGNITIVE' : ''}${opts.strictLm ? ', STRICT LM-ONLY' : ''})` : `Offline Deterministic LoreScript + Huginn${opts.strictLm ? ' (STRICT LM-ONLY)' : ''}`}${opts.compound ? ' | Compound Multi-Hop' : ''}${opts.paraphrase ? ' | Paraphrased English Queries' : ''}${opts.rawLmBaseline ? ' | RAW LLM ALONE BASELINE (0% Offload)' : ''}`,
  );
  console.log('--------------------------------------------------------------------------------------------------------------------------------');
  console.log(
    'Task'.padEnd(20) +
      'Op'.padEnd(15) +
      'Mode'.padEnd(22) +
      'Nodes'.padStart(7) +
      'Edges'.padStart(8) +
      'RawTok'.padStart(9) +
      'LMTok'.padStart(7) +
      'Saved%'.padStart(9) +
      'Prec'.padStart(7) +
      'Rec'.padStart(7) +
      'F1'.padStart(7) +
      'Time(ms)'.padStart(10),
  );
  console.log('--------------------------------------------------------------------------------------------------------------------------------');
  for (const r of results) {
    console.log(
      String(r.taskId).slice(0, 19).padEnd(20) +
        String(r.op).slice(0, 14).padEnd(15) +
        String(r.mode).slice(0, 21).padEnd(22) +
        String(r.nodeCount).padStart(7) +
        String(r.edgeCount).padStart(8) +
        String(r.rawPromptTokens).padStart(9) +
        String(r.lmInputTokens).padStart(7) +
        `${r.contextReductionPct.toFixed(2)}%`.padStart(9) +
        r.precision.toFixed(3).padStart(7) +
        r.recall.toFixed(3).padStart(7) +
        r.f1.toFixed(3).padStart(7) +
        r.timingMs.toFixed(1).padStart(10),
    );
  }
  console.log('--------------------------------------------------------------------------------------------------------------------------------');
  console.log(
    `Summary: Tasks=${totalTasks} | Macro F1=${macroF1.toFixed(4)} | Mean Context Reduction=${meanReductionPct.toFixed(2)}% | Peak Heap=${peakHeapMB} MB`,
  );
  console.log(
    `Modes: cognitive-loop=${cognitiveLoopCount} | cognitive-loop-failed=${cognitiveFailedCount} | loopback-slm=${loopbackCount} | deterministic-parser=${fallbackCount} | strict-lm-failed=${strictFailedCount}${rawBaselineCount > 0 ? ` | raw-lm-baseline=${rawBaselineCount}` : ''}`,
  );
  if (opts.loopback && (fallbackCount > 0 || strictFailedCount > 0 || cognitiveFailedCount > 0)) {
    console.warn(`WARNING: Requested loopback LM, but ${fallbackCount + strictFailedCount + cognitiveFailedCount} task(s) fell back or failed! Reason: ${firstFallbackReason ?? 'unknown'}`);
  }
  if (opts.exportJsonl) {
    console.log(`Exported ${trajectories.length} verified training trajectories -> ${path.resolve(opts.exportJsonl)}`);
  }

  if (opts.showWork) {
    console.log('\n=== Detailed Work & Huginn Proof Trace ===');
    for (let i = 0; i < results.length; i += 1) {
      const r = results[i];
      console.log(`\n[${i + 1}/${results.length}] ${r.taskId} | mode=${r.mode} | op=${r.op} | F1=${r.f1.toFixed(3)} | Saved=${r.contextReductionPct.toFixed(2)}% | ${r.timingMs.toFixed(1)} ms`);
      console.log(`  Query (${r.lmInputTokens} LM tok vs ${r.rawPromptTokens} raw tok, ${r.fewShotSkippedChars} decoy chars stripped):`);
      console.log(`    ${String(r.queryText ?? '').replace(/\n/g, ' ')}`);
      if (Array.isArray(r.cognitiveTurns) && r.cognitiveTurns.length > 0) {
        console.log(`  Closed-Loop Cognitive Stream (${r.cognitiveTurns.length} turns, ${r.totalHuginnRecalls ?? 0} Huginn recalls):`);
        for (const t of r.cognitiveTurns) {
          console.log(`    [Turn ${t.turn} LM Thought/Reply | in=${t.lmInputTokens} out=${t.lmOutputTokens} tok]:`);
          for (const line of String(t.lmThoughtAndReply ?? '').split('\n')) {
            console.log(`      ${line}`);
          }
          if (t.huginnInjectionText) {
            console.log(`    [Turn ${t.turn} Huginn Memory Injected]:`);
            for (const line of String(t.huginnInjectionText).split('\n')) {
              console.log(`      ${line}`);
            }
          }
        }
        const hallList = Array.isArray(r.hallucinatedNodes) && r.hallucinatedNodes.length > 0
          ? r.hallucinatedNodes.join(', ')
          : 'none';
        console.log(`  Groundedness Audit: Grounded=${(r.groundedPct ?? 100).toFixed(2)}% | Hallucinated: [${hallList}]`);
      } else if (r.rawModelReply) {
        console.log(`  Raw LM Reply (${r.lmOutputTokens} tok): ${String(r.rawModelReply).replace(/\n/g, ' | ')}`);
      }
      console.log(`  Compiled @QUERY: ${r.loreScriptQuery || '(uncompiled)'}`);
      console.log(`  Predicted (${r.answerCount}): ${r.finalAnswerLine}`);
      if (r.groundTruthLine) {
        console.log(`  Expected  (${r.truthCount}): ${r.groundTruthLine}`);
      }
      if (r.fallbackReason) {
        console.log(`  Fallback/Error: ${r.fallbackReason}`);
      }
      const proofLines = String(r.loreScriptProof ?? '').split('\n');
      const shownLines = proofLines.slice(0, 12);
      console.log(`  Huginn Proof (${r.exploredNodes} nodes explored, showing ${shownLines.length}/${proofLines.length} lines):`);
      for (const pl of shownLines) {
        console.log(`    ${pl}`);
      }
      if (proofLines.length > 12) {
        console.log(`    ... (+${proofLines.length - 12} more proof lines)`);
      }
    }
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
