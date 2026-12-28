import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ODRERIR_CODENAME = 'Odrerir';

export interface BlobBodyMeta {
  offset: number;
  byteLen: number;
  charLen: number;
  summary: string;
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

    const meta: BlobBodyMeta = {
      offset,
      byteLen: lineBuf.length - 1,
      charLen: cleanContent.length,
      summary: cleanContent.slice(0, 160).replace(/\s+/g, ' ').trim(),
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
        nextIndex.set(nuid, {
          offset: cursor,
          byteLen: lineBuf.length - 1,
          charLen: body.length,
          summary: body.slice(0, 160).replace(/\s+/g, ' ').trim(),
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
 * Appends one lightweight JSONL delta entry to a workspace WAL file.
 */
export function appendVaultWalDelta(walPath: string, delta: Record<string, unknown>): void {
  try {
    const resolved = path.resolve(walPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.appendFileSync(resolved, `${JSON.stringify({ at: new Date().toISOString(), ...delta })}\n`, 'utf8');
  } catch {
    // non-fatal WAL append
  }
}
