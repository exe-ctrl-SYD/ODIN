// @target: /packages/core/src/cards/lore-templates/lazyLoader.ts [new file] | @lang: typescript | @theory: Lazy Evaluation & Pure Module Boundaries
// @intent: Provide a pure, zero-I/O placeholder LazyTemplateLoader replaced at bundle time by esbuild in copy-catalog.mjs so templateRegistry.ts never eagerly imports the 1.5 MB templates.json corpus.

import type {
  LoreTemplateContentFlag,
  LoreTemplateDef,
  LoreTemplateKind,
} from '../templateRegistry';

export interface LazyTemplateManifestEntry {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly sig: string | null;
  readonly kind?: LoreTemplateKind;
  readonly component_of?: string | null;
  readonly supersedes?: string | null;
  readonly content_flag?: LoreTemplateContentFlag | null;
  readonly domains: readonly string[];
  readonly purpose?: string;
  readonly fieldCount: number;
}

export interface LazyTemplateLoader {
  readonly __odinLazyTemplates: true;
  readonly manifest: readonly LazyTemplateManifestEntry[];
  loadById(id: string): LoreTemplateDef | undefined;
  loadAll(): LoreTemplateDef[];
}

const EMPTY_MANIFEST: readonly LazyTemplateManifestEntry[] = [];

const lazyTemplateLoader: LazyTemplateLoader = {
  __odinLazyTemplates: true,
  manifest: EMPTY_MANIFEST,
  loadById: () => undefined,
  loadAll: () => [],
};

export default lazyTemplateLoader;
