// @target: /packages/core/src/tags/tagRegistry.ts [new file] | @lang: typescript | @theory: Data-Oriented Design & Universal Ontology
// @intent: Unify the 2,500+ master tag corpus with the core ECS tag catalog for holistic entity composition.

import { TAG_ENCYCLOPEDIA, type SystemTagDef, lookupTag } from './tagEncyclopedia';
import { MASTER_TAG_LIBRARY, lookupMasterTag, searchMasterTags } from './masterTagLibrary';

export interface TagDefinition {
  name: string;
  category: string;
  section?: string;
  subCategory?: string;
  description: string;
  bitIndex?: number;
  aliases?: string[];
  conflicts?: string[];
  requires?: string[];
  defaultModifiers?: {
    stat: string;
    operation: 'add' | 'multiply' | 'set';
    value: number;
  }[];
}

function buildUnifiedCatalog(): TagDefinition[] {
  const catalog: TagDefinition[] = [];
  const seen = new Set<string>();
  let bitCounter = 0;

  for (const sTag of TAG_ENCYCLOPEDIA) {
    seen.add(sTag.name.toLowerCase());
    catalog.push({
      name: sTag.name,
      category: sTag.section,
      section: sTag.section,
      subCategory: sTag.subCategory,
      description: sTag.description,
      aliases: sTag.aliases,
      conflicts: sTag.conflicts,
      requires: sTag.requires,
      bitIndex: bitCounter < 64 ? bitCounter++ : undefined,
      defaultModifiers: sTag.statModifiers?.map((m) => ({
        stat: m.stat,
        operation: m.op,
        value: m.value,
      })),
    });
  }

  for (const mTag of MASTER_TAG_LIBRARY) {
    const lower = mTag.name.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      catalog.push({
        name: mTag.name,
        category: mTag.category,
        section: mTag.section,
        subCategory: mTag.category,
        description: mTag.description,
      });
    }
  }

  return catalog;
}

export const CORE_TAG_CATALOG: TagDefinition[] = buildUnifiedCatalog();

export const TAG_CATALOG_MAP: Map<string, TagDefinition> = new Map();

for (const tag of CORE_TAG_CATALOG) {
  TAG_CATALOG_MAP.set(tag.name.toLowerCase(), tag);
  if (tag.aliases) {
    for (const alias of tag.aliases) {
      TAG_CATALOG_MAP.set(alias.toLowerCase(), tag);
    }
  }
}

export function searchTags(query: string, section?: string): TagDefinition[] {
  const q = query.trim().toLowerCase();
  return CORE_TAG_CATALOG.filter((t) => {
    if (section && section !== 'All' && t.section !== section) {
      return false;
    }
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.subCategory?.toLowerCase().includes(q) ||
      (t.aliases && t.aliases.some((a) => a.toLowerCase().includes(q)))
    );
  });
}

export function computeTagBitmasks(tags: Iterable<string>): { maskLow: number; maskHigh: number } {
  let maskLow = 0;
  let maskHigh = 0;

  for (const rawTag of tags) {
    const clean = rawTag.trim().toLowerCase();
    const def = TAG_CATALOG_MAP.get(clean);
    if (def && typeof def.bitIndex === 'number') {
      const idx = def.bitIndex;
      if (idx < 32) {
        maskLow |= 1 << idx;
      } else if (idx < 64) {
        maskHigh |= 1 << (idx - 32);
      }
    }
  }

  return { maskLow, maskHigh };
}

export function hasAllTags(entityTags: Set<string>, requiredTags: string[]): boolean {
  for (const tag of requiredTags) {
    const clean = tag.trim().toLowerCase();
    let found = false;
    for (const eTag of entityTags) {
      if (eTag.trim().toLowerCase() === clean) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

export function hasAnyTag(entityTags: Set<string>, candidateTags: string[]): boolean {
  for (const tag of candidateTags) {
    const clean = tag.trim().toLowerCase();
    for (const eTag of entityTags) {
      if (eTag.trim().toLowerCase() === clean) {
        return true;
      }
    }
  }
  return false;
}

export function validateTagComposition(tags: Iterable<string>): {
  valid: boolean;
  errors: string[];
} {
  const activeSet = new Set(Array.from(tags).map((t) => t.trim().toLowerCase()));
  const errors: string[] = [];

  for (const rawTag of tags) {
    const clean = rawTag.trim().toLowerCase();
    const def = TAG_CATALOG_MAP.get(clean);
    if (!def) continue;

    if (def.conflicts) {
      for (const conflict of def.conflicts) {
        if (activeSet.has(conflict.toLowerCase())) {
          errors.push(`Tag conflict: #${def.name} cannot coexist with #${conflict}.`);
        }
      }
    }

    if (def.requires) {
      for (const req of def.requires) {
        if (!activeSet.has(req.toLowerCase())) {
          errors.push(`Tag requirement missing: #${def.name} requires #${req}.`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function registerCustomTag(tag: TagDefinition): void {
  const lower = tag.name.toLowerCase();
  if (!TAG_CATALOG_MAP.has(lower)) {
    CORE_TAG_CATALOG.push(tag);
  }
  TAG_CATALOG_MAP.set(lower, tag);
  if (tag.aliases) {
    for (const alias of tag.aliases) {
      TAG_CATALOG_MAP.set(alias.toLowerCase(), tag);
    }
  }
}

export function registerCustomTags(tags: TagDefinition[]): void {
  for (const tag of tags) {
    registerCustomTag(tag);
  }
}

export interface ParsedTagPayload {
  raw: string;
  name: string;
  category?: string;
  scalarValue?: number;
  attributes?: Record<string, string | number | boolean>;
  definition?: TagDefinition;
}

export function parseTagWithPayload(rawTag: string): ParsedTagPayload {
  const trimmed = rawTag.trim().replace(/^#/, '');

  const kvMatch = trimmed.match(/^([^\[]+)\[(.*)\]$/);
  if (kvMatch) {
    const rawName = kvMatch[1].trim();
    const payloadStr = kvMatch[2].trim();
    const attributes: Record<string, string | number | boolean> = {};

    payloadStr.split(',').forEach((pair) => {
      const [k, v] = pair.split(':').map((s) => s.trim());
      if (k && v !== undefined) {
        if (!isNaN(Number(v))) {
          attributes[k] = Number(v);
        } else if (v.toLowerCase() === 'true') {
          attributes[k] = true;
        } else if (v.toLowerCase() === 'false') {
          attributes[k] = false;
        } else {
          attributes[k] = v;
        }
      }
    });

    const { name, category } = splitCategoryAndName(rawName);
    const def = TAG_CATALOG_MAP.get(name.toLowerCase());

    return {
      raw: rawTag,
      name,
      category: category || def?.category,
      attributes,
      definition: def,
    };
  }

  const scalarMatch = trimmed.match(/^([^\(]+)\(([^)]+)\)$/);
  if (scalarMatch) {
    const rawName = scalarMatch[1].trim();
    const scalarNum = Number(scalarMatch[2].trim());
    const { name, category } = splitCategoryAndName(rawName);
    const def = TAG_CATALOG_MAP.get(name.toLowerCase());

    return {
      raw: rawTag,
      name,
      category: category || def?.category,
      scalarValue: isNaN(scalarNum) ? undefined : scalarNum,
      definition: def,
    };
  }

  const { name, category } = splitCategoryAndName(trimmed);
  const def = TAG_CATALOG_MAP.get(name.toLowerCase());

  return {
    raw: rawTag,
    name,
    category: category || def?.category,
    definition: def,
  };
}

function splitCategoryAndName(str: string): { name: string; category?: string } {
  if (str.includes('/')) {
    const parts = str.split('/');
    return {
      category: parts[0].trim(),
      name: parts.slice(1).join('/').trim(),
    };
  }
  return { name: str.trim() };
}

export function lookupTagDefinition(nameOrAlias: string): TagDefinition | undefined {
  const clean = nameOrAlias.trim().replace(/^#/, '').toLowerCase();
  const found = TAG_CATALOG_MAP.get(clean);
  if (found) return found;
  const master = lookupMasterTag(clean);
  if (master) {
    return {
      name: master.name,
      category: master.category,
      section: master.section,
      subCategory: master.category,
      description: master.description,
    };
  }
  return undefined;
}

export { lookupTag, type SystemTagDef, lookupMasterTag, searchMasterTags };
export const parseTagPayload = parseTagWithPayload;
