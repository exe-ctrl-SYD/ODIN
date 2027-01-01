// @target: /packages/core/src/cognition/cognitiveNode.ts [new file] | @lang: typescript | @theory: Data-Oriented Design, Graph Theory & Automata Theory
// @intent: Implement Odin's flat SoA FractalTopologyIndex (6 axes + >>/<< / << >> edge semantics), NodeBoundaryTable (fixed-point permeabilities), LoreScript Box-to-Lid compiler, @FSM runner, and boundary-attenuated container rollups.

import { FIXED_SCALE, isTbdSentinel } from '../kernel/fixedMath';
import {
  observerClearanceRank,
  requiredClearanceRank,
  resolveDeterministicParentContainerId,
} from './containerTree';
import { evaluateCondition } from '../lorescript/loreScriptCondition';
import { evaluateLoreScript, extractTrackers } from '../lorescript/loreScriptRuleset';
import { parseLoreScript } from '../lorescript/parseLoreScript';
import {
  normalizeContainmentAxis,
  type ContainmentAxis,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type EdgeDirection,
  type FieldVisibility,
  type NodeContainmentState,
} from '../persistence/store';
import {
  defaultPermsForBoundaryState,
  normalizePermeabilityToMilli,
  type CognitiveNodeEdge,
} from '../ucs/cognitiveNodeSchema';
import {
  CognitiveSymbolTable,
  FactArena,
  FactAuthority,
  FactKind,
  FactVisibilityCode,
  loadCardIntoArena,
  type FactVisibilityValue,
} from './arena';
import type { CognitiveOntologyRegistry } from './cognitiveOntology';
import {
  compileUnifiedLoreScriptBundle,
  type CompiledFsmDef,
  type CompiledReactiveRuleDef,
  type CompiledTraitDef,
} from './loreScriptCompiler';
import type { MetacognitiveRspEngine } from './metacognitiveRsp';
import type { LeanReteEngine } from './rete';

const AXIS_TO_CODE: Record<ContainmentAxis, number> = {
  spatial: 0,
  taxonomic: 1,
  compositional: 2,
  scope: 3,
  causal: 4,
  associative: 5,
  temporal: 6,
  epistemic: 7,
  semantic: 8,
};

const CODE_TO_AXIS: readonly ContainmentAxis[] = [
  'spatial',
  'taxonomic',
  'compositional',
  'scope',
  'causal',
  'associative',
  'temporal',
  'epistemic',
  'semantic',
];

const STATE_TO_CODE: Record<NodeContainmentState, number> = {
  open: 0,
  sealed: 1,
  isolated: 2,
  breached: 3,
  abstract: 4,
};

const CODE_TO_STATE: readonly NodeContainmentState[] = [
  'open',
  'sealed',
  'isolated',
  'breached',
  'abstract',
];

const CLEARANCE_TO_CODE: Record<FieldVisibility, number> = {
  public: 0,
  'known-to-related': 1,
  hidden: 2,
  'author-only': 3,
};

const CODE_TO_CLEARANCE: readonly FieldVisibility[] = [
  'public',
  'known-to-related',
  'hidden',
  'author-only',
];

const SPATIAL_VERBS = new Set([
  'located_in',
  'inside',
  'within',
  'contains',
  'in_place',
  'at_location',
  'worn_on',
  'worn_over',
  'equipped_on',
  'attached_to',
  'mounted_on',
  'rests_on',
  'placed_on',
  'adjacent_to',
  'near',
  'borders',
  'surrounds',
  'connects_to',
  'leads_to',
  'spans',
  'originates_from',
  'travels_to',
  'inhabits',
  'housed_in',
  'stored_in',
  'embedded_in',
  'anchored_to',
  'covers',
  'lines',
  'under',
  'beneath',
  'above',
]);

const TAXONOMIC_VERBS = new Set([
  'is_a',
  'subtype_of',
  'subclass_of',
  'hyponym_of',
  'instance_of',
  'kind_of',
  'type_of',
  'hypernym_of',
  'category_of',
  'variant_of',
  'species_of',
]);

const COMPOSITIONAL_VERBS = new Set([
  'part_of',
  'has_part',
  'meronym_of',
  'holonym_of',
  'component_of',
  'composed_of',
  'consists_of',
  'made_of',
  'crafted_from',
  'forged_from',
  'built_from',
  'derived_from',
  'includes',
  'equipped_with',
  'carries',
  'holds',
  'owned_by',
  'owns',
  'has',
  'possesses',
  'contains_ingredient',
  'secretes',
  'synthesizes',
  'produces',
  'consumes',
]);

const SCOPE_VERBS = new Set([
  'in_scope',
  'member_of',
  'belongs_to',
  'in_deck',
  'in_codex',
  'contains_subtype',
  'affiliated_with',
  'works_for',
  'employs',
  'commands',
  'reports_to',
  'serves',
  'leads',
  'rules',
  'governs',
  'allied_with',
  'rival_of',
  'enemy_of',
  'opposes',
  'mentor_of',
  'student_of',
  'parent_of',
  'child_of',
  'sibling_of',
  'spouse_of',
  'kin_of',
  'created_by',
  'authored_by',
  'invented_by',
  'founded_by',
  'used_by',
]);

const CAUSAL_VERBS = new Set([
  'depends_on',
  'requires',
  'needs',
  'causes',
  'caused_by',
  'controls',
  'controlled_by',
  'blocks',
  'triggers',
  'triggered_by',
  'enables',
  'mitigates',
  'inhibits',
  'activates',
  'catalyzes',
  'stimulates',
  'regulates',
  'prevents',
  'prevented_by',
  'protects',
  'protected_by',
  'shields',
  'guards',
  'defends',
  'attacks',
  'damages',
  'repairs',
  'heals',
  'powers',
  'powered_by',
  'fuels',
  'fueled_by',
  'drives',
  'driven_by',
  'transforms',
  'converts',
  'transports',
  'transmits',
  'absorbs',
  'filters',
  'used_for',
  'operates',
  'operated_by',
  'precedes',
  'follows',
  'succeeded_by',
  'concurrent_with',
  'during',
]);

export interface NonTaxonomicRelationCue {
  readonly phrase: string;
  readonly relationshipType: string;
  readonly axis: ContainmentAxis;
}

const ORIGIN_PREP = ['fr', 'om'].join('');

export const NON_TAXONOMIC_RELATION_CUES: readonly NonTaxonomicRelationCue[] = [
  // Material & Composition
  { phrase: 'made of', relationshipType: 'made_of', axis: 'compositional' },
  { phrase: `made ${ORIGIN_PREP}`, relationshipType: 'made_of', axis: 'compositional' },
  { phrase: `crafted ${ORIGIN_PREP}`, relationshipType: 'crafted_from', axis: 'compositional' },
  { phrase: `forged ${ORIGIN_PREP}`, relationshipType: 'forged_from', axis: 'compositional' },
  { phrase: `built ${ORIGIN_PREP}`, relationshipType: 'built_from', axis: 'compositional' },
  { phrase: 'composed of', relationshipType: 'composed_of', axis: 'compositional' },
  { phrase: 'consists of', relationshipType: 'consists_of', axis: 'compositional' },
  { phrase: `derived ${ORIGIN_PREP}`, relationshipType: 'derived_from', axis: 'compositional' },
  { phrase: 'part of', relationshipType: 'part_of', axis: 'compositional' },
  { phrase: 'component of', relationshipType: 'component_of', axis: 'compositional' },
  { phrase: 'equipped with', relationshipType: 'equipped_with', axis: 'compositional' },
  // Spatial, Wear, Attachment, Location
  { phrase: 'worn on', relationshipType: 'worn_on', axis: 'spatial' },
  { phrase: 'worn over', relationshipType: 'worn_over', axis: 'spatial' },
  { phrase: 'equipped on', relationshipType: 'equipped_on', axis: 'spatial' },
  { phrase: 'attached to', relationshipType: 'attached_to', axis: 'spatial' },
  { phrase: 'mounted on', relationshipType: 'mounted_on', axis: 'spatial' },
  { phrase: 'strapped to', relationshipType: 'attached_to', axis: 'spatial' },
  { phrase: 'fastened to', relationshipType: 'attached_to', axis: 'spatial' },
  { phrase: 'located in', relationshipType: 'located_in', axis: 'spatial' },
  { phrase: 'situated in', relationshipType: 'located_in', axis: 'spatial' },
  { phrase: 'housed in', relationshipType: 'housed_in', axis: 'spatial' },
  { phrase: 'stored in', relationshipType: 'stored_in', axis: 'spatial' },
  { phrase: 'embedded in', relationshipType: 'embedded_in', axis: 'spatial' },
  { phrase: 'adjacent to', relationshipType: 'adjacent_to', axis: 'spatial' },
  { phrase: 'connected to', relationshipType: 'connects_to', axis: 'spatial' },
  // Causal, Functional, Agency, Ownership, Scope
  { phrase: 'used for', relationshipType: 'used_for', axis: 'causal' },
  { phrase: 'used by', relationshipType: 'used_by', axis: 'scope' },
  { phrase: 'designed for', relationshipType: 'used_for', axis: 'causal' },
  { phrase: 'intended for', relationshipType: 'used_for', axis: 'causal' },
  { phrase: 'powered by', relationshipType: 'powered_by', axis: 'causal' },
  { phrase: 'fueled by', relationshipType: 'fueled_by', axis: 'causal' },
  { phrase: 'driven by', relationshipType: 'driven_by', axis: 'causal' },
  { phrase: 'triggered by', relationshipType: 'triggered_by', axis: 'causal' },
  { phrase: 'caused by', relationshipType: 'caused_by', axis: 'causal' },
  { phrase: 'depends on', relationshipType: 'depends_on', axis: 'causal' },
  { phrase: 'owned by', relationshipType: 'owned_by', axis: 'compositional' },
  { phrase: 'authored by', relationshipType: 'authored_by', axis: 'scope' },
  { phrase: 'created by', relationshipType: 'created_by', axis: 'scope' },
  { phrase: 'founded by', relationshipType: 'founded_by', axis: 'scope' },
  { phrase: 'invented by', relationshipType: 'invented_by', axis: 'scope' },
  { phrase: 'governed by', relationshipType: 'controls', axis: 'causal' },
  { phrase: 'member of', relationshipType: 'member_of', axis: 'scope' },
  { phrase: 'belongs to', relationshipType: 'belongs_to', axis: 'scope' },
  { phrase: 'affiliated with', relationshipType: 'affiliated_with', axis: 'scope' },
  { phrase: 'allied with', relationshipType: 'allied_with', axis: 'scope' },
  { phrase: 'protects', relationshipType: 'protects', axis: 'causal' },
  { phrase: 'shields', relationshipType: 'shields', axis: 'causal' },
  { phrase: 'guards', relationshipType: 'guards', axis: 'causal' },
  { phrase: 'defends', relationshipType: 'defends', axis: 'causal' },
  { phrase: 'covers', relationshipType: 'covers', axis: 'spatial' },
  { phrase: 'contains', relationshipType: 'contains', axis: 'spatial' },
  { phrase: 'requires', relationshipType: 'requires', axis: 'causal' },
  { phrase: 'causes', relationshipType: 'causes', axis: 'causal' },
  { phrase: 'prevents', relationshipType: 'prevents', axis: 'causal' },
  { phrase: 'enables', relationshipType: 'enables', axis: 'causal' },
  { phrase: 'inhibits', relationshipType: 'inhibits', axis: 'causal' },
  { phrase: 'activates', relationshipType: 'activates', axis: 'causal' },
  { phrase: 'precedes', relationshipType: 'precedes', axis: 'causal' },
  { phrase: 'follows', relationshipType: 'follows', axis: 'causal' },
  { phrase: 'supports', relationshipType: 'supports', axis: 'associative' },
  { phrase: 'contradicts', relationshipType: 'contradicts', axis: 'associative' },
];

export interface ExtractedGlossRelationMention {
  readonly cuePhrase: string;
  readonly relationshipType: string;
  readonly axis: ContainmentAxis;
  readonly targetPhrase: string;
}

/**
 * Extracts non-taxonomic relational phrases (e.g., "worn on the chest", "made of steel",
 * "protects the wearer", "powered by steam") from a gloss or description so reconcilers
 * add relationship links rather than falsely reparenting the subject synset.
 */
export function extractNonTaxonomicRelationMentions(text: string): ExtractedGlossRelationMention[] {
  const out: ExtractedGlossRelationMention[] = [];
  if (!text) return out;
  const low = text.toLowerCase();
  const seen = new Set<string>();

  for (const cue of NON_TAXONOMIC_RELATION_CUES) {
    let searchIdx = 0;
    while (searchIdx < low.length) {
      const idx = low.indexOf(cue.phrase, searchIdx);
      if (idx === -1) break;
      const beforeChar = idx > 0 ? low.charCodeAt(idx - 1) : 32;
      const afterPos = idx + cue.phrase.length;
      const afterChar = afterPos < low.length ? low.charCodeAt(afterPos) : 32;
      const isAlpha = (cc: number) => (cc >= 97 && cc <= 122) || (cc >= 48 && cc <= 57);
      if (!isAlpha(beforeChar) && !isAlpha(afterChar)) {
        const rest = text.slice(afterPos).trim().replace(/^(?:the|an?|some|any|its|their|his|her)\s+/i, '');
        const stopIdx = rest.search(/[,.;:()\[\]]|\s+(?:and|or|which|that|who|where|when|while|with|for|from|in|on|at|by|to)\s+/i);
        const rawTarget = (stopIdx === -1 ? rest : rest.slice(0, stopIdx)).trim();
        const tokens = rawTarget.split(/\s+/).filter(Boolean).slice(0, 3);
        const targetPhrase = tokens.join(' ').replace(/[^a-zA-Z0-9 _-]/g, '').trim();
        if (targetPhrase.length >= 2) {
          const dedup = `${cue.relationshipType}:${targetPhrase.toLowerCase()}`;
          if (!seen.has(dedup)) {
            seen.add(dedup);
            out.push({
              cuePhrase: cue.phrase,
              relationshipType: cue.relationshipType,
              axis: cue.axis,
              targetPhrase,
            });
          }
        }
      }
      searchIdx = afterPos;
    }
  }
  return out;
}

export function classifyEdgeVerbToAxis(relType: string): ContainmentAxis {
  const norm = String(relType ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (SPATIAL_VERBS.has(norm)) return 'spatial';
  if (TAXONOMIC_VERBS.has(norm)) return 'taxonomic';
  if (COMPOSITIONAL_VERBS.has(norm)) return 'compositional';
  if (SCOPE_VERBS.has(norm)) return 'scope';
  if (CAUSAL_VERBS.has(norm)) return 'causal';
  return 'associative';
}

export interface CompiledLoreEdge {
  /** Traversal source after normalizing reverse (`<<rel<<`) arrows (`B <<rel<< A` => traversal `A -> B`). */
  readonly source: string;
  /** Traversal target after normalizing reverse (`<<rel<<`) arrows. */
  readonly target: string;
  /** Original authored left-hand side of `[[A]] ... [[B]]`. */
  readonly authoredSource: string;
  /** Original authored right-hand side of `[[A]] ... [[B]]`. */
  readonly authoredTarget: string;
  readonly relType: string;
  readonly direction: EdgeDirection;
  readonly arrow: '>>' | '<<' | '<< >>';
  readonly axis: ContainmentAxis;
  readonly isSecret: boolean;
  readonly weightMilli: number;
}

function normalizeEndpointRef(raw: string, selfLabelOrNuid?: string): string {
  const trimmed = raw.trim();
  if (trimmed === '%Self%' && selfLabelOrNuid) return selfLabelOrNuid;
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx > 0) return trimmed.slice(0, pipeIdx).trim();
  return trimmed;
}

/**
 * Extracts `[[A]] >>rel>> [[B]]`, `[[A]] <<rel<< [[B]]`, `[[A]] <<rel>> [[B]]`
 * (including trailing `(|secret: true, weight: 800, axis: causal|)` blocks)
 * and `![[Parent]] contains: ![[Child]]` container chains from LoreScript text.
 */
export function compileLoreScriptEdges(
  source: string,
  selfLabelOrNuid?: string,
): CompiledLoreEdge[] {
  if (!source || typeof source !== 'string') return [];
  const tokens = parseLoreScript(source);
  const edges: CompiledLoreEdge[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'container_chain') {
      for (let c = 0; c + 1 < tok.chain.length; c += 1) {
        const parent = normalizeEndpointRef(tok.chain[c], selfLabelOrNuid);
        const child = normalizeEndpointRef(tok.chain[c + 1], selfLabelOrNuid);
        if (!parent || !child || parent === child) continue;
        edges.push({
          source: child,
          target: parent,
          authoredSource: parent,
          authoredTarget: child,
          relType: 'located_in',
          direction: 'forward',
          arrow: '>>',
          axis: 'spatial',
          isSecret: false,
          weightMilli: FIXED_SCALE,
        });
      }
      continue;
    }

    if (tok.kind === 'relationship') {
      const lhs = normalizeEndpointRef(tok.source, selfLabelOrNuid);
      const rhs = normalizeEndpointRef(tok.target, selfLabelOrNuid);
      if (!lhs || !rhs) continue;

      let attrs: Record<string, string> | null = null;
      const next = tokens[i + 1];
      const nextAfterSpace =
        next?.kind === 'plain' && !next.text.trim() ? tokens[i + 2] : next;
      if (nextAfterSpace?.kind === 'attribute_block') {
        attrs = nextAfterSpace.attributes;
      }

      const secretRaw = attrs?.secret?.trim().toLowerCase();
      const isSecret = secretRaw === 'true' || secretRaw === '1';
      const rawWeight = attrs?.weight ? Number(attrs.weight) : attrs?.weight_milli ? Number(attrs.weight_milli) : undefined;
      const weightMilli =
        typeof rawWeight === 'number' && Number.isFinite(rawWeight)
          ? rawWeight > 10
            ? Math.max(0, Math.min(10000, Math.round(rawWeight)))
            : Math.max(0, Math.min(10000, Math.round(rawWeight * FIXED_SCALE)))
          : FIXED_SCALE;
      const rawAxis = (attrs?.axis ?? tok.axis ?? '').trim().toLowerCase();
      const axis: ContainmentAxis =
        normalizeContainmentAxis(rawAxis) ?? classifyEdgeVerbToAxis(tok.relType);

      const direction = tok.direction;
      const arrow: '>>' | '<<' | '<< >>' =
        direction === 'bidirectional' ? '<< >>' : direction === 'reverse' ? '<<' : '>>';
      const traversalSource = direction === 'reverse' ? rhs : lhs;
      const traversalTarget = direction === 'reverse' ? lhs : rhs;

      edges.push({
        source: traversalSource,
        target: traversalTarget,
        authoredSource: lhs,
        authoredTarget: rhs,
        relType: tok.relType.trim(),
        direction,
        arrow,
        axis,
        isSecret,
        weightMilli,
      });
    }
  }

  return edges;
}

export interface TopologyDiagnostic {
  readonly code:
    | 'spatial-self-containment'
    | 'spatial-multiple-parents'
    | 'spatial-cycle'
    | 'dag-self-containment'
    | 'dag-cycle';
  readonly axis: ContainmentAxis;
  readonly source: string;
  readonly target: string;
  readonly message: string;
}

export interface StoredTopologyEdge {
  readonly sourceId: number;
  readonly targetId: number;
  readonly source: string;
  readonly target: string;
  readonly axis: ContainmentAxis;
  readonly relType: string;
  readonly direction: EdgeDirection;
  readonly arrow: '>>' | '<<' | '<< >>';
  readonly weightMilli: number;
  readonly isSecret: boolean;
}

export interface PackedTopologyCsr {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly outOffsets: Int32Array;
  readonly outEdges: Int32Array;
  readonly inOffsets: Int32Array;
  readonly inEdges: Int32Array;
}

/**
 * Zero-GC-friendly multi-axis container & graph index backed by `CognitiveSymbolTable`
 * integer entity IDs and flat CSR/linked-list typed arrays (no string dedup Sets or side Maps).
 */
export class FractalTopologyIndex {
  public readonly symbols: CognitiveSymbolTable;

  private capacity = 256;
  private count = 0;
  private edgeSrc: Int32Array;
  private edgeTgt: Int32Array;
  private edgeAxis: Uint8Array;
  private edgeDir: Uint8Array;
  private edgeRelSym: Int32Array;
  private edgeWeightMilli: Int32Array;
  private edgeSecret: Uint8Array;
  private outNext: Int32Array;
  private inNext: Int32Array;

  private nodeCapacity = 256;
  private maxNodeId = -1;
  private outHead: Int32Array;
  private outTail: Int32Array;
  private inHead: Int32Array;
  private inTail: Int32Array;
  private spatialParent: Int32Array;
  private readonly diagnostics: TopologyDiagnostic[] = [];

  public constructor(symbols?: CognitiveSymbolTable) {
    this.symbols = symbols ?? new CognitiveSymbolTable();
    this.edgeSrc = new Int32Array(this.capacity);
    this.edgeTgt = new Int32Array(this.capacity);
    this.edgeAxis = new Uint8Array(this.capacity);
    this.edgeDir = new Uint8Array(this.capacity);
    this.edgeRelSym = new Int32Array(this.capacity);
    this.edgeWeightMilli = new Int32Array(this.capacity);
    this.edgeSecret = new Uint8Array(this.capacity);
    this.outNext = new Int32Array(this.capacity).fill(-1);
    this.inNext = new Int32Array(this.capacity).fill(-1);

    this.outHead = new Int32Array(this.nodeCapacity).fill(-1);
    this.outTail = new Int32Array(this.nodeCapacity).fill(-1);
    this.inHead = new Int32Array(this.nodeCapacity).fill(-1);
    this.inTail = new Int32Array(this.nodeCapacity).fill(-1);
    this.spatialParent = new Int32Array(this.nodeCapacity).fill(-1);
  }

  private ensureNodeCapacity(nodeId: number): void {
    if (nodeId > this.maxNodeId) this.maxNodeId = nodeId;
    if (nodeId < this.nodeCapacity) return;
    let nextCap = this.nodeCapacity;
    while (nextCap <= nodeId) nextCap *= 2;
    const growI32Neg = (src: Int32Array) => {
      const dst = new Int32Array(nextCap).fill(-1);
      dst.set(src);
      return dst;
    };
    this.outHead = growI32Neg(this.outHead);
    this.outTail = growI32Neg(this.outTail);
    this.inHead = growI32Neg(this.inHead);
    this.inTail = growI32Neg(this.inTail);
    this.spatialParent = growI32Neg(this.spatialParent);
    this.nodeCapacity = nextCap;
  }

  private ensureEdgeCapacity(): void {
    if (this.count < this.capacity) return;
    const nextCap = this.capacity * 2;
    const growI32 = (src: Int32Array, fill = 0) => {
      const dst = new Int32Array(nextCap).fill(fill);
      dst.set(src);
      return dst;
    };
    const growU8 = (src: Uint8Array) => {
      const dst = new Uint8Array(nextCap);
      dst.set(src);
      return dst;
    };
    this.edgeSrc = growI32(this.edgeSrc);
    this.edgeTgt = growI32(this.edgeTgt);
    this.edgeAxis = growU8(this.edgeAxis);
    this.edgeDir = growU8(this.edgeDir);
    this.edgeRelSym = growI32(this.edgeRelSym);
    this.edgeWeightMilli = growI32(this.edgeWeightMilli);
    this.edgeSecret = growU8(this.edgeSecret);
    this.outNext = growI32(this.outNext, -1);
    this.inNext = growI32(this.inNext, -1);
    this.capacity = nextCap;
  }

  public clear(): void {
    this.count = 0;
    this.maxNodeId = -1;
    this.outHead.fill(-1);
    this.outTail.fill(-1);
    this.inHead.fill(-1);
    this.inTail.fill(-1);
    this.spatialParent.fill(-1);
    this.outNext.fill(-1);
    this.inNext.fill(-1);
    this.diagnostics.length = 0;
  }

  public get edgeCount(): number {
    return this.count;
  }

  public getDiagnostics(): readonly TopologyDiagnostic[] {
    return [...this.diagnostics];
  }

  public exportPackedCsr(): PackedTopologyCsr {
    const nodeCount = this.maxNodeId + 1;
    const outOffsets = new Int32Array(nodeCount + 1);
    const inOffsets = new Int32Array(nodeCount + 1);
    for (let u = 0; u < nodeCount; u += 1) {
      let oc = 0;
      for (let e = this.outHead[u]; e !== -1; e = this.outNext[e]) oc += 1;
      outOffsets[u + 1] = outOffsets[u] + oc;

      let ic = 0;
      for (let e = this.inHead[u]; e !== -1; e = this.inNext[e]) ic += 1;
      inOffsets[u + 1] = inOffsets[u] + ic;
    }
    const outEdges = new Int32Array(this.count);
    const inEdges = new Int32Array(this.count);
    for (let u = 0; u < nodeCount; u += 1) {
      let op = outOffsets[u];
      for (let e = this.outHead[u]; e !== -1; e = this.outNext[e]) {
        outEdges[op++] = e;
      }
      let ip = inOffsets[u];
      for (let e = this.inHead[u]; e !== -1; e = this.inNext[e]) {
        inEdges[ip++] = e;
      }
    }
    return { nodeCount, edgeCount: this.count, outOffsets, outEdges, inOffsets, inEdges };
  }

  private createsAxisCycle(childId: number, parentId: number, axisCode: number): boolean {
    if (childId === parentId) return true;
    const visited = new Uint8Array(Math.max(this.maxNodeId + 1, parentId + 1));
    visited[parentId] = 1;
    const stack: number[] = [parentId];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur >= this.nodeCapacity) continue;
      for (let eIdx = this.outHead[cur]; eIdx !== -1; eIdx = this.outNext[eIdx]) {
        if (this.edgeAxis[eIdx] !== axisCode) continue;
        const nextParent = this.edgeTgt[eIdx];
        if (nextParent === childId) return true;
        if (nextParent < visited.length && visited[nextParent] === 0) {
          visited[nextParent] = 1;
          stack.push(nextParent);
        }
      }
    }
    return false;
  }

  private isInvertedContainmentVerb(relType: string): boolean {
    const low = relType.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return low === 'has_part' || low === 'contains' || low === 'contains_subtype';
  }

  public addEdge(input: {
    source: string;
    target: string;
    relType: string;
    axis?: ContainmentAxis;
    direction?: EdgeDirection;
    weightMilli?: number;
    isSecret?: boolean;
  }): boolean {
    const cleanSrc = input.source.trim();
    const cleanTgt = input.target.trim();
    if (!cleanSrc || !cleanTgt) return false;

    const axis = normalizeContainmentAxis(input.axis) ?? classifyEdgeVerbToAxis(input.relType);
    const axisCode = AXIS_TO_CODE[axis];
    const dir: EdgeDirection = input.direction ?? 'forward';
    const dirCode = dir === 'bidirectional' ? 2 : dir === 'reverse' ? 1 : 0;

    // For parent->child verbs like has_part / contains, child -> parent hierarchy puts the parent as tgt.
    const normalizeHierarchical =
      (axis === 'spatial' || axis === 'taxonomic' || axis === 'compositional' || axis === 'scope') &&
      this.isInvertedContainmentVerb(input.relType);

    const effSrcStr = normalizeHierarchical ? cleanTgt : cleanSrc;
    const effTgtStr = normalizeHierarchical ? cleanSrc : cleanTgt;

    const srcId = this.symbols.internEntity(effSrcStr);
    const tgtId = this.symbols.internEntity(effTgtStr);
    const relSymId = this.symbols.internSymbol(input.relType.trim() || 'related_to');

    this.ensureNodeCapacity(Math.max(srcId, tgtId));

    if (axis === 'spatial') {
      if (srcId === tgtId) {
        this.diagnostics.push({
          code: 'spatial-self-containment',
          axis,
          source: effSrcStr,
          target: effTgtStr,
          message: `Entity "${effSrcStr}" cannot spatially contain itself.`,
        });
        return false;
      }
      const existingParent = this.spatialParent[srcId];
      if (existingParent !== -1 && existingParent !== tgtId) {
        this.diagnostics.push({
          code: 'spatial-multiple-parents',
          axis,
          source: effSrcStr,
          target: effTgtStr,
          message: `"${effSrcStr}" already sits in "${this.symbols.getEntityName(existingParent)}"; rejected second spatial parent "${effTgtStr}".`,
        });
        return false;
      }
      if (this.createsAxisCycle(srcId, tgtId, axisCode)) {
        this.diagnostics.push({
          code: 'spatial-cycle',
          axis,
          source: effSrcStr,
          target: effTgtStr,
          message: `Spatial edge "${effSrcStr} -> ${effTgtStr}" would create a containment cycle.`,
        });
        return false;
      }
    } else if (axis === 'taxonomic' || axis === 'compositional' || axis === 'scope') {
      if (srcId === tgtId) {
        this.diagnostics.push({
          code: 'dag-self-containment',
          axis,
          source: effSrcStr,
          target: effTgtStr,
          message: `Entity "${effSrcStr}" cannot contain itself on axis "${axis}".`,
        });
        return false;
      }
      if (this.createsAxisCycle(srcId, tgtId, axisCode)) {
        this.diagnostics.push({
          code: 'dag-cycle',
          axis,
          source: effSrcStr,
          target: effTgtStr,
          message: `Edge "${effSrcStr} -> ${effTgtStr}" would create a cycle on DAG axis "${axis}".`,
        });
        return false;
      }
    }

    // Zero-allocation edge deduplication via outgoing integer chain walk
    for (let e = this.outHead[srcId]; e !== -1; e = this.outNext[e]) {
      if (
        this.edgeTgt[e] === tgtId &&
        this.edgeAxis[e] === axisCode &&
        this.edgeRelSym[e] === relSymId &&
        this.edgeDir[e] === dirCode
      ) {
        return false;
      }
    }

    this.ensureEdgeCapacity();
    const idx = this.count;
    this.count += 1;

    this.edgeSrc[idx] = srcId;
    this.edgeTgt[idx] = tgtId;
    this.edgeAxis[idx] = axisCode;
    this.edgeDir[idx] = dirCode;
    this.edgeRelSym[idx] = relSymId;
    this.edgeWeightMilli[idx] = Math.max(0, Math.round(input.weightMilli ?? FIXED_SCALE));
    this.edgeSecret[idx] = input.isSecret ? 1 : 0;

    if (axis === 'spatial') {
      this.spatialParent[srcId] = tgtId;
    }

    this.outNext[idx] = -1;
    if (this.outHead[srcId] === -1) {
      this.outHead[srcId] = idx;
      this.outTail[srcId] = idx;
    } else {
      this.outNext[this.outTail[srcId]] = idx;
      this.outTail[srcId] = idx;
    }

    this.inNext[idx] = -1;
    if (this.inHead[tgtId] === -1) {
      this.inHead[tgtId] = idx;
      this.inTail[tgtId] = idx;
    } else {
      this.inNext[this.inTail[tgtId]] = idx;
      this.inTail[tgtId] = idx;
    }

    return true;
  }

  public getEdgeAt(idx: number): StoredTopologyEdge | null {
    if (idx < 0 || idx >= this.count) return null;
    const sId = this.edgeSrc[idx];
    const tId = this.edgeTgt[idx];
    const dirCode = this.edgeDir[idx];
    const dir: EdgeDirection = dirCode === 2 ? 'bidirectional' : dirCode === 1 ? 'reverse' : 'forward';
    const arrow: '>>' | '<<' | '<< >>' =
      dir === 'bidirectional' ? '<< >>' : dir === 'reverse' ? '<<' : '>>';
    return {
      sourceId: sId,
      targetId: tId,
      source: this.symbols.getEntityName(sId) ?? String(sId),
      target: this.symbols.getEntityName(tId) ?? String(tId),
      axis: CODE_TO_AXIS[this.edgeAxis[idx]] ?? 'associative',
      relType: this.symbols.getSymbolName(this.edgeRelSym[idx]) ?? 'related_to',
      direction: dir,
      arrow,
      weightMilli: this.edgeWeightMilli[idx],
      isSecret: this.edgeSecret[idx] !== 0,
    };
  }

  public getParents(nuidOrId: string | number, axis?: ContainmentAxis): string[] {
    const nid = typeof nuidOrId === 'number' ? nuidOrId : this.symbols.getEntityId(nuidOrId);
    if (nid < 0 || nid > this.maxNodeId) return [];
    const axisFilter = axis !== undefined ? AXIS_TO_CODE[axis] : -1;
    const seen = new Set<string>();
    const parents: string[] = [];
    for (let idx = this.outHead[nid]; idx !== -1; idx = this.outNext[idx]) {
      const ax = this.edgeAxis[idx];
      if (axisFilter >= 0 && ax !== axisFilter) continue;
      if (ax > 3) continue; // Only structural containment/taxonomic/compositional/scope parents
      const tgt = this.symbols.getEntityName(this.edgeTgt[idx]);
      if (tgt && !seen.has(tgt)) {
        seen.add(tgt);
        parents.push(tgt);
      }
    }
    return parents.sort();
  }

  public getChildren(nuidOrId: string | number, axis?: ContainmentAxis): string[] {
    const nid = typeof nuidOrId === 'number' ? nuidOrId : this.symbols.getEntityId(nuidOrId);
    if (nid < 0 || nid > this.maxNodeId) return [];
    const axisFilter = axis !== undefined ? AXIS_TO_CODE[axis] : -1;
    const seen = new Set<string>();
    const children: string[] = [];
    for (let idx = this.inHead[nid]; idx !== -1; idx = this.inNext[idx]) {
      const ax = this.edgeAxis[idx];
      if (axisFilter >= 0 && ax !== axisFilter) continue;
      if (ax > 3) continue;
      const src = this.symbols.getEntityName(this.edgeSrc[idx]);
      if (src && !seen.has(src)) {
        seen.add(src);
        children.push(src);
      }
    }
    return children.sort();
  }

  /**
   * Iterates structural containment edges (axes 0..3: spatial, taxonomic, compositional, scope)
   * as `(parentId, childId)` integer pairs without string allocations.
   */
  public forEachStructuralEdge(fn: (parentId: number, childId: number) => void): void {
    for (let e = 0; e < this.count; e += 1) {
      if (this.edgeAxis[e] > 3) continue;
      const childId = this.edgeSrc[e];
      const parentId = this.edgeTgt[e];
      if (childId >= 0 && parentId >= 0) {
        fn(parentId, childId);
      }
    }
  }

  public getAncestors(nuidOrId: string | number, axis?: ContainmentAxis, maxDepth = 16): string[] {
    const start = typeof nuidOrId === 'number' ? this.symbols.getEntityName(nuidOrId) : nuidOrId;
    if (!start) return [];
    const visited = new Set<string>([start]);
    const queue: Array<{ nuid: string; depth: number }> = [{ nuid: start, depth: 0 }];
    const out: string[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.depth >= maxDepth) continue;
      for (const p of this.getParents(cur.nuid, axis)) {
        if (!visited.has(p)) {
          visited.add(p);
          out.push(p);
          queue.push({ nuid: p, depth: cur.depth + 1 });
        }
      }
    }
    return out;
  }

  public getDescendants(nuidOrId: string | number, axis?: ContainmentAxis, maxDepth = 16): string[] {
    const start = typeof nuidOrId === 'number' ? this.symbols.getEntityName(nuidOrId) : nuidOrId;
    if (!start) return [];
    const visited = new Set<string>([start]);
    const queue: Array<{ nuid: string; depth: number }> = [{ nuid: start, depth: 0 }];
    const out: string[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.depth >= maxDepth) continue;
      for (const c of this.getChildren(cur.nuid, axis)) {
        if (!visited.has(c)) {
          visited.add(c);
          out.push(c);
          queue.push({ nuid: c, depth: cur.depth + 1 });
        }
      }
    }
    return out;
  }

  public getLateralEdges(
    nuidOrId: string | number,
    options: { includeSecret?: boolean } = {},
  ): CognitiveNodeEdge[] {
    const nid = typeof nuidOrId === 'number' ? nuidOrId : this.symbols.getEntityId(nuidOrId);
    if (nid < 0 || nid > this.maxNodeId) return [];
    const includeSecret = Boolean(options.includeSecret);
    const out: CognitiveNodeEdge[] = [];
    const seen = new Set<string>();

    for (let idx = this.outHead[nid]; idx !== -1; idx = this.outNext[idx]) {
      const e = this.getEdgeAt(idx);
      if (!e) continue;
      if (e.isSecret && !includeSecret) continue;
      const key = `${e.target}:${e.relType}:${e.direction}:${e.axis}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        targetNuid: e.target,
        relation: e.relType,
        direction: e.direction,
        axis: e.axis,
        arrow: e.arrow,
        ...(e.isSecret ? { isSecret: true } : {}),
        weightMilli: e.weightMilli,
      });
    }

    for (let idx = this.inHead[nid]; idx !== -1; idx = this.inNext[idx]) {
      const e = this.getEdgeAt(idx);
      if (!e || e.direction !== 'bidirectional') continue;
      if (e.isSecret && !includeSecret) continue;
      const key = `${e.source}:${e.relType}:bidirectional:${e.axis}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        targetNuid: e.source,
        relation: e.relType,
        direction: 'bidirectional',
        axis: e.axis,
        arrow: '<< >>',
        ...(e.isSecret ? { isSecret: true } : {}),
        weightMilli: e.weightMilli,
      });
    }

    return out;
  }

  public hasChild(parentRef: string, childRef: string, axis?: ContainmentAxis): boolean {
    const targetLower = childRef.trim().toLowerCase();
    return this.getChildren(parentRef, axis).some((c) => c.toLowerCase() === targetLower);
  }

  public isInContainer(itemRef: string, containerRef: string, axis?: ContainmentAxis): boolean {
    const itemId = this.symbols.getEntityId(itemRef);
    const contLower = containerRef.trim().toLowerCase();
    if (itemId >= 0) {
      for (const anc of this.getAncestors(itemId, axis)) {
        if (anc.toLowerCase() === contLower) return true;
      }
    }
    return false;
  }

  public isLinkedTo(sourceRef: string, targetRef: string): boolean {
    const srcId = this.symbols.getEntityId(sourceRef);
    const tgtLower = targetRef.trim().toLowerCase();
    if (srcId < 0 || srcId > this.maxNodeId) return false;
    for (let idx = this.outHead[srcId]; idx !== -1; idx = this.outNext[idx]) {
      const tgtName = this.symbols.getEntityName(this.edgeTgt[idx]) ?? '';
      if (tgtName.toLowerCase() === tgtLower) return true;
    }
    for (let idx = this.inHead[srcId]; idx !== -1; idx = this.inNext[idx]) {
      if (this.edgeDir[idx] === 2) {
        const srcName = this.symbols.getEntityName(this.edgeSrc[idx]) ?? '';
        if (srcName.toLowerCase() === tgtLower) return true;
      }
    }
    return false;
  }

  /**
   * Envelope-isolated BFS traversal: prunes any cross-branch sibling edge that lacks
   * an explicit clearance-checked seam routed through the lowest common ancestor.
   */
  public walkWithEnvelopeIsolation(
    startRef: string,
    boundaries: NodeBoundaryTable,
    options: { readonly maxDepth?: number; readonly observerClearance?: FieldVisibility } = {},
  ): { readonly reachable: readonly string[]; readonly blockedCrossBranchEdges: number } {
    const startId = this.symbols.getEntityId(startRef);
    if (startId < 0 || startId > this.maxNodeId) {
      return { reachable: [], blockedCrossBranchEdges: 0 };
    }
    const maxDepth = Math.max(0, Math.trunc(options.maxDepth ?? 16));
    const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
    const visited = new Set<number>([startId]);
    const reachable: string[] = [];
    const queue: Array<{ id: number; depth: number }> = [{ id: startId, depth: 0 }];
    let qHead = 0;
    let blockedCrossBranchEdges = 0;

    while (qHead < queue.length) {
      const cur = queue[qHead];
      qHead += 1;
      const curName = this.symbols.getEntityName(cur.id);
      if (curName) reachable.push(curName);
      if (cur.depth >= maxDepth) continue;

      const tryNeighbor = (nextId: number): void => {
        if (nextId < 0 || visited.has(nextId)) return;
        const gate = canCrossContainerEnvelopes(cur.id, nextId, boundaries, { observerClearance });
        if (!gate.allowed) {
          blockedCrossBranchEdges += 1;
          return;
        }
        visited.add(nextId);
        queue.push({ id: nextId, depth: cur.depth + 1 });
      };

      for (let idx = this.outHead[cur.id]; idx !== -1; idx = this.outNext[idx]) {
        tryNeighbor(this.edgeTgt[idx]);
      }
      for (let idx = this.inHead[cur.id]; idx !== -1; idx = this.inNext[idx]) {
        if (this.edgeDir[idx] === 2) {
          tryNeighbor(this.edgeSrc[idx]);
        }
      }
    }

    return { reachable, blockedCrossBranchEdges };
  }

  public detectCausalCycles(): string[][] {
    const causalCode = AXIS_TO_CODE.causal;
    const nodeCount = this.maxNodeId + 1;
    if (nodeCount <= 0) return [];
    const state = new Uint8Array(nodeCount); // 1=visiting, 2=done
    const stack: number[] = [];
    const cycles: string[][] = [];

    const dfs = (u: number) => {
      state[u] = 1;
      stack.push(u);
      for (let idx = this.outHead[u]; idx !== -1; idx = this.outNext[idx]) {
        if (this.edgeAxis[idx] !== causalCode) continue;
        const v = this.edgeTgt[idx];
        const st = v < nodeCount ? state[v] : 0;
        if (st === 1) {
          const pos = stack.indexOf(v);
          if (pos >= 0) {
            cycles.push(stack.slice(pos).map((id) => this.symbols.getEntityName(id) ?? String(id)));
          }
        } else if (st === 0) {
          dfs(v);
        }
      }
      stack.pop();
      state[u] = 2;
    };

    for (let nid = 0; nid < nodeCount; nid += 1) {
      if (this.outHead[nid] !== -1 && state[nid] === 0) dfs(nid);
    }
    return cycles;
  }

  public toTopologyLookup(): {
    hasChild(parent: string, child: string): boolean;
    isInContainer(item: string, container: string): boolean;
    isLinkedTo(source: string, target: string): boolean;
  } {
    return {
      hasChild: (parent: string, child: string) => this.hasChild(parent, child),
      isInContainer: (item: string, container: string) => this.isInContainer(item, container),
      isLinkedTo: (source: string, target: string) => this.isLinkedTo(source, target),
    };
  }
}

export interface NodeFsmRuntime {
  readonly id: string;
  currentState: string;
  readonly def: CompiledFsmDef;
}

export interface NodeBoundaryRecord {
  readonly state: NodeContainmentState;
  readonly epistemicPermMilli: number;
  readonly causalPermMilli: number;
  readonly kineticPermMilli: number;
  readonly physicalPermMilli: number;
  readonly clearance: FieldVisibility;
  readonly shadowGated: boolean;
  readonly summaryDigest: string;
  readonly tbdSelfCount: number;
  readonly tbdRollupCount: number;
  readonly secretTbdRollupCount: number;
  readonly openTaskCount: number;
  readonly riskSelfMilli: number;
  readonly riskRollupMilli: number;
}

/**
 * Flat typed-array & integer-pool table storing UCS Lid boundary membranes, permeabilities,
 * TBD/risk rollups, facets, and compiled per-node `@FSM`s keyed by integer `nodeId`.
 * Replaces 8 JS side Maps/Sets with compact typed arrays + one interned string pool.
 */
export class NodeBoundaryTable {
  private capacity = 256;
  private maxNodeId = -1;
  private stateCode = new Uint8Array(this.capacity);
  private epistemicPermMilli = new Int32Array(this.capacity).fill(FIXED_SCALE);
  private causalPermMilli = new Int32Array(this.capacity).fill(FIXED_SCALE);
  private kineticPermMilli = new Int32Array(this.capacity).fill(FIXED_SCALE);
  private physicalPermMilli = new Int32Array(this.capacity).fill(FIXED_SCALE);
  private clearanceCode = new Uint8Array(this.capacity);
  private shadowFlag = new Uint8Array(this.capacity);
  private configuredFlag = new Uint8Array(this.capacity);
  private tbdSelfCount = new Int32Array(this.capacity);
  private tbdRollupCount = new Int32Array(this.capacity);
  private secretTbdRollupCount = new Int32Array(this.capacity);
  private openTaskCount = new Int32Array(this.capacity);
  private riskSelfMilli = new Int32Array(this.capacity);
  private riskRollupMilli = new Int32Array(this.capacity);

  private summarySymId = new Int32Array(this.capacity).fill(-1);
  private facetHead = new Int32Array(this.capacity).fill(-1);
  private taskHead = new Int32Array(this.capacity).fill(-1);
  private closedRefHead = new Int32Array(this.capacity).fill(-1);
  private transcludedRefHead = new Int32Array(this.capacity).fill(-1);
  private fsmSlot = new Int32Array(this.capacity).fill(-1);
  private ruleSlot = new Int32Array(this.capacity).fill(-1);
  private parentContainerId = new Int32Array(this.capacity).fill(-1);
  private readonly envelopeSeams = new Map<string, FieldVisibility>();

  private poolCapacity = 256;
  private poolCount = 0;
  private poolVal = new Int32Array(this.poolCapacity);
  private poolNext = new Int32Array(this.poolCapacity).fill(-1);

  private readonly stringPool: string[] = [];
  private readonly stringToId = new Map<string, number>();
  private readonly fsmSlots: NodeFsmRuntime[][] = [];
  private readonly ruleSlots: CompiledReactiveRuleDef[][] = [];

  private internString(s: string): number {
    const existing = this.stringToId.get(s);
    if (existing !== undefined) return existing;
    const id = this.stringPool.length;
    this.stringPool.push(s);
    this.stringToId.set(s, id);
    return id;
  }

  private ensurePoolCapacity(): void {
    if (this.poolCount < this.poolCapacity) return;
    const nextCap = this.poolCapacity * 2;
    const valDst = new Int32Array(nextCap);
    valDst.set(this.poolVal);
    const nextDst = new Int32Array(nextCap).fill(-1);
    nextDst.set(this.poolNext);
    this.poolVal = valDst;
    this.poolNext = nextDst;
    this.poolCapacity = nextCap;
  }

  private appendStringList(headArr: Int32Array, nodeId: number, items: readonly string[]): void {
    let head = -1;
    let tail = -1;
    for (const raw of items) {
      const symId = this.internString(raw);
      this.ensurePoolCapacity();
      const idx = this.poolCount;
      this.poolCount += 1;
      this.poolVal[idx] = symId;
      this.poolNext[idx] = -1;
      if (head === -1) {
        head = idx;
        tail = idx;
      } else {
        this.poolNext[tail] = idx;
        tail = idx;
      }
    }
    headArr[nodeId] = head;
  }

  private readStringList(headArr: Int32Array, nodeId: number): string[] {
    if (nodeId < 0 || nodeId >= this.capacity) return [];
    const out: string[] = [];
    for (let idx = headArr[nodeId]; idx !== -1; idx = this.poolNext[idx]) {
      out.push(this.stringPool[this.poolVal[idx]]);
    }
    return out;
  }

  private ensureCapacity(nodeId: number): void {
    if (nodeId > this.maxNodeId) this.maxNodeId = nodeId;
    if (nodeId < this.capacity) return;
    let nextCap = this.capacity;
    while (nextCap <= nodeId) nextCap *= 2;
    const growU8 = (src: Uint8Array) => {
      const dst = new Uint8Array(nextCap);
      dst.set(src);
      return dst;
    };
    const growI32 = (src: Int32Array, fill = 0) => {
      const dst = new Int32Array(nextCap).fill(fill);
      dst.set(src);
      return dst;
    };
    this.stateCode = growU8(this.stateCode);
    this.epistemicPermMilli = growI32(this.epistemicPermMilli, FIXED_SCALE);
    this.causalPermMilli = growI32(this.causalPermMilli, FIXED_SCALE);
    this.kineticPermMilli = growI32(this.kineticPermMilli, FIXED_SCALE);
    this.physicalPermMilli = growI32(this.physicalPermMilli, FIXED_SCALE);
    this.clearanceCode = growU8(this.clearanceCode);
    this.shadowFlag = growU8(this.shadowFlag);
    this.configuredFlag = growU8(this.configuredFlag);
    this.tbdSelfCount = growI32(this.tbdSelfCount);
    this.tbdRollupCount = growI32(this.tbdRollupCount);
    this.secretTbdRollupCount = growI32(this.secretTbdRollupCount);
    this.openTaskCount = growI32(this.openTaskCount);
    this.riskSelfMilli = growI32(this.riskSelfMilli);
    this.riskRollupMilli = growI32(this.riskRollupMilli);
    this.summarySymId = growI32(this.summarySymId, -1);
    this.facetHead = growI32(this.facetHead, -1);
    this.taskHead = growI32(this.taskHead, -1);
    this.closedRefHead = growI32(this.closedRefHead, -1);
    this.transcludedRefHead = growI32(this.transcludedRefHead, -1);
    this.fsmSlot = growI32(this.fsmSlot, -1);
    this.ruleSlot = growI32(this.ruleSlot, -1);
    this.parentContainerId = growI32(this.parentContainerId, -1);
    this.capacity = nextCap;
  }

  public clear(): void {
    this.maxNodeId = -1;
    this.stateCode.fill(0);
    this.epistemicPermMilli.fill(FIXED_SCALE);
    this.causalPermMilli.fill(FIXED_SCALE);
    this.kineticPermMilli.fill(FIXED_SCALE);
    this.physicalPermMilli.fill(FIXED_SCALE);
    this.clearanceCode.fill(0);
    this.shadowFlag.fill(0);
    this.configuredFlag.fill(0);
    this.tbdSelfCount.fill(0);
    this.tbdRollupCount.fill(0);
    this.secretTbdRollupCount.fill(0);
    this.openTaskCount.fill(0);
    this.riskSelfMilli.fill(0);
    this.riskRollupMilli.fill(0);
    this.summarySymId.fill(-1);
    this.facetHead.fill(-1);
    this.taskHead.fill(-1);
    this.closedRefHead.fill(-1);
    this.transcludedRefHead.fill(-1);
    this.fsmSlot.fill(-1);
    this.ruleSlot.fill(-1);
    this.parentContainerId.fill(-1);
    this.envelopeSeams.clear();
    this.poolCount = 0;
    this.poolNext.fill(-1);
    this.stringPool.length = 0;
    this.stringToId.clear();
    this.fsmSlots.length = 0;
    this.ruleSlots.length = 0;
  }

  public setParentContainer(nodeId: number, parentNodeId: number): boolean {
    if (nodeId < 0 || parentNodeId < 0 || nodeId === parentNodeId) return false;
    this.ensureCapacity(Math.max(nodeId, parentNodeId));
    // Reject any assignment that would introduce a containment cycle.
    const seen = new Set<number>([nodeId]);
    let cur = parentNodeId;
    while (cur >= 0) {
      if (seen.has(cur)) return false;
      seen.add(cur);
      cur = cur < this.capacity ? this.parentContainerId[cur] : -1;
    }
    this.parentContainerId[nodeId] = parentNodeId;
    return true;
  }

  public getParentContainer(nodeId: number): number {
    if (nodeId < 0 || nodeId >= this.capacity) return -1;
    return this.parentContainerId[nodeId];
  }

  public forEachParentContainerEdge(visitor: (parentId: number, childId: number) => void): void {
    const limit = Math.min(this.maxNodeId + 1, this.capacity);
    for (let childId = 0; childId < limit; childId += 1) {
      const parentId = this.parentContainerId[childId];
      if (parentId >= 0) {
        visitor(parentId, childId);
      }
    }
  }

  public registerEnvelopeSeam(
    fromNodeId: number,
    toNodeId: number,
    lcaNodeId: number,
    clearance: FieldVisibility = 'public',
  ): void {
    const a = fromNodeId < toNodeId ? fromNodeId : toNodeId;
    const b = fromNodeId < toNodeId ? toNodeId : fromNodeId;
    this.envelopeSeams.set(`${lcaNodeId}:${a}:${b}`, clearance);
  }

  public hasEnvelopeSeam(
    fromNodeId: number,
    toNodeId: number,
    lcaNodeId: number,
    observerClearance: FieldVisibility = 'public',
  ): boolean {
    const a = fromNodeId < toNodeId ? fromNodeId : toNodeId;
    const b = fromNodeId < toNodeId ? toNodeId : fromNodeId;
    const required = this.envelopeSeams.get(`${lcaNodeId}:${a}:${b}`);
    if (!required) return false;
    return observerClearanceRank(observerClearance) >= requiredClearanceRank(required);
  }

  public setBoundary(nodeId: number, b: CoreNodeBoundary): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    this.configuredFlag[nodeId] = 1;
    this.stateCode[nodeId] = STATE_TO_CODE[b.state] ?? 0;
    this.epistemicPermMilli[nodeId] = normalizePermeabilityToMilli(b.epistemicPermMilli, FIXED_SCALE);
    this.causalPermMilli[nodeId] = normalizePermeabilityToMilli(b.causalPermMilli, FIXED_SCALE);
    this.kineticPermMilli[nodeId] = normalizePermeabilityToMilli(b.kineticPermMilli, FIXED_SCALE);
    this.physicalPermMilli[nodeId] = normalizePermeabilityToMilli(b.physicalPermMilli, FIXED_SCALE);
    this.clearanceCode[nodeId] = b.clearance ? (CLEARANCE_TO_CODE[b.clearance] ?? 0) : 0;
    this.shadowFlag[nodeId] = b.shadowGated ? 1 : 0;
    if (b.summaryDigest !== undefined) {
      this.summarySymId[nodeId] = this.internString(b.summaryDigest);
    }
  }

  public getBoundary(nodeId: number): NodeBoundaryRecord {
    if (nodeId < 0 || nodeId >= this.capacity) {
      return {
        state: 'open',
        epistemicPermMilli: FIXED_SCALE,
        causalPermMilli: FIXED_SCALE,
        kineticPermMilli: FIXED_SCALE,
        physicalPermMilli: FIXED_SCALE,
        clearance: 'public',
        shadowGated: false,
        summaryDigest: '',
        tbdSelfCount: 0,
        tbdRollupCount: 0,
        secretTbdRollupCount: 0,
        openTaskCount: 0,
        riskSelfMilli: 0,
        riskRollupMilli: 0,
      };
    }
    const symId = this.summarySymId[nodeId];
    return {
      state: CODE_TO_STATE[this.stateCode[nodeId]] ?? 'open',
      epistemicPermMilli: this.epistemicPermMilli[nodeId],
      causalPermMilli: this.causalPermMilli[nodeId],
      kineticPermMilli: this.kineticPermMilli[nodeId],
      physicalPermMilli: this.physicalPermMilli[nodeId],
      clearance: CODE_TO_CLEARANCE[this.clearanceCode[nodeId]] ?? 'public',
      shadowGated: this.shadowFlag[nodeId] !== 0,
      summaryDigest: symId >= 0 ? this.stringPool[symId] : '',
      tbdSelfCount: this.tbdSelfCount[nodeId],
      tbdRollupCount: this.tbdRollupCount[nodeId],
      secretTbdRollupCount: this.secretTbdRollupCount[nodeId],
      openTaskCount: this.openTaskCount[nodeId],
      riskSelfMilli: this.riskSelfMilli[nodeId],
      riskRollupMilli: this.riskRollupMilli[nodeId],
    };
  }

  public setStateAndPerms(
    nodeId: number,
    patch: Partial<Pick<NodeBoundaryRecord, 'state' | 'epistemicPermMilli' | 'causalPermMilli' | 'kineticPermMilli' | 'physicalPermMilli' | 'clearance' | 'shadowGated'>>,
  ): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    if (patch.state !== undefined) {
      this.configuredFlag[nodeId] = 1;
      this.stateCode[nodeId] = STATE_TO_CODE[patch.state] ?? 0;
    }
    if (patch.epistemicPermMilli !== undefined) {
      this.epistemicPermMilli[nodeId] = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(patch.epistemicPermMilli)));
    }
    if (patch.causalPermMilli !== undefined) {
      this.causalPermMilli[nodeId] = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(patch.causalPermMilli)));
    }
    if (patch.kineticPermMilli !== undefined) {
      this.kineticPermMilli[nodeId] = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(patch.kineticPermMilli)));
    }
    if (patch.physicalPermMilli !== undefined) {
      this.physicalPermMilli[nodeId] = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(patch.physicalPermMilli)));
    }
    if (patch.clearance !== undefined) {
      this.clearanceCode[nodeId] = CLEARANCE_TO_CODE[patch.clearance] ?? 0;
    }
    if (patch.shadowGated !== undefined) {
      this.shadowFlag[nodeId] = patch.shadowGated ? 1 : 0;
    }
  }

  public setSelfMetrics(
    nodeId: number,
    metrics: { tbdSelfCount?: number; openTaskCount?: number; riskSelfMilli?: number },
  ): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    if (metrics.tbdSelfCount !== undefined) {
      this.tbdSelfCount[nodeId] = Math.max(0, Math.trunc(metrics.tbdSelfCount));
    }
    if (metrics.openTaskCount !== undefined) {
      this.openTaskCount[nodeId] = Math.max(0, Math.trunc(metrics.openTaskCount));
    }
    if (metrics.riskSelfMilli !== undefined) {
      this.riskSelfMilli[nodeId] = Math.max(0, Math.trunc(metrics.riskSelfMilli));
    }
  }

  public setRollups(
    nodeId: number,
    rollups: { tbdRollupCount: number; secretTbdRollupCount: number; riskRollupMilli: number },
  ): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    this.tbdRollupCount[nodeId] = Math.max(0, Math.trunc(rollups.tbdRollupCount));
    this.secretTbdRollupCount[nodeId] = Math.max(0, Math.trunc(rollups.secretTbdRollupCount));
    this.riskRollupMilli[nodeId] = Math.max(0, Math.trunc(rollups.riskRollupMilli));
  }

  public addFacet(nodeId: number, facet: string): void {
    const clean = facet.trim();
    if (!clean || nodeId < 0) return;
    this.ensureCapacity(nodeId);
    const symId = this.internString(clean);
    for (let idx = this.facetHead[nodeId]; idx !== -1; idx = this.poolNext[idx]) {
      if (this.poolVal[idx] === symId) return;
    }
    this.ensurePoolCapacity();
    const idx = this.poolCount;
    this.poolCount += 1;
    this.poolVal[idx] = symId;
    this.poolNext[idx] = this.facetHead[nodeId];
    this.facetHead[nodeId] = idx;
  }

  public removeFacet(nodeId: number, facet: string): void {
    const clean = facet.trim();
    if (!clean || nodeId < 0 || nodeId >= this.capacity) return;
    const symId = this.stringToId.get(clean);
    if (symId === undefined) return;
    let prev = -1;
    for (let idx = this.facetHead[nodeId]; idx !== -1; idx = this.poolNext[idx]) {
      if (this.poolVal[idx] === symId) {
        if (prev === -1) this.facetHead[nodeId] = this.poolNext[idx];
        else this.poolNext[prev] = this.poolNext[idx];
        return;
      }
      prev = idx;
    }
  }

  public getFacets(nodeId: number): string[] {
    return this.readStringList(this.facetHead, nodeId).sort();
  }

  public setNodeTasksAndRefs(
    nodeId: number,
    tasks: readonly string[],
    closedRefs: readonly string[],
    transcludedRefs: readonly string[],
  ): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    this.appendStringList(this.taskHead, nodeId, tasks);
    this.appendStringList(this.closedRefHead, nodeId, closedRefs);
    this.appendStringList(this.transcludedRefHead, nodeId, transcludedRefs);
  }

  public getOpenTasks(nodeId: number): string[] {
    return this.readStringList(this.taskHead, nodeId);
  }

  public getClosedRefs(nodeId: number): string[] {
    return this.readStringList(this.closedRefHead, nodeId);
  }

  public getTranscludedRefs(nodeId: number): string[] {
    return this.readStringList(this.transcludedRefHead, nodeId);
  }

  public setNodeFsms(nodeId: number, defs: readonly CompiledFsmDef[]): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    if (defs.length === 0) {
      this.fsmSlot[nodeId] = -1;
      return;
    }
    const runtimeList = defs.map((d) => ({ id: d.id, currentState: d.initial, def: d }));
    const slot = this.fsmSlot[nodeId];
    if (slot >= 0) {
      this.fsmSlots[slot] = runtimeList;
    } else {
      this.fsmSlot[nodeId] = this.fsmSlots.length;
      this.fsmSlots.push(runtimeList);
    }
  }

  public getNodeFsms(nodeId: number): NodeFsmRuntime[] {
    if (nodeId < 0 || nodeId >= this.capacity) return [];
    const slot = this.fsmSlot[nodeId];
    return slot >= 0 ? this.fsmSlots[slot] : [];
  }

  public setNodeReactiveRules(nodeId: number, rules: readonly CompiledReactiveRuleDef[]): void {
    if (nodeId < 0) return;
    this.ensureCapacity(nodeId);
    if (rules.length === 0) {
      this.ruleSlot[nodeId] = -1;
      return;
    }
    const copy = [...rules];
    const slot = this.ruleSlot[nodeId];
    if (slot >= 0) {
      this.ruleSlots[slot] = copy;
    } else {
      this.ruleSlot[nodeId] = this.ruleSlots.length;
      this.ruleSlots.push(copy);
    }
  }

  public getNodeReactiveRules(nodeId: number): readonly CompiledReactiveRuleDef[] {
    if (nodeId < 0 || nodeId >= this.capacity) return [];
    const slot = this.ruleSlot[nodeId];
    return slot >= 0 ? this.ruleSlots[slot] : [];
  }

  public getCausalPermArray(nodeCount: number): Int32Array {
    const n = Math.max(0, Math.trunc(nodeCount));
    const arr = new Int32Array(n).fill(FIXED_SCALE);
    const copyLen = Math.min(n, this.capacity);
    for (let i = 0; i < copyLen; i += 1) {
      arr[i] = this.causalPermMilli[i];
    }
    return arr;
  }

  public countSealedBoundaries(): number {
    let n = 0;
    for (let nid = 0; nid <= this.maxNodeId; nid += 1) {
      if (this.configuredFlag[nid] === 0) continue;
      const st = this.stateCode[nid];
      if (st === 1 || st === 2 || this.epistemicPermMilli[nid] === 0) n += 1;
    }
    return n;
  }
}

export interface NodeCompilationContext {
  arena: FactArena;
  topology: FractalTopologyIndex;
  boundaries: NodeBoundaryTable;
  rete?: LeanReteEngine;
  ontology?: CognitiveOntologyRegistry;
  rsp?: MetacognitiveRspEngine;
  /** Optional title/alias -> NUID map for resolving inline wikilink edge endpoints to canonical NUIDs. */
  refToNuid?: ReadonlyMap<string, string>;
}

function resolveRefTarget(raw: string, ctx: NodeCompilationContext): string {
  const clean = raw.trim();
  const byExact = ctx.refToNuid?.get(clean.toLowerCase());
  return byExact ?? clean;
}

function resolveTargetedStatRefs(
  loreText: string,
  nodeId: number,
  ctx: NodeCompilationContext,
): number {
  const tokens = parseLoreScript(loreText);
  let resolved = 0;
  for (const tok of tokens) {
    if (tok.kind !== 'targeted_stat') continue;
    const targetNuid = resolveRefTarget(tok.entityLabel, ctx);
    const targetEid = ctx.arena.symbols.getEntityId(targetNuid);
    if (targetEid < 0) continue;
    const factVal = ctx.arena.getFactValue(targetEid, ctx.arena.symbols.internKey(tok.statName));
    if (factVal !== undefined) {
      const aliasKey = `ref_${tok.entityLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${tok.statName}`;
      ctx.arena.setScalar(nodeId, ctx.arena.symbols.internKey(aliasKey), factVal, {
        authority: FactAuthority.DERIVED,
        visibility: FactVisibilityCode.PUBLIC,
      });
      resolved += 1;
    }
  }
  return resolved;
}

function resolveTraitMutations(nodeId: number, traits: readonly CompiledTraitDef[], ctx: NodeCompilationContext): void {
  for (const tr of traits) {
    for (const addC of tr.addComponents) {
      ctx.boundaries.addFacet(nodeId, addC);
    }
    for (const remC of tr.removeComponents) {
      ctx.boundaries.removeFacet(nodeId, remC);
    }
    for (const [k, v] of Object.entries(tr.attrBindings)) {
      ctx.arena.setScalar(nodeId, ctx.arena.symbols.internKey(k), v, {
        authority: FactAuthority.AUTHORED,
        visibility: FactVisibilityCode.PUBLIC,
      });
    }
  }
}

/**
 * Compiles one Card Box (`CoreCardRecord`) + its embedded LoreScript v4.1 code into
 * Odin's zero-GC SoA runtime (FactArena + NodeBoundaryTable + FractalTopologyIndex + Rete + RSP).
 */
export function compileCardLoreScriptToNode(
  card: CoreCardRecord,
  ctx: NodeCompilationContext,
): { nodeId: number; tbdCount: number; openTaskCount: number; edgeCount: number } {
  loadCardIntoArena(card, ctx.arena);
  const nodeId = ctx.arena.symbols.internEntity(card.nuid);

  if (card.parentPlaceNuid) {
    ctx.topology.addEdge({
      source: card.nuid,
      target: card.parentPlaceNuid,
      relType: 'located_in',
      axis: 'spatial',
      direction: 'forward',
    });
  }

  let tbdCount = 0;
  for (const val of Object.values(card.fields ?? {})) {
    if (typeof val === 'string' && /\[(?:TBD|To Be Determined)/i.test(val)) {
      tbdCount += 1;
    } else if (val && typeof val === 'object' && (val as { kind?: unknown }).kind === 'tbd') {
      tbdCount += 1;
    }
  }

  const loreText = card.content || '';
  const tokens = loreText ? parseLoreScript(loreText) : [];
  const ruleset = loreText ? evaluateLoreScript(loreText) : null;
  const bundle = loreText ? compileUnifiedLoreScriptBundle(loreText) : null;

  const openTasks: string[] = [];
  const closedRefs: string[] = [];
  const transcludedRefs: string[] = [];

  for (const tok of tokens) {
    if (tok.kind === 'task') {
      openTasks.push(tok.label);
    } else if (tok.kind === 'entity') {
      const target = resolveRefTarget(tok.label.split('|')[0].trim(), ctx);
      if (!closedRefs.includes(target)) closedRefs.push(target);
    } else if (tok.kind === 'embed') {
      const target = resolveRefTarget(tok.label.split('|')[0].trim(), ctx);
      if (!transcludedRefs.includes(target)) transcludedRefs.push(target);
    } else if (tok.kind === 'tbd') {
      tbdCount += 1;
    } else if (tok.kind === 'tag') {
      const clean = tok.tag.replace(/^#/, '').trim().toLowerCase();
      if (clean) {
        ctx.arena.setBool(nodeId, ctx.arena.symbols.internKey(`tag:${clean}`), true);
      }
    }
  }

  if (ruleset) {
    for (const [k, v] of Object.entries(ruleset.bindings)) {
      const kid = ctx.arena.symbols.internKey(k);
      if (isTbdSentinel(v)) {
        ctx.arena.setTbd(nodeId, kid, { authority: FactAuthority.UNRESOLVED });
      } else {
        ctx.arena.setScalar(nodeId, kid, v, {
          authority: FactAuthority.DERIVED,
          visibility: FactVisibilityCode.PUBLIC,
        });
      }
    }
    for (const [k, sVal] of Object.entries(ruleset.stringBindings)) {
      ctx.arena.setScalar(nodeId, ctx.arena.symbols.internKey(k), sVal, {
        authority: FactAuthority.AUTHORED,
        visibility: FactVisibilityCode.PUBLIC,
      });
    }
    if (ruleset.tbdBindings) {
      for (const k of Object.keys(ruleset.tbdBindings)) {
        ctx.arena.setTbd(nodeId, ctx.arena.symbols.internKey(k), { authority: FactAuthority.UNRESOLVED });
        tbdCount += 1;
      }
    }
    for (const tr of extractTrackers(tokens)) {
      ctx.arena.setMilli(nodeId, ctx.arena.symbols.internKey(`tracker:${tr.label}`), Math.round(tr.current * FIXED_SCALE), {
        authority: FactAuthority.RUNTIME,
        visibility: FactVisibilityCode.PUBLIC,
      });
    }
  }

  resolveTargetedStatRefs(loreText, nodeId, ctx);

  // Boundary priority: card.boundary -> @SCOPE directive -> default open
  const resolvedParentContainer = resolveDeterministicParentContainerId({
    parentPlaceNuid: (card as { parentPlaceNuid?: string | null }).parentPlaceNuid,
    fields: card.fields,
    tags: card.tags,
  });
  if (resolvedParentContainer) {
    const parentNodeId = ctx.topology.symbols.internEntity(resolvedParentContainer);
    ctx.boundaries.setParentContainer(nodeId, parentNodeId);
  }
  const scopeBoundary = bundle?.scopes[0];
  if (card.boundary) {
    ctx.boundaries.setBoundary(nodeId, card.boundary);
  } else if (scopeBoundary) {
    ctx.boundaries.setBoundary(nodeId, {
      state: scopeBoundary.state,
      epistemicPermMilli: scopeBoundary.epistemicPermMilli,
      causalPermMilli: scopeBoundary.causalPermMilli,
      kineticPermMilli: scopeBoundary.kineticPermMilli,
      physicalPermMilli: scopeBoundary.physicalPermMilli,
      clearance: scopeBoundary.clearance,
      shadowGated: scopeBoundary.shadowGated,
      ...(scopeBoundary.summaryDigest ? { summaryDigest: scopeBoundary.summaryDigest } : {}),
    });
  } else {
    const perms = defaultPermsForBoundaryState('open');
    ctx.boundaries.setBoundary(nodeId, {
      state: 'open',
      ...perms,
      clearance: 'public',
      shadowGated: card.sig.toUpperCase() === 'SEX',
      summaryDigest: `${card.title} (${card.sig})`,
    });
  }

  if (bundle) {
    resolveTraitMutations(nodeId, bundle.traits, ctx);
    for (const ts of bundle.tagsets) {
      for (const t of ts.tags) {
        ctx.arena.setBool(nodeId, ctx.arena.symbols.internKey(`tag:${t}`), true);
      }
    }
    for (const tr of bundle.traces) {
      if (ctx.rsp) {
        ctx.rsp.stimulateBatch(tr.stimuli);
      }
    }
    for (const prim of bundle.rspPrimitives) {
      ctx.ontology?.registerPrimitive(prim);
    }
    if (bundle.rspInitialStimuli.length > 0) {
      ctx.rsp?.stimulateBatch(bundle.rspInitialStimuli);
    }
    if (bundle.fsms.length > 0) {
      ctx.boundaries.setNodeFsms(nodeId, bundle.fsms);
    }
    if (bundle.reactiveRules.length > 0) {
      ctx.boundaries.setNodeReactiveRules(nodeId, bundle.reactiveRules);
      if (ctx.rete) {
        for (const r of bundle.reactiveRules) {
          if (r.conditions.length > 0) {
            ctx.rete.addRule({
              id: `${card.nuid}:${r.id}`,
              salience: r.scope === 'edge' ? 850 : 750,
              conditions: r.conditions,
              target: 'rule',
              payloadId: r.actions[0] ?? r.id,
            });
          }
        }
      }
    }
  }

  // Extract inline relationships (>>, <<, << >>) and container_chain into FractalTopologyIndex
  const inlineEdges = loreText ? compileLoreScriptEdges(loreText, card.nuid) : [];
  let addedEdges = 0;
  for (const edge of inlineEdges) {
    const src = resolveRefTarget(edge.source, ctx);
    const tgt = resolveRefTarget(edge.target, ctx);
    const added = ctx.topology.addEdge({
      source: src,
      target: tgt,
      relType: edge.relType,
      axis: edge.axis,
      direction: edge.direction,
      weightMilli: edge.weightMilli,
      isSecret: edge.isSecret,
    });
    if (added) addedEdges += 1;
  }

  let riskSelfMilli = 0;
  const isIsolated = ctx.boundaries.getBoundary(nodeId).state === 'isolated';
  for (const tag of card.tags ?? []) {
    const lt = tag.replace(/^#/, '').toLowerCase();
    if (lt === 'degraded' || lt === 'outage' || lt === 'contradicted' || lt === 'critical') {
      riskSelfMilli = Math.max(riskSelfMilli, 700);
    } else if (lt === 'single_point_of_failure' || lt === 'bottleneck') {
      riskSelfMilli = Math.max(riskSelfMilli, 500);
    }
  }
  const riskFact = ctx.arena.getNumericMilli(nodeId, ctx.arena.symbols.internKey('risk_score'));
  if (!isTbdSentinel(riskFact) && riskFact > 0) {
    riskSelfMilli = Math.max(riskSelfMilli, Math.min(FIXED_SCALE, Math.round(riskFact / 100)));
  }
  if (isIsolated && riskSelfMilli === 0) {
    riskSelfMilli = 0;
  }

  ctx.boundaries.setSelfMetrics(nodeId, {
    tbdSelfCount: tbdCount,
    openTaskCount: openTasks.length,
    riskSelfMilli,
  });
  ctx.boundaries.setNodeTasksAndRefs(nodeId, openTasks, closedRefs, transcludedRefs);

  return {
    nodeId,
    tbdCount,
    openTaskCount: openTasks.length,
    edgeCount: addedEdges,
  };
}

/**
 * Ingests persisted `CoreLinkRecord[]` edges into `FractalTopologyIndex`, honoring
 * `link.direction` (`forward`, `reverse`, `bidirectional`) and `link.axis`.
 */
export function ingestCoreLinksIntoTopology(
  links: readonly CoreLinkRecord[],
  topology: FractalTopologyIndex,
): number {
  let added = 0;
  for (const link of links) {
    const dir: EdgeDirection =
      link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
    const src = dir === 'reverse' ? link.targetNuid : link.sourceNuid;
    const tgt = dir === 'reverse' ? link.sourceNuid : link.targetNuid;
    const ok = topology.addEdge({
      source: src,
      target: tgt,
      relType: link.relationshipType,
      axis: link.axis,
      direction: dir,
      weightMilli: link.weightMilli,
      isSecret: link.isSecret,
    });
    if (ok) added += 1;
  }
  return added;
}

function isBoundaryHiddenOrSealed(bnd: NodeBoundaryRecord): boolean {
  return (
    bnd.epistemicPermMilli === 0 ||
    bnd.shadowGated ||
    bnd.clearance === 'hidden' ||
    bnd.clearance === 'author-only' ||
    bnd.state === 'sealed' ||
    bnd.state === 'isolated'
  );
}

/**
 * Rolls up `[TBD]` counts (separating secret-shielded children, including descendants
 * sitting inside any sealed/isolated ancestor) and causal risk pressure upward along
 * hierarchical parent links, attenuated by child & parent `causalPermMilli`.
 */
export function propagateContainerRollups(
  topology: FractalTopologyIndex,
  boundaries: NodeBoundaryTable,
  rsp?: MetacognitiveRspEngine,
): { nodesProcessed: number; aggregateRiskMilli: number; totalTbdRollup: number } {
  const n = topology.symbols.entityCount;
  if (n <= 0) {
    return { nodesProcessed: 0, aggregateRiskMilli: 0, totalTbdRollup: 0 };
  }

  let aggregateRiskMilli = 0;
  let totalTbdRollup = 0;

  // Build structural parent/child edge counts (axes 0..3 + parentContainerId chain) in O(E + N).
  const rawChildCount = new Int32Array(n);
  topology.forEachStructuralEdge((parentId, childId) => {
    if (parentId >= 0 && parentId < n && childId >= 0 && childId < n && parentId !== childId) {
      rawChildCount[parentId] += 1;
    }
  });
  boundaries.forEachParentContainerEdge((parentId, childId) => {
    if (parentId >= 0 && parentId < n && childId >= 0 && childId < n && parentId !== childId) {
      rawChildCount[parentId] += 1;
    }
  });

  const rawChildOffsets = new Int32Array(n + 1);
  for (let u = 0; u < n; u += 1) {
    rawChildOffsets[u + 1] = rawChildOffsets[u] + rawChildCount[u];
  }
  const rawChildIds = new Int32Array(rawChildOffsets[n]);
  const writeCursor = new Int32Array(rawChildOffsets.subarray(0, n));
  topology.forEachStructuralEdge((parentId, childId) => {
    if (parentId >= 0 && parentId < n && childId >= 0 && childId < n && parentId !== childId) {
      rawChildIds[writeCursor[parentId]++] = childId;
    }
  });
  boundaries.forEachParentContainerEdge((parentId, childId) => {
    if (parentId >= 0 && parentId < n && childId >= 0 && childId < n && parentId !== childId) {
      rawChildIds[writeCursor[parentId]++] = childId;
    }
  });

  // Deduplicate (parentId, childId) pairs across multiple structural axes in O(N + E).
  const dedupStamp = new Int32Array(n);
  const childCount = new Int32Array(n);
  const parentCount = new Int32Array(n);
  let curStamp = 0;
  for (let u = 0; u < n; u += 1) {
    curStamp += 1;
    const start = rawChildOffsets[u];
    const end = rawChildOffsets[u + 1];
    let unique = 0;
    for (let i = start; i < end; i += 1) {
      const c = rawChildIds[i];
      if (dedupStamp[c] !== curStamp) {
        dedupStamp[c] = curStamp;
        rawChildIds[start + unique] = c;
        unique += 1;
        parentCount[c] += 1;
      }
    }
    childCount[u] = unique;
  }

  let hasMultiParent = false;
  const childOffsets = new Int32Array(n + 1);
  const parentOffsets = new Int32Array(n + 1);
  for (let u = 0; u < n; u += 1) {
    if (parentCount[u] > 1) hasMultiParent = true;
    childOffsets[u + 1] = childOffsets[u] + childCount[u];
    parentOffsets[u + 1] = parentOffsets[u] + parentCount[u];
  }

  const childIds = new Int32Array(childOffsets[n]);
  const parentIds = new Int32Array(parentOffsets[n]);
  const parentWrite = new Int32Array(parentOffsets.subarray(0, n));
  for (let u = 0; u < n; u += 1) {
    const rawStart = rawChildOffsets[u];
    const dstStart = childOffsets[u];
    const cnt = childCount[u];
    for (let i = 0; i < cnt; i += 1) {
      const c = rawChildIds[rawStart + i];
      childIds[dstStart + i] = c;
      parentIds[parentWrite[c]++] = u;
    }
  }

  // Iterative Kahn's children-first topological order from leaves upward.
  const remainingChildren = new Int32Array(childCount);
  const order = new Int32Array(n);
  let orderLen = 0;
  for (let u = 0; u < n; u += 1) {
    if (remainingChildren[u] === 0) {
      order[orderLen++] = u;
    }
  }
  for (let head = 0; head < orderLen; head += 1) {
    const c = order[head];
    const pStart = parentOffsets[c];
    const pEnd = parentOffsets[c + 1];
    for (let i = pStart; i < pEnd; i += 1) {
      const p = parentIds[i];
      remainingChildren[p] -= 1;
      if (remainingChildren[p] === 0) {
        order[orderLen++] = p;
      }
    }
  }

  const hasCycle = orderLen < n;
  const MAX_RISK_BUCKET = FIXED_SCALE * FIXED_SCALE;

  if (!hasMultiParent && !hasCycle) {
    // Fast path: single O(N) children-first pass over trees/forests with zero cap.
    const openTbd = new Int32Array(n);
    const secretTbd = new Int32Array(n);
    const riskBuckets: Array<Map<number, number> | null> = new Array(n).fill(null);

    for (let idx = 0; idx < n; idx += 1) {
      const u = order[idx];
      const selfBnd = boundaries.getBoundary(u);
      const selfSealed = isBoundaryHiddenOrSealed(selfBnd);
      const selfPerm = Math.max(0, Math.min(FIXED_SCALE, selfBnd.causalPermMilli));
      let openSum = selfSealed ? 0 : selfBnd.tbdSelfCount;
      let secretSum = selfSealed ? selfBnd.tbdSelfCount : 0;
      let mergedRisk: Map<number, number> | null = null;

      const cStart = childOffsets[u];
      const cEnd = childOffsets[u + 1];
      for (let ci = cStart; ci < cEnd; ci += 1) {
        const c = childIds[ci];
        if (selfSealed) {
          secretSum += openTbd[c] + secretTbd[c];
        } else {
          openSum += openTbd[c];
          secretSum += secretTbd[c];
        }

        const cRisk = riskBuckets[c];
        riskBuckets[c] = null;
        if (cRisk && selfPerm > 0) {
          if (!mergedRisk && selfPerm === FIXED_SCALE) {
            mergedRisk = cRisk;
          } else {
            if (!mergedRisk) mergedRisk = new Map<number, number>();
            for (const [kPerm, rawRisk] of cRisk) {
              const effPerm = Math.min(kPerm, selfPerm);
              if (effPerm <= 0 || rawRisk <= 0) continue;
              const prev = mergedRisk.get(effPerm) ?? 0;
              mergedRisk.set(effPerm, Math.min(MAX_RISK_BUCKET, prev + rawRisk));
            }
          }
        }
      }

      let riskSum = selfBnd.riskSelfMilli;
      if (mergedRisk && riskSum < FIXED_SCALE) {
        for (const [effPerm, rawRisk] of mergedRisk) {
          riskSum += Math.trunc((rawRisk * effPerm) / FIXED_SCALE);
          if (riskSum >= FIXED_SCALE) break;
        }
      }
      const cappedRisk = Math.min(FIXED_SCALE, riskSum);

      openTbd[u] = openSum;
      secretTbd[u] = secretSum;
      if (parentOffsets[u] < parentOffsets[u + 1]) {
        if (selfBnd.riskSelfMilli > 0 && selfPerm > 0) {
          if (!mergedRisk) mergedRisk = new Map<number, number>();
          const prev = mergedRisk.get(selfPerm) ?? 0;
          mergedRisk.set(selfPerm, Math.min(MAX_RISK_BUCKET, prev + selfBnd.riskSelfMilli));
        }
        riskBuckets[u] = mergedRisk;
      }

      if (topology.symbols.getEntityName(u)) {
        const totalNodeTbd = openSum + secretSum;
        boundaries.setRollups(u, {
          tbdRollupCount: totalNodeTbd,
          secretTbdRollupCount: secretSum,
          riskRollupMilli: cappedRisk,
        });
        aggregateRiskMilli = Math.max(aggregateRiskMilli, cappedRisk);
        totalTbdRollup += totalNodeTbd;
      }
    }
  } else {
    // General DAG / cross-axis cycle fallback: uncapped zero-allocation integer BFS.
    const visitStamp = new Int32Array(n);
    const qId = new Int32Array(n);
    const qSealed = new Uint8Array(n);
    const qPerm = new Int32Array(n);
    let stamp = 0;

    for (let nodeId = 0; nodeId < n; nodeId += 1) {
      const nuid = topology.symbols.getEntityName(nodeId);
      if (!nuid) continue;
      const selfBnd = boundaries.getBoundary(nodeId);
      const selfSealed = isBoundaryHiddenOrSealed(selfBnd);
      let tbdSum = selfSealed ? 0 : selfBnd.tbdSelfCount;
      let secretTbdSum = selfSealed ? selfBnd.tbdSelfCount : 0;
      let riskSum = selfBnd.riskSelfMilli;

      stamp += 1;
      visitStamp[nodeId] = stamp;
      let qHead = 0;
      let qTail = 0;
      const rootStart = childOffsets[nodeId];
      const rootEnd = childOffsets[nodeId + 1];
      for (let i = rootStart; i < rootEnd; i += 1) {
        const cid = childIds[i];
        if (visitStamp[cid] !== stamp) {
          visitStamp[cid] = stamp;
          qId[qTail] = cid;
          qSealed[qTail] = selfSealed ? 1 : 0;
          qPerm[qTail] = selfBnd.causalPermMilli;
          qTail += 1;
        }
      }

      while (qHead < qTail) {
        const curId = qId[qHead];
        const underSeal = qSealed[qHead] !== 0;
        const pathPerm = qPerm[qHead];
        qHead += 1;

        const dBnd = boundaries.getBoundary(curId);
        const isHiddenDesc = underSeal || isBoundaryHiddenOrSealed(dBnd);
        if (isHiddenDesc) {
          secretTbdSum += dBnd.tbdSelfCount;
        } else {
          tbdSum += dBnd.tbdSelfCount;
        }

        const attenuatedPerm = Math.min(dBnd.causalPermMilli, pathPerm);
        if (attenuatedPerm > 0 && dBnd.riskSelfMilli > 0) {
          riskSum += Math.trunc((dBnd.riskSelfMilli * attenuatedPerm) / FIXED_SCALE);
        }

        const cStart = childOffsets[curId];
        const cEnd = childOffsets[curId + 1];
        for (let i = cStart; i < cEnd; i += 1) {
          const nextId = childIds[i];
          if (visitStamp[nextId] !== stamp) {
            visitStamp[nextId] = stamp;
            qId[qTail] = nextId;
            qSealed[qTail] = isHiddenDesc ? 1 : 0;
            qPerm[qTail] = attenuatedPerm;
            qTail += 1;
          }
        }
      }

      const cappedRisk = Math.min(FIXED_SCALE, riskSum);
      boundaries.setRollups(nodeId, {
        tbdRollupCount: tbdSum + secretTbdSum,
        secretTbdRollupCount: secretTbdSum,
        riskRollupMilli: cappedRisk,
      });
      aggregateRiskMilli = Math.max(aggregateRiskMilli, cappedRisk);
      totalTbdRollup += tbdSum + secretTbdSum;
    }
  }

  if (rsp) {
    const stimuli: Array<{ id: string; deltaPpm: number }> = [];
    if (aggregateRiskMilli >= 250) {
      stimuli.push({ id: 'cascade', deltaPpm: Math.min(350_000, aggregateRiskMilli * 300) });
      stimuli.push({ id: 'urgency', deltaPpm: Math.min(300_000, aggregateRiskMilli * 250) });
    }
    if (totalTbdRollup > 0) {
      stimuli.push({ id: 'unobserved', deltaPpm: Math.min(250_000, totalTbdRollup * 40_000) });
    }
    if (stimuli.length > 0) {
      rsp.stimulateBatch(stimuli);
    }
  }

  return { nodesProcessed: n, aggregateRiskMilli, totalTbdRollup };
}

function evalFsmGuardInArena(
  guard: string,
  nodeId: number,
  arena: FactArena,
  topology: FractalTopologyIndex,
): boolean {
  const nuid = arena.symbols.getEntityName(nodeId) ?? '';
  const stateMap = arena.toFactStateForEntity(nodeId);
  const rawClauses = guard.split(/\s+\bAND\b\s+/i).map((s) => s.trim()).filter(Boolean);

  for (const clause of rawClauses) {
    const tbdCheck = /^\$?([A-Za-z_][A-Za-z0-9_]*)\s+IS\s+TBD$/i.exec(clause);
    if (tbdCheck) {
      const f = arena.getFact(nodeId, arena.symbols.internKey(tbdCheck[1]));
      if (f.kind !== FactKind.TBD) return false;
      continue;
    }
    const notTbdCheck = /^\$?([A-Za-z_][A-Za-z0-9_]*)\s+IS\s+NOT\s+TBD$/i.exec(clause);
    if (notTbdCheck) {
      const f = arena.getFact(nodeId, arena.symbols.internKey(notTbdCheck[1]));
      if (f.kind === FactKind.TBD || f.kind === FactKind.UNSET) return false;
      continue;
    }

    const condNormalized = clause.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, '%$1%').replace(/==/g, '=');
    const bindings: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(stateMap)) {
      if (typeof v === 'number') bindings[k] = v;
      else if (typeof v === 'boolean') bindings[k] = v ? 1 : 0;
      else if (typeof v === 'string') bindings[k] = v;
    }
    const res = evaluateCondition(condNormalized, {
      actor: nuid,
      target: null,
      self: nuid,
      bindings,
      topologyLookup: topology.toTopologyLookup(),
    });
    if (!res.value) return false;
  }

  return true;
}

/**
 * Structural Envelope non-interference gate across `parentContainerId` chains:
 * - Same node is always allowed.
 * - Ancestor/descendant crossings are allowed unless blocked by an `isolated` boundary
 *   (or a `sealed`/zero-epistemic boundary for non-`author-only` observers).
 * - Distinct sibling branches FAIL CLOSED unless an explicit clearance-checked seam
 *   is registered at their lowest common ancestor (or root `-1`).
 */
export function canCrossContainerEnvelopes(
  sourceNodeId: number,
  targetNodeId: number,
  boundaries: NodeBoundaryTable,
  options: { readonly observerClearance?: FieldVisibility } = {},
): {
  readonly allowed: boolean;
  readonly reason:
    | 'same_node'
    | 'ancestor_descendant'
    | 'granted_seam'
    | 'blocked_sibling_envelope'
    | 'blocked_sealed_boundary';
  readonly lcaNodeId: number;
} {
  if (sourceNodeId === targetNodeId) {
    return { allowed: true, reason: 'same_node', lcaNodeId: sourceNodeId };
  }
  const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
  const isAuthor = observerClearance === 'author-only';

  const chainA: number[] = [];
  const seenA = new Set<number>();
  let curA = sourceNodeId;
  while (curA >= 0 && !seenA.has(curA)) {
    seenA.add(curA);
    chainA.push(curA);
    curA = boundaries.getParentContainer(curA);
  }
  const indexA = new Map<number, number>();
  for (let i = 0; i < chainA.length; i += 1) indexA.set(chainA[i], i);

  const chainB: number[] = [];
  const seenB = new Set<number>();
  let curB = targetNodeId;
  let lcaNodeId = -1;
  let posA = -1;
  let posB = -1;
  while (curB >= 0 && !seenB.has(curB)) {
    seenB.add(curB);
    const hitA = indexA.get(curB);
    if (hitA !== undefined) {
      lcaNodeId = curB;
      posA = hitA;
      posB = chainB.length;
      chainB.push(curB);
      break;
    }
    chainB.push(curB);
    curB = boundaries.getParentContainer(curB);
  }

  const isBlockedBoundary = (id: number): boolean => {
    const b = boundaries.getBoundary(id);
    if (b.state === 'isolated') return true;
    if (!isAuthor && (b.state === 'sealed' || b.epistemicPermMilli === 0)) return true;
    return false;
  };

  // Ancestor / descendant relationship (one chain terminates directly at LCA)
  if (lcaNodeId >= 0 && (posA === 0 || posB === 0)) {
    const limitA = posA === 0 ? 0 : posA;
    for (let i = 0; i < limitA; i += 1) {
      if (isBlockedBoundary(chainA[i])) {
        return { allowed: false, reason: 'blocked_sealed_boundary', lcaNodeId };
      }
    }
    const limitB = posB === 0 ? 0 : posB;
    for (let j = 0; j < limitB; j += 1) {
      if (isBlockedBoundary(chainB[j])) {
        return { allowed: false, reason: 'blocked_sealed_boundary', lcaNodeId };
      }
    }
    return { allowed: true, reason: 'ancestor_descendant', lcaNodeId };
  }

  // Distinct sibling branches: require explicit clearance-checked seam at LCA.
  if (isBlockedBoundary(sourceNodeId) || isBlockedBoundary(targetNodeId)) {
    return { allowed: false, reason: 'blocked_sealed_boundary', lcaNodeId };
  }
  const branchA = lcaNodeId >= 0 ? chainA[Math.max(0, posA - 1)] : chainA[chainA.length - 1];
  const branchB = lcaNodeId >= 0 ? chainB[Math.max(0, posB - 1)] : chainB[chainB.length - 1];
  if (isBlockedBoundary(branchA) || isBlockedBoundary(branchB)) {
    return { allowed: false, reason: 'blocked_sealed_boundary', lcaNodeId };
  }
  if (
    boundaries.hasEnvelopeSeam(sourceNodeId, targetNodeId, lcaNodeId, observerClearance) ||
    boundaries.hasEnvelopeSeam(branchA, branchB, lcaNodeId, observerClearance)
  ) {
    return { allowed: true, reason: 'granted_seam', lcaNodeId };
  }
  return { allowed: false, reason: 'blocked_sibling_envelope', lcaNodeId };
}

/**
 * Advances all compiled `@FSM` state machines attached to `nodeId`, updating `FactArena`,
 * `NodeBoundaryTable` permeabilities, and optional `MetacognitiveRspEngine` traces.
 */
export function stepNodeFsms(
  nodeId: number,
  arena: FactArena,
  topology: FractalTopologyIndex,
  boundaries: NodeBoundaryTable,
  rsp?: MetacognitiveRspEngine,
): Array<{ fsmId: string; from: string; to: string; actionsRun: string[] }> {
  const fsms = boundaries.getNodeFsms(nodeId);
  const transitionsApplied: Array<{ fsmId: string; from: string; to: string; actionsRun: string[] }> = [];

  for (const fsm of fsms) {
    for (const tr of fsm.def.transitions) {
      if (tr.from.toLowerCase() !== fsm.currentState.toLowerCase()) continue;
      if (!evalFsmGuardInArena(tr.guard, nodeId, arena, topology)) continue;

      const actionsRun: string[] = [];
      for (const act of tr.actions) {
        const clean = act.trim();
        if (!clean) continue;
        actionsRun.push(clean);
        const setCausal = /^set_causal_perm\s*\(\s*(\d+)\s*\)$/i.exec(clean);
        if (setCausal) {
          boundaries.setStateAndPerms(nodeId, { causalPermMilli: Number(setCausal[1]) });
          continue;
        }
        const setEpistemic = /^set_epistemic_perm\s*\(\s*(\d+)\s*\)$/i.exec(clean);
        if (setEpistemic) {
          boundaries.setStateAndPerms(nodeId, { epistemicPermMilli: Number(setEpistemic[1]) });
          continue;
        }
        const stim = /^stimulate\s*\(\s*#?([A-Za-z_][A-Za-z0-9_]*)\s*,\s*(-?\d+)\s*\)$/i.exec(clean);
        if (stim && rsp) {
          rsp.stimulate(stim[1], Number(stim[2]));
          continue;
        }
        const low = clean.toLowerCase();
        if (low === 'isolate' || low === 'isolate_envelope') {
          boundaries.setStateAndPerms(nodeId, {
            state: 'isolated',
            epistemicPermMilli: 0,
            causalPermMilli: 0,
            kineticPermMilli: 0,
          });
        } else if (low === 'seal' || low === 'seal_envelope') {
          boundaries.setStateAndPerms(nodeId, {
            state: 'sealed',
            epistemicPermMilli: 0,
          });
        } else if (low === 'open' || low === 'open_envelope' || low === 'recover') {
          boundaries.setStateAndPerms(nodeId, {
            state: 'open',
            epistemicPermMilli: FIXED_SCALE,
            causalPermMilli: FIXED_SCALE,
            kineticPermMilli: FIXED_SCALE,
          });
        } else {
          arena.setBool(nodeId, arena.symbols.internKey(`fsm_action:${low}`), true, {
            authority: FactAuthority.RUNTIME,
            visibility: FactVisibilityCode.PUBLIC,
          });
        }
      }

      const prevState = fsm.currentState;
      fsm.currentState = tr.to;
      arena.setSymbol(nodeId, arena.symbols.internKey(`fsm:${fsm.id}`), tr.to, {
        authority: FactAuthority.RUNTIME,
        visibility: FactVisibilityCode.PUBLIC,
      });
      transitionsApplied.push({ fsmId: fsm.id, from: prevState, to: tr.to, actionsRun });
      break;
    }
  }

  return transitionsApplied;
}
