// @target: /packages/core/src/time/systems/utilityAI.ts [new file] | @lang: typescript | @theory: Game Theory
// @intent: Evaluate ECS entities against emergent environmental contexts using fixed-point milli-unit utility scoring.

import type { WorldRegistry } from '../worldRegistry';
import type { ActionCard, EntityId } from '../types';
import {
  loadAllBehavioralTags,
  evaluateTagLogicSnippet,
  type EvaluationContext,
} from '../../tags/behavioralTags';
import { SensorySystem } from './sensorySystem';

export interface ActionContext extends EvaluationContext {
  threatLevel?: number;
  hasAllies: boolean;
}

export function evaluateUtility(
  registry: WorldRegistry,
  entityId: EntityId,
  action: ActionCard,
  context: ActionContext,
): number {
  if (action.preconditions.requiresTarget && context.distance === undefined) return 0;
  if (
    action.preconditions.maxDistance !== undefined &&
    context.distance !== undefined &&
    context.distance > action.preconditions.maxDistance
  ) {
    return 0;
  }
  if (
    action.preconditions.minDistance !== undefined &&
    context.distance !== undefined &&
    context.distance < action.preconditions.minDistance
  ) {
    return 0;
  }

  const tagsComp = registry.getComponent(entityId, 'tags');
  if (tagsComp) {
    if (action.preconditions.requiredTags) {
      for (const reqTag of action.preconditions.requiredTags) {
        if (!tagsComp.tags.has(reqTag.toLowerCase())) return 0;
      }
    }
    if (action.forbiddenTags) {
      for (const forbiddenTag of action.forbiddenTags) {
        if (tagsComp.tags.has(forbiddenTag.toLowerCase())) return 0;
      }
    }
  }

  // Calculate Base Utility in fixed-point milli-units (x1000)
  let scoreMilli = Math.round(action.utilityWeights.baseScore * 1000);

  if (tagsComp && action.tagModifiers) {
    for (const [tag, modifier] of Object.entries(action.tagModifiers)) {
      if (tagsComp.tags.has(tag.toLowerCase())) {
        scoreMilli += Math.round(modifier * 1000);
      }
    }
  }

  const worldCore = registry.getWorldCore();
  const vitals = registry.getComponent(entityId, 'vitals');
  const healthPctMilli =
    vitals && vitals.healthCeiling > 0
      ? Math.max(0, Math.min(1000, Math.floor((vitals.healthCurrent * 1000) / vitals.healthCeiling)))
      : 1000;
  const healthPct = healthPctMilli / 1000;
  const activeThreat = context.threatLevel !== undefined ? context.threatLevel : worldCore.globalThreatLevel;
  const activeThreatMilli = Math.round(activeThreat * 1000);

  if (tagsComp) {
    const behavioralTags = loadAllBehavioralTags();
    const behavioralMap = new Map(behavioralTags.map((b) => [b.name.toLowerCase(), b]));

    for (const rawTag of tagsComp.tags) {
      const tag = rawTag.toLowerCase();
      if (worldCore.aiModifiers) {
        const dbTagModifiers = worldCore.aiModifiers[tag];
        if (dbTagModifiers && typeof dbTagModifiers[action.id] === 'number') {
          scoreMilli += Math.round(dbTagModifiers[action.id] * 1000);
        }
      }

      const bTag = behavioralMap.get(tag);
      if (bTag) {
        const { modifiers } = evaluateTagLogicSnippet(bTag, {
          healthPct,
          distance: context.distance,
          threatLevel: activeThreat,
        });
        if (typeof modifiers[action.id] === 'number') {
          const hasDbStatic = worldCore.aiModifiers?.[tag]?.[action.id] !== undefined;
          if (!hasDbStatic) {
            scoreMilli += Math.round(modifiers[action.id] * 1000);
          }
        }
      }
    }
  }

  if (vitals && vitals.healthCeiling > 0) {
    const healthFactorMilli = Math.round(action.utilityWeights.healthFactor * 1000);
    if (healthFactorMilli > 0) {
      scoreMilli += Math.floor(((1000 - healthPctMilli) * healthFactorMilli) / 1000);
    } else {
      scoreMilli += Math.floor((healthPctMilli * Math.abs(healthFactorMilli)) / 1000);
    }
  }

  scoreMilli += Math.floor((activeThreatMilli * Math.round(action.utilityWeights.threatFactor * 1000)) / 1000);

  if (action.utilityWeights.tacticalFactor && context.tacticalInfluence !== undefined) {
    scoreMilli += Math.floor(
      (Math.round(context.tacticalInfluence * 1000) * Math.round(action.utilityWeights.tacticalFactor * 1000)) / 1000,
    );
  }

  if (action.timePhaseModifiers && action.timePhaseModifiers[worldCore.timePhase]) {
    scoreMilli += Math.round(action.timePhaseModifiers[worldCore.timePhase]! * 1000);
  }

  if (action.weatherModifiers && action.weatherModifiers[worldCore.weather]) {
    scoreMilli += Math.round(action.weatherModifiers[worldCore.weather]! * 1000);
  }

  const psych = registry.getComponent(entityId, 'psychology');
  if (psych) {
    scoreMilli += Math.floor(
      (Math.round(psych.aggressionWeight * 1000) * Math.round(action.utilityWeights.aggressionFactor * 1000)) / 1000,
    );
    scoreMilli += Math.floor(
      (Math.round(psych.selfPreservationWeight * 1000) *
        Math.round(action.utilityWeights.selfPreservationFactor * 1000)) /
        1000,
    );
  }

  if (tagsComp && tagsComp.tags.size > 0) {
    const sensoryProfile = SensorySystem.deriveProfileFromTags(Array.from(tagsComp.tags), entityId);
    const envConditions = {
      lighting: worldCore.timePhase === 'Night' ? ('dim' as const) : ('normal' as const),
      distanceToSubject: context.distance,
    };
    const stimulus = {
      isHostileSign: activeThreat > 2,
    };
    const sensoryPrediction = SensorySystem.predictBehavior(sensoryProfile, stimulus, envConditions, activeThreat);
    const sensoryMod = sensoryPrediction.actionUtilityModifiers[action.id];
    if (typeof sensoryMod === 'number') {
      scoreMilli += Math.round(sensoryMod * 1000);
    }
  }

  return Math.max(0, Math.min(100000, scoreMilli)) / 1000;
}

export const STANDARD_ACTION_CARDS: ActionCard[] = [
  {
    id: '@ACT:sleep',
    name: 'Rest / Sleep',
    preconditions: {},
    utilityWeights: {
      baseScore: 10,
      healthFactor: 30,
      threatFactor: -10,
      tacticalFactor: 0.5,
      aggressionFactor: -10,
      selfPreservationFactor: 20,
    },
    timePhaseModifiers: {
      Night: 60,
      Dusk: 20,
      Dawn: -10,
      Day: -30,
    },
    weatherModifiers: {
      Storm: 20,
      Ash: 20,
    },
    tagModifiers: {
      nocturnal: -100,
      living: 10,
      construct: -100,
      undead: -100,
    },
    forbiddenTags: ['sleepless', 'machine', 'undead'],
    postconditions: { changesSelfHealth: 10 },
  },
  {
    id: '@ACT:flee',
    name: 'Flee / Retreat',
    preconditions: {},
    utilityWeights: {
      baseScore: 0,
      healthFactor: 60,
      threatFactor: 5,
      tacticalFactor: -0.5,
      aggressionFactor: -20,
      selfPreservationFactor: 40,
    },
    tagModifiers: {
      coward: 30,
      cowardly: 25,
      timid: 25,
      goblin: 10,
      fearless: -50,
      mindless: -50,
    },
    forbiddenTags: ['berserk'],
    postconditions: { changesDistance: 1 },
  },
  {
    id: '@ACT:attack_melee',
    name: 'Melee Strike',
    preconditions: { requiresTarget: true, maxDistance: 1 },
    utilityWeights: {
      baseScore: 40,
      healthFactor: -20,
      threatFactor: 2,
      tacticalFactor: -0.2,
      aggressionFactor: 50,
      selfPreservationFactor: -20,
    },
    tagModifiers: {
      aggressive: 20,
      territorial: 20,
      berserk: 40,
      goblin: 5,
      archer: -20,
    },
    forbiddenTags: ['pacifist', 'docile'],
    postconditions: { changesTargetHealth: -10 },
  },
  {
    id: '@ACT:attack_ranged',
    name: 'Ranged Strike',
    preconditions: { requiresTarget: true, minDistance: 2, maxDistance: 6 },
    utilityWeights: {
      baseScore: 35,
      healthFactor: -10,
      threatFactor: 5,
      aggressionFactor: 40,
      selfPreservationFactor: 10,
    },
    tagModifiers: {
      archer: 50,
      ranged: 40,
      goblin: 15,
      coward: 10,
    },
    forbiddenTags: ['pacifist', 'docile'],
    postconditions: { changesTargetHealth: -10 },
  },
  {
    id: '@ACT:seek_healing',
    name: 'Seek Healing',
    preconditions: {},
    utilityWeights: {
      baseScore: 0,
      healthFactor: 80,
      threatFactor: -5,
      aggressionFactor: 0,
      selfPreservationFactor: 50,
    },
    postconditions: { changesSelfHealth: 20 },
  },
  {
    id: '@ACT:barter',
    name: 'Barter / Negotiate',
    preconditions: {},
    utilityWeights: {
      baseScore: 10,
      healthFactor: 0,
      threatFactor: -5,
      aggressionFactor: -30,
      selfPreservationFactor: 10,
    },
    tagModifiers: {
      merchant: 50,
      diplomat: 50,
    },
    forbiddenTags: ['mindless', 'feral'],
    postconditions: {},
  },
  {
    id: '@ACT:forage',
    name: 'Forage / Eat',
    preconditions: {},
    utilityWeights: {
      baseScore: 5,
      healthFactor: 20,
      threatFactor: -20,
      aggressionFactor: -10,
      selfPreservationFactor: 15,
    },
    tagModifiers: {
      living: 20,
      hungry: 40,
      beast: 10,
    },
    forbiddenTags: ['machine', 'undead', 'construct'],
    postconditions: { changesSelfHealth: 5 },
  },
];

export function selectOptimalAction(
  registry: WorldRegistry,
  entityId: EntityId,
  context: ActionContext,
  availableActions: ActionCard[] = STANDARD_ACTION_CARDS,
): ActionCard | null {
  let bestAction: ActionCard | null = null;
  let highestScore = -1;

  for (const action of availableActions) {
    const score = evaluateUtility(registry, entityId, action, context);
    if (score > highestScore) {
      highestScore = score;
      bestAction = action;
    }
  }

  if (highestScore <= 0) return null;
  return bestAction;
}
