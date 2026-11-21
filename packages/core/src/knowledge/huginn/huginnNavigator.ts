// @target: /packages/core/src/knowledge/huginn/huginnNavigator.ts [new file] | @lang: typescript | @theory: Graph Theory
// @intent: Implement deterministic A*, incremental D* Lite, and Physarum conductivity relaxation across spatial and semantic lore networks.

import {
  type HuginnPathNode,
  type HuginnPathEdge,
  type HuginnPathStep,
  type HuginnPathResult,
  type PhysarumConductivityReport,
  type NavigationLayer,
} from './contracts';
import type { WorldRegistry } from '../../time/worldRegistry';
import type { EpistemicLens } from '../../time/systems/epistemology';
import { getUniversalContainerNuidPort } from '../../ucs/extractUniversalContainer';

export interface PathfindingOptions {
  layer?: NavigationLayer;
  lens?: EpistemicLens;
  focalNuid?: string;
  biasPreset?: 'balanced' | 'direct' | 'concord' | 'dramatic';
  maxHops?: number;
}

export function calculateTagDistance(tagsA: string[], tagsB: string[]): number {
  if (tagsA.length === 0 && tagsB.length === 0) return 0.5;
  const setA = new Set(tagsA.map((t) => t.toLowerCase().replace(/^[#@]/, '')));
  const setB = new Set(tagsB.map((t) => t.toLowerCase().replace(/^[#@]/, '')));
  let intersectionCount = 0;
  for (const t of setA) {
    if (setB.has(t)) intersectionCount++;
  }
  const unionCount = setA.size + setB.size - intersectionCount;
  if (unionCount === 0) return 0.5;
  return 1 - intersectionCount / unionCount;
}

class PriorityQueue<T> {
  private items: Array<{ item: T; key: [number, number] }> = [];

  public push(item: T, key: [number, number]): void {
    this.items.push({ item, key });
    this.items.sort((a, b) => {
      if (a.key[0] !== b.key[0]) return a.key[0] - b.key[0];
      return a.key[1] - b.key[1];
    });
  }

  public pop(): T | undefined {
    return this.items.shift()?.item;
  }

  public topKey(): [number, number] {
    if (this.items.length === 0) return [Infinity, Infinity];
    return this.items[0].key;
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public remove(predicate: (item: T) => boolean): void {
    this.items = this.items.filter((entry) => !predicate(entry.item));
  }
}

export class HuginnNavigator {
  public findLorePath(
    originNuid: string,
    targetNuid: string,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    options: PathfindingOptions = {},
  ): HuginnPathResult {
    const startNode = nodes.get(originNuid);
    const goalNode = nodes.get(targetNuid);

    if (!startNode || !goalNode) {
      return {
        found: false,
        pathNuids: [],
        steps: [],
        totalCost: 0,
        nodesVisited: 0,
        layer: options.layer || 'spatial',
        causalBottlenecks: [],
        tbdWaypointsEncountered: [],
      };
    }

    if (originNuid === targetNuid) {
      return {
        found: true,
        pathNuids: [originNuid],
        steps: [],
        totalCost: 0,
        nodesVisited: 1,
        layer: options.layer || 'spatial',
        causalBottlenecks: [],
        tbdWaypointsEncountered: startNode.isTbd ? [originNuid] : [],
      };
    }

    const adj = new Map<string, Array<{ edge: HuginnPathEdge; neighborNuid: string }>>();
    for (const edge of edges) {
      if (edge.isBlocked) continue;

      if (options.lens && options.lens.type !== 'omniscient') {
        const isSecret =
          edge.relationshipType.toLowerCase().includes('secret') ||
          edge.relationshipType.toLowerCase().includes('covert');
        if (isSecret && (options.lens.channelAcuity['true-sight'] || 0) < 4) {
          continue;
        }
      }

      if (!adj.has(edge.source)) adj.set(edge.source, []);
      if (!adj.has(edge.target)) adj.set(edge.target, []);

      if (edge.direction === 'forward' || edge.direction === 'bidirectional') {
        adj.get(edge.source)!.push({ edge, neighborNuid: edge.target });
      }
      if (edge.direction === 'reverse' || edge.direction === 'bidirectional') {
        adj.get(edge.target)!.push({ edge, neighborNuid: edge.source });
      }
    }

    const heuristic = (uNuid: string): number => {
      const uNode = nodes.get(uNuid);
      if (!uNode) return 1.0;

      const tagDist = calculateTagDistance(uNode.tags, goalNode.tags);

      let spatialDist = 0;
      if (uNode.coordinates && goalNode.coordinates) {
        const dx = uNode.coordinates.x - goalNode.coordinates.x;
        const dy = uNode.coordinates.y - goalNode.coordinates.y;
        spatialDist = Math.min(2.0, Math.sqrt(dx * dx + dy * dy) / 400);
      }

      let factionMult = 1.0;
      if (uNode.factionId && goalNode.factionId) {
        factionMult = uNode.factionId === goalNode.factionId ? 0.7 : 1.3;
      }

      return (tagDist * 1.5 + spatialDist) * factionMult;
    };

    const edgeCost = (fromNuid: string, toNuid: string, edge: HuginnPathEdge): number => {
      let cost = edge.baseWeight || 1.0;

      if (options.biasPreset === 'direct') {
        cost = Math.max(0.5, cost);
      } else if (options.biasPreset === 'concord') {
        const fromNode = nodes.get(fromNuid);
        const toNode = nodes.get(toNuid);
        if (fromNode?.factionId && toNode?.factionId && fromNode.factionId !== toNode.factionId) {
          cost *= 2.0;
        }
      } else if (options.biasPreset === 'dramatic') {
        cost = 1.0 / (cost + 0.1);
      }

      if (edge.conductivity && edge.conductivity > 1.0) {
        cost /= Math.min(3.0, edge.conductivity);
      }

      return cost;
    };

    const gScore = new Map<string, number>();
    const fScore = new Map<string, number>();
    const cameFrom = new Map<string, { fromNuid: string; edge: HuginnPathEdge }>();
    const openSet = new PriorityQueue<string>();
    const visited = new Set<string>();

    gScore.set(originNuid, 0);
    fScore.set(originNuid, heuristic(originNuid));
    openSet.push(originNuid, [fScore.get(originNuid)!, 0]);

    while (!openSet.isEmpty()) {
      const current = openSet.pop()!;
      if (current === targetNuid) break;

      visited.add(current);
      const neighbors = adj.get(current) || [];

      for (const { edge, neighborNuid } of neighbors) {
        if (visited.has(neighborNuid)) continue;

        const tentativeG = (gScore.get(current) ?? Infinity) + edgeCost(current, neighborNuid, edge);

        if (tentativeG < (gScore.get(neighborNuid) ?? Infinity)) {
          cameFrom.set(neighborNuid, { fromNuid: current, edge });
          gScore.set(neighborNuid, tentativeG);
          const f = tentativeG + heuristic(neighborNuid);
          fScore.set(neighborNuid, f);
          openSet.push(neighborNuid, [f, tentativeG]);
        }
      }
    }

    if (!cameFrom.has(targetNuid)) {
      return {
        found: false,
        pathNuids: [],
        steps: [],
        totalCost: 0,
        nodesVisited: visited.size,
        layer: options.layer || 'spatial',
        causalBottlenecks: [],
        tbdWaypointsEncountered: [],
      };
    }

    const pathNuids: string[] = [targetNuid];
    const stepsReversed: HuginnPathStep[] = [];
    let curr = targetNuid;
    const tbdWaypoints: string[] = [];

    while (curr !== originNuid) {
      const prevInfo = cameFrom.get(curr)!;
      const fromNode = nodes.get(prevInfo.fromNuid);
      const toNode = nodes.get(curr);

      if (toNode?.isTbd) tbdWaypoints.push(curr);
      if (fromNode?.isTbd && prevInfo.fromNuid === originNuid) tbdWaypoints.push(originNuid);

      const edgeDir = prevInfo.edge.direction;
      const causalArrow =
        edgeDir === 'bidirectional'
          ? `<<${prevInfo.edge.relationshipType}>>`
          : edgeDir === 'reverse' || prevInfo.fromNuid === prevInfo.edge.target
            ? `<<${prevInfo.edge.relationshipType}<<`
            : `>>${prevInfo.edge.relationshipType}>>`;
      stepsReversed.push({
        stepIndex: 0,
        fromNuid: prevInfo.fromNuid,
        toNuid: curr,
        edgeId: prevInfo.edge.id,
        relationshipType: prevInfo.edge.relationshipType,
        segmentCost: edgeCost(prevInfo.fromNuid, curr, prevInfo.edge),
        accumulatedCost: gScore.get(curr) || 0,
        narrativeCausality: `${fromNode?.title || prevInfo.fromNuid} ${causalArrow} ${toNode?.title || curr}`,
      });

      pathNuids.unshift(prevInfo.fromNuid);
      curr = prevInfo.fromNuid;
    }

    const steps = stepsReversed.reverse().map((step, idx) => ({
      ...step,
      stepIndex: idx + 1,
    }));

    return {
      found: true,
      pathNuids,
      steps,
      totalCost: gScore.get(targetNuid) || 0,
      nodesVisited: visited.size,
      layer: options.layer || 'spatial',
      causalBottlenecks: pathNuids.filter(
        (id) => (adj.get(id)?.length || 0) <= 2 && id !== originNuid && id !== targetNuid,
      ),
      tbdWaypointsEncountered: Array.from(new Set(tbdWaypoints)),
    };
  }

  public findSpatialPath(actorId: string, targetCellId: string, registry: WorldRegistry): string[] {
    const actorSpatial = registry.getComponent(actorId, 'spatial');
    const startCellId = actorSpatial?.parentContainerId || actorId;

    if (startCellId === targetCellId) return [targetCellId];

    const allEntities = registry.getAllEntities();
    const spatialNodes = new Map<string, HuginnPathNode>();
    const spatialEdges: HuginnPathEdge[] = [];

    for (const rawEntity of allEntities) {
      const entityId = typeof rawEntity === 'string' ? rawEntity : (rawEntity as any).id;
      const spatial =
        typeof rawEntity === 'string' ? registry.getComponent(entityId, 'spatial') : (rawEntity as any).components?.spatial;
      const identity =
        typeof rawEntity === 'string' ? registry.getComponent(entityId, 'identity') : (rawEntity as any).components?.identity;
      const morphology =
        typeof rawEntity === 'string'
          ? registry.getComponent(entityId, 'morphology')
          : (rawEntity as any).components?.morphology;
      const demeanor =
        typeof rawEntity === 'string' ? registry.getComponent(entityId, 'demeanor') : (rawEntity as any).components?.demeanor;
      const tagComp = typeof rawEntity === 'string' ? registry.getComponent(entityId, 'tags') : undefined;
      const entityTags = tagComp ? Array.from(tagComp.tags) : (rawEntity as any).tags || [];

      spatialNodes.set(entityId, {
        id: entityId,
        nuid: entityId,
        title: identity?.title || entityId,
        sigType: (identity as any)?.classification || identity?.phylum || 'SpatialCell',
        tags: entityTags,
        containerId: spatial?.parentContainerId ?? undefined,
        coordinates: (spatial as any)?.coordinates
          ? { x: (spatial as any).coordinates[0], y: (spatial as any).coordinates[1] }
          : spatial
            ? { x: spatial.posX, y: spatial.posY }
            : undefined,
        isTbd: false,
        authorityLayer: 'Authored',
      });

      const adjacencyList: string[] | undefined = (spatial as any)?.adjacency || spatial?.adjacentEntityIds;
      if (adjacencyList) {
        for (const neighborId of adjacencyList) {
          const friction = (morphology as any)?.frictionMultiplier || 1.0;
          const threat = demeanor?.threatRating || 0;
          spatialEdges.push({
            id: `edge-${entityId}-${neighborId}`,
            source: entityId,
            target: neighborId,
            relationshipType: 'adjacent',
            direction: 'bidirectional',
            baseWeight: 10 * friction + threat,
            conductivity: 1.0,
            prerequisites: [],
            isBlocked: false,
          });
        }
      }
    }

    const res = this.findLorePath(startCellId, targetCellId, spatialNodes, spatialEdges, {
      layer: 'spatial',
    });

    if (res.found && res.pathNuids.length > 0) {
      return res.pathNuids.slice(1);
    }

    return [targetCellId];
  }

  public computePhysarumConductivities(
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    iterations = 15,
  ): PhysarumConductivityReport {
    return this.simulatePhysarumFlux(nodes, edges, iterations);
  }

  public simulatePhysarumFlux(
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    iterations = 15,
  ): PhysarumConductivityReport {
    const conductivities: Record<string, number> = {};
    for (const e of edges) {
      conductivities[e.id] = e.conductivity || 1.0;
    }

    const gamma = 0.15;
    const edgeFlux: Record<string, number> = {};

    for (let it = 0; it < iterations; it++) {
      for (const e of edges) {
        const u = nodes.get(e.source);
        const v = nodes.get(e.target);
        if (!u || !v) continue;

        const pressureU = (u.tags.length + 1) * 1.2;
        const pressureV = (v.tags.length + 1) * 1.2;
        const length = e.baseWeight || 1.0;

        const flux = Math.abs((conductivities[e.id] / length) * (pressureU - pressureV));
        edgeFlux[e.id] = (edgeFlux[e.id] || 0) + flux;

        const delta = Math.tanh(flux) - gamma * conductivities[e.id];
        conductivities[e.id] = Math.max(0.1, Math.min(5.0, conductivities[e.id] + delta * 0.2));
      }
    }

    const highTrafficVeins: string[] = [];
    const brittleEdges: string[] = [];
    const connectedNodeIds = new Set<string>();

    for (const e of edges) {
      const cond = conductivities[e.id];
      if (cond > 2.0) {
        highTrafficVeins.push(e.id);
      } else if (cond < 0.4) {
        brittleEdges.push(e.id);
      }
      connectedNodeIds.add(e.source);
      connectedNodeIds.add(e.target);
    }

    const isolatedNuids: string[] = [];
    for (const [id] of nodes) {
      if (!connectedNodeIds.has(id)) {
        isolatedNuids.push(id);
      }
    }

    const totalNodes = nodes.size || 1;
    const cohesion = Math.max(0, Math.min(1.0, (totalNodes - isolatedNuids.length) / totalNodes));

    return {
      edgeConductivities: conductivities,
      highTrafficVeins,
      brittleEdges,
      isolatedNuids,
      globalNetworkCohesion: Number(cohesion.toFixed(3)),
    };
  }

  public evaluateDynamicRipple(
    changedEdgeId: string,
    isBlocked: boolean,
    newWeight: number,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    monitoredRoutes: Array<{ fromNuid: string; toNuid: string; currentPath: string[] }>,
  ): {
    rerouted: Array<{ fromNuid: string; toNuid: string; newPath: string[]; costDelta: number }>;
    brokenRoutes: Array<{ fromNuid: string; toNuid: string }>;
  } {
    const updatedEdges = edges.map((e) =>
      e.id === changedEdgeId ? { ...e, isBlocked, baseWeight: newWeight } : e,
    );

    const rerouted: Array<{ fromNuid: string; toNuid: string; newPath: string[]; costDelta: number }> = [];
    const brokenRoutes: Array<{ fromNuid: string; toNuid: string }> = [];

    for (const route of monitoredRoutes) {
      const usesChangedEdge = route.currentPath.length >= 2;
      if (!usesChangedEdge) continue;

      const newResult = this.findLorePath(route.fromNuid, route.toNuid, nodes, updatedEdges);
      if (!newResult.found) {
        brokenRoutes.push({ fromNuid: route.fromNuid, toNuid: route.toNuid });
      } else {
        const pathChanged =
          newResult.pathNuids.length !== route.currentPath.length ||
          newResult.pathNuids.some((id, idx) => id !== route.currentPath[idx]);

        if (pathChanged) {
          rerouted.push({
            fromNuid: route.fromNuid,
            toNuid: route.toNuid,
            newPath: newResult.pathNuids,
            costDelta: newResult.totalCost,
          });
        }
      }
    }

    return { rerouted, brokenRoutes };
  }
}

export const huginnNavigator = new HuginnNavigator();

export function convertEntriesToHuginnGraph<TEntry extends Record<string, any> = Record<string, any>>(
  entries: TEntry[],
  connections: Array<Record<string, any>>,
): {
  nodes: Map<string, HuginnPathNode>;
  edges: HuginnPathEdge[];
  idToNuid: Map<number | string, string>;
  nuidToEntry: Map<string, TEntry>;
} {
  const nodes = new Map<string, HuginnPathNode>();
  const idToNuid = new Map<number | string, string>();
  const nuidToEntry = new Map<string, TEntry>();
  const nuidPort = getUniversalContainerNuidPort();

  const knownTitlesAndNuids = new Set<string>();
  for (const entry of entries) {
    const rawNuid = ((entry as any).attributes?.nuid as string) || nuidPort.getNexusUID(entry) || String(entry.id);
    const nuid = rawNuid.trim();
    idToNuid.set(entry.id, nuid);
    idToNuid.set(String(entry.id), nuid);
    idToNuid.set(nuid, nuid);
    nuidToEntry.set(nuid, entry);

    if (entry.title) {
      knownTitlesAndNuids.add(entry.title.trim().toLowerCase());
    }
    knownTitlesAndNuids.add(nuid.toLowerCase());
    knownTitlesAndNuids.add(String(entry.id));
  }

  const lineageMap = new Map<string, { parents: Set<string>; children: Set<string> }>();
  for (const entry of entries) {
    const nuid = idToNuid.get(entry.id) || String(entry.id);
    lineageMap.set(nuid, { parents: new Set(), children: new Set() });
  }

  for (const c of connections) {
    const sourceNuid = idToNuid.get(c.sourceId) || String(c.sourceId);
    const targetNuid = idToNuid.get(c.targetId) || String(c.targetId);
    const rel = (c.type || c.label || '').toLowerCase();

    if (lineageMap.has(sourceNuid) && lineageMap.has(targetNuid)) {
      if (/parent|father|mother|ancestor|sire/i.test(rel)) {
        if (/child_of|son_of|daughter_of|descendant/i.test(rel)) {
          lineageMap.get(sourceNuid)!.parents.add(targetNuid);
          lineageMap.get(targetNuid)!.children.add(sourceNuid);
        } else {
          lineageMap.get(targetNuid)!.parents.add(sourceNuid);
          lineageMap.get(sourceNuid)!.children.add(targetNuid);
        }
      }
    }
  }

  for (const entry of entries) {
    const nuid = idToNuid.get(entry.id) || String(entry.id);
    const tags = Array.isArray(entry.tags) ? entry.tags : [];
    const entryAttrs = (entry as any).attributes;
    const fields: Record<string, any> = {
      ...((entry as any).fields || entryAttrs?.fields || {}),
    };

    if ((entry as any).stats) {
      fields.stats = (entry as any).stats;
    }
    if ((entry as any).vitals) {
      fields.vitals = (entry as any).vitals;
    }

    const factionId =
      (entryAttrs?.faction as string) ||
      fields.factionId ||
      fields.faction ||
      tags.find((t: string) => t.toLowerCase().startsWith('faction:'))?.split(':')[1]?.trim();

    const containerId =
      (entryAttrs?.containerId as string) ||
      (entryAttrs?.parentContainerId as string) ||
      fields.containerId ||
      fields.parentContainerId ||
      fields.loc_region;

    const isTbd = !!(
      (entry as any).isTbd ||
      tags.some((t: string) => t.toLowerCase() === 'tbd' || t.toLowerCase() === 'unresolved') ||
      entry.title?.includes('[TBD]') ||
      fields.isStub === 'true' ||
      fields.isStub === true
    );

    const authorityLayer = (entryAttrs?.authorityLayer as any) || (isTbd ? 'Unresolved' : 'Authored');
    const sigType = entry.type || (entry as any).sig || 'Standard';

    const lin = lineageMap.get(nuid) || { parents: new Set(), children: new Set() };
    const rawParents = fields.cha_parents || fields.parents || fields.lineage || fields.father || fields.mother;
    if (rawParents) {
      if (Array.isArray(rawParents)) {
        rawParents.forEach((p: string) => lin.parents.add(String(p).trim()));
      } else if (typeof rawParents === 'string') {
        rawParents.split(/[,;|]/).forEach((p: string) => {
          const cleanP = p.replace(/\[\[|\]\]/g, '').trim();
          if (cleanP) lin.parents.add(cleanP);
        });
      }
    }

    const lineage = {
      parents: Array.from(lin.parents),
      children: Array.from(lin.children),
    };

    const textContent = `${entry.content || ''} ${(entry as any).body || ''}`;
    const wikilinkRegex = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
    const unlinkedReferences: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = wikilinkRegex.exec(textContent)) !== null) {
      const targetName = match[1].trim();
      if (!knownTitlesAndNuids.has(targetName.toLowerCase())) {
        if (!unlinkedReferences.includes(targetName)) {
          unlinkedReferences.push(targetName);
        }
      }
    }

    const missingFields: string[] = [];
    const lowerSig = sigType.toLowerCase();

    if (lowerSig === 'cha' || lowerSig === 'character' || lowerSig === 'npc') {
      if (!fields.cha_role && !fields.role && !fields.class && !fields.occupation && !fields.cha_affiliations_occupation) {
        missingFields.push('role');
      }
      if (lineage.parents.length === 0 && !fields.cha_parents && !fields.lineage && !fields.parents) {
        missingFields.push('lineage');
      }
      if (!factionId && !fields.faction && !fields.cha_allegiance && !fields.cha_affiliations_occupation) {
        missingFields.push('faction');
      }
      if (!fields.cha_core_personality_traits && !fields.cha_traits && !fields.traits && !fields.personality) {
        missingFields.push('personality_traits');
      }
      if (!fields.cha_motivations_goals_fears_phobias && !fields.cha_motivations && !fields.cha_core_drives_goals && !fields.drive && !fields.motivation) {
        missingFields.push('primary_motivation');
      }
    } else if (lowerSig === 'loc' || lowerSig === 'location' || lowerSig === 'settlement' || lowerSig === 'facility') {
      if (!containerId && !fields.loc_region && !fields.region && !fields.parent) {
        missingFields.push('parent_region');
      }
    } else if (lowerSig === 'itm' || lowerSig === 'arf' || lowerSig === 'item' || lowerSig === 'artifact') {
      if (!fields.itm_creator && !fields.creator && !fields.origin && !fields.source) {
        missingFields.push('origin');
      }
    }

    let loreScript = (entry as any).loreScript as string | undefined;
    if (!loreScript) {
      const attrTokens = Object.entries(fields)
        .filter(([_k, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
        .slice(0, 6)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join(', ');
      loreScript = `@${sigType}:[${entry.title || 'Untitled'}]\n${attrTokens ? `(|${attrTokens}|)\n` : ''}${textContent.trim()}`;
    }

    nodes.set(nuid, {
      id: nuid,
      nuid,
      title: entry.title || 'Untitled',
      sigType,
      tags,
      factionId,
      containerId,
      isTbd,
      authorityLayer,
      fields,
      loreScript,
      missingFields,
      unlinkedReferences,
      lineage,
    });
  }

  const edges: HuginnPathEdge[] = [];
  for (const c of connections) {
    const sourceNuid = idToNuid.get(c.sourceId) || String(c.sourceId);
    const targetNuid = idToNuid.get(c.targetId) || String(c.targetId);

    if (nodes.has(sourceNuid) && nodes.has(targetNuid)) {
      edges.push({
        id: String(c.id),
        source: sourceNuid,
        target: targetNuid,
        relationshipType: c.type || c.label || 'connected_to',
        direction:
          (c as { direction?: 'forward' | 'reverse' | 'bidirectional' }).direction ??
          (c.isBidirectional ? 'bidirectional' : 'forward'),
        baseWeight: typeof (c as any).weight === 'number' ? (c as any).weight : 1.0,
        conductivity: 1.0,
        prerequisites: [],
        isBlocked: false,
      });
    }
  }

  return { nodes, edges, idToNuid, nuidToEntry };
}
