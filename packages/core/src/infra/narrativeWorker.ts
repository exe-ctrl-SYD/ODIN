// @target: /packages/core/src/infra/narrativeWorker.ts [new file] | @lang: typescript | @theory: Circuit Breaker State Machine, Bounded Queues & Information-Flow Guards
// @intent: Opt-in pure TypeScript port of LoreEngine's narrative_worker.py respecting colibriGuard.ts, loopback air-gap enforcement, strict envelope validation, and creator review gating.

import {
  type ColibriRequestPolicyInput,
  evaluateColibriGuardrails,
} from '../llm/colibriGuard';
import { compareCodeUnit } from '../kernel/fixedMath';

export type WorkerCircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface WorkerCircuitTransition {
  readonly previous: WorkerCircuitState;
  readonly current: WorkerCircuitState;
  readonly reason: string;
  readonly atTick: number;
}

export class NarrativeProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NarrativeProviderError';
  }
}

export class NarrativeRateLimitedError extends NarrativeProviderError {
  constructor(message: string) {
    super(message);
    this.name = 'NarrativeRateLimitedError';
  }
}

export class NarrativeUnavailableError extends NarrativeProviderError {
  constructor(message: string) {
    super(message);
    this.name = 'NarrativeUnavailableError';
  }
}

export class NarrativeTimeoutError extends NarrativeProviderError {
  constructor(message: string) {
    super(message);
    this.name = 'NarrativeTimeoutError';
  }
}

export interface WorkerCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly cooldownTicks?: number;
  readonly clock?: () => number;
  readonly onTransition?: (transition: WorkerCircuitTransition) => void;
}

/**
 * Deterministic `CLOSED` / `OPEN` / `HALF_OPEN` circuit breaker with single-probe lock
 * ported from LoreEngine's `narrative_worker.py`.
 */
export class WorkerCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownTicks: number;
  private readonly clock: () => number;
  private readonly onTransition?: (transition: WorkerCircuitTransition) => void;

  private state: WorkerCircuitState = 'CLOSED';
  private failures = 0;
  private openedAtTick: number | null = null;
  private halfOpenClaimed = false;

  constructor(options: WorkerCircuitBreakerOptions = {}) {
    const failureThreshold = options.failureThreshold ?? 3;
    const cooldownTicks = options.cooldownTicks ?? 30;
    if (failureThreshold < 1 || cooldownTicks < 0) {
      throw new Error('Invalid circuit breaker configuration');
    }
    this.failureThreshold = failureThreshold;
    this.cooldownTicks = cooldownTicks;
    this.clock = options.clock ?? (() => 0);
    this.onTransition = options.onTransition;
  }

  public getState(): WorkerCircuitState {
    return this.state;
  }

  public getFailureCount(): number {
    return this.failures;
  }

  public allowRequest(): boolean {
    if (this.state === 'CLOSED') {
      return true;
    }
    if (this.state === 'OPEN') {
      const now = this.clock();
      if (this.openedAtTick !== null && now - this.openedAtTick < this.cooldownTicks) {
        return false;
      }
      this.transition('HALF_OPEN', 'cooldown_elapsed', now);
    }
    if (this.halfOpenClaimed) {
      return false;
    }
    this.halfOpenClaimed = true;
    return true;
  }

  public recordSuccess(): void {
    this.failures = 0;
    this.openedAtTick = null;
    this.halfOpenClaimed = false;
    if (this.state !== 'CLOSED') {
      this.transition('CLOSED', 'provider_recovered', this.clock());
    }
  }

  public recordFailure(): void {
    this.failures += 1;
    this.halfOpenClaimed = false;
    if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
      const now = this.clock();
      this.openedAtTick = now;
      if (this.state !== 'OPEN') {
        this.transition('OPEN', 'failure_threshold_reached', now);
      }
    }
  }

  private transition(next: WorkerCircuitState, reason: string, atTick: number): void {
    const previous = this.state;
    this.state = next;
    if (this.onTransition) {
      try {
        this.onTransition({ previous, current: next, reason, atTick });
      } catch {
        // Observability must never alter breaker state transitions
      }
    }
  }
}

/**
 * Pure air-gap loopback URL validator: allows only `http://` or `https://` URLs
 * whose authority host is `127.0.0.1`, `localhost`, or `[::1]` with no userinfo (`@`).
 */
export function isLoopbackEndpointUrl(endpointUrl: string): boolean {
  if (typeof endpointUrl !== 'string') return false;
  const trimmed = endpointUrl.trim();
  const lower = trimmed.toLowerCase();
  let rest = '';
  if (lower.startsWith('http://')) {
    rest = trimmed.slice(7);
  } else if (lower.startsWith('https://')) {
    rest = trimmed.slice(8);
  } else {
    return false;
  }

  const slashIdx = rest.indexOf('/');
  const queryIdx = rest.indexOf('?');
  const hashIdx = rest.indexOf('#');
  let authorityEnd = rest.length;
  if (slashIdx >= 0 && slashIdx < authorityEnd) authorityEnd = slashIdx;
  if (queryIdx >= 0 && queryIdx < authorityEnd) authorityEnd = queryIdx;
  if (hashIdx >= 0 && hashIdx < authorityEnd) authorityEnd = hashIdx;

  const authority = rest.slice(0, authorityEnd);
  if (!authority || authority.includes('@')) return false;

  let host = '';
  if (authority.startsWith('[')) {
    const closeBracket = authority.indexOf(']');
    if (closeBracket === -1) return false;
    host = authority.slice(0, closeBracket + 1).toLowerCase();
  } else {
    const colonIdx = authority.indexOf(':');
    host = (colonIdx >= 0 ? authority.slice(0, colonIdx) : authority).toLowerCase();
  }

  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
}

export const WORKER_OBSERVER_CONTRACT =
  'You are an observer and chronicler of completed simulation outcomes. ' +
  'Use only the supplied LoreScript context, authoritative event deltas, and cited memories. ' +
  'Do not propose actions, plans, commands, state changes, or new facts. ' +
  'Return a structured narrative envelope. Your prose is reviewable commentary, never canon.';

export interface NarrativeStateDelta {
  readonly nodeId: string;
  readonly fact: string;
  readonly before: unknown;
  readonly after: unknown;
}

export interface NarrativeEpisode {
  readonly sourceEventId: string;
  readonly subjectId: string;
  readonly participantIds: readonly string[];
  readonly cycleId: string;
  readonly cycleIndex: number;
  readonly cause?: string;
  readonly stateDelta: readonly NarrativeStateDelta[];
}

export interface NarrativeMemoryRetrieval {
  readonly factEdges: readonly { readonly sourceEventId: string; readonly fact: string; readonly subjectId: string }[];
  readonly summaries: readonly { readonly windowType: string; readonly windowKey: string; readonly summaryText: string }[];
}

export interface NarrativeMemoryPort {
  retrieve(query: {
    readonly subjectId: string;
    readonly eventId: string;
    readonly maxSummaries: number;
    readonly maxFactEdges: number;
  }): NarrativeMemoryRetrieval;
  promoteCanon(entry: {
    readonly canonId: string;
    readonly requestId: string;
    readonly sourceEventIds: readonly string[];
    readonly contextRevision: number;
    readonly currentContextRevision: number;
    readonly reviewerEdit?: string;
    readonly text: string;
    readonly provenance: string;
  }): { readonly canonId: string };
}

export interface NarrativeContextPort {
  extractForNarrative(query: {
    readonly nodeIds: readonly string[];
    readonly activeEventId: string;
  }): string;
}

export interface NarrativeWorkerRequest {
  readonly requestId: string;
  readonly sourceEventIds: readonly string[];
  readonly referencedEntities: readonly string[];
  readonly cycleId: string;
  readonly cycleIndex: number;
  readonly observerContract: string;
  readonly loreContext: string;
  readonly memory: NarrativeMemoryRetrieval;
  readonly colibriEnvOverrides?: {
    readonly COLI_KV_SHARE: '0' | '1';
    readonly COLI_KV_PRECISION: 'KV16' | 'KV8' | 'KV4';
  };
}

export interface NarrativeEnvelope {
  readonly sourceEventIds: readonly string[];
  readonly referencedEntities: readonly string[];
  readonly cycleId: string;
  readonly cycleIndex: number;
  readonly prose: string;
  readonly provenance: string;
}

export type NarrativeReviewState =
  | 'pending_review'
  | 'accepted'
  | 'edited'
  | 'rejected'
  | 'promoted'
  | 'stale';

export interface NarrativeOutputRecord {
  readonly requestId: string;
  readonly sourceEventId: string;
  readonly status: 'generated' | 'fallback' | 'rejected' | 'promoted';
  readonly envelope: NarrativeEnvelope;
  readonly entityRevision: number;
  readonly attempts: number;
  readonly errorCode?: string;
  readonly stale: boolean;
  readonly reviewState: NarrativeReviewState;
  readonly reviewerEdit?: string;
  readonly canonId?: string;
}

export interface NarrativeSubmission {
  readonly requestId: string;
  readonly accepted: boolean;
  readonly duplicate: boolean;
  readonly fallbackReady: boolean;
  readonly errorCode?: string;
}

export type NarrativeWorkerProvider = (
  request: NarrativeWorkerRequest,
) => Promise<Record<string, unknown>> | Record<string, unknown>;

export interface BoundedNarrativeWorkerOptions {
  readonly provider: NarrativeWorkerProvider;
  readonly contextPort: NarrativeContextPort;
  readonly memoryPort: NarrativeMemoryPort;
  readonly queueCapacity?: number;
  readonly maxRetries?: number;
  readonly timeoutTicks?: number;
  readonly memorySummaryLimit?: number;
  readonly memoryFactLimit?: number;
  readonly endpointUrl?: string;
  readonly clock?: () => number;
  readonly circuitBreaker?: WorkerCircuitBreaker;
}

/**
 * Validates that a provider response strictly matches the request envelope:
 * exact sourceEventIds, referencedEntities subset, cycleId/cycleIndex, and non-empty prose & provenance.
 */
export function validateNarrativeEnvelope(
  raw: Record<string, unknown>,
  request: NarrativeWorkerRequest,
): NarrativeEnvelope {
  if (!Array.isArray(raw.sourceEventIds) || !Array.isArray(raw.referencedEntities)) {
    throw new NarrativeProviderError('Envelope sourceEventIds and referencedEntities must be arrays');
  }
  const sourceIds = raw.sourceEventIds.map((item) => String(item));
  if (
    sourceIds.length !== request.sourceEventIds.length ||
    sourceIds.some((id, idx) => id !== request.sourceEventIds[idx])
  ) {
    throw new NarrativeProviderError('Narrative sources do not match request');
  }

  const allowedEntities = new Set(request.referencedEntities);
  const entities: string[] = [];
  const seenEntities = new Set<string>();
  for (let i = 0; i < raw.referencedEntities.length; i += 1) {
    const item = raw.referencedEntities[i];
    if (typeof item !== 'string') {
      throw new NarrativeProviderError('Invalid referenced entity');
    }
    if (!allowedEntities.has(item)) {
      throw new NarrativeProviderError(`Narrative referenced unknown entity: ${item}`);
    }
    if (!seenEntities.has(item)) {
      seenEntities.add(item);
      entities.push(item);
    }
  }
  entities.sort(compareCodeUnit);

  if (raw.cycleId !== request.cycleId || raw.cycleIndex !== request.cycleIndex) {
    throw new NarrativeProviderError('Narrative cycle does not match request');
  }
  if (typeof raw.prose !== 'string' || raw.prose.trim().length === 0) {
    throw new NarrativeProviderError('Narrative prose is empty');
  }
  if (typeof raw.provenance !== 'string' || raw.provenance.trim().length === 0) {
    throw new NarrativeProviderError('Narrative provenance is missing');
  }

  return {
    sourceEventIds: [...request.sourceEventIds],
    referencedEntities: entities,
    cycleId: request.cycleId,
    cycleIndex: request.cycleIndex,
    prose: raw.prose.trim(),
    provenance: raw.provenance.trim(),
  };
}

interface QueuedEpisode {
  readonly episode: NarrativeEpisode;
  readonly entityRevision: number;
  readonly colibriPolicy?: ColibriRequestPolicyInput;
}

/**
 * Bounded, deterministic, non-authoritative narrative worker.
 * Enforces queue bounds, deduplication, Colibri KV/seal guardrails, loopback endpoint checks,
 * circuit breaking, strict envelope validation, and explicit creator review before canon promotion.
 */
export class BoundedNarrativeWorker {
  public readonly circuit: WorkerCircuitBreaker;

  private readonly provider: NarrativeWorkerProvider;
  private readonly contextPort: NarrativeContextPort;
  private readonly memoryPort: NarrativeMemoryPort;
  private readonly queueCapacity: number;
  private readonly maxRetries: number;
  private readonly timeoutTicks: number;
  private readonly memorySummaryLimit: number;
  private readonly memoryFactLimit: number;
  private readonly endpointUrl?: string;
  private readonly clock: () => number;

  private readonly queue: QueuedEpisode[] = [];
  private readonly results = new Map<string, NarrativeOutputRecord>();
  private readonly requestByEvent = new Map<string, string>();
  private accepting = true;

  constructor(options: BoundedNarrativeWorkerOptions) {
    const queueCapacity = options.queueCapacity ?? 64;
    const maxRetries = options.maxRetries ?? 1;
    const timeoutTicks = options.timeoutTicks ?? 5;
    if (queueCapacity < 1 || maxRetries < 0 || timeoutTicks <= 0) {
      throw new Error('Invalid narrative worker configuration');
    }
    this.provider = options.provider;
    this.contextPort = options.contextPort;
    this.memoryPort = options.memoryPort;
    this.queueCapacity = queueCapacity;
    this.maxRetries = maxRetries;
    this.timeoutTicks = timeoutTicks;
    this.memorySummaryLimit = options.memorySummaryLimit ?? 5;
    this.memoryFactLimit = options.memoryFactLimit ?? 20;
    this.endpointUrl = options.endpointUrl;
    this.clock = options.clock ?? (() => 0);
    this.circuit = options.circuitBreaker ?? new WorkerCircuitBreaker({ clock: this.clock });
  }

  public get queueLength(): number {
    return this.queue.length;
  }

  public submit(
    episode: NarrativeEpisode,
    options: {
      readonly entityRevision: number;
      readonly colibriPolicy?: ColibriRequestPolicyInput;
    },
  ): NarrativeSubmission {
    const requestId = `narrative:${episode.sourceEventId}`;
    const existing = this.requestByEvent.get(episode.sourceEventId);
    if (existing) {
      return {
        requestId: existing,
        accepted: false,
        duplicate: true,
        fallbackReady: this.results.has(existing),
      };
    }

    this.requestByEvent.set(episode.sourceEventId, requestId);

    if (!this.accepting) {
      this.results.set(
        requestId,
        this.buildFallback(episode, options.entityRevision, 0, 'worker_shutdown'),
      );
      return {
        requestId,
        accepted: false,
        duplicate: false,
        fallbackReady: true,
        errorCode: 'worker_shutdown',
      };
    }

    if (this.endpointUrl !== undefined && !isLoopbackEndpointUrl(this.endpointUrl)) {
      this.results.set(
        requestId,
        this.buildFallback(episode, options.entityRevision, 0, 'non_loopback_endpoint_blocked'),
      );
      return {
        requestId,
        accepted: false,
        duplicate: false,
        fallbackReady: true,
        errorCode: 'non_loopback_endpoint_blocked',
      };
    }

    if (options.colibriPolicy) {
      const decision = evaluateColibriGuardrails(options.colibriPolicy);
      if (!decision.allowed) {
        this.results.set(
          requestId,
          this.buildFallback(episode, options.entityRevision, 0, 'colibri_guardrail_blocked'),
        );
        return {
          requestId,
          accepted: false,
          duplicate: false,
          fallbackReady: true,
          errorCode: 'colibri_guardrail_blocked',
        };
      }
    }

    if (this.queue.length >= this.queueCapacity) {
      this.results.set(
        requestId,
        this.buildFallback(episode, options.entityRevision, 0, 'queue_overflow'),
      );
      return {
        requestId,
        accepted: false,
        duplicate: false,
        fallbackReady: true,
        errorCode: 'queue_overflow',
      };
    }

    this.queue.push({
      episode,
      entityRevision: options.entityRevision,
      colibriPolicy: options.colibriPolicy,
    });
    return { requestId, accepted: true, duplicate: false, fallbackReady: false };
  }

  public async processNext(): Promise<NarrativeOutputRecord | null> {
    const item = this.queue.shift();
    if (!item) return null;
    const record = await this.resolve(item);
    this.results.set(record.requestId, record);
    return record;
  }

  public async drainAll(): Promise<NarrativeOutputRecord[]> {
    const out: NarrativeOutputRecord[] = [];
    while (this.queue.length > 0) {
      const rec = await this.processNext();
      if (rec) out.push(rec);
    }
    return out;
  }

  public poll(requestId: string, currentEntityRevision?: number): NarrativeOutputRecord | null {
    const record = this.results.get(requestId);
    if (!record) return null;
    const stale =
      currentEntityRevision !== undefined && currentEntityRevision !== record.entityRevision;
    return { ...record, stale };
  }

  public review(
    requestId: string,
    params: {
      readonly action: 'accept' | 'edit' | 'reject' | 'promote';
      readonly reviewerEdit?: string;
      readonly currentEntityRevision?: number;
      readonly canonId?: string;
    },
  ): NarrativeOutputRecord {
    const record = this.results.get(requestId);
    if (!record) {
      throw new Error(`Unknown narrative request: ${requestId}`);
    }
    if (
      record.reviewState === 'rejected' ||
      record.reviewState === 'promoted' ||
      record.reviewState === 'stale'
    ) {
      throw new Error('Narrative result is no longer reviewable');
    }
    if (
      params.currentEntityRevision !== undefined &&
      params.currentEntityRevision !== record.entityRevision
    ) {
      const staleRecord: NarrativeOutputRecord = {
        ...record,
        stale: true,
        reviewState: 'stale',
        status: 'rejected',
      };
      this.results.set(requestId, staleRecord);
      return staleRecord;
    }

    if (params.action === 'reject') {
      const updated: NarrativeOutputRecord = {
        ...record,
        status: 'rejected',
        reviewState: 'rejected',
      };
      this.results.set(requestId, updated);
      return updated;
    }

    if (params.action === 'accept') {
      const updated: NarrativeOutputRecord = {
        ...record,
        reviewState: 'accepted',
      };
      this.results.set(requestId, updated);
      return updated;
    }

    if (params.action === 'edit') {
      const edited = typeof params.reviewerEdit === 'string' ? params.reviewerEdit.trim() : '';
      if (!edited) {
        throw new Error('Edited narrative text is required');
      }
      const updated: NarrativeOutputRecord = {
        ...record,
        reviewState: 'edited',
        reviewerEdit: edited,
      };
      this.results.set(requestId, updated);
      return updated;
    }

    // promote
    if (record.reviewState !== 'accepted' && record.reviewState !== 'edited') {
      throw new Error('Narrative must be accepted or edited before promotion');
    }
    const text = record.reviewerEdit ?? record.envelope.prose;
    const promotedId = params.canonId ?? `canon:${requestId}`;
    const promoted = this.memoryPort.promoteCanon({
      canonId: promotedId,
      requestId: record.requestId,
      sourceEventIds: record.envelope.sourceEventIds,
      contextRevision: record.entityRevision,
      currentContextRevision: params.currentEntityRevision ?? record.entityRevision,
      reviewerEdit: record.reviewerEdit,
      text,
      provenance: record.envelope.provenance,
    });
    const updated: NarrativeOutputRecord = {
      ...record,
      status: 'promoted',
      reviewState: 'promoted',
      canonId: promoted.canonId,
    };
    this.results.set(requestId, updated);
    return updated;
  }

  public shutdown(): NarrativeOutputRecord[] {
    this.accepting = false;
    const drained: NarrativeOutputRecord[] = [];
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      const fallback = this.buildFallback(
        item.episode,
        item.entityRevision,
        0,
        'worker_shutdown',
      );
      this.results.set(fallback.requestId, fallback);
      drained.push(fallback);
    }
    return drained;
  }

  private collectEntities(episode: NarrativeEpisode): string[] {
    const set = new Set<string>();
    set.add(episode.subjectId);
    for (let i = 0; i < episode.participantIds.length; i += 1) {
      set.add(episode.participantIds[i]);
    }
    for (let i = 0; i < episode.stateDelta.length; i += 1) {
      set.add(episode.stateDelta[i].nodeId);
    }
    return [...set].sort(compareCodeUnit);
  }

  private async resolve(item: QueuedEpisode): Promise<NarrativeOutputRecord> {
    const { episode, entityRevision, colibriPolicy } = item;
    const entities = this.collectEntities(episode);
    const requestId = `narrative:${episode.sourceEventId}`;

    let memory: NarrativeMemoryRetrieval;
    let loreContext: string;
    try {
      memory = this.memoryPort.retrieve({
        subjectId: episode.subjectId,
        eventId: episode.sourceEventId,
        maxSummaries: this.memorySummaryLimit,
        maxFactEdges: this.memoryFactLimit,
      });
      loreContext = this.contextPort.extractForNarrative({
        nodeIds: entities,
        activeEventId: episode.sourceEventId,
      });
    } catch {
      return this.buildFallback(episode, entityRevision, 0, 'context_unavailable');
    }

    const colibriDecision = evaluateColibriGuardrails(
      colibriPolicy ?? {
        observerId: episode.subjectId,
        sealBoundary: 'public',
        passKind: 'draft',
        modelResidency: 'ram_hot',
      },
    );

    const request: NarrativeWorkerRequest = {
      requestId,
      sourceEventIds: [episode.sourceEventId],
      referencedEntities: entities,
      cycleId: episode.cycleId,
      cycleIndex: episode.cycleIndex,
      observerContract: WORKER_OBSERVER_CONTRACT,
      loreContext,
      memory,
      colibriEnvOverrides: colibriDecision.envOverrides,
    };

    let attempts = 0;
    let errorCode = 'provider_unavailable';

    while (attempts <= this.maxRetries) {
      if (!this.circuit.allowRequest()) {
        return this.buildFallback(episode, entityRevision, attempts, 'circuit_open');
      }
      attempts += 1;
      const startTick = this.clock();
      try {
        const raw = await this.provider(request);
        if (this.clock() - startTick > this.timeoutTicks) {
          throw new NarrativeTimeoutError('Provider exceeded tick timeout budget');
        }
        const envelope = validateNarrativeEnvelope(raw, request);
        this.circuit.recordSuccess();
        return {
          requestId,
          sourceEventId: episode.sourceEventId,
          status: 'generated',
          envelope,
          entityRevision,
          attempts,
          stale: false,
          reviewState: 'pending_review',
        };
      } catch (err) {
        if (err instanceof NarrativeTimeoutError) {
          errorCode = 'timeout';
        } else if (err instanceof NarrativeRateLimitedError) {
          errorCode = 'rate_limited';
        } else if (err instanceof NarrativeUnavailableError) {
          errorCode = 'provider_unavailable';
        } else if (err instanceof NarrativeProviderError) {
          errorCode = 'invalid_provider_response';
        } else {
          errorCode = 'provider_error';
        }
        this.circuit.recordFailure();
      }
    }

    return this.buildFallback(episode, entityRevision, attempts, errorCode);
  }

  private buildFallback(
    episode: NarrativeEpisode,
    entityRevision: number,
    attempts: number,
    errorCode: string,
  ): NarrativeOutputRecord {
    const changes = episode.stateDelta
      .map((d) => `${d.nodeId}.${d.fact} changed from ${JSON.stringify(d.before)} to ${JSON.stringify(d.after)}`)
      .join('; ');
    const prose = changes
      ? `Cycle ${episode.cycleIndex}: ${changes}.`
      : `Cycle ${episode.cycleIndex}: ${episode.cause ?? 'An outcome was recorded'}.`;
    const entities = this.collectEntities(episode);
    return {
      requestId: `narrative:${episode.sourceEventId}`,
      sourceEventId: episode.sourceEventId,
      status: 'fallback',
      envelope: {
        sourceEventIds: [episode.sourceEventId],
        referencedEntities: entities,
        cycleId: episode.cycleId,
        cycleIndex: episode.cycleIndex,
        prose,
        provenance: 'procedural_fallback_v1',
      },
      entityRevision,
      attempts,
      errorCode,
      stale: false,
      reviewState: 'pending_review',
    };
  }
}
