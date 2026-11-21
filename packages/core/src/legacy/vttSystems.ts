// @target: /packages/core/src/legacy/vttSystems.ts [new file] | @lang: typescript | @theory: Automata Theory & ECS
// @intent: Preserved legacy VTT/TTRPG combat, vitals, hazard, macro-travel, and tabletop utility AI systems, opt-in for tabletop worlds.

export { VitalsSystem, vitalsSystem } from '../time/systems/vitalsSystem';
export { HazardSystem } from '../time/systems/hazardSystem';
export { MacroTravelSystem } from '../time/systems/macroTravelSystem';
export { EmergentBehaviorSystem } from '../time/systems/emergentBehaviorSystem';
export { InfluenceMapSystem } from '../time/systems/influenceMapSystem';
export {
  STANDARD_ACTION_CARDS,
  evaluateUtility,
  selectOptimalAction,
  type ActionContext,
} from '../time/systems/utilityAI';

import type { WorldRuntime } from '../time/worldRuntime';
import type { CommandBus } from '../time/commandBus';
import { VitalsSystem } from '../time/systems/vitalsSystem';
import { MacroTravelSystem } from '../time/systems/macroTravelSystem';
import { InfluenceMapSystem } from '../time/systems/influenceMapSystem';
import { EmergentBehaviorSystem } from '../time/systems/emergentBehaviorSystem';
import { HazardSystem } from '../time/systems/hazardSystem';
import { STANDARD_ACTION_CARDS } from '../time/systems/utilityAI';

/**
 * Registers the legacy VTT/TTRPG tabletop simulation systems (vitals, macro travel,
 * influence map, emergent combat AI, and environmental hazards) onto an existing WorldRuntime.
 * Call before `runtime.start()`.
 */
export function registerLegacyVttSystems(runtime: WorldRuntime): void {
  const existing = new Set(runtime.diagnostics.systemNames);
  if (!existing.has('vitals')) {
    runtime.addSystem(new VitalsSystem());
  }
  if (!existing.has('macro_travel')) {
    runtime.addSystem(new MacroTravelSystem(runtime.registry, runtime.bus));
  }
  if (!existing.has('influence_map')) {
    runtime.addSystem(new InfluenceMapSystem());
  }
  if (!existing.has('emergent_behavior')) {
    runtime.addSystem(new EmergentBehaviorSystem());
  }
  if (!existing.has('environmental_hazards')) {
    runtime.addSystem(new HazardSystem());
  }
}

/**
 * Registers the legacy tabletop combat/survival action cards (`@ACT:attack_melee`,
 * `@ACT:attack_ranged`, `@ACT:flee`, `@ACT:seek_healing`, `@ACT:sleep`, `@ACT:barter`)
 * onto a CommandBus instance.
 */
export function registerLegacyVttActions(commandBus: CommandBus): void {
  commandBus.registerActionCards(STANDARD_ACTION_CARDS);
}
