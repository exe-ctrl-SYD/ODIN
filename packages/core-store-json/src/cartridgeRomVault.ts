// @target: /packages/core-store-json/src/cartridgeRomVault.ts [new file] | @lang: typescript | @theory: OS-Level Capability Isolation, External-Memory Paging & Copy-on-Write Delta Overlays
// @intent: Compile settled canon into seal-sharded immutable binary ROMs (Norse codename: **Urðarbrunnr** / `Urd`; public.bin, guild.bin, secret.bin) read via byte-offset pread outside V8 heap, with RAM/WAL delta overlay, zero-copy Valkyrie forks, k1<k2 causal chunks, LOD 2 beacons, slime-mold/RSP heat paging, and hot-swappable CartridgeConsole.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareCodeUnit,
  resolvePantheonOrganToggles,
  type CoreCardRecord,
  type CoreLinkRecord,
  type ObserverRole,
  type PantheonOrganToggles,
} from '@workspace/core';
import { writeFileAtomicWithRetry } from './organStateStore';
import { MyceliumNetwork, type MyceliumRebalanceResult } from './myceliumNetwork';
import { forEachJsonlLineChunked } from './odrerirBlobStore.js';
import { compactCardForPersistence, hydratePersistedCard } from './compactCardCodec.js';

export const ROM_MAGIC = 'ODROM001';
export const ROM_VERSION = 1;
export const ROM_VERSION_CHUNKED = 3;
export const ROM_HEADER_BYTES = 24; // [8B magic][4B version][4B shardCode][4B recordCount][4B indexOffset]

export type RomShardName = 'public' | 'guild' | 'secret';
export type RomChunkMode = 'fixed' | 'per_file';
export type RomStorageMode = 'monolithic' | 'per_file_chunks';

export interface ShardChunkDirectoryEntry {
  readonly chunkId: string;
  readonly chunkFile: string;
  readonly chunkSha256: string;
  readonly cardCount: number;
  readonly byteLen: number;
}

export function perFileChunkId(
  shard: RomShardName,
  filePath: string,
  chunkIdx?: number,
): string {
  const norm = String(filePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  const h12 = createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 12);
  if (chunkIdx !== undefined && Number.isFinite(chunkIdx)) {
    return `${shard}:f:${h12}:c${Math.max(0, Math.trunc(chunkIdx))}`;
  }
  return `${shard}:f:${h12}`;
}

export interface GiantFileChunkDescriptor {
  readonly canonicalPath: string;
  readonly chunkId: string;
  readonly chunkIndex: number;
  readonly chunkCount: number;
  readonly startByte: number;
  readonly endByte: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly contentSha256: string;
  readonly boundarySha256: string;
}

export interface SplitOversizedFileOptions {
  readonly shard: RomShardName;
  readonly targetBytes: number;
  readonly maxBytes: number;
  readonly symbolLineStarts?: readonly number[];
}

export function computeGiantFileChunkBoundaryHash(params: {
  readonly canonicalPath: string;
  readonly chunkId: string;
  readonly chunkCount: number;
  readonly startByte: number;
  readonly endByte: number;
  readonly contentSha256: string;
}): string {
  return createHash('sha256')
    .update(
      `ODIN_CHUNK_BOUNDARY_V1\0${params.canonicalPath}\0${params.chunkId}\0${params.chunkCount}\0${params.startByte}\0${params.endByte}\0${params.contentSha256}`,
      'utf8',
    )
    .digest('hex');
}

/**
 * Deterministically splits an oversized source file using single-pass newline scanning
 * (zero whole-file `.split('\n')` allocation). Prefers top-level AST declaration line
 * boundaries near `targetBytes`, falling back to newline-aligned byte cuts so no content
 * is ever dropped or truncated.
 */
export function splitOversizedSourceFile(
  canonicalPath: string,
  sourceText: string,
  options: SplitOversizedFileOptions,
): { readonly split: boolean; readonly chunks: readonly GiantFileChunkDescriptor[] } {
  const normPath = String(canonicalPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  const maxBytes = Math.max(256, Math.trunc(options.maxBytes));
  const targetBytes = Math.max(128, Math.min(maxBytes, Math.trunc(options.targetBytes)));
  const totalBytes = Buffer.byteLength(sourceText, 'utf8');
  const fullSha = createHash('sha256').update(sourceText, 'utf8').digest('hex');

  if (totalBytes <= maxBytes) {
    let lineCount = 1;
    let pos = 0;
    while (pos < sourceText.length) {
      const nl = sourceText.indexOf('\n', pos);
      if (nl === -1) break;
      lineCount += 1;
      pos = nl + 1;
    }
    const chunkId = perFileChunkId(options.shard, normPath);
    return {
      split: false,
      chunks: [
        {
          canonicalPath: normPath,
          chunkId,
          chunkIndex: 0,
          chunkCount: 1,
          startByte: 0,
          endByte: totalBytes,
          startLine: 1,
          endLine: lineCount,
          contentSha256: fullSha,
          boundarySha256: computeGiantFileChunkBoundaryHash({
            canonicalPath: normPath,
            chunkId,
            chunkCount: 1,
            startByte: 0,
            endByte: totalBytes,
            contentSha256: fullSha,
          }),
        },
      ],
    };
  }

  const declLineSet = new Set<number>();
  if (Array.isArray(options.symbolLineStarts)) {
    for (let i = 0; i < options.symbolLineStarts.length; i += 1) {
      const ln = Math.trunc(options.symbolLineStarts[i]);
      if (ln > 1) declLineSet.add(ln);
    }
  }

  const rawRanges: Array<{
    startByte: number;
    endByte: number;
    startLine: number;
    endLine: number;
    startChar: number;
    endChar: number;
  }> = [];

  let curStartByte = 0;
  let curStartLine = 1;
  let curStartChar = 0;
  let lastDeclBreak: { byte: number; line: number; char: number } | null = null;
  let byteCursor = 0;
  let charCursor = 0;
  let lineNum = 1;

  while (charCursor < sourceText.length) {
    const nl = sourceText.indexOf('\n', charCursor);
    const lineEndChar = nl === -1 ? sourceText.length : nl + 1;
    const lineBytes = Buffer.byteLength(sourceText.slice(charCursor, lineEndChar), 'utf8');

    if (lineNum > curStartLine && declLineSet.has(lineNum)) {
      const pendingBytes = byteCursor - curStartByte;
      if (pendingBytes >= Math.floor(targetBytes * 0.5) && pendingBytes <= maxBytes) {
        lastDeclBreak = { byte: byteCursor, line: lineNum - 1, char: charCursor };
      }
    }

    if (lineBytes > maxBytes) {
      if (byteCursor > curStartByte) {
        rawRanges.push({
          startByte: curStartByte,
          endByte: byteCursor,
          startLine: curStartLine,
          endLine: Math.max(curStartLine, lineNum - 1),
          startChar: curStartChar,
          endChar: charCursor,
        });
      }
      // Split single oversized line on UTF-8 code-point boundaries (never splitting multi-byte chars or surrogate pairs).
      let segStartChar = charCursor;
      let segStartByte = byteCursor;
      let segBytes = 0;
      let pos = charCursor;
      let posByte = byteCursor;
      while (pos < lineEndChar) {
        const cp = sourceText.codePointAt(pos)!;
        const charStep = cp > 0xffff ? 2 : 1;
        const cpBytes = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
        if (segBytes > 0 && segBytes + cpBytes > maxBytes) {
          rawRanges.push({
            startByte: segStartByte,
            endByte: posByte,
            startLine: lineNum,
            endLine: lineNum,
            startChar: segStartChar,
            endChar: pos,
          });
          segStartChar = pos;
          segStartByte = posByte;
          segBytes = 0;
        }
        segBytes += cpBytes;
        pos += charStep;
        posByte += cpBytes;
      }
      if (segBytes > 0) {
        rawRanges.push({
          startByte: segStartByte,
          endByte: posByte,
          startLine: lineNum,
          endLine: lineNum,
          startChar: segStartChar,
          endChar: pos,
        });
      }
      byteCursor += lineBytes;
      charCursor = lineEndChar;
      lineNum += 1;
      curStartByte = byteCursor;
      curStartChar = charCursor;
      curStartLine = lineNum;
      lastDeclBreak = null;
      continue;
    }

    const nextPendingBytes = byteCursor + lineBytes - curStartByte;
    if (nextPendingBytes > maxBytes && byteCursor > curStartByte) {
      const cut = lastDeclBreak ?? { byte: byteCursor, line: lineNum - 1, char: charCursor };
      rawRanges.push({
        startByte: curStartByte,
        endByte: cut.byte,
        startLine: curStartLine,
        endLine: cut.line,
        startChar: curStartChar,
        endChar: cut.char,
      });
      curStartByte = cut.byte;
      curStartLine = cut.line + 1;
      curStartChar = cut.char;
      lastDeclBreak = null;
    } else if (
      lastDeclBreak &&
      byteCursor + lineBytes - curStartByte >= targetBytes
    ) {
      rawRanges.push({
        startByte: curStartByte,
        endByte: lastDeclBreak.byte,
        startLine: curStartLine,
        endLine: lastDeclBreak.line,
        startChar: curStartChar,
        endChar: lastDeclBreak.char,
      });
      curStartByte = lastDeclBreak.byte;
      curStartLine = lastDeclBreak.line + 1;
      curStartChar = lastDeclBreak.char;
      lastDeclBreak = null;
    }

    byteCursor += lineBytes;
    charCursor = lineEndChar;
    lineNum += 1;
  }

  if (curStartByte < totalBytes || rawRanges.length === 0) {
    rawRanges.push({
      startByte: curStartByte,
      endByte: totalBytes,
      startLine: curStartLine,
      endLine: Math.max(curStartLine, lineNum - 1),
      startChar: curStartChar,
      endChar: sourceText.length,
    });
  }

  const chunkCount = rawRanges.length;
  const chunks: GiantFileChunkDescriptor[] = [];
  for (let idx = 0; idx < chunkCount; idx += 1) {
    const r = rawRanges[idx];
    const chunkId =
      chunkCount === 1
        ? perFileChunkId(options.shard, normPath)
        : perFileChunkId(options.shard, normPath, idx);
    const sliceSha = createHash('sha256')
      .update(sourceText.slice(r.startChar, r.endChar), 'utf8')
      .digest('hex');
    chunks.push({
      canonicalPath: normPath,
      chunkId,
      chunkIndex: idx,
      chunkCount,
      startByte: r.startByte,
      endByte: r.endByte,
      startLine: r.startLine,
      endLine: r.endLine,
      contentSha256: sliceSha,
      boundarySha256: computeGiantFileChunkBoundaryHash({
        canonicalPath: normPath,
        chunkId,
        chunkCount,
        startByte: r.startByte,
        endByte: r.endByte,
        contentSha256: sliceSha,
      }),
    });
  }

  return { split: chunkCount > 1, chunks };
}

export function chunkFilenameForChunkId(chunkId: string): string {
  return `${String(chunkId ?? '').replace(/[^A-Za-z0-9_-]+/g, '_')}.bin`;
}

const SHARD_CODE: Readonly<Record<RomShardName, number>> = {
  public: 0,
  guild: 1,
  secret: 2,
};

export function classifyCardRomShard(card: CoreCardRecord): RomShardName {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'hidden' ||
    clearance === 'author-only'
  ) {
    return 'secret';
  }
  if (clearance === 'known-to-related') {
    return 'guild';
  }
  return 'public';
}

export function allowedShardsForRole(role: ObserverRole): readonly RomShardName[] {
  if (role === 'creator') return ['public', 'guild', 'secret'];
  if (
    role === 'writing-assistant' ||
    role === 'vault-assistant' ||
    role === 'world-assistant' ||
    role === 'narrator'
  ) {
    return ['public', 'guild'];
  }
  return ['public'];
}

export interface RomRecordIndexEntry {
  readonly nuid: string;
  readonly chunkId: string;
  readonly offset: number;
  readonly byteLen: number;
}

export interface CausalChunkCrossing {
  readonly pairKey: string;
  readonly k1: string;
  readonly k2: string;
  readonly edgeCount: number;
  readonly sampleRelTypes: readonly string[];
  readonly crossingHeatMilli: number;
}

export interface Lod2Beacon {
  readonly chunkId: string;
  readonly shard: RomShardName;
  readonly cardCount: number;
  readonly beaconNuids: readonly string[];
  readonly topTags: readonly string[];
  readonly crossingChunkIds: readonly string[];
  readonly totalTbdCount: number;
  heatMilli: number;
}

export interface CausalChunkBuildResult {
  readonly chunks: Map<string, CoreCardRecord[]>;
  readonly chunkIdByNuid: Map<string, string>;
  readonly shardByChunkId: Map<string, RomShardName>;
  readonly crossings: CausalChunkCrossing[];
  readonly beacons: Lod2Beacon[];
}

export interface RomCompileReport {
  readonly romDir: string;
  readonly shardCounts: Record<RomShardName, number>;
  readonly shardBytes: Record<RomShardName, number>;
  readonly chunkCount: number;
  readonly crossingCount: number;
  readonly beaconCount: number;
  readonly crossings: CausalChunkCrossing[];
  readonly beacons: Lod2Beacon[];
  readonly chunkHashes?: Readonly<Record<string, string>>;
  readonly chunkBytes?: Readonly<Record<string, number>>;
}

function cardHasTbd(card: CoreCardRecord): boolean {
  if (typeof card.content === 'string' && card.content.includes('[TBD')) return true;
  for (const val of Object.values(card.fields ?? {})) {
    if (typeof val === 'string' && val.includes('[TBD')) return true;
  }
  return false;
}

/**
 * Partitions cards into deterministic shard-pure causal chunks, computes sorted-pair
 * `k1 < k2` inter-chunk crossings, and emits tiny RAM-pinned LOD 2 beacon summaries.
 */
export function buildCausalChunks(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
  options: {
    readonly chunkSize?: number;
    readonly chunkMode?: RomChunkMode;
    readonly forEachLink?: (
      visitor: (link: Pick<CoreLinkRecord, 'sourceNuid' | 'targetNuid' | 'relationshipType'>) => void,
    ) => void;
  } = {},
): CausalChunkBuildResult {
  const chunkSize = Math.max(1, Math.trunc(options.chunkSize ?? 32));
  const chunkMode: RomChunkMode = options.chunkMode ?? 'fixed';
  const byShard: Record<RomShardName, CoreCardRecord[]> = {
    public: [],
    guild: [],
    secret: [],
  };
  for (const c of cards) {
    if (!c || c.deleted) continue;
    byShard[classifyCardRomShard(c)].push(c);
  }

  const chunks = new Map<string, CoreCardRecord[]>();
  const chunkIdByNuid = new Map<string, string>();
  const shardByChunkId = new Map<string, RomShardName>();

  for (const shard of ['public', 'guild', 'secret'] as const) {
    if (chunkMode === 'per_file') {
      const byFile = new Map<string, CoreCardRecord[]>();
      const fallbackCards: CoreCardRecord[] = [];
      for (const card of byShard[shard]) {
        const explicitChunkId = typeof card.fields?.chunk_id === 'string' ? card.fields.chunk_id.trim() : '';
        const rawFp = typeof card.fields?.file_path === 'string' ? card.fields.file_path.trim() : '';
        if (explicitChunkId) {
          const list = byFile.get(explicitChunkId);
          if (list) list.push(card);
          else byFile.set(explicitChunkId, [card]);
        } else if (rawFp) {
          const cid = perFileChunkId(shard, rawFp);
          const list = byFile.get(cid);
          if (list) list.push(card);
          else byFile.set(cid, [card]);
        } else {
          fallbackCards.push(card);
        }
      }
      for (const cid of Array.from(byFile.keys()).sort(compareCodeUnit)) {
        const slice = byFile.get(cid)!.sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
        chunks.set(cid, slice);
        shardByChunkId.set(cid, shard);
        for (const card of slice) {
          chunkIdByNuid.set(card.nuid, cid);
        }
      }
      if (fallbackCards.length > 0) {
        const sortedFb = fallbackCards.sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
        for (let i = 0; i < sortedFb.length; i += chunkSize) {
          const idx = Math.floor(i / chunkSize);
          const chunkId = `${shard}:c${String(idx).padStart(4, '0')}`;
          const slice = sortedFb.slice(i, i + chunkSize);
          chunks.set(chunkId, slice);
          shardByChunkId.set(chunkId, shard);
          for (const card of slice) {
            chunkIdByNuid.set(card.nuid, chunkId);
          }
        }
      }
    } else {
      const sorted = byShard[shard].sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
      for (let i = 0; i < sorted.length; i += chunkSize) {
        const idx = Math.floor(i / chunkSize);
        const chunkId = `${shard}:c${String(idx).padStart(4, '0')}`;
        const slice = sorted.slice(i, i + chunkSize);
        chunks.set(chunkId, slice);
        shardByChunkId.set(chunkId, shard);
        for (const card of slice) {
          chunkIdByNuid.set(card.nuid, chunkId);
        }
      }
    }
  }
  byShard.public.length = 0;
  byShard.guild.length = 0;
  byShard.secret.length = 0;

  // Strictly sorted-pair k1 < k2 crossings
  const crossingMap = new Map<string, { k1: string; k2: string; count: number; rels: Set<string> }>();
  const crossingNeighbors = new Map<string, Set<string>>();
  const visitLink = (
    l: Pick<CoreLinkRecord, 'sourceNuid' | 'targetNuid' | 'relationshipType'>,
  ): void => {
    const ca = chunkIdByNuid.get(l.sourceNuid);
    const cb = chunkIdByNuid.get(l.targetNuid);
    if (!ca || !cb || ca === cb) return;
    const [k1, k2] = compareCodeUnit(ca, cb) < 0 ? [ca, cb] : [cb, ca];
    const pairKey = `${k1}|${k2}`;
    let entry = crossingMap.get(pairKey);
    if (!entry) {
      entry = { k1, k2, count: 0, rels: new Set() };
      crossingMap.set(pairKey, entry);
    }
    entry.count += 1;
    if (entry.rels.size < 4 && l.relationshipType) {
      entry.rels.add(l.relationshipType);
    }
    let nb1 = crossingNeighbors.get(k1);
    if (!nb1) {
      nb1 = new Set();
      crossingNeighbors.set(k1, nb1);
    }
    nb1.add(k2);
    let nb2 = crossingNeighbors.get(k2);
    if (!nb2) {
      nb2 = new Set();
      crossingNeighbors.set(k2, nb2);
    }
    nb2.add(k1);
  };
  if (options.forEachLink) {
    options.forEachLink(visitLink);
  } else {
    for (const l of links) {
      visitLink(l);
    }
  }

  const crossings: CausalChunkCrossing[] = Array.from(crossingMap.entries())
    .sort(([a], [b]) => compareCodeUnit(a, b))
    .map(([pairKey, e]) => ({
      pairKey,
      k1: e.k1,
      k2: e.k2,
      edgeCount: e.count,
      sampleRelTypes: Array.from(e.rels).sort(compareCodeUnit),
      crossingHeatMilli: Math.min(1000, e.count * 200),
    }));
  crossingMap.clear();

  const beacons: Lod2Beacon[] = [];
  for (const chunkId of Array.from(chunks.keys()).sort(compareCodeUnit)) {
    const slice = chunks.get(chunkId)!;
    const shard = shardByChunkId.get(chunkId)!;
    const tagCounts = new Map<string, number>();
    let totalTbdCount = 0;
    for (const c of slice) {
      if (cardHasTbd(c)) totalTbdCount += 1;
      for (const t of c.tags ?? []) {
        const clean = String(t).trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || compareCodeUnit(a[0], b[0]))
      .slice(0, 5)
      .map(([tag]) => tag);
    const nbIds = Array.from(crossingNeighbors.get(chunkId) ?? []).sort(compareCodeUnit);
    beacons.push({
      chunkId,
      shard,
      cardCount: slice.length,
      beaconNuids: slice.slice(0, 3).map((c) => c.nuid),
      topTags,
      crossingChunkIds: nbIds,
      totalTbdCount,
      heatMilli: Math.min(1000, 100 + nbIds.length * 80 + totalTbdCount * 50),
    });
  }
  crossingNeighbors.clear();

  return { chunks, chunkIdByNuid, shardByChunkId, crossings, beacons };
}

let shardTmpSeq = 0;
const SHARD_WRITE_BATCH_BYTES = 64 * 1024;

function writeAllSync(fd: number, buf: Buffer): void {
  let offset = 0;
  while (offset < buf.byteLength) {
    const written = fs.writeSync(fd, buf, offset, buf.byteLength - offset);
    if (written <= 0) {
      throw new Error('Short write while writing ROM shard file');
    }
    offset += written;
  }
}

function writeShardBinaryFile(
  filePath: string,
  shard: RomShardName,
  chunkEntries: ReadonlyArray<{ chunkId: string; cards: readonly CoreCardRecord[] }>,
): { recordCount: number; totalBytes: number } {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.tmp-${process.pid}-${Date.now()}-${++shardTmpSeq}`;
  const indexEntries: RomRecordIndexEntry[] = [];
  let cursor = ROM_HEADER_BYTES;
  let indexByteLen = 0;
  let fd = -1;
  const pending: Buffer[] = [];
  let pendingBytes = 0;

  const flushPending = (): void => {
    if (pending.length === 0) return;
    if (pending.length === 1) {
      writeAllSync(fd, pending[0]);
    } else {
      writeAllSync(fd, Buffer.concat(pending, pendingBytes));
    }
    pending.length = 0;
    pendingBytes = 0;
  };
  const queueBuf = (buf: Buffer): void => {
    pending.push(buf);
    pendingBytes += buf.byteLength;
    if (pendingBytes >= SHARD_WRITE_BATCH_BYTES) {
      flushPending();
    }
  };

  try {
    fd = fs.openSync(tmpPath, 'w');
    writeAllSync(fd, Buffer.alloc(ROM_HEADER_BYTES));

    for (const { chunkId, cards } of chunkEntries) {
      for (const card of cards) {
        const payload = Buffer.from(JSON.stringify(compactCardForPersistence(card)), 'utf8');
        const lenPrefix = Buffer.allocUnsafe(4);
        lenPrefix.writeUInt32LE(payload.byteLength, 0);
        queueBuf(lenPrefix);
        queueBuf(payload);
        indexEntries.push({
          nuid: card.nuid,
          chunkId,
          offset: cursor + 4,
          byteLen: payload.byteLength,
        });
        cursor += 4 + payload.byteLength;
      }
    }

    const indexOffset = cursor;
    const openBracket = Buffer.from('[', 'utf8');
    queueBuf(openBracket);
    indexByteLen += openBracket.byteLength;
    const commaBuf = Buffer.from(',', 'utf8');
    for (let i = 0; i < indexEntries.length; i += 1) {
      if (i > 0) {
        queueBuf(commaBuf);
        indexByteLen += commaBuf.byteLength;
      }
      const entryBuf = Buffer.from(JSON.stringify(indexEntries[i]), 'utf8');
      queueBuf(entryBuf);
      indexByteLen += entryBuf.byteLength;
    }
    const closeBracket = Buffer.from(']', 'utf8');
    queueBuf(closeBracket);
    indexByteLen += closeBracket.byteLength;
    flushPending();

    const header = Buffer.alloc(ROM_HEADER_BYTES);
    header.write(ROM_MAGIC, 0, 8, 'ascii');
    header.writeUInt32LE(ROM_VERSION, 8);
    header.writeUInt32LE(SHARD_CODE[shard], 12);
    header.writeUInt32LE(indexEntries.length, 16);
    header.writeUInt32LE(indexOffset, 20);
    fs.writeSync(fd, header, 0, ROM_HEADER_BYTES, 0);

    fs.closeSync(fd);
    fd = -1;

    const maxAttempts = 4;
    let renamed = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        fs.renameSync(tmpPath, resolved);
        renamed = true;
        break;
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts) {
          try {
            if (fs.existsSync(resolved)) {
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
    if (!renamed) {
      throw new Error(`Failed to replace ROM shard file: ${resolved}`);
    }
    return { recordCount: indexEntries.length, totalBytes: indexOffset + indexByteLen };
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

function writeRomChunkBinaryFile(
  filePath: string,
  shard: RomShardName,
  chunkId: string,
  cards: readonly CoreCardRecord[],
): { recordCount: number; totalBytes: number; sha256: string } {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.tmp-${process.pid}-${Date.now()}-${++shardTmpSeq}`;
  const sortedCards = [...cards].sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
  const indexEntries: RomRecordIndexEntry[] = [];
  let cursor = ROM_HEADER_BYTES;
  const payloadChunks: Buffer[] = [];
  for (const card of sortedCards) {
    const payload = Buffer.from(JSON.stringify(compactCardForPersistence(card)), 'utf8');
    const lenPrefix = Buffer.allocUnsafe(4);
    lenPrefix.writeUInt32LE(payload.byteLength, 0);
    payloadChunks.push(lenPrefix, payload);
    indexEntries.push({
      nuid: card.nuid,
      chunkId,
      offset: cursor + 4,
      byteLen: payload.byteLength,
    });
    cursor += 4 + payload.byteLength;
  }
  const indexBuf = Buffer.from(JSON.stringify(indexEntries), 'utf8');
  const header = Buffer.alloc(ROM_HEADER_BYTES);
  header.write(ROM_MAGIC, 0, 8, 'ascii');
  header.writeUInt32LE(ROM_VERSION, 8);
  header.writeUInt32LE(SHARD_CODE[shard], 12);
  header.writeUInt32LE(indexEntries.length, 16);
  header.writeUInt32LE(cursor, 20);

  const fullBuf = Buffer.concat([header, ...payloadChunks, indexBuf], cursor + indexBuf.byteLength);
  const sha256 = createHash('sha256').update(fullBuf).digest('hex');

  let fd = -1;
  try {
    fd = fs.openSync(tmpPath, 'w');
    writeAllSync(fd, fullBuf);
    fs.closeSync(fd);
    fd = -1;
    const maxAttempts = 4;
    let renamed = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        fs.renameSync(tmpPath, resolved);
        renamed = true;
        break;
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts) {
          try {
            if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
          } catch {
            // retry rename
          }
          continue;
        }
        throw err;
      }
    }
    if (!renamed) throw new Error(`Failed to replace ROM chunk file: ${resolved}`);
    return { recordCount: indexEntries.length, totalBytes: fullBuf.byteLength, sha256 };
  } catch (err) {
    if (fd !== -1) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw err;
  }
}

export function writeRomChunkFile(
  romDir: string,
  shard: RomShardName,
  chunkId: string,
  cards: readonly CoreCardRecord[],
): ShardChunkDirectoryEntry {
  const chunkFile = chunkFilenameForChunkId(chunkId);
  const absPath = path.join(path.resolve(romDir), 'chunks', shard, chunkFile);
  const written = writeRomChunkBinaryFile(absPath, shard, chunkId, cards);
  return {
    chunkId,
    chunkFile,
    chunkSha256: written.sha256,
    cardCount: written.recordCount,
    byteLen: written.totalBytes,
  };
}

export function removeRomChunkFile(
  romDir: string,
  shard: RomShardName,
  chunkId: string,
): boolean {
  const chunkFile = chunkFilenameForChunkId(chunkId);
  const absPath = path.join(path.resolve(romDir), 'chunks', shard, chunkFile);
  if (!fs.existsSync(absPath)) return false;
  fs.unlinkSync(absPath);
  return true;
}

export function writeShardChunkDirectory(
  romDir: string,
  shard: RomShardName,
  entries: readonly ShardChunkDirectoryEntry[],
): { recordCount: number; totalBytes: number } {
  const resolved = path.join(path.resolve(romDir), `${shard}.bin`);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const sorted = [...entries].sort((a, b) => compareCodeUnit(a.chunkId, b.chunkId));
  let recordCount = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    recordCount += sorted[i].cardCount;
  }
  const indexBuf = Buffer.from(JSON.stringify(sorted), 'utf8');
  const header = Buffer.alloc(ROM_HEADER_BYTES);
  header.write(ROM_MAGIC, 0, 8, 'ascii');
  header.writeUInt32LE(ROM_VERSION_CHUNKED, 8);
  header.writeUInt32LE(SHARD_CODE[shard], 12);
  header.writeUInt32LE(recordCount, 16);
  header.writeUInt32LE(ROM_HEADER_BYTES, 20);
  const fullBuf = Buffer.concat([header, indexBuf], ROM_HEADER_BYTES + indexBuf.byteLength);

  const tmpPath = `${resolved}.tmp-${process.pid}-${Date.now()}-${++shardTmpSeq}`;
  let fd = -1;
  try {
    fd = fs.openSync(tmpPath, 'w');
    writeAllSync(fd, fullBuf);
    fs.closeSync(fd);
    fd = -1;
    const maxAttempts = 4;
    let renamed = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        fs.renameSync(tmpPath, resolved);
        renamed = true;
        break;
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts) {
          try {
            if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
          } catch {
            // retry rename
          }
          continue;
        }
        throw err;
      }
    }
    if (!renamed) throw new Error(`Failed to replace ROM shard directory: ${resolved}`);
    return { recordCount, totalBytes: fullBuf.byteLength };
  } catch (err) {
    if (fd !== -1) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw err;
  }
}

interface ShardManifestFile {
  readonly version: 1;
  readonly magic: string;
  readonly shardCounts: Record<RomShardName, number>;
  readonly beaconsByShard: Record<RomShardName, Lod2Beacon[]>;
  readonly crossingsByShard: Record<RomShardName, CausalChunkCrossing[]>;
}

/**
 * Compiles settled canon into 3 OS-isolated binary ROM shards (`public.bin`, `guild.bin`, `secret.bin`)
 * plus a shard-partitioned `manifest.json` so secret beacons/crossings never leak to public readers.
 */
export function compileSealShardedRom(
  romDir: string,
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[] = [],
  options: {
    readonly chunkSize?: number;
    readonly chunkMode?: RomChunkMode;
    readonly storageMode?: RomStorageMode;
    readonly omitReportArrays?: boolean;
    readonly forEachLink?: (
      visitor: (link: Pick<CoreLinkRecord, 'sourceNuid' | 'targetNuid' | 'relationshipType'>) => void,
    ) => void;
  } = {},
): RomCompileReport {
  const resolvedDir = path.resolve(romDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const storageMode: RomStorageMode = options.storageMode ?? 'monolithic';
  const built = buildCausalChunks(cards, links, options);
  const chunkCount = built.chunks.size;
  built.chunkIdByNuid.clear();

  const shardChunkLists: Record<RomShardName, Array<{ chunkId: string; cards: CoreCardRecord[] }>> = {
    public: [],
    guild: [],
    secret: [],
  };
  for (const chunkId of Array.from(built.chunks.keys()).sort(compareCodeUnit)) {
    const shard = built.shardByChunkId.get(chunkId)!;
    shardChunkLists[shard].push({ chunkId, cards: built.chunks.get(chunkId)! });
  }

  const shardCounts: Record<RomShardName, number> = { public: 0, guild: 0, secret: 0 };
  const shardBytes: Record<RomShardName, number> = { public: 0, guild: 0, secret: 0 };
  const chunkHashes: Record<string, string> | undefined =
    storageMode === 'per_file_chunks' ? {} : undefined;
  const chunkBytes: Record<string, number> | undefined =
    storageMode === 'per_file_chunks' ? {} : undefined;

  for (const shard of ['public', 'guild', 'secret'] as const) {
    if (storageMode === 'per_file_chunks') {
      const shardChunksDir = path.join(resolvedDir, 'chunks', shard);
      fs.mkdirSync(shardChunksDir, { recursive: true });
      const keepFiles = new Set<string>();
      const dirEntries: ShardChunkDirectoryEntry[] = [];
      let sumChunkBytes = 0;
      for (const item of shardChunkLists[shard]) {
        const entry = writeRomChunkFile(resolvedDir, shard, item.chunkId, item.cards);
        keepFiles.add(entry.chunkFile);
        dirEntries.push(entry);
        sumChunkBytes += entry.byteLen;
        if (chunkHashes) chunkHashes[item.chunkId] = entry.chunkSha256;
        if (chunkBytes) chunkBytes[item.chunkId] = entry.byteLen;
        built.chunks.delete(item.chunkId);
      }
      for (const existingName of fs.readdirSync(shardChunksDir)) {
        if (existingName.endsWith('.bin') && !keepFiles.has(existingName)) {
          try {
            fs.unlinkSync(path.join(shardChunksDir, existingName));
          } catch {
            // ignore stale cleanup error
          }
        }
      }
      const dirWritten = writeShardChunkDirectory(resolvedDir, shard, dirEntries);
      shardCounts[shard] = dirWritten.recordCount;
      shardBytes[shard] = sumChunkBytes + dirWritten.totalBytes;
      shardChunkLists[shard].length = 0;
    } else {
      const written = writeShardBinaryFile(
        path.join(resolvedDir, `${shard}.bin`),
        shard,
        shardChunkLists[shard],
      );
      shardCounts[shard] = written.recordCount;
      shardBytes[shard] = written.totalBytes;
      for (const item of shardChunkLists[shard]) {
        built.chunks.delete(item.chunkId);
      }
      shardChunkLists[shard].length = 0;
    }
  }
  built.chunks.clear();

  const crossingCount = built.crossings.length;
  const beaconCount = built.beacons.length;

  const beaconsByShard: Record<RomShardName, Lod2Beacon[]> = {
    public: [],
    guild: [],
    secret: [],
  };
  for (const b of built.beacons) {
    beaconsByShard[b.shard].push(b);
  }

  // Only store a crossing inside the highest-sensitivity shard involved so lower roles never see secret chunk IDs
  const rankShard = (s: RomShardName): number => SHARD_CODE[s];
  const crossingsByShard: Record<RomShardName, CausalChunkCrossing[]> = {
    public: [],
    guild: [],
    secret: [],
  };
  for (const c of built.crossings) {
    const s1 = built.shardByChunkId.get(c.k1) ?? 'public';
    const s2 = built.shardByChunkId.get(c.k2) ?? 'public';
    const targetShard = rankShard(s1) >= rankShard(s2) ? s1 : s2;
    crossingsByShard[targetShard].push(c);
  }
  built.shardByChunkId.clear();

  const manifest: ShardManifestFile = {
    version: 1,
    magic: ROM_MAGIC,
    shardCounts,
    beaconsByShard,
    crossingsByShard,
  };
  writeFileAtomicWithRetry(path.join(resolvedDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');

  if (options.omitReportArrays) {
    beaconsByShard.public.length = 0;
    beaconsByShard.guild.length = 0;
    beaconsByShard.secret.length = 0;
    crossingsByShard.public.length = 0;
    crossingsByShard.guild.length = 0;
    crossingsByShard.secret.length = 0;
    built.beacons.length = 0;
    built.crossings.length = 0;
  }

  return {
    romDir: resolvedDir,
    shardCounts,
    shardBytes,
    chunkCount,
    crossingCount,
    beaconCount,
    crossings: options.omitReportArrays ? [] : built.crossings,
    beacons: options.omitReportArrays ? [] : built.beacons,
    ...(chunkHashes ? { chunkHashes } : {}),
    ...(chunkBytes ? { chunkBytes } : {}),
  };
}

/**
 * OS-level Heimdall-isolated binary ROM reader.
 * Opens file descriptors (`fs.openSync`) ONLY for shards allowed by `role` and reads
 * card bodies on demand via exact byte-offset `fs.readSync` (`pread`) outside V8 heap.
 */
export class SealShardedRomReader {
  public readonly romDir: string;
  public readonly role: ObserverRole;
  private readonly fds = new Map<RomShardName, number>();
  private readonly chunkFdCache = new Map<string, number>();
  private readonly nuidIndex = new Map<string, { shard: RomShardName; entry: RomRecordIndexEntry; chunkFile?: string }>();
  private readonly chunkIndex = new Map<string, Array<{ shard: RomShardName; entry: RomRecordIndexEntry; chunkFile?: string }>>();
  private readonly pinnedBeacons: Lod2Beacon[] = [];
  private readonly visibleCrossings: CausalChunkCrossing[] = [];
  private closed = false;

  public constructor(
    romDir: string,
    role: ObserverRole,
    options?: { readonly nuidOnly?: boolean },
  ) {
    this.romDir = path.resolve(romDir);
    this.role = role;
    const nuidOnly = Boolean(options?.nuidOnly);
    const allowed = allowedShardsForRole(role);

    try {
      for (const shard of allowed) {
        const shardPath = path.join(this.romDir, `${shard}.bin`);
        if (!fs.existsSync(shardPath)) continue;
        const fd = fs.openSync(shardPath, 'r');
        this.fds.set(shard, fd);

        const stat = fs.fstatSync(fd);
        if (stat.size < ROM_HEADER_BYTES) {
          throw new Error(
            `ROM_CORRUPT: Invalid ROM header size (${stat.size} < ${ROM_HEADER_BYTES}) in ${shardPath}`,
          );
        }
        const hdr = Buffer.allocUnsafe(ROM_HEADER_BYTES);
        const hdrRead = fs.readSync(fd, hdr, 0, ROM_HEADER_BYTES, 0);
        if (hdrRead !== ROM_HEADER_BYTES) {
          throw new Error(`ROM_CORRUPT: Short ROM header read in ${shardPath}`);
        }
        if (hdr.subarray(0, 8).toString('ascii') !== ROM_MAGIC) {
          throw new Error(`ROM_CORRUPT: Invalid ROM magic in ${shardPath}`);
        }
        const version = hdr.readUInt32LE(8);
        if (version !== ROM_VERSION && version !== ROM_VERSION_CHUNKED) {
          throw new Error(
            `ROM_VERSION_MISMATCH: Unsupported ROM version ${version} in ${shardPath} (expected ${ROM_VERSION} or ${ROM_VERSION_CHUNKED})`,
          );
        }
        const indexOffset = hdr.readUInt32LE(20);
        if (indexOffset < ROM_HEADER_BYTES || indexOffset > stat.size) {
          throw new Error(
            `ROM_CORRUPT: Invalid ROM index offset ${indexOffset} (size=${stat.size}) in ${shardPath}`,
          );
        }
        const indexLen = stat.size - indexOffset;
        if (indexLen <= 0) {
          throw new Error(`ROM_CORRUPT: Empty ROM index section in ${shardPath}`);
        }

        const idxBuf = Buffer.allocUnsafe(indexLen);
        fs.readSync(fd, idxBuf, 0, indexLen, indexOffset);

        if (version === ROM_VERSION_CHUNKED) {
          const dirEntries = JSON.parse(idxBuf.toString('utf8')) as ShardChunkDirectoryEntry[];
          for (const dirEntry of dirEntries) {
            if (!dirEntry || typeof dirEntry.chunkFile !== 'string') continue;
            const chunkPath = path.join(this.romDir, 'chunks', shard, dirEntry.chunkFile);
            if (!fs.existsSync(chunkPath)) continue;
            let cfd = -1;
            try {
              cfd = fs.openSync(chunkPath, 'r');
              const cStat = fs.fstatSync(cfd);
              if (cStat.size < ROM_HEADER_BYTES) {
                throw new Error(`ROM_CORRUPT: Invalid chunk header size in ${chunkPath}`);
              }
              const cHdr = Buffer.allocUnsafe(ROM_HEADER_BYTES);
              fs.readSync(cfd, cHdr, 0, ROM_HEADER_BYTES, 0);
              if (cHdr.subarray(0, 8).toString('ascii') !== ROM_MAGIC) {
                throw new Error(`ROM_CORRUPT: Invalid chunk magic in ${chunkPath}`);
              }
              const cIdxOffset = cHdr.readUInt32LE(20);
              const cIdxLen = cStat.size - cIdxOffset;
              if (cIdxOffset < ROM_HEADER_BYTES || cIdxLen <= 0) {
                throw new Error(`ROM_CORRUPT: Invalid chunk index bounds in ${chunkPath}`);
              }
              const cIdxBuf = Buffer.allocUnsafe(cIdxLen);
              fs.readSync(cfd, cIdxBuf, 0, cIdxLen, cIdxOffset);
              const entries = JSON.parse(cIdxBuf.toString('utf8')) as RomRecordIndexEntry[];
              for (const entry of entries) {
                const rec = { shard, entry, chunkFile: dirEntry.chunkFile };
                this.nuidIndex.set(entry.nuid, rec);
                if (!nuidOnly) {
                  const list = this.chunkIndex.get(entry.chunkId) ?? [];
                  list.push(rec);
                  this.chunkIndex.set(entry.chunkId, list);
                }
              }
            } finally {
              if (cfd >= 0) {
                try {
                  fs.closeSync(cfd);
                } catch {
                  // ignore close error
                }
              }
            }
          }
        } else {
          const entries = JSON.parse(idxBuf.toString('utf8')) as RomRecordIndexEntry[];
          for (const entry of entries) {
            this.nuidIndex.set(entry.nuid, { shard, entry });
            if (!nuidOnly) {
              const list = this.chunkIndex.get(entry.chunkId) ?? [];
              list.push({ shard, entry });
              this.chunkIndex.set(entry.chunkId, list);
            }
          }
        }
      }
    } catch (err) {
      this.close();
      throw err;
    }

          if (!nuidOnly) {
            const manifestPath = path.join(this.romDir, 'manifest.json');
            if (fs.existsSync(manifestPath)) {
              const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ShardManifestFile;
              for (const shard of allowed) {
                for (const b of manifest.beaconsByShard?.[shard] ?? []) {
                  this.pinnedBeacons.push({ ...b });
                }
                for (const c of manifest.crossingsByShard?.[shard] ?? []) {
                  this.visibleCrossings.push({ ...c });
                }
              }
            }
          }
        }

  public getOpenedShards(): RomShardName[] {
    return Array.from(this.fds.keys());
  }

  public getPinnedLod2Beacons(): readonly Lod2Beacon[] {
    return this.pinnedBeacons;
  }

  public getVisibleCrossings(): readonly CausalChunkCrossing[] {
    return this.visibleCrossings;
  }

  public listIndexedNuids(): string[] {
    return Array.from(this.nuidIndex.keys()).sort(compareCodeUnit);
  }

  public listChunkIds(): string[] {
    return Array.from(this.chunkIndex.keys()).sort(compareCodeUnit);
  }

  public hasNuid(nuid: string): boolean {
    return !this.closed && this.nuidIndex.has(nuid);
  }

  private getFdForHit(hit: { shard: RomShardName; chunkFile?: string }): number | undefined {
    if (!hit.chunkFile) return this.fds.get(hit.shard);
    const key = `${hit.shard}/${hit.chunkFile}`;
    const cached = this.chunkFdCache.get(key);
    if (cached !== undefined) {
      this.chunkFdCache.delete(key);
      this.chunkFdCache.set(key, cached);
      return cached;
    }
    const chunkPath = path.join(this.romDir, 'chunks', hit.shard, hit.chunkFile);
    if (!fs.existsSync(chunkPath)) return undefined;
    const fd = fs.openSync(chunkPath, 'r');
    this.chunkFdCache.set(key, fd);
    if (this.chunkFdCache.size > 4) {
      const oldestKey = this.chunkFdCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldFd = this.chunkFdCache.get(oldestKey);
        this.chunkFdCache.delete(oldestKey);
        if (oldFd !== undefined) {
          try {
            fs.closeSync(oldFd);
          } catch {
            // ignore close error
          }
        }
      }
    }
    return fd;
  }

  public readCardByNuid(nuid: string): CoreCardRecord | null {
    if (this.closed) return null;
    const hit = this.nuidIndex.get(nuid);
    if (!hit) return null;
    const fd = this.getFdForHit(hit);
    if (fd === undefined) return null;
    const buf = Buffer.allocUnsafe(hit.entry.byteLen);
    const read = fs.readSync(fd, buf, 0, hit.entry.byteLen, hit.entry.offset);
    if (read !== hit.entry.byteLen) return null;
    return hydratePersistedCard(JSON.parse(buf.toString('utf8')));
  }

  public readChunkCards(chunkId: string): CoreCardRecord[] {
    if (this.closed) return [];
    const list = this.chunkIndex.get(chunkId);
    if (!list) return [];
    const out: CoreCardRecord[] = [];
    for (const hit of list) {
      const fd = this.getFdForHit(hit);
      if (fd === undefined) continue;
      const buf = Buffer.allocUnsafe(hit.entry.byteLen);
      const read = fs.readSync(fd, buf, 0, hit.entry.byteLen, hit.entry.offset);
      if (read === hit.entry.byteLen) {
        out.push(hydratePersistedCard(JSON.parse(buf.toString('utf8'))));
      }
    }
    return out;
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const fd of this.chunkFdCache.values()) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    this.chunkFdCache.clear();
    for (const fd of this.fds.values()) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    this.fds.clear();
    this.nuidIndex.clear();
    this.chunkIndex.clear();
    this.pinnedBeacons.length = 0;
    this.visibleCrossings.length = 0;
  }
}

interface WalDeltaRecord {
  readonly type?: 'rom_overlay';
  readonly op: 'put' | 'delete';
  readonly nuid: string;
  readonly card?: CoreCardRecord;
  readonly seq: number;
}

/**
 * Tiny RAM/WAL delta overlay for live edits, `[TBD]` nodes, and O(1) zero-copy Valkyrie forks.
 * Never mutates immutable binary ROM files on disk.
 */
export class VaultDeltaOverlay {
  public readonly id: string;
  public readonly walPath: string | null;
  public readonly parent: VaultDeltaOverlay | null;
  public readonly romReader: SealShardedRomReader | null;
  private readonly edits = new Map<string, CoreCardRecord>();
  private readonly deleted = new Set<string>();
  private seq = 0;

  public constructor(
    options: {
      readonly id?: string;
      readonly walPath?: string;
      readonly parent?: VaultDeltaOverlay;
      readonly romReader?: SealShardedRomReader;
    } = {},
  ) {
    this.id = options.id ?? 'main-delta';
    this.walPath = options.walPath ? path.resolve(options.walPath) : null;
    this.parent = options.parent ?? null;
    this.romReader = options.romReader ?? options.parent?.romReader ?? null;
    if (this.walPath && fs.existsSync(this.walPath)) {
      this.replayWal();
    }
  }

  private appendWal(rec: WalDeltaRecord): void {
    if (!this.walPath) return;
    fs.mkdirSync(path.dirname(this.walPath), { recursive: true });
    fs.appendFileSync(this.walPath, `${JSON.stringify({ type: 'rom_overlay', ...rec })}\n`, 'utf8');
  }

  public replayWal(): number {
    if (!this.walPath || !fs.existsSync(this.walPath)) return 0;
    let replayed = 0;
    forEachJsonlLineChunked(this.walPath, (line) => {
      if (line.indexOf('"put"') === -1 && line.indexOf('"delete"') === -1) return;
      let rec: {
        type?: unknown;
        op?: unknown;
        nuid?: unknown;
        card?: CoreCardRecord;
        seq?: unknown;
      };
      try {
        rec = JSON.parse(line) as {
          type?: unknown;
          op?: unknown;
          nuid?: unknown;
          card?: CoreCardRecord;
          seq?: unknown;
        };
      } catch {
        return;
      }
      if (rec.type === 'vault_checkpoint' || rec.type === 'changes_spill') return;
      if (rec.type !== undefined && rec.type !== 'rom_overlay') return;
      if (typeof rec.nuid !== 'string' || !rec.nuid) return;
      if (rec.op === 'put' && rec.card) {
        this.deleted.delete(rec.nuid);
        this.edits.set(rec.nuid, rec.card);
        replayed += 1;
      } else if (rec.op === 'delete') {
        this.edits.delete(rec.nuid);
        this.deleted.add(rec.nuid);
        replayed += 1;
      } else {
        return;
      }
      if (typeof rec.seq === 'number' && rec.seq > this.seq) this.seq = rec.seq;
    });
    return replayed;
  }

  public putCard(card: CoreCardRecord): void {
    this.seq += 1;
    this.deleted.delete(card.nuid);
    this.edits.set(card.nuid, card);
    this.appendWal({ op: 'put', nuid: card.nuid, card, seq: this.seq });
  }

  public deleteCard(nuid: string): void {
    this.seq += 1;
    this.edits.delete(nuid);
    this.deleted.add(nuid);
    this.appendWal({ op: 'delete', nuid, seq: this.seq });
  }

  private getDeltaOnlyCard(nuid: string): CoreCardRecord | null {
    if (this.deleted.has(nuid)) return null;
    const local = this.edits.get(nuid);
    if (local) return local;
    return this.parent ? this.parent.getDeltaOnlyCard(nuid) : null;
  }

  private hasDeltaOnlyCard(nuid: string): boolean {
    if (this.deleted.has(nuid)) return false;
    if (this.edits.has(nuid)) return true;
    return this.parent ? this.parent.hasDeltaOnlyCard(nuid) : false;
  }

  public getCard(nuid: string): CoreCardRecord | null {
    if (this.deleted.has(nuid)) return null;
    const local = this.edits.get(nuid);
    if (local) return local;
    if (this.parent) {
      const parentHasDifferentReader =
        Boolean(this.romReader && this.parent.romReader && this.parent.romReader !== this.romReader);
      const fromParent = parentHasDifferentReader
        ? this.parent.getDeltaOnlyCard(nuid)
        : this.parent.getCard(nuid);
      if (fromParent !== null) return fromParent;
      if (this.parent.isDeleted(nuid)) return null;
    }
    return this.romReader ? this.romReader.readCardByNuid(nuid) : null;
  }

  public isDeleted(nuid: string): boolean {
    if (this.deleted.has(nuid)) return true;
    if (this.edits.has(nuid)) return false;
    return this.parent ? this.parent.isDeleted(nuid) : false;
  }

  public hasLocalEdit(nuid: string): boolean {
    return this.edits.has(nuid);
  }

  public getLocalEdit(nuid: string): CoreCardRecord | undefined {
    return this.edits.get(nuid);
  }

  public hasCard(nuid: string): boolean {
    if (this.deleted.has(nuid)) return false;
    if (this.edits.has(nuid)) return true;
    if (this.parent) {
      if (this.parent.isDeleted(nuid)) return false;
      const parentHasDifferentReader =
        Boolean(this.romReader && this.parent.romReader && this.parent.romReader !== this.romReader);
      const inParent = parentHasDifferentReader
        ? this.parent.hasDeltaOnlyCard(nuid)
        : this.parent.hasCard(nuid);
      if (inParent) return true;
    }
    return this.romReader ? this.romReader.hasNuid(nuid) : false;
  }

  public listVisibleNuids(): string[] {
    const out = new Set<string>();
    if (this.romReader) {
      for (const nuid of this.romReader.listIndexedNuids()) out.add(nuid);
    }
    if (this.parent) {
      for (const nuid of this.parent.listVisibleNuids()) out.add(nuid);
    }
    for (const nuid of this.edits.keys()) out.add(nuid);
    for (const nuid of this.deleted) out.delete(nuid);
    return Array.from(out).sort(compareCodeUnit);
  }

  public getDeltaCounts(): { edits: number; tombstones: number } {
    return { edits: this.edits.size, tombstones: this.deleted.size };
  }

  /** O(1) zero-copy Valkyrie fork sharing the parent overlay and immutable ROM reader. */
  public fork(forkId: string): VaultDeltaOverlay {
    return new VaultDeltaOverlay({
      id: forkId,
      parent: this,
      romReader: this.romReader ?? undefined,
    });
  }

  /** Promotes accepted edits & tombstones into the parent overlay under a single merge pass. */
  public mergeIntoParent(): number {
    if (!this.parent) return 0;
    let merged = 0;
    for (const card of this.edits.values()) {
      this.parent.putCard(card);
      merged += 1;
    }
    for (const nuid of this.deleted) {
      this.parent.deleteCard(nuid);
      merged += 1;
    }
    this.edits.clear();
    this.deleted.clear();
    return merged;
  }
}

/**
 * Slime-mold / RSP heat-driven chunk pager keeping LOD 2 beacons pinned in RAM
 * and evicting the lowest-`heatMilli` chunk rather than plain LRU.
 */
export class SlimeMoldChunkPager {
  public readonly romReader: SealShardedRomReader;
  public readonly maxHotChunks: number;
  private readonly hotChunks = new Map<string, CoreCardRecord[]>();
  private readonly heatByChunk = new Map<string, number>();
  private readonly pinnedBeacons: Map<string, Lod2Beacon>;

  public constructor(
    romReader: SealShardedRomReader,
    options: { readonly maxHotChunks?: number } = {},
  ) {
    this.romReader = romReader;
    this.maxHotChunks = Math.max(1, Math.trunc(options.maxHotChunks ?? 4));
    this.pinnedBeacons = new Map();
    for (const b of romReader.getPinnedLod2Beacons()) {
      this.pinnedBeacons.set(b.chunkId, { ...b });
      this.heatByChunk.set(b.chunkId, Math.max(0, Math.min(1000, Math.trunc(b.heatMilli))));
    }
  }

  public getPinnedBeacons(): readonly Lod2Beacon[] {
    return Array.from(this.pinnedBeacons.values());
  }

  public getChunkHeatMilli(chunkId: string): number {
    return this.heatByChunk.get(chunkId) ?? 0;
  }

  public getHotChunkIds(): string[] {
    return Array.from(this.hotChunks.keys()).sort(compareCodeUnit);
  }

  public recordRspHeat(chunkId: string, deltaMilli: number): number {
    const prev = this.heatByChunk.get(chunkId) ?? 0;
    const next = Math.max(0, Math.min(1000, Math.trunc(prev + deltaMilli)));
    this.heatByChunk.set(chunkId, next);
    const beacon = this.pinnedBeacons.get(chunkId);
    if (beacon) beacon.heatMilli = next;
    return next;
  }

  public recordAccessFlux(chunkId: string, boostMilli = 80): number {
    return this.recordRspHeat(chunkId, Math.max(1, Math.trunc(boostMilli)));
  }

  public evaporateHeat(decayMilli = 25): void {
    const d = Math.max(0, Math.trunc(decayMilli));
    for (const [cid, h] of this.heatByChunk.entries()) {
      const next = Math.max(0, h - d);
      this.heatByChunk.set(cid, next);
      const beacon = this.pinnedBeacons.get(cid);
      if (beacon) beacon.heatMilli = next;
    }
  }

  /**
   * Opt-in Phase 7C Echo State relevance cooling over pinned `Lod2Beacon.heatMilli` entries.
   * Synchronizes `heatByChunk` without mutating any ROM shards or canon facts.
   */
  public coolWithEchoState(
    reservoir: {
      coolBeaconList<T extends { readonly chunkId: string; heatMilli: number }>(
        beacons: readonly T[],
        turns?: number,
      ): {
        readonly cooledCount: number;
        readonly meanHeatBeforeMilli: number;
        readonly meanHeatAfterMilli: number;
      };
    },
    turns = 1,
  ): {
    readonly cooledCount: number;
    readonly meanHeatBeforeMilli: number;
    readonly meanHeatAfterMilli: number;
  } {
    const list = Array.from(this.pinnedBeacons.values());
    const report = reservoir.coolBeaconList(list, turns);
    for (const b of list) {
      this.heatByChunk.set(b.chunkId, b.heatMilli);
    }
    return report;
  }

  private evictColdestIfNeeded(excludeChunkId: string): void {
    while (this.hotChunks.size >= this.maxHotChunks) {
      let coldestId: string | null = null;
      let coldestHeat = Number.POSITIVE_INFINITY;
      for (const cid of this.hotChunks.keys()) {
        if (cid === excludeChunkId) continue;
        const h = this.heatByChunk.get(cid) ?? 0;
        if (h < coldestHeat || (h === coldestHeat && coldestId !== null && compareCodeUnit(cid, coldestId) < 0)) {
          coldestHeat = h;
          coldestId = cid;
        }
      }
      if (!coldestId) break;
      this.hotChunks.delete(coldestId);
    }
  }

  public pageInChunk(
    chunkId: string,
    options: { readonly prefetchHotCrossings?: boolean; readonly crossingHeatThresholdMilli?: number } = {},
  ): CoreCardRecord[] {
    const cached = this.hotChunks.get(chunkId);
    if (cached) {
      this.recordAccessFlux(chunkId, 50);
      return cached;
    }
    this.evictColdestIfNeeded(chunkId);
    const loaded = this.romReader.readChunkCards(chunkId);
    this.hotChunks.set(chunkId, loaded);
    this.recordAccessFlux(chunkId, 40);

    if (options.prefetchHotCrossings) {
      const threshold = Math.max(0, Math.min(1000, Math.trunc(options.crossingHeatThresholdMilli ?? 200)));
      const beacon = this.pinnedBeacons.get(chunkId);
      if (beacon) {
        for (const nbId of beacon.crossingChunkIds) {
          if (this.hotChunks.size >= this.maxHotChunks) break;
          if (this.hotChunks.has(nbId)) continue;
          if (this.getChunkHeatMilli(nbId) >= threshold) {
            this.hotChunks.set(nbId, this.romReader.readChunkCards(nbId));
          }
        }
      }
    }
    return loaded;
  }

  /**
   * Opt-in Phase 7C Ratatoskr (`MyceliumNetwork`) hook rebalancing verification bandwidth
   * from this pager's pinned shard beacons (logs strictly Heimdall-cleared public/guild summaries).
   */
  public rebalanceWithMycelium<TResult>(
    network: {
      rebalanceVerificationBudgets(options: {
        readonly pager: SlimeMoldChunkPager;
        readonly foundryLogger?: unknown;
        readonly cycleTick?: number;
      }): TResult;
    },
    options: { readonly foundryLogger?: unknown; readonly cycleTick?: number } = {},
  ): TResult {
    return network.rebalanceVerificationBudgets({
      pager: this,
      ...(options.foundryLogger ? { foundryLogger: options.foundryLogger } : {}),
      ...(options.cycleTick !== undefined ? { cycleTick: options.cycleTick } : {}),
    });
  }
}

/**
 * Hot-swappable Cartridge Console managing mounted seal-sharded ROM readers
 * and zero-copy Valkyrie fork overlays.
 */
export class CartridgeConsole {
  public readonly delta: VaultDeltaOverlay;
  private readonly mounted = new Map<string, SealShardedRomReader>();
  private mycelium: MyceliumNetwork | null = null;
  private readonly organToggles?: Partial<PantheonOrganToggles>;

  public constructor(options: { readonly walPath?: string; readonly organToggles?: Partial<PantheonOrganToggles> } = {}) {
    this.delta = new VaultDeltaOverlay({ id: 'console-delta', walPath: options.walPath });
    this.organToggles = options.organToggles;
  }

  public isRatatoskrActive(envMap?: Readonly<Record<string, string | undefined>>): boolean {
    return resolvePantheonOrganToggles(envMap, this.organToggles).ratatoskr && this.mounted.size >= 2;
  }

  /**
   * Returns the lazily allocated Ratatoskr `MyceliumNetwork` strictly when >= 2 cartridges
   * are mounted AND the `ODIN_ORGAN_RATATOSKR` kill-switch is enabled (zero single-vault overhead).
   */
  public getMyceliumNetwork(envMap?: Readonly<Record<string, string | undefined>>): MyceliumNetwork | null {
    if (!this.isRatatoskrActive(envMap)) {
      return null;
    }
    if (!this.mycelium) {
      this.mycelium = new MyceliumNetwork();
    }
    return this.mycelium;
  }

  public rebalanceMultiCartridgeBudgets(
    options: { readonly envMap?: Readonly<Record<string, string | undefined>>; readonly cycleTick?: number } = {},
  ): {
    readonly active: boolean;
    readonly reason: string;
    readonly mountedCount: number;
    readonly report: MyceliumRebalanceResult | null;
  } {
    const enabled = resolvePantheonOrganToggles(options.envMap, this.organToggles).ratatoskr;
    const mountedCount = this.mounted.size;
    if (!enabled) {
      return { active: false, reason: 'killed_by_toggle', mountedCount, report: null };
    }
    if (mountedCount < 2) {
      return { active: false, reason: 'single_vault_bypass', mountedCount, report: null };
    }
    const network = this.getMyceliumNetwork(options.envMap)!;
    const ids = this.listCartridgeIds();
    // Aggregate heat/TBD signals deterministically across mounted readers
    const firstReader = this.mounted.get(ids[0])!;
    const pager = new SlimeMoldChunkPager(firstReader);
    const report = network.rebalanceVerificationBudgets({
      pager,
      ...(options.cycleTick !== undefined ? { cycleTick: options.cycleTick } : {}),
    });
    return { active: true, reason: 'multi_cartridge_active', mountedCount, report };
  }

  public mountCartridge(cartridgeId: string, romDir: string, role: ObserverRole): SealShardedRomReader {
    this.unmountCartridge(cartridgeId);
    const reader = new SealShardedRomReader(romDir, role);
    this.mounted.set(cartridgeId, reader);
    return reader;
  }

  public unmountCartridge(cartridgeId: string): boolean {
    const existing = this.mounted.get(cartridgeId);
    if (!existing) return false;
    existing.close();
    this.mounted.delete(cartridgeId);
    if (this.mounted.size < 2) {
      this.mycelium = null;
    }
    return true;
  }

  public listCartridgeIds(): string[] {
    return Array.from(this.mounted.keys()).sort(compareCodeUnit);
  }

  public getCartridge(cartridgeId: string): SealShardedRomReader | undefined {
    return this.mounted.get(cartridgeId);
  }

  public getCartridgeRomDir(cartridgeId: string): string | undefined {
    return this.mounted.get(cartridgeId)?.romDir;
  }

  public readCard(nuid: string): CoreCardRecord | null {
    const fromDelta = this.delta.getCard(nuid);
    if (fromDelta) return fromDelta;
    for (const reader of this.mounted.values()) {
      const hit = reader.readCardByNuid(nuid);
      if (hit) return hit;
    }
    return null;
  }

  public openZeroCopyValkyrieFork(forkId: string, baseCartridgeId?: string): VaultDeltaOverlay {
    const romReader = baseCartridgeId ? this.mounted.get(baseCartridgeId) : undefined;
    return new VaultDeltaOverlay({
      id: forkId,
      parent: this.delta,
      romReader,
    });
  }

  public openRoleScopedValkyrieFork(
    forkId: string,
    role: ObserverRole,
    baseCartridgeId?: string,
  ): { overlay: VaultDeltaOverlay; ownedReader: SealShardedRomReader | null } {
    const targetId = baseCartridgeId ?? this.listCartridgeIds()[0];
    const mountedReader = targetId ? this.mounted.get(targetId) : undefined;
    if (!mountedReader) {
      return {
        overlay: new VaultDeltaOverlay({ id: forkId, parent: this.delta }),
        ownedReader: null,
      };
    }
    const allowedSet = new Set<RomShardName>(allowedShardsForRole(role));
    const mountedShards = mountedReader.getOpenedShards();
    const isSubset = mountedShards.every((shard) => allowedSet.has(shard));
    if (isSubset) {
      return {
        overlay: new VaultDeltaOverlay({
          id: forkId,
          parent: this.delta,
          romReader: mountedReader,
        }),
        ownedReader: null,
      };
    }
    const ownedReader = new SealShardedRomReader(mountedReader.romDir, role);
    return {
      overlay: new VaultDeltaOverlay({
        id: forkId,
        parent: this.delta,
        romReader: ownedReader,
      }),
      ownedReader,
    };
  }

  public closeAll(): void {
    for (const reader of this.mounted.values()) {
      reader.close();
    }
    this.mounted.clear();
  }
}

/** Norse organ codename for `cartridgeRomVault.ts` (seal-sharded immutable ROM vault). */
export const URD_CODENAME = 'Urðarbrunnr' as const;

/** Urðarbrunnr (`Urd` — Well of Fate) — ASCII-safe Norse codename namespace for `cartridgeRomVault.ts`. */
export const Urd = {
  codename: URD_CODENAME,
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
} as const;
