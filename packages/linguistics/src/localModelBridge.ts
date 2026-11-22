// @target: /packages/linguistics/src/localModelBridge.ts [new file] | @lang: typescript | @theory: Distributed Systems & Security
// @intent: Provide an optional strictly loopback-only (127.0.0.1 / localhost) local SLM connector with deterministic Tracery offline fallback.

import {
  EpistemicBlackboard,
  buildDirectedGraphIndex,
  executeLoreGraphQuery,
  extractGraphWalkPromptParts,
  getDefaultYggdrasilLexicon,
  parseAllLoreScriptQueryDirectives,
  parseFinalAnswerList,
  parseGraphWalkQuery,
  parseLoreScriptQueryDirective,
  resolveRegisterExpression,
  scoreSetF1,
  type DirectedGraphIndex,
  type LoreGraphQuery,
  type SetF1Score,
} from '@workspace/core';
import { estimateTokenCount } from './tokenMetrics';
import { synthesizeGroundedResponse, type GroundedSynthesisInput } from './traceryEngine';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Verifies an endpoint URL points exclusively to local loopback, keeping Odin 100% air-gapped.
 */
export function isLoopbackEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface LocalModelSynthesisRequest extends GroundedSynthesisInput {
  useLoopbackModel?: boolean;
  endpointUrl?: string;
  modelName?: string;
  systemContract?: string;
}

export interface LocalModelSynthesisResult {
  mode: 'offline-tracery' | 'loopback-slm';
  prose: string;
  endpoint?: string;
  fallbackReason?: string;
  usedSymbols: string[];
}

export async function generateGroundedOrLoopback(
  req: LocalModelSynthesisRequest,
): Promise<LocalModelSynthesisResult> {
  const traceryResult = synthesizeGroundedResponse(req);

  if (!req.useLoopbackModel || !req.endpointUrl) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
    };
  }

  if (!isLoopbackEndpoint(req.endpointUrl)) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).',
    };
  }

  try {
    const res = await fetch(req.endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: req.modelName ?? 'llama3.2:1b',
        stream: false,
        system: req.systemContract ?? 'Chronicler bound strictly to @LORE_CONTEXT 1 facts and plan outcomes.',
        prompt: `${req.loreContextText}\n\n#VERIFIED_PLAN: ${(req.planSteps ?? []).join(' -> ')}\n#SEEDED_DRAFT: ${traceryResult.text}\nRewrite in one tight sentence preserving exact facts:`,
      }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { response?: string; text?: string };
    const prose = String(payload.response ?? payload.text ?? '').trim();
    if (!prose) {
      throw new Error('Empty loopback model response');
    }
    return {
      mode: 'loopback-slm',
      prose,
      endpoint: req.endpointUrl,
      usedSymbols: traceryResult.usedSymbols,
    };
  } catch (err) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: `Loopback SLM unavailable (${err instanceof Error ? err.message : String(err)}); used deterministic Tracery fallback.`,
    };
  }
}

// ── Neuro-Cognitive Contextual LM (NCCLM) GraphWalk Bridge ───────────────────

export type LoopbackApiFormat = 'ollama' | 'openai-compat';

export interface CallLoopbackTextModelRequest {
  endpointUrl: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
  system: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
  stop?: string[];
  jsonSchema?: Record<string, unknown>;
}

const LORESCRIPT_QUERY_SYSTEM_CONTRACT =
  'Convert the graph question into ONE LoreScript line (no extra text):\n' +
  '- Incoming parents of 1 node -> @QUERY:parents(target: "ID")\n' +
  '- N hops / depth from 1 start node (BFS) -> @QUERY:bfs(start: "ID", depth: N)\n' +
  '- Shortest path between 2 nodes -> @QUERY:path(from: "A", to: "B")';

const COGNITIVE_LOOP_SYSTEM_CONTRACT = [
  'You are Odin, a reasoning mind paired with Huginn graph memory.',
  'You CANNOT see the graph directly. To recall graph facts, output one or more LoreScript lines:',
  '  @QUERY:parents(target: "ID")',
  '  @QUERY:bfs(start: "ID", depth: N)',
  '  @QUERY:path(from: "A", to: "B")',
  'After emitting @QUERY lines, STOP so Huginn can inject "Huginn Recalled:".',
  'Each recall stores its full result list in a blackboard register ($r1, $r2, ...).',
  'Read "Huginn Recalled:" carefully. If you need another hop, emit new @QUERY lines for the discovered nodes.',
  'When you have all facts, write a brief "Thought:" and end with EITHER:',
  '  Final Answer: [id1, id2]',
  'OR a symbolic blackboard register expression (recommended for large sets or set ops):',
  '  Final Answer: $r1',
  '  Final Answer: intersect($r1, $r2)',
  '  Final Answer: union($r1, $r2)',
  '',
  'Example 1 (Direct or Large Recall via Register):',
  'Question: Starting from node n1, find all nodes visited within 3 hops (BFS).',
  'Note: bfs(start, depth: N) ALREADY returns ONLY nodes at exact depth N — never slice $r1 (do not write $r1[...]); end directly with: Final Answer: $r1',
  'Thought: Query BFS of depth 3 from n1 in Huginn.',
  '@QUERY:bfs(start: "n1", depth: 3)',
  'Huginn Recalled:',
  '- bfs("n1", depth=3) => [n1, n2, n3, ...] -> $r1',
  'Thought: Register $r1 contains the complete BFS set.',
  'Final Answer: $r1',
  '',
  'Example 2 (Common Parents - Intersection):',
  'Question: Find all nodes that are direct parents of BOTH node k1 AND node k2.',
  'Thought: Recall parents of k1 and parents of k2.',
  '@QUERY:parents(target: "k1")',
  '@QUERY:parents(target: "k2")',
  'Huginn Recalled:',
  '- parents("k1") => [m1, m2, m3] -> $r1',
  '- parents("k2") => [m2, m3, m4] -> $r2',
  'Thought: Intersection of $r1 and $r2 gives shared parents m2, m3.',
  'Final Answer: intersect($r1, $r2)',
  '',
  'Example 3 (Grandparents - 2-Hop Chain):',
  'Question: Find all grandparents of node z9 (direct parents of any direct parent of z9).',
  'Thought: First recall the direct parents of z9.',
  '@QUERY:parents(target: "z9")',
  'Huginn Recalled:',
  '- parents("z9") => [p1, p2] -> $r1',
  'Thought: Now recall the parents of each discovered parent: p1 and p2.',
  '@QUERY:parents(target: "p1")',
  '@QUERY:parents(target: "p2")',
  'Huginn Recalled:',
  '- parents("p1") => [g1, g2] -> $r2',
  '- parents("p2") => [g2, g3] -> $r3',
  'Thought: Unique union of $r2 and $r3 gives g1, g2, g3.',
  'Final Answer: [g1, g2, g3]',
].join('\n');

export interface LoopbackProbeResult {
  reachable: boolean;
  apiFormat: LoopbackApiFormat;
  origin: string;
  models: string[];
  latencyMs: number;
  error?: string;
}

/**
 * Probes a local Ollama or OpenAI-compatible server on loopback (`127.0.0.1`/`localhost`/`::1`)
 * and lists installed model names without modifying state or downloading anything.
 */
export async function probeLoopbackEndpoint(req: {
  endpointUrl: string;
  apiFormat?: LoopbackApiFormat;
}): Promise<LoopbackProbeResult> {
  const apiFormat: LoopbackApiFormat = req.apiFormat ?? 'ollama';
  const startedAt = performance.now();
  if (!req.endpointUrl || !isLoopbackEndpoint(req.endpointUrl)) {
    return {
      reachable: false,
      apiFormat,
      origin: '',
      models: [],
      latencyMs: 0,
      error: 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).',
    };
  }

  let origin = '';
  try {
    origin = new URL(req.endpointUrl).origin;
    const probeUrl = apiFormat === 'openai-compat' ? `${origin}/v1/models` : `${origin}/api/tags`;
    const res = await fetch(probeUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    const latencyMs = Math.round((performance.now() - startedAt) * 10) / 10;
    if (!res.ok) {
      return {
        reachable: false,
        apiFormat,
        origin,
        models: [],
        latencyMs,
        error: `HTTP ${res.status} from ${probeUrl}`,
      };
    }
    const payload = (await res.json()) as {
      models?: Array<{ name?: string; model?: string }>;
      data?: Array<{ id?: string }>;
    };
    const models =
      apiFormat === 'openai-compat'
        ? (payload.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean)
        : (payload.models ?? []).map((m) => String(m.name ?? m.model ?? '')).filter(Boolean);
    return { reachable: true, apiFormat, origin, models, latencyMs };
  } catch (err) {
    return {
      reachable: false,
      apiFormat,
      origin,
      models: [],
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function stripReasoningTags(text: string): string {
  return String(text ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

/**
 * Sends a bounded prompt to a strictly loopback-only (`127.0.0.1` / `localhost` / `::1`)
 * Ollama or OpenAI-compatible tiny LM endpoint.
 */
export async function callLoopbackTextModel(req: CallLoopbackTextModelRequest): Promise<string> {
  if (!isLoopbackEndpoint(req.endpointUrl)) {
    throw new Error('Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).');
  }
  const format: LoopbackApiFormat = req.apiFormat ?? 'ollama';
  const body =
    format === 'openai-compat'
      ? {
          model: req.modelName ?? 'qwen2.5:0.5b',
          temperature: req.temperature ?? 0,
          ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
          ...(req.stop?.length ? { stop: req.stop } : {}),
          ...(req.jsonSchema
            ? {
                response_format: {
                  type: 'json_schema',
                  json_schema: { name: 'odin_transducer', strict: true, schema: req.jsonSchema },
                },
              }
            : {}),
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.prompt },
          ],
        }
      : {
          model: req.modelName ?? 'qwen2.5:0.5b',
          stream: false,
          ...(req.jsonSchema ? { format: req.jsonSchema } : {}),
          options: {
            temperature: req.temperature ?? 0,
            ...(req.maxTokens ? { num_predict: req.maxTokens } : {}),
            ...(req.stop?.length ? { stop: req.stop } : {}),
          },
          system: req.system,
          prompt: req.prompt,
        };

  const res = await fetch(req.endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = (await res.json()) as { error?: string | { message?: string }; message?: string };
      detail =
        typeof errBody.error === 'string'
          ? errBody.error
          : errBody.error?.message ?? errBody.message ?? '';
    } catch {
      try {
        detail = (await res.text()).slice(0, 140).trim();
      } catch {}
    }
    throw new Error(detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    response?: string;
    text?: string;
    choices?: Array<{ message?: { content?: string }; text?: string }>;
  };
  const reply =
    payload.response ??
    payload.text ??
    payload.choices?.[0]?.message?.content ??
    payload.choices?.[0]?.text ??
    '';
  const trimmed = String(reply).trim();
  if (!trimmed) {
    throw new Error('Empty loopback model response');
  }
  return trimmed;
}

export interface TinyLmQueryTranslationRequest {
  queryText: string;
  useLoopbackModel?: boolean;
  strictLmOnly?: boolean;
  endpointUrl?: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
}

export interface TinyLmQueryTranslationResult {
  mode: 'loopback-slm' | 'deterministic-parser' | 'strict-lm-failed';
  query: LoreGraphQuery | null;
  loreScriptQuery: string;
  rawModelReply?: string;
  endpoint?: string;
  fallbackReason?: string;
  lmInputTokens: number;
  lmOutputTokens: number;
}

/**
 * Translates ONLY the tiny user operation (~15–95 tokens) into a LoreScript `@QUERY`
 * directive, never exposing the giant graph edge list to the LM context window.
 */
export async function translateQueryWithTinyLm(
  req: TinyLmQueryTranslationRequest,
): Promise<TinyLmQueryTranslationResult> {
  const cleanQuery = (req.queryText ?? '').trim();
  const strict = Boolean(req.strictLmOnly);
  const directParsed = strict ? null : parseGraphWalkQuery(cleanQuery);

  if (!req.useLoopbackModel || !req.endpointUrl) {
    if (strict) {
      return {
        mode: 'strict-lm-failed',
        query: null,
        loreScriptQuery: '',
        fallbackReason: 'Strict LM-only mode requires an active loopback model endpoint.',
        lmInputTokens: estimateTokenCount(cleanQuery),
        lmOutputTokens: 0,
      };
    }
    return {
      mode: 'deterministic-parser',
      query: directParsed,
      loreScriptQuery: directParsed?.rawLoreScript ?? '',
      lmInputTokens: estimateTokenCount(cleanQuery),
      lmOutputTokens: estimateTokenCount(directParsed?.rawLoreScript ?? ''),
    };
  }

  if (!isLoopbackEndpoint(req.endpointUrl)) {
    const reason = 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).';
    if (strict) {
      return {
        mode: 'strict-lm-failed',
        query: null,
        loreScriptQuery: '',
        fallbackReason: reason,
        lmInputTokens: estimateTokenCount(cleanQuery),
        lmOutputTokens: 0,
      };
    }
    return {
      mode: 'deterministic-parser',
      query: directParsed,
      loreScriptQuery: directParsed?.rawLoreScript ?? '',
      fallbackReason: reason,
      lmInputTokens: estimateTokenCount(cleanQuery),
      lmOutputTokens: estimateTokenCount(directParsed?.rawLoreScript ?? ''),
    };
  }

  const promptPayload = `Question: ${cleanQuery}\nOutput:`;
  const lmInputTokens = estimateTokenCount(`${LORESCRIPT_QUERY_SYSTEM_CONTRACT}\n${promptPayload}`);

  try {
    const rawReply = await callLoopbackTextModel({
      endpointUrl: req.endpointUrl,
      modelName: req.modelName,
      apiFormat: req.apiFormat,
      system: LORESCRIPT_QUERY_SYSTEM_CONTRACT,
      prompt: promptPayload,
      temperature: 0,
      maxTokens: 96,
    });
    const lmOutputTokens = estimateTokenCount(rawReply);
    const parsedFromLm = parseLoreScriptQueryDirective(rawReply);
    if (parsedFromLm) {
      return {
        mode: 'loopback-slm',
        query: parsedFromLm,
        loreScriptQuery: parsedFromLm.rawLoreScript,
        rawModelReply: rawReply,
        endpoint: req.endpointUrl,
        lmInputTokens,
        lmOutputTokens,
      };
    }
    if (strict) {
      return {
        mode: 'strict-lm-failed',
        query: null,
        loreScriptQuery: '',
        rawModelReply: rawReply,
        endpoint: req.endpointUrl,
        fallbackReason: `Strict LM-only mode: model reply "${rawReply.slice(0, 120)}" did not compile into @QUERY syntax.`,
        lmInputTokens,
        lmOutputTokens,
      };
    }
    return {
      mode: 'deterministic-parser',
      query: directParsed,
      loreScriptQuery: directParsed?.rawLoreScript ?? '',
      rawModelReply: rawReply,
      endpoint: req.endpointUrl,
      fallbackReason: 'Loopback LM output did not match valid @QUERY syntax; used deterministic LoreScript parser fallback.',
      lmInputTokens: estimateTokenCount(cleanQuery),
      lmOutputTokens: estimateTokenCount(directParsed?.rawLoreScript ?? ''),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (strict) {
      return {
        mode: 'strict-lm-failed',
        query: null,
        loreScriptQuery: '',
        endpoint: req.endpointUrl,
        fallbackReason: `Strict LM-only mode: loopback call failed (${msg}).`,
        lmInputTokens,
        lmOutputTokens: 0,
      };
    }
    return {
      mode: 'deterministic-parser',
      query: directParsed,
      loreScriptQuery: directParsed?.rawLoreScript ?? '',
      fallbackReason: `Loopback SLM unavailable (${msg}); used deterministic LoreScript parser fallback.`,
      lmInputTokens: estimateTokenCount(cleanQuery),
      lmOutputTokens: estimateTokenCount(directParsed?.rawLoreScript ?? ''),
    };
  }
}

export interface CognitiveRecallEvent {
  loreScriptQuery: string;
  op: LoreGraphQuery['op'];
  answerNodes: string[];
  totalNodeCount: number;
  truncated: boolean;
  exploredNodes: number;
  loreScriptProof: string;
  loreContextCompact: string;
}

export interface CognitiveTurnRecord {
  turn: number;
  lmInputTokens: number;
  lmOutputTokens: number;
  lmThoughtAndReply: string;
  recalls: CognitiveRecallEvent[];
  huginnInjectionText?: string;
  emittedFinalAnswer: boolean;
}

export interface NeuroCognitiveGraphWalkRequest {
  taskId?: string;
  rawPrompt: string;
  groundTruthNodes?: readonly string[];
  useLoopbackModel?: boolean;
  strictLmOnly?: boolean;
  rawLmBaseline?: boolean;
  cognitiveLoop?: boolean;
  maxCognitiveTurns?: number;
  maxRecallNodesPerQuery?: number;
  endpointUrl?: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
  maxProofEdges?: number;
}

export interface NeuroCognitiveGraphWalkResult {
  taskId: string;
  mode:
    | 'loopback-slm'
    | 'deterministic-parser'
    | 'strict-lm-failed'
    | 'raw-lm-baseline'
    | 'cognitive-loop'
    | 'cognitive-loop-failed';
  nodeCount: number;
  edgeCount: number;
  fewShotSkippedChars: number;
  queryText: string;
  loreScriptQuery: string;
  rawModelReply?: string;
  query: LoreGraphQuery | null;
  answerNodes: string[];
  finalAnswerLine: string;
  exploredNodes: number;
  loreScriptProof: string;
  loreContextCompact: string;
  rawPromptTokens: number;
  lmInputTokens: number;
  lmOutputTokens: number;
  contextReductionPct: number;
  timingMs: number;
  fallbackReason?: string;
  evaluation?: SetF1Score;
  cognitiveTurns?: CognitiveTurnRecord[];
  totalHuginnRecalls?: number;
  recalledNodeCount?: number;
  hallucinatedNodes?: string[];
  groundedPct?: number;
  lmFinalSynthesis?: string;
}

/**
 * Extracts node IDs from an unassisted LLM's free-form GraphWalks reply.
 * Prefers `Final Answer: [...]` and falls back to the trailing bracketed list.
 */
function extractRawLmAnswerNodes(rawReply: string): string[] {
  const direct = parseFinalAnswerList(rawReply);
  if (direct.length > 0 || /final\s+answer\s*:\s*\[\s*\]/i.test(rawReply)) {
    return direct;
  }
  const bracketRe = /\[([A-Za-z0-9_.,:\s"'-]*)\]/g;
  let lastInside = '';
  let match: RegExpExecArray | null;
  while ((match = bracketRe.exec(rawReply)) !== null) {
    lastInside = match[1];
  }
  if (!lastInside.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of lastInside.split(',')) {
    const clean = part.trim().replace(/^["']|["']$/g, '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

async function runRawLmBaselineWalk(
  req: NeuroCognitiveGraphWalkRequest,
  meta: {
    startedAt: number;
    rawPromptTokens: number;
    nodeCount: number;
    edgeCount: number;
    fewShotSkippedChars: number;
    queryText: string;
  },
): Promise<NeuroCognitiveGraphWalkResult> {
  const baseFail = (fallbackReason: string): NeuroCognitiveGraphWalkResult => {
    const timingMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;
    const evaluation = req.groundTruthNodes
      ? scoreSetF1([], req.groundTruthNodes)
      : undefined;
    return {
      taskId: req.taskId ?? 'graphwalk-task',
      mode: 'raw-lm-baseline',
      nodeCount: meta.nodeCount,
      edgeCount: meta.edgeCount,
      fewShotSkippedChars: meta.fewShotSkippedChars,
      queryText: meta.queryText,
      loreScriptQuery: '',
      query: null,
      answerNodes: [],
      finalAnswerLine: 'Final Answer: []',
      exploredNodes: 0,
      loreScriptProof: '# Raw LLM Baseline (Huginn offload bypassed — 0% context saved)',
      loreContextCompact: '@LORE_CONTEXT 1',
      rawPromptTokens: meta.rawPromptTokens,
      lmInputTokens: meta.rawPromptTokens,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs,
      fallbackReason,
      ...(evaluation ? { evaluation } : {}),
    };
  };

  if (!req.endpointUrl || !isLoopbackEndpoint(req.endpointUrl)) {
    return baseFail('Raw LLM baseline requires a local loopback endpoint (127.0.0.1 / localhost).');
  }

  try {
    const rawReply = await callLoopbackTextModel({
      endpointUrl: req.endpointUrl,
      modelName: req.modelName,
      apiFormat: req.apiFormat,
      system:
        'You are solving a directed graph traversal problem directly without an external graph engine. ' +
        'Read the edges and operation, and end your response with: Final Answer: [node1, node2, ...]',
      prompt: req.rawPrompt,
      temperature: 0,
    });
    const answerNodes = extractRawLmAnswerNodes(rawReply);
    const evaluation = req.groundTruthNodes
      ? scoreSetF1(answerNodes, req.groundTruthNodes)
      : undefined;
    const timingMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;
    return {
      taskId: req.taskId ?? 'graphwalk-task',
      mode: 'raw-lm-baseline',
      nodeCount: meta.nodeCount,
      edgeCount: meta.edgeCount,
      fewShotSkippedChars: meta.fewShotSkippedChars,
      queryText: meta.queryText,
      loreScriptQuery: '(Raw LLM Baseline — No @QUERY / No Huginn Offload)',
      rawModelReply: rawReply,
      query: null,
      answerNodes,
      finalAnswerLine: `Final Answer: [${answerNodes.join(', ')}]`,
      exploredNodes: 0,
      loreScriptProof: `# Raw LLM Baseline: full ${meta.rawPromptTokens}-token prompt sent directly to LLM context window (0% saved)`,
      loreContextCompact: '@LORE_CONTEXT 1',
      rawPromptTokens: meta.rawPromptTokens,
      lmInputTokens: meta.rawPromptTokens,
      lmOutputTokens: estimateTokenCount(rawReply),
      contextReductionPct: 0,
      timingMs,
      ...(evaluation ? { evaluation } : {}),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return baseFail(`Raw LLM baseline failed (${reason}).`);
  }
}

function formatRecallLabel(query: LoreGraphQuery): string {
  if (query.op === 'parents') return `parents("${query.target}")`;
  if (query.op === 'bfs') return `bfs("${query.start}", depth=${query.depth})`;
  return `path("${query.from}", "${query.to}")`;
}

async function runCognitiveLoopGraphWalk(
  req: NeuroCognitiveGraphWalkRequest,
  graph: DirectedGraphIndex,
  meta: {
    startedAt: number;
    rawPromptTokens: number;
    fewShotSkippedChars: number;
    queryText: string;
  },
): Promise<NeuroCognitiveGraphWalkResult> {
  const cleanQuery = meta.queryText.trim();
  const maxTurns = Math.max(1, Math.min(6, Math.trunc(req.maxCognitiveTurns ?? 4)));
  const maxRecallNodes = Math.max(5, Math.min(100, Math.trunc(req.maxRecallNodesPerQuery ?? 40)));

  if (!req.endpointUrl || !isLoopbackEndpoint(req.endpointUrl)) {
    const reason = !req.endpointUrl
      ? 'Closed-Loop Cognitive Mode requires an active local loopback endpoint.'
      : 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).';
    const timingMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;
    const evaluation = req.groundTruthNodes
      ? scoreSetF1([], req.groundTruthNodes)
      : undefined;
    return {
      taskId: req.taskId ?? 'graphwalk-task',
      mode: 'cognitive-loop-failed',
      nodeCount: graph.nodeCount,
      edgeCount: graph.edgeCount,
      fewShotSkippedChars: meta.fewShotSkippedChars,
      queryText: cleanQuery,
      loreScriptQuery: '',
      query: null,
      answerNodes: [],
      finalAnswerLine: 'Final Answer: []',
      exploredNodes: 0,
      loreScriptProof: '# Cognitive loop requires an active loopback endpoint',
      loreContextCompact: '@LORE_CONTEXT 1',
      rawPromptTokens: meta.rawPromptTokens,
      lmInputTokens: estimateTokenCount(cleanQuery),
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs,
      fallbackReason: reason,
      cognitiveTurns: [],
      totalHuginnRecalls: 0,
      recalledNodeCount: 0,
      hallucinatedNodes: [],
      groundedPct: 100,
      ...(evaluation ? { evaluation } : {}),
    };
  }

  const cleanPromptForParse = cleanQuery.trim();
  const regExprMatch = /\bfinal\s+answer\s*:\s*((?:intersect|union|diff|difference)\s*\([^;\n]+\)|\$r\d+)/i;

  let transcript = `Question: ${cleanPromptForParse}\n`;
  const board = new EpistemicBlackboard();
  let registerSeq = 0;
  const seenQueries = new Set<string>();
  const recalledNodeSet = new Set<string>();
  const turns: CognitiveTurnRecord[] = [];
  const allQueries: LoreGraphQuery[] = [];
  const allProofBlocks: string[] = [];
  let lastCompactContext = '@LORE_CONTEXT 1';
  let totalLmInputTokens = 0;
  let totalLmOutputTokens = 0;
  let totalExploredNodes = 0;
  let finalAnswerNodes: string[] | null = null;
  let lmFinalSynthesis: string | undefined;

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const turnInputTokens = estimateTokenCount(`${COGNITIVE_LOOP_SYSTEM_CONTRACT}\n${transcript}`);
    const dynamicMaxTokens = Math.min(768, 320 + Math.min(40, recalledNodeSet.size) * 8);
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: req.endpointUrl,
        modelName: req.modelName,
        apiFormat: req.apiFormat,
        system: COGNITIVE_LOOP_SYSTEM_CONTRACT,
        prompt: transcript,
        temperature: 0,
        maxTokens: dynamicMaxTokens,
        stop: ['Huginn Recalled:', '\nQuestion:'],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const timingMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;
      const evaluation = req.groundTruthNodes
        ? scoreSetF1([], req.groundTruthNodes)
        : undefined;
      return {
        taskId: req.taskId ?? 'graphwalk-task',
        mode: 'cognitive-loop-failed',
        nodeCount: graph.nodeCount,
        edgeCount: graph.edgeCount,
        fewShotSkippedChars: meta.fewShotSkippedChars,
        queryText: cleanQuery,
        loreScriptQuery: allQueries.map((q) => q.rawLoreScript).join(' ; '),
        ...(turns.length > 0 ? { rawModelReply: transcript } : {}),
        query: allQueries[0] ?? null,
        answerNodes: [],
        finalAnswerLine: 'Final Answer: []',
        exploredNodes: totalExploredNodes,
        loreScriptProof: allProofBlocks.join('\n\n') || '# Cognitive loop loopback call failed',
        loreContextCompact: lastCompactContext,
        rawPromptTokens: meta.rawPromptTokens,
        lmInputTokens: totalLmInputTokens + turnInputTokens,
        lmOutputTokens: totalLmOutputTokens,
        contextReductionPct: 0,
        timingMs,
        fallbackReason: `Cognitive loop loopback error on turn ${turn} (${msg}).`,
        cognitiveTurns: turns,
        totalHuginnRecalls: allQueries.length,
        recalledNodeCount: recalledNodeSet.size,
        hallucinatedNodes: [],
        groundedPct: 100,
        ...(evaluation ? { evaluation } : {}),
      };
    }

    const turnOutputTokens = estimateTokenCount(rawReply);
    totalLmInputTokens += turnInputTokens;
    totalLmOutputTokens += turnOutputTokens;

    const cleanReply = stripReasoningTags(rawReply);
    const directives = parseAllLoreScriptQueryDirectives(cleanReply);
    const regMatch = regExprMatch.exec(cleanReply);
    const hasBracketFinal = /final\s+answer\s*:\s*\[[^\]]*\]/i.test(cleanReply);
    const bareFinalMatch = /\bfinal\s+answer\s*:\s*([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)\.?(?=[ \t]*(?:$|\r?\n))/i.exec(cleanReply);
    const bareGroundedToken =
      !regMatch && !hasBracketFinal && bareFinalMatch && recalledNodeSet.has(bareFinalMatch[1])
        ? bareFinalMatch[1]
        : null;
    const hasFinalAnswer = Boolean(regMatch) || hasBracketFinal || Boolean(bareGroundedToken);

    if (directives.length > 0) {
      const trimmedReply = cleanReply.trim();
      const strippedTail = trimmedReply.replace(/\n?[ \t]*final\s+answer\s*:[\s\S]*$/i, '').trimEnd();
      const cleanReplyForTranscript = strippedTail.length > 0 ? strippedTail : trimmedReply;

      const recalls: CognitiveRecallEvent[] = [];
      const memLines = ['Huginn Recalled:'];
      const allRepeated = directives.every((d) => seenQueries.has(d.rawLoreScript));

      for (const q of directives) {
        const exec = executeLoreGraphQuery(graph, q, { maxProofEdges: req.maxProofEdges });
        const regName = `$r${++registerSeq}`;
        board.bindRegister(regName, exec.answerNodes, {
          producer: 'huginn',
          provenance: q.rawLoreScript,
          tick: turn,
        });
        const shown = exec.answerNodes.slice(0, maxRecallNodes);
        const truncated = exec.answerNodes.length > maxRecallNodes;
        for (const node of exec.answerNodes) {
          recalledNodeSet.add(node);
        }
        seenQueries.add(q.rawLoreScript);
        allQueries.push(q);
        totalExploredNodes += exec.exploredNodes;
        lastCompactContext = exec.loreContextCompact;
        allProofBlocks.push(`# Turn ${turn} Recall (${regName}): ${q.rawLoreScript}\n${exec.loreScriptProof}`);

        recalls.push({
          loreScriptQuery: q.rawLoreScript,
          op: q.op,
          answerNodes: shown,
          totalNodeCount: exec.answerNodes.length,
          truncated,
          exploredNodes: exec.exploredNodes,
          loreScriptProof: exec.loreScriptProof,
          loreContextCompact: exec.loreContextCompact,
        });

        const label = formatRecallLabel(q);
        const truncNote = truncated
          ? `, ... (+${exec.answerNodes.length - shown.length} more, total ${exec.answerNodes.length})`
          : '';
        const bfsHint =
          q.op === 'bfs'
            ? ` (exact depth ${q.depth} set — reply with Final Answer: ${regName})`
            : '';
        memLines.push(`- ${label} => [${shown.join(', ')}${truncNote}] -> ${regName}${bfsHint}`);
      }

      if (allRepeated) {
        memLines.push(
          'Note: You already recalled this query. Query newly discovered nodes or write Final Answer: $r1 or Final Answer: [...] now.',
        );
      }

      const huginnInjectionText = memLines.join('\n');
      transcript += `${cleanReplyForTranscript}\n${huginnInjectionText}\n`;
      turns.push({
        turn,
        lmInputTokens: turnInputTokens,
        lmOutputTokens: turnOutputTokens,
        lmThoughtAndReply: rawReply,
        recalls,
        huginnInjectionText,
        emittedFinalAnswer: false,
      });
      continue;
    }

    if (hasFinalAnswer) {
      if (regMatch) {
        finalAnswerNodes = resolveRegisterExpression(board, regMatch[1].trim());
      } else if (bareGroundedToken) {
        finalAnswerNodes = [bareGroundedToken];
      } else {
        finalAnswerNodes = parseFinalAnswerList(cleanReply);
      }
      lmFinalSynthesis = rawReply;
      transcript += `${rawReply}\n`;
      turns.push({
        turn,
        lmInputTokens: turnInputTokens,
        lmOutputTokens: turnOutputTokens,
        lmThoughtAndReply: rawReply,
        recalls: [],
        emittedFinalAnswer: true,
      });
      break;
    }

    const noticeText =
      registerSeq === 1
        ? 'Huginn Notice: Your exact recall is already in $r1. End your reply now with ONLY: Final Answer: $r1'
        : registerSeq > 1
          ? 'Huginn Notice: End your reply now with ONLY: Final Answer: $r1 (or Final Answer: intersect($r1, $r2) or Final Answer: [...]).'
          : 'Huginn Notice: Emit @QUERY:... to recall graph facts, or end with Final Answer: $r1 or Final Answer: [...].';
    transcript += `${rawReply}\n${noticeText}\n`;
    turns.push({
      turn,
      lmInputTokens: turnInputTokens,
      lmOutputTokens: turnOutputTokens,
      lmThoughtAndReply: rawReply,
      recalls: [],
      huginnInjectionText: noticeText,
      emittedFinalAnswer: false,
    });
  }

  const timingMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;

  if (finalAnswerNodes === null) {
    const evaluation = req.groundTruthNodes
      ? scoreSetF1([], req.groundTruthNodes)
      : undefined;
    return {
      taskId: req.taskId ?? 'graphwalk-task',
      mode: 'cognitive-loop-failed',
      nodeCount: graph.nodeCount,
      edgeCount: graph.edgeCount,
      fewShotSkippedChars: meta.fewShotSkippedChars,
      queryText: cleanQuery,
      loreScriptQuery: allQueries.map((q) => q.rawLoreScript).join(' ; '),
      rawModelReply: transcript,
      query: allQueries[0] ?? null,
      answerNodes: [],
      finalAnswerLine: 'Final Answer: []',
      exploredNodes: totalExploredNodes,
      loreScriptProof: allProofBlocks.join('\n\n') || '# No Huginn recall completed',
      loreContextCompact: lastCompactContext,
      rawPromptTokens: meta.rawPromptTokens,
      lmInputTokens: totalLmInputTokens,
      lmOutputTokens: totalLmOutputTokens,
      contextReductionPct: 0,
      timingMs,
      fallbackReason: `Cognitive loop ended after ${turns.length} turn(s) without Final Answer: [...].`,
      cognitiveTurns: turns,
      totalHuginnRecalls: allQueries.length,
      recalledNodeCount: recalledNodeSet.size,
      hallucinatedNodes: [],
      groundedPct: 100,
      ...(evaluation ? { evaluation } : {}),
    };
  }

  const evaluation = req.groundTruthNodes
    ? scoreSetF1(finalAnswerNodes, req.groundTruthNodes)
    : undefined;
  const hallucinatedNodes = finalAnswerNodes.filter((n) => !recalledNodeSet.has(n));
  const groundedPct =
    finalAnswerNodes.length === 0
      ? 100
      : Math.round(((finalAnswerNodes.length - hallucinatedNodes.length) / finalAnswerNodes.length) * 10000) / 100;
  const usedHuginn = allQueries.length > 0;
  const solved = (!evaluation || evaluation.f1 > 0) && usedHuginn;
  const contextReductionPct = solved
    ? Math.max(0, Math.round((1 - totalLmInputTokens / Math.max(1, meta.rawPromptTokens)) * 10000) / 100)
    : 0;

  return {
    taskId: req.taskId ?? 'graphwalk-task',
    mode: 'cognitive-loop',
    nodeCount: graph.nodeCount,
    edgeCount: graph.edgeCount,
    fewShotSkippedChars: meta.fewShotSkippedChars,
    queryText: cleanQuery,
    loreScriptQuery: allQueries.map((q) => q.rawLoreScript).join(' ; '),
    rawModelReply: transcript,
    query: allQueries[0] ?? null,
    answerNodes: finalAnswerNodes,
    finalAnswerLine: `Final Answer: [${finalAnswerNodes.join(', ')}]`,
    exploredNodes: totalExploredNodes,
    loreScriptProof: allProofBlocks.join('\n\n') || '# No Huginn recall invoked',
    loreContextCompact: lastCompactContext,
    rawPromptTokens: meta.rawPromptTokens,
    lmInputTokens: totalLmInputTokens,
    lmOutputTokens: totalLmOutputTokens,
    contextReductionPct,
    timingMs,
    ...(!usedHuginn
      ? { fallbackReason: 'LM answered without querying Huginn memory (0% context offload credited).' }
      : {}),
    cognitiveTurns: turns,
    totalHuginnRecalls: allQueries.length,
    recalledNodeCount: recalledNodeSet.size,
    hallucinatedNodes,
    groundedPct,
    ...(lmFinalSynthesis !== undefined ? { lmFinalSynthesis } : {}),
    ...(evaluation ? { evaluation } : {}),
  };
}

/**
 * Executes Odin's full Neuro-Cognitive Contextual LM (NCCLM) GraphWalk pipeline:
 * 1) Strips few-shot decoys & separates graph edges from the query
 * 2) Indexes the directed graph in pure `@workspace/core` memory (0 LM tokens spent on edges)
 * 3) Uses the tiny LM (or deterministic fallback) ONLY to translate the tiny query to LoreScript
 * 4) Executes exact Huginn traversal and scores F1 against optional ground truth.
 */
export async function runNeuroCognitiveGraphWalk(
  req: NeuroCognitiveGraphWalkRequest,
): Promise<NeuroCognitiveGraphWalkResult> {
  const startedAt = performance.now();
  const rawPromptTokens = Math.max(1, estimateTokenCount(req.rawPrompt));
  const parts = extractGraphWalkPromptParts(req.rawPrompt);
  const graph = buildDirectedGraphIndex(parts.graphBlock);

  if (req.rawLmBaseline) {
    return runRawLmBaselineWalk(req, {
      startedAt,
      rawPromptTokens,
      nodeCount: graph.nodeCount,
      edgeCount: graph.edgeCount,
      fewShotSkippedChars: parts.fewShotSkippedChars,
      queryText: parts.queryText,
    });
  }

  if (req.cognitiveLoop) {
    return runCognitiveLoopGraphWalk(req, graph, {
      startedAt,
      rawPromptTokens,
      fewShotSkippedChars: parts.fewShotSkippedChars,
      queryText: parts.queryText,
    });
  }

  const translation = await translateQueryWithTinyLm({
    queryText: parts.queryText,
    useLoopbackModel: req.useLoopbackModel,
    strictLmOnly: req.strictLmOnly,
    endpointUrl: req.endpointUrl,
    modelName: req.modelName,
    apiFormat: req.apiFormat,
  });

  if (!translation.query) {
    const timingMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const evaluation = req.groundTruthNodes
      ? scoreSetF1([], req.groundTruthNodes)
      : undefined;
    return {
      taskId: req.taskId ?? 'graphwalk-task',
      mode: translation.mode,
      nodeCount: graph.nodeCount,
      edgeCount: graph.edgeCount,
      fewShotSkippedChars: parts.fewShotSkippedChars,
      queryText: parts.queryText,
      loreScriptQuery: '',
      ...(translation.rawModelReply ? { rawModelReply: translation.rawModelReply } : {}),
      query: null,
      answerNodes: [],
      finalAnswerLine: 'Final Answer: []',
      exploredNodes: 0,
      loreScriptProof: '# Unable to compile graph query',
      loreContextCompact: '@LORE_CONTEXT 1',
      rawPromptTokens,
      lmInputTokens: translation.lmInputTokens,
      lmOutputTokens: translation.lmOutputTokens,
      contextReductionPct: 0,
      timingMs,
      fallbackReason: translation.fallbackReason ?? 'Failed to parse graph query.',
      ...(evaluation ? { evaluation } : {}),
    };
  }

  const execRes = executeLoreGraphQuery(graph, translation.query, {
    maxProofEdges: req.maxProofEdges,
  });

  const timingMs = Math.round((performance.now() - startedAt) * 100) / 100;
  const evaluation = req.groundTruthNodes
    ? scoreSetF1(execRes.answerNodes, req.groundTruthNodes)
    : undefined;
  const solved = !evaluation || evaluation.f1 > 0;
  const contextReductionPct = solved
    ? Math.max(0, Math.round((1 - translation.lmInputTokens / Math.max(1, rawPromptTokens)) * 10000) / 100)
    : 0;

  return {
    taskId: req.taskId ?? 'graphwalk-task',
    mode: translation.mode,
    nodeCount: graph.nodeCount,
    edgeCount: graph.edgeCount,
    fewShotSkippedChars: parts.fewShotSkippedChars,
    queryText: parts.queryText,
    loreScriptQuery: translation.loreScriptQuery,
    ...(translation.rawModelReply ? { rawModelReply: translation.rawModelReply } : {}),
    query: execRes.query,
    answerNodes: execRes.answerNodes,
    finalAnswerLine: execRes.finalAnswerLine,
    exploredNodes: execRes.exploredNodes,
    loreScriptProof: execRes.loreScriptProof,
    loreContextCompact: execRes.loreContextCompact,
    rawPromptTokens,
    lmInputTokens: translation.lmInputTokens,
    lmOutputTokens: translation.lmOutputTokens,
    contextReductionPct,
    timingMs,
    ...(translation.fallbackReason ? { fallbackReason: translation.fallbackReason } : {}),
    ...(evaluation ? { evaluation } : {}),
  };
}

// ── Deterministic-First Hybrid Transducer Pre-Pass ──────────────────────────

export interface ScaffoldDirectionalEdge {
  source: string;
  relation: string;
  target: string;
  direction: 'forward' | 'reverse' | 'bidirectional';
  operator: '>>' | '<<' | '<< >>';
}

export interface DeterministicScaffoldResult {
  directionalEdges: ScaffoldDirectionalEdge[];
  facts: Record<string, string | number | boolean>;
  tbdKeys: string[];
  queryDirectives: string[];
  actionDirectives: string[];
  compactPrompt: string;
}

/**
 * Single-pass deterministic pre-extraction of explicit directional LoreScript edges
 * (`[[A]]>>rel>>[[B]]`, `[[A]]<<rel<<[[B]]`, `[[A]]<<rel>>[[B]]`), `key: value` pairs,
 * `[TBD]` sentinels, and inline `@QUERY` / `@ACT` directives before invoking a local LM.
 * Reduces tiny-model syntax/schema failures by letting the LM fill only unresolved slots.
 */
export function preExtractDeterministicScaffold(prose: string): DeterministicScaffoldResult {
  const directionalEdges: ScaffoldDirectionalEdge[] = [];
  const facts: Record<string, string | number | boolean> = Object.create(null);
  const tbdKeys: string[] = [];
  const queryDirectives: string[] = [];
  const actionDirectives: string[] = [];
  const seenTbd = new Set<string>();

  const len = prose.length;
  let pos = 0;
  while (pos < len) {
    let end = prose.indexOf('\n', pos);
    if (end === -1) end = len;
    const line = prose.slice(pos, end).trim();
    pos = end + 1;
    if (!line) continue;

    // 1. Inline @QUERY and @ACT directives
    if (line.includes('@QUERY:')) {
      const qIdx = line.indexOf('@QUERY:');
      queryDirectives.push(line.slice(qIdx).trim());
    }
    if (line.includes('@ACT:')) {
      const aIdx = line.indexOf('@ACT:');
      actionDirectives.push(line.slice(aIdx).trim());
    }

    // 2. Directional edge syntax: [[A]]>>rel>>[[B]], [[A]]<<rel<<[[B]], [[A]]<<rel>>[[B]]
    const edgeRe = /\[\[([^\]]+)\]\]\s*(>>|<<)([A-Za-z0-9_\- ]+)(>>|<<)\s*\[\[([^\]]+)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = edgeRe.exec(line)) !== null) {
      const leftOp = m[2];
      const rightOp = m[4];
      const direction: ScaffoldDirectionalEdge['direction'] =
        leftOp === '<<' && rightOp === '>>'
          ? 'bidirectional'
          : leftOp === '<<' && rightOp === '<<'
            ? 'reverse'
            : 'forward';
      const operator: ScaffoldDirectionalEdge['operator'] =
        direction === 'bidirectional' ? '<< >>' : direction === 'reverse' ? '<<' : '>>';
      directionalEdges.push({
        source: m[1].trim(),
        relation: m[3].trim(),
        target: m[5].trim(),
        direction,
        operator,
      });
    }

    // 3. Explicit key: value pairs & [TBD] sentinels
    const kvMatch = /^([A-Za-z_][A-Za-z0-9_.\- ]{0,48}):\s*(.+)$/.exec(line);
    if (kvMatch && !line.startsWith('@') && !line.startsWith('http')) {
      const key = kvMatch[1].trim().replace(/\s+/g, '_').toLowerCase();
      const rawVal = kvMatch[2].trim();
      if (/^\[?\s*TBD\s*\]?$/i.test(rawVal) || rawVal.includes('[TBD]')) {
        if (!seenTbd.has(key)) {
          seenTbd.add(key);
          tbdKeys.push(key);
        }
      } else if (/^-?\d+(?:\.\d+)?$/.test(rawVal)) {
        facts[key] = Number(rawVal);
      } else if (/^(true|false)$/i.test(rawVal)) {
        facts[key] = rawVal.toLowerCase() === 'true';
      } else if (rawVal.length <= 160) {
        facts[key] = rawVal;
      }
    } else if (line.includes('[TBD]') && !seenTbd.has('inline_tbd')) {
      seenTbd.add('inline_tbd');
      tbdKeys.push('inline_tbd');
    }
  }

  const lines: string[] = [];
  if (directionalEdges.length > 0) {
    lines.push(
      'EDGES: ' +
        directionalEdges
          .slice(0, 16)
          .map((e) =>
            e.direction === 'bidirectional'
              ? `[[${e.source}]]<<${e.relation}>>[[${e.target}]]`
              : e.direction === 'reverse'
                ? `[[${e.source}]]<<${e.relation}<<[[${e.target}]]`
                : `[[${e.source}]]>>${e.relation}>>[[${e.target}]]`,
          )
          .join('; '),
    );
  }
  const factKeys = Object.keys(facts);
  if (factKeys.length > 0) {
    lines.push('FACTS: ' + factKeys.slice(0, 16).map((k) => `${k}=${facts[k]}`).join(', '));
  }
  if (tbdKeys.length > 0) {
    lines.push('TBD: ' + tbdKeys.join(', '));
  }

  return {
    directionalEdges,
    facts,
    tbdKeys,
    queryDirectives,
    actionDirectives,
    compactPrompt: lines.join('\n'),
  };
}

// ── Pass-2 Implicit Relation Extraction & Demand-Driven Concept Learning ─────

export interface ImplicitExtractionResult {
  mode: 'offline-deterministic' | 'loopback-slm';
  edges: ScaffoldDirectionalEdge[];
  tbdKeys: string[];
  fallbackReason?: string;
}

/**
 * Opt-in Pass-2 structuring helper: asks a local loopback LM (1.5B-3B) to extract implicit
 * directional relationships (`[[A]]>>rel>>[[B]]`) and `[TBD]` gaps from messy prose that
 * deterministic regex/POS missed. Falls back cleanly to Pass-1 scaffold offline.
 */
export async function extractImplicitRelationsWithLoopback(
  prose: string,
  scaffold: DeterministicScaffoldResult,
  options: { endpointUrl?: string; modelName?: string; timeoutMs?: number } = {},
): Promise<ImplicitExtractionResult> {
  const endpointUrl = options.endpointUrl?.trim();
  if (!endpointUrl || !isLoopbackEndpoint(endpointUrl)) {
    return {
      mode: 'offline-deterministic',
      edges: [...scaffold.directionalEdges],
      tbdKeys: [...scaffold.tbdKeys],
      fallbackReason: endpointUrl ? 'Blocked non-loopback endpoint' : 'No loopback endpoint configured',
    };
  }

  const prompt = [
    'Extract implicit entity relationships as LoreScript directional edges.',
    'Use ONLY lines of the form: [[EntityA]]>>relation>>[[EntityB]] or key: [TBD].',
    'Already extracted:',
    scaffold.compactPrompt || '(none)',
    '',
    'Prose:',
    prose.slice(0, 3000),
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const resp = await fetch(endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.modelName || 'qwen2.5:1.5b',
        prompt,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        mode: 'offline-deterministic',
        edges: [...scaffold.directionalEdges],
        tbdKeys: [...scaffold.tbdKeys],
        fallbackReason: `HTTP ${resp.status}`,
      };
    }
    const data = (await resp.json()) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
    const text = String(data.response ?? data.choices?.[0]?.message?.content ?? '');
    const lmScaffold = preExtractDeterministicScaffold(text);

    // Merge Pass-1 and Pass-2 edges without duplicates
    const seen = new Set(scaffold.directionalEdges.map((e) => `${e.source}|${e.relation}|${e.target}|${e.direction}`.toLowerCase()));
    const mergedEdges = [...scaffold.directionalEdges];
    for (const e of lmScaffold.directionalEdges) {
      const k = `${e.source}|${e.relation}|${e.target}|${e.direction}`.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        mergedEdges.push(e);
      }
    }
    const mergedTbd = Array.from(new Set([...scaffold.tbdKeys, ...lmScaffold.tbdKeys]));
    return { mode: 'loopback-slm', edges: mergedEdges, tbdKeys: mergedTbd };
  } catch (err) {
    return {
      mode: 'offline-deterministic',
      edges: [...scaffold.directionalEdges],
      tbdKeys: [...scaffold.tbdKeys],
      fallbackReason: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface LearnedConceptResult {
  term: string;
  status: 'already_known' | 'learned_and_committed' | 'rejected_by_verifier' | 'queued_tbd_offline';
  mode: 'yggdrasil-cache' | 'loopback-slm' | 'offline-manual-candidate' | 'offline-tbd';
  synsetId?: string;
  hypernym?: string;
  definition?: string;
  meronyms?: string[];
  violations?: string[];
  sftRecord?: {
    id: string;
    format: 'sft';
    source: 'yggdrasil_learning';
    system: string;
    prompt: string;
    chosen: string;
    metadata: Record<string, unknown>;
  };
}

/**
 * Demand-Driven Self-Teaching Loop ("give Odin the word `apple` -> ask local LM -> verify -> commit to Yggdrasil -> emit SFT record").
 * Never hallucinates definitions offline: if no loopback LM or manual candidate is provided, returns `queued_tbd_offline`.
 */
export async function learnUnknownConceptLoop(
  rawTerm: string,
  options: {
    contextProse?: string;
    endpointUrl?: string;
    modelName?: string;
    manualCandidate?: {
      pos?: 'noun' | 'verb' | 'adj' | 'adv';
      hypernym: string;
      definition: string;
      meronyms?: string[];
      synonyms?: string[];
    };
    timeoutMs?: number;
  } = {},
): Promise<LearnedConceptResult> {
  const term = rawTerm.trim().toLowerCase();
  const lexicon = getDefaultYggdrasilLexicon();
  const gap = lexicon.detectLexicalKnowledgeGap(term);
  if (!gap.isGap) {
    const existing = lexicon.lookupSynsetsForWord(term);
    return {
      term,
      status: 'already_known',
      mode: 'yggdrasil-cache',
      synsetId: existing[0]?.id,
    };
  }

  let candidate = options.manualCandidate ?? null;
  let mode: LearnedConceptResult['mode'] = candidate ? 'offline-manual-candidate' : 'offline-tbd';

  if (!candidate && options.endpointUrl && isLoopbackEndpoint(options.endpointUrl)) {
    const prompt = [
      `Define the English concept "${term}" strictly as compact JSON with keys:`,
      '{"pos":"noun","hypernym":"<one-word known parent category e.g. fruit, animal, tool, place, concept>","definition":"<one concise sentence>","meronyms":["part1","part2"],"synonyms":["syn1"]}',
      options.contextProse ? `Context: ${options.contextProse.slice(0, 400)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    try {
      const resp = await fetch(options.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: options.modelName || 'qwen2.5:1.5b',
          prompt,
          stream: false,
        }),
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
        const raw = String(data.response ?? data.choices?.[0]?.message?.content ?? '');
        const jsonMatch = /\{[\s\S]*\}/.exec(raw);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as {
            pos?: 'noun' | 'verb' | 'adj' | 'adv';
            hypernym?: string;
            definition?: string;
            meronyms?: string[];
            synonyms?: string[];
          };
          if (parsed.hypernym && parsed.definition) {
            candidate = {
              pos: parsed.pos ?? 'noun',
              hypernym: String(parsed.hypernym).trim().toLowerCase(),
              definition: String(parsed.definition).trim(),
              meronyms: Array.isArray(parsed.meronyms) ? parsed.meronyms.map((m) => String(m).trim().toLowerCase()).filter(Boolean) : [],
              synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms.map((s) => String(s).trim().toLowerCase()).filter(Boolean) : [],
            };
            mode = 'loopback-slm';
          }
        }
      }
    } catch {
      // Fall through cleanly to queued_tbd_offline
    } finally {
      clearTimeout(timer);
    }
  }

  if (!candidate) {
    return {
      term,
      status: 'queued_tbd_offline',
      mode: 'offline-tbd',
    };
  }

  const posMap: Record<string, 'NOUN' | 'VERB' | 'ADJ' | 'ADV'> = {
    noun: 'NOUN',
    verb: 'VERB',
    adj: 'ADJ',
    adv: 'ADV',
  };
  const pos = posMap[(candidate.pos ?? 'noun').toLowerCase()] ?? 'NOUN';
  const hypernymLookup = lexicon.lookupSynsetsForWord(candidate.hypernym);
  const parentSynsetId = hypernymLookup[0]?.id ?? 'entity.n.01';

  const proposal = {
    lemma: term,
    pos,
    gloss: candidate.definition,
    hypernymId: parentSynsetId,
    meronymParts: candidate.meronyms ?? [],
    synonyms: candidate.synonyms ?? [],
    actor: mode === 'loopback-slm' ? 'loopback:slm' : 'user:manual',
    rationale: `Demand-driven concept learning (${mode})`,
  };

  const commitRes = lexicon.commitLexicalProposal(proposal);
  if (!commitRes.evaluation.ok || !commitRes.committedSynset) {
    return {
      term,
      status: 'rejected_by_verifier',
      mode,
      hypernym: candidate.hypernym,
      definition: candidate.definition,
      violations: commitRes.evaluation.reasons,
    };
  }

  const synsetId = commitRes.committedSynset.id;

  const sftRecord = {
    id: `sft-lex-${term}`,
    format: 'sft' as const,
    source: 'yggdrasil_learning' as const,
    system: 'Odin Yggdrasil Lexical Transducer: emit verified hypernym, definition, and meronyms for unknown concepts.',
    prompt: `Define unknown concept "${term}" for Yggdrasil lexical graph.`,
    chosen: JSON.stringify({
      word: term,
      pos,
      hypernym: candidate.hypernym,
      parentSynsetId,
      definition: candidate.definition,
      meronyms: candidate.meronyms ?? [],
    }),
    metadata: { term, synsetId, parentSynsetId, mode },
  };

  return {
    term,
    status: 'learned_and_committed',
    mode,
    synsetId,
    hypernym: candidate.hypernym,
    definition: candidate.definition,
    meronyms: candidate.meronyms ?? [],
    sftRecord,
  };
}
