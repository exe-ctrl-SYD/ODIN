// @target: /packages/core/src/cognition/graphInfluence.ts [new file] | @lang: typescript | @theory: Spectral Graph Theory & Data-Oriented Design
// @intent: Provide Compressed Sparse Row (CSR) graph storage and zero-allocation multi-channel Int32Array Influence Maps for TBD uncertainty, causal risk, and attention diffusion.

import { FIXED_SCALE, saturateInt32 } from '../kernel/fixedMath';
import type { DirectedGraphIndex } from '../knowledge/huginn/graphWalkEngine';
import type { CoreWorldState } from '../persistence/store';

export interface CsrGraph {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly idToNode: string[];
  readonly nodeToId: Map<string, number>;
  readonly rowOffsets: Int32Array;
  readonly colIndices: Int32Array;
  readonly edgeWeightsMilli: Int32Array;
}

export interface GraphInfluenceFieldSet {
  readonly nodeCount: number;
  readonly channels: Map<string, Int32Array>;
  readonly channelSinks: Map<string, number>;
  scratch: Int32Array;
}

export const DEFAULT_INFLUENCE_CHANNELS = [
  'tbd_uncertainty',
  'causal_risk',
  'salience_attention',
] as const;

/**
 * Two-pass CSR builder directly from raw integer edge arrays (minimal memory overhead).
 */
export function buildCsrFromEdgeList(
  nodeCount: number,
  edgeSources: Int32Array,
  edgeTargets: Int32Array,
  edgeWeightsMilli?: Int32Array,
  idToNode?: string[],
): CsrGraph {
  const n = Math.max(0, Math.trunc(nodeCount));
  const m = Math.min(edgeSources.length, edgeTargets.length);
  const rowOffsets = new Int32Array(n + 1);

  let validEdges = 0;
  for (let e = 0; e < m; e += 1) {
    const u = edgeSources[e];
    const v = edgeTargets[e];
    if (u >= 0 && u < n && v >= 0 && v < n) {
      rowOffsets[u + 1] += 1;
      validEdges += 1;
    }
  }

  for (let i = 1; i <= n; i += 1) {
    rowOffsets[i] += rowOffsets[i - 1];
  }

  const colIndices = new Int32Array(validEdges);
  const weights = new Int32Array(validEdges);
  const writePos = new Int32Array(rowOffsets);

  for (let e = 0; e < m; e += 1) {
    const u = edgeSources[e];
    const v = edgeTargets[e];
    if (u >= 0 && u < n && v >= 0 && v < n) {
      const pos = writePos[u];
      writePos[u] = pos + 1;
      colIndices[pos] = v;
      weights[pos] = edgeWeightsMilli ? edgeWeightsMilli[e] : FIXED_SCALE;
    }
  }

  const labels = idToNode ?? [];
  const nodeToId = new Map<string, number>();
  for (let i = 0; i < labels.length; i += 1) {
    nodeToId.set(labels[i], i);
  }

  return {
    nodeCount: n,
    edgeCount: validEdges,
    idToNode: labels,
    nodeToId,
    rowOffsets,
    colIndices,
    edgeWeightsMilli: weights,
  };
}

export function buildCsrFromWorld(world: CoreWorldState): CsrGraph {
  const idToNode: string[] = [];
  const nodeToId = new Map<string, number>();

  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    if (!nodeToId.has(card.nuid)) {
      nodeToId.set(card.nuid, idToNode.length);
      idToNode.push(card.nuid);
    }
  }
  for (const link of world.links) {
    if (!nodeToId.has(link.sourceNuid)) {
      nodeToId.set(link.sourceNuid, idToNode.length);
      idToNode.push(link.sourceNuid);
    }
    if (!nodeToId.has(link.targetNuid)) {
      nodeToId.set(link.targetNuid, idToNode.length);
      idToNode.push(link.targetNuid);
    }
  }

  const n = idToNode.length;
  const rowOffsets = new Int32Array(n + 1);
  let totalEdges = 0;

  for (const link of world.links) {
    const u = nodeToId.get(link.sourceNuid);
    const v = nodeToId.get(link.targetNuid);
    if (u === undefined || v === undefined) continue;
    const dir = link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
    if (dir === 'forward') {
      rowOffsets[u + 1] += 1;
      totalEdges += 1;
    } else if (dir === 'reverse') {
      rowOffsets[v + 1] += 1;
      totalEdges += 1;
    } else {
      rowOffsets[u + 1] += 1;
      rowOffsets[v + 1] += 1;
      totalEdges += 2;
    }
  }

  for (let i = 1; i <= n; i += 1) {
    rowOffsets[i] += rowOffsets[i - 1];
  }

  const colIndices = new Int32Array(totalEdges);
  const edgeWeightsMilli = new Int32Array(totalEdges);
  const writePos = new Int32Array(rowOffsets);

  for (const link of world.links) {
    const u = nodeToId.get(link.sourceNuid);
    const v = nodeToId.get(link.targetNuid);
    if (u === undefined || v === undefined) continue;
    const weight =
      typeof link.weightMilli === 'number' && Number.isFinite(link.weightMilli)
        ? Math.max(0, Math.trunc(link.weightMilli))
        : link.isSecret
          ? 700
          : FIXED_SCALE;
    const dir = link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
    if (dir === 'forward' || dir === 'bidirectional') {
      const pu = writePos[u];
      writePos[u] = pu + 1;
      colIndices[pu] = v;
      edgeWeightsMilli[pu] = weight;
    }
    if (dir === 'reverse' || dir === 'bidirectional') {
      const pv = writePos[v];
      writePos[v] = pv + 1;
      colIndices[pv] = u;
      edgeWeightsMilli[pv] = weight;
    }
  }

  return {
    nodeCount: n,
    edgeCount: totalEdges,
    idToNode,
    nodeToId,
    rowOffsets,
    colIndices,
    edgeWeightsMilli,
  };
}

export function buildCsrFromDirectedGraph(
  graph: DirectedGraphIndex,
  options: { undirected?: boolean } = {},
): CsrGraph {
  const n = graph.nodeCount;
  const undirected = Boolean(options.undirected);
  const rowOffsets = new Int32Array(n + 1);
  let totalEdges = 0;

  for (let u = 0; u < n; u += 1) {
    const outList = graph.outAdj[u] ?? [];
    rowOffsets[u + 1] += outList.length;
    totalEdges += outList.length;
    if (undirected) {
      const inList = graph.inAdj[u] ?? [];
      rowOffsets[u + 1] += inList.length;
      totalEdges += inList.length;
    }
  }

  for (let i = 1; i <= n; i += 1) {
    rowOffsets[i] += rowOffsets[i - 1];
  }

  const colIndices = new Int32Array(totalEdges);
  const edgeWeightsMilli = new Int32Array(totalEdges).fill(FIXED_SCALE);
  const writePos = new Int32Array(rowOffsets);

  for (let u = 0; u < n; u += 1) {
    const outList = graph.outAdj[u] ?? [];
    for (let j = 0; j < outList.length; j += 1) {
      const p = writePos[u];
      writePos[u] = p + 1;
      colIndices[p] = outList[j];
    }
    if (undirected) {
      const inList = graph.inAdj[u] ?? [];
      for (let j = 0; j < inList.length; j += 1) {
        const p = writePos[u];
        writePos[u] = p + 1;
        colIndices[p] = inList[j];
      }
    }
  }

  return {
    nodeCount: n,
    edgeCount: totalEdges,
    idToNode: [...graph.idToNode],
    nodeToId: new Map(graph.nodeToId),
    rowOffsets,
    colIndices,
    edgeWeightsMilli,
  };
}

export function createInfluenceFieldSet(
  nodeCount: number,
  extraChannels: readonly string[] = [],
): GraphInfluenceFieldSet {
  const n = Math.max(0, Math.trunc(nodeCount));
  const channels = new Map<string, Int32Array>();
  for (const name of DEFAULT_INFLUENCE_CHANNELS) {
    channels.set(name, new Int32Array(n));
  }
  for (const name of extraChannels) {
    if (!channels.has(name)) {
      channels.set(name, new Int32Array(n));
    }
  }
  return {
    nodeCount: n,
    channels,
    channelSinks: new Map<string, number>(),
    scratch: new Int32Array(n),
  };
}

export function getChannelSinkMilli(fieldSet: GraphInfluenceFieldSet, channel: string): number {
  return fieldSet.channelSinks.get(channel) ?? 0;
}

export function ensureInfluenceChannel(fieldSet: GraphInfluenceFieldSet, channel: string): Int32Array {
  let buf = fieldSet.channels.get(channel);
  if (!buf) {
    buf = new Int32Array(fieldSet.nodeCount);
    fieldSet.channels.set(channel, buf);
  }
  return buf;
}

export function seedChannel(
  fieldSet: GraphInfluenceFieldSet,
  channel: string,
  seeds: ReadonlyArray<{ nodeIdx: number; valueMilli: number }>,
  options: { clearFirst?: boolean } = {},
): Int32Array {
  const buf = ensureInfluenceChannel(fieldSet, channel);
  if (options.clearFirst) {
    buf.fill(0);
    fieldSet.channelSinks.set(channel, 0);
  }
  for (const s of seeds) {
    if (s.nodeIdx >= 0 && s.nodeIdx < fieldSet.nodeCount) {
      buf[s.nodeIdx] = saturateInt32(s.valueMilli).value;
    }
  }
  return buf;
}

/**
 * Performs zero-allocation double-buffered integer Jacobi diffusion along CSR edges.
 * Hard-capped at 64 iterations for deterministic real-time stability.
 */
export function diffuseChannel(
  graph: CsrGraph,
  fieldSet: GraphInfluenceFieldSet,
  channel: string,
  options: {
    retentionMilli?: number;
    spreadMilli?: number;
    iterations?: number;
    boundaryPermMilli?: Int32Array;
  } = {},
): { iterationsRun: number; maxDeltaMilli: number; sinkMilli: number } {
  const iterations = Math.min(64, Math.max(1, Math.trunc(options.iterations ?? 8)));
  const retentionMilli = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(options.retentionMilli ?? 550)));
  const maxSpreadMilli = FIXED_SCALE - retentionMilli;
  const spreadMilli = Math.max(0, Math.min(maxSpreadMilli, Math.trunc(options.spreadMilli ?? Math.min(420, maxSpreadMilli))));
  const n = Math.min(graph.nodeCount, fieldSet.nodeCount);
  const boundaryPermMilli = options.boundaryPermMilli;

  let current = ensureInfluenceChannel(fieldSet, channel);
  let next = fieldSet.scratch;
  let maxDeltaMilli = 0;
  let sinkMilli = fieldSet.channelSinks.get(channel) ?? 0;

  for (let it = 0; it < iterations; it += 1) {
    for (let i = 0; i < n; i += 1) {
      next[i] = Math.trunc((current[i] * retentionMilli) / FIXED_SCALE);
    }

    for (let u = 0; u < n; u += 1) {
      const val = current[u];
      if (val === 0) continue;
      const kept = Math.trunc((val * retentionMilli) / FIXED_SCALE);
      const start = graph.rowOffsets[u];
      const end = graph.rowOffsets[u + 1];
      if (end <= start) {
        sinkMilli += val - kept;
        continue;
      }

      let totalWeight = 0;
      for (let e = start; e < end; e += 1) {
        const w = graph.edgeWeightsMilli[e];
        if (w > 0) totalWeight += w;
      }
      if (totalWeight <= 0) {
        sinkMilli += val - kept;
        continue;
      }

      const budget = Math.trunc((val * spreadMilli) / FIXED_SCALE);
      let accountedOut = 0;
      for (let e = start; e < end; e += 1) {
        const v = graph.colIndices[e];
        const w = graph.edgeWeightsMilli[e];
        if (v < 0 || v >= n || w <= 0) continue;
        const share = Math.trunc((budget * w) / totalWeight);
        if (boundaryPermMilli) {
          const permU = u < boundaryPermMilli.length ? boundaryPermMilli[u] : FIXED_SCALE;
          const permV = v < boundaryPermMilli.length ? boundaryPermMilli[v] : FIXED_SCALE;
          const effPerm = Math.max(0, Math.min(FIXED_SCALE, Math.min(permU, permV)));
          const transferred = Math.trunc((share * effPerm) / FIXED_SCALE);
          next[v] += transferred;
          next[u] += share - transferred;
        } else {
          next[v] += share;
        }
        accountedOut += share;
      }
      sinkMilli += val - kept - accountedOut;
    }

    maxDeltaMilli = 0;
    for (let i = 0; i < n; i += 1) {
      const unclamped = next[i];
      const clamped = saturateInt32(unclamped).value;
      sinkMilli += unclamped - clamped;
      next[i] = clamped;
      const diff = Math.abs(clamped - current[i]);
      if (diff > maxDeltaMilli) maxDeltaMilli = diff;
    }

    const tmp = current;
    current = next;
    next = tmp;
  }

  fieldSet.channels.set(channel, current);
  fieldSet.channelSinks.set(channel, sinkMilli);
  fieldSet.scratch = next;
  return { iterationsRun: iterations, maxDeltaMilli, sinkMilli };
}

export function combineChannels(
  fieldSet: GraphInfluenceFieldSet,
  terms: ReadonlyArray<{ channel: string; weightMilli: number }>,
  outChannel: string,
): Int32Array {
  const out = ensureInfluenceChannel(fieldSet, outChannel);
  out.fill(0);
  const n = fieldSet.nodeCount;
  for (const term of terms) {
    const src = fieldSet.channels.get(term.channel);
    if (!src) continue;
    const w = Math.trunc(term.weightMilli);
    for (let i = 0; i < n; i += 1) {
      out[i] += Math.trunc((src[i] * w) / FIXED_SCALE);
    }
  }
  for (let i = 0; i < n; i += 1) {
    out[i] = saturateInt32(out[i]).value;
  }
  return out;
}

export function topKInfluencedNodes(
  graph: CsrGraph,
  fieldSet: GraphInfluenceFieldSet,
  channel: string,
  k: number,
): Array<{ nodeIdx: number; nodeId: string; scoreMilli: number }> {
  const buf = fieldSet.channels.get(channel);
  if (!buf || k <= 0) return [];
  const limit = Math.min(Math.trunc(k), Math.min(graph.nodeCount, buf.length));
  const top: Array<{ nodeIdx: number; scoreMilli: number }> = [];

  for (let i = 0; i < Math.min(graph.nodeCount, buf.length); i += 1) {
    const score = buf[i];
    if (top.length < limit) {
      top.push({ nodeIdx: i, scoreMilli: score });
      top.sort((a, b) => b.scoreMilli - a.scoreMilli || a.nodeIdx - b.nodeIdx);
    } else if (
      score > top[top.length - 1].scoreMilli ||
      (score === top[top.length - 1].scoreMilli && i < top[top.length - 1].nodeIdx)
    ) {
      top[top.length - 1] = { nodeIdx: i, scoreMilli: score };
      top.sort((a, b) => b.scoreMilli - a.scoreMilli || a.nodeIdx - b.nodeIdx);
    }
  }

  return top.map((item) => ({
    nodeIdx: item.nodeIdx,
    nodeId: graph.idToNode[item.nodeIdx] ?? String(item.nodeIdx),
    scoreMilli: item.scoreMilli,
  }));
}

export interface SalienceAttentionOptions {
  readonly seedNodeIds: readonly string[];
  readonly hops?: number;
  readonly retentionMilli?: number;
  readonly spreadMilli?: number;
  readonly topK?: number;
  readonly tbdSinkFloorMilli?: number;
  readonly temperatureMilli?: number;
  readonly boundaryPermMilli?: Int32Array;
}

export interface SalienceAttentionResult {
  readonly topNodes: ReadonlyArray<{ nodeIdx: number; nodeId: string; scoreMilli: number }>;
  readonly tbdSinkMilli: number;
  readonly totalSignalMilli: number;
  readonly shouldAbstain: boolean;
  readonly attentionHash: string;
}

/**
 * Runs goal-seeded fixed-point spreading activation on the `salience_attention` CSR channel
 * with per-node outgoing mass conservation (cannot amplify signal) and a reserved `[TBD]` sink
 * slot so low-signal or disconnected queries abstain cleanly.
 */
export function computeSalienceAttention(
  graph: CsrGraph,
  fieldSet: GraphInfluenceFieldSet,
  options: SalienceAttentionOptions,
): SalienceAttentionResult {
  const hops = Math.max(1, Math.min(6, Math.trunc(options.hops ?? 3)));
  const tempMilli = Math.max(100, Math.min(2000, Math.trunc(options.temperatureMilli ?? FIXED_SCALE)));
  const retentionMilli = Math.max(
    100,
    Math.min(900, Math.trunc(options.retentionMilli ?? Math.max(200, 750 - Math.trunc((tempMilli - FIXED_SCALE) / 4)))),
  );
  // Conservation: retention + spread <= FIXED_SCALE so outgoing mass never amplifies
  const spreadMilli = Math.max(
    50,
    Math.min(FIXED_SCALE - retentionMilli, Math.trunc(options.spreadMilli ?? FIXED_SCALE - retentionMilli)),
  );
  const topK = Math.max(1, Math.min(100, Math.trunc(options.topK ?? 10)));
  const tbdSinkFloorMilli = Math.max(0, Math.min(950, Math.trunc(options.tbdSinkFloorMilli ?? 100)));

  const seeds: Array<{ nodeIdx: number; valueMilli: number }> = [];
  for (const rawId of options.seedNodeIds) {
    const idx = graph.nodeToId.get(rawId);
    if (idx !== undefined) {
      seeds.push({ nodeIdx: idx, valueMilli: FIXED_SCALE });
    }
  }

  const ch = ensureInfluenceChannel(fieldSet, 'salience_attention');
  ch.fill(0);
  if (seeds.length === 0) {
    return {
      topNodes: [],
      tbdSinkMilli: FIXED_SCALE,
      totalSignalMilli: 0,
      shouldAbstain: true,
      attentionHash: '00000000',
    };
  }

  const perSeedMilli = Math.max(1, Math.trunc(FIXED_SCALE / seeds.length));
  for (const s of seeds) {
    ch[s.nodeIdx] = Math.min(FIXED_SCALE, ch[s.nodeIdx] + perSeedMilli);
  }

  diffuseChannel(graph, fieldSet, 'salience_attention', {
    retentionMilli,
    spreadMilli,
    iterations: hops,
    ...(options.boundaryPermMilli ? { boundaryPermMilli: options.boundaryPermMilli } : {}),
  });

  const topNodes = topKInfluencedNodes(graph, fieldSet, 'salience_attention', topK).filter(
    (n) => n.scoreMilli > 0,
  );

  let topSignal = 0;
  for (const n of topNodes) topSignal += n.scoreMilli;
  const clampedSignal = Math.max(0, Math.min(FIXED_SCALE, topSignal));
  const tbdSinkMilli = Math.max(tbdSinkFloorMilli, FIXED_SCALE - clampedSignal);
  const shouldAbstain = topNodes.length === 0 || tbdSinkMilli >= 750;

  let h = 2166136261;
  const sig = `${hops}|${retentionMilli}|${spreadMilli}|${tbdSinkMilli}|${topNodes
    .map((n) => `${n.nodeId}:${n.scoreMilli}`)
    .join(',')}`;
  for (let i = 0; i < sig.length; i += 1) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const attentionHash = (h >>> 0).toString(16).padStart(8, '0');

  return {
    topNodes,
    tbdSinkMilli,
    totalSignalMilli: clampedSignal,
    shouldAbstain,
    attentionHash,
  };
}
