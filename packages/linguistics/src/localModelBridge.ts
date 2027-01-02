// @target: /packages/linguistics/src/localModelBridge.ts [new file] | @lang: typescript | @theory: Distributed Systems & Security
// @intent: Provide an optional strictly loopback-only (127.0.0.1 / localhost) local SLM connector with deterministic Tracery offline fallback.

import {
  ALL_NINE_LEXICAL_POS,
  EpistemicBlackboard,
  buildDirectedGraphIndex,
  classifyEntitySig,
  defaultRootSynsetForPos,
  deriveWriteBoundarySourceFamilyId,
  evaluateColibriGuardrails,
  executeLoreGraphQuery,
  extractGraphWalkPromptParts,
  getDefaultYggdrasilLexicon,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  normalizeLexicalPos,
  parseAllLoreScriptQueryDirectives,
  parseFinalAnswerList,
  parseGraphWalkQuery,
  parseLoreScriptQueryDirective,
  quantizeUnitScoreToMilliInt,
  resolveRegisterExpression,
  scoreSetF1,
  type ColibriGuardrailDecision,
  type ColibriKvPrecision,
  type ColibriModelResidency,
  type ColibriPassKind,
  type ColibriQueueClass,
  type ColibriRequestPolicyInput,
  type ColibriSealBoundary,
  type DirectedGraphIndex,
  type LexicalPos,
  type LexicalSynsetNode,
  type LoreGraphQuery,
  type MissingTemplateFieldGap,
  type SetF1Score,
  type SynsetEnrichmentGap,
} from '@workspace/core';
import { estimateTokenCount } from './tokenMetrics';
import { synthesizeGroundedResponse, type GroundedSynthesisInput } from './bragiEngine';
import {
  composeDeterministicCompoundGloss,
  isCircularCompoundGloss,
  type CompoundConceptCandidate,
  type CompoundConceptSynthesisResult,
} from './sagaCompounds';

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
    if (parsed.username || parsed.password) {
      return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export async function loopbackFetch(rawUrl: string, init: RequestInit = {}): Promise<Response> {
  if (!isLoopbackEndpoint(rawUrl)) {
    throw new Error('Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).');
  }
  return fetch(rawUrl, {
    ...init,
    redirect: 'error',
  });
}

export type {
  ColibriGuardrailDecision,
  ColibriKvPrecision,
  ColibriModelResidency,
  ColibriPassKind,
  ColibriQueueClass,
  ColibriRequestPolicyInput,
  ColibriSealBoundary,
};

export class ColibriGuardrailError extends Error {
  public readonly code = 'COLIBRI_GUARDRAIL_BLOCKED';
  public readonly decision: ColibriGuardrailDecision;

  public constructor(decision: ColibriGuardrailDecision) {
    super(`Blocked by Colibri guardrails: ${decision.violations.join(', ') || 'policy_violation'}`);
    this.name = 'ColibriGuardrailError';
    this.decision = decision;
  }
}

export interface AppliedColibriGuardrails {
  readonly decision: ColibriGuardrailDecision;
  readonly headers: Readonly<Record<string, string>>;
  readonly effectiveLockPriority: LoopbackLmPriority | undefined;
  readonly queueClass: ColibriQueueClass;
}

/**
 * Evaluates Colibri / KV-cache policy guardrails when configured on a loopback request.
 * Returns `null` when `colibri` is omitted so non-Colibri requests stay completely unchanged.
 */
export function applyColibriRequestGuardrails(
  colibri?: ColibriRequestPolicyInput,
): AppliedColibriGuardrails | null {
  if (!colibri) return null;
  const decision = evaluateColibriGuardrails(colibri);
  return {
    decision,
    headers: {
      'X-Coli-Kv-Share': decision.envOverrides.COLI_KV_SHARE,
      'X-Coli-Kv-Precision': decision.envOverrides.COLI_KV_PRECISION,
      'X-Coli-Kv-Partition': decision.kvPartitionKey,
      'X-Odin-Colibri-Queue': decision.effectiveQueue,
    },
    effectiveLockPriority:
      decision.effectiveQueue === 'async_batch_cold' ? 'passive' : undefined,
    queueClass: decision.effectiveQueue,
  };
}

// ── Global Loopback LM Single-Flight Mutex & Priority FIFO Queue ──────────────

export type LoopbackLmPriority = 'high' | 'normal' | 'passive';

export interface LoopbackLmLockMeta {
  source: string;
  label: string;
  priority?: LoopbackLmPriority;
  queueClass?: ColibriQueueClass;
}

export interface LoopbackLmMutexStatus {
  inFlight: boolean;
  activeSource: string | null;
  activeLabel: string | null;
  activeQueueClass: ColibriQueueClass | null;
  startedAt: number | null;
  queueDepth: number;
  queuedItems: Array<{
    id: string;
    source: string;
    label: string;
    priority: LoopbackLmPriority;
    queueClass: ColibriQueueClass;
  }>;
  totalCompleted: number;
  maxConcurrentObserved: number;
  lastError: string | null;
}

interface LoopbackQueueWaiter {
  id: string;
  source: string;
  label: string;
  priority: LoopbackLmPriority;
  queueClass: ColibriQueueClass;
  priorityRank: number;
  enqueuedSeq: number;
  grant: () => void;
}

const PRIORITY_RANK: Record<LoopbackLmPriority, number> = {
  high: 3,
  normal: 2,
  passive: 1,
};

const loopbackMutexState = {
  inFlight: false,
  activeCount: 0,
  maxConcurrentObserved: 0,
  activeSource: null as string | null,
  activeLabel: null as string | null,
  activeQueueClass: null as ColibriQueueClass | null,
  startedAt: null as number | null,
  seqCounter: 0,
  totalCompleted: 0,
  lastError: null as string | null,
  waiters: [] as LoopbackQueueWaiter[],
};

export function getLoopbackLmMutexStatus(): LoopbackLmMutexStatus {
  return {
    inFlight: loopbackMutexState.inFlight,
    activeSource: loopbackMutexState.activeSource,
    activeLabel: loopbackMutexState.activeLabel,
    activeQueueClass: loopbackMutexState.activeQueueClass,
    startedAt: loopbackMutexState.startedAt,
    queueDepth: loopbackMutexState.waiters.length,
    queuedItems: loopbackMutexState.waiters.slice(0, 12).map((w) => ({
      id: w.id,
      source: w.source,
      label: w.label,
      priority: w.priority,
      queueClass: w.queueClass,
    })),
    totalCompleted: loopbackMutexState.totalCompleted,
    maxConcurrentObserved: loopbackMutexState.maxConcurrentObserved,
    lastError: loopbackMutexState.lastError,
  };
}

/**
 * Serializes all local loopback LM requests through a single-flight priority FIFO lock
 * so two LM requests can never fire concurrently against Ollama or OpenAI-compat servers.
 */
export async function withLoopbackLmLock<T>(
  meta: LoopbackLmLockMeta,
  fn: () => Promise<T>,
): Promise<T> {
  const priority: LoopbackLmPriority = meta.priority ?? 'normal';
  const queueClass: ColibriQueueClass = meta.queueClass ?? 'interactive_hot';
  const seq = (loopbackMutexState.seqCounter += 1);
  const id = `lm-lock-${seq}`;

  if (loopbackMutexState.inFlight) {
    await new Promise<void>((resolve) => {
      loopbackMutexState.waiters.push({
        id,
        source: meta.source,
        label: meta.label,
        priority,
        queueClass,
        priorityRank: PRIORITY_RANK[priority] ?? PRIORITY_RANK.normal,
        enqueuedSeq: seq,
        grant: resolve,
      });
      loopbackMutexState.waiters.sort(
        (a, b) => b.priorityRank - a.priorityRank || a.enqueuedSeq - b.enqueuedSeq,
      );
    });
  }

  loopbackMutexState.inFlight = true;
  loopbackMutexState.activeCount += 1;
  if (loopbackMutexState.activeCount > loopbackMutexState.maxConcurrentObserved) {
    loopbackMutexState.maxConcurrentObserved = loopbackMutexState.activeCount;
  }
  loopbackMutexState.activeSource = meta.source;
  loopbackMutexState.activeLabel = meta.label;
  loopbackMutexState.activeQueueClass = queueClass;
  loopbackMutexState.startedAt = Date.now();

  try {
    return await fn();
  } catch (err) {
    loopbackMutexState.lastError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    loopbackMutexState.activeCount = Math.max(0, loopbackMutexState.activeCount - 1);
    loopbackMutexState.totalCompleted += 1;
    const nextWaiter = loopbackMutexState.waiters.shift();
    if (nextWaiter) {
      nextWaiter.grant();
    } else {
      loopbackMutexState.inFlight = false;
      loopbackMutexState.activeSource = null;
      loopbackMutexState.activeLabel = null;
      loopbackMutexState.activeQueueClass = null;
      loopbackMutexState.startedAt = null;
    }
  }
}

export interface LocalModelSynthesisRequest extends GroundedSynthesisInput {
  focalTitle?: string;
  useLoopbackModel?: boolean;
  endpointUrl?: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
  userPrompt?: string;
  systemContract?: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  conversationalMode?: boolean;
  toolSummary?: string;
  userProfileContext?: string;
  timeoutMs?: number;
  lockPriority?: LoopbackLmPriority;
  colibri?: ColibriRequestPolicyInput;
}

export interface LocalModelSynthesisResult {
  mode: 'offline-tracery' | 'loopback-slm';
  prose: string;
  endpoint?: string;
  fallbackReason?: string;
  usedSymbols: string[];
  colibriDecision?: ColibriGuardrailDecision;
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

  const colibriGuard = applyColibriRequestGuardrails(req.colibri);
  if (colibriGuard && !colibriGuard.decision.allowed) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: `Blocked by Colibri guardrails: ${colibriGuard.decision.violations.join(', ')}`,
      colibriDecision: colibriGuard.decision,
    };
  }

  const systemText = req.systemContract ?? 'Chronicler bound strictly to @LORE_CONTEXT 1 facts and plan outcomes.';
  const historyMsgs = Array.isArray(req.conversationHistory)
    ? req.conversationHistory
      .filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim())
      .slice(-6)
      .map((t) => ({ role: t.role, content: t.content.trim().slice(0, 320) }))
    : [];
  const profileHeader = req.userProfileContext
    ? `USER PROFILE (the human speaking to you, NOT your own name):\n${req.userProfileContext}\n\n`
    : '';
  const baseUserText = req.toolSummary && req.userPrompt
    ? `${profileHeader}VERIFIED TOOL OUTPUT:\n${req.toolSummary}\n\nUser: ${req.userPrompt}\nSummarize the verified result concisely in 1-3 plain sentences as Odin without inventing extra facts or raw IDs:`
    : req.conversationalMode && req.userPrompt
      ? `${profileHeader}${req.loreContextText ? `${req.loreContextText}\n\n` : ''}User: ${req.userPrompt}\nRespond naturally and concisely as Odin without fabricating vault facts:`
      : req.userPrompt
        ? `${profileHeader}${req.loreContextText}\n\nUser Question: ${req.userPrompt}\nAnswer concisely using ONLY the grounded facts above:`
        : `${req.loreContextText}\n\n#VERIFIED_PLAN: ${(req.planSteps ?? []).join(' -> ')}\n#SEEDED_DRAFT: ${traceryResult.text}\nRewrite in one tight sentence preserving exact facts:`;
  const ollamaHistoryBlock =
    historyMsgs.length > 0
      ? `RECENT CONVERSATION:\n${historyMsgs.map((m) => `${m.role === 'user' ? 'User' : 'Odin'}: ${m.content}`).join('\n')}\n\n`
      : '';
  const ollamaPromptText = `${ollamaHistoryBlock}${baseUserText}`;
  const isOpenAi = req.apiFormat === 'openai-compat' || req.endpointUrl.includes('/chat/completions');
  const endpointUrl = req.endpointUrl;
  const temperature = req.conversationalMode ? 0.45 : 0.2;

  try {
    return await withLoopbackLmLock(
      {
        source: 'tracery-synthesis',
        label: req.focalTitle || 'synthesis',
        priority: colibriGuard?.effectiveLockPriority ?? req.lockPriority ?? 'high',
        ...(colibriGuard ? { queueClass: colibriGuard.queueClass } : {}),
      },
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 120_000);
        try {
          const res = await loopbackFetch(endpointUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(colibriGuard ? colibriGuard.headers : {}),
            },
            body: JSON.stringify(
              isOpenAi
                ? {
                  model: req.modelName ?? 'qwen2.5:0.5b',
                  temperature,
                  max_tokens: 320,
                  messages: [
                    { role: 'system', content: systemText },
                    ...historyMsgs,
                    { role: 'user', content: baseUserText },
                  ],
                }
                : {
                  model: req.modelName ?? 'qwen2.5:0.5b',
                  stream: false,
                  system: systemText,
                  prompt: ollamaPromptText,
                  options: {
                    temperature,
                    repeat_penalty: 1.15,
                    num_predict: 320,
                    stop: ['\nUser:', '\nHuman:', '<|im_end|>'],
                  },
                },
            ),
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const payload = (await res.json()) as {
            response?: string;
            text?: string;
            choices?: Array<{ message?: { content?: string } }>;
          };
          const prose = String(payload.response ?? payload.text ?? payload.choices?.[0]?.message?.content ?? '').trim();
          if (!prose) {
            throw new Error('Empty loopback model response');
          }
          return {
            mode: 'loopback-slm' as const,
            prose,
            endpoint: endpointUrl,
            usedSymbols: traceryResult.usedSymbols,
            ...(colibriGuard ? { colibriDecision: colibriGuard.decision } : {}),
          };
        } finally {
          clearTimeout(timer);
        }
      },
    );
  } catch (err) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: `Loopback SLM unavailable (${err instanceof Error ? err.message : String(err)}); used deterministic fallback.`,
      ...(colibriGuard ? { colibriDecision: colibriGuard.decision } : {}),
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
  colibri?: ColibriRequestPolicyInput;
  onColibriDecision?: (decision: ColibriGuardrailDecision) => void;
  lockPriority?: LoopbackLmPriority;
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
    const res = await loopbackFetch(probeUrl, {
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
  const colibriGuard = applyColibriRequestGuardrails(req.colibri);
  if (colibriGuard) {
    req.onColibriDecision?.(colibriGuard.decision);
    if (!colibriGuard.decision.allowed) {
      throw new ColibriGuardrailError(colibriGuard.decision);
    }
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

  return withLoopbackLmLock(
    {
      source: 'text-model',
      label: req.modelName ?? 'qwen2.5:0.5b',
      priority: colibriGuard?.effectiveLockPriority ?? req.lockPriority ?? 'normal',
      ...(colibriGuard ? { queueClass: colibriGuard.queueClass } : {}),
    },
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);
      try {
        const res = await loopbackFetch(req.endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(colibriGuard ? colibriGuard.headers : {}),
          },
          body: JSON.stringify(body),
          signal: controller.signal,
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
            } catch { }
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
      } finally {
        clearTimeout(timer);
      }
    },
  );
}

export interface TinyLmQueryTranslationRequest {
  queryText: string;
  useLoopbackModel?: boolean;
  strictLmOnly?: boolean;
  endpointUrl?: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
  colibri?: ColibriRequestPolicyInput;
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
      ...(req.colibri ? { colibri: req.colibri } : {}),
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
  options: {
    endpointUrl?: string;
    modelName?: string;
    apiFormat?: LoopbackApiFormat;
    timeoutMs?: number;
    colibri?: ColibriRequestPolicyInput;
  } = {},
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

  const colibriGuard = applyColibriRequestGuardrails(options.colibri);
  if (colibriGuard && !colibriGuard.decision.allowed) {
    return {
      mode: 'offline-deterministic',
      edges: [...scaffold.directionalEdges],
      tbdKeys: [...scaffold.tbdKeys],
      fallbackReason: `Blocked by Colibri guardrails: ${colibriGuard.decision.violations.join(', ')}`,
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

  const isOpenAi = options.apiFormat === 'openai-compat' || endpointUrl.includes('/chat/completions');
  try {
    const result = await withLoopbackLmLock(
      {
        source: 'pass2-extract',
        label: 'implicit-relations',
        priority: colibriGuard?.effectiveLockPriority ?? 'normal',
        ...(colibriGuard ? { queueClass: colibriGuard.queueClass } : {}),
      },
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
        try {
          const resp = await loopbackFetch(endpointUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(colibriGuard ? colibriGuard.headers : {}),
            },
            body: JSON.stringify(
              isOpenAi
                ? {
                  model: options.modelName || 'qwen2.5:0.5b',
                  messages: [{ role: 'user', content: prompt }],
                }
                : {
                  model: options.modelName || 'qwen2.5:0.5b',
                  prompt,
                  stream: false,
                },
            ),
            signal: controller.signal,
          });
          if (!resp.ok) {
            return { ok: false as const, status: resp.status };
          }
          const data = (await resp.json()) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
          return { ok: true as const, data };
        } finally {
          clearTimeout(timer);
        }
      },
    );
    if (!result.ok) {
      return {
        mode: 'offline-deterministic',
        edges: [...scaffold.directionalEdges],
        tbdKeys: [...scaffold.tbdKeys],
        fallbackReason: `HTTP ${result.status}`,
      };
    }
    const text = String(result.data.response ?? result.data.choices?.[0]?.message?.content ?? '');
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
  }
}

export interface LearnedConceptResult {
  term: string;
  status: 'already_known' | 'learned_and_committed' | 'staged_for_review' | 'rejected_by_verifier' | 'queued_tbd_offline';
  mode: 'yggdrasil-cache' | 'inward-memory' | 'loopback-slm' | 'offline-manual-candidate' | 'offline-tbd';
  groundedInVault?: boolean;
  knowledgeSource?: 'yggdrasil' | 'vault_memory' | 'vault_passages_lm' | 'outside_knowledge' | 'manual' | 'none';
  inwardMentionCount?: number;
  inwardMentionIds?: string[];
  pos?: LexicalPos;
  synsetId?: string;
  sig?: string;
  hypernym?: string;
  definition?: string;
  meronyms?: string[];
  synonyms?: string[];
  tags?: string[];
  contextCueTags?: string[];
  sourceFamilyId?: string;
  lexicalStatus?: 'seed' | 'tbd' | 'provisional' | 'verified' | 'contested';
  violations?: string[];
  errorReason?: string;
  telemetry?: {
    latencyMs: number;
    prompt: string;
    rawResponse: string;
    rejectionCategory?: LoopbackRejectionCategory;
  };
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

export type LoopbackRejectionCategory =
  | 'context_bleed'
  | 'corrupted_script'
  | 'circular_or_low_info'
  | 'meta_placeholder'
  | 'echo_definition'
  | 'non_json'
  | 'no_distinct_meronyms'
  | 'reserved_term'
  | 'structural_evaluation'
  | 'transport_error'
  | 'unknown_or_blank';

export interface LoopbackTransducerTelemetryEvent {
  id: string;
  timestamp: string;
  source: 'learn_concept' | 'learn_compound' | 'synset_enrichment' | 'sig_template_field' | 'tracery_synthesis';
  target: string;
  model: string;
  mode: string;
  latencyMs: number;
  prompt: string;
  rawResponse: string;
  parsedCandidate?: Record<string, unknown> | null;
  outcome: 'accepted' | 'staged' | 'rejected_by_verifier' | 'unresolved' | 'transport_error';
  rejectionCategory?: LoopbackRejectionCategory;
  violations?: string[];
  errorReason?: string;
  metadata?: Record<string, unknown>;
}

const transducerTelemetryBuffer: LoopbackTransducerTelemetryEvent[] = [];
let transducerTelemetrySeq = 0;
let transducerTelemetryListener: ((event: LoopbackTransducerTelemetryEvent) => void) | null = null;

export function setLoopbackTransducerTelemetryListener(
  listener: ((event: LoopbackTransducerTelemetryEvent) => void) | null,
): void {
  transducerTelemetryListener = listener;
}

export function getRecentLoopbackTransducerTelemetry(): LoopbackTransducerTelemetryEvent[] {
  return [...transducerTelemetryBuffer];
}

function emitLoopbackTransducerTelemetry(
  event: Omit<LoopbackTransducerTelemetryEvent, 'id' | 'timestamp'>,
): LoopbackTransducerTelemetryEvent {
  const full: LoopbackTransducerTelemetryEvent = {
    id: `lmt-${Date.now().toString(36)}-${(transducerTelemetrySeq += 1)}`,
    timestamp: new Date().toISOString(),
    ...event,
  };
  transducerTelemetryBuffer.unshift(full);
  if (transducerTelemetryBuffer.length > 150) {
    transducerTelemetryBuffer.length = 150;
  }
  if (transducerTelemetryListener) {
    try {
      transducerTelemetryListener(full);
    } catch {
      // Never let telemetry observer break LM execution
    }
  }
  return full;
}

const HYPERNYM_STOPWORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'with', 'one',
  'and', 'or', 'but', 'nor', 'yet', 'so', 'by', 'at', 'from', 'as', 'into', 'onto',
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'that', 'this', 'these', 'those', 'it', 'its', 'they', 'them', 'their', 'we', 'he', 'she', 'who', 'which', 'what',
  'about', 'over', 'under', 'through', 'between', 'without', 'within', 'above', 'below', 'near',
  'each', 'every', 'some', 'any', 'both', 'few', 'many', 'more', 'most', 'very', 'also', 'just', 'then', 'than',
  'type', 'types', 'kind', 'kinds', 'sort', 'sorts', 'form', 'forms',
  'item', 'items', 'thing', 'things', 'word', 'words', 'category', 'categories', 'concept', 'concepts',
  'broad', 'single', 'parent', 'noun', 'verb', 'adj', 'adv', 'adp', 'prep', 'pron', 'conj', 'det', 'intj', 'english',
  'mexican', 'american', 'italian', 'traditional', 'popular', 'common',
  'small', 'large', 'short', 'long', 'simple', 'general', 'basic',
  'physical', 'edible', 'wheeled', 'street', 'fast',
]);

const CLOSED_CLASS_HYPERNYM_POS = new Set<LexicalPos>(['PRON', 'ADP', 'CONJ', 'DET', 'INTJ', 'ADV']);

const META_NOISE_MERONYMS = new Set([
  'noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'interjection',
  'word', 'words', 'type', 'kind', 'sort', 'form', 'phase', 'component', 'element', 'concept', 'category',
  'object', 'objects', 'thing', 'things', 'item', 'items', 'sense', 'term', 'entity', 'entities',
  'taxon', 'species', 'organism', 'classification', 'part', 'parts', 'subpart', 'subcomponent',
]);

/**
 * Strips stray 0.5B BPE token-boundary Latin-Extended prefix artifacts (e.g. `ļŗa contrast...` -> `a contrast...`)
 * when they immediately precede a clean ASCII English word at a clause boundary.
 */
export function stripBpeGlitchPrefixes(text: string): string {
  const s = String(text ?? '').trim();
  if (!s) return '';
  return s
    .replace(/(^|[.!?]\s+)[\u0080-\u024F]{1,4}(?=[A-Za-z]{1,15}\b)/g, '$1')
    .trim();
}

/**
 * Detects CJK/Cyrillic/Arabic/Hangul/Latin-Extended BPE leakage, replacement glyphs, control chars,
 * or stray non-ASCII leading diacritic corruption (e.g. `ļ Water...`, `ļŗa contrast`) in English glosses.
 */
export function hasCorruptedOrForeignScript(text: string): boolean {
  const s = String(text ?? '').trim();
  if (!s) return false;
  if (/[\uFFFD\x00-\x08\x0B\x0C\x0E-\x1F]/.test(s)) return true;
  if (/[\u0100-\u024F\u0370-\u1FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(s)) {
    return true;
  }
  if (/^[^\x20-\x7E]\s*[A-Za-z]{2,}/.test(s)) return true;
  return false;
}

function inferPosFromGlossIfClashing(pos: LexicalPos, gloss: string): LexicalPos {
  if (pos !== 'NOUN') return pos;
  const g = String(gloss ?? '').trim();
  if (/^(?:a|an|the)?\s*verb\s+(?:that|which|used|describing)\b/i.test(g) || /\bis\s+a\s+verb\b/i.test(g)) {
    return 'VERB';
  }
  if (
    /^(?:a|an|the)?\s*adjective\s+(?:that|which|used|describing)\b/i.test(g) ||
    /^(?:having|capable\s+of|characterized\s+by|relating\s+to|pertaining\s+to|marked\s+by|belonging\s+to)\b/i.test(g)
  ) {
    return 'ADJ';
  }
  if (/^(?:a|an|the)?\s*adverb\s+(?:that|which|used)\b/i.test(g) || /^in\s+(?:a|an)\s+[a-z-]+\s+manner\b/i.test(g)) {
    return 'ADV';
  }
  return pos;
}

export function sanitizeContextForPrompt(raw?: string): string {
  if (!raw) return '';
  const text = String(raw)
    .replace(/^(?:Seed|Card)\s+["'][^"']*["']\s*(?:\([^)]*\))?\s*:\s*/i, '')
    .replace(/\s*\((?:usage|context)\s*:\s*[^)]+\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 240);
}

/**
 * Extracts 2-5 non-copyable domain cue keywords (plus the usage headword if present)
 * from raw context prose so 0.5B models receive sense disambiguation cues without
 * copying the usage sentence verbatim as the target word's definition.
 */
export function extractContextDomainHints(term: string, rawContext?: string): string[] {
  if (!rawContext) return [];
  const cleanTerm = term.trim().toLowerCase();
  const selfForms = new Set([
    cleanTerm,
    `${cleanTerm}s`,
    `${cleanTerm}es`,
    `${cleanTerm}ed`,
    `${cleanTerm}ing`,
    `${cleanTerm}ly`,
  ]);
  const hints: string[] = [];
  const seen = new Set<string>();
  const usageMatch = /\((?:usage|context)\s*:\s*([a-zA-Z0-9_-]+)\)/i.exec(rawContext);
  if (usageMatch && usageMatch[1]) {
    const u = usageMatch[1].trim().toLowerCase();
    if (u.length >= 2 && !selfForms.has(u) && !GLOSS_FILLER_STOPWORDS.has(u)) {
      seen.add(u);
      hints.push(u);
    }
  }
  const cleanSent = sanitizeContextForPrompt(rawContext);
  const words = cleanSent
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !selfForms.has(w) && !GLOSS_FILLER_STOPWORDS.has(w) && !HYPERNYM_STOPWORDS.has(w));
  for (const w of words) {
    if (!seen.has(w)) {
      seen.add(w);
      hints.push(w);
      if (hints.length >= 4) break;
    }
  }
  return hints;
}

const GLOSS_FILLER_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'being', 'been',
  'of', 'in', 'on', 'to', 'for', 'with', 'by', 'at', 'as', 'or', 'and',
  'that', 'which', 'who', 'this', 'these', 'those', 'it', 'its',
  'type', 'kind', 'form', 'style', 'sort', 'means', 'refers', 'something',
  'thing', 'one', 'used', 'having',
]);

export function isMetaPlaceholderGloss(defText: string): boolean {
  const clean = String(defText ?? '').trim();
  if (!clean) return false;
  if (/^\.{2,}\s*/.test(clean)) return true;
  if (/^(?:a|an|the)?\s*(?:noun|verb|adjective|adverb|pronoun|preposition|conjunction|determiner|interjection|word|term)\s+(?:or\s+\w+\s+)?that\s+represents\b/i.test(clean)) {
    return true;
  }
  if (/^(?:a|an|the)?\s*component\s*(?:\/|or)\s*phase\s+of\b/i.test(clean)) return true;
  if (/^(?:a|an|the)?\s*taxonomic\s+category\b/i.test(clean)) return true;
  if (/^(?:a|an|the)?\s*unlinked\s+reference\b/i.test(clean)) return true;
  if (/^\[?[A-Z]{2,5}\]?\s+is\s+(?:an?\s+)?unlinked\s+reference\b/i.test(clean)) return true;
  if (/@(?:lore_context|query|concept|act|task|method)\b|\b(?:odin\s+core|anchored\s+domain\s+nodes)\b/i.test(clean)) return true;
  if (/^a\s+specific\s+(?:object|concept|thing|entity|word)\s*\.?$/i.test(clean)) return true;
  if (/^(?:this\s+word\s+)?refers\s+to\s+(?:a|the)\s+(?:word|term)\s+used\b/i.test(clean)) return true;
  return false;
}

export function isContextBleedGloss(term: string, defText: string, contextProse?: string): boolean {
  const cleanCtx = sanitizeContextForPrompt(contextProse);
  if (!cleanCtx) return false;
  const cleanTerm = term.trim().toLowerCase();
  const inflected = new Set([cleanTerm, `${cleanTerm}s`, `${cleanTerm}es`, `${cleanTerm}ed`, `${cleanTerm}ing`]);
  const extractAlphaWords = (txt: string): string[] =>
    txt
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 2);
  const ctxWords = extractAlphaWords(cleanCtx);
  const defWords = extractAlphaWords(defText);
  if (ctxWords.length < 4 || defWords.length < 4) return false;

  if (defWords.length >= 4 && ctxWords.length >= 4) {
    const ctxGrams = new Set<string>();
    for (let i = 0; i <= ctxWords.length - 4; i += 1) {
      ctxGrams.add(`${ctxWords[i]} ${ctxWords[i + 1]} ${ctxWords[i + 2]} ${ctxWords[i + 3]}`);
    }
    for (let j = 0; j <= defWords.length - 4; j += 1) {
      const g = `${defWords[j]} ${defWords[j + 1]} ${defWords[j + 2]} ${defWords[j + 3]}`;
      if (ctxGrams.has(g)) return true;
    }
  }

  const substantive = (words: string[]): Set<string> => {
    const s = new Set<string>();
    for (const w of words) {
      if (w.length < 3 || GLOSS_FILLER_STOPWORDS.has(w) || inflected.has(w)) continue;
      s.add(w);
    }
    return s;
  };
  const defSet = substantive(defWords);
  const ctxSet = substantive(ctxWords);
  if (defSet.size < 3 || ctxSet.size < 3) return false;
  let inter = 0;
  for (const w of defSet) {
    if (ctxSet.has(w)) inter += 1;
  }
  const union = defSet.size + ctxSet.size - inter;
  return inter >= 3 && union > 0 && inter / union >= 0.55;
}

function extractJsonStringField(raw: string, keys: readonly string[]): string {
  for (const key of keys) {
    const re = new RegExp(`"${key}"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`, 'i');
    const m = re.exec(raw);
    if (m && m[1]) {
      return m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
    }
  }
  return '';
}

function extractJsonStringArrayField(raw: string, keys: readonly string[]): string[] {
  for (const key of keys) {
    const re = new RegExp(`"${key}"\\s*:\\s*\\[([^\\]]*)`, 'i');
    const m = re.exec(raw);
    if (m && m[1]) {
      const items: string[] = [];
      const itemRe = /"([^"\\]+)"/g;
      let im: RegExpExecArray | null;
      while ((im = itemRe.exec(m[1])) !== null) {
        if (im[1].trim()) items.push(im[1].trim());
      }
      return items;
    }
  }
  return [];
}

function parseConceptJsonOrSalvage(raw: string): Record<string, unknown> | null {
  const cleaned = stripReasoningTags(raw);
  const fullMatch = /\{[\s\S]*\}/.exec(cleaned);
  if (fullMatch) {
    try {
      const parsed = JSON.parse(fullMatch[0]) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Fall through to partial salvage for truncated tiny-LM JSON
    }
  }
  if (!cleaned.includes('{')) return null;
  const pos = extractJsonStringField(cleaned, ['pos']);
  const hypernym = extractJsonStringField(cleaned, ['hypernym', 'parent', 'category', 'is_a']);
  const definition = extractJsonStringField(cleaned, ['definition', 'gloss', 'meaning']);
  if (!definition && !hypernym) return null;
  const meronyms = extractJsonStringArrayField(cleaned, ['meronyms', 'parts']);
  const synonyms = extractJsonStringArrayField(cleaned, ['synonyms']);
  return { pos, hypernym, definition, meronyms, synonyms };
}

function isEchoDefinition(defText: string): boolean {
  const low = defText.trim().toLowerCase();
  if (low.length < 8) return true;
  if (low.includes('factual dictionary sentence')) return true;
  if (low.includes('accurate english dictionary')) return true;
  if (low.includes('single-word hypernym')) return true;
  if (low.includes('one short factual')) return true;
  return false;
}

function singularizeHypernymNoun(
  tok: string,
  pos: LexicalPos,
  lexicon: ReturnType<typeof getDefaultYggdrasilLexicon>,
): string {
  if (pos !== 'NOUN' || tok.length < 4) return tok;
  if (lexicon.lookupSynsetsForWord(tok, 'NOUN').some((s) => s.lemma === tok)) {
    return tok;
  }
  const candidates: string[] = [];
  if (tok.endsWith('ies') && tok.length >= 5) {
    candidates.push(`${tok.slice(0, -3)}y`);
  }
  if (tok.endsWith('es') && tok.length >= 5 && !tok.endsWith('sses')) {
    candidates.push(tok.slice(0, -2));
    candidates.push(tok.slice(0, -1));
  }
  if (tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us') && !tok.endsWith('is') && !tok.endsWith('ics')) {
    candidates.push(tok.slice(0, -1));
  }
  for (const cand of candidates) {
    if (cand.length < 3 || HYPERNYM_STOPWORDS.has(cand)) continue;
    if (lexicon.lookupSynsetsForWord(cand, 'NOUN').length > 0) {
      return cand;
    }
  }
  for (const cand of candidates) {
    if (cand.length >= 4 && !HYPERNYM_STOPWORDS.has(cand)) {
      return cand;
    }
  }
  return tok;
}

function pickHeadNounFromPhrase(
  phrase: string,
  term: string,
  pos: LexicalPos,
  lexicon: ReturnType<typeof getDefaultYggdrasilLexicon>,
): string | null {
  const trimmedClause = phrase.split(/\b(?:consisting|made|composed|designed|used|served|filled|wrapped|that|which|primarily|entirely|often)\b/i)[0] ?? phrase;
  const isSelfVariant = (tok: string): boolean => tok === term || tok === `${term}s` || tok === `${term}es`;
  const isClosedClassOnly = (tok: string): boolean => {
    if (CLOSED_CLASS_HYPERNYM_POS.has(pos)) return false;
    const allSyns = lexicon.lookupSynsetsForWord(tok);
    return allSyns.length > 0 && allSyns.every((s) => CLOSED_CLASS_HYPERNYM_POS.has(s.pos));
  };
  const tokens = trimmedClause
    .split(/[^a-zA-Z_-]+/)
    .map((t) => singularizeHypernymNoun(t.trim().toLowerCase(), pos, lexicon))
    .filter(
      (t) =>
        t.length >= 2 &&
        t.length <= 22 &&
        /^[a-z][a-z_-]*$/.test(t) &&
        !HYPERNYM_STOPWORDS.has(t) &&
        !isSelfVariant(t) &&
        !isClosedClassOnly(t),
    );
  if (tokens.length === 0) return null;
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    if (lexicon.lookupSynsetsForWord(tokens[i], pos).length > 0) {
      return tokens[i];
    }
  }
  return tokens[tokens.length - 1];
}

function defaultHypernymLemmaForPos(pos: LexicalPos): string {
  const rootId = defaultRootSynsetForPos(pos);
  return rootId.split('.')[0] || 'entity';
}

function resolveCleanHypernym(
  rawHypernym: string,
  rawDef: string,
  term: string,
  pos: LexicalPos,
  lexicon: ReturnType<typeof getDefaultYggdrasilLexicon>,
): string {
  const segments = rawHypernym.split(/[,;/|]+/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    if (/up to \w+ words|same family|single-word|hypernym|category of|word for/i.test(seg)) {
      continue;
    }
    const picked = pickHeadNounFromPhrase(seg, term, pos, lexicon);
    if (picked) return picked;
  }

  const genusMatch =
    /(?:is|are|refers to)\s+(?:a|an|the)\s+(?:(?:type|kind|form|sort)\s+of\s+)?([a-z][a-z\s-]{1,42}?)(?:\s+(?:made|consisting|composed|used|designed|found|that|which|with|from|for|in|of|filled|wrapped|served)\b|[.,;]|$)/i.exec(
      rawDef,
    ) ??
    /^(?:a|an|the)\s+(?:(?:type|kind|form|sort)\s+of\s+)?([a-z][a-z\s-]{1,42}?)(?:\s+(?:made|consisting|composed|used|designed|found|that|which|with|from|for|in|of|filled|wrapped|served)\b|[.,;]|$)/i.exec(
      rawDef.trim(),
    );
  if (genusMatch && genusMatch[1]) {
    const picked = pickHeadNounFromPhrase(genusMatch[1], term, pos, lexicon);
    if (picked) return picked;
  }

  return defaultHypernymLemmaForPos(pos);
}

function cleanConceptTermList(v: unknown, cap: number, term: string, forbidden?: string): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const prefixSpace = `${term} `;
  const prefixHyphen = `${term}-`;
  const suffixSpace = ` ${term}`;
  for (const rawItem of v) {
    const x = String(rawItem ?? '').trim().toLowerCase();
    if (x.length < 2 || x.length > 24) continue;
    if (/[\d{}()[\];:!?/\\#"'*,]/.test(x)) continue;
    if (x.split(/\s+/).length > 2) continue;
    if (META_NOISE_MERONYMS.has(x)) continue;
    if (
      x === term ||
      x === `${term}s` ||
      x === `${term}es` ||
      x.startsWith(prefixSpace) ||
      x.startsWith(prefixHyphen) ||
      x.endsWith(suffixSpace)
    ) {
      continue;
    }
    if (forbidden && x === forbidden) continue;
    if (seen.has(x)) continue;
    seen.add(x);
    out.push(x);
    if (out.length >= cap) break;
  }
  return out;
}

function isCircularOrLowInfoGloss(term: string, gloss: string): boolean {
  const cleanTerm = term.trim().toLowerCase();
  const inflected = new Set([
    cleanTerm,
    `${cleanTerm}s`,
    `${cleanTerm}es`,
    `${cleanTerm}ed`,
    `${cleanTerm}ing`,
  ]);
  const tokens = String(gloss ?? '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 2);
  const substantive = new Set<string>();
  for (const t of tokens) {
    if (GLOSS_FILLER_STOPWORDS.has(t)) continue;
    if (inflected.has(t)) continue;
    substantive.add(t);
  }
  return substantive.size < 2;
}

const CONCEPT_LEARN_SYSTEM_CONTRACT = [
  'You are Odin\'s grounded concept summarizer. When memory passages are provided, base your answer strictly on those passages; if no passages exist, answer concisely as outside knowledge. Return ONLY valid JSON matching the requested schema.',
  'Example 1 (noun): {"pos":"noun","hypernym":"lamp","definition":"A portable lighting device with a protective glass enclosure around a flame or bulb.","meronyms":["handle","glass","wick"],"synonyms":["light"]}',
  'Example 2 (interjection): {"pos":"intj","hypernym":"utterance_cue","definition":"An expression of good wishes spoken when someone departs.","meronyms":[],"synonyms":["goodbye"]}',
].join('\n');

export interface InwardMentionRecord {
  readonly sourceId: string;
  readonly title?: string;
  readonly snippet: string;
  readonly relations?: readonly string[];
  readonly aliases?: readonly string[];
}

export interface InwardLookupResult {
  readonly resolved: boolean;
  readonly term: string;
  readonly pos: 'noun' | 'verb' | 'adj';
  readonly hypernym: string;
  readonly definition: string;
  readonly interpolatedRelations: readonly string[];
  readonly mentionIds: readonly string[];
}

/**
 * Deterministic interpolation between two own-memory mentions sharing an anchor or role
 * without calling an external LM.
 */
export function interpolateConstrainedGap(
  term: string,
  mentions: readonly InwardMentionRecord[],
): { readonly interpolatedRelations: string[]; readonly inferredHypernym: string | null } {
  const cleanTerm = term.trim().toLowerCase();
  const relSet = new Set<string>();
  let inferredHypernym: string | null = null;
  const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isARe = new RegExp(`\\b${escaped}\\b\\s+(?:is|was|are|were)\\s+(?:an?|the)\\s+([a-z][a-z0-9_-]{2,28})`, 'i');
  const partHeadSkip = new Set(['piece', 'part', 'type', 'kind', 'form', 'item']);

  for (const m of mentions) {
    if (Array.isArray(m.relations)) {
      for (const r of m.relations) {
        if (r && r.trim()) relSet.add(r.trim());
      }
    }
    const text = `${m.title ?? ''} ${m.snippet ?? ''}`;
    const match = isARe.exec(text);
    if (match && match[1]) {
      const cand = match[1].toLowerCase();
      if (!partHeadSkip.has(cand) && cand !== cleanTerm && !inferredHypernym) {
        inferredHypernym = cand;
      }
    }
  }
  return { interpolatedRelations: Array.from(relSet), inferredHypernym };
}

/**
 * Inward-lookup-first resolver: checks own-memory mentions and constrained interpolation
 * before ever issuing a bare dictionary LM call.
 */
export function resolveConceptInwardFirst(
  term: string,
  mentions: readonly InwardMentionRecord[],
): InwardLookupResult {
  const clean = term.trim().toLowerCase();
  const cleanSpace = clean.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanUnder = cleanSpace.replace(/\s+/g, '_');
  const relevant = mentions.filter((m) => {
    const hay = `${m.title ?? ''} ${m.snippet} ${(m.aliases ?? []).join(' ')} ${(m.relations ?? []).join(' ')}`.toLowerCase();
    return hay.includes(clean) || (cleanSpace !== clean && hay.includes(cleanSpace)) || (cleanUnder !== clean && hay.includes(cleanUnder));
  });
  if (relevant.length === 0) {
    return {
      resolved: false,
      term: clean,
      pos: 'noun',
      hypernym: 'entity',
      definition: '',
      interpolatedRelations: [],
      mentionIds: [],
    };
  }

  const exactCardMatch = relevant.find((m) => {
    const titleLow = String(m.title ?? '').trim().toLowerCase();
    const titleNorm = titleLow.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const aliasHit = (m.aliases ?? []).some((a) => {
      const aLow = String(a).trim().toLowerCase();
      const aNorm = aLow.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      return aLow === clean || aNorm === cleanSpace || aLow === cleanUnder;
    });
    const isExact = titleLow === clean || titleNorm === cleanSpace || titleLow === cleanUnder || aliasHit;
    return isExact && String(m.snippet ?? '').trim().length >= 20;
  });

  const { interpolatedRelations, inferredHypernym } = interpolateConstrainedGap(cleanSpace || clean, relevant);
  const mentionIds = relevant.map((m) => m.sourceId).filter(Boolean).slice(0, 6);
  const bestSnippet = (exactCardMatch?.snippet ?? relevant[0]?.snippet ?? '').trim();
  if (exactCardMatch || inferredHypernym || interpolatedRelations.length >= 2 || (relevant.length >= 2 && bestSnippet.length >= 24)) {
    const hypernym = inferredHypernym || 'entity';
    const relSummary = interpolatedRelations.slice(0, 3).join('; ');
    const definition = bestSnippet.length >= 20
      ? bestSnippet.slice(0, 180)
      : relSummary
        ? `Observed in own memory (${mentionIds.length} source${mentionIds.length === 1 ? '' : 's'}): ${relSummary}.`
        : bestSnippet.slice(0, 180);
    return {
      resolved: Boolean(exactCardMatch || inferredHypernym || interpolatedRelations.length >= 2),
      term: clean,
      pos: 'noun',
      hypernym,
      definition,
      interpolatedRelations,
      mentionIds,
    };
  }
  return {
    resolved: false,
    term: clean,
    pos: 'noun',
    hypernym: inferredHypernym || 'entity',
    definition: bestSnippet.slice(0, 180),
    interpolatedRelations,
    mentionIds,
  };
}

/**
 * Demand-Driven Self-Teaching Loop ("give Odin an unknown word -> check inward memory -> ask local LM -> verify -> commit to Yggdrasil -> emit SFT record").
 * Never hallucinates definitions offline: if no loopback LM or manual candidate is provided, returns `queued_tbd_offline`.
 */
export async function learnUnknownConceptLoop(
  rawTerm: string,
  options: {
    contextProse?: string;
    inwardMentions?: readonly InwardMentionRecord[];
    endpointUrl?: string;
    modelName?: string;
    apiFormat?: LoopbackApiFormat;
    forceRefresh?: boolean;
    stageOnly?: boolean;
    maxRetries?: number;
    manualCandidate?: {
      pos?: 'noun' | 'pron' | 'verb' | 'adj' | 'adv' | 'prep' | 'adp' | 'conj' | 'det' | 'intj';
      hypernym: string;
      definition: string;
      meronyms?: string[];
      synonyms?: string[];
    };
    timeoutMs?: number;
    lexicon?: ReturnType<typeof getDefaultYggdrasilLexicon>;
  } = {},
): Promise<LearnedConceptResult> {
  const term = rawTerm.trim().toLowerCase();
  if (isReservedSigOrSystemRef(term, { strictUppercaseSig: false })) {
    return {
      term,
      status: 'rejected_by_verifier',
      mode: 'yggdrasil-cache',
      violations: ['Reserved Odin/SIG/system identifier cannot be defined as a lexical concept.'],
    };
  }
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const gap = lexicon.detectLexicalKnowledgeGap(term);
  if (!options.forceRefresh && !gap.isGap) {
    const existing = lexicon.lookupSynsetsForWord(term);
    return {
      term,
      status: 'already_known',
      mode: 'yggdrasil-cache',
      groundedInVault: true,
      knowledgeSource: 'yggdrasil',
      inwardMentionCount: 0,
      inwardMentionIds: [],
      synsetId: existing[0]?.id,
      ...(existing[0]?.sig ? { sig: existing[0].sig } : {}),
    };
  }

  const boundedMentions = (options.inwardMentions ?? [])
    .filter((m) => String(m?.snippet ?? '').trim().length > 0)
    .slice(0, 4);
  const inwardMentionCount = boundedMentions.length;
  const inwardMentionIds = boundedMentions.map((m) => m.sourceId).filter(Boolean).slice(0, 6);
  const inwardCheck = options.inwardMentions?.length
    ? resolveConceptInwardFirst(term, options.inwardMentions)
    : null;

  let candidate = options.manualCandidate ?? null;
  let mode: LearnedConceptResult['mode'] = candidate ? 'offline-manual-candidate' : 'offline-tbd';
  if (!candidate && inwardCheck?.resolved && inwardCheck.definition) {
    candidate = {
      pos: inwardCheck.pos,
      hypernym: inwardCheck.hypernym,
      definition: inwardCheck.definition,
      meronyms: [],
      synonyms: [],
    };
    mode = 'inward-memory';
  }
  const hasPassages = boundedMentions.length > 0;
  const resolveKnowledgeSource = (
    m: LearnedConceptResult['mode'],
  ): NonNullable<LearnedConceptResult['knowledgeSource']> => {
    if (m === 'yggdrasil-cache') return 'yggdrasil';
    if (m === 'inward-memory') return 'vault_memory';
    if (m === 'loopback-slm') return hasPassages ? 'vault_passages_lm' : 'outside_knowledge';
    if (m === 'offline-manual-candidate') return 'manual';
    return 'none';
  };
  const resolveGroundedInVault = (m: LearnedConceptResult['mode']): boolean =>
    m === 'yggdrasil-cache' || m === 'inward-memory' || (m === 'loopback-slm' && hasPassages);
  let errorReason: string | undefined;
  let telemPrompt = '';
  let telemRawResponse = '';
  let telemLatencyMs = 0;
  const telemModel = options.modelName || 'qwen2.5:0.5b';

  const canUseLoopback = Boolean(!candidate && options.endpointUrl && isLoopbackEndpoint(options.endpointUrl));
  const maxRetries = canUseLoopback ? Math.max(0, Math.min(2, options.maxRetries ?? 1)) : 0;

  const validateCandidateGloss = (
    cand: NonNullable<NonNullable<Parameters<typeof learnUnknownConceptLoop>[1]>['manualCandidate']>,
  ): { pos: LexicalPos; violations: string[]; primaryRejectionCat?: LoopbackRejectionCategory } => {
    const rawParsedPos: LexicalPos = normalizeLexicalPos(cand.pos ?? 'noun') ?? 'NOUN';
    const inferredPos: LexicalPos = inferPosFromGlossIfClashing(rawParsedPos, cand.definition);
    const vList: string[] = [];
    let primCat: LoopbackRejectionCategory | undefined;
    if (hasCorruptedOrForeignScript(cand.definition)) {
      vList.push('Gloss contains corrupted leading characters or non-English script');
      primCat = primCat ?? 'corrupted_script';
    }
    if (isCircularOrLowInfoGloss(term, cand.definition)) {
      vList.push('Gloss is circular or lacks substantive definition beyond repeating the term');
      primCat = primCat ?? 'circular_or_low_info';
    }
    if (isMetaPlaceholderGloss(cand.definition)) {
      vList.push('Gloss uses a generic meta-placeholder template instead of a concrete definition');
      primCat = primCat ?? 'meta_placeholder';
    }
    if (isContextBleedGloss(term, cand.definition, options.contextProse)) {
      vList.push('Context bleed detected: candidate copied or echoed the surrounding usage context instead of defining the target word');
      primCat = primCat ?? 'context_bleed';
    }
    return { pos: inferredPos, violations: vList, ...(primCat ? { primaryRejectionCat: primCat } : {}) };
  };

  if (canUseLoopback && options.endpointUrl) {
    const domainHints = extractContextDomainHints(term, options.contextProse).slice(0, 6);
    const mentionLines: string[] = [];
    let passageChars = 0;
    for (const m of boundedMentions) {
      const titlePart = m.title ? ` "${String(m.title).slice(0, 48)}"` : '';
      const relPart = Array.isArray(m.relations) && m.relations.length > 0
        ? ` (links: ${m.relations.slice(0, 3).map((r) => String(r).slice(0, 48)).join('; ')})`
        : '';
      const line = `- [${m.sourceId}${titlePart}] ${String(m.snippet ?? '').trim().slice(0, 160)}${relPart}`;
      if (passageChars > 0 && passageChars + line.length + 1 > 900) break;
      mentionLines.push(line.slice(0, 900));
      passageChars += line.length + 1;
    }
    const mentionPassages = mentionLines.join('\n').slice(0, 900);
    const basePrompt = [
      mentionPassages
        ? `Given these passages from Odin's memory, what is "${term}"? Summarize what the passages establish as JSON with keys pos, hypernym (1 word), definition (1 concrete non-circular sentence grounded in the passages that does not repeat "${term}"), meronyms (physical parts or []), synonyms (up to 2 or []).`
        : `No vault memory passages mention "${term}". As a last-resort outside-knowledge fallback (not vault evidence), what is "${term}"? Return JSON with keys pos, hypernym (1 word), definition (1 concrete non-circular sentence that does not repeat "${term}"), meronyms (physical parts or []), synonyms (up to 2 or []).`,
      mentionPassages ? `MEMORY PASSAGES:\n${mentionPassages}` : '',
      domainHints.length > 0
        ? `RELATED DOMAIN TAGS (optional sense disambiguation only — define ONLY "${term}", do NOT define these tags): ${domainHints.join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1800);

    const conceptSchema = {
      type: 'object',
      properties: {
        pos: { type: 'string', enum: ['noun', 'pron', 'verb', 'adj', 'adv', 'prep', 'conj', 'det', 'intj'] },
        hypernym: { type: 'string' },
        definition: { type: 'string' },
        meronyms: { type: 'array', items: { type: 'string' }, maxItems: 4 },
        synonyms: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      },
      required: ['pos', 'hypernym', 'definition', 'meronyms', 'synonyms'],
    };

    const isOpenAi = options.apiFormat === 'openai-compat' || options.endpointUrl.includes('/chat/completions');
    const endpointUrl = options.endpointUrl;
    let repairFeedback = '';

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const prompt = attempt === 0 ? basePrompt : repairFeedback;
      telemPrompt = prompt;
      candidate = null;
      mode = 'offline-tbd';
      errorReason = undefined;
      telemRawResponse = '';
      const t0 = Date.now();
      let transportFailed = false;

      try {
        const respData = await withLoopbackLmLock(
          { source: 'learn-concept', label: term, priority: 'passive' },
          async () => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
            try {
              const resp = await loopbackFetch(endpointUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                  isOpenAi
                    ? {
                      model: telemModel,
                      messages: [
                        { role: 'system', content: CONCEPT_LEARN_SYSTEM_CONTRACT },
                        { role: 'user', content: prompt },
                      ],
                      temperature: 0.1,
                      max_tokens: 160,
                    }
                    : {
                      model: telemModel,
                      system: CONCEPT_LEARN_SYSTEM_CONTRACT,
                      prompt,
                      format: conceptSchema,
                      stream: false,
                      context: [],
                      keep_alive: '2m',
                      options: { temperature: 0.1, repeat_penalty: 1.2, num_predict: 160, num_ctx: 2048 },
                    },
                ),
                signal: controller.signal,
              });
              if (!resp.ok) {
                const errBody = await resp.text().catch(() => '');
                return { ok: false as const, status: resp.status, errBody };
              }
              const data = (await resp.json()) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
              return { ok: true as const, data };
            } finally {
              clearTimeout(timer);
            }
          },
        );
        telemLatencyMs = Date.now() - t0;
        if (!respData.ok) {
          transportFailed = true;
          errorReason = `Loopback HTTP ${respData.status}${respData.errBody ? `: ${respData.errBody.slice(0, 140)}` : ''}`;
        } else {
          const raw = String(respData.data.response ?? respData.data.choices?.[0]?.message?.content ?? '').trim();
          telemRawResponse = raw;
          const parsed = parseConceptJsonOrSalvage(raw);
          if (!parsed) {
            errorReason = `LM returned non-JSON text: ${raw.slice(0, 120) || '(empty)'}`;
          } else {
            const rawHypernym = String(parsed.hypernym ?? parsed.parent ?? parsed.category ?? parsed.is_a ?? '').trim().toLowerCase();
            const rawDef = String(parsed.definition ?? parsed.gloss ?? parsed.meaning ?? '').trim();
            const rawPosStr = String(parsed.pos ?? 'noun').trim().toLowerCase();
            const normPos = normalizeLexicalPos(rawPosStr) ?? 'NOUN';
            const posVal = (
              normPos === 'ADP' ? 'prep' : normPos.toLowerCase()
            ) as NonNullable<NonNullable<Parameters<typeof learnUnknownConceptLoop>[1]>['manualCandidate']>['pos'];

            if (!rawDef || isEchoDefinition(rawDef)) {
              errorReason = `LM returned empty or echoed definition (${rawDef.slice(0, 100) || 'empty'})`;
            } else {
              candidate = {
                pos: posVal,
                hypernym: rawHypernym,
                definition: rawDef,
                meronyms: cleanConceptTermList(parsed.meronyms ?? parsed.parts, 4, term),
                synonyms: cleanConceptTermList(parsed.synonyms, 2, term),
              };
              mode = 'loopback-slm';
            }
          }
        }
      } catch (err) {
        telemLatencyMs = Date.now() - t0;
        transportFailed = true;
        errorReason = `Loopback request failed (${err instanceof Error ? err.message : String(err)})`;
      }

      if (transportFailed) break;

      if (!candidate) {
        const rejCat: LoopbackRejectionCategory =
          errorReason && /non-JSON/i.test(errorReason)
            ? 'non_json'
            : errorReason && /empty or echoed/i.test(errorReason)
              ? 'echo_definition'
              : 'transport_error';
        if (attempt < maxRetries && (rejCat === 'non_json' || rejCat === 'echo_definition')) {
          repairFeedback = `Your previous output for "${term}" was rejected (${errorReason}). Return ONLY valid JSON with pos, a single-word hypernym, and a concrete English definition of "${term}" that explains its meaning without repeating "${term}".`;
          continue;
        }
        break;
      }

      const check = validateCandidateGloss(candidate);
      if (check.violations.length === 0) {
        break;
      }
      if (attempt < maxRetries) {
        const reason = check.violations.join('; ');
        repairFeedback = `Your previous definition for "${term}" (${JSON.stringify(candidate.definition)}) was rejected (${reason}). Return valid JSON with a single-word hypernym and a concrete English definition of "${term}" that explains its meaning without repeating "${term}".`;
        continue;
      }
      break;
    }
  } else if (!candidate) {
    errorReason = options.endpointUrl
      ? 'Blocked non-loopback endpoint'
      : 'No local loopback LM URL configured';
  }

  if (!candidate) {
    if (telemPrompt) {
      const rejCat: LoopbackRejectionCategory =
        errorReason && /non-JSON/i.test(errorReason)
          ? 'non_json'
          : errorReason && /empty or echoed/i.test(errorReason)
            ? 'echo_definition'
            : 'transport_error';
      emitLoopbackTransducerTelemetry({
        source: 'learn_concept',
        target: term,
        model: telemModel,
        mode: 'offline-tbd',
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        outcome: rejCat === 'transport_error' ? 'transport_error' : 'unresolved',
        rejectionCategory: rejCat,
        ...(errorReason ? { errorReason } : {}),
      });
    }
    return {
      term,
      status: 'queued_tbd_offline',
      mode: 'offline-tbd',
      groundedInVault: false,
      knowledgeSource: 'none',
      inwardMentionCount,
      inwardMentionIds,
      ...(errorReason ? { errorReason } : {}),
      ...(telemPrompt ? { telemetry: { latencyMs: telemLatencyMs, prompt: telemPrompt, rawResponse: telemRawResponse } } : {}),
    };
  }

  const { pos, violations, primaryRejectionCat } = validateCandidateGloss(candidate);
  if (violations.length > 0) {
    if (mode === 'loopback-slm' || telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'learn_concept',
        target: term,
        model: telemModel,
        mode,
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        parsedCandidate: { ...candidate, inferredPos: pos },
        outcome: 'rejected_by_verifier',
        ...(primaryRejectionCat ? { rejectionCategory: primaryRejectionCat } : {}),
        violations,
        errorReason: violations.join('; '),
      });
    }
    return {
      term,
      status: 'rejected_by_verifier',
      mode,
      groundedInVault: resolveGroundedInVault(mode),
      knowledgeSource: resolveKnowledgeSource(mode),
      inwardMentionCount,
      inwardMentionIds,
      pos,
      hypernym: candidate.hypernym,
      definition: candidate.definition,
      violations,
      ...(telemPrompt
        ? {
          telemetry: {
            latencyMs: telemLatencyMs,
            prompt: telemPrompt,
            rawResponse: telemRawResponse,
            ...(primaryRejectionCat ? { rejectionCategory: primaryRejectionCat } : {}),
          },
        }
        : {}),
    };
  }

  const cleanHypernym = resolveCleanHypernym(candidate.hypernym ?? '', candidate.definition, term, pos, lexicon);
  const cleanMeronyms = cleanConceptTermList(candidate.meronyms ?? [], 4, term, cleanHypernym);
  const cleanSynonyms = cleanConceptTermList(candidate.synonyms ?? [], 2, term, cleanHypernym);

  const rootFallback = defaultRootSynsetForPos(pos);
  const defaultHypLemma = defaultHypernymLemmaForPos(pos);
  const isStubSynset = (s: LexicalSynsetNode): boolean =>
    s.id.endsWith('.part') || s.tags.includes('auto-hypernym') || s.status === 'tbd';
  const hypernymLookup = lexicon.lookupSynsetsForWord(cleanHypernym, pos).filter((s) => !isStubSynset(s));
  let parentSynsetId = hypernymLookup[0]?.id;

  if (options.stageOnly) {
    const resolvedParentId = parentSynsetId ?? rootFallback;
    const parentNode = resolvedParentId ? lexicon.getSynset(resolvedParentId) : undefined;
    const parentHasSpecificSig = Boolean(parentNode && !isStubSynset(parentNode) && parentNode.sig && parentNode.sig !== 'CPT');
    let parentSig: string | undefined;
    if (!parentHasSpecificSig && cleanHypernym && cleanHypernym !== defaultHypLemma && cleanHypernym !== 'entity' && cleanHypernym !== 'act') {
      const parentCls = classifyEntitySig({
        title: cleanHypernym,
        body: candidate.definition,
        pos,
        lexicalConceptMode: true,
      });
      if (parentCls.confidence >= 0.72 && parentCls.sig !== 'LOR' && parentCls.sig !== 'CPT') {
        parentSig = parentCls.sig;
      }
    }
    const termSigCls = parentHasSpecificSig
      ? null
      : classifyEntitySig({
        title: term,
        pos,
        tags: cleanHypernym ? [cleanHypernym] : [],
        body: `${cleanHypernym} ${candidate.definition} ${cleanMeronyms.join(' ')} ${cleanSynonyms.join(' ')}`,
        lexicalConceptMode: true,
      });
    const stagedSig =
      (termSigCls && termSigCls.confidence >= 0.72 && termSigCls.sig !== 'LOR' && termSigCls.sig !== 'CPT'
        ? termSigCls.sig
        : undefined) ?? parentSig;
    const stagedActorKind = mode === 'loopback-slm' ? 'loopback-slm' as const : 'user' as const;
    const stagedSourceFamilyId = deriveWriteBoundarySourceFamilyId({
      actorKind: stagedActorKind,
      containerId: 'lexicon:default',
      modelOrAuthorTag: telemModel || (mode === 'loopback-slm' ? 'loopback-slm' : 'manual'),
    });
    const stagedProposal = {
      lemma: term,
      pos,
      gloss: candidate.definition,
      ...(stagedSig ? { sig: stagedSig } : {}),
      hypernymId: resolvedParentId,
      meronymParts: cleanMeronyms,
      synonyms: cleanSynonyms,
      tags: [stagedSourceFamilyId],
      reviewed: false,
      materializeMeronymStubs: false,
      overwrite: Boolean(options.forceRefresh),
      actor: mode === 'loopback-slm' ? 'loopback:slm' : 'user:manual',
      rationale: `Staged whisper candidate (${mode})`,
    };
    const evaluation = lexicon.evaluateLexicalProposal(stagedProposal);
    if (!evaluation.ok || !evaluation.normalizedSynset) {
      if (mode === 'loopback-slm' || telemPrompt) {
        emitLoopbackTransducerTelemetry({
          source: 'learn_concept',
          target: term,
          model: telemModel,
          mode,
          latencyMs: telemLatencyMs,
          prompt: telemPrompt,
          rawResponse: telemRawResponse,
          parsedCandidate: { ...stagedProposal },
          outcome: 'rejected_by_verifier',
          rejectionCategory: 'structural_evaluation',
          violations: evaluation.reasons,
          errorReason: evaluation.reasons.join('; '),
        });
      }
      return {
        term,
        status: 'rejected_by_verifier',
        mode,
        groundedInVault: resolveGroundedInVault(mode),
        knowledgeSource: resolveKnowledgeSource(mode),
        inwardMentionCount,
        inwardMentionIds,
        pos,
        hypernym: cleanHypernym,
        definition: candidate.definition,
        violations: evaluation.reasons,
      };
    }
    if (mode === 'loopback-slm' || telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'learn_concept',
        target: term,
        model: telemModel,
        mode,
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        parsedCandidate: {
          pos,
          sig: evaluation.normalizedSynset.sig,
          hypernym: cleanHypernym,
          definition: candidate.definition,
          meronyms: cleanMeronyms,
          synonyms: cleanSynonyms,
        },
        outcome: 'staged',
      });
    }
    return {
      term,
      status: 'staged_for_review',
      mode,
      groundedInVault: resolveGroundedInVault(mode),
      knowledgeSource: resolveKnowledgeSource(mode),
      inwardMentionCount,
      inwardMentionIds,
      pos,
      synsetId: evaluation.normalizedSynset.id,
      sig: evaluation.normalizedSynset.sig,
      hypernym: cleanHypernym,
      definition: candidate.definition,
      meronyms: cleanMeronyms,
      synonyms: cleanSynonyms,
      tags: evaluation.normalizedSynset.tags,
      contextCueTags: evaluation.normalizedSynset.contextCueTags,
      sourceFamilyId: stagedSourceFamilyId,
      lexicalStatus: evaluation.normalizedSynset.status,
      ...(telemPrompt ? { telemetry: { latencyMs: telemLatencyMs, prompt: telemPrompt, rawResponse: telemRawResponse } } : {}),
    };
  }

  parentSynsetId = parentSynsetId ?? rootFallback;

  const parentNode = parentSynsetId ? lexicon.getSynset(parentSynsetId) : undefined;
  const parentHasSpecificSig = Boolean(parentNode && !isStubSynset(parentNode) && parentNode.sig && parentNode.sig !== 'CPT');
  const termSigCls = parentHasSpecificSig
    ? null
    : classifyEntitySig({
      title: term,
      pos,
      tags: cleanHypernym ? [cleanHypernym] : [],
      body: `${cleanHypernym} ${candidate.definition} ${cleanMeronyms.join(' ')} ${cleanSynonyms.join(' ')}`,
      lexicalConceptMode: true,
    });
  const explicitSig =
    termSigCls && quantizeUnitScoreToMilliInt(termSigCls.confidence) >= 720 && termSigCls.sig !== 'LOR' && termSigCls.sig !== 'CPT'
      ? termSigCls.sig
      : undefined;

  const proposalActorKind = mode === 'loopback-slm' ? 'loopback-slm' as const : 'user' as const;
  const proposalSourceFamilyId = deriveWriteBoundarySourceFamilyId({
    actorKind: proposalActorKind,
    containerId: 'lexicon:default',
    modelOrAuthorTag: telemModel || (mode === 'loopback-slm' ? 'loopback-slm' : 'manual'),
  });
  const proposal = {
    lemma: term,
    pos,
    gloss: candidate.definition,
    ...(explicitSig ? { sig: explicitSig } : {}),
    hypernymId: parentSynsetId,
    meronymParts: cleanMeronyms,
    synonyms: cleanSynonyms,
    tags: [proposalSourceFamilyId],
    reviewed: false,
    materializeMeronymStubs: false,
    overwrite: Boolean(options.forceRefresh),
    actor: mode === 'loopback-slm' ? 'loopback:slm' : 'user:manual',
    rationale: `Demand-driven concept learning (${mode})`,
  };

  const commitRes = lexicon.commitLexicalProposal(proposal);
  if (!commitRes.evaluation.ok || !commitRes.committedSynset) {
    if (mode === 'loopback-slm' || telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'learn_concept',
        target: term,
        model: telemModel,
        mode,
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        parsedCandidate: { ...proposal },
        outcome: 'rejected_by_verifier',
        rejectionCategory: 'structural_evaluation',
        violations: commitRes.evaluation.reasons,
        errorReason: commitRes.evaluation.reasons.join('; '),
      });
    }
    return {
      term,
      status: 'rejected_by_verifier',
      mode,
      groundedInVault: resolveGroundedInVault(mode),
      knowledgeSource: resolveKnowledgeSource(mode),
      inwardMentionCount,
      inwardMentionIds,
      pos,
      hypernym: cleanHypernym,
      definition: candidate.definition,
      violations: commitRes.evaluation.reasons,
    };
  }

  const synsetId = commitRes.committedSynset.id;
  const committedSig = commitRes.committedSynset.sig;
  if (mode === 'loopback-slm' || telemPrompt) {
    emitLoopbackTransducerTelemetry({
      source: 'learn_concept',
      target: term,
      model: telemModel,
      mode,
      latencyMs: telemLatencyMs,
      prompt: telemPrompt,
      rawResponse: telemRawResponse,
      parsedCandidate: {
        synsetId,
        pos,
        sig: committedSig,
        hypernym: cleanHypernym,
        parentSynsetId,
        definition: candidate.definition,
        meronyms: cleanMeronyms,
      },
      outcome: 'accepted',
    });
  }

  const sftRecord = {
    id: `sft-lex-${term}`,
    format: 'sft' as const,
    source: 'yggdrasil_learning' as const,
    system: 'Odin Yggdrasil Lexical Transducer: emit verified hypernym, definition, and meronyms for unknown concepts.',
    prompt: `Define unknown concept "${term}" for Yggdrasil lexical graph.`,
    chosen: JSON.stringify({
      word: term,
      pos,
      sig: committedSig,
      hypernym: cleanHypernym,
      parentSynsetId,
      definition: candidate.definition,
      meronyms: cleanMeronyms,
    }),
    metadata: {
      term,
      synsetId,
      sig: committedSig,
      parentSynsetId,
      mode,
      groundedInVault: resolveGroundedInVault(mode),
      knowledgeSource: resolveKnowledgeSource(mode),
    },
  };

  return {
    term,
    status: 'learned_and_committed',
    mode,
    groundedInVault: resolveGroundedInVault(mode),
    knowledgeSource: resolveKnowledgeSource(mode),
    inwardMentionCount,
    inwardMentionIds,
    pos,
    synsetId,
    sig: committedSig,
    hypernym: cleanHypernym,
    definition: candidate.definition,
    meronyms: cleanMeronyms,
    synonyms: cleanSynonyms,
    tags: commitRes.committedSynset.tags,
    contextCueTags: commitRes.committedSynset.contextCueTags,
    sftRecord,
  };
}

const COMPOUND_LEARN_SYSTEM_CONTRACT = [
  'You are a concise English lexicographer defining multi-word compound concepts as JSON.',
  'Example 1 (endocentric): {"hypernym":"car","definition":"A high-speed motor vehicle built specifically to compete in racing events.","components":["race","car"],"synonyms":["racer"]}',
  'Example 2 (exocentric/cultural): {"hypernym":"tradition","definition":"A weekly Tuesday custom of eating or offering discounted tacos.","components":["taco","tuesday"],"synonyms":[]}',
].join('\n');

export async function learnCompoundConceptLoop(
  candidateOrPhrase: CompoundConceptCandidate | string,
  options: {
    contextProse?: string;
    endpointUrl?: string;
    modelName?: string;
    apiFormat?: LoopbackApiFormat;
    forceRefresh?: boolean;
    allowOfflineCompose?: boolean;
    maxRetries?: number;
    timeoutMs?: number;
    lexicon?: ReturnType<typeof getDefaultYggdrasilLexicon>;
    manualCandidate?: {
      hypernym: string;
      definition: string;
      components?: string[];
      synonyms?: string[];
    };
  } = {},
): Promise<CompoundConceptSynthesisResult> {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const rawPhrase =
    typeof candidateOrPhrase === 'string'
      ? candidateOrPhrase.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
      : candidateOrPhrase.phrase.trim().toLowerCase();
  const parts =
    typeof candidateOrPhrase === 'string'
      ? rawPhrase.split(' ').filter(Boolean)
      : candidateOrPhrase.components.map((c) => c.trim().toLowerCase()).filter(Boolean);
  const modifier = parts[0] ?? '';
  const head = parts[parts.length - 1] ?? modifier;
  const lemma = parts.join('_');
  const phrase = parts.join(' ');

  if (!lemma || parts.length < 2 || isReservedSigOrSystemRef(lemma, { strictUppercaseSig: false })) {
    return {
      phrase,
      lemma,
      components: parts,
      status: 'rejected_by_verifier',
      mode: 'yggdrasil-cache',
      violations: ['Invalid or reserved compound concept lemma.'],
    };
  }

  const existing = lexicon
    .lookupSynsetsForWord(lemma)
    .find((s) => !s.id.endsWith('.part') && s.status !== 'tbd');
  if (!options.forceRefresh && existing) {
    const parent = existing.hypernymId ? lexicon.getSynset(existing.hypernymId) : undefined;
    return {
      phrase,
      lemma,
      components: parts,
      status: 'already_known',
      mode: 'yggdrasil-cache',
      synsetId: existing.id,
      sig: existing.sig,
      hypernym: parent?.lemma ?? 'entity',
      definition: existing.gloss,
    };
  }

  const modProf = modifier ? lexicon.lookupWordProfile(modifier) : null;
  const headProf = head ? lexicon.lookupWordProfile(head) : null;
  let candidate = options.manualCandidate ?? null;
  let mode: CompoundConceptSynthesisResult['mode'] = candidate ? 'offline-manual-candidate' : 'offline-tbd';
  let errorReason: string | undefined;
  let telemPrompt = '';
  let telemRawResponse = '';
  let telemLatencyMs = 0;
  const telemModel = options.modelName || 'qwen2.5:0.5b';

  const canUseLoopback = Boolean(!candidate && options.endpointUrl && isLoopbackEndpoint(options.endpointUrl));
  const maxRetries = canUseLoopback ? Math.max(0, Math.min(2, options.maxRetries ?? 1)) : 0;

  const validateCompoundCandidate = (defText: string): { violations: string[]; primaryCat?: LoopbackRejectionCategory } => {
    const vList: string[] = [];
    let primaryCat: LoopbackRejectionCategory | undefined;
    if (hasCorruptedOrForeignScript(defText)) {
      vList.push('Gloss contains corrupted leading characters or non-English script');
      primaryCat = primaryCat ?? 'corrupted_script';
    }
    if (isCircularCompoundGloss(phrase, parts, defText)) {
      vList.push(`Gloss is circular or lacks substantive explanation beyond repeating "${phrase}"`);
      primaryCat = primaryCat ?? 'circular_or_low_info';
    }
    if (isMetaPlaceholderGloss(defText)) {
      vList.push('Gloss uses a generic meta-placeholder template instead of a concrete definition');
      primaryCat = primaryCat ?? 'meta_placeholder';
    }
    if (isContextBleedGloss(phrase, defText, options.contextProse)) {
      vList.push('Context bleed detected: candidate echoed surrounding usage text');
      primaryCat = primaryCat ?? 'context_bleed';
    }
    return { violations: vList, ...(primaryCat ? { primaryCat } : {}) };
  };

  if (canUseLoopback && options.endpointUrl) {
    const constituentLines = [
      modProf ? `- ${modifier}: ${modProf.gloss}` : '',
      headProf ? `- ${head}: ${headProf.gloss}` : '',
    ].filter(Boolean);
    const basePrompt = [
      `Define the English compound concept "${phrase}" as a unified whole (NOT word-by-word) in JSON with keys: hypernym (1-word parent category), definition (1 concrete non-circular sentence explaining what a "${phrase}" actually is), components, synonyms.`,
      constituentLines.length > 0 ? `CONSTITUENT SENSES:\n${constituentLines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const compoundSchema = {
      type: 'object',
      properties: {
        hypernym: { type: 'string' },
        definition: { type: 'string' },
        components: { type: 'array', items: { type: 'string' }, maxItems: 4 },
        synonyms: { type: 'array', items: { type: 'string' }, maxItems: 3 },
      },
      required: ['hypernym', 'definition', 'components', 'synonyms'],
    };

    const isOpenAi = options.apiFormat === 'openai-compat' || options.endpointUrl.includes('/chat/completions');
    const endpointUrl = options.endpointUrl;
    let repairFeedback = '';

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const prompt = attempt === 0 ? basePrompt : repairFeedback;
      telemPrompt = prompt;
      candidate = null;
      mode = 'offline-tbd';
      errorReason = undefined;
      telemRawResponse = '';
      const t0 = Date.now();
      let transportFailed = false;

      try {
        const respData = await withLoopbackLmLock(
          { source: 'learn-compound', label: phrase, priority: 'passive' },
          async () => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
            try {
              const resp = await loopbackFetch(endpointUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                  isOpenAi
                    ? {
                      model: telemModel,
                      messages: [
                        { role: 'system', content: COMPOUND_LEARN_SYSTEM_CONTRACT },
                        { role: 'user', content: prompt },
                      ],
                      temperature: 0.1,
                      max_tokens: 180,
                    }
                    : {
                      model: telemModel,
                      system: COMPOUND_LEARN_SYSTEM_CONTRACT,
                      prompt,
                      format: compoundSchema,
                      stream: false,
                      context: [],
                      keep_alive: '2m',
                      options: { temperature: 0.1, repeat_penalty: 1.2, num_predict: 180, num_ctx: 2048 },
                    },
                ),
                signal: controller.signal,
              });
              if (!resp.ok) {
                const errBody = await resp.text().catch(() => '');
                return { ok: false as const, status: resp.status, errBody };
              }
              const data = (await resp.json()) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
              return { ok: true as const, data };
            } finally {
              clearTimeout(timer);
            }
          },
        );
        telemLatencyMs = Date.now() - t0;
        if (!respData.ok) {
          transportFailed = true;
          errorReason = `Loopback HTTP ${respData.status}${respData.errBody ? `: ${respData.errBody.slice(0, 140)}` : ''}`;
        } else {
          const raw = String(respData.data.response ?? respData.data.choices?.[0]?.message?.content ?? '').trim();
          telemRawResponse = raw;
          const parsed = parseConceptJsonOrSalvage(raw);
          if (!parsed) {
            errorReason = `LM returned non-JSON text: ${raw.slice(0, 120) || '(empty)'}`;
          } else {
            const rawHypernym = String(parsed.hypernym ?? parsed.parent ?? parsed.category ?? parsed.is_a ?? '').trim().toLowerCase();
            const rawDef = String(parsed.definition ?? parsed.gloss ?? parsed.meaning ?? '').trim();
            if (!rawDef || isEchoDefinition(rawDef)) {
              errorReason = `LM returned empty or echoed definition (${rawDef.slice(0, 100) || 'empty'})`;
            } else {
              candidate = {
                hypernym: rawHypernym,
                definition: rawDef,
                components: parts,
                synonyms: cleanConceptTermList(parsed.synonyms, 3, lemma),
              };
              mode = 'loopback-slm';
            }
          }
        }
      } catch (err) {
        telemLatencyMs = Date.now() - t0;
        transportFailed = true;
        errorReason = `Loopback request failed (${err instanceof Error ? err.message : String(err)})`;
      }

      if (transportFailed) break;

      if (!candidate) {
        const rejCat: LoopbackRejectionCategory =
          errorReason && /non-JSON/i.test(errorReason)
            ? 'non_json'
            : errorReason && /empty or echoed/i.test(errorReason)
              ? 'echo_definition'
              : 'transport_error';
        if (attempt < maxRetries && (rejCat === 'non_json' || rejCat === 'echo_definition')) {
          repairFeedback = `Your previous output for "${phrase}" was rejected (${errorReason}). Return ONLY valid JSON with a 1-word hypernym and a concrete English sentence explaining what "${phrase}" means without repeating "${phrase}".`;
          continue;
        }
        break;
      }

      const check = validateCompoundCandidate(candidate.definition);
      if (check.violations.length === 0) break;
      if (attempt < maxRetries) {
        repairFeedback = `Your previous definition for "${phrase}" (${JSON.stringify(candidate.definition)}) was rejected (${check.violations.join('; ')}). Return valid JSON with a 1-word hypernym and a concrete non-circular sentence explaining "${phrase}".`;
        continue;
      }
      break;
    }
  } else if (!candidate) {
    errorReason = options.endpointUrl
      ? 'Blocked non-loopback endpoint'
      : 'No local loopback LM URL configured';
  }

  let composedOffline = false;
  if (!candidate && options.allowOfflineCompose && modProf && headProf) {
    const composed = composeDeterministicCompoundGloss({ phrase, modifier, head }, lexicon);
    candidate = {
      hypernym: composed.hypernym,
      definition: composed.definition,
      components: parts,
      synonyms: [],
    };
    mode = 'offline-compositional';
    composedOffline = true;
  }

  if (!candidate) {
    if (telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'learn_compound',
        target: phrase,
        model: telemModel,
        mode: 'offline-tbd',
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        outcome: /HTTP|failed|abort|ECONNREFUSED/i.test(errorReason ?? '') ? 'transport_error' : 'unresolved',
        ...(errorReason ? { errorReason } : {}),
      });
    }
    return {
      phrase,
      lemma,
      components: parts,
      status: 'queued_tbd_offline',
      mode: 'offline-tbd',
      ...(errorReason ? { errorReason } : {}),
    };
  }

  if (!composedOffline) {
    const { violations, primaryCat } = validateCompoundCandidate(candidate.definition);
    if (violations.length > 0) {
      if (mode === 'loopback-slm' || telemPrompt) {
        emitLoopbackTransducerTelemetry({
          source: 'learn_compound',
          target: phrase,
          model: telemModel,
          mode,
          latencyMs: telemLatencyMs,
          prompt: telemPrompt,
          rawResponse: telemRawResponse,
          parsedCandidate: { ...candidate },
          outcome: 'rejected_by_verifier',
          ...(primaryCat ? { rejectionCategory: primaryCat } : {}),
          violations,
          errorReason: violations.join('; '),
        });
      }
      return {
        phrase,
        lemma,
        components: parts,
        status: 'rejected_by_verifier',
        mode,
        hypernym: candidate.hypernym,
        definition: candidate.definition,
        violations,
      };
    }
  }

  const isStubSynset = (s: LexicalSynsetNode): boolean =>
    s.id.endsWith('.part') || s.tags.includes('auto-hypernym') || s.status === 'tbd';
  let cleanHypernym = resolveCleanHypernym(candidate.hypernym ?? '', candidate.definition, lemma, 'NOUN', lexicon);
  const headSyns = lexicon.lookupSynsetsForWord(head, 'NOUN').filter((s) => !isStubSynset(s));
  if (cleanHypernym === 'entity' && headSyns[0]) {
    cleanHypernym = headSyns[0].lemma;
  }

  const rootFallback = defaultRootSynsetForPos('NOUN');
  const hypernymLookup = lexicon.lookupSynsetsForWord(cleanHypernym, 'NOUN').filter((s) => !isStubSynset(s));
  let parentSynsetId = hypernymLookup[0]?.id;

  if (
    !parentSynsetId &&
    cleanHypernym &&
    cleanHypernym !== 'entity' &&
    cleanHypernym !== lemma &&
    /^[a-z][a-z_-]{1,22}$/.test(cleanHypernym)
  ) {
    const parentCls = classifyEntitySig({
      title: cleanHypernym,
      body: candidate.definition,
      pos: 'NOUN',
      lexicalConceptMode: true,
    });
    const parentSig =
      quantizeUnitScoreToMilliInt(parentCls.confidence) >= 720 && parentCls.sig !== 'LOR' && parentCls.sig !== 'CPT'
        ? parentCls.sig
        : undefined;
    const parentSourceFamilyId = deriveWriteBoundarySourceFamilyId({
      actorKind: mode === 'loopback-slm' ? 'loopback-slm' : 'user',
      containerId: 'lexicon:compound',
      modelOrAuthorTag: mode === 'loopback-slm' ? 'loopback-slm' : 'manual',
    });
    const parentCommit = lexicon.commitLexicalProposal({
      lemma: cleanHypernym,
      pos: 'NOUN',
      gloss: `Taxonomic category containing concepts such as ${phrase}.`,
      ...(parentSig ? { sig: parentSig } : {}),
      hypernymId: rootFallback,
      tags: ['auto-hypernym', parentSourceFamilyId],
      reviewed: false,
      materializeMeronymStubs: false,
      actor: mode === 'loopback-slm' ? 'loopback:slm' : 'user:manual',
      rationale: `Auto-bootstrapped parent hypernym for compound "${phrase}"`,
    });
    parentSynsetId = parentCommit.committedSynset?.id;
  }
  parentSynsetId = parentSynsetId ?? rootFallback;

  const cleanSynonyms = cleanConceptTermList(candidate.synonyms ?? [], 3, lemma, cleanHypernym);
  const parentNode = parentSynsetId ? lexicon.getSynset(parentSynsetId) : undefined;
  const parentHasSpecificSig = Boolean(parentNode && !isStubSynset(parentNode) && parentNode.sig && parentNode.sig !== 'CPT');
  const termSigCls = parentHasSpecificSig
    ? null
    : classifyEntitySig({
      title: phrase,
      pos: 'NOUN',
      tags: cleanHypernym ? [cleanHypernym, ...parts] : parts,
      body: `${cleanHypernym} ${candidate.definition} ${parts.join(' ')} ${cleanSynonyms.join(' ')}`,
      lexicalConceptMode: true,
    });
  const explicitSig =
    termSigCls && quantizeUnitScoreToMilliInt(termSigCls.confidence) >= 720 && termSigCls.sig !== 'LOR' && termSigCls.sig !== 'CPT'
      ? termSigCls.sig
      : undefined;

  const hypernymChainLemmas = new Set<string>([cleanHypernym]);
  let walkNode = parentSynsetId ? lexicon.getSynset(parentSynsetId) : undefined;
  let walkGuard = 0;
  while (walkNode && walkGuard < 12) {
    hypernymChainLemmas.add(walkNode.lemma.toLowerCase());
    walkNode = walkNode.hypernymId ? lexicon.getSynset(walkNode.hypernymId) : undefined;
    walkGuard += 1;
  }
  const meronymComponents = parts.filter((p) => !hypernymChainLemmas.has(p));

  const compoundSourceFamilyId = deriveWriteBoundarySourceFamilyId({
    actorKind: mode === 'loopback-slm' ? 'loopback-slm' : 'user',
    containerId: 'lexicon:compound',
    modelOrAuthorTag: mode === 'loopback-slm' ? 'loopback-slm' : 'manual',
  });
  const commitRes = lexicon.commitLexicalProposal({
    lemma,
    pos: 'NOUN',
    gloss: candidate.definition,
    ...(explicitSig ? { sig: explicitSig } : {}),
    hypernymId: parentSynsetId,
    meronymParts: meronymComponents,
    synonyms: cleanSynonyms,
    tags: ['compound-concept', 'contextacy', compoundSourceFamilyId, ...parts],
    reviewed: false,
    materializeMeronymStubs: false,
    overwrite: Boolean(options.forceRefresh),
    actor: mode === 'loopback-slm' ? 'loopback:slm' : 'user:manual',
    rationale: `CONtextacy compound synthesis (${mode})`,
  });

  if (!commitRes.evaluation.ok || !commitRes.committedSynset) {
    return {
      phrase,
      lemma,
      components: parts,
      status: 'rejected_by_verifier',
      mode,
      hypernym: cleanHypernym,
      definition: candidate.definition,
      violations: commitRes.evaluation.reasons,
    };
  }

  const synsetId = commitRes.committedSynset.id;
  const committedSig = commitRes.committedSynset.sig;
  if (mode === 'loopback-slm' || telemPrompt) {
    emitLoopbackTransducerTelemetry({
      source: 'learn_compound',
      target: phrase,
      model: telemModel,
      mode,
      latencyMs: telemLatencyMs,
      prompt: telemPrompt,
      rawResponse: telemRawResponse,
      parsedCandidate: {
        synsetId,
        lemma,
        sig: committedSig,
        hypernym: cleanHypernym,
        parentSynsetId,
        definition: candidate.definition,
        components: parts,
      },
      outcome: 'accepted',
    });
  }

  const sftRecord = {
    id: `sft-ctx-${lemma}`,
    format: 'sft' as const,
    source: 'contextacy_compound',
    system: 'Odin CONtextacy Compound Synthesizer: emit verified hypernym, definition, and components for multi-word concepts.',
    prompt: `Define compound concept "${phrase}" for Odin Yggdrasil.`,
    chosen: JSON.stringify({
      phrase,
      lemma,
      sig: committedSig,
      hypernym: cleanHypernym,
      parentSynsetId,
      definition: candidate.definition,
      components: parts,
    }),
    metadata: { phrase, lemma, synsetId, sig: committedSig, parentSynsetId, mode },
  };

  return {
    phrase,
    lemma,
    components: parts,
    status: composedOffline ? 'composed_offline' : 'learned_and_committed',
    mode,
    synsetId,
    sig: committedSig,
    hypernym: cleanHypernym,
    definition: candidate.definition,
    synonyms: cleanSynonyms,
    sftRecord,
  };
}

// ── Question-Driven SIG Template & Synset Enrichment Resolvers ───────────────

export interface TargetedTemplateQuestionPrompt {
  system: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
}

export interface TemplateFieldResolutionResult {
  ok: boolean;
  status: 'staged_for_review' | 'unresolved' | 'rejected';
  mode: 'inward-memory' | 'loopback-slm' | 'offline-manual-candidate' | 'offline-tbd';
  fieldKey: string;
  fieldLabel: string;
  fieldType: MissingTemplateFieldGap['fieldType'];
  suggestedValue: string;
  evidenceQuote?: string;
  listItems: string[];
  linkedTargets: string[];
  confidence: number;
  reasoning: string;
  promptPreview: string;
  linkCheckNote?: string;
  errorReason?: string;
}

export interface SynsetEnrichmentResult {
  ok: boolean;
  status: 'staged_for_review' | 'unresolved' | 'rejected';
  mode: 'loopback-slm' | 'offline-manual-candidate' | 'offline-tbd';
  synsetId: string;
  lemma: string;
  field: SynsetEnrichmentGap['field'];
  question: string;
  definition?: string;
  hypernym?: string;
  meronyms?: string[];
  preconditions?: string[];
  effects?: string[];
  synonyms?: string[];
  errorReason?: string;
}

export function buildTargetedTemplateQuestionPrompt(
  gap: MissingTemplateFieldGap,
  loreContextText = '',
): TargetedTemplateQuestionPrompt {
  const ctxClean = String(loreContextText ?? '').trim().slice(0, 2000);
  const questions = (gap.questions ?? []).map((q) => String(q).trim()).filter(Boolean);
  if (gap.existingQuestion && !questions.includes(gap.existingQuestion)) {
    questions.unshift(gap.existingQuestion);
  }
  const examples = (gap.examples ?? []).map((e) => String(e).trim()).filter(Boolean).slice(0, 4);
  const linksTo = (gap.linksTo ?? []).map((l) => String(l).trim()).filter(Boolean);

  const system = [
    'You are an Odin Extractive Field Reader operating in STRICT EXTRACTIVE-ONLY MODE.',
    'Extract ONLY answers explicitly stated in the provided Odin Evidence & Context below.',
    'NEVER guess, invent, speculate, or use outside knowledge if a fact is not directly present in the provided Odin text.',
    'Copy a short verbatim substring from the provided Odin text into evidenceQuote supporting your value.',
    'Respond in strict JSON with keys: value (concise string), evidenceQuote (verbatim quote from provided Odin text, or ""), listItems (array of short strings), linkedTargets (array of up to 3 entity names named in the evidence), confidence (0..1), reasoning (short 1-sentence justification).',
    'If the provided Odin text does not explicitly answer the question, you MUST set value to "UNKNOWN", evidenceQuote to "", and confidence to 0.',
  ].join(' ');

  const promptParts: string[] = [];
  if (ctxClean) {
    promptParts.push(`=== ODIN EVIDENCE & CONTEXT ===\n${ctxClean}\n=== END ODIN EVIDENCE ===`);
  }
  promptParts.push(`Target Entity: ${gap.cardTitle} (SIG: ${gap.cardSig}, Template: ${gap.templateTitle})`);
  promptParts.push(`Field to Populate: ${gap.fieldLabel} (${gap.fieldKey}, type: ${gap.fieldType})`);
  if (gap.description) {
    promptParts.push(`Field Purpose: ${gap.description}`);
  }
  if (questions.length > 0) {
    promptParts.push(`Guiding Questions:\n${questions.map((q, i) => `  ${i + 1}. ${q}`).join('\n')}`);
  }
  if (examples.length > 0) {
    promptParts.push(`Format Examples: ${examples.join(' | ')}`);
  }
  if (linksTo.length > 0) {
    promptParts.push(
      `Expected Linked Target SIGs (links_to): [${linksTo.join(', ')}]. Place only target entities explicitly named in the evidence above in linkedTargets (max 3).`,
    );
  }

  const jsonSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      value: { type: 'string' },
      evidenceQuote: { type: 'string' },
      listItems: { type: 'array', items: { type: 'string' }, maxItems: 6 },
      linkedTargets: { type: 'array', items: { type: 'string' }, maxItems: 3 },
      confidence: { type: 'number' },
      reasoning: { type: 'string' },
    },
    required: ['value', 'evidenceQuote', 'listItems', 'linkedTargets', 'confidence', 'reasoning'],
  };

  return {
    system,
    prompt: promptParts.join('\n'),
    jsonSchema,
  };
}

function parseTemplateFieldJsonOrSalvage(raw: string): Record<string, unknown> | null {
  const cleaned = stripReasoningTags(raw);
  const fullMatch = /\{[\s\S]*\}/.exec(cleaned);
  if (fullMatch) {
    try {
      const parsed = JSON.parse(fullMatch[0]) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // fall through to salvage
    }
  }
  if (!cleaned.includes('{')) {
    const clean = cleaned.trim();
    if (clean && clean.length <= 280) {
      return { value: clean, evidenceQuote: '', listItems: [], linkedTargets: [], confidence: 0.55, reasoning: 'Plain-text LM answer' };
    }
    return null;
  }
  const value = extractJsonStringField(cleaned, ['value', 'answer', 'suggestedValue']);
  const evidenceQuote = extractJsonStringField(cleaned, ['evidenceQuote', 'quote', 'evidence', 'excerpt']);
  const listItems = extractJsonStringArrayField(cleaned, ['listItems', 'items', 'values']);
  const linkedTargets = extractJsonStringArrayField(cleaned, ['linkedTargets', 'targets', 'links']);
  const reasoning = extractJsonStringField(cleaned, ['reasoning', 'rationale']);
  if (!value && listItems.length === 0) return null;
  return { value, evidenceQuote, listItems, linkedTargets, confidence: 0.6, reasoning };
}

function cleanShortEntityNameList(
  raw: unknown,
  cap: number,
  selfTitle: string,
  forbiddenRefs: readonly string[] = [],
): string[] {
  if (!Array.isArray(raw)) return [];
  const selfLow = selfTitle.trim().toLowerCase();
  const forbiddenSet = new Set(forbiddenRefs.map((r) => String(r ?? '').trim().toLowerCase()).filter(Boolean));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = String(item ?? '')
      .replace(/^\[\[|\]\]$/g, '')
      .trim();
    if (clean.length < 2 || clean.length > 48) continue;
    const low = clean.toLowerCase();
    if (low === selfLow || low === 'unknown' || low === 'none' || low === 'n/a' || low === 'tbd') continue;
    if (forbiddenSet.has(low)) continue;
    if (isReservedSigOrSystemRef(clean, { strictUppercaseSig: true }) || isNuidOrLoreDirective(clean)) continue;
    if (seen.has(low)) continue;
    seen.add(low);
    out.push(clean);
    if (out.length >= cap) break;
  }
  return out;
}

const EVIDENCE_STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'you', 'with', 'that', 'this', 'from', 'into',
  'was', 'were', 'has', 'have', 'had', 'his', 'her', 'its', 'their', 'they', 'she', 'him',
  'who', 'whom', 'what', 'which', 'where', 'when', 'been', 'being', 'will', 'would', 'could',
  'should', 'can', 'may', 'might', 'does', 'did', 'done', 'than', 'then', 'about', 'also',
  'there', 'here', 'some', 'any', 'each', 'very', 'more', 'most', 'only', 'such', 'same',
]);

const FIELD_HEDGING_OR_REFUSAL_RE =
  /\b(?:i\s+don'?t\s+know|do\s+not\s+know|not\s+mentioned|no\s+information|cannot\s+determine|can'?t\s+determine|not\s+stated|not\s+specified|no\s+mention|not\s+provided|does\s+not\s+mention|doesn'?t\s+mention|not\s+explicitly\s+stated|no\s+evidence|unsure|unknown\s+from\s+(?:the\s+)?(?:text|context|evidence)|unable\s+to\s+determine)\b/i;

function normalizeEvidenceCompareText(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSubstantiveEvidenceTokens(raw: string): string[] {
  const norm = normalizeEvidenceCompareText(raw);
  if (!norm) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of norm.split(' ')) {
    if (!w || w.length < 2) continue;
    if (EVIDENCE_STOPWORDS.has(w)) continue;
    if (!seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

function verifyExtractedFieldAgainstEvidence(
  suggestedValue: string,
  evidenceQuote: string,
  evidenceSourceText: string,
): { ok: boolean; errorReason?: string; sanitizedQuote: string } {
  const normEv = normalizeEvidenceCompareText(evidenceSourceText);
  const evTokenSet = new Set(normEv.split(' ').filter(Boolean));
  const hasToken = (tok: string) => {
    if (evTokenSet.has(tok)) return true;
    if (tok.length >= 5) {
      for (const et of evTokenSet) {
        if (et.length >= 5 && (et.startsWith(tok.slice(0, 5)) || tok.startsWith(et.slice(0, 5)))) {
          if (Math.abs(et.length - tok.length) <= 3) return true;
        }
      }
    }
    return false;
  };

  let sanitizedQuote = evidenceQuote.trim().slice(0, 240);
  if (sanitizedQuote.length >= 6) {
    const normQuote = normalizeEvidenceCompareText(sanitizedQuote);
    const quoteTokens = extractSubstantiveEvidenceTokens(sanitizedQuote);
    const exactSub = normQuote.length >= 10 && normEv.includes(normQuote);
    const matchedQuoteToks = quoteTokens.filter(hasToken).length;
    const quoteRatio = quoteTokens.length > 0 ? matchedQuoteToks / quoteTokens.length : 0;
    if (!exactSub && (quoteTokens.length === 0 || quoteRatio < 0.75)) {
      return {
        ok: false,
        sanitizedQuote: '',
        errorReason: 'Rejected ungrounded hallucination: evidenceQuote not found in Odin evidence.',
      };
    }
  } else {
    sanitizedQuote = '';
  }

  // Reject negation flips between suggestedValue and matched evidence/quote
  const negationRe = /\b(?:not|never|cannot|can't|doesn't|didn't|won't|neither|nor|none)\b/i;
  const valHasNeg = negationRe.test(suggestedValue);
  const compareSlice = sanitizedQuote ? `${sanitizedQuote} ${evidenceSourceText}` : evidenceSourceText;
  const evSentences = compareSlice
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const valTokens = extractSubstantiveEvidenceTokens(suggestedValue);
  if (valTokens.length > 0) {
    let bestSent = '';
    let bestOverlap = 0;
    for (const s of evSentences) {
      const sToks = new Set(extractSubstantiveEvidenceTokens(s));
      let overlap = 0;
      for (const vt of valTokens) {
        if (sToks.has(vt)) overlap += 1;
      }
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestSent = s;
      }
    }
    if (bestSent && bestOverlap >= 1 && valHasNeg !== negationRe.test(bestSent)) {
      return {
        ok: false,
        sanitizedQuote,
        errorReason: 'Rejected ungrounded hallucination: negation polarity conflicts with Odin evidence.',
      };
    }
  }

  // Every mid-sentence capitalized proper noun in suggestedValue must appear in evidence
  const capMatches = Array.from(suggestedValue.matchAll(/\b([A-Z][a-z]{2,24})\b/g));
  for (const m of capMatches) {
    const idx = m.index ?? 0;
    const capWord = m[1];
    const lowCap = capWord.toLowerCase();
    if (idx === 0 && (hasToken(lowCap) || EVIDENCE_STOPWORDS.has(lowCap))) continue;
    if (idx > 0 && !EVIDENCE_STOPWORDS.has(lowCap) && !hasToken(lowCap)) {
      return {
        ok: false,
        sanitizedQuote,
        errorReason: `Rejected ungrounded hallucination: named entity "${capWord}" is not present in Odin evidence.`,
      };
    }
  }

  if (valTokens.length === 0) {
    const normVal = normalizeEvidenceCompareText(suggestedValue);
    if (!normVal || !normEv.includes(normVal)) {
      return {
        ok: false,
        sanitizedQuote,
        errorReason: 'Rejected ungrounded hallucination: suggested value contains no tokens grounded in Odin evidence.',
      };
    }
    return { ok: true, sanitizedQuote };
  }

  const matchedVal = valTokens.filter(hasToken).length;
  const minRequiredRatio = valTokens.length <= 2 ? 1.0 : sanitizedQuote ? 0.5 : 0.65;
  if (matchedVal / valTokens.length < minRequiredRatio) {
    return {
      ok: false,
      sanitizedQuote,
      errorReason: 'Rejected ungrounded hallucination: suggested value not supported by Odin vault evidence.',
    };
  }
  return { ok: true, sanitizedQuote };
}

/**
 * Deterministic inward-first field extractor over Odin's own card evidence and mentions.
 * High-precision pass runs unconditionally when inward mentions are supplied;
 * sentence fallback runs only when no loopback LM is available (`allowSentenceFallback: true`).
 */
export function extractTemplateFieldFromInwardEvidence(
  gap: MissingTemplateFieldGap,
  evidenceSourceText: string,
  inwardMentions: readonly InwardMentionRecord[] = [],
  opts: { allowSentenceFallback?: boolean } = {},
): {
  value: string;
  evidenceQuote: string;
  listItems: string[];
  linkedTargets: string[];
  confidence: number;
  reasoning: string;
} | null {
  const evText = String(evidenceSourceText ?? '').trim();
  if (!evText && inwardMentions.length === 0) return null;

  const keyNorm = String(gap.fieldKey ?? '').trim().toLowerCase();
  const labelNorm = String(gap.fieldLabel ?? '').trim().toLowerCase();
  const keyBase = keyNorm.replace(/^(?:per|loc|org|itm|evt|fac|cpt|spc|lor)_/, '');
  const fieldWords = Array.from(
    new Set(
      `${keyBase} ${labelNorm}`
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !EVIDENCE_STOPWORDS.has(w)),
    ),
  );
  const titleEsc = String(gap.cardTitle ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isTbdVal = (v: string) => !v || /^\[?(?:tbd|to be determined|unknown|n\/a|none)\]?$/i.test(v.trim());

  // 1. Exact [FIELDS "..."] or key: value match inside evidence text
  for (const candKey of Array.from(new Set([keyNorm, keyBase, labelNorm].filter(Boolean)))) {
    const kEsc = candKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const kvRe = new RegExp(`(?:^|[;\\n])\\s*${kEsc}\\s*[:=]\\s*([^;\\n]{2,180})`, 'i');
    const m = kvRe.exec(evText);
    if (m && m[1] && !isTbdVal(m[1])) {
      const val = m[1].trim().slice(0, 180);
      if (val && !FIELD_HEDGING_OR_REFUSAL_RE.test(val)) {
        return {
          value: val,
          evidenceQuote: m[0].replace(/^[;\s]+/, '').trim().slice(0, 220),
          listItems: [],
          linkedTargets: [],
          confidence: 0.9,
          reasoning: `Matched existing structured field "${candKey}" from Odin vault evidence.`,
        };
      }
    }
  }

  // 2. Explicit LINK / relation match from evidence lines & inwardMentions
  const wantsLocation = /\b(?:loc|location|place|places|home|origin|base|region|residence|setting|where)\b/i.test(`${keyNorm} ${labelNorm}`);
  const wantsAffil = /\b(?:affil|faction|guild|org|organization|group|allegiance|order|membership|team)\b/i.test(`${keyNorm} ${labelNorm}`);
  const wantsRelationLink = gap.fieldType === 'link' || gap.linksTo.length > 0 || /\b(?:rel|relation|ally|allies|contact|member|link|linked|parent|owner|holder|role)\b/i.test(`${keyNorm} ${labelNorm}`);

  const linkLineRe = /\[LINK\s+"[^"]+"\s+>>([a-z0-9_ -]+)>>\s+"([^"]+)"\](?::\s*([^\n]{0,200}))?/gi;
  const matchedLinks: Array<{ rel: string; target: string; line: string }> = [];
  let lm: RegExpExecArray | null;
  while ((lm = linkLineRe.exec(evText)) !== null) {
    matchedLinks.push({ rel: lm[1].trim().toLowerCase(), target: lm[2].trim(), line: lm[0].slice(0, 220) });
  }
  const relMatchesWanted = (rel: string): boolean => {
    if (wantsLocation) return /\b(?:loc|located_in|lives_in|based_in|from|near|in|resides_in|hails_from)\b/.test(rel);
    if (wantsAffil) return /\b(?:member_of|belongs_to|allied_with|serves|leads|affiliated_with|part_of|founded)\b/.test(rel);
    return wantsRelationLink;
  };
  const prioritizedLink = matchedLinks.find((l) => relMatchesWanted(l.rel));
  if (prioritizedLink) {
    const val = prioritizedLink.target.slice(0, 180);
    return {
      value: val,
      evidenceQuote: prioritizedLink.line,
      listItems: gap.fieldType === 'list' || gap.fieldType === 'link' ? [val] : [],
      linkedTargets: gap.linksTo.length > 0 ? [val] : [],
      confidence: 0.86,
      reasoning: `Derived directly from Odin graph link (${prioritizedLink.rel} -> ${val}).`,
    };
  }
  for (const m of inwardMentions) {
    for (const relStr of m.relations ?? []) {
      const parts = String(relStr).trim().split(/\s+/);
      if (parts.length < 2) continue;
      const rel = parts[0].toLowerCase();
      const target = parts.slice(1).join(' ').trim();
      if (!target || !relMatchesWanted(rel)) continue;
      const evLow = normalizeEvidenceCompareText(evText);
      const tgtNorm = normalizeEvidenceCompareText(target);
      if (!evText || !tgtNorm || !evLow.includes(tgtNorm)) continue;
      return {
        value: target.slice(0, 180),
        evidenceQuote: target.slice(0, 220),
        listItems: gap.fieldType === 'list' || gap.fieldType === 'link' ? [target] : [],
        linkedTargets: gap.linksTo.length > 0 ? [target] : [],
        confidence: 0.84,
        reasoning: `Derived from inward mention relation (${rel} ${target}).`,
      };
    }
  }

  // 3. Copula match for role / occupation / title / identity / type / description
  const wantsRoleOrDef = /\b(?:role|occupation|title|summary|desc|description|type|species|category|identity|nature|purpose|function)\b/i.test(`${keyNorm} ${labelNorm}`);
  if (wantsRoleOrDef && titleEsc) {
    const copulaRe = new RegExp(`\\b${titleEsc}\\b\\s+(?:is|was|are|were)\\s+(?:an?|the)\\s+([^.;,\\n]{3,110})`, 'i');
    const cm = copulaRe.exec(evText);
    if (cm && cm[1] && !isTbdVal(cm[1])) {
      const val = cm[1].trim().slice(0, 160);
      return {
        value: val,
        evidenceQuote: cm[0].trim().slice(0, 220),
        listItems: [],
        linkedTargets: [],
        confidence: 0.82,
        reasoning: `Extracted verbatim defining clause for "${gap.cardTitle}" from Odin prose.`,
      };
    }
  }

  // 4. Number field match
  if (gap.fieldType === 'number') {
    const sents = evText.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
    for (const s of sents) {
      const sLow = s.toLowerCase();
      if (fieldWords.some((w) => sLow.includes(w))) {
        const nm = /\b(-?\d+(?:\.\d+)?)\b/.exec(s);
        if (nm && nm[1]) {
          return {
            value: nm[1],
            evidenceQuote: s.slice(0, 220),
            listItems: [],
            linkedTargets: [],
            confidence: 0.8,
            reasoning: `Extracted numeric value from sentence matching "${gap.fieldLabel}".`,
          };
        }
      }
    }
  }

  if (!opts.allowSentenceFallback) return null;

  // 5. Offline-only fallback: pick highest-scoring substantive sentence from Odin evidence
  const rawLines = evText.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const candidateSents: string[] = [];
  for (const line of rawLines) {
    const stripped = line
      .replace(/^\[(?:SELF|FIELDS|LINK|PASSAGE|MENTION)[^\]]*\]:\s*/i, '')
      .trim();
    if (!stripped) continue;
    for (const s of stripped.split(/(?<=[.!?])\s+/)) {
      const clean = s.trim();
      if (clean.length < 16 || /^\[?(?:tbd|extracted from|mentioned in|ingested)/i.test(clean)) continue;
      if (FIELD_HEDGING_OR_REFUSAL_RE.test(clean)) continue;
      candidateSents.push(clean);
    }
  }
  if (candidateSents.length === 0) return null;

  const qWords = (gap.questions ?? [])
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !EVIDENCE_STOPWORDS.has(w));
  const targetTokens = Array.from(new Set([...fieldWords, ...qWords]));
  const titleLow = String(gap.cardTitle ?? '').trim().toLowerCase();

  let bestSent = candidateSents[0];
  let bestScore = -1;
  for (const s of candidateSents) {
    const sLow = s.toLowerCase();
    let score = 0;
    for (const t of targetTokens) {
      if (sLow.includes(t)) score += 3;
    }
    if (titleLow && sLow.includes(titleLow)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      bestSent = s;
    }
  }
  const val = bestSent.slice(0, 180).trim();
  const quote = bestSent.slice(0, 220).trim();
  return {
    value: val,
    evidenceQuote: quote,
    listItems: gap.fieldType === 'list' ? [val] : [],
    linkedTargets: [],
    confidence: bestScore > 0 ? 0.72 : 0.6,
    reasoning: `Extracted grounded evidence offline for "${gap.fieldLabel}" without an external LM.`,
  };
}

export async function resolveTemplateFieldGapWithLoopback(
  gap: MissingTemplateFieldGap,
  options: {
    loreContextText?: string;
    groundedEvidenceText?: string;
    inwardMentions?: readonly InwardMentionRecord[];
    requireGroundedEvidence?: boolean;
    endpointUrl?: string;
    modelName?: string;
    apiFormat?: LoopbackApiFormat;
    timeoutMs?: number;
    manualCandidate?: {
      value: string;
      evidenceQuote?: string;
      listItems?: string[];
      linkedTargets?: string[];
      confidence?: number;
      reasoning?: string;
    };
  } = {},
): Promise<TemplateFieldResolutionResult> {
  const evidenceSourceText = String(options.groundedEvidenceText ?? options.loreContextText ?? '').trim();
  const requireGrounded = options.manualCandidate
    ? options.requireGroundedEvidence === true
    : (options.requireGroundedEvidence ?? true);
  const promptPkg = buildTargetedTemplateQuestionPrompt(gap, evidenceSourceText);
  const promptPreview = promptPkg.prompt.slice(0, 600);
  let candidate = options.manualCandidate ?? null;
  let mode: TemplateFieldResolutionResult['mode'] = candidate ? 'offline-manual-candidate' : 'offline-tbd';
  let errorReason: string | undefined;

  if (!candidate && requireGrounded && evidenceSourceText.replace(/\s+/g, '').length < 20) {
    return {
      ok: false,
      status: 'unresolved',
      mode: 'offline-tbd',
      fieldKey: gap.fieldKey,
      fieldLabel: gap.fieldLabel,
      fieldType: gap.fieldType,
      suggestedValue: '',
      listItems: [],
      linkedTargets: [],
      confidence: 0,
      reasoning: '',
      promptPreview,
      errorReason: 'Insufficient Odin vault evidence to extract field without guessing.',
    };
  }

  if (!candidate && options.inwardMentions?.length) {
    const highPrec = extractTemplateFieldFromInwardEvidence(gap, evidenceSourceText, options.inwardMentions, {
      allowSentenceFallback: false,
    });
    if (highPrec) {
      candidate = highPrec;
      mode = 'inward-memory';
    }
  }

  if (!candidate && options.endpointUrl && isLoopbackEndpoint(options.endpointUrl)) {
    const isOpenAi = options.apiFormat === 'openai-compat' || options.endpointUrl.includes('/chat/completions');
    const endpointUrl = options.endpointUrl;
    try {
      const respData = await withLoopbackLmLock(
        { source: 'sig-template-field', label: `${gap.cardTitle}.${gap.fieldKey}`, priority: 'passive' },
        async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 45_000);
          try {
            const resp = await loopbackFetch(endpointUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                isOpenAi
                  ? {
                    model: options.modelName || 'qwen2.5:0.5b',
                    messages: [
                      { role: 'system', content: promptPkg.system },
                      { role: 'user', content: promptPkg.prompt },
                    ],
                    temperature: 0.1,
                    max_tokens: 240,
                  }
                  : {
                    model: options.modelName || 'qwen2.5:0.5b',
                    system: promptPkg.system,
                    prompt: promptPkg.prompt,
                    format: promptPkg.jsonSchema,
                    stream: false,
                    context: [],
                    keep_alive: '2m',
                    options: { temperature: 0.1, repeat_penalty: 1.15, num_predict: 240, num_ctx: 2048 },
                  },
              ),
              signal: controller.signal,
            });
            if (!resp.ok) {
              const errBody = await resp.text().catch(() => '');
              return { ok: false as const, status: resp.status, errBody };
            }
            const data = (await resp.json()) as {
              response?: string;
              choices?: Array<{ message?: { content?: string } }>;
            };
            return { ok: true as const, data };
          } finally {
            clearTimeout(timer);
          }
        },
      );
      if (!respData.ok) {
        errorReason = `Loopback HTTP ${respData.status}${respData.errBody ? `: ${respData.errBody.slice(0, 140)}` : ''}`;
      } else {
        const raw = String(respData.data.response ?? respData.data.choices?.[0]?.message?.content ?? '').trim();
        const parsed = parseTemplateFieldJsonOrSalvage(raw);
        if (!parsed) {
          errorReason = `LM returned unusable reply: ${raw.slice(0, 120) || '(empty)'}`;
        } else {
          candidate = {
            value: String(parsed.value ?? '').trim(),
            evidenceQuote: String(parsed.evidenceQuote ?? parsed.quote ?? '').trim(),
            listItems: Array.isArray(parsed.listItems) ? parsed.listItems.map((x) => String(x)) : [],
            linkedTargets: Array.isArray(parsed.linkedTargets) ? parsed.linkedTargets.map((x) => String(x)) : [],
            confidence: Number.isFinite(Number(parsed.confidence)) ? Number(parsed.confidence) : 0.65,
            reasoning: String(parsed.reasoning ?? '').trim(),
          };
          mode = 'loopback-slm';
        }
      }
    } catch (err) {
      errorReason = `Loopback request failed (${err instanceof Error ? err.message : String(err)})`;
    }
  } else if (!candidate) {
    const offlineFallback = extractTemplateFieldFromInwardEvidence(
      gap,
      evidenceSourceText,
      options.inwardMentions,
      { allowSentenceFallback: true },
    );
    if (offlineFallback) {
      candidate = offlineFallback;
      mode = 'inward-memory';
      errorReason = undefined;
    } else {
      errorReason = options.endpointUrl
        ? 'Blocked non-loopback endpoint'
        : 'No local loopback LM URL configured';
    }
  }

  if (!candidate) {
    return {
      ok: false,
      status: 'unresolved',
      mode: 'offline-tbd',
      fieldKey: gap.fieldKey,
      fieldLabel: gap.fieldLabel,
      fieldType: gap.fieldType,
      suggestedValue: '',
      listItems: [],
      linkedTargets: [],
      confidence: 0,
      reasoning: '',
      promptPreview,
      ...(errorReason ? { errorReason } : {}),
    };
  }

  const rawListItems = Array.isArray(candidate.listItems)
    ? candidate.listItems.map((s) => String(s ?? '').trim()).filter((s) => s.length > 0 && s.length <= 80).slice(0, 6)
    : [];
  let suggestedValue = String(candidate.value ?? '').trim().slice(0, 320);
  if (!suggestedValue && rawListItems.length > 0) {
    suggestedValue = rawListItems.join(', ').slice(0, 320);
  }

  const isBlankOrUnknown =
    !suggestedValue ||
    /^(?:unknown|n\/a|none|null|tbd|not applicable|unspecified|\[(?:tbd|to be determined)[^\]]*\])$/i.test(suggestedValue);
  if (isBlankOrUnknown) {
    return {
      ok: false,
      status: 'unresolved',
      mode,
      fieldKey: gap.fieldKey,
      fieldLabel: gap.fieldLabel,
      fieldType: gap.fieldType,
      suggestedValue: '',
      listItems: [],
      linkedTargets: [],
      confidence: 0,
      reasoning: candidate.reasoning ?? '',
      promptPreview,
      errorReason: 'LM reported UNKNOWN or blank answer for template field.',
    };
  }

  if (FIELD_HEDGING_OR_REFUSAL_RE.test(suggestedValue)) {
    return {
      ok: false,
      status: 'unresolved',
      mode,
      fieldKey: gap.fieldKey,
      fieldLabel: gap.fieldLabel,
      fieldType: gap.fieldType,
      suggestedValue: '',
      listItems: [],
      linkedTargets: [],
      confidence: 0,
      reasoning: candidate.reasoning ?? '',
      promptPreview,
      errorReason: 'Evidence does not state this field (needs user input or new source).',
    };
  }

  const lowVal = suggestedValue.toLowerCase();
  const q0 = (gap.questions?.[0] ?? '').trim().toLowerCase();
  if (
    hasCorruptedOrForeignScript(suggestedValue) ||
    /@(?:lore_context|query|concept|act|task|method)\b|\b(?:odin\s+core|anchored\s+domain\s+nodes)\b/i.test(suggestedValue) ||
    /^[A-Z]{2,4}(?:\s*[,/|]\s*[A-Z]{2,4})+$/.test(suggestedValue.trim()) ||
    lowVal.includes('guiding questions:') ||
    (q0 && q0.length >= 12 && lowVal === q0)
  ) {
    return {
      ok: false,
      status: 'rejected',
      mode,
      fieldKey: gap.fieldKey,
      fieldLabel: gap.fieldLabel,
      fieldType: gap.fieldType,
      suggestedValue,
      listItems: rawListItems,
      linkedTargets: [],
      confidence: 0,
      reasoning: candidate.reasoning ?? '',
      promptPreview,
      errorReason: 'Rejected system directive, SIG echo, corrupted script, or echoed prompt question.',
    };
  }

  if (gap.fieldType === 'number') {
    const cleanedNum = suggestedValue.replace(/,/g, '');
    if (!/^-?\d+(?:\.\d+)?/.test(cleanedNum)) {
      return {
        ok: false,
        status: 'rejected',
        mode,
        fieldKey: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        fieldType: gap.fieldType,
        suggestedValue,
        listItems: rawListItems,
        linkedTargets: [],
        confidence: 0,
        reasoning: candidate.reasoning ?? '',
        promptPreview,
        errorReason: `Field "${gap.fieldLabel}" expects numeric type, got "${suggestedValue}".`,
      };
    }
  }

  const listItems =
    rawListItems.length > 0
      ? rawListItems
      : gap.fieldType === 'list' || gap.fieldType === 'link'
        ? suggestedValue
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 6)
        : [];

  let verifiedEvidenceQuote = '';
  if (requireGrounded) {
    const evCheck = verifyExtractedFieldAgainstEvidence(
      suggestedValue,
      String(candidate.evidenceQuote ?? ''),
      evidenceSourceText,
    );
    if (!evCheck.ok) {
      return {
        ok: false,
        status: 'rejected',
        mode,
        fieldKey: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        fieldType: gap.fieldType,
        suggestedValue,
        listItems: rawListItems,
        linkedTargets: [],
        confidence: 0,
        reasoning: candidate.reasoning ?? '',
        promptPreview,
        errorReason: evCheck.errorReason || 'Rejected ungrounded hallucination.',
      };
    }
    verifiedEvidenceQuote = evCheck.sanitizedQuote;
  } else {
    verifiedEvidenceQuote = String(candidate.evidenceQuote ?? '').trim().slice(0, 240);
  }

  const normEvForTargets = requireGrounded ? normalizeEvidenceCompareText(evidenceSourceText) : '';
  const linkedTargets =
    gap.linksTo.length > 0
      ? cleanShortEntityNameList(
        candidate.linkedTargets && candidate.linkedTargets.length > 0
          ? candidate.linkedTargets
          : gap.fieldType === 'link'
            ? listItems
            : [],
        3,
        gap.cardTitle,
        gap.linksTo,
      ).filter((t) => !requireGrounded || normEvForTargets.includes(normalizeEvidenceCompareText(t)))
      : [];

  const linkValidationPreview =
    gap.linksTo.length > 0
      ? `Expected target SIGs: [${gap.linksTo.join(', ')}]${linkedTargets.length > 0 ? `; proposed targets: ${linkedTargets.join(', ')}` : ''}`
      : undefined;

  return {
    ok: true,
    status: 'staged_for_review',
    mode,
    fieldKey: gap.fieldKey,
    fieldLabel: gap.fieldLabel,
    fieldType: gap.fieldType,
    suggestedValue,
    ...(verifiedEvidenceQuote ? { evidenceQuote: verifiedEvidenceQuote } : {}),
    listItems,
    linkedTargets,
    confidence: Math.max(0, Math.min(1, Number(candidate.confidence ?? 0.7))),
    reasoning: String(candidate.reasoning ?? '').trim().slice(0, 240),
    promptPreview,
    ...(linkValidationPreview ? { linkCheckNote: linkValidationPreview } : {}),
  };
}

function cleanSymbolicTokenList(v: unknown, cap: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    const clean = String(item ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (clean.length < 2 || clean.length > 32) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= cap) break;
  }
  return out;
}

export async function enrichSynsetGapWithLoopback(
  synset: LexicalSynsetNode,
  gap: SynsetEnrichmentGap,
  options: {
    endpointUrl?: string;
    modelName?: string;
    apiFormat?: LoopbackApiFormat;
    timeoutMs?: number;
    manualCandidate?: {
      definition?: string;
      hypernym?: string;
      meronyms?: string[];
      preconditions?: string[];
      effects?: string[];
      synonyms?: string[];
    };
  } = {},
): Promise<SynsetEnrichmentResult> {
  const lexicon = getDefaultYggdrasilLexicon();
  let candidate = options.manualCandidate ?? null;
  let mode: SynsetEnrichmentResult['mode'] = candidate ? 'offline-manual-candidate' : 'offline-tbd';
  let errorReason: string | undefined;
  let telemPrompt = '';
  let telemRawResponse = '';
  let telemLatencyMs = 0;
  const telemModel = options.modelName || 'qwen2.5:0.5b';

  if (!candidate && options.endpointUrl && isLoopbackEndpoint(options.endpointUrl)) {
    const isPlaceholderStub =
      synset.status === 'tbd' ||
      synset.id.endsWith('.part') ||
      synset.tags.includes('auto-hypernym') ||
      /^Component\/phase of\b/i.test(synset.gloss) ||
      /^Taxonomic category containing\b/i.test(synset.gloss);
    const prompt = [
      `Concept: "${synset.lemma}" (POS: ${synset.pos}, SIG: ${synset.sig}, Synset ID: ${synset.id})`,
      !isPlaceholderStub && synset.gloss ? `Current Gloss: ${synset.gloss}` : '',
      !isPlaceholderStub && synset.hypernymId ? `Current Hypernym: ${synset.hypernymId}` : '',
      isPlaceholderStub && gap.field === 'definition'
        ? `Define the real-world English word "${synset.lemma}" (${synset.pos}) from scratch. Never write "taxonomic category" or "component or phase".`
        : `Yggdrasil Field Gap (${gap.fieldLabel}): ${gap.question}`,
      gap.field === 'definition'
        ? 'Respond in JSON with factual dictionary definition, single-word singular hypernym, up to 4 single-word meronyms, and up to 2 synonyms.'
        : gap.field === 'meronym_parts'
          ? `Respond in JSON with 2-5 distinct single-word physical parts or sub-components of "${synset.lemma}" in meronyms. Example: {"meronyms":["part_a","part_b","part_c"],"note":"physical parts"}.`
          : 'Respond in JSON with 1-4 concise snake_case preconditions and effects for this action verb.',
    ]
      .filter(Boolean)
      .join('\n');
    telemPrompt = prompt;

    const schema =
      gap.field === 'meronym_parts'
        ? {
          type: 'object',
          properties: {
            meronyms: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 5 },
            note: { type: 'string' },
          },
          required: ['meronyms'],
        }
        : gap.field === 'preconditions' || gap.field === 'effects'
          ? {
            type: 'object',
            properties: {
              preconditions: { type: 'array', items: { type: 'string' }, maxItems: 4 },
              effects: { type: 'array', items: { type: 'string' }, maxItems: 4 },
            },
            required: ['preconditions', 'effects'],
          }
          : {
            type: 'object',
            properties: {
              hypernym: { type: 'string' },
              definition: { type: 'string' },
              meronyms: { type: 'array', items: { type: 'string' }, maxItems: 4 },
              synonyms: { type: 'array', items: { type: 'string' }, maxItems: 2 },
            },
            required: ['hypernym', 'definition', 'meronyms', 'synonyms'],
          };

    const isOpenAi = options.apiFormat === 'openai-compat' || options.endpointUrl.includes('/chat/completions');
    const endpointUrl = options.endpointUrl;
    const t0 = Date.now();
    try {
      const respData = await withLoopbackLmLock(
        { source: 'synset-enrichment', label: `${synset.id}:${gap.field}`, priority: 'passive' },
        async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 45_000);
          try {
            const resp = await loopbackFetch(endpointUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                isOpenAi
                  ? {
                    model: telemModel,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: 0.1,
                    max_tokens: 180,
                  }
                  : {
                    model: telemModel,
                    prompt,
                    format: schema,
                    stream: false,
                    context: [],
                    keep_alive: '2m',
                    options: { temperature: 0.1, repeat_penalty: 1.2, num_predict: 180, num_ctx: 2048 },
                  },
              ),
              signal: controller.signal,
            });
            if (!resp.ok) {
              const errBody = await resp.text().catch(() => '');
              return { ok: false as const, status: resp.status, errBody };
            }
            const data = (await resp.json()) as {
              response?: string;
              choices?: Array<{ message?: { content?: string } }>;
            };
            return { ok: true as const, data };
          } finally {
            clearTimeout(timer);
          }
        },
      );
      telemLatencyMs = Date.now() - t0;
      if (!respData.ok) {
        errorReason = `Loopback HTTP ${respData.status}${respData.errBody ? `: ${respData.errBody.slice(0, 140)}` : ''}`;
      } else {
        const raw = String(respData.data.response ?? respData.data.choices?.[0]?.message?.content ?? '').trim();
        telemRawResponse = raw;
        let parsed = parseConceptJsonOrSalvage(raw);
        if (!parsed && raw.includes('{')) {
          const salvagedMeronyms = extractJsonStringArrayField(raw, ['meronyms', 'parts', 'components']);
          const salvagedPre = extractJsonStringArrayField(raw, ['preconditions']);
          const salvagedEff = extractJsonStringArrayField(raw, ['effects']);
          if (salvagedMeronyms.length > 0 || salvagedPre.length > 0 || salvagedEff.length > 0) {
            parsed = { meronyms: salvagedMeronyms, preconditions: salvagedPre, effects: salvagedEff };
          }
        }
        if (!parsed) {
          errorReason = `LM returned non-JSON synset enrichment: ${raw.slice(0, 120) || '(empty)'}`;
        } else {
          const rawMero = Array.isArray(parsed.meronyms)
            ? parsed.meronyms
            : Array.isArray(parsed.parts)
              ? parsed.parts
              : typeof parsed.meronyms === 'string'
                ? parsed.meronyms.split(/[,;]+/)
                : [];
          candidate = {
            definition: String(parsed.definition ?? parsed.gloss ?? '').trim(),
            hypernym: String(parsed.hypernym ?? parsed.parent ?? '').trim(),
            meronyms: cleanConceptTermList(rawMero, 5, synset.lemma),
            preconditions: cleanSymbolicTokenList(parsed.preconditions, 4),
            effects: cleanSymbolicTokenList(parsed.effects, 4),
            synonyms: cleanConceptTermList(parsed.synonyms, 3, synset.lemma),
          };
          mode = 'loopback-slm';
        }
      }
    } catch (err) {
      telemLatencyMs = Date.now() - t0;
      errorReason = `Loopback request failed (${err instanceof Error ? err.message : String(err)})`;
    }
  } else if (!candidate) {
    errorReason = options.endpointUrl
      ? 'Blocked non-loopback endpoint'
      : 'No local loopback LM URL configured';
  }

  if (!candidate) {
    if (telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'synset_enrichment',
        target: `${synset.id}:${gap.field}`,
        model: telemModel,
        mode: 'offline-tbd',
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        outcome: errorReason && /non-JSON/i.test(errorReason) ? 'unresolved' : 'transport_error',
        rejectionCategory: errorReason && /non-JSON/i.test(errorReason) ? 'non_json' : 'transport_error',
        ...(errorReason ? { errorReason } : {}),
      });
    }
    return {
      ok: false,
      status: 'unresolved',
      mode: 'offline-tbd',
      synsetId: synset.id,
      lemma: synset.lemma,
      field: gap.field,
      question: gap.question,
      ...(errorReason ? { errorReason } : {}),
    };
  }

  if (gap.field === 'definition') {
    const def = String(candidate.definition ?? '').trim();
    if (
      !def ||
      hasCorruptedOrForeignScript(def) ||
      isEchoDefinition(def) ||
      isCircularOrLowInfoGloss(synset.lemma, def) ||
      isMetaPlaceholderGloss(def)
    ) {
      const rejCat: LoopbackRejectionCategory = !def
        ? 'unknown_or_blank'
        : hasCorruptedOrForeignScript(def)
          ? 'corrupted_script'
          : isMetaPlaceholderGloss(def)
            ? 'meta_placeholder'
            : isEchoDefinition(def)
              ? 'echo_definition'
              : 'circular_or_low_info';
      if (mode === 'loopback-slm' || telemPrompt) {
        emitLoopbackTransducerTelemetry({
          source: 'synset_enrichment',
          target: `${synset.id}:${gap.field}`,
          model: telemModel,
          mode,
          latencyMs: telemLatencyMs,
          prompt: telemPrompt,
          rawResponse: telemRawResponse,
          parsedCandidate: { ...candidate },
          outcome: 'rejected_by_verifier',
          rejectionCategory: rejCat,
          errorReason: 'Synset definition is empty, circular, corrupted, or meta-placeholder.',
        });
      }
      return {
        ok: false,
        status: 'rejected',
        mode,
        synsetId: synset.id,
        lemma: synset.lemma,
        field: gap.field,
        question: gap.question,
        errorReason: 'Synset definition is empty, circular, corrupted, or meta-placeholder.',
      };
    }
    const cleanHyp = resolveCleanHypernym(candidate.hypernym ?? '', def, synset.lemma, synset.pos, lexicon);
    const cleanMeronyms = cleanConceptTermList(candidate.meronyms ?? [], 5, synset.lemma, cleanHyp);
    const cleanSynonyms = cleanConceptTermList(candidate.synonyms ?? [], 3, synset.lemma, cleanHyp);
    if (mode === 'loopback-slm' || telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'synset_enrichment',
        target: `${synset.id}:${gap.field}`,
        model: telemModel,
        mode,
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        parsedCandidate: { definition: def, hypernym: cleanHyp, meronyms: cleanMeronyms, synonyms: cleanSynonyms },
        outcome: 'staged',
      });
    }
    return {
      ok: true,
      status: 'staged_for_review',
      mode,
      synsetId: synset.id,
      lemma: synset.lemma,
      field: gap.field,
      question: gap.question,
      definition: def,
      hypernym: cleanHyp,
      meronyms: cleanMeronyms,
      synonyms: cleanSynonyms,
    };
  }

  if (gap.field === 'meronym_parts') {
    const cleanMeronyms = cleanConceptTermList(candidate.meronyms ?? [], 5, synset.lemma);
    if (cleanMeronyms.length === 0) {
      if (mode === 'loopback-slm' || telemPrompt) {
        emitLoopbackTransducerTelemetry({
          source: 'synset_enrichment',
          target: `${synset.id}:${gap.field}`,
          model: telemModel,
          mode,
          latencyMs: telemLatencyMs,
          prompt: telemPrompt,
          rawResponse: telemRawResponse,
          parsedCandidate: { ...candidate },
          outcome: 'unresolved',
          rejectionCategory: 'no_distinct_meronyms',
          errorReason: 'No valid distinct meronym parts proposed.',
        });
      }
      return {
        ok: false,
        status: 'unresolved',
        mode,
        synsetId: synset.id,
        lemma: synset.lemma,
        field: gap.field,
        question: gap.question,
        errorReason: 'No valid distinct meronym parts proposed.',
      };
    }
    if (mode === 'loopback-slm' || telemPrompt) {
      emitLoopbackTransducerTelemetry({
        source: 'synset_enrichment',
        target: `${synset.id}:${gap.field}`,
        model: telemModel,
        mode,
        latencyMs: telemLatencyMs,
        prompt: telemPrompt,
        rawResponse: telemRawResponse,
        parsedCandidate: { meronyms: cleanMeronyms },
        outcome: 'staged',
      });
    }
    return {
      ok: true,
      status: 'staged_for_review',
      mode,
      synsetId: synset.id,
      lemma: synset.lemma,
      field: gap.field,
      question: gap.question,
      meronyms: cleanMeronyms,
      ...(candidate.definition && candidate.definition.length >= 8 ? { definition: candidate.definition } : {}),
    };
  }

  const cleanPre = cleanSymbolicTokenList(candidate.preconditions ?? [], 4);
  const cleanEff = cleanSymbolicTokenList(candidate.effects ?? [], 4);
  if (cleanPre.length === 0 && cleanEff.length === 0) {
    return {
      ok: false,
      status: 'unresolved',
      mode,
      synsetId: synset.id,
      lemma: synset.lemma,
      field: gap.field,
      question: gap.question,
      errorReason: 'No valid preconditions or effects proposed for verb synset.',
    };
  }

  return {
    ok: true,
    status: 'staged_for_review',
    mode,
    synsetId: synset.id,
    lemma: synset.lemma,
    field: gap.field,
    question: gap.question,
    preconditions: cleanPre,
    effects: cleanEff,
  };
}

