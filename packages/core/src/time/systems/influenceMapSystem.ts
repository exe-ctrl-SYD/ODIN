// @target: /packages/core/src/time/systems/influenceMapSystem.ts [new file] | @lang: typescript | @theory: Computational Geometry
// @intent: Build a tactical spatial heatmap (Influence Map) from entity spatial coordinates, threat levels, and vitals for utility decision making.

import type { WorldSystem } from '../worldRuntime';
import type { WorldRegistry } from '../worldRegistry';
import type { EventBus } from '../eventBus';
import type { EntityId } from '../types';
import { GRID_CELL_SIZE } from '../types';

export interface TacticalHeatmap {
  width: number;
  height: number;
  cellSize: number;
  originX: number;
  originY: number;
  grid: number[][];
}

export class InfluenceMapSystem implements WorldSystem {
  public name = 'influence_map';
  private registry!: WorldRegistry;
  private bus!: EventBus;
  private tickCounter = 0;

  private activeHeatmap: TacticalHeatmap | null = null;
  private readonly CELL_SIZE = GRID_CELL_SIZE;

  public start(registry: WorldRegistry, bus: EventBus): void {
    this.registry = registry;
    this.bus = bus;

    this.bus.subscribe('ai:request_influence_map', (payload: { callback: (map: TacticalHeatmap | null) => void }) => {
      payload.callback(this.activeHeatmap);
    });
  }

  public update(_deltaMs: number): void {
    this.tickCounter++;

    if (this.tickCounter % 30 === 0) {
      this.rebuildInfluenceMap();
    }
  }

  private rebuildInfluenceMap(): void {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let spatialEntitiesCount = 0;

    const spatialEntities: Array<{
      id: EntityId;
      x: number;
      y: number;
      isHostile: boolean;
      threatLevel: number;
      healthFactor: number;
    }> = [];

    for (const entityId of this.registry.getAllEntities()) {
      const spatial = this.registry.getComponent(entityId, 'spatial');
      if (!spatial) continue;

      spatialEntitiesCount++;
      const x = spatial.posX;
      const y = spatial.posY;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const demeanor = this.registry.getComponent(entityId, 'demeanor');
      const tagsComp = this.registry.getComponent(entityId, 'tags');
      const vitals = this.registry.getComponent(entityId, 'vitals');

      const isHostile = tagsComp
        ? tagsComp.tags.has('monster') ||
          tagsComp.tags.has('hostile') ||
          tagsComp.tags.has('aggressive') ||
          tagsComp.tags.has('hazard')
        : false;
      const threatLevel = demeanor ? demeanor.threatRating : isHostile ? 5 : 0;
      const healthFactor = vitals ? vitals.healthCurrent / Math.max(1, vitals.healthCeiling) : 1.0;

      spatialEntities.push({
        id: entityId,
        x,
        y,
        isHostile,
        threatLevel,
        healthFactor,
      });
    }

    if (spatialEntitiesCount === 0) {
      this.activeHeatmap = null;
      return;
    }

    const PADDING = 200;
    minX -= PADDING;
    maxX += PADDING;
    minY -= PADDING;
    maxY += PADDING;

    const width = Math.ceil((maxX - minX) / this.CELL_SIZE);
    const height = Math.ceil((maxY - minY) / this.CELL_SIZE);

    const grid: number[][] = Array(width).fill(0).map(() => Array(height).fill(0));

    for (const ent of spatialEntities) {
      if (ent.threatLevel <= 0 && !ent.isHostile) continue;

      const intensity = ent.threatLevel * 10 * ent.healthFactor;
      const maxRadius = Math.max(3, ent.threatLevel) * this.CELL_SIZE;

      const startGridX = Math.max(0, Math.floor((ent.x - maxRadius - minX) / this.CELL_SIZE));
      const endGridX = Math.min(width - 1, Math.ceil((ent.x + maxRadius - minX) / this.CELL_SIZE));
      const startGridY = Math.max(0, Math.floor((ent.y - maxRadius - minY) / this.CELL_SIZE));
      const endGridY = Math.min(height - 1, Math.ceil((ent.y + maxRadius - minY) / this.CELL_SIZE));

      for (let gx = startGridX; gx <= endGridX; gx++) {
        for (let gy = startGridY; gy <= endGridY; gy++) {
          const worldX = minX + gx * this.CELL_SIZE + this.CELL_SIZE / 2;
          const worldY = minY + gy * this.CELL_SIZE + this.CELL_SIZE / 2;

          const dx = worldX - ent.x;
          const dy = worldY - ent.y;
          const distSq = dx * dx + dy * dy;
          const maxRadiusSq = maxRadius * maxRadius;

          if (distSq < maxRadiusSq) {
            const normalizedDist = Math.sqrt(distSq) / maxRadius;
            const dropoff = Math.max(0, 1 - normalizedDist);
            const influence = intensity * dropoff;

            if (ent.isHostile) {
              grid[gx][gy] -= influence;
            } else {
              grid[gx][gy] += influence * 0.5;
            }
          }
        }
      }
    }

    this.activeHeatmap = {
      width,
      height,
      cellSize: this.CELL_SIZE,
      originX: minX,
      originY: minY,
      grid,
    };
  }

  public stop(): void {
    this.activeHeatmap = null;
  }
}
