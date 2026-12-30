// @target: /packages/core/src/cognition/callBridges.ts [new file] | @lang: typescript | @theory: Hierarchical LCA Edge Rollup, Conservation Laws & Configuration Null Model
// @intent: Pure CPU-first, integer-milli, compact SoA 5-level LCA call-bridge rollup engine (root/subsystem/folder/file/symbol) with conservation auditing, port-vs-leak tripwires, min-secrecy/multiplicative-influence permeability, null-model ranking, and Heimdall role projection.

import { FIXED_SCALE, compareCodeUnit } from '../kernel/fixedMath';
import type { ObserverRole } from '../knowledge/huginn/chokePoint';
import type { CoreNodeBoundary } from '../persistence/store';
import type { NodeBoundaryTable } from './cognitiveNode';

export const CALL_BRIDGE_LEVELS = 5;
export const SHARED_MEMBRANE_SUBSYSTEM_ID = 'include';
export const PORT_CROSSING_PERM_MILLI = 900;
export const LEAK_CROSSING_PERM_MILLI = 300;
export const INTERNAL_CROSSING_PERM_MILLI = FIXED_SCALE;
export const DEFAULT_CALL_BRIDGE_ROOT_ID = 'ODIN-BOX-CART_ROOT';

const EMPTY_GUARDS: readonly string[] = Object.freeze([]);
const BOX_FLAG_MEMBRANE = 1;
const BOX_FLAG_L4_PREFIXED = 2;
const PIPE_CODE = 124;
const LEAF_FLAG_STATIC = 1;
const LEAF_FLAG_EXPORTED = 2;
const LEAF_FLAG_OPS_TABLE = 4;

export type CallBridgeLevel = 0 | 1 | 2 | 3 | 4;
export type CallBridgeLcaLevel = 0 | 1 | 2 | 3;

export interface CallBridgeNodeInput {
  readonly nuid: string;
  readonly symbolName: string;
  readonly filePath: string;
  readonly folderPath?: string;
  readonly subsystemId: string;
  readonly rootId?: string;
  readonly isStatic?: boolean;
  readonly isExported?: boolean;
  readonly isOpsTable?: boolean;
  readonly boundary?: CoreNodeBoundary;
  readonly boundaryNodeId?: number;
}

export interface SubsystemPortManifest {
  readonly exportedKsyms?: readonly string[];
  readonly syscalls?: readonly string[];
  readonly uapiEndpoints?: readonly string[];
  readonly opsTables?: readonly string[];
  readonly sharedHeaders?: readonly string[];
  readonly isMembrane?: boolean;
}

export interface LeafCallEdgeInput {
  readonly sourceNuid: string;
  readonly targetNuid: string;
  readonly relationshipType?: 'calls' | 'tests' | string;
  readonly isSecret?: boolean;
  readonly opsDeclaredUnresolved?: boolean;
  readonly opsSlot?: string;
  readonly configGuards?: readonly string[];
}

export interface CallBridgeRecord {
  readonly lcaLevel: CallBridgeLcaLevel;
  readonly lcaBoxId: string;
  readonly sourceBoxId: string;
  readonly targetBoxId: string;
  readonly pairKey: string;
  readonly edgeCount: number;
  readonly distinctCallers: number;
  readonly distinctCallees: number;
  readonly portCrossingCount: number;
  readonly leakCount: number;
  readonly internalCrossingCount: number;
  readonly secretEdgeCount: number;
  readonly minSecrecyPermMilli: number;
  readonly influencePermMilli: number;
  readonly configGuards: readonly string[];
  readonly expectedMilli: number;
  readonly liftMilli: number;
  readonly rankScoreMilli: number;
  readonly isSecretOnly: boolean;
}

export interface CallBridgeLeakTripwire {
  readonly sourceNuid: string;
  readonly targetNuid: string;
  readonly sourceSymbol: string;
  readonly targetSymbol: string;
  readonly sourceSubsystem: string;
  readonly targetSubsystem: string;
  readonly lcaBoxId: string;
  readonly configGuards: readonly string[];
  readonly isSecret: boolean;
}

export interface CallBridgeOpsUnresolvedRecord {
  readonly sourceNuid: string;
  readonly sourceSymbol: string;
  readonly sourceFile: string;
  readonly sourceSubsystem: string;
  readonly opsSlot: string;
  readonly configGuards: readonly string[];
  readonly isSecret: boolean;
}

export interface CallBridgeLevelStats {
  readonly level: CallBridgeLevel;
  readonly internalEdges: number;
  readonly crossingEdges: number;
  readonly lcaBridgeEdges: number;
  readonly totalEdges: number;
}

export interface CallBridgeBoxRollup {
  readonly boxId: string;
  readonly level: CallBridgeLevel;
  readonly parentBoxId: string | null;
  readonly isMembrane: boolean;
  readonly internalEdges: number;
  readonly lcaBridgeEdges: number;
  readonly outEdges: number;
  readonly inEdges: number;
}

export interface CallBridgeRollupResult {
  readonly rootId: string;
  readonly totalAccountedEdges: number;
  readonly staticCrossFileIgnored: number;
  readonly unresolvedEndpointsIgnored: number;
  readonly ambiguousExternalCalls?: number;
  readonly levelStats: readonly CallBridgeLevelStats[];
  readonly boxRollups: readonly CallBridgeBoxRollup[];
  readonly bridges: readonly CallBridgeRecord[];
  readonly leakTripwires: readonly CallBridgeLeakTripwire[];
  readonly declaredUnresolvedOpsCalls: readonly CallBridgeOpsUnresolvedRecord[];
  readonly conservationOk: boolean;
  /** Internal pre-computed non-secret projection for O(B) Heimdall role masking without leaking sealed counts. */
  readonly visibleProjection?: CallBridgeRollupResult;
}

export interface CallBridgeRollupOptions {
  readonly rootId?: string;
  readonly role?: ObserverRole;
  readonly portsBySubsystem?: ReadonlyMap<string, SubsystemPortManifest> | Readonly<Record<string, SubsystemPortManifest>>;
  readonly boundaryTable?: NodeBoundaryTable;
  readonly boxBoundaries?: ReadonlyMap<string, CoreNodeBoundary> | Readonly<Record<string, CoreNodeBoundary>>;
  readonly strictConservation?: boolean;
  readonly includeVisibleProjection?: boolean;
  readonly maxBridgeLevel?: CallBridgeLcaLevel;
  readonly omitLeafBoxRollups?: boolean;
  readonly ambiguousExternalCalls?: number;
}

export class CallBridgeConservationError extends Error {
  public readonly violations: readonly string[];

  public constructor(violations: readonly string[]) {
    super(`Call-bridge conservation audit failed: ${violations.join('; ')}`);
    this.name = 'CallBridgeConservationError';
    this.violations = violations;
  }
}

function normalizePosixPath(raw: string): string {
  const len = raw.length;
  if (len === 0) return raw;
  const c0 = raw.charCodeAt(0);
  if (c0 !== 46 && c0 !== 47 && raw.indexOf('\\') === -1) return raw;
  let s = raw;
  if (s.indexOf('\\') !== -1) s = s.replace(/\\/g, '/');
  while (s.length >= 2 && s.charCodeAt(0) === 46 && s.charCodeAt(1) === 47) s = s.slice(2);
  while (s.length >= 1 && s.charCodeAt(0) === 47) s = s.slice(1);
  return s;
}

function parentFolderOf(normFilePath: string): string {
  const slash = normFilePath.lastIndexOf('/');
  return slash === -1 ? '.' : normFilePath.slice(0, slash);
}

/**
 * Pure check for shared kernel/repo header membrane paths (`include/` or `arch/<arch>/include/`).
 */
export function isSharedMembranePath(relPath: string): boolean {
  if (relPath.length < 8) return false;
  const c0 = relPath.charCodeAt(0);
  // Fast reject paths not starting with 'i', 'a', '.', '/', or '\\'.
  if (c0 !== 105 && c0 !== 97 && c0 !== 46 && c0 !== 47 && c0 !== 92) return false;
  const norm = normalizePosixPath(relPath);
  if (norm.startsWith('include/')) return true;
  if (norm.startsWith('arch/')) {
    const s1 = norm.indexOf('/', 5);
    if (s1 !== -1) {
      const s2 = norm.indexOf('/', s1 + 1);
      if (s2 !== -1 && norm.slice(s1 + 1, s2) === 'include') return true;
    }
  }
  return false;
}

function integerLog2(n: number): number {
  let v = Math.max(1, Math.trunc(n));
  let res = 0;
  while (v >= 2) {
    v = Math.trunc(v / 2);
    res += 1;
  }
  return res;
}

function clampMilli(val: number | undefined, fallback: number): number {
  if (val === undefined || !Number.isFinite(val)) return fallback;
  const t = Math.trunc(val);
  if (t < 0) return 0;
  if (t > FIXED_SCALE) return FIXED_SCALE;
  return t;
}

function isSealedBoundary(b: {
  readonly state?: string;
  readonly clearance?: string;
  readonly shadowGated?: boolean;
  readonly epistemicPermMilli?: number;
}): boolean {
  return (
    b.state === 'sealed' ||
    b.state === 'isolated' ||
    b.clearance === 'hidden' ||
    b.clearance === 'author-only' ||
    Boolean(b.shadowGated) ||
    b.epistemicPermMilli === 0
  );
}

function lookupRecordOrMap<T>(
  src: ReadonlyMap<string, T> | Readonly<Record<string, T>> | undefined,
  key: string,
): T | undefined {
  if (!src) return undefined;
  if (src instanceof Map) return src.get(key);
  return Object.prototype.hasOwnProperty.call(src, key) ? (src as Readonly<Record<string, T>>)[key] : undefined;
}

interface CompiledPortSet {
  readonly isMembrane: boolean | undefined;
  readonly symbols: Set<string>;
}

function compilePorts(
  portsBySubsystem: CallBridgeRollupOptions['portsBySubsystem'],
): Map<string, CompiledPortSet> {
  const out = new Map<string, CompiledPortSet>();
  if (!portsBySubsystem) return out;
  const add = (subId: string, manifest: SubsystemPortManifest): void => {
    const syms = new Set<string>();
    if (manifest.exportedKsyms) {
      for (const s of manifest.exportedKsyms) if (s) syms.add(s);
    }
    if (manifest.syscalls) {
      for (const s of manifest.syscalls) if (s) syms.add(s);
    }
    if (manifest.uapiEndpoints) {
      for (const s of manifest.uapiEndpoints) if (s) syms.add(s);
    }
    if (manifest.opsTables) {
      for (const s of manifest.opsTables) if (s) syms.add(s);
    }
    if (manifest.sharedHeaders) {
      for (const s of manifest.sharedHeaders) if (s) syms.add(s);
    }
    out.set(subId, { isMembrane: manifest.isMembrane, symbols: syms });
  };
  if (portsBySubsystem instanceof Map) {
    for (const [k, v] of portsBySubsystem) add(k, v);
  } else {
    for (const k of Object.keys(portsBySubsystem)) add(k, portsBySubsystem[k]);
  }
  return out;
}

function growI32(arr: Int32Array<ArrayBufferLike>, needed: number, fill = 0): Int32Array<ArrayBuffer> {
  let cap = arr.length;
  while (cap < needed) cap *= 2;
  const next = new Int32Array(cap);
  if (fill !== 0) next.fill(fill);
  next.set(arr);
  return next;
}

function growI16(arr: Int16Array<ArrayBufferLike>, needed: number, fill = 0): Int16Array<ArrayBuffer> {
  let cap = arr.length;
  while (cap < needed) cap *= 2;
  const next = new Int16Array(cap);
  if (fill !== 0) next.fill(fill);
  next.set(arr);
  return next;
}

function growU8(arr: Uint8Array<ArrayBufferLike>, needed: number): Uint8Array<ArrayBuffer> {
  let cap = arr.length;
  while (cap < needed) cap *= 2;
  const next = new Uint8Array(cap);
  next.set(arr);
  return next;
}

interface FlatIntPairSet {
  count: number;
  mask: number;
  a: Int32Array<ArrayBuffer>;
  b: Int32Array<ArrayBuffer>;
}

function createFlatIntPairSet(initialSize = 1024): FlatIntPairSet {
  const size = nextPow2(initialSize);
  return {
    count: 0,
    mask: size - 1,
    a: new Int32Array(size).fill(-1),
    b: new Int32Array(size),
  };
}

function addFlatIntPair(set: FlatIntPairSet, keyA: number, keyB: number): boolean {
  let mask = set.mask;
  let aArr = set.a;
  let bArr = set.b;
  let idx = hashPair(keyA, keyB) & mask;
  while (true) {
    const curA = aArr[idx];
    if (curA === -1) break;
    if (curA === keyA && bArr[idx] === keyB) return false;
    idx = (idx + 1) & mask;
  }
  if ((set.count + 1) * 2 > mask + 1) {
    const newSize = (mask + 1) * 2;
    const newMask = newSize - 1;
    const na = new Int32Array(newSize).fill(-1);
    const nb = new Int32Array(newSize);
    for (let i = 0; i < aArr.length; i += 1) {
      const ea = aArr[i];
      if (ea === -1) continue;
      const eb = bArr[i];
      let ni = hashPair(ea, eb) & newMask;
      while (na[ni] !== -1) ni = (ni + 1) & newMask;
      na[ni] = ea;
      nb[ni] = eb;
    }
    set.mask = newMask;
    set.a = na;
    set.b = nb;
    mask = newMask;
    aArr = na;
    bArr = nb;
    idx = hashPair(keyA, keyB) & mask;
    while (aArr[idx] !== -1) idx = (idx + 1) & mask;
  }
  aArr[idx] = keyA;
  bArr[idx] = keyB;
  set.count += 1;
  return true;
}

function getFullBoxId(
  boxIdStr: string[],
  boxLevel: Uint8Array,
  boxFlags: Uint8Array,
  idx: number,
): string {
  if (boxLevel[idx] === 4 && (boxFlags[idx] & BOX_FLAG_L4_PREFIXED) === 0) {
    boxIdStr[idx] = 'L4:' + boxIdStr[idx];
    boxFlags[idx] |= BOX_FLAG_L4_PREFIXED;
  }
  return boxIdStr[idx];
}

function compareVirtualTwo(a1: string, a2: string, b1: string, b2: string): number {
  const al1 = a1.length;
  const al = al1 + 1 + a2.length;
  const bl1 = b1.length;
  const bl = bl1 + 1 + b2.length;
  const minLen = al < bl ? al : bl;
  for (let i = 0; i < minLen; i += 1) {
    const ca = i < al1 ? a1.charCodeAt(i) : i === al1 ? PIPE_CODE : a2.charCodeAt(i - al1 - 1);
    const cb = i < bl1 ? b1.charCodeAt(i) : i === bl1 ? PIPE_CODE : b2.charCodeAt(i - bl1 - 1);
    if (ca !== cb) return ca - cb;
  }
  return al - bl;
}

function compareVirtualPairKey(
  a0: string,
  a1: string,
  a2: string,
  b0: string,
  b1: string,
  b2: string,
): number {
  if (a0 === b0) {
    if (a1 === b1) {
      return a2 < b2 ? -1 : a2 > b2 ? 1 : 0;
    }
    return compareVirtualTwo(a1, a2, b1, b2);
  }
  const al0 = a0.length;
  const al01 = al0 + 1 + a1.length;
  const al = al01 + 1 + a2.length;
  const bl0 = b0.length;
  const bl01 = bl0 + 1 + b1.length;
  const bl = bl01 + 1 + b2.length;
  const minLen = al < bl ? al : bl;
  for (let i = 0; i < minLen; i += 1) {
    const ca =
      i < al0
        ? a0.charCodeAt(i)
        : i === al0
          ? PIPE_CODE
          : i < al01
            ? a1.charCodeAt(i - al0 - 1)
            : i === al01
              ? PIPE_CODE
              : a2.charCodeAt(i - al01 - 1);
    const cb =
      i < bl0
        ? b0.charCodeAt(i)
        : i === bl0
          ? PIPE_CODE
          : i < bl01
            ? b1.charCodeAt(i - bl0 - 1)
            : i === bl01
              ? PIPE_CODE
              : b2.charCodeAt(i - bl01 - 1);
    if (ca !== cb) return ca - cb;
  }
  return al - bl;
}

interface SoaBridgeAccumulator {
  count: number;
  cap: number;
  hashMask: number;
  hashSrc: Int32Array<ArrayBuffer>;
  hashTgt: Int32Array<ArrayBuffer>;
  hashSlot: Int32Array<ArrayBuffer>;
  lcaLevel: Uint8Array<ArrayBuffer>;
  lcaBox: Int32Array<ArrayBuffer>;
  srcBox: Int32Array<ArrayBuffer>;
  tgtBox: Int32Array<ArrayBuffer>;
  edgeCount: Int32Array<ArrayBuffer>;
  portCount: Int32Array<ArrayBuffer>;
  leakCount: Int32Array<ArrayBuffer>;
  internalCount: Int32Array<ArrayBuffer>;
  secretCount: Int32Array<ArrayBuffer>;
  minSecrecy: Int16Array<ArrayBuffer>;
  minInfluence: Int16Array<ArrayBuffer>;
  firstCaller: Int32Array<ArrayBuffer>;
  secondCaller: Int32Array<ArrayBuffer>;
  callerCount: Int32Array<ArrayBuffer>;
  firstCallee: Int32Array<ArrayBuffer>;
  secondCallee: Int32Array<ArrayBuffer>;
  calleeCount: Int32Array<ArrayBuffer>;
  callerPairSet: FlatIntPairSet | null;
  calleePairSet: FlatIntPairSet | null;
  pairSetInitialSize: number;
  guardSets: Map<number, Set<string>>;
  levelInternal: Int32Array<ArrayBuffer>;
  levelCrossing: Int32Array<ArrayBuffer>;
  levelLcaBridges: Int32Array<ArrayBuffer>;
  boxInternal: Int32Array<ArrayBuffer>;
  boxLcaBridges: Int32Array<ArrayBuffer>;
  boxOut: Int32Array<ArrayBuffer>;
  boxIn: Int32Array<ArrayBuffer>;
  totalAccountedEdges: number;
}

function nextPow2(n: number): number {
  let p = 64;
  while (p < n) p *= 2;
  return p;
}

function hashPair(a: number, b: number): number {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) | 0;
  h ^= h >>> 16;
  return h;
}

function createBridgeAcc(
  numBoxes: number,
  initialBridgeCap = 256,
  pairSetInitialSize = 1024,
): SoaBridgeAccumulator {
  const cap = Math.max(64, initialBridgeCap);
  const hashSize = nextPow2(cap * 2);
  return {
    count: 0,
    cap,
    pairSetInitialSize,
    hashMask: hashSize - 1,
    hashSrc: new Int32Array(hashSize).fill(-1),
    hashTgt: new Int32Array(hashSize),
    hashSlot: new Int32Array(hashSize),
    lcaLevel: new Uint8Array(cap),
    lcaBox: new Int32Array(cap),
    srcBox: new Int32Array(cap),
    tgtBox: new Int32Array(cap),
    edgeCount: new Int32Array(cap),
    portCount: new Int32Array(cap),
    leakCount: new Int32Array(cap),
    internalCount: new Int32Array(cap),
    secretCount: new Int32Array(cap),
    minSecrecy: new Int16Array(cap).fill(FIXED_SCALE),
    minInfluence: new Int16Array(cap).fill(FIXED_SCALE),
    firstCaller: new Int32Array(cap).fill(-1),
    secondCaller: new Int32Array(cap).fill(-1),
    callerCount: new Int32Array(cap),
    firstCallee: new Int32Array(cap).fill(-1),
    secondCallee: new Int32Array(cap).fill(-1),
    calleeCount: new Int32Array(cap),
    callerPairSet: null,
    calleePairSet: null,
    guardSets: new Map<number, Set<string>>(),
    levelInternal: new Int32Array(CALL_BRIDGE_LEVELS),
    levelCrossing: new Int32Array(CALL_BRIDGE_LEVELS),
    levelLcaBridges: new Int32Array(CALL_BRIDGE_LEVELS),
    boxInternal: new Int32Array(numBoxes),
    boxLcaBridges: new Int32Array(numBoxes),
    boxOut: new Int32Array(numBoxes),
    boxIn: new Int32Array(numBoxes),
    totalAccountedEdges: 0,
  };
}

function growBridgeHash(acc: SoaBridgeAccumulator): void {
  const newSize = (acc.hashMask + 1) * 2;
  const newMask = newSize - 1;
  const nSrc = new Int32Array(newSize).fill(-1);
  const nTgt = new Int32Array(newSize);
  const nSlot = new Int32Array(newSize);
  const oldSrc = acc.hashSrc;
  const oldTgt = acc.hashTgt;
  const oldSlot = acc.hashSlot;
  for (let i = 0; i < oldSrc.length; i += 1) {
    const s = oldSrc[i];
    if (s === -1) continue;
    const t = oldTgt[i];
    let idx = hashPair(s, t) & newMask;
    while (nSrc[idx] !== -1) idx = (idx + 1) & newMask;
    nSrc[idx] = s;
    nTgt[idx] = t;
    nSlot[idx] = oldSlot[i];
  }
  acc.hashMask = newMask;
  acc.hashSrc = nSrc;
  acc.hashTgt = nTgt;
  acc.hashSlot = nSlot;
}

function ensureBridgeSlotCap(acc: SoaBridgeAccumulator, needed: number): void {
  if (needed <= acc.cap) return;
  let nextCap = acc.cap;
  while (nextCap < needed) nextCap *= 2;
  acc.lcaLevel = growU8(acc.lcaLevel, nextCap);
  acc.lcaBox = growI32(acc.lcaBox, nextCap);
  acc.srcBox = growI32(acc.srcBox, nextCap);
  acc.tgtBox = growI32(acc.tgtBox, nextCap);
  acc.edgeCount = growI32(acc.edgeCount, nextCap);
  acc.portCount = growI32(acc.portCount, nextCap);
  acc.leakCount = growI32(acc.leakCount, nextCap);
  acc.internalCount = growI32(acc.internalCount, nextCap);
  acc.secretCount = growI32(acc.secretCount, nextCap);
  acc.minSecrecy = growI16(acc.minSecrecy, nextCap, FIXED_SCALE);
  acc.minInfluence = growI16(acc.minInfluence, nextCap, FIXED_SCALE);
  acc.firstCaller = growI32(acc.firstCaller, nextCap, -1);
  acc.secondCaller = growI32(acc.secondCaller, nextCap, -1);
  acc.callerCount = growI32(acc.callerCount, nextCap);
  acc.firstCallee = growI32(acc.firstCallee, nextCap, -1);
  acc.secondCallee = growI32(acc.secondCallee, nextCap, -1);
  acc.calleeCount = growI32(acc.calleeCount, nextCap);
  acc.cap = nextCap;
}

function recordBridgeEdgeSoa(
  acc: SoaBridgeAccumulator,
  _numBoxes: number,
  lcaLevel: CallBridgeLcaLevel,
  lcaBoxNum: number,
  srcBoxNum: number,
  tgtBoxNum: number,
  srcLeafIdx: number,
  tgtLeafIdx: number,
  crossingKind: 0 | 1 | 2, // 0 = internal, 1 = port, 2 = leak
  isSecret: boolean,
  secrecyPerm: number,
  influencePerm: number,
  configGuards: readonly string[] | undefined,
): void {
  let mask = acc.hashMask;
  let hIdx = hashPair(srcBoxNum, tgtBoxNum) & mask;
  let slot = -1;
  while (true) {
    const curS = acc.hashSrc[hIdx];
    if (curS === -1) break;
    if (curS === srcBoxNum && acc.hashTgt[hIdx] === tgtBoxNum) {
      slot = acc.hashSlot[hIdx];
      break;
    }
    hIdx = (hIdx + 1) & mask;
  }

  if (slot === -1) {
    if ((acc.count + 1) * 2 > mask + 1) {
      growBridgeHash(acc);
      mask = acc.hashMask;
      hIdx = hashPair(srcBoxNum, tgtBoxNum) & mask;
      while (acc.hashSrc[hIdx] !== -1) hIdx = (hIdx + 1) & mask;
    }
    slot = acc.count;
    acc.count += 1;
    ensureBridgeSlotCap(acc, acc.count);
    acc.lcaLevel[slot] = lcaLevel;
    acc.lcaBox[slot] = lcaBoxNum;
    acc.srcBox[slot] = srcBoxNum;
    acc.tgtBox[slot] = tgtBoxNum;
    acc.hashSrc[hIdx] = srcBoxNum;
    acc.hashTgt[hIdx] = tgtBoxNum;
    acc.hashSlot[hIdx] = slot;
  }

  acc.edgeCount[slot] += 1;
  if (crossingKind === 1) acc.portCount[slot] += 1;
  else if (crossingKind === 2) acc.leakCount[slot] += 1;
  else acc.internalCount[slot] += 1;
  if (isSecret) acc.secretCount[slot] += 1;
  if (secrecyPerm < acc.minSecrecy[slot]) acc.minSecrecy[slot] = secrecyPerm;
  if (influencePerm < acc.minInfluence[slot]) acc.minInfluence[slot] = influencePerm;

  // Distinct caller tracking: 2-slot inline fast path + flat Int32Array pair set for 3+.
  const fc = acc.firstCaller[slot];
  if (fc === -1) {
    acc.firstCaller[slot] = srcLeafIdx;
    acc.callerCount[slot] = 1;
  } else if (fc !== srcLeafIdx) {
    const sc = acc.secondCaller[slot];
    if (sc === -1) {
      acc.secondCaller[slot] = srcLeafIdx;
      acc.callerCount[slot] = 2;
    } else if (sc !== srcLeafIdx) {
      if (acc.callerPairSet === null) {
        acc.callerPairSet = createFlatIntPairSet(acc.pairSetInitialSize);
      }
      if (addFlatIntPair(acc.callerPairSet, slot, srcLeafIdx)) {
        acc.callerCount[slot] += 1;
      }
    }
  }

  // Distinct callee tracking: 2-slot inline fast path + flat Int32Array pair set for 3+.
  const ft = acc.firstCallee[slot];
  if (ft === -1) {
    acc.firstCallee[slot] = tgtLeafIdx;
    acc.calleeCount[slot] = 1;
  } else if (ft !== tgtLeafIdx) {
    const st = acc.secondCallee[slot];
    if (st === -1) {
      acc.secondCallee[slot] = tgtLeafIdx;
      acc.calleeCount[slot] = 2;
    } else if (st !== tgtLeafIdx) {
      if (acc.calleePairSet === null) {
        acc.calleePairSet = createFlatIntPairSet(acc.pairSetInitialSize);
      }
      if (addFlatIntPair(acc.calleePairSet, slot, tgtLeafIdx)) {
        acc.calleeCount[slot] += 1;
      }
    }
  }

  if (configGuards && configGuards.length > 0) {
    let gs = acc.guardSets.get(slot);
    if (!gs) {
      gs = new Set<string>();
      acc.guardSets.set(slot, gs);
    }
    for (let g = 0; g < configGuards.length; g += 1) {
      if (gs.size < 16) gs.add(configGuards[g]);
    }
  }
}

function auditSoaConservation(
  acc: SoaBridgeAccumulator,
  numBoxes: number,
  boxLevel: Uint8Array,
  boxParent: Int32Array,
  boxFlags: Uint8Array,
  boxIdStr: string[],
): void {
  const violations: string[] = [];
  const total = acc.totalAccountedEdges;
  const bridgeEdgesByLcaLevel = [0, 0, 0, 0];
  const bridgeEdgesByLcaBox = new Int32Array(numBoxes);
  for (let slot = 0; slot < acc.count; slot += 1) {
    const lv = acc.lcaLevel[slot];
    const ec = acc.edgeCount[slot];
    bridgeEdgesByLcaLevel[lv] += ec;
    bridgeEdgesByLcaBox[acc.lcaBox[slot]] += ec;
  }

  const boxInternalByLevel = [0, 0, 0, 0, 0];
  const childInternalSumByParent = new Int32Array(numBoxes);
  for (let i = 0; i < numBoxes; i += 1) {
    const lv = boxLevel[i];
    boxInternalByLevel[lv] += acc.boxInternal[i];
    const p = boxParent[i];
    if (p >= 0) childInternalSumByParent[p] += acc.boxInternal[i];
  }

  for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
    const internal = acc.levelInternal[d];
    const crossing = acc.levelCrossing[d];
    if (internal + crossing !== total) {
      violations.push(`L${d}: internal(${internal}) + crossing(${crossing}) != total(${total})`);
    }
    if (boxInternalByLevel[d] !== internal) {
      violations.push(`L${d}: sum(box.internalEdges)=${boxInternalByLevel[d]} != level.internalEdges(${internal})`);
    }
    let expectedCrossing = 0;
    for (let anc = 0; anc < d; anc += 1) expectedCrossing += bridgeEdgesByLcaLevel[anc];
    if (expectedCrossing !== crossing) {
      violations.push(`L${d}: sum(bridges above L${d})=${expectedCrossing} != level.crossingEdges(${crossing})`);
    }
    if (d < 4 && bridgeEdgesByLcaLevel[d] !== acc.levelLcaBridges[d]) {
      violations.push(`L${d}: sum(lca bridges)=${bridgeEdgesByLcaLevel[d]} != level.lcaBridgeEdges(${acc.levelLcaBridges[d]})`);
    }
  }

  for (let i = 0; i < numBoxes; i += 1) {
    if (boxLevel[i] >= 4) continue;
    const lcaB = bridgeEdgesByLcaBox[i];
    if (acc.boxLcaBridges[i] !== lcaB) {
      violations.push(`box ${getFullBoxId(boxIdStr, boxLevel, boxFlags, i)}: lcaBridgeEdges(${acc.boxLcaBridges[i]}) != sum(bridges at box)=${lcaB}`);
    }
    if (acc.boxInternal[i] !== childInternalSumByParent[i] + acc.boxLcaBridges[i]) {
      violations.push(`box ${getFullBoxId(boxIdStr, boxLevel, boxFlags, i)}: internal(${acc.boxInternal[i]}) != children(${childInternalSumByParent[i]}) + lcaBridges(${acc.boxLcaBridges[i]})`);
    }
  }

  if (violations.length > 0) {
    throw new CallBridgeConservationError(violations);
  }
}

function finalizeSoaAcc(
  rootId: string,
  numBoxes: number,
  boxIdStr: string[],
  boxLevel: Uint8Array,
  boxParent: Int32Array,
  boxFlags: Uint8Array,
  acc: SoaBridgeAccumulator,
  staticCrossFileIgnored: number,
  unresolvedEndpointsIgnored: number,
  ambiguousExternalCalls: number,
  leakTripwires: readonly CallBridgeLeakTripwire[],
  declaredUnresolvedOpsCalls: readonly CallBridgeOpsUnresolvedRecord[],
  strictConservation: boolean,
  maxBridgeLevel: CallBridgeLcaLevel,
  omitLeafBoxRollups: boolean,
): CallBridgeRollupResult {
  if (strictConservation) {
    auditSoaConservation(acc, numBoxes, boxLevel, boxParent, boxFlags, boxIdStr);
  }

  // Release lookup/hash buffers before sorting and materializing output arrays.
  acc.hashSrc = new Int32Array(0);
  acc.hashTgt = new Int32Array(0);
  acc.hashSlot = new Int32Array(0);
  acc.callerPairSet = null;
  acc.calleePairSet = null;

  const levelStats: CallBridgeLevelStats[] = [];
  for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
    const internal = acc.levelInternal[d];
    const crossing = acc.levelCrossing[d];
    levelStats.push({
      level: d as CallBridgeLevel,
      internalEdges: internal,
      crossingEdges: crossing,
      lcaBridgeEdges: acc.levelLcaBridges[d],
      totalEdges: internal + crossing,
    });
  }

  // Sort box indices (SMIs) per level, then materialize boxRollups once in final order.
  const lvCounts = new Int32Array(CALL_BRIDGE_LEVELS);
  let totalBoxOut = 0;
  for (let i = 0; i < numBoxes; i += 1) {
    const lv = boxLevel[i];
    if (omitLeafBoxRollups && lv === 4) continue;
    lvCounts[lv] += 1;
    totalBoxOut += 1;
  }
  const lvIdx: number[][] = [
    new Array<number>(lvCounts[0]),
    new Array<number>(lvCounts[1]),
    new Array<number>(lvCounts[2]),
    new Array<number>(lvCounts[3]),
    new Array<number>(lvCounts[4]),
  ];
  const lvPos = new Int32Array(CALL_BRIDGE_LEVELS);
  for (let i = 0; i < numBoxes; i += 1) {
    const lv = boxLevel[i];
    if (omitLeafBoxRollups && lv === 4) continue;
    lvIdx[lv][lvPos[lv]] = i;
    lvPos[lv] += 1;
  }
  const boxRollups: CallBridgeBoxRollup[] = new Array(totalBoxOut);
  let boxRollupLen = 0;
  const cmpBoxIdx = (a: number, b: number): number => {
    const sa = boxIdStr[a];
    const sb = boxIdStr[b];
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  };
  for (let lv = 0; lv < CALL_BRIDGE_LEVELS; lv += 1) {
    const idxs = lvIdx[lv];
    const len = idxs.length;
    if (len === 0) continue;
    if (len > 1) {
      let sorted = true;
      for (let i = 1; i < len; i += 1) {
        if (boxIdStr[idxs[i]] < boxIdStr[idxs[i - 1]]) {
          sorted = false;
          break;
        }
      }
      if (!sorted) idxs.sort(cmpBoxIdx);
    }
    const levelTyped = lv as CallBridgeLevel;
    for (let i = 0; i < len; i += 1) {
      const idx = idxs[i];
      const p = boxParent[idx];
      boxRollups[boxRollupLen] = {
        boxId: getFullBoxId(boxIdStr, boxLevel, boxFlags, idx),
        level: levelTyped,
        parentBoxId: p >= 0 ? getFullBoxId(boxIdStr, boxLevel, boxFlags, p) : null,
        isMembrane: (boxFlags[idx] & BOX_FLAG_MEMBRANE) !== 0,
        internalEdges: acc.boxInternal[idx],
        lcaBridgeEdges: acc.boxLcaBridges[idx],
        outEdges: acc.boxOut[idx],
        inEdges: acc.boxIn[idx],
      };
      boxRollupLen += 1;
    }
  }

  // Precompute rank/lift and sort bridge slots (SMIs) before materializing output objects.
  const bridgeCount = acc.count;
  const rankBySlot = new Int32Array(bridgeCount);
  const liftBySlot = new Int32Array(bridgeCount);
  const keptSlots: number[] = [];
  for (let slot = 0; slot < bridgeCount; slot += 1) {
    const lcaLv = acc.lcaLevel[slot] as CallBridgeLcaLevel;
    if (lcaLv > maxBridgeLevel) continue;
    const eLevel = acc.levelLcaBridges[lcaLv];
    const outA = acc.boxOut[acc.srcBox[slot]];
    const inB = acc.boxIn[acc.tgtBox[slot]];
    const obs = acc.edgeCount[slot];
    const denom = Math.max(1, outA * inB);
    const liftMilli = Math.trunc((obs * eLevel * FIXED_SCALE) / denom);
    const distinctCallers = acc.callerCount[slot];
    const distinctBoostMilli = FIXED_SCALE + Math.min(FIXED_SCALE, integerLog2(distinctCallers) * 200);
    const rankScoreMilli = Math.trunc((liftMilli * distinctBoostMilli) / FIXED_SCALE);
    liftBySlot[slot] = liftMilli;
    rankBySlot[slot] = rankScoreMilli;
    keptSlots.push(slot);
  }
  const lcaBoxArr = acc.lcaBox;
  const srcBoxArr = acc.srcBox;
  const tgtBoxArr = acc.tgtBox;
  const callerCountArr = acc.callerCount;
  const edgeCountArr = acc.edgeCount;
  keptSlots.sort((a, b) => {
    const dr = rankBySlot[b] - rankBySlot[a];
    if (dr !== 0) return dr;
    const dl = liftBySlot[b] - liftBySlot[a];
    if (dl !== 0) return dl;
    const dc = callerCountArr[b] - callerCountArr[a];
    if (dc !== 0) return dc;
    const de = edgeCountArr[b] - edgeCountArr[a];
    if (de !== 0) return de;
    return compareVirtualPairKey(
      boxIdStr[lcaBoxArr[a]],
      boxIdStr[srcBoxArr[a]],
      boxIdStr[tgtBoxArr[a]],
      boxIdStr[lcaBoxArr[b]],
      boxIdStr[srcBoxArr[b]],
      boxIdStr[tgtBoxArr[b]],
    );
  });

  const hasGuards = acc.guardSets.size > 0;
  const outLen = keptSlots.length;
  const bridges: CallBridgeRecord[] = new Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const slot = keptSlots[i];
    const lcaLv = acc.lcaLevel[slot] as CallBridgeLcaLevel;
    let sortedGuards: readonly string[] = EMPTY_GUARDS;
    if (hasGuards) {
      const gs = acc.guardSets.get(slot);
      if (gs) {
        if (gs.size > 0) sortedGuards = Array.from(gs).sort(compareCodeUnit);
        acc.guardSets.delete(slot);
      }
    }
    const lcaBoxId = getFullBoxId(boxIdStr, boxLevel, boxFlags, lcaBoxArr[slot]);
    const sourceBoxId = getFullBoxId(boxIdStr, boxLevel, boxFlags, srcBoxArr[slot]);
    const targetBoxId = getFullBoxId(boxIdStr, boxLevel, boxFlags, tgtBoxArr[slot]);
    const eLevel = acc.levelLcaBridges[lcaLv];
    const outA = acc.boxOut[srcBoxArr[slot]];
    const inB = acc.boxIn[tgtBoxArr[slot]];
    const obs = edgeCountArr[slot];
    const expectedMilli = Math.trunc((outA * inB * FIXED_SCALE) / Math.max(1, eLevel));
    const secretEdgeCount = acc.secretCount[slot];
    bridges[i] = {
      lcaLevel: lcaLv,
      lcaBoxId,
      sourceBoxId,
      targetBoxId,
      pairKey: `${lcaBoxId}|${sourceBoxId}|${targetBoxId}`,
      edgeCount: obs,
      distinctCallers: callerCountArr[slot],
      distinctCallees: acc.calleeCount[slot],
      portCrossingCount: acc.portCount[slot],
      leakCount: acc.leakCount[slot],
      internalCrossingCount: acc.internalCount[slot],
      secretEdgeCount,
      minSecrecyPermMilli: acc.minSecrecy[slot],
      influencePermMilli: acc.minInfluence[slot],
      configGuards: sortedGuards,
      expectedMilli,
      liftMilli: liftBySlot[slot],
      rankScoreMilli: rankBySlot[slot],
      isSecretOnly: secretEdgeCount === obs,
    };
  }
  acc.guardSets.clear();

  return {
    rootId,
    totalAccountedEdges: acc.totalAccountedEdges,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    ...(ambiguousExternalCalls > 0 ? { ambiguousExternalCalls } : {}),
    levelStats,
    boxRollups,
    bridges,
    leakTripwires,
    declaredUnresolvedOpsCalls,
    conservationOk: true,
  };
}

/**
 * Verifies exact call-edge conservation at all 5 Box & Lid levels and ensures every bridge
 * is stored strictly once at its lowest common ancestor (never duplicated onto child Lids).
 */
export function auditCallBridgeConservation(rollup: CallBridgeRollupResult): void {
  const violations: string[] = [];
  const total = rollup.totalAccountedEdges;

  if (rollup.levelStats.length !== CALL_BRIDGE_LEVELS) {
    violations.push(`expected ${CALL_BRIDGE_LEVELS} levels, got ${rollup.levelStats.length}`);
    throw new CallBridgeConservationError(violations);
  }

  const bridgeEdgesByLcaLevel = [0, 0, 0, 0];
  const bridgeEdgesByLcaBox = new Map<string, number>();
  const seenBridgeKeys = new Set<string>();
  for (const br of rollup.bridges) {
    const key = `${br.lcaBoxId}|${br.sourceBoxId}|${br.targetBoxId}`;
    if (seenBridgeKeys.has(key)) {
      violations.push(`duplicate bridge key stored: ${key}`);
    }
    seenBridgeKeys.add(key);
    if (br.lcaLevel < 0 || br.lcaLevel > 3) {
      violations.push(`invalid lcaLevel=${br.lcaLevel} for bridge ${key}`);
      continue;
    }
    bridgeEdgesByLcaLevel[br.lcaLevel] += br.edgeCount;
    bridgeEdgesByLcaBox.set(br.lcaBoxId, (bridgeEdgesByLcaBox.get(br.lcaBoxId) ?? 0) + br.edgeCount);
  }

  const boxInternalByLevel = [0, 0, 0, 0, 0];
  const childInternalSumByParent = new Map<string, number>();
  for (const box of rollup.boxRollups) {
    if (box.level < 0 || box.level >= CALL_BRIDGE_LEVELS) {
      violations.push(`invalid box level=${box.level} for ${box.boxId}`);
      continue;
    }
    boxInternalByLevel[box.level] += box.internalEdges;
    if (box.parentBoxId !== null) {
      childInternalSumByParent.set(
        box.parentBoxId,
        (childInternalSumByParent.get(box.parentBoxId) ?? 0) + box.internalEdges,
      );
    }
  }

  for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
    const st = rollup.levelStats[d];
    if (st.internalEdges + st.crossingEdges !== total) {
      violations.push(
        `L${d}: internal(${st.internalEdges}) + crossing(${st.crossingEdges}) != total(${total})`,
      );
    }
    if (st.totalEdges !== total) {
      violations.push(`L${d}: totalEdges(${st.totalEdges}) != total(${total})`);
    }
    if (boxInternalByLevel[d] !== st.internalEdges) {
      violations.push(
        `L${d}: sum(box.internalEdges)=${boxInternalByLevel[d]} != level.internalEdges(${st.internalEdges})`,
      );
    }
    let expectedCrossing = 0;
    for (let anc = 0; anc < d; anc += 1) {
      expectedCrossing += bridgeEdgesByLcaLevel[anc];
    }
    if (expectedCrossing !== st.crossingEdges) {
      violations.push(
        `L${d}: sum(bridges above L${d})=${expectedCrossing} != level.crossingEdges(${st.crossingEdges})`,
      );
    }
    if (d < 4 && bridgeEdgesByLcaLevel[d] !== st.lcaBridgeEdges) {
      violations.push(
        `L${d}: sum(lca bridges)=${bridgeEdgesByLcaLevel[d]} != level.lcaBridgeEdges(${st.lcaBridgeEdges})`,
      );
    }
  }

  for (const box of rollup.boxRollups) {
    if (box.level >= 4) continue;
    const childSum = childInternalSumByParent.get(box.boxId) ?? 0;
    const lcaBridges = bridgeEdgesByLcaBox.get(box.boxId) ?? 0;
    if (box.lcaBridgeEdges !== lcaBridges) {
      violations.push(
        `box ${box.boxId}: lcaBridgeEdges(${box.lcaBridgeEdges}) != sum(bridges at box)=${lcaBridges}`,
      );
    }
    if (box.internalEdges !== childSum + box.lcaBridgeEdges) {
      violations.push(
        `box ${box.boxId}: internal(${box.internalEdges}) != children(${childSum}) + lcaBridges(${box.lcaBridgeEdges})`,
      );
    }
  }

  if (violations.length > 0) {
    throw new CallBridgeConservationError(violations);
  }
}

/**
 * Single-pass O(E * 5) compact SoA LCA call-bridge rollup across the 5-level Box & Lid hierarchy:
 * L0 root -> L1 subsystem -> L2 folder -> L3 file -> L4 symbol.
 */
export function computeCallBridgeRollup(
  nodesOrForEach:
    | readonly CallBridgeNodeInput[]
    | ((visitor: (node: CallBridgeNodeInput) => void) => void),
  edgesOrForEach:
    | readonly LeafCallEdgeInput[]
    | ((visitor: (edge: LeafCallEdgeInput) => void) => void),
  options: CallBridgeRollupOptions = {},
): CallBridgeRollupResult {
  const rootId = options.rootId ?? DEFAULT_CALL_BRIDGE_ROOT_ID;
  const role: ObserverRole = options.role ?? 'creator';
  const strictConservation = options.strictConservation !== false;
  const includeVisibleProjection =
    role === 'creator' && options.includeVisibleProjection !== false;
  const maxBridgeLevel: CallBridgeLcaLevel = options.maxBridgeLevel ?? 3;
  const omitLeafBoxRollups = Boolean(options.omitLeafBoxRollups);
  const ambiguousExternalCalls = options.ambiguousExternalCalls ?? 0;
  const rawPortsOpt = options.portsBySubsystem;
  const boundaryTable = options.boundaryTable;
  const boxBoundaries = options.boxBoundaries;

  // Compact SoA box tables (pre-sized when node array length is known).
  let boxCap = Array.isArray(nodesOrForEach) ? Math.max(256, Math.trunc(nodesOrForEach.length * 1.15)) : 256;
  let numBoxes = 0;
  const boxIdStr: string[] = new Array(boxCap);
  const boxIdToNum = new Map<string, number>();
  let boxLevel = new Uint8Array(boxCap);
  let boxParent = new Int32Array(boxCap).fill(-1);
  let boxFlags = new Uint8Array(boxCap);
  let boxSecrecyPerm = new Int16Array(boxCap).fill(FIXED_SCALE);
  let boxCausalPerm = new Int16Array(boxCap).fill(FIXED_SCALE);

  const hasAnyBoundaries = Boolean(boundaryTable || boxBoundaries);

  const readPermsForBox = (
    boxId: string,
    explicitBoundary?: CoreNodeBoundary,
    boundaryNodeId?: number,
  ): { secrecyPermMilli: number; causalPermMilli: number } => {
    const bnd =
      explicitBoundary ??
      (boundaryNodeId !== undefined && boundaryTable
        ? boundaryTable.getBoundary(boundaryNodeId)
        : lookupRecordOrMap(boxBoundaries, boxId));
    if (!bnd) {
      return { secrecyPermMilli: FIXED_SCALE, causalPermMilli: FIXED_SCALE };
    }
    const sealed = isSealedBoundary(bnd);
    return {
      secrecyPermMilli: sealed ? 0 : clampMilli(bnd.epistemicPermMilli, FIXED_SCALE),
      causalPermMilli: sealed ? 0 : clampMilli(bnd.causalPermMilli, FIXED_SCALE),
    };
  };

  const allocUniqueBox = (
    boxId: string,
    level: CallBridgeLevel,
    parentIdNum: number,
    isMembrane: boolean,
    explicitBoundary?: CoreNodeBoundary,
    boundaryNodeId?: number,
  ): number => {
    const idNum = numBoxes;
    numBoxes += 1;
    if (numBoxes > boxCap) {
      boxCap *= 2;
      boxLevel = growU8(boxLevel, boxCap);
      boxParent = growI32(boxParent, boxCap, -1);
      boxFlags = growU8(boxFlags, boxCap);
      boxSecrecyPerm = growI16(boxSecrecyPerm, boxCap, FIXED_SCALE);
      boxCausalPerm = growI16(boxCausalPerm, boxCap, FIXED_SCALE);
    }
    boxIdStr[idNum] = boxId;
    boxLevel[idNum] = level;
    boxParent[idNum] = parentIdNum;
    boxFlags[idNum] = isMembrane ? BOX_FLAG_MEMBRANE : 0;
    if (!explicitBoundary && !hasAnyBoundaries) {
      boxSecrecyPerm[idNum] = FIXED_SCALE;
      boxCausalPerm[idNum] = FIXED_SCALE;
    } else {
      const p = readPermsForBox(boxId, explicitBoundary, boundaryNodeId);
      boxSecrecyPerm[idNum] = p.secrecyPermMilli;
      boxCausalPerm[idNum] = p.causalPermMilli;
    }
    return idNum;
  };

  const internBox = (
    boxId: string,
    level: CallBridgeLevel,
    parentIdNum: number,
    isMembrane: boolean,
    explicitBoundary?: CoreNodeBoundary,
    boundaryNodeId?: number,
  ): number => {
    const existing = boxIdToNum.get(boxId);
    if (existing !== undefined) {
      if (explicitBoundary || (boundaryNodeId !== undefined && boundaryTable)) {
        const p = readPermsForBox(boxId, explicitBoundary, boundaryNodeId);
        if (p.secrecyPermMilli < boxSecrecyPerm[existing]) boxSecrecyPerm[existing] = p.secrecyPermMilli;
        if (p.causalPermMilli < boxCausalPerm[existing]) boxCausalPerm[existing] = p.causalPermMilli;
      }
      if (isMembrane) boxFlags[existing] |= BOX_FLAG_MEMBRANE;
      return existing;
    }
    const idNum = allocUniqueBox(boxId, level, parentIdNum, isMembrane, explicitBoundary, boundaryNodeId);
    boxIdToNum.set(boxId, idNum);
    return idNum;
  };

  // Compact SoA leaf tables (pre-sized when node array length is known).
  let leafCap = Array.isArray(nodesOrForEach) ? Math.max(256, nodesOrForEach.length) : 256;
  let numLeaves = 0;
  const leafNuidToIdx = new Map<string, number>();
  let leafPath = new Int32Array(leafCap * CALL_BRIDGE_LEVELS);
  let leafFlags = new Uint8Array(leafCap);
  const leafSubId: string[] = new Array(leafCap);
  const leafSymName: string[] = new Array(leafCap);
  const leafFilePath: string[] = new Array(leafCap);

  // Cache last seen raw path & L0..L3 path IDs to eliminate per-node string allocations.
  let lastRawFilePath = '';
  let lastRawFolderPath: string | undefined = undefined;
  let lastNormFile = '';
  let lastFolderPath = '';
  let lastPathIsMembrane = false;
  let hasLastFile = false;
  let lastRootKey = '';
  let lastRootNum = -1;
  let lastSubKey = '';
  let lastSubNum = -1;
  let lastFolderSub = '';
  let lastFolderRaw = '';
  let lastFolderNum = -1;
  let lastFileSub = '';
  let lastFileNorm = '';
  let lastFileNum = -1;

  const registerNode = (node: CallBridgeNodeInput): void => {
    if (!node || !node.nuid || leafNuidToIdx.has(node.nuid)) return;
    let normFile: string;
    let folderPath: string;
    let pathIsMembrane: boolean;
    if (hasLastFile && node.filePath === lastRawFilePath && node.folderPath === lastRawFolderPath) {
      normFile = lastNormFile;
      folderPath = lastFolderPath;
      pathIsMembrane = lastPathIsMembrane;
    } else {
      normFile = normalizePosixPath(node.filePath);
      folderPath = node.folderPath ? normalizePosixPath(node.folderPath) : parentFolderOf(normFile);
      pathIsMembrane = isSharedMembranePath(normFile);
      lastRawFilePath = node.filePath;
      lastRawFolderPath = node.folderPath;
      lastNormFile = normFile;
      lastFolderPath = folderPath;
      lastPathIsMembrane = pathIsMembrane;
      hasLastFile = true;
    }
    const explicitPort = rawPortsOpt !== undefined ? lookupRecordOrMap(rawPortsOpt, node.subsystemId) : undefined;
    const effectiveSubId =
      pathIsMembrane && explicitPort?.isMembrane !== false
        ? SHARED_MEMBRANE_SUBSYSTEM_ID
        : node.subsystemId;
    const effPort = effectiveSubId === node.subsystemId
      ? explicitPort
      : rawPortsOpt !== undefined
        ? lookupRecordOrMap(rawPortsOpt, effectiveSubId)
        : undefined;
    const subIsMembrane =
      Boolean(effPort?.isMembrane) ||
      effectiveSubId === SHARED_MEMBRANE_SUBSYSTEM_ID ||
      pathIsMembrane;

    const rId = node.rootId ?? rootId;
    let b0: number;
    if (rId === lastRootKey) {
      b0 = lastRootNum;
    } else {
      b0 = internBox(`L0:${rId}`, 0, -1, false, undefined, undefined);
      lastRootKey = rId;
      lastRootNum = b0;
    }
    let b1: number;
    if (effectiveSubId === lastSubKey) {
      b1 = lastSubNum;
      if (subIsMembrane) boxFlags[b1] |= BOX_FLAG_MEMBRANE;
    } else {
      b1 = internBox(`L1:${effectiveSubId}`, 1, b0, subIsMembrane, undefined, undefined);
      lastSubKey = effectiveSubId;
      lastSubNum = b1;
    }
    let b2: number;
    if (effectiveSubId === lastFolderSub && folderPath === lastFolderRaw) {
      b2 = lastFolderNum;
      if (subIsMembrane) boxFlags[b2] |= BOX_FLAG_MEMBRANE;
    } else {
      b2 = internBox(`L2:${effectiveSubId}:${folderPath}`, 2, b1, subIsMembrane, undefined, undefined);
      lastFolderSub = effectiveSubId;
      lastFolderRaw = folderPath;
      lastFolderNum = b2;
    }
    let b3: number;
    if (effectiveSubId === lastFileSub && normFile === lastFileNorm) {
      b3 = lastFileNum;
      if (subIsMembrane) boxFlags[b3] |= BOX_FLAG_MEMBRANE;
    } else {
      b3 = internBox(`L3:${effectiveSubId}:${normFile}`, 3, b2, subIsMembrane, undefined, undefined);
      lastFileSub = effectiveSubId;
      lastFileNorm = normFile;
      lastFileNum = b3;
    }
    // L4 leaves are already deduplicated by leafNuidToIdx; skip inserting them into boxIdToNum
    // and store raw nuid lazily (prefixed with 'L4:' only on output materialization).
    const b4 = allocUniqueBox(
      node.nuid,
      4,
      b3,
      subIsMembrane,
      node.boundary,
      node.boundaryNodeId,
    );

    const idx = numLeaves;
    numLeaves += 1;
    if (numLeaves > leafCap) {
      leafCap *= 2;
      leafPath = growI32(leafPath, leafCap * CALL_BRIDGE_LEVELS);
      leafFlags = growU8(leafFlags, leafCap);
    }
    const base = idx * CALL_BRIDGE_LEVELS;
    leafPath[base] = b0;
    leafPath[base + 1] = b1;
    leafPath[base + 2] = b2;
    leafPath[base + 3] = b3;
    leafPath[base + 4] = b4;

    let flags = 0;
    if (node.isStatic) flags |= LEAF_FLAG_STATIC;
    if (node.isExported !== false) flags |= LEAF_FLAG_EXPORTED;
    if (node.isOpsTable) flags |= LEAF_FLAG_OPS_TABLE;
    leafFlags[idx] = flags;

    leafNuidToIdx.set(node.nuid, idx);
    leafSubId[idx] = effectiveSubId;
    leafSymName[idx] = node.symbolName;
    leafFilePath[idx] = normFile;
  };

  if (typeof nodesOrForEach === 'function') {
    nodesOrForEach(registerNode);
  } else {
    for (let i = 0; i < nodesOrForEach.length; i += 1) {
      registerNode(nodesOrForEach[i]);
    }
  }
  boxIdStr.length = numBoxes;
  leafSubId.length = numLeaves;
  leafSymName.length = numLeaves;
  leafFilePath.length = numLeaves;

  // Compile ports AFTER nodes streaming so streaming callers can populate portsBySubsystem during node registration.
  const portsMap = compilePorts(rawPortsOpt);

  // Apply explicit box-level boundary overrides.
  if (boxBoundaries) {
    for (let i = 0; i < numBoxes; i += 1) {
      const fullId = getFullBoxId(boxIdStr, boxLevel, boxFlags, i);
      const bnd = lookupRecordOrMap(boxBoundaries, fullId);
      if (bnd) {
        const p = readPermsForBox(fullId, bnd, undefined);
        if (p.secrecyPermMilli < boxSecrecyPerm[i]) boxSecrecyPerm[i] = p.secrecyPermMilli;
        if (p.causalPermMilli < boxCausalPerm[i]) boxCausalPerm[i] = p.causalPermMilli;
      }
    }
  }
  boxIdToNum.clear();

  const initialBridgeCap = Math.max(64, Math.min(16384, numLeaves));
  const pairSetInitialSize = Math.max(1024, Math.min(65536, numLeaves * 4));
  const mainAcc = createBridgeAcc(numBoxes, initialBridgeCap, pairSetInitialSize);
  const visAcc = includeVisibleProjection
    ? createBridgeAcc(numBoxes, initialBridgeCap, pairSetInitialSize)
    : null;

  const leakTripwires: CallBridgeLeakTripwire[] = [];
  const visLeakTripwires: CallBridgeLeakTripwire[] = [];
  const declaredUnresolvedOpsCalls: CallBridgeOpsUnresolvedRecord[] = [];
  const visDeclaredUnresolvedOpsCalls: CallBridgeOpsUnresolvedRecord[] = [];

  let staticCrossFileIgnored = 0;
  let unresolvedEndpointsIgnored = 0;
  let lastSrcNuid = '';
  let lastSrcIdx: number | undefined = undefined;
  let hasLastSrc = false;

  const processEdge = (edge: LeafCallEdgeInput): void => {
    if (!edge) return;
    let srcIdx: number | undefined;
    if (hasLastSrc && edge.sourceNuid === lastSrcNuid) {
      srcIdx = lastSrcIdx;
    } else {
      srcIdx = leafNuidToIdx.get(edge.sourceNuid);
      lastSrcNuid = edge.sourceNuid;
      lastSrcIdx = srcIdx;
      hasLastSrc = true;
    }
    if (edge.opsDeclaredUnresolved) {
      let isSec = Boolean(edge.isSecret);
      if (!isSec && srcIdx !== undefined) {
        const sBase = srcIdx * CALL_BRIDGE_LEVELS;
        for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
          if (boxSecrecyPerm[leafPath[sBase + d]] === 0) {
            isSec = true;
            break;
          }
        }
      }
      if (role !== 'creator' && isSec) return;
      const rec: CallBridgeOpsUnresolvedRecord = {
        sourceNuid: edge.sourceNuid,
        sourceSymbol: srcIdx !== undefined ? leafSymName[srcIdx] : edge.sourceNuid,
        sourceFile: srcIdx !== undefined ? leafFilePath[srcIdx] : '',
        sourceSubsystem: srcIdx !== undefined ? leafSubId[srcIdx] : '',
        opsSlot: edge.opsSlot ?? 'ops',
        configGuards: edge.configGuards && edge.configGuards.length > 0
          ? [...edge.configGuards].sort(compareCodeUnit)
          : EMPTY_GUARDS,
        isSecret: isSec,
      };
      declaredUnresolvedOpsCalls.push(rec);
      if (visAcc && !isSec) visDeclaredUnresolvedOpsCalls.push(rec);
      return;
    }

    const tgtIdx = leafNuidToIdx.get(edge.targetNuid);
    if (srcIdx === undefined || tgtIdx === undefined) {
      unresolvedEndpointsIgnored += 1;
      return;
    }

    const sBase = srcIdx * CALL_BRIDGE_LEVELS;
    const tBase = tgtIdx * CALL_BRIDGE_LEVELS;

    // Never form cross-file/cross-subsystem bridges onto a file-local static symbol.
    if ((leafFlags[tgtIdx] & LEAF_FLAG_STATIC) !== 0 && leafPath[sBase + 3] !== leafPath[tBase + 3]) {
      staticCrossFileIgnored += 1;
      return;
    }

    // Find lowest common ancestor depth in 5 integer comparisons.
    let lcaDepth = 0;
    for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
      if (leafPath[sBase + d] === leafPath[tBase + d]) lcaDepth = d;
      else break;
    }

    // Minimum secrecy/TBD permeability along both legs from LCA to leaves (seal wins).
    let pathSecrecy = boxSecrecyPerm[leafPath[sBase + lcaDepth]];
    for (let d = lcaDepth + 1; d < CALL_BRIDGE_LEVELS; d += 1) {
      const sp = boxSecrecyPerm[leafPath[sBase + d]];
      if (sp < pathSecrecy) pathSecrecy = sp;
      const tp = boxSecrecyPerm[leafPath[tBase + d]];
      if (tp < pathSecrecy) pathSecrecy = tp;
    }
    const edgeIsSecret = Boolean(edge.isSecret) || pathSecrecy === 0;
    if (role !== 'creator' && edgeIsSecret) return;
    const effectiveSecrecy = edgeIsSecret ? 0 : pathSecrecy;

    // Classify cross-box crossing at LCA: 0 = internal, 1 = port, 2 = leak.
    let crossingKind: 0 | 1 | 2 = 0;
    let membranePerm: number = INTERNAL_CROSSING_PERM_MILLI;
    if (lcaDepth === 0) {
      const tgtSubBox = leafPath[tBase + 1];
      const tgtSub = leafSubId[tgtIdx];
      const tgtPorts = portsMap.get(tgtSub);
      const isDeclaredPort =
        (boxFlags[tgtSubBox] & BOX_FLAG_MEMBRANE) !== 0 ||
        Boolean(tgtPorts?.isMembrane) ||
        Boolean(tgtPorts?.symbols.has(leafSymName[tgtIdx]));
      if (isDeclaredPort) {
        crossingKind = 1;
        membranePerm = PORT_CROSSING_PERM_MILLI;
      } else {
        crossingKind = 2;
        membranePerm = LEAK_CROSSING_PERM_MILLI;
        const tw: CallBridgeLeakTripwire = {
          sourceNuid: edge.sourceNuid,
          targetNuid: edge.targetNuid,
          sourceSymbol: leafSymName[srcIdx],
          targetSymbol: leafSymName[tgtIdx],
          sourceSubsystem: leafSubId[srcIdx],
          targetSubsystem: tgtSub,
          lcaBoxId: boxIdStr[leafPath[sBase]],
          configGuards: edge.configGuards && edge.configGuards.length > 0
            ? [...edge.configGuards].sort(compareCodeUnit)
            : EMPTY_GUARDS,
          isSecret: edgeIsSecret,
        };
        leakTripwires.push(tw);
        if (visAcc && !edgeIsSecret) visLeakTripwires.push(tw);
      }
    }

    // Multiplicative influence permeability along crossed boxes * membrane factor.
    let influencePermMilli = edgeIsSecret ? 0 : FIXED_SCALE;
    if (!edgeIsSecret && lcaDepth < 4) {
      for (let d = lcaDepth + 1; d < CALL_BRIDGE_LEVELS; d += 1) {
        influencePermMilli = Math.trunc((influencePermMilli * boxCausalPerm[leafPath[sBase + d]]) / FIXED_SCALE);
        influencePermMilli = Math.trunc((influencePermMilli * boxCausalPerm[leafPath[tBase + d]]) / FIXED_SCALE);
        if (influencePermMilli === 0) break;
      }
      influencePermMilli = Math.trunc((influencePermMilli * membranePerm) / FIXED_SCALE);
    }

    mainAcc.totalAccountedEdges += 1;
    for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
      if (d <= lcaDepth) {
        mainAcc.levelInternal[d] += 1;
        mainAcc.boxInternal[leafPath[sBase + d]] += 1;
      } else {
        mainAcc.levelCrossing[d] += 1;
      }
    }
    if (lcaDepth < 4) {
      const lcaLv = lcaDepth as CallBridgeLcaLevel;
      const lcaBoxNum = leafPath[sBase + lcaDepth];
      const srcChildNum = leafPath[sBase + lcaDepth + 1];
      const tgtChildNum = leafPath[tBase + lcaDepth + 1];
      mainAcc.levelLcaBridges[lcaDepth] += 1;
      mainAcc.boxLcaBridges[lcaBoxNum] += 1;
      mainAcc.boxOut[srcChildNum] += 1;
      mainAcc.boxIn[tgtChildNum] += 1;
      recordBridgeEdgeSoa(
        mainAcc,
        numBoxes,
        lcaLv,
        lcaBoxNum,
        srcChildNum,
        tgtChildNum,
        srcIdx,
        tgtIdx,
        crossingKind,
        edgeIsSecret,
        effectiveSecrecy,
        influencePermMilli,
        edge.configGuards,
      );
    }

    if (visAcc && !edgeIsSecret) {
      visAcc.totalAccountedEdges += 1;
      for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
        if (d <= lcaDepth) {
          visAcc.levelInternal[d] += 1;
          visAcc.boxInternal[leafPath[sBase + d]] += 1;
        } else {
          visAcc.levelCrossing[d] += 1;
        }
      }
      if (lcaDepth < 4) {
        const lcaLv = lcaDepth as CallBridgeLcaLevel;
        const lcaBoxNum = leafPath[sBase + lcaDepth];
        const srcChildNum = leafPath[sBase + lcaDepth + 1];
        const tgtChildNum = leafPath[tBase + lcaDepth + 1];
        visAcc.levelLcaBridges[lcaDepth] += 1;
        visAcc.boxLcaBridges[lcaBoxNum] += 1;
        visAcc.boxOut[srcChildNum] += 1;
        visAcc.boxIn[tgtChildNum] += 1;
        recordBridgeEdgeSoa(
          visAcc,
          numBoxes,
          lcaLv,
          lcaBoxNum,
          srcChildNum,
          tgtChildNum,
          srcIdx,
          tgtIdx,
          crossingKind,
          false,
          effectiveSecrecy,
          influencePermMilli,
          edge.configGuards,
        );
      }
    }
  };

  if (typeof edgesOrForEach === 'function') {
    edgesOrForEach(processEdge);
  } else {
    for (let i = 0; i < edgesOrForEach.length; i += 1) {
      processEdge(edgesOrForEach[i]);
    }
  }

  // Release leaf lookup structures & per-edge buffers before materializing final output arrays.
  leafNuidToIdx.clear();
  leafSubId.length = 0;
  leafSymName.length = 0;
  leafFilePath.length = 0;
  leafPath = new Int32Array(0);
  leafFlags = new Uint8Array(0);
  boxSecrecyPerm = new Int16Array(0);
  boxCausalPerm = new Int16Array(0);

  const fullResult = finalizeSoaAcc(
    rootId,
    numBoxes,
    boxIdStr,
    boxLevel,
    boxParent,
    boxFlags,
    mainAcc,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    ambiguousExternalCalls,
    leakTripwires,
    declaredUnresolvedOpsCalls,
    strictConservation,
    maxBridgeLevel,
    omitLeafBoxRollups,
  );

  if (!visAcc) {
    return fullResult;
  }

  const visibleProjection = finalizeSoaAcc(
    rootId,
    numBoxes,
    boxIdStr,
    boxLevel,
    boxParent,
    boxFlags,
    visAcc,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    ambiguousExternalCalls,
    visLeakTripwires,
    visDeclaredUnresolvedOpsCalls,
    strictConservation,
    maxBridgeLevel,
    omitLeafBoxRollups,
  );

  return {
    ...fullResult,
    visibleProjection,
  };
}

/**
 * Projects a call-bridge rollup for a Heimdall observer role.
 * Non-creator roles receive strictly non-secret counts, bridges, tripwires, and ops calls,
 * preserving full conservation without leaking sealed activity.
 */
export function projectCallBridgeRollupForRole(
  rollup: CallBridgeRollupResult,
  role: ObserverRole,
): CallBridgeRollupResult {
  if (role === 'creator') {
    return rollup;
  }
  if (rollup.visibleProjection) {
    return rollup.visibleProjection;
  }
  const hasSecret =
    rollup.bridges.some((b) => b.secretEdgeCount > 0) ||
    rollup.leakTripwires.some((t) => t.isSecret) ||
    rollup.declaredUnresolvedOpsCalls.some((o) => o.isSecret);
  if (!hasSecret) return rollup;
  throw new Error(
    'CallBridgeRollupResult missing visibleProjection required for non-creator Heimdall masking',
  );
}
