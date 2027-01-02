// @target: /packages/mcp/src/index.ts | @lang: typescript | @theory: Module Packaging
// @intent: Public barrel export for @workspace/mcp (Odin Dual-Intent MCP Server).

export * from './security';
export * from './protocol';
export * from './sindriCrucible';
export * from './jobManager';
export * from './headlessSession';
export * from './uiApp';
export * from './resources';
export * from './prompts';
export * from './kvasir';
export * from './gjallarhorn';
export * from './idleSleep';
export * from './sleipnirReflex';
export * from './valkyrieDiamonds';
export * from './gladsheimBlackboard';
export {
  buildExportTreeFromCartridgeStackTree,
  buildExportTreeFromVault,
  exportYggdrasilMermaid,
  exportYggdrasilOpml,
  isContainerVisibleToObserver,
  resolveObserverClearance,
  type YggdrasilExportOptions,
  type YggdrasilExportOrder,
  type YggdrasilExportResult,
  type YggdrasilExportStats,
  type YggdrasilExportTreeNode,
} from '@workspace/core-store-json';
export * from './server';
export {
  splitMarkdownByHeadings,
  ingestStoredPassage,
  type HeadingSectionChunk,
  type IngestPassageDeps,
  type IngestPassageResult,
} from './passageIngest';
export { buildHlidskjalfUiSnapshot } from './tools/cognitiveTools';
