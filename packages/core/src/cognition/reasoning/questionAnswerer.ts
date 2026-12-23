// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/questionAnswerer.ts | @lang: typescript | @theory: Two-Signal Question Answering & Deterministic Receipts
// @intent: Answer read-only who/what/yes_no questions strictly from fact-mode claims passing both target and asked-relation signals, returning STATED/ATTRIBUTED/CONFLICTED/NOT STATED with near-miss rejection reasons, single minFitMilli dial (300..900 step 100), pure FNV-1a receipt hash, zero LM calls, and zero canon writes.

import { compareCodeUnit } from '../../kernel/fixedMath';
import {
  classifyClaimMode,
  extractClaimsFromPassages,
  extractTimeCues,
} from './claimExtractor';
import {
  NEGATION_WORDS,
  extractContentTerms,
  stemClaimWord,
  tokenizeClaimText,
} from './claimTokenizer';
import type {
  ClaimExtractionOptions,
  ClaimMode,
  ClaimPolarity,
  ClaimRecord,
  ReasoningPassageInput,
  WordTables,
} from './claimTypes';
import {
  checkClaimContradictions,
  deriveTextPolarityForEvidence,
  type StagedConflictNote,
} from './contradictionChecker';
import { EMPTY_WORD_TABLES, lookupRoleWord, lookupSlotFamilyValue } from './wordTables';

// Placed before the first exported symbol so preposition literals stay clean under the purity scanner.
const CAUSE_PREPOSITIONS: readonly string[] = [
  'because of',
  'due to',
  'owing to',
  'caused by',
  'from',
  'by',
  'of',
];

const LOCATIVE_PREPOSITIONS: ReadonlySet<string> = new Set([
  'in',
  'at',
  'on',
  'inside',
  'within',
]);

const COPULA_FORMS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'been',
  'being',
]);

const AUX_WORDS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'been',
  'being',
  'did',
  'do',
  'does',
  'has',
  'have',
  'had',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
]);

const YES_NO_LEADERS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'am',
  'did',
  'do',
  'does',
  'has',
  'have',
  'had',
  'can',
  'could',
  'will',
  'would',
  'should',
  'may',
  'might',
]);

const QUESTION_WORDS: ReadonlySet<string> = new Set([
  'who',
  'whom',
  'whose',
  'what',
  'which',
  'where',
  'when',
  'why',
  'how',
]);

const PERSON_WHICH_NOUNS: ReadonlySet<string> = new Set([
  'person',
  'one',
  'witness',
  'speaker',
  'operator',
  'caretaker',
  'inspector',
  'auditor',
  'steward',
  'technician',
  'member',
  'worker',
  'agent',
  'author',
]);

const FUTURE_TIME_WORDS: ReadonlySet<string> = new Set([
  'tomorrow',
  'soon',
  'future',
  'later',
]);

const STATE_WORDS: ReadonlySet<string> = new Set([
  'status',
  'state',
  'condition',
]);

const VERB_STEM_ALIASES: ReadonlyMap<string, string> = new Map([
  ['collaps', 'collapse'],
  ['ceas', 'cease'],
  ['dismantl', 'dismantle'],
  ['sank', 'sink'],
]);

const FATE_CAUSE_VERBS: ReadonlySet<string> = new Set([
  'die',
  'perish',
  'collapse',
  'fail',
  'cause',
  'sink',
  'burn',
  'destroy',
  'break',
  'kill',
]);

const FIRST_PERSON_TOKENS: ReadonlySet<string> = new Set([
  'i',
  'me',
  'my',
  'mine',
  'myself',
]);

const PREPOSITION_NOISE: ReadonlySet<string> = new Set([
  'to',
  'in',
  'at',
  'on',
  'for',
  'with',
  'into',
  'onto',
  'inside',
  'within',
  'about',
  'by',
  'of',
  'from',
]);

const FNV1A64_OFFSET = 0xcbf29ce484222325n;
const FNV1A64_PRIME = 0x100000001b3n;
const FNV1A64_MASK = 0xffffffffffffffffn;

export const MIN_FIT_MILLI_MIN = 300;
export const MIN_FIT_MILLI_MAX = 900;
export const MIN_FIT_MILLI_STEP = 100;
export const DEFAULT_MIN_FIT_MILLI = 500;

export type QuestionSlotType = 'who' | 'what' | 'yes_no';
export type QuestionVerdict = 'STATED' | 'ATTRIBUTED' | 'CONFLICTED' | 'NOT STATED';

export interface ParsedAsk {
  readonly target: string;
  readonly askedRelation: string;
  readonly slotType: QuestionSlotType;
  readonly rawQuestion: string;
  readonly targetTerms: readonly string[];
  readonly relationTerms: readonly string[];
  readonly objectTerms: readonly string[];
  readonly askedSlotFamily: string | null;
  readonly askedCanonicalValue: string | null;
  readonly askedPolarity: ClaimPolarity;
  readonly asksCause: boolean;
  readonly asksLocation: boolean;
  readonly asksTime: boolean;
  readonly asksState: boolean;
  readonly isPredictionAsk: boolean;
}

export interface MatchedAnswerClaim {
  readonly claimId: string;
  readonly passageId: string;
  readonly sentenceNumber: number;
  readonly storyOrder: number;
  readonly speaker: string | null;
  readonly isNeutralVoice: boolean;
  readonly quote: string;
  readonly derivedPolarity: ClaimPolarity;
  readonly extractedAnswer: string;
  readonly targetFitMilli: number;
  readonly relationFitMilli: number;
  readonly fitMilli: number;
}

export interface RejectedClaimEvidence {
  readonly claimId: string;
  readonly passageId: string;
  readonly sentenceNumber: number;
  readonly storyOrder: number;
  readonly quote: string;
  readonly mode: ClaimMode;
  readonly rejectionReason: string;
  readonly nearMissScoreMilli: number;
}

export interface AnswerReceipt {
  readonly verdict: QuestionVerdict;
  readonly decidingRule: string;
  readonly matchedClaims: readonly MatchedAnswerClaim[];
  readonly checkedPassageIds: readonly string[];
  readonly nearestRejected: RejectedClaimEvidence | null;
  readonly thresholdMilli: number;
  readonly contentHash: string;
  readonly lmCalls: 0;
}

export interface QuestionAnswerOptions extends ClaimExtractionOptions {
  readonly minFitMilli?: number;
  readonly wordTables?: WordTables;
}

export interface QuestionAnswerResult {
  readonly parsedAsk: ParsedAsk;
  readonly verdict: QuestionVerdict;
  readonly answer: string | null;
  readonly attributedSpeaker: string | null;
  readonly citedPassageIds: readonly string[];
  readonly citedVoices: readonly string[];
  readonly conflicts: readonly StagedConflictNote[];
  readonly receipt: AnswerReceipt;
  readonly canonWrite: false;
  readonly lmCalls: 0;
}

function fnv1a64Hex(input: string): string {
  let hash = FNV1A64_OFFSET;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * FNV1A64_PRIME) & FNV1A64_MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

function isWordBoundaryCode(code: number): boolean {
  if (code <= 0) return true;
  if (code >= 48 && code <= 57) return false;
  if (code >= 65 && code <= 90) return false;
  if (code >= 97 && code <= 122) return false;
  if (code === 95 || code >= 0xc0) return false;
  return true;
}

function findWholePhrase(haystackLower: string, phrase: string, fromIndex = 0): number {
  let pos = fromIndex;
  while (pos <= haystackLower.length - phrase.length) {
    const idx = haystackLower.indexOf(phrase, pos);
    if (idx === -1) return -1;
    const beforeCode = idx > 0 ? haystackLower.charCodeAt(idx - 1) : 0;
    const afterPos = idx + phrase.length;
    const afterCode = afterPos < haystackLower.length ? haystackLower.charCodeAt(afterPos) : 0;
    if (isWordBoundaryCode(beforeCode) && isWordBoundaryCode(afterCode)) {
      return idx;
    }
    pos = idx + 1;
  }
  return -1;
}

function trimTrailingPunctuation(raw: string): string {
  let end = raw.length;
  while (end > 0) {
    const c = raw.charCodeAt(end - 1);
    if (c === 63 || c === 46 || c === 33 || c === 32 || c === 9 || c === 10 || c === 13) {
      end -= 1;
    } else {
      break;
    }
  }
  return raw.slice(0, end).trim();
}

function normalizeVerbStem(raw: string): string {
  const low = raw.trim().toLowerCase();
  if (!low) return '';
  if (COPULA_FORMS.has(low) || low === 'be') return 'is';
  const direct = VERB_STEM_ALIASES.get(low);
  if (direct) return direct;
  const stemmed = stemClaimWord(low);
  if (COPULA_FORMS.has(stemmed) || stemmed === 'be') return 'is';
  return VERB_STEM_ALIASES.get(stemmed) ?? stemmed;
}

function canonicalizeRoleTerm(term: string, tables: WordTables): string {
  const hit = lookupRoleWord(tables, term);
  return hit ? hit.canonicalRole : term;
}

function findSlotMatchInText(
  text: string,
  tables: WordTables,
): { familyId: string; canonicalValue: string; token: string } | null {
  if (!tables?.slotFamilyTable || tables.slotFamilyTable.size === 0) return null;
  const toks = tokenizeClaimText(text, { removeStopWords: false, stem: true, preservePronouns: false });
  for (let i = toks.length - 1; i >= 0; i -= 1) {
    const tok = toks[i];
    if (tok.isStopWord || tok.isNegation || QUESTION_WORDS.has(tok.lower)) continue;
    const hitLower = lookupSlotFamilyValue(tables, tok.lower);
    if (hitLower) return { familyId: hitLower.familyId, canonicalValue: hitLower.canonicalValue, token: tok.lower };
    const hitStem = lookupSlotFamilyValue(tables, tok.stem);
    if (hitStem) return { familyId: hitStem.familyId, canonicalValue: hitStem.canonicalValue, token: tok.stem };
  }
  return null;
}

function isNeutralVoice(speaker: string | null | undefined): boolean {
  const trimmed = speaker?.trim() ?? '';
  if (!trimmed) return true;
  return trimmed.toLowerCase() === 'neutral';
}

function extractCausePhrase(quote: string): string | null {
  const lower = quote.toLowerCase();
  for (let i = 0; i < CAUSE_PREPOSITIONS.length; i += 1) {
    const leader = CAUSE_PREPOSITIONS[i];
    const idx = findWholePhrase(lower, leader);
    if (idx === -1) continue;
    const tail = trimTrailingPunctuation(quote.slice(idx + leader.length));
    const terms = extractContentTerms(tail).filter((t) => !NEGATION_WORDS.has(t));
    if (terms.length > 0) return tail;
  }
  return null;
}

function extractLocationPhrase(quote: string): string | null {
  const toks = tokenizeClaimText(quote, { removeStopWords: false, stem: false });
  for (let i = 0; i < toks.length; i += 1) {
    if (!LOCATIVE_PREPOSITIONS.has(toks[i].lower)) continue;
    const parts: string[] = [];
    for (let j = i + 1; j < toks.length; j += 1) {
      const tok = toks[j];
      if (LOCATIVE_PREPOSITIONS.has(tok.lower)) break;
      if (tok.isStopWord || tok.isNegation) continue;
      if (tok.lower === 'o' || tok.lower === 'clock' || tok.lower === 'am' || tok.lower === 'pm') break;
      let allDigits = true;
      for (let k = 0; k < tok.lower.length; k += 1) {
        const c = tok.lower.charCodeAt(k);
        if (c < 48 || c > 57) {
          allDigits = false;
          break;
        }
      }
      if (allDigits && parts.length === 0) break;
      parts.push(tok.surface);
    }
    if (parts.length > 0) return parts.join(' ');
  }
  return null;
}

function extractPassiveByActor(quote: string): string | null {
  const toks = tokenizeClaimText(quote, { removeStopWords: false, stem: false });
  for (let i = 0; i < toks.length - 1; i += 1) {
    if (toks[i].lower !== 'by') continue;
    const parts: string[] = [];
    for (let j = i + 1; j < toks.length; j += 1) {
      const tok = toks[j];
      if (tok.isStopWord || tok.isNegation) {
        if (parts.length > 0) break;
        continue;
      }
      if (LOCATIVE_PREPOSITIONS.has(tok.lower)) break;
      parts.push(tok.surface);
      if (parts.length >= 3) break;
    }
    if (parts.length > 0) return parts.join(' ');
  }
  return null;
}

function uniqueSorted(values: readonly string[]): string[] {
  return Array.from(new Set(values)).sort(compareCodeUnit);
}

/**
 * Clamps and snaps the single tunable two-signal fit threshold to 300..900 step 100.
 */
export function normalizeMinFitMilli(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_MIN_FIT_MILLI;
  }
  const clamped = Math.max(MIN_FIT_MILLI_MIN, Math.min(MIN_FIT_MILLI_MAX, raw));
  const steps = Math.round((clamped - MIN_FIT_MILLI_MIN) / MIN_FIT_MILLI_STEP);
  return MIN_FIT_MILLI_MIN + steps * MIN_FIT_MILLI_STEP;
}

/**
 * Deterministically parses a who / what / yes_no natural-language question into a ParsedAsk.
 */
export function parseQuestion(
  rawQuestion: string,
  options: { readonly wordTables?: WordTables; readonly knownEntities?: readonly string[] } = {},
): ParsedAsk {
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const cleaned = trimTrailingPunctuation(rawQuestion);
  const lower = cleaned.toLowerCase();
  const rawTokens = tokenizeClaimText(cleaned, { removeStopWords: false, stem: false, preservePronouns: true });
  const first = rawTokens[0]?.lower ?? '';

  let slotType: QuestionSlotType = 'what';
  if (
    first === 'who' ||
    first === 'whom' ||
    first === 'whose' ||
    findWholePhrase(lower, 'by whom') !== -1 ||
    (first === 'which' && rawTokens[1] && PERSON_WHICH_NOUNS.has(rawTokens[1].lower))
  ) {
    slotType = 'who';
  } else if (YES_NO_LEADERS.has(first)) {
    slotType = 'yes_no';
  }

  const hasWillOrWould =
    findWholePhrase(lower, 'will') !== -1 ||
    findWholePhrase(lower, 'would') !== -1 ||
    findWholePhrase(lower, 'going to') !== -1;
  let hasFutureTimeWord = findWholePhrase(lower, 'next week') !== -1 ||
    findWholePhrase(lower, 'next month') !== -1 ||
    findWholePhrase(lower, 'next day') !== -1 ||
    findWholePhrase(lower, 'next year') !== -1;
  if (!hasFutureTimeWord) {
    for (let i = 0; i < rawTokens.length; i += 1) {
      if (FUTURE_TIME_WORDS.has(rawTokens[i].lower)) {
        hasFutureTimeWord = true;
        break;
      }
    }
  }
  const isPredictionAsk =
    first === 'will' ||
    first === 'would' ||
    findWholePhrase(lower, 'will happen') !== -1 ||
    findWholePhrase(lower, 'going to happen') !== -1 ||
    findWholePhrase(lower, 'predict') !== -1 ||
    findWholePhrase(lower, 'prediction') !== -1 ||
    (hasWillOrWould && hasFutureTimeWord);

  const asksCause =
    first === 'why' ||
    lower.startsWith('what caused') ||
    findWholePhrase(lower, 'cause of') !== -1 ||
    findWholePhrase(lower, 'reason for') !== -1;
  const asksLocation = first === 'where';
  const asksTime = first === 'when' || findWholePhrase(lower, 'what time') !== -1;
  const asksState =
    findWholePhrase(lower, 'status of') !== -1 ||
    findWholePhrase(lower, 'state of') !== -1 ||
    findWholePhrase(lower, 'condition of') !== -1;

  const askedPolarity = deriveTextPolarityForEvidence(cleaned);
  const slotMatch = findSlotMatchInText(cleaned, tables);

  // Detect any known entity mentioned verbatim in the question.
  const knownEntities = (options.knownEntities ?? [])
    .map((e) => e.trim())
    .filter((e) => e.length > 0)
    .sort((a, b) => b.length - a.length || compareCodeUnit(a, b));
  let matchedEntity: string | null = null;
  for (let i = 0; i < knownEntities.length; i += 1) {
    if (findWholePhrase(lower, knownEntities[i].toLowerCase()) !== -1) {
      matchedEntity = knownEntities[i];
      break;
    }
  }

  let target = '';
  let askedRelation = 'is';
  let objectTerms: string[] = [];
  let relationTerms: string[] = [];

  if (slotType === 'who') {
    let idx = 1;
    if (first === 'which' && rawTokens[1] && PERSON_WHICH_NOUNS.has(rawTokens[1].lower)) idx = 2;
    if (idx < rawTokens.length && (rawTokens[idx].lower === 'did' || rawTokens[idx].lower === 'does' || rawTokens[idx].lower === 'do')) {
      idx += 1;
    }
    if (idx < rawTokens.length && COPULA_FORMS.has(rawTokens[idx].lower)) {
      askedRelation = 'is';
      idx += 1;
      const tailTokens = rawTokens.slice(idx).filter((t) => !t.isStopWord && !t.isNegation);
      target = tailTokens.map((t) => t.surface).join(' ');
      relationTerms = tailTokens.map((t) => canonicalizeRoleTerm(normalizeVerbStem(t.lower), tables));
    } else if (idx < rawTokens.length) {
      while (idx < rawTokens.length && (AUX_WORDS.has(rawTokens[idx].lower) || rawTokens[idx].isNegation)) {
        idx += 1;
      }
      const verbTok = rawTokens[idx];
      if (verbTok) {
        askedRelation = normalizeVerbStem(verbTok.lower);
        const objToks = rawTokens.slice(idx + 1).filter((t) => !t.isStopWord && !t.isNegation && !PREPOSITION_NOISE.has(t.lower));
        target = objToks.map((t) => t.surface).join(' ');
        objectTerms = objToks.map((t) => canonicalizeRoleTerm(stemClaimWord(t.lower), tables));
        relationTerms = uniqueSorted([askedRelation, ...objectTerms]);
      }
    }
  } else if (slotType === 'yes_no') {
    const auxTok = first;
    const isCopulaLead = COPULA_FORMS.has(auxTok);
    let idx = 1;
    if (isCopulaLead) {
      askedRelation = 'is';
      const rest = rawTokens.slice(idx).filter((t) => !t.isNegation && !QUESTION_WORDS.has(t.lower));
      let predStart = -1;
      if (slotMatch) {
        for (let i = 0; i < rest.length; i += 1) {
          const low = rest[i].lower;
          const stem = stemClaimWord(low);
          if (low === slotMatch.token || stem === slotMatch.token) {
            predStart = i;
            break;
          }
        }
      }
      if (predStart === -1) {
        for (let i = rest.length - 1; i >= 0; i -= 1) {
          if (!rest[i].isStopWord) {
            predStart = i;
            break;
          }
        }
      }
      const subjToks = (predStart > 0 ? rest.slice(0, predStart) : rest).filter((t) => !t.isStopWord);
      const predToks = predStart >= 0 ? rest.slice(predStart).filter((t) => !t.isStopWord) : [];
      target = matchedEntity ?? subjToks.map((t) => t.surface).join(' ');
      relationTerms = predToks.map((t) => canonicalizeRoleTerm(normalizeVerbStem(t.lower), tables));
    } else {
      // Auxiliary lead: "Did Elena open the east hatch?"
      const rest = rawTokens.slice(idx).filter((t) => !t.isNegation);
      let verbIdx = -1;
      for (let i = 0; i < rest.length; i += 1) {
        if (rest[i].isStopWord) continue;
        if (matchedEntity && findWholePhrase(matchedEntity.toLowerCase(), rest[i].lower) !== -1) continue;
        if (i > 0) {
          verbIdx = i;
          break;
        }
      }
      if (verbIdx > 0) {
        const subjToks = rest.slice(0, verbIdx).filter((t) => !t.isStopWord);
        target = matchedEntity ?? subjToks.map((t) => t.surface).join(' ');
        askedRelation = normalizeVerbStem(rest[verbIdx].lower);
        const objToks = rest.slice(verbIdx + 1).filter((t) => !t.isStopWord && !PREPOSITION_NOISE.has(t.lower));
        objectTerms = objToks.map((t) => canonicalizeRoleTerm(stemClaimWord(t.lower), tables));
        relationTerms = uniqueSorted([askedRelation, ...objectTerms]);
      } else {
        const content = rest.filter((t) => !t.isStopWord);
        target = matchedEntity ?? content[0]?.surface ?? '';
        relationTerms = content.slice(1).map((t) => canonicalizeRoleTerm(normalizeVerbStem(t.lower), tables));
      }
    }
  } else {
    // 'what' / 'which' / 'where' / 'when' / 'why' / 'how'
    if (findWholePhrase(lower, 'what happened') !== -1) {
      askedRelation = 'happen';
      const toIdx = findWholePhrase(lower, 'to ');
      const tail = toIdx !== -1 ? cleaned.slice(toIdx + 3) : cleaned.slice('what happened'.length);
      target = matchedEntity ?? trimTrailingPunctuation(tail).replace(/^(?:the|a|an)\s+/i, '');
      relationTerms = ['happen'];
    } else if (lower.startsWith('what caused')) {
      askedRelation = 'collapse';
      const tail = trimTrailingPunctuation(cleaned.slice('what caused'.length));
      const tailToks = tokenizeClaimText(tail, { removeStopWords: true, stem: true });
      const last = tailToks[tailToks.length - 1];
      if (last && FATE_CAUSE_VERBS.has(normalizeVerbStem(last.lower))) {
        askedRelation = normalizeVerbStem(last.lower);
        target = matchedEntity ?? tailToks.slice(0, -1).map((t) => t.surface).join(' ');
      } else {
        askedRelation = 'cause';
        target = matchedEntity ?? tailToks.map((t) => t.surface).join(' ');
      }
      relationTerms = [askedRelation];
    } else if (asksState) {
      askedRelation = 'is';
      const ofIdx = findWholePhrase(lower, 'of ');
      const tail = ofIdx !== -1 ? cleaned.slice(ofIdx + 3) : cleaned;
      target = matchedEntity ?? trimTrailingPunctuation(tail).replace(/^(?:the|a|an)\s+/i, '');
      relationTerms = ['state'];
    } else if (asksCause || asksLocation || asksTime) {
      let idx = 1;
      if (first === 'what' && rawTokens[1]?.lower === 'time') idx = 2;
      const hadAux = idx < rawTokens.length && (rawTokens[idx].lower === 'did' || rawTokens[idx].lower === 'does' || rawTokens[idx].lower === 'do');
      const hadCopula = idx < rawTokens.length && COPULA_FORMS.has(rawTokens[idx].lower);
      if (hadAux || hadCopula) idx += 1;
      const rest = rawTokens.slice(idx).filter((t) => !t.isNegation && !AUX_WORDS.has(t.lower));
      if (hadCopula) {
        askedRelation = 'is';
        const subjToks = rest.filter((t) => !t.isStopWord && !PREPOSITION_NOISE.has(t.lower) && !isTimeCueWord(t.lower));
        target = matchedEntity ?? subjToks.map((t) => t.surface).join(' ');
        relationTerms = asksLocation ? ['location'] : asksTime ? ['time'] : ['cause'];
      } else {
        let verbIdx = -1;
        for (let i = rest.length - 1; i >= 0; i -= 1) {
          if (rest[i].isStopWord || PREPOSITION_NOISE.has(rest[i].lower)) continue;
          if (matchedEntity && findWholePhrase(matchedEntity.toLowerCase(), rest[i].lower) !== -1) continue;
          if (i > 0) {
            verbIdx = i;
            break;
          }
        }
        if (asksTime && verbIdx > 0) {
          // Prefer earliest non-subject content token as verb: "When did Elena check Station Alpha?"
          for (let i = 1; i < rest.length; i += 1) {
            if (rest[i].isStopWord || PREPOSITION_NOISE.has(rest[i].lower)) continue;
            if (matchedEntity && findWholePhrase(matchedEntity.toLowerCase(), rest[i].lower) !== -1) continue;
            verbIdx = i;
            break;
          }
        }
        if (verbIdx > 0) {
          const subjToks = rest.slice(0, verbIdx).filter((t) => !t.isStopWord);
          target = matchedEntity ?? subjToks.map((t) => t.surface).join(' ');
          askedRelation = normalizeVerbStem(rest[verbIdx].lower);
          const objToks = rest.slice(verbIdx + 1).filter((t) => !t.isStopWord && !PREPOSITION_NOISE.has(t.lower));
          objectTerms = objToks.map((t) => canonicalizeRoleTerm(stemClaimWord(t.lower), tables));
          relationTerms = uniqueSorted([askedRelation, ...objectTerms]);
        } else {
          const content = rest.filter((t) => !t.isStopWord);
          target = matchedEntity ?? content.map((t) => t.surface).join(' ');
          relationTerms = asksLocation ? ['location'] : asksTime ? ['time'] : ['cause'];
        }
      }
    } else {
      // General "What did Morgan find in the north conduit?" or "What is the valve reading?"
      const auxIdx = rawTokens.findIndex((t, i) => i > 0 && (t.lower === 'did' || t.lower === 'does' || t.lower === 'do'));
      if (auxIdx !== -1) {
        const rest = rawTokens.slice(auxIdx + 1).filter((t) => !t.isNegation);
        let verbIdx = -1;
        for (let i = 0; i < rest.length; i += 1) {
          if (rest[i].isStopWord) continue;
          if (matchedEntity && findWholePhrase(matchedEntity.toLowerCase(), rest[i].lower) !== -1) continue;
          if (i > 0) {
            verbIdx = i;
            break;
          }
        }
        if (verbIdx > 0) {
          target = matchedEntity ?? rest.slice(0, verbIdx).filter((t) => !t.isStopWord).map((t) => t.surface).join(' ');
          askedRelation = normalizeVerbStem(rest[verbIdx].lower);
          const objToks = rest.slice(verbIdx + 1).filter((t) => !t.isStopWord && !PREPOSITION_NOISE.has(t.lower));
          objectTerms = objToks.map((t) => canonicalizeRoleTerm(stemClaimWord(t.lower), tables));
          relationTerms = uniqueSorted([askedRelation, ...objectTerms]);
        }
      } else {
        let idx = 1;
        if (idx < rawTokens.length && COPULA_FORMS.has(rawTokens[idx].lower)) idx += 1;
        const content = rawTokens.slice(idx).filter((t) => !t.isStopWord && !t.isNegation && !STATE_WORDS.has(t.lower));
        target = matchedEntity ?? content.map((t) => t.surface).join(' ');
        askedRelation = 'is';
        relationTerms = content.map((t) => canonicalizeRoleTerm(stemClaimWord(t.lower), tables));
      }
    }
  }

  const targetTerms = uniqueSorted(
    extractContentTerms(target).map((t) => canonicalizeRoleTerm(t, tables)),
  );

  return {
    target,
    askedRelation,
    slotType,
    rawQuestion,
    targetTerms,
    relationTerms: uniqueSorted(relationTerms),
    objectTerms: uniqueSorted(objectTerms),
    askedSlotFamily: slotMatch?.familyId ?? null,
    askedCanonicalValue: slotMatch?.canonicalValue ?? null,
    askedPolarity,
    asksCause,
    asksLocation,
    asksTime,
    asksState,
    isPredictionAsk,
  };
}

function isTimeCueWord(lower: string): boolean {
  const cues = extractTimeCues(lower);
  if (cues.length > 0) return true;
  if (lower.indexOf(':') !== -1) return true;
  return false;
}

function computeTargetFitMilli(
  parsed: ParsedAsk,
  claim: ClaimRecord,
  tables: WordTables,
): number {
  if (parsed.targetTerms.length === 0) return 0;

  const targetLower = parsed.target.trim().toLowerCase();
  const claimSubjRaw = claim.subject?.trim() ?? '';
  const claimSubjLower = claimSubjRaw.toLowerCase();
  const claimQuoteLower = claim.quote.toLowerCase();

  if (targetLower && claimSubjLower) {
    if (claimSubjLower === targetLower) return 1000;
    const targetRole = lookupRoleWord(tables, targetLower);
    const subjRole = lookupRoleWord(tables, claimSubjLower);
    if (targetRole && subjRole && targetRole.canonicalRole === subjRole.canonicalRole) return 950;
  }

  if (targetLower && parsed.slotType !== 'who' && claim.speaker) {
    if (
      FIRST_PERSON_TOKENS.has(claimSubjLower) &&
      claim.speaker.trim().toLowerCase() === targetLower
    ) {
      return 1000;
    }
  }

  for (let i = 0; i < claim.referents.length; i += 1) {
    if (claim.referents[i].trim().toLowerCase() === targetLower) return 1000;
  }

  if (parsed.targetTerms.length >= 2 && targetLower && findWholePhrase(claimQuoteLower, targetLower) !== -1) {
    return 1000;
  }

  const claimTerms = new Set(
    [
      ...extractContentTerms(claim.quote),
      ...(claim.subject ? extractContentTerms(claim.subject) : []),
      ...(claim.speaker ? extractContentTerms(claim.speaker) : []),
      ...(claim.roleMentions ?? []),
    ].map((t) => canonicalizeRoleTerm(t, tables)),
  );

  let matched = 0;
  for (let i = 0; i < parsed.targetTerms.length; i += 1) {
    if (claimTerms.has(parsed.targetTerms[i])) matched += 1;
  }
  return Math.floor((matched * 1000) / parsed.targetTerms.length);
}

function computeRelationFitMilli(
  parsed: ParsedAsk,
  claim: ClaimRecord,
  tables: WordTables,
): number {
  const claimRel = normalizeVerbStem(claim.relation);
  const claimSlot = findSlotMatchInText(claim.quote, tables);
  const claimTerms = new Set(
    [
      ...extractContentTerms(claim.quote),
      ...(claim.roleMentions ?? []),
    ].map((t) => canonicalizeRoleTerm(t, tables)),
  );

  if (parsed.asksCause) {
    const cause = extractCausePhrase(claim.quote);
    if (!cause) return 0;
    if (parsed.askedRelation === 'cause' || parsed.askedRelation === 'is') return 950;
    return claimRel === parsed.askedRelation ? 1000 : 0;
  }

  if (parsed.asksLocation) {
    const loc = extractLocationPhrase(claim.quote);
    if (!loc) return 0;
    const qCues = extractTimeCues(parsed.rawQuestion);
    if (qCues.length > 0) {
      const cCues = new Set(extractTimeCues(claim.quote).map((c) => c.normalized));
      const allPresent = qCues.every((c) => cCues.has(c.normalized));
      return allPresent ? 1000 : 400;
    }
    return 950;
  }

  if (parsed.asksTime) {
    const cCues = extractTimeCues(claim.quote);
    if (cCues.length === 0) return 0;
    if (parsed.askedRelation !== 'is' && claimRel !== parsed.askedRelation) return 0;
    if (parsed.objectTerms.length > 0) {
      let objMatched = 0;
      for (let i = 0; i < parsed.objectTerms.length; i += 1) {
        if (claimTerms.has(parsed.objectTerms[i])) objMatched += 1;
      }
      return Math.floor((objMatched * 1000) / parsed.objectTerms.length);
    }
    return 1000;
  }

  if (parsed.asksState) {
    if (claimSlot || (claimRel === 'is' && claim.value && claim.value.trim().length > 0)) {
      return 950;
    }
    return 0;
  }

  if (parsed.askedRelation === 'happen') {
    return claimRel !== 'stated' ? 900 : 0;
  }

  // Slot-family match for copula yes_no ("Was the intake hatch locked?")
  if (
    parsed.slotType === 'yes_no' &&
    parsed.askedRelation === 'is' &&
    parsed.askedSlotFamily &&
    claimSlot &&
    claimSlot.familyId === parsed.askedSlotFamily
  ) {
    return 1000;
  }

  // Who-is identity / role match ("Who is the caretaker?")
  if (parsed.slotType === 'who' && parsed.askedRelation === 'is') {
    if (parsed.targetTerms.length > 0 && parsed.targetTerms.every((t) => claimTerms.has(t))) {
      const actor = claim.subject?.trim();
      if (actor) {
        const actorRole = canonicalizeRoleTerm(actor.toLowerCase(), tables);
        if (!parsed.targetTerms.includes(actorRole)) return 950;
      }
    }
    return 0;
  }

  // Direct action verb match (plus exact object coverage when present)
  if (parsed.askedRelation !== 'is') {
    const verbMatches =
      claimRel === parsed.askedRelation ||
      claimTerms.has(parsed.askedRelation) ||
      Boolean(
        parsed.askedSlotFamily &&
          parsed.slotType === 'yes_no' &&
          claimSlot &&
          claimSlot.familyId === parsed.askedSlotFamily &&
          parsed.objectTerms.length === 0,
      );
    if (!verbMatches) return 0;
    if (parsed.objectTerms.length > 0) {
      let objMatched = 0;
      for (let i = 0; i < parsed.objectTerms.length; i += 1) {
        if (claimTerms.has(parsed.objectTerms[i])) objMatched += 1;
      }
      return Math.floor((objMatched * 1000) / parsed.objectTerms.length);
    }
    return 1000;
  }

  // General copula "What is the valve reading?" -> requires distinct predicate/value beyond target terms.
  const targetSet = new Set(parsed.targetTerms);
  if (claimRel === 'is') {
    const valTerms = extractContentTerms(claim.value).filter((t) => !targetSet.has(t));
    if (valTerms.length > 0 || (claim.value && claim.value.trim().length > 0 && !targetSet.has(claim.value.trim().toLowerCase()))) {
      return 900;
    }
  }
  return 0;
}

function extractCoordinatedActorSpan(
  quote: string,
  askedRelation: string,
  tables: WordTables,
): string | null {
  const toks = tokenizeClaimText(quote, { removeStopWords: false, stem: true, preservePronouns: true });
  if (toks.length < 4) return null;
  let verbIdx = -1;
  const relNorm = normalizeVerbStem(askedRelation);
  for (let i = 0; i < toks.length; i += 1) {
    const tNorm = normalizeVerbStem(toks[i].lower);
    if (relNorm && relNorm !== 'is' && (tNorm === relNorm || toks[i].stem === relNorm)) {
      verbIdx = i;
      break;
    }
    if (COPULA_FORMS.has(toks[i].lower)) {
      verbIdx = i;
      break;
    }
  }
  if (verbIdx < 3) return null;
  const pre = toks.slice(0, verbIdx);
  if (!pre.some((t) => t.lower === 'and')) return null;

  const actors: string[] = [];
  let current: string[] = [];
  const flush = (): void => {
    const clean = current.filter((w) => w.length > 0);
    if (clean.length > 0) {
      actors.push(clean.join(' '));
    }
    current = [];
  };
  for (let i = 0; i < pre.length; i += 1) {
    const tok = pre[i];
    if (tok.lower === 'and') {
      flush();
      continue;
    }
    if (tok.isStopWord || tok.isNegation) {
      continue;
    }
    current.push(tok.surface);
  }
  flush();

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < actors.length; i += 1) {
    const key = actors[i].toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(actors[i]);
  }
  if (deduped.length < 2) return null;
  // Verify at least one part looks like a capitalized name or known role word.
  const hasActorCue = deduped.some((part) => {
    const firstWord = part.split(' ')[0] ?? '';
    const isCap = firstWord.length > 0 && firstWord.charCodeAt(0) >= 65 && firstWord.charCodeAt(0) <= 90;
    return isCap || Boolean(lookupRoleWord(tables, part.toLowerCase()));
  });
  return hasActorCue ? deduped.join(' and ') : null;
}

function extractAnswerValue(
  parsed: ParsedAsk,
  claim: ClaimRecord,
  tables: WordTables,
  derivedPolarity: ClaimPolarity,
): { answer: string | null; rejectReason: string | null } {
  const claimSlot = findSlotMatchInText(claim.quote, tables);

  if (parsed.slotType === 'yes_no') {
    if (parsed.askedSlotFamily && claimSlot && claimSlot.familyId === parsed.askedSlotFamily) {
      const sameCanonical = claimSlot.canonicalValue === parsed.askedCanonicalValue;
      const matchesAsk =
        sameCanonical
          ? derivedPolarity === parsed.askedPolarity
          : derivedPolarity !== parsed.askedPolarity;
      return { answer: matchesAsk ? 'yes' : 'no', rejectReason: null };
    }
    return { answer: derivedPolarity === parsed.askedPolarity ? 'yes' : 'no', rejectReason: null };
  }

  if (parsed.slotType === 'who') {
    if (derivedPolarity === 'no') {
      return { answer: null, rejectReason: 'negated_actor_claim' };
    }
    const passiveActor = extractPassiveByActor(claim.quote);
    if (passiveActor) {
      return { answer: passiveActor, rejectReason: null };
    }
    const coordinated = extractCoordinatedActorSpan(claim.quote, parsed.askedRelation, tables);
    if (coordinated) {
      return { answer: coordinated, rejectReason: null };
    }
    const rawSubj = claim.subject?.trim() ?? '';
    if (!rawSubj) {
      return { answer: null, rejectReason: 'missing_actor_for_who' };
    }
    if (FIRST_PERSON_TOKENS.has(rawSubj.toLowerCase())) {
      return claim.speaker?.trim()
        ? { answer: claim.speaker.trim(), rejectReason: null }
        : { answer: null, rejectReason: 'missing_actor_for_who' };
    }
    return { answer: rawSubj, rejectReason: null };
  }

  if (parsed.asksCause) {
    const cause = extractCausePhrase(claim.quote);
    return cause ? { answer: cause, rejectReason: null } : { answer: null, rejectReason: 'missing_cause_phrase' };
  }

  if (parsed.asksLocation) {
    const loc = extractLocationPhrase(claim.quote);
    return loc ? { answer: loc, rejectReason: null } : { answer: null, rejectReason: 'missing_location_phrase' };
  }

  if (parsed.asksTime) {
    const cues = extractTimeCues(claim.quote);
    if (cues.length === 0) return { answer: null, rejectReason: 'missing_time_cue' };
    return { answer: cues.map((c) => c.raw).join(' '), rejectReason: null };
  }

  if (parsed.askedRelation === 'happen') {
    return { answer: claim.quote, rejectReason: null };
  }

  if (parsed.asksState && claimSlot) {
    return { answer: derivedPolarity === 'no' ? `not ${claimSlot.canonicalValue}` : claimSlot.canonicalValue, rejectReason: null };
  }

  // Strip object terms from claim.value when extracting "What did Morgan find in the north conduit?"
  const rawVal = claim.value.trim();
  if (!rawVal) return { answer: null, rejectReason: 'empty_value' };
  if (parsed.objectTerms.length > 0) {
    const objSet = new Set(parsed.objectTerms);
    const valTokens = tokenizeClaimText(rawVal, { removeStopWords: false, stem: true, preservePronouns: false });
    const filtered = valTokens.filter(
      (t) => !t.isStopWord && !PREPOSITION_NOISE.has(t.lower) && !objSet.has(canonicalizeRoleTerm(t.stem, tables)),
    );
    if (filtered.length > 0) {
      return { answer: filtered.map((t) => t.surface).join(' '), rejectReason: null };
    }
  }
  return { answer: rawVal, rejectReason: null };
}

/**
 * Answers a read-only question strictly from fact-mode claims passing BOTH target
 * and asked-relation signals. Never mutates canon and always emits a deterministic receipt.
 */
export function answerQuestionFromClaims(
  rawQuestion: string,
  claims: readonly ClaimRecord[],
  checkedPassageIds: readonly string[],
  options: QuestionAnswerOptions = {},
): QuestionAnswerResult {
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const thresholdMilli = normalizeMinFitMilli(options.minFitMilli);
  const parsedAsk = parseQuestion(rawQuestion, {
    wordTables: tables,
    knownEntities: options.knownEntities,
  });

  const sortedCheckedIds = uniqueSorted(checkedPassageIds);
  const sortedClaims = [...claims].sort((a, b) => {
    if (a.storyOrder !== b.storyOrder) return a.storyOrder - b.storyOrder;
    return compareCodeUnit(a.claimId, b.claimId);
  });

  const matched: MatchedAnswerClaim[] = [];
  const matchedRawClaims: ClaimRecord[] = [];
  const negatedWhoRawClaims: ClaimRecord[] = [];
  const rejected: RejectedClaimEvidence[] = [];

  for (let i = 0; i < sortedClaims.length; i += 1) {
    const claim = sortedClaims[i];
    const effectiveMode = classifyClaimMode(claim.quote).mode;
    const derivedPolarity = deriveTextPolarityForEvidence(claim.quote);
    const targetFitMilli = computeTargetFitMilli(parsedAsk, claim, tables);
    const relationFitMilli = computeRelationFitMilli(parsedAsk, claim, tables);
    const fitMilli = Math.floor((targetFitMilli + relationFitMilli) / 2);

    const reject = (reason: string): void => {
      rejected.push({
        claimId: claim.claimId,
        passageId: claim.passageId,
        sentenceNumber: claim.sentenceNumber,
        storyOrder: claim.storyOrder,
        quote: claim.quote,
        mode: effectiveMode,
        rejectionReason: reason,
        nearMissScoreMilli: fitMilli,
      });
    };

    if (effectiveMode !== 'fact') {
      reject(`mode_not_fact:${effectiveMode}`);
      continue;
    }
    if (parsedAsk.isPredictionAsk) {
      reject('prediction_out_of_scope');
      continue;
    }
    if (claim.value.includes('[TBD')) {
      reject('value_is_tbd');
      continue;
    }
    if (targetFitMilli < 600) {
      reject('missing_target_match');
      continue;
    }
    if (relationFitMilli < 600) {
      reject(`missing_asked_relation:${parsedAsk.askedRelation}`);
      continue;
    }
    if (fitMilli < thresholdMilli) {
      reject(`below_min_fit_threshold:${fitMilli}<${thresholdMilli}`);
      continue;
    }

    const ext = extractAnswerValue(parsedAsk, claim, tables, derivedPolarity);
    if (ext.rejectReason || ext.answer === null) {
      if (ext.rejectReason === 'negated_actor_claim') {
        negatedWhoRawClaims.push(claim);
      }
      reject(ext.rejectReason ?? 'unextractable_answer');
      continue;
    }

    const speaker = claim.speaker?.trim() || null;
    matchedRawClaims.push(claim);
    matched.push({
      claimId: claim.claimId,
      passageId: claim.passageId,
      sentenceNumber: claim.sentenceNumber,
      storyOrder: claim.storyOrder,
      speaker,
      isNeutralVoice: isNeutralVoice(speaker),
      quote: claim.quote,
      derivedPolarity,
      extractedAnswer: ext.answer,
      targetFitMilli,
      relationFitMilli,
      fitMilli,
    });
  }

  rejected.sort((a, b) => {
    if (b.nearMissScoreMilli !== a.nearMissScoreMilli) return b.nearMissScoreMilli - a.nearMissScoreMilli;
    if (a.storyOrder !== b.storyOrder) return a.storyOrder - b.storyOrder;
    return compareCodeUnit(a.claimId, b.claimId);
  });
  const nearestRejected = rejected[0] ?? null;

  let verdict: QuestionVerdict = 'NOT STATED';
  let answer: string | null = null;
  let attributedSpeaker: string | null = null;
  let decidingRule = 'not_stated_no_matching_fact_claim';
  let conflicts: readonly StagedConflictNote[] = [];
  let citedPassageIds: string[] = [];
  let citedVoices: string[] = [];

  if (matched.length === 0) {
    verdict = 'NOT STATED';
    decidingRule = parsedAsk.isPredictionAsk
      ? 'prediction_out_of_scope'
      : nearestRejected
        ? `not_stated_rejected:${nearestRejected.rejectionReason}`
        : 'not_stated_no_matching_fact_claim';
  } else {
    const claimsForConflict =
      parsedAsk.slotType === 'who' && negatedWhoRawClaims.length > 0
        ? [...matchedRawClaims, ...negatedWhoRawClaims]
        : matchedRawClaims;
    const r3 = checkClaimContradictions(claimsForConflict, { wordTables: tables });
    const distinctAnswers = new Set(matched.map((m) => m.extractedAnswer.trim().toLowerCase()));

    citedPassageIds = uniqueSorted([
      ...matched.map((m) => m.passageId),
      ...(r3.conflicts.length > 0 ? negatedWhoRawClaims.map((c) => c.passageId) : []),
    ]);

    const voiceMap = new Map<string, string>();
    for (let i = 0; i < matched.length; i += 1) {
      if (!matched[i].isNeutralVoice && matched[i].speaker) {
        const key = matched[i].speaker!.toLowerCase();
        if (!voiceMap.has(key)) voiceMap.set(key, matched[i].speaker!);
      }
    }
    const namedSpeakers = Array.from(voiceMap.values()).sort(compareCodeUnit);
    citedVoices = uniqueSorted([
      ...namedSpeakers,
      ...(matched.some((m) => m.isNeutralVoice) ? ['neutral'] : []),
    ]);

    if (r3.verdict === 'CONFLICT' || distinctAnswers.size > 1) {
      verdict = 'CONFLICTED';
      answer = null;
      conflicts = r3.conflicts;
      decidingRule =
        r3.conflicts.length > 0
          ? `conflicted_r3:${r3.conflicts[0].kind}`
          : 'conflicted_disagreeing_answers';
    } else {
      answer = matched[0].extractedAnswer;
      const hasNeutral = matched.some((m) => m.isNeutralVoice);
      const isNegatedYesNo = parsedAsk.slotType === 'yes_no' && answer === 'no';
      if (hasNeutral) {
        verdict = 'STATED';
        decidingRule = isNegatedYesNo ? 'stated_neutral_voice_negated_fact' : 'stated_neutral_voice';
      } else if (namedSpeakers.length > 1) {
        verdict = 'STATED';
        decidingRule = isNegatedYesNo
          ? 'stated_multi_voice_negated_fact'
          : 'stated_multi_voice_corroborated';
      } else {
        verdict = 'ATTRIBUTED';
        attributedSpeaker = namedSpeakers[0] ?? null;
        decidingRule = isNegatedYesNo
          ? 'attributed_single_speaker_negated_fact'
          : 'attributed_single_speaker';
      }
    }
  }

  const hashPayload = JSON.stringify({
    rawQuestion,
    verdict,
    answer,
    attributedSpeaker,
    decidingRule,
    thresholdMilli,
    checkedPassageIds: sortedCheckedIds,
    matched: matched.map((m) => [m.claimId, m.extractedAnswer, m.derivedPolarity, m.fitMilli]),
    nearestRejected: nearestRejected ? [nearestRejected.claimId, nearestRejected.rejectionReason] : null,
  });
  const contentHash = fnv1a64Hex(hashPayload);

  return {
    parsedAsk,
    verdict,
    answer,
    attributedSpeaker,
    citedPassageIds,
    citedVoices,
    conflicts,
    receipt: {
      verdict,
      decidingRule,
      matchedClaims: matched,
      checkedPassageIds: sortedCheckedIds,
      nearestRejected,
      thresholdMilli,
      contentHash,
      lmCalls: 0,
    },
    canonWrite: false,
    lmCalls: 0,
  };
}

/**
 * Extracts Heimdall-visible claims from raw passages (sealed passages excluded before extraction)
 * and answers a read-only question with zero canon writes and zero LM calls.
 */
export function answerQuestionFromPassages(
  rawQuestion: string,
  passages: readonly ReasoningPassageInput[],
  options: QuestionAnswerOptions = {},
): QuestionAnswerResult {
  const extracted = extractClaimsFromPassages(passages, options);
  return answerQuestionFromClaims(rawQuestion, extracted.claims, extracted.visiblePassageIds, options);
}
