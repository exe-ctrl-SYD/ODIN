// @target: /packages/core/src/knowledge/muninn/contextHorizonAssembler.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Compress ECS state relative to a focal entity within a hop horizon while preserving vertical containment, RSP kinetics, and epistemic boundaries.

import { WorldRegistry } from '../../time/worldRegistry';
import { evaluateMediumKinetics } from '../../sim/rsp/rspKineticsEngine';
import type { RSPMediumState, RSPTrace } from '../../sim/rsp/types';

export interface EpistemicKnowledgeSnapshot {
  clearanceLevel: string;
  knownFacts: Array<{ topic: string; statement: string; confidence: number; source: string; isSecret?: boolean }>;
  witnessedMemories: Array<{ summary: string; emotionalImprint?: string }>;
  rumorsAndBeliefs: Array<{ topic: string; claim: string; believedAccuracy: number }>;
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
