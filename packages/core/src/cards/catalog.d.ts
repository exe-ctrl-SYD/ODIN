// @target: /packages/core/src/cards/catalog.d.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Provide typed module declarations for JSON catalog files so tsc does not materialize megabyte JSON ASTs in heap memory.

declare module '*.json' {
  const value: unknown;
  export default value;
}
