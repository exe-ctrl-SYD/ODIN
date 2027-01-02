// @target: /packages/core/src/cognition/yggdrasilLexicalGraph.ts [new file] | @lang: typescript | @theory: Fractal Ontologies, Lexical Semantics & Neuro-Symbolic Self-Training
// @intent: Implement Odin's Yggdrasil Fractal Lexical Graph where words/synsets live inside the same container, LoreCard, Link, and DirectedGraphIndex network as world entities, with native [TBD] frontier detection and 3-agent proposal/swarm self-training verification.

import { ALL_RECOGNIZED_SIGILS } from '../cards/nuid';
import { compareCodeUnit } from '../kernel/fixedMath';
import { isReservedSigOrSystemRef } from '../knowledge/huginn/systemBoundaryGuard';
import type {
  LoreTemplateDef,
  TemplateFieldValidationIssue,
  TemplateFieldValidationReport,
} from '../cards/templateRegistry';
import type { TbdHorizonNode } from '../knowledge/huginn/contracts';
import { buildDirectedGraphIndex, type DirectedGraphIndex } from '../knowledge/huginn/graphWalkEngine';
import type {
  CoreCardRecord,
  CoreFieldMeta,
  CoreLinkRecord,
  CoreNodeBoundary,
  CoreProposalRecord,
  CoreWorldState,
  FieldVisibility,
} from '../persistence/store';
import {
  MAX_OVERLAY_CHAIN_DEPTH,
  isContainerBoundaryVisibleToObserver,
} from './containerTree';
import type { UniversalContainer } from '../ucs/schemas';
import {
  computeCognitiveNodeChecksum,
  defaultPermsForBoundaryState,
  type CognitiveNodeIdentity,
  type CognitiveNodeTbdItem,
  type CognitiveNodeView,
} from '../ucs/cognitiveNodeSchema';

/**
 * Explicit integer/milli quantization seam (RT-14).
 * Converts float scoring outputs into deterministic integer milli units before
 * feeding counters, rings, maturity thresholds, or blame predicates.
 */
export function quantizeToMilliInt(
  value: number,
  minMilli?: number,
  maxMilli?: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return minMilli !== undefined ? Math.trunc(minMilli) : 0;
  }
  let q = Math.round(value * 1000);
  if (q === 0) q = 0; // normalize -0
  if (minMilli !== undefined && q < Math.trunc(minMilli)) q = Math.trunc(minMilli);
  if (maxMilli !== undefined && q > Math.trunc(maxMilli)) q = Math.trunc(maxMilli);
  return q;
}

/** Quantizes a normalized [0, 1] unit score into integer [0, 1000] milli units. */
export function quantizeUnitScoreToMilliInt(value: number): number {
  return quantizeToMilliInt(value, 0, 1000);
}

/** Deterministic integer milli multiplication via `Math.imul` (`(aMilli * bMilli) / 1000`). */
export function multiplyMilliInt(aMilli: number, bMilli: number): number {
  const a = Number.isFinite(aMilli) ? Math.trunc(aMilli) : 0;
  const b = Number.isFinite(bMilli) ? Math.trunc(bMilli) : 0;
  const res = Math.trunc(Math.imul(a, b) / 1000);
  return res === 0 ? 0 : res;
}

export type LexicalPos = 'NOUN' | 'PRON' | 'VERB' | 'ADJ' | 'ADV' | 'ADP' | 'CONJ' | 'DET' | 'INTJ';
export const ALL_NINE_LEXICAL_POS: readonly LexicalPos[] = [
  'NOUN',
  'PRON',
  'VERB',
  'ADJ',
  'ADV',
  'ADP',
  'CONJ',
  'DET',
  'INTJ',
] as const;
export type LexicalStatus = 'seed' | 'tbd' | 'provisional' | 'verified' | 'contested';

export function isSeedSynset(node: LexicalSynsetNode | undefined | null): boolean {
  return Boolean(node && (node.status === 'seed' || node.provenance === 'yggdrasil-seed'));
}

export interface ClosedClassGrammarSets {
  readonly determiners: ReadonlySet<string>;
  readonly pronounsSubject: ReadonlySet<string>;
  readonly pronounsPossessive: ReadonlySet<string>;
  readonly pronounsObject: ReadonlySet<string>;
  readonly pronounsAll: ReadonlySet<string>;
  readonly auxiliaries: ReadonlySet<string>;
  readonly prepositions: ReadonlySet<string>;
  readonly coordinatingConjunctions: ReadonlySet<string>;
  readonly subordinatingConjunctions: ReadonlySet<string>;
  readonly conjunctions: ReadonlySet<string>;
  readonly interjections: ReadonlySet<string>;
  readonly negations: ReadonlySet<string>;
}

export interface SigAffinityContributor {
  token: string;
  weight: number;
}

export interface SigAntonymPenalty {
  token: string;
  opposes: string;
  weight: number;
}

export interface SigAffinityScore {
  sig: string;
  score: number;
  scoreMilli?: number;
  directScore: number;
  neighborScore: number;
  antonymPenalty: number;
  contributors: SigAffinityContributor[];
  antonymPenalties: SigAntonymPenalty[];
}

export interface SlotScoringOptions {
  pos: LexicalPos | string;
  targetSig?: string;
  contextTokens?: readonly string[];
  focusTerm?: string;
  roleTag?: string;
  polarity?: 'affirmative' | 'contrast';
  exclude?: readonly string[];
  limit?: number;
  habitBonusFn?: (conceptKey: string) => number;
  troponymOf?: string;
  causes?: string;
  entails?: string;
  derivesFrom?: string;
  register?: LexicalRegister;
  minIntensityMilli?: number;
  maxIntensityMilli?: number;
  requireFrameMatch?: boolean;
}

export interface ScoredSlotCandidate {
  lemma: string;
  synsetId: string;
  pos: LexicalPos;
  sig: string;
  score: number;
  scoreMilli?: number;
  positiveScore: number;
  negativePenalty: number;
  reasons: string[];
}

export type LexicalRegister = 'colloquial' | 'neutral' | 'formal' | 'technical' | 'archaic';

export const LEXICAL_REGISTERS: readonly LexicalRegister[] = [
  'colloquial',
  'neutral',
  'formal',
  'technical',
  'archaic',
] as const;

export const REGISTER_INTENSITY_MIN_MILLI = -1000 as const;
export const REGISTER_INTENSITY_MAX_MILLI = 1000 as const;

export interface LexicalDerivationLink {
  readonly baseId: string;
  readonly affixRuleId: string;
}

export interface LexicalRegisterPolarity {
  readonly register: LexicalRegister;
  readonly intensityMilli: number;
}

export type LexicalFrameWarningCode =
  | 'LS-LEX-FRAME-TARGET-MISSING'
  | 'LS-LEX-FRAME-CYCLE'
  | 'LS-LEX-FRAME-REGISTER';

export interface LexicalFrameWarning {
  readonly code: LexicalFrameWarningCode;
  readonly axis: 'troponymOf' | 'entails' | 'causes' | 'derivesFrom' | 'registerPolarity';
  readonly target?: string;
  readonly message: string;
}

const LEXICAL_REGISTER_LOOKUP: Record<string, LexicalRegister> = Object.assign(
  Object.create(null) as Record<string, LexicalRegister>,
  {
    colloquial: 'colloquial',
    neutral: 'neutral',
    formal: 'formal',
    technical: 'technical',
    archaic: 'archaic',
  },
);

export function clampRegisterIntensityMilli(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  if (rounded === 0) return 0;
  if (rounded < REGISTER_INTENSITY_MIN_MILLI) return REGISTER_INTENSITY_MIN_MILLI;
  if (rounded > REGISTER_INTENSITY_MAX_MILLI) return REGISTER_INTENSITY_MAX_MILLI;
  return rounded;
}

export function normalizeLexicalRegister(raw: string): LexicalRegister | null {
  const clean = toAsciiLower(String(raw ?? '').trim());
  if (!clean) return null;
  return Object.prototype.hasOwnProperty.call(LEXICAL_REGISTER_LOOKUP, clean)
    ? LEXICAL_REGISTER_LOOKUP[clean]
    : null;
}

function normalizeDerivationLink(raw: LexicalDerivationLink | undefined): LexicalDerivationLink | undefined {
  if (!raw || typeof raw.baseId !== 'string' || typeof raw.affixRuleId !== 'string') return undefined;
  const baseId = toAsciiLower(raw.baseId.trim());
  const affixRuleId = toAsciiLower(raw.affixRuleId.trim());
  if (!baseId || !affixRuleId) return undefined;
  return { baseId, affixRuleId };
}

function normalizeRegisterPolarity(raw: LexicalRegisterPolarity | undefined): LexicalRegisterPolarity | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const register = normalizeLexicalRegister(raw.register);
  if (!register) return undefined;
  return {
    register,
    intensityMilli: clampRegisterIntensityMilli(raw.intensityMilli),
  };
}

function normalizeFrameRefList(raw: readonly string[] | undefined): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = toAsciiLower(String(item ?? '').trim());
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out.length > 0 ? out : undefined;
}

export interface LexicalSynsetNode {
  id: string;
  lemma: string;
  pos: LexicalPos;
  gloss: string;
  sig: string;
  hypernymId: string | null;
  hyponymIds: string[];
  meronymPartIds: string[];
  holonymIds: string[];
  synonyms: string[];
  antonyms: string[];
  inflections: string[];
  tags: string[];
  contextCueTags: string[];
  arity?: 0 | 1 | 2 | 3;
  hasSurfaceAnchor?: boolean;
  preconditions?: string[];
  effects?: string[];
  primaryMaterial?: string;
  sizeCategory?: 'Micro' | 'Small' | 'Medium' | 'Large' | 'Colossal' | 'Abstract';
  troponymOf?: string;
  entails?: readonly string[];
  causes?: readonly string[];
  derivesFrom?: LexicalDerivationLink;
  registerPolarity?: LexicalRegisterPolarity;
  status: LexicalStatus;
  provenance: string;
}

export interface LexicalAssimilationProposal {
  lemma: string;
  pos: LexicalPos;
  gloss: string;
  hypernymId?: string | null;
  sig?: string;
  meronymParts?: string[];
  holonyms?: string[];
  synonyms?: string[];
  antonyms?: string[];
  inflections?: string[];
  tags?: string[];
  contextCueTags?: string[];
  arity?: 0 | 1 | 2 | 3;
  hasSurfaceAnchor?: boolean;
  preconditions?: string[];
  effects?: string[];
  primaryMaterial?: string;
  sizeCategory?: LexicalSynsetNode['sizeCategory'];
  troponymOf?: string;
  entails?: readonly string[];
  causes?: readonly string[];
  derivesFrom?: LexicalDerivationLink;
  registerPolarity?: LexicalRegisterPolarity;
  targetSynsetId?: string;
  mergeIntoSynsetId?: string;
  reviewed?: boolean;
  overwrite?: boolean;
  materializeMeronymStubs?: boolean;
  actor?: string;
  branchId?: string;
  rationale?: string;
}

export interface LexicalBranchScore {
  goalScore: number;
  safetyScore: number;
  efficiencyScore: number;
  totalScore: number;
  verdict: 'overwhelming_success' | 'viable' | 'failed';
  reasons: string[];
}

export type LexicalDiagnosticCode =
  | 'LS-LEX-CYCLE'
  | 'LS-LEX-POS'
  | 'LS-LEX-MERONYM'
  | 'LS-LEX-ANTONYM'
  | 'LS-LEX-ARITY'
  | 'LS-LEX-EMPTY'
  | 'LS-LEX-RESERVED'
  | 'LS-LEX-SEED-LOCK'
  | 'LS-LEX-FRAME';

export interface LexicalProposalEvaluation {
  ok: boolean;
  proposalKind: 'card.create' | 'card.update' | 'field.update' | 'entity.merge';
  decision: 'approved' | 'rejected' | 'archived';
  diagnosticCode?: LexicalDiagnosticCode;
  frameWarnings?: LexicalFrameWarning[];
  reasons: string[];
  score: LexicalBranchScore;
  normalizedSynset?: LexicalSynsetNode;
  proposalRecord: CoreProposalRecord;
}

export interface LexicalKnowledgeGapReport {
  word: string;
  isGap: boolean;
  knownSynsets: LexicalSynsetNode[];
  provisionalCard: CoreCardRecord;
  frontierNodes: TbdHorizonNode[];
  proposal: CoreProposalRecord;
  tbdQuestions: string[];
}

export interface LexicalTrainingTrajectoryRecord {
  id: string;
  format: 'sft' | 'dpo';
  source: 'swarm';
  system: string;
  prompt: string;
  chosen: string;
  rejected?: string;
  metadata: Record<string, unknown>;
}

export interface LexicalSpeculativeBranchResult {
  branchId: string;
  actor: string;
  proposal: LexicalAssimilationProposal;
  evaluation: LexicalProposalEvaluation;
}

export interface LexicalSpeculativeSwarmResult {
  word: string;
  batchId: string;
  branches: LexicalSpeculativeBranchResult[];
  winner: {
    branchId: string;
    evaluation: LexicalProposalEvaluation;
    committedSynsetId: string;
    committedCard: CoreCardRecord;
    committedLinks: CoreLinkRecord[];
  } | null;
  rejectedBranches: Array<{
    branchId: string;
    diagnosticCode?: LexicalDiagnosticCode;
    reasons: string[];
  }>;
  trainingRecords: LexicalTrainingTrajectoryRecord[];
}

export interface ResolvedLexicalTaxon {
  sig: string;
  category: string;
  phylum: string;
  inheritedTags: string[];
  meronymParts: string[];
  synset: LexicalSynsetNode;
  chain: LexicalSynsetNode[];
}

export interface YggdrasilWordProfile {
  lemma: string;
  pos: LexicalPos;
  sig: string;
  synsetId: string;
  gloss: string;
  hypernym: string | null;
  meronyms: string[];
  inflections: string[];
  isAnimate: boolean;
  arity?: 0 | 1 | 2 | 3;
  preconditions?: string[];
  effects?: string[];
  primaryMaterial?: string;
  sizeCategory?: LexicalSynsetNode['sizeCategory'];
  troponymOf?: string;
  entails?: readonly string[];
  causes?: readonly string[];
  derivesFrom?: LexicalDerivationLink;
  registerPolarity?: LexicalRegisterPolarity;
}

export interface YggdrasilLexiconSnapshot {
  version: 1;
  synsets: LexicalSynsetNode[];
}

/**
 * Canonical template defining every lexical synset container using the exact
 * `LoreTemplateDef` field/question/path contract used by all Odin cards.
 */
export const YGGDRASIL_LEXICAL_TEMPLATE: LoreTemplateDef = {
  id: 'yggdrasil-lexical-node',
  title: 'Yggdrasil Lexical Synset Container',
  display_name: 'Yggdrasil Lexical Synset (CPT/LAN)',
  category: 'General Purpose',
  sig: 'CPT',
  version: '1.0',
  origin: 'new',
  kind: 'template',
  domains: ['linguistics', 'ontology', 'yggdrasil', 'general'],
  purpose:
    'Represents a word sense inside Yggdrasil as a first-class fractal container with hypernym lineage, meronym parts, lexical groupings, verb valency, and [TBD] self-training questions.',
  sig_status: 'catalog',
  sig_confidence: 'high',
  sections: [
    {
      id: 'lexical_identity',
      title: '1. Lexical Identity & POS',
      fields: [
        {
          id: 'lemma',
          label: 'Canonical Lemma',
          description: 'Normalized base dictionary lemma.',
          type: 'text',
          path: 'yggdrasil-lexical-node.lexical_identity.lemma',
          questions: ['What is the canonical base lemma of this word?'],
          examples: ['poodle', 'jump', 'bank'],
        },
        {
          id: 'pos',
          label: 'Part of Speech',
          description: 'Primary syntactic category (NOUN, PRON, VERB, ADJ, ADV, ADP/PREP, CONJ, DET, INTJ).',
          type: 'text',
          path: 'yggdrasil-lexical-node.lexical_identity.pos',
          questions: ['What part of speech (NOUN, PRON, VERB, ADJ, ADV, ADP/PREP, CONJ, DET, INTJ) does this word sense belong to?'],
          examples: ['NOUN', 'VERB', 'ADJ', 'ADV', 'ADP', 'CONJ', 'DET', 'PRON', 'INTJ'],
        },
        {
          id: 'definition',
          label: 'Canonical Definition',
          description: 'Short unambiguous gloss defining this sense.',
          type: 'text',
          path: 'yggdrasil-lexical-node.lexical_identity.definition',
          questions: ['What is the concise canonical definition (gloss) of this word sense?'],
          examples: ['Propelling oneself off a surface into the air using muscular leg extension.'],
        },
        {
          id: 'resolved_sig',
          label: 'Inherited SIG Code',
          description: 'Odin SIG inherited via taxonomic hypernym climb.',
          type: 'text',
          path: 'yggdrasil-lexical-node.lexical_identity.resolved_sig',
          questions: ['Which of Odin\x27s canonical SIGs does this concept inherit through its taxonomic root?'],
          examples: ['FAU', 'ITM', 'LOC', 'CPT'],
        },
      ],
    },
    {
      id: 'taxonomic_hierarchy',
      title: '2. Taxonomic Hierarchy (Vertical Containers)',
      fields: [
        {
          id: 'hypernym',
          label: 'Parent Hypernym (is-a)',
          description: 'Broader parent container holding this concept.',
          type: 'link',
          path: 'yggdrasil-lexical-node.taxonomic_hierarchy.hypernym',
          links_to: ['CPT', 'FAU', 'FLO', 'ITM', 'LOC', 'REG', 'CHA', 'TEC'],
          questions: ['What broader parent category (hypernym / is-a container) does this word sit inside?'],
          examples: ['dog.n.01', 'move.v.01'],
        },
        {
          id: 'hyponyms',
          label: 'Child Hyponyms',
          description: 'Specific subtypes contained within this concept.',
          type: 'list',
          path: 'yggdrasil-lexical-node.taxonomic_hierarchy.hyponyms',
          questions: ['What more specific subtypes (hyponyms) sit inside this taxonomic container?'],
          examples: ['poodle.n.01', 'wolf.n.01'],
        },
        {
          id: 'phylum_path',
          label: 'Taxonomic Phylum Lineage',
          description: 'Vertical dot-separated lineage climbing up to the category root.',
          type: 'text',
          path: 'yggdrasil-lexical-node.taxonomic_hierarchy.phylum_path',
          questions: ['What is the vertical taxonomic lineage connecting root category down to this word?'],
          examples: ['animal.mammal.carnivore.canine.dog.poodle'],
        },
      ],
    },
    {
      id: 'meronym_composition',
      title: '3. Meronym & Sub-Container Composition',
      fields: [
        {
          id: 'meronym_parts',
          label: 'Meronym Parts (has-part)',
          description: 'Physical components, sub-containers, or sub-phases.',
          type: 'list',
          path: 'yggdrasil-lexical-node.meronym_composition.meronym_parts',
          questions: [
            'What constituent physical parts, sub-containers, or sub-phases (meronyms) make up this entity or action?',
          ],
          examples: ['crouch', 'propel', 'airborne', 'land'],
        },
        {
          id: 'holonym_whole',
          label: 'Holonym Whole (part-of)',
          description: 'Larger composite wholes that contain this part.',
          type: 'list',
          path: 'yggdrasil-lexical-node.meronym_composition.holonym_whole',
          questions: ['What larger whole (holonym) is this entity or phase a part of?'],
          examples: ['canine.n.01', 'blade_weapon.n.01'],
        },
        {
          id: 'primary_material',
          label: 'Primary Material',
          description: 'Physical medium or composition.',
          type: 'text',
          path: 'yggdrasil-lexical-node.meronym_composition.primary_material',
          questions: ['What primary material or medium composes this entity?'],
          examples: ['Organic / Biological', 'Forged Steel'],
        },
      ],
    },
    {
      id: 'lexical_groupings',
      title: '4. Lexical Groupings & Polysemy Cues',
      fields: [
        {
          id: 'synonyms',
          label: 'Synonyms',
          description: 'Equivalent surface forms mapping into this synset ring.',
          type: 'list',
          path: 'yggdrasil-lexical-node.lexical_groupings.synonyms',
          questions: ['Which synonyms share this exact conceptual sense?'],
          examples: ['leap', 'bound', 'vault'],
        },
        {
          id: 'antonyms',
          label: 'Antonyms',
          description: 'Mutually exclusive opposite senses.',
          type: 'list',
          path: 'yggdrasil-lexical-node.lexical_groupings.antonyms',
          questions: ['Which antonyms represent the direct opposite or mutually exclusive state?'],
          examples: ['crouch', 'fall'],
        },
        {
          id: 'context_cues',
          label: 'Polysemy Disambiguation Cues',
          description: 'Context horizon tags selecting this meaning over alternate senses.',
          type: 'list',
          path: 'yggdrasil-lexical-node.lexical_groupings.context_cues',
          questions: ['If this word is polysemous, which surrounding context tags select this specific sense?'],
          examples: ['water', 'river', 'gold', 'vault'],
        },
      ],
    },
    {
      id: 'verb_valency',
      title: '5. Verb Valency & Action Proprioception',
      fields: [
        {
          id: 'arity',
          label: 'Argument Arity',
          description: 'Number of required entity arguments (0, 1, 2, or 3).',
          type: 'number',
          path: 'yggdrasil-lexical-node.verb_valency.arity',
          questions: ['How many entity arguments (0, 1, 2, or 3) does this verb or predicate require?'],
          examples: ['1', '2'],
        },
        {
          id: 'preconditions',
          label: 'Action Preconditions',
          description: 'GOAP/STRIPS conditions required before execution.',
          type: 'list',
          path: 'yggdrasil-lexical-node.verb_valency.preconditions',
          questions: ['What preconditions must hold before this action or verb can execute?'],
          examples: ['grounded', 'path_clear'],
        },
        {
          id: 'effects',
          label: 'Action Effects',
          description: 'Postconditions committed to world state.',
          type: 'list',
          path: 'yggdrasil-lexical-node.verb_valency.effects',
          questions: ['What state changes or postconditions result after this action completes?'],
          examples: ['elevated', 'crossed_gap'],
        },
      ],
    },
    {
      id: 'epistemic_provenance',
      title: '6. Epistemic Status & Self-Training Provenance',
      fields: [
        {
          id: 'lexical_status',
          label: 'Lexical Status',
          description: 'Lifecycle state: seed, tbd, or verified.',
          type: 'text',
          path: 'yggdrasil-lexical-node.epistemic_provenance.status',
          questions: ['Is this entry a verified seed, a [TBD] frontier gap, or a verified self-trained assimilation?'],
          examples: ['verified', 'tbd'],
        },
      ],
    },
  ],
};

const SIG_CATEGORY_LABELS: Record<string, string> = (() => {
  const map = Object.create(null) as Record<string, string>;
  for (const [code, def] of Object.entries(ALL_RECOGNIZED_SIGILS)) {
    map[code] = def.category;
  }
  return map;
})();

const ABSTRACT_META_ROOTS = new Set([
  'entity',
  'organism',
  'object',
  'state_property',
  'act',
  'manner_modifier',
  'spatial_relation',
  'pronoun',
  'clause_connector',
  'specifier',
  'utterance_cue',
]);

const ROOT_SYNSET_IDS = new Set([
  'entity.n.01',
  'act.v.01',
  'state_property.a.01',
  'manner_modifier.r.01',
  'spatial_relation.p.01',
  'pronoun.prn.01',
  'clause_connector.c.01',
  'specifier.d.01',
  'utterance_cue.i.01',
]);

const POS_ALIAS_LOOKUP: Record<string, LexicalPos> = Object.assign(Object.create(null) as Record<string, LexicalPos>, {
  noun: 'NOUN',
  n: 'NOUN',
  propn: 'NOUN',
  proper_noun: 'NOUN',
  pron: 'PRON',
  pronoun: 'PRON',
  prn: 'PRON',
  verb: 'VERB',
  v: 'VERB',
  aux: 'VERB',
  auxiliary: 'VERB',
  adj: 'ADJ',
  adjective: 'ADJ',
  a: 'ADJ',
  adv: 'ADV',
  adverb: 'ADV',
  r: 'ADV',
  adp: 'ADP',
  prep: 'ADP',
  preposition: 'ADP',
  adposition: 'ADP',
  p: 'ADP',
  conj: 'CONJ',
  conjunction: 'CONJ',
  cconj: 'CONJ',
  sconj: 'CONJ',
  c: 'CONJ',
  det: 'DET',
  determiner: 'DET',
  art: 'DET',
  article: 'DET',
  d: 'DET',
  intj: 'INTJ',
  interjection: 'INTJ',
  exclamation: 'INTJ',
  i: 'INTJ',
});

export function normalizeLexicalPos(raw: string): LexicalPos | null {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return null;
  return Object.prototype.hasOwnProperty.call(POS_ALIAS_LOOKUP, clean) ? POS_ALIAS_LOOKUP[clean] : null;
}

export function defaultRootSynsetForPos(pos: LexicalPos): string {
  switch (pos) {
    case 'VERB':
      return 'act.v.01';
    case 'ADJ':
      return 'state_property.a.01';
    case 'ADV':
      return 'manner_modifier.r.01';
    case 'ADP':
      return 'spatial_relation.p.01';
    case 'PRON':
      return 'pronoun.prn.01';
    case 'CONJ':
      return 'clause_connector.c.01';
    case 'DET':
      return 'specifier.d.01';
    case 'INTJ':
      return 'utterance_cue.i.01';
    default:
      return 'entity.n.01';
  }
}

const META_NOISE_MERONYMS = new Set([
  'noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'interjection',
  'word', 'words', 'type', 'kind', 'sort', 'form', 'phase', 'component', 'element', 'concept', 'category',
  'object', 'thing', 'item', 'sense', 'term', 'entity',
]);

const AFFINITY_STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'two', 'three',
  'our', 'out', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how', 'that', 'this',
  'with', 'have', 'has', 'been', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'shall',
  'about', 'above', 'across', 'after', 'against', 'along', 'among', 'around', 'before', 'behind', 'below',
  'beneath', 'beside', 'between', 'beyond', 'during', 'except', 'inside', 'into', 'near', 'onto', 'outside',
  'over', 'past', 'since', 'through', 'throughout', 'toward', 'under', 'underneath', 'until', 'upon',
  'within', 'without', 'than', 'then', 'them', 'they', 'their', 'theirs', 'there', 'these', 'those',
  'she', 'him', 'his', 'hers', 'its', 'itself', 'themselves', 'ourselves', 'yourself', 'myself',
  'such', 'some', 'any', 'each', 'every', 'both', 'few', 'many', 'more', 'most', 'much', 'several',
  'other', 'another', 'same', 'own', 'only', 'also', 'even', 'just', 'still', 'very', 'well', 'often',
  'usually', 'typically', 'generally', 'especially', 'sometimes', 'always', 'never', 'here', 'whereby',
  'being', 'having', 'doing', 'making', 'used', 'using', 'use', 'uses', 'made', 'make', 'makes',
  'type', 'kind', 'sort', 'form', 'way', 'ways', 'thing', 'things', 'something', 'someone', 'anything',
  'everything', 'nothing', 'noun', 'verb', 'adj', 'adv', 'adp', 'prep', 'pron', 'conj', 'det', 'intj',
  'word', 'words', 'refers', 'refer', 'amount', 'quantity', 'number', 'state', 'condition', 'process',
  'action', 'act', 'acts', 'entity', 'object', 'concept', 'category', 'group', 'part', 'parts', 'unit', 'units',
  'point', 'points', 'position', 'matter', 'happens', 'change', 'changing', 'specific', 'particular', 'general',
  'different', 'certain', 'example', 'context', 'sense', 'term', 'definition', 'means', 'describes',
  'indicates', 'indicating', 'specifies', 'represents', 'denoting', 'expressing', 'marking', 'phase',
  'component', 'element', 'unlinked', 'linked', 'anchored', 'fr' + 'om', 'nor', 'yet', 'per', 'via', 'non', 'etc',
]);

const SIG_NEIGHBORHOODS: Record<string, ReadonlyArray<{ sig: string; weight: number }>> = Object.assign(
  Object.create(null) as Record<string, ReadonlyArray<{ sig: string; weight: number }>>,
  {
    FLO: [{ sig: 'ECO', weight: 0.35 }, { sig: 'REG', weight: 0.2 }, { sig: 'CUI', weight: 0.15 }],
    FAU: [{ sig: 'ECO', weight: 0.35 }, { sig: 'RAC', weight: 0.25 }, { sig: 'BEI', weight: 0.25 }],
    ECO: [{ sig: 'FLO', weight: 0.3 }, { sig: 'FAU', weight: 0.3 }, { sig: 'REG', weight: 0.3 }, { sig: 'LOC', weight: 0.2 }],
    LOC: [{ sig: 'REG', weight: 0.35 }, { sig: 'ECO', weight: 0.25 }, { sig: 'WLD', weight: 0.2 }],
    REG: [{ sig: 'LOC', weight: 0.35 }, { sig: 'ECO', weight: 0.3 }, { sig: 'WLD', weight: 0.25 }, { sig: 'FLO', weight: 0.15 }],
    ITM: [{ sig: 'ARF', weight: 0.35 }, { sig: 'TEC', weight: 0.25 }, { sig: 'MEC', weight: 0.25 }],
    ARF: [{ sig: 'ITM', weight: 0.35 }, { sig: 'LOR', weight: 0.25 }, { sig: 'MGS', weight: 0.2 }],
    TEC: [{ sig: 'MOD', weight: 0.35 }, { sig: 'ITM', weight: 0.25 }, { sig: 'MEC', weight: 0.25 }, { sig: 'BIO', weight: 0.2 }],
    MOD: [{ sig: 'TEC', weight: 0.35 }, { sig: 'PRJ', weight: 0.25 }, { sig: 'SKL', weight: 0.2 }],
    CHA: [{ sig: 'PER', weight: 0.4 }, { sig: 'FAC', weight: 0.2 }, { sig: 'ORG', weight: 0.2 }],
    PER: [{ sig: 'CHA', weight: 0.4 }, { sig: 'ORG', weight: 0.25 }, { sig: 'REF', weight: 0.15 }],
    ORG: [{ sig: 'FAC', weight: 0.4 }, { sig: 'PRJ', weight: 0.25 }, { sig: 'GOV', weight: 0.25 }],
    FAC: [{ sig: 'ORG', weight: 0.4 }, { sig: 'GOV', weight: 0.25 }, { sig: 'CHA', weight: 0.15 }],
    CUI: [{ sig: 'FLO', weight: 0.2 }, { sig: 'ITM', weight: 0.2 }, { sig: 'SKL', weight: 0.15 }],
    LOR: [{ sig: 'EVN', weight: 0.3 }, { sig: 'REF', weight: 0.25 }, { sig: 'WLD', weight: 0.2 }],
  },
);

function hasOwn<T>(obj: Record<string, T>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function normalizeToken(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function toNuidSegment(raw: string): string {
  const clean = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return (clean || 'TERM').slice(0, 10);
}

function dedupeStrings(items: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const clean = String(raw ?? '').trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function posSuffix(pos: LexicalPos): string {
  if (pos === 'VERB') return 'v';
  if (pos === 'ADJ') return 'a';
  if (pos === 'ADV') return 'r';
  if (pos === 'ADP') return 'p';
  if (pos === 'PRON') return 'prn';
  if (pos === 'CONJ') return 'c';
  if (pos === 'DET') return 'd';
  if (pos === 'INTJ') return 'i';
  return 'n';
}

const ANIMATE_SIG_SET = new Set(['CHA', 'PER', 'FAU', 'NPC', 'FOE', 'DEI', 'RAC']);

function generateRegularInflections(lemma: string, pos: LexicalPos): string[] {
  const clean = lemma.trim().toLowerCase();
  if (clean.length < 2 || !/^[a-z]+$/.test(clean)) return [];
  const out: string[] = [];
  if (pos === 'NOUN') {
    if (/(?:s|sh|ch|x|z)$/.test(clean)) out.push(`${clean}es`);
    else if (/[^aeiou]y$/.test(clean)) out.push(`${clean.slice(0, -1)}ies`);
    else out.push(`${clean}s`);
  } else if (pos === 'VERB') {
    if (/[^aeiou]y$/.test(clean)) {
      const stem = clean.slice(0, -1);
      out.push(`${stem}ies`, `${stem}ied`, `${clean}ing`);
    } else if (/(?:s|sh|ch|x|z|o)$/.test(clean)) {
      out.push(`${clean}es`, `${clean}ed`, `${clean}ing`);
    } else if (clean.endsWith('e') && !/(?:ee|ye|oe)$/.test(clean)) {
      out.push(`${clean}s`, `${clean}d`, `${clean.slice(0, -1)}ing`);
    } else {
      out.push(`${clean}s`, `${clean}ed`, `${clean}ing`);
    }
  } else if (pos === 'ADJ' && clean.length <= 9) {
    if (/[^aeiou]y$/.test(clean)) {
      const stem = clean.slice(0, -1);
      out.push(`${stem}ier`, `${stem}iest`);
    } else if (clean.endsWith('e')) {
      out.push(`${clean}r`, `${clean}st`);
    } else {
      out.push(`${clean}er`, `${clean}est`);
    }
  }
  return dedupeStrings(out).filter((w) => w !== clean);
}

interface SeedInit {
  id: string;
  lemma: string;
  pos: LexicalPos;
  gloss: string;
  sig: string;
  hypernymId: string | null;
  meronymPartIds?: string[];
  holonymIds?: string[];
  synonyms?: string[];
  antonyms?: string[];
  inflections?: string[];
  tags?: string[];
  contextCueTags?: string[];
  arity?: 0 | 1 | 2 | 3;
  hasSurfaceAnchor?: boolean;
  preconditions?: string[];
  effects?: string[];
  primaryMaterial?: string;
  sizeCategory?: LexicalSynsetNode['sizeCategory'];
  troponymOf?: string;
  entails?: readonly string[];
  causes?: readonly string[];
  derivesFrom?: LexicalDerivationLink;
  registerPolarity?: LexicalRegisterPolarity;
}

/**
 * Pure ASCII-only lowercase helper for synset IDs, SIGs, and code-dialect keys.
 * Leaves non-ASCII characters (e.g. Turkish `İ` U+0130) untouched so locale-sensitive
 * multi-code-unit expansion never causes bucket mismatches under `tr_TR.UTF-8`.
 */
export function toAsciiLower(value: string): string {
  const s = String(value ?? '');
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : s[i];
  }
  return out;
}

function mkSeed(s: SeedInit): LexicalSynsetNode {
  const troponymOf = s.troponymOf ? toAsciiLower(s.troponymOf.trim()) : undefined;
  const entails = normalizeFrameRefList(s.entails);
  const causes = normalizeFrameRefList(s.causes);
  const derivesFrom = normalizeDerivationLink(s.derivesFrom);
  const registerPolarity = normalizeRegisterPolarity(s.registerPolarity);
  return {
    id: toAsciiLower(s.id),
    lemma: normalizeToken(s.lemma),
    pos: s.pos,
    gloss: s.gloss,
    sig: s.sig.toUpperCase(),
    hypernymId: s.hypernymId ? toAsciiLower(s.hypernymId) : null,
    hyponymIds: [],
    meronymPartIds: dedupeStrings(s.meronymPartIds ?? []),
    holonymIds: dedupeStrings(s.holonymIds ?? []),
    synonyms: dedupeStrings(s.synonyms ?? []),
    antonyms: dedupeStrings(s.antonyms ?? []),
    inflections: dedupeStrings(s.inflections ?? []),
    tags: dedupeStrings(s.tags ?? []),
    contextCueTags: dedupeStrings(s.contextCueTags ?? []),
    ...(s.arity !== undefined ? { arity: s.arity } : {}),
    ...(s.hasSurfaceAnchor !== undefined ? { hasSurfaceAnchor: s.hasSurfaceAnchor } : {}),
    ...(s.preconditions ? { preconditions: dedupeStrings(s.preconditions) } : {}),
    ...(s.effects ? { effects: dedupeStrings(s.effects) } : {}),
    ...(s.primaryMaterial ? { primaryMaterial: s.primaryMaterial } : {}),
    ...(s.sizeCategory ? { sizeCategory: s.sizeCategory } : {}),
    ...(troponymOf ? { troponymOf } : {}),
    ...(entails ? { entails } : {}),
    ...(causes ? { causes } : {}),
    ...(derivesFrom ? { derivesFrom } : {}),
    ...(registerPolarity ? { registerPolarity } : {}),
    status: 'seed',
    provenance: 'yggdrasil-seed',
  };
}

const SEED_SYNSETS: readonly LexicalSynsetNode[] = [
  // ── Taxonomic Meta-Roots & Fauna Chain ───────────────────────────────────
  mkSeed({
    id: 'entity.n.01',
    lemma: 'entity',
    pos: 'NOUN',
    gloss: 'Something having distinct, independent existence.',
    sig: 'CPT',
    hypernymId: null,
    tags: ['entity', 'ontology'],
  }),
  mkSeed({
    id: 'organism.n.01',
    lemma: 'organism',
    pos: 'NOUN',
    gloss: 'Living biological system capable of response and growth.',
    sig: 'FAU',
    hypernymId: 'entity.n.01',
    tags: ['living', 'organic', 'biological'],
    primaryMaterial: 'Organic / Biological',
  }),
  mkSeed({
    id: 'animal.n.01',
    lemma: 'animal',
    pos: 'NOUN',
    gloss: 'Multicellular motile heterotrophic organism.',
    sig: 'FAU',
    hypernymId: 'organism.n.01',
    meronymPartIds: ['head.n.01', 'limb.n.01'],
    synonyms: ['beast', 'creature', 'fauna'],
    inflections: ['animals', 'creatures', 'beasts'],
    tags: ['fauna', 'animal', 'wildlife'],
    primaryMaterial: 'Organic / Biological',
  }),
  mkSeed({
    id: 'head.n.01',
    lemma: 'head',
    pos: 'NOUN',
    gloss: 'Upper or anterior body part containing sensory organs and brain.',
    sig: 'PHY',
    hypernymId: 'object.n.01',
    holonymIds: ['animal.n.01', 'person.n.01'],
    inflections: ['heads'],
    tags: ['anatomy', 'sensory'],
  }),
  mkSeed({
    id: 'limb.n.01',
    lemma: 'limb',
    pos: 'NOUN',
    gloss: 'Jointed appendage used for locomotion or grasping.',
    sig: 'PHY',
    hypernymId: 'object.n.01',
    holonymIds: ['animal.n.01'],
    inflections: ['limbs'],
    tags: ['anatomy', 'locomotion'],
  }),
  mkSeed({
    id: 'hand.n.01',
    lemma: 'hand',
    pos: 'NOUN',
    gloss: 'Prehensile terminal appendage of a forelimb.',
    sig: 'PHY',
    hypernymId: 'limb.n.01',
    holonymIds: ['person.n.01'],
    inflections: ['hands'],
    tags: ['anatomy', 'manipulator'],
  }),
  mkSeed({
    id: 'heart.n.01',
    lemma: 'heart',
    pos: 'NOUN',
    gloss: 'Muscular circulatory pump.',
    sig: 'PHY',
    hypernymId: 'object.n.01',
    holonymIds: ['person.n.01'],
    tags: ['anatomy', 'vital'],
  }),
  mkSeed({
    id: 'mammal.n.01',
    lemma: 'mammal',
    pos: 'NOUN',
    gloss: 'Warm-blooded vertebrate having hair or fur.',
    sig: 'FAU',
    hypernymId: 'animal.n.01',
    inflections: ['mammals'],
    tags: ['mammal', 'vertebrate'],
  }),
  mkSeed({
    id: 'carnivore.n.01',
    lemma: 'carnivore',
    pos: 'NOUN',
    gloss: 'Terrestrial or marine mammal adapted primarily for predation.',
    sig: 'FAU',
    hypernymId: 'mammal.n.01',
    inflections: ['carnivores'],
    tags: ['carnivore', 'predator'],
  }),
  mkSeed({
    id: 'canine.n.01',
    lemma: 'canine',
    pos: 'NOUN',
    gloss: 'Digitigrade carnivorous mammal of family Canidae.',
    sig: 'FAU',
    hypernymId: 'carnivore.n.01',
    meronymPartIds: ['muzzle.n.01', 'paw.n.01', 'tail.n.01', 'fur.n.01'],
    synonyms: ['canid'],
    inflections: ['canines', 'canids'],
    tags: ['canine', 'pack', 'tracker'],
  }),
  mkSeed({
    id: 'muzzle.n.01',
    lemma: 'muzzle',
    pos: 'NOUN',
    gloss: 'Projecting jaws and nose of an animal.',
    sig: 'PHY',
    hypernymId: 'head.n.01',
    holonymIds: ['canine.n.01'],
    inflections: ['muzzles'],
    tags: ['anatomy', 'canine'],
  }),
  mkSeed({
    id: 'paw.n.01',
    lemma: 'paw',
    pos: 'NOUN',
    gloss: 'Cushioned clawed foot of a quadruped mammal.',
    sig: 'PHY',
    hypernymId: 'limb.n.01',
    holonymIds: ['canine.n.01', 'feline.n.01'],
    inflections: ['paws'],
    tags: ['anatomy', 'foot'],
  }),
  mkSeed({
    id: 'tail.n.01',
    lemma: 'tail',
    pos: 'NOUN',
    gloss: 'Flexible posterior caudal appendage.',
    sig: 'PHY',
    hypernymId: 'limb.n.01',
    holonymIds: ['canine.n.01', 'feline.n.01'],
    inflections: ['tails'],
    tags: ['anatomy', 'balance'],
  }),
  mkSeed({
    id: 'fur.n.01',
    lemma: 'fur',
    pos: 'NOUN',
    gloss: 'Dense insulating coat of hair covering mammal skin.',
    sig: 'PHY',
    hypernymId: 'object.n.01',
    holonymIds: ['canine.n.01'],
    tags: ['coat', 'insulation'],
  }),
  mkSeed({
    id: 'dog.n.01',
    lemma: 'dog',
    pos: 'NOUN',
    gloss: 'Domesticated pack canine bred for companionship, herding, or hunting.',
    sig: 'FAU',
    hypernymId: 'canine.n.01',
    synonyms: ['hound', 'domestic_dog'],
    inflections: ['dogs', 'hounds'],
    tags: ['dog', 'domestic', 'companion'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'poodle.n.01',
    lemma: 'poodle',
    pos: 'NOUN',
    gloss: 'Intelligent curly-coated dog breed originally bred as a water retriever.',
    sig: 'FAU',
    hypernymId: 'dog.n.01',
    inflections: ['poodles'],
    tags: ['breed', 'curly_coat', 'retriever'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'wolf.n.01',
    lemma: 'wolf',
    pos: 'NOUN',
    gloss: 'Wild apex pack canine native to forests and tundra.',
    sig: 'FAU',
    hypernymId: 'canine.n.01',
    inflections: ['wolves'],
    tags: ['wild', 'pack', 'apex'],
    sizeCategory: 'Medium',
  }),
  mkSeed({
    id: 'shepherd.n.01',
    lemma: 'shepherd_dog',
    pos: 'NOUN',
    gloss: 'Herding dog bred to guard and guide flocks.',
    sig: 'FAU',
    hypernymId: 'dog.n.01',
    synonyms: ['sheepdog'],
    tags: ['herding', 'breed'],
    sizeCategory: 'Medium',
  }),
  mkSeed({
    id: 'terrier.n.01',
    lemma: 'terrier',
    pos: 'NOUN',
    gloss: 'Small tenacious dog breed suited to burrowing quarry.',
    sig: 'FAU',
    hypernymId: 'dog.n.01',
    inflections: ['terriers'],
    tags: ['breed', 'burrowing'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'feline.n.01',
    lemma: 'feline',
    pos: 'NOUN',
    gloss: 'Lithesome stalking carnivorous mammal with retractile claws.',
    sig: 'FAU',
    hypernymId: 'carnivore.n.01',
    meronymPartIds: ['claw.n.01', 'whisker.n.01', 'paw.n.01', 'tail.n.01'],
    synonyms: ['felid'],
    tags: ['feline', 'stealth', 'predator'],
  }),
  mkSeed({
    id: 'claw.n.01',
    lemma: 'claw',
    pos: 'NOUN',
    gloss: 'Curved keratinous talon at the tip of a digit.',
    sig: 'PHY',
    hypernymId: 'limb.n.01',
    holonymIds: ['feline.n.01'],
    inflections: ['claws'],
    tags: ['anatomy'],
  }),
  mkSeed({
    id: 'whisker.n.01',
    lemma: 'whisker',
    pos: 'NOUN',
    gloss: 'Tactile vibrissa along the face.',
    sig: 'PHY',
    hypernymId: 'head.n.01',
    holonymIds: ['feline.n.01'],
    inflections: ['whiskers'],
    tags: ['anatomy', 'sensory'],
  }),
  mkSeed({
    id: 'cat.n.01',
    lemma: 'cat',
    pos: 'NOUN',
    gloss: 'Small domesticated feline.',
    sig: 'FAU',
    hypernymId: 'feline.n.01',
    inflections: ['cats'],
    tags: ['domestic', 'pet'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'lion.n.01',
    lemma: 'lion',
    pos: 'NOUN',
    gloss: 'Large social predatory cat inhabiting savannas.',
    sig: 'FAU',
    hypernymId: 'feline.n.01',
    inflections: ['lions'],
    tags: ['apex', 'wild'],
    sizeCategory: 'Medium',
  }),
  mkSeed({
    id: 'bird.n.01',
    lemma: 'bird',
    pos: 'NOUN',
    gloss: 'Feathered winged egg-laying vertebrate.',
    sig: 'FAU',
    hypernymId: 'animal.n.01',
    meronymPartIds: ['wing.n.01', 'beak.n.01', 'feather.n.01'],
    synonyms: ['avian'],
    inflections: ['birds'],
    tags: ['avian', 'flight', 'fauna'],
  }),
  mkSeed({
    id: 'wing.n.01',
    lemma: 'wing',
    pos: 'NOUN',
    gloss: 'Paired aerofoil forelimb for flight.',
    sig: 'PHY',
    hypernymId: 'limb.n.01',
    holonymIds: ['bird.n.01'],
    inflections: ['wings'],
    tags: ['flight', 'anatomy'],
  }),
  mkSeed({
    id: 'beak.n.01',
    lemma: 'beak',
    pos: 'NOUN',
    gloss: 'Horny projecting jaw of a bird.',
    sig: 'PHY',
    hypernymId: 'head.n.01',
    holonymIds: ['bird.n.01'],
    inflections: ['beaks'],
    tags: ['anatomy'],
  }),
  mkSeed({
    id: 'feather.n.01',
    lemma: 'feather',
    pos: 'NOUN',
    gloss: 'Plumed epidermal outgrowth aiding flight and insulation.',
    sig: 'PHY',
    hypernymId: 'object.n.01',
    holonymIds: ['bird.n.01'],
    inflections: ['feathers'],
    tags: ['plumage'],
  }),
  mkSeed({
    id: 'raven.n.01',
    lemma: 'raven',
    pos: 'NOUN',
    gloss: 'Large black corvid known for intelligence and memory.',
    sig: 'FAU',
    hypernymId: 'bird.n.01',
    synonyms: ['crow', 'corvid'],
    inflections: ['ravens'],
    tags: ['corvid', 'flight'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'crane.n.01',
    lemma: 'crane',
    pos: 'NOUN',
    gloss: 'Tall long-legged wading bird frequenting marshes and lakes.',
    sig: 'FAU',
    hypernymId: 'bird.n.01',
    inflections: ['cranes'],
    tags: ['bird', 'wading', 'wetland'],
    contextCueTags: ['bird', 'wetland', 'marsh', 'lake', 'flock', 'feather', 'wing', 'fauna', 'animal'],
    sizeCategory: 'Small',
  }),

  // ── Flora Taxonomic Chain ────────────────────────────────────────────────
  mkSeed({
    id: 'plant.n.01',
    lemma: 'plant',
    pos: 'NOUN',
    gloss: 'Photosynthetic multicellular flora anchored in soil or water.',
    sig: 'FLO',
    hypernymId: 'organism.n.01',
    meronymPartIds: ['root.n.01', 'stem.n.01', 'leaf.n.01'],
    synonyms: ['flora', 'vegetation'],
    inflections: ['plants'],
    tags: ['flora', 'botanical', 'photosynthetic'],
    primaryMaterial: 'Cellulose / Botanical',
  }),
  mkSeed({
    id: 'root.n.01',
    lemma: 'root',
    pos: 'NOUN',
    gloss: 'Subterranean anchoring and nutrient-absorbing organ of a plant.',
    sig: 'FLO',
    hypernymId: 'object.n.01',
    holonymIds: ['plant.n.01'],
    inflections: ['roots'],
    tags: ['botanical'],
  }),
  mkSeed({
    id: 'stem.n.01',
    lemma: 'stem',
    pos: 'NOUN',
    gloss: 'Supporting vascular axis of a plant.',
    sig: 'FLO',
    hypernymId: 'object.n.01',
    holonymIds: ['plant.n.01'],
    inflections: ['stems'],
    tags: ['botanical'],
  }),
  mkSeed({
    id: 'leaf.n.01',
    lemma: 'leaf',
    pos: 'NOUN',
    gloss: 'Foliar photosynthetic blade attached to a stem or branch.',
    sig: 'FLO',
    hypernymId: 'object.n.01',
    holonymIds: ['plant.n.01'],
    inflections: ['leaves'],
    tags: ['foliage'],
  }),
  mkSeed({
    id: 'tree.n.01',
    lemma: 'tree',
    pos: 'NOUN',
    gloss: 'Perennial woody plant with a single main trunk and spreading canopy.',
    sig: 'FLO',
    hypernymId: 'plant.n.01',
    meronymPartIds: ['bark.n.01', 'branch.n.01', 'trunk.n.01'],
    inflections: ['trees'],
    tags: ['woodland', 'timber', 'canopy'],
    sizeCategory: 'Large',
  }),
  mkSeed({
    id: 'bark.n.01',
    lemma: 'bark',
    pos: 'NOUN',
    gloss: 'Protective outer woody sheath of a tree trunk and branches.',
    sig: 'FLO',
    hypernymId: 'object.n.01',
    holonymIds: ['tree.n.01'],
    tags: ['timber', 'sheath'],
  }),
  mkSeed({
    id: 'branch.n.01',
    lemma: 'branch',
    pos: 'NOUN',
    gloss: 'Secondary woody limb diverging from a tree trunk.',
    sig: 'FLO',
    hypernymId: 'object.n.01',
    holonymIds: ['tree.n.01'],
    inflections: ['branches'],
    tags: ['timber', 'canopy'],
  }),
  mkSeed({
    id: 'trunk.n.01',
    lemma: 'trunk',
    pos: 'NOUN',
    gloss: 'Primary structural wooden stem of a tree.',
    sig: 'FLO',
    hypernymId: 'stem.n.01',
    holonymIds: ['tree.n.01'],
    inflections: ['trunks'],
    tags: ['timber'],
  }),
  mkSeed({
    id: 'oak.n.01',
    lemma: 'oak',
    pos: 'NOUN',
    gloss: 'Dense hardwood deciduous tree bearing acorns.',
    sig: 'FLO',
    hypernymId: 'tree.n.01',
    inflections: ['oaks'],
    tags: ['hardwood', 'forest'],
    sizeCategory: 'Large',
  }),
  mkSeed({
    id: 'pine.n.01',
    lemma: 'pine',
    pos: 'NOUN',
    gloss: 'Resinous evergreen conifer bearing needle clusters.',
    sig: 'FLO',
    hypernymId: 'tree.n.01',
    inflections: ['pines'],
    tags: ['conifer', 'evergreen'],
    sizeCategory: 'Large',
  }),
  mkSeed({
    id: 'herb.n.01',
    lemma: 'herb',
    pos: 'NOUN',
    gloss: 'Aromatic or medicinal non-woody plant.',
    sig: 'FLO',
    hypernymId: 'plant.n.01',
    inflections: ['herbs'],
    tags: ['medicinal', 'alchemy'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'nightshade.n.01',
    lemma: 'nightshade',
    pos: 'NOUN',
    gloss: 'Alkaloid-bearing flowering herb often toxic or narcotic.',
    sig: 'FLO',
    hypernymId: 'herb.n.01',
    tags: ['toxic', 'alchemy'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'moss.n.01',
    lemma: 'moss',
    pos: 'NOUN',
    gloss: 'Low damp bryophyte carpeting stone or bark.',
    sig: 'FLO',
    hypernymId: 'plant.n.01',
    tags: ['damp', 'forest'],
    sizeCategory: 'Micro',
  }),

  // ── Artifacts, Weapons, Tools, Containers & Tech Chain ───────────────────
  mkSeed({
    id: 'object.n.01',
    lemma: 'object',
    pos: 'NOUN',
    gloss: 'Tangible physical entity occupying space.',
    sig: 'ITM',
    hypernymId: 'entity.n.01',
    tags: ['physical', 'tangible'],
  }),
  mkSeed({
    id: 'artifact.n.01',
    lemma: 'artifact',
    pos: 'NOUN',
    gloss: 'Engineered or crafted physical object.',
    sig: 'ITM',
    hypernymId: 'object.n.01',
    tags: ['crafted', 'equipment'],
  }),
  mkSeed({
    id: 'weapon.n.01',
    lemma: 'weapon',
    pos: 'NOUN',
    gloss: 'Instrument designed for offense or defense in combat.',
    sig: 'ITM',
    hypernymId: 'artifact.n.01',
    tags: ['weapon', 'martial', 'gear'],
  }),
  mkSeed({
    id: 'blade_weapon.n.01',
    lemma: 'edged_weapon',
    pos: 'NOUN',
    gloss: 'Handheld cutting or thrusting weapon mounted on a hilt or haft.',
    sig: 'ITM',
    hypernymId: 'weapon.n.01',
    meronymPartIds: ['blade.n.01', 'hilt.n.01', 'pommel.n.01'],
    primaryMaterial: 'Forged Steel',
    tags: ['edged', 'steel', 'martial'],
  }),
  mkSeed({
    id: 'blade.n.01',
    lemma: 'blade',
    pos: 'NOUN',
    gloss: 'Flat sharpened metal cutting edge.',
    sig: 'ITM',
    hypernymId: 'object.n.01',
    holonymIds: ['blade_weapon.n.01'],
    inflections: ['blades'],
    tags: ['steel', 'edge'],
  }),
  mkSeed({
    id: 'hilt.n.01',
    lemma: 'hilt',
    pos: 'NOUN',
    gloss: 'Grip and crossguard assembly of a bladed weapon.',
    sig: 'ITM',
    hypernymId: 'object.n.01',
    holonymIds: ['blade_weapon.n.01'],
    inflections: ['hilts'],
    tags: ['grip', 'guard'],
  }),
  mkSeed({
    id: 'pommel.n.01',
    lemma: 'pommel',
    pos: 'NOUN',
    gloss: 'Counterweight knob terminating a weapon grip.',
    sig: 'ITM',
    hypernymId: 'object.n.01',
    holonymIds: ['blade_weapon.n.01'],
    inflections: ['pommels'],
    tags: ['counterweight'],
  }),
  mkSeed({
    id: 'sword.n.01',
    lemma: 'sword',
    pos: 'NOUN',
    gloss: 'Long double- or single-edged bladed sidearm.',
    sig: 'ITM',
    hypernymId: 'blade_weapon.n.01',
    synonyms: ['broadsword', 'longsword', 'rapier', 'scimitar'],
    inflections: ['swords', 'longswords'],
    tags: ['sword', 'sidearm'],
  }),
  mkSeed({
    id: 'dagger.n.01',
    lemma: 'dagger',
    pos: 'NOUN',
    gloss: 'Short pointed thrusting blade.',
    sig: 'ITM',
    hypernymId: 'blade_weapon.n.01',
    synonyms: ['dirk', 'stiletto'],
    inflections: ['daggers'],
    tags: ['concealable', 'knife'],
    sizeCategory: 'Small',
  }),
  mkSeed({
    id: 'halberd.n.01',
    lemma: 'halberd',
    pos: 'NOUN',
    gloss: 'Two-handed polearm combining an axe blade, pike tip, and hook.',
    sig: 'ITM',
    hypernymId: 'blade_weapon.n.01',
    synonyms: ['poleaxe', 'glaive'],
    inflections: ['halberds'],
    tags: ['polearm', 'reach'],
    sizeCategory: 'Large',
  }),
  mkSeed({
    id: 'axe.n.01',
    lemma: 'axe',
    pos: 'NOUN',
    gloss: 'Chopping wedge mounted perpendicularly on a wooden haft.',
    sig: 'ITM',
    hypernymId: 'weapon.n.01',
    synonyms: ['battleaxe', 'hatchet'],
    inflections: ['axes'],
    tags: ['chopping'],
  }),
  mkSeed({
    id: 'tool.n.01',
    lemma: 'tool',
    pos: 'NOUN',
    gloss: 'Handheld implement engineered to perform mechanical or scientific work.',
    sig: 'ITM',
    hypernymId: 'artifact.n.01',
    inflections: ['tools'],
    tags: ['tool', 'instrument'],
  }),
  mkSeed({
    id: 'alembic.n.01',
    lemma: 'alembic',
    pos: 'NOUN',
    gloss: 'Alchemical glass and copper apparatus used for distillation.',
    sig: 'ITM',
    hypernymId: 'tool.n.01',
    inflections: ['alembics'],
    tags: ['alchemy', 'distillation', 'glassware'],
    primaryMaterial: 'Annealed Glass & Copper',
  }),
  mkSeed({
    id: 'lantern.n.01',
    lemma: 'lantern',
    pos: 'NOUN',
    gloss: 'Enclosed portable lamp with protective transparent housing.',
    sig: 'ITM',
    hypernymId: 'tool.n.01',
    inflections: ['lanterns'],
    tags: ['light', 'signal'],
  }),
  mkSeed({
    id: 'compass.n.01',
    lemma: 'compass',
    pos: 'NOUN',
    gloss: 'Magnetized needle instrument indicating geographic cardinal bearings.',
    sig: 'ITM',
    hypernymId: 'tool.n.01',
    inflections: ['compasses'],
    tags: ['navigation', 'bearings'],
  }),
  mkSeed({
    id: 'container.n.01',
    lemma: 'container',
    pos: 'NOUN',
    gloss: 'Hollow physical receptacle designed to enclose or store items.',
    sig: 'ITM',
    hypernymId: 'artifact.n.01',
    synonyms: ['vessel', 'receptacle'],
    inflections: ['containers', 'vessels'],
    tags: ['container', 'storage'],
  }),
  mkSeed({ id: 'basket.n.01', lemma: 'basket', pos: 'NOUN', gloss: 'Woven carrying receptacle.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['baskets'] }),
  mkSeed({ id: 'box.n.01', lemma: 'box', pos: 'NOUN', gloss: 'Rigid rectangular storage enclosure.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['boxes'] }),
  mkSeed({ id: 'chest.n.01', lemma: 'chest', pos: 'NOUN', gloss: 'Strong lidded trunk for valuables.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['chests'] }),
  mkSeed({ id: 'safe.n.01', lemma: 'safe', pos: 'NOUN', gloss: 'Lockable reinforced security vault.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['safes'] }),
  mkSeed({ id: 'cabinet.n.01', lemma: 'cabinet', pos: 'NOUN', gloss: 'Compartmentalized storage cupboard.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['cabinets'] }),
  mkSeed({ id: 'pouch.n.01', lemma: 'pouch', pos: 'NOUN', gloss: 'Small flexible drawstring bag.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['pouches'] }),
  mkSeed({ id: 'drawer.n.01', lemma: 'drawer', pos: 'NOUN', gloss: 'Sliding compartment inside furniture.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['drawers'] }),
  mkSeed({ id: 'crate.n.01', lemma: 'crate', pos: 'NOUN', gloss: 'Slatted timber shipping box.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['crates'] }),
  mkSeed({ id: 'tray.n.01', lemma: 'tray', pos: 'NOUN', gloss: 'Flat shallow rimmed carrier.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['trays'] }),
  mkSeed({ id: 'cooler.n.01', lemma: 'cooler', pos: 'NOUN', gloss: 'Thermally insulated cold storage container.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['coolers'] }),
  mkSeed({ id: 'bottle.n.01', lemma: 'bottle', pos: 'NOUN', gloss: 'Narrow-necked liquid vessel.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['bottles'] }),
  mkSeed({ id: 'vial.n.01', lemma: 'vial', pos: 'NOUN', gloss: 'Small cylindrical glass container for reagents.', sig: 'ITM', hypernymId: 'container.n.01', inflections: ['vials'] }),

  mkSeed({
    id: 'machine.n.01',
    lemma: 'machine',
    pos: 'NOUN',
    gloss: 'Powered mechanical or electronic assembly transmitting force or energy.',
    sig: 'TEC',
    hypernymId: 'artifact.n.01',
    meronymPartIds: ['chassis.n.01', 'motor.n.01', 'circuit.n.01'],
    synonyms: ['apparatus', 'mechanism'],
    inflections: ['machines', 'mechanisms'],
    tags: ['technology', 'hardware', 'mechanical'],
    primaryMaterial: 'Machined Alloy',
  }),
  mkSeed({ id: 'chassis.n.01', lemma: 'chassis', pos: 'NOUN', gloss: 'Structural load-bearing frame of a machine.', sig: 'TEC', hypernymId: 'object.n.01', holonymIds: ['machine.n.01'] }),
  mkSeed({ id: 'motor.n.01', lemma: 'motor', pos: 'NOUN', gloss: 'Actuator converting electrical or chemical power into torque.', sig: 'TEC', hypernymId: 'object.n.01', holonymIds: ['machine.n.01'] }),
  mkSeed({ id: 'circuit.n.01', lemma: 'circuit', pos: 'NOUN', gloss: 'Closed conductive pathway routing current and control signals.', sig: 'TEC', hypernymId: 'object.n.01', holonymIds: ['machine.n.01'] }),
  mkSeed({
    id: 'crane.n.02',
    lemma: 'crane',
    pos: 'NOUN',
    gloss: 'Heavy hoisting machine equipped with cable winch and steel boom for lifting cargo.',
    sig: 'TEC',
    hypernymId: 'machine.n.01',
    inflections: ['cranes'],
    tags: ['hoist', 'cargo', 'industrial'],
    contextCueTags: ['machine', 'hoist', 'cargo', 'cable', 'construction', 'warehouse', 'harbor', 'tec', 'hardware', 'metal'],
    sizeCategory: 'Colossal',
  }),
  mkSeed({
    id: 'centrifuge.n.01',
    lemma: 'centrifuge',
    pos: 'NOUN',
    gloss: 'High-speed rotating laboratory separator driven by centrifugal force.',
    sig: 'TEC',
    hypernymId: 'machine.n.01',
    inflections: ['centrifuges'],
    tags: ['laboratory', 'separation'],
  }),

  // ── Locations, Landforms, Structures & Interiors ─────────────────────────
  mkSeed({
    id: 'place.n.01',
    lemma: 'place',
    pos: 'NOUN',
    gloss: 'Bounded spatial region or coordinate locus.',
    sig: 'LOC',
    hypernymId: 'entity.n.01',
    inflections: ['places'],
    tags: ['spatial', 'locale'],
  }),
  mkSeed({
    id: 'landform.n.01',
    lemma: 'landform',
    pos: 'NOUN',
    gloss: 'Natural geomorphological feature of terrain.',
    sig: 'REG',
    hypernymId: 'place.n.01',
    synonyms: ['terrain', 'topography'],
    tags: ['terrain', 'region', 'geography'],
  }),
  mkSeed({
    id: 'bank.n.01',
    lemma: 'bank',
    pos: 'NOUN',
    gloss: 'Sloping ridge of earth, gravel, or rock bordering a river, stream, or gorge.',
    sig: 'REG',
    hypernymId: 'landform.n.01',
    inflections: ['banks'],
    tags: ['shore', 'embankment', 'terrain'],
    contextCueTags: ['water', 'river', 'stream', 'shore', 'mud', 'bridge', 'gorge', 'terrain', 'reg', 'coast'],
  }),
  mkSeed({ id: 'gorge.n.01', lemma: 'gorge', pos: 'NOUN', gloss: 'Deep narrow canyon carved by water.', sig: 'REG', hypernymId: 'landform.n.01', synonyms: ['ravine', 'canyon'] }),
  mkSeed({ id: 'mountain.n.01', lemma: 'mountain', pos: 'NOUN', gloss: 'Elevated tectonic massif rising steeply.', sig: 'REG', hypernymId: 'landform.n.01', inflections: ['mountains'] }),
  mkSeed({ id: 'forest.n.01', lemma: 'forest', pos: 'NOUN', gloss: 'Dense woodland ecosystem dominated by mature trees.', sig: 'REG', hypernymId: 'landform.n.01', synonyms: ['woods', 'grove', 'woodland'], inflections: ['forests'] }),
  mkSeed({ id: 'valley.n.01', lemma: 'valley', pos: 'NOUN', gloss: 'Lowland basin between ridges.', sig: 'REG', hypernymId: 'landform.n.01', synonyms: ['vale', 'dale'], inflections: ['valleys'] }),
  mkSeed({
    id: 'spring.n.02',
    lemma: 'spring',
    pos: 'NOUN',
    gloss: 'Natural groundwater emergence feeding a surface stream.',
    sig: 'REG',
    hypernymId: 'landform.n.01',
    contextCueTags: ['water', 'stream', 'well', 'river', 'fountain', 'aquifer', 'terrain'],
  }),
  mkSeed({
    id: 'structure.n.01',
    lemma: 'structure',
    pos: 'NOUN',
    gloss: 'Built architectural edifice enclosing interior spaces.',
    sig: 'LOC',
    hypernymId: 'place.n.01',
    meronymPartIds: ['wall.n.01', 'roof.n.01', 'door.n.01', 'foundation.n.01'],
    primaryMaterial: 'Stone / Architecture',
    tags: ['architecture', 'edifice'],
  }),
  mkSeed({ id: 'wall.n.01', lemma: 'wall', pos: 'NOUN', gloss: 'Vertical load-bearing partition or perimeter.', sig: 'LOC', hypernymId: 'object.n.01', holonymIds: ['structure.n.01'], inflections: ['walls'] }),
  mkSeed({ id: 'roof.n.01', lemma: 'roof', pos: 'NOUN', gloss: 'Upper weatherproofing span crowning a structure.', sig: 'LOC', hypernymId: 'object.n.01', holonymIds: ['structure.n.01'], inflections: ['roofs'] }),
  mkSeed({ id: 'door.n.01', lemma: 'door', pos: 'NOUN', gloss: 'Hinged barrier controlling entry into an interior container.', sig: 'LOC', hypernymId: 'object.n.01', holonymIds: ['structure.n.01'], inflections: ['doors'] }),
  mkSeed({ id: 'foundation.n.01', lemma: 'foundation', pos: 'NOUN', gloss: 'Substructure anchoring a building to bedrock.', sig: 'LOC', hypernymId: 'object.n.01', holonymIds: ['structure.n.01'] }),
  mkSeed({ id: 'building.n.01', lemma: 'building', pos: 'NOUN', gloss: 'A constructed edifice with walls and a roof enclosing interior space.', sig: 'LOC', hypernymId: 'structure.n.01', inflections: ['buildings'], tags: ['structure', 'edifice'] }),
  mkSeed({
    id: 'settlement.n.01',
    lemma: 'settlement',
    pos: 'NOUN',
    gloss: 'Inhabited civic cluster of dwellings and civic works.',
    sig: 'LOC',
    hypernymId: 'structure.n.01',
    inflections: ['settlements'],
    tags: ['civic', 'habitation'],
  }),
  mkSeed({ id: 'city.n.01', lemma: 'city', pos: 'NOUN', gloss: 'Large dense chartered urban settlement.', sig: 'LOC', hypernymId: 'settlement.n.01', synonyms: ['metropolis'], inflections: ['cities'] }),
  mkSeed({ id: 'village.n.01', lemma: 'village', pos: 'NOUN', gloss: 'Small rural community settlement.', sig: 'LOC', hypernymId: 'settlement.n.01', synonyms: ['hamlet', 'town'], inflections: ['villages', 'towns'] }),
  mkSeed({
    id: 'fortress.n.01',
    lemma: 'fortress',
    pos: 'NOUN',
    gloss: 'Fortified military stronghold designed to withstand siege.',
    sig: 'LOC',
    hypernymId: 'structure.n.01',
    meronymPartIds: ['rampart.n.01', 'gatehouse.n.01', 'courtyard.n.01'],
    synonyms: ['citadel', 'keep', 'stronghold', 'bastion'],
    inflections: ['fortresses', 'citadels', 'bastions'],
    tags: ['fortified', 'military', 'citadel'],
    sizeCategory: 'Colossal',
  }),
  mkSeed({ id: 'rampart.n.01', lemma: 'rampart', pos: 'NOUN', gloss: 'Broad defensive parapet overlooking approaches.', sig: 'LOC', hypernymId: 'wall.n.01', holonymIds: ['fortress.n.01'], inflections: ['ramparts'] }),
  mkSeed({ id: 'gatehouse.n.01', lemma: 'gatehouse', pos: 'NOUN', gloss: 'Fortified entry choke-point controlling passage.', sig: 'LOC', hypernymId: 'door.n.01', holonymIds: ['fortress.n.01'] }),
  mkSeed({ id: 'courtyard.n.01', lemma: 'courtyard', pos: 'NOUN', gloss: 'Open-sky walled enclosure inside a keep or manor.', sig: 'LOC', hypernymId: 'place.n.01', holonymIds: ['fortress.n.01'] }),
  mkSeed({
    id: 'temple.n.01',
    lemma: 'temple',
    pos: 'NOUN',
    gloss: 'Sacred architectural sanctuary devoted to worship and ritual.',
    sig: 'LOC',
    hypernymId: 'structure.n.01',
    meronymPartIds: ['altar.n.01', 'nave.n.01', 'sanctum.n.01'],
    synonyms: ['cathedral', 'sanctuary', 'shrine'],
    inflections: ['temples', 'cathedrals', 'sanctuaries'],
    tags: ['sacred', 'ritual', 'architecture'],
    sizeCategory: 'Large',
  }),
  mkSeed({ id: 'altar.n.01', lemma: 'altar', pos: 'NOUN', gloss: 'Elevated sacred table within a sanctuary.', sig: 'LOC', hypernymId: 'object.n.01', holonymIds: ['temple.n.01'] }),
  mkSeed({ id: 'nave.n.01', lemma: 'nave', pos: 'NOUN', gloss: 'Central vaulted hall of a cathedral or temple.', sig: 'INT', hypernymId: 'room.n.01', holonymIds: ['temple.n.01'] }),
  mkSeed({ id: 'sanctum.n.01', lemma: 'sanctum', pos: 'NOUN', gloss: 'Innermost consecrated chamber.', sig: 'INT', hypernymId: 'room.n.01', holonymIds: ['temple.n.01'] }),
  mkSeed({
    id: 'room.n.01',
    lemma: 'room',
    pos: 'NOUN',
    gloss: 'Partitioned interior chamber within a building.',
    sig: 'INT',
    hypernymId: 'structure.n.01',
    synonyms: ['chamber', 'hall'],
    inflections: ['rooms', 'chambers'],
    tags: ['interior', 'enclosed'],
  }),
  mkSeed({ id: 'kitchen.n.01', lemma: 'kitchen', pos: 'NOUN', gloss: 'Room equipped for cooking and food preparation.', sig: 'INT', hypernymId: 'room.n.01' }),
  mkSeed({ id: 'bedroom.n.01', lemma: 'bedroom', pos: 'NOUN', gloss: 'Private sleeping room.', sig: 'INT', hypernymId: 'room.n.01' }),
  mkSeed({ id: 'bathroom.n.01', lemma: 'bathroom', pos: 'NOUN', gloss: 'Sanitary washing room.', sig: 'INT', hypernymId: 'room.n.01' }),
  mkSeed({ id: 'office.n.01', lemma: 'office', pos: 'NOUN', gloss: 'Administrative workspace or private office room.', sig: 'INT', hypernymId: 'room.n.01' }),
  mkSeed({ id: 'garden.n.01', lemma: 'garden', pos: 'NOUN', gloss: 'Cultivated botanical courtyard.', sig: 'LOC', hypernymId: 'place.n.01' }),
  mkSeed({ id: 'hallway.n.01', lemma: 'hallway', pos: 'NOUN', gloss: 'Connecting interior passage.', sig: 'INT', hypernymId: 'room.n.01', synonyms: ['corridor', 'passageway'] }),
  mkSeed({ id: 'laboratory.n.01', lemma: 'laboratory', pos: 'NOUN', gloss: 'Controlled chamber fitted for scientific experimentation.', sig: 'INT', hypernymId: 'room.n.01' }),

  // ── Social Institutions, Characters & Calendar ───────────────────────────
  mkSeed({
    id: 'organization.n.01',
    lemma: 'organization',
    pos: 'NOUN',
    gloss: 'Structured social group or institution pursuing shared objectives.',
    sig: 'ORG',
    hypernymId: 'entity.n.01',
    synonyms: ['company', 'team'],
    inflections: ['organizations', 'companies', 'teams'],
    tags: ['organization', 'enterprise', 'team', 'social'],
  }),
  mkSeed({
    id: 'institution.n.01',
    lemma: 'institution',
    pos: 'NOUN',
    gloss: 'Established civic, commercial, or legal organization.',
    sig: 'FAC',
    hypernymId: 'organization.n.01',
    tags: ['civic', 'institution'],
  }),
  mkSeed({
    id: 'bank.n.02',
    lemma: 'bank',
    pos: 'NOUN',
    gloss: 'Financial institution managing currency deposits, credit loans, and bullion vaults.',
    sig: 'COM',
    hypernymId: 'institution.n.01',
    inflections: ['banks'],
    tags: ['finance', 'commerce', 'vault', 'treasury'],
    contextCueTags: ['gold', 'coin', 'merchant', 'finance', 'loan', 'vault', 'treasury', 'commerce', 'trade', 'credit', 'currency'],
  }),
  mkSeed({ id: 'guild.n.01', lemma: 'guild', pos: 'NOUN', gloss: 'Association of artisans or merchants.', sig: 'GLD', hypernymId: 'organization.n.01', synonyms: ['consortium'] }),
  mkSeed({ id: 'government.n.01', lemma: 'government', pos: 'NOUN', gloss: 'Sovereign ruling authority enacting policy and law.', sig: 'GOV', hypernymId: 'institution.n.01', synonyms: ['regime'] }),
  mkSeed({
    id: 'person.n.01',
    lemma: 'person',
    pos: 'NOUN',
    gloss: 'Sapient moral and social agent.',
    sig: 'CHA',
    hypernymId: 'organism.n.01',
    meronymPartIds: ['head.n.01', 'hand.n.01', 'heart.n.01'],
    synonyms: ['human', 'individual'],
    inflections: ['people', 'persons', 'humans'],
    tags: ['character', 'sapient'],
  }),
  mkSeed({ id: 'scout.n.01', lemma: 'scout', pos: 'NOUN', gloss: 'Reconnaissance agent surveying frontier routes.', sig: 'CHA', hypernymId: 'person.n.01', synonyms: ['ranger', 'lookout'], inflections: ['scouts'] }),
  mkSeed({ id: 'commander.n.01', lemma: 'commander', pos: 'NOUN', gloss: 'Officer directing tactical operations.', sig: 'CHA', hypernymId: 'person.n.01', synonyms: ['captain', 'general', 'warden'], inflections: ['commanders'] }),
  mkSeed({ id: 'time_period.n.01', lemma: 'time_period', pos: 'NOUN', gloss: 'Measurable interval or epoch of temporal flow.', sig: 'CAL', hypernymId: 'entity.n.01', tags: ['temporal'] }),
  mkSeed({ id: 'season.n.01', lemma: 'season', pos: 'NOUN', gloss: 'Annual climatic and solar subdivision of the calendar.', sig: 'CAL', hypernymId: 'time_period.n.01', inflections: ['seasons'] }),
  mkSeed({
    id: 'language.n.01',
    lemma: 'language',
    pos: 'NOUN',
    gloss: 'Structured human communication system of words, grammar, syntax, and speech.',
    sig: 'LAN',
    hypernymId: 'entity.n.01',
    inflections: ['languages'],
    tags: ['language', 'communication'],
    contextCueTags: ['grammar', 'syntax', 'semantics', 'phonetics', 'vocabulary', 'linguistics', 'dialect'],
  }),
  mkSeed({
    id: 'spring.n.01',
    lemma: 'spring',
    pos: 'NOUN',
    gloss: 'Temperate season following winter when flora blooms.',
    sig: 'CAL',
    hypernymId: 'season.n.01',
    tags: ['calendar', 'season'],
    contextCueTags: ['season', 'calendar', 'equinox', 'winter', 'summer', 'bloom', 'harvest', 'vernal'],
  }),

  // ── Domain-General Roots (Culinary, Vehicles, Software, Research, Projects) ──
  mkSeed({
    id: 'food.n.01',
    lemma: 'food',
    pos: 'NOUN',
    gloss: 'Prepared dish or nourishing substance consumed for sustenance or pleasure.',
    sig: 'CUI',
    hypernymId: 'entity.n.01',
    synonyms: ['dish', 'meal', 'cuisine'],
    inflections: ['foods', 'dishes', 'meals'],
    tags: ['culinary', 'food', 'edible'],
  }),
  mkSeed({
    id: 'vehicle.n.01',
    lemma: 'vehicle',
    pos: 'NOUN',
    gloss: 'Wheeled, marine, or aerial conveyance engineered to transport passengers or cargo.',
    sig: 'VEH',
    hypernymId: 'object.n.01',
    synonyms: ['transport', 'conveyance'],
    inflections: ['vehicles'],
    tags: ['vehicle', 'transport', 'mobility'],
  }),
  mkSeed({
    id: 'software.n.01',
    lemma: 'software',
    pos: 'NOUN',
    gloss: 'Executable computer program, library module, or digital service system.',
    sig: 'MOD',
    hypernymId: 'entity.n.01',
    synonyms: ['program', 'module', 'codebase'],
    inflections: ['programs', 'modules'],
    tags: ['code', 'software', 'computing'],
  }),
  mkSeed({
    id: 'document.n.01',
    lemma: 'document',
    pos: 'NOUN',
    gloss: 'Written, printed, or digital primary source recording attestable evidence.',
    sig: 'REF',
    hypernymId: 'object.n.01',
    synonyms: ['record', 'paper', 'manuscript'],
    inflections: ['documents', 'records', 'papers'],
    tags: ['reference', 'source', 'document'],
  }),
  mkSeed({
    id: 'project.n.01',
    lemma: 'project',
    pos: 'NOUN',
    gloss: 'Bounded collaborative initiative organized around milestones and deliverables.',
    sig: 'PRJ',
    hypernymId: 'entity.n.01',
    synonyms: ['initiative', 'effort'],
    inflections: ['projects', 'initiatives'],
    tags: ['project', 'milestone', 'planning'],
  }),
  mkSeed({
    id: 'skill.n.01',
    lemma: 'skill',
    pos: 'NOUN',
    gloss: 'Learned procedural competence or repeatable execution capability.',
    sig: 'SKL',
    hypernymId: 'entity.n.01',
    synonyms: ['proficiency', 'ability', 'craft'],
    inflections: ['skills', 'abilities'],
    tags: ['skill', 'competence'],
  }),
  mkSeed({
    id: 'event.n.01',
    lemma: 'event',
    pos: 'NOUN',
    gloss: 'Observable occurrence or milestone anchored in temporal succession.',
    sig: 'EVN',
    hypernymId: 'entity.n.01',
    synonyms: ['occurrence', 'incident', 'happening'],
    inflections: ['events', 'incidents'],
    tags: ['event', 'chronicle', 'timeline'],
  }),

  // ── Verbs & Action Meronyms (Valency + Preconditions + Effects) ──────────
  mkSeed({
    id: 'act.v.01',
    lemma: 'act',
    pos: 'VERB',
    gloss: 'Execute a purposeful physical or cognitive operation.',
    sig: 'CPT',
    hypernymId: null,
    arity: 1,
    tags: ['action', 'verb'],
  }),
  mkSeed({
    id: 'move.v.01',
    lemma: 'move',
    pos: 'VERB',
    gloss: 'Change spatial coordinates relative to a reference frame.',
    sig: 'CPT',
    hypernymId: 'act.v.01',
    arity: 2,
    synonyms: ['travel', 'go', 'proceed', 'journey'],
    inflections: ['moves', 'moved', 'moving', 'went', 'goes', 'gone', 'going', 'traveled', 'journeyed'],
    tags: ['motion', 'spatial'],
  }),
  mkSeed({
    id: 'walk.v.01',
    lemma: 'walk',
    pos: 'VERB',
    gloss: 'Advance across terrain on foot at steady pace.',
    sig: 'CPT',
    hypernymId: 'move.v.01',
    arity: 1,
    synonyms: ['stride', 'march', 'stroll', 'trek'],
    inflections: ['walks', 'walked', 'walking', 'marched', 'strode'],
    tags: ['locomotion'],
  }),
  mkSeed({
    id: 'run.v.01',
    lemma: 'run',
    pos: 'VERB',
    gloss: 'Propel rapidly on foot with airborne stride phases.',
    sig: 'CPT',
    hypernymId: 'move.v.01',
    arity: 1,
    synonyms: ['sprint', 'dash', 'bolt', 'rush'],
    antonyms: ['halt', 'crawl'],
    inflections: ['runs', 'ran', 'running', 'sprinted', 'dashed'],
    tags: ['locomotion', 'speed'],
  }),
  mkSeed({
    id: 'jump.v.01',
    lemma: 'jump',
    pos: 'VERB',
    gloss: 'Launch off a surface into a ballistic arc and land safely.',
    sig: 'CPT',
    hypernymId: 'move.v.01',
    meronymPartIds: ['crouch.v.01', 'propel.v.01', 'airborne.v.01', 'land.v.01'],
    synonyms: ['leap', 'bound', 'spring', 'hop', 'vault'],
    antonyms: ['fall', 'crawl'],
    inflections: ['jumps', 'jumped', 'jumping', 'leapt', 'leaped', 'bounded', 'sprang'],
    arity: 1,
    hasSurfaceAnchor: true,
    preconditions: ['grounded', 'path_clear'],
    effects: ['elevated', 'crossed_gap'],
    tags: ['motion', 'leap', 'vertical'],
    contextCueTags: ['leap', 'air', 'obstacle', 'gap', 'height', 'ground'],
  }),
  mkSeed({ id: 'crouch.v.01', lemma: 'crouch', pos: 'VERB', gloss: 'Compress limbs prior to launch or concealment.', sig: 'CPT', hypernymId: 'act.v.01', holonymIds: ['jump.v.01'], arity: 1, inflections: ['crouches', 'crouched'] }),
  mkSeed({ id: 'propel.v.01', lemma: 'propel', pos: 'VERB', gloss: 'Apply impulse thrust against a supporting surface.', sig: 'CPT', hypernymId: 'act.v.01', holonymIds: ['jump.v.01'], arity: 1, inflections: ['propels', 'propelled'] }),
  mkSeed({ id: 'airborne.v.01', lemma: 'airborne', pos: 'VERB', gloss: 'Traverse ballistic arc free of ground contact.', sig: 'CPT', hypernymId: 'move.v.01', holonymIds: ['jump.v.01'], arity: 1 }),
  mkSeed({ id: 'land.v.01', lemma: 'land', pos: 'VERB', gloss: 'Re-establish stable footing on a surface after flight.', sig: 'CPT', hypernymId: 'act.v.01', holonymIds: ['jump.v.01'], arity: 1, hasSurfaceAnchor: true, inflections: ['lands', 'landed'] }),
  mkSeed({
    id: 'manipulate.v.01',
    lemma: 'manipulate',
    pos: 'VERB',
    gloss: 'Alter containment or support relations among physical objects.',
    sig: 'CPT',
    hypernymId: 'act.v.01',
    arity: 2,
    tags: ['manipulation', 'strips'],
  }),
  mkSeed({
    id: 'put.v.01',
    lemma: 'put',
    pos: 'VERB',
    gloss: 'Place an object cleanly onto a supporting surface or container.',
    sig: 'CPT',
    hypernymId: 'manipulate.v.01',
    synonyms: ['place', 'set', 'deposit', 'rest', 'lay'],
    antonyms: ['take', 'remove'],
    inflections: ['puts', 'putting', 'placed', 'places', 'placing', 'deposited', 'laid'],
    arity: 2,
    hasSurfaceAnchor: true,
    preconditions: ['holding_item', 'surface_available'],
    effects: ['ontable', 'handempty'],
  }),
  mkSeed({
    id: 'take.v.01',
    lemma: 'take',
    pos: 'VERB',
    gloss: 'Grasp and acquire control of an accessible object.',
    sig: 'CPT',
    hypernymId: 'manipulate.v.01',
    synonyms: ['pick_up', 'grab', 'seize', 'acquire', 'grasp', 'lift'],
    antonyms: ['put', 'drop'],
    inflections: ['takes', 'took', 'taken', 'taking', 'grabbed', 'picked', 'lifted', 'seized'],
    arity: 1,
    preconditions: ['handempty', 'clear'],
    effects: ['holding'],
  }),
  mkSeed({
    id: 'stack.v.01',
    lemma: 'stack',
    pos: 'VERB',
    gloss: 'Rest one object atop another clear object.',
    sig: 'CPT',
    hypernymId: 'put.v.01',
    synonyms: ['mount', 'pile', 'superimpose', 'overcome'],
    antonyms: ['unstack'],
    inflections: ['stacks', 'stacked', 'stacking', 'mounted', 'piled'],
    arity: 2,
    preconditions: ['holding_top', 'clear_bottom'],
    effects: ['on', 'handempty'],
  }),
  mkSeed({
    id: 'unstack.v.01',
    lemma: 'unstack',
    pos: 'VERB',
    gloss: 'Lift a clear upper object off its lower supporting object.',
    sig: 'CPT',
    hypernymId: 'take.v.01',
    synonyms: ['dismount', 'unpile', 'separate', 'feast'],
    antonyms: ['stack'],
    inflections: ['unstacks', 'unstacked', 'unstacking'],
    arity: 2,
    preconditions: ['on', 'clear_top', 'handempty'],
    effects: ['holding', 'clear_bottom'],
  }),
  mkSeed({
    id: 'drop.v.01',
    lemma: 'drop',
    pos: 'VERB',
    gloss: 'Release a held object down onto a surface.',
    sig: 'CPT',
    hypernymId: 'put.v.01',
    synonyms: ['put_down', 'release', 'succumb'],
    antonyms: ['take', 'pick_up'],
    inflections: ['drops', 'dropped', 'dropping', 'released'],
    arity: 1,
    hasSurfaceAnchor: true,
    preconditions: ['holding'],
    effects: ['ontable', 'handempty'],
  }),
  mkSeed({
    id: 'clear.v.01',
    lemma: 'clear',
    pos: 'VERB',
    gloss: 'Remove obstructions resting on a surface or path.',
    sig: 'CPT',
    hypernymId: 'manipulate.v.01',
    synonyms: ['unblock', 'empty', 'free'],
    antonyms: ['obstruct', 'block'],
    inflections: ['clears', 'cleared', 'clearing'],
    arity: 1,
    contextCueTags: ['action', 'remove', 'unblock', 'obstruction', 'verb'],
  }),

  // ── Adjectives & Physical Predicates ─────────────────────────────────────
  mkSeed({
    id: 'state_property.a.01',
    lemma: 'state_property',
    pos: 'ADJ',
    gloss: 'Observable state predicate describing an entity or container.',
    sig: 'CPT',
    hypernymId: null,
    arity: 1,
  }),
  mkSeed({
    id: 'clear.a.01',
    lemma: 'clear',
    pos: 'ADJ',
    gloss: 'Free of any object stacked on top; unobstructed state.',
    sig: 'CPT',
    hypernymId: 'state_property.a.01',
    synonyms: ['unobstructed', 'free', 'uncovered', 'open'],
    antonyms: ['blocked', 'covered', 'encumbered'],
    arity: 1,
    contextCueTags: ['block', 'top', 'table', 'stack', 'state', 'nothing', 'province'],
  }),
  mkSeed({
    id: 'empty.a.01',
    lemma: 'empty',
    pos: 'ADJ',
    gloss: 'Holding nothing; vacant or unoccupied state.',
    sig: 'CPT',
    hypernymId: 'state_property.a.01',
    synonyms: ['vacant', 'unoccupied', 'bare'],
    antonyms: ['full', 'holding', 'occupied'],
    arity: 0,
    contextCueTags: ['hand', 'harmony', 'vacant'],
  }),
  mkSeed({
    id: 'sturdy.a.01',
    lemma: 'sturdy',
    pos: 'ADJ',
    gloss: 'Strong, solidly built, and able to endure stress.',
    sig: 'FLO',
    hypernymId: 'state_property.a.01',
    antonyms: ['fragile', 'brittle', 'weak'],
    tags: ['durable', 'structural'],
    contextCueTags: ['tree', 'oak', 'wood', 'trunk', 'structure', 'building'],
  }),
  mkSeed({
    id: 'leafy.a.01',
    lemma: 'leafy',
    pos: 'ADJ',
    gloss: 'Covered with abundant foliage and green leaves.',
    sig: 'FLO',
    hypernymId: 'state_property.a.01',
    antonyms: ['barren', 'leafless', 'bare'],
    tags: ['foliage', 'botanical'],
    contextCueTags: ['tree', 'plant', 'forest', 'oak', 'canopy', 'branch'],
  }),
  mkSeed({
    id: 'living.a.01',
    lemma: 'living',
    pos: 'ADJ',
    gloss: 'Possessing active biological life and organic growth.',
    sig: 'FAU',
    hypernymId: 'state_property.a.01',
    antonyms: ['dead', 'inanimate', 'synthetic', 'artificial'],
    tags: ['biological', 'organic'],
    contextCueTags: ['organism', 'animal', 'plant', 'flora', 'fauna'],
  }),
  mkSeed({
    id: 'wooden.a.01',
    lemma: 'wooden',
    pos: 'ADJ',
    gloss: 'Composed of natural timber or woody plant fiber.',
    sig: 'FLO',
    hypernymId: 'state_property.a.01',
    antonyms: ['metallic', 'synthetic', 'plastic'],
    tags: ['timber', 'wood'],
    contextCueTags: ['tree', 'oak', 'bark', 'branch', 'timber'],
  }),
  mkSeed({
    id: 'metallic.a.01',
    lemma: 'metallic',
    pos: 'ADJ',
    gloss: 'Made of refined metal or conductive alloy.',
    sig: 'ITM',
    hypernymId: 'state_property.a.01',
    antonyms: ['wooden', 'organic', 'botanical'],
    tags: ['alloy', 'metal'],
    contextCueTags: ['tool', 'weapon', 'blade', 'device', 'machine', 'armor'],
  }),
  mkSeed({
    id: 'synthetic.a.01',
    lemma: 'synthetic',
    pos: 'ADJ',
    gloss: 'Engineered or manufactured artificially rather than grown biologically.',
    sig: 'TEC',
    hypernymId: 'state_property.a.01',
    antonyms: ['natural', 'organic', 'living', 'wild'],
    tags: ['manufactured', 'engineered'],
    contextCueTags: ['device', 'module', 'apparatus', 'machine', 'chemical'],
  }),
  mkSeed({
    id: 'savory.a.01',
    lemma: 'savory',
    pos: 'ADJ',
    gloss: 'Richly seasoned and appetizing in culinary flavor.',
    sig: 'CUI',
    hypernymId: 'state_property.a.01',
    antonyms: ['bland', 'inedible'],
    tags: ['culinary', 'flavor'],
    contextCueTags: ['food', 'dish', 'meal', 'recipe', 'culinary'],
  }),
  mkSeed({
    id: 'ancient.a.01',
    lemma: 'ancient',
    pos: 'ADJ',
    gloss: 'Belonging to a distant historical era.',
    sig: 'LOR',
    hypernymId: 'state_property.a.01',
    antonyms: ['modern', 'recent', 'new'],
    tags: ['historical', 'archaic'],
    contextCueTags: ['ruin', 'history', 'relic', 'chronicle', 'oak'],
  }),
  mkSeed({
    id: 'fragile.a.01',
    lemma: 'fragile',
    pos: 'ADJ',
    gloss: 'Delicate and easily fractured under impact.',
    sig: 'ITM',
    hypernymId: 'state_property.a.01',
    antonyms: ['sturdy', 'durable', 'resilient'],
    tags: ['delicate', 'brittle'],
    contextCueTags: ['glass', 'vial', 'crystal', 'ceramic'],
  }),
  mkSeed({
    id: 'thrive.v.01',
    lemma: 'thrive',
    pos: 'VERB',
    gloss: 'Grow vigorously and flourish within a habitat.',
    sig: 'FLO',
    hypernymId: 'act.v.01',
    synonyms: ['flourish', 'prosper'],
    antonyms: ['wither', 'decay', 'perish'],
    inflections: ['thrives', 'thrived', 'thriving'],
    arity: 1,
    tags: ['growth', 'biological'],
    contextCueTags: ['tree', 'plant', 'flora', 'forest', 'organism', 'valley'],
  }),
  mkSeed({
    id: 'shelter.v.01',
    lemma: 'shelter',
    pos: 'VERB',
    gloss: 'Shield or protect inhabitants within an enclosure or canopy.',
    sig: 'LOC',
    hypernymId: 'act.v.01',
    antonyms: ['expose', 'endanger'],
    inflections: ['shelters', 'sheltered', 'sheltering'],
    arity: 2,
    tags: ['protection', 'habitat'],
    contextCueTags: ['tree', 'canopy', 'fortress', 'haven', 'structure'],
  }),

  // ── Auxiliary & Modal Verbs (Locked Closed-Class Grammar Roots) ──────────
  mkSeed({
    id: 'be.v.01',
    lemma: 'be',
    pos: 'VERB',
    gloss: 'Copular and progressive auxiliary verb expressing existence, identity, or state.',
    sig: 'CPT',
    hypernymId: 'act.v.01',
    inflections: ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
    arity: 1,
    tags: ['auxiliary', 'copula'],
  }),
  mkSeed({
    id: 'have.v.01',
    lemma: 'have',
    pos: 'VERB',
    gloss: 'Auxiliary and possessive verb forming perfect aspect or denoting possession.',
    sig: 'CPT',
    hypernymId: 'act.v.01',
    inflections: ['has', 'had'],
    arity: 2,
    tags: ['auxiliary', 'perfect'],
  }),
  mkSeed({
    id: 'do.v.01',
    lemma: 'do',
    pos: 'VERB',
    gloss: 'Support auxiliary and general action verb used in emphasis, negation, and questions.',
    sig: 'CPT',
    hypernymId: 'act.v.01',
    inflections: ['does', 'did'],
    arity: 2,
    tags: ['auxiliary', 'support'],
  }),
  mkSeed({ id: 'will.v.01', lemma: 'will', pos: 'VERB', gloss: 'Modal auxiliary expressing future tense or volition.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'would.v.01', lemma: 'would', pos: 'VERB', gloss: 'Modal auxiliary expressing conditional mood or habitual past.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'shall.v.01', lemma: 'shall', pos: 'VERB', gloss: 'Modal auxiliary expressing formal obligation or future determination.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'should.v.01', lemma: 'should', pos: 'VERB', gloss: 'Modal auxiliary expressing obligation, expectation, or advisability.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'can.v.01', lemma: 'can', pos: 'VERB', gloss: 'Modal auxiliary expressing ability, possibility, or permission.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'could.v.01', lemma: 'could', pos: 'VERB', gloss: 'Modal auxiliary expressing past ability or tentative possibility.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'may.v.01', lemma: 'may', pos: 'VERB', gloss: 'Modal auxiliary expressing epistemic possibility or formal permission.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'might.v.01', lemma: 'might', pos: 'VERB', gloss: 'Modal auxiliary expressing conditional or remote possibility.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),
  mkSeed({ id: 'must.v.01', lemma: 'must', pos: 'VERB', gloss: 'Modal auxiliary expressing necessity or strong logical inference.', sig: 'CPT', hypernymId: 'act.v.01', arity: 1, tags: ['auxiliary', 'modal'] }),

  // ── Core Irregular English Verbs ─────────────────────────────────────────
  mkSeed({ id: 'lead.v.01', lemma: 'lead', pos: 'VERB', gloss: 'Guide, command, or precede along a course.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['leads', 'led', 'leading'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'hold.v.01', lemma: 'hold', pos: 'VERB', gloss: 'Grasp, contain, or maintain control over an entity.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['holds', 'held', 'holding'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'wear.v.01', lemma: 'wear', pos: 'VERB', gloss: 'Bear garments, armor, or insignia on the body.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['wears', 'wore', 'worn', 'wearing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'build.v.01', lemma: 'build', pos: 'VERB', gloss: 'Construct a structure, artifact, or system by assembling parts.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['builds', 'built', 'building'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'slay.v.01', lemma: 'slay', pos: 'VERB', gloss: 'Strike down or kill in combat or conflict.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['slays', 'slew', 'slain', 'slaying'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'seek.v.01', lemma: 'seek', pos: 'VERB', gloss: 'Search persistently to discover or obtain something.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['seeks', 'sought', 'seeking'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'hide.v.01', lemma: 'hide', pos: 'VERB', gloss: 'Conceal an entity out of sight or direct observation.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['hides', 'hid', 'hidden', 'hiding'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'bind.v.01', lemma: 'bind', pos: 'VERB', gloss: 'Fasten securely or constrain through pact or force.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['binds', 'bound', 'binding'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'find.v.01', lemma: 'find', pos: 'VERB', gloss: 'Locate, discover, or observe after searching or chance.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['finds', 'found', 'finding'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'steal.v.01', lemma: 'steal', pos: 'VERB', gloss: 'Take possession unlawfully or move covertly.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['steals', 'stole', 'stolen', 'stealing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'fight.v.01', lemma: 'fight', pos: 'VERB', gloss: 'Engage in conflict, opposition, or struggle.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['fights', 'fought', 'fighting'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'feel.v.01', lemma: 'feel', pos: 'VERB', gloss: 'Perceive by touch, emotion, or internal sensation.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['feels', 'felt', 'feeling'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'stand.v.01', lemma: 'stand', pos: 'VERB', gloss: 'Maintain an upright posture or fixed position.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['stands', 'stood', 'standing'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'fall.v.01', lemma: 'fall', pos: 'VERB', gloss: 'Descend rapidly under gravity or decline in state.', sig: 'CPT', hypernymId: 'move.v.01', inflections: ['falls', 'fell', 'fallen', 'falling'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'rise.v.01', lemma: 'rise', pos: 'VERB', gloss: 'Ascend upward or increase in level or prominence.', sig: 'CPT', hypernymId: 'move.v.01', inflections: ['rises', 'rose', 'risen', 'rising'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'grow.v.01', lemma: 'grow', pos: 'VERB', gloss: 'Increase in size, maturity, or organic development.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['grows', 'grew', 'grown', 'growing'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'know.v.01', lemma: 'know', pos: 'VERB', gloss: 'Possess verified information, familiarity, or recognition.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['knows', 'knew', 'known', 'knowing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'see.v.01', lemma: 'see', pos: 'VERB', gloss: 'Perceive visually or comprehend clearly.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['sees', 'saw', 'seen', 'seeing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'hear.v.01', lemma: 'hear', pos: 'VERB', gloss: 'Perceive acoustic vibrations or receive spoken report.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['hears', 'heard', 'hearing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'break.v.01', lemma: 'break', pos: 'VERB', gloss: 'Fracture into parts or interrupt continuity.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['breaks', 'broke', 'broken', 'breaking'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'begin.v.01', lemma: 'begin', pos: 'VERB', gloss: 'Initiate or enter the opening phase of an event.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['begins', 'began', 'begun', 'beginning'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'become.v.01', lemma: 'become', pos: 'VERB', gloss: 'Undergo transition into a specified condition or role.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['becomes', 'became', 'becoming'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'bleed.v.01', lemma: 'bleed', pos: 'VERB', gloss: 'Lose blood or seep fluid across a boundary.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['bleeds', 'bled', 'bleeding'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'draw.v.01', lemma: 'draw', pos: 'VERB', gloss: 'Pull steadily, extract, or trace a representation.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['draws', 'drew', 'drawn', 'drawing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'bring.v.01', lemma: 'bring', pos: 'VERB', gloss: 'Carry or convey an entity toward a destination.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['brings', 'brought', 'bringing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'give.v.01', lemma: 'give', pos: 'VERB', gloss: 'Transfer possession or grant control to another entity.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['gives', 'gave', 'given', 'giving'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'leave.v.01', lemma: 'leave', pos: 'VERB', gloss: 'Depart a location or allow a remainder behind.', sig: 'CPT', hypernymId: 'move.v.01', inflections: ['leaves', 'left', 'leaving'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'write.v.01', lemma: 'write', pos: 'VERB', gloss: 'Inscribe symbols, text, or records onto a medium.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['writes', 'wrote', 'written', 'writing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'drink.v.01', lemma: 'drink', pos: 'VERB', gloss: 'Ingest liquid through the mouth or absorb moisture.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['drinks', 'drank', 'drunk', 'drinking'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'weep.v.01', lemma: 'weep', pos: 'VERB', gloss: 'Shed tears in sorrow or strong emotion.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['weeps', 'wept', 'weeping'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'meet.v.01', lemma: 'meet', pos: 'VERB', gloss: 'Encounter or converge with another entity at a point.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['meets', 'met', 'meeting'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'swear.v.01', lemma: 'swear', pos: 'VERB', gloss: 'Bind oneself by solemn oath or vow.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['swears', 'swore', 'sworn', 'swearing'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'say.v.01', lemma: 'say', pos: 'VERB', gloss: 'Utter words or express an assertion in speech.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['says', 'said', 'saying'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'speak.v.01', lemma: 'speak', pos: 'VERB', gloss: 'Articulate spoken language or address listeners.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['speaks', 'spoke', 'spoken', 'speaking'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'tell.v.01', lemma: 'tell', pos: 'VERB', gloss: 'Communicate facts, instructions, or narratives directly.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['tells', 'told', 'telling'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'think.v.01', lemma: 'think', pos: 'VERB', gloss: 'Reason cognitively, deliberate, or form a belief.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['thinks', 'thought', 'thinking'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'make.v.01', lemma: 'make', pos: 'VERB', gloss: 'Produce, fabricate, or cause a state to arise.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['makes', 'made', 'making'], arity: 2, tags: ['irregular'] }),
  mkSeed({ id: 'come.v.01', lemma: 'come', pos: 'VERB', gloss: 'Approach or arrive at a reference location or state.', sig: 'CPT', hypernymId: 'move.v.01', inflections: ['comes', 'came', 'coming'], arity: 1, tags: ['irregular'] }),
  mkSeed({ id: 'get.v.01', lemma: 'get', pos: 'VERB', gloss: 'Obtain, receive, or undergo transition into a state.', sig: 'CPT', hypernymId: 'act.v.01', inflections: ['gets', 'got', 'gotten', 'getting'], arity: 2, tags: ['irregular'] }),

  // ── 9-POS Foundational Roots & Entries (ADV, ADP/PREP, PRON, CONJ, DET, INTJ) ──
  mkSeed({ id: 'manner_modifier.r.01', lemma: 'manner_modifier', pos: 'ADV', gloss: 'Degree, speed, or manner qualifier modifying verbs or adjectives.', sig: 'CPT', hypernymId: null, tags: ['root', 'adverb'] }),
  mkSeed({ id: 'cleanly.r.01', lemma: 'cleanly', pos: 'ADV', gloss: 'With precision, order, and zero unwanted residue.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['messily'], tags: ['precision', 'manner'] }),
  mkSeed({ id: 'swiftly.r.01', lemma: 'swiftly', pos: 'ADV', gloss: 'At high velocity or without hesitation.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', synonyms: ['quickly'], antonyms: ['slowly'], tags: ['speed', 'motion'], contextCueTags: ['run', 'move', 'jump'] }),
  mkSeed({ id: 'steadily.r.01', lemma: 'steadily', pos: 'ADV', gloss: 'At an even, continuous, and balanced pace.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['erratically'], tags: ['continuity', 'balance'], contextCueTags: ['tree', 'plant', 'grow', 'thrive'] }),
  mkSeed({ id: 'quietly.r.01', lemma: 'quietly', pos: 'ADV', gloss: 'With minimal sound or disturbance.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', synonyms: ['silently'], antonyms: ['loudly'], tags: ['calm', 'subtle'], contextCueTags: ['forest', 'animal', 'bird'] }),
  mkSeed({ id: 'firmly.r.01', lemma: 'firmly', pos: 'ADV', gloss: 'With resolute strength and solid anchorage.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['weakly'], tags: ['stability', 'strength'], contextCueTags: ['root', 'trunk', 'stand', 'structure'] }),
  mkSeed({ id: 'deeply.r.01', lemma: 'deeply', pos: 'ADV', gloss: 'Extending far beneath an outer boundary or intensely.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['shallowly'], tags: ['depth'], contextCueTags: ['root', 'soil', 'ocean', 'forest'] }),
  mkSeed({ id: 'naturally.r.01', lemma: 'naturally', pos: 'ADV', gloss: 'Through biological or organic processes without artificial intervention.', sig: 'FLO', hypernymId: 'manner_modifier.r.01', antonyms: ['artificially'], tags: ['organic', 'nature'], contextCueTags: ['plant', 'tree', 'animal', 'flora', 'fauna', 'organic'] }),
  mkSeed({ id: 'precisely.r.01', lemma: 'precisely', pos: 'ADV', gloss: 'With exact deterministic calibration and accuracy.', sig: 'TEC', hypernymId: 'manner_modifier.r.01', antonyms: ['vaguely'], tags: ['calibration', 'technical'], contextCueTags: ['module', 'tool', 'device', 'system'] }),
  mkSeed({ id: 'gradually.r.01', lemma: 'gradually', pos: 'ADV', gloss: 'Proceeding step by step over successive stages.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['suddenly'], tags: ['progression'] }),
  mkSeed({ id: 'readily.r.01', lemma: 'readily', pos: 'ADV', gloss: 'Promptly and without resistance.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', antonyms: ['reluctantly'], tags: ['ease'] }),
  mkSeed({ id: 'not.r.01', lemma: 'not', pos: 'ADV', gloss: 'Logical negation particle inverting truth value or verb polarity.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', inflections: ["n't"], tags: ['negation', 'polarity'] }),
  mkSeed({ id: 'never.r.01', lemma: 'never', pos: 'ADV', gloss: 'Universal temporal negation particle meaning at no time.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', tags: ['negation', 'temporal', 'polarity'] }),
  mkSeed({ id: 'neither.r.01', lemma: 'neither', pos: 'ADV', gloss: 'Correlative negation particle excluding both alternatives.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', tags: ['negation', 'polarity'] }),
  mkSeed({ id: 'cannot.r.01', lemma: 'cannot', pos: 'ADV', gloss: 'Negative modal particle expressing impossibility or prohibition.', sig: 'CPT', hypernymId: 'manner_modifier.r.01', tags: ['negation', 'modal', 'polarity'] }),

  mkSeed({ id: 'spatial_relation.p.01', lemma: 'spatial_relation', pos: 'ADP', gloss: 'Relational particle linking entities across space, composition, or instrument.', sig: 'CPT', hypernymId: null, tags: ['root', 'preposition'] }),
  mkSeed({ id: 'with.p.01', lemma: 'with', pos: 'ADP', gloss: 'Accompanied by, containing, or employing as an instrument or part.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['without'], tags: ['compositional', 'instrumental'] }),
  mkSeed({ id: 'without.p.01', lemma: 'without', pos: 'ADP', gloss: 'In the absence or deprivation of an entity or component.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['with'], tags: ['absence', 'contrast'] }),
  mkSeed({ id: 'in.p.01', lemma: 'in', pos: 'ADP', gloss: 'Situated inside an enclosing space, region, or condition.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'containment'] }),
  mkSeed({ id: 'on.p.01', lemma: 'on', pos: 'ADP', gloss: 'Supported atop or in contact with a supporting plane.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'support'] }),
  mkSeed({ id: 'at.p.01', lemma: 'at', pos: 'ADP', gloss: 'Indicating a specific point, coordinate, or time.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'temporal'] }),
  mkSeed({ id: 'for.p.01', lemma: 'for', pos: 'ADP', gloss: 'Indicating intended recipient, purpose, or duration.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['relational', 'purpose'] }),
  mkSeed({ id: 'about.p.01', lemma: 'about', pos: 'ADP', gloss: 'Concerning a topic or positioned in the surrounding vicinity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['relational', 'proximity'] }),
  mkSeed({ id: 'against.p.01', lemma: 'against', pos: 'ADP', gloss: 'In direct physical contact with or opposition to an entity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['relational', 'contrast'] }),
  mkSeed({ id: 'between.p.01', lemma: 'between', pos: 'ADP', gloss: 'Positioned in the intervening interval separating two entities.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'relational'] }),
  mkSeed({ id: 'into.p.01', lemma: 'into', pos: 'ADP', gloss: 'Expressing motion crossing a boundary toward an interior.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'containment', 'path'] }),
  mkSeed({ id: 'during.p.01', lemma: 'during', pos: 'ADP', gloss: 'Throughout the temporal span of an event or interval.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['temporal'] }),
  mkSeed({ id: 'before.p.01', lemma: 'before', pos: 'ADP', gloss: 'Preceding in time, order, or spatial frontage.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['after'], tags: ['temporal', 'spatial'] }),
  mkSeed({ id: 'after.p.01', lemma: 'after', pos: 'ADP', gloss: 'Following later in time or behind in sequence.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['before'], tags: ['temporal', 'spatial'] }),
  mkSeed({ id: 'above.p.01', lemma: 'above', pos: 'ADP', gloss: 'Positioned higher in elevation than a reference plane.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['below'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'below.p.01', lemma: 'below', pos: 'ADP', gloss: 'Positioned lower in elevation than a reference level.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['above'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'to.p.01', lemma: 'to', pos: 'ADP', gloss: 'Indicating direction, motion, or target endpoint.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'relational', 'path'] }),
  mkSeed({ id: 'fr' + 'om.p.01', lemma: 'fr' + 'om', pos: 'ADP', gloss: 'Indicating origin, source point, or separation.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'relational', 'path'] }),
  mkSeed({ id: 'up.p.01', lemma: 'up', pos: 'ADP', gloss: 'Directed toward a higher point or position.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['down'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'down.p.01', lemma: 'down', pos: 'ADP', gloss: 'Directed toward a lower point or base.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['up'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'of.p.01', lemma: 'of', pos: 'ADP', gloss: 'Expressing composition, possession, or belonging.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['compositional', 'relational'] }),
  mkSeed({ id: 'off.p.01', lemma: 'off', pos: 'ADP', gloss: 'Separated out of contact or away from a supporting surface.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'separation'] }),
  mkSeed({ id: 'under.p.01', lemma: 'under', pos: 'ADP', gloss: 'Positioned lower than or beneath an overlying canopy or cover.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['over'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'over.p.01', lemma: 'over', pos: 'ADP', gloss: 'Extending above or spanning across an entity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['under'], tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'through.p.01', lemma: 'through', pos: 'ADP', gloss: 'Passing via the interior of a medium or passage.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'path'] }),
  mkSeed({ id: 'across.p.01', lemma: 'across', pos: 'ADP', gloss: 'Spanning opposite sides or traversing an extent.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'path'] }),
  mkSeed({ id: 'near.p.01', lemma: 'near', pos: 'ADP', gloss: 'At short spatial distance or close proximity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['far'], tags: ['spatial', 'proximity'] }),
  mkSeed({ id: 'inside.p.01', lemma: 'inside', pos: 'ADP', gloss: 'Contained within an enclosing interior boundary.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['outside'], tags: ['spatial', 'containment'] }),
  mkSeed({ id: 'outside.p.01', lemma: 'outside', pos: 'ADP', gloss: 'Positioned beyond the exterior boundary of an enclosure.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', antonyms: ['inside'], tags: ['spatial', 'exterior'] }),
  mkSeed({ id: 'within.p.01', lemma: 'within', pos: 'ADP', gloss: 'Bounded inside the interior limits of space or time.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'containment'] }),
  mkSeed({ id: 'behind.p.01', lemma: 'behind', pos: 'ADP', gloss: 'Positioned to the rear of a reference entity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial'] }),
  mkSeed({ id: 'beyond.p.01', lemma: 'beyond', pos: 'ADP', gloss: 'Situated past the farther side or outer limit.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'exterior'] }),
  mkSeed({ id: 'upon.p.01', lemma: 'upon', pos: 'ADP', gloss: 'Resting on top of or occurring immediately after.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'support'] }),
  mkSeed({ id: 'amid.p.01', lemma: 'amid', pos: 'ADP', gloss: 'Surrounded by or in the middle of surrounding elements.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'collective'] }),
  mkSeed({ id: 'among.p.01', lemma: 'among', pos: 'ADP', gloss: 'Surrounded by or distributed amidst a group of entities.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'collective'] }),
  mkSeed({ id: 'beneath.p.01', lemma: 'beneath', pos: 'ADP', gloss: 'Situated directly underneath an overlying structure.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'vertical'] }),
  mkSeed({ id: 'beside.p.01', lemma: 'beside', pos: 'ADP', gloss: 'Located immediately alongside or next to an entity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'proximity'] }),
  mkSeed({ id: 'toward.p.01', lemma: 'toward', pos: 'ADP', gloss: 'Oriented in the direction of a target.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', inflections: ['towards'], tags: ['spatial', 'path'] }),
  mkSeed({ id: 'unto.p.01', lemma: 'unto', pos: 'ADP', gloss: 'Archaic directional particle equivalent to to.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['relational', 'archaic'] }),
  mkSeed({ id: 'around.p.01', lemma: 'around', pos: 'ADP', gloss: 'Encircling a center or distributed nearby.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'proximity'] }),
  mkSeed({ id: 'along.p.01', lemma: 'along', pos: 'ADP', gloss: 'Following the length or edge of an elongated path.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['spatial', 'path'] }),
  mkSeed({ id: 'by.p.01', lemma: 'by', pos: 'ADP', gloss: 'Identifying agency, means, or adjacent proximity.', sig: 'CPT', hypernymId: 'spatial_relation.p.01', tags: ['instrumental', 'agency'] }),

  mkSeed({ id: 'pronoun.prn.01', lemma: 'pronoun', pos: 'PRON', gloss: 'Deictic or anaphoric substitute referring to an active entity.', sig: 'CPT', hypernymId: null, tags: ['root', 'pronoun'] }),
  mkSeed({ id: 'it.prn.01', lemma: 'it', pos: 'PRON', gloss: 'Singular neuter pronoun denoting an inanimate concept, object, or organism.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['its'], tags: ['inanimate', 'singular', 'subject', 'object', 'poss:its'] }),
  mkSeed({ id: 'they.prn.01', lemma: 'they', pos: 'PRON', gloss: 'Plural pronoun denoting multiple entities or unspecified participants.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['them', 'their', 'theirs', 'themselves'], tags: ['plural', 'subject', 'obj:them', 'poss:their'] }),
  mkSeed({ id: 'he.prn.01', lemma: 'he', pos: 'PRON', gloss: 'Singular masculine animate subject pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['him', 'his', 'himself'], tags: ['animate', 'singular', 'subject', 'obj:him', 'poss:his'] }),
  mkSeed({ id: 'she.prn.01', lemma: 'she', pos: 'PRON', gloss: 'Singular feminine animate subject pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['her', 'hers', 'herself'], tags: ['animate', 'singular', 'subject', 'obj:her', 'poss:her'] }),
  mkSeed({ id: 'we.prn.01', lemma: 'we', pos: 'PRON', gloss: 'First-person plural animate inclusive pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['us', 'our', 'ours', 'ourselves'], tags: ['animate', 'plural', 'subject', 'obj:us', 'poss:our'] }),
  mkSeed({ id: 'i.prn.01', lemma: 'i', pos: 'PRON', gloss: 'First-person singular speaker pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['me', 'my', 'mine', 'myself'], tags: ['first_person', 'singular', 'subject', 'obj:me', 'poss:my'] }),
  mkSeed({ id: 'you.prn.01', lemma: 'you', pos: 'PRON', gloss: 'Second-person addressee pronoun for singular or plural referents.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['your', 'yours', 'yourself', 'yourselves'], tags: ['second_person', 'subject', 'object', 'poss:your'] }),
  mkSeed({ id: 'who.prn.01', lemma: 'who', pos: 'PRON', gloss: 'Animate relative or interrogative pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', inflections: ['whom', 'whose'], tags: ['animate', 'relative', 'subject', 'obj:whom', 'poss:whose'] }),
  mkSeed({ id: 'which.prn.01', lemma: 'which', pos: 'PRON', gloss: 'Inanimate relative or selective pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', tags: ['inanimate', 'relative', 'object'] }),
  mkSeed({ id: 'itself.prn.01', lemma: 'itself', pos: 'PRON', gloss: 'Singular reflexive inanimate pronoun.', sig: 'CPT', hypernymId: 'pronoun.prn.01', tags: ['inanimate', 'reflexive', 'object'] }),

  mkSeed({ id: 'clause_connector.c.01', lemma: 'clause_connector', pos: 'CONJ', gloss: 'Logical connective joining words, phrases, or clauses.', sig: 'CPT', hypernymId: null, tags: ['root', 'conjunction'] }),
  mkSeed({ id: 'and.c.01', lemma: 'and', pos: 'CONJ', gloss: 'Coordinating conjunction joining additive elements or parallel clauses.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'additive'] }),
  mkSeed({ id: 'but.c.01', lemma: 'but', pos: 'CONJ', gloss: 'Coordinating conjunction introducing contrast or qualification.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'contrast'] }),
  mkSeed({ id: 'or.c.01', lemma: 'or', pos: 'CONJ', gloss: 'Coordinating conjunction linking mutually viable alternatives.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'alternative'] }),
  mkSeed({ id: 'nor.c.01', lemma: 'nor', pos: 'CONJ', gloss: 'Coordinating conjunction introducing a further negative alternative.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'alternative', 'negative'] }),
  mkSeed({ id: 'yet.c.01', lemma: 'yet', pos: 'CONJ', gloss: 'Coordinating conjunction marking unexpected contrast.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'contrast'] }),
  mkSeed({ id: 'so.c.01', lemma: 'so', pos: 'CONJ', gloss: 'Coordinating conjunction introducing a consequence or result.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['coordinating', 'causal'] }),
  mkSeed({ id: 'while.c.01', lemma: 'while', pos: 'CONJ', gloss: 'Subordinating conjunction linking concurrent actions or mild contrast.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'temporal', 'contrast'] }),
  mkSeed({ id: 'because.c.01', lemma: 'because', pos: 'CONJ', gloss: 'Subordinating conjunction introducing causal explanation.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'causal'] }),
  mkSeed({ id: 'although.c.01', lemma: 'although', pos: 'CONJ', gloss: 'Subordinating conjunction introducing concessive contrast.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'contrast'] }),
  mkSeed({ id: 'though.c.01', lemma: 'though', pos: 'CONJ', gloss: 'Subordinating conjunction introducing concession or contrast.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'contrast'] }),
  mkSeed({ id: 'since.c.01', lemma: 'since', pos: 'CONJ', gloss: 'Subordinating conjunction marking temporal start or causal ground.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'causal', 'temporal'] }),
  mkSeed({ id: 'unless.c.01', lemma: 'unless', pos: 'CONJ', gloss: 'Subordinating conjunction expressing negative condition.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'conditional'] }),
  mkSeed({ id: 'until.c.01', lemma: 'until', pos: 'CONJ', gloss: 'Subordinating conjunction marking temporal boundary.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'temporal'] }),
  mkSeed({ id: 'when.c.01', lemma: 'when', pos: 'CONJ', gloss: 'Subordinating conjunction anchoring temporal coincidence.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'temporal'] }),
  mkSeed({ id: 'whenever.c.01', lemma: 'whenever', pos: 'CONJ', gloss: 'Subordinating conjunction denoting every recurring time an event happens.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'temporal'] }),
  mkSeed({ id: 'where.c.01', lemma: 'where', pos: 'CONJ', gloss: 'Subordinating conjunction anchoring spatial clause location.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'spatial'] }),
  mkSeed({ id: 'wherever.c.01', lemma: 'wherever', pos: 'CONJ', gloss: 'Subordinating conjunction denoting any spatial location.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'spatial'] }),
  mkSeed({ id: 'whereas.c.01', lemma: 'whereas', pos: 'CONJ', gloss: 'Subordinating conjunction introducing formal clause comparison or contrast.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'contrast'] }),
  mkSeed({ id: 'if.c.01', lemma: 'if', pos: 'CONJ', gloss: 'Subordinating conjunction introducing a conditional clause.', sig: 'CPT', hypernymId: 'clause_connector.c.01', tags: ['subordinating', 'conditional'] }),

  mkSeed({ id: 'specifier.d.01', lemma: 'specifier', pos: 'DET', gloss: 'Grammatical determiner specifying definiteness, proximity, or quantity.', sig: 'CPT', hypernymId: null, tags: ['root', 'determiner'] }),
  mkSeed({ id: 'the.d.01', lemma: 'the', pos: 'DET', gloss: 'Definite article marking an identifiable or previously grounded referent.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['definite'] }),
  mkSeed({ id: 'a.d.01', lemma: 'a', pos: 'DET', gloss: 'Indefinite singular article preceding consonant-initial sounds.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['indefinite', 'singular', 'consonant'] }),
  mkSeed({ id: 'an.d.01', lemma: 'an', pos: 'DET', gloss: 'Indefinite singular article preceding vowel-initial sounds.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['indefinite', 'singular', 'vowel'] }),
  mkSeed({ id: 'this.d.01', lemma: 'this', pos: 'DET', gloss: 'Proximal singular demonstrative determiner.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['demonstrative', 'singular', 'proximal'] }),
  mkSeed({ id: 'that.d.01', lemma: 'that', pos: 'DET', gloss: 'Distal singular demonstrative determiner.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['demonstrative', 'singular', 'distal'] }),
  mkSeed({ id: 'these.d.01', lemma: 'these', pos: 'DET', gloss: 'Proximal plural demonstrative determiner.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['demonstrative', 'plural', 'proximal'] }),
  mkSeed({ id: 'those.d.01', lemma: 'those', pos: 'DET', gloss: 'Distal plural demonstrative determiner.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['demonstrative', 'plural', 'distal'] }),
  mkSeed({ id: 'every.d.01', lemma: 'every', pos: 'DET', gloss: 'Universal distributive quantifier over all members.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'singular'] }),
  mkSeed({ id: 'each.d.01', lemma: 'each', pos: 'DET', gloss: 'Distributive quantifier highlighting individual instances.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'singular'] }),
  mkSeed({ id: 'some.d.01', lemma: 'some', pos: 'DET', gloss: 'Unspecified partitive quantifier.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'indefinite'] }),
  mkSeed({ id: 'any.d.01', lemma: 'any', pos: 'DET', gloss: 'Unrestricted indefinite quantifier selecting one or more instances.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'indefinite'] }),
  mkSeed({ id: 'no.d.01', lemma: 'no', pos: 'DET', gloss: 'Negative quantifier expressing zero quantity or absence.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'negation'] }),
  mkSeed({ id: 'another.d.01', lemma: 'another', pos: 'DET', gloss: 'Indefinite singular determiner denoting an additional or distinct item.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['indefinite', 'singular'] }),
  mkSeed({ id: 'both.d.01', lemma: 'both', pos: 'DET', gloss: 'Dual universal quantifier referring to two items together.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'plural'] }),
  mkSeed({ id: 'all.d.01', lemma: 'all', pos: 'DET', gloss: 'Universal collective quantifier encompassing the entire set.', sig: 'CPT', hypernymId: 'specifier.d.01', tags: ['quantifier', 'plural'] }),

  mkSeed({ id: 'utterance_cue.i.01', lemma: 'utterance_cue', pos: 'INTJ', gloss: 'Expressive exclamation signaling observational focus, alarm, or stance.', sig: 'CPT', hypernymId: null, tags: ['root', 'interjection'] }),
  mkSeed({ id: 'note.i.01', lemma: 'note', pos: 'INTJ', gloss: 'Neutral observational marker calling attention to an evidence-backed point.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['observational', 'formal', 'neutral'] }),
  mkSeed({ id: 'notice.i.01', lemma: 'notice', pos: 'INTJ', gloss: 'Domain-neutral alert cue highlighting a notable state or change.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['observational', 'alert', 'neutral'] }),
  mkSeed({ id: 'behold.i.01', lemma: 'behold', pos: 'INTJ', gloss: 'Archaic observational interjection calling attention to an entity or event.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['archaic', 'legacy'] }),
  mkSeed({ id: 'hark.i.01', lemma: 'hark', pos: 'INTJ', gloss: 'Formal alert interjection directing immediate sensory attention.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['alert', 'formal'] }),
  mkSeed({ id: 'alas.i.01', lemma: 'alas', pos: 'INTJ', gloss: 'Solemn interjection expressing regret, hazard, or loss.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['solemn', 'lament'] }),
  mkSeed({ id: 'bravo.i.01', lemma: 'bravo', pos: 'INTJ', gloss: 'Affirmative interjection applauding achievement or precision.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['affirmative', 'praise'] }),
  mkSeed({ id: 'hush.i.01', lemma: 'hush', pos: 'INTJ', gloss: 'Cautionary interjection requesting silence or stillness.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['quiet', 'caution'] }),
  mkSeed({ id: 'lo.i.01', lemma: 'lo', pos: 'INTJ', gloss: 'Archaic observational interjection introducing a notable sight.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['observational', 'archaic'] }),
  mkSeed({ id: 'oh.i.01', lemma: 'oh', pos: 'INTJ', gloss: 'Expressive interjection signaling surprise, recognition, or feeling.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['observational', 'surprise'] }),
  mkSeed({ id: 'ah.i.01', lemma: 'ah', pos: 'INTJ', gloss: 'Expressive interjection signaling sudden realization or relief.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['observational', 'realization'] }),
  mkSeed({ id: 'hey.i.01', lemma: 'hey', pos: 'INTJ', gloss: 'Informal alert interjection attracting immediate attention.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['alert', 'informal'] }),
  mkSeed({ id: 'whoa.i.01', lemma: 'whoa', pos: 'INTJ', gloss: 'Exclamatory interjection urging halt or expressing astonishment.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['surprise', 'caution'] }),
  mkSeed({ id: 'wow.i.01', lemma: 'wow', pos: 'INTJ', gloss: 'Emphatic interjection expressing amazement or admiration.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['surprise', 'admiration'] }),
  mkSeed({ id: 'ugh.i.01', lemma: 'ugh', pos: 'INTJ', gloss: 'Informal interjection expressing disgust or dismay.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['dismay', 'informal'] }),
  mkSeed({ id: 'oops.i.01', lemma: 'oops', pos: 'INTJ', gloss: 'Informal interjection acknowledging an inadvertent slip.', sig: 'CPT', hypernymId: 'utterance_cue.i.01', tags: ['mistake', 'informal'] }),
];

function cloneSynset(s: LexicalSynsetNode): LexicalSynsetNode {
  const troponymOf = typeof s.troponymOf === 'string' && s.troponymOf.trim()
    ? toAsciiLower(s.troponymOf.trim())
    : undefined;
  const entails = normalizeFrameRefList(s.entails);
  const causes = normalizeFrameRefList(s.causes);
  const derivesFrom = normalizeDerivationLink(s.derivesFrom);
  const registerPolarity = normalizeRegisterPolarity(s.registerPolarity);
  const {
    troponymOf: _dropTrop,
    entails: _dropEntails,
    causes: _dropCauses,
    derivesFrom: _dropDerives,
    registerPolarity: _dropReg,
    ...rest
  } = s;
  return {
    ...rest,
    hyponymIds: [...s.hyponymIds],
    meronymPartIds: [...s.meronymPartIds],
    holonymIds: [...s.holonymIds],
    synonyms: [...s.synonyms],
    antonyms: [...s.antonyms],
    inflections: [...s.inflections],
    tags: [...s.tags],
    contextCueTags: [...s.contextCueTags],
    ...(s.preconditions ? { preconditions: [...s.preconditions] } : {}),
    ...(s.effects ? { effects: [...s.effects] } : {}),
    ...(troponymOf ? { troponymOf } : {}),
    ...(entails ? { entails } : {}),
    ...(causes ? { causes } : {}),
    ...(derivesFrom ? { derivesFrom } : {}),
    ...(registerPolarity ? { registerPolarity } : {}),
  };
}

function synsetToNuid(s: LexicalSynsetNode, worldCode = 'YGG', creatorCode = 'ODIN'): string {
  const sig = (s.sig || 'CPT').toUpperCase();
  const slug = toNuidSegment(`${s.lemma}${s.id.split('.').pop() ?? '01'}`);
  return `${worldCode}-${sig}-${slug}-FE-${creatorCode}`;
}

export function validateLexicalCardAgainstTemplate(card: {
  sig?: string;
  type?: string;
  templateId?: string | null;
  fields?: Record<string, unknown>;
}): TemplateFieldValidationReport {
  const fieldByKey = new Map<string, { path: string; type: 'text' | 'list' | 'link' | 'number' | 'checklist'; question?: string; linksTo?: string[] }>();
  for (const sec of YGGDRASIL_LEXICAL_TEMPLATE.sections) {
    for (const f of sec.fields) {
      const entry = {
        path: f.path,
        type: f.type,
        question: f.questions?.[0],
        linksTo: f.links_to,
      };
      fieldByKey.set(f.path.toLowerCase(), entry);
      fieldByKey.set(f.id.toLowerCase(), entry);
      fieldByKey.set(`cpt_${f.id.toLowerCase()}`, entry);
      fieldByKey.set(`lex_${f.id.toLowerCase()}`, entry);
    }
  }

  const resolvedPaths: Record<string, string> = {};
  const expectedLinkSet = new Set<string>();
  const issues: TemplateFieldValidationIssue[] = [];
  const tbdQuestions: Array<{ field: string; path?: string; question?: string }> = [];

  for (const [k, value] of Object.entries(card.fields ?? {})) {
    const def = fieldByKey.get(k.toLowerCase());
    if (def) {
      resolvedPaths[k] = def.path;
      for (const target of def.linksTo ?? []) expectedLinkSet.add(target);
    }
    const isTbd =
      (typeof value === 'string' && /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(value.trim())) ||
      (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string' && /^\[TBD/i.test(value[0]));
    if (isTbd) {
      tbdQuestions.push({
        field: k,
        ...(def ? { path: def.path } : {}),
        ...(def?.question ? { question: def.question } : {}),
      });
      issues.push({
        field: k,
        ...(def ? { path: def.path, expectedType: def.type } : {}),
        code: 'LS1602',
        severity: 'info',
        message: `LS1602: Field "${k}" holds unresolved [TBD]${def?.question ? ` (${def.question})` : ''}`,
      });
    }
  }

  return {
    templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
    sig: String(card.sig || card.type || 'CPT').toUpperCase(),
    valid: !issues.some((i) => i.severity === 'error' || i.severity === 'warning'),
    resolvedPaths,
    expectedLinkTargets: Array.from(expectedLinkSet).sort(),
    issues,
    tbdQuestions,
  };
}

/**
 * Yggdrasil Fractal Lexical Graph:
 * Stores taxonomic hypernyms (vertical containers), physical/phase meronyms (sub-containers),
 * synonym rings, antonyms, POS/verb valency, and polysemous sense nodes inside Odin's graph.
 */
export class YggdrasilLexicalGraph {
  private synsets = new Map<string, LexicalSynsetNode>();
  private surfaceToSynsetIds: Record<string, string[]> = Object.create(null);
  private wordSigRawWeights: Record<string, Record<string, number>> = Object.create(null);
  private wordTotalWeight: Record<string, number> = Object.create(null);
  private wordSigSpread: Record<string, number> = Object.create(null);
  private wordSigNegativeWeights: Record<string, Record<string, { weight: number; opposes: string }>> = Object.create(null);
  private antonymPairs: Record<string, string[]> = Object.create(null);
  private wordCollocations: Record<string, Record<string, number>> = Object.create(null);
  private knownSigCount = 1;
  private closedClassGrammarCache: ClosedClassGrammarSets | null = null;
  private learningFrozen = false;

  public constructor(snapshot?: YggdrasilLexiconSnapshot, options?: { seedless?: boolean }) {
    if (snapshot && snapshot.version === 1 && Array.isArray(snapshot.synsets) && snapshot.synsets.length > 0) {
      this.importSnapshot(snapshot);
    } else if (options?.seedless) {
      this.rebuildIndices();
    } else {
      for (const s of SEED_SYNSETS) {
        this.synsets.set(s.id, cloneSynset(s));
      }
      this.rebuildIndices();
    }
  }

  protected hasSynsetRaw(cleanId: string): boolean {
    return this.synsets.has(cleanId);
  }

  protected getSynsetRaw(cleanId: string): Readonly<LexicalSynsetNode> | undefined {
    return this.synsets.get(cleanId);
  }

  protected iterateSynsetsRaw(): IterableIterator<Readonly<LexicalSynsetNode>> {
    return this.synsets.values();
  }

  protected getSynsetCountRaw(): number {
    return this.synsets.size;
  }

  protected lookupSurfaceIdsRaw(cleanWord: string): readonly string[] {
    return hasOwn(this.surfaceToSynsetIds, cleanWord) ? this.surfaceToSynsetIds[cleanWord] : [];
  }

  protected getAntonymsRaw(cleanWord: string): readonly string[] {
    return hasOwn(this.antonymPairs, cleanWord) ? this.antonymPairs[cleanWord] : [];
  }

  protected getKnownSigCountRaw(): number {
    return this.knownSigCount;
  }

  public createOverlayView(options: LexicalOverlayViewOptions = {}): LexicalOverlayView {
    return new LexicalOverlayView(this, options);
  }

  public peekSynset(id: string): Readonly<LexicalSynsetNode> | undefined {
    const clean = toAsciiLower(String(id ?? '').trim());
    return this.getSynsetRaw(clean);
  }

  public forEachSynset(visitor: (node: Readonly<LexicalSynsetNode>) => void): void {
    for (const node of this.iterateSynsetsRaw()) {
      visitor(node);
    }
  }

  public get size(): number {
    return this.getSynsetCountRaw();
  }

  public getSynset(id: string): LexicalSynsetNode | undefined {
    const clean = toAsciiLower(String(id ?? '').trim());
    const found = this.getSynsetRaw(clean);
    return found ? cloneSynset(found as LexicalSynsetNode) : undefined;
  }

  public listSynsets(): LexicalSynsetNode[] {
    return Array.from(this.iterateSynsetsRaw()).map((n) => cloneSynset(n as LexicalSynsetNode));
  }

  private registerSurface(surface: string, synsetId: string): void {
    const clean = normalizeToken(surface);
    if (!clean) return;
    const list = hasOwn(this.surfaceToSynsetIds, clean) ? this.surfaceToSynsetIds[clean] : [];
    if (!list.includes(synsetId)) {
      list.push(synsetId);
      this.surfaceToSynsetIds[clean] = list;
    }
  }

  private isSyntheticStubNode(s: Readonly<LexicalSynsetNode>): boolean {
    if (s.status === 'tbd' || s.id.endsWith('.part') || s.tags.includes('auto-hypernym')) {
      return true;
    }
    const g = String(s.gloss ?? '').trim();
    return /^Component\/phase of\b/i.test(g) || /^Taxonomic category containing\b/i.test(g);
  }

  private resolveEffectiveSigInternal(synset: Readonly<LexicalSynsetNode>): string {
    if (synset.sig && synset.sig !== 'CPT') return synset.sig;
    const visited = new Set<string>([synset.id]);
    let curId = synset.hypernymId;
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const parent = this.getSynsetRaw(curId);
      if (!parent) break;
      if (parent.sig && parent.sig !== 'CPT') return parent.sig;
      curId = parent.hypernymId;
    }
    return synset.sig || 'CPT';
  }

  private addRawSigEvidence(token: string, sig: string, weight: number, activeSigs: Set<string>): void {
    const clean = toAsciiLower(token.trim());
    if (clean.length < 2 || AFFINITY_STOPWORDS.has(clean)) return;
    if (!hasOwn(this.wordSigRawWeights, clean)) {
      this.wordSigRawWeights[clean] = Object.create(null) as Record<string, number>;
    }
    const map = this.wordSigRawWeights[clean];
    const prevVal = hasOwn(map, sig) ? map[sig] : 0;
    const nextVal = Math.min(14.0, prevVal + weight);
    const delta = nextVal - prevVal;
    if (delta <= 0) return;
    map[sig] = nextVal;
    this.wordTotalWeight[clean] = (hasOwn(this.wordTotalWeight, clean) ? this.wordTotalWeight[clean] : 0) + delta;
    activeSigs.add(sig);
  }

  private addCollocation(a: string, b: string, weight: number): void {
    const ca = a.trim().toLowerCase();
    const cb = b.trim().toLowerCase();
    if (ca.length < 2 || cb.length < 2 || ca === cb) return;
    if (AFFINITY_STOPWORDS.has(ca) || AFFINITY_STOPWORDS.has(cb)) return;
    if (!hasOwn(this.wordCollocations, ca)) {
      this.wordCollocations[ca] = Object.create(null) as Record<string, number>;
    }
    if (!hasOwn(this.wordCollocations, cb)) {
      this.wordCollocations[cb] = Object.create(null) as Record<string, number>;
    }
    this.wordCollocations[ca][cb] = (hasOwn(this.wordCollocations[ca], cb) ? this.wordCollocations[ca][cb] : 0) + weight;
    this.wordCollocations[cb][ca] = (hasOwn(this.wordCollocations[cb], ca) ? this.wordCollocations[cb][ca] : 0) + weight;
  }

  private addAntonymPair(a: string, b: string): void {
    const ca = a.trim().toLowerCase();
    const cb = b.trim().toLowerCase();
    if (ca.length < 2 || cb.length < 2 || ca === cb) return;
    const listA = hasOwn(this.antonymPairs, ca) ? this.antonymPairs[ca] : [];
    if (!listA.includes(cb)) {
      listA.push(cb);
      this.antonymPairs[ca] = listA;
    }
    const listB = hasOwn(this.antonymPairs, cb) ? this.antonymPairs[cb] : [];
    if (!listB.includes(ca)) {
      listB.push(ca);
      this.antonymPairs[cb] = listB;
    }
  }

  private scanAlphaTokensFast(text: string, onToken: (tok: string) => void): void {
    const len = text.length;
    let start = -1;
    for (let i = 0; i <= len; i += 1) {
      const code = i < len ? text.charCodeAt(i) : 0;
      const isAlpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
      if (isAlpha) {
        if (start === -1) start = i;
      } else if (start !== -1) {
        const wLen = i - start;
        if (wLen >= 2 && wLen <= 24) {
          onToken(toAsciiLower(text.slice(start, i)));
        }
        start = -1;
      }
    }
  }

  private lookupAffinityMapKey(dict: Record<string, unknown>, word: string): string | null {
    const clean = word.trim().toLowerCase();
    if (!clean) return null;
    if (hasOwn(dict, clean)) return clean;
    if (clean.endsWith('ies') && clean.length > 4) {
      const yForm = `${clean.slice(0, -3)}y`;
      if (hasOwn(dict, yForm)) return yForm;
    }
    if (clean.endsWith('es') && clean.length > 4) {
      const noEs = clean.slice(0, -2);
      if (hasOwn(dict, noEs)) return noEs;
    }
    if (clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 3) {
      const noS = clean.slice(0, -1);
      if (hasOwn(dict, noS)) return noS;
    }
    return null;
  }

  private rebuildIndices(): void {
    this.closedClassGrammarCache = null;
    this.surfaceToSynsetIds = Object.create(null);
    this.wordSigRawWeights = Object.create(null);
    this.wordTotalWeight = Object.create(null);
    this.wordSigSpread = Object.create(null);
    this.wordSigNegativeWeights = Object.create(null);
    this.antonymPairs = Object.create(null);
    this.wordCollocations = Object.create(null);

    for (const s of this.synsets.values()) {
      s.hyponymIds = [];
    }
    for (const s of this.synsets.values()) {
      if (s.hypernymId) {
        const parent = this.synsets.get(s.hypernymId);
        if (parent && !parent.hyponymIds.includes(s.id)) {
          parent.hyponymIds.push(s.id);
        }
      }
      for (const partId of s.meronymPartIds) {
        const partNode = this.synsets.get(partId);
        if (partNode && !partNode.holonymIds.includes(s.id)) {
          partNode.holonymIds.push(s.id);
        }
      }
      for (const wholeId of s.holonymIds) {
        const wholeNode = this.synsets.get(wholeId);
        if (wholeNode && !wholeNode.meronymPartIds.includes(s.id)) {
          wholeNode.meronymPartIds.push(s.id);
        }
      }
      if (s.status !== 'tbd') {
        this.registerSurface(s.lemma, s.id);
        for (const syn of s.synonyms) this.registerSurface(syn, s.id);
        for (const inf of s.inflections) this.registerSurface(inf, s.id);
      }
    }

    const activeSigs = new Set<string>();
    const antonymQueue: Array<{ lemma: string; sig: string; antonym: string }> = [];
    const learnedGenericDomainTags = new Set<string>([
      'flora', 'fauna', 'item', 'language', 'location', 'cuisine', 'event', 'character',
      'region', 'commerce', 'technology', 'vehicle', 'character_profile', 'concept', 'ecology',
    ]);

    for (const s of this.synsets.values()) {
      if (this.isSyntheticStubNode(s)) continue;
      if (ROOT_SYNSET_IDS.has(s.id)) continue;

      const parentNode = s.hypernymId ? this.synsets.get(s.hypernymId) : undefined;
      const isParkedOnStub = Boolean(parentNode && this.isSyntheticStubNode(parentNode));
      const effSig = isParkedOnStub ? 'CPT' : this.resolveEffectiveSigInternal(s);
      const lemmaClean = s.lemma.replace(/_/g, ' ').trim().toLowerCase();
      const isCuratedSeed = s.status === 'seed' || s.provenance === 'yggdrasil-seed';
      const lemmaW = isCuratedSeed ? 3.0 : 0.7;
      const synW = isCuratedSeed ? 2.6 : 0.55;
      const infW = isCuratedSeed ? 2.0 : 0.45;
      const meroW = isCuratedSeed ? 2.4 : 0.6;
      const tagW = isCuratedSeed ? 1.8 : 0.35;
      const hypW = isCuratedSeed ? 1.6 : 0.4;
      const glossW = isCuratedSeed ? 1.0 : 0.2;

      for (const ant of s.antonyms) {
        this.addAntonymPair(s.lemma, ant);
        if (effSig && effSig !== 'CPT') {
          antonymQueue.push({ lemma: s.lemma, sig: effSig, antonym: ant });
        }
      }

      const collocationBag: string[] = [];
      const addCueToken = (raw: string, sigW: number, colTokWeight: number) => {
        this.scanAlphaTokensFast(raw, (tok) => {
          if (tok.length < 3 || AFFINITY_STOPWORDS.has(tok)) return;
          if (effSig && effSig !== 'CPT' && sigW > 0) {
            this.addRawSigEvidence(tok, effSig, sigW, activeSigs);
          }
          if (colTokWeight > 0 && collocationBag.length < 24 && !collocationBag.includes(tok)) {
            collocationBag.push(tok);
          }
        });
      };

      addCueToken(lemmaClean, lemmaW, 1);
      for (const syn of s.synonyms) addCueToken(syn.replace(/_/g, ' '), synW, 1);
      for (const inf of s.inflections) addCueToken(inf.replace(/_/g, ' '), infW, 1);
      for (const tag of s.tags) {
        if (tag.startsWith('obj:') || tag.startsWith('poss:') || tag.startsWith('subj:')) continue;
        const cleanTag = (tag.startsWith('part:') ? tag.slice(5) : tag).replace(/_/g, ' ').trim().toLowerCase();
        if (!cleanTag) continue;
        if (!isCuratedSeed && learnedGenericDomainTags.has(cleanTag)) continue;
        addCueToken(cleanTag, tag.startsWith('part:') ? meroW : tagW, 1);
      }
      if (isCuratedSeed) {
        for (const cue of s.contextCueTags) addCueToken(cue.replace(/_/g, ' '), 1.8, 1);
      }

      for (const pid of s.meronymPartIds) {
        const pNode = this.synsets.get(pid);
        const partLabel = pNode ? pNode.lemma : pid.replace(/\.(?:[nvrapcdi]|prn)\..*$/, '');
        addCueToken(partLabel.replace(/_/g, ' '), meroW, 1);
        if (pNode) {
          for (const pinf of pNode.inflections) addCueToken(pinf, infW, 1);
        }
      }
      for (const hid of s.holonymIds) {
        const hNode = this.synsets.get(hid);
        if (hNode) addCueToken(hNode.lemma.replace(/_/g, ' '), isCuratedSeed ? 2.0 : 0.9, 1);
      }

      if (s.hypernymId) {
        const parent = this.synsets.get(s.hypernymId);
        if (parent && !ROOT_SYNSET_IDS.has(parent.id) && !ABSTRACT_META_ROOTS.has(parent.lemma)) {
          addCueToken(parent.lemma.replace(/_/g, ' '), hypW, 1);
        }
      }

      if (s.gloss) {
        addCueToken(s.gloss, glossW, 1);
      }

      for (let i = 0; i < collocationBag.length; i += 1) {
        const a = collocationBag[i];
        const aIsMain = a === s.lemma || s.synonyms.includes(a);
        for (let j = i + 1; j < collocationBag.length; j += 1) {
          const b = collocationBag[j];
          const bIsMain = b === s.lemma || s.synonyms.includes(b);
          const w = aIsMain || bIsMain ? 1.2 : 0.4;
          this.addCollocation(a, b, w);
        }
      }
    }

    this.knownSigCount = Math.max(1, activeSigs.size);
    for (const token of Object.keys(this.wordSigRawWeights)) {
      if (!hasOwn(this.wordSigRawWeights, token)) continue;
      this.wordSigSpread[token] = Math.max(1, Object.keys(this.wordSigRawWeights[token]).length);
    }

    for (const entry of antonymQueue) {
      const antClean = entry.antonym.replace(/_/g, ' ').trim().toLowerCase();
      this.scanAlphaTokensFast(antClean, (tok) => {
        if (tok.length < 3 || AFFINITY_STOPWORDS.has(tok)) return;
        const rawPos =
          hasOwn(this.wordSigRawWeights, tok) && hasOwn(this.wordSigRawWeights[tok], entry.sig)
            ? this.wordSigRawWeights[tok][entry.sig]
            : 0;
        if (rawPos >= 1.5) return;
        if (!hasOwn(this.wordSigNegativeWeights, tok)) {
          this.wordSigNegativeWeights[tok] = Object.create(null) as Record<string, { weight: number; opposes: string }>;
        }
        const negMap = this.wordSigNegativeWeights[tok];
        const prev = hasOwn(negMap, entry.sig) ? negMap[entry.sig] : { weight: 0, opposes: entry.lemma };
        negMap[entry.sig] = {
          weight: Math.min(8.0, prev.weight + 2.2),
          opposes: prev.opposes,
        };
      });
    }
  }

  public getClosedClassGrammarSets(): ClosedClassGrammarSets {
    if (this.closedClassGrammarCache) return this.closedClassGrammarCache;

    const determiners = new Set<string>();
    const pronounsSubject = new Set<string>();
    const pronounsPossessive = new Set<string>();
    const pronounsObject = new Set<string>();
    const pronounsAll = new Set<string>();
    const auxiliaries = new Set<string>();
    const prepositions = new Set<string>();
    const coordinatingConjunctions = new Set<string>();
    const subordinatingConjunctions = new Set<string>();
    const conjunctions = new Set<string>();
    const interjections = new Set<string>();
    const negations = new Set<string>();

    const addForms = (target: Set<string>, s: LexicalSynsetNode) => {
      const base = toAsciiLower(s.lemma.trim());
      if (base) target.add(base);
      for (const inf of s.inflections) {
        const cleanInf = toAsciiLower(inf.trim());
        if (cleanInf) target.add(cleanInf);
      }
    };

    for (const s of this.iterateSynsetsRaw()) {
      if (s.status === 'tbd' || ROOT_SYNSET_IDS.has(s.id) || this.isSyntheticStubNode(s)) continue;
      const base = toAsciiLower(s.lemma.trim());
      if (s.pos === 'DET') {
        addForms(determiners, s);
      } else if (s.pos === 'PRON') {
        addForms(pronounsAll, s);
        if (base) {
          if (s.tags.includes('subject')) pronounsSubject.add(base);
          if (s.tags.includes('object')) pronounsObject.add(base);
          if (s.tags.includes('possessive')) pronounsPossessive.add(base);
        }
        for (const tag of s.tags) {
          if (tag.startsWith('subj:')) {
            const form = tag.slice(5).trim().toLowerCase();
            if (form) pronounsSubject.add(form);
          } else if (tag.startsWith('obj:')) {
            const form = tag.slice(4).trim().toLowerCase();
            if (form) pronounsObject.add(form);
          } else if (tag.startsWith('poss:')) {
            const form = tag.slice(5).trim().toLowerCase();
            if (form) pronounsPossessive.add(form);
          }
        }
      } else if (s.pos === 'VERB' && s.tags.includes('auxiliary')) {
        addForms(auxiliaries, s);
      } else if (s.pos === 'ADP') {
        addForms(prepositions, s);
      } else if (s.pos === 'CONJ') {
        addForms(conjunctions, s);
        if (s.tags.includes('subordinating')) {
          addForms(subordinatingConjunctions, s);
        } else {
          addForms(coordinatingConjunctions, s);
        }
      } else if (s.pos === 'INTJ') {
        addForms(interjections, s);
      }
      if (s.tags.includes('negation')) {
        addForms(negations, s);
      }
    }

    this.closedClassGrammarCache = {
      determiners,
      pronounsSubject,
      pronounsPossessive,
      pronounsObject,
      pronounsAll,
      auxiliaries,
      prepositions,
      coordinatingConjunctions,
      subordinatingConjunctions,
      conjunctions,
      interjections,
      negations,
    };
    return this.closedClassGrammarCache;
  }

  public getAntonyms(word: string): string[] {
    const clean = normalizeToken(word);
    if (!clean) return [];
    const direct = [...this.getAntonymsRaw(clean)];
    const syn = this.lookupSynsetsForWord(clean)[0];
    if (syn) {
      for (const a of syn.antonyms) {
        if (!direct.includes(a)) direct.push(a);
      }
    }
    return direct;
  }

  public getWordSigAffinities(
    word: string,
  ): Array<{ sig: string; weight: number; weightMilli?: number; negativeWeights?: Array<{ sig: string; weight: number; opposes: string }> }> {
    const clean = word.trim().toLowerCase();
    const posKey = this.lookupAffinityMapKey(this.wordSigRawWeights, clean);
    const out: Array<{
      sig: string;
      weight: number;
      weightMilli?: number;
      negativeWeights?: Array<{ sig: string; weight: number; opposes: string }>;
    }> = [];
    const negKey = this.lookupAffinityMapKey(this.wordSigNegativeWeights, clean);
    const negList: Array<{ sig: string; weight: number; opposes: string }> = [];
    if (negKey) {
      const negMap = this.wordSigNegativeWeights[negKey];
      for (const sig of Object.keys(negMap)) {
        if (!hasOwn(negMap, sig)) continue;
        negList.push({ sig, weight: Math.round(negMap[sig].weight * 1000) / 1000, opposes: negMap[sig].opposes });
      }
    }
    if (posKey) {
      const rawMap = this.wordSigRawWeights[posKey];
      const total = this.wordTotalWeight[posKey] || 1;
      const spread = this.wordSigSpread[posKey] || 1;
      const icf = Math.log(1 + this.knownSigCount / spread);
      for (const sig of Object.keys(rawMap)) {
        if (!hasOwn(rawMap, sig)) continue;
        const r = rawMap[sig];
        const w = Math.log(1 + r) * (r / (total + 1.5)) * icf;
        const weightMilli = quantizeToMilliInt(w);
        out.push({
          sig,
          weight: weightMilli / 1000,
          weightMilli,
          ...(negList.length > 0 ? { negativeWeights: negList } : {}),
        });
      }
      out.sort((a, b) => b.weight - a.weight || compareCodeUnit(a.sig, b.sig));
    }
    return out;
  }

  public scoreTextSigAffinities(
    input: string | readonly string[],
    options: { posHint?: LexicalPos; includeNeighbors?: boolean; titleTokens?: readonly string[] } = {},
  ): SigAffinityScore[] {
    const tokenCounts = Object.create(null) as Record<string, number>;
    const uniqueTokens: string[] = [];
    const titleSet = new Set<string>((options.titleTokens ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));

    const pushToken = (tok: string) => {
      if (tok.length < 2 || AFFINITY_STOPWORDS.has(tok)) return;
      if (!hasOwn(tokenCounts, tok)) {
        tokenCounts[tok] = 0;
        uniqueTokens.push(tok);
      }
      tokenCounts[tok] += 1;
    };

    if (Array.isArray(input)) {
      for (const piece of input) {
        this.scanAlphaTokensFast(String(piece ?? ''), pushToken);
      }
    } else {
      this.scanAlphaTokensFast(String(input ?? ''), pushToken);
    }

    const directScores = Object.create(null) as Record<string, number>;
    const neighborScores = Object.create(null) as Record<string, number>;
    const antonymPenaltiesMap = Object.create(null) as Record<string, number>;
    const contributorsMap = Object.create(null) as Record<string, SigAffinityContributor[]>;
    const penaltiesDetailMap = Object.create(null) as Record<string, SigAntonymPenalty[]>;
    const candidateSigs = new Set<string>();
    const includeNeighbors = options.includeNeighbors !== false;

    for (const tok of uniqueTokens) {
      const cnt = tokenCounts[tok];
      const mult = (1 + 0.25 * Math.min(3, cnt - 1)) * (titleSet.has(tok) ? 1.5 : 1.0);

      const posKey = this.lookupAffinityMapKey(this.wordSigRawWeights, tok);
      if (posKey) {
        const rawMap = this.wordSigRawWeights[posKey];
        const total = this.wordTotalWeight[posKey] || 1;
        const spread = this.wordSigSpread[posKey] || 1;
        const icf = Math.log(1 + this.knownSigCount / spread);

        for (const sig of Object.keys(rawMap)) {
          if (!hasOwn(rawMap, sig)) continue;
          const r = rawMap[sig];
          const w = Math.log(1 + r) * (r / (total + 1.5)) * icf * mult;
          if (w <= 0) continue;
          candidateSigs.add(sig);
          directScores[sig] = (hasOwn(directScores, sig) ? directScores[sig] : 0) + w;
          const cList = hasOwn(contributorsMap, sig) ? contributorsMap[sig] : [];
          cList.push({ token: tok, weight: Math.round(w * 1000) / 1000 });
          contributorsMap[sig] = cList;

          if (includeNeighbors && hasOwn(SIG_NEIGHBORHOODS, sig)) {
            for (const nb of SIG_NEIGHBORHOODS[sig]) {
              const nw = w * nb.weight;
              if (nw <= 0.02) continue;
              candidateSigs.add(nb.sig);
              neighborScores[nb.sig] = (hasOwn(neighborScores, nb.sig) ? neighborScores[nb.sig] : 0) + nw;
            }
          }
        }
      }

      const negKey = this.lookupAffinityMapKey(this.wordSigNegativeWeights, tok);
      if (negKey) {
        const negMap = this.wordSigNegativeWeights[negKey];
        for (const sig of Object.keys(negMap)) {
          if (!hasOwn(negMap, sig)) continue;
          const pen = negMap[sig].weight * 0.65 * mult;
          candidateSigs.add(sig);
          antonymPenaltiesMap[sig] = (hasOwn(antonymPenaltiesMap, sig) ? antonymPenaltiesMap[sig] : 0) + pen;
          const pList = hasOwn(penaltiesDetailMap, sig) ? penaltiesDetailMap[sig] : [];
          pList.push({ token: tok, opposes: negMap[sig].opposes, weight: Math.round(pen * 1000) / 1000 });
          penaltiesDetailMap[sig] = pList;
        }
      }
    }

    const results: SigAffinityScore[] = [];
    for (const sig of candidateSigs) {
      const d = hasOwn(directScores, sig) ? directScores[sig] : 0;
      const n = hasOwn(neighborScores, sig) ? neighborScores[sig] : 0;
      const p = hasOwn(antonymPenaltiesMap, sig) ? antonymPenaltiesMap[sig] : 0;
      if (d <= 0 && n <= 0 && p <= 0) continue;
      const contribs = (hasOwn(contributorsMap, sig) ? contributorsMap[sig] : [])
        .sort((a, b) => b.weight - a.weight || compareCodeUnit(a.token, b.token))
        .slice(0, 6);
      const pens = (hasOwn(penaltiesDetailMap, sig) ? penaltiesDetailMap[sig] : [])
        .sort((a, b) => b.weight - a.weight || compareCodeUnit(a.token, b.token))
        .slice(0, 4);
      const scoreMilli = quantizeToMilliInt(d + n - p);
      results.push({
        sig,
        score: scoreMilli / 1000,
        scoreMilli,
        directScore: Math.round(d * 1000) / 1000,
        neighborScore: Math.round(n * 1000) / 1000,
        antonymPenalty: Math.round(p * 1000) / 1000,
        contributors: contribs,
        antonymPenalties: pens,
      });
    }

    results.sort((a, b) => b.score - a.score || b.directScore - a.directScore || compareCodeUnit(a.sig, b.sig));
    return results;
  }

  private resolveFrameFilterTarget(raw: string | undefined): { id: string; lemma: string } | null {
    const clean = toAsciiLower(String(raw ?? '').trim());
    if (!clean) return null;
    const direct = this.getSynsetRaw(clean);
    if (direct) return { id: direct.id, lemma: direct.lemma };
    const hit = this.disambiguateWordSense(clean);
    if (hit) return { id: hit.id, lemma: hit.lemma };
    return { id: clean, lemma: normalizeToken(clean) };
  }

  private matchesTroponymTarget(node: Readonly<LexicalSynsetNode>, target: { id: string; lemma: string }): boolean {
    let cur = node.troponymOf ? toAsciiLower(node.troponymOf.trim()) : '';
    const visited = new Set<string>([node.id]);
    let depth = 0;
    while (cur && depth < 4 && !visited.has(cur)) {
      visited.add(cur);
      if (cur === target.id || cur === target.lemma) return true;
      const parent = this.getSynsetRaw(cur);
      if (!parent) break;
      if (parent.id === target.id || parent.lemma === target.lemma) return true;
      cur = parent.troponymOf ? toAsciiLower(parent.troponymOf.trim()) : '';
      depth += 1;
    }
    return false;
  }

  private matchesFrameRefList(refs: readonly string[] | undefined, target: { id: string; lemma: string }): boolean {
    if (!Array.isArray(refs) || refs.length === 0) return false;
    for (let i = 0; i < refs.length; i += 1) {
      const refClean = toAsciiLower(String(refs[i] ?? '').trim());
      if (!refClean) continue;
      if (refClean === target.id || refClean === target.lemma) return true;
      const refNode = this.getSynsetRaw(refClean);
      if (refNode && (refNode.id === target.id || refNode.lemma === target.lemma)) return true;
    }
    return false;
  }

  private matchesDerivationTarget(node: Readonly<LexicalSynsetNode>, target: { id: string; lemma: string }): boolean {
    if (!node.derivesFrom) return false;
    const baseClean = toAsciiLower(node.derivesFrom.baseId.trim());
    if (!baseClean) return false;
    if (baseClean === target.id || baseClean === target.lemma) return true;
    const baseNode = this.getSynsetRaw(baseClean);
    return Boolean(baseNode && (baseNode.id === target.id || baseNode.lemma === target.lemma));
  }

  public collectSkippedTbdIds(limit = 32): string[] {
    const cap = Math.max(0, Math.trunc(limit));
    if (cap === 0) return [];
    const seen = new Set<string>();
    for (const s of this.iterateSynsetsRaw()) {
      if (s.status === 'tbd' && !s.id.endsWith('.part')) {
        seen.add(s.id);
      }
    }
    return Array.from(seen).sort(compareCodeUnit).slice(0, cap);
  }

  public scoreCandidateWordsForSlot(options: SlotScoringOptions): ScoredSlotCandidate[] {
    const pos = normalizeLexicalPos(String(options.pos ?? 'NOUN')) ?? 'NOUN';
    const targetSig = options.targetSig ? options.targetSig.trim().toUpperCase() : '';
    const polarity = options.polarity ?? 'affirmative';
    const limit = Math.max(1, Math.min(30, Math.round(options.limit ?? 8)));
    const excludeSet = new Set((options.exclude ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean));
    const ctxTokens: string[] = [];
    for (const t of options.contextTokens ?? []) {
      this.scanAlphaTokensFast(String(t ?? ''), (tok) => {
        if (tok.length >= 2 && !ctxTokens.includes(tok)) ctxTokens.push(tok);
      });
    }
    const focusClean = options.focusTerm ? normalizeToken(options.focusTerm) : '';
    if (focusClean && !ctxTokens.includes(focusClean)) ctxTokens.unshift(focusClean);

    const troponymTarget = options.troponymOf ? this.resolveFrameFilterTarget(options.troponymOf) : null;
    const causesTarget = options.causes ? this.resolveFrameFilterTarget(options.causes) : null;
    const entailsTarget = options.entails ? this.resolveFrameFilterTarget(options.entails) : null;
    const derivesTarget = options.derivesFrom ? this.resolveFrameFilterTarget(options.derivesFrom) : null;
    const registerTarget = options.register ? normalizeLexicalRegister(options.register) : null;
    const hasIntensityBounds =
      options.minIntensityMilli !== undefined || options.maxIntensityMilli !== undefined;
    const minIntensityMilli = options.minIntensityMilli !== undefined
      ? clampRegisterIntensityMilli(options.minIntensityMilli)
      : REGISTER_INTENSITY_MIN_MILLI;
    const maxIntensityMilli = options.maxIntensityMilli !== undefined
      ? clampRegisterIntensityMilli(options.maxIntensityMilli)
      : REGISTER_INTENSITY_MAX_MILLI;
    const requireFrameMatch = options.requireFrameMatch === true;
    const hasAnyFrameFilter = Boolean(
      troponymTarget || causesTarget || entailsTarget || derivesTarget || registerTarget || hasIntensityBounds,
    );

    const activeAntonymTargets = new Set<string>();
    if (focusClean) {
      for (const a of this.getAntonyms(focusClean)) activeAntonymTargets.add(a);
    }
    for (const ct of ctxTokens) {
      for (const a of this.getAntonyms(ct)) activeAntonymTargets.add(a);
    }

    const neighborTargets = new Map<string, number>();
    if (targetSig && hasOwn(SIG_NEIGHBORHOODS, targetSig)) {
      for (const nb of SIG_NEIGHBORHOODS[targetSig]) {
        neighborTargets.set(nb.sig, nb.weight);
      }
    }

    const scored: ScoredSlotCandidate[] = [];
    const seenLemmas = new Set<string>();
    const requestedRole = options.roleTag ? options.roleTag.trim().toLowerCase() : '';

    for (const s of this.iterateSynsetsRaw()) {
      if (s.pos !== pos) continue;
      if (this.isSyntheticStubNode(s) || ROOT_SYNSET_IDS.has(s.id)) continue;
      if (s.tags.includes('auxiliary') && requestedRole !== 'auxiliary') continue;
      if (s.tags.includes('negation') && requestedRole !== 'negation') continue;
      const lemmaLow = s.lemma.toLowerCase();
      if (excludeSet.has(lemmaLow) || seenLemmas.has(lemmaLow)) continue;
      seenLemmas.add(lemmaLow);

      const effSig = this.resolveEffectiveSigInternal(s);
      let positiveScore = 0.25;
      let negativePenalty = 0;
      let frameBonusMilli = 0;
      const reasons: string[] = [];

      if (hasAnyFrameFilter) {
        if (troponymTarget) {
          if (this.matchesTroponymTarget(s, troponymTarget)) {
            frameBonusMilli += 3200;
            reasons.push(`troponymOf=${troponymTarget.lemma}`);
          } else if (requireFrameMatch) {
            continue;
          }
        }
        if (causesTarget) {
          if (this.matchesFrameRefList(s.causes, causesTarget)) {
            frameBonusMilli += 3200;
            reasons.push(`causes=${causesTarget.lemma}`);
          } else if (requireFrameMatch) {
            continue;
          }
        }
        if (entailsTarget) {
          if (this.matchesFrameRefList(s.entails, entailsTarget)) {
            frameBonusMilli += 2800;
            reasons.push(`entails=${entailsTarget.lemma}`);
          } else if (requireFrameMatch) {
            continue;
          }
        }
        if (derivesTarget) {
          if (this.matchesDerivationTarget(s, derivesTarget)) {
            frameBonusMilli += 3000;
            reasons.push(`derivesFrom=${derivesTarget.lemma}`);
          } else if (requireFrameMatch) {
            continue;
          }
        }
        if (registerTarget) {
          if (s.registerPolarity) {
            if (s.registerPolarity.register === registerTarget) {
              const clampedIntensity = clampRegisterIntensityMilli(s.registerPolarity.intensityMilli);
              const inBounds = clampedIntensity >= minIntensityMilli && clampedIntensity <= maxIntensityMilli;
              if (inBounds) {
                frameBonusMilli += hasIntensityBounds ? 3000 : 2500;
                reasons.push(`register=${registerTarget}:${clampedIntensity}`);
              } else if (requireFrameMatch) {
                continue;
              } else {
                frameBonusMilli += 1500;
                reasons.push(`register=${registerTarget}:out-of-range`);
              }
            } else if (requireFrameMatch) {
              continue;
            } else {
              frameBonusMilli -= 1000;
              reasons.push(`register-mismatch=${s.registerPolarity.register}`);
            }
          } else if (s.tags.includes(registerTarget)) {
            if (hasIntensityBounds && requireFrameMatch) {
              continue;
            }
            frameBonusMilli += 1200;
            reasons.push(`register-tag=${registerTarget}`);
          } else if (requireFrameMatch) {
            continue;
          }
        } else if (hasIntensityBounds) {
          if (s.registerPolarity) {
            const clampedIntensity = clampRegisterIntensityMilli(s.registerPolarity.intensityMilli);
            if (clampedIntensity < minIntensityMilli || clampedIntensity > maxIntensityMilli) {
              if (requireFrameMatch) continue;
            } else {
              frameBonusMilli += 500;
              reasons.push(`intensity=${clampedIntensity}`);
            }
          } else if (requireFrameMatch) {
            continue;
          }
        }
      }

      if (targetSig) {
        if (effSig === targetSig) {
          positiveScore += 3.5;
          reasons.push(`sig=${targetSig}`);
        } else if (neighborTargets.has(effSig)) {
          const nw = neighborTargets.get(effSig)!;
          positiveScore += 3.0 * nw;
          reasons.push(`neighbor-sig=${effSig}`);
        }
        const aff = this.getWordSigAffinities(lemmaLow).find((a) => a.sig === targetSig);
        if (aff && aff.weight > 0) {
          const affPts = Math.min(3.5, aff.weight * 2.5);
          positiveScore += affPts;
          reasons.push(`affinity=${aff.weight.toFixed(2)}`);
        }
      }

      if (options.roleTag) {
        const rt = options.roleTag.trim().toLowerCase();
        if (s.tags.includes(rt) || s.contextCueTags.includes(rt)) {
          positiveScore += 4.0;
          reasons.push(`role=${rt}`);
        }
      }

      const cuePool = new Set<string>([...s.tags, ...s.contextCueTags]);
      const colMap = hasOwn(this.wordCollocations, lemmaLow) ? this.wordCollocations[lemmaLow] : null;
      let ctxHits = 0;
      for (const ct of ctxTokens) {
        if (cuePool.has(ct)) {
          positiveScore += 1.6;
          ctxHits += 1;
        } else if (colMap && hasOwn(colMap, ct)) {
          positiveScore += Math.min(2.4, colMap[ct] * 1.1);
          ctxHits += 1;
        }
      }
      if (ctxHits > 0) reasons.push(`context-cues=${ctxHits}`);

      const isDirectAntonymConflict =
        activeAntonymTargets.has(lemmaLow) ||
        s.antonyms.some((a) => ctxTokens.includes(a) || a === focusClean);
      const negSigWeight =
        targetSig &&
          hasOwn(this.wordSigNegativeWeights, lemmaLow) &&
          hasOwn(this.wordSigNegativeWeights[lemmaLow], targetSig)
          ? this.wordSigNegativeWeights[lemmaLow][targetSig].weight
          : 0;

      if (polarity === 'contrast') {
        if (isDirectAntonymConflict) {
          positiveScore += 5.5;
          reasons.push('contrast-antonym');
        }
        if (negSigWeight > 0) {
          positiveScore += Math.min(3.0, negSigWeight * 0.75);
          reasons.push(`opposes-${targetSig}`);
        }
      } else {
        if (isDirectAntonymConflict) {
          negativePenalty += 6.5;
          reasons.push('antonym-conflict');
        }
        if (negSigWeight > 0) {
          negativePenalty += Math.min(4.0, negSigWeight);
          reasons.push(`negative-${targetSig}`);
        }
      }

      if (typeof options.habitBonusFn === 'function') {
        const rawHabit = Math.trunc(options.habitBonusFn(lemmaLow) || 0);
        const boundedHabit = Math.max(-200, Math.min(200, rawHabit));
        if (boundedHabit !== 0) {
          positiveScore += boundedHabit / 100;
          reasons.push(`habit=${boundedHabit}`);
        }
      }

      const netScoreMilli = quantizeToMilliInt(positiveScore - negativePenalty) + frameBonusMilli;
      const netScore = netScoreMilli / 1000;
      scored.push({
        lemma: s.lemma.replace(/_/g, ' '),
        synsetId: s.id,
        pos: s.pos,
        sig: effSig,
        score: netScore,
        scoreMilli: netScoreMilli,
        positiveScore: Math.round(positiveScore * 1000) / 1000,
        negativePenalty: Math.round(negativePenalty * 1000) / 1000,
        reasons,
      });
    }

    scored.sort((a, b) => (b.scoreMilli ?? 0) - (a.scoreMilli ?? 0) || b.positiveScore - a.positiveScore || compareCodeUnit(a.lemma, b.lemma));
    return scored.slice(0, limit);
  }

  public lookupSynsetsForWord(word: string, posFilter?: LexicalPos): LexicalSynsetNode[] {
    const clean = normalizeToken(word);
    if (!clean) return [];
    const ids = this.lookupSurfaceIdsRaw(clean);
    if (ids.length === 0) return [];
    const out: LexicalSynsetNode[] = [];
    for (const id of ids) {
      const node = this.getSynsetRaw(id);
      if (!node) continue;
      if (posFilter && node.pos !== posFilter) continue;
      out.push(cloneSynset(node as LexicalSynsetNode));
    }
    return out;
  }

  public lookupLemmaAndPos(word: string): { lemma: string; pos: LexicalPos; synsetId: string; arity?: number } | null {
    const clean = normalizeToken(word);
    if (!clean) return null;
    const ids = this.lookupSurfaceIdsRaw(clean);
    if (ids.length === 0) return null;
    // Prefer exact lemma match first, then first registered sense
    for (const id of ids) {
      const n = this.getSynsetRaw(id);
      if (n && n.lemma === clean) {
        return { lemma: n.lemma, pos: n.pos, synsetId: n.id, ...(n.arity !== undefined ? { arity: n.arity } : {}) };
      }
    }
    const first = this.getSynsetRaw(ids[0]);
    if (!first) return null;
    return { lemma: first.lemma, pos: first.pos, synsetId: first.id, ...(first.arity !== undefined ? { arity: first.arity } : {}) };
  }

  public walkHypernymChain(synsetId: string): LexicalSynsetNode[] {
    const chain: LexicalSynsetNode[] = [];
    const visited = new Set<string>();
    let curId: string | null = toAsciiLower(synsetId);
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const node = this.getSynsetRaw(curId);
      if (!node) break;
      chain.push(cloneSynset(node as LexicalSynsetNode));
      curId = node.hypernymId;
    }
    return chain;
  }

  private buildPhylumPath(chain: readonly LexicalSynsetNode[]): string {
    const topDown = [...chain].reverse();
    let startIdx = 0;
    while (startIdx < topDown.length - 1 && ABSTRACT_META_ROOTS.has(topDown[startIdx].lemma)) {
      startIdx += 1;
    }
    return topDown
      .slice(startIdx)
      .map((n) => n.lemma)
      .join('.');
  }

  public collectInheritedMeronyms(synsetId: string): string[] {
    const chain = this.walkHypernymChain(synsetId);
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const node of chain) {
      for (const pid of node.meronymPartIds) {
        const partNode = this.getSynsetRaw(pid);
        const label = partNode ? partNode.lemma : pid.replace(/\.(?:[nvrapcdi]|prn)\.\d+$/, '');
        if (!seen.has(label)) {
          seen.add(label);
          parts.push(label);
        }
      }
      for (const t of node.tags) {
        if (!t.startsWith('part:')) continue;
        const pLabel = t.slice(5);
        if (pLabel && !seen.has(pLabel)) {
          seen.add(pLabel);
          parts.push(pLabel);
        }
      }
    }
    return parts;
  }

  public collectDescendantHyponyms(rootSynsetId: string): string[] {
    const cleanRoot = toAsciiLower(rootSynsetId);
    const rootNode = this.getSynsetRaw(cleanRoot) ?? this.disambiguateWordSense(rootSynsetId);
    if (!rootNode) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    const queue = [...rootNode.hyponymIds];
    while (queue.length > 0) {
      const cid = queue.shift()!;
      if (seen.has(cid)) continue;
      seen.add(cid);
      const child = this.getSynsetRaw(cid);
      if (!child) continue;
      out.push(child.lemma.replace(/_/g, ' '));
      for (const g of child.hyponymIds) queue.push(g);
    }
    return out;
  }

  /**
   * Resolves polysemy deterministically by intersecting candidate sense context cues,
   * collocation affinities, and antonym negative weights against Muninn's context horizon.
   */
  public disambiguateWordSense(
    word: string,
    options: {
      pos?: LexicalPos;
      contextTags?: readonly string[];
      contextText?: string;
      habitBonusFn?: (conceptKey: string) => number;
    } = {},
  ): LexicalSynsetNode | null {
    const clean = normalizeToken(word);
    if (!clean) return null;
    if (this.hasSynsetRaw(clean)) {
      return cloneSynset(this.getSynsetRaw(clean)! as LexicalSynsetNode);
    }
    const candidates = this.lookupSynsetsForWord(clean, options.pos);
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    const ctxTagSet = new Set(
      (options.contextTags ?? []).map((t) => normalizeToken(t.replace(/^#/, ''))).filter(Boolean),
    );
    const lowCtx = (options.contextText ?? '').toLowerCase();
    const paddedCtx = lowCtx ? ` ${lowCtx.replace(/[^a-z0-9]+/g, ' ').trim()} ` : '';
    const ctxTokens: string[] = [];
    if (lowCtx) {
      this.scanAlphaTokensFast(lowCtx, (tok) => {
        if (tok.length >= 3 && !AFFINITY_STOPWORDS.has(tok) && !ctxTokens.includes(tok)) {
          ctxTokens.push(tok);
        }
      });
    }

    let best = candidates[0];
    let bestScore = -Infinity;
    for (const cand of candidates) {
      let score = cand.lemma === clean ? 2 : 0;
      const chain = this.walkHypernymChain(cand.id);
      const allCues = new Set<string>([
        ...cand.contextCueTags,
        ...cand.tags,
        cand.sig.toLowerCase(),
        ...chain.flatMap((n) => [...n.tags, n.lemma]),
      ]);
      for (const cue of allCues) {
        if (ctxTagSet.has(normalizeToken(cue))) {
          score += 10;
        }
        if (lowCtx && cue.length >= 3 && lowCtx.includes(cue.replace(/_/g, ' '))) {
          score += 6;
        }
      }

      if (ctxTokens.length > 0) {
        const colKey = this.lookupAffinityMapKey(this.wordCollocations, cand.lemma);
        if (colKey) {
          const colMap = this.wordCollocations[colKey];
          let colSum = 0;
          for (const ct of ctxTokens) {
            if (hasOwn(colMap, ct)) colSum += colMap[ct];
          }
          score += Math.min(8, colSum * 1.2);
        }
      }

      // Antonym negative weight against conflicting surrounding context (unless negated/contrasted)
      if (paddedCtx && cand.antonyms.length > 0) {
        const hasContrastCue = /\b(?:not|never|but|yet|although|unlike|without)\b/.test(paddedCtx);
        if (!hasContrastCue) {
          for (const ant of cand.antonyms) {
            const cleanAnt = ant.replace(/_/g, ' ').trim().toLowerCase();
            if (cleanAnt.length >= 3 && paddedCtx.includes(` ${cleanAnt} `)) {
              score -= 4.0;
            }
          }
        }
      }

      if (typeof options.habitBonusFn === 'function') {
        const rawHabit = Math.trunc(options.habitBonusFn(cand.lemma.toLowerCase()) || 0);
        score += Math.max(-200, Math.min(200, rawHabit)) / 100;
      }

      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return best;
  }

  public resolveInheritedSigAndTags(
    titleOrPhrase: string,
    options: { pos?: LexicalPos; contextTags?: readonly string[]; contextText?: string } = {},
  ): ResolvedLexicalTaxon | null {
    const cleanedPhrase = String(titleOrPhrase ?? '').trim();
    if (!cleanedPhrase) return null;

    let synset = this.disambiguateWordSense(cleanedPhrase, options);
    if (!synset) {
      // English noun-phrase head resolution: check words right-to-left (skipping tiny articles)
      const tokens = cleanedPhrase
        .split(/[^A-Za-z0-9_]+/)
        .map((t) => normalizeToken(t))
        .filter((t) => t.length >= 3);
      for (let i = tokens.length - 1; i >= 0; i -= 1) {
        const hit = this.disambiguateWordSense(tokens[i], {
          pos: options.pos ?? 'NOUN',
          contextTags: options.contextTags,
          contextText: options.contextText,
        });
        if (hit && (hit.pos === 'NOUN' || options.pos !== undefined)) {
          synset = hit;
          break;
        }
      }
    }
    if (!synset) return null;

    const chain = this.walkHypernymChain(synset.id);
    let resolvedSig = synset.sig;
    if (resolvedSig === 'CPT') {
      for (const ancestor of chain) {
        if (ancestor.sig && ancestor.sig !== 'CPT') {
          resolvedSig = ancestor.sig;
          break;
        }
      }
    }
    const inheritedTags = dedupeStrings(chain.flatMap((n) => [n.lemma, ...n.tags]));
    const meronymParts = this.collectInheritedMeronyms(synset.id);
    const category = SIG_CATEGORY_LABELS[resolvedSig] ?? 'General Purpose';
    const phylum = this.buildPhylumPath(chain);

    return {
      sig: resolvedSig,
      category,
      phylum,
      inheritedTags,
      meronymParts,
      synset,
      chain,
    };
  }

  public lookupWordProfile(
    word: string,
    options: { pos?: LexicalPos; contextTags?: readonly string[]; contextText?: string } = {},
  ): YggdrasilWordProfile | null {
    const clean = String(word ?? '').trim();
    if (!clean) return null;
    const synset = this.disambiguateWordSense(clean, options);
    if (!synset) return null;
    const chain = this.walkHypernymChain(synset.id);
    let resolvedSig = synset.sig;
    if (resolvedSig === 'CPT') {
      for (const ancestor of chain) {
        if (ancestor.sig && ancestor.sig !== 'CPT') {
          resolvedSig = ancestor.sig;
          break;
        }
      }
    }
    const parentNode = synset.hypernymId ? this.getSynsetRaw(synset.hypernymId) : undefined;
    const isAnimate =
      ANIMATE_SIG_SET.has(resolvedSig) ||
      chain.some((n) => n.lemma === 'animal' || n.lemma === 'person' || n.lemma === 'organism');
    return {
      lemma: synset.lemma,
      pos: synset.pos,
      sig: resolvedSig,
      synsetId: synset.id,
      gloss: synset.gloss,
      hypernym: parentNode?.lemma ?? null,
      meronyms: this.collectInheritedMeronyms(synset.id),
      inflections: [...synset.inflections],
      isAnimate,
      ...(synset.arity !== undefined ? { arity: synset.arity } : {}),
      ...(synset.preconditions ? { preconditions: [...synset.preconditions] } : {}),
      ...(synset.effects ? { effects: [...synset.effects] } : {}),
      ...(synset.primaryMaterial ? { primaryMaterial: synset.primaryMaterial } : {}),
      ...(synset.sizeCategory ? { sizeCategory: synset.sizeCategory } : {}),
      ...(synset.troponymOf ? { troponymOf: synset.troponymOf } : {}),
      ...(synset.entails ? { entails: [...synset.entails] } : {}),
      ...(synset.causes ? { causes: [...synset.causes] } : {}),
      ...(synset.derivesFrom ? { derivesFrom: { ...synset.derivesFrom } } : {}),
      ...(synset.registerPolarity ? { registerPolarity: { ...synset.registerPolarity } } : {}),
    };
  }

  private resolveFrameRefLemmas(refs: readonly string[] | undefined): string[] {
    if (!Array.isArray(refs) || refs.length === 0) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < refs.length; i += 1) {
      const refClean = toAsciiLower(String(refs[i] ?? '').trim());
      if (!refClean) continue;
      const node = this.getSynsetRaw(refClean) ?? this.disambiguateWordSense(refClean);
      if (node && node.status === 'tbd') continue;
      const label = node ? node.lemma.replace(/_/g, ' ') : refClean.replace(/\.(?:[nvrapcdi]|prn)\.\d+$/, '').replace(/_/g, ' ');
      if (label && !seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
    }
    return out.sort(compareCodeUnit);
  }

  private collectTroponymChildren(target: { id: string; lemma: string }): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const s of this.iterateSynsetsRaw()) {
      if (s.status === 'tbd' || !s.troponymOf) continue;
      const tropClean = toAsciiLower(s.troponymOf.trim());
      if (tropClean === target.id || tropClean === target.lemma) {
        const label = s.lemma.replace(/_/g, ' ');
        if (!seen.has(label)) {
          seen.add(label);
          out.push(label);
        }
      }
    }
    return out.sort(compareCodeUnit);
  }

  private collectDerivedLemmas(target: { id: string; lemma: string }, affixRuleFilter?: string): string[] {
    const ruleClean = affixRuleFilter ? toAsciiLower(affixRuleFilter.trim()) : '';
    const out: string[] = [];
    const seen = new Set<string>();
    for (const s of this.iterateSynsetsRaw()) {
      if (s.status === 'tbd' || !s.derivesFrom) continue;
      if (ruleClean && toAsciiLower(s.derivesFrom.affixRuleId) !== ruleClean) continue;
      if (!this.matchesDerivationTarget(s, target)) continue;
      const label = s.lemma.replace(/_/g, ' ');
      if (!seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
    }
    return out.sort(compareCodeUnit);
  }

  /**
   * Answers Tracery dynamic `lex:<target>.<relation>`, `lex:score:<POS>:<SIG_OR_TERM>`,
   * `lex:frame:<axis>:<target>`, `lex:morph:<affixRule>:<target>`, and
   * `lex:register:<reg>[:<POS>[:<focus>]]` queries deterministically.
   */
  public queryLexicalPool(expr: string): string[] {
    const trimmed = String(expr ?? '').trim();
    if (!trimmed) return [];
    const lowTrimmed = toAsciiLower(trimmed);

    if (lowTrimmed.startsWith('frame:')) {
      const rest = trimmed.slice(6);
      const colonIdx = rest.indexOf(':');
      if (colonIdx <= 0) return [];
      const axis = toAsciiLower(rest.slice(0, colonIdx).trim());
      const targetArg = rest.slice(colonIdx + 1).trim();
      const targetNode = this.getSynsetRaw(toAsciiLower(targetArg)) ?? this.disambiguateWordSense(targetArg);
      if (!targetNode || targetNode.status === 'tbd') return [];
      if (axis === 'causes' || axis === 'cause') return this.resolveFrameRefLemmas(targetNode.causes);
      if (axis === 'entails' || axis === 'entail') return this.resolveFrameRefLemmas(targetNode.entails);
      if (axis === 'troponymof') {
        if (!targetNode.troponymOf) return [];
        const parent = this.getSynsetRaw(toAsciiLower(targetNode.troponymOf));
        if (parent && parent.status === 'tbd') return [];
        return parent ? [parent.lemma.replace(/_/g, ' ')] : [targetNode.troponymOf.replace(/_/g, ' ')];
      }
      if (axis === 'troponym' || axis === 'troponyms') {
        return this.collectTroponymChildren({ id: targetNode.id, lemma: targetNode.lemma });
      }
      if (axis === 'preconditions') return targetNode.preconditions ? [...targetNode.preconditions].sort(compareCodeUnit) : [];
      if (axis === 'effects') return targetNode.effects ? [...targetNode.effects].sort(compareCodeUnit) : [];
      if (axis === 'material') return targetNode.primaryMaterial ? [targetNode.primaryMaterial] : [];
      if (axis === 'size') return targetNode.sizeCategory ? [targetNode.sizeCategory] : [];
      if (axis === 'arity') return targetNode.arity !== undefined ? [String(targetNode.arity)] : [];
      if (axis === 'register') return targetNode.registerPolarity ? [targetNode.registerPolarity.register] : [];
      return [];
    }

    if (lowTrimmed.startsWith('morph:')) {
      const rest = trimmed.slice(6);
      const colonIdx = rest.indexOf(':');
      if (colonIdx <= 0) return [];
      const affixRule = rest.slice(0, colonIdx).trim();
      const targetArg = rest.slice(colonIdx + 1).trim();
      const targetNode = this.getSynsetRaw(toAsciiLower(targetArg)) ?? this.disambiguateWordSense(targetArg);
      const target = targetNode
        ? { id: targetNode.id, lemma: targetNode.lemma }
        : { id: toAsciiLower(targetArg), lemma: normalizeToken(targetArg) };
      if (!target.id) return [];
      return this.collectDerivedLemmas(target, affixRule);
    }

    if (lowTrimmed.startsWith('register:')) {
      const parts = trimmed.split(':').map((p) => p.trim());
      const reg = normalizeLexicalRegister(parts[1] ?? '');
      if (!reg) return [];
      const posArg = parts[2] ? normalizeLexicalPos(parts[2]) : 'ADJ';
      if (!posArg) return [];
      const focusArg = parts[3] ? parts[3].trim() : '';
      return this.scoreCandidateWordsForSlot({
        pos: posArg,
        register: reg,
        ...(focusArg ? { focusTerm: focusArg } : {}),
        requireFrameMatch: true,
        limit: 8,
      }).map((c) => c.lemma);
    }

    if (lowTrimmed.startsWith('score:')) {
      const parts = trimmed.split(':').map((p) => p.trim());
      const posArg = normalizeLexicalPos(parts[1] ?? 'ADJ') ?? 'ADJ';
      const targetArg = parts[2] ?? '';
      const upperTarget = targetArg.toUpperCase();
      const focusNode = targetArg ? this.disambiguateWordSense(targetArg) : null;
      const resolvedSig =
        upperTarget && this.getKnownSigCountRaw() > 0 && /^[A-Z]{3,4}$/.test(upperTarget)
          ? upperTarget
          : focusNode
            ? this.resolveEffectiveSigInternal(focusNode)
            : '';
      const ctxTokens = focusNode
        ? [focusNode.lemma, ...focusNode.tags, ...this.collectInheritedMeronyms(focusNode.id)]
        : targetArg
          ? [targetArg.toLowerCase()]
          : [];
      const ranked = this.scoreCandidateWordsForSlot({
        pos: posArg,
        ...(resolvedSig && resolvedSig !== 'CPT' ? { targetSig: resolvedSig } : {}),
        ...(focusNode ? { focusTerm: focusNode.lemma } : {}),
        contextTokens: ctxTokens,
        limit: 5,
      });
      if (ranked.length === 0) return [];
      const topScore = ranked[0].score;
      const minThreshold = topScore >= 2 ? Math.max(1.0, topScore * 0.5) : topScore - 0.25;
      const strong = ranked.filter((c) => c.score >= minThreshold);
      return (strong.length > 0 ? strong : ranked.slice(0, 1)).map((c) => c.lemma);
    }

    const dotIdx = trimmed.lastIndexOf('.');
    if (dotIdx <= 0) {
      const node = this.disambiguateWordSense(trimmed);
      return node ? [node.lemma, ...node.synonyms] : [];
    }
    const target = trimmed.slice(0, dotIdx).trim();
    const rel = toAsciiLower(trimmed.slice(dotIdx + 1).trim());

    if (rel === 'sig') {
      const upperSig = target.toUpperCase();
      return Array.from(this.iterateSynsetsRaw())
        .filter((s) => !this.isSyntheticStubNode(s) && this.resolveEffectiveSigInternal(s) === upperSig)
        .map((s) => s.lemma.replace(/_/g, ' '));
    }

    if (rel === 'pos') {
      const normPos = normalizeLexicalPos(target) ?? target.toUpperCase();
      return Array.from(this.iterateSynsetsRaw())
        .filter((s) => !this.isSyntheticStubNode(s) && s.pos === normPos)
        .map((s) => s.lemma.replace(/_/g, ' '));
    }

    if (rel === 'tag' || rel === 'tags') {
      const cleanTag = normalizeToken(target);
      if (!cleanTag) return [];
      return Array.from(this.iterateSynsetsRaw())
        .filter((s) => !this.isSyntheticStubNode(s) && (s.tags.includes(cleanTag) || s.contextCueTags.includes(cleanTag)))
        .map((s) => s.lemma.replace(/_/g, ' '));
    }

    const synset = this.getSynsetRaw(toAsciiLower(target)) ?? this.disambiguateWordSense(target);
    if (!synset) return [];

    if (rel === 'hyponym' || rel === 'hyponyms' || rel === 'children') {
      return this.collectDescendantHyponyms(synset.id);
    }
    if (rel === 'meronym' || rel === 'meronyms' || rel === 'parts') {
      return this.collectInheritedMeronyms(synset.id);
    }
    if (rel === 'synonym' || rel === 'synonyms') {
      return dedupeStrings([synset.lemma, ...synset.synonyms]).map((s) => s.replace(/_/g, ' '));
    }
    if (rel === 'antonym' || rel === 'antonyms') {
      return synset.antonyms.map((s) => s.replace(/_/g, ' '));
    }
    if (rel === 'hypernym' || rel === 'hypernyms') {
      return this.walkHypernymChain(synset.id)
        .slice(1)
        .map((n) => n.lemma.replace(/_/g, ' '));
    }
    if (rel === 'gloss' || rel === 'definition') {
      return synset.gloss ? [synset.gloss] : [];
    }
    if (rel === 'phylum') {
      const phylum = this.buildPhylumPath(this.walkHypernymChain(synset.id));
      return phylum ? [phylum] : [];
    }
    if (rel === 'category') {
      return [SIG_CATEGORY_LABELS[synset.sig] ?? 'General Purpose'];
    }
    if (rel === 'inflection' || rel === 'inflections') {
      return synset.inflections.map((s) => s.replace(/_/g, ' '));
    }
    if (rel === 'troponym' || rel === 'troponyms') {
      return this.collectTroponymChildren({ id: synset.id, lemma: synset.lemma });
    }
    if (rel === 'troponymof') {
      if (!synset.troponymOf) return [];
      const parent = this.getSynsetRaw(toAsciiLower(synset.troponymOf));
      if (parent && parent.status === 'tbd') return [];
      return parent ? [parent.lemma.replace(/_/g, ' ')] : [synset.troponymOf.replace(/_/g, ' ')];
    }
    if (rel === 'causes' || rel === 'cause') {
      return this.resolveFrameRefLemmas(synset.causes);
    }
    if (rel === 'entails' || rel === 'entail') {
      return this.resolveFrameRefLemmas(synset.entails);
    }
    if (rel === 'derivesfrom' || rel === 'base') {
      if (!synset.derivesFrom) return [];
      const base = this.getSynsetRaw(toAsciiLower(synset.derivesFrom.baseId));
      if (base && base.status === 'tbd') return [];
      return base ? [base.lemma.replace(/_/g, ' ')] : [synset.derivesFrom.baseId.replace(/_/g, ' ')];
    }
    if (rel === 'derivatives' || rel === 'morph') {
      return this.collectDerivedLemmas({ id: synset.id, lemma: synset.lemma });
    }
    if (rel === 'preconditions') {
      return synset.preconditions ? [...synset.preconditions].sort(compareCodeUnit) : [];
    }
    if (rel === 'effects') {
      return synset.effects ? [...synset.effects].sort(compareCodeUnit) : [];
    }
    if (rel === 'material') {
      return synset.primaryMaterial ? [synset.primaryMaterial] : [];
    }
    if (rel === 'size') {
      return synset.sizeCategory ? [synset.sizeCategory] : [];
    }
    if (rel === 'register') {
      return synset.registerPolarity ? [synset.registerPolarity.register] : [];
    }
    return [];
  }

  /**
   * Projects any synset node into Odin's canonical `CoreCardRecord` using the
   * Yggdrasil Lexical Synset schema so cards, guiding questions, and validators match.
   */
  public toCoreCardRecord(
    synsetOrWord: string | LexicalSynsetNode,
    options: { worldCode?: string; creatorCode?: string; includeTbdMarkers?: boolean } = {},
  ): CoreCardRecord | null {
    const node =
      typeof synsetOrWord === 'string'
        ? this.getSynsetRaw(toAsciiLower(synsetOrWord)) ?? this.disambiguateWordSense(synsetOrWord)
        : synsetOrWord;
    if (!node) return null;

    const chain = this.walkHypernymChain(node.id);
    const resolvedSig = node.sig || 'CPT';
    const worldCode = options.worldCode ?? 'YGG';
    const creatorCode = options.creatorCode ?? 'ODIN';
    const nuid = synsetToNuid(node, worldCode, creatorCode);
    const parentNode = node.hypernymId ? this.getSynsetRaw(node.hypernymId) : undefined;
    const parentNuid = parentNode ? synsetToNuid(parentNode, worldCode, creatorCode) : null;
    const meronyms = this.collectInheritedMeronyms(node.id);
    const phylumPath = this.buildPhylumPath(chain);

    const fields: Record<string, unknown> = {
      cpt_term: node.lemma,
      cpt_lemma: node.lemma,
      cpt_pos: node.pos,
      cpt_definition: node.gloss || '[TBD: Provide canonical definition]',
      cpt_resolved_sig: resolvedSig,
      cpt_hypernym: parentNode ? parentNode.id : options.includeTbdMarkers ? '[TBD: Parent hypernym?]' : 'root',
      cpt_hyponyms: node.hyponymIds,
      cpt_phylum_path: phylumPath || node.lemma,
      cpt_meronym_parts:
        meronyms.length > 0 ? meronyms : options.includeTbdMarkers ? ['[TBD: Constituent parts?]'] : [],
      cpt_holonym_whole: node.holonymIds,
      cpt_primary_material: node.primaryMaterial ?? (node.pos === 'VERB' ? 'Action Process' : 'Conceptual'),
      cpt_synonyms: node.synonyms,
      cpt_antonyms: node.antonyms,
      cpt_context_cues: node.contextCueTags,
      cpt_arity: node.arity ?? (node.pos === 'VERB' ? 1 : 0),
      cpt_preconditions: node.preconditions ?? [],
      cpt_effects: node.effects ?? [],
      ...(node.troponymOf ? { cpt_troponym_of: node.troponymOf } : {}),
      ...(node.entails ? { cpt_entails: [...node.entails] } : {}),
      ...(node.causes ? { cpt_causes: [...node.causes] } : {}),
      ...(node.derivesFrom ? { cpt_derives_from: { ...node.derivesFrom } } : {}),
      ...(node.registerPolarity ? { cpt_register_polarity: { ...node.registerPolarity } } : {}),
      cpt_lexical_status: node.status,
    };

    const fieldMeta: Record<string, CoreFieldMeta> = {};
    for (const sec of YGGDRASIL_LEXICAL_TEMPLATE.sections) {
      for (const f of sec.fields) {
        const key = `cpt_${f.id}`;
        fieldMeta[key] = {
          templatePath: f.path,
          fieldType: f.type,
          visibility: 'public',
          ...(f.links_to ? { linksTo: [...f.links_to] } : {}),
        };
      }
    }

    return {
      id: nuid,
      nuid,
      templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
      title: node.lemma.replace(/_/g, ' '),
      type: resolvedSig,
      sig: resolvedSig,
      tags: dedupeStrings(['yggdrasil-lexicon', node.pos.toLowerCase(), ...node.tags]),
      content: `${node.lemma} (${node.pos}): ${node.gloss}`,
      fields,
      fieldMeta,
      parentPlaceNuid: parentNuid,
      version: 1,
    };
  }

  public toCoreLinks(
    synsetId: string,
    options: { worldCode?: string; creatorCode?: string } = {},
  ): CoreLinkRecord[] {
    const node = this.getSynsetRaw(toAsciiLower(synsetId));
    if (!node) return [];
    const wc = options.worldCode ?? 'YGG';
    const cc = options.creatorCode ?? 'ODIN';
    const srcNuid = synsetToNuid(node, wc, cc);
    const links: CoreLinkRecord[] = [];

    if (node.hypernymId) {
      const parent = this.getSynsetRaw(node.hypernymId);
      if (parent) {
        links.push({
          id: `ygg-lex-isa-${node.id}-${parent.id}`,
          sourceNuid: srcNuid,
          targetNuid: synsetToNuid(parent, wc, cc),
          relationshipType: 'IS_A',
          axis: 'taxonomic',
          direction: 'forward',
        });
      }
    }
    for (const partId of node.meronymPartIds) {
      const part = this.getSynsetRaw(partId);
      links.push({
        id: `ygg-lex-part-${node.id}-${partId}`,
        sourceNuid: srcNuid,
        targetNuid: part ? synsetToNuid(part, wc, cc) : `${wc}-CPT-${toNuidSegment(partId)}-FE-${cc}`,
        relationshipType: 'HAS_PART',
        axis: 'compositional',
        direction: 'forward',
      });
    }
    for (const wholeId of node.holonymIds) {
      const whole = this.getSynsetRaw(wholeId);
      if (whole) {
        links.push({
          id: `ygg-lex-whole-${node.id}-${whole.id}`,
          sourceNuid: srcNuid,
          targetNuid: synsetToNuid(whole, wc, cc),
          relationshipType: 'PART_OF',
          axis: 'compositional',
          direction: 'forward',
        });
      }
    }
    return links;
  }

  /**
   * Projects a lexical synset into Odin's domain-general 5-pillar Cognitive Node ("UCS Lid")
   * with `facets.lexical` and zero VTT bloat.
   */
  public toCognitiveNode(
    synsetOrWord: string | LexicalSynsetNode,
    options: { worldCode?: string; creatorCode?: string } = {},
  ): CognitiveNodeView | null {
    const node =
      typeof synsetOrWord === 'string'
        ? this.getSynsetRaw(toAsciiLower(synsetOrWord)) ?? this.disambiguateWordSense(synsetOrWord)
        : synsetOrWord;
    if (!node) return null;

    const chain = this.walkHypernymChain(node.id);
    const phylum = this.buildPhylumPath(chain);
    const meronyms = this.collectInheritedMeronyms(node.id);
    const worldCode = options.worldCode ?? 'YGG';
    const creatorCode = options.creatorCode ?? 'ODIN';
    const nuid = synsetToNuid(node, worldCode, creatorCode);
    const resolvedSig = node.sig || 'CPT';
    const perms = defaultPermsForBoundaryState('abstract');

    const unresolvedTbd: CognitiveNodeTbdItem[] = [];
    if (node.status === 'tbd' || !node.gloss.trim()) {
      unresolvedTbd.push({
        key: 'gloss',
        question: `What is the canonical lexical definition for "${node.lemma}" (${node.pos})?`,
        source: 'yggdrasil-lexicon',
      });
    }
    if (!node.hypernymId && !ROOT_SYNSET_IDS.has(node.id)) {
      unresolvedTbd.push({
        key: 'hypernym',
        question: `What is the parent taxonomic hypernym for "${node.lemma}"?`,
        source: 'yggdrasil-lexicon',
      });
    }

    const identityBase: Omit<CognitiveNodeIdentity, 'checksum'> = {
      nuid,
      id: node.id,
      title: node.lemma,
      sig: resolvedSig,
      phylum: phylum || node.lemma,
      tags: dedupeStrings([...node.tags, ...chain.flatMap((c) => c.tags)]),
      authority: node.status === 'tbd' ? 'unresolved' : 'authored',
      provenance: 'yggdrasil-lexicon',
    };

    const payloadWithoutChecksum: Omit<CognitiveNodeView, 'identity'> & {
      identity: Omit<CognitiveNodeIdentity, 'checksum'>;
    } = {
      identity: identityBase,
      state: {
        facts: {
          pos: node.pos,
          synsetId: node.id,
          gloss: node.gloss,
          arity: node.arity ?? 0,
          status: node.status,
        },
        gauges: [
          {
            label: 'Confidence',
            current: node.status === 'tbd' ? 0 : 100,
            ceiling: 100,
            saturated: node.status !== 'tbd',
          },
        ],
        unresolvedTbd,
        openTasks: [],
      },
      boundary: {
        state: 'abstract',
        ...perms,
        clearance: 'public',
        shadowGated: false,
        summaryDigest: `${node.lemma} (${node.pos}): ${node.gloss}`,
        rolledUpTbdCount: unresolvedTbd.length,
        rolledUpRiskMilli: 0,
      },
      topology: {
        parentsByAxis: {
          ...(node.hypernymId ? { taxonomic: [node.hypernymId] } : {}),
          ...(node.holonymIds.length > 0 ? { compositional: [...node.holonymIds] } : {}),
        },
        childrenByAxis: {
          ...(node.hyponymIds.length > 0 ? { taxonomic: [...node.hyponymIds] } : {}),
          ...(meronyms.length > 0 ? { compositional: meronyms } : {}),
        },
        lateralEdges: [],
        closedRefs: [],
        transcludedRefs: [],
        adjacentNodes: dedupeStrings([...node.synonyms, ...node.antonyms]),
      },
      kinetics: {
        activeRspTraces: node.contextCueTags.map((cue) => ({
          id: cue,
          ppm: 250,
          kineticMilli: 250,
        })),
        influence: {
          tbdUncertaintyMilli: unresolvedTbd.length > 0 ? Math.min(1000, unresolvedTbd.length * 300) : 0,
          causalRiskMilli: 0,
          salienceMilli: Math.min(1000, (node.hyponymIds.length + meronyms.length) * 100),
        },
        epistemicStatus:
          node.status === 'verified'
            ? 'verified'
            : node.status === 'provisional'
              ? 'provisional'
              : node.status === 'tbd'
                ? 'tbd'
                : 'authored',
      },
      facets: {
        lexical: {
          synsetId: node.id,
          pos: node.pos,
          gloss: node.gloss,
          synonyms: [...node.synonyms],
          antonyms: [...node.antonyms],
          inflections: [...node.inflections],
          ...(node.arity !== undefined ? { arity: node.arity } : {}),
          ...(node.preconditions ? { preconditions: [...node.preconditions] } : {}),
          ...(node.effects ? { effects: [...node.effects] } : {}),
          contextCueTags: [...node.contextCueTags],
          status: node.status,
        },
      },
    };

    return {
      ...payloadWithoutChecksum,
      identity: {
        ...payloadWithoutChecksum.identity,
        checksum: computeCognitiveNodeChecksum(payloadWithoutChecksum),
      },
    };
  }

  public toUniversalContainer(synsetOrWord: string): UniversalContainer | null {
    const node =
      this.synsets.get(synsetOrWord.toLowerCase()) ?? this.disambiguateWordSense(synsetOrWord);
    if (!node) return null;
    const chain = this.walkHypernymChain(node.id);
    const phylum = this.buildPhylumPath(chain);
    const meronyms = this.collectInheritedMeronyms(node.id);
    const nuid = synsetToNuid(node);
    const resolvedSig = node.sig || 'CPT';

    return {
      identity: {
        nuid,
        id: node.id,
        title: node.lemma,
        phylum,
        sigil: resolvedSig,
        mark: 'FE',
        creator: 'ODIN',
        world: 'YGG',
        tags: dedupeStrings([...node.tags, ...chain.flatMap((c) => c.tags)]),
      },
      attributes: {
        pos: node.pos,
        synsetId: node.id,
        gloss: node.gloss,
        arity: node.arity ?? 0,
        status: node.status,
      },
      vitals: [{ label: 'Confidence', current: node.status === 'tbd' ? 0 : 100, ceiling: 100, burnout: false }],
      morphology: {
        formFactor: node.pos === 'VERB' ? 'Action Operator' : 'Taxonomic Concept',
        sizeCategory: node.sizeCategory ?? 'Medium',
        primaryMaterial: node.primaryMaterial ?? (node.pos === 'VERB' ? 'Kinematic Process' : 'Conceptual'),
        integrityPct: 100,
        color: '#60a5fa',
      },
      envelope: {
        insulationType: 'Lexical Semantic Membrane',
        permeabilityRating: 60,
        environmentalResistances: ['PolysemyDrift'],
        containmentState: 'Open',
      },
      psychology: {
        primaryDrive: node.gloss,
        alignment: 'Deterministic',
        utilityWeights: { precision: 0.9, recall: 0.8 },
        behavioralTags: node.preconditions ?? [],
      },
      demeanor: {
        auraSignature: `${phylum} [${resolvedSig}]`,
        threatRating: 0,
        sensoryResonance: node.contextCueTags.join(', ') || 'Lexical Baseline',
        perceivedStance: 'Neutral',
      },
      socialMatrix: {
        faction: 'Yggdrasil Lexicon',
        hierarchyRank: `Depth-${chain.length}`,
        reputationScore: 100,
        allegiances: node.synonyms,
        debts: node.antonyms,
      },
      contents: {
        capacity: Math.max(10, meronyms.length * 2),
        slottedItems: [],
        nestedSubEntities: meronyms.map((part) => ({
          id: `part:${part}`,
          label: part,
        })),
        ambientTraces: node.contextCueTags.map((cue) => ({ tag: cue, ppm: 250 })),
      },
      spatial: {
        localCoordinates: { x: chain.length, y: 0, z: meronyms.length },
        parentContainerId: node.hypernymId,
        adjacentNodes: dedupeStrings([...node.synonyms, ...node.antonyms]),
        zoneContext: `Yggdrasil::${resolvedSig}`,
      },
    };
  }

  /**
   * Projects all hypernym, meronym, and synonym relations into a `DirectedGraphIndex`
   * so Huginn's `@QUERY:parents`, `@QUERY:bfs`, and `@QUERY:path` walk the lexicon natively.
   */
  public toDirectedGraphIndex(): DirectedGraphIndex {
    const lines: string[] = [];
    for (const s of this.iterateSynsetsRaw()) {
      if (s.hypernymId) {
        lines.push(`[[${s.id}]] >>is_a>> [[${s.hypernymId}]]`);
      }
      for (const childId of s.hyponymIds) {
        lines.push(`[[${s.id}]] >>contains_subtype>> [[${childId}]]`);
      }
      for (const partId of s.meronymPartIds) {
        lines.push(`[[${s.id}]] >>has_part>> [[${partId}]]`);
      }
      for (const wholeId of s.holonymIds) {
        lines.push(`[[${s.id}]] >>part_of>> [[${wholeId}]]`);
      }
    }
    return buildDirectedGraphIndex(lines.join('\n'));
  }

  public syncLexiconIntoWorld(
    world: CoreWorldState,
    options: { includeLinks?: boolean } = {},
  ): { cardCount: number; linkCount: number } {
    let cardCount = 0;
    let linkCount = 0;
    const seenLinkIds = new Set(world.links.map((l) => l.id));
    for (const s of this.iterateSynsetsRaw()) {
      const card = this.toCoreCardRecord(s);
      if (!card) continue;
      world.cards.set(card.nuid, card);
      cardCount += 1;
      if (options.includeLinks !== false) {
        for (const link of this.toCoreLinks(s.id)) {
          if (!seenLinkIds.has(link.id)) {
            seenLinkIds.add(link.id);
            world.links.push(link);
            linkCount += 1;
          }
        }
      }
    }
    return { cardCount, linkCount };
  }

  /**
   * Detects when an unknown word (or unmapped POS sense) creates a knowledge gap,
   * opening a standard `CoreCardRecord` with `[TBD]` slots, `TbdHorizonNode[]` frontier items,
   * and a pending `CoreProposalRecord` containing `YGGDRASIL_LEXICAL_TEMPLATE` questions.
   */
  public detectLexicalKnowledgeGap(
    word: string,
    options: { posHint?: LexicalPos; contextText?: string; anchorNuid?: string; tick?: number } = {},
  ): LexicalKnowledgeGapReport {
    const clean = normalizeToken(word);
    const knownAll = this.lookupSynsetsForWord(clean);
    const knownForPos = options.posHint ? knownAll.filter((k) => k.pos === options.posHint) : knownAll;
    const isGap = knownForPos.length === 0;

    const targetPos: LexicalPos = options.posHint ?? 'NOUN';
    const provisionalSynsetId = `${clean || 'unknown'}.${posSuffix(targetPos)}.tbd`;
    const provisionalNuid = `YGG-CPT-${toNuidSegment(clean)}-FE-TBD`;

    const qList: string[] = [];
    const unresolvedFieldMeta: Record<string, CoreFieldMeta> = {};
    for (const sec of YGGDRASIL_LEXICAL_TEMPLATE.sections) {
      for (const f of sec.fields) {
        if (['definition', 'hypernym', 'meronym_parts', 'synonyms', 'preconditions', 'effects'].includes(f.id)) {
          if (f.questions && f.questions.length > 0) {
            qList.push(f.questions[0].replace('this word', `"${word.trim()}"`).replace('this entity or action', `"${word.trim()}"`));
          }
        }
        unresolvedFieldMeta[`cpt_${f.id}`] = {
          templatePath: f.path,
          fieldType: f.type,
          visibility: 'public',
          ...(f.links_to ? { linksTo: [...f.links_to] } : {}),
        };
      }
    }

    const provisionalCard: CoreCardRecord = {
      id: provisionalNuid,
      nuid: provisionalNuid,
      templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
      title: word.trim() || clean,
      type: 'CPT',
      sig: 'CPT',
      tags: ['yggdrasil-lexicon', 'tbd-gap', targetPos.toLowerCase()],
      content: options.contextText?.trim() || `[TBD: Define lexical synset for "${word.trim()}"]`,
      fields: {
        cpt_term: clean,
        cpt_lemma: clean,
        cpt_pos: targetPos,
        cpt_definition: `[TBD: ${qList[0] ?? 'Define meaning'}]`,
        cpt_hypernym: `[TBD: ${qList[1] ?? 'Parent hypernym container?'}]`,
        cpt_meronym_parts: `[TBD: ${qList[2] ?? 'Parts or phases?'}]`,
        cpt_synonyms: `[TBD: ${qList[3] ?? 'Synonyms?'}]`,
        cpt_lexical_status: isGap ? 'tbd' : 'verified',
      },
      fieldMeta: unresolvedFieldMeta,
      version: 1,
    };

    const frontierNodes: TbdHorizonNode[] = isGap
      ? [
        {
          id: `tbd-lex-missing-def-${clean}`,
          kind: 'missing_sig_field',
          authorityLayer: 'Unresolved',
          anchorSourceNuid: options.anchorNuid ?? provisionalNuid,
          fieldKey: 'cpt_definition',
          promptQuestion: `Lexical gap "${word.trim()}": What is its meaning, parent category (hypernym), and constituent parts (meronyms)?`,
          inferredTags: ['lexical-gap', targetPos.toLowerCase(), clean],
          resolutionMode: 'scribe_proposal',
        },
        {
          id: `tbd-lex-unlinked-${clean}`,
          kind: 'unlinked_mention',
          authorityLayer: 'Unresolved',
          anchorSourceNuid: options.anchorNuid ?? provisionalNuid,
          unlinkedTarget: word.trim(),
          promptQuestion: `Uncharted concept "${word.trim()}": Link to an existing Yggdrasil hypernym card or propose a new Synset Container.`,
          inferredTags: ['unlinked-mention', clean],
          resolutionMode: 'scribe_proposal',
        },
      ]
      : [];

    const proposalKind: CoreProposalRecord['kind'] = knownAll.length > 0 ? 'card.update' : 'card.create';
    const proposal: CoreProposalRecord = {
      id: `prop-lex-${clean}-${knownAll.length + 1}`,
      kind: proposalKind,
      status: 'pending',
      targetNuid: knownAll.length > 0 ? synsetToNuid(knownAll[0]) : provisionalNuid,
      templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
      title: word.trim(),
      sig: 'CPT',
      content: provisionalCard.content,
      tags: [...provisionalCard.tags],
      fields: { ...provisionalCard.fields },
      actor: 'agent:yggdrasil-frontier',
      rationale: isGap
        ? `Detected unresolved lexical node "${provisionalSynsetId}" in prose context.`
        : `Existing synset coverage found for "${clean}".`,
      source: 'yggdrasil-lexical-frontier',
      tick: options.tick ?? 1,
      rawInput: options.contextText,
    };

    return {
      word: clean,
      isGap,
      knownSynsets: knownForPos.length > 0 ? knownForPos : knownAll,
      provisionalCard,
      frontierNodes,
      proposal,
      tbdQuestions: qList,
    };
  }

  private resolveHypernymNode(hypernymRef: string | null | undefined): LexicalSynsetNode | undefined {
    if (!hypernymRef) return undefined;
    const clean = toAsciiLower(hypernymRef.trim());
    return (this.getSynsetRaw(clean) as LexicalSynsetNode | undefined) ?? this.disambiguateWordSense(clean) ?? undefined;
  }

  /**
   * Derives multi-layer semantic, taxonomic, domain, meronym, and gloss context-cue tags
   * for a synset or concept card using Yggdrasil's hypernym lineage and empirical SIG affinities.
   */
  public deriveSemanticTagsForSynset(input: {
    lemma: string;
    pos: LexicalPos;
    gloss: string;
    sig?: string;
    hypernymId?: string | null;
    meronymParts?: readonly string[];
    synonyms?: readonly string[];
    existingTags?: readonly string[];
    existingContextCues?: readonly string[];
  }): { tags: string[]; contextCueTags: string[] } {
    const normalizedExistingTags = (input.existingTags ?? [])
      .map((t) => {
        const low = String(t ?? '').trim().toLowerCase();
        if (!low) return '';
        if (low.startsWith('part:')) {
          const rest = normalizeToken(low.slice(5));
          return rest ? `part:${rest}` : '';
        }
        return low;
      })
      .filter(Boolean);
    const existingTags = dedupeStrings(normalizedExistingTags);
    const existingCues = dedupeStrings([...(input.existingContextCues ?? [])]);
    if (existingTags.includes('auto-hypernym')) {
      return { tags: existingTags, contextCueTags: existingCues };
    }

    const cleanLemma = normalizeToken(input.lemma);
    const selfInflections = new Set<string>([
      cleanLemma,
      ...generateRegularInflections(cleanLemma, input.pos),
    ]);
    const sigDomainMap: Record<string, string> = {
      LAN: 'language',
      FLO: 'flora',
      FAU: 'fauna',
      ECO: 'ecology',
      CHM: 'chemistry',
      MED: 'medicine',
      AST: 'astronomy',
      GEO: 'geography',
      REG: 'region',
      ARC: 'architecture',
      INT: 'interior',
      FAC: 'facility',
      ORG: 'organization',
      GOV: 'government',
      GLD: 'guild',
      COM: 'commerce',
      CUI: 'cuisine',
      MAT: 'material',
      TEC: 'technology',
      SKL: 'skill',
      EVN: 'event',
      CHA: 'character',
      PER: 'person',
      LOC: 'location',
      ITM: 'item',
      VEH: 'vehicle',
      WEP: 'weapon',
      ARM: 'armor',
      CAL: 'calendar',
      CLM: 'climate',
      LAW: 'law',
      REL: 'religion',
      ART: 'art',
      MUS: 'music',
      LIT: 'literature',
      HIS: 'history',
      PSY: 'psychology',
      SOC: 'society',
      MIL: 'military',
      NAV: 'navigation',
      AGR: 'agriculture',
      MOD: 'module',
      REF: 'reference',
    };
    const fillerStop = new Set<string>([
      'study', 'analysis', 'system', 'process', 'method', 'object', 'element', 'feature',
      'quality', 'state', 'condition', 'action', 'activity', 'having', 'relating', 'pertaining',
      'characterized', 'consisting', 'composed', 'typically', 'usually', 'especially',
      'particular', 'specific', 'general', 'various', 'certain', 'common', 'used', 'using',
      'made', 'form', 'type', 'kind', 'sort', 'branch', 'field', 'area', 'aspect', 'part',
      'parts', 'group', 'set', 'unit', 'item', 'thing', 'entity', 'concept', 'category',
      'including', 'involving', 'concerned', 'associated', 'connected', 'related',
    ]);

    const tags: string[] = [...existingTags];
    const cues: string[] = [...existingCues];

    // 1. Canonical SIG domain tag
    const sigKey = (input.sig ?? '').trim().toUpperCase();
    if (sigKey && hasOwn(sigDomainMap, sigKey)) {
      const domTag = sigDomainMap[sigKey];
      if (domTag && domTag !== cleanLemma) {
        tags.push(domTag);
      }
    }

    // 2. Taxonomic hypernym lineage (up to 3 ancestor hops)
    const hypernymNode = this.resolveHypernymNode(input.hypernymId ?? undefined);
    if (hypernymNode) {
      const chain = this.walkHypernymChain(hypernymNode.id);
      let hops = 0;
      for (const anc of chain) {
        if (hops >= 3) break;
        if (
          ROOT_SYNSET_IDS.has(anc.id) ||
          ABSTRACT_META_ROOTS.has(anc.lemma) ||
          this.isSyntheticStubNode(anc)
        ) {
          continue;
        }
        const ancLemma = normalizeToken(anc.lemma);
        if (ancLemma && ancLemma.length >= 3 && !selfInflections.has(ancLemma) && !fillerStop.has(ancLemma)) {
          tags.push(ancLemma);
          cues.push(ancLemma);
          hops += 1;
        }
        if (hops === 1) {
          for (const pt of anc.tags) {
            const pClean = normalizeToken(pt);
            if (
              pClean &&
              pClean.length >= 3 &&
              pClean !== 'auto-hypernym' &&
              pClean !== 'meronym-part' &&
              !pClean.startsWith('part:') &&
              !selfInflections.has(pClean)
            ) {
              tags.push(pClean);
              break;
            }
          }
        }
      }
    } else if (input.hypernymId) {
      const rawHyp = normalizeToken(input.hypernymId.replace(/\.(?:[nvrapcdi]|prn)\..*$/, ''));
      if (
        rawHyp &&
        rawHyp.length >= 3 &&
        !ROOT_SYNSET_IDS.has(input.hypernymId) &&
        !ABSTRACT_META_ROOTS.has(rawHyp) &&
        !fillerStop.has(rawHyp) &&
        !selfInflections.has(rawHyp)
      ) {
        tags.push(rawHyp);
        cues.push(rawHyp);
      }
    }

    // 3. Meronym structural component tags
    for (const rawPart of (input.meronymParts ?? []).slice(0, 5)) {
      const partNode = this.getSynsetRaw(rawPart);
      const partLemma = normalizeToken(
        partNode ? partNode.lemma : String(rawPart).replace(/^part:/, '').replace(/\.(?:[nvrapcdi]|prn)\..*$/, ''),
      );
      if (partLemma && partLemma.length >= 3 && !selfInflections.has(partLemma) && !META_NOISE_MERONYMS.has(partLemma)) {
        cues.push(partLemma);
        tags.push(`part:${partLemma}`);
      }
    }

    // 4. Salient gloss & empirical SIG affinity keyword extraction
    const knownGlossTokens: string[] = [];
    const substantiveGlossTokens: string[] = [];
    this.scanAlphaTokensFast(input.gloss ?? '', (tok) => {
      if (tok.length < 4) return;
      if (AFFINITY_STOPWORDS.has(tok) || fillerStop.has(tok) || selfInflections.has(tok)) return;
      const knownSyns = this.lookupSynsetsForWord(tok).filter(
        (s) => !this.isSyntheticStubNode(s) && !ROOT_SYNSET_IDS.has(s.id) && (s.pos === 'NOUN' || s.pos === 'VERB' || s.pos === 'ADJ'),
      );
      if (knownSyns.length > 0) {
        const canonical = normalizeToken(knownSyns[0].lemma) || tok;
        if (!selfInflections.has(canonical) && !fillerStop.has(canonical) && !knownGlossTokens.includes(canonical)) {
          knownGlossTokens.push(canonical);
        }
      } else if (tok.length >= 5 && !substantiveGlossTokens.includes(tok)) {
        substantiveGlossTokens.push(tok);
      }
    });

    const combinedGlossCues = [...knownGlossTokens, ...substantiveGlossTokens];
    for (const gt of combinedGlossCues.slice(0, 4)) {
      tags.push(gt);
    }
    for (const gc of combinedGlossCues.slice(0, 8)) {
      cues.push(gc);
    }

    return {
      tags: dedupeStrings(tags).slice(0, 12),
      contextCueTags: dedupeStrings(cues).slice(0, 10),
    };
  }

  /**
   * Verifies a candidate lexical assimilation proposal against Yggdrasil's structural
   * invariants (cycle detection, POS taxonomic consistency, meronym inversion, antonym
   * collision, and verb valency) before mapping directly onto Odin's native
   * `CoreProposalRecord` & `BranchOutcomeScore` contracts.
   */
  public evaluateLexicalProposal(
    proposal: LexicalAssimilationProposal,
    options: { tick?: number } = {},
  ): LexicalProposalEvaluation {
    const cleanLemma = normalizeToken(proposal.lemma);
    const existingAll = this.lookupSynsetsForWord(cleanLemma);
    const existingSamePos = existingAll.filter((n) => n.pos === proposal.pos);

    let proposalKind: LexicalProposalEvaluation['proposalKind'] = 'card.create';
    if (proposal.mergeIntoSynsetId) {
      proposalKind = 'entity.merge';
    } else if (proposal.targetSynsetId || existingSamePos.length > 0) {
      proposalKind = 'field.update';
    } else if (existingAll.length > 0) {
      proposalKind = 'card.update';
    }

    const reasons: string[] = [];
    let diagnosticCode: LexicalDiagnosticCode | undefined;

    if (!cleanLemma || !proposal.gloss || proposal.gloss.trim().length < 4) {
      diagnosticCode = 'LS-LEX-EMPTY';
      reasons.push('Lexical proposal requires non-empty lemma and descriptive gloss.');
    }

    if (
      !diagnosticCode &&
      proposal.actor !== 'creator:manual-override' &&
      isReservedSigOrSystemRef(cleanLemma, { strictUppercaseSig: false })
    ) {
      diagnosticCode = 'LS-LEX-RESERVED';
      reasons.push(`Reserved Odin/SIG/system identifier "${cleanLemma}" cannot be assimilated as a lexical synset.`);
    }

    // Resolve hypernym target and target synset ID (never inherit from a .part stub parent)
    const rawHypernymNode = this.resolveHypernymNode(proposal.hypernymId);
    const hypernymNode =
      rawHypernymNode && rawHypernymNode.id.endsWith('.part') && proposal.targetSynsetId !== rawHypernymNode.id
        ? (this.getSynsetRaw(defaultRootSynsetForPos(proposal.pos)) as LexicalSynsetNode | undefined)
        : rawHypernymNode;
    const nextIdx = existingSamePos.length + 1;
    const candidateId = toAsciiLower(
      proposal.targetSynsetId ??
      proposal.mergeIntoSynsetId ??
      (proposal.overwrite && existingSamePos.length > 0
        ? existingSamePos[0].id
        : `${cleanLemma}.${posSuffix(proposal.pos)}.${String(nextIdx).padStart(2, '0')}`),
    );

    const existingTarget = this.getSynsetRaw(candidateId);
    if (!diagnosticCode && proposal.overwrite === true && isSeedSynset(existingTarget)) {
      diagnosticCode = 'LS-LEX-SEED-LOCK';
      reasons.push(
        `Seed synset "${existingTarget!.id}" is locked ground truth and cannot be overwritten; propose a new secondary sense instead.`,
      );
    }

    // 1. Cycle Check (LS-LEX-CYCLE)
    if (!diagnosticCode && proposal.hypernymId) {
      const hyperClean = proposal.hypernymId.trim().toLowerCase();
      if (hyperClean === candidateId || hyperClean === cleanLemma) {
        diagnosticCode = 'LS-LEX-CYCLE';
        reasons.push(`Taxonomic cycle rejected: "${cleanLemma}" cannot be its own hypernym.`);
      } else if (hypernymNode) {
        const ancestors = this.walkHypernymChain(hypernymNode.id);
        if (ancestors.some((a) => a.id === candidateId || a.lemma === cleanLemma)) {
          diagnosticCode = 'LS-LEX-CYCLE';
          reasons.push(`Taxonomic cycle rejected: ancestor chain of "${hypernymNode.id}" already contains "${cleanLemma}".`);
        }
      }
    }

    // 2. POS Taxonomic Consistency (LS-LEX-POS)
    if (!diagnosticCode && hypernymNode && hypernymNode.pos !== proposal.pos) {
      diagnosticCode = 'LS-LEX-POS';
      reasons.push(
        `POS taxonomic clash rejected: ${proposal.pos} "${cleanLemma}" cannot inherit is-a from ${hypernymNode.pos} "${hypernymNode.id}".`,
      );
    }

    // 3. Meronym Inversion & Self-Containment Check (LS-LEX-MERONYM)
    const rawMeronyms = dedupeStrings(proposal.meronymParts ?? []).filter((m) => !META_NOISE_MERONYMS.has(m));
    const unmaterializedPartTags: string[] = [];
    const normalizedMeronymIds: string[] = [];
    for (const m of rawMeronyms) {
      if (this.hasSynsetRaw(m)) {
        normalizedMeronymIds.push(m);
        continue;
      }
      const hit = this.disambiguateWordSense(m);
      if (hit) {
        normalizedMeronymIds.push(hit.id);
      } else if (proposal.materializeMeronymStubs !== false) {
        normalizedMeronymIds.push(`${m}.${posSuffix(proposal.pos)}.part`);
      } else {
        const partTok = normalizeToken(m);
        if (partTok) unmaterializedPartTags.push(`part:${partTok}`);
      }
    }
    if (!diagnosticCode && rawMeronyms.length > 0) {
      const ancestorIds = new Set<string>(
        hypernymNode ? this.walkHypernymChain(hypernymNode.id).map((a) => a.id) : [],
      );
      const ancestorLemmas = new Set<string>(
        hypernymNode ? this.walkHypernymChain(hypernymNode.id).map((a) => a.lemma) : [],
      );
      for (const mRaw of rawMeronyms) {
        const mNorm = normalizeToken(mRaw);
        if (mNorm === cleanLemma || mRaw === candidateId) {
          diagnosticCode = 'LS-LEX-MERONYM';
          reasons.push(`Meronym inversion rejected: "${cleanLemma}" cannot list itself as a part.`);
          break;
        }
        if (ancestorIds.has(mRaw) || ancestorLemmas.has(mNorm)) {
          diagnosticCode = 'LS-LEX-MERONYM';
          reasons.push(`Meronym inversion rejected: hypernym ancestor "${mRaw}" cannot be part_of descendant "${cleanLemma}".`);
          break;
        }
      }
    }

    // 4. Antonym vs Synonym / Hypernym Collision (LS-LEX-ANTONYM)
    const synonyms = dedupeStrings(proposal.synonyms ?? []);
    const antonyms = dedupeStrings(proposal.antonyms ?? []);
    if (!diagnosticCode && antonyms.length > 0) {
      const antonymSet = new Set(antonyms);
      const conflictSyn = synonyms.find((s) => antonymSet.has(s));
      if (antonymSet.has(cleanLemma) || conflictSyn || (hypernymNode && antonymSet.has(hypernymNode.lemma))) {
        diagnosticCode = 'LS-LEX-ANTONYM';
        reasons.push(`Semantic contradiction rejected: antonym overlaps with lemma, synonym "${conflictSyn ?? cleanLemma}", or hypernym.`);
      }
    }

    // 5. Verb Valency / Precondition Contradiction Check (LS-LEX-ARITY)
    if (!diagnosticCode && proposal.arity !== undefined) {
      if (!Number.isInteger(proposal.arity) || proposal.arity < 0 || proposal.arity > 3) {
        diagnosticCode = 'LS-LEX-ARITY';
        reasons.push(`Invalid predicate arity ${proposal.arity}; must be 0..3.`);
      }
    }
    if (!diagnosticCode && proposal.pos === 'VERB' && proposal.preconditions && proposal.effects) {
      const preSet = new Set(dedupeStrings(proposal.preconditions));
      for (const eff of dedupeStrings(proposal.effects)) {
        if (eff.startsWith('not_') && preSet.has(eff.slice(4))) continue; // valid consumptive delete effect
        if (preSet.has(eff)) {
          diagnosticCode = 'LS-LEX-ARITY';
          reasons.push(`No-op causal loop: verb "${cleanLemma}" lists "${eff}" identically in both preconditions and effects.`);
          break;
        }
      }
    }

    // 6. Sparse Relational Frame Algebra validation (LS-LEX-FRAME)
    const frameWarnings: LexicalFrameWarning[] = [];
    let normalizedTroponymOf: string | undefined;
    let normalizedEntails: string[] | undefined;
    let normalizedCauses: string[] | undefined;
    let normalizedDerivesFrom: LexicalDerivationLink | undefined;
    let normalizedRegisterPolarity: LexicalRegisterPolarity | undefined;

    if (proposal.troponymOf !== undefined) {
      const tropRaw = toAsciiLower(String(proposal.troponymOf ?? '').trim());
      if (!tropRaw) {
        frameWarnings.push({
          code: 'LS-LEX-FRAME-TARGET-MISSING',
          axis: 'troponymOf',
          message: 'troponymOf target must be a non-empty synset ID or lemma.',
        });
      } else if (tropRaw === candidateId || tropRaw === cleanLemma) {
        frameWarnings.push({
          code: 'LS-LEX-FRAME-CYCLE',
          axis: 'troponymOf',
          target: tropRaw,
          message: `troponymOf cycle rejected: "${cleanLemma}" cannot be a troponym of itself.`,
        });
      } else {
        const targetNode = this.getSynsetRaw(tropRaw) ?? this.disambiguateWordSense(tropRaw);
        if (!targetNode) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-TARGET-MISSING',
            axis: 'troponymOf',
            target: tropRaw,
            message: `troponymOf target "${tropRaw}" does not exist in active lexicon view.`,
          });
        } else if (proposal.pos === 'VERB' && targetNode.pos !== 'VERB') {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-TARGET-MISSING',
            axis: 'troponymOf',
            target: targetNode.id,
            message: `troponymOf target "${targetNode.id}" has POS=${targetNode.pos}; expected VERB.`,
          });
        } else {
          // Cycle walk up troponymOf chain
          let cur = targetNode.troponymOf ? toAsciiLower(targetNode.troponymOf.trim()) : '';
          const visited = new Set<string>([candidateId, targetNode.id]);
          let foundCycle = false;
          while (cur) {
            if (cur === candidateId || cur === cleanLemma) {
              foundCycle = true;
              break;
            }
            if (visited.has(cur)) break;
            visited.add(cur);
            const next = this.getSynsetRaw(cur);
            cur = next?.troponymOf ? toAsciiLower(next.troponymOf.trim()) : '';
          }
          if (foundCycle) {
            frameWarnings.push({
              code: 'LS-LEX-FRAME-CYCLE',
              axis: 'troponymOf',
              target: targetNode.id,
              message: `troponymOf cycle rejected: ancestor chain of "${targetNode.id}" already references "${cleanLemma}".`,
            });
          } else {
            normalizedTroponymOf = targetNode.id;
          }
        }
      }
    }

    const validateFrameRefAxis = (
      axis: 'entails' | 'causes',
      rawList: readonly string[] | undefined,
    ): string[] | undefined => {
      if (rawList === undefined) return undefined;
      const out: string[] = [];
      const seen = new Set<string>();
      for (const rawItem of rawList) {
        const refClean = toAsciiLower(String(rawItem ?? '').trim());
        if (!refClean) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-TARGET-MISSING',
            axis,
            message: `${axis} entry must be a non-empty synset ID or lemma.`,
          });
          continue;
        }
        if (refClean === candidateId || refClean === cleanLemma) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-CYCLE',
            axis,
            target: refClean,
            message: `${axis} self-cycle rejected: "${cleanLemma}" cannot reference itself.`,
          });
          continue;
        }
        const targetNode = this.getSynsetRaw(refClean) ?? this.disambiguateWordSense(refClean);
        if (!targetNode) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-TARGET-MISSING',
            axis,
            target: refClean,
            message: `${axis} target "${refClean}" does not exist in active lexicon view.`,
          });
          continue;
        }
        if (targetNode.id === candidateId) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-CYCLE',
            axis,
            target: targetNode.id,
            message: `${axis} self-cycle rejected: "${cleanLemma}" resolved to itself.`,
          });
          continue;
        }
        if (!seen.has(targetNode.id)) {
          seen.add(targetNode.id);
          out.push(targetNode.id);
        }
      }
      return out.length > 0 ? out : undefined;
    };

    normalizedEntails = validateFrameRefAxis('entails', proposal.entails);
    normalizedCauses = validateFrameRefAxis('causes', proposal.causes);

    if (proposal.derivesFrom !== undefined) {
      const baseClean = toAsciiLower(String(proposal.derivesFrom?.baseId ?? '').trim());
      const affixClean = toAsciiLower(String(proposal.derivesFrom?.affixRuleId ?? '').trim());
      if (!baseClean || !affixClean) {
        frameWarnings.push({
          code: 'LS-LEX-FRAME-TARGET-MISSING',
          axis: 'derivesFrom',
          ...(baseClean ? { target: baseClean } : {}),
          message: 'derivesFrom requires both non-empty baseId and affixRuleId.',
        });
      } else if (baseClean === candidateId || baseClean === cleanLemma) {
        frameWarnings.push({
          code: 'LS-LEX-FRAME-CYCLE',
          axis: 'derivesFrom',
          target: baseClean,
          message: `derivesFrom self-cycle rejected: "${cleanLemma}" cannot derive from itself.`,
        });
      } else {
        const baseNode = this.getSynsetRaw(baseClean) ?? this.disambiguateWordSense(baseClean);
        if (!baseNode) {
          frameWarnings.push({
            code: 'LS-LEX-FRAME-TARGET-MISSING',
            axis: 'derivesFrom',
            target: baseClean,
            message: `derivesFrom baseId "${baseClean}" does not exist in active lexicon view.`,
          });
        } else {
          normalizedDerivesFrom = { baseId: baseNode.id, affixRuleId: affixClean };
        }
      }
    }

    if (proposal.registerPolarity !== undefined) {
      const reg = normalizeLexicalRegister(proposal.registerPolarity?.register ?? '');
      const rawIntensity = proposal.registerPolarity?.intensityMilli;
      if (!reg || typeof rawIntensity !== 'number' || !Number.isFinite(rawIntensity)) {
        frameWarnings.push({
          code: 'LS-LEX-FRAME-REGISTER',
          axis: 'registerPolarity',
          message: 'registerPolarity requires a valid register (colloquial|neutral|formal|technical|archaic) and finite intensityMilli.',
        });
      } else {
        normalizedRegisterPolarity = {
          register: reg,
          intensityMilli: clampRegisterIntensityMilli(rawIntensity),
        };
      }
    }

    if (!diagnosticCode && frameWarnings.length > 0) {
      diagnosticCode = 'LS-LEX-FRAME';
      for (const fw of frameWarnings) reasons.push(fw.message);
    }

    const ok = diagnosticCode === undefined;
    const targetNodeForSig = hypernymNode;
    let resolvedSig = proposal.sig ? proposal.sig.trim().toUpperCase() : '';
    if (!resolvedSig || (resolvedSig === 'CPT' && targetNodeForSig)) {
      if (targetNodeForSig) {
        const chain = this.walkHypernymChain(targetNodeForSig.id);
        resolvedSig = chain.find((a) => a.sig !== 'CPT')?.sig ?? targetNodeForSig.sig;
      } else {
        resolvedSig = 'CPT';
      }
    }

    const goalScore = ok ? 50 : 0;
    const safetyScore = ok ? 35 : 0;
    const efficiencyScore = ok ? Math.min(15, 8 + rawMeronyms.length * 2 + synonyms.length) : 0;
    const totalScore = Math.max(0, Math.min(100, goalScore + safetyScore + efficiencyScore));
    const verdict: LexicalBranchScore['verdict'] = !ok
      ? 'failed'
      : totalScore >= 80
        ? 'overwhelming_success'
        : 'viable';
    const decision: LexicalProposalEvaluation['decision'] = ok ? 'approved' : 'rejected';

    if (ok) {
      reasons.push(
        `Verified taxonomic alignment (${resolvedSig}), POS=${proposal.pos}, meronyms=[${rawMeronyms.join(', ')}].`,
      );
    }

    const derivedTagging = ok
      ? this.deriveSemanticTagsForSynset({
        lemma: cleanLemma,
        pos: proposal.pos,
        gloss: proposal.gloss,
        sig: resolvedSig,
        hypernymId: hypernymNode ? hypernymNode.id : proposal.hypernymId?.toLowerCase() ?? null,
        meronymParts: [...rawMeronyms, ...normalizedMeronymIds],
        synonyms,
        existingTags: [...(proposal.tags ?? []), ...unmaterializedPartTags],
        existingContextCues: proposal.contextCueTags ?? [],
      })
      : { tags: [], contextCueTags: [] };

    const normalizedSynset: LexicalSynsetNode | undefined = ok
      ? {
        id: candidateId,
        lemma: cleanLemma,
        pos: proposal.pos,
        gloss: proposal.gloss.trim(),
        sig: resolvedSig,
        hypernymId: hypernymNode ? hypernymNode.id : proposal.hypernymId?.toLowerCase() ?? null,
        hyponymIds: [],
        meronymPartIds: normalizedMeronymIds,
        holonymIds: dedupeStrings(proposal.holonyms ?? []),
        synonyms,
        antonyms,
        inflections: dedupeStrings([
          ...(proposal.inflections ?? []),
          ...generateRegularInflections(cleanLemma, proposal.pos),
        ]),
        tags: derivedTagging.tags,
        contextCueTags: derivedTagging.contextCueTags,
        ...(proposal.arity !== undefined ? { arity: proposal.arity } : {}),
        ...(proposal.hasSurfaceAnchor !== undefined ? { hasSurfaceAnchor: proposal.hasSurfaceAnchor } : {}),
        ...(proposal.preconditions ? { preconditions: dedupeStrings(proposal.preconditions) } : {}),
        ...(proposal.effects ? { effects: dedupeStrings(proposal.effects) } : {}),
        ...(proposal.primaryMaterial ? { primaryMaterial: proposal.primaryMaterial } : {}),
        ...(proposal.sizeCategory ? { sizeCategory: proposal.sizeCategory } : {}),
        ...(normalizedTroponymOf ? { troponymOf: normalizedTroponymOf } : {}),
        ...(normalizedEntails ? { entails: normalizedEntails } : {}),
        ...(normalizedCauses ? { causes: normalizedCauses } : {}),
        ...(normalizedDerivesFrom ? { derivesFrom: normalizedDerivesFrom } : {}),
        ...(normalizedRegisterPolarity ? { registerPolarity: normalizedRegisterPolarity } : {}),
        status:
          /^loopback[:-]/i.test(String(proposal.actor ?? '').trim())
            ? 'provisional'
            : proposal.reviewed === true || /^creator:/i.test(String(proposal.actor ?? ''))
              ? 'verified'
              : 'provisional',
        provenance: proposal.actor ?? 'self-trained-swarm',
      }
      : undefined;

    const targetNuid = normalizedSynset
      ? synsetToNuid(normalizedSynset)
      : `YGG-${resolvedSig || 'CPT'}-${toNuidSegment(cleanLemma)}-FE-REJ`;

    const proposalRecord: CoreProposalRecord = {
      id: `prop-${proposal.branchId ?? cleanLemma}-${this.getSynsetCountRaw() + 1}`,
      kind: proposalKind,
      status: ok ? 'approved' : 'rejected',
      targetNuid,
      templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
      title: cleanLemma || proposal.lemma,
      sig: resolvedSig || 'CPT',
      content: proposal.gloss,
      tags: normalizedSynset?.tags ?? dedupeStrings(proposal.tags ?? []),
      fields: normalizedSynset ? (this.toCoreCardRecord(normalizedSynset)?.fields ?? {}) : {},
      actor: proposal.actor ?? 'agent:yggdrasil-learner',
      rationale: proposal.rationale ?? reasons.join(' '),
      source: 'yggdrasil-lexical-swarm',
      tick: options.tick ?? 1,
    };

    return {
      ok,
      proposalKind,
      decision,
      ...(diagnosticCode ? { diagnosticCode } : {}),
      ...(frameWarnings.length > 0 ? { frameWarnings } : {}),
      reasons,
      score: {
        goalScore,
        safetyScore,
        efficiencyScore,
        totalScore,
        verdict,
        reasons: [...reasons],
      },
      ...(normalizedSynset ? { normalizedSynset } : {}),
      proposalRecord,
    };
  }

  public setLearningFrozen(frozen: boolean): void {
    this.learningFrozen = Boolean(frozen);
  }

  public isLearningFrozen(): boolean {
    return this.learningFrozen;
  }

  /**
   * Commits an approved lexical proposal into the live Yggdrasil Lexical Graph.
   * Rejects invalid/hallucinated proposals or frozen-learning writes without mutating graph state.
   */
  public commitLexicalProposal(proposal: LexicalAssimilationProposal): {
    evaluation: LexicalProposalEvaluation;
    committedSynset?: LexicalSynsetNode;
    committedCard?: CoreCardRecord;
    committedLinks?: CoreLinkRecord[];
  } {
    if (this.learningFrozen) {
      const reason = 'Learning is frozen (freezeLearning=true); lexicon commits are blocked.';
      return {
        evaluation: {
          ok: false,
          proposalKind: 'card.create',
          decision: 'rejected',
          reasons: [reason],
          score: {
            goalScore: 0,
            safetyScore: 1000,
            efficiencyScore: 1000,
            totalScore: 0,
            verdict: 'failed',
            reasons: [reason],
          },
          proposalRecord: {
            id: `prop-frozen-${normalizeToken(proposal.lemma) || 'term'}`,
            kind: 'card.create',
            status: 'rejected',
            targetNuid: 'YGG-CPT-FROZEN-FE-REJ',
            templateId: YGGDRASIL_LEXICAL_TEMPLATE.id,
            title: proposal.lemma,
            sig: 'CPT',
            content: proposal.gloss,
            tags: [],
            fields: {},
            actor: proposal.actor ?? 'agent:yggdrasil-learner',
            rationale: reason,
            source: 'yggdrasil-lexical-swarm',
            tick: 0,
          },
        },
      };
    }
    const evaluation = this.evaluateLexicalProposal(proposal);
    if (!evaluation.ok || !evaluation.normalizedSynset) {
      return { evaluation };
    }

    const next = evaluation.normalizedSynset;

    // Ensure stub nodes exist ONLY when materializeMeronymStubs !== false (and stamp them tbd so they never pollute affinity/lookup indices)
    if (proposal.materializeMeronymStubs !== false) {
      for (let i = 0; i < next.meronymPartIds.length; i += 1) {
        const partId = next.meronymPartIds[i];
        if (!this.synsets.has(partId)) {
          const rawPartName = proposal.meronymParts?.[i] ?? partId.replace(/\.(?:[nvrapcdi]|prn)\..*$/, '');
          const cleanPart = normalizeToken(rawPartName);
          if (cleanPart && !META_NOISE_MERONYMS.has(cleanPart)) {
            this.synsets.set(partId, {
              id: partId,
              lemma: cleanPart,
              pos: next.pos,
              gloss: `Component/phase of ${next.lemma}.`,
              sig: next.sig,
              hypernymId: defaultRootSynsetForPos(next.pos),
              hyponymIds: [],
              meronymPartIds: [],
              holonymIds: [next.id],
              synonyms: [],
              antonyms: [],
              inflections: [],
              tags: ['meronym-part', next.lemma],
              contextCueTags: [next.lemma],
              status: 'tbd',
              provenance: next.provenance,
            });
          }
        }
      }
    }

    const existing = this.synsets.get(next.id);
    if (existing && proposal.overwrite === true) {
      if (isSeedSynset(existing)) {
        return {
          evaluation: {
            ...evaluation,
            ok: false,
            decision: 'rejected',
            diagnosticCode: 'LS-LEX-SEED-LOCK',
            reasons: [...evaluation.reasons, `Seed synset "${existing.id}" is locked and cannot be overwritten.`],
          },
        };
      }
      const nextPartSet = new Set(next.meronymPartIds);
      for (const node of this.synsets.values()) {
        if (node.holonymIds.includes(existing.id) && !nextPartSet.has(node.id)) {
          node.holonymIds = node.holonymIds.filter((hid) => hid !== existing.id);
        }
      }
      existing.lemma = next.lemma;
      existing.pos = next.pos;
      existing.gloss = next.gloss;
      existing.sig = next.sig;
      existing.hypernymId = next.hypernymId;
      existing.meronymPartIds = [...next.meronymPartIds];
      existing.holonymIds = dedupeStrings([...existing.holonymIds, ...next.holonymIds]);
      existing.synonyms = [...next.synonyms];
      existing.antonyms = [...next.antonyms];
      existing.inflections = [...next.inflections];
      existing.tags = [...next.tags];
      existing.contextCueTags = [...next.contextCueTags];
      existing.preconditions = next.preconditions ? [...next.preconditions] : undefined;
      existing.effects = next.effects ? [...next.effects] : undefined;
      existing.provenance = next.provenance;
      existing.status = 'verified';
      this.rebuildIndices();
      const committed = cloneSynset(existing);
      return {
        evaluation,
        committedSynset: committed,
        committedCard: this.toCoreCardRecord(committed)!,
        committedLinks: this.toCoreLinks(committed.id),
      };
    }

    if (existing && (evaluation.proposalKind === 'field.update' || evaluation.proposalKind === 'entity.merge')) {
      existing.meronymPartIds = dedupeStrings([...existing.meronymPartIds, ...next.meronymPartIds]);
      existing.holonymIds = dedupeStrings([...existing.holonymIds, ...next.holonymIds]);
      existing.synonyms = dedupeStrings([...existing.synonyms, next.lemma, ...next.synonyms]);
      existing.antonyms = dedupeStrings([...existing.antonyms, ...next.antonyms]);
      existing.inflections = dedupeStrings([...existing.inflections, ...next.inflections]);
      if (next.preconditions) {
        existing.preconditions = dedupeStrings([...(existing.preconditions ?? []), ...next.preconditions]);
      }
      if (next.effects) {
        existing.effects = dedupeStrings([...(existing.effects ?? []), ...next.effects]);
      }
      if (!isSeedSynset(existing)) {
        existing.tags = dedupeStrings([...existing.tags, ...next.tags]);
        existing.contextCueTags = dedupeStrings([...existing.contextCueTags, ...next.contextCueTags]);
        if (!existing.gloss || existing.gloss.startsWith('[TBD')) {
          existing.gloss = next.gloss;
        }
        existing.status = 'verified';
      }
      this.rebuildIndices();
      const committed = cloneSynset(existing);
      return {
        evaluation,
        committedSynset: committed,
        committedCard: this.toCoreCardRecord(committed)!,
        committedLinks: this.toCoreLinks(committed.id),
      };
    }

    if (isSeedSynset(this.synsets.get(next.id))) {
      return {
        evaluation: {
          ...evaluation,
          ok: false,
          decision: 'rejected',
          diagnosticCode: 'LS-LEX-SEED-LOCK',
          reasons: [...evaluation.reasons, `Seed synset "${next.id}" is locked and cannot be replaced.`],
        },
      };
    }
    this.synsets.set(next.id, cloneSynset(next));
    this.rebuildIndices();
    const committed = cloneSynset(this.synsets.get(next.id)!);
    return {
      evaluation,
      committedSynset: committed,
      committedCard: this.toCoreCardRecord(committed)!,
      committedLinks: this.toCoreLinks(committed.id),
    };
  }

  /**
   * Mirrors Odin's 3-agent speculative swarm for self-training the lexicon:
   * evaluates all candidate proposals against structural invariants in isolation,
   * commits only the highest-scoring valid candidate under one undoable `batchId`,
   * and emits SFT (`chosen`) + DPO (`chosen` vs hallucinated `rejected`) trajectories.
   */
  public runLexicalSpeculativeSwarm(
    word: string,
    candidates: readonly LexicalAssimilationProposal[],
    options: { batchId?: string } = {},
  ): LexicalSpeculativeSwarmResult {
    const batchId = options.batchId ?? `ygg-lex-batch-${normalizeToken(word)}-${this.getSynsetCountRaw() + 1}`;
    const branches: LexicalSpeculativeBranchResult[] = candidates.map((cand, idx) => {
      const branchId = cand.branchId ?? `branch-${idx + 1}`;
      const actor = cand.actor ?? `agent:lex-${branchId}`;
      // Score in isolation on a thin copy-on-write overlay view (RT-05: zero full-graph clone)
      const sandbox = new LexicalOverlayView(this, {
        observerClearance: 'author-only',
        containerId: `swarm-branch:${batchId}:${branchId}`,
      });
      const evaluation = sandbox.evaluateLexicalProposal({ ...cand, branchId, actor });
      return { branchId, actor, proposal: cand, evaluation };
    });

    const sorted = [...branches].sort((a, b) => {
      if (b.evaluation.score.totalScore !== a.evaluation.score.totalScore) {
        return b.evaluation.score.totalScore - a.evaluation.score.totalScore;
      }
      return compareCodeUnit(a.branchId, b.branchId);
    });

    const winningBranch = sorted.find((b) => b.evaluation.ok && b.evaluation.score.verdict !== 'failed') ?? null;
    let winner: LexicalSpeculativeSwarmResult['winner'] = null;
    if (winningBranch) {
      const commitRes = this.commitLexicalProposal(winningBranch.proposal);
      if (commitRes.committedSynset && commitRes.committedCard && commitRes.committedLinks) {
        winner = {
          branchId: winningBranch.branchId,
          evaluation: commitRes.evaluation,
          committedSynsetId: commitRes.committedSynset.id,
          committedCard: commitRes.committedCard,
          committedLinks: commitRes.committedLinks,
        };
      }
    }

    const rejectedBranches = branches
      .filter((b) => !b.evaluation.ok)
      .map((b) => ({
        branchId: b.branchId,
        ...(b.evaluation.diagnosticCode ? { diagnosticCode: b.evaluation.diagnosticCode } : {}),
        reasons: [...b.evaluation.reasons],
      }));

    const trainingRecords: LexicalTrainingTrajectoryRecord[] = [];
    if (winner && winningBranch) {
      const formatTraj = (b: LexicalSpeculativeBranchResult): string =>
        [
          `# Branch: ${b.branchId} (${b.evaluation.proposalKind})`,
          `# Verdict: ${b.evaluation.score.verdict} (${b.evaluation.score.totalScore}/100)`,
          `# Diagnostic: ${b.evaluation.diagnosticCode ?? 'OK'}`,
          JSON.stringify(b.proposal),
          `# Reasons: ${b.evaluation.reasons.join('; ')}`,
        ].join('\n');

      const system =
        'Odin Yggdrasil Lexical Mind: classify unknown words into valid hypernym containers, meronym parts, and POS-consistent synsets without taxonomic cycles or inversions.';
      const prompt = `Resolve lexical knowledge gap for "${word}" into Yggdrasil Fractal Lexical Graph (hypernym, POS, meronyms, synonyms).`;
      const chosen = formatTraj(winningBranch);

      trainingRecords.push({
        id: `lex-sft-${normalizeToken(word)}-${winningBranch.branchId}`,
        format: 'sft',
        source: 'swarm',
        system,
        prompt,
        chosen,
        metadata: {
          word: normalizeToken(word),
          batchId,
          synsetId: winner.committedSynsetId,
          proposalKind: winner.evaluation.proposalKind,
          totalScore: winner.evaluation.score.totalScore,
        },
      });

      for (const b of branches) {
        if (b.branchId === winningBranch.branchId) continue;
        trainingRecords.push({
          id: `lex-dpo-${normalizeToken(word)}-${winningBranch.branchId}-vs-${b.branchId}`,
          format: 'dpo',
          source: 'swarm',
          system,
          prompt,
          chosen,
          rejected: formatTraj(b),
          metadata: {
            word: normalizeToken(word),
            batchId,
            chosenBranchId: winningBranch.branchId,
            rejectedBranchId: b.branchId,
            rejectedDiagnostic: b.evaluation.diagnosticCode ?? 'SUBOPTIMAL',
          },
        });
      }
    }

    return {
      word: normalizeToken(word),
      batchId,
      branches,
      winner,
      rejectedBranches,
      trainingRecords,
    };
  }

  /**
   * Deletes a non-root synset by ID, reparenting any children to the deleted synset's parent (or root)
   * and scrubbing dangling meronym/holonym references before rebuilding indices.
   */
  public deleteSynset(synsetId: string): boolean {
    const cleanId = String(synsetId ?? '').trim().toLowerCase();
    if (!cleanId || ROOT_SYNSET_IDS.has(cleanId)) {
      return false;
    }
    const target = this.synsets.get(cleanId);
    if (!target) {
      return false;
    }
    this.synsets.delete(cleanId);
    const fallbackParent =
      target.hypernymId && this.synsets.has(target.hypernymId)
        ? target.hypernymId
        : defaultRootSynsetForPos(target.pos);
    for (const s of this.synsets.values()) {
      if (s.hypernymId === cleanId) {
        s.hypernymId = fallbackParent;
      }
      if (s.meronymPartIds.includes(cleanId)) {
        s.meronymPartIds = s.meronymPartIds.filter((pid) => pid !== cleanId);
      }
      if (s.holonymIds.includes(cleanId)) {
        s.holonymIds = s.holonymIds.filter((hid) => hid !== cleanId);
      }
    }
    this.rebuildIndices();
    return true;
  }

  /**
   * Safely prunes unenriched `.part` stubs and placeholder `auto-hypernym` boilerplate nodes.
   */
  public pruneSyntheticStubs(options?: { readonly protectedIds?: ReadonlySet<string> }): { removedIds: string[] } {
    const protectedIds = options?.protectedIds;
    const targets: string[] = [];
    for (const s of this.synsets.values()) {
      if (ROOT_SYNSET_IDS.has(s.id)) continue;
      if (protectedIds && protectedIds.has(s.id)) continue;
      if (s.id.endsWith('.part') && (s.status === 'tbd' || /^Component\/phase of\b/i.test(s.gloss))) {
        targets.push(s.id);
      } else if (s.tags.includes('auto-hypernym') && /^Taxonomic category containing\b/i.test(s.gloss)) {
        targets.push(s.id);
      }
    }
    const targetSet = new Set<string>(targets);
    if (targetSet.size === 0) {
      return { removedIds: [] };
    }
    const fallbackByTarget = new Map<string, string>();
    const removedIds: string[] = [];
    for (const tid of targets) {
      const target = this.synsets.get(tid);
      if (!target) continue;
      // Walk up past any chained stub parents to find a surviving parent or POS root.
      const seen = new Set<string>([tid]);
      let curParent: string | null = target.hypernymId;
      while (curParent && targetSet.has(curParent) && !seen.has(curParent)) {
        seen.add(curParent);
        curParent = this.synsets.get(curParent)?.hypernymId ?? null;
      }
      const fallbackParent =
        curParent && !targetSet.has(curParent) && this.synsets.has(curParent)
          ? curParent
          : defaultRootSynsetForPos(target.pos);
      fallbackByTarget.set(tid, fallbackParent);
      removedIds.push(tid);
    }
    for (const tid of removedIds) {
      this.synsets.delete(tid);
    }
    if (removedIds.length > 0) {
      for (const s of this.synsets.values()) {
        if (s.hypernymId && targetSet.has(s.hypernymId)) {
          s.hypernymId = fallbackByTarget.get(s.hypernymId) ?? defaultRootSynsetForPos(s.pos);
        }
        if (s.meronymPartIds.length > 0 && s.meronymPartIds.some((pid) => targetSet.has(pid))) {
          s.meronymPartIds = s.meronymPartIds.filter((pid) => !targetSet.has(pid));
        }
        if (s.holonymIds.length > 0 && s.holonymIds.some((hid) => targetSet.has(hid))) {
          s.holonymIds = s.holonymIds.filter((hid) => !targetSet.has(hid));
        }
      }
      this.rebuildIndices();
    }
    return { removedIds };
  }

  /**
   * Serializes any known word or synset into canonical LoreScript v5.0 `@CONCEPT` + typed directional edges.
   */
  public toLoreScript(wordOrSynsetId: string): string | null {
    const raw = toAsciiLower(String(wordOrSynsetId ?? '').trim());
    const clean = normalizeToken(wordOrSynsetId);
    const node = this.getSynsetRaw(raw) ?? this.getSynsetRaw(clean) ?? this.lookupSynsetsForWord(clean)[0];
    if (!node) return null;

    const parent = node.hypernymId ? this.getSynsetRaw(node.hypernymId) : undefined;
    const parentLemma = parent?.lemma ?? 'entity';
    const meronymLemmas = node.meronymPartIds
      .map((pid) => this.getSynsetRaw(pid)?.lemma ?? pid.split('.')[0])
      .filter(Boolean);
    const lines = [
      `@CONCEPT:${node.lemma} {`,
      `  concept_id: CONCEPT:${node.lemma}.01`,
      `  pos: ${node.pos.toLowerCase()}`,
      `  sig: ${node.sig || 'CPT'}`,
      `  hypernym: ${parentLemma}`,
      `  gloss: ${JSON.stringify(node.gloss)}`,
      ...(meronymLemmas.length > 0 ? [`  meronyms: [${meronymLemmas.join(', ')}]`] : []),
      ...(node.synonyms.length > 0 ? [`  synonyms: [${node.synonyms.join(', ')}]`] : []),
      '}',
      `[[${node.lemma}]] >>taxonomic:is_a>> [[${parentLemma}]]`,
      ...meronymLemmas.map((part) => `[[${node.lemma}]] >>compositional:has_part>> [[${part}]]`),
    ];
    return lines.join('\n');
  }

  public registerSynsetOverlay(
    nodes: readonly LexicalSynsetNode[],
    options: { overwriteExisting?: boolean } = {},
  ): { added: number; skipped: number } {
    const overwrite = Boolean(options.overwriteExisting);
    let added = 0;
    let skipped = 0;
    for (const raw of nodes) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.lemma !== 'string') {
        skipped += 1;
        continue;
      }
      const normId = toAsciiLower(raw.id.trim());
      if (!normId) {
        skipped += 1;
        continue;
      }
      const existing = this.synsets.get(normId);
      if (existing && (!overwrite || isSeedSynset(existing))) {
        skipped += 1;
        continue;
      }
      const cloned = cloneSynset({ ...raw, id: normId });
      this.synsets.set(normId, cloned);
      if (cloned.hypernymId) {
        const parentKey = toAsciiLower(cloned.hypernymId);
        const parent = this.synsets.get(parentKey);
        if (parent && !parent.hyponymIds.includes(normId)) {
          // Copy-on-write parent update so external/shared references never mutate in place (RT-01)
          this.synsets.set(parentKey, {
            ...parent,
            hyponymIds: [...parent.hyponymIds, normId],
          });
        }
      }
      added += 1;
    }
    if (added > 0) {
      this.rebuildIndices();
    }
    return { added, skipped };
  }

  public exportSnapshot(): YggdrasilLexiconSnapshot {
    const synsets = Array.from(this.iterateSynsetsRaw())
      .sort((a, b) => compareCodeUnit(a.id, b.id))
      .map((n) => cloneSynset(n as LexicalSynsetNode));
    return {
      version: 1,
      synsets,
    };
  }

  public importSnapshot(snapshot: YggdrasilLexiconSnapshot): void {
    if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.synsets)) return;
    this.synsets.clear();
    for (const raw of snapshot.synsets) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.lemma !== 'string') continue;
      const normId = toAsciiLower(raw.id);
      this.synsets.set(normId, cloneSynset({ ...raw, id: normId }));
    }
    for (const seed of SEED_SYNSETS) {
      const existing = this.synsets.get(seed.id);
      if (!existing) {
        this.synsets.set(seed.id, cloneSynset(seed));
      } else if (
        seed.sig !== 'CPT' &&
        (existing.sig === 'CPT' || existing.provenance === 'seed' || existing.tags.includes('auto-hypernym'))
      ) {
        existing.sig = seed.sig;
        if (existing.tags.includes('auto-hypernym') && seed.gloss) {
          existing.gloss = seed.gloss;
          existing.tags = dedupeStrings([...seed.tags, ...existing.tags.filter((t) => t !== 'auto-hypernym')]);
        }
      }
    }
    this.rebuildIndices();
  }
}

export interface LexicalOverlayLayer {
  readonly containerId: string;
  readonly boundary?: CoreNodeBoundary;
  readonly addedSynsets: Map<string, LexicalSynsetNode>;
  readonly extraHyponymIds: Map<string, string[]>;
  readonly tombstones: Set<string>;
  readonly deltaSurfaceToSynsetIds: Record<string, string[]>;
  readonly deltaAntonymPairs: Record<string, string[]>;
}

export interface LexicalOverlayViewOptions {
  readonly observerClearance?: FieldVisibility;
  readonly containerId?: string;
  readonly boundary?: CoreNodeBoundary;
  readonly parentLayers?: readonly LexicalOverlayLayer[];
  readonly maxChainDepth?: number;
}

function createEmptyOverlayLayer(
  containerId: string,
  boundary?: CoreNodeBoundary,
): LexicalOverlayLayer {
  return {
    containerId,
    ...(boundary ? { boundary } : {}),
    addedSynsets: new Map<string, LexicalSynsetNode>(),
    extraHyponymIds: new Map<string, string[]>(),
    tombstones: new Set<string>(),
    deltaSurfaceToSynsetIds: Object.create(null) as Record<string, string[]>,
    deltaAntonymPairs: Object.create(null) as Record<string, string[]>,
  };
}

function pushUniqueToDict(dict: Record<string, string[]>, rawKey: string, value: string): void {
  const key = normalizeToken(rawKey);
  if (!key) return;
  const list = hasOwn(dict, key) ? dict[key] : [];
  if (!list.includes(value)) {
    list.push(value);
    dict[key] = list;
  }
}

/**
 * True copy-on-write overlay view over a shared `YggdrasilLexicalGraph` base (RT-01 / RT-05).
 * Never mutates base synsets or runs full `rebuildIndices()` on overlay writes.
 * Merges only authorized layers passing `isContainerBoundaryVisibleToObserver()` (max depth 4).
 */
export class LexicalOverlayView extends YggdrasilLexicalGraph {
  public readonly base: YggdrasilLexicalGraph;
  public readonly observerClearance: FieldVisibility;
  private readonly parentLayers: readonly LexicalOverlayLayer[];
  private readonly ownLayer: LexicalOverlayLayer;
  private readonly maxChainDepth: number;
  private deltaRevision = 0;
  private cachedClosedClassRevision = -1;
  private cachedClosedClassSets: ClosedClassGrammarSets | null = null;

  constructor(base: YggdrasilLexicalGraph, options: LexicalOverlayViewOptions = {}) {
    super(undefined, { seedless: true });
    this.base = base;
    this.observerClearance = options.observerClearance ?? 'public';
    this.maxChainDepth = Math.min(
      MAX_OVERLAY_CHAIN_DEPTH,
      Math.max(1, Math.trunc(options.maxChainDepth ?? MAX_OVERLAY_CHAIN_DEPTH)),
    );
    const parentSlice = Array.isArray(options.parentLayers)
      ? options.parentLayers.slice(0, Math.max(0, this.maxChainDepth - 1))
      : [];
    this.parentLayers = parentSlice;
    this.ownLayer = createEmptyOverlayLayer(
      options.containerId ?? 'overlay:default',
      options.boundary,
    );
  }

  public getLayer(): LexicalOverlayLayer {
    return this.ownLayer;
  }

  public forkChildView(options: Omit<LexicalOverlayViewOptions, 'parentLayers'> = {}): LexicalOverlayView {
    return new LexicalOverlayView(this.base, {
      observerClearance: options.observerClearance ?? this.observerClearance,
      containerId: options.containerId,
      boundary: options.boundary,
      parentLayers: [...this.parentLayers, this.ownLayer],
      maxChainDepth: options.maxChainDepth ?? this.maxChainDepth,
    });
  }

  private getAuthorizedLayers(): LexicalOverlayLayer[] {
    const out: LexicalOverlayLayer[] = [];
    const total = this.parentLayers.length;
    for (let i = 0; i < total && out.length < this.maxChainDepth; i += 1) {
      const layer = this.parentLayers[i];
      if (layer && isContainerBoundaryVisibleToObserver(layer.boundary, this.observerClearance)) {
        out.push(layer);
      }
    }
    if (
      out.length < this.maxChainDepth &&
      isContainerBoundaryVisibleToObserver(this.ownLayer.boundary, this.observerClearance)
    ) {
      out.push(this.ownLayer);
    }
    return out;
  }

  protected override getKnownSigCountRaw(): number {
    return (this.base as unknown as { getKnownSigCountRaw(): number }).getKnownSigCountRaw();
  }

  protected override hasSynsetRaw(cleanId: string): boolean {
    return this.getSynsetRaw(cleanId) !== undefined;
  }

  protected override getSynsetRaw(cleanId: string): Readonly<LexicalSynsetNode> | undefined {
    const layers = this.getAuthorizedLayers();
    let current: Readonly<LexicalSynsetNode> | undefined = this.base.peekSynset(cleanId);
    let tombstoned = false;
    let extraHyps: string[] | null = null;

    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      if (layer.tombstones.has(cleanId)) {
        current = undefined;
        tombstoned = true;
      }
      const added = layer.addedSynsets.get(cleanId);
      if (added) {
        current = added;
        tombstoned = false;
      }
      const layerExtra = layer.extraHyponymIds.get(cleanId);
      if (layerExtra && layerExtra.length > 0) {
        if (!extraHyps) extraHyps = [];
        for (let j = 0; j < layerExtra.length; j += 1) {
          const hid = layerExtra[j];
          if (!extraHyps.includes(hid)) extraHyps.push(hid);
        }
      }
    }

    if (tombstoned || !current) return undefined;
    if (!extraHyps) return current;

    const liveExtras: string[] = [];
    for (let i = 0; i < extraHyps.length; i += 1) {
      const hid = extraHyps[i];
      if (!current.hyponymIds.includes(hid) && !this.isTombstonedInLayers(hid, layers)) {
        liveExtras.push(hid);
      }
    }
    if (liveExtras.length === 0) return current;
    return {
      ...current,
      hyponymIds: [...current.hyponymIds, ...liveExtras],
    };
  }

  private isTombstonedInLayers(cleanId: string, layers: readonly LexicalOverlayLayer[]): boolean {
    let tombstoned = false;
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      if (layer.tombstones.has(cleanId)) tombstoned = true;
      if (layer.addedSynsets.has(cleanId)) tombstoned = false;
    }
    return tombstoned;
  }

  protected override *iterateSynsetsRaw(): IterableIterator<Readonly<LexicalSynsetNode>> {
    const layers = this.getAuthorizedLayers();
    const seen = new Set<string>();
    const collected: Readonly<LexicalSynsetNode>[] = [];

    this.base.forEachSynset((node) => {
      seen.add(node.id);
      const merged = this.getSynsetRaw(node.id);
      if (merged) collected.push(merged);
    });

    for (let i = 0; i < layers.length; i += 1) {
      for (const id of layers[i].addedSynsets.keys()) {
        if (seen.has(id)) continue;
        seen.add(id);
        const merged = this.getSynsetRaw(id);
        if (merged) collected.push(merged);
      }
    }

    for (let i = 0; i < collected.length; i += 1) {
      yield collected[i];
    }
  }

  protected override getSynsetCountRaw(): number {
    let count = 0;
    for (const _ of this.iterateSynsetsRaw()) count += 1;
    return count;
  }

  protected override lookupSurfaceIdsRaw(cleanWord: string): readonly string[] {
    const layers = this.getAuthorizedLayers();
    const baseIds = (this.base as unknown as { lookupSurfaceIdsRaw(w: string): readonly string[] }).lookupSurfaceIdsRaw(cleanWord);
    const out: string[] = [];
    for (let i = 0; i < baseIds.length; i += 1) {
      const id = baseIds[i];
      if (!this.isTombstonedInLayers(id, layers) && !out.includes(id)) {
        out.push(id);
      }
    }
    for (let i = 0; i < layers.length; i += 1) {
      const dict = layers[i].deltaSurfaceToSynsetIds;
      if (!hasOwn(dict, cleanWord)) continue;
      const list = dict[cleanWord];
      for (let j = 0; j < list.length; j += 1) {
        const id = list[j];
        if (!this.isTombstonedInLayers(id, layers) && !out.includes(id)) {
          out.push(id);
        }
      }
    }
    return out;
  }

  protected override getAntonymsRaw(cleanWord: string): readonly string[] {
    const layers = this.getAuthorizedLayers();
    const baseAnts = (this.base as unknown as { getAntonymsRaw(w: string): readonly string[] }).getAntonymsRaw(cleanWord);
    const out: string[] = [...baseAnts];
    for (let i = 0; i < layers.length; i += 1) {
      const dict = layers[i].deltaAntonymPairs;
      if (!hasOwn(dict, cleanWord)) continue;
      const list = dict[cleanWord];
      for (let j = 0; j < list.length; j += 1) {
        if (!out.includes(list[j])) out.push(list[j]);
      }
    }
    return out;
  }

  public override getWordSigAffinities(
    word: string,
  ): Array<{ sig: string; weight: number; weightMilli?: number; negativeWeights?: Array<{ sig: string; weight: number; opposes: string }> }> {
    const baseAff = this.base.getWordSigAffinities(word);
    const clean = toAsciiLower(word.trim());
    const layers = this.getAuthorizedLayers();
    let hasDelta = false;
    for (let i = 0; i < layers.length; i += 1) {
      if (hasOwn(layers[i].deltaSurfaceToSynsetIds, clean)) {
        hasDelta = true;
        break;
      }
    }
    if (!hasDelta) return baseAff;

    const merged = [...baseAff];
    const seenSigs = new Set(merged.map((a) => a.sig));
    for (const id of this.lookupSurfaceIdsRaw(clean)) {
      const node = this.getSynsetRaw(id);
      if (!node || !node.sig || seenSigs.has(node.sig)) continue;
      seenSigs.add(node.sig);
      const weightMilli = 500;
      merged.push({ sig: node.sig, weight: weightMilli / 1000, weightMilli });
    }
    merged.sort((a, b) => b.weight - a.weight || compareCodeUnit(a.sig, b.sig));
    return merged;
  }

  public override scoreTextSigAffinities(
    input: string | readonly string[],
    options: { posHint?: LexicalPos; includeNeighbors?: boolean; titleTokens?: readonly string[] } = {},
  ): SigAffinityScore[] {
    const baseScores = this.base.scoreTextSigAffinities(input, options);
    const layers = this.getAuthorizedLayers();
    let hasAdded = false;
    for (let i = 0; i < layers.length; i += 1) {
      if (layers[i].addedSynsets.size > 0) {
        hasAdded = true;
        break;
      }
    }
    if (!hasAdded) return baseScores;

    const tokens = new Set<string>();
    const collect = (text: string) => {
      const len = text.length;
      let start = -1;
      for (let i = 0; i <= len; i += 1) {
        const code = i < len ? text.charCodeAt(i) : 0;
        const isAlpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
        if (isAlpha) {
          if (start === -1) start = i;
        } else if (start !== -1) {
          const wLen = i - start;
          if (wLen >= 2 && wLen <= 24) tokens.add(toAsciiLower(text.slice(start, i)));
          start = -1;
        }
      }
    };
    if (Array.isArray(input)) {
      for (const piece of input) collect(String(piece ?? ''));
    } else {
      collect(String(input ?? ''));
    }

    const bySig = new Map<string, SigAffinityScore>();
    for (const s of baseScores) {
      bySig.set(s.sig, { ...s, contributors: [...s.contributors], antonymPenalties: [...s.antonymPenalties] });
    }
    for (const tok of tokens) {
      if (AFFINITY_STOPWORDS.has(tok)) continue;
      for (let i = 0; i < layers.length; i += 1) {
        const dict = layers[i].deltaSurfaceToSynsetIds;
        if (!hasOwn(dict, tok)) continue;
        for (const id of dict[tok]) {
          const node = layers[i].addedSynsets.get(id);
          if (!node || !node.sig || node.status === 'tbd') continue;
          const bonusMilli = 500;
          const existing = bySig.get(node.sig);
          if (existing) {
            const nextMilli = quantizeToMilliInt(existing.score + bonusMilli / 1000);
            existing.score = nextMilli / 1000;
            existing.scoreMilli = nextMilli;
            existing.directScore = Math.round((existing.directScore + bonusMilli / 1000) * 1000) / 1000;
            if (!existing.contributors.some((c) => c.token === tok)) {
              existing.contributors.push({ token: tok, weight: bonusMilli / 1000 });
            }
          } else {
            bySig.set(node.sig, {
              sig: node.sig,
              score: bonusMilli / 1000,
              scoreMilli: bonusMilli,
              directScore: bonusMilli / 1000,
              neighborScore: 0,
              antonymPenalty: 0,
              contributors: [{ token: tok, weight: bonusMilli / 1000 }],
              antonymPenalties: [],
            });
          }
        }
      }
    }
    const out = Array.from(bySig.values());
    out.sort((a, b) => b.score - a.score || b.directScore - a.directScore || compareCodeUnit(a.sig, b.sig));
    return out;
  }

  public override getClosedClassGrammarSets(): ClosedClassGrammarSets {
    const layers = this.getAuthorizedLayers();
    let hasClosedClassDelta = false;
    for (let i = 0; i < layers.length && !hasClosedClassDelta; i += 1) {
      for (const s of layers[i].addedSynsets.values()) {
        if (
          s.pos === 'DET' || s.pos === 'PRON' || s.pos === 'ADP' ||
          s.pos === 'CONJ' || s.pos === 'INTJ' ||
          s.tags.includes('auxiliary') || s.tags.includes('negation')
        ) {
          hasClosedClassDelta = true;
          break;
        }
      }
    }
    if (!hasClosedClassDelta) {
      return this.base.getClosedClassGrammarSets();
    }
    if (this.cachedClosedClassSets && this.cachedClosedClassRevision === this.deltaRevision) {
      return this.cachedClosedClassSets;
    }
    const baseSets = this.base.getClosedClassGrammarSets();
    const determiners = new Set(baseSets.determiners);
    const pronounsSubject = new Set(baseSets.pronounsSubject);
    const pronounsPossessive = new Set(baseSets.pronounsPossessive);
    const pronounsObject = new Set(baseSets.pronounsObject);
    const pronounsAll = new Set(baseSets.pronounsAll);
    const auxiliaries = new Set(baseSets.auxiliaries);
    const prepositions = new Set(baseSets.prepositions);
    const coordinatingConjunctions = new Set(baseSets.coordinatingConjunctions);
    const subordinatingConjunctions = new Set(baseSets.subordinatingConjunctions);
    const conjunctions = new Set(baseSets.conjunctions);
    const interjections = new Set(baseSets.interjections);
    const negations = new Set(baseSets.negations);

    const addForms = (target: Set<string>, s: LexicalSynsetNode) => {
      const b = toAsciiLower(s.lemma.trim());
      if (b) target.add(b);
      for (const inf of s.inflections) {
        const ci = toAsciiLower(inf.trim());
        if (ci) target.add(ci);
      }
    };
    for (let i = 0; i < layers.length; i += 1) {
      for (const s of layers[i].addedSynsets.values()) {
        if (s.status === 'tbd' || ROOT_SYNSET_IDS.has(s.id)) continue;
        if (s.pos === 'DET') addForms(determiners, s);
        else if (s.pos === 'PRON') addForms(pronounsAll, s);
        else if (s.pos === 'VERB' && s.tags.includes('auxiliary')) addForms(auxiliaries, s);
        else if (s.pos === 'ADP') addForms(prepositions, s);
        else if (s.pos === 'CONJ') {
          addForms(conjunctions, s);
          if (s.tags.includes('subordinating')) addForms(subordinatingConjunctions, s);
          else addForms(coordinatingConjunctions, s);
        } else if (s.pos === 'INTJ') addForms(interjections, s);
        if (s.tags.includes('negation')) addForms(negations, s);
      }
    }
    this.cachedClosedClassSets = {
      determiners,
      pronounsSubject,
      pronounsPossessive,
      pronounsObject,
      pronounsAll,
      auxiliaries,
      prepositions,
      coordinatingConjunctions,
      subordinatingConjunctions,
      conjunctions,
      interjections,
      negations,
    };
    this.cachedClosedClassRevision = this.deltaRevision;
    return this.cachedClosedClassSets;
  }

  public override registerSynsetOverlay(
    nodes: readonly LexicalSynsetNode[],
    options: { overwriteExisting?: boolean } = {},
  ): { added: number; skipped: number } {
    const overwrite = Boolean(options.overwriteExisting);
    let added = 0;
    let skipped = 0;
    for (const raw of nodes) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.lemma !== 'string') {
        skipped += 1;
        continue;
      }
      const normId = toAsciiLower(raw.id.trim());
      if (!normId) {
        skipped += 1;
        continue;
      }
      const existing = this.getSynsetRaw(normId);
      if (existing && (!overwrite || isSeedSynset(existing as LexicalSynsetNode))) {
        skipped += 1;
        continue;
      }
      const cloned = cloneSynset({ ...raw, id: normId });
      this.ownLayer.tombstones.delete(normId);
      this.ownLayer.addedSynsets.set(normId, cloned);
      if (cloned.hypernymId) {
        const parentKey = toAsciiLower(cloned.hypernymId);
        let extraList = this.ownLayer.extraHyponymIds.get(parentKey);
        if (!extraList) {
          extraList = [];
          this.ownLayer.extraHyponymIds.set(parentKey, extraList);
        }
        if (!extraList.includes(normId)) {
          extraList.push(normId);
        }
      }
      pushUniqueToDict(this.ownLayer.deltaSurfaceToSynsetIds, cloned.lemma, normId);
      for (const syn of cloned.synonyms) {
        pushUniqueToDict(this.ownLayer.deltaSurfaceToSynsetIds, syn, normId);
      }
      for (const inf of cloned.inflections) {
        pushUniqueToDict(this.ownLayer.deltaSurfaceToSynsetIds, inf, normId);
      }
      for (const ant of cloned.antonyms) {
        pushUniqueToDict(this.ownLayer.deltaAntonymPairs, cloned.lemma, normalizeToken(ant));
        pushUniqueToDict(this.ownLayer.deltaAntonymPairs, ant, normalizeToken(cloned.lemma));
      }
      added += 1;
    }
    if (added > 0) {
      this.deltaRevision += 1;
    }
    return { added, skipped };
  }

  public override deleteSynset(synsetId: string): boolean {
    const cleanId = toAsciiLower(String(synsetId ?? '').trim());
    if (!cleanId || ROOT_SYNSET_IDS.has(cleanId)) return false;
    if (!this.hasSynsetRaw(cleanId)) return false;
    this.ownLayer.addedSynsets.delete(cleanId);
    this.ownLayer.tombstones.add(cleanId);
    this.deltaRevision += 1;
    return true;
  }

  public override commitLexicalProposal(proposal: LexicalAssimilationProposal): {
    evaluation: LexicalProposalEvaluation;
    committedSynset?: LexicalSynsetNode;
    committedCard?: CoreCardRecord;
    committedLinks?: CoreLinkRecord[];
  } {
    if (this.isLearningFrozen()) {
      return super.commitLexicalProposal(proposal);
    }
    const evaluation = this.evaluateLexicalProposal(proposal);
    if (!evaluation.ok || !evaluation.normalizedSynset) {
      return { evaluation };
    }
    const next = evaluation.normalizedSynset;
    const reg = this.registerSynsetOverlay([next], { overwriteExisting: Boolean(proposal.overwrite) });
    if (reg.added === 0) {
      return { evaluation };
    }
    const committed = this.getSynset(next.id)!;
    return {
      evaluation,
      committedSynset: committed,
      committedCard: this.toCoreCardRecord(committed)!,
      committedLinks: this.toCoreLinks(committed.id),
    };
  }
}

let DEFAULT_YGGDRASIL_LEXICON: YggdrasilLexicalGraph | null = null;

export function isDefaultYggdrasilLexiconInitialized(): boolean {
  return DEFAULT_YGGDRASIL_LEXICON !== null;
}

export function getDefaultYggdrasilLexicon(): YggdrasilLexicalGraph {
  if (!DEFAULT_YGGDRASIL_LEXICON) {
    DEFAULT_YGGDRASIL_LEXICON = new YggdrasilLexicalGraph();
  }
  return DEFAULT_YGGDRASIL_LEXICON;
}

export function resetDefaultYggdrasilLexicon(snapshot?: YggdrasilLexiconSnapshot): YggdrasilLexicalGraph {
  // Release previous graph reference first so V8 can reclaim it before allocating the replacement.
  DEFAULT_YGGDRASIL_LEXICON = null;
  DEFAULT_YGGDRASIL_LEXICON = new YggdrasilLexicalGraph(snapshot);
  return DEFAULT_YGGDRASIL_LEXICON;
}

/** Creates an isolated, seedless Yggdrasil lexicon for testing emergent word-by-word growth. */
export function createBlankYggdrasilLexicon(): YggdrasilLexicalGraph {
  return new YggdrasilLexicalGraph(undefined, { seedless: true });
}
