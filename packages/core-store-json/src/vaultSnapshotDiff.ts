// @target: /packages/core-store-json/src/vaultSnapshotDiff.ts [new file] | @lang: typescript | @theory: Cryptographic Content Addressing & Information-Flow Safety
// @intent: Snapshot and diff seal-sharded ROM manifest/shard hashes and WAL delta overlay entry hashes without ever dumping sealed card content, titles, or secret payloads.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { compareCodeUnit, type CoreCardRecord } from '@workspace/core';

export interface VaultShardHashEntry {
  readonly sha256: string;
  readonly bytes: number;
}

export interface VaultDeltaHashEntry {
  readonly op: 'put' | 'delete';
  readonly seq: number;
  readonly sha256: string;
}

export interface VaultSnapshotRecord {
  readonly schemaVersion: 1;
  readonly manifestHash: string | null;
  readonly manifestBytes: number;
  readonly shardHashes: Record<string, VaultShardHashEntry>;
  readonly deltaEntryHashes: Record<string, VaultDeltaHashEntry>;
  readonly snapshotHash: string;
}

export interface VaultDiffSection {
  readonly added: string[];
  readonly removed: string[];
  readonly modified: string[];
}

export interface VaultSnapshotDiff {
  readonly equal: boolean;
  readonly manifestChanged: boolean;
  readonly manifestHashBefore: string | null;
  readonly manifestHashAfter: string | null;
  readonly shards: VaultDiffSection;
  readonly deltaEntries: VaultDiffSection;
}

export interface CreateVaultSnapshotOptions {
  readonly romDir?: string;
  readonly walPath?: string;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hashFileSync(filePath: string): VaultShardHashEntry | null {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return {
    sha256: sha256Hex(buf),
    bytes: buf.byteLength,
  };
}

function isSealedLikeCard(card: CoreCardRecord | undefined): boolean {
  if (!card) return false;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'hidden' ||
    clearance === 'author-only'
  );
}

function opaqueDeltaKey(nuid: string, sealed: boolean): string {
  if (sealed) {
    return `sealed:${sha256Hex(nuid).slice(0, 16)}`;
  }
  return nuid;
}

/**
 * Produces a sealed-safe vault snapshot containing only SHA-256 hashes of
 * `manifest.json`, binary ROM shards, and WAL delta entries. Zero card prose,
 * titles, or secret payloads are ever emitted.
 */
export function createVaultSnapshot(
  options: CreateVaultSnapshotOptions = {},
): VaultSnapshotRecord {
  let manifestHash: string | null = null;
  let manifestBytes = 0;
  const shardHashes: Record<string, VaultShardHashEntry> = {};

  if (options.romDir && fs.existsSync(options.romDir)) {
    const resolvedRom = path.resolve(options.romDir);
    const manifestEntry = hashFileSync(path.join(resolvedRom, 'manifest.json'));
    if (manifestEntry) {
      manifestHash = manifestEntry.sha256;
      manifestBytes = manifestEntry.bytes;
    }

    const shardCandidates = fs
      .readdirSync(resolvedRom)
      .filter((name) => name.endsWith('.bin'))
      .sort(compareCodeUnit);
    for (const fileName of shardCandidates) {
      const entry = hashFileSync(path.join(resolvedRom, fileName));
      if (entry) {
        shardHashes[fileName] = entry;
      }
    }
  }

  const deltaByKey = new Map<string, VaultDeltaHashEntry>();
  const sealedNuids = new Set<string>();
  const rawKeyToDisplayKey = new Map<string, string>();

  if (options.walPath && fs.existsSync(options.walPath)) {
    const rawWal = fs.readFileSync(options.walPath, 'utf8');
    let start = 0;
    while (start < rawWal.length) {
      const nl = rawWal.indexOf('\n', start);
      const line = (nl === -1 ? rawWal.slice(start) : rawWal.slice(start, nl)).trim();
      start = nl === -1 ? rawWal.length : nl + 1;
      if (!line) continue;
      let rec: { op?: unknown; nuid?: unknown; seq?: unknown; card?: CoreCardRecord };
      try {
        rec = JSON.parse(line) as { op?: unknown; nuid?: unknown; seq?: unknown; card?: CoreCardRecord };
      } catch {
        continue;
      }
      if ((rec.op !== 'put' && rec.op !== 'delete') || typeof rec.nuid !== 'string' || !rec.nuid) {
        continue;
      }
      const isSealed = rec.op === 'put'
        ? isSealedLikeCard(rec.card)
        : sealedNuids.has(rec.nuid);
      if (isSealed) {
        sealedNuids.add(rec.nuid);
      }
      const prevKey = rawKeyToDisplayKey.get(rec.nuid);
      const nextKey = opaqueDeltaKey(rec.nuid, isSealed || sealedNuids.has(rec.nuid));
      if (prevKey && prevKey !== nextKey) {
        deltaByKey.delete(prevKey);
      }
      rawKeyToDisplayKey.set(rec.nuid, nextKey);
      deltaByKey.set(nextKey, {
        op: rec.op,
        seq: typeof rec.seq === 'number' && Number.isFinite(rec.seq) ? Math.trunc(rec.seq) : 0,
        sha256: sha256Hex(line),
      });
    }
  }

  const deltaEntryHashes: Record<string, VaultDeltaHashEntry> = {};
  for (const key of Array.from(deltaByKey.keys()).sort(compareCodeUnit)) {
    deltaEntryHashes[key] = deltaByKey.get(key)!;
  }

  const canonical = JSON.stringify({
    schemaVersion: 1,
    manifestHash,
    manifestBytes,
    shardHashes,
    deltaEntryHashes,
  });

  return {
    schemaVersion: 1,
    manifestHash,
    manifestBytes,
    shardHashes,
    deltaEntryHashes,
    snapshotHash: sha256Hex(canonical),
  };
}

function diffHashMaps<T extends { readonly sha256: string }>(
  before: Readonly<Record<string, T>>,
  after: Readonly<Record<string, T>>,
): VaultDiffSection {
  const added: string[] = [];
  const removed: string[] = [];
  const modified: string[] = [];
  const allKeys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort(compareCodeUnit);

  for (const key of allKeys) {
    const hasB = Object.prototype.hasOwnProperty.call(before, key);
    const hasA = Object.prototype.hasOwnProperty.call(after, key);
    if (!hasB && hasA) {
      added.push(key);
    } else if (hasB && !hasA) {
      removed.push(key);
    } else if (before[key].sha256 !== after[key].sha256) {
      modified.push(key);
    }
  }

  return { added, removed, modified };
}

export function diffVaultSnapshots(
  before: VaultSnapshotRecord,
  after: VaultSnapshotRecord,
): VaultSnapshotDiff {
  const manifestChanged = before.manifestHash !== after.manifestHash;
  const shards = diffHashMaps(before.shardHashes ?? {}, after.shardHashes ?? {});
  const deltaEntries = diffHashMaps(before.deltaEntryHashes ?? {}, after.deltaEntryHashes ?? {});
  const equal =
    !manifestChanged &&
    shards.added.length === 0 &&
    shards.removed.length === 0 &&
    shards.modified.length === 0 &&
    deltaEntries.added.length === 0 &&
    deltaEntries.removed.length === 0 &&
    deltaEntries.modified.length === 0;

  return {
    equal,
    manifestChanged,
    manifestHashBefore: before.manifestHash,
    manifestHashAfter: after.manifestHash,
    shards,
    deltaEntries,
  };
}

export function saveVaultSnapshot(filePath: string, snapshot: VaultSnapshotRecord): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
}

export function loadVaultSnapshot(filePath: string): VaultSnapshotRecord {
  const raw = fs.readFileSync(path.resolve(filePath), 'utf8');
  return JSON.parse(raw) as VaultSnapshotRecord;
}
