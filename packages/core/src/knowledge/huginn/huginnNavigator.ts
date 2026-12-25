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
import type { CoreCardRecord, CoreLinkRecord } from '../../persistence/store';
import { getUniversalContainerNuidPort } from '../../ucs/extractUniversalContainer';
import { rankByHybridRelevance, type RelevanceCandidate } from '../../cognition/relevance/hybridScorer';
import { compareCodeUnit } from '../../kernel/fixedMath';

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

function keyLessThan(a: [number, number], b: [number, number]): boolean {
  const eps = 1e-9;
  if (a[0] < b[0] - eps) return true;
  if (a[0] > b[0] + eps) return false;
  return a[1] < b[1] - eps;
}

function costEquals(a: number, b: number): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= 1e-9;
}

function edgePassesLens(edge: HuginnPathEdge, options: PathfindingOptions): boolean {
  if (options.lens && options.lens.type !== 'omniscient') {
    const relLow = edge.relationshipType.toLowerCase();
    const isSecret = relLow.includes('secret') || relLow.includes('covert');
    if (isSecret && (options.lens.channelAcuity['true-sight'] || 0) < 4) {
      return false;
    }
  }
  return true;
}

function computeNormalizedEdgeCost(
  fromNuid: string,
  toNuid: string,
  edge: HuginnPathEdge,
  nodes: Map<string, HuginnPathNode>,
  options: PathfindingOptions,
): number {
  if (edge.isBlocked) return Infinity;
  let cost = edge.baseWeight > 0 ? edge.baseWeight : 1.0;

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
}

/** O(log N) binary min-heap keyed by lexicographic [k1, k2] pairs with O(1) membership lookup. */
class PriorityQueue<T> {
  private readonly items: Array<{ item: T; key: [number, number] }> = [];
  private readonly indexByItem = new Map<T, number>();

  private swap(i: number, j: number): void {
    const a = this.items[i];
    const b = this.items[j];
    this.items[i] = b;
    this.items[j] = a;
    this.indexByItem.set(b.item, i);
    this.indexByItem.set(a.item, j);
  }

  private siftUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!keyLessThan(this.items[i].key, this.items[parent].key)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(idx: number): void {
    let i = idx;
    const len = this.items.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < len && keyLessThan(this.items[left].key, this.items[smallest].key)) {
        smallest = left;
      }
      if (right < len && keyLessThan(this.items[right].key, this.items[smallest].key)) {
        smallest = right;
      }
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  public has(item: T): boolean {
    return this.indexByItem.has(item);
  }

  public push(item: T, key: [number, number]): void {
    const existing = this.indexByItem.get(item);
    if (existing !== undefined) {
      this.items[existing].key = key;
      this.siftUp(existing);
      this.siftDown(this.indexByItem.get(item)!);
      return;
    }
    const idx = this.items.length;
    this.items.push({ item, key });
    this.indexByItem.set(item, idx);
    this.siftUp(idx);
  }

  public pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0].item;
    this.indexByItem.delete(top);
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.indexByItem.set(last.item, 0);
      this.siftDown(0);
    }
    return top;
  }

  public topKey(): [number, number] {
    if (this.items.length === 0) return [Infinity, Infinity];
    return this.items[0].key;
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public removeItem(item: T): void {
    const idx = this.indexByItem.get(item);
    if (idx === undefined) return;
    this.indexByItem.delete(item);
    const last = this.items.pop()!;
    if (idx < this.items.length) {
      this.items[idx] = last;
      this.indexByItem.set(last.item, idx);
      this.siftUp(idx);
      const curIdx = this.indexByItem.get(last.item);
      if (curIdx !== undefined) this.siftDown(curIdx);
    }
  }

  public remove(predicate: (item: T) => boolean): void {
    const remaining = this.items.filter((entry) => !predicate(entry.item));
    this.items.length = 0;
    this.indexByItem.clear();
    for (const entry of remaining) {
      this.push(entry.item, entry.key);
    }
  }
}

export interface DStarLiteRepairResult extends HuginnPathResult {
  nodesExpandedInitial: number;
  nodesExpandedThisRepair: number;
  km: number;
  repairedLocally: boolean;
}

/**
 * Koenig & Likhachev (2002) incremental D* Lite replanner supporting directed graphs,
 * epistemic edge lenses, moving start vertices (km key shifting), and localized edge repair.
 */
export class DStarLitePlanner {
  private sStart: string;
  private sLast: string;
  private readonly sGoal: string;
  private km = 0;
  private readonly g = new Map<string, number>();
  private readonly rhs = new Map<string, number>();
  private readonly queue = new PriorityQueue<string>();
  private readonly nodes: Map<string, HuginnPathNode>;
  private readonly options: PathfindingOptions;
  private readonly edgesById = new Map<string, HuginnPathEdge>();
  private readonly succ = new Map<string, Array<{ edgeId: string; to: string }>>();
  private readonly pred = new Map<string, Array<{ edgeId: string; from: string }>>();
  private readonly minEdgeFloor: number;
  public nodesExpandedInitial = 0;
  public nodesExpandedLastRepair = 0;

  public constructor(
    originNuid: string,
    targetNuid: string,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    options: PathfindingOptions = {},
  ) {
    this.sStart = originNuid;
    this.sLast = originNuid;
    this.sGoal = targetNuid;
    this.nodes = nodes;
    this.options = options;

    let minCost = Infinity;
    for (const id of nodes.keys()) {
      this.g.set(id, Infinity);
      this.rhs.set(id, Infinity);
      this.succ.set(id, []);
      this.pred.set(id, []);
    }

    for (const rawEdge of edges) {
      if (!edgePassesLens(rawEdge, options)) continue;
      const copy: HuginnPathEdge = { ...rawEdge };
      this.edgesById.set(copy.id, copy);
      if (!this.succ.has(copy.source)) this.succ.set(copy.source, []);
      if (!this.succ.has(copy.target)) this.succ.set(copy.target, []);
      if (!this.pred.has(copy.source)) this.pred.set(copy.source, []);
      if (!this.pred.has(copy.target)) this.pred.set(copy.target, []);

      if (copy.direction === 'forward' || copy.direction === 'bidirectional') {
        this.succ.get(copy.source)!.push({ edgeId: copy.id, to: copy.target });
        this.pred.get(copy.target)!.push({ edgeId: copy.id, from: copy.source });
        const c = computeNormalizedEdgeCost(copy.source, copy.target, copy, this.nodes, this.options);
        if (Number.isFinite(c) && c > 0 && c < minCost) minCost = c;
      }
      if (copy.direction === 'reverse' || copy.direction === 'bidirectional') {
        this.succ.get(copy.target)!.push({ edgeId: copy.id, to: copy.source });
        this.pred.get(copy.source)!.push({ edgeId: copy.id, from: copy.target });
        const c = computeNormalizedEdgeCost(copy.target, copy.source, copy, this.nodes, this.options);
        if (Number.isFinite(c) && c > 0 && c < minCost) minCost = c;
      }
    }

    this.minEdgeFloor = Number.isFinite(minCost) ? Math.max(0.05, minCost) : 0.5;

    if (nodes.has(this.sStart) && nodes.has(this.sGoal) && this.sStart !== this.sGoal) {
      this.rhs.set(this.sGoal, 0);
      this.queue.push(this.sGoal, this.calculateKey(this.sGoal));
      this.nodesExpandedInitial = this.computeShortestPath();
      this.nodesExpandedLastRepair = this.nodesExpandedInitial;
    } else if (this.sStart === this.sGoal && nodes.has(this.sGoal)) {
      this.g.set(this.sGoal, 0);
      this.rhs.set(this.sGoal, 0);
    }
  }

  private heuristic(aNuid: string, bNuid: string): number {
    if (aNuid === bNuid) return 0;
    const a = this.nodes.get(aNuid);
    const b = this.nodes.get(bNuid);
    if (!a || !b) return 0;
    // Bounded strictly below minEdgeFloor to preserve consistency & optimality across arbitrary graphs.
    const tagTerm = calculateTagDistance(a.tags, b.tags);
    let spatialTerm = 0;
    if (a.coordinates && b.coordinates) {
      const dx = a.coordinates.x - b.coordinates.x;
      const dy = a.coordinates.y - b.coordinates.y;
      spatialTerm = Math.min(1.0, Math.hypot(dx, dy) / 400);
    }
    return this.minEdgeFloor * 0.5 * (0.5 * tagTerm + 0.5 * spatialTerm);
  }

  private calculateKey(u: string): [number, number] {
    const gu = this.g.get(u) ?? Infinity;
    const rhsu = this.rhs.get(u) ?? Infinity;
    const minVal = Math.min(gu, rhsu);
    return [minVal + this.heuristic(this.sStart, u) + this.km, minVal];
  }

  private edgeCost(u: string, edgeId: string, v: string): number {
    const edge = this.edgesById.get(edgeId);
    if (!edge) return Infinity;
    return computeNormalizedEdgeCost(u, v, edge, this.nodes, this.options);
  }

  private updateVertex(u: string): void {
    if (u !== this.sGoal) {
      let best = Infinity;
      for (const s of this.succ.get(u) ?? []) {
        const c = this.edgeCost(u, s.edgeId, s.to);
        if (!Number.isFinite(c)) continue;
        const gs = this.g.get(s.to) ?? Infinity;
        if (c + gs < best) best = c + gs;
      }
      this.rhs.set(u, best);
    }
    this.queue.removeItem(u);
    const gu = this.g.get(u) ?? Infinity;
    const rhsu = this.rhs.get(u) ?? Infinity;
    if (!costEquals(gu, rhsu)) {
      this.queue.push(u, this.calculateKey(u));
    }
  }

  private computeShortestPath(): number {
    let expanded = 0;
    const maxIters = Math.max(4096, this.nodes.size * 24);
    while (
      !this.queue.isEmpty() &&
      expanded < maxIters &&
      (keyLessThan(this.queue.topKey(), this.calculateKey(this.sStart)) ||
        !costEquals(this.rhs.get(this.sStart) ?? Infinity, this.g.get(this.sStart) ?? Infinity))
    ) {
      const kOld = this.queue.topKey();
      const u = this.queue.pop()!;
      expanded += 1;
      const kNew = this.calculateKey(u);

      if (keyLessThan(kOld, kNew)) {
        this.queue.push(u, kNew);
      } else {
        const gu = this.g.get(u) ?? Infinity;
        const rhsu = this.rhs.get(u) ?? Infinity;
        if (gu > rhsu) {
          this.g.set(u, rhsu);
          for (const p of this.pred.get(u) ?? []) {
            this.updateVertex(p.from);
          }
        } else {
          this.g.set(u, Infinity);
          for (const p of this.pred.get(u) ?? []) {
            this.updateVertex(p.from);
          }
          this.updateVertex(u);
        }
      }
    }
    return expanded;
  }

  public getKm(): number {
    return this.km;
  }

  public getStartNuid(): string {
    return this.sStart;
  }

  public updateEdgeCost(
    edgeId: string,
    isBlocked: boolean,
    newWeight?: number,
  ): DStarLiteRepairResult {
    const edge = this.edgesById.get(edgeId);
    if (!edge) {
      const cur = this.getCurrentPath(0);
      return { ...cur, repairedLocally: false };
    }
    edge.isBlocked = isBlocked;
    if (newWeight !== undefined && Number.isFinite(newWeight)) {
      edge.baseWeight = newWeight;
    }

    if (edge.direction === 'forward' || edge.direction === 'bidirectional') {
      this.updateVertex(edge.source);
    }
    if (edge.direction === 'reverse' || edge.direction === 'bidirectional') {
      this.updateVertex(edge.target);
    }

    this.nodesExpandedLastRepair = this.computeShortestPath();
    return { ...this.getCurrentPath(this.nodesExpandedLastRepair), repairedLocally: true };
  }

  public updateNodeIncidentEdges(
    nodeNuid: string,
    isBlocked: boolean,
    newWeight?: number,
  ): DStarLiteRepairResult {
    const touchedVertices = new Set<string>();
    for (const edge of this.edgesById.values()) {
      if (edge.source !== nodeNuid && edge.target !== nodeNuid) continue;
      edge.isBlocked = isBlocked;
      if (newWeight !== undefined && Number.isFinite(newWeight)) {
        edge.baseWeight = newWeight;
      }
      if (edge.direction === 'forward' || edge.direction === 'bidirectional') {
        touchedVertices.add(edge.source);
      }
      if (edge.direction === 'reverse' || edge.direction === 'bidirectional') {
        touchedVertices.add(edge.target);
      }
    }
    for (const v of touchedVertices) {
      this.updateVertex(v);
    }
    this.nodesExpandedLastRepair = this.computeShortestPath();
    return { ...this.getCurrentPath(this.nodesExpandedLastRepair), repairedLocally: true };
  }

  public moveStart(nextStartNuid: string): DStarLiteRepairResult {
    if (!this.nodes.has(nextStartNuid)) {
      return { ...this.getCurrentPath(0), repairedLocally: false };
    }
    this.km += this.heuristic(this.sLast, nextStartNuid);
    this.sLast = nextStartNuid;
    this.sStart = nextStartNuid;
    this.nodesExpandedLastRepair = this.computeShortestPath();
    return { ...this.getCurrentPath(this.nodesExpandedLastRepair), repairedLocally: true };
  }

  public getCurrentPath(lastRepairExpansions = this.nodesExpandedLastRepair): DStarLiteRepairResult {
    const layer = this.options.layer || 'spatial';
    if (!this.nodes.has(this.sStart) || !this.nodes.has(this.sGoal)) {
      return {
        found: false,
        pathNuids: [],
        steps: [],
        totalCost: 0,
        nodesVisited: lastRepairExpansions,
        layer,
        causalBottlenecks: [],
        tbdWaypointsEncountered: [],
        nodesExpandedInitial: this.nodesExpandedInitial,
        nodesExpandedThisRepair: lastRepairExpansions,
        km: this.km,
        repairedLocally: true,
      };
    }

    if (this.sStart === this.sGoal) {
      const n = this.nodes.get(this.sStart);
      return {
        found: true,
        pathNuids: [this.sStart],
        steps: [],
        totalCost: 0,
        nodesVisited: 1,
        layer,
        causalBottlenecks: [],
        tbdWaypointsEncountered: n?.isTbd ? [this.sStart] : [],
        nodesExpandedInitial: this.nodesExpandedInitial,
        nodesExpandedThisRepair: lastRepairExpansions,
        km: this.km,
        repairedLocally: true,
      };
    }

    const startG = this.g.get(this.sStart) ?? Infinity;
    if (!Number.isFinite(startG)) {
      return {
        found: false,
        pathNuids: [],
        steps: [],
        totalCost: 0,
        nodesVisited: lastRepairExpansions,
        layer,
        causalBottlenecks: [],
        tbdWaypointsEncountered: [],
        nodesExpandedInitial: this.nodesExpandedInitial,
        nodesExpandedThisRepair: lastRepairExpansions,
        km: this.km,
        repairedLocally: true,
      };
    }

    const pathNuids: string[] = [this.sStart];
    const steps: HuginnPathStep[] = [];
    const seen = new Set<string>([this.sStart]);
    const tbdWaypoints: string[] = [];
    let curr = this.sStart;
    let totalCost = 0;

    if (this.nodes.get(curr)?.isTbd) tbdWaypoints.push(curr);

    const maxHops = Math.max(8, this.nodes.size + 2);
    while (curr !== this.sGoal && steps.length < maxHops) {
      let bestNext: string | null = null;
      let bestEdge: HuginnPathEdge | null = null;
      let bestSegCost = 0;
      let bestScore = Infinity;

      for (const s of this.succ.get(curr) ?? []) {
        if (seen.has(s.to)) continue;
        const c = this.edgeCost(curr, s.edgeId, s.to);
        const gs = this.g.get(s.to) ?? Infinity;
        if (!Number.isFinite(c) || !Number.isFinite(gs)) continue;
        const score = c + gs;
        if (score < bestScore - 1e-9 || (costEquals(score, bestScore) && bestNext !== null && s.to < bestNext)) {
          bestScore = score;
          bestNext = s.to;
          bestEdge = this.edgesById.get(s.edgeId) ?? null;
          bestSegCost = c;
        }
      }

      if (!bestNext || !bestEdge) {
        return {
          found: false,
          pathNuids: [],
          steps: [],
          totalCost: 0,
          nodesVisited: lastRepairExpansions,
          layer,
          causalBottlenecks: [],
          tbdWaypointsEncountered: [],
          nodesExpandedInitial: this.nodesExpandedInitial,
          nodesExpandedThisRepair: lastRepairExpansions,
          km: this.km,
          repairedLocally: true,
        };
      }

      seen.add(bestNext);
      totalCost += bestSegCost;
      const fromNode = this.nodes.get(curr);
      const toNode = this.nodes.get(bestNext);
      if (toNode?.isTbd) tbdWaypoints.push(bestNext);

      const edgeDir = bestEdge.direction;
      const causalArrow =
        edgeDir === 'bidirectional'
          ? `<<${bestEdge.relationshipType}>>`
          : edgeDir === 'reverse' || curr === bestEdge.target
            ? `<<${bestEdge.relationshipType}<<`
            : `>>${bestEdge.relationshipType}>>`;

      steps.push({
        stepIndex: steps.length + 1,
        fromNuid: curr,
        toNuid: bestNext,
        edgeId: bestEdge.id,
        relationshipType: bestEdge.relationshipType,
        segmentCost: bestSegCost,
        accumulatedCost: totalCost,
        narrativeCausality: `${fromNode?.title || curr} ${causalArrow} ${toNode?.title || bestNext}`,
      });
      pathNuids.push(bestNext);
      curr = bestNext;
    }

    if (curr !== this.sGoal) {
      return {
        found: false,
        pathNuids: [],
        steps: [],
        totalCost: 0,
        nodesVisited: lastRepairExpansions,
        layer,
        causalBottlenecks: [],
        tbdWaypointsEncountered: [],
        nodesExpandedInitial: this.nodesExpandedInitial,
        nodesExpandedThisRepair: lastRepairExpansions,
        km: this.km,
        repairedLocally: true,
      };
    }

    return {
      found: true,
      pathNuids,
      steps,
      totalCost,
      nodesVisited: lastRepairExpansions,
      layer,
      causalBottlenecks: pathNuids.filter(
        (id) => (this.succ.get(id)?.length || 0) <= 2 && id !== this.sStart && id !== this.sGoal,
      ),
      tbdWaypointsEncountered: Array.from(new Set(tbdWaypoints)),
      nodesExpandedInitial: this.nodesExpandedInitial,
      nodesExpandedThisRepair: lastRepairExpansions,
      km: this.km,
      repairedLocally: true,
    };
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

    return [];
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

  public createDStarLiteSession(
    originNuid: string,
    targetNuid: string,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    options: PathfindingOptions = {},
  ): DStarLitePlanner {
    return new DStarLitePlanner(originNuid, targetNuid, nodes, edges, options);
  }

  public evaluateDynamicRipple(
    changedEdgeId: string,
    isBlocked: boolean,
    newWeight: number,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    monitoredRoutes: Array<{ fromNuid: string; toNuid: string; currentPath: string[] }>,
    sessions?: Map<string, DStarLitePlanner>,
  ): {
    rerouted: Array<{ fromNuid: string; toNuid: string; newPath: string[]; costDelta: number }>;
    brokenRoutes: Array<{ fromNuid: string; toNuid: string }>;
    incrementalExpansions: number;
  } {
    const rerouted: Array<{ fromNuid: string; toNuid: string; newPath: string[]; costDelta: number }> = [];
    const brokenRoutes: Array<{ fromNuid: string; toNuid: string }> = [];
    let incrementalExpansions = 0;

    for (const route of monitoredRoutes) {
      const usesChangedEdge = route.currentPath.length >= 2;
      if (!usesChangedEdge) continue;

      const routeKey = `${route.fromNuid}=>${route.toNuid}`;
      let session = sessions?.get(routeKey);
      if (!session) {
        session = new DStarLitePlanner(route.fromNuid, route.toNuid, nodes, edges);
        sessions?.set(routeKey, session);
      }

      const repaired = session.updateEdgeCost(changedEdgeId, isBlocked, newWeight);
      incrementalExpansions += repaired.nodesExpandedThisRepair;

      if (!repaired.found) {
        brokenRoutes.push({ fromNuid: route.fromNuid, toNuid: route.toNuid });
      } else {
        const pathChanged =
          repaired.pathNuids.length !== route.currentPath.length ||
          repaired.pathNuids.some((id, idx) => id !== route.currentPath[idx]);

        if (pathChanged) {
          rerouted.push({
            fromNuid: route.fromNuid,
            toNuid: route.toNuid,
            newPath: repaired.pathNuids,
            costDelta: repaired.totalCost,
          });
        }
      }
    }

    return { rerouted, brokenRoutes, incrementalExpansions };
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

export interface SleepDStarCachedSession {
  routeKey: string;
  originNuid: string;
  targetNuid: string;
  planner: DStarLitePlanner;
  edgeIds: Set<string>;
  lastPath: string[];
  lastCost: number;
}

export interface SleepDStarRouteCache {
  hubNuid: string | null;
  sessions: Map<string, SleepDStarCachedSession>;
  totalRepairs: number;
  totalNodesExpanded: number;
}

export interface SleepHubRouteRepairItem {
  originNuid: string;
  targetNuid: string;
  pathNuids: string[];
  totalCost: number;
  rerouted: boolean;
  broken: boolean;
  usedCachedSession: boolean;
  nodesExpanded: number;
}

export interface SleepHubRouteRepairReport {
  hubNuid: string | null;
  routesChecked: number;
  repairedRoutes: number;
  reroutedCount: number;
  brokenCount: number;
  nodesExpandedTotal: number;
  usedCachedSessions: number;
  repairedPaths: SleepHubRouteRepairItem[];
}

export function createSleepDStarRouteCache(): SleepDStarRouteCache {
  return {
    hubNuid: null,
    sessions: new Map(),
    totalRepairs: 0,
    totalNodesExpanded: 0,
  };
}

function isSleepActiveHubCandidate(card: CoreCardRecord | undefined): card is CoreCardRecord {
  if (!card || card.deleted) return false;
  if ((card.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage')) return false;
  if (String(card.fields?.status ?? '').toLowerCase() === 'cold-storage') return false;
  return true;
}

function toSleepHuginnNode(card: CoreCardRecord): HuginnPathNode {
  return {
    id: card.nuid,
    nuid: card.nuid,
    title: card.title,
    sigType: card.sig || 'CPT',
    tags: card.tags ? [...card.tags] : [],
    isTbd: String(card.fields?.status ?? '').toLowerCase() === 'tbd',
    authorityLayer: 'Authored',
    fields: card.fields ? { ...card.fields } : {},
    missingFields: [],
    unlinkedReferences: [],
  };
}

function computeSleepEdgeCostAndBlocked(
  link: CoreLinkRecord,
  cards: ReadonlyMap<string, CoreCardRecord>,
): { isBlocked: boolean; baseWeight: number } {
  const relLow = link.relationshipType.toLowerCase();
  const isBlocked =
    Boolean(link.isSecret) ||
    link.weightMilli === 0 ||
    relLow === 'contradicts' ||
    relLow === 'blocked';
  let baseWeight =
    typeof link.weightMilli === 'number' && Number.isFinite(link.weightMilli) && link.weightMilli > 0
      ? Math.max(0.25, 1000 / link.weightMilli)
      : 1.0;
  const srcCard = cards.get(link.sourceNuid);
  const tgtCard = cards.get(link.targetNuid);
  if (String(srcCard?.fields?.status ?? '').toLowerCase() === 'disputed') {
    baseWeight *= 3.0;
  }
  if (String(tgtCard?.fields?.status ?? '').toLowerCase() === 'disputed') {
    baseWeight *= 3.0;
  }
  return { isBlocked, baseWeight };
}

function pathsDiffer(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return true;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return true;
  }
  return false;
}

/**
 * Repair knowledge-graph routes between dirty cards and a structural hub using incremental D* Lite.
 * Reuses cached `DStarLitePlanner` sessions via `updateEdgeCost` whenever known edges change weight or break.
 */
export function repairHubRoutesWithDStarLite(params: {
  cards: ReadonlyMap<string, CoreCardRecord>;
  links: readonly CoreLinkRecord[];
  dirtyNuids: readonly string[];
  changedLinkIds?: readonly string[];
  incidentLinks?: ReadonlyMap<string, readonly CoreLinkRecord[]>;
  cache?: SleepDStarRouteCache;
  maxRoutes?: number;
  maxSubgraphNodes?: number;
  maxCachedSessions?: number;
}): SleepHubRouteRepairReport {
  const maxRoutes = Math.max(1, Math.min(12, Math.trunc(params.maxRoutes ?? 4)));
  const maxSubgraphNodes = Math.max(16, Math.min(320, Math.trunc(params.maxSubgraphNodes ?? 160)));
  const maxCachedSessions = Math.max(8, Math.min(256, Math.trunc(params.maxCachedSessions ?? 64)));
  const emptyReport = (hubNuid: string | null = null): SleepHubRouteRepairReport => ({
    hubNuid,
    routesChecked: 0,
    repairedRoutes: 0,
    reroutedCount: 0,
    brokenCount: 0,
    nodesExpandedTotal: 0,
    usedCachedSessions: 0,
    repairedPaths: [],
  });

  if (params.links.length === 0) {
    return emptyReport(params.cache?.hubNuid ?? null);
  }

  let incidentLinks = params.incidentLinks;
  if (!incidentLinks) {
    const built = new Map<string, CoreLinkRecord[]>();
    for (const link of params.links) {
      let sList = built.get(link.sourceNuid);
      if (!sList) {
        sList = [];
        built.set(link.sourceNuid, sList);
      }
      sList.push(link);
      if (link.targetNuid !== link.sourceNuid) {
        let tList = built.get(link.targetNuid);
        if (!tList) {
          tList = [];
          built.set(link.targetNuid, tList);
        }
        tList.push(link);
      }
    }
    incidentLinks = built;
  }

  const changedLinkSet = new Set(params.changedLinkIds ?? []);

  // 1. Choose structural hub: prefer valid cached hub, else local BFS highest-degree active card, else root/global hub.
  let hubNuid: string | null = null;
  if (
    params.cache?.hubNuid &&
    isSleepActiveHubCandidate(params.cards.get(params.cache.hubNuid)) &&
    (incidentLinks.get(params.cache.hubNuid)?.length ?? 0) > 0
  ) {
    hubNuid = params.cache.hubNuid;
  } else {
    const bfsVisited = new Set<string>();
    const bfsQueue: string[] = [];
    for (const nuid of params.dirtyNuids) {
      if (!nuid || bfsVisited.has(nuid)) continue;
      if (!isSleepActiveHubCandidate(params.cards.get(nuid))) continue;
      bfsVisited.add(nuid);
      bfsQueue.push(nuid);
      if (bfsVisited.size >= maxSubgraphNodes) break;
    }
    let bestHub: string | null = null;
    let bestDegree = -1;
    let qi = 0;
    while (qi < bfsQueue.length) {
      const cur = bfsQueue[qi++];
      const curLinks = incidentLinks.get(cur) ?? [];
      if (isSleepActiveHubCandidate(params.cards.get(cur)) && curLinks.length > bestDegree) {
        bestDegree = curLinks.length;
        bestHub = cur;
      }
      if (bfsVisited.size >= maxSubgraphNodes) continue;
      for (const lnk of curLinks) {
        const next = lnk.sourceNuid === cur ? lnk.targetNuid : lnk.sourceNuid;
        if (!next || bfsVisited.has(next)) continue;
        if (!isSleepActiveHubCandidate(params.cards.get(next))) continue;
        bfsVisited.add(next);
        bfsQueue.push(next);
        if (bfsVisited.size >= maxSubgraphNodes) break;
      }
    }
    if (!bestHub || bestDegree <= 0) {
      const rootFallback = 'ODIN-RUNE-ROOT-FE-SYD';
      if (
        isSleepActiveHubCandidate(params.cards.get(rootFallback)) &&
        (incidentLinks.get(rootFallback)?.length ?? 0) > 0
      ) {
        bestHub = rootFallback;
      } else {
        for (const [nuid, list] of incidentLinks.entries()) {
          if (list.length > bestDegree && isSleepActiveHubCandidate(params.cards.get(nuid))) {
            bestDegree = list.length;
            bestHub = nuid;
          }
        }
      }
    }
    hubNuid = bestHub;
  }

  if (!hubNuid) return emptyReport(null);
  if (params.cache) params.cache.hubNuid = hubNuid;

  // 2. Pick up to maxRoutes origins from dirtyNuids (or affected cached sessions when a bridge edge was deleted).
  const origins: string[] = [];
  const originSet = new Set<string>();
  for (const nuid of params.dirtyNuids) {
    if (!nuid || nuid === hubNuid || originSet.has(nuid)) continue;
    if (!isSleepActiveHubCandidate(params.cards.get(nuid))) continue;
    const hasIncident = (incidentLinks.get(nuid)?.length ?? 0) > 0;
    const hasSession = Boolean(params.cache?.sessions.has(`${nuid}=>${hubNuid}`));
    if (!hasIncident && !hasSession) continue;
    originSet.add(nuid);
    origins.push(nuid);
    if (origins.length >= maxRoutes) break;
  }
  if (origins.length < maxRoutes && changedLinkSet.size > 0 && params.cache) {
    for (const sess of params.cache.sessions.values()) {
      if (sess.targetNuid !== hubNuid || originSet.has(sess.originNuid)) continue;
      let touches = false;
      for (const eid of changedLinkSet) {
        if (sess.edgeIds.has(eid)) {
          touches = true;
          break;
        }
      }
      if (!touches) continue;
      if (!isSleepActiveHubCandidate(params.cards.get(sess.originNuid))) continue;
      originSet.add(sess.originNuid);
      origins.push(sess.originNuid);
      if (origins.length >= maxRoutes) break;
    }
  }

  if (origins.length === 0) return emptyReport(hubNuid);

  // 3. Extract a bounded subgraph around origins and hub.
  const subNodeSet = new Set<string>();
  const subQueue: string[] = [];
  const enqueueSub = (nuid: string): void => {
    if (!nuid || subNodeSet.has(nuid) || subNodeSet.size >= maxSubgraphNodes) return;
    if (!isSleepActiveHubCandidate(params.cards.get(nuid))) return;
    subNodeSet.add(nuid);
    subQueue.push(nuid);
  };
  enqueueSub(hubNuid);
  for (const o of origins) enqueueSub(o);
  let sq = 0;
  while (sq < subQueue.length && subNodeSet.size < maxSubgraphNodes) {
    const cur = subQueue[sq++];
    for (const lnk of incidentLinks.get(cur) ?? []) {
      const next = lnk.sourceNuid === cur ? lnk.targetNuid : lnk.sourceNuid;
      enqueueSub(next);
      if (subNodeSet.size >= maxSubgraphNodes) break;
    }
  }

  const subNodes = new Map<string, HuginnPathNode>();
  for (const nuid of subNodeSet) {
    const card = params.cards.get(nuid);
    if (card) subNodes.set(nuid, toSleepHuginnNode(card));
  }

  const subEdges: HuginnPathEdge[] = [];
  const subEdgeById = new Map<string, HuginnPathEdge>();
  const seenEdgeIds = new Set<string>();
  for (const nuid of subNodeSet) {
    for (const lnk of incidentLinks.get(nuid) ?? []) {
      if (seenEdgeIds.has(lnk.id)) continue;
      seenEdgeIds.add(lnk.id);
      if (!subNodeSet.has(lnk.sourceNuid) || !subNodeSet.has(lnk.targetNuid)) continue;
      const { isBlocked, baseWeight } = computeSleepEdgeCostAndBlocked(lnk, params.cards);
      const edge: HuginnPathEdge = {
        id: lnk.id,
        source: lnk.sourceNuid,
        target: lnk.targetNuid,
        relationshipType: lnk.relationshipType,
        direction: lnk.direction ?? (lnk.isBidirectional ? 'bidirectional' : 'forward'),
        baseWeight,
        conductivity: 1.0,
        prerequisites: [],
        isBlocked,
      };
      subEdges.push(edge);
      subEdgeById.set(edge.id, edge);
    }
  }

  const subEdgeIdSet = new Set(subEdgeById.keys());
  const dirtySet = new Set(params.dirtyNuids);
  const report = emptyReport(hubNuid);
  report.routesChecked = origins.length;

  for (const originNuid of origins) {
    const routeKey = `${originNuid}=>${hubNuid}`;
    const cached = params.cache?.sessions.get(routeKey);
    const relevantChangedIds: string[] = [];
    for (const eid of changedLinkSet) {
      if (subEdgeById.has(eid) || cached?.edgeIds.has(eid)) {
        relevantChangedIds.push(eid);
      }
    }

    const canReuseCached =
      cached !== undefined &&
      relevantChangedIds.every((eid) => !subEdgeById.has(eid) || cached.edgeIds.has(eid));

    if (canReuseCached && cached) {
      const updates: Array<{ eid: string; blocked: boolean; weight: number }> = [];
      for (const eid of relevantChangedIds) {
        const edge = subEdgeById.get(eid);
        if (edge) {
          updates.push({ eid, blocked: edge.isBlocked, weight: edge.baseWeight });
        } else if (cached.edgeIds.has(eid)) {
          updates.push({ eid, blocked: true, weight: Infinity });
        }
      }
      if (updates.length === 0) {
        for (const edge of subEdges) {
          if (!cached.edgeIds.has(edge.id)) continue;
          if (dirtySet.has(edge.source) || dirtySet.has(edge.target)) {
            updates.push({ eid: edge.id, blocked: edge.isBlocked, weight: edge.baseWeight });
          }
        }
      }

      let nodesExpanded = 0;
      let latest = cached.planner.getCurrentPath(0);
      for (const u of updates) {
        latest = cached.planner.updateEdgeCost(u.eid, u.blocked, u.weight);
        nodesExpanded += latest.nodesExpandedThisRepair;
      }

      const rerouted = pathsDiffer(cached.lastPath, latest.pathNuids);
      const broken = !latest.found;
      cached.lastPath = [...latest.pathNuids];
      cached.lastCost = latest.totalCost;

      report.repairedRoutes += 1;
      report.usedCachedSessions += 1;
      report.nodesExpandedTotal += nodesExpanded;
      if (rerouted) report.reroutedCount += 1;
      if (broken) report.brokenCount += 1;
      report.repairedPaths.push({
        originNuid,
        targetNuid: hubNuid,
        pathNuids: [...latest.pathNuids],
        totalCost: latest.totalCost,
        rerouted,
        broken,
        usedCachedSession: true,
        nodesExpanded,
      });
      continue;
    }

    const planner = huginnNavigator.createDStarLiteSession(originNuid, hubNuid, subNodes, subEdges);
    const current = planner.getCurrentPath();
    const rerouted = cached !== undefined && pathsDiffer(cached.lastPath, current.pathNuids);
    const broken = !current.found;
    const nodesExpanded = current.nodesExpandedInitial;

    if (params.cache) {
      if (!params.cache.sessions.has(routeKey) && params.cache.sessions.size >= maxCachedSessions) {
        const oldestKey = params.cache.sessions.keys().next().value;
        if (oldestKey !== undefined) params.cache.sessions.delete(oldestKey);
      }
      params.cache.sessions.set(routeKey, {
        routeKey,
        originNuid,
        targetNuid: hubNuid,
        planner,
        edgeIds: new Set(subEdgeIdSet),
        lastPath: [...current.pathNuids],
        lastCost: current.totalCost,
      });
    }

    report.repairedRoutes += 1;
    report.nodesExpandedTotal += nodesExpanded;
    if (rerouted) report.reroutedCount += 1;
    if (broken) report.brokenCount += 1;
    report.repairedPaths.push({
      originNuid,
      targetNuid: hubNuid,
      pathNuids: [...current.pathNuids],
      totalCost: current.totalCost,
      rerouted,
      broken,
      usedCachedSession: false,
      nodesExpanded,
    });
  }

  if (params.cache) {
    params.cache.totalRepairs += report.repairedRoutes;
    params.cache.totalNodesExpanded += report.nodesExpandedTotal;
  }

  return report;
}

export const FORSETI_MAX_RERANK_CANDIDATES = 64;

export interface ForsetiRerankOptions {
  readonly observerRole?: string;
  readonly parentLidText?: string;
  readonly maxCandidates?: number;
  readonly enabled?: boolean;
}

export interface ForsetiRerankResult<T extends RelevanceCandidate> {
  readonly ranked: T[];
  readonly usedForseti: boolean;
  readonly sealedSkippedCount: number;
  readonly scoredCount: number;
  readonly scoresById: Record<string, number>;
}

/**
 * Pure bounded Forseti hybrid relevance reranker (cap <= 64 candidates).
 * Enforces Heimdall sealed-card exclusion before IDF/BM25 and deterministic code-unit tie-breaks.
 */
export function rerankCandidatesWithForseti<T extends RelevanceCandidate>(
  candidates: readonly T[],
  queryText: string,
  options: ForsetiRerankOptions = {},
): ForsetiRerankResult<T> {
  const scoresById: Record<string, number> = Object.create(null);
  const cleanQuery = String(queryText ?? '').trim();
  if (options.enabled === false || !cleanQuery || candidates.length === 0) {
    return {
      ranked: candidates.slice(),
      usedForseti: false,
      sealedSkippedCount: 0,
      scoredCount: 0,
      scoresById,
    };
  }
  const cap = Math.max(1, Math.min(FORSETI_MAX_RERANK_CANDIDATES, Math.trunc(options.maxCandidates ?? FORSETI_MAX_RERANK_CANDIDATES)));
  const head = candidates.slice(0, cap);
  const tail = candidates.length > cap ? candidates.slice(cap) : [];
  const res = rankByHybridRelevance(head, {
    queryText: cleanQuery,
    observerRole: options.observerRole,
    parentLidText: options.parentLidText,
  });
  const ordered: T[] = [];
  for (let i = 0; i < res.ranked.length; i += 1) {
    const entry = res.ranked[i];
    scoresById[entry.candidate.id] = entry.scoreMilli;
    ordered.push(entry.candidate);
  }
  // Keep any overflow tail strictly after scored head, filtering sealed cards for non-creators
  const isCreator = options.observerRole === 'creator';
  let tailSealed = 0;
  for (let i = 0; i < tail.length; i += 1) {
    const c = tail[i];
    if (!isCreator && c.boundary?.state === 'sealed') {
      tailSealed += 1;
      continue;
    }
    ordered.push(c);
  }
  // Deterministic verification: rankByHybridRelevance already sorts score desc, id asc via compareCodeUnit
  void compareCodeUnit;
  return {
    ranked: ordered,
    usedForseti: true,
    sealedSkippedCount: res.sealedSkippedCount + tailSealed,
    scoredCount: head.length,
    scoresById,
  };
}
