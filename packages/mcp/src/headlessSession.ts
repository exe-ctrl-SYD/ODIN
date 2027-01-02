// @target: /packages/mcp/src/headlessSession.ts | @lang: typescript | @theory: Cognitive Architecture & Persistence
// @intent: Provide a unified OdinMcpSession interface backed either by an isolated 96 MB headless Mimir vault session or Observatory's live Hlidskjalf runtime.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CARTRIDGE_KERNEL_ROOT_NUID,
  DEFAULT_SHELF_MAX_OPEN_READERS,
  OdrerirBlobStore,
  CartridgeConsole,
  HelheimPager,
  MyceliumNetwork,
  NARRATOR_READINGS_SIDECAR_FILENAME,
  SealShardedRomReader,
  SubsystemCartridgeShelf,
  appendVaultWalDelta,
  cartridgeLidNuid,
  compileSealShardedRom,
  createFileJournalSpillPort,
  createMountedCartridgeIndex,
  getJournalSpillPathFromVaultPath,
  isDerivedCartridgeCard,
  isDerivedCartridgeLink,
  loadNarratorReadingSidecar,
  loadOrganControlState,
  loadSituationalCortexSnapshot,
  loadWorkspaceManifest,
  loadWorldVaultFromDisk,
  loadYggdrasilLexiconFromDisk,
  resolveWorkspacePaths,
  saveNarratorReadingSidecar,
  saveOrganControlState,
  saveSituationalCortexSnapshot,
  saveWorkspaceManifest,
  saveWorldVaultToDisk,
  saveYggdrasilLexiconToDisk,
  type CartridgeCallLinkEntry,
  type CartridgeCallerQueryResult,
  type FractalWorkspaceManifest,
  type FractalWorkspacePaths,
  type MountedCartridgeIndex,
  type RomCompileReport,
  type RomShardName,
  type ShelfL0IndexStatus,
  type SubsystemCartridgeLidHeader,
} from '@workspace/core-store-json';
import {
  ALCHEMICAL_MARKS,
  EchoStateReservoir,
  InMemoryJournalStore,
  MetacognitiveRspEngine,
  NarratorReadingStore,
  SituationalCortex,
  YmirOrgan,
  buildEpistemicWorldIndex,
  classifyEdgeVerbToAxis,
  classifyEntitySig,
  compareCodeUnit,
  createBeliefLedger,
  createDualControlState,
  createEngine,
  createInMemoryStore,
  defaultPermsForBoundaryState,
  filterCardForObserver,
  isAuthorUnfilteredRole,
  isCardHeimdallBoundaryRestricted,
  isColdStorageCard,
  isDirectlyHeimdallRestricted,
  projectCognitiveNodeForObserver,
  generateUID,
  getCategoryForSig,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  isDefaultYggdrasilLexiconInitialized,
  isShadowTemplate,
  resetDefaultYggdrasilLexicon,
  stripShadowBoxText,
  type BeliefLedger,
  type CognitiveNodeView,
  type ContainmentAxis,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreWorldState,
  type DualControlState,
  type EdgeDirection,
  type EpistemicWorldIndex,
  type LoreEngineInstance,
  type ObserverRole,
  type SleepConsolidationReceipt,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import { GeriFrekiIndex } from '@workspace/linguistics';
import { SindriCrucible } from './sindriCrucible';
import {
  createIdleSleepScheduler,
  type IdleSleepOptions,
  type IdleSleepScheduler,
  type IdleSleepStatus,
} from './idleSleep';
import { OdinMcpJobManager } from './jobManager';
import {
  isKvasirRefFailure,
  kvasirResolveCardRef,
  normalizeRepoPath,
  type KvasirResolutionResult,
  type KvasirResolveOptions,
} from './kvasir';
import {
  createSleipnirReflexRegistry,
  type SleipnirReflexRegistry,
} from './sleipnirReflex';
import {
  acquireWorkspaceLockfile,
  createSecurityConfigFromEnv,
  type McpSecurityConfig,
  type WorkspaceLockHandle,
} from './security';

export const ROOT_ANCHOR_NUID = 'ODIN-RUNE-ROOT-FE-SYD';
export const LEGACY_ROOT_ANCHOR_NUID = 'ODIN-SYS-ROOT-FE-SYD';
const LARGE_VAULT_CARD_THRESHOLD = 5_000;

export function getCardSummary(card: CoreCardRecord): string {
  const fieldSum = card.fields?.summary;
  if (typeof fieldSum === 'string' && fieldSum.trim()) return fieldSum.trim();
  if (card.boundary?.summaryDigest) return String(card.boundary.summaryDigest).trim();
  return '';
}

export function getCardCategoryLabel(card: CoreCardRecord): string {
  const sig = String(card.sig || card.type || 'CPT').trim().toUpperCase();
  const packCat = getCategoryForSig(sig, { domainPack: 'science' });
  if (packCat && packCat !== sig) return `${sig} / ${packCat}`;
  return sig;
}

const worldAdjacencyEpochs = new WeakMap<CoreWorldState, number>();

export function bumpWorldAdjacencyEpoch(world: CoreWorldState): number {
  const next = (worldAdjacencyEpochs.get(world) ?? 0) + 1;
  worldAdjacencyEpochs.set(world, next);
  return next;
}

export function getWorldAdjacencyEpoch(world: CoreWorldState): number {
  return worldAdjacencyEpochs.get(world) ?? 0;
}

export interface CartridgeHotCacheStats {
  readonly hotCardCount: number;
  readonly maxHotCards: number;
  readonly mountedReaders: number;
  readonly maxOpenReaders: number;
  readonly evictedCount: number;
}

export interface CartridgeL0SearchHit {
  readonly card: CoreCardRecord;
  readonly subsystemId: string;
  readonly filePath: string;
  readonly matchedBy: 'nuid' | 'file_path' | 'sub_anchor' | 'symbol_exact';
  readonly answerLabel: 'Lid-routed, Box-confirmed';
}

export interface CartridgeL0SearchResult {
  readonly hits: readonly CartridgeL0SearchHit[];
  readonly usedL0Index: boolean;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly truncatedCartridges: readonly string[];
  readonly openedCartridges: readonly string[];
}

export function isTransientCartridgeBoxCard(
  card: { readonly tags?: readonly string[]; readonly fields?: Record<string, unknown> } | null | undefined,
): boolean {
  return isDerivedCartridgeCard(card) && card?.fields?.derived_cartridge_lid !== true;
}

export interface OdinMcpSession {
  readonly mode: 'headless' | 'observatory';
  readonly dataRootDir: string;
  readonly security: McpSecurityConfig;
  readonly crucible: SindriCrucible;
  readonly jobs: OdinMcpJobManager;
  readonly mountedSpecialistOrgans: Set<string>;
  getEngine(): LoreEngineInstance;
  getWorld(): CoreWorldState;
  getWorldId(): string;
  getLexicon(): YggdrasilLexicalGraph;
  isLexiconLoaded?(): boolean;
  getGeriFrekiIndex(): GeriFrekiIndex;
  getSituationalCortex(): SituationalCortex;
  getEchoCooling?(): EchoStateReservoir;
  getBehavioralControlState?(): DualControlState;
  setBehavioralControlState?(next: DualControlState): void;
  getYmirOrgan(): YmirOrgan;
  getSleipnirRegistry?(): SleipnirReflexRegistry;
  getRspEngine(): MetacognitiveRspEngine;
  getBeliefLedger(): BeliefLedger;
  getNarratorReadingStore?(): NarratorReadingStore;
  getMountedCartridges(): MountedCartridgeIndex;
  getActiveWorkspaceId(): string;
  getWorkspacePaths(): FractalWorkspacePaths;
  getWorkspaceManifest(): FractalWorkspaceManifest;
  listWorkspaces(): Array<{ id: string; name: string; active: boolean; dir: string }>;
  switchWorkspace(workspaceId: string): FractalWorkspaceManifest;
  allocateNextNuid(title: string, sig?: string): string;
  findVisibleCardByRef(ref: string, observer: string, role: ObserverRole): CoreCardRecord | null;
  resolveVisibleCardRefDetailed(
    ref: string,
    observer: string,
    role: ObserverRole,
    options?: KvasirResolveOptions,
  ): KvasirResolutionResult;
  readCardBoxContent(card: CoreCardRecord, observer?: string, role?: ObserverRole): string;
  extractCardLid(
    card: CoreCardRecord,
    observer: string,
    role: ObserverRole,
    lidOptions?: {
      readonly index?: EpistemicWorldIndex;
      readonly candidateLinks?: readonly CoreLinkRecord[];
    },
  ): CognitiveNodeView | null;
  countVisibleTbds(observer: string, role: ObserverRole): number;
  persistVault(): void;
  reindexSemantics(): void;
  beginBulkIngest?(options?: {
    readonly chunkSize?: number;
    readonly singleBatch?: boolean;
    readonly origin?: 'explicit' | 'defer' | 'auto';
  }): void;
  endBulkIngest?(options?: { readonly flush?: boolean }): { flushed: boolean; pendingOps: number };
  flushPendingBulkWrites?(): { flushed: boolean; pendingOps: number };
  ensureSemanticIndexFresh?(): void;
  prepareAutoBulkIngest?(): boolean;
  completeAutoBulkIngestStep?(): boolean;
  noteDefaultIngestCompleted?(): void;
  isBulkIngestActive?(): boolean;
  noteBulkCardCreated?(card: CoreCardRecord): void;
  getBulkLinkKeys?(): Set<string> | undefined;
  nextVorIngestIndex?(): number;
  stepTaskCard?(taskNuidOrRef: string | null, observer: string, role: ObserverRole): Promise<Record<string, unknown>>;
  touchActivity?(): void;
  getIdleSleepStatus?(): IdleSleepStatus;
  runIdleSleepNow?(): IdleSleepStatus;
  getLastConsolidationReceipt?(): { receipt: SleepConsolidationReceipt; role: ObserverRole } | null;
  setLastConsolidationReceipt?(entry: { receipt: SleepConsolidationReceipt; role: ObserverRole }): void;
  compileWorkspaceRom?(): RomCompileReport;
  getRomStatus?(role: ObserverRole): {
    mounted: boolean;
    romDir: string;
    openedShards: readonly RomShardName[];
    beaconCount: number;
    crossingCount: number;
    deltaCardCount: number;
  };
  getCartridgeConsole?(): CartridgeConsole;
  getCartridgeShelf?(): SubsystemCartridgeShelf | null;
  getCartridgeLidsCount?(): number;
  getCartridgeHotCacheStats?(): CartridgeHotCacheStats;
  searchCartridgeShelfL0?(
    query: string,
    observer: string,
    role: ObserverRole,
    options?: {
      readonly maxHits?: number;
      readonly exact?: boolean;
      readonly queryTokens?: readonly string[];
    },
  ): CartridgeL0SearchResult;
  queryCartridgeCallers?(
    targetRef: string,
    observer: string,
    role: ObserverRole,
    options?: {
      readonly limit?: number;
      readonly subsystemIds?: readonly string[];
      readonly allowCallsPreviewFallback?: boolean;
    },
  ): CartridgeCallerQueryResult | null;
  queryCartridgeCallLinksForCard?(
    card: CoreCardRecord,
    observer: string,
    role: ObserverRole,
    directionMode?: 'both' | 'incoming' | 'outgoing',
    limit?: number,
  ): {
    readonly links: readonly CartridgeCallLinkEntry[];
    readonly hasCallLinkIndex: boolean;
    readonly isTruncated: boolean;
  };
  getMyceliumNetwork?(): MyceliumNetwork;
  getHelheimPager?(): HelheimPager;
  close(): void;
}

export interface CreateHeadlessOdinSessionOptions {
  dataRootDir?: string;
  workspaceId?: string;
  security?: Partial<McpSecurityConfig>;
  skipLockfile?: boolean;
  idleSleep?: IdleSleepOptions;
  bulkMaxHotCards?: number;
  maxHotCartridgeCards?: number;
  maxOpenCartridgeReaders?: number;
}

const VALID_AXES = new Set<ContainmentAxis>([
  'spatial',
  'taxonomic',
  'compositional',
  'scope',
  'causal',
  'temporal',
  'epistemic',
  'semantic',
  'associative',
]);

export function normalizeMcpAxis(raw: string | undefined, relation = 'related_to'): ContainmentAxis {
  const low = String(raw ?? '').trim().toLowerCase();
  if (low === 'composition') return 'compositional';
  if (VALID_AXES.has(low as ContainmentAxis)) return low as ContainmentAxis;
  return classifyEdgeVerbToAxis(relation);
}

export function normalizeMcpDirection(raw: string | undefined): EdgeDirection {
  const low = String(raw ?? 'forward').trim().toLowerCase();
  if (low === 'reverse' || low === '<<' || low === 'backward') return 'reverse';
  if (low === 'bidirectional' || low === '<>' || low === '<<>>' || low === 'both') return 'bidirectional';
  return 'forward';
}

export function formatDirectionalLinkArrow(
  sourceTitle: string,
  rel: string,
  targetTitle: string,
  direction: EdgeDirection = 'forward',
): string {
  const cleanRel = String(rel || 'related_to').trim().replace(/\s+/g, '_');
  if (direction === 'reverse') return `[[${sourceTitle}]]<<${cleanRel}<<[[${targetTitle}]]`;
  if (direction === 'bidirectional') return `[[${sourceTitle}]]<<${cleanRel}>>[[${targetTitle}]]`;
  return `[[${sourceTitle}]]>>${cleanRel}>>[[${targetTitle}]]`;
}

export function inferCardSigSafe(title: string, explicitSig?: string): string {
  if (explicitSig && explicitSig.trim()) return explicitSig.trim().toUpperCase();
  const classified = classifyEntitySig({ title });
  return (classified?.sig || 'CPT').toUpperCase();
}

export function createHeadlessOdinSession(options: CreateHeadlessOdinSessionOptions = {}): OdinMcpSession {
  const dataRootDir = path.resolve(
    options.dataRootDir ?? process.env.ODIN_DATA_DIR ?? path.resolve(process.cwd(), 'data'),
  );
  const security = createSecurityConfigFromEnv(options.security);
  let activeWorkspaceId = options.workspaceId ?? security.pinnedWorkspaceId ?? 'default';

  let wsPaths = resolveWorkspacePaths(dataRootDir, activeWorkspaceId);
  activeWorkspaceId = wsPaths.id;

  let lockHandle: WorkspaceLockHandle | null =
    options.skipLockfile || security.readOnly
      ? null
      : acquireWorkspaceLockfile(wsPaths.dir);

  let store = createInMemoryStore();
  let journal = new InMemoryJournalStore();
  let engine = createEngine({ store, journal });
  let blobStore = new OdrerirBlobStore(path.join(wsPaths.dir, 'odin-card-bodies.blobs.jsonl'));
  const semanticIndex = new GeriFrekiIndex();
  const situationalCortex = new SituationalCortex({ seed: 42 });
  const ymirOrgan = new YmirOrgan({ mode: 'propose_only', seed: 42 });
  const reflexRegistry = createSleipnirReflexRegistry({ workspaceDir: wsPaths.dir, readOnly: security.readOnly });
  const rspEngine = new MetacognitiveRspEngine();
  const mountedCartridges = createMountedCartridgeIndex();
  let cartridgeConsole = new CartridgeConsole({
    walPath: path.join(wsPaths.dir, 'rom', 'delta.wal.jsonl'),
  });
  let cartridgeShelf: SubsystemCartridgeShelf | null = null;
  let cartridgeLidsCount = 0;
  const maxHotCartridgeCards = Math.max(4, Math.trunc(options.maxHotCartridgeCards ?? 64));
  const maxOpenCartridgeReaders = Math.max(
    1,
    Math.trunc(options.maxOpenCartridgeReaders ?? DEFAULT_SHELF_MAX_OPEN_READERS),
  );
  const cartridgeHotLru = new Map<string, string>();
  const cartridgeContainmentLinks = new Map<string, string[]>();
  let cartridgeEvictedCount = 0;
  const myceliumNetwork = new MyceliumNetwork();
  let colanderPager = new HelheimPager(path.join(wsPaths.dir, 'colander.cold.jsonl'));
  const autoMountRomIfPresent = (): void => {
    const romDir = path.join(wsPaths.dir, 'rom');
    if (fs.existsSync(path.join(romDir, 'manifest.json'))) {
      try {
        cartridgeConsole.mountCartridge('primary', romDir, security.maxRole);
      } catch {
        // non-fatal ROM auto-mount failure
      }
    }
  };
  const closeCartridgeConsole = (): void => {
    for (const id of cartridgeConsole.listCartridgeIds()) {
      cartridgeConsole.unmountCartridge(id);
    }
    if (cartridgeShelf) {
      cartridgeShelf.closeAll();
      cartridgeShelf = null;
    }
    cartridgeLidsCount = 0;
    cartridgeHotLru.clear();
    cartridgeContainmentLinks.clear();
    cartridgeEvictedCount = 0;
  };
  let beliefLedger = createBeliefLedger({ journal, worldId: 'default' });
  let narratorReadingStore = new NarratorReadingStore();
  const organStatePath = () => path.join(wsPaths.dir, 'odin-organ-state.json');
  const narratorSidecarPath = () => path.join(wsPaths.dir, NARRATOR_READINGS_SIDECAR_FILENAME);
  let echoCooling = new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 400 });
  let behavioralControlState = createDualControlState({ sesMilli: 500, sisMilli: 100 });
  const crucible = new SindriCrucible({
    workspaceDir: wsPaths.dir,
    initialOptOut: security.crucibleOptOut,
    explicitCaptureChoice: security.crucibleCaptureExplicit,
  });
  const jobs = new OdinMcpJobManager();
  const mountedSpecialistOrgans = new Set<string>(
    security.profile === 'full'
      ? [
          'odin_yggdrasil',
          'odin_lorescript',
          'odin_norn',
          'odin_valkyrie',
          'odin_synthesis',
          'odin_cortex',
          'odin_crucible',
        ]
      : [],
  );

  let nuidSeq = 1;
  let vorIngestSeq = 0;
  let lexiconHydrated = false;
  let lastLexiconSaveHash = '';
  let lastCortexSaveHash = '';
  let bulkIngestDepth = 0;
  let bulkPendingReindex = false;
  let bulkPendingPersist = false;
  let bulkPendingOps = 0;
  let bulkChunkSize = 0;
  let bulkOrigin: 'explicit' | 'defer' | 'auto' | null = null;
  let autoBulkTimer: NodeJS.Timeout | null = null;
  let lastDefaultIngestAtMs = 0;
  let autoBulkCallCount = 0;
  let sessionClosed = false;
  const DEFAULT_BULK_CHUNK_SIZE = 50;
  const DEFAULT_AUTO_BULK_WINDOW_MS = 2000;
  const DEFAULT_AUTO_BULK_IDLE_MS = 1200;
  const DEFAULT_AUTO_BULK_MAX_CALLS = 64;
  let bulkTitleCache: Map<string, CoreCardRecord> | null = null;
  let bulkLinkKeys: Set<string> | null = null;
  const spilledBodySigByNuid = new Map<string, string>();
  const toAsciiLowerKey = (raw: string): string => {
    const trimmed = raw.trim();
    let out = '';
    for (let i = 0; i < trimmed.length; i += 1) {
      const code = trimmed.charCodeAt(i);
      out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : trimmed[i];
    }
    return out;
  };
  let manifest: FractalWorkspaceManifest = {
    version: 1,
    id: wsPaths.id,
    name: wsPaths.isDefault ? 'Default Canon Vault' : wsPaths.id,
    subject: wsPaths.isDefault ? 'Primary Odin Knowledge Canon' : wsPaths.id,
    templateId: 'blank',
    lexiconMode: 'seeded-9pos',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  function ensureRootAnchor(world: CoreWorldState): void {
    if (!world.cards.has(ROOT_ANCHOR_NUID)) {
      world.cards.set(ROOT_ANCHOR_NUID, {
        id: ROOT_ANCHOR_NUID,
        nuid: ROOT_ANCHOR_NUID,
        version: 1,
        title: 'Yggdrasil Root Anchor',
        sig: 'RUNE',
        type: 'RUNE',
        templateId: 'odin-rune',
        content: '// Odin Canonical Root',
        tags: ['system-root'],
        fields: { summary: 'Canonical root anchor of the Odin knowledge vault.' },
      });
    }
  }

  let lastSemanticShadowEnabled: boolean | null = null;
  let lastSemanticLexiconHydrated = false;
  let semanticIndexSeeded = false;
  let lastSemanticChangeIdx = 0;

  function upsertCardInSemanticIndex(
    c: CoreCardRecord | undefined,
    nuidFallback: string,
    shadowEnabled: boolean,
  ): void {
    if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID || isColdStorageCard(c) || isTransientCartridgeBoxCard(c)) {
      semanticIndex.remove(nuidFallback);
      return;
    }
    if (
      !shadowEnabled &&
      (String(c.sig ?? '').toUpperCase() === 'SEX' ||
        isShadowTemplate(c.templateId ?? '') ||
        Boolean(c.boundary?.shadowGated))
    ) {
      semanticIndex.remove(c.nuid);
      return;
    }
    const rawSummary = getCardSummary(c);
    const rawContent = String(c.content ?? '').slice(0, 1200);
    const summary = shadowEnabled ? rawSummary : stripShadowBoxText(rawSummary);
    const content = shadowEnabled ? rawContent : stripShadowBoxText(rawContent);
    const body = `${summary} ${content}`.trim();
    const rawAliases = c.fields?.aliases ?? c.fields?.cpt_synonyms;
    const aliases = Array.isArray(rawAliases)
      ? rawAliases.map((a) => String(a).trim()).filter(Boolean)
      : typeof rawAliases === 'string'
        ? rawAliases.split(/[|,]/).map((a) => a.trim()).filter(Boolean)
        : [];
    semanticIndex.upsert(c.nuid, c.title, body, c.tags ?? [], { aliases });
  }

  function runReindexSemanticsNow(): void {
    const world = engine.store.getWorld('default');
    const shadowEnabled = Boolean(world.settings.shadowEnabled);
    let hasAnyRestrictedCard = false;
    for (const card of world.cards.values()) {
      if (card && !card.deleted && isDirectlyHeimdallRestricted(card, shadowEnabled)) {
        hasAnyRestrictedCard = true;
        break;
      }
    }

    if (
      semanticIndexSeeded &&
      lastSemanticShadowEnabled === shadowEnabled &&
      lastSemanticLexiconHydrated === lexiconHydrated &&
      !hasAnyRestrictedCard &&
      lastSemanticChangeIdx <= world.changes.length
    ) {
      const touchedNuids = new Set<string>();
      for (let ci = lastSemanticChangeIdx; ci < world.changes.length; ci += 1) {
        const chg = world.changes[ci];
        if (!chg) continue;
        for (const cd of chg.cardDiffs ?? []) {
          if (cd?.nuid) touchedNuids.add(cd.nuid);
        }
        for (const fd of chg.fieldDiffs ?? []) {
          if (fd?.nuid) touchedNuids.add(fd.nuid);
        }
        for (const retired of chg.retiredNuids ?? []) {
          if (retired) touchedNuids.add(retired);
        }
      }
      for (const nuid of touchedNuids) {
        upsertCardInSemanticIndex(world.cards.get(nuid), nuid, shadowEnabled);
      }
      lastSemanticChangeIdx = world.changes.length;
      return;
    }

    semanticIndex.clear();
    lastSemanticShadowEnabled = shadowEnabled;
    lastSemanticLexiconHydrated = lexiconHydrated;
    const epistemicIndex = hasAnyRestrictedCard ? buildEpistemicWorldIndex(world) : undefined;
    for (const c of world.cards.values()) {
      if (
        !c ||
        c.deleted ||
        c.nuid === ROOT_ANCHOR_NUID ||
        isColdStorageCard(c) ||
        isTransientCartridgeBoxCard(c) ||
        (hasAnyRestrictedCard && isCardHeimdallBoundaryRestricted(world, c, epistemicIndex))
      ) {
        continue;
      }
      upsertCardInSemanticIndex(c, c.nuid, shadowEnabled);
    }
    semanticIndexSeeded = true;
    lastSemanticChangeIdx = world.changes.length;
  }

  function reindexSemantics(): void {
    if (bulkIngestDepth > 0) {
      bulkPendingReindex = true;
      return;
    }
    runReindexSemanticsNow();
  }

  function loadWorkspaceDiskState(targetWorkspaceId: string): FractalWorkspaceManifest {
    const nextPaths = resolveWorkspacePaths(dataRootDir, targetWorkspaceId);
    if (!security.readOnly && journal.count('default') > 0) {
      journal.spillToDisk('default', 0);
    }
    if (!options.skipLockfile && nextPaths.dir !== wsPaths.dir) {
      const nextLock = acquireWorkspaceLockfile(nextPaths.dir);
      lockHandle?.release();
      lockHandle = nextLock;
    }
    wsPaths = nextPaths;
    activeWorkspaceId = wsPaths.id;
    lexiconHydrated = false;
    lastSemanticLexiconHydrated = false;
    lastLexiconSaveHash = '';
    lastCortexSaveHash = '';
    semanticIndexSeeded = false;
    lastSemanticShadowEnabled = null;
    lastSemanticChangeIdx = 0;
    spilledBodySigByNuid.clear();
    bulkTitleCache = null;
    bulkLinkKeys = null;
    crucible.rebindWorkspaceDir(wsPaths.dir);
    reflexRegistry.rebindWorkspaceDir(wsPaths.dir);
    closeCartridgeConsole();
    cartridgeConsole = new CartridgeConsole({
      walPath: path.join(wsPaths.dir, 'rom', 'delta.wal.jsonl'),
    });
    autoMountRomIfPresent();
    colanderPager = new HelheimPager(path.join(wsPaths.dir, 'colander.cold.jsonl'));

    const loadedManifest = loadWorkspaceManifest(wsPaths.manifestPath);
    const nowIso = new Date().toISOString();
    manifest = loadedManifest ?? {
      version: 1,
      id: wsPaths.id,
      name: wsPaths.isDefault ? 'Default Canon Vault' : wsPaths.id,
      subject: wsPaths.isDefault ? 'Primary Odin Knowledge Canon' : wsPaths.id,
      templateId: 'blank',
      lexiconMode: 'seeded-9pos',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store = createInMemoryStore();
    journal = new InMemoryJournalStore({
      spillPort: createFileJournalSpillPort(getJournalSpillPathFromVaultPath(wsPaths.vaultPath), {
        writable: !security.readOnly,
      }),
      autoSpillThreshold: 512,
      keepHotOnSpill: 64,
      maxListEvents: 2000,
    });
    engine = createEngine({ store, journal });
    blobStore = new OdrerirBlobStore(path.join(wsPaths.dir, 'odin-card-bodies.blobs.jsonl'));
    beliefLedger = createBeliefLedger({ journal, worldId: 'default' });
    narratorReadingStore = new NarratorReadingStore();
    try {
      const savedNarrators = loadNarratorReadingSidecar(narratorSidecarPath());
      if (savedNarrators) {
        narratorReadingStore.restoreSnapshot(savedNarrators);
      }
    } catch {
      // non-fatal
    }

    try {
      if (fs.existsSync(wsPaths.cortexPath)) {
        const snap = loadSituationalCortexSnapshot(wsPaths.cortexPath);
        if (snap) situationalCortex.importSnapshot(snap);
      }
    } catch {
      // non-fatal
    }

    echoCooling = new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 400 });
    behavioralControlState = createDualControlState({ sesMilli: 500, sisMilli: 100 });
    try {
      const savedOrgans = loadOrganControlState(organStatePath());
      if (savedOrgans.echoCooling) {
        echoCooling.restoreSnapshot(savedOrgans.echoCooling);
      }
      if (savedOrgans.behavioralControl) {
        behavioralControlState = savedOrgans.behavioralControl;
      }
    } catch {
      // non-fatal
    }

    lexiconHydrated = false;
    lastSemanticLexiconHydrated = false;

    const world = engine.store.getWorld('default');
    const vault = fs.existsSync(wsPaths.vaultPath)
      ? loadWorldVaultFromDisk(wsPaths.vaultPath, { walPath: wsPaths.walPath })
      : null;
    if (vault && Array.isArray(vault.cards) && vault.cards.length > 0) {
      const remap = (id: string): string => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
      world.cards.clear();
      world.nuidAliases.clear();
      for (const alias of vault.nuidAliases ?? []) {
        if (!alias?.aliasNuid || !alias?.targetNuid) continue;
        world.nuidAliases.set(alias.aliasNuid, { ...alias, targetNuid: remap(alias.targetNuid) });
      }
      for (const c of vault.cards) {
        if (!c || !c.nuid) continue;
        const nuid = remap(c.nuid);
        if (nuid !== c.nuid || c.id !== nuid) {
          c.id = nuid;
          c.nuid = nuid;
        }
        world.cards.set(nuid, c);
      }
      world.links.length = 0;
      for (const l of vault.links ?? []) {
        if (!l) continue;
        const src = remap(l.sourceNuid);
        const dst = remap(l.targetNuid);
        if (src !== l.sourceNuid) l.sourceNuid = src;
        if (dst !== l.targetNuid) l.targetNuid = dst;
        world.links.push(l);
      }
      // Release parsed vault container arrays before reindexing semantics
      vault.cards.length = 0;
      if (Array.isArray(vault.links)) vault.links.length = 0;
      world.epistemicEvents.length = 0;
      for (const ev of vault.epistemicEvents ?? []) {
        if (!ev) continue;
        world.epistemicEvents.push({
          ...ev,
          subjectNuid: remap(ev.subjectNuid),
          observerNuid: remap(ev.observerNuid),
        });
      }
      world.memories.length = 0;
      for (const mem of vault.memories ?? []) world.memories.push(mem);
      world.whispers.clear();
      for (const dId of vault.dismissedWhisperIds ?? []) {
        if (dId) {
          world.whispers.set(dId, {
            id: dId,
            message: '[DISMISSED]',
            actor: 'yggdrasil:dismissed-tombstone',
            tick: vault.tick ?? world.tick,
            dismissed: true,
          });
        }
      }
      for (const w of vault.whispers ?? []) {
        if (!w?.id || typeof w.message !== 'string') continue;
        world.whispers.set(w.id, {
          ...w,
          ...(w.targetNuid ? { targetNuid: remap(w.targetNuid) } : {}),
        });
      }
      if (Array.isArray(vault.recentChanges)) {
        world.changes.length = 0;
        for (const chg of vault.recentChanges) {
          if (chg?.changeId) world.changes.push(chg);
        }
      }
      if (typeof vault.tick === 'number') world.tick = vault.tick;
      if (vault.settings) world.settings = vault.settings;
    }

    ensureRootAnchor(world);
    const cartridgesDir = path.join(wsPaths.dir, 'cartridges');
    cartridgeLidsCount = 0;
    if (fs.existsSync(cartridgesDir)) {
      try {
        cartridgeShelf = new SubsystemCartridgeShelf(cartridgesDir, {
          autoBuildL0Index: !security.readOnly,
          maxOpenReaders: maxOpenCartridgeReaders,
        });
        let cartridgeCount = 0;
        let totalFiles = 0;
        let totalSymbols = 0;
        let totalCards = 0;
        let truncatedCount = 0;
        let indexedCount = 0;
        cartridgeShelf.forEachLidHeader((hdr: SubsystemCartridgeLidHeader) => {
          cartridgeCount += 1;
          totalFiles += hdr.fileCount;
          totalSymbols += hdr.symbolCount;
          totalCards += hdr.cardCount;
          if (hdr.indexStatus === 'TRUNCATED') truncatedCount += 1;
          else if (hdr.indexStatus === 'INDEXED') indexedCount += 1;

          const lidNuid = cartridgeLidNuid(hdr.subsystemId);
          const lidSummary = `L1 Cartridge Lid ${hdr.subsystemId}: ${hdr.fileCount} files, ${hdr.symbolCount} symbols, ports(exp=${hdr.exportedKsyms.length}, con=${hdr.consumedKsyms.length}, kcfg=${hdr.kconfigSymbols.length}) [${hdr.indexStatus}]`;
          const covChecked = hdr.symbolsTruncated ? hdr.symbolsKept : hdr.fileCount;
          const covTotal = hdr.symbolsTruncated ? hdr.symbolsSeen : hdr.fileCount;
          world.cards.set(lidNuid, {
            id: lidNuid,
            nuid: lidNuid,
            version: 1,
            title: hdr.subsystemId,
            sig: 'SYS',
            type: 'SYS',
            parentPlaceNuid: CARTRIDGE_KERNEL_ROOT_NUID,
            tags: [`cartridge-lid:${hdr.subsystemId}`, `box:${hdr.subsystemId}`, 'derived-lid'],
            content: lidSummary,
            fields: {
              derived_cartridge_lid: true,
              lid_level: 'L1',
              subsystem_id: hdr.subsystemId,
              scope: hdr.scope,
              file_count: hdr.fileCount,
              symbol_count: hdr.symbolCount,
              card_count: hdr.cardCount,
              link_count: hdr.linkCount,
              public_card_count: hdr.shardCounts.public,
              guild_card_count: hdr.shardCounts.guild,
              rom_build_id: hdr.romBuildIdentity,
              l0_pointer: `${cartridgeShelf!.l0IndexPath}#${hdr.subsystemId}`,
              folder_count: hdr.folders.length,
              exported_ksyms_count: hdr.exportedKsyms.length,
              consumed_ksyms_count: hdr.consumedKsyms.length,
              kconfig_count: hdr.kconfigSymbols.length,
              syscalls_count: hdr.syscalls.length,
              uapi_endpoints_count: hdr.uapiEndpoints.length,
              ops_tables_count: hdr.opsTables.length,
              indexStatus: hdr.indexStatus,
              ...(hdr.symbolsTruncated
                ? {
                    symbolsTruncated: true,
                    symbolsKept: hdr.symbolsKept,
                    symbolsSeen: hdr.symbolsSeen,
                  }
                : {}),
              ...(hdr.consumedKsymsTruncated
                ? {
                    consumedKsymsTruncated: true,
                    consumedKsymsKept: hdr.consumedKsymsKept,
                    consumedKsymsSeen: hdr.consumedKsymsSeen,
                  }
                : {}),
              ...(hdr.seamsTruncated
                ? {
                    seamsTruncated: true,
                    seamsKept: hdr.seamsKept,
                    seamsSeen: hdr.seamsSeen,
                  }
                : {}),
              summary: lidSummary,
            },
            boundary: {
              state: 'open',
              ...defaultPermsForBoundaryState('open'),
              clearance: 'public',
              summaryDigest: lidSummary.slice(0, 220),
              indexStatus: hdr.indexStatus,
              coverage: { checked: covChecked, total: covTotal },
            },
          });
        });
        if (cartridgeCount > 0) {
          const rootIndexStatus = truncatedCount > 0 ? 'TRUNCATED' : 'INDEXED';
          const rootSummary = `Kernel Cartridge Shelf (L0): ${cartridgeCount} subsystem(s), ${totalFiles} file(s), ${totalSymbols} symbol(s) [${rootIndexStatus}]`;
          world.cards.set(CARTRIDGE_KERNEL_ROOT_NUID, {
            id: CARTRIDGE_KERNEL_ROOT_NUID,
            nuid: CARTRIDGE_KERNEL_ROOT_NUID,
            version: 1,
            title: 'Kernel Cartridge Shelf (L0)',
            sig: 'SYS',
            type: 'SYS',
            parentPlaceNuid: ROOT_ANCHOR_NUID,
            tags: ['cartridge-lid:root', 'box:kernel', 'derived-lid'],
            content: rootSummary,
            fields: {
              derived_cartridge_lid: true,
              lid_level: 'L0',
              cartridge_count: cartridgeCount,
              total_files: totalFiles,
              total_symbols: totalSymbols,
              total_cards: totalCards,
              truncated_cartridge_count: truncatedCount,
              l0_index_path: cartridgeShelf.l0IndexPath,
              indexStatus: rootIndexStatus,
              summary: rootSummary,
            },
            boundary: {
              state: 'open',
              ...defaultPermsForBoundaryState('open'),
              clearance: 'public',
              summaryDigest: rootSummary.slice(0, 220),
              indexStatus: rootIndexStatus,
              coverage: { checked: indexedCount, total: cartridgeCount },
            },
          });
          cartridgeLidsCount = cartridgeCount;
        }
      } catch {
        // non-fatal cartridge Lid hydration failure
      }
    }
    colanderPager.hydrateStubsFromDisk(new Set(world.cards.keys()));
    nuidSeq = Math.max(
      world.cards.size + colanderPager.getColdCardCount() + 1,
      colanderPager.getMaxFallbackNuidSeq() + 1,
    );
    vorIngestSeq = world.cards.size + colanderPager.getColdCardCount();
    lastPersistedLinkCount = world.links.length;
    lastPersistedChangeIdx = world.changes.length;
    if (world.cards.size > 4000) {
      semanticIndexSeeded = false;
      lastSemanticLexiconHydrated = false;
      lastSemanticShadowEnabled = null;
      lastSemanticChangeIdx = 0;
    } else {
      reindexSemantics();
    }
    return manifest;
  }

  let lastPersistedLinkCount = 0;
  let lastPersistedChangeIdx = 0;
  loadWorkspaceDiskState(activeWorkspaceId);

  const BULK_MAX_HOT_CARDS = Math.max(16, Math.trunc(options.bulkMaxHotCards ?? 250));

  function archiveAndTrimPersistedChanges(world: ReturnType<typeof engine.store.getWorld>): void {
    if (security.readOnly || bulkIngestDepth <= 0 || world.changes.length <= 128) return;
    const persistableCount = Math.min(lastPersistedChangeIdx, world.changes.length - 64);
    if (persistableCount <= 0) return;
    const BATCH_SIZE = 16;
    for (let i = 0; i < persistableCount; i += BATCH_SIZE) {
      const end = Math.min(i + BATCH_SIZE, persistableCount);
      const batch = world.changes.slice(i, end);
      appendVaultWalDelta(wsPaths.walPath, {
        type: 'changes_spill',
        count: batch.length,
        firstSeq: batch[0]?.seq ?? null,
        lastSeq: batch[batch.length - 1]?.seq ?? null,
        records: batch,
      });
    }
    world.changes.splice(0, persistableCount);
    lastPersistedChangeIdx = Math.max(0, lastPersistedChangeIdx - persistableCount);
    if (lastSemanticChangeIdx < persistableCount) {
      semanticIndexSeeded = false;
      lastSemanticChangeIdx = 0;
    } else {
      lastSemanticChangeIdx -= persistableCount;
    }
  }

  function evictColdCardsDuringBulk(world: ReturnType<typeof engine.store.getWorld>): void {
    colanderPager.pruneStubsForHotCards(world.cards);
    if (bulkIngestDepth <= 0 || world.cards.size <= BULK_MAX_HOT_CARDS) return;
    const res = colanderPager.evictToHelheim(engine, {
      maxHotCards: BULK_MAX_HOT_CARDS,
    });
    if (res.evictedCount <= 0) return;
    if (bulkTitleCache) {
      for (const [k, c] of bulkTitleCache) {
        if (!world.cards.has(c.nuid)) bulkTitleCache.delete(k);
      }
    }
    for (const nuid of spilledBodySigByNuid.keys()) {
      if (!world.cards.has(nuid)) spilledBodySigByNuid.delete(nuid);
    }
    journal.spillToDisk('default', 64);
  }

  function flushVaultToDisk(options: { readonly intermediate: boolean }): void {
    if (security.readOnly) return;
    fs.mkdirSync(wsPaths.dir, { recursive: true });
    const world = engine.store.getWorld('default');
    for (const card of world.cards.values()) {
      if (!card || card.deleted || isDerivedCartridgeCard(card)) continue;
      if (typeof card.content === 'string' && card.content.length >= blobStore.thresholdChars) {
        const sig = `${card.version ?? 0}:${card.content.length}`;
        if (spilledBodySigByNuid.get(card.nuid) !== sig) {
          blobStore.spillIfChanged(card.nuid, card.content, { cacheInLru: false });
          spilledBodySigByNuid.set(card.nuid, sig);
        }
      }
    }
    if (!options.intermediate && blobStore.getStats().staleEntries > 200) {
      blobStore.compact();
    }
    if (options.intermediate && fs.existsSync(wsPaths.vaultPath)) {
      const changedNuids = new Set<string>();
      const deletedNuids: string[] = [];
      for (let ci = lastPersistedChangeIdx; ci < world.changes.length; ci += 1) {
        const chg = world.changes[ci];
        if (!chg) continue;
        for (const cd of chg.cardDiffs ?? []) {
          if (!cd?.nuid) continue;
          const cur = world.cards.get(cd.nuid);
          if (cur && !cur.deleted) {
            changedNuids.add(cd.nuid);
          } else if (!colanderPager.hasColdStub(cd.nuid)) {
            deletedNuids.push(cd.nuid);
          }
        }
        for (const fd of chg.fieldDiffs ?? []) {
          if (fd?.nuid) changedNuids.add(fd.nuid);
        }
        for (const retired of chg.retiredNuids ?? []) {
          if (retired) deletedNuids.push(retired);
        }
      }
      const changedCards: CoreCardRecord[] = [];
      for (const nuid of changedNuids) {
        const c = world.cards.get(nuid);
        if (c && !c.deleted) changedCards.push(c);
      }
      const addedLinks = lastPersistedLinkCount <= world.links.length
        ? world.links.slice(lastPersistedLinkCount)
        : world.links;
      saveWorldVaultToDisk(wsPaths.vaultPath, world, {
        coldStreamer: colanderPager,
        walPath: wsPaths.walPath,
        incrementalDelta: {
          changedCards,
          deletedNuids,
          addedLinks,
          tick: world.tick,
        },
      });
      evictColdCardsDuringBulk(world);
      lastPersistedLinkCount = world.links.length;
      lastPersistedChangeIdx = world.changes.length;
      archiveAndTrimPersistedChanges(world);
      return;
    }
    evictColdCardsDuringBulk(world);
    saveWorldVaultToDisk(wsPaths.vaultPath, world, {
      coldStreamer: colanderPager,
      walPath: wsPaths.walPath,
      skipContentHash: options.intermediate || world.cards.size > 500 || colanderPager.getColdCardCount() > 0,
    });
    lastPersistedLinkCount = world.links.length;
    lastPersistedChangeIdx = world.changes.length;
    if (options.intermediate) {
      archiveAndTrimPersistedChanges(world);
      return;
    }
    if (journal.getSpilledCount('default') > 0) {
      journal.spillToDisk('default', 0);
    }
    const cortexSnap = situationalCortex.exportSnapshot();
    const cortexHash = createHash('sha256').update(JSON.stringify(cortexSnap)).digest('hex');
    if (cortexHash !== lastCortexSaveHash || !fs.existsSync(wsPaths.cortexPath)) {
      saveSituationalCortexSnapshot(wsPaths.cortexPath, cortexSnap);
      lastCortexSaveHash = cortexHash;
    }
    if (lexiconHydrated) {
      const lexSnap = getDefaultYggdrasilLexicon().exportSnapshot();
      const lexHash = createHash('sha256').update(JSON.stringify(lexSnap)).digest('hex');
      if (lexHash !== lastLexiconSaveHash || !fs.existsSync(wsPaths.lexiconPath)) {
        saveYggdrasilLexiconToDisk(wsPaths.lexiconPath, lexSnap);
        lastLexiconSaveHash = lexHash;
      }
    }
    saveOrganControlState(organStatePath(), {
      echoCooling: echoCooling.getSnapshot(),
      behavioralControl: behavioralControlState,
    });
    if (narratorReadingStore.size > 0 || fs.existsSync(narratorSidecarPath())) {
      saveNarratorReadingSidecar(narratorSidecarPath(), narratorReadingStore.exportSnapshot());
    }
    manifest = { ...manifest, updatedAt: new Date().toISOString() };
    saveWorkspaceManifest(wsPaths.manifestPath, manifest);
  }

  function persistVault(): void {
    if (security.readOnly) return;
    if (bulkIngestDepth > 0) {
      bulkPendingPersist = true;
      bulkPendingOps += 1;
      const hotCount = engine.store.getWorld('default').cards.size;
      if ((bulkChunkSize > 0 && bulkPendingOps % bulkChunkSize === 0) || hotCount >= BULK_MAX_HOT_CARDS * 2) {
        flushVaultToDisk({ intermediate: true });
      }
      return;
    }
    flushVaultToDisk({ intermediate: false });
  }

  const indexBulkCard = (cache: Map<string, CoreCardRecord>, card: CoreCardRecord): void => {
    if (card.title) cache.set(toAsciiLowerKey(card.title), card);
    const fp = card.fields?.file_path;
    if (typeof fp === 'string' && fp.trim()) {
      cache.set(toAsciiLowerKey(fp.replace(/\\/g, '/').replace(/^\.\//, '')), card);
    }
    const sf = card.fields?.source_file;
    if (typeof sf === 'string' && sf.trim()) {
      cache.set(toAsciiLowerKey(sf.replace(/\\/g, '/').replace(/^\.\//, '')), card);
    }
  };

  function clearAutoBulkTimer(): void {
    if (autoBulkTimer !== null) {
      clearTimeout(autoBulkTimer);
      autoBulkTimer = null;
    }
  }

  function beginBulkIngest(options?: {
    readonly chunkSize?: number;
    readonly singleBatch?: boolean;
    readonly origin?: 'explicit' | 'defer' | 'auto';
  }): void {
    if (security.readOnly) return;
    if (options?.singleBatch && bulkIngestDepth > 0) {
      if (options.chunkSize && options.chunkSize > 0 && bulkChunkSize === 0) {
        bulkChunkSize = Math.max(1, Math.trunc(options.chunkSize));
      }
      if (options.origin === 'explicit') bulkOrigin = 'explicit';
      return;
    }
    bulkIngestDepth += 1;
    if (options?.chunkSize && options.chunkSize > 0) {
      bulkChunkSize = Math.max(1, Math.trunc(options.chunkSize));
    } else if (bulkChunkSize === 0) {
      bulkChunkSize = DEFAULT_BULK_CHUNK_SIZE;
    }
    if (bulkIngestDepth === 1) {
      bulkOrigin = options?.origin ?? 'explicit';
      const world = engine.store.getWorld('default');
      bulkTitleCache = new Map<string, CoreCardRecord>();
      for (const c of world.cards.values()) {
        if (!c || c.deleted) continue;
        indexBulkCard(bulkTitleCache, c);
      }
      bulkLinkKeys = new Set<string>();
      for (const l of world.links) {
        if (!l) continue;
        bulkLinkKeys.add(`${l.sourceNuid}|${l.relationshipType}|${l.targetNuid}`);
      }
    }
  }

  function noteBulkCardCreated(card: CoreCardRecord): void {
    if (bulkIngestDepth <= 0 || !bulkTitleCache || !card || card.deleted) return;
    indexBulkCard(bulkTitleCache, card);
  }

  function endBulkIngest(options?: { readonly flush?: boolean }): { flushed: boolean; pendingOps: number } {
    clearAutoBulkTimer();
    bulkIngestDepth = Math.max(0, bulkIngestDepth - 1);
    if (bulkIngestDepth > 0) {
      return { flushed: false, pendingOps: bulkPendingOps };
    }
    const pendingOps = bulkPendingOps;
    const shouldFlush = options?.flush !== false;
    if (shouldFlush) {
      if (bulkPendingReindex) {
        runReindexSemanticsNow();
        bulkPendingReindex = false;
      }
      if (bulkPendingPersist) {
        flushVaultToDisk({ intermediate: false });
        bulkPendingPersist = false;
      }
    }
    bulkTitleCache = null;
    bulkLinkKeys = null;
    bulkPendingOps = 0;
    bulkChunkSize = 0;
    bulkOrigin = null;
    autoBulkCallCount = 0;
    return { flushed: shouldFlush && pendingOps > 0, pendingOps };
  }

  function flushPendingBulkWrites(): { flushed: boolean; pendingOps: number } {
    clearAutoBulkTimer();
    if (bulkIngestDepth === 0 && !bulkPendingPersist && !bulkPendingReindex) {
      return { flushed: false, pendingOps: 0 };
    }
    if (bulkIngestDepth > 1) {
      bulkIngestDepth = 1;
    }
    if (bulkIngestDepth === 1) {
      return endBulkIngest({ flush: true });
    }
    const pendingOps = bulkPendingOps;
    if (bulkPendingReindex) {
      runReindexSemanticsNow();
      bulkPendingReindex = false;
    }
    if (bulkPendingPersist) {
      flushVaultToDisk({ intermediate: false });
      bulkPendingPersist = false;
    }
    bulkPendingOps = 0;
    bulkOrigin = null;
    autoBulkCallCount = 0;
    return { flushed: pendingOps > 0, pendingOps };
  }

  function ensureSemanticIndexFresh(): void {
    if (bulkPendingReindex) {
      runReindexSemanticsNow();
      bulkPendingReindex = false;
    }
  }

  function prepareAutoBulkIngest(): boolean {
    if (security.readOnly) return false;
    if (bulkIngestDepth > 0) return true;
    const now = Date.now();
    if (lastDefaultIngestAtMs > 0 && now - lastDefaultIngestAtMs <= DEFAULT_AUTO_BULK_WINDOW_MS) {
      beginBulkIngest({ chunkSize: DEFAULT_BULK_CHUNK_SIZE, singleBatch: true, origin: 'auto' });
      autoBulkCallCount = 0;
      return true;
    }
    return false;
  }

  function completeAutoBulkIngestStep(): boolean {
    lastDefaultIngestAtMs = Date.now();
    if (bulkIngestDepth <= 0 || bulkOrigin !== 'auto') return false;
    autoBulkCallCount += 1;
    if (autoBulkCallCount >= DEFAULT_AUTO_BULK_MAX_CALLS) {
      flushPendingBulkWrites();
      return true;
    }
    clearAutoBulkTimer();
    autoBulkTimer = setTimeout(() => {
      autoBulkTimer = null;
      if (bulkOrigin === 'auto' && !sessionClosed) {
        try {
          flushPendingBulkWrites();
        } catch {
          // keep pending state intact on background flush failure
        }
      }
    }, DEFAULT_AUTO_BULK_IDLE_MS);
    autoBulkTimer.unref?.();
    return false;
  }

  function noteDefaultIngestCompleted(): void {
    lastDefaultIngestAtMs = Date.now();
  }

  function touchHotCartridge(nuid: string, subsystemId: string): void {
    cartridgeHotLru.delete(nuid);
    cartridgeHotLru.set(nuid, subsystemId);
  }

  function removeDerivedLinksForNuids(world: CoreWorldState, evictedNuids: ReadonlySet<string>): boolean {
    if (evictedNuids.size === 0 || world.links.length === 0) return false;
    let writeIdx = 0;
    let removedAny = false;
    for (let i = 0; i < world.links.length; i += 1) {
      const l = world.links[i];
      if (l && isDerivedCartridgeLink(l) && (evictedNuids.has(l.sourceNuid) || evictedNuids.has(l.targetNuid))) {
        removedAny = true;
        continue;
      }
      world.links[writeIdx] = l;
      writeIdx += 1;
    }
    if (removedAny) world.links.length = writeIdx;
    return removedAny;
  }

  function evictHotCartridgeCardsIfNeeded(world: CoreWorldState, protectNuids: ReadonlySet<string>): void {
    if (cartridgeHotLru.size <= maxHotCartridgeCards) return;
    const evictedNuids = new Set<string>();
    for (const [nuid] of Array.from(cartridgeHotLru.entries())) {
      if (cartridgeHotLru.size <= maxHotCartridgeCards) break;
      if (protectNuids.has(nuid)) continue;
      cartridgeHotLru.delete(nuid);
      cartridgeContainmentLinks.delete(nuid);
      const existing = world.cards.get(nuid);
      if (
        existing &&
        isDerivedCartridgeCard(existing) &&
        existing.fields?.derived_cartridge_lid !== true
      ) {
        world.cards.delete(nuid);
        semanticIndex.remove(nuid);
        evictedNuids.add(nuid);
        cartridgeEvictedCount += 1;
      }
    }
    if (evictedNuids.size > 0) {
      removeDerivedLinksForNuids(world, evictedNuids);
      bumpWorldAdjacencyEpoch(world);
    }
  }

  function ensureDerivedContainmentLink(world: CoreWorldState, parentNuid: string, childNuid: string): void {
    if (!parentNuid || !childNuid || parentNuid === childNuid) return;
    const linkId = `cartridge-link:${parentNuid}->${childNuid}`;
    const existingList = cartridgeContainmentLinks.get(childNuid);
    if (existingList && existingList.includes(linkId)) {
      if (world.links.some((l) => l && l.id === linkId)) return;
    }
    if (!world.links.some((l) => l && l.id === linkId)) {
      world.links.push({
        id: linkId,
        sourceNuid: parentNuid,
        targetNuid: childNuid,
        relationshipType: 'contains_place',
        direction: 'forward',
        axis: 'spatial',
        weightMilli: 1000,
        isBidirectional: false,
      });
    }
    if (existingList) {
      if (!existingList.includes(linkId)) existingList.push(linkId);
    } else {
      cartridgeContainmentLinks.set(childNuid, [linkId]);
    }
  }

  function pageInCartridgeCard(
    world: CoreWorldState,
    subsystemId: string,
    rawCard: CoreCardRecord,
    role: ObserverRole,
    fetchParentFile: boolean,
    justPagedIn: Set<string>,
  ): CoreCardRecord | null {
    if (cartridgeConsole.delta.isDeleted(rawCard.nuid)) return null;
    const base = cartridgeConsole.delta.getCard(rawCard.nuid) ?? rawCard;
    if (base.deleted) return null;

    const existing = world.cards.get(base.nuid);
    if (existing && !isDerivedCartridgeCard(existing)) {
      return existing;
    }

    const lidNuid = cartridgeLidNuid(subsystemId);
    const sigUpper = String(base.sig || base.type || '').trim().toUpperCase();
    const rawParent = typeof base.parentPlaceNuid === 'string' ? base.parentPlaceNuid.trim() : '';
    let resolvedParent = rawParent;
    if (sigUpper === 'MOD' || !resolvedParent || resolvedParent === ROOT_ANCHOR_NUID) {
      resolvedParent = lidNuid;
    } else if (
      resolvedParent !== lidNuid &&
      !world.cards.has(resolvedParent) &&
      fetchParentFile &&
      cartridgeShelf
    ) {
      const keepReaderMounted = world.cards.size < LARGE_VAULT_CARD_THRESHOLD;
      const parentRaw = cartridgeShelf.readCardFromSubsystem(subsystemId, resolvedParent, role, {
        autoMount: keepReaderMounted,
        releaseAfterRead: !keepReaderMounted,
      });
      if (parentRaw) {
        pageInCartridgeCard(world, subsystemId, parentRaw, role, false, justPagedIn);
      } else {
        resolvedParent = lidNuid;
      }
    }

    const cartTag = `cartridge:${subsystemId}`;
    const tags = Array.isArray(base.tags) ? [...base.tags] : [];
    if (!tags.includes(cartTag)) tags.push(cartTag);

    const materialized: CoreCardRecord = {
      ...base,
      parentPlaceNuid: resolvedParent,
      tags,
      fields: {
        ...(base.fields ?? {}),
        cartridge_subsystem_id: subsystemId,
        cartridge_rom_readonly: true,
        cartridge_answer_label: 'Lid-routed, Box-confirmed',
        cartridge_partial_graph: true,
      },
    };
    world.cards.set(materialized.nuid, materialized);
    touchHotCartridge(materialized.nuid, subsystemId);
    justPagedIn.add(materialized.nuid);
    if (resolvedParent && world.cards.has(resolvedParent)) {
      ensureDerivedContainmentLink(world, resolvedParent, materialized.nuid);
    }
    bumpWorldAdjacencyEpoch(world);
    return materialized;
  }

  const L0_SEARCH_STOPWORDS = new Set<string>([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'where', 'when',
    'how', 'who', 'does', 'into', 'about', 'find', 'show', 'search', 'function',
    'file', 'card', 'code', 'in', 'of', 'to', 'on', 'at', 'by', 'is', 'are',
    'was', 'be', 'or', 'as', 'an', 'it', 'all', 'get', 'set',
  ]);

  function isEdgePunctChar(ch: number): boolean {
    return (
      ch === 40 || ch === 41 || // ( )
      ch === 44 || ch === 59 || // , ;
      ch === 63 || ch === 33 || // ? !
      ch === 39 || ch === 34 || ch === 96 || // ' " `
      ch === 91 || ch === 93 || // [ ]
      ch === 123 || ch === 125 // { }
    );
  }

  function cleanL0EdgePunct(raw: string): string {
    let start = 0;
    let end = raw.length;
    while (start < end && isEdgePunctChar(raw.charCodeAt(start))) start += 1;
    while (end > start && isEdgePunctChar(raw.charCodeAt(end - 1))) end -= 1;
    return raw.slice(start, end);
  }

  function isIdentStart(ch: number): boolean {
    return (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95;
  }

  function isIdentPart(ch: number): boolean {
    return isIdentStart(ch) || (ch >= 48 && ch <= 57);
  }

  function hasWhitespace(str: string): boolean {
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) return true;
    }
    return false;
  }

  function extractCartridgeL0SearchTerms(
    rawQuery: string,
    exact: boolean,
    queryTokens?: readonly string[],
  ): string[] {
    const MAX_TERMS = 6;
    let trimmed = String(rawQuery ?? '').trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      trimmed = trimmed.slice(1, -1).trim();
    }
    const out: string[] = [];
    const seen = new Set<string>();
    const pushTerm = (term: string, checkStopword: boolean): void => {
      if (out.length >= MAX_TERMS) return;
      const t = term.trim();
      if (!t) return;
      if (checkStopword && (t.length < 2 || L0_SEARCH_STOPWORDS.has(toAsciiLowerKey(t)))) return;
      if (seen.has(t)) return;
      seen.add(t);
      out.push(t);
    };

    const hasExplicitTokens = Array.isArray(queryTokens) && queryTokens.length > 0;
    if (trimmed && !hasWhitespace(trimmed) && !hasExplicitTokens) {
      pushTerm(trimmed, false);
      const cleaned = cleanL0EdgePunct(trimmed);
      if (cleaned && cleaned !== trimmed) pushTerm(cleaned, false);
      return out;
    }

    if (trimmed) pushTerm(trimmed, false);
    if (!exact) {
      if (hasExplicitTokens) {
        for (const qt of queryTokens!) {
          const cleaned = cleanL0EdgePunct(String(qt ?? '').trim());
          pushTerm(cleaned, true);
          if (out.length >= MAX_TERMS) break;
        }
      }
      if (trimmed && out.length < MAX_TERMS) {
        // Whitespace-delimited chunks (preserving /, ., _, -, ::)
        let i = 0;
        while (i < trimmed.length && out.length < MAX_TERMS) {
          while (i < trimmed.length) {
            const ch = trimmed.charCodeAt(i);
            if (ch !== 32 && ch !== 9 && ch !== 10 && ch !== 13) break;
            i += 1;
          }
          const start = i;
          while (i < trimmed.length) {
            const ch = trimmed.charCodeAt(i);
            if (ch === 32 || ch === 9 || ch === 10 || ch === 13) break;
            i += 1;
          }
          if (i > start) {
            const cleaned = cleanL0EdgePunct(trimmed.slice(start, i));
            pushTerm(cleaned, true);
          }
        }
      }
      if (trimmed && out.length < MAX_TERMS) {
        // Single-pass identifier token extraction
        let i = 0;
        while (i < trimmed.length && out.length < MAX_TERMS) {
          if (!isIdentStart(trimmed.charCodeAt(i))) {
            i += 1;
            continue;
          }
          const start = i;
          i += 1;
          while (i < trimmed.length && isIdentPart(trimmed.charCodeAt(i))) i += 1;
          pushTerm(trimmed.slice(start, i), true);
        }
      }
    }
    return out;
  }

  function searchCartridgeShelfL0(
    query: string,
    observer: string,
    role: ObserverRole,
    searchOptions?: {
      readonly maxHits?: number;
      readonly exact?: boolean;
      readonly queryTokens?: readonly string[];
    },
  ): CartridgeL0SearchResult {
    if (!cartridgeShelf || bulkIngestDepth > 0) {
      return {
        hits: [],
        usedL0Index: false,
        indexStatus: 'UNINDEXED',
        truncatedCartridges: [],
        openedCartridges: [],
      };
    }

    const terms = extractCartridgeL0SearchTerms(
      query,
      Boolean(searchOptions?.exact),
      searchOptions?.queryTokens,
    );
    if (terms.length === 0) {
      return {
        hits: [],
        usedL0Index: false,
        indexStatus: 'UNINDEXED',
        truncatedCartridges: [],
        openedCartridges: [],
      };
    }

    const maxHits = Math.max(
      1,
      Math.min(searchOptions?.maxHits ?? 8, Math.max(1, maxHotCartridgeCards)),
    );
    const world = engine.store.getWorld('default');
    const isLargeVault = world.cards.size >= LARGE_VAULT_CARD_THRESHOLD;
    if (isLargeVault) {
      cartridgeShelf.unmountAllReaders();
    }
    const ctx = { observer, role, actingForCreator: role === 'creator' };
    const authorUnfiltered = isAuthorUnfilteredRole(ctx);
    let lazyEpIdx: EpistemicWorldIndex | undefined;
    const getEpIdx = (): EpistemicWorldIndex | undefined => {
      if (authorUnfiltered) return undefined;
      if (!lazyEpIdx) lazyEpIdx = buildEpistemicWorldIndex(world);
      return lazyEpIdx;
    };
    const statusRank = (s: ShelfL0IndexStatus): number =>
      s === 'TRUNCATED' ? 2 : s === 'INDEXED' ? 1 : 0;

    let usedL0Index = false;
    let indexStatus: ShelfL0IndexStatus = 'UNINDEXED';
    const truncatedSet = new Set<string>();
    const openedSet = new Set<string>();
    const seenNuids = new Set<string>();
    const justPagedIn = new Set<string>();
    const hits: CartridgeL0SearchHit[] = [];

    for (const term of terms) {
      if (hits.length >= maxHits) break;
      const shelfRes = cartridgeShelf.resolveRefInShelf(term, {
        role,
        autoMount: false,
        releaseAfterRead: true,
        maxCandidates: maxHits - hits.length,
      });
      if (shelfRes.usedL0Index) usedL0Index = true;
      if (statusRank(shelfRes.indexStatus) > statusRank(indexStatus)) {
        indexStatus = shelfRes.indexStatus;
      }
      for (const tc of shelfRes.truncatedCartridges) truncatedSet.add(tc);
      for (const oc of shelfRes.openedCartridges) openedSet.add(oc);

      for (const hit of shelfRes.hits) {
        if (hits.length >= maxHits) break;
        if (seenNuids.has(hit.nuid)) continue;
        const existing = world.cards.get(hit.nuid);
        if (existing && !isDerivedCartridgeCard(existing)) continue;
        const materialized = pageInCartridgeCard(world, hit.subsystemId, hit.card, role, false, justPagedIn);
        if (!materialized) continue;
        const vis = filterCardForObserver(world, materialized, ctx, getEpIdx());
        if (!vis) continue;
        seenNuids.add(vis.nuid);
        hits.push({
          card: vis,
          subsystemId: hit.subsystemId,
          filePath: hit.filePath,
          matchedBy: shelfRes.matchedBy === 'none' ? 'symbol_exact' : shelfRes.matchedBy,
          answerLabel: 'Lid-routed, Box-confirmed',
        });
      }
    }

    if (justPagedIn.size > 0) {
      evictHotCartridgeCardsIfNeeded(world, justPagedIn);
    }
    if (isLargeVault) {
      cartridgeShelf.unmountAllReaders();
    }

    const trimmedQuery = String(query ?? '').trim();
    const normQueryPath = normalizeRepoPath(trimmedQuery);
    const isExactFullMatch = (h: CartridgeL0SearchHit): boolean =>
      h.card.title === trimmedQuery ||
      h.card.fields?.symbol_name === trimmedQuery ||
      (normQueryPath.length > 0 && h.filePath === normQueryPath);

    hits.sort((a, b) => {
      const ea = isExactFullMatch(a) ? 0 : 1;
      const eb = isExactFullMatch(b) ? 0 : 1;
      return (
        (ea - eb) ||
        compareCodeUnit(a.card.nuid, b.card.nuid) ||
        compareCodeUnit(a.subsystemId, b.subsystemId)
      );
    });

    return {
      hits,
      usedL0Index,
      indexStatus,
      truncatedCartridges: Array.from(truncatedSet).sort(compareCodeUnit),
      openedCartridges: Array.from(openedSet).sort(compareCodeUnit),
    };
  }

  function resolveVisibleCardRefDetailed(
    ref: string,
    observer: string,
    role: ObserverRole,
    options?: KvasirResolveOptions,
  ): KvasirResolutionResult {
    const world = engine.store.getWorld('default');
    const ctx = { observer, role, actingForCreator: role === 'creator' };
    const first = kvasirResolveCardRef(world, ref, ctx, options);
    if (
      first.ok &&
      isDerivedCartridgeCard(first.card) &&
      first.card.fields?.derived_cartridge_lid !== true
    ) {
      const subId =
        typeof first.card.fields?.cartridge_subsystem_id === 'string'
          ? first.card.fields.cartridge_subsystem_id
          : '';
      if (subId) touchHotCartridge(first.card.nuid, subId);
      if (
        first.matchedBy !== 'nuid' &&
        first.matchedBy !== 'nuid_alias' &&
        cartridgeShelf &&
        bulkIngestDepth === 0
      ) {
        const keepReaderMounted = world.cards.size < LARGE_VAULT_CARD_THRESHOLD;
        const shelfCheck = cartridgeShelf.resolveRefInShelf(ref, {
          role,
          autoMount: keepReaderMounted,
          releaseAfterRead: !keepReaderMounted,
          maxCandidates: Math.max(2, options?.maxCandidates ?? 8),
        });
        const missingHits = shelfCheck.hits.filter((h) => !world.cards.has(h.nuid));
        if (missingHits.length > 0) {
          const justPagedIn = new Set<string>([first.card.nuid]);
          for (const h of missingHits) {
            pageInCartridgeCard(world, h.subsystemId, h.card, role, false, justPagedIn);
          }
          evictHotCartridgeCardsIfNeeded(world, justPagedIn);
          return kvasirResolveCardRef(world, ref, ctx, options);
        }
      }
      return first;
    }
    if (
      isKvasirRefFailure(first) &&
      first.error === 'not_found_or_inaccessible' &&
      colanderPager.getColdCardCount() > 0
    ) {
      const restored = colanderPager.pageInFromHelheim(engine, ref, {
        worldId: 'default',
        maxRestore: 4,
        includeOneHopNeighbors: true,
      });
      if (restored.restoredNuids.length > 0) {
        for (const nuid of restored.restoredNuids) {
          const c = world.cards.get(nuid);
          if (!c || c.deleted) continue;
          const bState = c.boundary?.state ?? 'open';
          const clearance = c.boundary?.clearance ?? 'public';
          if (
            bState !== 'sealed' &&
            bState !== 'isolated' &&
            clearance !== 'author-only' &&
            clearance !== 'hidden' &&
            !isCardHeimdallBoundaryRestricted(world, c)
          ) {
            semanticIndex.upsert(c.nuid, c.title, `${getCardSummary(c)} ${String(c.content ?? '').slice(0, 600)}`.trim(), c.tags ?? []);
          }
        }
        return kvasirResolveCardRef(world, ref, ctx, options);
      }
    }
    if (
      isKvasirRefFailure(first) &&
      first.error === 'not_found_or_inaccessible' &&
      cartridgeShelf &&
      bulkIngestDepth === 0
    ) {
      const keepReaderMounted = world.cards.size < LARGE_VAULT_CARD_THRESHOLD;
      const shelfRes = cartridgeShelf.resolveRefInShelf(ref, {
        role,
        autoMount: keepReaderMounted,
        releaseAfterRead: !keepReaderMounted,
        maxCandidates: Math.max(2, options?.maxCandidates ?? 8),
      });
      if (shelfRes.hits.length > 0) {
        const justPagedIn = new Set<string>();
        const fetchParent = shelfRes.hits.length === 1;
        for (const hit of shelfRes.hits) {
          pageInCartridgeCard(world, hit.subsystemId, hit.card, role, fetchParent, justPagedIn);
        }
        if (justPagedIn.size > 0) {
          evictHotCartridgeCardsIfNeeded(world, justPagedIn);
          return kvasirResolveCardRef(world, ref, ctx, options);
        }
      }
    }
    return first;
  }

  function findVisibleCardByRef(ref: string, observer: string, role: ObserverRole): CoreCardRecord | null {
    if (bulkIngestDepth > 0 && bulkTitleCache && role === 'creator') {
      const world = engine.store.getWorld('default');
      const direct = world.cards.get(ref);
      if (direct && !direct.deleted) return direct;
      const normRef = toAsciiLowerKey(ref.replace(/\\/g, '/').replace(/^\.\//, ''));
      const hit = bulkTitleCache.get(normRef) ?? bulkTitleCache.get(toAsciiLowerKey(ref));
      if (hit && !hit.deleted) return world.cards.get(hit.nuid) ?? hit;
      const coldNuid = colanderPager.hasColdStub(ref) ? ref : colanderPager.findColdNuidByTitle(ref);
      if (coldNuid) {
        colanderPager.pageInFromHelheim(engine, [coldNuid], {
          worldId: 'default',
          maxRestore: 1,
          includeOneHopNeighbors: false,
        });
        const restored = world.cards.get(coldNuid);
        if (restored && !restored.deleted) {
          indexBulkCard(bulkTitleCache, restored);
          return restored;
        }
      }
      if (!ref.includes('::')) {
        return null;
      }
    }
    const res = resolveVisibleCardRefDetailed(ref, observer, role);
    return res.ok ? res.card : null;
  }

  function readCardBoxContent(card: CoreCardRecord, observer?: string, role?: ObserverRole): string {
    const world = engine.store.getWorld('default');
    const effRole: ObserverRole = role ?? security.maxRole;
    const effObserver = observer ?? security.defaultObserver;
    const shadowEnabled = Boolean(world.settings.shadowEnabled);
    if (
      !shadowEnabled &&
      (String(card.sig ?? '').toUpperCase() === 'SEX' || isShadowTemplate(card.templateId ?? ''))
    ) {
      return '';
    }
    const liveCard = world.cards.get(card.nuid) ?? card;
    if (effRole !== 'creator') {
      const bState = liveCard.boundary?.state ?? card.boundary?.state ?? 'open';
      const clearance = liveCard.boundary?.clearance ?? card.boundary?.clearance ?? 'public';
      if (
        bState === 'sealed' ||
        bState === 'isolated' ||
        clearance === 'author-only' ||
        clearance === 'hidden' ||
        isCardHeimdallBoundaryRestricted(world, liveCard)
      ) {
        return '';
      }
      if (!filterCardForObserver(world, liveCard, { observer: effObserver, role: effRole, actingForCreator: false })) {
        return '';
      }
    }
    const rawContentRef =
      typeof liveCard.fields?.contentRef === 'string' && liveCard.fields.contentRef.trim().length > 0
        ? liveCard.fields.contentRef.trim()
        : typeof card.fields?.contentRef === 'string' && card.fields.contentRef.trim().length > 0
          ? card.fields.contentRef.trim()
          : '';
    const raw =
      rawContentRef.length > 0
        ? blobStore.readByContentRef(rawContentRef, card.nuid)
        : typeof card.content === 'string' && card.content.trim().length > 0
          ? card.content
          : (blobStore.read(card.nuid) ?? card.content ?? '');
    if (shadowEnabled) return raw;
    return stripShadowBoxText(raw);
  }

  function extractCardLid(
    card: CoreCardRecord,
    observer: string,
    role: ObserverRole,
    lidOptions?: {
      readonly index?: EpistemicWorldIndex;
      readonly candidateLinks?: readonly CoreLinkRecord[];
    },
  ): CognitiveNodeView | null {
    const world = engine.store.getWorld('default');
    return projectCognitiveNodeForObserver(
      world,
      card.nuid,
      {
        observer,
        role,
        actingForCreator: role === 'creator',
      },
      lidOptions,
    );
  }

  function countVisibleTbds(observer: string, role: ObserverRole): number {
    const actingForCreator = role === 'creator';
    const frontier = engine.queries.tbd.frontier({
      worldId: 'default',
      observer,
      role,
      actingForCreator,
    });
    if (Array.isArray(frontier)) return frontier.length;
    if (frontier && typeof frontier === 'object' && Array.isArray((frontier as { items?: unknown[] }).items)) {
      return (frontier as { items: unknown[] }).items.length;
    }
    const visible = engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator });
    let count = 0;
    for (const c of visible) {
      for (const val of Object.values(c.fields ?? {})) {
        if (typeof val === 'string' && val.includes('[TBD')) count += 1;
      }
    }
    return count;
  }

  function allocateNextNuid(title: string, explicitSig?: string): string {
    const world = engine.store.getWorld('default');
    const sig = inferCardSigSafe(title, explicitSig);
    const retired = world.settings.retiredNuids;
    const isTaken = (id: string): boolean =>
      world.cards.has(id) ||
      world.nuidAliases.has(id) ||
      colanderPager.hasColdStub(id) ||
      (Array.isArray(retired) && retired.includes(id));
    for (let i = 0; i < ALCHEMICAL_MARKS.length; i += 1) {
      try {
        const candidate = generateUID({
          world: 'ODIN',
          sigil: sig,
          name: title,
          mark: ALCHEMICAL_MARKS[i],
          creator: 'MCP',
          allowCustomSigils: true,
        });
        if (!isTaken(candidate)) return candidate;
      } catch {
        break;
      }
    }
    let maxExistingSeq = Math.max(0, colanderPager.getMaxFallbackNuidSeq());
    for (const existingNuid of world.cards.keys()) {
      const m = /-N(\d+)-/.exec(existingNuid);
      if (m) {
        const parsed = Number.parseInt(m[1], 10);
        if (parsed > maxExistingSeq) maxExistingSeq = parsed;
      }
    }
    if (nuidSeq <= maxExistingSeq) nuidSeq = maxExistingSeq + 1;
    let fallback = `ODIN-${sig}-N${nuidSeq++}-FE-MCP`;
    while (isTaken(fallback)) {
      fallback = `ODIN-${sig}-N${nuidSeq++}-FE-MCP`;
    }
    return fallback;
  }

  function listWorkspaces(): Array<{ id: string; name: string; active: boolean; dir: string }> {
    const out: Array<{ id: string; name: string; active: boolean; dir: string }> = [
      {
        id: 'default',
        name:
          loadWorkspaceManifest(path.join(dataRootDir, 'odin-default-workspace.json'))?.name ??
          'Default Canon Vault',
        active: activeWorkspaceId === 'default',
        dir: dataRootDir,
      },
    ];
    const wsBase = path.join(dataRootDir, 'workspaces');
    if (fs.existsSync(wsBase)) {
      for (const entry of fs.readdirSync(wsBase, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const p = resolveWorkspacePaths(dataRootDir, entry.name);
        const m = loadWorkspaceManifest(p.manifestPath);
        out.push({
          id: p.id,
          name: m?.name ?? p.id,
          active: activeWorkspaceId === p.id,
          dir: p.dir,
        });
      }
    }
    return out;
  }

  let idleScheduler: IdleSleepScheduler | null = null;
  const envIdleRaw = process.env.ODIN_IDLE_SLEEP_MS;
  const envIdleMs = envIdleRaw !== undefined ? Number(envIdleRaw) : 0;
  const resolvedIdleSleep: IdleSleepOptions = options.idleSleep ?? {
    enabled: Number.isFinite(envIdleMs) && envIdleMs > 0,
    ...(Number.isFinite(envIdleMs) && envIdleMs > 0 ? { idleAfterMs: envIdleMs } : {}),
  };

  function ensureLexiconLoaded(): YggdrasilLexicalGraph {
    if (!lexiconHydrated) {
      try {
        const savedLex = fs.existsSync(wsPaths.lexiconPath)
          ? loadYggdrasilLexiconFromDisk(wsPaths.lexiconPath)
          : null;
        if (savedLex && Array.isArray(savedLex.synsets) && savedLex.synsets.length > 0) {
          resetDefaultYggdrasilLexicon(savedLex);
        } else if (isDefaultYggdrasilLexiconInitialized()) {
          resetDefaultYggdrasilLexicon();
        }
      } catch {
        if (isDefaultYggdrasilLexiconInitialized()) {
          resetDefaultYggdrasilLexicon();
        }
      }
      lexiconHydrated = true;
    }
    return getDefaultYggdrasilLexicon();
  }

  const sessionObj: OdinMcpSession = {
    mode: 'headless',
    dataRootDir,
    security,
    crucible,
    jobs,
    mountedSpecialistOrgans,
    getEngine: () => engine,
    getWorld: () => engine.store.getWorld('default'),
    getWorldId: () => 'default',
    getLexicon: () => ensureLexiconLoaded(),
    isLexiconLoaded: () => lexiconHydrated,
    getGeriFrekiIndex: () => {
      ensureLexiconLoaded();
      if (
        lastSemanticShadowEnabled !== Boolean(engine.store.getWorld('default').settings.shadowEnabled) ||
        !lastSemanticLexiconHydrated
      ) {
        reindexSemantics();
      }
      return semanticIndex;
    },
    getSituationalCortex: () => situationalCortex,
    getEchoCooling: () => echoCooling,
    getBehavioralControlState: () => behavioralControlState,
    setBehavioralControlState(next: DualControlState) {
      behavioralControlState = next;
    },
    getYmirOrgan: () => ymirOrgan,
    getSleipnirRegistry: () => reflexRegistry,
    getRspEngine: () => rspEngine,
    getBeliefLedger: () => beliefLedger,
    getNarratorReadingStore: () => narratorReadingStore,
    getMountedCartridges: () => mountedCartridges,
    getActiveWorkspaceId: () => activeWorkspaceId,
    getWorkspacePaths: () => wsPaths,
    getWorkspaceManifest: () => manifest,
    listWorkspaces,
    switchWorkspace(workspaceId: string) {
      if (security.workspaceLocked) {
        throw new Error('Workspace switching is locked by Heimdall security configuration.');
      }
      flushPendingBulkWrites();
      return loadWorkspaceDiskState(workspaceId);
    },
    allocateNextNuid,
    findVisibleCardByRef,
    resolveVisibleCardRefDetailed,
    readCardBoxContent,
    extractCardLid,
    countVisibleTbds,
    persistVault,
    reindexSemantics,
    beginBulkIngest,
    endBulkIngest,
    flushPendingBulkWrites,
    ensureSemanticIndexFresh,
    prepareAutoBulkIngest,
    completeAutoBulkIngestStep,
    noteDefaultIngestCompleted,
    isBulkIngestActive: () => bulkIngestDepth > 0,
    noteBulkCardCreated,
    getBulkLinkKeys: () => (bulkIngestDepth > 0 && bulkLinkKeys ? bulkLinkKeys : undefined),
    nextVorIngestIndex: () => {
      const idx = vorIngestSeq;
      vorIngestSeq += 1;
      return idx;
    },
    touchActivity: () => idleScheduler?.touchActivity(),
    getIdleSleepStatus: () => idleScheduler!.getStatus(),
    runIdleSleepNow: () => idleScheduler!.runCycleNow('manual'),
    getLastConsolidationReceipt: () => idleScheduler?.getLastConsolidationReceipt() ?? null,
    setLastConsolidationReceipt: (entry) => idleScheduler?.setLastConsolidationReceipt(entry),
    compileWorkspaceRom(): RomCompileReport {
      const world = engine.store.getWorld('default');
      const liveCards = Array.from(world.cards.values()).filter((c) => c && !c.deleted);
      const romDir = path.join(wsPaths.dir, 'rom');
      closeCartridgeConsole();
      const report = compileSealShardedRom(romDir, liveCards, world.links);
      cartridgeConsole = new CartridgeConsole({
        walPath: path.join(romDir, 'delta.wal.jsonl'),
      });
      cartridgeConsole.mountCartridge('primary', romDir, security.maxRole);
      return report;
    },
    getRomStatus(role: ObserverRole) {
      const romDir = path.join(wsPaths.dir, 'rom');
      const hasManifest = fs.existsSync(path.join(romDir, 'manifest.json'));
      if (!hasManifest) {
        return {
          mounted: false,
          romDir,
          openedShards: [] as readonly RomShardName[],
          beaconCount: 0,
          crossingCount: 0,
          deltaCardCount: 0,
        };
      }
      const existingPrimary = cartridgeConsole.getCartridge('primary');
      if (existingPrimary && existingPrimary.role === role) {
        return {
          mounted: true,
          romDir,
          openedShards: existingPrimary.getOpenedShards(),
          beaconCount: existingPrimary.getPinnedLod2Beacons().length,
          crossingCount: existingPrimary.getVisibleCrossings().length,
          deltaCardCount: cartridgeConsole.delta.getDeltaCounts().edits,
        };
      }
      const reader = new SealShardedRomReader(romDir, role);
      try {
        return {
          mounted: Boolean(existingPrimary),
          romDir,
          openedShards: reader.getOpenedShards(),
          beaconCount: reader.getPinnedLod2Beacons().length,
          crossingCount: reader.getVisibleCrossings().length,
          deltaCardCount: cartridgeConsole.delta.getDeltaCounts().edits,
        };
      } finally {
        reader.close();
      }
    },
    getCartridgeConsole: () => cartridgeConsole,
    getCartridgeShelf: () => cartridgeShelf,
    getCartridgeLidsCount: () => cartridgeLidsCount,
    getCartridgeHotCacheStats: () => ({
      hotCardCount: cartridgeHotLru.size,
      maxHotCards: maxHotCartridgeCards,
      mountedReaders: cartridgeShelf?.getOpenReaderCount() ?? 0,
      maxOpenReaders: cartridgeShelf?.getMaxOpenReaders() ?? maxOpenCartridgeReaders,
      evictedCount: cartridgeEvictedCount,
    }),
    searchCartridgeShelfL0,
    queryCartridgeCallers(targetRef, _observer, role, options) {
      if (!cartridgeShelf) return null;
      const world = engine.store.getWorld('default');
      return cartridgeShelf.queryCallers(targetRef, {
        role,
        ...(options?.limit !== undefined ? { limit: options.limit } : {}),
        ...(options?.subsystemIds ? { subsystemIds: options.subsystemIds } : {}),
        ...(options?.allowCallsPreviewFallback !== undefined
          ? { allowCallsPreviewFallback: options.allowCallsPreviewFallback }
          : {}),
        releaseAfterRead: world.cards.size >= LARGE_VAULT_CARD_THRESHOLD,
      });
    },
    queryCartridgeCallLinksForCard(card, _observer, role, directionMode = 'both', limit = 50) {
      const subId =
        typeof card.fields?.cartridge_subsystem_id === 'string'
          ? card.fields.cartridge_subsystem_id.trim()
          : '';
      if (!cartridgeShelf || !subId) {
        return { links: [], hasCallLinkIndex: false, isTruncated: false };
      }
      const hdr = cartridgeShelf.loadLidHeader(subId);
      const isTruncated = hdr?.indexStatus === 'TRUNCATED';
      const res = cartridgeShelf.queryCallLinksForNuid(subId, card.nuid, {
        role,
        directionMode,
        limit,
      });
      return {
        links: res.links,
        hasCallLinkIndex: res.hasCallLinkIndex,
        isTruncated,
      };
    },
    getMyceliumNetwork: () => myceliumNetwork,
    getHelheimPager: () => colanderPager,
    close() {
      if (sessionClosed) return;
      sessionClosed = true;
      clearAutoBulkTimer();
      try {
        flushPendingBulkWrites();
        if (!security.readOnly) {
          journal.spillToDisk('default', 0);
        }
      } finally {
        idleScheduler?.close();
        closeCartridgeConsole();
        jobs.cancelAll();
        lockHandle?.release();
        lockHandle = null;
      }
    },
  };
  idleScheduler = createIdleSleepScheduler(sessionObj, resolvedIdleSleep);
  return sessionObj;
}

export function getDefaultTemplateIdSafe(sig: string): string {
  const tpl = getDefaultTemplateForSig(sig);
  return typeof tpl === 'string' ? tpl : (tpl?.id ?? 'odin-concept');
}
