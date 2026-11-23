// @target: /artifacts/canvas-app/src/lib/textacyProseEngine.ts [1-620] | @lang: typescript | @theory: Computational Linguistics, Dependency Grammar & Textacy Information Extraction
// @intent: Implements deterministic Textacy-style linguistic prose analysis (POS tagging, Noun Chunks, SVO Triples, Coreference Resolution, Direct Quotations, and SGRank Keyterms) to build LoreScript context directly from natural language rules.

import {
  ALL_NINE_LEXICAL_POS,
  classifyEntitySig,
  extractEntryFlags,
  getDefaultYggdrasilLexicon,
  getLatestTemplateForSig,
  listTemplateFields,
  SIG_LOOKUP,
  type LexicalPos,
  type SigAffinityScore,
} from '@workspace/core';

export type POSCategory =
  | 'PROPN'
  | 'NOUN'
  | 'VERB'
  | 'AUX'
  | 'ADJ'
  | 'ADV'
  | 'ADP'
  | 'DET'
  | 'PRON'
  | 'CCONJ'
  | 'SCONJ'
  | 'INTJ'
  | 'PART'
  | 'NUM'
  | 'PUNCT';

export function toNineWordType(pos: POSCategory): LexicalPos | null {
  switch (pos) {
    case 'PROPN':
    case 'NOUN':
      return 'NOUN';
    case 'PRON':
      return 'PRON';
    case 'VERB':
    case 'AUX':
      return 'VERB';
    case 'ADJ':
      return 'ADJ';
    case 'ADV':
      return 'ADV';
    case 'ADP':
      return 'ADP';
    case 'CCONJ':
    case 'SCONJ':
      return 'CONJ';
    case 'DET':
      return 'DET';
    case 'INTJ':
      return 'INTJ';
    default:
      return null;
  }
}

export interface LinguisticToken {
  text: string;
  lower: string;
  lemma: string;
  pos: POSCategory;
  index: number;
  isCapitalized: boolean;
  ninePos?: LexicalPos | null;
  synsetId?: string;
  inferredSig?: string;
  fromYggdrasil?: boolean;
}

export interface TextacySVOTriple {
  subject: string;
  verb: string;
  verbLemma: string;
  predicate: string; // Normalized LoreScript >>predicate>>
  object: string;
  negated: boolean;
  passive: boolean;
  sentence: string;
  confidence: number;
}

export interface TextacyNounChunk {
  text: string;
  head: string;
  determiner?: string;
  modifiers: string[];
  inferredSig: string;
  grammaticalRole: 'subject' | 'object' | 'prepositional' | 'appositive' | 'general';
  count: number;
}

export interface TextacyQuotation {
  speaker: string;
  cue: string;
  cueVerb: string;
  content: string;
  quotation: string;
  sentence: string;
}

export interface TextacyKeyterm {
  term: string;
  score: number;
  posPattern: string;
  count: number;
}

export interface TextacyExtractedEntity {
  name: string;
  sig: string;
  sigLabel: string;
  category: string;
  color: string;
  confidence: number;
  rolesAndTitles: string[];
  adjectives: string[];
  actionsPerformed: Array<{ verb: string; target: string }>;
  actionsReceived: Array<{ source: string; verb: string }>;
  associatedItems: string[];
  associatedLocations: string[];
  quotations: string[];
  evidenceSentences: string[];
  rspTraces: string[];
  loreScript: string;
  fields: Record<string, string>;
}

export interface TextacyPrepositionalPhrase {
  preposition: string;
  objectPhrase: string;
  semanticRole: 'compositional' | 'spatial' | 'instrumental' | 'temporal' | 'relational';
  sentence: string;
}

export interface TextacyClauseRelation {
  conjunction: string;
  relationType: 'additive' | 'contrast' | 'causal' | 'temporal' | 'conditional' | 'alternative';
  leftClause: string;
  rightClause: string;
}

export interface TextacyAdverbialModifier {
  adverb: string;
  target: string;
  targetPos: POSCategory;
}

export interface TextacyInterjection {
  word: string;
  tone: string;
  sentence: string;
}

export interface TextacyTaxonomicAssertion {
  subject: string;
  hypernym: string;
  parts: string[];
  inferredSig: string;
  affinityScores: SigAffinityScore[];
  sentence: string;
}

export interface TextacyProseAnalysis {
  engine: 'textacy-linguistic-v1';
  sentenceCount: number;
  tokenCount: number;
  svoTriples: TextacySVOTriple[];
  nounChunks: TextacyNounChunk[];
  quotations: TextacyQuotation[];
  keyterms: TextacyKeyterm[];
  entities: TextacyExtractedEntity[];
  loreScriptContext: string;
  loreScriptSummary: string;
  posDistribution?: Record<LexicalPos, number>;
  lexicalCoverage?: {
    groundedTokens: number;
    contentTokens: number;
    ratio: number;
  };
  prepositionalPhrases?: TextacyPrepositionalPhrase[];
  clauseRelations?: TextacyClauseRelation[];
  adverbialModifiers?: TextacyAdverbialModifier[];
  interjections?: TextacyInterjection[];
  taxonomicAssertions?: TextacyTaxonomicAssertion[];
}

export type TextacyAnalysisResult = TextacyProseAnalysis;

// ── Linguistic Lexicons (Rules of Language) ──────────────────────────────────

const DETERMINERS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'every', 'each', 'some',
  'any', 'no', 'another', 'both', 'all',
]);

const PRONOUNS_SUBJECT = new Set(['he', 'she', 'they', 'it', 'we', 'i', 'who']);
const PRONOUNS_POSSESSIVE = new Set(['his', 'her', 'their', 'its', 'our', 'my', 'whose']);
const PRONOUNS_OBJECT = new Set(['him', 'her', 'them', 'it', 'us', 'me', 'whom', 'which', 'itself']);

const AUXILIARIES = new Set([
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'has', 'have', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
]);

const PREPOSITIONS = new Set([
  'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
  'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up',
  'down', 'of', 'off', 'over', 'under', 'near', 'inside', 'outside', 'within',
  'without', 'across', 'behind', 'beyond', 'upon', 'amid', 'among', 'beneath',
  'beside', 'toward', 'towards', 'unto', 'around', 'along',
]);

const COORDINATING_CONJUNCTIONS = new Set(['and', 'but', 'or', 'nor', 'yet', 'so']);
const SUBORDINATING_CONJUNCTIONS = new Set([
  'while', 'although', 'though', 'because', 'since', 'unless', 'until',
  'when', 'whenever', 'where', 'wherever', 'whereas', 'if',
]);
const CONJUNCTIONS = new Set([...COORDINATING_CONJUNCTIONS, ...SUBORDINATING_CONJUNCTIONS]);

const INTERJECTIONS = new Set([
  'oh', 'ah', 'alas', 'hey', 'whoa', 'hush', 'hark', 'bravo', 'lo', 'behold', 'wow', 'ugh', 'oops',
]);

const NEGATIONS = new Set(['not', 'never', 'no', 'neither', "n't", 'cannot']);

const SPEECH_CUE_VERBS = new Set([
  'said', 'says', 'shouted', 'shouts', 'whispered', 'whispers', 'asked', 'asks',
  'replied', 'replies', 'answered', 'answers', 'muttered', 'mutters', 'declared',
  'declares', 'warned', 'warns', 'commanded', 'commands', 'cried', 'cries',
  'growled', 'growls', 'murmured', 'murmurs', 'announced', 'announces', 'called',
  'calls', 'snapped', 'snaps', 'demanded', 'demands', 'pleaded', 'pleads',
  'barked', 'barks', 'hissed', 'hisses', 'spoke', 'speaks', 'added', 'noted',
]);

// High-signal transitive action verbs and their normalized LoreScript lemmas
const VERB_LEMMA_MAP: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, {
  guards: 'guards', guarded: 'guards', guarding: 'guards', guard: 'guards',
  commands: 'commands', commanded: 'commands', commanding: 'commands', command: 'commands',
  leads: 'leads', led: 'leads', leading: 'leads', lead: 'leads',
  rules: 'rules', ruled: 'rules', ruling: 'rules', rule: 'rules',
  governs: 'governs', governed: 'governs', governing: 'governs', govern: 'governs',
  controls: 'controls', controlled: 'controls', controlling: 'controls', control: 'controls',
  occupies: 'occupies', occupied: 'occupies', occupying: 'occupies', occupy: 'occupies',
  holds: 'holds', held: 'holds', holding: 'holds', hold: 'holds',
  wields: 'wields', wielded: 'wields', wielding: 'wields', wield: 'wields',
  carries: 'carries', carried: 'carries', carrying: 'carries', carry: 'carries',
  wears: 'wears', wore: 'wears', wearing: 'wears', wear: 'wears',
  forged: 'forged', forges: 'forged', forging: 'forged', forge: 'forged',
  built: 'built', builds: 'built', building: 'built', build: 'built',
  constructed: 'constructed', constructs: 'constructed',
  created: 'created', creates: 'created',
  destroyed: 'destroyed', destroys: 'destroyed', destroying: 'destroyed',
  slew: 'slew', slain: 'slew', slays: 'slew', killed: 'slew', kills: 'slew',
  betrayed: 'betrayed', betrays: 'betrayed', betraying: 'betrayed',
  serves: 'serves', served: 'serves', serving: 'serves', serve: 'serves',
  worships: 'worships', worshipped: 'worships', worshiped: 'worships',
  fears: 'fears', feared: 'fears', fearing: 'fears', fear: 'fears',
  hates: 'hates', hated: 'hates', hating: 'hates', hate: 'hates',
  loves: 'loves', loved: 'loves', loving: 'loves', love: 'loves',
  seeks: 'seeks', sought: 'seeks', seeking: 'seeks', seek: 'seeks',
  hunts: 'hunts', hunted: 'hunts', hunting: 'hunts', hunt: 'hunts',
  investigates: 'investigates', investigated: 'investigates', investigating: 'investigates',
  traces: 'traces', traced: 'traces', tracing: 'traces', trace: 'traces',
  protects: 'protects', protected: 'protects', protecting: 'protects', protect: 'protects',
  defends: 'defends', defended: 'defends', defending: 'defends', defend: 'defends',
  attacks: 'attacks', attacked: 'attacks', attacking: 'attacks', attack: 'attacks',
  besieged: 'besieges', besieges: 'besieges',
  borders: 'borders', bordered: 'borders', bordering: 'borders',
  connects: 'connects', connected: 'connects',
  contains: 'contains', contained: 'contains', containing: 'contains',
  houses: 'houses', housed: 'houses', housing: 'houses',
  conceals: 'conceals', concealed: 'conceals', hides: 'conceals', hid: 'conceals',
  summoned: 'summoned', summons: 'summoned', summoning: 'summoned',
  bound: 'bound', binds: 'bound', binding: 'bound',
  awakened: 'awakened', awakens: 'awakened',
  inhabits: 'inhabits', inhabited: 'inhabits', dwells: 'inhabits', resided: 'inhabits', resides: 'inhabits',
  discovered: 'discovered', discovers: 'discovered', found: 'discovered',
  stole: 'stole', stolen: 'stole', steals: 'stole',
  trimmed: 'maintains', trims: 'maintains', maintains: 'maintains', maintained: 'maintains',
  watches: 'watches', watched: 'watches', watching: 'watches',
  opposes: 'opposes', opposed: 'opposes', fights: 'opposes', fought: 'opposes',
  allied: 'allied_with',
  lives: 'lives', lived: 'lives', living: 'lives', live: 'lives',
  feels: 'feels', felt: 'feels', feeling: 'feels', feel: 'feels',
  reacts: 'reacts', reacted: 'reacts', reacting: 'reacts', react: 'reacts',
  performs: 'performs', performed: 'performs', performing: 'performs', perform: 'performs',
  forms: 'forms', formed: 'forms', forming: 'forms', form: 'forms',
  witnesses: 'witnesses', witnessed: 'witnesses', witnessing: 'witnesses', witness: 'witnesses',
  feasts: 'feasts', feasted: 'feasts', feasting: 'feasts', feast: 'feasts',
  injects: 'injects', injected: 'injects', injecting: 'injects', inject: 'injects',
  stands: 'stands', stood: 'stands', standing: 'stands',
  walks: 'walks', walked: 'walks', walking: 'walks',
  runs: 'runs', ran: 'runs', running: 'runs',
  falls: 'falls', fell: 'falls', falling: 'falls',
  rises: 'rises', rose: 'rises', rising: 'rises',
  grows: 'grows', grew: 'grows', growing: 'grows',
  knows: 'knows', knew: 'knows', knowing: 'knows',
  sees: 'sees', saw: 'sees', seeing: 'sees',
  hears: 'hears', heard: 'hears', hearing: 'hears',
  burns: 'burns', burned: 'burns', burning: 'burns',
  breaks: 'breaks', broke: 'breaks', breaking: 'breaks',
  turns: 'turns', turned: 'turns', turning: 'turns',
  begins: 'begins', began: 'begins', beginning: 'begins',
  remains: 'remains', remained: 'remains', remaining: 'remains',
  becomes: 'becomes', became: 'becomes', becoming: 'becomes',
  appears: 'appears', appeared: 'appears', appearing: 'appears',
  seems: 'seems', seemed: 'seems', seeming: 'seems',
  thrives: 'thrives', thrived: 'thrives', thriving: 'thrives',
  bleeds: 'bleeds', bled: 'bleeds', bleeding: 'bleeds',
  aches: 'aches', ached: 'aches', aching: 'aches',
  echoes: 'echoes', echoed: 'echoes', echoing: 'echoes',
  lashes: 'lashes', lashed: 'lashes', lashing: 'lashes',
  draws: 'draws', drew: 'draws', drawing: 'draws',
  steps: 'steps', stepped: 'steps', stepping: 'steps',
  waits: 'waits', waited: 'waits', waiting: 'waits',
  reaches: 'reaches', reached: 'reaches', reaching: 'reaches',
  unlocks: 'unlocks', unlocked: 'unlocks', unlocking: 'unlocks',
  operates: 'operates', operated: 'operates', operating: 'operates',
  primes: 'primes', primed: 'primes', priming: 'primes',
  envelops: 'envelops', enveloped: 'envelops', enveloping: 'envelops',
  harbors: 'harbors', harbored: 'harbors', harboring: 'harbors',
  overlooks: 'overlooks', overlooked: 'overlooks', overlooking: 'overlooks',
});

function lookupVerbLemma(word: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(VERB_LEMMA_MAP, word) ? VERB_LEMMA_MAP[word] : undefined;
}

const HONORIFIC_PREFIXES = new Set([
  'captain', 'lord', 'lady', 'king', 'queen', 'prince', 'princess', 'duke', 'duchess',
  'baron', 'baroness', 'sir', 'dame', 'master', 'mistress', 'doctor', 'dr', 'professor',
  'general', 'commander', 'admiral', 'marshal', 'warden', 'keeper', 'elder', 'father',
  'mother', 'brother', 'sister', 'high', 'archmage', 'inquisitor', 'justiciar', 'emperor',
  'empress', 'chancellor', 'chief', 'chieftain', 'prophet', 'saint', 'oracle',
]);

const ROLE_HEAD_NOUNS = new Set([
  'keeper', 'knight', 'warrior', 'mage', 'wizard', 'sorcerer', 'cleric', 'priest',
  'priestess', 'assassin', 'rogue', 'scout', 'ranger', 'hunter', 'scholar', 'researcher',
  'scientist', 'engineer', 'captain', 'commander', 'king', 'queen', 'prince', 'lord',
  'lady', 'broker', 'merchant', 'blacksmith', 'alchemist', 'sentinel', 'guardian',
  'monarch', 'sovereign', 'heir', 'survivor', 'conduit', 'pilgrim', 'herald', 'chronicler',
]);

const LOCATION_HEAD_NOUNS = new Set([
  'bastion', 'citadel', 'keep', 'tower', 'lighthouse', 'castle', 'fortress', 'palace',
  'sanctum', 'temple', 'shrine', 'cathedral', 'monastery', 'abbey', 'crypt', 'tomb',
  'catacombs', 'dungeon', 'vault', 'archive', 'archives', 'library', 'observatory',
  'laboratory', 'station', 'outpost', 'camp', 'village', 'town', 'city', 'metropolis',
  'port', 'harbor', 'haven', 'forest', 'woods', 'grove', 'jungle', 'swamp', 'marsh',
  'mire', 'bog', 'desert', 'wastes', 'tundra', 'steppe', 'plains', 'valley', 'vale',
  'gorge', 'canyon', 'ravine', 'chasm', 'rift', 'trench', 'abyss', 'mountain', 'mountains',
  'peak', 'peaks', 'ridge', 'crag', 'shoals', 'reef', 'island', 'isle', 'peninsula',
  'coast', 'bay', 'gulf', 'sea', 'ocean', 'river', 'lake', 'falls', 'gate', 'bridge',
  'hall', 'chamber', 'room', 'tavern', 'inn', 'forge', 'mine', 'quarry', 'ruins', 'kingdom',
  'empire', 'realm', 'province', 'domain', 'territory',
]);

const FACTION_HEAD_NOUNS = new Set([
  'synod', 'order', 'guild', 'clan', 'tribe', 'house', 'dynasty', 'council', 'senate',
  'ministry', 'syndicate', 'cartel', 'brotherhood', 'sisterhood', 'covenant', 'cult',
  'church', 'sect', 'legion', 'regiment', 'vanguard', 'watch', 'guard', 'armada',
  'fleet', 'coalition', 'alliance', 'federation', 'conclave', 'academy', 'institute',
  'expedition', 'consortium', 'company', 'horde', 'court',
]);

const ARTIFACT_HEAD_NOUNS = new Set([
  'sword', 'blade', 'dagger', 'spear', 'halberd', 'axe', 'hammer', 'mace', 'bow',
  'shield', 'armor', 'plate', 'helm', 'crown', 'diadem', 'ring', 'amulet', 'talisman',
  'brooch', 'pendant', 'medallion', 'chalice', 'grail', 'orb', 'scepter', 'staff',
  'wand', 'rod', 'tome', 'grimoire', 'codex', 'scroll', 'chronicle', 'logbook', 'map',
  'compass', 'astrolabe', 'lens', 'lantern', 'beacon', 'horn', 'foghorn', 'bell',
  'key', 'lockbox', 'chest', 'casket', 'reliquary', 'stone', 'sunstone', 'gem',
  'crystal', 'shard', 'vial', 'elixir', 'potion', 'engine', 'reactor', 'core',
  'sonar', 'transponder', 'submersible', 'drone', 'apparatus', 'relic', 'artifact',
]);

const CREATURE_HEAD_NOUNS = new Set([
  'dragon', 'wyrm', 'drake', 'leviathan', 'kraken', 'behemoth', 'golem', 'construct',
  'demon', 'fiend', 'devil', 'angel', 'seraph', 'spirit', 'wraith', 'specter', 'ghost',
  'lich', 'vampire', 'ghoul', 'skeleton', 'zombie', 'beast', 'monster', 'predator',
  'hound', 'wolf', 'serpent', 'spider', 'mantis', 'specimen', 'organism', 'anomaly',
  'presence', 'entity', 'deity', 'god', 'goddess', 'titan', 'primordial',
]);

const COMMON_ADJECTIVES = new Set([
  'ancient', 'old', 'elder', 'young', 'new', 'dark', 'black', 'white', 'silver',
  'golden', 'gold', 'iron', 'steel', 'bronze', 'brass', 'obsidian', 'crimson',
  'scarlet', 'emerald', 'amber', 'violet', 'blue', 'pale', 'ashen', 'rusted',
  'scarred', 'broken', 'shattered', 'cursed', 'sacred', 'holy', 'divine', 'forbidden',
  'secret', 'hidden', 'lost', 'forgotten', 'eternal', 'immortal', 'mortal', 'dead',
  'living', 'burning', 'frozen', 'sunken', 'floating', 'high', 'deep', 'grand',
  'great', 'royal', 'imperial', 'sovereign', 'solitary', 'silent', 'unseen',
  'primal', 'celestial', 'arcane', 'crystalline', 'jagged', 'weathered', 'battered',
  'heavy', 'massive', 'towering', 'prismatic', 'pneumatic', 'acoustic', 'thermal',
  'abyssal', 'hadal', 'volcanic', 'coastal', 'marine', 'northern', 'southern',
  'eastern', 'western', 'inner', 'outer', 'upper', 'lower',
]);

const STOP_SENTENCE_STARTERS = new Set([
  'The', 'A', 'An', 'This', 'That', 'These', 'Those', 'In', 'On', 'At', 'By',
  'For', 'With', 'From', 'To', 'Into', 'Through', 'During', 'Before', 'After',
  'Above', 'Below', 'Under', 'Over', 'Between', 'Among', 'Within', 'Without',
  'When', 'While', 'Where', 'As', 'If', 'Although', 'Though', 'Because', 'Since',
  'Unless', 'Until', 'However', 'Therefore', 'Moreover', 'Furthermore', 'Meanwhile',
  'Suddenly', 'Finally', 'First', 'Second', 'Third', 'Then', 'Now', 'Here', 'There',
  'It', 'He', 'She', 'They', 'We', 'You', 'I', 'His', 'Her', 'Their', 'Its', 'Our',
  'My', 'Your', 'Some', 'Many', 'Most', 'All', 'No', 'Every', 'Each', 'Both',
  'Neither', 'Either', 'Such', 'What', 'Which', 'Who', 'Whom', 'Whose', 'Why', 'How',
  'Part', 'Chapter', 'Section', 'Book', 'Act', 'Scene', 'Prologue', 'Epilogue',
  'Interlude', 'Publicly', 'Secretly', 'Privately', 'Historically', 'Culturally',
  'Politically', 'Biologically', 'Physically', 'Mentally', 'Spiritually', 'Often',
  'Sometimes', 'Always', 'Never', 'Once', 'Later', 'Soon', 'Eventually', 'Instead',
  'Despite', 'Beyond', 'Beneath', 'Around', 'Across', 'Behind', 'Beside', 'Unlike',
]);

const GENERIC_NON_ENTITY_SINGLE_WORDS = new Set([
  'part', 'dark', 'light', 'day', 'night', 'time', 'way', 'world', 'life', 'death',
  'blood', 'power', 'magic', 'war', 'peace', 'fear', 'hope', 'pain', 'passion',
  'feast', 'famine', 'god', 'gods', 'people', 'men', 'women', 'children', 'man',
  'woman', 'child', 'place', 'city', 'town', 'village', 'land', 'sea', 'sky',
  'stone', 'water', 'fire', 'earth', 'wind', 'air', 'shadow', 'shadows', 'truth',
  'secret', 'secrets', 'story', 'history', 'lore', 'rule', 'rules', 'system',
  'form', 'forms', 'state', 'states', 'side', 'end', 'beginning', 'body', 'mind',
  'soul', 'heart', 'hand', 'hands', 'eye', 'eyes', 'voice', 'name', 'word', 'words',
  'house', 'home', 'door', 'room', 'hall', 'wall', 'walls', 'floor', 'ground',
  'road', 'path', 'order', 'clan', 'tribe', 'guild', 'king', 'queen', 'lord', 'lady',
]);

// ── 1. Sentence & Token Segmentation ─────────────────────────────────────────

export function segmentProseSentences(text: string): string[] {
  if (!text || !text.trim()) return [];
  // Strip YAML frontmatter if present
  const withoutYaml = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  // Clean markdown headings into standalone declarative sentences
  const normalized = withoutYaml
    .replace(/^#{1,6}\s+(.+)$/gm, '$1.')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\r\n/g, '\n');

  const rawParagraphs = normalized.split(/\n\s*\n/);
  const sentences: string[] = [];

  for (const para of rawParagraphs) {
    const cleanPara = para.replace(/\n+/g, ' ').trim();
    if (!cleanPara) continue;
    // Split on sentence boundaries while respecting common abbreviations (Dr., Mr., St., etc.)
    const parts = cleanPara.split(/(?<=[.!?]["”']?)\s+(?=[A-Z"“‘])/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.length >= 4) {
        sentences.push(trimmed);
      }
    }
  }
  return sentences;
}

export function lemmatizeVerb(word: string): string {
  const lower = word.toLowerCase().replace(/[^a-z]/g, '');
  const mapped = lookupVerbLemma(lower);
  if (mapped) return mapped;
  const lexHit = getDefaultYggdrasilLexicon().lookupLemmaAndPos(lower);
  if (lexHit && lexHit.pos === 'VERB') return lexHit.lemma;
  if (lower.endsWith('ied') && lower.length > 4) return lower.slice(0, -3) + 'y';
  if (lower.endsWith('ies') && lower.length > 4) return lower.slice(0, -3) + 'y';
  if (lower.endsWith('ed') && lower.length > 4) return lower.slice(0, -2);
  if (lower.endsWith('ing') && lower.length > 5) return lower.slice(0, -3);
  if (lower.endsWith('es') && lower.length > 4) return lower.slice(0, -2);
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) return lower.slice(0, -1);
  return lower;
}

function looksLikeVerb(lower: string, prevToken?: LinguisticToken): boolean {
  if (lookupVerbLemma(lower) || SPEECH_CUE_VERBS.has(lower)) return true;
  if (getDefaultYggdrasilLexicon().lookupLemmaAndPos(lower)?.pos === 'VERB') return true;
  if (prevToken && (prevToken.pos === 'AUX' || prevToken.lower === 'to')) return true;
  if (
    (lower.endsWith('ed') || lower.endsWith('ing') || lower.endsWith('ize') || lower.endsWith('ises') || lower.endsWith('ates')) &&
    !COMMON_ADJECTIVES.has(lower) &&
    lower.length > 4
  ) {
    return true;
  }
  return false;
}

function looksLikeAdjective(lower: string): boolean {
  if (COMMON_ADJECTIVES.has(lower)) return true;
  if (getDefaultYggdrasilLexicon().lookupLemmaAndPos(lower)?.pos === 'ADJ') return true;
  if (
    lower.endsWith('ous') ||
    lower.endsWith('ful') ||
    lower.endsWith('less') ||
    lower.endsWith('ive') ||
    lower.endsWith('able') ||
    lower.endsWith('ible') ||
    lower.endsWith('ic') ||
    lower.endsWith('al')
  ) {
    return true;
  }
  return false;
}

export function tagSentencePOS(sentence: string): LinguisticToken[] {
  const rawMatches = sentence.match(/\[\[[^\]]+\]\]|[A-Za-z0-9_'’-]+|[.,!?;:"“”()]/g) || [];
  const tokens: LinguisticToken[] = [];
  const lexicon = getDefaultYggdrasilLexicon();

  for (let i = 0; i < rawMatches.length; i++) {
    const raw = rawMatches[i];
    const clean = raw.replace(/^\[\[|\]\]$/g, '').replace(/^['"“”]+|['"“”]+$/g, '');
    if (!clean) continue;

    const lower = clean.toLowerCase();
    const isPunct = /^[.,!?;:"“”()]$/.test(raw);
    const isCap = /^[A-Z]/.test(clean);
    const prev = tokens[tokens.length - 1];
    const nextRaw = rawMatches[i + 1] ?? '';
    const prevWasBoundary = !prev || prev.pos === 'PUNCT';

    const lexProfile = !isPunct && !/^\d/.test(clean) ? lexicon.lookupWordProfile(lower, { contextText: sentence }) : null;
    const lexHit = !isPunct && !/^\d/.test(clean) ? lexicon.lookupLemmaAndPos(lower) : null;
    const allSenses = !isPunct && !/^\d/.test(clean) ? lexicon.lookupSynsetsForWord(lower) : [];
    const lexSyn = lexProfile ? lexicon.getSynset(lexProfile.synsetId) : null;
    const detOrAdjBefore = Boolean(prev && (prev.pos === 'DET' || prev.pos === 'ADJ'));
    const hasNounSense = allSenses.some((s) => s.pos === 'NOUN');
    const hasAdjSense = allSenses.some((s) => s.pos === 'ADJ');

    let pos: POSCategory = 'NOUN';

    if (isPunct) {
      pos = 'PUNCT';
    } else if (/^\d+(\.\d+)?$/.test(clean)) {
      pos = 'NUM';
    } else if (raw.startsWith('[[') && raw.endsWith(']]')) {
      pos = 'PROPN';
    } else if (
      (prevWasBoundary && (nextRaw === '!' || nextRaw === ',') && (INTERJECTIONS.has(lower) || lexProfile?.pos === 'INTJ')) ||
      (lexProfile?.pos === 'INTJ' && !detOrAdjBefore)
    ) {
      pos = 'INTJ';
    } else if (DETERMINERS.has(lower) || (lexProfile?.pos === 'DET' && !isCap)) {
      pos = 'DET';
    } else if (
      PRONOUNS_SUBJECT.has(lower) ||
      PRONOUNS_OBJECT.has(lower) ||
      PRONOUNS_POSSESSIVE.has(lower) ||
      (lexProfile?.pos === 'PRON' && !isCap)
    ) {
      pos = 'PRON';
    } else if (AUXILIARIES.has(lower)) {
      pos = 'AUX';
    } else if (PREPOSITIONS.has(lower) || (lexProfile?.pos === 'ADP' && !detOrAdjBefore && !(isCap && !prevWasBoundary))) {
      pos = 'ADP';
    } else if (
      SUBORDINATING_CONJUNCTIONS.has(lower) ||
      (lexProfile?.pos === 'CONJ' && lexSyn?.tags.includes('subordinating'))
    ) {
      pos = 'SCONJ';
    } else if (COORDINATING_CONJUNCTIONS.has(lower) || lexProfile?.pos === 'CONJ') {
      pos = 'CCONJ';
    } else if (NEGATIONS.has(lower)) {
      pos = 'PART';
    } else if (lexProfile?.pos === 'ADV' && !detOrAdjBefore && !(isCap && !prevWasBoundary)) {
      pos = 'ADV';
    } else if (lower.endsWith('ly') && lower.length > 4 && lexProfile?.pos !== 'NOUN' && !detOrAdjBefore) {
      pos = 'ADV';
    } else if (detOrAdjBefore && lexProfile?.pos === 'VERB' && (hasNounSense || hasAdjSense)) {
      pos = hasAdjSense && !isCap ? 'ADJ' : 'NOUN';
    } else if (lexProfile?.pos === 'VERB' && !(isCap && i > 0 && prev?.pos === 'DET')) {
      pos = 'VERB';
    } else if (lexProfile?.pos === 'ADJ' && !isCap) {
      pos = 'ADJ';
    } else if (looksLikeVerb(lower, prev) && !(isCap && i > 0 && prev?.pos === 'DET') && !detOrAdjBefore) {
      pos = 'VERB';
    } else if (INTERJECTIONS.has(lower) && (nextRaw === '!' || prevWasBoundary)) {
      pos = 'INTJ';
    } else if (isCap && (i > 0 || !STOP_SENTENCE_STARTERS.has(clean))) {
      pos = 'PROPN';
    } else if (looksLikeAdjective(lower)) {
      pos = 'ADJ';
    } else if (lexProfile?.pos === 'NOUN') {
      pos = 'NOUN';
    } else if (lexHit) {
      if (lexHit.pos === 'CONJ') {
        pos = SUBORDINATING_CONJUNCTIONS.has(lower) ? 'SCONJ' : 'CCONJ';
      } else {
        pos = lexHit.pos as POSCategory;
      }
    } else {
      pos = 'NOUN';
    }

    const resolvedLemma =
      pos === 'VERB'
        ? lexProfile?.pos === 'VERB'
          ? lexProfile.lemma
          : lemmatizeVerb(lower)
        : lexProfile
          ? lexProfile.lemma
          : lower;

    tokens.push({
      text: clean,
      lower,
      lemma: resolvedLemma,
      pos,
      index: tokens.length,
      isCapitalized: isCap,
      ninePos: toNineWordType(pos),
      ...(lexProfile
        ? {
            synsetId: lexProfile.synsetId,
            inferredSig: lexProfile.sig,
            fromYggdrasil: true,
          }
        : lexHit
          ? { synsetId: lexHit.synsetId, fromYggdrasil: true }
          : { fromYggdrasil: false }),
    });
  }

  return tokens;
}

// ── 2. Pronoun / Anaphora Coreference Resolution ─────────────────────────────

export function resolvePronounCoreferences(sentences: string[]): Map<number, string> {
  // Maps sentence index -> active antecedent resolved across animate (He/She), inanimate (It/This/That), and plural (They/These/Those) channels
  const resolvedSubjectBySentence = new Map<number, string>();
  const lexicon = getDefaultYggdrasilLexicon();
  let lastAnimateSubject: string | null = null;
  let lastInanimateSubject: string | null = null;
  let lastPluralSubject: string | null = null;
  let lastAnySubject: string | null = null;

  for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
    const sent = sentences[sIdx];
    let animateSetInSentence = false;
    let inanimateSetInSentence = false;
    let pluralSetInSentence = false;
    const leadPronMatch = /^(He|She|It|Its|This|That|They|These|Those)\b/i.exec(sent.trim());

    if (leadPronMatch) {
      const pLow = leadPronMatch[1].toLowerCase();
      if ((pLow === 'he' || pLow === 'she') && (lastAnimateSubject || lastAnySubject)) {
        resolvedSubjectBySentence.set(sIdx, (lastAnimateSubject ?? lastAnySubject)!);
      } else if ((pLow === 'it' || pLow === 'its' || pLow === 'this' || pLow === 'that') && (lastInanimateSubject || lastAnySubject)) {
        resolvedSubjectBySentence.set(sIdx, (lastInanimateSubject ?? lastAnySubject)!);
      } else if ((pLow === 'they' || pLow === 'these' || pLow === 'those') && (lastPluralSubject || lastInanimateSubject || lastAnySubject)) {
        resolvedSubjectBySentence.set(sIdx, (lastPluralSubject ?? lastInanimateSubject ?? lastAnySubject)!);
      }
    }

    // Track explicit Proper Noun / Character / Entity candidates in this sentence
    const explicitMatch = sent.match(
      /\b((?:(?:Captain|Lord|Lady|King|Queen|Prince|Princess|Sir|Doctor|Dr|Keeper|Elder|General|Master|High Cleric)\s+)?[A-Z][a-z]{2,}(?:\s+[A-Z][a-z’']+)?)\b/,
    );
    if (explicitMatch) {
      const candidate = explicitMatch[1].trim();
      if (!STOP_SENTENCE_STARTERS.has(candidate)) {
        const lastWord = candidate.split(/\s+/).pop()?.toLowerCase() ?? '';
        const firstWord = candidate.split(/\s+/)[0]?.toLowerCase() ?? '';
        const lexProf = lexicon.lookupWordProfile(lastWord, { contextText: sent });
        const clsSig = classifyEntitySig({ title: candidate, body: sent }).sig;
        const isAnim =
          HONORIFIC_PREFIXES.has(firstWord) ||
          ROLE_HEAD_NOUNS.has(lastWord) ||
          lexProf?.isAnimate ||
          ['CHA', 'PER', 'FAU', 'NPC', 'FOE', 'DEI', 'RAC'].includes(clsSig);
        if (isAnim) {
          lastAnimateSubject = candidate;
          animateSetInSentence = true;
        } else {
          lastInanimateSubject = candidate;
          inanimateSetInSentence = true;
          if (lastWord.endsWith('s') && !lastWord.endsWith('ss')) {
            lastPluralSubject = candidate;
            pluralSetInSentence = true;
          }
        }
        lastAnySubject = candidate;
      }
    }

    // Track salient Yggdrasil-recognized concept nouns (including plurals like "tacos", "bicycles")
    const toks = tagSentencePOS(sent);
    for (let t = 0; t < toks.length; t++) {
      if (toks[t].pos !== 'NOUN' && toks[t].pos !== 'PROPN') continue;
      const prof = lexicon.lookupWordProfile(toks[t].lower, { contextText: sent });
      if (!prof || GENERIC_NON_ENTITY_SINGLE_WORDS.has(prof.lemma)) continue;
      const phrase = toks[t].text;
      if (toks[t].lower.endsWith('s') && !toks[t].lower.endsWith('ss') && !pluralSetInSentence) {
        lastPluralSubject = phrase;
        pluralSetInSentence = true;
      }
      if (prof.isAnimate) {
        if (!animateSetInSentence) {
          lastAnimateSubject = phrase;
          animateSetInSentence = true;
        }
      } else if (!inanimateSetInSentence) {
        lastInanimateSubject = phrase;
        inanimateSetInSentence = true;
      }
      lastAnySubject = lastAnySubject ?? phrase;
    }

    if (!resolvedSubjectBySentence.has(sIdx) && lastAnySubject) {
      resolvedSubjectBySentence.set(sIdx, lastAnySubject);
    }
  }

  return resolvedSubjectBySentence;
}

// ── 3. Direct Quotation Extraction (textacy.extract.direct_quotations) ───────

export function extractDirectQuotations(text: string): TextacyQuotation[] {
  const sentences = segmentProseSentences(text);
  const corefMap = resolvePronounCoreferences(sentences);
  const quotations: TextacyQuotation[] = [];

  for (let i = 0; i < sentences.length; i++) {
    const sent = sentences[i];
    // Match "..." followed or preceded by a speech cue verb and speaker
    const quoteMatch = sent.match(/[“"]([^"”]{4,240})[”"]/);
    if (!quoteMatch) continue;

    const quotation = quoteMatch[1].trim();
    const remainder = sent.replace(quoteMatch[0], ' ').trim();

    let speaker = '';
    let cueVerb = 'said';

    // Pattern A: "...," shouted Captain Vaelen / said the Tribal Elder
    const afterSpeakerMatch = remainder.match(
      /\b(said|says|shouted|shouts|whispered|whispers|asked|replied|muttered|declared|warned|commanded|cried|growled|murmured|called|snapped|demanded|spoke)\s+(?:the\s+)?([A-Z][A-Za-z0-9_'’ -]{2,35})/i
    );
    // Pattern B: Tribal Elder: "..." or Captain Vaelen whispered, "..."
    const beforeSpeakerMatch = remainder.match(
      /([A-Z][A-Za-z0-9_'’ -]{2,35}?)\s*(?::|\b(said|says|shouted|shouts|whispered|whispers|asked|replied|muttered|declared|warned|commanded|cried|growled|murmured|called|snapped|demanded|spoke)\b)/i
    );

    if (afterSpeakerMatch) {
      cueVerb = afterSpeakerMatch[1].toLowerCase();
      speaker = afterSpeakerMatch[2].replace(/[.,;!?]+$/, '').trim();
    } else if (beforeSpeakerMatch) {
      speaker = beforeSpeakerMatch[1].replace(/^[*-\s]+|[.,;!?]+$/g, '').trim();
      cueVerb = (beforeSpeakerMatch[2] || 'said').toLowerCase();
    } else if (corefMap.has(i)) {
      speaker = corefMap.get(i)!;
    }

    if (speaker && !STOP_SENTENCE_STARTERS.has(speaker)) {
      quotations.push({
        speaker,
        cue: cueVerb,
        cueVerb,
        content: quotation,
        quotation,
        sentence: sent,
      });
    }
  }

  return quotations;
}

// ── 4. Subject-Verb-Object Triple Extraction (textacy.extract.subject_verb_object_triples) ──

function cleanEntityPhrase(phrase: string): string {
  return phrase
    .replace(/^\[\[|\]\]$/g, '')
    .replace(/^(?:the|a|an|his|her|their|its)\s+/i, '')
    .replace(/[.,;!?()"“”]+$/g, '')
    .trim();
}

function isSalientEntityPhrase(phrase: string): boolean {
  const clean = cleanEntityPhrase(phrase);
  if (!clean || clean.length < 3 || clean.length > 50) return false;
  if (STOP_SENTENCE_STARTERS.has(clean)) return false;
  if (/^\d+$/.test(clean)) return false;

  // Reject comparative and prepositional lead fragments (e.g. "As Prince", "Such as", "Much as")
  if (/^(?:as|such as|much as|rather than|more than|like|with|about|into|through|during|without|before|after|under|around)\s+/i.test(clean)) {
    return false;
  }

  const words = clean.split(/\s+/);
  if (words.length === 1 && GENERIC_NON_ENTITY_SINGLE_WORDS.has(words[0].toLowerCase())) return false;

  // Reject phrases whose trailing token is a known conjugated verb, adverb, preposition, or conjunction
  const lastLower = words[words.length - 1].toLowerCase();
  const INVALID_TRAILING_WORDS = new Set([
    'as', 'than', 'much', 'more', 'less', 'so', 'too', 'very', 'quite',
    'with', 'for', 'of', 'in', 'on', 'at', 'to', 'by', 'from', 'about',
    'into', 'through', 'after', 'over', 'between', 'out', 'against', 'during',
    'without', 'before', 'under', 'around', 'among', 'and', 'or', 'but', 'nor'
  ]);
  if (INVALID_TRAILING_WORDS.has(lastLower)) return false;

  if (lookupVerbLemma(lastLower) || SPEECH_CUE_VERBS.has(lastLower) || (lastLower.endsWith('ly') && lastLower.length > 4)) {
    return false;
  }
  // Reject possessive + lowercase abstract noun fragments (e.g. "Umbra's consciousness")
  if (words.length >= 2 && /['’]s$/i.test(words[0]) && /^[a-z]/.test(words[1]) && !ROLE_HEAD_NOUNS.has(lastLower) && !LOCATION_HEAD_NOUNS.has(lastLower) && !ARTIFACT_HEAD_NOUNS.has(lastLower)) {
    return false;
  }
  // Either contains a capitalized word or a known domain head noun
  const hasCap = words.some(w => /^[A-Z]/.test(w) && !STOP_SENTENCE_STARTERS.has(w));
  const hasDomainHead =
    ROLE_HEAD_NOUNS.has(lastLower) ||
    LOCATION_HEAD_NOUNS.has(lastLower) ||
    FACTION_HEAD_NOUNS.has(lastLower) ||
    ARTIFACT_HEAD_NOUNS.has(lastLower) ||
    CREATURE_HEAD_NOUNS.has(lastLower);
  const lexHead = getDefaultYggdrasilLexicon().lookupWordProfile(lastLower);
  const hasKnownLexHead = Boolean(lexHead && lexHead.pos === 'NOUN' && !GENERIC_NON_ENTITY_SINGLE_WORDS.has(lastLower));
  return hasCap || hasDomainHead || hasKnownLexHead;
}

export function extractSubjectVerbObjectTriples(text: string): TextacySVOTriple[] {
  const sentences = segmentProseSentences(text);
  const corefMap = resolvePronounCoreferences(sentences);
  const triples: TextacySVOTriple[] = [];
  const seenKeys = new Set<string>();

  const addTriple = (t: TextacySVOTriple) => {
    const subj = cleanEntityPhrase(t.subject);
    const obj = cleanEntityPhrase(t.object);
    if (!subj || !obj || subj.toLowerCase() === obj.toLowerCase()) return;
    if (!isSalientEntityPhrase(subj) || !isSalientEntityPhrase(obj)) return;

    const key = `${subj.toLowerCase()}>>${t.predicate}>>${obj.toLowerCase()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    triples.push({
      ...t,
      subject: subj,
      object: obj,
    });
  };

  for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
    const sentence = sentences[sIdx];
    // Strip direct quotes so internal dialogue doesn't confuse structural SVO
    const unquoted = sentence.replace(/[“"][^"”]+[”"]/g, '').trim();
    if (!unquoted) continue;

    // 1. Passive Voice Rule: "[Object] was/is [Verb-ed] by [Subject]"
    const passiveRegex =
      /\b((?:(?:The|the)\s+)?(?:\[\[[^\]]+\]\]|[A-Z][A-Za-z0-9_'’-]+(?:\s+[A-Z][A-Za-z0-9_'’-]+)*))\s+(?:is|are|was|were|been)\s+(not\s+|never\s+)?([a-z]{4,18}ed|guarded|held|led|built|forged|slain|bound|hidden|stolen)\s+by\s+((?:(?:the|The)\s+)?(?:\[\[[^\]]+\]\]|[A-Z][A-Za-z0-9_'’-]+(?:\s+[A-Z][A-Za-z0-9_'’-]+)*))/g;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = passiveRegex.exec(unquoted)) !== null) {
      const rawObj = pMatch[1];
      const negated = Boolean(pMatch[2]);
      const rawVerb = pMatch[3].toLowerCase();
      const rawSubj = pMatch[4];
      const lemma = lemmatizeVerb(rawVerb);

      addTriple({
        subject: rawSubj,
        verb: rawVerb,
        verbLemma: lemma,
        predicate: negated ? `not_${lemma}` : lemma,
        object: rawObj,
        negated,
        passive: true,
        sentence,
        confidence: 0.92,
      });
    }

    // 2. Appositive / Role Copula Rule: "[Subject], (the|a) [Role] of [Target]," or "[Subject] is the [Role] of [Target]"
    const roleOfRegex =
      /\b(\[\[[^\]]+\]\]|[A-Z][A-Za-z0-9_'’-]+(?:\s+[A-Z][A-Za-z0-9_'’-]+){0,2})(?:,\s+|\s+(?:is|was)\s+)(?:the|a|an)\s+([A-Za-z ]{3,25}?)\s+of\s+(?:the\s+)?(\[\[[^\]]+\]\]|[A-Z][A-Za-z0-9_'’-]+(?:\s+[A-Z][A-Za-z0-9_'’-]+){0,3})/g;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = roleOfRegex.exec(unquoted)) !== null) {
      const subj = rMatch[1];
      const rolePhrase = rMatch[2].trim().toLowerCase().replace(/\s+/g, '_');
      const target = rMatch[3];
      addTriple({
        subject: subj,
        verb: rolePhrase,
        verbLemma: rolePhrase,
        predicate: rolePhrase.length <= 20 ? rolePhrase : 'affiliated_with',
        object: target,
        negated: false,
        passive: false,
        sentence,
        confidence: 0.94,
      });
    }

    // 3. Active Transitive Clause Rule: "[Subject] [Verb] (+Prep) [Object]"
    const tokens = tagSentencePOS(unquoted);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.pos !== 'VERB' || SPEECH_CUE_VERBS.has(tok.lower)) continue;

      // Find Subject to the left (skipping relative clauses like "who", adverbs, or auxiliaries)
      let subjEnd = i - 1;
      let negated = false;
      while (
        subjEnd >= 0 &&
        (tokens[subjEnd].pos === 'AUX' ||
          tokens[subjEnd].pos === 'ADV' ||
          tokens[subjEnd].pos === 'PART' ||
          tokens[subjEnd].lower === 'who' ||
          tokens[subjEnd].lower === 'which' ||
          tokens[subjEnd].lower === 'that')
      ) {
        if (tokens[subjEnd].pos === 'PART') negated = true;
        subjEnd--;
      }

      if (subjEnd < 0) continue;

      let subjectText = '';
      const subjLower = tokens[subjEnd].lower;
      if (
        (tokens[subjEnd].pos === 'PRON' && PRONOUNS_SUBJECT.has(subjLower)) ||
        ['it', 'this', 'that', 'these', 'those'].includes(subjLower)
      ) {
        subjectText = corefMap.get(sIdx) || '';
      } else {
        let subjStart = subjEnd;
        while (
          subjStart > 0 &&
          (tokens[subjStart - 1].pos === 'PROPN' ||
            tokens[subjStart - 1].pos === 'NOUN' ||
            tokens[subjStart - 1].pos === 'ADJ' ||
            tokens[subjStart - 1].pos === 'DET')
        ) {
          subjStart--;
        }
        subjectText = tokens
          .slice(subjStart, subjEnd + 1)
          .map(t => t.text)
          .join(' ');
      }

      if (!subjectText) continue;

      // Find Object to the right (optionally through a preposition like "into", "over", "at", "with", "from")
      let objStart = i + 1;
      let prep = '';
      if (objStart < tokens.length && tokens[objStart].pos === 'ADP') {
        prep = tokens[objStart].lower;
        objStart++;
      }

      while (objStart < tokens.length && tokens[objStart].pos === 'DET') {
        objStart++;
      }

      let objEnd = objStart;
      while (
        objEnd < tokens.length &&
        (tokens[objEnd].pos === 'PROPN' ||
          tokens[objEnd].pos === 'NOUN' ||
          tokens[objEnd].pos === 'ADJ' ||
          (tokens[objEnd].lower === 'of' && objEnd + 1 < tokens.length && tokens[objEnd + 1].isCapitalized))
      ) {
        objEnd++;
      }

      if (objEnd > objStart) {
        const objectText = tokens
          .slice(objStart, objEnd)
          .map(t => t.text)
          .join(' ');

        const baseLemma = lookupVerbLemma(tok.lower) || tok.lemma;
        const predicate = prep && !['the', 'a'].includes(prep) && !baseLemma.includes('_')
          ? `${baseLemma}_${prep}`
          : baseLemma;

        addTriple({
          subject: subjectText,
          verb: tok.text,
          verbLemma: baseLemma,
          predicate: negated ? `not_${predicate}` : predicate,
          object: objectText,
          negated,
          passive: false,
          sentence,
          confidence: 0.88,
        });
      }
    }
  }

  return triples;
}

// ── 5. Noun Chunk Extraction (textacy.extract.noun_chunks) ───────────────────

export function inferNounChunkSig(chunkText: string, headLower: string, prepBefore?: string): string {
  const words = chunkText.split(/\s+/);
  const firstLower = words[0]?.toLowerCase() || '';

  const lexTaxon = getDefaultYggdrasilLexicon().resolveInheritedSigAndTags(chunkText, { contextText: chunkText });
  if (lexTaxon && lexTaxon.sig && lexTaxon.sig !== 'CPT') return lexTaxon.sig;

  if (HONORIFIC_PREFIXES.has(firstLower) || ROLE_HEAD_NOUNS.has(headLower)) return 'CHA';
  if (FACTION_HEAD_NOUNS.has(headLower) || /\b(?:order|clan|synod|guild|council|house|ministry|legion)\b/i.test(chunkText)) return 'FAC';
  if (LOCATION_HEAD_NOUNS.has(headLower)) return 'LOC';
  if (ARTIFACT_HEAD_NOUNS.has(headLower)) return 'ITM';
  if (CREATURE_HEAD_NOUNS.has(headLower)) return 'BEI';

  if (prepBefore && ['in', 'at', 'inside', 'into', 'across', 'through', 'towards', 'near', 'beneath'].includes(prepBefore)) {
    if (/^[A-Z]/.test(words[0])) return 'LOC';
  }
  if (prepBefore && ['with', 'using', 'wielding'].includes(prepBefore)) {
    return 'ITM';
  }

  const classified = classifyEntitySig({ title: chunkText, body: chunkText });
  return classified.sig || 'CPT';
}

export function extractNounChunks(text: string): TextacyNounChunk[] {
  const sentences = segmentProseSentences(text);
  const chunkMap = new Map<string, TextacyNounChunk>();

  for (const sent of sentences) {
    const tokens = tagSentencePOS(sent);
    let i = 0;
    while (i < tokens.length) {
      const tok = tokens[i];
      if (tok.pos === 'DET' || tok.pos === 'ADJ' || tok.pos === 'PROPN' || tok.pos === 'NOUN') {
        const prepBefore = i > 0 && tokens[i - 1].pos === 'ADP' ? tokens[i - 1].lower : undefined;
        const verbBefore = i > 0 && tokens[i - 1].pos === 'VERB';
        let determiner: string | undefined;
        const modifiers: string[] = [];
        const nouns: LinguisticToken[] = [];

        if (tokens[i].pos === 'DET') {
          determiner = tokens[i].text;
          i++;
        }
        while (i < tokens.length && tokens[i].pos === 'ADJ') {
          modifiers.push(tokens[i].text);
          i++;
        }
        while (
          i < tokens.length &&
          (tokens[i].pos === 'PROPN' ||
            tokens[i].pos === 'NOUN' ||
            (tokens[i].lower === 'of' &&
              i + 1 < tokens.length &&
              (tokens[i + 1].isCapitalized || tokens[i + 1].pos === 'DET')))
        ) {
          if (tokens[i].lower === 'of' && tokens[i + 1]?.pos === 'DET') {
            nouns.push(tokens[i]);
            i++;
          }
          nouns.push(tokens[i]);
          i++;
        }

        if (nouns.length > 0) {
          const headTok = nouns[nouns.length - 1];
          const fullWords = [...modifiers, ...nouns.map(n => n.text)];
          const phraseText = fullWords.join(' ').trim();

          if (isSalientEntityPhrase(phraseText)) {
            const key = phraseText.toLowerCase();
            const existing = chunkMap.get(key);
            if (existing) {
              existing.count++;
            } else {
              const role: TextacyNounChunk['grammaticalRole'] = prepBefore
                ? 'prepositional'
                : verbBefore
                  ? 'object'
                  : 'subject';
              chunkMap.set(key, {
                text: phraseText,
                head: headTok.text,
                determiner,
                modifiers,
                inferredSig: inferNounChunkSig(phraseText, headTok.lower, prepBefore),
                grammaticalRole: role,
                count: 1,
              });
            }
          }
        }
      } else {
        i++;
      }
    }
  }

  return Array.from(chunkMap.values()).sort((a, b) => b.count - a.count);
}

// ── 6. SGRank / TextRank Keyterm Extraction (textacy.extract.keyterms) ───────

export function extractKeyterms(text: string, topN = 12): TextacyKeyterm[] {
  const chunks = extractNounChunks(text);
  const totalWords = Math.max(1, text.split(/\s+/).length);

  const scored: TextacyKeyterm[] = chunks.map((chunk, idx) => {
    const wordCount = chunk.text.split(/\s+/).length;
    const lengthBonus = Math.min(2.0, 1 + (wordCount - 1) * 0.35);
    const positionBonus = 1 + Math.max(0, (chunks.length - idx) / Math.max(1, chunks.length)) * 0.4;
    const rawScore = (chunk.count / Math.sqrt(totalWords)) * lengthBonus * positionBonus * 10;

    return {
      term: chunk.text,
      score: Number(Math.min(0.99, rawScore).toFixed(3)),
      posPattern: chunk.modifiers.length > 0 ? 'ADJ+PROPN' : 'PROPN+',
      count: chunk.count,
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topN);
}

// ── 6b. 9-POS Structural Extractors (ADP, CONJ, ADV, INTJ & Taxonomic Cues) ─

export function extractPrepositionalPhrases(text: string): TextacyPrepositionalPhrase[] {
  const sentences = segmentProseSentences(text);
  const out: TextacyPrepositionalPhrase[] = [];
  for (const sent of sentences) {
    const tokens = tagSentencePOS(sent);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.pos !== 'ADP') continue;
      let j = i + 1;
      if (j < tokens.length && tokens[j].pos === 'DET') j += 1;
      const objParts: string[] = [];
      while (
        j < tokens.length &&
        (tokens[j].pos === 'ADJ' ||
          tokens[j].pos === 'NOUN' ||
          tokens[j].pos === 'PROPN' ||
          tokens[j].pos === 'NUM' ||
          (tokens[j].text === ',' && j + 1 < tokens.length) ||
          (tokens[j].lower === 'and' && j + 1 < tokens.length && (tokens[j + 1].pos === 'NOUN' || tokens[j + 1].pos === 'ADJ')))
      ) {
        if (tokens[j].pos !== 'PUNCT') objParts.push(tokens[j].text);
        j += 1;
        if (objParts.length >= 6) break;
      }
      if (objParts.length === 0) continue;
      const prep = tok.lower;
      const semanticRole: TextacyPrepositionalPhrase['semanticRole'] =
        prep === 'with' || prep === 'of' || prep === 'without'
          ? 'compositional'
          : ['in', 'on', 'under', 'over', 'across', 'through', 'near', 'inside', 'among', 'at', 'beneath', 'behind', 'beyond'].includes(prep)
            ? 'spatial'
            : prep === 'by' || prep === 'via'
              ? 'instrumental'
              : ['during', 'before', 'after', 'until', 'since'].includes(prep)
                ? 'temporal'
                : 'relational';
      out.push({
        preposition: prep,
        objectPhrase: objParts.join(' '),
        semanticRole,
        sentence: sent,
      });
    }
  }
  return out;
}

export function extractClauseRelations(text: string): TextacyClauseRelation[] {
  const sentences = segmentProseSentences(text);
  const out: TextacyClauseRelation[] = [];
  for (const sent of sentences) {
    const tokens = tagSentencePOS(sent);
    for (let i = 1; i < tokens.length - 1; i += 1) {
      const tok = tokens[i];
      if (tok.pos !== 'CCONJ' && tok.pos !== 'SCONJ') continue;
      const prevWasComma = tokens[i - 1]?.text === ',';
      const rightHasVerbOrPron = tokens
        .slice(i + 1, Math.min(tokens.length, i + 7))
        .some((t) => t.pos === 'VERB' || t.pos === 'AUX' || t.pos === 'PRON');
      if (!prevWasComma && tok.pos === 'CCONJ' && !rightHasVerbOrPron) continue;
      const leftText = tokens
        .slice(0, prevWasComma ? i - 1 : i)
        .filter((t) => t.pos !== 'PUNCT')
        .map((t) => t.text)
        .join(' ')
        .trim();
      const rightText = tokens
        .slice(i + 1)
        .filter((t) => t.pos !== 'PUNCT')
        .map((t) => t.text)
        .join(' ')
        .trim();
      if (leftText.length < 4 || rightText.length < 4) continue;
      const c = tok.lower;
      const relationType: TextacyClauseRelation['relationType'] =
        c === 'but' || c === 'yet' || c === 'although' || c === 'though' || c === 'whereas'
          ? 'contrast'
          : c === 'because' || c === 'since'
            ? 'causal'
            : c === 'while' || c === 'when' || c === 'whenever' || c === 'until'
              ? 'temporal'
              : c === 'unless' || c === 'if'
                ? 'conditional'
                : c === 'or' || c === 'nor'
                  ? 'alternative'
                  : 'additive';
      out.push({
        conjunction: c,
        relationType,
        leftClause: leftText,
        rightClause: rightText,
      });
    }
  }
  return out;
}

export function extractAdverbialModifiers(text: string): TextacyAdverbialModifier[] {
  const sentences = segmentProseSentences(text);
  const out: TextacyAdverbialModifier[] = [];
  for (const sent of sentences) {
    const tokens = tagSentencePOS(sent);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.pos !== 'ADV') continue;
      const prev = i > 0 ? tokens[i - 1] : undefined;
      const next = i + 1 < tokens.length ? tokens[i + 1] : undefined;
      const target =
        prev && (prev.pos === 'VERB' || prev.pos === 'AUX')
          ? prev
          : next && (next.pos === 'VERB' || next.pos === 'ADJ')
            ? next
            : prev && prev.pos === 'ADJ'
              ? prev
              : null;
      if (target) {
        out.push({
          adverb: tok.lemma,
          target: target.lemma,
          targetPos: target.pos,
        });
      }
    }
  }
  return out;
}

export function extractInterjections(text: string): TextacyInterjection[] {
  const sentences = segmentProseSentences(text);
  const lexicon = getDefaultYggdrasilLexicon();
  const out: TextacyInterjection[] = [];
  for (const sent of sentences) {
    const tokens = tagSentencePOS(sent);
    for (const tok of tokens) {
      if (tok.pos !== 'INTJ') continue;
      const syn = tok.synsetId ? lexicon.getSynset(tok.synsetId) : lexicon.disambiguateWordSense(tok.lower, { pos: 'INTJ' });
      const tone = syn?.tags.find((t) => t !== 'interjection' && t !== 'root') ?? 'observational';
      out.push({
        word: tok.lower,
        tone,
        sentence: sent,
      });
    }
  }
  return out;
}

export function extractTaxonomicAssertions(text: string): TextacyTaxonomicAssertion[] {
  const sentences = segmentProseSentences(text);
  const lexicon = getDefaultYggdrasilLexicon();
  const assertions: TextacyTaxonomicAssertion[] = [];
  const pattern =
    /^(?:(?:The|An?|This|That)\s+)?([A-Za-z][A-Za-z0-9_-]{1,30})\s+(?:is|are)\s+(?:a|an|the)\s+(?:(?:type|kind|form|sort)\s+of\s+)?([A-Za-z][A-Za-z\s-]{1,40}?)(?:\s+(?:with|having|comprising|containing)\s+(.+?))?(?:(?:,\s*(?:and|but|while|yet)\s+(?:it|they|he|she|we|this|that|which)\b)|[.;]|$)/i;

  for (const sent of sentences) {
    const m = pattern.exec(sent.trim());
    if (!m) continue;
    const rawSubj = cleanEntityPhrase(m[1]);
    if (!rawSubj || STOP_SENTENCE_STARTERS.has(rawSubj)) continue;
    const hypWords = m[2]
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => /^[a-z][a-z_-]*$/.test(w));
    if (hypWords.length === 0) continue;
    let hypernym = hypWords[hypWords.length - 1];
    for (let idx = hypWords.length - 1; idx >= 0; idx -= 1) {
      if (lexicon.lookupSynsetsForWord(hypWords[idx], 'NOUN').length > 0) {
        hypernym = hypWords[idx];
        break;
      }
    }

    const parts: string[] = [];
    if (m[3]) {
      const partSegments = m[3]
        .split(/,\s*(?:and\s+)?|\s+and\s+/i)
        .map((s) => cleanEntityPhrase(s).toLowerCase())
        .filter((s) => s.length >= 2 && s.length <= 32);
      for (const p of partSegments) {
        if (!parts.includes(p)) parts.push(p);
      }
    }

    const affinityScores = lexicon.scoreTextSigAffinities(sent, {
      includeNeighbors: true,
      titleTokens: [rawSubj.toLowerCase(), hypernym],
    });
    const cls = classifyEntitySig({
      title: rawSubj,
      tags: [hypernym],
      body: sent,
      pos: 'NOUN',
    });
    const inferredSig =
      affinityScores[0] && affinityScores[0].score > 0.35 && (cls.sig === 'LOR' || cls.sig === 'CPT')
        ? affinityScores[0].sig
        : cls.sig;

    assertions.push({
      subject: rawSubj,
      hypernym,
      parts,
      inferredSig,
      affinityScores: affinityScores.slice(0, 5),
      sentence: sent,
    });
  }
  return assertions;
}

// ── 7. Full Textacy Prose Context Synthesis ──────────────────────────────────

export function analyzeProseWithTextacy(proseText: string): TextacyProseAnalysis {
  const sentences = segmentProseSentences(proseText);
  const svoTriples = extractSubjectVerbObjectTriples(proseText);
  const nounChunks = extractNounChunks(proseText);
  const quotations = extractDirectQuotations(proseText);
  const keyterms = extractKeyterms(proseText, 12);
  const prepositionalPhrases = extractPrepositionalPhrases(proseText);
  const clauseRelations = extractClauseRelations(proseText);
  const adverbialModifiers = extractAdverbialModifiers(proseText);
  const interjections = extractInterjections(proseText);
  const taxonomicAssertions = extractTaxonomicAssertions(proseText);

  const posDistribution: Record<LexicalPos, number> = {
    NOUN: 0,
    PRON: 0,
    VERB: 0,
    ADJ: 0,
    ADV: 0,
    ADP: 0,
    CONJ: 0,
    DET: 0,
    INTJ: 0,
  };
  let groundedTokens = 0;
  let contentTokens = 0;
  for (const sent of sentences) {
    for (const tok of tagSentencePOS(sent)) {
      if (tok.ninePos && tok.ninePos in posDistribution) {
        posDistribution[tok.ninePos] += 1;
        contentTokens += 1;
        if (tok.fromYggdrasil) groundedTokens += 1;
      }
    }
  }
  const lexicalCoverage = {
    groundedTokens,
    contentTokens,
    ratio: contentTokens > 0 ? Math.round((groundedTokens / contentTokens) * 1000) / 1000 : 0,
  };

  // Consolidate discovered entities across SVO subjects/objects, quotations, and salient proper noun chunks
  const entityCandidates = new Map<
    string,
    {
      name: string;
      sig: string;
      adjectives: Set<string>;
      roles: Set<string>;
      actionsOut: Array<{ verb: string; target: string }>;
      actionsIn: Array<{ source: string; verb: string }>;
      quotes: string[];
      sentences: Set<string>;
      count: number;
    }
  >();

  const ensureCandidate = (rawName: string, hintSig?: string) => {
    const clean = cleanEntityPhrase(rawName);
    if (!clean || !isSalientEntityPhrase(clean)) return null;
    const key = clean.toLowerCase();
    let entry = entityCandidates.get(key);
    if (!entry) {
      const headWord = clean.split(/\s+/).pop()?.toLowerCase() || '';
      const inferredSig = hintSig || inferNounChunkSig(clean, headWord);
      entry = {
        name: clean,
        sig: inferredSig,
        adjectives: new Set(),
        roles: new Set(),
        actionsOut: [],
        actionsIn: [],
        quotes: [],
        sentences: new Set(),
        count: 0,
      };
      entityCandidates.set(key, entry);
    }
    entry.count++;
    return entry;
  };

  const yggLexicon = getDefaultYggdrasilLexicon();
  for (const chunk of nounChunks) {
    // Promote multi-word proper chunks, Yggdrasil-recognized concept nouns, or repeated chunks
    const isProper = /^[A-Z]/.test(chunk.text);
    const isKnownLexNoun = Boolean(yggLexicon.lookupWordProfile(chunk.head.toLowerCase(), { pos: 'NOUN' }));
    if (!isProper && !isKnownLexNoun && chunk.count < 2) continue;
    const cand = ensureCandidate(chunk.text, chunk.inferredSig);
    if (cand) {
      chunk.modifiers.forEach(m => cand.adjectives.add(m));
    }
  }

  for (const triple of svoTriples) {
    const sCand = ensureCandidate(triple.subject);
    const oCand = ensureCandidate(triple.object);
    if (sCand) {
      sCand.actionsOut.push({ verb: triple.predicate, target: triple.object });
      sCand.sentences.add(triple.sentence);
    }
    if (oCand) {
      oCand.actionsIn.push({ source: triple.subject, verb: triple.predicate });
      oCand.sentences.add(triple.sentence);
    }
  }

  for (const q of quotations) {
    const qCand = ensureCandidate(q.speaker, 'CHA');
    if (qCand) {
      qCand.sig = 'CHA';
      qCand.quotes.push(q.quotation);
      qCand.sentences.add(q.sentence);
    }
  }

  // Attach evidence sentences for any candidate missing them
  for (const cand of entityCandidates.values()) {
    if (cand.sentences.size === 0) {
      for (const s of sentences) {
        if (s.toLowerCase().includes(cand.name.toLowerCase())) {
          cand.sentences.add(s);
          if (cand.sentences.size >= 3) break;
        }
      }
    }
  }

  const entities: TextacyExtractedEntity[] = [];
  for (const cand of entityCandidates.values()) {
    if (cand.sentences.size === 0 && cand.actionsOut.length === 0 && cand.actionsIn.length === 0) continue;

    const evidenceSentences = Array.from(cand.sentences);
    const evidenceText = evidenceSentences.join(' ');
    const classification = classifyEntitySig({
      title: cand.name,
      body: evidenceText,
    });

    // Prefer Yggdrasil taxon / strong linguistic SIG when classifier isn't high-confidence
    const strongLinguisticSigs = new Set(['CHA', 'LOC', 'FAC', 'ITM', 'ARF', 'BEI', 'CUI', 'VEH', 'MOD', 'REF', 'ORG', 'PRJ', 'PER', 'TEC']);
    const yggTaxon = yggLexicon.resolveInheritedSigAndTags(cand.name, { contextText: evidenceText });
    const finalSig =
      yggTaxon && yggTaxon.sig && yggTaxon.sig !== 'CPT' && classification.confidence < 0.8
        ? yggTaxon.sig
        : strongLinguisticSigs.has(cand.sig) && classification.confidence < 0.65
          ? cand.sig
          : ['CHP', 'LIX', 'RPG'].includes(classification.sig)
            ? cand.sig
            : classification.sig || 'CPT';

    const meta = SIG_LOOKUP.get(finalSig) || SIG_LOOKUP.get('CPT')!;
    const adjectives = Array.from(cand.adjectives);
    const roles = Array.from(cand.roles);

    const associatedItems = cand.actionsOut
      .filter(a => ['wields', 'carries', 'wears', 'forged', 'holds', 'maintains'].includes(a.verb))
      .map(a => a.target);
    const associatedLocations = cand.actionsOut
      .filter(a => ['guards', 'occupies', 'inhabits', 'rules', 'governs', 'watches'].includes(a.verb))
      .map(a => a.target);

    const summaryText = evidenceSentences.slice(0, 2).join(' ');
    const fields: Record<string, string> = {
      name: cand.name,
      description: summaryText,
    };

    if (finalSig === 'CHA') {
      fields.cha_character_s_full_name = cand.name;
      if (adjectives.length > 0) fields.cha_distinguishing_features = adjectives.join(', ');
      if (cand.actionsOut.length > 0) {
        fields.cha_core_drives_goals = cand.actionsOut.map(a => `${a.verb.replace(/_/g, ' ')} ${a.target}`).join('; ');
      }
      if (associatedItems.length > 0) fields.cha_notable_equipment = associatedItems.join(', ');
      if (cand.quotes.length > 0) fields.cha_speech_style_voice = `"${cand.quotes[0]}"`;
      fields.cha_background_history = evidenceText;
    } else if (finalSig === 'LOC' || finalSig === 'REG') {
      fields.loc_location_name = cand.name;
      fields.loc_terrain_geography = evidenceSentences[0] || '';
      if (cand.actionsIn.length > 0) {
        fields.loc_points_of_interest = cand.actionsIn.map(a => `${a.source} (${a.verb})`).join(', ');
      }
    } else if (finalSig === 'FAC') {
      fields.fac_faction_name = cand.name;
      fields.fac_core_ideology_goals = evidenceSentences[0] || '';
    } else if (finalSig === 'ITM' || finalSig === 'ARF') {
      fields.itm_item_name = cand.name;
      fields.itm_physical_appearance = evidenceSentences[0] || '';
    } else {
      const tpl = getLatestTemplateForSig(finalSig);
      const tplFields = tpl ? listTemplateFields(tpl.id) : [];
      const setFirstMatchingField = (pattern: RegExp, val: string): void => {
        if (!val) return;
        const hit = tplFields.find((tf) => pattern.test(tf.field.id) || pattern.test(tf.field.label));
        if (hit && !fields[hit.path]) {
          fields[hit.path] = val;
        }
      };
      setFirstMatchingField(/(?:^name$|_name$|^title$|^term$|^concept_name$|^module_name$|^project_name$)/i, cand.name);
      setFirstMatchingField(/(?:summary|overview|definition|description|purpose|history|background)/i, summaryText);
      if (adjectives.length > 0) {
        setFirstMatchingField(/(?:properties|characteristics|features|appearance|traits|attributes)/i, adjectives.join(', '));
      }
      if (cand.actionsOut.length > 0) {
        setFirstMatchingField(
          /(?:dependencies|relationships|connections|uses|applications|interactions|goals|objectives)/i,
          cand.actionsOut.map((a) => `${a.verb.replace(/_/g, ' ')} ${a.target}`).join('; '),
        );
      }
    }

    if (yggTaxon) {
      if (yggTaxon.phylum) fields.taxonomic_phylum = yggTaxon.phylum;
      if (yggTaxon.meronymParts.length > 0) fields.meronym_parts = yggTaxon.meronymParts.join(', ');
    }
    const detectedFlags = extractEntryFlags(evidenceText);
    if (detectedFlags.length > 0) {
      fields.entry_flags = detectedFlags.join(', ');
    }

    const relationLines = cand.actionsOut.map(a => `[[${cand.name}]] >>${a.verb}>> [[${a.target}]]`);
    const quoteLines = cand.quotes.map(q => `? "${q}" -> [[${cand.name}]]`);
    const containerLabel = meta.label.replace(/[^a-zA-Z0-9]/g, '') || finalSig;

    const loreScript = [
      `@${containerLabel}:[${cand.name}]`,
      `(|sig: "${finalSig}", category: "${meta.category}", engine: "textacy"|)`,
      ...relationLines,
      ...quoteLines,
      `* ${evidenceSentences.slice(0, 2).join(' ')}`,
    ]
      .filter(Boolean)
      .join('\n');

    entities.push({
      name: cand.name,
      sig: finalSig,
      sigLabel: meta.label,
      category: meta.category,
      color: meta.color,
      confidence: Math.max(0.85, classification.confidence),
      rolesAndTitles: roles,
      adjectives,
      actionsPerformed: cand.actionsOut,
      actionsReceived: cand.actionsIn,
      associatedItems,
      associatedLocations,
      quotations: cand.quotes,
      evidenceSentences,
      rspTraces: [],
      loreScript,
      fields,
    });
  }

  const contextLines: string[] = [
    `# TEXTACY LINGUISTIC PROSE CONTEXT (Sentences: ${sentences.length} | Triples: ${svoTriples.length})`,
    keyterms.length > 0 ? `(|keyterms: "${keyterms.slice(0, 6).map(k => k.term).join(', ')}"|)` : '',
    '',
    ...entities.map(e => `@${e.sigLabel.replace(/[^a-zA-Z0-9]/g, '') || e.sig}:[${e.name}] #${e.sig.toLowerCase()}`),
    '',
    ...svoTriples.map(t => `[[${t.subject}]] >>${t.predicate}>> [[${t.object}]]`),
    ...quotations.map(q => `? "${q.quotation}" -> [[${q.speaker}]]`),
  ].filter(Boolean);

  const loreScriptContext = contextLines.join('\n');
  return {
    engine: 'textacy-linguistic-v1',
    sentenceCount: sentences.length,
    tokenCount: proseText.split(/\s+/).filter(Boolean).length,
    svoTriples,
    nounChunks,
    quotations,
    keyterms,
    entities,
    loreScriptContext,
    loreScriptSummary: loreScriptContext,
    posDistribution,
    lexicalCoverage,
    prepositionalPhrases,
    clauseRelations,
    adverbialModifiers,
    interjections,
    taxonomicAssertions,
  };
}

export interface ChunkedProseOptions {
  maxChunkChars?: number;
  maxChunks?: number;
  maxEntities?: number;
}

export interface ChunkedTextacyProseAnalysis extends TextacyProseAnalysis {
  chunkCount: number;
  sampledChars: number;
  totalChars: number;
}

function splitParagraphChunks(text: string, maxChunkChars: number): string[] {
  const normalized = text.indexOf('\r') !== -1 ? text.replace(/\r\n?/g, '\n') : text;
  const paragraphs = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return [normalized.slice(0, maxChunkChars)];

  const chunks: string[] = [];
  let current = '';
  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let off = 0; off < para.length; off += maxChunkChars) {
        chunks.push(para.slice(off, off + maxChunkChars));
      }
      continue;
    }
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > maxChunkChars && current) {
      chunks.push(current);
      current = para;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Memory-safe, chapter/paragraph-chunked Textacy analyzer for full books and large papers
 * inside Odin's 96 MB heap budget. Samples evenly across the document when chunk count exceeds `maxChunks`.
 */
export function analyzeLargeProseInChunks(
  text: string,
  options: ChunkedProseOptions = {},
): ChunkedTextacyProseAnalysis {
  const maxChunkChars = Math.max(2000, Math.trunc(options.maxChunkChars ?? 16000));
  const maxChunks = Math.max(1, Math.trunc(options.maxChunks ?? 12));
  const maxEntities = Math.max(1, Math.trunc(options.maxEntities ?? 60));
  const totalChars = text.length;

  if (totalChars <= maxChunkChars) {
    const single = analyzeProseWithTextacy(text);
    return {
      ...single,
      chunkCount: 1,
      sampledChars: totalChars,
      totalChars,
    };
  }

  const allChunks = splitParagraphChunks(text, maxChunkChars);
  let selectedChunks: string[];
  if (allChunks.length <= maxChunks) {
    selectedChunks = allChunks;
  } else {
    selectedChunks = [];
    for (let i = 0; i < maxChunks; i += 1) {
      const idx = Math.min(allChunks.length - 1, Math.floor((i * (allChunks.length - 1)) / Math.max(1, maxChunks - 1)));
      selectedChunks.push(allChunks[idx]);
    }
  }

  let sentenceCount = 0;
  let tokenCount = 0;
  let sampledChars = 0;
  let groundedTotal = 0;
  let contentTotal = 0;
  const posDistribution: Record<LexicalPos, number> = {
    NOUN: 0, PRON: 0, VERB: 0, ADJ: 0, ADV: 0, ADP: 0, CONJ: 0, DET: 0, INTJ: 0,
  };
  const prepositionalPhrases: TextacyPrepositionalPhrase[] = [];
  const clauseRelations: TextacyClauseRelation[] = [];
  const adverbialModifiers: TextacyAdverbialModifier[] = [];
  const interjections: TextacyInterjection[] = [];
  const taxonomicAssertions: TextacyTaxonomicAssertion[] = [];
  const entityMap = new Map<string, TextacyExtractedEntity>();
  const svoSeen = new Set<string>();
  const svoTriples: TextacySVOTriple[] = [];
  const chunkMap = new Map<string, TextacyNounChunk>();
  const quoteSeen = new Set<string>();
  const quotations: TextacyQuotation[] = [];
  const keytermMap = new Map<string, TextacyKeyterm>();

  for (const chunk of selectedChunks) {
    sampledChars += chunk.length;
    const res = analyzeProseWithTextacy(chunk);
    sentenceCount += res.sentenceCount;
    tokenCount += res.tokenCount;
    if (res.posDistribution) {
      for (const p of ALL_NINE_LEXICAL_POS) posDistribution[p] += res.posDistribution[p] ?? 0;
    }
    if (res.lexicalCoverage) {
      groundedTotal += res.lexicalCoverage.groundedTokens;
      contentTotal += res.lexicalCoverage.contentTokens;
    }
    if (res.prepositionalPhrases && prepositionalPhrases.length < 80) {
      for (const pp of res.prepositionalPhrases) {
        if (prepositionalPhrases.length >= 80) break;
        prepositionalPhrases.push(pp);
      }
    }
    if (res.clauseRelations && clauseRelations.length < 50) {
      for (const cr of res.clauseRelations) {
        if (clauseRelations.length >= 50) break;
        clauseRelations.push(cr);
      }
    }
    if (res.adverbialModifiers && adverbialModifiers.length < 50) {
      for (const am of res.adverbialModifiers) {
        if (adverbialModifiers.length >= 50) break;
        adverbialModifiers.push(am);
      }
    }
    if (res.interjections && interjections.length < 20) {
      for (const ij of res.interjections) {
        if (interjections.length >= 20) break;
        interjections.push(ij);
      }
    }
    if (res.taxonomicAssertions && taxonomicAssertions.length < 40) {
      for (const ta of res.taxonomicAssertions) {
        if (taxonomicAssertions.length >= 40) break;
        taxonomicAssertions.push(ta);
      }
    }

    for (const triple of res.svoTriples) {
      const k = `${triple.subject.toLowerCase()}|${triple.predicate}|${triple.object.toLowerCase()}`;
      if (!svoSeen.has(k)) {
        svoSeen.add(k);
        svoTriples.push(triple);
      }
    }

    for (const nc of res.nounChunks) {
      const k = nc.text.toLowerCase();
      const prev = chunkMap.get(k);
      if (prev) prev.count += nc.count;
      else chunkMap.set(k, { ...nc, modifiers: [...nc.modifiers] });
    }

    for (const q of res.quotations) {
      const k = `${q.speaker.toLowerCase()}|${q.quotation}`;
      if (!quoteSeen.has(k)) {
        quoteSeen.add(k);
        quotations.push(q);
      }
    }

    for (const kt of res.keyterms) {
      const k = kt.term.toLowerCase();
      const prev = keytermMap.get(k);
      if (prev) {
        prev.score = Math.max(prev.score, kt.score);
        prev.count += kt.count;
      } else {
        keytermMap.set(k, { ...kt });
      }
    }

    for (const ent of res.entities) {
      const key = ent.name.trim().toLowerCase();
      const prev = entityMap.get(key);
      if (!prev) {
        entityMap.set(key, {
          ...ent,
          rolesAndTitles: [...ent.rolesAndTitles],
          adjectives: [...ent.adjectives],
          actionsPerformed: [...ent.actionsPerformed],
          actionsReceived: [...ent.actionsReceived],
          associatedItems: [...ent.associatedItems],
          associatedLocations: [...ent.associatedLocations],
          quotations: [...ent.quotations],
          evidenceSentences: [...ent.evidenceSentences],
          rspTraces: [...ent.rspTraces],
          fields: { ...ent.fields },
        });
      } else {
        if (ent.confidence > prev.confidence) {
          prev.confidence = ent.confidence;
          prev.sig = ent.sig;
          prev.sigLabel = ent.sigLabel;
          prev.category = ent.category;
          prev.color = ent.color;
        }
        const mergeStr = (target: string[], incoming: string[], cap = 16) => {
          for (const item of incoming) {
            if (target.length >= cap) break;
            if (!target.includes(item)) target.push(item);
          }
        };
        mergeStr(prev.rolesAndTitles, ent.rolesAndTitles, 10);
        mergeStr(prev.adjectives, ent.adjectives, 12);
        mergeStr(prev.associatedItems, ent.associatedItems, 12);
        mergeStr(prev.associatedLocations, ent.associatedLocations, 12);
        mergeStr(prev.quotations, ent.quotations, 8);
        mergeStr(prev.evidenceSentences, ent.evidenceSentences, 5);
        for (const ap of ent.actionsPerformed) {
          if (prev.actionsPerformed.length >= 20) break;
          if (!prev.actionsPerformed.some((x) => x.verb === ap.verb && x.target === ap.target)) {
            prev.actionsPerformed.push(ap);
          }
        }
        for (const ar of ent.actionsReceived) {
          if (prev.actionsReceived.length >= 20) break;
          if (!prev.actionsReceived.some((x) => x.source === ar.source && x.verb === ar.verb)) {
            prev.actionsReceived.push(ar);
          }
        }
        for (const [fk, fv] of Object.entries(ent.fields)) {
          if (!prev.fields[fk] && fv) prev.fields[fk] = fv;
        }
      }
    }
  }

  const entities = Array.from(entityMap.values())
    .sort((a, b) => {
      const evDiff = b.evidenceSentences.length - a.evidenceSentences.length;
      if (evDiff !== 0) return evDiff;
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return a.name.localeCompare(b.name);
    })
    .slice(0, maxEntities);

  const keyterms = Array.from(keytermMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);
  const nounChunks = Array.from(chunkMap.values()).slice(0, 120);

  const contextLines: string[] = [
    `# TEXTACY CHUNKED BOOK CONTEXT (Chunks: ${selectedChunks.length} | Sentences: ${sentenceCount} | Triples: ${svoTriples.length})`,
    keyterms.length > 0 ? `(|keyterms: "${keyterms.slice(0, 6).map(k => k.term).join(', ')}"|)` : '',
    '',
    ...entities.map(e => `@${e.sigLabel.replace(/[^a-zA-Z0-9]/g, '') || e.sig}:[${e.name}] #${e.sig.toLowerCase()}`),
    '',
    ...svoTriples.slice(0, 120).map(t => `[[${t.subject}]] >>${t.predicate}>> [[${t.object}]]`),
    ...quotations.slice(0, 40).map(q => `? "${q.quotation}" -> [[${q.speaker}]]`),
  ].filter(Boolean);

  const loreScriptContext = contextLines.join('\n');
  return {
    engine: 'textacy-linguistic-v1',
    sentenceCount,
    tokenCount,
    svoTriples,
    nounChunks,
    quotations,
    keyterms,
    entities,
    loreScriptContext,
    loreScriptSummary: loreScriptContext,
    posDistribution,
    lexicalCoverage: {
      groundedTokens: groundedTotal,
      contentTokens: contentTotal,
      ratio: contentTotal > 0 ? Math.round((groundedTotal / contentTotal) * 1000) / 1000 : 0,
    },
    prepositionalPhrases,
    clauseRelations,
    adverbialModifiers,
    interjections,
    taxonomicAssertions,
    chunkCount: selectedChunks.length,
    sampledChars,
    totalChars,
  };
}
