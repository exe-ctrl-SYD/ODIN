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

export interface LoreContextDocument {
  version: LoreContextVersion;
  nodes: readonly LoreContextNode[];
  edges: readonly LoreContextEdge[];
  simulationState: LoreSimulationState | null;
  activeEvent: LoreActiveEvent | null;
  memoryReferences: readonly LoreMemoryReference[];
  shadowBlock?: LoreShadowBlock;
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
