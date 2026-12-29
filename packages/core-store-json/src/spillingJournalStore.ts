// @target: /packages/core-store-json/src/spillingJournalStore.ts [new file] | @lang: typescript | @theory: Hash-Chained Append-Only External-Memory Journal
// @intent: Bounded-heap JournalStorePort that spills older JournalEventEnvelopes losslessly to JSONL on disk while keeping hash-chain verification and listing contiguous across spilled and hot entries.

import fs from 'node:fs';
import path from 'node:path';
import {
  JOURNAL_GENESIS_PREV_HASH,
  JOURNAL_SCHEMA_VERSION,
  JournalEventEnvelopeSchema,
  computeJournalEnvelopeHash,
  stableJsonStringify,
  verifyJournalHashChain,
  type AppendJournalInput,
  type JournalEventEnvelope,
  type JournalStorePort,
  type JournalVerificationResult,
} from '@workspace/core';

export interface SpillingJournalStoreOptions {
  readonly writable?: boolean;
  readonly autoSpillThreshold?: number;
  readonly keepHotOnSpill?: number;
}

interface WorldJournalBucket {
  hotEvents: JournalEventEnvelope[];
  spilledCount: number;
  lastSeq: number;
  lastHash: string;
}

function deepFreezeValue<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreezeValue(value[i]);
    }
  } else {
    const rec = value as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (Object.prototype.hasOwnProperty.call(rec, key)) {
        deepFreezeValue(rec[key]);
      }
    }
  }
  return Object.freeze(value);
}

/**
 * JournalStorePort that retains recent events in memory and spills older envelopes
 * append-only to JSONL on disk without breaking seq contiguity or hash-chain verification.
 */
export class SpillingJournalStore implements JournalStorePort {
  public readonly spillFilePath: string;
  private readonly writable: boolean;
  private readonly autoSpillThreshold: number;
  private readonly keepHotOnSpill: number;
  private readonly buckets = new Map<string, WorldJournalBucket>();
  private readonly idempotencyIndex = new Map<string, JournalEventEnvelope>();
  private hasSpilledFile = false;

  public constructor(spillFilePath: string, options: SpillingJournalStoreOptions = {}) {
    this.spillFilePath = path.resolve(spillFilePath);
    this.writable = options.writable !== false;
    this.autoSpillThreshold = Math.max(0, Math.trunc(options.autoSpillThreshold ?? 0));
    this.keepHotOnSpill = Math.max(0, Math.trunc(options.keepHotOnSpill ?? 64));
  }

  private getOrCreateBucket(worldId: string): WorldJournalBucket {
    let bucket = this.buckets.get(worldId);
    if (!bucket) {
      bucket = {
        hotEvents: [],
        spilledCount: 0,
        lastSeq: 0,
        lastHash: JOURNAL_GENESIS_PREV_HASH,
      };
      this.buckets.set(worldId, bucket);
    }
    return bucket;
  }

  public append(input: AppendJournalInput): JournalEventEnvelope {
    const bucket = this.getOrCreateBucket(input.worldId);
    const branch = input.branch ?? 'canon';
    const explicitKey = input.idempotencyKey;
    if (explicitKey) {
      const dedupKey = `${input.worldId}::${explicitKey}`;
      const existing = this.idempotencyIndex.get(dedupKey);
      if (existing) return existing;
    }

    const seq = bucket.lastSeq + 1;
    const idempotencyKey = explicitKey ?? `auto:${input.worldId}:${branch}:${seq}:${input.type}`;
    const unsigned: Omit<JournalEventEnvelope, 'hash'> = {
      seq,
      worldId: input.worldId,
      branch,
      tick: Math.max(0, Math.trunc(input.tick)),
      causationId: input.causationId ?? null,
      idempotencyKey,
      schemaVersion: input.schemaVersion ?? JOURNAL_SCHEMA_VERSION,
      actor: input.actor,
      type: input.type,
      payload: deepFreezeValue(JSON.parse(stableJsonStringify(input.payload)) as Record<string, unknown>),
      prevHash: bucket.lastHash,
    };

    const envelope: JournalEventEnvelope = Object.freeze({
      ...unsigned,
      hash: computeJournalEnvelopeHash(unsigned),
    });

    bucket.hotEvents.push(envelope);
    bucket.lastSeq = seq;
    bucket.lastHash = envelope.hash;
    if (explicitKey) {
      this.idempotencyIndex.set(`${input.worldId}::${explicitKey}`, envelope);
    }

    if (
      this.writable &&
      this.autoSpillThreshold > 0 &&
      bucket.hotEvents.length >= this.autoSpillThreshold
    ) {
      this.spillToDisk(input.worldId, this.keepHotOnSpill);
    }
    return envelope;
  }

  public spillToDisk(worldId: string, keepLast = 64): number {
    if (!this.writable) return 0;
    const bucket = this.buckets.get(worldId);
    if (!bucket) return 0;
    const keep = Math.max(0, Math.trunc(keepLast));
    if (bucket.hotEvents.length <= keep) return 0;

    const spillCount = bucket.hotEvents.length - keep;
    const toSpill = bucket.hotEvents.splice(0, spillCount);

    if (!this.hasSpilledFile) {
      fs.mkdirSync(path.dirname(this.spillFilePath), { recursive: true });
      fs.writeFileSync(this.spillFilePath, '', 'utf8');
      this.hasSpilledFile = true;
    }

    const lines: string[] = [];
    for (let i = 0; i < toSpill.length; i += 1) {
      lines.push(`${JSON.stringify(toSpill[i])}\n`);
      if (lines.length >= 64) {
        fs.appendFileSync(this.spillFilePath, lines.join(''), 'utf8');
        lines.length = 0;
      }
    }
    if (lines.length > 0) {
      fs.appendFileSync(this.spillFilePath, lines.join(''), 'utf8');
    }

    bucket.spilledCount += toSpill.length;
    return toSpill.length;
  }

  public getSpilledCount(worldId: string): number {
    return this.buckets.get(worldId)?.spilledCount ?? 0;
  }

  public count(worldId: string): number {
    const bucket = this.buckets.get(worldId);
    if (!bucket) return 0;
    return bucket.spilledCount + bucket.hotEvents.length;
  }

  private streamSpilledLines(visitor: (event: JournalEventEnvelope) => boolean | void): void {
    if (!this.hasSpilledFile || !fs.existsSync(this.spillFilePath)) return;
    const stat = fs.statSync(this.spillFilePath);
    const totalSize = stat.size;
    if (totalSize === 0) return;

    const fd = fs.openSync(this.spillFilePath, 'r');
    const CHUNK = 64 * 1024;
    const readBuf = Buffer.allocUnsafe(CHUNK);
    let filePos = 0;
    let carry: Buffer = Buffer.alloc(0);
    let stopped = false;

    const handleLine = (lineBuf: Buffer): boolean => {
      if (lineBuf.byteLength <= 0) return true;
      const trimmed = lineBuf.toString('utf8').trim();
      if (!trimmed) return true;
      const parsed = JSON.parse(trimmed) as JournalEventEnvelope;
      return visitor(parsed) !== false;
    };

    try {
      while (filePos < totalSize && !stopped) {
        const toRead = Math.min(CHUNK, totalSize - filePos);
        const bytesRead = fs.readSync(fd, readBuf, 0, toRead, filePos);
        if (bytesRead <= 0) break;
        const slice = readBuf.subarray(0, bytesRead);
        const combined = carry.length > 0 ? Buffer.concat([carry, slice]) : slice;
        let lineStart = 0;
        let nlIdx = combined.indexOf(0x0a, lineStart);
        while (nlIdx !== -1) {
          if (!handleLine(combined.subarray(lineStart, nlIdx))) {
            stopped = true;
            break;
          }
          lineStart = nlIdx + 1;
          nlIdx = combined.indexOf(0x0a, lineStart);
        }
        if (stopped) break;
        if (lineStart < combined.length) {
          carry = Buffer.from(combined.subarray(lineStart));
        } else {
          carry = Buffer.alloc(0);
        }
        filePos += bytesRead;
      }
      if (!stopped && carry.length > 0) {
        handleLine(carry);
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  public list(worldId: string, sinceSeq = 0): JournalEventEnvelope[] {
    const bucket = this.buckets.get(worldId);
    if (!bucket) return [];
    const hotMatches =
      sinceSeq <= 0
        ? bucket.hotEvents.slice()
        : bucket.hotEvents.filter((e) => e.seq > sinceSeq);
    if (bucket.spilledCount === 0 || sinceSeq >= bucket.spilledCount) {
      return hotMatches;
    }
    const out: JournalEventEnvelope[] = [];
    this.streamSpilledLines((ev) => {
      if (ev.worldId === worldId && ev.seq > sinceSeq) {
        out.push(ev);
      }
    });
    for (let i = 0; i < hotMatches.length; i += 1) {
      out.push(hotMatches[i]);
    }
    return out;
  }

  public verify(worldId: string): JournalVerificationResult {
    const bucket = this.buckets.get(worldId);
    if (!bucket) {
      return {
        valid: true,
        count: 0,
        headHash: JOURNAL_GENESIS_PREV_HASH,
      };
    }

    const totalExpected = bucket.spilledCount + bucket.hotEvents.length;
    let expectedPrevHash: string = JOURNAL_GENESIS_PREV_HASH;
    let expectedSeq = 1;
    let verifiedCount = 0;
    let failure: JournalVerificationResult | null = null;

    const validateOne = (event: JournalEventEnvelope): boolean => {
      const parsed = JournalEventEnvelopeSchema.safeParse(event);
      if (!parsed.success) {
        failure = {
          valid: false,
          count: totalExpected,
          headHash: expectedPrevHash,
          error: 'Invalid journal envelope shape',
          failedSeq: typeof (event as { seq?: unknown })?.seq === 'number' ? event.seq : undefined,
        };
        return false;
      }
      if (event.seq !== expectedSeq) {
        failure = {
          valid: false,
          count: totalExpected,
          headHash: expectedPrevHash,
          error: `Non-contiguous sequence: expected ${expectedSeq}, got ${event.seq}`,
          failedSeq: event.seq,
        };
        return false;
      }
      if (event.prevHash !== expectedPrevHash) {
        failure = {
          valid: false,
          count: totalExpected,
          headHash: expectedPrevHash,
          error: `Hash chain break at seq ${event.seq}: prevHash mismatch`,
          failedSeq: event.seq,
        };
        return false;
      }
      const expectedHash = computeJournalEnvelopeHash({
        seq: event.seq,
        worldId: event.worldId,
        branch: event.branch,
        tick: event.tick,
        causationId: event.causationId,
        idempotencyKey: event.idempotencyKey,
        schemaVersion: event.schemaVersion,
        actor: event.actor,
        type: event.type,
        payload: event.payload,
        prevHash: event.prevHash,
      });
      if (event.hash !== expectedHash) {
        failure = {
          valid: false,
          count: totalExpected,
          headHash: expectedPrevHash,
          error: `Payload or header tampered at seq ${event.seq}: hash mismatch`,
          failedSeq: event.seq,
        };
        return false;
      }
      expectedPrevHash = event.hash;
      expectedSeq += 1;
      verifiedCount += 1;
      return true;
    };

    if (bucket.spilledCount > 0) {
      if (!this.hasSpilledFile || !fs.existsSync(this.spillFilePath)) {
        return {
          valid: false,
          count: totalExpected,
          headHash: expectedPrevHash,
          error: 'Spilled journal file is missing',
          failedSeq: 1,
        };
      }
      this.streamSpilledLines((ev) => {
        if (ev.worldId !== worldId) return true;
        return validateOne(ev);
      });
      if (failure) return failure;
    }

    for (let i = 0; i < bucket.hotEvents.length; i += 1) {
      if (!validateOne(bucket.hotEvents[i])) {
        return failure!;
      }
    }

    return {
      valid: true,
      count: verifiedCount,
      headHash: expectedPrevHash,
    };
  }

  public exportJson(worldId: string): string {
    return stableJsonStringify(this.list(worldId, 0));
  }

  public importJson(worldId: string, jsonText: string): JournalVerificationResult {
    const parsed = JSON.parse(jsonText) as JournalEventEnvelope[];
    if (!Array.isArray(parsed)) {
      throw new Error('Journal JSON must be an array of JournalEventEnvelope objects');
    }
    const check = verifyJournalHashChain(parsed);
    if (!check.valid) {
      return check;
    }
    const normalized = parsed.map((e) =>
      Object.freeze({
        ...e,
        worldId,
        payload: deepFreezeValue(e.payload),
      }),
    );
    const recheck = verifyJournalHashChain(normalized);
    if (!recheck.valid) {
      return recheck;
    }

    const prefix = `${worldId}::`;
    for (const key of Array.from(this.idempotencyIndex.keys())) {
      if (key.startsWith(prefix)) this.idempotencyIndex.delete(key);
    }

    this.buckets.set(worldId, {
      hotEvents: normalized,
      spilledCount: 0,
      lastSeq: normalized.length,
      lastHash: normalized.length > 0 ? normalized[normalized.length - 1].hash : JOURNAL_GENESIS_PREV_HASH,
    });
    for (const ev of normalized) {
      this.idempotencyIndex.set(`${worldId}::${ev.idempotencyKey}`, ev);
    }
    return recheck;
  }
}
