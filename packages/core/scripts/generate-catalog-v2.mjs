// @target: /packages/core/scripts/generate-catalog-v2.mjs [new file] | @lang: javascript | @theory: Type Theory
// @intent: Generate additive toolkit-catalog.v2.json from toolkit-catalog.v1.json with component definitions, 80+3 SIG preset bundles, canonical slots, and untouched v1 types[].

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v1Path = path.join(root, 'src', 'cards', 'toolkit-catalog.v1.json');
const v2Path = path.join(root, 'src', 'cards', 'toolkit-catalog.v2.json');
const templatesPath = path.join(root, 'src', 'cards', 'lore-templates', 'templates.json');
const referencePath = path.join(root, 'src', 'cards', 'lore-templates', 'reference.json');

const v1Catalog = JSON.parse(fs.readFileSync(v1Path, 'utf8'));
const loreTemplates = JSON.parse(fs.readFileSync(templatesPath, 'utf8'));
const loreReference = JSON.parse(fs.readFileSync(referencePath, 'utf8'));

export const COMPONENT_DEFINITIONS = [
  { id: 'core.Identity', shortName: 'Identity', name: 'Identity', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: true, shadowGated: false, structural: false, description: 'Canonical entity name, aliases, classification, kind, and summary.', canonicalSlots: ['name', 'aliases', 'summary', 'kind', 'affiliation'] },
  { id: 'core.History', shortName: 'History', name: 'History', layer: 'core', version: 1, ucs: 1, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, description: 'Origin, background, key events, provenance, and historical legacy.', canonicalSlots: ['history', 'origin'] },
  { id: 'core.Hooks', shortName: 'Hooks', name: 'Hooks', layer: 'core', version: 1, ucs: 1, default_visibility: 'author-only', mandatory: false, shadowGated: false, structural: false, description: 'Story/adventure hooks, core conflicts, stakes, and authorial dilemmas.', canonicalSlots: ['hooks', 'conflicts'] },
  { id: 'core.Themes', shortName: 'Themes', name: 'Themes', layer: 'core', version: 1, ucs: 1, default_visibility: 'author-only', mandatory: false, shadowGated: false, structural: false, description: 'Themes, symbolism, motif, and non-mature narrative resonance.', canonicalSlots: ['themes', 'role'] },
  { id: 'core.Shadow', shortName: 'Shadow', name: 'Shadow', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: true, structural: false, description: 'Opt-in mature themes with required narrative purpose framing (shadow_purpose).', canonicalSlots: ['shadow_purpose'] },
  { id: 'core.Culture', shortName: 'Culture', name: 'Culture', layer: 'core', version: 1, ucs: 8, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Customs, arts, fashion, cuisine, language, demographics, and daily life.', canonicalSlots: [] },
  { id: 'core.Place', shortName: 'Place', name: 'Place', layer: 'core', version: 1, ucs: 10, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Location, parent place, layout, terrain, landmarks, and sub-place directories.', canonicalSlots: ['parent', 'climate', 'terrain'] },
  { id: 'core.Governance', shortName: 'Governance', name: 'Governance', layer: 'core', version: 1, ucs: 8, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Rule, hierarchy, law, factions, leaders, and military structure.', canonicalSlots: ['government', 'leadership'] },
  { id: 'core.Economy', shortName: 'Economy', name: 'Economy', layer: 'core', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Trade, currency, resources, production, and defenses.', canonicalSlots: ['economy'] },
  { id: 'core.Physical', shortName: 'Physical', name: 'Physical', layer: 'core', version: 1, ucs: 4, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Physical form, appearance, materials, construction, and sensory presentation.', canonicalSlots: ['appearance'] },
  { id: 'core.Ecology', shortName: 'Ecology', name: 'Ecology', layer: 'core', version: 1, ucs: 5, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Habitat, food web, life cycle, flora, fauna, and harvestables.', canonicalSlots: [] },
  { id: 'core.Relationships', shortName: 'Relationships', name: 'Relationships', layer: 'core', version: 1, ucs: 8, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, description: 'Narrative allies, rivals, family, romances, and organizational ties.', canonicalSlots: ['relationships'] },
  { id: 'core.Celestial', shortName: 'Celestial', name: 'Celestial', layer: 'core', version: 1, ucs: 10, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Orbital, stellar, planetary, and astronomical metrics.', canonicalSlots: [] },
  { id: 'core.Secrets', shortName: 'Secrets', name: 'Secrets', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: false, structural: false, description: 'Hidden truths, conspirators, contraband access, and forbidden knowledge.', canonicalSlots: ['secrets'] },
  { id: 'core.Capabilities', shortName: 'Capabilities', name: 'Capabilities', layer: 'core', version: 1, ucs: 2, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, description: 'Descriptive skills, prowess, magical feats, and technological aptitude.', canonicalSlots: [] },
  { id: 'core.StoryStructure', shortName: 'StoryStructure', name: 'StoryStructure', layer: 'core', version: 1, ucs: 1, default_visibility: 'author-only', mandatory: false, shadowGated: false, structural: false, description: 'POV, goal vs obstacle, beats, value shifts, and chapter/arc plotting.', canonicalSlots: [] },
  { id: 'core.Belief', shortName: 'Belief', name: 'Belief', layer: 'core', version: 1, ucs: 8, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Doctrine, deities, theology, rituals, priesthood, and cosmology.', canonicalSlots: [] },
  { id: 'core.Esoteric', shortName: 'Esoteric', name: 'Esoteric', layer: 'core', version: 1, ucs: 2, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, description: 'Magic/tech source, activation, fuel costs, limits, and repercussions.', canonicalSlots: ['fuel_cost'] },
  { id: 'core.Mind', shortName: 'Mind', name: 'Mind', layer: 'core', version: 1, ucs: 6, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, description: 'Personality traits, motivations, values, fears, and disposition.', canonicalSlots: ['motivations', 'traits'] },
  { id: 'core.Contents', shortName: 'Contents', name: 'Contents', layer: 'core', version: 1, ucs: 9, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Possessions, equipment, artifacts, and harvestable inventory text.', canonicalSlots: [] },
  // Character Add-on Components (§10.2)
  { id: 'core.Physiology', shortName: 'Physiology', name: 'Physiology', layer: 'core', version: 1, ucs: 4, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, originSig: 'PHY', description: 'Detailed anatomical form, visage, limbs, appendages, and biological vulnerabilities.', canonicalSlots: [] },
  { id: 'core.Psyche', shortName: 'Psyche', name: 'Psyche', layer: 'core', version: 1, ucs: 6, default_visibility: 'known-to-related', mandatory: false, shadowGated: false, structural: false, originSig: 'PSY', description: 'Deep psychological temperament, desires, fears, beliefs, and defense mechanisms.', canonicalSlots: ['motivations', 'traits'] },
  { id: 'core.Behavior', shortName: 'Behavior', name: 'Behavior', layer: 'core', version: 1, ucs: 7, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, originSig: 'BEH', description: 'Posture, verbal/non-verbal communication style, and social demeanor.', canonicalSlots: [] },
  { id: 'core.Intimacy', shortName: 'Intimacy', name: 'Intimacy', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: true, structural: false, originSig: 'SEX', description: 'Shadow-gated relational intimacy, desire, boundaries, and emotional dynamics.', canonicalSlots: [] },
  // Structural Components
  { id: 'core.Chronology', shortName: 'Chronology', name: 'Chronology', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: false, shadowGated: false, structural: true, description: 'World calendar dates, $TICK anchors, eras, and causal chronology.', canonicalSlots: [] },
  { id: 'core.Knowledge', shortName: 'Knowledge', name: 'Knowledge', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: false, structural: true, description: 'Huginn epistemic beliefs, witnessed facts, and attested truths.', canonicalSlots: [] },
  { id: 'core.Intent', shortName: 'Intent', name: 'Intent', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: false, structural: true, description: 'Norn active goal, planned steps, and intention metadata.', canonicalSlots: [] },
  { id: 'core.Drives', shortName: 'Drives', name: 'Drives', layer: 'core', version: 1, ucs: 6, default_visibility: 'hidden', mandatory: false, shadowGated: false, structural: true, description: 'Integer drive vector (safety, belonging, curiosity, etc.) for deterministic Norn planning.', canonicalSlots: [] },
  { id: 'core.Presentation', shortName: 'Presentation', name: 'Presentation', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: false, shadowGated: false, structural: true, description: 'Visual card presentation keys (sys_card_* artwork and theme settings).', canonicalSlots: [] },
  { id: 'core.Custom', shortName: 'Custom', name: 'Custom', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: false, shadowGated: false, structural: true, description: 'Unregistered custom fields (<sig>_x_<slug>) awaiting catalog adoption.', canonicalSlots: [] },
  // Personal & Research Components (§10.3)
  { id: 'core.Sources', shortName: 'Sources', name: 'Sources', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Auditable links and citations pointing to Reference (REF) cards.', canonicalSlots: ['sources'] },
  { id: 'core.Citation', shortName: 'Citation', name: 'Citation', layer: 'core', version: 1, ucs: 1, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Bibliographic locator, publisher, access date, reliability, and rights.', canonicalSlots: ['locator'] },
  { id: 'software.Interface', shortName: 'Interface', name: 'Interface', layer: 'software', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Software module exports, API contracts, and dependency surface.', canonicalSlots: ['exports'] },
  { id: 'core.Technology', shortName: 'Technology', name: 'Technology', layer: 'core', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Hardware, engineering, lost tech, biotech, and technological systems.', canonicalSlots: [] },
  // Play & Ruleset Components (dormant in core when play is disabled)
  { id: 'play.Rules', shortName: 'Rules', name: 'play.Rules', layer: 'play', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Tabletop rules text for RPG/RUL/MEC/CMB/INV presets.', canonicalSlots: [] },
  { id: 'play.Actions', shortName: 'Actions', name: 'play.Actions', layer: 'play', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Game action economy, casting time, attack, and damage definitions.', canonicalSlots: [] },
  { id: 'play.Loot', shortName: 'Loot', name: 'play.Loot', layer: 'play', version: 1, ucs: 9, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Treasure tables, monetary values, and mechanical rewards.', canonicalSlots: [] },
  { id: 'play.Progression', shortName: 'Progression', name: 'play.Progression', layer: 'play', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Character class levels, subclasses, prerequisites, and progression tiers.', canonicalSlots: [] },
  { id: 'play.Stats', shortName: 'Stats', name: 'play.Stats', layer: 'play', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Numeric stat-block attributes, defenses, CR/DC, and resistance tables.', canonicalSlots: [] },
  { id: 'play.Encounter', shortName: 'Encounter', name: 'play.Encounter', layer: 'play', version: 1, ucs: 2, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Combat encounter threat roles, traps, disarm DCs, and tactical arenas.', canonicalSlots: [] },
  { id: 'play.Conditions', shortName: 'Conditions', name: 'play.Conditions', layer: 'play', version: 1, ucs: 3, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Status conditions, afflictions, application, and removal symptoms.', canonicalSlots: [] },
  { id: 'wound.Vitals', shortName: 'Vitals', name: 'wound.Vitals', layer: 'ruleset', version: 1, ucs: 3, default_visibility: 'public', mandatory: false, shadowGated: false, structural: false, description: 'Wound ruleset $BI, Latency, Snap, and Tick Line resource descriptors.', canonicalSlots: [] },
];

// §10.3 hand-corrected exact field -> component assignments
const EXPLICIT_FIELD_OVERRIDES = {
  // CHA (33 fields)
  cha_character_s_full_name: 'core.Identity',
  cha_aliases_nicknames: 'core.Identity',
  cha_age_gender_race_species: 'core.Identity',
  cha_affiliations_occupation: 'core.Identity',
  cha_birthplace_current_residence: 'core.Identity',
  cha_height_weight_build: 'core.Physical',
  cha_hair_eyes: 'core.Physical',
  cha_distinguishing_features: 'core.Physical',
  cha_common_attire_style: 'core.Physical',
  cha_core_personality_traits: 'core.Mind',
  cha_strengths_weaknesses_flaws: 'core.Mind',
  cha_motivations_goals_fears_phobias: 'core.Mind',
  cha_values_beliefs: 'core.Mind',
  cha_quirks_mannerisms_overall_disposition: 'core.Mind',
  cha_early_life_childhood: 'core.History',
  cha_significant_life_events_turning_points: 'core.History',
  cha_education_training: 'core.History',
  cha_major_conflicts_challenges_faced: 'core.History',
  cha_connections_to_specific_lore_myths: 'core.History',
  cha_combat_prowess: 'core.Capabilities',
  cha_magical_abilities: 'core.Capabilities',
  cha_technological_expertise: 'core.Capabilities',
  cha_other_skills: 'core.Capabilities',
  cha_primary_weapons_armor: 'core.Contents',
  cha_key_items_artifacts: 'core.Contents',
  cha_key_relationships: 'core.Relationships',
  cha_family_friends_allies: 'core.Relationships',
  cha_rivals_enemies: 'core.Relationships',
  cha_romantic_interests: 'core.Relationships',
  cha_influence_of_specific_events_locations: 'core.Relationships',
  cha_associated_religions_beliefs: 'core.Relationships',
  cha_primary_role_in_the_story: 'core.Themes',
  cha_key_themes_represented: 'core.Themes',

  // LOC (23 fields)
  loc_name: 'core.Identity',
  loc_settlement_type: 'core.Identity',
  loc_parent_region: 'core.Identity',
  loc_gm_s_summary: 'core.Identity',
  loc_layout_infrastructure: 'core.Place',
  loc_demographics: 'core.Place',
  loc_districts_wards: 'core.Place',
  loc_major_landmarks: 'core.Place',
  loc_key_establishments: 'core.Place',
  loc_adventure_sites: 'core.Place',
  loc_government: 'core.Governance',
  loc_leader_s: 'core.Governance',
  loc_law_order: 'core.Governance',
  loc_key_factions: 'core.Governance',
  loc_crime_underworld: 'core.Governance',
  loc_society_culture: 'core.Culture',
  loc_public_life: 'core.Culture',
  loc_arts_entertainment: 'core.Culture',
  loc_economy: 'core.Economy',
  loc_defenses: 'core.Economy',
  loc_brief_history: 'core.History',
  loc_core_conflicts: 'core.Hooks',
  loc_thematic_resonance: 'core.Themes',

  // ITM (12 fields)
  itm_item_name_designations: 'core.Identity',
  itm_type_of_item: 'core.Identity',
  itm_quantity_uniqueness: 'core.Contents',
  itm_visual_appearance: 'core.Physical',
  itm_materials_construction: 'core.Physical',
  itm_sensory_details: 'core.Physical',
  itm_originating_culture_impression: 'core.History',
  itm_intended_purpose_common_uses: 'core.History',
  itm_known_history_provenance: 'core.History',
  itm_sentimental_symbolic_value: 'core.History',
  itm_economic_social_significance: 'core.History',
  itm_secrets_or_hidden_aspects: 'core.Secrets',

  // IMA (12 fields)
  ima_item_name_designations: 'core.Identity',
  ima_rarity_classification: 'core.Identity',
  ima_basic_description_appearance: 'core.Physical',
  ima_sentience_alignment: 'core.Mind',
  ima_primary_attuned_property: 'core.Esoteric',
  ima_secondary_properties: 'core.Esoteric',
  ima_activation_method: 'core.Esoteric',
  ima_limitations_costs: 'core.Esoteric',
  ima_creator_origin: 'core.History',
  ima_known_history_owners: 'core.History',
  ima_current_location: 'core.Place',
  ima_moral_dilemmas: 'core.Hooks',

  // MGS (25 fields)
  mgs_system_name: 'core.Identity',
  mgs_overall_aesthetic: 'core.Identity',
  mgs_power_level: 'core.Identity',
  mgs_public_knowledge_acceptance: 'core.Culture',
  mgs_users_of_magic: 'core.Culture',
  mgs_restrictions_limitations: 'core.Esoteric',
  mgs_source_of_magic: 'core.Esoteric',
  mgs_method_of_activation: 'core.Esoteric',
  mgs_fuel_cost_of_magic: 'core.Esoteric',
  mgs_learning_process: 'core.Esoteric',
  mgs_types_of_magic_spells: 'core.Esoteric',
  mgs_casting_speed: 'core.Esoteric',
  mgs_range_duration: 'core.Esoteric',
  mgs_complexity_interactions: 'core.Esoteric',
  mgs_physical_mental_limitations: 'core.Esoteric',
  mgs_ethical_limitations: 'core.Esoteric',
  mgs_magical_repercussions: 'core.Esoteric',
  mgs_environmental_impact: 'core.Esoteric',
  mgs_countermeasures_weaknesses: 'core.Esoteric',
  mgs_origin_history: 'core.History',
  mgs_role_in_society: 'core.History',
  mgs_status_regulation: 'core.History',
  mgs_impact_on_economy_religion: 'core.History',
  mgs_visual_manifestations: 'core.Physical',
  mgs_sound_smell_sensation: 'core.Physical',

  // FOE (12 fields)
  foe_canonical_name_lore_link: 'core.Identity',
  foe_intelligence_tactics: 'core.Mind',
  foe_morale_inter_species_coordination: 'core.Culture',
  foe_lair_allies_environment: 'core.Place',
  foe_nature_of_hostility_brutality: 'core.Shadow',
  foe_treasure_harvestable_components: 'core.Contents',
  foe_core_attributes_defenses: 'play.Stats',
  foe_vulnerabilities_resistances: 'play.Stats',
  foe_threat_level_combat_role: 'play.Encounter',
  foe_offensive_capabilities_special_traits: 'play.Actions',
  foe_identification_dcs_narrative_weaknesses: 'play.Rules',
  foe_variants_best_practices: 'play.Rules',

  // SCN (10 fields)
  scn_scene_name_logline: 'core.Identity',
  scn_pov_setting: 'core.StoryStructure',
  scn_goal_vs_obstacle: 'core.StoryStructure',
  scn_core_conflict: 'core.StoryStructure',
  scn_the_beats: 'core.StoryStructure',
  scn_value_shift: 'core.StoryStructure',
  scn_scene_goal_thematic_resonance: 'core.Themes',
  scn_inclusions: 'core.Themes',
  scn_thematic_expression: 'core.Themes',
  scn_post_scene_checklist: 'core.Themes',

  // Profile add-ons mature overrides -> Shadow
  phy_sexual_characteristics_primary_secondary: 'core.Shadow',
  psy_childhood_trauma_significant_events: 'core.Shadow',
  beh_intimate_sexual_contexts: 'core.Shadow',
  beh_violence_power_dynamics: 'core.Shadow',
  beh_vice_or_addiction: 'core.Shadow',
};

const EXPLICIT_CANONICAL_SLOTS = {
  // Identity.name
  cha_character_s_full_name: 'name',
  loc_name: 'name',
  mgs_system_name: 'name',
  pln_planet_name: 'name',
  itm_item_name_designations: 'name',
  ima_item_name_designations: 'name',
  foe_canonical_name_lore_link: 'name',
  scn_scene_name_logline: 'name',
  sec_region_name_designation: 'name',
  cul_culture_name_designations: 'name',
  per_full_name: 'name',
  mod_module_name: 'name',
  ref_title: 'name',
  // Identity.aliases
  cha_aliases_nicknames: 'aliases',
  per_aliases: 'aliases',
  // Identity.summary
  loc_gm_s_summary: 'summary',
  sec_gm_s_summary: 'summary',
  // General Purpose & Technology canonical slots
  org_name: 'name',
  prj_name: 'name',
  cpt_term: 'name',
  tec_technology_name_designations: 'name',
  ltc_technology_name_designations: 'name',
  bio_biotechnology_name_designations: 'name',
  // Place.parent
  loc_parent_region: 'parent',
  pln_system_link: 'parent',
  // Esoteric.fuel_cost
  mgs_fuel_cost_of_magic: 'fuel_cost',
};

const FIELD_SHORT_ALIASES = {
  cha_motivations_goals_fears_phobias: ['motivations', 'goals', 'fears', 'phobias'],
  psy_primary_motivation_desires: ['motivations', 'desires'],
  cha_core_personality_traits: ['traits', 'personality_traits'],
  psy_dominant_traits_temperament: ['traits', 'temperament'],
  cha_hair_eyes: ['hair_eyes'],
  loc_parent_region: ['parent_region', 'parent'],
  mgs_fuel_cost_of_magic: ['fuel_cost'],
};

function deriveFieldAliases(key, sig) {
  const aliases = new Set();
  const prefix = `${sig.toLowerCase()}_`;
  const shortKey = key.startsWith(prefix) ? key.slice(prefix.length) : key;
  aliases.add(shortKey);

  const explicitList = FIELD_SHORT_ALIASES[key];
  if (explicitList) {
    for (const a of explicitList) aliases.add(a);
  }
  const slot = EXPLICIT_CANONICAL_SLOTS[key];
  if (slot) aliases.add(slot);

  return Array.from(aliases);
}

function classifyField(sig, sectionLabel, field) {
  if (EXPLICIT_FIELD_OVERRIDES[field.key]) {
    return EXPLICIT_FIELD_OVERRIDES[field.key];
  }

  const keyLower = field.key.toLowerCase();
  const secLower = sectionLabel.toLowerCase();
  const labelLower = field.label.toLowerCase();
  const text = `${secLower} ${labelLower} ${keyLower}`;

  // Character add-on SIGs (non-Shadow fields already checked above)
  if (sig === 'PHY') return 'core.Physiology';
  if (sig === 'PSY') return 'core.Psyche';
  if (sig === 'BEH') return 'core.Behavior';
  if (sig === 'SEX') return 'core.Intimacy';

  // Mature themes -> Shadow (§10.10)
  if (
    /mature\s+theme|violence|cruelty|abuse|oppression|exploitation|trafficking|addiction|vice|trauma|taboo|darkness|dread|sexuality|illicit|hostility.*brutality|body_autonomy|death_grief/.test(text)
  ) {
    return 'core.Shadow';
  }

  // Secrets
  if (/secret|conspirator|forbidden|hidden_aspect|access_secrecy|clandestine|unseen_hand/.test(text)) {
    return 'core.Secrets';
  }

  // TTRPG Homebrew category -> play.* components
  const playSigs = new Set([
    'RPG', 'CLS', 'CMB', 'RUL', 'INV', 'SPD', 'QST', 'SKL', 'FET', 'MEC',
    'ENC', 'FOE', 'NPC', 'TRP', 'PZL', 'TRS', 'CND', 'AFL', 'BIA', 'VEH',
  ]);
  if (playSigs.has(sig)) {
    if (/(?:^|_)(?:name|title|summary|type|classification|overview|designation)(?:_|$)/.test(keyLower) && !/trap|condition|affliction/.test(keyLower)) {
      return 'core.Identity';
    }
    if (/treasure|loot|reward|hoard|gp|gold|harvestable/.test(text)) return 'play.Loot';
    if (/condition|affliction|symptom|disease|poison|cure|removal/.test(text)) return 'play.Conditions';
    if (/level|class_feature|subclass|prerequisite|progression|tier/.test(text)) return 'play.Progression';
    if (/stat|attribute|defense|hp|ac|cr|dc|vulnerability|resistance|modifier|hull|armor/.test(text) && !/trap|disarm|detection/.test(text)) return 'play.Stats';
    if (/encounter|threat_role|tactic|arena|trap|disarm|trigger|detection_dc|puzzle/.test(text)) return 'play.Encounter';
    if (/action|activation|range|duration|casting|attack|damage|spell|ability|maneuver/.test(text)) return 'play.Actions';
    if (/lore|history|origin|flavor|narrative|story_hook/.test(text)) return sig === 'QST' ? 'core.Hooks' : 'core.History';
    return 'play.Rules';
  }

  // Identity names/titles/summaries
  if (
    /(?:_name(?:_|$)|_title(?:_|$)|_full_name$|_alias|_nicknames|_designation|_summary$|gm_s_summary|_type_of_|_classification$)/.test(keyLower) ||
    /^(?:I\.|Basic|Core .* Data|Identification)/.test(sectionLabel) && /name|type|category|summary|alias|affiliation|classification/.test(labelLower)
  ) {
    return 'core.Identity';
  }

  // Celestial
  if (['SEC', 'SYS', 'STR', 'PLN', 'SAT', 'POI'].includes(sig) && /orbit|star|planet|moon|ring|astrosphere|atmosphere|geology|hydrosphere|galaxy|sector|stellar|celestial|system_link|metrics/.test(text)) {
    return 'core.Celestial';
  }

  // Chronology
  if (sig === 'CAL' || /calendar|epoch|\bera\b|month|solstice|equinox|reckoning|timekeeping|timeline/.test(text)) {
    return 'core.Chronology';
  }

  // Narrative StoryStructure vs Themes vs Hooks
  if (['NAR', 'ARC', 'EVO', 'CHP', 'SCN', 'THM'].includes(sig)) {
    if (/hook|conflict|inciting|climax|dilemma|stake/.test(text)) return 'core.Hooks';
    if (/theme|symbol|motif|resonance|thesis/.test(text)) return 'core.Themes';
    return 'core.StoryStructure';
  }

  // Domain buckets
  if (/story_hook|adventure_hook|plot_hook|core_conflict|myster|stake|dilemma/.test(text)) return 'core.Hooks';
  if (/theme|symbol|motif|resonance|role_in_the_story/.test(text)) return 'core.Themes';
  if (/history|origin|background|provenance|legacy|ancient|pivotal_event|turning_point|early_life/.test(text)) return 'core.History';
  if (/belief|religion|faith|deity|pantheon|theology|ritual|worship|priesthood|doctrine|dogma|creed|cosmology|taboo/.test(text)) return 'core.Belief';
  if (/esoteric|magic|spell|ritual|mana|aether|activation|fuel_cost|casting|repercussion|countermeasure|leyline|arcane/.test(text)) return 'core.Esoteric';
  if (/government|hierarchy|law|justice|leadership|military|faction|ruling|statute|magistrate|regulation|defenses/.test(text)) return 'core.Governance';
  if (/economy|commerce|trade|currency|resource|production|contraband|tariff|wealth|market|medium_of_exchange/.test(text)) return 'core.Economy';
  if (/ecology|habitat|food_web|life_cycle|harvestable|biodiversity|flora|fauna|biome|ecosystem|climate|sapient_species/.test(text)) return 'core.Ecology';
  if (/location|parent_region|layout|terrain|district|landmark|establishment|adventure_site|lair|settlement|geography|spatial/.test(text)) return 'core.Place';
  if (/relationship|ally|allies|rival|enemy|family|kinship|romantic|association/.test(text)) return 'core.Relationships';
  if (/personality|temperament|motivation|fear|phobia|mental|mind|intelligence|morale|sentience|alignment|disposition/.test(text)) return 'core.Mind';
  if (/capability|capabilities|prowess|skill|expertise|power|aptitude/.test(text)) return 'core.Capabilities';
  if (/possession|equipment|weapon|armor|inventory|quantity|artifact|contents/.test(text)) return 'core.Contents';
  if (/appearance|visual|height|weight|build|hair|eyes|material|construction|sensory|sound|smell|taste|aesthetic|attire|fashion/.test(text)) return 'core.Physical';
  if (/culture|custom|art|language|education|entertainment|culinary|public_life|demographic|society/.test(text)) return 'core.Culture';

  return 'core.History';
}

const fieldDefinitionsByKey = new Map();
const presets = {};

for (const typeDef of v1Catalog.types) {
  const sig = typeDef.sig.toUpperCase();
  const componentSet = new Set(['core.Identity']);
  const extensionFields = {};
  const sectionLayout = [];

  for (const section of typeDef.sections) {
    const fieldKeys = [];
    for (const field of section.fields) {
      const compId = classifyField(sig, section.label, field);
      componentSet.add(compId);
      fieldKeys.push(field.key);

      const canonicalSlot = EXPLICIT_CANONICAL_SLOTS[field.key] ?? null;
      const aliases = deriveFieldAliases(field.key, sig);

      fieldDefinitionsByKey.set(field.key, {
        key: field.key,
        label: field.label,
        type: 'richtext',
        multiline: Boolean(field.multiline),
        guidance: field.guidance ?? '',
        componentId: compId,
        originSig: sig,
        canonicalSlot,
        aliases,
      });

      if (!extensionFields[compId]) extensionFields[compId] = [];
      extensionFields[compId].push(field.key);
    }
    sectionLayout.push({
      label: section.label,
      fields: fieldKeys,
    });
  }

  const optional = [];
  if (sig === 'CHA') {
    optional.push('core.Secrets', 'core.Esoteric', 'core.Shadow', 'core.Physiology', 'core.Psyche', 'core.Behavior', 'core.Intimacy', 'play.Stats', 'wound.Vitals');
    componentSet.add('core.Knowledge');
    componentSet.add('core.Intent');
    componentSet.add('core.Chronology');
  } else if (sig === 'LOC') {
    optional.push('core.Secrets', 'core.Ecology', 'core.Belief');
  } else if (sig === 'ITM') {
    optional.push('core.Esoteric', 'core.Capabilities', 'core.Hooks');
  }

  presets[sig] = {
    sig,
    label: typeDef.label,
    category: typeDef.category,
    sourceHeading: typeDef.sourceHeading,
    components: Array.from(componentSet),
    optional,
    extensions: extensionFields,
    section_layout: sectionLayout,
  };
}

// Add 3 Personal & Research presets: PER, MOD, REF (§10.3)
const EXTRA_PRESETS = [
  {
    sig: 'PER',
    label: 'Person (Memoir / Biography)',
    category: 'Personal & Research',
    sourceHeading: 'Personal & Research Dossier (PER)',
    optional: ['core.Physiology', 'core.Psyche', 'core.Behavior', 'core.Intimacy', 'core.Shadow'],
    sections: [
      {
        label: 'I. Person Identity & Relation',
        fields: [
          { key: 'per_full_name', label: 'Full Name', multiline: false, componentId: 'core.Identity', canonicalSlot: 'name', aliases: ['full_name', 'name'] },
          { key: 'per_aliases', label: 'Aliases & Nicknames', multiline: false, componentId: 'core.Identity', canonicalSlot: 'aliases', aliases: ['aliases'] },
          { key: 'per_relation_to_author', label: 'Relation to Author / Subject', multiline: false, componentId: 'core.Identity', canonicalSlot: 'summary', aliases: ['relation', 'summary'] },
        ],
      },
      {
        label: 'II. Physical, Mind & History',
        fields: [
          { key: 'per_physical_notes', label: 'Physical Presence', multiline: true, componentId: 'core.Physical', canonicalSlot: null, aliases: ['physical_notes'] },
          { key: 'per_mind_temperament', label: 'Personality & Voice', multiline: true, componentId: 'core.Mind', canonicalSlot: null, aliases: ['temperament'] },
          { key: 'per_relationships', label: 'Family & Associates', multiline: true, componentId: 'core.Relationships', canonicalSlot: null, aliases: ['relationships'] },
          { key: 'per_biography', label: 'Life History', multiline: true, componentId: 'core.History', canonicalSlot: null, aliases: ['biography'] },
          { key: 'per_chronology', label: 'Birth & Key Dates', multiline: true, componentId: 'core.Chronology', canonicalSlot: null, aliases: ['dates'] },
        ],
      },
      {
        label: 'III. Epistemics, Secrets & Sources',
        fields: [
          { key: 'per_author_knowledge', label: 'What Was Known & When', multiline: true, componentId: 'core.Knowledge', canonicalSlot: null, aliases: ['author_knowledge'] },
          { key: 'per_private_secrets', label: 'Private / Family Secrets', multiline: true, componentId: 'core.Secrets', canonicalSlot: null, aliases: ['secrets'] },
          { key: 'per_sources', label: 'Source Citations (REF Links)', multiline: true, componentId: 'core.Sources', canonicalSlot: 'sources', aliases: ['sources'] },
        ],
      },
    ],
  },
  {
    sig: 'MOD',
    label: 'Code Module',
    category: 'Personal & Research',
    sourceHeading: 'Software & System Modules (MOD)',
    optional: [],
    sections: [
      {
        label: 'I. Module Identity',
        fields: [
          { key: 'mod_module_name', label: 'Module Name', multiline: false, componentId: 'core.Identity', canonicalSlot: 'name', aliases: ['module_name', 'name'] },
          { key: 'mod_path', label: 'Package / File Path', multiline: false, componentId: 'core.Identity', canonicalSlot: null, aliases: ['path'] },
          { key: 'mod_owner', label: 'Owner / Maintainer', multiline: false, componentId: 'core.Identity', canonicalSlot: null, aliases: ['owner'] },
        ],
      },
      {
        label: 'II. Architecture & Contracts',
        fields: [
          { key: 'mod_dependencies', label: 'Depends-On / Used-By', multiline: true, componentId: 'core.Relationships', canonicalSlot: null, aliases: ['dependencies'] },
          { key: 'mod_exports_contracts', label: 'Exports & Public Contracts', multiline: true, componentId: 'software.Interface', canonicalSlot: 'exports', aliases: ['exports', 'contracts'] },
          { key: 'mod_changelog', label: 'Decision Log & Changelog', multiline: true, componentId: 'core.History', canonicalSlot: null, aliases: ['changelog'] },
          { key: 'mod_planned_work', label: 'Planned Work & Intent', multiline: true, componentId: 'core.Intent', canonicalSlot: null, aliases: ['planned_work'] },
          { key: 'mod_known_hazards', label: 'Known Hazards & Edge Cases', multiline: true, componentId: 'core.Secrets', canonicalSlot: null, aliases: ['hazards'] },
          { key: 'mod_releases', label: 'Release Chronology', multiline: true, componentId: 'core.Chronology', canonicalSlot: null, aliases: ['releases'] },
          { key: 'mod_sources', label: 'References & Design Docs', multiline: true, componentId: 'core.Sources', canonicalSlot: 'sources', aliases: ['sources'] },
        ],
      },
    ],
  },
  {
    sig: 'REF',
    label: 'Reference / Source',
    category: 'Personal & Research',
    sourceHeading: 'Reference & Citation Registry (REF)',
    optional: [],
    sections: [
      {
        label: 'I. Work Identification',
        fields: [
          { key: 'ref_title', label: 'Document Title', multiline: false, componentId: 'core.Identity', canonicalSlot: 'name', aliases: ['title', 'name'] },
          { key: 'ref_author', label: 'Author / Creator', multiline: false, componentId: 'core.Identity', canonicalSlot: null, aliases: ['author'] },
          { key: 'ref_kind', label: 'Source Kind', multiline: false, componentId: 'core.Identity', canonicalSlot: null, aliases: ['kind'] },
          { key: 'ref_date', label: 'Publication / Origin Date', multiline: false, componentId: 'core.Chronology', canonicalSlot: null, aliases: ['date'] },
        ],
      },
      {
        label: 'II. Citation, Provenance & Attestation',
        fields: [
          { key: 'ref_publisher', label: 'Publisher / Repository', multiline: false, componentId: 'core.Citation', canonicalSlot: null, aliases: ['publisher'] },
          { key: 'ref_locator_url', label: 'Locator / Archive URL', multiline: false, componentId: 'core.Citation', canonicalSlot: 'locator', aliases: ['locator', 'url'] },
          { key: 'ref_accessed_rights', label: 'Accessed Date, Reliability & Rights', multiline: true, componentId: 'core.Citation', canonicalSlot: null, aliases: ['reliability', 'rights'] },
          { key: 'ref_provenance', label: 'Provenance & Chain of Custody', multiline: true, componentId: 'core.History', canonicalSlot: null, aliases: ['provenance'] },
          { key: 'ref_citations', label: 'Cites / Cited-By', multiline: true, componentId: 'core.Relationships', canonicalSlot: null, aliases: ['cites'] },
          { key: 'ref_attestations', label: 'What This Source Attests', multiline: true, componentId: 'core.Knowledge', canonicalSlot: null, aliases: ['attestations'] },
        ],
      },
    ],
  },
];

for (const extra of EXTRA_PRESETS) {
  const componentSet = new Set(['core.Identity']);
  const extensionFields = {};
  const sectionLayout = [];
  for (const section of extra.sections) {
    const fieldKeys = [];
    for (const f of section.fields) {
      componentSet.add(f.componentId);
      fieldKeys.push(f.key);
      fieldDefinitionsByKey.set(f.key, {
        key: f.key,
        label: f.label,
        type: 'richtext',
        multiline: f.multiline,
        guidance: '',
        componentId: f.componentId,
        originSig: extra.sig,
        canonicalSlot: f.canonicalSlot,
        aliases: f.aliases,
      });
      if (!extensionFields[f.componentId]) extensionFields[f.componentId] = [];
      extensionFields[f.componentId].push(f.key);
    }
    sectionLayout.push({ label: section.label, fields: fieldKeys });
  }
  presets[extra.sig] = {
    sig: extra.sig,
    label: extra.label,
    category: extra.category,
    sourceHeading: extra.sourceHeading,
    components: Array.from(componentSet),
    optional: extra.optional,
    extensions: extensionFields,
    section_layout: sectionLayout,
  };
}

// Add Shadow's mandatory framing field definition
fieldDefinitionsByKey.set('shadow_purpose', {
  key: 'shadow_purpose',
  label: 'Shadow Purpose (Story Framing)',
  type: 'text',
  multiline: true,
  guidance: 'Why this darkness is in the story, what it costs, and what it illuminates ([TBD] allowed).',
  componentId: 'core.Shadow',
  originSig: 'CORE',
  canonicalSlot: 'shadow_purpose',
  aliases: ['shadow_purpose'],
  shadowFlag: true,
});

// Integrate all 105 canonical templates and 2,970 dotted paths from lore-templates/templates.json
const COMPONENT_TEMPLATE_MAP = {
  'physiological-profile': 'core.Physiology',
  'psychological-profile': 'core.Psyche',
  'behavioral-profile': 'core.Behavior',
  'sexuality-profile': 'core.Intimacy',
};
const COMPONENT_LEGACY_SIG = {
  'physiological-profile': 'PHY',
  'psychological-profile': 'PSY',
  'behavioral-profile': 'BEH',
  'sexuality-profile': 'SEX',
};

function classifyTemplateLibraryField(tpl, sectionTitle, field, shadow) {
  if (shadow) {
    return tpl.id === 'sexuality-profile' ? 'core.Intimacy' : 'core.Shadow';
  }
  if (COMPONENT_TEMPLATE_MAP[tpl.id]) {
    return COMPONENT_TEMPLATE_MAP[tpl.id];
  }
  const sig = (tpl.sig || 'LOR').toUpperCase();
  const fidLower = field.id.toLowerCase();
  const secLower = sectionTitle.toLowerCase();
  const labelLower = field.label.toLowerCase();
  const text = `${secLower} ${labelLower} ${fidLower}`;

  if (sig === 'MOD') {
    if (/dependen|relation/.test(text)) return 'core.Relationships';
    if (/public_api|inputs_outputs|interface/.test(text)) return 'software.Interface';
    if (/name|responsibility|owner|status|identity/.test(text)) return 'core.Identity';
    if (/known_issues|tech_debt|hazard/.test(text)) return 'core.Secrets';
    if (/decision_history|origin/.test(text)) return 'core.History';
    return 'core.Technology';
  }
  if (sig === 'REF') {
    if (/^(?:title|type|creator)/.test(fidLower)) return 'core.Identity';
    if (/date/.test(fidLower)) return 'core.Chronology';
    if (/provenance/.test(fidLower)) return 'core.History';
    if (/supports_contradicts|key_claims|summary/.test(text)) return 'core.Knowledge';
    return 'core.Citation';
  }
  if (sig === 'PER') {
    if (/relationship|organization/.test(text)) return 'core.Relationships';
    if (/\bsources?\b/.test(fidLower)) return 'core.Sources';
    if (/full_name|relation_to_author|life_dates|occupation/.test(fidLower)) return 'core.Identity';
    if (/places/.test(fidLower)) return 'core.Place';
    if (/privacy_consent|open_questions/.test(fidLower)) return 'core.Secrets';
    return 'core.History';
  }
  if (sig === 'ORG') {
    if (/name|type|mission_purpose|founded_status/.test(fidLower)) return 'core.Identity';
    if (/leadership|units_teams/.test(fidLower)) return 'core.Governance';
    if (/size_resources/.test(fidLower)) return 'core.Economy';
    if (/culture_norms/.test(fidLower)) return 'core.Culture';
    if (/key_relationships/.test(fidLower)) return 'core.Relationships';
    if (/timeline/.test(fidLower)) return 'core.History';
    if (/current_challenges/.test(fidLower)) return 'core.Hooks';
    if (/sources/.test(fidLower)) return 'core.Sources';
    return 'core.Governance';
  }
  if (sig === 'PRJ') {
    if (/name|goal|motivation|scope|status/.test(fidLower)) return 'core.Identity';
    if (/owner|contributors/.test(fidLower)) return 'core.Relationships';
    if (/budget_constraints/.test(fidLower)) return 'core.Economy';
    if (/milestones|decisions_log/.test(fidLower)) return 'core.Chronology';
    if (/risks_dependencies/.test(fidLower)) return 'core.Hooks';
    if (/outcome_lessons/.test(fidLower)) return 'core.History';
    return 'core.Intent';
  }
  if (sig === 'CPT') {
    if (/term|definition|scope_domain|not_to_be_confused/.test(fidLower)) return 'core.Identity';
    if (/related_concepts/.test(fidLower)) return 'core.Relationships';
    if (/open_questions/.test(fidLower)) return 'core.Hooks';
    if (/origin/.test(fidLower)) return 'core.History';
    return 'core.Knowledge';
  }
  if (sig === 'RLT') {
    if (/sources|confidence/.test(fidLower)) return 'core.Sources';
    if (/start_end|key_moments/.test(fidLower)) return 'core.Chronology';
    return 'core.Relationships';
  }
  if (['TEC', 'LTC', 'BIO', 'TCO'].includes(sig)) {
    if (/^(?:name|title|designation|classification|overview|summary)/.test(fidLower)) return 'core.Identity';
    if (/history|origin|creation|discovery|legacy|ancient/.test(text)) return 'core.History';
    if (/hook|conflict|dilemma|future|threat|risk/.test(text)) return 'core.Hooks';
    if (/secret|restricted|forbidden|classified/.test(text)) return 'core.Secrets';
    if (/ethic|culture|society|regulation|law/.test(text)) return 'core.Culture';
    if (/cost|fuel|limitation|power_source|side_effect/.test(text)) return 'core.Esoteric';
    return 'core.Technology';
  }
  return classifyField(sig, sectionTitle, { key: `${sig.toLowerCase()}_${field.id}`, label: field.label });
}

const templatesBySig = new Map();
for (const tpl of loreTemplates) {
  const sig = (tpl.sig || COMPONENT_LEGACY_SIG[tpl.id] || '').toUpperCase();
  if (!sig) continue;
  if (!templatesBySig.has(sig)) templatesBySig.set(sig, []);
  templatesBySig.get(sig).push(tpl);
}

for (const tpl of loreTemplates) {
  const sigUpper = (tpl.sig || COMPONENT_LEGACY_SIG[tpl.id] || 'CORE').toUpperCase();
  const sigLower = sigUpper.toLowerCase();
  const componentSet = new Set(['core.Identity']);
  const extensionFields = {};
  const sectionLayout = [];

  for (const sec of tpl.sections) {
    const secShadow = Boolean(tpl.content_flag === 'shadow' || sec.content_flag === 'shadow');
    const secFieldKeys = [];
    const subPairs = [
      ...sec.fields.map((f) => ({ f, subShadow: false })),
      ...(sec.subsections || []).flatMap((sub) =>
        sub.fields.map((f) => ({ f, subShadow: Boolean(sub.content_flag === 'shadow') })),
      ),
    ];

    for (const { f, subShadow } of subPairs) {
      const isShadow = secShadow || subShadow || f.content_flag === 'shadow';
      const shortSlug = f.id.toLowerCase().startsWith(`${sigLower}_`) ? f.id.toLowerCase() : `${sigLower}_${f.id}`;
      const existingV1 = fieldDefinitionsByKey.get(shortSlug);
      let compId = classifyTemplateLibraryField(tpl, sec.title, f, isShadow);

      if (existingV1 && existingV1.originSig === sigUpper) {
        const prevCompId = existingV1.componentId;
        if (isShadow) {
          existingV1.shadowFlag = true;
          if (prevCompId !== compId) {
            existingV1.componentId = compId;
            const preset = presets[sigUpper];
            if (preset) {
              if (preset.extensions[prevCompId]) {
                preset.extensions[prevCompId] = preset.extensions[prevCompId].filter((k) => k !== shortSlug);
                if (preset.extensions[prevCompId].length === 0) {
                  delete preset.extensions[prevCompId];
                  if (prevCompId !== 'core.Identity') {
                    preset.components = preset.components.filter((c) => c !== prevCompId);
                  }
                }
              }
              if (!preset.extensions[compId]) preset.extensions[compId] = [];
              if (!preset.extensions[compId].includes(shortSlug)) preset.extensions[compId].push(shortSlug);
              if (!preset.optional) preset.optional = [];
              if (!preset.optional.includes(compId)) preset.optional.push(compId);
            }
          }
        } else if (prevCompId === 'core.Shadow' || prevCompId === 'core.Intimacy') {
          existingV1.componentId = compId;
          delete existingV1.shadowFlag;
          const preset = presets[sigUpper];
          if (preset) {
            if (preset.extensions[prevCompId]) {
              preset.extensions[prevCompId] = preset.extensions[prevCompId].filter((k) => k !== shortSlug);
              if (preset.extensions[prevCompId].length === 0) {
                delete preset.extensions[prevCompId];
                preset.components = preset.components.filter((c) => c !== prevCompId);
              }
            }
            if (!preset.extensions[compId]) preset.extensions[compId] = [];
            if (!preset.extensions[compId].includes(shortSlug)) preset.extensions[compId].push(shortSlug);
            if (!preset.components.includes(compId)) preset.components.push(compId);
            if (!preset.optional) preset.optional = [];
            if (!preset.optional.includes(prevCompId)) preset.optional.push(prevCompId);
          }
        } else {
          compId = prevCompId;
        }
      }

      if (!isShadow) {
        componentSet.add(compId);
      }

      const defKey = f.path;
      const canonicalSlot = EXPLICIT_CANONICAL_SLOTS[shortSlug] || (f.id === 'name' || f.id === 'full_name' || f.id === 'term' ? 'name' : null);

      const entry = {
        key: defKey,
        label: f.label,
        type: f.type || 'text',
        originSig: sigUpper,
        componentId: compId,
        canonicalSlot,
        aliases: Array.from(new Set([f.id, shortSlug, ...(canonicalSlot ? [canonicalSlot] : [])])),
        path: f.path,
        templateId: tpl.id,
        ...(f.links_to && f.links_to.length > 0 ? { linksTo: f.links_to } : {}),
        ...(isShadow ? { shadowFlag: true } : {}),
      };
      fieldDefinitionsByKey.set(defKey, entry);
      secFieldKeys.push(f.path);

      if (!extensionFields[compId]) extensionFields[compId] = [];
      extensionFields[compId].push(f.path);
    }

    sectionLayout.push({
      label: sec.title,
      fields: secFieldKeys,
    });
  }

  // Enrich existing preset or synthesize new preset for the 18 template-library SIGs
  if (tpl.sig && presets[sigUpper]) {
    const existingPreset = presets[sigUpper];
    if (!existingPreset.templateId && !tpl.supersedes) {
      existingPreset.templateId = tpl.id;
      existingPreset.kind = tpl.kind || 'template';
      existingPreset.domains = tpl.domains;
      existingPreset.purpose = tpl.purpose;
    }
    existingPreset.templateIds = Array.from(new Set([...(existingPreset.templateIds || []), tpl.id]));
    const optSet = new Set(existingPreset.optional || []);
    for (const cid of componentSet) {
      if (!optSet.has(cid) && cid !== 'core.Shadow' && cid !== 'core.Intimacy' && !existingPreset.components.includes(cid)) {
        existingPreset.components.push(cid);
      }
    }
  } else if (tpl.sig && !presets[sigUpper]) {
    if (['TEC', 'LTC', 'BIO', 'TCO'].includes(sigUpper)) {
      componentSet.add('core.Technology');
    }
    const optional = [];
    if (sigUpper === 'ORG' || sigUpper === 'PRJ') {
      optional.push('core.Secrets', 'core.Shadow');
    } else if (['TEC', 'LTC', 'BIO'].includes(sigUpper)) {
      optional.push('core.Secrets', 'core.Esoteric', 'core.Shadow');
    } else {
      optional.push('core.Shadow');
    }
    presets[sigUpper] = {
      sig: sigUpper,
      label: tpl.title,
      category: tpl.category,
      sourceHeading: `${tpl.title} (${sigUpper})`,
      templateId: tpl.id,
      templateIds: [tpl.id],
      kind: tpl.kind || 'template',
      domains: tpl.domains,
      purpose: tpl.purpose,
      components: Array.from(componentSet),
      optional,
      extensions: extensionFields,
      section_layout: sectionLayout,
    };
  }
}

const components = COMPONENT_DEFINITIONS.map((def) => {
  const fields = [];
  for (const f of fieldDefinitionsByKey.values()) {
    if (f.componentId === def.id) {
      fields.push({
        key: f.key,
        label: f.label,
        type: f.type,
        ...(f.multiline ? { multiline: true } : {}),
        ...(f.guidance ? { guidance: f.guidance } : {}),
        originSig: f.originSig,
        canonicalSlot: f.canonicalSlot,
        aliases: f.aliases,
        ...(f.path ? { path: f.path } : {}),
        ...(f.templateId ? { templateId: f.templateId } : {}),
        ...(f.linksTo ? { linksTo: f.linksTo } : {}),
        ...(f.shadowFlag ? { shadowFlag: true } : {}),
      });
    }
  }
  return {
    ...def,
    fields,
  };
});

const allExtendedCategories = Array.from(
  new Set([
    ...v1Catalog.categories,
    'Personal & Research',
    ...loreTemplates.map((t) => t.category),
  ]),
);

const v2Catalog = {
  schemaVersion: '2.1.0',
  v1SchemaVersion: v1Catalog.schemaVersion,
  source: v1Catalog.source,
  templateLibrarySource: {
    templatesCount: loreTemplates.length,
    sigTableCount: loreReference.sig_table.length,
    entryFlags: loreReference.entry_flags,
  },
  uidRules: v1Catalog.uidRules,
  marks: v1Catalog.marks,
  scribe: v1Catalog.scribe,
  categories: v1Catalog.categories,
  extendedCategories: allExtendedCategories,
  // Preserve v1 types[] unchanged for backward compatibility
  types: v1Catalog.types,
  components,
  presets,
};

fs.writeFileSync(v2Path, JSON.stringify(v2Catalog));
console.log(
  `Generated ${path.relative(root, v2Path)}: ${components.length} components, ${Object.keys(presets).length} presets, ${fieldDefinitionsByKey.size} catalog fields, ${loreTemplates.length} templates, ${v1Catalog.types.length} v1 types preserved (${fs.statSync(v2Path).size} bytes).`,
);
