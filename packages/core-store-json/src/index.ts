// @target: /packages/core-store-json/src/index.ts [new file] | @lang: typescript | @theory: Data-Oriented Execution & Universal Container Persistence
// @intent: Implement the extracted JSON-file persistence adapter (LoreDatabase, per-world database paths, and hash-chained journal persistence) backed by @workspace/core.

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { appendVaultWalDeltas, forEachJsonlLineChunked } from './odrerirBlobStore.js';
import {
  CARD_ENVELOPE_VERSION,
  compactCardForPersistence,
  hydratePersistedCard,
} from './compactCardCodec.js';
import { isDerivedCartridgeCard, isDerivedCartridgeLink } from './subsystemCartridges.js';
import {
  CATALOG_V2,
  InMemoryJournalStore,
  compareCodeUnit,
  createEngine,
  entityIdentityKey,
  evaluateLoreScript,
  nexusUid,
  rebuildWorldProjectionFromJournal,
  resolveSigil,
  stableJsonStringify,
  verifyJournalHashChain,
  type ChangeLogEntry,
  type CoreCardRecord,
  type CoreFieldMeta,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type CoreNuidAliasRecord,
  type CoreWhisperRecord,
  type CoreWorldSettings,
  type CoreWorldState,
  type ContainmentAxis,
  type EdgeDirection,
  type EpistemicEventRecord,
  type EpisodicMemoryRecord,
  type JournalEventEnvelope,
  type JournalVerificationResult,
  type LoreEngineInstance,
  type MimirMemorySnapshot,
  type RegisteredActionRecord,
  type SituationalCortexSnapshot,
  type CortexAuditEvent,
  type YggdrasilLexiconSnapshot,
} from '@workspace/core';

function writeFileAtomicSync(filePath: string, content: string): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w');
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, resolved);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup error
    }
    throw err;
  }
}

function writeCompactWorldSnapshotAtomicSync(filePath: string, snapshot: WorldVaultSnapshot): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let fd: number | null = null;
  const writeArray = (arr: readonly unknown[], batchSize: number) => {
    fs.writeSync(fd as number, '[', null, 'utf8');
    let first = true;
    for (let i = 0; i < arr.length; i += batchSize) {
      const end = Math.min(arr.length, i + batchSize);
      const parts: string[] = [];
      for (let j = i; j < end; j += 1) {
        const s = JSON.stringify(arr[j]);
        if (s !== undefined) parts.push(s);
      }
      if (parts.length > 0) {
        const prefix = first ? '' : ',';
        first = false;
        fs.writeSync(fd as number, `${prefix}${parts.join(',')}`, null, 'utf8');
      }
    }
    fs.writeSync(fd as number, ']', null, 'utf8');
  };
  try {
    fd = fs.openSync(tmpPath, 'w');
    fs.writeSync(
      fd,
      `{"version":${JSON.stringify(snapshot.version)},"savedAt":${JSON.stringify(snapshot.savedAt)},"worldId":${JSON.stringify(snapshot.worldId)},"tick":${JSON.stringify(snapshot.tick)},"settings":${JSON.stringify(snapshot.settings)},"cards":`,
      null,
      'utf8',
    );
    writeArray(snapshot.cards, 64);
    fs.writeSync(fd, ',"links":', null, 'utf8');
    writeArray(snapshot.links, 128);
    fs.writeSync(fd, ',"epistemicEvents":', null, 'utf8');
    writeArray(snapshot.epistemicEvents, 64);
    fs.writeSync(fd, ',"memories":', null, 'utf8');
    writeArray(snapshot.memories, 64);
    fs.writeSync(fd, ',"whispers":', null, 'utf8');
    writeArray(snapshot.whispers, 64);
    if (snapshot.dismissedWhisperIds !== undefined) {
      fs.writeSync(fd, `,"dismissedWhisperIds":${JSON.stringify(snapshot.dismissedWhisperIds)}`, null, 'utf8');
    }
    if (snapshot.recentChanges !== undefined) {
      fs.writeSync(fd, `,"recentChanges":${JSON.stringify(snapshot.recentChanges)}`, null, 'utf8');
    }
    if (snapshot.nuidAliases !== undefined) {
      fs.writeSync(fd, `,"nuidAliases":${JSON.stringify(snapshot.nuidAliases)}`, null, 'utf8');
    }
    if (snapshot.actions !== undefined) {
      fs.writeSync(fd, `,"actions":${JSON.stringify(snapshot.actions)}`, null, 'utf8');
    }
    fs.writeSync(fd, '}', null, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, resolved);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup error
    }
    throw err;
  }
}

function quarantineCorruptJsonSync(resolvedPath: string): void {
  try {
    if (!fs.existsSync(resolvedPath)) return;
    const raw = fs.readFileSync(resolvedPath, 'utf8');
    if (!raw.trim()) return;
    const backup = `${resolvedPath}.corrupt.${Date.now()}`;
    fs.copyFileSync(resolvedPath, backup);
  } catch {
    // ignore backup failure
  }
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export type CreativeDiscipline =
  | 'narrative'
  | 'mechanics'
  | 'worldbuilding'
  | 'encounters'
  | 'assets'
  | 'playtesting'
  | 'other';

export type TaskStatus = 'backlog' | 'in_progress' | 'review' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type TaskSourceOrigin = 'manual' | 'vault_import' | 'unresolved_wikilink' | 'todo_tag' | 'empty_field';

export interface ProjectTaskRecord {
  id: string;
  projectId?: string;
  title: string;
  description?: string;
  completed: boolean;
  status: TaskStatus;
  priority: TaskPriority;
  discipline: CreativeDiscipline;
  milestone?: string;
  targetEntityId?: string | number;
  targetEntityTitle?: string;
  targetChapterId?: string;
  targetChapterTitle?: string;
  targetWordCount?: number;
  currentWordCount?: number;
  sourceOrigin?: TaskSourceOrigin;
  tags?: string[];
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskAutoScanResults {
  unlinkedWikilinks: Array<{ targetName: string; sourceEntryTitle: string; sourceEntryId: number }>;
  incompleteCards: Array<{ entryId: number; title: string; type: string; missingFields: string[] }>;
  markdownTodos: Array<{ text: string; sourceTitle: string; sourceId: number }>;
  suggestedTasks: Partial<ProjectTaskRecord>[];
}

export interface CinematicSceneRecord {
  id: string;
  canvasKey: string;
  title: string;
  description: string;
  nodes: any[];
  edges: any[];
  variables: Record<string, any>;
  entryRefs: number[];
  mediaRefs: string[];
  startNodeId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedManifestRecord {
  id: string;
  title: string;
  description: string;
  icon: string;
  colorTheme?: string;
  isEnabled: boolean;
  type?: 'cinematic' | 'sandbox' | 'ruleset' | 'starter-kit';
  isPremium?: boolean;
  templatePayload?: any;
  version?: string;
  entryCount?: number;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

export interface SetRecord {
  id: number;
  name: string;
  createdAt: string;
}

export interface DeckRecord {
  id: number;
  name: string;
  description: string;
  tags: string[];
  pinnedEntryId: number | null;
  setId: number | null;
  canvasX: number | null;
  canvasY: number | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface EntryRecord {
  id: number;
  title: string;
  body: string;
  color: string;
  x: number;
  y: number;
  width: number | null;
  height: number | null;
  deckId: number | null;
  setId: number | null;
  type: string;
  tags: string[];
  content: string;
  templateId?: string;
  isPinned: boolean;
  deckSlotIndex: number | null;
  sourceEntryId: number | null;
  fields: Record<string, any>;
  fieldMeta?: Record<string, CoreFieldMeta>;
  components?: Record<string, any>;
  selfUnawareFields?: string[];
  boundary?: CoreNodeBoundary;
  version: number;
  deletedAt: string | null;
  isPlacedOnTabletop: boolean;
  rulesetId: string | null;
  computedState: { bindings: Record<string, unknown>; errors: unknown[] };
  createdAt: string;
  updatedAt: string;
}

export interface ConnectionRecord {
  id: number;
  sourceId: number;
  targetId: number;
  type: string;
  label: string;
  direction?: EdgeDirection;
  axis?: ContainmentAxis;
  weightMilli?: number;
  isSecret?: boolean;
  isBidirectional: boolean;
  routing?: 'curved' | 'squared' | 'straight';
  lineStyle?: 'solid' | 'dashed' | 'dotted' | 'double';
  animated?: boolean;
  flowType?: 'directed' | 'bidirectional' | 'divergent' | 'merging';
  color?: string;
  createdAt: string;
}

export interface CanvasObjectRecord {
  id: number;
  type: string;
  label: string;
  canvasX: number;
  canvasY: number;
  width: number | null;
  height: number | null;
  data: Record<string, unknown>;
  version?: number;
  canvasKey?: string;
  createdAt: string;
}

export interface TagRecord {
  id: number;
  name: string;
  aiModifiers?: Record<string, number>;
  logicSnippet?: string;
  description?: string;
  category?: string;
  color?: string;
  createdAt: string;
}

export interface TagModifierRecord {
  stat: string;
  operation: 'add' | 'multiply' | 'set' | 'min' | 'max';
  value: number;
}

export interface TagDefinitionRecord {
  id: string;
  projectId: string;
  name: string;
  category: 'physical' | 'mental' | 'social' | 'location' | 'condition' | 'faction' | string;
  color: string;
  description: string;
  modifiers: TagModifierRecord[];
  conflicts: string[];
  requires: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LinkTypeRecord {
  id: number;
  name: string;
  createdAt: string;
}

export interface MapRecord {
  id: string;
  title: string;
  name: string;
  description: string;
  scaleType: string;
  gridType: string;
  gridSize: number;
  backgroundData: Record<string, unknown>;
  parentMapId: string | null;
  projectId: string | null;
  scale: number;
  width: number;
  height: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface MapPinRecord {
  id: string;
  mapId: string;
  entityId: string | number | null;
  title: string;
  label: string;
  x: number;
  y: number;
  icon: string | null;
  childMapId: string | null;
  tags: string[];
  color: string | null;
  createdAt: string;
}

export interface BookRecord {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  bookType: string;
  coverData: any;
  version: number;
  createdAt: string;
  updatedAt: string;
  chapters?: BookChapterRecord[];
}

export interface BookChapterRecord {
  id: string;
  bookId: string;
  title: string;
  description: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  blocks?: BookBlockRecord[];
}

export interface BookBlockRecord {
  id: string;
  chapterId: string;
  blockType: string;
  position: number;
  content: any;
  createdAt: string;
  updatedAt: string;
}

export interface MapZoneRecord {
  id: string;
  mapId: string;
  title: string;
  label: string;
  polygonPoints: Array<{ x: number; y: number }>;
  polygon: Array<{ x: number; y: number }>;
  fillColor: string | null;
  color: string | null;
  inheritableTags: string[];
  entityId?: string | null;
  createdAt: string;
}

export interface LoreScriptDoc {
  id: string;
  title: string;
  rawText: string;
  updatedAt: number;
  languageVersion?: '3.0';
  revision?: number;
  checksum?: string;
}

export interface LoreScriptVar {
  name: string;
  value: number;
  updatedAt: number;
}

export interface LoreScriptTask {
  id: string;
  documentId: string;
  text: string;
  status: string;
  position: number;
  updatedAt: number;
}

export interface LoreScriptStat {
  id: string;
  documentId: string;
  value: number;
  position: number;
  updatedAt: number;
}

export interface MediaAsset {
  storageKey: string;
  mimeType: string;
  dataBase64: string;
  entryId: number | null;
  createdAt: string;
}

export interface LoreDatabaseOptions {
  dbPath?: string;
  journalPath?: string;
}

export function getDatabaseDirectory(): string {
  const canvasDir = path.resolve(process.cwd(), 'artifacts/canvas-app');
  if (fs.existsSync(canvasDir) && fs.statSync(canvasDir).isDirectory()) {
    return canvasDir;
  }
  return process.cwd();
}

export function getDatabasePath(worldId: string): string {
  const dir = getDatabaseDirectory();
  const safeId = String(worldId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  const filename = safeId === 'default' ? 'local_database.json' : `local_database_${safeId}.json`;
  return path.resolve(dir, filename);
}

export function getJournalPathFromDatabasePath(dbPath: string): string {
  if (dbPath.endsWith('.json')) {
    return `${dbPath.slice(0, -5)}.journal.json`;
  }
  return `${dbPath}.journal.json`;
}

export function getJournalPath(worldId: string): string {
  return getJournalPathFromDatabasePath(getDatabasePath(worldId));
}

export function getJournalSpillPathFromVaultPath(vaultPath: string): string {
  return `${getJournalPathFromDatabasePath(path.resolve(vaultPath))}l`;
}

export class LoreDatabase {
  private sets: SetRecord[] = [];
  private decks: DeckRecord[] = [];
  private entries: EntryRecord[] = [];
  private connections: ConnectionRecord[] = [];
  private canvasObjects: CanvasObjectRecord[] = [];
  private tags: TagRecord[] = [];
  private tagDefinitions: TagDefinitionRecord[] = [];
  private linkTypes: LinkTypeRecord[] = [];
  private maps: MapRecord[] = [];
  private mapPins: MapPinRecord[] = [];
  private mapZones: MapZoneRecord[] = [];
  private mediaAssets: Map<string, MediaAsset> = new Map();
  private cinematicScenes: CinematicSceneRecord[] = [];

  private publishedManifests: PublishedManifestRecord[] = [];

  private loreScriptGeneration = 0;
  private loreScriptDocuments: LoreScriptDoc[] = [];
  private loreScriptVariables: LoreScriptVar[] = [];
  private loreScriptTasks: LoreScriptTask[] = [];
  private loreScriptStats: LoreScriptStat[] = [];

  private projectTasks: ProjectTaskRecord[] = [];

  private books: BookRecord[] = [];
  private bookChapters: BookChapterRecord[] = [];
  private bookBlocks: BookBlockRecord[] = [];

  private nextSetId = 1;
  private nextDeckId = 1;
  private nextEntryId = 1;
  private nextConnectionId = 1;
  private nextCanvasObjectId = 1;
  private nextTagId = 1;
  private nextLinkTypeId = 1;
  private nextCinematicSceneId = 1;

  private catalogPayload: unknown = null;

  private dbPath: string;
  private journalPath: string;

  private logicalTick = 0;
  private journalStore: InMemoryJournalStore;
  private engine: LoreEngineInstance;
  private entryIdToCoreNuid = new Map<number, string>();
  private coreNuidToEntryId = new Map<string, number>();
  private lastJournalVerification: JournalVerificationResult = {
    valid: true,
    count: 0,
    headHash: '0000000000000000000000000000000000000000000000000000000000000000',
  };

  public worldId: string;
  public worldName: string = '';

  constructor(worldId: string = 'default', options: LoreDatabaseOptions = {}) {
    this.worldId = worldId;
    this.dbPath = options.dbPath ?? getDatabasePath(worldId);
    this.journalPath = options.journalPath ?? getJournalPathFromDatabasePath(this.dbPath);
    this.journalStore = new InMemoryJournalStore();
    this.engine = createEngine({
      journal: this.journalStore,
      clock: () => {
        this.logicalTick += 1;
        return this.logicalTick;
      },
    });
    this.loadCatalog();
    if (!this.loadState()) {
      if (worldId === 'default' && !options.dbPath) {
        this.seedDefaultData();
      } else {
        this.resetToFresh();
      }
    }
  }

  public getEngine(): LoreEngineInstance {
    return this.engine;
  }

  public getDatabaseFilePath(): string {
    return this.dbPath;
  }

  public getJournalFilePath(): string {
    return this.journalPath;
  }

  public getJournalEvents(sinceSeq = 0): JournalEventEnvelope[] {
    return this.engine.journal.list(this.worldId, sinceSeq) as JournalEventEnvelope[];
  }

  public verifyJournal(): JournalVerificationResult {
    const events = this.getJournalEvents();
    this.lastJournalVerification = verifyJournalHashChain(events);
    return this.lastJournalVerification;
  }

  public replayJournal(toSeq?: number): ReturnType<LoreEngineInstance['queries']['replay']> {
    return this.engine.queries.replay({ worldId: this.worldId, toSeq });
  }

  public getChanges(filter?: {
    sinceSeq?: number;
    actor?: string;
    batchId?: string;
    nuid?: string;
    includeUndone?: boolean;
  }) {
    return this.engine.queries.changes.list({ worldId: this.worldId, ...filter });
  }

  public undoChange(targetId: string, actor = 'creator', cascade = false) {
    return this.engine.commands.change.undo({ worldId: this.worldId, actor, targetId, cascade });
  }

  public redoChange(targetId: string, actor = 'creator') {
    return this.engine.commands.change.redo({ worldId: this.worldId, actor, targetId });
  }

  public getProposals(status?: 'pending' | 'approved' | 'rejected' | 'archived') {
    return this.engine.queries.proposals.list({ worldId: this.worldId, status });
  }

  public getWhispers(includeDismissed = false) {
    return this.engine.queries.whispers.list({ worldId: this.worldId, includeDismissed });
  }

  public importBrowserStorage(
    payload: Parameters<LoreEngineInstance['commands']['migration']['importBrowserStorage']>[0]['payload'],
    actor = 'creator',
  ) {
    return this.engine.commands.migration.importBrowserStorage({ worldId: this.worldId, actor, payload });
  }

  public advanceTime(ticks: number, actor = 'creator', reason: 'step' | 'live' | 'catch-up' | 'narrative' = 'step') {
    return this.engine.commands.time.advance({ worldId: this.worldId, actor, ticks, reason });
  }

  public getEcsStateCache() {
    return this.engine.queries.time.ecsState({ worldId: this.worldId });
  }

  public clearEcsStateCache(): void {
    this.engine.commands.time.deleteEcsCache({ worldId: this.worldId });
  }

  public migrateComponents(actor = 'creator', mode?: 'outline' | 'discovery' | 'world') {
    const res = this.engine.commands.entity.migrateWorldComponents({ worldId: this.worldId, actor, mode });
    const world = this.engine.store.getWorld(this.worldId);
    for (const entry of this.entries) {
      const nuid = this.resolveCoreNuid(entry);
      const card = world.cards.get(nuid);
      if (card && !card.deleted) {
        if (card.components !== undefined) {
          entry.components = structuredClone(card.components);
        }
        entry.fields = { ...card.fields };
        entry.version = card.version;
      } else if (!card && entry.deletedAt === null) {
        entry.deletedAt = new Date().toISOString();
      }
    }
    return res;
  }

  private resolveCoreNuid(entry: EntryRecord): string {
    const existing = this.entryIdToCoreNuid.get(entry.id);
    if (existing) return existing;

    const rawNuid = String(
      entry.fields?.nexus_uid ||
      nexusUid({
        id: entry.id,
        title: entry.title ?? '',
        type: entry.type ?? 'CHA',
        fields: entry.fields,
      }),
    );

    const owner = this.coreNuidToEntryId.get(rawNuid);
    const uniqueNuid = owner === undefined || owner === entry.id ? rawNuid : `${rawNuid}#${entry.id}`;
    this.entryIdToCoreNuid.set(entry.id, uniqueNuid);
    this.coreNuidToEntryId.set(uniqueNuid, entry.id);
    return uniqueNuid;
  }

  private toCoreCardRecord(entry: EntryRecord): CoreCardRecord {
    const nuid = this.resolveCoreNuid(entry);
    const parentRaw = entry.fields?.parent_container_id;
    const factionRaw = entry.fields?.faction;
    return {
      id: entry.id,
      nuid,
      ...(entry.templateId ? { templateId: entry.templateId } : {}),
      title: entry.title ?? '',
      type: entry.type ?? 'CHA',
      sig: resolveSigil(entry.type ?? 'CHA'),
      tags: Array.isArray(entry.tags) ? [...entry.tags] : [],
      content: entry.content ?? '',
      fields: { ...(entry.fields ?? {}) },
      ...(entry.fieldMeta ? { fieldMeta: { ...entry.fieldMeta } } : {}),
      ...(entry.components !== undefined ? { components: structuredClone(entry.components) } : {}),
      ...(entry.selfUnawareFields ? { selfUnawareFields: [...entry.selfUnawareFields] } : {}),
      ...(entry.boundary ? { boundary: { ...entry.boundary } } : {}),
      parentPlaceNuid: typeof parentRaw === 'string' && parentRaw.trim() ? parentRaw : null,
      factionId: typeof factionRaw === 'string' && factionRaw.trim() ? factionRaw : null,
      version: entry.version ?? 1,
      deleted: entry.deletedAt !== null,
    };
  }

  private toCoreLinkRecord(conn: ConnectionRecord): CoreLinkRecord {
    const src = this.entryIdToCoreNuid.get(conn.sourceId) ?? String(conn.sourceId);
    const tgt = this.entryIdToCoreNuid.get(conn.targetId) ?? String(conn.targetId);
    return {
      id: `conn-${conn.id}`,
      sourceNuid: src,
      targetNuid: tgt,
      relationshipType: conn.type || 'lore',
      ...(conn.direction ? { direction: conn.direction } : {}),
      ...(conn.axis ? { axis: conn.axis } : {}),
      ...(conn.weightMilli !== undefined ? { weightMilli: conn.weightMilli } : {}),
      isBidirectional: Boolean(conn.isBidirectional),
      isSecret: Boolean(conn.isSecret),
    };
  }

  private rebuildCoreEngineFromLoadedState(): void {
    this.logicalTick = 0;
    this.entryIdToCoreNuid.clear();
    this.coreNuidToEntryId.clear();
    this.journalStore = new InMemoryJournalStore();
    this.engine = createEngine({
      journal: this.journalStore,
      clock: () => {
        this.logicalTick += 1;
        return this.logicalTick;
      },
    });

    for (const entry of this.entries) {
      const card = this.toCoreCardRecord(entry);
      this.engine.store.upsertCard(this.worldId, card, {
        replaceFields: true,
        preserveVersion: true,
      });
    }
    for (const conn of this.connections) {
      this.engine.store.addLink(this.worldId, this.toCoreLinkRecord(conn));
    }

    if (fs.existsSync(this.journalPath)) {
      try {
        const journalRaw = fs.readFileSync(this.journalPath, 'utf-8');
        const verification = this.journalStore.importJson(this.worldId, journalRaw);
        this.lastJournalVerification = verification;
        if (verification.valid) {
          const events = this.getJournalEvents();
          const maxTick = events.reduce((acc, ev) => Math.max(acc, ev.tick), 0);
          this.logicalTick = Math.max(this.logicalTick, maxTick, events.length);
          const world = this.engine.store.getWorld(this.worldId);
          const replayed = rebuildWorldProjectionFromJournal(this.worldId, events);
          world.tick = Math.max(replayed.tick, this.logicalTick);
          world.settings = {
            ...replayed.settings,
            markSet: [...replayed.settings.markSet],
            retiredNuids: [...replayed.settings.retiredNuids],
          };
          world.personas = new Map(replayed.personas);
          world.proposals = new Map(replayed.proposals);
          world.backlog = new Map(replayed.backlog);
          world.whispers = new Map(replayed.whispers);
          world.changes = replayed.changes.map((c) => ({ ...c }));
          world.nuidAliases = new Map(replayed.nuidAliases);
          world.runtimeTrackers = new Map(
            Array.from(replayed.runtimeTrackers.entries()).map(([k, v]) => [
              k,
              structuredClone(v),
            ]),
          );
          world.scheduledEvents = new Map(
            Array.from(replayed.scheduledEvents.entries()).map(([k, v]) => [k, { ...v }]),
          );
          world.runtimeState = structuredClone(replayed.runtimeState);
          world.narrations = replayed.narrations.map((n) => ({
            ...n,
            sourceEventIds: [...n.sourceEventIds],
          }));
          world.mcpToolAudit = replayed.mcpToolAudit.map((m) => ({ ...m }));
          for (const [nuid, rCard] of replayed.cards.entries()) {
            const cur = world.cards.get(nuid);
            if (!cur) continue;
            if (rCard.components !== undefined) {
              cur.components = structuredClone(rCard.components);
            }
            if (rCard.templateId !== undefined) {
              cur.templateId = rCard.templateId;
            }
            if (rCard.fieldMeta !== undefined) {
              cur.fieldMeta = structuredClone(rCard.fieldMeta);
            }
            if (rCard.boundary !== undefined) {
              cur.boundary = { ...rCard.boundary };
            }
          }
        }
        return;
      } catch {
        this.lastJournalVerification = {
          valid: false,
          count: 0,
          headHash: '0000000000000000000000000000000000000000000000000000000000000000',
          error: 'Failed to read persisted journal JSON',
        };
        return;
      }
    }

    this.engine.commands.world.importGenesis({
      worldId: this.worldId,
      actor: 'system:genesis',
      idempotencyKey: `genesis:${this.worldId}`,
    });
    this.lastJournalVerification = this.verifyJournal();
  }

  public resetToFresh(): void {
    this.sets = [];
    this.decks = [];
    this.entries = [];
    this.connections = [];
    this.canvasObjects = [];
    this.books = [];
    this.bookChapters = [];
    this.bookBlocks = [];
    this.mediaAssets.clear();
    this.cinematicScenes = [];
    this.loreScriptDocuments = [];
    this.loreScriptVariables = [];
    this.loreScriptTasks = [];
    this.loreScriptStats = [];
    this.projectTasks = [];
    this.nextSetId = 1;
    this.nextDeckId = 1;
    this.nextEntryId = 1;
    this.nextConnectionId = 1;
    this.nextCanvasObjectId = 1;
    this.logicalTick = 0;
    this.entryIdToCoreNuid.clear();
    this.coreNuidToEntryId.clear();
    this.journalStore = new InMemoryJournalStore();
    this.engine = createEngine({
      journal: this.journalStore,
      clock: () => {
        this.logicalTick += 1;
        return this.logicalTick;
      },
    });
    this.engine.commands.world.importGenesis({
      worldId: this.worldId,
      actor: 'system:reset',
      idempotencyKey: `reset:${this.worldId}`,
    });
    this.lastJournalVerification = this.verifyJournal();
    this.saveState();
  }

  public saveState(): void {
    const state = {
      worldId: this.worldId,
      worldName: this.worldName || this.worldId,
      sets: this.sets,
      decks: this.decks,
      entries: this.entries,
      connections: this.connections,
      canvasObjects: this.canvasObjects,
      tags: this.tags,
      tagDefinitions: this.tagDefinitions,
      linkTypes: this.linkTypes,

      books: this.books,
      bookChapters: this.bookChapters,
      bookBlocks: this.bookBlocks,

      maps: this.maps,
      mapPins: this.mapPins,
      mapZones: this.mapZones,
      mediaAssets: Array.from(this.mediaAssets.entries()),
      cinematicScenes: this.cinematicScenes,
      publishedManifests: this.publishedManifests,
      loreScriptGeneration: this.loreScriptGeneration,
      loreScriptDocuments: this.loreScriptDocuments,
      loreScriptVariables: this.loreScriptVariables,
      loreScriptTasks: this.loreScriptTasks,
      loreScriptStats: this.loreScriptStats,
      projectTasks: this.projectTasks,
      nextSetId: this.nextSetId,
      nextDeckId: this.nextDeckId,
      nextEntryId: this.nextEntryId,
      nextConnectionId: this.nextConnectionId,
      nextCanvasObjectId: this.nextCanvasObjectId,
      nextTagId: this.nextTagId,
      nextLinkTypeId: this.nextLinkTypeId,
      nextCinematicSceneId: this.nextCinematicSceneId,
    };
    try {
      writeFileAtomicSync(this.dbPath, JSON.stringify(state, null, 2));
      writeFileAtomicSync(this.journalPath, this.journalStore.exportJson(this.worldId));
    } catch (e) {
      console.error('Failed to save state to local_database.json', e);
    }
  }

  public exportSnapshot(): Record<string, unknown> {
    return {
      worldId: this.worldId,
      exportedAt: new Date().toISOString(),
      sets: this.sets,
      decks: this.decks,
      entries: this.entries,
      connections: this.connections,
      canvasObjects: this.canvasObjects,
      tags: this.tags,
      tagDefinitions: this.tagDefinitions,
      linkTypes: this.linkTypes,
      books: this.books,
      bookChapters: this.bookChapters,
      bookBlocks: this.bookBlocks,
      maps: this.maps,
      mapPins: this.mapPins,
      mapZones: this.mapZones,
      mediaAssets: Array.from(this.mediaAssets.entries()),
      cinematicScenes: this.cinematicScenes,
      publishedManifests: this.publishedManifests,
      loreScriptGeneration: this.loreScriptGeneration,
      loreScriptDocuments: this.loreScriptDocuments,
      loreScriptVariables: this.loreScriptVariables,
      loreScriptTasks: this.loreScriptTasks,
      loreScriptStats: this.loreScriptStats,
      projectTasks: this.projectTasks,
    };
  }

  private loadState(): boolean {
    if (fs.existsSync(this.dbPath)) {
      try {
        const raw = fs.readFileSync(this.dbPath, 'utf-8');
        const state = JSON.parse(raw);
        this.worldName = state.worldName || '';
        this.sets = state.sets || [];
        this.decks = state.decks || [];
        this.entries = state.entries || [];
        this.connections = state.connections || [];
        this.canvasObjects = state.canvasObjects || [];
        this.tags = state.tags || [];
        this.tagDefinitions = state.tagDefinitions || [];
        this.linkTypes = state.linkTypes || [];

        this.books = state.books || [];
        this.bookChapters = state.bookChapters || [];
        this.bookBlocks = state.bookBlocks || [];

        this.maps = state.maps || [];
        this.mapPins = state.mapPins || [];
        this.mapZones = state.mapZones || [];
        this.mediaAssets = new Map(state.mediaAssets || []);
        this.cinematicScenes = state.cinematicScenes || [];
        this.publishedManifests = state.publishedManifests || [];
        this.loreScriptGeneration = state.loreScriptGeneration || 0;
        this.loreScriptDocuments = state.loreScriptDocuments || [];
        this.loreScriptVariables = state.loreScriptVariables || [];
        this.loreScriptTasks = state.loreScriptTasks || [];
        this.loreScriptStats = state.loreScriptStats || [];
        this.projectTasks = state.projectTasks || [];
        this.nextSetId = state.nextSetId || 1;
        this.nextDeckId = state.nextDeckId || 1;
        this.nextEntryId = state.nextEntryId || 1;
        this.nextConnectionId = state.nextConnectionId || 1;
        this.nextCanvasObjectId = state.nextCanvasObjectId || 1;
        this.nextTagId = state.nextTagId || 1;
        this.nextLinkTypeId = state.nextLinkTypeId || 1;
        this.nextCinematicSceneId = state.nextCinematicSceneId || 1;

        const defaultManifests = [
          { id: 'genesis', title: 'Scenario: Genesis', description: 'An immersive onboarding campaign. Awaken in the void, build your avatar, and dominate reality.', icon: 'Skull', colorTheme: 'amber', isEnabled: true, type: 'cinematic' },
          { id: 'sandbox', title: 'Sandbox', description: 'A blank canvas. Open the Forge, define the rules of physics, and build a world from scratch.', icon: 'Sparkles', colorTheme: 'blue', isEnabled: true, type: 'sandbox' },
          { id: 'fantasy-starter', title: 'Starter Kit: Fantasy', description: 'A comprehensive foundational manifest containing base lore cards for classic fantasy monsters, playable races, basic classes, and standard items.', icon: 'Swords', colorTheme: 'emerald', isEnabled: true, type: 'sandbox' },
        ];
        defaultManifests.forEach((dm) => {
          if (!this.publishedManifests.find((m) => m.id === dm.id)) {
            this.publishedManifests.push(dm as any);
          }
        });

        if (this.projectTasks.length === 0) {
          const now = new Date().toISOString();
          this.projectTasks = [
            {
              id: 'task-seed-1',
              projectId: this.worldId,
              title: 'Draft Act I Climax: Breach of the Sunken Gate',
              description: 'Detail the dramatic arrival at the flooded sanctuary and the confrontation with the Frost Remnants.',
              completed: false,
              status: 'in_progress',
              priority: 'high',
              discipline: 'narrative',
              milestone: 'Act I: The Sunken Gate',
              targetEntityTitle: "Kaelen's Hold",
              targetWordCount: 1500,
              currentWordCount: 450,
              sourceOrigin: 'manual',
              tags: ['climax', 'prose', 'encounter'],
              createdAt: now,
              updatedAt: now,
            },
            {
              id: 'task-seed-2',
              projectId: this.worldId,
              title: 'Balance Frost Goblin Pack Tactics & Cold Hazard',
              description: 'Tune AC, HP, and the hypothermia saving throw DC for low-level party survival.',
              completed: false,
              status: 'review',
              priority: 'critical',
              discipline: 'mechanics',
              milestone: 'Act I: The Sunken Gate',
              targetEntityTitle: 'Frost Goblin',
              sourceOrigin: 'manual',
              tags: ['statblock', 'dnd35', 'balance'],
              createdAt: now,
              updatedAt: now,
            },
            {
              id: 'task-seed-3',
              projectId: this.worldId,
              title: "Map the Smuggler's Sea Caverns",
              description: 'Layout tidal rooms, submerged chests, and line-of-sight obstacles for the tactical grid.',
              completed: false,
              status: 'backlog',
              priority: 'medium',
              discipline: 'encounters',
              milestone: 'Act II: Archipelago',
              sourceOrigin: 'manual',
              tags: ['map', 'tactical', 'hazards'],
              createdAt: now,
              updatedAt: now,
            },
            {
              id: 'task-seed-4',
              projectId: this.worldId,
              title: 'Define Heraldic Standards for the High Sun Order',
              description: 'Establish the solar heraldry, crest colors, and formal mottoes of the five paladin houses.',
              completed: true,
              status: 'done',
              priority: 'low',
              discipline: 'worldbuilding',
              milestone: 'World Lore Foundation',
              sourceOrigin: 'manual',
              tags: ['lore', 'heraldry', 'factions'],
              createdAt: now,
              updatedAt: now,
            },
          ];
        }

        this.rebuildCoreEngineFromLoadedState();
        return true;
      } catch (e) {
        console.error('Failed to load state from local_database.json', e);
      }
    }
    return false;
  }

  private loadCatalog(): void {
    if (CATALOG_V2 && Array.isArray(CATALOG_V2.types)) {
      this.catalogPayload = CATALOG_V2;
      return;
    }
    const candidatePaths = [
      path.resolve(process.cwd(), 'packages/core/src/cards/toolkit-catalog.v2.json'),
      path.resolve(MODULE_DIR, '../../core/src/cards/toolkit-catalog.v2.json'),
      path.resolve(process.cwd(), 'artifacts/api-server/python/resources/toolkit-catalog.v1.json'),
      path.resolve(process.cwd(), 'python/resources/toolkit-catalog.v1.json'),
      path.resolve(process.cwd(), 'packages/core/src/cards/toolkit-catalog.v1.json'),
      path.resolve(MODULE_DIR, '../../../artifacts/api-server/python/resources/toolkit-catalog.v1.json'),
      path.resolve(MODULE_DIR, '../../core/src/cards/toolkit-catalog.v1.json'),
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        try {
          const raw = fs.readFileSync(p, 'utf-8');
          this.catalogPayload = JSON.parse(raw);
          return;
        } catch (e) {
          console.error('Failed to read catalog from', p, e);
        }
      }
    }

    this.catalogPayload = {
      manifest: { name: 'LoreEngine Toolkit', version: '1.0.0' },
      categories: [
        'Cosmic Bodies',
        'Locations',
        'Species / Ecosystems',
        'Lore & History',
        'Society & Civilization',
        'Magic & Items',
        'Characters',
        'Narrative',
        'TTRPG Homebrew',
      ],
      types: [
        {
          sig: 'SEC',
          label: 'Sector / Cluster',
          category: 'Cosmic Bodies',
          sourceHeading: 'The Galactic Atlas (SEC)',
          sections: [],
        },
        {
          sig: 'CHA',
          label: 'Character',
          category: 'Characters',
          sourceHeading: 'Dramatis Personae (CHA)',
          sections: [],
        },
        {
          sig: 'LOC',
          label: 'Location',
          category: 'Locations',
          sourceHeading: 'Cartography & Locations (LOC)',
          sections: [],
        },
      ],
    };
  }

  private seedDefaultData(): void {
    const defaultLinkTypes = ['lore', 'reference', 'relationship', 'logic', 'ally', 'rival', 'parent', 'child'];
    for (const name of defaultLinkTypes) {
      this.linkTypes.push({
        id: this.nextLinkTypeId++,
        name,
        createdAt: new Date().toISOString(),
      });
    }

    const defaultTags = ['Core', 'WIP', 'Canon', 'Draft', 'NPC', 'Quest'];
    for (const name of defaultTags) {
      this.tags.push({
        id: this.nextTagId++,
        name,
        createdAt: new Date().toISOString(),
      });
    }

    this.publishedManifests.push(
      {
        id: 'genesis',
        title: 'Scenario: Genesis',
        description: 'An immersive onboarding campaign. Awaken in the void, build your avatar, and dominate reality.',
        icon: 'Skull',
        colorTheme: 'amber',
        isEnabled: true,
        type: 'cinematic',
      },
      {
        id: 'sandbox',
        title: 'Sandbox',
        description: 'A blank canvas. Open the Forge, define the rules of physics, and build a world from scratch.',
        icon: 'Sparkles',
        colorTheme: 'blue',
        isEnabled: true,
        type: 'sandbox',
      },
      {
        id: 'fantasy-starter',
        title: 'Starter Kit: Fantasy',
        description: 'A comprehensive foundational manifest containing base lore cards for classic fantasy monsters, playable races, basic classes, and standard items.',
        icon: 'Swords',
        colorTheme: 'emerald',
        isEnabled: true,
        type: 'sandbox',
      },
    );

    const defaultTagDefs: Array<Omit<TagDefinitionRecord, 'id' | 'projectId' | 'createdAt' | 'updatedAt'> & { id: string }> = [
      {
        id: 'tag-fortified',
        name: 'Fortified',
        category: 'physical',
        color: '#3b82f6',
        description: 'Heavy armor plating and fortified defensive bulwarks.',
        modifiers: [{ stat: 'defense', operation: 'add', value: 2 }],
        conflicts: ['Ruined', 'Destroyed'],
        requires: [],
      },
      {
        id: 'tag-ruined',
        name: 'Ruined',
        category: 'condition',
        color: '#ef4444',
        description: 'Decayed, breached, or structurally compromised.',
        modifiers: [{ stat: 'defense', operation: 'add', value: -2 }],
        conflicts: ['Fortified'],
        requires: [],
      },
      {
        id: 'tag-garrison',
        name: 'Garrison',
        category: 'location',
        color: '#10b981',
        description: 'Stationed armed force maintaining military presence.',
        modifiers: [
          { stat: 'defense', operation: 'add', value: 3 },
          { stat: 'attack', operation: 'add', value: 1 },
        ],
        conflicts: [],
        requires: ['Fortified'],
      },
      {
        id: 'tag-agile',
        name: 'Agile',
        category: 'physical',
        color: '#06b6d4',
        description: 'Enhanced reaction speed and dexterous maneuvers.',
        modifiers: [{ stat: 'speed', operation: 'add', value: 3 }],
        conflicts: ['Sluggish'],
        requires: [],
      },
      {
        id: 'tag-sluggish',
        name: 'Sluggish',
        category: 'condition',
        color: '#f59e0b',
        description: 'Movement hindered by weight, mud, or fatigue.',
        modifiers: [{ stat: 'speed', operation: 'multiply', value: 0.5 }],
        conflicts: ['Agile'],
        requires: [],
      },
      {
        id: 'tag-blessed',
        name: 'Blessed',
        category: 'condition',
        color: '#eab308',
        description: 'Empowered by celestial favor or sacred rituals.',
        modifiers: [{ stat: 'power', operation: 'add', value: 4 }],
        conflicts: ['Cursed'],
        requires: [],
      },
      {
        id: 'tag-cursed',
        name: 'Cursed',
        category: 'condition',
        color: '#a855f7',
        description: 'Afflicted by malevolent shadow corruption.',
        modifiers: [{ stat: 'power', operation: 'multiply', value: 0.8 }],
        conflicts: ['Blessed'],
        requires: [],
      },
      {
        id: 'tag-poisoned',
        name: 'Poisoned',
        category: 'condition',
        color: '#22c55e',
        description: 'Venom coursing through vitals, sapping health and stamina.',
        modifiers: [{ stat: 'health', operation: 'add', value: -3 }],
        conflicts: [],
        requires: [],
      },
      {
        id: 'tag-burning',
        name: 'Burning',
        category: 'condition',
        color: '#f97316',
        description: 'Engulfed in flames, inflicting continual thermal damage.',
        modifiers: [{ stat: 'health', operation: 'add', value: -4 }],
        conflicts: ['Frozen'],
        requires: [],
      },
      {
        id: 'tag-frozen',
        name: 'Frozen',
        category: 'condition',
        color: '#38bdf8',
        description: 'Deep glacial freeze severely impeding physical motion.',
        modifiers: [{ stat: 'speed', operation: 'multiply', value: 0.25 }],
        conflicts: ['Burning'],
        requires: [],
      },
      {
        id: 'tag-berserk',
        name: 'Berserk',
        category: 'condition',
        color: '#dc2626',
        description: 'Unchecked bloodlust trading defense for raw lethal attack power.',
        modifiers: [
          { stat: 'attack', operation: 'add', value: 5 },
          { stat: 'defense', operation: 'add', value: -3 },
        ],
        conflicts: ['Calm'],
        requires: [],
      },
      {
        id: 'tag-stealthy',
        name: 'Stealthy',
        category: 'physical',
        color: '#6366f1',
        description: 'Unseen stalker with heightened speed and ambush readiness.',
        modifiers: [{ stat: 'speed', operation: 'add', value: 2 }],
        conflicts: ['Loud'],
        requires: [],
      },
      {
        id: 'tag-shield',
        name: 'Shield',
        category: 'equipment',
        color: '#3b82f6',
        description: 'Defensive arm guard deflecting kinetic and projectile blows.',
        modifiers: [{ stat: 'defense', operation: 'add', value: 2 }],
        conflicts: ['Two-Handed'],
        requires: [],
      },
      {
        id: 'tag-plate-armor',
        name: 'Plate Armor',
        category: 'equipment',
        color: '#64748b',
        description: 'Interlocking steel plates providing maximum defense at the cost of mobility.',
        modifiers: [
          { stat: 'defense', operation: 'add', value: 5 },
          { stat: 'speed', operation: 'add', value: -1 },
        ],
        conflicts: [],
        requires: [],
      },
      {
        id: 'tag-arcane',
        name: 'Arcane',
        category: 'power',
        color: '#8b5cf6',
        description: 'Attuned to raw cosmic weave, amplifying magical power.',
        modifiers: [{ stat: 'power', operation: 'add', value: 3 }],
        conflicts: ['Anti-Magic'],
        requires: [],
      },
      {
        id: 'tag-divine',
        name: 'Divine',
        category: 'power',
        color: '#fbbf24',
        description: 'Radiant holy power fortifying defenses and smiting evil.',
        modifiers: [
          { stat: 'defense', operation: 'add', value: 2 },
          { stat: 'power', operation: 'add', value: 2 },
        ],
        conflicts: [],
        requires: [],
      },
      {
        id: 'tag-regenerating',
        name: 'Regenerating',
        category: 'condition',
        color: '#10b981',
        description: 'Continuous cell or arcane repair restoring vital integrity.',
        modifiers: [{ stat: 'health', operation: 'add', value: 2 }],
        conflicts: [],
        requires: [],
      },
      {
        id: 'tag-flying',
        name: 'Flying',
        category: 'physical',
        color: '#0ea5e9',
        description: 'Airborne trajectory bypassing ground obstacles with superior speed.',
        modifiers: [{ stat: 'speed', operation: 'add', value: 4 }],
        conflicts: ['Grounded'],
        requires: [],
      },
    ];

    const now = new Date().toISOString();
    for (const def of defaultTagDefs) {
      this.tagDefinitions.push({
        ...def,
        projectId: 'default',
        createdAt: now,
        updatedAt: now,
      });
    }

    const starterGalaxyId = 'map-galaxy-core';
    const starterPlanetId = 'map-planet-eldoria';

    this.maps.push({
      id: starterGalaxyId,
      title: 'The Known Reach',
      name: 'The Known Reach',
      description: 'The chartered galactic sector containing the core civilization worlds.',
      scaleType: 'galaxy',
      gridType: 'hex',
      gridSize: 48,
      backgroundData: {
        strokes: [
          {
            id: 'stroke-spiral-1',
            kind: 'coastline',
            points: [
              { x: 300, y: 700 }, { x: 500, y: 550 }, { x: 800, y: 480 },
              { x: 1100, y: 520 }, { x: 1400, y: 650 }, { x: 1700, y: 800 },
            ],
          },
          {
            id: 'stroke-spiral-2',
            kind: 'river',
            points: [
              { x: 400, y: 850 }, { x: 700, y: 880 }, { x: 1000, y: 820 },
              { x: 1300, y: 700 }, { x: 1600, y: 550 },
            ],
          },
        ],
      },
      parentMapId: null,
      projectId: 'default',
      scale: 1,
      width: 2000,
      height: 1400,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    this.maps.push({
      id: starterPlanetId,
      title: 'Eldoria Prime',
      name: 'Eldoria Prime',
      description: 'A temperate terrestrial planet with vast continental shelf oceans and ancient spires.',
      scaleType: 'planet',
      gridType: 'none',
      gridSize: 32,
      backgroundData: {
        strokes: [
          {
            id: 'stroke-coast-1',
            kind: 'coastline',
            points: [
              { x: 400, y: 300 }, { x: 650, y: 280 }, { x: 900, y: 380 },
              { x: 1100, y: 500 }, { x: 1050, y: 750 }, { x: 850, y: 900 },
              { x: 600, y: 880 }, { x: 450, y: 700 }, { x: 400, y: 480 },
              { x: 400, y: 300 },
            ],
          },
          {
            id: 'stroke-ridge-1',
            kind: 'ridge',
            points: [
              { x: 550, y: 450 }, { x: 700, y: 520 }, { x: 820, y: 650 }, { x: 900, y: 780 },
            ],
          },
          {
            id: 'stroke-river-1',
            kind: 'river',
            points: [
              { x: 700, y: 520 }, { x: 620, y: 620 }, { x: 500, y: 720 }, { x: 450, y: 700 },
            ],
          },
        ],
      },
      parentMapId: starterGalaxyId,
      projectId: 'default',
      scale: 1,
      width: 2000,
      height: 1400,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    this.mapPins.push({
      id: 'pin-eldoria-portal',
      mapId: starterGalaxyId,
      entityId: null,
      title: 'Eldoria System',
      label: 'Eldoria System',
      x: 1000,
      y: 680,
      icon: 'pin_default',
      childMapId: starterPlanetId,
      tags: ['habitable', 'core-world'],
      color: '#38bdf8',
      createdAt: now,
    });

    this.mapPins.push({
      id: 'pin-sol-sanctum',
      mapId: starterPlanetId,
      entityId: null,
      title: 'Citadel of Sol',
      label: 'Citadel of Sol',
      x: 750,
      y: 580,
      icon: 'pin_default',
      childMapId: null,
      tags: ['capital', 'high-tech'],
      color: '#f59e0b',
      createdAt: now,
    });

    this.mapZones.push({
      id: 'zone-wilds',
      mapId: starterPlanetId,
      title: 'The Ashen Wastes',
      label: 'The Ashen Wastes',
      polygonPoints: [
        { x: 500, y: 400 }, { x: 720, y: 380 }, { x: 680, y: 550 }, { x: 480, y: 520 },
      ],
      polygon: [
        { x: 500, y: 400 }, { x: 720, y: 380 }, { x: 680, y: 550 }, { x: 480, y: 520 },
      ],
      fillColor: 'rgba(239, 68, 68, 0.25)',
      color: 'rgba(239, 68, 68, 0.25)',
      inheritableTags: ['Blight-Zone', 'Contested'],
      createdAt: now,
    });

    this.engine.commands.world.importGenesis({
      worldId: this.worldId,
      actor: 'system:seed',
      idempotencyKey: `seed:${this.worldId}`,
    });
    this.lastJournalVerification = this.verifyJournal();
  }

  getCatalog(): unknown {
    return this.catalogPayload;
  }

  getTemplateSig(query: string): { found: boolean; template?: unknown; error?: string } {
    if (!this.catalogPayload || typeof this.catalogPayload !== 'object') {
      return { found: false, error: 'Catalog not loaded' };
    }
    const cat = this.catalogPayload as { types?: Array<{ sig: string; label: string; category: string; sourceHeading?: string; sections: unknown }> };
    if (!Array.isArray(cat.types)) {
      return { found: false, error: 'No templates found in catalog' };
    }
    const q = query.trim().toUpperCase();
    const found = cat.types.find(
      (t) => t.sig.toUpperCase() === q || t.label.toUpperCase() === q || t.label.toUpperCase().includes(q),
    );
    if (!found) {
      return { found: false, error: `Template SIG '${query}' not found in toolkit catalog.` };
    }
    return {
      found: true,
      template: {
        sig: found.sig,
        label: found.label,
        category: found.category,
        sourceHeading: found.sourceHeading,
        sections: found.sections,
      },
    };
  }

  listSets(): SetRecord[] {
    return [...this.sets];
  }

  createSet(name: string): SetRecord {
    const record: SetRecord = {
      id: this.nextSetId++,
      name,
      createdAt: new Date().toISOString(),
    };
    this.sets.push(record);
    return record;
  }

  deleteSet(id: number): void {
    this.sets = this.sets.filter((s) => s.id !== id);
    for (const deck of this.decks) {
      if (deck.setId === id) deck.setId = null;
    }
    for (const entry of this.entries) {
      if (entry.setId === id) entry.setId = null;
    }
  }

  listDecks(): DeckRecord[] {
    return [...this.decks];
  }

  createDeck(data: Partial<DeckRecord> & { name: string }): DeckRecord {
    const record: DeckRecord = {
      id: this.nextDeckId++,
      name: data.name,
      description: data.description ?? '',
      tags: Array.isArray(data.tags) ? data.tags : [],
      pinnedEntryId: data.pinnedEntryId ?? null,
      setId: data.setId ?? null,
      canvasX: data.canvasX ?? null,
      canvasY: data.canvasY ?? null,
      width: data.width ?? null,
      height: data.height ?? null,
      createdAt: new Date().toISOString(),
    };
    this.decks.push(record);
    return record;
  }

  updateDeck(id: number, updates: Partial<DeckRecord>): DeckRecord | null {
    const deck = this.decks.find((d) => d.id === id);
    if (!deck) return null;
    Object.assign(deck, updates);
    return deck;
  }

  deleteDeck(id: number): void {
    this.decks = this.decks.filter((d) => d.id !== id);
    for (const entry of this.entries) {
      if (entry.deckId === id) {
        entry.deckId = null;
        entry.deckSlotIndex = null;
      }
    }
  }

  listEntries(deckId?: number | null, includeTrashed = false): EntryRecord[] {
    return this.entries.filter((e) => {
      if (!includeTrashed && e.deletedAt !== null) return false;
      if (deckId !== undefined && deckId !== null && e.deckId !== deckId) return false;
      return true;
    });
  }

  listTrashedEntries(): EntryRecord[] {
    return this.entries.filter((e) => e.deletedAt !== null);
  }

  listColdEntries(query = ''): EntryRecord[] {
    const qLower = String(query ?? '').trim().toLowerCase();
    return this.entries.filter((e) => {
      if (e.deletedAt !== null) return false;
      const st = String(e.fields?.status ?? '').trim().toLowerCase();
      const isCold =
        st === 'cold' ||
        e.fields?.cold_storage === 'true' ||
        (e.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage');
      if (!isCold) return false;
      if (!qLower) return true;
      const hay = `${e.title ?? ''} ${e.content ?? ''} ${e.fields?.cold_reason ?? ''}`.toLowerCase();
      return hay.includes(qLower);
    });
  }

  moveEntryToCold(id: number, reason = 'Archived to cold storage', actor = 'creator'): EntryRecord | null {
    const entry = this.entries.find((e) => e.id === id && e.deletedAt === null);
    if (!entry) return null;
    const coreNuid = this.resolveCoreNuid(entry);
    const updatedCard = this.engine.commands.card.moveToCold({
      worldId: this.worldId,
      actor,
      nuid: coreNuid,
      reason,
    });
    if (!updatedCard) return null;
    entry.fields = { ...(updatedCard.fields ?? {}) };
    entry.tags = [...updatedCard.tags];
    entry.version = updatedCard.version;
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  reviveEntryFromCold(
    id: number,
    restoredStatus: 'provisional' | 'asserted' = 'provisional',
    actor = 'creator',
  ): EntryRecord | null {
    const entry = this.entries.find((e) => e.id === id && e.deletedAt === null);
    if (!entry) return null;
    const coreNuid = this.resolveCoreNuid(entry);
    const revived = this.engine.commands.card.reviveFromCold({
      worldId: this.worldId,
      actor,
      nuid: coreNuid,
      restoredStatus,
    });
    if (!revived.ok || !revived.card) return null;
    entry.fields = { ...(revived.card.fields ?? {}) };
    entry.tags = [...revived.card.tags];
    entry.version = revived.card.version;
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  getEntry(id: number): EntryRecord | null {
    return this.entries.find((e) => e.id === id) ?? null;
  }

  createEntry(data: Partial<EntryRecord> & { actor?: string }): EntryRecord {
    const now = new Date().toISOString();
    const content = data.content ?? '';
    const computedState = this.evaluateComputedState(content);
    const entryId = this.nextEntryId++;

    const fields = { ...(data.fields ?? {}) };
    if (!fields.nexus_uid) {
      fields.nexus_uid = nexusUid({
        id: entryId,
        title: data.title ?? '',
        type: data.type ?? 'CHA',
        fields,
      });
    }

    const record: EntryRecord = {
      id: entryId,
      title: data.title ?? '',
      body: data.body ?? '',
      color: data.color ?? 'bg-indigo-500',
      x: data.x ?? 0,
      y: data.y ?? 0,
      width: data.width ?? null,
      height: data.height ?? null,
      deckId: data.deckId ?? null,
      setId: data.setId ?? null,
      type: data.type ?? 'CHA',
      tags: Array.isArray(data.tags) ? data.tags : [],
      content,
      isPinned: data.isPinned ?? false,
      deckSlotIndex: data.deckSlotIndex ?? null,
      sourceEntryId: data.sourceEntryId ?? null,
      fields,
      ...(data.components !== undefined ? { components: structuredClone(data.components) } : {}),
      ...(data.fieldMeta !== undefined ? { fieldMeta: structuredClone(data.fieldMeta) } : {}),
      ...(data.selfUnawareFields !== undefined ? { selfUnawareFields: [...data.selfUnawareFields] } : {}),
      ...(data.boundary !== undefined ? { boundary: { ...data.boundary } } : {}),
      version: 1,
      deletedAt: null,
      isPlacedOnTabletop: data.isPlacedOnTabletop ?? true,
      rulesetId: data.rulesetId ?? null,
      computedState,
      createdAt: now,
      updatedAt: now,
    };
    this.entries.push(record);
    this.engine.commands.card.create({
      worldId: this.worldId,
      actor: data.actor ?? 'creator',
      card: this.toCoreCardRecord(record),
    });
    this.syncLoreScriptLinks(record.id, record.content);
    return record;
  }

  updateEntry(
    id: number,
    updates: Partial<EntryRecord> & { expectedVersion?: number; actor?: string },
  ): { entry?: EntryRecord; conflict?: boolean } {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return {};

    if (updates.expectedVersion !== undefined && entry.version !== updates.expectedVersion) {
      return { conflict: true };
    }

    entry.version += 1;
    const now = new Date().toISOString();

    const { expectedVersion: _expectedVersion, actor, ...cleanUpdates } = updates;
    Object.assign(entry, cleanUpdates);
    entry.updatedAt = now;

    if (cleanUpdates.content !== undefined) {
      entry.computedState = this.evaluateComputedState(entry.content);
    }

    const coreNuid = this.resolveCoreNuid(entry);
    this.engine.commands.card.update({
      worldId: this.worldId,
      actor: actor ?? 'creator',
      nuid: coreNuid,
      patch: this.toCoreCardRecord(entry),
      replaceFields: true,
    });

    if (cleanUpdates.content !== undefined) {
      this.syncLoreScriptLinks(entry.id, entry.content);

      if (entry.deckSlotIndex == null) {
        for (const duplicate of this.entries) {
          if (duplicate.sourceEntryId === entry.id && duplicate.deckSlotIndex != null) {
            duplicate.title = entry.title;
            duplicate.body = entry.body;
            duplicate.color = entry.color;
            duplicate.tags = [...entry.tags];
            duplicate.type = entry.type;
            duplicate.content = entry.content;
            duplicate.computedState = entry.computedState;
            duplicate.updatedAt = now;
            duplicate.version += 1;

            const dupCoreNuid = this.resolveCoreNuid(duplicate);
            this.engine.commands.card.update({
              worldId: this.worldId,
              actor: actor ?? 'creator',
              nuid: dupCoreNuid,
              patch: this.toCoreCardRecord(duplicate),
              replaceFields: true,
            });
          }
        }
      }
    }

    return { entry };
  }

  restoreEntry(id: number, actor = 'creator'): EntryRecord | null {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return null;
    entry.deletedAt = null;
    entry.updatedAt = new Date().toISOString();
    const coreNuid = this.resolveCoreNuid(entry);
    this.engine.commands.card.restore({
      worldId: this.worldId,
      actor,
      nuid: coreNuid,
    });
    return entry;
  }

  softDeleteEntry(id: number, actor = 'creator'): void {
    const entry = this.entries.find((e) => e.id === id);
    if (entry) {
      entry.deletedAt = new Date().toISOString();
      const coreNuid = this.resolveCoreNuid(entry);
      this.engine.commands.card.softDelete({
        worldId: this.worldId,
        actor,
        nuid: coreNuid,
      });
    }
  }

  permanentDeleteEntry(id: number, actor = 'creator'): void {
    const target = this.entries.find((e) => e.id === id);
    const coreNuid = target ? this.entryIdToCoreNuid.get(id) ?? this.resolveCoreNuid(target) : null;
    this.entries = this.entries.filter((e) => e.id !== id);
    this.connections = this.connections.filter((c) => c.sourceId !== id && c.targetId !== id);
    for (const deck of this.decks) {
      if (deck.pinnedEntryId === id) deck.pinnedEntryId = null;
    }
    for (const entry of this.entries) {
      if (entry.sourceEntryId === id) entry.sourceEntryId = null;
    }
    if (coreNuid) {
      this.engine.commands.card.permanentDelete({
        worldId: this.worldId,
        actor,
        nuid: coreNuid,
      });
      this.entryIdToCoreNuid.delete(id);
      this.coreNuidToEntryId.delete(coreNuid);
    }
  }

  private evaluateComputedState(content: string): { bindings: Record<string, unknown>; errors: unknown[] } {
    const evaluated = evaluateLoreScript(content);
    return {
      bindings: { ...evaluated.stringBindings, ...evaluated.bindings },
      errors: evaluated.errors,
    };
  }

  private syncLoreScriptLinks(_entryId: number, content: string): void {
    if (!content) return;
    const linkRegex = /\[\[([^\]]+)\]\]\s*(>>|<<|<>|↔)\s*(?:([a-zA-Z0-9_ -]+)\s*(?:>>|<<|<>|↔))?\s*\[\[([^\]]+)\]\]/g;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(content)) !== null) {
      const sourceTitle = match[1].trim().toLowerCase();
      const targetTitle = match[4].trim().toLowerCase();
      const rawRel = match[2];
      const typeName = (match[3] || 'lore').trim();

      const source = this.entries.find((e) => e.deletedAt == null && e.title.trim().toLowerCase() === sourceTitle);
      const target = this.entries.find((e) => e.deletedAt == null && e.title.trim().toLowerCase() === targetTitle);

      if (!source || !target) continue;

      const isBidirectional = rawRel === '<>' || rawRel === '↔';
      const fromId = rawRel === '<<' ? target.id : source.id;
      const toId = rawRel === '<<' ? source.id : target.id;

      this.createConnection({
        sourceId: fromId,
        targetId: toId,
        type: typeName,
        isBidirectional,
      });
    }
  }

  listConnections(): ConnectionRecord[] {
    return [...this.connections];
  }

  createConnection(
    data: Partial<ConnectionRecord> & { sourceId: number; targetId: number; actor?: string },
  ): ConnectionRecord {
    const type = data.type || 'lore';
    const isBidirectional = Boolean(data.isBidirectional);

    const existing = this.connections.find((c) => {
      if (c.type !== type || c.isBidirectional !== isBidirectional) return false;
      if (c.sourceId === data.sourceId && c.targetId === data.targetId) return true;
      if (isBidirectional && c.sourceId === data.targetId && c.targetId === data.sourceId) return true;
      return false;
    });

    if (existing) return existing;

    const { actor, ...cleanData } = data;
    const record: ConnectionRecord = {
      id: this.nextConnectionId++,
      sourceId: data.sourceId,
      targetId: data.targetId,
      type,
      label: data.label ?? '',
      isBidirectional,
      routing: data.routing,
      lineStyle: data.lineStyle,
      animated: data.animated,
      flowType: data.flowType,
      color: data.color,
      createdAt: new Date().toISOString(),
      ...(cleanData as any),
    };
    this.connections.push(record);
    this.engine.commands.link.create({
      worldId: this.worldId,
      actor: actor ?? 'creator',
      link: this.toCoreLinkRecord(record),
    });
    return record;
  }

  updateConnection(
    id: number,
    updates: Partial<ConnectionRecord> & { actor?: string },
  ): ConnectionRecord | null {
    const conn = this.connections.find((c) => c.id === id);
    if (!conn) return null;
    const { actor, ...cleanUpdates } = updates;
    Object.assign(conn, cleanUpdates);
    const coreLink = this.toCoreLinkRecord(conn);
    this.engine.commands.link.update({
      worldId: this.worldId,
      actor: actor ?? 'creator',
      id: coreLink.id,
      updates: {
        sourceNuid: coreLink.sourceNuid,
        targetNuid: coreLink.targetNuid,
        relationshipType: coreLink.relationshipType,
        isBidirectional: coreLink.isBidirectional,
      },
    });
    return conn;
  }

  deleteConnection(id: number, actor = 'creator'): void {
    this.connections = this.connections.filter((c) => c.id !== id);
    this.engine.commands.link.delete({
      worldId: this.worldId,
      actor,
      id: `conn-${id}`,
    });
  }

  listCanvasObjects(): CanvasObjectRecord[] {
    return [...this.canvasObjects];
  }

  createCanvasObject(data: Partial<CanvasObjectRecord> & { type: string }): CanvasObjectRecord {
    const record: CanvasObjectRecord = {
      id: this.nextCanvasObjectId++,
      type: data.type,
      label: data.label ?? '',
      canvasX: data.canvasX ?? 0,
      canvasY: data.canvasY ?? 0,
      width: data.width ?? null,
      height: data.height ?? null,
      data: data.data ?? {},
      version: 1,
      canvasKey: data.canvasKey ?? 'default',
      createdAt: new Date().toISOString(),
    };
    this.canvasObjects.push(record);
    return record;
  }

  updateCanvasObject(id: number, updates: Partial<CanvasObjectRecord> & { expectedVersion?: number }): CanvasObjectRecord | null {
    const obj = this.canvasObjects.find((o) => o.id === id);
    if (!obj) return null;
    const { expectedVersion: _expectedVersion, ...rest } = updates;
    Object.assign(obj, rest);
    obj.version = (obj.version ?? 0) + 1;
    return obj;
  }

  deleteCanvasObject(id: number): void {
    this.canvasObjects = this.canvasObjects.filter((o) => o.id !== id);
  }

  listTags(): Array<TagRecord & { usageCount: number }> {
    return this.tags.map((t) => ({
      ...t,
      usageCount: this.entries.filter((e) => e.tags.includes(t.name)).length,
    }));
  }

  createTag(
    name: string,
    aiModifiers?: Record<string, number>,
    logicSnippet?: string,
    description?: string,
    category?: string,
    color?: string,
  ): TagRecord | null {
    const trimmed = name.trim();
    if (!trimmed || this.tags.some((t) => t.name === trimmed)) return null;
    const record: TagRecord = {
      id: this.nextTagId++,
      name: trimmed,
      aiModifiers: aiModifiers || {},
      logicSnippet: logicSnippet || '',
      description: description || '',
      category: category || 'behavioral',
      color: color || '#10b981',
      createdAt: new Date().toISOString(),
    };
    this.tags.push(record);
    return record;
  }

  renameTag(
    id: number,
    newName?: string,
    aiModifiers?: Record<string, number>,
    logicSnippet?: string,
    description?: string,
    category?: string,
    color?: string,
  ): TagRecord | null {
    const tag = this.tags.find((t) => t.id === id);
    if (!tag) return null;

    if (newName !== undefined) {
      const trimmed = newName.trim();
      if (!trimmed) return null;

      const oldName = tag.name;
      tag.name = trimmed;

      for (const entry of this.entries) {
        if (entry.tags.includes(oldName)) {
          entry.tags = Array.from(new Set(entry.tags.map((t) => (t === oldName ? trimmed : t))));
        }
      }
    }

    if (aiModifiers !== undefined) tag.aiModifiers = aiModifiers;
    if (logicSnippet !== undefined) tag.logicSnippet = logicSnippet;
    if (description !== undefined) tag.description = description;
    if (category !== undefined) tag.category = category;
    if (color !== undefined) tag.color = color;

    return tag;
  }

  deleteTag(id: number, force = false): boolean {
    const tag = this.tags.find((t) => t.id === id);
    if (!tag) return false;
    const usage = this.entries.filter((e) => e.tags.includes(tag.name)).length;
    if (usage > 0 && !force) return false;

    if (usage > 0) {
      for (const entry of this.entries) {
        entry.tags = entry.tags.filter((t) => t !== tag.name);
      }
    }

    this.tags = this.tags.filter((t) => t.id !== id);
    return true;
  }

  listTagDefinitions(projectId = 'default'): TagDefinitionRecord[] {
    return this.tagDefinitions.filter(
      (td) => td.projectId === projectId || td.projectId === 'default',
    );
  }

  getTagDefinition(idOrName: string): TagDefinitionRecord | null {
    const query = idOrName.toLowerCase().trim();
    return (
      this.tagDefinitions.find(
        (td) => td.id.toLowerCase() === query || td.name.toLowerCase() === query,
      ) || null
    );
  }

  createTagDefinition(data: Partial<TagDefinitionRecord>, projectId = 'default'): TagDefinitionRecord | null {
    const name = (data.name || '').trim();
    if (!name) return null;

    const existing = this.tagDefinitions.find(
      (td) => td.projectId === projectId && td.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) return null;

    const now = new Date().toISOString();
    const id = data.id || `tag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const record: TagDefinitionRecord = {
      id,
      projectId,
      name,
      category: data.category || 'physical',
      color: data.color || '#666666',
      description: data.description || '',
      modifiers: Array.isArray(data.modifiers) ? data.modifiers : [],
      conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
      requires: Array.isArray(data.requires) ? data.requires : [],
      createdAt: now,
      updatedAt: now,
    };

    this.tagDefinitions.push(record);
    return record;
  }

  updateTagDefinition(idOrName: string, data: Partial<TagDefinitionRecord>): TagDefinitionRecord | null {
    const item = this.getTagDefinition(idOrName);
    if (!item) return null;

    if (data.name !== undefined) {
      const trimmed = data.name.trim();
      if (!trimmed) return null;
      const dup = this.tagDefinitions.find(
        (td) =>
          td.projectId === item.projectId &&
          td.id !== item.id &&
          td.name.toLowerCase() === trimmed.toLowerCase(),
      );
      if (dup) return null;
      item.name = trimmed;
    }

    if (data.category !== undefined) item.category = data.category;
    if (data.color !== undefined) item.color = data.color;
    if (data.description !== undefined) item.description = data.description;
    if (Array.isArray(data.modifiers)) item.modifiers = data.modifiers;
    if (Array.isArray(data.conflicts)) item.conflicts = data.conflicts;
    if (Array.isArray(data.requires)) item.requires = data.requires;
    item.updatedAt = new Date().toISOString();

    return item;
  }

  deleteTagDefinition(idOrName: string): boolean {
    const item = this.getTagDefinition(idOrName);
    if (!item) return false;
    this.tagDefinitions = this.tagDefinitions.filter((td) => td.id !== item.id);
    return true;
  }

  validateTags(activeTagNamesOrIds: string[]): {
    valid: boolean;
    conflicts: string[];
    missingRequirements: string[];
  } {
    const activeKeys = new Set<string>();
    const activeDefs: TagDefinitionRecord[] = [];

    const map = new Map<string, TagDefinitionRecord>();
    for (const td of this.tagDefinitions) {
      map.set(td.id.toLowerCase(), td);
      map.set(td.name.toLowerCase(), td);
    }

    for (const raw of activeTagNamesOrIds) {
      const clean = String(raw).trim().toLowerCase();
      if (!clean) continue;
      activeKeys.add(clean);
      const def = map.get(clean);
      if (def) {
        activeDefs.push(def);
        activeKeys.add(def.id.toLowerCase());
        activeKeys.add(def.name.toLowerCase());
      }
    }

    const conflicts: string[] = [];
    const missingRequirements: string[] = [];

    for (const def of activeDefs) {
      for (const conf of def.conflicts) {
        const confClean = conf.trim().toLowerCase();
        if (confClean && activeKeys.has(confClean)) {
          const confDef = map.get(confClean);
          const confName = confDef ? confDef.name : conf;
          const msg = `${def.name} conflicts with ${confName}`;
          if (!conflicts.includes(msg)) conflicts.push(msg);
        }
      }

      for (const req of def.requires) {
        const reqClean = req.trim().toLowerCase();
        if (reqClean && !activeKeys.has(reqClean)) {
          const reqDef = map.get(reqClean);
          const reqName = reqDef ? reqDef.name : req;
          const msg = `${def.name} requires ${reqName}`;
          if (!missingRequirements.includes(msg)) missingRequirements.push(msg);
        }
      }
    }

    return {
      valid: conflicts.length === 0 && missingRequirements.length === 0,
      conflicts,
      missingRequirements,
    };
  }

  listLinkTypes(): Array<LinkTypeRecord & { usageCount: number }> {
    return this.linkTypes.map((lt) => ({
      ...lt,
      usageCount: this.connections.filter((c) => c.type === lt.name).length,
    }));
  }

  createLinkType(name: string): LinkTypeRecord | null {
    const trimmed = name.trim();
    if (!trimmed || this.linkTypes.some((lt) => lt.name === trimmed)) return null;
    const record: LinkTypeRecord = {
      id: this.nextLinkTypeId++,
      name: trimmed,
      createdAt: new Date().toISOString(),
    };
    this.linkTypes.push(record);
    return record;
  }

  renameLinkType(id: number, newName: string): LinkTypeRecord | null {
    const lt = this.linkTypes.find((l) => l.id === id);
    if (!lt) return null;
    const trimmed = newName.trim();
    if (!trimmed) return null;

    const oldName = lt.name;
    lt.name = trimmed;

    for (const conn of this.connections) {
      if (conn.type === oldName) {
        conn.type = trimmed;
      }
    }

    return lt;
  }

  deleteLinkType(id: number, force = false): boolean {
    const lt = this.linkTypes.find((l) => l.id === id);
    if (!lt) return false;
    const usage = this.connections.filter((c) => c.type === lt.name).length;
    if (usage > 0 && !force) return false;

    if (usage > 0) {
      for (const conn of this.connections) {
        if (conn.type === lt.name) {
          conn.type = 'lore';
        }
      }
    }

    this.linkTypes = this.linkTypes.filter((l) => l.id !== id);
    return true;
  }

  listMaps(parentMapId?: string | null, projectId?: string | null): MapRecord[] {
    return this.maps.filter((m) => {
      if (parentMapId !== undefined && parentMapId !== null && parentMapId !== '') {
        if (parentMapId === 'root' && m.parentMapId !== null) return false;
        if (parentMapId !== 'root' && m.parentMapId !== parentMapId) return false;
      }
      if (projectId !== undefined && projectId !== null && projectId !== '' && m.projectId !== projectId) return false;
      return true;
    });
  }

  getMap(id: string): (MapRecord & { pins: MapPinRecord[]; zones: MapZoneRecord[] }) | null {
    const map = this.maps.find((m) => m.id === id);
    if (!map) return null;
    const pins = this.mapPins.filter((p) => p.mapId === id);
    const zones = this.mapZones.filter((z) => z.mapId === id);
    return { ...map, pins, zones };
  }

  getMapHierarchy(id: string): MapRecord[] {
    const chain: MapRecord[] = [];
    const seen = new Set<string>();
    let current = this.maps.find((m) => m.id === id);

    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      chain.push(current);
      current = current.parentMapId ? this.maps.find((m) => m.id === current?.parentMapId) : undefined;
    }

    return chain.reverse();
  }

  createMap(data: any): MapRecord {
    const now = new Date().toISOString();
    const title = data.title || data.name || 'New World';
    const record: MapRecord = {
      id: randomUUID(),
      title,
      name: title,
      description: data.description ?? '',
      scaleType: data.scaleType ?? 'planet',
      gridType: data.gridType ?? 'none',
      gridSize: typeof data.gridSize === 'number' ? data.gridSize : 32,
      backgroundData: data.backgroundData ?? {},
      parentMapId: data.parentMapId ?? null,
      projectId: data.projectId ?? 'default',
      scale: typeof data.scale === 'number' ? data.scale : 1,
      width: typeof data.width === 'number' ? data.width : 2000,
      height: typeof data.height === 'number' ? data.height : 1400,
      metadata: data.metadata ?? {},
      createdAt: now,
      updatedAt: now,
    };
    this.maps.push(record);
    return record;
  }

  updateMap(id: string, updates: any): MapRecord | null {
    const map = this.maps.find((m) => m.id === id);
    if (!map) return null;
    if (updates.title && !updates.name) updates.name = updates.title;
    if (updates.name && !updates.title) updates.title = updates.name;
    Object.assign(map, updates);
    map.updatedAt = new Date().toISOString();
    return map;
  }

  deleteMap(id: string): void {
    const deleted = this.maps.find((m) => m.id === id);
    const nextParentId = deleted?.parentMapId ?? null;
    this.maps = this.maps
      .filter((m) => m.id !== id)
      .map((m) => (m.parentMapId === id ? { ...m, parentMapId: nextParentId } : m));
    this.mapPins = this.mapPins
      .filter((p) => p.mapId !== id)
      .map((p) => (p.childMapId === id ? { ...p, childMapId: null } : p));
    this.mapZones = this.mapZones.filter((z) => z.mapId !== id);
  }

  listMapPins(mapId?: string | null, entityId?: string | null): MapPinRecord[] {
    return this.mapPins.filter((p) => {
      if (mapId && p.mapId !== mapId) return false;
      if (entityId && String(p.entityId) !== String(entityId)) return false;
      return true;
    });
  }

  createMapPin(mapId: string, data: any): MapPinRecord {
    const title = data.title || data.label || 'New Pin';
    const record: MapPinRecord = {
      id: randomUUID(),
      mapId,
      entityId: data.entityId ?? null,
      title,
      label: title,
      x: Number(data.x) || 0,
      y: Number(data.y) || 0,
      icon: data.icon ?? 'pin_default',
      childMapId: data.childMapId ?? null,
      tags: Array.isArray(data.tags) ? data.tags : [],
      color: data.color ?? null,
      createdAt: new Date().toISOString(),
    };
    this.mapPins.push(record);
    return record;
  }

  updateMapPin(id: string, updates: any): MapPinRecord | null {
    const pin = this.mapPins.find((p) => p.id === id);
    if (!pin) return null;
    if (updates.title && !updates.label) updates.label = updates.title;
    if (updates.label && !updates.title) updates.title = updates.label;
    Object.assign(pin, updates);
    return pin;
  }

  deleteMapPin(id: string): void {
    this.mapPins = this.mapPins.filter((p) => p.id !== id);
  }

  listMapZones(mapId?: string | null): MapZoneRecord[] {
    return this.mapZones.filter((z) => {
      if (mapId && z.mapId !== mapId) return false;
      return true;
    });
  }

  createMapZone(mapId: string, data: any): MapZoneRecord {
    const title = data.title || data.label || 'New Zone';
    const polygon = data.polygonPoints ?? data.polygon ?? [];
    const color = data.fillColor ?? data.color ?? 'rgba(255, 0, 0, 0.2)';
    const record: MapZoneRecord = {
      id: randomUUID(),
      mapId,
      title,
      label: title,
      polygonPoints: polygon,
      polygon,
      fillColor: color,
      color,
      inheritableTags: Array.isArray(data.inheritableTags) ? data.inheritableTags : [],
      entityId: data.entityId ? String(data.entityId) : null,
      createdAt: new Date().toISOString(),
    };
    this.mapZones.push(record);
    return record;
  }

  updateMapZone(id: string, updates: any): MapZoneRecord | null {
    const zone = this.mapZones.find((z) => z.id === id);
    if (!zone) return null;
    if (updates.title && !updates.label) updates.label = updates.title;
    if (updates.label && !updates.title) updates.title = updates.label;
    if (updates.polygonPoints && !updates.polygon) updates.polygon = updates.polygonPoints;
    if (updates.polygon && !updates.polygonPoints) updates.polygonPoints = updates.polygon;
    if (updates.fillColor && !updates.color) updates.color = updates.fillColor;
    if (updates.color && !updates.fillColor) updates.fillColor = updates.color;
    if (updates.entityId !== undefined) updates.entityId = updates.entityId ? String(updates.entityId) : null;
    Object.assign(zone, updates);
    return zone;
  }

  deleteMapZone(id: string): void {
    this.mapZones = this.mapZones.filter((z) => z.id !== id);
  }

  listPublishedManifests(): PublishedManifestRecord[] {
    return this.publishedManifests;
  }

  createPublishedManifest(input: any): PublishedManifestRecord {
    const id = input.id || `manifest-${Date.now().toString(36)}`;
    const manifest: PublishedManifestRecord = {
      id,
      title: input.title || 'Untitled Manifest',
      description: input.description || '',
      icon: input.icon || 'Sparkles',
      version: input.version || '1.0.0',
      isEnabled: input.isEnabled ?? true,
      entryCount: input.entryCount || 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...input,
    };
    this.publishedManifests.push(manifest);
    return manifest;
  }

  getPublishedManifest(id: string): PublishedManifestRecord | null {
    return this.publishedManifests.find((m) => m.id === id) ?? null;
  }

  updatePublishedManifest(id: string, updates: Partial<PublishedManifestRecord>): PublishedManifestRecord | null {
    const idx = this.publishedManifests.findIndex((m) => m.id === id);
    if (idx !== -1) {
      this.publishedManifests[idx] = { ...this.publishedManifests[idx], ...updates, updatedAt: new Date().toISOString() };
      return this.publishedManifests[idx];
    }
    return null;
  }

  deletePublishedManifest(id: string): boolean {
    const prevLen = this.publishedManifests.length;
    this.publishedManifests = this.publishedManifests.filter((m) => m.id !== id);
    return this.publishedManifests.length < prevLen;
  }

  getLoreScriptSnapshot(): {
    generation: number;
    documents: LoreScriptDoc[];
    variables: LoreScriptVar[];
    tasks: LoreScriptTask[];
    stats: LoreScriptStat[];
  } {
    return {
      generation: this.loreScriptGeneration,
      documents: [...this.loreScriptDocuments],
      variables: [...this.loreScriptVariables],
      tasks: [...this.loreScriptTasks],
      stats: [...this.loreScriptStats],
    };
  }

  pushLoreScriptSnapshot(data: {
    expectedGeneration?: number;
    documents: LoreScriptDoc[];
    variables: LoreScriptVar[];
    tasks: LoreScriptTask[];
    stats: LoreScriptStat[];
    actor?: string;
  }): { conflict?: boolean; snapshot?: ReturnType<LoreDatabase['getLoreScriptSnapshot']> } {
    if (data.expectedGeneration !== undefined && data.expectedGeneration !== this.loreScriptGeneration) {
      return { conflict: true };
    }

    this.loreScriptGeneration += 1;
    this.loreScriptDocuments = [...data.documents];
    this.loreScriptVariables = [...data.variables];
    this.loreScriptTasks = [...data.tasks];
    this.loreScriptStats = [...data.stats];

    const world = this.engine.store.getWorld(this.worldId);
    this.logicalTick = Math.max(world.tick, this.logicalTick) + 1;
    world.tick = this.logicalTick;
    this.engine.journal.append({
      worldId: this.worldId,
      tick: this.logicalTick,
      type: 'LoreScriptSnapshotPushed',
      actor: data.actor ?? 'creator',
      payload: {
        generation: this.loreScriptGeneration,
        documentCount: this.loreScriptDocuments.length,
        variableCount: this.loreScriptVariables.length,
      },
    });

    return { snapshot: this.getLoreScriptSnapshot() };
  }

  storeMedia(storageKey: string, mimeType: string, dataBase64: string, entryId: number | null): void {
    this.mediaAssets.set(storageKey, {
      storageKey,
      mimeType,
      dataBase64,
      entryId,
      createdAt: new Date().toISOString(),
    });
  }

  getMedia(storageKey: string): MediaAsset | null {
    return this.mediaAssets.get(storageKey) ?? null;
  }

  listCinematicScenes(canvasKey?: string): CinematicSceneRecord[] {
    if (canvasKey) {
      return this.cinematicScenes.filter((s) => s.canvasKey === canvasKey);
    }
    return this.cinematicScenes;
  }

  createCinematicScene(input: any): CinematicSceneRecord {
    const scene: CinematicSceneRecord = {
      id: input.id || `cinematic-${this.nextCinematicSceneId++}`,
      canvasKey: input.canvasKey || 'default',
      title: input.title || 'Untitled Scene',
      description: input.description || '',
      nodes: input.nodes || [],
      edges: input.edges || [],
      variables: input.variables || {},
      entryRefs: input.entryRefs || [],
      mediaRefs: input.mediaRefs || [],
      startNodeId: input.startNodeId || null,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.cinematicScenes.push(scene);
    return scene;
  }

  getCinematicScene(id: string): CinematicSceneRecord | null {
    return this.cinematicScenes.find((s) => s.id === id) ?? null;
  }

  updateCinematicScene(id: string, updates: Partial<CinematicSceneRecord>): CinematicSceneRecord | null {
    const scene = this.cinematicScenes.find((s) => s.id === id);
    if (!scene) return null;
    Object.assign(scene, updates);
    scene.updatedAt = new Date().toISOString();
    scene.version = (scene.version || 1) + 1;
    return scene;
  }

  deleteCinematicScene(id: string): boolean {
    const prevLen = this.cinematicScenes.length;
    this.cinematicScenes = this.cinematicScenes.filter((s) => s.id !== id);
    return this.cinematicScenes.length < prevLen;
  }

  duplicateCinematicScene(id: string): CinematicSceneRecord | null {
    const orig = this.getCinematicScene(id);
    if (!orig) return null;
    return this.createCinematicScene({
      ...orig,
      id: undefined,
      title: `${orig.title} (Copy)`,
      nodes: structuredClone(orig.nodes || []),
      edges: structuredClone(orig.edges || []),
    });
  }

  listBooks(): any[] {
    return this.books.map((b) => this.getBook(b.id));
  }

  getBook(id: string): any {
    const b = this.books.find((x) => x.id === id);
    if (!b) return null;
    return {
      ...b,
      chapters: this.bookChapters
        .filter((c) => c.bookId === id)
        .sort((a, x) => a.position - x.position)
        .map((c) => ({
          ...c,
          blocks: this.bookBlocks.filter((bk) => bk.chapterId === c.id).sort((a, x) => a.position - x.position),
        })),
    };
  }

  createBook(data: any): any {
    const book = {
      id: randomUUID(),
      title: data.title || 'Untitled book',
      subtitle: data.subtitle || '',
      description: data.description || '',
      bookType: data.bookType || 'story',
      coverData: data.coverData || {},
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.books.push(book);
    return this.getBook(book.id);
  }

  updateBook(id: string, data: any): any {
    const book = this.books.find((x) => x.id === id);
    if (book) {
      Object.assign(book, data);
      book.updatedAt = new Date().toISOString();
      book.version++;
    }
    return this.getBook(id);
  }

  deleteBook(id: string): void {
    this.books = this.books.filter((x) => x.id !== id);
    this.bookChapters = this.bookChapters.filter((x) => x.bookId !== id);
  }

  duplicateBook(id: string): any {
    const book = this.getBook(id);
    if (!book) return null;
    const newBook = this.createBook({ ...book, title: `${book.title} (Copy)` });
    for (const c of book.chapters) {
      const newC = this.createBookChapter(newBook.id, { ...c });
      for (const b of c.blocks) {
        this.createBookBlock(newC.id, { ...b });
      }
    }
    return this.getBook(newBook.id);
  }

  createBookChapter(bookId: string, data: any): any {
    const count = this.bookChapters.filter((c) => c.bookId === bookId).length;
    const pos = data.position !== undefined ? data.position : count;
    this.bookChapters.filter((c) => c.bookId === bookId && c.position >= pos).forEach((c) => c.position++);
    const chapter = {
      id: randomUUID(),
      bookId,
      title: data.title || 'Untitled Chapter',
      description: data.description || '',
      position: pos,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.bookChapters.push(chapter);
    return chapter;
  }

  updateBookChapter(id: string, data: any): any {
    const chapter = this.bookChapters.find((x) => x.id === id);
    if (chapter) {
      Object.assign(chapter, data);
      chapter.updatedAt = new Date().toISOString();
    }
    return chapter;
  }

  deleteBookChapter(id: string): void {
    this.bookChapters = this.bookChapters.filter((x) => x.id !== id);
    this.bookBlocks = this.bookBlocks.filter((x) => x.chapterId !== id);
  }

  createBookBlock(chapterId: string, data: any): any {
    const count = this.bookBlocks.filter((b) => b.chapterId === chapterId).length;
    const pos = data.position !== undefined ? data.position : count;
    this.bookBlocks.filter((b) => b.chapterId === chapterId && b.position >= pos).forEach((b) => b.position++);
    const block = {
      id: randomUUID(),
      chapterId,
      blockType: data.blockType || 'prose',
      content: data.content || {},
      position: pos,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.bookBlocks.push(block);
    return block;
  }

  updateBookBlock(id: string, data: any): any {
    const block = this.bookBlocks.find((x) => x.id === id);
    if (block) {
      Object.assign(block, data);
      block.updatedAt = new Date().toISOString();
    }
    return block;
  }

  deleteBookBlock(id: string): void {
    this.bookBlocks = this.bookBlocks.filter((x) => x.id !== id);
  }

  listProjectTasks(filter?: { discipline?: string; status?: string; milestone?: string }): ProjectTaskRecord[] {
    let result = [...this.projectTasks];
    if (filter?.discipline && filter.discipline !== 'all') {
      result = result.filter((t) => t.discipline === filter.discipline);
    }
    if (filter?.status && filter.status !== 'all') {
      result = result.filter((t) => t.status === filter.status);
    }
    if (filter?.milestone && filter.milestone !== 'all') {
      result = result.filter((t) => t.milestone === filter.milestone);
    }
    return result;
  }

  getProjectTask(id: string): ProjectTaskRecord | undefined {
    return this.projectTasks.find((t) => t.id === id);
  }

  createProjectTask(data: Partial<ProjectTaskRecord>): ProjectTaskRecord {
    const now = new Date().toISOString();
    const task: ProjectTaskRecord = {
      id: data.id || `task-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      projectId: data.projectId || this.worldId,
      title: data.title || 'Untitled Task',
      description: data.description || '',
      completed: Boolean(data.completed || data.status === 'done'),
      status: data.status || (data.completed ? 'done' : 'backlog'),
      priority: data.priority || 'medium',
      discipline: data.discipline || 'worldbuilding',
      milestone: data.milestone || 'General',
      targetEntityId: data.targetEntityId,
      targetEntityTitle: data.targetEntityTitle,
      targetChapterId: data.targetChapterId,
      targetChapterTitle: data.targetChapterTitle,
      targetWordCount: data.targetWordCount,
      currentWordCount: data.currentWordCount || 0,
      sourceOrigin: data.sourceOrigin || 'manual',
      tags: data.tags || [],
      dueDate: data.dueDate,
      createdAt: now,
      updatedAt: now,
    };
    this.projectTasks.unshift(task);
    this.saveState();
    return task;
  }

  updateProjectTask(id: string, updates: Partial<ProjectTaskRecord>): ProjectTaskRecord | null {
    const idx = this.projectTasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const existing = this.projectTasks[idx];
    const isCompleted = updates.completed !== undefined ? updates.completed : (updates.status ? updates.status === 'done' : existing.completed);
    const updated: ProjectTaskRecord = {
      ...existing,
      ...updates,
      completed: isCompleted,
      status: updates.status || (updates.completed ? 'done' : existing.status === 'done' && !updates.completed ? 'backlog' : existing.status),
      updatedAt: new Date().toISOString(),
    };
    this.projectTasks[idx] = updated;
    this.saveState();
    return updated;
  }

  deleteProjectTask(id: string): boolean {
    const initialLen = this.projectTasks.length;
    this.projectTasks = this.projectTasks.filter((t) => t.id !== id);
    if (this.projectTasks.length !== initialLen) {
      this.saveState();
      return true;
    }
    return false;
  }

  batchCreateProjectTasks(tasks: Partial<ProjectTaskRecord>[]): ProjectTaskRecord[] {
    const created: ProjectTaskRecord[] = [];
    for (const t of tasks) {
      created.push(this.createProjectTask(t));
    }
    return created;
  }

  scanProjectPendingTasks(): TaskAutoScanResults {
    const existingTitles = new Set(this.entries.map((e) => (e.title || '').trim().toLowerCase()));
    const existingTaskTitles = new Set(this.projectTasks.map((t) => (t.title || '').trim().toLowerCase()));

    const unlinkedWikilinks: Array<{ targetName: string; sourceEntryTitle: string; sourceEntryId: number }> = [];
    const incompleteCards: Array<{ entryId: number; title: string; type: string; missingFields: string[] }> = [];
    const markdownTodos: Array<{ text: string; sourceTitle: string; sourceId: number }> = [];
    const suggestedTasks: Partial<ProjectTaskRecord>[] = [];

    for (const entry of this.entries) {
      const text = `${entry.body || ''} ${entry.content || ''}`;

      const linkMatches = text.matchAll(/\[\[(.*?)\]\]/g);
      for (const m of linkMatches) {
        const target = m[1].trim();
        if (target && !existingTitles.has(target.toLowerCase())) {
          unlinkedWikilinks.push({
            targetName: target,
            sourceEntryTitle: entry.title || 'Untitled Card',
            sourceEntryId: entry.id,
          });
          const candidateTitle = `Create Lore Card: [[${target}]]`;
          if (!existingTaskTitles.has(candidateTitle.toLowerCase())) {
            suggestedTasks.push({
              title: candidateTitle,
              description: `Referenced in card "${entry.title}" (${entry.type || 'Card'}) as an unlinked wikilink.`,
              discipline: 'worldbuilding',
              milestone: 'Unresolved Lore References',
              priority: 'high',
              targetEntityId: entry.id,
              targetEntityTitle: entry.title,
              sourceOrigin: 'unresolved_wikilink',
              tags: ['wikilink', 'unlinked', entry.type || 'SIG'],
            });
            existingTaskTitles.add(candidateTitle.toLowerCase());
          }
        }
      }

      const missing: string[] = [];
      const tags = Array.isArray(entry.tags) ? entry.tags : [];
      if (!entry.body || entry.body.trim().length < 20) {
        missing.push('Prose Lore Body');
      }
      if (tags.includes('WIP') || tags.includes('draft') || tags.includes('todo')) {
        missing.push('Card flagged as WIP/Draft');
      }
      if (missing.length > 0) {
        incompleteCards.push({
          entryId: entry.id,
          title: entry.title || 'Untitled Card',
          type: entry.type || 'SIG',
          missingFields: missing,
        });
        const candidateTitle = `Flesh out: "${entry.title || 'Untitled Card'}"`;
        if (!existingTaskTitles.has(candidateTitle.toLowerCase())) {
          suggestedTasks.push({
            title: candidateTitle,
            description: `Card is incomplete (${missing.join(', ')}). Add attributes, mechanical tags, or narrative summary.`,
            discipline: entry.type === 'CHA' || entry.type === 'ITM' ? 'mechanics' : 'worldbuilding',
            milestone: 'Incomplete Cards & Drafts',
            priority: 'medium',
            targetEntityId: entry.id,
            targetEntityTitle: entry.title,
            sourceOrigin: 'empty_field',
            tags: ['card-audit', entry.type || 'SIG'],
          });
          existingTaskTitles.add(candidateTitle.toLowerCase());
        }
      }

      const lines = text.split('\n');
      for (const line of lines) {
        const todoMatch = line.match(/^[-*]\s*\[\s*\]\s*(.+)$/i) || line.match(/TODO:\s*(.+)$/i);
        if (todoMatch) {
          const itemText = todoMatch[1].trim();
          markdownTodos.push({
            text: itemText,
            sourceTitle: entry.title || 'Untitled Card',
            sourceId: entry.id,
          });
          if (!existingTaskTitles.has(itemText.toLowerCase())) {
            suggestedTasks.push({
              title: itemText,
              description: `Extracted from checklist in "${entry.title}".`,
              discipline: 'narrative',
              milestone: 'Draft Notes & To-Dos',
              priority: 'medium',
              targetEntityId: entry.id,
              targetEntityTitle: entry.title,
              sourceOrigin: 'todo_tag',
              tags: ['checklist', 'note-todo'],
            });
            existingTaskTitles.add(itemText.toLowerCase());
          }
        }
      }
    }

    return {
      unlinkedWikilinks,
      incompleteCards,
      markdownTodos,
      suggestedTasks,
    };
  }
}

export const dbInstances = new Map<string, LoreDatabase>();

export function getDatabase(worldId: string = 'default', options?: LoreDatabaseOptions): LoreDatabase {
  if (options?.dbPath || options?.journalPath) {
    return new LoreDatabase(worldId, options);
  }
  if (!dbInstances.has(worldId)) {
    dbInstances.set(worldId, new LoreDatabase(worldId));
  }
  return dbInstances.get(worldId)!;
}

export const db: LoreDatabase = new Proxy({} as LoreDatabase, {
  get(_target, prop) {
    const inst = getDatabase('default');
    const val = Reflect.get(inst, prop, inst);
    return typeof val === 'function' ? val.bind(inst) : val;
  },
  set(_target, prop, value) {
    return Reflect.set(getDatabase('default'), prop, value);
  },
  has(_target, prop) {
    return Reflect.has(getDatabase('default'), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(getDatabase('default'));
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(getDatabase('default'), prop);
  },
});

export function saveMimirMemoryToDisk(filePath: string, snapshot: MimirMemorySnapshot): void {
  writeFileAtomicSync(filePath, JSON.stringify(snapshot, null, 2));
}

export function loadMimirMemoryFromDisk(filePath: string): MimirMemorySnapshot | null {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.version === 1 &&
      Array.isArray(parsed.assimilatedPatterns) &&
      Array.isArray(parsed.assimilatedCases)
    ) {
      return parsed as MimirMemorySnapshot;
    }
    return null;
  } catch {
    quarantineCorruptJsonSync(resolved);
    return null;
  }
}

export function saveSituationalCortexSnapshot(filePath: string, snapshot: SituationalCortexSnapshot): void {
  writeFileAtomicSync(filePath, JSON.stringify(snapshot, null, 2));
}

export function loadSituationalCortexSnapshot(filePath: string): SituationalCortexSnapshot | null {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.day === 'number' &&
      parsed.generalOverlay &&
      parsed.fitTable
    ) {
      return parsed as SituationalCortexSnapshot;
    }
    return null;
  } catch {
    quarantineCorruptJsonSync(resolved);
    return null;
  }
}

export function appendCortexAuditEventsJsonl(filePath: string, events: readonly CortexAuditEvent[]): number {
  if (!Array.isArray(events) || events.length === 0) return 0;
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const lines = `${events.map((e) => JSON.stringify(e)).join('\n')}\n`;
  fs.appendFileSync(resolved, lines, 'utf8');
  return events.length;
}

export function saveYggdrasilLexiconToDisk(filePath: string, snapshot: YggdrasilLexiconSnapshot): void {
  const payload =
    snapshot.synsets.length > 1000
      ? JSON.stringify(snapshot)
      : JSON.stringify(snapshot, null, 2);
  writeFileAtomicSync(filePath, payload);
}

export function loadYggdrasilLexiconFromDisk(filePath: string): YggdrasilLexiconSnapshot | null {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.version === 1 && Array.isArray(parsed.synsets)) {
      return parsed as YggdrasilLexiconSnapshot;
    }
    return null;
  } catch {
    quarantineCorruptJsonSync(resolved);
    return null;
  }
}

export interface WorldVaultSnapshot {
  version: 1;
  cardEnvelopeVersion?: number;
  savedAt: string;
  worldId: string;
  tick: number;
  settings: CoreWorldSettings;
  cards: CoreCardRecord[];
  links: CoreLinkRecord[];
  epistemicEvents: EpistemicEventRecord[];
  memories: EpisodicMemoryRecord[];
  whispers?: CoreWhisperRecord[];
  dismissedWhisperIds?: string[];
  recentChanges?: ChangeLogEntry[];
  nuidAliases?: CoreNuidAliasRecord[];
  actions?: RegisteredActionRecord[];
}

export function filterColdCards(cards: readonly CoreCardRecord[]): CoreCardRecord[] {
  return cards.filter(
    (c) =>
      !c.deleted &&
      (String(c.fields?.status ?? '').toLowerCase() === 'cold' ||
        c.fields?.cold_storage === 'true' ||
        (c.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage')),
  );
}

export function hashWorldVaultContent(snapshot: WorldVaultSnapshot): string {
  const rest: Record<string, unknown> = { ...snapshot };
  delete rest.savedAt;
  return createHash('sha256').update(stableJsonStringify(rest)).digest('hex');
}

const MAX_SAVED_VAULT_META_CACHE = 64;
const LAST_SAVED_VAULT_META = new Map<string, { hash: string; size: number; mtimeMs: number }>();

function setLastSavedVaultMeta(resolved: string, entry: { hash: string; size: number; mtimeMs: number }): void {
  if (LAST_SAVED_VAULT_META.has(resolved)) {
    LAST_SAVED_VAULT_META.delete(resolved);
  }
  LAST_SAVED_VAULT_META.set(resolved, entry);
  while (LAST_SAVED_VAULT_META.size > MAX_SAVED_VAULT_META_CACHE) {
    const oldest = LAST_SAVED_VAULT_META.keys().next().value;
    if (oldest === undefined) break;
    LAST_SAVED_VAULT_META.delete(oldest);
  }
}

export interface ColdVaultRowStreamer {
  hasColdStubs(): boolean;
  forEachColdRow(
    visitor: (row: { readonly card: CoreCardRecord; readonly links: readonly CoreLinkRecord[] }) => void,
  ): void;
}

export interface IncrementalVaultDelta {
  readonly changedCards?: readonly CoreCardRecord[];
  readonly deletedNuids?: readonly string[];
  readonly addedLinks?: readonly CoreLinkRecord[];
  readonly tick?: number;
}

export interface SaveWorldVaultOptions {
  readonly coldStreamer?: ColdVaultRowStreamer;
  readonly skipContentHash?: boolean;
  readonly incrementalDelta?: IncrementalVaultDelta;
  readonly walPath?: string;
}

export interface LoadWorldVaultOptions {
  readonly walPath?: string;
}

const LEGACY_VAULT_DELTA_SUFFIX = '.delta.jsonl';
const MAX_DELTA_FILE_BYTES = 2 * 1024 * 1024;
const PENDING_CHECKPOINT_BYTES_BY_WAL = new Map<string, number>();

/**
 * Resolves the workspace WAL file path corresponding to a vault JSON path, matching
 * `resolveWorkspacePaths` (`odin-vault-delta.wal.jsonl` for default, `delta.wal.jsonl`
 * for named workspaces, `<base>.wal.jsonl` otherwise).
 */
export function resolveVaultWalPath(vaultPath: string): string {
  const resolved = path.resolve(vaultPath);
  const dir = path.dirname(resolved);
  const base = path.basename(resolved);
  if (base === 'odin-personal-vault.json') {
    return path.join(dir, 'odin-vault-delta.wal.jsonl');
  }
  if (base === 'vault.json') {
    return path.join(dir, 'delta.wal.jsonl');
  }
  const stem = base.endsWith('.json') ? base.slice(0, -5) : base;
  return path.join(dir, `${stem}.wal.jsonl`);
}

function unlinkLegacyVaultDeltaIfExists(resolvedVaultPath: string): void {
  const legacyDeltaPath = `${resolvedVaultPath}${LEGACY_VAULT_DELTA_SUFFIX}`;
  try {
    if (fs.existsSync(legacyDeltaPath)) {
      fs.unlinkSync(legacyDeltaPath);
    }
  } catch {
    // non-fatal cleanup
  }
}

function getPendingCheckpointBytes(walPath: string): number {
  const resolvedWal = path.resolve(walPath);
  const cached = PENDING_CHECKPOINT_BYTES_BY_WAL.get(resolvedWal);
  if (cached !== undefined) return cached;
  if (!fs.existsSync(resolvedWal)) {
    PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
    return 0;
  }
  let bytes = 0;
  try {
    forEachJsonlLineChunked(resolvedWal, (line, _byteOffset, byteLength) => {
      if (line.indexOf('vault_checkpoint') === -1) return;
      try {
        const rec = JSON.parse(line) as { type?: unknown };
        if (rec?.type === 'vault_checkpoint') {
          bytes += byteLength;
        }
      } catch {
        // ignore corrupt trailing line
      }
    });
  } catch {
    return MAX_DELTA_FILE_BYTES;
  }
  PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, bytes);
  return bytes;
}

function appendVaultCheckpointToWalSync(
  walPath: string,
  delta: IncrementalVaultDelta,
): void {
  const resolvedWal = path.resolve(walPath);
  const entries: Record<string, unknown>[] = [];
  if (Array.isArray(delta.changedCards)) {
    for (const card of delta.changedCards) {
      if (!card || !card.nuid) continue;
      entries.push({ type: 'vault_checkpoint', op: 'card', card });
    }
  }
  if (Array.isArray(delta.deletedNuids)) {
    for (const nuid of delta.deletedNuids) {
      if (!nuid) continue;
      entries.push({ type: 'vault_checkpoint', op: 'del', nuid });
    }
  }
  if (Array.isArray(delta.addedLinks)) {
    for (const link of delta.addedLinks) {
      if (!link) continue;
      entries.push({ type: 'vault_checkpoint', op: 'link', link });
    }
  }
  if (typeof delta.tick === 'number') {
    entries.push({ type: 'vault_checkpoint', op: 'meta', tick: delta.tick });
  }
  if (entries.length === 0) return;
  const prevBytes = getPendingCheckpointBytes(resolvedWal);
  const written = appendVaultWalDeltas(resolvedWal, entries, { throwOnError: true });
  PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, prevBytes + written);
}

/**
 * Compacts only `type: 'vault_checkpoint'` records out of `walPath` while preserving
 * `changes_spill` and ROM overlay (`put`/`delete`) lines verbatim. Unlinks `walPath`
 * only if zero lines remain.
 */
function compactVaultCheckpointsFromWalSync(
  walPath: string,
  resolvedVaultPath: string,
): void {
  unlinkLegacyVaultDeltaIfExists(resolvedVaultPath);
  const resolvedWal = path.resolve(walPath);
  if (!fs.existsSync(resolvedWal)) {
    PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
    return;
  }
  const tmpPath = `${resolvedWal}.compact.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let fd: number | null = null;
  let droppedCheckpoints = 0;
  let keptLines = 0;
  const batch: string[] = [];
  const flushBatch = (): void => {
    if (batch.length === 0) return;
    if (fd === null) {
      fd = fs.openSync(tmpPath, 'w');
    }
    fs.writeFileSync(fd, batch.join(''), 'utf8');
    batch.length = 0;
  };
  try {
    forEachJsonlLineChunked(resolvedWal, (line) => {
      if (line.indexOf('vault_checkpoint') !== -1) {
        try {
          const parsed = JSON.parse(line) as { type?: unknown };
          if (parsed?.type === 'vault_checkpoint') {
            droppedCheckpoints += 1;
            return;
          }
        } catch {
          // preserve non-parseable non-checkpoint lines verbatim
        }
      }
      batch.push(`${line}\n`);
      keptLines += 1;
      if (batch.length >= 64) flushBatch();
    });
    if (droppedCheckpoints === 0) {
      if (fd !== null) {
        fs.closeSync(fd);
        fd = null;
      }
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
      return;
    }
    if (keptLines === 0) {
      if (fd !== null) {
        fs.closeSync(fd);
        fd = null;
      }
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      fs.unlinkSync(resolvedWal);
      PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
      return;
    }
    flushBatch();
    if (fd !== null) {
      fs.closeSync(fd);
      fd = null;
    }
    fs.renameSync(tmpPath, resolvedWal);
    PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
  } catch {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup error
    }
  }
}

interface LegacyCheckpointRecord {
  type?: unknown;
  op?: string;
  card?: CoreCardRecord;
  nuid?: string;
  link?: CoreLinkRecord;
  tick?: number;
}

function migrateLegacyVaultDeltaIfExists(
  resolvedVaultPath: string,
  resolvedWal: string,
): { migrated: boolean; fallbackUnmigrated: boolean } {
  const legacyPath = `${resolvedVaultPath}${LEGACY_VAULT_DELTA_SUFFIX}`;
  if (!fs.existsSync(legacyPath)) {
    return { migrated: false, fallbackUnmigrated: false };
  }
  try {
    let batch: Record<string, unknown>[] = [];
    let migratedBytes = 0;
    const flushBatch = (): void => {
      if (batch.length === 0) return;
      migratedBytes += appendVaultWalDeltas(resolvedWal, batch, { throwOnError: true });
      batch = [];
    };
    forEachJsonlLineChunked(legacyPath, (line) => {
      let rec: LegacyCheckpointRecord;
      try {
        rec = JSON.parse(line) as LegacyCheckpointRecord;
      } catch {
        return;
      }
      if (rec.op === 'card' && rec.card?.nuid) {
        batch.push({ type: 'vault_checkpoint', op: 'card', card: rec.card });
      } else if (rec.op === 'del' && rec.nuid) {
        batch.push({ type: 'vault_checkpoint', op: 'del', nuid: rec.nuid });
      } else if (rec.op === 'link' && rec.link) {
        batch.push({ type: 'vault_checkpoint', op: 'link', link: rec.link });
      } else if (rec.op === 'meta' && typeof rec.tick === 'number') {
        batch.push({ type: 'vault_checkpoint', op: 'meta', tick: rec.tick });
      } else {
        return;
      }
      if (batch.length >= 64) flushBatch();
    });
    flushBatch();
    if (PENDING_CHECKPOINT_BYTES_BY_WAL.has(resolvedWal)) {
      PENDING_CHECKPOINT_BYTES_BY_WAL.set(
        resolvedWal,
        (PENDING_CHECKPOINT_BYTES_BY_WAL.get(resolvedWal) ?? 0) + migratedBytes,
      );
    }
    fs.unlinkSync(legacyPath);
    return { migrated: true, fallbackUnmigrated: false };
  } catch {
    return { migrated: false, fallbackUnmigrated: true };
  }
}

function replayVaultCheckpointsOntoSnapshot(
  resolvedVaultPath: string,
  snapshot: WorldVaultSnapshot,
  walPath: string,
): WorldVaultSnapshot {
  const resolvedWal = path.resolve(walPath);
  const migration = migrateLegacyVaultDeltaIfExists(resolvedVaultPath, resolvedWal);
  const legacyPath = `${resolvedVaultPath}${LEGACY_VAULT_DELTA_SUFFIX}`;
  const hasWal = fs.existsSync(resolvedWal);
  if (!hasWal && !migration.fallbackUnmigrated) {
    PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, 0);
    return snapshot;
  }

  let cardByNuid: Map<string, CoreCardRecord> | null = null;
  let links: CoreLinkRecord[] | null = null;
  let tick = snapshot.tick;
  let appliedCount = 0;

  const ensureContainers = (): void => {
    if (cardByNuid !== null) return;
    cardByNuid = new Map<string, CoreCardRecord>();
    for (const c of snapshot.cards) {
      if (c?.nuid) cardByNuid.set(c.nuid, c);
    }
    links = [...snapshot.links];
  };

  const applyCheckpointRecord = (rec: LegacyCheckpointRecord): void => {
    if (rec.op === 'card' && rec.card?.nuid) {
      ensureContainers();
      cardByNuid!.set(rec.card.nuid, hydratePersistedCard(rec.card));
      appliedCount += 1;
    } else if (rec.op === 'del' && rec.nuid) {
      ensureContainers();
      cardByNuid!.delete(rec.nuid);
      appliedCount += 1;
    } else if (rec.op === 'link' && rec.link) {
      ensureContainers();
      links!.push(rec.link);
      appliedCount += 1;
    } else if (rec.op === 'meta' && typeof rec.tick === 'number') {
      tick = rec.tick;
      appliedCount += 1;
    }
  };

  if (migration.fallbackUnmigrated && fs.existsSync(legacyPath)) {
    forEachJsonlLineChunked(legacyPath, (line) => {
      try {
        applyCheckpointRecord(JSON.parse(line) as LegacyCheckpointRecord);
      } catch {
        // ignore truncated trailing line on crash recovery
      }
    });
  }

  let checkpointBytes = 0;
  if (hasWal) {
    forEachJsonlLineChunked(resolvedWal, (line, _byteOffset, byteLength) => {
      if (line.indexOf('vault_checkpoint') === -1) return;
      try {
        const rec = JSON.parse(line) as LegacyCheckpointRecord;
        if (rec?.type !== 'vault_checkpoint') return;
        checkpointBytes += byteLength;
        applyCheckpointRecord(rec);
      } catch {
        // ignore truncated trailing line on crash recovery
      }
    });
  }
  PENDING_CHECKPOINT_BYTES_BY_WAL.set(resolvedWal, checkpointBytes);

  if (appliedCount === 0) return snapshot;
  return {
    ...snapshot,
    tick,
    cards: cardByNuid ? Array.from(cardByNuid.values()) : snapshot.cards,
    links: links ?? snapshot.links,
  };
}

function writeCompactWorldDirectAtomicSync(
  filePath: string,
  world: CoreWorldState,
  activeWhispers: readonly CoreWhisperRecord[],
  dismissedWhisperIds: readonly string[],
  coldStreamer?: ColdVaultRowStreamer,
): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let fd: number | null = null;
  const hasCold = Boolean(coldStreamer?.hasColdStubs());

  const writeBatch = (parts: string[], state: { first: boolean }) => {
    if (parts.length === 0) return;
    const prefix = state.first ? '' : ',';
    state.first = false;
    fs.writeSync(fd as number, `${prefix}${parts.join(',')}`, null, 'utf8');
    parts.length = 0;
  };

  try {
    fd = fs.openSync(tmpPath, 'w');
    const savedAt = new Date().toISOString();
    fs.writeSync(
      fd,
      `{"version":1,"cardEnvelopeVersion":${CARD_ENVELOPE_VERSION},"savedAt":${JSON.stringify(savedAt)},"worldId":${JSON.stringify(world.worldId)},"tick":${JSON.stringify(world.tick)},"settings":${JSON.stringify(world.settings)},"cards":[`,
      null,
      'utf8',
    );
    const cardState = { first: true };
    const cardParts: string[] = [];
    for (const c of world.cards.values()) {
      if (!c || c.deleted || isDerivedCartridgeCard(c)) continue;
      const s = JSON.stringify(compactCardForPersistence(c));
      if (s !== undefined) cardParts.push(s);
      if (cardParts.length >= 64) writeBatch(cardParts, cardState);
    }
    if (hasCold && coldStreamer) {
      coldStreamer.forEachColdRow((row) => {
        const c = row?.card;
        if (!c || !c.nuid || c.deleted || world.cards.has(c.nuid)) return;
        const s = JSON.stringify(compactCardForPersistence(c));
        if (s !== undefined) cardParts.push(s);
        if (cardParts.length >= 64) writeBatch(cardParts, cardState);
      });
    }
    writeBatch(cardParts, cardState);

    fs.writeSync(fd, '],"links":[', null, 'utf8');
    const linkState = { first: true };
    const linkParts: string[] = [];
    const seenLinkIds = hasCold ? new Set<string>() : null;
    for (const l of world.links) {
      if (!l || isDerivedCartridgeLink(l)) continue;
      if (seenLinkIds && l.id) seenLinkIds.add(l.id);
      const s = JSON.stringify(l);
      if (s !== undefined) linkParts.push(s);
      if (linkParts.length >= 128) writeBatch(linkParts, linkState);
    }
    if (hasCold && coldStreamer && seenLinkIds) {
      coldStreamer.forEachColdRow((row) => {
        const rowLinks = row?.links;
        if (!Array.isArray(rowLinks)) return;
        for (const l of rowLinks) {
          if (!l || !l.id || seenLinkIds.has(l.id)) continue;
          seenLinkIds.add(l.id);
          const s = JSON.stringify(l);
          if (s !== undefined) linkParts.push(s);
          if (linkParts.length >= 128) writeBatch(linkParts, linkState);
        }
      });
    }
    writeBatch(linkParts, linkState);

    const writeArr = (arr: readonly unknown[], batchSize: number) => {
      const st = { first: true };
      const parts: string[] = [];
      for (let i = 0; i < arr.length; i += 1) {
        const s = JSON.stringify(arr[i]);
        if (s !== undefined) parts.push(s);
        if (parts.length >= batchSize) writeBatch(parts, st);
      }
      writeBatch(parts, st);
    };

    fs.writeSync(fd, '],"epistemicEvents":[', null, 'utf8');
    writeArr(world.epistemicEvents, 64);
    fs.writeSync(fd, '],"memories":[', null, 'utf8');
    writeArr(world.memories, 64);
    fs.writeSync(fd, '],"whispers":[', null, 'utf8');
    writeArr(activeWhispers.slice(-500), 64);
    fs.writeSync(fd, ']', null, 'utf8');
    if (dismissedWhisperIds.length > 0) {
      fs.writeSync(fd, `,"dismissedWhisperIds":${JSON.stringify(dismissedWhisperIds.slice(-1000))}`, null, 'utf8');
    }
    if (world.changes.length > 0) {
      fs.writeSync(fd, `,"recentChanges":${JSON.stringify(world.changes.slice(-100))}`, null, 'utf8');
    }
    if (world.nuidAliases.size > 0) {
      fs.writeSync(fd, `,"nuidAliases":${JSON.stringify(Array.from(world.nuidAliases.values()))}`, null, 'utf8');
    }
    if (world.actions && world.actions.size > 0) {
      fs.writeSync(fd, `,"actions":${JSON.stringify(Array.from(world.actions.values()))}`, null, 'utf8');
    }
    fs.writeSync(fd, '}', null, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, resolved);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup error
    }
    throw err;
  }
}

export function saveWorldVaultToDisk(
  filePath: string,
  world: CoreWorldState,
  options?: SaveWorldVaultOptions,
): void {
  const activeWhispers: CoreWhisperRecord[] = [];
  const dismissedWhisperIds: string[] = [];
  for (const w of world.whispers.values()) {
    if (!w) continue;
    if (w.dismissed) {
      dismissedWhisperIds.push(w.id);
    } else {
      activeWhispers.push(w);
    }
  }
  const resolved = path.resolve(filePath);
  const walPath = options?.walPath ? path.resolve(options.walPath) : resolveVaultWalPath(resolved);
  if (options?.incrementalDelta && fs.existsSync(resolved)) {
    if (getPendingCheckpointBytes(walPath) < MAX_DELTA_FILE_BYTES) {
      appendVaultCheckpointToWalSync(walPath, options.incrementalDelta);
      LAST_SAVED_VAULT_META.delete(resolved);
      return;
    }
  }
  const hasCold = Boolean(options?.coldStreamer?.hasColdStubs());
  const useStreamingCompact =
    Boolean(options?.skipContentHash) ||
    hasCold ||
    world.cards.size > 500 ||
    world.links.length > 1000;
  if (useStreamingCompact) {
    writeCompactWorldDirectAtomicSync(
      filePath,
      world,
      activeWhispers,
      dismissedWhisperIds,
      options?.coldStreamer,
    );
    compactVaultCheckpointsFromWalSync(walPath, resolved);
    LAST_SAVED_VAULT_META.delete(resolved);
    return;
  }
  const snapshot: WorldVaultSnapshot = {
    version: 1,
    cardEnvelopeVersion: CARD_ENVELOPE_VERSION,
    savedAt: new Date().toISOString(),
    worldId: world.worldId,
    tick: world.tick,
    settings: world.settings,
    cards: Array.from(world.cards.values()).filter((c) => !c.deleted && !isDerivedCartridgeCard(c)),
    links: world.links.filter((l) => l && !isDerivedCartridgeLink(l)),
    epistemicEvents: world.epistemicEvents,
    memories: world.memories,
    whispers: activeWhispers.slice(-500),
    ...(dismissedWhisperIds.length > 0 ? { dismissedWhisperIds: dismissedWhisperIds.slice(-1000) } : {}),
    ...(world.changes.length > 0 ? { recentChanges: world.changes.slice(-100) } : {}),
    ...(world.nuidAliases.size > 0 ? { nuidAliases: Array.from(world.nuidAliases.values()) } : {}),
    ...(world.actions && world.actions.size > 0 ? { actions: Array.from(world.actions.values()) } : {}),
  };
  let nextHash: string | null = null;
  const getNextHash = () => {
    if (nextHash === null) nextHash = hashWorldVaultContent(snapshot);
    return nextHash;
  };
  if (fs.existsSync(resolved)) {
    let cacheMatchedFile = false;
    try {
      const st = fs.statSync(resolved);
      const cached = LAST_SAVED_VAULT_META.get(resolved);
      if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs) {
        cacheMatchedFile = true;
        if (cached.hash === getNextHash()) {
          if (getPendingCheckpointBytes(walPath) > 0) {
            compactVaultCheckpointsFromWalSync(walPath, resolved);
          }
          return;
        }
      }
    } catch {
      // Fall through to disk comparison below.
    }
    if (!cacheMatchedFile) {
      try {
        const stBefore = fs.statSync(resolved);
        // Skip cold full-file re-parse + stableJsonStringify on multi-MB vaults to avoid
        // holding two parsed copies in RAM under the 96 MB heap profile.
        if (stBefore.size <= 4 * 1024 * 1024) {
          const prev = JSON.parse(fs.readFileSync(resolved, 'utf8')) as WorldVaultSnapshot;
          if (prev && typeof prev === 'object' && prev.version === 1) {
            const hydratedPrev: WorldVaultSnapshot = Array.isArray(prev.cards)
              ? { ...prev, cards: prev.cards.map(hydratePersistedCard) }
              : prev;
            const prevHash = hashWorldVaultContent(hydratedPrev);
            setLastSavedVaultMeta(resolved, { hash: prevHash, size: stBefore.size, mtimeMs: stBefore.mtimeMs });
            if (prevHash === getNextHash()) {
              if (getPendingCheckpointBytes(walPath) > 0) {
                compactVaultCheckpointsFromWalSync(walPath, resolved);
              }
              return;
            }
          }
        }
      } catch {
        // Rewrite when the previous canon file cannot be compared.
      }
    }
  }
  const diskSnapshot = {
    ...snapshot,
    cards: snapshot.cards.map(compactCardForPersistence),
  };
  writeFileAtomicSync(filePath, JSON.stringify(diskSnapshot, null, 2));
  compactVaultCheckpointsFromWalSync(walPath, resolved);
  try {
    const stAfter = fs.statSync(resolved);
    setLastSavedVaultMeta(resolved, { hash: getNextHash(), size: stAfter.size, mtimeMs: stAfter.mtimeMs });
  } catch {
    LAST_SAVED_VAULT_META.delete(resolved);
  }
}

const STREAM_VAULT_ARRAY_KEYS = new Set([
  'cards',
  'links',
  'epistemicEvents',
  'memories',
  'whispers',
  'dismissedWhisperIds',
  'recentChanges',
  'nuidAliases',
]);

function streamParseWorldVaultSync(resolved: string): WorldVaultSnapshot | null {
  const CHUNK_BYTES = 64 * 1024;
  const rawBuf = Buffer.allocUnsafe(CHUNK_BYTES);
  const decoder = new StringDecoder('utf8');
  const fd = fs.openSync(resolved, 'r');
  let buf = '';
  let pos = 0;
  let eof = false;

  const fill = (): boolean => {
    if (eof) return false;
    const bytesRead = fs.readSync(fd, rawBuf, 0, CHUNK_BYTES, null);
    if (bytesRead <= 0) {
      eof = true;
      const tail = decoder.end();
      if (tail) buf += tail;
      return buf.length > pos;
    }
    const piece = decoder.write(rawBuf.subarray(0, bytesRead));
    if (piece) buf += piece;
    return true;
  };

  const compactIfNeeded = (): void => {
    if (pos > 32768) {
      buf = buf.slice(pos);
      pos = 0;
    }
  };

  const ensureAvail = (minChars = 1): boolean => {
    while (buf.length - pos < minChars && !eof) {
      fill();
    }
    return buf.length - pos >= minChars;
  };

  const skipWs = (): void => {
    while (true) {
      while (pos < buf.length) {
        const c = buf.charCodeAt(pos);
        if (c === 32 || c === 9 || c === 10 || c === 13) pos += 1;
        else return;
      }
      compactIfNeeded();
      if (!fill()) return;
    }
  };

  const peekCode = (): number => {
    if (!ensureAvail(1)) return -1;
    return buf.charCodeAt(pos);
  };

  const readBalancedJsonSlice = (): string => {
    compactIfNeeded();
    if (!ensureAvail(1)) throw new SyntaxError('Unexpected end of JSON');
    const start = pos;
    const first = buf.charCodeAt(pos);

    if (first === 34) {
      // Quoted string
      pos += 1;
      let escaped = false;
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          pos += 1;
          if (escaped) {
            escaped = false;
          } else if (c === 92) {
            escaped = true;
          } else if (c === 34) {
            return buf.slice(start, pos);
          }
        }
        if (!fill()) throw new SyntaxError('Unterminated JSON string');
      }
    }

    if (first === 123 || first === 91) {
      // Object or array
      let depth = 0;
      let inStr = false;
      let escaped = false;
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          pos += 1;
          if (inStr) {
            if (escaped) {
              escaped = false;
            } else if (c === 92) {
              escaped = true;
            } else if (c === 34) {
              inStr = false;
            }
          } else if (c === 34) {
            inStr = true;
          } else if (c === 123 || c === 91) {
            depth += 1;
          } else if (c === 125 || c === 93) {
            depth -= 1;
            if (depth === 0) {
              return buf.slice(start, pos);
            }
          }
        }
        if (!fill()) throw new SyntaxError('Unterminated JSON container');
      }
    }

    // Primitive (number, true, false, null)
    while (true) {
      while (pos < buf.length) {
        const c = buf.charCodeAt(pos);
        if (c === 44 || c === 125 || c === 93 || c === 32 || c === 9 || c === 10 || c === 13) {
          if (pos === start) throw new SyntaxError('Unexpected token in JSON');
          return buf.slice(start, pos);
        }
        pos += 1;
      }
      if (!fill()) {
        if (pos === start) throw new SyntaxError('Unexpected end of JSON');
        return buf.slice(start, pos);
      }
    }
  };

  try {
    skipWs();
    if (peekCode() !== 123) throw new SyntaxError('Expected top-level JSON object');
    pos += 1;

    const out: Record<string, unknown> = {};
    let firstProp = true;
    while (true) {
      skipWs();
      const ch = peekCode();
      if (ch === 125) {
        pos += 1;
        break;
      }
      if (!firstProp) {
        if (ch !== 44) throw new SyntaxError('Expected "," in top-level JSON object');
        pos += 1;
        skipWs();
      }
      firstProp = false;
      if (peekCode() !== 34) throw new SyntaxError('Expected JSON property name');
      const key = JSON.parse(readBalancedJsonSlice()) as string;
      skipWs();
      if (peekCode() !== 58) throw new SyntaxError('Expected ":" after JSON property name');
      pos += 1;
      skipWs();

      if (STREAM_VAULT_ARRAY_KEYS.has(key) && peekCode() === 91) {
        pos += 1;
        const arr: unknown[] = [];
        let firstElem = true;
        while (true) {
          skipWs();
          const ech = peekCode();
          if (ech === 93) {
            pos += 1;
            break;
          }
          if (!firstElem) {
            if (ech !== 44) throw new SyntaxError(`Expected "," in "${key}" array`);
            pos += 1;
            skipWs();
          }
          firstElem = false;
          const elemSlice = readBalancedJsonSlice();
          const parsedElem = JSON.parse(elemSlice);
          arr.push(key === 'cards' ? hydratePersistedCard(parsedElem) : parsedElem);
        }
        out[key] = arr;
      } else {
        const valSlice = readBalancedJsonSlice();
        out[key] = JSON.parse(valSlice);
      }
    }

    skipWs();
    if (peekCode() !== -1) throw new SyntaxError('Unexpected trailing characters in JSON');

    if (
      out.version === 1 &&
      Array.isArray(out.cards) &&
      Array.isArray(out.links)
    ) {
      return out as unknown as WorldVaultSnapshot;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

export function loadWorldVaultFromDisk(
  filePath: string,
  options?: LoadWorldVaultOptions,
): WorldVaultSnapshot | null {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return null;
  const walPath = options?.walPath ? path.resolve(options.walPath) : resolveVaultWalPath(resolved);
  try {
    const snap = streamParseWorldVaultSync(resolved);
    return snap ? replayVaultCheckpointsOntoSnapshot(resolved, snap, walPath) : null;
  } catch {
    quarantineCorruptJsonSync(resolved);
    return null;
  }
}

// ── Fractal Subject Workspaces (Save / Load / New from Template or Blank) ────

export type WorkspaceLexiconMode = 'seeded-9pos' | 'minimal-glue' | 'clone-current';

export interface FractalWorkspaceCachedStats {
  cardCount: number;
  linkCount: number;
  synsetCount: number;
  whisperCount: number;
  refineryCount: number;
  savedAtMs: number;
}

export interface FractalWorkspaceManifest {
  version: 1;
  id: string;
  name: string;
  subject: string;
  templateId: string;
  lexiconMode: WorkspaceLexiconMode;
  createdAt: string;
  updatedAt: string;
  notes?: string;
  cachedStats?: FractalWorkspaceCachedStats;
}

export interface WorkspaceTemplateAnchorCard {
  slug: string;
  title: string;
  sig: string;
  templateId?: string;
  content: string;
  relationToRoot: string;
  axis: 'taxonomic' | 'compositional' | 'spatial' | 'associative';
}

export interface WorkspaceTemplateDef {
  id: string;
  name: string;
  description: string;
  defaultSubject: string;
  anchorCards: readonly WorkspaceTemplateAnchorCard[];
}

export const FRACTAL_WORKSPACE_TEMPLATES: readonly WorkspaceTemplateDef[] = [
  {
    id: 'blank',
    name: 'Blank Slate (Root Only)',
    description: 'Clean 1-card Odin Core (RUNE) root anchor ready for freeform knowledge capture.',
    defaultSubject: 'General Knowledge',
    anchorCards: [],
  },
  {
    id: 'general-research',
    name: 'Research & Synthesis',
    description: 'Structured containers for Research Initiatives (PRJ), Primary Sources (REF), Core Concepts (CPT), and Institutions (ORG).',
    defaultSubject: 'Research & Knowledge Synthesis',
    anchorCards: [
      {
        slug: 'RESEARCH',
        title: 'Research Initiatives',
        sig: 'PRJ',
        templateId: 'project',
        content: 'Active research questions, experiments, and hypotheses.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'SOURCES',
        title: 'Primary Sources',
        sig: 'REF',
        templateId: 'reference-source',
        content: 'Verified papers, logs, documentation, and primary references.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'CONCEPTS',
        title: 'Core Concepts',
        sig: 'CPT',
        content: 'Grounded domain terminology and theoretical definitions.',
        relationToRoot: 'anchors_domain',
        axis: 'taxonomic',
      },
      {
        slug: 'ORGS',
        title: 'Organizations & Teams',
        sig: 'ORG',
        templateId: 'organization',
        content: 'Research institutions, working groups, and collaborators.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
    ],
  },
  {
    id: 'engineering-systems',
    name: 'Software & Systems Engineering',
    description: 'Containers for System Architecture (PRJ), Core Modules (MOD), Tooling & Infrastructure (TEC), and Runbooks (SKL).',
    defaultSubject: 'Software & Systems Engineering',
    anchorCards: [
      {
        slug: 'ARCH',
        title: 'System Architecture',
        sig: 'PRJ',
        templateId: 'project',
        content: 'Top-level engineering milestones, specs, and architectural decisions.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'MODULES',
        title: 'Core Modules',
        sig: 'MOD',
        templateId: 'code-module',
        content: 'Public contracts, libraries, services, and module boundaries.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'INFRA',
        title: 'Tooling & Infrastructure',
        sig: 'TEC',
        templateId: 'modern-technology',
        content: 'Build toolchains, storage engines, hardware, and protocols.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
      {
        slug: 'RUNBOOKS',
        title: 'Operational Runbooks',
        sig: 'SKL',
        content: 'Repeatable debugging workflows, verification checks, and deployment playbooks.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
    ],
  },
  {
    id: 'natural-sciences',
    name: 'Natural Sciences (Flora, Fauna & Ecology)',
    description: 'Containers for Ecosystems (ECO), Flora (FLO), Fauna (FAU), and Bioregions (REG).',
    defaultSubject: 'Botany, Ecology & Natural History',
    anchorCards: [
      {
        slug: 'ECOLOGY',
        title: 'Ecosystems & Biomes',
        sig: 'ECO',
        content: 'Trophic networks, climates, habitats, and ecological balances.',
        relationToRoot: 'anchors_domain',
        axis: 'spatial',
      },
      {
        slug: 'FLORA',
        title: 'Flora Taxonomy',
        sig: 'FLO',
        templateId: 'flora-v2-1',
        content: 'Trees, herbs, fungi, botanical anatomy, and growth cycles.',
        relationToRoot: 'anchors_domain',
        axis: 'taxonomic',
      },
      {
        slug: 'FAUNA',
        title: 'Fauna Taxonomy',
        sig: 'FAU',
        templateId: 'fauna-v2-1',
        content: 'Animal species, behavior, physiology, and ecological niches.',
        relationToRoot: 'anchors_domain',
        axis: 'taxonomic',
      },
      {
        slug: 'REGIONS',
        title: 'Natural Regions',
        sig: 'REG',
        content: 'Geographic basins, valleys, watersheds, and terrain zones.',
        relationToRoot: 'anchors_domain',
        axis: 'spatial',
      },
    ],
  },
  {
    id: 'culinary-craft',
    name: 'Culinary & Material Craft',
    description: 'Containers for Culinary Traditions (CUI), Ingredients & Tools (ITM), and Craft Techniques (SKL).',
    defaultSubject: 'Culinary Arts & Material Craft',
    anchorCards: [
      {
        slug: 'CUISINE',
        title: 'Culinary Traditions',
        sig: 'CUI',
        content: 'Dishes, flavor profiles, regional cuisine, and fermentation methods.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'TOOLS',
        title: 'Ingredients & Tools',
        sig: 'ITM',
        content: 'Raw ingredients, utensils, vessels, and thermal equipment.',
        relationToRoot: 'anchors_domain',
        axis: 'compositional',
      },
      {
        slug: 'TECHNIQUE',
        title: 'Preparation Techniques',
        sig: 'SKL',
        content: 'Cooking temperatures, knife cuts, timing sequences, and safety steps.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
    ],
  },
  {
    id: 'worldbuilding-canon',
    name: 'Creative Worldbuilding & Lore',
    description: 'Containers for Realm (WLD), Key Locations (LOC), Factions (FAC), Characters (CHA), and Historical Events (EVN).',
    defaultSubject: 'Creative Worldbuilding Canon',
    anchorCards: [
      {
        slug: 'REALM',
        title: 'Primary Realm',
        sig: 'WLD',
        content: 'Cosmology, continents, physical laws, and overarching setting canon.',
        relationToRoot: 'anchors_domain',
        axis: 'spatial',
      },
      {
        slug: 'LOCATIONS',
        title: 'Key Locations',
        sig: 'LOC',
        content: 'Cities, landmarks, citadels, and navigable spatial containers.',
        relationToRoot: 'anchors_domain',
        axis: 'spatial',
      },
      {
        slug: 'FACTIONS',
        title: 'Factions & Orders',
        sig: 'FAC',
        content: 'Guilds, dynasties, polities, and alliances.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
      {
        slug: 'CHARACTERS',
        title: 'Key Figures',
        sig: 'CHA',
        content: 'Protagonists, historical actors, and active entities.',
        relationToRoot: 'anchors_domain',
        axis: 'associative',
      },
      {
        slug: 'TIMELINE',
        title: 'Historical Chronicle',
        sig: 'EVN',
        content: 'Canonical eras, treaties, conflicts, and turning points.',
        relationToRoot: 'anchors_domain',
        axis: 'taxonomic',
      },
    ],
  },
];

export interface FractalWorkspacePaths {
  id: string;
  dir: string;
  manifestPath: string;
  vaultPath: string;
  lexiconPath: string;
  refineryPath: string;
  cortexPath?: string;
  cortexAuditPath?: string;
  romDir?: string;
  walPath?: string;
  isDefault: boolean;
}

export interface FractalWorkspaceSummary extends FractalWorkspaceManifest {
  isDefault: boolean;
  cardCount: number;
  linkCount: number;
  synsetCount: number;
  whisperCount: number;
  refineryCount: number;
}

export function sanitizeWorkspaceSlug(rawName: string): string {
  const clean = String(rawName ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 48);
  if (!clean || clean === '.' || clean === '..') {
    return 'workspace';
  }
  return clean;
}

export function resolveWorkspacePaths(dataRootDir: string, workspaceId: string): FractalWorkspacePaths {
  const resolvedRoot = path.resolve(dataRootDir);
  const raw = String(workspaceId ?? 'default').trim().toLowerCase();
  if (!raw || raw === 'default') {
    return {
      id: 'default',
      dir: resolvedRoot,
      manifestPath: path.join(resolvedRoot, 'odin-default-workspace.json'),
      vaultPath: path.join(resolvedRoot, 'odin-personal-vault.json'),
      lexiconPath: path.join(resolvedRoot, 'odin-yggdrasil-lexicon.json'),
      refineryPath: path.join(resolvedRoot, 'odin-training-refinery.jsonl'),
      cortexPath: path.join(resolvedRoot, 'odin-situational-cortex.json'),
      cortexAuditPath: path.join(resolvedRoot, 'odin-cortex-audit.jsonl'),
      romDir: path.join(resolvedRoot, 'rom'),
      walPath: path.join(resolvedRoot, 'odin-vault-delta.wal.jsonl'),
      isDefault: true,
    };
  }
  const safeId = sanitizeWorkspaceSlug(raw);
  const wsBaseDir = path.join(resolvedRoot, 'workspaces');
  const wsDir = path.resolve(wsBaseDir, safeId);
  const rel = path.relative(wsBaseDir, wsDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Invalid workspace slug "${workspaceId}"`);
  }
  return {
    id: safeId,
    dir: wsDir,
    manifestPath: path.join(wsDir, 'workspace.json'),
    vaultPath: path.join(wsDir, 'vault.json'),
    lexiconPath: path.join(wsDir, 'lexicon.json'),
    refineryPath: path.join(wsDir, 'refinery.jsonl'),
    cortexPath: path.join(wsDir, 'cortex.json'),
    cortexAuditPath: path.join(wsDir, 'cortex-audit.jsonl'),
    romDir: path.join(wsDir, 'rom'),
    walPath: path.join(wsDir, 'delta.wal.jsonl'),
    isDefault: false,
  };
}

export function saveWorkspaceManifest(manifestPath: string, manifest: FractalWorkspaceManifest): void {
  writeFileAtomicSync(manifestPath, JSON.stringify(manifest, null, 2));
}

export function loadWorkspaceManifest(manifestPath: string): FractalWorkspaceManifest | null {
  const resolved = path.resolve(manifestPath);
  if (!fs.existsSync(resolved)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.version === 1 && typeof parsed.id === 'string') {
      return parsed as FractalWorkspaceManifest;
    }
    return null;
  } catch {
    return null;
  }
}

export function countNonEmptyLinesFast(filePath: string): number {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return 0;
  let fd: number | null = null;
  try {
    fd = fs.openSync(resolved, 'r');
    const buf = Buffer.allocUnsafe(65536);
    let count = 0;
    let hasNonWsOnLine = false;
    while (true) {
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, null);
      if (bytesRead <= 0) break;
      for (let i = 0; i < bytesRead; i += 1) {
        const b = buf[i];
        if (b === 10) {
          if (hasNonWsOnLine) count += 1;
          hasNonWsOnLine = false;
        } else if (b !== 13 && b !== 32 && b !== 9) {
          hasNonWsOnLine = true;
        }
      }
    }
    if (hasNonWsOnLine) count += 1;
    return count;
  } catch {
    return 0;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

function maxExistingMtimeMs(filePaths: readonly string[]): number {
  let maxMs = 0;
  for (const fp of filePaths) {
    try {
      if (fs.existsSync(fp)) {
        const st = fs.statSync(fp);
        if (st.mtimeMs > maxMs) maxMs = st.mtimeMs;
      }
    } catch {
      // ignore stat failure
    }
  }
  return maxMs;
}

function inspectWorkspaceStats(
  paths: FractalWorkspacePaths,
  manifest?: FractalWorkspaceManifest | null,
): {
  cardCount: number;
  linkCount: number;
  synsetCount: number;
  whisperCount: number;
  refineryCount: number;
} {
  const cached = manifest?.cachedStats;
  if (cached && Number.isFinite(cached.savedAtMs)) {
    const newestFileMs = maxExistingMtimeMs([paths.vaultPath, paths.lexiconPath, paths.refineryPath]);
    if (cached.savedAtMs >= newestFileMs) {
      return {
        cardCount: cached.cardCount,
        linkCount: cached.linkCount,
        synsetCount: cached.synsetCount,
        whisperCount: cached.whisperCount,
        refineryCount: cached.refineryCount,
      };
    }
  }
  let cardCount = 0;
  let linkCount = 0;
  let whisperCount = 0;
  let synsetCount = 0;
  const vault = loadWorldVaultFromDisk(paths.vaultPath);
  if (vault) {
    cardCount = (vault.cards ?? []).filter((c) => !c.deleted).length;
    linkCount = (vault.links ?? []).length;
    whisperCount = (vault.whispers ?? []).filter((w) => !w.dismissed).length;
  }
  const lex = loadYggdrasilLexiconFromDisk(paths.lexiconPath);
  if (lex) {
    synsetCount = (lex.synsets ?? []).length;
  }
  const refineryCount = countNonEmptyLinesFast(paths.refineryPath);
  return { cardCount, linkCount, synsetCount, whisperCount, refineryCount };
}

export function listFractalWorkspaces(dataRootDir: string): FractalWorkspaceSummary[] {
  const resolvedRoot = path.resolve(dataRootDir);
  const out: FractalWorkspaceSummary[] = [];

  const defaultPaths = resolveWorkspacePaths(resolvedRoot, 'default');
  const defaultManifest = loadWorkspaceManifest(defaultPaths.manifestPath);
  const defaultStats = inspectWorkspaceStats(defaultPaths, defaultManifest);
  const nowIso = new Date().toISOString();
  out.push({
    version: 1,
    id: 'default',
    name: defaultManifest?.name ?? 'Default Canon Vault',
    subject: defaultManifest?.subject ?? 'Primary Odin Knowledge Canon',
    templateId: defaultManifest?.templateId ?? 'blank',
    lexiconMode: defaultManifest?.lexiconMode ?? 'seeded-9pos',
    createdAt: defaultManifest?.createdAt ?? nowIso,
    updatedAt: defaultManifest?.updatedAt ?? nowIso,
    ...(defaultManifest?.notes ? { notes: defaultManifest.notes } : {}),
    isDefault: true,
    ...defaultStats,
  });

  const wsBase = path.join(resolvedRoot, 'workspaces');
  if (fs.existsSync(wsBase)) {
    for (const ent of fs.readdirSync(wsBase, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      try {
        const wsPaths = resolveWorkspacePaths(resolvedRoot, ent.name);
        const manifest = loadWorkspaceManifest(wsPaths.manifestPath);
        if (!manifest) continue;
        const stats = inspectWorkspaceStats(wsPaths, manifest);
        out.push({
          ...manifest,
          isDefault: false,
          ...stats,
        });
      } catch {
        // Skip invalid directory names
      }
    }
  }

  return out;
}

export function deleteFractalWorkspace(dataRootDir: string, workspaceId: string): boolean {
  const raw = String(workspaceId ?? '').trim().toLowerCase();
  if (!raw || raw === 'default') return false;
  const wsPaths = resolveWorkspacePaths(dataRootDir, raw);
  if (wsPaths.isDefault || !fs.existsSync(wsPaths.dir)) return false;
  fs.rmSync(wsPaths.dir, { recursive: true, force: true });
  return true;
}

// ---------------------------------------------------------------------------
// Knowledge Cartridges (Concept #3): loadable, license-tagged knowledge packs
// Format: <dataRootDir>/cartridges/<slug>/{cartridge.json, payload.json}
// ---------------------------------------------------------------------------

export const KNOWLEDGE_CARTRIDGE_FORMAT = 'odin-knowledge-cartridge-v1' as const;

const PROTECTED_ROOT_ANCHOR_NUIDS = new Set<string>([
  'ODIN-RUNE-ROOT-FE-SYD',
  'ODIN-SYS-ROOT-FE-SYD',
]);

export interface KnowledgeCartridgeSourceRecord {
  id: string;
  title: string;
  license?: string;
  credit?: string;
  url?: string;
  cardCount: number;
}

export interface KnowledgeCartridgeStats {
  cardCount: number;
  linkCount: number;
  aliasCount: number;
  sourceCount: number;
  markCount: number;
}

export interface KnowledgeCartridgeManifest {
  version: 1;
  format: typeof KNOWLEDGE_CARTRIDGE_FORMAT;
  id: string;
  name: string;
  subject: string;
  description?: string;
  versionTag: string;
  license: string;
  credits: string;
  createdAt: string;
  updatedAt: string;
  stats: KnowledgeCartridgeStats;
}

export interface KnowledgeCartridgePayload {
  version: 1;
  format: typeof KNOWLEDGE_CARTRIDGE_FORMAT;
  cartridgeId: string;
  cards: CoreCardRecord[];
  links: CoreLinkRecord[];
  aliases: CoreNuidAliasRecord[];
  sources: KnowledgeCartridgeSourceRecord[];
  marks: string[];
}

export interface KnowledgeCartridgePaths {
  id: string;
  dir: string;
  manifestPath: string;
  payloadPath: string;
}

export interface SaveKnowledgeCartridgeInput {
  id?: string;
  name: string;
  subject?: string;
  description?: string;
  versionTag?: string;
  license: string;
  credits?: string;
  world?: CoreWorldState;
  cardNuids?: readonly string[];
  cards?: readonly CoreCardRecord[];
  links?: readonly CoreLinkRecord[];
  aliases?: readonly CoreNuidAliasRecord[];
  sources?: readonly KnowledgeCartridgeSourceRecord[];
  marks?: readonly string[];
}

export interface CartridgeIdentityOverlap {
  incomingNuid: string;
  incomingTitle: string;
  existingNuid: string;
  existingTitle: string;
  identityKey: string;
  mergeToken: string;
}

export interface MountedCartridgeRecord {
  id: string;
  name: string;
  license: string;
  credits: string;
  versionTag: string;
  subject: string;
  mountedAt: string;
  mountedCardNuids: string[];
  mountedLinkIds: string[];
  mountedAliasNuids: string[];
  addedMergeCandidates: Array<{ targetNuid: string; token: string }>;
  overlapCount: number;
  overlaps: CartridgeIdentityOverlap[];
  stats: KnowledgeCartridgeStats;
}

export interface MountedCartridgeIndex {
  readonly size: number;
  has(id: string): boolean;
  get(id: string): MountedCartridgeRecord | undefined;
  set(record: MountedCartridgeRecord): void;
  delete(id: string): boolean;
  list(): MountedCartridgeRecord[];
  clear(): void;
  findOwnerCartridgeForNuid(nuid: string): string | null;
}

export interface CartridgeMountResult {
  cartridgeId: string;
  manifest: KnowledgeCartridgeManifest;
  mountedCards: number;
  mountedLinks: number;
  mountedAliases: number;
  skippedNuidCollisions: string[];
  overlapCount: number;
  overlaps: CartridgeIdentityOverlap[];
  mountedAt: string;
}

export interface CartridgeUnmountResult {
  cartridgeId: string;
  unmounted: boolean;
  removedCards: number;
  removedLinks: number;
  removedAliases: number;
  removedWhispers: number;
}

export function sanitizeCartridgeSlug(raw: string): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (!clean || clean === '.' || clean === '..') {
    return 'cartridge';
  }
  return clean;
}

export function resolveCartridgePaths(dataRootDir: string, cartridgeId: string): KnowledgeCartridgePaths {
  const resolvedRoot = path.resolve(dataRootDir);
  const safeId = sanitizeCartridgeSlug(cartridgeId);
  const baseDir = path.join(resolvedRoot, 'cartridges');
  const cartDir = path.resolve(baseDir, safeId);
  const rel = path.relative(baseDir, cartDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Invalid cartridge id "${cartridgeId}"`);
  }
  return {
    id: safeId,
    dir: cartDir,
    manifestPath: path.join(cartDir, 'cartridge.json'),
    payloadPath: path.join(cartDir, 'payload.json'),
  };
}

export function createMountedCartridgeIndex(): MountedCartridgeIndex {
  const entries = new Map<string, MountedCartridgeRecord>();
  return {
    get size(): number {
      return entries.size;
    },
    has(id: string): boolean {
      return entries.has(sanitizeCartridgeSlug(id));
    },
    get(id: string): MountedCartridgeRecord | undefined {
      return entries.get(sanitizeCartridgeSlug(id));
    },
    set(record: MountedCartridgeRecord): void {
      entries.set(sanitizeCartridgeSlug(record.id), record);
    },
    delete(id: string): boolean {
      return entries.delete(sanitizeCartridgeSlug(id));
    },
    list(): MountedCartridgeRecord[] {
      return Array.from(entries.values());
    },
    clear(): void {
      entries.clear();
    },
    findOwnerCartridgeForNuid(nuid: string): string | null {
      for (const rec of entries.values()) {
        if (rec.mountedCardNuids.includes(nuid)) return rec.id;
      }
      return null;
    },
  };
}

function splitPipeFieldTokens(raw: unknown): string[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function appendPipeFieldToken(existingRaw: unknown, token: string): { next: string; added: boolean } {
  const tokens = splitPipeFieldTokens(existingRaw);
  const lowerToken = token.toLowerCase();
  if (tokens.some((t) => t.toLowerCase() === lowerToken)) {
    return { next: tokens.join(' | '), added: false };
  }
  tokens.push(token);
  return { next: tokens.join(' | '), added: true };
}

function removePipeFieldToken(existingRaw: unknown, token: string): string | undefined {
  const lowerToken = token.toLowerCase();
  const remaining = splitPipeFieldTokens(existingRaw).filter((t) => t.toLowerCase() !== lowerToken);
  return remaining.length > 0 ? remaining.join(' | ') : undefined;
}

function deriveCartridgeSources(
  cards: readonly CoreCardRecord[],
  explicitSources: readonly KnowledgeCartridgeSourceRecord[] | undefined,
  defaultLicense: string,
  defaultCredit: string,
): KnowledgeCartridgeSourceRecord[] {
  const byId = new Map<string, KnowledgeCartridgeSourceRecord>();
  for (const src of explicitSources ?? []) {
    if (!src || !String(src.title ?? src.id ?? '').trim()) continue;
    const key = String(src.id || src.title).trim();
    byId.set(key, {
      id: key,
      title: String(src.title || src.id).trim(),
      ...(src.license ? { license: String(src.license).trim() } : { license: defaultLicense }),
      ...(src.credit ? { credit: String(src.credit).trim() } : defaultCredit ? { credit: defaultCredit } : {}),
      ...(src.url ? { url: String(src.url).trim() } : {}),
      cardCount: Number.isFinite(src.cardCount) ? Number(src.cardCount) : 0,
    });
  }
  for (const card of cards) {
    const doc = String(card.fields?.source_doc ?? '').trim();
    if (!doc) continue;
    const url = String(card.fields?.source_url ?? '').trim();
    const license = String(card.fields?.source_license ?? '').trim() || defaultLicense;
    const credit = String(card.fields?.source_credit ?? '').trim() || defaultCredit;
    const existing = byId.get(doc);
    if (existing) {
      existing.cardCount += 1;
      if (!existing.url && url) existing.url = url;
    } else {
      byId.set(doc, {
        id: doc,
        title: doc,
        license,
        ...(credit ? { credit } : {}),
        ...(url ? { url } : {}),
        cardCount: 1,
      });
    }
  }
  return Array.from(byId.values());
}

function deriveCartridgeMarks(
  cards: readonly CoreCardRecord[],
  explicitMarks: readonly string[] | undefined,
): string[] {
  const marks = new Set<string>();
  for (const m of explicitMarks ?? []) {
    const clean = String(m ?? '').trim();
    if (clean) marks.add(clean);
  }
  for (const card of cards) {
    for (const tag of card.tags ?? []) {
      const t = String(tag ?? '').trim();
      if (t.toLowerCase().startsWith('mark:') && t.length > 5) {
        marks.add(t);
      }
    }
    const rawMarkField = String(card.fields?.marks ?? card.fields?.mark_set ?? '').trim();
    if (rawMarkField) {
      for (const part of rawMarkField.split(/[|,]/)) {
        const clean = part.trim();
        if (clean) marks.add(clean);
      }
    }
  }
  return Array.from(marks).sort();
}

export function saveKnowledgeCartridge(
  dataRootDir: string,
  input: SaveKnowledgeCartridgeInput,
): { manifest: KnowledgeCartridgeManifest; paths: KnowledgeCartridgePaths } {
  const name = String(input?.name ?? '').trim();
  if (!name) {
    throw new Error('Knowledge cartridge requires a non-empty name.');
  }
  const license = String(input?.license ?? '').trim();
  if (!license) {
    throw new Error('Knowledge cartridge requires a non-empty license (e.g. "CC-BY-4.0", "Apache-2.0", "MIT").');
  }
  const slug = sanitizeCartridgeSlug(input.id?.trim() || name);
  const paths = resolveCartridgePaths(dataRootDir, slug);
  const existingManifest = loadKnowledgeCartridgeManifest(dataRootDir, slug);
  const nowIso = new Date().toISOString();

  let rawCards: CoreCardRecord[] = [];
  let rawLinks: CoreLinkRecord[] = [];
  let rawAliases: CoreNuidAliasRecord[] = [];

  if (Array.isArray(input.cards)) {
    const filterSet = Array.isArray(input.cardNuids) && input.cardNuids.length > 0
      ? new Set(input.cardNuids.map((n) => String(n).trim()))
      : null;
    rawCards = input.cards.filter(
      (c) =>
        Boolean(c && c.nuid && !c.deleted) &&
        !PROTECTED_ROOT_ANCHOR_NUIDS.has(c.nuid) &&
        (!filterSet || filterSet.has(c.nuid)),
    );
    rawLinks = Array.isArray(input.links) ? [...input.links] : [];
    rawAliases = Array.isArray(input.aliases) ? [...input.aliases] : [];
  } else if (input.world) {
    const filterSet = Array.isArray(input.cardNuids) && input.cardNuids.length > 0
      ? new Set(input.cardNuids.map((n) => String(n).trim()))
      : null;
    for (const c of input.world.cards.values()) {
      if (!c || c.deleted || PROTECTED_ROOT_ANCHOR_NUIDS.has(c.nuid)) continue;
      if (filterSet && !filterSet.has(c.nuid)) continue;
      rawCards.push(c);
    }
    rawLinks = Array.isArray(input.links) ? [...input.links] : [...input.world.links];
    rawAliases = Array.isArray(input.aliases)
      ? [...input.aliases]
      : Array.from(input.world.nuidAliases.values());
  }

  const cardNuidSet = new Set<string>(rawCards.map((c) => c.nuid));
  const filteredLinks = rawLinks.filter(
    (l) => Boolean(l && l.id && cardNuidSet.has(l.sourceNuid) && cardNuidSet.has(l.targetNuid)),
  );
  const filteredAliases = rawAliases.filter(
    (a) => Boolean(a && a.aliasNuid && cardNuidSet.has(a.targetNuid)),
  );

  const clonedCards = structuredClone(rawCards) as CoreCardRecord[];
  const clonedLinks = structuredClone(filteredLinks) as CoreLinkRecord[];
  const clonedAliases = structuredClone(filteredAliases) as CoreNuidAliasRecord[];

  const credits = String(input.credits ?? '').trim();
  const sources = deriveCartridgeSources(clonedCards, input.sources, license, credits);
  const marks = deriveCartridgeMarks(clonedCards, input.marks);

  const stats: KnowledgeCartridgeStats = {
    cardCount: clonedCards.length,
    linkCount: clonedLinks.length,
    aliasCount: clonedAliases.length,
    sourceCount: sources.length,
    markCount: marks.length,
  };

  const manifest: KnowledgeCartridgeManifest = {
    version: 1,
    format: KNOWLEDGE_CARTRIDGE_FORMAT,
    id: paths.id,
    name,
    subject: String(input.subject ?? '').trim() || name,
    ...(typeof input.description === 'string' && input.description.trim()
      ? { description: input.description.trim() }
      : {}),
    versionTag: String(input.versionTag ?? '').trim() || '1.0.0',
    license,
    credits,
    createdAt: existingManifest?.createdAt ?? nowIso,
    updatedAt: nowIso,
    stats,
  };

  const payload: KnowledgeCartridgePayload = {
    version: 1,
    format: KNOWLEDGE_CARTRIDGE_FORMAT,
    cartridgeId: paths.id,
    cards: clonedCards,
    links: clonedLinks,
    aliases: clonedAliases,
    sources,
    marks,
  };

  const useCompact = clonedCards.length > 500 || clonedLinks.length > 1000;
  writeFileAtomicSync(paths.manifestPath, JSON.stringify(manifest, null, 2));
  writeFileAtomicSync(
    paths.payloadPath,
    useCompact ? JSON.stringify(payload) : JSON.stringify(payload, null, 2),
  );

  return { manifest, paths };
}

export function loadKnowledgeCartridgeManifest(
  dataRootDir: string,
  cartridgeId: string,
): KnowledgeCartridgeManifest | null {
  const paths = resolveCartridgePaths(dataRootDir, cartridgeId);
  if (!fs.existsSync(paths.manifestPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(paths.manifestPath, 'utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.version === 1 &&
      parsed.format === KNOWLEDGE_CARTRIDGE_FORMAT &&
      typeof parsed.id === 'string' &&
      typeof parsed.name === 'string' &&
      typeof parsed.license === 'string' &&
      parsed.license.trim().length > 0
    ) {
      return parsed as KnowledgeCartridgeManifest;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadKnowledgeCartridge(
  dataRootDir: string,
  cartridgeId: string,
): { manifest: KnowledgeCartridgeManifest; payload: KnowledgeCartridgePayload } | null {
  const paths = resolveCartridgePaths(dataRootDir, cartridgeId);
  if (!fs.existsSync(paths.manifestPath) || !fs.existsSync(paths.payloadPath)) {
    return null;
  }
  const rawManifest = JSON.parse(fs.readFileSync(paths.manifestPath, 'utf8')) as Partial<KnowledgeCartridgeManifest>;
  if (!rawManifest || rawManifest.version !== 1 || rawManifest.format !== KNOWLEDGE_CARTRIDGE_FORMAT) {
    return null;
  }
  if (typeof rawManifest.license !== 'string' || !rawManifest.license.trim()) {
    throw new Error(`Knowledge cartridge "${paths.id}" is missing required license metadata.`);
  }
  const parsedPayload = JSON.parse(fs.readFileSync(paths.payloadPath, 'utf8')) as Partial<KnowledgeCartridgePayload>;
  if (
    !parsedPayload ||
    parsedPayload.version !== 1 ||
    parsedPayload.format !== KNOWLEDGE_CARTRIDGE_FORMAT ||
    !Array.isArray(parsedPayload.cards) ||
    !Array.isArray(parsedPayload.links)
  ) {
    return null;
  }
  const manifest = rawManifest as KnowledgeCartridgeManifest;
  const payload: KnowledgeCartridgePayload = {
    version: 1,
    format: KNOWLEDGE_CARTRIDGE_FORMAT,
    cartridgeId: String(parsedPayload.cartridgeId ?? manifest.id),
    cards: parsedPayload.cards,
    links: parsedPayload.links,
    aliases: Array.isArray(parsedPayload.aliases) ? parsedPayload.aliases : [],
    sources: Array.isArray(parsedPayload.sources) ? parsedPayload.sources : [],
    marks: Array.isArray(parsedPayload.marks) ? parsedPayload.marks : [],
  };
  return { manifest, payload };
}

export function listKnowledgeCartridges(dataRootDir: string): KnowledgeCartridgeManifest[] {
  const resolvedRoot = path.resolve(dataRootDir);
  const baseDir = path.join(resolvedRoot, 'cartridges');
  if (!fs.existsSync(baseDir)) return [];
  const out: KnowledgeCartridgeManifest[] = [];
  for (const ent of fs.readdirSync(baseDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    try {
      const manifest = loadKnowledgeCartridgeManifest(resolvedRoot, ent.name);
      if (manifest) out.push(manifest);
    } catch {
      // Skip invalid cartridge manifests
    }
  }
  out.sort((a, b) => compareCodeUnit(a.name, b.name));
  return out;
}

export function deleteKnowledgeCartridge(dataRootDir: string, cartridgeId: string): boolean {
  const paths = resolveCartridgePaths(dataRootDir, cartridgeId);
  if (!fs.existsSync(paths.dir)) return false;
  fs.rmSync(paths.dir, { recursive: true, force: true });
  return true;
}

export function mountKnowledgeCartridgeIntoWorld(params: {
  world: CoreWorldState;
  dataRootDir: string;
  cartridgeId: string;
  mountIndex: MountedCartridgeIndex;
  actor?: string;
}): CartridgeMountResult {
  const { world, dataRootDir, cartridgeId, mountIndex } = params;
  const slug = sanitizeCartridgeSlug(cartridgeId);
  if (mountIndex.has(slug)) {
    throw new Error(`Knowledge cartridge "${slug}" is already mounted.`);
  }
  const loaded = loadKnowledgeCartridge(dataRootDir, slug);
  if (!loaded) {
    throw new Error(`Knowledge cartridge "${slug}" not found.`);
  }
  const { manifest, payload } = loaded;
  if (!manifest.license || !manifest.license.trim()) {
    throw new Error(`Knowledge cartridge "${slug}" cannot mount without a valid license.`);
  }

  // Index existing non-deleted, non-root cards by normalized identity key BEFORE mounting
  // so cross-set overlaps go to merge_candidates rather than silently merging or overwriting.
  const existingByIdentity = new Map<string, CoreCardRecord>();
  for (const existingCard of world.cards.values()) {
    if (!existingCard || existingCard.deleted || PROTECTED_ROOT_ANCHOR_NUIDS.has(existingCard.nuid)) continue;
    const key = entityIdentityKey(existingCard.title);
    if (key && !existingByIdentity.has(key)) {
      existingByIdentity.set(key, existingCard);
    }
  }

  const mountedCardNuids: string[] = [];
  const mountedLinkIds: string[] = [];
  const mountedAliasNuids: string[] = [];
  const skippedNuidCollisions: string[] = [];
  const addedMergeCandidates: Array<{ targetNuid: string; token: string }> = [];
  const overlaps: CartridgeIdentityOverlap[] = [];
  const cartridgeTag = `cartridge:${manifest.id}`;

  for (const rawCard of payload.cards) {
    if (!rawCard || !rawCard.nuid || rawCard.deleted || PROTECTED_ROOT_ANCHOR_NUIDS.has(rawCard.nuid)) continue;
    const existingSameNuid = world.cards.get(rawCard.nuid);
    if (existingSameNuid && !existingSameNuid.deleted) {
      skippedNuidCollisions.push(rawCard.nuid);
      continue;
    }

    const cloned = structuredClone(rawCard) as CoreCardRecord;
    cloned.fields = { ...(cloned.fields ?? {}) };
    cloned.fields.cartridge_id = manifest.id;
    cloned.fields.cartridge_license = manifest.license;
    if (manifest.credits) cloned.fields.cartridge_credits = manifest.credits;
    const nextTags = Array.isArray(cloned.tags) ? [...cloned.tags] : [];
    if (!nextTags.some((t) => String(t).toLowerCase() === cartridgeTag.toLowerCase())) {
      nextTags.push(cartridgeTag);
    }
    cloned.tags = nextTags;

    const idKey = entityIdentityKey(cloned.title);
    const existingMatch = idKey ? existingByIdentity.get(idKey) : undefined;
    if (existingMatch && existingMatch.nuid !== cloned.nuid) {
      const existingToken = `${existingMatch.title} (${existingMatch.nuid})`;
      const incomingToken = `${cloned.title} (${cloned.nuid})`;
      cloned.fields.merge_candidates = appendPipeFieldToken(
        cloned.fields.merge_candidates,
        existingToken,
      ).next;
      existingMatch.fields = { ...(existingMatch.fields ?? {}) };
      const appendedExisting = appendPipeFieldToken(
        existingMatch.fields.merge_candidates,
        incomingToken,
      );
      existingMatch.fields.merge_candidates = appendedExisting.next;
      if (appendedExisting.added) {
        addedMergeCandidates.push({ targetNuid: existingMatch.nuid, token: incomingToken });
      }
      overlaps.push({
        incomingNuid: cloned.nuid,
        incomingTitle: cloned.title,
        existingNuid: existingMatch.nuid,
        existingTitle: existingMatch.title,
        identityKey: idKey,
        mergeToken: incomingToken,
      });
    }

    world.cards.set(cloned.nuid, cloned);
    mountedCardNuids.push(cloned.nuid);
  }

  const existingLinkIds = new Set<string>(world.links.map((l) => l.id));
  for (const rawLink of payload.links) {
    if (!rawLink || !rawLink.id || existingLinkIds.has(rawLink.id)) continue;
    const src = world.cards.get(rawLink.sourceNuid);
    const tgt = world.cards.get(rawLink.targetNuid);
    if (!src || src.deleted || !tgt || tgt.deleted) continue;
    const clonedLink = structuredClone(rawLink) as CoreLinkRecord;
    world.links.push(clonedLink);
    existingLinkIds.add(clonedLink.id);
    mountedLinkIds.push(clonedLink.id);
  }

  for (const rawAlias of payload.aliases) {
    if (!rawAlias || !rawAlias.aliasNuid || world.nuidAliases.has(rawAlias.aliasNuid)) continue;
    const targetCard = world.cards.get(rawAlias.targetNuid);
    if (!targetCard || targetCard.deleted) continue;
    const clonedAlias = structuredClone(rawAlias) as CoreNuidAliasRecord;
    world.nuidAliases.set(clonedAlias.aliasNuid, clonedAlias);
    mountedAliasNuids.push(clonedAlias.aliasNuid);
  }

  const mountedAt = new Date().toISOString();
  mountIndex.set({
    id: manifest.id,
    name: manifest.name,
    license: manifest.license,
    credits: manifest.credits,
    versionTag: manifest.versionTag,
    subject: manifest.subject,
    mountedAt,
    mountedCardNuids,
    mountedLinkIds,
    mountedAliasNuids,
    addedMergeCandidates,
    overlapCount: overlaps.length,
    overlaps,
    stats: manifest.stats,
  });

  return {
    cartridgeId: manifest.id,
    manifest,
    mountedCards: mountedCardNuids.length,
    mountedLinks: mountedLinkIds.length,
    mountedAliases: mountedAliasNuids.length,
    skippedNuidCollisions,
    overlapCount: overlaps.length,
    overlaps,
    mountedAt,
  };
}

export function unmountKnowledgeCartridgeFromWorld(params: {
  world: CoreWorldState;
  cartridgeId: string;
  mountIndex: MountedCartridgeIndex;
  onCleanup?: (info: {
    cartridgeId: string;
    removedCardNuids: string[];
    removedLinkIds: string[];
    removedAliasNuids: string[];
  }) => void;
}): CartridgeUnmountResult {
  const { world, cartridgeId, mountIndex, onCleanup } = params;
  const slug = sanitizeCartridgeSlug(cartridgeId);
  const rec = mountIndex.get(slug);
  if (!rec) {
    return {
      cartridgeId: slug,
      unmounted: false,
      removedCards: 0,
      removedLinks: 0,
      removedAliases: 0,
      removedWhispers: 0,
    };
  }

  const removedCardSet = new Set<string>();
  const removedCardNuids: string[] = [];
  for (const nuid of rec.mountedCardNuids) {
    if (PROTECTED_ROOT_ANCHOR_NUIDS.has(nuid)) continue;
    if (world.cards.delete(nuid)) {
      removedCardSet.add(nuid);
      removedCardNuids.push(nuid);
    }
  }

  const mountedLinkSet = new Set<string>(rec.mountedLinkIds);
  const removedLinkIds: string[] = [];
  const retainedLinks: CoreLinkRecord[] = [];
  for (const link of world.links) {
    if (
      mountedLinkSet.has(link.id) ||
      removedCardSet.has(link.sourceNuid) ||
      removedCardSet.has(link.targetNuid)
    ) {
      removedLinkIds.push(link.id);
    } else {
      retainedLinks.push(link);
    }
  }
  if (removedLinkIds.length > 0) {
    world.links.length = 0;
    for (const l of retainedLinks) world.links.push(l);
  }

  const mountedAliasSet = new Set<string>(rec.mountedAliasNuids);
  const removedAliasNuids: string[] = [];
  for (const [aliasNuid, aliasRec] of world.nuidAliases.entries()) {
    if (mountedAliasSet.has(aliasNuid) || removedCardSet.has(aliasRec.targetNuid)) {
      world.nuidAliases.delete(aliasNuid);
      removedAliasNuids.push(aliasNuid);
    }
  }

  let removedWhispers = 0;
  for (const [wid, whisper] of world.whispers.entries()) {
    if (whisper?.targetNuid && removedCardSet.has(whisper.targetNuid)) {
      world.whispers.delete(wid);
      removedWhispers += 1;
    }
  }

  for (const entry of rec.addedMergeCandidates) {
    const existing = world.cards.get(entry.targetNuid);
    if (!existing || !existing.fields) continue;
    const nextVal = removePipeFieldToken(existing.fields.merge_candidates, entry.token);
    if (nextVal) {
      existing.fields.merge_candidates = nextVal;
    } else {
      delete existing.fields.merge_candidates;
    }
  }

  mountIndex.delete(rec.id);

  onCleanup?.({
    cartridgeId: rec.id,
    removedCardNuids,
    removedLinkIds,
    removedAliasNuids,
  });

  return {
    cartridgeId: rec.id,
    unmounted: true,
    removedCards: removedCardNuids.length,
    removedLinks: removedLinkIds.length,
    removedAliases: removedAliasNuids.length,
    removedWhispers,
  };
}

export {
  CARD_ENVELOPE_VERSION,
  compactCardForPersistence,
  hydratePersistedCard,
  synthesizeStructuredCardContent,
} from './compactCardCodec.js';
export {
  OdrerirBlobStore,
  OdrerirContentRefError,
  formatOdrerirContentRef,
  parseOdrerirContentRef,
  readTailLinesSync,
  rotateLogIfLarge,
  appendVaultWalDelta,
  appendVaultWalDeltas,
  forEachJsonlLineChunked,
  createFileJournalSpillPort,
} from './odrerirBlobStore.js';
export type {
  BlobBodyMeta,
  OdrerirBlobStoreOptions,
  OdrerirContentRefErrorCode,
  ParsedOdrerirContentRef,
} from './odrerirBlobStore.js';
export { HelheimPager } from './helheimPager.js';
export type { HelheimColdStub, HelheimColdRow, HelheimStatus } from './helheimPager.js';
export {
  ROM_MAGIC,
  ROM_VERSION,
  ROM_VERSION_CHUNKED,
  ROM_HEADER_BYTES,
  classifyCardRomShard,
  allowedShardsForRole,
  perFileChunkId,
  computeGiantFileChunkBoundaryHash,
  splitOversizedSourceFile,
  chunkFilenameForChunkId,
  writeRomChunkFile,
  removeRomChunkFile,
  writeShardChunkDirectory,
  buildCausalChunks,
  compileSealShardedRom,
  SealShardedRomReader,
  VaultDeltaOverlay,
  SlimeMoldChunkPager,
  CartridgeConsole,
  URD_CODENAME,
  Urd,
} from './cartridgeRomVault.js';
export type {
  RomShardName,
  RomChunkMode,
  RomStorageMode,
  GiantFileChunkDescriptor,
  SplitOversizedFileOptions,
  ShardChunkDirectoryEntry,
  RomRecordIndexEntry,
  CausalChunkCrossing,
  Lod2Beacon,
  CausalChunkBuildResult,
  RomCompileReport,
} from './cartridgeRomVault.js';
export {
  createVaultSnapshot,
  diffVaultSnapshots,
  saveVaultSnapshot,
  loadVaultSnapshot,
} from './vaultSnapshotDiff.js';
export type {
  VaultShardHashEntry,
  VaultDeltaHashEntry,
  VaultSnapshotRecord,
  VaultDiffSection,
  VaultSnapshotDiff,
  CreateVaultSnapshotOptions,
} from './vaultSnapshotDiff.js';
export {
  DEFAULT_VOR_MAX_FILES,
  HARD_VOR_MAX_FILES,
  VOR_INDEXER_VERSION,
  normalizeRepoScope,
  qualifyStaticSymbolName,
  buildLegacyFileNuid,
  buildLegacySymbolNuid,
  buildStableFileNuid,
  buildStableSymbolNuid,
  buildStableLinkId,
  migrateLegacyCatalogNuids,
  discoverVorSourceFiles,
  DEFAULT_CODE_DIALECT_OVERLAY_MAX_SYMBOLS,
  extractSingleFileWithVor,
  extractSourceFileAst,
  extractMarkdownSections,
  formatCallsPreview,
  getVorLanguageExtractor,
  indexRepositoryWithVor,
  isVorSupportedSourcePath,
  projectCodeDialectFrameOverlay,
  type CodeDialectFrameOverlayOptions,
  type CodeDialectFrameOverlayResult,
  type VorMarkdownSection,
} from './vorIndexer.js';
export type {
  AstSymbolKind,
  AstSymbolRecord,
  AstImportRecord,
  CallsPreviewResult,
  SourceFileAstSummary,
  AstCallEdge,
  VorIndexOptions,
  VorIndexResult,
  VorLanguageExtractor,
  VorRepoContext,
} from './vorIndexer.js';
export {
  runVarDoctor,
  formatVarDoctorReport,
} from './varDoctor.js';
export type {
  DoctorCheckItem,
  VarDoctorOptions,
  VarDoctorReport,
} from './varDoctor.js';
export {
  collectRepoStatusMetadata,
  generateRepoStatusMarkdown,
} from './repoStatusGenerator.js';
export type {
  OrganMaturityRow,
  SuiteTestCount,
  RepoStatusMetadata,
  RepoStatusOptions,
} from './repoStatusGenerator.js';
export {
  FoundryTraceKindSchema,
  FoundrySealScopeSchema,
  FoundryLogRecordSchema,
  FoundryJsonlLogger,
  readAndValidateFoundryJsonl,
} from './foundryLogger.js';
export type {
  FoundryTraceKind,
  FoundrySealScope,
  FoundryLogRecord,
  FoundryRejectReason,
  FoundryLogInput,
  FoundryLogAttemptResult,
  FoundryLoggerOptions,
  FoundryLoggerStats,
} from './foundryLogger.js';
export {
  buildDefaultLuckMeterDevControlFixture,
  runLuckMeterRegressionHook,
  runLuckMeterFromJsonFile,
  formatLuckMeterHookReport,
} from './luckMeterHook.js';
export type {
  LuckMeterHookInput,
  LuckMeterHookReport,
} from './luckMeterHook.js';
export {
  runSideBySideProofDemo,
  formatProofDemoSummary,
  runPhase7OrgansSmokeProbe,
} from './proofDemo.js';
export type {
  ProofDemoCapabilityId,
  ProofDemoCapabilityResult,
  ProofDemoOptions,
  ProofDemoScorecard,
  Phase7OrgansSmokeReport,
} from './proofDemo.js';
export {
  MyceliumNetwork,
  RATATOSKR_CODENAME,
  Ratatoskr,
} from './myceliumNetwork.js';
export type {
  MyceliumShardLedgerEntry,
  MyceliumTransferRecord,
  MyceliumRebalanceResult,
  MyceliumNetworkOptions,
} from './myceliumNetwork.js';

export {
  loadOrganControlState,
  saveOrganControlState,
} from './organStateStore.js';
export type { PersistedOrganControlState } from './organStateStore.js';

export {
  NARRATOR_READINGS_SIDECAR_FILENAME,
  loadNarratorReadingSidecar,
  saveNarratorReadingSidecar,
} from './narratorReadingSidecar.js';

export {
  MAX_FENSALIR_SHADOW_ENTRIES,
  FENSALIR_SHADOW_SIDECAR_FILENAME,
  loadFensalirShadowSidecar,
  saveFensalirShadowSidecar,
} from './fensalirShadowSidecar.js';
export type { FensalirShadowQueueSnapshot } from './fensalirShadowSidecar.js';

export { computeExtendedWorkspaceContentHash } from './extendedContentHash.js';
export type {
  ExtendedContentHashOptions,
  ExtendedWorkspaceContentHash,
} from './extendedContentHash.js';

export {
  toAsciiLower,
  toAsciiUpper,
  isSecretConfigFile,
  isAllowedConfigFile,
  normalizeSeamRoutePath,
  extractSeamsFromSource,
  extractSeamsFromConfig,
  readVorSeamExtractMeta,
  reattachVorSeamExtractMeta,
  analyzeCrossServiceSeams,
  formatCrossServiceSeamReport,
} from './vorCrossServiceSeams.js';
export type {
  AnalyzeCrossServiceSeamsOptions,
  SeamKind,
  SeamDirection,
  SeamConfidenceTier,
  VorSeamRecord,
  VorSeamExtractMeta,
  VorSeamExtractList,
  CrossServiceMatch,
  CrossServiceUnmatchedSeam,
  CrossServiceSeamOccurrence,
  CrossServiceSharedBucket,
  CrossServiceSingleEntry,
  CrossServiceSeamSummary,
  CrossServiceSeamReport,
} from './vorCrossServiceSeams.js';

export {
  cExtractor,
  extractCFileAst,
  resolveCIncludeTargetPath,
  discoverDefaultCIncludeDirs,
} from './vorCExtractor.js';

export {
  SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME,
  SHELF_L0_INDEX_FILENAME,
  SHELF_L0_MAGIC,
  SHELF_L0_VERSION,
  SHELF_L0_HEADER_BYTES,
  DEFAULT_L0_BLOCK_TARGET_BYTES,
  DEFAULT_L0_BLOCK_MAX_KEYS,
  DEFAULT_L0_MAX_PREFIX_HITS,
  DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED,
  DEFAULT_SLOT_HINT_COMPACTION_THRESHOLD,
  DEFAULT_TOMBSTONE_RETENTION_GENERATIONS,
  DEFAULT_MAIN_BUS_PROMOTE_THRESHOLD,
  DEFAULT_MAIN_BUS_DEMOTE_THRESHOLD,
  MAIN_BUS_MAX_LIST,
  BOUNDARY_CACHE_DIRNAME,
  BOUNDARY_CACHE_VERSION,
  MAX_UNRESOLVED_CALL_KSYMS,
  ShelfL0Error,
  computeSparseFenceTableBytes,
  applyFlattenedRenameRedirects,
  compactRenameTombstones,
  collectTransitiveHeaderImporters,
  classifyMainBusSymbolWithHysteresis,
  CARTRIDGE_KERNEL_ROOT_NUID,
  DEFAULT_SHELF_MAX_OPEN_READERS,
  CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME,
  CARTRIDGE_CALL_LINKS_GUILD_FILENAME,
  CARTRIDGE_CALL_LINKS_SECRET_FILENAME,
  CARTRIDGE_MERKLE_LIDS_DIR,
  CARTRIDGE_L1_LID_RELPATH,
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  STACK_MANIFEST_VERSION,
  DEFAULT_CONTINUATION_PAGE_MAX_BYTES,
  CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME,
  CARTRIDGE_BOXES_FILENAME,
  readCartridgeContinuationPages,
  loadCartridgeBoxNodes,
  loadCartridgeStackTree,
  SHELF_VERSION,
  DEFAULT_CARTRIDGE_VOLUME_BUDGET,
  resolveCartridgeVolumeBudget,
  partitionFilesIntoCdcVolumes,
  rebalanceCdcVolumesBounded,
  KERNEL_ROOT_LID_FILENAME,
  CARTRIDGE_CATALOG_DELTA_FILENAME,
  cartridgeLidNuid,
  isDerivedCartridgeCard,
  isDerivedCartridgeLink,
  loadSubsystemCartridgeLidHeader,
  loadCartridgeMerkleLid,
  computeStackLidSha256,
  validateCatalogShelfVersion,
  loadCartridgeStackManifest,
  writeKernelRootLid,
  loadKernelRootLid,
  runNottCartridgeIncrementalRebuild,
  projectCartridgeBoxCodeDialectOverlay,
  buildShelfL0Index,
  compileSubsystemCartridge,
  discoverCartridgeSubsystemSpecs,
  loadSubsystemCartridgeCatalog,
  SubsystemCartridgeShelf,
} from './subsystemCartridges.js';
export type {
  CartridgeCallLinkEntry,
  CartridgeCallerHit,
  CartridgeCallerQueryResult,
  CartridgeMerkleSymbolSummary,
  CartridgeFileMerkleLid,
  CartridgeFolderMerkleLid,
  CartridgeMerkleConfigEntry,
  CartridgeMerkleLid,
  CartridgeHonestyFlag,
  CartridgeContinuationPageKind,
  CartridgeContinuationPageEntry,
  CartridgeBoxContainerNode,
  CartridgeChildReference,
  CartridgeStackTreeNode,
  CartridgeStackVolumeEntry,
  CartridgeStackManifest,
  SlotRoutingHeader,
  CartridgeRenameInput,
  CartridgeRenameRedirectEntry,
  ShelfL0RedirectEntry,
  TombstoneCompactionResult,
  CartridgeVolumeBudget,
  CdcFileInput,
  CdcVolumePartition,
  CdcRebalanceResult,
  KernelRootMerkleLid,
  NottIncrementalCartridgeResult,
  NottIncrementalShelfRebuildOptions,
  NottIncrementalShelfRebuildReport,
  SubsystemCartridgeFileEntry,
  SubsystemCartridgeSymbolEntry,
  SubsystemCartridgeCatalog,
  SubsystemCartridgeLidHeader,
  CompileSubsystemCartridgeOptions,
  SubsystemCartridgeBuildReport,
  SubsystemCartridgeBuildSpec,
  SubsystemCartridgeSummary,
  SubsystemCartridgeLookupHit,
  CrossCartridgeBoundaryReport,
  BoundaryLanguageClass,
  MainBusPostingEntry,
  CartridgeBoundaryContribution,
  AnalyzeCrossCartridgeBoundariesOptions,
  CrossCartridgeBoundaryMergeStats,
  TransitiveHeaderImportersResult,
  ShelfL0IndexStatus,
  ShelfL0ErrorCode,
  ShelfL0AnswerLabel,
  ShelfL0CartridgeMeta,
  ShelfL0FenceEntry,
  ShelfL0Meta,
  BuildShelfL0IndexOptions,
  ShelfL0BuildReport,
  ShelfL0RouteEntry,
  ShelfL0RouteResult,
  ShelfL0PrefixLookupOptions,
  ShelfL0PrefixRouteResult,
  SubsystemCartridgeLookupOptions,
  SubsystemCartridgeLookupResult,
  SubsystemCartridgePrefixLookupResult,
  ShelfSlotHintDiagnostics,
  ShelfRoutingHeaderResolveResult,
  ShelfCompactionReport,
  ShelfResolveRefOptions,
  ShelfResolveRefResult,
  SubsystemCartridgeShelfOptions,
  SubsystemCartridgeShelfStats,
} from './subsystemCartridges.js';
export {
  buildExportTreeFromCartridgeStackTree,
  buildExportTreeFromVault,
  exportYggdrasilMermaid,
  exportYggdrasilOpml,
  isContainerVisibleToObserver,
  resolveObserverClearance,
  type YggdrasilExportOptions,
  type YggdrasilExportOrder,
  type YggdrasilExportResult,
  type YggdrasilExportStats,
  type YggdrasilExportTreeNode,
} from './yggdrasilExportLenses.js';
