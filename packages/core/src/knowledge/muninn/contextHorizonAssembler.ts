// @target: /packages/core/src/knowledge/muninn/contextHorizonAssembler.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Compress ECS state relative to a focal entity within a hop horizon while preserving vertical containment, RSP kinetics, and epistemic boundaries.

import type { FractalTopologyIndex, NodeBoundaryTable } from '../../cognition/cognitiveNode';
import type { MetacognitiveRspEngine } from '../../cognition/metacognitiveRsp';
import { deduplicateHorizonByCmi } from '../../cognition/relevance/cmi';
import { selectTopKDeskNodes } from '../../cognition/workingDesk';
import type { CoreWorldState } from '../../persistence/store';
import { WorldRegistry } from '../../time/worldRegistry';
import { evaluateMediumKinetics } from '../../sim/rsp/rspKineticsEngine';
import type { RSPMediumState, RSPTrace } from '../../sim/rsp/types';
import type { CognitiveNodeView } from '../../ucs/cognitiveNodeSchema';
import { serializeLoreContext } from '../context/serializer';
import type {
  LoreCanonicalFacts,
  LoreContextDocument,
  LoreContextEdge,
  LoreContextNode,
} from '../context/types';
import { projectCognitiveNodeForObserver, type ReadObserverContext } from '../huginn/chokePoint';
import { rerankCandidatesWithForseti } from '../huginn/huginnNavigator';
import { resolvePantheonOrganToggles, type PantheonOrganToggles } from '../../pantheon';

export interface EpistemicKnowledgeSnapshot {
  clearanceLevel: string;
  knownFacts: Array<{ topic: string; statement: string; confidence: number; source: string; isSecret?: boolean }>;
  witnessedMemories: Array<{ summary: string; emotionalImprint?: string }>;
  rumorsAndBeliefs: Array<{ topic: string; claim: string; believedAccuracy: number }>;
  unverifiedClaims?: Array<{ topic: string; claim: string; believedAccuracy: number }>;
  forbiddenTopics: string[];
}

export interface PrunedContextSnapshot {
  focalEntity: string;
  immediateScene: string[];
  verticalHorizon: string[];
  kineticState: {
    dominantDrive?: string;
    ambientSubtext: string[];
    equilibriumStress: number;
  };
  horizonGraph: Record<string, string>;
  epistemicKnowledge?: EpistemicKnowledgeSnapshot;
}

export function assembleContextHorizon(
  registry: WorldRegistry,
  focalEntityId: string,
  maxHopDistance = 2,
  options?: { enforceKnowledgeBoundary?: boolean },
): PrunedContextSnapshot {
  const snapshot: PrunedContextSnapshot = {
    focalEntity: focalEntityId,
    immediateScene: [],
    verticalHorizon: [],
    kineticState: { ambientSubtext: [], equilibriumStress: 0 },
    horizonGraph: {},
  };

  const identity = registry.getComponent(focalEntityId, 'identity');
  if (!identity) return snapshot;
  snapshot.focalEntity = identity.title || focalEntityId;

  let currentParentId = registry.getComponent(focalEntityId, 'spatial')?.parentContainerId;
  let depth = 0;
  const cumulativeAmbientTraces: RSPTrace[] = [];

  while (currentParentId && depth < 5) {
    const parentIdentity = registry.getComponent(currentParentId, 'identity');
    const parentDemeanor = registry.getComponent(currentParentId, 'demeanor');
    const parentContents = registry.getComponent(currentParentId, 'contents');

    if (parentIdentity) {
      const aura = parentDemeanor?.auraDescription || 'Neutral environment';
      snapshot.verticalHorizon.push(`Inside [${parentIdentity.title}]: ${aura}`);
    }

    if (parentContents && parentContents.ambientTraces) {
      cumulativeAmbientTraces.push(...parentContents.ambientTraces);
    }

    currentParentId = registry.getComponent(currentParentId, 'spatial')?.parentContainerId;
    depth++;
  }

  const focalContents = registry.getComponent(focalEntityId, 'contents');
  const focalTraces = focalContents?.ambientTraces || [];

  const rspState: RSPMediumState = {
    activeBuffer: focalTraces,
    coreReservoir: cumulativeAmbientTraces,
    equilibriumStress: 0,
  };

  if (rspState.activeBuffer.length > 0 || rspState.coreReservoir.length > 0) {
    const kineticEval = evaluateMediumKinetics(rspState);
    snapshot.kineticState = {
      dominantDrive: kineticEval.activeDominantDrive?.explanation,
      ambientSubtext: kineticEval.ambientSensorySubtext,
      equilibriumStress: kineticEval.equilibriumStress,
    };
  }

  const knowledge = registry.getComponent(focalEntityId, 'knowledge');
  if (knowledge) {
    snapshot.epistemicKnowledge = {
      clearanceLevel: knowledge.clearanceLevel,
      knownFacts: Object.values(knowledge.knownFacts),
      witnessedMemories: knowledge.witnessedMemories.map((m) => ({
        summary: m.summary,
        emotionalImprint: m.emotionalImprint,
      })),
      rumorsAndBeliefs: knowledge.rumorsAndBeliefs.map((r) => ({
        topic: r.topic,
        claim: r.claim,
        believedAccuracy: r.believedAccuracy,
      })),
      unverifiedClaims: knowledge.rumorsAndBeliefs.map((r) => ({
        topic: r.topic,
        claim: r.claim,
        believedAccuracy: r.believedAccuracy,
      })),
      forbiddenTopics: knowledge.forbiddenTopics || [],
    };
  }

  const visited = new Set<string>();
  const queue = [{ id: focalEntityId, distance: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    const currSpatial = registry.getComponent(current.id, 'spatial');
    const currIdentity = registry.getComponent(current.id, 'identity');
    const currDemeanor = registry.getComponent(current.id, 'demeanor');

    if (current.id !== focalEntityId && currIdentity) {
      let allowed = true;
      if (options?.enforceKnowledgeBoundary && current.distance > 1 && knowledge) {
        const isKnown =
          knowledge.knownEntityIds.includes(current.id) ||
          knowledge.clearanceLevel === 'top_secret';
        if (!isKnown) allowed = false;
      }

      if (allowed) {
        const aura = currDemeanor?.auraDescription ? `(${currDemeanor.auraDescription})` : '';
        snapshot.horizonGraph[currIdentity.title] = `Distance ${current.distance} ${aura}`;
        if (current.distance === 1) {
          snapshot.immediateScene.push(currIdentity.title);
        }
      }
    }

    if (current.distance < maxHopDistance && currSpatial) {
      for (const adj of currSpatial.adjacentEntityIds) {
        if (!visited.has(adj)) {
          queue.push({ id: adj, distance: current.distance + 1 });
        }
      }
    }
  }

  return snapshot;
}

export interface FractalHorizonOptions {
  maxZoom?: 0 | 1 | 2;
  maxNeighbors?: number;
  includeVttEmbodiment?: boolean;
  cycleId?: string;
  cycleIndex?: number;
  seed?: number;
  topology?: FractalTopologyIndex;
  boundaries?: NodeBoundaryTable;
  rsp?: MetacognitiveRspEngine;
  queryText?: string;
  overlay?: Readonly<Record<string, number>>;
  /** Opt-in Muninn CMI deduplication hook suppressing redundant restatements conditioned on focal Lid. */
  enableCmiDedup?: boolean;
  /** Minimum normalized CMI residual (0..1000 milli) required when `enableCmiDedup` is enabled. Default 1. */
  cmiMinResidualMilli?: number;
  /** Per-organ kill-switch overrides (default all promoted organs ON). */
  organToggles?: Partial<PantheonOrganToggles>;
}

export interface FractalHorizonResult {
  allowed: boolean;
  focalNode: CognitiveNodeView | null;
  zoomMap: Record<string, 0 | 1 | 2>;
  document: LoreContextDocument;
  text: string;
  forsetiApplied?: boolean;
}

function clampUnitScore(milli: number): number {
  if (!Number.isFinite(milli)) return 0;
  return Number(Math.max(0, Math.min(1, milli / 1000)).toFixed(3));
}

function resolveWorldCardNuid(world: CoreWorldState, ref: string): string | null {
  const clean = ref.trim();
  if (!clean) return null;
  if (world.cards.has(clean) && !world.cards.get(clean)!.deleted) return clean;
  const low = clean.toLowerCase();
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    if (
      card.nuid.toLowerCase() === low ||
      String(card.id).toLowerCase() === low ||
      card.title.trim().toLowerCase() === low
    ) {
      return card.nuid;
    }
  }
  return null;
}

function cognitiveNodeToLoreContextNode(node: CognitiveNodeView, zoom: 0 | 1 | 2): LoreContextNode {
  const canonicalFacts: Record<string, LoreCanonicalFacts[string]> = {};
  for (const [k, v] of Object.entries(node.state.facts)) {
    if (
      typeof v === 'string' ||
      typeof v === 'boolean' ||
      v === null ||
      (typeof v === 'number' && Number.isFinite(v))
    ) {
      canonicalFacts[k] = v;
    }
  }

  const axisSet = new Set<string>([
    ...Object.keys(node.topology.parentsByAxis),
    ...Object.keys(node.topology.childrenByAxis),
    ...node.topology.lateralEdges.map((e) => e.axis),
  ]);

  return {
    id: node.identity.nuid,
    type: node.identity.sig,
    label: node.identity.title,
    canonicalFacts,
    tags: [...node.identity.tags],
    utilities: {
      risk: clampUnitScore(node.kinetics.influence.causalRiskMilli),
      salience: clampUnitScore(node.kinetics.influence.salienceMilli),
      tbd_uncertainty: clampUnitScore(node.kinetics.influence.tbdUncertaintyMilli),
    },
    zoom,
    boundary: {
      state: node.boundary.state,
      epistemicPermMilli: node.boundary.epistemicPermMilli,
      causalPermMilli: node.boundary.causalPermMilli,
      ...(node.boundary.summaryDigest ? { summaryDigest: node.boundary.summaryDigest } : {}),
    },
    ...(axisSet.size > 0 ? { axes: Array.from(axisSet).sort() } : {}),
    ...(node.state.gauges.length > 0
      ? {
          gauges: node.state.gauges.map((g) => ({
            label: g.label,
            current: g.current,
            ceiling: g.ceiling,
          })),
        }
      : {}),
    kinetics: {
      tbdUncertaintyMilli: node.kinetics.influence.tbdUncertaintyMilli,
      causalRiskMilli: node.kinetics.influence.causalRiskMilli,
      salienceMilli: node.kinetics.influence.salienceMilli,
    },
    tbdCount: node.boundary.rolledUpTbdCount,
    openTaskCount: node.state.openTasks.length,
  };
}

/**
 * Assembles a Huginn-gated fractal Zoom 0 (`[[A]]` closed lid) / Zoom 1 (`![[B]]` open box)
 * `@LORE_CONTEXT 1` horizon document without leaking sealed or hidden child nodes.
 */
export function assembleFractalHorizon(
  world: CoreWorldState,
  focalNuid: string,
  observerCtx: ReadObserverContext,
  options: FractalHorizonOptions = {},
): FractalHorizonResult {
  const maxZoom: 0 | 1 | 2 = options.maxZoom ?? 1;
  const maxNeighbors = Math.max(0, Math.trunc(options.maxNeighbors ?? 24));

  const focalNode = projectCognitiveNodeForObserver(world, focalNuid, observerCtx, {
    zoom: maxZoom,
    topology: options.topology,
    boundaries: options.boundaries,
    rsp: options.rsp,
    includeVttEmbodiment: options.includeVttEmbodiment,
  });

  if (!focalNode) {
    const emptyDoc: LoreContextDocument = {
      version: 1,
      nodes: [],
      edges: [],
      simulationState: null,
      activeEvent: null,
      memoryReferences: [],
    };
    return {
      allowed: false,
      focalNode: null,
      zoomMap: {},
      document: emptyDoc,
      text: '',
    };
  }

  const neighborZoom = new Map<string, 0 | 1>();
  const registerNeighbor = (rawRef: string, requestedZoom: 0 | 1) => {
    const resolved = resolveWorldCardNuid(world, rawRef);
    if (!resolved || resolved === focalNode.identity.nuid) return;
    const capped = Math.min(requestedZoom, maxZoom) as 0 | 1;
    const prev = neighborZoom.get(resolved);
    if (prev === undefined || capped > prev) {
      neighborZoom.set(resolved, capped);
    }
  };

  for (const ref of focalNode.topology.transcludedRefs) {
    registerNeighbor(ref, 1);
  }
  for (const ref of focalNode.topology.closedRefs) {
    registerNeighbor(ref, 0);
  }
  for (const list of Object.values(focalNode.topology.parentsByAxis)) {
    for (const ref of list ?? []) registerNeighbor(ref, 0);
  }
  for (const list of Object.values(focalNode.topology.childrenByAxis)) {
    for (const ref of list ?? []) registerNeighbor(ref, 0);
  }
  for (const edge of focalNode.topology.lateralEdges) {
    registerNeighbor(edge.targetNuid, 0);
  }
  for (const ref of focalNode.topology.adjacentNodes) {
    registerNeighbor(ref, 0);
  }

  const zoomMap: Record<string, 0 | 1 | 2> = {
    [focalNode.identity.nuid]: maxZoom,
  };
  const visibleViews = new Map<string, CognitiveNodeView>([[focalNode.identity.nuid, focalNode]]);
  const contextNodes: LoreContextNode[] = [cognitiveNodeToLoreContextNode(focalNode, maxZoom)];

  let orderedNeighbors = Array.from(neighborZoom.entries());
  const organToggles = resolvePantheonOrganToggles(undefined, options.organToggles);
  let forsetiApplied = false;
  if (organToggles.forseti && options.queryText && options.queryText.trim().length > 0 && orderedNeighbors.length > 0) {
    const forsetiCandidates = orderedNeighbors
      .map(([nuid, z]) => {
        const card = world.cards.get(nuid);
        if (!card || card.deleted) return null;
        return {
          id: nuid,
          text: `${card.title} ${card.content ?? ''} ${(card.tags ?? []).join(' ')}`,
          boundary: card.boundary ? { state: card.boundary.state } : undefined,
          z,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const parentLidText = [focalNode.identity.title, focalNode.boundary.summaryDigest ?? ''].filter(Boolean).join(' ');
    const rr = rerankCandidatesWithForseti(forsetiCandidates, options.queryText, {
      observerRole: observerCtx.role,
      parentLidText,
      enabled: true,
    });
    if (rr.usedForseti) {
      forsetiApplied = true;
      orderedNeighbors = rr.ranked.map((item) => [item.id, item.z]);
    }
  } else if (orderedNeighbors.length > maxNeighbors) {
    const candCards = orderedNeighbors
      .map(([nuid]) => world.cards.get(nuid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c && !c.deleted));
    const ranked = selectTopKDeskNodes(candCards, world.links, {
      topK: maxNeighbors,
      queryText: options.queryText,
      seedNuids: [focalNode.identity.nuid],
      observer: observerCtx.observer,
      role: observerCtx.role,
      rspProfile: options.rsp?.computeModulation(),
      overlay: options.overlay,
    });
    const prioritized: Array<[string, 0 | 1]> = [];
    for (const r of ranked) {
      const z = neighborZoom.get(r.card.nuid);
      if (z !== undefined) prioritized.push([r.card.nuid, z]);
    }
    orderedNeighbors = prioritized;
  }

  let projectedNeighbors: Array<{ nNuid: string; z: 0 | 1; projected: CognitiveNodeView }> = [];
  for (const [nNuid, z] of orderedNeighbors) {
    if (projectedNeighbors.length >= maxNeighbors && !options.enableCmiDedup) break;
    const projected = projectCognitiveNodeForObserver(world, nNuid, observerCtx, {
      zoom: z,
      topology: options.topology,
      boundaries: options.boundaries,
      rsp: options.rsp,
      includeVttEmbodiment: options.includeVttEmbodiment,
    });
    if (!projected) continue;
    projectedNeighbors.push({ nNuid, z, projected });
  }

  if (options.enableCmiDedup && options.queryText) {
    const parentLidText = [
      focalNode.identity.title,
      focalNode.boundary.summaryDigest ?? '',
    ]
      .filter(Boolean)
      .join(' ');
    const dedup = deduplicateHorizonByCmi(
      projectedNeighbors.map((entry, idx) => ({
        id: entry.projected.identity.nuid,
        text: [
          entry.projected.identity.title,
          entry.projected.boundary.summaryDigest ?? '',
          Object.values(entry.projected.state.facts)
            .filter((v) => typeof v === 'string')
            .join(' '),
        ]
          .filter(Boolean)
          .join(' '),
        baseScoreMilli: 1000 - idx,
        boundary: { state: entry.projected.boundary.state },
        entry,
      })),
      {
        goalText: options.queryText,
        parentLidText,
        minResidualMilli: options.cmiMinResidualMilli ?? 1,
        maxSelected: maxNeighbors,
        observerRole: observerCtx.role,
      },
    );
    projectedNeighbors = dedup.selected.map((s) => s.candidate.entry);
  }

  let addedNeighbors = 0;
  for (const { z, projected } of projectedNeighbors) {
    if (addedNeighbors >= maxNeighbors) break;
    visibleViews.set(projected.identity.nuid, projected);
    zoomMap[projected.identity.nuid] = z;
    contextNodes.push(cognitiveNodeToLoreContextNode(projected, z));
    addedNeighbors += 1;
  }

  const edges: LoreContextEdge[] = [];
  const edgeDedup = new Set<string>();
  const emittedEdgeIds = new Set<string>();
  for (const view of visibleViews.values()) {
    const srcNuid = view.identity.nuid;
    for (const e of view.topology.lateralEdges) {
      const tgtNuid = resolveWorldCardNuid(world, e.targetNuid);
      if (!tgtNuid || !visibleViews.has(tgtNuid)) continue;
      const key = `${srcNuid}::${e.relation}::${tgtNuid}::${e.direction}::${e.axis}`;
      if (edgeDedup.has(key)) continue;
      edgeDedup.add(key);
      const baseId = `${srcNuid}:${e.relation}:${tgtNuid}`;
      const uniqueId = emittedEdgeIds.has(baseId) ? `${baseId}:${e.direction}:${e.axis}` : baseId;
      emittedEdgeIds.add(uniqueId);
      edges.push({
        id: uniqueId,
        source: srcNuid,
        relation: e.relation,
        target: tgtNuid,
        direction: e.direction,
        axis: e.axis,
      });
    }
  }

  const document: LoreContextDocument = {
    version: 1,
    nodes: contextNodes,
    edges,
    simulationState:
      options.cycleId !== undefined
        ? {
            cycleId: options.cycleId,
            cycleIndex: options.cycleIndex ?? world.tick,
            seed: options.seed ?? 1,
          }
        : null,
    activeEvent: null,
    memoryReferences: [],
  };

  return {
    allowed: true,
    focalNode,
    zoomMap,
    document,
    text: serializeLoreContext(document),
    forsetiApplied,
  };
}
