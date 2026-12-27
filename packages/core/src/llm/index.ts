// @target: /packages/core/src/llm/index.ts [new file] | @lang: typescript | @theory: Information Theory & Automata Theory
// @intent: Provide headless LLM narration loop, circuit breaker, episodic memory salience scorer (campaign_memory.py port), and Huginn-filtered MCP tool dispatcher.

import { isCreatorActor } from '../authoring/index';
import type { LoreEngineInstance } from '../api/createEngine';
import { deriveEntityComponentsOnRead } from '../cards/componentRegistry';
import type { ContextPurpose, ReadObserverContext } from '../knowledge/huginn/chokePoint';
import type { AuthoringMode, CoreProposalRecord, EpisodicMemoryRecord } from '../persistence/store';
import { createCoreDrives, planCoreNarrativeFromDrives } from '../sim/primitives';

export const OBSERVER_CONTRACT =
  'You are an observer and chronicler of completed simulation outcomes. ' +
  'Use only the supplied LoreScript context, authoritative event deltas, and cited memories. ' +
  'Do not propose actions, plans, commands, state changes, or new facts. ' +
  'Return a structured narrative envelope. Your prose is reviewable commentary, never canon.';

export interface SalienceCandidateInput {
  sourceEventId: string;
  tick: number;
  ownerNuid: string;
  subjectNuid?: string;
  actorId: string;
  modelId?: string;
  summary: string;
  structuralChange: number;
  permanence: number;
  agency: number;
  novelty: number;
  relationshipImpact: number;
  sourceFacts?: string[];
  threshold?: number;
}

export interface SalienceScoreResult {
  total: number;
  threshold: number;
  disposition: 'episodic' | 'ephemeral';
}

/** Deterministic port of campaign_memory.py salience weighting (integer scale 0..1000). */
export function scoreMemorySalience(input: SalienceCandidateInput): SalienceScoreResult {
  const clampUnit = (v: number) => Math.max(0, Math.min(1000, Math.round(v * 1000)));
  const totalMilli = Math.round(
    clampUnit(input.structuralChange) * 0.3 +
      clampUnit(input.permanence) * 0.25 +
      clampUnit(input.agency) * 0.2 +
      clampUnit(input.novelty) * 0.15 +
      clampUnit(input.relationshipImpact) * 0.1,
  );
  const threshold = Math.round((input.threshold ?? 0.6) * 1000);
  return {
    total: totalMilli,
    threshold,
    disposition: totalMilli >= threshold ? 'episodic' : 'ephemeral',
  };
}

export function ingestCandidateMemory(
  engine: LoreEngineInstance,
  input: SalienceCandidateInput & { worldId?: string },
): { accepted: boolean; salience: SalienceScoreResult; duplicate: boolean; memory?: EpisodicMemoryRecord } {
  const worldId = input.worldId ?? 'default';
  const world = engine.store.getWorld(worldId);
  const salience = scoreMemorySalience(input);
  const existing = world.memories.find((m) => m.id === `mem:${input.sourceEventId}`);
  if (existing) {
    return { accepted: true, salience, duplicate: true, memory: existing };
  }
  if (salience.disposition === 'ephemeral') {
    return { accepted: false, salience, duplicate: false };
  }
  const memory: EpisodicMemoryRecord = {
    id: `mem:${input.sourceEventId}`,
    ownerNuid: input.ownerNuid,
    subjectNuid: input.subjectNuid,
    summary: input.summary,
    salience: salience.total,
    tick: input.tick,
    actorId: input.actorId,
    ...(input.modelId ? { modelId: input.modelId } : {}),
    sourceFacts: [...(input.sourceFacts ?? [input.sourceEventId])],
  };
  engine.commands.memory.record({ worldId, actor: input.actorId, memory });
  return { accepted: true, salience, duplicate: false, memory };
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class NarrativeCircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAtTick = 0;

  constructor(
    private readonly failureThreshold = 2,
    private readonly cooldownTicks = 5,
  ) {}

  public getState(currentTick = 0): CircuitState {
    if (this.state === 'OPEN' && currentTick - this.openedAtTick >= this.cooldownTicks) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  public canCall(currentTick = 0): boolean {
    return this.getState(currentTick) !== 'OPEN';
  }

  public recordSuccess(): CircuitState {
    this.consecutiveFailures = 0;
    this.state = 'CLOSED';
    return this.state;
  }

  public recordFailure(currentTick = 0): CircuitState {
    this.consecutiveFailures += 1;
    if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAtTick = currentTick;
    }
    return this.state;
  }
}

export interface NarrationProviderWrite {
  kind?: 'card.create' | 'card.update' | 'field.update';
  targetNuid: string;
  fields?: Record<string, unknown>;
  content?: string;
  rationale?: string;
}

export interface NarrationProviderResponse {
  prose: string;
  writes?: NarrationProviderWrite[];
}

export type NarrationProvider = (request: {
  observerContract: string;
  loreContext: string;
  focalNuid: string;
  modelId: string;
}) => NarrationProviderResponse;

export function runNarrationLoop(
  engine: LoreEngineInstance,
  params: {
    worldId?: string;
    focalNuid: string;
    observer: string;
    role: 'narrator' | 'writing-assistant';
    actor: string;
    modelId: string;
    purpose?: ContextPurpose;
    sourceEventIds?: string[];
    batchId?: string;
    mode?: AuthoringMode | 'world';
    circuitBreaker?: NarrativeCircuitBreaker;
    provider: NarrationProvider;
  },
): {
  status: 'produced' | 'refused' | 'circuit_open';
  prose?: string;
  proposals: CoreProposalRecord[];
  appliedChangeNuids: string[];
  circuitState: CircuitState;
  error?: string;
} {
  const worldId = params.worldId ?? 'default';
  const world = engine.store.getWorld(worldId);
  const breaker = params.circuitBreaker ?? new NarrativeCircuitBreaker();

  if (!breaker.canCall(world.tick)) {
    return {
      status: 'circuit_open',
      proposals: [],
      appliedChangeNuids: [],
      circuitState: breaker.getState(world.tick),
      error: 'Narrative circuit breaker is OPEN',
    };
  }

  const ctxRes = engine.queries.context.loreContext({
    worldId,
    focalNuid: params.focalNuid,
    observer: params.observer,
    role: params.role,
    purpose: params.purpose ?? (params.role === 'writing-assistant' ? 'writing' : 'dialogue'),
  });
  if (!ctxRes.allowed) {
    return {
      status: 'refused',
      proposals: [],
      appliedChangeNuids: [],
      circuitState: breaker.getState(world.tick),
      error: 'Epistemic filter blocked narration context access',
    };
  }

  let response: NarrationProviderResponse;
  try {
    response = params.provider({
      observerContract: OBSERVER_CONTRACT,
      loreContext: ctxRes.text,
      focalNuid: params.focalNuid,
      modelId: params.modelId,
    });
    breaker.recordSuccess();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const nextState = breaker.recordFailure(world.tick);
    engine.commands.llm.recordNarration({
      worldId,
      actor: `${params.actor}:${params.modelId}`,
      modelId: params.modelId,
      status: 'refused',
      prose: '',
      sourceEventIds: params.sourceEventIds ?? [],
      error: message,
    });
    return {
      status: 'refused',
      proposals: [],
      appliedChangeNuids: [],
      circuitState: nextState,
      error: message,
    };
  }

  engine.commands.llm.recordNarration({
    worldId,
    actor: `${params.actor}:${params.modelId}`,
    modelId: params.modelId,
    status: 'produced',
    prose: response.prose,
    sourceEventIds: params.sourceEventIds ?? [],
  });

  const proposals: CoreProposalRecord[] = [];
  const appliedChangeNuids: string[] = [];

  if (params.role === 'writing-assistant') {
    for (const w of response.writes ?? []) {
      const writeRes = engine.commands.authoring.write({
        worldId,
        actor: `${params.actor}:${params.modelId}`,
        kind: w.kind ?? 'field.update',
        targetNuid: w.targetNuid,
        fields: w.fields,
        content: w.content,
        rationale: w.rationale,
        source: 'scribe',
        batchId: params.batchId,
        mode: params.mode,
      });
      if (writeRes.proposal) proposals.push(writeRes.proposal);
      if (writeRes.card) appliedChangeNuids.push(writeRes.card.nuid);
    }
  }

  return {
    status: 'produced',
    prose: response.prose,
    proposals,
    appliedChangeNuids,
    circuitState: breaker.getState(world.tick),
  };
}

export interface McpToolContext extends ReadObserverContext {
  worldId?: string;
  modelId?: string;
  actor?: string;
}

export function createMcpToolDispatcher(engine: LoreEngineInstance) {
  const audit = (ctx: McpToolContext, tool: string) => {
    engine.commands.llm.recordToolCall({
      worldId: ctx.worldId,
      actor: ctx.actor ?? ctx.observer,
      tool,
      observer: ctx.observer,
      role: ctx.role,
      modelId: ctx.modelId,
    });
  };

  return {
    lore_resolve(ctx: McpToolContext, params: { query: string }) {
      audit(ctx, 'lore_resolve');
      return engine.queries.nuid.resolveDetail({
        worldId: ctx.worldId,
        query: params.query,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_search(ctx: McpToolContext, params: { query?: string; sig?: string; tags?: string[] }) {
      audit(ctx, 'lore_search');
      return engine.queries.card.search({
        worldId: ctx.worldId,
        query: params.query,
        sig: params.sig,
        tags: params.tags,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_context(ctx: McpToolContext, params: { nuid: string; purpose?: ContextPurpose; hops?: number }) {
      audit(ctx, 'lore_context');
      return engine.queries.context.loreContext({
        worldId: ctx.worldId,
        focalNuid: params.nuid,
        purpose: params.purpose,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_perceive(ctx: McpToolContext, params: { targetNuid: string }) {
      audit(ctx, 'lore_perceive');
      return engine.queries.epistemicView({
        worldId: ctx.worldId,
        subjectNuid: params.targetNuid,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_write(
      ctx: McpToolContext,
      params: {
        targetNuid: string;
        field: string;
        value: unknown;
        rationale?: string;
        batchId?: string;
        mode?: AuthoringMode | 'world';
      },
    ) {
      audit(ctx, 'lore_write');
      const actor = ctx.actor ?? ctx.observer;
      const res = engine.commands.authoring.write({
        worldId: ctx.worldId,
        actor,
        kind: 'field.update',
        targetNuid: params.targetNuid,
        fields: { [params.field]: params.value },
        rationale: params.rationale,
        source: 'bridge',
        batchId: params.batchId,
        mode: params.mode,
      });
      const latestChange = res.applied
        ? engine.queries.changes.list({ worldId: ctx.worldId, actor }).at(-1)
        : undefined;
      return {
        ...res,
        ...(latestChange ? { changeId: latestChange.changeId } : {}),
      };
    },

    lore_changes(ctx: McpToolContext, params: { sinceSeq?: number; actor?: string } = {}) {
      audit(ctx, 'lore_changes');
      return engine.queries.changes.list({
        worldId: ctx.worldId,
        sinceSeq: params.sinceSeq,
        actor: params.actor,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_undo(ctx: McpToolContext, params: { changeId: string; cascade?: boolean }) {
      audit(ctx, 'lore_undo');
      const actor = ctx.actor ?? ctx.observer;
      const chg = engine.queries.changes.get({ worldId: ctx.worldId, changeId: params.changeId });
      if (chg && !isCreatorActor(actor) && chg.actor !== actor) {
        return {
          ok: false as const,
          reason: 'permission_denied' as const,
          undoneChangeIds: [],
        };
      }
      return engine.commands.change.undo({
        worldId: ctx.worldId,
        actor,
        targetId: params.changeId,
        cascade: params.cascade,
      });
    },

    tbd_frontier(ctx: McpToolContext) {
      audit(ctx, 'tbd_frontier');
      return engine.queries.tbd.frontier({
        worldId: ctx.worldId,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    lore_templates(
      ctx: McpToolContext,
      params: {
        id?: string;
        sig?: string;
        category?: string;
        domain?: string;
        kind?: 'template' | 'guide' | 'index' | 'checklist' | 'component';
        query?: string;
      } = {},
    ) {
      audit(ctx, 'lore_templates');
      const worldId = ctx.worldId ?? 'default';
      const world = engine.store.getWorld(worldId);
      const includeShadow =
        Boolean(world.settings.shadowEnabled) &&
        (ctx.role === 'creator' || (ctx.role === 'writing-assistant' && ctx.actingForCreator !== false));
      if (params.id) {
        const tpl = engine.queries.templates.get({
          worldId,
          idOrSig: params.id,
          includeShadow,
        });
        if (!tpl) return null;
        return {
          template: tpl,
          components: engine.queries.templates.componentsFor({
            templateId: tpl.id,
            worldId,
            includeShadow,
          }),
        };
      }
      return {
        categories: engine.queries.templates.categories(),
        entryFlags: engine.queries.templates.entryFlags(),
        templates: engine.queries.templates.list({
          worldId,
          sig: params.sig,
          category: params.category,
          domain: params.domain,
          kind: params.kind,
          query: params.query,
          includeShadow,
        }),
      };
    },

    plan_preview(ctx: McpToolContext, params: { entityNuid: string; drives?: Record<string, number> }) {
      audit(ctx, 'plan_preview');
      const worldId = ctx.worldId ?? 'default';
      const world = engine.store.getWorld(worldId);
      const visible = engine.queries.card.get({
        worldId,
        nuid: params.entityNuid,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
      if (!visible) return null;
      const derived = deriveEntityComponentsOnRead(visible, {
        shadowEnabled: world.settings.shadowEnabled,
        excludeShadow: !world.settings.shadowEnabled,
      });
      const drives = createCoreDrives(params.drives ?? { safety: 500, curiosity: 500 });
      return planCoreNarrativeFromDrives({
        entityId: visible.nuid,
        drives,
        componentsPresent: new Set(derived.componentIds),
        facts: visible.fields as Record<string, string | number | boolean>,
        cycle: {
          contractVersion: 1,
          id: 'plan-preview',
          index: Math.max(1, world.tick),
          seed: 42,
          elapsedMs: 0,
        },
      });
    },

    memory_recall(ctx: McpToolContext, params: { query?: string } = {}) {
      audit(ctx, 'memory_recall');
      return engine.queries.memory.recall({
        worldId: ctx.worldId,
        query: params.query,
        observer: ctx.observer,
        role: ctx.role,
        ...(ctx.actingForCreator !== undefined ? { actingForCreator: ctx.actingForCreator } : {}),
      });
    },

    memory_note(ctx: McpToolContext, params: { summary: string; subjectNuid?: string; sourceFacts?: string[]; salience?: number }) {
      audit(ctx, 'memory_note');
      const worldId = ctx.worldId ?? 'default';
      const world = engine.store.getWorld(worldId);
      const sourceFacts = [...(params.sourceFacts ?? [])];
      const summary = params.summary.trim();
      const hasSubject = Boolean(params.subjectNuid && world.cards.has(params.subjectNuid));
      const subjectDegree = hasSubject
        ? world.links.reduce(
          (acc, l) =>
            l.sourceNuid === params.subjectNuid || l.targetNuid === params.subjectNuid ? acc + 1 : acc,
          0,
        )
        : 0;
      const computedSalience = scoreMemorySalience({
        sourceEventId: `note-${engine.journal.list(worldId).length + 1}`,
        tick: world.tick,
        ownerNuid: ctx.observer,
        subjectNuid: params.subjectNuid,
        actorId: ctx.actor ?? ctx.observer,
        summary,
        structuralChange: Math.min(1, sourceFacts.length * 0.25 + (summary.includes('[TBD]') ? 0.2 : 0.1)),
        permanence: hasSubject ? 0.75 : 0.45,
        agency: ctx.role === 'creator' ? 0.8 : 0.55,
        novelty: Math.min(1, 0.3 + summary.length / 240),
        relationshipImpact: Math.min(1, subjectDegree / 6),
        sourceFacts,
      });
      const resolvedSalience =
        typeof params.salience === 'number' && Number.isFinite(params.salience)
          ? Math.max(
            0,
            Math.min(1000, Math.round(params.salience <= 1 && params.salience > 0 ? params.salience * 1000 : params.salience)),
          )
          : computedSalience.total;
      const mem: EpisodicMemoryRecord = {
        id: `note-${engine.journal.list(worldId).length + 1}`,
        ownerNuid: ctx.observer,
        subjectNuid: params.subjectNuid,
        summary: params.summary,
        salience: resolvedSalience,
        tick: world.tick,
        actorId: ctx.actor ?? ctx.observer,
        ...(ctx.modelId ? { modelId: ctx.modelId } : {}),
        sourceFacts,
      };
      return engine.commands.memory.record({ worldId, actor: ctx.actor ?? ctx.observer, memory: mem });
    },

    readResource(ctx: McpToolContext, uri: string) {
      audit(ctx, 'resource.read');
      const cardMatch = /^lore:\/\/world\/([^/]+)\/card\/(.+)$/.exec(uri);
      if (cardMatch) {
        return engine.queries.card.get({
          worldId: cardMatch[1],
          nuid: cardMatch[2],
          observer: ctx.observer,
          role: ctx.role,
        });
      }
      const changesMatch = /^lore:\/\/world\/([^/]+)\/changes$/.exec(uri);
      if (changesMatch) {
        return engine.queries.changes.list({ worldId: changesMatch[1] });
      }
      return null;
    },
  };
}

export * from './colibriGuard';
