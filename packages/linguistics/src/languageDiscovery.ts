// @target: /packages/linguistics/src/languageDiscovery.ts [new file] | @lang: typescript | @theory: Distributional Semantics, Hearst Taxonomic Discovery & Selectional Preferences
// @intent: Extend Odin Textacy to full 9-POS structural extraction and deterministic taxonomy-based unknown word discovery (Hearst patterns, selectional preferences, co-occurrence vectors) emitting provisional FactArena-compatible records with source spans.

import {
  ALL_NINE_LEXICAL_POS,
  FactStatus,
  classifyEntitySig,
  compareCodeUnit,
  entityIdentityKey,
  extractContextCues,
  foldEntityName,
  getDefaultYggdrasilLexicon,
  resolveSigil,
  type IngestedFactInput,
  type LexicalPos,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import {
  analyzeProseWithTextacy,
  extractAdverbialModifiers,
  extractClauseRelations,
  extractDirectQuotations,
  extractInterjections,
  extractNounChunks,
  extractPrepositionalPhrases,
  extractTaxonomicAssertions,
  resolvePronounCoreferences,
  segmentProseSentencesWithSpans,
  tagSentencePOS,
  type LinguisticToken,
  type TextacyAdverbialModifier,
  type TextacyClauseRelation,
  type TextacyInterjection,
  type TextacyNounChunk,
  type TextacyPrepositionalPhrase,
  type TextacyProseAnalysis,
  type TextacySVOTriple,
  type TextacyTaxonomicAssertion,
} from './textacyProseEngine';

export type DiscoverySignalKind = 'hearst_pattern' | 'selectional_preference' | 'cooccurrence_vector';

export interface NinePosAdjectiveRecord {
  adjective: string;
  modifiedNoun: string | null;
  predicative: boolean;
  sentence: string;
}

export interface NinePosDeterminerRecord {
  determiner: string;
  kind: 'definite' | 'indefinite' | 'demonstrative' | 'quantifier';
  headNoun: string | null;
  sentence: string;
}

export interface NinePosPronounRecord {
  pronoun: string;
  antecedent: string | null;
  role: 'subject' | 'object' | 'possessive';
  sentence: string;
}

export interface NinePosVerbRecord {
  verb: string;
  lemma: string;
  subject: string | null;
  object: string | null;
  negated: boolean;
  sentence: string;
}

export interface NinePosLinguisticProfile {
  coveredPos: LexicalPos[];
  coveredPosCount: number;
  posCounts: Record<LexicalPos, number>;
  nouns: TextacyNounChunk[];
  pronouns: NinePosPronounRecord[];
  verbs: NinePosVerbRecord[];
  adjectives: NinePosAdjectiveRecord[];
  adverbs: TextacyAdverbialModifier[];
  prepositions: TextacyPrepositionalPhrase[];
  conjunctions: TextacyClauseRelation[];
  determiners: NinePosDeterminerRecord[];
  interjections: TextacyInterjection[];
}

export interface DiscoveredWordSourceSpan {
  sentence: string;
  spanStart: number;
  spanEnd: number;
}

export interface DiscoveredWordRecord {
  word: string;
  lemma: string;
  inferredPos: LexicalPos;
  inferredHypernym: string | null;
  hypernymSynsetId: string | null;
  inferredSig: string;
  confidenceMilli: number;
  methods: DiscoverySignalKind[];
  status: 'provisional';
  sourceDoc: string;
  sourceSentences: DiscoveredWordSourceSpan[];
  cooccurringCues: string[];
  relatedParts: string[];
}

export interface VocabularyDiscoveryOptions {
  sourceDoc?: string;
  spanOffset?: number;
  lexicon?: YggdrasilLexicalGraph;
  maxWords?: number;
}

export interface VocabularyDiscoveryResult {
  words: DiscoveredWordRecord[];
  provisionalFacts: IngestedFactInput[];
  hearstMatches: number;
  selectionalMatches: number;
  cooccurrenceMatches: number;
}

export interface FullLanguageDiscoveryAnalysis extends TextacyProseAnalysis {
  ninePosProfile: NinePosLinguisticProfile;
  discoveredVocabulary: VocabularyDiscoveryResult;
}

const DISCOVERY_STOPWORDS = new Set<string>([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'yet', 'so', 'for', 'of', 'in', 'on', 'to', 'at', 'by', 'as',
  'with', 'into', 'onto', 'over', 'under', 'through', 'between', 'within', 'without', 'above', 'below', 'near',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'can', 'could', 'shall', 'should', 'may', 'might', 'must', 'this', 'that', 'these', 'those', 'it', 'its',
  'they', 'them', 'their', 'theirs', 'we', 'our', 'ours', 'he', 'him', 'his', 'she', 'her', 'hers', 'i', 'me', 'my',
  'who', 'whom', 'whose', 'which', 'what', 'when', 'whenever', 'where', 'wherever', 'whereas', 'why', 'how',
  'each', 'every', 'some', 'any', 'both', 'many', 'more', 'most', 'other', 'another', 'such', 'same', 'very',
  'also', 'just', 'then', 'than', 'only', 'even', 'here', 'there', 'not', 'never', 'no', 'neither', 'while',
  'although', 'though', 'because', 'since', 'unless', 'until', 'during', 'before', 'after', 'about', 'against',
  'including', 'especially', 'like', 'called', 'known', 'type', 'kind', 'sort', 'form',
  'from',
]);

const SUBJ_PRONOUN_LOW = new Set(['he', 'she', 'they', 'we', 'i', 'who']);
const POSS_PRONOUN_LOW = new Set(['his', 'her', 'their', 'its', 'our', 'my', 'whose']);
const DEFINITE_DETS = new Set(['the']);
const INDEFINITE_DETS = new Set(['a', 'an']);
const DEMO_DETS = new Set(['this', 'that', 'these', 'those']);

const AGENT_SUBJECT_VERBS = new Set([
  'said', 'says', 'shouted', 'whispered', 'asked', 'replied', 'argued', 'noted', 'wrote', 'studied',
  'invented', 'founded', 'discovered', 'governed', 'ruled', 'led', 'commanded', 'decided', 'believed',
  'thought', 'claimed', 'observed', 'visited', 'forged', 'wielded', 'carried', 'drank', 'ate',
]);

const TOOL_OBJECT_VERBS = new Set([
  'wield', 'wields', 'wielded', 'forge', 'forges', 'forged', 'craft', 'crafts', 'crafted', 'carry', 'carries',
  'carried', 'sharpen', 'sharpened', 'equip', 'equipped', 'hold', 'holds', 'held', 'used', 'built',
]);

const PLACE_OBJECT_VERBS = new Set([
  'enter', 'enters', 'entered', 'visit', 'visits', 'visited', 'sailed', 'traveled', 'travelled',
  'ruled', 'inhabited', 'explored', 'crossed', 'reached', 'guarded',
]);

const FOOD_OBJECT_VERBS = new Set([
  'ate', 'eat', 'eats', 'drank', 'drink', 'drinks', 'brew', 'brewed', 'cook', 'cooked', 'baked',
  'tasted', 'devoured', 'prepared', 'consumed', 'fermented',
]);

const PLANT_VERBS = new Set([
  'bloom', 'bloomed', 'blooms', 'sprout', 'sprouted', 'grow', 'grows', 'grew', 'harvested', 'planted', 'pollinated',
]);

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function defaultHypernymForPosAndSig(pos: LexicalPos, sig: string): { lemma: string; synsetId: string } {
  const s = sig.toUpperCase();
  if (s === 'PER' || s === 'CHA' || s === 'NPC') return { lemma: 'person', synsetId: 'person.n.01' };
  if (s === 'LOC' || s === 'REG' || s === 'INT') return { lemma: 'location', synsetId: 'location.n.01' };
  if (s === 'ITM' || s === 'ARF' || s === 'IMA') return { lemma: 'artifact', synsetId: 'artifact.n.01' };
  if (s === 'CUI') return { lemma: 'food', synsetId: 'food.n.01' };
  if (s === 'FLO') return { lemma: 'plant', synsetId: 'plant.n.01' };
  if (s === 'FAU' || s === 'BEI') return { lemma: 'creature', synsetId: 'creature.n.01' };
  switch (pos) {
    case 'VERB':
      return { lemma: 'act', synsetId: 'act.v.01' };
    case 'ADJ':
      return { lemma: 'state_property', synsetId: 'state_property.a.01' };
    case 'ADV':
      return { lemma: 'manner_modifier', synsetId: 'manner_modifier.r.01' };
    case 'ADP':
      return { lemma: 'spatial_relation', synsetId: 'spatial_relation.p.01' };
    case 'PRON':
      return { lemma: 'pronoun', synsetId: 'pronoun.prn.01' };
    case 'CONJ':
      return { lemma: 'clause_connector', synsetId: 'clause_connector.c.01' };
    case 'DET':
      return { lemma: 'specifier', synsetId: 'specifier.d.01' };
    case 'INTJ':
      return { lemma: 'utterance_cue', synsetId: 'utterance_cue.i.01' };
    default:
      return { lemma: 'entity', synsetId: 'entity.n.01' };
  }
}

function resolveHypernymNode(
  term: string,
  lexicon: YggdrasilLexicalGraph,
): { lemma: string; synsetId: string; sig: string; pos: LexicalPos } {
  const clean = foldEntityName(term)
    .replace(/^(?:the|a|an)\s+/i, '')
    .trim();
  const singular =
    clean.endsWith('ies') && clean.length > 4
      ? `${clean.slice(0, -3)}y`
      : clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 3
        ? clean.slice(0, -1)
        : clean;

  for (const probe of [singular, clean]) {
    if (!probe) continue;
    const direct = lexicon.lookupSynsetsForWord(probe);
    if (direct.length > 0) {
      const top = direct[0];
      return {
        lemma: top.lemma,
        synsetId: top.id,
        sig: top.sig || 'CPT',
        pos: top.pos,
      };
    }
    const resolved = lexicon.resolveInheritedSigAndTags(probe);
    if (resolved && resolved.synset && resolved.synset.id) {
      return {
        lemma: probe,
        synsetId: resolved.synset.id,
        sig: resolved.sig || 'CPT',
        pos: 'NOUN',
      };
    }
  }
  const cls = classifyEntitySig({ title: clean, pos: 'NOUN' });
  const fallbackSig = cls.confidence >= 0.72 && cls.sig !== 'LOR' ? cls.sig : 'CPT';
  return {
    lemma: singular || clean || 'entity',
    synsetId: `${singular || clean || 'entity'}.n.01`,
    sig: fallbackSig,
    pos: 'NOUN',
  };
}

/**
 * Produces a complete 9-POS structural breakdown covering NOUN, PRON, VERB, ADJ, ADV, ADP, CONJ, DET, INTJ.
 */
export function extractNinePosProfile(text: string): NinePosLinguisticProfile {
  const spanned = segmentProseSentencesWithSpans(text);
  const corefMap = resolvePronounCoreferences(spanned.map((s) => s.text));

  const posCounts: Record<LexicalPos, number> = {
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
  const pronouns: NinePosPronounRecord[] = [];
  const verbs: NinePosVerbRecord[] = [];
  const adjectives: NinePosAdjectiveRecord[] = [];
  const determiners: NinePosDeterminerRecord[] = [];
  const mergedNounsByKey = Object.create(null) as Record<string, TextacyNounChunk>;
  const mergedNounKeys: string[] = [];
  const salientNounKeys = new Set<string>();
  for (const chunk of extractNounChunks(text)) {
    const key = chunk.text.toLowerCase();
    salientNounKeys.add(key);
    if (!hasOwn(mergedNounsByKey, key)) {
      mergedNounsByKey[key] = chunk;
      mergedNounKeys.push(key);
    }
  }

  for (let sIdx = 0; sIdx < spanned.length; sIdx += 1) {
    const sentence = spanned[sIdx].text;
    const tokens = tagSentencePOS(sentence);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.ninePos && tok.ninePos in posCounts) {
        posCounts[tok.ninePos] += 1;
      }

      if (tok.pos === 'PRON') {
        const role: NinePosPronounRecord['role'] = POSS_PRONOUN_LOW.has(tok.lower)
          ? 'possessive'
          : SUBJ_PRONOUN_LOW.has(tok.lower)
            ? 'subject'
            : 'object';
        pronouns.push({
          pronoun: tok.lower,
          antecedent: corefMap.get(sIdx) ?? null,
          role,
          sentence,
        });
      } else if (tok.pos === 'DET') {
        let j = i + 1;
        while (j < tokens.length && tokens[j].pos === 'ADJ') j += 1;
        const headTok =
          j < tokens.length && (tokens[j].pos === 'NOUN' || tokens[j].pos === 'PROPN')
            ? tokens[j].text
            : null;
        const kind: NinePosDeterminerRecord['kind'] = DEFINITE_DETS.has(tok.lower)
          ? 'definite'
          : INDEFINITE_DETS.has(tok.lower)
            ? 'indefinite'
            : DEMO_DETS.has(tok.lower)
              ? 'demonstrative'
              : 'quantifier';
        determiners.push({
          determiner: tok.lower,
          kind,
          headNoun: headTok,
          sentence,
        });
      } else if (tok.pos === 'ADJ') {
        let j = i + 1;
        while (j < tokens.length && tokens[j].pos === 'ADJ') j += 1;
        const modNoun =
          j < tokens.length && (tokens[j].pos === 'NOUN' || tokens[j].pos === 'PROPN')
            ? tokens[j].text
            : null;
        const prevAux = i > 0 && tokens[i - 1].pos === 'AUX';
        adjectives.push({
          adjective: tok.lower,
          modifiedNoun: modNoun,
          predicative: !modNoun && prevAux,
          sentence,
        });
      } else if (tok.pos === 'VERB') {
        const prevPart = i > 0 && tokens[i - 1].pos === 'PART';
        let subj: string | null = null;
        for (let k = i - 1; k >= 0; k -= 1) {
          if (tokens[k].pos === 'NOUN' || tokens[k].pos === 'PROPN' || tokens[k].pos === 'PRON') {
            subj = tokens[k].pos === 'PRON' ? (corefMap.get(sIdx) ?? tokens[k].text) : tokens[k].text;
            break;
          }
          if (tokens[k].pos === 'PUNCT') break;
        }
        let obj: string | null = null;
        for (let k = i + 1; k < Math.min(tokens.length, i + 6); k += 1) {
          if (tokens[k].pos === 'NOUN' || tokens[k].pos === 'PROPN') {
            obj = tokens[k].text;
            break;
          }
          if (tokens[k].pos === 'PUNCT') break;
        }
        verbs.push({
          verb: tok.text,
          lemma: tok.lemma,
          subject: subj,
          object: obj,
          negated: prevPart,
          sentence,
        });
      }
    }

    // Harvest common (DET)? ADJ* (NOUN|PROPN)+ phrases alongside salient Textacy noun chunks
    let cursor = 0;
    while (cursor < tokens.length) {
      const spanStart = cursor;
      let detText: string | undefined;
      if (tokens[cursor].pos === 'DET') {
        detText = tokens[cursor].text;
        cursor += 1;
      }
      const modifiers: string[] = [];
      while (cursor < tokens.length && tokens[cursor].pos === 'ADJ') {
        modifiers.push(tokens[cursor].text);
        cursor += 1;
      }
      const headTokens: LinguisticToken[] = [];
      while (cursor < tokens.length && (tokens[cursor].pos === 'NOUN' || tokens[cursor].pos === 'PROPN')) {
        headTokens.push(tokens[cursor]);
        cursor += 1;
      }
      if (headTokens.length > 0) {
        const phraseTokens = tokens.slice(spanStart, cursor);
        const phraseText = phraseTokens.map((t) => t.text).join(' ');
        const headText = headTokens.map((t) => t.text).join(' ');
        const key = phraseText.toLowerCase();
        if (!salientNounKeys.has(key)) {
          if (hasOwn(mergedNounsByKey, key)) {
            mergedNounsByKey[key].count += 1;
          } else {
            const cls = classifyEntitySig({ title: headText, pos: 'NOUN' });
            const lastHead = headTokens[headTokens.length - 1];
            const inferredSig =
              cls.confidence >= 0.72 && cls.sig !== 'LOR' ? cls.sig : (lastHead.inferredSig ?? 'CPT');
            const prevTok = spanStart > 0 ? tokens[spanStart - 1] : undefined;
            const role: TextacyNounChunk['grammaticalRole'] =
              prevTok?.pos === 'ADP'
                ? 'prepositional'
                : prevTok?.pos === 'VERB'
                  ? 'object'
                  : 'general';
            mergedNounsByKey[key] = {
              text: phraseText,
              head: headText,
              ...(detText ? { determiner: detText } : {}),
              modifiers,
              inferredSig,
              grammaticalRole: role,
              count: 1,
            };
            mergedNounKeys.push(key);
          }
        }
      } else if (cursor === spanStart) {
        cursor += 1;
      }
    }
  }

  const coveredPos = ALL_NINE_LEXICAL_POS.filter((pos) => posCounts[pos] > 0);
  const nouns = mergedNounKeys.map((key) => mergedNounsByKey[key]);
  return {
    coveredPos,
    coveredPosCount: coveredPos.length,
    posCounts,
    nouns,
    pronouns,
    verbs,
    adjectives,
    adverbs: extractAdverbialModifiers(text),
    prepositions: extractPrepositionalPhrases(text),
    conjunctions: extractClauseRelations(text),
    determiners,
    interjections: extractInterjections(text),
  };
}

interface CandidateAccumulator {
  word: string;
  lemma: string;
  methods: Set<DiscoverySignalKind>;
  posVotes: Partial<Record<LexicalPos, number>>;
  hypernym: string | null;
  hypernymSynsetId: string | null;
  sigVotes: Record<string, number>;
  confidenceMilli: number;
  spans: DiscoveredWordSourceSpan[];
  cues: Set<string>;
  parts: Set<string>;
}

function splitListItems(rawList: string): string[] {
  const clean = rawList
    .replace(/\b(?:and|or)\s+(?:other\s+)?/gi, ', ')
    .replace(/[.;!?]+$/g, '');
  const out: string[] = [];
  for (const part of clean.split(',')) {
    const t = part
      .trim()
      .replace(/^(?:the|a|an)\s+/i, '')
      .trim();
    if (t.length >= 2 && t.length <= 42) out.push(t);
  }
  return out;
}

function isKnownInLexicon(wordLower: string, lexicon: YggdrasilLexicalGraph): boolean {
  const hits = lexicon.lookupSynsetsForWord(wordLower);
  if (hits.some((h) => h.status !== 'tbd' && !h.id.endsWith('.part'))) return true;
  const prof = lexicon.lookupLemmaAndPos(wordLower);
  return Boolean(prof && lexicon.lookupSynsetsForWord(prof.lemma).some((h) => h.status !== 'tbd'));
}

function cosineSimilarityMilli(
  a: Record<string, number>,
  b: Record<string, number>,
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const k of Object.keys(a)) {
    if (!hasOwn(a, k)) continue;
    const va = a[k];
    normA += va * va;
    if (hasOwn(b, k)) dot += va * b[k];
  }
  for (const k of Object.keys(b)) {
    if (!hasOwn(b, k)) continue;
    normB += b[k] * b[k];
  }
  if (normA === 0 || normB === 0 || dot === 0) return 0;
  return Math.round((dot / (Math.sqrt(normA) * Math.sqrt(normB))) * 1000);
}

/**
 * Discovers unknown words from prose via extended Hearst patterns, selectional verb/modifier
 * preferences, and co-occurrence vector similarity, returning provisional lexicon/fact records
 * with exact source spans.
 */
export function discoverVocabularyFromProse(
  text: string,
  options: VocabularyDiscoveryOptions = {},
): VocabularyDiscoveryResult {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const sourceDoc = String(options.sourceDoc ?? 'prose-discovery').trim() || 'prose-discovery';
  const offset = options.spanOffset ?? 0;
  const maxWords = Math.max(1, Math.min(200, Math.round(options.maxWords ?? 60)));
  const spanned = segmentProseSentencesWithSpans(text);
  const spannedByText = new Map<string, (typeof spanned)[number]>();
  for (const sp of spanned) {
    if (!spannedByText.has(sp.text)) spannedByText.set(sp.text, sp);
  }

  const accByKey = Object.create(null) as Record<string, CandidateAccumulator>;
  let hearstMatches = 0;
  let selectionalMatches = 0;
  let cooccurrenceMatches = 0;

  const ensureAcc = (rawSurface: string): CandidateAccumulator | null => {
    const clean = rawSurface
      .trim()
      .replace(/^[^\p{L}0-9]+|[^\p{L}0-9-]+$/gu, '');
    if (clean.length < 3 || clean.length > 42 || /^\d+$/.test(clean)) return null;
    const low = foldEntityName(clean);
    if (!low || DISCOVERY_STOPWORDS.has(low)) return null;
    if (!hasOwn(accByKey, low)) {
      accByKey[low] = {
        word: clean,
        lemma: low,
        methods: new Set(),
        posVotes: Object.create(null) as Partial<Record<LexicalPos, number>>,
        hypernym: null,
        hypernymSynsetId: null,
        sigVotes: Object.create(null) as Record<string, number>,
        confidenceMilli: 480,
        spans: [],
        cues: new Set(),
        parts: new Set(),
      };
    }
    return accByKey[low];
  };

  const addVote = (
    acc: CandidateAccumulator,
    method: DiscoverySignalKind,
    pos: LexicalPos,
    sig: string,
    conf: number,
    sent: string,
    sentStart: number,
    sentEnd: number,
    hypernym?: string | null,
    hypernymSynsetId?: string | null,
  ): void => {
    acc.methods.add(method);
    acc.posVotes[pos] = (acc.posVotes[pos] ?? 0) + conf;
    const safeSig = resolveSigil(sig || 'CPT');
    acc.sigVotes[safeSig] = (acc.sigVotes[safeSig] ?? 0) + conf;
    acc.confidenceMilli = Math.max(acc.confidenceMilli, conf);
    if (hypernym && !acc.hypernym) acc.hypernym = hypernym;
    if (hypernymSynsetId && !acc.hypernymSynsetId) acc.hypernymSynsetId = hypernymSynsetId;
    if (!acc.spans.some((s) => s.sentence === sent)) {
      acc.spans.push({
        sentence: sent,
        spanStart: sentStart >= 0 ? sentStart + offset : -1,
        spanEnd: sentEnd >= 0 ? sentEnd + offset : -1,
      });
    }
    for (const cue of extractContextCues(sent, acc.word, 6)) {
      acc.cues.add(cue);
    }
  };

  // Co-occurrence context vectors over the whole prose document
  const contextVecByWord = Object.create(null) as Record<string, Record<string, number>>;
  const knownVectorByWord = Object.create(null) as Record<
    string,
    { vec: Record<string, number>; pos: LexicalPos; sig: string; hypernym: string; synsetId: string }
  >;
  const unknownWordSurfaces = Object.create(null) as Record<string, { word: string; spans: DiscoveredWordSourceSpan[] }>;

  // Pass 1: Copula taxonomic assertions + Extended Hearst patterns + Selectional preferences + Co-occurrence collection
  for (const tax of extractTaxonomicAssertions(text)) {
    const acc = ensureAcc(tax.subject);
    if (!acc) continue;
    const low = foldEntityName(tax.subject);
    if (low.includes(' ') || !isKnownInLexicon(low, lexicon)) {
      const hyp = resolveHypernymNode(tax.hypernym, lexicon);
      const sentInfo = spannedByText.get(tax.sentence);
      addVote(
        acc,
        'hearst_pattern',
        'NOUN',
        tax.inferredSig !== 'LOR' ? tax.inferredSig : hyp.sig,
        840,
        tax.sentence,
        sentInfo?.start ?? -1,
        sentInfo?.end ?? -1,
        hyp.lemma,
        hyp.synsetId,
      );
      for (const p of tax.parts) acc.parts.add(p);
      hearstMatches += 1;
    }
  }

  const hearstPatterns: Array<{
    regex: RegExp;
    kind: 'hyper_first' | 'hypos_first';
  }> = [
    {
      regex: /\b([\p{L}\p{M}-]{3,32})\s+such\s+as\s+([\p{L}\p{M}0-9\s,'’-]{3,120})(?:[.;!?]|$)/giu,
      kind: 'hyper_first',
    },
    {
      regex: /\bsuch\s+([\p{L}\p{M}-]{3,32})\s+as\s+([\p{L}\p{M}0-9\s,'’-]{3,120})(?:[.;!?]|$)/giu,
      kind: 'hyper_first',
    },
    {
      regex: /\b([\p{L}\p{M}-]{3,32}),?\s+(?:including|especially)\s+([\p{L}\p{M}0-9\s,'’-]{3,120})(?:[.;!?]|$)/giu,
      kind: 'hyper_first',
    },
    {
      regex: /(?<![\p{L}\p{M}])([\p{L}\p{M}0-9,'’-]{2,40}(?:(?:\s*,\s*|\s+)[\p{L}\p{M}0-9,'’-]{1,32}){0,6})\s+(?:and|or)\s+other\s+([\p{L}\p{M}-]{3,32})(?:[.;!?]|$)/giu,
      kind: 'hypos_first',
    },
  ];

  for (const sp of spanned) {
    const sent = sp.text;
    for (const pat of hearstPatterns) {
      pat.regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pat.regex.exec(sent)) !== null) {
        const rawHyper = pat.kind === 'hyper_first' ? m[1] : m[2];
        const rawHypos = pat.kind === 'hyper_first' ? m[2] : m[1];
        const hypInfo = resolveHypernymNode(rawHyper, lexicon);
        for (const hypo of splitListItems(rawHypos)) {
          const hLow = foldEntityName(hypo);
          if (!hLow || DISCOVERY_STOPWORDS.has(hLow)) continue;
          // Record multi-word or unknown single-word hyponyms
          if (!hLow.includes(' ') && isKnownInLexicon(hLow, lexicon)) continue;
          const acc = ensureAcc(hypo);
          if (!acc) continue;
          addVote(
            acc,
            'hearst_pattern',
            hypInfo.pos,
            hypInfo.sig,
            860,
            sent,
            sp.start,
            sp.end,
            hypInfo.lemma,
            hypInfo.synsetId,
          );
          hearstMatches += 1;
        }
      }
    }

    // Tag sentence tokens for selectional preference and co-occurrence vectors
    const tokens = tagSentencePOS(sent);
    const wordTokens = tokens.filter((t) => t.pos !== 'PUNCT' && !/^\d/.test(t.lower));
    const tokIdxToWordIdx = new Map<number, number>();
    for (let wi = 0; wi < wordTokens.length; wi += 1) {
      tokIdxToWordIdx.set(wordTokens[wi].index, wi);
    }
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.pos === 'PUNCT' || tok.lower.length < 3 || /^\d/.test(tok.lower)) continue;
      if (DISCOVERY_STOPWORDS.has(tok.lower)) continue;

      const known = tok.fromYggdrasil || isKnownInLexicon(tok.lower, lexicon);
      const prev = i > 0 ? tokens[i - 1] : undefined;
      const next = i + 1 < tokens.length ? tokens[i + 1] : undefined;
      const prev2 = i > 1 ? tokens[i - 2] : undefined;

      if (!known) {
        if (!hasOwn(unknownWordSurfaces, tok.lower)) {
          unknownWordSurfaces[tok.lower] = { word: tok.text, spans: [] };
        }
        if (!unknownWordSurfaces[tok.lower].spans.some((x) => x.sentence === sent)) {
          unknownWordSurfaces[tok.lower].spans.push({
            sentence: sent,
            spanStart: sp.start >= 0 ? sp.start + offset : -1,
            spanEnd: sp.end >= 0 ? sp.end + offset : -1,
          });
        }

        // Selectional preference slots
        const acc = ensureAcc(tok.text);
        if (acc) {
          let matchedSel = false;
          // 1) Verbal slot: PRON/PROPN <unknown>ed/s DET/NOUN or AUX <unknown>ing/ed
          if (
            prev &&
            ((prev.pos === 'PROPN' || prev.pos === 'PRON') &&
              (tok.lower.endsWith('ed') || tok.lower.endsWith('ing') || tok.lower.endsWith('s')) &&
              next &&
              (next.pos === 'DET' || next.pos === 'ADP' || next.pos === 'NOUN' || next.pos === 'PROPN'))
          ) {
            addVote(acc, 'selectional_preference', 'VERB', 'CPT', 760, sent, sp.start, sp.end, 'act', 'act.v.01');
            matchedSel = true;
          } else if (
            prev?.pos === 'AUX' &&
            (tok.lower.endsWith('ing') || tok.lower.endsWith('ed'))
          ) {
            addVote(acc, 'selectional_preference', 'VERB', 'CPT', 750, sent, sp.start, sp.end, 'act', 'act.v.01');
            matchedSel = true;
          }
          // 2) Adverbial slot: -ly word adjacent to VERB or ADJ, or very/quite + <unknown>
          else if (
            tok.lower.endsWith('ly') &&
            tok.lower.length > 4 &&
            ((prev && (prev.pos === 'VERB' || prev.pos === 'AUX')) || (next && (next.pos === 'VERB' || next.pos === 'ADJ')))
          ) {
            addVote(acc, 'selectional_preference', 'ADV', 'CPT', 780, sent, sp.start, sp.end, 'manner_modifier', 'manner_modifier.r.01');
            matchedSel = true;
          }
          // 3) Adjectival pre-nominal or degree slot: DET <unknown> NOUN or "very <unknown>"
          else if (
            (prev?.pos === 'DET' || (prev && prev.lower === 'very') || (prev && prev.lower === 'extremely')) &&
            next &&
            (next.pos === 'NOUN' || next.pos === 'PROPN')
          ) {
            addVote(acc, 'selectional_preference', 'ADJ', 'CPT', 770, sent, sp.start, sp.end, 'state_property', 'state_property.a.01');
            matchedSel = true;
          } else if (
            prev?.pos === 'AUX' &&
            prev2 &&
            (prev2.pos === 'NOUN' || prev2.pos === 'PROPN') &&
            tok.pos === 'ADJ'
          ) {
            addVote(acc, 'selectional_preference', 'ADJ', 'CPT', 720, sent, sp.start, sp.end, 'state_property', 'state_property.a.01');
            matchedSel = true;
          }
          // 4) Noun semantic verb-argument slots
          else if (next && (AGENT_SUBJECT_VERBS.has(next.lower) || PLANT_VERBS.has(next.lower))) {
            const isPlant = PLANT_VERBS.has(next.lower);
            addVote(
              acc,
              'selectional_preference',
              'NOUN',
              isPlant ? 'FLO' : 'PER',
              790,
              sent,
              sp.start,
              sp.end,
              isPlant ? 'plant' : 'person',
              isPlant ? 'plant.n.01' : 'person.n.01',
            );
            matchedSel = true;
          } else {
            // Check 1-2 tokens left for selectional verb (handling optional DET / ADP)
            const verbProbe =
              prev?.pos === 'VERB'
                ? prev
                : prev2?.pos === 'VERB'
                  ? prev2
                  : i > 2 && tokens[i - 3]?.pos === 'VERB'
                    ? tokens[i - 3]
                    : null;
            if (verbProbe) {
              const vl = verbProbe.lower;
              if (TOOL_OBJECT_VERBS.has(vl)) {
                addVote(acc, 'selectional_preference', 'NOUN', 'ITM', 800, sent, sp.start, sp.end, 'artifact', 'artifact.n.01');
                matchedSel = true;
              } else if (PLACE_OBJECT_VERBS.has(vl)) {
                addVote(acc, 'selectional_preference', 'NOUN', 'LOC', 800, sent, sp.start, sp.end, 'location', 'location.n.01');
                matchedSel = true;
              } else if (FOOD_OBJECT_VERBS.has(vl)) {
                addVote(acc, 'selectional_preference', 'NOUN', 'CUI', 800, sent, sp.start, sp.end, 'food', 'food.n.01');
                matchedSel = true;
              } else if (PLANT_VERBS.has(vl)) {
                addVote(acc, 'selectional_preference', 'NOUN', 'FLO', 790, sent, sp.start, sp.end, 'plant', 'plant.n.01');
                matchedSel = true;
              }
            }
          }
          if (matchedSel) selectionalMatches += 1;
        }
      }

      // Accumulate ±4 context window vector for both unknown and known words
      const wIdx = tokIdxToWordIdx.get(tok.index) ?? -1;
      if (wIdx !== -1) {
        if (!hasOwn(contextVecByWord, tok.lower)) {
          contextVecByWord[tok.lower] = Object.create(null) as Record<string, number>;
        }
        const vec = contextVecByWord[tok.lower];
        const lo = Math.max(0, wIdx - 4);
        const hi = Math.min(wordTokens.length - 1, wIdx + 4);
        for (let k = lo; k <= hi; k += 1) {
          if (k === wIdx) continue;
          const nb = wordTokens[k].lemma;
          if (!nb || nb.length < 3 || DISCOVERY_STOPWORDS.has(nb)) continue;
          vec[nb] = (vec[nb] ?? 0) + 1;
        }

        if (known && !hasOwn(knownVectorByWord, tok.lower)) {
          const prof = lexicon.lookupWordProfile(tok.lower, { contextText: sent });
          if (prof) {
            knownVectorByWord[tok.lower] = {
              vec,
              pos: prof.pos,
              sig: prof.sig || 'CPT',
              hypernym: prof.hypernym ?? defaultHypernymForPosAndSig(prof.pos, prof.sig).lemma,
              synsetId: prof.synsetId,
            };
          }
        }
      }
    }
  }

  // Pass 2: Co-occurrence vector similarity inference against known lexicon anchors in the text
  const anchorsByCue = Object.create(null) as Record<string, string[]>;
  for (const anchorKey of Object.keys(knownVectorByWord)) {
    if (!hasOwn(knownVectorByWord, anchorKey)) continue;
    const anchorVec = knownVectorByWord[anchorKey].vec;
    for (const cue of Object.keys(anchorVec)) {
      if (!hasOwn(anchorsByCue, cue)) anchorsByCue[cue] = [];
      anchorsByCue[cue].push(anchorKey);
    }
  }

  for (const unkLow of Object.keys(unknownWordSurfaces)) {
    if (!hasOwn(unknownWordSurfaces, unkLow) || !hasOwn(contextVecByWord, unkLow)) continue;
    const unkVec = contextVecByWord[unkLow];
    const candidateAnchors = new Set<string>();
    for (const cue of Object.keys(unkVec)) {
      if (!hasOwn(anchorsByCue, cue)) continue;
      for (const anchorKey of anchorsByCue[cue]) {
        candidateAnchors.add(anchorKey);
      }
    }

    let bestMatch: {
      simMilli: number;
      anchor: string;
      pos: LexicalPos;
      sig: string;
      hypernym: string;
      synsetId: string;
    } | null = null;

    for (const anchorKey of candidateAnchors) {
      if (!hasOwn(knownVectorByWord, anchorKey)) continue;
      const anchor = knownVectorByWord[anchorKey];
      const simMilli = cosineSimilarityMilli(unkVec, anchor.vec);
      if (simMilli >= 250 && (!bestMatch || simMilli > bestMatch.simMilli)) {
        bestMatch = {
          simMilli,
          anchor: anchorKey,
          pos: anchor.pos,
          sig: anchor.sig,
          hypernym: anchor.hypernym,
          synsetId: anchor.synsetId,
        };
      }
    }

    if (bestMatch) {
      const info = unknownWordSurfaces[unkLow];
      const acc = ensureAcc(info.word);
      if (acc) {
        const firstSpan = info.spans[0];
        const boosted = Math.min(820, 560 + Math.round(bestMatch.simMilli * 0.25));
        addVote(
          acc,
          'cooccurrence_vector',
          bestMatch.pos,
          bestMatch.sig,
          boosted,
          firstSpan?.sentence ?? '',
          firstSpan?.spanStart !== undefined ? firstSpan.spanStart - offset : -1,
          firstSpan?.spanEnd !== undefined ? firstSpan.spanEnd - offset : -1,
          bestMatch.hypernym,
          bestMatch.synsetId,
        );
        acc.cues.add(bestMatch.anchor);
        cooccurrenceMatches += 1;
      }
    }
  }

  const words: DiscoveredWordRecord[] = [];
  for (const key of Object.keys(accByKey)) {
    if (!hasOwn(accByKey, key)) continue;
    const acc = accByKey[key];
    if (acc.methods.size === 0) continue;

    let bestPos: LexicalPos = 'NOUN';
    let bestPosScore = -1;
    for (const pos of ALL_NINE_LEXICAL_POS) {
      const sc = acc.posVotes[pos] ?? 0;
      if (sc > bestPosScore) {
        bestPosScore = sc;
        bestPos = pos;
      }
    }

    let bestSig = 'CPT';
    let bestSigScore = -1;
    for (const sigKey of Object.keys(acc.sigVotes)) {
      if (!hasOwn(acc.sigVotes, sigKey)) continue;
      if (acc.sigVotes[sigKey] > bestSigScore) {
        bestSigScore = acc.sigVotes[sigKey];
        bestSig = sigKey;
      }
    }

    const fallbackHyp = defaultHypernymForPosAndSig(bestPos, bestSig);
    const multiMethodBonus = (acc.methods.size - 1) * 45;
    const confidenceMilli = Math.min(940, acc.confidenceMilli + multiMethodBonus);

    words.push({
      word: acc.word,
      lemma: acc.lemma,
      inferredPos: bestPos,
      inferredHypernym: acc.hypernym ?? fallbackHyp.lemma,
      hypernymSynsetId: acc.hypernymSynsetId ?? fallbackHyp.synsetId,
      inferredSig: bestSig,
      confidenceMilli,
      methods: Array.from(acc.methods),
      status: 'provisional',
      sourceDoc,
      sourceSentences: acc.spans.slice(0, 4),
      cooccurringCues: Array.from(acc.cues).slice(0, 8),
      relatedParts: Array.from(acc.parts).slice(0, 6),
    });
  }

  words.sort((a, b) => b.confidenceMilli - a.confidenceMilli || compareCodeUnit(a.word, b.word));
  const cappedWords = words.slice(0, maxWords);

  const provisionalFacts: IngestedFactInput[] = cappedWords.map((w) => {
    const firstSpan = w.sourceSentences[0];
    return {
      entity: `LEX:${w.lemma}`,
      key: `pos:${w.inferredPos}:hypernym`,
      value: `${w.inferredHypernym ?? 'entity'} (${w.inferredSig})`,
      confidenceMilli: w.confidenceMilli,
      status: FactStatus.PROVISIONAL,
      sourceDoc: w.sourceDoc,
      spanStart: firstSpan?.spanStart ?? -1,
      spanEnd: firstSpan?.spanEnd ?? -1,
    };
  });

  return {
    words: cappedWords,
    provisionalFacts,
    hearstMatches,
    selectionalMatches,
    cooccurrenceMatches,
  };
}

/**
 * Convenience pipeline combining standard Textacy analysis with full 9-POS profiling
 * and taxonomy-based unknown vocabulary discovery.
 */
export function analyzeProseWithLanguageDiscovery(
  proseText: string,
  options: VocabularyDiscoveryOptions = {},
): FullLanguageDiscoveryAnalysis {
  const base = analyzeProseWithTextacy(proseText, {
    sourceDoc: options.sourceDoc,
    spanOffset: options.spanOffset,
  });
  return {
    ...base,
    ninePosProfile: extractNinePosProfile(proseText),
    discoveredVocabulary: discoverVocabularyFromProse(proseText, options),
  };
}
