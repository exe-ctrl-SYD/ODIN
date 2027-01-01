// @target: /packages/core/src/cards/sigClassifier.ts [1-6] | @lang: typescript | @theory: Non-Generative AI Utility Scoring & Information Theory
// @intent: Mathematical Utility AI classifier and semantic relation synthesizer covering all 101 SIG catalog taxonomies across 13 canonical categories.

import { CATALOG_V2 } from './componentRegistry';
import { getDefaultTemplateIdForSig } from './templateRegistry';
import { lookupMasterTag } from '../tags/masterTagLibrary';
import {
  BLANK_CATEGORY_SCHEMA,
  GENERAL_CATEGORY_SCHEMA,
  SCIENCE_CATEGORIES,
  SCIENCE_CATEGORY_COLORS,
  SCIENCE_CATEGORY_SCHEMA,
  type DomainPackId,
} from '../cognition/cognitiveOntology';
import { isFullPersonalName } from '../cognition/nameFold';
import {
  getDefaultYggdrasilLexicon,
  type LexicalPos,
  type ResolvedLexicalTaxon,
  type YggdrasilLexicalGraph,
} from '../cognition/yggdrasilLexicalGraph';

export interface CatalogFieldDef {
  key: string;
  label: string;
  multiline: boolean;
  guidance?: string;
}

export interface CatalogSectionDef {
  label: string;
  fields: CatalogFieldDef[];
}

export interface SigMeta {
  sig: string;
  label: string;
  category: string;
  categoryIndex: number;
  sourceHeading: string;
  templateId?: string;
  color: string;
  sections: CatalogSectionDef[];
  keywords: string[];
}

export interface ClassificationAffinityEntry {
  sig: string;
  score: number;
  directScore: number;
  neighborScore: number;
  antonymPenalty: number;
  topWords: Array<{ token: string; weight: number }>;
  antonymPenalties: Array<{ token: string; opposes: string; weight: number }>;
}

export interface ClassificationResult {
  sig: string;
  label: string;
  category: string;
  categoryIndex: number;
  templateId?: string;
  domainPack?: DomainPackId;
  confidence: number; // 0.0 to 1.0
  color: string;
  topCandidates: Array<{
    sig: string;
    label: string;
    category: string;
    score: number;
  }>;
  suggestedFields: Record<string, string>;
  affinityBreakdown?: ClassificationAffinityEntry[];
}

// ── 13 Canonical Categories & Tactical Color Palette ─────────────────────────
export const CANONICAL_CATEGORIES = [
  'Cosmic Bodies',                // 0: Cyan / Celestial
  'Locations',                    // 1: Sapphire / Map Blue
  'Species & Ecosystems',         // 2: Emerald Green
  'Lore & History',               // 3: Royal Violet
  'Civilization & Society',       // 4: Imperial Purple
  'Magic & Supernatural Systems', // 5: Amber Radiant
  'Characters & People',          // 6: Crimson Rose
  'Narrative & Writing',          // 7: Hot Pink / Magenta
  'Game Design (TTRPG)',          // 8: Teal / Dice Steel
  'Faith & Belief',               // 9: Indigo
  'Technology',                   // 10: Steel Cyan
  'Items & Objects',              // 11: Warm Gold
  'General Purpose',              // 12: Slate Sky
  'Personal & Research',          // 13: Mint Slate
] as const;

export type CanonicalCategory = typeof CANONICAL_CATEGORIES[number];

export const CATEGORY_COLORS: Record<string, string> = {
  'Cosmic Bodies': '#38bdf8',
  'Locations': '#0ea5e9',
  'Species / Ecosystems': '#10b981',
  'Species & Ecosystems': '#10b981',
  'Lore & History': '#8b5cf6',
  'Society & Civilization': '#a855f7',
  'Civilization & Society': '#a855f7',
  'Faith & Belief': '#6366f1',
  'Technology': '#06b6d4',
  'Magic & Items': '#f59e0b',
  'Magic & Supernatural Systems': '#f59e0b',
  'Items & Objects': '#eab308',
  'Characters': '#f43f5e',
  'Characters & People': '#f43f5e',
  'Narrative': '#ec4899',
  'Narrative & Writing': '#ec4899',
  'TTRPG Homebrew': '#14b8a6',
  'Game Design (TTRPG)': '#14b8a6',
  'General Purpose': '#60a5fa',
  'Personal & Research': '#2dd4bf',
};

const CATEGORY_INDEX_LOOKUP: Record<string, number> = {
  'Cosmic Bodies': 0,
  'Locations': 1,
  'Species / Ecosystems': 2,
  'Species & Ecosystems': 2,
  'Lore & History': 3,
  'Society & Civilization': 4,
  'Civilization & Society': 4,
  'Magic & Items': 5,
  'Magic & Supernatural Systems': 5,
  'Characters': 6,
  'Characters & People': 6,
  'Narrative': 7,
  'Narrative & Writing': 7,
  'TTRPG Homebrew': 8,
  'Game Design (TTRPG)': 8,
  'Faith & Belief': 9,
  'Technology': 10,
  'Items & Objects': 11,
  'General Purpose': 12,
  'Personal & Research': 13,
};

// Domain keywords and lexical weights for each SIG to power Non-Generative Utility AI
const SIG_CUSTOM_KEYWORDS: Record<string, string[]> = {
  // Cosmic Bodies
  SEC: ['sector', 'cluster', 'star cluster', 'quadrant', 'expanse', 'galactic', 'astropolitics', 'hyperspace', 'astronavigation'],
  SYS: ['solar system', 'star system', 'planetary system', 'habitable zone', 'heliosphere', 'orbit', 'celestial sphere'],
  STR: ['star', 'sun', 'dwarf star', 'red giant', 'pulsar', 'binary star', 'stellar', 'supernova', 'corona', 'solar flare'],
  PLN: ['planet', 'world', 'exoplanet', 'terrestrial', 'gas giant', 'atmosphere', 'planetary', 'crust', 'continents'],
  SAT: ['satellite', 'moon', 'orbital station', 'outpost', 'space station', 'lunar', 'orbiting'],
  POI: ['celestial poi', 'anomaly', 'wormhole', 'black hole', 'nebula', 'asteroid', 'derelict', 'space anomaly'],

  // Locations
  WLD: ['world atlas', 'world name', 'cosmos', 'landmass', 'hemisphere', 'supercontinent', 'globe', 'cosmology', 'global history', 'eras'],
  REG: ['region', 'province', 'march', 'territory', 'valley', 'forest', 'desert', 'mountains', 'biome', 'plains', 'coast', 'swamp', 'dominant terrain', 'wildlife hazards'],
  HEX: ['hex', 'wilderness', 'wildlands', 'terrain', 'encounter table', 'exploration', 'patrol', 'hex crawl'],
  LOC: ['settlement', 'town', 'city', 'village', 'haven', 'tavern', 'citadel', 'keep', 'fortress', 'castle', 'capital', 'hamlet', 'metropolis', 'location name', 'defenses', 'demographics', 'layout infrastructure', 'landmarks'],
  DST: ['district', 'quarter', 'ward', 'borough', 'slums', 'market district', 'waterfront', 'citadel ward'],
  LMK: ['landmark', 'monument', 'statue', 'shrine', 'ruin', 'tower', 'bridge', 'colossus', 'monolith', 'lighthouse', 'point of interest'],
  INT: ['interior', 'room', 'chamber', 'hall', 'vault', 'cellar', 'throne room', 'sanctum', 'home study', 'study room', 'dungeon room', 'corridor'],
  ADS: ['adventure site', 'dungeon', 'tomb', 'crypt', 'ruins', 'lair', 'caverns', 'sanctuary', 'stronghold', 'depths', 'labyrinth', 'megadungeon'],

  // Species / Ecosystems
  FLO: ['flora', 'plant', 'herb', 'flower', 'fungus', 'tree', 'plant root', 'tree root', 'moss', 'botanical', 'medicinal plant', 'vegetation'],
  FAU: ['fauna', 'animal', 'wildlife', 'creature', 'beast', 'predator', 'prey', 'critter', 'hound', 'carnivore', 'herbivore'],
  RAC: ['race', 'species', 'subrace', 'ancestry', 'lineage', 'heritage', 'drakelf', 'elf', 'dwarf', 'human', 'orc', 'tiefling', 'halfling', 'gnome', 'biological traits'],
  ECO: ['ecosystem', 'biome', 'climate', 'food web', 'environment', 'habitat', 'ecology', 'tundra', 'wetland', 'rainforest', 'canopy'],

  // Lore & History
  LIX: ['lore index', 'index', 'compendium', 'glossary', 'directory', 'archive', 'table of contents'],
  LOR: ['lore module', 'lore note', 'concept', 'exposition', 'treatise', 'chronicle', 'historical record', 'historical lore', 'world lore'],
  MYT: ['myth', 'legend', 'creation myth', 'folktale', 'fable', 'lore', 'origin story', 'parable', 'mythology', 'pantheon myth'],
  PRO: ['prophecy', 'omen', 'oracle', 'divination', 'portent', 'foretelling', 'curse of fate', 'vision', 'apocalyptic'],
  CON: ['conspiracy', 'secret', 'clandestine', 'plot', 'coverup', 'mystery', 'shadow government', 'intrigue', 'covert'],
  EVN: ['event chronicle', 'war', 'battle', 'cataclysm', 'treaty', 'founding', 'rebellion', 'festival', 'calamity', 'coronation', 'epoch event'],
  CAL: ['calendar', 'epoch', 'era', 'month', 'solstice', 'equinox', 'timekeeping', 'festivals', 'reckoning', 'lunar cycle'],

  // Society & Civilization
  CUL: ['culture', 'tradition', 'customs', 'folklore', 'heritage', 'social norm', 'ritual', 'taboo', 'cultural values'],
  FAC: ['faction', 'guild', 'syndicate', 'empire', 'kingdom', 'dominion', 'rebellion', 'cabal', 'cult', 'order', 'alliance', 'corporation', 'coalition', 'dynasty', 'organization', 'leadership hierarchy', 'motto sigil', 'core ideology'],
  GOV: ['governance', 'monarchy', 'republic', 'senate', 'council', 'regime', 'autocracy', 'parliament', 'ruling body', 'legislation'],
  REL: ['religion', 'faith', 'priesthood', 'clergy', 'church', 'dogma', 'creed', 'worship', 'pantheon cult', 'monastery', 'holy order'],
  DEI: ['deity', 'god', 'goddess', 'divine', 'pantheon', 'demigod', 'celestial', 'greater deity', 'lesser deity', 'divine domains'],
  BEI: ['entity', 'spirit', 'demon', 'fey', 'primordial', 'elemental', 'outsider', 'daemon', 'avatar', 'cosmic entity'],
  GLD: ['guild', 'corporation', 'syndicate', 'artisan guild', 'merchant company', 'brotherhood', 'consortium', 'trade guild'],
  CRM: ['crime', 'black market', 'smugglers', 'thieves', 'underworld', 'cartel', 'fencing', 'contraband', 'racket', 'assassins guild'],
  SOC: ['social service', 'hospital', 'library', 'orphanage', 'academy', 'university', 'infirmary', 'almshouse'],
  LAW: ['legal system', 'laws', 'judiciary', 'code of law', 'statute', 'decree', 'magistrate', 'punishment', 'trials'],
  COM: ['commerce', 'economics', 'trade', 'trade route', 'currency', 'market', 'coinage', 'tariff', 'treasury', 'merchants'],
  ENT: ['entertainment', 'games', 'sports', 'colosseum', 'festival', 'gladiatorial', 'circus', 'theater', 'spectacle'],
  FAS: ['fashion', 'attire', 'clothing', 'garments', 'regalia', 'fashion style', 'dress style', 'apparel', 'dress code', 'armor aesthetic', 'costume'],
  CUI: ['culinary', 'food', 'cuisine', 'delicacy', 'beverage', 'feast', 'brew', 'ration', 'tavern food', 'gastronomy', 'dish', 'meal', 'recipe', 'snack', 'tortilla', 'bread', 'meat', 'cheese', 'fruit', 'vegetable', 'spice', 'soup', 'stew', 'dessert', 'ingredient', 'street food'],
  ART: ['art', 'music', 'theater', 'sculpture', 'painting', 'literature', 'hymn', 'masterpiece', 'song', 'performance'],
  LAN: ['language', 'dialect', 'script', 'lexicon', 'tongue', 'runes', 'phonetics', 'alphabet', 'glyphs', 'linguistics', 'grammar', 'syntax', 'semantics', 'vocabulary', 'morphology', 'etymology', 'conjunction', 'determiner', 'pronoun', 'preposition', 'interjection', 'adjective', 'adverb', 'clause', 'subordinate', 'coordinating', 'demonstrative', 'singular', 'plural', 'sentence', 'phrase', 'phonology', 'phoneme', 'morpheme', 'syllable', 'inflection', 'participle', 'orthography', 'pragmatics'],

  // Magic & Items
  MGS: ['magic system', 'mana', 'aether', 'weave', 'spellcraft', 'sorcery', 'arcana', 'rules of magic', 'magical source'],
  SRC: ['the source', 'leyline', 'font of power', 'nexus', 'wellspring', 'planar rift', 'mana conduit', 'origin of magic'],
  SPL: ['spell', 'cantrip', 'ritual', 'casting time', 'range', 'components', 'duration', 'evocation', 'necromancy', 'abjuration', 'magic', 'incantation', 'verbal somatic'],
  FMG: ['forbidden magic', 'blood magic', 'necromancy', 'dark arts', 'taboo', 'heresy', 'soul sacrifice', 'corruption'],
  ITM: ['item name', 'gear', 'weapon', 'armor', 'potion', 'mundane item', 'equipment', 'loot', 'sword', 'shield', 'bow', 'tool', 'dagger', 'axe', 'properties', 'rarity'],
  IMA: ['magic item', 'enchanted item', 'wand', 'staff', 'scroll', 'ring', 'cloak', 'amulet', 'talisman', 'wondrous item', 'attunement'],
  ARF: ['artifact', 'relic', 'attunement', 'legendary item', 'sentient weapon', 'curse', 'holy grail', 'sunstone', 'ancient relic', 'drawback curse'],

  // Characters
  CHA: ['character', 'protagonist', 'hero', 'npc', 'antagonist', 'person', 'figure', 'lord', 'lady', 'captain', 'mage', 'warrior', 'rogue', 'cleric', 'wizard', 'paladin', 'adventurer', 'profile', 'biography', 'dramatis personae', 'personality', 'appearance', 'physical appearance', 'backstory', 'background', 'drives', 'goals', 'fears', 'flaws', 'relationships', 'affiliations', 'allies', 'equipment', 'inventory', 'secrets', 'apparent age', 'distinguishing features', 'character profile'],
  PHY: ['physiological profile', 'anatomy', 'biology', 'appearance', 'physical traits', 'scars', 'height', 'weight', 'sensory acuity'],
  PSY: ['psychological profile', 'mind', 'sanity', 'psyche', 'fears', 'phobias', 'desires', 'flaws', 'mental matrix', 'cognitive traits'],
  BEH: ['behavioral profile', 'habits', 'mannerisms', 'quirks', 'routines', 'combat style', 'demeanor', 'body language'],
  SEX: ['sexual profile', 'romance', 'intimacy', 'attraction', 'partner', 'amorous', 'erogenous zones', 'libido'],
  LNK: ['connections dossier', 'network', 'allies', 'enemies', 'contacts', 'dossier', 'relationship web', 'social standing'],

  // Narrative
  NAR: ['narrative blueprint', 'narrative structure', 'plot outline', 'storyline', 'premise', 'central conflict', 'inciting incident'],
  ARC: ['character arc', 'growth', 'transformation', 'fall', 'redemption', 'internal struggle', 'climax arc', 'catharsis'],
  EVO: ['world evolution', 'timeline', 'world progress', 'shift', 'turning point', 'age of upheaval', 'historical transition'],
  CHP: ['chapter planning', 'chapter', 'act i', 'act ii', 'act iii', 'act 1', 'act 2', 'act 3', 'story act', 'three-act', 'prologue', 'epilogue', 'chronicle', 'session recap', 'book 1', 'book 2', 'interlude', 'synopsis goal', 'key events pacing'],
  SCN: ['scene', 'beat', 'climax', 'confrontation', 'negotiation', 'showdown', 'cliffhanger', 'dialogue scene', 'dramatic beat'],
  THM: ['theme', 'motif', 'symbolism', 'leitmotif', 'allegory', 'central thesis', 'subtext', 'thematic resonance'],

  // TTRPG Homebrew
  RPG: ['ttrpg system', 'ruleset', 'game system', 'core rules', 'mechanics guide', 'dice mechanics', 'd20', 'rulebook'],
  CLS: ['class', 'subclass', 'archetype', 'level progression', 'hit die', 'proficiencies', 'class features', 'features table', 'class features table'],
  CMB: ['combat mechanics', 'action economy', 'initiative', 'cover', 'critical hit', 'opportunity attack', 'flanking', 'combat rules'],
  RUL: ['rule', 'homebrew rule', 'variant rule', 'house rule', 'adjudication', 'resolution mechanic'],
  INV: ['inventory system', 'encumbrance', 'carrying capacity', 'slots', 'grid inventory', 'bulk', 'item load'],
  SPD: ['spell description', 'grimoire entry', 'spell list', 'spell level', 'spell school', 'at higher levels'],
  QST: ['quest', 'objective', 'reward', 'bounty', 'patron', 'milestone', 'failure condition', 'contract', 'hook', 'side quest', 'quest stages'],
  SKL: ['skill', 'proficiency', 'expertise', 'skill check', 'athletics', 'stealth', 'perception', 'arcana check', 'skill tree'],
  FET: ['feat', 'perk', 'talent', 'boon', 'trait', 'passive ability', 'feat requirement', 'prerequisite'],
  MEC: ['mechanic', 'system mechanic', 'dice pool', 'clock', 'progress clock', 'tension pool', 'resolution', 'core loop'],
  ENC: ['encounter', 'combat encounter', 'challenge rating', 'threat level', 'round timer', 'wave of foes', 'ambush'],
  FOE: ['foe', 'adversary', 'boss', 'monster', 'beast', 'stat block', 'legendary actions', 'challenge rating', 'cr', 'villain', 'nemesis', 'hit points', 'armor class', 'actions and attacks'],
  NPC: ['npc', 'non-player character', 'merchant', 'innkeeper', 'guard', 'blacksmith', 'informant', 'bystander', 'hireling', 'shopkeeper'],
  TRP: ['trap', 'hazard', 'trigger', 'disarm', 'dc', 'countermeasure', 'pitfall', 'tripwire', 'dart trap', 'detection dc'],
  PZL: ['puzzle', 'riddle', 'mechanism', 'cipher', 'clue', 'solution', 'dungeon puzzle', 'keystone'],
  TRS: ['treasure generation', 'loot table', 'hoard', 'spoils', 'rewards', 'magic table', 'gold value', 'gp'],
  CND: ['condition', 'status effect', 'stunned', 'poisoned', 'blinded', 'paralyzed', 'charmed', 'frightened', 'exhaustion'],
  AFL: ['affliction', 'curse', 'disease', 'madness', 'corruption', 'blight', 'infection', 'plague', 'virulence'],
  BIA: ['biological ability', 'mutation', 'adaptation', 'innate power', 'breath weapon', 'regeneration', 'natural weapons'],
  VEH: ['vehicle', 'ship', 'starship', 'airship', 'vessel', 'carriage', 'mount', 'crew', 'hull integrity', 'speed acceleration', 'bicycle', 'bike', 'car', 'automobile', 'motorcycle', 'train', 'airplane', 'boat', 'wheeled', 'pedal'],

  // Personal, Research & General Purpose (§10.3 + Template Library + Odin Core)
  RUNE: ['odin core', 'system rune', 'cognitive root', 'control rune', 'pantheon anchor', 'cognitive knowledge root'],
  PER: ['memoir', 'biography', 'oral history', 'interviewee', 'real person', 'life dates', 'privacy consent'],
  MOD: ['code module', 'microservice', 'library', 'package', 'software', 'public api', 'tech debt', 'exports contracts', 'error handling', 'dependency surface'],
  REF: ['reference source', 'source document', 'bibliography', 'locator url', 'doi', 'citation', 'primary record', 'chain of custody'],
  ORG: ['company', 'nonprofit', 'institution', 'agency', 'startup', 'enterprise', 'foundation', 'club', 'units teams', 'mission purpose'],
  PRJ: ['project', 'deliverable', 'milestone', 'roadmap', 'scope', 'sprint', 'initiative', 'project owner', 'risks dependencies'],
  CPT: ['concept', 'principle', 'theorem', 'definition', 'counterexample', 'mental model', 'scope domain', 'not to be confused with'],
  RLT: ['relationship record', 'entry a', 'entry b', 'relationship type', 'symmetrical', 'turning point'],

  // Technology & Split Narrative/World SIGs
  TEC: ['current technology', 'hardware', 'software', 'power source', 'infrastructure', 'automation', 'scientific breakthrough', 'electronics'],
  LTC: ['lost technology', 'ancient tech', 'precursor artifact', 'forgotten machine', 'archaic reactor', 'dormant relic'],
  BIO: ['biotechnology', 'genetic engineering', 'symbiont', 'bio-augment', 'clone', 'synthetic biology', 'neural implant'],
  TCO: ['technology overview', 'technological framework', 'tech level overview'],
  DIV: ['prophetic system', 'laws of divination', 'augury rules', 'oracle mechanics', 'fate reading'],
  ECN: ['economic framework', 'macroeconomics', 'inflation', 'monetary policy', 'supply demand', 'fiscal system'],
  NST: ['narrative structure', 'three act structure', 'plot point', 'inciting incident', 'midpoint', 'denouement'],
  CPN: ['campaign planning', 'session zero', 'campaign arc', 'adventure hook', 'table safety'],
  EDC: ['editing checklist', 'developmental edit', 'line edit', 'proofread checklist', 'continuity check'],
  LHG: ['lore history guide', 'worldbuilding workflow'],
  SPO: ['species overview', 'taxonomy overview'],
  CVO: ['civilization overview', 'society overview'],
  FTO: ['faith overview', 'religion overview'],
  ITO: ['items overview', 'gear overview'],
};

const META_GUIDE_SIGS = new Set(['LHG', 'SPO', 'CVO', 'FTO', 'TCO', 'ITO', 'EDC']);

// ── Build Indexed Catalog Registry (101 SIGs) ───────────────────────────────
const rawTypes = CATALOG_V2.types as Array<{
  sig: string;
  label: string;
  category: string;
  sourceHeading: string;
  sections?: CatalogSectionDef[];
}>;

const metasBySig = new Map<string, SigMeta>();

for (const t of rawTypes) {
  const upperSig = t.sig.toUpperCase();
  const catIndex = CATEGORY_INDEX_LOOKUP[t.category] ?? 0;
  const color = CATEGORY_COLORS[t.category] || '#64748b';
  const customKws = SIG_CUSTOM_KEYWORDS[upperSig] || [];
  const defaultTplId = getDefaultTemplateIdForSig(upperSig);

  const fieldKws: string[] = [];
  if (t.sections) {
    for (const sec of t.sections) {
      fieldKws.push(sec.label.toLowerCase());
      for (const f of sec.fields) {
        fieldKws.push(f.label.toLowerCase());
      }
    }
  }

  const allKws = Array.from(
    new Set([
      t.label.toLowerCase(),
      t.category.toLowerCase(),
      ...customKws.map((k) => k.toLowerCase()),
      ...fieldKws.map((k) => k.toLowerCase()),
    ]),
  );

  metasBySig.set(upperSig, {
    sig: upperSig,
    label: t.label,
    category: t.category,
    categoryIndex: catIndex,
    sourceHeading: t.sourceHeading,
    ...(defaultTplId ? { templateId: defaultTplId } : {}),
    color,
    sections: t.sections || [],
    keywords: allKws,
  });
}

for (const preset of Object.values(CATALOG_V2.presets)) {
  const upperSig = preset.sig.toUpperCase();
  if (metasBySig.has(upperSig)) continue;
  const defaultTplId = getDefaultTemplateIdForSig(upperSig);
  const catIndex = CATEGORY_INDEX_LOOKUP[preset.category] ?? 12;
  const color = CATEGORY_COLORS[preset.category] || '#60a5fa';
  const customKws = SIG_CUSTOM_KEYWORDS[upperSig] || [];
  const fieldKws: string[] = [];
  const presetLayout = (preset as { section_layout?: Array<{ label?: string; fields?: string[] }> }).section_layout;
  if (Array.isArray(presetLayout)) {
    for (const sec of presetLayout) {
      if (sec.label) fieldKws.push(sec.label.toLowerCase());
      for (const fPath of sec.fields ?? []) {
        const tail = String(fPath).split('.').pop() ?? '';
        if (tail) fieldKws.push(tail.replace(/_/g, ' ').toLowerCase());
      }
    }
  }
  metasBySig.set(upperSig, {
    sig: upperSig,
    label: preset.label,
    category: preset.category,
    categoryIndex: catIndex,
    sourceHeading: preset.sourceHeading ?? `${preset.label} (${upperSig})`,
    ...(defaultTplId || preset.templateId ? { templateId: defaultTplId ?? preset.templateId } : {}),
    color,
    sections: [],
    keywords: Array.from(
      new Set([
        preset.label.toLowerCase(),
        preset.category.toLowerCase(),
        ...customKws.map((k) => k.toLowerCase()),
        ...fieldKws,
      ]),
    ),
  });
}

if (!metasBySig.has('RUNE')) {
  const runeTplId = getDefaultTemplateIdForSig('RUNE');
  metasBySig.set('RUNE', {
    sig: 'RUNE',
    label: 'Odin Core / System Rune',
    category: 'General Purpose',
    categoryIndex: 12,
    sourceHeading: 'Odin Core / System Rune (RUNE)',
    ...(runeTplId ? { templateId: runeTplId } : {}),
    color: '#f59e0b',
    sections: [],
    keywords: [...(SIG_CUSTOM_KEYWORDS.RUNE ?? []), 'odin core rune', 'general purpose'],
  });
}

export const ALL_SIGS: SigMeta[] = Array.from(metasBySig.values());
export const ALL_80_SIGS: SigMeta[] = ALL_SIGS;

export const SIG_LOOKUP = new Map<string, SigMeta>();
export const SIG_BY_CATEGORY = new Map<string, SigMeta[]>();

for (const meta of ALL_SIGS) {
  SIG_LOOKUP.set(meta.sig, meta);
  const list = SIG_BY_CATEGORY.get(meta.category) || [];
  list.push(meta);
  SIG_BY_CATEGORY.set(meta.category, list);
}

// Precomputed O(1) keyword & prefix indices so classifyEntitySig avoids scanning 101xN regexes per call
interface IndexedSigEntry {
  sig: string;
  isMetaGuide: boolean;
}
const SIG_INDEXED: IndexedSigEntry[] = [];
const SIG_BY_LOWER_PREFIX = new Map<string, string>();
const UNIGRAM_KW_BUCKETS = new Map<string, Array<{ sigIdx: number; pts: number }>>();
const PHRASE_KW_BUCKETS = new Map<string, Array<{ sigIdx: number; phrasePadded: string; pts: number }>>();
const TITLE_EXACT_MATCH_SIGS = new Map<string, number[]>();

for (let sigIdx = 0; sigIdx < ALL_SIGS.length; sigIdx += 1) {
  const sigMeta = ALL_SIGS[sigIdx];
  SIG_INDEXED.push({
    sig: sigMeta.sig,
    isMetaGuide: META_GUIDE_SIGS.has(sigMeta.sig),
  });
  SIG_BY_LOWER_PREFIX.set(sigMeta.sig.toLowerCase(), sigMeta.sig);

  const kwPtsByNorm = new Map<string, number>();
  for (const kw of sigMeta.keywords) {
    const kwNorm = kw.replace(/[^a-z0-9]+/g, ' ').trim();
    if (kwNorm.length < 3) continue;
    const pts = kwNorm.length > 5 ? 2.5 : 1.2;
    kwPtsByNorm.set(kwNorm, (kwPtsByNorm.get(kwNorm) ?? 0) + pts);
  }
  for (const [kwNorm, pts] of kwPtsByNorm.entries()) {
    if (!kwNorm.includes(' ')) {
      let bucket = UNIGRAM_KW_BUCKETS.get(kwNorm);
      if (!bucket) {
        bucket = [];
        UNIGRAM_KW_BUCKETS.set(kwNorm, bucket);
      }
      bucket.push({ sigIdx, pts });
    } else {
      const words = kwNorm.split(' ');
      let anchor = words[0];
      for (let w = 1; w < words.length; w += 1) {
        if (words[w].length > anchor.length) anchor = words[w];
      }
      let bucket = PHRASE_KW_BUCKETS.get(anchor);
      if (!bucket) {
        bucket = [];
        PHRASE_KW_BUCKETS.set(anchor, bucket);
      }
      bucket.push({ sigIdx, phrasePadded: ` ${kwNorm} `, pts });
    }
  }

  if (
    !META_GUIDE_SIGS.has(sigMeta.sig) &&
    sigMeta.sig !== 'LOR' &&
    sigMeta.sig !== 'CPT' &&
    sigMeta.category !== 'TTRPG Homebrew' &&
    sigMeta.category !== 'Game Design (TTRPG)' &&
    Object.prototype.hasOwnProperty.call(SIG_CUSTOM_KEYWORDS, sigMeta.sig)
  ) {
    const seenTitleKw = new Set<string>();
    for (const kw of SIG_CUSTOM_KEYWORDS[sigMeta.sig]) {
      const low = kw.toLowerCase();
      if (seenTitleKw.has(low)) continue;
      seenTitleKw.add(low);
      let list = TITLE_EXACT_MATCH_SIGS.get(low);
      if (!list) {
        list = [];
        TITLE_EXACT_MATCH_SIGS.set(low, list);
      }
      list.push(sigIdx);
    }
  }
}

// ── Common Alias Mappings ───────────────────────────────────────────────────
const ALIAS_TO_SIG: Record<string, string> = {
  character: 'CHA',
  char: 'CHA',
  person: 'PER',
  hero: 'CHA',
  pc: 'CHA',
  protagonist: 'CHA',
  npc: 'CHA',
  companion: 'CHA',
  figure: 'CHA',
  villain: 'CHA',
  adversary: 'FOE',
  commander: 'CHA',
  profile: 'CHA',
  rune: 'RUNE',
  odincore: 'RUNE',
  food: 'CUI',
  dish: 'CUI',
  meal: 'CUI',
  cuisine: 'CUI',
  culinary: 'CUI',
  recipe: 'CUI',
  snack: 'CUI',
  beverage: 'CUI',
  drink: 'CUI',
  fruit: 'CUI',
  sandwich: 'CUI',
  bicycle: 'VEH',
  bike: 'VEH',
  car: 'VEH',
  automobile: 'VEH',
  truck: 'VEH',
  train: 'VEH',
  aircraft: 'VEH',
  boat: 'VEH',
  software: 'MOD',
  code: 'MOD',
  library: 'MOD',
  api: 'MOD',
  compiler: 'MOD',
  document: 'REF',
  doc: 'REF',
  paper: 'REF',
  article: 'REF',
  book: 'REF',
  note: 'REF',
  ability: 'SKL',
  workflow: 'SKL',
  company: 'ORG',
  startup: 'ORG',
  team: 'ORG',

  location: 'LOC',
  place: 'LOC',
  town: 'LOC',
  city: 'LOC',
  village: 'LOC',
  haven: 'LOC',
  settlement: 'LOC',
  citadel: 'LOC',
  keep: 'LOC',
  castle: 'LOC',
  fortress: 'LOC',
  tavern: 'LOC',
  inn: 'LOC',
  sanctuary: 'LOC',

  faction: 'FAC',
  group: 'FAC',
  guild: 'FAC',
  order: 'FAC',
  syndicate: 'FAC',
  empire: 'FAC',
  kingdom: 'FAC',
  clan: 'FAC',
  cult: 'FAC',
  cabal: 'FAC',
  alliance: 'FAC',
  coalition: 'FAC',
  organization: 'ORG',
  agency: 'ORG',
  nonprofit: 'ORG',
  institution: 'ORG',
  project: 'PRJ',
  initiative: 'PRJ',
  roadmap: 'PRJ',
  concept: 'CPT',
  principle: 'CPT',
  relationship: 'RLT',
  biography: 'PER',
  memoir: 'PER',
  module: 'MOD',
  codemodule: 'MOD',
  package: 'MOD',
  service: 'MOD',
  reference: 'REF',
  sourcedocument: 'REF',
  source: 'REF',
  citation: 'REF',
  technology: 'TEC',
  tech: 'TEC',
  biotech: 'BIO',
  biotechnology: 'BIO',
  losttech: 'LTC',
  economics: 'ECN',
  divination: 'DIV',
  campaign: 'CPN',
  checklist: 'EDC',

  item: 'ITM',
  gear: 'ITM',
  weapon: 'ITM',
  armor: 'ITM',
  equipment: 'ITM',
  loot: 'ITM',
  tool: 'ITM',
  potion: 'ITM',

  relic: 'ARF',
  artifact: 'ARF',
  legendary: 'ARF',

  chapter: 'CHP',
  session: 'CHP',
  prologue: 'CHP',
  epilogue: 'CHP',
  interlude: 'CHP',

  quest: 'QST',
  mission: 'QST',
  bounty: 'QST',
  task: 'QST',
  contract: 'QST',

  foe: 'FOE',
  monster: 'FOE',
  boss: 'FOE',
  enemy: 'FOE',
  beast: 'FAU',

  spell: 'SPL',
  cantrip: 'SPL',
  ritual: 'SPL',
  incantation: 'SPL',

  dungeon: 'ADS',
  tomb: 'ADS',
  crypt: 'ADS',
  ruins: 'ADS',
  lair: 'ADS',

  world: 'WLD',
  cosmos: 'WLD',
  realm: 'WLD',

  species: 'RAC',
  race: 'RAC',
  subrace: 'RAC',
  ancestry: 'RAC',
  lineage: 'RAC',

  flora: 'FLO',
  plant: 'FLO',
  herb: 'FLO',

  fauna: 'FAU',
  animal: 'FAU',
  creature: 'FAU',

  event: 'EVN',
  battle: 'EVN',
  war: 'EVN',
  chronicle: 'EVN',

  class: 'CLS',
  subclass: 'CLS',
  archetype: 'CLS',

  mechanic: 'MEC',
  rule: 'RUL',
  lore: 'LOR',
  region: 'REG',
  province: 'REG',
  biome: 'REG',
  vehicle: 'VEH',
  ship: 'VEH',

  // Research, Academic & Investigative Taxonomies
  researcher: 'CHA',
  scientist: 'CHA',
  investigator: 'CHA',
  specialist: 'CHA',
  analyst: 'CHA',
  doctor: 'CHA',
  professor: 'CHA',
  personnel: 'CHA',

  station: 'LOC',
  outpost: 'LOC',
  laboratory: 'LOC',
  lab: 'LOC',
  facility: 'LOC',
  borehole: 'LOC',
  trench: 'LOC',
  chasm: 'LOC',
  vent: 'LOC',

  specimen: 'FAU',
  organism: 'FAU',
  extremophile: 'FAU',
  sample: 'FAU',

  apparatus: 'ITM',
  instrument: 'ITM',
  sensor: 'ITM',
  device: 'ITM',
  spectrometer: 'ITM',
  resonator: 'ITM',
  drill: 'ITM',

  hypothesis: 'LOR',
  theory: 'LOR',
  model: 'LOR',
  thesis: 'LOR',
  finding: 'LOR',
  abstract: 'LOR',
  dossier: 'LOR',
  archive: 'LIX',

  protocol: 'LAW',
  procedure: 'LAW',
  guideline: 'LAW',
  quarantine: 'LAW',

  anomaly: 'ARF',
  phenomenon: 'ARF',
  pulse: 'ARF',
  signal: 'ARF',

  log: 'CHP',
  observation: 'CHP',
  telemetry: 'CHP',
  transcript: 'CHP',
};

// ── Non-Generative AI Utility Scoring Classifier ────────────────────────────

export interface EntityVerbRole {
  verb: string;
  role: 'subject' | 'object';
  pluralOrCollective?: boolean;
  definiteArticle?: boolean;
}

export const ANIMATE_AGENT_VERBS: ReadonlySet<string> = new Set([
  'swallow', 'eat', 'devour', 'bite', 'hunt', 'stalk', 'flee', 'run', 'walk', 'march',
  'crawl', 'creep', 'whisper', 'speak', 'say', 'tell', 'shout', 'scream', 'sing',
  'refuse', 'forbid', 'demand', 'command', 'curse', 'attack', 'strike', 'kill', 'slay',
  'murder', 'betray', 'steal', 'wait', 'watch', 'follow', 'pursue', 'step', 'sit',
  'pole', 'row', 'sail', 'trust', 'distrust', 'trade', 'buy', 'sell', 'barter', 'pay',
  'bar', 'write', 'read', 'send', 'find', 'leave', 'guard', 'protect', 'defend',
  'search', 'seek', 'choose', 'decide', 'know', 'think', 'remember', 'fear', 'hate',
  'love', 'laugh', 'weep', 'smile', 'nod', 'wield', 'carry', 'wear', 'forge', 'build',
  'create', 'destroy', 'lead', 'govern', 'rule', 'serve', 'pray', 'heal', 'teach',
  'study', 'open', 'answer', 'sleep', 'wake', 'arrive', 'depart', 'enter', 'return',
]);

export const STRONG_VISCERAL_ANIMATE_VERBS: ReadonlySet<string> = new Set([
  'swallow', 'eat', 'devour', 'bite', 'hunt', 'stalk', 'flee', 'run', 'walk', 'march',
  'crawl', 'creep', 'whisper', 'speak', 'say', 'tell', 'shout', 'scream', 'sing',
  'refuse', 'forbid', 'demand', 'command', 'curse', 'attack', 'strike', 'kill', 'slay',
  'murder', 'betray', 'steal', 'wait', 'follow', 'step', 'sit', 'pole', 'trust',
  'distrust', 'trade', 'buy', 'sell', 'bar', 'write', 'find', 'leave',
]);

export const SETTLEMENT_METONYMIC_VERBS: ReadonlySet<string> = new Set([
  'send', 'sleep', 'pay', 'ban', 'levy', 'tax', 'export', 'import', 'celebrate', 'mourn',
]);

export const INANIMATE_PHYSICAL_VERBS: ReadonlySet<string> = new Set([
  'rust', 'ring', 'chime', 'toll', 'hold', 'break', 'snap', 'bend', 'burn', 'melt',
  'freeze', 'glow', 'shine', 'flicker', 'creak', 'rattle', 'leak', 'sink', 'float',
  'hang', 'fall', 'collapse', 'rot', 'decay', 'be', 'name', 'remain', 'exist',
]);

const DEFAULT_SETTLEMENT_PREFIX_RE = /^(?:port|fort|mount|mt|lake|river|bay|cape|isle|saint|st)\s+[a-z]/i;
const DEFAULT_SETTLEMENT_MULTIWORD_SUFFIX_RE = /\s+(?:port|harbor|harbour|city|town|village|isle|valley|county|borough|street|road|avenue|square)$/i;

export function evaluateVerbRolesForSig(
  title: string,
  verbRoles: readonly EntityVerbRole[],
  options: {
    domainPack?: DomainPackId;
    currentSig?: string;
    hasStrongSettlementTitle?: boolean;
    isPersonShaped?: boolean;
    isRoleNoun?: boolean;
    isFactionNoun?: boolean;
    isCollectiveNoun?: boolean;
  } = {},
): { voteSig: string | null; weight: number; strongOverride: boolean; reason: string } {
  if (options.domainPack === 'science' || options.domainPack === 'blank') {
    return { voteSig: null, weight: 0, strongOverride: false, reason: 'pack_disabled' };
  }
  if (!verbRoles || verbRoles.length === 0) {
    return { voteSig: null, weight: 0, strongOverride: false, reason: 'no_verb_roles' };
  }

  const subjectAnimateVerbs: string[] = [];
  let hasPluralOrCollective = false;
  let hasDefiniteArticle = false;
  let strongHits = 0;

  for (const vr of verbRoles) {
    if (!vr || vr.role !== 'subject') continue;
    const v = String(vr.verb ?? '').trim().toLowerCase();
    if (!v || INANIMATE_PHYSICAL_VERBS.has(v)) continue;
    if (!ANIMATE_AGENT_VERBS.has(v)) continue;
    subjectAnimateVerbs.push(v);
    if (vr.pluralOrCollective) hasPluralOrCollective = true;
    if (vr.definiteArticle) hasDefiniteArticle = true;
    if (STRONG_VISCERAL_ANIMATE_VERBS.has(v)) strongHits += 1;
  }

  if (subjectAnimateVerbs.length === 0) {
    return { voteSig: null, weight: 0, strongOverride: false, reason: 'no_animate_subject_verb' };
  }

  const cleanTitle = String(title ?? '').trim();
  const hasSettlementTitle = Boolean(
    options.hasStrongSettlementTitle ||
    DEFAULT_SETTLEMENT_PREFIX_RE.test(cleanTitle) ||
    DEFAULT_SETTLEMENT_MULTIWORD_SUFFIX_RE.test(cleanTitle),
  );
  const allMetonymic = subjectAnimateVerbs.every((v) => SETTLEMENT_METONYMIC_VERBS.has(v));
  if (hasSettlementTitle && allMetonymic) {
    return {
      voteSig: 'LOC',
      weight: 18.0,
      strongOverride: false,
      reason: 'settlement_title_retains_loc',
    };
  }

  let targetSig = 'BEI';
  if (options.isFactionNoun || options.isCollectiveNoun) {
    targetSig = 'FAC';
  } else if (options.isRoleNoun) {
    targetSig = 'CHA';
  } else if (options.isPersonShaped && !hasDefiniteArticle && !hasPluralOrCollective) {
    targetSig = 'CHA';
  } else if (hasPluralOrCollective) {
    targetSig = 'BEI';
  } else {
    targetSig = 'BEI';
  }

  const strongOverride = strongHits > 0 && !hasSettlementTitle;
  const weight = strongOverride ? Math.min(44.0, 34.0 + (strongHits - 1) * 4.0) : 18.0;
  return {
    voteSig: targetSig,
    weight,
    strongOverride,
    reason: `subject_animate_verbs:${subjectAnimateVerbs.slice(0, 3).join(',')}`,
  };
}

export interface ClassifyInput {
  title?: string;
  type?: string;
  tags?: string[];
  path?: string;
  frontmatter?: Record<string, any>;
  body?: string;
  pos?: LexicalPos;
  ignoreSelfLexicalSig?: boolean;
  /** When true (general lexical concepts), require stronger domain evidence (>=12 raw pts & >=0.72 conf) before leaving CPT. */
  lexicalConceptMode?: boolean;
  domainPack?: DomainPackId;
  verbRoles?: readonly EntityVerbRole[];
  lexicon?: YggdrasilLexicalGraph;
}

const NARRATIVE_DOC_SIGS = new Set(['CHP', 'LIX', 'RPG', 'TPL', 'ARC', 'SCN']);
const SCIENCE_SUPPRESSED_AUTO_SIGS = new Set<string>(SCIENCE_CATEGORY_SCHEMA.suppressedAutoSigs);
const GENERAL_SUPPRESSED_AUTO_SIGS = new Set<string>(GENERAL_CATEGORY_SCHEMA.suppressedAutoSigs);

interface ScienceRuleBucket {
  readonly sig: string;
  readonly phrases: readonly string[];
  readonly unigrams: ReadonlySet<string>;
}

const SCIENCE_RULE_BUCKETS: readonly ScienceRuleBucket[] = [
  {
    sig: 'BIO',
    phrases: [
      'active transport', 'passive transport', 'facilitated diffusion',
      'heart sound', 'heart sounds',
      'cat scan', 'cat scans', 'ct scan', 'ct scans', 'pet scan', 'pet scans', 'mri scan', 'mri scans',
      'action potential', 'action potentials', 'classical conditioning', 'operant conditioning',
      'cellular respiration', 'blood flow', 'gas exchange', 'immune response',
      'signal transduction', 'gene expression', 'protein synthesis', 'memory consolidation',
    ],
    unigrams: new Set([
      'transport', 'diffusion', 'osmosis', 'filtration', 'secretion', 'absorption',
      'digestion', 'respiration', 'circulation', 'contraction', 'relaxation',
      'metabolism', 'homeostasis', 'mitosis', 'meiosis', 'transcription', 'translation',
      'replication', 'phosphorylation', 'oxidation', 'reduction', 'hydrolysis', 'synthesis',
      'photosynthesis', 'glycolysis', 'fermentation', 'conditioning', 'consolidation',
      'encoding', 'retrieval', 'signaling', 'transduction', 'depolarization', 'repolarization',
      'reflex', 'reflexes', 'scan', 'scans', 'imaging', 'tomography', 'radiography',
      'microscopy', 'spectroscopy', 'chromatography', 'electrophoresis', 'assay', 'titration',
      'heartbeat', 'pulse', 'clotting', 'coagulation', 'process', 'processes',
      'mechanism', 'mechanisms', 'reaction', 'reactions', 'pathway', 'pathways', 'cycle', 'cycles',
    ]),
  },
  {
    sig: 'PHY',
    phrases: [
      'cell membrane', 'plasma membrane', 'mitral valve', 'aortic valve',
      'tricuspid valve', 'pulmonary valve', 'heart valve', 'heart valves',
      'cerebral cortex', 'spinal cord', 'blood vessel', 'blood vessels',
      'nervous system', 'skeletal muscle', 'smooth muscle', 'cardiac muscle',
      'bone marrow', 'lymph node', 'red blood cell', 'white blood cell',
      'sister chromatid', 'sister chromatids',
    ],
    unigrams: new Set([
      'valve', 'valves', 'heart', 'lung', 'lungs', 'brain', 'hippocampus', 'cortex',
      'amygdala', 'cerebellum', 'thalamus', 'hypothalamus', 'medulla', 'pons',
      'neuron', 'neurons', 'axon', 'axons', 'dendrite', 'dendrites', 'synapse', 'synapses',
      'cell', 'cells', 'membrane', 'membranes', 'tissue', 'tissues', 'organ', 'organs',
      'organelle', 'organelles', 'nucleus', 'nuclei', 'mitochondria', 'ribosome', 'ribosomes',
      'lysosome', 'vesicle', 'vesicles', 'muscle', 'muscles', 'bone', 'bones',
      'joint', 'joints', 'ligament', 'ligaments', 'tendon', 'tendons', 'cartilage',
      'artery', 'arteries', 'vein', 'veins', 'capillary', 'capillaries', 'vessel', 'vessels',
      'atrium', 'atria', 'ventricle', 'ventricles', 'aorta', 'septum', 'gland', 'glands',
      'nerve', 'nerves', 'ganglion', 'plexus', 'tract', 'lobe', 'cavity',
      'epithelium', 'epidermis', 'dermis', 'kidney', 'kidneys', 'nephron', 'liver',
      'stomach', 'intestine', 'pancreas', 'spleen', 'bladder', 'trachea', 'bronchi', 'alveoli',
      'skin', 'skeleton', 'skull', 'spine', 'receptor', 'receptors',
      'chromosome', 'chromosomes', 'chromatid', 'chromatids',
      'structure', 'structures', 'duct', 'canal', 'tubule', 'filament',
    ]),
  },
  {
    sig: 'ITM',
    phrases: [
      'carbon dioxide', 'amino acid', 'amino acids', 'fatty acid', 'fatty acids',
      'nucleic acid', 'sodium ions', 'potassium ions', 'calcium ions', 'chloride ions',
      'hydrochloric acid', 'blood plasma',
    ],
    unigrams: new Set([
      'ion', 'ions', 'atom', 'atoms', 'molecule', 'molecules', 'compound', 'compounds',
      'element', 'elements', 'isotope', 'acid', 'acids', 'salt', 'salts', 'water',
      'oxygen', 'nitrogen', 'hydrogen', 'sodium', 'potassium', 'calcium', 'magnesium',
      'chloride', 'phosphate', 'glucose', 'glycogen', 'starch', 'sugar', 'sugars',
      'lipid', 'lipids', 'cholesterol', 'phospholipid', 'protein', 'proteins',
      'enzyme', 'enzymes', 'peptide', 'dna', 'rna', 'atp', 'adp', 'hormone', 'hormones',
      'insulin', 'glucagon', 'cortisol', 'dopamine', 'serotonin', 'epinephrine',
      'norepinephrine', 'acetylcholine', 'histamine', 'melatonin', 'estrogen', 'testosterone',
      'hemoglobin', 'collagen', 'keratin', 'actin', 'myosin',
      'antibody', 'antibodies', 'antigen', 'antigens', 'cytokine',
      'neurotransmitter', 'neurotransmitters', 'blood', 'plasma', 'serum', 'lymph',
      'bile', 'urine', 'saliva', 'mucus', 'fluid', 'fluids',
      'electrolyte', 'electrolytes', 'mineral', 'minerals', 'vitamin', 'vitamins',
      'nutrient', 'nutrients', 'toxin', 'toxins', 'drug', 'drugs',
      'substance', 'substances', 'chemical', 'chemicals', 'polymer', 'substrate', 'metabolite',
    ]),
  },
  {
    sig: 'CND',
    phrases: [],
    unigrams: new Set([
      'disease', 'diseases', 'disorder', 'disorders', 'syndrome', 'syndromes',
      'condition', 'conditions', 'symptom', 'symptoms', 'pathology', 'deficiency', 'deficit',
      'hypertension', 'hypotension', 'arrhythmia', 'tachycardia', 'bradycardia',
      'anemia', 'ischemia', 'infarction', 'stroke', 'edema', 'embolism', 'thrombosis',
      'stenosis', 'regurgitation', 'murmur', 'diabetes', 'asthma', 'cancer', 'tumor',
      'carcinoma', 'leukemia', 'ulcer', 'fracture', 'lesion', 'infection', 'sepsis',
      'allergy', 'depression', 'anxiety', 'schizophrenia', 'dementia', 'epilepsy',
      'migraine', 'amnesia', 'aphasia', 'insomnia', 'phobia', 'hypoxia', 'acidosis',
      'alkalosis', 'dehydration',
    ]),
  },
  {
    sig: 'ORG',
    phrases: [],
    unigrams: new Set([
      'university', 'institute', 'institutes', 'college', 'hospital', 'clinic',
      'academy', 'society', 'association', 'foundation', 'agency', 'department',
      'ministry', 'council', 'committee', 'consortium', 'organization', 'organisation',
      'corporation', 'company', 'laboratory',
    ]),
  },
  {
    sig: 'LOC',
    phrases: [],
    unigrams: new Set([
      'city', 'country', 'state', 'province', 'region', 'continent', 'island',
      'ocean', 'sea', 'river', 'lake', 'mountain', 'valley', 'desert', 'forest',
      'biome', 'habitat', 'ecosystem', 'campus', 'bay', 'gulf', 'peninsula',
    ]),
  },
  {
    sig: 'CPT',
    phrases: [],
    unigrams: new Set([
      'theory', 'law', 'principle', 'hypothesis', 'model', 'concept', 'equation',
      'formula', 'constant', 'ratio', 'gradient', 'threshold', 'index', 'scale',
      'effect', 'paradox', 'theorem', 'axiom', 'entropy', 'energy', 'force',
      'pressure', 'volume', 'mass', 'density', 'velocity', 'temperature',
      'voltage', 'current', 'resistance', 'frequency', 'wavelength', 'potential',
    ]),
  },
];

const SCIENCE_TITLE_NON_PERSON_TERMS = new Set<string>([
  'sound', 'sounds', 'scan', 'scans', 'cat', 'mri', 'pet', 'eeg', 'ecg', 'ekg',
  'active', 'passive', 'high', 'low', 'sister', 'major', 'minor', 'free', 'open', 'closed',
  'only', 'influence', 'influences', 'affect', 'affects', 'cause', 'causes', 'form', 'forms',
  'involve', 'involves', 'produce', 'produces', 'regulate', 'regulates', 'release', 'releases',
  'secrete', 'secretes', 'bind', 'binds', 'trigger', 'triggers', 'activate', 'activates',
  'inhibit', 'inhibits', 'stimulate', 'stimulates', 'prevent', 'prevents', 'promote', 'promotes',
  'increase', 'increases', 'decrease', 'decreases', 'primary', 'secondary', 'tertiary',
  'direct', 'indirect', 'normal', 'abnormal', 'upper', 'lower', 'total', 'local', 'general',
  'central', 'peripheral', 'other', 'most', 'some', 'both', 'each', 'every', 'many', 'several',
  'various', 'certain', 'all', 'osteoblast', 'osteoblasts', 'osteoclast', 'osteoclasts',
  'osteocyte', 'osteocytes', 'lymphocyte', 'lymphocytes', 'leukocyte', 'leukocytes',
  'erythrocyte', 'erythrocytes', 'macrophage', 'macrophages', 'neutrophil', 'neutrophils',
  'basophil', 'basophils', 'eosinophil', 'eosinophils', 'antibody', 'antibodies',
  'immunoglobulin', 'immunoglobulins',
]);
for (const bucket of SCIENCE_RULE_BUCKETS) {
  for (const tok of bucket.unigrams) SCIENCE_TITLE_NON_PERSON_TERMS.add(tok);
}

function tokenizeAlphaNumLower(raw: string): string[] {
  const norm = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return norm ? norm.split(/\s+/) : [];
}

function isSpuriousYggdrasilSigForPhrase(
  rawTitle: string,
  resolvedSig: string,
  combinedLower: string,
  domainPack?: DomainPackId,
): boolean {
  if (!resolvedSig) return false;
  if (domainPack === 'science' && SCIENCE_SUPPRESSED_AUTO_SIGS.has(resolvedSig)) {
    return true;
  }
  if (domainPack === 'general' && GENERAL_SUPPRESSED_AUTO_SIGS.has(resolvedSig)) {
    return true;
  }
  if (resolvedSig === 'FAU' || resolvedSig === 'FLO' || resolvedSig === 'RAC') {
    if (
      /\b[A-Z]{2,}\b/.test(rawTitle) ||
      /\b(?:scans?|imaging|tomography|radiography|assay|tissue|tissues|cell|cells|membrane|sounds?|valves?)\b/i.test(
        rawTitle,
      )
    ) {
      return true;
    }
  }
  if (resolvedSig === 'VEH') {
    if (
      /\b(?:active|passive|membrane|cellular|vesicular|axonal|electron|ion|ions|proton|coupled|facilitated|secondary)\b/i.test(
        rawTitle,
      ) ||
      /\b(?:ions?|cells?|membranes?|atp|gradient|diffusion|osmosis|protein|channel|pump)\b/i.test(combinedLower)
    ) {
      return true;
    }
  }
  return false;
}

const LATIN_ANATOMY_ROOTS = new Set<string>([
  'corpus', 'callosum', 'vena', 'cava', 'medulla', 'oblongata', 'cauda', 'equina',
  'foramen', 'magnum', 'rectus', 'abdominis', 'vastus', 'lateralis', 'medialis', 'intermedius',
  'gluteus', 'maximus', 'minimus', 'medius', 'biceps', 'triceps', 'quadriceps', 'brachii', 'femoris',
  'pia', 'dura', 'arachnoid', 'mater', 'dorsalis', 'pedis', 'sinus', 'plexus', 'ganglion',
  'tractus', 'sulcus', 'gyrus', 'nervus', 'arteria', 'musculus', 'fascia', 'lamina', 'tunica',
  'stratum', 'zona', 'pars', 'pons', 'fossa', 'fissura', 'plica', 'crista', 'tuberculum',
  'condylus', 'processus', 'canalis', 'ductus', 'meatus', 'ostium', 'valva', 'septum',
  'ventriculus', 'atrium', 'pulmo', 'hepar', 'cerebrum', 'cerebellum', 'thalamus',
  'hypothalamus', 'amygdala', 'hippocampus', 'cochlea', 'retina', 'cornea', 'aorta',
  'clavicula', 'scapula', 'humerus', 'radius', 'ulna', 'femur', 'tibia', 'fibula', 'patella',
  'sternum', 'maxilla', 'mandibula', 'cranium', 'vertebra', 'sacrum', 'coccyx', 'pelvis',
  'ilium', 'ischium', 'pubis', 'carpus', 'tarsus', 'phalanx', 'trapezius', 'deltoideus',
  'latissimus', 'dorsi', 'pectoralis', 'sartorius', 'gastrocnemius', 'soleus', 'sternocleidomastoid',
  'orbicularis', 'oculi', 'oris', 'buccinator', 'masseter', 'temporalis', 'diaphragma',
  'peritoneum', 'pleura', 'pericardium', 'meninges', 'nephron', 'glomerulus', 'alveolus',
  'bronchus', 'trachea', 'larynx', 'pharynx', 'esophagus', 'duodenum', 'jejunum', 'ileum',
  'cecum', 'colon', 'pancreas', 'spleen', 'epiglottis', 'thyroid', 'parathyroid', 'adrenal',
  'pituitary', 'pineal', 'superior', 'inferior', 'anterior', 'posterior', 'profundus',
  'superficialis', 'internus', 'externus', 'major', 'minor', 'longus', 'brevis', 'magnus',
]);

export function isLatinAnatomicalBinomial(rawTitle: string): boolean {
  const words = rawTitle.trim().toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  let rootHits = 0;
  let latinMorphHits = 0;
  for (const w of words) {
    if (LATIN_ANATOMY_ROOTS.has(w)) rootHits += 1;
    if (/(?:us|um|is|ae|ii|ata|alis|aris|oris|ium|ula|ulum)$/.test(w) && w.length >= 4) {
      latinMorphHits += 1;
    }
  }
  return rootHits >= 2 || (rootHits >= 1 && latinMorphHits >= 2);
}

function looksLikeSciencePersonalName(rawTitle: string): boolean {
  const trimmed = rawTitle.trim();
  if (!trimmed) return false;
  if (isLatinAnatomicalBinomial(trimmed)) return false;
  const words = trimmed.replace(/[.]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  const hasAcademicHonorific = /^(?:dr|doctor|prof|professor|mr|mrs|ms|miss|sir|dame)$/i.test(words[0])
    && /^[A-Z]/.test(words[1] ?? '');
  if (!hasAcademicHonorific && !isFullPersonalName(trimmed)) return false;
  for (let idx = hasAcademicHonorific ? 1 : 0; idx < words.length; idx += 1) {
    const w = words[idx];
    if (w.length >= 2 && w === w.toUpperCase() && /[A-Z]/.test(w)) return false;
    if (/^(?:Ig[A-Z]|(?:m|t|r|si|mi)RNA|cAMP|pH|[A-Z][a-z]+[A-Z][A-Za-z0-9]*)$/.test(w)) {
      return false;
    }
    if (w.length === 1) continue;
    const low = w.toLowerCase();
    if (SCIENCE_TITLE_NON_PERSON_TERMS.has(low)) return false;
    if (/(?:tion|sion|ology|ometry|oscopy|pathy|trophy|plasia|poiesis|stasis|lysis|genesis|itis|osis|oma|emia|penia|algia|phobia|philic|phobic|ular|atory|itory|logical|tomical|metric|blasts?|clasts?|cytes?|phils?|phages?|kines?|globulins?|somes?|meres?|tins?|ases?)$/.test(low)) {
      return false;
    }
  }
  return true;
}

/**
 * Mathematically scores all SIG catalog taxonomies against the input entity data.
 * Uses Tier 1 explicit overrides, moderated structural/alias weights, Yggdrasil empirical
 * positive + neighbor + antonym-negative vocabulary affinities, and POS safety guards.
 */
export function classifyEntitySig(input: ClassifyInput): ClassificationResult {
  const { title = '', type = '', tags = [], path = '', frontmatter = {}, body = '', pos } = input;
  const domainPack = input.domainPack;
  const isSciencePack = domainPack === 'science';
  const isWorldOrLegacy = domainPack === undefined || domainPack === 'world';
  const isBlankPack = domainPack === 'blank';

  const scores = new Map<string, number>();
  for (const s of ALL_80_SIGS) {
    scores.set(s.sig, 0.0);
  }

  const normType = type.trim().toUpperCase();
  const lowerType = type.trim().toLowerCase();
  const lowerTitle = title.trim().toLowerCase();
  const lowerPath = path.trim().toLowerCase();
  const lowerTags = tags.map((t) => t.trim().toLowerCase());
  const lowerBody = body.trim().toLowerCase();
  const explicitRequestedSigs = new Set<string>();
  if (SIG_LOOKUP.has(normType)) explicitRequestedSigs.add(normType);
  if (ALIAS_TO_SIG[lowerType]) explicitRequestedSigs.add(ALIAS_TO_SIG[lowerType]);
  for (const tag of lowerTags) {
    const u = tag.toUpperCase();
    if (SIG_LOOKUP.has(u)) explicitRequestedSigs.add(u);
    if (ALIAS_TO_SIG[tag]) explicitRequestedSigs.add(ALIAS_TO_SIG[tag]);
  }

  // 1. Direct SIG Code Match (Authoritative Weight: 100.0)
  if (SIG_LOOKUP.has(normType)) {
    scores.set(normType, (scores.get(normType) || 0) + 100.0);
  }

  // 2. Exact Type Alias Match (Weight: 55.0)
  if (ALIAS_TO_SIG[lowerType]) {
    const targetSig = ALIAS_TO_SIG[lowerType];
    scores.set(targetSig, (scores.get(targetSig) || 0) + 55.0);
  }

  // 3. Tag Matches (Weight: 32.0 to 50.0 per tag match, cross-referenced with Master Tag Ontology)
  for (const tag of lowerTags) {
    const upperTag = tag.toUpperCase();
    if (SIG_LOOKUP.has(upperTag)) {
      scores.set(upperTag, (scores.get(upperTag) || 0) + 50.0);
    } else if (ALIAS_TO_SIG[tag]) {
      const sig = ALIAS_TO_SIG[tag];
      const tagAliasWeight = tag === 'concept' ? 4.0 : 32.0;
      scores.set(sig, (scores.get(sig) || 0) + tagAliasWeight);
    } else {
      // Check master tag library semantic classification (balanced guidance)
      const master = lookupMasterTag(tag);
      if (master) {
        const sec = master.section || '';
        const cat = (master.category || '').toLowerCase();
        if (sec === 'Entity' && (cat.includes('class') || cat.includes('role') || cat.includes('archetype'))) {
          scores.set('CHA', (scores.get('CHA') || 0) + 16.0);
        } else if (cat.includes('ancestry') || cat.includes('lineage') || cat.includes('race')) {
          scores.set('RAC', (scores.get('RAC') || 0) + 16.0);
        } else if (sec === 'Location' && (cat.includes('environment') || cat.includes('site'))) {
          scores.set('LOC', (scores.get('LOC') || 0) + 16.0);
        } else if (sec === 'Magic' && (cat.includes('spell') || cat.includes('arcana'))) {
          scores.set('SPL', (scores.get('SPL') || 0) + 16.0);
        } else if ((sec === 'Defense' || sec === 'Offense') && (cat.includes('item') || cat.includes('equipment'))) {
          scores.set('ITM', (scores.get('ITM') || 0) + 16.0);
        } else if (sec === 'Factions' || (sec === 'Social' && (cat.includes('order') || cat.includes('guild') || cat.includes('faction') || cat.includes('structure')))) {
          scores.set('FAC', (scores.get('FAC') || 0) + 18.0);
        }
      }
    }
  }

  // 4. Catalog Field Key Prefixes in Frontmatter or Body (Weight: 40.0 per key, capped at 3)
  const fmKeyNames = Object.keys(frontmatter);
  if (fmKeyNames.length > 0) {
    const prefixCounts = new Map<string, number>();
    for (const rawKey of fmKeyNames) {
      const lowKey = rawKey.toLowerCase();
      const usIdx = lowKey.indexOf('_');
      if (usIdx <= 0) continue;
      const matchedSig = SIG_BY_LOWER_PREFIX.get(lowKey.slice(0, usIdx));
      if (matchedSig) {
        prefixCounts.set(matchedSig, (prefixCounts.get(matchedSig) || 0) + 1);
      }
    }
    for (const [matchedSig, count] of prefixCounts.entries()) {
      scores.set(matchedSig, (scores.get(matchedSig) || 0) + 40.0 * Math.min(count, 3));
    }
  }

  // 5. Structural Profile Field Header Detection (Smooth additive weights up to 60.0)
  const charFieldMarkers = [
    'apparent age', 'distinguishing features', 'core drives', 'fears and flaws',
    'relationships & affiliations', 'relationships and affiliations', 'notable equipment',
    'gm secret', "gm's secret", 'character profile', 'personality', 'physical appearance',
    'backstory', 'character traits', 'fears & flaws', 'drives & goals', 'core drives & goals'
  ];
  let charHitCount = 0;
  for (const marker of charFieldMarkers) {
    if (lowerBody.includes(marker) || lowerTitle.includes(marker)) charHitCount++;
  }
  if (charHitCount >= 2 || (charHitCount >= 1 && (lowerPath.includes('character') || lowerTags.includes('character')))) {
    scores.set('CHA', (scores.get('CHA') || 0) + Math.min(charHitCount * 18.0, 60.0));
  }

  const locFieldMarkers = [
    'settlement name', 'layout infrastructure', 'layout & infrastructure', 'major landmarks',
    'points of interest', 'defenses & security', 'core conflicts', 'brief history',
    'demographics', 'settlements & points of interest', 'climate & biome', 'dominant terrain'
  ];
  let locHitCount = 0;
  for (const marker of locFieldMarkers) {
    if (lowerBody.includes(marker) || lowerTitle.includes(marker)) locHitCount++;
  }
  if (locHitCount >= 2 || (locHitCount >= 1 && (lowerPath.includes('location') || lowerTags.includes('location')))) {
    scores.set('LOC', (scores.get('LOC') || 0) + Math.min(locHitCount * 18.0, 56.0));
  }

  const facFieldMarkers = [
    'faction name', 'core ideology', 'belief system', 'leadership hierarchy',
    'resources & assets', 'headquarters territory', 'headquarters & territory',
    'allies & rivals', 'internal conflicts', 'motto & sigil', 'motto sigil'
  ];
  let facHitCount = 0;
  for (const marker of facFieldMarkers) {
    if (lowerBody.includes(marker) || lowerTitle.includes(marker)) facHitCount++;
  }
  if (facHitCount >= 2 || (facHitCount >= 1 && (lowerPath.includes('faction') || lowerTags.includes('faction')))) {
    scores.set('FAC', (scores.get('FAC') || 0) + Math.min(facHitCount * 18.0, 56.0));
  }

  const itmFieldMarkers = [
    'item name', 'item type & rarity', 'physical appearance', 'attunement & activation',
    'magical & mechanical properties', 'origin & history', 'drawbacks & curse', 'drawback curse'
  ];
  let itmHitCount = 0;
  for (const marker of itmFieldMarkers) {
    if (lowerBody.includes(marker) || lowerTitle.includes(marker)) itmHitCount++;
  }
  if (itmHitCount >= 2 || (itmHitCount >= 1 && (lowerPath.includes('item') || lowerTags.includes('item')))) {
    scores.set('ITM', (scores.get('ITM') || 0) + Math.min(itmHitCount * 18.0, 56.0));
  }

  const splFieldMarkers = [
    'spell name', 'level & school', 'casting time', 'range & components', 'spell effect',
    'saving throw', 'casting time:', 'components:', 'duration:'
  ];
  let splHitCount = 0;
  for (const marker of splFieldMarkers) {
    if (lowerBody.includes(marker)) splHitCount++;
  }
  if (splHitCount >= 2) {
    scores.set('SPL', (scores.get('SPL') || 0) + Math.min(splHitCount * 18.0, 56.0));
  }

  const foeFieldMarkers = [
    'armor class', 'hit points', 'challenge rating', 'legendary actions', 'actions & attacks',
    'stat block', 'saving throws', 'damage immunities', 'condition immunities'
  ];
  let foeHitCount = 0;
  for (const marker of foeFieldMarkers) {
    if (lowerBody.includes(marker)) foeHitCount++;
  }
  if (foeHitCount >= 2) {
    scores.set('FOE', (scores.get('FOE') || 0) + Math.min(foeHitCount * 18.0, 56.0));
  }

  const racFieldMarkers = [
    'origins & progenitors', 'origins and progenitors', "gm's summary", 'anatomy & appearance',
    'anatomy and appearance', 'aging & lifespan', 'aging and lifespan', 'cultural summary',
    'inherent abilities', 'species description', 'race codex', 'subraces', 'biological traits'
  ];
  let racHitCount = 0;
  for (const marker of racFieldMarkers) {
    if (lowerBody.includes(marker) || lowerTitle.includes(marker)) racHitCount++;
  }
  if (racHitCount >= 2 || (racHitCount >= 1 && (lowerPath.includes('race') || lowerPath.includes('species') || lowerTags.includes('race') || lowerTags.includes('species')))) {
    scores.set('RAC', (scores.get('RAC') || 0) + Math.min(racHitCount * 18.0, 60.0));
  }

  // 5a. Title & Path Specific Lexical Triggers (Fantasy/TTRPG triggers gated strictly to world/legacy)
  if (isWorldOrLegacy) {
    if (/^(chapter|act\s+(?:\d+|[ivx]+)|part\s+\d+|prologue|interlude|epilogue)\b/i.test(lowerTitle)) {
      scores.set('CHP', (scores.get('CHP') || 0) + 34.0);
    }
    if (/species description template|race description template|species template|race template|the loom of life/i.test(lowerTitle) || /species description template|race description template|species template|race template|the loom of life/i.test(lowerBody)) {
      scores.set('RAC', (scores.get('RAC') || 0) + 60.0);
    } else if (/^(the loom of life|race codex|species description|species profile|race profile)/i.test(lowerTitle)) {
      scores.set('RAC', (scores.get('RAC') || 0) + 52.0);
    }
    if (/\b(dungeon|crypt|tomb|catacomb|caverns|ruins)\b/i.test(lowerTitle) || lowerPath.includes('dungeon')) {
      scores.set('ADS', (scores.get('ADS') || 0) + 26.0);
    }
    if (/a faction template|faction template|the fabric of power/i.test(lowerTitle) || /a faction template|faction template|faction identification/i.test(lowerBody) || /\b(faction:)\b/i.test(lowerTitle) || /\b(faction:)\b/i.test(lowerBody)) {
      scores.set('FAC', (scores.get('FAC') || 0) + 60.0);
    } else if (/\b(syndicate|empire|kingdom|cabal|order of|brotherhood|faction)\b/i.test(lowerTitle)) {
      scores.set('FAC', (scores.get('FAC') || 0) + 36.0);
    }
    if (/character profile:/i.test(lowerTitle) || /character profile:/i.test(lowerBody) || lowerPath.includes('characters/')) {
      scores.set('CHA', (scores.get('CHA') || 0) + 55.0);
    } else if (/\b(lord|lady|captain|sir|dame|king|queen|prince|empress|keeper|scholar|master|father|brother|sister|elder|doctor|prof|professor)\b/i.test(lowerTitle)) {
      scores.set('CHA', (scores.get('CHA') || 0) + 34.0);
    }
    if (/\b(sword|blade|staff|bow|dagger|shield|ring of|amulet of|talisman)\b/i.test(lowerTitle)) {
      scores.set('ARF', (scores.get('ARF') || 0) + 22.0);
      scores.set('ITM', (scores.get('ITM') || 0) + 18.0);
    }
    if (/primal dragons|the living echoes of power/i.test(lowerTitle) || /primal dragons/i.test(lowerBody)) {
      scores.set('BEI', (scores.get('BEI') || 0) + 36.0);
    }
    if (lowerPath.includes('location') || lowerPath.includes('cities/') || lowerPath.includes('settlements/')) {
      scores.set('LOC', (scores.get('LOC') || 0) + 32.0);
    }
    if (/^(city-state|city|town|settlement|port|haven):/i.test(lowerTitle) || /city-state:|port city|shifting port|locations template/i.test(lowerBody) || /\* location name:/i.test(lowerBody)) {
      scores.set('LOC', (scores.get('LOC') || 0) + 46.0);
    }
    if (/^(land|region|continent|caldera|isle):/i.test(lowerTitle) || /large continental landmass|realm dossier/i.test(lowerBody)) {
      scores.set('REG', (scores.get('REG') || 0) + 36.0);
      scores.set('WLD', (scores.get('WLD') || 0) + 28.0);
    }
    if (/\b(fleet|armada|flotilla|navy|conclave|cabal|syndicate)\b/i.test(lowerTitle)) {
      scores.set('FAC', (scores.get('FAC') || 0) + 34.0);
      scores.set('VEH', (scores.get('VEH') || 0) + 28.0);
    }
    if (/\b(haven|city|town|port|citadel|fortress|sanctum|isle|valley|oakhaven)\b/i.test(lowerTitle) || lowerTitle.endsWith('haven') || lowerTitle.endsWith('port') || lowerTitle.endsWith('ford') || lowerTitle.endsWith('shire') || lowerTitle.endsWith('burg')) {
      scores.set('LOC', (scores.get('LOC') || 0) + 36.0);
    }
    if (/\b(runes?|ward-runes?|sigils?|glyphs?|wards?)\b/i.test(lowerTitle)) {
      scores.set('ARF', (scores.get('ARF') || 0) + 34.0);
      scores.set('SPL', (scores.get('SPL') || 0) + 26.0);
    }
    if (/\b(mire|aether-mire|swamp|marsh|tide|abyss|fog|trench)\b/i.test(lowerTitle)) {
      scores.set('ECO', (scores.get('ECO') || 0) + 34.0);
      scores.set('MGS', (scores.get('MGS') || 0) + 26.0);
    }
    if (/\b(wraith|wraiths|specter|specters|phantom|ghost|monster|leviathan)\b/i.test(lowerTitle)) {
      scores.set('FOE', (scores.get('FOE') || 0) + 36.0);
      scores.set('BEI', (scores.get('BEI') || 0) + 26.0);
    }
    if (/\b(lost\s+tech|ancient\s+tech|precursor\s+tech|relic\s+tech)\b/i.test(lowerTitle)) {
      scores.set('LTC', (scores.get('LTC') || 0) + 36.0);
    }
  }
  if (/\b(module|service|package|api|router|compiler|daemon|microservice)\b/i.test(lowerTitle) || /\bpublic\s+api\b|\btech\s+debt\b|\bexports\s+&\s+public\s+contracts\b/i.test(lowerBody)) {
    scores.set('MOD', (scores.get('MOD') || 0) + 36.0);
  }
  if (/\b(corp|corporation|company|agency|nonprofit|institute|foundation|inc\.|llc)\b/i.test(lowerTitle)) {
    scores.set('ORG', (scores.get('ORG') || 0) + 34.0);
  }
  if (/\b(project|migration|initiative|launch\s+plan|milestone)\b/i.test(lowerTitle) || /\bmilestones\b.*\brisks\s*&\s*dependencies\b/is.test(lowerBody)) {
    scores.set('PRJ', (scores.get('PRJ') || 0) + 34.0);
  }
  if (/\b(biotech|biotechnology|genetic|symbiont|bio-augment|neural\s+implant)\b/i.test(lowerTitle)) {
    scores.set('BIO', (scores.get('BIO') || 0) + 38.0);
  }

  // 5b. Yggdrasil Fractal Lexical Taxonomic Walk (Direct/Head Inheritance)
  const lexicon = input.lexicon ?? (isBlankPack ? undefined : getDefaultYggdrasilLexicon());
  const combinedText = `${lowerTitle} ${lowerPath} ${lowerTags.join(' ')} ${lowerBody.slice(0, 10000)}`;
  let lexicalTaxon: ResolvedLexicalTaxon | null = null;
  if (!isBlankPack && lexicon && lowerTitle && !SIG_LOOKUP.has(normType) && !ALIAS_TO_SIG[lowerType]) {
    lexicalTaxon = lexicon.resolveInheritedSigAndTags(lowerTitle, {
      ...(pos ? { pos } : {}),
      contextTags: lowerTags,
      contextText: combinedText,
    });
    if (
      lexicalTaxon &&
      lexicalTaxon.sig &&
      lexicalTaxon.sig !== 'CPT' &&
      !isSpuriousYggdrasilSigForPhrase(title, lexicalTaxon.sig, combinedText, domainPack)
    ) {
      const isSelfLemma = lexicalTaxon.synset.lemma === lowerTitle.replace(/\s+/g, '_');
      if (input.ignoreSelfLexicalSig && isSelfLemma) {
        const parentNode = lexicalTaxon.chain[1];
        if (
          parentNode &&
          parentNode.sig &&
          parentNode.sig !== 'CPT' &&
          !parentNode.tags.includes('auto-hypernym') &&
          !isSpuriousYggdrasilSigForPhrase(title, parentNode.sig, combinedText, domainPack)
        ) {
          const currentTopScore = Math.max(...Array.from(scores.values()));
          if (currentTopScore < 75.0) {
            scores.set(parentNode.sig, (scores.get(parentNode.sig) || 0) + 30.0);
          }
        }
      } else {
        const currentTopScore = Math.max(...Array.from(scores.values()));
        if (currentTopScore < 75.0) {
          const yggBoost = isSelfLemma ? 46.0 : 30.0;
          scores.set(lexicalTaxon.sig, (scores.get(lexicalTaxon.sig) || 0) + yggBoost);
        }
      }
    }
  }

  // 5c. Yggdrasil Empirical Vocabulary Affinity + Soft Cross-Category Spill + Antonym Negative Weights
  const titleTokens = `${lowerTitle} ${lowerTags.join(' ')}`
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const affinityScores = isBlankPack || !lexicon
    ? []
    : lexicon.scoreTextSigAffinities(combinedText, {
        ...(pos ? { posHint: pos } : {}),
        includeNeighbors: true,
        titleTokens,
      });
  const affinityBreakdown: ClassificationAffinityEntry[] = [];
  for (const aff of affinityScores) {
    if (!SIG_LOOKUP.has(aff.sig)) continue;
    if (isSciencePack && SCIENCE_SUPPRESSED_AUTO_SIGS.has(aff.sig) && !explicitRequestedSigs.has(aff.sig)) continue;
    if (domainPack === 'general' && GENERAL_SUPPRESSED_AUTO_SIGS.has(aff.sig) && !explicitRequestedSigs.has(aff.sig)) continue;
    if (isSpuriousYggdrasilSigForPhrase(title, aff.sig, combinedText, domainPack)) continue;
    const directPts = Math.min(44.0, aff.directScore * 8.5);
    const neighborPts = Math.min(16.0, aff.neighborScore * 6.5);
    const penaltyPts = Math.min(24.0, aff.antonymPenalty * 7.0);
    const nextVal = Math.max(0, (scores.get(aff.sig) || 0) + directPts + neighborPts - penaltyPts);
    scores.set(aff.sig, nextVal);
    if (affinityBreakdown.length < 6) {
      affinityBreakdown.push({
        sig: aff.sig,
        score: aff.score,
        directScore: aff.directScore,
        neighborScore: aff.neighborScore,
        antonymPenalty: aff.antonymPenalty,
        topWords: aff.contributors,
        antonymPenalties: aff.antonymPenalties,
      });
    }
  }

  // 6. Whole-Word Keyword Overlap (TF Scoring) + Direct Domain Title Match Bonus
  const AMBIGUOUS_TITLE_KW_EXCLUSIONS = new Set([
    'act', 'order', 'group', 'class', 'rule', 'condition', 'state', 'source',
    'point', 'range', 'scope', 'level', 'index', 'record', 'note', 'term',
    'item', 'plan', 'task', 'role', 'mind', 'core', 'root', 'link', 'power',
    'force', 'theme', 'scene',
  ]);
  const explicitMetaIntent = /\b(overview|guide|checklist)\b/.test(`${lowerTitle} ${lowerType} ${lowerTags.join(' ')}`);
  const normText = combinedText.replace(/[^a-z0-9]+/g, ' ').trim();
  const paddedText = ` ${normText} `;
  const uniqueTokens = new Set<string>();
  if (normText.length > 0) {
    let pos = 0;
    while (pos < normText.length) {
      const sp = normText.indexOf(' ', pos);
      const end = sp === -1 ? normText.length : sp;
      if (end > pos) {
        uniqueTokens.add(normText.slice(pos, end));
      }
      if (sp === -1) break;
      pos = sp + 1;
    }
  }
  const kwScores = new Float64Array(SIG_INDEXED.length);
  if (!isBlankPack) {
    for (const tok of uniqueTokens) {
      if (tok.length >= 3) {
        const unigramHits = UNIGRAM_KW_BUCKETS.get(tok);
        if (unigramHits) {
          for (let i = 0; i < unigramHits.length; i += 1) {
            const hit = unigramHits[i];
            kwScores[hit.sigIdx] += hit.pts;
          }
        }
      }
      const phraseHits = PHRASE_KW_BUCKETS.get(tok);
      if (phraseHits) {
        for (let i = 0; i < phraseHits.length; i += 1) {
          const hit = phraseHits[i];
          if (paddedText.includes(hit.phrasePadded)) {
            kwScores[hit.sigIdx] += hit.pts;
          }
        }
      }
    }
    if (lowerTitle.length >= 4 && !AMBIGUOUS_TITLE_KW_EXCLUSIONS.has(lowerTitle)) {
      const exactTitleSigs = TITLE_EXACT_MATCH_SIGS.get(lowerTitle);
      if (exactTitleSigs) {
        for (let i = 0; i < exactTitleSigs.length; i += 1) {
          kwScores[exactTitleSigs[i]] += 14.0;
        }
      }
    }
    for (let i = 0; i < SIG_INDEXED.length; i += 1) {
      const rawKw = kwScores[i];
      if (rawKw <= 0) continue;
      const entry = SIG_INDEXED[i];
      if (isSciencePack && SCIENCE_SUPPRESSED_AUTO_SIGS.has(entry.sig) && !explicitRequestedSigs.has(entry.sig)) {
        continue;
      }
      if (domainPack === 'general' && GENERAL_SUPPRESSED_AUTO_SIGS.has(entry.sig) && !explicitRequestedSigs.has(entry.sig)) {
        continue;
      }
      if (isSpuriousYggdrasilSigForPhrase(title, entry.sig, combinedText, domainPack)) continue;
      const cap = entry.isMetaGuide && !explicitMetaIntent ? 6.0 : 30.0;
      scores.set(entry.sig, (scores.get(entry.sig) || 0) + Math.min(rawKw, cap));
    }
  }
  if (domainPack === 'general') {
    for (const suppressedSig of GENERAL_SUPPRESSED_AUTO_SIGS) {
      if (!explicitRequestedSigs.has(suppressedSig) && scores.has(suppressedSig)) {
        scores.set(suppressedSig, 0);
      }
    }
  }

  // 6b. Science / Non-Fiction Domain Pack Scorer
  if (isSciencePack && !SIG_LOOKUP.has(normType)) {
    const titleTokenList = tokenizeAlphaNumLower(lowerTitle);
    const titleTokenSet = new Set<string>(titleTokenList);
    const titlePadded = titleTokenList.length > 0 ? ` ${titleTokenList.join(' ')} ` : '';
    const bodyTokenList = tokenizeAlphaNumLower(lowerBody);
    const bodyTokenSet = new Set<string>(bodyTokenList);
    const bodyPadded = bodyTokenList.length > 0 ? ` ${bodyTokenList.join(' ')} ` : '';
    let titleBucketHits = 0;

    for (const bucket of SCIENCE_RULE_BUCKETS) {
      let titlePts = 0;
      let bodyPts = 0;
      if (titlePadded) {
        for (const phrase of bucket.phrases) {
          if (titlePadded.includes(` ${phrase} `)) {
            titlePts += 120.0;
            titleBucketHits += 1;
          }
        }
        let titleUniHits = 0;
        for (const tok of titleTokenSet) {
          if (bucket.unigrams.has(tok)) {
            titleUniHits += 1;
            titleBucketHits += 1;
          } else if (
            bucket.sig === 'CND' &&
            /(?:itis|osis|oma|pathy|emia|penia|algia|phobia|plegia|rrhea|rrhage)$/.test(tok)
          ) {
            titlePts += 30.0;
            titleBucketHits += 1;
          }
        }
        if (titleUniHits > 0) {
          titlePts += Math.min(56.0, titleUniHits * 28.0);
        }
      }
      if (bodyPadded) {
        for (const phrase of bucket.phrases) {
          if (bodyPadded.includes(` ${phrase} `)) {
            bodyPts += 6.0;
          }
        }
        for (const tok of bodyTokenSet) {
          if (bucket.unigrams.has(tok)) {
            bodyPts += 4.0;
          }
        }
      }
      const addPts = titlePts + Math.min(14.0, bodyPts);
      if (addPts > 0) {
        scores.set(bucket.sig, (scores.get(bucket.sig) || 0) + addPts);
      }
    }

    if (titleBucketHits === 0 && looksLikeSciencePersonalName(title)) {
      scores.set('PER', (scores.get('PER') || 0) + 44.0);
    } else if (isLatinAnatomicalBinomial(title)) {
      scores.set('PHY', (scores.get('PHY') || 0) + 46.0);
    }

    for (const suppressedSig of SCIENCE_SUPPRESSED_AUTO_SIGS) {
      if (!explicitRequestedSigs.has(suppressedSig) && scores.has(suppressedSig)) {
        scores.set(suppressedSig, 0);
      }
    }
  }

  // 7. POS Safety Guard: non-noun lexical entries (verbs, adverbs, function words) cannot snap to narrative doc SIGs
  const hasNonNounGuard = Boolean(pos && pos !== 'NOUN' && !SIG_LOOKUP.has(normType) && !ALIAS_TO_SIG[lowerType]);
  if (hasNonNounGuard) {
    for (const docSig of NARRATIVE_DOC_SIGS) {
      if (scores.has(docSig)) scores.set(docSig, 0);
    }
  }

  // 7b. Structured Verb-Role Vote (predicate + grammatical role only, never raw sentence dumping)
  if (!isSciencePack && !isBlankPack && input.verbRoles && input.verbRoles.length > 0 && !SIG_LOOKUP.has(normType)) {
    const verbVote = evaluateVerbRolesForSig(title, input.verbRoles, {
      domainPack,
      currentSig: normType || undefined,
    });
    if (verbVote.voteSig && verbVote.weight > 0) {
      scores.set(verbVote.voteSig, (scores.get(verbVote.voteSig) || 0) + verbVote.weight);
    }
  }

  // Rank all candidate SIGs
  const sorted = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
  const bestEntry = sorted[0];
  const maxScore = Math.max(bestEntry[1], 1.0);

  // Confidence calculation using margin between 1st and 2nd candidate scores
  const secondScore = sorted[1] ? sorted[1][1] : 0;
  const margin = Math.max(0, bestEntry[1] - secondScore);
  const rawConfidence =
    bestEntry[1] > 40 && margin >= 18
      ? 0.95
      : Math.min(0.95, 0.4 + margin / 40 + (bestEntry[1] > 40 ? 0.12 : 0));
  const confidence = Math.max(0.5, Math.min(0.99, rawConfidence));

  // Pick best or default to 'CPT' (for non-noun lexical POS / weak lexical concepts / science / general / blank) or 'LOR' (world/legacy)
  const isWeakLexicalConcept = Boolean(
    input.lexicalConceptMode &&
    !SIG_LOOKUP.has(normType) &&
    !ALIAS_TO_SIG[lowerType] &&
    (bestEntry[1] < 12.0 || confidence < 0.72),
  );
  const chosenSig = (
    isWeakLexicalConcept
      ? 'CPT'
      : bestEntry[1] > (hasNonNounGuard ? 8.0 : 0)
        ? bestEntry[0]
        : hasNonNounGuard || input.lexicalConceptMode || isSciencePack || domainPack === 'general' || isBlankPack
          ? 'CPT'
          : 'LOR'
  ).toUpperCase();
  const meta = SIG_LOOKUP.get(chosenSig) || SIG_LOOKUP.get(isSciencePack || domainPack === 'general' || isBlankPack ? 'CPT' : 'LOR')!;
  const resolvedCategory = getCategoryForSig(meta.sig, { domainPack });
  const resolvedColor = getColorForSig(meta.sig, { domainPack });
  const scienceCatIdx = isSciencePack ? (SCIENCE_CATEGORIES as readonly string[]).indexOf(resolvedCategory) : -1;
  const resolvedCategoryIndex = isSciencePack ? (scienceCatIdx >= 0 ? scienceCatIdx : 0) : meta.categoryIndex;

  const topCandidates = sorted
    .filter(([sig]) => SIG_LOOKUP.has(sig) && (!isSciencePack || !SCIENCE_SUPPRESSED_AUTO_SIGS.has(sig) || explicitRequestedSigs.has(sig)))
    .slice(0, 5)
    .map(([sig, score]) => {
      const m = SIG_LOOKUP.get(sig)!;
      return {
        sig,
        label: m.label,
        category: getCategoryForSig(m.sig, { domainPack }),
        score: Math.round((score / maxScore) * 100) / 100,
      };
    });

  // Map extracted attributes into canonical field suggestions
  const suggestedFields: Record<string, string> = {};
  if (meta.sections) {
    for (const sec of meta.sections) {
      for (const field of sec.fields) {
        // Check if frontmatter already has this key or legacy key
        if (frontmatter[field.key]) {
          suggestedFields[field.key] = String(frontmatter[field.key]);
        }
      }
    }
  }
  if (lexicalTaxon) {
    if (lexicalTaxon.phylum) suggestedFields.taxonomic_phylum = lexicalTaxon.phylum;
    if (lexicalTaxon.meronymParts.length > 0) {
      suggestedFields.meronym_parts = lexicalTaxon.meronymParts.join(', ');
    }
  }

  return {
    sig: meta.sig,
    label: meta.label,
    category: resolvedCategory,
    categoryIndex: resolvedCategoryIndex,
    ...(meta.templateId ? { templateId: meta.templateId } : {}),
    ...(domainPack ? { domainPack } : {}),
    confidence: Math.round(confidence * 100) / 100,
    color: resolvedColor,
    topCandidates,
    suggestedFields,
    ...(affinityBreakdown.length > 0 ? { affinityBreakdown } : {}),
  };
}

// ── Smart Semantic Relationship Synthesizer (Relational Graph AI) ────────────

/**
 * Infers appropriate semantic relationship verbs between two typed SIG entities.
 */
export function inferSemanticRelationVerb(
  sourceSig: string,
  targetSig: string,
  contextText: string = ''
): string {
  const s = (sourceSig || '').toUpperCase();
  const t = (targetSig || '').toUpperCase();
  const ctx = contextText.toLowerCase();

  const sCat = SIG_LOOKUP.get(s)?.category;
  const tCat = SIG_LOOKUP.get(t)?.category;
  const isCharCat = (c?: string): boolean => c === 'Characters' || c === 'Characters & People' || c === 'Personal & Research';
  const isSocCat = (c?: string): boolean => c === 'Society & Civilization' || c === 'Civilization & Society';
  const isItemCat = (c?: string): boolean => c === 'Magic & Items' || c === 'Items & Objects';
  const isLocCat = (c?: string): boolean => c === 'Locations' || c === 'Cosmic Bodies';
  const isNarCat = (c?: string): boolean => c === 'Narrative' || c === 'Narrative & Writing';

  const isFactionSig = (sig: string): boolean => ['FAC', 'GLD', 'CRM', 'GOV', 'REL', 'ORG'].includes(sig);
  const isActorSource = isCharCat(sCat) || ['CHA', 'PER', 'FOE', 'BEI', 'NPC', 'FAC', 'GLD', 'ORG', 'GOV'].includes(s);
  const isFactionTarget = isFactionSig(t);
  const isConceptualPair = s === 'CPT' || t === 'CPT' || s === 'LAN' || t === 'LAN';

  // Target-aware contextual matching
  if (!isConceptualPair && (isItemCat(tCat) || ['ITM', 'ARF', 'IMA'].includes(t))) {
    if (ctx.includes('wield') || ctx.includes('bears') || ctx.includes('carries')) return 'wields';
    if (isActorSource || isLocCat(sCat) || ['INT', 'ITM', 'VEH'].includes(s)) return 'possesses';
  }

  if (!isConceptualPair && isFactionTarget) {
    if (ctx.includes('serves') || ctx.includes('pledged') || ctx.includes('member') || ctx.includes('loyal')) return 'pledged_to';
    if (ctx.includes('rules') || ctx.includes('leads') || ctx.includes('governs')) return 'leads';
    if (ctx.includes('opposes') || ctx.includes('rebels') || ctx.includes('enemy')) return 'rival_of';
    if (isActorSource) return isCharCat(sCat) ? 'member_of' : 'pledged_to';
  }

  // General explicit text context overrides
  if (ctx.includes('investigate') || ctx.includes('study') || ctx.includes('studies') || ctx.includes('analyze') || ctx.includes('analyzes')) return 'investigates';
  if (ctx.includes('stationed') || ctx.includes('assigned to') || ctx.includes('based at')) return 'stationed_at';
  if (ctx.includes('collect') || ctx.includes('harvest') || ctx.includes('extracted') || ctx.includes('recovered')) return 'collected_from';
  if (ctx.includes('monitor') || ctx.includes('measure') || ctx.includes('record') || ctx.includes('telemetry')) return 'monitors';
  if (ctx.includes('operate') || ctx.includes('pilots') || ctx.includes('calibrat')) return 'operates';
  if (ctx.includes('hypothesiz') || ctx.includes('theoriz') || ctx.includes('explains')) return 'explains';
  if (ctx.includes('quarantine') || ctx.includes('regulat') || ctx.includes('enforce') || ctx.includes('protocol')) return 'regulates';
  if (ctx.includes('resonate') || ctx.includes('pulse') || ctx.includes('emit')) return 'resonates_with';
  if (ctx.includes('ally') || ctx.includes('allied') || ctx.includes('friend')) return 'allied_with';
  if (ctx.includes('enemy') || ctx.includes('rival') || ctx.includes('nemesis') || ctx.includes('war')) return 'rival_of';
  if (ctx.includes('rules') || ctx.includes('governs') || ctx.includes('leads')) return 'leads';
  if (ctx.includes('born') || ctx.includes('native')) return 'native_of';

  // Domain Category Interactions (supports both legacy & canonical 101-SIG categories)
  if (sCat && isCharCat(sCat) && isFactionTarget) return 'pledged_to';
  if (isFactionSig(s) && isCharCat(tCat)) return 'patron_of';

  if (isCharCat(sCat) && isLocCat(tCat)) return 'resides_in';
  if (isLocCat(sCat) && isCharCat(tCat)) return 'harbors';

  if (isCharCat(sCat) && isItemCat(tCat)) return 'wields';
  if (isCharCat(sCat) && t === 'CUI') return 'prepares';
  if (isCharCat(sCat) && t === 'VEH') return 'operates';
  if (s === 'CUI' && t === 'CUI') return 'paired_with';
  if (isCharCat(sCat) && isCharCat(tCat)) return 'associated_with';

  if (s === 'CHP' || isNarCat(sCat)) {
    if (isCharCat(tCat)) return 'features';
    if (tCat === 'Locations') return 'set_in';
    return 'chronicles';
  }

  if (isFactionSig(s) && isFactionTarget) return 'treaty_with';
  if (isFactionSig(s) && tCat === 'Locations') return 'controls';

  if (s === 'QST' || s === 'ENC') {
    if (t === 'FOE' || isCharCat(tCat)) return 'targets';
    if (tCat === 'Locations') return 'located_at';
    if (isItemCat(tCat)) return 'rewards';
    return 'involves';
  }

  if (s === 'FOE' && tCat === 'Locations') return 'inhabits';

  // Technology, Research & General Purpose domain interactions
  if (s === 'MOD' && t === 'MOD') return 'depends_on';
  if (s === 'PRJ' && t === 'MOD') return 'modifies';
  if (s === 'PRJ' && (t === 'ORG' || t === 'FAC')) return 'owned_by';
  if (s === 'ORG' && t === 'PRJ') return 'executes';
  if (s === 'CPT' && t === 'CPT') return 'relates_to';
  if ((s === 'PER' || s === 'CHA') && (t === 'ORG' || t === 'FAC')) return 'member_of';
  if (s === 'REF') return 'attests';
  if ((s === 'CHA' || s === 'PER') && ['TEC', 'BIO', 'LTC', 'MOD'].includes(t)) return 'operates';

  // Default systemic relation
  return 'references';
}

/**
 * Returns the canonical category for any SIG code (or the science category when `domainPack === 'science'`).
 */
export function getCategoryForSig(sig: string, options?: { domainPack?: DomainPackId }): string {
  const norm = (sig || '').trim().toUpperCase();
  if (options?.domainPack === 'science') {
    return SCIENCE_CATEGORY_SCHEMA.sigToCategory[norm] ?? SCIENCE_CATEGORY_SCHEMA.defaultCategory;
  }
  if (options?.domainPack === 'general') {
    return GENERAL_CATEGORY_SCHEMA.sigToCategory[norm] ?? GENERAL_CATEGORY_SCHEMA.defaultCategory;
  }
  if (options?.domainPack === 'blank') {
    return BLANK_CATEGORY_SCHEMA.sigToCategory[norm] ?? BLANK_CATEGORY_SCHEMA.defaultCategory;
  }
  return SIG_LOOKUP.get(norm)?.category || 'Lore & History';
}

/**
 * Returns the display color for any SIG code (or the domain pack category color).
 */
export function getColorForSig(sig: string, options?: { domainPack?: DomainPackId }): string {
  const norm = (sig || '').trim().toUpperCase();
  if (options?.domainPack === 'science') {
    const sciCat = SCIENCE_CATEGORY_SCHEMA.sigToCategory[norm] ?? SCIENCE_CATEGORY_SCHEMA.defaultCategory;
    return SCIENCE_CATEGORY_COLORS[sciCat] ?? '#60a5fa';
  }
  if (options?.domainPack === 'general') {
    const genCat = GENERAL_CATEGORY_SCHEMA.sigToCategory[norm] ?? GENERAL_CATEGORY_SCHEMA.defaultCategory;
    return GENERAL_CATEGORY_SCHEMA.categoryColors[genCat] ?? '#60a5fa';
  }
  if (options?.domainPack === 'blank') {
    const blkCat = BLANK_CATEGORY_SCHEMA.sigToCategory[norm] ?? BLANK_CATEGORY_SCHEMA.defaultCategory;
    return BLANK_CATEGORY_SCHEMA.categoryColors[blkCat] ?? '#60a5fa';
  }
  const meta = SIG_LOOKUP.get(norm);
  if (meta) return meta.color;
  return '#64748b';
}
