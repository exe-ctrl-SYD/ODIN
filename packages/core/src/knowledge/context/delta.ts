// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/knowledge/context/delta.ts | @lang: typescript | @theory: Pure @RUNE_CONTEXT 1 Delta Reconstruction
// @intent: Apply an opt-in Delta packet (with endpoint stubs) onto a base full Context document so the result matches target Context(r2) byte-for-byte.

import { compareCodeUnit } from '../../kernel/fixedMath';
import type {
  LoreContextDocument,
  LoreContextEdge,
  LoreContextNode,
  RuneDeltaEndpointStub,
  RunePacketMeta,
  RunePacketPassageItem,
} from './types';

function readPassageList(doc: LoreContextDocument): RunePacketPassageItem[] {
  const raw = doc.packetPayload?.passages;
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is RunePacketPassageItem => (
    typeof p === 'object' && p !== null && typeof (p as RunePacketPassageItem).passageId === 'string'
  )).map((p) => ({
    passageId: p.passageId,
    sourceEnd: p.sourceEnd ?? null,
    sourceStart: p.sourceStart ?? null,
    sourceTitle: p.sourceTitle ?? null,
    text: String(p.text ?? ''),
  }));
}

/**
 * Pure reconstruction of Context(r2) from Context(r1) + Delta(r1 -> r2).
 * Unchanged nodes referenced only as endpoint stubs in the delta keep their full r1 node records.
 */
export function applyRuneContextDelta(
  baseDoc: LoreContextDocument,
  deltaDoc: LoreContextDocument,
): LoreContextDocument {
  const baseMeta = baseDoc.packetMeta;
  const deltaMeta = deltaDoc.packetMeta;
  const payload = deltaDoc.packetPayload;

  if (!deltaMeta || deltaMeta.deliveryMode !== 'delta' || !payload) {
    throw new Error('applyRuneContextDelta requires a valid delta packet with @PACKET_META and @PACKET_PAYLOAD.');
  }
  if (baseMeta && deltaMeta.fromRevision !== baseMeta.contextRevision) {
    throw new Error(
      `Delta revision mismatch: delta expects ${deltaMeta.fromRevision}, base has ${baseMeta.contextRevision}.`,
    );
  }

  const stubs = (Array.isArray(payload.endpointStubs) ? payload.endpointStubs : []) as RuneDeltaEndpointStub[];
  const stubIds = new Set(stubs.map((s) => s.id));
  const removedNodeIds = new Set(
    (Array.isArray(payload.removedNodeIds) ? payload.removedNodeIds : []) as string[],
  );
  const removedEdgeIds = new Set(
    (Array.isArray(payload.removedEdgeIds) ? payload.removedEdgeIds : []) as string[],
  );

  // Start from base nodes, drop removed
  const nodeMap = new Map<string, LoreContextNode>();
  for (const node of baseDoc.nodes) {
    if (!removedNodeIds.has(node.id)) {
      nodeMap.set(node.id, node);
    }
  }
  // Upsert non-stub delta nodes (and object entries in payload added/updated nodes for backwards compatibility)
  for (const node of deltaDoc.nodes) {
    if (stubIds.has(node.id)) continue;
    nodeMap.set(node.id, node);
  }
  const addedNodes = Array.isArray(payload.addedNodes) ? payload.addedNodes : [];
  const updatedNodes = Array.isArray(payload.updatedNodes) ? payload.updatedNodes : [];
  for (const entry of addedNodes) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry) && typeof (entry as LoreContextNode).id === 'string') {
      const node = entry as LoreContextNode;
      if (!stubIds.has(node.id)) nodeMap.set(node.id, node);
    }
  }
  for (const entry of updatedNodes) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry) && typeof (entry as LoreContextNode).id === 'string') {
      const node = entry as LoreContextNode;
      if (!stubIds.has(node.id)) nodeMap.set(node.id, node);
    }
  }

  const nextNodes = Array.from(nodeMap.values()).sort((a, b) => compareCodeUnit(a.id, b.id));
  const validNodeIds = new Set(nextNodes.map((n) => n.id));

  // Edges: start from base, drop removed, upsert added, filter dangling
  const edgeMap = new Map<string, LoreContextEdge>();
  for (const edge of baseDoc.edges) {
    if (!removedEdgeIds.has(edge.id)) {
      edgeMap.set(edge.id, edge);
    }
  }
  for (const edge of deltaDoc.edges) {
    edgeMap.set(edge.id, edge);
  }
  const addedEdges = Array.isArray(payload.addedEdges) ? payload.addedEdges : [];
  for (const entry of addedEdges) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry) && typeof (entry as LoreContextEdge).id === 'string') {
      const edge = entry as LoreContextEdge;
      edgeMap.set(edge.id, edge);
    }
  }
  const nextEdges = Array.from(edgeMap.values())
    .filter((e) => validNodeIds.has(e.source) && validNodeIds.has(e.target))
    .sort((a, b) => compareCodeUnit(a.id, b.id));

  // Passages: if delta omits all passage diff fields, preserve baseDoc passages verbatim
  const hasPassageDiff =
    Array.isArray(payload.addedPassages) ||
    Array.isArray(payload.updatedPassages) ||
    Array.isArray(payload.removedPassageIds) ||
    Array.isArray(payload.passageOrder);
  let nextPassages: RunePacketPassageItem[];
  if (!hasPassageDiff) {
    nextPassages = readPassageList(baseDoc);
  } else {
    const removedPassageIds = new Set(
      (Array.isArray(payload.removedPassageIds) ? payload.removedPassageIds : []) as string[],
    );
    const passageMap = new Map<string, RunePacketPassageItem>();
    for (const p of readPassageList(baseDoc)) {
      if (!removedPassageIds.has(p.passageId)) {
        passageMap.set(p.passageId, p);
      }
    }
    for (const p of ((Array.isArray(payload.addedPassages) ? payload.addedPassages : []) as RunePacketPassageItem[])) {
      passageMap.set(p.passageId, {
        passageId: p.passageId,
        sourceEnd: p.sourceEnd ?? null,
        sourceStart: p.sourceStart ?? null,
        sourceTitle: p.sourceTitle ?? null,
        text: String(p.text ?? ''),
      });
    }
    for (const p of ((Array.isArray(payload.updatedPassages) ? payload.updatedPassages : []) as RunePacketPassageItem[])) {
      passageMap.set(p.passageId, {
        passageId: p.passageId,
        sourceEnd: p.sourceEnd ?? null,
        sourceStart: p.sourceStart ?? null,
        sourceTitle: p.sourceTitle ?? null,
        text: String(p.text ?? ''),
      });
    }
    const order = Array.isArray(payload.passageOrder) ? (payload.passageOrder as string[]) : null;
    nextPassages = order
      ? order.map((id) => passageMap.get(id)).filter((p): p is RunePacketPassageItem => p !== undefined)
      : Array.from(passageMap.values());
  }

  const nextPayload: Record<string, unknown> = {
    passages: nextPassages.map((p) => ({
      passageId: p.passageId,
      sourceEnd: p.sourceEnd ?? null,
      sourceStart: p.sourceStart,
      sourceTitle: p.sourceTitle,
      text: p.text,
    })),
  };
  if (typeof payload.query === 'string' && payload.query) nextPayload.query = payload.query;
  if (typeof payload.focalTitle === 'string' && payload.focalTitle) nextPayload.focalTitle = payload.focalTitle;
  if (typeof payload.note === 'string' && payload.note) nextPayload.note = payload.note;

  const targetMetaRaw = payload.targetMeta as RunePacketMeta | undefined;
  const targetTokensOut =
    typeof payload.targetTokensOut === 'number' && Number.isInteger(payload.targetTokensOut) && payload.targetTokensOut >= 0
      ? payload.targetTokensOut
      : targetMetaRaw?.tokensOut ?? deltaMeta.tokensOut;
  const targetTruncated =
    typeof payload.targetTruncated === 'boolean'
      ? payload.targetTruncated
      : Boolean(targetMetaRaw?.truncated);
  if (targetTruncated) {
    nextPayload.truncationNotice = `clipped to maxTokens=${targetMetaRaw?.maxTokens ?? deltaMeta.maxTokens}`;
  }

  const toRevision = deltaMeta.toRevision ?? deltaMeta.contextRevision;
  const snapshotHash = String(payload.snapshotHash ?? deltaMeta.contentHash);
  const nextMeta: RunePacketMeta = targetMetaRaw
    ? {
        ...targetMetaRaw,
        deliveryMode: 'full',
        contextRevision: toRevision,
        contentHash: snapshotHash,
        canonMutationAllowed: false,
      }
    : {
        ...deltaMeta,
        deliveryMode: 'full',
        contextRevision: toRevision,
        contentHash: snapshotHash,
        canonMutationAllowed: false,
        sourceIds: [...new Set(nextPassages.map((p) => p.passageId))].sort(compareCodeUnit),
        tokensOut: targetTokensOut,
        estimatedTokens: targetTokensOut,
        truncated: targetTruncated,
      };
  delete (nextMeta as { fromRevision?: number }).fromRevision;
  delete (nextMeta as { toRevision?: number }).toRevision;

  return {
    version: baseDoc.version,
    nodes: nextNodes,
    edges: nextEdges,
    simulationState: baseDoc.simulationState,
    activeEvent: baseDoc.activeEvent,
    memoryReferences: baseDoc.memoryReferences,
    packetMeta: nextMeta,
    packetPayload: nextPayload,
  };
}
