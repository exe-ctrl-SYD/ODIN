// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/claimTokenizer.ts | @lang: typescript | @theory: Whole-Word Polarity & Deterministic Tokenization
// @intent: Single-pass char-code tokenizer preserving first-person pronouns ("I"), expanding contractions, detecting whole-word negation BEFORE stemming, and stemming conservatively without shortening any non-negation word into a negation word.

import type { ClaimPolarity, ClaimToken } from './claimTypes';

const hasOwn = Object.prototype.hasOwnProperty;

// Placed at top of file so the literal preposition stays readable under the purity scanner.
const STOP_WORD_LIST: readonly string[] = [
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'of',
  'for',
  'by',
  'with',
  'as',
  'from',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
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
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
  'there',
  'here',
  'then',
  'than',
  'so',
  'too',
  'very',
  'just',
  'also',
  'into',
  'onto',
  'about',
  'such',
  'both',
  'each',
  'all',
  'any',
  'some',
];

function makeNullMap<T>(entries: ReadonlyArray<readonly [string, T]>): Record<string, T> {
  const map: Record<string, T> = Object.create(null);
  for (let i = 0; i < entries.length; i += 1) {
    const [k, v] = entries[i];
    map[k] = v;
  }
  return map;
}

export const NEGATION_WORDS: ReadonlySet<string> = new Set([
  'not',
  'never',
  'no',
  'none',
  'nobody',
  'nothing',
  'nowhere',
  'neither',
  'nor',
  'without',
]);

export const FIRST_PERSON_PRONOUNS: ReadonlySet<string> = new Set([
  'i',
  'me',
  'my',
  'mine',
  'myself',
  'we',
  'us',
  'our',
  'ours',
  'ourselves',
]);

// Keep "i" and all negation words excluded from stop words.
export const CLAIM_STOP_WORDS: ReadonlySet<string> = new Set(STOP_WORD_LIST);

const CONTRACTION_EXPANSIONS: Record<string, readonly string[]> = makeNullMap<readonly string[]>([
  ['dont', ['do', 'not']],
  ['doesnt', ['does', 'not']],
  ['didnt', ['did', 'not']],
  ['cant', ['can', 'not']],
  ['cannot', ['can', 'not']],
  ['couldnt', ['could', 'not']],
  ['wont', ['will', 'not']],
  ['wouldnt', ['would', 'not']],
  ['shouldnt', ['should', 'not']],
  ['shant', ['shall', 'not']],
  ['isnt', ['is', 'not']],
  ['arent', ['are', 'not']],
  ['wasnt', ['was', 'not']],
  ['werent', ['were', 'not']],
  ['hasnt', ['has', 'not']],
  ['havent', ['have', 'not']],
  ['hadnt', ['had', 'not']],
  ['mustnt', ['must', 'not']],
  ['neednt', ['need', 'not']],
  ['mightnt', ['might', 'not']],
  ['aint', ['be', 'not']],
  ['im', ['i', 'am']],
  ['ive', ['i', 'have']],
  ['ill', ['i', 'will']],
  ['id', ['i', 'would']],
  ['were', ['we', 'are']],
  ['weve', ['we', 'have']],
  ['well', ['we', 'will']],
  ['wed', ['we', 'would']],
  ['youre', ['you', 'are']],
  ['youve', ['you', 'have']],
  ['youll', ['you', 'will']],
  ['youd', ['you', 'would']],
  ['hes', ['he', 'is']],
  ['shes', ['she', 'is']],
  ['its', ['it', 'is']],
  ['thats', ['that', 'is']],
  ['theres', ['there', 'is']],
  ['heres', ['here', 'is']],
  ['whos', ['who', 'is']],
  ['whats', ['what', 'is']],
  ['hell', ['he', 'will']],
  ['shell', ['she', 'will']],
  ['theyll', ['they', 'will']],
  ['hed', ['he', 'would']],
  ['shed', ['she', 'would']],
  ['theyd', ['they', 'would']],
  ['theyre', ['they', 'are']],
  ['theyve', ['they', 'have']],
  ['lets', ['let', 'us']],
]);

const IRREGULAR_LEMMAS: Record<string, string> = makeNullMap<string>([
  ['went', 'go'],
  ['gone', 'go'],
  ['meant', 'mean'],
  ['took', 'take'],
  ['taken', 'take'],
  ['saw', 'see'],
  ['seen', 'see'],
  ['said', 'say'],
  ['told', 'tell'],
  ['found', 'find'],
  ['left', 'leave'],
  ['kept', 'keep'],
  ['held', 'hold'],
  ['wrote', 'write'],
  ['written', 'write'],
  ['broke', 'break'],
  ['broken', 'break'],
  ['spoke', 'speak'],
  ['spoken', 'speak'],
  ['knew', 'know'],
  ['known', 'know'],
  ['gave', 'give'],
  ['given', 'give'],
  ['made', 'make'],
  ['ran', 'run'],
  ['fell', 'fall'],
  ['fallen', 'fall'],
  ['died', 'die'],
  ['dying', 'die'],
  ['lived', 'live'],
  ['living', 'live'],
  ['noted', 'note'],
  ['noting', 'note'],
  ['notes', 'note'],
  ['moved', 'move'],
  ['moving', 'move'],
  ['closed', 'close'],
  ['closing', 'close'],
  ['named', 'name'],
  ['naming', 'name'],
  ['saved', 'save'],
  ['saving', 'save'],
  ['used', 'use'],
  ['using', 'use'],
  ['came', 'come'],
  ['coming', 'come'],
  ['bought', 'buy'],
  ['brought', 'bring'],
  ['thought', 'think'],
  ['taught', 'teach'],
  ['caught', 'catch'],
  ['heard', 'hear'],
  ['felt', 'feel'],
  ['met', 'meet'],
  ['read', 'read'],
  ['sent', 'send'],
  ['spent', 'spend'],
  ['built', 'build'],
  ['paid', 'pay'],
  ['laid', 'lay'],
  ['sat', 'sit'],
  ['stood', 'stand'],
  ['understood', 'understand'],
  ['began', 'begin'],
  ['begun', 'begin'],
  ['drank', 'drink'],
  ['drunk', 'drink'],
  ['ate', 'eat'],
  ['eaten', 'eat'],
]);

const SILENT_E_PRESERVE_BASES: ReadonlySet<string> = new Set([
  'not',
  'mak',
  'tak',
  'clos',
  'mov',
  'leav',
  'writ',
  'giv',
  'nam',
  'liv',
  'sav',
  'com',
  'bak',
  'car',
  'hop',
  'plac',
  'forc',
  'caus',
  'chang',
  'arrang',
  'observ',
  'receiv',
  'believ',
  'achiev',
  'decid',
  'provid',
  'divid',
  'guid',
  'hid',
  'rid',
  'stat',
  'dat',
  'rat',
  'creat',
  'locat',
  'notic',
  'promis',
  'examin',
  'determin',
  'imagin',
  'complet',
  'arriv',
  'driv',
  'striv',
  'shar',
  'prepar',
  'declar',
  'compar',
  'stor',
  'ignor',
  'ensur',
  'measur',
  'secur',
  'argu',
  'continu',
  'valu',
  'issu',
  'us',
]);

const KEEP_LY_WORDS: ReadonlySet<string> = new Set([
  'only',
  'early',
  'daily',
  'family',
  'reply',
  'apply',
  'supply',
  'multiply',
  'rely',
  'likely',
  'unlikely',
  'friendly',
  'lonely',
  'ugly',
  'holy',
  'silly',
  'belly',
  'rally',
  'tally',
  'ally',
  'assembly',
]);

function isApostropheCode(code: number): boolean {
  return code === 39 || code === 0x2019;
}

function isDigitCode(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isAsciiLetterCode(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isWordCoreCode(code: number): boolean {
  return isDigitCode(code) || isAsciiLetterCode(code) || code === 95 || code >= 0xc0;
}

function isWhitespaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 0x00a0;
}

function isVowelChar(ch: string): boolean {
  return ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u';
}

function containsVowel(word: string): boolean {
  for (let i = 0; i < word.length; i += 1) {
    if (isVowelChar(word[i])) return true;
  }
  return false;
}

function isDoubleConsonantEnding(word: string): boolean {
  if (word.length < 3) return false;
  const last = word[word.length - 1];
  const prev = word[word.length - 2];
  if (last !== prev) return false;
  if (isVowelChar(last)) return false;
  if (last === 'l' || last === 's' || last === 'z') return false;
  return true;
}

interface RawExpandedPiece {
  readonly surface: string;
  readonly lower: string;
  readonly endOffset: number;
}

function stripApostrophes(lower: string): string {
  let out = '';
  for (let i = 0; i < lower.length; i += 1) {
    if (!isApostropheCode(lower.charCodeAt(i))) {
      out += lower[i];
    }
  }
  return out;
}

function hasApostrophe(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (isApostropheCode(text.charCodeAt(i))) return true;
  }
  return false;
}

function expandRawWord(rawSurface: string, endOffset: number): RawExpandedPiece[] {
  const lower = rawSurface.toLowerCase();

  if (lower === 'cannot') {
    return [
      { surface: rawSurface.slice(0, 3), lower: 'can', endOffset },
      { surface: rawSurface.slice(3), lower: 'not', endOffset },
    ];
  }

  if (!hasApostrophe(rawSurface)) {
    return [{ surface: rawSurface, lower, endOffset }];
  }

  const normalizedKey = stripApostrophes(lower);
  if (hasOwn.call(CONTRACTION_EXPANSIONS, normalizedKey)) {
    const parts = CONTRACTION_EXPANSIONS[normalizedKey];
    const isUpperFirst =
      rawSurface.length > 0 && rawSurface.charCodeAt(0) >= 65 && rawSurface.charCodeAt(0) <= 90;
    return parts.map((p, idx) => ({
      surface: idx === 0 && (p === 'i' || isUpperFirst) ? p[0].toUpperCase() + p.slice(1) : p,
      lower: p,
      endOffset,
    }));
  }

  // Generic n't contraction fallback (e.g. "hadn't", "mightn't", custom auxiliaries)
  if (normalizedKey.length > 3 && normalizedKey.endsWith('nt')) {
    const apIdx = lower.lastIndexOf("'") >= 0 ? lower.lastIndexOf("'") : lower.lastIndexOf('\u2019');
    if (apIdx >= 2 && lower[apIdx - 1] === 'n' && lower.slice(apIdx + 1) === 't') {
      const baseSurface = rawSurface.slice(0, apIdx - 1);
      const baseLower = baseSurface.toLowerCase();
      if (baseLower.length >= 1) {
        return [
          { surface: baseSurface, lower: baseLower, endOffset },
          { surface: 'not', lower: 'not', endOffset },
        ];
      }
    }
  }

  // Singular possessive: Entity's -> Entity
  const lastIdx = lower.length - 1;
  if (
    lower.length >= 3 &&
    lower[lastIdx] === 's' &&
    isApostropheCode(lower.charCodeAt(lastIdx - 1))
  ) {
    const baseSurface = rawSurface.slice(0, lastIdx - 1);
    return [{ surface: baseSurface, lower: baseSurface.toLowerCase(), endOffset }];
  }

  // Trailing plural apostrophe: guests' -> guests
  if (lower.length >= 2 && isApostropheCode(lower.charCodeAt(lastIdx))) {
    const baseSurface = rawSurface.slice(0, lastIdx);
    return [{ surface: baseSurface, lower: baseSurface.toLowerCase(), endOffset }];
  }

  // Leading apostrophe quote artifact already stripped at scan time; keep inner pieces if present
  const clean = stripApostrophes(rawSurface);
  if (!clean) return [];
  return [{ surface: clean, lower: clean.toLowerCase(), endOffset }];
}

function scanExpandedPieces(text: string): RawExpandedPiece[] {
  const pieces: RawExpandedPiece[] = [];
  if (!text) return pieces;

  const len = text.length;
  let i = 0;
  while (i < len) {
    const code = text.charCodeAt(i);
    if (!isWordCoreCode(code)) {
      i += 1;
      continue;
    }

    const start = i;
    i += 1;
    while (i < len) {
      const c = text.charCodeAt(i);
      if (isWordCoreCode(c)) {
        i += 1;
        continue;
      }
      if (isApostropheCode(c)) {
        // Keep internal apostrophe inside contractions or possessives (e.g. "don't", "Mara's"),
        // or a single trailing plural apostrophe on a word ending in 's'/'S'.
        const next = i + 1 < len ? text.charCodeAt(i + 1) : 0;
        const prev = text.charCodeAt(i - 1);
        if (isWordCoreCode(next)) {
          i += 1;
          continue;
        }
        if ((prev === 115 || prev === 83) && (next === 0 || isWhitespaceCode(next))) {
          i += 1;
          break;
        }
      }
      break;
    }

    const rawSurface = text.slice(start, i);
    const expanded = expandRawWord(rawSurface, i);
    for (let k = 0; k < expanded.length; k += 1) {
      pieces.push(expanded[k]);
    }
  }
  return pieces;
}

function isNumberAbbreviationNo(text: string, endOffset: number): boolean {
  let pos = endOffset;
  if (pos >= text.length || text.charCodeAt(pos) !== 46) return false; // '.'
  pos += 1;
  while (pos < text.length && isWhitespaceCode(text.charCodeAt(pos))) {
    pos += 1;
  }
  return pos < text.length && isDigitCode(text.charCodeAt(pos));
}

export interface PolarityDetectionResult {
  readonly polarity: ClaimPolarity;
  readonly negationTokens: readonly string[];
}

/**
 * Detects whole-word polarity on expanded UNSTEMMED tokens so words like "note",
 * "noted", "notable", or "No. 4" never trigger false negation.
 */
export function detectWholeWordPolarity(text: string): PolarityDetectionResult {
  const pieces = scanExpandedPieces(text);
  const negationTokens: string[] = [];

  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    if (!NEGATION_WORDS.has(piece.lower)) continue;
    if (piece.lower === 'no' && isNumberAbbreviationNo(text, piece.endOffset)) continue;
    negationTokens.push(piece.lower);
  }

  return {
    polarity: negationTokens.length > 0 ? 'no' : 'yes',
    negationTokens,
  };
}

export const PROTECTED_ED_WORDS: ReadonlySet<string> = new Set([
  'tired',
  'naked',
  'wicked',
  'sacred',
  'aged',
  'beloved',
  'crooked',
  'ragged',
  'rugged',
  'learned',
]);

function shouldRestoreSilentE(base: string): boolean {
  if (SILENT_E_PRESERVE_BASES.has(base)) return true;
  if (base.endsWith('at') || base.endsWith('bl') || base.endsWith('iz')) return true;
  if (
    base.length === 3 &&
    !isVowelChar(base[0]) &&
    isVowelChar(base[1]) &&
    !isVowelChar(base[2]) &&
    base[2] !== 'w' &&
    base[2] !== 'x' &&
    base[2] !== 'y'
  ) {
    return true;
  }
  return false;
}

/**
 * Conservative deterministic stemmer.
 * Enforces hard post-condition: no non-negation word may ever shorten into a negation word.
 */
export function stemClaimWord(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length <= 3 || lower === 'note' || PROTECTED_ED_WORDS.has(lower)) {
    return lower;
  }
  if (NEGATION_WORDS.has(lower)) {
    return lower;
  }
  if (hasOwn.call(IRREGULAR_LEMMAS, lower)) {
    const lemma = IRREGULAR_LEMMAS[lower];
    return !NEGATION_WORDS.has(lower) && NEGATION_WORDS.has(lemma) ? lower : lemma;
  }

  let candidate = lower;

  if (candidate.endsWith('ied') && candidate.length > 4) {
    candidate = candidate.slice(0, -3) + 'y';
  } else if (candidate.endsWith('ies') && candidate.length > 4) {
    candidate = candidate.slice(0, -3) + 'y';
  } else if (
    candidate.length > 5 &&
    (candidate.endsWith('sses') ||
      candidate.endsWith('shes') ||
      candidate.endsWith('ches') ||
      candidate.endsWith('xes') ||
      candidate.endsWith('zes'))
  ) {
    candidate = candidate.slice(0, -2);
  } else if (candidate.endsWith('ing') && candidate.length > 5) {
    const base = candidate.slice(0, -3);
    if (containsVowel(base)) {
      if (shouldRestoreSilentE(base)) {
        candidate = base + 'e';
      } else if (isDoubleConsonantEnding(base)) {
        candidate = base.slice(0, -1);
      } else {
        candidate = base;
      }
    }
  } else if (candidate.endsWith('ed') && candidate.length > 4) {
    const base = candidate.slice(0, -2);
    if (containsVowel(base)) {
      if (shouldRestoreSilentE(base)) {
        candidate = base + 'e';
      } else if (isDoubleConsonantEnding(base)) {
        candidate = base.slice(0, -1);
      } else {
        candidate = base;
      }
    }
  } else if (candidate.endsWith('ly') && candidate.length > 5 && !KEEP_LY_WORDS.has(candidate)) {
    const base = candidate.slice(0, -2);
    if (base.length >= 3 && containsVowel(base)) {
      candidate = base;
    }
  } else if (
    candidate.endsWith('s') &&
    candidate.length > 3 &&
    !candidate.endsWith('ss') &&
    !candidate.endsWith('us') &&
    !candidate.endsWith('is') &&
    !candidate.endsWith('ics')
  ) {
    candidate = candidate.slice(0, -1);
  }

  // Hard invariant: never allow a non-negation token to shorten into a negation marker.
  if (!NEGATION_WORDS.has(lower) && NEGATION_WORDS.has(candidate)) {
    return lower;
  }
  return candidate;
}

export interface ClaimTokenizeOptions {
  readonly removeStopWords?: boolean;
  readonly stem?: boolean;
  readonly preservePronouns?: boolean;
}

/**
 * Tokenizes prose in a single char-code pass preserving 1-letter "I", splitting contractions,
 * marking whole-word negation BEFORE stemming, and returning structured ClaimToken records.
 */
export function tokenizeClaimText(text: string, options: ClaimTokenizeOptions = {}): ClaimToken[] {
  const removeStopWords = options.removeStopWords === true;
  const stem = options.stem !== false;
  const preservePronouns = options.preservePronouns !== false;

  const pieces = scanExpandedPieces(text);
  const tokens: ClaimToken[] = [];
  let tokenIndex = 0;

  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    const lower = piece.lower;
    const isFirstPerson = FIRST_PERSON_PRONOUNS.has(lower);
    const isNumberAbbrev = lower === 'no' && isNumberAbbreviationNo(text, piece.endOffset);
    const isNegation = NEGATION_WORDS.has(lower) && !isNumberAbbrev;
    const isStopWord =
      isNumberAbbrev || (CLAIM_STOP_WORDS.has(lower) && !isNegation && !(preservePronouns && isFirstPerson));

    if (removeStopWords && isStopWord) {
      continue;
    }

    const stemmed = stem ? stemClaimWord(lower) : lower;
    tokens.push({
      surface: piece.surface,
      lower,
      stem: stemmed,
      isNegation,
      isStopWord,
      isFirstPerson,
      index: tokenIndex,
    });
    tokenIndex += 1;
  }

  return tokens;
}

/**
 * Returns stemmed content terms for IDF and matching.
 * Preserves first-person "i", removes stop words, and keeps negation markers excluded out of IDF noise.
 */
export function extractContentTerms(text: string): string[] {
  const tokens = tokenizeClaimText(text, { removeStopWords: true, stem: true, preservePronouns: true });
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.isNegation) continue;
    if (tok.isFirstPerson) {
      out.push(tok.lower === 'i' ? 'i' : tok.stem);
      continue;
    }
    if (tok.stem.length >= 1) {
      out.push(tok.stem);
    }
  }
  return out;
}
