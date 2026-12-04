// @target: /packages/core/src/time/index.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Barrel export for ECS time, world registry, event bus, command bus, world runtime, timeline branches, proximity sensor, and ECS systems.

export * from './types';
export * from './eventBus';
export * from './journal';
export * from './worldRegistry';
export * from './containerCompiler';
export * from './timelineBranches';
export * from './commandBus';
export * from './worldRuntime';
export * from './services/proximitySensor';
export * from './systems/vitalsSystem';
export * from './systems/spatialGraph';
export * from './systems/cognitiveNodeSystem';
export * from './systems/macroTravelSystem';
export * from './systems/emergentBehaviorSystem';
export * from './systems/hazardSystem';
export * from './systems/osmoticBleedSystem';
export * from './systems/influenceMapSystem';
export * from './systems/sensorySystem';
export * from './systems/epistemology';
export * from './systems/utilityAI';
export * from './systems/episodicDecay';
