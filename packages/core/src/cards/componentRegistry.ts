// @target: /packages/core/src/cards/componentRegistry.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Implement the compute-on-read entity-component projection, catalog v2 registry, and deterministic field/component resolution (LS3121, LS3122, LS3123) without mutating stores.

import rawCatalogV2 from './toolkit-catalog.v2.json';
import { resolveSigil } from './nuid';
import {
  getDefaultTemplateForSig,
  isShadowTemplate,
  isShadowTemplateFieldKey,
  resolveTemplateField,
  TEMPLATE_ID_TO_COMPONENT_ID,
} from './templateRegistry';
import { evaluateLoreScript, extractTrackers } from '../lorescript/loreScriptRuleset';
import { compareCodeUnit } from '../kernel/fixedMath';
import type { CoreFieldMeta, FieldVisibility } from '../persistence/store';

export interface CatalogV2FieldDef {
  key: string;
  label: string;
  type:
    | 'text'
    | 'richtext'
    | 'int'
    | 'number'
    | 'bool'
    | 'enum'
    | 'ref'
    | 'link'
    | 'list'
    | 'checklist'
    | 'date';
  multiline?: boolean;
  guidance?: string;
  originSig: string;
  canonicalSlot: string | null;
  aliases: string[];
  path?: string;
  templateId?: string;
  linksTo?: string[];
  shadowFlag?: boolean;
}

export interface CatalogV2ComponentDef {
  id: string;
  shortName: string;
  name: string;
  layer: 'core' | 'play' | 'ruleset' | 'software' | string;
  version: number;
  ucs: number;
  default_visibility: FieldVisibility;
  mandatory?: boolean;
  shadowGated?: boolean;
  structural?: boolean;
  originSig?: string;
  description: string;
  canonicalSlots: string[];
  fields: CatalogV2FieldDef[];
}

export interface CatalogV2PresetDef {
  sig: string;
  label: string;
  category: string;
  sourceHeading?: string;
  templateId?: string;
  templateIds?: string[];
  kind?: string;
  domains?: string[];
  purpose?: string;
  componentOf?: string;
  components: string[];
  optional: string[];
  extensions: Record<string, string[]>;
  section_layout: Array<{ label: string; fields: string[] }>;
}

export interface CatalogV2Payload {
  schemaVersion: string;
  v1SchemaVersion?: string;
  categories: string[];
  extendedCategories?: string[];
  types: Array<{
    sig: string;
    label: string;
    category: string;
    sourceHeading?: string;
    sections: Array<{
      label: string;
      fields: Array<{ key: string; label: string; multiline?: boolean; guidance?: string }>;
    }>;
  }>;
  components: CatalogV2ComponentDef[];
  presets: Record<string, CatalogV2PresetDef>;
}

export const CATALOG_V2: CatalogV2Payload = rawCatalogV2 as unknown as CatalogV2Payload;

const componentsById = new Map<string, CatalogV2ComponentDef>();
const componentsByLowerRef = new Map<string, CatalogV2ComponentDef>();
const fieldOwnerByKey = new Map<string, { componentId: string; field: CatalogV2FieldDef }>();
const fieldByPathLower = new Map<string, { componentId: string; field: CatalogV2FieldDef }>();
let componentIndicesReady = false;

function ensureComponentIndices(): void {
  if (componentIndicesReady) return;
  componentIndicesReady = true;
  for (const comp of CATALOG_V2.components) {
    componentsById.set(comp.id, comp);
    componentsByLowerRef.set(comp.id.toLowerCase(), comp);
    componentsByLowerRef.set(comp.shortName.toLowerCase(), comp);
    componentsByLowerRef.set(comp.name.toLowerCase(), comp);
    for (const field of comp.fields) {
      fieldOwnerByKey.set(field.key.toLowerCase(), { componentId: comp.id, field });
      if (field.path) {
        fieldByPathLower.set(field.path.toLowerCase(), { componentId: comp.id, field });
        if (!fieldOwnerByKey.has(field.path.toLowerCase())) {
          fieldOwnerByKey.set(field.path.toLowerCase(), { componentId: comp.id, field });
        }
      }
    }
  }
}

export function getComponentDefinition(idOrName: string): CatalogV2ComponentDef | undefined {
  ensureComponentIndices();
  return componentsByLowerRef.get(String(idOrName ?? '').trim().toLowerCase());
}

export function listComponentDefinitions(): CatalogV2ComponentDef[] {
  return [...CATALOG_V2.components];
}

export function getPresetBundle(sigOrType: string): CatalogV2PresetDef | undefined {
  const sig = resolveSigil(sigOrType);
  return CATALOG_V2.presets[sig];
}

export function listPresetBundles(): CatalogV2PresetDef[] {
  return Object.values(CATALOG_V2.presets);
}

export interface DerivedComponentInstance {
  def: string;
  shortName: string;
  version: number;
  layer: 'authored' | 'runtime';
  ucs: number;
  defaultVisibility: FieldVisibility;
  shadowGated: boolean;
  dormant: boolean;
  fields: Record<string, unknown>;
  origin?: Record<string, unknown>;
}

export interface DerivedEntityComponents {
  nuid: string;
  presetSig: string;
  templateId?: string;
  playEnabled: boolean;
  shadowEnabled: boolean;
  components: Record<string, DerivedComponentInstance>;
  componentIds: string[];
}

export interface DeriveComponentsOptions {
  playEnabled?: boolean;
  shadowEnabled?: boolean;
  excludeShadow?: boolean;
  /** Keys already owned by `state.facts` so `core.Custom` never double-dumps scalar facts. */
  ownedFactKeys?: ReadonlySet<string>;
}

const NON_COMPONENT_META_KEYS = new Set([
  'nexus_uid',
  'nuid',
  'world_code',
  'creator_code',
  'mark',
  'nexus_world',
  'nexus_creator',
  'nexus_mark',
  'alchemical_mark',
  'type',
  'sig',
  'siglabel',
  'category',
  'source',
  'parent_container_id',
  'faction',
  'trackers',
  'dod_struct',
  'custom_attributes',
  'stats',
  'tags',
  'connections',
  'adjacentnodes',
  'inventory',
  'sub_entities',
  'template_id',
]);

function parseInlineComponentClauses(content: string): Array<{ op: '+' | '-'; compRef: string }> {
  const clauses: Array<{ op: '+' | '-'; compRef: string }> = [];
  if (!content) return clauses;

  const facetRegex = /\(\|\s*components\s*:\s*([^|]+)\|\)/gi;
  let match: RegExpExecArray | null;
  while ((match = facetRegex.exec(content)) !== null) {
    const items = match[1].split(',');
    for (const rawItem of items) {
      const m = rawItem.trim().match(/^([+-])\s*([A-Za-z_][A-Za-z0-9_.]*)(?:@\d+)?$/);
      if (m) {
        clauses.push({ op: m[1] as '+' | '-', compRef: m[2] });
      }
    }
  }
  return clauses;
}

function normalizeFieldBag(rawFields: unknown): Record<string, unknown> {
  if (!rawFields || typeof rawFields !== 'object' || Array.isArray(rawFields)) {
    return {};
  }
  return { ...(rawFields as Record<string, unknown>) };
}

/**
 * Computes an entity's component membership and projected field bags purely on read.
 * Performs ZERO writes and never mutates the input card or backing store (§10.1-§10.9, Step 6a).
 */
export function deriveEntityComponentsOnRead(
  card: {
    id?: string | number;
    nuid?: string;
    templateId?: string | null;
    title?: string;
    type?: string;
    sig?: string;
    content?: string;
    fields?: Record<string, unknown>;
    fieldMeta?: Record<string, CoreFieldMeta>;
    components?: Record<
      string,
      {
        def: string;
        version: number;
        layer: 'authored' | 'runtime';
        fields: Record<string, unknown>;
        detached?: boolean;
        origin?: Record<string, unknown>;
      }
    >;
  },
  options: DeriveComponentsOptions = {},
): DerivedEntityComponents {
  ensureComponentIndices();
  const playEnabled = Boolean(options.playEnabled ?? false);
  const shadowEnabled = options.shadowEnabled ?? true;
  const excludeShadow = Boolean(options.excludeShadow ?? !shadowEnabled);

  const fields = normalizeFieldBag(card.fields);
  const presetSig = resolveSigil(card.sig || card.type || (fields.sig as string) || (fields.type as string) || 'LOR');
  const nuid = String(card.nuid || fields.nexus_uid || fields.nuid || card.id || card.title || 'UNKN');
  const resolvedTemplateId =
    (typeof card.templateId === 'string' && card.templateId.trim()
      ? card.templateId.trim()
      : typeof fields.template_id === 'string' && fields.template_id.trim()
        ? fields.template_id.trim()
        : undefined) ?? getDefaultTemplateForSig(presetSig)?.id;
  const preset = CATALOG_V2.presets[presetSig];

  const activeSet = new Set<string>(['core.Identity']);
  if (preset) {
    for (const cid of preset.components) {
      activeSet.add(cid);
    }
  }
  if (resolvedTemplateId && TEMPLATE_ID_TO_COMPONENT_ID[resolvedTemplateId]) {
    activeSet.add(TEMPLATE_ID_TO_COMPONENT_ID[resolvedTemplateId]);
  }

  // Inline `(|components: +X, -Y|)` facets
  for (const clause of parseInlineComponentClauses(card.content ?? '')) {
    const def = getComponentDefinition(clause.compRef);
    if (!def) continue;
    if (clause.op === '+') {
      activeSet.add(def.id);
    } else if (clause.op === '-' && !def.mandatory) {
      activeSet.delete(def.id);
    }
  }

  // Group persisted fields cleanly by owning component
  const groupedFields = new Map<string, Record<string, unknown>>();
  const ensureBucket = (cid: string): Record<string, unknown> => {
    let bucket = groupedFields.get(cid);
    if (!bucket) {
      bucket = {};
      groupedFields.set(cid, bucket);
    }
    return bucket;
  };

  for (const [key, value] of Object.entries(fields)) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith('sys_card_')) {
      activeSet.add('core.Presentation');
      ensureBucket('core.Presentation')[key] = value;
      continue;
    }

    const customPrefix = `${presetSig.toLowerCase()}_x_`;
    if (lowerKey.startsWith(customPrefix) || /^[a-z]{3}_x_/.test(lowerKey)) {
      activeSet.add('core.Custom');
      ensureBucket('core.Custom')[key] = value;
      continue;
    }

    const owner = fieldOwnerByKey.get(lowerKey);
    if (owner) {
      activeSet.add(owner.componentId);
      ensureBucket(owner.componentId)[key] = value;
      continue;
    }

    const metaPath = card.fieldMeta?.[key]?.templatePath?.toLowerCase();
    if (metaPath) {
      const metaOwner = fieldByPathLower.get(metaPath);
      if (metaOwner) {
        activeSet.add(metaOwner.componentId);
        ensureBucket(metaOwner.componentId)[key] = value;
        continue;
      }
    }

    const tplField = resolveTemplateField(resolvedTemplateId ?? presetSig, key);
    if (tplField) {
      const tplOwner = fieldByPathLower.get(tplField.path.toLowerCase());
      const cid =
        tplOwner?.componentId ??
        (tplField.shadow
          ? tplField.templateId === 'sexuality-profile'
            ? 'core.Intimacy'
            : 'core.Shadow'
          : undefined);
      if (cid) {
        activeSet.add(cid);
        ensureBucket(cid)[key] = value;
        continue;
      }
    }

    if (card.fieldMeta?.[key]?.shadow || isShadowTemplateFieldKey(lowerKey)) {
      activeSet.add('core.Shadow');
      ensureBucket('core.Shadow')[key] = value;
      continue;
    }

    if (!NON_COMPONENT_META_KEYS.has(lowerKey) && !options.ownedFactKeys?.has(key)) {
      activeSet.add('core.Custom');
      ensureBucket('core.Custom')[key] = value;
    }
  }

  // Honor persisted component membership, fields, versions, and detached flags (Step 8a)
  const storedMap = card.components ?? {};
  const storedByCid = new Map<string, NonNullable<typeof card.components>[string]>();
  for (const [rawCid, storedComp] of Object.entries(storedMap)) {
    if (!storedComp) continue;
    const def = componentsById.get(storedComp.def) ?? componentsById.get(rawCid);
    const cid = def?.id ?? storedComp.def ?? rawCid;
    storedByCid.set(cid, storedComp);
    if (storedComp.detached) {
      if (!def?.mandatory) activeSet.delete(cid);
      continue;
    }
    activeSet.add(cid);
    const bucket = ensureBucket(cid);
    for (const [fk, fv] of Object.entries(storedComp.fields ?? {})) {
      if (!Object.prototype.hasOwnProperty.call(bucket, fk)) {
        bucket[fk] = fv;
      }
    }
  }

  const components: Record<string, DerivedComponentInstance> = {};
  const orderedIds = Array.from(activeSet).sort((a, b) => {
    if (a === 'core.Identity') return -1;
    if (b === 'core.Identity') return 1;
    return compareCodeUnit(a, b);
  });

  for (const cid of orderedIds) {
    const def = componentsById.get(cid);
    if (!def) continue;
    if (excludeShadow && def.shadowGated) {
      continue;
    }
    const stored = storedByCid.get(cid);
    const dormant = !playEnabled && (def.layer === 'play' || def.layer === 'ruleset');
    components[cid] = {
      def: def.id,
      shortName: def.shortName,
      version: stored?.version ?? def.version,
      layer: stored?.layer ?? 'authored',
      ucs: def.ucs,
      defaultVisibility: def.default_visibility,
      shadowGated: Boolean(def.shadowGated),
      dormant,
      fields: groupedFields.get(cid) ?? {},
      ...(stored?.origin ? { origin: stored.origin } : {}),
    };
  }

  return {
    nuid,
    presetSig,
    ...(resolvedTemplateId ? { templateId: resolvedTemplateId } : {}),
    playEnabled,
    shadowEnabled,
    components,
    componentIds: Object.keys(components),
  };
}

export function hasEntityComponent(
  card: {
    id?: string | number;
    nuid?: string;
    templateId?: string | null;
    title?: string;
    type?: string;
    sig?: string;
    content?: string;
    fields?: Record<string, unknown>;
    fieldMeta?: Record<string, CoreFieldMeta>;
  },
  componentRef: string,
  options: DeriveComponentsOptions = {},
): boolean {
  const def = getComponentDefinition(componentRef);
  if (!def) return false;
  const derived = deriveEntityComponentsOnRead(card, options);
  return Object.prototype.hasOwnProperty.call(derived.components, def.id);
}

export interface ResolveFieldOptions extends DeriveComponentsOptions {
  attributes?: Record<string, unknown>;
  trackers?: Record<string, unknown>;
}

export interface FieldResolutionDiagnostic {
  code: 'LS3121' | 'LS3122' | 'LS3123' | 'LS3136';
  severity: 'info' | 'warning' | 'error';
  message: string;
}

export interface FieldResolutionResult {
  found: boolean;
  kind: 'attribute' | 'tracker' | 'field' | 'component' | 'missing' | 'ambiguous';
  value?: unknown;
  componentId?: string;
  fieldKey?: string;
  canonicalSlot?: string | null;
  dormant?: boolean;
  candidates?: Array<{ componentId: string; fieldKey: string }>;
  diagnostics: FieldResolutionDiagnostic[];
}

function parseJsonObjectSafe(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed.startsWith('{')) return {};
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function collectEntityAttributesAndTrackers(
  card: {
    content?: string;
    fields?: Record<string, unknown>;
    computedState?: { bindings?: Record<string, unknown> };
  },
  options: ResolveFieldOptions,
): { attributes: Map<string, unknown>; trackers: Map<string, unknown> } {
  const attributes = new Map<string, unknown>();
  const trackers = new Map<string, unknown>();

  const fields = normalizeFieldBag(card.fields);
  const customAttrs = parseJsonObjectSafe(fields.custom_attributes);
  for (const [k, v] of Object.entries(customAttrs)) {
    const val = v && typeof v === 'object' && !Array.isArray(v)
      ? ((v as Record<string, unknown>).cur ?? (v as Record<string, unknown>).base ?? v)
      : v;
    attributes.set(k.toLowerCase(), val);
  }

  const persistedTrackers = parseJsonObjectSafe(fields.trackers);
  for (const [k, v] of Object.entries(persistedTrackers)) {
    trackers.set(k.toLowerCase(), v);
  }

  if (card.computedState?.bindings) {
    for (const [k, v] of Object.entries(card.computedState.bindings)) {
      attributes.set(k.toLowerCase(), v);
    }
  }

  if (card.content) {
    const evalRes = evaluateLoreScript(card.content);
    for (const [k, v] of Object.entries(evalRes.stringBindings)) {
      if (!attributes.has(k.toLowerCase())) {
        const trimmed = String(v).trim();
        const unquoted =
          trimmed.length >= 2 &&
          ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
            (trimmed.startsWith("'") && trimmed.endsWith("'")))
            ? trimmed.slice(1, -1)
            : v;
        attributes.set(k.toLowerCase(), unquoted);
      }
    }
    for (const [k, v] of Object.entries(evalRes.bindings)) {
      if (!attributes.has(k.toLowerCase())) {
        attributes.set(k.toLowerCase(), v);
      }
    }
    for (const trk of extractTrackers(evalRes.tokens)) {
      if (!trackers.has(trk.label.toLowerCase())) {
        trackers.set(trk.label.toLowerCase(), { current: trk.current, ceiling: trk.ceilingExpr });
      }
    }
  }

  for (const [k, v] of Object.entries(options.attributes ?? {})) {
    attributes.set(k.toLowerCase(), v);
  }
  for (const [k, v] of Object.entries(options.trackers ?? {})) {
    trackers.set(k.toLowerCase(), v);
  }

  return { attributes, trackers };
}

function findMatchingFieldsInComponent(
  def: CatalogV2ComponentDef,
  inst: DerivedComponentInstance,
  fieldQueryLower: string,
  presetSig: string,
  resolvedTemplateId?: string,
): Array<{ componentId: string; fieldKey: string; canonicalSlot: string | null; defMatch: CatalogV2FieldDef | null; present: boolean }> {
  const matches: Array<{
    componentId: string;
    fieldKey: string;
    canonicalSlot: string | null;
    defMatch: CatalogV2FieldDef | null;
    present: boolean;
  }> = [];

  for (const f of def.fields) {
    // Only consider catalog fields belonging to the entity's preset OR actually present on the entity OR canonical slots
    const isPresentOnEntity = Object.prototype.hasOwnProperty.call(inst.fields, f.key);
    if (!isPresentOnEntity && f.templateId && resolvedTemplateId && f.templateId !== resolvedTemplateId) {
      continue;
    }
    const belongsToPreset = f.originSig === presetSig || f.originSig === 'CORE' || f.originSig === def.originSig;
    if (!isPresentOnEntity && !belongsToPreset && !f.canonicalSlot) {
      continue;
    }

    const matchesKey = f.key.toLowerCase() === fieldQueryLower;
    const matchesPath = Boolean(f.path && f.path.toLowerCase() === fieldQueryLower);
    const matchesSlot = f.canonicalSlot !== null && f.canonicalSlot.toLowerCase() === fieldQueryLower;
    const matchesAlias = f.aliases.some((a) => a.toLowerCase() === fieldQueryLower);
    if (matchesKey || matchesPath || matchesSlot || matchesAlias) {
      matches.push({
        componentId: def.id,
        fieldKey: f.key,
        canonicalSlot: f.canonicalSlot,
        defMatch: f,
        present: isPresentOnEntity,
      });
    }
  }

  // Also check custom/unlisted keys present directly in inst.fields
  for (const existingKey of Object.keys(inst.fields)) {
    if (matches.some((m) => m.fieldKey === existingKey)) continue;
    const lowerKey = existingKey.toLowerCase();
    const shortStripped = lowerKey.replace(/^[a-z]{3}_(?:x_)?/, '');
    const lastSegment = lowerKey.includes('.') ? lowerKey.slice(lowerKey.lastIndexOf('.') + 1) : '';
    if (lowerKey === fieldQueryLower || shortStripped === fieldQueryLower || lastSegment === fieldQueryLower) {
      matches.push({
        componentId: def.id,
        fieldKey: existingKey,
        canonicalSlot: null,
        defMatch: null,
        present: true,
      });
    }
  }

  matches.sort((a, b) => Number(b.present) - Number(a.present));
  return matches;
}

function readFieldValueFromInstance(
  inst: DerivedComponentInstance,
  fieldKey: string,
  defMatch: CatalogV2FieldDef | null,
  canonicalSlot: string | null,
  defId: string,
  cardTitle?: string,
): unknown {
  if (Object.prototype.hasOwnProperty.call(inst.fields, fieldKey)) {
    return inst.fields[fieldKey];
  }
  if (defMatch) {
    if (defMatch.path && Object.prototype.hasOwnProperty.call(inst.fields, defMatch.path)) {
      return inst.fields[defMatch.path];
    }
    for (const alias of defMatch.aliases) {
      if (Object.prototype.hasOwnProperty.call(inst.fields, alias)) {
        return inst.fields[alias];
      }
      const prefixed = `${defMatch.originSig.toLowerCase()}_${alias}`;
      if (Object.prototype.hasOwnProperty.call(inst.fields, prefixed)) {
        return inst.fields[prefixed];
      }
    }
  }
  if (defId === 'core.Identity' && canonicalSlot === 'name') {
    return cardTitle ?? '';
  }
  return undefined;
}

/**
 * Resolves `[[Card]].field_key`, `[[Card]].Component.field`, or `[[Card]].Component`
 * using the Section 10.4 precedence & diagnostics (`LS3121`, `LS3122`, `LS3123`).
 */
export function resolveEntityField(
  card: {
    id?: string | number;
    nuid?: string;
    templateId?: string | null;
    title?: string;
    type?: string;
    sig?: string;
    content?: string;
    fields?: Record<string, unknown>;
    fieldMeta?: Record<string, CoreFieldMeta>;
    components?: Record<
      string,
      {
        def: string;
        version: number;
        layer: 'authored' | 'runtime';
        fields: Record<string, unknown>;
        detached?: boolean;
        origin?: Record<string, unknown>;
      }
    >;
    computedState?: { bindings?: Record<string, unknown> };
  },
  reference: string,
  options: ResolveFieldOptions = {},
): FieldResolutionResult {
  ensureComponentIndices();
  const derived = deriveEntityComponentsOnRead(card, options);
  const excludeShadow = !derived.shadowEnabled || Boolean(options.excludeShadow);
  const diagnostics: FieldResolutionDiagnostic[] = [];

  let ref = String(reference ?? '').trim();
  const cardPrefixMatch = ref.match(/^\[\[[^\]]+\]\]\.(.+)$/);
  if (cardPrefixMatch) {
    ref = cardPrefixMatch[1].trim();
  }

  const forcedAttr = ref.startsWith('$');
  const cleanRef = forcedAttr ? ref.slice(1) : ref;
  const { attributes, trackers } = collectEntityAttributesAndTrackers(card, options);

  // Forced attribute lookup ($Attr)
  if (forcedAttr) {
    const q = cleanRef.toLowerCase();
    if (attributes.has(q)) {
      return { found: true, kind: 'attribute', value: attributes.get(q), diagnostics };
    }
    if (trackers.has(q)) {
      return { found: true, kind: 'tracker', value: trackers.get(q), diagnostics };
    }
    return { found: false, kind: 'missing', diagnostics };
  }

  // Check qualified `Component.field` (including `play.Stats.hp` or `Mind.motivations`)
  const parts = cleanRef.split('.');
  if (parts.length >= 2) {
    let targetDef: CatalogV2ComponentDef | undefined;
    let fieldPart = '';
    if (parts.length >= 3) {
      targetDef = getComponentDefinition(`${parts[0]}.${parts[1]}`);
      fieldPart = parts.slice(2).join('.');
    }
    if (!targetDef) {
      targetDef = getComponentDefinition(parts[0]);
      fieldPart = parts.slice(1).join('.');
    }

    if (targetDef) {
      const inst = derived.components[targetDef.id];
      if (!inst) {
        if (targetDef.shadowGated && excludeShadow) {
          diagnostics.push({
            code: 'LS3136',
            severity: 'warning',
            message: `LS3136: Shadow content "${targetDef.shortName}" excluded (world not opted in)`,
          });
        } else {
          diagnostics.push({
            code: 'LS3123',
            severity: 'error',
            message: `LS3123: entity lacks component "${targetDef.shortName}" (${targetDef.id})`,
          });
        }
        return {
          found: false,
          kind: 'missing',
          componentId: targetDef.id,
          diagnostics,
        };
      }

      const matches = findMatchingFieldsInComponent(
        targetDef,
        inst,
        fieldPart.toLowerCase(),
        derived.presetSig,
        derived.templateId,
      );
      if (matches.length === 0) {
        // Check if it's a valid canonical slot fallback on Identity
        if (targetDef.id === 'core.Identity' && fieldPart.toLowerCase() === 'name') {
          return {
            found: true,
            kind: 'field',
            componentId: targetDef.id,
            fieldKey: 'cha_character_s_full_name',
            canonicalSlot: 'name',
            value: card.title ?? '',
            dormant: inst.dormant,
            diagnostics,
          };
        }
        return {
          found: false,
          kind: 'missing',
          componentId: targetDef.id,
          diagnostics,
        };
      }

      const chosen = matches[0];
      const val = readFieldValueFromInstance(
        inst,
        chosen.fieldKey,
        chosen.defMatch,
        chosen.canonicalSlot,
        targetDef.id,
        card.title,
      );

      return {
        found: true,
        kind: 'field',
        componentId: chosen.componentId,
        fieldKey: chosen.fieldKey,
        canonicalSlot: chosen.canonicalSlot,
        value: val,
        dormant: inst.dormant,
        diagnostics,
      };
    }
  }

  // Whole-component reference without field (`[[Card]].Mind` or `core.Mind`)
  const wholeCompDef = getComponentDefinition(cleanRef);
  if (wholeCompDef) {
    const inst = derived.components[wholeCompDef.id];
    if (!inst) {
      if (wholeCompDef.shadowGated && excludeShadow) {
        diagnostics.push({
          code: 'LS3136',
          severity: 'warning',
          message: `LS3136: Shadow content "${wholeCompDef.shortName}" excluded (world not opted in)`,
        });
      } else {
        diagnostics.push({
          code: 'LS3123',
          severity: 'error',
          message: `LS3123: entity lacks component "${wholeCompDef.shortName}" (${wholeCompDef.id})`,
        });
      }
      return {
        found: false,
        kind: 'missing',
        componentId: wholeCompDef.id,
        diagnostics,
      };
    }
    return {
      found: true,
      kind: 'component',
      componentId: wholeCompDef.id,
      value: { ...inst.fields },
      dormant: inst.dormant,
      diagnostics,
    };
  }

  // Unqualified lookup (§10.4 step 1 -> step 2 -> step 3)
  const q = cleanRef.toLowerCase();
  const componentMatches: Array<{
    componentId: string;
    fieldKey: string;
    canonicalSlot: string | null;
    dormant: boolean;
    present: boolean;
    value: unknown;
  }> = [];

  for (const cid of derived.componentIds) {
    const def = componentsById.get(cid);
    const inst = derived.components[cid];
    if (!def || !inst) continue;

    const hits = findMatchingFieldsInComponent(def, inst, q, derived.presetSig, derived.templateId);
    for (const hit of hits) {
      const val = readFieldValueFromInstance(
        inst,
        hit.fieldKey,
        hit.defMatch,
        hit.canonicalSlot,
        def.id,
        card.title,
      );
      componentMatches.push({
        componentId: hit.componentId,
        fieldKey: hit.fieldKey,
        canonicalSlot: hit.canonicalSlot,
        dormant: inst.dormant,
        present: hit.present,
        value: val,
      });
    }
  }

  if (componentMatches.length === 0) {
    const resolvedTpl = resolveTemplateField(derived.templateId ?? derived.presetSig, cleanRef);
    if (resolvedTpl) {
      const owner = fieldByPathLower.get(resolvedTpl.path.toLowerCase());
      const compId = owner?.componentId;
      const inst = compId ? derived.components[compId] : undefined;
      if (resolvedTpl.shadow && excludeShadow) {
        diagnostics.push({
          code: 'LS3136',
          severity: 'warning',
          message: `LS3136: Shadow content "${resolvedTpl.path}" excluded (world not opted in)`,
        });
        return { found: false, kind: 'missing', fieldKey: resolvedTpl.path, diagnostics };
      }
      if (inst && compId) {
        const val = readFieldValueFromInstance(
          inst,
          resolvedTpl.path,
          owner?.field ?? null,
          owner?.field.canonicalSlot ?? null,
          compId,
          card.title,
        );
        componentMatches.push({
          componentId: compId,
          fieldKey: resolvedTpl.path,
          canonicalSlot: owner?.field.canonicalSlot ?? null,
          dormant: inst.dormant,
          present: Object.prototype.hasOwnProperty.call(inst.fields, resolvedTpl.path),
          value: val,
        });
      }
    }
  }

  // Deduplicate multiple fields within the SAME component matching the same alias
  const uniqueByComponent = new Map<string, (typeof componentMatches)[number]>();
  for (const m of componentMatches) {
    if (!uniqueByComponent.has(m.componentId)) {
      uniqueByComponent.set(m.componentId, m);
    }
  }
  const perComponentHits = Array.from(uniqueByComponent.values());
  const presentHits = perComponentHits.filter((m) => m.present);
  const resolvedHits =
    perComponentHits.length >= 2 && presentHits.length === 1 ? presentHits : perComponentHits;

  // 1. Attribute or tracker always wins (and warns LS3121 if shadowing a component field)
  if (attributes.has(q) || trackers.has(q)) {
    const isAttr = attributes.has(q);
    if (perComponentHits.length > 0) {
      diagnostics.push({
        code: 'LS3121',
        severity: 'warning',
        message: `LS3121: attribute "${cleanRef}" shadows component field ${perComponentHits.map((m) => `${m.componentId}.${m.fieldKey}`).join(', ')}`,
      });
    }
    return {
      found: true,
      kind: isAttr ? 'attribute' : 'tracker',
      value: isAttr ? attributes.get(q) : trackers.get(q),
      diagnostics,
    };
  }

  // 2. Ambiguity across two or more components on the entity -> LS3122
  if (resolvedHits.length >= 2) {
    const candidates = resolvedHits.map((m) => ({ componentId: m.componentId, fieldKey: m.fieldKey }));
    diagnostics.push({
      code: 'LS3122',
      severity: 'error',
      message: `LS3122: ambiguous field "${cleanRef}": qualify with a component (${candidates.map((c) => `${c.componentId}.${c.fieldKey}`).join(', ')})`,
    });
    return {
      found: false,
      kind: 'ambiguous',
      candidates,
      diagnostics,
    };
  }

  // Exact unique component field / canonical slot match
  if (resolvedHits.length === 1) {
    const hit = resolvedHits[0];
    return {
      found: true,
      kind: 'field',
      componentId: hit.componentId,
      fieldKey: hit.fieldKey,
      canonicalSlot: hit.canonicalSlot,
      value: hit.value,
      dormant: hit.dormant,
      diagnostics,
    };
  }

  // 3. Check if the key belongs to a component the entity does not have -> LS3123 (or LS3136 when Shadow gated)
  const globalOwner = fieldOwnerByKey.get(q);
  if (globalOwner) {
    const compDef = componentsById.get(globalOwner.componentId);
    if (compDef?.shadowGated && excludeShadow) {
      diagnostics.push({
        code: 'LS3136',
        severity: 'warning',
        message: `LS3136: Shadow content "${globalOwner.field.key}" excluded (world not opted in)`,
      });
    } else {
      diagnostics.push({
        code: 'LS3123',
        severity: 'error',
        message: `LS3123: entity lacks component "${compDef?.shortName ?? globalOwner.componentId}" (${globalOwner.componentId})`,
      });
    }
    return {
      found: false,
      kind: 'missing',
      componentId: globalOwner.componentId,
      fieldKey: globalOwner.field.key,
      diagnostics,
    };
  }

  if (excludeShadow && (q.startsWith('sex_') || q.startsWith('shadow_'))) {
    diagnostics.push({
      code: 'LS3136',
      severity: 'warning',
      message: `LS3136: Shadow content "${cleanRef}" excluded (world not opted in)`,
    });
    return { found: false, kind: 'missing', fieldKey: cleanRef, diagnostics };
  }

  return { found: false, kind: 'missing', diagnostics };
}
