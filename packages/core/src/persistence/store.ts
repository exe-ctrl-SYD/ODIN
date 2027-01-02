// @target: /packages/core/src/persistence/store.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Define the headless core store port and deterministic in-memory world store for cards, links, epistemic events, and episodic memories.

import type { RegisteredActionRecord } from '../sim/actionRegistry';
import type { LidCoverage, LidFieldFidelity, LidIndexStatus, WeightedFacetLabel } from '../ucs/cognitiveNodeSchema';

export type AuthoringMode = 'outline' | 'discovery';
export type PersonaAuthoringMode = AuthoringMode | 'inherit';
export type TimeMode = 'paused' | 'step' | 'live';
export type FieldVisibility = 'public' | 'known-to-related' | 'hidden' | 'author-only';

export interface CorePersonaRecord {
  id: string;
  name: string;
  role: string;
  authoringMode: PersonaAuthoringMode;
  modelId?: string;
}

export interface CoreProposalRecord {
  id: string;
  kind:
    | 'card.create'
    | 'card.update'
    | 'field.update'
    | 'time.advance'
    | 'component.add'
    | 'component.remove'
    | 'component.upgrade'
    | 'entity.merge';
  status: 'pending' | 'approved' | 'rejected' | 'archived';
  targetNuid: string;
  targetField?: string;
  templateId?: string;
  title: string;
  sig: string;
  content: string;
  tags: string[];
  fields: Record<string, unknown>;
  actor: string;
  rationale?: string;
  source?: string;
  batchId?: string;
  tick: number;
  rawInput?: string;
  advanceTicks?: number;
  toVersion?: number;
  mergePairs?: Array<{ sourceNuid: string; targetNuid: string; componentId: string }>;
}

export interface CoreBacklogRecord {
  id: string;
  title: string;
  rawText: string;
  targetSig: string;
  tags: string[];
  source: string;
  tick: number;
  fromProposalId?: string;
}

export interface CoreWhisperRecord {
  id: string;
  targetNuid?: string;
  message: string;
  actor: string;
  tick: number;
  dismissed: boolean;
}

export interface ChangeFieldDiff {
  nuid: string;
  field: string;
  op: 'add' | 'update' | 'remove';
  before?: unknown;
  after?: unknown;
}

export type ChangeCardAfterPatch = Partial<
  Pick<
    CoreCardRecord,
    | 'title'
    | 'content'
    | 'tags'
    | 'type'
    | 'sig'
    | 'parentPlaceNuid'
    | 'factionId'
    | 'components'
    | 'templateId'
    | 'boundary'
    | 'fieldMeta'
  >
>;

export interface ChangeCardDiff {
  nuid: string;
  existedBefore: boolean;
  existedAfter: boolean;
  deletedBefore: boolean;
  deletedAfter: boolean;
  versionBefore: number;
  versionAfter: number;
  cardBefore?: CoreCardRecord | null;
  cardAfter?: CoreCardRecord | null;
  afterPatch?: ChangeCardAfterPatch | null;
}

export interface ChangeLinkDiff {
  linkId: string;
  before?: CoreLinkRecord | null;
  after?: CoreLinkRecord | null;
}

export interface CoreStoredComponentRecord {
  def: string;
  version: number;
  layer: 'authored' | 'runtime';
  fields: Record<string, unknown>;
  detached?: boolean;
  origin?: Record<string, unknown>;
}

export interface CoreNuidAliasRecord {
  aliasNuid: string;
  targetNuid: string;
  componentId: string;
  mark: string;
  sourceCardSnapshot?: CoreCardRecord;
  /** Spoken or written form, when this alias records a mention rather than a retired card id. */
  surface?: string;
  /** Context scope. The same surface may alias different cards under different scopes. */
  scope?: string;
}

export interface ChangeAliasDiff {
  aliasNuid: string;
  before?: CoreNuidAliasRecord | null;
  after?: CoreNuidAliasRecord | null;
}

export interface CoreRuntimeSnapshot {
  tick: number;
  drives: Record<string, Record<string, number>>;
  catchupSummaries: CoreCatchUpSummaryRecord[];
  scheduledEvents: CoreScheduledEventRecord[];
  runtimeTrackers: Record<string, Record<string, CoreRuntimeTrackerEntry>>;
}

export interface ChangeLogEntry {
  changeId: string;
  batchId: string;
  seq: number;
  actor: string;
  mode: AuthoringMode | 'creator';
  tick: number;
  command: string;
  sourceProposalId?: string;
  status: 'active' | 'undone';
  undoneByChangeId?: string;
  redoneOfChangeId?: string;
  touchedKeys: string[];
  fieldDiffs: ChangeFieldDiff[];
  cardDiffs: ChangeCardDiff[];
  linkDiffs: ChangeLinkDiff[];
  aliasDiffs?: ChangeAliasDiff[];
  runtimeSnapshotBefore?: CoreRuntimeSnapshot;
  runtimeSnapshotAfter?: CoreRuntimeSnapshot;
  allocatedNuids: string[];
  retiredNuids: string[];
}

export interface CoreEcsEntityCacheEntry {
  nuid: string;
  title: string;
  sig: string;
  parentPlaceNuid: string | null;
  deleted: boolean;
  version: number;
}

export interface CoreEcsStateCache {
  worldId: string;
  tick: number;
  sourceJournalSeq: number;
  stateHash: string;
  entities: Record<string, CoreEcsEntityCacheEntry>;
}

export interface CoreFieldMeta {
  visibility?: FieldVisibility;
  self?: 'aware' | 'unaware';
  shadow?: boolean;
  componentId?: string;
  templatePath?: string;
  fieldType?: 'text' | 'list' | 'link' | 'number' | 'checklist';
  linksTo?: string[];
}

export const CONTAINMENT_AXES = [
  'spatial',
  'taxonomic',
  'compositional',
  'scope',
  'causal',
  'temporal',
  'epistemic',
  'semantic',
  'associative',
] as const;

export type ContainmentAxis = (typeof CONTAINMENT_AXES)[number];

/** Canonical containment axis alias normalizer (maps legacy `'composition'` to `'compositional'`). */
export function normalizeContainmentAxis(rawAxis?: string | null): ContainmentAxis | undefined {
  if (typeof rawAxis !== 'string') return undefined;
  const clean = rawAxis.trim().toLowerCase();
  if (!clean) return undefined;
  if (clean === 'composition') return 'compositional';
  if ((CONTAINMENT_AXES as readonly string[]).includes(clean)) {
    return clean as ContainmentAxis;
  }
  return undefined;
}

export type EdgeDirection = 'forward' | 'reverse' | 'bidirectional';

export type NodeContainmentState = 'open' | 'sealed' | 'isolated' | 'breached' | 'abstract';

export interface CoreNodeBoundary {
  state: NodeContainmentState;
  epistemicPermMilli: number;
  causalPermMilli: number;
  kineticPermMilli: number;
  physicalPermMilli: number;
  clearance?: FieldVisibility;
  shadowGated?: boolean;
  summaryDigest?: string;
  indexStatus?: LidIndexStatus;
  coverage?: LidCoverage;
  fieldFidelity?: Record<string, LidFieldFidelity>;
}

export interface CoreCardRecord {
  id: number | string;
  nuid: string;
  templateId?: string;
  title: string;
  type: string;
  sig: string;
  tags: string[];
  content: string;
  fields: Record<string, unknown>;
  facets?: WeightedFacetLabel[];
  fieldMeta?: Record<string, CoreFieldMeta>;
  components?: Record<string, CoreStoredComponentRecord>;
  selfUnawareFields?: string[];
  parentPlaceNuid?: string | null;
  parentContainerId?: string | null;
  factionId?: string | null;
  utilities?: Record<string, number>;
  boundary?: CoreNodeBoundary;
  version: number;
  deleted?: boolean;
}

export interface CoreLinkRecord {
  id: string;
  sourceNuid: string;
  targetNuid: string;
  relationshipType: string;
  direction?: EdgeDirection;
  axis?: ContainmentAxis;
  weightMilli?: number;
  isBidirectional?: boolean;
  isSecret?: boolean;
  configGuards?: readonly string[];
  opsDeclaredUnresolved?: boolean;
}

export type EpistemicEventKind =
  | 'told'
  | 'observed'
  | 'shared_place'
  | 'defined_relationship'
  | 'common_knowledge'
  | 'knowledge_assert';

export interface EpistemicEventRecord {
  id: string;
  kind: EpistemicEventKind;
  observerNuid?: string;
  subjectNuid: string;
  scope?: {
    worldWide?: boolean;
    placeNuid?: string;
    factionId?: string;
  };
  revealedVisibility?: 'public' | 'known-to-related' | 'hidden';
  revealedFields?: string[];
  statement?: string;
  source?: string;
  tick: number;
}

export interface EpisodicMemoryRecord {
  id: string;
  ownerNuid: string;
  subjectNuid?: string;
  summary: string;
  salience: number;
  baseSalienceMilli?: number;
  tick: number;
  lastDecayTick?: number;
  actorId: string;
  modelId?: string;
  sourceFacts: string[];
}

export interface CoreScheduledEventRecord {
  id: string;
  dueTick: number;
  sourceNuid: string;
  targetNuid: string;
  signal: string;
  persist?: boolean;
}

export interface CoreRuntimeTrackerEntry {
  current: number;
  min: number;
  max: number;
  dieFace?: number;
}

export interface CoreCatchUpSummaryRecord {
  batchId: string;
  fromTick: number;
  toTick: number;
  wallclockGapMs: number;
  firedEvents: string[];
  truncated: boolean;
  macroDecisions: Array<{ entityNuid: string; goalId: string; roll: number }>;
  summary: string;
}

export interface CoreNarrationRecord {
  id: string;
  tick: number;
  actor: string;
  modelId?: string;
  prose: string;
  sourceEventIds: string[];
  status: 'produced' | 'refused';
  error?: string;
}

export interface CoreMcpToolAuditRecord {
  seq: number;
  tick: number;
  tool: string;
  observer: string;
  role: string;
  modelId?: string;
}

export interface CoreWorldSettings {
  authoringMode: AuthoringMode;
  maxPersonaMode?: AuthoringMode;
  shadowEnabled: boolean;
  shadowPurpose?: string;
  timeMode: TimeMode;
  timeScale?: number;
  catchupPolicy?: 'off' | 'offer' | 'auto';
  catchupMaxSpan?: number;
  catchupMaxEvents?: number;
  catchupMaxAgentSteps?: number;
  markSet: string[];
  retiredNuids: string[];
}

export interface CoreWorldState {
  worldId: string;
  settings: CoreWorldSettings;
  tick: number;
  cards: Map<string, CoreCardRecord>;
  links: CoreLinkRecord[];
  epistemicEvents: EpistemicEventRecord[];
  memories: EpisodicMemoryRecord[];
  intents: Map<string, string>;
  personas: Map<string, CorePersonaRecord>;
  proposals: Map<string, CoreProposalRecord>;
  backlog: Map<string, CoreBacklogRecord>;
  whispers: Map<string, CoreWhisperRecord>;
  changes: ChangeLogEntry[];
  nuidAliases: Map<string, CoreNuidAliasRecord>;
  actions: Map<string, RegisteredActionRecord>;
  runtimeTrackers: Map<string, Record<string, CoreRuntimeTrackerEntry>>;
  scheduledEvents: Map<string, CoreScheduledEventRecord>;
  runtimeState: {
    drives: Record<string, Record<string, number>>;
    catchupSummaries: CoreCatchUpSummaryRecord[];
  };
  narrations: CoreNarrationRecord[];
  mcpToolAudit: CoreMcpToolAuditRecord[];
  ecsStateCache: CoreEcsStateCache | null;
}

export interface CoreStorePort {
  getWorld(worldId: string): CoreWorldState;
  upsertCard(
    worldId: string,
    card: Partial<CoreCardRecord> & { nuid: string; title: string },
    options?: { replaceFields?: boolean; preserveVersion?: boolean },
  ): CoreCardRecord;
  removeCard(worldId: string, nuid: string): boolean;
  addLink(worldId: string, link: CoreLinkRecord): void;
  updateLink(worldId: string, linkId: string, updates: Partial<CoreLinkRecord>): CoreLinkRecord | null;
  removeLink(worldId: string, linkId: string): boolean;
  recordEpistemicEvent(worldId: string, event: EpistemicEventRecord): void;
  recordMemory(worldId: string, memory: EpisodicMemoryRecord): void;
  setIntent(worldId: string, entityNuid: string, goalId: string | null): void;
}

/** Domain-neutral vault/state aliases for core persistence types. */
export type CoreVaultSettings = CoreWorldSettings;
export type CoreVaultState = CoreWorldState;
export type VaultState = CoreWorldState;
export type VaultStorePort = CoreStorePort;

/**
 * Domain-neutral record tracking an unresolved constraint violation, contradiction,
 * or deferred obligation (`ConstraintDebt`).
 */
export interface ConstraintDebtRecord {
  id: string;
  subjectNuid: string;
  kind: string;
  severityMilli: number;
  summary: string;
  status: 'open' | 'resolved' | 'waived';
  provenance?: string;
  tick: number;
}

/** Backward-compatibility alias for legacy `LoreDebtRecord`. */
export type LoreDebtRecord = ConstraintDebtRecord;

export function createDefaultWorldSettings(overrides: Partial<CoreWorldSettings> = {}): CoreWorldSettings {
  return {
    authoringMode: overrides.authoringMode ?? 'outline',
    maxPersonaMode: overrides.maxPersonaMode,
    shadowEnabled: overrides.shadowEnabled ?? false,
    shadowPurpose: overrides.shadowPurpose,
    timeMode: overrides.timeMode ?? 'paused',
    ...(overrides.timeScale !== undefined ? { timeScale: overrides.timeScale } : {}),
    ...(overrides.catchupPolicy !== undefined ? { catchupPolicy: overrides.catchupPolicy } : {}),
    ...(overrides.catchupMaxSpan !== undefined ? { catchupMaxSpan: overrides.catchupMaxSpan } : {}),
    ...(overrides.catchupMaxEvents !== undefined ? { catchupMaxEvents: overrides.catchupMaxEvents } : {}),
    ...(overrides.catchupMaxAgentSteps !== undefined
      ? { catchupMaxAgentSteps: overrides.catchupMaxAgentSteps }
      : {}),
    markSet: overrides.markSet ? [...overrides.markSet] : ['FE', 'SE', 'TE'],
    retiredNuids: overrides.retiredNuids ? [...overrides.retiredNuids] : [],
  };
}

export function createEmptyWorldState(worldId: string, settings?: Partial<CoreWorldSettings>): CoreWorldState {
  return {
    worldId,
    settings: createDefaultWorldSettings(settings),
    tick: 0,
    cards: new Map(),
    links: [],
    epistemicEvents: [],
    memories: [],
    intents: new Map(),
    personas: new Map(),
    proposals: new Map(),
    backlog: new Map(),
    whispers: new Map(),
    changes: [],
    nuidAliases: new Map(),
    actions: new Map(),
    runtimeTrackers: new Map(),
    scheduledEvents: new Map(),
    runtimeState: { drives: {}, catchupSummaries: [] },
    narrations: [],
    mcpToolAudit: [],
    ecsStateCache: null,
  };
}

function cloneFieldMetaMap(
  meta: Record<string, CoreFieldMeta> | undefined,
): Record<string, CoreFieldMeta> | undefined {
  if (!meta) return undefined;
  const out: Record<string, CoreFieldMeta> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!v || typeof v !== 'object') continue;
    out[k] = {
      ...v,
      ...(v.linksTo ? { linksTo: [...v.linksTo] } : {}),
    };
  }
  return out;
}

export function createInMemoryStore(
  initialWorlds: Record<
    string,
    {
      settings?: Partial<CoreWorldSettings>;
      tick?: number;
      cards?: Array<Partial<CoreCardRecord> & { nuid: string; title: string }>;
      links?: CoreLinkRecord[];
      epistemicEvents?: EpistemicEventRecord[];
      memories?: EpisodicMemoryRecord[];
    }
  > = {},
): CoreStorePort {
  const worlds = new Map<string, CoreWorldState>();

  const ensureWorld = (worldId: string): CoreWorldState => {
    let w = worlds.get(worldId);
    if (!w) {
      w = createEmptyWorldState(worldId);
      worlds.set(worldId, w);
    }
    return w;
  };

  for (const [worldId, seed] of Object.entries(initialWorlds)) {
    const w = createEmptyWorldState(worldId, seed.settings);
    w.tick = seed.tick ?? 0;
    worlds.set(worldId, w);
    for (const c of seed.cards ?? []) {
      const record: CoreCardRecord = {
        id: c.id ?? c.nuid,
        nuid: c.nuid,
        ...(c.templateId ? { templateId: c.templateId } : {}),
        title: c.title,
        type: c.type ?? c.sig ?? 'CHA',
        sig: (c.sig ?? c.type ?? 'CHA').toUpperCase(),
        tags: c.tags ? [...c.tags] : [],
        content: c.content ?? '',
        fields: c.fields ? { ...c.fields } : {},
        fieldMeta: cloneFieldMetaMap(c.fieldMeta),
        ...(c.components !== undefined
          ? { components: clonePlainValue(c.components) as Record<string, CoreStoredComponentRecord> }
          : {}),
        selfUnawareFields: c.selfUnawareFields ? [...c.selfUnawareFields] : undefined,
        parentPlaceNuid: c.parentPlaceNuid ?? (c.fields?.parent_container_id as string | undefined) ?? null,
        ...(c.parentContainerId !== undefined ? { parentContainerId: c.parentContainerId } : {}),
        factionId: c.factionId ?? (c.fields?.faction as string | undefined) ?? null,
        utilities: c.utilities ? { ...c.utilities } : undefined,
        ...(c.boundary !== undefined ? { boundary: { ...c.boundary } } : {}),
        version: c.version ?? 1,
        deleted: Boolean(c.deleted),
      };
      w.cards.set(record.nuid, record);
    }
    if (seed.links) w.links.push(...seed.links.map((l) => ({ ...l })));
    if (seed.epistemicEvents) w.epistemicEvents.push(...seed.epistemicEvents.map((e) => ({ ...e })));
    if (seed.memories) w.memories.push(...seed.memories.map((m) => ({ ...m, sourceFacts: [...m.sourceFacts] })));
  }

  return {
    getWorld(worldId: string): CoreWorldState {
      return ensureWorld(worldId);
    },
    upsertCard(
      worldId: string,
      card: Partial<CoreCardRecord> & { nuid: string; title: string },
      options?: { replaceFields?: boolean; preserveVersion?: boolean },
    ): CoreCardRecord {
      const w = ensureWorld(worldId);
      const existing = w.cards.get(card.nuid);
      const nextFields = options?.replaceFields
        ? { ...(card.fields ?? {}) }
        : { ...(existing?.fields ?? {}), ...(card.fields ?? {}) };
      const nextVersion = options?.preserveVersion
        ? (card.version ?? existing?.version ?? 1)
        : (existing?.version ?? 0) + 1;
      const nextTemplateId = card.templateId !== undefined ? card.templateId : existing?.templateId;
      const mergedFieldMeta = card.fieldMeta
        ? options?.replaceFields
          ? cloneFieldMetaMap(card.fieldMeta)
          : { ...(cloneFieldMetaMap(existing?.fieldMeta) ?? {}), ...(cloneFieldMetaMap(card.fieldMeta) ?? {}) }
        : cloneFieldMetaMap(existing?.fieldMeta);
      const merged: CoreCardRecord = {
        id: card.id ?? existing?.id ?? card.nuid,
        nuid: card.nuid,
        ...(nextTemplateId ? { templateId: nextTemplateId } : {}),
        title: card.title ?? existing?.title ?? 'Untitled',
        type: card.type ?? existing?.type ?? card.sig ?? 'CHA',
        sig: (card.sig ?? existing?.sig ?? card.type ?? 'CHA').toUpperCase(),
        tags: card.tags ? [...card.tags] : existing?.tags ? [...existing.tags] : [],
        content: card.content ?? existing?.content ?? '',
        fields: nextFields,
        fieldMeta: mergedFieldMeta,
        ...(card.components !== undefined
          ? { components: clonePlainValue(card.components) as Record<string, CoreStoredComponentRecord> }
          : existing?.components !== undefined
            ? {
                components: clonePlainValue(existing.components) as Record<
                  string,
                  CoreStoredComponentRecord
                >,
              }
            : {}),
        selfUnawareFields: card.selfUnawareFields
          ? [...card.selfUnawareFields]
          : existing?.selfUnawareFields,
        parentPlaceNuid:
          card.parentPlaceNuid !== undefined
            ? card.parentPlaceNuid
            : existing?.parentPlaceNuid ?? null,
        ...(card.parentContainerId !== undefined
          ? { parentContainerId: card.parentContainerId }
          : existing?.parentContainerId !== undefined
            ? { parentContainerId: existing.parentContainerId }
            : {}),
        factionId: card.factionId !== undefined ? card.factionId : existing?.factionId ?? null,
        utilities: card.utilities ? { ...(existing?.utilities ?? {}), ...card.utilities } : existing?.utilities,
        ...(card.boundary !== undefined
          ? { boundary: { ...card.boundary } }
          : existing?.boundary !== undefined
            ? { boundary: { ...existing.boundary } }
            : {}),
        version: nextVersion,
        deleted: card.deleted ?? existing?.deleted ?? false,
      };
      w.cards.set(merged.nuid, merged);
      return merged;
    },
    removeCard(worldId: string, nuid: string): boolean {
      const w = ensureWorld(worldId);
      const existed = w.cards.delete(nuid);
      if (w.links.length > 0) {
        const remaining = w.links.filter((l) => l.sourceNuid !== nuid && l.targetNuid !== nuid);
        w.links.length = 0;
        w.links.push(...remaining);
      }
      return existed;
    },
    addLink(worldId: string, link: CoreLinkRecord): void {
      const w = ensureWorld(worldId);
      w.links.push({ ...link });
    },
    updateLink(worldId: string, linkId: string, updates: Partial<CoreLinkRecord>): CoreLinkRecord | null {
      const w = ensureWorld(worldId);
      const target = w.links.find((l) => l.id === linkId);
      if (!target) return null;
      Object.assign(target, updates);
      return { ...target };
    },
    removeLink(worldId: string, linkId: string): boolean {
      const w = ensureWorld(worldId);
      const idx = w.links.findIndex((l) => l.id === linkId);
      if (idx === -1) return false;
      w.links.splice(idx, 1);
      return true;
    },
    recordEpistemicEvent(worldId: string, event: EpistemicEventRecord): void {
      const w = ensureWorld(worldId);
      w.epistemicEvents.push({ ...event });
    },
    recordMemory(worldId: string, memory: EpisodicMemoryRecord): void {
      const w = ensureWorld(worldId);
      w.memories.push({ ...memory, sourceFacts: [...memory.sourceFacts] });
    },
    setIntent(worldId: string, entityNuid: string, goalId: string | null): void {
      const w = ensureWorld(worldId);
      if (goalId === null) w.intents.delete(entityNuid);
      else w.intents.set(entityNuid, goalId);
    },
  };
}

/**
 * Pure structural clone for plain JSON-compatible records without JSON stringify/parse round-trips.
 */
export function clonePlainValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => clonePlainValue(item)) as unknown as T;
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    out[key] = clonePlainValue(src[key]);
  }
  return out as T;
}

/**
 * Reconstructs a post-mutation card view from a single `cardBefore` snapshot + sparse `afterPatch` + `fieldDiffs`,
 * avoiding a duplicate full `cardAfter` card snapshot on updates.
 */
export function reconstructCardAfterFromDiff(
  cd: ChangeCardDiff,
  fieldDiffs: readonly ChangeFieldDiff[],
  fallbackWorldCard?: CoreCardRecord | null,
): CoreCardRecord | null {
  if (cd.cardAfter) return cd.cardAfter;
  if (!cd.existedAfter) return null;
  if (!cd.cardBefore) return fallbackWorldCard ?? null;
  const nextFields: Record<string, unknown> = { ...(cd.cardBefore.fields ?? {}) };
  for (const fd of fieldDiffs) {
    if (fd.nuid !== cd.nuid) continue;
    if (fd.op === 'remove') delete nextFields[fd.field];
    else nextFields[fd.field] = fd.after;
  }
  return {
    ...cd.cardBefore,
    ...(cd.afterPatch ?? {}),
    fields: nextFields,
    version: cd.versionAfter,
    deleted: cd.deletedAfter,
  };
}
