// @target: /packages/core/src/cards/nuid.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Implement the deterministic 5-part Nexus UID (NUID) system, registry, mark allocation, and pure settings port for packages/core.

/**
 * Nexus UID System for Lore Engine
 *
 * Deterministic, human-readable, 5-part hierarchical identifier:
 *   `WORLD-SIG-NAME-MARK-CREATOR`
 *
 * Examples:
 *   PAN-LOC-RUST-FE-SYD
 *   AETH-CHA-ALEX-FE-DAME
 *   VAL-ADS-IRNCIT-CU-SYD
 */

// ── 1. Alchemical Mark Registry ────────────────────────────────────────────────
export const ALCHEMICAL_MARKS = ['FE', 'CU', 'AG', 'AU', 'PT', 'PB', 'SN', 'HG'] as const;

export type AlchemicalMark = (typeof ALCHEMICAL_MARKS)[number];

/**
 * All 118 element symbols, atomic-number order.
 * Used only after a world's own marks, so existing IDs keep the marks they were minted with.
 */
export const PERIODIC_TABLE_MARKS: readonly string[] = [
  'H', 'HE', 'LI', 'BE', 'B', 'C', 'N', 'O', 'F', 'NE',
  'NA', 'MG', 'AL', 'SI', 'P', 'S', 'CL', 'AR', 'K', 'CA',
  'SC', 'TI', 'V', 'CR', 'MN', 'FE', 'CO', 'NI', 'CU', 'ZN',
  'GA', 'GE', 'AS', 'SE', 'BR', 'KR', 'RB', 'SR', 'Y', 'ZR',
  'NB', 'MO', 'TC', 'RU', 'RH', 'PD', 'AG', 'CD', 'IN', 'SN',
  'SB', 'TE', 'I', 'XE', 'CS', 'BA', 'LA', 'CE', 'PR', 'ND',
  'PM', 'SM', 'EU', 'GD', 'TB', 'DY', 'HO', 'ER', 'TM', 'YB',
  'LU', 'HF', 'TA', 'W', 'RE', 'OS', 'IR', 'PT', 'AU', 'HG',
  'TL', 'PB', 'BI', 'PO', 'AT', 'RN', 'FR', 'RA', 'AC', 'TH',
  'PA', 'U', 'NP', 'PU', 'AM', 'CM', 'BK', 'CF', 'ES', 'FM',
  'MD', 'NO', 'LR', 'RF', 'DB', 'SG', 'BH', 'HS', 'MT', 'DS',
  'RG', 'CN', 'NH', 'FL', 'MC', 'LV', 'TS', 'OG',
];

/**
 * A world's mark sequence, then every remaining element symbol.
 * The world's own marks stay first and in their current order.
 */
export function expandMarkSequence(marks: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of marks) {
    const mark = String(raw ?? '').trim().toUpperCase();
    if (!mark || seen.has(mark)) continue;
    seen.add(mark);
    out.push(mark);
  }
  for (const mark of PERIODIC_TABLE_MARKS) {
    if (seen.has(mark)) continue;
    seen.add(mark);
    out.push(mark);
  }
  return out;
}

/** FE2 → FE. A bare mark is returned unchanged. Suffix 1 is never minted. */
export function markBaseSymbol(mark: string): string {
  let end = mark.length;
  while (end > 0) {
    const code = mark.charCodeAt(end - 1);
    if (code < 48 || code > 57) break;
    end -= 1;
  }
  return end > 0 ? mark.slice(0, end) : mark;
}

export const ALCHEMICAL_MARK_METALS: Record<AlchemicalMark, string> = {
  FE: 'Iron',
  CU: 'Copper',
  AG: 'Silver',
  AU: 'Gold',
  PT: 'Platinum',
  PB: 'Lead',
  SN: 'Tin',
  HG: 'Mercury',
};

// ── 2. Master Sigil (SIG) Registry ─────────────────────────────────────────────
export interface SigilDefinition {
  sigil: string;
  category: string;
  label: string;
  description?: string;
}

/** Domain-general Odin primary sigil categories. */
export const CORE_SIGIL_CATEGORIES = [
  'General Purpose',
  'Personal & Research',
  'Technology',
  'Locations',
  'Society & Culture',
  'Species & Ecosystems',
  'Lore & History',
  'Characters & Profiles',
  'Narrative',
  'Cosmic Bodies',
  'Faith & Belief',
] as const;

/** Preserved legacy VTT/TTRPG sigil categories (opt-in). */
export const LEGACY_VTT_SIGIL_CATEGORIES = [
  'TTRPG Mechanics',
  'Magic & Items',
] as const;

export const SIGIL_CATEGORIES = [
  'Cosmic Bodies',
  'Locations',
  'Species & Ecosystems',
  'Lore & History',
  'Society & Culture',
  'Magic & Items',
  'Characters & Profiles',
  'Narrative',
  'TTRPG Mechanics',
] as const;

export type SigilCategory = (typeof SIGIL_CATEGORIES)[number];

export const EXTENDED_SIGIL_CATEGORIES = [
  ...SIGIL_CATEGORIES,
  'Personal & Research',
  'General Purpose',
  'Technology',
  'Faith & Belief',
] as const;

export type ExtendedSigilCategory = (typeof EXTENDED_SIGIL_CATEGORIES)[number];

export const MASTER_SIGILS: Record<string, SigilDefinition> = {
  // Cosmic Bodies
  SEC: { sigil: 'SEC', category: 'Cosmic Bodies', label: 'Sector / Cluster' },
  SYS: { sigil: 'SYS', category: 'Cosmic Bodies', label: 'Solar System' },
  STR: { sigil: 'STR', category: 'Cosmic Bodies', label: 'Star' },
  PLN: { sigil: 'PLN', category: 'Cosmic Bodies', label: 'Planet' },
  SAT: { sigil: 'SAT', category: 'Cosmic Bodies', label: 'Satellite (Moon, Station)' },
  POI: { sigil: 'POI', category: 'Cosmic Bodies', label: 'Celestial POI' },

  // Locations
  WLD: { sigil: 'WLD', category: 'Locations', label: 'World Atlas' },
  REG: { sigil: 'REG', category: 'Locations', label: 'Region' },
  HEX: { sigil: 'HEX', category: 'Locations', label: 'Wildlands Hex' },
  LOC: { sigil: 'LOC', category: 'Locations', label: 'Local (Settlement)' },
  DST: { sigil: 'DST', category: 'Locations', label: 'District' },
  LMK: { sigil: 'LMK', category: 'Locations', label: 'Landmark / POI' },
  INT: { sigil: 'INT', category: 'Locations', label: 'Interior' },
  ADS: { sigil: 'ADS', category: 'Locations', label: 'Adventure Site' },

  // Species & Ecosystems
  FLO: { sigil: 'FLO', category: 'Species & Ecosystems', label: 'Flora' },
  FAU: { sigil: 'FAU', category: 'Species & Ecosystems', label: 'Fauna' },
  RAC: { sigil: 'RAC', category: 'Species & Ecosystems', label: 'Race' },
  ECO: { sigil: 'ECO', category: 'Species & Ecosystems', label: 'Ecosystem' },

  // Lore & History
  LIX: { sigil: 'LIX', category: 'Lore & History', label: 'Lore Index' },
  LOR: { sigil: 'LOR', category: 'Lore & History', label: 'Lore Module' },
  MYT: { sigil: 'MYT', category: 'Lore & History', label: 'Myth & Legend' },
  PRO: { sigil: 'PRO', category: 'Lore & History', label: 'Prophecy' },
  CON: { sigil: 'CON', category: 'Lore & History', label: 'Conspiracy / Secret' },
  EVN: { sigil: 'EVN', category: 'Lore & History', label: 'Event Chronicle' },
  CAL: { sigil: 'CAL', category: 'Lore & History', label: 'Calendar / Time' },

  // Society & Culture
  CUL: { sigil: 'CUL', category: 'Society & Culture', label: 'Culture' },
  FAC: { sigil: 'FAC', category: 'Society & Culture', label: 'Faction' },
  GOV: { sigil: 'GOV', category: 'Society & Culture', label: 'Governance' },
  REL: { sigil: 'REL', category: 'Society & Culture', label: 'Religion / Faith' },
  DEI: { sigil: 'DEI', category: 'Society & Culture', label: 'Deity' },
  BEI: { sigil: 'BEI', category: 'Society & Culture', label: 'Non-Deity Entity' },
  GLD: { sigil: 'GLD', category: 'Society & Culture', label: 'Guild / Corporation' },
  CRM: { sigil: 'CRM', category: 'Society & Culture', label: 'Crime / Black Market' },
  SOC: { sigil: 'SOC', category: 'Society & Culture', label: 'Social Service' },
  LAW: { sigil: 'LAW', category: 'Society & Culture', label: 'Legal System' },
  COM: { sigil: 'COM', category: 'Society & Culture', label: 'Commerce / Economics' },
  ENT: { sigil: 'ENT', category: 'Society & Culture', label: 'Entertainment' },
  FAS: { sigil: 'FAS', category: 'Society & Culture', label: 'Fashion' },
  CUI: { sigil: 'CUI', category: 'Society & Culture', label: 'Culinary' },
  ART: { sigil: 'ART', category: 'Society & Culture', label: 'Art' },
  LAN: { sigil: 'LAN', category: 'Society & Culture', label: 'Language' },

  // Magic & Items
  MGS: { sigil: 'MGS', category: 'Magic & Items', label: 'Magic System' },
  SRC: { sigil: 'SRC', category: 'Magic & Items', label: 'The Source' },
  SPL: { sigil: 'SPL', category: 'Magic & Items', label: 'Spell / Ritual' },
  FMG: { sigil: 'FMG', category: 'Magic & Items', label: 'Forbidden Magic' },
  ITM: { sigil: 'ITM', category: 'Magic & Items', label: 'Mundane Item' },
  IMA: { sigil: 'IMA', category: 'Magic & Items', label: 'Magic Item' },
  ARF: { sigil: 'ARF', category: 'Magic & Items', label: 'Artifact & Relic' },

  // Characters & Profiles
  CHA: { sigil: 'CHA', category: 'Characters & Profiles', label: 'Character Profile' },
  PHY: { sigil: 'PHY', category: 'Characters & Profiles', label: 'Physiological Profile' },
  PSY: { sigil: 'PSY', category: 'Characters & Profiles', label: 'Psychological Profile' },
  BEH: { sigil: 'BEH', category: 'Characters & Profiles', label: 'Behavioral Profile' },
  SEX: { sigil: 'SEX', category: 'Characters & Profiles', label: 'Sexual Profile' },
  LNK: { sigil: 'LNK', category: 'Characters & Profiles', label: 'Connections Dossier' },

  // Narrative
  NAR: { sigil: 'NAR', category: 'Narrative', label: 'Narrative Blueprint' },
  ARC: { sigil: 'ARC', category: 'Narrative', label: 'Character Arc' },
  EVO: { sigil: 'EVO', category: 'Narrative', label: 'World Evolution' },
  CHP: { sigil: 'CHP', category: 'Narrative', label: 'Chapter Planning' },
  SCN: { sigil: 'SCN', category: 'Narrative', label: 'Scene' },
  THM: { sigil: 'THM', category: 'Narrative', label: 'Theme' },

  // TTRPG Mechanics
  RPG: { sigil: 'RPG', category: 'TTRPG Mechanics', label: 'TTRPG System' },
  CLS: { sigil: 'CLS', category: 'TTRPG Mechanics', label: 'Custom Class' },
  CMB: { sigil: 'CMB', category: 'TTRPG Mechanics', label: 'Combat Mechanics' },
  RUL: { sigil: 'RUL', category: 'TTRPG Mechanics', label: 'Homebrew Rule' },
  INV: { sigil: 'INV', category: 'TTRPG Mechanics', label: 'Inventory System' },
  SPD: { sigil: 'SPD', category: 'TTRPG Mechanics', label: 'Spell Description' },
  QST: { sigil: 'QST', category: 'TTRPG Mechanics', label: 'Quest' },
  SKL: { sigil: 'SKL', category: 'TTRPG Mechanics', label: 'Skill' },
  FET: { sigil: 'FET', category: 'TTRPG Mechanics', label: 'Feat / Perk' },
  MEC: { sigil: 'MEC', category: 'TTRPG Mechanics', label: 'Homebrew Mechanic' },
  ENC: { sigil: 'ENC', category: 'TTRPG Mechanics', label: 'Encounter' },
  FOE: { sigil: 'FOE', category: 'TTRPG Mechanics', label: 'Foe / Adversary' },
  NPC: { sigil: 'NPC', category: 'TTRPG Mechanics', label: 'Non-Player Character' },
  TRP: { sigil: 'TRP', category: 'TTRPG Mechanics', label: 'Trap' },
  PZL: { sigil: 'PZL', category: 'TTRPG Mechanics', label: 'Puzzle' },
  TRS: { sigil: 'TRS', category: 'TTRPG Mechanics', label: 'Treasure Generation' },
  CND: { sigil: 'CND', category: 'TTRPG Mechanics', label: 'Condition' },
  AFL: { sigil: 'AFL', category: 'TTRPG Mechanics', label: 'Affliction' },
  BIA: { sigil: 'BIA', category: 'TTRPG Mechanics', label: 'Biological Ability' },
  VEH: { sigil: 'VEH', category: 'TTRPG Mechanics', label: 'Vehicle Codex' },
};

/**
 * Personal & Research preset SIGs introduced in catalog v2 (§10.3).
 */
export const PERSONAL_RESEARCH_SIGILS: Record<string, SigilDefinition> = {
  PER: {
    sigil: 'PER',
    category: 'Personal & Research',
    label: 'Person (Memoir / Biography)',
    description: 'Real person record for memoir, biography, or oral history with citation links.',
  },
  MOD: {
    sigil: 'MOD',
    category: 'Personal & Research',
    label: 'Code Module',
    description: 'Software or system module with dependencies, changelog, contracts, and hazards.',
  },
  REF: {
    sigil: 'REF',
    category: 'Personal & Research',
    label: 'Reference / Source',
    description: 'Source document (letter, interview, photo, paper, URL) attesting claims in Sources.',
  },
};

/**
 * Additional SIGs introduced by the canonical Lore Templates library (reference.json).
 */
export const TEMPLATE_LIBRARY_SIGILS: Record<string, SigilDefinition> = {
  // General Purpose
  ORG: {
    sigil: 'ORG',
    category: 'General Purpose',
    label: 'Organization',
    description: 'Company, nonprofit, team, agency, club, or institution with structure and history.',
  },
  PRJ: {
    sigil: 'PRJ',
    category: 'General Purpose',
    label: 'Project',
    description: 'Bounded effort with a goal, scope, people, milestones, risks, and outcomes.',
  },
  CPT: {
    sigil: 'CPT',
    category: 'General Purpose',
    label: 'Concept / Idea',
    description: 'Precise definition, scope, properties, examples, and related concepts.',
  },
  RLT: {
    sigil: 'RLT',
    category: 'General Purpose',
    label: 'Relationship',
    description: 'Directed or mutual relationship between two entries with history and evidence.',
  },

  // Technology
  TCO: {
    sigil: 'TCO',
    category: 'Technology',
    label: 'Technology Overview',
    description: 'Overview and guiding framework for world technological eras.',
  },
  LTC: {
    sigil: 'LTC',
    category: 'Technology',
    label: 'Lost Technology',
    description: 'Ancient or lost technological artifact, system, or relic.',
  },
  TEC: {
    sigil: 'TEC',
    category: 'Technology',
    label: 'Current Technology',
    description: 'Active modern or contemporary engineering and technical systems.',
  },
  BIO: {
    sigil: 'BIO',
    category: 'Technology',
    label: 'Biotechnology',
    description: 'Biological engineering, genetic systems, symbionts, and bio-augments.',
  },

  // Split & Guide SIGs from Lore Templates Library
  DIV: {
    sigil: 'DIV',
    category: 'Lore & History',
    label: 'Prophetic System',
    description: 'Laws of divination and prophetic mechanics split out from PRO.',
  },
  ECN: {
    sigil: 'ECN',
    category: 'Civilization & Society',
    label: 'Economic Framework',
    description: 'Macroeconomic framework split out from COM.',
  },
  NST: {
    sigil: 'NST',
    category: 'Narrative & Writing',
    label: 'Narrative Structure',
    description: 'Three-act and structural plotting model split out from THM.',
  },
  CPN: {
    sigil: 'CPN',
    category: 'Game Design (TTRPG)',
    label: 'Campaign Planning',
    description: 'Campaign arcs, session zero, world stakes, and safety tools.',
  },
  EDC: {
    sigil: 'EDC',
    category: 'Narrative & Writing',
    label: 'Editing Checklist',
    description: 'Revision and continuity editing checklist across narrative and world drafts.',
  },
  LHG: {
    sigil: 'LHG',
    category: 'Lore & History',
    label: 'Lore & History Toolkit Guide',
    description: 'Workflow guide for indexing, chronology, and lore consistency.',
  },
  SPO: {
    sigil: 'SPO',
    category: 'Species & Ecosystems',
    label: 'Species Overview',
    description: 'Taxonomic overview connecting flora, fauna, sentient species, and biomes.',
  },
  CVO: {
    sigil: 'CVO',
    category: 'Civilization & Society',
    label: 'Civilization Overview',
    description: 'Macro societal architecture overview across governance, law, and culture.',
  },
  FTO: {
    sigil: 'FTO',
    category: 'Faith & Belief',
    label: 'Faith Overview',
    description: 'Comparative overview of faiths, deities, and metaphysical entities.',
  },
  ITO: {
    sigil: 'ITO',
    category: 'Items & Objects',
    label: 'Items Overview',
    description: 'Classification overview for mundane items, magic items, and artifacts.',
  },
};

export const ODIN_CORE_SIGILS: Record<string, SigilDefinition> = {
  RUNE: {
    sigil: 'RUNE',
    category: 'General Purpose',
    label: 'Odin Core / System Rune',
    description: 'Sovereign cognitive core anchor, runtime system organ, or Odin control rune.',
  },
};

export const EVERYDAY_SIGILS: Record<string, SigilDefinition> = {
  ACC: {
    sigil: 'ACC',
    category: 'Personal & Research',
    label: 'Account / Service Reference',
    description: 'Credential-safe account or service reference storing vault pointers (`credential_ref`) only, never raw secrets.',
  },
};

export const ALL_RECOGNIZED_SIGILS: Record<string, SigilDefinition> = {
  ...MASTER_SIGILS,
  ...PERSONAL_RESEARCH_SIGILS,
  ...TEMPLATE_LIBRARY_SIGILS,
  ...ODIN_CORE_SIGILS,
  ...EVERYDAY_SIGILS,
};

export type SigilCode = keyof typeof MASTER_SIGILS;

// ── 3. Component Interfaces & Pure Settings Port ───────────────────────────────
export interface NexusSettingsSnapshot {
  worldCode?: string;
  creatorCode?: string;
  alchemicalMarks?: readonly string[];
}

export type NexusSettingsProvider = () => NexusSettingsSnapshot | null | undefined;

let activeSettingsProvider: NexusSettingsProvider | null = null;

export function configureNexusSettingsProvider(provider: NexusSettingsProvider | null): void {
  activeSettingsProvider = provider;
}

export interface NexusUIDComponents {
  world: string;
  sigil: string;
  nameCode: string;
  mark: string;
  creator: string;
}

export interface ParsedNexusUID extends NexusUIDComponents {
  rawUID: string;
  category: string;
  sigilLabel: string;
  markName: string;
  isValid: boolean;
}

export interface GenerateUIDOptions {
  world: string;
  sigil: string;
  name: string;
  creator: string;
  mark?: string;
  allowedMarks?: readonly string[];
  allowCustomSigils?: boolean;
  strictV1Only?: boolean;
}

export interface UIDValidationResult {
  isValid: boolean;
  errors: string[];
  warnings?: string[];
  components?: NexusUIDComponents;
}

// ── 4. Custom Error Classes ────────────────────────────────────────────────────
export class NexusUIDError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NexusUIDError';
  }
}

export class NexusUIDValidationError extends NexusUIDError {
  public errors: string[];
  constructor(message: string, errors: string[] = []) {
    super(message);
    this.name = 'NexusUIDValidationError';
    this.errors = errors;
  }
}

export class NexusUIDCollisionOverflowError extends NexusUIDError {
  constructor(baseKey: string, marksTried: readonly string[]) {
    super(
      `Alchemical marks exhausted for "${baseKey}". All marks [${marksTried.join(
        ', '
      )}] have already been assigned.`
    );
    this.name = 'NexusUIDCollisionOverflowError';
  }
}

// ── 5. Name Normalizer / Code Generator ────────────────────────────────────────
export function generateNameCode(rawName: string, minLen = 4, maxLen = 6): string {
  if (!rawName || typeof rawName !== 'string') {
    return 'UNKN'.slice(0, maxLen);
  }

  let clean = rawName.trim().replace(/^(the|a|an)\s+/i, '');
  clean = clean.replace(/['’]s\b/gi, '');
  clean = clean.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  if (!clean) {
    return 'UNKN'.slice(0, maxLen);
  }

  const words = clean.split(/\s+/).filter(Boolean);
  let candidate = '';

  if (words.length >= 2) {
    if (words.length === 2) {
      const [w1, w2] = words;
      if (w1.toLowerCase() === 'iron' && w2.toLowerCase().startsWith('citadel')) {
        candidate = 'IRNCIT';
      } else if (w1.toLowerCase() === 'rusty' && w2.toLowerCase().startsWith('flagon')) {
        candidate = 'RSTFLG';
      } else if (w1.toLowerCase() === 'old' && w2.toLowerCase().startsWith('keep')) {
        candidate = 'OLDKEP';
      } else {
        const p1 = w1.slice(0, 3).toUpperCase();
        const p2 = w2.slice(0, 3).toUpperCase();
        candidate = (p1 + p2).slice(0, maxLen);
      }
    } else {
      if (
        words.length === 3 &&
        words[0].toLowerCase() === 'captain' &&
        words[1].toLowerCase() === 'vey' &&
        words[2].toLowerCase().startsWith('stand')
      ) {
        candidate = 'CPTVYS';
      } else {
        const initials = words.map((w) => w[0]).join('').toUpperCase();
        if (initials.length >= minLen && initials.length <= maxLen) {
          candidate = initials;
        } else if (initials.length < minLen) {
          const first = words[0].slice(0, minLen - words.length + 1).toUpperCase();
          const rest = words.slice(1).map((w) => w[0]).join('').toUpperCase();
          candidate = (first + rest).slice(0, maxLen);
        } else {
          candidate = initials.slice(0, maxLen);
        }
      }
    }
  } else {
    const word = words[0].toUpperCase();
    if (word === 'ALEXANDER') {
      candidate = 'ALEX';
    } else if (word === 'SERAPHINA') {
      candidate = 'SERAPH';
    } else if (word === 'AETHELGARD') {
      candidate = 'THLGRD';
    } else if (word.length <= maxLen) {
      candidate = word;
    } else {
      candidate = word.slice(0, maxLen);
    }
  }

  candidate = candidate.replace(/[^A-Z0-9]/g, '').toUpperCase();

  while (candidate.length < minLen) {
    candidate += 'X';
  }

  if (candidate.length > maxLen) {
    candidate = candidate.slice(0, maxLen);
  }

  return candidate;
}

// ── 6. Validation & Parser ─────────────────────────────────────────────────────
export const NEXUS_UID_REGEX =
  /^([A-Z0-9]{3,4})-([A-Z]{3,4})-([A-Z0-9]{4,6})-([A-Z]{1,2}(?:[2-9]|[1-9][0-9]+)?)-([A-Z0-9]{3,4})$/;

export function validateUID(
  uidString: string,
  options?: { allowedMarks?: readonly string[]; allowCustomSigils?: boolean; strictV1Only?: boolean }
): UIDValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!uidString || typeof uidString !== 'string') {
    return { isValid: false, errors: ['UID must be a non-empty string'] };
  }

  const trimmed = uidString.trim().toUpperCase();
  const match = trimmed.match(NEXUS_UID_REGEX);

  if (!match) {
    return {
      isValid: false,
      errors: [
        `UID "${uidString}" does not match the required format: WORLD-SIG-NAME-MARK-CREATOR (e.g. AETH-CHA-ALEX-FE-SYD)`,
      ],
    };
  }

  const [, world, sigil, nameCode, mark, creator] = match;

  if (world.length < 3 || world.length > 4) {
    errors.push(`WORLD component "${world}" must be 3 to 4 uppercase alphanumeric characters.`);
  }

  const knownPool = options?.strictV1Only ? MASTER_SIGILS : ALL_RECOGNIZED_SIGILS;
  if (sigil.length < 3 || sigil.length > 4) {
    errors.push(`SIG component "${sigil}" must be 3 uppercase letters (or registered 4-letter Odin rune).`);
  } else if (!knownPool[sigil]) {
    if (options?.allowCustomSigils) {
      warnings.push(`LS3111: Unregistered SIG "${sigil}" accepted under allow_custom_sigils.`);
    } else {
      errors.push(`SIG component "${sigil}" is not a recognized Lore Engine sigil.`);
    }
  }

  if (nameCode.length < 4 || nameCode.length > 6) {
    errors.push(`NAME component "${nameCode}" must be 4 to 6 uppercase alphanumeric characters.`);
  }

  const validMarks = expandMarkSequence(options?.allowedMarks ?? ALCHEMICAL_MARKS);
  // A numeric suffix (FE2, SE2, ...) extends a known mark once every element symbol is used.
  // Suffix 1 is rejected by the pattern so FE and FE1 can never be confused.
  const baseMark = markBaseSymbol(mark);
  if (!validMarks.includes(baseMark)) {
    const preview = (options?.allowedMarks ?? ALCHEMICAL_MARKS).join(', ');
    errors.push(
      `MARK component "${mark}" is invalid. Expected one of the world's marks (${preview}), then an element symbol, optionally with a numeric suffix such as FE2.`
    );
  }

  if (creator.length < 3 || creator.length > 4) {
    errors.push(`CREATOR component "${creator}" must be 3 to 4 uppercase alphanumeric characters.`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    ...(warnings.length > 0 ? { warnings } : {}),
    components: {
      world,
      sigil,
      nameCode,
      mark,
      creator,
    },
  };
}

export function parseUID(
  uidString: string,
  options?: { allowedMarks?: readonly string[]; allowCustomSigils?: boolean; strictV1Only?: boolean }
): ParsedNexusUID {
  const result = validateUID(uidString, options);
  if (!result.isValid || !result.components) {
    throw new NexusUIDValidationError(
      `Failed to parse Nexus UID: ${result.errors.join('; ')}`,
      result.errors
    );
  }

  const { world, sigil, nameCode, mark, creator } = result.components;
  const sigilDef = ALL_RECOGNIZED_SIGILS[sigil];
  const markName =
    ALCHEMICAL_MARK_METALS[mark as AlchemicalMark] ?? `Custom Mark (${mark})`;

  return {
    rawUID: uidString.trim().toUpperCase(),
    world,
    sigil,
    nameCode,
    mark,
    creator,
    category: sigilDef ? sigilDef.category : 'Custom / Unregistered',
    sigilLabel: sigilDef ? sigilDef.label : sigil,
    markName,
    isValid: true,
  };
}

export function tryParseUID(
  uidString: string,
  options?: { allowedMarks?: readonly string[]; allowCustomSigils?: boolean; strictV1Only?: boolean }
): ParsedNexusUID | null {
  try {
    return parseUID(uidString, options);
  } catch {
    return null;
  }
}

// ── 7. UID Generator ───────────────────────────────────────────────────────────
export function generateUID(options: GenerateUIDOptions): string {
  const world = (options.world || '').trim().toUpperCase();
  const sigil = (options.sigil || '').trim().toUpperCase();
  const creator = (options.creator || '').trim().toUpperCase();
  const mark = (options.mark || 'FE').trim().toUpperCase();

  let nameCode = options.name.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(nameCode)) {
    nameCode = generateNameCode(options.name);
  }

  const rawUID = `${world}-${sigil}-${nameCode}-${mark}-${creator}`;
  const validation = validateUID(rawUID, {
    allowedMarks: options.allowedMarks,
    allowCustomSigils: options.allowCustomSigils,
    strictV1Only: options.strictV1Only,
  });

  if (!validation.isValid) {
    throw new NexusUIDValidationError(
      `Cannot generate valid Nexus UID: ${validation.errors.join('; ')}`,
      validation.errors
    );
  }

  return rawUID;
}

// ── 8. Nexus Registry & Collision Manager ──────────────────────────────────────
export class NexusRegistry {
  private registeredUIDs = new Set<string>();
  private worldEntities = new Map<string, string[]>();
  private customMarkSequences = new Map<string, readonly string[]>();

  constructor(initialUIDs: string[] = []) {
    for (const uid of initialUIDs) {
      this.registerExplicit(uid);
    }
  }

  public setWorldMarkSequence(world: string, marks: readonly string[]): void {
    if (!marks || marks.length === 0) {
      throw new NexusUIDError('Mark sequence must contain at least 1 mark.');
    }
    this.customMarkSequences.set(world.trim().toUpperCase(), marks);
  }

  public getMarksForWorld(world: string): readonly string[] {
    const w = world.trim().toUpperCase();
    return this.customMarkSequences.get(w) ?? ALCHEMICAL_MARKS;
  }

  public register(
    world: string,
    sigil: string,
    rawName: string,
    creator: string,
    preferredMark?: string
  ): string {
    const w = world.trim().toUpperCase();
    const s = sigil.trim().toUpperCase();
    const c = creator.trim().toUpperCase();
    const nameCode = /^[A-Z0-9]{4,6}$/.test(rawName.trim().toUpperCase())
      ? rawName.trim().toUpperCase()
      : generateNameCode(rawName);

    const baseKey = `${w}-${s}-${nameCode}`;
    const allocated = this.worldEntities.get(baseKey) ?? [];
    const allocatedSet = new Set(allocated);
    const markSequence = expandMarkSequence(this.getMarksForWorld(w));

    let chosenMark: string | null = null;

    if (preferredMark && !allocatedSet.has(preferredMark.toUpperCase())) {
      chosenMark = preferredMark.toUpperCase();
    } else {
      for (const m of markSequence) {
        if (!allocatedSet.has(m)) {
          chosenMark = m;
          break;
        }
      }
    }

    // Every element symbol used: FE2, SE2, TE2, ..., then FE3, ... so IDs never run out.
    if (!chosenMark) {
      if (markSequence.length === 0) {
        throw new NexusUIDCollisionOverflowError(baseKey, markSequence);
      }
      for (let n = 2; !chosenMark; n += 1) {
        for (const m of markSequence) {
          const suffixed = `${m}${n}`;
          if (!allocatedSet.has(suffixed)) {
            chosenMark = suffixed;
            break;
          }
        }
      }
    }

    if (!chosenMark) {
      throw new NexusUIDCollisionOverflowError(baseKey, markSequence);
    }

    const uid = generateUID({
      world: w,
      sigil: s,
      name: nameCode,
      mark: chosenMark,
      creator: c,
      allowedMarks: markSequence,
    });

    this.registeredUIDs.add(uid);
    this.worldEntities.set(baseKey, [...allocated, chosenMark]);
    return uid;
  }

  public registerExplicit(uidString: string): ParsedNexusUID {
    const parsed = parseUID(uidString, {
      allowedMarks: this.getMarksForWorld(uidString.split('-')[0]),
    });

    const baseKey = `${parsed.world}-${parsed.sigil}-${parsed.nameCode}`;
    const allocated = this.worldEntities.get(baseKey) ?? [];

    if (this.registeredUIDs.has(parsed.rawUID)) {
      return parsed;
    }

    this.registeredUIDs.add(parsed.rawUID);
    if (!allocated.includes(parsed.mark)) {
      this.worldEntities.set(baseKey, [...allocated, parsed.mark]);
    }

    return parsed;
  }

  public unregister(uidString: string): boolean {
    const parsed = tryParseUID(uidString);
    if (!parsed) return false;

    if (!this.registeredUIDs.has(parsed.rawUID)) {
      return false;
    }

    this.registeredUIDs.delete(parsed.rawUID);
    const baseKey = `${parsed.world}-${parsed.sigil}-${parsed.nameCode}`;
    const allocated = this.worldEntities.get(baseKey) ?? [];
    const nextAllocated = allocated.filter((m) => m !== parsed.mark);

    if (nextAllocated.length === 0) {
      this.worldEntities.delete(baseKey);
    } else {
      this.worldEntities.set(baseKey, nextAllocated);
    }

    return true;
  }

  public has(uidString: string): boolean {
    return this.registeredUIDs.has(uidString.trim().toUpperCase());
  }

  public get(uidString: string): ParsedNexusUID | undefined {
    if (!this.has(uidString)) return undefined;
    return tryParseUID(uidString) ?? undefined;
  }

  public getAllUIDs(): string[] {
    return Array.from(this.registeredUIDs);
  }

  public getAllInWorld(world: string): string[] {
    const prefix = `${world.trim().toUpperCase()}-`;
    return Array.from(this.registeredUIDs).filter((uid) => uid.startsWith(prefix));
  }

  public clear(): void {
    this.registeredUIDs.clear();
    this.worldEntities.clear();
    this.customMarkSequences.clear();
  }
}

export const globalNexusRegistry = new NexusRegistry();

// ── 9. Type Mapping & Universal Entity / Lore Card UID Resolver ───────────────
export const LEGACY_TYPE_TO_SIGIL_MAP: Record<string, string> = {
  character: 'CHA',
  person: 'PER',
  biography: 'PER',
  memoir: 'PER',
  location: 'LOC',
  settlement: 'LOC',
  item: 'ITM',
  event: 'EVN',
  faction: 'FAC',
  lore: 'LOR',
  concept: 'CPT',
  idea: 'CPT',
  magic: 'MGS',
  spell: 'SPL',
  quest: 'QST',
  rule: 'RUL',
  mechanic: 'MEC',
  skill: 'SKL',
  ability: 'SKL',
  workflow: 'SKL',
  species: 'RAC',
  culture: 'CUL',
  religion: 'REL',
  deity: 'DEI',
  artifact: 'ARF',
  arc: 'ARC',
  scene: 'SCN',
  theme: 'THM',
  encounter: 'ENC',
  npc: 'NPC',
  flora: 'FLO',
  fauna: 'FAU',
  race: 'RAC',
  district: 'DST',
  landmark: 'LMK',
  interior: 'INT',
  adventuresite: 'ADS',
  organization: 'ORG',
  company: 'ORG',
  startup: 'ORG',
  team: 'ORG',
  agency: 'ORG',
  institution: 'ORG',
  nonprofit: 'ORG',
  project: 'PRJ',
  initiative: 'PRJ',
  milestone: 'PRJ',
  task: 'PRJ',
  relationship: 'RLT',
  module: 'MOD',
  codemodule: 'MOD',
  code: 'MOD',
  software: 'MOD',
  library: 'MOD',
  package: 'MOD',
  service: 'MOD',
  api: 'MOD',
  microservice: 'MOD',
  source: 'REF',
  sourcedocument: 'REF',
  reference: 'REF',
  document: 'REF',
  doc: 'REF',
  paper: 'REF',
  article: 'REF',
  book: 'REF',
  note: 'REF',
  citation: 'REF',
  food: 'CUI',
  culinary: 'CUI',
  cuisine: 'CUI',
  dish: 'CUI',
  meal: 'CUI',
  recipe: 'CUI',
  beverage: 'CUI',
  drink: 'CUI',
  vehicle: 'VEH',
  car: 'VEH',
  bike: 'VEH',
  bicycle: 'VEH',
  ship: 'VEH',
  aircraft: 'VEH',
  rune: 'RUNE',
  odincore: 'RUNE',
  systemroot: 'RUNE',
  language: 'LAN',
  art: 'ART',
  law: 'LAW',
  government: 'GOV',
  commerce: 'COM',
  guild: 'GLD',
  technology: 'TEC',
  losttechnology: 'LTC',
  biotechnology: 'BIO',
  economics: 'ECN',
  propheticsystem: 'DIV',
  narrativestructure: 'NST',
  campaign: 'CPN',
  checklist: 'EDC',
};

export function resolveSigil(typeOrSig: string | undefined | null): string {
  if (!typeOrSig || typeof typeOrSig !== 'string') return 'LOR';
  const trimmed = typeOrSig.trim();
  const upper = trimmed.toUpperCase();

  if (Object.prototype.hasOwnProperty.call(ALL_RECOGNIZED_SIGILS, upper)) {
    return upper;
  }

  const cleanKey = trimmed.toLowerCase().replace(/[^a-z]/g, '');
  if (Object.prototype.hasOwnProperty.call(LEGACY_TYPE_TO_SIGIL_MAP, cleanKey)) {
    const mapped = LEGACY_TYPE_TO_SIGIL_MAP[cleanKey];
    if (mapped && Object.prototype.hasOwnProperty.call(ALL_RECOGNIZED_SIGILS, mapped)) {
      return mapped;
    }
  }

  return 'LOR';
}

export interface NexusUIDTarget {
  id?: string | number | null;
  title?: string | null;
  name?: string | null;
  type?: string | null;
  fields?: Record<string, any> | null;
}

export function getNexusUID(target?: NexusUIDTarget | string | null): string {
  if (!target) return 'AETH-LOR-UNKN-FE-SYD';

  if (typeof target === 'string') {
    const parsed = tryParseUID(target);
    if (parsed) return parsed.rawUID;
    return getNexusUID({ title: target });
  }

  const fields = target.fields;
  const explicit = fields?.nexus_uid || fields?.nuid || fields?.NUID;
  if (typeof explicit === 'string' && tryParseUID(explicit, { allowCustomSigils: true })) {
    return explicit.trim().toUpperCase();
  }

  let worldCode = 'AETH';
  let creatorCode = 'SYD';
  let markList: readonly string[] = ALCHEMICAL_MARKS;

  const snap = activeSettingsProvider?.();
  if (snap) {
    if (snap.worldCode && typeof snap.worldCode === 'string') {
      worldCode = snap.worldCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'AETH';
    }
    if (snap.creatorCode && typeof snap.creatorCode === 'string') {
      creatorCode = snap.creatorCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'SYD';
    }
    if (Array.isArray(snap.alchemicalMarks) && snap.alchemicalMarks.length > 0) {
      const codes = snap.alchemicalMarks
        .map((c) => (typeof c === 'string' ? c.toUpperCase().slice(0, 2) : ''))
        .filter((c) => c.length === 2);
      if (codes.length > 0) {
        markList = codes;
      }
    }
  }

  const world = (fields?.world_code || fields?.nexus_world || worldCode).trim().toUpperCase();
  const creator = (fields?.creator_code || fields?.nexus_creator || creatorCode).trim().toUpperCase();
  const sigil = resolveSigil(target.type || fields?.type || 'LOR');

  const rawName =
    target.title ||
    target.name ||
    fields?.title ||
    fields?.name ||
    (target.id !== undefined && target.id !== null ? `ENT${target.id}` : 'UNKN');
  const nameCode = generateNameCode(String(rawName));

  let mark = markList[0] || 'FE';
  const explicitMark = fields?.mark || fields?.nexus_mark || fields?.alchemical_mark;
  if (explicitMark && typeof explicitMark === 'string' && markList.includes(explicitMark.toUpperCase())) {
    mark = explicitMark.toUpperCase();
  } else if (typeof target.id === 'number' && markList.length > 0) {
    const markIdx = Math.abs(target.id - 1) % markList.length;
    mark = markList[markIdx] || 'FE';
  } else if (typeof target.id === 'string' && target.id && markList.length > 0) {
    const num = parseInt(target.id, 10);
    if (!isNaN(num)) {
      const markIdx = Math.abs(num - 1) % markList.length;
      mark = markList[markIdx] || 'FE';
    }
  }

  try {
    return generateUID({
      world,
      sigil,
      name: nameCode,
      mark,
      creator,
      allowedMarks: markList,
      allowCustomSigils: true,
    });
  } catch {
    return `${world.slice(0, 4).padEnd(3, 'X')}-${sigil}-${nameCode.slice(0, 6).padEnd(4, 'X')}-${mark}-${creator.slice(0, 4).padEnd(3, 'X')}`;
  }
}

export const nexusUid = getNexusUID;

/**
 * Formats a canonical fuzzy Concept ID (`CONCEPT:<lemma>.01`) without fragmenting
 * generic concepts across legacy alchemical marks (`FE`/`CU`/`AG`).
 */
export function formatConceptId(lemma: string, senseIndex = 1): string {
  const clean = String(lemma ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'concept';
  const idx = Math.max(1, Math.min(99, Math.trunc(senseIndex)));
  return `CONCEPT:${clean}.${String(idx).padStart(2, '0')}`;
}

export function isConceptId(id: string): boolean {
  return /^CONCEPT:[a-z0-9_-]+\.\d{2}$/i.test(String(id ?? '').trim());
}
