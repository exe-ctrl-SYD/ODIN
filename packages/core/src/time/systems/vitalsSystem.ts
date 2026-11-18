// @target: /packages/core/src/time/systems/vitalsSystem.ts [new file] | @lang: typescript | @theory: Data-Oriented Design (DOD) & ECS
// @intent: Intercept vital modification requests through the tag collision pipeline for polarity inversion, material mitigations, and condition immunities.

import {
  coreEventBus,
  type EventBus,
  type VitalModificationResult,
  type VitalName,
  type VitalState,
} from '../eventBus';
import type { WorldRegistry } from '../worldRegistry';
import type { VitalsComponent } from '../types';
import { resolveVitalCollision, type TagCollisionRule } from '../../tags/tagCollision';

export class VitalsSystem {
  public readonly name = 'vitals';
  private unsubscribe?: () => void;
  private registry?: WorldRegistry;
  private bus?: EventBus;

  public constructor(registry?: WorldRegistry, bus?: EventBus) {
    this.registry = registry;
    this.bus = bus;
  }

  /** Runtime lifecycle entrypoint. Calling it again never duplicates a listener. */
  public start(registry = this.registry, bus = this.bus): void {
    if (!registry || !bus) {
      throw new Error('VitalsSystem requires a WorldRegistry and EventBus');
    }
    if (this.unsubscribe) return;
    this.registry = registry;
    this.bus = bus;
    this.unsubscribe = bus.subscribe('core:vital_modification_requested', this.handleVitalModification);
  }

  /** Legacy compatibility for callers which used the global event bus. */
  public initialize(): void {
    if (!this.registry) return;
    this.start(this.registry, this.bus ?? coreEventBus);
  }

  public stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private handleVitalModification = (payload: {
    entityId: string;
    vitalLabel: string;
    delta: number;
    sourceId?: string;
    sourceTags?: string[];
    deliveryTags?: string[];
    customRules?: TagCollisionRule[];
  }): void => {
    const bus = this.bus!;
    const vital = normalizeVital(payload.vitalLabel);
    const result: VitalModificationResult = {
      entityId: payload.entityId,
      requestedLabel: payload.vitalLabel,
      delta: payload.delta,
      sourceId: payload.sourceId,
      accepted: false,
    };

    if (!Number.isFinite(payload.delta)) {
      result.reason = 'invalid_delta';
    } else if (!vital) {
      result.reason = 'unsupported_vital';
    } else {
      const existing = this.registry!.getComponent(payload.entityId, 'vitals');
      if (!existing) {
        result.reason = 'missing_vitals';
      } else {
        const targetTagsComp = this.registry!.getComponent(payload.entityId, 'tags');
        const targetTags = targetTagsComp ? Array.from(targetTagsComp.tags) : [];
        const sourceTags = [
          ...(payload.sourceTags || []),
          ...(payload.deliveryTags || []),
        ];

        let effectiveDelta = payload.delta;

        if (sourceTags.length > 0 && targetTags.length > 0) {
          const collision = resolveVitalCollision(sourceTags, targetTags, payload.delta, {
            vitalLabel: payload.vitalLabel,
            customRules: payload.customRules,
          });

          if (collision.isCancelled) {
            result.reason = 'cancelled_by_tag';
            result.accepted = false;
            result.effectiveDelta = 0;
            bus.publish('core:vital_modification_resolved', result);
            return;
          }

          effectiveDelta = collision.effectiveDelta;
          result.effectiveDelta = effectiveDelta;

          if (collision.matchedRules.length > 0) {
            result.mitigationApplied = collision.matchedRules.map((r) => r.description).join('; ');
          }

          if (collision.conditionsToApply.length > 0) {
            result.conditionsApplied = collision.conditionsToApply;
            for (const cond of collision.conditionsToApply) {
              this.registry!.addTag(payload.entityId, cond);
            }
          }
        }

        const { currentKey, ceilingKey } = vitalKeys(vital);
        const ceilingValue = existing[ceilingKey];
        const currentValue = existing[currentKey];
        const ceiling = Math.max(0, Number.isFinite(ceilingValue) ? ceilingValue : 0);
        const before = toVitalState(existing, vital, ceiling);
        const nextCurrent = clamp((Number.isFinite(currentValue) ? currentValue : 0) + effectiveDelta, 0, ceiling);
        const next = { ...existing, [currentKey]: nextCurrent };
        next.isDepleted = next.energyCurrent <= 0 || next.stressCurrent >= Math.max(0, next.stressCeiling);
        next.isIncapacitated = next.healthCurrent <= 0;
        this.registry!.setComponent(payload.entityId, 'vitals', next);

        result.vital = vital;
        result.accepted = true;
        result.effectiveDelta = effectiveDelta;
        result.before = before;
        result.after = toVitalState(next, vital, ceiling);
        bus.publish('core:entity_state_mutated', {
          entityId: payload.entityId,
          component: 'vitals',
          changes: { [currentKey]: nextCurrent, isDepleted: next.isDepleted, isIncapacitated: next.isIncapacitated },
        });

        if (vital === 'health') {
          if (effectiveDelta < 0) {
            bus.publish('combat:entity_damaged', {
              entityId: payload.entityId,
              sourceId: payload.sourceId,
              vital: 'health',
              amount: Math.abs(effectiveDelta),
              current: next.healthCurrent,
              ceiling,
              sourceTags: payload.sourceTags,
            });
          } else if (effectiveDelta > 0) {
            bus.publish('combat:entity_healed', {
              entityId: payload.entityId,
              sourceId: payload.sourceId,
              vital: 'health',
              amount: effectiveDelta,
              current: next.healthCurrent,
              ceiling,
            });
          }

          if (!before.isIncapacitated && next.isIncapacitated) {
            const targetTagsCompAfter = this.registry!.getComponent(payload.entityId, 'tags');
            const targetTagsAfter = targetTagsCompAfter ? Array.from(targetTagsCompAfter.tags) : [];
            bus.publish('combat:entity_slain', {
              entityId: payload.entityId,
              killerId: payload.sourceId,
              killerTags: payload.sourceTags,
              remnantTags: targetTagsAfter,
            });
          }
        }
      }
    }
    bus.publish('core:vital_modification_resolved', result);
  };
}

function normalizeVital(label: string): VitalName | undefined {
  switch (label.trim().toLowerCase()) {
    case 'health':
    case 'hp':
      return 'health';
    case 'stress':
      return 'stress';
    case 'energy':
    case 'mana':
      return 'energy';
    default:
      return undefined;
  }
}

function toVitalState(vitals: VitalsComponent, vital: VitalName, ceiling: number): VitalState {
  const { currentKey } = vitalKeys(vital);
  return {
    current: vitals[currentKey],
    ceiling,
    isDepleted: vitals.isDepleted,
    isIncapacitated: vitals.isIncapacitated,
  };
}

function vitalKeys(vital: VitalName): {
  currentKey: 'healthCurrent' | 'stressCurrent' | 'energyCurrent';
  ceilingKey: 'healthCeiling' | 'stressCeiling' | 'energyCeiling';
} {
  switch (vital) {
    case 'health':
      return { currentKey: 'healthCurrent', ceilingKey: 'healthCeiling' };
    case 'stress':
      return { currentKey: 'stressCurrent', ceilingKey: 'stressCeiling' };
    case 'energy':
      return { currentKey: 'energyCurrent', ceilingKey: 'energyCeiling' };
  }
}

const clamp = (value: number, minimum: number, maximum: number): number => Math.min(maximum, Math.max(minimum, value));

export const vitalsSystem = new VitalsSystem();
