// SPDX-License-Identifier: Apache-2.0
// @target: /packages/mcp/src/packetSerializer.ts | @lang: typescript | @theory: Shared @RUNE_CONTEXT 1 Packet Envelope & Hard Whole-Block Budgeting
// @intent: Single shared serializer for MCP read/context tools emitting valid, byte-identically round-trippable @RUNE_CONTEXT 1 packets with @PACKET_META and @PACKET_PAYLOAD under a hard tokensOut <= maxTokens and chars <= maxTokens * 4 budget.

import {
  PROPOSAL_SHADOW_SIDECAR_FILENAME,
  loadProposalShadowSidecar,
  saveProposalShadowSidecar,
} from '@workspace/core-store-json';
import {
  LORE_CONTEXT_VERSION,
  NEUTRAL_TEST_WORD_TABLES,
  checkClaimContradictions,
  compareCodeUnit,
  extractClaimsFromPassages,
  filterCardForObserver,
  isCardHeimdallBoundaryRestricted,
  parseRuneContext,
  serializeRuneContext,
  type BoundaryState,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type CoreWorldState,
  type EpistemicAuthority,
  type LoreContextDocument,
  type LoreContextEdge,
  type LoreContextNode,
  type LoreMemoryReference,
  type LoreShadowBlock,
  type ObserverRole,
  type PacketType,
  type ReasoningPassageInput,
  type RuneDeltaEndpointStub,
  type RunePacketMeta,
  type RunePacketPassageItem,
  type RuneProposalCandidate,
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
  readonly memoryReferences?: readonly LoreMemoryReference[];
  readonly paging?: {
    readonly offsetChars: number;
    readonly returnedChars: number;
    readonly totalChars: number;
    readonly hasMore: boolean;
    readonly nextOffsetChars?: number;
  };
  readonly pagingHint?: string;
}

export interface SessionPacketState {
  shownZoom2: Map<string, string>;
  snapshots: Map<string, LoreContextDocument>;
  validEnvelopeDigests: Map<string, number>;
  shadowProposals: Array<Readonly<Record<string, unknown>>>;
  shadowHydrated: boolean;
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
      shadowHydrated: false,
    };
    sessionPacketStates.set(session, state);
  }
  return state;
}

export function hydrateSessionShadowProposals(
  session: object,
  shadowQueuePath?: string,
): ReadonlyArray<Readonly<Record<string, unknown>>> {
  const state = getSessionPacketState(session);
  if (!state.shadowHydrated && shadowQueuePath) {
    state.shadowHydrated = true;
    const loaded = loadProposalShadowSidecar(shadowQueuePath);
    if (loaded && loaded.entries.length > 0) {
      state.shadowProposals = [...loaded.entries].slice(-MAX_SHADOW_PROPOSALS);
    }
  }
  return state.shadowProposals;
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
  const isCreator = role === 'creator';
  const visible = filterCardForObserver(world, rawCard, {
    observer,
    role,
    actingForCreator: isCreator,
  });
  if (!visible) return null;

  const rawBoundary = (visible as { boundary?: CoreNodeBoundary }).boundary;
  const bState = (rawBoundary?.state ?? 'open') as BoundaryState;
  const rawEpistemic = Math.max(0, Math.min(1000, Math.trunc(rawBoundary?.epistemicPermMilli ?? 1000)));
  const rawCausal = Math.max(0, Math.min(1000, Math.trunc(rawBoundary?.causalPermMilli ?? 1000)));

  if (!isCreator) {
    if (
      bState === 'sealed' ||
      bState === 'isolated' ||
      rawEpistemic === 0 ||
      rawBoundary?.clearance === 'author-only' ||
      rawBoundary?.clearance === 'hidden' ||
      isCardHeimdallBoundaryRestricted(world, rawCard)
    ) {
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
      const ancVis = filterCardForObserver(world, anc, {
        observer,
        role,
        actingForCreator: false,
      });
      if (!ancVis) return null;
      const ancBoundary = (ancVis as { boundary?: CoreNodeBoundary }).boundary;
      const ancState = (ancBoundary?.state ?? 'open') as BoundaryState;
      const ancEpistemic = Math.max(0, Math.min(1000, Math.trunc(ancBoundary?.epistemicPermMilli ?? 1000)));
      if (
        ancState === 'sealed' ||
        ancState === 'isolated' ||
        ancEpistemic === 0 ||
        ancBoundary?.clearance === 'author-only' ||
        ancBoundary?.clearance === 'hidden'
      ) {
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
  readonly memoryReferences: readonly LoreMemoryReference[];
  readonly payload?: Readonly<Record<string, unknown>>;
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

function canonicalizeForHash(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeForHash);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = Object.create(null);
    const keys = Object.keys(value as Record<string, unknown>).sort(compareCodeUnit);
    for (const k of keys) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = canonicalizeForHash(v);
    }
    return out;
  }
  return value;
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
  memoryReferences?: readonly LoreMemoryReference[],
): string {
  const sortedNodeSigs = [...nodes]
    .sort((a, b) => compareCodeUnit(a.id, b.id))
    .map((n) => [
      n.id,
      n.label,
      n.type,
      n.zoom ?? null,
      canonicalizeForHash(n.canonicalFacts),
      [...n.tags].sort(compareCodeUnit),
      n.boundary ? canonicalizeForHash(n.boundary) : null,
      n.kinetics ? canonicalizeForHash(n.kinetics) : null,
    ]);
  const sortedEdgeSigs = [...edges]
    .sort((a, b) => compareCodeUnit(a.id, b.id))
    .map((e) => [e.id, e.source, e.relation, e.target, e.direction, e.axis ?? '']);
  const passageSig = passages.map((p) => [
    p.passageId,
    p.sourceEnd ?? null,
    p.sourceStart ?? null,
    p.sourceTitle ?? null,
    fnv1a64Hex(p.text),
  ]);
  const memSig = memoryReferences && memoryReferences.length > 0
    ? [...memoryReferences]
        .sort((a, b) => compareCodeUnit(a.id, b.id))
        .map((m) => [m.id, fnv1a64Hex(m.summary), [...m.sourceEventIds].sort(compareCodeUnit)])
    : undefined;
  const material = JSON.stringify({
    b: boundaryState,
    ...(customPayload !== undefined ? { cp: fnv1a64Hex(JSON.stringify(canonicalizeForHash(customPayload))) } : {}),
    e: sortedEdgeSigs,
    ea: epistemicAuthority,
    ...(memSig !== undefined ? { m: memSig } : {}),
    n: sortedNodeSigs,
    p: passageSig,
    pr: producer,
    pt: packetType,
    r: contextRevision,
    t: truncated,
  });
  return fnv1a64Hex(material);
}

/**
 * Single-pass helper that trims a passage to the longest clean sentence- or line-boundary
 * prefix within `maxChars` (skipping decimal points inside numbers).
 */
function trimPassageToSentenceOrLineBoundary(text: string, maxChars: number): string {
  const limit = Math.min(text.length, Math.max(0, Math.trunc(maxChars)));
  if (limit <= 0) return '';
  if (limit >= text.length) return text;

  let bestSentenceOrLine = -1;
  let bestSpace = -1;
  for (let i = limit - 1; i >= 0; i -= 1) {
    const ch = text.charCodeAt(i);
    if (bestSentenceOrLine < 0) {
      if (ch === 10) {
        bestSentenceOrLine = i;
      } else if (ch === 46 || ch === 33 || ch === 63) {
        const prev = i > 0 ? text.charCodeAt(i - 1) : 0;
        const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 32;
        const isDecimal = ch === 46 && prev >= 48 && prev <= 57 && next >= 48 && next <= 57;
        const nextIsBoundary = next === 32 || next === 9 || next === 10 || next === 13 || i + 1 === limit;
        if (!isDecimal && nextIsBoundary) {
          bestSentenceOrLine = i + 1;
        }
      }
    }
    if (bestSpace < 0 && (ch === 32 || ch === 9 || ch === 10 || ch === 13)) {
      bestSpace = i;
    }
    if (bestSentenceOrLine >= 0) break;
  }

  const cut = bestSentenceOrLine > 0 ? bestSentenceOrLine : (bestSpace > 0 ? bestSpace : limit);
  return text.slice(0, cut).trimEnd();
}

const TRIM_ARRAY_KEYS = [
  'proposals',
  'results',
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
  paging?: McpPacketBuildInput['paging'],
  pagingHint?: string,
): Record<string, unknown> {
  if (customPayload) {
    const payload: Record<string, unknown> = { ...customPayload };
    if (paging) payload.paging = paging;
    if (pagingHint) payload.pagingHint = pagingHint;
    if (truncated) payload.truncationNotice = `clipped to maxTokens=${maxTokens}`;
    return payload;
  }
  const payload: Record<string, unknown> = {
    passages: passages.map((p) => ({
      passageId: p.passageId,
      sourceEnd: p.sourceEnd ?? null,
      sourceStart: p.sourceStart,
      sourceTitle: p.sourceTitle,
      text: p.text,
    })),
  };
  if (query) payload.query = query;
  if (focalTitle) payload.focalTitle = focalTitle;
  if (emptyReason) payload.note = emptyReason;
  if (paging) payload.paging = paging;
  if (pagingHint) payload.pagingHint = pagingHint;
  if (truncated) payload.truncationNotice = `clipped to maxTokens=${maxTokens}`;
  return payload;
}

function buildCompactShadowBlocks(sb: LoreShadowBlock): LoreShadowBlock[] {
  const status = sb.fields.status ?? 'staged';
  const tier1Fields: Record<string, string> = {
    commitOpsCount: '0',
    status,
  };
  if (sb.fields.queuedCount !== undefined) tier1Fields.queuedCount = sb.fields.queuedCount;
  if (sb.fields.quarantineCount !== undefined) tier1Fields.quarantineCount = sb.fields.quarantineCount;
  const tier1: LoreShadowBlock = {
    purpose: sb.purpose,
    systemNote: `${status};commitOpsCount=0`,
    fields: tier1Fields,
  };
  const tier2: LoreShadowBlock = {
    purpose: sb.purpose,
    systemNote: status,
    fields: {
      commitOpsCount: '0',
      status,
    },
  };
  return [tier1, tier2];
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
  memoryReferencesOverride?: readonly LoreMemoryReference[],
  shadowBlockOverride?: LoreShadowBlock | null,
  sourceIdsOverride?: readonly string[],
): { text: string; meta: RunePacketMeta; tokensOut: number; payload?: Record<string, unknown> } {
  const safeEdges = filterEdgesForNodes(edges, nodes);
  const effectiveCustom = overrideCustomPayload ?? input.customPayload;
  const effectiveMemories = memoryReferencesOverride ?? input.memoryReferences ?? [];
  const effectiveShadow = shadowBlockOverride === undefined
    ? input.shadowBlock
    : (shadowBlockOverride ?? undefined);
  const sourceIds = [
    ...new Set(
      sourceIdsOverride !== undefined
        ? sourceIdsOverride
        : input.sourceIds !== undefined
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
    effectiveMemories,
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
        input.paging,
        input.pagingHint,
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
      memoryReferences: effectiveMemories,
      ...(effectiveShadow ? { shadowBlock: effectiveShadow } : {}),
      packetMeta: meta,
      ...(payload ? { packetPayload: payload } : {}),
    };
    text = serializeRuneContext(doc, { header: '@RUNE_CONTEXT' });
    const measured = estimateTokenCount(text);
    if (measured === tokensOut) break;
    tokensOut = measured;
  }

  return { text, meta, tokensOut, payload };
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
  const allPassages: RunePacketPassageItem[] = input.passages.map((p) => ({
    passageId: p.passageId,
    sourceEnd: p.sourceEnd ?? null,
    sourceStart: p.sourceStart ?? null,
    sourceTitle: p.sourceTitle ?? null,
    text: p.text,
  }));
  const allMemories = input.memoryReferences ? [...input.memoryReferences] : [];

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
      memoryReferences: allMemories,
      payload: full.payload,
      tokensIn,
      tokensOut: full.tokensOut,
      estimatedTokens: full.tokensOut,
      maxTokens,
      truncated: false,
    };
  }

  // 2. Reserve truncation notice up front and trim whole blocks from the end
  if (allMemories.length > 0) {
    // Progressive binary-search trim of memoryReferences (keep largest fitting prefix)
    let lo = 1;
    let hi = allMemories.length - 1;
    let bestM: { count: number; text: string; meta: RunePacketMeta; tokensOut: number; payload?: Record<string, unknown> } | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const keptMems = allMemories.slice(0, mid);
      const memCustom = normalizedInput.customPayload
        ? {
            ...normalizedInput.customPayload,
            ...('count' in normalizedInput.customPayload ? { count: mid } : {}),
            ...('returnedCount' in normalizedInput.customPayload ? { returnedCount: mid } : {}),
          }
        : undefined;
      const attempt = settleCandidate(
        normalizedInput,
        tokensIn,
        [],
        [],
        [],
        true,
        true,
        memCustom,
        keptMems,
      );
      if (fitsHardBudget(attempt.text, maxTokens)) {
        bestM = { count: mid, text: attempt.text, meta: attempt.meta, tokensOut: attempt.tokensOut, payload: attempt.payload };
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (bestM) {
      return {
        text: bestM.text,
        packetMeta: bestM.meta,
        passages: [],
        nodes: [],
        edges: [],
        memoryReferences: allMemories.slice(0, bestM.count),
        payload: bestM.payload,
        tokensIn,
        tokensOut: bestM.tokensOut,
        estimatedTokens: bestM.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  if (normalizedInput.customPayload) {
    const working: Record<string, unknown> = { ...normalizedInput.customPayload };
    if (allMemories.length > 0) {
      if ('count' in working) working.count = 0;
      if ('returnedCount' in working) working.returnedCount = 0;
    }
    // First try trimming non-focal nodes while preserving full customPayload
    const minCustomNodes = input.focalNodeId ? 1 : 0;
    for (let nCount = sortedNodes.length; nCount >= minCustomNodes; nCount -= 1) {
      const keptNodes = sortedNodes.slice(0, nCount);
      const keptEdges = filterEdgesForNodes(sortedEdges, keptNodes);
      const attempt = settleCandidate(
        normalizedInput,
        tokensIn,
        keptNodes,
        keptEdges,
        [],
        true,
        true,
        working,
        [],
      );
      if (fitsHardBudget(attempt.text, maxTokens)) {
        return {
          text: attempt.text,
          packetMeta: attempt.meta,
          passages: [],
          nodes: keptNodes,
          edges: keptEdges,
          memoryReferences: [],
          payload: attempt.payload,
          tokensIn,
          tokensOut: attempt.tokensOut,
          estimatedTokens: attempt.tokensOut,
          maxTokens,
          truncated: true,
        };
      }
    }
    // If customPayload still didn't fit because @PACKET_META sourceIds is large (e.g. 68+ checked passages),
    // binary-search sourceIds down to [] before trimming customPayload arrays.
    if (Array.isArray(normalizedInput.sourceIds) && normalizedInput.sourceIds.length > 0) {
      const fullSrcs = [...new Set(normalizedInput.sourceIds)].sort(compareCodeUnit);
      let sLo = 0;
      let sHi = fullSrcs.length - 1;
      let bestSrcAttempt: { text: string; meta: RunePacketMeta; tokensOut: number; payload?: Record<string, unknown> } | null = null;
      while (sLo <= sHi) {
        const sMid = (sLo + sHi) >> 1;
        const candSrcs = fullSrcs.slice(0, sMid);
        const attempt = settleCandidate(
          normalizedInput,
          tokensIn,
          [],
          [],
          [],
          true,
          true,
          working,
          [],
          undefined,
          candSrcs,
        );
        if (fitsHardBudget(attempt.text, maxTokens)) {
          bestSrcAttempt = attempt;
          sLo = sMid + 1;
        } else {
          sHi = sMid - 1;
        }
      }
      if (bestSrcAttempt) {
        return {
          text: bestSrcAttempt.text,
          packetMeta: bestSrcAttempt.meta,
          passages: [],
          nodes: [],
          edges: [],
          memoryReferences: [],
          payload: bestSrcAttempt.payload,
          tokensIn,
          tokensOut: bestSrcAttempt.tokensOut,
          estimatedTokens: bestSrcAttempt.tokensOut,
          maxTokens,
          truncated: true,
        };
      }
    }
    // Then binary-search trim array blocks inside customPayload to keep max fitting whole items
    for (const key of TRIM_ARRAY_KEYS) {
      const arr = working[key];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      let lo = 1;
      let hi = arr.length - 1;
      let bestArr: { len: number; text: string; meta: RunePacketMeta; tokensOut: number; payload?: Record<string, unknown> } | null = null;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const candWorking: Record<string, unknown> = { ...working, [key]: arr.slice(0, mid) };
        if (key === 'results' || key === 'proposals') {
          if ('count' in candWorking) candWorking.count = mid;
          if ('returnedCount' in candWorking) candWorking.returnedCount = mid;
        }
        const attempt = settleCandidate(
          normalizedInput,
          tokensIn,
          [],
          [],
          [],
          true,
          true,
          candWorking,
          [],
        );
        if (fitsHardBudget(attempt.text, maxTokens)) {
          bestArr = { len: mid, text: attempt.text, meta: attempt.meta, tokensOut: attempt.tokensOut, payload: attempt.payload };
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (bestArr) {
        return {
          text: bestArr.text,
          packetMeta: bestArr.meta,
          passages: [],
          nodes: [],
          edges: [],
          memoryReferences: [],
          payload: bestArr.payload,
          tokensIn,
          tokensOut: bestArr.tokensOut,
          estimatedTokens: bestArr.tokensOut,
          maxTokens,
          truncated: true,
        };
      }
      // Try empty array for this key before moving on
      working[key] = [];
      if (key === 'results' || key === 'proposals') {
        if ('count' in working) working.count = 0;
        if ('returnedCount' in working) working.returnedCount = 0;
      }
      const emptyArrAttempt = settleCandidate(
        normalizedInput,
        tokensIn,
        [],
        [],
        [],
        true,
        true,
        working,
        [],
      );
      if (fitsHardBudget(emptyArrAttempt.text, maxTokens)) {
        return {
          text: emptyArrAttempt.text,
          packetMeta: emptyArrAttempt.meta,
          passages: [],
          nodes: [],
          edges: [],
          memoryReferences: [],
          payload: emptyArrAttempt.payload,
          tokensIn,
          tokensOut: emptyArrAttempt.tokensOut,
          estimatedTokens: emptyArrAttempt.tokensOut,
          maxTokens,
          truncated: true,
        };
      }
    }
  } else {
    // 2a. Try whole passages with all nodes (pCount = len .. 1)
    for (let pCount = allPassages.length; pCount >= 1; pCount -= 1) {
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
          memoryReferences: allMemories,
          payload: attempt.payload,
          tokensIn,
          tokensOut: attempt.tokensOut,
          estimatedTokens: attempt.tokensOut,
          maxTokens,
          truncated: true,
        };
      }
    }

    // 2b. Prioritize the top passage over non-focal neighbor nodes:
    //     try whole top passage with focalOnly, then binary-search longest sentence/line prefix.
    if (allPassages.length > 0) {
      const focalOnlyNodes = input.focalNodeId ? sortedNodes.slice(0, 1) : [];
      const topPassage = allPassages[0];
      const nodeCandidates: LoreContextNode[][] = focalOnlyNodes.length > 0
        ? [focalOnlyNodes, []]
        : [[]];

      for (const candNodes of nodeCandidates) {
        const wholeAttempt = settleCandidate(
          normalizedInput,
          tokensIn,
          candNodes,
          [],
          [topPassage],
          true,
          true,
        );
        if (fitsHardBudget(wholeAttempt.text, maxTokens)) {
          return {
            text: wholeAttempt.text,
            packetMeta: wholeAttempt.meta,
            passages: [topPassage],
            nodes: candNodes,
            edges: [],
            memoryReferences: allMemories,
            payload: wholeAttempt.payload,
            tokensIn,
            tokensOut: wholeAttempt.tokensOut,
            estimatedTokens: wholeAttempt.tokensOut,
            maxTokens,
            truncated: true,
          };
        }

        // Binary-search longest clean sentence- or line-bounded prefix
        let lo = 24;
        let hi = topPassage.text.length - 1;
        let bestPrefix: { text: string; meta: RunePacketMeta; tokensOut: number; passage: RunePacketPassageItem; payload?: Record<string, unknown> } | null = null;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const prefixText = trimPassageToSentenceOrLineBoundary(topPassage.text, mid);
          if (!prefixText) {
            lo = mid + 1;
            continue;
          }
          const prefixPassage: RunePacketPassageItem = { ...topPassage, text: prefixText };
          const attempt = settleCandidate(
            normalizedInput,
            tokensIn,
            candNodes,
            [],
            [prefixPassage],
            true,
            true,
          );
          if (fitsHardBudget(attempt.text, maxTokens)) {
            bestPrefix = { text: attempt.text, meta: attempt.meta, tokensOut: attempt.tokensOut, passage: prefixPassage, payload: attempt.payload };
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        if (bestPrefix) {
          return {
            text: bestPrefix.text,
            packetMeta: bestPrefix.meta,
            passages: [bestPrefix.passage],
            nodes: candNodes,
            edges: [],
            memoryReferences: allMemories,
            payload: bestPrefix.payload,
            tokensIn,
            tokensOut: bestPrefix.tokensOut,
            estimatedTokens: bestPrefix.tokensOut,
            maxTokens,
            truncated: true,
          };
        }
      }
    }

    // 2c. Fall back to empty passages[] with all nodes if no clean prefix fit
    const emptyAttempt = settleCandidate(
      normalizedInput,
      tokensIn,
      sortedNodes,
      sortedEdges,
      [],
      true,
      true,
    );
    if (fitsHardBudget(emptyAttempt.text, maxTokens)) {
      return {
        text: emptyAttempt.text,
        packetMeta: emptyAttempt.meta,
        passages: [],
        nodes: sortedNodes,
        edges: filterEdgesForNodes(sortedEdges, sortedNodes),
        memoryReferences: allMemories,
        payload: emptyAttempt.payload,
        tokensIn,
        tokensOut: emptyAttempt.tokensOut,
        estimatedTokens: emptyAttempt.tokensOut,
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
    const attempt = settleCandidate(
      normalizedInput,
      tokensIn,
      keptNodes,
      keptEdges,
      [],
      true,
      !normalizedInput.customPayload,
      undefined,
      [],
    );
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: [],
        nodes: keptNodes,
        edges: keptEdges,
        memoryReferences: [],
        payload: attempt.payload,
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // 4. Omit @PACKET_PAYLOAD, keeping @PACKET_META (+ optional focal @NODE / compact @SHADOW)
  const focalOnly = input.focalNodeId ? sortedNodes.slice(0, 1) : [];
  for (const candNodes of [focalOnly, [] as LoreContextNode[]]) {
    const attempt = settleCandidate(normalizedInput, tokensIn, candNodes, [], [], true, false, undefined, []);
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: [],
        nodes: candNodes,
        edges: [],
        memoryReferences: [],
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }
  const compactShadows = input.shadowBlock ? buildCompactShadowBlocks(input.shadowBlock) : [];
  for (const compactSb of compactShadows) {
    const attempt = settleCandidate(normalizedInput, tokensIn, [], [], [], true, false, undefined, [], compactSb);
    if (fitsHardBudget(attempt.text, maxTokens)) {
      return {
        text: attempt.text,
        packetMeta: attempt.meta,
        passages: [],
        nodes: [],
        edges: [],
        memoryReferences: [],
        tokensIn,
        tokensOut: attempt.tokensOut,
        estimatedTokens: attempt.tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // 5. Ultra-tight budget fallback: preserve compact valid @PACKET_META on ALL packet types.
  //    When a shadowBlock (e.g. proposal_staging) is present, try keeping a compact @SHADOW alongside @PACKET_META first.
  const baseHash = buildStableContentHash(
    input.packetType,
    input.epistemicAuthority,
    normalizedProducer,
    input.contextRevision,
    input.boundaryState,
    [],
    [],
    [],
    true,
  );
  const compactCandidates: Array<{ tier: 'tier_b' | 'tier_c'; shadow?: LoreShadowBlock }> = [];
  if (compactShadows.length > 0) {
    compactCandidates.push({ tier: 'tier_b', shadow: compactShadows[0] });
    compactCandidates.push({ tier: 'tier_b', shadow: compactShadows[1] });
    compactCandidates.push({ tier: 'tier_c', shadow: compactShadows[1] });
  }
  compactCandidates.push({ tier: 'tier_b' });
  compactCandidates.push({ tier: 'tier_c' });

  for (const cand of compactCandidates) {
    let tokensOut = 0;
    let text = '';
    let compactMeta: RunePacketMeta = {
      packetType: input.packetType,
      deliveryMode: 'full',
      epistemicAuthority: input.epistemicAuthority,
      canonMutationAllowed: false,
      contextRevision: input.contextRevision,
      contentHash: baseHash,
      producer: normalizedProducer,
      sourceIds: [],
      boundaryState: input.boundaryState,
      epistemicPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.epistemicPermMilli))),
      causalPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.causalPermMilli))),
      ...(input.summaryDigest !== undefined ? { summaryDigest: input.summaryDigest } : {}),
      tokensIn,
      tokensOut: 0,
      estimatedTokens: 0,
      maxTokens,
      truncated: true,
      wireCompact: cand.tier,
    };
    for (let pass = 0; pass < 4; pass += 1) {
      compactMeta = { ...compactMeta, tokensOut, estimatedTokens: tokensOut };
      const compactDoc: LoreContextDocument = {
        version: LORE_CONTEXT_VERSION,
        nodes: [],
        edges: [],
        simulationState: null,
        activeEvent: null,
        memoryReferences: [],
        ...(cand.shadow ? { shadowBlock: cand.shadow } : {}),
        packetMeta: compactMeta,
      };
      text = serializeRuneContext(compactDoc, { header: '@RUNE_CONTEXT' });
      const measured = estimateTokenCount(text);
      if (measured === tokensOut) break;
      tokensOut = measured;
    }
    if (fitsHardBudget(text, maxTokens)) {
      return {
        text,
        packetMeta: compactMeta,
        passages: [],
        nodes: [],
        edges: [],
        memoryReferences: [],
        tokensIn,
        tokensOut,
        estimatedTokens: tokensOut,
        maxTokens,
        truncated: true,
      };
    }
  }

  // Absolute floor for impossibly small budgets (< ~55 tokens)
  const floorText = `@RUNE_CONTEXT ${LORE_CONTEXT_VERSION}`;
  const floorTokensOut = estimateTokenCount(floorText);
  return {
    text: floorText,
    packetMeta: {
      packetType: input.packetType,
      deliveryMode: 'full',
      epistemicAuthority: input.epistemicAuthority,
      canonMutationAllowed: false,
      contextRevision: input.contextRevision,
      contentHash: baseHash,
      producer: normalizedProducer,
      sourceIds: [],
      boundaryState: input.boundaryState,
      epistemicPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.epistemicPermMilli))),
      causalPermMilli: Math.max(0, Math.min(1000, Math.trunc(input.causalPermMilli))),
      ...(input.summaryDigest !== undefined ? { summaryDigest: input.summaryDigest } : {}),
      tokensIn,
      tokensOut: floorTokensOut,
      estimatedTokens: floorTokensOut,
      maxTokens,
      truncated: true,
    },
    passages: [],
    nodes: [],
    edges: [],
    memoryReferences: [],
    tokensIn,
    tokensOut: floorTokensOut,
    estimatedTokens: floorTokensOut,
    maxTokens,
    truncated: true,
  };
}

export interface ProposalStageResult {
  readonly ok: boolean;
  readonly status: 'rejected' | 'staged' | 'quarantined';
  readonly stagedInShadow: boolean;
  readonly stagingPersistence: 'disk_shadow_sidecar' | 'session_memory_only';
  readonly stagingFile?: string;
  readonly queuedCount: number;
  readonly commitOpsCount: 0;
  readonly rejectReasons: readonly string[];
  readonly quarantineReasons: readonly string[];
  readonly text: string;
  readonly packetMeta?: RunePacketMeta;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly estimatedTokens: number;
  readonly maxTokens: number;
  readonly truncated: boolean;
}

/**
 * Stateless 3-tier immune gate for two-way Proposal packets:
 *  Tier 1: Hard reject BEFORE shadowBlock (missing/spoofed origin, missing/stale digest, nonexistent/sealed passage/target ref).
 *  Tier 2: Quarantine IN shadowBlock (contested claim, uncited [TBD] fill, exceeds epistemicPermMilli).
 *  Tier 3: Zero auto-commit (commitOpsCount === 0; persisted only to non-canon sidecar odin-proposal-shadow-queue.json when writable).
 */
export function evaluateAndStageProposal(
  session: object,
  world: CoreWorldState,
  opts: {
    readonly observer: string;
    readonly role: ObserverRole;
    readonly contextRevision: number;
    readonly rawProposal: string | Readonly<Record<string, unknown>> | undefined;
    readonly maxTokens: number;
    readonly readCardBoxContent: (card: CoreCardRecord) => string;
    readonly shadowQueuePath?: string;
    readonly readOnly?: boolean;
  },
): ProposalStageResult {
  const maxTokens = Math.max(64, Math.trunc(opts.maxTokens));
  const state = getSessionPacketState(session);
  hydrateSessionShadowProposals(session, opts.shadowQueuePath);
  const canPersistDisk = Boolean(opts.shadowQueuePath && !opts.readOnly);
  let raw: Readonly<Record<string, unknown>> = {};
  if (typeof opts.rawProposal === 'string') {
    const parsed = parseRuneContext(opts.rawProposal);
    if (
      !parsed.valid ||
      parsed.mode !== 'context' ||
      parsed.document.packetMeta?.packetType !== 'proposal' ||
      !parsed.document.packetPayload
    ) {
      const reasons = parsed.diagnostics.length > 0
        ? parsed.diagnostics.map((d) => `invalid_proposal_rune_context:${d.code}`)
        : ['invalid_proposal_rune_context:expected_proposal_packet'];
      const rejectText = `[Immune Gate Rejected] commitOpsCount=0 stagedInShadow=false reasons=${reasons.join(', ')}`;
      const tokensOut = estimateTokenCount(rejectText);
      return {
        ok: false,
        status: 'rejected',
        stagedInShadow: false,
        stagingPersistence: canPersistDisk ? 'disk_shadow_sidecar' : 'session_memory_only',
        ...(canPersistDisk ? { stagingFile: PROPOSAL_SHADOW_SIDECAR_FILENAME } : {}),
        queuedCount: state.shadowProposals.length,
        commitOpsCount: 0,
        rejectReasons: reasons,
        quarantineReasons: [],
        text: rejectText,
        tokensIn: estimateTokenCount(opts.rawProposal.slice(0, 400)),
        tokensOut,
        estimatedTokens: tokensOut,
        maxTokens,
        truncated: false,
      };
    }
    raw = parsed.document.packetPayload;
  } else if (opts.rawProposal && typeof opts.rawProposal === 'object') {
    raw = opts.rawProposal;
  }
  const origin = typeof raw.origin === 'string' ? raw.origin.trim() : '';
  const parentEnvelopeDigest = typeof raw.parentEnvelopeDigest === 'string' ? raw.parentEnvelopeDigest.trim() : '';
  const targetScope = typeof raw.targetScope === 'string' ? raw.targetScope.trim() : '';
  const rawCandidates = Array.isArray(raw.candidates) ? raw.candidates : [];
  const riskFlags = Array.isArray(raw.riskFlags)
    ? raw.riskFlags.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : [];
  const tokensIn = computeTokensIn([origin, targetScope, JSON.stringify(rawCandidates).slice(0, 400)]);

  const rejectReasons: string[] = [];
  if (!origin) {
    rejectReasons.push('missing_origin');
  } else if (origin.toLowerCase() === 'creator:odin') {
    rejectReasons.push('spoofed_origin_creator_odin');
  }

  if (!parentEnvelopeDigest) {
    rejectReasons.push('missing_parent_envelope_digest');
  } else {
    const digestRev = state.validEnvelopeDigests.get(parentEnvelopeDigest);
    if (digestRev === undefined) {
      rejectReasons.push('unknown_parent_envelope_digest');
    } else if (digestRev !== opts.contextRevision) {
      rejectReasons.push(`stale_parent_envelope_digest:${digestRev}!=${opts.contextRevision}`);
    }
  }

  if (!targetScope) {
    rejectReasons.push('missing_target_scope');
  }

  const candidates: RuneProposalCandidate[] = [];
  if (rawCandidates.length === 0) {
    rejectReasons.push('empty_candidates');
  } else {
    for (let i = 0; i < rawCandidates.length; i += 1) {
      const c = rawCandidates[i];
      if (!c || typeof c !== 'object' || Array.isArray(c)) {
        rejectReasons.push(`invalid_candidate_${i}`);
        continue;
      }
      const cr = c as Record<string, unknown>;
      const refs = Array.isArray(cr.evidenceRefs)
        ? cr.evidenceRefs.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).map((r) => r.trim())
        : null;
      if (!refs) {
        rejectReasons.push(`invalid_evidence_refs_${i}`);
        continue;
      }
      for (const ref of refs) {
        const rawCard = world.cards.get(ref);
        const masked = applyHeimdallRoleMask(world, rawCard, opts.observer, opts.role);
        if (!masked) {
          rejectReasons.push(`nonexistent_or_sealed_evidence_ref:${ref}`);
        }
      }
      // Fail-closed targetNuid existence & Heimdall seal check (BEFORE shadowBlock)
      const tNuidRaw = typeof cr.targetNuid === 'string' ? cr.targetNuid.trim() : '';
      if (tNuidRaw) {
        const rawTarget = world.cards.get(tNuidRaw);
        const targetMasked = applyHeimdallRoleMask(world, rawTarget, opts.observer, opts.role);
        if (!targetMasked) {
          rejectReasons.push(`nonexistent_or_sealed_target_nuid:${tNuidRaw}`);
        }
      }
      candidates.push({
        ...(typeof cr.id === 'string' ? { id: cr.id } : {}),
        ...(tNuidRaw ? { targetNuid: tNuidRaw } : {}),
        ...(typeof cr.field === 'string' ? { field: cr.field } : {}),
        ...(typeof cr.proposedValue === 'string' ? { proposedValue: cr.proposedValue } : {}),
        ...(typeof cr.claim === 'string' ? { claim: cr.claim } : {}),
        ...(typeof cr.fillsTbd === 'boolean' ? { fillsTbd: cr.fillsTbd } : {}),
        ...(typeof cr.requiredPermMilli === 'number' && Number.isFinite(cr.requiredPermMilli)
          ? { requiredPermMilli: Math.trunc(cr.requiredPermMilli) }
          : {}),
        evidenceRefs: refs,
      });
    }
  }

  // Tier 1: Hard reject BEFORE shadowBlock
  if (rejectReasons.length > 0) {
    const rejectText = `[Immune Gate Rejected] commitOpsCount=0 stagedInShadow=false reasons=${rejectReasons.join(', ')}`;
    const tokensOut = estimateTokenCount(rejectText);
    return {
      ok: false,
      status: 'rejected',
      stagedInShadow: false,
      stagingPersistence: canPersistDisk ? 'disk_shadow_sidecar' : 'session_memory_only',
      ...(canPersistDisk ? { stagingFile: PROPOSAL_SHADOW_SIDECAR_FILENAME } : {}),
      queuedCount: state.shadowProposals.length,
      commitOpsCount: 0,
      rejectReasons,
      quarantineReasons: [],
      text: rejectText,
      tokensIn,
      tokensOut,
      estimatedTokens: tokensOut,
      maxTokens,
      truncated: false,
    };
  }

  // Tier 2: Quarantine checks against visible passages & Heimdall role-masked permissions
  const quarantineReasons: string[] = [];
  const visiblePassages: ReasoningPassageInput[] = [];
  const knownEntities: string[] = [];
  let idx = 0;
  for (const rawCard of world.cards.values()) {
    const masked = applyHeimdallRoleMask(world, rawCard, opts.observer, opts.role);
    if (!masked) continue;
    if ((masked.card.tags ?? []).includes('yggdrasil-passage')) {
      visiblePassages.push({
        passageId: masked.card.nuid,
        text: opts.readCardBoxContent(masked.card),
        title: masked.card.title,
        storyOrderBase: idx * 1000,
        boundary: masked.card.boundary ?? null,
        parentPlaceNuid: masked.card.parentPlaceNuid ?? null,
      });
      idx += 1;
    } else if (masked.card.title.trim()) {
      knownEntities.push(masked.card.title.trim());
    }
  }
  const extracted = extractClaimsFromPassages(visiblePassages, {
    observerRole: opts.role,
    world,
    knownEntities,
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  const contra = checkClaimContradictions(extracted.claims, {
    wordTables: NEUTRAL_TEST_WORD_TABLES,
  });
  const contestedSubjects = new Set(contra.conflicts.map((cf) => cf.subject.toLowerCase()));
  const rolePerm = roleCeilingEpistemicPerm(opts.role);

  for (let i = 0; i < candidates.length; i += 1) {
    const cand = candidates[i];
    if (cand.fillsTbd === true && cand.evidenceRefs.length === 0) {
      quarantineReasons.push(`uncited_tbd_fill:${i}`);
    }
    if (cand.targetNuid) {
      const targetMask = applyHeimdallRoleMask(world, world.cards.get(cand.targetNuid), opts.observer, opts.role);
      if (targetMask) {
        if (cand.field && cand.evidenceRefs.length === 0) {
          const curVal = String(targetMask.card.fields?.[cand.field] ?? '');
          if (curVal.includes('[TBD')) {
            quarantineReasons.push(`uncited_tbd_fill:${cand.targetNuid}.${cand.field}`);
          }
        }
        if (
          targetMask.epistemicPermMilli < 500 ||
          (cand.requiredPermMilli !== undefined && cand.requiredPermMilli > targetMask.epistemicPermMilli)
        ) {
          quarantineReasons.push(`exceeds_epistemic_perm:${cand.targetNuid}`);
        }
      }
    }
    if (cand.requiredPermMilli !== undefined && cand.requiredPermMilli > rolePerm) {
      quarantineReasons.push(`exceeds_role_perm:${i}`);
    }
    const textBlob = `${cand.claim ?? ''} ${cand.proposedValue ?? ''}`.toLowerCase();
    for (const subj of contestedSubjects) {
      if (subj && textBlob.includes(subj)) {
        quarantineReasons.push(`touches_contested_claim:${subj}`);
      }
    }
    if (contra.conflicts.some((cf) => (
      cand.evidenceRefs.includes(cf.passageAId) || cand.evidenceRefs.includes(cf.passageBId)
    ))) {
      quarantineReasons.push(`cites_contested_passage:${i}`);
    }
  }

  const dedupQuarantine = [...new Set(quarantineReasons)].sort(compareCodeUnit);
  const status: 'staged' | 'quarantined' = dedupQuarantine.length > 0 ? 'quarantined' : 'staged';

  // Tier 3: Zero auto-commit — stage ONLY in non-canon shadowProposals (+ atomic sidecar when writable)
  appendCappedShadowProposal(state, {
    candidates,
    commitOpsCount: 0,
    origin,
    parentEnvelopeDigest,
    quarantineReasons: dedupQuarantine,
    riskFlags,
    status,
    targetScope,
  });

  let stagingPersistence: 'disk_shadow_sidecar' | 'session_memory_only' = 'session_memory_only';
  if (canPersistDisk && opts.shadowQueuePath) {
    try {
      saveProposalShadowSidecar(opts.shadowQueuePath, state.shadowProposals);
      stagingPersistence = 'disk_shadow_sidecar';
    } catch {
      stagingPersistence = 'session_memory_only';
    }
  }

  const shadowPayload: Record<string, unknown> = {
    candidates,
    commitOpsCount: 0,
    origin,
    parentEnvelopeDigest,
    quarantineReasons: dedupQuarantine,
    riskFlags,
    status,
    targetScope,
  };
  const persistenceLabel = stagingPersistence === 'disk_shadow_sidecar'
    ? `disk_shadow_sidecar (${PROPOSAL_SHADOW_SIDECAR_FILENAME}, cap ${MAX_SHADOW_PROPOSALS})`
    : `session-memory shadowBlock (cap ${MAX_SHADOW_PROPOSALS})`;
  const shadowBlock: LoreShadowBlock = {
    purpose: 'proposal_staging',
    systemNote: status === 'quarantined'
      ? `Quarantined in ${persistenceLabel}; commitOpsCount=0.`
      : `Staged in ${persistenceLabel}; commitOpsCount=0.`,
    fields: {
      commitOpsCount: '0',
      origin,
      parentEnvelopeDigest,
      quarantineCount: String(dedupQuarantine.length),
      stagingPersistence,
      status,
      targetScope,
    },
  };

  const sourceIds = [...new Set(candidates.flatMap((c) => c.evidenceRefs))].sort(compareCodeUnit);
  const pkt = serializeMcpContextPacket({
    packetType: 'proposal',
    epistemicAuthority: 'unverified_proposal',
    producer: origin,
    contextRevision: opts.contextRevision,
    boundaryState: status === 'quarantined' ? 'isolated' : 'open',
    epistemicPermMilli: rolePerm,
    causalPermMilli: 0,
    queryTextArgs: [origin, targetScope],
    maxTokens,
    nodes: [],
    edges: [],
    passages: [],
    sourceIds,
    customPayload: shadowPayload,
    shadowBlock,
  });

  return {
    ok: true,
    status,
    stagedInShadow: true,
    stagingPersistence,
    ...(stagingPersistence === 'disk_shadow_sidecar' ? { stagingFile: PROPOSAL_SHADOW_SIDECAR_FILENAME } : {}),
    queuedCount: state.shadowProposals.length,
    commitOpsCount: 0,
    rejectReasons: [],
    quarantineReasons: dedupQuarantine,
    text: pkt.text,
    packetMeta: pkt.packetMeta,
    tokensIn: pkt.tokensIn,
    tokensOut: pkt.tokensOut,
    estimatedTokens: pkt.estimatedTokens,
    maxTokens: pkt.maxTokens,
    truncated: pkt.truncated,
  };
}

/**
 * Read-only listing of staged/quarantined Proposal shadow entries wrapped in @RUNE_CONTEXT 1.
 * Hydrates from the non-canon sidecar once per session so staged reviews survive restarts.
 * Restricted strictly to role === 'creator' to close claim-text side channels; badges packets as unverified_proposal.
 */
export function listStagedProposals(
  session: object,
  _world: CoreWorldState,
  opts: {
    readonly shadowQueuePath?: string;
    readonly readOnly?: boolean;
    readonly contextRevision: number;
    readonly maxTokens: number;
    readonly observer: string;
    readonly role: ObserverRole;
  },
): McpPacketBuildResult & {
  readonly proposals: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly queuedCount: number;
  readonly restricted?: boolean;
  readonly stagingPersistence: 'disk_shadow_sidecar' | 'session_memory_only';
  readonly stagingFile?: string;
} {
  const isCreator = opts.role === 'creator';
  const stagingPersistence: 'disk_shadow_sidecar' | 'session_memory_only' =
    opts.shadowQueuePath && !opts.readOnly ? 'disk_shadow_sidecar' : 'session_memory_only';

  if (!isCreator) {
    const restrictedShadow: LoreShadowBlock = {
      purpose: 'proposal_staging',
      systemNote: 'Proposal shadow queue restricted to creator role; commitOpsCount=0.',
      fields: {
        commitOpsCount: '0',
        queuedCount: '0',
        restricted: 'true',
        stagingPersistence,
        status: 'restricted',
      },
    };
    const pkt = serializeMcpContextPacket({
      packetType: 'proposal',
      epistemicAuthority: 'unverified_proposal',
      producer: 'odin_muninn',
      contextRevision: opts.contextRevision,
      boundaryState: 'isolated',
      epistemicPermMilli: roleCeilingEpistemicPerm(opts.role),
      causalPermMilli: 0,
      queryTextArgs: [],
      maxTokens: Math.max(64, Math.trunc(opts.maxTokens)),
      nodes: [],
      edges: [],
      passages: [],
      customPayload: {
        commitOpsCount: 0,
        proposals: [],
        queuedCount: 0,
        restricted: true,
        stagingCap: MAX_SHADOW_PROPOSALS,
        stagingPersistence,
      },
      shadowBlock: restrictedShadow,
    });
    return {
      ...pkt,
      proposals: [],
      queuedCount: 0,
      restricted: true,
      stagingPersistence,
      ...(opts.shadowQueuePath ? { stagingFile: PROPOSAL_SHADOW_SIDECAR_FILENAME } : {}),
    };
  }

  const visibleProposals = hydrateSessionShadowProposals(session, opts.shadowQueuePath);
  const hasQuarantined = visibleProposals.some((p) => p.status === 'quarantined');
  const shadowBlock: LoreShadowBlock = {
    purpose: 'proposal_staging',
    systemNote: `Proposal shadow queue (${visibleProposals.length} visible; ${stagingPersistence}); commitOpsCount=0.`,
    fields: {
      commitOpsCount: '0',
      queuedCount: String(visibleProposals.length),
      stagingPersistence,
      status: 'queue_listing',
    },
  };
  const pkt = serializeMcpContextPacket({
    packetType: 'proposal',
    epistemicAuthority: 'unverified_proposal',
    producer: 'odin_muninn',
    contextRevision: opts.contextRevision,
    boundaryState: hasQuarantined ? 'isolated' : 'open',
    epistemicPermMilli: roleCeilingEpistemicPerm(opts.role),
    causalPermMilli: 0,
    queryTextArgs: [],
    maxTokens: Math.max(64, Math.trunc(opts.maxTokens)),
    nodes: [],
    edges: [],
    passages: [],
    customPayload: {
      commitOpsCount: 0,
      proposals: visibleProposals,
      queuedCount: visibleProposals.length,
      stagingCap: MAX_SHADOW_PROPOSALS,
      stagingPersistence,
    },
    shadowBlock,
  });
  return {
    ...pkt,
    proposals: visibleProposals,
    queuedCount: visibleProposals.length,
    stagingPersistence,
    ...(opts.shadowQueuePath ? { stagingFile: PROPOSAL_SHADOW_SIDECAR_FILENAME } : {}),
  };
}

/**
 * Build an opt-in @RUNE_CONTEXT 1 Delta packet (r1 -> r2) with minimal endpoint stubs
 * for unchanged r1 nodes touched by addedEdges so strict parseRuneContext stays valid.
 * Returns null if the delta exceeds maxTokens (caller falls back to full Context).
 */
export function buildRuneContextDeltaPacket(
  baseDoc: LoreContextDocument,
  targetDoc: LoreContextDocument,
  maxTokens: number,
  tokensIn: number,
): McpPacketBuildResult | null {
  const baseMeta = baseDoc.packetMeta;
  const targetMeta = targetDoc.packetMeta;
  if (!baseMeta || !targetMeta) return null;
  const fromRevision = baseMeta.contextRevision;
  const toRevision = targetMeta.contextRevision;
  if (fromRevision > toRevision) return null;

  const baseNodes = new Map<string, LoreContextNode>(baseDoc.nodes.map((n) => [n.id, n]));
  const targetNodes = new Map<string, LoreContextNode>(targetDoc.nodes.map((n) => [n.id, n]));
  const addedNodes: LoreContextNode[] = [];
  const updatedNodes: LoreContextNode[] = [];
  const removedNodeIds: string[] = [];

  for (const [id, tNode] of targetNodes.entries()) {
    const bNode = baseNodes.get(id);
    if (!bNode) {
      addedNodes.push(tNode);
    } else if (JSON.stringify(bNode) !== JSON.stringify(tNode)) {
      updatedNodes.push(tNode);
    }
  }
  for (const id of baseNodes.keys()) {
    if (!targetNodes.has(id)) removedNodeIds.push(id);
  }
  addedNodes.sort((a, b) => compareCodeUnit(a.id, b.id));
  updatedNodes.sort((a, b) => compareCodeUnit(a.id, b.id));
  removedNodeIds.sort(compareCodeUnit);

  const baseEdges = new Map<string, LoreContextEdge>(baseDoc.edges.map((e) => [e.id, e]));
  const targetEdges = new Map<string, LoreContextEdge>(targetDoc.edges.map((e) => [e.id, e]));
  const addedEdges: LoreContextEdge[] = [];
  const removedEdgeIds: string[] = [];
  for (const [id, tEdge] of targetEdges.entries()) {
    const bEdge = baseEdges.get(id);
    if (!bEdge || JSON.stringify(bEdge) !== JSON.stringify(tEdge)) {
      addedEdges.push(tEdge);
    }
  }
  for (const id of baseEdges.keys()) {
    if (!targetEdges.has(id)) removedEdgeIds.push(id);
  }
  addedEdges.sort((a, b) => compareCodeUnit(a.id, b.id));
  removedEdgeIds.sort(compareCodeUnit);

  // Build minimal endpoint stubs for unchanged r1 nodes referenced by addedEdges
  const changedNodeIds = new Set<string>([...addedNodes.map((n) => n.id), ...updatedNodes.map((n) => n.id)]);
  const stubIdSet = new Set<string>();
  for (const e of addedEdges) {
    if (!changedNodeIds.has(e.source) && baseNodes.has(e.source)) stubIdSet.add(e.source);
    if (!changedNodeIds.has(e.target) && baseNodes.has(e.target)) stubIdSet.add(e.target);
  }
  const stubIds = [...stubIdSet].sort(compareCodeUnit);
  const endpointStubs: RuneDeltaEndpointStub[] = stubIds.map((id) => ({
    id,
    revision: fromRevision,
    zoom: 0,
    stub: true,
  }));
  const stubWireNodes: LoreContextNode[] = stubIds.map((id) => ({
    id,
    type: 'Stub',
    label: id,
    canonicalFacts: { revision: fromRevision, stub: true },
    tags: ['delta-endpoint-stub'],
    utilities: {},
    zoom: 0,
  }));

  // Passage diffs
  const basePassagesRaw = Array.isArray(baseDoc.packetPayload?.passages)
    ? (baseDoc.packetPayload!.passages as RunePacketPassageItem[])
    : [];
  const targetPassagesRaw = Array.isArray(targetDoc.packetPayload?.passages)
    ? (targetDoc.packetPayload!.passages as RunePacketPassageItem[])
    : [];
  const basePassages = new Map(basePassagesRaw.map((p) => [p.passageId, p]));
  const targetPassages = new Map(targetPassagesRaw.map((p) => [p.passageId, p]));
  const addedPassages: RunePacketPassageItem[] = [];
  const updatedPassages: RunePacketPassageItem[] = [];
  const removedPassageIds: string[] = [];
  for (const [id, tp] of targetPassages.entries()) {
    const bp = basePassages.get(id);
    if (!bp) addedPassages.push(tp);
    else if (JSON.stringify(bp) !== JSON.stringify(tp)) updatedPassages.push(tp);
  }
  for (const id of basePassages.keys()) {
    if (!targetPassages.has(id)) removedPassageIds.push(id);
  }
  removedPassageIds.sort(compareCodeUnit);
  const passageOrder = targetPassagesRaw.map((p) => p.passageId);

  const wireNodes = [...addedNodes, ...updatedNodes, ...stubWireNodes].sort((a, b) => compareCodeUnit(a.id, b.id));
  const orderChanged =
    JSON.stringify(basePassagesRaw.map((p) => p.passageId)) !== JSON.stringify(passageOrder);
  const needsPassageOrder =
    addedPassages.length > 0 || removedPassageIds.length > 0 || orderChanged;
  const addedEdgeIds = addedEdges.map((e) => e.id);
  const addedNodeIds = addedNodes.map((n) => n.id);
  const updatedNodeIds = updatedNodes.map((n) => n.id);
  const payload: Record<string, unknown> = {
    snapshotHash: targetMeta.contentHash,
    targetTokensOut: targetMeta.tokensOut,
    ...(addedEdgeIds.length > 0 ? { addedEdges: addedEdgeIds } : {}),
    ...(addedNodeIds.length > 0 ? { addedNodes: addedNodeIds } : {}),
    ...(endpointStubs.length > 0 ? { endpointStubs } : {}),
    ...(removedEdgeIds.length > 0 ? { removedEdgeIds } : {}),
    ...(removedNodeIds.length > 0 ? { removedNodeIds } : {}),
    ...(updatedNodeIds.length > 0 ? { updatedNodes: updatedNodeIds } : {}),
    ...(targetMeta.truncated ? { targetTruncated: true } : {}),
    ...(addedPassages.length > 0 ? { addedPassages } : {}),
    ...(updatedPassages.length > 0 ? { updatedPassages } : {}),
    ...(removedPassageIds.length > 0 ? { removedPassageIds } : {}),
    ...(needsPassageOrder ? { passageOrder } : {}),
  };
  if (typeof targetDoc.packetPayload?.query === 'string') payload.query = targetDoc.packetPayload.query;
  if (typeof targetDoc.packetPayload?.focalTitle === 'string') payload.focalTitle = targetDoc.packetPayload.focalTitle;
  if (typeof targetDoc.packetPayload?.note === 'string') payload.note = targetDoc.packetPayload.note;

  let tokensOut = 0;
  let text = '';
  let deltaMeta: RunePacketMeta = {
    packetType: 'context',
    deliveryMode: 'delta',
    fromRevision,
    toRevision,
    epistemicAuthority: 'canon',
    canonMutationAllowed: false,
    contextRevision: toRevision,
    contentHash: fnv1a64Hex(JSON.stringify({ f: fromRevision, t: toRevision, sh: targetMeta.contentHash, ae: addedEdges.map((e) => e.id), re: removedEdgeIds, rn: removedNodeIds })),
    producer: targetMeta.producer,
    sourceIds: targetMeta.sourceIds,
    boundaryState: targetMeta.boundaryState,
    epistemicPermMilli: targetMeta.epistemicPermMilli,
    causalPermMilli: targetMeta.causalPermMilli,
    ...(targetMeta.summaryDigest !== undefined ? { summaryDigest: targetMeta.summaryDigest } : {}),
    tokensIn,
    tokensOut: 0,
    estimatedTokens: 0,
    maxTokens,
    truncated: false,
  };

  for (let pass = 0; pass < 3; pass += 1) {
    deltaMeta = { ...deltaMeta, tokensOut, estimatedTokens: tokensOut };
    const doc: LoreContextDocument = {
      version: LORE_CONTEXT_VERSION,
      nodes: wireNodes,
      edges: addedEdges,
      simulationState: null,
      activeEvent: null,
      memoryReferences: [],
      packetMeta: deltaMeta,
      packetPayload: payload,
    };
    text = serializeRuneContext(doc, { header: '@RUNE_CONTEXT' });
    const measured = estimateTokenCount(text);
    if (measured === tokensOut) break;
    tokensOut = measured;
  }

  if (!fitsHardBudget(text, maxTokens)) return null;
  return {
    text,
    packetMeta: deltaMeta,
    passages: targetPassagesRaw,
    nodes: wireNodes,
    edges: addedEdges,
    memoryReferences: [],
    payload,
    tokensIn,
    tokensOut,
    estimatedTokens: tokensOut,
    maxTokens,
    truncated: false,
  };
}
