// @target: /artifacts/canvas-app/src/lib/sagaProseEngine.ts [1-620] | @lang: typescript | @theory: Computational Linguistics, Dependency Grammar & Textacy Information Extraction
// @intent: Saga — Implements deterministic Textacy-style linguistic prose analysis (POS tagging, Noun Chunks, SVO Triples, Coreference Resolution, Direct Quotations, and SGRank Keyterms) to build LoreScript context directly from natural language rules.

import {
  ALL_NINE_LEXICAL_POS,
  ANIMATE_AGENT_VERBS,
  INANIMATE_PHYSICAL_VERBS,
  SCIENCE_CATEGORY_SCHEMA,
  STRONG_VISCERAL_ANIMATE_VERBS,
  classifyEntitySig,
  clusterPersonalNames,
  createBlankYggdrasilLexicon,
  entityIdentityKey,
  evaluateVerbRolesForSig,
  extractContextCues,
  extractEntryFlags,
  foldEntityName,
  getCategoryForSig,
  getColorForSig,
  getDefaultYggdrasilLexicon,
  getLatestTemplateForSig,
  isFullPersonalName,
  isLatinAnatomicalBinomial,
  listTemplateFields,
  preferEntitySurface,
  quantizeUnitScoreToMilliInt,
  SIG_LOOKUP,
  singularizeCommonNounWord,
  stripTrailingPossessive,
  uncertainSurfacePairs,
  type ClosedClassGrammarSets,
  type DomainPackId,
  type EntityMergeReason,
  type EntityVerbRole,
  type LexicalPos,
  type SigAffinityScore,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import {
  analyzeSourceCodeForSaga,
  detectSourceCodeLanguage,
  detectSourceCodeLanguageFromContent,
  scanAndMaskEmbeddedCodeBlocks,
  type SagaCodeAnalysisMeta,
  type SagaContentMode,
} from './codeAwareScan';

export const SAGA_CODENAME = 'Saga';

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

export interface SagaSVOTriple {
  subject: string;
  verb: string;
  verbLemma: string;
  predicate: string; // Normalized LoreScript >>predicate>>
  object: string;
  negated: boolean;
  passive: boolean;
  sentence: string;
  confidence: number;
  /** Character offsets into the analyzed document. -1 when the sentence could not be located. */
  spanStart: number;
  spanEnd: number;
  status: 'provisional' | 'asserted' | 'tbd';
  sourceDoc?: string;
  inQuote?: boolean;
  speaker?: string;
}

export interface SagaNounChunk {
  text: string;
  head: string;
  determiner?: string;
  modifiers: string[];
  inferredSig: string;
  grammaticalRole: 'subject' | 'object' | 'prepositional' | 'appositive' | 'general';
  count: number;
}

export interface SagaQuotation {
  speaker: string;
  cue: string;
  cueVerb: string;
  content: string;
  quotation: string;
  sentence: string;
}

export interface SagaKeyterm {
  term: string;
  score: number;
  posPattern: string;
  count: number;
}

export interface SagaExtractedEntity {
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
  /** Other writings of this same name (accent or case). */
  aliases: string[];
  /** Variants folded onto this entity, plus pairs we refused to guess about. */
  mergeCandidates: Array<{ name: string; reason: EntityMergeReason }>;
  /** Meaningful co-occurring lowercase cues from evidence sentences and relations. */
  contextCues?: string[];
  spanStart: number;
  spanEnd: number;
  status: 'provisional' | 'asserted' | 'tbd';
  sourceDoc?: string;
}

export interface SagaPrepositionalPhrase {
  preposition: string;
  objectPhrase: string;
  semanticRole: 'compositional' | 'spatial' | 'instrumental' | 'temporal' | 'relational';
  sentence: string;
}

export interface SagaClauseRelation {
  conjunction: string;
  relationType: 'additive' | 'contrast' | 'causal' | 'temporal' | 'conditional' | 'alternative';
  leftClause: string;
  rightClause: string;
}

export interface SagaAdverbialModifier {
  adverb: string;
  target: string;
  targetPos: POSCategory;
}

export interface SagaInterjection {
  word: string;
  tone: string;
  sentence: string;
}

export interface SagaTaxonomicAssertion {
  subject: string;
  hypernym: string;
  parts: string[];
  inferredSig: string;
  affinityScores: SigAffinityScore[];
  sentence: string;
}

export interface SagaCoinedUnknownNoun {
  word: string;
  count: number;
  inferredSlot: 'det_noun' | 'verb_noun_det' | 'svo_role';
  sampleSentence: string;
  spanStart: number;
  spanEnd: number;
}

export interface SagaProseAnalysis {
  engine: 'textacy-linguistic-v1';
  sentenceCount: number;
  tokenCount: number;
  svoTriples: SagaSVOTriple[];
  nounChunks: SagaNounChunk[];
  quotations: SagaQuotation[];
  keyterms: SagaKeyterm[];
  entities: SagaExtractedEntity[];
  loreScriptContext: string;
  loreScriptSummary: string;
  posDistribution?: Record<LexicalPos, number>;
  lexicalCoverage?: {
    groundedTokens: number;
    contentTokens: number;
    ratio: number;
  };
  prepositionalPhrases?: SagaPrepositionalPhrase[];
  clauseRelations?: SagaClauseRelation[];
  adverbialModifiers?: SagaAdverbialModifier[];
  interjections?: SagaInterjection[];
  taxonomicAssertions?: SagaTaxonomicAssertion[];
  coinedUnknownNouns?: SagaCoinedUnknownNoun[];
  discoveredWordCount?: number;
  codeMeta?: SagaCodeAnalysisMeta;
}

export type SagaAnalysisResult = SagaProseAnalysis;

// ── Linguistic Lexicons (Rules of Language backed by Yggdrasil Synset) ────────

function getClosedClassGrammar(lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon()): ClosedClassGrammarSets {
  return lexicon.getClosedClassGrammarSets();
}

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
  built: 'built', builds: 'built', build: 'built',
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
  brought: 'brings', bring: 'brings', brings: 'brings',
  gave: 'gives', give: 'gives', given: 'gives', gives: 'gives',
  left: 'leaves', leave: 'leaves', leaves: 'leaves',
  wrote: 'writes', write: 'writes', written: 'writes', writes: 'writes',
  drank: 'drinks', drink: 'drinks', drinks: 'drinks',
  wept: 'weeps', weep: 'weeps', weeps: 'weeps',
  met: 'meets', meet: 'meets', meets: 'meets',
  owned: 'owns', own: 'owns', owns: 'owns',
  belonged: 'belongs', belong: 'belongs', belongs: 'belongs',
  sailed: 'sails', sail: 'sails', sails: 'sails',
  arrested: 'arrests', arrest: 'arrests', arrests: 'arrests',
  imprisoned: 'imprisons', imprison: 'imprisons', imprisons: 'imprisons',
  married: 'marries', marry: 'marries', marries: 'marries',
  died: 'dies', die: 'dies', dies: 'dies',
  boarded: 'boards', board: 'boards', boards: 'boards',
  nursed: 'nurses', nurse: 'nurses', nurses: 'nurses',
  entrusted: 'entrusts', entrust: 'entrusts', entrusts: 'entrusts',
  suspected: 'suspects', suspect: 'suspects', suspects: 'suspects',
  refused: 'refuses', refuse: 'refuses', refuses: 'refuses',
  mourned: 'mourns', mourn: 'mourns', mourns: 'mourns',
  comforted: 'comforts', comfort: 'comforts', comforts: 'comforts',
  postponed: 'postpones', postpone: 'postpones', postpones: 'postpones',
  condemned: 'condemns', condemn: 'condemns', condemns: 'condemns',
  visited: 'visits', visit: 'visits', visits: 'visits',
  starved: 'starves', starve: 'starves', starves: 'starves',
  escaped: 'escapes', escape: 'escapes', escapes: 'escapes',
  proposed: 'proposes', propose: 'proposes', proposes: 'proposes',
  whispered: 'whispers',
  swore: 'swears', swear: 'swears', swears: 'swears',
  promised: 'promises', promise: 'promises', promises: 'promises',
  touched: 'touches', touch: 'touches', touches: 'touches',
  signalled: 'signals', signaled: 'signals', signals: 'signals', signal: 'signals',
  encodes: 'encodes', encoded: 'encodes', encoding: 'encodes', encode: 'encodes',
  retrieves: 'retrieves', retrieved: 'retrieves', retrieving: 'retrieves', retrieve: 'retrieves',
  consolidates: 'consolidates', consolidated: 'consolidates', consolidating: 'consolidates', consolidate: 'consolidates',
  transfers: 'transfers', transferred: 'transfers', transferring: 'transfers', transfer: 'transfers',
  synthesizes: 'synthesizes', synthesized: 'synthesizes', synthesizing: 'synthesizes', synthesize: 'synthesizes',
  secretes: 'secretes', secreted: 'secretes', secreting: 'secretes', secrete: 'secretes',
  innervates: 'innervates', innervated: 'innervates', innervating: 'innervates', innervate: 'innervates',
  catalyzes: 'catalyzes', catalyzed: 'catalyzes', catalyzing: 'catalyzes', catalyze: 'catalyzes',
  inhibits: 'inhibits', inhibited: 'inhibits', inhibiting: 'inhibits', inhibit: 'inhibits',
  activates: 'activates', activated: 'activates', activating: 'activates', activate: 'activates',
  filters: 'filters', filtered: 'filters', filtering: 'filters', filter: 'filters',
  drains: 'drains', drained: 'drains', draining: 'drains', drain: 'drains',
  transports: 'transports', transported: 'transports', transporting: 'transports', transport: 'transports',
  stimulates: 'stimulates', stimulated: 'stimulates', stimulating: 'stimulates', stimulate: 'stimulates',
  regulates: 'regulates', regulated: 'regulates', regulating: 'regulates', regulate: 'regulates',
  contracts: 'contracts', contracted: 'contracts', contracting: 'contracts', contract: 'contracts',
  pumps: 'pumps', pumped: 'pumps', pumping: 'pumps', pump: 'pumps',
  absorbs: 'absorbs', absorbed: 'absorbs', absorbing: 'absorbs', absorb: 'absorbs',
  metabolizes: 'metabolizes', metabolized: 'metabolizes', metabolizing: 'metabolizes', metabolize: 'metabolizes',
  transmits: 'transmits', transmitted: 'transmits', transmitting: 'transmits', transmit: 'transmits',
  surrounds: 'surrounds', surrounded: 'surrounds', surrounding: 'surrounds', surround: 'surrounds',
  lines: 'lines', lined: 'lines', lining: 'lines',
  divides: 'divides', divided: 'divides', dividing: 'divides', divide: 'divides',
  poisoned: 'poisons', poisons: 'poisons', poison: 'poisons', poisoning: 'poisons',
  murdered: 'murders', murders: 'murders', murder: 'murders', murdering: 'murders',
  questioned: 'questions', questions: 'questions', question: 'questions',
  followed: 'follows', follows: 'follows', follow: 'follows', following: 'follows',
});

function lookupVerbLemma(word: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(VERB_LEMMA_MAP, word) ? VERB_LEMMA_MAP[word] : undefined;
}

const ACADEMIC_CIVIL_HONORIFICS = new Set([
  'dr', 'doctor', 'prof', 'professor', 'mr', 'mrs', 'ms', 'miss',
  'sir', 'dame', 'monsieur', 'madame', 'mademoiselle',
]);

const WORLD_PERSON_HONORIFICS = new Set([
  ...ACADEMIC_CIVIL_HONORIFICS,
  'captain', 'lord', 'lady', 'king', 'queen', 'prince', 'princess',
  'duke', 'duchess', 'baron', 'baroness', 'general', 'commander', 'admiral',
  'marshal', 'warden', 'father', 'mother', 'brother', 'sister',
  'emperor', 'empress', 'chancellor', 'chief', 'chieftain', 'saint',
]);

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
  'ferryman', 'sister', 'brother', 'mother', 'father', 'cousin', 'boy', 'girl',
  'man', 'woman', 'child', 'sailor', 'watchman', 'pilot',
]);

const COLLECTIVE_HEAD_NOUNS = new Set([
  'market', 'bazaar', 'crowd', 'mob', 'crew', 'townsfolk', 'folk',
]);

const LOCATION_HEAD_NOUNS = new Set([
  'bastion', 'citadel', 'keep', 'tower', 'lighthouse', 'castle', 'fortress', 'palace',
  'sanctum', 'temple', 'shrine', 'cathedral', 'monastery', 'abbey', 'crypt', 'tomb',
  'catacombs', 'dungeon', 'vault', 'archive', 'archives', 'library', 'observatory',
  'laboratory', 'station', 'outpost', 'camp', 'village', 'town', 'city', 'metropolis',
  'port', 'harbor', 'harbour', 'haven', 'forest', 'woods', 'grove', 'jungle', 'swamp', 'marsh',
  'mire', 'bog', 'desert', 'wastes', 'tundra', 'steppe', 'plains', 'valley', 'vale',
  'gorge', 'canyon', 'ravine', 'chasm', 'rift', 'trench', 'abyss', 'mountain', 'mountains',
  'peak', 'peaks', 'ridge', 'crag', 'shoals', 'reef', 'island', 'isle', 'peninsula',
  'coast', 'bay', 'gulf', 'sea', 'ocean', 'river', 'lake', 'falls', 'gate', 'tide-gate',
  'bridge', 'quay', 'dock', 'wharf', 'pier', 'building', 'market', 'hall', 'chamber',
  'room', 'tavern', 'inn', 'forge', 'mine', 'quarry', 'ruins', 'kingdom', 'empire',
  'realm', 'province', 'domain', 'territory',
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
  'compass', 'astrolabe', 'lens', 'lantern', 'beacon', 'horn', 'foghorn', 'bell', 'bells',
  'chain', 'cage', 'oil', 'key', 'lockbox', 'chest', 'casket', 'reliquary', 'stone',
  'sunstone', 'gem', 'crystal', 'shard', 'vial', 'elixir', 'potion', 'engine', 'reactor',
  'core', 'sonar', 'transponder', 'submersible', 'drone', 'apparatus', 'relic', 'artifact',
  'decanter', 'brandy', 'envelope', 'bottle', 'glass', 'letter', 'knife', 'pistol',
  'poison', 'cup', 'tea', 'wine', 'whisky', 'whiskey', 'cigar', 'cigarette', 'pipe',
  'watch', 'clock', 'book', 'diary', 'telegram', 'ticket', 'glove', 'coat', 'cane',
  'mirror', 'photograph', 'lamp', 'candle', 'trunk', 'suitcase', 'drawer', 'desk',
  'hearth', 'carriage', 'train', 'note', 'document', 'manuscript', 'journal', 'report', 'record',
]);

const CREATURE_HEAD_NOUNS = new Set([
  'dragon', 'wyrm', 'drake', 'leviathan', 'kraken', 'behemoth', 'golem', 'construct',
  'demon', 'fiend', 'devil', 'angel', 'seraph', 'spirit', 'wraith', 'specter', 'ghost',
  'lich', 'vampire', 'ghoul', 'skeleton', 'zombie', 'beast', 'monster', 'predator',
  'hound', 'wolf', 'serpent', 'spider', 'mantis', 'beetle', 'specimen', 'organism',
  'anomaly', 'presence', 'entity', 'deity', 'god', 'goddess', 'titan', 'primordial',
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
  'difficult', 'different', 'important', 'possible', 'simple', 'complex', 'special',
  'specific', 'general', 'common', 'recent', 'current', 'single', 'double',
  'real', 'true', 'false', 'wrong', 'right', 'hard', 'easy', 'large', 'small',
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
  'power', 'magic', 'war', 'peace', 'fear', 'hope', 'pain', 'passion',
  'feast', 'famine', 'god', 'gods', 'people', 'men', 'women', 'children', 'man',
  'woman', 'child', 'place', 'city', 'town', 'village', 'land', 'sea', 'sky',
  'stone', 'water', 'fire', 'earth', 'wind', 'air', 'shadow', 'shadows', 'truth',
  'secret', 'secrets', 'story', 'history', 'lore', 'rule', 'rules', 'system',
  'form', 'forms', 'state', 'states', 'side', 'end', 'beginning', 'body', 'mind',
  'soul', 'hand', 'hands', 'eye', 'eyes', 'voice', 'name', 'word', 'words',
  'house', 'home', 'door', 'room', 'hall', 'wall', 'walls', 'floor', 'ground',
  'road', 'path', 'order', 'clan', 'tribe', 'guild', 'king', 'queen', 'lord', 'lady',
]);

const CONCRETE_SCIENCE_HEAD_NOUNS = new Set([
  'heart', 'hearts', 'blood', 'muscle', 'muscles', 'bone', 'bones', 'kidney', 'kidneys',
  'lung', 'lungs', 'liver', 'brain', 'stomach', 'skin', 'artery', 'arteries',
  'vein', 'veins', 'capillary', 'capillaries', 'valve', 'valves', 'vessel', 'vessels',
  'cell', 'cells', 'tissue', 'tissues', 'organ', 'organs', 'gland', 'glands',
  'nerve', 'nerves', 'neuron', 'neurons', 'synapse', 'synapses', 'receptor', 'receptors',
  'hormone', 'hormones', 'enzyme', 'enzymes', 'protein', 'proteins', 'lipid', 'lipids',
  'molecule', 'molecules', 'atom', 'atoms', 'ion', 'ions', 'membrane', 'membranes',
  'organelle', 'organelles', 'ribosome', 'ribosomes', 'mitochondria', 'nucleus', 'nuclei',
  'plasma', 'serum', 'marrow', 'cartilage', 'tendon', 'tendons', 'ligament', 'ligaments',
  'joint', 'joints', 'epithelium', 'epidermis', 'dermis', 'cavity', 'cavities',
  'cortex', 'medulla', 'ganglion', 'ganglia', 'atrium', 'atria', 'ventricle', 'ventricles',
  'aorta', 'septum', 'trachea', 'bronchi', 'alveoli', 'nephron', 'nephrons',
  'esophagus', 'pancreas', 'spleen', 'thyroid', 'pituitary', 'adrenal',
  'hippocampus', 'neocortex', 'thalamus', 'hypothalamus', 'cerebellum',
  'oxygen', 'glucose', 'glycogen', 'cholesterol', 'hemoglobin', 'insulin', 'glucagon',
  'cortisol', 'dopamine', 'serotonin', 'epinephrine', 'acetylcholine',
  'bile', 'urine', 'saliva', 'mucus', 'lymph', 'electrolyte', 'electrolytes',
  'vitamin', 'vitamins', 'antibody', 'antibodies', 'antigen', 'antigens',
  'hypertension', 'hypotension', 'arrhythmia', 'anemia', 'ischemia', 'infarction',
  'stroke', 'edema', 'diabetes', 'asthma', 'homeostasis', 'osmosis', 'diffusion',
  'mitosis', 'meiosis', 'metabolism', 'circulation', 'respiration', 'digestion',
  'filtration', 'secretion', 'absorption', 'contraction', 'relaxation',
  'pulse', 'heartbeat', 'murmur', 'murmurs',
]);

const LEADING_CLAUSE_STARTERS = new Set([
  'then', 'also', 'thus', 'therefore', 'however', 'moreover', 'furthermore', 'meanwhile',
  'instead', 'otherwise', 'nevertheless', 'nonetheless', 'because', 'although', 'though',
  'unless', 'until', 'whereas', 'whether', 'when', 'while', 'since', 'if',
]);

const LEADING_LOWERCASE_ADVERBS = new Set([
  'once', 'here', 'there', 'now', 'still', 'just', 'only', 'even', 'already', 'always',
  'never', 'often', 'sometimes', 'usually', 'normally', 'typically', 'generally', 'finally',
  'first', 'second', 'third', 'next', 'later', 'soon', 'eventually', 'yet', 'so',
]);

const LEADING_IMPERATIVE_VERBS = new Set([
  'chew', 'swallow', 'breathe', 'inhale', 'exhale', 'eat', 'drink', 'digest', 'absorb',
  'secrete', 'excrete', 'divide', 'release', 'bind', 'cause', 'prevent', 'allow',
  'produce', 'protect', 'connect', 'attach', 'surround', 'supply', 'drain', 'relax',
  'expand', 'shrink', 'build', 'create', 'make', 'take', 'give', 'get', 'put', 'send',
  'bring', 'keep', 'hold', 'push', 'pull', 'lift', 'begin', 'start', 'continue',
  'increase', 'decrease', 'raise', 'reduce', 'maintain', 'regulate', 'convert',
  'transform', 'enter', 'leave', 'exit', 'reach', 'circulate', 'deliver', 'remove',
  'eliminate', 'detect', 'receive', 'transmit', 'activate', 'inhibit', 'stimulate',
  'generate',
]);

const TRAILING_DANGLING_CONNECTORS = new Set([
  'per', 'via', 'versus', 'vs', 'etc', 'eg', 'ie', 'than', 'as', 'much', 'more', 'less',
  'so', 'too', 'very', 'quite', 'also', 'then', 'only', 'just', 'even', 'here', 'there',
  'where', 'when', 'while', 'who', 'whom', 'whose', 'which', 'that', 'this', 'these', 'those',
]);

const CREDIT_BOILERPLATE_RE =
  /\b(?:photo\s+credits?|image\s+credits?|illustration\s+credits?|credits?\s*:|creative\s+commons|cc\s+by(?:-nc|-sa|-nd)*|all\s+rights\s+reserved|licensed\s+under|modification\s+of\s+work|contributing\s+authors?|isbn|issn|copyright)\b/i;

function isDanglingOrVerbFragment(words: string[], closedGrammar: ClosedClassGrammarSets): boolean {
  if (words.length < 2) return false;
  const firstWord = words[0];
  const firstLower = firstWord.toLowerCase().replace(/[^a-z]/g, '');
  if (LEADING_CLAUSE_STARTERS.has(firstLower)) return true;
  if (/^[a-z]/.test(firstWord)) {
    if (LEADING_LOWERCASE_ADVERBS.has(firstLower) || LEADING_IMPERATIVE_VERBS.has(firstLower)) {
      return true;
    }
    if (
      closedGrammar.auxiliaries.has(firstLower) ||
      closedGrammar.conjunctions.has(firstLower) ||
      closedGrammar.prepositions.has(firstLower) ||
      closedGrammar.pronounsAll.has(firstLower)
    ) {
      return true;
    }
  }
  const lastWord = words[words.length - 1];
  const lastLower = lastWord.toLowerCase().replace(/[^a-z]/g, '');
  if (/^[a-z]/.test(lastWord)) {
    if (
      TRAILING_DANGLING_CONNECTORS.has(lastLower) ||
      closedGrammar.prepositions.has(lastLower) ||
      closedGrammar.conjunctions.has(lastLower) ||
      closedGrammar.determiners.has(lastLower) ||
      closedGrammar.auxiliaries.has(lastLower) ||
      closedGrammar.negations.has(lastLower) ||
      closedGrammar.pronounsAll.has(lastLower)
    ) {
      return true;
    }
  }
  if (words.length >= 3 && /^[a-z]+$/.test(words[1])) {
    const firstPlural = words[0].toLowerCase().replace(/[^a-z]/g, '');
    const midVerb = words[1].toLowerCase();
    if (
      /^[a-z]{3,}s$/.test(firstPlural) &&
      !/(?:ss|us|is)$/.test(firstPlural) &&
      /^(?:aid|help|work|act|move|flow|pass|join|link|lead|cause|grow|stop|start|begin|keep|hold|make|take|give|use|need|lack|show|mean|produce|support|protect|connect|attach|cover|surround|supply|drain|carry|transport|regulate|slow|store|form|pump|filter|generate)$/.test(midVerb)
    ) {
      return true;
    }
  }
  return false;
}

// ── 1. Sentence & Token Segmentation ─────────────────────────────────────────

function paragraphLines(para: string): string[] {
  const lines: string[] = [];
  let i = 0;
  while (i < para.length) {
    let j = para.indexOf('\n', i);
    if (j < 0) j = para.length;
    const line = para.slice(i, j).replace(/^\s+|\s+$/g, '');
    if (line) lines.push(line);
    i = j + 1;
  }
  return lines;
}

/** Textbook furniture and running headers that should never become cards or sentences. */
export function isFurnitureLine(line: string): boolean {
  const t = line.replace(/^\u000c+/, '').trim();
  if (!t) return true;
  if (/^psychology\s*2e$/i.test(t)) return true;
  if (/^anatomy\s+(?:and|&)\s+physiology(?:\s+\d+e)?$/i.test(t)) return true;
  if (/^arXiv:\s*\d{4}\.\d{4,5}/i.test(t)) return true;
  if (/^(?:preprint|under review|published as a conference paper|proceedings of|permission to make digital|copyright\b)/i.test(t)) return true;
  if (/^(?:photo|image|figure|illustration|cover|art)\s+credits?\b/i.test(t)) return true;
  if (/^credits?\s*:/i.test(t)) return true;
  if (/^(?:modification of work|adapted from|courtesy of|source:\s)/i.test(t)) return true;
  if (/\b(?:creative commons|cc\s+by(?:-nc|-sa|-nd)*|licensed under|all rights reserved|isbn[\s:-]*[\d-x]+|issn[\s:-]*[\d-x]+)\b/i.test(t)) return true;
  if (/^(?:senior\s+)?contributing\s+authors?\b/i.test(t)) return true;
  if (/^(?:editorial\s+(?:board|reviewers?)|reviewers?|acknowledgments?|acknowledgements?|rice university)\b/i.test(t) && t.length < 90) return true;
  if (/^(?:page\s*)?\d{1,5}$/i.test(t)) return true;
  if (/^https?:\/\/\S+$/i.test(t)) return true;
  if (/\bdoi:\s*10\.\d{4,9}\/\S+/i.test(t) && t.length < 120) return true;
  if (/^(?:figure|fig\.|table|box)\s+\d/i.test(t)) return true;
  if (/^(?:learning objectives|review questions|key terms|chapter outline|critical thinking(?: questions)?|personal application questions|summary|index|glossary)$/i.test(t)) return true;
  if (/^\d+(?:\.\d+)?\s*[•·]\s+\S/.test(t) && t.length < 80) return true;
  if (/^(?:chapter|section|appendix)\s+\d+\b/i.test(t) && t.length < 80 && !/[.!?]$/.test(t)) return true;
  return false;
}

/** A short title-case or all-caps line, not a wrapped prose sentence. */
export function isStandaloneHeading(sentence: string): boolean {
  const t = sentence.replace(/\s+/g, ' ').trim();
  if (!t || t.length > 90) return false;
  if (isFurnitureLine(t)) return true;
  if (/[.!?]["”']?$/.test(t)) return false;
  if (/[,:;–—-]$/.test(t)) return false;
  const words = t.split(' ');
  if (words.length > 12) return false;
  const glue = new Set(['of', 'and', 'the', 'in', 'at', 'for', 'a', 'an', 'to', 'on', 'vs', 'versus', 'de', 'la']);
  let titled = 0;
  for (const word of words) {
    const bare = word.replace(/^[("“]+|[)"”]+$/g, '');
    if (!bare) continue;
    if (glue.has(bare.toLowerCase())) continue;
    if (/^\d+(?:\.\d+)*$/.test(bare)) {
      titled += 1;
      continue;
    }
    if (bare === bare.toUpperCase() && /[A-Z]/.test(bare)) {
      titled += 1;
      continue;
    }
    if (!startsWithCapital(bare)) return false;
    titled += 1;
  }
  return titled >= 1;
}

function isHeadingLine(line: string, nextLine: string | null): boolean {
  if (isFurnitureLine(line) || isStandaloneHeading(line)) {
    if (!nextLine) return isStandaloneHeading(line) || isFurnitureLine(line);
    const next = nextLine.trim();
    if (!next) return true;
    const cp = next.codePointAt(0) ?? 0;
    const ch = String.fromCodePoint(cp);
    // The next line continues a wrapped sentence in lowercase.
    if (ch.toLowerCase() !== ch.toUpperCase() && ch === ch.toLowerCase()) return false;
    return true;
  }
  return false;
}

function pushBoundedSentence(raw: string, into: string[]): void {
  const trimmed = raw.trim();
  if (trimmed.length < 4) return;
  if (trimmed.length <= 600) {
    into.push(trimmed);
    return;
  }
  let pos = 0;
  while (pos < trimmed.length) {
    if (trimmed.length - pos <= 600) {
      const tail = trimmed.slice(pos).trim();
      if (tail.length >= 4) into.push(tail);
      break;
    }
    let splitAt = trimmed.lastIndexOf(' ', pos + 600);
    if (splitAt <= pos + 120) splitAt = pos + 600;
    const piece = trimmed.slice(pos, splitAt).trim();
    if (piece.length >= 4) into.push(piece);
    pos = splitAt + 1;
  }
}

function splitSentencesFromProse(cleanPara: string, into: string[]): void {
  const parts = cleanPara.split(/(?<=[.!?]["”']?)\s+(?=\p{Lu}|["“‘])/u);
  for (const part of parts) {
    pushBoundedSentence(part, into);
  }
}

export function segmentProseSentences(text: string): string[] {
  if (!text || !text.trim()) return [];
  // Strip YAML frontmatter if present
  const withoutYaml = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  // Page breaks and markdown headings become their own boundaries.
  const normalized = withoutYaml
    .replace(/^#{1,6}\s+(.+)$/gm, '$1.')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\r\n/g, '\n')
    .replace(/\u000c/g, '\n\n');

  const rawParagraphs = normalized.split(/\n\s*\n/);
  const sentences: string[] = [];

  for (const para of rawParagraphs) {
    const lines = paragraphLines(para);
    let bucket: string[] = [];
    const flush = () => {
      if (bucket.length === 0) return;
      splitSentencesFromProse(bucket.join(' '), sentences);
      bucket = [];
    };
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const next = i + 1 < lines.length ? lines[i + 1] : null;
      if (isFurnitureLine(line)) {
        flush();
        continue;
      }
      if (isHeadingLine(line, next)) {
        flush();
        if (!isFurnitureLine(line) && line.trim().length >= 4) sentences.push(line.trim());
        continue;
      }
      bucket.push(line);
    }
    flush();
  }
  return sentences;
}

const NON_SILENT_E_SHORT_STEMS = new Set([
  'got', 'did', 'had', 'was', 'sat', 'ran', 'won', 'put', 'cut', 'hit', 'let', 'set', 'met',
  'bet', 'bit', 'fit', 'lit', 'rid', 'fed', 'led', 'wed', 'dug', 'beg', 'jog', 'log', 'nod',
  'rob', 'sob', 'stop', 'plan', 'chat', 'drag', 'drop', 'grab', 'grin', 'grip', 'slip', 'snap',
  'spin', 'spot', 'star', 'step', 'stir', 'swap', 'swim', 'trap', 'trim', 'trip', 'wrap', 'fix',
  'mix', 'box', 'tax', 'wax', 'bar', 'mar', 'tar', 'jar', 'ban', 'fan', 'man', 'pan', 'tan',
  'van', 'dam', 'jam', 'ram', 'bat', 'cat', 'hat', 'mat', 'pat', 'rat', 'vat', 'cap', 'gap',
  'lap', 'map', 'nap', 'rap', 'sap', 'tap', 'zap', 'dip', 'hip', 'lip', 'nip', 'rip', 'sip',
  'tip', 'zip', 'dot', 'jot', 'lot', 'not', 'pot', 'rot', 'tot', 'cop', 'hop', 'shop', 'ship',
  'skip', 'whip', 'clap', 'slap', 'flap', 'clip', 'flip', 'drip', 'knit', 'spit', 'quit',
  'chop', 'crop', 'prop', 'pop', 'mop', 'top', 'shut', 'chat', 'slam', 'cram', 'scan', 'span',
]);

function restoreSilentE(stem: string, lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon()): string | null {
  if (!stem) return null;
  const withE = `${stem}e`;
  const mapped = lookupVerbLemma(withE);
  if (mapped) return mapped;
  const lex = lexicon.lookupLemmaAndPos(withE);
  if (lex && lex.pos === 'VERB') return lex.lemma;
  if (/(?:iz|as|os|iv|at|us|par|volv|cis|vis|pos|quir)$/.test(stem)) return withE;
  if (
    !NON_SILENT_E_SHORT_STEMS.has(stem) &&
    /^[bcdfghjklmnpqrstvwxz]{1,3}[aiou][bcdfgklmnprstvz]$/.test(stem)
  ) {
    return withE;
  }
  return null;
}

export function lemmatizeVerb(word: string, options?: { lexicon?: YggdrasilLexicalGraph }): string {
  const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();
  const lower = word.toLowerCase().replace(/[^a-z]/g, '');
  const mapped = lookupVerbLemma(lower);
  if (mapped) return mapped;
  const lexHit = lexicon.lookupLemmaAndPos(lower);
  if (lexHit && lexHit.pos === 'VERB') return lexHit.lemma;
  if (lower.endsWith('ied') && lower.length > 4) return `${lower.slice(0, -3)}y`;
  if (lower.endsWith('ies') && lower.length > 4) return `${lower.slice(0, -3)}y`;
  if (lower.endsWith('ed') && lower.length > 3) {
    let stem = lower.slice(0, -2);
    let hadDoubled = false;
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1])) {
      stem = stem.slice(0, -1);
      hadDoubled = true;
    }
    if (hadDoubled) return stem;
    return restoreSilentE(stem, lexicon) ?? stem;
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    let stem = lower.slice(0, -3);
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1])) {
      return stem.slice(0, -1);
    }
    return restoreSilentE(stem, lexicon) ?? stem;
  }
  // theorizes/realizes/compares keep the e. buzzes/passes/goes drop es. trades -> trade.
  if (lower.endsWith('es') && lower.length > 4) {
    if (/(?:zzes|sses|xes|ches|shes|oes)$/.test(lower)) return lower.slice(0, -2);
    return lower.slice(0, -1);
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) return lower.slice(0, -1);
  return lower;
}

const SCIENCE_PROSE_VERBS = new Set([
  'supports', 'supported', 'supporting',
  'regulates', 'regulated', 'regulating', 'regulate',
  'transports', 'transported', 'transporting',
  'chew', 'chews', 'chewed', 'chewing',
  'swallow', 'swallows', 'swallowed', 'swallowing',
  'digest', 'digests', 'digested', 'digesting',
  'absorb', 'absorbs', 'absorbed', 'absorbing',
  'secrete', 'secretes', 'secreted', 'secreting',
  'pumps', 'pumped', 'pumping',
  'filters', 'filtered', 'filtering',
  'generates', 'generated', 'generating', 'generate',
  'produces', 'produced', 'producing',
  'causes', 'caused', 'causing',
  'prevents', 'prevented', 'preventing',
  'enables', 'enabled', 'enabling',
  'allows', 'allowed', 'allowing',
  'requires', 'required', 'requiring',
  'includes', 'included', 'including',
  'involves', 'involved', 'involving',
  'shorten', 'shortens', 'shortened', 'shortening',
  'contracts', 'contracted', 'contracting',
]);

function looksLikeVerb(
  lower: string,
  prevToken?: LinguisticToken,
  lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon(),
): boolean {
  if (lookupVerbLemma(lower) || SPEECH_CUE_VERBS.has(lower) || SCIENCE_PROSE_VERBS.has(lower)) return true;
  if (lexicon.lookupLemmaAndPos(lower)?.pos === 'VERB') return true;
  if (prevToken && (prevToken.pos === 'AUX' || prevToken.lower === 'to')) return true;
  if (
    prevToken &&
    prevToken.pos === 'PRON' &&
    /^(?:he|she|it)$/.test(prevToken.lower) &&
    /^[a-z]{3,}s$/.test(lower) &&
    !/(?:ss|us|is|ous)$/.test(lower) &&
    !COMMON_ADJECTIVES.has(lower)
  ) {
    return true;
  }
  if (
    prevToken &&
    (prevToken.pos === 'PROPN' || prevToken.pos === 'NOUN') &&
    /^[a-z]{3,}s$/.test(prevToken.lower) &&
    !/(?:ss|us|is)$/.test(prevToken.lower) &&
    /^(?:store|form|pump|filter|carry|move|pull|push|protect|support|connect|release|regulate|produce|cause|prevent|allow|enable|require|include|involve|aid|help)$/.test(lower)
  ) {
    return true;
  }
  if (
    (lower.endsWith('ed') || lower.endsWith('ing') || lower.endsWith('ize') || lower.endsWith('izes') || lower.endsWith('ises') || lower.endsWith('ates') || lower.endsWith('ifies')) &&
    !COMMON_ADJECTIVES.has(lower) &&
    lower.length > 4
  ) {
    return true;
  }
  return false;
}

const NOMINAL_AL_EXCEPTIONS = new Set([
  'retrieval', 'survival', 'arrival', 'approval', 'proposal', 'removal', 'renewal',
  'withdrawal', 'signal', 'interval', 'material', 'chemical', 'mineral', 'crystal',
  'metal', 'animal', 'mammal', 'hospital', 'capital', 'journal', 'manual', 'trial', 'portal',
]);

function looksLikeAdjective(lower: string, lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon()): boolean {
  if (COMMON_ADJECTIVES.has(lower)) return true;
  if (lexicon.lookupLemmaAndPos(lower)?.pos === 'ADJ') return true;
  if (NOMINAL_AL_EXCEPTIONS.has(lower)) return false;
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

function startsWithCapital(word: string): boolean {
  const ch = word.codePointAt(0);
  if (ch === undefined) return false;
  const s = String.fromCodePoint(ch);
  const lower = s.toLowerCase();
  const upper = s.toUpperCase();
  return lower !== upper && s === upper;
}

const UWORD = "[\\p{L}\\p{M}][\\p{L}\\p{M}0-9_'’-]{0,40}";

function uPhrase(maxExtraWords: number): string {
  if (maxExtraWords <= 0) return UWORD;
  return `${UWORD}(?:\\s+${UWORD}){0,${maxExtraWords}}`;
}

function collectMidSentenceCapitalizedWords(sentences: readonly string[]): Set<string> {
  const midCaps = new Set<string>();
  for (const sent of sentences) {
    const rawMatches = sent.match(/[\p{L}\p{M}0-9_'’-]+/gu);
    if (!rawMatches || rawMatches.length < 2) continue;
    for (let i = 1; i < rawMatches.length; i += 1) {
      const clean = rawMatches[i].replace(/^['"“”]+|['"“”]+$/g, '');
      if (clean && startsWithCapital(clean)) {
        midCaps.add(clean.toLowerCase());
      }
    }
  }
  return midCaps;
}

function matchTitleCaseLike(source: string, lowerTarget: string): string {
  if (!source) return lowerTarget;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return lowerTarget.toUpperCase();
  }
  if (startsWithCapital(source)) {
    return lowerTarget.charAt(0).toUpperCase() + lowerTarget.slice(1);
  }
  return lowerTarget;
}

const PRONOUN_OR_COPULA_CONTRACTIONS = new Map<string, [string, string]>([
  ["it's", ['it', "'s"]],
  ["that's", ['that', "'s"]],
  ["he's", ['he', "'s"]],
  ["she's", ['she', "'s"]],
  ["there's", ['there', "'s"]],
  ["what's", ['what', "'s"]],
  ["who's", ['who', "'s"]],
  ["where's", ['where', "'s"]],
  ["let's", ['let', "'s"]],
  ["i'm", ['i', "'m"]],
  ["you're", ['you', "'re"]],
  ["we're", ['we', "'re"]],
  ["they're", ['they', "'re"]],
  ["i've", ['i', "'ve"]],
  ["you've", ['you', "'ve"]],
  ["we've", ['we', "'ve"]],
  ["they've", ['they', "'ve"]],
  ["i'll", ['i', "'ll"]],
  ["you'll", ['you', "'ll"]],
  ["he'll", ['he', "'ll"]],
  ["she'll", ['she', "'ll"]],
  ["it'll", ['it', "'ll"]],
  ["we'll", ['we', "'ll"]],
  ["they'll", ['they', "'ll"]],
  ["i'd", ['i', "'d"]],
  ["you'd", ['you', "'d"]],
  ["he'd", ['he', "'d"]],
  ["she'd", ['she', "'d"]],
  ["it'd", ['it', "'d"]],
  ["we'd", ['we', "'d"]],
  ["they'd", ['they', "'d"]],
]);

const NEGATIVE_CONTRACTION_BASES = new Map<string, string>([
  ["won't", 'will'],
  ["can't", 'can'],
  ["shan't", 'shall'],
  ["don't", 'do'],
  ["doesn't", 'does'],
  ["didn't", 'did'],
  ["isn't", 'is'],
  ["aren't", 'are'],
  ["wasn't", 'was'],
  ["weren't", 'were'],
  ["haven't", 'have'],
  ["hasn't", 'has'],
  ["hadn't", 'had'],
  ["wouldn't", 'would'],
  ["couldn't", 'could'],
  ["shouldn't", 'should'],
  ["mustn't", 'must'],
  ["mightn't", 'might'],
  ["needn't", 'need'],
  ["ain't", 'be'],
]);

function splitContractionsAndPossessives(rawTokens: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of rawTokens) {
    if ((raw.startsWith('[[') && raw.endsWith(']]')) || raw.length < 3 || (!raw.includes("'") && !raw.includes('’'))) {
      out.push(raw);
      continue;
    }
    const leadQuoteMatch = raw.match(/^(['"“”]+)/);
    const trailQuoteMatch = raw.match(/(['"“”]+)$/);
    const leadQ = leadQuoteMatch ? leadQuoteMatch[1] : '';
    const trailQ = trailQuoteMatch ? trailQuoteMatch[1] : '';
    const core = raw.slice(leadQ.length, raw.length - trailQ.length);
    if (!core) {
      out.push(raw);
      continue;
    }
    const norm = core.replace(/’/g, "'").toLowerCase();
    const negBase = NEGATIVE_CONTRACTION_BASES.get(norm);
    if (negBase) {
      if (leadQ) out.push(leadQ);
      out.push(matchTitleCaseLike(core, negBase), "n't");
      if (trailQ) out.push(trailQ);
      continue;
    }
    const pronSplit = PRONOUN_OR_COPULA_CONTRACTIONS.get(norm);
    if (pronSplit) {
      if (leadQ) out.push(leadQ);
      out.push(matchTitleCaseLike(core, pronSplit[0]), pronSplit[1]);
      if (trailQ) out.push(trailQ);
      continue;
    }
    const possMatch = core.match(/^([\p{L}\p{M}0-9_-]{2,})['’]s$/u);
    if (possMatch) {
      if (leadQ) out.push(leadQ);
      out.push(possMatch[1], "'s");
      if (trailQ) out.push(trailQ);
      continue;
    }
    out.push(raw);
  }
  return out;
}

export function tagSentencePOS(
  sentence: string,
  options?: { lexicon?: YggdrasilLexicalGraph; midSentenceCaps?: ReadonlySet<string> },
): LinguisticToken[] {
  const matchedRaw = sentence.match(/\[\[[^\]]+\]\]|[\p{L}\p{M}0-9_'’-]+|[.,!?;:"“”()]/gu) || [];
  const rawMatches = splitContractionsAndPossessives(matchedRaw);
  const tokens: LinguisticToken[] = [];
  const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();
  const grammar = getClosedClassGrammar(lexicon);

  for (let i = 0; i < rawMatches.length; i++) {
    const raw = rawMatches[i];
    const clean =
      raw === "'s" || raw === "n't" || /^'(?:m|re|ve|ll|d)$/i.test(raw)
        ? raw
        : raw.replace(/^\[\[|\]\]$/g, '').replace(/^['"“”]+|['"“”]+$/g, '');
    if (!clean) continue;

    const lower = clean.toLowerCase();
    const isPunct = /^[.,!?;:"“”()]$/.test(raw);
    const isCap = startsWithCapital(clean);
    const prev = tokens[tokens.length - 1];
    const prevPrev = tokens.length >= 2 ? tokens[tokens.length - 2] : undefined;
    const nextRaw = rawMatches[i + 1] ?? '';
    const prevWasBoundary = !prev || prev.pos === 'PUNCT';

    const lexProfile = !isPunct && !/^\d/.test(clean) ? lexicon.lookupWordProfile(lower, { contextText: sentence }) : null;
    const lexHit = !isPunct && !/^\d/.test(clean) ? lexicon.lookupLemmaAndPos(lower) : null;
    const allSenses = !isPunct && !/^\d/.test(clean) ? lexicon.lookupSynsetsForWord(lower) : [];
    const lexSyn = lexProfile ? lexicon.peekSynset(lexProfile.synsetId) : null;
    const detOrAdjBefore = Boolean(prev && (prev.pos === 'DET' || prev.pos === 'ADJ'));
    const auxBefore = Boolean(
      prev &&
        (prev.pos === 'AUX' ||
          prev.lower === 'to' ||
          ((prev.pos === 'PART' || prev.lower === "n't" || prev.lower === 'not') && prevPrev?.pos === 'AUX') ||
          (prev.pos === 'ADV' && prevPrev?.pos === 'AUX')),
    );
    const hasNounSense = allSenses.some((s) => s.pos === 'NOUN');
    const hasAdjSense = allSenses.some((s) => s.pos === 'ADJ');
    const hasVerbSense = allSenses.some((s) => s.pos === 'VERB');
    const nextTokenLooksProper =
      i === 0 &&
      i + 1 < rawMatches.length &&
      startsWithCapital(rawMatches[i + 1].replace(/^['"“”]+|['"“”]+$/g, ''));
    const isSentenceInitialCommonWord =
      i === 0 &&
      isCap &&
      !nextTokenLooksProper &&
      (STOP_SENTENCE_STARTERS.has(clean) ||
        GENERAL_DISCOURSE_JUNK_WORDS.has(lower) ||
        lexProfile?.pos === 'ADV' ||
        lexHit?.pos === 'ADV' ||
        (lower.endsWith('ly') && lower.length > 4) ||
        (Boolean(options?.midSentenceCaps) &&
          !options!.midSentenceCaps!.has(lower) &&
          /^(?:explain|describe|identify|compare|contrast|summarize|discuss|define|recall|remember)$/.test(lower)));

    const nextClean = nextRaw.replace(/^\[\[|\]\]$/g, '').replace(/^['"“”.,!?;:()]+|['"“”.,!?;:()]+$/g, '').toLowerCase();
    const nextIsDet = Boolean(nextClean && grammar.determiners.has(nextClean));
    const nextIsVerbOrAux = Boolean(
      nextClean &&
      (grammar.auxiliaries.has(nextClean) ||
        lookupVerbLemma(nextClean) ||
        lexicon.lookupSynsetsForWord(nextClean).some((s) => s.pos === 'VERB') ||
        (/(?:ed|ing)$/.test(nextClean) && nextClean.length >= 4 && !lexicon.lookupSynsetsForWord(nextClean).some((s) => s.pos === 'NOUN'))),
    );
    const isUnknownLowerToken =
      !isPunct &&
      !isCap &&
      !/^\d/.test(clean) &&
      !lexProfile &&
      !lexHit &&
      !looksLikeAdjective(lower, lexicon) &&
      !lookupVerbLemma(lower) &&
      !SPEECH_CUE_VERBS.has(lower) &&
      !SCIENCE_PROSE_VERBS.has(lower) &&
      !grammar.determiners.has(lower) &&
      !grammar.pronounsAll.has(lower) &&
      !grammar.auxiliaries.has(lower) &&
      !grammar.prepositions.has(lower) &&
      !grammar.subordinatingConjunctions.has(lower) &&
      !grammar.coordinatingConjunctions.has(lower) &&
      !grammar.negations.has(lower);

    let pos: POSCategory = 'NOUN';

    if (isPunct) {
      pos = 'PUNCT';
    } else if (lower === "n't") {
      pos = 'PART';
    } else if (lower === "'s") {
      pos =
        prev && (prev.pos === 'PRON' || /^(?:it|that|he|she|there|what|who|where|let)$/.test(prev.lower))
          ? 'AUX'
          : 'PART';
    } else if (/^'(?:m|re|ve|ll|d)$/.test(lower)) {
      pos = 'AUX';
    } else if (/^\d+(\.\d+)?$/.test(clean)) {
      pos = 'NUM';
    } else if (raw.startsWith('[[') && raw.endsWith(']]')) {
      pos = 'PROPN';
    } else if (
      isUnknownLowerToken &&
      prev?.pos === 'DET' &&
      (nextIsVerbOrAux ||
        grammar.prepositions.has(nextClean) ||
        grammar.subordinatingConjunctions.has(nextClean) ||
        grammar.coordinatingConjunctions.has(nextClean) ||
        /^[.,!?;:]$/.test(nextRaw) ||
        !nextRaw ||
        prevPrev?.pos === 'VERB' ||
        prevPrev?.pos === 'ADP')
    ) {
      pos = 'NOUN';
    } else if (isUnknownLowerToken && (prev?.pos === 'VERB' || prev?.pos === 'AUX') && nextIsDet) {
      pos = lower.endsWith('ly') && lower.length > 4 ? 'ADV' : 'NOUN';
    } else if (
      (prevWasBoundary && (nextRaw === '!' || nextRaw === ',') && (grammar.interjections.has(lower) || lexProfile?.pos === 'INTJ')) ||
      (lexProfile?.pos === 'INTJ' && !detOrAdjBefore)
    ) {
      pos = 'INTJ';
    } else if (grammar.determiners.has(lower) || (lexProfile?.pos === 'DET' && !isCap)) {
      pos = 'DET';
    } else if (grammar.pronounsAll.has(lower) || (lexProfile?.pos === 'PRON' && !isCap)) {
      pos = 'PRON';
    } else if (grammar.auxiliaries.has(lower)) {
      pos = 'AUX';
    } else if (grammar.prepositions.has(lower) || (lexProfile?.pos === 'ADP' && !detOrAdjBefore && !(isCap && !prevWasBoundary))) {
      pos = 'ADP';
    } else if (
      grammar.subordinatingConjunctions.has(lower) ||
      (lexProfile?.pos === 'CONJ' && lexSyn?.tags.includes('subordinating'))
    ) {
      pos = 'SCONJ';
    } else if (grammar.coordinatingConjunctions.has(lower) || lexProfile?.pos === 'CONJ') {
      pos = 'CCONJ';
    } else if (grammar.negations.has(lower)) {
      pos = 'PART';
    } else if ((lexProfile?.pos === 'ADV' || /^(?:very|really|quite|rather|extremely|somewhat|nearly|almost|always|never|often|sometimes|usually)$/.test(lower)) && !detOrAdjBefore && !(isCap && !prevWasBoundary)) {
      pos = 'ADV';
    } else if (lower.endsWith('ly') && lower.length > 4 && lexProfile?.pos !== 'NOUN' && !detOrAdjBefore) {
      pos = 'ADV';
    } else if (auxBefore && (hasVerbSense || looksLikeVerb(lower, prev, lexicon) || !detOrAdjBefore)) {
      pos = 'VERB';
    } else if (detOrAdjBefore && hasNounSense && (lexProfile?.pos === 'VERB' || lower === 'building')) {
      pos = hasAdjSense && !isCap && !lower.endsWith('ing') ? 'ADJ' : 'NOUN';
    } else if (detOrAdjBefore && lexProfile?.pos === 'VERB' && (hasNounSense || hasAdjSense)) {
      pos = hasAdjSense && !isCap ? 'ADJ' : 'NOUN';
    } else if (
      lexProfile?.pos === 'VERB' &&
      !(isCap && i > 0 && prev && (prev.pos === 'PROPN' || prev.pos === 'DET' || prev.pos === 'ADJ' || prev.pos === 'ADP'))
    ) {
      pos = 'VERB';
    } else if (lexProfile?.pos === 'ADJ' && !isCap) {
      pos = 'ADJ';
    } else if (
      looksLikeVerb(lower, prev, lexicon) &&
      !(isCap && i > 0 && prev && (prev.pos === 'PROPN' || prev.pos === 'DET' || prev.pos === 'ADJ' || prev.pos === 'ADP')) &&
      !detOrAdjBefore &&
      !(
        lexProfile?.pos === 'NOUN' &&
        !lower.endsWith('s') &&
        !lower.endsWith('ed') &&
        !lower.endsWith('ing') &&
        !(
          prev &&
          (prev.pos === 'AUX' ||
            prev.lower === 'to' ||
            prev.pos === 'PRON' ||
            ((prev.pos === 'NOUN' || prev.pos === 'PROPN') && prev.lower.endsWith('s')))
        )
      )
    ) {
      pos = 'VERB';
    } else if (grammar.interjections.has(lower) && (nextRaw === '!' || prevWasBoundary)) {
      pos = 'INTJ';
    } else if (isCap && !isSentenceInitialCommonWord && (i > 0 || !STOP_SENTENCE_STARTERS.has(clean))) {
      pos = 'PROPN';
    } else if (lexProfile?.pos === 'NOUN' || lexHit?.pos === 'NOUN') {
      pos = 'NOUN';
    } else if (looksLikeAdjective(lower, lexicon)) {
      pos = 'ADJ';
    } else if (lexHit) {
      if (lexHit.pos === 'CONJ') {
        pos = grammar.subordinatingConjunctions.has(lower) ? 'SCONJ' : 'CCONJ';
      } else {
        pos = lexHit.pos as POSCategory;
      }
    } else {
      pos = 'NOUN';
    }

    const posSynMatch =
      pos === 'NOUN'
        ? allSenses.find((s) => s.pos === 'NOUN')
        : pos === 'VERB'
          ? allSenses.find((s) => s.pos === 'VERB')
          : pos === 'ADJ'
            ? allSenses.find((s) => s.pos === 'ADJ')
            : undefined;
    const matchedSynset =
      lower === "n't"
        ? lexicon.peekSynset('not.r.01') ?? undefined
        : posSynMatch ?? (lexProfile ? lexicon.peekSynset(lexProfile.synsetId) ?? undefined : undefined);

    const resolvedLemma =
      lower === "n't"
        ? 'not'
        : lower === "'s"
          ? pos === 'AUX'
            ? 'be'
            : "'s"
          : /^'(?:m|re)$/.test(lower)
            ? 'be'
            : lower === "'ve"
              ? 'have'
              : lower === "'ll"
                ? 'will'
                : lower === "'d"
                  ? 'would'
                  : pos === 'VERB'
                    ? matchedSynset?.pos === 'VERB'
                      ? matchedSynset.lemma
                      : lemmatizeVerb(lower, { lexicon })
                    : matchedSynset
                      ? matchedSynset.lemma
                      : lower;

    tokens.push({
      text: clean,
      lower,
      lemma: resolvedLemma,
      pos,
      index: tokens.length,
      isCapitalized: isCap,
      ninePos: toNineWordType(pos),
      ...(matchedSynset
        ? {
          synsetId: matchedSynset.id,
          inferredSig: matchedSynset.sig,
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

export interface CorefCarryState {
  lastMalePerson: string | null;
  lastFemalePerson: string | null;
  lastAnyPerson: string | null;
  lastInanimateEntity: string | null;
  lastPluralEntity: string | null;
}

const FEMALE_GIVEN_HINTS = new Set([
  'mary', 'anne', 'anna', 'jane', 'elizabeth', 'margaret', 'alice', 'clara', 'emma', 'emily',
  'charlotte', 'sarah', 'helen', 'kate', 'catherine', 'eleanor', 'edith', 'grace', 'rose',
  'flora', 'beatrice', 'harriet', 'martha', 'susan', 'lucy', 'sophia', 'victoria', 'ada', 'bea',
  'mercédès', 'mercedes', 'mira', 'freya', 'skuld', 'brynhildr', 'sigrun', 'sigrún', 'rota', 'róta', 'eir',
  'lady', 'queen', 'princess', 'duchess', 'baroness', 'madame', 'mademoiselle', 'mrs', 'ms', 'miss', 'dame', 'sister', 'mother', 'aunt',
]);

const MALE_GIVEN_HINTS = new Set([
  'john', 'henry', 'william', 'george', 'thomas', 'charles', 'edward', 'arthur', 'james', 'robert',
  'richard', 'david', 'peter', 'paul', 'mark', 'luke', 'matthew', 'clement', 'edmond', 'ivan', 'sigmund',
  'lord', 'king', 'prince', 'duke', 'baron', 'sir', 'mr', 'monsieur', 'father', 'brother', 'uncle', 'colonel', 'bren',
]);

function inferPersonGenderHint(candidate: string): 'male' | 'female' | 'unknown' {
  const parts = candidate.toLowerCase().replace(/[.]/g, ' ').split(/\s+/).filter(Boolean);
  for (const part of parts) {
    if (FEMALE_GIVEN_HINTS.has(part)) return 'female';
    if (MALE_GIVEN_HINTS.has(part)) return 'male';
  }
  return 'unknown';
}

export function resolvePronounCoreferences(
  sentences: string[],
  options?: {
    lexicon?: YggdrasilLexicalGraph;
    carryState?: CorefCarryState;
    taggedSentences?: readonly (readonly LinguisticToken[])[];
  },
): Map<number, string> {
  // Maps sentence index -> third-person antecedent only. First/second-person pronouns (I/We/You) NEVER bind to third-person antecedents.
  const resolvedSubjectBySentence = new Map<number, string>();
  const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();
  const state: CorefCarryState = options?.carryState ?? {
    lastMalePerson: null,
    lastFemalePerson: null,
    lastAnyPerson: null,
    lastInanimateEntity: null,
    lastPluralEntity: null,
  };

  for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
    const sent = sentences[sIdx];
    if (isStandaloneHeading(sent) || isFurnitureLine(sent)) continue;
    let animateSetInSentence = false;
    let inanimateSetInSentence = false;
    let pluralSetInSentence = false;
    const leadPronMatch = /^(He|She|It|Its|This|That|They|These|Those)\b/i.exec(sent.trim());

    if (leadPronMatch) {
      const pLow = leadPronMatch[1].toLowerCase();
      if (pLow === 'he') {
        const ant = state.lastMalePerson ?? state.lastAnyPerson;
        if (ant) resolvedSubjectBySentence.set(sIdx, ant);
      } else if (pLow === 'she') {
        const ant = state.lastFemalePerson ?? state.lastAnyPerson;
        if (ant) resolvedSubjectBySentence.set(sIdx, ant);
      } else if (pLow === 'it' || pLow === 'its' || pLow === 'this' || pLow === 'that') {
        if (state.lastInanimateEntity) resolvedSubjectBySentence.set(sIdx, state.lastInanimateEntity);
      } else if (pLow === 'they' || pLow === 'these' || pLow === 'those') {
        if (state.lastPluralEntity) resolvedSubjectBySentence.set(sIdx, state.lastPluralEntity);
      }
    }

    // Track explicit Proper Noun / Character / Entity candidates in this sentence
    const explicitMatch = sent.match(
      /(?<![\p{L}\p{M}])((?:(?:Captain|Lord|Lady|King|Queen|Prince|Princess|Sir|Doctor|Dr|Mr|Mrs|Ms|Miss|Colonel|Inspector|Monsieur|M\.?)\s+)?[\p{Lu}][\p{Ll}\p{M}]{1,}(?:\s+[\p{Lu}][\p{Ll}\p{M}'’]+)*)/u,
    );
    if (explicitMatch) {
      const candidate = explicitMatch[1].trim();
      if (!STOP_SENTENCE_STARTERS.has(candidate)) {
        const lastWord = candidate.split(/\s+/).pop()?.toLowerCase() ?? '';
        const firstWord = candidate.split(/\s+/)[0]?.toLowerCase() ?? '';
        const lexProf = lexicon.lookupWordProfile(lastWord, { contextText: sent });
        const clsSig = classifyEntitySig({ title: candidate, body: sent, lexicon }).sig;
        const isAnim =
          HONORIFIC_PREFIXES.has(firstWord) ||
          ACADEMIC_CIVIL_HONORIFICS.has(firstWord.replace(/\.$/, '')) ||
          ROLE_HEAD_NOUNS.has(lastWord) ||
          lexProf?.isAnimate ||
          ['CHA', 'PER', 'FAU', 'NPC', 'FOE', 'DEI', 'RAC'].includes(clsSig);
        if (isAnim && !isLatinAnatomicalBinomial(candidate)) {
          state.lastAnyPerson = candidate;
          const g = inferPersonGenderHint(candidate);
          if (g === 'male') state.lastMalePerson = candidate;
          else if (g === 'female') state.lastFemalePerson = candidate;
          animateSetInSentence = true;
        } else {
          state.lastInanimateEntity = candidate;
          inanimateSetInSentence = true;
          if (lastWord.endsWith('s') && !lastWord.endsWith('ss')) {
            state.lastPluralEntity = candidate;
            pluralSetInSentence = true;
          }
        }
      }
    }

    // Track salient Yggdrasil-recognized concept nouns (including plurals)
    const toks = options?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent, { lexicon });
    for (let t = 0; t < toks.length; t++) {
      if (toks[t].pos !== 'NOUN' && toks[t].pos !== 'PROPN') continue;
      const prof = lexicon.lookupWordProfile(toks[t].lower, { contextText: sent });
      if (!prof || GENERIC_NON_ENTITY_SINGLE_WORDS.has(prof.lemma)) continue;
      const phrase = toks[t].text;
      if (toks[t].lower.endsWith('s') && !toks[t].lower.endsWith('ss') && !pluralSetInSentence) {
        state.lastPluralEntity = phrase;
        pluralSetInSentence = true;
      }
      if (prof.isAnimate) {
        if (!animateSetInSentence) {
          state.lastAnyPerson = phrase;
          const g = inferPersonGenderHint(phrase);
          if (g === 'male') state.lastMalePerson = phrase;
          else if (g === 'female') state.lastFemalePerson = phrase;
          animateSetInSentence = true;
        }
      } else if (!inanimateSetInSentence) {
        state.lastInanimateEntity = phrase;
        inanimateSetInSentence = true;
      }
    }
  }

  return resolvedSubjectBySentence;
}

// ── 3. Direct Quotation Extraction (textacy.extract.direct_quotations) ───────

const QUOTE_SEGMENT_RE = /[“"]([^"”\n]{4,240})[”"]|(?:^|(?<=[\s([—–-]))[‘']([^'\n]{4,240})[’'](?=$|[\s.,;:!?)\]—–-])/u;

export function extractDirectQuotations(
  text: string,
  options?: { sentences?: string[]; lexicon?: YggdrasilLexicalGraph; taggedSentences?: readonly (readonly LinguisticToken[])[] },
): SagaQuotation[] {
  const sentences = options?.sentences ?? segmentProseSentences(text);
  const corefMap = resolvePronounCoreferences(sentences, {
    lexicon: options?.lexicon,
    taggedSentences: options?.taggedSentences,
  });
  const quotations: SagaQuotation[] = [];

  for (let i = 0; i < sentences.length; i++) {
    const sent = sentences[i];
    const quoteMatch = QUOTE_SEGMENT_RE.exec(sent);
    if (!quoteMatch) continue;

    const quotation = (quoteMatch[1] ?? quoteMatch[2] ?? '').trim();
    if (!quotation) continue;
    const remainder = sent.replace(quoteMatch[0], ' ').trim();

    let speaker = '';
    let cueVerb = 'said';

    // Pattern A: "...," shouted Captain Vaelen / said the Tribal Elder
    const afterSpeakerMatch = remainder.match(
      new RegExp(`\\b(said|says|shouted|shouts|whispered|whispers|asked|replied|muttered|declared|warned|commanded|cried|growled|murmured|called|snapped|demanded|spoke)\\s+(?:the\\s+)?(${uPhrase(2)})`, 'iu'),
    );
    // Pattern B: Tribal Elder: "..." or Captain Vaelen whispered, "..."
    const beforeSpeakerMatch = remainder.match(
      new RegExp(`(${uPhrase(2)})\\s*(?::|\\b(said|says|shouted|shouts|whispered|whispers|asked|replied|muttered|declared|warned|commanded|cried|growled|murmured|called|snapped|demanded|spoke)\\b)`, 'iu'),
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

export function isCoinedLowercaseUnknownNoun(
  word: string,
  lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon(),
): boolean {
  const rawTrimmed = String(word ?? '').trim();
  if (!rawTrimmed || !/^[a-z]/.test(rawTrimmed)) return false;
  const clean = rawTrimmed.toLowerCase();
  if (clean.length < 3 || clean.length > 24) return false;
  if (!/^[a-z][a-z-]*[a-z]$/.test(clean)) return false;
  const closed = getClosedClassGrammar(lexicon);
  if (
    closed.determiners.has(clean) ||
    closed.pronounsAll.has(clean) ||
    closed.auxiliaries.has(clean) ||
    closed.prepositions.has(clean) ||
    closed.subordinatingConjunctions.has(clean) ||
    closed.coordinatingConjunctions.has(clean) ||
    closed.negations.has(clean) ||
    closed.interjections.has(clean)
  ) {
    return false;
  }
  if (GENERIC_NON_ENTITY_SINGLE_WORDS.has(clean) || GENERAL_DISCOURSE_JUNK_WORDS.has(clean)) return false;
  if (clean.endsWith('ly') && clean.length > 4) return false;
  if (lookupVerbLemma(clean) || SPEECH_CUE_VERBS.has(clean)) return false;
  if (lexicon.lookupWordProfile(clean) || lexicon.lookupLemmaAndPos(clean)) return false;
  const baseSyn = lexicon.lookupSynsetsForWord(clean);
  if (baseSyn.some((s) => s.status !== 'tbd' && !s.id.endsWith('.part'))) return false;
  if (clean.length >= 4 && clean.endsWith('s') && !clean.endsWith('ss')) {
    const sing = clean.slice(0, -1);
    if (lexicon.lookupWordProfile(sing) || lexicon.lookupLemmaAndPos(sing)) return false;
  }
  if (clean.length >= 5 && (clean.endsWith('ed') || clean.endsWith('ing'))) {
    const base = lemmatizeVerb(clean, { lexicon });
    if (base !== clean && (lexicon.lookupWordProfile(base) || lexicon.lookupLemmaAndPos(base))) return false;
  }
  return true;
}

function isSalientEntityPhrase(
  phrase: string,
  options?: { allowCoinedUnknownNoun?: boolean; lexicon?: YggdrasilLexicalGraph },
): boolean {
  const clean = cleanEntityPhrase(phrase);
  if (!clean || clean.length < 3 || clean.length > 50) return false;
  if (STOP_SENTENCE_STARTERS.has(clean)) return false;
  if (CREDIT_BOILERPLATE_RE.test(clean) || isFurnitureLine(clean)) return false;
  // Auxiliaries, conjunctions, and prepositions glued onto a name are fragments, not entities.
  if (/^(?:and|or|but|nor|had|have|has|been|being|did|does)\b/i.test(clean)) return false;
  if (/\b(?:and|or|but|nor|had|have|has|been|did|does|to|from|into|with|for)\b/i.test(clean)) return false;
  if (/\s(?:a|an|the)\s/i.test(clean)) return false;
  if (/^\d+$/.test(clean)) return false;

  // Reject comparative, quantified-fragment, and imperative textbook study-prompt lead phrases
  if (/^(?:as|such as|much as|rather than|more than|like|with|about|into|through|during|without|before|after|under|around)\s+/i.test(clean)) {
    return false;
  }
  if (/^(?:describe|identify|explain|compare|contrast|summarize|distinguish|differentiate|predict|calculate|evaluate|illustrate|discuss|define|recall|remember)\s+/i.test(clean)) {
    return false;
  }
  if (/^(?:each|every|several|various|many|most)\s+[a-z]/.test(clean)) {
    return false;
  }
  if (/\s[\p{Ll}]{2,}\s+(?:Explain|Describe|Identify|Compare|Contrast|Summarize|Discuss|Define|Review|Figure|Table|Chapter|Section|However|Although|Because)\b/u.test(clean)) {
    return false;
  }

  const words = clean.split(/\s+/);
  if (words.length === 1 && GENERIC_NON_ENTITY_SINGLE_WORDS.has(words[0].toLowerCase())) return false;
  const closedGrammar = getClosedClassGrammar(options?.lexicon);
  if (isDanglingOrVerbFragment(words, closedGrammar)) return false;

  // Reject phrases whose trailing token is a known conjugated verb, bare finite verb, adverb, preposition, or conjunction
  const lastWord = words[words.length - 1];
  const lastLower = lastWord.toLowerCase();
  const INVALID_TRAILING_WORDS = new Set([
    'as', 'than', 'much', 'more', 'less', 'so', 'too', 'very', 'quite',
    'with', 'for', 'of', 'in', 'on', 'at', 'to', 'by', 'from', 'about',
    'into', 'through', 'after', 'over', 'between', 'out', 'against', 'during',
    'without', 'before', 'under', 'around', 'among', 'and', 'or', 'but', 'nor',
    'include', 'includes', 'involve', 'involves', 'overlie', 'overlies', 'underlie', 'underlies',
    'consist', 'consists', 'comprise', 'comprises', 'contain', 'contains', 'require', 'requires',
    'enable', 'enables', 'allow', 'allows', 'prevent', 'prevents', 'occur', 'occurs',
    'appear', 'appears', 'remain', 'remains', 'provide', 'provides', 'belong', 'belongs',
    'differ', 'differs', 'vary', 'varies', 'exist', 'exists',
  ]);
  if (INVALID_TRAILING_WORDS.has(lastLower)) return false;

  const NOMINAL_BASE_FORM_VERBS = /^(?:transport|exchange|transfer|flow|control|support|process|pump|signal|response|state|action|effect|study|work|charge|wave|force|sound|light|heat|drain|guard|watch|keep|bridge|cross|hall|lock|ring|cast|mark|seal|link|key|pass|turn|move|rise|fall|drop|flow|beat|rest|sleep|sense|feel|smell|taste|touch)$/;
  const isNominalCompoundTail =
    words.length >= 2 &&
    !words[0].endsWith("'s") &&
    !words[0].endsWith('’s') &&
    (startsWithCapital(lastWord) ||
      NOMINAL_BASE_FORM_VERBS.test(lastLower) ||
      CONCRETE_SCIENCE_HEAD_NOUNS.has(lastLower) ||
      LOCATION_HEAD_NOUNS.has(lastLower) ||
      ARTIFACT_HEAD_NOUNS.has(lastLower) ||
      ROLE_HEAD_NOUNS.has(lastLower) ||
      FACTION_HEAD_NOUNS.has(lastLower));
  if (
    !isNominalCompoundTail &&
    (lookupVerbLemma(lastLower) || SPEECH_CUE_VERBS.has(lastLower) || (lastLower.endsWith('ly') && lastLower.length > 4))
  ) {
    return false;
  }
  // Reject [plural noun] + [bare lowercase verb] clause fragments (e.g. "ducts aid", "muscles produce", "fibers slow")
  if (words.length >= 2 && /^[a-z]+$/.test(lastWord)) {
    const prevLower = words[words.length - 2].toLowerCase();
    if (
      /^[a-z]{3,}s$/.test(prevLower) &&
      !/(?:ss|us|is)$/.test(prevLower) &&
      /^(?:aid|help|work|act|move|flow|pass|join|link|lead|cause|grow|stop|start|begin|keep|hold|make|take|give|use|need|lack|show|mean|produce|support|protect|connect|attach|cover|surround|supply|drain|carry|transport|regulate|slow)$/.test(lastLower)
    ) {
      return false;
    }
  }
  // Reject possessive + lowercase abstract noun fragments (e.g. "Umbra's consciousness")
  if (words.length >= 2 && /['’]s$/i.test(words[0]) && /^[a-z]/.test(words[1]) && !ROLE_HEAD_NOUNS.has(lastLower) && !LOCATION_HEAD_NOUNS.has(lastLower) && !ARTIFACT_HEAD_NOUNS.has(lastLower)) {
    return false;
  }
  // Either contains a capitalized word or a known domain head noun
  const hasCap = words.some(w => startsWithCapital(w) && !STOP_SENTENCE_STARTERS.has(w));
  const hasDomainHead =
    ROLE_HEAD_NOUNS.has(lastLower) ||
    LOCATION_HEAD_NOUNS.has(lastLower) ||
    FACTION_HEAD_NOUNS.has(lastLower) ||
    ARTIFACT_HEAD_NOUNS.has(lastLower) ||
    CREATURE_HEAD_NOUNS.has(lastLower) ||
    CONCRETE_SCIENCE_HEAD_NOUNS.has(lastLower);
  const lexHead = (options?.lexicon ?? getDefaultYggdrasilLexicon()).lookupWordProfile(lastLower);
  const hasKnownLexHead = Boolean(lexHead && lexHead.pos === 'NOUN' && !GENERIC_NON_ENTITY_SINGLE_WORDS.has(lastLower));
  const isCoinedUnknown =
    Boolean(options?.allowCoinedUnknownNoun) &&
    words.length === 1 &&
    isCoinedLowercaseUnknownNoun(lastLower, options?.lexicon);
  return hasCap || hasDomainHead || hasKnownLexHead || isCoinedUnknown;
}

const KINSHIP_HEADS = new Set([
  'son', 'daughter', 'father', 'mother', 'wife', 'husband', 'cousin', 'brother', 'sister',
  'uncle', 'aunt', 'nephew', 'niece', 'captain', 'owner', 'pilot', 'supercargo', 'mate',
  'neighbour', 'neighbor', 'betrothed', 'commander', 'shipowner', 'prosecutor', 'magistrate',
]);

function isCopulaComplement(phrase: string): boolean {
  const clean = cleanEntityPhrase(phrase);
  if (!clean || clean.length < 3 || clean.length > 48) return false;
  if (/^(?:of|on|in|at|to|for|with|from|by|into|over|under|after|before|about|and|or)\b/i.test(clean)) return false;
  const words = clean.split(/\s+/);
  if (words.length > 5) return false;
  const last = words[words.length - 1].toLowerCase();
  if (words.length === 1 && GENERIC_NON_ENTITY_SINGLE_WORDS.has(last)) return false;
  if (STOP_SENTENCE_STARTERS.has(clean)) return false;
  return true;
}

export function segmentProseSentencesWithSpans(
  text: string,
  preSegmented?: readonly string[],
): Array<{ text: string; start: number; end: number }> {
  const sentences = preSegmented ? [...preSegmented] : segmentProseSentences(text);
  const located: Array<{ text: string; start: number; end: number }> = [];
  let cursor = 0;
  for (const sentence of sentences) {
    const idx = text.indexOf(sentence, cursor);
    if (idx >= 0) {
      located.push({ text: sentence, start: idx, end: idx + sentence.length });
      cursor = idx + sentence.length;
      continue;
    }
    // Line-wrapped PDF / markdown sentences: match with flexible whitespace between first & last tokens
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const head = words.slice(0, Math.min(4, words.length)).map(esc).join('\\s+');
      const tail = words.length > 4 ? esc(words[words.length - 1]) : '';
      const pat = tail ? `${head}[\\s\\S]{0,650}?${tail}` : head;
      try {
        const re = new RegExp(pat, 'u');
        const sub = text.slice(cursor);
        const m = re.exec(sub);
        if (m) {
          const start = cursor + m.index;
          const end = start + m[0].length;
          located.push({ text: sentence, start, end });
          cursor = end;
          continue;
        }
      } catch {
        // fallback below
      }
    }
    const probe = sentence.slice(0, 28);
    const idx2 = probe.length >= 8 ? text.indexOf(probe, cursor) : -1;
    if (idx2 >= 0) {
      located.push({ text: sentence, start: idx2, end: Math.min(text.length, idx2 + sentence.length) });
      cursor = idx2 + probe.length;
    } else {
      located.push({ text: sentence, start: -1, end: -1 });
    }
  }
  return located;
}

const NON_POSSESSIVE_CONTRACTION_HEADS = new Set([
  'going', 'coming', 'been', 'being', 'having', 'doing', 'saying', 'trying', 'getting',
  'running', 'walking', 'working', 'making', 'taking', 'looking', 'leaving', 'staying',
  'dead', 'alive', 'ready', 'here', 'there', 'gone', 'done', 'not', 'never',
]);

const TRANSPARENT_PARTITIVE_HEADS = new Set([
  'piece', 'part', 'type', 'kind', 'form', 'sort', 'article', 'item', 'suit',
  'set', 'pair', 'member', 'branch', 'class', 'layer', 'strip', 'sheet',
  'plate', 'unit', 'element', 'component', 'section', 'group', 'category',
  'example', 'instance', 'variant', 'species', 'subset', 'collection',
]);

const PASSIVE_PREP_RELATION_MAP: ReadonlyArray<{
  readonly verbs: string;
  readonly preps: string;
  readonly predicate: string;
}> = [
  // Material & Composition
  { verbs: 'made|crafted|forged|built|composed|constructed|formed|carved|woven|cast|molded', preps: 'of|from|out of', predicate: 'made_of' },
  { verbs: 'derived|extracted|synthesized|refined|distilled', preps: 'from', predicate: 'derived_from' },
  { verbs: 'composed|comprised', preps: 'of', predicate: 'composed_of' },
  { verbs: 'equipped|armed|fitted|furnished|loaded', preps: 'with', predicate: 'equipped_with' },
  // Wear, Attachment, Placement, Spatial
  { verbs: 'worn|draped|clasped', preps: 'on|over|upon|around', predicate: 'worn_on' },
  { verbs: 'mounted|strapped|fastened|attached|anchored|bolted|riveted|hinged|connected', preps: 'to|on|onto|upon', predicate: 'attached_to' },
  { verbs: 'located|situated|placed|positioned|stationed|housed|stored|implanted|embedded|found|born|buried', preps: 'in|inside|within|at|on|near|under|beneath', predicate: 'located_in' },
  { verbs: 'adjacent|next', preps: 'to', predicate: 'adjacent_to' },
  // Function, Purpose, Dependency
  { verbs: 'used|designed|intended|built|employed|meant|crafted', preps: 'for', predicate: 'used_for' },
  { verbs: 'used|wielded|operated|worn|carried|employed', preps: 'by', predicate: 'used_by' },
  { verbs: 'needed|required', preps: 'for|by', predicate: 'requires' },
  // Agency, Authorship, Ownership, Causation
  { verbs: 'powered|fueled|driven', preps: 'by', predicate: 'powered_by' },
  { verbs: 'owned|possessed|held', preps: 'by', predicate: 'owned_by' },
  { verbs: 'authored|written|composed', preps: 'by', predicate: 'authored_by' },
  { verbs: 'created|invented|founded|established|built|forged|crafted', preps: 'by', predicate: 'created_by' },
  { verbs: 'commanded|led|governed|ruled|controlled|managed|directed', preps: 'by', predicate: 'controlled_by' },
  { verbs: 'caused|triggered|induced|sparked', preps: 'by', predicate: 'caused_by' },
  { verbs: 'protected|shielded|guarded|defended', preps: 'by', predicate: 'protected_by' },
  { verbs: 'supported|backed|verified|confirmed|cited', preps: 'by', predicate: 'supported_by' },
  { verbs: 'affiliated|allied|associated', preps: 'with', predicate: 'affiliated_with' },
];

function harvestClosedRelationPatterns(
  maskedText: string,
  sentence: string,
  sentenceStart: number,
  addTriple: (t: SagaSVOTriple) => void,
  extraMeta: { inQuote?: boolean; speaker?: string } = {},
): void {
  const loc = (match: RegExpExecArray): { spanStart: number; spanEnd: number } => {
    if (sentenceStart < 0) return { spanStart: -1, spanEnd: -1 };
    return { spanStart: sentenceStart + match.index, spanEnd: sentenceStart + match.index + match[0].length };
  };

  let primarySubject = '';
  const copula = new RegExp(
    `(?<![\\p{L}\\p{M}])(${uPhrase(2)})\\s+(?:is|are|was|were)\\s+(?:not\\s+|never\\s+)?(?:an?|the)\\s+(${uPhrase(3)})`,
    'giu',
  );
  let m: RegExpExecArray | null;
  while ((m = copula.exec(maskedText)) !== null) {
    if (!primarySubject) primarySubject = cleanEntityPhrase(m[1]);
    const trimmedRaw = m[2]
      .replace(/\s+(?:worn|made|crafted|forged|built|composed|constructed|located|situated|implanted|placed|used|designed|intended|powered|fueled|owned|authored|created|founded|commanded|that|which|who|where|when)\b.*$/i, '')
      .trim();
    const ofMatch = /^([a-zA-Z]+)\s+of\s+(?:(?:an?|the)\s+)?(.+)$/i.exec(trimmedRaw);
    const negated = /\b(?:not|never)\b/i.test(m[0]);
    if (ofMatch && TRANSPARENT_PARTITIVE_HEADS.has(ofMatch[1].toLowerCase())) {
      const partHead = ofMatch[1].toLowerCase();
      const tail = ofMatch[2].replace(/\s+(?:in|to|for|with|by|from|on|at)\s+.+$/i, '').trim();
      const relPred = partHead === 'part' || partHead === 'component' || partHead === 'element'
        ? 'part_of'
        : partHead === 'member' || partHead === 'branch'
          ? 'member_of'
          : 'is_a';
      if (tail) {
        addTriple({
          subject: m[1],
          verb: relPred,
          verbLemma: relPred,
          predicate: relPred,
          object: tail,
          negated,
          passive: false,
          sentence,
          confidence: 0.9,
          status: 'provisional',
          ...extraMeta,
          ...loc(m),
        });
      }
    } else {
      const rawHead = trimmedRaw.replace(/\s+(?:of|in|to|for|with|by|from|on|at)\s+.+$/i, '').trim();
      if (rawHead && !TRANSPARENT_PARTITIVE_HEADS.has(rawHead.toLowerCase())) {
        addTriple({
          subject: m[1],
          verb: negated ? 'is_not' : 'is',
          verbLemma: 'is',
          predicate: 'is_a',
          object: rawHead,
          negated,
          passive: false,
          sentence,
          confidence: 0.9,
          status: 'provisional',
          ...extraMeta,
          ...loc(m),
        });
      }
    }
  }

  // Fallback primary subject from leading clause if copula didn't match (e.g. "A breastplate worn on the chest...")
  if (!primarySubject) {
    const leadMatch = new RegExp(`^\\s*(?:(?:the|an?|this|that|each|every)\\s+)?(${uPhrase(2)})\\b`, 'iu').exec(maskedText);
    if (leadMatch) primarySubject = cleanEntityPhrase(leadMatch[1]);
  }

  // Passive & participial prepositional relation patterns (supports both explicit subject and primarySubject inheritance)
  for (const spec of PASSIVE_PREP_RELATION_MAP) {
    const relRe = new RegExp(
      `(?:(?<![\\p{L}\\p{M}])(${uPhrase(2)})\\s+(?:is|are|was|were)\\s+|,\\s*|\\b(?:that|which)\\s+(?:is|are|was|were)\\s+|\\s+)(?:${spec.verbs})\\s+(?:${spec.preps})\\s+(?:the\\s+|a\\s+|an\\s+|its\\s+|their\\s+)?(${uPhrase(2)})`,
      'giu',
    );
    while ((m = relRe.exec(maskedText)) !== null) {
      const subj = (m[1] && cleanEntityPhrase(m[1])) || primarySubject;
      const obj = cleanEntityPhrase(m[2] ?? '').replace(/\s+(?:that|which|who|where|when|and|or)\b.*$/i, '').trim();
      if (!subj || !obj || subj.toLowerCase() === obj.toLowerCase()) continue;
      addTriple({
        subject: subj,
        verb: spec.predicate,
        verbLemma: spec.predicate,
        predicate: spec.predicate,
        object: obj,
        negated: false,
        passive: true,
        sentence,
        confidence: 0.87,
        status: 'provisional',
        ...extraMeta,
        ...loc(m),
      });
    }
  }

  // Relative clause active verbs attached to primarySubject: "... that protects the wearer" / ", which powers the engine"
  if (primarySubject) {
    const relClauseRe = new RegExp(
      `(?:,\\s*|\\s+)(?:that|which)\\s+(protects|shields|guards|defends|covers|contains|includes|requires|needs|powers|fuels|causes|prevents|enables|triggers|blocks|repairs|heals|damages|attacks|produces|consumes|transforms|converts|stores|supports|contradicts|refutes|cites|defines|represents|symbolizes|measures|predicts|precedes|follows|inhabits|borders|spans|leads|rules|governs|serves|employs|secretes|innervates|catalyzes|inhibits|activates|synthesizes|filters|drains|binds|transports|stimulates|regulates|contracts|pumps|absorbs|metabolizes|transmits|connects|surrounds|lines|divides)\\s+(?:the\\s+|a\\s+|an\\s+|its\\s+|their\\s+)?(${uPhrase(2)})`,
      'giu',
    );
    while ((m = relClauseRe.exec(maskedText)) !== null) {
      const verb = m[1].toLowerCase();
      const lemma = lookupVerbLemma(verb) || lemmatizeVerb(verb);
      const obj = cleanEntityPhrase(m[2] ?? '').replace(/\s+(?:that|which|who|where|when|and|or)\b.*$/i, '').trim();
      if (!obj || primarySubject.toLowerCase() === obj.toLowerCase()) continue;
      addTriple({
        subject: primarySubject,
        verb,
        verbLemma: lemma,
        predicate: lemma,
        object: obj,
        negated: false,
        passive: false,
        sentence,
        confidence: 0.85,
        status: 'provisional',
        ...extraMeta,
        ...loc(m),
      });
    }
  }

  const possessive = new RegExp(
    `(?<![\\p{L}\\p{M}])(${uPhrase(2)})['’]s\\s+(${uPhrase(2)})`,
    'gu',
  );
  while ((m = possessive.exec(maskedText)) !== null) {
    const owned = cleanEntityPhrase(m[2]);
    const firstOwned = owned.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (NON_POSSESSIVE_CONTRACTION_HEADS.has(firstOwned) || lookupVerbLemma(firstOwned)) continue;
    const head = owned.split(/\s+/).pop()?.toLowerCase() ?? '';
    const predicate = KINSHIP_HEADS.has(head) ? `${head}_of` : 'has';
    const subject = KINSHIP_HEADS.has(head) ? owned : m[1];
    const object = KINSHIP_HEADS.has(head) ? m[1] : owned;
    addTriple({
      subject,
      verb: predicate,
      verbLemma: predicate,
      predicate,
      object,
      negated: false,
      passive: false,
      sentence,
      confidence: 0.86,
      status: 'provisional',
      ...extraMeta,
      ...loc(m),
    });
  }

  const narrative = new RegExp(
    `(?<![\\p{L}\\p{M}])(${uPhrase(2)})\\s+(owned|owns|loved|loves|married|betrayed|commanded|commands|sailed|arrested|hired|met|embraced|gave|left|reached|brought|wrote|told|poisoned|murdered|killed|visited|watched|followed|follows|questioned|suspected|suspects|shields|guards|defends|covers|wears|wore|equips|carries|holds|contains|includes|requires|needs|powers|fuels|causes|prevents|enables|triggers|blocks|repairs|heals|damages|attacks|produces|consumes|transforms|converts|stores|supports|contradicts|refutes|cites|defines|represents|symbolizes|measures|predicts|precedes|inhabits|borders|spans|leads|rules|governs|serves|employs|mentors|opposes|allies|secretes|innervates|catalyzes|inhibits|activates|synthesizes|filters|drains|binds|transports|stimulates|regulates|contracts|pumps|absorbs|metabolizes|transmits|connects|surrounds|protects|lines|divides)\\s+(?:to\\s+|from\\s+|in\\s+|into\\s+|on\\s+|at\\s+|with\\s+|for\\s+)?(?:the\\s+|a\\s+|an\\s+)?(${uPhrase(3)})`,
    'giu',
  );
  while ((m = narrative.exec(maskedText)) !== null) {
    const verb = m[2].toLowerCase();
    const lemma = lookupVerbLemma(verb) || lemmatizeVerb(verb);
    addTriple({
      subject: m[1],
      verb,
      verbLemma: lemma,
      predicate: lemma,
      object: m[3],
      negated: false,
      passive: false,
      sentence,
      confidence: 0.86,
      status: 'provisional',
      ...extraMeta,
      ...loc(m),
    });
  }
}

const TEMPORAL_ADVERB_TAIL_WORDS = new Set(['yesterday', 'today', 'tonight', 'tomorrow', 'later', 'soon', 'now', 'always', 'never', 'here', 'there']);
const MULTI_WORD_PREPS = new Set(['out of', 'next to', 'according to', 'because of', 'instead of', 'inside of', 'outside of']);

function maskQuotesPreservingOffsets(sentence: string): {
  masked: string;
  quotes: Array<{ inner: string; innerStart: number }>;
} {
  const quotes: Array<{ inner: string; innerStart: number }> = [];
  const chars = sentence.split('');
  const globalQuoteRe = /[“"]([^"”\n]{4,240})[”"]|(?:^|(?<=[\s([—–-]))[‘']([^'\n]{4,240})[’'](?=$|[\s.,;:!?)\]—–-])/gu;
  let m: RegExpExecArray | null;
  while ((m = globalQuoteRe.exec(sentence)) !== null) {
    const inner = m[1] ?? m[2] ?? '';
    const quoteIdx = m.index + m[0].indexOf(inner);
    if (inner.trim()) {
      quotes.push({ inner, innerStart: quoteIdx });
    }
    for (let k = m.index; k < m.index + m[0].length; k += 1) {
      chars[k] = ' ';
    }
  }
  return { masked: chars.join(''), quotes };
}

export function extractSubjectVerbObjectTriples(
  text: string,
  options: {
    spanOffset?: number;
    sourceDoc?: string;
    observedSpellings?: string[];
    lexicon?: YggdrasilLexicalGraph;
    spannedSentences?: Array<{ text: string; start: number; end: number }>;
    taggedSentences?: readonly (readonly LinguisticToken[])[];
    midSentenceCaps?: ReadonlySet<string>;
    carryState?: CorefCarryState;
    narratorLabel?: string;
    quotations?: readonly SagaQuotation[];
  } = {},
): SagaSVOTriple[] {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const grammar = getClosedClassGrammar(lexicon);
  const spanned = options.spannedSentences ?? segmentProseSentencesWithSpans(text);
  const sentences = spanned.map((s) => s.text);
  const corefMap = resolvePronounCoreferences(sentences, {
    lexicon,
    carryState: options.carryState,
    taggedSentences: options.taggedSentences,
  });
  const quoteSpeakerBySentence = new Map<string, string>();
  for (const q of options.quotations ?? []) {
    if (q.sentence && q.speaker) quoteSpeakerBySentence.set(q.sentence, q.speaker);
  }
  const triples: SagaSVOTriple[] = [];
  const seenKeys = new Set<string>();
  const offset = options.spanOffset ?? 0;

  const addTriple = (t: SagaSVOTriple, allowConcreteNouns = false) => {
    const subj = cleanEntityPhrase(t.subject);
    const obj = cleanEntityPhrase(t.object);
    if (!subj || !obj) return;
    if (foldEntityName(subj) === foldEntityName(obj)) {
      if (subj !== obj && options.observedSpellings) {
        options.observedSpellings.push(subj, obj);
      }
      return;
    }
    const isClosedRelation =
      t.confidence >= 0.85 &&
      (t.passive || t.predicate === 'is_a' || t.predicate.includes('_') || t.confidence === 0.85);
    const concreteOk = (phrase: string): boolean => {
      if (!allowConcreteNouns) return false;
      const low = phrase.toLowerCase();
      return (
        phrase.length >= 3 &&
        phrase.length <= 50 &&
        !STOP_SENTENCE_STARTERS.has(phrase) &&
        !GENERAL_DISCOURSE_JUNK_WORDS.has(low) &&
        !isFurnitureLine(phrase) &&
        !CREDIT_BOILERPLATE_RE.test(phrase)
      );
    };
    const subjectOk = isSalientEntityPhrase(subj, { lexicon }) || concreteOk(subj) || (isClosedRelation && isCopulaComplement(subj));
    const objectOk =
      isSalientEntityPhrase(obj, { lexicon }) ||
      concreteOk(obj) ||
      KINSHIP_HEADS.has(obj.toLowerCase()) ||
      ((t.predicate === 'is_a' || isClosedRelation) && isCopulaComplement(obj));
    if (!subjectOk || !objectOk) return;

    const key = `${foldEntityName(subj)}>>${t.predicate}>>${foldEntityName(obj)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const start = t.spanStart >= 0 ? t.spanStart + offset : -1;
    const end = t.spanEnd >= 0 ? t.spanEnd + offset : -1;
    triples.push({
      ...t,
      subject: subj,
      object: obj,
      spanStart: start,
      spanEnd: end,
      status: t.status ?? 'provisional',
      ...(options.sourceDoc ? { sourceDoc: options.sourceDoc } : {}),
    });
  };

  const extractFromClause = (
    clauseText: string,
    fullSentence: string,
    clauseBaseStart: number,
    clauseSpanEnd: number,
    sIdx: number,
    inQuote: boolean,
    speaker: string | undefined,
    preTagged?: readonly LinguisticToken[],
  ) => {
    const namePhrase = uPhrase(3);
    const passiveRegex = new RegExp(
      `(?<![\\p{L}\\p{M}])((?:(?:The|the)\\s+)?(?:\\[\\[[^\\]]+\\]\\]|${namePhrase}))\\s+(?:is|are|was|were|been)\\s+(not\\s+|never\\s+)?([a-z]{4,18}ed|guarded|held|led|built|forged|slain|bound|hidden|stolen)\\s+by\\s+((?:(?:the|The)\\s+)?(?:\\[\\[[^\\]]+\\]\\]|${namePhrase}))`,
      'gu',
    );
    let pMatch: RegExpExecArray | null;
    while ((pMatch = passiveRegex.exec(clauseText)) !== null) {
      const rawObj = pMatch[1];
      const negated = Boolean(pMatch[2]);
      const rawVerb = pMatch[3].toLowerCase();
      const rawSubj = pMatch[4];
      const lemma = lemmatizeVerb(rawVerb, { lexicon });

      addTriple({
        subject: rawSubj,
        verb: rawVerb,
        verbLemma: lemma,
        predicate: negated ? `not_${lemma}` : lemma,
        object: rawObj,
        negated,
        passive: true,
        sentence: fullSentence,
        confidence: 0.92,
        spanStart: clauseBaseStart,
        spanEnd: clauseSpanEnd,
        status: 'provisional',
        ...(inQuote ? { inQuote: true, ...(speaker ? { speaker } : {}) } : {}),
      });
    }

    const roleOfRegex = new RegExp(
      `(?<![\\p{L}\\p{M}])(\\[\\[[^\\]]+\\]\\]|${uPhrase(2)})(?:,\\s+|\\s+(?:is|was)\\s+)(?:the|a|an)\\s+([\\p{L}\\p{M} ]{3,32}?)\\s+of\\s+(?:the\\s+)?(\\[\\[[^\\]]+\\]\\]|${uPhrase(3)})`,
      'gu',
    );
    let rMatch: RegExpExecArray | null;
    while ((rMatch = roleOfRegex.exec(clauseText)) !== null) {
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
        sentence: fullSentence,
        confidence: 0.94,
        spanStart: clauseBaseStart >= 0 ? clauseBaseStart + rMatch.index : -1,
        spanEnd: clauseBaseStart >= 0 ? clauseBaseStart + rMatch.index + rMatch[0].length : -1,
        status: 'provisional',
        ...(inQuote ? { inQuote: true, ...(speaker ? { speaker } : {}) } : {}),
      });
    }

    const tokens = preTagged ?? tagSentencePOS(clauseText, { lexicon, midSentenceCaps: options.midSentenceCaps });
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.pos !== 'VERB' || SPEECH_CUE_VERBS.has(tok.lower)) continue;

      let subjEnd = i - 1;
      let negated = false;
      while (
        subjEnd >= 0 &&
        (tokens[subjEnd].pos === 'AUX' ||
          tokens[subjEnd].pos === 'ADV' ||
          (tokens[subjEnd].pos === 'PART' && (tokens[subjEnd].lower === 'not' || tokens[subjEnd].lower === "n't" || tokens[subjEnd].lower === 'never')) ||
          tokens[subjEnd].lower === 'who' ||
          tokens[subjEnd].lower === 'which' ||
          tokens[subjEnd].lower === 'that')
      ) {
        if (tokens[subjEnd].pos === 'PART') negated = true;
        subjEnd--;
      }

      // Skip parenthetical / appositive comma-wrapped relative clause ("Henry, who owned the pistol, shot Clement")
      if (subjEnd >= 2 && tokens[subjEnd].text === ',') {
        let scanLeft = subjEnd - 1;
        while (scanLeft > 0 && tokens[scanLeft].text !== ',') scanLeft -= 1;
        if (tokens[scanLeft]?.text === ',' && scanLeft > 0) {
          const innerSlice = tokens.slice(scanLeft + 1, subjEnd);
          if (innerSlice.some((t) => t.lower === 'who' || t.lower === 'which' || t.pos === 'VERB' || t.pos === 'DET')) {
            subjEnd = scanLeft - 1;
          }
        }
      }

      if (subjEnd < 0) continue;

      let subjectText = '';
      const subjLower = tokens[subjEnd].lower;
      if (subjLower === 'i' || subjLower === 'we' || subjLower === 'you') {
        if (subjLower === 'i') {
          subjectText = inQuote && speaker ? speaker : (options.narratorLabel ?? 'Narrator');
        } else {
          subjectText = '';
        }
      } else if (
        (tokens[subjEnd].pos === 'PRON' && grammar.pronounsSubject.has(subjLower)) ||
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
            tokens[subjStart - 1].pos === 'DET' ||
            ((tokens[subjStart - 1].lower === 'of' || tokens[subjStart - 1].lower === 'in') &&
              subjStart >= 2 &&
              (tokens[subjStart - 2].pos === 'PROPN' || tokens[subjStart - 2].pos === 'NOUN')))
        ) {
          subjStart--;
        }
        // If subject contains an interior PP modifier like "The valve in the vein", prefer the full phrase if salient, else head noun
        const fullSubj = tokens.slice(subjStart, subjEnd + 1).map((t) => t.text).join(' ');
        if (isSalientEntityPhrase(fullSubj, { lexicon })) {
          subjectText = fullSubj;
        } else {
          let headStart = subjEnd;
          while (
            headStart > subjStart &&
            (tokens[headStart - 1].pos === 'PROPN' || tokens[headStart - 1].pos === 'NOUN' || tokens[headStart - 1].pos === 'ADJ' || tokens[headStart - 1].pos === 'DET')
          ) {
            headStart--;
          }
          subjectText = tokens.slice(headStart, subjEnd + 1).map((t) => t.text).join(' ');
        }
      }

      if (!subjectText) continue;

      let objStart = i + 1;
      let prep = '';
      if (objStart + 1 < tokens.length && tokens[objStart].pos === 'ADP' && tokens[objStart + 1].pos === 'ADP') {
        const twoPrep = `${tokens[objStart].lower} ${tokens[objStart + 1].lower}`;
        if (MULTI_WORD_PREPS.has(twoPrep)) {
          prep = twoPrep.replace(' ', '_');
          objStart += 2;
        }
      }
      if (!prep && objStart < tokens.length && tokens[objStart].pos === 'ADP') {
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
          (tokens[objEnd].lower === "'s" &&
            tokens[objEnd].pos === 'PART' &&
            objEnd + 1 < tokens.length &&
            (tokens[objEnd + 1].pos === 'NOUN' || tokens[objEnd + 1].pos === 'ADJ' || tokens[objEnd + 1].pos === 'PROPN')) ||
          (tokens[objEnd].lower === 'of' && objEnd + 1 < tokens.length && (tokens[objEnd + 1].isCapitalized || tokens[objEnd + 1].pos === 'DET')))
      ) {
        if (TEMPORAL_ADVERB_TAIL_WORDS.has(tokens[objEnd].lower) && !tokens[objEnd].isCapitalized) break;
        objEnd++;
      }
      while (objEnd > objStart && TEMPORAL_ADVERB_TAIL_WORDS.has(tokens[objEnd - 1].lower) && !tokens[objEnd - 1].isCapitalized) {
        objEnd--;
      }

      if (objEnd > objStart) {
        const objectText = tokens
          .slice(objStart, objEnd)
          .map((t, idx) => (t.text === "'s" && idx > 0 ? t.text : idx === 0 ? t.text : ` ${t.text}`))
          .join('')
          .trim();

        const baseLemma = lookupVerbLemma(tok.lower) || tok.lemma;
        const predicate = prep && !['the', 'a'].includes(prep) && !baseLemma.includes('_')
          ? `${baseLemma}_${prep}`
          : baseLemma;

        const subjDetHeaded =
          tokens[subjEnd]?.pos === 'PROPN' ||
          (subjEnd >= 1 && tokens[subjEnd - 1]?.pos === 'DET' && tokens[subjEnd]?.pos === 'NOUN');
        const objDetHeaded =
          tokens[objStart]?.pos === 'PROPN' ||
          (objStart > 0 && tokens[objStart - 1]?.pos === 'DET');
        addTriple({
          subject: subjectText,
          verb: tok.text,
          verbLemma: baseLemma,
          predicate: negated ? `not_${predicate}` : predicate,
          object: objectText,
          negated,
          passive: false,
          sentence: fullSentence,
          confidence: 0.88,
          spanStart: clauseBaseStart,
          spanEnd: clauseSpanEnd,
          status: 'provisional',
          ...(inQuote ? { inQuote: true, ...(speaker ? { speaker } : {}) } : {}),
        }, subjDetHeaded && objDetHeaded);
        if (objEnd < tokens.length && tokens[objEnd].lower === 'and') {
          let scan = objEnd + 1;
          while (scan < tokens.length && tokens[scan].pos === 'DET') scan += 1;
          const start2 = scan;
          while (
            scan < tokens.length &&
            (tokens[scan].pos === 'PROPN' || tokens[scan].pos === 'NOUN' || tokens[scan].pos === 'ADJ')
          ) {
            if (TEMPORAL_ADVERB_TAIL_WORDS.has(tokens[scan].lower) && !tokens[scan].isCapitalized) break;
            scan += 1;
          }
          if (scan > start2) {
            addTriple({
              subject: subjectText,
              verb: tok.text,
              verbLemma: baseLemma,
              predicate: negated ? `not_${predicate}` : predicate,
              object: tokens.slice(start2, scan).map((t) => t.text).join(' '),
              negated,
              passive: false,
              sentence: fullSentence,
              confidence: 0.84,
              spanStart: clauseBaseStart,
              spanEnd: clauseSpanEnd,
              status: 'provisional',
              ...(inQuote ? { inQuote: true, ...(speaker ? { speaker } : {}) } : {}),
            });
          }
        }
      }
    }

    harvestClosedRelationPatterns(
      clauseText,
      fullSentence,
      clauseBaseStart,
      addTriple,
      inQuote ? { inQuote: true, ...(speaker ? { speaker } : {}) } : {},
    );
  };

  for (let sIdx = 0; sIdx < spanned.length; sIdx++) {
    const sentence = spanned[sIdx].text;
    const sentenceStart = spanned[sIdx].start;
    const sentenceEnd = spanned[sIdx].end;
    if (isStandaloneHeading(sentence) || isFurnitureLine(sentence)) continue;

    const { masked, quotes } = maskQuotesPreservingOffsets(sentence);
    if (masked.trim()) {
      const outerTokens = quotes.length === 0 ? options.taggedSentences?.[sIdx] : undefined;
      extractFromClause(masked, sentence, sentenceStart, sentenceEnd, sIdx, false, undefined, outerTokens);
    }
    const speaker = quoteSpeakerBySentence.get(sentence);
    for (const q of quotes) {
      const qStart = sentenceStart >= 0 ? sentenceStart + q.innerStart : -1;
      const qEnd = qStart >= 0 ? qStart + q.inner.length : -1;
      extractFromClause(q.inner, sentence, qStart, qEnd, sIdx, true, speaker);
    }
  }

  return triples;
}

// ── 5. Noun Chunk Extraction (textacy.extract.noun_chunks) ───────────────────

function isSpuriousYggdrasilMatch(
  phrase: string,
  resolvedSig: string,
  evidence = '',
  domainPack?: DomainPackId,
): boolean {
  if (!resolvedSig) return false;
  if (domainPack === 'science' && SCIENCE_CATEGORY_SCHEMA.suppressedAutoSigs.includes(resolvedSig)) {
    return true;
  }
  if (resolvedSig === 'FAU' || resolvedSig === 'FLO' || resolvedSig === 'RAC') {
    if (
      /\b[A-Z]{2,}\b/.test(phrase) ||
      /\b(?:scans?|imaging|tomography|radiography|assay|tissue|tissues|cell|cells|membrane|sounds?|valves?)\b/i.test(
        phrase,
      )
    ) {
      return true;
    }
  }
  if (resolvedSig === 'VEH') {
    if (
      /\b(?:active|passive|membrane|cellular|vesicular|axonal|electron|ion|ions|proton|coupled|facilitated|secondary)\b/i.test(
        phrase,
      ) ||
      /\b(?:ions?|cells?|membranes?|atp|gradient|diffusion|osmosis|protein|channel|pump)\b/i.test(evidence)
    ) {
      return true;
    }
  }
  return false;
}

const TEMPORAL_NOUN_SKIP = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'morning', 'afternoon', 'evening',
  'night', 'midnight', 'noon', 'dawn', 'dusk', 'spring', 'summer', 'autumn', 'fall', 'winter',
  'today', 'yesterday', 'tomorrow', 'century', 'decade', 'year', 'month', 'week', 'day', 'hour',
]);

export function inferNounChunkSig(
  chunkText: string,
  headLower: string,
  prepBefore?: string,
  options?: { domainPack?: DomainPackId; lexicon?: YggdrasilLexicalGraph },
): string {
  const words = chunkText.split(/\s+/);
  const firstLower = words[0]?.toLowerCase() || '';
  const domainPack = options?.domainPack;
  const lexicon = options?.lexicon ?? (domainPack === 'blank' ? undefined : getDefaultYggdrasilLexicon());

  if (domainPack === 'blank') {
    if (looksLikeIngestPerson(chunkText, { domainPack, lexicon })) return 'PER';
    return 'CPT';
  }

  if (domainPack === 'science') {
    if (looksLikeIngestPerson(chunkText, { domainPack, lexicon })) return 'PER';
    const classified = classifyEntitySig({
      title: chunkText,
      body: chunkText,
      domainPack: 'science',
      lexicalConceptMode: true,
      ...(lexicon ? { lexicon } : {}),
    });
    return classified.sig || 'CPT';
  }

  const lexTaxon = lexicon?.resolveInheritedSigAndTags(chunkText, { contextText: chunkText });
  if (
    lexTaxon &&
    lexTaxon.sig &&
    lexTaxon.sig !== 'CPT' &&
    !isSpuriousYggdrasilMatch(chunkText, lexTaxon.sig, chunkText, domainPack)
  ) {
    return lexTaxon.sig;
  }

  if (
    (HONORIFIC_PREFIXES.has(firstLower) && !NON_PERSON_SCIENTIFIC_WORDS.has(headLower) && !CONCEPT_NAME_WORDS.has(headLower)) ||
    ROLE_HEAD_NOUNS.has(headLower)
  ) {
    return 'CHA';
  }
  if (FACTION_HEAD_NOUNS.has(headLower) || /\b(?:order|clan|synod|guild|council|house|ministry|legion)\b/i.test(chunkText)) return 'FAC';
  if (LOCATION_HEAD_NOUNS.has(headLower) && !looksLikeIngestPerson(chunkText, { domainPack, lexicon })) return 'LOC';
  if (ARTIFACT_HEAD_NOUNS.has(headLower)) return 'ITM';
  if (CREATURE_HEAD_NOUNS.has(headLower)) return 'BEI';

  if (prepBefore && ['in', 'at', 'inside', 'into', 'across', 'through', 'towards', 'near', 'beneath'].includes(prepBefore)) {
    if (/^[A-Z]/.test(words[0]) && !TEMPORAL_NOUN_SKIP.has(headLower) && !looksLikeIngestPerson(chunkText, { domainPack, lexicon })) {
      return 'LOC';
    }
  }
  if (prepBefore && ['with', 'using', 'wielding'].includes(prepBefore)) {
    if (!looksLikeIngestPerson(chunkText, { domainPack, lexicon })) return 'ITM';
  }

  const classified = classifyEntitySig({
    title: chunkText,
    body: chunkText,
    ...(domainPack ? { domainPack } : {}),
    ...(lexicon ? { lexicon } : {}),
  });
  return classified.sig || 'CPT';
}

export function extractNounChunks(
  text: string,
  options?: {
    domainPack?: DomainPackId;
    lexicon?: YggdrasilLexicalGraph;
    sentences?: readonly string[];
    taggedSentences?: readonly (readonly LinguisticToken[])[];
  },
): SagaNounChunk[] {
  const sentences = options?.sentences ?? segmentProseSentences(text);
  const chunkMap = new Map<string, SagaNounChunk>();

  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sent = sentences[sIdx];
    if (isFurnitureLine(sent) || isStandaloneHeading(sent)) continue;
    const tokens = options?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent, { lexicon: options?.lexicon });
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

          if (isSalientEntityPhrase(phraseText, { lexicon: options?.lexicon })) {
            const key = phraseText.toLowerCase();
            const existing = chunkMap.get(key);
            if (existing) {
              existing.count++;
            } else {
              const role: SagaNounChunk['grammaticalRole'] = prepBefore
                ? 'prepositional'
                : verbBefore
                  ? 'object'
                  : 'subject';
              chunkMap.set(key, {
                text: phraseText,
                head: headTok.text,
                determiner,
                modifiers,
                inferredSig: inferNounChunkSig(phraseText, headTok.lower, prepBefore, options),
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

export function extractKeyterms(
  text: string,
  topN = 12,
  precomputed?: { chunks?: SagaNounChunk[]; totalWords?: number },
): SagaKeyterm[] {
  const chunks = precomputed?.chunks ?? extractNounChunks(text);
  const totalWords = Math.max(1, precomputed?.totalWords ?? text.split(/\s+/).length);

  const scored: SagaKeyterm[] = chunks.map((chunk, idx) => {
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

export function extractPrepositionalPhrases(
  text: string,
  precomputed?: { sentences?: readonly string[]; taggedSentences?: readonly (readonly LinguisticToken[])[] },
): SagaPrepositionalPhrase[] {
  const sentences = precomputed?.sentences ?? segmentProseSentences(text);
  const out: SagaPrepositionalPhrase[] = [];
  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sent = sentences[sIdx];
    const tokens = precomputed?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent);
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
      const semanticRole: SagaPrepositionalPhrase['semanticRole'] =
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

export function extractClauseRelations(
  text: string,
  precomputed?: { sentences?: readonly string[]; taggedSentences?: readonly (readonly LinguisticToken[])[] },
): SagaClauseRelation[] {
  const sentences = precomputed?.sentences ?? segmentProseSentences(text);
  const out: SagaClauseRelation[] = [];
  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sent = sentences[sIdx];
    const tokens = precomputed?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent);
    if (tokens.length >= 4 && tokens[0].pos === 'SCONJ') {
      const commaIdx = tokens.findIndex((t, idx) => idx >= 2 && idx < tokens.length - 1 && t.text === ',');
      if (commaIdx >= 2) {
        const leftText = tokens
          .slice(1, commaIdx)
          .filter((t) => t.pos !== 'PUNCT')
          .map((t) => t.text)
          .join(' ')
          .trim();
        const rightText = tokens
          .slice(commaIdx + 1)
          .filter((t) => t.pos !== 'PUNCT')
          .map((t) => t.text)
          .join(' ')
          .trim();
        if (leftText.length >= 4 && rightText.length >= 4) {
          const c = tokens[0].lower;
          const relationType: SagaClauseRelation['relationType'] =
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
    }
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
      const relationType: SagaClauseRelation['relationType'] =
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

export function extractAdverbialModifiers(
  text: string,
  precomputed?: { sentences?: readonly string[]; taggedSentences?: readonly (readonly LinguisticToken[])[] },
): SagaAdverbialModifier[] {
  const sentences = precomputed?.sentences ?? segmentProseSentences(text);
  const out: SagaAdverbialModifier[] = [];
  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sent = sentences[sIdx];
    const tokens = precomputed?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent);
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

export function extractInterjections(
  text: string,
  precomputed?: { sentences?: readonly string[]; taggedSentences?: readonly (readonly LinguisticToken[])[]; lexicon?: YggdrasilLexicalGraph },
): SagaInterjection[] {
  const sentences = precomputed?.sentences ?? segmentProseSentences(text);
  const lexicon = precomputed?.lexicon ?? getDefaultYggdrasilLexicon();
  const out: SagaInterjection[] = [];
  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sent = sentences[sIdx];
    const tokens = precomputed?.taggedSentences?.[sIdx] ?? tagSentencePOS(sent, { lexicon });
    for (const tok of tokens) {
      if (tok.pos !== 'INTJ') continue;
      const syn = tok.synsetId ? lexicon.peekSynset(tok.synsetId) : lexicon.disambiguateWordSense(tok.lower, { pos: 'INTJ' });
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

export function extractTaxonomicAssertions(
  text: string,
  precomputed?: { sentences?: readonly string[]; lexicon?: YggdrasilLexicalGraph; domainPack?: DomainPackId },
): SagaTaxonomicAssertion[] {
  const sentences = precomputed?.sentences ?? segmentProseSentences(text);
  const lexicon = precomputed?.lexicon ?? getDefaultYggdrasilLexicon();
  const assertions: SagaTaxonomicAssertion[] = [];
  const pattern =
    /^(?:(?:The|An?|This|That)\s+)?([\p{L}][\p{L}\p{M}0-9_-]{1,40})\s+(?:is|are)\s+(?:a|an|the)\s+(?:(?:type|kind|form|sort)\s+of\s+)?([\p{L}][\p{L}\p{M}\s-]{1,48}?)(?:\s+(?:with|having|comprising|containing)\s+(.+?))?(?:(?:,\s*(?:and|but|while|yet)\s+(?:it|they|he|she|we|this|that|which)\b)|[.;]|$)/iu;

  for (const sent of sentences) {
    const m = pattern.exec(sent.trim());
    if (!m) continue;
    const rawSubj = cleanEntityPhrase(m[1]);
    if (!rawSubj || STOP_SENTENCE_STARTERS.has(rawSubj)) continue;
    const hypWords = m[2]
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => /^[\p{L}][\p{L}\p{M}_-]*$/u.test(w));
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
      lexicon,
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

const CONCEPT_NAME_WORDS = new Set([
  'conditioning', 'memory', 'memories', 'neuron', 'neurons', 'hippocampus', 'schizophrenia',
  'theory', 'disease', 'disorder', 'disorders', 'syndrome', 'effect', 'effects', 'test', 'task',
  'box', 'stage', 'stages', 'principle', 'model', 'approach', 'therapy', 'system', 'process',
  'response', 'stimulus', 'learning', 'behavior', 'behaviour', 'development', 'cognition',
  'cognitive', 'classical', 'operant', 'psychology', 'chapter', 'figure', 'table', 'review',
  'questions', 'objectives', 'city', 'island', 'islands', 'study', 'studies', 'research',
  'experiment', 'group', 'method', 'analysis', 'treatment', 'patient', 'patients', 'brain',
  'mind', 'dream', 'dreams', 'sleep', 'perception', 'sensation', 'emotion', 'emotions',
  'personality', 'intelligence', 'language', 'consciousness', 'motivation', 'stress', 'health',
  'drug', 'drugs', 'addiction', 'therapist', 'symptoms', 'symptom', 'structure', 'ability',
  'abilities', 'dog', 'dogs', 'bottle', 'people', 'work', 'time', 'world', 'life', 'case',
  'part', 'form', 'state', 'name', 'term', 'terms', 'question', 'outline', 'index', 'summary',
  'application', 'connection', 'connections', 'communication', 'information', 'knowledge',
  'skill', 'skills', 'project', 'calendar', 'food', 'culture', 'item', 'place', 'area',
  'section', 'unit', 'module', 'chapter', 'page', 'note', 'notes', 'result', 'results',
  'finding', 'findings', 'example', 'examples', 'concept', 'idea', 'ideas', 'fact', 'facts',
  'interference', 'window', 'windows', 'period', 'experiments', 'replay', 'retrieval',
  'reflection', 'reflections', 'architecture', 'chunking', 'impasse', 'impasses', 'neocortex',
  'storage', 'archival', 'subgoal', 'subgoals', 'stream', 'streams', 'attention', 'weights',
  'network', 'networks', 'reasoning', 'context', 'consolidation', 'mechanism', 'mechanisms',
  'framework', 'algorithm', 'algorithms', 'function', 'functions', 'database', 'databases',
  'processor', 'systems',
]);

const TEXTBOOK_FURNITURE_TITLES = new Set([
  'figure', 'table', 'key terms', 'review questions', 'psychology 2e', 'chapter outline',
  'index', 'learning objectives', 'summary', 'critical thinking', 'glossary',
  'references', 'introduction', 'preface', 'everyday connection', 'what do you think',
  'link to learning', 'dig deeper', 'personal application questions',
  'arxiv', 'preprint', 'proceedings', 'appendix', 'acknowledgments', 'acknowledgements',
  'abstract', 'keywords', 'ccs concepts', 'acm reference format', 'bibliography',
  'works cited', 'et al', 'author', 'authors', 'correspondence', 'table of contents',
  'photo credit', 'photo credits', 'image credit', 'image credits', 'illustration credit',
  'credit', 'credits', 'senior contributing authors', 'contributing authors', 'editorial board',
  'creative commons', 'all rights reserved', 'rice university', 'anatomy and physiology',
  'anatomy & physiology', 'copyright', 'isbn', 'issn', 'license', 'attribution',
  'modification of work',
]);

function normalizedTitle(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

const NON_PERSON_SCIENTIFIC_WORDS = new Set([
  'action', 'potential', 'potentials', 'atomic', 'molecular', 'cellular', 'number', 'numbers',
  'bacterial', 'viral', 'fungal', 'flora', 'fauna', 'acid', 'acids', 'cell', 'cells',
  'tissue', 'tissues', 'nerve', 'nerves', 'muscle', 'muscles', 'hormone', 'hormones',
  'factor', 'factors', 'pathway', 'pathways', 'membrane', 'membranes', 'organ', 'organs',
  'gland', 'glands', 'vessel', 'vessels', 'artery', 'arteries', 'vein', 'veins', 'capillary',
  'bone', 'bones', 'joint', 'joints', 'ligament', 'ligaments', 'tendon', 'tendons', 'cartilage',
  'epithelium', 'epidermis', 'dermis', 'cavity', 'cavities', 'tract', 'tracts', 'lobe', 'lobes',
  'cortex', 'medulla', 'ganglion', 'ganglia', 'synapse', 'synapses', 'receptor', 'receptors',
  'protein', 'proteins', 'enzyme', 'enzymes', 'lipid', 'lipids', 'molecule', 'molecules',
  'atom', 'atoms', 'ion', 'ions', 'compound', 'compounds', 'reaction', 'reactions',
  'gradient', 'gradients', 'pressure', 'volume', 'rate', 'cycle', 'cycles', 'phase', 'phases',
  'reflex', 'reflexes', 'impulse', 'impulses', 'signal', 'signals', 'fluid', 'fluids',
  'plasma', 'serum', 'marrow', 'matrix', 'fiber', 'fibers', 'filament', 'filaments',
  'tubule', 'tubules', 'vesicle', 'vesicles', 'organelle', 'organelles', 'nucleus', 'nuclei',
  'ribosome', 'mitochondria', 'metabolism', 'homeostasis', 'threshold', 'output', 'input',
  'ratio', 'constant', 'equation', 'layer', 'layers', 'zone', 'zones', 'axis', 'axes',
  'canal', 'canals', 'duct', 'ducts', 'valve', 'valves', 'chamber', 'chambers', 'node', 'nodes',
  'plexus', 'fossa', 'foramen', 'sulcus', 'gyrus', 'neural', 'nervous', 'skeletal', 'muscular',
  'cardiac', 'vascular', 'cardiovascular', 'respiratory', 'digestive', 'urinary', 'reproductive',
  'endocrine', 'lymphatic', 'immune', 'integumentary', 'sensory', 'motor', 'autonomic', 'somatic',
  'sympathetic', 'parasympathetic', 'cranial', 'spinal', 'cerebral', 'cortical', 'epithelial',
  'connective', 'adipose', 'osseous', 'synovial', 'chemical', 'physical', 'thermal', 'electrical',
  'kinetic', 'osmotic', 'hydrostatic', 'atmospheric', 'arterial', 'venous', 'pulmonary', 'systemic',
  'renal', 'hepatic', 'gastric', 'intestinal', 'pancreatic', 'adrenal', 'pituitary', 'thyroid',
  'genetic', 'genomic', 'metabolic', 'aerobic', 'anaerobic', 'extracellular', 'intracellular',
  'cytoplasmic', 'nuclear', 'mitochondrial', 'synaptic', 'resting', 'graded', 'refractory',
  'anterior', 'posterior', 'superior', 'inferior', 'medial', 'lateral', 'proximal', 'distal',
  'dorsal', 'ventral', 'parietal', 'visceral', 'thoracic', 'abdominal', 'pelvic', 'cervical',
  'lumbar', 'sacral', 'acute', 'chronic', 'clinical', 'medical', 'anatomical', 'physiological',
  'biological', 'biochemical', 'organic', 'inorganic', 'ionic', 'covalent', 'aqueous',
  'heart', 'sound', 'sounds', 'scan', 'scans', 'cat', 'mri', 'pet', 'ct', 'eeg', 'ecg', 'ekg',
  'dna', 'rna', 'atp', 'adp', 'cns', 'pns', 'transport', 'diffusion', 'osmosis', 'filtration',
  'secretion', 'absorption', 'digestion', 'respiration', 'circulation', 'contraction',
  'relaxation', 'excitation', 'inhibition', 'synthesis', 'oxidation', 'reduction', 'hydrolysis',
  'mitosis', 'meiosis', 'transcription', 'translation', 'replication', 'mutation', 'evolution',
  'adaptation', 'conditioning', 'perception', 'cognition', 'memory', 'learning', 'emotion',
  'sensation', 'vision', 'hearing', 'sleep', 'pain', 'stress', 'blood', 'brain', 'lung', 'lungs',
  'liver', 'kidney', 'kidneys', 'stomach', 'skin', 'eye', 'eyes', 'ear', 'ears', 'spine', 'skull',
  'rib', 'ribs', 'body', 'chest', 'neck', 'head', 'mouth', 'nose', 'throat', 'trachea', 'bronchi',
  'alveoli', 'atrium', 'atria', 'ventricle', 'ventricles', 'aorta', 'septum', 'pulse', 'murmur',
  'murmurs', 'heartbeat', 'rhythm', 'beat', 'beats', 'active', 'passive', 'simple', 'facilitated',
  'primary', 'secondary', 'central', 'peripheral', 'smooth', 'rough', 'high', 'low', 'fast', 'slow',
  'short', 'long', 'deep', 'upper', 'lower', 'left', 'right', 'inner', 'outer', 'major', 'minor',
  'normal', 'abnormal', 'positive', 'negative', 'open', 'closed', 'free', 'total', 'net',
  'oxygen', 'carbon', 'dioxide', 'nitrogen', 'hydrogen', 'sodium', 'potassium', 'calcium',
  'magnesium', 'chloride', 'phosphate', 'glucose', 'glycogen', 'starch', 'sugar', 'cholesterol',
  'hemoglobin', 'insulin', 'glucagon', 'cortisol', 'dopamine', 'serotonin', 'epinephrine',
  'acetylcholine', 'water', 'bile', 'urine', 'saliva', 'mucus', 'lymph', 'electrolyte',
  'electrolytes', 'mineral', 'minerals', 'vitamin', 'vitamins', 'nutrient', 'nutrients',
  'antibody', 'antibodies', 'antigen', 'antigens', 'toxin', 'toxins', 'drug', 'drugs',
  'substance', 'substances', 'solution', 'solvent', 'solute', 'buffer', 'hypertension',
  'hypotension', 'arrhythmia', 'anemia', 'ischemia', 'infarction', 'stroke', 'edema',
  'diabetes', 'asthma', 'cancer', 'tumor', 'ulcer', 'fracture', 'lesion', 'infection',
  'inflammation', 'immunity', 'allergy', 'disease', 'diseases', 'disorder', 'disorders',
  'syndrome', 'syndromes', 'condition', 'conditions', 'symptom', 'symptoms', 'imaging',
  'tomography', 'radiography', 'microscopy', 'spectroscopy', 'ultrasound', 'wave', 'waves',
  'ray', 'rays', 'field', 'fields', 'force', 'forces', 'energy', 'power', 'heat', 'light',
  'mass', 'density', 'velocity', 'frequency', 'wavelength', 'voltage', 'current', 'charge',
  'flow', 'pump', 'pumps', 'channel', 'channels', 'pore', 'pores', 'carrier', 'carriers',
  'transporter', 'transporters', 'process', 'processes', 'structure', 'structures', 'law', 'laws',
  'effect', 'effects', 'method', 'methods', 'test', 'tests', 'stage', 'stages', 'state', 'states',
  'level', 'levels', 'index', 'scale', 'chromatid', 'chromatids', 'sister',
]);

const GENERAL_DISCOURSE_JUNK_WORDS = new Set([
  'also', 'just', 'perhaps', 'one', 'however', 'anyway', 'maybe', 'indeed',
  'therefore', 'meanwhile', 'suddenly', 'sometimes', 'almost', 'always', 'never',
  'already', 'still', 'quite', 'rather', 'simply', 'merely', 'actually', 'really',
  'surely', 'certainly', 'besides', 'instead', 'otherwise', 'nevertheless', 'furthermore',
]);

const SHORT_INTERIOR_CONNECTORS = new Set(['of', 'in', 'de', 'la', 'le', 'du', 'da', 'di', 'el', 'al', 'von', 'van']);
const SHORT_LEADING_HONORIFICS = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'fr', 'sr']);
const SHORT_TRAILING_ROMAN_NUMERALS = new Set(['ii', 'iii', 'iv', 'vi', 'vii', 'viii', 'ix', 'xi', 'xii']);
const SHORT_SCIENCE_ALLOWLIST = new Set([
  'sa', 'av', 'ph', 'o2', 'co2', 'h2o', 'b1', 'b2', 'b6', 'b12', 'ig', 'atp', 'adp', 'dna', 'rna', 'cns', 'pns',
]);

export function isJunkEntityName(
  name: string,
  options?: { readonly lexicon?: YggdrasilLexicalGraph },
): boolean {
  const clean = normalizedTitle(stripTrailingPossessive(cleanEntityPhrase(name)) || name);
  if (!clean || clean.length > 50) return true;
  const lower = clean.toLowerCase();
  if (clean.length < 3 && !SHORT_SCIENCE_ALLOWLIST.has(lower)) return true;
  if (!clean.includes(' ') && GENERAL_DISCOURSE_JUNK_WORDS.has(lower)) return true;
  if (TEXTBOOK_FURNITURE_TITLES.has(lower)) return true;
  if (CREDIT_BOILERPLATE_RE.test(clean)) return true;
  if (isFurnitureLine(clean) || (isStandaloneHeading(clean) && /^(?:figure|table|review|key terms|learning|chapter|summary|index)\b/i.test(clean))) return true;
  if (/^(?:figure|table|box|chapter|section|appendix)\b/i.test(clean) && clean.length < 48) return true;
  if (/^(?:arxiv[:\s]|et\s+al\.?$|(?:eq|eqn|sec|fig|vol|pp|no)\.\s*\d*)/i.test(clean)) return true;
  if (/^(?:discuss|remember|recall|unlike|define|much|however|although|one popular|four notable|describe|identify|explain|compare|contrast|summarize|distinguish|differentiate|predict|calculate|evaluate|illustrate)\b/i.test(clean)) return true;
  if (/^(?:each|every|several|various|many|most)\s+[a-z]/.test(clean)) return true;
  if (/\s[\p{Ll}]{2,}\s+(?:Explain|Describe|Identify|Compare|Contrast|Summarize|Discuss|Define|Review|Figure|Table|Chapter|Section|However|Although|Because)\b/u.test(clean)) return true;
  if (/\s[bB]$/.test(clean)) return true;
  if (/psychology\s*2e/i.test(clean)) return true;
  const words = clean.split(' ');
  const lastWord = words[words.length - 1] ?? '';
  const lastLower = lastWord.toLowerCase().replace(/[^a-z]/g, '');
  if (
    /^(?:include|includes|involve|involves|overlie|overlies|underlie|underlies|consist|consists|comprise|comprises|contain|contains|require|requires|enable|enables|allow|allows|prevent|prevents|occur|occurs|appear|appears|remain|remains|provide|provides|belong|belongs|differ|differs|vary|varies|exist|exists)$/.test(lastLower)
  ) {
    return true;
  }
  if (words.length >= 2 && /^[a-z]+$/.test(lastWord)) {
    const prevLower = words[words.length - 2].toLowerCase().replace(/[^a-z]/g, '');
    if (
      /^[a-z]{3,}s$/.test(prevLower) &&
      !/(?:ss|us|is)$/.test(prevLower) &&
      /^(?:aid|help|work|act|move|flow|pass|join|link|lead|cause|grow|stop|start|begin|keep|hold|make|take|give|use|need|lack|show|mean|produce|support|protect|connect|attach|cover|surround|supply|drain|carry|transport|regulate|slow)$/.test(lastLower)
    ) {
      return true;
    }
  }
  let longTokens = 0;
  for (let wIdx = 0; wIdx < words.length; wIdx += 1) {
    const word = words[wIdx];
    const bare = word.replace(/^[."“”]+|[."“”]+$/g, '');
    if (!bare) continue;
    const bareLow = bare.toLowerCase();
    if (bare.length === 1 && /[\p{L}]/u.test(bare)) continue;
    if (bare.length <= 2) {
      const isInteriorConnector = wIdx > 0 && wIdx < words.length - 1 && SHORT_INTERIOR_CONNECTORS.has(bareLow);
      const isLeadingHonorific = wIdx === 0 && words.length >= 2 && SHORT_LEADING_HONORIFICS.has(bareLow) && startsWithCapital(words[wIdx + 1] ?? '');
      const isTrailingRoman = wIdx > 0 && SHORT_TRAILING_ROMAN_NUMERALS.has(bareLow) && startsWithCapital(words[0] ?? '');
      const isScienceShort = SHORT_SCIENCE_ALLOWLIST.has(bareLow) && (/[A-Z0-9]/.test(bare) || words.length >= 2);
      if (isInteriorConnector || isLeadingHonorific || isTrailingRoman || isScienceShort) {
        if (isScienceShort) longTokens += 1;
        continue;
      }
      return true;
    }
    longTokens += 1;
  }
  if (longTokens === 0) return true;
  const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();
  const closedGrammar = getClosedClassGrammar(lexicon);
  if (isDanglingOrVerbFragment(words, closedGrammar)) return true;
  const finite = words.some((word, idx) => {
    const token = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!token || token.length < 3) return false;
    if (CONCEPT_NAME_WORDS.has(token)) return false;
    if (SHORT_LEADING_HONORIFICS.has(token) || SHORT_INTERIOR_CONNECTORS.has(token) || SHORT_TRAILING_ROMAN_NUMERALS.has(token)) return false;
    // Do not drop capitalized proper names or established noun/anatomy head words merely because they share a verb lemma
    if (
      startsWithCapital(word) &&
      !/^(?:used|use|refers|refer|thought|think|says|said|learn|learned|reached|reach|rang|rings)$/.test(token)
    ) {
      return false;
    }
    if (
      CONCRETE_SCIENCE_HEAD_NOUNS.has(token) ||
      LOCATION_HEAD_NOUNS.has(token) ||
      ROLE_HEAD_NOUNS.has(token) ||
      ARTIFACT_HEAD_NOUNS.has(token)
    ) {
      return false;
    }
    const allSenses = lexicon.lookupSynsetsForWord(token);
    if (allSenses.some((s) => s.pos === 'NOUN') && idx === words.length - 1 && !/^(?:used|use|aid|help|include|includes|involve|involves)$/.test(token)) {
      return false;
    }
    const lexEntry = lexicon.lookupLemmaAndPos(token);
    const verbish = Boolean(lookupVerbLemma(token))
      || SCIENCE_PROSE_VERBS.has(token)
      || (lexEntry?.pos === 'VERB' && !closedGrammar.auxiliaries.has(token))
      || /^(?:used|use|refers|refer|thought|think|says|said|learn|learned|reached|reach|rang|rings)$/.test(token);
    if (!verbish) return false;
    if (idx < words.length - 1 && (token.endsWith('ed') || token.endsWith('ing'))) return false;
    return true;
  });
  if (finite) return true;
  const hasLetter = /[\p{L}]/u.test(clean);
  const hasCapital = [...clean].some((ch) => {
    const up = ch.toUpperCase();
    const low = ch.toLowerCase();
    return up !== low && ch === up;
  });
  if (hasLetter && !hasCapital) {
    const generic = words.every((word) => CONCEPT_NAME_WORDS.has(word.toLowerCase()) || word.length < 4);
    if (words.length === 1 && (generic || words[0].length < 4)) return true;
    if (words.length > 1 && generic) return true;
  }
  if (words.length === 1 && words[0].length <= 2 && !SHORT_SCIENCE_ALLOWLIST.has(lower)) return true;
  if (words.length === 1 && CONCEPT_NAME_WORDS.has(lower) && !hasCapital) return true;
  return false;
}

function looksLikeIngestPerson(
  name: string,
  options: { domainPack?: DomainPackId; lexicon?: YggdrasilLexicalGraph } = {},
): boolean {
  const clean = normalizedTitle(stripTrailingPossessive(name) || name);
  if (!clean || isJunkEntityName(clean, options.lexicon ? { lexicon: options.lexicon } : undefined)) return false;
  if (isLatinAnatomicalBinomial(clean)) return false;
  const words = clean.replace(/[.]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  const honorificSet = options.domainPack === 'science' ? ACADEMIC_CIVIL_HONORIFICS : WORLD_PERSON_HONORIFICS;
  const hasHonorificPrefix = honorificSet.has(words[0].toLowerCase()) && startsWithCapital(words[1] ?? '');
  if (!isFullPersonalName(clean) && !hasHonorificPrefix) return false;

  for (let i = hasHonorificPrefix ? 1 : 0; i < words.length; i += 1) {
    const word = words[i];
    if (word.length >= 2 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
      if (SHORT_TRAILING_ROMAN_NUMERALS.has(word.toLowerCase()) && i === words.length - 1) continue;
      return false;
    }
    if (word.length === 1) continue;
    const low = word.toLowerCase();
    const allowAsPersonSurname = i === words.length - 1 && (MALE_GIVEN_HINTS.has(words[0].toLowerCase()) || FEMALE_GIVEN_HINTS.has(words[0].toLowerCase()) || hasHonorificPrefix);
    if (
      CONCEPT_NAME_WORDS.has(low) ||
      NON_PERSON_SCIENTIFIC_WORDS.has(low) ||
      (!allowAsPersonSurname && LOCATION_HEAD_NOUNS.has(low)) ||
      FACTION_HEAD_NOUNS.has(low) ||
      ARTIFACT_HEAD_NOUNS.has(low) ||
      CREATURE_HEAD_NOUNS.has(low)
    ) {
      return false;
    }
    if (
      low.endsWith('s') &&
      low.length > 3 &&
      (NON_PERSON_SCIENTIFIC_WORDS.has(low.slice(0, -1)) ||
        NON_PERSON_SCIENTIFIC_WORDS.has(low.slice(0, -2)) ||
        CONCEPT_NAME_WORDS.has(low.slice(0, -1)) ||
        (!allowAsPersonSurname && LOCATION_HEAD_NOUNS.has(low.slice(0, -1))))
    ) {
      return false;
    }
    if (
      /(?:tion|sion|ology|ometry|oscopy|pathy|trophy|plasia|poiesis|stasis|lysis|genesis|itis|osis|oma|emia|penia|algia|phobia|philic|phobic|ular|atory|itory|logical|tomical|metric)$/.test(
        low,
      )
    ) {
      return false;
    }
  }
  return true;
}

function looksLikeBareSurname(
  name: string,
  options: { lexicon?: YggdrasilLexicalGraph } = {},
): boolean {
  const clean = normalizedTitle(stripTrailingPossessive(name) || name);
  if (!clean || clean.includes(' ')) return false;
  if (isJunkEntityName(clean, options.lexicon ? { lexicon: options.lexicon } : undefined)) return false;
  const low = clean.toLowerCase();
  const singLow = singularizeCommonNounWord(low);
  if (
    CONCEPT_NAME_WORDS.has(low) ||
    CONCEPT_NAME_WORDS.has(singLow) ||
    NON_PERSON_SCIENTIFIC_WORDS.has(low) ||
    NON_PERSON_SCIENTIFIC_WORDS.has(singLow) ||
    CONCRETE_SCIENCE_HEAD_NOUNS.has(low) ||
    CONCRETE_SCIENCE_HEAD_NOUNS.has(singLow)
  ) {
    return false;
  }
  if (/(?:tion|sion|ology|ometry|oscopy|pathy|trophy|plasia|poiesis|stasis|lysis|genesis|phobia|philic|phobic|ular|atory|itory|logical|tomical|metric)$/.test(low)) {
    return false;
  }
  if (!startsWithCapital(clean)) return false;
  if (clean.length < 3) return false;
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const lex = lexicon.lookupLemmaAndPos(low);
  if (lex && (lex.pos === 'NOUN' || lex.pos === 'ADJ' || (lex.pos === 'VERB' && !getClosedClassGrammar(lexicon).auxiliaries.has(low)))) return false;
  return true;
}

function evidenceMentionsRole(name: string, evidence: string): boolean {
  if (!evidence || !name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?:^|[^\\p{L}\\p{M}])${escaped}\\s+(?:is|are|was|were)\\s+(?:an?\\s+|the\\s+)?(?:[\\p{L}\\p{M}]+\\s+){0,4}(?:psychologist|physiologist|physician|philosopher|scientist|researcher|neurologist|behaviorist|behaviourist|psychiatrist|biologist|professor|theorist|detective|murderer|solicitor|vicar|doctor|surgeon|waiter|butler|poet|uncle|aunt|colonel|inspector|clerk|narrator|captain|lawyer|widow|cousin|valet|maid|rector|chemist|barrister|coroner)\\b`,
    'iu',
  );
  return pattern.test(evidence);
}

function sigFromCopula(
  evidence: string,
  options: { domainPack?: DomainPackId; name?: string; lexicon?: YggdrasilLexicalGraph } = {},
): string | null {
  let match: RegExpMatchArray | null = null;
  if (options.name) {
    const escaped = options.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const anchoredRe = new RegExp(
      `(?:^|[^\\p{L}\\p{M}])${escaped}(?:['’]s)?\\s+(?:is|are|was|were)\\s+(?:an?\\s+|the\\s+)?([^.,;:]{3,60})`,
      'iu',
    );
    match = evidence.match(anchoredRe);
  } else {
    match = evidence.match(/\b(?:is|are|was|were)\s+(?:an?\s+|the\s+)?([^.]{3,80})/i);
  }
  if (!match) return null;
  const complement = match[1].replace(/\s+(?:of|in|to|for|with|by|from)\s+.+$/i, '').trim();
  if (!complement || complement.length > 48) return null;
  const cls = classifyEntitySig({
    title: complement,
    lexicalConceptMode: true,
    body: '',
    ...(options.domainPack ? { domainPack: options.domainPack } : {}),
    ...(options.lexicon ? { lexicon: options.lexicon } : {}),
  });
  if (cls.sig !== 'CPT' && cls.sig !== 'LOR' && cls.confidence >= 0.8) return cls.sig;
  return null;
}

const VERB_SIG_IRREGULAR_BASE: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, {
  ate: 'eat', eaten: 'eat',
  spoke: 'speak', spoken: 'speak',
  fled: 'flee',
  bought: 'buy',
  left: 'leave',
  found: 'find',
  sent: 'send',
  said: 'say',
  rang: 'ring', rung: 'ring',
  held: 'hold',
  slept: 'sleep',
  wrote: 'write', written: 'write',
  sold: 'sell',
  stood: 'stand',
  went: 'go', gone: 'go',
  ran: 'run',
  broke: 'break', broken: 'break',
  took: 'take', taken: 'take',
  saw: 'see', seen: 'see',
  knew: 'know', known: 'know',
  built: 'build',
  made: 'make',
  came: 'come',
  gave: 'give', given: 'give',
  told: 'tell',
  poled: 'pole',
});

function normalizePredicateBaseForSig(tok: LinguisticToken, lexicon: YggdrasilLexicalGraph): string {
  const resolveKnownVerb = (candidate: string): string | null => {
    if (!candidate) return null;
    if (ANIMATE_AGENT_VERBS.has(candidate) || INANIMATE_PHYSICAL_VERBS.has(candidate)) return candidate;
    if (candidate.endsWith('es') && candidate.length > 4) {
      const noEs = candidate.slice(0, -2);
      if (ANIMATE_AGENT_VERBS.has(noEs) || INANIMATE_PHYSICAL_VERBS.has(noEs)) return noEs;
    }
    if (candidate.endsWith('s') && candidate.length > 3) {
      const noS = candidate.slice(0, -1);
      if (ANIMATE_AGENT_VERBS.has(noS) || INANIMATE_PHYSICAL_VERBS.has(noS)) return noS;
    }
    return null;
  };
  const low = tok.lower;
  if (Object.prototype.hasOwnProperty.call(VERB_SIG_IRREGULAR_BASE, low)) {
    return VERB_SIG_IRREGULAR_BASE[low];
  }
  const cand1 = tok.lemma && tok.pos === 'VERB' ? resolveKnownVerb(tok.lemma.toLowerCase()) : null;
  if (cand1) return cand1;
  const lemma = lemmatizeVerb(low, { lexicon });
  const cand2 = resolveKnownVerb(lemma);
  if (cand2) return cand2;
  if (low.endsWith('ed') && low.length > 4) {
    const candEd = resolveKnownVerb(low.slice(0, -2)) ?? resolveKnownVerb(low.slice(0, -1));
    if (candEd) return candEd;
  }
  return resolveKnownVerb(low) ?? (lemma || low);
}

export function extractEntityVerbRoles(
  sentence: string,
  entityName: string,
  options?: { lexicon?: YggdrasilLexicalGraph; taggedTokens?: readonly LinguisticToken[] },
): EntityVerbRole[] {
  const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();
  const toks = options?.taggedTokens ?? tagSentencePOS(sentence, { lexicon });
  const rawName = String(entityName ?? '').trim();
  if (!rawName || toks.length === 0) return [];

  const possIdx = rawName.search(/['’]s\s+/i);
  const effectivePhrase = possIdx >= 0 ? rawName.slice(possIdx).replace(/^['’]s\s+/i, '') : rawName;
  const targetTokens = effectivePhrase
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z0-9-]+|[^a-z0-9-]+$/g, ''))
    .filter((w) => w && !/^(?:the|a|an)$/.test(w));
  if (targetTokens.length === 0) return [];

  const roles: EntityVerbRole[] = [];
  const headLow = targetTokens[targetTokens.length - 1];

  const isPredicateCandidate = (tok: LinguisticToken | undefined): boolean => {
    if (!tok || tok.pos === 'PUNCT' || tok.pos === 'DET' || tok.pos === 'ADP' || tok.pos === 'PRON') return false;
    if (tok.pos === 'VERB') return true;
    const base = normalizePredicateBaseForSig(tok, lexicon);
    return ANIMATE_AGENT_VERBS.has(base) || INANIMATE_PHYSICAL_VERBS.has(base);
  };

  for (let i = 0; i < toks.length; i += 1) {
    let matchedEnd = -1;
    if (i + targetTokens.length <= toks.length) {
      let ok = true;
      for (let j = 0; j < targetTokens.length; j += 1) {
        if (toks[i + j].lower !== targetTokens[j]) {
          ok = false;
          break;
        }
      }
      if (ok) matchedEnd = i + targetTokens.length - 1;
    }
    if (matchedEnd === -1 && targetTokens.length === 1 && toks[i].lower === headLow) {
      matchedEnd = i;
    }
    if (matchedEnd === -1) continue;

    let scanLeft = i - 1;
    while (scanLeft >= 0 && toks[scanLeft].pos === 'ADJ') {
      scanLeft -= 1;
    }
    const definiteArticle = scanLeft >= 0 && toks[scanLeft].lower === 'the';

    let governedAsObject = false;
    for (let b = i - 1; b >= Math.max(0, i - 4); b -= 1) {
      const bt = toks[b];
      if (bt.pos === 'PUNCT' || bt.pos === 'SCONJ' || bt.pos === 'CCONJ') break;
      if (bt.pos === 'ADP') {
        governedAsObject = true;
        break;
      }
      if (bt.pos === 'VERB' && bt.lower !== 'said') {
        const bBase = normalizePredicateBaseForSig(bt, lexicon);
        if (bBase !== 'be' && ANIMATE_AGENT_VERBS.has(bBase)) {
          roles.push({ verb: bBase, role: 'object', definiteArticle });
          governedAsObject = true;
          break;
        }
      }
    }
    if (governedAsObject) continue;

    let cursor = matchedEnd + 1;
    let pluralOrCollective = false;
    let sawBeAux = false;

    while (cursor < toks.length && cursor <= matchedEnd + 5) {
      const nt = toks[cursor];
      if (!nt || nt.pos === 'PUNCT' || nt.pos === 'SCONJ') break;
      if (nt.pos === 'AUX') {
        if (/^(?:do|did|are|were|have)$/.test(nt.lower)) pluralOrCollective = true;
        if (/^(?:is|are|was|were|be|been|being)$/.test(nt.lower)) sawBeAux = true;
        cursor += 1;
        continue;
      }
      if (nt.pos === 'PART' || nt.lower === "n't" || nt.lower === 'not' || nt.pos === 'ADV') {
        cursor += 1;
        continue;
      }
      if (sawBeAux && !isPredicateCandidate(nt)) {
        break;
      }
      if (isPredicateCandidate(nt)) {
        let base = normalizePredicateBaseForSig(nt, lexicon);
        if (sawBeAux && (nt.lower.endsWith('ed') || nt.lower.endsWith('en') || base === 'answer')) {
          roles.push({ verb: base, role: 'object', definiteArticle });
          break;
        }
        if (/^(?:stop|start|begin|continue|keep|cease)$/.test(base) && cursor + 1 < toks.length && toks[cursor + 1].lower.endsWith('ing')) {
          base = normalizePredicateBaseForSig(toks[cursor + 1], lexicon);
        }
        if (base !== 'be' && base !== 'name') {
          roles.push({ verb: base, role: 'subject', pluralOrCollective, definiteArticle });
        }

        for (let c = cursor + 1; c < Math.min(toks.length - 1, cursor + 6); c += 1) {
          if (toks[c].pos === 'PUNCT') break;
          if (toks[c].pos === 'CCONJ' && toks[c].lower === 'and' && isPredicateCandidate(toks[c + 1])) {
            const coordBase = normalizePredicateBaseForSig(toks[c + 1], lexicon);
            if (coordBase !== 'be' && coordBase !== 'name') {
              roles.push({ verb: coordBase, role: 'subject', pluralOrCollective, definiteArticle });
            }
          }
        }
        break;
      }
      break;
    }
  }
  return roles;
}

const STRONG_SETTLEMENT_PREFIX_RE = /^(?:port|fort|mount|mt|lake|river|bay|cape|isle|saint|st)\s+[a-z]/i;
const SINGLE_WORD_PLACE_SHAPE_RE = /(?:port|wick|haven|stead|ford|burg|borough|grad|ville|ton|holm|dale|moor|wood|mire|fen|marsh|brook|vale|mere|harbor|harbour)$/i;
const STRICT_PLACE_LOC_SUFFIX_RE = /\b(?:street|road|avenue|square|borough|county|harbour|harbor|city|town|village|isle|valley)$/i;
const STRICT_PLACE_FAC_SUFFIX_RE = /\b(?:hotel|cathedral|university|college|station|empire|cafe|caf\u00e9|palace|abbey|theatre|theater|inn|tavern|library)$/i;
const PLACE_LOC_SUFFIX_RE = /\b(?:street|road|lane|avenue|square|yard|bridge|park|garden|gardens|hill|house|cross|borough|county|harbour|harbor)$/i;
const PLACE_FAC_SUFFIX_RE = /\b(?:hall|hotel|chapel|church|cathedral|university|college|station|empire|cafe|caf\u00e9|club|court|palace|abbey|theatre|theater|inn|tavern|library)$/i;

export function chooseIngestSig(
  name: string,
  evidence = '',
  options: {
    domainPack?: DomainPackId;
    verbRoles?: readonly EntityVerbRole[];
    priorSig?: string;
    lexicon?: YggdrasilLexicalGraph;
  } = {},
): string {
  const domainPack = options.domainPack;
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  if (domainPack === 'blank') {
    return looksLikeIngestPerson(name, { domainPack, lexicon }) ? 'PER' : 'CPT';
  }
  const cleanTrim = String(name ?? '').trim();
  const possMatch = cleanTrim.match(/^.+?['’]s\s+(.+)$/i);
  const effectiveTitle = possMatch ? possMatch[1].trim() : cleanTrim;
  const effectiveTokens = effectiveTitle.split(/\s+/).filter(Boolean);
  const lastTok = (effectiveTokens[effectiveTokens.length - 1] ?? '').replace(/[.,;:!?'"’]+$/g, '');
  const headLow = lastTok.toLowerCase();

  if (domainPack === 'science') {
    const scienceCls = classifyEntitySig({
      title: name,
      body: evidence,
      domainPack: 'science',
      lexicalConceptMode: true,
      lexicon,
    });
    if (scienceCls.sig && scienceCls.sig !== 'CPT' && scienceCls.sig !== 'LOR' && quantizeUnitScoreToMilliInt(scienceCls.confidence) >= 720) {
      return scienceCls.sig;
    }
    const fromDefinition = evidence ? sigFromCopula(evidence, { domainPack, name, lexicon }) : null;
    if (fromDefinition) return fromDefinition;
    const taxon = lexicon.resolveInheritedSigAndTags(name, { contextText: name });
    if (taxon?.sig && taxon.sig !== 'CPT' && taxon.sig !== 'LOR' && !isSpuriousYggdrasilMatch(name, taxon.sig, evidence, domainPack)) {
      return taxon.sig;
    }
    return 'CPT';
  }

  if (!possMatch && effectiveTitle.includes(' ')) {
    if (STRICT_PLACE_LOC_SUFFIX_RE.test(lastTok)) return 'LOC';
    if (STRICT_PLACE_FAC_SUFFIX_RE.test(lastTok) || /^(?:cafe|caf\u00e9)\b/i.test(effectiveTitle)) return 'FAC';
  }
  if (!possMatch && (looksLikeIngestPerson(effectiveTitle, { domainPack, lexicon }) || (looksLikeBareSurname(effectiveTitle, { lexicon }) && evidenceMentionsRole(effectiveTitle, evidence)))) {
    return 'PER';
  }

  const verbRoles = options.verbRoles ?? (evidence ? extractEntityVerbRoles(evidence, cleanTrim, { lexicon }) : []);
  const hasStrongSettlementTitle =
    !possMatch &&
    (STRONG_SETTLEMENT_PREFIX_RE.test(effectiveTitle) ||
      (effectiveTitle.includes(' ') && STRICT_PLACE_LOC_SUFFIX_RE.test(lastTok)));

  const isRoleNoun = ROLE_HEAD_NOUNS.has(headLow);
  const isFactionNoun =
    FACTION_HEAD_NOUNS.has(headLow) || (effectiveTitle.includes(' ') && STRICT_PLACE_FAC_SUFFIX_RE.test(lastTok));
  const isCollectiveNoun = COLLECTIVE_HEAD_NOUNS.has(headLow);
  const isLocationHead = LOCATION_HEAD_NOUNS.has(headLow) || (effectiveTitle.includes(' ') && PLACE_LOC_SUFFIX_RE.test(lastTok));
  const isArtifactHead = ARTIFACT_HEAD_NOUNS.has(headLow);
  const isCreatureHead = CREATURE_HEAD_NOUNS.has(headLow);
  const looksPersonShaped =
    !possMatch &&
    !hasStrongSettlementTitle &&
    !isLocationHead &&
    !isArtifactHead &&
    !isFactionNoun &&
    !isCollectiveNoun &&
    !isCreatureHead &&
    (effectiveTokens.length === 1 &&
      startsWithCapital(effectiveTitle) &&
      !SINGLE_WORD_PLACE_SHAPE_RE.test(headLow) &&
      !lexicon.resolveInheritedSigAndTags(effectiveTitle, { contextText: effectiveTitle })?.sig);

  const verbVote = evaluateVerbRolesForSig(effectiveTitle, verbRoles, {
    domainPack,
    hasStrongSettlementTitle,
    isPersonShaped: looksPersonShaped || isRoleNoun,
    isRoleNoun,
    isFactionNoun,
    isCollectiveNoun,
  });

  if (hasStrongSettlementTitle && verbVote.reason === 'settlement_title_retains_loc') {
    return 'LOC';
  }
  if (verbVote.voteSig && verbVote.strongOverride) {
    return verbVote.voteSig;
  }

  if (isRoleNoun) return 'CHA';
  if (isFactionNoun) return 'FAC';
  if (isCreatureHead) return 'BEI';
  if (isArtifactHead) return 'ITM';
  if (!possMatch && isLocationHead) return 'LOC';
  if (possMatch && LOCATION_HEAD_NOUNS.has(headLow)) return 'LOC';

  if (effectiveTitle.includes(' ')) {
    if (PLACE_LOC_SUFFIX_RE.test(lastTok)) return 'LOC';
    if (PLACE_FAC_SUFFIX_RE.test(lastTok)) return 'FAC';
  }

  const taxon = lexicon.resolveInheritedSigAndTags(effectiveTitle, { contextText: effectiveTitle });
  if (
    taxon?.sig &&
    taxon.sig !== 'CPT' &&
    taxon.sig !== 'LOR' &&
    !isSpuriousYggdrasilMatch(effectiveTitle, taxon.sig, evidence, domainPack)
  ) {
    return taxon.sig;
  }
  const titleCls = classifyEntitySig({
    title: effectiveTitle,
    lexicalConceptMode: true,
    body: '',
    ...(domainPack ? { domainPack } : {}),
    lexicon,
  });
  if (titleCls.sig !== 'CPT' && titleCls.sig !== 'LOR' && titleCls.confidence >= 0.8) {
    return titleCls.sig;
  }
  if (verbVote.voteSig) {
    return verbVote.voteSig;
  }
  const fromDefinition = evidence ? sigFromCopula(evidence, { domainPack, name: effectiveTitle, lexicon }) : null;
  if (fromDefinition) return fromDefinition;
  if (options.priorSig && options.priorSig !== 'CPT') {
    return options.priorSig;
  }
  return 'CPT';
}

function evidenceIsUseful(sentence: string, name: string): boolean {
  if (!sentence || sentence.length < 40) return false;
  if (isStandaloneHeading(sentence) || isFurnitureLine(sentence)) return false;
  if (!sentence.toLowerCase().includes(name.toLowerCase())) return false;
  if (/^\d+(?:\.\d+)?\s+[A-Z]/.test(sentence) && sentence.length < 80) return false;
  return true;
}

function locateMention(
  text: string,
  name: string,
  offset: number,
  precomputedHayLower?: string,
): { start: number; end: number } {
  if (!text || !name) return { start: -1, end: -1 };
  const hay = precomputedHayLower ?? text.toLowerCase();
  const needle = name.toLowerCase();
  let from = 0;
  let fallback = -1;
  while (from < hay.length) {
    const idx = hay.indexOf(needle, from);
    if (idx < 0) break;
    const before = idx > 0 ? text[idx - 1] : '';
    const after = text[idx + name.length] ?? '';
    const boundary = (ch: string) => !ch || !/[\p{L}\p{M}\p{N}]/u.test(ch);
    if (boundary(before) && boundary(after)) {
      if (fallback < 0) fallback = idx;
      const window = text.slice(Math.max(0, idx - 60), Math.min(text.length, idx + name.length + 80));
      if (!isFurnitureLine(window) && !isStandaloneHeading(window) && window.length >= name.length + 12) {
        return { start: idx + offset, end: idx + name.length + offset };
      }
    }
    from = idx + needle.length;
  }
  if (fallback >= 0) return { start: fallback + offset, end: fallback + name.length + offset };
  return { start: -1, end: -1 };
}

function citationRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('(', i);
    if (open < 0) break;
    const close = text.indexOf(')', open + 1);
    if (close < 0 || close - open > 360) {
      i = open + 1;
      continue;
    }
    const inner = text.slice(open + 1, close);
    if (/\b(?:1[6-9]\d{2}|20\d{2})\b/.test(inner)) ranges.push([open, close + 1]);
    i = close + 1;
  }
  return ranges;
}

function mentionsOutsideCitations(
  text: string,
  name: string,
  ranges: Array<[number, number]>,
  precomputedHayLower?: string,
): boolean {
  const hay = precomputedHayLower ?? text.toLowerCase();
  const needle = name.toLowerCase();
  let from = 0;
  let hits = 0;
  while (from < hay.length) {
    const idx = hay.indexOf(needle, from);
    if (idx < 0) break;
    const before = idx > 0 ? text[idx - 1] : '';
    const after = text[idx + name.length] ?? '';
    const boundary = (ch: string) => !ch || !/[\p{L}\p{M}\p{N}]/u.test(ch);
    if (boundary(before) && boundary(after)) {
      hits += 1;
      const inside = ranges.some(([start, end]) => idx >= start && idx < end);
      if (!inside) return true;
    }
    from = idx + needle.length;
  }
  return hits === 0;
}

function applyIngestSig(
  entity: SagaExtractedEntity,
  options: { domainPack?: DomainPackId; lexicon?: YggdrasilLexicalGraph } = {},
): void {
  const evidence = (entity.evidenceSentences ?? []).find((sentence) => evidenceIsUseful(sentence, entity.name))
    ?? entity.evidenceSentences?.[0]
    ?? '';
  const domainPack = options.domainPack;
  const lexicon = options.lexicon;
  const verbRoles: EntityVerbRole[] = [];
  if (domainPack !== 'science' && domainPack !== 'blank') {
    for (const s of entity.evidenceSentences ?? []) {
      verbRoles.push(...extractEntityVerbRoles(s, entity.name, lexicon ? { lexicon } : undefined));
    }
  }
  const sig = chooseIngestSig(entity.name, evidence, {
    domainPack,
    verbRoles,
    ...(lexicon ? { lexicon } : {}),
  });
  const meta = SIG_LOOKUP.get(sig) || SIG_LOOKUP.get('CPT');
  if (!meta) return;
  const resolvedCategory = getCategoryForSig(meta.sig, { domainPack });
  const resolvedColor = getColorForSig(meta.sig, { domainPack });
  entity.sig = meta.sig;
  entity.sigLabel = meta.label;
  entity.category = resolvedCategory;
  entity.color = resolvedColor;
  entity.fields = {
    ...(entity.fields ?? {}),
    name: entity.name,
    ...(domainPack === 'science' ? { domain_pack: 'science', domain_category: resolvedCategory } : {}),
  };
}

function finalizeIngestGraph(
  entities: SagaExtractedEntity[],
  triples: SagaSVOTriple[],
  proseText = '',
  options: {
    surname?: boolean;
    proseLower?: string;
    domainPack?: DomainPackId;
    lexicon?: YggdrasilLexicalGraph;
  } = {},
): { entities: SagaExtractedEntity[]; svoTriples: SagaSVOTriple[] } {
  const lexOpt = options.lexicon ? { lexicon: options.lexicon } : undefined;
  const ranges = proseText ? citationRanges(proseText) : [];
  const proseLower = options.proseLower ?? (ranges.length > 0 ? proseText.toLowerCase() : '');
  const preliminary = entities.filter((entity) => {
    if (!entity?.name || isJunkEntityName(entity.name, lexOpt)) return false;
    if (ranges.length > 0 && !entity.name.includes(' ') && !mentionsOutsideCitations(proseText, entity.name, ranges, proseLower)) {
      return false;
    }
    return true;
  });
  const busyNames = new Set(
    preliminary
      .filter((entity) => (entity.actionsPerformed?.length ?? 0) > 0 || (entity.actionsReceived?.length ?? 0) > 0)
      .map((entity) => entity.name),
  );
  const kept = preliminary.filter((entity) => {
    const busy = (entity.actionsPerformed?.length ?? 0) > 0 || (entity.actionsReceived?.length ?? 0) > 0;
    if (busy) return true;
    return !busyNames.has(entity.name);
  });
  const surfaces = kept.map((entity, index) => ({
    id: String(index),
    name: entity.name,
    count: Math.max(1, entity.evidenceSentences?.length ?? 1, entity.actionsPerformed?.length ?? 0),
    personal:
      looksLikeIngestPerson(entity.name, { domainPack: options.domainPack, ...(lexOpt ?? {}) }) ||
      looksLikeBareSurname(entity.name, lexOpt) ||
      looksLikeBareSurname(stripTrailingPossessive(entity.name) || entity.name, lexOpt),
    sig: entity.sig,
    neighbours: [
      ...(entity.actionsPerformed ?? []).map((action) => action.target),
      ...(entity.actionsReceived ?? []).map((action) => action.source),
    ],
  }));
  const clustered = clusterPersonalNames(surfaces, { surname: options.surname !== false });
  const clusterById = new Map<string, (typeof clustered.clusters)[number]>();
  for (const cluster of clustered.clusters) {
    for (const memberId of cluster.memberIds) clusterById.set(memberId, cluster);
  }
  const merged = new Map<string, SagaExtractedEntity>();
  kept.forEach((entity, index) => {
    const cluster = clusterById.get(String(index));
    const canonical = cluster?.canonical ?? entity.name;
    const key = cluster?.id ?? `solo:${index}`;
    const existing = merged.get(key);
    if (!existing) {
      const next: SagaExtractedEntity = {
        ...entity,
        name: canonical,
        aliases: [...(entity.aliases ?? [])],
        mergeCandidates: [...(entity.mergeCandidates ?? [])],
        contextCues: [...(entity.contextCues ?? [])],
        evidenceSentences: [...(entity.evidenceSentences ?? [])],
        fields: { ...entity.fields, name: canonical },
      };
      if (cluster) {
        for (const alias of cluster.aliases) {
          if (alias !== canonical && !next.aliases.includes(alias)) next.aliases.push(alias);
        }
        for (const member of cluster.members) {
          if (member === canonical || next.aliases.includes(member)) continue;
          next.aliases.push(member);
        }
      }
      merged.set(key, next);
      return;
    }
    if (entity.sig === 'PER' && existing.sig === 'CPT') {
      const perMeta = SIG_LOOKUP.get('PER');
      if (perMeta) {
        existing.sig = 'PER';
        existing.sigLabel = perMeta.label;
        existing.category = getCategoryForSig('PER', { domainPack: options.domainPack });
        existing.color = getColorForSig('PER', { domainPack: options.domainPack });
      }
    }
    for (const alias of entity.aliases ?? []) {
      if (alias !== existing.name && !existing.aliases.includes(alias)) existing.aliases.push(alias);
    }
    if (entity.name !== existing.name && !existing.aliases.includes(entity.name)) existing.aliases.push(entity.name);
    for (const cue of entity.contextCues ?? []) {
      if (!existing.contextCues) existing.contextCues = [];
      if (existing.contextCues.length < 12 && !existing.contextCues.includes(cue)) existing.contextCues.push(cue);
    }
    for (const sentence of entity.evidenceSentences ?? []) {
      if (existing.evidenceSentences.length >= 4) break;
      if (!existing.evidenceSentences.includes(sentence)) existing.evidenceSentences.push(sentence);
    }
    for (const ap of entity.actionsPerformed ?? []) {
      if (existing.actionsPerformed.length >= 24) break;
      if (!existing.actionsPerformed.some((x) => x.verb === ap.verb && x.target === ap.target)) {
        existing.actionsPerformed.push(ap);
      }
    }
    for (const ar of entity.actionsReceived ?? []) {
      if (existing.actionsReceived.length >= 24) break;
      if (!existing.actionsReceived.some((x) => x.source === ar.source && x.verb === ar.verb)) {
        existing.actionsReceived.push(ar);
      }
    }
    for (const q of entity.quotations ?? []) {
      if (existing.quotations.length >= 10) break;
      if (!existing.quotations.includes(q)) existing.quotations.push(q);
    }
    for (const adj of entity.adjectives ?? []) {
      if (existing.adjectives.length >= 12) break;
      if (!existing.adjectives.includes(adj)) existing.adjectives.push(adj);
    }
    for (const r of entity.rolesAndTitles ?? []) {
      if (existing.rolesAndTitles.length >= 10) break;
      if (!existing.rolesAndTitles.includes(r)) existing.rolesAndTitles.push(r);
    }
    for (const it of entity.associatedItems ?? []) {
      if (!existing.associatedItems.includes(it)) existing.associatedItems.push(it);
    }
    for (const loc of entity.associatedLocations ?? []) {
      if (!existing.associatedLocations.includes(loc)) existing.associatedLocations.push(loc);
    }
    if ((existing.spanStart < 0 || !evidenceIsUseful(existing.evidenceSentences[0] ?? '', existing.name)) && entity.spanStart >= 0) {
      existing.spanStart = entity.spanStart;
      existing.spanEnd = entity.spanEnd;
    }
    if (entity.confidence > existing.confidence) existing.confidence = entity.confidence;
  });
  const uncertain = uncertainSurfacePairs([...merged.values()].map((entity) => entity.name));
  for (const pair of clustered.candidates) uncertain.push(pair);
  const uncertainByKey = new Map<string, typeof uncertain>();
  for (const pair of uncertain) {
    const k1 = entityIdentityKey(pair.name);
    const k2 = entityIdentityKey(pair.other);
    if (k1) {
      let arr = uncertainByKey.get(k1);
      if (!arr) { arr = []; uncertainByKey.set(k1, arr); }
      arr.push(pair);
    }
    if (k2 && k2 !== k1) {
      let arr = uncertainByKey.get(k2);
      if (!arr) { arr = []; uncertainByKey.set(k2, arr); }
      arr.push(pair);
    }
  }
  for (const entity of merged.values()) {
    const here = entityIdentityKey(entity.name);
    for (const pair of uncertainByKey.get(here) ?? []) {
      const other = here === entityIdentityKey(pair.name) ? pair.other : pair.name;
      if (entity.aliases.some((alias) => entityIdentityKey(alias) === entityIdentityKey(other))) continue;
      if (entity.mergeCandidates.some((candidate) => entityIdentityKey(candidate.name) === entityIdentityKey(other) && candidate.reason === pair.reason)) {
        continue;
      }
      entity.mergeCandidates.push({ name: other, reason: pair.reason });
    }
    const useful = (entity.evidenceSentences ?? []).filter((sentence) => evidenceIsUseful(sentence, entity.name));
    if (useful.length > 0) {
      entity.evidenceSentences = [...useful.slice(0, 3), ...entity.evidenceSentences.filter((sentence) => !useful.includes(sentence))].slice(0, 4);
    }
    applyIngestSig(entity, {
      domainPack: options.domainPack,
      ...(options.lexicon ? { lexicon: options.lexicon } : {}),
    });
    if (entity.aliases.length > 0) entity.fields.aliases = entity.aliases.join(' | ');
    const unsure = entity.mergeCandidates.filter((candidate) => candidate.reason !== 'accent-or-case' && candidate.reason !== 'possessive' && candidate.reason !== 'surname-full-name');
    if (unsure.length > 0) {
      entity.fields.merge_candidates = unsure.map((candidate) => `${candidate.name} (${candidate.reason})`).join(' | ');
    }
    if (entity.spanStart >= 0) {
      entity.fields.source_start = String(entity.spanStart);
      entity.fields.source_end = String(entity.spanEnd);
    }
  }
  const names = new Set<string>();
  for (const entity of merged.values()) {
    names.add(entityIdentityKey(entity.name));
    for (const alias of entity.aliases) names.add(entityIdentityKey(alias));
  }
  const svoTriples = triples.filter((triple) => {
    const subject = stripTrailingPossessive(cleanEntityPhrase(triple.subject)) || triple.subject;
    const object = stripTrailingPossessive(cleanEntityPhrase(triple.object)) || triple.object;
    if (!subject || !object) return false;
    if (isJunkEntityName(subject, lexOpt) || isJunkEntityName(object, lexOpt)) return false;
    if (/^objectives?$/i.test(object) && /^learn/.test(triple.predicate)) return false;
    if (isStandaloneHeading(triple.sentence) || isFurnitureLine(triple.sentence)) return false;
    if (entityIdentityKey(subject) === entityIdentityKey(object)) return false;
    // Keep the words from the sentence. The card merge is separate, so "Morrel"
    // still reads as Morrel even when the card title is Monsieur Morrel.
    triple.subject = subject;
    triple.object = object;
    const isClosedDefOrRel =
      triple.confidence >= 0.85 &&
      (triple.predicate === 'is_a' ||
        triple.passive ||
        triple.confidence === 0.85 ||
        triple.predicate.includes('_'));
    return (
      isClosedDefOrRel ||
      names.has(entityIdentityKey(subject)) ||
      names.has(entityIdentityKey(triple.subject))
    );
  });
  return { entities: [...merged.values()], svoTriples };
}

// ── 7. Full Textacy Prose Context Synthesis ──────────────────────────────────

export interface SagaAnalyzeOptions {
  sourceDoc?: string;
  spanOffset?: number;
  domainPack?: DomainPackId;
  lexicon?: YggdrasilLexicalGraph;
  carryState?: CorefCarryState;
  narratorLabel?: string;
  contentMode?: SagaContentMode;
  skipCodeBlockMasking?: boolean;
}

/**
 * Trim a trailing References/Bibliography section from long documents so hundreds
 * of citation lines do not become entity cards, while keeping prefix spans exact.
 */
export function cleanAcademicProse(rawText: string): string {
  if (!rawText || rawText.length <= 4000) return rawText;
  const searchFrom = Math.floor(rawText.length * 0.55);
  const tail = rawText.slice(searchFrom);
  const headingMatch = /(?:^|\n)\s*(?:\d+(?:\.\d+)*\.?\s+)?(?:references|bibliography|works\s+cited)\s*(?:\n|$)/im.exec(tail);
  if (!headingMatch) return rawText;
  const cutIdx = searchFrom + headingMatch.index;
  const fullRemainder = rawText.slice(cutIdx + headingMatch[0].length);
  if (/(?:^|\n)\s*(?:chapter|part|unit|section)\s+\d+\b/im.test(fullRemainder)) return rawText;
  const afterHeading = fullRemainder.slice(0, 4000);
  const yearHits = afterHeading.match(/\b(?:19|20)\d{2}\b/g)?.length ?? 0;
  const citeSignals = (afterHeading.match(/(?:et\s+al|pp\.|vol\.|proceedings|journal|arxiv|\[\d+\])/gi) ?? []).length;
  if (yearHits >= 2 || citeSignals >= 2) {
    return rawText.slice(0, cutIdx).trimEnd();
  }
  return rawText;
}

function promoteCoreHeadNouns(
  entities: SagaExtractedEntity[],
  sentences: readonly string[],
  proseText: string,
  proseLower: string,
  offset: number,
  options: SagaAnalyzeOptions,
): void {
  if (!proseText || entities.length === 0) return;
  const existingExactKeys = new Set<string>();
  for (const entity of entities) {
    const k = entityIdentityKey(entity.name);
    if (k) existingExactKeys.add(k);
  }
  const initialEntities = [...entities];
  for (const entity of initialEntities) {
    if (
      looksLikeIngestPerson(entity.name, {
        domainPack: options.domainPack,
        ...(options.lexicon ? { lexicon: options.lexicon } : {}),
      }) ||
      entity.sig === 'PER' ||
      entity.sig === 'CHA' ||
      entity.sig === 'NPC'
    ) {
      continue;
    }
    const words = entity.name.split(/\s+/).filter(Boolean);
    if (words.length < 2) continue;
    const candidates = [words[0], words[words.length - 1]];
    for (const rawTok of candidates) {
      const cleanTok = rawTok.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      if (cleanTok.length < 4) continue;
      if (cleanTok === cleanTok.toUpperCase() && /[A-Z]/.test(cleanTok)) continue;
      const low = cleanTok.toLowerCase();
      const singLow = singularizeCommonNounWord(low);
      if (!CONCRETE_SCIENCE_HEAD_NOUNS.has(low) && !CONCRETE_SCIENCE_HEAD_NOUNS.has(singLow)) continue;
      if (GENERIC_NON_ENTITY_SINGLE_WORDS.has(low) || GENERIC_NON_ENTITY_SINGLE_WORDS.has(singLow)) continue;

      let located = locateMention(proseText, singLow, offset, proseLower);
      if (located.start < 0 && low !== singLow) {
        located = locateMention(proseText, cleanTok, offset, proseLower);
      }
      if (located.start < 0) continue;

      const literal = proseText.slice(located.start - offset, located.end - offset);
      const promotedName = startsWithCapital(literal)
        ? literal
        : startsWithCapital(cleanTok) && entityIdentityKey(cleanTok) === entityIdentityKey(literal)
          ? cleanTok
          : `${literal.charAt(0).toUpperCase()}${literal.slice(1)}`;
      const promotedKey = entityIdentityKey(promotedName);
      if (!promotedKey || existingExactKeys.has(promotedKey) || isJunkEntityName(promotedName, options.lexicon ? { lexicon: options.lexicon } : undefined)) continue;

      const evidenceSentences: string[] = [];
      for (const s of sentences) {
        if (evidenceSentences.length >= 3) break;
        if (locateMention(s, promotedName, 0).start >= 0) {
          evidenceSentences.push(s);
        }
      }
      if (evidenceSentences.length === 0) {
        for (const s of entity.evidenceSentences.slice(0, 2)) {
          evidenceSentences.push(s);
        }
      }
      if (evidenceSentences.length === 0) continue;

      const summary = evidenceSentences.slice(0, 2).join(' ');
      const promoted: SagaExtractedEntity = {
        name: promotedName,
        sig: 'CPT',
        sigLabel: 'Concept',
        category: 'Concepts',
        color: '#9ca3af',
        confidence: 0.85,
        rolesAndTitles: [],
        adjectives: [],
        actionsPerformed: [],
        actionsReceived: [],
        associatedItems: [],
        associatedLocations: [],
        quotations: [],
        evidenceSentences,
        rspTraces: [],
        loreScript: `@Concept:[${promotedName}]\n* ${summary}`,
        fields: {
          name: promotedName,
          description: summary,
          ...(options.sourceDoc ? { source_doc: options.sourceDoc } : {}),
          ...(located.start >= 0
            ? { source_start: String(located.start), source_end: String(located.end) }
            : {}),
        },
        aliases: [],
        mergeCandidates: [],
        contextCues: extractContextCues(evidenceSentences.join(' '), promotedName, 10),
        spanStart: located.start,
        spanEnd: located.end,
        status: 'provisional',
      };
      applyIngestSig(promoted, {
        domainPack: options.domainPack,
        ...(options.lexicon ? { lexicon: options.lexicon } : {}),
      });
      existingExactKeys.add(promotedKey);
      entities.push(promoted);
    }
  }
}

export function analyzeProseWithSaga(
  proseText: string,
  options: SagaAnalyzeOptions = {},
): SagaProseAnalysis {
  const detectedLang =
    options.contentMode === 'prose'
      ? null
      : (detectSourceCodeLanguage(options.sourceDoc) ?? detectSourceCodeLanguageFromContent(proseText));
  const isCodeMode =
    options.contentMode === 'code' || (options.contentMode !== 'prose' && detectedLang !== null);
  if (isCodeMode) {
    return analyzeSourceCodeForSaga(proseText, {
      sourceDoc: options.sourceDoc,
      language: detectedLang ?? undefined,
    });
  }
  if (options.spanOffset === undefined) {
    proseText = cleanAcademicProse(proseText);
  }
  const maskRes = options.skipCodeBlockMasking
    ? null
    : scanAndMaskEmbeddedCodeBlocks(proseText);
  if (maskRes && maskRes.maskedCharCount > 0) {
    proseText = maskRes.maskedText;
  }
  const effectiveLexicon =
    options.lexicon ??
    (options.domainPack === 'blank' ? createBlankYggdrasilLexicon() : getDefaultYggdrasilLexicon());
  const sentences = segmentProseSentences(proseText);
  const spannedSentences = segmentProseSentencesWithSpans(proseText, sentences);
  const midSentenceCaps = collectMidSentenceCapitalizedWords(sentences);
  const taggedSentences = sentences.map((sent) =>
    tagSentencePOS(sent, { lexicon: effectiveLexicon, midSentenceCaps }),
  );
  let tokenTotal = 0;
  for (const toks of taggedSentences) tokenTotal += toks.length;
  const localSpellingObservations: string[] = [];
  const quotations = extractDirectQuotations(proseText, {
    sentences,
    lexicon: effectiveLexicon,
    taggedSentences,
  });
  const svoTriples = extractSubjectVerbObjectTriples(proseText, {
    sourceDoc: options.sourceDoc,
    spanOffset: options.spanOffset,
    observedSpellings: localSpellingObservations,
    lexicon: effectiveLexicon,
    spannedSentences,
    taggedSentences,
    midSentenceCaps,
    carryState: options.carryState,
    narratorLabel: options.narratorLabel,
    quotations,
  });
  const nounChunks = extractNounChunks(proseText, {
    domainPack: options.domainPack,
    lexicon: effectiveLexicon,
    sentences,
    taggedSentences,
  });
  const keyterms = extractKeyterms(proseText, 12, { chunks: nounChunks, totalWords: Math.max(1, tokenTotal) });
  const prepositionalPhrases = extractPrepositionalPhrases(proseText, { sentences, taggedSentences });
  const clauseRelations = extractClauseRelations(proseText, { sentences, taggedSentences });
  const adverbialModifiers = extractAdverbialModifiers(proseText, { sentences, taggedSentences });
  const interjections = extractInterjections(proseText, { sentences, taggedSentences, lexicon: effectiveLexicon });
  const taxonomicAssertions = extractTaxonomicAssertions(proseText, {
    sentences,
    lexicon: effectiveLexicon,
    domainPack: options.domainPack,
  });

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
  for (const toks of taggedSentences) {
    for (const tok of toks) {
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
      aliases: Set<string>;
      mergeCandidates: Array<{ name: string; reason: EntityMergeReason }>;
      spanStart: number;
      spanEnd: number;
    }
  >();

  const ensureCandidate = (rawName: string, hintSig?: string, contextHint?: string) => {
    const clean = cleanEntityPhrase(rawName);
    if (!clean || !isSalientEntityPhrase(clean, { lexicon: effectiveLexicon })) return null;
    const bare = clean;
    const bareKey = foldEntityName(bare);
    if (!bareKey) return null;
    const lowBare = bare.toLowerCase();
    const partnerKey = contextHint ? foldEntityName(contextHint) : '';
    const isSingleGiven =
      !bare.includes(' ') &&
      startsWithCapital(bare) &&
      (MALE_GIVEN_HINTS.has(lowBare) || FEMALE_GIVEN_HINTS.has(lowBare));
    const key = isSingleGiven && partnerKey ? `${bareKey}::${partnerKey}` : bareKey;
    let entry = entityCandidates.get(key);
    if (!entry) {
      const headWord = clean.split(/\s+/).pop()?.toLowerCase() || '';
      const inferredSig = hintSig || inferNounChunkSig(clean, headWord, undefined, { domainPack: options.domainPack, lexicon: effectiveLexicon });
      entry = {
        name: bare,
        sig: inferredSig,
        adjectives: new Set(),
        roles: new Set(),
        actionsOut: [],
        actionsIn: [],
        quotes: [],
        sentences: new Set(),
        count: 0,
        aliases: new Set(),
        mergeCandidates: [],
        spanStart: -1,
        spanEnd: -1,
      };
      entityCandidates.set(key, entry);
    } else if (entry.name !== bare) {
      const previous = entry.name;
      const preferred = preferEntitySurface(stripTrailingPossessive(previous) || previous, bare);
      const other = preferred === bare ? previous : bare;
      if (!entry.aliases.has(other)) {
        entry.aliases.add(other);
        entry.mergeCandidates.push({ name: other, reason: 'accent-or-case' });
      }
      entry.name = preferred;
    }
    if (clean !== bare && !entry.aliases.has(clean)) {
      entry.aliases.add(clean);
    }
    entry.count++;
    return entry;
  };

  const yggLexicon = effectiveLexicon;
  for (const chunk of nounChunks) {
    // Promote proper capitalized chunks, concrete domain nouns, or repeated chunks (skip single-mention generic lowercase nouns)
    const isProper = startsWithCapital(chunk.text);
    const headLow = chunk.head.toLowerCase();
    const isConcreteDomainNoun =
      CONCRETE_SCIENCE_HEAD_NOUNS.has(headLow) ||
      ROLE_HEAD_NOUNS.has(headLow) ||
      LOCATION_HEAD_NOUNS.has(headLow) ||
      FACTION_HEAD_NOUNS.has(headLow) ||
      ARTIFACT_HEAD_NOUNS.has(headLow);
    const isBlankExplicit = options.domainPack === 'blank' && Boolean(yggLexicon.lookupWordProfile(headLow, { pos: 'NOUN' }));
    if (!isProper && !isConcreteDomainNoun && !isBlankExplicit && chunk.count < 2) continue;
    const cand = ensureCandidate(chunk.text, chunk.inferredSig);
    if (cand) {
      chunk.modifiers.forEach(m => cand.adjectives.add(m));
    }
  }

  for (const observed of localSpellingObservations) ensureCandidate(observed);
  localSpellingObservations.length = 0;
  for (const triple of svoTriples) {
    const sCand = ensureCandidate(triple.subject, undefined, triple.object);
    const oCand = ensureCandidate(triple.object, undefined, triple.subject);
    if (sCand) {
      sCand.actionsOut.push({ verb: triple.predicate, target: triple.object });
      sCand.sentences.add(triple.sentence);
      if (sCand.spanStart < 0 && triple.spanStart >= 0) {
        sCand.spanStart = triple.spanStart;
        sCand.spanEnd = triple.spanEnd;
      }
    }
    if (oCand) {
      oCand.actionsIn.push({ source: triple.subject, verb: triple.predicate });
      oCand.sentences.add(triple.sentence);
      if (oCand.spanStart < 0 && triple.spanStart >= 0) {
        oCand.spanStart = triple.spanStart;
        oCand.spanEnd = triple.spanEnd;
      }
    }
  }

  for (const q of quotations) {
    const speakerSig = options.domainPack === 'science'
      ? (looksLikeIngestPerson(q.speaker, { domainPack: 'science', lexicon: effectiveLexicon }) ? 'PER' : undefined)
      : 'CHA';
    const qCand = ensureCandidate(q.speaker, speakerSig);
    if (qCand) {
      if (speakerSig) qCand.sig = speakerSig;
      qCand.quotes.push(q.quotation);
      qCand.sentences.add(q.sentence);
    }
  }

  const byFold = new Map<string, Array<(typeof entityCandidates extends Map<string, infer V> ? V : never)>>();
  for (const entry of entityCandidates.values()) {
    const fold = foldEntityName(entry.name);
    const group = byFold.get(fold) ?? [];
    group.push(entry);
    byFold.set(fold, group);
  }
  for (const group of byFold.values()) {
    const spellings: string[] = [];
    for (const entry of group) {
      if (!spellings.includes(entry.name)) spellings.push(entry.name);
      for (const alias of entry.aliases) {
        if (!spellings.includes(alias)) spellings.push(alias);
      }
    }
    if (spellings.length < 2) continue;
    for (const entry of group) {
      for (const spelling of spellings) {
        if (spelling !== entry.name) entry.aliases.add(spelling);
      }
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

  const entities: SagaExtractedEntity[] = [];
  for (const cand of entityCandidates.values()) {
    if (cand.sentences.size === 0 && cand.actionsOut.length === 0 && cand.actionsIn.length === 0) continue;

    const evidenceSentences = Array.from(cand.sentences);
    const usefulEvidence = evidenceSentences.filter((sentence) => evidenceIsUseful(sentence, cand.name));
    const evidenceText = (usefulEvidence[0] ?? evidenceSentences[0] ?? '');
    const domainPack = options.domainPack;
    const candVerbRoles: EntityVerbRole[] = [];
    if (domainPack !== 'science' && domainPack !== 'blank') {
      for (const s of evidenceSentences.slice(0, 4)) {
        candVerbRoles.push(...extractEntityVerbRoles(s, cand.name, { lexicon: effectiveLexicon }));
      }
    }
    const classification = classifyEntitySig({
      title: cand.name,
      body: domainPack === 'science' ? evidenceText : '',
      lexicalConceptMode: true,
      ...(candVerbRoles.length > 0 ? { verbRoles: candVerbRoles } : {}),
      ...(domainPack ? { domainPack } : {}),
      lexicon: yggLexicon,
    });

    // Title and person-shape decide the category. A noisy evidence sentence must not
    // file a person under Calendar or a concept under Culinary.
    const yggTaxon = yggLexicon.resolveInheritedSigAndTags(cand.name, { contextText: cand.name });
    const chosen = chooseIngestSig(cand.name, evidenceText, {
      domainPack,
      verbRoles: candVerbRoles,
      lexicon: yggLexicon,
    });
    const finalSig = chosen !== 'CPT'
      ? chosen
      : classification.sig && classification.sig !== 'LOR' && classification.confidence >= (domainPack === 'science' ? 0.72 : 0.8)
        ? classification.sig
        : 'CPT';

    const meta = SIG_LOOKUP.get(finalSig) || SIG_LOOKUP.get('CPT')!;
    const resolvedCategory = getCategoryForSig(meta.sig, { domainPack });
    const resolvedColor = getColorForSig(meta.sig, { domainPack });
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
      ...(domainPack === 'science' ? { domain_pack: 'science', domain_category: resolvedCategory } : {}),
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
        if (hit && !Object.prototype.hasOwnProperty.call(fields, hit.path)) {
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
      `(|sig: "${finalSig}", category: "${resolvedCategory}", engine: "textacy"|)`,
      ...relationLines,
      ...quoteLines,
      `* ${evidenceSentences.slice(0, 2).join(' ')}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (cand.aliases.size > 0) {
      fields.aliases = Array.from(cand.aliases).join(' | ');
    }
    fields.status = 'provisional';
    fields.confidence_milli = String(Math.round(Math.max(0.85, classification.confidence) * 1000));
    if (options.sourceDoc) fields.source_doc = options.sourceDoc;
    if (cand.spanStart >= 0) {
      fields.source_start = String(cand.spanStart);
      fields.source_end = String(cand.spanEnd);
    }

    const contextCues = extractContextCues(
      [
        ...evidenceSentences,
        ...cand.actionsOut.map((a) => a.target),
        ...cand.actionsIn.map((a) => a.source),
      ].join(' '),
      cand.name,
      10,
    );

    entities.push({
      name: cand.name,
      sig: finalSig,
      sigLabel: meta.label,
      category: resolvedCategory,
      color: resolvedColor,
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
      aliases: Array.from(cand.aliases),
      mergeCandidates: cand.mergeCandidates,
      contextCues,
      spanStart: cand.spanStart,
      spanEnd: cand.spanEnd,
      status: 'provisional',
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
  const offset = options.spanOffset ?? 0;
  const proseLower = entities.length > 0 ? proseText.toLowerCase() : '';
  for (const entity of entities) {
    if (entity.spanStart >= 0 && evidenceIsUseful(entity.evidenceSentences[0] ?? '', entity.name)) continue;
    const located = locateMention(proseText, entity.name, offset, proseLower);
    if (located.start >= 0) {
      entity.spanStart = located.start;
      entity.spanEnd = located.end;
      entity.fields.source_start = String(located.start);
      entity.fields.source_end = String(located.end);
    }
  }
  promoteCoreHeadNouns(entities, sentences, proseText, proseLower, offset, {
    ...options,
    lexicon: effectiveLexicon,
  });
  const finalized = finalizeIngestGraph(entities, svoTriples, proseText, {
    surname: options.spanOffset === undefined,
    proseLower,
    domainPack: options.domainPack,
    lexicon: effectiveLexicon,
  });
  const finalContext = [
    `# TEXTACY LINGUISTIC PROSE CONTEXT (Sentences: ${sentences.length} | Triples: ${finalized.svoTriples.length})`,
    keyterms.length > 0 ? `(|keyterms: "${keyterms.slice(0, 6).map(k => k.term).join(', ')}"|)` : '',
    '',
    ...finalized.entities.map(e => `@${e.sigLabel.replace(/[^a-zA-Z0-9]/g, '') || e.sig}:[${e.name}] #${e.sig.toLowerCase()}`),
    '',
    ...finalized.svoTriples.map(t => `[[${t.subject}]] >>${t.predicate}>> [[${t.object}]]`),
  ].filter(Boolean).join('\n');
  const coinedMap = new Map<string, SagaCoinedUnknownNoun>();
  const seenCoinedSentence = new Set<string>();
  const recordCoined = (
    word: string,
    inferredSlot: SagaCoinedUnknownNoun['inferredSlot'],
    sentIdx: number,
  ): void => {
    const clean = word.trim().toLowerCase();
    if (!isCoinedLowercaseUnknownNoun(clean, effectiveLexicon)) return;
    const dedupeKey = `${clean}@${sentIdx}`;
    if (seenCoinedSentence.has(dedupeKey)) return;
    seenCoinedSentence.add(dedupeKey);
    const sp = spannedSentences[sentIdx];
    const sentText = sp?.text ?? sentences[sentIdx] ?? '';
    const existing = coinedMap.get(clean);
    if (existing) {
      existing.count += 1;
    } else if (coinedMap.size < 40) {
      coinedMap.set(clean, {
        word: clean,
        count: 1,
        inferredSlot,
        sampleSentence: sentText.slice(0, 200),
        spanStart: sp?.start ?? -1,
        spanEnd: sp?.end ?? -1,
      });
    }
  };
  for (let sIdx = 0; sIdx < taggedSentences.length; sIdx += 1) {
    const toks = taggedSentences[sIdx];
    for (let tIdx = 0; tIdx < toks.length; tIdx += 1) {
      const tok = toks[tIdx];
      if (!tok || tok.isCapitalized || tok.fromYggdrasil || tok.pos !== 'NOUN') continue;
      const prev = toks[tIdx - 1];
      const next = toks[tIdx + 1];
      if (prev?.pos === 'DET' || prev?.pos === 'ADJ') {
        recordCoined(tok.lower, 'det_noun', sIdx);
      } else if ((prev?.pos === 'VERB' || prev?.pos === 'AUX') && next?.pos === 'DET') {
        recordCoined(tok.lower, 'verb_noun_det', sIdx);
      }
    }
  }
  for (const t of finalized.svoTriples) {
    for (const side of [t.subject, t.object]) {
      const cleanSide = String(side ?? '').trim();
      if (!cleanSide || cleanSide.includes(' ') || startsWithCapital(cleanSide)) continue;
      if (isCoinedLowercaseUnknownNoun(cleanSide, effectiveLexicon)) {
        const idx = sentences.indexOf(t.sentence);
        recordCoined(cleanSide, 'svo_role', idx >= 0 ? idx : 0);
      }
    }
  }
  const coinedUnknownNouns = Array.from(coinedMap.values());

  return {
    engine: 'textacy-linguistic-v1',
    sentenceCount: sentences.length,
    tokenCount: proseText.split(/\s+/).filter(Boolean).length,
    svoTriples: finalized.svoTriples,
    nounChunks,
    quotations,
    keyterms,
    entities: finalized.entities,
    loreScriptContext: finalContext || loreScriptContext,
    loreScriptSummary: finalContext || loreScriptContext,
    posDistribution,
    lexicalCoverage,
    prepositionalPhrases,
    clauseRelations,
    adverbialModifiers,
    interjections,
    taxonomicAssertions,
    coinedUnknownNouns,
    ...(maskRes && (maskRes.codeBlocks.length > 0 || maskRes.inlineCodeCount > 0)
      ? {
          codeMeta: {
            mode: 'prose' as const,
            codeBlockCount: maskRes.codeBlocks.length,
            inlineCodeCount: maskRes.inlineCodeCount,
            maskedCharCount: maskRes.maskedCharCount,
          },
        }
      : {}),
  };
}

export interface ChunkedProseOptions {
  maxChunkChars?: number;
  /** When set, only this many chunks are read, spread across the document. Omit it to read every chunk. */
  maxChunks?: number;
  /** When set, only this many entities are kept. Omit it to keep every extracted entity. */
  maxEntities?: number;
  /** Maximum SVO triples kept across the full document (default 12000). */
  maxSvoTriples?: number;
  sourceDoc?: string;
  domainPack?: DomainPackId;
  lexicon?: YggdrasilLexicalGraph;
  contentMode?: SagaContentMode;
}

export interface IngestionCoverage {
  fullyRead: boolean;
  chunksTotal: number;
  chunksRead: number;
  charsAnalyzed: number;
  totalChars: number;
  coverage: number;
  explicitCaps: {
    maxChunks: number | null;
    maxEntities: number | null;
  };
  entitiesBeforeCap: number;
  entitiesKept: number;
  /** True when a caller asked the read to stop before every chunk was read. */
  stopped?: boolean;
}

export interface ChunkedSagaProseAnalysis extends SagaProseAnalysis {
  chunkCount: number;
  sampledChars: number;
  totalChars: number;
  ingestion: IngestionCoverage;
}

interface TextChunkRange {
  start: number;
  end: number;
}

function isChunkWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function isChunkLineBreak(code: number): boolean {
  return code === 10 || code === 13;
}

function splitParagraphChunks(text: string, maxChunkChars: number): TextChunkRange[] {
  const n = text.length;
  const paras: TextChunkRange[] = [];
  let i = 0;
  while (i < n) {
    while (i < n && isChunkWhitespace(text.charCodeAt(i))) i += 1;
    if (i >= n) break;
    let j = i;
    while (j < n) {
      const c = text.charCodeAt(j);
      if (isChunkLineBreak(c)) {
        let k = j + 1;
        if (c === 13 && k < n && text.charCodeAt(k) === 10) k += 1;
        while (k < n && (text.charCodeAt(k) === 32 || text.charCodeAt(k) === 9)) k += 1;
        if (k < n && isChunkLineBreak(text.charCodeAt(k))) break;
      }
      j += 1;
    }
    let end = j;
    while (end > i && isChunkWhitespace(text.charCodeAt(end - 1))) end -= 1;
    if (end > i) paras.push({ start: i, end });
    while (j < n && !isChunkLineBreak(text.charCodeAt(j))) j += 1;
    if (j < n && text.charCodeAt(j) === 13 && j + 1 < n && text.charCodeAt(j + 1) === 10) j += 1;
    i = j + 1;
  }
  if (paras.length === 0) {
    return n === 0 ? [] : [{ start: 0, end: n }];
  }

  const chunks: TextChunkRange[] = [];
  let curStart = -1;
  let curEnd = -1;
  const flush = () => {
    if (curStart >= 0 && curEnd > curStart) {
      chunks.push({ start: curStart, end: curEnd });
    }
    curStart = -1;
    curEnd = -1;
  };
  for (const para of paras) {
    const len = para.end - para.start;
    if (len > maxChunkChars) {
      flush();
      for (let off = para.start; off < para.end; off += maxChunkChars) {
        const sliceEnd = Math.min(para.end, off + maxChunkChars);
        chunks.push({ start: off, end: sliceEnd });
      }
      continue;
    }
    if (curStart < 0) {
      curStart = para.start;
      curEnd = para.end;
      continue;
    }
    if (para.end - curStart > maxChunkChars) {
      flush();
      curStart = para.start;
      curEnd = para.end;
    } else {
      curEnd = para.end;
    }
  }
  flush();
  return chunks;
}

function coverageReport(input: {
  fullyRead: boolean;
  chunksTotal: number;
  chunksRead: number;
  charsAnalyzed: number;
  totalChars: number;
  maxChunks: number | null;
  maxEntities: number | null;
  entitiesBeforeCap: number;
  entitiesKept: number;
}): IngestionCoverage {
  const coverage = input.totalChars === 0
    ? 1
    : input.fullyRead
      ? 1
      : Math.round((input.charsAnalyzed / input.totalChars) * 1000) / 1000;
  return {
    fullyRead: input.fullyRead,
    chunksTotal: input.chunksTotal,
    chunksRead: input.chunksRead,
    charsAnalyzed: input.charsAnalyzed,
    totalChars: input.totalChars,
    coverage,
    explicitCaps: { maxChunks: input.maxChunks, maxEntities: input.maxEntities },
    entitiesBeforeCap: input.entitiesBeforeCap,
    entitiesKept: input.entitiesKept,
  };
}

/**
 * Memory-safe, paragraph-chunked Textacy analyzer. Every chunk is read unless
 * `maxChunks` or `maxEntities` is passed explicitly. A cap is reported on `ingestion`.
 */
export function analyzeLargeProseInChunks(
  text: string,
  options: ChunkedProseOptions = {},
): ChunkedSagaProseAnalysis {
  const out: { result?: ChunkedSagaProseAnalysis } = {};
  for (const _info of runChunkedProseAnalysis(text, options, {}, out)) {
    // synchronous execution consumes every chunk step
  }
  return out.result!;
}

export interface ChunkProgressInfo {
  chunksDone: number;
  totalChunks: number;
  entitiesSoFar: number;
  triplesSoFar: number;
  sampledChars: number;
}

export interface AsyncChunkedProseOptions extends ChunkedProseOptions {
  /** Checked before each chunk. Returning true stops reading; the result is marked `ingestion.stopped`. */
  shouldStop?: () => boolean;
  /** Called after each chunk is read. */
  onChunkProgress?: (info: ChunkProgressInfo) => void | Promise<void>;
}

/**
 * Same result as `analyzeLargeProseInChunks`, but hands control back to the event loop
 * after every chunk so a server stays responsive and can stop a long read part way.
 */
export async function analyzeLargeProseInChunksAsync(
  text: string,
  options: AsyncChunkedProseOptions = {},
): Promise<ChunkedSagaProseAnalysis> {
  const out: { result?: ChunkedSagaProseAnalysis } = {};
  for (const info of runChunkedProseAnalysis(text, options, { shouldStop: options.shouldStop }, out)) {
    if (options.onChunkProgress) await options.onChunkProgress(info);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return out.result!;
}

function* runChunkedProseAnalysis(
  text: string,
  options: ChunkedProseOptions,
  control: { shouldStop?: () => boolean },
  out: { result?: ChunkedSagaProseAnalysis },
): Generator<ChunkProgressInfo, void, void> {
  const normalizedInput = text.indexOf('\r') !== -1 ? text.replace(/\r\n?/g, '\n') : text;
  const maxChunkChars = Math.max(2000, Math.trunc(options.maxChunkChars ?? 16000));
  const chunkCap = options.maxChunks !== undefined ? Math.max(1, Math.trunc(options.maxChunks)) : null;
  const entityCap = options.maxEntities !== undefined ? Math.max(1, Math.trunc(options.maxEntities)) : null;
  const maxSvoTriples = Math.max(500, Math.trunc(options.maxSvoTriples ?? 12000));
  const sourceDoc = options.sourceDoc ?? 'document';

  const detectedLang =
    options.contentMode === 'prose'
      ? null
      : (detectSourceCodeLanguage(sourceDoc) ?? detectSourceCodeLanguageFromContent(normalizedInput));
  const isCodeMode =
    options.contentMode === 'code' || (options.contentMode !== 'prose' && detectedLang !== null);
  if (isCodeMode) {
    const codeResult = analyzeSourceCodeForSaga(normalizedInput, {
      sourceDoc,
      language: detectedLang ?? undefined,
    });
    const before = codeResult.entities.length;
    const entities = entityCap ? codeResult.entities.slice(0, entityCap) : codeResult.entities;
    const totalChars = normalizedInput.length;
    out.result = {
      ...codeResult,
      entities,
      chunkCount: 1,
      sampledChars: totalChars,
      totalChars,
      ingestion: coverageReport({
        fullyRead: true,
        chunksTotal: 1,
        chunksRead: 1,
        charsAnalyzed: totalChars,
        totalChars,
        maxChunks: chunkCap,
        maxEntities: entityCap,
        entitiesBeforeCap: before,
        entitiesKept: entities.length,
      }),
    };
    return;
  }

  const academicCleaned = cleanAcademicProse(normalizedInput);
  const fullMaskRes = scanAndMaskEmbeddedCodeBlocks(academicCleaned);
  const cleanedText = fullMaskRes.maskedCharCount > 0 ? fullMaskRes.maskedText : academicCleaned;
  const totalChars = cleanedText.length;
  const chunkCodeMeta: SagaCodeAnalysisMeta | undefined =
    fullMaskRes.codeBlocks.length > 0 || fullMaskRes.inlineCodeCount > 0
      ? {
          mode: 'prose',
          codeBlockCount: fullMaskRes.codeBlocks.length,
          inlineCodeCount: fullMaskRes.inlineCodeCount,
          maskedCharCount: fullMaskRes.maskedCharCount,
        }
      : undefined;
  const effectiveLexicon =
    options.lexicon ??
    (options.domainPack === 'blank' ? createBlankYggdrasilLexicon() : getDefaultYggdrasilLexicon());
  const carryState: CorefCarryState = {
    lastMalePerson: null,
    lastFemalePerson: null,
    lastAnyPerson: null,
    lastInanimateEntity: null,
    lastPluralEntity: null,
  };

  if (totalChars <= maxChunkChars) {
    const single = analyzeProseWithSaga(cleanedText, {
      sourceDoc,
      ...(options.domainPack ? { domainPack: options.domainPack } : {}),
      lexicon: effectiveLexicon,
      carryState,
      contentMode: 'prose',
      skipCodeBlockMasking: true,
    });
    const before = single.entities.length;
    const entities = entityCap ? single.entities.slice(0, entityCap) : single.entities;
    out.result = {
      ...single,
      entities,
      ...(chunkCodeMeta ? { codeMeta: chunkCodeMeta } : {}),
      chunkCount: 1,
      sampledChars: totalChars,
      totalChars,
      ingestion: coverageReport({
        fullyRead: true,
        chunksTotal: 1,
        chunksRead: 1,
        charsAnalyzed: totalChars,
        totalChars,
        maxChunks: chunkCap,
        maxEntities: entityCap,
        entitiesBeforeCap: before,
        entitiesKept: entities.length,
      }),
    };
    return;
  }

  const allChunks = splitParagraphChunks(cleanedText, maxChunkChars);
  let selectedChunks: TextChunkRange[];
  if (chunkCap === null || allChunks.length <= chunkCap) {
    selectedChunks = allChunks;
  } else {
    selectedChunks = [];
    const seen = new Set<number>();
    for (let i = 0; i < chunkCap; i += 1) {
      const idx = Math.min(allChunks.length - 1, Math.floor((i * (allChunks.length - 1)) / Math.max(1, chunkCap - 1)));
      if (seen.has(idx)) continue;
      seen.add(idx);
      selectedChunks.push(allChunks[idx]);
    }
  }
  const fullyRead = selectedChunks.length === allChunks.length;

  let sentenceCount = 0;
  let tokenCount = 0;
  let sampledChars = 0;
  let groundedTotal = 0;
  let contentTotal = 0;
  const posDistribution: Record<LexicalPos, number> = {
    NOUN: 0, PRON: 0, VERB: 0, ADJ: 0, ADV: 0, ADP: 0, CONJ: 0, DET: 0, INTJ: 0,
  };
  const prepositionalPhrases: SagaPrepositionalPhrase[] = [];
  const clauseRelations: SagaClauseRelation[] = [];
  const adverbialModifiers: SagaAdverbialModifier[] = [];
  const interjections: SagaInterjection[] = [];
  const taxonomicAssertions: SagaTaxonomicAssertion[] = [];
  const entityMap = new Map<string, SagaExtractedEntity>();
  const svoSeen = new Set<string>();
  const svoTriples: SagaSVOTriple[] = [];
  const chunkMap = new Map<string, SagaNounChunk>();
  const quoteSeen = new Set<string>();
  const quotations: SagaQuotation[] = [];
  const keytermMap = new Map<string, SagaKeyterm>();

  let chunksDone = 0;
  let stoppedEarly = false;
  yield {
    chunksDone: 0,
    totalChunks: selectedChunks.length,
    entitiesSoFar: 0,
    triplesSoFar: 0,
    sampledChars: 0,
  };
  for (const chunk of selectedChunks) {
    if (control.shouldStop?.()) {
      stoppedEarly = true;
      break;
    }
    sampledChars += chunk.end - chunk.start;
    const chunkText = cleanedText.slice(chunk.start, chunk.end);
    const res = analyzeProseWithSaga(chunkText, {
      sourceDoc,
      spanOffset: chunk.start,
      ...(options.domainPack ? { domainPack: options.domainPack } : {}),
      lexicon: effectiveLexicon,
      carryState,
      contentMode: 'prose',
      skipCodeBlockMasking: true,
    });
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

    const perChunkQuota = Math.max(40, Math.ceil(maxSvoTriples / Math.max(1, selectedChunks.length)));
    let chunkTriplesAdded = 0;
    for (const triple of res.svoTriples) {
      if (svoTriples.length >= maxSvoTriples) break;
      if (chunkTriplesAdded >= perChunkQuota && selectedChunks.length > 4) break;
      const k = `${foldEntityName(triple.subject)}|${triple.predicate}|${foldEntityName(triple.object)}`;
      if (!svoSeen.has(k)) {
        svoSeen.add(k);
        svoTriples.push(triple);
        chunkTriplesAdded += 1;
      }
    }

    for (const nc of res.nounChunks) {
      const k = nc.text.toLowerCase();
      const prev = chunkMap.get(k);
      if (prev) prev.count += nc.count;
      else if (chunkMap.size < 500) chunkMap.set(k, { ...nc, modifiers: [...nc.modifiers] });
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
      const key = foldEntityName(ent.name.trim());
      const prev = entityMap.get(key);
      if (!prev) {
        entityMap.set(key, {
          ...ent,
          aliases: [...(ent.aliases ?? [])],
          mergeCandidates: [...(ent.mergeCandidates ?? [])],
          contextCues: [...(ent.contextCues ?? [])],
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
        if (prev.name !== ent.name) {
          const previous = prev.name;
          const preferred = preferEntitySurface(previous, ent.name);
          const other = preferred === ent.name ? previous : ent.name;
          if (!prev.aliases.includes(other)) {
            prev.aliases.push(other);
            prev.mergeCandidates.push({ name: other, reason: 'accent-or-case' });
          }
          prev.name = preferred;
        }
        for (const alias of ent.aliases ?? []) {
          if (alias !== prev.name && !prev.aliases.includes(alias)) prev.aliases.push(alias);
        }
        if (ent.contextCues?.length) {
          if (!prev.contextCues) prev.contextCues = [];
          for (const cue of ent.contextCues) {
            if (prev.contextCues.length >= 12) break;
            if (!prev.contextCues.includes(cue)) prev.contextCues.push(cue);
          }
        }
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
          if (!Object.prototype.hasOwnProperty.call(prev.fields, fk) && fv) prev.fields[fk] = fv;
        }
        const prevUseful = (prev.evidenceSentences ?? []).some((sentence) => evidenceIsUseful(sentence, prev.name));
        const nextUseful = (ent.evidenceSentences ?? []).some((sentence) => evidenceIsUseful(sentence, ent.name));
        if ((prev.spanStart < 0 || !prevUseful) && ent.spanStart >= 0 && (nextUseful || prev.spanStart < 0)) {
          prev.spanStart = ent.spanStart;
          prev.spanEnd = ent.spanEnd;
          prev.fields.source_start = String(ent.spanStart);
          prev.fields.source_end = String(ent.spanEnd);
        }
      }
    }
    chunksDone += 1;
    yield {
      chunksDone,
      totalChunks: selectedChunks.length,
      entitiesSoFar: entityMap.size,
      triplesSoFar: svoTriples.length,
      sampledChars,
    };
  }

  // Second pass: merge surnames and full names across chunks BEFORE applying entityCap.
  const bookPass = finalizeIngestGraph(Array.from(entityMap.values()), svoTriples, '', {
    surname: true,
    ...(options.domainPack ? { domainPack: options.domainPack } : {}),
    lexicon: effectiveLexicon,
  });
  const rankedEntities = bookPass.entities
    .sort((a, b) => {
      const evDiff = b.evidenceSentences.length - a.evidenceSentences.length;
      if (evDiff !== 0) return evDiff;
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  const entitiesBeforeCap = rankedEntities.length;
  const entities = entityCap ? rankedEntities.slice(0, entityCap) : rankedEntities;
  const mergedTriples = bookPass.svoTriples;

  const keyterms = Array.from(keytermMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);
  const nounChunks = Array.from(chunkMap.values()).slice(0, 120);
  const ingestion = coverageReport({
    fullyRead: fullyRead && !stoppedEarly,
    chunksTotal: allChunks.length,
    chunksRead: chunksDone,
    charsAnalyzed: sampledChars,
    totalChars,
    maxChunks: chunkCap,
    maxEntities: entityCap,
    entitiesBeforeCap,
    entitiesKept: entities.length,
  });
  if (stoppedEarly) ingestion.stopped = true;
  const capNote = fullyRead
    ? 'full document'
    : `CAPPED chunks ${selectedChunks.length}/${allChunks.length}`;

  const contextLines: string[] = [
    `# TEXTACY CHUNKED BOOK CONTEXT (${capNote} | Chunks: ${selectedChunks.length}/${allChunks.length} | Sentences: ${sentenceCount} | Triples: ${mergedTriples.length})`,
    keyterms.length > 0 ? `(|keyterms: "${keyterms.slice(0, 6).map(k => k.term).join(', ')}"|)` : '',
    '',
    ...entities.map(e => `@${e.sigLabel.replace(/[^a-zA-Z0-9]/g, '') || e.sig}:[${e.name}] #${e.sig.toLowerCase()}`),
    '',
    ...mergedTriples.slice(0, 120).map(t => `[[${t.subject}]] >>${t.predicate}>> [[${t.object}]]`),
    ...quotations.slice(0, 40).map(q => `? "${q.quotation}" -> [[${q.speaker}]]`),
  ].filter(Boolean);

  const loreScriptContext = contextLines.join('\n');
  out.result = {
    engine: 'textacy-linguistic-v1',
    sentenceCount,
    tokenCount,
    svoTriples: mergedTriples,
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
    ingestion,
    ...(chunkCodeMeta ? { codeMeta: chunkCodeMeta } : {}),
  };
}
