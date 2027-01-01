import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JournalSpillPort } from '@workspace/core';

export const ODRERIR_CODENAME = 'Odrerir';

export interface BlobBodyMeta {
  offset: number;
  byteLen: number;
  charLen: number;
  summary: string;
  contentRef: string;
}

export type OdrerirContentRefErrorCode =
  | 'CORRUPT_CONTENT_REF'
  | 'MISSING_BLOB_STORE'
  | 'UNREADABLE_CONTENT_REF';

export class OdrerirContentRefError extends Error {
  public readonly code: OdrerirContentRefErrorCode;
  public readonly contentRef: string;
  public readonly nuid?: string;

  constructor(
    code: OdrerirContentRefErrorCode,
    contentRef: string,
    message: string,
    nuid?: string,
  ) {
    super(message);
    this.name = 'OdrerirContentRefError';
    this.code = code;
    this.contentRef = contentRef;
    this.nuid = nuid;
  }
}

export interface ParsedOdrerirContentRef {
  readonly nuid: string;
  readonly byteLen: number;
  readonly offset: number;
}

export function formatOdrerirContentRef(nuid: string, byteLen: number, offset: number): string {
  return `odrerir:${nuid}:${byteLen}:${offset}`;
}

/**
 * Parses `odrerir:<nuid>:<byteLen>:<offset>` from the right so NUIDs containing
 * colons (e.g. `MOD:pkg/a.ts`) round-trip safely. Returns `null` when malformed.
 */
export function parseOdrerirContentRef(contentRef: string): ParsedOdrerirContentRef | null {
  if (typeof contentRef !== 'string') return null;
  const trimmed = contentRef.trim();
  if (!trimmed.startsWith('odrerir:')) return null;
  const body = trimmed.slice('odrerir:'.length);
  const lastColon = body.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const prevColon = body.lastIndexOf(':', lastColon - 1);
  if (prevColon <= 0) return null;
  const nuid = body.slice(0, prevColon);
  const byteLenStr = body.slice(prevColon + 1, lastColon);
  const offsetStr = body.slice(lastColon + 1);
  if (!nuid || !/^\d+$/.test(byteLenStr) || !/^\d+$/.test(offsetStr)) return null;
  const byteLen = Number(byteLenStr);
  const offset = Number(offsetStr);
  if (!Number.isSafeInteger(byteLen) || byteLen <= 0) return null;
  if (!Number.isSafeInteger(offset) || offset < 0) return null;
  return { nuid, byteLen, offset };
}

export interface OdrerirBlobStoreOptions {
  lruMaxEntries?: number;
  lruMaxBytes?: number;
  thresholdChars?: number;
}

export interface BlobSpillOptions {
  readonly cacheInLru?: boolean;
}

function hashBlobContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Byte-offset disk blob store for Odin card bodies ("Box & Lid" persistence).
 * Keeps only compact `{ offset, byteLen, charLen, summary }` metadata in RAM,
 * backed by a bounded LRU cache and O(1) seek reads via `fs.readSync`.
 */
export class OdrerirBlobStore {
  public readonly filePath: string;
  public readonly lruMaxEntries: number;
  public readonly lruMaxBytes: number;
  public readonly thresholdChars: number;
  private readonly index = new Map<string, BlobBodyMeta>();
  private readonly contentHashByNuid = new Map<string, string>();
  private readonly lru = new Map<string, string>();
  private lruBytes = 0;
  private totalRecordsOnDisk = 0;
  private fileBytes = 0;

  constructor(filePath: string, options: OdrerirBlobStoreOptions = {}) {
    this.filePath = path.resolve(filePath);
    this.lruMaxEntries = Math.max(8, Math.trunc(options.lruMaxEntries ?? 128));
    this.lruMaxBytes = Math.max(16 * 1024, Math.trunc(options.lruMaxBytes ?? 2 * 1024 * 1024));
    this.thresholdChars = Math.max(128, Math.trunc(options.thresholdChars ?? 512));
    this.loadIndexFromDisk();
  }

  private setLru(nuid: string, content: string): void {
    const entryBytes = content.length * 2;
    const prev = this.lru.get(nuid);
    if (prev !== undefined) {
      this.lruBytes -= prev.length * 2;
      this.lru.delete(nuid);
    }
    if (entryBytes > this.lruMaxBytes) {
      return;
    }
    this.lru.set(nuid, content);
    this.lruBytes += entryBytes;
    while (this.lru.size > this.lruMaxEntries || this.lruBytes > this.lruMaxBytes) {
      const oldestKey = this.lru.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.lru.get(oldestKey);
      if (oldestVal !== undefined) {
        this.lruBytes -= oldestVal.length * 2;
      }
      this.lru.delete(oldestKey);
    }
    if (this.lruBytes < 0) this.lruBytes = 0;
  }

  private deleteLru(nuid: string): void {
    const prev = this.lru.get(nuid);
    if (prev !== undefined) {
      this.lruBytes -= prev.length * 2;
      if (this.lruBytes < 0) this.lruBytes = 0;
      this.lru.delete(nuid);
    }
  }

  public loadIndexFromDisk(): void {
    this.index.clear();
    this.contentHashByNuid.clear();
    this.totalRecordsOnDisk = 0;
    this.fileBytes = 0;
    if (!fs.existsSync(this.filePath)) return;

    const fd = fs.openSync(this.filePath, 'r');
    try {
      const stat = fs.fstatSync(fd);
      this.fileBytes = stat.size;
      const chunkSize = 65536;
      const buf = Buffer.allocUnsafe(chunkSize);
      let fileOffset = 0;
      let lineStartOffset = 0;
      let leftover = Buffer.alloc(0);

      while (fileOffset < stat.size) {
        const bytesRead = fs.readSync(fd, buf, 0, Math.min(chunkSize, stat.size - fileOffset), fileOffset);
        if (bytesRead <= 0) break;
        const slice = buf.subarray(0, bytesRead);
        const combined = leftover.length > 0 ? Buffer.concat([leftover, slice]) : slice;

        let searchStart = 0;
        let nlIdx = combined.indexOf(0x0a, searchStart);
        while (nlIdx !== -1) {
          const lineByteLen = nlIdx - searchStart;
          if (lineByteLen > 0) {
            const lineBuf = combined.subarray(searchStart, nlIdx);
            const rawLine = lineBuf.toString('utf8').trim();
            if (rawLine) {
              try {
                const parsed = JSON.parse(rawLine) as { nuid?: unknown; content?: unknown };
                if (typeof parsed.nuid === 'string' && typeof parsed.content === 'string') {
                  this.totalRecordsOnDisk += 1;
                  this.index.set(parsed.nuid, {
                    offset: lineStartOffset,
                    byteLen: lineByteLen,
                    charLen: parsed.content.length,
                    summary: parsed.content.slice(0, 160).replace(/\s+/g, ' ').trim(),
                    contentRef: formatOdrerirContentRef(parsed.nuid, lineByteLen, lineStartOffset),
                  });
                  this.contentHashByNuid.set(parsed.nuid, hashBlobContent(parsed.content));
                }
              } catch {
                // Skip malformed record
              }
            }
          }
          lineStartOffset += lineByteLen + 1;
          searchStart = nlIdx + 1;
          nlIdx = combined.indexOf(0x0a, searchStart);
        }
        leftover = combined.subarray(searchStart);
        if (leftover.length > 0) {
          leftover = Buffer.from(leftover);
        }
        fileOffset += bytesRead;
      }

      if (leftover.length > 0) {
        const rawLine = leftover.toString('utf8').trim();
        if (rawLine) {
          try {
            const parsed = JSON.parse(rawLine) as { nuid?: unknown; content?: unknown };
            if (typeof parsed.nuid === 'string' && typeof parsed.content === 'string') {
              this.totalRecordsOnDisk += 1;
              this.index.set(parsed.nuid, {
                offset: lineStartOffset,
                byteLen: leftover.length,
                charLen: parsed.content.length,
                summary: parsed.content.slice(0, 160).replace(/\s+/g, ' ').trim(),
                contentRef: formatOdrerirContentRef(parsed.nuid, leftover.length, lineStartOffset),
              });
              this.contentHashByNuid.set(parsed.nuid, hashBlobContent(parsed.content));
            }
          } catch {
            // Skip malformed tail
          }
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  public spill(nuid: string, content: string, options?: BlobSpillOptions): BlobBodyMeta {
    const cleanContent = String(content ?? '');
    const lineStr = `${JSON.stringify({ nuid, content: cleanContent })}\n`;
    const lineBuf = Buffer.from(lineStr, 'utf8');
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });

    let offset = 0;
    if (fs.existsSync(this.filePath)) {
      offset = fs.statSync(this.filePath).size;
    }
    const fd = fs.openSync(this.filePath, 'a');
    try {
      fs.writeSync(fd, lineBuf, 0, lineBuf.length, null);
    } finally {
      fs.closeSync(fd);
    }

    const byteLen = lineBuf.length - 1;
    const meta: BlobBodyMeta = {
      offset,
      byteLen,
      charLen: cleanContent.length,
      summary: cleanContent.slice(0, 160).replace(/\s+/g, ' ').trim(),
      contentRef: formatOdrerirContentRef(nuid, byteLen, offset),
    };
    this.index.set(nuid, meta);
    this.contentHashByNuid.set(nuid, hashBlobContent(cleanContent));
    this.totalRecordsOnDisk += 1;
    this.fileBytes = offset + lineBuf.length;
    if (options?.cacheInLru !== false) {
      this.setLru(nuid, cleanContent);
    }
    return meta;
  }

  public spillIfChanged(
    nuid: string,
    content: string,
    options?: BlobSpillOptions,
  ): { spilled: boolean; meta: BlobBodyMeta } {
    const cleanContent = String(content ?? '');
    const digest = hashBlobContent(cleanContent);
    const existingMeta = this.index.get(nuid);
    if (
      existingMeta &&
      existingMeta.charLen === cleanContent.length &&
      this.contentHashByNuid.get(nuid) === digest
    ) {
      if (options?.cacheInLru !== false) {
        this.setLru(nuid, cleanContent);
      }
      return { spilled: false, meta: existingMeta };
    }
    return { spilled: true, meta: this.spill(nuid, cleanContent, options) };
  }

  public read(nuid: string): string | null {
    const cached = this.lru.get(nuid);
    if (cached !== undefined) {
      this.setLru(nuid, cached);
      return cached;
    }
    const meta = this.index.get(nuid);
    if (!meta || !fs.existsSync(this.filePath)) return null;

    const fd = fs.openSync(this.filePath, 'r');
    try {
      const buf = Buffer.allocUnsafe(meta.byteLen);
      const readLen = fs.readSync(fd, buf, 0, meta.byteLen, meta.offset);
      if (readLen <= 0) return null;
      const parsed = JSON.parse(buf.subarray(0, readLen).toString('utf8')) as { content?: unknown };
      if (typeof parsed.content !== 'string') return null;
      this.setLru(nuid, parsed.content);
      return parsed.content;
    } catch {
      return null;
    } finally {
      fs.closeSync(fd);
    }
  }

  /**
   * Strict offset/length dereference of a persisted `odrerir:<nuid>:<byteLen>:<offset>`
   * pointer. Fails loudly with `OdrerirContentRefError` on malformed refs, NUID mismatch,
   * missing blob store, out-of-bounds read, short read, or corrupt JSON payload.
   */
  public readByContentRef(contentRef: string, expectedNuid?: string): string {
    const parsed = parseOdrerirContentRef(contentRef);
    if (!parsed) {
      throw new OdrerirContentRefError(
        'CORRUPT_CONTENT_REF',
        String(contentRef ?? ''),
        `Malformed Odrerir contentRef: "${String(contentRef ?? '')}"`,
        expectedNuid,
      );
    }
    if (expectedNuid !== undefined && parsed.nuid !== expectedNuid) {
      throw new OdrerirContentRefError(
        'CORRUPT_CONTENT_REF',
        contentRef,
        `Odrerir contentRef NUID mismatch: ref="${parsed.nuid}" expected="${expectedNuid}"`,
        expectedNuid,
      );
    }
    if (!fs.existsSync(this.filePath)) {
      throw new OdrerirContentRefError(
        'MISSING_BLOB_STORE',
        contentRef,
        `Odrerir blob store file not found for contentRef "${contentRef}": ${this.filePath}`,
        parsed.nuid,
      );
    }
    const fd = fs.openSync(this.filePath, 'r');
    try {
      const stat = fs.fstatSync(fd);
      if (parsed.offset + parsed.byteLen > stat.size) {
        throw new OdrerirContentRefError(
          'UNREADABLE_CONTENT_REF',
          contentRef,
          `Odrerir contentRef out of bounds (offset=${parsed.offset}, byteLen=${parsed.byteLen}, fileSize=${stat.size})`,
          parsed.nuid,
        );
      }
      const buf = Buffer.allocUnsafe(parsed.byteLen);
      const readLen = fs.readSync(fd, buf, 0, parsed.byteLen, parsed.offset);
      if (readLen !== parsed.byteLen) {
        throw new OdrerirContentRefError(
          'UNREADABLE_CONTENT_REF',
          contentRef,
          `Odrerir contentRef short read (expected=${parsed.byteLen}, actual=${readLen})`,
          parsed.nuid,
        );
      }
      let record: { nuid?: unknown; content?: unknown };
      try {
        record = JSON.parse(buf.subarray(0, readLen).toString('utf8')) as {
          nuid?: unknown;
          content?: unknown;
        };
      } catch (err) {
        throw new OdrerirContentRefError(
          'UNREADABLE_CONTENT_REF',
          contentRef,
          `Odrerir contentRef payload JSON parse failed: ${err instanceof Error ? err.message : String(err)}`,
          parsed.nuid,
        );
      }
      if (typeof record?.content !== 'string' || record.nuid !== parsed.nuid) {
        throw new OdrerirContentRefError(
          'UNREADABLE_CONTENT_REF',
          contentRef,
          `Odrerir contentRef payload mismatch or missing content (expected nuid="${parsed.nuid}", got "${String(record?.nuid ?? '')}")`,
          parsed.nuid,
        );
      }
      this.setLru(parsed.nuid, record.content);
      return record.content;
    } finally {
      fs.closeSync(fd);
    }
  }

  public has(nuid: string): boolean {
    return this.index.has(nuid);
  }

  public getMeta(nuid: string): BlobBodyMeta | null {
    return this.index.get(nuid) ?? null;
  }

  public getStats(): {
    indexedCount: number;
    lruSize: number;
    lruBytes: number;
    fileBytes: number;
    staleEntries: number;
  } {
    return {
      indexedCount: this.index.size,
      lruSize: this.lru.size,
      lruBytes: this.lruBytes,
      fileBytes: this.fileBytes,
      staleEntries: Math.max(0, this.totalRecordsOnDisk - this.index.size),
    };
  }

  public compact(options?: { readonly liveNuids?: ReadonlySet<string> }): {
    compactedCount: number;
    prunedCount: number;
    fileBytes: number;
  } {
    if (!fs.existsSync(this.filePath)) {
      return { compactedCount: 0, prunedCount: 0, fileBytes: 0 };
    }
    const entries = Array.from(this.index.keys());
    const liveNuids = options?.liveNuids;
    const tmpPath = `${this.filePath}.tmp`;
    const fdOut = fs.openSync(tmpPath, 'w');
    const nextIndex = new Map<string, BlobBodyMeta>();
    const nextHashes = new Map<string, string>();
    let cursor = 0;
    let prunedCount = 0;

    try {
      for (const nuid of entries) {
        if (liveNuids && !liveNuids.has(nuid)) {
          this.deleteLru(nuid);
          prunedCount += 1;
          continue;
        }
        const body = this.read(nuid);
        if (body === null) continue;
        const lineBuf = Buffer.from(`${JSON.stringify({ nuid, content: body })}\n`, 'utf8');
        fs.writeSync(fdOut, lineBuf, 0, lineBuf.length, null);
        const byteLen = lineBuf.length - 1;
        nextIndex.set(nuid, {
          offset: cursor,
          byteLen,
          charLen: body.length,
          summary: body.slice(0, 160).replace(/\s+/g, ' ').trim(),
          contentRef: formatOdrerirContentRef(nuid, byteLen, cursor),
        });
        nextHashes.set(nuid, hashBlobContent(body));
        cursor += lineBuf.length;
      }
    } finally {
      fs.closeSync(fdOut);
    }

    fs.renameSync(tmpPath, this.filePath);
    this.index.clear();
    this.contentHashByNuid.clear();
    for (const [k, v] of nextIndex.entries()) {
      this.index.set(k, v);
      const h = nextHashes.get(k);
      if (h !== undefined) this.contentHashByNuid.set(k, h);
    }
    this.totalRecordsOnDisk = nextIndex.size;
    this.fileBytes = cursor;
    return { compactedCount: nextIndex.size, prunedCount, fileBytes: cursor };
  }
}

/**
 * Reads up to `maxLines` trailing lines from the last `maxBytes` of a file without loading multi-MB logs into RAM.
 */
export function readTailLinesSync(filePath: string, maxBytes = 65536, maxLines = 250): string[] {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return [];
  const fd = fs.openSync(resolved, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (stat.size === 0) return [];
    const readBytes = Math.min(stat.size, Math.max(1024, Math.trunc(maxBytes)));
    const startPos = stat.size - readBytes;
    const buf = Buffer.allocUnsafe(readBytes);
    const actualRead = fs.readSync(fd, buf, 0, readBytes, startPos);
    if (actualRead <= 0) return [];
    let text = buf.subarray(0, actualRead).toString('utf8');
    if (startPos > 0) {
      const firstNl = text.indexOf('\n');
      if (firstNl >= 0) text = text.slice(firstNl + 1);
    }
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.length > maxLines ? lines.slice(-maxLines) : lines;
  } catch {
    return [];
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Rotates a JSONL log to `<name>.archive.jsonl` once it reaches `maxBytes`.
 */
export function rotateLogIfLarge(filePath: string, maxBytes = 2 * 1024 * 1024): boolean {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return false;
  try {
    const stat = fs.statSync(resolved);
    if (stat.size < maxBytes) return false;
    const ext = path.extname(resolved);
    const base = ext ? resolved.slice(0, -ext.length) : resolved;
    const archivePath = `${base}.archive${ext || '.jsonl'}`;
    if (fs.existsSync(archivePath)) {
      fs.unlinkSync(archivePath);
    }
    fs.renameSync(resolved, archivePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Streams a JSONL file line-by-line in bounded Buffer chunks (64 KB default) without loading
 * the entire file into the V8 heap. Preserves exact UTF-8 byte offsets and lengths for callers
 * such as HelheimPager. Return `false` from `visitor` to stop early.
 */
export function forEachJsonlLineChunked(
  filePath: string,
  visitor: (line: string, byteOffset: number, byteLength: number) => boolean | void,
  chunkBytes = 64 * 1024,
): void {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return;
  const totalSize = fs.statSync(resolved).size;
  if (totalSize === 0) return;

  const chunkSize = Math.max(4096, Math.trunc(chunkBytes));
  const fd = fs.openSync(resolved, 'r');
  const readBuf = Buffer.allocUnsafe(chunkSize);
  let filePos = 0;
  let carry: Buffer = Buffer.alloc(0);
  let carryStartOffset = 0;
  let stopped = false;

  const handleLine = (lineBuf: Buffer, byteOffset: number, byteLength: number): boolean => {
    if (byteLength <= 0) return true;
    const trimmed = lineBuf.toString('utf8').trim();
    if (!trimmed) return true;
    return visitor(trimmed, byteOffset, byteLength) !== false;
  };

  try {
    while (filePos < totalSize && !stopped) {
      const toRead = Math.min(chunkSize, totalSize - filePos);
      const bytesRead = fs.readSync(fd, readBuf, 0, toRead, filePos);
      if (bytesRead <= 0) break;
      const slice = readBuf.subarray(0, bytesRead);
      const combined = carry.length > 0 ? Buffer.concat([carry, slice]) : slice;
      let lineStart = 0;
      let nlIdx = combined.indexOf(0x0a, lineStart);
      while (nlIdx !== -1) {
        const lineLen = nlIdx - lineStart + 1;
        if (!handleLine(combined.subarray(lineStart, nlIdx), carryStartOffset + lineStart, lineLen)) {
          stopped = true;
          break;
        }
        lineStart = nlIdx + 1;
        nlIdx = combined.indexOf(0x0a, lineStart);
      }
      if (stopped) break;
      if (lineStart < combined.length) {
        carry = Buffer.from(combined.subarray(lineStart));
        carryStartOffset += lineStart;
      } else {
        carry = Buffer.alloc(0);
        carryStartOffset += combined.length;
      }
      filePos += bytesRead;
    }
    if (!stopped && carry.length > 0) {
      handleLine(carry, carryStartOffset, carry.length);
    }
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Appends a batch of JSONL delta entries to a workspace WAL file in chunks of 64 lines.
 * Returns the UTF-8 byte count written.
 */
export function appendVaultWalDeltas(
  walPath: string,
  deltas: readonly Record<string, unknown>[],
  options?: { readonly throwOnError?: boolean },
): number {
  if (deltas.length === 0) return 0;
  try {
    const resolved = path.resolve(walPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const at = new Date().toISOString();
    let bytesWritten = 0;
    const batch: string[] = [];
    for (let i = 0; i < deltas.length; i += 1) {
      batch.push(`${JSON.stringify({ at, ...deltas[i] })}\n`);
      if (batch.length >= 64) {
        const chunk = batch.join('');
        fs.appendFileSync(resolved, chunk, 'utf8');
        bytesWritten += Buffer.byteLength(chunk, 'utf8');
        batch.length = 0;
      }
    }
    if (batch.length > 0) {
      const chunk = batch.join('');
      fs.appendFileSync(resolved, chunk, 'utf8');
      bytesWritten += Buffer.byteLength(chunk, 'utf8');
    }
    return bytesWritten;
  } catch (err) {
    if (options?.throwOnError) throw err;
    return 0;
  }
}

/**
 * Appends one lightweight JSONL delta entry to a workspace WAL file.
 */
export function appendVaultWalDelta(walPath: string, delta: Record<string, unknown>): void {
  appendVaultWalDeltas(walPath, [delta]);
}

/**
 * Append-only disk backing port for core `InMemoryJournalStore` spilling, reusing
 * `forEachJsonlLineChunked` so `@workspace/core` remains free of `node:fs`.
 */
export function createFileJournalSpillPort(
  filePath: string,
  options: { readonly writable?: boolean } = {},
): JournalSpillPort {
  const resolved = path.resolve(filePath);
  const writable = options.writable !== false;
  return {
    writable,
    appendLines(lines: readonly string[]): void {
      if (!writable || lines.length === 0) return;
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      const batch: string[] = [];
      for (let i = 0; i < lines.length; i += 1) {
        batch.push(lines[i]);
        if (batch.length >= 64) {
          fs.appendFileSync(resolved, batch.join(''), 'utf8');
          batch.length = 0;
        }
      }
      if (batch.length > 0) {
        fs.appendFileSync(resolved, batch.join(''), 'utf8');
      }
    },
    forEachLine(visitor: (line: string) => boolean | void): void {
      forEachJsonlLineChunked(resolved, (line) => visitor(line));
    },
    exists(): boolean {
      return fs.existsSync(resolved);
    },
  };
}
