// @target: /packages/core/src/ucs/cognitiveNodeSchema.ts [new file] | @lang: typescript | @theory: Type Theory & Category Theory
// @intent: Define Odin's domain-general 5-pillar Cognitive Node ("UCS Lid") Zod schemas, lazy domain facets, fixed-point permeability normalization, and bidirectional lazy VTT adapter.

import { z } from 'zod';
import { compareCodeUnit } from '../kernel/fixedMath';
import {
  YGGDRASIL_CONTAINER_KINDS,
  type YggdrasilContainerKind,
} from '../cognition/containerTree';
import {
  CONTAINMENT_AXES,
  type ContainmentAxis,
  type EdgeDirection,
  type FieldVisibility,
  type NodeContainmentState,
} from '../persistence/store';
import type { UniversalContainer } from './schemas';

export type CognitiveSchema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

function objSchema<T>(shape: Record<string, z.ZodTypeAny>, catchall?: z.ZodTypeAny): CognitiveSchema<T> {
  const base = z.object(shape);
  return (catchall ? base.catchall(catchall) : base) as unknown as CognitiveSchema<T>;
}

export type CognitiveAuthorityLayer =
  | 'authored'
  | 'inherited'
  | 'derived'
  | 'runtime'
  | 'perceived'
  | 'believed'
  | 'proposed'
  | 'unresolved'
  | 'presentation'
  | 'historical';

export interface CognitiveNodeIdentity {
  nodeId?: number;
  nuid: string;
  id: string | number;
  title: string;
  sig: string;
  phylum: string;
  tags: string[];
  authority: CognitiveAuthorityLayer;
  provenance: string;
  checksum: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CognitiveNodeGauge {
  label: string;
  current: number;
  ceiling: number | string;
  min?: number;
  dieFace?: number | null;
  saturated: boolean;
}

export interface CognitiveNodeTbdItem {
  key: string;
  question: string;
  source: string;
}

export interface CognitiveNodeState {
  facts: Record<string, string | number | boolean | null>;
  gauges: CognitiveNodeGauge[];
  unresolvedTbd: CognitiveNodeTbdItem[];
  openTasks: string[];
  zoomDepth?: 0 | 1 | 2;
}

export const LID_INDEX_STATUSES = ['INDEXED', 'UNINDEXED', 'TRUNCATED'] as const;
export type LidIndexStatus = (typeof LID_INDEX_STATUSES)[number];

export const LID_FIELD_FIDELITIES = ['EXACT', 'LOSSY'] as const;
export type LidFieldFidelity = (typeof LID_FIELD_FIDELITIES)[number];

export const LID_ANSWER_LABELS = [
  'Lid-exact',
  'Lid-routed, Box-confirmed',
  'Lid-only (unconfirmed)',
  'STALE',
  'UNINDEXED',
] as const;
export type LidAnswerLabel = (typeof LID_ANSWER_LABELS)[number];

export interface LidCoverage {
  checked: number;
  total: number;
}

export interface CognitiveNodeLidHonesty {
  indexStatus: LidIndexStatus;
  coverage?: LidCoverage;
  fieldFidelity: Record<string, LidFieldFidelity>;
  answerLabel?: LidAnswerLabel;
}

export interface CognitiveNodeBoundary {
  state: NodeContainmentState;
  epistemicPermMilli: number;
  causalPermMilli: number;
  kineticPermMilli: number;
  physicalPermMilli: number;
  clearance: FieldVisibility;
  shadowGated: boolean;
  summaryDigest: string;
  rolledUpTbdCount: number;
  rolledUpRiskMilli: number;
  indexStatus?: LidIndexStatus;
  coverage?: LidCoverage;
  fieldFidelity?: Record<string, LidFieldFidelity>;
  answerLabel?: LidAnswerLabel;
}

export interface CognitiveNodeEdge {
  targetNuid: string;
  relation: string;
  direction: EdgeDirection;
  axis: ContainmentAxis;
  arrow: '>>' | '<<' | '<< >>';
  isSecret?: boolean;
  weightMilli?: number;
}

export interface CognitiveNodeTopology {
  parentsByAxis: Partial<Record<ContainmentAxis, string[]>>;
  childrenByAxis: Partial<Record<ContainmentAxis, string[]>>;
  lateralEdges: CognitiveNodeEdge[];
  closedRefs: string[];
  transcludedRefs: string[];
  localCoordinates?: { x: number; y: number; z?: number };
  adjacentNodes: string[];
  parentContainerId?: string | null;
  containerKind?: YggdrasilContainerKind;
}

export interface CognitiveNodeKinetics {
  activeRspTraces: Array<{ id: string; ppm: number; kineticMilli: number }>;
  influence: {
    tbdUncertaintyMilli: number;
    causalRiskMilli: number;
    salienceMilli: number;
  };
  epistemicStatus: 'observed' | 'inferred' | 'assumed' | 'tbd' | 'provisional' | 'verified' | 'authored';
}

export const ROOT_ENTITY_PRIMITIVES = [
  'agent',
  'place',
  'object',
  'organization',
  'event',
  'concept',
  'process',
  'document',
  'account',
  'constraint',
] as const;

export type RootEntityPrimitive = (typeof ROOT_ENTITY_PRIMITIVES)[number];

export interface WeightedFacetLabel {
  facet: string;
  rootPrimitive: RootEntityPrimitive;
  /** Integer confidence score in [0, 1000] milli-units. */
  confidenceMilli: number;
  provenance: string;
  /** Optional composable integer milli-unit priors in [0, 1000]. */
  priorsMilli?: Record<string, number>;
}

export interface ComposedFacetPriors {
  rootWeightsMilli: Partial<Record<RootEntityPrimitive, number>>;
  priorsMilli: Record<string, number>;
  dominantPrimitive: RootEntityPrimitive | null;
}

export function clampFacetMilli(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1000, Math.trunc(val)));
}

export function inferRootPrimitiveFromSig(sig: string): RootEntityPrimitive {
  const s = String(sig ?? '').trim().toUpperCase();
  switch (s) {
    case 'CHR':
    case 'CHA':
    case 'NPC':
    case 'PER':
    case 'USR':
    case 'AGT':
    case 'FOE':
    case 'BEI':
    case 'DEI':
      return 'agent';
    case 'LOC':
    case 'REG':
    case 'RGN':
    case 'BLD':
    case 'CIT':
    case 'ROM':
    case 'DST':
    case 'LMK':
    case 'INT':
    case 'SEC':
    case 'POI':
    case 'ECO':
    case 'WLD':
      return 'place';
    case 'ORG':
    case 'FAC':
    case 'CMP':
    case 'TEA':
    case 'GRP':
    case 'GLD':
    case 'GOV':
    case 'SOC':
    case 'REL':
    case 'CRM':
      return 'organization';
    case 'EVT':
    case 'EVN':
    case 'TIM':
    case 'MIL':
    case 'INC':
    case 'MTG':
    case 'CHP':
    case 'SCN':
    case 'ENC':
      return 'event';
    case 'DOC':
    case 'LOG':
    case 'REF':
    case 'NOT':
    case 'REC':
    case 'RES':
    case 'EXP':
    case 'HYP':
    case 'DAT':
    case 'LOR':
      return 'document';
    case 'ACC':
      return 'account';
    case 'PRC':
    case 'WRK':
    case 'TSK':
    case 'MTH':
    case 'ACT':
    case 'SYS':
    case 'SVC':
    case 'API':
    case 'MOD':
    case 'PRJ':
    case 'BIO':
    case 'TEC':
    case 'MEC':
    case 'BUG':
    case 'INF':
      return 'process';
    case 'CNS':
    case 'LAW':
    case 'RUL':
    case 'POL':
    case 'REQ':
    case 'CND':
      return 'constraint';
    case 'OBJ':
    case 'ITM':
    case 'ART':
    case 'ARF':
    case 'TOL':
    case 'DEV':
    case 'EQP':
    case 'VEH':
    case 'CUI':
      return 'object';
    default:
      return 'concept';
  }
}

export function composeWeightedFacetPriors(
  facets: readonly WeightedFacetLabel[],
): ComposedFacetPriors {
  const rootAcc = Object.create(null) as Record<string, number>;
  const priorAcc = Object.create(null) as Record<string, number>;

  for (const label of facets) {
    if (!label || typeof label.facet !== 'string') continue;
    const conf = clampFacetMilli(label.confidenceMilli);
    const prim = label.rootPrimitive;
    const prevRoot = Object.prototype.hasOwnProperty.call(rootAcc, prim) ? rootAcc[prim] : 0;
    rootAcc[prim] = Math.min(1000, prevRoot + conf);

    if (label.priorsMilli && typeof label.priorsMilli === 'object') {
      for (const [k, rawVal] of Object.entries(label.priorsMilli)) {
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
        const cleanKey = k.trim().toLowerCase();
        if (!cleanKey) continue;
        const val = clampFacetMilli(rawVal);
        const weighted = Math.floor((val * conf) / 1000);
        const prevPrior = Object.prototype.hasOwnProperty.call(priorAcc, cleanKey) ? priorAcc[cleanKey] : 0;
        priorAcc[cleanKey] = Math.min(1000, prevPrior + weighted);
      }
    }
  }

  const rootWeightsMilli: Partial<Record<RootEntityPrimitive, number>> = {};
  let dominantPrimitive: RootEntityPrimitive | null = null;
  let bestWeight = -1;
  const sortedPrimitives = Object.keys(rootAcc).sort(compareCodeUnit) as RootEntityPrimitive[];
  for (const prim of sortedPrimitives) {
    const w = clampFacetMilli(rootAcc[prim]);
    rootWeightsMilli[prim] = w;
    if (w > bestWeight) {
      bestWeight = w;
      dominantPrimitive = prim;
    }
  }

  const priorsMilli: Record<string, number> = {};
  const sortedPriorKeys = Object.keys(priorAcc).sort(compareCodeUnit);
  for (const k of sortedPriorKeys) {
    priorsMilli[k] = clampFacetMilli(priorAcc[k]);
  }

  return {
    rootWeightsMilli,
    priorsMilli,
    dominantPrimitive: bestWeight >= 0 ? dominantPrimitive : null,
  };
}

export interface CognitiveNodeFacets {
  weightedFacets?: WeightedFacetLabel[];
  lexical?: {
    synsetId: string;
    pos: string;
    gloss: string;
    synonyms: string[];
    antonyms: string[];
    inflections: string[];
    arity?: number;
    preconditions?: string[];
    effects?: string[];
    contextCueTags: string[];
    status: 'seed' | 'tbd' | 'authored' | 'provisional' | 'verified' | 'contested';
  };
  engineering?: {
    publicApi?: unknown;
    dependencies?: unknown;
    techDebt?: unknown;
    slaTarget?: unknown;
    rollbackReady?: boolean;
    owner?: string;
  };
  research?: {
    hypothesis?: unknown;
    citations?: unknown;
    sampleSize?: unknown;
    replicationStatus?: string;
    confounders?: unknown;
  };
  agency?: {
    primaryDrive?: string;
    alignment?: string;
    utilityWeights?: Record<string, number>;
    behavioralTags?: string[];
    clearance?: string;
  };
  vttEmbodiment?: {
    morphology: UniversalContainer['morphology'];
    psychology: UniversalContainer['psychology'];
    demeanor: UniversalContainer['demeanor'];
    socialMatrix: UniversalContainer['socialMatrix'];
    slottedItems: UniversalContainer['contents']['slottedItems'];
    nestedSubEntities: UniversalContainer['contents']['nestedSubEntities'];
    environmentalResistances: string[];
    insulationType: string;
    capacity: number;
    zoneContext: string;
  };
  components?: Record<string, Record<string, unknown>>;
}

export interface CognitiveNodeView {
  identity: CognitiveNodeIdentity;
  state: CognitiveNodeState;
  boundary: CognitiveNodeBoundary;
  topology: CognitiveNodeTopology;
  kinetics: CognitiveNodeKinetics;
  facets?: CognitiveNodeFacets;
}

export const ContainmentAxisSchema: CognitiveSchema<ContainmentAxis> = z.enum(CONTAINMENT_AXES);

export const EdgeDirectionSchema: CognitiveSchema<EdgeDirection> = z.enum([
  'forward',
  'reverse',
  'bidirectional',
]);

export const NodeContainmentStateSchema: CognitiveSchema<NodeContainmentState> = z.enum([
  'open',
  'sealed',
  'isolated',
  'breached',
  'abstract',
]);

export const AuthorityLayerSchema: CognitiveSchema<CognitiveAuthorityLayer> = z.enum([
  'authored',
  'inherited',
  'derived',
  'runtime',
  'perceived',
  'believed',
  'proposed',
  'unresolved',
  'presentation',
  'historical',
]);

export const CognitiveNodeIdentitySchema: CognitiveSchema<CognitiveNodeIdentity> = objSchema({
  nodeId: z.number().optional(),
  nuid: z.string(),
  id: z.union([z.string(), z.number()] as [z.ZodTypeAny, z.ZodTypeAny]),
  title: z.string(),
  sig: z.string(),
  phylum: z.string(),
  tags: z.array(z.string()),
  authority: AuthorityLayerSchema,
  provenance: z.string(),
  checksum: z.string(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const CognitiveNodeGaugeSchema: CognitiveSchema<CognitiveNodeGauge> = objSchema({
  label: z.string(),
  current: z.number(),
  ceiling: z.union([z.number(), z.string()] as [z.ZodTypeAny, z.ZodTypeAny]),
  min: z.number().optional(),
  dieFace: z.number().nullish(),
  saturated: z.boolean(),
});

export const CognitiveNodeTbdSchema: CognitiveSchema<CognitiveNodeTbdItem> = objSchema({
  key: z.string(),
  question: z.string(),
  source: z.string(),
});

const FactValueScalarSchema: z.ZodTypeAny = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
] as [z.ZodTypeAny, z.ZodTypeAny, z.ZodTypeAny, z.ZodTypeAny]);

export const CognitiveNodeStateSchema: CognitiveSchema<CognitiveNodeState> = objSchema({
  facts: z.record(z.string(), FactValueScalarSchema),
  gauges: z.array(CognitiveNodeGaugeSchema),
  unresolvedTbd: z.array(CognitiveNodeTbdSchema),
  openTasks: z.array(z.string()),
  zoomDepth: z.union([z.literal(0), z.literal(1), z.literal(2)] as [z.ZodTypeAny, z.ZodTypeAny, z.ZodTypeAny]).optional(),
});

export const LidIndexStatusSchema: CognitiveSchema<LidIndexStatus> = z.enum(LID_INDEX_STATUSES);

export const LidFieldFidelitySchema: CognitiveSchema<LidFieldFidelity> = z.enum(LID_FIELD_FIDELITIES);

export const LidAnswerLabelSchema: CognitiveSchema<LidAnswerLabel> = z.enum(LID_ANSWER_LABELS);

export const LidCoverageSchema: CognitiveSchema<LidCoverage> = objSchema({
  checked: z.number().int().min(0),
  total: z.number().int().min(0),
});

export const CognitiveNodeLidHonestySchema: CognitiveSchema<CognitiveNodeLidHonesty> = objSchema({
  indexStatus: LidIndexStatusSchema,
  coverage: LidCoverageSchema.optional(),
  fieldFidelity: z.record(z.string(), LidFieldFidelitySchema),
  answerLabel: LidAnswerLabelSchema.optional(),
});

export function isLidEmptyAllowed(indexStatus?: LidIndexStatus): boolean {
  return indexStatus === 'INDEXED';
}

export function canRouteFromLidField(
  honesty: Pick<CognitiveNodeBoundary, 'indexStatus' | 'fieldFidelity'> | undefined,
  fieldName: string,
): boolean {
  if (!honesty || honesty.indexStatus === 'UNINDEXED') return false;
  const map = honesty.fieldFidelity;
  if (!map || !Object.prototype.hasOwnProperty.call(map, fieldName)) return false;
  const v = map[fieldName];
  return v === 'EXACT' || v === 'LOSSY';
}

export function canAssertAbsentFromLidField(
  honesty: Pick<CognitiveNodeBoundary, 'indexStatus' | 'fieldFidelity'> | undefined,
  fieldName: string,
): boolean {
  if (!honesty || honesty.indexStatus !== 'INDEXED') return false;
  const map = honesty.fieldFidelity;
  if (!map || !Object.prototype.hasOwnProperty.call(map, fieldName)) return false;
  return map[fieldName] === 'EXACT';
}

export function resolveLidAnswerLabel(input: {
  indexStatus?: LidIndexStatus;
  fieldFidelity?: LidFieldFidelity;
  boxConfirmed?: boolean;
  stale?: boolean;
}): LidAnswerLabel {
  if (input.indexStatus === 'UNINDEXED') return 'UNINDEXED';
  if (input.stale === true) return 'STALE';
  if (input.boxConfirmed === true) return 'Lid-routed, Box-confirmed';
  if ((input.indexStatus ?? 'INDEXED') === 'INDEXED' && (input.fieldFidelity ?? 'EXACT') === 'EXACT') {
    return 'Lid-exact';
  }
  return 'Lid-only (unconfirmed)';
}

export const CognitiveNodeBoundarySchema: CognitiveSchema<CognitiveNodeBoundary> = objSchema({
  state: NodeContainmentStateSchema,
  epistemicPermMilli: z.number(),
  causalPermMilli: z.number(),
  kineticPermMilli: z.number(),
  physicalPermMilli: z.number(),
  clearance: z.enum(['public', 'known-to-related', 'hidden', 'author-only']),
  shadowGated: z.boolean(),
  summaryDigest: z.string(),
  rolledUpTbdCount: z.number(),
  rolledUpRiskMilli: z.number(),
  indexStatus: LidIndexStatusSchema.optional(),
  coverage: LidCoverageSchema.optional(),
  fieldFidelity: z.record(z.string(), LidFieldFidelitySchema).optional(),
  answerLabel: LidAnswerLabelSchema.optional(),
});

export const CognitiveNodeEdgeSchema: CognitiveSchema<CognitiveNodeEdge> = objSchema({
  targetNuid: z.string(),
  relation: z.string(),
  direction: EdgeDirectionSchema,
  axis: ContainmentAxisSchema,
  arrow: z.enum(['>>', '<<', '<< >>']),
  isSecret: z.boolean().optional(),
  weightMilli: z.number().optional(),
});

export const CognitiveNodeTopologySchema: CognitiveSchema<CognitiveNodeTopology> = objSchema({
  parentsByAxis: z.record(z.string(), z.array(z.string())),
  childrenByAxis: z.record(z.string(), z.array(z.string())),
  lateralEdges: z.array(CognitiveNodeEdgeSchema),
  closedRefs: z.array(z.string()),
  transcludedRefs: z.array(z.string()),
  localCoordinates: z.object({ x: z.number(), y: z.number(), z: z.number().optional() }).optional(),
  adjacentNodes: z.array(z.string()),
  parentContainerId: z.string().nullable().optional(),
  containerKind: z.enum(YGGDRASIL_CONTAINER_KINDS).optional(),
});

export const CognitiveNodeKineticsSchema: CognitiveSchema<CognitiveNodeKinetics> = objSchema({
  activeRspTraces: z.array(
    z.object({
      id: z.string(),
      ppm: z.number(),
      kineticMilli: z.number(),
    }),
  ),
  influence: z.object({
    tbdUncertaintyMilli: z.number(),
    causalRiskMilli: z.number(),
    salienceMilli: z.number(),
  }),
  epistemicStatus: z.enum(['observed', 'inferred', 'assumed', 'tbd', 'provisional', 'verified', 'authored']),
});

export const RootEntityPrimitiveSchema: CognitiveSchema<RootEntityPrimitive> = z.enum(ROOT_ENTITY_PRIMITIVES);

export const WeightedFacetLabelSchema: CognitiveSchema<WeightedFacetLabel> = objSchema({
  facet: z.string(),
  rootPrimitive: RootEntityPrimitiveSchema,
  confidenceMilli: z.number().int().min(0).max(1000),
  provenance: z.string(),
  priorsMilli: z.record(z.string(), z.number().int().min(0).max(1000)).optional(),
});

export const CognitiveNodeFacetsSchema: CognitiveSchema<CognitiveNodeFacets> = z.record(
  z.string(),
  z.unknown(),
) as unknown as CognitiveSchema<CognitiveNodeFacets>;

export const CognitiveNodeViewSchema: CognitiveSchema<CognitiveNodeView> = objSchema<CognitiveNodeView>({
  identity: CognitiveNodeIdentitySchema,
  state: CognitiveNodeStateSchema,
  boundary: CognitiveNodeBoundarySchema,
  topology: CognitiveNodeTopologySchema,
  kinetics: CognitiveNodeKineticsSchema,
  facets: CognitiveNodeFacetsSchema.optional(),
});

/**
 * Validates and preserves an explicit integer `0..1000` milli-unit permeability value.
 * Throws a `RangeError` for non-integer or out-of-range inputs so ambiguous values
 * (`1`, `5`, `50`, etc.) never silently rescale across implicit units.
 * Use `parseLegacyPermeabilityToMilli` for legacy `0..1` fraction or `0..100` percent values.
 */
export function normalizePermeabilityToMilli(raw: number | undefined, fallbackMilli = 500): number {
  if (raw === undefined) {
    return Math.max(0, Math.min(1000, Math.trunc(fallbackMilli)));
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0 || raw > 1000) {
    throw new RangeError(
      `Invalid permeability milli value "${String(raw)}": expected an integer in [0, 1000]. Use parseLegacyPermeabilityToMilli() for legacy fraction/percent scales.`,
    );
  }
  return raw;
}

/**
 * Explicit parser for legacy permeability units (`fraction` in `0..1`, `percent` in `0..100`)
 * converting them into Odin's fixed-point `0..1000` integer milli range.
 */
export function parseLegacyPermeabilityToMilli(
  raw: number | undefined,
  unit: 'fraction' | 'percent' = 'percent',
  fallbackMilli = 500,
): number {
  if (raw === undefined) {
    return Math.max(0, Math.min(1000, Math.trunc(fallbackMilli)));
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    throw new RangeError(`Invalid legacy permeability value "${String(raw)}" for unit "${unit}".`);
  }
  if (unit === 'fraction') {
    if (raw < 0 || raw > 1) {
      throw new RangeError(`Invalid legacy fraction permeability "${raw}": expected finite number in [0, 1].`);
    }
    return Math.round(raw * 1000);
  }
  if (raw < 0 || raw > 100) {
    throw new RangeError(`Invalid legacy percent permeability "${raw}": expected finite number in [0, 100].`);
  }
  return Math.round(raw * 10);
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => compareCodeUnit(a, b))
        .map(([k, v]) => [k, stableSortValue(v)]),
    );
  }
  return value;
}

export function computeCognitiveNodeChecksum(payload: unknown): string {
  const json = JSON.stringify(stableSortValue(payload));
  let hash = 0;
  for (let i = 0; i < json.length; i += 1) {
    hash = ((hash << 5) - hash) + json.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, '0').toUpperCase();
}

function defaultPermsForState(state: NodeContainmentState): {
  epistemic: number;
  causal: number;
  kinetic: number;
  physical: number;
} {
  if (state === 'isolated') return { epistemic: 0, causal: 0, kinetic: 0, physical: 0 };
  if (state === 'sealed') return { epistemic: 0, causal: 250, kinetic: 250, physical: 0 };
  if (state === 'abstract') return { epistemic: 1000, causal: 1000, kinetic: 1000, physical: 0 };
  return { epistemic: 1000, causal: 1000, kinetic: 1000, physical: 1000 };
}

export function defaultPermsForBoundaryState(state: NodeContainmentState): {
  epistemicPermMilli: number;
  causalPermMilli: number;
  kineticPermMilli: number;
  physicalPermMilli: number;
} {
  const p = defaultPermsForState(state);
  return {
    epistemicPermMilli: p.epistemic,
    causalPermMilli: p.causal,
    kineticPermMilli: p.kinetic,
    physicalPermMilli: p.physical,
  };
}

function parseNuidParts(nuid: string): { world: string; sigil: string; mark: string; creator: string } {
  const parts = String(nuid ?? '').split('-');
  if (parts.length === 5) {
    return {
      world: parts[0] || 'ODIN',
      sigil: parts[1] || 'CPT',
      mark: parts[3] || 'FE',
      creator: parts[4] || 'SYD',
    };
  }
  return { world: 'ODIN', sigil: 'CPT', mark: 'FE', creator: 'SYD' };
}

function mapContainmentToLegacyState(state: NodeContainmentState): UniversalContainer['envelope']['containmentState'] {
  if (state === 'sealed' || state === 'isolated') return 'Sealed';
  if (state === 'breached') return 'Breached';
  if (state === 'abstract') return 'Ethereal';
  return 'Open';
}

function mapLegacyContainmentToState(
  state: UniversalContainer['envelope']['containmentState'],
): NodeContainmentState {
  if (state === 'Sealed') return 'sealed';
  if (state === 'Breached') return 'breached';
  if (state === 'Ethereal') return 'abstract';
  return 'open';
}

/**
 * Lazy VTT Adapter: projects a 5-pillar Cognitive Node onto the legacy 10-category
 * `UniversalContainer` schema without forcing VTT fields onto the domain-general core.
 */
export function toLegacyUniversalContainer(node: CognitiveNodeView): UniversalContainer {
  const vtt = node.facets?.vttEmbodiment;
  const lex = node.facets?.lexical;
  const agency = node.facets?.agency;
  const parsedNuid = parseNuidParts(node.identity.nuid);

  const attrs: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(node.state.facts)) {
    if (v !== null) attrs[k] = v;
  }
  if (lex) {
    attrs.pos = lex.pos;
    attrs.synsetId = lex.synsetId;
    attrs.gloss = lex.gloss;
    attrs.arity = lex.arity ?? 0;
    attrs.status = lex.status;
  }

  const meronymChildren = (node.topology.childrenByAxis.compositional ?? []).map((id) => ({
    id: id.startsWith('part:') ? id : `part:${id}`,
    label: id.replace(/^part:/, ''),
  }));

  const parentId =
    node.topology.parentsByAxis.spatial?.[0] ??
    node.topology.parentsByAxis.taxonomic?.[0] ??
    node.topology.parentsByAxis.scope?.[0] ??
    null;

  return {
    identity: {
      nuid: node.identity.nuid,
      id: node.identity.id,
      title: node.identity.title,
      phylum: node.identity.phylum,
      sigil: node.identity.sig || parsedNuid.sigil,
      mark: parsedNuid.mark,
      creator: parsedNuid.creator,
      world: parsedNuid.world,
      tags: [...node.identity.tags],
      ...(node.identity.createdAt ? { createdAt: node.identity.createdAt } : {}),
      ...(node.identity.updatedAt ? { updatedAt: node.identity.updatedAt } : {}),
    },
    attributes: attrs,
    vitals:
      node.state.gauges.length > 0
        ? node.state.gauges.map((g) => ({
            label: g.label,
            current: g.current,
            ceiling: g.ceiling,
            ...(g.dieFace !== undefined ? { dieFace: g.dieFace } : {}),
            burnout: g.saturated,
          }))
        : [{ label: 'Integrity', current: 100, ceiling: 100, burnout: false }],
    morphology: vtt?.morphology ?? {
      formFactor: lex ? (lex.pos === 'VERB' ? 'Action Operator' : 'Taxonomic Concept') : 'Cognitive Node',
      sizeCategory: 'Abstract',
      primaryMaterial: lex ? (lex.pos === 'VERB' ? 'Kinematic Process' : 'Conceptual') : 'Symbolic IR',
      integrityPct: 100,
      color: '#60a5fa',
    },
    envelope: {
      insulationType:
        vtt?.insulationType ?? (lex ? 'Lexical Semantic Membrane' : 'Cognitive Boundary Membrane'),
      permeabilityRating: Math.round(node.boundary.kineticPermMilli / 10),
      environmentalResistances: vtt?.environmentalResistances ?? (lex ? ['PolysemyDrift'] : ['CascadeDrift']),
      containmentState: mapContainmentToLegacyState(node.boundary.state),
    },
    psychology: vtt?.psychology ?? {
      primaryDrive: agency?.primaryDrive ?? lex?.gloss ?? node.boundary.summaryDigest ?? 'Coherence',
      alignment: agency?.alignment ?? 'Deterministic',
      utilityWeights: agency?.utilityWeights ?? { precision: 0.9, recall: 0.8 },
      behavioralTags: agency?.behavioralTags ?? lex?.preconditions ?? ['Adaptive'],
    },
    demeanor: vtt?.demeanor ?? {
      auraSignature: `${node.identity.phylum} [${node.identity.sig}]`,
      threatRating: Math.round(node.boundary.rolledUpRiskMilli / 100),
      sensoryResonance: lex?.contextCueTags.join(', ') || node.boundary.summaryDigest || 'Harmonic Ambient',
      perceivedStance: 'Neutral',
    },
    socialMatrix: vtt?.socialMatrix ?? {
      faction: lex ? 'Yggdrasil Lexicon' : 'Odin Cognitive Core',
      hierarchyRank: agency?.clearance ?? node.boundary.clearance,
      reputationScore: 100,
      allegiances: lex?.synonyms ?? [],
      debts: lex?.antonyms ?? [],
    },
    contents: {
      capacity: vtt?.capacity ?? Math.max(10, meronymChildren.length * 2),
      slottedItems: vtt?.slottedItems ?? [],
      nestedSubEntities:
        vtt?.nestedSubEntities && vtt.nestedSubEntities.length > 0 ? vtt.nestedSubEntities : meronymChildren,
      ambientTraces: node.kinetics.activeRspTraces.map((t) => ({
        tag: t.id,
        ppm: t.ppm,
        kineticMilli: t.kineticMilli,
      })),
    },
    spatial: {
      localCoordinates: node.topology.localCoordinates ?? { x: 0, y: 0, z: 0 },
      parentContainerId: node.topology.parentContainerId ?? parentId,
      adjacentNodes: [...node.topology.adjacentNodes],
      zoneContext: vtt?.zoneContext ?? `${parsedNuid.world}::${node.identity.sig}`,
    },
  };
}

/**
 * Wraps a legacy 10-category `UniversalContainer` into a 5-pillar `CognitiveNodeView`
 * with `facets.vttEmbodiment` populated cleanly.
 */
export function fromLegacyUniversalContainer(ucs: UniversalContainer): CognitiveNodeView {
  const boundaryState = mapLegacyContainmentToState(ucs.envelope.containmentState);
  const physicalMilli = parseLegacyPermeabilityToMilli(ucs.envelope.permeabilityRating, 'percent', 500);
  const perms = defaultPermsForState(boundaryState);

  const facts: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(ucs.attributes ?? {})) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
      facts[k] = v;
    }
  }

  const compChildren = (ucs.contents.nestedSubEntities ?? []).map((n) => String(n.id));
  const spatialParents =
    ucs.spatial.parentContainerId != null ? [String(ucs.spatial.parentContainerId)] : [];

  const nodeWithoutChecksum: Omit<CognitiveNodeView, 'identity'> & {
    identity: Omit<CognitiveNodeIdentity, 'checksum'>;
  } = {
    identity: {
      nuid: ucs.identity.nuid,
      id: ucs.identity.id,
      title: ucs.identity.title,
      sig: ucs.identity.sigil,
      phylum: ucs.identity.phylum,
      tags: [...ucs.identity.tags],
      authority: 'authored',
      provenance: 'legacy-ucs-adapter',
      ...(ucs.identity.createdAt ? { createdAt: ucs.identity.createdAt } : {}),
      ...(ucs.identity.updatedAt ? { updatedAt: ucs.identity.updatedAt } : {}),
    },
    state: {
      facts,
      gauges: ucs.vitals.map((v) => ({
        label: v.label,
        current: v.current,
        ceiling: v.ceiling,
        ...(v.dieFace !== undefined ? { dieFace: v.dieFace } : {}),
        saturated: Boolean(v.burnout),
      })),
      unresolvedTbd: [],
      openTasks: [],
    },
    boundary: {
      state: boundaryState,
      epistemicPermMilli: perms.epistemic,
      causalPermMilli: physicalMilli,
      kineticPermMilli: physicalMilli,
      physicalPermMilli: physicalMilli,
      clearance: 'public',
      shadowGated: false,
      summaryDigest: `${ucs.identity.title} (${ucs.identity.sigil})`,
      rolledUpTbdCount: 0,
      rolledUpRiskMilli: Math.max(0, Math.round((ucs.demeanor.threatRating ?? 0) * 100)),
    },
    topology: {
      parentContainerId:
        ucs.spatial.parentContainerId != null ? String(ucs.spatial.parentContainerId) : null,
      parentsByAxis: spatialParents.length > 0 ? { spatial: spatialParents } : {},
      childrenByAxis: compChildren.length > 0 ? { compositional: compChildren } : {},
      lateralEdges: [],
      closedRefs: [],
      transcludedRefs: [],
      localCoordinates: { ...ucs.spatial.localCoordinates },
      adjacentNodes: [...ucs.spatial.adjacentNodes],
    },
    kinetics: {
      activeRspTraces: (ucs.contents.ambientTraces ?? []).map((t) => ({
        id: String(t.tag),
        ppm: Number(t.ppm) || 0,
        kineticMilli: Number(t.kineticMilli ?? 0),
      })),
      influence: {
        tbdUncertaintyMilli: 0,
        causalRiskMilli: Math.max(0, Math.round((ucs.demeanor.threatRating ?? 0) * 100)),
        salienceMilli: 0,
      },
      epistemicStatus: 'authored',
    },
    facets: {
      agency: {
        primaryDrive: ucs.psychology.primaryDrive,
        alignment: ucs.psychology.alignment,
        utilityWeights: { ...ucs.psychology.utilityWeights },
        behavioralTags: [...ucs.psychology.behavioralTags],
        clearance: 'public',
      },
      vttEmbodiment: {
        morphology: { ...ucs.morphology },
        psychology: {
          ...ucs.psychology,
          utilityWeights: { ...ucs.psychology.utilityWeights },
          behavioralTags: [...ucs.psychology.behavioralTags],
        },
        demeanor: { ...ucs.demeanor },
        socialMatrix: {
          ...ucs.socialMatrix,
          allegiances: [...ucs.socialMatrix.allegiances],
          debts: [...ucs.socialMatrix.debts],
        },
        slottedItems: [...ucs.contents.slottedItems],
        nestedSubEntities: [...ucs.contents.nestedSubEntities],
        environmentalResistances: [...ucs.envelope.environmentalResistances],
        insulationType: ucs.envelope.insulationType,
        capacity: ucs.contents.capacity,
        zoneContext: ucs.spatial.zoneContext,
      },
    },
  };

  return {
    ...nodeWithoutChecksum,
    identity: {
      ...nodeWithoutChecksum.identity,
      checksum: computeCognitiveNodeChecksum(nodeWithoutChecksum),
    },
  };
}
