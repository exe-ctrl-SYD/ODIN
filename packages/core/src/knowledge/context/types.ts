export const LORE_CONTEXT_VERSION = 1 as const;
export const RUNE_CONTEXT_VERSION = LORE_CONTEXT_VERSION;
export type RuneContextHeader = '@RUNE_CONTEXT' | '@CONTEXT' | '@LORE_CONTEXT';
export type LoreContextVersion = typeof LORE_CONTEXT_VERSION;
export type RuneContextVersion = LoreContextVersion;
export type LoreScalar = string | number | boolean | null;
export type RuneScalar = LoreScalar;
export type LoreCanonicalFacts = Readonly<Record<string, LoreScalar>>;
export type RuneCanonicalFacts = LoreCanonicalFacts;

export interface LoreContextNode {
  id: string;
  type: string;
  label: string;
  canonicalFacts: LoreCanonicalFacts;
  tags: readonly string[];
  utilities: Readonly<Record<string, number>>;
  zoom?: 0 | 1 | 2;
  boundary?: {
    state: 'open' | 'sealed' | 'isolated' | 'breached' | 'abstract';
    epistemicPermMilli: number;
    causalPermMilli: number;
    summaryDigest?: string;
  };
  axes?: readonly string[];
  gauges?: ReadonlyArray<{ label: string; current: number; ceiling: number | string }>;
  kinetics?: {
    tbdUncertaintyMilli: number;
    causalRiskMilli: number;
    salienceMilli: number;
  };
  tbdCount?: number;
  openTaskCount?: number;
}

export interface LoreContextEdge {
  id: string;
  source: string;
  relation: string;
  target: string;
  direction: 'forward' | 'reverse' | 'bidirectional';
  axis?: 'spatial' | 'taxonomic' | 'compositional' | 'scope' | 'causal' | 'temporal' | 'epistemic' | 'semantic' | 'associative';
}

export interface LoreSimulationState {
  cycleId: string;
  cycleIndex: number;
  seed: number;
}

export interface LoreActiveEvent {
  id: string;
  type: string;
  subjectId: string;
  participantIds: readonly string[];
  facts: LoreCanonicalFacts;
}

export interface LoreMemoryReference {
  id: string;
  summary: string;
  sourceEventIds: readonly string[];
  /** Immutable source revision, when this memory is canon-backed. */
  contextRevision?: number;
  /** Provider-neutral origin retained for audit and replay. */
  provenance?: string;
}

export interface LoreShadowBlock {
  purpose: string;
  systemNote: string;
  fields: Readonly<Record<string, string>>;
}

export type PacketType = 'context' | 'reasoning' | 'gap' | 'proposal';
export type DeliveryMode = 'full' | 'delta';
export type EpistemicAuthority = 'canon' | 'derived_receipt' | 'absence_map' | 'unverified_proposal';
export type BoundaryState = 'open' | 'sealed' | 'isolated' | 'breached' | 'abstract';

export interface RunePacketMeta {
  packetType: PacketType;
  deliveryMode: DeliveryMode;
  fromRevision?: number;
  toRevision?: number;
  epistemicAuthority: EpistemicAuthority;
  canonMutationAllowed: false;
  contextRevision: number;
  contentHash: string;
  producer: string;
  sourceIds: readonly string[];
  boundaryState: BoundaryState;
  epistemicPermMilli: number;
  causalPermMilli: number;
  summaryDigest?: string;
  tokensIn: number;
  tokensOut: number;
  estimatedTokens: number;
  maxTokens: number;
  truncated: boolean;
  /** Internal non-wire hint for compact ultra-tight budget serialization (`tier_b` 8-key or `tier_c` 5-key). */
  wireCompact?: 'tier_b' | 'tier_c';
}

export interface RunePacketPassageItem {
  passageId: string;
  sourceTitle: string | null;
  sourceStart: number | null;
  sourceEnd?: number | null;
  text: string;
}

export interface RuneContextPacketPayload {
  passages: readonly RunePacketPassageItem[];
  query?: string;
  focalTitle?: string;
  note?: string;
  truncationNotice?: string;
}

export interface RuneGapEntry {
  id: string;
  nuid?: string;
  title?: string;
  field?: string;
  kind: 'tbd_frontier' | 'unanswered_query' | 'conflicted_claim';
  question: string;
}

export interface RuneNextProbe {
  rank: number;
  target: string;
  reason: string;
  action: string;
}

export interface RuneReasoningPacketPayload {
  query: string;
  verdict: 'STATED' | 'ATTRIBUTED' | 'CONFLICTED' | 'NOT STATED';
  answer: string | null;
  attributedSpeaker: string | null;
  claims: readonly Record<string, unknown>[];
  verdicts: readonly Record<string, unknown>[];
  contradictions: readonly Record<string, unknown>[];
  narratorBindings: readonly Record<string, unknown>[];
  gapCount: number;
  gapRef: string | null;
  embeddedGaps?: readonly RuneGapEntry[];
  receiptHash: string;
  decidingRule: string;
  truncationNotice?: string;
}

export interface RuneGapPacketPayload {
  query?: string;
  gaps: readonly RuneGapEntry[];
  checkedPassageIds: readonly string[];
  blockedConclusions: readonly string[];
  nextProbes: readonly RuneNextProbe[];
  budgetNote: string;
  truncationNotice?: string;
}

export interface RuneProposalCandidate {
  id?: string;
  targetNuid?: string;
  field?: string;
  proposedValue?: string;
  claim?: string;
  fillsTbd?: boolean;
  requiredPermMilli?: number;
  evidenceRefs: readonly string[];
}

export interface RuneProposalPacketPayload {
  origin: string;
  parentEnvelopeDigest: string;
  targetScope: string;
  candidates: readonly RuneProposalCandidate[];
  riskFlags: readonly string[];
  status?: 'staged' | 'quarantined';
  quarantineReasons?: readonly string[];
  commitOpsCount: 0;
  truncationNotice?: string;
}

export interface RuneDeltaEndpointStub {
  id: string;
  revision: number;
  zoom: 0;
  stub: true;
}

export interface RuneDeltaPacketPayload {
  fromRevision: number;
  toRevision: number;
  snapshotHash: string;
  addedNodes: readonly (string | LoreContextNode)[];
  updatedNodes: readonly (string | LoreContextNode)[];
  removedNodeIds: readonly string[];
  addedEdges: readonly (string | LoreContextEdge)[];
  removedEdgeIds: readonly string[];
  endpointStubs: readonly RuneDeltaEndpointStub[];
  addedPassages?: readonly RunePacketPassageItem[];
  updatedPassages?: readonly RunePacketPassageItem[];
  removedPassageIds?: readonly string[];
  passageOrder?: readonly string[];
  targetMeta?: RunePacketMeta;
  targetTokensOut?: number;
  targetTruncated?: boolean;
  query?: string;
  focalTitle?: string;
  note?: string;
  truncationNotice?: string;
}

export type RunePacketPayload = Readonly<Record<string, unknown>>;

export interface LoreContextDocument {
  version: LoreContextVersion;
  nodes: readonly LoreContextNode[];
  edges: readonly LoreContextEdge[];
  simulationState: LoreSimulationState | null;
  activeEvent: LoreActiveEvent | null;
  memoryReferences: readonly LoreMemoryReference[];
  shadowBlock?: LoreShadowBlock;
  packetMeta?: RunePacketMeta;
  packetPayload?: RunePacketPayload;
}

export interface LoreContextDiagnostic {
  line: number;
  severity: 'warning' | 'error';
  code:
    | 'MISSING_VERSION'
    | 'UNSUPPORTED_VERSION'
    | 'MALFORMED_JSON'
    | 'INVALID_NODE'
    | 'INVALID_EDGE'
    | 'INVALID_SIMULATION_STATE'
    | 'INVALID_ACTIVE_EVENT'
    | 'INVALID_MEMORY_REFERENCES'
    | 'INVALID_SHADOW'
    | 'INVALID_PACKET_META'
    | 'INVALID_PACKET_PAYLOAD'
    | 'DUPLICATE_NODE'
    | 'DUPLICATE_EDGE'
    | 'DUPLICATE_BLOCK'
    | 'UNKNOWN_DIRECTIVE'
    | 'LEGACY_CONTEXT';
  message: string;
}

export interface LoreContextParseResult {
  mode: 'context' | 'legacy';
  valid: boolean;
  document: LoreContextDocument;
  diagnostics: readonly LoreContextDiagnostic[];
}

export function emptyLoreContext(): LoreContextDocument {
  return {
    version: LORE_CONTEXT_VERSION,
    nodes: [],
    edges: [],
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
  };
}

export type RuneContextNode = LoreContextNode;
export type RuneContextEdge = LoreContextEdge;
export type RuneSimulationState = LoreSimulationState;
export type RuneActiveEvent = LoreActiveEvent;
export type RuneMemoryReference = LoreMemoryReference;
export type RuneShadowBlock = LoreShadowBlock;
export type RuneContextDocument = LoreContextDocument;
export type RuneContextDiagnostic = LoreContextDiagnostic;
export type RuneContextParseResult = LoreContextParseResult;
export const emptyRuneContext = emptyLoreContext;
