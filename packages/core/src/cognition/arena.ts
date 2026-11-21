// @target: /packages/core/src/cognition/arena.ts [new file] | @lang: typescript | @theory: Data-Oriented Design & Computability Theory
// @intent: Provide Odin's zero-GC integer symbol table, SoA FactArena with O(1) rollback trail, and world/journal synchronization bridges.

import { FIXED_SCALE, INT32_MAX, INT32_MIN, TBD_SENTINEL, isTbdSentinel, saturateInt32 } from '../kernel/fixedMath';
import type { ChangeLogEntry, CoreCardRecord, CoreWorldState } from '../persistence/store';
import type { FactEffect, FactValue } from '../sim/contracts';

export const FactKind = {
  UNSET: 0,
  TBD: 1,
  BOOL: 2,
  MILLI: 3,
  SYMBOL: 4,
} as const;

export type FactKindValue = (typeof FactKind)[keyof typeof FactKind];

export const FactAuthority = {
  AUTHORED: 0,
  INHERITED: 1,
  DERIVED: 2,
  RUNTIME: 3,
  PERCEIVED: 4,
  BELIEVED: 5,
  PROPOSED: 6,
  UNRESOLVED: 7,
  PRESENTATION: 8,
  HISTORICAL: 9,
} as const;

export type FactAuthorityValue = (typeof FactAuthority)[keyof typeof FactAuthority];

export const FACT_AUTHORITY_NAMES = [
  'authored',
  'inherited',
  'derived',
  'runtime',
  'perceived',
  'believed',
  'proposed',
  'unresolved',
  'presentation',
  'historical',
] as const;

export const FactVisibilityCode = {
  PUBLIC: 0,
  KNOWN_TO_RELATED: 1,
  HIDDEN: 2,
  AUTHOR_ONLY: 3,
  SHADOW: 4,
} as const;

export type FactVisibilityValue = (typeof FactVisibilityCode)[keyof typeof FactVisibilityCode];

export interface FactWriteMeta {
  authority?: FactAuthorityValue;
  visibility?: FactVisibilityValue;
}

export interface ArenaCheckpoint {
  readonly trailPos: number;
  readonly revision: number;
  readonly dirtyLen: number;
  readonly epoch: number;
}

export interface ArenaFactView {
  readonly kind: FactKindValue;
  readonly value: number;
  readonly rev: number;
  readonly authority?: FactAuthorityValue;
  readonly visibility?: FactVisibilityValue;
}

export interface ArenaTelemetry {
  capacity: number;
  activeCount: number;
  occupiedCount: number;
  revision: number;
  trailLen: number;
  trailHighWaterMark: number;
  epoch: number;
  entityCount: number;
  keyCount: number;
  symbolCount: number;
}

const MAX_ARENA_CAPACITY = 262_144;
const MAX_MILLI_SAFE_INPUT = 2_147_483;

function hashPair(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ b, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function nextPowerOfTwo(n: number): number {
  let cap = 64;
  while (cap < n && cap < MAX_ARENA_CAPACITY) {
    cap <<= 1;
  }
  return cap;
}

export function isTbdMarker(value: unknown): boolean {
  if (typeof value === 'number') return isTbdSentinel(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '[TBD]' || trimmed.startsWith('[TBD:') || trimmed.toUpperCase() === 'TBD';
  }
  if (value && typeof value === 'object') {
    return (value as { kind?: unknown }).kind === 'tbd';
  }
  return false;
}

/**
 * Bidirectional integer interning table for entity NUIDs, fact keys, and symbol values.
 */
export class CognitiveSymbolTable {
  private readonly entityToId = new Map<string, number>();
  private readonly idToEntity: string[] = [];
  private readonly keyToId = new Map<string, number>();
  private readonly idToKey: string[] = [];
  private readonly symbolToId = new Map<string, number>();
  private readonly idToSymbol: string[] = [];

  public internEntity(nuid: string): number {
    const existing = this.entityToId.get(nuid);
    if (existing !== undefined) return existing;
    const id = this.idToEntity.length;
    this.entityToId.set(nuid, id);
    this.idToEntity.push(nuid);
    return id;
  }

  public getEntityId(nuid: string): number {
    return this.entityToId.get(nuid) ?? -1;
  }

  public hasEntity(nuid: string): boolean {
    return this.entityToId.has(nuid);
  }

  public getEntityName(id: number): string | undefined {
    return id >= 0 && id < this.idToEntity.length ? this.idToEntity[id] : undefined;
  }

  public get entityCount(): number {
    return this.idToEntity.length;
  }

  public internKey(key: string): number {
    const existing = this.keyToId.get(key);
    if (existing !== undefined) return existing;
    const id = this.idToKey.length;
    this.keyToId.set(key, id);
    this.idToKey.push(key);
    return id;
  }

  public getKeyId(key: string): number {
    return this.keyToId.get(key) ?? -1;
  }

  public getKeyName(id: number): string | undefined {
    return id >= 0 && id < this.idToKey.length ? this.idToKey[id] : undefined;
  }

  public get keyCount(): number {
    return this.idToKey.length;
  }

  public internSymbol(str: string): number {
    const existing = this.symbolToId.get(str);
    if (existing !== undefined) return existing;
    const id = this.idToSymbol.length;
    this.symbolToId.set(str, id);
    this.idToSymbol.push(str);
    return id;
  }

  public getSymbolId(str: string): number {
    return this.symbolToId.get(str) ?? -1;
  }

  public getSymbolName(id: number): string | undefined {
    return id >= 0 && id < this.idToSymbol.length ? this.idToSymbol[id] : undefined;
  }

  public get symbolCount(): number {
    return this.idToSymbol.length;
  }
}

/**
 * Structure-of-Arrays (SoA) sparse working memory over `(entityId, keyId)` pairs
 * with an O(1) pre-allocated undo trail for speculative HTN/CSP/MCTS search.
 */
export class FactArena {
  public readonly symbols: CognitiveSymbolTable;

  private capacity: number;
  private mask: number;
  private slotEntity: Int32Array;
  private slotKey: Int32Array;
  private slotKind: Uint8Array;
  private slotAuthority: Uint8Array;
  private slotVisibility: Uint8Array;
  private slotVal: Int32Array;
  private slotRev: Uint32Array;
  private slotNextInEntity: Int32Array;
  private entityHeadSlot: Int32Array;

  private occupiedCount = 0;
  private activeCount = 0;
  private revision = 0;
  private epoch = 0;

  private trailCapacity: number;
  private trailSlot: Int32Array;
  private trailTargetEntity: Int32Array;
  private trailPrevEntity: Int32Array;
  private trailPrevKey: Int32Array;
  private trailPrevKind: Uint8Array;
  private trailPrevAuthority: Uint8Array;
  private trailPrevVisibility: Uint8Array;
  private trailPrevVal: Int32Array;
  private trailPrevRev: Uint32Array;
  private trailLen = 0;
  private trailHighWaterMark = 0;

  private dirtyTracking = true;
  private dirtyBuffer: Int32Array;
  private dirtyLen = 0;

  public constructor(options: {
    symbols?: CognitiveSymbolTable;
    initialCapacity?: number;
    initialTrailCapacity?: number;
  } = {}) {
    this.symbols = options.symbols ?? new CognitiveSymbolTable();
    this.capacity = nextPowerOfTwo(options.initialCapacity ?? 4096);
    this.mask = this.capacity - 1;

    this.slotEntity = new Int32Array(this.capacity).fill(-1);
    this.slotKey = new Int32Array(this.capacity).fill(-1);
    this.slotKind = new Uint8Array(this.capacity);
    this.slotAuthority = new Uint8Array(this.capacity);
    this.slotVisibility = new Uint8Array(this.capacity);
    this.slotVal = new Int32Array(this.capacity);
    this.slotRev = new Uint32Array(this.capacity);
    this.slotNextInEntity = new Int32Array(this.capacity).fill(-1);
    this.entityHeadSlot = new Int32Array(256).fill(-1);

    this.trailCapacity = Math.max(256, options.initialTrailCapacity ?? 2048);
    this.trailSlot = new Int32Array(this.trailCapacity);
    this.trailTargetEntity = new Int32Array(this.trailCapacity);
    this.trailPrevEntity = new Int32Array(this.trailCapacity);
    this.trailPrevKey = new Int32Array(this.trailCapacity);
    this.trailPrevKind = new Uint8Array(this.trailCapacity);
    this.trailPrevAuthority = new Uint8Array(this.trailCapacity);
    this.trailPrevVisibility = new Uint8Array(this.trailCapacity);
    this.trailPrevVal = new Int32Array(this.trailCapacity);
    this.trailPrevRev = new Uint32Array(this.trailCapacity);

    this.dirtyBuffer = new Int32Array(1024);
  }

  public setDirtyTracking(enabled: boolean): void {
    this.dirtyTracking = enabled;
  }

  public checkpoint(): ArenaCheckpoint {
    return {
      trailPos: this.trailLen,
      revision: this.revision,
      dirtyLen: this.dirtyLen,
      epoch: this.epoch,
    };
  }

  public rollback(mark: ArenaCheckpoint): void {
    if (this.epoch === mark.epoch) {
      while (this.trailLen > mark.trailPos) {
        this.trailLen -= 1;
        const t = this.trailLen;
        const slot = this.trailSlot[t];
        const prevEntity = this.trailPrevEntity[t];
        const prevKey = this.trailPrevKey[t];
        const prevKind = this.trailPrevKind[t] as FactKindValue;
        const prevAuth = this.trailPrevAuthority[t];
        const prevVis = this.trailPrevVisibility[t];
        const prevVal = this.trailPrevVal[t];
        const prevRev = this.trailPrevRev[t];
        const currKind = this.slotKind[slot];

        if (prevEntity === -1) {
          const eid = this.slotEntity[slot];
          if (eid >= 0 && eid < this.entityHeadSlot.length && this.entityHeadSlot[eid] === slot) {
            this.entityHeadSlot[eid] = this.slotNextInEntity[slot];
          }
          this.slotNextInEntity[slot] = -1;
          this.slotEntity[slot] = -1;
          this.slotKey[slot] = -1;
          this.slotKind[slot] = FactKind.UNSET;
          this.slotAuthority[slot] = FactAuthority.AUTHORED;
          this.slotVisibility[slot] = FactVisibilityCode.PUBLIC;
          this.slotVal[slot] = 0;
          this.slotRev[slot] = 0;
          this.occupiedCount -= 1;
          if (currKind !== FactKind.UNSET) {
            this.activeCount -= 1;
          }
        } else {
          this.slotEntity[slot] = prevEntity;
          this.slotKey[slot] = prevKey;
          this.slotKind[slot] = prevKind;
          this.slotAuthority[slot] = prevAuth;
          this.slotVisibility[slot] = prevVis;
          this.slotVal[slot] = prevVal;
          this.slotRev[slot] = prevRev;
          if (currKind === FactKind.UNSET && prevKind !== FactKind.UNSET) {
            this.activeCount += 1;
          } else if (currKind !== FactKind.UNSET && prevKind === FactKind.UNSET) {
            this.activeCount -= 1;
          }
        }
      }
    } else {
      // Rare epoch mismatch when capacity doubled mid-checkpoint
      while (this.trailLen > mark.trailPos) {
        this.trailLen -= 1;
        const t = this.trailLen;
        const targetEntity = this.trailTargetEntity[t];
        const prevEntity = this.trailPrevEntity[t];
        const prevKey = this.trailPrevKey[t];
        const prevKind = this.trailPrevKind[t] as FactKindValue;
        const prevAuth = this.trailPrevAuthority[t];
        const prevVis = this.trailPrevVisibility[t];
        const prevVal = this.trailPrevVal[t];
        const prevRev = this.trailPrevRev[t];
        const slot = this.findSlot(targetEntity, prevKey);
        if (slot >= 0) {
          const currKind = this.slotKind[slot];
          const restoreKind = prevEntity === -1 ? FactKind.UNSET : prevKind;
          this.slotKind[slot] = restoreKind;
          this.slotAuthority[slot] = prevEntity === -1 ? FactAuthority.AUTHORED : prevAuth;
          this.slotVisibility[slot] = prevEntity === -1 ? FactVisibilityCode.PUBLIC : prevVis;
          this.slotVal[slot] = prevEntity === -1 ? 0 : prevVal;
          this.slotRev[slot] = prevEntity === -1 ? 0 : prevRev;
          if (currKind === FactKind.UNSET && restoreKind !== FactKind.UNSET) {
            this.activeCount += 1;
          } else if (currKind !== FactKind.UNSET && restoreKind === FactKind.UNSET) {
            this.activeCount -= 1;
          }
        }
      }
    }

    this.revision = mark.revision;
    if (mark.dirtyLen <= this.dirtyLen) {
      this.dirtyLen = mark.dirtyLen;
    }
  }

  public clearTrail(): void {
    this.trailLen = 0;
  }

  private ensureEntityHeadCapacity(entityId: number): void {
    if (entityId < this.entityHeadSlot.length) return;
    let nextLen = this.entityHeadSlot.length;
    while (nextLen <= entityId) nextLen <<= 1;
    const grown = new Int32Array(nextLen).fill(-1);
    grown.set(this.entityHeadSlot);
    this.entityHeadSlot = grown;
  }

  private pushTrail(
    slot: number,
    targetEntity: number,
    prevEntity: number,
    prevKey: number,
    prevKind: number,
    prevAuth: number,
    prevVis: number,
    prevVal: number,
    prevRev: number,
  ): void {
    if (this.trailLen >= this.trailCapacity) {
      const nextCap = this.trailCapacity * 2;
      const growI32 = (src: Int32Array) => {
        const dst = new Int32Array(nextCap);
        dst.set(src);
        return dst;
      };
      const growU32 = (src: Uint32Array) => {
        const dst = new Uint32Array(nextCap);
        dst.set(src);
        return dst;
      };
      const growU8 = (src: Uint8Array) => {
        const dst = new Uint8Array(nextCap);
        dst.set(src);
        return dst;
      };
      this.trailSlot = growI32(this.trailSlot);
      this.trailTargetEntity = growI32(this.trailTargetEntity);
      this.trailPrevEntity = growI32(this.trailPrevEntity);
      this.trailPrevKey = growI32(this.trailPrevKey);
      this.trailPrevKind = growU8(this.trailPrevKind);
      this.trailPrevAuthority = growU8(this.trailPrevAuthority);
      this.trailPrevVisibility = growU8(this.trailPrevVisibility);
      this.trailPrevVal = growI32(this.trailPrevVal);
      this.trailPrevRev = growU32(this.trailPrevRev);
      this.trailCapacity = nextCap;
    }
    const t = this.trailLen;
    this.trailSlot[t] = slot;
    this.trailTargetEntity[t] = targetEntity;
    this.trailPrevEntity[t] = prevEntity;
    this.trailPrevKey[t] = prevKey;
    this.trailPrevKind[t] = prevKind;
    this.trailPrevAuthority[t] = prevAuth;
    this.trailPrevVisibility[t] = prevVis;
    this.trailPrevVal[t] = prevVal;
    this.trailPrevRev[t] = prevRev;
    this.trailLen += 1;
    if (this.trailLen > this.trailHighWaterMark) {
      this.trailHighWaterMark = this.trailLen;
    }
  }

  private recordDirty(entityId: number, keyId: number): void {
    if (!this.dirtyTracking) return;
    if (this.dirtyLen + 2 > this.dirtyBuffer.length) {
      const grown = new Int32Array(this.dirtyBuffer.length * 2);
      grown.set(this.dirtyBuffer);
      this.dirtyBuffer = grown;
    }
    this.dirtyBuffer[this.dirtyLen] = entityId;
    this.dirtyBuffer[this.dirtyLen + 1] = keyId;
    this.dirtyLen += 2;
  }

  private findSlot(entityId: number, keyId: number): number {
    let idx = hashPair(entityId, keyId) & this.mask;
    while (true) {
      const e = this.slotEntity[idx];
      if (e === -1) return -1;
      if (e === entityId && this.slotKey[idx] === keyId) return idx;
      idx = (idx + 1) & this.mask;
    }
  }

  private rehash(): void {
    if (this.capacity >= MAX_ARENA_CAPACITY) return;
    const oldCap = this.capacity;
    const oldEntity = this.slotEntity;
    const oldKey = this.slotKey;
    const oldKind = this.slotKind;
    const oldAuthority = this.slotAuthority;
    const oldVisibility = this.slotVisibility;
    const oldVal = this.slotVal;
    const oldRev = this.slotRev;

    const newCap = Math.min(MAX_ARENA_CAPACITY, oldCap * 2);
    this.capacity = newCap;
    this.mask = newCap - 1;
    this.slotEntity = new Int32Array(newCap).fill(-1);
    this.slotKey = new Int32Array(newCap).fill(-1);
    this.slotKind = new Uint8Array(newCap);
    this.slotAuthority = new Uint8Array(newCap);
    this.slotVisibility = new Uint8Array(newCap);
    this.slotVal = new Int32Array(newCap);
    this.slotRev = new Uint32Array(newCap);
    this.slotNextInEntity = new Int32Array(newCap).fill(-1);
    this.entityHeadSlot.fill(-1);

    this.occupiedCount = 0;
    this.activeCount = 0;
    this.epoch += 1;

    for (let i = 0; i < oldCap; i += 1) {
      const kind = oldKind[i];
      const eid = oldEntity[i];
      if (eid < 0 || kind === FactKind.UNSET) continue;
      const kid = oldKey[i];
      let idx = hashPair(eid, kid) & this.mask;
      while (this.slotEntity[idx] !== -1) {
        idx = (idx + 1) & this.mask;
      }
      this.slotEntity[idx] = eid;
      this.slotKey[idx] = kid;
      this.slotKind[idx] = kind;
      this.slotAuthority[idx] = oldAuthority[i];
      this.slotVisibility[idx] = oldVisibility[i];
      this.slotVal[idx] = oldVal[i];
      this.slotRev[idx] = oldRev[i];
      this.ensureEntityHeadCapacity(eid);
      this.slotNextInEntity[idx] = this.entityHeadSlot[eid];
      this.entityHeadSlot[eid] = idx;
      this.occupiedCount += 1;
      this.activeCount += 1;
    }
  }

  public setFact(
    entityId: number,
    keyId: number,
    kind: FactKindValue,
    val: number,
    meta?: FactWriteMeta,
  ): number {
    if ((this.occupiedCount + 1) * 10 > this.capacity * 6) {
      this.rehash();
    }
    const cleanVal = kind === FactKind.TBD ? 0 : Math.trunc(val) | 0;
    const nextAuth: FactAuthorityValue =
      meta?.authority ?? (kind === FactKind.TBD ? FactAuthority.UNRESOLVED : FactAuthority.AUTHORED);
    const nextVis: FactVisibilityValue = meta?.visibility ?? FactVisibilityCode.PUBLIC;
    let idx = hashPair(entityId, keyId) & this.mask;
    while (true) {
      const e = this.slotEntity[idx];
      if (e === -1) {
        if (kind === FactKind.UNSET) return -1;
        this.pushTrail(idx, entityId, -1, keyId, FactKind.UNSET, FactAuthority.AUTHORED, FactVisibilityCode.PUBLIC, 0, 0);
        this.revision += 1;
        this.slotEntity[idx] = entityId;
        this.slotKey[idx] = keyId;
        this.slotKind[idx] = kind;
        this.slotAuthority[idx] = nextAuth;
        this.slotVisibility[idx] = nextVis;
        this.slotVal[idx] = cleanVal;
        this.slotRev[idx] = this.revision;
        this.ensureEntityHeadCapacity(entityId);
        this.slotNextInEntity[idx] = this.entityHeadSlot[entityId];
        this.entityHeadSlot[entityId] = idx;
        this.occupiedCount += 1;
        this.activeCount += 1;
        this.recordDirty(entityId, keyId);
        return idx;
      }
      if (e === entityId && this.slotKey[idx] === keyId) {
        const prevKind = this.slotKind[idx];
        const prevAuth = this.slotAuthority[idx];
        const prevVis = this.slotVisibility[idx];
        const prevVal = this.slotVal[idx];
        const prevRev = this.slotRev[idx];
        const resolvedAuth = meta?.authority !== undefined ? meta.authority : kind === FactKind.TBD ? FactAuthority.UNRESOLVED : prevAuth;
        const resolvedVis = meta?.visibility !== undefined ? meta.visibility : prevVis;
        if (prevKind === kind && prevVal === cleanVal && prevAuth === resolvedAuth && prevVis === resolvedVis) {
          return idx;
        }
        this.pushTrail(idx, entityId, e, keyId, prevKind, prevAuth, prevVis, prevVal, prevRev);
        this.revision += 1;
        this.slotKind[idx] = kind;
        this.slotAuthority[idx] = resolvedAuth;
        this.slotVisibility[idx] = resolvedVis;
        this.slotVal[idx] = cleanVal;
        this.slotRev[idx] = this.revision;
        if (prevKind === FactKind.UNSET && kind !== FactKind.UNSET) {
          this.activeCount += 1;
        } else if (prevKind !== FactKind.UNSET && kind === FactKind.UNSET) {
          this.activeCount -= 1;
        }
        this.recordDirty(entityId, keyId);
        return idx;
      }
      idx = (idx + 1) & this.mask;
    }
  }

  public setMilli(entityId: number, keyId: number, milli: number, meta?: FactWriteMeta): number {
    if (isTbdSentinel(milli)) {
      return this.setFact(entityId, keyId, FactKind.TBD, 0, meta);
    }
    const clamped = saturateInt32(milli).value;
    return this.setFact(entityId, keyId, FactKind.MILLI, clamped, meta);
  }

  public setBool(entityId: number, keyId: number, flag: boolean, meta?: FactWriteMeta): number {
    return this.setFact(entityId, keyId, FactKind.BOOL, flag ? 1 : 0, meta);
  }

  public setTbd(entityId: number, keyId: number, meta?: FactWriteMeta): number {
    return this.setFact(entityId, keyId, FactKind.TBD, 0, meta);
  }

  public setSymbol(entityId: number, keyId: number, symbol: string, meta?: FactWriteMeta): number {
    const symId = this.symbols.internSymbol(symbol);
    return this.setFact(entityId, keyId, FactKind.SYMBOL, symId, meta);
  }

  public setScalar(entityId: number, keyId: number, value: unknown, meta?: FactWriteMeta): number {
    if (isTbdMarker(value)) {
      return this.setTbd(entityId, keyId, meta);
    }
    if (value === undefined || value === null) {
      return this.setFact(entityId, keyId, FactKind.UNSET, 0, meta);
    }
    if (typeof value === 'boolean') {
      return this.setBool(entityId, keyId, value, meta);
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        return this.setTbd(entityId, keyId, meta);
      }
      if (Math.abs(value) <= MAX_MILLI_SAFE_INPUT) {
        return this.setMilli(entityId, keyId, Math.round(value * FIXED_SCALE), meta);
      }
      const clamped = value < 0 ? INT32_MIN + 1 : INT32_MAX;
      return this.setMilli(entityId, keyId, clamped, meta);
    }
    if (typeof value === 'string') {
      return this.setSymbol(entityId, keyId, value, meta);
    }
    return this.setSymbol(entityId, keyId, JSON.stringify(value), meta);
  }

  public getFact(entityId: number, keyId: number): ArenaFactView {
    const idx = this.findSlot(entityId, keyId);
    if (idx < 0) {
      return {
        kind: FactKind.UNSET,
        value: 0,
        rev: 0,
        authority: FactAuthority.AUTHORED,
        visibility: FactVisibilityCode.PUBLIC,
      };
    }
    return {
      kind: this.slotKind[idx] as FactKindValue,
      value: this.slotVal[idx],
      rev: this.slotRev[idx],
      authority: this.slotAuthority[idx] as FactAuthorityValue,
      visibility: this.slotVisibility[idx] as FactVisibilityValue,
    };
  }

  public getNumericMilli(entityId: number, keyId: number): number {
    const idx = this.findSlot(entityId, keyId);
    if (idx < 0) return TBD_SENTINEL;
    const kind = this.slotKind[idx];
    if (kind === FactKind.UNSET || kind === FactKind.TBD) return TBD_SENTINEL;
    if (kind === FactKind.BOOL) return this.slotVal[idx] !== 0 ? FIXED_SCALE : 0;
    if (kind === FactKind.MILLI) return this.slotVal[idx];
    return TBD_SENTINEL;
  }

  public getFactValue(entityId: number, keyId: number): FactValue | undefined {
    const idx = this.findSlot(entityId, keyId);
    if (idx < 0) return undefined;
    const kind = this.slotKind[idx];
    if (kind === FactKind.UNSET) return undefined;
    if (kind === FactKind.TBD) return '[TBD]';
    if (kind === FactKind.BOOL) return this.slotVal[idx] !== 0;
    if (kind === FactKind.MILLI) return this.slotVal[idx] / FIXED_SCALE;
    return this.symbols.getSymbolName(this.slotVal[idx]) ?? '';
  }

  public forEachEntityFact(
    entityId: number,
    visitor: (
      keyId: number,
      kind: FactKindValue,
      value: number,
      rev: number,
      authority: FactAuthorityValue,
      visibility: FactVisibilityValue,
    ) => void,
  ): void {
    if (entityId < 0 || entityId >= this.entityHeadSlot.length) return;
    let slot = this.entityHeadSlot[entityId];
    while (slot >= 0) {
      const kind = this.slotKind[slot] as FactKindValue;
      if (kind !== FactKind.UNSET) {
        visitor(
          this.slotKey[slot],
          kind,
          this.slotVal[slot],
          this.slotRev[slot],
          this.slotAuthority[slot] as FactAuthorityValue,
          this.slotVisibility[slot] as FactVisibilityValue,
        );
      }
      slot = this.slotNextInEntity[slot];
    }
  }

  public toFactStateForEntity(entityId: number): Record<string, FactValue> {
    const out: Record<string, FactValue> = Object.create(null);
    this.forEachEntityFact(entityId, (keyId, kind, val) => {
      const keyName = this.symbols.getKeyName(keyId);
      if (!keyName) return;
      if (kind === FactKind.TBD) out[keyName] = '[TBD]';
      else if (kind === FactKind.BOOL) out[keyName] = val !== 0;
      else if (kind === FactKind.MILLI) out[keyName] = val / FIXED_SCALE;
      else if (kind === FactKind.SYMBOL) out[keyName] = this.symbols.getSymbolName(val) ?? '';
    });
    return out;
  }

  public consumeDirtySlots(): Int32Array {
    if (this.dirtyLen === 0) return new Int32Array(0);
    const out = this.dirtyBuffer.slice(0, this.dirtyLen);
    this.dirtyLen = 0;
    return out;
  }

  public computeStateFingerprint(): number {
    const entries: number[] = [];
    for (let i = 0; i < this.capacity; i += 1) {
      const kind = this.slotKind[i];
      const eid = this.slotEntity[i];
      if (eid >= 0 && kind !== FactKind.UNSET) {
        entries.push(i);
      }
    }
    entries.sort((a, b) => {
      const ea = this.slotEntity[a];
      const eb = this.slotEntity[b];
      if (ea !== eb) return ea - eb;
      return this.slotKey[a] - this.slotKey[b];
    });
    let h = 2166136261;
    for (const i of entries) {
      h = Math.imul(h ^ this.slotEntity[i], 16777619);
      h = Math.imul(h ^ this.slotKey[i], 16777619);
      h = Math.imul(h ^ this.slotKind[i], 16777619);
      h = Math.imul(h ^ this.slotVal[i], 16777619);
    }
    return h >>> 0;
  }

  public getTelemetry(): ArenaTelemetry {
    return {
      capacity: this.capacity,
      activeCount: this.activeCount,
      occupiedCount: this.occupiedCount,
      revision: this.revision,
      trailLen: this.trailLen,
      trailHighWaterMark: this.trailHighWaterMark,
      epoch: this.epoch,
      entityCount: this.symbols.entityCount,
      keyCount: this.symbols.keyCount,
      symbolCount: this.symbols.symbolCount,
    };
  }
}

export function applyFactEffectsToArena(
  arena: FactArena,
  entityId: number,
  effects: readonly FactEffect[],
): void {
  for (const eff of effects) {
    const keyId = arena.symbols.internKey(eff.fact);
    if (eff.operation === 'remove') {
      arena.setFact(entityId, keyId, FactKind.UNSET, 0);
    } else if (eff.operation === 'increment') {
      const cur = arena.getFact(entityId, keyId);
      if (cur.kind === FactKind.TBD) continue;
      const baseMilli =
        cur.kind === FactKind.MILLI ? cur.value : cur.kind === FactKind.BOOL ? cur.value * FIXED_SCALE : 0;
      const deltaMilli = Math.round(eff.value * FIXED_SCALE);
      arena.setMilli(entityId, keyId, saturateInt32(baseMilli + deltaMilli).value);
    } else {
      arena.setScalar(entityId, keyId, eff.value);
    }
  }
}

function fieldMetaVisibilityCode(card: CoreCardRecord, key: string): FactVisibilityValue {
  const fm = card.fieldMeta?.[key];
  if (fm?.shadow) return FactVisibilityCode.SHADOW;
  const vis = fm?.visibility;
  if (vis === 'author-only') return FactVisibilityCode.AUTHOR_ONLY;
  if (vis === 'hidden') return FactVisibilityCode.HIDDEN;
  if (vis === 'known-to-related') return FactVisibilityCode.KNOWN_TO_RELATED;
  return FactVisibilityCode.PUBLIC;
}

export function loadCardIntoArena(card: CoreCardRecord, arena: FactArena): void {
  const eid = arena.symbols.internEntity(card.nuid);
  arena.setSymbol(eid, arena.symbols.internKey('__sig'), card.sig);
  arena.setSymbol(eid, arena.symbols.internKey('__title'), card.title);
  if (card.factionId) {
    arena.setSymbol(eid, arena.symbols.internKey('__faction'), card.factionId);
  }
  if (card.parentPlaceNuid) {
    arena.setSymbol(eid, arena.symbols.internKey('__place'), card.parentPlaceNuid);
  }
  for (const tag of card.tags ?? []) {
    const normTag = tag.replace(/^#/, '').trim().toLowerCase();
    if (normTag) {
      arena.setBool(eid, arena.symbols.internKey(`tag:${normTag}`), true);
    }
  }
  if (card.fields) {
    for (const key of Object.keys(card.fields)) {
      const kid = arena.symbols.internKey(key);
      const val = card.fields[key];
      arena.setScalar(eid, kid, val, {
        authority: isTbdMarker(val) ? FactAuthority.UNRESOLVED : FactAuthority.AUTHORED,
        visibility: fieldMetaVisibilityCode(card, key),
      });
    }
  }
  if (card.utilities) {
    for (const uKey of Object.keys(card.utilities)) {
      const uVal = card.utilities[uKey];
      if (typeof uVal === 'number' && Number.isFinite(uVal)) {
        arena.setMilli(eid, arena.symbols.internKey(`util:${uKey}`), Math.round(uVal * FIXED_SCALE), {
          authority: FactAuthority.DERIVED,
          visibility: FactVisibilityCode.PUBLIC,
        });
      }
    }
  }
}

export function loadWorldIntoArena(world: CoreWorldState, arena: FactArena): Int32Array {
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    loadCardIntoArena(card, arena);
  }
  for (const [nuid, trackers] of world.runtimeTrackers.entries()) {
    const eid = arena.symbols.internEntity(nuid);
    for (const label of Object.keys(trackers)) {
      const entry = trackers[label];
      if (entry && typeof entry.current === 'number') {
        arena.setMilli(eid, arena.symbols.internKey(`tracker:${label}`), Math.round(entry.current * FIXED_SCALE));
      }
    }
  }
  for (const [nuid, driveMap] of Object.entries(world.runtimeState?.drives ?? {})) {
    const eid = arena.symbols.internEntity(nuid);
    for (const dk of Object.keys(driveMap)) {
      const dv = driveMap[dk];
      if (typeof dv === 'number') {
        arena.setMilli(eid, arena.symbols.internKey(`drive:${dk}`), Math.round(dv * FIXED_SCALE));
      }
    }
  }
  return arena.consumeDirtySlots();
}

export function applyJournalChangesToArena(changes: readonly ChangeLogEntry[], arena: FactArena): Int32Array {
  for (const chg of changes) {
    if (chg.status === 'undone') continue;
    for (const cd of chg.cardDiffs) {
      if (cd.existedAfter && !cd.deletedAfter && cd.cardAfter) {
        loadCardIntoArena(cd.cardAfter, arena);
      } else if (cd.deletedAfter) {
        const eid = arena.symbols.internEntity(cd.nuid);
        arena.setBool(eid, arena.symbols.internKey('__deleted'), true);
      }
    }
    for (const fd of chg.fieldDiffs) {
      const eid = arena.symbols.internEntity(fd.nuid);
      const kid = arena.symbols.internKey(fd.field);
      if (fd.op === 'remove') {
        arena.setFact(eid, kid, FactKind.UNSET, 0);
      } else {
        arena.setScalar(eid, kid, fd.after);
      }
    }
  }
  return arena.consumeDirtySlots();
}
