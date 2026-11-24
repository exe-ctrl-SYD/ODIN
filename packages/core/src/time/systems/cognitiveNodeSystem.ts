// @target: /packages/core/src/time/systems/cognitiveNodeSystem.ts [new file] | @lang: typescript | @theory: Data-Oriented Design & Cognitive Architecture
// @intent: Domain-general WorldSystem syncing 5-pillar CognitiveNodeView lids, boundary seals, and tick telemetry inside WorldRuntime.

import type { WorldSystem } from '../worldRuntime';
import type { WorldRegistry } from '../worldRegistry';
import type { EventBus } from '../eventBus';
import type { EntityId } from '../types';
import type { CognitiveNodeView } from '../../ucs/cognitiveNodeSchema';

export class CognitiveNodeSystem implements WorldSystem {
  public readonly name = 'cognitive_node';
  private registry?: WorldRegistry;
  private bus?: EventBus;
  private nodes: Map<EntityId, CognitiveNodeView> = new Map();
  private tickCount = 0;

  public start(registry: WorldRegistry, bus: EventBus): void {
    this.registry = registry;
    this.bus = bus;
  }

  public stop(): void {
    // Stateless teardown; registered nodes remain inspectable.
  }

  /** Registers or updates a CognitiveNodeView lid for an entity and mirrors its identity/tags into WorldRegistry. */
  public upsertNode(node: CognitiveNodeView): void {
    const id: EntityId = String(node.identity.id);
    this.nodes.set(id, node);
    if (this.registry) {
      this.registry.ingestCognitiveNode(node);
    }
    this.bus?.publish('core:entity_state_mutated', {
      entityId: id,
      component: 'cognitive_node',
      changes: {
        sig: node.identity.sig,
        boundaryState: node.boundary.state,
        tbdCount: node.state.unresolvedTbd.length,
        openTaskCount: node.state.openTasks.length,
      },
    });
  }

  public getNode(entityId: EntityId): CognitiveNodeView | undefined {
    return this.nodes.get(entityId);
  }

  public listNodes(): CognitiveNodeView[] {
    return Array.from(this.nodes.values());
  }

  public getTickCount(): number {
    return this.tickCount;
  }

  public update(_deltaMs: number): void {
    this.stepNodes();
  }

  public turnStep(_deltaMs: number): void {
    this.stepNodes();
  }

  private stepNodes(): void {
    this.tickCount += 1;
    if (!this.registry) return;

    // Synchronize tag mutations from WorldRegistry back onto each tracked CognitiveNodeView lid.
    for (const [entityId, node] of this.nodes.entries()) {
      const tagComp = this.registry.getComponent(entityId, 'tags');
      if (tagComp) {
        const nextTags = Array.from(tagComp.tags);
        if (nextTags.length !== node.identity.tags.length) {
          node.identity.tags = nextTags;
        }
      }
      const envComp = this.registry.getComponent(entityId, 'envelope');
      if (envComp && Number.isFinite(envComp.permeabilityRating)) {
        const clamped = Math.max(0, Math.min(1000, Math.round(envComp.permeabilityRating * 1000)));
        if (clamped !== node.boundary.epistemicPermMilli) {
          node.boundary.epistemicPermMilli = clamped;
        }
      }
    }
  }
}
