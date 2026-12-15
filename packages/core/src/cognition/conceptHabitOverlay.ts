// @target: /packages/core/src/cognition/conceptHabitOverlay.ts [new file] | @lang: typescript | @theory: Predictive Processing & Epistemic Habit Overlay
// @intent: Store concept/synset-only integer habit offsets [-200, 200] with max +-10 steps, rollback snapshots, decay, and append-only WeightChangeEvent logging without ever mutating canon or link weightMilli.

import {
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  isCardNuidKey,
  validateWeightChangeEvent,
  type HardVerifierKind,
  type ImmutablePromiseBook,
  type WeightChangeEvent,
} from '../lorescript/v5/promises';

export interface ConceptHabitOverlaySnapshot {
  readonly snapshotId: string;
  readonly offsets: Readonly<Record<string, number>>;
  readonly contextBlocks?: Readonly<Record<string, readonly string[]>>;
  readonly logLength: number;
  readonly hash: string;
}

export interface ConceptHabitApplyResult {
  readonly ok: boolean;
  readonly event?: WeightChangeEvent;
  readonly reasons: readonly string[];
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function normalizeConceptKey(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Epistemic Concept Habit Overlay:
 * - Stores signed integer offsets in [-200, 200] strictly keyed by concept/synset identifiers.
 * - Rejects any story-card NUID so habits never leak secrets or memorize card identities.
 * - Never touches canonical facts or CoreLinkRecord.weightMilli.
 */
export class ConceptHabitOverlay {
  private readonly promiseBook: ImmutablePromiseBook;
  private offsets: Record<string, number> = Object.create(null) as Record<string, number>;
  private contextBlocks: Record<string, Record<string, true>> = Object.create(null) as Record<
    string,
    Record<string, true>
  >;
  private readonly weightChangeLog: WeightChangeEvent[] = [];
  private snapshotCounter = 0;

  constructor(promiseBook: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK) {
    this.promiseBook = promiseBook;
  }

  public blockInContext(conceptKey: string, contextTag: string): boolean {
    if (isCardNuidKey(conceptKey)) return false;
    const key = normalizeConceptKey(conceptKey);
    const ctx = normalizeConceptKey(contextTag);
    if (!key || !ctx) return false;
    if (!Object.prototype.hasOwnProperty.call(this.contextBlocks, key)) {
      this.contextBlocks[key] = Object.create(null) as Record<string, true>;
    }
    this.contextBlocks[key][ctx] = true;
    return true;
  }

  public unblockInContext(conceptKey: string, contextTag: string): boolean {
    const key = normalizeConceptKey(conceptKey);
    const ctx = normalizeConceptKey(contextTag);
    if (!key || !ctx || !Object.prototype.hasOwnProperty.call(this.contextBlocks, key)) return false;
    if (Object.prototype.hasOwnProperty.call(this.contextBlocks[key], ctx)) {
      delete this.contextBlocks[key][ctx];
      if (Object.keys(this.contextBlocks[key]).length === 0) {
        delete this.contextBlocks[key];
      }
      return true;
    }
    return false;
  }

  public isBlockedInContext(conceptKey: string, contextTag?: string): boolean {
    if (!contextTag) return false;
    const key = normalizeConceptKey(conceptKey);
    const ctx = normalizeConceptKey(contextTag);
    if (!key || !ctx || !Object.prototype.hasOwnProperty.call(this.contextBlocks, key)) return false;
    return Object.prototype.hasOwnProperty.call(this.contextBlocks[key], ctx);
  }

  public getEffectiveOffset(conceptKey: string, contextTag?: string): number {
    if (this.isBlockedInContext(conceptKey, contextTag)) return 0;
    return this.getOffset(conceptKey);
  }

  public getOffset(conceptKey: string): number {
    if (isCardNuidKey(conceptKey)) return 0;
    const key = normalizeConceptKey(conceptKey);
    if (!key || !Object.prototype.hasOwnProperty.call(this.offsets, key)) return 0;
    return this.offsets[key];
  }

  public getKeys(): string[] {
    return Object.keys(this.offsets).sort();
  }

  public getWeightChangeLog(): readonly WeightChangeEvent[] {
    return this.weightChangeLog;
  }

  public toPlainRecord(): Record<string, number> {
    const out: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const k of this.getKeys()) {
      out[k] = this.offsets[k];
    }
    return out;
  }

  public snapshotHash(): string {
    const keys = this.getKeys();
    const parts: string[] = [];
    for (const k of keys) {
      parts.push(`${k}=${this.offsets[k]}`);
    }
    for (const k of Object.keys(this.contextBlocks).sort()) {
      const ctxs = Object.keys(this.contextBlocks[k]).sort();
      if (ctxs.length > 0) parts.push(`blk:${k}=${ctxs.join(',')}`);
    }
    return fnv1aHex(parts.join('|'));
  }

  public checkpoint(label?: string): ConceptHabitOverlaySnapshot {
    this.snapshotCounter += 1;
    const snapshotId = label && label.trim() ? label.trim() : `snap_${this.snapshotCounter}`;
    const copy: Record<string, number> = {};
    for (const k of this.getKeys()) {
      copy[k] = this.offsets[k];
    }
    const blockCopy: Record<string, readonly string[]> = {};
    for (const k of Object.keys(this.contextBlocks).sort()) {
      blockCopy[k] = Object.keys(this.contextBlocks[k]).sort();
    }
    return {
      snapshotId,
      offsets: copy,
      contextBlocks: blockCopy,
      logLength: this.weightChangeLog.length,
      hash: this.snapshotHash(),
    };
  }

  public rollback(snapshot: ConceptHabitOverlaySnapshot): void {
    const next: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const k of Object.keys(snapshot.offsets)) {
      if (!Object.prototype.hasOwnProperty.call(snapshot.offsets, k)) continue;
      if (isCardNuidKey(k)) continue;
      const val = clampInt(
        snapshot.offsets[k],
        -this.promiseBook.maxHabitMagnitudeMilli,
        this.promiseBook.maxHabitMagnitudeMilli,
      );
      if (val !== 0) next[k] = val;
    }
    this.offsets = next;
    const nextBlocks: Record<string, Record<string, true>> = Object.create(null) as Record<
      string,
      Record<string, true>
    >;
    if (snapshot.contextBlocks) {
      for (const k of Object.keys(snapshot.contextBlocks)) {
        const list = snapshot.contextBlocks[k];
        if (!Array.isArray(list) || list.length === 0) continue;
        nextBlocks[k] = Object.create(null) as Record<string, true>;
        for (const ctx of list) nextBlocks[k][ctx] = true;
      }
    }
    this.contextBlocks = nextBlocks;
    if (snapshot.logLength >= 0 && snapshot.logLength < this.weightChangeLog.length) {
      this.weightChangeLog.length = snapshot.logLength;
    }
  }

  /**
   * Applies one bounded integer step onto a concept/synset key after validating all
   * ImmutablePromiseBook invariants (concept-only, +-10 max step, hard verifier required).
   */
  public applyWeightChange(input: {
    id?: string;
    conceptKey: string;
    synsetId?: string;
    deltaMilli: number;
    hardVerifier: HardVerifierKind | string;
    verifierRef: string;
    snapshotId: string;
    sleepStep: number;
    mutatesCanon?: boolean;
    mutatesWeightMilli?: boolean;
  }): ConceptHabitApplyResult {
    if (isCardNuidKey(input.conceptKey)) {
      return {
        ok: false,
        reasons: [`Concept-only invariant violated: "${input.conceptKey}" is a card NUID.`],
      };
    }

    const key = normalizeConceptKey(input.conceptKey);
    const prev = this.getOffset(key);
    const step = clampInt(
      input.deltaMilli,
      -this.promiseBook.maxHabitStepMilli,
      this.promiseBook.maxHabitStepMilli,
    );
    const boundedDelta = Math.trunc(input.deltaMilli);
    const nextOffset = clampInt(
      prev + step,
      -this.promiseBook.maxHabitMagnitudeMilli,
      this.promiseBook.maxHabitMagnitudeMilli,
    );

    const candidate: WeightChangeEvent = {
      id: input.id ?? `wc_${this.weightChangeLog.length + 1}_${key}`,
      conceptKey: key,
      ...(input.synsetId ? { synsetId: input.synsetId } : {}),
      deltaMilli: boundedDelta,
      previousOffsetMilli: prev,
      newOffsetMilli: nextOffset,
      hardVerifier: input.hardVerifier,
      verifierRef: input.verifierRef,
      snapshotId: input.snapshotId,
      sleepStep: Math.trunc(input.sleepStep),
      mutatesCanon: input.mutatesCanon === true,
      mutatesWeightMilli: input.mutatesWeightMilli === true,
    };

    const check = validateWeightChangeEvent(candidate, this.promiseBook);
    if (!check.ok) {
      return { ok: false, reasons: check.reasons };
    }

    if (nextOffset === 0) {
      delete this.offsets[key];
    } else {
      this.offsets[key] = nextOffset;
    }
    this.weightChangeLog.push(candidate);
    return { ok: true, event: candidate, reasons: [] };
  }

  /**
   * Gentle forgetting: decays every unreinforced habit offset toward zero by `decayMilli`
   * without erasing canon or history.
   */
  public applyDecay(decayMilli = 1, exemptKeys?: ReadonlySet<string>): number {
    const step = Math.max(0, Math.trunc(decayMilli));
    if (step <= 0) return 0;
    let decayedCount = 0;
    for (const k of this.getKeys()) {
      if (exemptKeys && exemptKeys.has(k)) continue;
      const cur = this.offsets[k];
      if (cur === 0) continue;
      const mag = Math.max(0, Math.abs(cur) - step);
      const next = cur > 0 ? mag : -mag;
      if (next === 0) {
        delete this.offsets[k];
      } else {
        this.offsets[k] = next;
      }
      decayedCount += 1;
    }
    return decayedCount;
  }

  public exportSnapshot(): {
    readonly offsets: Record<string, number>;
    readonly weightChangeLog: readonly WeightChangeEvent[];
  } {
    return {
      offsets: this.toPlainRecord(),
      weightChangeLog: [...this.weightChangeLog],
    };
  }

  public importSnapshot(snapshot: {
    readonly offsets?: Record<string, number>;
    readonly weightChangeLog?: readonly WeightChangeEvent[];
  }): void {
    this.offsets = Object.create(null) as Record<string, number>;
    if (snapshot?.offsets && typeof snapshot.offsets === 'object') {
      for (const k of Object.keys(snapshot.offsets)) {
        if (!Object.prototype.hasOwnProperty.call(snapshot.offsets, k)) continue;
        if (isCardNuidKey(k)) continue;
        const val = Number(snapshot.offsets[k]);
        if (!Number.isFinite(val) || val === 0) continue;
        this.offsets[k] = clampInt(val, -this.promiseBook.maxHabitMagnitudeMilli, this.promiseBook.maxHabitMagnitudeMilli);
      }
    }
    this.weightChangeLog.length = 0;
    if (Array.isArray(snapshot?.weightChangeLog)) {
      for (const ev of snapshot.weightChangeLog) {
        if (ev && typeof ev === 'object') this.weightChangeLog.push(ev);
      }
    }
  }
}
