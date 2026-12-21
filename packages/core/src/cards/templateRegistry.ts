// @target: /packages/core/src/cards/templateRegistry.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Provide a zero-mutation, pure canonical registry over the 105 Lore Templates, 2,970 dotted field paths, guiding questions, examples, links_to graphs, and Shadow annotations.

import rawTemplates from './lore-templates/templates.json';
import rawReference from './lore-templates/reference.json';
import type { CoreFieldMeta } from '../persistence/store';

export type LoreTemplateFieldType = 'text' | 'list' | 'link' | 'number' | 'checklist';
export type LoreTemplateContentFlag = 'shadow';
export type LoreTemplateKind = 'template' | 'guide' | 'index' | 'checklist' | 'component';
export type LoreTemplateSigStatus = 'source' | 'catalog' | 'proposed' | 'component';

export interface LoreTemplateFieldDef {
  id: string;
  label: string;
  description: string;
  type: LoreTemplateFieldType;
  path: string;
  questions?: string[];
  examples?: string[];
  links_to?: string[];
  content_flag?: LoreTemplateContentFlag;
}

export interface LoreTemplateSubsectionDef {
  id: string;
  title: string;
  description?: string;
  questions?: string[];
  fields: LoreTemplateFieldDef[];
  content_flag?: LoreTemplateContentFlag;
}

export interface LoreTemplateSectionDef {
  id: string;
  title: string;
  display_name?: string;
  description?: string;
  questions?: string[];
  fields: LoreTemplateFieldDef[];
  subsections?: LoreTemplateSubsectionDef[];
  content_flag?: LoreTemplateContentFlag;
}

export interface LoreTemplateTableDef {
  columns: string[];
  rows: string[][];
  section?: string;
}

export interface LoreTemplateDef {
  id: string;
  title: string;
  display_name?: string;
  category: string;
  sig: string | null;
  version: string | null;
  supersedes?: string;
  origin: 'source' | 'new';
  kind?: LoreTemplateKind;
  domains: string[];
  purpose: string;
  sections: LoreTemplateSectionDef[];
  media?: string[];
  tables?: LoreTemplateTableDef[];
  example_entry?: string[];
  source_lines?: [number, number];
  component_of?: string;
  sig_status: LoreTemplateSigStatus;
  sig_confidence?: 'high' | 'medium' | 'low';
  sig_note?: string;
  content_flag?: LoreTemplateContentFlag;
}

export interface LoreTemplateReference {
  uid_format: {
    pattern: string;
    parts: Record<string, string>;
  };
  sig_table: Array<{
    sig: string;
    template_id: string;
    template: string;
    category: string;
    status: string;
    confidence?: string;
    note?: string;
  }>;
  catalog_codes_unassigned: Array<{
    sig: string;
    catalog_label: string;
    note: string;
  }>;
  components: Array<{
    template_id: string;
    component_of: string;
  }>;
  marks: {
    description: string;
    standard: Array<{ order: number; code: string; name: string }>;
  };
  entry_flags: string[];
}

export interface LoreIndexedField {
  path: string;
  templateId: string;
  sig: string | null;
  sectionId: string;
  sectionTitle: string;
  subsectionId: string | null;
  subsectionTitle: string | null;
  field: LoreTemplateFieldDef;
  shadow: boolean;
  slugKey: string;
  sectionSlugKey: string;
}

export interface LoreTemplateListFilter {
  category?: string;
  sig?: string;
  domain?: string;
  kind?: LoreTemplateKind;
  includeComponents?: boolean;
  includeShadow?: boolean;
  query?: string;
}

export interface TemplateFieldValidationIssue {
  field: string;
  path?: string;
  expectedType?: LoreTemplateFieldType;
  code: 'LS1602' | 'LS3136' | 'TEMPLATE_TYPE_MISMATCH';
  severity: 'info' | 'warning' | 'error';
  message: string;
}

export interface TemplateFieldValidationReport {
  templateId: string | null;
  sig: string;
  valid: boolean;
  resolvedPaths: Record<string, string>;
  expectedLinkTargets: string[];
  issues: TemplateFieldValidationIssue[];
  tbdQuestions: Array<{ field: string; path?: string; question?: string }>;
}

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

interface LazyTemplateLoader {
  readonly __odinLazyTemplates: true;
  readonly manifest: readonly LazyTemplateManifestEntry[];
  loadById(id: string): LoreTemplateDef | undefined;
  loadAll(): LoreTemplateDef[];
}

export interface TemplateCatalogTelemetry {
  readonly totalTemplates: number;
  readonly loadedSliceCount: number;
  readonly indexedTemplateCount: number;
  readonly fullCatalogLoaded: boolean;
  readonly lazyBacked: boolean;
}

export type CardTemplateDef = LoreTemplateDef;
export type CardTemplateReference = LoreTemplateReference;

function isLazyTemplateLoader(val: unknown): val is LazyTemplateLoader {
  return Boolean(val && typeof val === 'object' && (val as { __odinLazyTemplates?: unknown }).__odinLazyTemplates === true);
}

const RAW_TEMPLATE_SOURCE: unknown = rawTemplates;
const LAZY_LOADER: LazyTemplateLoader | null = isLazyTemplateLoader(RAW_TEMPLATE_SOURCE)
  ? RAW_TEMPLATE_SOURCE
  : null;
const EAGER_RAW_TEMPLATES: readonly LoreTemplateDef[] | null = LAZY_LOADER
  ? null
  : (RAW_TEMPLATE_SOURCE as readonly LoreTemplateDef[]);

let cachedAllTemplates: readonly LoreTemplateDef[] | null = null;
let fullCatalogLoaded = false;
let allTemplatesIndexed = false;
let runeTemplateIndexed = false;
const LOADED_SLICE_IDS = new Set<string>();
const INDEXED_TEMPLATE_IDS = new Set<string>();

function loadAllTemplatesCached(): readonly LoreTemplateDef[] {
  if (cachedAllTemplates) return cachedAllTemplates;
  if (LAZY_LOADER) {
    cachedAllTemplates = LAZY_LOADER.loadAll();
    fullCatalogLoaded = true;
  } else {
    cachedAllTemplates = EAGER_RAW_TEMPLATES ?? [];
    fullCatalogLoaded = true;
  }
  return cachedAllTemplates;
}

export const CARD_TEMPLATES: readonly CardTemplateDef[] = new Proxy([] as CardTemplateDef[], {
  get(_target, prop, receiver) {
    const arr = loadAllTemplatesCached();
    const val = Reflect.get(arr, prop, arr);
    return typeof val === 'function' ? val.bind(arr) : val ?? (prop === Symbol.toStringTag ? Reflect.get(arr, prop, receiver) : undefined);
  },
  has(_target, prop) {
    return Reflect.has(loadAllTemplatesCached(), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(loadAllTemplatesCached());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(loadAllTemplatesCached(), prop);
  },
  getPrototypeOf() {
    return Reflect.getPrototypeOf(loadAllTemplatesCached());
  },
}) as unknown as readonly CardTemplateDef[];

export const CARD_TEMPLATE_REFERENCE: CardTemplateReference =
  rawReference as unknown as CardTemplateReference;
export const CARD_ENTRY_FLAGS: readonly string[] = CARD_TEMPLATE_REFERENCE.entry_flags ?? [];

/** Backward-compatibility shims for legacy template exports. */
export const LORE_TEMPLATES: readonly LoreTemplateDef[] = CARD_TEMPLATES;
export const LORE_TEMPLATE_REFERENCE: LoreTemplateReference = CARD_TEMPLATE_REFERENCE;
export const LORE_ENTRY_FLAGS: readonly string[] = CARD_ENTRY_FLAGS;

export function getTemplateCatalogTelemetry(): TemplateCatalogTelemetry {
  const totalTemplates = LAZY_LOADER
    ? LAZY_LOADER.manifest.length
    : (EAGER_RAW_TEMPLATES?.length ?? 0);
  return {
    totalTemplates,
    loadedSliceCount: LOADED_SLICE_IDS.size,
    indexedTemplateCount: INDEXED_TEMPLATE_IDS.size,
    fullCatalogLoaded,
    lazyBacked: LAZY_LOADER !== null,
  };
}

export const LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID: Readonly<Record<string, string>> = {
  PHY: 'physiological-profile',
  PSY: 'psychological-profile',
  BEH: 'behavioral-profile',
  SEX: 'sexuality-profile',
};

const TEMPLATE_ID_TO_LEGACY_SIG: Readonly<Record<string, string>> = {
  'physiological-profile': 'PHY',
  'psychological-profile': 'PSY',
  'behavioral-profile': 'BEH',
  'sexuality-profile': 'SEX',
};

export const TEMPLATE_ID_TO_COMPONENT_ID: Readonly<Record<string, string>> = {
  'physiological-profile': 'core.Physiology',
  'psychological-profile': 'core.Psyche',
  'behavioral-profile': 'core.Behavior',
  'sexuality-profile': 'core.Intimacy',
};

export const ODIN_RUNE_TEMPLATE: LoreTemplateDef = {
  id: 'odin-rune',
  title: 'Odin Core Rune',
  display_name: 'Odin Sovereign Rune (RUNE)',
  category: 'General Purpose',
  sig: 'RUNE',
  version: '1.0',
  origin: 'new',
  kind: 'template',
  domains: ['core', 'cognition', 'general'],
  purpose: 'Sovereign cognitive anchor connecting Odin organs, personal knowledge vaults, and domain cards.',
  sig_status: 'proposed',
  sig_confidence: 'high',
  sections: [
    {
      id: 'core_identity',
      title: '1. Core Identity & Drives',
      fields: [
        {
          id: 'role',
          label: 'Role',
          description: 'Primary sovereign function of this core rune.',
          type: 'text',
          path: 'odin-rune.core_identity.role',
          questions: ['What cognitive role does this Odin rune anchor?'],
          examples: ['Cognitive Knowledge Root'],
        },
        {
          id: 'scope',
          label: 'Scope',
          description: 'Boundary and operational scope of the anchored vault.',
          type: 'text',
          path: 'odin-rune.core_identity.scope',
          questions: ['Which domains or systems fall within this rune scope?'],
          examples: ['Personal Knowledge & Research Vault'],
        },
        {
          id: 'drive_weights',
          label: 'Odin Drive Weights',
          description: 'Baseline fixed-point utility weights (safety, curiosity, integrity).',
          type: 'text',
          path: 'odin-rune.core_identity.drive_weights',
          questions: ['What baseline utility weights govern this rune?'],
        },
      ],
    },
    {
      id: 'cognitive_wiring',
      title: '2. Cognitive Wiring & Typed Links',
      fields: [
        {
          id: 'organs',
          label: 'Active Pantheon Organs',
          description: 'Connected Odin organs (Huginn, Muninn, Yggdrasil, Norn, Mimir, Heimdall).',
          type: 'list',
          path: 'odin-rune.cognitive_wiring.organs',
          questions: ['Which Odin cognitive organs are bound to this rune?'],
        },
        {
          id: 'linked_nodes',
          label: 'Anchored Domain Nodes',
          description: 'Top-level domain cards, modules, projects, and concepts linked to Odin Core.',
          type: 'link',
          path: 'odin-rune.cognitive_wiring.linked_nodes',
          links_to: ['CPT', 'MOD', 'REF', 'ORG', 'PRJ', 'SKL', 'LIX'],
          questions: ['Which foundational projects, modules, or concepts anchor here?'],
        },
      ],
    },
  ],
};

const CATEGORY_LIST: string[] = [];
const CATEGORY_SEEN = new Set<string>();
const TEMPLATE_BY_ID = new Map<string, LoreTemplateDef>();
const TEMPLATES_BY_SIG = new Map<string, LoreTemplateDef[]>();
const COMPONENT_TEMPLATES_BY_PARENT = new Map<string, LoreTemplateDef[]>();
const FIELD_BY_PATH = new Map<string, LoreIndexedField>();
const FIELDS_BY_TEMPLATE = new Map<string, LoreIndexedField[]>();
const FIELD_LOOKUP_BY_TEMPLATE = new Map<string, Map<string, LoreIndexedField>>();
const FIELD_LOOKUP_BY_SIG = new Map<string, Map<string, LoreIndexedField>>();
const SHADOW_TEMPLATE_IDS = new Set<string>();
const SHADOW_FIELD_KEYS = new Set<string>();

function toSnakeSlug(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function registerAlias(map: Map<string, LoreIndexedField>, alias: string, indexed: LoreIndexedField): void {
  const clean = alias.trim().toLowerCase();
  if (!clean) return;
  if (!map.has(clean)) {
    map.set(clean, indexed);
  }
}

function registerTemplateInIndices(tpl: LoreTemplateDef, indexPathsGlobally: boolean): void {
  TEMPLATE_BY_ID.set(tpl.id, tpl);
  if (!CATEGORY_SEEN.has(tpl.category)) {
    CATEGORY_SEEN.add(tpl.category);
    CATEGORY_LIST.push(tpl.category);
  }
  if (tpl.content_flag === 'shadow') {
    SHADOW_TEMPLATE_IDS.add(tpl.id);
  }
  if (tpl.sig) {
    const upperSig = tpl.sig.toUpperCase();
    const list = TEMPLATES_BY_SIG.get(upperSig) ?? [];
    list.push(tpl);
    TEMPLATES_BY_SIG.set(upperSig, list);
  }
  if (tpl.kind === 'component' && tpl.component_of) {
    const compList = COMPONENT_TEMPLATES_BY_PARENT.get(tpl.component_of) ?? [];
    compList.push(tpl);
    COMPONENT_TEMPLATES_BY_PARENT.set(tpl.component_of, compList);
  }

  const effectiveSig =
    (tpl.sig ?? TEMPLATE_ID_TO_LEGACY_SIG[tpl.id] ?? 'CORE').toLowerCase();
  const tplFields: LoreIndexedField[] = [];
  const tplLookup = new Map<string, LoreIndexedField>();
  const sigKey = tpl.sig
    ? tpl.sig.toUpperCase()
    : TEMPLATE_ID_TO_LEGACY_SIG[tpl.id];
  const sigLookup = sigKey
    ? (FIELD_LOOKUP_BY_SIG.get(sigKey) ?? new Map<string, LoreIndexedField>())
    : null;
  if (sigKey && sigLookup && !FIELD_LOOKUP_BY_SIG.has(sigKey)) {
    FIELD_LOOKUP_BY_SIG.set(sigKey, sigLookup);
  }

  const pushField = (
    section: LoreTemplateSectionDef,
    subsection: LoreTemplateSubsectionDef | null,
    field: LoreTemplateFieldDef,
    shadow: boolean,
  ): void => {
    const slugKey = `${effectiveSig}_${field.id}`;
    const sectionSlugKey = `${effectiveSig}_${section.id}_${field.id}`;
    const indexed: LoreIndexedField = {
      path: field.path,
      templateId: tpl.id,
      sig: tpl.sig,
      sectionId: section.id,
      sectionTitle: section.title,
      subsectionId: subsection?.id ?? null,
      subsectionTitle: subsection?.title ?? null,
      field,
      shadow,
      slugKey,
      sectionSlugKey,
    };
    if (indexPathsGlobally) {
      FIELD_BY_PATH.set(field.path.toLowerCase(), indexed);
    }
    tplFields.push(indexed);

    const aliases = [
      field.path.toLowerCase(),
      field.id.toLowerCase(),
      slugKey.toLowerCase(),
      sectionSlugKey.toLowerCase(),
      `${section.id}_${field.id}`.toLowerCase(),
      toSnakeSlug(field.label),
      `${effectiveSig}_${toSnakeSlug(field.label)}`,
    ];
    for (const a of aliases) {
      registerAlias(tplLookup, a, indexed);
      if (sigLookup) registerAlias(sigLookup, a, indexed);
    }

    if (shadow) {
      SHADOW_FIELD_KEYS.add(field.path.toLowerCase());
      SHADOW_FIELD_KEYS.add(slugKey.toLowerCase());
      SHADOW_FIELD_KEYS.add(sectionSlugKey.toLowerCase());
      if (tpl.id === 'sexuality-profile' || tpl.content_flag === 'shadow') {
        SHADOW_FIELD_KEYS.add(field.id.toLowerCase());
      }
    }
  };

  for (const section of tpl.sections) {
    const secShadow = Boolean(tpl.content_flag === 'shadow' || section.content_flag === 'shadow');
    for (const field of section.fields) {
      pushField(section, null, field, secShadow || field.content_flag === 'shadow');
    }
    for (const sub of section.subsections ?? []) {
      const subShadow = secShadow || sub.content_flag === 'shadow';
      for (const field of sub.fields) {
        pushField(section, sub, field, subShadow || field.content_flag === 'shadow');
      }
    }
  }

  FIELDS_BY_TEMPLATE.set(tpl.id, tplFields);
  FIELD_LOOKUP_BY_TEMPLATE.set(tpl.id, tplLookup);
}

// Derive categories from tiny reference.json (zero touch of 1.5 MB templates.json at module load!)
for (const entry of CARD_TEMPLATE_REFERENCE.sig_table ?? []) {
  if (entry.category && !CATEGORY_SEEN.has(entry.category)) {
    CATEGORY_SEEN.add(entry.category);
    CATEGORY_LIST.push(entry.category);
  }
}
if (!CATEGORY_SEEN.has(ODIN_RUNE_TEMPLATE.category)) {
  CATEGORY_SEEN.add(ODIN_RUNE_TEMPLATE.category);
  CATEGORY_LIST.push(ODIN_RUNE_TEMPLATE.category);
}

const REF_TEMPLATE_IDS_BY_SIG = new Map<string, string[]>();
for (const entry of CARD_TEMPLATE_REFERENCE.sig_table ?? []) {
  if (!entry.sig || !entry.template_id) continue;
  const u = entry.sig.toUpperCase();
  const list = REF_TEMPLATE_IDS_BY_SIG.get(u) ?? [];
  if (!list.includes(entry.template_id.toLowerCase())) {
    list.push(entry.template_id.toLowerCase());
  }
  REF_TEMPLATE_IDS_BY_SIG.set(u, list);
}
const REF_COMPONENT_IDS_BY_PARENT = new Map<string, string[]>();
for (const entry of CARD_TEMPLATE_REFERENCE.components ?? []) {
  if (!entry.component_of || !entry.template_id) continue;
  const p = entry.component_of.toLowerCase();
  const list = REF_COMPONENT_IDS_BY_PARENT.get(p) ?? [];
  if (!list.includes(entry.template_id.toLowerCase())) {
    list.push(entry.template_id.toLowerCase());
  }
  REF_COMPONENT_IDS_BY_PARENT.set(p, list);
}

function ensureRuneTemplateIndexed(): void {
  if (runeTemplateIndexed) return;
  runeTemplateIndexed = true;
  registerTemplateInIndices(ODIN_RUNE_TEMPLATE, false);
}

function loadSliceById(id: string): LoreTemplateDef | undefined {
  const norm = String(id ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  if (cachedAllTemplates) {
    return cachedAllTemplates.find((t) => t.id.toLowerCase() === norm);
  }
  if (LAZY_LOADER) {
    const loaded = LAZY_LOADER.loadById(norm);
    if (loaded) LOADED_SLICE_IDS.add(loaded.id.toLowerCase());
    return loaded;
  }
  const found = EAGER_RAW_TEMPLATES?.find((t) => t.id.toLowerCase() === norm);
  if (found) LOADED_SLICE_IDS.add(found.id.toLowerCase());
  return found;
}

function ensureTemplateIndexed(templateId: string): LoreTemplateDef | undefined {
  const norm = String(templateId ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  if (norm === ODIN_RUNE_TEMPLATE.id) {
    ensureRuneTemplateIndexed();
    return TEMPLATE_BY_ID.get(norm);
  }
  if (INDEXED_TEMPLATE_IDS.has(norm)) {
    return TEMPLATE_BY_ID.get(norm);
  }
  const loaded = loadSliceById(norm);
  if (!loaded) return undefined;
  INDEXED_TEMPLATE_IDS.add(loaded.id.toLowerCase());
  registerTemplateInIndices(loaded, true);
  return loaded;
}

function ensureSigIndexed(sig: string): void {
  const upper = String(sig ?? '').trim().toUpperCase();
  if (!upper) return;
  if (upper === 'RUNE') {
    ensureRuneTemplateIndexed();
    return;
  }
  const refIds = REF_TEMPLATE_IDS_BY_SIG.get(upper);
  if (refIds && refIds.length > 0) {
    for (const id of refIds) {
      ensureTemplateIndexed(id);
    }
  }
  const legacyId = LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID[upper];
  if (legacyId) {
    const tpl = ensureTemplateIndexed(legacyId);
    if (tpl && !TEMPLATES_BY_SIG.has(upper)) {
      TEMPLATES_BY_SIG.set(upper, [tpl]);
    }
  }
  if (LAZY_LOADER && !refIds && !legacyId) {
    for (const m of LAZY_LOADER.manifest) {
      if (m.sig && m.sig.toUpperCase() === upper) {
        ensureTemplateIndexed(m.id);
      }
    }
  }
}

function ensureComponentsIndexed(parentTemplateId: string): void {
  const norm = String(parentTemplateId ?? '').trim().toLowerCase();
  const compIds = REF_COMPONENT_IDS_BY_PARENT.get(norm) ?? [];
  for (const cid of compIds) {
    ensureTemplateIndexed(cid);
  }
}

function ensureTemplateIndices(): void {
  if (allTemplatesIndexed) return;
  allTemplatesIndexed = true;
  const all = loadAllTemplatesCached();
  for (const tpl of all) {
    const idLow = tpl.id.toLowerCase();
    if (!INDEXED_TEMPLATE_IDS.has(idLow)) {
      INDEXED_TEMPLATE_IDS.add(idLow);
      registerTemplateInIndices(tpl, true);
    }
  }
  ensureRuneTemplateIndexed();

  for (const [legacySig, templateId] of Object.entries(LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID)) {
    const tpl = TEMPLATE_BY_ID.get(templateId);
    if (tpl && !TEMPLATES_BY_SIG.has(legacySig)) {
      TEMPLATES_BY_SIG.set(legacySig, [tpl]);
    }
  }
}

export const LORE_TEMPLATE_CATEGORIES: readonly string[] = CATEGORY_LIST;

export function getTemplateById(id: string): LoreTemplateDef | undefined {
  const norm = String(id ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  return ensureTemplateIndexed(norm);
}

export function getTemplatesForSig(sig: string): LoreTemplateDef[] {
  const upper = String(sig ?? '').trim().toUpperCase();
  if (!upper) return [];
  ensureSigIndexed(upper);
  return [...(TEMPLATES_BY_SIG.get(upper) ?? [])];
}

export function getDefaultTemplateIdForSig(sig: string): string | undefined {
  const upper = String(sig ?? '').trim().toUpperCase();
  if (!upper) return undefined;
  if (upper === 'RUNE') return ODIN_RUNE_TEMPLATE.id;
  if (LAZY_LOADER && !cachedAllTemplates) {
    const matches = LAZY_LOADER.manifest.filter((m) => m.sig?.toUpperCase() === upper);
    if (matches.length > 0) {
      return (matches.find((m) => Boolean(m.supersedes)) ?? matches[0]).id;
    }
    const legacyId = LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID[upper];
    if (legacyId) return legacyId;
  }
  const refIds = REF_TEMPLATE_IDS_BY_SIG.get(upper);
  if (refIds && refIds.length > 0) return refIds[0];
  return LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID[upper];
}

export function getDefaultTemplateForSig(sig: string): LoreTemplateDef | undefined {
  const list = getTemplatesForSig(sig);
  if (list.length === 0) return undefined;
  return list.find((t) => Boolean(t.supersedes)) ?? list[0];
}

export function getLatestTemplateForSig(sig: string): LoreTemplateDef | undefined {
  const list = getTemplatesForSig(sig);
  if (list.length === 0) return undefined;
  const superseding = list.find((t) => Boolean(t.supersedes));
  return superseding ?? getDefaultTemplateForSig(sig);
}

export function listTemplates(filter: LoreTemplateListFilter = {}): LoreTemplateDef[] {
  const includeComponents = filter.includeComponents ?? true;
  const includeShadow = filter.includeShadow ?? false;
  const catNorm = filter.category?.trim().toLowerCase();
  const sigNorm = filter.sig?.trim().toUpperCase();
  const domainNorm = filter.domain?.trim().toLowerCase();
  const qNorm = filter.query?.trim().toLowerCase();

  if (LAZY_LOADER && !cachedAllTemplates) {
    const matchingIds = LAZY_LOADER.manifest
      .filter((m) => {
        if (!includeShadow && m.content_flag === 'shadow') return false;
        if (!includeComponents && m.kind === 'component') return false;
        if (filter.kind && (m.kind ?? 'template') !== filter.kind) return false;
        if (catNorm && m.category.toLowerCase() !== catNorm) return false;
        if (sigNorm) {
          const legacyId = LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID[sigNorm];
          const matchesSig = m.sig?.toUpperCase() === sigNorm || (legacyId !== undefined && m.id === legacyId);
          if (!matchesSig) return false;
        }
        if (domainNorm && !m.domains.some((d) => d.toLowerCase() === domainNorm)) return false;
        if (qNorm) {
          const hay = `${m.id} ${m.title} ${m.sig ?? ''} ${m.category} ${m.purpose ?? ''}`.toLowerCase();
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      })
      .map((m) => m.id);
    const results: LoreTemplateDef[] = [];
    for (const id of matchingIds) {
      const tpl = ensureTemplateIndexed(id);
      if (tpl) results.push(tpl);
    }
    return results;
  }

  return loadAllTemplatesCached().filter((tpl) => {
    if (!includeShadow && tpl.content_flag === 'shadow') return false;
    if (!includeComponents && tpl.kind === 'component') return false;
    if (filter.kind && (tpl.kind ?? 'template') !== filter.kind) return false;
    if (catNorm && tpl.category.toLowerCase() !== catNorm) return false;
    if (sigNorm) {
      const legacyId = LEGACY_COMPONENT_SIG_TO_TEMPLATE_ID[sigNorm];
      const matchesSig = tpl.sig?.toUpperCase() === sigNorm || (legacyId !== undefined && tpl.id === legacyId);
      if (!matchesSig) return false;
    }
    if (domainNorm && !tpl.domains.some((d) => d.toLowerCase() === domainNorm)) return false;
    if (qNorm) {
      const hay = `${tpl.id} ${tpl.title} ${tpl.sig ?? ''} ${tpl.category} ${tpl.purpose}`.toLowerCase();
      if (!hay.includes(qNorm)) return false;
    }
    return true;
  });
}

export function getComponentTemplatesFor(
  parentTemplateId: string,
  options: { includeShadow?: boolean } = {},
): LoreTemplateDef[] {
  const norm = String(parentTemplateId ?? '').trim().toLowerCase();
  ensureComponentsIndexed(norm);
  const list = COMPONENT_TEMPLATES_BY_PARENT.get(norm) ?? [];
  if (options.includeShadow) return [...list];
  return list.filter((t) => t.content_flag !== 'shadow');
}

export function getTemplateFieldByPath(fieldPath: string): LoreIndexedField | undefined {
  const norm = String(fieldPath ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  const cached = FIELD_BY_PATH.get(norm);
  if (cached) return cached;
  const dotIdx = norm.indexOf('.');
  if (dotIdx > 0) {
    ensureTemplateIndexed(norm.slice(0, dotIdx));
    const afterSlice = FIELD_BY_PATH.get(norm);
    if (afterSlice) return afterSlice;
  }
  ensureTemplateIndices();
  return FIELD_BY_PATH.get(norm);
}

export function getTotalTemplateFieldCount(): number {
  ensureTemplateIndices();
  return FIELD_BY_PATH.size;
}

export function listTemplateFields(
  templateId: string,
  options: { includeShadow?: boolean } = {},
): LoreIndexedField[] {
  const norm = String(templateId ?? '').trim().toLowerCase();
  ensureTemplateIndexed(norm);
  const all = FIELDS_BY_TEMPLATE.get(norm) ?? [];
  if (options.includeShadow) return [...all];
  return all.filter((f) => !f.shadow);
}

export function resolveTemplateField(
  sigOrTemplateId: string,
  fieldKeyOrPath: string,
): LoreIndexedField | undefined {
  const rawQuery = String(fieldKeyOrPath ?? '').trim().toLowerCase();
  if (!rawQuery) return undefined;

  const byPathCached = FIELD_BY_PATH.get(rawQuery);
  if (byPathCached) return byPathCached;

  const owner = String(sigOrTemplateId ?? '').trim();
  const tpl = getTemplateById(owner) ?? getDefaultTemplateForSig(owner);
  const candidatesToTry = [rawQuery, rawQuery.replace(/^[a-z]{3}_/, '')];

  if (tpl) {
    const tplMap = FIELD_LOOKUP_BY_TEMPLATE.get(tpl.id);
    if (tplMap) {
      for (const cand of candidatesToTry) {
        const hit = tplMap.get(cand);
        if (hit) return hit;
      }
    }
    if (tpl.sig) {
      const sigMap = FIELD_LOOKUP_BY_SIG.get(tpl.sig.toUpperCase());
      if (sigMap) {
        for (const cand of candidatesToTry) {
          const hit = sigMap.get(cand);
          if (hit) return hit;
        }
      }
    }
  }

  const upperSig = owner.toUpperCase();
  ensureSigIndexed(upperSig);
  const sigMap = FIELD_LOOKUP_BY_SIG.get(upperSig);
  if (sigMap) {
    for (const cand of candidatesToTry) {
      const hit = sigMap.get(cand);
      if (hit) return hit;
    }
  }

  if (rawQuery.includes('.')) {
    const dotIdx = rawQuery.indexOf('.');
    ensureTemplateIndexed(rawQuery.slice(0, dotIdx));
    const afterSlice = FIELD_BY_PATH.get(rawQuery);
    if (afterSlice) return afterSlice;
  }

  return undefined;
}

export function isShadowTemplate(templateIdOrSig: string): boolean {
  const raw = String(templateIdOrSig ?? '').trim();
  if (!raw) return false;
  if (raw.toUpperCase() === 'SEX') return true;
  ensureTemplateIndexed(raw);
  return SHADOW_TEMPLATE_IDS.has(raw.toLowerCase());
}

export function isShadowTemplateFieldKey(pathOrKey: string): boolean {
  const norm = String(pathOrKey ?? '').trim().toLowerCase();
  if (!norm) return false;
  if (SHADOW_FIELD_KEYS.has(norm)) return true;
  ensureTemplateIndexed('sexuality-profile');
  if (SHADOW_FIELD_KEYS.has(norm)) return true;
  if (norm.includes('.')) {
    ensureTemplateIndexed(norm.slice(0, norm.indexOf('.')));
    if (SHADOW_FIELD_KEYS.has(norm)) return true;
  }
  ensureTemplateIndices();
  return SHADOW_FIELD_KEYS.has(norm);
}

export function getTemplateFieldLinksTo(sigOrTemplateId: string, fieldKeyOrPath: string): string[] {
  const hit = resolveTemplateField(sigOrTemplateId, fieldKeyOrPath);
  return hit?.field.links_to ? [...hit.field.links_to] : [];
}

export function getTemplateFieldQuestions(sigOrTemplateId: string, fieldKeyOrPath: string): string[] {
  const hit = resolveTemplateField(sigOrTemplateId, fieldKeyOrPath);
  return hit?.field.questions ? [...hit.field.questions] : [];
}

function cloneMetaEntry(meta: CoreFieldMeta): CoreFieldMeta {
  return {
    ...meta,
    ...(meta.linksTo ? { linksTo: [...meta.linksTo] } : {}),
  };
}

export function buildTemplateFieldMetaPatch(
  sigOrTemplateId: string,
  fields: Record<string, unknown>,
  existingMeta?: Record<string, CoreFieldMeta>,
): Record<string, CoreFieldMeta> | undefined {
  const out: Record<string, CoreFieldMeta> = {};
  let hasAny = false;

  if (existingMeta) {
    for (const [k, v] of Object.entries(existingMeta)) {
      if (v && typeof v === 'object') {
        out[k] = cloneMetaEntry(v);
        hasAny = true;
      }
    }
  }

  for (const key of Object.keys(fields)) {
    const resolved = resolveTemplateField(sigOrTemplateId, key);
    if (!resolved) continue;
    const prev = Object.prototype.hasOwnProperty.call(out, key) ? out[key] : undefined;
    const linksTo = prev?.linksTo ?? resolved.field.links_to;
    const nextEntry: CoreFieldMeta = {
      ...(prev ?? {}),
      templatePath: prev?.templatePath ?? resolved.path,
      fieldType: prev?.fieldType ?? resolved.field.type,
      ...(linksTo && linksTo.length > 0 ? { linksTo: [...linksTo] } : {}),
      ...(resolved.shadow
        ? {
            shadow: prev?.shadow ?? true,
            visibility: prev?.visibility ?? 'hidden',
          }
        : {}),
    };
    out[key] = nextEntry;
    hasAny = true;
  }

  return hasAny ? out : undefined;
}

function extractTbdInfo(value: unknown): { isTbd: boolean; question?: string } {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const rec = value as { kind?: unknown; question?: unknown };
    if (rec.kind === 'tbd') {
      return {
        isTbd: true,
        ...(typeof rec.question === 'string' && rec.question.trim() ? { question: rec.question.trim() } : {}),
      };
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = /^\[(?:TBD|To Be Determined)(?::\s*([^\]]*))?\]\.?$/i.exec(trimmed);
    if (match) {
      return {
        isTbd: true,
        ...(match[1]?.trim() ? { question: match[1].trim() } : {}),
      };
    }
    if (/^TBD$/i.test(trimmed)) {
      return { isTbd: true };
    }
  }
  return { isTbd: false };
}

function matchesFieldType(expectedType: LoreTemplateFieldType, value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  switch (expectedType) {
    case 'number':
      if (typeof value === 'number') return Number.isFinite(value);
      if (typeof value === 'string') return /^-?\d+(?:[_,]?\d+)*(?:\.\d+)?$/.test(value.trim());
      return false;
    case 'list':
      return Array.isArray(value) || typeof value === 'string';
    case 'link':
      return Array.isArray(value) || typeof value === 'string';
    case 'checklist':
      return typeof value === 'boolean' || Array.isArray(value) || typeof value === 'string';
    case 'text':
      return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  }
}

export function validateCardFieldsAgainstTemplate(
  card: { sig?: string; type?: string; templateId?: string | null; fields?: Record<string, unknown> },
  options: { shadowEnabled?: boolean } = {},
): TemplateFieldValidationReport {
  const sig = String(card.sig || card.type || 'CHA').trim().toUpperCase();
  const explicitId = typeof card.templateId === 'string' && card.templateId.trim() ? card.templateId.trim() : undefined;
  const tpl = (explicitId ? getTemplateById(explicitId) : undefined) ?? getDefaultTemplateForSig(sig);
  const templateId = tpl?.id ?? explicitId ?? null;
  const shadowAllowed = options.shadowEnabled ?? true;

  const resolvedPaths: Record<string, string> = {};
  const expectedLinkSet = new Set<string>();
  const issues: TemplateFieldValidationIssue[] = [];
  const tbdQuestions: Array<{ field: string; path?: string; question?: string }> = [];

  if (!shadowAllowed && isShadowTemplate(templateId ?? sig)) {
    issues.push({
      field: '*',
      code: 'LS3136',
      severity: 'error',
      message: `LS3136: World has not opted in to Shadow template "${templateId ?? sig}"`,
    });
  }

  for (const [key, value] of Object.entries(card.fields ?? {})) {
    const resolved = resolveTemplateField(templateId ?? sig, key);
    if (resolved) {
      resolvedPaths[key] = resolved.path;
      for (const target of resolved.field.links_to ?? []) {
        expectedLinkSet.add(target);
      }
    }

    const isShadow = resolved ? resolved.shadow : isShadowTemplateFieldKey(key);
    if (!shadowAllowed && isShadow) {
      issues.push({
        field: key,
        ...(resolved ? { path: resolved.path } : {}),
        code: 'LS3136',
        severity: 'error',
        message: `LS3136: Shadow field "${key}" blocked while world shadowEnabled is false`,
      });
    }

    const tbd = extractTbdInfo(value);
    if (tbd.isTbd) {
      const q = tbd.question ?? resolved?.field.questions?.[0];
      tbdQuestions.push({
        field: key,
        ...(resolved ? { path: resolved.path } : {}),
        ...(q ? { question: q } : {}),
      });
      issues.push({
        field: key,
        ...(resolved ? { path: resolved.path, expectedType: resolved.field.type } : {}),
        code: 'LS1602',
        severity: 'info',
        message: `LS1602: Field "${key}" holds unresolved [TBD]${q ? ` (${q})` : ''}`,
      });
      continue;
    }

    if (resolved && !matchesFieldType(resolved.field.type, value)) {
      issues.push({
        field: key,
        path: resolved.path,
        expectedType: resolved.field.type,
        code: 'TEMPLATE_TYPE_MISMATCH',
        severity: 'warning',
        message: `Field "${key}" (${resolved.path}) expects type "${resolved.field.type}"`,
      });
    }
  }

  return {
    templateId,
    sig,
    valid: !issues.some((i) => i.severity === 'error' || i.severity === 'warning'),
    resolvedPaths,
    expectedLinkTargets: Array.from(expectedLinkSet).sort(),
    issues,
    tbdQuestions,
  };
}

export function extractEntryFlags(textOrFields: string | Record<string, unknown>): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const hay =
    typeof textOrFields === 'string'
      ? textOrFields.toUpperCase()
      : Object.values(textOrFields ?? {})
          .map((v) => (typeof v === 'string' ? v : ''))
          .join('\n')
          .toUpperCase();
  if (!hay) return found;
  for (const flag of LORE_ENTRY_FLAGS) {
    const upperFlag = flag.toUpperCase();
    if (hay.includes(upperFlag) && !seen.has(upperFlag)) {
      seen.add(upperFlag);
      found.push(flag);
    }
  }
  return found;
}

export interface TemplateLinkValidationResult {
  field?: string;
  targetNuid: string;
  targetSig: string;
  expectedSigs: string[];
  ok: boolean;
  warning?: string;
}

export function validateCardLinksAgainstTemplate(
  card: { sig?: string; templateId?: string | null; fields?: Record<string, unknown> },
  linkedTargets: ReadonlyArray<{ targetNuid: string; targetSig: string; fieldKey?: string }>,
): TemplateLinkValidationResult[] {
  const sig = String(card.sig || 'CPT').trim().toUpperCase();
  const explicitId = typeof card.templateId === 'string' && card.templateId.trim() ? card.templateId.trim() : undefined;
  const tpl = (explicitId ? getTemplateById(explicitId) : undefined) ?? getDefaultTemplateForSig(sig);
  const owner = tpl?.id ?? sig;

  const normalizeExpectedSig = (rawTarget: string): string => {
    const targetTpl = getTemplateById(rawTarget);
    if (targetTpl?.sig) return targetTpl.sig.toUpperCase();
    return String(rawTarget ?? '').trim().toUpperCase();
  };

  const report = validateCardFieldsAgainstTemplate(card);
  const defaultExpectedSigs = Array.from(
    new Set(report.expectedLinkTargets.map(normalizeExpectedSig).filter(Boolean)),
  );

  const results: TemplateLinkValidationResult[] = [];
  for (const item of linkedTargets) {
    const actualSig = String(item.targetSig || '').trim().toUpperCase();
    let expectedSigs = defaultExpectedSigs;
    if (item.fieldKey) {
      const perField = getTemplateFieldLinksTo(owner, item.fieldKey).map(normalizeExpectedSig).filter(Boolean);
      if (perField.length > 0) expectedSigs = Array.from(new Set(perField));
    }
    const ok = expectedSigs.length === 0 || !actualSig || expectedSigs.includes(actualSig);
    results.push({
      ...(item.fieldKey ? { field: item.fieldKey } : {}),
      targetNuid: item.targetNuid,
      targetSig: actualSig,
      expectedSigs,
      ok,
      ...(!ok
        ? {
            warning: `Target "${item.targetNuid}" (${actualSig}) does not match template links_to [${expectedSigs.join(', ')}].`,
          }
        : {}),
    });
  }
  return results;
}

const LEGACY_TABLETOP_QUESTION_RE =
  /(?:originating culture|place of manufacture|overall physique|slender;\s*robust|emigrated after a factory closure|magic system|armor class|hit points|loot|quest)/i;

/**
 * Detects legacy TTRPG-specific template prompts so domain-general knowledge workflows can replace them.
 */
export function isLegacyTabletopQuestionText(text: string): boolean {
  return LEGACY_TABLETOP_QUESTION_RE.test(String(text ?? ''));
}

/**
 * Emits a clean domain-general knowledge gap question tailored to the entity SIG and title.
 */
export function getDomainGeneralGapQuestion(
  sig: string,
  cardTitle: string,
  fieldKey?: string,
): string {
  const cleanSig = String(sig ?? 'CPT').trim().toUpperCase();
  const title = String(cardTitle ?? 'this entity').trim() || 'this entity';
  if (cleanSig === 'ITM' || cleanSig === 'SUB') {
    return `What is the composition, primary function, and mechanism of "${title}"?`;
  }
  if (cleanSig === 'PHY' || cleanSig === 'STR') {
    return `What is the structural organization, location, and primary role of "${title}"?`;
  }
  if (cleanSig === 'BIO' || cleanSig === 'PRC') {
    return `What triggers "${title}", what are its key stages, and what are its outcomes?`;
  }
  if (cleanSig === 'CND') {
    return `What are the causes, observable indicators, and effects of "${title}"?`;
  }
  if (cleanSig === 'TEC' || cleanSig === 'MOD' || cleanSig === 'SYS') {
    return `What are the core components, interfaces, and operating constraints of "${title}"?`;
  }
  if (cleanSig === 'PER' || cleanSig === 'ORG') {
    return `What is "${title}"'s primary role, domain contribution, and key relationships?`;
  }
  return `What is the definition, scope, and key relationships of "${title}"${fieldKey ? ` (field: ${fieldKey})` : ''}?`;
}
