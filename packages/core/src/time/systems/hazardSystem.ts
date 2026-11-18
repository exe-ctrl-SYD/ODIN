// @target: /packages/core/src/time/systems/hazardSystem.ts [new file] | @lang: typescript | @theory: Computational Geometry
// @intent: Evaluate spatial overlap with environmental hazard obstacles and publish deterministic vital modification requests.

import type { WorldSystem } from '../worldRuntime';
import type { WorldRegistry } from '../worldRegistry';
import type { EventBus } from '../eventBus';
import { extractObstaclesFromRegistry } from '../services/proximitySensor';

export class HazardSystem implements WorldSystem {
  public name = 'environmental_hazards';
  private registry!: WorldRegistry;
  private bus!: EventBus;
  private tickCounter = 0;

  private lastHitTicks = new Map<string, number>();

  public start(registry: WorldRegistry, bus: EventBus): void {
    this.registry = registry;
    this.bus = bus;
  }

  public update(_deltaMs: number): void {
    this.tickCounter++;

    if (this.tickCounter % 10 !== 0) return;

    const obstacles = extractObstaclesFromRegistry(this.registry);
    const hazards = obstacles.filter(o => o.isHazard);
    if (hazards.length === 0) return;

    for (const entityId of this.registry.getAllEntities()) {
      const spatial = this.registry.getComponent(entityId, 'spatial');
      if (!spatial) continue;

      const tagsComp = this.registry.getComponent(entityId, 'tags');
      const tags = tagsComp ? Array.from(tagsComp.tags) : [];
      if (tags.some(t => t.includes('hazard') || t.includes('prop') || t.includes('obstacle') || t.includes('wall'))) {
        continue;
      }

      if (!this.registry.hasComponent(entityId, 'vitals')) continue;

      const entityPos = { x: spatial.posX, y: spatial.posY };
      const entityRadius = 20;

      for (const hazard of hazards) {
        if (!hazard.circle) continue;

        const dx = entityPos.x - hazard.circle.center.x;
        const dy = entityPos.y - hazard.circle.center.y;
        const distSq = dx * dx + dy * dy;
        const radSum = entityRadius + hazard.circle.radius;

        if (distSq < radSum * radSum) {
          const hitKey = `${entityId}-${hazard.id}`;
          const lastHit = this.lastHitTicks.get(hitKey) || -999;

          if (this.tickCounter - lastHit > 20) {
            this.lastHitTicks.set(hitKey, this.tickCounter);

            const dmg = hazard.hazardDamage || 15;
            const hazardTypeTag = hazard.hazardType || 'fire';
            this.bus.publish('core:vital_modification_requested', {
              entityId,
              vitalLabel: 'health',
              delta: -dmg,
              sourceId: `hazard:${hazard.id}`,
              sourceTags: [hazardTypeTag, 'hazard'],
              deliveryTags: [hazardTypeTag],
            });

            this.bus.publish('ai:action_selected', {
              entityId,
              actionId: '@ACT:hazard_damage',
              utilityScore: 100,
            });
          }
        }
      }
    }
  }
}
