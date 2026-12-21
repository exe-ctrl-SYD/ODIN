// @target: /packages/core/src/knowledge/huginn/contracts.ts [new file] | @lang: typescript | @theory: Graph Theory
// @intent: Define genre-agnostic Zod-validated contracts for Huginn pathfinding, non-pushy [TBD] frontiers, and Muninn counterfactual causal ripples.

import { z } from 'zod';
import { CONTAINMENT_AXES, type ContainmentAxis } from '../../persistence/store';

export type HuginnSchema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

export const NavigationLayerSchema = z.enum([
  'spatial',
  'epistemic',
  'causal',
  'horizon',
]);
export type NavigationLayer = z.infer<typeof NavigationLayerSchema>;

export interface TbdHorizonNode {
  id: string;
  kind: 'interpolation' | 'extrapolation' | 'missing_sig_field' | 'unlinked_mention';
  authorityLayer: 'Unresolved';
  anchorSourceNuid: string;
  anchorTargetNuid?: string;
  fieldKey?: string;
  unlinkedTarget?: string;
  promptQuestion: string;
  inferredTags: string[];
  resolutionMode:
    | 'manual_authorship'
    | 'observe_during_play'
    | 'deterministic_interpolation'
    | 'scribe_proposal';
}

export const TbdHorizonNodeSchema: HuginnSchema<TbdHorizonNode> = z.object({
  id: z.string(),
  kind: z.enum(['interpolation', 'extrapolation', 'missing_sig_field', 'unlinked_mention']),
  authorityLayer: z.literal('Unresolved'),
  anchorSourceNuid: z.string(),
  anchorTargetNuid: z.string().optional(),
  fieldKey: z.string().optional(),
  unlinkedTarget: z.string().optional(),
  promptQuestion: z.string(),
  inferredTags: z.array(z.string()),
  resolutionMode: z.enum([
    'manual_authorship',
    'observe_during_play',
    'deterministic_interpolation',
    'scribe_proposal',
  ]),
}) as unknown as HuginnSchema<TbdHorizonNode>;

export interface CausalRippleReport {
  changedFactNuid: string;
  mutationSummary: string;
  reroutedPaths: Array<{
    fromNuid: string;
    toNuid: string;
    previousHops: string[];
    newHops: string[];
    costDelta: number;
  }>;
  invalidatedNodes: Array<{
    nodeNuid: string;
    title: string;
    brokenPrerequisite: string;
    repairOptions: Array<'mark_tbd' | 'reroute_via_bridge' | 'branch_timeline' | 'archive_in_branch'>;
  }>;
  incrementalExpansions?: number;
}

export const CausalRippleReportSchema: HuginnSchema<CausalRippleReport> = z.object({
  changedFactNuid: z.string(),
  mutationSummary: z.string(),
  reroutedPaths: z.array(
    z.object({
      fromNuid: z.string(),
      toNuid: z.string(),
      previousHops: z.array(z.string()),
      newHops: z.array(z.string()),
      costDelta: z.number(),
    }),
  ),
  invalidatedNodes: z.array(
    z.object({
      nodeNuid: z.string(),
      title: z.string(),
      brokenPrerequisite: z.string(),
      repairOptions: z.array(z.enum(['mark_tbd', 'reroute_via_bridge', 'branch_timeline', 'archive_in_branch'])),
    }),
  ),
  incrementalExpansions: z.number().optional(),
}) as unknown as HuginnSchema<CausalRippleReport>;

export interface MuninnCompressedContext {
  focalNuid: string;
  activeLensId: string;
  branchId: string;
  rawTokenEstimate: number;
  compressedTokenEstimate: number;
  reductionRatio: number;
  loreContextPayload: string;
  activeCorridorNuids: string[];
  preservedTbdIds: string[];
}

export const MuninnCompressedContextSchema: HuginnSchema<MuninnCompressedContext> = z.object({
  focalNuid: z.string(),
  activeLensId: z.string(),
  branchId: z.string(),
  rawTokenEstimate: z.number(),
  compressedTokenEstimate: z.number(),
  reductionRatio: z.number(),
  loreContextPayload: z.string(),
  activeCorridorNuids: z.array(z.string()),
  preservedTbdIds: z.array(z.string()),
}) as unknown as HuginnSchema<MuninnCompressedContext>;

export interface HuginnPathNode {
  id: string;
  nuid: string;
  title: string;
  sigType: string;
  tags: string[];
  factionId?: string;
  containerId?: string;
  coordinates?: { x: number; y: number };
  isTbd?: boolean;
  authorityLayer?: string;
  fields?: Record<string, any>;
  loreScript?: string;
  missingFields?: string[];
  unlinkedReferences?: string[];
  lineage?: {
    parents: string[];
    children: string[];
  };
}

export const HuginnPathNodeSchema: HuginnSchema<HuginnPathNode> = z.object({
  id: z.string(),
  nuid: z.string(),
  title: z.string(),
  sigType: z.string(),
  tags: z.array(z.string()),
  factionId: z.string().optional(),
  containerId: z.string().optional(),
  coordinates: z.object({ x: z.number(), y: z.number() }).optional(),
  isTbd: z.boolean().default(false),
  authorityLayer: z.string().default('Authored'),
  fields: z.record(z.string(), z.any()).default({}),
  loreScript: z.string().optional(),
  missingFields: z.array(z.string()).default([]),
  unlinkedReferences: z.array(z.string()).default([]),
  lineage: z
    .object({
      parents: z.array(z.string()).default([]),
      children: z.array(z.string()).default([]),
    })
    .optional(),
}) as unknown as HuginnSchema<HuginnPathNode>;

export interface HuginnPathEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  direction: 'forward' | 'reverse' | 'bidirectional';
  axis?: ContainmentAxis;
  isSecret?: boolean;
  baseWeight: number;
  conductivity: number;
  prerequisites: string[];
  isBlocked: boolean;
}

export const HuginnPathEdgeSchema: HuginnSchema<HuginnPathEdge> = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  relationshipType: z.string(),
  direction: z.enum(['forward', 'reverse', 'bidirectional']),
  axis: z.enum(CONTAINMENT_AXES).optional(),
  isSecret: z.boolean().optional(),
  baseWeight: z.number().default(1.0),
  conductivity: z.number().default(1.0),
  prerequisites: z.array(z.string()).default([]),
  isBlocked: z.boolean().default(false),
}) as unknown as HuginnSchema<HuginnPathEdge>;

export interface HuginnPathStep {
  stepIndex: number;
  fromNuid: string;
  toNuid: string;
  edgeId: string;
  relationshipType: string;
  segmentCost: number;
  accumulatedCost: number;
  narrativeCausality: string;
}

export const HuginnPathStepSchema: HuginnSchema<HuginnPathStep> = z.object({
  stepIndex: z.number(),
  fromNuid: z.string(),
  toNuid: z.string(),
  edgeId: z.string(),
  relationshipType: z.string(),
  segmentCost: z.number(),
  accumulatedCost: z.number(),
  narrativeCausality: z.string(),
}) as unknown as HuginnSchema<HuginnPathStep>;

export interface HuginnPathResult {
  found: boolean;
  pathNuids: string[];
  steps: HuginnPathStep[];
  totalCost: number;
  nodesVisited: number;
  layer: NavigationLayer;
  causalBottlenecks: string[];
  tbdWaypointsEncountered: string[];
}

export const HuginnPathResultSchema: HuginnSchema<HuginnPathResult> = z.object({
  found: z.boolean(),
  pathNuids: z.array(z.string()),
  steps: z.array(HuginnPathStepSchema),
  totalCost: z.number(),
  nodesVisited: z.number(),
  layer: NavigationLayerSchema,
  causalBottlenecks: z.array(z.string()).default([]),
  tbdWaypointsEncountered: z.array(z.string()).default([]),
}) as unknown as HuginnSchema<HuginnPathResult>;

export interface PhysarumConductivityReport {
  edgeConductivities: Record<string, number>;
  highTrafficVeins: string[];
  brittleEdges: string[];
  isolatedNuids: string[];
  globalNetworkCohesion: number;
}

export const PhysarumConductivityReportSchema: HuginnSchema<PhysarumConductivityReport> = z.object({
  edgeConductivities: z.record(z.string(), z.number()),
  highTrafficVeins: z.array(z.string()),
  brittleEdges: z.array(z.string()),
  isolatedNuids: z.array(z.string()),
  globalNetworkCohesion: z.number(),
}) as unknown as HuginnSchema<PhysarumConductivityReport>;
