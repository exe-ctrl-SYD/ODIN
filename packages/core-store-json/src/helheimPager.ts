// @target: /packages/core-store-json/src/helheimPager.ts [new file] | @lang: typescript | @theory: Two-Tier External-Memory Paging
// @intent: Helheim — Build 7 ("The Colander"): pages low-salience cards and incident links out of hot 96 MB V8 CoreWorldState onto disk JSONL with byte-offset stubs, paging requested neighborhoods back into hot RAM on demand.

import fs from 'node:fs';
import path from 'node:path';
import {
  compareCodeUnit,
  foldEntityName,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreWorldState,
  type LoreEngineInstance,
} from '@workspace/core';

export const HELHEIM_CODENAME = 'Helheim';

const ROOT_ANCHOR_NUID = 'ODIN-RUNE-ROOT-FE-SYD';
const LEGACY_ROOT_ANCHOR_NUID = 'ODIN-SYS-ROOT-FE-SYD';

export interface HelheimColdStub {
  readonly nuid: string;
  readonly title: string;
  readonly titleFold: string;
  readonly sig: string;
  readonly tags: readonly string[];
  readonly neighborNuids: readonly string[];
  readonly byteOffset: number;
  readonly byteLength: number;
}

export interface HelheimColdRow {
  readonly card: CoreCardRecord;
  readonly links: readonly CoreLinkRecord[];
}

export interface HelheimStatus {
  readonly hotCardCount: number;
  readonly hotLinkCount: number;
  readonly coldCardCount: number;
  readonly coldBytesOnDisk: number;
  readonly pageFilePath: string;
}

/**
 * Two-tier hot/cold vault pager keeping low-salience neighborhoods on disk and loading
 * exact byte-offset JSONL records back into CoreWorldState only on demand.
 */
export class HelheimPager {
  public readonly pageFilePath: string;
  private readonly stubs = new Map<string, HelheimColdStub>();
  private readonly coldNuidByTitleKey = new Map<string, string>();
  private maxFallbackSeq = 0;
  private writeByteCursor = 0;

  public constructor(pageFilePath: string) {
    this.pageFilePath = path.resolve(pageFilePath);
    fs.mkdirSync(path.dirname(this.pageFilePath), { recursive: true });
    if (fs.existsSync(this.pageFilePath)) {
      this.writeByteCursor = fs.statSync(this.pageFilePath).size;
    }
  }

  private normalizeTitleKey(raw: string): string {
    const trimmed = String(raw ?? '').trim();
    let out = '';
    for (let i = 0; i < trimmed.length; i += 1) {
      const code = trimmed.charCodeAt(i);
      out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : trimmed[i];
    }
    return out;
  }

  private stubTitleKeys(stub: HelheimColdStub): string[] {
    const keys: string[] = [];
    const k1 = this.normalizeTitleKey(stub.title);
    if (k1) keys.push(k1);
    const k2 = this.normalizeTitleKey(stub.title.replace(/\\/g, '/').replace(/^\.\//, ''));
    if (k2 && k2 !== k1) keys.push(k2);
    if (stub.titleFold && stub.titleFold !== k1 && stub.titleFold !== k2) {
      keys.push(stub.titleFold);
    }
    return keys;
  }

  private recordColdStubIndex(stub: HelheimColdStub): void {
    const m = /-N(\d+)-/.exec(stub.nuid);
    if (m) {
      const parsed = Number.parseInt(m[1], 10);
      if (parsed > this.maxFallbackSeq) this.maxFallbackSeq = parsed;
    }
    for (const k of this.stubTitleKeys(stub)) {
      this.coldNuidByTitleKey.set(k, stub.nuid);
    }
  }

  private removeColdStubIndex(stub: HelheimColdStub): void {
    for (const k of this.stubTitleKeys(stub)) {
      if (this.coldNuidByTitleKey.get(k) === stub.nuid) {
        this.coldNuidByTitleKey.delete(k);
      }
    }
  }

  public evictToHelheim(
    engine: LoreEngineInstance,
    options: {
      readonly worldId?: string;
      readonly maxHotCards: number;
      readonly protectedNuids?: ReadonlySet<string>;
      readonly pinnedBeaconNuids?: ReadonlySet<string>;
      readonly salienceByNuid?: Readonly<Record<string, number>>;
      readonly rspHeatByNuid?: Readonly<Record<string, number>>;
    },
  ): { readonly evictedCount: number; readonly hotCardCount: number; readonly coldCardCount: number } {
    const world = engine.store.getWorld(options.worldId ?? 'default');
    const maxHot = Math.max(1, Math.trunc(options.maxHotCards));
    const activeCards: CoreCardRecord[] = [];
    for (const c of world.cards.values()) {
      if (!c.deleted) activeCards.push(c);
    }
    if (activeCards.length <= maxHot) {
      return {
        evictedCount: 0,
        hotCardCount: activeCards.length,
        coldCardCount: this.stubs.size,
      };
    }

    const degree = new Map<string, number>();
    const linksByNuid = new Map<string, CoreLinkRecord[]>();
    for (const l of world.links) {
      degree.set(l.sourceNuid, (degree.get(l.sourceNuid) ?? 0) + 1);
      degree.set(l.targetNuid, (degree.get(l.targetNuid) ?? 0) + 1);
      const sList = linksByNuid.get(l.sourceNuid) ?? [];
      sList.push(l);
      linksByNuid.set(l.sourceNuid, sList);
      const tList = linksByNuid.get(l.targetNuid) ?? [];
      tList.push(l);
      linksByNuid.set(l.targetNuid, tList);
    }

    const protectedSet = options.protectedNuids;
    const pinnedBeacons = options.pinnedBeaconNuids;
    const sal = options.salienceByNuid;
    const rspHeat = options.rspHeatByNuid;
    const candidates = activeCards.filter((c) => {
      if (c.nuid === ROOT_ANCHOR_NUID || c.nuid === LEGACY_ROOT_ANCHOR_NUID) return false;
      if (protectedSet && protectedSet.has(c.nuid)) return false;
      if (pinnedBeacons && pinnedBeacons.has(c.nuid)) return false;
      return true;
    });

    // Evict lowest-salience / lowest-RSP-heat / lowest-degree cards first
    candidates.sort((a, b) => {
      const ha = rspHeat && Object.prototype.hasOwnProperty.call(rspHeat, a.nuid) ? rspHeat[a.nuid] : 0;
      const hb = rspHeat && Object.prototype.hasOwnProperty.call(rspHeat, b.nuid) ? rspHeat[b.nuid] : 0;
      const sa = (sal && Object.prototype.hasOwnProperty.call(sal, a.nuid) ? sal[a.nuid] : 0) + ha + (degree.get(a.nuid) ?? 0) * 10;
      const sb = (sal && Object.prototype.hasOwnProperty.call(sal, b.nuid) ? sal[b.nuid] : 0) + hb + (degree.get(b.nuid) ?? 0) * 10;
      if (sa !== sb) return sa - sb;
      return compareCodeUnit(a.nuid, b.nuid);
    });

    const needEvict = activeCards.length - maxHot;
    const evictSet = new Set<string>();
    const toWrite: HelheimColdRow[] = [];

    for (let i = 0; i < candidates.length && evictSet.size < needEvict; i += 1) {
      const c = candidates[i];
      evictSet.add(c.nuid);
      const inc = linksByNuid.get(c.nuid) ?? [];
      toWrite.push({ card: c, links: inc });
    }

    if (toWrite.length === 0) {
      return {
        evictedCount: 0,
        hotCardCount: activeCards.length,
        coldCardCount: this.stubs.size,
      };
    }

    const chunks: Buffer[] = [];
    for (const row of toWrite) {
      const lineBuf = Buffer.from(`${JSON.stringify(row)}\n`, 'utf8');
      const offset = this.writeByteCursor;
      this.writeByteCursor += lineBuf.byteLength;
      chunks.push(lineBuf);

      const neighbors = new Set<string>();
      for (const l of row.links) {
        if (l.sourceNuid !== row.card.nuid) neighbors.add(l.sourceNuid);
        if (l.targetNuid !== row.card.nuid) neighbors.add(l.targetNuid);
      }
      const prevStub = this.stubs.get(row.card.nuid);
      if (prevStub) this.removeColdStubIndex(prevStub);
      const nextStub: HelheimColdStub = {
        nuid: row.card.nuid,
        title: row.card.title,
        titleFold: foldEntityName(row.card.title),
        sig: row.card.sig,
        tags: [...(row.card.tags ?? [])],
        neighborNuids: Array.from(neighbors).sort(compareCodeUnit),
        byteOffset: offset,
        byteLength: lineBuf.byteLength,
      };
      this.stubs.set(row.card.nuid, nextStub);
      this.recordColdStubIndex(nextStub);
    }

    fs.appendFileSync(this.pageFilePath, Buffer.concat(chunks));

    // Drop evicted cards & dangling incident links from hot RAM (losslessly archived above)
    for (const nuid of evictSet) {
      world.cards.delete(nuid);
    }
    world.links = world.links.filter(
      (l) => !evictSet.has(l.sourceNuid) && !evictSet.has(l.targetNuid),
    );

    return {
      evictedCount: evictSet.size,
      hotCardCount: world.cards.size,
      coldCardCount: this.stubs.size,
    };
  }

  public pruneStubsForHotCards(hotCards: ReadonlyMap<string, unknown>): number {
    let removed = 0;
    for (const [nuid, stub] of this.stubs.entries()) {
      if (hotCards.has(nuid)) {
        this.removeColdStubIndex(stub);
        this.stubs.delete(nuid);
        removed += 1;
      }
    }
    return removed;
  }

  public pageInFromHelheim(
    engine: LoreEngineInstance,
    queryOrNuids: string | readonly string[],
    options: { readonly worldId?: string; readonly maxRestore?: number; readonly includeOneHopNeighbors?: boolean } = {},
  ): { readonly restoredNuids: readonly string[]; readonly restoredLinkCount: number } {
    if (this.stubs.size === 0 || !fs.existsSync(this.pageFilePath)) {
      return { restoredNuids: [], restoredLinkCount: 0 };
    }
    const world = engine.store.getWorld(options.worldId ?? 'default');
    const maxRestore = Math.max(1, Math.min(128, Math.trunc(options.maxRestore ?? 16)));
    const targets = new Set<string>();

    if (Array.isArray(queryOrNuids)) {
      for (const id of queryOrNuids) {
        if (this.stubs.has(id)) targets.add(id);
      }
    } else {
      const qRaw = String(queryOrNuids ?? '').trim();
      if (this.stubs.has(qRaw)) {
        targets.add(qRaw);
      } else {
        const qFold = foldEntityName(qRaw);
        const qLow = qRaw.toLowerCase();
        const matches: HelheimColdStub[] = [];
        for (const stub of this.stubs.values()) {
          if (
            stub.nuid.toLowerCase() === qLow ||
            (qFold && (stub.titleFold === qFold || stub.titleFold.includes(qFold))) ||
            stub.title.toLowerCase().includes(qLow)
          ) {
            matches.push(stub);
          }
        }
        matches.sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
        for (const m of matches.slice(0, maxRestore)) {
          targets.add(m.nuid);
        }
      }
    }

    if (options.includeOneHopNeighbors) {
      const base = Array.from(targets);
      for (const nuid of base) {
        const st = this.stubs.get(nuid);
        if (!st) continue;
        for (const nb of st.neighborNuids) {
          if (targets.size >= maxRestore) break;
          if (this.stubs.has(nb)) targets.add(nb);
        }
      }
    }

    if (targets.size === 0) {
      return { restoredNuids: [], restoredLinkCount: 0 };
    }

    const orderedNuids = Array.from(targets).sort(compareCodeUnit).slice(0, maxRestore);
    const fd = fs.openSync(this.pageFilePath, 'r');
    const existingLinkIds = new Set(world.links.map((l) => l.id));
    const restoredNuids: string[] = [];
    let restoredLinkCount = 0;

    try {
      for (const nuid of orderedNuids) {
        const stub = this.stubs.get(nuid);
        if (!stub) continue;
        const buf = Buffer.allocUnsafe(stub.byteLength);
        fs.readSync(fd, buf, 0, stub.byteLength, stub.byteOffset);
        const parsed = JSON.parse(buf.toString('utf8').trim()) as HelheimColdRow;
        if (parsed.card && !world.cards.has(parsed.card.nuid)) {
          world.cards.set(parsed.card.nuid, parsed.card);
          restoredNuids.push(parsed.card.nuid);
        }
        for (const lnk of parsed.links ?? []) {
          if (existingLinkIds.has(lnk.id)) continue;
          // Restore link when both endpoints are known (hot or still in cold stubs)
          const srcKnown = world.cards.has(lnk.sourceNuid) || this.stubs.has(lnk.sourceNuid);
          const dstKnown = world.cards.has(lnk.targetNuid) || this.stubs.has(lnk.targetNuid);
          if (srcKnown && dstKnown) {
            world.links.push(lnk);
            existingLinkIds.add(lnk.id);
            restoredLinkCount += 1;
          }
        }
        this.removeColdStubIndex(stub);
        this.stubs.delete(nuid);
      }
    } finally {
      fs.closeSync(fd);
    }

    return { restoredNuids, restoredLinkCount };
  }

  public getColdCardCount(): number {
    return this.stubs.size;
  }

  public hasColdStub(nuid: string): boolean {
    return this.stubs.has(nuid);
  }

  public getColdStubNuids(): IterableIterator<string> {
    return this.stubs.keys();
  }

  public getMaxFallbackNuidSeq(): number {
    return this.maxFallbackSeq;
  }

  public findColdNuidByTitle(ref: string): string | undefined {
    const k1 = this.normalizeTitleKey(ref);
    if (k1) {
      const hit1 = this.coldNuidByTitleKey.get(k1);
      if (hit1) return hit1;
    }
    const k2 = this.normalizeTitleKey(String(ref ?? '').replace(/\\/g, '/').replace(/^\.\//, ''));
    if (k2 && k2 !== k1) {
      const hit2 = this.coldNuidByTitleKey.get(k2);
      if (hit2) return hit2;
    }
    const k3 = foldEntityName(ref);
    if (k3 && k3 !== k1 && k3 !== k2) {
      const hit3 = this.coldNuidByTitleKey.get(k3);
      if (hit3) return hit3;
    }
    return undefined;
  }

  /**
   * Re-indexes byte-offset stubs from an existing cold JSONL file using bounded 64 KB
   * Buffer chunks (safe for 96 MB heap and multi-byte UTF-8 / CRLF). Latest row wins.
   */
  public hydrateStubsFromDisk(hotNuids?: ReadonlySet<string>): number {
    this.stubs.clear();
    this.coldNuidByTitleKey.clear();
    this.maxFallbackSeq = 0;
    if (!fs.existsSync(this.pageFilePath)) {
      this.writeByteCursor = 0;
      return 0;
    }
    const stat = fs.statSync(this.pageFilePath);
    const totalSize = stat.size;
    this.writeByteCursor = totalSize;
    if (totalSize === 0) return 0;

    const fd = fs.openSync(this.pageFilePath, 'r');
    const CHUNK = 64 * 1024;
    const readBuf = Buffer.allocUnsafe(CHUNK);
    let filePos = 0;
    let carry: Buffer = Buffer.alloc(0);
    let carryStartOffset = 0;

    const processLine = (lineBuf: Buffer, byteOffset: number, byteLength: number): void => {
      if (byteLength <= 0) return;
      const trimmed = lineBuf.toString('utf8').trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed) as HelheimColdRow;
        const card = parsed?.card;
        if (!card?.nuid) return;
        if (hotNuids && hotNuids.has(card.nuid)) return;
        const neighbors = new Set<string>();
        for (const lnk of parsed.links ?? []) {
          if (lnk.sourceNuid === card.nuid && lnk.targetNuid !== card.nuid) neighbors.add(lnk.targetNuid);
          if (lnk.targetNuid === card.nuid && lnk.sourceNuid !== card.nuid) neighbors.add(lnk.sourceNuid);
        }
        const prevStub = this.stubs.get(card.nuid);
        if (prevStub) this.removeColdStubIndex(prevStub);
        const nextStub: HelheimColdStub = {
          nuid: card.nuid,
          title: card.title,
          titleFold: foldEntityName(card.title),
          sig: String(card.sig || card.type || 'CPT').toUpperCase(),
          tags: Array.isArray(card.tags) ? [...card.tags] : [],
          neighborNuids: Array.from(neighbors).sort(compareCodeUnit),
          byteOffset,
          byteLength,
        };
        this.stubs.set(card.nuid, nextStub);
        this.recordColdStubIndex(nextStub);
      } catch {
        // skip corrupt trailing/partial JSONL row
      }
    };

    try {
      while (filePos < totalSize) {
        const toRead = Math.min(CHUNK, totalSize - filePos);
        const bytesRead = fs.readSync(fd, readBuf, 0, toRead, filePos);
        if (bytesRead <= 0) break;
        const slice = readBuf.subarray(0, bytesRead);
        const combined = carry.length > 0 ? Buffer.concat([carry, slice]) : slice;
        let lineStart = 0;
        let nlIdx = combined.indexOf(0x0a, lineStart);
        while (nlIdx !== -1) {
          const lineLen = nlIdx - lineStart + 1;
          processLine(combined.subarray(lineStart, nlIdx), carryStartOffset + lineStart, lineLen);
          lineStart = nlIdx + 1;
          nlIdx = combined.indexOf(0x0a, lineStart);
        }
        if (lineStart < combined.length) {
          carry = Buffer.from(combined.subarray(lineStart));
          carryStartOffset += lineStart;
        } else {
          carry = Buffer.alloc(0);
          carryStartOffset += combined.length;
        }
        filePos += bytesRead;
      }
      if (carry.length > 0) {
        processLine(carry, carryStartOffset, carry.length);
      }
    } finally {
      fs.closeSync(fd);
    }
    return this.stubs.size;
  }

  public hasColdStubs(): boolean {
    return this.stubs.size > 0 && fs.existsSync(this.pageFilePath);
  }

  /**
   * Streams cold rows one at a time directly from disk without accumulating all evicted
   * cards/links in RAM.
   */
  public forEachColdRow(visitor: (row: HelheimColdRow) => void): void {
    if (!this.hasColdStubs()) return;
    const fd = fs.openSync(this.pageFilePath, 'r');
    try {
      for (const stub of this.stubs.values()) {
        try {
          const buf = Buffer.allocUnsafe(stub.byteLength);
          fs.readSync(fd, buf, 0, stub.byteLength, stub.byteOffset);
          const parsed = JSON.parse(buf.toString('utf8').trim()) as HelheimColdRow;
          if (parsed && typeof parsed === 'object') {
            visitor(parsed);
          }
        } catch {
          // skip unreadable cold row
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  /**
   * Builds a shallow merged snapshot containing both hot RAM cards/links and cold disk stubs
   * so `saveWorldVaultToDisk` never loses evicted cards without mutating hot `world.cards`.
   */
  public buildLosslessWorldForSave(world: CoreWorldState): CoreWorldState {
    if (this.stubs.size === 0 || !fs.existsSync(this.pageFilePath)) {
      return world;
    }
    const mergedCards = new Map<string, CoreCardRecord>(world.cards);
    const mergedLinks: CoreLinkRecord[] = [...world.links];
    const seenLinkIds = new Set<string>();
    for (const l of world.links) {
      seenLinkIds.add(l.id);
    }
    const fd = fs.openSync(this.pageFilePath, 'r');
    try {
      for (const stub of this.stubs.values()) {
        try {
          const buf = Buffer.allocUnsafe(stub.byteLength);
          fs.readSync(fd, buf, 0, stub.byteLength, stub.byteOffset);
          const parsed = JSON.parse(buf.toString('utf8').trim()) as HelheimColdRow;
          if (parsed?.card?.nuid && !mergedCards.has(parsed.card.nuid)) {
            mergedCards.set(parsed.card.nuid, parsed.card);
          }
          for (const lnk of parsed?.links ?? []) {
            if (!lnk?.id || seenLinkIds.has(lnk.id)) continue;
            seenLinkIds.add(lnk.id);
            mergedLinks.push(lnk);
          }
        } catch {
          // skip unreadable cold row
        }
      }
    } finally {
      fs.closeSync(fd);
    }
    return {
      ...world,
      cards: mergedCards,
      links: mergedLinks,
    };
  }

  public getStatus(engine: LoreEngineInstance, worldId = 'default'): HelheimStatus {
    const world = engine.store.getWorld(worldId);
    const coldBytesOnDisk = fs.existsSync(this.pageFilePath) ? fs.statSync(this.pageFilePath).size : 0;
    return {
      hotCardCount: world.cards.size,
      hotLinkCount: world.links.length,
      coldCardCount: this.stubs.size,
      coldBytesOnDisk,
      pageFilePath: this.pageFilePath,
    };
  }
}
