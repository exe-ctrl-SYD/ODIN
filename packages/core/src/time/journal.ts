// @target: /packages/core/src/time/journal.ts [new file] | @lang: typescript | @theory: Cryptography & Event Sourcing
// @intent: Provide Zod-validated hash-chained journal envelopes, in-memory and JSON-serializable journal stores, field-level canon.push diffs, and deterministic world projection replay.

import { z } from 'zod';
import { compareCodeUnit } from '../kernel/fixedMath';
import {
  applyRuntimeSnapshotToWorld,
  cloneAliasRecord,
  cloneBacklogRecord,
  cloneCoreCard,
  cloneCoreLink,
  cloneProposalRecord,
  cloneWhisperRecord,
  computeCardTransitionDiffs,
  reapplyChangeInWorld,
  revertChangeInWorld,
  serializeRuntimeWorldState,
} from '../authoring/index';
import {
  createEmptyWorldState,
  type AuthoringMode,
  type ChangeAliasDiff,
  type ChangeCardDiff,
  type ChangeFieldDiff,
  type ChangeLinkDiff,
  type ChangeLogEntry,
  type CoreBacklogRecord,
  type CoreCardRecord,
  type CoreFieldMeta,
  type CoreCatchUpSummaryRecord,
  type CoreLinkRecord,
  type CoreMcpToolAuditRecord,
  type CoreNarrationRecord,
  type CoreNuidAliasRecord,
  type CorePersonaRecord,
  type CoreProposalRecord,
  type CoreRuntimeSnapshot,
  type CoreRuntimeTrackerEntry,
  type CoreScheduledEventRecord,
  type CoreStoredComponentRecord,
  type CoreWhisperRecord,
  type CoreWorldSettings,
  type CoreWorldState,
  type EpistemicEventRecord,
  type EpisodicMemoryRecord,
} from '../persistence/store';
import { stableJsonStringify } from '../kernel/canonicalJson';

export const JOURNAL_SCHEMA_VERSION = 1 as const;
export const JOURNAL_GENESIS_PREV_HASH = '0000000000000000000000000000000000000000000000000000000000000000' as const;

export interface JournalEventEnvelope {
  seq: number;
  worldId: string;
  branch: string;
  tick: number;
  causationId: string | null;
  idempotencyKey: string;
  schemaVersion: number;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export const JournalEventEnvelopeSchema: z.ZodType<JournalEventEnvelope, z.ZodTypeDef, unknown> = z.object({
  seq: z.number().int().positive(),
  worldId: z.string().min(1),
  branch: z.string().min(1),
  tick: z.number().int().nonnegative(),
  causationId: z.string().nullable(),
  idempotencyKey: z.string().min(1),
  schemaVersion: z.number().int().positive(),
  actor: z.string().min(1),
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  prevHash: z.string().regex(/^[0-9a-f]{64}$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
}) as unknown as z.ZodType<JournalEventEnvelope, z.ZodTypeDef, unknown>;

// ── Pure TypeScript FIPS 180-4 SHA-256 ────────────────────────────────────────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export interface Sha256Hasher {
  update(chunk: string): void;
  digestHex(): string;
}

/**
 * Incremental FIPS 180-4 SHA-256 over UTF-8 text. Unpaired UTF-16 surrogates
 * are encoded as 3-byte sequences, matching the historical one-shot hasher.
 * A high surrogate at a chunk boundary is held until the next update/digest.
 */
export function createSha256Hasher(): Sha256Hasher {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const block = new Uint8Array(64);
  const w = new Uint32Array(64);
  let blockLen = 0;
  let totalBytes = 0;
  let pendingHigh = -1;
  let digested = false;

  const compressBlock = (): void => {
    for (let i = 0; i < 16; i += 1) {
      const j = i * 4;
      w[i] = ((block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  };

  const pushByte = (value: number): void => {
    block[blockLen] = value;
    blockLen += 1;
    totalBytes += 1;
    if (blockLen === 64) {
      compressBlock();
      blockLen = 0;
    }
  };

  const pushCodePoint = (code: number): void => {
    if (code <= 0x7f) {
      pushByte(code);
    } else if (code <= 0x7ff) {
      pushByte(0xc0 | (code >> 6));
      pushByte(0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      pushByte(0xe0 | (code >> 12));
      pushByte(0x80 | ((code >> 6) & 0x3f));
      pushByte(0x80 | (code & 0x3f));
    } else {
      pushByte(0xf0 | (code >> 18));
      pushByte(0x80 | ((code >> 12) & 0x3f));
      pushByte(0x80 | ((code >> 6) & 0x3f));
      pushByte(0x80 | (code & 0x3f));
    }
  };

  const flushPendingHigh = (): void => {
    if (pendingHigh >= 0) {
      pushCodePoint(pendingHigh);
      pendingHigh = -1;
    }
  };

  return {
    update(chunk: string): void {
      if (digested) return;
      let i = 0;
      if (pendingHigh >= 0) {
        if (chunk.length === 0) return;
        const low = chunk.charCodeAt(0);
        if (low >= 0xdc00 && low <= 0xdfff) {
          pushCodePoint(0x10000 + ((pendingHigh - 0xd800) << 10) + (low - 0xdc00));
          i = 1;
        } else {
          pushCodePoint(pendingHigh);
        }
        pendingHigh = -1;
      }
      for (; i < chunk.length; i += 1) {
        let code = chunk.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
          if (i + 1 < chunk.length) {
            const low = chunk.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
              code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
              i += 1;
            }
          } else {
            pendingHigh = code;
            return;
          }
        }
        pushCodePoint(code);
      }
    },
    digestHex(): string {
      if (!digested) {
        flushPendingHigh();
        const bitLenHi = Math.floor((totalBytes * 8) / 0x100000000);
        const bitLenLo = (totalBytes * 8) >>> 0;
        block[blockLen] = 0x80;
        blockLen += 1;
        if (blockLen > 56) {
          while (blockLen < 64) {
            block[blockLen] = 0;
            blockLen += 1;
          }
          compressBlock();
          blockLen = 0;
        }
        while (blockLen < 56) {
          block[blockLen] = 0;
          blockLen += 1;
        }
        block[56] = (bitLenHi >>> 24) & 0xff;
        block[57] = (bitLenHi >>> 16) & 0xff;
        block[58] = (bitLenHi >>> 8) & 0xff;
        block[59] = bitLenHi & 0xff;
        block[60] = (bitLenLo >>> 24) & 0xff;
        block[61] = (bitLenLo >>> 16) & 0xff;
        block[62] = (bitLenLo >>> 8) & 0xff;
        block[63] = bitLenLo & 0xff;
        compressBlock();
        digested = true;
      }
      return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map((word) => word.toString(16).padStart(8, '0'))
        .join('');
    },
  };
}

export function sha256Hex(input: string): string {
  const hasher = createSha256Hasher();
  hasher.update(input);
  return hasher.digestHex();
}

export function computeJournalEnvelopeHash(envelopeWithoutHash: Omit<JournalEventEnvelope, 'hash'>): string {
  const canonical = stableJsonStringify({
    seq: envelopeWithoutHash.seq,
    worldId: envelopeWithoutHash.worldId,
    branch: envelopeWithoutHash.branch,
    tick: envelopeWithoutHash.tick,
    causationId: envelopeWithoutHash.causationId,
    idempotencyKey: envelopeWithoutHash.idempotencyKey,
    schemaVersion: envelopeWithoutHash.schemaVersion,
    actor: envelopeWithoutHash.actor,
    type: envelopeWithoutHash.type,
    payload: envelopeWithoutHash.payload,
    prevHash: envelopeWithoutHash.prevHash,
  });
  return sha256Hex(canonical);
}

export interface JournalVerificationResult {
  valid: boolean;
  count: number;
  headHash: string;
  error?: string;
  failedSeq?: number;
}

interface JournalVerifyState {
  expectedPrevHash: string;
  expectedSeq: number;
  verifiedCount: number;
}

function verifyJournalEnvelopeStep(
  event: JournalEventEnvelope,
  state: JournalVerifyState,
  totalExpectedCount: number,
): JournalVerificationResult | null {
  const parsed = JournalEventEnvelopeSchema.safeParse(event);
  if (!parsed.success) {
    return {
      valid: false,
      count: totalExpectedCount,
      headHash: state.expectedPrevHash,
      error: 'Invalid journal envelope shape',
      failedSeq: typeof (event as { seq?: unknown })?.seq === 'number' ? event.seq : undefined,
    };
  }

  if (event.seq !== state.expectedSeq) {
    return {
      valid: false,
      count: totalExpectedCount,
      headHash: state.expectedPrevHash,
      error: `Non-contiguous sequence: expected ${state.expectedSeq}, got ${event.seq}`,
      failedSeq: event.seq,
    };
  }

  if (event.prevHash !== state.expectedPrevHash) {
    return {
      valid: false,
      count: totalExpectedCount,
      headHash: state.expectedPrevHash,
      error: `Hash chain break at seq ${event.seq}: prevHash mismatch`,
      failedSeq: event.seq,
    };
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
    return {
      valid: false,
      count: totalExpectedCount,
      headHash: state.expectedPrevHash,
      error: `Payload or header tampered at seq ${event.seq}: hash mismatch`,
      failedSeq: event.seq,
    };
  }

  state.expectedPrevHash = event.hash;
  state.expectedSeq += 1;
  state.verifiedCount += 1;
  return null;
}

export function verifyJournalHashChain(events: readonly JournalEventEnvelope[]): JournalVerificationResult {
  const state: JournalVerifyState = {
    expectedPrevHash: JOURNAL_GENESIS_PREV_HASH,
    expectedSeq: 1,
    verifiedCount: 0,
  };

  for (const event of events) {
    const failure = verifyJournalEnvelopeStep(event, state, events.length);
    if (failure) return failure;
  }

  return {
    valid: true,
    count: events.length,
    headHash: state.expectedPrevHash,
  };
}

// ── Journal Store Port & In-Memory Implementation ─────────────────────────────

export interface AppendJournalInput {
  worldId: string;
  tick: number;
  type: string;
  actor: string;
  payload: Record<string, unknown>;
  branch?: string;
  causationId?: string | null;
  idempotencyKey?: string;
  schemaVersion?: number;
}

export interface JournalSpillPort {
  readonly writable?: boolean;
  appendLines(lines: readonly string[]): void;
  forEachLine(visitor: (line: string) => boolean | void): void;
  exists(): boolean;
}

export interface InMemoryJournalStoreOptions {
  readonly spillPort?: JournalSpillPort;
  readonly autoSpillThreshold?: number;
  readonly keepHotOnSpill?: number;
  readonly maxListEvents?: number;
}

export interface JournalStorePort {
  append(input: AppendJournalInput): JournalEventEnvelope;
  count?(worldId: string): number;
  list(worldId: string, sinceSeq?: number, limit?: number): JournalEventEnvelope[];
  verify(worldId: string): JournalVerificationResult;
  exportJson(worldId: string): string;
  importJson(worldId: string, jsonText: string): JournalVerificationResult;
}

interface WorldJournalBucket {
  hotEvents: JournalEventEnvelope[];
  spilledCount: number;
  lastSeq: number;
  lastHash: string;
}

function isAutoGeneratedIdempotencyKey(ev: JournalEventEnvelope): boolean {
  return ev.idempotencyKey === `auto:${ev.worldId}:${ev.branch}:${ev.seq}:${ev.type}`;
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

export class InMemoryJournalStore implements JournalStorePort {
  private readonly spillPort: JournalSpillPort | null;
  private readonly autoSpillThreshold: number;
  private readonly keepHotOnSpill: number;
  private readonly maxListEvents: number;
  private readonly buckets = new Map<string, WorldJournalBucket>();
  private readonly idempotencyIndex = new Map<string, JournalEventEnvelope>();
  private readonly spilledIdempotencySeq = new Map<string, number>();

  public constructor(options: InMemoryJournalStoreOptions = {}) {
    this.spillPort = options.spillPort ?? null;
    this.autoSpillThreshold = Math.max(0, Math.trunc(options.autoSpillThreshold ?? 0));
    this.keepHotOnSpill = Math.max(0, Math.trunc(options.keepHotOnSpill ?? 64));
    this.maxListEvents = Math.max(1, Math.trunc(options.maxListEvents ?? 2000));
    if (this.spillPort && this.spillPort.exists()) {
      this.hydrateFromSpillPort();
    }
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

  private hydrateFromSpillPort(): void {
    if (!this.spillPort || !this.spillPort.exists()) return;
    this.spillPort.forEachLine((line) => {
      let parsed: JournalEventEnvelope;
      try {
        parsed = JSON.parse(line) as JournalEventEnvelope;
      } catch {
        return;
      }
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.worldId !== 'string' ||
        !parsed.worldId ||
        typeof parsed.seq !== 'number' ||
        !Number.isInteger(parsed.seq) ||
        parsed.seq <= 0 ||
        typeof parsed.hash !== 'string' ||
        !parsed.hash
      ) {
        return;
      }
      const bucket = this.getOrCreateBucket(parsed.worldId);
      bucket.spilledCount += 1;
      if (parsed.seq >= bucket.lastSeq) {
        bucket.lastSeq = parsed.seq;
        bucket.lastHash = parsed.hash;
      }
      if (
        typeof parsed.idempotencyKey === 'string' &&
        parsed.idempotencyKey &&
        !isAutoGeneratedIdempotencyKey(parsed)
      ) {
        this.spilledIdempotencySeq.set(`${parsed.worldId}::${parsed.idempotencyKey}`, parsed.seq);
      }
    });
  }

  private readSpilledEventBySeqAndKey(
    worldId: string,
    targetSeq: number,
    idempotencyKey: string,
  ): JournalEventEnvelope | null {
    if (!this.spillPort || !this.spillPort.exists()) return null;
    let found: JournalEventEnvelope | null = null;
    this.spillPort.forEachLine((line) => {
      let ev: JournalEventEnvelope;
      try {
        ev = JSON.parse(line) as JournalEventEnvelope;
      } catch {
        return;
      }
      if (
        ev &&
        ev.worldId === worldId &&
        ev.seq === targetSeq &&
        ev.idempotencyKey === idempotencyKey
      ) {
        found = Object.freeze({
          ...ev,
          payload: deepFreezeValue(ev.payload),
        });
        return false;
      }
    });
    return found;
  }

  public append(input: AppendJournalInput): JournalEventEnvelope {
    const bucket = this.getOrCreateBucket(input.worldId);
    const branch = input.branch ?? 'canon';
    const idempotencyKeyInput = input.idempotencyKey;
    if (idempotencyKeyInput) {
      const dedupKey = `${input.worldId}::${idempotencyKeyInput}`;
      const existingHot = this.idempotencyIndex.get(dedupKey);
      if (existingHot) return existingHot;
      const spilledSeq = this.spilledIdempotencySeq.get(dedupKey);
      if (spilledSeq !== undefined) {
        const existingSpilled = this.readSpilledEventBySeqAndKey(
          input.worldId,
          spilledSeq,
          idempotencyKeyInput,
        );
        if (existingSpilled) return existingSpilled;
      }
    }

    const seq = bucket.lastSeq + 1;
    const idempotencyKey = idempotencyKeyInput ?? `auto:${input.worldId}:${branch}:${seq}:${input.type}`;
    const dedupKey = `${input.worldId}::${idempotencyKey}`;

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
    if (idempotencyKeyInput) {
      this.idempotencyIndex.set(dedupKey, envelope);
    }

    if (
      this.spillPort &&
      this.spillPort.writable !== false &&
      this.autoSpillThreshold > 0 &&
      bucket.hotEvents.length >= this.autoSpillThreshold
    ) {
      this.spillToDisk(input.worldId, this.keepHotOnSpill);
    }
    return envelope;
  }

  public spillToDisk(worldId: string, keepLast = 64): number {
    if (!this.spillPort || this.spillPort.writable === false) return 0;
    const bucket = this.buckets.get(worldId);
    if (!bucket) return 0;
    const keep = Math.max(0, Math.trunc(keepLast));
    if (bucket.hotEvents.length <= keep) return 0;

    const spillCount = bucket.hotEvents.length - keep;
    const toSpill = bucket.hotEvents.slice(0, spillCount);
    const lines = new Array<string>(spillCount);
    for (let i = 0; i < spillCount; i += 1) {
      lines[i] = `${JSON.stringify(toSpill[i])}\n`;
    }
    this.spillPort.appendLines(lines);

    bucket.hotEvents.splice(0, spillCount);
    bucket.spilledCount += spillCount;
    for (let i = 0; i < spillCount; i += 1) {
      const ev = toSpill[i];
      const dedupKey = `${worldId}::${ev.idempotencyKey}`;
      this.idempotencyIndex.delete(dedupKey);
      if (!isAutoGeneratedIdempotencyKey(ev)) {
        this.spilledIdempotencySeq.set(dedupKey, ev.seq);
      }
    }
    return spillCount;
  }

  public getSpilledCount(worldId: string): number {
    return this.buckets.get(worldId)?.spilledCount ?? 0;
  }

  public count(worldId: string): number {
    const bucket = this.buckets.get(worldId);
    if (!bucket) return 0;
    return bucket.spilledCount + bucket.hotEvents.length;
  }

  public list(worldId: string, sinceSeq = 0, limit?: number): JournalEventEnvelope[] {
    const bucket = this.buckets.get(worldId);
    if (!bucket) return [];
    const hotMatches =
      sinceSeq <= 0
        ? bucket.hotEvents.slice()
        : bucket.hotEvents.filter((e) => e.seq > sinceSeq);
    if (bucket.spilledCount === 0 || sinceSeq >= bucket.spilledCount) {
      if (limit !== undefined) {
        const cap = Math.max(0, Math.trunc(limit));
        return hotMatches.length > cap ? hotMatches.slice(0, cap) : hotMatches;
      }
      return hotMatches;
    }

    const effectiveLimit =
      limit !== undefined ? Math.max(0, Math.trunc(limit)) : this.maxListEvents;
    if (effectiveLimit === 0) return [];

    const out: JournalEventEnvelope[] = [];
    if (this.spillPort && this.spillPort.exists()) {
      this.spillPort.forEachLine((line) => {
        let ev: JournalEventEnvelope;
        try {
          ev = JSON.parse(line) as JournalEventEnvelope;
        } catch {
          return;
        }
        if (ev && ev.worldId === worldId && ev.seq > sinceSeq) {
          out.push(
            Object.freeze({
              ...ev,
              payload: deepFreezeValue(ev.payload),
            }),
          );
          if (out.length >= effectiveLimit) return false;
        }
      });
    }
    for (let i = 0; i < hotMatches.length && out.length < effectiveLimit; i += 1) {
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
    const state: JournalVerifyState = {
      expectedPrevHash: JOURNAL_GENESIS_PREV_HASH,
      expectedSeq: 1,
      verifiedCount: 0,
    };
    let failure: JournalVerificationResult | null = null;

    if (bucket.spilledCount > 0) {
      if (!this.spillPort || !this.spillPort.exists()) {
        return {
          valid: false,
          count: totalExpected,
          headHash: state.expectedPrevHash,
          error: 'Spilled journal file is missing',
          failedSeq: 1,
        };
      }
      this.spillPort.forEachLine((line) => {
        let ev: JournalEventEnvelope;
        try {
          ev = JSON.parse(line) as JournalEventEnvelope;
        } catch {
          failure = {
            valid: false,
            count: totalExpected,
            headHash: state.expectedPrevHash,
            error: 'Corrupt spilled journal JSONL line',
            failedSeq: state.expectedSeq,
          };
          return false;
        }
        if (!ev || ev.worldId !== worldId) return true;
        const stepFailure = verifyJournalEnvelopeStep(ev, state, totalExpected);
        if (stepFailure) {
          failure = stepFailure;
          return false;
        }
        return true;
      });
      if (failure) return failure;
    }

    for (let i = 0; i < bucket.hotEvents.length; i += 1) {
      const stepFailure = verifyJournalEnvelopeStep(bucket.hotEvents[i], state, totalExpected);
      if (stepFailure) return stepFailure;
    }

    if (state.verifiedCount !== totalExpected) {
      return {
        valid: false,
        count: totalExpected,
        headHash: state.expectedPrevHash,
        error: `Spilled journal count mismatch: expected ${totalExpected}, verified ${state.verifiedCount}`,
        failedSeq: state.expectedSeq,
      };
    }

    return {
      valid: true,
      count: state.verifiedCount,
      headHash: state.expectedPrevHash,
    };
  }

  public exportJson(worldId: string): string {
    const bucket = this.buckets.get(worldId);
    if (!bucket) return '[]';
    if (bucket.spilledCount === 0) {
      return stableJsonStringify(bucket.hotEvents);
    }
    const parts: string[] = [];
    if (this.spillPort && this.spillPort.exists()) {
      this.spillPort.forEachLine((line) => {
        let ev: JournalEventEnvelope;
        try {
          ev = JSON.parse(line) as JournalEventEnvelope;
        } catch {
          return;
        }
        if (ev && ev.worldId === worldId) {
          parts.push(stableJsonStringify(ev));
        }
      });
    }
    for (let i = 0; i < bucket.hotEvents.length; i += 1) {
      parts.push(stableJsonStringify(bucket.hotEvents[i]));
    }
    return `[${parts.join(',')}]`;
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
    for (const key of Array.from(this.spilledIdempotencySeq.keys())) {
      if (key.startsWith(prefix)) this.spilledIdempotencySeq.delete(key);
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

// ── Canon.Push Field-Level Diff & World Projection Rebuild ────────────────────

export interface CanonFieldDiff {
  field: string;
  op: 'add' | 'update' | 'remove';
  before?: unknown;
  after?: unknown;
}

export interface CanonCardUpdateDiff {
  nuid: string;
  titleBefore?: string;
  titleAfter?: string;
  contentBefore?: string;
  contentAfter?: string;
  tagsBefore?: string[];
  tagsAfter?: string[];
  fieldDiffs: CanonFieldDiff[];
  versionBefore: number;
  versionAfter: number;
}

export interface CanonPushDiff {
  addedCards: CoreCardRecord[];
  updatedCards: CanonCardUpdateDiff[];
  removedCardNuids: string[];
  unchangedCount: number;
}

function cloneFieldMetaRecord(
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

function cloneCard(card: CoreCardRecord): CoreCardRecord {
  return {
    ...card,
    tags: [...card.tags],
    fields: { ...card.fields },
    fieldMeta: cloneFieldMetaRecord(card.fieldMeta),
    ...(card.components !== undefined
      ? { components: JSON.parse(stableJsonStringify(card.components)) as Record<string, CoreStoredComponentRecord> }
      : {}),
    selfUnawareFields: card.selfUnawareFields ? [...card.selfUnawareFields] : undefined,
    utilities: card.utilities ? { ...card.utilities } : undefined,
    ...(card.boundary !== undefined ? { boundary: { ...card.boundary } } : {}),
  };
}

/**
 * Computes a field-level diff for `canon.push` against `currentWorld`
 * so canon updates are journaled non-destructively and can be undone field-by-field.
 */
export function computeCanonPushDiff(
  currentWorld: CoreWorldState,
  incomingCards: readonly (Partial<CoreCardRecord> & { nuid: string; title: string })[],
): CanonPushDiff {
  const addedCards: CoreCardRecord[] = [];
  const updatedCards: CanonCardUpdateDiff[] = [];
  const removedCardNuids: string[] = [];
  let unchangedCount = 0;

  const seenNuids = new Set<string>();

  for (const incoming of incomingCards) {
    seenNuids.add(incoming.nuid);
    const existing = currentWorld.cards.get(incoming.nuid);
    if (!existing || existing.deleted) {
      addedCards.push({
        id: incoming.id ?? incoming.nuid,
        nuid: incoming.nuid,
        ...(incoming.templateId ? { templateId: incoming.templateId } : {}),
        title: incoming.title,
        type: incoming.type ?? incoming.sig ?? 'CHA',
        sig: (incoming.sig ?? incoming.type ?? 'CHA').toUpperCase(),
        tags: incoming.tags ? [...incoming.tags] : [],
        content: incoming.content ?? '',
        fields: incoming.fields ? { ...incoming.fields } : {},
        fieldMeta: incoming.fieldMeta ? { ...incoming.fieldMeta } : undefined,
        selfUnawareFields: incoming.selfUnawareFields ? [...incoming.selfUnawareFields] : undefined,
        parentPlaceNuid: incoming.parentPlaceNuid ?? null,
        ...(incoming.parentContainerId !== undefined
          ? { parentContainerId: incoming.parentContainerId }
          : {}),
        factionId: incoming.factionId ?? null,
        utilities: incoming.utilities ? { ...incoming.utilities } : undefined,
        ...(incoming.boundary !== undefined ? { boundary: { ...incoming.boundary } } : {}),
        version: (existing?.version ?? 0) + 1,
        deleted: false,
      });
      continue;
    }

    const incomingFields = incoming.fields ?? existing.fields;
    const allKeys = new Set([...Object.keys(existing.fields), ...Object.keys(incomingFields)]);
    const fieldDiffs: CanonFieldDiff[] = [];

    for (const key of Array.from(allKeys).sort()) {
      const hasOld = Object.prototype.hasOwnProperty.call(existing.fields, key);
      const hasNew = Object.prototype.hasOwnProperty.call(incomingFields, key);
      if (!hasOld && hasNew) {
        fieldDiffs.push({ field: key, op: 'add', after: incomingFields[key] });
      } else if (hasOld && !hasNew) {
        fieldDiffs.push({ field: key, op: 'remove', before: existing.fields[key] });
      } else if (stableJsonStringify(existing.fields[key]) !== stableJsonStringify(incomingFields[key])) {
        fieldDiffs.push({
          field: key,
          op: 'update',
          before: existing.fields[key],
          after: incomingFields[key],
        });
      }
    }

    const nextTitle = incoming.title ?? existing.title;
    const nextContent = incoming.content ?? existing.content;
    const nextTags = incoming.tags ? [...incoming.tags] : [...existing.tags];

    const titleChanged = nextTitle !== existing.title;
    const contentChanged = nextContent !== existing.content;
    const tagsChanged = stableJsonStringify(nextTags) !== stableJsonStringify(existing.tags);

    if (!titleChanged && !contentChanged && !tagsChanged && fieldDiffs.length === 0) {
      unchangedCount += 1;
      continue;
    }

    const cardDiff: CanonCardUpdateDiff = {
      nuid: existing.nuid,
      fieldDiffs,
      versionBefore: existing.version,
      versionAfter: existing.version + 1,
    };
    if (titleChanged) {
      cardDiff.titleBefore = existing.title;
      cardDiff.titleAfter = nextTitle;
    }
    if (contentChanged) {
      cardDiff.contentBefore = existing.content;
      cardDiff.contentAfter = nextContent;
    }
    if (tagsChanged) {
      cardDiff.tagsBefore = [...existing.tags];
      cardDiff.tagsAfter = nextTags;
    }
    updatedCards.push(cardDiff);
  }

  for (const existing of currentWorld.cards.values()) {
    if (!existing.deleted && !seenNuids.has(existing.nuid)) {
      removedCardNuids.push(existing.nuid);
    }
  }
  removedCardNuids.sort();

  return { addedCards, updatedCards, removedCardNuids, unchangedCount };
}

const CHANGE_ID_CACHE = new WeakMap<
  CoreWorldState,
  { maxSeq: number; seenLen: number; lastRef: ChangeLogEntry | undefined; usedIds: Set<string> }
>();

const LINK_BY_ID_CACHE = new WeakMap<
  CoreWorldState,
  { seenLen: number; lastRef: CoreLinkRecord | undefined; byId: Map<string, CoreLinkRecord> }
>();

function getLinkByIdFast(state: CoreWorldState, linkId: string): CoreLinkRecord | undefined {
  if (!linkId) return undefined;
  let cache = LINK_BY_ID_CACHE.get(state);
  const len = state.links.length;
  if (!cache) {
    cache = { seenLen: 0, lastRef: undefined, byId: new Map<string, CoreLinkRecord>() };
    LINK_BY_ID_CACHE.set(state, cache);
  } else if (len < cache.seenLen || (cache.seenLen > 0 && state.links[cache.seenLen - 1] !== cache.lastRef)) {
    cache.byId.clear();
    cache.seenLen = 0;
    cache.lastRef = undefined;
  }
  if (len > cache.seenLen) {
    for (let i = cache.seenLen; i < len; i += 1) {
      const l = state.links[i];
      if (l && l.id && !cache.byId.has(l.id)) {
        cache.byId.set(l.id, l);
      }
    }
    cache.seenLen = len;
    cache.lastRef = len > 0 ? state.links[len - 1] : undefined;
  }
  return cache.byId.get(linkId);
}

/**
 * Change numbers are `chg-<seq>`. After a vault reload the journal is empty, so a
 * fresh event seq of 1 would reuse `chg-1` already stored in `recentChanges`.
 * Continue past the highest saved seq, and skip any id that is already taken.
 */
export function allocateUniqueChangeIdentity(
  state: CoreWorldState,
  eventSeq: number,
): { changeId: string; seq: number } {
  let cache = CHANGE_ID_CACHE.get(state);
  const len = state.changes.length;
  if (!cache) {
    cache = { maxSeq: 0, seenLen: 0, lastRef: undefined, usedIds: new Set<string>() };
    CHANGE_ID_CACHE.set(state, cache);
  } else if (len < cache.seenLen || (cache.seenLen > 0 && state.changes[cache.seenLen - 1] !== cache.lastRef)) {
    cache.maxSeq = 0;
    cache.seenLen = 0;
    cache.lastRef = undefined;
    cache.usedIds.clear();
  }
  if (len > cache.seenLen) {
    for (let i = cache.seenLen; i < len; i += 1) {
      const change = state.changes[i];
      if (!change) continue;
      if (typeof change.seq === 'number' && change.seq > cache.maxSeq) cache.maxSeq = change.seq;
      if (typeof change.changeId === 'string' && change.changeId) cache.usedIds.add(change.changeId);
    }
    cache.seenLen = len;
    cache.lastRef = len > 0 ? state.changes[len - 1] : undefined;
  }
  let seq = Math.trunc(eventSeq);
  if (!Number.isFinite(seq) || seq < 1) seq = 1;
  if (seq <= cache.maxSeq) seq = cache.maxSeq + 1;
  let changeId = `chg-${seq}`;
  while (cache.usedIds.has(changeId)) {
    seq += 1;
    changeId = `chg-${seq}`;
  }
  if (seq > cache.maxSeq) cache.maxSeq = seq;
  cache.usedIds.add(changeId);
  return { changeId, seq };
}

export function recordChangeFromEventSnapshots(
  state: CoreWorldState,
  event: Pick<JournalEventEnvelope, 'seq' | 'tick' | 'actor' | 'type' | 'payload'>,
  beforeCards: Map<string, CoreCardRecord | undefined>,
  afterCardNuids: readonly string[],
  beforeLinks: readonly CoreLinkRecord[],
  touchedLinkIds: readonly string[],
  beforeAliases: Map<string, CoreNuidAliasRecord | undefined> = new Map(),
  touchedAliasNuids: readonly string[] = [],
): ChangeLogEntry {
  const cardNuids = Array.from(new Set([...beforeCards.keys(), ...afterCardNuids])).sort();
  const cardDiffs: ChangeCardDiff[] = [];
  const fieldDiffs: ChangeFieldDiff[] = [];
  const touchedKeys: string[] = [];
  const allocatedNuids: string[] = [];

  for (const nuid of cardNuids) {
    const before = beforeCards.get(nuid);
    const after = state.cards.get(nuid);
    if (!before && !after) continue;
    const diff = computeCardTransitionDiffs(before, after);
    cardDiffs.push(diff.cardDiff);
    fieldDiffs.push(...diff.fieldDiffs);
    touchedKeys.push(...diff.touchedKeys);
    allocatedNuids.push(...diff.allocatedNuids);
  }

  const linkDiffs: ChangeLinkDiff[] = [];
  for (const linkId of Array.from(new Set(touchedLinkIds)).sort()) {
    const before = beforeLinks.find((l) => l.id === linkId);
    const after = getLinkByIdFast(state, linkId);
    if (!before && !after) continue;
    linkDiffs.push({
      linkId,
      before: before ? cloneCoreLink(before) : null,
      after: after ? cloneCoreLink(after) : null,
    });
    touchedKeys.push(`link:${linkId}`);
  }

  const aliasDiffs: ChangeAliasDiff[] = [];
  for (const aliasNuid of Array.from(new Set([...beforeAliases.keys(), ...touchedAliasNuids])).sort()) {
    const before = beforeAliases.get(aliasNuid);
    const after = state.nuidAliases.get(aliasNuid);
    if (!before && !after) continue;
    aliasDiffs.push({
      aliasNuid,
      before: before ? cloneAliasRecord(before) : null,
      after: after ? cloneAliasRecord(after) : null,
    });
    touchedKeys.push(`alias:${aliasNuid}`);
  }

  const ident = allocateUniqueChangeIdentity(state, event.seq);
  const entry: ChangeLogEntry = {
    changeId: ident.changeId,
    batchId:
      typeof event.payload.batchId === 'string' && event.payload.batchId
        ? event.payload.batchId
        : ident.changeId,
    seq: ident.seq,
    actor: event.actor,
    mode: (event.payload.mode as AuthoringMode | 'creator' | undefined) ?? 'creator',
    tick: event.tick,
    command:
      typeof event.payload.command === 'string' && event.payload.command
        ? event.payload.command
        : event.type,
    ...(typeof event.payload.sourceProposalId === 'string' && event.payload.sourceProposalId
      ? { sourceProposalId: event.payload.sourceProposalId }
      : {}),
    status: 'active',
    touchedKeys: Array.from(new Set(touchedKeys)).sort(),
    fieldDiffs,
    cardDiffs,
    linkDiffs,
    ...(aliasDiffs.length > 0 ? { aliasDiffs } : {}),
    allocatedNuids,
    retiredNuids: [],
  };

  state.changes.push(entry);
  return entry;
}

export function applyJournalEventToWorldState(state: CoreWorldState, event: JournalEventEnvelope): CoreWorldState {
  state.tick = Math.max(state.tick, event.tick);
  const payload = event.payload;

  switch (event.type) {
    case 'WorldImported': {
      if (payload.settings && typeof payload.settings === 'object') {
        const incomingSettings = payload.settings as Partial<CoreWorldSettings>;
        state.settings = {
          ...state.settings,
          ...incomingSettings,
          markSet: Array.isArray(incomingSettings.markSet)
            ? [...incomingSettings.markSet]
            : [...state.settings.markSet],
          retiredNuids: Array.isArray(incomingSettings.retiredNuids)
            ? [...incomingSettings.retiredNuids]
            : [...(state.settings.retiredNuids ?? [])],
        };
      }
      if (typeof payload.tick === 'number') {
        state.tick = payload.tick;
      }
      if (Array.isArray(payload.cards)) {
        state.cards.clear();
        for (const c of payload.cards as CoreCardRecord[]) {
          state.cards.set(c.nuid, cloneCard(c));
        }
      }
      if (Array.isArray(payload.links)) {
        state.links.length = 0;
        state.links.push(...(payload.links as CoreLinkRecord[]).map((l) => ({ ...l })));
      }
      if (Array.isArray(payload.epistemicEvents)) {
        state.epistemicEvents.length = 0;
        state.epistemicEvents.push(...(payload.epistemicEvents as EpistemicEventRecord[]).map((e) => ({ ...e })));
      }
      if (Array.isArray(payload.memories)) {
        state.memories.length = 0;
        state.memories.push(
          ...(payload.memories as EpisodicMemoryRecord[]).map((m) => ({
            ...m,
            sourceFacts: [...m.sourceFacts],
          })),
        );
      }
      if (payload.intents && typeof payload.intents === 'object' && !Array.isArray(payload.intents)) {
        state.intents.clear();
        for (const [k, v] of Object.entries(payload.intents as Record<string, string>)) {
          state.intents.set(k, v);
        }
      }
      if (Array.isArray(payload.personas)) {
        state.personas.clear();
        for (const p of payload.personas as CorePersonaRecord[]) {
          state.personas.set(p.id, { ...p });
        }
      }
      if (Array.isArray(payload.proposals)) {
        state.proposals.clear();
        for (const p of payload.proposals as CoreProposalRecord[]) {
          state.proposals.set(p.id, cloneProposalRecord(p));
        }
      }
      if (Array.isArray(payload.backlog)) {
        state.backlog.clear();
        for (const b of payload.backlog as CoreBacklogRecord[]) {
          state.backlog.set(b.id, cloneBacklogRecord(b));
        }
      }
      if (Array.isArray(payload.whispers)) {
        state.whispers.clear();
        for (const w of payload.whispers as CoreWhisperRecord[]) {
          state.whispers.set(w.id, cloneWhisperRecord(w));
        }
      }
      if (Array.isArray(payload.changes)) {
        state.changes.length = 0;
        state.changes.push(
          ...(payload.changes as ChangeLogEntry[]).map((c) => JSON.parse(stableJsonStringify(c)) as ChangeLogEntry),
        );
      }
      if (Array.isArray(payload.nuidAliases)) {
        state.nuidAliases.clear();
        for (const al of payload.nuidAliases as CoreNuidAliasRecord[]) {
          if (al?.aliasNuid) state.nuidAliases.set(al.aliasNuid, cloneAliasRecord(al));
        }
      }
      break;
    }

    case 'CardCreated': {
      const card = payload.card as CoreCardRecord | undefined;
      const nuid = card ? card.nuid : String(payload.nuid ?? '');
      if (!nuid) break;
      const beforeCards = new Map<string, CoreCardRecord | undefined>([
        [nuid, state.cards.get(nuid) ? cloneCoreCard(state.cards.get(nuid)!) : undefined],
      ]);
      if (card) {
        state.cards.set(card.nuid, cloneCard(card));
      } else {
        const existing = state.cards.get(nuid);
        state.cards.set(nuid, {
          id: (payload.id as string | number | undefined) ?? existing?.id ?? nuid,
          nuid,
          ...(payload.templateId !== undefined
            ? { templateId: payload.templateId ? String(payload.templateId) : undefined }
            : existing?.templateId
              ? { templateId: existing.templateId }
              : {}),
          title: String(payload.title ?? existing?.title ?? 'Untitled'),
          type: String(payload.type ?? existing?.type ?? 'CHA'),
          sig: String(payload.sig ?? existing?.sig ?? 'CHA').toUpperCase(),
          tags: Array.isArray(payload.tags) ? [...(payload.tags as string[])] : existing?.tags ?? [],
          content: String(payload.content ?? existing?.content ?? ''),
          fields: (payload.fields as Record<string, unknown> | undefined)
            ? { ...(payload.fields as Record<string, unknown>) }
            : { ...(existing?.fields ?? {}) },
          fieldMeta: cloneFieldMetaRecord(payload.fieldMeta as CoreCardRecord['fieldMeta']) ?? cloneFieldMetaRecord(existing?.fieldMeta),
          selfUnawareFields: (payload.selfUnawareFields as string[] | undefined) ?? existing?.selfUnawareFields,
          parentPlaceNuid:
            payload.parentPlaceNuid !== undefined
              ? (payload.parentPlaceNuid as string | null)
              : existing?.parentPlaceNuid ?? null,
          ...(payload.parentContainerId !== undefined
            ? { parentContainerId: payload.parentContainerId as string | null }
            : existing?.parentContainerId !== undefined
              ? { parentContainerId: existing.parentContainerId }
              : {}),
          factionId:
            payload.factionId !== undefined ? (payload.factionId as string | null) : existing?.factionId ?? null,
          utilities: (payload.utilities as Record<string, number> | undefined) ?? existing?.utilities,
          ...(payload.boundary !== undefined
            ? { boundary: { ...(payload.boundary as CoreCardRecord['boundary']) } as CoreCardRecord['boundary'] }
            : existing?.boundary !== undefined
              ? { boundary: { ...existing.boundary } }
              : {}),
          version: (existing?.version ?? 0) + 1,
          deleted: Boolean(payload.deleted ?? false),
        });
      }
      recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      break;
    }

    case 'CardFieldsChanged': {
      const nuid = String(payload.nuid ?? '');
      if (!nuid) break;
      const existing = state.cards.get(nuid);
      const beforeCards = new Map<string, CoreCardRecord | undefined>([
        [nuid, existing ? cloneCoreCard(existing) : undefined],
      ]);
      const changed = (payload.fields as Record<string, unknown> | undefined) ?? {};
      const nextMeta = cloneFieldMetaRecord(payload.fieldMeta as CoreCardRecord['fieldMeta']);
      if (existing) {
        state.cards.set(nuid, {
          ...cloneCard(existing),
          ...(payload.templateId ? { templateId: String(payload.templateId) } : {}),
          fields: { ...existing.fields, ...changed },
          ...(nextMeta
            ? { fieldMeta: { ...(cloneFieldMetaRecord(existing.fieldMeta) ?? {}), ...nextMeta } }
            : {}),
          version: existing.version + 1,
        });
      } else {
        state.cards.set(nuid, {
          id: nuid,
          nuid,
          ...(payload.templateId ? { templateId: String(payload.templateId) } : {}),
          title: nuid,
          type: 'CHA',
          sig: 'CHA',
          tags: [],
          content: '',
          fields: { ...changed },
          ...(nextMeta ? { fieldMeta: nextMeta } : {}),
          parentPlaceNuid: null,
          factionId: null,
          version: 1,
          deleted: false,
        });
      }
      recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      break;
    }

    case 'CardUpdated': {
      const nuid = String(payload.nuid ?? '');
      if (!nuid) break;
      const existing = state.cards.get(nuid);
      const beforeCards = new Map<string, CoreCardRecord | undefined>([
        [nuid, existing ? cloneCoreCard(existing) : undefined],
      ]);
      const patch = (payload.patch as Partial<CoreCardRecord> | undefined) ?? {};
      const replaceFields = Boolean(payload.replaceFields);
      if (existing) {
        const nextCard = cloneCard(existing);
        if (patch.templateId !== undefined) nextCard.templateId = patch.templateId;
        if (patch.title !== undefined) nextCard.title = patch.title;
        if (patch.type !== undefined) nextCard.type = patch.type;
        if (patch.sig !== undefined) nextCard.sig = patch.sig.toUpperCase();
        if (patch.tags !== undefined) nextCard.tags = [...patch.tags];
        if (patch.content !== undefined) nextCard.content = patch.content;
        if (patch.fields !== undefined) {
          nextCard.fields = replaceFields ? { ...patch.fields } : { ...nextCard.fields, ...patch.fields };
        }
        if (patch.fieldMeta !== undefined) {
          const clonedPatchMeta = cloneFieldMetaRecord(patch.fieldMeta) ?? {};
          nextCard.fieldMeta = replaceFields
            ? clonedPatchMeta
            : { ...(cloneFieldMetaRecord(nextCard.fieldMeta) ?? {}), ...clonedPatchMeta };
        }
        if (patch.parentPlaceNuid !== undefined) nextCard.parentPlaceNuid = patch.parentPlaceNuid;
        if (patch.factionId !== undefined) nextCard.factionId = patch.factionId;
        if (patch.utilities !== undefined) nextCard.utilities = { ...patch.utilities };
        if (patch.boundary !== undefined) nextCard.boundary = { ...patch.boundary };
        if (patch.deleted !== undefined) nextCard.deleted = patch.deleted;
        nextCard.version = typeof patch.version === 'number' ? patch.version : existing.version + 1;
        state.cards.set(nuid, nextCard);
      } else {
        state.cards.set(nuid, {
          id: patch.id ?? nuid,
          nuid,
          ...(patch.templateId ? { templateId: patch.templateId } : {}),
          title: patch.title ?? nuid,
          type: patch.type ?? patch.sig ?? 'CHA',
          sig: (patch.sig ?? patch.type ?? 'CHA').toUpperCase(),
          tags: patch.tags ? [...patch.tags] : [],
          content: patch.content ?? '',
          fields: patch.fields ? { ...patch.fields } : {},
          ...(patch.fieldMeta ? { fieldMeta: cloneFieldMetaRecord(patch.fieldMeta) } : {}),
          parentPlaceNuid: patch.parentPlaceNuid ?? null,
          ...(patch.parentContainerId !== undefined
            ? { parentContainerId: patch.parentContainerId }
            : {}),
          factionId: patch.factionId ?? null,
          utilities: patch.utilities ? { ...patch.utilities } : undefined,
          ...(patch.boundary !== undefined ? { boundary: { ...patch.boundary } } : {}),
          version: patch.version ?? 1,
          deleted: Boolean(patch.deleted ?? false),
        });
      }
      recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      break;
    }

    case 'CardSoftDeleted': {
      const nuid = String(payload.nuid ?? '');
      const existing = nuid ? state.cards.get(nuid) : undefined;
      if (existing) {
        const beforeCards = new Map<string, CoreCardRecord | undefined>([[nuid, cloneCoreCard(existing)]]);
        state.cards.set(nuid, {
          ...cloneCard(existing),
          deleted: true,
        });
        recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      }
      break;
    }

    case 'CardRestored': {
      const nuid = String(payload.nuid ?? '');
      const existing = nuid ? state.cards.get(nuid) : undefined;
      if (existing) {
        const beforeCards = new Map<string, CoreCardRecord | undefined>([[nuid, cloneCoreCard(existing)]]);
        state.cards.set(nuid, {
          ...cloneCard(existing),
          deleted: false,
        });
        recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      }
      break;
    }

    case 'CardDeleted': {
      const nuid = String(payload.nuid ?? '');
      if (!nuid) break;
      const existing = state.cards.get(nuid);
      const beforeCards = new Map<string, CoreCardRecord | undefined>([
        [nuid, existing ? cloneCoreCard(existing) : undefined],
      ]);
      const incidentLinks = state.links
        .filter((l) => l.sourceNuid === nuid || l.targetNuid === nuid)
        .map(cloneCoreLink);
      state.cards.delete(nuid);
      if (state.links.length > 0) {
        const remaining = state.links.filter((l) => l.sourceNuid !== nuid && l.targetNuid !== nuid);
        state.links.length = 0;
        state.links.push(...remaining);
      }
      recordChangeFromEventSnapshots(
        state,
        event,
        beforeCards,
        [],
        incidentLinks,
        incidentLinks.map((l) => l.id),
      );
      break;
    }

    case 'CanonPushed': {
      const diff = payload as unknown as CanonPushDiff;
      const beforeCards = new Map<string, CoreCardRecord | undefined>();
      const touchedNuids: string[] = [];
      for (const added of diff.addedCards ?? []) {
        const prev = state.cards.get(added.nuid);
        beforeCards.set(added.nuid, prev ? cloneCoreCard(prev) : undefined);
        touchedNuids.push(added.nuid);
        state.cards.set(added.nuid, cloneCard(added));
      }
      for (const upd of diff.updatedCards ?? []) {
        const existing = state.cards.get(upd.nuid);
        if (!existing) continue;
        beforeCards.set(upd.nuid, cloneCoreCard(existing));
        touchedNuids.push(upd.nuid);
        const nextCard = cloneCard(existing);
        if (upd.titleAfter !== undefined) nextCard.title = upd.titleAfter;
        if (upd.contentAfter !== undefined) nextCard.content = upd.contentAfter;
        if (upd.tagsAfter !== undefined) nextCard.tags = [...upd.tagsAfter];
        for (const fd of upd.fieldDiffs) {
          if (fd.op === 'remove') delete nextCard.fields[fd.field];
          else nextCard.fields[fd.field] = fd.after;
        }
        nextCard.version = upd.versionAfter ?? existing.version + 1;
        state.cards.set(upd.nuid, nextCard);
      }
      for (const removedNuid of diff.removedCardNuids ?? []) {
        const existing = state.cards.get(removedNuid);
        if (existing) {
          beforeCards.set(removedNuid, cloneCoreCard(existing));
          touchedNuids.push(removedNuid);
          state.cards.set(removedNuid, {
            ...cloneCard(existing),
            deleted: true,
            version: existing.version + 1,
          });
        }
      }
      recordChangeFromEventSnapshots(state, event, beforeCards, touchedNuids, [], []);
      break;
    }

    case 'LinkCreated': {
      const link = payload as unknown as CoreLinkRecord;
      if (link.id && link.sourceNuid && link.targetNuid) {
        const cleanLink: CoreLinkRecord = {
          id: link.id,
          sourceNuid: link.sourceNuid,
          targetNuid: link.targetNuid,
          relationshipType: link.relationshipType,
          ...(link.direction !== undefined ? { direction: link.direction } : {}),
          ...(link.axis !== undefined ? { axis: link.axis } : {}),
          ...(link.weightMilli !== undefined ? { weightMilli: link.weightMilli } : {}),
          ...(link.isBidirectional !== undefined ? { isBidirectional: link.isBidirectional } : {}),
          ...(link.isSecret !== undefined ? { isSecret: link.isSecret } : {}),
        };
        const prev = getLinkByIdFast(state, cleanLink.id);
        state.links.push(cleanLink);
        recordChangeFromEventSnapshots(
          state,
          event,
          new Map(),
          [],
          prev ? [cloneCoreLink(prev)] : [],
          [cleanLink.id],
        );
      }
      break;
    }

    case 'LinkUpdated': {
      const linkId = String(payload.id ?? '');
      const updates = (payload.updates as Partial<CoreLinkRecord> | undefined) ?? {};
      const existing = linkId ? getLinkByIdFast(state, linkId) : undefined;
      if (existing) {
        const before = cloneCoreLink(existing);
        Object.assign(existing, updates);
        recordChangeFromEventSnapshots(state, event, new Map(), [], [before], [linkId]);
      }
      break;
    }

    case 'LinkDeleted': {
      const linkId = String(payload.id ?? '');
      if (!linkId) break;
      const idx = state.links.findIndex((l) => l.id === linkId);
      if (idx !== -1) {
        const before = cloneCoreLink(state.links[idx]);
        state.links.splice(idx, 1);
        LINK_BY_ID_CACHE.delete(state);
        recordChangeFromEventSnapshots(state, event, new Map(), [], [before], [linkId]);
      }
      break;
    }

    case 'ChangeUndone': {
      const undoChangeId = String(payload.undoChangeId ?? `undo-${event.seq}`);
      const undoneIds = Array.isArray(payload.undoneIds) ? (payload.undoneIds as string[]) : [];
      const undoneSet = new Set(undoneIds);
      for (const targetId of undoneIds) {
        const chg = state.changes.find((c) => c.changeId === targetId);
        if (chg && chg.status === 'active') {
          revertChangeInWorld(state, chg, undoChangeId, undoneSet);
        }
      }
      break;
    }

    case 'ChangeRedone': {
      const redoChangeId = String(payload.redoChangeId ?? `redo-${event.seq}`);
      const redoneIds = Array.isArray(payload.redoneIds) ? (payload.redoneIds as string[]) : [];
      for (const targetId of redoneIds) {
        const chg = state.changes.find((c) => c.changeId === targetId);
        if (chg && chg.status === 'undone') {
          reapplyChangeInWorld(state, chg);
          chg.redoneOfChangeId = redoChangeId;
        }
      }
      break;
    }

    case 'WorldSettingsChanged':
    case 'AuthoringModeChanged':
    case 'ShadowPolicyChanged':
    case 'TimeModeChanged': {
      const updates = (payload.settings as Partial<CoreWorldSettings> | undefined) ?? payload;
      if (updates.authoringMode === 'outline' || updates.authoringMode === 'discovery') {
        state.settings.authoringMode = updates.authoringMode;
      }
      if (updates.maxPersonaMode === 'outline' || updates.maxPersonaMode === 'discovery') {
        state.settings.maxPersonaMode = updates.maxPersonaMode;
      } else if (updates.maxPersonaMode === null) {
        delete state.settings.maxPersonaMode;
      }
      if (typeof updates.shadowEnabled === 'boolean') {
        state.settings.shadowEnabled = updates.shadowEnabled;
      }
      if (typeof updates.shadowPurpose === 'string') {
        state.settings.shadowPurpose = updates.shadowPurpose;
      } else if (updates.shadowPurpose === null) {
        delete state.settings.shadowPurpose;
      }
      if (updates.timeMode === 'paused' || updates.timeMode === 'step' || updates.timeMode === 'live') {
        state.settings.timeMode = updates.timeMode;
      }
      if (typeof updates.timeScale === 'number') state.settings.timeScale = updates.timeScale;
      if (updates.catchupPolicy === 'off' || updates.catchupPolicy === 'offer' || updates.catchupPolicy === 'auto') {
        state.settings.catchupPolicy = updates.catchupPolicy;
      }
      if (typeof updates.catchupMaxSpan === 'number') state.settings.catchupMaxSpan = updates.catchupMaxSpan;
      if (typeof updates.catchupMaxEvents === 'number') state.settings.catchupMaxEvents = updates.catchupMaxEvents;
      if (typeof updates.catchupMaxAgentSteps === 'number') {
        state.settings.catchupMaxAgentSteps = updates.catchupMaxAgentSteps;
      }
      if (Array.isArray(updates.markSet)) {
        state.settings.markSet = [...(updates.markSet as string[])];
      }
      state.ecsStateCache = null;
      break;
    }

    case 'TickAdvanced': {
      if (typeof payload.toTick === 'number') {
        state.tick = Math.max(state.tick, payload.toTick);
      }
      if (payload.runtimeAfter && typeof payload.runtimeAfter === 'object') {
        applyRuntimeSnapshotToWorld(state, payload.runtimeAfter as CoreRuntimeSnapshot);
        const ident = allocateUniqueChangeIdentity(state, event.seq);
        state.changes.push({
          changeId: ident.changeId,
          batchId:
            typeof payload.batchId === 'string' && payload.batchId ? payload.batchId : ident.changeId,
          seq: ident.seq,
          actor: event.actor,
          mode: 'creator',
          tick: event.tick,
          command: 'time.advance.catchup',
          status: 'active',
          touchedKeys: ['runtime:catchup'],
          fieldDiffs: [],
          cardDiffs: [],
          linkDiffs: [],
          runtimeSnapshotBefore: payload.runtimeBefore as CoreRuntimeSnapshot | undefined,
          runtimeSnapshotAfter: payload.runtimeAfter as CoreRuntimeSnapshot,
          allocatedNuids: [],
          retiredNuids: [],
        });
      }
      break;
    }

    case 'PersonaUpserted': {
      const persona = payload.persona as CorePersonaRecord | undefined;
      if (persona?.id) {
        state.personas.set(persona.id, { ...persona });
      }
      break;
    }

    case 'ProposalCreated': {
      const proposal = payload.proposal as CoreProposalRecord | undefined;
      if (proposal?.id) {
        state.proposals.set(proposal.id, cloneProposalRecord(proposal));
      }
      break;
    }

    case 'ProposalApproved': {
      const proposalId = String(payload.proposalId ?? '');
      const proposal = proposalId ? state.proposals.get(proposalId) : undefined;
      if (proposal) {
        proposal.status = 'approved';
      }
      break;
    }

    case 'ProposalRejected': {
      const proposalId = String(payload.proposalId ?? '');
      const proposal = proposalId ? state.proposals.get(proposalId) : undefined;
      if (proposal) {
        proposal.status = 'rejected';
      }
      break;
    }

    case 'ProposalArchived': {
      const proposalId = String(payload.proposalId ?? '');
      const proposal = proposalId ? state.proposals.get(proposalId) : undefined;
      if (proposal) {
        proposal.status = 'archived';
      }
      const backlogItem = payload.backlogItem as CoreBacklogRecord | undefined;
      if (backlogItem?.id) {
        state.backlog.set(backlogItem.id, cloneBacklogRecord(backlogItem));
      }
      break;
    }

    case 'WhisperRaised': {
      const whisper = payload.whisper as CoreWhisperRecord | undefined;
      if (whisper?.id) {
        state.whispers.set(whisper.id, cloneWhisperRecord(whisper));
      }
      break;
    }

    case 'WhisperDismissed': {
      const whisperId = String(payload.whisperId ?? '');
      const whisper = whisperId ? state.whispers.get(whisperId) : undefined;
      if (whisper) {
        whisper.dismissed = true;
      }
      break;
    }

    case 'BrowserStorageMigrated': {
      const proposals = Array.isArray(payload.proposals) ? (payload.proposals as CoreProposalRecord[]) : [];
      for (const p of proposals) {
        if (p?.id && !state.proposals.has(p.id)) {
          state.proposals.set(p.id, cloneProposalRecord(p));
        }
      }
      const backlogItems = Array.isArray(payload.backlog) ? (payload.backlog as CoreBacklogRecord[]) : [];
      for (const b of backlogItems) {
        if (b?.id && !state.backlog.has(b.id)) {
          state.backlog.set(b.id, cloneBacklogRecord(b));
        }
      }
      const whispers = Array.isArray(payload.whispers) ? (payload.whispers as CoreWhisperRecord[]) : [];
      for (const w of whispers) {
        if (w?.id && !state.whispers.has(w.id)) {
          state.whispers.set(w.id, cloneWhisperRecord(w));
        }
      }
      if (Array.isArray(payload.addedMarks)) {
        for (const m of payload.addedMarks as string[]) {
          if (!state.settings.markSet.includes(m)) {
            state.settings.markSet.push(m);
          }
        }
      }
      break;
    }

    case 'KnowledgeAsserted': {
      const ev = payload as unknown as EpistemicEventRecord;
      if (ev.id && ev.subjectNuid) {
        state.epistemicEvents.push({ ...ev });
      }
      break;
    }

    case 'MemoryRecorded': {
      const mem = payload as unknown as EpisodicMemoryRecord;
      if (mem.id && mem.ownerNuid) {
        state.memories.push({ ...mem, sourceFacts: [...(mem.sourceFacts ?? [])] });
      }
      break;
    }

    case 'IntentSet': {
      const entityNuid = String(payload.entityNuid ?? '');
      const goalId = payload.goalId as string | null;
      if (!entityNuid) break;
      if (goalId === null || goalId === undefined) state.intents.delete(entityNuid);
      else state.intents.set(entityNuid, goalId);
      break;
    }

    case 'TimelineBranched':
      break;

    case 'ComponentAdded':
    case 'ComponentRemoved':
    case 'ComponentUpgraded': {
      const nuid = String(payload.nuid ?? '');
      const existing = nuid ? state.cards.get(nuid) : undefined;
      if (!existing) break;
      const beforeCards = new Map<string, CoreCardRecord | undefined>([[nuid, cloneCoreCard(existing)]]);
      const next = cloneCoreCard(existing);
      if (payload.afterComponents && typeof payload.afterComponents === 'object') {
        next.components = JSON.parse(
          stableJsonStringify(payload.afterComponents),
        ) as Record<string, CoreStoredComponentRecord>;
      }
      if (payload.afterFields && typeof payload.afterFields === 'object') {
        next.fields = { ...next.fields, ...(payload.afterFields as Record<string, unknown>) };
      }
      next.version = typeof payload.afterVersion === 'number' ? payload.afterVersion : existing.version + 1;
      state.cards.set(nuid, next);
      recordChangeFromEventSnapshots(state, event, beforeCards, [nuid], [], []);
      break;
    }

    case 'EntityMerged': {
      const sourceNuid = String(payload.sourceNuid ?? '');
      const targetNuid = String(payload.targetNuid ?? '');
      const srcCard = sourceNuid ? state.cards.get(sourceNuid) : undefined;
      const tgtCard = targetNuid ? state.cards.get(targetNuid) : undefined;
      if (!srcCard || !tgtCard) break;
      const beforeCards = new Map<string, CoreCardRecord | undefined>([
        [sourceNuid, cloneCoreCard(srcCard)],
        [targetNuid, cloneCoreCard(tgtCard)],
      ]);
      const beforeAliases = new Map<string, CoreNuidAliasRecord | undefined>([
        [sourceNuid, state.nuidAliases.get(sourceNuid) ? cloneAliasRecord(state.nuidAliases.get(sourceNuid)!) : undefined],
      ]);
      const nextTarget = cloneCoreCard(tgtCard);
      if (payload.targetAfterComponents && typeof payload.targetAfterComponents === 'object') {
        nextTarget.components = JSON.parse(
          stableJsonStringify(payload.targetAfterComponents),
        ) as Record<string, CoreStoredComponentRecord>;
      }
      if (payload.targetAfterFields && typeof payload.targetAfterFields === 'object') {
        nextTarget.fields = { ...(payload.targetAfterFields as Record<string, unknown>) };
      }
      nextTarget.version =
        typeof payload.targetAfterVersion === 'number' ? payload.targetAfterVersion : tgtCard.version + 1;
      state.cards.set(targetNuid, nextTarget);
      state.cards.delete(sourceNuid);
      const aliasRec = payload.aliasRecord as CoreNuidAliasRecord | undefined;
      if (aliasRec?.aliasNuid) {
        state.nuidAliases.set(aliasRec.aliasNuid, cloneAliasRecord(aliasRec));
      }
      recordChangeFromEventSnapshots(
        state,
        event,
        beforeCards,
        [targetNuid],
        [],
        [],
        beforeAliases,
        aliasRec?.aliasNuid ? [aliasRec.aliasNuid] : [],
      );
      break;
    }

    case 'ComponentsMigrated': {
      const cardUpdates = Array.isArray(payload.cardUpdates)
        ? (payload.cardUpdates as Array<{ nuid: string; afterComponents: Record<string, CoreStoredComponentRecord> }>)
        : [];
      const merges = Array.isArray(payload.merges)
        ? (payload.merges as Array<{
            sourceNuid: string;
            targetNuid: string;
            targetAfterComponents: Record<string, CoreStoredComponentRecord>;
            targetAfterFields?: Record<string, unknown>;
            targetAfterVersion?: number;
            aliasRecord: CoreNuidAliasRecord;
          }>)
        : [];
      const beforeCards = new Map<string, CoreCardRecord | undefined>();
      const afterCardNuids = new Set<string>();
      const beforeAliases = new Map<string, CoreNuidAliasRecord | undefined>();
      const afterAliasNuids: string[] = [];

      for (const cu of cardUpdates) {
        const existing = state.cards.get(cu.nuid);
        if (!existing) continue;
        beforeCards.set(cu.nuid, cloneCoreCard(existing));
        const next = cloneCoreCard(existing);
        next.components = JSON.parse(
          stableJsonStringify(cu.afterComponents),
        ) as Record<string, CoreStoredComponentRecord>;
        state.cards.set(cu.nuid, next);
        afterCardNuids.add(cu.nuid);
      }

      for (const m of merges) {
        const src = state.cards.get(m.sourceNuid);
        const tgt = state.cards.get(m.targetNuid);
        if (!src || !tgt) continue;
        if (!beforeCards.has(m.sourceNuid)) beforeCards.set(m.sourceNuid, cloneCoreCard(src));
        if (!beforeCards.has(m.targetNuid)) beforeCards.set(m.targetNuid, cloneCoreCard(tgt));
        beforeAliases.set(
          m.sourceNuid,
          state.nuidAliases.get(m.sourceNuid) ? cloneAliasRecord(state.nuidAliases.get(m.sourceNuid)!) : undefined,
        );
        const nextTgt = cloneCoreCard(tgt);
        nextTgt.components = JSON.parse(
          stableJsonStringify(m.targetAfterComponents),
        ) as Record<string, CoreStoredComponentRecord>;
        if (m.targetAfterFields) {
          nextTgt.fields = { ...m.targetAfterFields };
        }
        nextTgt.version = m.targetAfterVersion ?? nextTgt.version + 1;
        state.cards.set(m.targetNuid, nextTgt);
        state.cards.delete(m.sourceNuid);
        afterCardNuids.add(m.targetNuid);
        afterCardNuids.delete(m.sourceNuid);
        if (m.aliasRecord?.aliasNuid) {
          state.nuidAliases.set(m.aliasRecord.aliasNuid, cloneAliasRecord(m.aliasRecord));
          afterAliasNuids.push(m.aliasRecord.aliasNuid);
        }
      }

      recordChangeFromEventSnapshots(
        state,
        event,
        beforeCards,
        Array.from(afterCardNuids),
        [],
        [],
        beforeAliases,
        afterAliasNuids,
      );
      break;
    }

    case 'RuntimeTrackerSet': {
      const nuid = String(payload.nuid ?? '');
      const label = String(payload.label ?? '');
      const tracker = payload.tracker as CoreRuntimeTrackerEntry | undefined;
      if (nuid && label && tracker) {
        const bag = state.runtimeTrackers.get(nuid) ?? {};
        bag[label] = { ...tracker };
        state.runtimeTrackers.set(nuid, bag);
      }
      break;
    }

    case 'EventScheduled': {
      const ev = payload.scheduled as CoreScheduledEventRecord | undefined;
      if (ev?.id) {
        state.scheduledEvents.set(ev.id, { ...ev });
      }
      break;
    }

    case 'EventCancelled': {
      const eventId = String(payload.eventId ?? '');
      if (eventId) {
        state.scheduledEvents.delete(eventId);
      }
      break;
    }

    case 'CatchUpSummarized': {
      const summary = payload.summary as CoreCatchUpSummaryRecord | undefined;
      if (summary?.batchId) {
        const already = state.runtimeState.catchupSummaries.some((s) => s.batchId === summary.batchId);
        if (!already) {
          state.runtimeState.catchupSummaries.push(
            JSON.parse(stableJsonStringify(summary)) as CoreCatchUpSummaryRecord,
          );
        }
      }
      break;
    }

    case 'CatchUpTruncated':
      break;

    case 'NarrationProduced':
    case 'NarrationRefused': {
      const rec = payload.narration as CoreNarrationRecord | undefined;
      if (rec?.id) {
        state.narrations.push({ ...rec, sourceEventIds: [...(rec.sourceEventIds ?? [])] });
      }
      break;
    }

    case 'SurfaceAliasNoted': {
      const aliasRec = payload.aliasRecord as CoreNuidAliasRecord | undefined;
      if (aliasRec?.aliasNuid && aliasRec.targetNuid) {
        const beforeAliases = new Map<string, CoreNuidAliasRecord | undefined>([
          [aliasRec.aliasNuid, state.nuidAliases.get(aliasRec.aliasNuid) ? cloneAliasRecord(state.nuidAliases.get(aliasRec.aliasNuid)!) : undefined],
        ]);
        state.nuidAliases.set(aliasRec.aliasNuid, cloneAliasRecord(aliasRec));
        recordChangeFromEventSnapshots(state, event, new Map(), [], [], [], beforeAliases, [aliasRec.aliasNuid]);
      }
      break;
    }

    case 'McpToolCalled': {
      const rec = payload.audit as CoreMcpToolAuditRecord | undefined;
      if (rec?.tool) {
        state.mcpToolAudit.push({ ...rec });
      }
      break;
    }
  }

  return state;
}

export function rebuildWorldProjectionFromJournal(
  worldId: string,
  events: readonly JournalEventEnvelope[],
  toSeq?: number,
): CoreWorldState {
  const state = createEmptyWorldState(worldId);
  for (const event of events) {
    if (toSeq !== undefined && event.seq > toSeq) break;
    applyJournalEventToWorldState(state, event);
  }
  return state;
}

export function serializeWorldProjection(state: CoreWorldState): string {
  const cardsObj: Record<string, CoreCardRecord> = {};
  for (const nuid of Array.from(state.cards.keys()).sort()) {
    const card = state.cards.get(nuid)!;
    cardsObj[nuid] = {
      id: card.id,
      nuid: card.nuid,
      ...(card.templateId ? { templateId: card.templateId } : {}),
      title: card.title,
      type: card.type,
      sig: card.sig,
      tags: [...card.tags],
      content: card.content,
      fields: { ...card.fields },
      ...(card.fieldMeta ? { fieldMeta: card.fieldMeta } : {}),
      ...(card.components !== undefined ? { components: card.components } : {}),
      ...(card.selfUnawareFields ? { selfUnawareFields: [...card.selfUnawareFields] } : {}),
      parentPlaceNuid: card.parentPlaceNuid ?? null,
      ...(card.parentContainerId !== undefined
        ? { parentContainerId: card.parentContainerId }
        : {}),
      factionId: card.factionId ?? null,
      ...(card.utilities ? { utilities: { ...card.utilities } } : {}),
      version: card.version,
      deleted: Boolean(card.deleted),
    };
  }
  const intentsObj: Record<string, string> = {};
  for (const nuid of Array.from(state.intents.keys()).sort()) {
    intentsObj[nuid] = state.intents.get(nuid)!;
  }
  const personasObj: Record<string, CorePersonaRecord> = {};
  for (const pid of Array.from(state.personas.keys()).sort()) {
    personasObj[pid] = { ...state.personas.get(pid)! };
  }
  const proposalsObj: Record<string, CoreProposalRecord> = {};
  for (const id of Array.from(state.proposals.keys()).sort()) {
    proposalsObj[id] = cloneProposalRecord(state.proposals.get(id)!);
  }
  const backlogObj: Record<string, CoreBacklogRecord> = {};
  for (const id of Array.from(state.backlog.keys()).sort()) {
    backlogObj[id] = cloneBacklogRecord(state.backlog.get(id)!);
  }
  const whispersObj: Record<string, CoreWhisperRecord> = {};
  for (const id of Array.from(state.whispers.keys()).sort()) {
    whispersObj[id] = cloneWhisperRecord(state.whispers.get(id)!);
  }
  const aliasesObj: Record<string, CoreNuidAliasRecord> = {};
  for (const id of Array.from(state.nuidAliases.keys()).sort()) {
    aliasesObj[id] = cloneAliasRecord(state.nuidAliases.get(id)!);
  }
  const trackersObj: Record<string, Record<string, CoreRuntimeTrackerEntry>> = {};
  for (const nuid of Array.from(state.runtimeTrackers.keys()).sort()) {
    const rec = state.runtimeTrackers.get(nuid)!;
    const sorted: Record<string, CoreRuntimeTrackerEntry> = {};
    for (const k of Object.keys(rec).sort()) sorted[k] = { ...rec[k] };
    trackersObj[nuid] = sorted;
  }
  const scheduledArr = Array.from(state.scheduledEvents.values())
    .map((ev) => ({ ...ev }))
    .sort((a, b) => (a.dueTick !== b.dueTick ? a.dueTick - b.dueTick : compareCodeUnit(a.id, b.id)));
  const hasRuntimeState =
    state.runtimeState.catchupSummaries.length > 0 || Object.keys(state.runtimeState.drives).length > 0;

  return stableJsonStringify({
    worldId: state.worldId,
    settings: state.settings,
    tick: state.tick,
    cards: cardsObj,
    links: state.links,
    epistemicEvents: state.epistemicEvents,
    memories: state.memories,
    intents: intentsObj,
    personas: personasObj,
    proposals: proposalsObj,
    backlog: backlogObj,
    whispers: whispersObj,
    changes: state.changes,
    ...(state.nuidAliases.size > 0 ? { nuidAliases: aliasesObj } : {}),
    ...(state.runtimeTrackers.size > 0 ? { runtimeTrackers: trackersObj } : {}),
    ...(scheduledArr.length > 0 ? { scheduledEvents: scheduledArr } : {}),
    ...(hasRuntimeState ? { runtimeState: state.runtimeState } : {}),
    ...(state.narrations.length > 0 ? { narrations: state.narrations } : {}),
  });
}

export function computeWorldProjectionHash(state: CoreWorldState): string {
  return sha256Hex(serializeWorldProjection(state));
}

/**
 * Canonical JSON for one active card, matching cloneCoreCard + stableJsonStringify
 * without retaining a world-sized clone map.
 */
function canonicalActiveCardJson(card: CoreCardRecord): string {
  let clonedFieldMeta: Record<string, CoreFieldMeta> | undefined;
  if (card.fieldMeta) {
    clonedFieldMeta = {};
    for (const [k, v] of Object.entries(card.fieldMeta)) {
      if (!v || typeof v !== 'object') continue;
      clonedFieldMeta[k] = v;
    }
  }
  const snapshot: CoreCardRecord = {
    ...card,
    tags: card.tags,
    fields: card.fields,
    fieldMeta: clonedFieldMeta,
    ...(card.components !== undefined ? { components: card.components } : {}),
    selfUnawareFields: card.selfUnawareFields ? card.selfUnawareFields : undefined,
    utilities: card.utilities ? card.utilities : undefined,
    ...(card.boundary !== undefined ? { boundary: card.boundary } : {}),
  };
  return stableJsonStringify(snapshot);
}

function writeCanonicalActiveWorldState(state: CoreWorldState, hasher: Sha256Hasher): void {
  hasher.update('{"cards":{');
  const cardNuids = Array.from(state.cards.keys()).sort();
  let firstCard = true;
  for (let i = 0; i < cardNuids.length; i += 1) {
    const nuid = cardNuids[i];
    const card = state.cards.get(nuid)!;
    if (card.deleted) continue;
    if (!firstCard) hasher.update(',');
    firstCard = false;
    hasher.update(JSON.stringify(nuid));
    hasher.update(':');
    hasher.update(canonicalActiveCardJson(card));
  }
  hasher.update('},"epistemicEvents":');
  hasher.update(stableJsonStringify(state.epistemicEvents));
  hasher.update(',"intents":{');
  const intentKeys = Array.from(state.intents.keys()).sort();
  for (let i = 0; i < intentKeys.length; i += 1) {
    const key = intentKeys[i];
    if (i > 0) hasher.update(',');
    hasher.update(JSON.stringify(key));
    hasher.update(':');
    hasher.update(stableJsonStringify(state.intents.get(key)!));
  }
  hasher.update('},"links":[');
  const activeLinks: CoreLinkRecord[] = [];
  for (let i = 0; i < state.links.length; i += 1) {
    const link = state.links[i];
    const src = state.cards.get(link.sourceNuid);
    const tgt = state.cards.get(link.targetNuid);
    if ((!src || !src.deleted) && (!tgt || !tgt.deleted)) {
      activeLinks.push(link);
    }
  }
  activeLinks.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (let i = 0; i < activeLinks.length; i += 1) {
    if (i > 0) hasher.update(',');
    hasher.update(stableJsonStringify(activeLinks[i]));
  }
  hasher.update('],"memories":');
  hasher.update(stableJsonStringify(state.memories));
  if (state.nuidAliases.size > 0) {
    hasher.update(',"nuidAliases":{');
    const aliasKeys = Array.from(state.nuidAliases.keys()).sort();
    for (let i = 0; i < aliasKeys.length; i += 1) {
      const key = aliasKeys[i];
      if (i > 0) hasher.update(',');
      hasher.update(JSON.stringify(key));
      hasher.update(':');
      hasher.update(stableJsonStringify(cloneAliasRecord(state.nuidAliases.get(key)!)));
    }
    hasher.update('}');
  }
  hasher.update(',"settings":');
  hasher.update(
    stableJsonStringify({
      authoringMode: state.settings.authoringMode,
      maxPersonaMode: state.settings.maxPersonaMode ?? null,
      shadowEnabled: state.settings.shadowEnabled,
      shadowPurpose: state.settings.shadowPurpose ?? null,
      timeMode: state.settings.timeMode,
      markSet: [...state.settings.markSet],
    }),
  );
  hasher.update(',"worldId":');
  hasher.update(stableJsonStringify(state.worldId));
  hasher.update('}');
}

export function computeCanonicalWorldHash(state: CoreWorldState): string {
  const hasher = createSha256Hasher();
  writeCanonicalActiveWorldState(state, hasher);
  return hasher.digestHex();
}

/**
 * Stream a canonical fingerprint of one Valkyrie scope: the supplied nuid set
 * (scope root + structural descendants) and the links whose endpoints both sit
 * inside that set. Uses the same card/link canonical JSON as the whole-world hash.
 */
export function computeCanonicalScopedWorldHash(
  state: CoreWorldState,
  scopeNuids: ReadonlySet<string>,
): string {
  const hasher = createSha256Hasher();
  hasher.update('{"cards":{');
  const cardNuids = Array.from(state.cards.keys()).sort();
  let firstCard = true;
  for (let i = 0; i < cardNuids.length; i += 1) {
    const nuid = cardNuids[i];
    if (!scopeNuids.has(nuid)) continue;
    const card = state.cards.get(nuid)!;
    if (card.deleted) continue;
    if (!firstCard) hasher.update(',');
    firstCard = false;
    hasher.update(JSON.stringify(nuid));
    hasher.update(':');
    hasher.update(canonicalActiveCardJson(card));
  }
  hasher.update('},"intents":{');
  const intentKeys = Array.from(state.intents.keys()).sort();
  let firstIntent = true;
  for (let i = 0; i < intentKeys.length; i += 1) {
    const key = intentKeys[i];
    if (!scopeNuids.has(key)) continue;
    if (!firstIntent) hasher.update(',');
    firstIntent = false;
    hasher.update(JSON.stringify(key));
    hasher.update(':');
    hasher.update(stableJsonStringify(state.intents.get(key)!));
  }
  hasher.update('},"links":[');
  const activeLinks: CoreLinkRecord[] = [];
  for (let i = 0; i < state.links.length; i += 1) {
    const link = state.links[i];
    if (!scopeNuids.has(link.sourceNuid) || !scopeNuids.has(link.targetNuid)) continue;
    const src = state.cards.get(link.sourceNuid);
    const tgt = state.cards.get(link.targetNuid);
    if ((!src || !src.deleted) && (!tgt || !tgt.deleted)) {
      activeLinks.push(link);
    }
  }
  activeLinks.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (let i = 0; i < activeLinks.length; i += 1) {
    if (i > 0) hasher.update(',');
    hasher.update(stableJsonStringify(activeLinks[i]));
  }
  hasher.update('],"scopeNuids":');
  hasher.update(stableJsonStringify(Array.from(scopeNuids).sort()));
  hasher.update(',"worldId":');
  hasher.update(stableJsonStringify(state.worldId));
  hasher.update('}');
  return hasher.digestHex();
}

export function computeRuntimeWorldHash(state: CoreWorldState): string {
  return sha256Hex(serializeRuntimeWorldState(state));
}
