// @target: /packages/core-store-json/src/subsystemCartridges.ts [new file] | @lang: typescript | @theory: Cold-by-Default Multi-Subsystem Cartridges & Demand-Paged ROM Working Sets
// @intent: Compile independent repository subsystems into seal-sharded Urðarbrunnr ROM cartridges with compact JSON catalogs, enabling 0-RAM cold discovery, cross-cartridge boundary analysis (ksym/Kconfig/shared headers), pread symbol/file lookup with Heimdall shard isolation, and bounded RAM hydrate/evict cycles under the 96 MB heap profile.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  NodeBoundaryTable,
  Nott,
  compareCodeUnit,
  computeCallBridgeRollup,
  defaultPermsForBoundaryState,
  isContainerBoundaryVisibleToObserver,
  projectCallBridgeRollupForRole,
  type CallBridgeNodeInput,
  type CallBridgeRollupResult,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type CoreWorldState,
  type FieldVisibility,
  type LeafCallEdgeInput,
  type LexicalOverlayLayer,
  type NottCartridgeEscalationReason,
  type NottCartridgeRebuildMode,
  type ObserverRole,
  type SubsystemPortManifest,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import {
  CartridgeConsole,
  ROM_HEADER_BYTES,
  ROM_MAGIC,
  ROM_VERSION_CHUNKED,
  SealShardedRomReader,
  allowedShardsForRole,
  classifyCardRomShard,
  compileSealShardedRom,
  perFileChunkId,
  removeRomChunkFile,
  splitOversizedSourceFile,
  writeRomChunkFile,
  writeShardChunkDirectory,
  type GiantFileChunkDescriptor,
  type RomShardName,
  type ShardChunkDirectoryEntry,
} from './cartridgeRomVault.js';
import { createFileJournalSpillPort, forEachJsonlLineChunked } from './odrerirBlobStore.js';
import { writeFileAtomicWithRetry } from './organStateStore.js';
import { analyzeCrossServiceSeams, toAsciiLower } from './vorCrossServiceSeams.js';
import {
  VOR_INDEXER_VERSION,
  discoverVorSourceFiles,
  indexRepositoryWithVor,
  projectCodeDialectFrameOverlay,
  qualifyStaticSymbolName,
  type CodeDialectFrameOverlayResult,
} from './vorIndexer.js';

export const SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME = 'cartridge-catalog.json';
export const CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME = 'call-links.public.jsonl';
export const CARTRIDGE_CALL_LINKS_GUILD_FILENAME = 'call-links.guild.jsonl';
export const CARTRIDGE_CALL_LINKS_SECRET_FILENAME = 'call-links.secret.jsonl';
export const CARTRIDGE_MERKLE_LIDS_DIR = 'lids';
export const CARTRIDGE_L1_LID_RELPATH = 'lids/L1/cartridge-lid.json';
export const CARTRIDGE_STACK_MANIFEST_FILENAME = 'stack-manifest.json';
export const STACK_MANIFEST_VERSION = 1;
export const SHELF_VERSION = 3;
export const KERNEL_ROOT_LID_FILENAME = 'kernel-root-lid.json';
export const CARTRIDGE_CATALOG_DELTA_FILENAME = 'catalog-delta.jsonl';
export const SHELF_L0_INDEX_FILENAME = 'l0-routing.bin';
export const SHELF_L0_MAGIC = 'ODL0IDX1';
export const SHELF_L0_VERSION = 3;
export const SHELF_L0_HEADER_BYTES = 32; // [8B magic][4B version][4B flags][8B metaOffset][8B metaLength]
export const DEFAULT_L0_BLOCK_TARGET_BYTES = 16_384;
export const DEFAULT_L0_BLOCK_MAX_KEYS = 128;
export const DEFAULT_L0_MAX_PREFIX_HITS = 64;
export const DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED = 8;
export const DEFAULT_SLOT_HINT_COMPACTION_THRESHOLD = 0.05;
export const DEFAULT_TOMBSTONE_RETENTION_GENERATIONS = 1;
export const DEFAULT_MAIN_BUS_PROMOTE_THRESHOLD = 16;
export const DEFAULT_MAIN_BUS_DEMOTE_THRESHOLD = 12;
export const MAIN_BUS_MAX_LIST = 256;
export const BOUNDARY_CACHE_DIRNAME = '.boundary-cache';
export const BOUNDARY_CACHE_VERSION = 1;
const DEFAULT_L0_MAX_RUN_ENTRIES = 32_768;
const L0_RUN_READ_CHUNK_BYTES = 16_384;
const SAFE_SUBSYSTEM_ID_RE = /^[A-Za-z0-9._-]+$/;
export const MAX_UNRESOLVED_CALL_KSYMS = 4096;
export const DEFAULT_CONTINUATION_PAGE_MAX_BYTES = 64 * 1024;
export const CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME = 'secret-continuation-pages.json';
export const CARTRIDGE_BOXES_FILENAME = 'boxes.json';

export interface CartridgeBoxContainerNode {
  readonly id: string;
  readonly containerKind: 'box';
  readonly name: string;
  readonly parentContainerId: string;
  readonly childCardNuids: readonly string[];
  readonly childBoxIds: readonly string[];
  readonly boundary: CoreNodeBoundary;
}

export interface CartridgeChildReference {
  readonly subsystemId: string;
  readonly relDir: string;
  readonly containerKind: 'sub-cartridge';
  readonly parentContainerId: string;
  readonly stackLidSha256: string;
  readonly publicStackLidSha256: string;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
}

export interface CartridgeStackTreeNode {
  readonly containerId: string;
  readonly containerKind: 'cartridge' | 'sub-cartridge';
  readonly parentContainerId: string | null;
  readonly romDir: string;
  readonly manifest: CartridgeStackManifest;
  readonly boxes: readonly CartridgeBoxContainerNode[];
  readonly children: readonly CartridgeStackTreeNode[];
}

export type CartridgeContinuationPageKind = 'symbols' | 'seams' | 'unresolved';

export interface CartridgeContinuationPageEntry {
  readonly kind: CartridgeContinuationPageKind;
  readonly pageIndex: number;
  readonly relPath: string;
  readonly entryCount: number;
  readonly byteOffset: number;
  readonly byteLen: number;
  readonly firstKey: string;
  readonly lastKey: string;
}

export type ShelfL0ErrorCode =
  | 'L0_MISSING'
  | 'L0_CORRUPT'
  | 'L0_VERSION_MISMATCH'
  | 'L0_STALE'
  | 'L0_FILE_PARITY_GAP'
  | 'CARTRIDGE_CONTAINER_CYCLE';

export class ShelfL0Error extends Error {
  public readonly code: ShelfL0ErrorCode;
  public readonly indexPath: string;
  public readonly remediation: string;

  public constructor(
    code: ShelfL0ErrorCode,
    indexPath: string,
    message: string,
    remediation: string,
  ) {
    super(`${code}: ${message} (${indexPath}). Remediation: ${remediation}`);
    this.name = 'ShelfL0Error';
    this.code = code;
    this.indexPath = indexPath;
    this.remediation = remediation;
  }
}

const SHARD_TO_CODE: Readonly<Record<RomShardName, number>> = {
  public: 0,
  guild: 1,
  secret: 2,
};
const CODE_TO_SHARD: readonly RomShardName[] = ['public', 'guild', 'secret'];

export type ShelfL0IndexStatus = 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
export type ShelfL0AnswerLabel =
  | 'Lid-exact'
  | 'Lid-routed, Box-confirmed'
  | 'Lid-only (unconfirmed)'
  | 'STALE'
  | 'UNINDEXED';

export type CartridgeHonestyFlag =
  | 'SINGLE_FILE_SPLIT'
  | 'CHUNK_OVERFLOW'
  | 'MISSING_ROOT'
  | 'MAX_FILES_CAP'
  | 'SYMBOLS_TRUNCATED'
  | 'CONSUMED_KSYMS_TRUNCATED'
  | 'SEAMS_TRUNCATED'
  | 'TRUNCATED';

export interface CartridgeStackVolumeEntry {
  readonly volumeIndex: number;
  readonly relDir: string;
  readonly merkleLidSha256: string;
  readonly publicLidSha256: string;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly flags: readonly CartridgeHonestyFlag[];
  readonly firstFilePath?: string;
  readonly lastFilePath?: string;
}

export interface CartridgeVolumeBudget {
  readonly minVolumeBytes: number;
  readonly targetVolumeBytes: number;
  readonly maxVolumeBytes: number;
  readonly maxFilesPerVolume: number;
  readonly maxSymbolsPerVolume: number;
  readonly maxUnresolvedCallsPerVolume: number;
}

export const DEFAULT_CARTRIDGE_VOLUME_BUDGET: CartridgeVolumeBudget = {
  minVolumeBytes: 2 * 1024 * 1024,
  targetVolumeBytes: 8 * 1024 * 1024,
  maxVolumeBytes: 16 * 1024 * 1024,
  maxFilesPerVolume: 250,
  maxSymbolsPerVolume: 8_000,
  maxUnresolvedCallsPerVolume: 4_096,
};

export function resolveCartridgeVolumeBudget(
  partial?: Partial<CartridgeVolumeBudget>,
): CartridgeVolumeBudget {
  const maxVolumeBytes = Math.max(
    512,
    Math.trunc(partial?.maxVolumeBytes ?? DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxVolumeBytes),
  );
  const targetVolumeBytes = Math.max(
    256,
    Math.min(
      maxVolumeBytes,
      Math.trunc(partial?.targetVolumeBytes ?? DEFAULT_CARTRIDGE_VOLUME_BUDGET.targetVolumeBytes),
    ),
  );
  const minVolumeBytes = Math.max(
    1,
    Math.min(
      targetVolumeBytes,
      Math.trunc(partial?.minVolumeBytes ?? DEFAULT_CARTRIDGE_VOLUME_BUDGET.minVolumeBytes),
    ),
  );
  return {
    minVolumeBytes,
    targetVolumeBytes,
    maxVolumeBytes,
    maxFilesPerVolume: Math.max(
      1,
      Math.trunc(partial?.maxFilesPerVolume ?? DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxFilesPerVolume),
    ),
    maxSymbolsPerVolume: Math.max(
      1,
      Math.trunc(partial?.maxSymbolsPerVolume ?? DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxSymbolsPerVolume),
    ),
    maxUnresolvedCallsPerVolume: Math.max(
      1,
      Math.trunc(
        partial?.maxUnresolvedCallsPerVolume ??
          DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxUnresolvedCallsPerVolume,
      ),
    ),
  };
}

export interface CdcFileInput {
  readonly relPath: string;
  readonly byteLen: number;
  readonly symbolCount?: number;
  readonly unresolvedCallCount?: number;
  readonly contentSha256?: string;
}

export interface CdcVolumePartition {
  readonly volumeIndex: number;
  readonly files: readonly CdcFileInput[];
  readonly firstFilePath: string;
  readonly lastFilePath: string;
  readonly totalBytes: number;
  readonly totalSymbols: number;
  readonly totalUnresolvedCalls: number;
  readonly singleFileSplit: boolean;
  readonly hashDigest: string;
}

export interface CdcRebalanceResult {
  readonly volumes: readonly CdcVolumePartition[];
  readonly touchedVolumeIndices: readonly number[];
  readonly untouchedVolumeIndices: readonly number[];
  readonly cascadeBoundedToTwoVolumes: true;
}

function updateCdcRollingHash(prev: number, file: CdcFileInput): number {
  let h = prev >>> 0;
  const key = `${file.relPath}\0${file.contentSha256 ?? file.byteLen}`;
  for (let i = 0; i < key.length; i += 1) {
    h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  }
  return h;
}

function finalizeCdcPartition(
  volumeIndex: number,
  files: CdcFileInput[],
  budget: CartridgeVolumeBudget,
): CdcVolumePartition {
  let totalBytes = 0;
  let totalSymbols = 0;
  let totalUnresolvedCalls = 0;
  let singleFileSplit = false;
  const d = createHash('sha256');
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    totalBytes += Math.max(0, Math.trunc(f.byteLen));
    totalSymbols += Math.max(0, Math.trunc(f.symbolCount ?? 0));
    totalUnresolvedCalls += Math.max(0, Math.trunc(f.unresolvedCallCount ?? 0));
    if (f.byteLen > budget.maxVolumeBytes) singleFileSplit = true;
    d.update(`${f.relPath}\0${f.byteLen}\0${f.contentSha256 ?? ''}\n`, 'utf8');
  }
  return {
    volumeIndex,
    files,
    firstFilePath: files[0]?.relPath ?? '',
    lastFilePath: files[files.length - 1]?.relPath ?? '',
    totalBytes,
    totalSymbols,
    totalUnresolvedCalls,
    singleFileSplit,
    hashDigest: d.digest('hex'),
  };
}

/**
 * Partitions code-unit-sorted files into deterministic dual-budget CDC continuation volumes.
 * Resets the rolling hash state (`h = 0`) at every volume cut boundary for locale-independent stability.
 */
export function partitionFilesIntoCdcVolumes(
  files: readonly CdcFileInput[],
  budgetInput?: Partial<CartridgeVolumeBudget>,
): CdcVolumePartition[] {
  const budget = resolveCartridgeVolumeBudget(budgetInput);
  if (files.length === 0) return [];
  const sorted = files
    .map((f) => ({
      ...f,
      relPath: normalizeRelPath(f.relPath),
      byteLen: Math.max(0, Math.trunc(f.byteLen)),
      symbolCount: Math.max(0, Math.trunc(f.symbolCount ?? 0)),
      unresolvedCallCount: Math.max(0, Math.trunc(f.unresolvedCallCount ?? 0)),
    }))
    .sort((a, b) => compareCodeUnit(a.relPath, b.relPath));

  const volumes: CdcVolumePartition[] = [];
  let cur: CdcFileInput[] = [];
  let curBytes = 0;
  let curSyms = 0;
  let curUnres = 0;
  let h = 0; // reset to 0 on every cut boundary
  const cutMask = 0x1f; // deterministic content-defined cut mask once >= minVolumeBytes

  const flush = (): void => {
    if (cur.length === 0) return;
    volumes.push(finalizeCdcPartition(volumes.length, cur, budget));
    cur = [];
    curBytes = 0;
    curSyms = 0;
    curUnres = 0;
    h = 0;
  };

  for (let i = 0; i < sorted.length; i += 1) {
    const f = sorted[i];
    if (
      cur.length > 0 &&
      (curBytes + f.byteLen > budget.maxVolumeBytes ||
        cur.length + 1 > budget.maxFilesPerVolume ||
        curSyms + (f.symbolCount ?? 0) > budget.maxSymbolsPerVolume ||
        curUnres + (f.unresolvedCallCount ?? 0) > budget.maxUnresolvedCallsPerVolume)
    ) {
      flush();
    }

    cur.push(f);
    curBytes += f.byteLen;
    curSyms += f.symbolCount ?? 0;
    curUnres += f.unresolvedCallCount ?? 0;
    h = updateCdcRollingHash(h, f);

    const hasMore = i + 1 < sorted.length;
    if (!hasMore) break;

    if (
      f.byteLen > budget.maxVolumeBytes ||
      curBytes >= budget.targetVolumeBytes ||
      cur.length >= budget.maxFilesPerVolume ||
      curSyms >= budget.maxSymbolsPerVolume ||
      curUnres >= budget.maxUnresolvedCallsPerVolume ||
      (curBytes >= budget.minVolumeBytes && (h & cutMask) === 0)
    ) {
      flush();
    }
  }
  flush();
  return volumes;
}

/**
 * Rebalances CDC volumes after an edit/insert/delete while strictly capping cascade
 * blast radius to at most 2 neighboring volumes (`k`, `k+1`). Volumes `k+2` and beyond
 * are NEVER shifted or re-hashed.
 */
export function rebalanceCdcVolumesBounded(
  previousVolumes: readonly CdcVolumePartition[],
  nextFiles: readonly CdcFileInput[],
  budgetInput?: Partial<CartridgeVolumeBudget>,
): CdcRebalanceResult {
  const budget = resolveCartridgeVolumeBudget(budgetInput);
  if (previousVolumes.length === 0) {
    const built = partitionFilesIntoCdcVolumes(nextFiles, budget);
    return {
      volumes: built,
      touchedVolumeIndices: built.map((_, i) => i),
      untouchedVolumeIndices: [],
      cascadeBoundedToTwoVolumes: true,
    };
  }

  const normNext = nextFiles
    .map((f) => ({
      ...f,
      relPath: normalizeRelPath(f.relPath),
      byteLen: Math.max(0, Math.trunc(f.byteLen)),
      symbolCount: Math.max(0, Math.trunc(f.symbolCount ?? 0)),
      unresolvedCallCount: Math.max(0, Math.trunc(f.unresolvedCallCount ?? 0)),
    }))
    .sort((a, b) => compareCodeUnit(a.relPath, b.relPath));

  const prevByPath = new Map<string, { volIdx: number; file: CdcFileInput }>();
  for (let v = 0; v < previousVolumes.length; v += 1) {
    for (const f of previousVolumes[v].files) {
      prevByPath.set(normalizeRelPath(f.relPath), { volIdx: v, file: f });
    }
  }

  const nextByPath = new Map<string, CdcFileInput>();
  for (const f of normNext) nextByPath.set(f.relPath, f);

  let anchorVol = -1;
  const checkAnchor = (relPath: string): void => {
    const prev = prevByPath.get(relPath);
    let idx: number;
    if (prev) {
      idx = prev.volIdx;
    } else {
      idx = previousVolumes.length - 1;
      for (let v = 0; v < previousVolumes.length; v += 1) {
        if (compareCodeUnit(relPath, previousVolumes[v].lastFilePath) <= 0) {
          idx = v;
          break;
        }
      }
    }
    if (anchorVol === -1 || idx < anchorVol) anchorVol = idx;
  };

  for (const [p, f] of nextByPath) {
    const prev = prevByPath.get(p);
    if (
      !prev ||
      prev.file.byteLen !== f.byteLen ||
      (prev.file.contentSha256 ?? '') !== (f.contentSha256 ?? '') ||
      (prev.file.symbolCount ?? 0) !== (f.symbolCount ?? 0)
    ) {
      checkAnchor(p);
    }
  }
  for (const p of prevByPath.keys()) {
    if (!nextByPath.has(p)) checkAnchor(p);
  }

  if (anchorVol === -1) {
    return {
      volumes: previousVolumes.map((v) => v),
      touchedVolumeIndices: [],
      untouchedVolumeIndices: previousVolumes.map((_, i) => i),
      cascadeBoundedToTwoVolumes: true,
    };
  }

  const k = anchorVol;
  const hasKPlus1 = k + 1 < previousVolumes.length;
  const tailStartIdx = hasKPlus1 ? k + 2 : k + 1;
  const tailFirstPath =
    tailStartIdx < previousVolumes.length ? previousVolumes[tailStartIdx].firstFilePath : null;

  const prefixVols = previousVolumes.slice(0, k);
  const tailVols = previousVolumes.slice(tailStartIdx);
  const windowFiles: CdcFileInput[] = [];
  const prevEndPath = k > 0 ? previousVolumes[k - 1].lastFilePath : null;

  for (const f of normNext) {
    if (prevEndPath !== null && compareCodeUnit(f.relPath, prevEndPath) <= 0) continue;
    if (tailFirstPath !== null && compareCodeUnit(f.relPath, tailFirstPath) >= 0) continue;
    windowFiles.push(f);
  }

  // Re-cut strictly within [k, k+1] (hard cut resets h=0 at the end of k+1 so tailVols never move).
  const recut = windowFiles.length > 0 ? partitionFilesIntoCdcVolumes(windowFiles, budget) : [];
  let windowVols: CdcVolumePartition[];
  if (!hasKPlus1 || recut.length <= 2) {
    windowVols = recut;
  } else {
    // Hard-cap rebalance to 2 volume slots (k, k+1) by placing overflow of k+1 back into k+1 with hard cut.
    const slot0Files = [...recut[0].files];
    const slot1Files: CdcFileInput[] = [];
    for (let i = 1; i < recut.length; i += 1) {
      for (const f of recut[i].files) slot1Files.push(f);
    }
    windowVols = [
      finalizeCdcPartition(0, slot0Files, budget),
      finalizeCdcPartition(1, slot1Files, budget),
    ];
  }

  const merged: CdcVolumePartition[] = [];
  const touchedVolumeIndices: number[] = [];
  const untouchedVolumeIndices: number[] = [];

  for (let i = 0; i < prefixVols.length; i += 1) {
    untouchedVolumeIndices.push(merged.length);
    merged.push({ ...prefixVols[i], volumeIndex: merged.length });
  }
  for (let i = 0; i < windowVols.length; i += 1) {
    touchedVolumeIndices.push(merged.length);
    merged.push({ ...windowVols[i], volumeIndex: merged.length });
  }
  for (let i = 0; i < tailVols.length; i += 1) {
    untouchedVolumeIndices.push(merged.length);
    merged.push({ ...tailVols[i], volumeIndex: merged.length });
  }

  return {
    volumes: merged,
    touchedVolumeIndices,
    untouchedVolumeIndices,
    cascadeBoundedToTwoVolumes: true,
  };
}

export interface SlotRoutingHeader {
  readonly slotHint: number;
  readonly stableNuid: string;
  readonly subsystemId?: string;
  readonly filePath?: string;
  readonly shard?: RomShardName;
}

export interface CartridgeRenameInput {
  readonly fromNuid: string;
  readonly toNuid: string;
  readonly fromPath: string;
  readonly toPath: string;
  readonly contentSha256?: string;
}

export interface CartridgeRenameRedirectEntry {
  readonly fromNuid: string;
  readonly toNuid: string;
  readonly fromPath: string;
  readonly toPath: string;
  readonly redirectDepth: 1;
  readonly createdGeneration: number;
  readonly lastUpdatedGeneration: number;
  readonly contentSha256?: string;
}

export interface ShelfL0RedirectEntry {
  readonly subsystemId: string;
  readonly fromNuid: string;
  readonly toNuid: string;
  readonly fromPath: string;
  readonly toPath: string;
  readonly redirectDepth: 1;
}

export interface TombstoneCompactionResult {
  readonly retained: readonly CartridgeRenameRedirectEntry[];
  readonly pruned: readonly CartridgeRenameRedirectEntry[];
  readonly retainedCount: number;
  readonly prunedCount: number;
}

export function applyFlattenedRenameRedirects(
  existingRedirects: readonly CartridgeRenameRedirectEntry[],
  renames: readonly CartridgeRenameInput[],
  currentGeneration: number,
): CartridgeRenameRedirectEntry[] {
  const byFrom = new Map<string, CartridgeRenameRedirectEntry>();
  const incomingByTarget = new Map<string, Set<string>>();
  const addIncoming = (target: string, from: string): void => {
    let set = incomingByTarget.get(target);
    if (!set) {
      set = new Set<string>();
      incomingByTarget.set(target, set);
    }
    set.add(from);
  };
  const removeIncoming = (target: string, from: string): void => {
    const set = incomingByTarget.get(target);
    if (!set) return;
    set.delete(from);
    if (set.size === 0) incomingByTarget.delete(target);
  };

  for (let i = 0; i < existingRedirects.length; i += 1) {
    const entry = existingRedirects[i];
    if (!entry.fromNuid || !entry.toNuid || entry.fromNuid === entry.toNuid) continue;
    byFrom.set(entry.fromNuid, { ...entry, redirectDepth: 1 });
    addIncoming(entry.toNuid, entry.fromNuid);
  }

  for (let i = 0; i < renames.length; i += 1) {
    const rn = renames[i];
    const fromNuid = rn.fromNuid;
    const toNuid = rn.toNuid;
    if (!fromNuid || !toNuid || fromNuid === toNuid) continue;

    // Eagerly flatten any existing redirects targeting fromNuid so redirectDepth <= 1 always holds.
    const incoming = incomingByTarget.get(fromNuid);
    if (incoming) {
      const prevFroms = Array.from(incoming);
      incomingByTarget.delete(fromNuid);
      for (let j = 0; j < prevFroms.length; j += 1) {
        const prevFrom = prevFroms[j];
        if (prevFrom === toNuid) {
          // Rename cycle (e.g. A -> B -> A): collapse and remove redundant tombstone.
          byFrom.delete(prevFrom);
          continue;
        }
        const prevEntry = byFrom.get(prevFrom);
        if (!prevEntry) continue;
        byFrom.set(prevFrom, {
          ...prevEntry,
          toNuid,
          toPath: rn.toPath,
          redirectDepth: 1,
          lastUpdatedGeneration: currentGeneration,
          ...(rn.contentSha256 ? { contentSha256: rn.contentSha256 } : {}),
        });
        addIncoming(toNuid, prevFrom);
      }
    }

    const existingForFrom = byFrom.get(fromNuid);
    if (existingForFrom) {
      removeIncoming(existingForFrom.toNuid, fromNuid);
    }

    byFrom.set(fromNuid, {
      fromNuid,
      toNuid,
      fromPath: rn.fromPath,
      toPath: rn.toPath,
      redirectDepth: 1,
      createdGeneration: currentGeneration,
      lastUpdatedGeneration: currentGeneration,
      ...(rn.contentSha256 ? { contentSha256: rn.contentSha256 } : {}),
    });
    addIncoming(toNuid, fromNuid);
  }

  return Array.from(byFrom.values()).sort((a, b) => compareCodeUnit(a.fromNuid, b.fromNuid));
}

export function compactRenameTombstones(
  redirects: readonly CartridgeRenameRedirectEntry[],
  currentGeneration: number,
  liveReferencedFromNuids: ReadonlySet<string>,
  options: { readonly retentionGenerations?: number } = {},
): TombstoneCompactionResult {
  const minRetention = Math.max(
    1,
    Math.trunc(options.retentionGenerations ?? DEFAULT_TOMBSTONE_RETENTION_GENERATIONS),
  );
  const retained: CartridgeRenameRedirectEntry[] = [];
  const pruned: CartridgeRenameRedirectEntry[] = [];
  for (let i = 0; i < redirects.length; i += 1) {
    const entry = redirects[i];
    const age = currentGeneration - entry.lastUpdatedGeneration;
    if (age < minRetention || liveReferencedFromNuids.has(entry.fromNuid)) {
      retained.push(entry);
    } else {
      pruned.push(entry);
    }
  }
  retained.sort((a, b) => compareCodeUnit(a.fromNuid, b.fromNuid));
  pruned.sort((a, b) => compareCodeUnit(a.fromNuid, b.fromNuid));
  return {
    retained,
    pruned,
    retainedCount: retained.length,
    prunedCount: pruned.length,
  };
}

export interface CartridgeStackManifest {
  readonly version: 1;
  readonly shelfVersion: number;
  readonly subsystemId: string;
  readonly scope: string;
  readonly volumeCount: number;
  readonly stackLidSha256: string;
  readonly publicStackLidSha256: string;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly truncated: boolean;
  readonly truncatedReason: string | null;
  readonly flags: readonly CartridgeHonestyFlag[];
  readonly volumes: readonly CartridgeStackVolumeEntry[];
  readonly compatAdaptedFromV1?: boolean;
  readonly generation?: number;
  readonly redirects?: readonly CartridgeRenameRedirectEntry[];
  readonly containerKind?: 'cartridge' | 'sub-cartridge';
  readonly parentContainerId?: string | null;
  readonly childCartridges?: readonly CartridgeChildReference[];
  readonly boxNodes?: readonly CartridgeBoxContainerNode[];
}

const KNOWN_HONESTY_FLAGS = new Set<string>([
  'SINGLE_FILE_SPLIT',
  'CHUNK_OVERFLOW',
  'MISSING_ROOT',
  'MAX_FILES_CAP',
  'SYMBOLS_TRUNCATED',
  'CONSUMED_KSYMS_TRUNCATED',
  'SEAMS_TRUNCATED',
  'TRUNCATED',
]);

function isIncompleteHonestyFlag(flag: CartridgeHonestyFlag): boolean {
  return flag !== 'SINGLE_FILE_SPLIT' && flag !== 'MISSING_ROOT';
}

export function computeStackLidSha256(
  subsystemId: string,
  volumeHashes: readonly string[],
): string {
  const h = createHash('sha256');
  h.update(`ODIN_STACK_LID_V1\0${subsystemId}\0${volumeHashes.length}`, 'utf8');
  for (let i = 0; i < volumeHashes.length; i += 1) {
    h.update(`\0${volumeHashes[i]}`, 'utf8');
  }
  return h.digest('hex');
}

export function validateCatalogShelfVersion(
  shelfVersion: unknown,
  sourcePath: string,
): number {
  if (shelfVersion === undefined) return 1; // PR #40 single-volume v1 compat
  if (shelfVersion === 1 || shelfVersion === SHELF_VERSION) return shelfVersion;
  throw new ShelfL0Error(
    'L0_VERSION_MISMATCH',
    sourcePath,
    `Unsupported catalog shelfVersion ${String(shelfVersion)} (expected 1 or ${SHELF_VERSION})`,
    'Rebuild the cartridge with `odin-cli cartridge build` or `odin-cli cartridge build-all`.',
  );
}

function collectCartridgeHonestyFlags(input: {
  readonly indexStatus?: ShelfL0IndexStatus;
  readonly truncatedByCap?: boolean;
  readonly symbolsTruncated?: boolean;
  readonly consumedKsymsTruncated?: boolean;
  readonly seamsTruncated?: boolean;
  readonly flags?: readonly string[];
  readonly files?: readonly { readonly flags?: readonly string[] }[];
}): CartridgeHonestyFlag[] {
  const set = new Set<CartridgeHonestyFlag>();
  if (Array.isArray(input.flags)) {
    for (const f of input.flags) {
      if (KNOWN_HONESTY_FLAGS.has(f)) set.add(f as CartridgeHonestyFlag);
    }
  }
  if (Array.isArray(input.files)) {
    for (let i = 0; i < input.files.length; i += 1) {
      const fList = input.files[i]?.flags;
      if (!Array.isArray(fList)) continue;
      for (const f of fList) {
        if (KNOWN_HONESTY_FLAGS.has(f)) set.add(f as CartridgeHonestyFlag);
      }
    }
  }
  if (input.truncatedByCap) set.add('MAX_FILES_CAP');
  if (input.symbolsTruncated) set.add('SYMBOLS_TRUNCATED');
  if (input.consumedKsymsTruncated) set.add('CONSUMED_KSYMS_TRUNCATED');
  if (input.seamsTruncated) set.add('SEAMS_TRUNCATED');
  const hasIncomplete = Array.from(set).some(isIncompleteHonestyFlag);
  if (input.indexStatus === 'TRUNCATED' && !hasIncomplete) {
    set.add('TRUNCATED');
  }
  return Array.from(set).sort(compareCodeUnit);
}

function computeHonestyRollup(
  flags: readonly CartridgeHonestyFlag[],
  indexStatus?: ShelfL0IndexStatus,
): {
  readonly indexStatus: ShelfL0IndexStatus;
  readonly truncated: boolean;
  readonly truncatedReason: string | null;
} {
  const incomplete = flags.filter(isIncompleteHonestyFlag);
  const truncated = incomplete.length > 0 || indexStatus === 'TRUNCATED';
  const nextStatus: ShelfL0IndexStatus = truncated
    ? 'TRUNCATED'
    : indexStatus === 'UNINDEXED'
      ? 'UNINDEXED'
      : 'INDEXED';
  const truncatedReason =
    incomplete.length > 0 ? incomplete.join(',') : truncated ? 'TRUNCATED' : null;
  return { indexStatus: nextStatus, truncated, truncatedReason };
}

export interface SubsystemCartridgeFileEntry {
  readonly filePath: string;
  readonly nuid: string;
  readonly shard: RomShardName;
  readonly symbolsTruncated?: boolean;
  readonly symbolsKept?: number;
  readonly symbolsSeen?: number;
  readonly seamsTruncated?: boolean;
  readonly seamsKept?: number;
  readonly seamsSeen?: number;
  readonly flags?: readonly CartridgeHonestyFlag[];
  readonly chunkCount?: number;
}

export interface SubsystemCartridgeSymbolEntry {
  readonly nuid: string;
  readonly filePath: string;
  readonly shard: RomShardName;
  readonly isStatic?: true;
  readonly visibility?: 'public' | 'static';
  readonly qualifiedName?: string;
  readonly exported?: false;
}

export interface SubsystemCartridgeCatalog {
  readonly version: 1;
  readonly subsystemId: string;
  readonly scope: string;
  readonly includeRoots: readonly string[];
  readonly fileCount: number;
  readonly sourceFileCount?: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly linkCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly shardBytes: Record<RomShardName, number>;
  readonly exportedKsyms: readonly string[];
  readonly consumedKsyms: readonly string[];
  readonly boundaryExports?: readonly string[];
  readonly boundaryImports?: readonly string[];
  readonly kconfigSymbols: readonly string[];
  readonly syscalls: readonly string[];
  readonly uapiEndpoints: readonly string[];
  readonly opsTables: readonly string[];
  readonly files: readonly SubsystemCartridgeFileEntry[];
  readonly symbols: Readonly<Record<string, readonly SubsystemCartridgeSymbolEntry[]>>;
  readonly indexStatus?: ShelfL0IndexStatus;
  readonly truncatedByCap?: boolean;
  readonly maxFiles?: number;
  readonly symbolsTruncated?: boolean;
  readonly truncatedSymbolFilesCount?: number;
  readonly symbolsKept?: number;
  readonly symbolsSeen?: number;
  readonly consumedKsymsTruncated?: boolean;
  readonly consumedKsymsKept?: number;
  readonly consumedKsymsSeen?: number;
  readonly unresolvedDroppedCount?: number;
  readonly seamsTruncated?: boolean;
  readonly truncatedSeamFilesCount?: number;
  readonly seamsKept?: number;
  readonly seamsSeen?: number;
  readonly indexerVersion?: number;
  readonly merkleLidSha256?: string;
  readonly shelfVersion?: number;
  readonly volumeCount?: number;
  readonly volumeIndex?: number;
  readonly routedViaVolumes?: boolean;
  readonly stackLidSha256?: string;
  readonly flags?: readonly CartridgeHonestyFlag[];
  readonly continuationPages?: readonly CartridgeContinuationPageEntry[];
  readonly spilledSymbolsCount?: number;
  readonly spilledSeamsCount?: number;
  readonly spilledUnresolvedCount?: number;
  readonly serviceBox?: string;
  readonly boxNodes?: readonly CartridgeBoxContainerNode[];
}

export interface CompileSubsystemCartridgeOptions {
  readonly repoRoot: string;
  readonly subsystemId: string;
  readonly outDir: string;
  readonly includeRoots?: readonly string[];
  readonly includeExcludedDirs?: readonly string[];
  readonly followIncludes?: boolean;
  readonly includeSearchPaths?: readonly string[];
  readonly sealedPaths?: readonly string[];
  readonly maxFiles?: number;
  readonly maxUnresolvedCalls?: number;
  readonly disableContinuationSpill?: boolean;
  readonly includeTests?: boolean;
  readonly scope?: string;
  readonly serviceBox?: string;
  readonly headerCacheDir?: string;
  readonly indexerVersion?: number;
  readonly enableMultiVolume?: boolean;
  readonly volumeBudget?: Partial<CartridgeVolumeBudget>;
  readonly onlyFiles?: ReadonlySet<string>;
  readonly containerKind?: 'cartridge' | 'sub-cartridge';
  readonly parentContainerId?: string | null;
  readonly childSpecs?: readonly SubsystemCartridgeBuildSpec[];
}

export interface SubsystemCartridgeBuildReport {
  readonly ok: true;
  readonly subsystemId: string;
  readonly romDir: string;
  readonly catalogPath: string;
  readonly fileCount: number;
  readonly sourceFileCount?: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly linkCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly shardBytes: Record<RomShardName, number>;
  readonly exportedKsymsCount: number;
  readonly kconfigCount: number;
  readonly heapUsedMb: number;
  readonly indexStatus: 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
  readonly truncatedByCap?: boolean;
  readonly maxFiles?: number;
  readonly symbolsTruncated: boolean;
  readonly truncatedSymbolFilesCount: number;
  readonly symbolsKept: number;
  readonly symbolsSeen: number;
  readonly consumedKsymsTruncated: boolean;
  readonly consumedKsymsKept: number;
  readonly consumedKsymsSeen: number;
  readonly unresolvedDroppedCount?: number;
  readonly seamsTruncated: boolean;
  readonly truncatedSeamFilesCount: number;
  readonly seamsKept: number;
  readonly seamsSeen: number;
  readonly indexerVersion?: number;
  readonly merkleLidSha256?: string;
  readonly shelfVersion?: number;
  readonly volumeCount?: number;
  readonly volumeIndex?: number;
  readonly routedViaVolumes?: boolean;
  readonly stackLidSha256?: string;
  readonly flags?: readonly CartridgeHonestyFlag[];
  readonly continuationPages?: readonly CartridgeContinuationPageEntry[];
  readonly spilledSymbolsCount?: number;
  readonly spilledSeamsCount?: number;
  readonly spilledUnresolvedCount?: number;
  readonly boxNodes?: readonly CartridgeBoxContainerNode[];
  readonly containerKind?: 'cartridge' | 'sub-cartridge';
  readonly parentContainerId?: string | null;
  readonly childCartridges?: readonly CartridgeChildReference[];
}

export interface SubsystemCartridgeBuildSpec {
  readonly subsystemId: string;
  readonly includeRoots: readonly string[];
  readonly scope?: string;
  readonly serviceBox?: string;
  readonly maxFiles?: number;
  readonly missingIncludeRoot?: string;
  readonly childSpecs?: readonly SubsystemCartridgeBuildSpec[];
}

const BUILD_ALL_SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'ODIN' + '-sealed',
  '.next',
  '.turbo',
  'coverage',
  'target',
  'build',
  'out',
  'third_party',
  'vendor',
  'docs',
  'data',
  'assets',
  'public',
  'static',
  'tmp',
  'secrets',
  'credentials',
  '__pycache__',
  '.venv',
  'venv',
  '.pytest_cache',
  '.mypy_cache',
  'include',
]);

/**
 * Discovers deterministic subsystem cartridge build specs for a repository,
 * either from an explicit subsystem list or from top-level source directories.
 */
export function discoverCartridgeSubsystemSpecs(
  repoRoot: string,
  explicitIds?: readonly string[],
): SubsystemCartridgeBuildSpec[] {
  const resolvedRoot = path.resolve(repoRoot);
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Repository root does not exist or is not a directory: ${resolvedRoot}`);
  }
  const specs: SubsystemCartridgeBuildSpec[] = [];
  if (explicitIds && explicitIds.length > 0) {
    const seen = new Set<string>();
    for (const raw of explicitIds) {
      const id = validateSubsystemId(raw);
      if (seen.has(id)) continue;
      seen.add(id);
      const directPath = path.join(resolvedRoot, id);
      const slashRel = id.includes('_') ? id.replace(/_/g, '/') : '';
      const slashPath = slashRel ? path.join(resolvedRoot, slashRel) : '';
      let includeRoot = id;
      let missingIncludeRoot: string | undefined;
      if (fs.existsSync(directPath) && fs.statSync(directPath).isDirectory()) {
        includeRoot = id;
      } else if (slashRel && fs.existsSync(slashPath) && fs.statSync(slashPath).isDirectory()) {
        includeRoot = slashRel;
      } else {
        missingIncludeRoot = id;
      }
      specs.push({
        subsystemId: id,
        includeRoots: [includeRoot],
        ...(missingIncludeRoot ? { missingIncludeRoot } : {}),
      });
    }
    specs.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
    return specs;
  }

  const entries = fs.readdirSync(resolvedRoot, { withFileTypes: true });
  entries.sort((a, b) => compareCodeUnit(a.name, b.name));
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const name = ent.name;
    if (name.startsWith('.') || BUILD_ALL_SKIP_DIRS.has(name) || BUILD_ALL_SKIP_DIRS.has(toAsciiLower(name))) {
      continue;
    }
    try {
      const id = validateSubsystemId(name);
      specs.push({ subsystemId: id, includeRoots: [name] });
    } catch {
      // skip directory names that are not valid subsystem IDs
    }
  }
  specs.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
  return specs;
}

export interface SubsystemCartridgeSummary {
  readonly subsystemId: string;
  readonly scope: string;
  readonly romDir: string;
  readonly mounted: boolean;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly exportedKsymsCount: number;
  readonly kconfigCount: number;
  readonly syscallsCount: number;
  readonly indexStatus?: 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
  readonly truncated: boolean;
  readonly truncatedReason: string | null;
  readonly flags: readonly CartridgeHonestyFlag[];
  readonly shelfVersion?: number;
  readonly volumeCount?: number;
  readonly volumeIndex?: number;
  readonly stackLidSha256?: string;
  readonly truncatedByCap?: boolean;
  readonly symbolsTruncated?: boolean;
  readonly consumedKsymsTruncated?: boolean;
  readonly unresolvedDroppedCount?: number;
  readonly seamsTruncated?: boolean;
}

export interface SubsystemCartridgeLookupHit {
  readonly subsystemId: string;
  readonly nuid: string;
  readonly filePath: string;
  readonly shard: RomShardName;
  readonly card: CoreCardRecord;
}

export type BoundaryLanguageClass = 'ksym' | 'c_cpp' | 'js_ts' | 'python';

export interface MainBusPostingEntry {
  readonly symbol: string;
  readonly role: 'producer_hub' | 'consumer_hub' | 'bidirectional_hub';
  readonly producerStacks: readonly string[];
  readonly consumerStacks: readonly string[];
  readonly producerCount: number;
  readonly consumerCount: number;
  readonly totalCount: number;
  readonly countOnly: boolean;
  readonly languageClass: BoundaryLanguageClass;
}

export interface CartridgeBoundaryContribution {
  readonly version: 1;
  readonly subsystemId: string;
  readonly role: ObserverRole;
  readonly stackLidSha256: string;
  readonly cardCount: number;
  readonly producers: readonly { readonly symbol: string; readonly languageClass: BoundaryLanguageClass }[];
  readonly consumers: readonly { readonly symbol: string; readonly languageClass: BoundaryLanguageClass }[];
  readonly kconfig: readonly string[];
  readonly headers: readonly string[];
}

export interface AnalyzeCrossCartridgeBoundariesOptions {
  readonly promoteThreshold?: number;
  readonly demoteThreshold?: number;
  readonly maxList?: number;
  readonly useCache?: boolean;
  readonly previousMainBusSymbols?: ReadonlySet<string>;
}

export interface CrossCartridgeBoundaryMergeStats {
  readonly algorithm: 'kway_merge';
  readonly totalStacks: number;
  readonly cachedStacksSkipped: number;
  readonly recomputedStacks: number;
  readonly uniqueSymbolsScanned: number;
  readonly mainBusPromotedCount: number;
  readonly mainBusDemotedCount: number;
}

export interface TransitiveHeaderImportersResult {
  readonly headerImportersCountByPath: Readonly<Record<string, number>>;
  readonly importersByHeader: ReadonlyMap<string, ReadonlySet<string>>;
  readonly nestedHeaderDetected: boolean;
  readonly nestedHeaders: readonly string[];
  readonly fanoutExceeded: boolean;
}

export interface CrossCartridgeBoundaryReport {
  readonly totalSubsystems: number;
  readonly totalColdCards: number;
  readonly matchedKsyms: readonly {
    readonly symbol: string;
    readonly producers: readonly string[];
    readonly consumers: readonly string[];
    readonly languageClass?: BoundaryLanguageClass;
  }[];
  readonly mainBus: readonly MainBusPostingEntry[];
  readonly sharedKconfig: readonly {
    readonly configName: string;
    readonly subsystems: readonly string[];
  }[];
  readonly sharedHeaders: readonly {
    readonly filePath: string;
    readonly subsystems: readonly string[];
  }[];
  readonly boundaryByLanguage: Readonly<Record<BoundaryLanguageClass, number>>;
  readonly mergeStats: CrossCartridgeBoundaryMergeStats;
}

const BOUNDARY_LANG_PRIORITY: Readonly<Record<BoundaryLanguageClass, number>> = {
  ksym: 0,
  c_cpp: 1,
  js_ts: 2,
  python: 3,
};

function isBoundaryLanguageClass(s: string): s is BoundaryLanguageClass {
  return s === 'ksym' || s === 'c_cpp' || s === 'js_ts' || s === 'python';
}

function parseBoundaryTaggedEntry(
  raw: string,
): { readonly symbol: string; readonly languageClass: BoundaryLanguageClass } | null {
  const colon = raw.indexOf(':');
  if (colon <= 0 || colon + 1 >= raw.length) return null;
  const lang = raw.slice(0, colon);
  const symbol = raw.slice(colon + 1);
  if (!isBoundaryLanguageClass(lang) || !symbol || symbol.startsWith('static:')) return null;
  return { symbol, languageClass: lang };
}

export function collectTransitiveHeaderImporters(
  changedPaths: Iterable<string>,
  importsByFile: ReadonlyMap<string, readonly string[]>,
  totalFileCount: number,
  headerFanoutThresholdMilli: number,
): TransitiveHeaderImportersResult {
  const headerImportersCountByPath: Record<string, number> = {};
  const importersByHeader = new Map<string, Set<string>>();
  const nestedHeaderSet = new Set<string>();
  let nestedHeaderDetected = false;
  let fanoutExceeded = false;

  const sortedFiles = Array.from(importsByFile.keys()).sort(compareCodeUnit);
  const sortedChanged = Array.from(changedPaths).sort(compareCodeUnit);

  for (let c = 0; c < sortedChanged.length; c += 1) {
    const chPath = sortedChanged[c];
    if (!isHeaderRelPath(chPath)) continue;

    const visitedHeaders = new Set<string>([chPath]);
    const importers = new Set<string>();
    const queue: string[] = [chPath];
    let head = 0;
    let stopBfs = false;

    while (head < queue.length && !stopBfs) {
      const curHdr = queue[head];
      head += 1;
      for (let i = 0; i < sortedFiles.length; i += 1) {
        const fPath = sortedFiles[i];
        if (fPath === curHdr || importers.has(fPath)) continue;
        const impSpecs = importsByFile.get(fPath);
        if (!impSpecs || impSpecs.length === 0) continue;
        let matches = false;
        for (let j = 0; j < impSpecs.length; j += 1) {
          if (importSpecMatchesHeader(impSpecs[j], curHdr)) {
            matches = true;
            break;
          }
        }
        if (!matches) continue;
        importers.add(fPath);
        if (isHeaderRelPath(fPath) && !visitedHeaders.has(fPath)) {
          visitedHeaders.add(fPath);
          nestedHeaderDetected = true;
          nestedHeaderSet.add(fPath);
          queue.push(fPath);
        }
        if (totalFileCount > 0 && importers.size * 1000 > totalFileCount * headerFanoutThresholdMilli) {
          fanoutExceeded = true;
          stopBfs = true;
          break;
        }
      }
    }

    headerImportersCountByPath[chPath] = importers.size;
    importersByHeader.set(chPath, importers);
  }

  return {
    headerImportersCountByPath,
    importersByHeader,
    nestedHeaderDetected,
    nestedHeaders: Array.from(nestedHeaderSet).sort(compareCodeUnit),
    fanoutExceeded,
  };
}

export function classifyMainBusSymbolWithHysteresis(
  symbol: string,
  producers: readonly string[],
  externalConsumers: readonly string[],
  previousMainBusSymbols: ReadonlySet<string>,
  options: {
    readonly promoteThreshold?: number;
    readonly demoteThreshold?: number;
    readonly maxList?: number;
    readonly languageClass?: BoundaryLanguageClass;
  } = {},
): {
  readonly isMainBus: boolean;
  readonly promoted: boolean;
  readonly demoted: boolean;
  readonly entry?: MainBusPostingEntry;
} {
  const promoteThreshold = Math.max(
    2,
    Math.trunc(options.promoteThreshold ?? DEFAULT_MAIN_BUS_PROMOTE_THRESHOLD),
  );
  const demoteThreshold = Math.max(
    1,
    Math.min(
      promoteThreshold - 1,
      Math.trunc(options.demoteThreshold ?? DEFAULT_MAIN_BUS_DEMOTE_THRESHOLD),
    ),
  );
  const maxList = Math.max(1, Math.trunc(options.maxList ?? MAIN_BUS_MAX_LIST));
  const languageClass: BoundaryLanguageClass = options.languageClass ?? 'ksym';
  const maxFanout = Math.max(producers.length, externalConsumers.length);
  const wasMainBus = previousMainBusSymbols.has(symbol);
  const isMainBus = wasMainBus ? maxFanout > demoteThreshold : maxFanout >= promoteThreshold;

  if (!isMainBus) {
    return {
      isMainBus: false,
      promoted: false,
      demoted: wasMainBus,
    };
  }

  const role: MainBusPostingEntry['role'] =
    producers.length >= promoteThreshold && externalConsumers.length >= promoteThreshold
      ? 'bidirectional_hub'
      : producers.length > externalConsumers.length
        ? 'producer_hub'
        : 'consumer_hub';
  const totalCount = producers.length + externalConsumers.length;
  const countOnly =
    producers.length > maxList || externalConsumers.length > maxList || totalCount > maxList;

  return {
    isMainBus: true,
    promoted: !wasMainBus,
    demoted: false,
    entry: {
      symbol,
      role,
      producerStacks: countOnly ? [] : [...producers],
      consumerStacks: countOnly ? [] : [...externalConsumers],
      producerCount: producers.length,
      consumerCount: externalConsumers.length,
      totalCount,
      countOnly,
      languageClass,
    },
  };
}

function validateSubsystemId(rawId: string): string {
  const id = String(rawId ?? '').trim();
  if (!id || id === '.' || id === '..' || id.includes('..') || !SAFE_SUBSYSTEM_ID_RE.test(id)) {
    throw new Error(`Invalid subsystem cartridge id: "${rawId}"`);
  }
  return id;
}

function normalizeRelPath(p: string): string {
  return String(p ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

export const CARTRIDGE_KERNEL_ROOT_NUID = 'ODIN-BOX-CART_ROOT';

export function cartridgeLidNuid(subsystemId: string): string {
  return `ODIN-BOX-CART_${validateSubsystemId(subsystemId)}`;
}

export function isDerivedCartridgeCard(
  card: { readonly tags?: readonly string[]; readonly fields?: Record<string, unknown> } | null | undefined,
): boolean {
  if (!card) return false;
  if (card.fields?.derived_cartridge_lid === true) return true;
  if (Array.isArray(card.tags)) {
    for (let i = 0; i < card.tags.length; i += 1) {
      const t = card.tags[i];
      if (typeof t === 'string' && (t.startsWith('cartridge-lid:') || t.startsWith('cartridge:'))) {
        return true;
      }
    }
  }
  return false;
}

export function isDerivedCartridgeLink(
  link: { readonly id?: string } | null | undefined,
): boolean {
  return Boolean(link && typeof link.id === 'string' && link.id.startsWith('cartridge-link:'));
}

export interface SubsystemCartridgeLidHeader {
  readonly version: 1;
  readonly subsystemId: string;
  readonly scope: string;
  readonly includeRoots: readonly string[];
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly linkCount: number;
  readonly shardCounts: { readonly public: number; readonly guild: number };
  readonly shardBytes: { readonly public: number; readonly guild: number };
  readonly exportedKsyms: readonly string[];
  readonly consumedKsyms: readonly string[];
  readonly boundaryExports?: readonly string[];
  readonly boundaryImports?: readonly string[];
  readonly kconfigSymbols: readonly string[];
  readonly syscalls: readonly string[];
  readonly uapiEndpoints: readonly string[];
  readonly opsTables: readonly string[];
  readonly folders: readonly string[];
  readonly romBuildIdentity: string;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly symbolsTruncated: boolean;
  readonly truncatedSymbolFilesCount: number;
  readonly symbolsKept: number;
  readonly symbolsSeen: number;
  readonly consumedKsymsTruncated: boolean;
  readonly consumedKsymsKept: number;
  readonly consumedKsymsSeen: number;
  readonly seamsTruncated: boolean;
  readonly truncatedSeamFilesCount: number;
  readonly seamsKept: number;
  readonly seamsSeen: number;
  readonly indexerVersion?: number;
  readonly merkleLidSha256?: string;
  readonly shelfVersion?: number;
  readonly volumeCount?: number;
  readonly volumeIndex?: number;
  readonly routedViaVolumes?: boolean;
  readonly stackLidSha256?: string;
  readonly flags?: readonly CartridgeHonestyFlag[];
  readonly continuationPages?: readonly CartridgeContinuationPageEntry[];
  readonly spilledSymbolsCount?: number;
  readonly spilledSeamsCount?: number;
  readonly spilledUnresolvedCount?: number;
}

export interface CartridgeMerkleSymbolSummary {
  readonly name: string;
  readonly nuid: string;
  readonly kind: string;
  readonly exported: boolean;
  readonly isStatic?: true;
}

export interface CartridgeFileMerkleLid {
  readonly version: 1;
  readonly indexerVersion: number;
  readonly filePath: string;
  readonly fileNuid: string;
  readonly shard: RomShardName;
  readonly contentSha256: string;
  readonly chunkId: string;
  readonly chunkSha256: string;
  readonly cardCount: number;
  readonly symbolCount: number;
  readonly symbols: readonly CartridgeMerkleSymbolSummary[];
  readonly exportedKsyms: readonly string[];
  readonly consumedKsyms: readonly string[];
  readonly kconfigSymbols: readonly string[];
  readonly syscalls: readonly string[];
  readonly uapiEndpoints: readonly string[];
  readonly opsTables: readonly string[];
  readonly imports: readonly string[];
  readonly lidSha256: string;
}

export interface CartridgeFolderMerkleLid {
  readonly version: 1;
  readonly folderPath: string;
  readonly files: readonly {
    readonly filePath?: string;
    readonly fileHash12: string;
    readonly shard: RomShardName;
    readonly lidSha256: string;
  }[];
  readonly lidSha256: string;
  readonly publicLidSha256: string;
}

export interface CartridgeMerkleConfigEntry {
  readonly relPath: string;
  readonly sha256: string;
}

export interface CartridgeMerkleLid {
  readonly version: 1;
  readonly indexerVersion: number;
  readonly subsystemId: string;
  readonly scope: string;
  readonly includeRoots: readonly string[];
  readonly folders: readonly {
    readonly folderPath: string;
    readonly lidSha256: string;
    readonly publicLidSha256: string;
  }[];
  readonly kconfigFiles: readonly CartridgeMerkleConfigEntry[];
  readonly buildFiles: readonly CartridgeMerkleConfigEntry[];
  readonly lidSha256: string;
  readonly publicLidSha256: string;
}

export interface KernelRootMerkleLid {
  readonly version: 1;
  readonly cartridges: readonly {
    readonly subsystemId: string;
    readonly lidSha256: string;
    readonly publicLidSha256: string;
    readonly indexerVersion: number;
  }[];
  readonly rootSha256: string;
  readonly publicRootSha256: string;
}

export interface NottIncrementalCartridgeResult {
  readonly subsystemId: string;
  readonly mode: NottCartridgeRebuildMode;
  readonly escalationReasons: readonly NottCartridgeEscalationReason[];
  readonly dirtyFiles: readonly string[];
  readonly removedFiles: readonly string[];
  readonly dirtyFolders: readonly string[];
  readonly bytesWritten: number;
  readonly totalCartridgeBytes: number;
  readonly rewriteRatio: number;
  readonly lidSha256: string;
  readonly publicLidSha256: string;
}

export interface NottIncrementalShelfRebuildOptions {
  readonly repoRoot: string;
  readonly outDir: string;
  readonly specs: readonly {
    readonly subsystemId: string;
    readonly includeRoots: readonly string[];
    readonly includeExcludedDirs?: readonly string[];
    readonly followIncludes?: boolean;
    readonly includeSearchPaths?: readonly string[];
    readonly sealedPaths?: readonly string[];
    readonly maxFiles?: number;
    readonly includeTests?: boolean;
    readonly scope?: string;
    readonly serviceBox?: string;
    readonly headerCacheDir?: string;
  }[];
  readonly indexerVersion?: number;
  readonly headerFanoutThresholdMilli?: number;
  readonly maxIncrementalDirtyRatioMilli?: number;
  readonly forceFull?: boolean;
}

export interface NottIncrementalShelfRebuildReport {
  readonly ok: true;
  readonly rootSha256: string;
  readonly publicRootSha256: string;
  readonly rootLidPath: string;
  readonly cartridges: readonly NottIncrementalCartridgeResult[];
}

interface CatalogDeltaLine {
  readonly op: 'upsert_file' | 'remove_file';
  readonly filePath: string;
  readonly fileEntry?: SubsystemCartridgeFileEntry;
  readonly symbols?: readonly {
    readonly symbolName: string;
    readonly entry: SubsystemCartridgeSymbolEntry;
  }[];
  readonly merkleLidSha256?: string;
}

function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function hashRelPath12(relPath: string): string {
  return sha256Text(normalizeRelPath(relPath)).slice(0, 12);
}

function folderOfRelPath(relPath: string): string {
  const norm = normalizeRelPath(relPath);
  const slash = norm.lastIndexOf('/');
  return slash >= 0 ? norm.slice(0, slash) : '.';
}

function l3LidRelPath(shard: RomShardName, filePath: string): string {
  return `${CARTRIDGE_MERKLE_LIDS_DIR}/L3/${shard}/f_${hashRelPath12(filePath)}.json`;
}

function l2LidRelPath(folderPath: string): string {
  return `${CARTRIDGE_MERKLE_LIDS_DIR}/L2/d_${hashRelPath12(folderPath)}.json`;
}

function computeL3LidSha256(lid: Omit<CartridgeFileMerkleLid, 'lidSha256'>): string {
  return sha256Text(
    JSON.stringify({
      version: 1,
      indexerVersion: lid.indexerVersion,
      filePath: lid.filePath,
      fileNuid: lid.fileNuid,
      shard: lid.shard,
      contentSha256: lid.contentSha256,
      chunkId: lid.chunkId,
      chunkSha256: lid.chunkSha256,
      cardCount: lid.cardCount,
      symbolCount: lid.symbolCount,
      symbols: lid.symbols,
      exportedKsyms: lid.exportedKsyms,
      consumedKsyms: lid.consumedKsyms,
      kconfigSymbols: lid.kconfigSymbols,
      syscalls: lid.syscalls,
      uapiEndpoints: lid.uapiEndpoints,
      opsTables: lid.opsTables,
      imports: lid.imports,
    }),
  );
}

function buildL2FolderLid(
  folderPath: string,
  entries: readonly {
    readonly filePath: string;
    readonly fileHash12: string;
    readonly shard: RomShardName;
    readonly lidSha256: string;
  }[],
): CartridgeFolderMerkleLid {
  const sorted = [...entries].sort(
    (a, b) => compareCodeUnit(a.fileHash12, b.fileHash12) || compareCodeUnit(a.shard, b.shard),
  );
  const fullFiles = sorted.map((e) => ({
    ...(e.shard !== 'secret' ? { filePath: e.filePath } : {}),
    fileHash12: e.fileHash12,
    shard: e.shard,
    lidSha256: e.lidSha256,
  }));
  const publicDigestRows = sorted
    .filter((e) => e.shard !== 'secret')
    .map((e) => [e.filePath, e.fileHash12, e.shard, e.lidSha256]);
  const fullDigestRows = sorted.map((e) => [e.fileHash12, e.shard, e.lidSha256]);
  const lidSha256 = sha256Text(JSON.stringify({ version: 1, folderPath, files: fullDigestRows }));
  const publicLidSha256 = sha256Text(
    JSON.stringify({ version: 1, folderPath, files: publicDigestRows }),
  );
  return {
    version: 1,
    folderPath,
    files: fullFiles,
    lidSha256,
    publicLidSha256,
  };
}

function buildL1CartridgeLid(
  indexerVersion: number,
  subsystemId: string,
  scope: string,
  includeRoots: readonly string[],
  folderLids: readonly {
    readonly folderPath: string;
    readonly lidSha256: string;
    readonly publicLidSha256: string;
  }[],
  kconfigFiles: readonly CartridgeMerkleConfigEntry[],
  buildFiles: readonly CartridgeMerkleConfigEntry[],
): CartridgeMerkleLid {
  const sortedFolders = [...folderLids].sort((a, b) => compareCodeUnit(a.folderPath, b.folderPath));
  const sortedRoots = [...includeRoots].map(normalizeRelPath).sort(compareCodeUnit);
  const sortedKconfig = [...kconfigFiles].sort((a, b) => compareCodeUnit(a.relPath, b.relPath));
  const sortedBuild = [...buildFiles].sort((a, b) => compareCodeUnit(a.relPath, b.relPath));
  const lidSha256 = sha256Text(
    JSON.stringify({
      version: 1,
      indexerVersion,
      subsystemId,
      scope,
      includeRoots: sortedRoots,
      folders: sortedFolders.map((f) => [f.folderPath, f.lidSha256]),
      kconfigFiles: sortedKconfig,
      buildFiles: sortedBuild,
    }),
  );
  const publicLidSha256 = sha256Text(
    JSON.stringify({
      version: 1,
      indexerVersion,
      subsystemId,
      scope,
      includeRoots: sortedRoots,
      folders: sortedFolders.map((f) => [f.folderPath, f.publicLidSha256]),
      kconfigFiles: sortedKconfig,
      buildFiles: sortedBuild,
    }),
  );
  return {
    version: 1,
    indexerVersion,
    subsystemId,
    scope,
    includeRoots: sortedRoots,
    folders: sortedFolders,
    kconfigFiles: sortedKconfig,
    buildFiles: sortedBuild,
    lidSha256,
    publicLidSha256,
  };
}

function isSealedRelPath(relPath: string, sealedSet: ReadonlySet<string>): boolean {
  if (sealedSet.has(relPath)) return true;
  for (const prefix of sealedSet) {
    if (prefix && relPath.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
      return true;
    }
  }
  return false;
}

function scanCartridgeConfigFiles(
  repoRoot: string,
  includeRoots: readonly string[],
  sealedPaths?: readonly string[],
): { kconfigFiles: CartridgeMerkleConfigEntry[]; buildFiles: CartridgeMerkleConfigEntry[] } {
  const sealedSet = new Set((sealedPaths ?? []).map(normalizeRelPath));
  const kconfigFiles: CartridgeMerkleConfigEntry[] = [];
  const buildFiles: CartridgeMerkleConfigEntry[] = [];
  const seen = new Set<string>();
  const skipDirs = new Set([
    '.git',
    'node_modules',
    'dist',
    'ODIN' + '-sealed',
    'secrets',
    'credentials',
    '__pycache__',
    '.venv',
    'venv',
  ]);
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name === '.' || ent.name === '..') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (skipDirs.has(ent.name) || skipDirs.has(toAsciiLower(ent.name))) continue;
        walk(full);
        continue;
      }
      if (!ent.isFile()) continue;
      const rel = normalizeRelPath(path.relative(repoRoot, full));
      if (!rel || seen.has(rel) || isSealedRelPath(rel, sealedSet)) continue;
      seen.add(rel);
      const isKc = /^kconfig(?:[._-].*)?$/i.test(ent.name);
      const isBuild = /^(?:makefile|gnumakefile|kbuild)$/i.test(ent.name);
      if (!isKc && !isBuild) continue;
      try {
        const digest = createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        if (isKc) kconfigFiles.push({ relPath: rel, sha256: digest });
        else buildFiles.push({ relPath: rel, sha256: digest });
      } catch {
        // skip unreadable config file
      }
    }
  };
  for (const r of includeRoots) {
    walk(path.resolve(repoRoot, r));
  }
  kconfigFiles.sort((a, b) => compareCodeUnit(a.relPath, b.relPath));
  buildFiles.sort((a, b) => compareCodeUnit(a.relPath, b.relPath));
  return { kconfigFiles, buildFiles };
}

function writeJsonCompactAtomic(absPath: string, value: unknown): number {
  const payload = JSON.stringify(value);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  writeFileAtomicWithRetry(absPath, payload, 'utf8');
  return Buffer.byteLength(payload, 'utf8');
}

function computeDirTotalBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const walk = (d: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        try {
          total += fs.statSync(full).size;
        } catch {
          // ignore race
        }
      }
    }
  };
  walk(dirPath);
  return total;
}

export function loadCartridgeMerkleLid(romDir: string): CartridgeMerkleLid | null {
  const lidPath = path.join(path.resolve(romDir), CARTRIDGE_L1_LID_RELPATH);
  if (!fs.existsSync(lidPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(lidPath, 'utf8')) as CartridgeMerkleLid;
    if (!parsed || parsed.version !== 1 || typeof parsed.lidSha256 !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeKernelRootLid(cartridgesDir: string): {
  readonly rootLid: KernelRootMerkleLid;
  readonly rootLidPath: string;
} {
  const resolvedDir = path.resolve(cartridgesDir);
  const discovered = discoverCartridgeDirs(resolvedDir);
  const entries: Array<{
    subsystemId: string;
    lidSha256: string;
    publicLidSha256: string;
    indexerVersion: number;
  }> = [];
  for (const d of discovered) {
    const l1 = loadCartridgeMerkleLid(d.romDir);
    if (!l1) continue;
    entries.push({
      subsystemId: l1.subsystemId,
      lidSha256: l1.lidSha256,
      publicLidSha256: l1.publicLidSha256,
      indexerVersion: l1.indexerVersion,
    });
  }
  entries.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
  const rootSha256 = sha256Text(
    JSON.stringify({
      version: 1,
      cartridges: entries.map((e) => [e.subsystemId, e.indexerVersion, e.lidSha256]),
    }),
  );
  const publicRootSha256 = sha256Text(
    JSON.stringify({
      version: 1,
      cartridges: entries.map((e) => [e.subsystemId, e.indexerVersion, e.publicLidSha256]),
    }),
  );
  const rootLid: KernelRootMerkleLid = {
    version: 1,
    cartridges: entries,
    rootSha256,
    publicRootSha256,
  };
  const rootLidPath = path.join(resolvedDir, KERNEL_ROOT_LID_FILENAME);
  writeJsonCompactAtomic(rootLidPath, rootLid);
  return { rootLid, rootLidPath };
}

export function loadKernelRootLid(cartridgesDir: string): KernelRootMerkleLid | null {
  const lidPath = path.join(path.resolve(cartridgesDir), KERNEL_ROOT_LID_FILENAME);
  if (!fs.existsSync(lidPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(lidPath, 'utf8')) as KernelRootMerkleLid;
    if (!parsed || parsed.version !== 1 || typeof parsed.rootSha256 !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function buildL3LidFromFileCards(
  indexerVersion: number,
  filePath: string,
  shard: RomShardName,
  contentSha256: string,
  chunkId: string,
  chunkSha256: string,
  fileCards: readonly CoreCardRecord[],
  imports: readonly string[],
): CartridgeFileMerkleLid {
  let fileNuid = '';
  const symbols: CartridgeMerkleSymbolSummary[] = [];
  const exportedKsymSet = new Set<string>();
  const consumedKsymSet = new Set<string>();
  const kconfigSet = new Set<string>();
  const syscallSet = new Set<string>();
  const uapiSet = new Set<string>();
  const opsSet = new Set<string>();

  for (const card of fileCards) {
    const sig = String(card.sig || card.type || '').trim().toUpperCase();
    if (sig === 'MOD') {
      fileNuid = card.nuid;
      if (shard !== 'secret' && Array.isArray(card.fields?.seams)) {
        for (const s of card.fields.seams) {
          if (!s || typeof s !== 'object') continue;
          const rec = s as { kind?: string; key?: string };
          if (typeof rec.key !== 'string') continue;
          if (rec.kind === 'exports_symbol' && rec.key.startsWith('ksym:')) {
            exportedKsymSet.add(rec.key.slice('ksym:'.length));
          } else if (rec.kind === 'consumes_symbol' && rec.key.startsWith('ksym:')) {
            consumedKsymSet.add(rec.key.slice('ksym:'.length));
          } else if (rec.kind === 'kconfig_dep' || rec.kind === 'kconfig_guard') {
            kconfigSet.add(rec.key);
          } else if (rec.kind === 'syscall') {
            syscallSet.add(rec.key);
          } else if (rec.kind === 'uapi_endpoint') {
            uapiSet.add(rec.key);
          } else if (rec.kind === 'ops_table') {
            opsSet.add(rec.key);
          }
        }
      }
    } else if (sig === 'TEC') {
      const symName = String(card.fields?.symbol_name ?? '').trim();
      if (!symName) continue;
      symbols.push({
        name: symName,
        nuid: card.nuid,
        kind: String(card.fields?.symbol_kind ?? 'function'),
        exported: card.fields?.exported !== false,
        ...(card.fields?.is_static === true ? { isStatic: true as const } : {}),
      });
    }
  }
  symbols.sort((a, b) => compareCodeUnit(a.nuid, b.nuid));

  const body: Omit<CartridgeFileMerkleLid, 'lidSha256'> = {
    version: 1,
    indexerVersion,
    filePath: normalizeRelPath(filePath),
    fileNuid,
    shard,
    contentSha256,
    chunkId,
    chunkSha256,
    cardCount: fileCards.length,
    symbolCount: symbols.length,
    symbols,
    exportedKsyms: Array.from(exportedKsymSet).sort(compareCodeUnit),
    consumedKsyms: Array.from(consumedKsymSet).sort(compareCodeUnit),
    kconfigSymbols: Array.from(kconfigSet).sort(compareCodeUnit),
    syscalls: Array.from(syscallSet).sort(compareCodeUnit),
    uapiEndpoints: Array.from(uapiSet).sort(compareCodeUnit),
    opsTables: Array.from(opsSet).sort(compareCodeUnit),
    imports: Array.from(new Set(imports)).sort(compareCodeUnit),
  };
  return {
    ...body,
    lidSha256: computeL3LidSha256(body),
  };
}

/**
 * Loads a subsystem cartridge catalog JSON file from `romDir`, folding any
 * incremental `catalog-delta.jsonl` lines when present.
 */
export function loadSubsystemCartridgeCatalog(romDir: string): SubsystemCartridgeCatalog | null {
  const resolvedRomDir = path.resolve(romDir);
  const catalogPath = path.join(resolvedRomDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
  if (!fs.existsSync(catalogPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as SubsystemCartridgeCatalog;
    if (!parsed || parsed.version !== 1 || typeof parsed.subsystemId !== 'string') {
      return null;
    }
    const validShelfVer = validateCatalogShelfVersion(parsed.shelfVersion, catalogPath);
    const normalizeCatalogEnvelope = (cat: SubsystemCartridgeCatalog): SubsystemCartridgeCatalog => {
      const effectiveMerkle = cat.merkleLidSha256 ?? '';
      const flags = collectCartridgeHonestyFlags(cat);
      return {
        ...cat,
        shelfVersion: validShelfVer,
        volumeCount:
          typeof cat.volumeCount === 'number' && Number.isFinite(cat.volumeCount) && cat.volumeCount >= 1
            ? Math.trunc(cat.volumeCount)
            : 1,
        volumeIndex:
          typeof cat.volumeIndex === 'number' && Number.isFinite(cat.volumeIndex) && cat.volumeIndex >= 0
            ? Math.trunc(cat.volumeIndex)
            : 0,
        stackLidSha256:
          typeof cat.stackLidSha256 === 'string' && cat.stackLidSha256
            ? cat.stackLidSha256
            : computeStackLidSha256(cat.subsystemId, [effectiveMerkle || cat.subsystemId]),
        ...(flags.length > 0 || cat.flags !== undefined ? { flags } : {}),
      };
    };
    const deltaPath = path.join(resolvedRomDir, CARTRIDGE_CATALOG_DELTA_FILENAME);
    if (!fs.existsSync(deltaPath)) return normalizeCatalogEnvelope(parsed);

    const filesByPath = new Map<string, SubsystemCartridgeFileEntry>();
    for (const f of parsed.files) {
      filesByPath.set(normalizeRelPath(f.filePath), f);
    }
    const symbolsMut: Record<string, SubsystemCartridgeSymbolEntry[]> = {};
    for (const symName of Object.keys(parsed.symbols)) {
      const list = parsed.symbols[symName];
      if (Array.isArray(list)) {
        symbolsMut[symName] = list.map((e) => ({ ...e }));
      }
    }
    let merkleLidSha256 = parsed.merkleLidSha256;
    const removeFileFromSymbols = (fp: string): void => {
      for (const symName of Object.keys(symbolsMut)) {
        const filtered = symbolsMut[symName].filter((e) => normalizeRelPath(e.filePath) !== fp);
        if (filtered.length === 0) {
          delete symbolsMut[symName];
        } else if (filtered.length !== symbolsMut[symName].length) {
          symbolsMut[symName] = filtered;
        }
      }
    };

    forEachJsonlLineChunked(deltaPath, (line) => {
      let rec: CatalogDeltaLine;
      try {
        rec = JSON.parse(line) as CatalogDeltaLine;
      } catch {
        return;
      }
      if (!rec || typeof rec.filePath !== 'string') return;
      const fp = normalizeRelPath(rec.filePath);
      if (rec.merkleLidSha256) merkleLidSha256 = rec.merkleLidSha256;
      if (rec.op === 'remove_file') {
        filesByPath.delete(fp);
        removeFileFromSymbols(fp);
        return;
      }
      if (rec.op === 'upsert_file') {
        removeFileFromSymbols(fp);
        if (rec.fileEntry) {
          filesByPath.set(fp, rec.fileEntry);
        }
        if (Array.isArray(rec.symbols)) {
          for (const s of rec.symbols) {
            if (!s || typeof s.symbolName !== 'string' || !s.entry) continue;
            const list = symbolsMut[s.symbolName] ?? [];
            list.push(s.entry);
            symbolsMut[s.symbolName] = list;
          }
        }
      }
    });

    const files = Array.from(filesByPath.values()).sort(
      (a, b) => compareCodeUnit(a.filePath, b.filePath) || compareCodeUnit(a.nuid, b.nuid),
    );
    let symbolCount = 0;
    for (const symName of Object.keys(symbolsMut)) {
      const list = symbolsMut[symName];
      list.sort(
        (a, b) => compareCodeUnit(a.filePath, b.filePath) || compareCodeUnit(a.nuid, b.nuid),
      );
      symbolCount += list.length;
    }
    return normalizeCatalogEnvelope({
      ...parsed,
      fileCount: files.length,
      symbolCount,
      files,
      symbols: symbolsMut,
      ...(merkleLidSha256 ? { merkleLidSha256 } : {}),
    });
  } catch (err) {
    if (err instanceof ShelfL0Error) throw err;
    return null;
  }
}

/**
 * Loads `stack-manifest.json` for a cartridge stack, failing closed on corrupt JSON
 * or incompatible `shelfVersion`. If absent (PR #40 single-volume v1 cartridge),
 * synthesizes a 1-volume compatibility envelope without mutating disk.
 */
export function loadCartridgeStackManifest(romDir: string): CartridgeStackManifest | null {
  const resolvedRomDir = path.resolve(romDir);
  const manifestPath = path.join(resolvedRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
  if (fs.existsSync(manifestPath)) {
    let parsed: CartridgeStackManifest;
    try {
      parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CartridgeStackManifest;
    } catch (err) {
      throw new ShelfL0Error(
        'L0_CORRUPT',
        manifestPath,
        `Malformed stack-manifest.json: ${err instanceof Error ? err.message : String(err)}`,
        'Rebuild the cartridge with `odin-cli cartridge build` or `odin-cli cartridge build-all`.',
      );
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.subsystemId !== 'string' ||
      !Array.isArray(parsed.volumes)
    ) {
      throw new ShelfL0Error(
        'L0_CORRUPT',
        manifestPath,
        'Malformed stack-manifest.json structure',
        'Rebuild the cartridge with `odin-cli cartridge build` or `odin-cli cartridge build-all`.',
      );
    }
    if (parsed.version !== STACK_MANIFEST_VERSION || parsed.shelfVersion !== SHELF_VERSION) {
      throw new ShelfL0Error(
        'L0_VERSION_MISMATCH',
        manifestPath,
        `Unsupported stack manifest version=${String(parsed.version)} shelfVersion=${String(parsed.shelfVersion)} (expected version=${STACK_MANIFEST_VERSION}, shelfVersion=${SHELF_VERSION})`,
        'Rebuild the cartridge with `odin-cli cartridge build` or `odin-cli cartridge build-all`.',
      );
    }
    return parsed;
  }

  // PR #40 single-volume compatibility adapter (no stack-manifest.json on disk).
  const cat = loadSubsystemCartridgeCatalog(resolvedRomDir);
  if (!cat) return null;
  const l1 = loadCartridgeMerkleLid(resolvedRomDir);
  const publicLid = l1?.publicLidSha256 ?? cat.merkleLidSha256 ?? '';
  const creatorLid = l1?.lidSha256 ?? publicLid;
  const flags = collectCartridgeHonestyFlags(cat);
  const rollup = computeHonestyRollup(flags, cat.indexStatus);
  const publicStackLidSha256 = computeStackLidSha256(cat.subsystemId, [publicLid || cat.subsystemId]);
  const stackLidSha256 = computeStackLidSha256(cat.subsystemId, [creatorLid || cat.subsystemId]);
  return {
    version: STACK_MANIFEST_VERSION,
    shelfVersion: cat.shelfVersion ?? 1,
    subsystemId: cat.subsystemId,
    scope: cat.scope,
    volumeCount: 1,
    stackLidSha256,
    publicStackLidSha256,
    indexStatus: rollup.indexStatus,
    truncated: rollup.truncated,
    truncatedReason: rollup.truncatedReason,
    flags,
    volumes: [
      {
        volumeIndex: 0,
        relDir: '.',
        merkleLidSha256: creatorLid,
        publicLidSha256: publicLid,
        fileCount: cat.fileCount,
        symbolCount: cat.symbolCount,
        cardCount: cat.cardCount,
        indexStatus: rollup.indexStatus,
        flags,
      },
    ],
    compatAdaptedFromV1: true,
  };
}

/**
 * Streams a subsystem cartridge catalog header (`cartridge-catalog.json`) in 64 KB chunks
 * without loading or parsing the `symbols` map (or retaining `files[]`) in RAM, and
 * strips `secret` shard counts so sealed counts cannot leak onto Lid cards.
 */
export function loadSubsystemCartridgeLidHeader(romDir: string): SubsystemCartridgeLidHeader | null {
  const resolvedRomDir = path.resolve(romDir);
  const catalogPath = path.join(resolvedRomDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
  if (!fs.existsSync(catalogPath)) return null;

  let fd = -1;
  try {
    const stat = fs.statSync(catalogPath);
    if (!stat.isFile()) return null;
    fd = fs.openSync(catalogPath, 'r');
    const CHUNK_BYTES = 65_536;
    const rawBuf = Buffer.allocUnsafe(CHUNK_BYTES);
    let buf = '';
    let pos = 0;
    let eof = false;

    const fill = (): boolean => {
      if (eof) return false;
      const bytesRead = fs.readSync(fd, rawBuf, 0, CHUNK_BYTES, null);
      if (bytesRead <= 0) {
        eof = true;
        return false;
      }
      if (pos > 0) {
        buf = buf.slice(pos);
        pos = 0;
      }
      buf += rawBuf.toString('utf8', 0, bytesRead);
      return true;
    };

    const ensure = (minChars = 1): boolean => {
      while (buf.length - pos < minChars) {
        if (!fill()) return buf.length - pos > 0;
      }
      return true;
    };

    const skipWs = (): void => {
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          if (c === 32 || c === 9 || c === 10 || c === 13) pos += 1;
          else return;
        }
        if (!fill()) return;
      }
    };

    const peekCode = (): number => {
      skipWs();
      return ensure(1) ? buf.charCodeAt(pos) : -1;
    };

    const readStringSlice = (): string => {
      const startPos = pos;
      pos += 1; // opening quote
      let out = '"';
      let segStart = pos;
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          if (c === 92 /* \ */) {
            pos += 1;
            if (!ensure(1)) throw new SyntaxError('Unterminated escape in JSON string');
            pos += 1;
            continue;
          }
          if (c === 34 /* " */) {
            out += buf.slice(segStart, pos + 1);
            pos += 1;
            return out;
          }
          pos += 1;
        }
        out += buf.slice(segStart, pos);
        if (!fill()) throw new SyntaxError('Unterminated JSON string');
        segStart = pos;
      }
      void startPos;
    };

    const readBalancedValueSlice = (): string => {
      skipWs();
      if (!ensure(1)) throw new SyntaxError('Unexpected end of JSON');
      const first = buf.charCodeAt(pos);
      if (first === 34) return readStringSlice();
      if (first === 123 || first === 91) {
        let out = '';
        let segStart = pos;
        let depth = 0;
        while (true) {
          while (pos < buf.length) {
            const c = buf.charCodeAt(pos);
            if (c === 34) {
              out += buf.slice(segStart, pos);
              out += readStringSlice();
              segStart = pos;
              continue;
            }
            if (c === 123 || c === 91) {
              depth += 1;
              pos += 1;
            } else if (c === 125 || c === 93) {
              depth -= 1;
              pos += 1;
              if (depth === 0) {
                out += buf.slice(segStart, pos);
                return out;
              }
            } else {
              pos += 1;
            }
          }
          out += buf.slice(segStart, pos);
          if (!fill()) throw new SyntaxError('Unterminated JSON container');
          segStart = pos;
        }
      }
      let out = '';
      let segStart = pos;
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          if (c === 44 || c === 125 || c === 93 || c === 32 || c === 9 || c === 10 || c === 13) {
            out += buf.slice(segStart, pos);
            if (!out) throw new SyntaxError('Unexpected token in JSON');
            return out;
          }
          pos += 1;
        }
        out += buf.slice(segStart, pos);
        if (!fill()) return out;
        segStart = pos;
      }
    };

    const skipBalancedValue = (): void => {
      skipWs();
      if (!ensure(1)) return;
      const first = buf.charCodeAt(pos);
      if (first === 34) {
        pos += 1;
        while (true) {
          while (pos < buf.length) {
            const c = buf.charCodeAt(pos);
            if (c === 92) {
              pos += 1;
              if (!ensure(1)) return;
              pos += 1;
              continue;
            }
            if (c === 34) {
              pos += 1;
              return;
            }
            pos += 1;
          }
          if (!fill()) return;
        }
      }
      if (first === 123 || first === 91) {
        let depth = 0;
        let inStr = false;
        while (true) {
          while (pos < buf.length) {
            const c = buf.charCodeAt(pos);
            if (inStr) {
              if (c === 92) {
                pos += 1;
                if (!ensure(1)) return;
                pos += 1;
                continue;
              }
              if (c === 34) inStr = false;
              pos += 1;
              continue;
            }
            if (c === 34) {
              inStr = true;
              pos += 1;
            } else if (c === 123 || c === 91) {
              depth += 1;
              pos += 1;
            } else if (c === 125 || c === 93) {
              depth -= 1;
              pos += 1;
              if (depth === 0) return;
            } else {
              pos += 1;
            }
          }
          if (!fill()) return;
        }
      }
      while (true) {
        while (pos < buf.length) {
          const c = buf.charCodeAt(pos);
          if (c === 44 || c === 125 || c === 93 || c === 32 || c === 9 || c === 10 || c === 13) return;
          pos += 1;
        }
        if (!fill()) return;
      }
    };

    const folderSet = new Set<string>();
    const streamFilesForFolders = (): void => {
      if (peekCode() !== 91 /* [ */) {
        skipBalancedValue();
        return;
      }
      pos += 1;
      let firstElem = true;
      while (true) {
        const ch = peekCode();
        if (ch === 93 /* ] */) {
          pos += 1;
          return;
        }
        if (!firstElem) {
          if (ch !== 44) throw new SyntaxError('Expected "," in files array');
          pos += 1;
        }
        firstElem = false;
        const elemRaw = readBalancedValueSlice();
        const entry = JSON.parse(elemRaw) as SubsystemCartridgeFileEntry;
        if (entry && entry.shard !== 'secret' && typeof entry.filePath === 'string') {
          const norm = normalizeRelPath(entry.filePath);
          const dir = path.posix.dirname(norm);
          if (dir && dir !== '.') folderSet.add(dir);
        }
      }
    };

    if (peekCode() !== 123 /* { */) return null;
    pos += 1;

    const headerObj: Record<string, unknown> = {};
    let firstProp = true;
    while (true) {
      const ch = peekCode();
      if (ch === 125 /* } */ || ch === -1) {
        if (ch === 125) pos += 1;
        break;
      }
      if (!firstProp) {
        if (ch !== 44 /* , */) throw new SyntaxError('Expected "," in catalog header');
        pos += 1;
      }
      firstProp = false;
      if (peekCode() !== 34) throw new SyntaxError('Expected property key in catalog header');
      const key = JSON.parse(readStringSlice()) as string;
      if (peekCode() !== 58 /* : */) throw new SyntaxError('Expected ":" after property key');
      pos += 1;

      if (key === 'symbols') {
        skipBalancedValue();
      } else if (key === 'files') {
        streamFilesForFolders();
      } else {
        headerObj[key] = JSON.parse(readBalancedValueSlice());
      }
    }

    if (headerObj.version !== 1 || typeof headerObj.subsystemId !== 'string') {
      return null;
    }
    const validShelfVer = validateCatalogShelfVersion(headerObj.shelfVersion, catalogPath);

    const rawShardCounts = (headerObj.shardCounts ?? {}) as Record<string, unknown>;
    const rawShardBytes = (headerObj.shardBytes ?? {}) as Record<string, unknown>;
    const shardCounts = {
      public: typeof rawShardCounts.public === 'number' ? rawShardCounts.public : 0,
      guild: typeof rawShardCounts.guild === 'number' ? rawShardCounts.guild : 0,
    };
    const shardBytes = {
      public: typeof rawShardBytes.public === 'number' ? rawShardBytes.public : 0,
      guild: typeof rawShardBytes.guild === 'number' ? rawShardBytes.guild : 0,
    };
    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    const numVal = (v: unknown, fallback = 0): number =>
      typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback;

    const symbolsTruncated = headerObj.symbolsTruncated === true;
    const consumedKsymsTruncated = headerObj.consumedKsymsTruncated === true;
    const seamsTruncated = headerObj.seamsTruncated === true;
    const indexStatus: ShelfL0IndexStatus =
      headerObj.indexStatus === 'UNINDEXED'
        ? 'UNINDEXED'
        : headerObj.indexStatus === 'TRUNCATED' ||
            symbolsTruncated ||
            consumedKsymsTruncated ||
            seamsTruncated
          ? 'TRUNCATED'
          : 'INDEXED';

    const fileCount = numVal(headerObj.fileCount);
    const symbolCount = numVal(headerObj.symbolCount);
    const cardCount = numVal(headerObj.cardCount);
    const linkCount = numVal(headerObj.linkCount);
    const romBuildIdentity = createHash('sha256')
      .update(
        `${headerObj.subsystemId}\0${fileCount}\0${symbolCount}\0${cardCount}\0${linkCount}\0${shardBytes.public}\0${shardBytes.guild}\0${stat.size}`,
      )
      .digest('hex')
      .slice(0, 16);

    const consumedKsyms = strArr(headerObj.consumedKsyms);
    const boundaryExports = strArr(headerObj.boundaryExports);
    const boundaryImports = strArr(headerObj.boundaryImports);
    const continuationPages = Array.isArray(headerObj.continuationPages)
      ? (headerObj.continuationPages.filter(
          (p): p is CartridgeContinuationPageEntry =>
            Boolean(
              p &&
                typeof p === 'object' &&
                typeof (p as CartridgeContinuationPageEntry).relPath === 'string' &&
                typeof (p as CartridgeContinuationPageEntry).kind === 'string',
            ),
        ))
      : undefined;
    return {
      version: 1,
      subsystemId: headerObj.subsystemId,
      scope: typeof headerObj.scope === 'string' ? headerObj.scope : headerObj.subsystemId,
      includeRoots: strArr(headerObj.includeRoots),
      fileCount,
      symbolCount,
      cardCount,
      linkCount,
      shardCounts,
      shardBytes,
      exportedKsyms: strArr(headerObj.exportedKsyms),
      consumedKsyms,
      ...(boundaryExports.length > 0 ? { boundaryExports } : {}),
      ...(boundaryImports.length > 0 ? { boundaryImports } : {}),
      kconfigSymbols: strArr(headerObj.kconfigSymbols),
      syscalls: strArr(headerObj.syscalls),
      uapiEndpoints: strArr(headerObj.uapiEndpoints),
      opsTables: strArr(headerObj.opsTables),
      folders: Array.from(folderSet).sort(compareCodeUnit),
      romBuildIdentity,
      indexStatus,
      symbolsTruncated,
      truncatedSymbolFilesCount: numVal(headerObj.truncatedSymbolFilesCount),
      symbolsKept: numVal(headerObj.symbolsKept, symbolCount),
      symbolsSeen: numVal(headerObj.symbolsSeen, symbolCount),
      consumedKsymsTruncated,
      consumedKsymsKept: numVal(headerObj.consumedKsymsKept, consumedKsyms.length),
      consumedKsymsSeen: numVal(headerObj.consumedKsymsSeen, consumedKsyms.length),
      seamsTruncated,
      truncatedSeamFilesCount: numVal(headerObj.truncatedSeamFilesCount),
      seamsKept: numVal(headerObj.seamsKept),
      seamsSeen: numVal(headerObj.seamsSeen),
      ...(typeof headerObj.indexerVersion === 'number'
        ? { indexerVersion: Math.trunc(headerObj.indexerVersion) }
        : {}),
      ...(typeof headerObj.merkleLidSha256 === 'string'
        ? { merkleLidSha256: headerObj.merkleLidSha256 }
        : {}),
      shelfVersion: validShelfVer,
      volumeCount:
        typeof headerObj.volumeCount === 'number' && Number.isFinite(headerObj.volumeCount) && headerObj.volumeCount >= 1
          ? Math.trunc(headerObj.volumeCount)
          : 1,
      volumeIndex:
        typeof headerObj.volumeIndex === 'number' && Number.isFinite(headerObj.volumeIndex) && headerObj.volumeIndex >= 0
          ? Math.trunc(headerObj.volumeIndex)
          : 0,
      ...(headerObj.routedViaVolumes === true ? { routedViaVolumes: true } : {}),
      stackLidSha256:
        typeof headerObj.stackLidSha256 === 'string' && headerObj.stackLidSha256
          ? headerObj.stackLidSha256
          : computeStackLidSha256(headerObj.subsystemId, [
              typeof headerObj.merkleLidSha256 === 'string' && headerObj.merkleLidSha256
                ? headerObj.merkleLidSha256
                : headerObj.subsystemId,
            ]),
      ...(Array.isArray(headerObj.flags)
        ? { flags: collectCartridgeHonestyFlags({ indexStatus, truncatedByCap: headerObj.truncatedByCap === true, symbolsTruncated, consumedKsymsTruncated, seamsTruncated, flags: strArr(headerObj.flags) }) }
        : {}),
      ...(continuationPages && continuationPages.length > 0 ? { continuationPages } : {}),
      ...(typeof headerObj.spilledSymbolsCount === 'number'
        ? { spilledSymbolsCount: numVal(headerObj.spilledSymbolsCount) }
        : {}),
      ...(typeof headerObj.spilledSeamsCount === 'number'
        ? { spilledSeamsCount: numVal(headerObj.spilledSeamsCount) }
        : {}),
      ...(typeof headerObj.spilledUnresolvedCount === 'number'
        ? { spilledUnresolvedCount: numVal(headerObj.spilledUnresolvedCount) }
        : {}),
    };
  } catch (err) {
    if (err instanceof ShelfL0Error) throw err;
    return null;
  } finally {
    if (fd >= 0) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
}

const CONTINUATION_PAGE_FILE_RE = /^(?:secret\.)?(?:symbols|seams|unresolved)\.page_\d+\.jsonl$/;

function cleanupStaleContinuationPages(romDir: string): void {
  if (!fs.existsSync(romDir)) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(romDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (
      CONTINUATION_PAGE_FILE_RE.test(ent.name) ||
      ent.name === CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME
    ) {
      try {
        fs.unlinkSync(path.join(romDir, ent.name));
      } catch {
        // ignore stale continuation cleanup error
      }
    }
  }
}

class ContinuationPageWriter {
  private readonly romDir: string;
  private readonly kind: CartridgeContinuationPageKind;
  private readonly secret: boolean;
  private readonly maxPageBytes: number;
  private readonly pages: CartridgeContinuationPageEntry[] = [];
  private totalEntries = 0;
  private pageIndex = 0;
  private curLines: string[] = [];
  private curBytes = 0;
  private curEntryCount = 0;
  private curFirstKey = '';
  private curLastKey = '';

  public constructor(
    romDir: string,
    kind: CartridgeContinuationPageKind,
    secret: boolean,
    maxPageBytes = DEFAULT_CONTINUATION_PAGE_MAX_BYTES,
  ) {
    this.romDir = romDir;
    this.kind = kind;
    this.secret = secret;
    this.maxPageBytes = Math.max(256, Math.trunc(maxPageBytes));
  }

  public push(key: string, record: unknown): void {
    const line = `${JSON.stringify(record)}\n`;
    const lineBytes = Buffer.byteLength(line, 'utf8');
    if (this.curEntryCount > 0 && this.curBytes + lineBytes > this.maxPageBytes) {
      this.flushCurrentPage();
    }
    if (this.curEntryCount === 0) {
      this.curFirstKey = key;
    }
    this.curLastKey = key;
    this.curLines.push(line);
    this.curBytes += lineBytes;
    this.curEntryCount += 1;
    this.totalEntries += 1;
  }

  private flushCurrentPage(): void {
    if (this.curEntryCount === 0) return;
    const prefix = this.secret ? 'secret.' : '';
    const relPath = `${prefix}${this.kind}.page_${String(this.pageIndex).padStart(3, '0')}.jsonl`;
    const absPath = path.join(this.romDir, relPath);
    const payload = Buffer.from(this.curLines.join(''), 'utf8');
    const tmpPath = `${absPath}.tmp-${process.pid}-${Date.now()}-${++catalogTmpSeq}`;
    fs.mkdirSync(this.romDir, { recursive: true });
    let fd = -1;
    try {
      fd = fs.openSync(tmpPath, 'wx');
      writeCatalogAllSync(fd, payload);
      fs.closeSync(fd);
      fd = -1;
      renameFileAtomicWithRetry(tmpPath, absPath);
    } catch (err) {
      if (fd !== -1) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore close error
        }
      }
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      throw err;
    }
    this.pages.push({
      kind: this.kind,
      pageIndex: this.pageIndex,
      relPath,
      entryCount: this.curEntryCount,
      byteOffset: 0,
      byteLen: payload.length,
      firstKey: this.curFirstKey,
      lastKey: this.curLastKey,
    });
    this.pageIndex += 1;
    this.curLines.length = 0;
    this.curBytes = 0;
    this.curEntryCount = 0;
    this.curFirstKey = '';
    this.curLastKey = '';
  }

  public finish(): { readonly pages: readonly CartridgeContinuationPageEntry[]; readonly totalEntries: number } {
    this.flushCurrentPage();
    return { pages: [...this.pages], totalEntries: this.totalEntries };
  }
}

function isMultiVolumeRoutedCatalog(
  rootCat: SubsystemCartridgeCatalog,
  stackManifest: CartridgeStackManifest | null,
): boolean {
  return Boolean(
    stackManifest &&
      stackManifest.volumeCount > 1 &&
      stackManifest.volumes.length > 0 &&
      (rootCat.routedViaVolumes === true ||
        (rootCat.files.length === 0 &&
          Object.keys(rootCat.symbols).length === 0 &&
          rootCat.fileCount > 0)),
  );
}

function forEachVolumeCatalog(
  romDir: string,
  rootCat: SubsystemCartridgeCatalog,
  stackManifest: CartridgeStackManifest | null,
  visitor: (
    volCat: SubsystemCartridgeCatalog,
    volumeIndex: number,
    volRelDir: string,
    volRomDir: string,
  ) => boolean | void,
  options?: { readonly onMissingVolume?: (volRelDir: string, volRomDir: string) => void },
): void {
  if (!isMultiVolumeRoutedCatalog(rootCat, stackManifest)) {
    visitor(rootCat, 0, '.', romDir);
    return;
  }
  const vols = [...stackManifest!.volumes].sort((a, b) => a.volumeIndex - b.volumeIndex);
  for (let i = 0; i < vols.length; i += 1) {
    const vol = vols[i];
    const volRomDir = path.join(romDir, vol.relDir);
    const volCat = loadSubsystemCartridgeCatalog(volRomDir);
    if (!volCat) {
      options?.onMissingVolume?.(vol.relDir, volRomDir);
      continue;
    }
    if (visitor(volCat, vol.volumeIndex, vol.relDir, volRomDir) === false) break;
  }
}

/**
 * Reads deterministic append-only continuation spill pages (`symbols`, `seams`, `unresolved`)
 * from a single-volume or multi-volume cartridge directory, honoring Heimdall role isolation
 * (secret continuation pages are only visible when `role === 'creator'`).
 */
export function readCartridgeContinuationPages(
  romDir: string,
  options: {
    readonly kind?: CartridgeContinuationPageKind;
    readonly role?: ObserverRole;
    readonly maxEntries?: number;
  } = {},
): {
  readonly pages: readonly CartridgeContinuationPageEntry[];
  readonly entries: readonly unknown[];
  readonly truncated: boolean;
} {
  const resolvedRomDir = path.resolve(romDir);
  const role: ObserverRole = options.role ?? 'creator';
  const kindFilter = options.kind;
  const maxEntries =
    options.maxEntries !== undefined && Number.isFinite(options.maxEntries) && options.maxEntries > 0
      ? Math.trunc(options.maxEntries)
      : Infinity;

  const smPath = path.join(resolvedRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
  const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(resolvedRomDir) : null;
  const targetDirs: string[] =
    sm && sm.volumeCount > 1 && sm.volumes.length > 0
      ? [...sm.volumes]
          .sort((a, b) => a.volumeIndex - b.volumeIndex)
          .map((v) => path.join(resolvedRomDir, v.relDir))
      : [resolvedRomDir];

  const allPages: CartridgeContinuationPageEntry[] = [];
  const entries: unknown[] = [];
  let truncated = false;

  for (const dir of targetDirs) {
    const hdr = loadSubsystemCartridgeLidHeader(dir);
    const dirPages: CartridgeContinuationPageEntry[] = [];
    if (hdr?.continuationPages && hdr.continuationPages.length > 0) {
      for (const p of hdr.continuationPages) {
        if (!kindFilter || p.kind === kindFilter) dirPages.push(p);
      }
    }
    if (role === 'creator') {
      const secMetaPath = path.join(dir, CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME);
      if (fs.existsSync(secMetaPath)) {
        try {
          const secParsed = JSON.parse(fs.readFileSync(secMetaPath, 'utf8')) as {
            pages?: CartridgeContinuationPageEntry[];
          };
          if (Array.isArray(secParsed?.pages)) {
            for (const p of secParsed.pages) {
              if (p && typeof p.relPath === 'string' && (!kindFilter || p.kind === kindFilter)) {
                dirPages.push(p);
              }
            }
          }
        } catch {
          // ignore malformed secret continuation metadata
        }
      }
    }
    dirPages.sort(
      (a, b) =>
        compareCodeUnit(a.kind, b.kind) ||
        a.pageIndex - b.pageIndex ||
        compareCodeUnit(a.relPath, b.relPath),
    );
    for (const page of dirPages) {
      allPages.push(page);
      if (truncated) continue;
      const absPage = path.join(dir, page.relPath);
      if (!fs.existsSync(absPage)) continue;
      forEachJsonlLineChunked(absPage, (line) => {
        if (entries.length >= maxEntries) {
          truncated = true;
          return false;
        }
        try {
          entries.push(JSON.parse(line));
        } catch {
          // skip malformed line
        }
        return true;
      });
    }
  }

  return { pages: allPages, entries, truncated };
}

/**
 * Compiles one repository subsystem into an independent seal-sharded binary ROM
 * cartridge plus a compact `cartridge-catalog.json` index for cold-by-default queries.
 */
let catalogTmpSeq = 0;
const CATALOG_WRITE_BATCH_BYTES = 64 * 1024;

function assertCatalogPathNotSymlink(targetPath: string): void {
  try {
    const st = fs.lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing symlink path: ${path.basename(targetPath)}`);
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
    throw err;
  }
}

function writeCatalogAllSync(fd: number, buf: Buffer): void {
  let offset = 0;
  while (offset < buf.byteLength) {
    const written = fs.writeSync(fd, buf, offset, buf.byteLength - offset);
    if (written <= 0) {
      throw new Error('Short write while writing cartridge catalog JSON');
    }
    offset += written;
  }
}

function renameFileAtomicWithRetry(tmpPath: string, resolved: string): void {
  assertCatalogPathNotSymlink(tmpPath);
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.renameSync(tmpPath, resolved);
      return;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts) {
        try {
          if (fs.existsSync(resolved)) {
            assertCatalogPathNotSymlink(resolved);
            fs.unlinkSync(resolved);
          }
        } catch {
          // retry rename on next pass
        }
        continue;
      }
      throw err;
    }
  }
}

export interface CartridgeCallLinkEntry {
  readonly sourceNuid: string;
  readonly targetNuid: string;
  readonly relationshipType: 'calls' | 'tests';
  readonly shard: RomShardName;
  readonly subsystemId: string;
  readonly configGuards?: readonly string[];
  readonly sourceRouting?: SlotRoutingHeader;
  readonly targetRouting?: SlotRoutingHeader;
  readonly confirmation: 'Box-confirmed';
}

export interface CartridgeCallerHit {
  readonly subsystemId: string;
  readonly sourceNuid: string;
  readonly targetNuid: string;
  readonly callerSymbol: string;
  readonly callerFile: string;
  readonly shard: RomShardName;
  readonly relationshipType: 'calls' | 'tests';
  readonly configGuards?: readonly string[];
  readonly confirmation: 'Box-confirmed' | 'partial';
  readonly card?: CoreCardRecord | null;
}

export interface CartridgeCallerQueryResult {
  readonly targetRef: string;
  readonly targetSymbol?: string;
  readonly targetNuids: readonly string[];
  readonly callers: readonly CartridgeCallerHit[];
  readonly totalMatches: number;
  readonly answerLabel: 'Box-confirmed' | 'partial';
  readonly partial: boolean;
  readonly graphCompleteness: 'box_confirmed' | 'partial_calls_preview' | 'partial_truncated';
  readonly usedCallLinkIndex: boolean;
  readonly truncatedCartridges: readonly string[];
  readonly searchedCartridges: readonly string[];
}

function callLinksFilenameForShard(shard: RomShardName): string {
  if (shard === 'secret') return CARTRIDGE_CALL_LINKS_SECRET_FILENAME;
  if (shard === 'guild') return CARTRIDGE_CALL_LINKS_GUILD_FILENAME;
  return CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME;
}

function makeStreamingJsonlWriter(finalPath: string): {
  pushLine: (line: string) => void;
  commit: () => number;
  abort: () => void;
} {
  const resolved = path.resolve(finalPath);
  const tmpPath = `${resolved}.tmp-${process.pid}-${Date.now()}-${++catalogTmpSeq}`;
  let fd = -1;
  let lineCount = 0;
  let pending: string[] = [];
  let pendingChars = 0;
  const flush = (): void => {
    if (pending.length === 0) return;
    if (fd === -1) {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      assertCatalogPathNotSymlink(resolved);
      fd = fs.openSync(tmpPath, 'wx');
      assertCatalogPathNotSymlink(tmpPath);
    }
    const chunk = pending.length === 1 ? pending[0] : pending.join('');
    pending = [];
    pendingChars = 0;
    writeCatalogAllSync(fd, Buffer.from(chunk, 'utf8'));
  };
  return {
    pushLine(line: string): void {
      lineCount += 1;
      pending.push(line);
      pendingChars += line.length;
      if (pendingChars >= CATALOG_WRITE_BATCH_BYTES) {
        flush();
      }
    },
    commit(): number {
      flush();
      if (fd === -1) {
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        assertCatalogPathNotSymlink(resolved);
        fd = fs.openSync(tmpPath, 'wx');
        assertCatalogPathNotSymlink(tmpPath);
      }
      fs.closeSync(fd);
      fd = -1;
      renameFileAtomicWithRetry(tmpPath, resolved);
      return lineCount;
    },
    abort(): void {
      pending = [];
      pendingChars = 0;
      if (fd !== -1) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore close error
        }
        fd = -1;
      }
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore temp cleanup error
      }
    },
  };
}

function writeCatalogJsonStreaming(
  catalogPath: string,
  catalogShell: SubsystemCartridgeCatalog,
  symbolMap: Map<string, SubsystemCartridgeSymbolEntry | SubsystemCartridgeSymbolEntry[]>,
): void {
  const resolved = path.resolve(catalogPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  assertCatalogPathNotSymlink(resolved);

  const shellJson = JSON.stringify(catalogShell);
  const marker = '"symbols":{}';
  const markerIdx = shellJson.lastIndexOf(marker);
  if (markerIdx === -1) {
    throw new Error(`Catalog shell missing expected symbols placeholder for ${resolved}`);
  }
  const prefix = shellJson.slice(0, markerIdx);
  const suffix = shellJson.slice(markerIdx + marker.length);

  const tmpPath = `${resolved}.tmp-${process.pid}-${Date.now()}-${++catalogTmpSeq}`;
  let fd = -1;
  const pending: string[] = [];
  let pendingBytes = 0;
  const flush = (): void => {
    if (pending.length === 0) return;
    const chunk = pending.length === 1 ? pending[0] : pending.join('');
    pending.length = 0;
    pendingBytes = 0;
    writeCatalogAllSync(fd, Buffer.from(chunk, 'utf8'));
  };
  const pushStr = (s: string): void => {
    pending.push(s);
    pendingBytes += s.length;
    if (pendingBytes >= CATALOG_WRITE_BATCH_BYTES) {
      flush();
    }
  };

  try {
    fd = fs.openSync(tmpPath, 'wx');
    assertCatalogPathNotSymlink(tmpPath);
    pushStr(prefix);
    if (symbolMap.size === 0) {
      pushStr('"symbols":{}');
    } else {
      pushStr('"symbols":{');
      const sortedKeys = Array.from(symbolMap.keys()).sort(compareCodeUnit);
      for (let kIdx = 0; kIdx < sortedKeys.length; kIdx += 1) {
        const key = sortedKeys[kIdx];
        const raw = symbolMap.get(key)!;
        symbolMap.delete(key);
        const list = Array.isArray(raw) ? raw : null;
        if (list && list.length > 1) {
          list.sort((a, b) => {
            const fc = compareCodeUnit(a.filePath, b.filePath);
            if (fc !== 0) return fc;
            return compareCodeUnit(a.nuid, b.nuid);
          });
        }
        if (kIdx > 0) pushStr(',');
        pushStr(`${JSON.stringify(key)}:[`);
        const count = list ? list.length : 1;
        for (let eIdx = 0; eIdx < count; eIdx += 1) {
          const entry = list ? list[eIdx] : (raw as SubsystemCartridgeSymbolEntry);
          const extraFlags =
            (entry.isStatic === true ? `,"isStatic":true` : '') +
            (entry.visibility ? `,"visibility":${JSON.stringify(entry.visibility)}` : '') +
            (entry.qualifiedName ? `,"qualifiedName":${JSON.stringify(entry.qualifiedName)}` : '') +
            (entry.exported === false ? `,"exported":false` : '');
          pushStr(
            `${eIdx > 0 ? ',' : ''}{"nuid":${JSON.stringify(entry.nuid)},"filePath":${JSON.stringify(entry.filePath)},"shard":${JSON.stringify(entry.shard)}${extraFlags}}`,
          );
        }
        pushStr(']');
      }
      sortedKeys.length = 0;
      pushStr('}');
    }
    pushStr(suffix);
    pushStr('\n');
    flush();

    fs.closeSync(fd);
    fd = -1;

    renameFileAtomicWithRetry(tmpPath, resolved);
    return;
  } catch (err) {
    if (fd !== -1) {
      try {
        fs.closeSync(fd);
      } catch {
        // non-fatal close failure
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // non-fatal temp cleanup failure
    }
    throw err;
  }
}

/**
 * Builds lightweight recursive `Box` container nodes from a flat or slash-nested
 * `serviceBox` path (e.g. `'billing/payments'`), assigning only visible non-secret
 * card NUIDs to the leaf Box (Heimdall zero-leak).
 */
function buildBoxContainerNodes(
  serviceBox: string,
  ownerContainerId: string,
  visibleCardNuids: readonly string[],
): CartridgeBoxContainerNode[] {
  const clean = String(serviceBox ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (clean.length === 0) return [];
  const uniqueVisible = Array.from(new Set(visibleCardNuids)).sort(compareCodeUnit);
  const openBnd: CoreNodeBoundary = {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance: 'public',
  };
  const out: CartridgeBoxContainerNode[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const name = clean.slice(0, i + 1).join('/');
    const id = `box:${name}`;
    const parentContainerId = i === 0 ? ownerContainerId : `box:${clean.slice(0, i).join('/')}`;
    const isLeaf = i === clean.length - 1;
    const childBoxIds = isLeaf ? [] : [`box:${clean.slice(0, i + 2).join('/')}`];
    out.push({
      id,
      containerKind: 'box',
      name,
      parentContainerId,
      childCardNuids: isLeaf ? uniqueVisible : [],
      childBoxIds,
      boundary: openBnd,
    });
  }
  return out;
}

/**
 * Loads lightweight `Box` container nodes from `boxes.json` (falling back to
 * `stack-manifest.json` / `cartridge-catalog.json` `boxNodes`). Returns `[]` cleanly
 * for legacy pre-Wave-D cartridges without `Box` containers.
 */
export function loadCartridgeBoxNodes(romDir: string): readonly CartridgeBoxContainerNode[] {
  const resolvedRomDir = path.resolve(romDir);
  const boxesPath = path.join(resolvedRomDir, CARTRIDGE_BOXES_FILENAME);
  if (fs.existsSync(boxesPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(boxesPath, 'utf8')) as {
        boxes?: CartridgeBoxContainerNode[];
      };
      if (Array.isArray(parsed?.boxes)) return parsed.boxes;
    } catch {
      return [];
    }
  }
  const smPath = path.join(resolvedRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
  if (fs.existsSync(smPath)) {
    try {
      const sm = loadCartridgeStackManifest(resolvedRomDir);
      if (sm?.boxNodes && sm.boxNodes.length > 0) return sm.boxNodes;
    } catch {
      // fall through
    }
  }
  return [];
}

/**
 * Recursively loads a cartridge / sub-cartridge / box tree starting from `romDir`,
 * failing closed with `CARTRIDGE_CONTAINER_CYCLE` on any path escape, duplicate
 * ancestor container ID, or cyclic `childCartridges` reference.
 */
export function loadCartridgeStackTree(romDir: string): CartridgeStackTreeNode {
  const resolvedRoot = path.resolve(romDir);

  const loadNode = (
    dir: string,
    visitedRealPaths: Set<string>,
    ancestorIds: Set<string>,
  ): CartridgeStackTreeNode => {
    const manifestPath = path.join(dir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const realDir = fs.realpathSync(dir);
    if (visitedRealPaths.has(realDir)) {
      throw new ShelfL0Error(
        'CARTRIDGE_CONTAINER_CYCLE',
        manifestPath,
        `Detected cyclic cartridge directory reference: ${dir}`,
        'Remove cyclic childCartridges reference and rebuild.',
      );
    }
    const manifest = loadCartridgeStackManifest(dir);
    if (!manifest) {
      throw new ShelfL0Error(
        'L0_MISSING',
        manifestPath,
        `Cartridge stack manifest not found in ${dir}`,
        'Rebuild the cartridge with `odin-cli cartridge build`.',
      );
    }
    const containerKind: 'cartridge' | 'sub-cartridge' = manifest.containerKind ?? 'cartridge';
    const containerId = `${containerKind}:${manifest.subsystemId}`;
    if (ancestorIds.has(containerId)) {
      throw new ShelfL0Error(
        'CARTRIDGE_CONTAINER_CYCLE',
        manifestPath,
        `Detected cyclic container ID "${containerId}"`,
        'Remove cyclic childCartridges reference and rebuild.',
      );
    }

    const nextReal = new Set(visitedRealPaths);
    nextReal.add(realDir);
    const nextAncestors = new Set(ancestorIds);
    nextAncestors.add(containerId);

    const boxes = loadCartridgeBoxNodes(dir);
    const children: CartridgeStackTreeNode[] = [];
    const childRefs = manifest.childCartridges ?? [];
    for (let i = 0; i < childRefs.length; i += 1) {
      const ref = childRefs[i];
      if (!ref || typeof ref.relDir !== 'string' || !ref.relDir.trim()) continue;
      if (path.isAbsolute(ref.relDir)) {
        throw new ShelfL0Error(
          'CARTRIDGE_CONTAINER_CYCLE',
          manifestPath,
          `Child cartridge relDir must be relative: "${ref.relDir}"`,
          'Remove invalid childCartridges reference and rebuild.',
        );
      }
      const childAbs = path.resolve(dir, ref.relDir);
      const relCheck = path.relative(dir, childAbs);
      if (
        relCheck === '' ||
        relCheck === '.' ||
        relCheck.startsWith('..') ||
        path.isAbsolute(relCheck)
      ) {
        throw new ShelfL0Error(
          'CARTRIDGE_CONTAINER_CYCLE',
          manifestPath,
          `Child cartridge relDir escapes parent or self-references: "${ref.relDir}"`,
          'Remove cyclic or escaping childCartridges reference and rebuild.',
        );
      }
      if (!fs.existsSync(childAbs)) continue;
      const childReal = fs.realpathSync(childAbs);
      if (nextReal.has(childReal)) {
        throw new ShelfL0Error(
          'CARTRIDGE_CONTAINER_CYCLE',
          manifestPath,
          `Detected cyclic child cartridge reference: "${ref.relDir}"`,
          'Remove cyclic childCartridges reference and rebuild.',
        );
      }
      children.push(loadNode(childAbs, nextReal, nextAncestors));
    }
    children.sort((a, b) => compareCodeUnit(a.containerId, b.containerId));
    return {
      containerId,
      containerKind,
      parentContainerId: manifest.parentContainerId ?? null,
      romDir: dir,
      manifest,
      boxes,
      children,
    };
  };

  return loadNode(resolvedRoot, new Set<string>(), new Set<string>());
}

function compileChildSubCartridges(
  parentOptions: CompileSubsystemCartridgeOptions,
  parentRomDir: string,
  parentSubsystemId: string,
  parentContainerId: string,
  headerCacheDir?: string,
): CartridgeChildReference[] {
  const childSpecs = parentOptions.childSpecs;
  if (!childSpecs || childSpecs.length === 0) return [];
  const subOutDir = path.join(parentRomDir, 'sub');
  const seenIds = new Set<string>();
  const refs: CartridgeChildReference[] = [];
  for (let i = 0; i < childSpecs.length; i += 1) {
    const spec = childSpecs[i];
    const childId = validateSubsystemId(spec.subsystemId);
    if (childId === parentSubsystemId || seenIds.has(childId)) {
      throw new ShelfL0Error(
        'CARTRIDGE_CONTAINER_CYCLE',
        path.join(parentRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME),
        `Invalid recursive childSpec id "${childId}" under "${parentSubsystemId}"`,
        'Ensure childSpecs use unique IDs distinct from their parent cartridge.',
      );
    }
    seenIds.add(childId);
    const childReport = compileSubsystemCartridge({
      repoRoot: parentOptions.repoRoot,
      subsystemId: childId,
      outDir: subOutDir,
      includeRoots: spec.includeRoots,
      includeExcludedDirs: parentOptions.includeExcludedDirs,
      followIncludes: parentOptions.followIncludes,
      includeSearchPaths: parentOptions.includeSearchPaths,
      sealedPaths: parentOptions.sealedPaths,
      maxFiles: spec.maxFiles ?? parentOptions.maxFiles,
      ...(parentOptions.maxUnresolvedCalls !== undefined
        ? { maxUnresolvedCalls: parentOptions.maxUnresolvedCalls }
        : {}),
      ...(parentOptions.disableContinuationSpill ? { disableContinuationSpill: true } : {}),
      includeTests: parentOptions.includeTests,
      scope: spec.scope ?? parentOptions.scope,
      serviceBox: spec.serviceBox ?? parentOptions.serviceBox,
      headerCacheDir: headerCacheDir === undefined ? '' : headerCacheDir,
      indexerVersion: parentOptions.indexerVersion,
      enableMultiVolume: parentOptions.enableMultiVolume,
      volumeBudget: parentOptions.volumeBudget,
      containerKind: 'sub-cartridge',
      parentContainerId,
      childSpecs: spec.childSpecs,
    });
    refs.push({
      subsystemId: childId,
      relDir: `sub/${childId}`,
      containerKind: 'sub-cartridge',
      parentContainerId,
      stackLidSha256: childReport.stackLidSha256 ?? childReport.merkleLidSha256 ?? '',
      publicStackLidSha256: childReport.stackLidSha256 ?? childReport.merkleLidSha256 ?? '',
      fileCount: childReport.fileCount,
      symbolCount: childReport.symbolCount,
      cardCount: childReport.cardCount,
    });
  }
  refs.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
  return refs;
}

export function compileSubsystemCartridge(
  options: CompileSubsystemCartridgeOptions,
): SubsystemCartridgeBuildReport {
  const subsystemId = validateSubsystemId(options.subsystemId);
  const repoRoot = path.resolve(options.repoRoot);
  if (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory()) {
    throw new Error(`Failed to compile subsystem cartridge "${subsystemId}": repository root does not exist (${repoRoot}).`);
  }
  const scope = (options.scope ?? subsystemId).trim() || subsystemId;
  const serviceBox = (options.serviceBox ?? subsystemId).trim() || subsystemId;
  const containerKind: 'cartridge' | 'sub-cartridge' = options.containerKind ?? 'cartridge';
  const parentContainerId: string | null = options.parentContainerId ?? null;
  const ownContainerId = `${containerKind}:${subsystemId}`;
  const outRoot = path.resolve(options.outDir);
  const romDir = path.join(outRoot, subsystemId);
  const romDirExisted = fs.existsSync(romDir);

  const effectiveBudget = resolveCartridgeVolumeBudget(options.volumeBudget);
  const effectiveIndexerVersion = options.indexerVersion ?? VOR_INDEXER_VERSION;

  try {
    fs.mkdirSync(romDir, { recursive: true });

    // Multi-volume CDC continuation compilation when explicitly enabled or budget-partitioned.
    if (
      !options.onlyFiles &&
      (options.enableMultiVolume === true || options.volumeBudget !== undefined)
    ) {
      const disc = discoverVorSourceFiles({
        repoRoot,
        includeRoots: options.includeRoots,
        includeExcludedDirs: options.includeExcludedDirs,
        followIncludes: options.followIncludes,
        includeSearchPaths: options.includeSearchPaths,
        maxFiles: options.maxFiles,
        includeTests: options.includeTests,
      });
      const fileInputs: CdcFileInput[] = [];
      for (const relPath of disc.relFiles) {
        let byteLen = 0;
        try {
          byteLen = fs.statSync(path.join(repoRoot, relPath)).size;
        } catch {
          byteLen = 0;
        }
        fileInputs.push({ relPath, byteLen });
      }
      const partitions = partitionFilesIntoCdcVolumes(fileInputs, effectiveBudget);
      if (partitions.length > 1) {
        const volEntries: CartridgeStackVolumeEntry[] = [];
        const creatorLids: string[] = [];
        const publicLids: string[] = [];
        const mergedExported = new Set<string>();
        const mergedConsumed = new Set<string>();
        const mergedBoundaryExports = new Set<string>();
        const mergedBoundaryImports = new Set<string>();
        const mergedKconfig = new Set<string>();
        const mergedSyscalls = new Set<string>();
        const mergedUapi = new Set<string>();
        const mergedOps = new Set<string>();
        const mergedFlagsSet = new Set<CartridgeHonestyFlag>();
        const shardCounts: Record<RomShardName, number> = { public: 0, guild: 0, secret: 0 };
        const shardBytes: Record<RomShardName, number> = { public: 0, guild: 0, secret: 0 };
        let totalFileCount = 0;
        let totalSourceFileCount = 0;
        let totalSymbolCount = 0;
        let totalCardCount = 0;
        let totalLinkCount = 0;
        let maxHeapMb = 0;
        let anySymbolsTruncated = false;
        let totalTruncatedSymbolFiles = 0;
        let totalSymbolsKept = 0;
        let totalSymbolsSeen = 0;
        let anyConsumedTruncated = false;
        let totalConsumedKept = 0;
        let totalConsumedSeen = 0;
        let totalUnresolvedDropped = 0;
        let anySeamsTruncated = false;
        let totalTruncatedSeamFiles = 0;
        let totalSeamsKept = 0;
        let totalSeamsSeen = 0;
        let totalSpilledSymbols = 0;
        let totalSpilledSeams = 0;
        let totalSpilledUnresolved = 0;
        const mergedContinuationPages: CartridgeContinuationPageEntry[] = [];
        let anyTruncatedByCap = disc.truncatedByCap;

        const headerCacheDirMulti = options.headerCacheDir === ''
          ? undefined
          : (options.headerCacheDir ?? path.join(outRoot, '.vor-header-cache'));

        for (let vi = 0; vi < partitions.length; vi += 1) {
          const part = partitions[vi];
          const volRelDir = `vol_${String(vi).padStart(3, '0')}`;
          const volReport = compileSubsystemCartridge({
            repoRoot,
            subsystemId: volRelDir,
            outDir: romDir,
            includeRoots: options.includeRoots,
            includeExcludedDirs: options.includeExcludedDirs,
            followIncludes: options.followIncludes,
            includeSearchPaths: options.includeSearchPaths,
            sealedPaths: options.sealedPaths,
            maxFiles: options.maxFiles,
            ...(options.maxUnresolvedCalls !== undefined ? { maxUnresolvedCalls: options.maxUnresolvedCalls } : {}),
            ...(options.disableContinuationSpill ? { disableContinuationSpill: true } : {}),
            includeTests: options.includeTests,
            scope,
            serviceBox,
            headerCacheDir: headerCacheDirMulti === undefined ? '' : headerCacheDirMulti,
            indexerVersion: effectiveIndexerVersion,
            volumeBudget: effectiveBudget,
            onlyFiles: new Set(part.files.map((f) => f.relPath)),
          });
          if (volReport.heapUsedMb > maxHeapMb) maxHeapMb = volReport.heapUsedMb;
          const volL1 = loadCartridgeMerkleLid(volReport.romDir);
          const volPublicLid = volL1?.publicLidSha256 ?? volReport.merkleLidSha256 ?? '';
          const volCreatorLid = volL1?.lidSha256 ?? volPublicLid;
          creatorLids.push(volCreatorLid);
          publicLids.push(volPublicLid);
          const volFlags = collectCartridgeHonestyFlags({
            indexStatus: volReport.indexStatus,
            truncatedByCap: volReport.truncatedByCap,
            symbolsTruncated: volReport.symbolsTruncated,
            consumedKsymsTruncated: volReport.consumedKsymsTruncated,
            seamsTruncated: volReport.seamsTruncated,
            flags: volReport.flags,
          });
          for (const fl of volFlags) mergedFlagsSet.add(fl);
          volEntries.push({
            volumeIndex: vi,
            relDir: volRelDir,
            merkleLidSha256: volCreatorLid,
            publicLidSha256: volPublicLid,
            fileCount: volReport.fileCount,
            symbolCount: volReport.symbolCount,
            cardCount: volReport.cardCount,
            indexStatus: volReport.indexStatus,
            flags: volFlags,
            firstFilePath: part.firstFilePath,
            lastFilePath: part.lastFilePath,
          });

          const volHdr = loadSubsystemCartridgeLidHeader(volReport.romDir);
          if (volHdr) {
            for (const k of volHdr.exportedKsyms) mergedExported.add(k);
            for (const k of volHdr.consumedKsyms) mergedConsumed.add(k);
            if (volHdr.boundaryExports) {
              for (const b of volHdr.boundaryExports) mergedBoundaryExports.add(b);
            }
            if (volHdr.boundaryImports) {
              for (const b of volHdr.boundaryImports) mergedBoundaryImports.add(b);
            }
            for (const k of volHdr.kconfigSymbols) mergedKconfig.add(k);
            for (const k of volHdr.syscalls) mergedSyscalls.add(k);
            for (const k of volHdr.uapiEndpoints) mergedUapi.add(k);
            for (const k of volHdr.opsTables) mergedOps.add(k);
            if (volHdr.continuationPages) {
              for (const p of volHdr.continuationPages) {
                mergedContinuationPages.push({
                  ...p,
                  relPath: `${volRelDir}/${p.relPath}`,
                });
              }
            }
          }
          totalFileCount += volReport.fileCount;
          totalSourceFileCount += volReport.sourceFileCount ?? volReport.fileCount;
          totalSymbolCount += volReport.symbolCount;
          totalCardCount += volReport.cardCount;
          totalLinkCount += volReport.linkCount;
          shardCounts.public += volReport.shardCounts.public;
          shardCounts.guild += volReport.shardCounts.guild;
          shardCounts.secret += volReport.shardCounts.secret;
          shardBytes.public += volReport.shardBytes.public;
          shardBytes.guild += volReport.shardBytes.guild;
          shardBytes.secret += volReport.shardBytes.secret;
          if (volReport.truncatedByCap) anyTruncatedByCap = true;
          if (volReport.symbolsTruncated) anySymbolsTruncated = true;
          totalTruncatedSymbolFiles += volReport.truncatedSymbolFilesCount;
          totalSymbolsKept += volReport.symbolsKept;
          totalSymbolsSeen += volReport.symbolsSeen;
          if (volReport.consumedKsymsTruncated) anyConsumedTruncated = true;
          totalConsumedKept += volReport.consumedKsymsKept;
          totalConsumedSeen += volReport.consumedKsymsSeen;
          totalUnresolvedDropped += volReport.unresolvedDroppedCount ?? 0;
          if (volReport.seamsTruncated) anySeamsTruncated = true;
          totalTruncatedSeamFiles += volReport.truncatedSeamFilesCount;
          totalSeamsKept += volReport.seamsKept;
          totalSeamsSeen += volReport.seamsSeen;
          totalSpilledSymbols += volReport.spilledSymbolsCount ?? 0;
          totalSpilledSeams += volReport.spilledSeamsCount ?? 0;
          totalSpilledUnresolved += volReport.spilledUnresolvedCount ?? 0;
        }

        const mergedFlags = Array.from(mergedFlagsSet).sort(compareCodeUnit);
        const rollup = computeHonestyRollup(
          mergedFlags,
          anyTruncatedByCap || anySymbolsTruncated || anyConsumedTruncated || anySeamsTruncated
            ? 'TRUNCATED'
            : 'INDEXED',
        );
        const indexStatus: 'INDEXED' | 'TRUNCATED' =
          rollup.indexStatus === 'TRUNCATED' ? 'TRUNCATED' : 'INDEXED';
        const stackLidSha256 = computeStackLidSha256(subsystemId, creatorLids);
        const publicStackLidSha256 = computeStackLidSha256(subsystemId, publicLids);
        const exportedKsyms = Array.from(mergedExported).sort(compareCodeUnit);
        const kconfigSymbols = Array.from(mergedKconfig).sort(compareCodeUnit);

        const visibleBoxCardNuids: string[] = [];
        for (let vi = 0; vi < volEntries.length; vi += 1) {
          const vBoxes = loadCartridgeBoxNodes(path.join(romDir, volEntries[vi].relDir));
          for (const vb of vBoxes) {
            if (vb.childCardNuids.length > 0) visibleBoxCardNuids.push(...vb.childCardNuids);
          }
        }
        const multiBoxNodes = options.serviceBox
          ? buildBoxContainerNodes(serviceBox, ownContainerId, visibleBoxCardNuids)
          : [];
        if (multiBoxNodes.length > 0) {
          writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_BOXES_FILENAME), {
            version: 1,
            ownerContainerId: ownContainerId,
            boxes: multiBoxNodes,
          });
        }
        const multiChildCartridges = compileChildSubCartridges(
          options,
          romDir,
          subsystemId,
          ownContainerId,
          headerCacheDirMulti,
        );

        const stackManifest: CartridgeStackManifest = {
          version: STACK_MANIFEST_VERSION,
          shelfVersion: SHELF_VERSION,
          subsystemId,
          scope,
          volumeCount: volEntries.length,
          stackLidSha256,
          publicStackLidSha256,
          indexStatus,
          truncated: rollup.truncated,
          truncatedReason: rollup.truncatedReason,
          flags: mergedFlags,
          volumes: volEntries,
          containerKind,
          parentContainerId,
          ...(multiChildCartridges.length > 0 ? { childCartridges: multiChildCartridges } : {}),
        };
        writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_STACK_MANIFEST_FILENAME), stackManifest);
        writeFileAtomicWithRetry(
          path.join(romDir, 'manifest.json'),
          JSON.stringify({
            version: 1,
            magic: ROM_MAGIC,
            multiVolume: true,
            volumeCount: volEntries.length,
            shardCounts,
            beaconsByShard: { public: [], guild: [], secret: [] },
            crossingsByShard: { public: [], guild: [], secret: [] },
          }),
          'utf8',
        );
        const catalogPath = path.join(romDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
        const mergedCatalogShell: SubsystemCartridgeCatalog = {
          version: 1,
          subsystemId,
          scope,
          includeRoots: [...disc.includeRoots],
          fileCount: totalFileCount,
          sourceFileCount: totalSourceFileCount,
          symbolCount: totalSymbolCount,
          cardCount: totalCardCount,
          linkCount: totalLinkCount,
          shardCounts,
          shardBytes,
          exportedKsyms,
          consumedKsyms: Array.from(mergedConsumed).sort(compareCodeUnit),
          ...(mergedBoundaryExports.size > 0
            ? { boundaryExports: Array.from(mergedBoundaryExports).sort(compareCodeUnit) }
            : {}),
          ...(mergedBoundaryImports.size > 0
            ? { boundaryImports: Array.from(mergedBoundaryImports).sort(compareCodeUnit) }
            : {}),
          kconfigSymbols,
          syscalls: Array.from(mergedSyscalls).sort(compareCodeUnit),
          uapiEndpoints: Array.from(mergedUapi).sort(compareCodeUnit),
          opsTables: Array.from(mergedOps).sort(compareCodeUnit),
          files: [],
          symbols: {},
          indexStatus,
          truncatedByCap: anyTruncatedByCap,
          ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
          symbolsTruncated: anySymbolsTruncated,
          truncatedSymbolFilesCount: totalTruncatedSymbolFiles,
          symbolsKept: totalSymbolsKept,
          symbolsSeen: totalSymbolsSeen,
          consumedKsymsTruncated: anyConsumedTruncated,
          consumedKsymsKept: totalConsumedKept,
          consumedKsymsSeen: totalConsumedSeen,
          unresolvedDroppedCount: totalUnresolvedDropped,
          seamsTruncated: anySeamsTruncated,
          truncatedSeamFilesCount: totalTruncatedSeamFiles,
          seamsKept: totalSeamsKept,
          seamsSeen: totalSeamsSeen,
          indexerVersion: effectiveIndexerVersion,
          merkleLidSha256: publicStackLidSha256,
          shelfVersion: SHELF_VERSION,
          volumeCount: volEntries.length,
          volumeIndex: 0,
          routedViaVolumes: true,
          stackLidSha256: publicStackLidSha256,
          flags: mergedFlags,
          ...(mergedContinuationPages.length > 0 ? { continuationPages: mergedContinuationPages } : {}),
          ...(totalSpilledSymbols > 0 ? { spilledSymbolsCount: totalSpilledSymbols } : {}),
          ...(totalSpilledSeams > 0 ? { spilledSeamsCount: totalSpilledSeams } : {}),
          ...(totalSpilledUnresolved > 0 ? { spilledUnresolvedCount: totalSpilledUnresolved } : {}),
          ...(options.serviceBox ? { serviceBox } : {}),
        };
        writeCatalogJsonStreaming(catalogPath, mergedCatalogShell, new Map());

        return {
          ok: true,
          subsystemId,
          romDir,
          catalogPath,
          fileCount: totalFileCount,
          sourceFileCount: totalSourceFileCount,
          symbolCount: totalSymbolCount,
          cardCount: totalCardCount,
          linkCount: totalLinkCount,
          shardCounts,
          shardBytes,
          exportedKsymsCount: exportedKsyms.length,
          kconfigCount: kconfigSymbols.length,
          heapUsedMb: Math.max(
            maxHeapMb,
            Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
          ),
          indexStatus,
          truncatedByCap: anyTruncatedByCap,
          ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
          symbolsTruncated: anySymbolsTruncated,
          truncatedSymbolFilesCount: totalTruncatedSymbolFiles,
          symbolsKept: totalSymbolsKept,
          symbolsSeen: totalSymbolsSeen,
          consumedKsymsTruncated: anyConsumedTruncated,
          consumedKsymsKept: totalConsumedKept,
          consumedKsymsSeen: totalConsumedSeen,
          unresolvedDroppedCount: totalUnresolvedDropped,
          seamsTruncated: anySeamsTruncated,
          truncatedSeamFilesCount: totalTruncatedSeamFiles,
          seamsKept: totalSeamsKept,
          seamsSeen: totalSeamsSeen,
          indexerVersion: effectiveIndexerVersion,
          merkleLidSha256: publicStackLidSha256,
          shelfVersion: SHELF_VERSION,
          volumeCount: volEntries.length,
          volumeIndex: 0,
          routedViaVolumes: true,
          stackLidSha256: publicStackLidSha256,
          flags: mergedFlags,
          ...(mergedContinuationPages.length > 0 ? { continuationPages: mergedContinuationPages } : {}),
          ...(totalSpilledSymbols > 0 ? { spilledSymbolsCount: totalSpilledSymbols } : {}),
          ...(totalSpilledSeams > 0 ? { spilledSeamsCount: totalSpilledSeams } : {}),
          ...(totalSpilledUnresolved > 0 ? { spilledUnresolvedCount: totalSpilledUnresolved } : {}),
          ...(multiBoxNodes.length > 0 ? { boxNodes: multiBoxNodes } : {}),
          containerKind,
          parentContainerId,
          ...(multiChildCartridges.length > 0 ? { childCartridges: multiChildCartridges } : {}),
        };
      }
    }

    const headerCacheDir = options.headerCacheDir === ''
      ? undefined
      : (options.headerCacheDir ?? path.join(outRoot, '.vor-header-cache'));

    const exportedKsymSet = new Set<string>();
    const consumedKsymSet = new Set<string>();
    const boundaryExportSet = new Set<string>();
    const boundaryImportSet = new Set<string>();
    const staticOnlyCandidates = new Set<string>();
    const nonStaticDefinedNames = new Set<string>();
    const localDefinedCSymbols = new Set<string>();
    const rawCExternCalls = new Set<string>();
    const rawCExternDecls = new Set<string>();
    const truncatedSymbolsByPath = new Map<string, { kept: number; seen: number }>();
    const contentHashByFile = new Map<string, string>();
    const importsByFile = new Map<string, string[]>();
    const maxUnresolvedCalls =
      options.maxUnresolvedCalls !== undefined && Number.isFinite(options.maxUnresolvedCalls)
        ? Math.max(1, Math.trunc(options.maxUnresolvedCalls))
        : effectiveBudget.maxUnresolvedCallsPerVolume;
    const spillSymbolsAndSeams = options.disableContinuationSpill !== true;
    const explicitUnresolvedCap =
      options.maxUnresolvedCalls !== undefined || options.disableContinuationSpill === true;
    let rawCExternCallsOverflowDrops = 0;

    cleanupStaleContinuationPages(romDir);
    const pubSymPageWriter = spillSymbolsAndSeams
      ? new ContinuationPageWriter(romDir, 'symbols', false)
      : null;
    const secSymPageWriter = spillSymbolsAndSeams
      ? new ContinuationPageWriter(romDir, 'symbols', true)
      : null;
    const pubSeamPageWriter = spillSymbolsAndSeams
      ? new ContinuationPageWriter(romDir, 'seams', false)
      : null;
    const secSeamPageWriter = spillSymbolsAndSeams
      ? new ContinuationPageWriter(romDir, 'seams', true)
      : null;
    const pubUnresolvedPageWriter = !explicitUnresolvedCap
      ? new ContinuationPageWriter(romDir, 'unresolved', false)
      : null;
    let publicSpilledSymbolsCount = 0;
    let publicSpilledSeamsCount = 0;
    let unresolvedSpillTempDir: string | null = null;
    let unresolvedOverflowCollector: L0RunCollector<string> | null = null;
    const recordUnresolvedOverflow = (callee: string): void => {
      if (!unresolvedOverflowCollector) {
        unresolvedSpillTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-unres-spill-'));
        unresolvedOverflowCollector = new L0RunCollector<string>(
          DEFAULT_L0_MAX_RUN_ENTRIES,
          unresolvedSpillTempDir,
          'unres',
          compareCodeUnit,
        );
      }
      unresolvedOverflowCollector.push(callee);
    };
    const cleanupUnresolvedSpill = (): void => {
      unresolvedOverflowCollector = null;
      if (unresolvedSpillTempDir) {
        try {
          fs.rmSync(unresolvedSpillTempDir, { recursive: true, force: true });
        } catch {
          // non-fatal temp spill cleanup failure
        }
        unresolvedSpillTempDir = null;
      }
    };

    const CART_LINK_SPILL_MAX_BUFFERED = 1_024;
    const CART_LINK_SPILL_HEAP_BYTES = 28 * 1024 * 1024;
    const CART_LINK_SPILL_BATCH_LINES = 64;
    type CompactRomLinkTuple = readonly [string, string, string];
    const cartLinkBuffer: CompactRomLinkTuple[] = [];
    const cartLinkSpillPendingLines: string[] = [];
    let cartLinkSpillDir: string | null = null;
    let cartLinkSpillPort: ReturnType<typeof createFileJournalSpillPort> | null = null;

    const callLinksPubPath = path.join(romDir, CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME);
    const callLinksSecPath = path.join(romDir, CARTRIDGE_CALL_LINKS_SECRET_FILENAME);
    const callLinksPubWriter = makeStreamingJsonlWriter(callLinksPubPath);
    const callLinksSecWriter = makeStreamingJsonlWriter(callLinksSecPath);
    let callLinksSecCount = 0;
    let callLinksCommitted = false;

    const flushCartLinkSpillPending = (): void => {
      if (!cartLinkSpillPort || cartLinkSpillPendingLines.length === 0) return;
      cartLinkSpillPort.appendLines(cartLinkSpillPendingLines);
      cartLinkSpillPendingLines.length = 0;
    };
    const recordCartLink = (link: CoreLinkRecord): void => {
      if (link.relationshipType === 'calls' || link.relationshipType === 'tests') {
        const callTuple =
          link.configGuards && link.configGuards.length > 0
            ? [link.sourceNuid, link.targetNuid, link.relationshipType, link.configGuards]
            : [link.sourceNuid, link.targetNuid, link.relationshipType];
        const callLine = `${JSON.stringify(callTuple)}\n`;
        if (link.isSecret === true) {
          callLinksSecCount += 1;
          callLinksSecWriter.pushLine(callLine);
        } else {
          callLinksPubWriter.pushLine(callLine);
        }
      }
      const tuple: CompactRomLinkTuple = [link.sourceNuid, link.targetNuid, link.relationshipType];
      if (cartLinkSpillPort) {
        cartLinkSpillPendingLines.push(`${JSON.stringify(tuple)}\n`);
        if (cartLinkSpillPendingLines.length >= CART_LINK_SPILL_BATCH_LINES) {
          flushCartLinkSpillPending();
        }
        return;
      }
      cartLinkBuffer.push(tuple);
      if (
        cartLinkBuffer.length >= CART_LINK_SPILL_MAX_BUFFERED ||
        process.memoryUsage().heapUsed >= CART_LINK_SPILL_HEAP_BYTES
      ) {
        cartLinkSpillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vor-link-spill-'));
        cartLinkSpillPort = createFileJournalSpillPort(path.join(cartLinkSpillDir, 'cart-links.jsonl'), {
          writable: true,
        });
        for (let k = 0; k < cartLinkBuffer.length; k += 1) {
          cartLinkSpillPendingLines.push(`${JSON.stringify(cartLinkBuffer[k])}\n`);
          if (cartLinkSpillPendingLines.length >= CART_LINK_SPILL_BATCH_LINES) {
            flushCartLinkSpillPending();
          }
        }
        flushCartLinkSpillPending();
        cartLinkBuffer.length = 0;
      }
    };
    const streamCartLinks = (
      visitor: (link: Pick<CoreLinkRecord, 'sourceNuid' | 'targetNuid' | 'relationshipType'>) => void,
    ): void => {
      flushCartLinkSpillPending();
      if (cartLinkSpillPort) {
        cartLinkSpillPort.forEachLine((line) => {
          const tuple = JSON.parse(line) as CompactRomLinkTuple;
          visitor({
            sourceNuid: tuple[0],
            targetNuid: tuple[1],
            relationshipType: tuple[2],
          });
        });
        return;
      }
      for (let i = 0; i < cartLinkBuffer.length; i += 1) {
        const tuple = cartLinkBuffer[i];
        visitor({
          sourceNuid: tuple[0],
          targetNuid: tuple[1],
          relationshipType: tuple[2],
        });
      }
    };
    const cleanupCartLinkSpill = (): void => {
      cartLinkBuffer.length = 0;
      cartLinkSpillPendingLines.length = 0;
      if (cartLinkSpillDir) {
        try {
          fs.rmSync(cartLinkSpillDir, { recursive: true, force: true });
        } catch {
          // non-fatal temp spill cleanup failure
        }
        cartLinkSpillDir = null;
      }
      cartLinkSpillPort = null;
    };

    try {
    const vorRes = indexRepositoryWithVor({
      repoRoot,
      scope,
      serviceBox,
      ...(headerCacheDir ? { headerCacheDir } : {}),
      skipEngine: true,
      skipArena: true,
      skipFilesSummary: true,
      skipLinksArray: true,
      onLink: recordCartLink,
      ...(spillSymbolsAndSeams
        ? {
            onOverflowSymbol(rec) {
              const key = `${rec.relPath}\0${rec.symbol.name}\0${rec.symbol.startLine}`;
              if (rec.isSecret) {
                secSymPageWriter?.push(key, { relPath: rec.relPath, ...rec.symbol });
              } else {
                publicSpilledSymbolsCount += 1;
                pubSymPageWriter?.push(key, { relPath: rec.relPath, ...rec.symbol });
              }
            },
            onOverflowSeam(rec) {
              const key = `${rec.relPath}\0${rec.seam.kind}\0${rec.seam.key}\0${rec.seam.line}`;
              if (rec.isSecret) {
                secSeamPageWriter?.push(key, { relPath: rec.relPath, ...rec.seam });
              } else {
                publicSpilledSeamsCount += 1;
                pubSeamPageWriter?.push(key, { relPath: rec.relPath, ...rec.seam });
              }
            },
          }
        : {}),
      onFileContentHash(relPath, contentSha256) {
        contentHashByFile.set(normalizeRelPath(relPath), contentSha256);
      },
      onUnresolvedCall(rec) {
        const extTuple =
          rec.configGuards && rec.configGuards.length > 0
            ? [rec.sourceNuid, rec.targetSymbol, 'ext_call', rec.configGuards]
            : [rec.sourceNuid, rec.targetSymbol, 'ext_call'];
        const extLine = `${JSON.stringify(extTuple)}\n`;
        if (rec.isSecret) {
          callLinksSecCount += 1;
          callLinksSecWriter.pushLine(extLine);
        } else {
          callLinksPubWriter.pushLine(extLine);
        }
      },
      onOpsCall(rec) {
        const opsTuple =
          rec.configGuards && rec.configGuards.length > 0
            ? [rec.sourceNuid, rec.opsSlot, 'ops_call', rec.configGuards]
            : [rec.sourceNuid, rec.opsSlot, 'ops_call'];
        const opsLine = `${JSON.stringify(opsTuple)}\n`;
        if (rec.isSecret) {
          callLinksSecCount += 1;
          callLinksSecWriter.pushLine(opsLine);
        } else {
          callLinksPubWriter.pushLine(opsLine);
        }
      },
      onFileSummary(file) {
        const normRel = normalizeRelPath(file.relPath);
        if (file.imports && file.imports.length > 0) {
          const specs = new Set<string>();
          for (let ii = 0; ii < file.imports.length; ii += 1) {
            const sp = file.imports[ii]?.specifier;
            if (typeof sp === 'string' && sp.trim()) specs.add(sp.trim());
          }
          if (specs.size > 0) {
            importsByFile.set(normRel, Array.from(specs).sort(compareCodeUnit));
          }
        }
        if (file.symbolsTruncated) {
          truncatedSymbolsByPath.set(normRel, {
            kept: file.symbolsKept ?? file.symbols.length,
            seen: file.symbolsSeen ?? file.symbols.length,
          });
        }
        const ext = toAsciiLower(path.posix.extname(file.relPath));
        const isCSource = ext === '.c' || ext === '.cc' || ext === '.cpp' || ext === '.cxx';
        const isCHeader = ext === '.h' || ext === '.hh' || ext === '.hpp' || ext === '.hxx';
        const isJsTs =
          ext === '.ts' ||
          ext === '.tsx' ||
          ext === '.mts' ||
          ext === '.cts' ||
          ext === '.js' ||
          ext === '.jsx' ||
          ext === '.mjs' ||
          ext === '.cjs';
        const isPy = ext === '.py';

        if (isCSource || isCHeader) {
          for (const sym of file.symbols) {
            localDefinedCSymbols.add(sym.name);
            const isStat = sym.visibility === 'static' || sym.isStatic === true;
            if (isStat) {
              staticOnlyCandidates.add(sym.name);
            } else {
              nonStaticDefinedNames.add(sym.name);
              if (!file.isTestFile && sym.kind !== 'test' && sym.exported && boundaryExportSet.size < maxUnresolvedCalls * 4) {
                boundaryExportSet.add(`c_cpp:${sym.name}`);
              }
            }
            if (isCSource && !file.isTestFile && sym.kind !== 'test') {
              for (const callee of sym.calls) {
                if (!rawCExternCalls.has(callee)) {
                  if (rawCExternCalls.size < maxUnresolvedCalls) {
                    rawCExternCalls.add(callee);
                  } else if (!explicitUnresolvedCap) {
                    recordUnresolvedOverflow(callee);
                  } else {
                    rawCExternCallsOverflowDrops += 1;
                  }
                }
              }
            }
          }
          if (isCHeader && !file.isTestFile && file.headerPrototypes) {
            const declaredRoots = options.includeRoots && options.includeRoots.length > 0
              ? options.includeRoots.map((r) => normalizeRelPath(r).replace(/\/+$/, ''))
              : null;
            const inOwnRoot =
              !declaredRoots ||
              declaredRoots.some((r) => normRel === r || normRel.startsWith(`${r}/`));
            if (inOwnRoot) {
              for (const proto of file.headerPrototypes) {
                if (proto && boundaryExportSet.size < maxUnresolvedCalls * 4) {
                  boundaryExportSet.add(`c_cpp:${proto}`);
                }
              }
            }
          }
          if (isCSource && !file.isTestFile && file.externDecls) {
            for (const decl of file.externDecls) {
              if (decl && rawCExternDecls.size < maxUnresolvedCalls) {
                rawCExternDecls.add(decl);
              }
            }
          }
          return;
        }

        if (isJsTs && !file.isTestFile) {
          for (const sym of file.symbols) {
            if (sym.kind === 'test') continue;
            const isStat = sym.visibility === 'static' || sym.isStatic === true;
            if (isStat) {
              staticOnlyCandidates.add(sym.name);
              continue;
            }
            nonStaticDefinedNames.add(sym.name);
            if (sym.exported && sym.name !== 'default' && boundaryExportSet.size < maxUnresolvedCalls * 4) {
              boundaryExportSet.add(`js_ts:${sym.name}`);
            }
          }
          if (file.localExports) {
            for (const expName of file.localExports) {
              if (expName && expName !== 'default' && boundaryExportSet.size < maxUnresolvedCalls * 4) {
                boundaryExportSet.add(`js_ts:${expName}`);
              }
            }
          }
          for (const imp of file.imports) {
            if (!imp.importedNames) continue;
            for (const impName of imp.importedNames) {
              if (impName && impName !== 'default' && boundaryImportSet.size < maxUnresolvedCalls * 4) {
                boundaryImportSet.add(`js_ts:${impName}`);
              }
            }
          }
          return;
        }

        if (isPy && !file.isTestFile) {
          const withoutExt = normRel.slice(0, -ext.length);
          const modDotted = withoutExt.endsWith('/__init__')
            ? withoutExt.slice(0, -'/__init__'.length).replace(/\//g, '.')
            : withoutExt.replace(/\//g, '.');
          if (modDotted && boundaryExportSet.size < maxUnresolvedCalls * 4) {
            boundaryExportSet.add(`python:${modDotted}`);
            const lastDot = modDotted.lastIndexOf('.');
            if (lastDot >= 0 && lastDot + 1 < modDotted.length) {
              boundaryExportSet.add(`python:${modDotted.slice(lastDot + 1)}`);
            }
          }
          for (const sym of file.symbols) {
            if (sym.kind === 'test') continue;
            const isStat = sym.visibility === 'static' || sym.isStatic === true;
            if (isStat) {
              staticOnlyCandidates.add(sym.name);
              continue;
            }
            nonStaticDefinedNames.add(sym.name);
            if (sym.exported && boundaryExportSet.size < maxUnresolvedCalls * 4) {
              boundaryExportSet.add(`python:${sym.name}`);
            }
          }
          for (const imp of file.imports) {
            if (imp.specifier && !imp.specifier.startsWith('.') && boundaryImportSet.size < maxUnresolvedCalls * 4) {
              boundaryImportSet.add(`python:${imp.specifier}`);
            }
            if (imp.importedNames) {
              for (const impName of imp.importedNames) {
                if (impName && !impName.startsWith('_') && boundaryImportSet.size < maxUnresolvedCalls * 4) {
                  boundaryImportSet.add(`python:${impName}`);
                }
              }
            }
          }
        }
      },
      includeTests: options.includeTests !== false,
      ...(options.includeRoots && options.includeRoots.length > 0
        ? { includeRoots: options.includeRoots }
        : {}),
      ...(options.includeExcludedDirs && options.includeExcludedDirs.length > 0
        ? { includeExcludedDirs: options.includeExcludedDirs }
        : {}),
      ...(options.followIncludes ? { followIncludes: true } : {}),
      ...(options.includeSearchPaths && options.includeSearchPaths.length > 0
        ? { includeSearchPaths: options.includeSearchPaths }
        : {}),
      ...(options.sealedPaths && options.sealedPaths.length > 0
        ? { sealedPaths: options.sealedPaths }
        : {}),
      ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
      ...(options.onlyFiles ? { onlyFiles: options.onlyFiles } : {}),
    });

    const liveCards = vorRes.cards as CoreCardRecord[];
    const kconfigSet = new Set<string>();
    const syscallSet = new Set<string>();
    const uapiSet = new Set<string>();
    const opsSet = new Set<string>();
    {
      const seamReport = analyzeCrossServiceSeams(
        { cards: liveCards },
        { includeTests: false },
      );
      for (const b of seamReport.sharedKconfigSymbols) {
        kconfigSet.add(b.name);
      }
      for (const sc of seamReport.exposedSyscalls) {
        syscallSet.add(sc.value);
      }
      for (const u of seamReport.exposedUapiEndpoints) {
        uapiSet.add(u.value);
      }
      for (const op of seamReport.registeredOpsTables) {
        opsSet.add(op.value);
      }
    }

    for (const card of liveCards) {
      if (card.boundary?.state === 'sealed') continue;
      const rawSeams = card.fields?.seams;
      if (!Array.isArray(rawSeams)) continue;
      for (const s of rawSeams) {
        if (!s || typeof s !== 'object') continue;
        const rec = s as { kind?: string; key?: string };
        if (rec.kind === 'exports_symbol' && typeof rec.key === 'string' && rec.key.startsWith('ksym:')) {
          exportedKsymSet.add(rec.key.slice('ksym:'.length));
        } else if (rec.kind === 'consumes_symbol' && typeof rec.key === 'string' && rec.key.startsWith('ksym:')) {
          consumedKsymSet.add(rec.key.slice('ksym:'.length));
        }
      }
    }

    let postLoopDroppedCount = 0;
    let spilledUnresolvedCount = 0;
    for (const callee of Array.from(rawCExternCalls).sort(compareCodeUnit)) {
      if (!localDefinedCSymbols.has(callee) && !exportedKsymSet.has(callee) && !consumedKsymSet.has(callee)) {
        if (consumedKsymSet.size < maxUnresolvedCalls) {
          consumedKsymSet.add(callee);
        } else if (!explicitUnresolvedCap && pubUnresolvedPageWriter) {
          pubUnresolvedPageWriter.push(callee, { symbol: callee, kind: 'ext_call' });
          spilledUnresolvedCount += 1;
        } else {
          postLoopDroppedCount += 1;
        }
        if (boundaryImportSet.size < maxUnresolvedCalls * 4) {
          boundaryImportSet.add(`c_cpp:${callee}`);
        }
      }
    }
    if (!explicitUnresolvedCap && unresolvedOverflowCollector && pubUnresolvedPageWriter) {
      let prevCallee: string | null = null;
      unresolvedOverflowCollector.forEachSorted((callee) => {
        if (callee === prevCallee) return;
        prevCallee = callee;
        if (!localDefinedCSymbols.has(callee) && !exportedKsymSet.has(callee) && !consumedKsymSet.has(callee)) {
          pubUnresolvedPageWriter.push(callee, { symbol: callee, kind: 'ext_call' });
          spilledUnresolvedCount += 1;
          if (boundaryImportSet.size < maxUnresolvedCalls * 4) {
            boundaryImportSet.add(`c_cpp:${callee}`);
          }
        }
      });
    }
    cleanupUnresolvedSpill();
    for (const decl of Array.from(rawCExternDecls).sort(compareCodeUnit)) {
      if (!localDefinedCSymbols.has(decl) && boundaryImportSet.size < maxUnresolvedCalls * 4) {
        boundaryImportSet.add(`c_cpp:${decl}`);
      }
    }
    // W4-03: Never allow static-only symbols to leak into exportedKsyms or boundaryExports.
    for (const stName of staticOnlyCandidates) {
      if (nonStaticDefinedNames.has(stName)) continue;
      exportedKsymSet.delete(stName);
      boundaryExportSet.delete(`c_cpp:${stName}`);
      boundaryExportSet.delete(`js_ts:${stName}`);
      boundaryExportSet.delete(`python:${stName}`);
    }
    const unresolvedDroppedCount = explicitUnresolvedCap
      ? rawCExternCallsOverflowDrops + postLoopDroppedCount
      : 0;
    const consumedKsymsSeen = consumedKsymSet.size + unresolvedDroppedCount + spilledUnresolvedCount;
    const consumedKsymsTruncated = explicitUnresolvedCap && unresolvedDroppedCount > 0;
    rawCExternCalls.clear();
    rawCExternDecls.clear();
    staticOnlyCandidates.clear();
    nonStaticDefinedNames.clear();
    localDefinedCSymbols.clear();

    // W2-02: Split oversized single files deterministically at AST declaration boundaries
    // (fallback: newline-aligned byte cuts) before writing Urðarbrunnr ROM chunks.
    const splitFileMetaByPath = new Map<
      string,
      { readonly chunkCount: number; readonly chunkIds: readonly string[]; readonly descriptors: readonly GiantFileChunkDescriptor[] }
    >();
    {
      const modByFp = new Map<string, CoreCardRecord>();
      const tecsByFp = new Map<string, CoreCardRecord[]>();
      for (const card of liveCards) {
        const fp = normalizeRelPath(String(card.fields?.file_path ?? ''));
        if (!fp) continue;
        const sig = String(card.sig || card.type || '').trim().toUpperCase();
        if (sig === 'MOD' && !modByFp.has(fp)) modByFp.set(fp, card);
        else if (sig === 'TEC') {
          const list = tecsByFp.get(fp);
          if (list) list.push(card);
          else tecsByFp.set(fp, [card]);
        }
      }
      for (const [fp, modCard] of modByFp) {
        const absFile = path.join(repoRoot, fp);
        let fileSize = 0;
        try {
          fileSize = fs.statSync(absFile).size;
        } catch {
          continue;
        }
        if (fileSize <= effectiveBudget.maxVolumeBytes) continue;
        let src = '';
        try {
          src = fs.readFileSync(absFile, 'utf8');
        } catch {
          continue;
        }
        const shard = classifyCardRomShard(modCard);
        const tecs = tecsByFp.get(fp) ?? [];
        const lineStarts: number[] = [];
        for (const t of tecs) {
          const sl = Number(t.fields?.start_line);
          if (Number.isFinite(sl) && sl > 0) lineStarts.push(Math.trunc(sl));
        }
        const splitRes = splitOversizedSourceFile(fp, src, {
          shard,
          targetBytes: effectiveBudget.targetVolumeBytes,
          maxBytes: effectiveBudget.maxVolumeBytes,
          symbolLineStarts: lineStarts,
        });
        if (!splitRes.split) continue;
        splitFileMetaByPath.set(fp, {
          chunkCount: splitRes.chunks.length,
          chunkIds: splitRes.chunks.map((c) => c.chunkId),
          descriptors: splitRes.chunks,
        });
        const modFields = (modCard.fields ?? {}) as Record<string, unknown>;
        modFields.chunk_id = splitRes.chunks[0].chunkId;
        modFields.chunk_count = splitRes.chunks.length;
        modFields.chunk_boundary_sha256 = splitRes.chunks[0].boundarySha256;
        modFields.single_file_split = true;
        for (const t of tecs) {
          const sl = Math.trunc(Number(t.fields?.start_line) || 1);
          let chosen = splitRes.chunks[splitRes.chunks.length - 1];
          for (let ci = 0; ci < splitRes.chunks.length; ci += 1) {
            const desc = splitRes.chunks[ci];
            if (sl >= desc.startLine && sl <= desc.endLine) {
              chosen = desc;
              break;
            }
          }
          const tf = (t.fields ?? {}) as Record<string, unknown>;
          tf.chunk_id = chosen.chunkId;
          tf.chunk_boundary_sha256 = chosen.boundarySha256;
        }
      }
    }

    const romCompileReport = compileSealShardedRom(romDir, liveCards, [], {
      chunkMode: 'per_file',
      storageMode: 'per_file_chunks',
      forEachLink: streamCartLinks,
      omitReportArrays: true,
    });
    const { shardCounts, shardBytes } = romCompileReport;
    const chunkHashes = romCompileReport.chunkHashes ?? {};
    cleanupCartLinkSpill();

    // Write 4-level SHA-256 Merkle Lids (L3 per-file -> L2 per-folder -> L1 cartridge).
    const lidsRootDir = path.join(romDir, CARTRIDGE_MERKLE_LIDS_DIR);
    if (fs.existsSync(lidsRootDir)) {
      fs.rmSync(lidsRootDir, { recursive: true, force: true });
    }
    const staleDeltaPath = path.join(romDir, CARTRIDGE_CATALOG_DELTA_FILENAME);
    if (fs.existsSync(staleDeltaPath)) {
      try {
        fs.unlinkSync(staleDeltaPath);
      } catch {
        // ignore stale delta cleanup
      }
    }

    const cardsByFile = new Map<string, CoreCardRecord[]>();
    const shardByFile = new Map<string, RomShardName>();
    for (const card of liveCards) {
      const fp = normalizeRelPath(String(card.fields?.file_path ?? ''));
      if (!fp) continue;
      const sig = String(card.sig || card.type || '').trim().toUpperCase();
      if (sig === 'MOD') {
        shardByFile.set(fp, classifyCardRomShard(card));
      } else if (!shardByFile.has(fp)) {
        shardByFile.set(fp, classifyCardRomShard(card));
      }
      const list = cardsByFile.get(fp);
      if (list) list.push(card);
      else cardsByFile.set(fp, [card]);
    }

    const folderBuckets = new Map<
      string,
      Array<{ filePath: string; fileHash12: string; shard: RomShardName; lidSha256: string }>
    >();
    const sortedFilePaths = Array.from(cardsByFile.keys()).sort(compareCodeUnit);
    for (let fi = 0; fi < sortedFilePaths.length; fi += 1) {
      const fp = sortedFilePaths[fi];
      const fCards = cardsByFile.get(fp)!;
      cardsByFile.delete(fp);
      const shard = shardByFile.get(fp) ?? 'public';
      const contentSha256 = contentHashByFile.get(fp) ?? '';
      if (!contentSha256) continue; // skip config seam pseudo-cards from source L3 Lids
      const splitMeta = splitFileMetaByPath.get(fp);
      const cid = splitMeta ? splitMeta.chunkIds[0] : perFileChunkId(shard, fp);
      const chunkSha256 = splitMeta
        ? createHash('sha256')
            .update(splitMeta.chunkIds.map((id) => chunkHashes[id] ?? '').join('\0'), 'utf8')
            .digest('hex')
        : (chunkHashes[cid] ?? '');
      const fImports = importsByFile.get(fp) ?? [];
      const l3 = buildL3LidFromFileCards(
        effectiveIndexerVersion,
        fp,
        shard,
        contentSha256,
        cid,
        chunkSha256,
        fCards,
        fImports,
      );
      writeJsonCompactAtomic(path.join(romDir, l3LidRelPath(shard, fp)), l3);
      const folderPath = folderOfRelPath(fp);
      const fBucket = folderBuckets.get(folderPath) ?? [];
      fBucket.push({
        filePath: fp,
        fileHash12: hashRelPath12(fp),
        shard,
        lidSha256: l3.lidSha256,
      });
      folderBuckets.set(folderPath, fBucket);
    }
    cardsByFile.clear();
    shardByFile.clear();
    contentHashByFile.clear();
    importsByFile.clear();

    const folderSummaryLids: Array<{
      folderPath: string;
      lidSha256: string;
      publicLidSha256: string;
    }> = [];
    for (const folderPath of Array.from(folderBuckets.keys()).sort(compareCodeUnit)) {
      const l2 = buildL2FolderLid(folderPath, folderBuckets.get(folderPath)!);
      writeJsonCompactAtomic(path.join(romDir, l2LidRelPath(folderPath)), l2);
      folderSummaryLids.push({
        folderPath,
        lidSha256: l2.lidSha256,
        publicLidSha256: l2.publicLidSha256,
      });
    }
    folderBuckets.clear();

    const { kconfigFiles, buildFiles } = scanCartridgeConfigFiles(
      repoRoot,
      options.includeRoots ?? vorRes.includeRoots,
      options.sealedPaths,
    );
    const l1MerkleLid = buildL1CartridgeLid(
      effectiveIndexerVersion,
      subsystemId,
      scope,
      vorRes.includeRoots,
      folderSummaryLids,
      kconfigFiles,
      buildFiles,
    );
    writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_L1_LID_RELPATH), l1MerkleLid);

    const files: SubsystemCartridgeFileEntry[] = [];
    const symbolMap = new Map<string, SubsystemCartridgeSymbolEntry | SubsystemCartridgeSymbolEntry[]>();
    let truncatedSymbolFilesCount = 0;
    let nonSealedSymbolsKept = 0;
    let nonSealedDroppedSymbols = 0;
    let truncatedSeamFilesCount = 0;
    let nonSealedSeamsKept = 0;
    let nonSealedSeamsSeen = 0;
    for (const card of liveCards) {
      const sig = String(card.sig || card.type || '').trim().toUpperCase();
      const shard = classifyCardRomShard(card);
      const isSealedOrSecret =
        shard === 'secret' ||
        card.boundary?.state === 'sealed' ||
        card.boundary?.state === 'isolated';
      const filePath = normalizeRelPath(String(card.fields?.file_path ?? ''));
      if (sig === 'MOD' && filePath) {
        if (!isSealedOrSecret) {
          const trunc = truncatedSymbolsByPath.get(filePath);
          const rawSeams = card.fields?.seams;
          const seamKept = Array.isArray(rawSeams) ? rawSeams.length : 0;
          const seamSeen =
            typeof card.fields?.seamsSeen === 'number' ? card.fields.seamsSeen : seamKept;
          const seamTrunc = card.fields?.seamsTruncated === true || seamSeen > seamKept;
          nonSealedSeamsKept += seamKept;
          nonSealedSeamsSeen += seamSeen;
          if (seamTrunc) truncatedSeamFilesCount += 1;
          const splitMeta = splitFileMetaByPath.get(filePath);
          const fileFlags: CartridgeHonestyFlag[] = splitMeta ? ['SINGLE_FILE_SPLIT'] : [];
          if (trunc) {
            if (!spillSymbolsAndSeams) {
              truncatedSymbolFilesCount += 1;
            }
            nonSealedDroppedSymbols += Math.max(0, trunc.seen - trunc.kept);
            files.push({
              filePath,
              nuid: card.nuid,
              shard,
              ...(!spillSymbolsAndSeams
                ? {
                    symbolsTruncated: true,
                    symbolsKept: trunc.kept,
                    symbolsSeen: trunc.seen,
                  }
                : {}),
              ...(seamTrunc && !spillSymbolsAndSeams
                ? { seamsTruncated: true, seamsKept: seamKept, seamsSeen: seamSeen }
                : {}),
              ...(splitMeta ? { flags: fileFlags, chunkCount: splitMeta.chunkCount } : {}),
            });
          } else {
            files.push({
              filePath,
              nuid: card.nuid,
              shard,
              ...(seamTrunc && !spillSymbolsAndSeams
                ? { seamsTruncated: true, seamsKept: seamKept, seamsSeen: seamSeen }
                : {}),
              ...(splitMeta ? { flags: fileFlags, chunkCount: splitMeta.chunkCount } : {}),
            });
          }
        } else {
          const splitMeta = splitFileMetaByPath.get(filePath);
          files.push({
            filePath,
            nuid: card.nuid,
            shard,
            ...(splitMeta ? { flags: ['SINGLE_FILE_SPLIT' as const], chunkCount: splitMeta.chunkCount } : {}),
          });
        }
      } else if (sig === 'TEC') {
        if (!isSealedOrSecret) {
          nonSealedSymbolsKept += 1;
        }
        const symName = String(card.fields?.symbol_name ?? '').trim();
        if (!symName) continue;
        const isStatEntry = card.fields?.visibility === 'static' || card.fields?.is_static === true;
        const entry: SubsystemCartridgeSymbolEntry = {
          nuid: card.nuid,
          filePath,
          shard,
          ...(isStatEntry
            ? {
                isStatic: true as const,
                visibility: 'static' as const,
                qualifiedName: String(card.fields?.qualified_name ?? qualifyStaticSymbolName(filePath, symName)),
              }
            : { visibility: 'public' as const }),
          ...(card.fields?.exported === false ? { exported: false as const } : {}),
        };
        const existingSym = symbolMap.get(symName);
        if (!existingSym) {
          symbolMap.set(symName, entry);
        } else if (Array.isArray(existingSym)) {
          existingSym.push(entry);
        } else {
          symbolMap.set(symName, [existingSym, entry]);
        }
      }
    }
    truncatedSymbolsByPath.clear();

    files.sort((a, b) => {
      const fc = compareCodeUnit(a.filePath, b.filePath);
      if (fc !== 0) return fc;
      return compareCodeUnit(a.nuid, b.nuid);
    });

    const cardCount = liveCards.length;
    const linkCount = vorRes.linkCount;
    const catalogFileCount = files.length;
    const vorFileCount = vorRes.fileCount;
    const vorSymbolCount = vorRes.symbolCount;
    const vorIncludeRoots = [...vorRes.includeRoots];
    const vorTruncatedByCap = vorRes.truncatedByCap;
    const vorTruncatedSeamFilesCount = vorRes.truncatedSeamFilesCount ?? 0;
    liveCards.length = 0;
    (vorRes.cards as CoreCardRecord[]).length = 0;
    (vorRes.links as CoreLinkRecord[]).length = 0;

    const exportedKsyms = Array.from(exportedKsymSet).sort(compareCodeUnit);
    const consumedKsyms = Array.from(consumedKsymSet).sort(compareCodeUnit);
    const kconfigSymbols = Array.from(kconfigSet).sort(compareCodeUnit);
    const exportedKsymsCount = exportedKsyms.length;
    const kconfigCount = kconfigSymbols.length;
    const symbolsTruncated = !spillSymbolsAndSeams && truncatedSymbolFilesCount > 0;
    const symbolsKept = nonSealedSymbolsKept;
    const symbolsSeen = nonSealedSymbolsKept + nonSealedDroppedSymbols;
    const consumedKsymsKept = consumedKsyms.length;
    const seamsTruncated =
      !spillSymbolsAndSeams && (truncatedSeamFilesCount > 0 || vorTruncatedSeamFilesCount > 0);
    const seamsKept = nonSealedSeamsKept;
    const seamsSeen = nonSealedSeamsSeen;
    if (spillSymbolsAndSeams) {
      truncatedSeamFilesCount = 0;
    }

    const publicContinuationPages: CartridgeContinuationPageEntry[] = [];
    if (pubSymPageWriter) publicContinuationPages.push(...pubSymPageWriter.finish().pages);
    if (pubSeamPageWriter) publicContinuationPages.push(...pubSeamPageWriter.finish().pages);
    if (pubUnresolvedPageWriter) publicContinuationPages.push(...pubUnresolvedPageWriter.finish().pages);
    const secretContinuationPages: CartridgeContinuationPageEntry[] = [];
    if (secSymPageWriter) secretContinuationPages.push(...secSymPageWriter.finish().pages);
    if (secSeamPageWriter) secretContinuationPages.push(...secSeamPageWriter.finish().pages);
    if (secretContinuationPages.length > 0) {
      writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_SECRET_CONTINUATION_PAGES_FILENAME), {
        version: 1,
        pages: secretContinuationPages,
      });
    }
    const initialIndexStatus: 'INDEXED' | 'TRUNCATED' =
      symbolsTruncated || consumedKsymsTruncated || seamsTruncated || vorTruncatedByCap
        ? 'TRUNCATED'
        : 'INDEXED';
    const honestyFlags = collectCartridgeHonestyFlags({
      indexStatus: initialIndexStatus,
      truncatedByCap: vorTruncatedByCap,
      symbolsTruncated,
      consumedKsymsTruncated,
      seamsTruncated,
      files,
    });
    const honestyRollup = computeHonestyRollup(honestyFlags, initialIndexStatus);
    const indexStatus: 'INDEXED' | 'TRUNCATED' =
      honestyRollup.indexStatus === 'TRUNCATED' ? 'TRUNCATED' : 'INDEXED';
    const stackLidSha256 = computeStackLidSha256(subsystemId, [l1MerkleLid.lidSha256]);
    const publicStackLidSha256 = computeStackLidSha256(subsystemId, [l1MerkleLid.publicLidSha256]);

    // D2: Build lightweight Box container nodes excluding secret/sealed cards (Heimdall zero-leak).
    const singleBoxNodes: CartridgeBoxContainerNode[] = (() => {
      if (!options.serviceBox) return [];
      const visibleNuids: string[] = [];
      for (const f of files) {
        if (f.shard !== 'secret') visibleNuids.push(f.nuid);
      }
      for (const rawSym of symbolMap.values()) {
        if (Array.isArray(rawSym)) {
          for (const e of rawSym) {
            if (e.shard !== 'secret') visibleNuids.push(e.nuid);
          }
        } else if (rawSym.shard !== 'secret') {
          visibleNuids.push(rawSym.nuid);
        }
      }
      return buildBoxContainerNodes(serviceBox, ownContainerId, visibleNuids);
    })();
    if (singleBoxNodes.length > 0) {
      writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_BOXES_FILENAME), {
        version: 1,
        ownerContainerId: ownContainerId,
        boxes: singleBoxNodes,
      });
    }
    const singleChildCartridges = compileChildSubCartridges(
      options,
      romDir,
      subsystemId,
      ownContainerId,
      headerCacheDir,
    );

    const catalogPath = path.join(romDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
    {
      const catalogShell: SubsystemCartridgeCatalog = {
        version: 1,
        subsystemId,
        scope,
        includeRoots: vorIncludeRoots,
        fileCount: catalogFileCount,
        sourceFileCount: vorFileCount,
        symbolCount: vorSymbolCount,
        cardCount,
        linkCount,
        shardCounts,
        shardBytes,
        exportedKsyms,
        consumedKsyms,
        ...(boundaryExportSet.size > 0
          ? { boundaryExports: Array.from(boundaryExportSet).sort(compareCodeUnit) }
          : {}),
        ...(boundaryImportSet.size > 0
          ? { boundaryImports: Array.from(boundaryImportSet).sort(compareCodeUnit) }
          : {}),
        kconfigSymbols,
        syscalls: Array.from(syscallSet).sort(compareCodeUnit),
        uapiEndpoints: Array.from(uapiSet).sort(compareCodeUnit),
        opsTables: Array.from(opsSet).sort(compareCodeUnit),
        files,
        symbols: {},
        indexStatus,
        truncatedByCap: vorTruncatedByCap,
        ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
        symbolsTruncated,
        truncatedSymbolFilesCount,
        symbolsKept,
        symbolsSeen,
        consumedKsymsTruncated,
        consumedKsymsKept,
        consumedKsymsSeen,
        unresolvedDroppedCount,
        seamsTruncated,
        truncatedSeamFilesCount,
        seamsKept,
        seamsSeen,
        indexerVersion: effectiveIndexerVersion,
        merkleLidSha256: l1MerkleLid.publicLidSha256,
        shelfVersion: SHELF_VERSION,
        volumeCount: 1,
        volumeIndex: 0,
        stackLidSha256: publicStackLidSha256,
        flags: honestyFlags,
        ...(publicContinuationPages.length > 0 ? { continuationPages: publicContinuationPages } : {}),
        ...(publicSpilledSymbolsCount > 0 ? { spilledSymbolsCount: publicSpilledSymbolsCount } : {}),
        ...(publicSpilledSeamsCount > 0 ? { spilledSeamsCount: publicSpilledSeamsCount } : {}),
        ...(spilledUnresolvedCount > 0 ? { spilledUnresolvedCount } : {}),
        ...(options.serviceBox ? { serviceBox } : {}),
      };
      writeCatalogJsonStreaming(catalogPath, catalogShell, symbolMap);
    }
    const stackManifest: CartridgeStackManifest = {
      version: STACK_MANIFEST_VERSION,
      shelfVersion: SHELF_VERSION,
      subsystemId,
      scope,
      volumeCount: 1,
      stackLidSha256,
      publicStackLidSha256,
      indexStatus,
      truncated: honestyRollup.truncated,
      truncatedReason: honestyRollup.truncatedReason,
      flags: honestyFlags,
      volumes: [
        {
          volumeIndex: 0,
          relDir: '.',
          merkleLidSha256: l1MerkleLid.lidSha256,
          publicLidSha256: l1MerkleLid.publicLidSha256,
          fileCount: catalogFileCount,
          symbolCount: vorSymbolCount,
          cardCount,
          indexStatus,
          flags: honestyFlags,
        },
      ],
      containerKind,
      parentContainerId,
      ...(singleChildCartridges.length > 0 ? { childCartridges: singleChildCartridges } : {}),
    };
    writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_STACK_MANIFEST_FILENAME), stackManifest);
    callLinksPubWriter.commit();
    if (callLinksSecCount > 0) {
      callLinksSecWriter.commit();
    } else {
      callLinksSecWriter.abort();
      try {
        if (fs.existsSync(callLinksSecPath)) fs.unlinkSync(callLinksSecPath);
      } catch {
        // non-fatal stale secret file cleanup
      }
    }
    callLinksCommitted = true;
    files.length = 0;
    symbolMap.clear();
    exportedKsymSet.clear();
    consumedKsymSet.clear();
    boundaryExportSet.clear();
    boundaryImportSet.clear();
    kconfigSet.clear();
    syscallSet.clear();
    uapiSet.clear();
    opsSet.clear();

    return {
      ok: true,
      subsystemId,
      romDir,
      catalogPath,
      fileCount: catalogFileCount,
      sourceFileCount: vorFileCount,
      symbolCount: vorSymbolCount,
      cardCount,
      linkCount,
      shardCounts,
      shardBytes,
      exportedKsymsCount,
      kconfigCount,
      heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
      indexStatus,
      truncatedByCap: vorTruncatedByCap,
      ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
      symbolsTruncated,
      truncatedSymbolFilesCount,
      symbolsKept,
      symbolsSeen,
      consumedKsymsTruncated,
      consumedKsymsKept,
      consumedKsymsSeen,
      unresolvedDroppedCount,
      seamsTruncated: Boolean(seamsTruncated),
      truncatedSeamFilesCount,
      seamsKept,
      seamsSeen,
      indexerVersion: effectiveIndexerVersion,
      merkleLidSha256: l1MerkleLid.publicLidSha256,
      shelfVersion: SHELF_VERSION,
      volumeCount: 1,
      volumeIndex: 0,
      stackLidSha256: publicStackLidSha256,
      flags: honestyFlags,
      ...(publicContinuationPages.length > 0 ? { continuationPages: publicContinuationPages } : {}),
      ...(publicSpilledSymbolsCount > 0 ? { spilledSymbolsCount: publicSpilledSymbolsCount } : {}),
      ...(publicSpilledSeamsCount > 0 ? { spilledSeamsCount: publicSpilledSeamsCount } : {}),
      ...(spilledUnresolvedCount > 0 ? { spilledUnresolvedCount } : {}),
      ...(singleBoxNodes.length > 0 ? { boxNodes: singleBoxNodes } : {}),
      containerKind,
      parentContainerId,
      ...(singleChildCartridges.length > 0 ? { childCartridges: singleChildCartridges } : {}),
    };
    } finally {
      if (!callLinksCommitted) {
        callLinksPubWriter.abort();
        callLinksSecWriter.abort();
      }
      cleanupUnresolvedSpill();
      cleanupCartLinkSpill();
    }
  } catch (err) {
    if (!romDirExisted && fs.existsSync(romDir)) {
      try {
        fs.rmSync(romDir, { recursive: true, force: true });
      } catch {
        // non-fatal cleanup failure
      }
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to compile subsystem cartridge "${subsystemId}": ${detail}`);
  }
}

function readShardChunkDirectoryEntries(
  romDir: string,
  shard: RomShardName,
): ShardChunkDirectoryEntry[] {
  const shardPath = path.join(path.resolve(romDir), `${shard}.bin`);
  if (!fs.existsSync(shardPath)) return [];
  let fd = -1;
  try {
    fd = fs.openSync(shardPath, 'r');
    const stat = fs.fstatSync(fd);
    if (stat.size < ROM_HEADER_BYTES) return [];
    const hdr = Buffer.allocUnsafe(ROM_HEADER_BYTES);
    fs.readSync(fd, hdr, 0, ROM_HEADER_BYTES, 0);
    if (hdr.subarray(0, 8).toString('ascii') !== ROM_MAGIC) return [];
    const version = hdr.readUInt32LE(8);
    if (version !== ROM_VERSION_CHUNKED) return [];
    const indexOffset = hdr.readUInt32LE(20);
    const indexLen = stat.size - indexOffset;
    if (indexLen <= 0) return [];
    const idxBuf = Buffer.allocUnsafe(indexLen);
    fs.readSync(fd, idxBuf, 0, indexLen, indexOffset);
    const parsed = JSON.parse(idxBuf.toString('utf8'));
    return Array.isArray(parsed) ? (parsed as ShardChunkDirectoryEntry[]) : [];
  } catch {
    return [];
  } finally {
    if (fd >= 0) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
}

function loadAllL3LidsForCartridge(romDir: string): Map<string, CartridgeFileMerkleLid> {
  const out = new Map<string, CartridgeFileMerkleLid>();
  for (const shard of ['public', 'guild', 'secret'] as const) {
    const dir = path.join(path.resolve(romDir), CARTRIDGE_MERKLE_LIDS_DIR, 'L3', shard);
    if (!fs.existsSync(dir)) continue;
    let names: string[];
    try {
      names = fs.readdirSync(dir).sort(compareCodeUnit);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      try {
        const lid = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as CartridgeFileMerkleLid;
        if (lid && lid.version === 1 && typeof lid.filePath === 'string') {
          out.set(normalizeRelPath(lid.filePath), lid);
        }
      } catch {
        // ignore corrupt lid
      }
    }
  }
  return out;
}

function configEntryListEqual(
  a: readonly CartridgeMerkleConfigEntry[],
  b: readonly CartridgeMerkleConfigEntry[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].relPath !== b[i].relPath || a[i].sha256 !== b[i].sha256) return false;
  }
  return true;
}

function importSpecMatchesHeader(spec: string, headerRelPath: string): boolean {
  const normSpec = normalizeRelPath(spec).replace(/^<|>$/g, '').replace(/^"|"$/g, '');
  if (!normSpec) return false;
  const normHdr = normalizeRelPath(headerRelPath);
  if (normHdr === normSpec) return true;
  if (normHdr.endsWith(`/${normSpec}`)) return true;
  const specBase = normSpec.includes('/') ? normSpec.slice(normSpec.lastIndexOf('/') + 1) : normSpec;
  const hdrBase = normHdr.includes('/') ? normHdr.slice(normHdr.lastIndexOf('/') + 1) : normHdr;
  if (specBase === hdrBase) {
    const clean = normSpec.replace(/^(?:\.\.\/)+/, '');
    if (normHdr === clean || normHdr.endsWith(`/${clean}`)) return true;
  }
  return false;
}

function isHeaderRelPath(relPath: string): boolean {
  const lower = toAsciiLower(relPath);
  return lower.endsWith('.h') || lower.endsWith('.hh') || lower.endsWith('.hpp') || lower.endsWith('.hxx');
}

/**
 * Nótt-scheduled incremental Merkle re-roll across one or more subsystem cartridges.
 * Unchanged files keep their exact NUIDs, chunks, and L3 Lids; only dirty files,
 * affected folder L2 Lids, cartridge L1 Lid, touched shard directory pointers, and
 * the L0 kernel root Lid are rewritten. Escalation rules fall back to a clean full rebuild.
 */
export function runNottCartridgeIncrementalRebuild(
  options: NottIncrementalShelfRebuildOptions,
): NottIncrementalShelfRebuildReport {
  const repoRoot = path.resolve(options.repoRoot);
  const outRoot = path.resolve(options.outDir);
  const currentIndexerVersion = options.indexerVersion ?? VOR_INDEXER_VERSION;
  const headerFanoutThresholdMilli = options.headerFanoutThresholdMilli ?? 50;
  const maxIncrementalDirtyRatioMilli = options.maxIncrementalDirtyRatioMilli ?? 250;
  fs.mkdirSync(outRoot, { recursive: true });

  const results: NottIncrementalCartridgeResult[] = [];
  let anyChanged = false;
  const sortedSpecs = [...options.specs].sort((a, b) =>
    compareCodeUnit(a.subsystemId, b.subsystemId),
  );

  for (const spec of sortedSpecs) {
    const subsystemId = validateSubsystemId(spec.subsystemId);
    const scope = (spec.scope ?? subsystemId).trim() || subsystemId;
    const explicitServiceBox = spec.serviceBox?.trim() || undefined;
    const serviceBox = explicitServiceBox ?? subsystemId;
    const romDir = path.join(outRoot, subsystemId);

    const runFull = (
      reasons: readonly NottCartridgeEscalationReason[],
      dirtyFiles: readonly string[],
      removedFiles: readonly string[],
      dirtyFolders: readonly string[],
    ): NottIncrementalCartridgeResult => {
      anyChanged = true;
      const buildRes = compileSubsystemCartridge({
        repoRoot,
        subsystemId,
        outDir: outRoot,
        includeRoots: spec.includeRoots,
        includeExcludedDirs: spec.includeExcludedDirs,
        followIncludes: spec.followIncludes,
        includeSearchPaths: spec.includeSearchPaths,
        sealedPaths: spec.sealedPaths,
        maxFiles: spec.maxFiles,
        includeTests: spec.includeTests,
        scope,
        ...(explicitServiceBox ? { serviceBox: explicitServiceBox } : {}),
        headerCacheDir: spec.headerCacheDir,
        indexerVersion: currentIndexerVersion,
      });
      const l1 = loadCartridgeMerkleLid(romDir);
      const totalBytes = computeDirTotalBytes(romDir);
      return {
        subsystemId,
        mode: 'full_rebuild',
        escalationReasons: reasons,
        dirtyFiles,
        removedFiles,
        dirtyFolders,
        bytesWritten: totalBytes,
        totalCartridgeBytes: totalBytes,
        rewriteRatio: totalBytes > 0 ? 1 : 0,
        lidSha256: l1?.lidSha256 ?? buildRes.merkleLidSha256 ?? '',
        publicLidSha256: l1?.publicLidSha256 ?? buildRes.merkleLidSha256 ?? '',
      };
    };

    const existingL1 = loadCartridgeMerkleLid(romDir);
    if (!existingL1 || options.forceFull) {
      results.push(
        runFull(
          options.forceFull
            ? ['forced_full']
            : ['missing_merkle_lid'],
          [],
          [],
          [],
        ),
      );
      continue;
    }

    const prevManifestPath = path.join(romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const prevStackManifest = fs.existsSync(prevManifestPath) ? loadCartridgeStackManifest(romDir) : null;
    const prevGeneration = prevStackManifest?.generation ?? 0;
    const prevRedirects = prevStackManifest?.redirects ?? [];

    const existingL3 = loadAllL3LidsForCartridge(romDir);
    const { kconfigFiles, buildFiles } = scanCartridgeConfigFiles(
      repoRoot,
      spec.includeRoots,
      spec.sealedPaths,
    );
    const kconfigChanged = !configEntryListEqual(existingL1.kconfigFiles, kconfigFiles);
    const buildFileChanged = !configEntryListEqual(existingL1.buildFiles, buildFiles);

    const disc = discoverVorSourceFiles({
      repoRoot,
      includeRoots: spec.includeRoots,
      includeExcludedDirs: spec.includeExcludedDirs,
      followIncludes: spec.followIncludes,
      includeSearchPaths: spec.includeSearchPaths,
      maxFiles: spec.maxFiles,
      includeTests: spec.includeTests,
    });

    const currentHashes = new Map<string, string>();
    const changedSet = new Set<string>();
    const addedFiles: string[] = [];
    const modifiedFiles: string[] = [];
    const removedFiles: string[] = [];

    for (const relPath of disc.relFiles) {
      const abs = path.join(repoRoot, relPath);
      let src = '';
      try {
        src = fs.readFileSync(abs, 'utf8');
      } catch {
        continue;
      }
      const hash = sha256Text(src);
      currentHashes.set(relPath, hash);
      const prev = existingL3.get(relPath);
      if (!prev) {
        addedFiles.push(relPath);
        changedSet.add(relPath);
      } else if (prev.contentSha256 !== hash) {
        modifiedFiles.push(relPath);
        changedSet.add(relPath);
      }
    }
    for (const prevPath of existingL3.keys()) {
      if (!currentHashes.has(prevPath)) {
        removedFiles.push(prevPath);
        changedSet.add(prevPath);
      }
    }
    addedFiles.sort(compareCodeUnit);
    modifiedFiles.sort(compareCodeUnit);
    removedFiles.sort(compareCodeUnit);

    // Detect exact-content file renames (removed + added with identical contentSha256).
    const detectedRenames: Array<{
      fromPath: string;
      toPath: string;
      prevL3: CartridgeFileMerkleLid;
      contentSha256: string;
    }> = [];
    if (removedFiles.length > 0 && addedFiles.length > 0) {
      const removedByHash = new Map<string, CartridgeFileMerkleLid[]>();
      for (let i = 0; i < removedFiles.length; i += 1) {
        const rp = removedFiles[i];
        const prevL3 = existingL3.get(rp);
        if (!prevL3 || !prevL3.contentSha256) continue;
        const list = removedByHash.get(prevL3.contentSha256);
        if (list) list.push(prevL3);
        else removedByHash.set(prevL3.contentSha256, [prevL3]);
      }
      for (let i = 0; i < addedFiles.length; i += 1) {
        const ap = addedFiles[i];
        const hash = currentHashes.get(ap);
        if (!hash) continue;
        const candidates = removedByHash.get(hash);
        if (!candidates || candidates.length === 0) continue;
        const prevL3 = candidates.shift()!;
        if (candidates.length === 0) removedByHash.delete(hash);
        detectedRenames.push({
          fromPath: prevL3.filePath,
          toPath: ap,
          prevL3,
          contentSha256: hash,
        });
      }
    }

    const buildRenameInputs = (
      newL3ByPath: ReadonlyMap<string, CartridgeFileMerkleLid>,
    ): CartridgeRenameInput[] => {
      const out: CartridgeRenameInput[] = [];
      for (let i = 0; i < detectedRenames.length; i += 1) {
        const dr = detectedRenames[i];
        const nextL3 = newL3ByPath.get(dr.toPath);
        if (!nextL3) continue;
        if (dr.prevL3.fileNuid && nextL3.fileNuid && dr.prevL3.fileNuid !== nextL3.fileNuid) {
          out.push({
            fromNuid: dr.prevL3.fileNuid,
            toNuid: nextL3.fileNuid,
            fromPath: dr.fromPath,
            toPath: dr.toPath,
            contentSha256: dr.contentSha256,
          });
        }
        const nextSymByKindName = new Map<string, CartridgeMerkleSymbolSummary>();
        const nextSymByName = new Map<string, CartridgeMerkleSymbolSummary>();
        for (let s = 0; s < nextL3.symbols.length; s += 1) {
          const sym = nextL3.symbols[s];
          const kn = `${sym.kind}\0${sym.name}`;
          if (!nextSymByKindName.has(kn)) nextSymByKindName.set(kn, sym);
          if (!nextSymByName.has(sym.name)) nextSymByName.set(sym.name, sym);
        }
        for (let s = 0; s < dr.prevL3.symbols.length; s += 1) {
          const oldSym = dr.prevL3.symbols[s];
          const match =
            nextSymByKindName.get(`${oldSym.kind}\0${oldSym.name}`) ??
            nextSymByName.get(oldSym.name);
          if (match && oldSym.nuid && match.nuid && oldSym.nuid !== match.nuid) {
            out.push({
              fromNuid: oldSym.nuid,
              toNuid: match.nuid,
              fromPath: dr.fromPath,
              toPath: dr.toPath,
              contentSha256: dr.contentSha256,
            });
          }
        }
      }
      return out;
    };

    const persistRedirectsIfNeeded = (
      newL3ByPath: ReadonlyMap<string, CartridgeFileMerkleLid>,
    ): number => {
      if (detectedRenames.length === 0 && prevRedirects.length === 0 && prevGeneration === 0) {
        return 0;
      }
      if (!fs.existsSync(prevManifestPath)) return 0;
      const curManifest = loadCartridgeStackManifest(romDir);
      if (!curManifest) return 0;
      const nextGeneration = prevGeneration + (detectedRenames.length > 0 ? 1 : 0);
      const renameInputs = detectedRenames.length > 0 ? buildRenameInputs(newL3ByPath) : [];
      const nextRedirects =
        renameInputs.length > 0
          ? applyFlattenedRenameRedirects(prevRedirects, renameInputs, nextGeneration)
          : prevRedirects;
      const nextManifest: CartridgeStackManifest = {
        ...curManifest,
        generation: nextGeneration,
        redirects: nextRedirects,
      };
      return writeJsonCompactAtomic(prevManifestPath, nextManifest);
    };

    // W4-04: BFS transitive #include header importer traversal for escalation & dirty expansion.
    const importsByFileForBfs = new Map<string, readonly string[]>();
    for (const [fPath, lid] of existingL3) {
      if (lid.imports && lid.imports.length > 0) {
        importsByFileForBfs.set(fPath, lid.imports);
      }
    }
    const totalFileCount = disc.relFiles.length;
    const bfsRes = collectTransitiveHeaderImporters(
      changedSet,
      importsByFileForBfs,
      totalFileCount,
      headerFanoutThresholdMilli,
    );
    const headerImportersCountByPath = bfsRes.headerImportersCountByPath;
    const importersByHeader = bfsRes.importersByHeader;

    const plan = Nott.planNottCartridgeRebuild({
      subsystemId,
      totalFileCount,
      storedIndexerVersion: existingL1.indexerVersion,
      currentIndexerVersion,
      changedPaths: Array.from(changedSet),
      headerImportersCountByPath,
      kconfigChanged,
      buildFileChanged,
      headerFanoutThresholdMilli,
      maxIncrementalDirtyRatioMilli,
      forceFull: options.forceFull,
    });

    if (plan.mode === 'full_rebuild' || bfsRes.nestedHeaderDetected) {
      const reasons = bfsRes.nestedHeaderDetected && !plan.escalationReasons.includes('high_fanout_header')
        ? [...plan.escalationReasons, 'high_fanout_header' as const]
        : plan.escalationReasons;
      const fullRes = runFull(reasons, plan.dirtyFiles, removedFiles, plan.dirtyFolders);
      if (detectedRenames.length > 0 || prevRedirects.length > 0 || prevGeneration > 0) {
        const refreshedL3 = loadAllL3LidsForCartridge(romDir);
        persistRedirectsIfNeeded(refreshedL3);
      }
      results.push(fullRes);
      continue;
    }

    if (plan.mode === 'noop') {
      const totalBytes = computeDirTotalBytes(romDir);
      results.push({
        subsystemId,
        mode: 'noop',
        escalationReasons: [],
        dirtyFiles: [],
        removedFiles: [],
        dirtyFolders: [],
        bytesWritten: 0,
        totalCartridgeBytes: totalBytes,
        rewriteRatio: 0,
        lidSha256: existingL1.lidSha256,
        publicLidSha256: existingL1.publicLidSha256,
      });
      continue;
    }

    // Incremental Merkle update: expand dirty files only with direct importers of changed headers (if <= threshold).
    const dirtyExtractSet = new Set<string>([...addedFiles, ...modifiedFiles]);
    const dirtyFolderSet = new Set<string>(plan.dirtyFolders);
    for (const [hdrPath, impSet] of importersByHeader) {
      void hdrPath;
      for (const impPath of impSet) {
        if (currentHashes.has(impPath)) {
          dirtyExtractSet.add(impPath);
          dirtyFolderSet.add(folderOfRelPath(impPath));
        }
      }
    }
    if (totalFileCount > 0 && dirtyExtractSet.size * 1000 > totalFileCount * maxIncrementalDirtyRatioMilli) {
      const fullRes = runFull(
        ['dirty_ratio_exceeded'],
        Array.from(dirtyExtractSet).sort(compareCodeUnit),
        removedFiles,
        Array.from(dirtyFolderSet).sort(compareCodeUnit),
      );
      if (detectedRenames.length > 0 || prevRedirects.length > 0 || prevGeneration > 0) {
        const refreshedL3 = loadAllL3LidsForCartridge(romDir);
        persistRedirectsIfNeeded(refreshedL3);
      }
      results.push(fullRes);
      continue;
    }

    anyChanged = true;
    let bytesWritten = 0;

    // Load current v2 shard directory entries so unchanged chunks are never touched or re-read.
    const dirEntriesByShard: Record<RomShardName, Map<string, ShardChunkDirectoryEntry>> = {
      public: new Map(),
      guild: new Map(),
      secret: new Map(),
    };
    for (const shard of ['public', 'guild', 'secret'] as const) {
      for (const e of readShardChunkDirectoryEntries(romDir, shard)) {
        dirEntriesByShard[shard].set(e.chunkId, e);
      }
    }
    const touchedShards = new Set<RomShardName>();
    const deltaLines: string[] = [];

    // 1. Remove deleted files' chunks & L3 Lids.
    for (const remPath of removedFiles) {
      const prev = existingL3.get(remPath);
      if (!prev) continue;
      removeRomChunkFile(romDir, prev.shard, prev.chunkId);
      dirEntriesByShard[prev.shard].delete(prev.chunkId);
      touchedShards.add(prev.shard);
      const prevL3Path = path.join(romDir, l3LidRelPath(prev.shard, remPath));
      if (fs.existsSync(prevL3Path)) fs.unlinkSync(prevL3Path);
      existingL3.delete(remPath);
      dirtyFolderSet.add(folderOfRelPath(remPath));
      deltaLines.push(JSON.stringify({ op: 'remove_file', filePath: remPath } satisfies CatalogDeltaLine));
    }

    // 2. Re-extract ONLY dirty files via Vör (exact same card/NUID/boundary/seam logic as full build).
    const dirtyImportsByFile = new Map<string, string[]>();
    const vorDirty = indexRepositoryWithVor({
      repoRoot,
      scope,
      serviceBox,
      includeRoots: spec.includeRoots,
      includeExcludedDirs: spec.includeExcludedDirs,
      followIncludes: spec.followIncludes,
      includeSearchPaths: spec.includeSearchPaths,
      sealedPaths: spec.sealedPaths,
      maxFiles: spec.maxFiles,
      includeTests: spec.includeTests,
      headerCacheDir: spec.headerCacheDir === '' ? undefined : spec.headerCacheDir,
      skipEngine: true,
      skipArena: true,
      skipFilesSummary: true,
      skipLinksArray: true,
      skipConfigScan: true,
      onlyFiles: dirtyExtractSet,
      onFileSummary(file) {
        const normRel = normalizeRelPath(file.relPath);
        if (file.imports && file.imports.length > 0) {
          const specsSet = new Set<string>();
          for (let ii = 0; ii < file.imports.length; ii += 1) {
            const sp = file.imports[ii]?.specifier;
            if (typeof sp === 'string' && sp.trim()) specsSet.add(sp.trim());
          }
          if (specsSet.size > 0) {
            dirtyImportsByFile.set(normRel, Array.from(specsSet).sort(compareCodeUnit));
          }
        }
      },
    });

    const dirtyCardsByFile = new Map<string, CoreCardRecord[]>();
    const dirtyShardByFile = new Map<string, RomShardName>();
    for (const card of vorDirty.cards as CoreCardRecord[]) {
      const fp = normalizeRelPath(String(card.fields?.file_path ?? ''));
      if (!fp) continue;
      const sig = String(card.sig || card.type || '').trim().toUpperCase();
      if (sig === 'MOD' || !dirtyShardByFile.has(fp)) {
        dirtyShardByFile.set(fp, classifyCardRomShard(card));
      }
      const list = dirtyCardsByFile.get(fp);
      if (list) list.push(card);
      else dirtyCardsByFile.set(fp, [card]);
    }

    for (const fp of Array.from(dirtyExtractSet).sort(compareCodeUnit)) {
      const fCards = dirtyCardsByFile.get(fp) ?? [];
      const newShard = dirtyShardByFile.get(fp) ?? 'public';
      const prev = existingL3.get(fp);
      if (prev && prev.shard !== newShard) {
        removeRomChunkFile(romDir, prev.shard, prev.chunkId);
        dirEntriesByShard[prev.shard].delete(prev.chunkId);
        touchedShards.add(prev.shard);
        const oldL3Path = path.join(romDir, l3LidRelPath(prev.shard, fp));
        if (fs.existsSync(oldL3Path)) fs.unlinkSync(oldL3Path);
      }
      const cid = perFileChunkId(newShard, fp);
      const writtenChunk = writeRomChunkFile(romDir, newShard, cid, fCards);
      bytesWritten += writtenChunk.byteLen;
      dirEntriesByShard[newShard].set(cid, writtenChunk);
      touchedShards.add(newShard);

      const contentSha256 = currentHashes.get(fp) ?? '';
      const l3 = buildL3LidFromFileCards(
        currentIndexerVersion,
        fp,
        newShard,
        contentSha256,
        cid,
        writtenChunk.chunkSha256,
        fCards,
        dirtyImportsByFile.get(fp) ?? [],
      );
      bytesWritten += writeJsonCompactAtomic(path.join(romDir, l3LidRelPath(newShard, fp)), l3);
      existingL3.set(fp, l3);
      dirtyFolderSet.add(folderOfRelPath(fp));

      let modNuid = '';
      const symDelta: Array<{ symbolName: string; entry: SubsystemCartridgeSymbolEntry }> = [];
      for (const card of fCards) {
        const sig = String(card.sig || card.type || '').trim().toUpperCase();
        if (sig === 'MOD') {
          modNuid = card.nuid;
        } else if (sig === 'TEC') {
          const symName = String(card.fields?.symbol_name ?? '').trim();
          if (!symName) continue;
          symDelta.push({
            symbolName: symName,
            entry: {
              nuid: card.nuid,
              filePath: fp,
              shard: classifyCardRomShard(card),
              ...(card.fields?.is_static === true ? { isStatic: true as const } : {}),
              ...(card.fields?.exported === false ? { exported: false as const } : {}),
            },
          });
        }
      }
      deltaLines.push(
        JSON.stringify({
          op: 'upsert_file',
          filePath: fp,
          fileEntry: { filePath: fp, nuid: modNuid, shard: newShard },
          symbols: symDelta,
        } satisfies CatalogDeltaLine),
      );
    }

    // 3. Recompute ONLY dirty folders' L2 Lids (unlink empty folders).
    const folderSummaryMap = new Map<
      string,
      { folderPath: string; lidSha256: string; publicLidSha256: string }
    >();
    for (const f of existingL1.folders) {
      folderSummaryMap.set(f.folderPath, f);
    }
    const dirtyFolders = Array.from(dirtyFolderSet).sort(compareCodeUnit);
    for (const folderPath of dirtyFolders) {
      const folderEntries: Array<{
        filePath: string;
        fileHash12: string;
        shard: RomShardName;
        lidSha256: string;
      }> = [];
      for (const [fPath, l3] of existingL3) {
        if (folderOfRelPath(fPath) !== folderPath) continue;
        folderEntries.push({
          filePath: fPath,
          fileHash12: hashRelPath12(fPath),
          shard: l3.shard,
          lidSha256: l3.lidSha256,
        });
      }
      const l2Abs = path.join(romDir, l2LidRelPath(folderPath));
      if (folderEntries.length === 0) {
        if (fs.existsSync(l2Abs)) fs.unlinkSync(l2Abs);
        folderSummaryMap.delete(folderPath);
      } else {
        const l2 = buildL2FolderLid(folderPath, folderEntries);
        bytesWritten += writeJsonCompactAtomic(l2Abs, l2);
        folderSummaryMap.set(folderPath, {
          folderPath,
          lidSha256: l2.lidSha256,
          publicLidSha256: l2.publicLidSha256,
        });
      }
    }

    // 4. Rewrite L1 cartridge Lid.
    const nextL1 = buildL1CartridgeLid(
      currentIndexerVersion,
      subsystemId,
      scope,
      existingL1.includeRoots,
      Array.from(folderSummaryMap.values()),
      kconfigFiles,
      buildFiles,
    );
    bytesWritten += writeJsonCompactAtomic(path.join(romDir, CARTRIDGE_L1_LID_RELPATH), nextL1);

    if (fs.existsSync(prevManifestPath)) {
      const prevManifest = loadCartridgeStackManifest(romDir);
      if (prevManifest && prevManifest.volumeCount === 1 && prevManifest.volumes.length === 1) {
        const nextPublicStackLid = computeStackLidSha256(subsystemId, [nextL1.publicLidSha256]);
        const nextCreatorStackLid = computeStackLidSha256(subsystemId, [nextL1.lidSha256]);
        const hasRedirectState = detectedRenames.length > 0 || prevRedirects.length > 0 || prevGeneration > 0;
        const nextGeneration = hasRedirectState
          ? prevGeneration + (detectedRenames.length > 0 ? 1 : 0)
          : undefined;
        const renameInputs = detectedRenames.length > 0 ? buildRenameInputs(existingL3) : [];
        const nextRedirects = hasRedirectState
          ? (renameInputs.length > 0
              ? applyFlattenedRenameRedirects(prevRedirects, renameInputs, nextGeneration!)
              : prevRedirects)
          : undefined;
        const updatedManifest: CartridgeStackManifest = {
          ...prevManifest,
          stackLidSha256: nextCreatorStackLid,
          publicStackLidSha256: nextPublicStackLid,
          volumes: [
            {
              ...prevManifest.volumes[0],
              merkleLidSha256: nextL1.lidSha256,
              publicLidSha256: nextL1.publicLidSha256,
            },
          ],
          ...(nextGeneration !== undefined ? { generation: nextGeneration } : {}),
          ...(nextRedirects !== undefined ? { redirects: nextRedirects } : {}),
        };
        bytesWritten += writeJsonCompactAtomic(prevManifestPath, updatedManifest);
      }
    }

    // 5. Rewrite touched shards' compact v2 chunk directory pointer files.
    for (const shard of touchedShards) {
      const dirWritten = writeShardChunkDirectory(
        romDir,
        shard,
        Array.from(dirEntriesByShard[shard].values()),
      );
      bytesWritten += dirWritten.totalBytes;
    }

    // 6. Append tiny delta lines for catalog folding without rewriting cartridge-catalog.json.
    if (deltaLines.length > 0) {
      deltaLines.push(
        JSON.stringify({
          op: 'upsert_file',
          filePath: '',
          merkleLidSha256: nextL1.publicLidSha256,
        } satisfies CatalogDeltaLine),
      );
      const deltaPath = path.join(romDir, CARTRIDGE_CATALOG_DELTA_FILENAME);
      const payload = `${deltaLines.join('\n')}\n`;
      fs.appendFileSync(deltaPath, payload, 'utf8');
      bytesWritten += Buffer.byteLength(payload, 'utf8');
    }

    const totalCartridgeBytes = computeDirTotalBytes(romDir);
    results.push({
      subsystemId,
      mode: 'incremental_merkle',
      escalationReasons: [],
      dirtyFiles: Array.from(dirtyExtractSet).sort(compareCodeUnit),
      removedFiles,
      dirtyFolders,
      bytesWritten,
      totalCartridgeBytes,
      rewriteRatio: totalCartridgeBytes > 0 ? bytesWritten / totalCartridgeBytes : 0,
      lidSha256: nextL1.lidSha256,
      publicLidSha256: nextL1.publicLidSha256,
    });
  }

  const rootLidPath = path.join(outRoot, KERNEL_ROOT_LID_FILENAME);
  let rootLid = loadKernelRootLid(outRoot);
  if (anyChanged || !rootLid) {
    const written = writeKernelRootLid(outRoot);
    rootLid = written.rootLid;
  }

  return {
    ok: true,
    rootSha256: rootLid.rootSha256,
    publicRootSha256: rootLid.publicRootSha256,
    rootLidPath,
    cartridges: results,
  };
}

export interface ShelfL0CartridgeMeta {
  readonly subsystemId: string;
  readonly scope: string;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly symbolsTruncated: boolean;
  readonly consumedKsymsTruncated: boolean;
  readonly truncatedSymbolFilesCount: number;
  readonly catalogSize: number;
  readonly merkleLidSha256?: string;
  readonly volumeCount: number;
  readonly stackLidSha256?: string;
  readonly flags?: readonly CartridgeHonestyFlag[];
}

export type ShelfL0FenceEntry = readonly [firstKey: string, offset: number, byteLen: number];

export interface ShelfL0Meta {
  readonly version: number;
  readonly shelfVersion: number;
  readonly blockTargetBytes: number;
  readonly blockMaxKeys: number;
  readonly maxObservedBlockBytes: number;
  readonly sparseFenceBytes: number;
  readonly fingerprint: string;
  readonly cartridges: readonly ShelfL0CartridgeMeta[];
  readonly symbolKeyCount: number;
  readonly symbolEntryCount: number;
  readonly fileKeyCount: number;
  readonly fileEntryCount: number;
  readonly nuidEntryCount: number;
  readonly symbolFences: readonly ShelfL0FenceEntry[];
  readonly fileFences: readonly ShelfL0FenceEntry[];
  readonly nuidFences: readonly ShelfL0FenceEntry[];
  readonly redirects?: readonly ShelfL0RedirectEntry[];
}

export function computeSparseFenceTableBytes(
  fences: readonly ShelfL0FenceEntry[],
): number {
  let total = 0;
  for (let i = 0; i < fences.length; i += 1) {
    // Flat typed-array budget: UTF-8 key bytes + 8B offset + 2B keyLen + 2B flags/pad
    total += Buffer.byteLength(fences[i][0], 'utf8') + 12;
  }
  return total;
}

export interface BuildShelfL0IndexOptions {
  readonly outPath?: string;
  readonly blockTargetBytes?: number;
  readonly blockMaxKeys?: number;
  readonly maxRunEntries?: number;
}

export interface ShelfL0BuildReport {
  readonly ok: true;
  readonly indexPath: string;
  readonly cartridgeCount: number;
  readonly symbolKeyCount: number;
  readonly symbolEntryCount: number;
  readonly fileKeyCount: number;
  readonly fileEntryCount: number;
  readonly duplicateFileEntries?: number;
  readonly totalCatalogFileCount?: number;
  readonly nuidEntryCount: number;
  readonly blockMaxKeys: number;
  readonly maxObservedBlockBytes: number;
  readonly sparseFenceBytes: number;
  readonly metaBytes: number;
  readonly fileBytes: number;
  readonly spilledRunCount: number;
  readonly fingerprint: string;
}

export interface ShelfL0RouteEntry {
  readonly subsystemId: string;
  readonly nuid: string;
  readonly filePath: string;
  readonly shard: RomShardName;
  readonly slotHint: number;
}

export interface ShelfL0RouteResult {
  readonly usedL0Index: boolean;
  readonly entries: readonly ShelfL0RouteEntry[];
  readonly indexStatus: ShelfL0IndexStatus;
  readonly truncatedCartridges: readonly string[];
  readonly canAssertAbsent: boolean;
  readonly answerLabel: ShelfL0AnswerLabel;
  readonly redirectedFrom?: string;
}

export interface ShelfL0PrefixLookupOptions extends SubsystemCartridgeLookupOptions {
  readonly maxPrefixHits?: number;
  readonly maxBlocksScanned?: number;
}

export interface ShelfL0PrefixRouteResult extends ShelfL0RouteResult {
  readonly matchedKeys: readonly string[];
  readonly blocksScanned: number;
  readonly truncated: boolean;
  readonly truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null;
  readonly maxPrefixHits: number;
  readonly maxBlocksScanned: number;
}

export interface SubsystemCartridgePrefixLookupResult extends SubsystemCartridgeLookupResult {
  readonly matchedKeys: readonly string[];
  readonly blocksScanned: number;
  readonly truncated: boolean;
  readonly truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null;
  readonly maxPrefixHits: number;
  readonly maxBlocksScanned: number;
}

export interface ShelfSlotHintDiagnostics {
  readonly slotHintLookups: number;
  readonly slotHintMissCount: number;
  readonly slotHintMissRatio: number;
  readonly compactionThreshold: number;
  readonly compactionSuggested: boolean;
  readonly diagnosticCode: 'SLOT_HINT_MISS' | null;
}

export interface ShelfRoutingHeaderResolveResult {
  readonly hit: SubsystemCartridgeLookupHit | null;
  readonly slotHintHit: boolean;
  readonly slotHintMiss: boolean;
  readonly redirected: boolean;
  readonly redirectedFrom?: string;
  readonly resolvedSlotHint: number;
  readonly diagnostics: ShelfSlotHintDiagnostics;
}

export interface ShelfCompactionReport {
  readonly ok: true;
  readonly l0Report: ShelfL0BuildReport;
  readonly tombstonesRetained: number;
  readonly tombstonesPruned: number;
  readonly slotHintMissesBefore: number;
  readonly slotHintMissesAfter: 0;
  readonly diagnostics: ShelfSlotHintDiagnostics;
}

export interface SubsystemCartridgeLookupOptions {
  readonly role?: ObserverRole;
  readonly subsystemIds?: readonly string[];
  readonly autoMount?: boolean;
  readonly releaseAfterRead?: boolean;
  readonly useL0Index?: boolean;
  readonly maxHits?: number;
}

export interface SubsystemCartridgeLookupResult {
  readonly hits: readonly SubsystemCartridgeLookupHit[];
  readonly usedL0Index: boolean;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly answerLabel: ShelfL0AnswerLabel;
  readonly canAssertAbsent: boolean;
  readonly truncatedCartridges: readonly string[];
  readonly openedCartridges: readonly string[];
  readonly catalogsLoaded: number;
}

export const DEFAULT_SHELF_MAX_OPEN_READERS = 2;

export interface SubsystemCartridgeShelfOptions {
  readonly l0IndexPath?: string;
  readonly autoBuildL0Index?: boolean;
  readonly strictL0Index?: boolean;
  readonly readOnlyL0Index?: boolean;
  readonly maxOpenReaders?: number;
}

export interface ShelfResolveRefOptions extends SubsystemCartridgeLookupOptions {
  readonly maxCandidates?: number;
}

export interface ShelfResolveRefResult {
  readonly hits: readonly SubsystemCartridgeLookupHit[];
  readonly usedL0Index: boolean;
  readonly indexStatus: ShelfL0IndexStatus;
  readonly answerLabel: ShelfL0AnswerLabel;
  readonly canAssertAbsent: boolean;
  readonly truncatedCartridges: readonly string[];
  readonly openedCartridges: readonly string[];
  readonly totalRoutedEntries: number;
  readonly hasMoreCandidates: boolean;
  readonly matchedBy: 'nuid' | 'file_path' | 'sub_anchor' | 'symbol_exact' | 'none';
}

export interface SubsystemCartridgeShelfStats {
  readonly catalogLoads: number;
  readonly romOpens: number;
  readonly l0BlockReads: number;
  readonly l0MetaBytes: number;
  readonly l0IndexActive: boolean;
  readonly openReaderCount: number;
  readonly maxOpenReaders: number;
  readonly slotHintLookups: number;
  readonly slotHintMisses: number;
  readonly slotHintMissRatio: number;
  readonly compactionSuggested: boolean;
}

type L0SymOrFileTuple = readonly [
  key: string,
  subIdx: number,
  shardCode: number,
  nuid: string,
  filePath: string,
  slotHint: number,
];
type L0NuidTuple = readonly [
  nuid: string,
  subIdx: number,
  shardCode: number,
  filePath: string,
  slotHint: number,
];

function compareSymOrFileTuple(a: L0SymOrFileTuple, b: L0SymOrFileTuple): number {
  return (
    compareCodeUnit(a[0], b[0]) ||
    a[1] - b[1] ||
    compareCodeUnit(a[4], b[4]) ||
    compareCodeUnit(a[3], b[3]) ||
    a[2] - b[2] ||
    a[5] - b[5]
  );
}

function compareNuidTuple(a: L0NuidTuple, b: L0NuidTuple): number {
  return (
    compareCodeUnit(a[0], b[0]) ||
    a[1] - b[1] ||
    compareCodeUnit(a[3], b[3]) ||
    a[2] - b[2] ||
    a[4] - b[4]
  );
}

function resolveVolumeSlotHint(
  stackManifest: CartridgeStackManifest | null,
  filePath: string,
): number {
  if (!stackManifest || stackManifest.volumeCount <= 1 || stackManifest.volumes.length <= 1) {
    return 0;
  }
  const norm = normalizeRelPath(filePath);
  let lo = 0;
  let hi = stackManifest.volumes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = stackManifest.volumes[mid];
    if (v.firstFilePath && compareCodeUnit(norm, v.firstFilePath) < 0) {
      hi = mid - 1;
    } else if (v.lastFilePath && compareCodeUnit(norm, v.lastFilePath) > 0) {
      lo = mid + 1;
    } else {
      return v.volumeIndex;
    }
  }
  return 0;
}

class L0RunLineReader<T> {
  private readonly fd: number;
  private readonly chunk = Buffer.allocUnsafe(L0_RUN_READ_CHUNK_BYTES);
  private leftover: Buffer = Buffer.alloc(0);
  private pos = 0;
  private eof = false;
  private closed = false;

  public constructor(runPath: string) {
    this.fd = fs.openSync(runPath, 'r');
  }

  public next(): T | null {
    while (!this.closed) {
      const nl = this.leftover.indexOf(10);
      if (nl !== -1) {
        const line = this.leftover.toString('utf8', 0, nl);
        this.leftover = this.leftover.subarray(nl + 1);
        if (line.length > 0) {
          return JSON.parse(line) as T;
        }
        continue;
      }
      if (this.eof) {
        if (this.leftover.length > 0) {
          const tail = this.leftover.toString('utf8');
          this.leftover = Buffer.alloc(0);
          return tail.length > 0 ? (JSON.parse(tail) as T) : null;
        }
        return null;
      }
      const bytesRead = fs.readSync(this.fd, this.chunk, 0, this.chunk.length, this.pos);
      if (bytesRead <= 0) {
        this.eof = true;
        continue;
      }
      this.pos += bytesRead;
      const piece = Buffer.from(this.chunk.subarray(0, bytesRead));
      this.leftover = this.leftover.length === 0 ? piece : Buffer.concat([this.leftover, piece]);
    }
    return null;
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      fs.closeSync(this.fd);
    } catch {
      // ignore close error
    }
  }
}

class L0RunCollector<T> {
  private readonly maxRunEntries: number;
  private readonly tempDir: string;
  private readonly prefix: string;
  private readonly compare: (a: T, b: T) => number;
  private buffer: T[] = [];
  private readonly runPaths: string[] = [];

  public constructor(
    maxRunEntries: number,
    tempDir: string,
    prefix: string,
    compare: (a: T, b: T) => number,
  ) {
    this.maxRunEntries = maxRunEntries;
    this.tempDir = tempDir;
    this.prefix = prefix;
    this.compare = compare;
  }

  public push(tuple: T): void {
    this.buffer.push(tuple);
    if (this.buffer.length >= this.maxRunEntries) {
      this.flushRun();
    }
  }

  public get spilledRunCount(): number {
    return this.runPaths.length;
  }

  private flushRun(): void {
    if (this.buffer.length === 0) return;
    this.buffer.sort(this.compare);
    const runPath = path.join(this.tempDir, `${this.prefix}-run-${this.runPaths.length}.jsonl`);
    const fd = fs.openSync(runPath, 'w');
    try {
      let chunk = '';
      for (let i = 0; i < this.buffer.length; i += 1) {
        chunk += `${JSON.stringify(this.buffer[i])}\n`;
        if (chunk.length >= 65_536) {
          fs.writeSync(fd, chunk);
          chunk = '';
        }
      }
      if (chunk.length > 0) {
        fs.writeSync(fd, chunk);
      }
    } finally {
      fs.closeSync(fd);
    }
    this.runPaths.push(runPath);
    this.buffer = [];
  }

  public forEachSorted(visitor: (tuple: T) => void): void {
    if (this.runPaths.length === 0) {
      this.buffer.sort(this.compare);
      for (let i = 0; i < this.buffer.length; i += 1) {
        visitor(this.buffer[i]);
      }
      this.buffer = [];
      return;
    }

    this.flushRun();
    const readers = this.runPaths.map((rp) => new L0RunLineReader<T>(rp));
    try {
      const heap: Array<{ item: T; readerIdx: number }> = [];
      const cmp = this.compare;
      const pushHeap = (node: { item: T; readerIdx: number }) => {
        heap.push(node);
        let idx = heap.length - 1;
        while (idx > 0) {
          const parent = (idx - 1) >> 1;
          if (cmp(heap[idx].item, heap[parent].item) >= 0) break;
          const tmp = heap[idx];
          heap[idx] = heap[parent];
          heap[parent] = tmp;
          idx = parent;
        }
      };
      const popHeap = (): { item: T; readerIdx: number } => {
        const top = heap[0];
        const last = heap.pop()!;
        if (heap.length > 0) {
          heap[0] = last;
          let idx = 0;
          const len = heap.length;
          while (true) {
            const left = (idx << 1) + 1;
            const right = left + 1;
            let smallest = idx;
            if (left < len && cmp(heap[left].item, heap[smallest].item) < 0) smallest = left;
            if (right < len && cmp(heap[right].item, heap[smallest].item) < 0) smallest = right;
            if (smallest === idx) break;
            const tmp = heap[idx];
            heap[idx] = heap[smallest];
            heap[smallest] = tmp;
            idx = smallest;
          }
        }
        return top;
      };

      for (let r = 0; r < readers.length; r += 1) {
        const first = readers[r].next();
        if (first !== null) {
          pushHeap({ item: first, readerIdx: r });
        }
      }
      while (heap.length > 0) {
        const minNode = popHeap();
        visitor(minNode.item);
        const nxt = readers[minNode.readerIdx].next();
        if (nxt !== null) {
          pushHeap({ item: nxt, readerIdx: minNode.readerIdx });
        }
      }
    } finally {
      for (const rd of readers) rd.close();
    }
  }
}

interface DiscoveredCartridgeDir {
  readonly subsystemId: string;
  readonly romDir: string;
  readonly catalogPath: string;
  readonly catalogSize: number;
  readonly catalogMtimeMs: number;
}

function discoverCartridgeDirs(cartridgesDir: string): DiscoveredCartridgeDir[] {
  if (!fs.existsSync(cartridgesDir)) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(cartridgesDir, { withFileTypes: true });
  } catch {
    return [];
  }
  entries.sort((a, b) => compareCodeUnit(a.name, b.name));
  const out: DiscoveredCartridgeDir[] = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const romDir = path.join(cartridgesDir, ent.name);
    if (!fs.existsSync(path.join(romDir, 'manifest.json'))) continue;
    const catalogPath = path.join(romDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
    try {
      const stat = fs.statSync(catalogPath);
      if (!stat.isFile()) continue;
      out.push({
        subsystemId: ent.name,
        romDir,
        catalogPath,
        catalogSize: stat.size,
        catalogMtimeMs: stat.mtimeMs,
      });
    } catch {
      // skip unreadable cartridge dir
    }
  }
  return out;
}

function isCatalogTruncated(cat: {
  readonly indexStatus?: ShelfL0IndexStatus;
  readonly symbolsTruncated?: boolean;
  readonly consumedKsymsTruncated?: boolean;
}): boolean {
  return (
    cat.indexStatus === 'TRUNCATED' ||
    cat.symbolsTruncated === true ||
    cat.consumedKsymsTruncated === true
  );
}

/**
 * Builds the deterministic L0 sorted binary routing index (`l0-routing.bin`) from
 * a shelf of Urðarbrunnr subsystem cartridge catalogs using bounded-RAM external
 * K-way merge sort. Embeds zero timestamps, inodes, or absolute paths so builds
 * are byte-identical across locales, run counts, and directories.
 */
export function buildShelfL0Index(
  cartridgesDir: string,
  options: BuildShelfL0IndexOptions = {},
): ShelfL0BuildReport {
  const resolvedDir = path.resolve(cartridgesDir);
  const outPath = options.outPath
    ? path.resolve(options.outPath)
    : path.join(resolvedDir, SHELF_L0_INDEX_FILENAME);
  const blockTargetBytes = Math.max(256, Math.trunc(options.blockTargetBytes ?? DEFAULT_L0_BLOCK_TARGET_BYTES));
  const blockMaxKeys = Math.max(1, Math.trunc(options.blockMaxKeys ?? DEFAULT_L0_BLOCK_MAX_KEYS));
  const maxRunEntries = Math.max(4, Math.trunc(options.maxRunEntries ?? DEFAULT_L0_MAX_RUN_ENTRIES));

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-l0-merge-'));
  const tmpOutPath = `${outPath}.tmp-${process.pid}`;
  let outFd = -1;

  try {
    const discovered = discoverCartridgeDirs(resolvedDir);
    const cartridges: ShelfL0CartridgeMeta[] = [];

    const symCollector = new L0RunCollector<L0SymOrFileTuple>(
      maxRunEntries,
      tempDir,
      'sym',
      compareSymOrFileTuple,
    );
    const fileCollector = new L0RunCollector<L0SymOrFileTuple>(
      maxRunEntries,
      tempDir,
      'file',
      compareSymOrFileTuple,
    );
    const nuidCollector = new L0RunCollector<L0NuidTuple>(
      maxRunEntries,
      tempDir,
      'nuid',
      compareNuidTuple,
    );

    let expectedFileEntries = 0;
    let sumCatalogFileCount = 0;
    const allRedirects: ShelfL0RedirectEntry[] = [];
    for (const disc of discovered) {
      const cat = loadSubsystemCartridgeCatalog(disc.romDir);
      if (!cat) continue;
      const subIdx = cartridges.length;
      const stackManifest = loadCartridgeStackManifest(disc.romDir);
      if (stackManifest?.redirects && stackManifest.redirects.length > 0) {
        for (let ri = 0; ri < stackManifest.redirects.length; ri += 1) {
          const rd = stackManifest.redirects[ri];
          if (!rd.fromNuid || !rd.toNuid || rd.fromNuid === rd.toNuid) continue;
          allRedirects.push({
            subsystemId: cat.subsystemId,
            fromNuid: rd.fromNuid,
            toNuid: rd.toNuid,
            fromPath: rd.fromPath,
            toPath: rd.toPath,
            redirectDepth: 1,
          });
        }
      }
      const flags = collectCartridgeHonestyFlags({
        indexStatus: cat.indexStatus,
        truncatedByCap: cat.truncatedByCap,
        symbolsTruncated: Boolean(cat.symbolsTruncated),
        consumedKsymsTruncated: Boolean(cat.consumedKsymsTruncated),
        seamsTruncated: Boolean(cat.seamsTruncated),
        flags: stackManifest?.flags ?? cat.flags,
        files: cat.files,
      });
      const rollup = computeHonestyRollup(flags, cat.indexStatus);
      const symbolsTruncated = Boolean(cat.symbolsTruncated);
      const consumedKsymsTruncated = Boolean(cat.consumedKsymsTruncated);
      const truncatedSymbolFilesCount =
        typeof cat.truncatedSymbolFilesCount === 'number' && Number.isFinite(cat.truncatedSymbolFilesCount)
          ? Math.max(0, Math.trunc(cat.truncatedSymbolFilesCount))
          : 0;
      const indexStatus: ShelfL0IndexStatus =
        cat.indexStatus === 'UNINDEXED'
          ? 'UNINDEXED'
          : rollup.truncated || symbolsTruncated || consumedKsymsTruncated
            ? 'TRUNCATED'
            : 'INDEXED';
      const merkleLidSha256 =
        cat.merkleLidSha256 ?? loadCartridgeMerkleLid(disc.romDir)?.publicLidSha256;
      const volumeCount = stackManifest?.volumeCount ?? cat.volumeCount ?? 1;
      const stackLidSha256 =
        stackManifest?.publicStackLidSha256 ??
        cat.stackLidSha256 ??
        computeStackLidSha256(cat.subsystemId, [merkleLidSha256 ?? cat.subsystemId]);

      sumCatalogFileCount += cat.fileCount;
      cartridges.push({
        subsystemId: cat.subsystemId,
        scope: cat.scope,
        fileCount: cat.fileCount,
        symbolCount: cat.symbolCount,
        cardCount: cat.cardCount,
        indexStatus,
        symbolsTruncated,
        consumedKsymsTruncated,
        truncatedSymbolFilesCount,
        catalogSize: disc.catalogSize,
        ...(merkleLidSha256 ? { merkleLidSha256 } : {}),
        volumeCount,
        stackLidSha256,
        ...(flags.length > 0 ? { flags } : {}),
      });

      const seenFileTuples = new Set<string>();
      const missingVolumes: string[] = [];
      forEachVolumeCatalog(
        disc.romDir,
        cat,
        stackManifest,
        (volCat, volIdx) => {
          const symKeys = Object.keys(volCat.symbols);
          for (let k = 0; k < symKeys.length; k += 1) {
            const symName = symKeys[k];
            const entries = volCat.symbols[symName];
            if (!Array.isArray(entries)) continue;
            for (let e = 0; e < entries.length; e += 1) {
              const entry = entries[e];
              const shardCode = SHARD_TO_CODE[entry.shard] ?? 0;
              const filePath = normalizeRelPath(entry.filePath);
              const slotHint =
                stackManifest && stackManifest.volumeCount > 1 && cat.routedViaVolumes === true
                  ? volIdx
                  : resolveVolumeSlotHint(stackManifest, filePath);
              symCollector.push([symName, subIdx, shardCode, entry.nuid, filePath, slotHint]);
              nuidCollector.push([entry.nuid, subIdx, shardCode, filePath, slotHint]);
            }
          }

          for (let f = 0; f < volCat.files.length; f += 1) {
            const fileEntry = volCat.files[f];
            const shardCode = SHARD_TO_CODE[fileEntry.shard] ?? 0;
            const filePath = normalizeRelPath(fileEntry.filePath);
            const slotHint =
              stackManifest && stackManifest.volumeCount > 1 && cat.routedViaVolumes === true
                ? volIdx
                : resolveVolumeSlotHint(stackManifest, filePath);
            const tupleKey = `${shardCode}\0${fileEntry.nuid}\0${filePath}`;
            if (!seenFileTuples.has(tupleKey)) {
              seenFileTuples.add(tupleKey);
              expectedFileEntries += 1;
            }
            fileCollector.push([filePath, subIdx, shardCode, fileEntry.nuid, filePath, slotHint]);
            nuidCollector.push([fileEntry.nuid, subIdx, shardCode, filePath, slotHint]);
          }
        },
        {
          onMissingVolume(volRelDir) {
            missingVolumes.push(volRelDir);
          },
        },
      );
      if (missingVolumes.length > 0) {
        throw new ShelfL0Error(
          'L0_FILE_PARITY_GAP',
          outPath,
          `Missing volume catalog(s) for "${cat.subsystemId}": ${missingVolumes.join(', ')}`,
          'Rebuild affected cartridges with `odin-cli cartridge build-all` and re-run `odin-cli cartridge build-index`.',
        );
      }
    }

    outFd = fs.openSync(tmpOutPath, 'w');
    const zeroHeader = Buffer.alloc(SHELF_L0_HEADER_BYTES, 0);
    fs.writeSync(outFd, zeroHeader, 0, SHELF_L0_HEADER_BYTES, 0);
    let writeOffset = SHELF_L0_HEADER_BYTES;

    const writeSection = <TTuple, TEntry>(
      collector: L0RunCollector<TTuple>,
      getKey: (t: TTuple) => string,
      toEntry: (t: TTuple) => TEntry,
      sameTuple: (a: TTuple, b: TTuple) => boolean,
    ): { fences: ShelfL0FenceEntry[]; keyCount: number; entryCount: number; maxBlockBytes: number } => {
      const fences: ShelfL0FenceEntry[] = [];
      let keyCount = 0;
      let entryCount = 0;
      let maxBlockBytes = 0;

      let blockChunks: Buffer[] = [];
      let blockBytes = 0;
      let blockKeyCount = 0;
      let blockFirstKey = '';

      const flushBlock = () => {
        if (blockBytes === 0) return;
        const joined = blockChunks.length === 1 ? blockChunks[0] : Buffer.concat(blockChunks);
        fs.writeSync(outFd, joined, 0, joined.length, writeOffset);
        fences.push([blockFirstKey, writeOffset, joined.length]);
        if (joined.length > maxBlockBytes) maxBlockBytes = joined.length;
        writeOffset += joined.length;
        blockChunks = [];
        blockBytes = 0;
        blockKeyCount = 0;
        blockFirstKey = '';
      };

      let curKey: string | null = null;
      let curEntries: TEntry[] = [];
      let prevTuple: TTuple | null = null;

      const emitGroup = () => {
        if (curKey === null || curEntries.length === 0) return;
        const lineBuf = Buffer.from(`${JSON.stringify([curKey, curEntries])}\n`, 'utf8');
        if (lineBuf.length <= blockTargetBytes) {
          if (
            blockBytes > 0 &&
            (blockKeyCount >= blockMaxKeys || blockBytes + lineBuf.length > blockTargetBytes)
          ) {
            flushBlock();
          }
          if (blockBytes === 0) {
            blockFirstKey = curKey;
          }
          blockChunks.push(lineBuf);
          blockBytes += lineBuf.length;
          blockKeyCount += 1;
        } else {
          // Split oversized hub key across consecutive bounded blocks so no normal block exceeds blockTargetBytes.
          if (blockBytes > 0) flushBlock();
          const keyOverhead = Buffer.byteLength(JSON.stringify(curKey), 'utf8') + 6; // ["key",[]]\n
          let chunkEntries: TEntry[] = [];
          let chunkEstBytes = keyOverhead;
          const flushHubChunk = () => {
            if (chunkEntries.length === 0) return;
            const cBuf = Buffer.from(`${JSON.stringify([curKey, chunkEntries])}\n`, 'utf8');
            blockFirstKey = curKey!;
            blockChunks.push(cBuf);
            blockBytes = cBuf.length;
            blockKeyCount = 1;
            flushBlock();
            chunkEntries = [];
            chunkEstBytes = keyOverhead;
          };
          for (let ei = 0; ei < curEntries.length; ei += 1) {
            const ent = curEntries[ei];
            const entLen = Buffer.byteLength(JSON.stringify(ent), 'utf8');
            const entBytes = entLen + (chunkEntries.length > 0 ? 1 : 0);
            if (chunkEntries.length > 0 && chunkEstBytes + entBytes > blockTargetBytes) {
              flushHubChunk();
            }
            chunkEntries.push(ent);
            chunkEstBytes += entLen + (chunkEntries.length > 1 ? 1 : 0);
          }
          flushHubChunk();
        }
        keyCount += 1;
        entryCount += curEntries.length;
        curEntries = [];
      };

      collector.forEachSorted((tuple) => {
        const key = getKey(tuple);
        if (curKey === null) {
          curKey = key;
          curEntries.push(toEntry(tuple));
          prevTuple = tuple;
          return;
        }
        if (key !== curKey) {
          emitGroup();
          curKey = key;
          curEntries.push(toEntry(tuple));
          prevTuple = tuple;
          return;
        }
        if (!prevTuple || !sameTuple(prevTuple, tuple)) {
          curEntries.push(toEntry(tuple));
          prevTuple = tuple;
        }
      });

      emitGroup();
      flushBlock();
      return { fences, keyCount, entryCount, maxBlockBytes };
    };

    const symSection = writeSection<
      L0SymOrFileTuple,
      readonly [subIdx: number, shardCode: number, nuid: string, filePath: string, slotHint: number]
    >(
      symCollector,
      (t) => t[0],
      (t) => [t[1], t[2], t[3], t[4], t[5]],
      (a, b) => a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5],
    );
    const fileSection = writeSection<
      L0SymOrFileTuple,
      readonly [subIdx: number, shardCode: number, nuid: string, filePath: string, slotHint: number]
    >(
      fileCollector,
      (t) => t[0],
      (t) => [t[1], t[2], t[3], t[4], t[5]],
      (a, b) => a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5],
    );
    const nuidSection = writeSection<
      L0NuidTuple,
      readonly [subIdx: number, shardCode: number, filePath: string, slotHint: number]
    >(
      nuidCollector,
      (t) => t[0],
      (t) => [t[1], t[2], t[3], t[4]],
      (a, b) => a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4],
    );

    if (fileSection.entryCount !== expectedFileEntries || fileSection.entryCount !== sumCatalogFileCount) {
      throw new ShelfL0Error(
        'L0_FILE_PARITY_GAP',
        outPath,
        `L0 file entry parity gap: fileEntryCount=${fileSection.entryCount}, expectedFileEntries=${expectedFileEntries}, totalCatalogFileCount=${sumCatalogFileCount} (keys=${fileSection.keyCount})`,
        'Rebuild affected cartridges with `odin-cli cartridge build-all` and re-run `odin-cli cartridge build-index`.',
      );
    }

    allRedirects.sort(
      (a, b) =>
        compareCodeUnit(a.fromNuid, b.fromNuid) ||
        compareCodeUnit(a.subsystemId, b.subsystemId),
    );
    const maxObservedBlockBytes = Math.max(
      symSection.maxBlockBytes,
      fileSection.maxBlockBytes,
      nuidSection.maxBlockBytes,
    );
    const sparseFenceBytes =
      computeSparseFenceTableBytes(symSection.fences) +
      computeSparseFenceTableBytes(fileSection.fences) +
      computeSparseFenceTableBytes(nuidSection.fences);

    const fpHash = createHash('sha256');
    for (const c of cartridges) {
      fpHash.update(`${SHELF_VERSION}\0${c.subsystemId}\0${c.catalogSize}\0${c.cardCount}\0${c.symbolCount}\0${c.fileCount}\0${c.indexStatus}\0${c.volumeCount}\0${c.merkleLidSha256 ?? ''}\0${c.stackLidSha256 ?? ''}\n`);
    }
    for (let ri = 0; ri < allRedirects.length; ri += 1) {
      const rd = allRedirects[ri];
      fpHash.update(`R\0${rd.subsystemId}\0${rd.fromNuid}\0${rd.toNuid}\n`);
    }
    const fingerprint = fpHash.digest('hex');

    const meta: ShelfL0Meta = {
      version: SHELF_L0_VERSION,
      shelfVersion: SHELF_VERSION,
      blockTargetBytes,
      blockMaxKeys,
      maxObservedBlockBytes,
      sparseFenceBytes,
      fingerprint,
      cartridges,
      symbolKeyCount: symSection.keyCount,
      symbolEntryCount: symSection.entryCount,
      fileKeyCount: fileSection.keyCount,
      fileEntryCount: fileSection.entryCount,
      nuidEntryCount: nuidSection.entryCount,
      symbolFences: symSection.fences,
      fileFences: fileSection.fences,
      nuidFences: nuidSection.fences,
      ...(allRedirects.length > 0 ? { redirects: allRedirects } : {}),
    };

    const metaBuf = Buffer.from(JSON.stringify(meta), 'utf8');
    const metaOffset = writeOffset;
    fs.writeSync(outFd, metaBuf, 0, metaBuf.length, metaOffset);
    writeOffset += metaBuf.length;

    const header = Buffer.alloc(SHELF_L0_HEADER_BYTES, 0);
    header.write(SHELF_L0_MAGIC, 0, 'ascii');
    header.writeUInt32LE(SHELF_L0_VERSION, 8);
    header.writeUInt32LE(0, 12);
    header.writeBigUInt64LE(BigInt(metaOffset), 16);
    header.writeBigUInt64LE(BigInt(metaBuf.length), 24);
    fs.writeSync(outFd, header, 0, SHELF_L0_HEADER_BYTES, 0);

    fs.closeSync(outFd);
    outFd = -1;
    fs.renameSync(tmpOutPath, outPath);

    return {
      ok: true,
      indexPath: outPath,
      cartridgeCount: cartridges.length,
      symbolKeyCount: symSection.keyCount,
      symbolEntryCount: symSection.entryCount,
      fileKeyCount: fileSection.keyCount,
      fileEntryCount: fileSection.entryCount,
      duplicateFileEntries: fileSection.entryCount - fileSection.keyCount,
      totalCatalogFileCount: sumCatalogFileCount,
      nuidEntryCount: nuidSection.entryCount,
      blockMaxKeys,
      maxObservedBlockBytes,
      sparseFenceBytes,
      metaBytes: metaBuf.length,
      fileBytes: writeOffset,
      spilledRunCount:
        symCollector.spilledRunCount + fileCollector.spilledRunCount + nuidCollector.spilledRunCount,
      fingerprint,
    };
  } catch (err) {
    if (outFd >= 0) {
      try {
        fs.closeSync(outFd);
      } catch {
        // ignore close error
      }
    }
    if (fs.existsSync(tmpOutPath)) {
      try {
        fs.unlinkSync(tmpOutPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup error
    }
  }
}

class ShelfL0IndexReader {
  public readonly indexPath: string;
  public readonly meta: ShelfL0Meta;
  public readonly metaBytes: number;
  public readonly mtimeMs: number;
  private readonly fd: number;
  private readonly redirectByFromNuid: Map<string, ShelfL0RedirectEntry>;
  private closed = false;
  public blockReads = 0;

  public constructor(indexPath: string) {
    this.indexPath = path.resolve(indexPath);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(this.indexPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        throw new ShelfL0Error(
          'L0_MISSING',
          this.indexPath,
          'L0 routing index file does not exist',
          'Run `odin-cli cartridge build-index --dir <cartridgesDir>` to build it.',
        );
      }
      throw new ShelfL0Error(
        'L0_CORRUPT',
        this.indexPath,
        `Cannot stat L0 routing index: ${err instanceof Error ? err.message : String(err)}`,
        'Verify permissions and rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
      );
    }
    this.mtimeMs = stat.mtimeMs;
    if (stat.size < SHELF_L0_HEADER_BYTES) {
      throw new ShelfL0Error(
        'L0_CORRUPT',
        this.indexPath,
        `Invalid L0 index header size (${stat.size} < ${SHELF_L0_HEADER_BYTES})`,
        'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
      );
    }
    const fd = fs.openSync(this.indexPath, 'r');
    try {
      const hdr = Buffer.allocUnsafe(SHELF_L0_HEADER_BYTES);
      const readHdr = fs.readSync(fd, hdr, 0, SHELF_L0_HEADER_BYTES, 0);
      if (readHdr !== SHELF_L0_HEADER_BYTES) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          'Short L0 index header read',
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      if (hdr.subarray(0, 8).toString('ascii') !== SHELF_L0_MAGIC) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          'Invalid L0 index magic',
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      const version = hdr.readUInt32LE(8);
      if (version !== SHELF_L0_VERSION) {
        throw new ShelfL0Error(
          'L0_VERSION_MISMATCH',
          this.indexPath,
          `Unsupported L0 index version ${version} (expected ${SHELF_L0_VERSION})`,
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      const metaOffset = Number(hdr.readBigUInt64LE(16));
      const metaLength = Number(hdr.readBigUInt64LE(24));
      if (
        !Number.isSafeInteger(metaOffset) ||
        !Number.isSafeInteger(metaLength) ||
        metaOffset < SHELF_L0_HEADER_BYTES ||
        metaLength <= 0 ||
        metaOffset + metaLength > stat.size
      ) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          'Corrupt L0 index metadata bounds',
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      const metaBuf = Buffer.allocUnsafe(metaLength);
      const readMeta = fs.readSync(fd, metaBuf, 0, metaLength, metaOffset);
      if (readMeta !== metaLength) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          'Short L0 index metadata read',
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      let parsed: ShelfL0Meta;
      try {
        parsed = JSON.parse(metaBuf.toString('utf8')) as ShelfL0Meta;
      } catch (parseErr) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          `Malformed L0 index metadata JSON: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.cartridges)) {
        throw new ShelfL0Error(
          'L0_CORRUPT',
          this.indexPath,
          'Malformed L0 index metadata structure',
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      if (parsed.version !== SHELF_L0_VERSION) {
        throw new ShelfL0Error(
          'L0_VERSION_MISMATCH',
          this.indexPath,
          `Unsupported L0 metadata version ${String(parsed.version)} (expected ${SHELF_L0_VERSION})`,
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      if (parsed.shelfVersion !== SHELF_VERSION) {
        throw new ShelfL0Error(
          'L0_VERSION_MISMATCH',
          this.indexPath,
          `Unsupported L0 shelfVersion ${String(parsed.shelfVersion)} (expected ${SHELF_VERSION})`,
          'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
        );
      }
      this.fd = fd;
      this.meta = parsed;
      this.metaBytes = metaLength;
      this.redirectByFromNuid = new Map();
      if (Array.isArray(parsed.redirects)) {
        for (let i = 0; i < parsed.redirects.length; i += 1) {
          const rd = parsed.redirects[i];
          if (rd && typeof rd.fromNuid === 'string' && typeof rd.toNuid === 'string') {
            this.redirectByFromNuid.set(rd.fromNuid, rd);
          }
        }
      }
    } catch (err) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
      throw err;
    }
  }

  private readBlockMatchingKey(
    fence: ShelfL0FenceEntry,
    prefixBuf: Buffer,
  ): unknown[] | null {
    const [, offset, byteLen] = fence;
    if (byteLen <= 0) return null;
    const buf = Buffer.allocUnsafe(byteLen);
    const read = fs.readSync(this.fd, buf, 0, byteLen, offset);
    this.blockReads += 1;
    if (read <= 0) return null;
    const slice = read === byteLen ? buf : buf.subarray(0, read);
    let start = 0;
    while (start < slice.length) {
      const nl = slice.indexOf(10, start);
      const end = nl === -1 ? slice.length : nl;
      if (
        end - start >= prefixBuf.length &&
        slice.subarray(start, start + prefixBuf.length).equals(prefixBuf)
      ) {
        const parsed = JSON.parse(slice.toString('utf8', start, end)) as [string, unknown[]];
        return Array.isArray(parsed?.[1]) ? parsed[1] : null;
      }
      if (nl === -1) break;
      start = nl + 1;
    }
    return null;
  }

  private lookupRawLine(
    fences: readonly ShelfL0FenceEntry[],
    key: string,
  ): unknown[] | null {
    if (this.closed || fences.length === 0) return null;
    let lo = 0;
    let hi = fences.length - 1;
    let idx = fences.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (compareCodeUnit(fences[mid][0], key) >= 0) {
        idx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    const prefixBuf = Buffer.from(`[${JSON.stringify(key)},`, 'utf8');
    if (idx < fences.length && fences[idx][0] === key) {
      // Collect across consecutive continuation blocks if this hub key was split.
      let combined: unknown[] | null = null;
      for (let b = idx; b < fences.length && fences[b][0] === key; b += 1) {
        const part = this.readBlockMatchingKey(fences[b], prefixBuf);
        if (!part || part.length === 0) continue;
        if (!combined) {
          combined = part;
        } else {
          for (let i = 0; i < part.length; i += 1) combined.push(part[i]);
        }
      }
      return combined;
    }
    if (idx > 0) {
      return this.readBlockMatchingKey(fences[idx - 1], prefixBuf);
    }
    return null;
  }

  private lookupRawPrefix<TEntry>(
    fences: readonly ShelfL0FenceEntry[],
    prefix: string,
    decodeTuple: (tuple: unknown[], lineKey: string) => TEntry | null,
    options: {
      readonly maxPrefixHits?: number;
      readonly maxBlocksScanned?: number;
      readonly filter?: (entry: TEntry) => boolean;
    } = {},
  ): {
    entries: TEntry[];
    matchedKeys: string[];
    blocksScanned: number;
    truncated: boolean;
    truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null;
  } {
    const maxPrefixHits = Math.max(1, Math.trunc(options.maxPrefixHits ?? DEFAULT_L0_MAX_PREFIX_HITS));
    const maxBlocksScanned = Math.max(
      1,
      Math.trunc(options.maxBlocksScanned ?? DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED),
    );
    const entries: TEntry[] = [];
    const matchedKeys: string[] = [];
    const seenKeys = new Set<string>();
    let blocksScanned = 0;
    let truncated = false;
    let truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null = null;

    if (this.closed || fences.length === 0) {
      return { entries, matchedKeys, blocksScanned, truncated, truncatedReason };
    }

    let lo = 0;
    let hi = fences.length - 1;
    let idx = fences.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (compareCodeUnit(fences[mid][0], prefix) >= 0) {
        idx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    const startIdx = idx < fences.length && fences[idx][0] === prefix ? idx : Math.max(0, idx - 1);

    let exitedPrefix = false;
    for (let b = startIdx; b < fences.length; b += 1) {
      const [firstKey, offset, byteLen] = fences[b];
      if (b > startIdx && compareCodeUnit(firstKey, prefix) > 0 && !firstKey.startsWith(prefix)) {
        break;
      }
      if (blocksScanned >= maxBlocksScanned) {
        truncated = true;
        truncatedReason = 'MAX_BLOCKS_SCANNED';
        break;
      }
      if (byteLen <= 0) continue;
      const buf = Buffer.allocUnsafe(byteLen);
      const read = fs.readSync(this.fd, buf, 0, byteLen, offset);
      this.blockReads += 1;
      blocksScanned += 1;
      if (read <= 0) continue;
      const slice = read === byteLen ? buf : buf.subarray(0, read);

      let start = 0;
      while (start < slice.length) {
        const nl = slice.indexOf(10, start);
        const end = nl === -1 ? slice.length : nl;
        if (end > start) {
          const parsed = JSON.parse(slice.toString('utf8', start, end)) as [string, unknown[]];
          const lineKey = parsed?.[0];
          const rawArr = parsed?.[1];
          if (typeof lineKey === 'string' && Array.isArray(rawArr)) {
            if (compareCodeUnit(lineKey, prefix) >= 0) {
              if (!lineKey.startsWith(prefix)) {
                exitedPrefix = true;
                break;
              }
              let keyAdded = false;
              for (let i = 0; i < rawArr.length; i += 1) {
                const decoded = decodeTuple(rawArr[i] as unknown[], lineKey);
                if (!decoded) continue;
                if (options.filter && !options.filter(decoded)) continue;
                if (entries.length >= maxPrefixHits) {
                  truncated = true;
                  truncatedReason = 'MAX_PREFIX_HITS';
                  return { entries, matchedKeys, blocksScanned, truncated, truncatedReason };
                }
                entries.push(decoded);
                if (!keyAdded && !seenKeys.has(lineKey)) {
                  seenKeys.add(lineKey);
                  matchedKeys.push(lineKey);
                  keyAdded = true;
                }
              }
            }
          }
        }
        if (nl === -1) break;
        start = nl + 1;
      }
      if (exitedPrefix) break;
    }

    return { entries, matchedKeys, blocksScanned, truncated, truncatedReason };
  }

  public resolveRedirect(fromNuid: string): ShelfL0RedirectEntry | null {
    return this.redirectByFromNuid.get(fromNuid) ?? null;
  }

  public lookupSymbol(symbolName: string): ShelfL0RouteEntry[] {
    const raw = this.lookupRawLine(this.meta.symbolFences, symbolName);
    if (!raw) return [];
    const out: ShelfL0RouteEntry[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const tuple = raw[i] as [number, number, string, string, number?];
      const cart = this.meta.cartridges[tuple[0]];
      if (!cart) continue;
      out.push({
        subsystemId: cart.subsystemId,
        shard: CODE_TO_SHARD[tuple[1]] ?? 'public',
        nuid: tuple[2],
        filePath: tuple[3],
        slotHint: typeof tuple[4] === 'number' ? tuple[4] : 0,
      });
    }
    return out;
  }

  public lookupSymbolPrefix(
    prefix: string,
    options: {
      readonly maxPrefixHits?: number;
      readonly maxBlocksScanned?: number;
      readonly filter?: (entry: ShelfL0RouteEntry) => boolean;
    } = {},
  ) {
    return this.lookupRawPrefix<ShelfL0RouteEntry>(
      this.meta.symbolFences,
      prefix,
      (tuple) => {
        const cart = this.meta.cartridges[tuple[0] as number];
        if (!cart) return null;
        return {
          subsystemId: cart.subsystemId,
          shard: CODE_TO_SHARD[tuple[1] as number] ?? 'public',
          nuid: tuple[2] as string,
          filePath: tuple[3] as string,
          slotHint: typeof tuple[4] === 'number' ? tuple[4] : 0,
        };
      },
      options,
    );
  }

  public lookupFile(relPath: string): ShelfL0RouteEntry[] {
    const raw = this.lookupRawLine(this.meta.fileFences, relPath);
    if (!raw) return [];
    const out: ShelfL0RouteEntry[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const tuple = raw[i] as [number, number, string, string, number?];
      const cart = this.meta.cartridges[tuple[0]];
      if (!cart) continue;
      out.push({
        subsystemId: cart.subsystemId,
        shard: CODE_TO_SHARD[tuple[1]] ?? 'public',
        nuid: tuple[2],
        filePath: tuple[3],
        slotHint: typeof tuple[4] === 'number' ? tuple[4] : 0,
      });
    }
    return out;
  }

  public lookupFilePrefix(
    prefix: string,
    options: {
      readonly maxPrefixHits?: number;
      readonly maxBlocksScanned?: number;
      readonly filter?: (entry: ShelfL0RouteEntry) => boolean;
    } = {},
  ) {
    return this.lookupRawPrefix<ShelfL0RouteEntry>(
      this.meta.fileFences,
      prefix,
      (tuple) => {
        const cart = this.meta.cartridges[tuple[0] as number];
        if (!cart) return null;
        return {
          subsystemId: cart.subsystemId,
          shard: CODE_TO_SHARD[tuple[1] as number] ?? 'public',
          nuid: tuple[2] as string,
          filePath: tuple[3] as string,
          slotHint: typeof tuple[4] === 'number' ? tuple[4] : 0,
        };
      },
      options,
    );
  }

  public lookupNuid(nuid: string): ShelfL0RouteEntry[] {
    const raw = this.lookupRawLine(this.meta.nuidFences, nuid);
    if (!raw) return [];
    const out: ShelfL0RouteEntry[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const tuple = raw[i] as [number, number, string, number?];
      const cart = this.meta.cartridges[tuple[0]];
      if (!cart) continue;
      out.push({
        subsystemId: cart.subsystemId,
        shard: CODE_TO_SHARD[tuple[1]] ?? 'public',
        nuid,
        filePath: tuple[2],
        slotHint: typeof tuple[3] === 'number' ? tuple[3] : 0,
      });
    }
    return out;
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      fs.closeSync(this.fd);
    } catch {
      // ignore close error
    }
  }
}

function buildHonestySummary(
  inScopeMeta: readonly {
    readonly subsystemId: string;
    readonly indexStatus?: ShelfL0IndexStatus;
    readonly symbolsTruncated?: boolean;
    readonly consumedKsymsTruncated?: boolean;
  }[],
  hitCount: number,
): {
  readonly indexStatus: ShelfL0IndexStatus;
  readonly truncatedCartridges: readonly string[];
  readonly canAssertAbsent: boolean;
  readonly answerLabel: ShelfL0AnswerLabel;
} {
  const truncated: string[] = [];
  let hasUnindexed = false;
  for (const m of inScopeMeta) {
    if (m.indexStatus === 'UNINDEXED') {
      hasUnindexed = true;
    } else if (isCatalogTruncated(m)) {
      truncated.push(m.subsystemId);
    }
  }
  truncated.sort(compareCodeUnit);
  const canAssertAbsent = truncated.length === 0 && !hasUnindexed;
  let indexStatus: ShelfL0IndexStatus = 'INDEXED';
  if (truncated.length > 0) {
    indexStatus = 'TRUNCATED';
  } else if (hasUnindexed) {
    indexStatus = 'UNINDEXED';
  }
  let answerLabel: ShelfL0AnswerLabel;
  if (hitCount > 0) {
    answerLabel = 'Lid-routed, Box-confirmed';
  } else if (truncated.length > 0) {
    answerLabel = 'Lid-only (unconfirmed)';
  } else if (hasUnindexed) {
    answerLabel = 'UNINDEXED';
  } else {
    answerLabel = 'Lid-exact';
  }
  return { indexStatus, truncatedCartridges: truncated, canAssertAbsent, answerLabel };
}

/**
 * Cold-by-default shelf managing multiple Urðarbrunnr subsystem cartridges on disk.
 * Catalogs remain lightweight JSON until a lookup or working-set hydration explicitly
 * `pread`s cards from a shard allowed for the observer's Heimdall role.
 */
export class SubsystemCartridgeShelf {
  public readonly cartridgesDir: string;
  public readonly l0IndexPath: string;
  private readonly autoBuildL0Index: boolean;
  private readonly strictL0Index: boolean;
  private readonly readOnlyL0Index: boolean;
  private readonly maxOpenReaders: number;
  private readonly console: CartridgeConsole;
  private readonly readerLruOrder: string[] = [];
  private l0Reader: ShelfL0IndexReader | null = null;
  private statsCatalogLoads = 0;
  private statsRomOpens = 0;
  private statsL0BlockReads = 0;
  private statsSlotHintLookups = 0;
  private statsSlotHintMisses = 0;

  public constructor(cartridgesDir: string, options: SubsystemCartridgeShelfOptions = {}) {
    this.cartridgesDir = path.resolve(cartridgesDir);
    this.l0IndexPath = options.l0IndexPath
      ? path.resolve(options.l0IndexPath)
      : path.join(this.cartridgesDir, SHELF_L0_INDEX_FILENAME);
    this.autoBuildL0Index = Boolean(options.autoBuildL0Index);
    this.strictL0Index = options.strictL0Index ?? Boolean(options.l0IndexPath);
    this.readOnlyL0Index = options.readOnlyL0Index ?? Boolean(options.l0IndexPath);
    this.maxOpenReaders = Math.max(1, Math.trunc(options.maxOpenReaders ?? DEFAULT_SHELF_MAX_OPEN_READERS));
    this.console = new CartridgeConsole();
  }

  private removeReaderFromLru(subsystemId: string): void {
    const idx = this.readerLruOrder.indexOf(subsystemId);
    if (idx !== -1) this.readerLruOrder.splice(idx, 1);
  }

  private touchReaderLru(subsystemId: string): void {
    this.removeReaderFromLru(subsystemId);
    this.readerLruOrder.push(subsystemId);
    while (this.readerLruOrder.length > this.maxOpenReaders) {
      const oldest = this.readerLruOrder.shift();
      if (oldest) this.console.unmountCartridge(oldest);
    }
  }

  public getMaxOpenReaders(): number {
    return this.maxOpenReaders;
  }

  public getOpenReaderCount(): number {
    return this.console.listCartridgeIds().length;
  }

  private getRomDir(subsystemId: string): string {
    const safeId = validateSubsystemId(subsystemId);
    return path.join(this.cartridgesDir, safeId);
  }

  public getSlotHintDiagnostics(): ShelfSlotHintDiagnostics {
    const ratio =
      this.statsSlotHintLookups > 0 ? this.statsSlotHintMisses / this.statsSlotHintLookups : 0;
    return {
      slotHintLookups: this.statsSlotHintLookups,
      slotHintMissCount: this.statsSlotHintMisses,
      slotHintMissRatio: ratio,
      compactionThreshold: DEFAULT_SLOT_HINT_COMPACTION_THRESHOLD,
      compactionSuggested: ratio > DEFAULT_SLOT_HINT_COMPACTION_THRESHOLD,
      diagnosticCode: this.statsSlotHintMisses > 0 ? 'SLOT_HINT_MISS' : null,
    };
  }

  public getStats(): SubsystemCartridgeShelfStats {
    const diag = this.getSlotHintDiagnostics();
    return {
      catalogLoads: this.statsCatalogLoads,
      romOpens: this.statsRomOpens,
      l0BlockReads: this.statsL0BlockReads,
      l0MetaBytes: this.l0Reader?.metaBytes ?? 0,
      l0IndexActive: this.l0Reader !== null,
      openReaderCount: this.getOpenReaderCount(),
      maxOpenReaders: this.maxOpenReaders,
      slotHintLookups: diag.slotHintLookups,
      slotHintMisses: diag.slotHintMissCount,
      slotHintMissRatio: diag.slotHintMissRatio,
      compactionSuggested: diag.compactionSuggested,
    };
  }

  public resetStats(): void {
    this.statsCatalogLoads = 0;
    this.statsRomOpens = 0;
    this.statsL0BlockReads = 0;
    this.statsSlotHintLookups = 0;
    this.statsSlotHintMisses = 0;
  }

  public buildL0Index(options: BuildShelfL0IndexOptions = {}): ShelfL0BuildReport {
    const targetOut = options.outPath ? path.resolve(options.outPath) : this.l0IndexPath;
    if (this.l0Reader && this.l0Reader.indexPath === targetOut) {
      this.l0Reader.close();
      this.l0Reader = null;
    }
    const report = buildShelfL0Index(this.cartridgesDir, { ...options, outPath: targetOut });
    if (targetOut === this.l0IndexPath) {
      this.statsSlotHintLookups = 0;
      this.statsSlotHintMisses = 0;
      try {
        this.l0Reader = new ShelfL0IndexReader(this.l0IndexPath);
      } catch {
        this.l0Reader = null;
      }
    }
    return report;
  }

  private isL0IndexFresh(meta: ShelfL0Meta, l0MtimeMs: number): boolean {
    if (meta.shelfVersion !== SHELF_VERSION) return false;
    const discovered = discoverCartridgeDirs(this.cartridgesDir);
    if (discovered.length !== meta.cartridges.length) return false;
    for (let i = 0; i < discovered.length; i += 1) {
      const d = discovered[i];
      const m = meta.cartridges[i];
      if (d.subsystemId !== m.subsystemId) return false;
      if (d.catalogSize !== m.catalogSize) return false;
      if (d.catalogMtimeMs > l0MtimeMs) return false;
      const deltaPath = path.join(d.romDir, CARTRIDGE_CATALOG_DELTA_FILENAME);
      if (fs.existsSync(deltaPath)) {
        try {
          if (fs.statSync(deltaPath).mtimeMs > l0MtimeMs) return false;
        } catch {
          return false;
        }
      }
      const stackManifestPath = path.join(d.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      if (fs.existsSync(stackManifestPath)) {
        const sm = loadCartridgeStackManifest(d.romDir);
        if (!sm || (m.stackLidSha256 && sm.publicStackLidSha256 !== m.stackLidSha256)) {
          return false;
        }
      }
      const l1Path = path.join(d.romDir, CARTRIDGE_L1_LID_RELPATH);
      const hasL1 = fs.existsSync(l1Path);
      if (m.merkleLidSha256 !== undefined || hasL1) {
        const currentMerkle = hasL1
          ? loadCartridgeMerkleLid(d.romDir)?.publicLidSha256
          : loadSubsystemCartridgeLidHeader(d.romDir)?.merkleLidSha256;
        if ((m.merkleLidSha256 ?? '') !== (currentMerkle ?? '')) return false;
      }
    }
    return true;
  }

  private getFreshL0Reader(allowAutoBuild: boolean): ShelfL0IndexReader | null {
    if (!fs.existsSync(this.l0IndexPath)) {
      if (this.l0Reader) {
        this.l0Reader.close();
        this.l0Reader = null;
      }
      if (this.strictL0Index) {
        throw new ShelfL0Error(
          'L0_MISSING',
          this.l0IndexPath,
          'Requested L0 routing index is missing',
          'Run `odin-cli cartridge build-index --dir <cartridgesDir>` to build it.',
        );
      }
      if (!allowAutoBuild || !this.autoBuildL0Index || this.readOnlyL0Index) {
        return null;
      }
      buildShelfL0Index(this.cartridgesDir, { outPath: this.l0IndexPath });
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(this.l0IndexPath);
    } catch (err) {
      if (this.l0Reader) {
        this.l0Reader.close();
        this.l0Reader = null;
      }
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        if (this.strictL0Index) {
          throw new ShelfL0Error(
            'L0_MISSING',
            this.l0IndexPath,
            'Requested L0 routing index is missing',
            'Run `odin-cli cartridge build-index --dir <cartridgesDir>` to build it.',
          );
        }
        return null;
      }
      throw new ShelfL0Error(
        'L0_CORRUPT',
        this.l0IndexPath,
        `Cannot stat L0 routing index: ${err instanceof Error ? err.message : String(err)}`,
        'Rebuild with `odin-cli cartridge build-index --dir <cartridgesDir>`.',
      );
    }

    if (this.l0Reader && this.l0Reader.mtimeMs !== stat.mtimeMs) {
      this.l0Reader.close();
      this.l0Reader = null;
    }

    if (!this.l0Reader) {
      this.l0Reader = new ShelfL0IndexReader(this.l0IndexPath);
    }

    if (!this.isL0IndexFresh(this.l0Reader.meta, this.l0Reader.mtimeMs)) {
      this.l0Reader.close();
      this.l0Reader = null;
      if (this.strictL0Index || this.readOnlyL0Index) {
        throw new ShelfL0Error(
          'L0_STALE',
          this.l0IndexPath,
          'L0 routing index is stale relative to shelf cartridges or Merkle Lids',
          'Run `odin-cli cartridge build-index --dir <cartridgesDir>` to refresh it.',
        );
      }
      buildShelfL0Index(this.cartridgesDir, { outPath: this.l0IndexPath });
      this.l0Reader = new ShelfL0IndexReader(this.l0IndexPath);
    }

    return this.l0Reader;
  }

  private forEachCatalog(
    fn: (cat: SubsystemCartridgeCatalog) => void | boolean,
    subsystemFilter?: ReadonlySet<string> | null,
  ): number {
    if (!fs.existsSync(this.cartridgesDir)) return 0;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(this.cartridgesDir, { withFileTypes: true });
    } catch {
      return 0;
    }
    entries.sort((a, b) => compareCodeUnit(a.name, b.name));
    let loadedCount = 0;
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (subsystemFilter && !subsystemFilter.has(ent.name)) continue;
      const romDir = path.join(this.cartridgesDir, ent.name);
      if (!fs.existsSync(path.join(romDir, 'manifest.json'))) continue;
      const cat = loadSubsystemCartridgeCatalog(romDir);
      if (!cat) continue;
      loadedCount += 1;
      this.statsCatalogLoads += 1;
      if (fn(cat) === false) break;
    }
    return loadedCount;
  }

  public forEachLidHeader(fn: (hdr: SubsystemCartridgeLidHeader) => void): number {
    const discovered = discoverCartridgeDirs(this.cartridgesDir);
    let count = 0;
    for (let i = 0; i < discovered.length; i += 1) {
      const hdr = loadSubsystemCartridgeLidHeader(discovered[i].romDir);
      if (!hdr) continue;
      count += 1;
      fn(hdr);
    }
    return count;
  }

  public listLidHeaders(): SubsystemCartridgeLidHeader[] {
    const out: SubsystemCartridgeLidHeader[] = [];
    this.forEachLidHeader((hdr) => {
      out.push(hdr);
    });
    return out;
  }

  public loadLidHeader(subsystemId: string): SubsystemCartridgeLidHeader | null {
    const safeId = validateSubsystemId(subsystemId);
    const romDir = this.getRomDir(safeId);
    return loadSubsystemCartridgeLidHeader(romDir);
  }

  public listAvailable(_role: ObserverRole = 'creator'): SubsystemCartridgeSummary[] {
    const mountedSet = new Set(this.console.listCartridgeIds());
    const out: SubsystemCartridgeSummary[] = [];
    this.forEachCatalog((cat) => {
      const romDir = path.join(this.cartridgesDir, cat.subsystemId);
      const stackManifest = loadCartridgeStackManifest(romDir);
      const flags = collectCartridgeHonestyFlags({
        indexStatus: cat.indexStatus,
        truncatedByCap: cat.truncatedByCap,
        symbolsTruncated: cat.symbolsTruncated,
        consumedKsymsTruncated: cat.consumedKsymsTruncated,
        seamsTruncated: cat.seamsTruncated,
        flags: stackManifest?.flags ?? cat.flags,
        files: cat.files,
      });
      const rollup = computeHonestyRollup(flags, cat.indexStatus);
      out.push({
        subsystemId: cat.subsystemId,
        scope: cat.scope,
        romDir,
        mounted: mountedSet.has(cat.subsystemId),
        fileCount: cat.fileCount,
        symbolCount: cat.symbolCount,
        cardCount: cat.cardCount,
        shardCounts: cat.shardCounts,
        exportedKsymsCount: cat.exportedKsyms.length,
        kconfigCount: cat.kconfigSymbols.length,
        syscallsCount: cat.syscalls.length,
        indexStatus: rollup.indexStatus,
        truncated: rollup.truncated,
        truncatedReason: rollup.truncatedReason,
        flags,
        shelfVersion: stackManifest?.shelfVersion ?? cat.shelfVersion ?? 1,
        volumeCount: stackManifest?.volumeCount ?? cat.volumeCount ?? 1,
        volumeIndex: 0,
        stackLidSha256:
          stackManifest?.publicStackLidSha256 ??
          cat.stackLidSha256 ??
          computeStackLidSha256(cat.subsystemId, [cat.merkleLidSha256 ?? cat.subsystemId]),
        ...(cat.truncatedByCap !== undefined ? { truncatedByCap: cat.truncatedByCap } : {}),
        ...(cat.symbolsTruncated !== undefined ? { symbolsTruncated: cat.symbolsTruncated } : {}),
        ...(cat.consumedKsymsTruncated !== undefined
          ? { consumedKsymsTruncated: cat.consumedKsymsTruncated }
          : {}),
        ...(cat.unresolvedDroppedCount !== undefined
          ? { unresolvedDroppedCount: cat.unresolvedDroppedCount }
          : {}),
        ...(cat.seamsTruncated !== undefined ? { seamsTruncated: cat.seamsTruncated } : {}),
      });
    });
    return out;
  }

  public mount(subsystemId: string, role: ObserverRole = 'creator'): {
    readonly subsystemId: string;
    readonly romDir: string;
    readonly openedShards: readonly RomShardName[];
  } {
    const safeId = validateSubsystemId(subsystemId);
    const romDir = this.getRomDir(safeId);
    const reader = this.console.mountCartridge(safeId, romDir, role);
    this.touchReaderLru(safeId);
    this.statsRomOpens += 1;
    return {
      subsystemId: safeId,
      romDir,
      openedShards: reader.getOpenedShards(),
    };
  }

  public unmount(subsystemId: string): boolean {
    const safeId = validateSubsystemId(subsystemId);
    this.removeReaderFromLru(safeId);
    return this.console.unmountCartridge(safeId);
  }

  public unmountAllReaders(): number {
    const ids = this.console.listCartridgeIds();
    for (const id of ids) {
      this.console.unmountCartridge(id);
    }
    this.readerLruOrder.length = 0;
    return ids.length;
  }

  public listMounted(): string[] {
    return this.console.listCartridgeIds();
  }

  private withRoleReader<T>(
    subsystemId: string,
    role: ObserverRole,
    autoMount: boolean,
    fn: (reader: SealShardedRomReader) => T,
    releaseAfterRead = false,
  ): T {
    const existing = this.console.getCartridge(subsystemId);
    if (releaseAfterRead) {
      if (existing && existing.role === role) {
        try {
          return fn(existing);
        } finally {
          this.unmount(subsystemId);
        }
      }
      const romDir = this.getRomDir(subsystemId);
      this.statsRomOpens += 1;
      const tempReader = new SealShardedRomReader(romDir, role, { nuidOnly: true });
      try {
        return fn(tempReader);
      } finally {
        tempReader.close();
      }
    }
    if (existing && existing.role === role) {
      this.touchReaderLru(subsystemId);
      return fn(existing);
    }
    const romDir = this.getRomDir(subsystemId);
    this.statsRomOpens += 1;
    if (autoMount && !existing) {
      const mounted = this.console.mountCartridge(subsystemId, romDir, role);
      this.touchReaderLru(subsystemId);
      return fn(mounted);
    }
    const tempReader = new SealShardedRomReader(romDir, role, { nuidOnly: true });
    try {
      return fn(tempReader);
    } finally {
      tempReader.close();
    }
  }

  private readEntriesAcrossVolumeDir(
    subsystemId: string,
    volRomDir: string,
    sm: CartridgeStackManifest | null,
    entries: readonly { readonly nuid: string; readonly filePath: string; readonly shard: RomShardName }[],
    role: ObserverRole,
    autoMount: boolean,
    releaseAfterRead: boolean,
    outHits: SubsystemCartridgeLookupHit[],
    maxHits = 0,
  ): void {
    const rootRomDir = this.getRomDir(subsystemId);
    if (sm && sm.volumeCount > 1 && path.resolve(volRomDir) === path.resolve(rootRomDir)) {
      const byVolDir = new Map<string, (typeof entries)[number][]>();
      for (const e of entries) {
        const slot = resolveVolumeSlotHint(sm, e.filePath);
        const relDir = sm.volumes[slot]?.relDir ?? sm.volumes[0]?.relDir ?? '.';
        const absVol = path.join(rootRomDir, relDir);
        let list = byVolDir.get(absVol);
        if (!list) {
          list = [];
          byVolDir.set(absVol, list);
        }
        list.push(e);
      }
      for (const [absVol, group] of byVolDir) {
        this.withDirReader(
          subsystemId,
          absVol,
          role,
          autoMount,
          (reader) => {
            for (const entry of group) {
              const card = reader.readCardByNuid(entry.nuid);
              if (!card) continue;
              outHits.push({
                subsystemId,
                nuid: entry.nuid,
                filePath: entry.filePath,
                shard: entry.shard,
                card,
              });
              if (maxHits > 0 && outHits.length >= maxHits) break;
            }
          },
          releaseAfterRead,
        );
        if (maxHits > 0 && outHits.length >= maxHits) break;
      }
      return;
    }
    this.withDirReader(
      subsystemId,
      volRomDir,
      role,
      autoMount,
      (reader) => {
        for (const entry of entries) {
          const card = reader.readCardByNuid(entry.nuid);
          if (!card) continue;
          outHits.push({
            subsystemId,
            nuid: entry.nuid,
            filePath: entry.filePath,
            shard: entry.shard,
            card,
          });
          if (maxHits > 0 && outHits.length >= maxHits) break;
        }
      },
      releaseAfterRead,
    );
  }

  private withDirReader<T>(
    subsystemId: string,
    volRomDir: string,
    role: ObserverRole,
    autoMount: boolean,
    fn: (reader: SealShardedRomReader) => T,
    releaseAfterRead = false,
  ): T {
    if (path.resolve(volRomDir) === path.resolve(this.getRomDir(subsystemId))) {
      return this.withRoleReader(subsystemId, role, autoMount, fn, releaseAfterRead);
    }
    this.statsRomOpens += 1;
    const volReader = new SealShardedRomReader(volRomDir, role, { nuidOnly: true });
    try {
      return fn(volReader);
    } finally {
      volReader.close();
    }
  }

  public readCardFromSubsystem(
    subsystemId: string,
    nuid: string,
    role: ObserverRole = 'creator',
    options?: { readonly autoMount?: boolean; readonly releaseAfterRead?: boolean },
  ): CoreCardRecord | null {
    const safeId = validateSubsystemId(subsystemId);
    const releaseAfterRead = Boolean(options?.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options?.autoMount !== false;
    return this.withRoleReader(
      safeId,
      role,
      autoMount,
      (reader) => reader.readCardByNuid(nuid),
      releaseAfterRead,
    );
  }

  public resolveRefInShelf(
    rawRef: string,
    options: ShelfResolveRefOptions = {},
  ): ShelfResolveRefResult {
    const trimmed = String(rawRef ?? '').trim();
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const maxCandidates = Math.max(1, Math.min(20, Math.trunc(options.maxCandidates ?? 8)));
    if (!trimmed) {
      return {
        hits: [],
        usedL0Index: false,
        indexStatus: 'UNINDEXED',
        answerLabel: 'UNINDEXED',
        canAssertAbsent: false,
        truncatedCartridges: [],
        openedCartridges: [],
        totalRoutedEntries: 0,
        hasMoreCandidates: false,
        matchedBy: 'none',
      };
    }

    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const useL0 = options.useL0Index !== false;
    const looksLikeNuid = trimmed.startsWith('ODIN-');
    const looksLikePath = trimmed.includes('/') || trimmed.includes('\\') || /\.[A-Za-z0-9]+$/.test(trimmed);
    const doubleColonIdx = trimmed.lastIndexOf('::');
    const subAnchorParts =
      doubleColonIdx > 0 && doubleColonIdx + 2 < trimmed.length
        ? {
            lhs: normalizeRelPath(trimmed.slice(0, doubleColonIdx)),
            rhs: trimmed.slice(doubleColonIdx + 2).trim(),
          }
        : null;

    const dedupeAndSortEntries = (entries: readonly ShelfL0RouteEntry[]): ShelfL0RouteEntry[] => {
      const seen = new Set<string>();
      const out: ShelfL0RouteEntry[] = [];
      for (const e of entries) {
        if (seen.has(e.nuid)) continue;
        seen.add(e.nuid);
        out.push(e);
      }
      out.sort(
        (a, b) => compareCodeUnit(a.nuid, b.nuid) || compareCodeUnit(a.subsystemId, b.subsystemId),
      );
      return out;
    };

    const finalizeFromL0 = (
      route: ShelfL0RouteResult,
      entries: readonly ShelfL0RouteEntry[],
      matchedBy: ShelfResolveRefResult['matchedBy'],
    ): ShelfResolveRefResult => {
      const sorted = dedupeAndSortEntries(entries);
      const limited = sorted.slice(0, maxCandidates);
      const { hits, openedCartridges } = this.materializeRoutedEntries(
        limited,
        role,
        autoMount,
        releaseAfterRead,
      );
      const answerLabel: ShelfL0AnswerLabel =
        hits.length > 0 ? 'Lid-routed, Box-confirmed' : route.answerLabel;
      return {
        hits,
        usedL0Index: true,
        indexStatus: route.indexStatus,
        answerLabel,
        canAssertAbsent: route.canAssertAbsent,
        truncatedCartridges: route.truncatedCartridges,
        openedCartridges,
        totalRoutedEntries: sorted.length,
        hasMoreCandidates: sorted.length > limited.length,
        matchedBy: hits.length > 0 ? matchedBy : 'none',
      };
    };

    if (useL0) {
      const reader = this.getFreshL0Reader(filterIds === null);
      if (reader) {
        if (looksLikeNuid) {
          const nuidRoute = this.routeInL0('nuid', trimmed, options);
          if (nuidRoute.usedL0Index && nuidRoute.entries.length > 0) {
            return finalizeFromL0(nuidRoute, nuidRoute.entries, 'nuid');
          }
        }
        if (looksLikePath && !subAnchorParts) {
          const fileRoute = this.routeInL0('file', normalizeRelPath(trimmed), options);
          if (fileRoute.usedL0Index && fileRoute.entries.length > 0) {
            return finalizeFromL0(fileRoute, fileRoute.entries, 'file_path');
          }
        }
        if (subAnchorParts && subAnchorParts.lhs && subAnchorParts.rhs) {
          const subRoute = this.routeInL0('symbol', subAnchorParts.rhs, options);
          if (subRoute.usedL0Index && subRoute.entries.length > 0) {
            const matched = subRoute.entries.filter((e) => {
              const fp = normalizeRelPath(e.filePath);
              return fp === subAnchorParts.lhs || fp.endsWith(`/${subAnchorParts.lhs}`);
            });
            if (matched.length > 0) {
              return finalizeFromL0(subRoute, matched, 'sub_anchor');
            }
          }
        }
        const symRoute = this.routeInL0('symbol', trimmed, options);
        if (symRoute.usedL0Index) {
          return finalizeFromL0(symRoute, symRoute.entries, 'symbol_exact');
        }
      }
    }

    // Fallback when L0 index is absent on disk (bounded to maxCandidates).
    if (looksLikeNuid) {
      const hit = this.lookupNuid(trimmed, { ...options, useL0Index: false });
      if (hit) {
        return {
          hits: [hit],
          usedL0Index: false,
          indexStatus: 'INDEXED',
          answerLabel: 'Lid-routed, Box-confirmed',
          canAssertAbsent: false,
          truncatedCartridges: [],
          openedCartridges: [hit.subsystemId],
          totalRoutedEntries: 1,
          hasMoreCandidates: false,
          matchedBy: 'nuid',
        };
      }
    }
    if (looksLikePath && !subAnchorParts) {
      const fileRes = this.queryFileWithHonesty(trimmed, {
        ...options,
        useL0Index: false,
        maxHits: maxCandidates,
      });
      const limited = fileRes.hits.slice(0, maxCandidates);
      if (limited.length > 0) {
        return {
          hits: limited,
          usedL0Index: false,
          indexStatus: fileRes.indexStatus,
          answerLabel: 'Lid-routed, Box-confirmed',
          canAssertAbsent: fileRes.canAssertAbsent,
          truncatedCartridges: fileRes.truncatedCartridges,
          openedCartridges: fileRes.openedCartridges,
          totalRoutedEntries: fileRes.hits.length,
          hasMoreCandidates: fileRes.hits.length > limited.length,
          matchedBy: 'file_path',
        };
      }
    }
    const symQuery = subAnchorParts ? subAnchorParts.rhs : trimmed;
    const symRes = this.querySymbolWithHonesty(symQuery, {
      ...options,
      useL0Index: false,
      ...(!subAnchorParts ? { maxHits: maxCandidates } : {}),
    });
    const filteredHits = subAnchorParts
      ? symRes.hits.filter((h) => {
          const fp = normalizeRelPath(h.filePath);
          return fp === subAnchorParts.lhs || fp.endsWith(`/${subAnchorParts.lhs}`);
        })
      : symRes.hits;
    const limitedSym = filteredHits.slice(0, maxCandidates);
    return {
      hits: limitedSym,
      usedL0Index: false,
      indexStatus: symRes.indexStatus,
      answerLabel: limitedSym.length > 0 ? 'Lid-routed, Box-confirmed' : symRes.answerLabel,
      canAssertAbsent: symRes.canAssertAbsent,
      truncatedCartridges: symRes.truncatedCartridges,
      openedCartridges: symRes.openedCartridges,
      totalRoutedEntries: filteredHits.length,
      hasMoreCandidates: filteredHits.length > limitedSym.length,
      matchedBy: limitedSym.length > 0 ? (subAnchorParts ? 'sub_anchor' : 'symbol_exact') : 'none',
    };
  }

  private routeInL0(
    kind: 'symbol' | 'file' | 'nuid',
    key: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): ShelfL0RouteResult {
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const role: ObserverRole = options.role ?? 'creator';
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const reader = this.getFreshL0Reader(filterIds === null);
    if (!reader) {
      return {
        usedL0Index: false,
        entries: [],
        indexStatus: 'UNINDEXED',
        truncatedCartridges: [],
        canAssertAbsent: false,
        answerLabel: 'UNINDEXED',
      };
    }

    const beforeReads = reader.blockReads;
    let rawEntries =
      kind === 'symbol'
        ? reader.lookupSymbol(key)
        : kind === 'file'
          ? reader.lookupFile(normalizeRelPath(key))
          : reader.lookupNuid(key);
    let redirectedFrom: string | undefined;
    if (kind === 'nuid' && rawEntries.length === 0) {
      const redir = reader.resolveRedirect(key);
      if (redir && redir.toNuid !== key) {
        const redirEntries = reader.lookupNuid(redir.toNuid);
        if (redirEntries.length > 0) {
          rawEntries = redirEntries;
          redirectedFrom = key;
        }
      }
    }
    this.statsL0BlockReads += reader.blockReads - beforeReads;

    const entries = rawEntries.filter(
      (e) => allowed.has(e.shard) && (!filterIds || filterIds.has(e.subsystemId)),
    );
    const inScopeMeta = filterIds
      ? reader.meta.cartridges.filter((c) => filterIds.has(c.subsystemId))
      : reader.meta.cartridges;
    const honesty = buildHonestySummary(inScopeMeta, entries.length);
    return {
      usedL0Index: true,
      entries,
      indexStatus: honesty.indexStatus,
      truncatedCartridges: honesty.truncatedCartridges,
      canAssertAbsent: honesty.canAssertAbsent,
      answerLabel: entries.length > 0 ? 'Lid-only (unconfirmed)' : honesty.answerLabel,
      ...(redirectedFrom ? { redirectedFrom } : {}),
    };
  }

  private routePrefixInL0(
    kind: 'symbol' | 'file',
    prefix: string,
    options: ShelfL0PrefixLookupOptions = {},
  ): ShelfL0PrefixRouteResult {
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const role: ObserverRole = options.role ?? 'creator';
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const maxPrefixHits = Math.max(1, Math.trunc(options.maxPrefixHits ?? DEFAULT_L0_MAX_PREFIX_HITS));
    const maxBlocksScanned = Math.max(
      1,
      Math.trunc(options.maxBlocksScanned ?? DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED),
    );
    const reader = this.getFreshL0Reader(filterIds === null);
    if (!reader) {
      return {
        usedL0Index: false,
        entries: [],
        matchedKeys: [],
        blocksScanned: 0,
        truncated: false,
        truncatedReason: null,
        maxPrefixHits,
        maxBlocksScanned,
        indexStatus: 'UNINDEXED',
        truncatedCartridges: [],
        canAssertAbsent: false,
        answerLabel: 'UNINDEXED',
      };
    }

    const normPrefix = kind === 'file' ? normalizeRelPath(prefix) : prefix;
    const beforeReads = reader.blockReads;
    const filterFn = (e: ShelfL0RouteEntry) =>
      allowed.has(e.shard) && (!filterIds || filterIds.has(e.subsystemId));
    const prefixRes =
      kind === 'symbol'
        ? reader.lookupSymbolPrefix(normPrefix, {
            maxPrefixHits,
            maxBlocksScanned,
            filter: filterFn,
          })
        : reader.lookupFilePrefix(normPrefix, {
            maxPrefixHits,
            maxBlocksScanned,
            filter: filterFn,
          });
    this.statsL0BlockReads += reader.blockReads - beforeReads;

    const inScopeMeta = filterIds
      ? reader.meta.cartridges.filter((c) => filterIds.has(c.subsystemId))
      : reader.meta.cartridges;
    const honesty = buildHonestySummary(inScopeMeta, prefixRes.entries.length);
    return {
      usedL0Index: true,
      entries: prefixRes.entries,
      matchedKeys: prefixRes.matchedKeys,
      blocksScanned: prefixRes.blocksScanned,
      truncated: prefixRes.truncated,
      truncatedReason: prefixRes.truncatedReason,
      maxPrefixHits,
      maxBlocksScanned,
      indexStatus: honesty.indexStatus,
      truncatedCartridges: honesty.truncatedCartridges,
      canAssertAbsent: prefixRes.truncated ? false : honesty.canAssertAbsent,
      answerLabel:
        prefixRes.entries.length > 0 ? 'Lid-only (unconfirmed)' : honesty.answerLabel,
    };
  }

  public routeSymbolPrefixInL0(
    prefix: string,
    options: ShelfL0PrefixLookupOptions = {},
  ): ShelfL0PrefixRouteResult {
    return this.routePrefixInL0('symbol', prefix, options);
  }

  public routeFilePrefixInL0(
    prefix: string,
    options: ShelfL0PrefixLookupOptions = {},
  ): ShelfL0PrefixRouteResult {
    return this.routePrefixInL0('file', prefix, options);
  }

  public querySymbolPrefixWithHonesty(
    prefix: string,
    options: ShelfL0PrefixLookupOptions = {},
  ): SubsystemCartridgePrefixLookupResult {
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const useL0 = options.useL0Index !== false;
    const maxPrefixHits = Math.max(1, Math.trunc(options.maxPrefixHits ?? DEFAULT_L0_MAX_PREFIX_HITS));
    const maxBlocksScanned = Math.max(
      1,
      Math.trunc(options.maxBlocksScanned ?? DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED),
    );
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    if (useL0) {
      const route = this.routePrefixInL0('symbol', prefix, options);
      if (route.usedL0Index) {
        const { hits, openedCartridges } = this.materializeRoutedEntries(
          route.entries,
          role,
          autoMount,
          releaseAfterRead,
        );
        const answerLabel: ShelfL0AnswerLabel =
          hits.length > 0 ? 'Lid-routed, Box-confirmed' : route.answerLabel;
        return {
          hits,
          matchedKeys: route.matchedKeys,
          blocksScanned: route.blocksScanned,
          truncated: route.truncated,
          truncatedReason: route.truncatedReason,
          maxPrefixHits: route.maxPrefixHits,
          maxBlocksScanned: route.maxBlocksScanned,
          usedL0Index: true,
          indexStatus: route.indexStatus,
          answerLabel,
          canAssertAbsent: route.canAssertAbsent,
          truncatedCartridges: route.truncatedCartridges,
          openedCartridges,
          catalogsLoaded: 0,
        };
      }
    }

    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const hits: SubsystemCartridgeLookupHit[] = [];
    const matchedKeySet = new Set<string>();
    const openedCartridges: string[] = [];
    const inScopeMeta: Array<{
      subsystemId: string;
      indexStatus?: ShelfL0IndexStatus;
      symbolsTruncated?: boolean;
      consumedKsymsTruncated?: boolean;
    }> = [];
    let truncated = false;
    let truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null = null;

    const catalogsLoaded = this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      inScopeMeta.push(cat);
      const rootRomDir = this.getRomDir(cat.subsystemId);
      const smPath = path.join(rootRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(rootRomDir) : null;
      forEachVolumeCatalog(rootRomDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
        const keys = Object.keys(volCat.symbols).filter((k) => k.startsWith(prefix)).sort(compareCodeUnit);
        if (keys.length === 0) return;
        const toRead: SubsystemCartridgeSymbolEntry[] = [];
        for (const k of keys) {
          const entries = volCat.symbols[k] ?? [];
          for (const e of entries) {
            if (!allowed.has(e.shard)) continue;
            if (hits.length + toRead.length >= maxPrefixHits) {
              truncated = true;
              truncatedReason = 'MAX_PREFIX_HITS';
              break;
            }
            toRead.push(e);
            matchedKeySet.add(k);
          }
          if (truncated) break;
        }
        if (toRead.length > 0) {
          if (!openedCartridges.includes(cat.subsystemId)) openedCartridges.push(cat.subsystemId);
          this.readEntriesAcrossVolumeDir(
            cat.subsystemId,
            volRomDir,
            sm,
            toRead,
            role,
            autoMount,
            releaseAfterRead,
            hits,
            0,
          );
        }
        if (truncated) return false;
      });
      if (truncated) return false;
    }, filterIds);

    const honesty = buildHonestySummary(inScopeMeta, hits.length);
    return {
      hits,
      matchedKeys: Array.from(matchedKeySet).sort(compareCodeUnit),
      blocksScanned: 0,
      truncated,
      truncatedReason,
      maxPrefixHits,
      maxBlocksScanned,
      usedL0Index: false,
      indexStatus: honesty.indexStatus,
      answerLabel: honesty.answerLabel,
      canAssertAbsent: truncated ? false : honesty.canAssertAbsent,
      truncatedCartridges: honesty.truncatedCartridges,
      openedCartridges,
      catalogsLoaded,
    };
  }

  public queryFilePrefixWithHonesty(
    prefix: string,
    options: ShelfL0PrefixLookupOptions = {},
  ): SubsystemCartridgePrefixLookupResult {
    const normPrefix = normalizeRelPath(prefix);
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const useL0 = options.useL0Index !== false;
    const maxPrefixHits = Math.max(1, Math.trunc(options.maxPrefixHits ?? DEFAULT_L0_MAX_PREFIX_HITS));
    const maxBlocksScanned = Math.max(
      1,
      Math.trunc(options.maxBlocksScanned ?? DEFAULT_L0_MAX_PREFIX_BLOCKS_SCANNED),
    );
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    if (useL0) {
      const route = this.routePrefixInL0('file', normPrefix, options);
      if (route.usedL0Index) {
        const { hits, openedCartridges } = this.materializeRoutedEntries(
          route.entries,
          role,
          autoMount,
          releaseAfterRead,
        );
        const answerLabel: ShelfL0AnswerLabel =
          hits.length > 0 ? 'Lid-routed, Box-confirmed' : route.answerLabel;
        return {
          hits,
          matchedKeys: route.matchedKeys,
          blocksScanned: route.blocksScanned,
          truncated: route.truncated,
          truncatedReason: route.truncatedReason,
          maxPrefixHits: route.maxPrefixHits,
          maxBlocksScanned: route.maxBlocksScanned,
          usedL0Index: true,
          indexStatus: route.indexStatus,
          answerLabel,
          canAssertAbsent: route.canAssertAbsent,
          truncatedCartridges: route.truncatedCartridges,
          openedCartridges,
          catalogsLoaded: 0,
        };
      }
    }

    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const hits: SubsystemCartridgeLookupHit[] = [];
    const matchedKeySet = new Set<string>();
    const openedCartridges: string[] = [];
    const inScopeMeta: Array<{
      subsystemId: string;
      indexStatus?: ShelfL0IndexStatus;
      symbolsTruncated?: boolean;
      consumedKsymsTruncated?: boolean;
    }> = [];
    let truncated = false;
    let truncatedReason: 'MAX_PREFIX_HITS' | 'MAX_BLOCKS_SCANNED' | null = null;

    const catalogsLoaded = this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      inScopeMeta.push(cat);
      const rootRomDir = this.getRomDir(cat.subsystemId);
      const smPath = path.join(rootRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(rootRomDir) : null;
      forEachVolumeCatalog(rootRomDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
        const toRead: SubsystemCartridgeFileEntry[] = [];
        for (const f of volCat.files) {
          if (!allowed.has(f.shard) || !f.filePath.startsWith(normPrefix)) continue;
          if (hits.length + toRead.length >= maxPrefixHits) {
            truncated = true;
            truncatedReason = 'MAX_PREFIX_HITS';
            break;
          }
          toRead.push(f);
          matchedKeySet.add(f.filePath);
        }
        if (toRead.length > 0) {
          if (!openedCartridges.includes(cat.subsystemId)) openedCartridges.push(cat.subsystemId);
          this.readEntriesAcrossVolumeDir(
            cat.subsystemId,
            volRomDir,
            sm,
            toRead,
            role,
            autoMount,
            releaseAfterRead,
            hits,
            0,
          );
        }
        if (truncated) return false;
      });
      if (truncated) return false;
    }, filterIds);

    const honesty = buildHonestySummary(inScopeMeta, hits.length);
    return {
      hits,
      matchedKeys: Array.from(matchedKeySet).sort(compareCodeUnit),
      blocksScanned: 0,
      truncated,
      truncatedReason,
      maxPrefixHits,
      maxBlocksScanned,
      usedL0Index: false,
      indexStatus: honesty.indexStatus,
      answerLabel: honesty.answerLabel,
      canAssertAbsent: truncated ? false : honesty.canAssertAbsent,
      truncatedCartridges: honesty.truncatedCartridges,
      openedCartridges,
      catalogsLoaded,
    };
  }

  public resolveRoutingHeader(
    ref: SlotRoutingHeader,
    options: SubsystemCartridgeLookupOptions = {},
  ): ShelfRoutingHeaderResolveResult {
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    this.statsSlotHintLookups += 1;

    // Fast path: try advisory slotHint directly when subsystemId is provided.
    if (ref.subsystemId) {
      const safeId = validateSubsystemId(ref.subsystemId);
      const baseRomDir = this.getRomDir(safeId);
      const smPath = path.join(baseRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(baseRomDir) : null;
      if (sm && sm.volumeCount > 1) {
        const volEntry = sm.volumes[ref.slotHint];
        if (volEntry && volEntry.volumeIndex === ref.slotHint) {
          const volRomDir = path.join(baseRomDir, volEntry.relDir);
          this.statsRomOpens += 1;
          const volReader = new SealShardedRomReader(volRomDir, role, { nuidOnly: true });
          try {
            const card = volReader.readCardByNuid(ref.stableNuid);
            if (card) {
              return {
                hit: {
                  subsystemId: safeId,
                  nuid: ref.stableNuid,
                  filePath: ref.filePath ?? normalizeRelPath(String(card.fields?.file_path ?? '')),
                  shard: ref.shard ?? classifyCardRomShard(card),
                  card,
                },
                slotHintHit: true,
                slotHintMiss: false,
                redirected: false,
                resolvedSlotHint: ref.slotHint,
                diagnostics: this.getSlotHintDiagnostics(),
              };
            }
          } finally {
            volReader.close();
          }
        }
      } else if (ref.slotHint === 0 && fs.existsSync(path.join(baseRomDir, 'manifest.json'))) {
        const card = this.readCardFromSubsystem(safeId, ref.stableNuid, role, {
          autoMount,
          releaseAfterRead,
        });
        if (card) {
          return {
            hit: {
              subsystemId: safeId,
              nuid: ref.stableNuid,
              filePath: ref.filePath ?? normalizeRelPath(String(card.fields?.file_path ?? '')),
              shard: ref.shard ?? classifyCardRomShard(card),
              card,
            },
            slotHintHit: true,
            slotHintMiss: false,
            redirected: false,
            resolvedSlotHint: 0,
            diagnostics: this.getSlotHintDiagnostics(),
          };
        }
      }
    }

    // Stale slotHint miss -> emit SLOT_HINT_MISS and fall back once to L0 sparse directory.
    this.statsSlotHintMisses += 1;
    const route = this.routeInL0('nuid', ref.stableNuid, options);
    if (route.usedL0Index && route.entries.length > 0) {
      const { hits } = this.materializeRoutedEntries(
        route.entries.slice(0, 1),
        role,
        autoMount,
        releaseAfterRead,
      );
      const hit = hits[0] ?? null;
      return {
        hit,
        slotHintHit: false,
        slotHintMiss: true,
        redirected: Boolean(route.redirectedFrom),
        ...(route.redirectedFrom ? { redirectedFrom: route.redirectedFrom } : {}),
        resolvedSlotHint: route.entries[0]?.slotHint ?? -1,
        diagnostics: this.getSlotHintDiagnostics(),
      };
    }

    return {
      hit: null,
      slotHintHit: false,
      slotHintMiss: true,
      redirected: false,
      resolvedSlotHint: -1,
      diagnostics: this.getSlotHintDiagnostics(),
    };
  }

  public compactL0Index(
    options: {
      readonly retentionGenerations?: number;
      readonly outPath?: string;
      readonly blockTargetBytes?: number;
      readonly blockMaxKeys?: number;
      readonly liveReferencedFromNuids?: ReadonlySet<string>;
    } = {},
  ): ShelfCompactionReport {
    const slotHintMissesBefore = this.statsSlotHintMisses;
    const retentionGenerations = Math.max(
      1,
      Math.trunc(options.retentionGenerations ?? DEFAULT_TOMBSTONE_RETENTION_GENERATIONS),
    );
    const liveRefs = options.liveReferencedFromNuids ?? new Set<string>();
    const discovered = discoverCartridgeDirs(this.cartridgesDir);
    let tombstonesRetained = 0;
    let tombstonesPruned = 0;

    for (let i = 0; i < discovered.length; i += 1) {
      const d = discovered[i];
      const smPath = path.join(d.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      if (!fs.existsSync(smPath)) continue;
      const sm = loadCartridgeStackManifest(d.romDir);
      if (!sm || !sm.redirects || sm.redirects.length === 0) continue;
      const currentGen = sm.generation ?? 0;
      const compacted = compactRenameTombstones(sm.redirects, currentGen, liveRefs, {
        retentionGenerations,
      });
      tombstonesRetained += compacted.retainedCount;
      tombstonesPruned += compacted.prunedCount;
      if (compacted.prunedCount > 0) {
        const nextManifest: CartridgeStackManifest = {
          ...sm,
          redirects: compacted.retained,
        };
        writeJsonCompactAtomic(smPath, nextManifest);
      }
    }

    const l0Report = this.buildL0Index({
      ...(options.outPath ? { outPath: options.outPath } : {}),
      ...(options.blockTargetBytes !== undefined ? { blockTargetBytes: options.blockTargetBytes } : {}),
      ...(options.blockMaxKeys !== undefined ? { blockMaxKeys: options.blockMaxKeys } : {}),
    });
    this.statsSlotHintLookups = 0;
    this.statsSlotHintMisses = 0;

    return {
      ok: true,
      l0Report,
      tombstonesRetained,
      tombstonesPruned,
      slotHintMissesBefore,
      slotHintMissesAfter: 0,
      diagnostics: this.getSlotHintDiagnostics(),
    };
  }

  public routeSymbolInL0(
    symbolName: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): ShelfL0RouteResult {
    return this.routeInL0('symbol', symbolName, options);
  }

  public routeFileInL0(
    relPath: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): ShelfL0RouteResult {
    return this.routeInL0('file', relPath, options);
  }

  public routeNuidInL0(
    nuid: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): ShelfL0RouteResult {
    return this.routeInL0('nuid', nuid, options);
  }

  private materializeRoutedEntries(
    entries: readonly ShelfL0RouteEntry[],
    role: ObserverRole,
    autoMount: boolean,
    releaseAfterRead = false,
  ): { hits: SubsystemCartridgeLookupHit[]; openedCartridges: string[] } {
    const grouped = new Map<string, ShelfL0RouteEntry[]>();
    for (const e of entries) {
      let list = grouped.get(e.subsystemId);
      if (!list) {
        list = [];
        grouped.set(e.subsystemId, list);
      }
      list.push(e);
    }
    const findVolumeRelDirForFile = (
      romDir: string,
      filePath: string,
    ): string | null => {
      const smPath = path.join(romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      if (!fs.existsSync(smPath)) return null;
      const sm = loadCartridgeStackManifest(romDir);
      if (!sm || sm.volumeCount <= 1 || sm.volumes.length <= 1) return null;
      const norm = normalizeRelPath(filePath);
      let lo = 0;
      let hi = sm.volumes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const v = sm.volumes[mid];
        if (v.firstFilePath && compareCodeUnit(norm, v.firstFilePath) < 0) {
          hi = mid - 1;
        } else if (v.lastFilePath && compareCodeUnit(norm, v.lastFilePath) > 0) {
          lo = mid + 1;
        } else {
          return v.relDir;
        }
      }
      return null;
    };

    const hits: SubsystemCartridgeLookupHit[] = [];
    const openedCartridges = Array.from(grouped.keys()).sort(compareCodeUnit);
    for (const subId of openedCartridges) {
      const subEntries = grouped.get(subId)!;
      const baseRomDir = this.getRomDir(subId);
      const smPath = path.join(baseRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(baseRomDir) : null;
      if (sm && sm.volumeCount > 1) {
        const byVol = new Map<string, ShelfL0RouteEntry[]>();
        for (const entry of subEntries) {
          const hintedVol =
            entry.slotHint >= 0 && entry.slotHint < sm.volumes.length
              ? sm.volumes[entry.slotHint]
              : undefined;
          const volRel =
            hintedVol?.relDir ??
            findVolumeRelDirForFile(baseRomDir, entry.filePath) ??
            sm.volumes[0]?.relDir ??
            '.';
          const list = byVol.get(volRel);
          if (list) list.push(entry);
          else byVol.set(volRel, [entry]);
        }
        const missedEntries: ShelfL0RouteEntry[] = [];
        for (const [volRel, volEntries] of byVol) {
          const volRomDir = path.join(baseRomDir, volRel);
          this.statsRomOpens += 1;
          const volReader = new SealShardedRomReader(volRomDir, role, { nuidOnly: true });
          try {
            for (const entry of volEntries) {
              this.statsSlotHintLookups += 1;
              const card = volReader.readCardByNuid(entry.nuid);
              if (!card) {
                this.statsSlotHintMisses += 1;
                missedEntries.push(entry);
                continue;
              }
              hits.push({
                subsystemId: subId,
                nuid: entry.nuid,
                filePath: entry.filePath,
                shard: entry.shard,
                card,
              });
            }
          } finally {
            volReader.close();
          }
        }
        // Fallback once by binary-searching volumes by filePath for any stale slotHint misses.
        for (let m = 0; m < missedEntries.length; m += 1) {
          const entry = missedEntries[m];
          const fallbackRel = findVolumeRelDirForFile(baseRomDir, entry.filePath);
          const candidateRels = fallbackRel
            ? [fallbackRel, ...sm.volumes.map((v) => v.relDir).filter((r) => r !== fallbackRel)]
            : sm.volumes.map((v) => v.relDir);
          for (let c = 0; c < candidateRels.length; c += 1) {
            const rel = candidateRels[c];
            if (byVol.has(rel) && byVol.get(rel)!.includes(entry)) continue;
            this.statsRomOpens += 1;
            const fbReader = new SealShardedRomReader(path.join(baseRomDir, rel), role, { nuidOnly: true });
            let foundCard: CoreCardRecord | null = null;
            try {
              foundCard = fbReader.readCardByNuid(entry.nuid);
            } finally {
              fbReader.close();
            }
            if (foundCard) {
              hits.push({
                subsystemId: subId,
                nuid: entry.nuid,
                filePath: entry.filePath,
                shard: entry.shard,
                card: foundCard,
              });
              break;
            }
          }
        }
        continue;
      }
      this.withRoleReader(
        subId,
        role,
        autoMount,
        (reader) => {
          for (const entry of subEntries) {
            const card = reader.readCardByNuid(entry.nuid);
            if (!card) continue;
            hits.push({
              subsystemId: subId,
              nuid: entry.nuid,
              filePath: entry.filePath,
              shard: entry.shard,
              card,
            });
          }
        },
        releaseAfterRead,
      );
    }
    return { hits, openedCartridges };
  }

  public querySymbolWithHonesty(
    symbolName: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): SubsystemCartridgeLookupResult {
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const useL0 = options.useL0Index !== false;
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    if (useL0) {
      const route = this.routeInL0('symbol', symbolName, options);
      if (route.usedL0Index) {
        const { hits, openedCartridges } = this.materializeRoutedEntries(
          route.entries,
          role,
          autoMount,
          releaseAfterRead,
        );
        const answerLabel: ShelfL0AnswerLabel =
          hits.length > 0 ? 'Lid-routed, Box-confirmed' : route.answerLabel;
        return {
          hits,
          usedL0Index: true,
          indexStatus: route.indexStatus,
          answerLabel,
          canAssertAbsent: route.canAssertAbsent,
          truncatedCartridges: route.truncatedCartridges,
          openedCartridges,
          catalogsLoaded: 0,
        };
      }
    }

    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const hits: SubsystemCartridgeLookupHit[] = [];
    const openedCartridges: string[] = [];
    const inScopeMeta: Array<{
      subsystemId: string;
      indexStatus?: ShelfL0IndexStatus;
      symbolsTruncated?: boolean;
      consumedKsymsTruncated?: boolean;
    }> = [];

    const maxHits =
      options.maxHits !== undefined && options.maxHits > 0 ? Math.trunc(options.maxHits) : 0;
    const catalogsLoaded = this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      inScopeMeta.push(cat);
      const rootRomDir = this.getRomDir(cat.subsystemId);
      const smPath = path.join(rootRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(rootRomDir) : null;
      forEachVolumeCatalog(rootRomDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
        const entries = Object.prototype.hasOwnProperty.call(volCat.symbols, symbolName)
          ? volCat.symbols[symbolName]
          : undefined;
        if (!entries || entries.length === 0) return;
        const visibleEntries = entries.filter((e) => allowed.has(e.shard));
        if (visibleEntries.length === 0) return;
        const remaining = maxHits > 0 ? Math.max(0, maxHits - hits.length) : visibleEntries.length;
        if (remaining === 0) return false;
        const toRead = remaining < visibleEntries.length ? visibleEntries.slice(0, remaining) : visibleEntries;

        if (!openedCartridges.includes(cat.subsystemId)) openedCartridges.push(cat.subsystemId);
        this.readEntriesAcrossVolumeDir(
          cat.subsystemId,
          volRomDir,
          sm,
          toRead,
          role,
          autoMount,
          releaseAfterRead,
          hits,
          maxHits,
        );
        if (maxHits > 0 && hits.length >= maxHits) return false;
      });
      if (maxHits > 0 && hits.length >= maxHits) return false;
    }, filterIds);

    const honesty = buildHonestySummary(inScopeMeta, hits.length);
    return {
      hits,
      usedL0Index: false,
      indexStatus: honesty.indexStatus,
      answerLabel: honesty.answerLabel,
      canAssertAbsent: honesty.canAssertAbsent,
      truncatedCartridges: honesty.truncatedCartridges,
      openedCartridges,
      catalogsLoaded,
    };
  }

  public queryFileWithHonesty(
    relPath: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): SubsystemCartridgeLookupResult {
    const norm = normalizeRelPath(relPath);
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const useL0 = options.useL0Index !== false;
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    if (useL0) {
      const route = this.routeInL0('file', norm, options);
      if (route.usedL0Index) {
        const { hits, openedCartridges } = this.materializeRoutedEntries(
          route.entries,
          role,
          autoMount,
          releaseAfterRead,
        );
        const answerLabel: ShelfL0AnswerLabel =
          hits.length > 0 ? 'Lid-routed, Box-confirmed' : route.answerLabel;
        return {
          hits,
          usedL0Index: true,
          indexStatus: route.indexStatus,
          answerLabel,
          canAssertAbsent: route.canAssertAbsent,
          truncatedCartridges: route.truncatedCartridges,
          openedCartridges,
          catalogsLoaded: 0,
        };
      }
    }

    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const hits: SubsystemCartridgeLookupHit[] = [];
    const openedCartridges: string[] = [];
    const inScopeMeta: Array<{
      subsystemId: string;
      indexStatus?: ShelfL0IndexStatus;
      symbolsTruncated?: boolean;
      consumedKsymsTruncated?: boolean;
    }> = [];

    const maxHits =
      options.maxHits !== undefined && options.maxHits > 0 ? Math.trunc(options.maxHits) : 0;
    const catalogsLoaded = this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      inScopeMeta.push(cat);
      const rootRomDir = this.getRomDir(cat.subsystemId);
      const smPath = path.join(rootRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(rootRomDir) : null;
      forEachVolumeCatalog(rootRomDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
        const visibleEntries = volCat.files.filter((e) => e.filePath === norm && allowed.has(e.shard));
        if (visibleEntries.length === 0) return;
        const remaining = maxHits > 0 ? Math.max(0, maxHits - hits.length) : visibleEntries.length;
        if (remaining === 0) return false;
        const toRead = remaining < visibleEntries.length ? visibleEntries.slice(0, remaining) : visibleEntries;

        if (!openedCartridges.includes(cat.subsystemId)) openedCartridges.push(cat.subsystemId);
        this.readEntriesAcrossVolumeDir(
          cat.subsystemId,
          volRomDir,
          sm,
          toRead,
          role,
          autoMount,
          releaseAfterRead,
          hits,
          maxHits,
        );
        if (maxHits > 0 && hits.length >= maxHits) return false;
      });
      if (maxHits > 0 && hits.length >= maxHits) return false;
    }, filterIds);

    const honesty = buildHonestySummary(inScopeMeta, hits.length);
    return {
      hits,
      usedL0Index: false,
      indexStatus: honesty.indexStatus,
      answerLabel: honesty.answerLabel,
      canAssertAbsent: honesty.canAssertAbsent,
      truncatedCartridges: honesty.truncatedCartridges,
      openedCartridges,
      catalogsLoaded,
    };
  }

  public lookupNuid(
    nuid: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): SubsystemCartridgeLookupHit | null {
    const role: ObserverRole = options.role ?? 'creator';
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = releaseAfterRead ? false : options.autoMount !== false;
    const useL0 = options.useL0Index !== false;
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    if (useL0) {
      const route = this.routeInL0('nuid', nuid, options);
      if (route.usedL0Index) {
        const { hits } = this.materializeRoutedEntries(
          route.entries,
          role,
          autoMount,
          releaseAfterRead,
        );
        return hits[0] ?? null;
      }
    }

    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    let found: SubsystemCartridgeLookupHit | null = null;
    this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      const rootRomDir = this.getRomDir(cat.subsystemId);
      const smPath = path.join(rootRomDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(rootRomDir) : null;
      forEachVolumeCatalog(rootRomDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
        for (const f of volCat.files) {
          if (f.nuid === nuid && allowed.has(f.shard)) {
            this.withDirReader(
              cat.subsystemId,
              volRomDir,
              role,
              autoMount,
              (reader) => {
                const card = reader.readCardByNuid(f.nuid);
                if (card) {
                  found = {
                    subsystemId: cat.subsystemId,
                    nuid: f.nuid,
                    filePath: f.filePath,
                    shard: f.shard,
                    card,
                  };
                }
              },
              releaseAfterRead,
            );
            if (found) return false;
          }
        }
        for (const symName of Object.keys(volCat.symbols)) {
          const list = volCat.symbols[symName];
          if (!Array.isArray(list)) continue;
          for (const entry of list) {
            if (entry.nuid === nuid && allowed.has(entry.shard)) {
              this.withDirReader(
                cat.subsystemId,
                volRomDir,
                role,
                autoMount,
                (reader) => {
                  const card = reader.readCardByNuid(entry.nuid);
                  if (card) {
                    found = {
                      subsystemId: cat.subsystemId,
                      nuid: entry.nuid,
                      filePath: entry.filePath,
                      shard: entry.shard,
                      card,
                    };
                  }
                },
                releaseAfterRead,
              );
              if (found) return false;
            }
          }
        }
        return true;
      });
      if (found) return false;
      return true;
    }, filterIds);
    return found;
  }

  public lookupSymbol(
    symbolName: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): SubsystemCartridgeLookupHit[] {
    return [...this.querySymbolWithHonesty(symbolName, options).hits];
  }

  public lookupFile(
    relPath: string,
    options: SubsystemCartridgeLookupOptions = {},
  ): SubsystemCartridgeLookupHit[] {
    return [...this.queryFileWithHonesty(relPath, options).hits];
  }

  public hydrateWorkingSet(
    subsystemId: string,
    world: CoreWorldState,
    options: {
      readonly role?: ObserverRole;
      readonly maxCards?: number;
      readonly filePaths?: readonly string[];
      readonly symbolNames?: readonly string[];
    } = {},
  ): {
    readonly subsystemId: string;
    readonly hydratedCount: number;
    readonly skippedByBudget: number;
    readonly tag: string;
  } {
    const safeId = validateSubsystemId(subsystemId);
    const role: ObserverRole = options.role ?? 'creator';
    const maxCards = Math.max(1, Math.trunc(options.maxCards ?? 256));
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const romDir = this.getRomDir(safeId);
    const cat = loadSubsystemCartridgeCatalog(romDir);
    if (!cat) {
      throw new Error(`Subsystem cartridge catalog not found: ${romDir}`);
    }

    const tag = `cartridge:${safeId}`;
    const candidateItems: Array<{ nuid: string; volRomDir: string }> = [];
    const seen = new Set<string>();
    const addCandidate = (nuid: string, volRomDir: string): void => {
      if (seen.has(nuid)) return;
      seen.add(nuid);
      candidateItems.push({ nuid, volRomDir });
    };

    const hasFileFilter = Array.isArray(options.filePaths) && options.filePaths.length > 0;
    const hasSymFilter = Array.isArray(options.symbolNames) && options.symbolNames.length > 0;
    const wantedFiles = hasFileFilter ? new Set(options.filePaths!.map((p) => normalizeRelPath(p))) : null;
    const smPath = path.join(romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(romDir) : null;

    forEachVolumeCatalog(romDir, cat, sm, (volCat, _vi, _vRel, volRomDir) => {
      if (wantedFiles) {
        for (const f of volCat.files) {
          if (allowed.has(f.shard) && wantedFiles.has(f.filePath)) addCandidate(f.nuid, volRomDir);
        }
      }
      if (hasSymFilter) {
        for (const symName of options.symbolNames!) {
          const list = Object.prototype.hasOwnProperty.call(volCat.symbols, symName)
            ? volCat.symbols[symName]
            : undefined;
          if (!list) continue;
          for (const entry of list) {
            if (allowed.has(entry.shard)) addCandidate(entry.nuid, volRomDir);
          }
        }
      }
      if (!hasFileFilter && !hasSymFilter) {
        for (const f of volCat.files) {
          if (allowed.has(f.shard)) addCandidate(f.nuid, volRomDir);
        }
        for (const key of Object.keys(volCat.symbols)) {
          for (const entry of volCat.symbols[key]) {
            if (allowed.has(entry.shard)) addCandidate(entry.nuid, volRomDir);
          }
        }
      }
    });

    const toLoad = candidateItems.slice(0, maxCards);
    const skippedByBudget = Math.max(0, candidateItems.length - toLoad.length);
    let hydratedCount = 0;

    const byDir = new Map<string, string[]>();
    for (const item of toLoad) {
      let list = byDir.get(item.volRomDir);
      if (!list) {
        list = [];
        byDir.set(item.volRomDir, list);
      }
      list.push(item.nuid);
    }
    for (const [volRomDir, nuids] of byDir) {
      this.withDirReader(safeId, volRomDir, role, true, (reader) => {
        for (const nuid of nuids) {
          const card = reader.readCardByNuid(nuid);
          if (!card) continue;
          const tags = Array.isArray(card.tags) ? [...card.tags] : [];
          if (!tags.includes(tag)) tags.push(tag);
          world.cards.set(card.nuid, { ...card, tags });
          hydratedCount += 1;
        }
      });
    }

    return { subsystemId: safeId, hydratedCount, skippedByBudget, tag };
  }

  public evictSubsystem(
    subsystemId: string,
    world: CoreWorldState,
  ): { readonly subsystemId: string; readonly evictedCount: number } {
    const safeId = validateSubsystemId(subsystemId);
    const tag = `cartridge:${safeId}`;
    const evictedNuids = new Set<string>();
    for (const [nuid, card] of world.cards.entries()) {
      if (card && Array.isArray(card.tags) && card.tags.includes(tag)) {
        evictedNuids.add(nuid);
      }
    }
    for (const nuid of evictedNuids) {
      world.cards.delete(nuid);
    }
    if (evictedNuids.size > 0 && world.links.length > 0) {
      let writeIdx = 0;
      for (let i = 0; i < world.links.length; i += 1) {
        const l = world.links[i];
        if (!l || evictedNuids.has(l.sourceNuid) || evictedNuids.has(l.targetNuid)) continue;
        world.links[writeIdx] = l;
        writeIdx += 1;
      }
      world.links.length = writeIdx;
    }
    this.unmount(safeId);
    return { subsystemId: safeId, evictedCount: evictedNuids.size };
  }

  public hasCallLinkIndex(subsystemId: string): boolean {
    const safeId = validateSubsystemId(subsystemId);
    const romDir = this.getRomDir(safeId);
    return (
      fs.existsSync(path.join(romDir, CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME)) ||
      fs.existsSync(path.join(romDir, CARTRIDGE_CALL_LINKS_GUILD_FILENAME)) ||
      fs.existsSync(path.join(romDir, CARTRIDGE_CALL_LINKS_SECRET_FILENAME))
    );
  }

  public queryCallLinksForNuid(
    subsystemId: string,
    nuid: string,
    options: {
      readonly role?: ObserverRole;
      readonly directionMode?: 'both' | 'incoming' | 'outgoing';
      readonly limit?: number;
    } = {},
  ): { readonly links: readonly CartridgeCallLinkEntry[]; readonly hasCallLinkIndex: boolean } {
    const safeId = validateSubsystemId(subsystemId);
    const role: ObserverRole = options.role ?? 'creator';
    const dirMode = options.directionMode ?? 'both';
    const limit = Math.max(1, Math.min(200, Math.trunc(options.limit ?? 50)));
    if (!this.hasCallLinkIndex(safeId)) {
      return { links: [], hasCallLinkIndex: false };
    }
    const romDir = this.getRomDir(safeId);
    const allowedShards = allowedShardsForRole(role);
    const out: CartridgeCallLinkEntry[] = [];
    for (const shard of allowedShards) {
      const filePath = path.join(romDir, callLinksFilenameForShard(shard));
      if (!fs.existsSync(filePath)) continue;
      forEachJsonlLineChunked(filePath, (line) => {
        if (out.length >= limit) return;
        let tuple: unknown;
        try {
          tuple = JSON.parse(line);
        } catch {
          return;
        }
        if (!Array.isArray(tuple) || tuple.length < 3) return;
        if (tuple[2] !== 'calls' && tuple[2] !== 'tests') return;
        const src = String(tuple[0] ?? '');
        const tgt = String(tuple[1] ?? '');
        const rel = tuple[2] === 'tests' ? 'tests' : 'calls';
        const matchOut = (dirMode === 'both' || dirMode === 'outgoing') && src === nuid;
        const matchIn = (dirMode === 'both' || dirMode === 'incoming') && tgt === nuid;
        if (!matchOut && !matchIn) return;
        const guards =
          Array.isArray(tuple[3]) && tuple[3].length > 0
            ? tuple[3].filter((g): g is string => typeof g === 'string').sort(compareCodeUnit)
            : undefined;
        out.push({
          sourceNuid: src,
          targetNuid: tgt,
          relationshipType: rel,
          shard,
          subsystemId: safeId,
          ...(guards ? { configGuards: guards } : {}),
          confirmation: 'Box-confirmed',
        });
      });
      if (out.length >= limit) break;
    }
    out.sort(
      (a, b) =>
        compareCodeUnit(a.sourceNuid, b.sourceNuid) ||
        compareCodeUnit(a.targetNuid, b.targetNuid) ||
        compareCodeUnit(a.relationshipType, b.relationshipType),
    );
    return { links: out.slice(0, limit), hasCallLinkIndex: true };
  }

  public queryCallers(
    targetRefOrSymbol: string,
    options: {
      readonly role?: ObserverRole;
      readonly subsystemIds?: readonly string[];
      readonly limit?: number;
      readonly useL0Index?: boolean;
      readonly allowCallsPreviewFallback?: boolean;
      readonly releaseAfterRead?: boolean;
    } = {},
  ): CartridgeCallerQueryResult {
    const trimmed = String(targetRefOrSymbol ?? '').trim();
    const role: ObserverRole = options.role ?? 'creator';
    const limit = Math.max(1, Math.min(200, Math.trunc(options.limit ?? 25)));
    const allowPreview = options.allowCallsPreviewFallback !== false;
    const releaseAfterRead = Boolean(options.releaseAfterRead);
    const autoMount = !releaseAfterRead;
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;

    const resolved = this.resolveRefInShelf(trimmed, {
      role,
      ...(options.subsystemIds ? { subsystemIds: options.subsystemIds } : {}),
      ...(options.useL0Index !== undefined ? { useL0Index: options.useL0Index } : {}),
      maxCandidates: 8,
      autoMount,
      releaseAfterRead,
    });

    const targetNuidSet = new Set<string>();
    const targetSubSet = new Set<string>();
    let targetSymbol: string | undefined;
    for (const h of resolved.hits) {
      targetNuidSet.add(h.nuid);
      targetSubSet.add(h.subsystemId);
      if (!targetSymbol && typeof h.card.fields?.symbol_name === 'string') {
        targetSymbol = h.card.fields.symbol_name;
      }
    }
    if (!targetSymbol && trimmed && !trimmed.startsWith('ODIN-') && !trimmed.includes('/')) {
      targetSymbol = trimmed;
    }

    if (targetSymbol) {
      const discovered = discoverCartridgeDirs(this.cartridgesDir);
      for (const d of discovered) {
        if (filterIds && !filterIds.has(d.subsystemId)) continue;
        if (targetSubSet.has(d.subsystemId)) continue;
        const hdr = loadSubsystemCartridgeLidHeader(d.romDir);
        if (hdr && hdr.consumedKsyms.includes(targetSymbol)) {
          targetSubSet.add(d.subsystemId);
        }
      }
    }

    const searchedCartridges = Array.from(targetSubSet).sort(compareCodeUnit);
    const allowedShards = allowedShardsForRole(role);
    const truncatedCartridges = new Set<string>(resolved.truncatedCartridges);
    let usedCallLinkIndex = false;
    let usedPreviewFallback = false;

    interface RawCallerMatch {
      subsystemId: string;
      sourceNuid: string;
      targetNuid: string;
      shard: RomShardName;
      relationshipType: 'calls' | 'tests';
      configGuards?: readonly string[];
      confirmation: 'Box-confirmed' | 'partial';
    }
    const rawMatches: RawCallerMatch[] = [];
    const seenPairs = new Set<string>();

    for (const subId of searchedCartridges) {
      const hdr = this.loadLidHeader(subId);
      if (hdr && hdr.indexStatus === 'TRUNCATED') {
        truncatedCartridges.add(subId);
      }
      if (this.hasCallLinkIndex(subId)) {
        usedCallLinkIndex = true;
        if (targetNuidSet.size === 0) continue;
        const romDir = this.getRomDir(subId);
        for (const shard of allowedShards) {
          const filePath = path.join(romDir, callLinksFilenameForShard(shard));
          if (!fs.existsSync(filePath)) continue;
          forEachJsonlLineChunked(filePath, (line) => {
            let tuple: unknown;
            try {
              tuple = JSON.parse(line);
            } catch {
              return;
            }
            if (!Array.isArray(tuple) || tuple.length < 3) return;
            if (tuple[2] !== 'calls' && tuple[2] !== 'tests') return;
            const src = String(tuple[0] ?? '');
            const tgt = String(tuple[1] ?? '');
            if (!targetNuidSet.has(tgt)) return;
            const rel = tuple[2] === 'tests' ? 'tests' : 'calls';
            const dedupeKey = `${subId}|${src}|${tgt}|${rel}`;
            if (seenPairs.has(dedupeKey)) return;
            seenPairs.add(dedupeKey);
            const guards =
              Array.isArray(tuple[3]) && tuple[3].length > 0
                ? tuple[3].filter((g): g is string => typeof g === 'string').sort(compareCodeUnit)
                : undefined;
            rawMatches.push({
              subsystemId: subId,
              sourceNuid: src,
              targetNuid: tgt,
              shard,
              relationshipType: rel,
              ...(guards ? { configGuards: guards } : {}),
              confirmation: 'Box-confirmed',
            });
          });
        }
      } else if (allowPreview && targetSymbol) {
        usedPreviewFallback = true;
        const escaped = targetSymbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const previewRe = new RegExp(`\\b${escaped}\\b`);
        this.withRoleReader(
          subId,
          role,
          autoMount,
          (reader) => {
            const nuids = reader.listIndexedNuids();
            for (const nuid of nuids) {
              const card = reader.readCardByNuid(nuid);
              if (!card || String(card.sig || card.type || '').toUpperCase() !== 'TEC') continue;
              const preview = String(card.fields?.calls_preview ?? '');
              if (!preview || !previewRe.test(preview)) continue;
              const dedupeKey = `${subId}|${nuid}|${targetSymbol}|calls`;
              if (seenPairs.has(dedupeKey)) continue;
              seenPairs.add(dedupeKey);
              rawMatches.push({
                subsystemId: subId,
                sourceNuid: nuid,
                targetNuid: resolved.hits[0]?.nuid ?? targetSymbol,
                shard: classifyCardRomShard(card),
                relationshipType: 'calls',
                confirmation: 'partial',
              });
            }
          },
          releaseAfterRead,
        );
      }
    }

    rawMatches.sort(
      (a, b) =>
        compareCodeUnit(a.subsystemId, b.subsystemId) ||
        compareCodeUnit(a.sourceNuid, b.sourceNuid) ||
        compareCodeUnit(a.targetNuid, b.targetNuid),
    );
    const totalMatches = rawMatches.length;
    const bounded = rawMatches.slice(0, limit);

    const callers: CartridgeCallerHit[] = [];
    const bySub = new Map<string, RawCallerMatch[]>();
    for (const m of bounded) {
      let list = bySub.get(m.subsystemId);
      if (!list) {
        list = [];
        bySub.set(m.subsystemId, list);
      }
      list.push(m);
    }

    for (const subId of Array.from(bySub.keys()).sort(compareCodeUnit)) {
      const group = bySub.get(subId)!;
      this.withRoleReader(
        subId,
        role,
        autoMount,
        (reader) => {
          for (const m of group) {
            const card = reader.readCardByNuid(m.sourceNuid);
            if (!card) continue;
            if (role !== 'creator' && card.boundary?.state === 'sealed') continue;
            callers.push({
              subsystemId: subId,
              sourceNuid: m.sourceNuid,
              targetNuid: m.targetNuid,
              callerSymbol: String(card.fields?.symbol_name ?? card.title),
              callerFile: normalizeRelPath(String(card.fields?.file_path ?? '')),
              shard: m.shard,
              relationshipType: m.relationshipType,
              ...(m.configGuards ? { configGuards: m.configGuards } : {}),
              confirmation: m.confirmation,
              card,
            });
          }
        },
        releaseAfterRead,
      );
    }
    callers.sort(
      (a, b) =>
        compareCodeUnit(a.callerFile, b.callerFile) ||
        compareCodeUnit(a.callerSymbol, b.callerSymbol) ||
        compareCodeUnit(a.sourceNuid, b.sourceNuid),
    );

    const truncList = Array.from(truncatedCartridges).sort(compareCodeUnit);
    const isPartial = usedPreviewFallback || truncList.length > 0;
    const graphCompleteness: CartridgeCallerQueryResult['graphCompleteness'] = usedPreviewFallback
      ? 'partial_calls_preview'
      : truncList.length > 0
        ? 'partial_truncated'
        : 'box_confirmed';

    return {
      targetRef: trimmed,
      ...(targetSymbol ? { targetSymbol } : {}),
      targetNuids: Array.from(targetNuidSet).sort(compareCodeUnit),
      callers,
      totalMatches,
      answerLabel: isPartial ? 'partial' : 'Box-confirmed',
      partial: isPartial,
      graphCompleteness,
      usedCallLinkIndex,
      truncatedCartridges: truncList,
      searchedCartridges,
    };
  }

  public buildCallBridgeRollup(
    options: {
      readonly role?: ObserverRole;
      readonly subsystemIds?: readonly string[];
      readonly rootId?: string;
      readonly strictConservation?: boolean;
      readonly maxBridgeLevel?: 0 | 1 | 2 | 3;
      readonly omitLeafBoxRollups?: boolean;
    } = {},
  ): CallBridgeRollupResult {
    const role: ObserverRole = options.role ?? 'creator';
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const allowedShards = allowedShardsForRole(role);
    const allowedShardSet = new Set<RomShardName>(allowedShards);
    const boundaryTable = new NodeBoundaryTable();
    // Only populate NodeBoundaryTable for non-default (secret/guild) nodes.
    const SECRET_BOUNDARY_ID = 1;
    const GUILD_BOUNDARY_ID = 2;
    boundaryTable.setBoundary(SECRET_BOUNDARY_ID, {
      state: 'sealed',
      epistemicPermMilli: 0,
      causalPermMilli: 0,
      kineticPermMilli: 0,
      physicalPermMilli: 0,
      clearance: 'author-only',
    });
    boundaryTable.setBoundary(GUILD_BOUNDARY_ID, {
      state: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      kineticPermMilli: 1000,
      physicalPermMilli: 1000,
      clearance: 'known-to-related',
    });

    const portsBySubsystem = new Map<string, SubsystemPortManifest>();
    const discovered = discoverCartridgeDirs(this.cartridgesDir).filter(
      (d) => !filterIds || filterIds.has(d.subsystemId),
    );

    interface ExtTarget {
      readonly nuid: string;
      readonly subIdx: number;
      readonly isC: boolean;
      readonly isKsym: boolean;
      readonly isSealed: boolean;
    }
    const extTargetsByName = new Map<string, ExtTarget | ExtTarget[]>();
    const addExtTarget = (symName: string, target: ExtTarget): void => {
      const existing = extTargetsByName.get(symName);
      if (!existing) {
        extTargetsByName.set(symName, target);
      } else if (Array.isArray(existing)) {
        existing.push(target);
      } else {
        extTargetsByName.set(symName, [existing, target]);
      }
    };

    const resolveExtTarget = (srcSubIdx: number, symName: string): ExtTarget | 'ambiguous' | null => {
      const raw = extTargetsByName.get(symName);
      if (!raw) return null;
      if (!Array.isArray(raw)) {
        return raw.subIdx !== srcSubIdx ? raw : null;
      }
      // Group candidates from OTHER cartridges by subsystem, preferring `.c` implementations.
      const bySub = new Map<number, { chosen: ExtTarget | null; ambiguous: boolean; hasC: boolean; isKsym: boolean }>();
      for (let i = 0; i < raw.length; i += 1) {
        const c = raw[i];
        if (c.subIdx === srcSubIdx) continue;
        let g = bySub.get(c.subIdx);
        if (!g) {
          bySub.set(c.subIdx, { chosen: c, ambiguous: false, hasC: c.isC, isKsym: c.isKsym });
          continue;
        }
        if (c.isKsym) g.isKsym = true;
        if (c.isC && !g.hasC) {
          g.chosen = c;
          g.hasC = true;
          g.ambiguous = false;
        } else if (c.isC === g.hasC) {
          g.ambiguous = true;
          g.chosen = null;
        }
      }
      if (bySub.size === 0) return null;
      if (bySub.size === 1) {
        const only = bySub.values().next().value!;
        return only.ambiguous || !only.chosen ? 'ambiguous' : only.chosen;
      }
      let ksymCount = 0;
      let ksymMatch: { chosen: ExtTarget | null; ambiguous: boolean } | null = null;
      for (const g of bySub.values()) {
        if (g.isKsym) {
          ksymCount += 1;
          ksymMatch = g;
        }
      }
      if (ksymCount === 1 && ksymMatch && !ksymMatch.ambiguous && ksymMatch.chosen) {
        return ksymMatch.chosen;
      }
      return 'ambiguous';
    };

    let ambiguousExternalCalls = 0;

    // Stream nodes from cartridge catalogs one at a time — zero `.bin` ROM card reads!
    const rollup = computeCallBridgeRollup(
      (visitNode: (node: CallBridgeNodeInput) => void) => {
        for (let subIdx = 0; subIdx < discovered.length; subIdx += 1) {
          const d = discovered[subIdx];
          const cat = loadSubsystemCartridgeCatalog(d.romDir);
          if (!cat) continue;
          const ksymSet = new Set(cat.exportedKsyms);
          portsBySubsystem.set(cat.subsystemId, {
            exportedKsyms: cat.exportedKsyms,
            syscalls: cat.syscalls,
            uapiEndpoints: cat.uapiEndpoints,
            opsTables: cat.opsTables,
          });
          const smPath = path.join(d.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
          const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(d.romDir) : null;
          forEachVolumeCatalog(d.romDir, cat, sm, (volCat) => {
            const symsObj = volCat.symbols;
            const symKeys = Object.keys(symsObj);
            for (let ki = 0; ki < symKeys.length; ki += 1) {
              const symName = symKeys[ki];
              const entries = symsObj[symName];
              if (!Array.isArray(entries)) continue;
              for (let ei = 0; ei < entries.length; ei += 1) {
                const entry = entries[ei];
                if (!allowedShardSet.has(entry.shard)) continue;
                const isSealed = entry.shard === 'secret';
                const isStatic = entry.isStatic === true;
                const isExported = entry.exported !== false;
                const normFile = normalizeRelPath(entry.filePath);
                visitNode({
                  nuid: entry.nuid,
                  symbolName: symName,
                  filePath: normFile,
                  subsystemId: cat.subsystemId,
                  isStatic,
                  isExported,
                  ...(isSealed
                    ? { boundaryNodeId: SECRET_BOUNDARY_ID }
                    : entry.shard === 'guild'
                      ? { boundaryNodeId: GUILD_BOUNDARY_ID }
                      : {}),
                });
                if (!isStatic) {
                  addExtTarget(symName, {
                    nuid: entry.nuid,
                    subIdx,
                    isC: toAsciiLower(normFile).endsWith('.c'),
                    isKsym: ksymSet.has(symName),
                    isSealed,
                  });
                }
              }
            }
          });
        }
      },
      (visitEdge: (edge: LeafCallEdgeInput) => void) => {
        for (let subIdx = 0; subIdx < discovered.length; subIdx += 1) {
          const d = discovered[subIdx];
          const smPath = path.join(d.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
          const sm = fs.existsSync(smPath) ? loadCartridgeStackManifest(d.romDir) : null;
          const linkDirs =
            sm && sm.volumeCount > 1 && sm.volumes.length > 0 && !fs.existsSync(path.join(d.romDir, callLinksFilenameForShard('public')))
              ? [...sm.volumes].sort((a, b) => a.volumeIndex - b.volumeIndex).map((v) => path.join(d.romDir, v.relDir))
              : [d.romDir];
          for (const linkDir of linkDirs) {
            for (const shard of allowedShards) {
              const filePath = path.join(linkDir, callLinksFilenameForShard(shard));
              if (!fs.existsSync(filePath)) continue;
              forEachJsonlLineChunked(filePath, (line) => {
              let tuple: unknown;
              try {
                tuple = JSON.parse(line);
              } catch {
                return;
              }
              if (!Array.isArray(tuple) || tuple.length < 3) return;
              const srcNuid = String(tuple[0] ?? '');
              const tgtRaw = String(tuple[1] ?? '');
              const kind = tuple[2];
              const guards =
                Array.isArray(tuple[3]) && tuple[3].length > 0
                  ? tuple[3].filter((g): g is string => typeof g === 'string')
                  : undefined;

              if (kind === 'ops_call') {
                visitEdge({
                  sourceNuid: srcNuid,
                  targetNuid: '',
                  opsDeclaredUnresolved: true,
                  opsSlot: tgtRaw,
                  isSecret: shard === 'secret',
                  ...(guards ? { configGuards: guards } : {}),
                });
                return;
              }

              if (kind === 'ext_call') {
                const resolved = resolveExtTarget(subIdx, tgtRaw);
                if (!resolved) return;
                if (resolved === 'ambiguous') {
                  ambiguousExternalCalls += 1;
                  return;
                }
                visitEdge({
                  sourceNuid: srcNuid,
                  targetNuid: resolved.nuid,
                  relationshipType: 'calls',
                  isSecret: shard === 'secret' || resolved.isSealed,
                  ...(guards ? { configGuards: guards } : {}),
                });
                return;
              }

              if (kind === 'calls' || kind === 'tests') {
                visitEdge({
                  sourceNuid: srcNuid,
                  targetNuid: tgtRaw,
                  relationshipType: kind,
                  isSecret: shard === 'secret',
                  ...(guards ? { configGuards: guards } : {}),
                });
              }
            });
            }
          }
        }
        extTargetsByName.clear();
      },
      {
        ...(options.rootId ? { rootId: options.rootId } : {}),
        role,
        includeVisibleProjection: false,
        portsBySubsystem,
        boundaryTable,
        strictConservation: options.strictConservation !== false,
        ...(options.maxBridgeLevel !== undefined ? { maxBridgeLevel: options.maxBridgeLevel } : {}),
        ...(options.omitLeafBoxRollups !== undefined ? { omitLeafBoxRollups: options.omitLeafBoxRollups } : {}),
      },
    );

    extTargetsByName.clear();
    portsBySubsystem.clear();

    if (ambiguousExternalCalls > 0) {
      return { ...rollup, ambiguousExternalCalls };
    }
    return rollup;
  }

  /**
   * Analyzes cross-subsystem boundaries via O(N log k) k-way external merge over
   * sorted canonical names, caching each stack's contribution by `stackLidSha256`
   * and collapsing high-fanout hubs into `MAIN_BUS` posting lists with hysteresis.
   * Zero binary `.bin` shards are opened or mapped into RAM.
   */
  public analyzeCrossCartridgeBoundaries(
    role: ObserverRole = 'creator',
    options: AnalyzeCrossCartridgeBoundariesOptions = {},
  ): CrossCartridgeBoundaryReport {
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const useCache = options.useCache !== false;
    const cacheDir = path.join(this.cartridgesDir, BOUNDARY_CACHE_DIRNAME);
    const contribCachePath = path.join(cacheDir, `contributions.${role}.json`);
    const mergeStatePath = path.join(cacheDir, `merge-state.${role}.json`);

    let cachedBySub: Record<string, CartridgeBoundaryContribution> = {};
    if (useCache && fs.existsSync(contribCachePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(contribCachePath, 'utf8')) as {
          version?: number;
          entries?: Record<string, CartridgeBoundaryContribution>;
        };
        if (parsed?.version === BOUNDARY_CACHE_VERSION && parsed.entries && typeof parsed.entries === 'object') {
          cachedBySub = parsed.entries;
        }
      } catch {
        cachedBySub = {};
      }
    }

    let previousMainBusSymbols: ReadonlySet<string>;
    if (options.previousMainBusSymbols) {
      previousMainBusSymbols = options.previousMainBusSymbols;
    } else if (useCache && fs.existsSync(mergeStatePath)) {
      try {
        const parsedState = JSON.parse(fs.readFileSync(mergeStatePath, 'utf8')) as {
          version?: number;
          mainBusSymbols?: string[];
        };
        previousMainBusSymbols =
          parsedState?.version === BOUNDARY_CACHE_VERSION && Array.isArray(parsedState.mainBusSymbols)
            ? new Set(parsedState.mainBusSymbols)
            : new Set();
      } catch {
        previousMainBusSymbols = new Set();
      }
    } else {
      previousMainBusSymbols = new Set();
    }

    const discovered = discoverCartridgeDirs(this.cartridgesDir);
    const contributions: CartridgeBoundaryContribution[] = [];
    const nextCacheEntries: Record<string, CartridgeBoundaryContribution> = {};
    let totalColdCards = 0;
    let cachedStacksSkipped = 0;
    let recomputedStacks = 0;

    for (let dIdx = 0; dIdx < discovered.length; dIdx += 1) {
      const disc = discovered[dIdx];
      let stackLid = '';
      const smPath = path.join(disc.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
      if (fs.existsSync(smPath)) {
        try {
          const sm = loadCartridgeStackManifest(disc.romDir);
          stackLid = sm?.publicStackLidSha256 ?? '';
        } catch {
          stackLid = '';
        }
      }
      if (!stackLid) {
        const l1 = loadCartridgeMerkleLid(disc.romDir);
        stackLid = l1?.publicLidSha256 ?? '';
      }
      const cached = cachedBySub[disc.subsystemId];
      if (
        useCache &&
        stackLid &&
        cached &&
        cached.version === BOUNDARY_CACHE_VERSION &&
        cached.role === role &&
        cached.stackLidSha256 === stackLid
      ) {
        contributions.push(cached);
        nextCacheEntries[disc.subsystemId] = cached;
        totalColdCards += cached.cardCount;
        cachedStacksSkipped += 1;
        continue;
      }

      const cat = loadSubsystemCartridgeCatalog(disc.romDir);
      if (!cat) continue;
      this.statsCatalogLoads += 1;
      recomputedStacks += 1;
      totalColdCards += cat.cardCount;

      const effectiveLid =
        stackLid ||
        cat.stackLidSha256 ||
        cat.merkleLidSha256 ||
        `${disc.subsystemId}:${disc.catalogSize}:${cat.cardCount}`;

      const prodMap = new Map<string, BoundaryLanguageClass>();
      const addProd = (sym: string, lang: BoundaryLanguageClass): void => {
        if (!sym || sym.startsWith('static:')) return;
        const cur = prodMap.get(sym);
        if (cur === undefined || BOUNDARY_LANG_PRIORITY[lang] < BOUNDARY_LANG_PRIORITY[cur]) {
          prodMap.set(sym, lang);
        }
      };
      for (const sym of cat.exportedKsyms) addProd(sym, 'ksym');
      if (cat.boundaryExports) {
        for (const raw of cat.boundaryExports) {
          const parsed = parseBoundaryTaggedEntry(raw);
          if (parsed) addProd(parsed.symbol, parsed.languageClass);
        }
      }

      const consMap = new Map<string, BoundaryLanguageClass>();
      const addCons = (sym: string, lang: BoundaryLanguageClass): void => {
        if (!sym || sym.startsWith('static:')) return;
        const cur = consMap.get(sym);
        if (cur === undefined || BOUNDARY_LANG_PRIORITY[lang] < BOUNDARY_LANG_PRIORITY[cur]) {
          consMap.set(sym, lang);
        }
      };
      for (const sym of cat.consumedKsyms) addCons(sym, 'ksym');
      if (cat.boundaryImports) {
        for (const raw of cat.boundaryImports) {
          const parsed = parseBoundaryTaggedEntry(raw);
          if (parsed) addCons(parsed.symbol, parsed.languageClass);
        }
      }

      const producers = Array.from(prodMap.entries())
        .map(([symbol, languageClass]) => ({ symbol, languageClass }))
        .sort((a, b) => compareCodeUnit(a.symbol, b.symbol));
      const consumers = Array.from(consMap.entries())
        .map(([symbol, languageClass]) => ({ symbol, languageClass }))
        .sort((a, b) => compareCodeUnit(a.symbol, b.symbol));
      const kconfig = Array.from(new Set(cat.kconfigSymbols)).sort(compareCodeUnit);
      const headerSet = new Set<string>();
      const smForHeaders = fs.existsSync(smPath) ? loadCartridgeStackManifest(disc.romDir) : null;
      forEachVolumeCatalog(disc.romDir, cat, smForHeaders, (volCat) => {
        for (const f of volCat.files) {
          if (!allowed.has(f.shard)) continue;
          if (isHeaderRelPath(f.filePath)) headerSet.add(f.filePath);
        }
      });
      const headers = Array.from(headerSet).sort(compareCodeUnit);

      const contrib: CartridgeBoundaryContribution = {
        version: BOUNDARY_CACHE_VERSION,
        subsystemId: cat.subsystemId,
        role,
        stackLidSha256: effectiveLid,
        cardCount: cat.cardCount,
        producers,
        consumers,
        kconfig,
        headers,
      };
      contributions.push(contrib);
      nextCacheEntries[cat.subsystemId] = contrib;
    }

    // Generic O(N log k) k-way min-heap merge helper.
    const kwayMerge = <TNode extends { key: string }>(
      initial: TNode[],
      nextOf: (node: TNode) => TNode | null,
      onKeyGroup: (key: string, group: TNode[]) => void,
    ): number => {
      const heap: TNode[] = [];
      const push = (n: TNode) => {
        heap.push(n);
        let idx = heap.length - 1;
        while (idx > 0) {
          const p = (idx - 1) >> 1;
          if (compareCodeUnit(heap[idx].key, heap[p].key) >= 0) break;
          const tmp = heap[idx];
          heap[idx] = heap[p];
          heap[p] = tmp;
          idx = p;
        }
      };
      const pop = (): TNode => {
        const top = heap[0];
        const last = heap.pop()!;
        if (heap.length > 0) {
          heap[0] = last;
          let idx = 0;
          const len = heap.length;
          while (true) {
            const l = (idx << 1) + 1;
            const r = l + 1;
            let sm = idx;
            if (l < len && compareCodeUnit(heap[l].key, heap[sm].key) < 0) sm = l;
            if (r < len && compareCodeUnit(heap[r].key, heap[sm].key) < 0) sm = r;
            if (sm === idx) break;
            const tmp = heap[idx];
            heap[idx] = heap[sm];
            heap[sm] = tmp;
            idx = sm;
          }
        }
        return top;
      };
      for (let i = 0; i < initial.length; i += 1) push(initial[i]);
      let uniqueKeys = 0;
      let curKey: string | null = null;
      let group: TNode[] = [];
      while (heap.length > 0) {
        const node = pop();
        if (curKey === null) {
          curKey = node.key;
          group.push(node);
        } else if (node.key === curKey) {
          group.push(node);
        } else {
          uniqueKeys += 1;
          onKeyGroup(curKey, group);
          curKey = node.key;
          group = [node];
        }
        const nxt = nextOf(node);
        if (nxt) push(nxt);
      }
      if (curKey !== null && group.length > 0) {
        uniqueKeys += 1;
        onKeyGroup(curKey, group);
      }
      return uniqueKeys;
    };

    type SymHeapNode = {
      key: string;
      kind: 'prod' | 'cons';
      languageClass: BoundaryLanguageClass;
      stackIdx: number;
      itemIdx: number;
    };
    const symSeeds: SymHeapNode[] = [];
    for (let s = 0; s < contributions.length; s += 1) {
      const c = contributions[s];
      if (c.producers.length > 0) {
        symSeeds.push({
          key: c.producers[0].symbol,
          kind: 'prod',
          languageClass: c.producers[0].languageClass,
          stackIdx: s,
          itemIdx: 0,
        });
      }
      if (c.consumers.length > 0) {
        symSeeds.push({
          key: c.consumers[0].symbol,
          kind: 'cons',
          languageClass: c.consumers[0].languageClass,
          stackIdx: s,
          itemIdx: 0,
        });
      }
    }

    const matchedKsyms: Array<{
      symbol: string;
      producers: string[];
      consumers: string[];
      languageClass?: BoundaryLanguageClass;
    }> = [];
    const mainBus: MainBusPostingEntry[] = [];
    const nextMainBusSymbols: string[] = [];
    const boundaryByLanguage: Record<BoundaryLanguageClass, number> = {
      ksym: 0,
      c_cpp: 0,
      js_ts: 0,
      python: 0,
    };
    let mainBusPromotedCount = 0;
    let mainBusDemotedCount = 0;
    const seenPrevMainBus = new Set<string>();

    const uniqueSymbolsScanned = kwayMerge<SymHeapNode>(
      symSeeds,
      (node) => {
        const list =
          node.kind === 'prod'
            ? contributions[node.stackIdx].producers
            : contributions[node.stackIdx].consumers;
        const ni = node.itemIdx + 1;
        if (ni >= list.length) return null;
        return {
          key: list[ni].symbol,
          kind: node.kind,
          languageClass: list[ni].languageClass,
          stackIdx: node.stackIdx,
          itemIdx: ni,
        };
      },
      (symbol, group) => {
        const wasPrevMainBus = previousMainBusSymbols.has(symbol);
        if (wasPrevMainBus) seenPrevMainBus.add(symbol);

        const ksymProdSet = new Set<string>();
        const allProdSet = new Set<string>();
        const consSet = new Set<string>();
        const prodLangSet = new Set<BoundaryLanguageClass>();
        const consLangSet = new Set<BoundaryLanguageClass>();
        for (let i = 0; i < group.length; i += 1) {
          const g = group[i];
          const subId = contributions[g.stackIdx].subsystemId;
          if (g.kind === 'prod') {
            allProdSet.add(subId);
            prodLangSet.add(g.languageClass);
            if (g.languageClass === 'ksym') ksymProdSet.add(subId);
          } else {
            consSet.add(subId);
            consLangSet.add(g.languageClass);
          }
        }
        const prodSet = ksymProdSet.size > 0 ? ksymProdSet : allProdSet;
        if (prodSet.size === 0 || consSet.size === 0) {
          if (wasPrevMainBus) mainBusDemotedCount += 1;
          return;
        }
        const externalConsumers = Array.from(consSet)
          .filter((cid) => !prodSet.has(cid))
          .sort(compareCodeUnit);
        if (externalConsumers.length === 0) {
          if (wasPrevMainBus) mainBusDemotedCount += 1;
          return;
        }
        const producers = Array.from(prodSet).sort(compareCodeUnit);

        // Require compatible language families (treating Linux ksym and c_cpp as mutually compatible).
        let bestLang: BoundaryLanguageClass | null = null;
        if (ksymProdSet.size > 0 && (consLangSet.has('ksym') || consLangSet.has('c_cpp'))) {
          bestLang = 'ksym';
        } else {
          for (const lang of prodLangSet) {
            const isCompat =
              consLangSet.has(lang) ||
              (lang === 'ksym' && consLangSet.has('c_cpp')) ||
              (lang === 'c_cpp' && consLangSet.has('ksym'));
            if (!isCompat) continue;
            if (bestLang === null || BOUNDARY_LANG_PRIORITY[lang] < BOUNDARY_LANG_PRIORITY[bestLang]) {
              bestLang = lang;
            }
          }
        }
        if (bestLang === null) {
          if (wasPrevMainBus) mainBusDemotedCount += 1;
          return;
        }

        boundaryByLanguage[bestLang] += 1;
        const cls = classifyMainBusSymbolWithHysteresis(
          symbol,
          producers,
          externalConsumers,
          previousMainBusSymbols,
          {
            promoteThreshold: options.promoteThreshold,
            demoteThreshold: options.demoteThreshold,
            maxList: options.maxList,
            languageClass: bestLang,
          },
        );
        if (cls.promoted) mainBusPromotedCount += 1;
        if (cls.demoted) mainBusDemotedCount += 1;
        if (cls.isMainBus && cls.entry) {
          mainBus.push(cls.entry);
          nextMainBusSymbols.push(symbol);
        } else {
          matchedKsyms.push({
            symbol,
            producers,
            consumers: externalConsumers,
            languageClass: bestLang,
          });
        }
      },
    );
    mainBusDemotedCount += previousMainBusSymbols.size - seenPrevMainBus.size;

    type StrHeapNode = { key: string; stackIdx: number; itemIdx: number };
    const sharedKconfig: Array<{ configName: string; subsystems: string[] }> = [];
    const kcfgSeeds: StrHeapNode[] = [];
    for (let s = 0; s < contributions.length; s += 1) {
      if (contributions[s].kconfig.length > 0) {
        kcfgSeeds.push({ key: contributions[s].kconfig[0], stackIdx: s, itemIdx: 0 });
      }
    }
    kwayMerge<StrHeapNode>(
      kcfgSeeds,
      (n) => {
        const list = contributions[n.stackIdx].kconfig;
        const ni = n.itemIdx + 1;
        return ni < list.length ? { key: list[ni], stackIdx: n.stackIdx, itemIdx: ni } : null;
      },
      (configName, group) => {
        const subs = Array.from(new Set(group.map((g) => contributions[g.stackIdx].subsystemId))).sort(
          compareCodeUnit,
        );
        if (subs.length >= 2) sharedKconfig.push({ configName, subsystems: subs });
      },
    );

    const sharedHeaders: Array<{ filePath: string; subsystems: string[] }> = [];
    const hdrSeeds: StrHeapNode[] = [];
    for (let s = 0; s < contributions.length; s += 1) {
      if (contributions[s].headers.length > 0) {
        hdrSeeds.push({ key: contributions[s].headers[0], stackIdx: s, itemIdx: 0 });
      }
    }
    kwayMerge<StrHeapNode>(
      hdrSeeds,
      (n) => {
        const list = contributions[n.stackIdx].headers;
        const ni = n.itemIdx + 1;
        return ni < list.length ? { key: list[ni], stackIdx: n.stackIdx, itemIdx: ni } : null;
      },
      (filePath, group) => {
        const subs = Array.from(new Set(group.map((g) => contributions[g.stackIdx].subsystemId))).sort(
          compareCodeUnit,
        );
        if (subs.length >= 2) sharedHeaders.push({ filePath, subsystems: subs });
      },
    );

    nextMainBusSymbols.sort(compareCodeUnit);
    if (useCache && fs.existsSync(this.cartridgesDir) && !options.previousMainBusSymbols) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        writeJsonCompactAtomic(contribCachePath, {
          version: BOUNDARY_CACHE_VERSION,
          entries: nextCacheEntries,
        });
        writeJsonCompactAtomic(mergeStatePath, {
          version: BOUNDARY_CACHE_VERSION,
          mainBusSymbols: nextMainBusSymbols,
        });
      } catch {
        // read-only shelf dir: non-fatal cache skip
      }
    }

    return {
      totalSubsystems: contributions.length,
      totalColdCards,
      matchedKsyms,
      mainBus,
      sharedKconfig,
      sharedHeaders,
      boundaryByLanguage,
      mergeStats: {
        algorithm: 'kway_merge',
        totalStacks: contributions.length,
        cachedStacksSkipped,
        recomputedStacks,
        uniqueSymbolsScanned,
        mainBusPromotedCount,
        mainBusDemotedCount,
      },
    };
  }

  public syncWithNott(
    options: Omit<NottIncrementalShelfRebuildOptions, 'outDir'>,
  ): NottIncrementalShelfRebuildReport {
    const report = runNottCartridgeIncrementalRebuild({
      ...options,
      outDir: this.cartridgesDir,
    });
    if (this.l0Reader) {
      this.l0Reader.close();
      this.l0Reader = null;
    }
    return report;
  }

  public closeAll(): void {
    if (this.l0Reader) {
      this.l0Reader.close();
      this.l0Reader = null;
    }
    this.readerLruOrder.length = 0;
    this.console.closeAll();
  }
}

/**
 * Thin read-only adapter projecting a `CartridgeBoxContainerNode`'s child cards into a
 * clearance-scoped `LexicalOverlayView` obeying vault > shelf > cartridge > box > card scoping.
 */
export function projectCartridgeBoxCodeDialectOverlay(options: {
  readonly box: CartridgeBoxContainerNode;
  readonly cardsByNuid: ReadonlyMap<string, CoreCardRecord>;
  readonly baseLexicon: YggdrasilLexicalGraph;
  readonly observerClearance?: FieldVisibility;
  readonly maxSymbols?: number;
  readonly parentLayers?: readonly LexicalOverlayLayer[];
}): CodeDialectFrameOverlayResult {
  const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
  if (!isContainerBoundaryVisibleToObserver(options.box.boundary, observerClearance)) {
    return projectCodeDialectFrameOverlay({
      baseLexicon: options.baseLexicon,
      containerId: options.box.id,
      boundary: options.box.boundary,
      observerClearance,
      parentLayers: options.parentLayers,
      cards: [],
      maxSymbols: options.maxSymbols,
    });
  }
  const boxCards: CoreCardRecord[] = [];
  for (const nuid of options.box.childCardNuids) {
    const card = options.cardsByNuid.get(nuid);
    if (card) boxCards.push(card);
  }
  return projectCodeDialectFrameOverlay({
    baseLexicon: options.baseLexicon,
    containerId: options.box.id,
    boundary: options.box.boundary,
    observerClearance,
    parentLayers: options.parentLayers,
    cards: boxCards,
    maxSymbols: options.maxSymbols,
  });
}
