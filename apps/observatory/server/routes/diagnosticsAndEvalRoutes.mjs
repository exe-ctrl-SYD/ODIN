// @target: /apps/observatory/server/routes/diagnosticsAndEvalRoutes.mjs | @lang: javascript
// @intent: HTTP routes for GraphWalks, Training Refinery, error reporting, self-test diagnostics, and evaluation harnesses.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  PANTHEON_MANIFEST,
  PANTHEON_ORGAN_ENV_VARS,
  createPantheonOrganFireCounts,
  generateSyntheticGraphWalkTask,
  resolvePantheonOrganToggles,
} from '../../../../packages/core/dist/index.js';
import {
  createVaultSnapshot,
  diffVaultSnapshots,
  runOdinDoctor,
  runPhase7OrgansSmokeProbe,
  runSideBySideProofDemo,
} from '../../../../packages/core-store-json/dist/index.js';
import {
  isLoopbackEndpoint,
  probeLoopbackEndpoint,
  runNeuroCognitiveGraphWalk,
} from '../../../../packages/linguistics/dist/index.js';
import {
  exportGraphWalkTrainingTrajectory,
  serializeTrainingTrajectoriesJsonl,
} from '../../../../packages/swarm/dist/index.js';
import {
  formatAiDiagnosticReport,
  runCoreSelfTests,
} from '../../diagnostics.mjs';
import {
  OBSERVATORY_DIR,
  YGGDRASIL_MAX_BODY_BYTES,
  clipText,
  formatNodePreview,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import {
  SLEEP_TELEMETRY_LOG_PATH,
  appendTrainingTrajectories,
  countRefineryRecords,
  errorStore,
  getActiveWorkspacePaths,
  readRefineryRecords,
  recordTrace,
  rt,
  sleepTelemetryEvents,
} from '../runtimeState.mjs';
import { buildSleepTelemetryAnalysisReport } from '../sleepAndSynthesis.mjs';
import { getMcpStatusSnapshot, runLiveMcpSelfTest } from './mcpRoutes.mjs';
import {
  buildStatePayload,
  buildWorldTelemetry,
} from '../statePayloads.mjs';

export async function handleDiagnosticsAndEvalRoutes(req, res, url) {
if (req.method === 'POST' && url.pathname === '/api/graphwalks/probe') {
    const body = await readJsonBody(req);
    const endpointUrl = String(body.endpointUrl ?? 'http://127.0.0.1:11434/api/generate').trim();
    const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
    const probe = await probeLoopbackEndpoint({ endpointUrl, apiFormat });
    sendJson(res, 200, { probe });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/graphwalks/run') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    let rawPrompt = typeof body.rawPrompt === 'string' ? body.rawPrompt : '';
    let groundTruthNodes = Array.isArray(body.groundTruthNodes)
      ? body.groundTruthNodes.map(String)
      : undefined;
    let taskId = String(body.taskId ?? 'custom-graphwalk');
    const paraphraseQuery = Boolean(body.paraphraseQuery) || body.samplePreset === 'paraphrase-16k';

    if (!rawPrompt.trim()) {
      let operation = 'bfs';
      if (body.samplePreset === 'parents-16k') operation = 'parents';
      else if (body.samplePreset === 'common-parents-16k') operation = 'common_parents';
      else if (body.samplePreset === 'grandparents-16k') operation = 'grandparents';
      const sample = generateSyntheticGraphWalkTask({
        seed: Number(body.seed ?? 4242),
        nodeCount: 700,
        edgeCount: 2700,
        operation,
        depth: operation === 'bfs' ? 2 : undefined,
        includeFewShot: true,
        paraphraseQuery,
      });
      rawPrompt = sample.rawPrompt;
      groundTruthNodes = sample.answerNodes;
      taskId = body.samplePreset || sample.id;
    }

    const result = await runNeuroCognitiveGraphWalk({
      taskId,
      rawPrompt,
      groundTruthNodes,
      useLoopbackModel: Boolean(body.useLoopbackModel),
      strictLmOnly: Boolean(body.strictLmOnly),
      rawLmBaseline: Boolean(body.rawLmBaseline),
      cognitiveLoop: Boolean(body.cognitiveLoop),
      ...(body.maxCognitiveTurns ? { maxCognitiveTurns: Number(body.maxCognitiveTurns) } : {}),
      endpointUrl: body.endpointUrl,
      modelName: body.modelName,
      apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
    });
    const enrichedResult = {
      ...result,
      truthCount: Array.isArray(groundTruthNodes) ? groundTruthNodes.length : null,
      groundTruthLine: Array.isArray(groundTruthNodes)
        ? formatNodePreview(groundTruthNodes, 30)
        : null,
    };
    rt.state.lastGraphWalk = enrichedResult;
    rt.state.lastGraphWalkView = 'single';
    const canExportSingle =
      result.mode !== 'strict-lm-failed' &&
      result.mode !== 'cognitive-loop-failed' &&
      result.mode !== 'raw-lm-baseline' &&
      result.query !== null &&
      (result.mode !== 'cognitive-loop' ||
        ((!result.evaluation || result.evaluation.f1 >= 0.999) &&
          (result.hallucinatedNodes?.length ?? 0) === 0));
    if (canExportSingle) {
      appendTrainingTrajectories([exportGraphWalkTrainingTrajectory(result)]);
    }
    recordTrace(
      'Huginn GraphWalk',
      rt.state.stage,
      `Executed ${result.loreScriptQuery || 'uncompiled query'} [${result.mode}] over ${result.nodeCount}V/${result.edgeCount}E (${result.lmInputTokens} vs ${result.rawPromptTokens} tokens, -${result.contextReductionPct}%).`,
    );
    sendJson(res, 200, { result: enrichedResult, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/graphwalks/benchmark') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/graphwalks/benchmark')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const usedLoopbackRequest = Boolean(body.useLoopbackModel);
    const strictLmOnly = Boolean(body.strictLmOnly);
    const rawLmBaseline = Boolean(body.rawLmBaseline);
    const cognitiveLoop = Boolean(body.cognitiveLoop);
    const maxCognitiveTurns = body.maxCognitiveTurns ? Number(body.maxCognitiveTurns) : undefined;
    const paraphraseQuery = Boolean(body.paraphraseQuery);
    const rows = [];
    let peakHeapMB = 0;

    const pushBenchmarkRow = (scaleLabel, resWalk, truthNodes, taskOpLabel) => {
      const mb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
      if (mb > peakHeapMB) peakHeapMB = mb;

      const clippedTurns = Array.isArray(resWalk.cognitiveTurns)
        ? resWalk.cognitiveTurns.map((t) => ({
          turn: t.turn,
          lmInputTokens: t.lmInputTokens,
          lmOutputTokens: t.lmOutputTokens,
          lmThoughtAndReply: clipText(t.lmThoughtAndReply, 900),
          recalls: Array.isArray(t.recalls)
            ? t.recalls.map((rc) => ({
              loreScriptQuery: rc.loreScriptQuery,
              op: rc.op,
              totalNodeCount: rc.totalNodeCount,
              truncated: rc.truncated,
              exploredNodes: rc.exploredNodes,
            }))
            : [],
          ...(t.huginnInjectionText ? { huginnInjectionText: clipText(t.huginnInjectionText, 700) } : {}),
          emittedFinalAnswer: t.emittedFinalAnswer,
        }))
        : undefined;

      rows.push({
        taskId: resWalk.taskId,
        scale: scaleLabel,
        op: taskOpLabel ?? resWalk.query?.op ?? 'unknown',
        mode: resWalk.mode,
        nodeCount: resWalk.nodeCount,
        edgeCount: resWalk.edgeCount,
        fewShotSkippedChars: resWalk.fewShotSkippedChars,
        rawPromptTokens: resWalk.rawPromptTokens,
        lmInputTokens: resWalk.lmInputTokens,
        lmOutputTokens: resWalk.lmOutputTokens,
        exploredNodes: resWalk.exploredNodes,
        contextReductionPct: resWalk.contextReductionPct,
        answerCount: resWalk.answerNodes.length,
        truthCount: Array.isArray(truthNodes) ? truthNodes.length : resWalk.answerNodes.length,
        precision: resWalk.evaluation?.precision ?? 1,
        recall: resWalk.evaluation?.recall ?? 1,
        f1: resWalk.evaluation?.f1 ?? 1,
        timingMs: resWalk.timingMs,
        queryText: clipText(resWalk.queryText, 600),
        loreScriptQuery: resWalk.loreScriptQuery,
        finalAnswerLine: formatNodePreview(resWalk.answerNodes, 30),
        groundTruthLine: Array.isArray(truthNodes) ? formatNodePreview(truthNodes, 30) : null,
        loreScriptProof: clipText(resWalk.loreScriptProof, 2400),
        ...(resWalk.rawModelReply ? { rawModelReply: clipText(resWalk.rawModelReply, 1200) } : {}),
        ...(resWalk.fallbackReason ? { fallbackReason: resWalk.fallbackReason } : {}),
        ...(clippedTurns ? { cognitiveTurns: clippedTurns } : {}),
        ...(resWalk.totalHuginnRecalls !== undefined ? { totalHuginnRecalls: resWalk.totalHuginnRecalls } : {}),
        ...(resWalk.groundedPct !== undefined ? { groundedPct: resWalk.groundedPct } : {}),
        ...(resWalk.hallucinatedNodes ? { hallucinatedNodes: resWalk.hallucinatedNodes } : {}),
      });
      const canExportRow =
        resWalk.mode !== 'strict-lm-failed' &&
        resWalk.mode !== 'cognitive-loop-failed' &&
        resWalk.mode !== 'raw-lm-baseline' &&
        resWalk.query !== null &&
        (resWalk.mode !== 'cognitive-loop' ||
          ((!resWalk.evaluation || resWalk.evaluation.f1 >= 0.999) &&
            (resWalk.hallucinatedNodes?.length ?? 0) === 0));
      if (canExportRow) {
        appendTrainingTrajectories([exportGraphWalkTrainingTrajectory(resWalk)]);
      }
    };

    if (body.maxScale === 'hf-real') {
      const datasetPath = path.resolve(OBSERVATORY_DIR, '../../data/graphwalks-real.jsonl');
      if (!fs.existsSync(datasetPath)) {
        sendJson(res, 400, {
          error: 'Dataset data/graphwalks-real.jsonl not found. Run: npm run fetch:graphwalks -- --stratified',
        });
        return true;
      }
      const stream = fs.createReadStream(datasetPath, { encoding: 'utf8' });
      const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
      let idx = 0;
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        idx += 1;
        let row = JSON.parse(trimmed);
        const problemType = String(row.problem_type ?? 'unknown');
        const rawPrompt = String(row.prompt ?? row.input ?? '');
        const truthRaw = row.answer_nodes ?? row.answerNodes ?? row.answers ?? [];
        const groundTruthNodes = Array.isArray(truthRaw) ? truthRaw.map(String) : [];
        const resWalk = await runNeuroCognitiveGraphWalk({
          taskId: String(row.id ?? `hf-gw-${idx}`),
          rawPrompt,
          groundTruthNodes,
          useLoopbackModel: usedLoopbackRequest,
          strictLmOnly,
          rawLmBaseline,
          cognitiveLoop,
          ...(maxCognitiveTurns ? { maxCognitiveTurns } : {}),
          endpointUrl: body.endpointUrl,
          modelName: body.modelName,
          apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
        });
        row = null;
        pushBenchmarkRow(`hf-${problemType}`, resWalk, groundTruthNodes, problemType);
      }
    } else {
      const isCompound = body.maxScale === 'compound-128k';
      const scaleSpecs = [
        { label: '4k', nodeCount: 180, edgeCount: 650 },
        { label: '16k', nodeCount: 700, edgeCount: 2700 },
        { label: '64k', nodeCount: 2500, edgeCount: 10800 },
        { label: '128k', nodeCount: 4500, edgeCount: 21500 },
      ];
      if (body.maxScale === '256k') {
        scaleSpecs.push({ label: '256k', nodeCount: 8500, edgeCount: 43000 });
      }

      let step = 0;
      for (const spec of scaleSpecs) {
        const opSpecs = isCompound
          ? [{ operation: 'common_parents' }, { operation: 'grandparents' }]
          : [
            { operation: 'parents' },
            { operation: 'bfs', depth: step % 2 === 0 ? 2 : 3 },
          ];
        for (const opSpec of opSpecs) {
          step += 1;
          let task = generateSyntheticGraphWalkTask({
            seed: Number(body.seed ?? 1337) + step * 97,
            nodeCount: spec.nodeCount,
            edgeCount: spec.edgeCount,
            operation: opSpec.operation,
            depth: opSpec.depth,
            includeFewShot: true,
            paraphraseQuery,
          });
          const truthNodes = task.answerNodes;
          const resWalk = await runNeuroCognitiveGraphWalk({
            taskId: `${spec.label}-${opSpec.operation}`,
            rawPrompt: task.rawPrompt,
            groundTruthNodes: truthNodes,
            useLoopbackModel: usedLoopbackRequest,
            strictLmOnly,
            rawLmBaseline,
            cognitiveLoop,
            ...(maxCognitiveTurns ? { maxCognitiveTurns } : {}),
            endpointUrl: body.endpointUrl,
            modelName: body.modelName,
            apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
          });
          task = null;
          pushBenchmarkRow(spec.label, resWalk, truthNodes, opSpec.operation);
        }
      }
    }

    const postHeapMB = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
    peakHeapMB = Math.max(peakHeapMB, postHeapMB);

    const macroF1 =
      rows.length > 0
        ? Math.round((rows.reduce((sum, r) => sum + r.f1, 0) / rows.length) * 10000) / 10000
        : 0;
    const meanContextReductionPct =
      rows.length > 0
        ? Math.round((rows.reduce((sum, r) => sum + r.contextReductionPct, 0) / rows.length) * 100) / 100
        : 0;
    const loopbackCount = rows.filter((r) => r.mode === 'loopback-slm').length;
    const fallbackCount = rows.filter((r) => r.mode === 'deterministic-parser').length;
    const strictFailedCount = rows.filter((r) => r.mode === 'strict-lm-failed').length;
    const rawBaselineCount = rows.filter((r) => r.mode === 'raw-lm-baseline').length;
    const cognitiveLoopCount = rows.filter((r) => r.mode === 'cognitive-loop').length;
    const cognitiveFailedCount = rows.filter((r) => r.mode === 'cognitive-loop-failed').length;
    const firstFallbackReason = rows.find((r) => r.fallbackReason)?.fallbackReason ?? null;

    const benchmark = {
      ranAt: new Date().toISOString(),
      tasks: rows.length,
      macroF1,
      meanContextReductionPct,
      peakHeapMB,
      usedLoopbackRequest,
      strictLmOnly,
      rawLmBaseline,
      cognitiveLoop,
      paraphraseQuery,
      loopbackCount,
      fallbackCount,
      strictFailedCount,
      rawBaselineCount,
      cognitiveLoopCount,
      cognitiveFailedCount,
      ...(firstFallbackReason ? { firstFallbackReason } : {}),
      rows,
    };
    rt.state.lastBenchmark = benchmark;
    rt.state.lastGraphWalkView = 'benchmark';
    recordTrace(
      'GraphWalks Benchmark',
      rt.state.stage,
      `Ran ${rows.length} GraphWalks tasks (cognitive=${cognitiveLoopCount}, loopback=${loopbackCount}/${rows.length}): Macro F1=${macroF1.toFixed(4)}, Mean Context Reduction=${meanContextReductionPct.toFixed(2)}%, Peak Heap=${peakHeapMB} MB.`,
    );
    sendJson(res, 200, { benchmark, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/training/export') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/training/export')) return true;
    if (url.searchParams.get('preview') === '1') {
      sendJson(res, 200, {
        count: rt.state.trainingTrajectories.length,
        previewLines: rt.state.trainingTrajectories.slice(-5),
      });
      return true;
    }
    const jsonl = serializeTrainingTrajectoriesJsonl(rt.state.trainingTrajectories);
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Content-Disposition': 'attachment; filename="odin-training-trajectories.jsonl"',
      'Cache-Control': 'no-store',
    });
    res.end(jsonl);
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/errors') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/errors')) return true;
    sendJson(res, 200, { counts: errorStore.counts(), entries: errorStore.list() });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/errors/report') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/errors/report')) return true;
    const entry = errorStore.record({
      severity: body.severity ?? 'error',
      source: body.source ?? 'ui',
      route: body.route,
      statusCode: body.statusCode,
      code: body.code,
      message: body.message ?? 'Client error reported',
      stack: body.stack,
      context: body.context,
      worldSnapshot: buildWorldTelemetry(),
    });
    sendJson(res, 200, { entry, counts: errorStore.counts(), entries: errorStore.list().slice(0, 20) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/errors/clear') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/errors/clear')) return true;
    errorStore.clear();
    recordTrace('Error Reporter', rt.state.stage, 'Cleared recorded diagnostic errors.');
    sendJson(res, 200, {
      ok: true,
      counts: errorStore.counts(),
      state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/diagnostics/selftest') {
    const body = await readJsonBody(req);
    const result = runCoreSelfTests();
    rt.state.lastSelfTest = result;
    for (const chk of result.checks) {
      if (!chk.ok) {
        errorStore.record({
          severity: 'error',
          source: 'selftest',
          route: '/api/diagnostics/selftest',
          message: `Self-test "${chk.name}" failed: ${chk.error ?? chk.detail}`,
          stack: chk.stack,
          context: { checkId: chk.id },
          worldSnapshot: buildWorldTelemetry(),
        });
      }
    }
    recordTrace('Self-Test Suite', rt.state.stage, `Core Self-Tests: ${result.passed}/${result.total} passed (${result.durationMs} ms).`);
    sendJson(res, 200, {
      result,
      state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
    });
    return true;
  }

if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/diagnostics/ai-report') {
    let userNote = url.searchParams.get('note') ?? '';
    let rawRole = url.searchParams.get('role');
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body?.role !== undefined) rawRole = body.role;
      if (typeof body.userNote === 'string') userNote = body.userNote;
    }
    if (rejectNonCreatorRole(res, rawRole, '/api/diagnostics/ai-report')) return true;
    const markdown = formatAiDiagnosticReport({
      entries: errorStore.list(),
      pipelineTrace: rt.state.pipelineTrace,
      worldTelemetry: buildWorldTelemetry(),
      userNote,
      selftestResult: rt.state.lastSelfTest,
    });
    if (url.searchParams.get('download') === '1') {
      res.writeHead(200, {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-ai-diagnostic-report.md"',
        'Cache-Control': 'no-store',
      });
      res.end(markdown);
      return true;
    }
    sendJson(res, 200, { markdown, generatedAt: new Date().toISOString() });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/refinery/download') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/refinery/download')) return true;
    const refPath = getActiveWorkspacePaths().refineryPath;
    const content = fs.existsSync(refPath) ? fs.readFileSync(refPath, 'utf8') : '';
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Content-Disposition': 'attachment; filename="odin-training-refinery.jsonl"',
      'Cache-Control': 'no-store',
    });
    res.end(content);
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/refinery/preview') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/refinery/preview')) return true;
    const diskRecords = readRefineryRecords();
    const bySource = {};
    for (const r of diskRecords) {
      const src = String(r.source ?? 'unknown');
      bySource[src] = (bySource[src] ?? 0) + 1;
    }
    for (const r of rt.state.trainingTrajectories) {
      const src = String(r.source ?? 'swarm_or_graphwalk');
      bySource[src] = (bySource[src] ?? 0) + 1;
    }
    const recentRecords = diskRecords.slice(-12).reverse();
    sendJson(res, 200, {
      diskCount: diskRecords.length,
      sessionCount: rt.state.trainingTrajectories.length,
      totalCount: diskRecords.length + rt.state.trainingTrajectories.length,
      bySource,
      recentRecords,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/refinery/clear') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/refinery/clear')) return true;
    rt.state.trainingTrajectories = [];
    if (body.clearDisk === true) {
      try {
        const refPath = getActiveWorkspacePaths().refineryPath;
        if (fs.existsSync(refPath)) fs.unlinkSync(refPath);
      } catch {
        // ignore
      }
    }
    recordTrace('Refinery', 'cleared', `Cleared session trajectories${body.clearDisk === true ? ' and disk JSONL' : ''}.`);
    sendJson(res, 200, {
      ok: true,
      diskCount: countRefineryRecords(),
      sessionCount: 0,
      state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/diagnostics/run-tests') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/diagnostics/run-tests')) return true;
    const allowedTargets = new Set(['purity', 'core', 'phase7', 'odin']);
    const target = allowedTargets.has(body.target) ? body.target : 'odin';
    const repoRoot = path.resolve(OBSERVATORY_DIR, '../..');
    let args;
    if (target === 'purity') {
      args = ['packages/core/scripts/purity-guard.mjs'];
    } else if (target === 'core') {
      args = [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        '--test',
        '--test-concurrency=1',
        'packages/core/scripts/purity-guard.test.mjs',
        'packages/core/scripts/core-engine.test.mjs',
      ];
    } else if (target === 'phase7') {
      args = [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        '--test',
        '--test-concurrency=1',
        'scripts/phase7a-planetary.test.mjs',
        'scripts/phase7b-infra.test.mjs',
        'scripts/phase7c-organs.test.mjs',
        'scripts/phase7d-relevance.test.mjs',
      ];
    } else {
      args = [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        '--test',
        '--test-concurrency=1',
        'scripts/odin.test.mjs',
      ];
    }

    const startedAt = Date.now();
    const execResult = await new Promise((resolve) => {
      execFile(process.execPath, args, { cwd: repoRoot, timeout: 120000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err?.code ?? 0,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
        });
      });
    });

    const lines = execResult.stdout.split(/\r?\n/);
    const tests = [];
    for (const l of lines) {
      const trimmed = l.trim();
      if (trimmed.startsWith('✔ ') || trimmed.startsWith('✖ ')) {
        tests.push({ ok: trimmed.startsWith('✔ '), label: trimmed.slice(2) });
      }
    }

    sendJson(res, 200, {
      ok: execResult.ok,
      target,
      durationMs: Date.now() - startedAt,
      passed: tests.filter((t) => t.ok).length,
      failed: tests.filter((t) => !t.ok).length,
      tests,
      rawOutput: (execResult.stdout + (execResult.stderr ? `\n${execResult.stderr}` : '')).slice(-12000),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/doctor') {
    const repoRoot = path.resolve(OBSERVATORY_DIR, '../..');
    const report = runOdinDoctor({ repoRoot });
    sendJson(res, 200, { ok: report.ok, report });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/organs/phase7-probe') {
    const probe = runPhase7OrgansSmokeProbe();
    const toggles = resolvePantheonOrganToggles(process.env);
    const mountedCartridgeCount = rt.state?.cartridgeConsole?.listCartridgeIds?.().length ?? 0;
    const liveCount = PANTHEON_MANIFEST.filter((e) => (e.status ?? 'live') === 'live').length;
    const optInCount = PANTHEON_MANIFEST.filter((e) => e.status === 'opt-in').length;
    sendJson(res, 200, {
      ok: probe.ok,
      probe,
      liveOrgans: {
        toggles,
        envVars: PANTHEON_ORGAN_ENV_VARS,
        fireCounts: { ...(rt.state?.organFireCounts ?? createPantheonOrganFireCounts()) },
        ratatoskrActive: Boolean(toggles.ratatoskr && mountedCartridgeCount >= 2),
        mountedCartridgeCount,
        manifestCounts: { live: liveCount, optIn: optInCount, total: PANTHEON_MANIFEST.length },
      },
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/proof-demo/run') {
    const raw = runSideBySideProofDemo({ dryRun: true });
    const scrub = (s) => String(s ?? '').replace(/CANARY_SEALED_KEY_\d+/g, '[REDACTED]');
    const scorecard = {
      ...raw,
      capabilities: (raw.capabilities ?? []).map((cap) => ({
        ...cap,
        odinAnswer: scrub(cap.odinAnswer),
        baselineAnswer: scrub(cap.baselineAnswer),
        detail: scrub(cap.detail),
      })),
    };
    recordTrace('Proof Demo', rt.state.stage, `4-Capability Proof Demo: ${scorecard.odinPassed}/${scorecard.totalCapabilities} passed (${scorecard.tokenReductionPct}% token reduction).`);
    sendJson(res, 200, { ok: true, scorecard });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/rom/status') {
    const status = rt.state?.romVaultStatus ?? {
      mounted: false,
      romDir: null,
      cartridgeId: null,
      role: null,
      openedShards: [],
      indexedCardCount: 0,
      beaconCount: 0,
      walPath: null,
    };
    let meanHeatMilli = 0;
    let beaconCount = status.beaconCount ?? 0;
    let walPendingCount = 0;
    try {
      const consoleVault = rt.state?.cartridgeConsole;
      if (consoleVault && typeof consoleVault.getPinnedLod2Beacons === 'function') {
        const beacons = consoleVault.getPinnedLod2Beacons();
        beaconCount = beacons.length;
        if (beacons.length > 0) {
          let sum = 0;
          for (const b of beacons) sum += Math.trunc(b.heatMilli ?? 0);
          meanHeatMilli = Math.round(sum / beacons.length);
        }
      }
      if (consoleVault?.delta && typeof consoleVault.delta.size === 'number') {
        walPendingCount = consoleVault.delta.size;
      }
    } catch {
      // metadata-only safe fallback
    }
    sendJson(res, 200, {
      ok: true,
      mounted: Boolean(status.mounted),
      romMode: status.mounted ? 'rom+wal' : 'ram',
      cartridgeId: status.cartridgeId ?? null,
      role: status.role ?? null,
      openedShards: Array.isArray(status.openedShards) ? [...status.openedShards] : [],
      indexedCardCount: status.indexedCardCount ?? 0,
      beaconCount,
      meanHeatMilli,
      walPendingCount,
      secretPayloadsExposed: false,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/vault/snapshot-diff') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/vault/snapshot-diff')) return true;
    const status = rt.state?.romVaultStatus;
    const current = createVaultSnapshot({
      romDir: status?.romDir ?? undefined,
      walPath: status?.walPath ?? undefined,
    });
    const before = body?.before && typeof body.before === 'object'
      ? body.before
      : (rt.lastVaultSnapshot ?? current);
    const after = body?.after && typeof body.after === 'object'
      ? body.after
      : current;
    const diff = diffVaultSnapshots(before, after);
    rt.lastVaultSnapshot = after;
    sendJson(res, 200, {
      ok: true,
      diff,
      beforeHash: before.snapshotHash ?? null,
      afterHash: after.snapshotHash ?? null,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/mcp/status') {
    const snap = getMcpStatusSnapshot();
    const port = req.socket?.localPort ?? 3100;
    sendJson(res, 200, {
      ok: true,
      ...snap,
      configSnippet: {
        mcpServers: {
          odin: {
            url: `http://127.0.0.1:${port}/mcp`,
          },
        },
      },
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/mcp/selftest') {
    const result = await runLiveMcpSelfTest();
    sendJson(res, 200, result);
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/telemetry/live') {
    const filter = String(url.searchParams.get('filter') ?? 'all').toLowerCase();
    const mcp = getMcpStatusSnapshot();
    const sleepTel = buildSleepTelemetryAnalysisReport();
    const errCounts = errorStore.counts();
    const sanitizeStr = (v) => String(v ?? '').replace(/CANARY_SEALED_KEY_\d+/g, '[REDACTED]');

    if (url.searchParams.get('download') === '1') {
      const content = fs.existsSync(SLEEP_TELEMETRY_LOG_PATH)
        ? fs.readFileSync(SLEEP_TELEMETRY_LOG_PATH, 'utf8')
        : '';
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-live-telemetry.jsonl"',
        'Cache-Control': 'no-store',
      });
      res.end(content);
      return true;
    }

    const unified = [];
    for (const c of mcp.recentCalls) {
      unified.push({
        source: 'mcp',
        severity: c.ok ? 'info' : 'error',
        timestamp: c.timestamp,
        system: `MCP:${c.toolName}`,
        stage: c.action || 'call',
        summary: sanitizeStr(`${c.toolName}${c.action ? `:${c.action}` : ''} (${c.durationMs}ms, keys=[${c.argKeys.join(',')}])`),
        ok: c.ok,
      });
    }
    for (const ev of sleepTelemetryEvents.slice(0, 60)) {
      const isLm = ev.eventType === 'lm_transducer';
      const isMcp = ev.eventType === 'mcp_tool_call';
      if (isMcp) continue;
      unified.push({
        source: isLm ? 'lm' : 'core',
        severity: ev.ok === false ? 'error' : 'info',
        timestamp: ev.timestamp,
        system: sanitizeStr(ev.system || ev.eventType || 'Odin'),
        stage: sanitizeStr(ev.stage || ev.eventType || 'event'),
        summary: sanitizeStr(ev.summary || ev.promptSummary || (isLm ? `LM call (${ev.latencyMs ?? 0}ms, valid=${ev.parseOk ?? ev.ok ?? 'n/a'})` : ev.eventType)),
        ok: ev.ok !== false,
      });
    }
    for (const tr of rt.state.pipelineTrace.slice(0, 40)) {
      unified.push({
        source: tr.module === 'MCP Server' ? 'mcp' : 'core',
        severity: 'info',
        timestamp: tr.timestamp,
        system: sanitizeStr(tr.module),
        stage: sanitizeStr(tr.stage),
        summary: sanitizeStr(tr.summary),
        ok: true,
      });
    }
    for (const er of errorStore.list().slice(0, 20)) {
      unified.push({
        source: 'errors',
        severity: er.severity || 'error',
        timestamp: er.timestamp,
        system: sanitizeStr(er.source || 'error'),
        stage: sanitizeStr(er.route || er.code || 'err'),
        summary: sanitizeStr(er.plainEnglish || er.message),
        ok: false,
      });
    }

    unified.sort((a, b) => String(b.timestamp ?? '').localeCompare(String(a.timestamp ?? '')));
    const filteredEvents = (filter === 'all' ? unified : unified.filter((e) => e.source === filter)).slice(0, 60);

    sendJson(res, 200, {
      ok: true,
      filter,
      logPath: 'data/odin-sleep-telemetry.jsonl',
      kpis: {
        mcpTotalCalls: mcp.stats.totalCalls,
        mcpErrorCalls: mcp.stats.errorCalls,
        mcpLidContextCalls: mcp.stats.boxLidDiscipline.lidAndContextCalls,
        mcpOpenBoxCalls: mcp.stats.boxLidDiscipline.openBoxCalls,
        lmTotalCalls: sleepTel?.transducer?.totalCalls ?? sleepTel?.totalLmCalls ?? 0,
        sleepEventsCount: sleepTelemetryEvents.length,
        pipelineTraceCount: rt.state.pipelineTrace.length,
        errorCount: errCounts.error ?? 0,
        warnCount: errCounts.warn ?? 0,
      },
      mcp,
      sleepTelemetry: sleepTel,
      events: filteredEvents,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/gauntlet/run') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/gauntlet/run')) return true;
    const allowedSuites = new Set(['all', 'zebralogic', 'babilong', 'tom', 'planbench', 'cladder']);
    const suite = allowedSuites.has(body.suite) ? body.suite : 'zebralogic';
    const limit = Math.max(1, Math.min(20, Number(body.limit ?? 2)));
    const repoRoot = path.resolve(OBSERVATORY_DIR, '../..');
    const args = [
      '--max-old-space-size=96',
      '--max-semi-space-size=2',
      'scripts/odin-gauntlet.mjs',
      '--suite',
      suite,
      '--limit',
      String(limit),
    ];
    if (body.loopbackUrl && isLoopbackEndpoint(String(body.loopbackUrl))) {
      args.push('--loopback', String(body.loopbackUrl));
      if (body.model) args.push('--model', String(body.model));
      if (body.atomic) args.push('--atomic');
      if (body.compareBaseline) args.push('--compare-baseline');
      if (body.cognitiveLoop) args.push('--cognitive-loop');
    }
    if (body.showWork) args.push('--show-work');

    const startedAt = Date.now();
    const execResult = await new Promise((resolve) => {
      execFile(process.execPath, args, { cwd: repoRoot, timeout: 180000, maxBuffer: 6 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err?.code ?? 0,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
        });
      });
    });

    sendJson(res, 200, {
      ok: execResult.ok,
      suite,
      limit,
      durationMs: Date.now() - startedAt,
      rawOutput: (execResult.stdout + (execResult.stderr ? `\n${execResult.stderr}` : '')).slice(-16000),
    });
    return true;
  }

  return false;
}
