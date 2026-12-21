// @target: /packages/core/src/index.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Public entry of the headless core so play and the app can depend on it without the core depending on them.

export const CORE_MODULE_ID = 'core' as const;
export type CoreModuleId = typeof CORE_MODULE_ID;

export * from './kernel/index';
export * from './lorescript/parseLoreScript';
export * from './lorescript/loreScriptRuleset';
export * from './lorescript/mathParser';
export * from './lorescript/loreScriptCondition';
export * from './lorescript/v3/index';
export * from './lorescript/v4/index';
export * from './lorescript/v5/index';
export * from './knowledge/index';
export * from './cards/nuid';
export * from './cards/sigClassifier';
export * from './cards/legacyFieldKeys';
export * from './cards/schemas';
export * from './cards/templateRegistry';
export * from './cards/componentRegistry';
export * from './ucs/index';
export * from './rng/index';
export * from './tags/index';
export * from './sim/index';
export * from './time/index';
export * from './intent/index';
export * from './authoring/index';
export * from './persistence/index';
export * from './api/index';
export * from './import/index';
export * from './llm/index';
export * from './infra/index';
export * from './cognition/index';
export * from './pantheon';
export * as legacy from './legacy/index';
