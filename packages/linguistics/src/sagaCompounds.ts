// @target: /packages/linguistics/src/sagaCompounds.ts | @lang: typescript | @theory: Computational Linguistics & Compositional Semantics
// @intent: Saga — CONtextacy — Contextual Compound Concept Recognition & Compositional Synthesis for multi-word concepts ("murder mystery", "race car", "taco tuesday") grounded in Yggdrasil + Textacy.

import {
  getDefaultYggdrasilLexicon,
  isReservedSigOrSystemRef,
  singularizeCommonNounWord,
  type LexicalPos,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import {
  segmentProseSentences,
  tagSentencePOS,
  type LinguisticToken,
} from './sagaProseEngine';

export const SAGA_COMPOUNDS_CODENAME = 'Saga';

export type CompoundPatternKind = 'noun_noun' | 'mod_noun' | 'noun_weekday' | 'adj_noun';

export interface CompoundConceptCandidate {
  phrase: string;
  lemma: string;
  modifier: string;
  head: string;
  components: string[];
  pattern: CompoundPatternKind;
  sentence: string;
  alreadyKnown: boolean;
  existingSynsetId?: string;
}

export interface CompoundConceptSynthesisResult {
  phrase: string;
  lemma: string;
  components: string[];
  status: 'already_known' | 'learned_and_committed' | 'composed_offline' | 'rejected_by_verifier' | 'queued_tbd_offline';
  mode: 'yggdrasil-cache' | 'loopback-slm' | 'offline-compositional' | 'offline-manual-candidate' | 'offline-tbd';
  synsetId?: string;
  sig?: string;
  hypernym?: string;
  definition?: string;
  synonyms?: string[];
  violations?: string[];
  errorReason?: string;
  sftRecord?: {
    id: string;
    format: 'sft';
    source: string;
    system: string;
    prompt: string;
    chosen: string;
    metadata: Record<string, unknown>;
  };
}

export interface MatchedCompoundConcept {
  phrase: string;
  lemma: string;
  synsetId: string;
  pos: LexicalPos;
  sig: string;
  hypernym: string | null;
  gloss: string;
  components: string[];
}

const WEEKDAYS_SET = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

const GENERIC_MODIFIER_BLOCKLIST = new Set([
  'good', 'bad', 'big', 'small', 'large', 'little', 'great', 'nice', 'new', 'old', 'young',
  'long', 'short', 'high', 'low', 'hard', 'easy', 'difficult', 'simple', 'complex',
  'very', 'really', 'many', 'much', 'more', 'most', 'some', 'any', 'other', 'another',
  'same', 'different', 'first', 'last', 'next', 'own', 'few', 'several', 'certain',
  'various', 'whole', 'entire', 'single', 'real', 'true', 'main', 'full',
  'persistent', 'default', 'local', 'global', 'active', 'raw', 'public', 'private',
  'internal', 'external', 'static', 'dynamic', 'pure', 'shared', 'direct', 'strict',
  'valid', 'invalid', 'empty', 'open', 'closed',
  'best', 'worst', 'better', 'worse', 'fine', 'okay', 'ok', 'happy', 'sad',
  'quick', 'slow', 'fast', 'early', 'late', 'able', 'ready', 'sure',
  'bright', 'dark', 'deep', 'heavy', 'light', 'loud', 'quiet', 'strong', 'weak', 'hot', 'cold', 'warm', 'cool',
  'kinda', 'sorta', 'gonna', 'wanna', 'gotta', 'together', 'actually', 'basically', 'literally',
  'aren', 'isn', 'wasn', 'weren', 'doesn', 'didn', 'haven', 'hasn', 'hadn', 'wouldn', 'couldn', 'shouldn',
]);

const GENERIC_HEAD_BLOCKLIST = new Set([
  'thing', 'things', 'stuff', 'way', 'ways', 'lot', 'lots', 'kind', 'type', 'sort',
  'part', 'bit', 'one', 'ones', 'someone', 'something', 'anyone', 'anything',
  'person', 'people', 'time', 'times', 'today', 'yesterday', 'tomorrow', 'now', 'odin', 'im', 'ive', 'youre', 'dont', 'cant', 'wont',
  'main', 'persistent', 'default', 'local', 'global', 'active', 'raw', 'public', 'private',
  'internal', 'external', 'static', 'dynamic', 'pure', 'shared', 'direct', 'strict',
  'valid', 'invalid', 'empty', 'open', 'closed',
  'kinda', 'sorta', 'gonna', 'wanna', 'gotta', 'together', 'actually', 'basically', 'literally',
  'aren', 'isn', 'wasn', 'weren', 'doesn', 'didn', 'haven', 'hasn', 'hadn', 'wouldn', 'couldn', 'shouldn',
]);

const GENERIC_ACTION_VERB_BLOCKLIST = new Set([
  'think', 'know', 'want', 'need', 'make', 'take', 'give', 'have', 'had', 'has',
  'upload', 'solve', 'ask', 'tell', 'show', 'find', 'explain', 'go', 'going', 'gonna',
  'wanna', 'try', 'see', 'get', 'put', 'let', 'keep', 'feel', 'seem', 'look', 'come',
  'say', 'said', 'use', 'used', 'learn', 'define', 'teach', 'understand', 'mean',
  'investigate', 'discover', 'analyze', 'analyse', 'research', 'explore', 'inspect',
  'review', 'check', 'organize', 'organise', 'group', 'sort', 'box', 'pause', 'resume',
  'cancel', 'stop', 'step', 'start', 'run', 'scan', 'summarize', 'summarise', 'compare',
  'list', 'read', 'write',
  'offload', 'mutate', 'avoid', 'preserve', 'coerce', 'strip', 'enforce', 'promote',
  'export', 'import', 'compile', 'parse', 'render', 'construct', 'guard', 'execute',
  'verify', 'rename', 'skip', 'track', 'emit', 'store', 'build', 'pass', 'call',
  'return', 'create', 'update', 'delete', 'load', 'save',
]);

const SOCIAL_PHRASE_BLOCKLIST = new Set([
  'good morning', 'good afternoon', 'good evening', 'good night',
  'thank you', 'no problem', 'excuse me', 'my name', 'your name',
]);

const CLOSED_CLASS_POS_SET = new Set([
  'DET', 'PRON', 'ADP', 'CCONJ', 'SCONJ', 'AUX', 'PART', 'PUNCT', 'NUM', 'INTJ', 'ADV',
]);

const NON_PLURAL_S_ENDINGS = new Set([
  'tuesday', 'wednesday', 'thursday', 'chaos', 'physics', 'ethics', 'news', 'lens', 'gas',
  'bus', 'plus', 'status', 'focus', 'virus', 'series', 'species', 'basis', 'crisis',
]);

const COMPOUND_GLOSS_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'being', 'been',
  'of', 'in', 'on', 'to', 'for', 'with', 'by', 'at', 'as', 'or', 'and',
  'that', 'which', 'who', 'this', 'these', 'those', 'it', 'its',
  'type', 'kind', 'form', 'style', 'sort', 'means', 'refers', 'something',
  'thing', 'one', 'used', 'having', 'about', 'into', 'from',
]);

const COMPOUND_CONTRACTION_MAP: Record<string, string> = {
  "don't": 'do', "doesn't": 'does', "didn't": 'did',
  "can't": 'can', "cannot": 'can', "won't": 'will',
  "wouldn't": 'would', "couldn't": 'could', "shouldn't": 'should',
  "isn't": 'is', "aren't": 'are', "wasn't": 'was', "weren't": 'were',
  "haven't": 'have', "hasn't": 'has', "hadn't": 'had',
  "i'm": 'I', "you're": 'you', "we're": 'we', "they're": 'they',
  "it's": 'it', "that's": 'that', "what's": 'what', "who's": 'who',
  "where's": 'where', "when's": 'when', "why's": 'why', "how's": 'how',
  "here's": 'here', "there's": 'there', "let's": 'let',
  im: 'I', ive: 'I', youre: 'you', dont: 'do', cant: 'can', wont: 'will',
  didnt: 'did', doesnt: 'does', isnt: 'is', arent: 'are', isntit: 'is',
  wasnt: 'was', werent: 'were', havent: 'have', hasnt: 'has', hadnt: 'had',
  wouldnt: 'would', couldnt: 'could', shouldnt: 'should',
  thats: 'that', whats: 'what', gonna: 'going', wanna: 'want',
};

function cleanCompoundInput(raw: string): string {
  return String(raw ?? '')
    .replace(/`[^`]+`/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, ' ')
    .replace(/@[a-z_]+(?::[a-z0-9_.-]+)?/gi, ' ')
    .replace(/#[a-z0-9_-]+/gi, ' ')
    .replace(/\[\[[^\]]+\]\]/g, ' ')
    .replace(/([a-zA-Z])\/([a-zA-Z])/g, '$1 , $2')
    .replace(
      /\b(?:don['’]?t|doesn['’]?t|didn['’]?t|can['’]?t|cannot|won['’]?t|wouldn['’]?t|couldn['’]?t|shouldn['’]?t|isn['’]?t|aren['’]?t|wasn['’]?t|weren['’]?t|haven['’]?t|hasn['’]?t|hadn['’]?t|i['’]?m|you['’]?re|we['’]?re|they['’]?re|it['’]?s|that['’]?s|what['’]?s|who['’]?s|where['’]?s|when['’]?s|why['’]?s|how['’]?s|here['’]?s|there['’]?s|let['’]?s|im|ive|youre|gonna|wanna)\b/gi,
      (m) => COMPOUND_CONTRACTION_MAP[m.toLowerCase().replace(/’/g, "'")] ?? m,
    )
    .replace(/([a-zA-Z])(?:'|’)(?:t|re|ve|ll|d|m|s)\b/g, '$1');
}

function canonicalizeHeadWord(rawLower: string, lexicon: YggdrasilLexicalGraph): string {
  if (!rawLower || NON_PLURAL_S_ENDINGS.has(rawLower) || WEEKDAYS_SET.has(rawLower)) {
    return rawLower;
  }
  if (lexicon.lookupSynsetsForWord(rawLower, 'NOUN').some((s) => s.lemma === rawLower)) {
    return rawLower;
  }
  const singular = singularizeCommonNounWord(rawLower);
  if (singular && singular.length >= 2) {
    return singular;
  }
  return rawLower;
}

function isCleanCompoundWord(tok: LinguisticToken): boolean {
  if (!/^[a-zA-Z]{2,22}$/.test(tok.text)) return false;
  if (/^[A-Z]{2,}$/.test(tok.text)) return false;
  if (isReservedSigOrSystemRef(tok.lower, { strictUppercaseSig: false })) return false;
  return true;
}

function isNounLikeToken(tok: LinguisticToken, lexicon: YggdrasilLexicalGraph): boolean {
  if (CLOSED_CLASS_POS_SET.has(tok.pos)) return false;
  if (tok.pos === 'ADJ' && !WEEKDAYS_SET.has(tok.lower)) return false;
  if (tok.pos === 'NOUN' || tok.pos === 'PROPN') return true;
  if (WEEKDAYS_SET.has(tok.lower)) return true;
  const syns = lexicon.lookupSynsetsForWord(tok.lower);
  return syns.some((s) => s.pos === 'NOUN');
}

export function extractCompoundConceptCandidates(
  text: string,
  options: {
    lexicon?: YggdrasilLexicalGraph;
    maxCompounds?: number;
    includeKnown?: boolean;
    existingCardTitles?: Iterable<string>;
    excludedPhrases?: Iterable<string>;
  } = {},
): CompoundConceptCandidate[] {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const maxCompounds = Math.max(1, options.maxCompounds ?? 3);
  const includeKnown = options.includeKnown ?? false;
  let cleaned = cleanCompoundInput(text);

  const addNormalizedPhraseVariants = (set: Set<string>, raw: string) => {
    const base = String(raw ?? '').trim().toLowerCase();
    if (!base) return;
    set.add(base);
    set.add(base.replace(/[’']/g, ''));
    const strippedPossessive = base
      .replace(/[’']s\b/gi, '')
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (strippedPossessive) set.add(strippedPossessive);
  };

  const cardTitleSet = new Set<string>();
  const excludedWordSeqsByFirst = new Map<string, string[][]>();
  const collectExcludedPhrases = (src: Iterable<string>) => {
    for (const raw of src) {
      addNormalizedPhraseVariants(cardTitleSet, raw);
      const base = String(raw ?? '').trim().toLowerCase();
      if (!base.includes(' ') || base.length < 4) continue;
      const parts = base
        .replace(/[’']s\b/g, '')
        .replace(/[^a-z0-9\s]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (parts.length >= 2) {
        const list = excludedWordSeqsByFirst.get(parts[0]) ?? [];
        list.push(parts);
        excludedWordSeqsByFirst.set(parts[0], list);
      }
    }
  };
  if (options.existingCardTitles) {
    collectExcludedPhrases(options.existingCardTitles);
  }
  if (options.excludedPhrases) {
    collectExcludedPhrases(options.excludedPhrases);
  }
  const sentences = segmentProseSentences(cleaned).slice(0, 16);

  const out: CompoundConceptCandidate[] = [];
  const seenLemmas = new Set<string>();

  for (const sentence of sentences) {
    if (out.length >= maxCompounds) break;
    const tokens = tagSentencePOS(sentence, { lexicon });
    const sentLow = sentence.toLowerCase();
    const maskedTokenIndexes = new Set<number>();
    if (excludedWordSeqsByFirst.size > 0 && tokens.length >= 2) {
      for (let ti = 0; ti < tokens.length; ti += 1) {
        const firstLow = tokens[ti].lower.replace(/[’']s$/g, '');
        const seqs = excludedWordSeqsByFirst.get(firstLow);
        if (!seqs) continue;
        for (const seq of seqs) {
          if (ti + seq.length > tokens.length) continue;
          let matched = true;
          for (let k = 0; k < seq.length; k += 1) {
            const tokNorm = tokens[ti + k].lower.replace(/[’']s$/g, '');
            if (tokNorm !== seq[k]) {
              matched = false;
              break;
            }
          }
          if (matched) {
            for (let k = 0; k < seq.length; k += 1) maskedTokenIndexes.add(ti + k);
          }
        }
      }
    }

    for (let i = 0; i < tokens.length - 1; i += 1) {
      if (out.length >= maxCompounds) break;
      if (maskedTokenIndexes.has(i) && maskedTokenIndexes.has(i + 1)) continue;
      const t1 = tokens[i];
      const t2 = tokens[i + 1];
      if (!t1 || !t2) continue;
      if (!isCleanCompoundWord(t1) || !isCleanCompoundWord(t2)) continue;
      if (t1.lower === t2.lower) continue;
      if (CLOSED_CLASS_POS_SET.has(t1.pos) || CLOSED_CLASS_POS_SET.has(t2.pos)) continue;

      const mod = t1.lower;
      const head = canonicalizeHeadWord(t2.lower, lexicon);
      if (!mod || !head || mod === head) continue;
      if (GENERIC_MODIFIER_BLOCKLIST.has(mod) || GENERIC_HEAD_BLOCKLIST.has(head)) continue;
      if (GENERIC_ACTION_VERB_BLOCKLIST.has(mod) || GENERIC_ACTION_VERB_BLOCKLIST.has(head)) continue;

      const rawPair = `${mod} ${t2.lower}`;
      const canonPhrase = `${mod} ${head}`;
      if (SOCIAL_PHRASE_BLOCKLIST.has(rawPair) || SOCIAL_PHRASE_BLOCKLIST.has(canonPhrase)) continue;

      // Skip mid-sentence Proper-Noun + Proper-Noun pairs (e.g. "John Smith", "New York")
      const bothCapMidSentence =
        i > 0 &&
        t1.isCapitalized &&
        t2.isCapitalized &&
        !WEEKDAYS_SET.has(t2.lower) &&
        lexicon.lookupSynsetsForWord(mod, 'NOUN').length === 0;
      if (bothCapMidSentence) continue;

      // Skip if this exact phrase is already a known non-concept vault entity card
      if (cardTitleSet.has(rawPair) || cardTitleSet.has(canonPhrase)) continue;

      const headIsNoun = isNounLikeToken(t2, lexicon);
      if (!headIsNoun) continue;

      const t0 = i > 0 ? tokens[i - 1] : null;
      const prevIsDetOrModSlot = Boolean(
        t0 && (t0.pos === 'DET' || t0.pos === 'ADP' || t0.pos === 'ADJ'),
      );

      let pattern: CompoundPatternKind | null = null;
      if (WEEKDAYS_SET.has(head) && (t1.pos === 'NOUN' || t1.pos === 'PROPN' || lexicon.lookupSynsetsForWord(mod, 'NOUN').length > 0)) {
        pattern = 'noun_weekday';
      } else if (
        (t1.pos === 'NOUN' || t1.pos === 'PROPN') &&
        (t2.pos === 'NOUN' || t2.pos === 'PROPN')
      ) {
        pattern = 'noun_noun';
      } else if (
        t1.pos === 'VERB' &&
        (lexicon.lookupSynsetsForWord(mod, 'NOUN').length > 0 || prevIsDetOrModSlot)
      ) {
        pattern = 'mod_noun';
      } else if (t1.pos === 'ADJ' && (t2.pos === 'NOUN' || t2.pos === 'PROPN')) {
        const t3 = i + 2 < tokens.length ? tokens[i + 2] : null;
        const followedByNounHead = Boolean(t3 && isCleanCompoundWord(t3) && isNounLikeToken(t3, lexicon));
        const hasConceptFrame =
          !followedByNounHead &&
          new RegExp(`\\b(?:a|an|the|what\\s+is\\s+(?:a|an|the)?)\\s+${mod}\\s+${t2.lower}\\b`, 'i').test(sentLow);
        if (hasConceptFrame) {
          pattern = 'adj_noun';
        }
      }

      if (!pattern) continue;

      const lemma = `${mod}_${head}`;
      if (seenLemmas.has(lemma)) continue;

      const existing = lexicon
        .lookupSynsetsForWord(lemma)
        .find((s) => !s.id.endsWith('.part') && s.status !== 'tbd');
      const alreadyKnown = Boolean(existing);
      if (!includeKnown && alreadyKnown) continue;

      seenLemmas.add(lemma);
      out.push({
        phrase: canonPhrase,
        lemma,
        modifier: mod,
        head,
        components: [mod, head],
        pattern,
        sentence,
        alreadyKnown,
        ...(existing ? { existingSynsetId: existing.id } : {}),
      });
    }
  }

  return out;
}

export function matchKnownCompoundConcepts(
  text: string,
  lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon(),
): MatchedCompoundConcept[] {
  const low = cleanCompoundInput(text).toLowerCase();
  if (!low.trim()) return [];

  // Single-pass extraction of 2- and 3-word n-grams (plus singularized head forms) from input text: O(tokens)
  const rawTokens: string[] = [];
  let tokStart = -1;
  for (let i = 0; i <= low.length; i += 1) {
    const c = i < low.length ? low.charCodeAt(i) : 32;
    const isAlnum = (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
    if (isAlnum) {
      if (tokStart < 0) tokStart = i;
    } else if (tokStart >= 0) {
      rawTokens.push(low.slice(tokStart, i));
      tokStart = -1;
    }
  }
  if (rawTokens.length < 2) return [];

  const textBigrams = new Set<string>();
  const textTrigrams = new Set<string>();
  const stripPluralTail = (w: string): string[] => {
    const outForms = [w];
    if (w.endsWith('es') && w.length > 4) outForms.push(w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) outForms.push(w.slice(0, -1));
    return outForms;
  };
  for (let i = 0; i + 1 < rawTokens.length; i += 1) {
    const w0 = rawTokens[i];
    for (const w1 of stripPluralTail(rawTokens[i + 1])) {
      textBigrams.add(`${w0}_${w1}`);
    }
    if (i + 2 < rawTokens.length) {
      const w1 = rawTokens[i + 1];
      for (const w2 of stripPluralTail(rawTokens[i + 2])) {
        textTrigrams.add(`${w0}_${w1}_${w2}`);
      }
    }
  }

  const out: MatchedCompoundConcept[] = [];
  const seen = new Set<string>();

  lexicon.forEachSynset((syn) => {
    if (!syn || syn.id.endsWith('.part') || syn.status === 'tbd') return;
    if (!syn.lemma.includes('_')) return;
    if (syn.tags.includes('root') || syn.hypernymId === null) return;

    const lemmaLow = syn.lemma.toLowerCase();
    const parts = lemmaLow.split('_').filter(Boolean);
    if (parts.length < 2 || parts.length > 3) return;
    const hit = parts.length === 2 ? textBigrams.has(lemmaLow) : textTrigrams.has(lemmaLow);
    if (!hit || seen.has(syn.id)) return;
    seen.add(syn.id);

    const parent = syn.hypernymId ? lexicon.peekSynset(syn.hypernymId) : undefined;
    out.push({
      phrase: lemmaLow.replace(/_/g, ' '),
      lemma: syn.lemma,
      synsetId: syn.id,
      pos: syn.pos,
      sig: syn.sig,
      hypernym: parent?.lemma ?? null,
      gloss: syn.gloss,
      components: parts,
    });
  });

  return out;
}

export function composeDeterministicCompoundGloss(
  candidate: Pick<CompoundConceptCandidate, 'phrase' | 'modifier' | 'head'>,
  lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon(),
): { definition: string; hypernym: string; hypernymId: string } {
  const modProf = lexicon.lookupWordProfile(candidate.modifier);
  const headProf = lexicon.lookupWordProfile(candidate.head);
  const headSyns = lexicon.lookupSynsetsForWord(candidate.head, 'NOUN').filter((s) => !s.id.endsWith('.part'));
  const hypernymId = headSyns[0]?.id ?? 'entity.n.01';
  const hypernym = headSyns[0]?.lemma ?? 'entity';

  const headClause = headProf?.gloss
    ? headProf.gloss.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())
    : `${candidate.head}`;
  const modClause = modProf?.gloss
    ? modProf.gloss.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())
    : `${candidate.modifier}`;

  const definition = `A ${candidate.head} involving ${candidate.modifier}: ${headClause}, centered on ${modClause}.`;
  return { definition, hypernym, hypernymId };
}

export function isCircularCompoundGloss(
  phrase: string,
  components: readonly string[],
  gloss: string,
): boolean {
  const cleanPhrase = phrase.trim().toLowerCase();
  const cleanLemma = cleanPhrase.replace(/\s+/g, '_');
  const stripped = String(gloss ?? '')
    .toLowerCase()
    .replace(new RegExp(cleanPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ' ')
    .replace(new RegExp(cleanLemma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ' ');

  const compForms = new Set<string>();
  for (const c of components) {
    const lc = c.trim().toLowerCase();
    if (!lc) continue;
    compForms.add(lc);
    compForms.add(`${lc}s`);
    compForms.add(`${lc}es`);
    compForms.add(`${lc}ed`);
    compForms.add(`${lc}ing`);
  }

  const tokens = stripped.split(/[^a-z]+/).filter((t) => t.length >= 2);
  const allSubstantive = new Set<string>();
  const outsideComponents = new Set<string>();

  for (const tok of tokens) {
    if (COMPOUND_GLOSS_STOPWORDS.has(tok)) continue;
    allSubstantive.add(tok);
    if (!compForms.has(tok)) {
      outsideComponents.add(tok);
    }
  }

  return allSubstantive.size < 3 || outsideComponents.size < 2;
}
