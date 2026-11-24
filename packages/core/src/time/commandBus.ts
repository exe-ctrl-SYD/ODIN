// @target: /packages/core/src/time/commandBus.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Route ECS command actions through tag collision mitigations and publish authoritative domain combat events.

import { openStream, requireSeed } from '../rng/stream';
import { parseAndEvaluate } from '../lorescript/mathParser';
import { EventBus } from './eventBus';
import type { WorldRegistry } from './worldRegistry';
import type { ActionCard } from './types';
import { resolveVitalCollision } from '../tags/tagCollision';

export interface CommandResult {
  success: boolean;
  message: string;
}

/**
 * Domain-general Odin cognitive actions registered on CommandBus by default.
 * Legacy VTT combat actions (`STANDARD_ACTION_CARDS`) remain opt-in via `legacy.registerLegacyVttActions(bus)`.
 */
export const ODIN_COGNITIVE_ACTION_CARDS: ActionCard[] = [
  {
    id: '@ACT:inspect_lid',
    name: 'Inspect Cognitive Lid',
    category: 'utility',
    preconditions: { requiresTarget: true },
    utilityWeights: { baseScore: 30, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsSelfTags: ['lid_inspected'] },
  },
  {
    id: '@ACT:walk_graph',
    name: 'Traverse Huginn Graph',
    category: 'utility',
    preconditions: { requiresTarget: false },
    utilityWeights: { baseScore: 35, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsSelfTags: ['graph_walked'] },
  },
  {
    id: '@ACT:resolve_tbd',
    name: 'Resolve TBD Frontier',
    category: 'utility',
    preconditions: { requiresTarget: true },
    utilityWeights: { baseScore: 40, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsTargetTags: ['tbd_verified'], removesTargetTags: ['tbd_unresolved'] },
  },
  {
    id: '@ACT:synthesize_note',
    name: 'Synthesize Knowledge Node',
    category: 'utility',
    preconditions: { requiresTarget: false },
    utilityWeights: { baseScore: 35, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsSelfTags: ['synthesized'] },
  },
  {
    id: '@ACT:quarantine_node',
    name: 'Seal & Quarantine Boundary',
    category: 'utility',
    preconditions: { requiresTarget: true },
    utilityWeights: { baseScore: 45, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsTargetTags: ['sealed', 'quarantined'] },
  },
  {
    id: '@ACT:verify_claim',
    name: 'Verify Symbolic Claim',
    category: 'utility',
    preconditions: { requiresTarget: true },
    utilityWeights: { baseScore: 40, healthFactor: 0, threatFactor: 0, aggressionFactor: 0, selfPreservationFactor: 0 },
    postconditions: { addsTargetTags: ['verified'] },
  },
];

function rollDiceExpression(expr: string, worldSeed: string, entity: string): number {
  // NdM faces are drawn in order from this action's named stream. The rest of the expression stays arithmetic.
  const needsDice = /(\d+)d(\d+)/i.test(expr);
  const stream = needsDice
    ? openStream(requireSeed(worldSeed, 'commandBus'), 'commandBus', entity)
    : null;
  const rolled = expr.replace(/(\d+)d(\d+)/gi, (_match, countStr, sidesStr) => {
    const count = parseInt(countStr, 10);
    const sides = parseInt(sidesStr, 10);
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += stream!.die(sides);
    }
    return sum.toString();
  });
  try {
    return parseAndEvaluate(rolled, {});
  } catch {
    return 0;
  }
}

export class CommandBus {
  private readonly actionRegistry: Map<string, ActionCard> = new Map();

  constructor(
    private registry: WorldRegistry,
    private bus: EventBus,
    private worldSeed = 'odin',
    initialActions: readonly ActionCard[] = ODIN_COGNITIVE_ACTION_CARDS,
  ) {
    this.registerActionCards(initialActions);
  }

  public registerActionCard(card: ActionCard): void {
    this.actionRegistry.set(card.id, card);
  }

  public registerActionCards(cards: readonly ActionCard[]): void {
    for (const card of cards) {
      this.actionRegistry.set(card.id, card);
    }
  }

  public listRegisteredActions(): ActionCard[] {
    return Array.from(this.actionRegistry.values());
  }

  /**
   * Executes a universal text command in the ECS.
   * e.g., "> EXE @ACT:resolve_tbd Target:entity-1"
   */
  public executeCommand(commandStr: string, initiatorId?: string): CommandResult {
    const trimmed = commandStr.trim();
    if (!trimmed.startsWith('> EXE')) {
      return { success: false, message: 'Invalid command syntax. Must start with > EXE' };
    }

    const parts = trimmed.split(' ').filter(p => p.length > 0);
    if (parts.length < 3) {
      return { success: false, message: 'Incomplete command.' };
    }

    const actionId = parts[2];

    let targetId: string | undefined = undefined;
    for (let i = 3; i < parts.length; i++) {
      if (parts[i].startsWith('Target:')) {
        targetId = parts[i].split(':')[1];
      }
    }

    if (!initiatorId) {
      return { success: false, message: 'An initiator is required to execute an action.' };
    }
    return this.executeAction(actionId, initiatorId, targetId);
  }

  /**
   * Authoritative action boundary used by both continuous and turn-based AI.
   * All ActionCard postconditions are resolved here rather than by planners.
   */
  public executeAction(actionId: string, initiatorId: string, targetId?: string): CommandResult {
    let action = this.actionRegistry.get(actionId);
    if (!action) {
      const behaviors = this.registry.getComponent(initiatorId, 'behaviors');
      action = behaviors?.actionCards.find(candidate => candidate.id === actionId);
    }
    if (!action) {
      return { success: false, message: `Unknown action ID: ${actionId}` };
    }
    if (action.preconditions.requiresTarget && !targetId) {
      return { success: false, message: `Action ${actionId} requires a target.` };
    }

    if (action.postconditions) {
      // Derive action delivery tags for collision mitigation
      const actionTags: string[] = [];
      const actIdLower = action.id.toLowerCase();
      const actNameLower = action.name.toLowerCase();
      if (actIdLower.includes('fire') || actNameLower.includes('fire') || actNameLower.includes('flame')) actionTags.push('fire');
      if (actIdLower.includes('ice') || actNameLower.includes('frost') || actNameLower.includes('cold')) actionTags.push('cryogenic');
      if (actIdLower.includes('radiant') || actNameLower.includes('holy') || actNameLower.includes('smite')) actionTags.push('radiant');
      if (actIdLower.includes('necrotic') || actNameLower.includes('death') || actNameLower.includes('wither')) actionTags.push('necrotic');
      if (actNameLower.includes('blunt') || actNameLower.includes('smash') || actNameLower.includes('hammer') || actNameLower.includes('club')) actionTags.push('bludgeoning');
      if (actNameLower.includes('pierce') || actNameLower.includes('arrow') || actNameLower.includes('shot')) actionTags.push('piercing');
      if (actNameLower.includes('slash') || actNameLower.includes('strike') || actNameLower.includes('blade')) actionTags.push('slashing');
      if (action.postconditions.addsTargetTags) {
        actionTags.push(...action.postconditions.addsTargetTags);
      }

      if (targetId) {
        this.bus.publish('combat:attack_declared', {
          attackerId: initiatorId,
          targetId,
          actionId: action.id,
          deliveryTags: actionTags,
        });
      }

      let mitigationApplied: string | undefined;

      if ((action.postconditions.changesTargetHealth || action.postconditions.changesTargetHealthExpr) && targetId) {
        const vitals = this.registry.getComponent(targetId, 'vitals');
        if (vitals) {
          const previousHealth = vitals.healthCurrent;
          let delta = action.postconditions.changesTargetHealth || 0;
          if (action.postconditions.changesTargetHealthExpr) {
            delta = rollDiceExpression(action.postconditions.changesTargetHealthExpr, this.worldSeed, `${initiatorId}:${action.id}:target`);
          }

          // Evaluate Tag Collision (Material Mitigations, Polarity Inversion, Immunities)
          const targetTagsComp = this.registry.getComponent(targetId, 'tags');
          const targetTags = targetTagsComp ? Array.from(targetTagsComp.tags) : [];
          if (actionTags.length > 0 && targetTags.length > 0) {
            const collision = resolveVitalCollision(actionTags, targetTags, delta);
            delta = collision.effectiveDelta;
            if (collision.matchedRules.length > 0) {
              mitigationApplied = collision.matchedRules.map(r => r.description).join('; ');
            }

            // Apply any reactive condition triggers
            for (const cond of collision.conditionsToApply) {
              this.registry.addTag(targetId, cond);
              this.bus.publish('combat:condition_applied', {
                entityId: targetId,
                conditionTag: cond,
                sourceId: initiatorId,
              });
            }
          }

          vitals.healthCurrent = Math.max(0, Math.min(vitals.healthCeiling, vitals.healthCurrent + delta));
          this.registry.setComponent(targetId, 'vitals', vitals);

          if (delta < 0) {
            this.bus.publish('combat:entity_damaged', {
              entityId: targetId,
              sourceId: initiatorId,
              vital: 'health',
              amount: Math.abs(delta),
              current: vitals.healthCurrent,
              ceiling: vitals.healthCeiling,
              sourceTags: actionTags,
            });
          } else if (delta > 0) {
            this.bus.publish('combat:entity_healed', {
              entityId: targetId,
              sourceId: initiatorId,
              vital: 'health',
              amount: delta,
              current: vitals.healthCurrent,
              ceiling: vitals.healthCeiling,
            });
          }

          if (previousHealth > 0 && vitals.healthCurrent <= 0) {
            this.bus.publish('combat:entity_slain', {
              entityId: targetId,
              killerId: initiatorId,
              killerTags: actionTags,
              remnantTags: targetTags,
            });
          }

          this.bus.publish('ui_notification', {
            level: 'info',
            title: 'Action Executed',
            message: `${initiatorId} executed ${action.name} on ${targetId}`,
          });
        }
      }

      if (targetId) {
        this.bus.publish('combat:attack_resolved', {
          attackerId: initiatorId,
          targetId,
          actionId: action.id,
          hit: true,
          totalDamage: (action.postconditions.changesTargetHealth || 0) < 0 ? Math.abs(action.postconditions.changesTargetHealth || 0) : undefined,
          deliveryTags: actionTags,
          mitigationApplied,
        });
      }

      if (action.postconditions.changesSelfHealth || action.postconditions.changesSelfHealthExpr) {
        const vitals = this.registry.getComponent(initiatorId, 'vitals');
        if (vitals) {
          let delta = action.postconditions.changesSelfHealth || 0;
          if (action.postconditions.changesSelfHealthExpr) {
            delta = rollDiceExpression(action.postconditions.changesSelfHealthExpr, this.worldSeed, `${initiatorId}:${action.id}:self`);
          }
          vitals.healthCurrent = Math.max(0, Math.min(vitals.healthCeiling, vitals.healthCurrent + delta));
          this.registry.setComponent(initiatorId, 'vitals', vitals);
        }
      }

      if (targetId && action.postconditions.addsTargetTags) {
        const targetTagsComp = this.registry.getComponent(targetId, 'tags');
        const targetTags = targetTagsComp ? Array.from(targetTagsComp.tags) : [];

        for (const tag of action.postconditions.addsTargetTags) {
          const immunityCheck = resolveVitalCollision([tag], targetTags, 0);
          if (!immunityCheck.isCancelled) {
            this.registry.addTag(targetId, tag);
            this.bus.publish('combat:condition_applied', {
              entityId: targetId,
              conditionTag: tag,
              sourceId: initiatorId,
            });
          }
        }
      }
      if (targetId && action.postconditions.removesTargetTags) {
        for (const tag of action.postconditions.removesTargetTags) {
          this.registry.removeTag(targetId, tag);
          this.bus.publish('combat:condition_cleared', {
            entityId: targetId,
            conditionTag: tag,
            reason: `Removed by action ${action.name}`,
          });
        }
      }
      if (action.postconditions.addsSelfTags) {
        for (const tag of action.postconditions.addsSelfTags) {
          this.registry.addTag(initiatorId, tag);
          this.bus.publish('combat:condition_applied', {
            entityId: initiatorId,
            conditionTag: tag,
            sourceId: initiatorId,
          });
        }
      }
      if (action.postconditions.removesSelfTags) {
        for (const tag of action.postconditions.removesSelfTags) {
          this.registry.removeTag(initiatorId, tag);
          this.bus.publish('combat:condition_cleared', {
            entityId: initiatorId,
            conditionTag: tag,
            reason: 'Self condition cleared',
          });
        }
      }
    }

    return {
      success: true,
      message: `Executed action ${action.name}${targetId ? ` on ${targetId}` : ''}`,
    };
  }
}
