// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/claimExtractor.ts | @lang: typescript | @theory: Sealed-Safe Claim Extraction & Modality Classification
// @intent: Tag every stored sentence as a ClaimRecord (zero dropped sentences), apply Heimdall sealed-before-DF filtering, compute pure BigInt IDF via fxLog2Micro, classify modality strictly ("as if" => comparison), extract time cues, and route zero-referent sentences to the holding pen.

import { compareCodeUnit, floorDivBig } from '../../kernel/fixedMath';
import type { CoreWorldState } from '../../persistence/store';
import { fxLog2Micro } from '../../sim/planetary/equilibrium';
import { isCardHeimdallBoundaryRestricted } from '../taskSchema';
import {
  PROTECTED_ED_WORDS,
  detectWholeWordPolarity,
  extractContentTerms,
  tokenizeClaimText,
} from './claimTokenizer';
import type {
  ClaimExtractionOptions,
  ClaimExtractionResult,
  ClaimMode,
  ClaimRecord,
  ClaimTimeCue,
  ClaimTimeCueKind,
  CorpusTermStats,
  ReasoningPassageInput,
} from './claimTypes';
import { EMPTY_WORD_TABLES, lookupRoleWord, lookupSlotFamilyValue } from './wordTables';

const MICRO = 1_000_000n;

const ABBREVIATIONS: ReadonlySet<string> = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'st',
  'prof',
  'no',
  'inc',
  'ltd',
  'jr',
  'sr',
  'vs',
  'e.g',
  'i.e',
]);

const COMPARISON_CUES: readonly string[] = [
  'as if',
  'as though',
  'seemed like',
  'looked like',
  'felt like',
  'resembled',
];

const INTENTION_CUES: readonly string[] = [
  'never meant',
  'not mean to',
  'not meant to',
  'meaning to',
  'meant to',
  'intend to',
  'intended to',
  'intending to',
  'planning to',
  'planned to',
  'aiming to',
  'aimed to',
  'trying to',
  'tried to',
  'hoping to',
  'hoped to',
  'wanted to',
];

const EXPECTATION_CUES: readonly string[] = [
  'i expect',
  'we expect',
  'expect to',
  'expected to',
  'expecting',
  'expects',
  'i suppose',
  'i assume',
  'i presume',
  'i suspect',
  'i reckon',
  'i guess',
  'probably',
  'presumably',
  'likely to',
];

const INDIRECT_QUESTION_PREFIXES: readonly string[] = [
  'wonder if',
  'wondered if',
  'wondering if',
  'ask if',
  'asked if',
  'asking if',
  'know if',
  'knew if',
  'see if',
  'saw if',
  'tell if',
  'told if',
  'check if',
  'checked if',
];

const HYPOTHETICAL_PHRASE_CUES: readonly string[] = [
  'even if',
  'if only',
  'what if',
  'unless',
  'provided that',
  'supposing',
  'assuming',
  'in case',
  'would have',
  'could have',
  'might have',
];

const RELATIVE_TIME_WORDS: ReadonlySet<string> = new Set([
  'morning',
  'noon',
  'afternoon',
  'evening',
  'dusk',
  'dawn',
  'night',
  'midnight',
  'earlier',
  'later',
  'yesterday',
  'today',
  'tomorrow',
  'ago',
]);

const SEQUENCE_TIME_WORDS: ReadonlySet<string> = new Set([
  'still',
  'already',
  'before',
  'after',
  'until',
  'since',
  'anymore',
]);

const FREQUENCY_TIME_WORDS: ReadonlySet<string> = new Set([
  'always',
  'never',
  'again',
  'once',
  'twice',
]);

const DATE_MARKER_WORDS: ReadonlySet<string> = new Set([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]);

const SPEECH_VERBS: ReadonlySet<string> = new Set([
  'said',
  'say',
  'says',
  'asked',
  'ask',
  'replied',
  'reply',
  'answered',
  'answer',
  'whispered',
  'shouted',
  'murmured',
  'noted',
  'added',
  'wrote',
  'stated',
  'reported',
  'remarked',
  'explained',
  'claimed',
  'warned',
  'called',
]);

const COPULA_VERBS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'am',
]);

function isWordBoundaryCode(code: number): boolean {
  if (code <= 0) return true;
  if (code >= 48 && code <= 57) return false;
  if (code >= 65 && code <= 90) return false;
  if (code >= 97 && code <= 122) return false;
  if (code === 95 || code >= 0xc0) return false;
  return true;
}

function isDigitCode(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isDoubleQuoteCode(code: number): boolean {
  return code === 34 || code === 0x201c || code === 0x201d;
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

function collapseSpaces(raw: string): string {
  let out = '';
  let prevSpace = false;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    const isWs = c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 0x00a0;
    if (isWs) {
      if (!prevSpace && out.length > 0) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += raw[i];
      prevSpace = false;
    }
  }
  return prevSpace ? out.slice(0, -1) : out;
}

function endsWithAbbreviation(text: string, dotIndex: number): boolean {
  let start = dotIndex;
  while (start > 0) {
    const c = text.charCodeAt(start - 1);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 46) {
      start -= 1;
    } else {
      break;
    }
  }
  if (start === dotIndex) return false;
  const token = text.slice(start, dotIndex).toLowerCase();
  if (ABBREVIATIONS.has(token)) return true;
  // Single capital letter initial (e.g. "J. Smith")
  if (token.length === 1) {
    const chCode = text.charCodeAt(start);
    if (chCode >= 65 && chCode <= 90) return true;
  }
  return false;
}

function isDecimalPoint(text: string, dotIndex: number): boolean {
  if (dotIndex <= 0 || dotIndex + 1 >= text.length) return false;
  return isDigitCode(text.charCodeAt(dotIndex - 1)) && isDigitCode(text.charCodeAt(dotIndex + 1));
}

/**
 * Single-pass char-code sentence splitter.
 * Tracks double-quote depth, common abbreviations, decimals, and blank-line paragraph breaks.
 * Never drops any non-empty sentence.
 */
export function splitIntoSentences(text: string): string[] {
  const sentences: string[] = [];
  if (!text) return sentences;

  const len = text.length;
  let start = 0;
  let inQuotes = false;
  let i = 0;

  const emitSlice = (endIdx: number): void => {
    const trimmed = collapseSpaces(text.slice(start, endIdx));
    if (trimmed.length > 0) {
      sentences.push(trimmed);
    }
  };

  while (i < len) {
    const code = text.charCodeAt(i);

    if (isDoubleQuoteCode(code)) {
      inQuotes = !inQuotes;
      i += 1;
      continue;
    }

    // Blank-line paragraph break splits even if punctuation was omitted.
    if (code === 10 || code === 13) {
      let j = i;
      let newlines = 0;
      while (j < len) {
        const wc = text.charCodeAt(j);
        if (wc === 13) {
          newlines += 1;
          j += 1;
          if (j < len && text.charCodeAt(j) === 10) j += 1;
        } else if (wc === 10) {
          newlines += 1;
          j += 1;
        } else if (wc === 32 || wc === 9) {
          j += 1;
        } else {
          break;
        }
      }
      if (newlines >= 2) {
        emitSlice(i);
        start = j;
        inQuotes = false;
        i = j;
        continue;
      }
      i += 1;
      continue;
    }

    const isEndPunct = code === 46 || code === 33 || code === 63; // '.', '!', '?'
    if (isEndPunct) {
      if (code === 46 && (isDecimalPoint(text, i) || endsWithAbbreviation(text, i))) {
        i += 1;
        continue;
      }

      // Consume consecutive terminal punctuation (e.g. "..." or "?!").
      let end = i + 1;
      while (end < len) {
        const ec = text.charCodeAt(end);
        if (ec === 46 || ec === 33 || ec === 63) end += 1;
        else break;
      }

      // Consume closing double quote(s) attached to punctuation.
      if (end < len && isDoubleQuoteCode(text.charCodeAt(end))) {
        const nextAfterQuote = end + 1 < len ? text.charCodeAt(end + 1) : 0;
        const afterQuoteStartsNew =
          nextAfterQuote === 0 || nextAfterQuote === 10 || nextAfterQuote === 13;
        let look = end + 1;
        while (look < len && (text.charCodeAt(look) === 32 || text.charCodeAt(look) === 9)) {
          look += 1;
        }
        const firstNonWs = look < len ? text.charCodeAt(look) : 0;
        const isLowerTag = firstNonWs >= 97 && firstNonWs <= 122;
        if (isLowerTag) {
          // Keep dialogue tag with its quote (e.g. "Stop!" said Elena.)
          inQuotes = false;
          i = end + 1;
          continue;
        }
        if (afterQuoteStartsNew || firstNonWs === 0 || (firstNonWs >= 65 && firstNonWs <= 90) || isDoubleQuoteCode(firstNonWs)) {
          inQuotes = false;
          end += 1;
          emitSlice(end);
          start = end;
          i = end;
          continue;
        }
      }

      if (!inQuotes) {
        const afterCode = end < len ? text.charCodeAt(end) : 0;
        if (
          afterCode === 0 ||
          afterCode === 32 ||
          afterCode === 9 ||
          afterCode === 10 ||
          afterCode === 13
        ) {
          emitSlice(end);
          start = end;
          i = end;
          continue;
        }
      }

      i = end;
      continue;
    }

    i += 1;
  }

  emitSlice(len);
  return sentences;
}

/**
 * Heimdall sealed-boundary check reusing core downward seal inheritance.
 */
export function isPassageHeimdallSealed(
  passage: ReasoningPassageInput,
  world?: CoreWorldState | null,
): boolean {
  if (!passage) return true;
  if (passage.sealed === true) return true;
  const bState = passage.boundary?.state;
  const clearance = passage.boundary?.clearance;
  if (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'hidden' ||
    clearance === 'author-only'
  ) {
    return true;
  }
  if (world?.cards) {
    const card = world.cards.get(passage.passageId);
    if (card && isCardHeimdallBoundaryRestricted(world, card)) {
      return true;
    }
    if (passage.parentPlaceNuid) {
      const parentCard = world.cards.get(passage.parentPlaceNuid);
      if (parentCard && isCardHeimdallBoundaryRestricted(world, parentCard)) {
        return true;
      }
    }
  }
  return false;
}

export function filterVisiblePassages<T extends ReasoningPassageInput = ReasoningPassageInput>(
  passages: readonly T[],
  options: ClaimExtractionOptions = {},
): { readonly visible: T[]; readonly sealedSkippedCount: number } {
  const allowCreator =
    options.observerRole === 'creator' && options.includeSealedForCreator !== false;
  const visible: T[] = [];
  let sealedSkippedCount = 0;

  for (let i = 0; i < passages.length; i += 1) {
    const p = passages[i];
    if (!allowCreator && isPassageHeimdallSealed(p, options.world)) {
      sealedSkippedCount += 1;
      continue;
    }
    visible.push(p);
  }

  return { visible, sealedSkippedCount };
}

/**
 * Computes pure BigInt document frequency and IDF (scaled to milli) strictly on Heimdall-visible passages.
 * Reuses the hybridScorer BigInt formula (floorDivBig + fxLog2Micro + MICRO) with claimTokenizer content terms.
 */
export function computeSealedSafeTermIdfMilli(
  passages: readonly ReasoningPassageInput[],
  options: ClaimExtractionOptions = {},
): CorpusTermStats {
  const { visible, sealedSkippedCount } = filterVisiblePassages(passages, options);
  const docFreq = new Map<string, number>();

  for (let i = 0; i < visible.length; i += 1) {
    const terms = extractContentTerms(visible[i].text);
    const seenInDoc = new Set<string>();
    for (let j = 0; j < terms.length; j += 1) {
      seenInDoc.add(terms[j]);
    }
    seenInDoc.forEach((term) => {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    });
  }

  const nDocs = visible.length;
  const idfMilli = new Map<string, number>();
  if (nDocs > 0) {
    const sortedTerms = Array.from(docFreq.keys()).sort(compareCodeUnit);
    for (let i = 0; i < sortedTerms.length; i += 1) {
      const term = sortedTerms[i];
      const df = docFreq.get(term) ?? 0;
      const numMicro = BigInt((nDocs - df) * 2 + 1) * MICRO;
      const denBig = BigInt(df * 2 + 1);
      const ratioMicro = MICRO + floorDivBig(numMicro, denBig);
      const logMicro = fxLog2Micro(ratioMicro > 0n ? ratioMicro : MICRO);
      idfMilli.set(term, Math.max(0, Number(floorDivBig(logMicro, 1000n))));
    }
  }

  return {
    visiblePassageCount: nDocs,
    sealedSkippedCount,
    docFreq,
    idfMilli,
  };
}

export interface ClaimModeClassification {
  readonly mode: ClaimMode;
  readonly cue: string | null;
}

function normalizeForModeMatch(sentence: string): string {
  // Replace curly apostrophe with ASCII apostrophe and collapse spaces for stable phrase scanning.
  let out = '';
  for (let i = 0; i < sentence.length; i += 1) {
    const c = sentence.charCodeAt(i);
    out += c === 0x2019 ? "'" : sentence[i];
  }
  return collapseSpaces(out).toLowerCase();
}

function hasConditionalIfClause(lower: string): boolean {
  let pos = findWholePhrase(lower, 'if', 0);
  while (pos !== -1) {
    // Check preceding non-space text to skip "as if" (already handled) and indirect questions.
    let back = pos - 1;
    while (back >= 0 && lower.charCodeAt(back) === 32) back -= 1;

    if (back < 0) return true; // leading "If ..."
    const prevChar = lower.charCodeAt(back);
    if (prevChar === 44 || prevChar === 59 || prevChar === 58 || prevChar === 40 || isDoubleQuoteCode(prevChar)) {
      return true;
    }

    let isIndirect = false;
    for (let k = 0; k < INDIRECT_QUESTION_PREFIXES.length; k += 1) {
      const ind = INDIRECT_QUESTION_PREFIXES[k];
      const indIdx = pos + 2 - ind.length;
      if (indIdx >= 0 && lower.slice(indIdx, pos + 2) === ind) {
        const indBefore = indIdx > 0 ? lower.charCodeAt(indIdx - 1) : 0;
        if (isWordBoundaryCode(indBefore)) {
          isIndirect = true;
          break;
        }
      }
    }
    if (!isIndirect) {
      // Mid-sentence bare "if" outside indirect questions ("He leaves if it rains.")
      const prevTwo = back >= 1 ? lower.slice(back - 1, back + 1) : '';
      if (prevTwo !== 'as') {
        return true;
      }
    }

    pos = findWholePhrase(lower, 'if', pos + 2);
  }
  return false;
}

function endsWithQuestionMark(text: string): boolean {
  let i = text.length - 1;
  while (i >= 0) {
    const code = text.charCodeAt(i);
    if (
      code === 32 ||
      code === 9 ||
      code === 10 ||
      code === 13 ||
      code === 34 ||
      code === 39 ||
      code === 0x201d ||
      code === 0x2019 ||
      code === 41 ||
      code === 93
    ) {
      i -= 1;
      continue;
    }
    return code === 63; // '?'
  }
  return false;
}

/**
 * Classifies sentence modality strictly:
 * question ("?") > comparison ("as if") > intention > expectation > hypothetical > fact.
 */
export function classifyClaimMode(sentence: string): ClaimModeClassification {
  const lower = normalizeForModeMatch(sentence);
  if (!lower) return { mode: 'fact', cue: null };

  if (endsWithQuestionMark(sentence)) {
    return { mode: 'hypothetical', cue: 'question_mark' };
  }

  for (let i = 0; i < COMPARISON_CUES.length; i += 1) {
    if (findWholePhrase(lower, COMPARISON_CUES[i]) !== -1) {
      return { mode: 'comparison', cue: COMPARISON_CUES[i] };
    }
  }

  for (let i = 0; i < INTENTION_CUES.length; i += 1) {
    if (findWholePhrase(lower, INTENTION_CUES[i]) !== -1) {
      return { mode: 'intention', cue: INTENTION_CUES[i] };
    }
  }

  for (let i = 0; i < EXPECTATION_CUES.length; i += 1) {
    if (findWholePhrase(lower, EXPECTATION_CUES[i]) !== -1) {
      return { mode: 'expectation', cue: EXPECTATION_CUES[i] };
    }
  }

  for (let i = 0; i < HYPOTHETICAL_PHRASE_CUES.length; i += 1) {
    if (findWholePhrase(lower, HYPOTHETICAL_PHRASE_CUES[i]) !== -1) {
      return { mode: 'hypothetical', cue: HYPOTHETICAL_PHRASE_CUES[i] };
    }
  }

  if (hasConditionalIfClause(lower)) {
    return { mode: 'hypothetical', cue: 'if' };
  }

  return { mode: 'fact', cue: null };
}

function pushUniqueCue(cues: ClaimTimeCue[], seen: Set<string>, raw: string, kind: ClaimTimeCueKind, normalized: string): void {
  const key = `${kind}:${normalized}`;
  if (seen.has(key)) return;
  seen.add(key);
  cues.push({ raw, kind, normalized });
}

/**
 * Pure deterministic time-cue extractor (zero regex quote literals, single-pass scanning).
 */
export function extractTimeCues(sentence: string): ClaimTimeCue[] {
  const cues: ClaimTimeCue[] = [];
  if (!sentence) return cues;
  const seen = new Set<string>();
  const lower = sentence.toLowerCase();

  // Scan clock times (HH:MM) and ISO dates (YYYY-MM-DD)
  for (let i = 0; i < sentence.length; i += 1) {
    const c = sentence.charCodeAt(i);
    if (!isDigitCode(c)) continue;

    // ISO date YYYY-MM-DD
    if (
      i + 9 < sentence.length &&
      isDigitCode(sentence.charCodeAt(i + 1)) &&
      isDigitCode(sentence.charCodeAt(i + 2)) &&
      isDigitCode(sentence.charCodeAt(i + 3)) &&
      sentence.charCodeAt(i + 4) === 45 &&
      isDigitCode(sentence.charCodeAt(i + 5)) &&
      isDigitCode(sentence.charCodeAt(i + 6)) &&
      sentence.charCodeAt(i + 7) === 45 &&
      isDigitCode(sentence.charCodeAt(i + 8)) &&
      isDigitCode(sentence.charCodeAt(i + 9))
    ) {
      const before = i > 0 ? sentence.charCodeAt(i - 1) : 0;
      const after = i + 10 < sentence.length ? sentence.charCodeAt(i + 10) : 0;
      if (isWordBoundaryCode(before) && isWordBoundaryCode(after)) {
        const raw = sentence.slice(i, i + 10);
        pushUniqueCue(cues, seen, raw, 'date_marker', raw);
        i += 9;
        continue;
      }
    }

    // Clock HH:MM or H:MM
    const oneDigitColon =
      i + 3 < sentence.length &&
      sentence.charCodeAt(i + 1) === 58 &&
      isDigitCode(sentence.charCodeAt(i + 2)) &&
      isDigitCode(sentence.charCodeAt(i + 3));
    const twoDigitColon =
      i + 4 < sentence.length &&
      isDigitCode(sentence.charCodeAt(i + 1)) &&
      sentence.charCodeAt(i + 2) === 58 &&
      isDigitCode(sentence.charCodeAt(i + 3)) &&
      isDigitCode(sentence.charCodeAt(i + 4));
    if (oneDigitColon || twoDigitColon) {
      const end = oneDigitColon ? i + 4 : i + 5;
      const before = i > 0 ? sentence.charCodeAt(i - 1) : 0;
      const after = end < sentence.length ? sentence.charCodeAt(end) : 0;
      if (isWordBoundaryCode(before) && isWordBoundaryCode(after)) {
        const raw = sentence.slice(i, end);
        const norm = oneDigitColon ? `0${raw}` : raw;
        pushUniqueCue(cues, seen, raw, 'clock', norm);
        i = end - 1;
      }
    }
  }

  // Multi-word relative / sequence cues
  if (findWholePhrase(lower, 'last night') !== -1) {
    pushUniqueCue(cues, seen, 'last night', 'relative', 'last_night');
  }
  if (findWholePhrase(lower, 'next day') !== -1) {
    pushUniqueCue(cues, seen, 'next day', 'relative', 'next_day');
  }
  if (findWholePhrase(lower, 'no longer') !== -1) {
    pushUniqueCue(cues, seen, 'no longer', 'sequence', 'no_longer');
  }

  // Scan whole words for clock o'clock, relative, sequence, frequency, and date markers.
  let pos = 0;
  while (pos < sentence.length) {
    if (isWordBoundaryCode(sentence.charCodeAt(pos))) {
      pos += 1;
      continue;
    }
    const start = pos;
    while (pos < sentence.length && !isWordBoundaryCode(sentence.charCodeAt(pos))) {
      pos += 1;
    }
    const rawWord = sentence.slice(start, pos);
    const word = rawWord.toLowerCase();

    if (word === 'o' && pos + 6 < sentence.length) {
      const ap = sentence.charCodeAt(pos);
      if ((ap === 39 || ap === 0x2019) && lower.slice(pos + 1, pos + 6) === 'clock') {
        const raw = sentence.slice(start, pos + 6);
        pushUniqueCue(cues, seen, raw, 'clock', "o'clock");
        pos += 6;
        continue;
      }
    }

    if (RELATIVE_TIME_WORDS.has(word)) {
      pushUniqueCue(cues, seen, rawWord, 'relative', word);
    } else if (SEQUENCE_TIME_WORDS.has(word)) {
      pushUniqueCue(cues, seen, rawWord, 'sequence', word);
    } else if (FREQUENCY_TIME_WORDS.has(word)) {
      pushUniqueCue(cues, seen, rawWord, 'frequency', word);
    } else if (DATE_MARKER_WORDS.has(word)) {
      pushUniqueCue(cues, seen, rawWord, 'date_marker', word);
    }
  }

  return cues;
}

interface QuoteAnalysis {
  readonly isQuotedSpeech: boolean;
  readonly speechTagSpeaker: string | null;
}

const CLAUSE_LEADERS_AND_NON_PREDICATES: ReadonlySet<string> = new Set([
  'if',
  'unless',
  'whether',
  'when',
  'while',
  'although',
  'though',
  'because',
  'since',
  'until',
  'before',
  'after',
  'where',
  'whereas',
  'whenever',
  'provided',
  'supposing',
  'assuming',
  'once',
  'however',
  'therefore',
  'moreover',
  'meanwhile',
  'perhaps',
  'maybe',
  'probably',
  'possibly',
  'apparently',
  'certainly',
  'clearly',
  'actually',
  'really',
  'usually',
  'always',
  'often',
  'sometimes',
  'seldom',
  'rarely',
  'already',
  'still',
  'yet',
  'soon',
  'now',
  'later',
  'earlier',
  'first',
  'second',
  'finally',
  'suddenly',
  'quietly',
  'slowly',
  'quickly',
  'carefully',
  'who',
  'whom',
  'whose',
  'which',
  'what',
  'why',
  'how',
]);

const SUBJECT_PRONOUNS: ReadonlySet<string> = new Set([
  'he',
  'she',
  'they',
  'you',
  'it',
  'we',
  'i',
  'someone',
  'somebody',
  'anyone',
  'anybody',
  'everyone',
  'everybody',
]);

const POSSESSIVE_DETERMINERS: ReadonlySet<string> = new Set([
  'his',
  'her',
  'their',
  'your',
  'my',
  'our',
  'its',
]);

const NON_PREDICATE_PRONOUNS: ReadonlySet<string> = new Set([
  'he',
  'she',
  'they',
  'them',
  'him',
  'her',
  'his',
  'their',
  'you',
  'your',
  'yours',
  'ours',
  'its',
  'it',
]);

const LINKING_VERBS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'am',
  'became',
  'become',
  'remained',
  'remain',
  'stayed',
  'stay',
  'seemed',
  'seem',
  'appeared',
  'appear',
  'felt',
  'feel',
  'looked',
  'look',
]);

const AUX_VERBS: ReadonlySet<string> = new Set([
  'was',
  'were',
  'is',
  'are',
  'am',
  'be',
  'been',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'shall',
  'should',
  'can',
  'could',
  'may',
  'might',
  'must',
]);

const IRREGULAR_PAST_PARTICIPLES: ReadonlySet<string> = new Set([
  'broken',
  'written',
  'spoken',
  'taken',
  'given',
  'seen',
  'found',
  'left',
  'kept',
  'held',
  'gone',
  'done',
  'made',
  'built',
  'sent',
  'spent',
  'told',
  'known',
  'meant',
  'read',
  'caught',
  'bought',
  'brought',
  'fallen',
  'eaten',
  'drunk',
  'begun',
]);

function detectSpeechTagAndQuote(
  sentence: string,
  entities: readonly string[],
  tables: ClaimExtractionOptions['wordTables'],
): QuoteAnalysis {
  let firstQuote = -1;
  let lastQuote = -1;
  for (let i = 0; i < sentence.length; i += 1) {
    if (isDoubleQuoteCode(sentence.charCodeAt(i))) {
      if (firstQuote === -1) firstQuote = i;
      lastQuote = i;
    }
  }
  const hasQuote = firstQuote !== -1 && lastQuote > firstQuote;
  if (!hasQuote) {
    return { isQuotedSpeech: false, speechTagSpeaker: null };
  }

  const outside = `${sentence.slice(0, firstQuote)} ${sentence.slice(lastQuote + 1)}`.trim();
  if (!outside) {
    return { isQuotedSpeech: true, speechTagSpeaker: null };
  }

  const outLower = outside.toLowerCase();
  let hasSpeechVerb = false;
  const outTokens = tokenizeClaimText(outside, { stem: true });
  for (let i = 0; i < outTokens.length; i += 1) {
    if (SPEECH_VERBS.has(outTokens[i].lower)) {
      hasSpeechVerb = true;
      break;
    }
  }

  if (!hasSpeechVerb) {
    const beforeQuote = sentence.slice(0, firstQuote).trim();
    if (beforeQuote.endsWith(':')) {
      const candidate = beforeQuote.slice(0, -1).trim();
      if (candidate.length >= 2 && candidate.length <= 64) {
        const ch = candidate.charCodeAt(0);
        if ((ch >= 65 && ch <= 90) || ch > 127) {
          return { isQuotedSpeech: true, speechTagSpeaker: candidate };
        }
      }
    }
    return { isQuotedSpeech: true, speechTagSpeaker: null };
  }

  for (let i = 0; i < entities.length; i += 1) {
    const ent = entities[i];
    if (findWholePhrase(outLower, ent.toLowerCase()) !== -1) {
      return { isQuotedSpeech: true, speechTagSpeaker: ent };
    }
  }

  // Fallback: detect capitalized single-token speaker or role-table entry adjacent to speech verb.
  const roleTables = tables ?? EMPTY_WORD_TABLES;
  for (let i = 0; i < outTokens.length; i += 1) {
    const tok = outTokens[i];
    if (!SPEECH_VERBS.has(tok.lower)) continue;
    const prev = i > 0 ? outTokens[i - 1] : null;
    const next = i + 1 < outTokens.length ? outTokens[i + 1] : null;
    if (prev && prev.surface.length >= 2 && prev.surface.charCodeAt(0) >= 65 && prev.surface.charCodeAt(0) <= 90) {
      return { isQuotedSpeech: true, speechTagSpeaker: prev.surface };
    }
    if (next && next.surface.length >= 2 && next.surface.charCodeAt(0) >= 65 && next.surface.charCodeAt(0) <= 90) {
      return { isQuotedSpeech: true, speechTagSpeaker: next.surface };
    }
    for (let j = i + 1; j < Math.min(outTokens.length, i + 4); j += 1) {
      const roleHit = lookupRoleWord(roleTables, outTokens[j].lower) ?? lookupRoleWord(roleTables, outTokens[j].stem);
      if (roleHit) return { isQuotedSpeech: true, speechTagSpeaker: roleHit.canonicalRole };
    }
    for (let j = i - 1; j >= Math.max(0, i - 3); j -= 1) {
      const roleHit = lookupRoleWord(roleTables, outTokens[j].lower) ?? lookupRoleWord(roleTables, outTokens[j].stem);
      if (roleHit) return { isQuotedSpeech: true, speechTagSpeaker: roleHit.canonicalRole };
    }
  }

  return { isQuotedSpeech: true, speechTagSpeaker: null };
}

function collectCandidateEntities(
  passage: ReasoningPassageInput,
  options: ClaimExtractionOptions,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (name: string | null | undefined): void => {
    if (!name) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  if (options.knownEntities) {
    for (let i = 0; i < options.knownEntities.length; i += 1) {
      add(options.knownEntities[i]);
    }
  }
  if (passage.namedEntities) {
    for (let i = 0; i < passage.namedEntities.length; i += 1) {
      add(passage.namedEntities[i]);
    }
  }
  return out.sort(compareCodeUnit);
}

function extractTbdMarker(sentence: string): string | null {
  const idx = sentence.indexOf('[TBD');
  if (idx === -1) return null;
  const close = sentence.indexOf(']', idx);
  return close !== -1 ? sentence.slice(idx, close + 1) : '[TBD]';
}

function collectRoleMentions(
  sentence: string,
  tables: ClaimExtractionOptions['wordTables'],
): string[] {
  const roleTables = tables ?? EMPTY_WORD_TABLES;
  if (roleTables.roleWordTable.size === 0) return [];
  const tokens = tokenizeClaimText(sentence, { removeStopWords: true, stem: true, preservePronouns: false });
  const seen = new Set<string>();
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const hit = lookupRoleWord(roleTables, tok.lower) ?? lookupRoleWord(roleTables, tok.stem);
    if (hit) {
      seen.add(hit.canonicalRole);
    }
  }
  return Array.from(seen).sort(compareCodeUnit);
}

function findClauseTailSlice(
  sentence: string,
  tokens: ReadonlyArray<{ readonly surface: string }>,
  predicateIndex: number,
): string {
  if (predicateIndex < 0 || predicateIndex >= tokens.length) return '';
  let cursor = 0;
  const sentLower = sentence.toLowerCase();
  for (let i = 0; i <= predicateIndex; i += 1) {
    const surf = tokens[i].surface.toLowerCase();
    const at = sentLower.indexOf(surf, cursor);
    if (at !== -1) {
      cursor = at + surf.length;
    }
  }
  let inQuotes = false;
  let end = sentence.length;
  for (let i = cursor; i < sentence.length; i += 1) {
    const c = sentence.charCodeAt(i);
    if (isDoubleQuoteCode(c)) {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (c === 44 || c === 59)) {
      // Stop value extraction at clause-boundary comma or semicolon.
      end = i;
      break;
    }
  }
  return sentence.slice(cursor, end);
}

function extractTripleFields(
  sentence: string,
  referents: readonly string[],
  speaker: string | null,
  hasFirstPerson: boolean,
  options: ClaimExtractionOptions,
): { subject: string | null; relation: string; value: string; slotFamily: string | null } {
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const allTokens = tokenizeClaimText(sentence, { removeStopWords: false, stem: true, preservePronouns: true });

  // Skip leading subordinators, conjuncts, adverbs, and interrogatives (e.g. "If" in "If the lamp is lit...")
  let clauseStartIdx = 0;
  while (
    clauseStartIdx < allTokens.length &&
    CLAUSE_LEADERS_AND_NON_PREDICATES.has(allTokens[clauseStartIdx].lower) &&
    !allTokens[clauseStartIdx].isFirstPerson
  ) {
    clauseStartIdx += 1;
  }

  let slotFamily: string | null = null;
  let slotValue: string | null = null;
  for (let i = allTokens.length - 1; i >= 0; i -= 1) {
    const tok = allTokens[i];
    if (tok.isStopWord || tok.isNegation) continue;
    const match = lookupSlotFamilyValue(tables, tok.lower) ?? lookupSlotFamilyValue(tables, tok.stem);
    if (match) {
      slotFamily = match.familyId;
      slotValue = match.canonicalValue;
      break;
    }
  }

  // Known referent candidate for skipping subject words during predicate search.
  let referentSubject: string | null = null;
  if (referents.length > 0) {
    const sentLower = sentence.toLowerCase();
    let bestPos = sentence.length + 1;
    for (let i = 0; i < referents.length; i += 1) {
      const ref = referents[i];
      const pos = findWholePhrase(sentLower, ref.toLowerCase());
      if (pos !== -1 && pos < bestPos) {
        bestPos = pos;
        referentSubject = ref;
      }
    }
    if (!referentSubject) referentSubject = referents[0];
  }

  // Pass 1: find linking/copula verbs (preferring active -ing / non-slot participle main verb) or inflected action verbs.
  let relation = 'stated';
  let predicateIndex = -1;
  let seenSubjectPosToken = false;

  for (let i = clauseStartIdx; i < allTokens.length; i += 1) {
    const tok = allTokens[i];
    if (tok.isNegation) continue;
    if (tok.isFirstPerson || SUBJECT_PRONOUNS.has(tok.lower)) {
      seenSubjectPosToken = true;
      continue;
    }
    if (POSSESSIVE_DETERMINERS.has(tok.lower) || NON_PREDICATE_PRONOUNS.has(tok.lower)) {
      continue;
    }
    if (CLAUSE_LEADERS_AND_NON_PREDICATES.has(tok.lower)) {
      continue;
    }

    if (LINKING_VERBS.has(tok.lower)) {
      // Check ahead (skipping negation/adverbs) for a progressive or passive 'by' main verb.
      let mainVerbIdx = -1;
      for (let j = i + 1; j < Math.min(allTokens.length, i + 4); j += 1) {
        const nextTok = allTokens[j];
        if (nextTok.isNegation || CLAUSE_LEADERS_AND_NON_PREDICATES.has(nextTok.lower)) continue;
        const isProgressive =
          nextTok.lower.endsWith('ing') &&
          nextTok.lower.length > 4 &&
          !lookupSlotFamilyValue(tables, nextTok.lower) &&
          !lookupSlotFamilyValue(tables, nextTok.stem);
        const isIrregParticiple = IRREGULAR_PAST_PARTICIPLES.has(nextTok.lower);
        const isNonSlotEd =
          nextTok.lower.endsWith('ed') &&
          nextTok.lower.length > 4 &&
          !lookupSlotFamilyValue(tables, nextTok.lower) &&
          !lookupSlotFamilyValue(tables, nextTok.stem);
        const isPassiveWithBy =
          (isIrregParticiple || isNonSlotEd) &&
          !PROTECTED_ED_WORDS.has(nextTok.lower) &&
          j + 1 < allTokens.length &&
          allTokens[j + 1].lower === 'by';
        if (COPULA_VERBS.has(tok.lower) && (isProgressive || isPassiveWithBy)) {
          mainVerbIdx = j;
        }
        break;
      }
      if (mainVerbIdx !== -1) {
        predicateIndex = mainVerbIdx;
        relation = allTokens[mainVerbIdx].stem;
      } else {
        predicateIndex = i;
        relation = COPULA_VERBS.has(tok.lower) ? 'is' : tok.stem;
      }
      break;
    }

    if (AUX_VERBS.has(tok.lower)) {
      for (let j = i + 1; j < Math.min(allTokens.length, i + 4); j += 1) {
        const nextTok = allTokens[j];
        if (nextTok.isNegation || CLAUSE_LEADERS_AND_NON_PREDICATES.has(nextTok.lower)) continue;
        if (!nextTok.isStopWord && nextTok.stem.length >= 2) {
          predicateIndex = j;
          relation = nextTok.stem;
          break;
        }
      }
      if (predicateIndex !== -1) break;
      continue;
    }

    if (tok.isStopWord) continue;
    if (referentSubject && findWholePhrase(referentSubject.toLowerCase(), tok.lower) !== -1) {
      seenSubjectPosToken = true;
      continue;
    }

    const looksLikeVerb =
      (tok.lower.endsWith('ed') && tok.lower.length > 4) ||
      (tok.lower.endsWith('ing') && tok.lower.length > 4) ||
      (tok.stem !== tok.lower && !lookupRoleWord(tables, tok.lower));
    if (seenSubjectPosToken && looksLikeVerb && tok.stem.length >= 2) {
      predicateIndex = i;
      relation = tok.stem;
      break;
    }

    seenSubjectPosToken = true;
  }

  // Pass 2 fallback: skip leading subject noun phrase and take the next non-stop, non-leader content token.
  if (predicateIndex === -1) {
    let skippedSubject = false;
    for (let i = clauseStartIdx; i < allTokens.length; i += 1) {
      const tok = allTokens[i];
      if (tok.isNegation) continue;
      if (tok.isFirstPerson || SUBJECT_PRONOUNS.has(tok.lower)) {
        skippedSubject = true;
        continue;
      }
      if (POSSESSIVE_DETERMINERS.has(tok.lower) || NON_PREDICATE_PRONOUNS.has(tok.lower)) {
        continue;
      }
      if (tok.isStopWord) continue;
      if (CLAUSE_LEADERS_AND_NON_PREDICATES.has(tok.lower)) continue;
      if (referentSubject && findWholePhrase(referentSubject.toLowerCase(), tok.lower) !== -1) {
        skippedSubject = true;
        continue;
      }
      if (!skippedSubject) {
        skippedSubject = true;
        continue;
      }
      if (tok.stem.length >= 2) {
        predicateIndex = i;
        relation = tok.stem;
        break;
      }
    }
  }

  // Resolve subject: prefer matched known referent, else roleWordTable match or pre-predicate span.
  let subject: string | null = referentSubject;
  if (!subject) {
    const preLimit = predicateIndex >= 0 ? predicateIndex : allTokens.length;
    const preTokens: typeof allTokens = [];
    for (let i = clauseStartIdx; i < preLimit; i += 1) {
      const tok = allTokens[i];
      if (
        tok.isNegation ||
        tok.isStopWord ||
        COPULA_VERBS.has(tok.lower) ||
        AUX_VERBS.has(tok.lower) ||
        POSSESSIVE_DETERMINERS.has(tok.lower) ||
        CLAUSE_LEADERS_AND_NON_PREDICATES.has(tok.lower)
      ) {
        continue;
      }
      if (tok.isFirstPerson) continue;
      preTokens.push(tok);
    }

    let roleSubject: string | null = null;
    for (let i = 0; i < preTokens.length; i += 1) {
      const roleHit =
        lookupRoleWord(tables, preTokens[i].lower) ?? lookupRoleWord(tables, preTokens[i].stem);
      if (roleHit) {
        roleSubject = roleHit.canonicalRole;
        break;
      }
    }

    if (roleSubject) {
      subject = roleSubject;
    } else if (preTokens.length === 1 && SUBJECT_PRONOUNS.has(preTokens[0].lower)) {
      subject = preTokens[0].lower;
    } else if (preTokens.length > 0) {
      const allCapitalized = preTokens.every(
        (t) => t.surface.length > 0 && t.surface.charCodeAt(0) >= 65 && t.surface.charCodeAt(0) <= 90,
      );
      subject = allCapitalized
        ? preTokens.map((t) => t.surface).join(' ')
        : preTokens.map((t) => t.lower).join(' ');
    } else if (hasFirstPerson) {
      subject = speaker ?? 'I';
    }
  }

  const tbdMarker = extractTbdMarker(sentence);
  let value: string;
  if (tbdMarker) {
    value = tbdMarker;
  } else if (slotValue) {
    value = slotValue;
  } else {
    const tailSlice = findClauseTailSlice(sentence, allTokens, predicateIndex);
    const tailTokens = tailSlice
      ? tokenizeClaimText(tailSlice, { removeStopWords: true, stem: true, preservePronouns: true })
      : [];
    const tailParts: string[] = [];
    for (let i = 0; i < tailTokens.length; i += 1) {
      const tok = tailTokens[i];
      if (tok.isNegation || tok.isStopWord) continue;
      tailParts.push(tok.stem);
      if (tailParts.length >= 6) break;
    }
    value = tailParts.length > 0 ? tailParts.join(' ') : collapseSpaces(sentence);
  }

  return { subject, relation, value, slotFamily };
}

/**
 * Extracts deterministic ClaimRecords for every non-empty sentence across Heimdall-visible passages.
 * Zero sentences are ever dropped for negation, conditionals, comparisons, or missing named cards.
 */
export function extractClaimsFromPassages(
  passages: readonly ReasoningPassageInput[],
  options: ClaimExtractionOptions = {},
): ClaimExtractionResult {
  const { visible, sealedSkippedCount } = filterVisiblePassages(passages, options);
  const termStats = computeSealedSafeTermIdfMilli(passages, options);

  const claims: ClaimRecord[] = [];
  const holdingPenClaims: ClaimRecord[] = [];
  const visiblePassageIds: string[] = [];
  let runningOrder = 0;

  for (let pIdx = 0; pIdx < visible.length; pIdx += 1) {
    const passage = visible[pIdx];
    visiblePassageIds.push(passage.passageId);

    const candidateEntities = collectCandidateEntities(passage, options);
    const sentences = splitIntoSentences(passage.text);
    const baseOrder =
      typeof passage.storyOrderBase === 'number' && Number.isFinite(passage.storyOrderBase)
        ? Math.trunc(passage.storyOrderBase)
        : runningOrder;

    const frameSpeaker = passage.speaker ?? options.boundNarratorName ?? options.defaultSpeaker ?? null;

    for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
      const sentence = sentences[sIdx];
      const sentenceNumber = sIdx + 1;
      const storyOrder = baseOrder + sIdx;
      runningOrder = Math.max(runningOrder + 1, storyOrder + 1);

      const sentenceLower = sentence.toLowerCase();
      const { polarity, negationTokens } = detectWholeWordPolarity(sentence);
      const { mode, cue: modeCue } = classifyClaimMode(sentence);
      const timeCues = extractTimeCues(sentence);
      const contentTokens = extractContentTerms(sentence);
      const rawTokens = tokenizeClaimText(sentence, { stem: false });
      const roleMentions = collectRoleMentions(sentence, options.wordTables);

      let hasFirstPerson = false;
      for (let t = 0; t < rawTokens.length; t += 1) {
        if (rawTokens[t].isFirstPerson) {
          hasFirstPerson = true;
          break;
        }
      }

      const quoteInfo = detectSpeechTagAndQuote(sentence, candidateEntities, options.wordTables);
      const effectiveSpeaker = quoteInfo.isQuotedSpeech
        ? (quoteInfo.speechTagSpeaker ?? frameSpeaker)
        : frameSpeaker;

      const referentSet = new Set<string>();
      for (let e = 0; e < candidateEntities.length; e += 1) {
        const ent = candidateEntities[e];
        if (findWholePhrase(sentenceLower, ent.toLowerCase()) !== -1) {
          referentSet.add(ent);
        }
      }
      if (hasFirstPerson && options.boundNarratorName && !quoteInfo.isQuotedSpeech) {
        referentSet.add(options.boundNarratorName.trim());
      } else if (hasFirstPerson && quoteInfo.isQuotedSpeech && quoteInfo.speechTagSpeaker) {
        referentSet.add(quoteInfo.speechTagSpeaker.trim());
      }
      if (passage.passageEntityName && passage.passageEntityName.trim()) {
        referentSet.add(passage.passageEntityName.trim());
      }
      const referents = Array.from(referentSet).sort(compareCodeUnit);
      const holdingPen = referents.length === 0;

      const triple = extractTripleFields(sentence, referents, effectiveSpeaker, hasFirstPerson, options);

      const record: ClaimRecord = {
        claimId: `${passage.passageId}#s${sentenceNumber}`,
        passageId: passage.passageId,
        sentenceNumber,
        storyOrder,
        speaker: effectiveSpeaker,
        subject: triple.subject,
        relation: triple.relation,
        value: triple.value,
        polarity,
        mode,
        timeCues,
        quote: sentence,
        referents,
        holdingPen,
        isQuotedSpeech: quoteInfo.isQuotedSpeech,
        negationTokens,
        modeCue,
        contentTokens,
        slotFamily: triple.slotFamily,
        roleMentions,
      };

      claims.push(record);
      if (holdingPen) {
        holdingPenClaims.push(record);
      }
    }
  }

  return {
    claims,
    holdingPenClaims,
    visiblePassageIds,
    sealedSkippedCount,
    termStats,
  };
}

/**
 * Convenience helper for extracting ClaimRecords out of a single passage.
 */
export function extractClaimsFromPassage(
  passage: ReasoningPassageInput,
  options: ClaimExtractionOptions = {},
): readonly ClaimRecord[] {
  return extractClaimsFromPassages([passage], options).claims;
}
