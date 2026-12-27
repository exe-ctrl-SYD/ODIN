// @target: /packages/mcp/src/index.ts | @lang: typescript | @theory: Module Packaging
// @intent: Public barrel export for @workspace/mcp (Odin Dual-Intent MCP Server).

export * from './security';
export * from './protocol';
export * from './crucible';
export * from './jobManager';
export * from './headlessSession';
export * from './uiApp';
export * from './resources';
export * from './prompts';
export * from './kvasir';
export * from './gjallarhorn';
export * from './idleSleep';
export * from './reflexEngine';
export * from './valkyrieDiamonds';
export * from './invertedTransducer';
export * from './server';
export {
  splitMarkdownByHeadings,
  ingestStoredPassage,
  type HeadingSectionChunk,
  type IngestPassageDeps,
  type IngestPassageResult,
} from './passageIngest';
export { buildHlidskjalfUiSnapshot } from './tools/cognitiveTools';
