// @target: /packages/core/src/time/systems/macroTravelSystem.ts [new file] | @lang: typescript | @theory: Graph Theory
// @intent: Fast-forward macro travel along Huginn A* spatial trajectories until destination or threshold interrupt.

import { coreEventBus, type EventBus } from '../eventBus';
import type { WorldRegistry } from '../worldRegistry';
import type { EntityId } from '../types';
import { huginnNavigator } from '../../knowledge/huginn/huginnNavigator';

export class MacroTravelSystem {
  public readonly name = 'macro_travel';
  private unsubscribe?: () => void;

  public constructor(
    private registry: WorldRegistry,
    private bus: EventBus = coreEventBus,
  ) {}

  public start(): void {
    if (this.unsubscribe) return;

    this.unsubscribe = this.bus.subscribe('travel:intent_declared', (payload) => {
      this.executeTravelSimulation(payload.entityId, payload.targetCellId, payload.movementMode);
    });
  }

  public stop(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = undefined;
    }
  }

  private executeTravelSimulation(actorId: EntityId, targetCellId: EntityId, _movementMode: string): void {
    const actorVitals = this.registry.getComponent(actorId, 'vitals') as any;
    const actorEnvelope = this.registry.getComponent(actorId, 'envelope') as any;

    if (!actorVitals) {
      this.bus.publish('travel:interrupt_triggered', {
        entityId: actorId,
        currentCellId: targetCellId,
        reason: 'Missing Vitals',
        summary: 'Entity lacks the vital statistics required to travel.',
      });
      return;
    }

    const path = huginnNavigator.findSpatialPath(actorId, targetCellId, this.registry);

    for (const cellId of path) {
      const cellMorphology = this.registry.getComponent(cellId, 'morphology') as any;
      const cellDemeanor = this.registry.getComponent(cellId, 'demeanor') as any;

      const baseEnergyCost = 10;
      const frictionMultiplier =
        cellMorphology && (cellMorphology as any).frictionMultiplier
          ? (cellMorphology as any).frictionMultiplier
          : 1.0;

      const finalEnergyCost = baseEnergyCost * frictionMultiplier;
      actorVitals.energyCurrent -= finalEnergyCost;

      let hazardSummary = '';
      const aurasApplied: Record<string, number> = {};

      if (cellDemeanor && cellDemeanor.threatRating > 0) {
        const mitigation = actorEnvelope ? actorEnvelope.insulationRating : 0;
        const mitigatedThreat = Math.max(0, cellDemeanor.threatRating - mitigation * 100);

        aurasApplied['ambient_threat'] = mitigatedThreat;

        if (mitigatedThreat > 0) {
          actorVitals.stressCurrent += mitigatedThreat;
          hazardSummary = `Hazard breached envelope (${mitigatedThreat} stress taken). `;
        }
      }

      this.bus.publish('travel:tick_executed', {
        entityId: actorId,
        currentCellId: cellId,
        energyConsumed: finalEnergyCost,
        aurasApplied,
      });

      if (actorVitals.energyCurrent <= 0) {
        actorVitals.energyCurrent = 0;
        this.bus.publish('travel:interrupt_triggered', {
          entityId: actorId,
          currentCellId: cellId,
          reason: 'Energy Exhaustion',
          summary: `Simulation paused: Operational energy depleted. ${hazardSummary}Proceed on foot, rest, or establish a camp?`,
        });
        return;
      }

      if (actorVitals.stressCurrent >= actorVitals.stressCeiling) {
        this.bus.publish('travel:interrupt_triggered', {
          entityId: actorId,
          currentCellId: cellId,
          reason: 'Stress/Hazard Threshold',
          summary: `Simulation paused: Critical hazard exposure reached. ${hazardSummary}Integrity failing. Proceed or seek shelter?`,
        });
        return;
      }

      this.bus.publish('core:entity_state_mutated', {
        entityId: actorId,
        component: 'vitals',
        changes: {
          energyCurrent: actorVitals.energyCurrent,
          stressCurrent: actorVitals.stressCurrent,
        },
      });
    }

    this.bus.publish('travel:interrupt_triggered', {
      entityId: actorId,
      currentCellId: targetCellId,
      reason: 'Destination Reached',
      summary: 'Arrived safely. No critical thresholds breached.',
    });
  }
}
