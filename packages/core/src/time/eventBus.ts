// @target: /packages/core/src/time/eventBus.ts [new file] | @lang: typescript | @theory: Event-Driven Decoupling, Type Theory & Temporal Determinism
// @intent: Complete, pan-systemic event contracts and deterministic event history backbone across World Building, Writing, and Tabletop domains.

import { deriveSeed } from '../rng/seedDerivation';
import type {
  ActionPlan,
  AuthoritativeOutcome,
  BehaviorCommand,
  PlanFailure,
  SimulationInterrupt,
  UtilityScoreExplanation,
} from '../sim/contracts';
import type { TagCollisionRule } from '../tags/tagCollision';

export type VitalName = 'health' | 'stress' | 'energy';

export interface VitalState {
  current: number;
  ceiling: number;
  isDepleted: boolean;
  isIncapacitated: boolean;
}

export interface VitalModificationResult {
  entityId: string;
  requestedLabel: string;
  vital?: VitalName;
  delta: number;
  effectiveDelta?: number;
  mitigationApplied?: string;
  conditionsApplied?: string[];
  sourceId?: string;
  accepted: boolean;
  reason?: 'invalid_delta' | 'unsupported_vital' | 'missing_vitals' | 'cancelled_by_tag';
  before?: VitalState;
  after?: VitalState;
}

export type EventPayloads = {
  // 1. CORE & VITALS (Authoritative Mutation)
  'core:vital_modification_requested': {
    entityId: string;
    vitalLabel: string;
    delta: number;
    sourceId?: string;
    sourceTags?: string[];
    deliveryTags?: string[];
    customRules?: TagCollisionRule[];
  };
  'core:entity_state_mutated': {
    entityId: string;
    component: string;
    changes: Record<string, any>;
  };
  'core:vital_modification_resolved': VitalModificationResult;

  // 2. WORLD BUILDING & MACRO ECOSYSTEM
  'world:entity_created': {
    entityId: string;
    category: string;
    blueprintId?: string;
    tags: string[];
    initialComponents?: string[];
    creatorId?: string;
    timestamp?: number;
  };
  'world:entity_destroyed': {
    entityId: string;
    reason: 'slain' | 'sacrificed' | 'consumed' | 'dissolved' | 'expired' | 'manual';
    remnants?: string[];
    destroyerId?: string;
  };
  'world:entity_mutated': {
    entityId: string;
    category?: string;
    component: string;
    changes: Record<string, any>;
    previous?: Record<string, any>;
  };
  'world:contents_transferred': {
    itemEntityId: string;
    sourceContainerId?: string;
    targetContainerId?: string;
    slot?: string;
    quantity?: number;
  };
  'world:faction_relation_changed': {
    sourceFaction: string;
    targetFaction: string;
    delta: number;
    newStanding: number;
    reason: string;
  };
  'world:reputation_shifted': {
    entityId: string;
    factionId: string;
    delta: number;
    currentReputation: number;
    trigger: string;
  };
  'world:time_ticked': {
    worldTime: number;
    cycleId: string;
    season?: string;
    epoch?: string;
    deltaMs: number;
  };
  'world:tag_registered': {
    tag: string;
    category: string;
    description?: string;
    polarity?: 'positive' | 'negative' | 'neutral';
  };
  'world:tag_attached': {
    entityId: string;
    tag: string;
    origin?: string;
    duration?: number;
  };
  'world:tag_detached': {
    entityId: string;
    tag: string;
    reason?: string;
  };
  'world:concept_discovered': {
    conceptId: string;
    label: string;
    discoveredBy?: string;
    tags: string[];
    codexEntryId?: string;
  };

  // Crafting, Forge & Alchemical Synthesis
  'crafting:tag_harvested': {
    sourceEntityId: string;
    harvesterId?: string;
    tag: string;
    destinationPocket?: 'hand' | 'inventory' | 'codex';
    purity?: number;
  };
  'crafting:recipe_forged': {
    recipeId: string;
    crafterId?: string;
    inputTags: string[];
    outputEntityId: string;
    tagsGranted: string[];
  };
  'crafting:alchemical_reaction_resolved': {
    reactantTags: string[];
    catalystTag?: string;
    resultTags: string[];
    energyReleased?: number;
    hazardsProduced?: string[];
  };

  // 3. WRITING, SCENARIO & NARRATIVE
  'narrative:beat_triggered': {
    beatId: string;
    title: string;
    chapterId?: string;
    intensity: number;
    synopsis: string;
    activeCast: string[];
  };
  'narrative:objective_completed': {
    questId: string;
    objectiveId: string;
    completedBy?: string;
    rewards?: Record<string, any>;
  };
  'narrative:objective_failed': {
    questId: string;
    objectiveId: string;
    reason: string;
  };
  'narrative:spark_generated': {
    sparkId: string;
    prompt: string;
    seedTags: string[];
    generatedContent: string;
    targetDocId?: string;
  };
  'narrative:dialogue_uttered': {
    speakerId: string;
    listenerId?: string;
    text: string;
    tone?: string;
    demeanorTags?: string[];
    speechAct?: 'declare' | 'demand' | 'inquire' | 'threaten' | 'plead';
  };
  'narrative:dialogue_choice_selected': {
    choiceId: string;
    speakerId: string;
    promptId: string;
    consequenceTags?: string[];
  };
  'narrative:chronicle_entry_appended': {
    entryId: string;
    timestamp: number;
    category: 'combat' | 'dialogue' | 'discovery' | 'milestone' | 'lore' | 'system';
    summary: string;
    involvedEntities: string[];
  };
  'narrative:lore_note_pinned': {
    noteId: string;
    title: string;
    content: string;
    linkedEntities: string[];
  };

  // Diegetic Campaign / Tutorial Scenario Progression
  'scenario:step_started': {
    scenarioId: string;
    phaseIndex?: number;
    stepIndex: number;
    stepId?: string;
    title?: string;
    timestamp?: number;
  };
  'scenario:step_completed': {
    scenarioId: string;
    phaseIndex?: number;
    stepIndex: number;
    stepId?: string;
    title?: string;
    timestamp?: number;
  };
  'scenario:step_progressed': {
    scenarioId: string;
    phaseIndex: number;
    stepIndex: number;
    criteria: string;
    value: any;
  };
  'scenario:phase_advanced': {
    scenarioId: string;
    fromPhase: number;
    toPhase: number;
    title: string;
  };
  'scenario:completed': {
    scenarioId: string;
    outcome: string;
    stats?: Record<string, any>;
  };

  // 4. TABLETOP GAMING & TACTICAL EXPERIENCES
  'tabletop:dice_rolled': {
    rollId: string;
    rollerId?: string;
    expression: string;
    results: number[];
    total: number;
    dc?: number;
    isCritical?: boolean;
    isFumble?: boolean;
    purpose?: string;
  };
  'tabletop:check_resolved': {
    rollerId?: string;
    attribute: string;
    dc: number;
    roll: number;
    success: boolean;
    margin: number;
  };

  'tabletop:token_placed': {
    tokenId: string;
    entityId: string;
    gridX: number;
    gridY: number;
    layer?: string;
  };
  'tabletop:token_moved': {
    tokenId: string;
    entityId: string;
    from: { x: number; y: number };
    to: { x: number; y: number };
    x?: number;
    y?: number;
    elevation?: number;
    rotation?: number;
    cost?: number;
  };
  'tabletop:token_selected': {
    tokenId?: string;
    entityId?: string;
  };
  'tabletop:fog_of_war_updated': {
    revealedCells: Array<{ x: number; y: number }>;
    viewerId?: string;
  };

  'tabletop:initiative_rolled': {
    encounterId?: string;
    turnOrder: Array<{ entityId: string; initiative: number }>;
  };
  'tabletop:round_started': {
    encounterId?: string;
    roundNumber: number;
  };
  'tabletop:turn_changed': {
    encounterId?: string;
    previousEntityId?: string;
    activeEntityId: string;
    roundNumber: number;
    phase: 'upkeep' | 'action' | 'reaction' | 'end';
  };

  'combat:encounter_started': {
    encounterId: string;
    participants: string[];
    locationId?: string;
  };
  'combat:encounter_ended': {
    encounterId: string;
    victoriousFaction?: string;
    turnsElapsed: number;
  };
  'combat:attack_declared': {
    attackerId: string;
    targetId: string;
    actionId: string;
    deliveryTags: string[];
  };
  'combat:attack_resolved': {
    combatId?: string;
    attackerId: string;
    targetId?: string;
    defenderId?: string;
    actionId?: string;
    roll?: number;
    hit: boolean;
    critical?: boolean;
    damage?: number;
    damageType?: string;
    totalDamage?: number;
    deliveryTags?: string[];
    mitigationApplied?: string;
    conditionsApplied?: string[];
  };
  'combat:entity_damaged': {
    entityId: string;
    sourceId?: string;
    vital: VitalName;
    amount: number;
    current: number;
    ceiling: number;
    sourceTags?: string[];
  };
  'combat:entity_healed': {
    entityId: string;
    sourceId?: string;
    vital: VitalName;
    amount: number;
    current: number;
    ceiling: number;
  };
  'combat:entity_slain': {
    entityId: string;
    killerId?: string;
    killerTags?: string[];
    remnantTags?: string[];
  };
  'combat:condition_applied': {
    entityId: string;
    conditionTag: string;
    durationRounds?: number;
    sourceId?: string;
  };
  'combat:condition_cleared': {
    entityId: string;
    conditionTag: string;
    reason?: string;
  };

  'cards:card_played': {
    cardId: string;
    playerId: string;
    targetEntityId?: string;
    cost?: Record<string, number>;
  };
  'cards:card_drawn': {
    cardId: string;
    playerId: string;
    deckId?: string;
  };
  'cards:card_discarded': {
    cardId: string;
    playerId: string;
    reason?: string;
  };
  'cards:hand_pocket_tag_added': {
    tag: string;
    pocketSlot?: number;
    sourceEntityId?: string;
  };
  'cards:hand_pocket_tag_removed': {
    tag: string;
    destination?: string;
  };

  'physics:tag_collision_triggered': {
    sourceTags: string[];
    targetTags: string[];
    context?: string;
  };
  'physics:tag_reaction_resolved': {
    ruleId: string;
    effectiveDeltaMultiplier: number;
    conditionsTriggered: string[];
    narrativeCue?: string;
  };

  // 5. SPATIAL, TRAVEL & MACRO MOVEMENT
  'spatial:move_requested': { entityId: string; targetId: string };
  'spatial:moved': {
    entityId: string;
    x: number;
    y: number;
    z?: number;
    previousPosition?: { x: number; y: number; z?: number };
    travelDistance?: number;
    zoneId?: string;
  };
  'spatial:cluster_detected': {
    clusterId: string;
    entityIds: string[];
    centroid: { x: number; y: number };
    radius: number;
  };
  'hazard:triggered': {
    hazardId: string;
    entityId: string;
    potency: number;
    effect: string;
  };
  'spatial:topology_updated': {
    relationships: Array<{ source: string; relType: string; target: string }>;
  };
  'travel:intent_declared': { entityId: string; targetCellId: string; movementMode: string };
  'travel:tick_executed': {
    entityId: string;
    currentCellId: string;
    energyConsumed: number;
    aurasApplied: Record<string, number>;
  };
  'travel:interrupt_triggered': {
    entityId: string;
    currentCellId: string;
    reason: string;
    summary: string;
  };

  // 6. AI, UTILITY & EMERGENCE
  'ai:evaluate_actions': { entityId: string; contextId: string };
  'ai:action_selected': {
    entityId: string;
    actionId: string;
    utilityScore: number;
    targetId?: string;
  };
  'ai:action_resolved': {
    entityId: string;
    actionId: string;
    utilityScore: number;
    targetId?: string;
    accepted: boolean;
    message: string;
  };
  'ai:request_influence_map': { callback: (map: any) => void };
  'ui_notification': { level: 'info' | 'warning' | 'error'; title: string; message: string };

  // Deterministic Simulation Contract v1
  'simulation:utility_evaluated': {
    entityId: string;
    cycleId: string;
    selectedDriveId: string | null;
    scores: readonly UtilityScoreExplanation[];
  };
  'simulation:plan_created': ActionPlan;
  'simulation:plan_failed': PlanFailure;
  'simulation:behavior_step_requested': BehaviorCommand;
  'simulation:authoritative_outcome': AuthoritativeOutcome;
  'simulation:interrupt_triggered': SimulationInterrupt;
  'simulation:plan_preempted': {
    entityId: string;
    cycleId: string;
    planId: string;
    interruptId: string;
    stepIndex: number;
  };
  'simulation:plan_resumed': {
    entityId: string;
    cycleId: string;
    planId: string;
    interruptId: string;
    stepIndex: number;
  };
  'simulation:plan_invalidated': {
    entityId: string;
    cycleId: string;
    planId: string;
    interruptId: string;
    stepIndex: number;
    reason: 'preconditions_changed';
  };

  // LoreScript Live Context Graph v1
  'lore:simulation_tag_changed': {
    contractVersion: 1;
    graphRevision: number;
    nodeId: string;
    tag: string;
    operation: 'add' | 'remove';
  };
  'lore:utility_changed': {
    contractVersion: 1;
    graphRevision: number;
    nodeId: string;
    drive: string;
    previousScore: number | null;
    score: number;
  };
};

export type EventHandler<T extends keyof EventPayloads> = (payload: EventPayloads[T]) => void;

export interface EventHandlerError {
  event: keyof EventPayloads;
  payload: EventPayloads[keyof EventPayloads];
  error: unknown;
}

export interface PublishReport {
  delivered: number;
  errors: EventHandlerError[];
}

export interface EventRecord<T extends keyof EventPayloads = keyof EventPayloads> {
  readonly id: string;
  readonly sequenceNumber: number;
  readonly timestamp: number;
  readonly event: T;
  readonly payload: EventPayloads[T];
  readonly causationId?: string;
  readonly correlationId?: string;
  readonly sourceId?: string;
}

export type PatternHandler = (record: EventRecord) => void;

export interface EventBusOptions {
  onError?: (error: EventHandlerError) => void;
  maxHistorySize?: number;
  recordHistory?: boolean;
  clock?: () => number;
}

export interface EventPublishOptions {
  causationId?: string;
  correlationId?: string;
  sourceId?: string;
  timestamp?: number;
}

export interface HistoryFilter {
  domain?: string;
  afterSequence?: number;
  limit?: number;
}

export interface EventBusSnapshot {
  history: readonly EventRecord[];
  sequenceNumber: number;
}

export class EventBus {
  private listeners: { [K in keyof EventPayloads]?: Array<EventHandler<K>> } = {};
  private patternListeners: Array<{ pattern: string; regex: RegExp; handler: PatternHandler }> = [];
  private history: EventRecord[] = [];
  private sequenceCounter = 0;
  private disposed = false;
  private errorCount = 0;
  private handlerErrors: EventHandlerError[] = [];
  private readonly errorReporter?: (error: EventHandlerError) => void;
  private readonly maxHistorySize: number;
  private readonly recordHistory: boolean;
  private readonly clock?: () => number;

  public constructor(options: EventBusOptions = {}) {
    this.errorReporter = options.onError;
    this.maxHistorySize = options.maxHistorySize ?? 10000;
    this.recordHistory = options.recordHistory ?? true;
    this.clock = options.clock;
  }

  subscribe<T extends keyof EventPayloads>(event: T, handler: EventHandler<T>): () => void {
    if (this.disposed) {
      throw new Error('Cannot subscribe to a disposed EventBus');
    }
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event]!.push(handler);
    return () => this.unsubscribe(event, handler);
  }

  subscribePattern(pattern: string, handler: PatternHandler): () => void {
    if (this.disposed) {
      throw new Error('Cannot subscribe to a disposed EventBus');
    }
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const regex = new RegExp(`^${escaped}$`);
    const entry = { pattern, regex, handler };
    this.patternListeners.push(entry);
    return () => {
      this.patternListeners = this.patternListeners.filter((p) => p !== entry);
    };
  }

  unsubscribe<T extends keyof EventPayloads>(event: T, handler: EventHandler<T>): void {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event]!.filter((h) => h !== handler) as any;
  }

  publish<T extends keyof EventPayloads>(
    event: T,
    payload: EventPayloads[T],
    options?: EventPublishOptions,
  ): PublishReport {
    const report: PublishReport = { delivered: 0, errors: [] };
    if (this.disposed) return report;

    this.sequenceCounter += 1;
    const deterministicSuffix = deriveSeed(
      'eventBus',
      `${String(event)}:${this.sequenceCounter}`,
    ).slice(0, 6);
    const record: EventRecord<T> = {
      id: `evt-${this.sequenceCounter}-${deterministicSuffix}`,
      sequenceNumber: this.sequenceCounter,
      timestamp: options?.timestamp ?? (this.clock ? this.clock() : this.sequenceCounter),
      event,
      payload,
      causationId: options?.causationId,
      correlationId: options?.correlationId,
      sourceId: options?.sourceId,
    };

    if (this.recordHistory) {
      this.history.push(record as EventRecord);
      if (this.history.length > this.maxHistorySize) {
        this.history.shift();
      }
    }

    const exactHandlers = this.listeners[event];
    if (exactHandlers && exactHandlers.length > 0) {
      for (const handler of [...exactHandlers]) {
        try {
          handler(payload);
          report.delivered += 1;
        } catch (err) {
          const handlerError: EventHandlerError = { event, payload, error: err };
          report.errors.push(handlerError);
          this.errorCount += 1;
          this.handlerErrors.push(handlerError);
          if (this.errorReporter) {
            try {
              this.errorReporter(handlerError);
            } catch {
              // Observability only
            }
          }
        }
      }
    }

    if (this.patternListeners.length > 0) {
      for (const entry of [...this.patternListeners]) {
        if (entry.regex.test(event)) {
          try {
            entry.handler(record as EventRecord);
            report.delivered += 1;
          } catch (err) {
            const handlerError: EventHandlerError = { event, payload, error: err };
            report.errors.push(handlerError);
            this.errorCount += 1;
            this.handlerErrors.push(handlerError);
            if (this.errorReporter) {
              try {
                this.errorReporter(handlerError);
              } catch {
                // Observability only
              }
            }
          }
        }
      }
    }

    return report;
  }

  emit<T extends keyof EventPayloads>(
    event: T,
    payload: EventPayloads[T],
    options?: EventPublishOptions,
  ): PublishReport {
    return this.publish(event, payload, options);
  }

  dispatch<T extends keyof EventPayloads>(
    event: T,
    payload: EventPayloads[T],
    options?: EventPublishOptions,
  ): PublishReport {
    return this.publish(event, payload, options);
  }

  getHistory(filter?: HistoryFilter): readonly EventRecord[] {
    let result = this.history;
    if (filter?.domain) {
      const prefix = filter.domain.endsWith(':') ? filter.domain : `${filter.domain}:`;
      result = result.filter((rec) => rec.event.startsWith(prefix));
    }
    if (filter?.afterSequence !== undefined) {
      result = result.filter((rec) => rec.sequenceNumber > filter.afterSequence!);
    }
    if (filter?.limit && filter.limit > 0) {
      result = result.slice(-filter.limit);
    }
    return [...result];
  }

  getLatestRecord(): EventRecord | undefined {
    return this.history[this.history.length - 1];
  }

  clearHistory(): void {
    this.history = [];
  }

  createSnapshot(): EventBusSnapshot {
    return {
      history: [...this.history],
      sequenceNumber: this.sequenceCounter,
    };
  }

  restoreSnapshot(snapshot: EventBusSnapshot): void {
    this.history = [...snapshot.history];
    this.sequenceCounter = snapshot.sequenceNumber;
  }

  replay(records: readonly EventRecord[], options: { dispatch?: boolean } = {}): PublishReport[] {
    const shouldDispatch = options.dispatch !== false;
    const reports: PublishReport[] = [];
    for (const rec of records) {
      if (shouldDispatch) {
        reports.push(
          this.publish(rec.event as keyof EventPayloads, rec.payload as any, {
            causationId: rec.causationId,
            correlationId: rec.correlationId,
            sourceId: rec.sourceId,
          }),
        );
      } else {
        this.sequenceCounter += 1;
        this.history.push({ ...rec, sequenceNumber: this.sequenceCounter });
      }
    }
    return reports;
  }

  clear(event?: keyof EventPayloads): void {
    if (event) {
      delete this.listeners[event];
    } else {
      this.listeners = {};
      this.patternListeners = [];
    }
  }

  dispose(): void {
    this.clear();
    this.clearHistory();
    this.disposed = true;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get totalErrorCount(): number {
    return this.errorCount;
  }

  get currentSequence(): number {
    return this.sequenceCounter;
  }

  get errors(): readonly EventHandlerError[] {
    return [...this.handlerErrors];
  }

  listenerCount(event?: keyof EventPayloads): number {
    if (event) return this.listeners[event]?.length ?? 0;
    const exactCount = Object.values(this.listeners).reduce(
      (total, handlers) => total + (handlers?.length ?? 0),
      0,
    );
    return exactCount + this.patternListeners.length;
  }
}

export const coreEventBus = new EventBus();
