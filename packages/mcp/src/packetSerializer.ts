// SPDX-License-Identifier: Apache-2.0
// @target: /packages/mcp/src/packetSerializer.ts | @lang: typescript | @theory: Shared @RUNE_CONTEXT 1 Packet Envelope & Hard Whole-Block Budgeting
// @intent: Single shared serializer for MCP read/context tools emitting valid, byte-identically round-trippable @RUNE_CONTEXT 1 packets with @PACKET_META and @PACKET_PAYLOAD under a hard tokensOut <= maxTokens and chars <= maxTokens * 4 budget.

import {
  LORE_CONTEXT_VERSION,
  compareCodeUnit,
  filterCardForObserver,
  serializeRuneContext,
  type BoundaryState,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type CoreWorldState,
  type EpistemicAuthority,
  type LoreContextDocument,
  type LoreContextEdge,
  type LoreContextNode,
  type LoreShadowBlock,
  type ObserverRole,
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
  readonly customPayload?: Readonly<Record<string, unknown>>;
  readonly sourceIds?: readonly string[];
  readonly shadowBlock?: LoreShadowBlock;
}

export interface SessionPacketState {
  shownZoom2: Map<string, string>;
  snapshots: Map<string, LoreContextDocument>;
  validEnvelopeDigests: Map<string, number>;
  shadowProposals: Array<Readonly<Record<string, unknown>>>;
}

const MAX_SHOWN_ZOOM2 = 256;
const MAX_SNAPSHOTS = 16;
const MAX_ENVELOPE_DIGESTS = 32;
const MAX_SHADOW_PROPOSALS = 32;

const sessionPacketStates = new WeakMap<object, SessionPacketState>();

export function getSessionPacketState(session: object): SessionPacketState {
  let state = sessionPacketStates.get(session);
  if (!state) {
    state = {
      shownZoom2: new Map(),
      snapshots: new Map(),
      validEnvelopeDigests: new Map(),
      shadowProposals: [],
    };
    sessionPacketStates.set(session, state);
  }
  return state;
}

export function setCappedMapEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxSize) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

export function appendCappedShadowProposal(
  state: SessionPacketState,
  entry: Readonly<Record<string, unknown>>,
): void {
  state.shadowProposals.push(entry);
  if (state.shadowProposals.length > MAX_SHADOW_PROPOSALS) {
    state.shadowProposals.splice(0, state.shadowProposals.length - MAX_SHADOW_PROPOSALS);
  }
}

export function recordSessionEnvelopeDigest(session: object, digest: string, revision: number): void {
  const state = getSessionPacketState(session);
  setCappedMapEntry(state.validEnvelopeDigests, digest, revision, MAX_ENVELOPE_DIGESTS);
}

export function recordSessionContextSnapshot(
  session: object,
  key: string,
  doc: LoreContextDocument,
): void {
  const state = getSessionPacketState(session);
  setCappedMapEntry(state.snapshots, key, doc, MAX_SNAPSHOTS);
}

export interface HeimdallMaskedCardResult {
  readonly card: CoreCardRecord;
  readonly boundaryState: BoundaryState;
  readonly epistemicPermMilli: number;
  readonly causalPermMilli: number;
  readonly summaryDigest?: string;
}

function isPrivateFieldKey(key: string): boolean {
  const low = key.toLowerCase();
  return low.startsWith('_secret') || low.startsWith('gm_') || low.startsWith('sealed_');
}

function roleCeilingEpistemicPerm(role: ObserverRole): number {
  if (role === 'creator') return 1000;
  if (
    role === 'user' ||
    role === 'agent' ||
    role === 'writing-assistant' ||
    role === 'vault-assistant' ||
    role === 'world-assistant' ||
    role === 'narrator'
  ) {
    return 800;
  }
  return 500;
}

/**
 * Heimdall sealed-first role mask applied BEFORE zoom, kinetics, claim/gap extraction, or budgeting.
 * Enforces downward container seal inheritance across parentPlaceNuid and strips private fields for non-creators.
 */
export function applyHeimdallRoleMask(
  world: CoreWorldState,
  rawCard: CoreCardRecord | undefined | null,
  observer: string,
  role: ObserverRole,
): HeimdallMaskedCardResult | null {
  if (!rawCard || rawCard.deleted) return null;
  const visible = filterCardForObserver(world, rawCard, { observer, role });
  if (!visible) return null;

  const isCreator = role === 'creator';
  const rawBoundary = (visible as { boundary?: CoreNodeBoundary }).boundary;
  const bState = (rawBoundary?.state ?? 'open') as BoundaryState;
  const rawEpistemic = Math.max(0, Math.min(1000, Math.trunc(rawBoundary?.epistemicPermMilli ?? 1000)));
  const rawCausal = Math.max(0, Math.min(1000, Math.trunc(rawBoundary?.causalPermMilli ?? 1000)));

  if (!isCreator) {
    if (bState === 'sealed' || bState === 'isolated' || rawEpistemic === 0) {
      return null;
    }
    // Downward seal inheritance along parentPlaceNuid chain (cycle-guarded)
    const visited = new Set<string>([visible.nuid]);
    let ancestorId = visible.parentPlaceNuid;
    let hops = 0;
    while (ancestorId && hops < 32 && !visited.has(ancestorId)) {
      visited.add(ancestorId);
      hops += 1;
      const anc = world.cards.get(ancestorId);
      if (!anc) break;
      const ancVis = filterCardForObserver(world, anc, { observer, role });
      if (!ancVis) return null;
      const ancBoundary = (ancVis as { boundary?: CoreNodeBoundary }).boundary;
      const ancState = (ancBoundary?.state ?? 'open') as BoundaryState;
      const ancEpistemic = Math.max(0, Math.min(1000, Math.trunc(ancBoundary?.epistemicPermMilli ?? 1000)));
      if (ancState === 'sealed' || ancState === 'isolated' || ancEpistemic === 0) {
        return null;
      }
      ancestorId = ancVis.parentPlaceNuid;
    }
  }

  const ceiling = roleCeilingEpistemicPerm(role);
  const clampedEpistemic = Math.min(rawEpistemic, ceiling);

  let maskedCard: CoreCardRecord = visible;
  if (!isCreator && visible.fields && typeof visible.fields === 'object') {
    const cleanFields: Record<string, unknown> = Object.create(null);
    let stripped = false;
    for (const [k, v] of Object.entries(visible.fields)) {
      if (isPrivateFieldKey(k)) {
        stripped = true;
        continue;
      }
      cleanFields[k] = v;
    }
    if (stripped) {
      maskedCard = { ...visible, fields: cleanFields };
    }
  }

  return {
    card: maskedCard,
    boundaryState: bState,
    epistemicPermMilli: clampedEpistemic,
    causalPermMilli: rawCausal,
    ...(typeof rawBoundary?.summaryDigest === 'string' ? { summaryDigest: rawBoundary.summaryDigest } : {}),
  };
}

export interface DynamicZoomResult {
  readonly zoom: 0 | 1 | 2;
  readonly cooledByNovelty: boolean;
  readonly nodeRevSig: string;
  readonly kinetics: {
    readonly salienceMilli: number;
    readonly tbdUncertaintyMilli: number;
    readonly causalRiskMilli: number;
  };
}

function stableCardFieldsSignature(card: CoreCardRecord): string {
  const fields = card.fields;
  if (!fields || typeof fields !== 'object') return '{}';
  const keys = Object.keys(fields).sort(compareCodeUnit);
  const out: Record<string, unknown> = Object.create(null);
  for (const k of keys) {
    out[k] = fields[k];
  }
  return JSON.stringify(out);
}

/**
 * Deterministic kinetics-driven dynamic zoom with novelty brake.
 * Cools already-shown zoom:2 nodes down to zoom:1 unless their revision signature changed.
 */
export function computeDynamicZoomWithNovelty(
  session: object,
  opts: {
    readonly observer: string;
    readonly role: ObserverRole;
    readonly card: CoreCardRecord;
    readonly bodyText: string;
    readonly isFocal: boolean;
    readonly isNeighbor: boolean;
    readonly visibleTbdCount: number;
    readonly hasConflict: boolean;
    readonly skipNoveltyUpdate?: boolean;
  },
): DynamicZoomResult {
  const tbdUncertaintyMilli = Math.min(1000, Math.max(0, Math.trunc(opts.visibleTbdCount) * 250));
  const causalRiskMilli = opts.hasConflict ? 750 : 0;
  const baseSalience = opts.isFocal ? 850 : opts.isNeighbor ? 520 : 250;
  const salienceMilli = Math.min(1000, baseSalience + (tbdUncertaintyMilli > 0 ? 100 : 0) + (opts.hasConflict ? 100 : 0));

  const candidateZoom: 0 | 1 | 2 =
    opts.isFocal || salienceMilli >= 700 || tbdUncertaintyMilli >= 500
      ? 2
      : opts.isNeighbor || salienceMilli >= 400
        ? 1
        : 0;

  const nodeRevSig = `${opts.card.version ?? 0}:${fnv1a64Hex(
    `${opts.card.title}\0${opts.bodyText}\0${stableCardFieldsSignature(opts.card)}`,
  )}`;
  const cacheKey = `${opts.observer}|${opts.role}|${opts.card.nuid}`;
  const state = getSessionPacketState(session);

  let finalZoom = candidateZoom;
  let cooledByNovelty = false;
  if (candidateZoom === 2 && !opts.skipNoveltyUpdate) {
    const prevSig = state.shownZoom2.get(cacheKey);
    if (prevSig === nodeRevSig) {
      finalZoom = 1;
      cooledByNovelty = true;
    } else {
      setCappedMapEntry(state.shownZoom2, cacheKey, nodeRevSig, MAX_SHOWN_ZOOM2);
    }
  }

  return {
    zoom: finalZoom,
    cooledByNovelty,
    nodeRevSig,
    kinetics: {
      salienceMilli,
      tbdUncertaintyMilli,
      causalRiskMilli,
    },
  };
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
  customPayload?: Readonly<Record<string, unknown>>,
): string {
  const sortedNodeIds = [...nodes].map((n) => n.id).sort(compareCodeUnit);
  const sortedEdgeIds = [...edges].map((e) => e.id).sort(compareCodeUnit);
  const passageSig = passages.map((p) => `${p.passageId}:${p.sourceStart ?? ''}:${p.text.length}`);
  const material = JSON.stringify({
    b: boundaryState,
    ...(customPayload !== undefined ? { cp: fnv1a64Hex(JSON.stringify(customPayload)) } : {}),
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

const TRIM_ARRAY_KEYS = [
  'claims',
  'verdicts',
  'contradictions',
  'narratorBindings',
  'embeddedGaps',
  'gaps',
  'nextProbes',
  'blockedConclusions',
  'checkedPassageIds',
] as const;

function makePayload(
  passages: readonly RunePacketPassageItem[],
  truncated: boolean,
  maxTokens: number,
  query?: string,
  focalTitle?: string,
  emptyReason?: string,
  customPayload?: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  if (customPayload) {
    const payload: Record<string, unknown> = { ...customPayload };
    if (truncated) payload.truncationNotice = `clipped to maxTokens=${maxTokens}`;
    return payload;
  }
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
  overrideCustomPayload?: Readonly<Record<string, unknown>>,
): { text: string; meta: RunePacketMeta; tokensOut: number } {
  const safeEdges = filterEdgesForNodes(edges, nodes);
  const effectiveCustom = overrideCustomPayload ?? input.customPayload;
  const sourceIds = [
    ...new Set(
      input.sourceIds !== undefined
        ? input.sourceIds
        : passages.map((p) => p.passageId),
    ),
  ].sort(compareCodeUnit);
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
    effectiveCustom,
  );
  const payload = includePayload
    ? makePayload(
        passages,
        truncated,
        input.maxTokens,
        input.query,
        input.focalTitle,
        input.emptyReason,
        effectiveCustom,
      )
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
      ...(input.shadowBlock ? { shadowBlock: input.shadowBlock } : {}),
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

  // 2. Reserve truncation notice up front and trim whole blocks from the end
  if (normalizedInput.customPayload) {
    const working: Record<string, unknown> = { ...normalizedInput.customPayload };
    // First try trimming non-focal nodes while preserving full customPayload
    const minCustomNodes = input.focalNodeId ? 1 : 0;
    for (let nCount = sortedNodes.length; nCount >= minCustomNodes; nCount -= 1) {
      const keptNodes = sortedNodes.slice(0, nCount);
      const keptEdges = filterEdgesForNodes(sortedEdges, keptNodes);
      const attempt = settleCandidate(normalizedInput, tokensIn, keptNodes, keptEdges, [], true, true, working);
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
    // Then trim array blocks inside customPayload one whole item at a time
    for (const key of TRIM_ARRAY_KEYS) {
      const arr = working[key];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      for (let len = arr.length - 1; len >= 0; len -= 1) {
        working[key] = arr.slice(0, len);
        const attempt = settleCandidate(normalizedInput, tokensIn, [], [], [], true, true, working);
        if (fitsHardBudget(attempt.text, maxTokens)) {
          return {
            text: attempt.text,
            packetMeta: attempt.meta,
            passages: [],
            nodes: [],
            edges: [],
            tokensIn,
            tokensOut: attempt.tokensOut,
            estimatedTokens: attempt.tokensOut,
            maxTokens,
            truncated: true,
          };
        }
      }
    }
  } else {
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
  }

  // 3. Trim non-focal nodes (edges automatically filtered to avoid dangling endpoints)
  const minNodes = input.focalNodeId ? 1 : 0;
  for (let nCount = sortedNodes.length - 1; nCount >= minNodes; nCount -= 1) {
    const keptNodes = sortedNodes.slice(0, nCount);
    const keptEdges = filterEdgesForNodes(sortedEdges, keptNodes);
    const attempt = settleCandidate(normalizedInput, tokensIn, keptNodes, keptEdges, [], true, !normalizedInput.customPayload);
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
