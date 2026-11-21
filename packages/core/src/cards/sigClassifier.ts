// @target: /packages/core/src/cards/sigClassifier.ts [1-6] | @lang: typescript | @theory: Non-Generative AI Utility Scoring & Information Theory
// @intent: Mathematical Utility AI classifier and semantic relation synthesizer covering all 101 SIG catalog taxonomies across 13 canonical categories.

import { CATALOG_V2 } from './componentRegistry';
import { getDefaultTemplateForSig } from './templateRegistry';
import { lookupMasterTag } from '../tags/masterTagLibrary';
import { getDefaultYggdrasilLexicon, type ResolvedLexicalTaxon } from '../cognition/yggdrasilLexicalGraph';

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

export interface ClassificationResult {
  sig: string;
  label: string;
  category: string;
  categoryIndex: number;
  templateId?: string;
  confidence: number; // 0.0 to 1.0
  color: string;
  topCandidates: Array<{
    sig: string;
    label: string;
    category: string;
    score: number;
  }>;
  suggestedFields: Record<string, string>;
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
  INT: ['interior', 'room', 'chamber', 'hall', 'vault', 'cellar', 'throne room', 'sanctum', 'study', 'dungeon room', 'corridor'],
  ADS: ['adventure site', 'dungeon', 'tomb', 'crypt', 'ruins', 'lair', 'caverns', 'sanctuary', 'stronghold', 'depths', 'labyrinth', 'megadungeon'],

  // Species / Ecosystems
  FLO: ['flora', 'plant', 'herb', 'flower', 'fungus', 'tree', 'root', 'moss', 'botanical', 'medicinal plant', 'vegetation'],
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
  FAS: ['fashion', 'attire', 'clothing', 'garments', 'regalia', 'style', 'dress code', 'armor aesthetic', 'costume'],
  CUI: ['culinary', 'food', 'cuisine', 'delicacy', 'beverage', 'feast', 'brew', 'ration', 'tavern food', 'gastronomy'],
  ART: ['art', 'music', 'theater', 'sculpture', 'painting', 'literature', 'hymn', 'masterpiece', 'song', 'performance'],
  LAN: ['language', 'dialect', 'script', 'lexicon', 'tongue', 'runes', 'phonetics', 'alphabet', 'glyphs', 'linguistics'],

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
  CHP: ['chapter planning', 'chapter', 'act', 'prologue', 'epilogue', 'chronicle', 'session recap', 'book 1', 'book 2', 'interlude', 'synopsis goal', 'key events pacing'],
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
  VEH: ['vehicle', 'ship', 'starship', 'airship', 'vessel', 'carriage', 'mount', 'crew', 'hull integrity', 'speed acceleration'],

  // Personal, Research & General Purpose (§10.3 + Template Library)
  PER: ['memoir', 'biography', 'oral history', 'interviewee', 'real person', 'life dates', 'privacy consent'],
  MOD: ['code module', 'microservice', 'library', 'package', 'public api', 'tech debt', 'exports contracts', 'error handling', 'dependency surface'],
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
  const defaultTpl = getDefaultTemplateForSig(upperSig);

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
      upperSig.toLowerCase(),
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
    ...(defaultTpl ? { templateId: defaultTpl.id } : {}),
    color,
    sections: t.sections || [],
    keywords: allKws,
  });
}

for (const preset of Object.values(CATALOG_V2.presets)) {
  const upperSig = preset.sig.toUpperCase();
  if (metasBySig.has(upperSig)) continue;
  const defaultTpl = getDefaultTemplateForSig(upperSig);
  const catIndex = CATEGORY_INDEX_LOOKUP[preset.category] ?? 12;
  const color = CATEGORY_COLORS[preset.category] || '#60a5fa';
  const customKws = SIG_CUSTOM_KEYWORDS[upperSig] || [];
  const fieldKws: string[] = [];
  if (defaultTpl) {
    for (const sec of defaultTpl.sections) {
      fieldKws.push(sec.title.toLowerCase());
      for (const f of sec.fields) fieldKws.push(f.label.toLowerCase());
      for (const sub of sec.subsections ?? []) {
        for (const f of sub.fields) fieldKws.push(f.label.toLowerCase());
      }
    }
  }
  metasBySig.set(upperSig, {
    sig: upperSig,
    label: preset.label,
    category: preset.category,
    categoryIndex: catIndex,
    sourceHeading: preset.sourceHeading ?? `${preset.label} (${upperSig})`,
    ...(defaultTpl || preset.templateId ? { templateId: defaultTpl?.id ?? preset.templateId } : {}),
    color,
    sections: [],
    keywords: Array.from(
      new Set([
        upperSig.toLowerCase(),
        preset.label.toLowerCase(),
        preset.category.toLowerCase(),
        ...customKws.map((k) => k.toLowerCase()),
        ...fieldKws,
      ]),
    ),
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

// ── Common Alias Mappings ───────────────────────────────────────────────────
const ALIAS_TO_SIG: Record<string, string> = {
  character: 'CHA',
  char: 'CHA',
  person: 'CHA',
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
  company: 'ORG',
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
  act: 'CHP',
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

export interface ClassifyInput {
  title?: string;
  type?: string;
  tags?: string[];
  path?: string;
  frontmatter?: Record<string, any>;
  body?: string;
}

/**
 * Mathematically scores all 80 SIG catalog taxonomies against the input entity data.
 * Pure deterministic non-generative utility evaluation. Zero API calls, zero hallucination.
 */
export function classifyEntitySig(input: ClassifyInput): ClassificationResult {
  const { title = '', type = '', tags = [], path = '', frontmatter = {}, body = '' } = input;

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

  // 1. Direct SIG Code Match (Weight: 100.0)
  if (SIG_LOOKUP.has(normType)) {
    scores.set(normType, (scores.get(normType) || 0) + 100.0);
  }

  // 2. Exact Type Alias Match (Weight: 70.0)
  if (ALIAS_TO_SIG[lowerType]) {
    const targetSig = ALIAS_TO_SIG[lowerType];
    scores.set(targetSig, (scores.get(targetSig) || 0) + 70.0);
  }

  // 3. Tag Matches (Weight: 40.0 to 60.0 per tag match, cross-referenced with Master Tag Ontology)
  for (const tag of lowerTags) {
    const upperTag = tag.toUpperCase();
    if (SIG_LOOKUP.has(upperTag)) {
      scores.set(upperTag, (scores.get(upperTag) || 0) + 60.0);
    } else if (ALIAS_TO_SIG[tag]) {
      const sig = ALIAS_TO_SIG[tag];
      scores.set(sig, (scores.get(sig) || 0) + 40.0);
    } else {
      // Check master tag library semantic classification (balanced guidance)
      const master = lookupMasterTag(tag);
      if (master) {
        const sec = master.section || '';
        const cat = (master.category || '').toLowerCase();
        if (sec === 'Entity' && (cat.includes('class') || cat.includes('role') || cat.includes('archetype'))) {
          scores.set('CHA', (scores.get('CHA') || 0) + 18.0);
        } else if (cat.includes('ancestry') || cat.includes('lineage') || cat.includes('race')) {
          scores.set('RAC', (scores.get('RAC') || 0) + 18.0);
        } else if (sec === 'Location' && (cat.includes('environment') || cat.includes('site'))) {
          scores.set('LOC', (scores.get('LOC') || 0) + 18.0);
        } else if (sec === 'Magic' && (cat.includes('spell') || cat.includes('arcana'))) {
          scores.set('SPL', (scores.get('SPL') || 0) + 18.0);
        } else if ((sec === 'Defense' || sec === 'Offense') && (cat.includes('item') || cat.includes('equipment'))) {
          scores.set('ITM', (scores.get('ITM') || 0) + 18.0);
        } else if (sec === 'Factions' || (sec === 'Social' && (cat.includes('order') || cat.includes('guild') || cat.includes('faction') || cat.includes('structure')))) {
          scores.set('FAC', (scores.get('FAC') || 0) + 20.0);
        }
      }
    }
  }

  // 4. Catalog Field Key Prefixes in Frontmatter or Body (Weight: 45.0)
  const fmKeys = Object.keys(frontmatter).map((k) => k.toLowerCase());
  for (const sigMeta of ALL_80_SIGS) {
    const prefix = `${sigMeta.sig.toLowerCase()}_`;
    const matchedFmKeys = fmKeys.filter((k) => k.startsWith(prefix));
    if (matchedFmKeys.length > 0) {
      scores.set(sigMeta.sig, (scores.get(sigMeta.sig) || 0) + 45.0 * Math.min(matchedFmKeys.length, 3));
    }
  }

  // 5. Structural Profile Field Header Detection (High-Confidence Deterministic Weights: 50.0 to 85.0)
  // Detect structural markers in headers, bullet keys, bold keys, or frontmatter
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
    scores.set('CHA', (scores.get('CHA') || 0) + Math.min(charHitCount * 30.0, 90.0));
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
    scores.set('LOC', (scores.get('LOC') || 0) + Math.min(locHitCount * 30.0, 85.0));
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
    scores.set('FAC', (scores.get('FAC') || 0) + Math.min(facHitCount * 30.0, 85.0));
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
    scores.set('ITM', (scores.get('ITM') || 0) + Math.min(itmHitCount * 30.0, 85.0));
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
    scores.set('SPL', (scores.get('SPL') || 0) + Math.min(splHitCount * 30.0, 85.0));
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
    scores.set('FOE', (scores.get('FOE') || 0) + Math.min(foeHitCount * 30.0, 85.0));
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
    scores.set('RAC', (scores.get('RAC') || 0) + Math.min(racHitCount * 30.0, 90.0));
  }

// @target: artifacts/canvas-app/src/lib/sigClassifier.ts [495-545] | @lang: ts | @theory: Non-Generative AI Utility Scoring & Information Theory
// @intent: Strengthen lexical cues for race/species, locations, factions, and character profiles so entities are classified deterministically without misattribution.
  // 5. Title & Path Specific Lexical Triggers (Weight: 20.0 to 60.0)
  if (/^(chapter|act|part\s+\d+|prologue|interlude|epilogue)\b/i.test(lowerTitle)) {
    scores.set('CHP', (scores.get('CHP') || 0) + 55.0);
  }
  if (/species description template|race description template|species template|race template|the loom of life/i.test(lowerTitle) || /species description template|race description template|species template|race template|the loom of life/i.test(lowerBody)) {
    scores.set('RAC', (scores.get('RAC') || 0) + 85.0);
  } else if (/^(the loom of life|race codex|species description|species profile|race profile)/i.test(lowerTitle)) {
    scores.set('RAC', (scores.get('RAC') || 0) + 75.0);
  }
  if (/\b(dungeon|crypt|tomb|catacomb|caverns|ruins)\b/i.test(lowerTitle) || lowerPath.includes('dungeon')) {
    scores.set('ADS', (scores.get('ADS') || 0) + 30.0);
  }
  if (/\b(syndicate|empire|kingdom|cabal|order of|brotherhood|faction)\b/i.test(lowerTitle) || /a faction template|faction template|the fabric of power/i.test(lowerTitle) || /a faction template|faction template|faction identification/i.test(lowerBody) || /\b(faction:)\b/i.test(lowerTitle) || /\b(faction:)\b/i.test(lowerBody)) {
    scores.set('FAC', (scores.get('FAC') || 0) + 65.0);
  }
  if (/\b(lord|lady|captain|sir|dame|king|queen|prince|empress|keeper|scholar|master|father|brother|sister|elder|doctor|prof|professor)\b/i.test(lowerTitle) || /character profile:/i.test(lowerTitle) || /character profile:/i.test(lowerBody) || lowerPath.includes('characters/')) {
    scores.set('CHA', (scores.get('CHA') || 0) + 65.0);
  }
  if (/\b(sword|blade|staff|bow|dagger|shield|ring of|amulet of|talisman)\b/i.test(lowerTitle)) {
    scores.set('ARF', (scores.get('ARF') || 0) + 25.0);
    scores.set('ITM', (scores.get('ITM') || 0) + 20.0);
  }
  if (/primal dragons|the living echoes of power/i.test(lowerTitle) || /primal dragons/i.test(lowerBody)) {
    scores.set('BEI', (scores.get('BEI') || 0) + 55.0);
  }
  if (lowerPath.includes('location') || lowerPath.includes('cities/') || lowerPath.includes('settlements/')) {
    scores.set('LOC', (scores.get('LOC') || 0) + 45.0);
  }
  if (/^(city-state|city|town|settlement|port|haven):/i.test(lowerTitle) || /city-state:|port city|shifting port|locations template/i.test(lowerBody) || /\* location name:/i.test(lowerBody)) {
    scores.set('LOC', (scores.get('LOC') || 0) + 60.0);
  }
  if (/^(land|region|continent|caldera|isle):/i.test(lowerTitle) || /large continental landmass|realm dossier/i.test(lowerBody)) {
    scores.set('REG', (scores.get('REG') || 0) + 50.0);
    scores.set('WLD', (scores.get('WLD') || 0) + 40.0);
  }
  if (/\b(fleet|armada|flotilla|navy|conclave|cabal|syndicate)\b/i.test(lowerTitle)) {
    scores.set('FAC', (scores.get('FAC') || 0) + 60.0);
    scores.set('VEH', (scores.get('VEH') || 0) + 45.0);
  }
  if (/\b(haven|city|town|port|citadel|fortress|sanctum|isle|valley|oakhaven)\b/i.test(lowerTitle) || lowerTitle.endsWith('haven') || lowerTitle.endsWith('port') || lowerTitle.endsWith('ford') || lowerTitle.endsWith('shire') || lowerTitle.endsWith('burg')) {
    scores.set('LOC', (scores.get('LOC') || 0) + 60.0);
  }
  if (/\b(runes?|ward-runes?|sigils?|glyphs?|wards?)\b/i.test(lowerTitle)) {
    scores.set('ARF', (scores.get('ARF') || 0) + 60.0);
    scores.set('SPL', (scores.get('SPL') || 0) + 45.0);
  }
  if (/\b(mire|aether-mire|swamp|marsh|tide|abyss|fog|trench)\b/i.test(lowerTitle)) {
    scores.set('ECO', (scores.get('ECO') || 0) + 55.0);
    scores.set('MGS', (scores.get('MGS') || 0) + 45.0);
  }
  if (/\b(wraith|wraiths|specter|specters|phantom|ghost|monster|leviathan)\b/i.test(lowerTitle)) {
    scores.set('FOE', (scores.get('FOE') || 0) + 60.0);
    scores.set('BEI', (scores.get('BEI') || 0) + 45.0);
  }
  if (/\b(module|service|package|api|router|compiler|daemon|microservice)\b/i.test(lowerTitle) || /\bpublic\s+api\b|\btech\s+debt\b|\bexports\s+&\s+public\s+contracts\b/i.test(lowerBody)) {
    scores.set('MOD', (scores.get('MOD') || 0) + 60.0);
  }
  if (/\b(corp|corporation|company|agency|nonprofit|institute|foundation|inc\.|llc)\b/i.test(lowerTitle)) {
    scores.set('ORG', (scores.get('ORG') || 0) + 55.0);
  }
  if (/\b(project|migration|initiative|launch\s+plan|milestone)\b/i.test(lowerTitle) || /\bmilestones\b.*\brisks\s*&\s*dependencies\b/is.test(lowerBody)) {
    scores.set('PRJ', (scores.get('PRJ') || 0) + 55.0);
  }
  if (/\b(biotech|biotechnology|genetic|symbiont|bio-augment|neural\s+implant)\b/i.test(lowerTitle)) {
    scores.set('BIO', (scores.get('BIO') || 0) + 60.0);
  }
  if (/\b(lost\s+tech|ancient\s+tech|precursor\s+tech|relic\s+tech)\b/i.test(lowerTitle)) {
    scores.set('LTC', (scores.get('LTC') || 0) + 60.0);
  }

  // 5b. Yggdrasil Fractal Lexical Taxonomic Walk (Hypernyms -> SIG Root)
  const combinedText = `${lowerTitle} ${lowerPath} ${lowerTags.join(' ')} ${lowerBody.slice(0, 10000)}`;
  let lexicalTaxon: ResolvedLexicalTaxon | null = null;
  if (lowerTitle && !SIG_LOOKUP.has(normType) && !ALIAS_TO_SIG[lowerType]) {
    lexicalTaxon = getDefaultYggdrasilLexicon().resolveInheritedSigAndTags(lowerTitle, {
      contextTags: lowerTags,
      contextText: combinedText,
    });
    if (lexicalTaxon && lexicalTaxon.sig && lexicalTaxon.sig !== 'CPT') {
      const currentTopScore = Math.max(...Array.from(scores.values()));
      if (currentTopScore < 75.0) {
        scores.set(lexicalTaxon.sig, (scores.get(lexicalTaxon.sig) || 0) + 65.0);
      }
    }
  }

  // 6. Non-Generative Keyword Overlap (TF Scoring)
  const explicitMetaIntent = /\b(overview|guide|checklist)\b/.test(`${lowerTitle} ${lowerType} ${lowerTags.join(' ')}`);
  for (const sigMeta of ALL_SIGS) {
    let kwScore = 0;
    for (const kw of sigMeta.keywords) {
      if (kw.length < 3) continue;
      if (combinedText.includes(kw)) {
        kwScore += kw.length > 5 ? 2.5 : 1.2;
      }
    }
    if (kwScore > 0) {
      const cap = META_GUIDE_SIGS.has(sigMeta.sig) && !explicitMetaIntent ? 6.0 : 30.0;
      scores.set(sigMeta.sig, (scores.get(sigMeta.sig) || 0) + Math.min(kwScore, cap));
    }
  }

  // Rank all candidate SIGs
  const sorted = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
  const bestEntry = sorted[0];
  const maxScore = Math.max(bestEntry[1], 1.0);

  // Pick best or default to 'LOR' (Lore Module)
  const chosenSig = (bestEntry[1] > 0 ? bestEntry[0] : 'LOR').toUpperCase();
  const meta = SIG_LOOKUP.get(chosenSig) || SIG_LOOKUP.get('LOR')!;

  // Confidence calculation using softmax-like separation between 1st and 2nd
  const secondScore = sorted[1] ? sorted[1][1] : 0;
  const rawConfidence = bestEntry[1] > 50 ? 0.95 : Math.min(0.95, 0.4 + (bestEntry[1] - secondScore) / 40);
  const confidence = Math.max(0.5, Math.min(0.99, rawConfidence));

  const topCandidates = sorted
    .filter(([sig]) => SIG_LOOKUP.has(sig))
    .slice(0, 5)
    .map(([sig, score]) => {
      const m = SIG_LOOKUP.get(sig)!;
      return {
        sig,
        label: m.label,
        category: m.category,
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
    category: meta.category,
    categoryIndex: meta.categoryIndex,
    ...(meta.templateId ? { templateId: meta.templateId } : {}),
    confidence: Math.round(confidence * 100) / 100,
    color: meta.color,
    topCandidates,
    suggestedFields,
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

  // Target-aware contextual matching
  if (tCat === 'Magic & Items' || ['ITM', 'ARF', 'IMA'].includes(t)) {
    if (ctx.includes('wield') || ctx.includes('bears') || ctx.includes('carries')) return 'wields';
    return 'possesses';
  }

  if (tCat === 'Society & Civilization' || ['FAC', 'GLD', 'CRM', 'GOV', 'REL'].includes(t)) {
    if (ctx.includes('serves') || ctx.includes('pledged') || ctx.includes('member') || ctx.includes('loyal')) return 'pledged_to';
    if (ctx.includes('rules') || ctx.includes('leads') || ctx.includes('governs')) return 'leads';
    if (ctx.includes('opposes') || ctx.includes('rebels') || ctx.includes('enemy')) return 'rival_of';
    return 'pledged_to';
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

  // Domain Category Interactions
  // Character -> Faction
  if (sCat === 'Characters' && tCat === 'Society & Civilization') return 'pledged_to';
  if (sCat === 'Society & Civilization' && tCat === 'Characters') return 'patron_of';

  // Character -> Location
  if (sCat === 'Characters' && (tCat === 'Locations' || tCat === 'Cosmic Bodies')) return 'resides_in';
  if ((tCat === 'Locations' || tCat === 'Cosmic Bodies') && sCat === 'Characters') return 'harbors';

  // Character -> Item / Magic
  if (sCat === 'Characters' && tCat === 'Magic & Items') return 'wields';

  // Character -> Character
  if (sCat === 'Characters' && tCat === 'Characters') return 'associated_with';

  // Chapter -> Anything
  if (s === 'CHP' || sCat === 'Narrative') {
    if (tCat === 'Characters') return 'features';
    if (tCat === 'Locations') return 'set_in';
    return 'chronicles';
  }

  // Faction -> Faction
  if (sCat === 'Society & Civilization' && tCat === 'Society & Civilization') return 'treaty_with';

  // Faction -> Location
  if (sCat === 'Society & Civilization' && tCat === 'Locations') return 'controls';

  // Quest -> Anything
  if (s === 'QST' || s === 'ENC') {
    if (t === 'FOE' || tCat === 'Characters') return 'targets';
    if (tCat === 'Locations') return 'located_at';
    if (tCat === 'Magic & Items') return 'rewards';
    return 'involves';
  }

  // Monster / Foe -> Location
  if (s === 'FOE' && tCat === 'Locations') return 'inhabits';

  // Technology & General Purpose domain interactions
  if (s === 'MOD' && t === 'MOD') return 'depends_on';
  if (s === 'PRJ' && t === 'MOD') return 'modifies';
  if ((s === 'PER' || s === 'CHA') && (t === 'ORG' || t === 'FAC')) return 'member_of';
  if (s === 'REF') return 'attests';
  if ((s === 'CHA' || s === 'PER') && ['TEC', 'BIO', 'LTC'].includes(t)) return 'operates';

  // Default systemic relation
  return 'references';
}

/**
 * Returns the canonical category for any SIG code.
 */
export function getCategoryForSig(sig: string): string {
  const norm = (sig || '').trim().toUpperCase();
  return SIG_LOOKUP.get(norm)?.category || 'Lore & History';
}

/**
 * Returns the display color for any SIG code.
 */
export function getColorForSig(sig: string): string {
  const norm = (sig || '').trim().toUpperCase();
  const meta = SIG_LOOKUP.get(norm);
  if (meta) return meta.color;
  return '#64748b';
}
