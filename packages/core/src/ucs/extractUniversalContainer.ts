// @target: /packages/core/src/ucs/extractUniversalContainer.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Extract any generic Entry or LoreCard into the canonical 10-category Universal Container and compute deterministic container checksums.

import { evaluateLoreScript, extractTrackers } from '../lorescript/loreScriptRuleset';
import { getNexusUID, tryParseUID } from '../cards/nuid';
import { getDefaultYggdrasilLexicon } from '../cognition/yggdrasilLexicalGraph';
import { deriveEntityComponentsOnRead } from '../cards/componentRegistry';
import {
  getTemplateFieldQuestions,
  validateCardFieldsAgainstTemplate,
} from '../cards/templateRegistry';
import { FIXED_SCALE, compareCodeUnit } from '../kernel/fixedMath';
import { canonicalizeJson, stableJsonStringify } from '../kernel/canonicalJson';
import { classifyEdgeVerbToAxis, compileLoreScriptEdges } from '../cognition/cognitiveNode';
import {
  isYggdrasilContainerKind,
  resolveDeterministicParentContainerId,
  type YggdrasilContainerKind,
} from '../cognition/containerTree';
import { compileUnifiedLoreScriptBundle } from '../cognition/loreScriptCompiler';
import {
  normalizeContainmentAxis,
  type ContainmentAxis,
  type CoreCardRecord,
  type CoreFieldMeta,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type EdgeDirection,
  type FieldVisibility,
  type NodeContainmentState,
} from '../persistence/store';
import {
  LID_INDEX_STATUSES,
  ROOT_ENTITY_PRIMITIVES,
  clampFacetMilli,
  computeCognitiveNodeChecksum,
  defaultPermsForBoundaryState,
  fromLegacyUniversalContainer,
  inferRootPrimitiveFromSig,
  normalizePermeabilityToMilli,
  parseLegacyPermeabilityToMilli,
  resolveLidAnswerLabel,
  type CognitiveNodeEdge,
  type CognitiveNodeFacets,
  type CognitiveNodeGauge,
  type CognitiveNodeIdentity,
  type CognitiveNodeTbdItem,
  type CognitiveNodeView,
  type LidAnswerLabel,
  type LidCoverage,
  type LidFieldFidelity,
  type LidIndexStatus,
  type RootEntityPrimitive,
  type WeightedFacetLabel,
} from './cognitiveNodeSchema';
import { UniversalContainerSchema, type UniversalContainer } from './schemas';

export { UniversalContainerSchema, type UniversalContainer };

export interface ParsedNexusUid {
  sigil?: string;
  mark?: string;
  creator?: string;
  world?: string;
}

export interface UniversalContainerNuidPort {
  getNexusUID(entry: Record<string, any>): string;
  tryParseUID(nuid: string): ParsedNexusUid | null | undefined;
}

export interface UniversalContainerSigEnrichmentPort {
  enrichUniversalContainerWithSig(
    container: UniversalContainer,
    sig: string,
    fields: Record<string, any>,
  ): UniversalContainer;
}

let activeNuidPort: UniversalContainerNuidPort = {
  getNexusUID(entry: Record<string, any>): string {
    return getNexusUID(entry);
  },
  tryParseUID(nuid: string): ParsedNexusUid | null {
    return tryParseUID(nuid, { allowCustomSigils: true });
  },
};

let activeSigEnrichmentPort: UniversalContainerSigEnrichmentPort = {
  enrichUniversalContainerWithSig(container: UniversalContainer): UniversalContainer {
    return container;
  },
};

export function configureUniversalContainerPorts(options: {
  nuid?: UniversalContainerNuidPort;
  sigEnrichment?: UniversalContainerSigEnrichmentPort;
}): void {
  if (options.nuid) activeNuidPort = options.nuid;
  if (options.sigEnrichment) activeSigEnrichmentPort = options.sigEnrichment;
}

export function getUniversalContainerNuidPort(): UniversalContainerNuidPort {
  return activeNuidPort;
}

function jsonField(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || !['{', '['].includes(trimmed[0])) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function objectField(value: unknown, fallback: Record<string, any> = {}): Record<string, any> {
  const parsed = jsonField(value);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, any>)
    : fallback;
}

function arrayField<T>(value: unknown, fallback: T[]): T[] {
  const parsed = jsonField(value);
  return Array.isArray(parsed) ? (parsed as T[]) : fallback;
}

function numericField(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Extracts and maps any generic Entry / LoreCard into the 10-category Crucible Container.
 */
export function extractUniversalContainer(
  entry: Record<string, any>,
  entriesMap?: Map<string | number, Record<string, any>>,
): UniversalContainer {
  const nuid = activeNuidPort.getNexusUID(entry);
  const parsed = activeNuidPort.tryParseUID(nuid);

  const fields = (entry.fields || {}) as Record<string, any>;
  const struct = objectField(fields.dod_struct);
  const structPsychology = objectField(struct.psychology);
  const structContents = objectField(struct.contents);
  const structAttrs = objectField(struct.attributes);
  const customAttrs = objectField(fields.custom_attributes);
  const runtimeAttrs = Object.fromEntries(
    Object.entries(Object.keys(customAttrs).length > 0 ? customAttrs : structAttrs).map(([key, value]) => [
      key,
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, any>).cur ?? (value as Record<string, any>).base ?? 0
        : value,
    ]),
  );

  // Persisted structured trackers are authoritative. LoreScript declarations
  // are a legacy fallback, so an older declaration in source cannot overwrite
  // the tracker state saved by Schema Architect.
  const vitals: UniversalContainer['vitals'] = [];
  const loreText = entry.content || entry.body || '';
  const rules = loreText ? evaluateLoreScript(loreText) : null;

  const rawPersistedTrackers = jsonField(fields.trackers);
  const hasPersistedTrackerMap =
    Object.prototype.hasOwnProperty.call(fields, 'trackers')
    && rawPersistedTrackers !== null
    && typeof rawPersistedTrackers === 'object'
    && !Array.isArray(rawPersistedTrackers);
  const persistedTrackers = hasPersistedTrackerMap ? (rawPersistedTrackers as Record<string, any>) : {};
  const rawStructuredVitals = jsonField(struct.vitals);
  const hasStructuredVitals =
    Object.prototype.hasOwnProperty.call(struct, 'vitals') && Array.isArray(rawStructuredVitals);
  const structuredVitals = hasStructuredVitals ? (rawStructuredVitals as any[]) : [];
  const hasStructuredTrackerState = hasPersistedTrackerMap || hasStructuredVitals;

  if (hasPersistedTrackerMap) {
    Object.entries(persistedTrackers).forEach(([label, val]: [string, any]) => {
      const cur = typeof val === 'number' ? val : val?.current ?? 0;
      const max = val?.ceiling ?? 10;
      vitals.push({
        label,
        current: cur,
        ceiling: max,
        dieFace: val?.dieFace ?? null,
        burnout: typeof max === 'number' && cur > max,
      });
    });
  } else if (hasStructuredVitals) {
    structuredVitals.forEach((value) => {
      const current = numericField(value?.current, 0);
      const ceiling = numericField(value?.ceiling, 10);
      vitals.push({
        label: String(value?.label ?? ''),
        current,
        ceiling,
        dieFace: value?.dieFace ?? null,
        burnout: current > ceiling,
      });
    });
  } else if (rules) {
    const sourceTrackers = extractTrackers(rules.tokens);
    for (const tracker of sourceTrackers) {
      vitals.push({
        label: tracker.label,
        current: tracker.current ?? 0,
        ceiling: (tracker as any).max ?? 10,
        dieFace: null,
        burnout: (tracker as any).max != null && (tracker.current ?? 0) > (tracker as any).max,
      });
    }
  }

  // Final legacy fallback for entries with neither saved structured state nor
  // LoreScript tracker declarations.
  if (!hasStructuredTrackerState && vitals.length === 0) {
    if (fields.hp != null || fields.mana != null || fields.stress != null) {
      if (fields.hp != null) vitals.push({ label: 'HP', current: Number(fields.hp), ceiling: 100, burnout: false });
      if (fields.mana != null) vitals.push({ label: 'Mana', current: Number(fields.mana), ceiling: 50, burnout: false });
      if (fields.stress != null) {
        vitals.push({ label: 'Stress', current: Number(fields.stress), ceiling: 10, burnout: Number(fields.stress) > 10 });
      }
    }
  }

  // Parse raw tags
  const rawTags =
    entry.tags ??
    fields.tags ??
    fields.category_1_identity_and_phylum?.tags ??
    struct.identity?.tags;
  const tags: string[] = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
      ? (rawTags as string).split(',').map((t) => t.trim()).filter(Boolean)
      : [];

  const rawType = entry.type || 'Concept';
  const lexicalTaxon = entry.title
    ? getDefaultYggdrasilLexicon().resolveInheritedSigAndTags(String(entry.title), {
        contextTags: tags,
        contextText: String(loreText || ''),
      })
    : null;
  const enrichedTags =
    lexicalTaxon && lexicalTaxon.inheritedTags.length > 0
      ? Array.from(new Set([...tags, ...lexicalTaxon.inheritedTags]))
      : tags;
  const resolvedPhylum =
    fields.phylum ||
    (lexicalTaxon && (rawType === 'Concept' || rawType.toUpperCase() === lexicalTaxon.sig)
      ? lexicalTaxon.phylum
      : rawType);

  const baseContainer: UniversalContainer = {
    identity: {
      nuid,
      id: entry.id ?? 'UNKNOWN',
      title: entry.title || 'Untitled Container',
      phylum: String(resolvedPhylum),
      sigil: parsed?.sigil || 'LOR',
      mark: parsed?.mark || 'FE',
      creator: parsed?.creator || 'SYD',
      world: parsed?.world || 'AETH',
      tags: enrichedTags,
      createdAt: entry.createdAt || entry.created_at || '1970-01-01T00:00:00.000Z',
      updatedAt: entry.updatedAt || entry.updated_at || entry.createdAt || entry.created_at || '1970-01-01T00:00:00.000Z',
    },

    attributes: {
      ...(rules?.bindings || {}),
      ...runtimeAttrs,
      ...objectField(fields.stats),
      ...(fields.power != null ? { power: fields.power } : {}),
      ...(fields.tier != null ? { tier: fields.tier } : {}),
    },

    vitals: hasStructuredTrackerState || vitals.length > 0 ? vitals : [
      { label: 'Integrity', current: 100, ceiling: 100, burnout: false },
    ],

    morphology: {
      formFactor:
        fields.morphology_form ||
        struct.morphology?.formFactor ||
        (rawType === 'Character' ? 'Bipedal Humanoid' : rawType === 'Location' ? 'Spatial Domain' : 'Artifact Relic'),
      sizeCategory: fields.size || struct.morphology?.sizeCategory || 'Medium',
      primaryMaterial:
        fields.material ||
        struct.morphology?.primaryMaterial ||
        (rawType === 'Character' ? 'Organic / Biological' : rawType === 'Location' ? 'Stone / Architecture' : 'Alchemical Metal'),
      integrityPct: numericField(fields.integrity ?? struct.morphology?.integrityPct, 100),
      color: struct.morphology?.color || entry.color || 'bg-indigo-500',
    },

    envelope: {
      insulationType:
        fields.insulation ||
        struct.envelope?.insulationType ||
        fields.category_5_the_envelope?.insulationType ||
        'Standard Atmospheric',
      permeabilityRating: numericField(
        fields.permeability ??
          fields.permeabilityRating ??
          fields.category_5_the_envelope?.permeabilityRating ??
          struct.envelope?.permeabilityRating,
        50,
      ),
      environmentalResistances: arrayField(
        fields.resistances ??
          fields.category_5_the_envelope?.environmentalResistances ??
          struct.envelope?.environmentalResistances,
        ['Kinetic', 'Thermal'],
      ),
      containmentState:
        fields.containment ??
        fields.containmentState ??
        fields.category_5_the_envelope?.containmentState ??
        struct.envelope?.containmentState ??
        'Open',
    },

    psychology: {
      primaryDrive:
        fields.drive ||
        fields.motivation ||
        fields.cha_motivations_goals_fears_phobias ||
        fields.cha_motivations ||
        fields.cha_core_drives_goals ||
        fields.category_6_psychology_and_personality?.primaryDrive ||
        struct.psychology?.primaryDrive ||
        'Self-Preservation & Goal Fulfillment',
      alignment: fields.alignment || fields.cha_values_beliefs || struct.psychology?.alignment || 'Neutral Pragmatic',
      utilityWeights: Object.prototype.hasOwnProperty.call(structPsychology, 'utilityWeights')
        ? objectField(structPsychology.utilityWeights)
        : objectField(fields.utility_weights, { survival: 0.9, expansion: 0.6, curiosity: 0.5 }),
      behavioralTags: arrayField(
        fields.behavior_tags ??
          (fields.cha_core_personality_traits
            ? String(fields.cha_core_personality_traits).split(/[,;]/).map((s: string) => s.trim()).filter(Boolean)
            : undefined) ??
          fields.category_6_psychology_and_personality?.behavioralTags ??
          struct.psychology?.behavioralTags,
        ['Adaptive', 'Autonomous'],
      ),
    },

    demeanor: {
      auraSignature: fields.aura || struct.demeanor?.auraSignature || `${rawType} Resonance [${parsed?.sigil || 'LOR'}]`,
      threatRating: numericField(fields.threat_rating ?? struct.demeanor?.threatRating, 3),
      sensoryResonance:
        fields.resonance ||
        fields.cha_quirks_mannerisms_overall_disposition ||
        struct.demeanor?.sensoryResonance ||
        'Harmonic Ambient',
      perceivedStance:
        fields.stance ||
        (fields.cha_quirks_mannerisms_overall_disposition
          ? String(fields.cha_quirks_mannerisms_overall_disposition).toLowerCase().includes('hostil')
            ? 'Hostile'
            : String(fields.cha_quirks_mannerisms_overall_disposition).toLowerCase().includes('vigil')
              ? 'Vigilant'
              : String(fields.cha_quirks_mannerisms_overall_disposition).toLowerCase().includes('docil')
                ? 'Docile'
                : 'Neutral'
          : undefined) ||
        struct.demeanor?.perceivedStance ||
        'Neutral',
    },

    socialMatrix: {
      faction:
        fields.faction ||
        fields.cha_affiliations_occupation ||
        fields.cha_affiliations ||
        fields.category_8_social_matrix_and_standing?.faction ||
        struct.socialMatrix?.faction ||
        'Unaligned / Independent',
      hierarchyRank: fields.rank || struct.socialMatrix?.hierarchyRank || 'Operative',
      reputationScore: numericField(fields.reputation ?? struct.socialMatrix?.reputationScore, 50),
      allegiances: arrayField(fields.allegiances ?? struct.socialMatrix?.allegiances, []),
      debts: arrayField(fields.debts ?? struct.socialMatrix?.debts, []),
    },

    contents: {
      capacity: numericField(fields.capacity ?? struct.contents?.capacity, 20),
      slottedItems: (Object.prototype.hasOwnProperty.call(structContents, 'slottedItems')
        ? arrayField(structContents.slottedItems, [])
        : arrayField(fields.inventory, [])
      ).map((item: any) => {
        if (entriesMap && item.id && entriesMap.has(item.id)) {
          return { ...item, container: extractUniversalContainer(entriesMap.get(item.id)!, entriesMap) };
        }
        return item;
      }),
      nestedSubEntities: (() => {
        const rawNested = (Object.prototype.hasOwnProperty.call(structContents, 'nestedSubEntities')
          ? arrayField(structContents.nestedSubEntities, [])
          : arrayField(fields.sub_entities, [])
        ).map((item: any) => {
          if (entriesMap && item.id && entriesMap.has(item.id)) {
            return { ...item, container: extractUniversalContainer(entriesMap.get(item.id)!, entriesMap) };
          }
          return item;
        });
        if (rawNested.length === 0 && lexicalTaxon && lexicalTaxon.meronymParts.length > 0) {
          return lexicalTaxon.meronymParts.map((part) => ({
            id: `part:${part}`,
            label: part,
          }));
        }
        return rawNested;
      })(),
      ambientTraces: arrayField(
        fields.ambientTraces ??
          fields.ambient_traces ??
          fields.category_9_contents?.ambientTraces ??
          struct.contents?.ambientTraces,
        [],
      ),
    },

    spatial: {
      localCoordinates: {
        x:
          typeof struct.spatial?.localCoordinates?.x === 'number'
            ? struct.spatial.localCoordinates.x
            : typeof entry.x === 'number'
              ? entry.x
              : 0,
        y:
          typeof struct.spatial?.localCoordinates?.y === 'number'
            ? struct.spatial.localCoordinates.y
            : typeof entry.y === 'number'
              ? entry.y
              : 0,
        z:
          typeof struct.spatial?.localCoordinates?.z === 'number'
            ? struct.spatial.localCoordinates.z
            : typeof entry.z === 'number'
              ? entry.z
              : 0,
      },
      parentContainerId: resolveDeterministicParentContainerId(
        {
          parentPlaceNuid: (entry as { parentPlaceNuid?: string | null }).parentPlaceNuid,
          fields,
          tags: entry.tags,
        },
        struct.spatial?.parentContainerId ?? null,
      ),
      adjacentNodes: arrayField(
        fields.connections ??
          fields.adjacentNodes ??
          fields.category_10_spatial_and_vectors?.adjacentNodes ??
          struct.spatial?.adjacentNodes,
        [],
      ),
      zoneContext: fields.zone || struct.spatial?.zoneContext || 'Global Canvas Plane',
    },
  };

  const detectedSig = parsed?.sigil || entry.type || (fields.sig as string) || (fields.type as string) || '';
  return activeSigEnrichmentPort.enrichUniversalContainerWithSig(baseContainer, detectedSig, fields);
}

export interface ExtractableCognitiveCardInput {
  id?: string | number;
  nuid?: string;
  templateId?: string | null;
  title: string;
  type?: string;
  sig?: string;
  tags?: readonly string[];
  content?: string;
  fields?: Record<string, unknown>;
  facets?: readonly WeightedFacetLabel[];
  fieldMeta?: Record<string, CoreFieldMeta>;
  boundary?: CoreNodeBoundary;
  parentPlaceNuid?: string | null;
  factionId?: string | null;
  links?: readonly CoreLinkRecord[];
  components?: CoreCardRecord['components'];
  createdAt?: string;
  updatedAt?: string;
  provenance?: string;
}

export interface ExtractCognitiveNodeOptions {
  entriesMap?: Map<string, any> | Record<string, any>;
  playEnabled?: boolean;
  shadowEnabled?: boolean;
  includeVttEmbodiment?: boolean;
  zoomDepth?: 0 | 1 | 2;
  links?: readonly CoreLinkRecord[];
}

const DOMAIN_PHYLUM_MAP: Record<string, string> = {
  SYS: 'SystemArchitecture',
  API: 'InterfaceContract',
  SVC: 'ServiceNode',
  MOD: 'SoftwareModule',
  CMP: 'SoftwareComponent',
  INF: 'InfrastructureNode',
  PRJ: 'ProjectInitiative',
  TSK: 'ExecutableTask',
  BUG: 'DefectTrace',
  RES: 'ResearchInquiry',
  EXP: 'EmpiricalExperiment',
  HYP: 'ScientificHypothesis',
  DAT: 'DatasetArtifact',
  DOC: 'KnowledgeDocument',
  CIT: 'CitationAnchor',
  DEC: 'ArchitecturalDecision',
  LOG: 'TelemetryLog',
  LEX: 'LexicalConcept',
  SYN: 'SynsetNode',
  CHR: 'AutonomousAgent',
  CHA: 'AutonomousAgent',
  AGT: 'AutonomousAgent',
  PLC: 'SpatialContainer',
  LOC: 'SpatialContainer',
  FCT: 'OrganizationContainer',
  ORG: 'OrganizationContainer',
  CPT: 'AbstractConcept',
  LOR: 'KnowledgeNode',
};

const VTT_LEGACY_SIGS = new Set(['MOB', 'WPN', 'ARM', 'POT']);
const VTT_FIELD_MARKERS = [
  'hp',
  'max_hp',
  'stamina',
  'mana',
  'ac',
  'armor_class',
  'insulation_type',
  'permeability_rating',
  'containment_state',
  'morphology',
  'slotted_items',
  'nested_sub_entities',
];

const INVERTED_CONTAINMENT_VERBS = new Set([
  'contains',
  'has_part',
  'hypernym_of',
  'holonym_of',
  'composed_of',
  'contains_subtype',
]);

const HIERARCHICAL_CONTAINMENT_VERBS = new Set([
  'located_in',
  'inside',
  'within',
  'in_place',
  'at_location',
  'is_a',
  'subtype_of',
  'hyponym_of',
  'instance_of',
  'kind_of',
  'part_of',
  'meronym_of',
  'component_of',
  'in_scope',
  'member_of',
  'belongs_to',
  'in_deck',
  'in_codex',
]);

function pushAxisRef(
  bucket: Partial<Record<ContainmentAxis, string[]>>,
  axis: ContainmentAxis,
  ref: string,
): void {
  const clean = ref.trim();
  if (!clean) return;
  const list = (bucket[axis] ??= []);
  if (!list.includes(clean)) list.push(clean);
}

/**
 * Projects a persisted Card Box (`CoreCardRecord` or authored entry) and its embedded
 * LoreScript v4.1 code into Odin's domain-general 5-pillar Cognitive Node ("UCS Lid")
 * with lazy domain facets and zero VTT bloat unless requested or legacy-present.
 */
export function extractCognitiveNode(
  card: ExtractableCognitiveCardInput,
  options: ExtractCognitiveNodeOptions = {},
): CognitiveNodeView {
  const fields: Record<string, unknown> =
    card.fields && typeof card.fields === 'object' && !Array.isArray(card.fields)
      ? card.fields
      : {};
  const sig = String(card.sig || card.type || fields.sig || fields.type || 'CPT')
    .trim()
    .toUpperCase();
  const rawId = card.id ?? card.nuid ?? fields.nexus_uid ?? fields.nuid ?? card.title ?? 'UNKN';
  const safeId: string | number =
    typeof rawId === 'string' || typeof rawId === 'number' ? rawId : String(rawId);
  const title = String(card.title || fields.name || safeId || 'Untitled');
  const nuidCandidate = String(
    card.nuid ||
      fields.nexus_uid ||
      fields.nuid ||
      (tryParseUID(String(rawId)) ? rawId : '') ||
      getNexusUID({ id: safeId, type: sig, title, fields }),
  );
  const loreText = typeof card.content === 'string' ? card.content : '';

  const evalRes = loreText ? evaluateLoreScript(loreText) : null;
  const tokens = evalRes?.tokens ?? [];
  const bundle = loreText ? compileUnifiedLoreScriptBundle(loreText) : null;

  const tagSet = new Set<string>();
  for (const t of card.tags ?? []) {
    const clean = String(t).replace(/^#/, '').trim();
    if (clean) tagSet.add(clean);
  }
  for (const tok of tokens) {
    if (tok.kind === 'tag') {
      const clean = tok.tag.replace(/^#/, '').trim();
      if (clean) tagSet.add(clean);
    }
  }
  for (const ts of bundle?.tagsets ?? []) {
    for (const t of ts.tags) {
      const clean = t.replace(/^#/, '').trim();
      if (clean) tagSet.add(clean);
    }
  }

  let phylum = typeof fields.phylum === 'string' && fields.phylum.trim()
    ? fields.phylum.trim()
    : DOMAIN_PHYLUM_MAP[sig] ?? '';
  if (!phylum) {
    const lexMatch = getDefaultYggdrasilLexicon().disambiguateWordSense(title);
    phylum = lexMatch?.sig ? (DOMAIN_PHYLUM_MAP[lexMatch.sig] ?? 'CognitiveConcept') : 'CognitiveConcept';
  }

  const facts: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(fields)) {
    // Explicit `<sig>_x_*` extension keys belong strictly to `facets.components['core.Custom']`.
    if (/^[a-z]{3}_x_/i.test(k)) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      facts[k] = v;
    } else if (v === null) {
      facts[k] = null;
    }
  }
  if (evalRes) {
    for (const [k, v] of Object.entries(evalRes.bindings)) {
      facts[k] = v;
    }
    for (const [k, v] of Object.entries(evalRes.stringBindings)) {
      facts[k] = v;
    }
    if (evalRes.tbdBindings) {
      for (const [k, v] of Object.entries(evalRes.tbdBindings)) {
        facts[k] = v || '[TBD]';
      }
    }
  }
  for (const tr of bundle?.traits ?? []) {
    for (const [k, v] of Object.entries(tr.attrBindings)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
        facts[k] = v;
      }
    }
  }

  const gauges: CognitiveNodeGauge[] = extractTrackers(tokens).map((tr) => {
    const rawCeil = tr.ceilingExpr.trim();
    let ceiling: number | string = rawCeil;
    if (rawCeil.startsWith('$') && evalRes) {
      const varName = rawCeil.slice(1);
      if (varName in evalRes.bindings) {
        ceiling = evalRes.bindings[varName];
      }
    } else if (/^-?\d+(?:\.\d+)?$/.test(rawCeil)) {
      ceiling = Number(rawCeil);
    }
    const saturated = typeof ceiling === 'number' && Number.isFinite(ceiling) ? tr.current >= ceiling : false;
    return {
      label: tr.label,
      current: tr.current,
      ceiling,
      ...(tr.dieFace !== null ? { dieFace: tr.dieFace } : {}),
      saturated,
    };
  });

  const valReport = validateCardFieldsAgainstTemplate(
    { sig, templateId: card.templateId, fields },
    { shadowEnabled: options.shadowEnabled },
  );
  const tbdByKey = new Map<string, CognitiveNodeTbdItem>();
  for (const q of valReport.tbdQuestions) {
    tbdByKey.set(q.field, {
      key: q.field,
      question:
        q.question ||
        getTemplateFieldQuestions(card.templateId ?? sig, q.field)[0] ||
        `What is the canonical value for "${q.field}" on "${title}"?`,
      source: 'template',
    });
  }
  for (const [k, v] of Object.entries(fields)) {
    const isTbdStr = typeof v === 'string' && /\[(?:TBD|To Be Determined)/i.test(v);
    const isTbdObj = Boolean(v && typeof v === 'object' && (v as { kind?: unknown }).kind === 'tbd');
    if ((isTbdStr || isTbdObj) && !tbdByKey.has(k)) {
      const qHint = isTbdObj && typeof (v as { question?: unknown }).question === 'string'
        ? String((v as { question?: string }).question)
        : getTemplateFieldQuestions(card.templateId ?? sig, k)[0];
      tbdByKey.set(k, {
        key: k,
        question: qHint || `Resolve [TBD] field "${k}" on "${title}".`,
        source: 'field',
      });
    }
  }
  if (evalRes?.tbdBindings) {
    for (const k of Object.keys(evalRes.tbdBindings)) {
      if (!tbdByKey.has(k)) {
        tbdByKey.set(k, {
          key: k,
          question:
            getTemplateFieldQuestions(card.templateId ?? sig, k)[0] ||
            `Resolve [TBD] LoreScript variable "$${k}" on "${title}".`,
          source: 'lorescript',
        });
      }
    }
  }
  let inlineTbdIdx = 0;
  for (const tok of tokens) {
    if (tok.kind === 'tbd') {
      inlineTbdIdx += 1;
      const key = tok.hint ? `tbd:${tok.hint}` : `inline_tbd_${inlineTbdIdx}`;
      if (!tbdByKey.has(key)) {
        tbdByKey.set(key, {
          key,
          question: tok.hint
            ? `Resolve [TBD: ${tok.hint}] on "${title}".`
            : `Resolve inline [TBD] marker #${inlineTbdIdx} on "${title}".`,
          source: 'lorescript',
        });
      }
    }
  }
  const unresolvedTbd = Array.from(tbdByKey.values());

  const openTasks: string[] = [];
  const closedRefs: string[] = [];
  const transcludedRefs: string[] = [];
  const adjacentNodes: string[] = [];
  let localCoordinates: { x: number; y: number; z?: number } | undefined;

  for (const tok of tokens) {
    if (tok.kind === 'task') {
      openTasks.push(tok.label);
    } else if (tok.kind === 'entity') {
      const clean = tok.label.split('|')[0].trim();
      if (clean && !closedRefs.includes(clean)) closedRefs.push(clean);
    } else if (tok.kind === 'embed') {
      const clean = tok.label.split('|')[0].trim();
      if (clean && !transcludedRefs.includes(clean)) transcludedRefs.push(clean);
    } else if (tok.kind === 'container_chain') {
      for (const item of tok.chain) {
        const clean = item.split('|')[0].trim();
        if (clean && !transcludedRefs.includes(clean)) transcludedRefs.push(clean);
      }
    } else if (tok.kind === 'spatial_coord' && !localCoordinates) {
      localCoordinates = { x: tok.x, y: tok.y, z: tok.z };
    }
  }

  // Boundary precedence: explicit card.boundary -> @SCOPE block -> legacy fields -> default open
  const scopeBoundary = bundle?.scopes[0];
  let boundaryState: NodeContainmentState = 'open';
  let boundaryPerms = defaultPermsForBoundaryState('open');
  let clearance: FieldVisibility = 'public';
  let shadowGated = sig === 'SEX';
  const fieldSummary =
    typeof fields.summary === 'string' && fields.summary.trim()
      ? fields.summary.trim().slice(0, 220)
      : '';
  let summaryDigest =
    fieldSummary && card.boundary?.state !== 'sealed' && card.boundary?.state !== 'isolated'
      ? fieldSummary
      : `${title} (${sig})`;

  if (card.boundary) {
    boundaryState = card.boundary.state;
    boundaryPerms = {
      epistemicPermMilli: normalizePermeabilityToMilli(card.boundary.epistemicPermMilli, defaultPermsForBoundaryState(boundaryState).epistemicPermMilli),
      causalPermMilli: normalizePermeabilityToMilli(card.boundary.causalPermMilli, defaultPermsForBoundaryState(boundaryState).causalPermMilli),
      kineticPermMilli: normalizePermeabilityToMilli(card.boundary.kineticPermMilli, defaultPermsForBoundaryState(boundaryState).kineticPermMilli),
      physicalPermMilli: normalizePermeabilityToMilli(card.boundary.physicalPermMilli, defaultPermsForBoundaryState(boundaryState).physicalPermMilli),
    };
    clearance = card.boundary.clearance ?? 'public';
    shadowGated = Boolean(card.boundary.shadowGated ?? (sig === 'SEX'));
    summaryDigest = card.boundary.summaryDigest ?? scopeBoundary?.summaryDigest ?? summaryDigest;
  } else if (scopeBoundary) {
    boundaryState = scopeBoundary.state;
    boundaryPerms = {
      epistemicPermMilli: scopeBoundary.epistemicPermMilli,
      causalPermMilli: scopeBoundary.causalPermMilli,
      kineticPermMilli: scopeBoundary.kineticPermMilli,
      physicalPermMilli: scopeBoundary.physicalPermMilli,
    };
    clearance = scopeBoundary.clearance;
    shadowGated = scopeBoundary.shadowGated || sig === 'SEX';
    summaryDigest = scopeBoundary.summaryDigest || summaryDigest;
  } else if (typeof fields.containment_state === 'string' || typeof fields.permeability_rating === 'number') {
    const rawCs = String(fields.containment_state ?? 'Open').toLowerCase();
    boundaryState =
      rawCs === 'sealed'
        ? 'sealed'
        : rawCs === 'isolated'
          ? 'isolated'
          : rawCs === 'breached'
            ? 'breached'
            : rawCs === 'ethereal' || rawCs === 'abstract'
              ? 'abstract'
              : 'open';
    boundaryPerms = defaultPermsForBoundaryState(boundaryState);
    if (typeof fields.permeability_rating === 'number') {
      const m = parseLegacyPermeabilityToMilli(fields.permeability_rating, 'percent', boundaryPerms.physicalPermMilli);
      boundaryPerms.physicalPermMilli = m;
      boundaryPerms.kineticPermMilli = m;
    }
  }

  // Topology: parentPlaceNuid + compiled LoreScript edges + persisted CoreLinkRecord[]
  const parentsByAxis: Partial<Record<ContainmentAxis, string[]>> = {};
  const childrenByAxis: Partial<Record<ContainmentAxis, string[]>> = {};
  const lateralEdges: CognitiveNodeEdge[] = [];
  const edgeDedup = new Set<string>();

  if (card.parentPlaceNuid) {
    pushAxisRef(parentsByAxis, 'spatial', card.parentPlaceNuid);
  }

  const selfLower = title.toLowerCase();
  const nuidLower = nuidCandidate.toLowerCase();
  const isSelfRef = (ref: string): boolean => {
    const r = ref.trim().toLowerCase();
    return r === nuidLower || r === selfLower;
  };

  const compiledEdges = loreText ? compileLoreScriptEdges(loreText, nuidCandidate) : [];
  for (const edge of compiledEdges) {
    const relNorm = edge.relType.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const isInv = INVERTED_CONTAINMENT_VERBS.has(relNorm);
    const isHier = HIERARCHICAL_CONTAINMENT_VERBS.has(relNorm) || isInv;

    if (isHier && (edge.axis === 'spatial' || edge.axis === 'taxonomic' || edge.axis === 'compositional' || edge.axis === 'scope')) {
      if (isInv) {
        if (isSelfRef(edge.source)) pushAxisRef(childrenByAxis, edge.axis, edge.target);
        else if (isSelfRef(edge.target)) pushAxisRef(parentsByAxis, edge.axis, edge.source);
      } else {
        if (isSelfRef(edge.source)) pushAxisRef(parentsByAxis, edge.axis, edge.target);
        else if (isSelfRef(edge.target)) pushAxisRef(childrenByAxis, edge.axis, edge.source);
      }
    }

    let otherRef = edge.authoredTarget;
    let arrow: '>>' | '<<' | '<< >>' = edge.arrow;
    let dir: EdgeDirection = edge.direction;
    if (isSelfRef(edge.authoredSource)) {
      otherRef = edge.authoredTarget;
    } else if (isSelfRef(edge.authoredTarget)) {
      otherRef = edge.authoredSource;
      if (edge.direction === 'forward') {
        dir = 'reverse';
        arrow = '<<';
      } else if (edge.direction === 'reverse') {
        dir = 'forward';
        arrow = '>>';
      }
    }
    const key = `${otherRef}:${edge.relType}:${dir}:${edge.axis}`;
    if (!edgeDedup.has(key)) {
      edgeDedup.add(key);
      lateralEdges.push({
        targetNuid: otherRef,
        relation: edge.relType,
        direction: dir,
        axis: edge.axis,
        arrow,
        ...(edge.isSecret ? { isSecret: true } : {}),
        weightMilli: edge.weightMilli,
      });
      if (!adjacentNodes.includes(otherRef) && !isSelfRef(otherRef)) {
        adjacentNodes.push(otherRef);
      }
    }
  }

  for (const link of [...(card.links ?? []), ...(options.links ?? [])]) {
    const srcSelf = isSelfRef(link.sourceNuid);
    const tgtSelf = isSelfRef(link.targetNuid);
    if (!srcSelf && !tgtSelf) continue;

    const dir: EdgeDirection = link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
    const axis: ContainmentAxis =
      normalizeContainmentAxis(link.axis) ?? classifyEdgeVerbToAxis(link.relationshipType);
    const relNorm = link.relationshipType.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const isInv = INVERTED_CONTAINMENT_VERBS.has(relNorm);
    const isHier = HIERARCHICAL_CONTAINMENT_VERBS.has(relNorm) || isInv;

    const travSrcSelf = dir === 'reverse' ? tgtSelf : srcSelf;
    const otherRef = srcSelf ? link.targetNuid : link.sourceNuid;

    if (isHier && (axis === 'spatial' || axis === 'taxonomic' || axis === 'compositional' || axis === 'scope')) {
      if (isInv) {
        if (travSrcSelf) pushAxisRef(childrenByAxis, axis, otherRef);
        else pushAxisRef(parentsByAxis, axis, otherRef);
      } else {
        if (travSrcSelf) pushAxisRef(parentsByAxis, axis, otherRef);
        else pushAxisRef(childrenByAxis, axis, otherRef);
      }
    }

    let effDir: EdgeDirection = dir;
    if (!srcSelf && tgtSelf) {
      if (dir === 'forward') effDir = 'reverse';
      else if (dir === 'reverse') effDir = 'forward';
    }
    const arrow: '>>' | '<<' | '<< >>' =
      effDir === 'bidirectional' ? '<< >>' : effDir === 'reverse' ? '<<' : '>>';
    const key = `${otherRef}:${link.relationshipType}:${effDir}:${axis}`;
    if (!edgeDedup.has(key)) {
      edgeDedup.add(key);
      lateralEdges.push({
        targetNuid: otherRef,
        relation: link.relationshipType,
        direction: effDir,
        axis,
        arrow,
        ...(link.isSecret ? { isSecret: true } : {}),
        ...(typeof link.weightMilli === 'number' ? { weightMilli: link.weightMilli } : {}),
      });
      if (!adjacentNodes.includes(otherRef) && !isSelfRef(otherRef)) {
        adjacentNodes.push(otherRef);
      }
    }
  }

  // Kinetics
  const activeRspTraces: Array<{ id: string; ppm: number; kineticMilli: number }> = [];
  for (const tr of bundle?.traces ?? []) {
    for (const s of tr.stimuli) {
      activeRspTraces.push({
        id: s.id,
        ppm: s.deltaPpm,
        kineticMilli: Math.min(FIXED_SCALE, Math.abs(s.deltaPpm)),
      });
    }
  }
  for (const s of bundle?.rspInitialStimuli ?? []) {
    if (!activeRspTraces.some((t) => t.id === s.id)) {
      activeRspTraces.push({
        id: s.id,
        ppm: s.deltaPpm,
        kineticMilli: Math.min(FIXED_SCALE, Math.abs(s.deltaPpm)),
      });
    }
  }

  let causalRiskMilli = 0;
  for (const tag of tagSet) {
    const lt = tag.toLowerCase();
    if (lt === 'degraded' || lt === 'outage' || lt === 'contradicted' || lt === 'critical') {
      causalRiskMilli = Math.max(causalRiskMilli, 700);
    } else if (lt === 'single_point_of_failure' || lt === 'bottleneck') {
      causalRiskMilli = Math.max(causalRiskMilli, 500);
    }
  }
  if (typeof facts.risk_score === 'number' && Number.isFinite(facts.risk_score)) {
    causalRiskMilli = Math.max(causalRiskMilli, Math.min(FIXED_SCALE, Math.round(facts.risk_score * 10)));
  }

  // Lazy domain facets (zero VTT bloat unless requested or legacy-present)
  const facets: CognitiveNodeFacets = {};
  const validRootSet = new Set<string>(ROOT_ENTITY_PRIMITIVES);
  if (Array.isArray(card.facets) && card.facets.length > 0) {
    const sanitized: WeightedFacetLabel[] = [];
    for (const raw of card.facets) {
      if (!raw || typeof raw.facet !== 'string' || !raw.facet.trim()) continue;
      const rootPrimitive: RootEntityPrimitive = validRootSet.has(raw.rootPrimitive)
        ? raw.rootPrimitive
        : inferRootPrimitiveFromSig(sig);
      const cleanPriors: Record<string, number> = {};
      if (raw.priorsMilli && typeof raw.priorsMilli === 'object') {
        for (const [pk, pv] of Object.entries(raw.priorsMilli)) {
          if (typeof pv === 'number' && Number.isFinite(pv)) {
            cleanPriors[pk] = clampFacetMilli(pv);
          }
        }
      }
      sanitized.push({
        facet: raw.facet.trim(),
        rootPrimitive,
        confidenceMilli: clampFacetMilli(raw.confidenceMilli),
        provenance: typeof raw.provenance === 'string' && raw.provenance.trim() ? raw.provenance.trim() : 'core-card',
        ...(Object.keys(cleanPriors).length > 0 ? { priorsMilli: cleanPriors } : {}),
      });
    }
    facets.weightedFacets =
      sanitized.length > 0
        ? sanitized
        : [
            {
              facet: sig.toLowerCase(),
              rootPrimitive: inferRootPrimitiveFromSig(sig),
              confidenceMilli: 1000,
              provenance: 'sig-derived',
            },
          ];
  } else {
    facets.weightedFacets = [
      {
        facet: sig.toLowerCase(),
        rootPrimitive: inferRootPrimitiveFromSig(sig),
        confidenceMilli: 1000,
        provenance: 'sig-derived',
      },
    ];
  }
  const derivedComps = deriveEntityComponentsOnRead(
    {
      id: safeId,
      nuid: nuidCandidate,
      templateId: card.templateId,
      title,
      sig,
      content: loreText,
      fields,
      fieldMeta: card.fieldMeta,
      components: card.components,
    },
    {
      playEnabled: options.playEnabled,
      shadowEnabled: options.shadowEnabled,
      ownedFactKeys: new Set(Object.keys(facts)),
    },
  );
  const activeCompIds = new Set(derivedComps.componentIds);
  for (const tr of bundle?.traits ?? []) {
    for (const ac of tr.addComponents) activeCompIds.add(ac);
    for (const rc of tr.removeComponents) activeCompIds.delete(rc);
  }
  const compBag: Record<string, Record<string, unknown>> = {};
  for (const cid of activeCompIds) {
    const inst = derivedComps.components[cid];
    if (inst && Object.keys(inst.fields).length > 0) {
      compBag[cid] = { ...inst.fields };
    } else if (!inst && bundle?.traits.some((tr) => tr.addComponents.includes(cid))) {
      compBag[cid] = {};
    }
  }
  if (Object.keys(compBag).length > 0) {
    facets.components = compBag;
  }

  if (
    ['SYS', 'API', 'SVC', 'MOD', 'CMP', 'INF', 'PRJ', 'TSK', 'BUG'].includes(sig) ||
    fields.public_api !== undefined ||
    fields.dependencies !== undefined ||
    fields.sla_target !== undefined ||
    fields.tech_debt !== undefined
  ) {
    facets.engineering = {
      ...(fields.public_api !== undefined ? { publicApi: fields.public_api } : {}),
      ...(fields.dependencies !== undefined ? { dependencies: fields.dependencies } : {}),
      ...(fields.tech_debt !== undefined ? { techDebt: fields.tech_debt } : {}),
      ...(fields.sla_target !== undefined ? { slaTarget: fields.sla_target } : {}),
      ...(typeof fields.rollback_ready === 'boolean' ? { rollbackReady: fields.rollback_ready } : {}),
      ...(typeof fields.owner === 'string' ? { owner: fields.owner } : {}),
    };
  }

  if (
    ['RES', 'EXP', 'HYP', 'DAT', 'DOC', 'CIT', 'LOG'].includes(sig) ||
    fields.hypothesis !== undefined ||
    fields.citations !== undefined ||
    fields.sample_size !== undefined ||
    fields.replication_status !== undefined
  ) {
    facets.research = {
      ...(fields.hypothesis !== undefined ? { hypothesis: fields.hypothesis } : {}),
      ...(fields.citations !== undefined ? { citations: fields.citations } : {}),
      ...(fields.sample_size !== undefined ? { sampleSize: fields.sample_size } : {}),
      ...(typeof fields.replication_status === 'string' ? { replicationStatus: fields.replication_status } : {}),
      ...(fields.confounders !== undefined ? { confounders: fields.confounders } : {}),
    };
  }

  if (
    ['CHR', 'CHA', 'AGT', 'FCT', 'ORG'].includes(sig) ||
    fields.primary_drive !== undefined ||
    fields.alignment !== undefined
  ) {
    facets.agency = {
      ...(typeof fields.primary_drive === 'string' ? { primaryDrive: fields.primary_drive } : {}),
      ...(typeof fields.alignment === 'string' ? { alignment: fields.alignment } : {}),
      clearance,
    };
  }

  const hasLegacyVttMarkers =
    Boolean(options.includeVttEmbodiment) ||
    VTT_LEGACY_SIGS.has(sig) ||
    VTT_FIELD_MARKERS.some((k) => k in fields);
  if (hasLegacyVttMarkers) {
    const entriesMapArg =
      options.entriesMap instanceof Map
        ? options.entriesMap
        : options.entriesMap
          ? new Map<string | number, Record<string, any>>(Object.entries(options.entriesMap))
          : undefined;
    const legacyUcs = extractUniversalContainer(
      card as Parameters<typeof extractUniversalContainer>[0],
      entriesMapArg,
    );
    const converted = fromLegacyUniversalContainer(legacyUcs);
    if (converted.facets?.vttEmbodiment) {
      facets.vttEmbodiment = converted.facets.vttEmbodiment;
    }
  }

  const identityWithoutChecksum: Omit<CognitiveNodeIdentity, 'checksum'> = {
    nuid: nuidCandidate,
    id: safeId,
    title,
    sig,
    phylum,
    tags: Array.from(tagSet).sort(),
    authority: 'authored',
    provenance: card.provenance || (typeof fields.provenance === 'string' ? fields.provenance : 'core-card'),
    ...(card.createdAt ? { createdAt: card.createdAt } : {}),
    ...(card.updatedAt ? { updatedAt: card.updatedAt } : {}),
  };

  const validIndexStatusSet = new Set<string>(LID_INDEX_STATUSES);
  const rawIndexStatus =
    typeof card.boundary?.indexStatus === 'string'
      ? card.boundary.indexStatus
      : typeof fields.indexStatus === 'string'
        ? fields.indexStatus
        : typeof fields.index_status === 'string'
          ? fields.index_status
          : '';
  const explicitIndexStatus: LidIndexStatus | undefined = validIndexStatusSet.has(rawIndexStatus)
    ? (rawIndexStatus as LidIndexStatus)
    : undefined;

  const symTrunc = fields.symbolsTruncated === true || fields.symbols_truncated === true;
  const callsTrunc = fields.callsPreviewTruncated === true || fields.calls_preview_truncated === true;
  const ksymTrunc = fields.consumedKsymsTruncated === true || fields.consumed_ksyms_truncated === true;
  const seamsTrunc = fields.seamsTruncated === true || fields.seams_truncated === true;

  const finiteNonNegInt = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : undefined;

  let coverage: LidCoverage | undefined;
  const rawCov = card.boundary?.coverage;
  if (rawCov && typeof rawCov === 'object') {
    const chk = finiteNonNegInt(rawCov.checked);
    const tot = finiteNonNegInt(rawCov.total);
    if (chk !== undefined && tot !== undefined && !(explicitIndexStatus === 'UNINDEXED' && tot === 0)) {
      coverage = { checked: chk, total: tot };
    }
  }
  if (!coverage) {
    const sKept = finiteNonNegInt(fields.symbolsKept ?? fields.symbols_kept);
    const sSeen = finiteNonNegInt(fields.symbolsSeen ?? fields.symbols_seen);
    if (symTrunc || (sKept !== undefined && sSeen !== undefined)) {
      const checked = sKept ?? finiteNonNegInt(fields.symbol_count) ?? 0;
      const total = sSeen ?? checked;
      coverage = { checked, total };
    } else if (callsTrunc) {
      const callsTotal = finiteNonNegInt(fields.callsTotalCount ?? fields.calls_total_count);
      if (callsTotal !== undefined) {
        const previewCount =
          typeof fields.calls_preview === 'string' && fields.calls_preview.trim()
            ? fields.calls_preview.split(',').map((s) => s.trim()).filter(Boolean).length
            : Math.min(6, callsTotal);
        coverage = { checked: previewCount, total: callsTotal };
      }
    } else {
      const kKept = finiteNonNegInt(fields.consumedKsymsKept ?? fields.consumed_ksyms_kept);
      const kSeen = finiteNonNegInt(fields.consumedKsymsSeen ?? fields.consumed_ksyms_seen);
      if (kKept !== undefined && kSeen !== undefined) {
        coverage = { checked: kKept, total: kSeen };
      } else {
        const seamKept = finiteNonNegInt(fields.seamsKept ?? fields.seams_kept);
        const seamSeen = finiteNonNegInt(fields.seamsSeen ?? fields.seams_seen);
        if (seamsTrunc || (seamKept !== undefined && seamSeen !== undefined)) {
          const checked = seamKept ?? (Array.isArray(fields.seams) ? fields.seams.length : 0);
          const total = seamSeen ?? checked;
          coverage = { checked, total };
        }
      }
    }
  }

  let indexStatus: LidIndexStatus;
  if (explicitIndexStatus === 'UNINDEXED') {
    indexStatus = 'UNINDEXED';
  } else if (
    explicitIndexStatus === 'TRUNCATED' ||
    symTrunc ||
    callsTrunc ||
    ksymTrunc ||
    seamsTrunc ||
    (coverage !== undefined && coverage.checked < coverage.total)
  ) {
    indexStatus = 'TRUNCATED';
  } else {
    indexStatus = 'INDEXED';
  }

  if (!coverage && indexStatus !== 'UNINDEXED') {
    coverage = { checked: 1, total: 1 };
  }

  const fidelityAcc = Object.create(null) as Record<string, LidFieldFidelity>;
  const rawFidelity = card.boundary?.fieldFidelity;
  if (rawFidelity && typeof rawFidelity === 'object') {
    for (const [fk, fv] of Object.entries(rawFidelity)) {
      if (fv === 'EXACT' || fv === 'LOSSY') {
        fidelityAcc[fk] = fv;
      }
    }
  }
  const setDefaultFidelity = (key: string, val: LidFieldFidelity) => {
    if (!Object.prototype.hasOwnProperty.call(fidelityAcc, key)) {
      fidelityAcc[key] = val;
    }
  };
  for (const exactKey of ['file_path', 'symbol_name', 'symbol_kind', 'span', 'exported']) {
    if (Object.prototype.hasOwnProperty.call(fields, exactKey) && fields[exactKey] !== undefined) {
      setDefaultFidelity(exactKey, 'EXACT');
    }
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'summary') && fields.summary !== undefined) {
    setDefaultFidelity('summary', 'LOSSY');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'members_preview') && fields.members_preview !== undefined) {
    setDefaultFidelity('members_preview', 'LOSSY');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'calls_preview') && fields.calls_preview !== undefined) {
    const hasCallsTotal = finiteNonNegInt(fields.callsTotalCount ?? fields.calls_total_count) !== undefined;
    const previewCount =
      typeof fields.calls_preview === 'string' && fields.calls_preview.trim()
        ? fields.calls_preview.split(',').map((s) => s.trim()).filter(Boolean).length
        : 0;
    setDefaultFidelity('calls_preview', callsTrunc || (!hasCallsTotal && previewCount >= 6) ? 'LOSSY' : 'EXACT');
  }
  if (symTrunc || typeof fields.symbol_count === 'number') {
    setDefaultFidelity('symbols', symTrunc ? 'LOSSY' : 'EXACT');
  }
  if (ksymTrunc || Array.isArray(fields.consumedKsyms)) {
    setDefaultFidelity('consumedKsyms', ksymTrunc ? 'LOSSY' : 'EXACT');
  }
  if (seamsTrunc || Array.isArray(fields.seams)) {
    setDefaultFidelity('seams', seamsTrunc ? 'LOSSY' : 'EXACT');
  }
  const fieldFidelity: Record<string, LidFieldFidelity> = {};
  for (const key of Object.keys(fidelityAcc).sort(compareCodeUnit)) {
    fieldFidelity[key] = fidelityAcc[key];
  }
  const answerLabel: LidAnswerLabel = resolveLidAnswerLabel({
    indexStatus,
    fieldFidelity: indexStatus === 'TRUNCATED' ? 'LOSSY' : 'EXACT',
  });

  const payloadWithoutChecksum: Omit<CognitiveNodeView, 'identity'> & {
    identity: Omit<CognitiveNodeIdentity, 'checksum'>;
  } = {
    identity: identityWithoutChecksum,
    state: {
      facts,
      gauges,
      unresolvedTbd,
      openTasks,
      ...(options.zoomDepth !== undefined ? { zoomDepth: options.zoomDepth } : {}),
    },
    boundary: {
      state: boundaryState,
      epistemicPermMilli: boundaryPerms.epistemicPermMilli,
      causalPermMilli: boundaryPerms.causalPermMilli,
      kineticPermMilli: boundaryPerms.kineticPermMilli,
      physicalPermMilli: boundaryPerms.physicalPermMilli,
      clearance,
      shadowGated,
      summaryDigest,
      rolledUpTbdCount: unresolvedTbd.length,
      rolledUpRiskMilli: causalRiskMilli,
      indexStatus,
      ...(coverage ? { coverage } : {}),
      fieldFidelity,
      answerLabel,
    },
    topology: {
      parentsByAxis,
      childrenByAxis,
      lateralEdges,
      closedRefs,
      transcludedRefs,
      ...(localCoordinates ? { localCoordinates } : {}),
      adjacentNodes,
      parentContainerId: resolveDeterministicParentContainerId(
        {
          parentPlaceNuid: (card as { parentPlaceNuid?: string | null }).parentPlaceNuid,
          fields,
          tags: card.tags,
        },
        parentsByAxis.spatial?.[0] ??
          parentsByAxis.scope?.[0] ??
          parentsByAxis.compositional?.[0] ??
          null,
      ),
      containerKind: isYggdrasilContainerKind(fields.container_kind)
        ? (fields.container_kind as YggdrasilContainerKind)
        : 'card',
    },
    kinetics: {
      activeRspTraces,
      influence: {
        tbdUncertaintyMilli: Math.min(FIXED_SCALE, unresolvedTbd.length * 250),
        causalRiskMilli,
        salienceMilli: Math.min(FIXED_SCALE, lateralEdges.length * 100 + openTasks.length * 100),
      },
      epistemicStatus: unresolvedTbd.length > 0 ? 'tbd' : 'authored',
    },
    ...(Object.keys(facets).length > 0 ? { facets } : {}),
  };

  return {
    ...payloadWithoutChecksum,
    identity: {
      ...payloadWithoutChecksum.identity,
      checksum: computeCognitiveNodeChecksum(payloadWithoutChecksum),
    },
  };
}

/**
 * Computes a fast deterministic 32-bit hash checksum for container state integrity.
 */
export { canonicalizeJson, stableJsonStringify };

export function computeContainerChecksum(container: UniversalContainer): string {
  const json = stableJsonStringify(container);
  let hash = 0;
  for (let i = 0; i < json.length; i++) {
    const char = json.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(16).padStart(8, '0').toUpperCase();
}
