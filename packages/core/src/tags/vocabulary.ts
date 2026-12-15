// @target: /packages/core/src/tags/vocabulary.ts [new file] | @lang: typescript | @theory: Data-Oriented Design, Ontology Resolution & Single Source of Truth
// @intent: Unifies legacy catalog tags, supplemental bridge tags, RSP story elements, behavioral tags, and custom user overrides into a single deterministic Tag Vocabulary resolver behind a persistence port.

import { CORE_TAG_CATALOG, registerCustomTags, type TagDefinition } from './tagRegistry';
import { compareCodeUnit } from '../kernel/fixedMath';
import { FANTASY_TAG_LIBRARY } from './fantasyTagLibrary';
import { RSP_ELEMENTS, registerRSPElements } from '../sim/rsp/elementCatalog';
import { type RSPElementDef } from '../sim/rsp/types';
import { DEFAULT_BEHAVIORAL_TAGS } from './behavioralTags';
import { registerVocabularyCollisionRules, type TagCollisionRule } from './tagCollision';
import {
  type TagSpec,
  type StoryTagSpec,
  type LogicTagSpec,
  type WorldTagSpec,
  type TagCompletenessTier,
  type TagFamily,
  TagSpecSchema,
  normalizeTagRef,
} from './tagSpec';
import {
  SUPPLEMENTAL_BRIDGE_TAGS,
  buildStoryTagSpec,
  buildLogicTagSpec,
  synthesizeTagSpecForCatalogEntry,
} from './recipes';

const VOCABULARY_MAP: Map<string, TagSpec> = new Map();
const ALIAS_TO_KEY: Map<string, string> = new Map();
const CUSTOM_OVERRIDE_KEYS: Set<string> = new Set();

export interface TagVocabularyPersistencePort {
  loadCustomSpecs: () => unknown[];
  saveCustomSpecs: (specs: TagSpec[]) => void;
}

let inMemoryCustomSpecs: TagSpec[] = [];

let activeVocabularyPort: TagVocabularyPersistencePort = {
  loadCustomSpecs: () => inMemoryCustomSpecs,
  saveCustomSpecs: (specs) => {
    inMemoryCustomSpecs = [...specs];
  },
};

let isInitialized = false;

export function configureTagVocabularyPort(port: TagVocabularyPersistencePort): void {
  activeVocabularyPort = port;
  if (isInitialized) {
    loadPersistedCustomSpecs();
    syncVocabularyToEngines();
  }
}

export function initializeTagVocabulary(): void {
  if (isInitialized) return;
  isInitialized = true;

  const fantasyNames = new Set(FANTASY_TAG_LIBRARY.map((f) => normalizeTagRef(f.name)));
  const rspByKey = new Map<string, RSPElementDef>();
  for (const elem of RSP_ELEMENTS) {
    rspByKey.set(normalizeTagRef(elem.tag), elem);
    rspByKey.set(normalizeTagRef(elem.name), elem);
  }

  const behavioralByKey = new Map(
    DEFAULT_BEHAVIORAL_TAGS.map((b) => [normalizeTagRef(b.name), b]),
  );

  const supplementalCatalogDefs: TagDefinition[] = SUPPLEMENTAL_BRIDGE_TAGS.map((s) => ({
    name: s.name,
    category: s.category,
    section: s.section,
    subCategory: s.category,
    description: s.description,
    aliases: s.aliases,
  }));
  registerCustomTags(supplementalCatalogDefs);

  const behavioralCatalogDefs: TagDefinition[] = DEFAULT_BEHAVIORAL_TAGS.map((b) => ({
    name: b.name.charAt(0).toUpperCase() + b.name.slice(1),
    category: b.category,
    section:
      b.category === 'combat' ? 'Offense' : b.category === 'psychology' ? 'Psychology' : 'Action',
    subCategory: b.label,
    description: b.description,
  }));
  registerCustomTags(behavioralCatalogDefs);

  for (const entry of CORE_TAG_CATALOG) {
    const key = normalizeTagRef(entry.name);
    if (!key) continue;

    const ruleset = fantasyNames.has(key)
      ? 'fantasy'
      : key === 'emp' || key === 'cyberware' || key === 'ion'
        ? 'scifi'
        : 'universal';

    const existingRsp = rspByKey.get(key);
    const existingBeh = behavioralByKey.get(key);

    let spec: TagSpec;

    if (existingRsp) {
      spec = buildStoryTagSpec({
        key,
        name: entry.name,
        category: entry.category,
        section: entry.section || entry.category,
        subCategory: entry.subCategory,
        description: entry.description,
        aliases: entry.aliases,
        ruleset,
        existingRsp: {
          family: existingRsp.family,
          volatility: existingRsp.defaultVolatility,
          binding: existingRsp.defaultBinding,
          valence: existingRsp.valence,
          polarity: existingRsp.polarity,
          activationEnergy: existingRsp.activationEnergy,
          catalysts: existingRsp.catalysts,
          inhibitors: existingRsp.inhibitors,
          counterparts: existingRsp.counterparts,
          sensory: existingRsp.sensoryDescriptors,
        },
      });
    } else if (existingBeh) {
      spec = buildLogicTagSpec({
        key,
        name: entry.name,
        category: entry.category,
        section: entry.section || 'Action',
        subCategory: existingBeh.label,
        color: existingBeh.color,
        description: existingBeh.description || entry.description,
        aliases: entry.aliases,
        conflicts: entry.conflicts,
        requires: entry.requires,
        ruleset,
        behaviorLoreScript: existingBeh.logicSnippet,
        aiModifiers: existingBeh.aiModifiers,
      });
    } else {
      spec = synthesizeTagSpecForCatalogEntry({
        name: entry.name,
        category: entry.category,
        section: entry.section || entry.category,
        subCategory: entry.subCategory,
        description: entry.description,
        aliases: entry.aliases,
        conflicts: entry.conflicts,
        requires: entry.requires,
        ruleset,
      });
    }

    entry.description = spec.description;
    if (!entry.conflicts || entry.conflicts.length === 0) {
      entry.conflicts = spec.relations.conflicts;
    }
    if (!entry.requires || entry.requires.length === 0) {
      entry.requires = spec.relations.requires;
    }
    if (
      spec.family === 'world' &&
      spec.world?.statModifiers &&
      (!entry.defaultModifiers || entry.defaultModifiers.length === 0)
    ) {
      entry.defaultModifiers = spec.world.statModifiers.map((m) => ({
        stat: m.stat ?? 'stat',
        operation: m.operation ?? 'add',
        value: m.value ?? 0,
      }));
    }

    VOCABULARY_MAP.set(key, spec);
    ALIAS_TO_KEY.set(key, key);
    for (const alias of spec.relations.aliases) {
      ALIAS_TO_KEY.set(normalizeTagRef(alias), key);
    }
  }

  for (const elem of RSP_ELEMENTS) {
    const key = normalizeTagRef(elem.tag);
    if (!VOCABULARY_MAP.has(key)) {
      const spec = buildStoryTagSpec({
        key,
        name: elem.name,
        category: elem.domain,
        section: 'Narrative',
        description: elem.sensoryDescriptors.join('; '),
        existingRsp: {
          family: elem.family,
          volatility: elem.defaultVolatility,
          binding: elem.defaultBinding,
          valence: elem.valence,
          polarity: elem.polarity,
          activationEnergy: elem.activationEnergy,
          catalysts: elem.catalysts,
          inhibitors: elem.inhibitors,
          counterparts: elem.counterparts,
          sensory: elem.sensoryDescriptors,
        },
      });
      VOCABULARY_MAP.set(key, spec);
      ALIAS_TO_KEY.set(key, key);
      registerCustomTags([
        {
          name: elem.name,
          category: elem.domain,
          section: 'Narrative',
          subCategory: elem.domain,
          description: spec.description,
        },
      ]);
    }
  }

  loadPersistedCustomSpecs();
  syncVocabularyToEngines();
}

function syncVocabularyToEngines(): void {
  const rspToRegister: RSPElementDef[] = [];
  const collisionsToRegister: TagCollisionRule[] = [];

  for (const spec of VOCABULARY_MAP.values()) {
    const isFunctionalOrVerified =
      spec.provenance.tier === 'functional' || spec.provenance.tier === 'verified';
    if (!isFunctionalOrVerified) continue;

    if (spec.family === 'story' && spec.rsp) {
      rspToRegister.push({
        id: `elem-${spec.key}`,
        tag: `#${spec.name}`,
        name: spec.name,
        domain: spec.domain,
        family: spec.rsp.family,
        defaultVolatility: spec.rsp.volatility,
        defaultBinding: spec.rsp.binding,
        valence: spec.rsp.valence,
        polarity: spec.rsp.polarity,
        activationEnergy: spec.rsp.activationEnergy,
        catalysts: spec.rsp.catalysts.map((c) => `#${c}`),
        inhibitors: spec.rsp.inhibitors.map((i) => `#${i}`),
        counterparts: spec.rsp.counterparts.map((c) => `#${c}`),
        sensoryDescriptors: spec.rsp.sensory,
      });
    } else if (spec.family === 'logic' && spec.logic?.collision) {
      for (const col of spec.logic.collision) {
        collisionsToRegister.push({
          id: col.id,
          sourceTag: col.sourceTag,
          targetTag: col.targetTag,
          effect: col.effect,
          params: col.params,
          description: col.description,
        });
      }
    }
  }

  registerRSPElements(rspToRegister);
  registerVocabularyCollisionRules(collisionsToRegister);
}

function loadPersistedCustomSpecs(): void {
  try {
    const rawItems = activeVocabularyPort.loadCustomSpecs();
    if (!Array.isArray(rawItems)) return;
    for (const item of rawItems) {
      const checked = TagSpecSchema.safeParse(item);
      if (checked.success) {
        VOCABULARY_MAP.set(checked.data.key, checked.data);
        ALIAS_TO_KEY.set(checked.data.key, checked.data.key);
        CUSTOM_OVERRIDE_KEYS.add(checked.data.key);
      }
    }
  } catch {
    // Ignore malformed custom specs from storage adapter
  }
}

function savePersistedCustomSpecs(): void {
  try {
    const customSpecs: TagSpec[] = [];
    for (const key of CUSTOM_OVERRIDE_KEYS) {
      const spec = VOCABULARY_MAP.get(key);
      if (spec) customSpecs.push(spec);
    }
    activeVocabularyPort.saveCustomSpecs(customSpecs);
  } catch {
    // Ignore persistence errors from storage adapter
  }
}

export function getTagSpec(nameOrAlias: string): TagSpec | undefined {
  initializeTagVocabulary();
  if (!nameOrAlias) return undefined;
  const norm = normalizeTagRef(nameOrAlias);
  const canonicalKey = ALIAS_TO_KEY.get(norm) ?? norm;
  return VOCABULARY_MAP.get(canonicalKey);
}

export function getAllTagSpecs(): TagSpec[] {
  initializeTagVocabulary();
  return Array.from(VOCABULARY_MAP.values()).sort((a, b) => compareCodeUnit(a.key, b.key));
}

export function getTagTier(nameOrAlias: string): TagCompletenessTier {
  const spec = getTagSpec(nameOrAlias);
  return spec?.provenance.tier ?? 'named';
}

export function upsertCustomTagSpec(rawSpec: TagSpec): TagSpec {
  initializeTagVocabulary();
  const validated = TagSpecSchema.parse(rawSpec);
  VOCABULARY_MAP.set(validated.key, validated);
  ALIAS_TO_KEY.set(validated.key, validated.key);
  for (const alias of validated.relations.aliases) {
    ALIAS_TO_KEY.set(normalizeTagRef(alias), validated.key);
  }
  CUSTOM_OVERRIDE_KEYS.add(validated.key);

  registerCustomTags([
    {
      name: validated.name,
      category: validated.category,
      section: validated.section,
      subCategory: validated.subCategory,
      description: validated.description,
      aliases: validated.relations.aliases,
      conflicts: validated.relations.conflicts,
      requires: validated.relations.requires,
    },
  ]);

  syncVocabularyToEngines();
  savePersistedCustomSpecs();
  return validated;
}

export function setTagReviewTier(
  nameOrAlias: string,
  tier: TagCompletenessTier,
  reviewedAt = '1970-01-01T00:00:00.000Z',
): TagSpec | undefined {
  const existing = getTagSpec(nameOrAlias);
  if (!existing) return undefined;
  const updated: TagSpec = {
    ...existing,
    provenance: {
      ...existing.provenance,
      tier,
      source: tier === 'verified' ? 'human' : existing.provenance.source,
      reviewedAt: tier === 'verified' ? reviewedAt : existing.provenance.reviewedAt,
    },
  };
  return upsertCustomTagSpec(updated);
}

export interface VocabularySummaryReport {
  totalTags: number;
  byFamily: Record<TagFamily, { total: number; functionalOrVerified: number; verified: number }>;
  byTier: Record<TagCompletenessTier, number>;
  byRuleset: Record<string, number>;
  brokenReferenceCount: number;
  brokenReferences: string[];
  genericDescriptionCount: number;
}

export function auditTagVocabulary(): VocabularySummaryReport {
  initializeTagVocabulary();
  const specs = getAllTagSpecs();

  const byFamily: Record<
    TagFamily,
    { total: number; functionalOrVerified: number; verified: number }
  > = {
    story: { total: 0, functionalOrVerified: 0, verified: 0 },
    logic: { total: 0, functionalOrVerified: 0, verified: 0 },
    world: { total: 0, functionalOrVerified: 0, verified: 0 },
  };

  const byTier: Record<TagCompletenessTier, number> = {
    named: 0,
    related: 0,
    functional: 0,
    verified: 0,
  };

  const byRuleset: Record<string, number> = {
    universal: 0,
    fantasy: 0,
    scifi: 0,
    custom: 0,
  };

  const brokenReferences: string[] = [];
  const genericDescriptionCount = 0;

  for (const spec of specs) {
    byFamily[spec.family].total++;
    if (spec.provenance.tier === 'functional' || spec.provenance.tier === 'verified') {
      byFamily[spec.family].functionalOrVerified++;
    }
    if (spec.provenance.tier === 'verified') {
      byFamily[spec.family].verified++;
    }
    byTier[spec.provenance.tier]++;
    byRuleset[spec.provenance.ruleset] = (byRuleset[spec.provenance.ruleset] || 0) + 1;

    const checkRef = (ref: string, label: string) => {
      if (!getTagSpec(ref)) {
        brokenReferences.push(`${spec.key}.${label} -> ${ref}`);
      }
    };

    for (const r of spec.relations.conflicts) checkRef(r, 'conflicts');
    for (const r of spec.relations.requires) checkRef(r, 'requires');
    for (const r of spec.relations.implies) checkRef(r, 'implies');
    for (const r of spec.relations.opposes) checkRef(r, 'opposes');
    for (const r of spec.relations.amplifies) checkRef(r, 'amplifies');

    if (spec.family === 'story' && spec.rsp) {
      for (const r of spec.rsp.catalysts) checkRef(r, 'rsp.catalysts');
      for (const r of spec.rsp.inhibitors) checkRef(r, 'rsp.inhibitors');
      for (const r of spec.rsp.counterparts) checkRef(r, 'rsp.counterparts');
    }
  }

  return {
    totalTags: specs.length,
    byFamily,
    byTier,
    byRuleset,
    brokenReferenceCount: brokenReferences.length,
    brokenReferences,
    genericDescriptionCount,
  };
}

export type { TagSpec, StoryTagSpec, LogicTagSpec, WorldTagSpec, TagCompletenessTier, TagFamily };
