// @target: /packages/core/src/cognition/callBridges.ts [new file] | @lang: typescript | @theory: Hierarchical LCA Edge Rollup, Conservation Laws & Configuration Null Model
// @intent: Pure CPU-first, integer-milli 5-level LCA call-bridge rollup engine (root/subsystem/folder/file/symbol) with conservation auditing, port-vs-leak tripwires, min-secrecy/multiplicative-influence permeability, null-model ranking, and Heimdall role projection.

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
  readonly portsBySubsystem?: ReadonlyMap<string, SubsystemPortManifest> | Readonly<Record<string, SubsystemPortManifest>>;
  readonly boundaryTable?: NodeBoundaryTable;
  readonly boxBoundaries?: ReadonlyMap<string, CoreNodeBoundary> | Readonly<Record<string, CoreNodeBoundary>>;
  readonly strictConservation?: boolean;
  readonly includeVisibleProjection?: boolean;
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
  let s = String(raw ?? '').replace(/\\/g, '/');
  while (s.startsWith('./')) s = s.slice(2);
  while (s.startsWith('/')) s = s.slice(1);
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

interface BridgeAcc {
  lcaLevel: CallBridgeLcaLevel;
  lcaBoxIdNum: number;
  srcBoxIdNum: number;
  tgtBoxIdNum: number;
  pairKey: string;
  edgeCount: number;
  callerIds: Set<number>;
  calleeIds: Set<number>;
  portCrossingCount: number;
  leakCount: number;
  internalCrossingCount: number;
  secretEdgeCount: number;
  minSecrecyPermMilli: number;
  minInfluencePermMilli: number;
  configGuards: Set<string> | null;
}

interface BoxMeta {
  idNum: number;
  boxId: string;
  level: CallBridgeLevel;
  parentIdNum: number;
  isMembrane: boolean;
  secrecyPermMilli: number;
  causalPermMilli: number;
}

interface LeafMeta {
  leafIdx: number;
  nuid: string;
  symbolName: string;
  filePath: string;
  subsystemId: string;
  isStatic: boolean;
  isExported: boolean;
  isOpsTable: boolean;
  path: readonly [number, number, number, number, number];
}

function finalizeLevelAndBridges(
  rootId: string,
  boxes: readonly BoxMeta[],
  levelInternal: readonly number[],
  levelCrossing: readonly number[],
  levelLcaBridgeEdges: readonly number[],
  boxInternalEdges: readonly number[],
  boxLcaBridgeEdges: readonly number[],
  boxOutEdges: readonly number[],
  boxInEdges: readonly number[],
  bridgeAccs: ReadonlyMap<string, BridgeAcc>,
  totalAccountedEdges: number,
  staticCrossFileIgnored: number,
  unresolvedEndpointsIgnored: number,
  leakTripwires: readonly CallBridgeLeakTripwire[],
  declaredUnresolvedOpsCalls: readonly CallBridgeOpsUnresolvedRecord[],
  strictConservation: boolean,
): CallBridgeRollupResult {
  const levelStats: CallBridgeLevelStats[] = [];
  for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
    levelStats.push({
      level: d as CallBridgeLevel,
      internalEdges: levelInternal[d],
      crossingEdges: levelCrossing[d],
      lcaBridgeEdges: levelLcaBridgeEdges[d],
      totalEdges: levelInternal[d] + levelCrossing[d],
    });
  }

  const boxRollups: CallBridgeBoxRollup[] = new Array(boxes.length);
  for (let i = 0; i < boxes.length; i += 1) {
    const bm = boxes[i];
    boxRollups[i] = {
      boxId: bm.boxId,
      level: bm.level,
      parentBoxId: bm.parentIdNum >= 0 ? boxes[bm.parentIdNum].boxId : null,
      isMembrane: bm.isMembrane,
      internalEdges: boxInternalEdges[i],
      lcaBridgeEdges: boxLcaBridgeEdges[i],
      outEdges: boxOutEdges[i],
      inEdges: boxInEdges[i],
    };
  }
  boxRollups.sort(
    (a, b) => a.level - b.level || compareCodeUnit(a.boxId, b.boxId),
  );

  const bridges: CallBridgeRecord[] = [];
  for (const acc of bridgeAccs.values()) {
    const eLevel = levelLcaBridgeEdges[acc.lcaLevel];
    const outA = boxOutEdges[acc.srcBoxIdNum];
    const inB = boxInEdges[acc.tgtBoxIdNum];
    const obs = acc.edgeCount;
    const denom = Math.max(1, outA * inB);
    const expectedMilli = Math.trunc((outA * inB * FIXED_SCALE) / Math.max(1, eLevel));
    const liftMilli = Math.trunc((obs * eLevel * FIXED_SCALE) / denom);
    const distinctCallers = acc.callerIds.size;
    const distinctBoostMilli = FIXED_SCALE + Math.min(FIXED_SCALE, integerLog2(distinctCallers) * 200);
    const rankScoreMilli = Math.trunc((liftMilli * distinctBoostMilli) / FIXED_SCALE);
    const sortedGuards = acc.configGuards
      ? Array.from(acc.configGuards).sort(compareCodeUnit)
      : [];

    bridges.push({
      lcaLevel: acc.lcaLevel,
      lcaBoxId: boxes[acc.lcaBoxIdNum].boxId,
      sourceBoxId: boxes[acc.srcBoxIdNum].boxId,
      targetBoxId: boxes[acc.tgtBoxIdNum].boxId,
      pairKey: acc.pairKey,
      edgeCount: obs,
      distinctCallers,
      distinctCallees: acc.calleeIds.size,
      portCrossingCount: acc.portCrossingCount,
      leakCount: acc.leakCount,
      internalCrossingCount: acc.internalCrossingCount,
      secretEdgeCount: acc.secretEdgeCount,
      minSecrecyPermMilli: acc.minSecrecyPermMilli,
      influencePermMilli: acc.minInfluencePermMilli,
      configGuards: sortedGuards,
      expectedMilli,
      liftMilli,
      rankScoreMilli,
      isSecretOnly: acc.secretEdgeCount === obs,
    });
  }

  bridges.sort(
    (a, b) =>
      b.rankScoreMilli - a.rankScoreMilli ||
      b.liftMilli - a.liftMilli ||
      b.distinctCallers - a.distinctCallers ||
      b.edgeCount - a.edgeCount ||
      compareCodeUnit(a.pairKey, b.pairKey),
  );

  const result: CallBridgeRollupResult = {
    rootId,
    totalAccountedEdges,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    levelStats,
    boxRollups,
    bridges,
    leakTripwires,
    declaredUnresolvedOpsCalls,
    conservationOk: true,
  };

  if (strictConservation) {
    auditCallBridgeConservation(result);
  }
  return result;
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
 * Single-pass O(E * 5) LCA call-bridge rollup across the 5-level Box & Lid hierarchy:
 * L0 root -> L1 subsystem -> L2 folder -> L3 file -> L4 symbol.
 */
export function computeCallBridgeRollup(
  nodes: readonly CallBridgeNodeInput[],
  edgesOrForEach:
    | readonly LeafCallEdgeInput[]
    | ((visitor: (edge: LeafCallEdgeInput) => void) => void),
  options: CallBridgeRollupOptions = {},
): CallBridgeRollupResult {
  const rootId = options.rootId ?? DEFAULT_CALL_BRIDGE_ROOT_ID;
  const strictConservation = options.strictConservation !== false;
  const includeVisibleProjection = options.includeVisibleProjection !== false;
  const portsMap = compilePorts(options.portsBySubsystem);
  const boundaryTable = options.boundaryTable;
  const boxBoundaries = options.boxBoundaries;

  const boxes: BoxMeta[] = [];
  const boxIdToNum = new Map<string, number>();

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
    const secrecyPermMilli = sealed ? 0 : clampMilli(bnd.epistemicPermMilli, FIXED_SCALE);
    const causalPermMilli = sealed ? 0 : clampMilli(bnd.causalPermMilli, FIXED_SCALE);
    return { secrecyPermMilli, causalPermMilli };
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
      if (explicitBoundary || boundaryNodeId !== undefined) {
        const p = readPermsForBox(boxId, explicitBoundary, boundaryNodeId);
        const bm = boxes[existing];
        if (p.secrecyPermMilli < bm.secrecyPermMilli) bm.secrecyPermMilli = p.secrecyPermMilli;
        if (p.causalPermMilli < bm.causalPermMilli) bm.causalPermMilli = p.causalPermMilli;
      }
      if (isMembrane) boxes[existing].isMembrane = true;
      return existing;
    }
    const idNum = boxes.length;
    const p = readPermsForBox(boxId, explicitBoundary, boundaryNodeId);
    boxes.push({
      idNum,
      boxId,
      level,
      parentIdNum,
      isMembrane,
      secrecyPermMilli: p.secrecyPermMilli,
      causalPermMilli: p.causalPermMilli,
    });
    boxIdToNum.set(boxId, idNum);
    return idNum;
  };

  const leafByNuid = new Map<string, LeafMeta>();
  let leafCounter = 0;

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node || !node.nuid || leafByNuid.has(node.nuid)) continue;
    const normFile = normalizePosixPath(node.filePath);
    const folderPath = node.folderPath ? normalizePosixPath(node.folderPath) : parentFolderOf(normFile);
    const pathIsMembrane = isSharedMembranePath(normFile);
    const explicitPort = portsMap.get(node.subsystemId);
    const effectiveSubId =
      pathIsMembrane && explicitPort?.isMembrane !== false
        ? SHARED_MEMBRANE_SUBSYSTEM_ID
        : node.subsystemId;
    const subIsMembrane =
      Boolean(portsMap.get(effectiveSubId)?.isMembrane) ||
      effectiveSubId === SHARED_MEMBRANE_SUBSYSTEM_ID ||
      pathIsMembrane;

    const rId = node.rootId ?? rootId;
    const b0 = internBox(`L0:${rId}`, 0, -1, false, undefined, undefined);
    const b1 = internBox(`L1:${effectiveSubId}`, 1, b0, subIsMembrane, undefined, undefined);
    const b2 = internBox(`L2:${effectiveSubId}:${folderPath}`, 2, b1, subIsMembrane, undefined, undefined);
    const b3 = internBox(`L3:${effectiveSubId}:${normFile}`, 3, b2, subIsMembrane, undefined, undefined);
    const b4 = internBox(
      `L4:${node.nuid}`,
      4,
      b3,
      subIsMembrane,
      node.boundary,
      node.boundaryNodeId,
    );

    leafByNuid.set(node.nuid, {
      leafIdx: leafCounter,
      nuid: node.nuid,
      symbolName: node.symbolName,
      filePath: normFile,
      subsystemId: effectiveSubId,
      isStatic: Boolean(node.isStatic),
      isExported: node.isExported !== false,
      isOpsTable: Boolean(node.isOpsTable),
      path: [b0, b1, b2, b3, b4],
    });
    leafCounter += 1;
  }

  // Also ensure declared box-level boundary entries for boxes created above are applied
  if (boxBoundaries) {
    for (let i = 0; i < boxes.length; i += 1) {
      const bm = boxes[i];
      const bnd = lookupRecordOrMap(boxBoundaries, bm.boxId);
      if (bnd) {
        const p = readPermsForBox(bm.boxId, bnd, undefined);
        if (p.secrecyPermMilli < bm.secrecyPermMilli) bm.secrecyPermMilli = p.secrecyPermMilli;
        if (p.causalPermMilli < bm.causalPermMilli) bm.causalPermMilli = p.causalPermMilli;
      }
    }
  }

  const numBoxes = boxes.length;
  const levelInternal = [0, 0, 0, 0, 0];
  const levelCrossing = [0, 0, 0, 0, 0];
  const levelLcaBridgeEdges = [0, 0, 0, 0, 0];
  const boxInternalEdges = new Int32Array(numBoxes);
  const boxLcaBridgeEdges = new Int32Array(numBoxes);
  const boxOutEdges = new Int32Array(numBoxes);
  const boxInEdges = new Int32Array(numBoxes);
  const bridgeAccs = new Map<string, BridgeAcc>();

  const visLevelInternal = includeVisibleProjection ? [0, 0, 0, 0, 0] : null;
  const visLevelCrossing = includeVisibleProjection ? [0, 0, 0, 0, 0] : null;
  const visLevelLcaBridgeEdges = includeVisibleProjection ? [0, 0, 0, 0, 0] : null;
  const visBoxInternalEdges = includeVisibleProjection ? new Int32Array(numBoxes) : null;
  const visBoxLcaBridgeEdges = includeVisibleProjection ? new Int32Array(numBoxes) : null;
  const visBoxOutEdges = includeVisibleProjection ? new Int32Array(numBoxes) : null;
  const visBoxInEdges = includeVisibleProjection ? new Int32Array(numBoxes) : null;
  const visBridgeAccs = includeVisibleProjection ? new Map<string, BridgeAcc>() : null;

  const leakTripwires: CallBridgeLeakTripwire[] = [];
  const visLeakTripwires: CallBridgeLeakTripwire[] = [];
  const declaredUnresolvedOpsCalls: CallBridgeOpsUnresolvedRecord[] = [];
  const visDeclaredUnresolvedOpsCalls: CallBridgeOpsUnresolvedRecord[] = [];

  let totalAccountedEdges = 0;
  let visTotalAccountedEdges = 0;
  let staticCrossFileIgnored = 0;
  let unresolvedEndpointsIgnored = 0;

  const recordInBridgeMap = (
    map: Map<string, BridgeAcc>,
    lcaLevel: CallBridgeLcaLevel,
    lcaBoxNum: number,
    srcBoxNum: number,
    tgtBoxNum: number,
    srcLeafIdx: number,
    tgtLeafIdx: number,
    crossingKind: 'port_crossing' | 'leak' | 'internal_crossing',
    isSecret: boolean,
    secrecyPerm: number,
    influencePerm: number,
    configGuards: readonly string[] | undefined,
  ): void => {
    const pairKey = `${boxes[lcaBoxNum].boxId}|${boxes[srcBoxNum].boxId}|${boxes[tgtBoxNum].boxId}`;
    let acc = map.get(pairKey);
    if (!acc) {
      acc = {
        lcaLevel,
        lcaBoxIdNum: lcaBoxNum,
        srcBoxIdNum: srcBoxNum,
        tgtBoxIdNum: tgtBoxNum,
        pairKey,
        edgeCount: 0,
        callerIds: new Set<number>(),
        calleeIds: new Set<number>(),
        portCrossingCount: 0,
        leakCount: 0,
        internalCrossingCount: 0,
        secretEdgeCount: 0,
        minSecrecyPermMilli: FIXED_SCALE,
        minInfluencePermMilli: FIXED_SCALE,
        configGuards: null,
      };
      map.set(pairKey, acc);
    }
    acc.edgeCount += 1;
    acc.callerIds.add(srcLeafIdx);
    acc.calleeIds.add(tgtLeafIdx);
    if (crossingKind === 'port_crossing') acc.portCrossingCount += 1;
    else if (crossingKind === 'leak') acc.leakCount += 1;
    else acc.internalCrossingCount += 1;
    if (isSecret) acc.secretEdgeCount += 1;
    if (secrecyPerm < acc.minSecrecyPermMilli) acc.minSecrecyPermMilli = secrecyPerm;
    if (influencePerm < acc.minInfluencePermMilli) acc.minInfluencePermMilli = influencePerm;
    if (configGuards && configGuards.length > 0) {
      if (!acc.configGuards) acc.configGuards = new Set<string>();
      for (let g = 0; g < configGuards.length; g += 1) {
        if (acc.configGuards.size < 16) acc.configGuards.add(configGuards[g]);
      }
    }
  };

  const processEdge = (edge: LeafCallEdgeInput): void => {
    if (!edge) return;
    if (edge.opsDeclaredUnresolved) {
      const srcLeaf = leafByNuid.get(edge.sourceNuid);
      const isSec =
        Boolean(edge.isSecret) ||
        (srcLeaf !== undefined &&
          srcLeaf.path.some((id) => boxes[id].secrecyPermMilli === 0));
      const rec: CallBridgeOpsUnresolvedRecord = {
        sourceNuid: edge.sourceNuid,
        sourceSymbol: srcLeaf?.symbolName ?? edge.sourceNuid,
        sourceFile: srcLeaf?.filePath ?? '',
        sourceSubsystem: srcLeaf?.subsystemId ?? '',
        opsSlot: edge.opsSlot ?? 'ops',
        configGuards: edge.configGuards ? [...edge.configGuards].sort(compareCodeUnit) : [],
        isSecret: isSec,
      };
      declaredUnresolvedOpsCalls.push(rec);
      if (includeVisibleProjection && !isSec) visDeclaredUnresolvedOpsCalls.push(rec);
      return;
    }

    const src = leafByNuid.get(edge.sourceNuid);
    const tgt = leafByNuid.get(edge.targetNuid);
    if (!src || !tgt) {
      unresolvedEndpointsIgnored += 1;
      return;
    }

    const srcPath = src.path;
    const tgtPath = tgt.path;

    // Never form cross-file/cross-subsystem bridges onto a file-local static symbol.
    if (tgt.isStatic && srcPath[3] !== tgtPath[3]) {
      staticCrossFileIgnored += 1;
      return;
    }

    // Find lowest common ancestor depth in 5 integer comparisons.
    let lcaDepth = 0;
    for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
      if (srcPath[d] === tgtPath[d]) lcaDepth = d;
      else break;
    }

    // Minimum secrecy/TBD permeability along both legs from LCA to leaves (seal wins).
    let pathSecrecyPermMilli = boxes[srcPath[lcaDepth]].secrecyPermMilli;
    for (let d = lcaDepth + 1; d < CALL_BRIDGE_LEVELS; d += 1) {
      const sp = boxes[srcPath[d]].secrecyPermMilli;
      if (sp < pathSecrecyPermMilli) pathSecrecyPermMilli = sp;
      const tp = boxes[tgtPath[d]].secrecyPermMilli;
      if (tp < pathSecrecyPermMilli) pathSecrecyPermMilli = tp;
    }
    const edgeIsSecret = Boolean(edge.isSecret) || pathSecrecyPermMilli === 0;
    const effectiveSecrecy = edgeIsSecret ? 0 : pathSecrecyPermMilli;

    // Classify cross-box crossing at LCA.
    let crossingKind: 'port_crossing' | 'leak' | 'internal_crossing' = 'internal_crossing';
    let membranePerm: number = INTERNAL_CROSSING_PERM_MILLI;
    if (lcaDepth === 0) {
      const tgtSubBox = boxes[tgtPath[1]];
      const tgtPorts = portsMap.get(tgt.subsystemId);
      const isDeclaredPort =
        tgtSubBox.isMembrane ||
        Boolean(tgtPorts?.isMembrane) ||
        Boolean(tgtPorts?.symbols.has(tgt.symbolName));
      if (isDeclaredPort) {
        crossingKind = 'port_crossing';
        membranePerm = PORT_CROSSING_PERM_MILLI;
      } else {
        crossingKind = 'leak';
        membranePerm = LEAK_CROSSING_PERM_MILLI;
        const tw: CallBridgeLeakTripwire = {
          sourceNuid: src.nuid,
          targetNuid: tgt.nuid,
          sourceSymbol: src.symbolName,
          targetSymbol: tgt.symbolName,
          sourceSubsystem: src.subsystemId,
          targetSubsystem: tgt.subsystemId,
          lcaBoxId: boxes[srcPath[0]].boxId,
          configGuards: edge.configGuards ? [...edge.configGuards].sort(compareCodeUnit) : [],
          isSecret: edgeIsSecret,
        };
        leakTripwires.push(tw);
        if (includeVisibleProjection && !edgeIsSecret) visLeakTripwires.push(tw);
      }
    }

    // Multiplicative influence permeability along crossed boxes * membrane factor.
    let influencePermMilli = edgeIsSecret ? 0 : FIXED_SCALE;
    if (!edgeIsSecret && lcaDepth < 4) {
      for (let d = lcaDepth + 1; d < CALL_BRIDGE_LEVELS; d += 1) {
        influencePermMilli = Math.trunc((influencePermMilli * boxes[srcPath[d]].causalPermMilli) / FIXED_SCALE);
        influencePermMilli = Math.trunc((influencePermMilli * boxes[tgtPath[d]].causalPermMilli) / FIXED_SCALE);
        if (influencePermMilli === 0) break;
      }
      influencePermMilli = Math.trunc((influencePermMilli * membranePerm) / FIXED_SCALE);
    }

    // Tally conservation counters.
    totalAccountedEdges += 1;
    for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
      if (d <= lcaDepth) {
        levelInternal[d] += 1;
        boxInternalEdges[srcPath[d]] += 1;
      } else {
        levelCrossing[d] += 1;
      }
    }
    if (lcaDepth < 4) {
      const lcaLv = lcaDepth as CallBridgeLcaLevel;
      const lcaBoxNum = srcPath[lcaDepth];
      const srcChildNum = srcPath[lcaDepth + 1];
      const tgtChildNum = tgtPath[lcaDepth + 1];
      levelLcaBridgeEdges[lcaDepth] += 1;
      boxLcaBridgeEdges[lcaBoxNum] += 1;
      boxOutEdges[srcChildNum] += 1;
      boxInEdges[tgtChildNum] += 1;
      recordInBridgeMap(
        bridgeAccs,
        lcaLv,
        lcaBoxNum,
        srcChildNum,
        tgtChildNum,
        src.leafIdx,
        tgt.leafIdx,
        crossingKind,
        edgeIsSecret,
        effectiveSecrecy,
        influencePermMilli,
        edge.configGuards,
      );
    }

    // Parallel non-secret projection (strictly excludes secret edges so no sealed counts leak).
    if (includeVisibleProjection && !edgeIsSecret) {
      visTotalAccountedEdges += 1;
      for (let d = 0; d < CALL_BRIDGE_LEVELS; d += 1) {
        if (d <= lcaDepth) {
          visLevelInternal![d] += 1;
          visBoxInternalEdges![srcPath[d]] += 1;
        } else {
          visLevelCrossing![d] += 1;
        }
      }
      if (lcaDepth < 4) {
        const lcaLv = lcaDepth as CallBridgeLcaLevel;
        const lcaBoxNum = srcPath[lcaDepth];
        const srcChildNum = srcPath[lcaDepth + 1];
        const tgtChildNum = tgtPath[lcaDepth + 1];
        visLevelLcaBridgeEdges![lcaDepth] += 1;
        visBoxLcaBridgeEdges![lcaBoxNum] += 1;
        visBoxOutEdges![srcChildNum] += 1;
        visBoxInEdges![tgtChildNum] += 1;
        recordInBridgeMap(
          visBridgeAccs!,
          lcaLv,
          lcaBoxNum,
          srcChildNum,
          tgtChildNum,
          src.leafIdx,
          tgt.leafIdx,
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

  const fullResult = finalizeLevelAndBridges(
    rootId,
    boxes,
    levelInternal,
    levelCrossing,
    levelLcaBridgeEdges,
    Array.from(boxInternalEdges),
    Array.from(boxLcaBridgeEdges),
    Array.from(boxOutEdges),
    Array.from(boxInEdges),
    bridgeAccs,
    totalAccountedEdges,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    leakTripwires,
    declaredUnresolvedOpsCalls,
    strictConservation,
  );

  if (!includeVisibleProjection) {
    return fullResult;
  }

  const visibleProjection = finalizeLevelAndBridges(
    rootId,
    boxes,
    visLevelInternal!,
    visLevelCrossing!,
    visLevelLcaBridgeEdges!,
    Array.from(visBoxInternalEdges!),
    Array.from(visBoxLcaBridgeEdges!),
    Array.from(visBoxOutEdges!),
    Array.from(visBoxInEdges!),
    visBridgeAccs!,
    visTotalAccountedEdges,
    staticCrossFileIgnored,
    unresolvedEndpointsIgnored,
    visLeakTripwires,
    visDeclaredUnresolvedOpsCalls,
    strictConservation,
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
