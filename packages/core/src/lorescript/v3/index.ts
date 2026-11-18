// @target: /packages/core/src/lorescript/v3/index.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Re-exports the pure LoreScript v3 parser, compiler, and graph builder. The document wrapper stays in the app.

export * from './types';
export * from './builder';
export * from './sourceParser';
export * from './sourceCompiler';
