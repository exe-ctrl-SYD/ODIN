// @target: /packages/core/src/ucs/extractUniversalContainer.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Extract any generic Entry or LoreCard into the canonical 10-category Universal Container and compute deterministic container checksums.

import { evaluateLoreScript, extractTrackers } from '../lorescript/loreScriptRuleset';
import { getNexusUID, tryParseUID } from '../cards/nuid';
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

  const baseContainer: UniversalContainer = {
    identity: {
      nuid,
      id: entry.id ?? 'UNKNOWN',
      title: entry.title || 'Untitled Container',
      phylum: rawType,
      sigil: parsed?.sigil || 'LOR',
      mark: parsed?.mark || 'FE',
      creator: parsed?.creator || 'SYD',
      world: parsed?.world || 'AETH',
      tags,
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
      nestedSubEntities: (Object.prototype.hasOwnProperty.call(structContents, 'nestedSubEntities')
        ? arrayField(structContents.nestedSubEntities, [])
        : arrayField(fields.sub_entities, [])
      ).map((item: any) => {
        if (entriesMap && item.id && entriesMap.has(item.id)) {
          return { ...item, container: extractUniversalContainer(entriesMap.get(item.id)!, entriesMap) };
        }
        return item;
      }),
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
      parentContainerId: fields.parent_container_id ?? struct.spatial?.parentContainerId ?? null,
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

/**
 * Computes a fast deterministic 32-bit hash checksum for container state integrity.
 */
function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonicalizeJson(nested)]),
    );
  }
  return value;
}

export function stableJsonStringify(value: unknown, space?: number): string {
  return JSON.stringify(canonicalizeJson(value), null, space);
}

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
