// @target: /packages/core/src/time/systems/osmoticBleedSystem.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Compute osmotic PPM gradient diffusion between parent and child container envelopes during simulation ticks.

import type { WorldSystem } from '../worldRuntime';
import type { WorldRegistry } from '../worldRegistry';
import type { EventBus } from '../eventBus';
import type { RSPTrace } from '../../sim/rsp/types';

export class OsmoticBleedSystem implements WorldSystem {
  name = 'osmotic_bleed';
  private registry!: WorldRegistry;
  private bus!: EventBus;
  private tickCounter = 0;

  start(registry: WorldRegistry, bus: EventBus): void {
    this.registry = registry;
    this.bus = bus;
  }

  update(_deltaMs: number): void {
    this.tickCounter++;

    if (this.tickCounter % 5 !== 0) return;

    const envelopes = this.registry.getAllEntities();

    for (const entityId of envelopes) {
      const envelope = this.registry.getComponent(entityId, 'envelope');
      const contents = this.registry.getComponent(entityId, 'contents');
      const spatial = this.registry.getComponent(entityId, 'spatial');
      if (!envelope || !contents || !spatial) continue;

      const selfState = String(envelope.containmentState ?? 'open').trim().toLowerCase();
      if (selfState === 'sealed' || selfState === 'isolated') continue;

      const parentId = spatial.parentContainerId;
      if (!parentId) continue;

      // Enforce structural Envelope isolation across the parentContainerId chain.
      let blockedByAncestorEnvelope = false;
      const visitedAncestors = new Set<string>([entityId]);
      let curAncestorId: string | null | undefined = parentId;
      let depth = 0;
      while (curAncestorId && !visitedAncestors.has(curAncestorId)) {
        visitedAncestors.add(curAncestorId);
        const ancEnv = this.registry.getComponent(curAncestorId, 'envelope');
        if (ancEnv) {
          const ancState = String(ancEnv.containmentState ?? 'open').trim().toLowerCase();
          if (ancState === 'isolated' || (depth === 0 && ancState === 'sealed')) {
            blockedByAncestorEnvelope = true;
            break;
          }
        }
        const ancSpatial = this.registry.getComponent(curAncestorId, 'spatial');
        curAncestorId = ancSpatial?.parentContainerId ?? null;
        depth += 1;
      }
      if (blockedByAncestorEnvelope) continue;

      const parentContents = this.registry.getComponent(parentId, 'contents');
      if (!parentContents) continue;

      const outerTraces = parentContents.ambientTraces || [];
      const innerTraces = contents.ambientTraces || [];

      const rawPerm = Number(envelope.permeabilityRating ?? 1.0);
      const permeability =
        !Number.isFinite(rawPerm) || rawPerm <= 0
          ? 0
          : rawPerm <= 1.0
            ? rawPerm
            : rawPerm <= 100
              ? rawPerm / 100
              : Math.min(1.0, rawPerm / 1000);
      if (permeability <= 0) continue;

      let stateMutated = false;
      const diffusionCoefficient = 0.05;

      const innerMap = new Map<string, RSPTrace>();
      for (const t of innerTraces) innerMap.set(t.tag, { ...t });

      for (const outerTrace of outerTraces) {
        if (outerTrace.ppm < 1000) continue;

        const innerTrace = innerMap.get(outerTrace.tag) || {
          elementId: outerTrace.elementId,
          tag: outerTrace.tag,
          ppm: 0,
          volatility: outerTrace.volatility,
          binding: outerTrace.binding,
          valence: outerTrace.valence,
          polarity: outerTrace.polarity,
          activationEnergy: outerTrace.activationEnergy,
        };

        const gradient = outerTrace.ppm - innerTrace.ppm;
        if (gradient > 0) {
          const bleedAmount = Math.round(gradient * permeability * diffusionCoefficient);
          if (bleedAmount > 0) {
            innerTrace.ppm = Math.min(1000000, innerTrace.ppm + bleedAmount);
            innerMap.set(innerTrace.tag, innerTrace);
            outerTrace.ppm = Math.max(0, outerTrace.ppm - bleedAmount);
            stateMutated = true;
          }
        }
      }

      if (stateMutated) {
        contents.ambientTraces = Array.from(innerMap.values());
        this.bus.publish('core:entity_state_mutated', {
          entityId,
          component: 'contents',
          changes: { ambientTraces: contents.ambientTraces },
        });

        parentContents.ambientTraces = [...outerTraces];
        this.bus.publish('core:entity_state_mutated', {
          entityId: parentId,
          component: 'contents',
          changes: { ambientTraces: parentContents.ambientTraces },
        });

        this.checkAutonomicEmergence(entityId, contents.ambientTraces);
      }
    }
  }

  private checkAutonomicEmergence(entityId: string, traces: RSPTrace[]): void {
    const moisture = traces.find(t => t.tag === 'Moisture' || t.tag === 'Rain' || t.tag === 'Water');
    if (moisture && moisture.ppm > 50000) {
      const tags = this.registry.getComponent(entityId, 'tags');
      if (tags && !tags.tags.has('DampCold')) {
        tags.tags.add('DampCold');
        this.bus.publish('core:entity_state_mutated', {
          entityId,
          component: 'tags',
          changes: { tags: tags.tags },
        });
      }
    }
  }

  stop(): void {}
}
