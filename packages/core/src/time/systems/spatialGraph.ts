// @target: /packages/core/src/time/systems/spatialGraph.ts [new file] | @lang: typescript | @theory: Graph Theory
// @intent: Compute spatial containment hierarchies, adjacency graphs, and macro vectors from relationship triples and ECS components.

import type { EventBus } from '../eventBus';
import type { WorldRegistry } from '../worldRegistry';

export interface SpatialNode {
  id: string;
  containerId: string | null;
  contents: Set<string>;
  adjacencies: Set<string>;
  localVector?: { x: number; y: number; z?: number };
  macroVector?: { x: number; y: number; z?: number };
}

export interface SpatialRelationshipTriple {
  source: string;
  relType: string;
  target: string;
  vector?: { x: number; y: number; z?: number };
  axis?: 'spatial' | 'taxonomic' | 'compositional' | 'scope' | 'causal' | 'temporal' | 'epistemic' | 'semantic' | 'associative';
  direction?: 'forward' | 'reverse' | 'bidirectional';
}

export type SpatialDiagnosticCode =
  | 'invalid-triple'
  | 'unknown-relationship'
  | 'self-containment'
  | 'containment-cycle'
  | 'multiple-parents'
  | 'duplicate-edge';

export interface SpatialDiagnostic {
  code: SpatialDiagnosticCode;
  tripleIndex: number;
  source?: string;
  relType?: string;
  target?: string;
  message: string;
}

export class SpatialSystem {
  private nodes = new Map<string, SpatialNode>();
  private diagnostics: SpatialDiagnostic[] = [];

  private normalizeId(id: unknown): string | null {
    if (typeof id !== 'string') return null;
    const cleanId = id.toLowerCase().trim();
    return cleanId.length > 0 ? cleanId : null;
  }

  private getOrCreateNode(cleanId: string): SpatialNode {
    if (!this.nodes.has(cleanId)) {
      this.nodes.set(cleanId, {
        id: cleanId,
        containerId: null,
        contents: new Set(),
        adjacencies: new Set(),
      });
    }
    return this.nodes.get(cleanId)!;
  }

  private addDiagnostic(
    code: SpatialDiagnosticCode,
    tripleIndex: number,
    message: string,
    source?: string,
    relType?: string,
    target?: string,
  ): void {
    this.diagnostics.push({ code, tripleIndex, message, source, relType, target });
  }

  private createsContainmentCycle(sourceId: string, targetId: string): boolean {
    const seen = new Set<string>();
    let currentId: string | null = targetId;

    while (currentId !== null && !seen.has(currentId)) {
      if (currentId === sourceId) return true;
      seen.add(currentId);
      currentId = this.nodes.get(currentId)?.containerId ?? null;
    }

    return false;
  }

  public rebuildGraph(triples: readonly SpatialRelationshipTriple[]): void {
    this.nodes.clear();
    this.diagnostics = [];

    for (let tripleIndex = 0; tripleIndex < triples.length; tripleIndex++) {
      const triple = triples[tripleIndex] as unknown;
      if (typeof triple !== 'object' || triple === null) {
        this.addDiagnostic('invalid-triple', tripleIndex, 'Relationship must be an object.');
        continue;
      }

      const { source, relType, target, vector } = triple as Partial<SpatialRelationshipTriple>;
      const sourceId = this.normalizeId(source);
      const targetId = this.normalizeId(target);
      const rel = typeof relType === 'string' ? relType.toLowerCase().trim() : null;

      if (!sourceId || !targetId || !rel) {
        this.addDiagnostic(
          'invalid-triple',
          tripleIndex,
          'Relationship source, relType, and target must be non-empty strings.',
          sourceId ?? undefined,
          rel ?? undefined,
          targetId ?? undefined,
        );
        continue;
      }

      if (rel === 'inside' || rel === 'contains' || rel === 'within') {
        if (sourceId === targetId) {
          this.addDiagnostic(
            'self-containment',
            tripleIndex,
            'An entity cannot contain itself.',
            sourceId,
            rel,
            targetId,
          );
          continue;
        }

        const src = this.getOrCreateNode(sourceId);
        const tgt = this.getOrCreateNode(targetId);

        if (src.containerId === tgt.id) {
          this.addDiagnostic(
            'duplicate-edge',
            tripleIndex,
            'Duplicate containment relationship ignored.',
            sourceId,
            rel,
            targetId,
          );
          continue;
        }

        if (src.containerId !== null) {
          this.addDiagnostic(
            'multiple-parents',
            tripleIndex,
            `Entity already has accepted parent "${src.containerId}"; keeping the first parent.`,
            sourceId,
            rel,
            targetId,
          );
          continue;
        }

        if (this.createsContainmentCycle(src.id, tgt.id)) {
          this.addDiagnostic(
            'containment-cycle',
            tripleIndex,
            'Containment relationship would create a cycle and was ignored.',
            sourceId,
            rel,
            targetId,
          );
          continue;
        }

        src.containerId = tgt.id;
        tgt.contents.add(src.id);

        if (vector) {
          src.localVector = { ...vector };
        }
      } else if (rel === 'adjacent' || rel === 'connected' || rel === 'borders') {
        const src = this.getOrCreateNode(sourceId);
        const tgt = this.getOrCreateNode(targetId);
        if (src.adjacencies.has(tgt.id)) {
          this.addDiagnostic(
            'duplicate-edge',
            tripleIndex,
            'Duplicate adjacency relationship ignored.',
            sourceId,
            rel,
            targetId,
          );
          continue;
        }
        src.adjacencies.add(tgt.id);
        tgt.adjacencies.add(src.id);
      } else {
        this.addDiagnostic(
          'unknown-relationship',
          tripleIndex,
          `Unsupported spatial relationship "${rel}".`,
          sourceId,
          rel,
          targetId,
        );
      }
    }
  }

  public getDiagnostics(): readonly SpatialDiagnostic[] {
    return [...this.diagnostics];
  }

  public getContentsRecursive(targetId: string, maxDepth = 10): string[] {
    const results = new Set<string>();
    const rootId = this.normalizeId(targetId);
    if (!rootId) return [];

    const depthLimit = Number.isFinite(maxDepth)
      ? Math.max(0, Math.floor(maxDepth))
      : 0;
    const visited = new Set<string>([rootId]);
    const pending: Array<{ id: string; depth: number }> = [{ id: rootId, depth: 0 }];

    while (pending.length > 0) {
      const current = pending.pop()!;
      if (current.depth >= depthLimit) continue;

      const node = this.nodes.get(current.id);
      if (!node) continue;
      const children = Array.from(node.contents);
      for (let index = children.length - 1; index >= 0; index--) {
        const childId = children[index];
        if (visited.has(childId)) continue;
        visited.add(childId);
        results.add(childId);
        pending.push({ id: childId, depth: current.depth + 1 });
      }
    }

    return Array.from(results);
  }

  public isAdjacent(idA: string, idB: string): boolean {
    const sourceId = this.normalizeId(idA);
    const targetId = this.normalizeId(idB);
    if (!sourceId || !targetId) return false;
    const node = this.nodes.get(sourceId);
    if (!node) return false;
    return node.adjacencies.has(targetId);
  }

  public getContents(id: string): string[] {
    const cleanId = this.normalizeId(id);
    if (!cleanId) return [];
    const node = this.nodes.get(cleanId);
    return node ? Array.from(node.contents) : [];
  }

  public getAdjacencies(id: string): string[] {
    const cleanId = this.normalizeId(id);
    if (!cleanId) return [];
    const node = this.nodes.get(cleanId);
    return node ? Array.from(node.adjacencies) : [];
  }

  public getContainer(id: string): string | null {
    const cleanId = this.normalizeId(id);
    if (!cleanId) return null;
    const node = this.nodes.get(cleanId);
    return node ? node.containerId : null;
  }

  public resolveMacroVector(id: string): { x: number; y: number; z: number } | null {
    const cleanId = this.normalizeId(id);
    if (!cleanId) return null;
    const node = this.nodes.get(cleanId);
    if (!node) return null;

    if (node.macroVector) {
      return { x: node.macroVector.x, y: node.macroVector.y, z: node.macroVector.z ?? 0 };
    }

    let currentX = node.localVector?.x ?? 0;
    let currentY = node.localVector?.y ?? 0;
    let currentZ = node.localVector?.z ?? 0;

    let parentId = node.containerId;
    const visited = new Set<string>([cleanId]);

    while (parentId) {
      const parentNode = this.nodes.get(parentId);
      if (!parentNode) break;

      if (visited.has(parentId)) break;
      visited.add(parentId);

      currentX += parentNode.localVector?.x ?? 0;
      currentY += parentNode.localVector?.y ?? 0;
      currentZ += parentNode.localVector?.z ?? 0;

      parentId = parentNode.containerId;
    }

    const computed = { x: currentX, y: currentY, z: currentZ };
    node.macroVector = computed;
    return computed;
  }
}

export class SpatialGraphSystem {
  public readonly name = 'spatial';
  public readonly graph: SpatialSystem;
  private unsubscribe?: () => void;
  private registry?: WorldRegistry;

  public constructor(graph = new SpatialSystem()) {
    this.graph = graph;
  }

  public start(registry: WorldRegistry, bus: EventBus): void {
    this.registry = registry;
    if (this.unsubscribe) return;
    this.unsubscribe = bus.subscribe('spatial:topology_updated', ({ relationships }) => {
      this.graph.rebuildGraph(relationships);
    });
  }

  public update(_deltaMs: number): void {
    if (!this.registry) return;

    const entities = this.registry.getAllEntities();
    const relationships: SpatialRelationshipTriple[] = [];

    for (const id of entities) {
      const spatial = this.registry.getComponent(id, 'spatial');
      if (spatial) {
        if (spatial.parentContainerId) {
          relationships.push({
            source: id,
            relType: 'inside',
            target: spatial.parentContainerId,
            vector: { x: spatial.localX, y: spatial.localY, z: spatial.localZ },
          });
        }
        for (const adj of spatial.adjacentEntityIds) {
          relationships.push({
            source: id,
            relType: 'adjacent',
            target: adj,
          });
        }
      }
    }

    if (relationships.length > 0) {
      this.graph.rebuildGraph(relationships);
    }

    for (const id of entities) {
      const spatial = this.registry.getComponent(id, 'spatial');
      if (spatial) {
        const macro = this.graph.resolveMacroVector(id);
        if (macro) {
          spatial.posX = macro.x;
          spatial.posY = macro.y;
          spatial.posZ = macro.z;
        } else {
          spatial.posX = spatial.localX;
          spatial.posY = spatial.localY;
          spatial.posZ = spatial.localZ;
        }
      }
    }
  }

  public stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.registry = undefined;
  }
}

export const spatialGraph = new SpatialSystem();
