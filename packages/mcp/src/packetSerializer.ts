// SPDX-License-Identifier: Apache-2.0
// @target: /packages/mcp/src/packetSerializer.ts | @lang: typescript | @theory: Shared @RUNE_CONTEXT 1 Packet Envelope & Hard Whole-Block Budgeting
// @intent: Single shared serializer for MCP read/context tools emitting valid, byte-identically round-trippable @RUNE_CONTEXT 1 packets with @PACKET_META and @PACKET_PAYLOAD under a hard tokensOut <= maxTokens and chars <= maxTokens * 4 budget.

import {
  LORE_CONTEXT_VERSION,
  compareCodeUnit,
  serializeRuneContext,
  type BoundaryState,
  type EpistemicAuthority,
  type LoreContextDocument,
  type LoreContextEdge,
  type LoreContextNode,
  type PacketType,
  type RunePacketMeta,
  type RunePacketPassageItem,
} from '@workspace/core';
import { estimateTokenCount } from '@workspace/linguistics';

export interface McpPacketBuildInput {
  readonly packetType: PacketType;
  readonly epistemicAuthority: EpistemicAuthority;
  readonly producer: string;
  readonly contextRevision: number;
  readonly boundaryState: BoundaryState;
  readonly epistemicPermMilli: number;
  readonly causalPermMilli: number;
  readonly summaryDigest?: string;
  readonly queryTextArgs: ReadonlyArray<string | undefined>;
  readonly maxTokens: number;
  readonly nodes: readonly LoreContextNode[];
  readonly edges: readonly LoreContextEdge[];
  readonly focalNodeId?: string;
  readonly passages: readonly RunePacketPassageItem[];
  readonly query?: string;
  readonly focalTitle?: string;
  readonly emptyReason?: string;
}

export interface McpPacketBuildResult {
  readonly text: string;
  readonly packetMeta: RunePacketMeta;
  readonly passages: readonly RunePacketPassageItem[];
  readonly nodes: readonly LoreContextNode[];
  readonly edges: readonly LoreContextEdge[];
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly estimatedTokens: number;
  readonly maxTokens: number;
  readonly truncated: boolean;
}

/** Deterministic pure 64-bit FNV-1a hex digest (zero clock/random/locale dependence). */
function fnv1a64Hex(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

function fitsHardBudget(text: string, maxTokens: number): boolean {
  return text.length <= maxTokens * 4 && estimateTokenCount(text) <= maxTokens;
}

function computeTokensIn(queryTextArgs: ReadonlyArray<string | undefined>): number {
  const joined = queryTextArgs
    .map((s) => String(s ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return joined ? estimateTokenCount(joined) : 0;
}

function filterEdgesForNodes(
  edges: readonly LoreContextEdge[],
  nodes: readonly LoreContextNode[],
): LoreContextEdge[] {
  const ids = new Set(nodes.map((n) => n.id));
  return edges.filter((e) => ids.has(e.source) && ids.has(e.target));
}

function buildStableContentHash(
  packetType: PacketType,
  epistemicAuthority: EpistemicAuthority,
  producer: string,
  contextRevision: number,
  boundaryState: BoundaryState,
  nodes: readonly LoreContextNode[],
  edges: readonly LoreContextEdge[],
  passages: readonly RunePacketPassageItem[],
  truncated: boolean,
): string {
  const sortedNodeIds = [...nodes].map((n) => n.id).sort(compareCodeUnit);
  const sortedEdgeIds = [...edges].map((e) => e.id).sort(compareCodeUnit);
  const passageSig = passages.map((p) => `${p.passageId}:${p.sourceStart ?? ''}:${p.text.length}`);
  const material = JSON.stringify({
    b: boundaryState,
    e: sortedEdgeIds,
    ea: epistemicAuthority,
    n: sortedNodeIds,
    p: passageSig,
    pr: producer,
    pt: packetType,
    r: contextRevision,
    t: truncated,
  });
  return fnv1a64Hex(material);
}

function makePayload(
  passages: readonly RunePacketPassageItem[],
  truncated: boolean,
  maxTokens: number,
  query?: string,
  focalTitle?: string,
  emptyReason?: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    passages: passages.map((p) => ({
      passageId: p.passageId,
      sourceStart: p.sourceStart,
      sourceTitle: p.sourceTitle,
      text: p.text,
    })),
  };
  if (query) payload.query = query;
  if (focalTitle) payload.focalTitle = focalTitle;
  if (emptyReason) payload.note = emptyReason;
  if (truncated) payload.truncationNotice = `clipped to maxTokens=${maxTokens}`;
  return payload;
}

function settleCandidate(
  input: McpPacketBuildInput,
  tokensIn: number,
  nodes: readonly LoreContextNode[],
  edges: readonly LoreContextEdge[],
  passages: readonly RunePacketPassageItem[],
  truncated: boolean,
  includePayload: boolean,
): { text: string; meta: RunePacketMeta; tokensOut: number } {
  const safeEdges = filterEdgesForNodes(edges, nodes);
  const sourceIds = [...new Set(passages.map((p) => p.passageId))].sort(compareCodeUnit);
  const contentHash = buildStableContentHash(
    input.packetType,
    input.epistemicAuthority,
    input.producer,
    input.contextRevision,
    input.boundaryState,
    nodes,
    safeEdges,
    passages,
    truncated,
  );
  const payload = includePayload
    ? makePayload(passages, truncated, input.maxTokens, input.query, input.focalTitle, input.emptyReason)
    : undefined;

  let tokensOut = 0;
  let text = '';
  let meta: RunePacketMeta = {
    packetType: input.packetType,
    deliveryMode: 'full',
    epistemicAuthority: input.epistemicAuthority,
    canonMutationAllowed: false,
    contextRevision: input.contextRevision,
    contentHash,
    producer: input.producer,
    sourceIds,
    boundaryState: input.boundaryState,
    epistemicPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.epistemicPermMilli))),
    causalPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.causalPermMilli))),
    ...(input.summaryDigest !== undefined ? { summaryDigest: input.summaryDigest } : {}),
    tokensIn,
    tokensOut: 0,
    estimatedTokens: 0,
    maxTokens: input.maxTokens,
    truncated,
  };

  // Fixed-point pass so tokensOut/estimatedTokens inside @PACKET_META matches serialized text
  for (let pass = 0; pass < 3; pass += 1) {
    meta = { ...meta, tokensOut, estimatedTokens: tokensOut };
    const doc: LoreContextDocument = {
      version: LORE_CONTEXT_VERSION,
      nodes,
      edges: safeEdges,
      simulationState: null,
      activeEvent: null,
      memoryReferences: [],
      packetMeta: meta,
      ...(payload ? { packetPayload: payload } : {}),
    };
    text = serializeRuneContext(doc, { header: '@RUNE_CONTEXT' });
    const measured = estimateTokenCount(text);
    if (measured === tokensOut) break;
    tokensOut = measured;
  }

  return { text, meta, tokensOut };
}

/**
 * Shared @RUNE_CONTEXT 1 packet serializer used by MCP read/context endpoints.
 * Enforces whole-block trimming with zero split JSON lines and zero dangling edges.
 */
export function serializeMcpContextPacket(input: McpPacketBuildInput): McpPacketBuildResult {
  const maxTokens = Math.max(1, Math.trunc(input.maxTokens));
  const normalizedProducer = String(input.producer ?? '').trim();
  if (!normalizedProducer) {
    throw new Error('serializeMcpContextPacket requires an explicit non-empty producer.');
  }
  const tokensIn = computeTokensIn(input.queryTextArgs);

  // Canonical deterministic ordering before trimming
  const sortedNodes = [...input.nodes].sort((a, b) => {
    if (input.focalNodeId) {
      if (a.id === input.focalNodeId && b.id !== input.focalNodeId) return -1;
      if (b.id === input.focalNodeId && a.id !== input.focalNodeId) return 1;
    }
    return compareCodeUnit(a.id, b.id);
  });
  const sortedEdges = [...input.edges].sort((a, b) => compareCodeUnit(a.id, b.id));
  const allPassages = [...input.passages];

  const normalizedInput: McpPacketBuildInput = {
    ...input,
    producer: normalizedProducer,
    maxTokens,
  };

  // 1. Try full untruncated packet
  const full = settleCandidate(normalizedInput, tokensIn, sortedNodes, sortedEdges, allPassages, false, true);
  if (fitsHardBudget(full.text, maxTokens)) {
    return {
      text: full.text,
      packetMeta: full.meta,
      passages: allPassages,
      nodes: sortedNodes,
      edges: filterEdgesForNodes(sortedEdges, sortedNodes),
      tokensIn,
      tokensOut: full.tokensOut,
      estimatedTokens: full.tokensOut,
      maxTokens,
      truncated: false,
    };
  }

  // 2. Reserve truncation notice up front and trim whole passages from the end
  for (let pCount = allPassages.length; pCount >= 0; pCount -= 1) {
    const keptPassages = allPassages.slice(0, pCount);
    const attempt = settleCandidate(
      normalizedInput,
      tokensIn,
      sortedNodes,
      sortedEdges,
      keptPassages,
      true,
      true,
    );
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: keptPassages,
        nodes: sortedNodes,
        edges: filterEdgesForNodes(sortedEdges, sortedNodes),
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // 3. Trim non-focal nodes (edges automatically filtered to avoid dangling endpoints)
  const minNodes = input.focalNodeId ? 1 : 0;
  for (let nCount = sortedNodes.length - 1; nCount >= minNodes; nCount -= 1) {
    const keptNodes = sortedNodes.slice(0, nCount);
    const keptEdges = filterEdgesForNodes(sortedEdges, keptNodes);
    const attempt = settleCandidate(normalizedInput, tokensIn, keptNodes, keptEdges, [], true, true);
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: [],
        nodes: keptNodes,
        edges: keptEdges,
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // 4. Omit @PACKET_PAYLOAD, keeping @PACKET_META (+ optional focal @NODE)
  const focalOnly = input.focalNodeId ? sortedNodes.slice(0, 1) : [];
  for (const candNodes of [focalOnly, [] as LoreContextNode[]]) {
    const attempt = settleCandidate(normalizedInput, tokensIn, candNodes, [], [], true, false);
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: [],
        nodes: candNodes,
        edges: [],
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // 5. Ultra-tight budget fallback (e.g. maxTokens=64 => 256 chars < @PACKET_META fixed key length).
  // Emits minimal valid, byte-identically round-trippable @RUNE_CONTEXT 1 while returning full packetMeta in structuredContent.
  const shadowDoc: LoreContextDocument = {
    version: LORE_CONTEXT_VERSION,
    nodes: [],
    edges: [],
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
    shadowBlock: {
      purpose: 'budget',
      systemNote: `maxTokens=${maxTokens}`,
      fields: { truncated: 'true' },
    },
  };
  let minimalText = serializeRuneContext(shadowDoc, { header: '@RUNE_CONTEXT' });
  if (!fitsHardBudget(minimalText, maxTokens)) {
    minimalText = `@RUNE_CONTEXT ${LORE_CONTEXT_VERSION}`;
  }
  const minimalTokensOut = estimateTokenCount(minimalText);
  const minimalMeta: RunePacketMeta = {
    packetType: input.packetType,
    deliveryMode: 'full',
    epistemicAuthority: input.epistemicAuthority,
    canonMutationAllowed: false,
    contextRevision: input.contextRevision,
    contentHash: buildStableContentHash(
      input.packetType,
      input.epistemicAuthority,
      normalizedProducer,
      input.contextRevision,
      input.boundaryState,
      [],
      [],
      [],
      true,
    ),
    producer: normalizedProducer,
    sourceIds: [],
    boundaryState: input.boundaryState,
    epistemicPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.epistemicPermMilli))),
    causalPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.causalPermMilli))),
    ...(input.summaryDigest !== undefined ? { summaryDigest: input.summaryDigest } : {}),
    tokensIn,
    tokensOut: minimalTokensOut,
    estimatedTokens: minimalTokensOut,
    maxTokens,
    truncated: true,
  };

  return {
    text: minimalText,
    packetMeta: minimalMeta,
    passages: [],
    nodes: [],
    edges: [],
    tokensIn,
    tokensOut: minimalTokensOut,
    estimatedTokens: minimalTokensOut,
    maxTokens,
    truncated: true,
  };
}
