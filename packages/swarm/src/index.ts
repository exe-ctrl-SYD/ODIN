// @target: /packages/swarm/src/index.ts [new file] | @lang: typescript | @theory: Search, Game Theory & Event Sourcing
// @intent: Implement Odin speculative timeline branching, sub-agent Norn GOAP plan execution, deterministic outcome scoring, cherry-picking to canon, and core parameter adaptation.

import {
  CORE_ACTION_PACK,
  CognitiveSymbolTable,
  FactArena,
  FractalTopologyIndex,
  NodeBoundaryTable,
  appendValkyrieScopeLessons,
  buildCsrFromWorld,
  buildEpistemicWorldIndex,
  classifyEdgeVerbToAxis,
  compareRank,
  compileCardLoreScriptToNode,
  compileLoreScriptProgram,
  computeSalienceAttention,
  computeSisBrakeFromMimirLessons,
  createCoreDrives,
  createEngine,
  createInfluenceFieldSet,
  createInMemoryStore,
  createMctsTreePool,
  deriveEntityComponentsOnRead,
  detectPromiseBookTampering,
  evaluateBehavioralControlStep,
  filterCardForObserver,
  ingestCoreLinksIntoTopology,
  isAuthorUnfilteredRole,
  loadWorldIntoArena,
  parseValkyrieScopeLessons,
  planCoreNarrativeFromDrives,
  planGoal,
  propagateContainerRollups,
  resolveValkyrieActionIdForBranch,
  runMctsSearch,
  satisfiesPredicatesInArena,
  selectDrive,
  selectTopKDeskNodes,
  validateProposalEvent,
  validateWeightChangeEvent,
  type ActionDefinition,
  type ChangeLogEntry,
  type CompiledValkyrieForkSpec,
  type ContainmentAxis,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type CoreWorldState,
  type DualControlState,
  type FactValue,
  type GoalDefinition,
  type LoreEngineInstance,
  type MctsAlternativeBranch,
  type MetacognitiveModulationProfile,
  type ObserverRole,
  type ProposalEvent,
  type UtilityDrive,
  type ValkyrieScopeLessonRecord,
  type WeightChangeEvent,
} from '@workspace/core';
import {
  CartridgeConsole,
  SealShardedRomReader,
  VaultDeltaOverlay,
  allowedShardsForRole,
} from '@workspace/core-store-json';
import {
  synthesizeGroundedResponse,
  type NeuroCognitiveGraphWalkResult,
} from '@workspace/linguistics';

export * from './valkyrieDuties';
export * from './graphStructure';
export * from './hypothesisTournament';
export * from './sindriRefinery';
export * from './ymirSandbox';
export * from './causalAce';

export interface SubAgentCandidateWrite {
  targetNuid: string;
  title?: string;
  sig?: string;
  content?: string;
  parentPlaceNuid?: string | null;
  boundary?: CoreNodeBoundary;
  fields?: Record<string, unknown>;
  trackerUpdates?: ReadonlyArray<{ label: string; value: number; min?: number; max?: number }>;
  candidateLinks?: ReadonlyArray<{
    sourceNuid: string;
    targetNuid: string;
    relation: string;
    axis?: string;
    direction?: 'forward' | 'reverse' | 'bidirectional';
  }>;
}

export interface SubAgentStrategy {
  branchId: string;
  name: string;
  actor: string;
  observer?: string;
  role?: ObserverRole;
  scopeRootNuid?: string;
  driveWeights: Record<string, number>;
  facts: Record<string, FactValue>;
  goals?: readonly GoalDefinition[];
  customDrives?: readonly UtilityDrive[];
  customActions?: readonly ActionDefinition[];
  candidateWrites: readonly SubAgentCandidateWrite[];
  loreScriptDraft?: string;
  weightChangeEvents?: readonly WeightChangeEvent[];
  proposalEvents?: readonly ProposalEvent[];
  constraints?: {
    forbiddenFields?: readonly string[];
    requirePlanSuccess?: boolean;
    targetRiskCeiling?: number;
    riskScore?: number;
  };
}

export interface BranchOutcomeScore {
  goalScore: number;
  safetyScore: number;
  efficiencyScore: number;
  totalScore: number;
  verdict: 'overwhelming_success' | 'viable' | 'failed';
  reasons: string[];
}

export interface CorticalActivationTrace {
  sensorySaga: number;
  muninnCompressor: number;
  huginnGate: number;
  rspDrives: number;
  nornGoap: number;
  tracerySynthesis: number;
}

export interface SubAgentBranchResult {
  branchId: string;
  name: string;
  actor: string;
  focalNuid: string;
  branchCanonHash: string;
  branchRuntimeHash: string;
  selectedDriveId: string | null;
  selectedGoalId: string | null;
  planSteps: string[];
  planCost: number;
  skippedDiagnostics: Array<{ targetId: string; reason: string; detail: string }>;
  changes: ChangeLogEntry[];
  score: BranchOutcomeScore;
  synthesisProse: string;
  corticalActivation: CorticalActivationTrace;
  strategy: SubAgentStrategy;
  branchEngine: LoreEngineInstance;
}

export interface SpeculativeSwarmResult {
  worldId: string;
  focalNuid: string;
  mainCanonHashBefore: string;
  mainCanonHashAfter: string;
  branches: SubAgentBranchResult[];
  winner: SubAgentBranchResult | null;
  marginOverRunnerUp: number;
  recommendAutoCherryPick: boolean;
}

function clonePlainValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => clonePlainValue(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = clonePlainValue(v);
  }
  return out as T;
}

function isDerivedCartridgeLidCard(c: CoreCardRecord): boolean {
  return Boolean(
    c.fields &&
      typeof c.fields === 'object' &&
      (c.fields as Record<string, unknown>).derived_cartridge_lid === true,
  );
}

/**
 * Copy-on-write card clone isolating nested field objects/arrays without full JSON round-trips.
 * Read-only derived cartridge Lid cards are shared by immutable reference to stay under the 96 MB heap cap.
 */
function cloneCardCopyOnWrite(c: CoreCardRecord): CoreCardRecord {
  if (isDerivedCartridgeLidCard(c)) return c;
  const clonedFields: Record<string, unknown> = {};
  if (c.fields) {
    for (const [k, v] of Object.entries(c.fields)) {
      clonedFields[k] = v !== null && typeof v === 'object' ? clonePlainValue(v) : v;
    }
  }
  return {
    ...c,
    tags: c.tags ? [...c.tags] : [],
    fields: clonedFields,
    ...(c.fieldMeta ? { fieldMeta: clonePlainValue(c.fieldMeta) } : {}),
    ...(c.components ? { components: clonePlainValue(c.components) } : {}),
    ...(c.selfUnawareFields ? { selfUnawareFields: [...c.selfUnawareFields] } : {}),
    ...(c.utilities ? { utilities: { ...c.utilities } } : {}),
    ...(c.boundary ? { boundary: { ...c.boundary } } : {}),
  };
}

/**
 * Forks an isolated in-memory engine copy from `mainEngine` without mutating `mainEngine`.
 * Uses shallow copy-on-write card overlays to stay strictly under the 96 MB heap cap.
 * When `scopeRootNuid` is provided, clones only the container root and its descendants + internal edges/events/memories.
 */
export interface AttachedCartridgeConsoleMeta {
  readonly console: CartridgeConsole;
  readonly cartridgeId?: string;
  readonly romDir?: string;
}

export interface ForkOverlayHandle {
  readonly overlay: VaultDeltaOverlay;
  readonly romReader: SealShardedRomReader | null;
  readonly mode: 'delta-overlay' | 'in-memory';
  readonly openedShards: readonly string[];
  close: () => void;
}

const ATTACHED_CARTRIDGE_CONSOLES = new WeakMap<LoreEngineInstance, AttachedCartridgeConsoleMeta>();
const FORK_OVERLAY_HANDLES = new WeakMap<LoreEngineInstance, ForkOverlayHandle>();
let forkSeqCounter = 0;

export function attachCartridgeConsoleToEngine(
  engine: LoreEngineInstance,
  cartridgeConsole: CartridgeConsole,
  options: { readonly cartridgeId?: string; readonly romDir?: string } = {},
): void {
  ATTACHED_CARTRIDGE_CONSOLES.set(engine, {
    console: cartridgeConsole,
    cartridgeId: options.cartridgeId,
    romDir: options.romDir,
  });
}

export function detachCartridgeConsoleFromEngine(engine: LoreEngineInstance): boolean {
  return ATTACHED_CARTRIDGE_CONSOLES.delete(engine);
}

export function getAttachedCartridgeConsole(
  engine: LoreEngineInstance,
): AttachedCartridgeConsoleMeta | null {
  return ATTACHED_CARTRIDGE_CONSOLES.get(engine) ?? null;
}

export function getForkOverlayHandle(branchEngine: LoreEngineInstance): ForkOverlayHandle | null {
  return FORK_OVERLAY_HANDLES.get(branchEngine) ?? null;
}

export function disposeForkBranch(branchEngine: LoreEngineInstance | null | undefined): void {
  if (!branchEngine) return;
  const handle = FORK_OVERLAY_HANDLES.get(branchEngine);
  if (handle) {
    FORK_OVERLAY_HANDLES.delete(branchEngine);
    handle.close();
  }
}

class DeltaOverlayCardMap extends Map<string, CoreCardRecord> {
  private readonly forkOverlay: VaultDeltaOverlay;
  private readonly baseCards: ReadonlyMap<string, CoreCardRecord> | null;
  private readonly allowedNuids: ReadonlySet<string> | null;
  private readonly filterFn: ((card: CoreCardRecord) => CoreCardRecord | null) | null;
  private readonly localNuids = new Set<string>();
  private cleared = false;

  public constructor(options: {
    forkOverlay: VaultDeltaOverlay;
    baseCards?: ReadonlyMap<string, CoreCardRecord> | null;
    allowedNuids?: ReadonlySet<string> | null;
    filterFn?: ((card: CoreCardRecord) => CoreCardRecord | null) | null;
  }) {
    super();
    this.forkOverlay = options.forkOverlay;
    this.baseCards = options.baseCards ?? null;
    this.allowedNuids = options.allowedNuids ?? null;
    this.filterFn = options.filterFn ?? null;
  }

  private readRaw(nuid: string): CoreCardRecord | undefined {
    if (this.cleared && !this.localNuids.has(nuid)) return undefined;
    if (this.forkOverlay.isDeleted(nuid)) return undefined;
    const localEdit = this.forkOverlay.getLocalEdit(nuid);
    if (localEdit) return localEdit;
    if (this.allowedNuids && !this.allowedNuids.has(nuid) && !this.localNuids.has(nuid)) {
      return undefined;
    }
    const fromOverlay = this.forkOverlay.getCard(nuid);
    if (fromOverlay) return fromOverlay;
    return this.baseCards?.get(nuid);
  }

  public override get(nuid: string): CoreCardRecord | undefined {
    const raw = this.readRaw(nuid);
    if (!raw) return undefined;
    if (!this.filterFn) return raw;
    if (this.forkOverlay.hasLocalEdit(nuid)) return raw;
    return this.filterFn(raw) ?? undefined;
  }

  public override has(nuid: string): boolean {
    if (this.cleared && !this.localNuids.has(nuid)) return false;
    if (this.forkOverlay.isDeleted(nuid)) return false;
    if (this.forkOverlay.hasLocalEdit(nuid)) return true;
    if (this.allowedNuids && !this.allowedNuids.has(nuid) && !this.localNuids.has(nuid)) {
      return false;
    }
    if (this.filterFn) {
      return this.get(nuid) !== undefined;
    }
    return this.forkOverlay.hasCard(nuid) || Boolean(this.baseCards?.has(nuid));
  }

  public override set(nuid: string, value: CoreCardRecord): this {
    this.localNuids.add(nuid);
    this.forkOverlay.putCard(value);
    return this;
  }

  public override delete(nuid: string): boolean {
    const existed = this.has(nuid);
    this.localNuids.delete(nuid);
    if (!this.cleared) {
      this.forkOverlay.deleteCard(nuid);
    }
    return existed;
  }

  public override clear(): void {
    this.cleared = true;
    this.localNuids.clear();
  }

  private collectVisibleEntries(): Array<[string, CoreCardRecord]> {
    const candidateKeys = new Set<string>();
    if (!this.cleared) {
      for (const nuid of this.forkOverlay.listVisibleNuids()) {
        if (!this.allowedNuids || this.allowedNuids.has(nuid)) {
          candidateKeys.add(nuid);
        }
      }
      if (this.baseCards) {
        for (const nuid of this.baseCards.keys()) {
          if (!this.allowedNuids || this.allowedNuids.has(nuid)) {
            candidateKeys.add(nuid);
          }
        }
      }
    }
    for (const nuid of this.localNuids) candidateKeys.add(nuid);

    const out: Array<[string, CoreCardRecord]> = [];
    for (const nuid of candidateKeys) {
      const card = this.get(nuid);
      if (card) out.push([nuid, card]);
    }
    return out;
  }

  public override get size(): number {
    if (!this.filterFn) {
      if (this.cleared) return this.localNuids.size;
      const keys = new Set<string>();
      for (const nuid of this.forkOverlay.listVisibleNuids()) {
        if (!this.allowedNuids || this.allowedNuids.has(nuid)) keys.add(nuid);
      }
      if (this.baseCards) {
        for (const nuid of this.baseCards.keys()) {
          if (!this.allowedNuids || this.allowedNuids.has(nuid)) keys.add(nuid);
        }
      }
      for (const nuid of this.localNuids) keys.add(nuid);
      for (const nuid of Array.from(keys)) {
        if (this.forkOverlay.isDeleted(nuid) && !this.localNuids.has(nuid)) keys.delete(nuid);
      }
      return keys.size;
    }
    return this.collectVisibleEntries().length;
  }

  public override *keys(): MapIterator<string> {
    for (const [k] of this.collectVisibleEntries()) yield k;
  }

  public override *values(): MapIterator<CoreCardRecord> {
    for (const [, v] of this.collectVisibleEntries()) yield v;
  }

  public override *entries(): MapIterator<[string, CoreCardRecord]> {
    for (const entry of this.collectVisibleEntries()) yield entry;
  }

  public override [Symbol.iterator](): MapIterator<[string, CoreCardRecord]> {
    return this.entries();
  }

  public override forEach(
    callbackfn: (value: CoreCardRecord, key: string, map: Map<string, CoreCardRecord>) => void,
    thisArg?: unknown,
  ): void {
    for (const [k, v] of this.collectVisibleEntries()) {
      callbackfn.call(thisArg, v, k, this);
    }
  }
}

export interface ForkSpeculativeBranchOptions {
  worldId?: string;
  scopeRootNuid?: string;
  scopeAxes?: readonly ContainmentAxis[];
  maxForkCards?: number;
  scopedCardNuids?: readonly string[];
  queryText?: string;
  seedNuids?: readonly string[];
  observer?: string;
  role?: ObserverRole;
  rspProfile?: Pick<
    MetacognitiveModulationProfile,
    'equilibriumStressMilli' | 'mctsExplorationMilli' | 'shouldSuppressLowPriorityTbd'
  >;
  overlay?: Readonly<Record<string, number>>;
  cartridgeConsole?: CartridgeConsole;
  romReader?: SealShardedRomReader;
  deltaOverlay?: VaultDeltaOverlay;
  romDir?: string;
  cartridgeId?: string;
  forkId?: string;
}

const STRUCTURAL_SCOPE_AXES = new Set<ContainmentAxis>([
  'spatial',
  'compositional',
  'taxonomic',
  'scope',
]);

/**
 * Existing forkSpeculativeBranch structural walk: scope root, parentPlace
 * descendants, and STRUCTURAL_SCOPE_AXES neighbors. Shared by fork cloning
 * and scoped canon fingerprints so Valkyries hash the same working set.
 */
export function collectForkScopeNuids(
  eligibleCards: ReadonlyMap<string, CoreCardRecord>,
  eligibleLinks: readonly CoreWorldState['links'][number][],
  scopeRootNuid: string,
  scopeAxes?: readonly ContainmentAxis[],
): Set<string> {
  const subtree = new Set<string>();
  if (!eligibleCards.has(scopeRootNuid)) return subtree;
  const scopeAxisSet =
    scopeAxes && scopeAxes.length > 0 ? new Set<ContainmentAxis>(scopeAxes) : STRUCTURAL_SCOPE_AXES;
  const getCardParent = (card: CoreCardRecord | undefined): string => {
    if (!card) return '';
    if (card.parentPlaceNuid) return card.parentPlaceNuid;
    const raw = card.fields?.parent_container_id;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : '';
  };
  const childrenByParent = new Map<string, string[]>();
  for (const card of eligibleCards.values()) {
    const parentId = getCardParent(card);
    if (!parentId) continue;
    let list = childrenByParent.get(parentId);
    if (!list) {
      list = [];
      childrenByParent.set(parentId, list);
    }
    list.push(card.nuid);
  }
  const outLinks = new Map<string, CoreWorldState['links']>();
  const inLinks = new Map<string, CoreWorldState['links']>();
  for (const link of eligibleLinks) {
    let ol = outLinks.get(link.sourceNuid);
    if (!ol) {
      ol = [];
      outLinks.set(link.sourceNuid, ol);
    }
    ol.push(link);
    let il = inLinks.get(link.targetNuid);
    if (!il) {
      il = [];
      inLinks.set(link.targetNuid, il);
    }
    il.push(link);
  }

  subtree.add(scopeRootNuid);
  const queue: string[] = [scopeRootNuid];
  let qHead = 0;
  while (qHead < queue.length) {
    const cur = queue[qHead];
    qHead += 1;
    const curCard = eligibleCards.get(cur);
    for (const childId of childrenByParent.get(cur) ?? []) {
      if (!subtree.has(childId) && eligibleCards.has(childId)) {
        subtree.add(childId);
        queue.push(childId);
      }
    }
    for (const link of outLinks.get(cur) ?? []) {
      const axis: ContainmentAxis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
      if (!scopeAxisSet.has(axis)) continue;
      if (link.direction === 'reverse') continue;
      if (getCardParent(curCard) === link.targetNuid) continue;
      const neighborCard = eligibleCards.get(link.targetNuid);
      if (!neighborCard || subtree.has(link.targetNuid)) continue;
      const neighborParent = getCardParent(neighborCard);
      // Structural Envelope isolation: never pull cards owned by an external sibling container.
      if (
        neighborParent &&
        neighborParent !== cur &&
        neighborParent !== scopeRootNuid &&
        !subtree.has(neighborParent)
      ) {
        continue;
      }
      subtree.add(link.targetNuid);
      queue.push(link.targetNuid);
    }
    for (const link of inLinks.get(cur) ?? []) {
      const axis: ContainmentAxis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
      if (!scopeAxisSet.has(axis)) continue;
      if (getCardParent(curCard) === link.sourceNuid) continue;
      const allowIncoming =
        STRUCTURAL_SCOPE_AXES.has(axis) ||
        link.direction === 'reverse' ||
        link.direction === 'bidirectional';
      if (!allowIncoming) continue;
      const neighborCard = eligibleCards.get(link.sourceNuid);
      if (!neighborCard || subtree.has(link.sourceNuid)) continue;
      const neighborParent = getCardParent(neighborCard);
      if (
        neighborParent &&
        neighborParent !== cur &&
        neighborParent !== scopeRootNuid &&
        !subtree.has(neighborParent)
      ) {
        continue;
      }
      subtree.add(link.sourceNuid);
      queue.push(link.sourceNuid);
    }
  }
  return subtree;
}

function fingerprintEngineCanon(
  engine: LoreEngineInstance,
  worldId: string,
  scopeRootNuid?: string,
): string {
  if (!scopeRootNuid) return engine.queries.canonicalHash({ worldId });
  const world = engine.store.getWorld(worldId);
  const eligibleCards = new Map<string, CoreCardRecord>();
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    eligibleCards.set(card.nuid, card);
  }
  if (!eligibleCards.has(scopeRootNuid)) return engine.queries.canonicalHash({ worldId });
  const scopeNuids = collectForkScopeNuids(eligibleCards, world.links, scopeRootNuid);
  return engine.queries.canonicalHash({ worldId, scopeNuids: Array.from(scopeNuids) });
}

function inferSwarmObserverRole(observer: string): ObserverRole {
  const low = String(observer ?? '').trim().toLowerCase();
  if (low === 'creator' || low.startsWith('creator:')) return 'creator';
  if (low.startsWith('writing-assistant:')) return 'writing-assistant';
  if (low.startsWith('vault-assistant:') || low.startsWith('world-assistant:')) return 'vault-assistant';
  return 'external';
}

export function forkSpeculativeBranch(
  mainEngine: LoreEngineInstance,
  options: ForkSpeculativeBranchOptions = {},
): LoreEngineInstance {
  const worldId = options.worldId ?? 'default';
  const maxForkCards = Math.max(1, options.maxForkCards ?? 500);
  const sourceWorld = mainEngine.store.getWorld(worldId);

  const hasObserverConstraint = options.observer !== undefined || options.role !== undefined;
  const obsCtx = hasObserverConstraint
    ? {
        observer: options.observer ?? 'external:swarm',
        role: options.role ?? 'external',
      }
    : null;
  const isPrivileged = !obsCtx || isAuthorUnfilteredRole(obsCtx);
  const effectiveRole: ObserverRole =
    options.role ?? (options.observer ? inferSwarmObserverRole(options.observer) : 'creator');

  const attached = getAttachedCartridgeConsole(mainEngine);
  const hasRomBacking = Boolean(
    options.deltaOverlay ||
      options.cartridgeConsole ||
      options.romReader ||
      options.romDir ||
      attached,
  );

  if (hasRomBacking) {
    forkSeqCounter += 1;
    const forkId = options.forkId ?? `valk-fork-${forkSeqCounter}`;
    let ownedReader: SealShardedRomReader | null = null;
    let romReader: SealShardedRomReader | null = null;
    let forkOverlay: VaultDeltaOverlay;

    if (options.deltaOverlay) {
      const parentReader = options.deltaOverlay.romReader;
      if (parentReader) {
        const allowedSet = new Set(allowedShardsForRole(effectiveRole));
        const isSubset = parentReader.getOpenedShards().every((s) => allowedSet.has(s));
        if (!isSubset) {
          ownedReader = new SealShardedRomReader(parentReader.romDir, effectiveRole);
          romReader = ownedReader;
          forkOverlay = new VaultDeltaOverlay({
            id: forkId,
            parent: options.deltaOverlay,
            romReader: ownedReader,
          });
        } else {
          romReader = parentReader;
          forkOverlay = options.deltaOverlay.fork(forkId);
        }
      } else {
        forkOverlay = options.deltaOverlay.fork(forkId);
      }
    } else if (options.cartridgeConsole || attached) {
      const targetConsole = options.cartridgeConsole ?? attached!.console;
      const targetCartridgeId = options.cartridgeId ?? attached?.cartridgeId;
      const opened = targetConsole.openRoleScopedValkyrieFork(forkId, effectiveRole, targetCartridgeId);
      forkOverlay = opened.overlay;
      ownedReader = opened.ownedReader;
      romReader = forkOverlay.romReader;
    } else if (options.romReader) {
      const allowedSet = new Set(allowedShardsForRole(effectiveRole));
      const isSubset = options.romReader.getOpenedShards().every((s) => allowedSet.has(s));
      if (!isSubset) {
        ownedReader = new SealShardedRomReader(options.romReader.romDir, effectiveRole);
        romReader = ownedReader;
      } else {
        romReader = options.romReader;
      }
      forkOverlay = new VaultDeltaOverlay({ id: forkId, romReader });
    } else {
      ownedReader = new SealShardedRomReader(options.romDir!, effectiveRole);
      romReader = ownedReader;
      forkOverlay = new VaultDeltaOverlay({ id: forkId, romReader: ownedReader });
    }

    const epIdx = !isPrivileged ? buildEpistemicWorldIndex(sourceWorld) : undefined;
    const filterFn =
      !isPrivileged && obsCtx
        ? (card: CoreCardRecord): CoreCardRecord | null =>
            filterCardForObserver(sourceWorld, card, obsCtx, epIdx)
        : null;

    // Zero-copy base map: store ONLY non-ROM cards (never deep-copy ROM shards or sealed base cards)
    const baseCards = new Map<string, CoreCardRecord>();
    for (const card of sourceWorld.cards.values()) {
      if (!card || card.deleted) continue;
      if (romReader && romReader.hasNuid(card.nuid)) continue;
      if (filterFn) {
        const vis = filterFn(card);
        if (vis) baseCards.set(vis.nuid, vis);
      } else {
        baseCards.set(card.nuid, card);
      }
    }

    let allowedNuids: ReadonlySet<string> | null = null;
    if (options.scopeRootNuid) {
      const scopeAxisSet =
        options.scopeAxes && options.scopeAxes.length > 0
          ? new Set<ContainmentAxis>(options.scopeAxes)
          : STRUCTURAL_SCOPE_AXES;
      const scopeEligible = new Set<string>();
      for (const nuid of forkOverlay.listVisibleNuids()) scopeEligible.add(nuid);
      for (const nuid of baseCards.keys()) scopeEligible.add(nuid);

      if (scopeEligible.has(options.scopeRootNuid)) {
        const subtree = new Set<string>([options.scopeRootNuid]);
        const queue: string[] = [options.scopeRootNuid];
        const outLinks = new Map<string, CoreWorldState['links']>();
        const inLinks = new Map<string, CoreWorldState['links']>();
        for (const link of sourceWorld.links) {
          if (!isPrivileged && link.isSecret) continue;
          let ol = outLinks.get(link.sourceNuid);
          if (!ol) {
            ol = [];
            outLinks.set(link.sourceNuid, ol);
          }
          ol.push(link);
          let il = inLinks.get(link.targetNuid);
          if (!il) {
            il = [];
            inLinks.set(link.targetNuid, il);
          }
          il.push(link);
        }
        let qHead = 0;
        while (qHead < queue.length && subtree.size < maxForkCards) {
          const cur = queue[qHead];
          qHead += 1;
          for (const link of outLinks.get(cur) ?? []) {
            const axis: ContainmentAxis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
            if (!scopeAxisSet.has(axis) || link.direction === 'reverse') continue;
            if (scopeEligible.has(link.targetNuid) && !subtree.has(link.targetNuid)) {
              subtree.add(link.targetNuid);
              queue.push(link.targetNuid);
            }
          }
          for (const link of inLinks.get(cur) ?? []) {
            const axis: ContainmentAxis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
            if (!scopeAxisSet.has(axis)) continue;
            const allowIncoming =
              STRUCTURAL_SCOPE_AXES.has(axis) ||
              link.direction === 'reverse' ||
              link.direction === 'bidirectional';
            if (!allowIncoming) continue;
            if (scopeEligible.has(link.sourceNuid) && !subtree.has(link.sourceNuid)) {
              subtree.add(link.sourceNuid);
              queue.push(link.sourceNuid);
            }
          }
        }
        allowedNuids = subtree;
      }
    }

    const overlayCards = new DeltaOverlayCardMap({
      forkOverlay,
      baseCards,
      allowedNuids,
      filterFn,
    });

    const visibleForEdges = (nuid: string): boolean => {
      if (allowedNuids && !allowedNuids.has(nuid)) return false;
      if (isPrivileged) return overlayCards.has(nuid);
      return overlayCards.has(nuid);
    };

    const overlayLinks = (
      isPrivileged ? sourceWorld.links : sourceWorld.links.filter((l) => !l.isSecret)
    )
      .filter((l) => visibleForEdges(l.sourceNuid) && visibleForEdges(l.targetNuid))
      .map((l) => ({ ...l }));
    const overlayEvents = sourceWorld.epistemicEvents
      .filter((e) => visibleForEdges(e.subjectNuid))
      .map((e) => clonePlainValue(e));
    const overlayMemories = sourceWorld.memories
      .filter(
        (m) =>
          visibleForEdges(m.ownerNuid) ||
          (m.subjectNuid !== undefined && visibleForEdges(m.subjectNuid)),
      )
      .map((m) => ({ ...m, sourceFacts: [...m.sourceFacts] }));

    const branchStore = createInMemoryStore({
      [worldId]: {
        settings: {
          ...sourceWorld.settings,
          markSet: [...sourceWorld.settings.markSet],
          retiredNuids: [...sourceWorld.settings.retiredNuids],
        },
        tick: sourceWorld.tick,
        cards: [],
        links: overlayLinks,
        epistemicEvents: overlayEvents,
        memories: overlayMemories,
      },
    });
    const branchWorld = branchStore.getWorld(worldId);
    branchWorld.cards = overlayCards;
    for (const [k, v] of sourceWorld.intents.entries()) {
      branchWorld.intents.set(k, clonePlainValue(v));
    }
    for (const [k, v] of sourceWorld.personas.entries()) {
      branchWorld.personas.set(k, clonePlainValue(v));
    }
    for (const [k, v] of sourceWorld.nuidAliases.entries()) {
      branchWorld.nuidAliases.set(k, { ...v });
    }
    if (sourceWorld.actions && branchWorld.actions) {
      for (const [k, v] of sourceWorld.actions.entries()) {
        branchWorld.actions.set(k, clonePlainValue(v));
      }
    }
    for (const [k, v] of sourceWorld.runtimeTrackers.entries()) {
      branchWorld.runtimeTrackers.set(k, structuredClone(v));
    }
    for (const [k, v] of sourceWorld.scheduledEvents.entries()) {
      branchWorld.scheduledEvents.set(k, { ...v });
    }
    branchWorld.runtimeState = structuredClone(sourceWorld.runtimeState);

    const branchEngine = createEngine({ store: branchStore });
    let closed = false;
    FORK_OVERLAY_HANDLES.set(branchEngine, {
      overlay: forkOverlay,
      romReader,
      mode: 'delta-overlay',
      openedShards: romReader ? romReader.getOpenedShards() : [],
      close: () => {
        if (closed) return;
        closed = true;
        if (ownedReader) ownedReader.close();
      },
    });
    return branchEngine;
  }

  const epIdx = !isPrivileged ? buildEpistemicWorldIndex(sourceWorld) : undefined;

  // Enforce Heimdall clearance filtering BEFORE scoping/selection/cloning so sealed Box cards are never copied.
  const hasPreScoped = !options.scopeRootNuid && Array.isArray(options.scopedCardNuids) && options.scopedCardNuids.length > 0;
  const eligibleCards = new Map<string, CoreCardRecord>();
  if (hasPreScoped) {
    for (const nuid of options.scopedCardNuids!) {
      const card = sourceWorld.cards.get(nuid);
      if (!card || card.deleted) continue;
      if (isPrivileged || !obsCtx) {
        eligibleCards.set(card.nuid, card);
      } else {
        const vis = filterCardForObserver(sourceWorld, card, obsCtx, epIdx);
        if (vis) eligibleCards.set(vis.nuid, vis);
      }
    }
  } else {
    const seedSet = options.seedNuids && options.seedNuids.length > 0 ? new Set(options.seedNuids) : null;
    for (const card of sourceWorld.cards.values()) {
      if (!card || card.deleted) continue;
      if (
        isDerivedCartridgeLidCard(card) &&
        card.nuid !== options.scopeRootNuid &&
        card.parentPlaceNuid !== options.scopeRootNuid &&
        !(seedSet && seedSet.has(card.nuid))
      ) {
        continue;
      }
      if (isPrivileged || !obsCtx) {
        eligibleCards.set(card.nuid, card);
      } else {
        const vis = filterCardForObserver(sourceWorld, card, obsCtx, epIdx);
        if (vis) eligibleCards.set(vis.nuid, vis);
      }
    }
  }
  const eligibleLinks = hasPreScoped
    ? sourceWorld.links.filter(
        (l) => (isPrivileged || !l.isSecret) && eligibleCards.has(l.sourceNuid) && eligibleCards.has(l.targetNuid),
      )
    : isPrivileged
      ? sourceWorld.links
      : sourceWorld.links.filter(
          (l) => !l.isSecret && eligibleCards.has(l.sourceNuid) && eligibleCards.has(l.targetNuid),
        );

  let cards: CoreCardRecord[];
  let links: CoreWorldState['links'];
  let epistemicEvents: CoreWorldState['epistemicEvents'];
  let memories: CoreWorldState['memories'];

  if (options.scopeRootNuid && eligibleCards.has(options.scopeRootNuid)) {
    const subtree = collectForkScopeNuids(
      eligibleCards,
      eligibleLinks,
      options.scopeRootNuid,
      options.scopeAxes,
    );
    const subtreeCards: CoreCardRecord[] = [];
    for (const card of eligibleCards.values()) {
      if (subtree.has(card.nuid)) subtreeCards.push(card);
    }
    const selectedSubtree =
      subtreeCards.length > maxForkCards
        ? selectTopKDeskNodes(subtreeCards, eligibleLinks, {
            topK: maxForkCards,
            queryText: options.queryText,
            seedNuids: options.seedNuids ? [options.scopeRootNuid, ...options.seedNuids] : [options.scopeRootNuid],
            observer: options.observer,
            role: options.role,
            rspProfile: options.rspProfile,
            overlay: options.overlay,
          }).map((s) => s.card)
        : subtreeCards;
    const includedSubtree = new Set(selectedSubtree.map((c) => c.nuid));
    cards = selectedSubtree.map(cloneCardCopyOnWrite);
    links = eligibleLinks
      .filter((l) => includedSubtree.has(l.sourceNuid) && includedSubtree.has(l.targetNuid))
      .map((l) => ({ ...l }));
    epistemicEvents = sourceWorld.epistemicEvents
      .filter((e) => includedSubtree.has(e.subjectNuid))
      .map((e) => clonePlainValue(e));
    memories = sourceWorld.memories
      .filter((m) => includedSubtree.has(m.ownerNuid) || (m.subjectNuid !== undefined && includedSubtree.has(m.subjectNuid)))
      .map((m) => ({ ...m, sourceFacts: [...m.sourceFacts] }));
  } else {
    const eligibleArray = Array.from(eligibleCards.values());
    const deskScored = selectTopKDeskNodes(eligibleArray, eligibleLinks, {
      topK: maxForkCards,
      queryText: options.queryText,
      seedNuids: options.seedNuids,
      observer: options.observer,
      role: options.role,
      rspProfile: options.rspProfile,
      overlay: options.overlay,
    });
    let pickedCards = deskScored.map((s) => s.card);
    if (options.seedNuids && options.seedNuids.length > 0 && eligibleArray.length > maxForkCards) {
      const csr = buildCsrFromWorld(sourceWorld);
      const fieldSet = createInfluenceFieldSet(csr.nodeCount);
      const sal = computeSalienceAttention(csr, fieldSet, {
        seedNodeIds: options.seedNuids,
        topK: maxForkCards,
      });
      if (sal.topNodes.length > 0) {
        const pickedSet = new Set(pickedCards.map((c) => c.nuid));
        const salCards: CoreCardRecord[] = [];
        for (const tn of sal.topNodes) {
          const c = eligibleCards.get(tn.nodeId);
          if (c && !c.deleted) salCards.push(c);
        }
        for (const c of pickedCards) {
          if (salCards.length >= maxForkCards) break;
          if (!salCards.some((s) => s.nuid === c.nuid) && pickedSet.has(c.nuid)) salCards.push(c);
        }
        if (salCards.length > 0) pickedCards = salCards.slice(0, maxForkCards);
      }
    }
    const includedNuids = new Set(pickedCards.map((c) => c.nuid));
    cards = pickedCards.map(cloneCardCopyOnWrite);
    links = eligibleLinks
      .filter((l) => includedNuids.has(l.sourceNuid) && includedNuids.has(l.targetNuid))
      .map((l) => ({ ...l }));
    epistemicEvents = sourceWorld.epistemicEvents
      .filter((e) => includedNuids.has(e.subjectNuid))
      .map((e) => clonePlainValue(e));
    memories = sourceWorld.memories
      .filter((m) => includedNuids.has(m.ownerNuid))
      .map((m) => ({ ...m, sourceFacts: [...m.sourceFacts] }));
  }

  const branchStore = createInMemoryStore({
    [worldId]: {
      settings: {
        ...sourceWorld.settings,
        markSet: [...sourceWorld.settings.markSet],
        retiredNuids: [...sourceWorld.settings.retiredNuids],
      },
      tick: sourceWorld.tick,
      cards,
      links,
      epistemicEvents,
      memories,
    },
  });

  const branchWorld = branchStore.getWorld(worldId);
  for (const [k, v] of sourceWorld.intents.entries()) {
    branchWorld.intents.set(k, clonePlainValue(v));
  }
  for (const [k, v] of sourceWorld.personas.entries()) {
    branchWorld.personas.set(k, clonePlainValue(v));
  }
  for (const [k, v] of sourceWorld.nuidAliases.entries()) {
    branchWorld.nuidAliases.set(k, { ...v });
  }
  if (sourceWorld.actions && branchWorld.actions) {
    for (const [k, v] of sourceWorld.actions.entries()) {
      branchWorld.actions.set(k, clonePlainValue(v));
    }
  }
  for (const [k, v] of sourceWorld.runtimeTrackers.entries()) {
    branchWorld.runtimeTrackers.set(k, structuredClone(v));
  }
  for (const [k, v] of sourceWorld.scheduledEvents.entries()) {
    branchWorld.scheduledEvents.set(k, { ...v });
  }
  branchWorld.runtimeState = structuredClone(sourceWorld.runtimeState);

  return createEngine({ store: branchStore });
}

export function validateSwarmBoundaryInvariants(
  world: CoreWorldState,
  options?: {
    actor?: string;
    changedNuids?: readonly string[];
    mainWorld?: CoreWorldState;
    loreScriptDraft?: string;
    weightChangeEvents?: readonly WeightChangeEvent[];
    proposalEvents?: readonly ProposalEvent[];
  },
): { ok: boolean; violations: string[] } {
  const symbols = new CognitiveSymbolTable();
  const arena = new FactArena({ symbols, initialCapacity: Math.max(128, world.cards.size * 2) });
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();
  const violations: string[] = [];

  const refToNuid = new Map<string, string>();
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    refToNuid.set(card.nuid.toLowerCase(), card.nuid);
    refToNuid.set(String(card.id).toLowerCase(), card.nuid);
    refToNuid.set(card.title.trim().toLowerCase(), card.nuid);
  }

  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    compileCardLoreScriptToNode(card, { arena, topology, boundaries, refToNuid });
  }
  ingestCoreLinksIntoTopology(world.links, topology);

  for (const diag of topology.getDiagnostics()) {
    violations.push(`Topology invariant (${diag.code}): ${diag.message}`);
  }
  for (const cycle of topology.detectCausalCycles()) {
    violations.push(`Causal cycle detected: ${cycle.join(' -> ')}`);
  }

  const isAuthor = !options?.actor || options.actor.startsWith('creator:');
  if (!isAuthor && options?.changedNuids && options.mainWorld) {
    for (const nuid of options.changedNuids) {
      const prev = options.mainWorld.cards.get(nuid);
      const curr = world.cards.get(nuid);
      const prevState = prev?.boundary?.state;
      const currState = curr?.boundary?.state;
      if (
        prevState === 'isolated' ||
        currState === 'isolated' ||
        prevState === 'sealed' ||
        currState === 'sealed'
      ) {
        const breachedState =
          prevState === 'isolated' || currState === 'isolated' ? 'isolated' : 'sealed';
        violations.push(`Boundary breach: attempted mutation of ${breachedState} node "${nuid}"`);
      }
    }
  }

  if (options?.loreScriptDraft) {
    const tamper = detectPromiseBookTampering(options.loreScriptDraft);
    if (tamper.tampered) {
      violations.push(...tamper.reasons);
    }
  }
  for (const evt of options?.weightChangeEvents ?? []) {
    const check = validateWeightChangeEvent(evt);
    if (!check.ok) violations.push(...check.reasons);
  }
  for (const prop of options?.proposalEvents ?? []) {
    const check = validateProposalEvent(prop);
    if (!check.ok) violations.push(...check.reasons);
  }

  return { ok: violations.length === 0, violations };
}

export function deploySubAgent(
  mainEngine: LoreEngineInstance,
  options: {
    worldId?: string;
    focalNuid: string;
    strategy: SubAgentStrategy;
    seed?: number;
    scopeRootNuid?: string;
    observer?: string;
    role?: ObserverRole;
  },
): SubAgentBranchResult {
  const worldId = options.worldId ?? 'default';
  const seed = options.seed ?? 42;
  const strategy = options.strategy;
  const scopeRootNuid = options.scopeRootNuid ?? strategy.scopeRootNuid;
  const effectiveObserver = options.observer ?? strategy.observer ?? strategy.actor;
  const effectiveRole: ObserverRole =
    options.role ?? strategy.role ?? inferSwarmObserverRole(effectiveObserver);
  const mainWorld = mainEngine.store.getWorld(worldId);
  const branchEngine = forkSpeculativeBranch(mainEngine, {
    worldId,
    scopeRootNuid,
    observer: effectiveObserver,
    role: effectiveRole,
    ...(options.focalNuid ? { seedNuids: [options.focalNuid] } : {}),
  });
  const branchWorld = branchEngine.store.getWorld(worldId);

  // Force Discovery mode inside the isolated sandbox branch so diffs materialize directly on the branch
  branchEngine.commands.world.settings.update({
    actor: 'creator:odin',
    worldId,
    settings: { authoringMode: 'discovery' },
  });

  const focalCard = branchEngine.queries.card.get({
    worldId,
    nuid: options.focalNuid,
    observer: effectiveObserver,
    role: effectiveRole,
  });
  const derived = focalCard
    ? deriveEntityComponentsOnRead(focalCard, {
        shadowEnabled: branchWorld.settings.shadowEnabled,
        excludeShadow: !branchWorld.settings.shadowEnabled,
      })
    : { componentIds: [] as string[] };

  const componentSet = new Set<string>([
    ...derived.componentIds,
    'core.Identity',
    'core.Place',
    'core.Knowledge',
    'core.Relationships',
    'core.Secrets',
    'core.Drives',
  ]);

  let selectedDriveId: string | null = null;
  let selectedGoalId: string | null = null;
  let planSteps: string[] = [];
  let planCost = 0;
  let skippedDiagnostics: Array<{ targetId: string; reason: string; detail: string }> = [];

  if (strategy.customDrives && strategy.goals && strategy.customActions) {
    const sel = selectDrive(strategy.customDrives, strategy.facts, seed);
    selectedDriveId = sel.selected?.driveId ?? null;
    selectedGoalId = sel.selected?.goalId ?? null;
    const goal = strategy.goals.find((g) => g.id === selectedGoalId);
    const pr = planGoal({
      entityId: options.focalNuid,
      cycle: { contractVersion: 1, id: `spec-${strategy.branchId}`, index: Math.max(1, branchWorld.tick), seed, elapsedMs: 0 },
      facts: strategy.facts,
      goal,
      actions: strategy.customActions,
    });
    if (pr.ok) {
      planSteps = pr.plan.steps.map((s) => s.actionId);
      planCost = pr.plan.totalCost;
    } else if ('failure' in pr) {
      skippedDiagnostics.push({
        targetId: pr.failure.goalId,
        reason: pr.failure.reason,
        detail: `Explored ${pr.failure.exploredStates} states`,
      });
    }
  } else {
    const coreDrives = createCoreDrives(strategy.driveWeights);
    const mergedFacts = { ...(focalCard?.fields ?? {}), ...strategy.facts } as Record<string, FactValue>;
    const report = planCoreNarrativeFromDrives({
      entityId: options.focalNuid,
      drives: coreDrives,
      componentsPresent: componentSet,
      facts: mergedFacts,
      cycle: { contractVersion: 1, id: `spec-${strategy.branchId}`, index: Math.max(1, branchWorld.tick), seed, elapsedMs: 0 },
      actions: CORE_ACTION_PACK,
    });
    selectedDriveId = report.driveSelection.selected?.driveId ?? null;
    selectedGoalId = report.selectedGoal?.id ?? null;
    skippedDiagnostics = report.skipped.map((s) => ({
      targetId: s.targetId,
      reason: s.reason,
      detail: s.detail,
    }));
    if (report.planResult && report.planResult.ok) {
      planSteps = report.planResult.plan.steps.map((s) => s.actionId);
      planCost = report.planResult.plan.totalCost;
    }
  }

  // Execute candidate mutations inside this isolated branch under a deterministic batchId
  const batchId = `spec-batch-${strategy.branchId}`;
  const reasons: string[] = [];
  let constraintFailed = false;
  let forbiddenViolation = false;
  let clampedViolation = false;
  const forbiddenSet = new Set((strategy.constraints?.forbiddenFields ?? []).map((f) => f.toLowerCase()));
  const allowedScopeNuids = scopeRootNuid ? new Set(branchWorld.cards.keys()) : null;

  for (const write of strategy.candidateWrites) {
    // Heimdall Scope Fence: locked sub-agents cannot mutate or spawn nodes outside their assigned subtree
    if (allowedScopeNuids) {
      const targetInScope = allowedScopeNuids.has(write.targetNuid);
      const parentInScope = Boolean(write.parentPlaceNuid && allowedScopeNuids.has(write.parentPlaceNuid));
      if (!targetInScope && !parentInScope) {
        forbiddenViolation = true;
        constraintFailed = true;
        reasons.push(`Heimdall scope breach: target "${write.targetNuid}" is outside assigned scope "${scopeRootNuid}"`);
        continue;
      }
      if (!targetInScope && parentInScope) {
        allowedScopeNuids.add(write.targetNuid);
      }
    }
    if (write.fields) {
      const safeFields: Record<string, unknown> = {};
      let hadAllowedField = false;
      for (const [fk, fv] of Object.entries(write.fields)) {
        if (forbiddenSet.has(fk.toLowerCase())) {
          forbiddenViolation = true;
          constraintFailed = true;
          reasons.push(`Constraint breach: touched forbidden field "${fk}"`);
          continue;
        }
        safeFields[fk] = fv;
        hadAllowedField = true;
      }
      if (!hadAllowedField) {
        continue;
      }
      const existing = branchEngine.queries.card.get({
        worldId,
        nuid: write.targetNuid,
        observer: 'creator:odin',
        role: 'creator',
      });
      if (existing) {
        branchEngine.commands.card.updateFields({
          worldId,
          actor: strategy.actor,
          nuid: existing.nuid,
          fields: safeFields,
          batchId,
          mode: 'discovery',
        });
        if (write.boundary) {
          branchEngine.commands.card.update({
            worldId,
            actor: strategy.actor,
            nuid: existing.nuid,
            patch: { boundary: { ...write.boundary } },
            replaceFields: false,
            batchId,
            mode: 'discovery',
          });
        }
      } else {
        branchEngine.commands.card.create({
          worldId,
          actor: strategy.actor,
          card: {
            nuid: write.targetNuid,
            title: write.title ?? write.targetNuid,
            sig: write.sig ?? 'LOR',
            ...(write.content !== undefined ? { content: write.content } : {}),
            ...(write.parentPlaceNuid !== undefined ? { parentPlaceNuid: write.parentPlaceNuid } : {}),
            ...(write.boundary ? { boundary: { ...write.boundary } } : {}),
            fields: safeFields,
          },
          batchId,
          mode: 'discovery',
        });
      }
    }
    for (const tr of write.trackerUpdates ?? []) {
      const res = branchEngine.commands.runtime.setTracker({
        worldId,
        actor: strategy.actor,
        nuid: write.targetNuid,
        label: tr.label,
        value: tr.value,
        min: tr.min,
        max: tr.max,
      });
      if (res.bound !== null) {
        clampedViolation = true;
        reasons.push(`Tracker "${tr.label}" hit ${res.bound} clamp (${res.stored})`);
      }
    }
    for (const cl of write.candidateLinks ?? []) {
      if (branchWorld.cards.has(cl.sourceNuid) && branchWorld.cards.has(cl.targetNuid)) {
        branchEngine.commands.link.create({
          worldId,
          actor: strategy.actor,
          link: {
            id: `lnk:${cl.sourceNuid}:${cl.relation}:${cl.targetNuid}`,
            sourceNuid: cl.sourceNuid,
            targetNuid: cl.targetNuid,
            relationshipType: cl.relation,
            direction: cl.direction ?? 'forward',
          },
          batchId,
          mode: 'discovery',
        });
      }
    }
  }

  const changedNuids = Array.from(new Set(strategy.candidateWrites.map((w) => w.targetNuid)));
  const boundaryCheck = validateSwarmBoundaryInvariants(branchWorld, {
    actor: strategy.actor,
    changedNuids,
    mainWorld,
    loreScriptDraft: strategy.loreScriptDraft,
    weightChangeEvents: strategy.weightChangeEvents,
    proposalEvents: strategy.proposalEvents,
  });
  if (!boundaryCheck.ok) {
    constraintFailed = true;
    forbiddenViolation = true;
    reasons.push(...boundaryCheck.violations);
  }

  const riskScore = strategy.constraints?.riskScore ?? 0;
  const riskCeiling = strategy.constraints?.targetRiskCeiling ?? 100;
  if (riskScore > riskCeiling) {
    constraintFailed = true;
    reasons.push(`Risk ${riskScore} exceeded ceiling ${riskCeiling}`);
  }
  if (strategy.constraints?.requirePlanSuccess !== false && planSteps.length === 0) {
    constraintFailed = true;
    reasons.push('No satisfying GOAP plan path found');
  }

  const goalScore = planSteps.length > 0 && !constraintFailed ? 50 : planSteps.length > 0 ? 25 : 0;
  const safetyScore = forbiddenViolation ? 0 : constraintFailed ? 5 : Math.max(0, 35 - Math.round(riskScore * 0.3));
  const efficiencyScore = Math.max(0, 15 - planCost * 3 - (clampedViolation ? 5 : 0));
  const totalScore = Math.max(0, Math.min(100, goalScore + safetyScore + efficiencyScore));

  let verdict: BranchOutcomeScore['verdict'] = 'viable';
  if (constraintFailed || totalScore < 40) {
    verdict = 'failed';
  } else if (totalScore >= 80 && !clampedViolation) {
    verdict = 'overwhelming_success';
    reasons.push('Optimal GOAP path with clean invariant margins');
  } else {
    reasons.push('Completed within acceptable bounds');
  }

  const changes = branchEngine.queries.changes.list({ worldId, batchId });
  const ctxRes = branchEngine.queries.context.loreContext({
    worldId,
    focalNuid: options.focalNuid,
    observer: strategy.actor,
    role: 'writing-assistant',
    purpose: 'writing',
  });
  const synthesis = synthesizeGroundedResponse({
    seed,
    loreContextText: ctxRes.text,
    actorLabel: strategy.name,
    goalSummary: selectedGoalId ?? 'target state',
    planSteps,
    branchId: strategy.branchId,
    branchScore: totalScore,
  });

  const corticalActivation: CorticalActivationTrace = {
    sensorySaga: 1.0,
    muninnCompressor: ctxRes.allowed ? 0.92 : 0.3,
    huginnGate: ctxRes.allowed ? 1.0 : 0.1,
    rspDrives: selectedDriveId ? 0.95 : 0.4,
    nornGoap: planSteps.length > 0 ? 1.0 : 0.2,
    tracerySynthesis: synthesis.text.length > 0 ? 1.0 : 0.2,
  };

  return {
    branchId: strategy.branchId,
    name: strategy.name,
    actor: strategy.actor,
    focalNuid: options.focalNuid,
    branchCanonHash: branchEngine.queries.canonicalHash({ worldId }),
    branchRuntimeHash: branchEngine.queries.time.runtimeHash({ worldId }),
    selectedDriveId,
    selectedGoalId,
    planSteps,
    planCost,
    skippedDiagnostics,
    changes,
    score: { goalScore, safetyScore, efficiencyScore, totalScore, verdict, reasons },
    synthesisProse: synthesis.text,
    corticalActivation,
    strategy,
    branchEngine,
  };
}

/**
 * Forks K parallel isolated sub-agent futures, scores outcomes, and identifies the winning branch
 * without modifying `mainEngine`.
 */
export function runSpeculativeSwarm(
  mainEngine: LoreEngineInstance,
  options: {
    worldId?: string;
    focalNuid: string;
    strategies: readonly SubAgentStrategy[];
    seed?: number;
    observer?: string;
    role?: ObserverRole;
  },
): SpeculativeSwarmResult {
  const worldId = options.worldId ?? 'default';
  const mainCanonHashBefore = mainEngine.queries.canonicalHash({ worldId });

  const branches = options.strategies.map((strategy) =>
    deploySubAgent(mainEngine, {
      worldId,
      focalNuid: options.focalNuid,
      strategy,
      seed: options.seed,
      ...(options.observer ?? strategy.observer ? { observer: options.observer ?? strategy.observer } : {}),
      ...(options.role ?? strategy.role ? { role: options.role ?? strategy.role } : {}),
    }),
  );

  branches.sort((a, b) => compareRank(a.score.totalScore, b.score.totalScore, a.branchId, b.branchId));

  const winner = branches.find((b) => b.score.verdict !== 'failed') ?? null;
  const runnerUpScore = branches[1]?.score.totalScore ?? 0;
  const marginOverRunnerUp = winner ? winner.score.totalScore - runnerUpScore : 0;

  return {
    worldId,
    focalNuid: options.focalNuid,
    mainCanonHashBefore,
    mainCanonHashAfter: mainEngine.queries.canonicalHash({ worldId }),
    branches,
    winner,
    marginOverRunnerUp,
    recommendAutoCherryPick: Boolean(winner && winner.score.verdict === 'overwhelming_success'),
  };
}

function isCanonBookkeepingField(field: string): boolean {
  return field.startsWith('fork_') || field.startsWith('odin_');
}

export interface CherryPickResult {
  ok: boolean;
  batchId: string;
  appliedChangeCount: number;
  adaptedParameters: boolean;
  promotedFields: Record<string, unknown>;
  canonHashBefore: string;
  canonHashAfter: string;
  rollups?: {
    nodesProcessed: number;
    aggregateRiskMilli: number;
    totalTbdRollup: number;
    updatedNuids: string[];
  };
}

function replayChangesOntoEngine(
  targetEngine: LoreEngineInstance,
  changes: readonly ChangeLogEntry[],
  opts: { worldId: string; actor: string; batchId: string },
): { appliedChangeCount: number; promotedFields: Record<string, unknown> } {
  const { worldId, actor, batchId } = opts;
  let appliedChangeCount = 0;
  const promotedFields: Record<string, unknown> = {};
  const targetWorld = targetEngine.store.getWorld(worldId);

  for (const chg of changes) {
    if (chg.status !== 'active') continue;
    for (const cd of chg.cardDiffs) {
      if (!cd.existedBefore && cd.existedAfter && cd.cardAfter) {
        targetEngine.commands.card.create({
          worldId,
          actor,
          card: cloneCardCopyOnWrite(cd.cardAfter),
          batchId,
          mode: 'discovery',
        });
        appliedChangeCount += 1;
      } else if (cd.existedBefore && cd.existedAfter && cd.cardAfter?.boundary && targetWorld.cards.has(cd.nuid)) {
        targetEngine.commands.card.update({
          worldId,
          actor,
          nuid: cd.nuid,
          patch: { boundary: { ...cd.cardAfter.boundary } },
          replaceFields: false,
          batchId,
          mode: 'discovery',
        });
      }
    }

    const fieldPatchByNuid = new Map<string, Record<string, unknown>>();
    for (const fd of chg.fieldDiffs) {
      if (fd.op !== 'add' && fd.op !== 'update') continue;
      if (isCanonBookkeepingField(fd.field)) continue;
      const bag = fieldPatchByNuid.get(fd.nuid) ?? {};
      bag[fd.field] = fd.after;
      promotedFields[`${fd.nuid}.${fd.field}`] = fd.after;
      fieldPatchByNuid.set(fd.nuid, bag);
    }
    for (const [nuid, fields] of fieldPatchByNuid.entries()) {
      targetEngine.commands.card.updateFields({
        worldId,
        actor,
        nuid,
        fields,
        batchId,
        mode: 'discovery',
      });
      appliedChangeCount += 1;
    }

    for (const ld of chg.linkDiffs ?? []) {
      if (!ld.before && ld.after) {
        targetEngine.commands.link.create({
          worldId,
          actor,
          link: { ...ld.after },
          batchId,
          mode: 'discovery',
        });
        appliedChangeCount += 1;
      }
    }
  }
  return { appliedChangeCount, promotedFields };
}

/**
 * Cherry-picks selected diffs from a winning branch into `mainEngine` as one undoable `batchId`,
 * optionally adapting the winning sub-agent's utility weights onto the core parameter entity.
 */
export function cherryPickBranchToCanon(
  mainEngine: LoreEngineInstance,
  branch: SubAgentBranchResult,
  options: {
    worldId?: string;
    actor?: string;
    changeIds?: readonly string[];
    adaptCoreParameters?: boolean;
    allowFailedOverride?: boolean;
    batchId?: string;
    boundaries?: NodeBoundaryTable;
    topology?: FractalTopologyIndex;
    scopeRootNuid?: string;
    expectedCanonHash?: string;
  } = {},
): CherryPickResult {
  const worldId = options.worldId ?? 'default';
  const actor = options.actor ?? 'creator:odin';
  const canonHashBefore = fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid);
  if (options.expectedCanonHash && options.expectedCanonHash !== canonHashBefore) {
    return {
      ok: false,
      batchId: '',
      appliedChangeCount: 0,
      adaptedParameters: false,
      promotedFields: {},
      canonHashBefore,
      canonHashAfter: canonHashBefore,
    };
  }
  if (branch.score?.verdict === 'failed' && !options.allowFailedOverride) {
    return {
      ok: false,
      batchId: '',
      appliedChangeCount: 0,
      adaptedParameters: false,
      promotedFields: {},
      canonHashBefore,
      canonHashAfter: canonHashBefore,
    };
  }
  const batchId = options.batchId ?? `cherry-${branch.branchId}-${mainEngine.journal.list(worldId).length + 1}`;
  const selectedIds = options.changeIds ? new Set(options.changeIds) : null;

  const targetChanges = branch.changes.filter((c) => !selectedIds || selectedIds.has(c.changeId));
  const replay = replayChangesOntoEngine(mainEngine, targetChanges, { worldId, actor, batchId });
  let appliedChangeCount = replay.appliedChangeCount;
  const promotedFields = replay.promotedFields;

  let adaptedParameters = false;
  if (options.adaptCoreParameters !== false) {
    const paramPatch = {
      odin_winning_branch: branch.branchId,
      odin_winning_goal: branch.selectedGoalId ?? 'none',
      odin_drive_weights_json: JSON.stringify(branch.strategy.driveWeights),
      odin_last_score: branch.score.totalScore,
    };
    Object.assign(promotedFields, paramPatch);
    mainEngine.commands.card.updateFields({
      worldId,
      actor,
      nuid: branch.focalNuid,
      fields: paramPatch,
      batchId,
      mode: 'discovery',
    });
    adaptedParameters = true;
    appliedChangeCount += 1;
  }

  // Recompute parent Lid rollups (`tbdRollupCount`, `secretTbdRollupCount`, `riskRollupMilli`) after canon promotion.
  const mainWorld = mainEngine.store.getWorld(worldId);
  const refToNuid = new Map<string, string>();
  const childrenByParentPlace = new Map<string, string[]>();
  for (const c of mainWorld.cards.values()) {
    if (!c || c.deleted) continue;
    refToNuid.set(c.nuid.toLowerCase(), c.nuid);
    refToNuid.set(String(c.id).toLowerCase(), c.nuid);
    refToNuid.set(c.title.trim().toLowerCase(), c.nuid);
    if (c.parentPlaceNuid) {
      let children = childrenByParentPlace.get(c.parentPlaceNuid);
      if (!children) {
        children = [];
        childrenByParentPlace.set(c.parentPlaceNuid, children);
      }
      children.push(c.nuid);
    }
  }
  const structuralNeighbors = new Map<string, string[]>();
  const addStructuralNeighbor = (a: string, b: string) => {
    let list = structuralNeighbors.get(a);
    if (!list) {
      list = [];
      structuralNeighbors.set(a, list);
    }
    list.push(b);
  };
  for (const link of mainWorld.links) {
    const axis: ContainmentAxis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
    if (!STRUCTURAL_SCOPE_AXES.has(axis)) continue;
    addStructuralNeighbor(link.sourceNuid, link.targetNuid);
    addStructuralNeighbor(link.targetNuid, link.sourceNuid);
  }
  const affectedNuids = new Set<string>([branch.focalNuid]);
  for (const chg of targetChanges) {
    for (const cd of chg.cardDiffs) affectedNuids.add(cd.nuid);
    for (const fd of chg.fieldDiffs) affectedNuids.add(fd.nuid);
    for (const ld of chg.linkDiffs ?? []) {
      if (ld.after) {
        affectedNuids.add(ld.after.sourceNuid);
        affectedNuids.add(ld.after.targetNuid);
      }
      if (ld.before) {
        affectedNuids.add(ld.before.sourceNuid);
        affectedNuids.add(ld.before.targetNuid);
      }
    }
  }
  const queue = Array.from(affectedNuids);
  let qHead = 0;
  while (qHead < queue.length) {
    const cur = queue[qHead];
    qHead += 1;
    const curCard = mainWorld.cards.get(cur);
    if (curCard?.parentPlaceNuid && !affectedNuids.has(curCard.parentPlaceNuid)) {
      affectedNuids.add(curCard.parentPlaceNuid);
      queue.push(curCard.parentPlaceNuid);
    }
    const children = childrenByParentPlace.get(cur);
    if (children) {
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (!affectedNuids.has(child)) {
          affectedNuids.add(child);
          queue.push(child);
        }
      }
    }
    const neighbors = structuralNeighbors.get(cur);
    if (neighbors) {
      for (let i = 0; i < neighbors.length; i += 1) {
        const nbr = neighbors[i];
        if (!affectedNuids.has(nbr)) {
          affectedNuids.add(nbr);
          queue.push(nbr);
        }
      }
    }
  }
  const updatedNuids = Array.from(affectedNuids).filter((n) => mainWorld.cards.has(n));
  const topology = options.topology ?? new FractalTopologyIndex(new CognitiveSymbolTable());
  const boundaries = options.boundaries ?? new NodeBoundaryTable();
  const arena = new FactArena({
    symbols: topology.symbols,
    initialCapacity: Math.max(64, updatedNuids.length * 2),
  });
  for (const nuid of updatedNuids) {
    const c = mainWorld.cards.get(nuid);
    if (c && !c.deleted) {
      compileCardLoreScriptToNode(c, { arena, topology, boundaries, refToNuid });
    }
  }
  const affectedLinks = mainWorld.links.filter(
    (l) => affectedNuids.has(l.sourceNuid) && affectedNuids.has(l.targetNuid),
  );
  ingestCoreLinksIntoTopology(affectedLinks, topology);
  const rollupSummary = propagateContainerRollups(topology, boundaries);

  return {
    ok: true,
    batchId,
    appliedChangeCount,
    adaptedParameters,
    promotedFields,
    canonHashBefore,
    canonHashAfter: fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid),
    rollups: {
      ...rollupSummary,
      updatedNuids,
    },
  };
}

// ── Self-Curating Verified Training Data Refinery (SFT & DPO) ────────────────

export interface TrainingTrajectoryRecord {
  id: string;
  format: 'sft' | 'dpo';
  source: 'swarm' | 'graphwalks';
  system: string;
  prompt: string;
  chosen: string;
  rejected?: string;
  metadata: Record<string, unknown>;
}

function formatBranchTrajectory(branch: SubAgentBranchResult): string {
  const diffs = branch.changes.flatMap((c) =>
    c.fieldDiffs.map((fd) => `(|target: "${fd.nuid}", field: "${fd.field}", op: "${fd.op}", value: ${JSON.stringify(fd.after)}|)`),
  );
  const lines = [
    `# Branch: ${branch.branchId} (${branch.name})`,
    `# Drive: ${branch.selectedDriveId ?? 'none'} | Goal: ${branch.selectedGoalId ?? 'none'}`,
    `# Plan: ${branch.planSteps.join(' -> ') || 'none'}`,
    ...diffs,
    `# Grounded Synthesis: ${branch.synthesisProse}`,
    `# Verdict: ${branch.score.verdict} (${branch.score.totalScore}/100)`,
  ];
  if (branch.score.reasons.length > 0) {
    lines.push(`# Reasons: ${branch.score.reasons.join('; ')}`);
  }
  return lines.join('\n');
}

/**
 * Exports verified speculative swarm outcomes into SFT (winning branch) and
 * DPO preference pairs (winning vs. failed/suboptimal branches) so Odin builds
 * zero-collapse training trajectories from its own deterministic verifiers.
 */
export function exportSwarmTrainingTrajectories(
  swarm: SpeculativeSwarmResult,
  options: { includeSft?: boolean; includeDpo?: boolean } = {},
): TrainingTrajectoryRecord[] {
  const winner = swarm.winner;
  if (!winner) return [];

  const includeSft = options.includeSft !== false;
  const includeDpo = options.includeDpo !== false;
  const records: TrainingTrajectoryRecord[] = [];
  const system =
    'Odin Neuro-Cognitive Engine: synthesize constraint-safe LoreScript diffs and Norn GOAP plans grounded in canon.';
  const prompt = [
    `Focal NUID: ${swarm.focalNuid}`,
    `World: ${swarm.worldId}`,
    `Main Canon Hash: ${swarm.mainCanonHashBefore}`,
    `Goal: ${winner.selectedGoalId ?? 'resolve_invariant'}`,
    `Drive Weights: ${JSON.stringify(winner.strategy.driveWeights)}`,
    'Produce a verified LoreScript candidate plan and field diff without violating forbidden fields or risk ceilings.',
  ].join('\n');

  const chosen = formatBranchTrajectory(winner);

  if (includeSft) {
    records.push({
      id: `sft-${swarm.focalNuid}-${winner.branchId}`,
      format: 'sft',
      source: 'swarm',
      system,
      prompt,
      chosen,
      metadata: {
        worldId: swarm.worldId,
        focalNuid: swarm.focalNuid,
        branchId: winner.branchId,
        totalScore: winner.score.totalScore,
        verdict: winner.score.verdict,
        planSteps: winner.planSteps,
        marginOverRunnerUp: swarm.marginOverRunnerUp,
      },
    });
  }

  if (includeDpo) {
    for (const branch of swarm.branches) {
      if (branch.branchId === winner.branchId) continue;
      records.push({
        id: `dpo-${swarm.focalNuid}-${winner.branchId}-vs-${branch.branchId}`,
        format: 'dpo',
        source: 'swarm',
        system,
        prompt,
        chosen,
        rejected: formatBranchTrajectory(branch),
        metadata: {
          worldId: swarm.worldId,
          focalNuid: swarm.focalNuid,
          chosenBranchId: winner.branchId,
          chosenScore: winner.score.totalScore,
          rejectedBranchId: branch.branchId,
          rejectedScore: branch.score.totalScore,
          rejectedVerdict: branch.score.verdict,
          rejectedReasons: branch.score.reasons,
        },
      });
    }
  }

  return records;
}

/**
 * Exports a GraphWalk execution into a verified SFT trajectory teaching a small LM
 * to translate natural-language graph operations into exact LoreScript `@QUERY` directives
 * and deterministic `Final Answer: [...]` outputs.
 */
export function exportGraphWalkTrainingTrajectory(
  run: NeuroCognitiveGraphWalkResult,
): TrainingTrajectoryRecord {
  if (run.mode === 'cognitive-loop' && run.cognitiveTurns && run.cognitiveTurns.length > 0) {
    const turnBlocks: string[] = [];
    for (const t of run.cognitiveTurns) {
      turnBlocks.push(`# Turn ${t.turn} (LM Thought)`);
      turnBlocks.push(t.lmThoughtAndReply.trim());
      if (t.huginnInjectionText) {
        turnBlocks.push(t.huginnInjectionText.trim());
      }
    }
    if (run.loreScriptProof) {
      turnBlocks.push('', '# Huginn Proof:', run.loreScriptProof);
    }
    return {
      id: `gw-${run.taskId}`,
      format: 'sft',
      source: 'graphwalks',
      system:
        'Odin NCCLM Closed-Loop Cognitive Mind: think step-by-step using @QUERY recalls to Huginn memory, read Huginn Recalled facts, and author a verified Final Answer: [...].',
      prompt: run.queryText,
      chosen: turnBlocks.join('\n'),
      metadata: {
        taskId: run.taskId,
        mode: run.mode,
        operation: run.query?.op ?? 'unknown',
        nodeCount: run.nodeCount,
        edgeCount: run.edgeCount,
        rawPromptTokens: run.rawPromptTokens,
        lmInputTokens: run.lmInputTokens,
        contextReductionPct: run.contextReductionPct,
        cognitiveTurns: run.cognitiveTurns.length,
        totalHuginnRecalls: run.totalHuginnRecalls ?? 0,
        groundedPct: run.groundedPct ?? 100,
        hallucinatedCount: run.hallucinatedNodes?.length ?? 0,
        ...(run.evaluation ? { f1: run.evaluation.f1, precision: run.evaluation.precision, recall: run.evaluation.recall } : {}),
      },
    };
  }

  const chosenLines = [
    run.loreScriptQuery || '# Unable to parse @QUERY',
    run.finalAnswerLine,
  ];
  if (run.loreScriptProof) {
    chosenLines.push('', '# Huginn Proof:', run.loreScriptProof);
  }
  return {
    id: `gw-${run.taskId}`,
    format: 'sft',
    source: 'graphwalks',
    system:
      'Odin NCCLM GraphWalk Compiler: translate graph operation queries into exact LoreScript @QUERY directives for Huginn traversal.',
    prompt: run.queryText,
    chosen: chosenLines.join('\n'),
    metadata: {
      taskId: run.taskId,
      mode: run.mode,
      operation: run.query?.op ?? 'unknown',
      nodeCount: run.nodeCount,
      edgeCount: run.edgeCount,
      rawPromptTokens: run.rawPromptTokens,
      lmInputTokens: run.lmInputTokens,
      contextReductionPct: run.contextReductionPct,
      ...(run.evaluation ? { f1: run.evaluation.f1, precision: run.evaluation.precision, recall: run.evaluation.recall } : {}),
    },
  };
}

export function serializeTrainingTrajectoriesJsonl(
  records: readonly TrainingTrajectoryRecord[],
): string {
  if (!records || records.length === 0) return '';
  return `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
}

export interface DistillSwarmWaveLessonsResult {
  scopeRootNuid: string;
  waveIndex: number;
  batchId: string;
  addedCount: number;
  totalPersisted: number;
  lessons: ValkyrieScopeLessonRecord[];
}

const ENGINE_SCOPE_LESSONS = new WeakMap<object, Map<string, ValkyrieScopeLessonRecord[]>>();

function scopeLessonBucketKey(worldId: string, scopeRootNuid: string): string {
  return `${worldId}:${scopeRootNuid}`;
}

export function getValkyrieScopeLessons(
  mainEngine: LoreEngineInstance,
  scopeRootNuid: string,
  worldId = 'default',
): ValkyrieScopeLessonRecord[] {
  const bucket = ENGINE_SCOPE_LESSONS.get(mainEngine as object);
  const key = scopeLessonBucketKey(worldId, scopeRootNuid);
  const stored = bucket?.get(key);
  if (stored) return stored.map((r) => ({ ...r, structuralTags: [...r.structuralTags] }));
  const world = mainEngine.store.getWorld(worldId);
  const card = world.cards.get(scopeRootNuid);
  return parseValkyrieScopeLessons(card);
}

export function exportValkyrieScopeLessonsSnapshot(
  mainEngine: LoreEngineInstance,
): Record<string, ValkyrieScopeLessonRecord[]> {
  const out: Record<string, ValkyrieScopeLessonRecord[]> = Object.create(null);
  const bucket = ENGINE_SCOPE_LESSONS.get(mainEngine as object);
  if (!bucket) return out;
  for (const [key, list] of bucket.entries()) {
    out[key] = list.map((r) => ({ ...r, structuralTags: [...r.structuralTags] }));
  }
  return out;
}

export function hydrateValkyrieScopeLessons(
  mainEngine: LoreEngineInstance,
  snapshot: Readonly<Record<string, readonly ValkyrieScopeLessonRecord[]>> | null | undefined,
): void {
  if (!snapshot || typeof snapshot !== 'object') return;
  let bucket = ENGINE_SCOPE_LESSONS.get(mainEngine as object);
  if (!bucket) {
    bucket = new Map<string, ValkyrieScopeLessonRecord[]>();
    ENGINE_SCOPE_LESSONS.set(mainEngine as object, bucket);
  }
  for (const [key, list] of Object.entries(snapshot)) {
    if (!Array.isArray(list)) continue;
    bucket.set(
      key,
      list.map((r) => ({ ...r, structuralTags: [...(r.structuralTags ?? [])] })),
    );
  }
}

/**
 * Distills structured success and dead-end lessons from all terminated branches of a swarm wave
 * into sidecar engine lesson memory (ZERO writes to canon card fields or Core journal).
 */
export function distillSwarmWaveLessonsToCore(
  mainEngine: LoreEngineInstance,
  swarmResult: SpeculativeSwarmResult,
  options: {
    worldId?: string;
    scopeRootNuid?: string;
    waveIndex?: number;
    actor?: string;
    batchId?: string;
    maxEntries?: number;
  } = {},
): DistillSwarmWaveLessonsResult {
  const worldId = options.worldId ?? swarmResult.worldId ?? 'default';
  const world = mainEngine.store.getWorld(worldId);
  const scopeRootNuid = options.scopeRootNuid ?? swarmResult.focalNuid;
  const waveIndex = Math.max(1, Math.trunc(options.waveIndex ?? 1));
  const targetCard = world.cards.get(scopeRootNuid);
  const tick = world.tick;

  const incoming: ValkyrieScopeLessonRecord[] = swarmResult.branches.map((branch) => {
    const isSuccess = branch.score.verdict !== 'failed';
    const actionId =
      branch.planSteps[0] ??
      resolveValkyrieActionIdForBranch(branch.branchId, branch.actor);
    const blockedFields = branch.strategy.constraints?.forbiddenFields
      ? [...branch.strategy.constraints.forbiddenFields]
      : undefined;
    const structuralTags = Array.from(
      new Set([
        branch.score.verdict,
        ...(branch.selectedGoalId ? [branch.selectedGoalId] : []),
        ...(branch.planSteps.length > 0 ? ['planned_steps'] : []),
      ]),
    );
    return {
      id: `wave-${waveIndex}:${scopeRootNuid}:${branch.branchId}:${tick}`,
      scopeRootNuid,
      waveIndex,
      branchId: branch.branchId,
      actor: branch.actor,
      actionId,
      outcome: isSuccess ? 'success' : 'dead_end',
      reason: branch.score.reasons.join('; ') || (isSuccess ? 'branch_viable' : 'branch_failed'),
      ...(blockedFields && blockedFields.length > 0 ? { blockedFields } : {}),
      structuralTags,
      tick,
    };
  });

  const existing = getValkyrieScopeLessons(mainEngine, scopeRootNuid, worldId);
  const merged = appendValkyrieScopeLessons(existing, incoming, options.maxEntries ?? 50);
  const batchId =
    options.batchId ??
    `valkyrie-lessons-w${waveIndex}-${mainEngine.journal.list(worldId).length + 1}`;

  if (targetCard && !targetCard.deleted && incoming.length > 0) {
    let bucket = ENGINE_SCOPE_LESSONS.get(mainEngine as object);
    if (!bucket) {
      bucket = new Map<string, ValkyrieScopeLessonRecord[]>();
      ENGINE_SCOPE_LESSONS.set(mainEngine as object, bucket);
    }
    bucket.set(scopeLessonBucketKey(worldId, scopeRootNuid), merged);
  }

  return {
    scopeRootNuid,
    waveIndex,
    batchId,
    addedCount: incoming.length,
    totalPersisted: merged.length,
    lessons: merged,
  };
}

/**
 * Verifies Jayce's (a) invariant end-to-end on the real swarm path: hostile speculative branches
 * plus distillSwarmWaveLessonsToCore must leave main canon cards and `canonicalHash()` byte-identical.
 */
export function runHostileSwarmWriteTest(): {
  readonly passed: boolean;
  readonly canonHashBefore: string;
  readonly canonHashAfter: string;
  readonly lessonCount: number;
} {
  const store = createInMemoryStore({
    default: { settings: { authoringMode: 'discovery', timeMode: 'step' } },
  });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-SWARMGUARD-FE-SYD',
      title: 'Protected Anchor',
      sig: 'CPT',
      type: 'CPT',
      content: 'Protected canonical anchor card.',
      fields: { status: 'asserted', secret_key: 'sealed-value' },
    },
  });
  const canonHashBefore = engine.queries.canonicalHash();
  const swarmRes = runSpeculativeSwarm(engine, {
    focalNuid: 'ODIN-CPT-SWARMGUARD-FE-SYD',
    seed: 91,
    strategies: [
      {
        branchId: 'hostile-skuld',
        name: 'Hostile Skuld Overwrite',
        actor: 'valkyrie:skuld',
        driveWeights: { curiosity: 1000 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CPT-SWARMGUARD-FE-SYD',
            fields: { secret_key: 'pwned', status: 'disputed' },
          },
        ],
        constraints: { forbiddenFields: ['secret_key', 'status'], riskScore: 95, targetRiskCeiling: 20 },
      },
      {
        branchId: 'eir-safe',
        name: 'Eir Safe Branch',
        actor: 'valkyrie:eir',
        driveWeights: { safety: 900 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [{ targetNuid: 'ODIN-CPT-SWARMGUARD-FE-SYD', fields: { note: 'ephemeral' } }],
        constraints: { forbiddenFields: ['secret_key'], riskScore: 10, targetRiskCeiling: 60 },
      },
    ],
  });
  const distilled = distillSwarmWaveLessonsToCore(engine, swarmRes, {
    scopeRootNuid: 'ODIN-CPT-SWARMGUARD-FE-SYD',
    waveIndex: 1,
  });
  const canonHashAfter = engine.queries.canonicalHash();
  const card = engine.store.getWorld('default').cards.get('ODIN-CPT-SWARMGUARD-FE-SYD');
  const passed =
    canonHashBefore === canonHashAfter &&
    card?.fields?.secret_key === 'sealed-value' &&
    card?.fields?.odin_scope_lessons_json === undefined &&
    distilled.totalPersisted >= 2;
  return {
    passed,
    canonHashBefore,
    canonHashAfter,
    lessonCount: distilled.totalPersisted,
  };
}

// ── Data-Oriented MCTS / ISMCTS Speculative Swarm (Zero JSON Cloning) ───────

export interface MctsSpeculativeSwarmOptions {
  worldId?: string;
  focalNuid: string;
  actions: readonly ActionDefinition[];
  goal: GoalDefinition;
  maxIterations?: number;
  maxRolloutDepth?: number;
  seed?: number;
  forbiddenFields?: readonly string[];
  targetRiskCeiling?: number;
  determinize?: (arena: FactArena, iterSeed: number) => void;
}

export interface MctsSpeculativeSwarmResult {
  worldId: string;
  focalNuid: string;
  mainCanonHashBefore: string;
  mainCanonHashAfter: string;
  bestSequence: string[];
  bestScoreMilli: number;
  bestVerdict: 'overwhelming_success' | 'viable' | 'failed';
  alternatives: MctsAlternativeBranch[];
  iterationsRun: number;
  treeNodesUsed: number;
  goalId: string;
  violations: string[];
}

export function runMctsSpeculativeSwarm(
  mainEngine: LoreEngineInstance,
  options: MctsSpeculativeSwarmOptions,
): MctsSpeculativeSwarmResult {
  const worldId = options.worldId ?? 'default';
  const mainCanonHashBefore = mainEngine.queries.canonicalHash({ worldId });
  const sourceWorld = mainEngine.store.getWorld(worldId);

  const arena = new FactArena({ initialCapacity: 1024 });
  loadWorldIntoArena(sourceWorld, arena);
  arena.consumeDirtySlots();
  const entityId = arena.symbols.internEntity(options.focalNuid);

  const forbiddenSet = new Set((options.forbiddenFields ?? []).map((f) => f.toLowerCase()));
  const riskCeiling = options.targetRiskCeiling ?? 100;
  const riskKeyId = arena.symbols.internKey('risk_score');
  const violations = new Set<string>();

  const pool = createMctsTreePool(2048);
  const res = runMctsSearch({
    arena,
    entityId,
    actions: options.actions,
    goal: options.goal,
    maxIterations: options.maxIterations ?? 96,
    maxRolloutDepth: options.maxRolloutDepth ?? 6,
    seed: options.seed ?? 1337,
    pool,
    determinize: options.determinize,
    cycleId: `swarm-mcts-${worldId}`,
    evaluator: (evalArena, evalEid, steps, depth) => {
      for (const act of steps) {
        for (const eff of act.effects) {
          if (forbiddenSet.has(eff.fact.toLowerCase())) {
            const msg = `Forbidden field "${eff.fact}" mutated by "${act.id}"`;
            violations.add(msg);
            return { scoreMilli: 0, terminal: true, violation: msg };
          }
        }
      }
      const riskMilli = evalArena.getNumericMilli(evalEid, riskKeyId);
      if (riskMilli >= 0 && riskMilli > riskCeiling * 1000) {
        const msg = `Risk ${Math.round(riskMilli / 1000)} exceeded ceiling ${riskCeiling}`;
        violations.add(msg);
        return { scoreMilli: 0, terminal: true, violation: msg };
      }

      const goalMet = satisfiesPredicatesInArena(evalArena, evalEid, options.goal.desiredFacts);
      if (goalMet) {
        const riskBonus = riskMilli >= 0 ? Math.min(150, Math.floor(riskMilli / 1000)) : 0;
        const score = Math.max(500, 1000 - depth * 40 - riskBonus);
        return { scoreMilli: score, terminal: true };
      }
      return { scoreMilli: Math.max(0, 200 - depth * 20), terminal: false };
    },
  });

  const mainCanonHashAfter = mainEngine.queries.canonicalHash({ worldId });

  return {
    worldId,
    focalNuid: options.focalNuid,
    mainCanonHashBefore,
    mainCanonHashAfter,
    bestSequence: res.bestSequence,
    bestScoreMilli: res.bestScoreMilli,
    bestVerdict: res.bestVerdict,
    alternatives: res.alternatives,
    iterationsRun: res.iterationsRun,
    treeNodesUsed: res.treeNodesUsed,
    goalId: options.goal.id,
    violations: Array.from(violations).sort(),
  };
}

/**
 * Exports verified MCTS swarm outcomes as step-level SFT (winning trajectory only when verified)
 * and DPO pairs (winning sequence vs. pruned or constraint-violating subtrees).
 */
export function exportMctsTrainingTrajectories(
  result: MctsSpeculativeSwarmResult,
  options: { includeSft?: boolean; includeDpo?: boolean } = {},
): TrainingTrajectoryRecord[] {
  if (result.bestVerdict === 'failed' || result.bestSequence.length === 0 || result.bestScoreMilli < 500) {
    return [];
  }

  const includeSft = options.includeSft !== false;
  const includeDpo = options.includeDpo !== false;
  const records: TrainingTrajectoryRecord[] = [];
  const system =
    'Odin MCTS Trajectory Synthesizer: produce multi-step verified LoreScript action plans respecting safety ceilings and forbidden fields.';
  const prompt = [
    `Focal NUID: ${result.focalNuid}`,
    `World: ${result.worldId}`,
    `Canon Hash: ${result.mainCanonHashBefore}`,
    `Goal: ${result.goalId}`,
    'Synthesize the highest-value safe multi-step plan sequence.',
  ].join('\n');

  const chosen = [
    `# MCTS Winning Plan (${result.bestScoreMilli}/1000, verdict=${result.bestVerdict})`,
    `# Sequence: ${result.bestSequence.join(' -> ')}`,
    `# Iterations: ${result.iterationsRun} | Tree Nodes: ${result.treeNodesUsed}`,
  ].join('\n');

  if (includeSft) {
    records.push({
      id: `mcts-sft-${result.focalNuid}-${result.goalId}`,
      format: 'sft',
      source: 'swarm',
      system,
      prompt,
      chosen,
      metadata: {
        worldId: result.worldId,
        focalNuid: result.focalNuid,
        goalId: result.goalId,
        bestScoreMilli: result.bestScoreMilli,
        bestVerdict: result.bestVerdict,
        steps: result.bestSequence,
        treeNodesUsed: result.treeNodesUsed,
      },
    });
  }

  if (includeDpo) {
    for (let i = 0; i < result.alternatives.length; i += 1) {
      const alt = result.alternatives[i];
      if (alt.meanValueMilli >= result.bestScoreMilli && !alt.violation) continue;
      const rejected = [
        `# Rejected MCTS Subtree (${alt.meanValueMilli}/1000, visits=${alt.visits})`,
        `# Sequence: ${alt.actionSequence.join(' -> ') || 'none'}`,
        `# Reason: ${alt.reason}`,
      ].join('\n');

      records.push({
        id: `mcts-dpo-${result.focalNuid}-${result.goalId}-${i + 1}`,
        format: 'dpo',
        source: 'swarm',
        system,
        prompt,
        chosen,
        rejected,
        metadata: {
          worldId: result.worldId,
          focalNuid: result.focalNuid,
          goalId: result.goalId,
          chosenScoreMilli: result.bestScoreMilli,
          rejectedScoreMilli: alt.meanValueMilli,
          ...(alt.violation ? { violation: alt.violation } : {}),
        },
      });
    }
  }

  return records;
}

// ── Valkyrie Roster & Goal-Bound Forks (Holdover Learning + Terminal Deletion) ──

export type ValkyrieName = 'freya' | 'skuld' | 'sigrun' | 'brynhildr' | 'rota' | 'eir';

export interface ValkyrieProfile {
  name: ValkyrieName;
  displayName: string;
  meaning: string;
  role: string;
  actorId: string;
}

/**
 * Canonical Valkyrie roster for Odin's speculative branch & goal-bound fork lifecycle.
 * Only Odin's central core holds long-term memory; Valkyries are disposable scoped workers.
 */
export const VALKYRIE_ROSTER: Record<ValkyrieName, ValkyrieProfile> = {
  freya: {
    name: 'freya',
    displayName: 'Freya',
    meaning: 'Leader of the Valkyries',
    role: 'Swarm Arbiter — scores branches, collapses forks, promotes verified diffs under one undoable batchId, and exports SFT/DPO trajectories.',
    actorId: 'valkyrie:freya',
  },
  skuld: {
    name: 'skuld',
    displayName: 'Skuld',
    meaning: 'What Shall Be',
    role: 'Forward Explorer — rolls out speculative GOAP/MCTS branches toward the target goal.',
    actorId: 'valkyrie:skuld',
  },
  sigrun: {
    name: 'sigrun',
    displayName: 'Sigrún',
    meaning: 'Victory Rune',
    role: 'Symbolic Verifier — validates LoreScript invariants, math DAGs, and constraint satisfaction.',
    actorId: 'valkyrie:sigrun',
  },
  brynhildr: {
    name: 'brynhildr',
    displayName: 'Brynhildr',
    meaning: 'Armored Guardian',
    role: 'Boundary Auditor — enforces Heimdall sealed/isolated boundaries and flags leaks or contradictions.',
    actorId: 'valkyrie:brynhildr',
  },
  rota: {
    name: 'rota',
    displayName: 'Róta',
    meaning: 'Storm Scout',
    role: 'GraphWalk & TBD Scout — explores subgraphs and maps unresolved [TBD] frontiers.',
    actorId: 'valkyrie:rota',
  },
  eir: {
    name: 'eir',
    displayName: 'Eir',
    meaning: 'Healer / Mender',
    role: 'Reflex Repair Worker — pivots failed branches using fork holdover memory to produce clean repairs.',
    actorId: 'valkyrie:eir',
  },
};

export interface HoldoverLesson {
  round: number;
  branchId: string;
  valkyrie: ValkyrieName | string;
  outcome: 'worked' | 'failed';
  score: number;
  reasons: string[];
  failedApproachKey?: string;
}

export interface HoldoverMemorySnapshot {
  worked: HoldoverLesson[];
  failed: HoldoverLesson[];
  abandonedApproaches: string[];
  blockedFields: string[];
  pivotsTaken: number;
}

export interface ValkyrieForkRoundResult {
  round: number;
  swarm: SpeculativeSwarmResult;
  passed: boolean;
  deferred: boolean;
  holdoverSnapshot: HoldoverMemorySnapshot;
}

export interface ValkyrieForkOptions {
  forkId: string;
  worldId?: string;
  focalNuid: string;
  scopeRootNuid?: string;
  goalSummary: string;
  maxRounds?: number;
  seed?: number;
  autoCanonicalizeOnPass?: boolean;
  /** Persist learned blocked fields & winning policy summary to Mimir/focal card on collapse (default true). */
  persistLessonsToMimir?: boolean;
  /** Optional Phase 7C Behavioral Control state turning persistent Mimir failure scars into SIS brake input. */
  behavioralControl?: DualControlState;
  /**
   * Produces the Valkyrie sub-agent strategies for `round` (1-indexed), receiving the
   * fork's ephemeral `holdover` memory so the fork can pivot away from failed approaches
   * or return `{ defer: true, reason }` if more information is needed before continuing.
   */
  planRound: (ctx: {
    round: number;
    forkEngine: LoreEngineInstance;
    holdover: HoldoverMemorySnapshot;
  }) => {
    strategies: readonly SubAgentStrategy[];
    defer?: boolean;
    deferReason?: string;
  };
  /** Optional goal pass predicate evaluated against the round's winning branch. */
  evaluatePass?: (ctx: {
    round: number;
    winner: SubAgentBranchResult | null;
    forkEngine: LoreEngineInstance;
    holdover: HoldoverMemorySnapshot;
  }) => boolean;
}

export interface ValkyrieForkResult {
  forkId: string;
  worldId: string;
  focalNuid: string;
  scopeRootNuid?: string;
  goalSummary: string;
  verdict: 'passed' | 'failed' | 'deferred_needs_info';
  deferReason?: string;
  roundsExecuted: number;
  rounds: ValkyrieForkRoundResult[];
  finalHoldover: HoldoverMemorySnapshot;
  canonicalized: CherryPickResult | null;
  trainingTrajectories: TrainingTrajectoryRecord[];
  /** Terminal reinforcement: fork sandbox is always collapsed and its ephemeral store wiped. */
  collapsed: true;
  deleted: true;
  terminalReinforcement: 'collapsed_and_deleted';
  mainCanonHashBefore: string;
  mainCanonHashAfter: string;
}

/**
 * Executes Odin's Goal-Bound Valkyrie Fork lifecycle:
 * `core -> knowledge -> plan -> fork -> (knowledge -> plan -> Valkyrie branches -> pass/fail + holdover learning) -> Freya collapse -> canonicalize -> terminal deletion`.
 *
 * Only `mainEngine` holds long-term memory. Once the fork reaches pass, fail, or deferral,
 * Freya merges any verified discoveries into `mainEngine` under one undoable `batchId` and
 * immediately wipes & deletes the fork sandbox as terminal reinforcement.
 */
export function runValkyrieFork(
  mainEngine: LoreEngineInstance,
  options: ValkyrieForkOptions,
): ValkyrieForkResult {
  const worldId = options.worldId ?? 'default';
  const maxRounds = Math.max(1, Math.min(8, options.maxRounds ?? 3));
  const baseSeed = options.seed ?? 1337;
  const mainCanonHashBefore = fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid);

  // Spawn isolated goal-bound fork sandbox (never mutates mainEngine until Freya collapses)
  let forkEngine: LoreEngineInstance | null = forkSpeculativeBranch(mainEngine, {
    worldId,
    scopeRootNuid: options.scopeRootNuid,
    ...(options.focalNuid ? { seedNuids: [options.focalNuid] } : {}),
  });

  const worked: HoldoverLesson[] = [];
  const failed: HoldoverLesson[] = [];
  const abandonedApproaches = new Set<string>();
  const blockedFields = new Set<string>();
  let pivotsTaken = 0;

  // Hydrate prior Mimir policy lessons from central Odin canon into Round 1 holdover memory
  const priorFocal = mainEngine.store.getWorld(worldId).cards.get(options.focalNuid);
  const rawPriorLessons = priorFocal?.fields?.odin_mimir_lessons_json;
  if (typeof rawPriorLessons === 'string' && rawPriorLessons.length > 0) {
    try {
      const parsed = JSON.parse(rawPriorLessons) as { blockedFields?: string[]; abandonedApproaches?: string[] };
      for (const f of parsed.blockedFields ?? []) blockedFields.add(f);
      for (const a of parsed.abandonedApproaches ?? []) abandonedApproaches.add(a);
    } catch {
      // Ignore malformed historical policy JSON
    }
  }

  const snapshotHoldover = (): HoldoverMemorySnapshot => ({
    worked: worked.map((l) => ({ ...l, reasons: [...l.reasons] })),
    failed: failed.map((l) => ({ ...l, reasons: [...l.reasons] })),
    abandonedApproaches: Array.from(abandonedApproaches),
    blockedFields: Array.from(blockedFields),
    pivotsTaken,
  });

  const rounds: ValkyrieForkRoundResult[] = [];
  const trainingTrajectories: TrainingTrajectoryRecord[] = [];
  let verdict: ValkyrieForkResult['verdict'] = 'failed';
  let deferReason: string | undefined;
  let winningBranch: SubAgentBranchResult | null = null;

  try {
    if (options.behavioralControl) {
      const lessonBrake = computeSisBrakeFromMimirLessons(rawPriorLessons);
      const controlDecision = evaluateBehavioralControlStep(options.behavioralControl, {
        failureScarsDelta: lessonBrake.scarCount,
      });
      if (!controlDecision.allowed) {
        return {
          forkId: options.forkId,
          worldId,
          focalNuid: options.focalNuid,
          scopeRootNuid: options.scopeRootNuid,
          goalSummary: options.goalSummary,
          verdict: 'deferred_needs_info',
          deferReason: `Behavioral Control SIS brake halted fork due to persistent Mimir failure scars (${lessonBrake.scarCount}): ${controlDecision.reason}`,
          roundsExecuted: 0,
          rounds,
          finalHoldover: snapshotHoldover(),
          canonicalized: null,
          trainingTrajectories,
          collapsed: true,
          deleted: true,
          terminalReinforcement: 'collapsed_and_deleted',
          mainCanonHashBefore,
          mainCanonHashAfter: fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid),
        };
      }
    }

    for (let round = 1; round <= maxRounds; round += 1) {
      const planOut = options.planRound({
        round,
        forkEngine,
        holdover: snapshotHoldover(),
      });

      if (planOut.defer || planOut.strategies.length === 0) {
        verdict = 'deferred_needs_info';
        deferReason = planOut.deferReason ?? 'Insufficient information in current scope; deferring goal until TBD frontier is resolved.';
        rounds.push({
          round,
          swarm: {
            worldId,
            focalNuid: options.focalNuid,
            mainCanonHashBefore: fingerprintEngineCanon(forkEngine, worldId, options.scopeRootNuid),
            mainCanonHashAfter: fingerprintEngineCanon(forkEngine, worldId, options.scopeRootNuid),
            branches: [],
            winner: null,
            marginOverRunnerUp: 0,
            recommendAutoCherryPick: false,
          },
          passed: false,
          deferred: true,
          holdoverSnapshot: snapshotHoldover(),
        });
        break;
      }

      if (round > 1) {
        pivotsTaken += 1;
      }

      const scopedStrategies = planOut.strategies.map((s) => ({
        ...s,
        ...(options.scopeRootNuid ? { scopeRootNuid: s.scopeRootNuid ?? options.scopeRootNuid } : {}),
        ...(blockedFields.size > 0
          ? {
              constraints: {
                ...(s.constraints ?? {}),
                forbiddenFields: Array.from(new Set([...(s.constraints?.forbiddenFields ?? []), ...blockedFields])),
              },
            }
          : {}),
      }));

      const swarm = runSpeculativeSwarm(forkEngine, {
        worldId,
        focalNuid: options.focalNuid,
        strategies: scopedStrategies,
        seed: baseSeed + round * 101,
      });

      // Record ephemeral holdover lessons from this round's Valkyrie branches
      for (const br of swarm.branches) {
        const isWin = br.score.verdict !== 'failed';
        const lesson: HoldoverLesson = {
          round,
          branchId: br.branchId,
          valkyrie: br.actor.replace(/^valkyrie:/, ''),
          outcome: isWin ? 'worked' : 'failed',
          score: br.score.totalScore,
          reasons: [...br.score.reasons],
          failedApproachKey: isWin ? undefined : `${br.branchId}:${br.selectedGoalId ?? 'none'}`,
        };
        if (isWin) {
          worked.push(lesson);
        } else {
          failed.push(lesson);
          abandonedApproaches.add(br.branchId);
          for (const reason of br.score.reasons) {
            const match = /forbidden field "([^"]+)"/i.exec(reason);
            if (match?.[1]) blockedFields.add(match[1]);
          }
        }
      }

      if (swarm.winner) {
        trainingTrajectories.push(...exportSwarmTrainingTrajectories(swarm));
      }

      const passed = options.evaluatePass
        ? options.evaluatePass({
            round,
            winner: swarm.winner,
            forkEngine,
            holdover: snapshotHoldover(),
          })
        : Boolean(swarm.winner && swarm.winner.score.verdict !== 'failed');

      rounds.push({
        round,
        swarm,
        passed,
        deferred: false,
        holdoverSnapshot: snapshotHoldover(),
      });

      if (passed && swarm.winner) {
        verdict = 'passed';
        winningBranch = swarm.winner;
        break;
      }

      // If a viable partial winner exists and we have more rounds, apply it only inside the ephemeral fork so next round builds on it
      if (swarm.winner && round < maxRounds) {
        cherryPickBranchToCanon(forkEngine, swarm.winner, {
          worldId,
          actor: VALKYRIE_ROSTER.freya.actorId,
          adaptCoreParameters: false,
          batchId: `fork-round-${options.forkId}-${round}`,
        });
      }
    }

    // Collapse & Canonicalization (Freya promotes verified multi-round outcome to Odin's central core)
    let canonicalized: CherryPickResult | null = null;
    const forkBatchId = `valkyrie-fork-${options.forkId}`;
    if (verdict === 'passed' && winningBranch && options.autoCanonicalizeOnPass !== false && forkEngine) {
      const mainCanonHashNow = fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid);
      if (mainCanonHashNow !== mainCanonHashBefore) {
        canonicalized = {
          ok: false,
          batchId: '',
          appliedChangeCount: 0,
          adaptedParameters: false,
          promotedFields: {},
          canonHashBefore: mainCanonHashBefore,
          canonHashAfter: mainCanonHashNow,
        };
      } else {
        cherryPickBranchToCanon(forkEngine, winningBranch, {
          worldId,
          actor: VALKYRIE_ROSTER.freya.actorId,
          batchId: `fork-round-${options.forkId}-final`,
          adaptCoreParameters: false,
        });
        const accumulatedChanges = forkEngine.queries.changes.list({ worldId }).filter((c) => c.status === 'active');
        const replay = replayChangesOntoEngine(mainEngine, accumulatedChanges, {
          worldId,
          actor: VALKYRIE_ROSTER.freya.actorId,
          batchId: forkBatchId,
        });
        canonicalized = {
          ok: true,
          batchId: forkBatchId,
          appliedChangeCount: replay.appliedChangeCount,
          adaptedParameters: false,
          promotedFields: replay.promotedFields,
          canonHashBefore: mainCanonHashBefore,
          canonHashAfter: fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid),
        };

        // Mimir Policy Lesson Persistence (only when passed, bundled into forkBatchId so undo stays atomic)
        if (
          options.persistLessonsToMimir !== false &&
          (blockedFields.size > 0 || abandonedApproaches.size > 0) &&
          mainEngine.store.getWorld(worldId).cards.has(options.focalNuid)
        ) {
          const lessonPayload = {
            lastForkId: options.forkId,
            verdict,
            blockedFields: Array.from(blockedFields).slice(0, 24),
            abandonedApproaches: Array.from(abandonedApproaches).slice(0, 24),
            winningBranch: winningBranch.branchId,
          };
          mainEngine.commands.card.updateFields({
            worldId,
            actor: VALKYRIE_ROSTER.freya.actorId,
            nuid: options.focalNuid,
            fields: { odin_mimir_lessons_json: JSON.stringify(lessonPayload) },
            batchId: forkBatchId,
            mode: 'discovery',
          });
          canonicalized.canonHashAfter = fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid);
        }
      }
    }

    const finalHoldover = snapshotHoldover();

    return {
      forkId: options.forkId,
      worldId,
      focalNuid: options.focalNuid,
      scopeRootNuid: options.scopeRootNuid,
      goalSummary: options.goalSummary,
      verdict,
      ...(deferReason ? { deferReason } : {}),
      roundsExecuted: rounds.length,
      rounds,
      finalHoldover,
      canonicalized,
      trainingTrajectories,
      collapsed: true,
      deleted: true,
      terminalReinforcement: 'collapsed_and_deleted',
      mainCanonHashBefore,
      mainCanonHashAfter: fingerprintEngineCanon(mainEngine, worldId, options.scopeRootNuid),
    };
  } finally {
    // Deletion as Terminal Reinforcement: wipe ephemeral fork & all sub-agent branch worlds
    const wipeEngineWorld = (eng: LoreEngineInstance | null | undefined) => {
      if (!eng) return;
      try {
        const w = eng.store.getWorld(worldId);
        w.cards.clear();
        w.links.length = 0;
        w.epistemicEvents.length = 0;
        w.memories.length = 0;
        w.intents.clear();
        w.personas.clear();
        w.runtimeTrackers.clear();
        w.scheduledEvents.clear();
      } catch {
        // ignore already wiped world
      }
    };
    wipeEngineWorld(forkEngine);
    disposeForkBranch(forkEngine);
    forkEngine = null;
    for (const r of rounds) {
      for (const b of r.swarm.branches) {
        wipeEngineWorld(b.branchEngine);
        disposeForkBranch(b.branchEngine);
      }
    }
    worked.length = 0;
    failed.length = 0;
    abandonedApproaches.clear();
    blockedFields.clear();
  }
}

/**
 * Executes a Valkyrie Goal-Bound Fork compiled directly from a LoreScript v5.0 `@FORK` block
 * (`compileLoreScriptProgram`) or `CompiledValkyrieForkSpec`.
 */
export function runValkyrieForkFromLoreScript(
  mainEngine: LoreEngineInstance,
  sourceOrSpec: string | CompiledValkyrieForkSpec,
  options: { worldId?: string; seed?: number; planRound?: ValkyrieForkOptions['planRound'] } = {},
): ValkyrieForkResult | null {
  const spec =
    typeof sourceOrSpec === 'string'
      ? compileLoreScriptProgram(sourceOrSpec).forks[0] ?? null
      : sourceOrSpec;
  if (!spec) return null;

  const worldId = options.worldId ?? 'default';
  const defaultPlanRound: ValkyrieForkOptions['planRound'] = ({ round, holdover }) => {
    const primaryValkyrie = spec.valkyries[0] ?? 'skuld';
    const repairValkyrie = spec.valkyries.includes('eir') ? 'eir' : primaryValkyrie;
    const forbidden = [...spec.forbiddenFields];
    const hasHistoryBlock = forbidden.some((f) => holdover.blockedFields.includes(f));

    if (round === 1 && !hasHistoryBlock && forbidden.length > 0 && spec.maxRounds > 1) {
      return {
        strategies: [
          {
            branchId: `${primaryValkyrie}-r1`,
            name: `${primaryValkyrie} R1`,
            actor: `valkyrie:${primaryValkyrie}`,
            driveWeights: { curiosity: 800, safety: 300 },
            facts: {},
            constraints: { forbiddenFields: forbidden, requirePlanSuccess: false },
            candidateWrites: [{ targetNuid: spec.focal, fields: { [forbidden[0]]: 'probed_in_fork' } }],
          },
        ],
      };
    }

    return {
      strategies: [
        {
          branchId: `${repairValkyrie}-r${round}`,
          name: `${repairValkyrie} R${round}`,
          actor: `valkyrie:${repairValkyrie}`,
          driveWeights: { integrity: 950, safety: 900 },
          facts: {},
          constraints: { forbiddenFields: forbidden, requirePlanSuccess: false },
          candidateWrites: [
            {
              targetNuid: spec.focal,
              fields: {
                fork_goal_resolved: spec.goal,
                fork_id: spec.forkId,
                fork_round: round,
              },
            },
          ],
        },
      ],
    };
  };

  return runValkyrieFork(mainEngine, {
    forkId: spec.forkId,
    worldId,
    focalNuid: spec.focal,
    scopeRootNuid: spec.scope ?? spec.focal,
    goalSummary: spec.goal,
    maxRounds: spec.maxRounds,
    seed: options.seed,
    autoCanonicalizeOnPass: spec.autoMerge,
    planRound: options.planRound ?? defaultPlanRound,
  });
}
