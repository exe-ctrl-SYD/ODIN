// @target: /packages/core/src/time/systems/emergentBehaviorSystem.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Evaluate autonomous entity actions each simulation tick via epistemic sensory filtering, GOAP planning, and Utility AI fallback.

import type { WorldSystem } from '../worldRuntime';
import type { WorldRegistry } from '../worldRegistry';
import type { EventBus } from '../eventBus';
import { STANDARD_ACTION_CARDS, evaluateUtility } from './utilityAI';
import type { ActionCard } from '../types';
import { GRID_CELL_SIZE } from '../types';
import { extractObstaclesFromRegistry, synthesizeBrainSensoryContext } from '../services/proximitySensor';
import { deriveEntityLens, evaluatePerception } from './epistemology';
import type { TacticalHeatmap } from './influenceMapSystem';
import type { CommandBus } from '../commandBus';
import { planGoal } from '../../sim/decisionPipeline';
import type {
  ActionDefinition,
  GoalDefinition,
  SimulationCycle,
  FactState,
  FactPredicate,
  FactEffect,
} from '../../sim/contracts';

export class EmergentBehaviorSystem implements WorldSystem {
  public name = 'emergent_behavior';
  private registry!: WorldRegistry;
  private bus!: EventBus;
  private commands!: CommandBus;
  private tickCounter = 0;

  public start(registry: WorldRegistry, bus: EventBus, commands: CommandBus): void {
    this.registry = registry;
    this.bus = bus;
    this.commands = commands;
  }

  public update(_deltaMs: number): void {
    this.tickCounter++;
    if (this.tickCounter % 20 !== 0) return;
    this.evaluateActions();
  }

  public turnStep(): void {
    this.evaluateActions();
  }

  private evaluateActions(): void {
    const obstacles = extractObstaclesFromRegistry(this.registry);

    let influenceMap: TacticalHeatmap | null = null;
    this.bus.publish('ai:request_influence_map', { callback: (map: TacticalHeatmap | null) => (influenceMap = map) });

    for (const entityId of this.registry.getAllEntities()) {
      if (!this.registry.hasComponent(entityId, 'psychology')) continue;

      const worldCore = this.registry.getWorldCore();
      const spatial = this.registry.getComponent(entityId, 'spatial');
      const vitals = this.registry.getComponent(entityId, 'vitals');

      const entityPos = spatial ? { x: spatial.posX, y: spatial.posY } : { x: 0, y: 0 };

      const myTags = this.registry.getComponent(entityId, 'tags');
      const isHostile = myTags?.tags.has('monster') || myTags?.tags.has('hostile') || myTags?.tags.has('aggressive');
      const social = this.registry.getComponent(entityId, 'socialMatrix');
      const psych = this.registry.getComponent(entityId, 'psychology');

      const myTagsArr = myTags ? Array.from(myTags.tags) : [];
      const observerLens = deriveEntityLens(myTagsArr, `Entity_${entityId}`);

      let targetPos = null;
      let minTargetDist = 999999;
      let targetId: string | null = null;

      for (const otherId of this.registry.getAllEntities()) {
        if (otherId === entityId) continue;

        let targetScore = 0;
        const otherTags = this.registry.getComponent(otherId, 'tags');
        const otherTagsArr = otherTags ? Array.from(otherTags.tags) : [];

        const perception = evaluatePerception(otherTagsArr, observerLens);
        if (!perception.isVisible) {
          continue;
        }

        const otherHostile =
          otherTags?.tags.has('monster') || otherTags?.tags.has('hostile') || otherTags?.tags.has('aggressive');

        if (isHostile !== otherHostile) {
          targetScore += 50;
        }

        if (social) {
          if (social.rivals?.includes(otherId.toString())) targetScore += 100;
          if (social.alliances?.includes(otherId.toString())) targetScore -= 200;
        }

        if (targetScore > 0) {
          const otherSpatial = this.registry.getComponent(otherId, 'spatial');
          if (otherSpatial) {
            const dx = otherSpatial.posX - entityPos.x;
            const dy = otherSpatial.posY - entityPos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            const finalTargetScore = targetScore - dist * 2;

            if (finalTargetScore > (targetPos ? -9999 : -10000) && dist < minTargetDist) {
              minTargetDist = dist;
              targetPos = { x: otherSpatial.posX, y: otherSpatial.posY };
              targetId = otherId;
            }
          }
        }
      }

      let tacticalInfluence = 0;
      if (influenceMap) {
        const gx = Math.floor((entityPos.x - influenceMap.originX) / influenceMap.cellSize);
        const gy = Math.floor((entityPos.y - influenceMap.originY) / influenceMap.cellSize);
        if (gx >= 0 && gx < influenceMap.width && gy >= 0 && gy < influenceMap.height) {
          tacticalInfluence = influenceMap.grid[gx][gy];
        }
      }

      const baseContext = {
        threatLevel: worldCore.globalThreatLevel,
        hasAllies: false,
        distance: targetPos ? minTargetDist : undefined,
        healthPct: vitals && vitals.healthCeiling > 0 ? vitals.healthCurrent / vitals.healthCeiling : 1.0,
        tacticalInfluence,
      };

      const context = synthesizeBrainSensoryContext(entityPos, targetPos, obstacles, baseContext as any);

      let bestAction: ActionCard | null = null;
      let highestScore = 0;

      const behaviors = this.registry.getComponent(entityId, 'behaviors');
      let actionPool = behaviors?.actionCards || [];

      if (actionPool.length === 0) {
        actionPool = STANDARD_ACTION_CARDS;
      }

      let goal: GoalDefinition | null = (behaviors as any)?.activeGoal || null;

      if (!goal && psych?.primaryDrive) {
        const driveLower = psych.primaryDrive.toLowerCase();
        if (
          (driveLower.includes('protect') || driveLower.includes('survive') || driveLower.includes('preserve')) &&
          vitals &&
          vitals.healthCeiling > 0 &&
          vitals.healthCurrent / vitals.healthCeiling < 0.5
        ) {
          goal = { id: 'goal_survive', desiredFacts: [{ fact: 'in_cover', operator: 'truthy' }] };
        } else if (
          driveLower.includes('destroy') ||
          driveLower.includes('consume') ||
          driveLower.includes('attack') ||
          driveLower.includes('hunt')
        ) {
          goal = { id: 'goal_neutralize', desiredFacts: [{ fact: 'threat_detected', operator: 'falsy' }] };
        } else if (driveLower.includes('secure') || driveLower.includes('patrol') || driveLower.includes('guard')) {
          goal = { id: 'goal_secure', desiredFacts: [{ fact: 'perimeter_secure', operator: 'truthy' }] };
        }
      }

      if (goal) {
        const currentFacts: FactState = {
          threat_detected: targetPos !== null && minTargetDist < 600,
          in_range: targetPos !== null && minTargetDist <= 2 * GRID_CELL_SIZE,
          has_line_of_sight: (context as any).hasLineOfSight ?? true,
          is_injured: vitals && vitals.healthCeiling > 0 ? vitals.healthCurrent / vitals.healthCeiling < 0.5 : false,
          in_cover: false,
          perimeter_secure: targetPos === null,
        };

        const candidateGoapActions: ActionDefinition[] = actionPool.map((act) => {
          const pre: FactPredicate[] = [];
          const eff: FactEffect[] = [];
          const actName = act.name.toLowerCase();

          if (act.preconditions.requiresTarget) pre.push({ fact: 'threat_detected', operator: 'truthy' });
          if (act.preconditions.maxDistance && act.preconditions.maxDistance <= 2 * GRID_CELL_SIZE) {
            pre.push({ fact: 'in_range', operator: 'truthy' });
          }

          if (actName.includes('attack') || actName.includes('strike')) {
            pre.push({ fact: 'threat_detected', operator: 'truthy' });
            eff.push({ fact: 'threat_detected', operation: 'set', value: false });
            eff.push({ fact: 'perimeter_secure', operation: 'set', value: true });
          } else if (actName.includes('heal') || actName.includes('rest')) {
            pre.push({ fact: 'threat_detected', operator: 'falsy' });
            eff.push({ fact: 'is_injured', operation: 'set', value: false });
          } else if (actName.includes('flee') || actName.includes('retreat')) {
            eff.push({ fact: 'in_cover', operation: 'set', value: true });
            eff.push({ fact: 'threat_detected', operation: 'set', value: false });
          } else {
            eff.push({ fact: 'acted', operation: 'set', value: true });
          }

          return {
            id: act.id,
            cost: act.preconditions.requiresTarget ? 1 : 2,
            preconditions: pre,
            effects: eff,
          };
        });

        const cycle: SimulationCycle = {
          contractVersion: 1,
          id: `cycle_${this.tickCounter}`,
          index: this.tickCounter,
          seed: (this.tickCounter * 31 + (Number(entityId) || 42)) >>> 0,
          elapsedMs: 200,
        };

        const planResult = planGoal({
          entityId,
          cycle,
          facts: currentFacts,
          goal,
          actions: candidateGoapActions,
        });

        if (planResult.ok && planResult.plan.steps.length > 0) {
          const nextActionId = planResult.plan.steps[0].actionId;
          const matchedAction = actionPool.find((a) => a.id === nextActionId);
          if (matchedAction) {
            bestAction = matchedAction;
            highestScore = 90;
            this.bus.publish('simulation:plan_created', planResult.plan);
          }
        }
      }

      if (!bestAction) {
        for (const action of actionPool) {
          let score = evaluateUtility(this.registry, entityId, action, context as any);

          if (psych?.primaryDrive && action.name.toLowerCase().includes('attack')) {
            if (psych.primaryDrive.toLowerCase().includes('consume') || psych.primaryDrive.toLowerCase().includes('destroy')) {
              score += 20;
            }
          }

          if (score > highestScore) {
            highestScore = score;
            bestAction = action;
          }
        }
      }

      if (bestAction && highestScore > 60) {
        this.bus.publish('ai:action_selected', {
          entityId,
          actionId: bestAction.id,
          utilityScore: highestScore,
          targetId: targetId ?? undefined,
        });

        const result = this.commands.executeAction(bestAction.id, entityId, targetId ?? undefined);
        this.bus.publish('ai:action_resolved', {
          entityId,
          actionId: bestAction.id,
          utilityScore: highestScore,
          targetId: targetId ?? undefined,
          accepted: result.success,
          message: result.message,
        });
      }
    }
  }

  public stop(): void {}
}
