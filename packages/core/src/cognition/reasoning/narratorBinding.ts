// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/narratorBinding.ts | @lang: typescript | @theory: Quote-Scoped Undoable Narrator Binding
// @intent: Pure deterministic narrator identity binding with quote-scope state machine, voice threading, 5 evidence cues, strict single-winner uniqueness, hypothesis-only speaker links (zero entity merges), Heimdall sealed filtering, and undoable non-canon reading store.

import { compareCodeUnit } from '../../kernel/fixedMath';
import type { CoreWorldState } from '../../persistence/store';
import {
  classifyClaimMode,
  filterVisiblePassages,
  splitIntoSentences,
} from './claimExtractor';
import {
  detectWholeWordPolarity,
  extractContentTerms,
  tokenizeClaimText,
} from './claimTokenizer';
import type { ReasoningPassageBoundary, WordTables } from './claimTypes';
import { EMPTY_WORD_TABLES, lookupRoleWord } from './wordTables';

// Placed before the first export so quote/cue lists stay cleanly readable under the purity scanner.
const ADDRESSEE_FRAME_CUES: readonly string[] = [
  'asked me',
  'told me',
  'said to me',
  'called to me',
  'replied to me',
  'answered me',
  'whispered to me',
  'warned me',
  'looked at me',
  'turned to me',
  'addressed me',
  'spoke to me',
];

const HEADING_CUE_PREFIXES: readonly string[] = [
  'journal of ',
  'diary of ',
  'log of ',
  'notes of ',
  'letter by ',
  'entry by ',
  'author:',
  'narrator:',
  'signed,',
  'signed:',
];

const SIGNATURE_PREFIXES: readonly string[] = [
  'sincerely,',
  'yours truly,',
  'yours,',
  'regards,',
  'warmly,',
  'respectfully,',
];

const REJECTED_SELF_NAMES: ReadonlySet<string> = new Set([
  'the',
  'a',
  'an',
  'not',
  'no',
  'never',
  'ready',
  'tired',
  'sorry',
  'sure',
  'here',
  'there',
  'glad',
  'afraid',
  'fine',
  'well',
  'still',
  'also',
  'only',
  'just',
  'back',
  'home',
  'late',
  'early',
  'alone',
  'awake',
  'asleep',
  'busy',
  'calm',
  'cold',
  'warm',
  'true',
  'wrong',
  'right',
  'good',
  'bad',
  'new',
  'old',
  'able',
  'free',
  'safe',
  'narrator',
  'speaker',
  'author',
  'writer',
  'witness',
  'observer',
  'dear',
  'sir',
  'madam',
]);

const VOCATIVE_SKIP_WORDS: ReadonlySet<string> = new Set([
  'yes',
  'no',
  'well',
  'oh',
  'now',
  'wait',
  'stop',
  'please',
  'hello',
  'hi',
  'hey',
  'look',
  'listen',
  'thank',
  'thanks',
  'sorry',
  'help',
  'come',
  'here',
  'there',
  'today',
  'tomorrow',
  'yesterday',
  'good',
  'fine',
  'sure',
  'okay',
  'ok',
  'perhaps',
  'maybe',
  'really',
  'indeed',
  'however',
  'still',
  'then',
  'when',
  'where',
  'what',
  'why',
  'how',
  'who',
  'dear',
  'all',
]);

const FIRST_PERSON_SELF_TOKENS: ReadonlySet<string> = new Set([
  'i',
  'me',
  'my',
  'mine',
  'myself',
]);

const SPEECH_TAG_VERBS: ReadonlySet<string> = new Set([
  'said',
  'asked',
  'replied',
  'answered',
  'whispered',
  'shouted',
  'murmured',
  'added',
  'wrote',
  'stated',
  'reported',
  'remarked',
  'explained',
  'warned',
  'called',
  'cried',
  'noted',
]);

export const DEFAULT_NARRATOR_BIND_THRESHOLD_MILLI = 600;
export const UNBOUND_NARRATOR_LABEL = 'Narrator (unbound)' as const;

export type NarratorCueKind =
  | 'self_naming'
  | 'direct_address'
  | 'speech_tag'
  | 'signature_heading'
  | 'first_person_card_relation';

export interface NarratorCandidate {
  readonly name: string;
  readonly scoreMilli: number;
  readonly evidenceQuotes: readonly string[];
  readonly cueKinds: readonly NarratorCueKind[];
}

export interface NarratorHypothesisLink {
  readonly linkId: string;
  readonly readingId: string;
  readonly sourceSetId: string;
  readonly speakerLabel: string;
  readonly entityName: string;
  readonly relation: 'speaker_equals_entity';
  readonly kind: 'hypothesis_link';
  readonly confidenceMilli: number;
  readonly evidenceQuotes: readonly string[];
  readonly isEntityMerge: false;
  readonly undoable: true;
  readonly canonWrite: false;
}

export interface NarratorVoiceSegment {
  readonly passageId: string;
  readonly sentenceNumber: number;
  readonly scope: 'frame' | 'quote';
  readonly activeVoice: string | null;
  readonly breakReason: 'initial' | 'heading' | 'self_name' | 'quoted_speech' | 'returned_to_frame' | null;
  readonly quote: string;
}

export interface QuotedUtteranceBinding {
  readonly passageId: string;
  readonly sentenceNumber: number;
  readonly quotedText: string;
  readonly quotedSpeaker: string | null;
  readonly selfNamedInQuote: string | null;
  readonly preservesFrameNarrator: true;
}

export interface NarratorEntityCardHint {
  readonly name: string;
  readonly role?: string | null;
  readonly relations?: readonly string[];
  readonly facts?: readonly string[];
}

export interface NarratorBindingPassageInput {
  readonly passageId: string;
  readonly text: string;
  readonly heading?: string | null;
  readonly boundary?: ReasoningPassageBoundary | null;
  readonly parentPlaceNuid?: string | null;
  readonly sealed?: boolean;
}

export interface NarratorBindingOptions {
  readonly sourceSetId: string;
  readonly observerRole?: string;
  readonly world?: CoreWorldState | null;
  readonly knownEntities?: readonly string[];
  readonly entityCards?: readonly NarratorEntityCardHint[];
  readonly wordTables?: WordTables;
  readonly thresholdMilli?: number;
  readonly priorReading?: NarratorReading | null;
  readonly sequence?: number;
  readonly readingStore?: NarratorReadingStore | null;
  readonly batchId?: string | null;
  readonly includeSealedForCreator?: boolean;
}

export type NarratorUnboundReason =
  | 'no_candidate_cleared_threshold'
  | 'ambiguous_multi_candidate'
  | 'no_first_person_signal';

export interface NarratorReading {
  readonly readingId: string;
  readonly sourceSetId: string;
  readonly boundName: string | null;
  readonly displayLabel: string;
  readonly status: 'bound' | 'unbound';
  readonly candidates: readonly NarratorCandidate[];
  readonly evidenceQuotes: readonly string[];
  readonly selfClaim: true;
  readonly undoable: true;
  readonly canonWrite: false;
  readonly thresholdMilli: number;
  readonly unboundReason: NarratorUnboundReason | null;
  readonly hypothesisLinks: readonly NarratorHypothesisLink[];
  readonly voiceSegments: readonly NarratorVoiceSegment[];
  readonly quotedBindings: readonly QuotedUtteranceBinding[];
  readonly batchId?: string | null;
}

export interface NarratorReadingStoreSnapshot {
  readonly schemaVersion: 1;
  readonly canonWrite: false;
  readonly records: readonly NarratorReading[];
  readonly historyBySource: Readonly<Record<string, readonly string[]>>;
  readonly undoneIds: readonly string[];
  readonly nextSeqBySource: Readonly<Record<string, number>>;
}

export interface QuoteScopeSpan {
  readonly text: string;
  readonly inQuotes: boolean;
  readonly startOffset: number;
  readonly endOffset: number;
}

function isDoubleQuoteOpen(code: number): boolean {
  return code === 34 || code === 0x201c;
}

function isDoubleQuoteClose(code: number): boolean {
  return code === 34 || code === 0x201d;
}

function isLetterUpper(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 65 && code <= 90;
}

function isWordBoundary(code: number): boolean {
  if (code <= 0) return true;
  if (code >= 48 && code <= 57) return false;
  if (code >= 65 && code <= 90) return false;
  if (code >= 97 && code <= 122) return false;
  if (code === 95 || code >= 0xc0) return false;
  return true;
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function normalizeApostrophes(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    out += raw.charCodeAt(i) === 0x2019 ? "'" : raw[i];
  }
  return out;
}

function trimPunctuation(raw: string): string {
  let start = 0;
  let end = raw.length;
  while (start < end && isWordBoundary(raw.charCodeAt(start))) start += 1;
  while (end > start && isWordBoundary(raw.charCodeAt(end - 1))) end -= 1;
  return raw.slice(start, end).trim();
}

function findWholePhrase(haystackLower: string, phrase: string): number {
  let pos = 0;
  while (pos <= haystackLower.length - phrase.length) {
    const idx = haystackLower.indexOf(phrase, pos);
    if (idx === -1) return -1;
    const before = idx > 0 ? haystackLower.charCodeAt(idx - 1) : 0;
    const afterAt = idx + phrase.length;
    const after = afterAt < haystackLower.length ? haystackLower.charCodeAt(afterAt) : 0;
    if (isWordBoundary(before) && isWordBoundary(after)) return idx;
    pos = idx + 1;
  }
  return -1;
}

/**
 * Single-pass quote-scope state machine separating quoted dialogue spans
 * out of outer narrative frame spans.
 */
export function parseQuoteScopes(sentence: string): QuoteScopeSpan[] {
  const spans: QuoteScopeSpan[] = [];
  if (!sentence) return spans;

  let inQuotes = false;
  let start = 0;
  for (let i = 0; i < sentence.length; i += 1) {
    const code = sentence.charCodeAt(i);
    if (!inQuotes && isDoubleQuoteOpen(code)) {
      if (i > start) {
        spans.push({
          text: sentence.slice(start, i),
          inQuotes: false,
          startOffset: start,
          endOffset: i,
        });
      }
      inQuotes = true;
      start = i + 1;
      continue;
    }
    if (inQuotes && isDoubleQuoteClose(code)) {
      spans.push({
        text: sentence.slice(start, i),
        inQuotes: true,
        startOffset: start,
        endOffset: i,
      });
      inQuotes = false;
      start = i + 1;
    }
  }

  if (start < sentence.length) {
    spans.push({
      text: sentence.slice(start),
      inQuotes,
      startOffset: start,
      endOffset: sentence.length,
    });
  }
  return spans;
}

function getFrameText(spans: readonly QuoteScopeSpan[]): string {
  let out = '';
  for (let i = 0; i < spans.length; i += 1) {
    if (!spans[i].inQuotes) {
      out += (out ? ' ' : '') + spans[i].text;
    }
  }
  return out.trim();
}

/**
 * Returns true strictly when a singular first-person pronoun appears OUTSIDE quotation marks.
 */
export function hasUnquotedFirstPerson(sentence: string): boolean {
  const spans = parseQuoteScopes(sentence);
  const frameText = getFrameText(spans);
  if (!frameText) return false;
  const tokens = tokenizeClaimText(frameText, { stem: false, preservePronouns: true });
  for (let i = 0; i < tokens.length; i += 1) {
    if (FIRST_PERSON_SELF_TOKENS.has(tokens[i].lower)) return true;
  }
  return false;
}

function extractCapitalizedNameAt(text: string, startOffset: number, tables: WordTables): string | null {
  let pos = startOffset;
  while (pos < text.length && text.charCodeAt(pos) === 32) pos += 1;

  const words: string[] = [];
  for (let w = 0; w < 3; w += 1) {
    if (pos >= text.length) break;
    const ch = text[pos];
    if (!isLetterUpper(ch)) break;
    let end = pos + 1;
    while (end < text.length && isAsciiLetter(text.charCodeAt(end))) {
      const lc = text.charCodeAt(end);
      if (lc < 97 || lc > 122) break;
      end += 1;
    }
    const word = text.slice(pos, end);
    if (word.length < 2) break;
    const low = word.toLowerCase();
    if (w === 0 && (REJECTED_SELF_NAMES.has(low) || lookupRoleWord(tables, low))) {
      return null;
    }
    if (w > 0 && REJECTED_SELF_NAMES.has(low)) {
      break;
    }
    words.push(word);
    if (end >= text.length) break;
    const nextCode = text.charCodeAt(end);
    if (nextCode !== 32) break;
    let look = end;
    while (look < text.length && text.charCodeAt(look) === 32) look += 1;
    if (look >= text.length || !isLetterUpper(text[look])) break;
    pos = look;
  }

  return words.length > 0 ? words.join(' ') : null;
}

function detectSelfNameInClause(rawClause: string, tables: WordTables): string | null {
  const normalized = normalizeApostrophes(rawClause.trim());
  if (!normalized) return null;

  const mode = classifyClaimMode(normalized).mode;
  if (mode !== 'fact') return null;
  if (detectWholeWordPolarity(normalized).polarity === 'no') return null;

  const lower = normalized.toLowerCase();
  const prefixes = ['i am ', "i'm ", 'my name is ', 'they call me '];
  for (let i = 0; i < prefixes.length; i += 1) {
    const p = prefixes[i];
    if (lower.startsWith(p)) {
      const found = extractCapitalizedNameAt(normalized, p.length, tables);
      if (found) return found;
    }
    const mid = findWholePhrase(lower, p.trim());
    if (mid > 0) {
      const beforeChar = normalized.charCodeAt(mid - 1);
      if (beforeChar === 44 || beforeChar === 59 || beforeChar === 58 || beforeChar === 32) {
        // Guard against "told me I am X" / negated prefix before self-name
        const leadSlice = normalized.slice(0, mid);
        if (detectWholeWordPolarity(leadSlice).polarity === 'no') continue;
        const afterStart = mid + p.trim().length;
        const found = extractCapitalizedNameAt(normalized, afterStart, tables);
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * Detects an unquoted, fact-mode, non-negated self-introduction in the narrative frame.
 * Quoted "I am Name" inside dialogue NEVER triggers a frame-narrator binding.
 */
export function detectUnquotedSelfIntroduction(
  sentence: string,
  tables: WordTables = EMPTY_WORD_TABLES,
): string | null {
  const frameText = getFrameText(parseQuoteScopes(sentence));
  if (!frameText) return null;
  return detectSelfNameInClause(frameText, tables);
}

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  const low = trimmed.toLowerCase();
  if (low.startsWith('chapter ') || low.startsWith('part ') || low.startsWith('section ')) {
    return true;
  }
  for (let i = 0; i < HEADING_CUE_PREFIXES.length; i += 1) {
    if (low.startsWith(HEADING_CUE_PREFIXES[i])) return true;
  }
  return false;
}

function extractHeadingOrSignatureName(line: string, tables: WordTables, allowClosingSig: boolean): string | null {
  let clean = line.trim();
  while (clean.startsWith('#')) {
    clean = clean.slice(1).trim();
  }
  if (!clean) return null;
  const low = clean.toLowerCase();

  for (let i = 0; i < HEADING_CUE_PREFIXES.length; i += 1) {
    const pref = HEADING_CUE_PREFIXES[i];
    if (low.startsWith(pref)) {
      const name = extractCapitalizedNameAt(clean, pref.length, tables);
      if (name) return name;
    }
  }

  if (allowClosingSig) {
    for (let i = 0; i < SIGNATURE_PREFIXES.length; i += 1) {
      const pref = SIGNATURE_PREFIXES[i];
      if (low.startsWith(pref)) {
        const name = extractCapitalizedNameAt(clean, pref.length, tables);
        if (name) return name;
      }
    }
    if (clean.startsWith('\u2014')) {
      const name = extractCapitalizedNameAt(clean, 1, tables);
      if (name) return name;
    }
    if (clean.startsWith('--')) {
      const name = extractCapitalizedNameAt(clean, 2, tables);
      if (name) return name;
    }
  }

  return null;
}

function splitNonEmptyLines(text: string): string[] {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i <= text.length; i += 1) {
    const isEnd = i === text.length || text.charCodeAt(i) === 10 || text.charCodeAt(i) === 13;
    if (!isEnd) continue;
    const trimmed = text.slice(start, i).trim();
    if (trimmed) lines.push(trimmed);
    if (i < text.length && text.charCodeAt(i) === 13 && i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
      i += 1;
    }
    start = i + 1;
  }
  return lines;
}

function detectQuotedSpeakerTag(frameText: string, knownEntities: readonly string[], tables: WordTables): string | null {
  if (!frameText) return null;
  const low = frameText.toLowerCase();
  const tokens = tokenizeClaimText(frameText, { stem: false });
  let hasVerb = false;
  for (let i = 0; i < tokens.length; i += 1) {
    if (SPEECH_TAG_VERBS.has(tokens[i].lower)) {
      hasVerb = true;
      break;
    }
  }
  if (!hasVerb) return null;

  for (let i = 0; i < knownEntities.length; i += 1) {
    const ent = knownEntities[i];
    if (findWholePhrase(low, ent.toLowerCase()) !== -1) {
      return ent;
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (!SPEECH_TAG_VERBS.has(tokens[i].lower)) continue;
    const prev = i > 0 ? tokens[i - 1] : null;
    const next = i + 1 < tokens.length ? tokens[i + 1] : null;
    if (
      prev &&
      prev.surface.length >= 2 &&
      isLetterUpper(prev.surface) &&
      !FIRST_PERSON_SELF_TOKENS.has(prev.lower) &&
      !REJECTED_SELF_NAMES.has(prev.lower)
    ) {
      return prev.surface;
    }
    if (
      next &&
      next.surface.length >= 2 &&
      isLetterUpper(next.surface) &&
      !FIRST_PERSON_SELF_TOKENS.has(next.lower) &&
      !REJECTED_SELF_NAMES.has(next.lower)
    ) {
      return next.surface;
    }
    for (let j = i + 1; j < Math.min(tokens.length, i + 4); j += 1) {
      const roleHit = lookupRoleWord(tables, tokens[j].lower);
      if (roleHit) return roleHit.canonicalRole;
    }
    for (let j = i - 1; j >= Math.max(0, i - 3); j -= 1) {
      const roleHit = lookupRoleWord(tables, tokens[j].lower);
      if (roleHit) return roleHit.canonicalRole;
    }
  }

  return null;
}

function detectFirstPersonAppositive(frameText: string, tables: WordTables): string | null {
  if (!frameText) return null;
  const trimmed = frameText.trim();
  const low = trimmed.toLowerCase();
  const markers = ['i, ', 'said i, ', 'replied i, ', 'wrote i, '];
  for (let i = 0; i < markers.length; i += 1) {
    const marker = markers[i];
    const at = findWholePhrase(low, marker.slice(0, -1));
    if (at === -1) continue;
    const commaIdx = trimmed.indexOf(',', at);
    if (commaIdx === -1 || commaIdx > at + marker.length + 2) continue;
    const name = extractCapitalizedNameAt(trimmed, commaIdx + 1, tables);
    if (name) return name;
  }
  return null;
}

function frameHasAddresseeCue(frameText: string): boolean {
  if (!frameText) return false;
  const low = frameText.toLowerCase();
  for (let i = 0; i < ADDRESSEE_FRAME_CUES.length; i += 1) {
    if (findWholePhrase(low, ADDRESSEE_FRAME_CUES[i]) !== -1) {
      return true;
    }
  }
  return false;
}

function extractDirectAddressVocative(
  quotedText: string,
  selfNamedInQuote: string | null,
  tables: WordTables,
): string | null {
  const trimmed = quotedText.trim();
  if (!trimmed) return null;
  const low = trimmed.toLowerCase();
  // Letter recipient guard: "Dear Elena, ..." never binds Elena as the narrator.
  if (low.startsWith('dear ')) return null;

  // Leading vocative: "Elena, where are the logs?"
  const firstComma = trimmed.indexOf(',');
  if (firstComma > 1 && firstComma <= 40) {
    const candidate = extractCapitalizedNameAt(trimmed, 0, tables);
    if (
      candidate &&
      candidate.length >= firstComma - 1 &&
      !VOCATIVE_SKIP_WORDS.has(candidate.toLowerCase()) &&
      (!selfNamedInQuote || candidate.toLowerCase() !== selfNamedInQuote.toLowerCase())
    ) {
      return candidate;
    }
  }

  // Trailing vocative: "Are you ready, Elena?"
  const lastComma = trimmed.lastIndexOf(',');
  if (lastComma > 0 && lastComma < trimmed.length - 2) {
    const tail = trimPunctuation(trimmed.slice(lastComma + 1));
    if (tail && tail.length <= 40) {
      const candidate = extractCapitalizedNameAt(tail, 0, tables);
      if (
        candidate &&
        candidate === tail &&
        !VOCATIVE_SKIP_WORDS.has(candidate.toLowerCase()) &&
        (!selfNamedInQuote || candidate.toLowerCase() !== selfNamedInQuote.toLowerCase())
      ) {
        return candidate;
      }
    }
  }

  return null;
}

interface CandidateAccumulator {
  name: string;
  scoreMilli: number;
  cardRelationBonus: number;
  firstOrder: number;
  cueKinds: Set<NarratorCueKind>;
  evidenceQuotes: Set<string>;
}

function recordCandidateEvidence(
  accMap: Map<string, CandidateAccumulator>,
  name: string,
  cueKind: NarratorCueKind,
  pointsMilli: number,
  quote: string,
  order: number,
): void {
  const cleaned = name.trim();
  if (!cleaned) return;
  const key = cleaned.toLowerCase();
  let acc = accMap.get(key);
  if (!acc) {
    acc = {
      name: cleaned,
      scoreMilli: 0,
      cardRelationBonus: 0,
      firstOrder: order,
      cueKinds: new Set(),
      evidenceQuotes: new Set(),
    };
    accMap.set(key, acc);
  } else if (order < acc.firstOrder) {
    acc.firstOrder = order;
  }

  if (cueKind === 'first_person_card_relation') {
    const prevBonus = acc.cardRelationBonus;
    const nextBonus = Math.min(750, prevBonus === 0 ? 450 : prevBonus + 250);
    acc.scoreMilli = Math.max(acc.scoreMilli, nextBonus);
    acc.cardRelationBonus = nextBonus;
  } else if (!acc.cueKinds.has(cueKind)) {
    acc.scoreMilli = Math.min(1000, acc.scoreMilli + pointsMilli);
  }

  acc.cueKinds.add(cueKind);
  if (quote.trim()) {
    acc.evidenceQuotes.add(quote.trim());
  }
}

function matchCardRelations(
  frameText: string,
  cards: readonly NarratorEntityCardHint[],
  tables: WordTables,
  accMap: Map<string, CandidateAccumulator>,
  quote: string,
  order: number,
): void {
  if (!frameText || cards.length === 0) return;
  if (classifyClaimMode(frameText).mode !== 'fact') return;
  if (detectWholeWordPolarity(frameText).polarity === 'no') return;

  const sentTerms = new Set(extractContentTerms(frameText));
  const rawTokens = tokenizeClaimText(frameText, { removeStopWords: true, stem: true });
  const roleMatches = new Set<string>();
  for (let i = 0; i < rawTokens.length; i += 1) {
    const rh = lookupRoleWord(tables, rawTokens[i].lower) ?? lookupRoleWord(tables, rawTokens[i].stem);
    if (rh) roleMatches.add(rh.canonicalRole);
  }

  for (let c = 0; c < cards.length; c += 1) {
    const card = cards[c];
    if (!card?.name?.trim()) continue;
    const matchedDistinct = new Set<string>();

    if (card.role) {
      const cardRole = lookupRoleWord(tables, card.role)?.canonicalRole ?? card.role.trim().toLowerCase();
      if (roleMatches.has(cardRole)) {
        matchedDistinct.add(`role:${cardRole}`);
      }
    }

    const statements = [...(card.relations ?? []), ...(card.facts ?? [])];
    for (let s = 0; s < statements.length; s += 1) {
      const stmtTerms = extractContentTerms(statements[s]).filter((t) => !FIRST_PERSON_SELF_TOKENS.has(t));
      if (stmtTerms.length < 2) continue;
      let overlap = 0;
      for (let t = 0; t < stmtTerms.length; t += 1) {
        if (sentTerms.has(stmtTerms[t])) overlap += 1;
      }
      if (overlap >= 2) {
        matchedDistinct.add(`stmt:${statements[s].trim().toLowerCase()}`);
      }
    }

    matchedDistinct.forEach(() => {
      recordCandidateEvidence(accMap, card.name, 'first_person_card_relation', 450, quote, order);
    });
  }
}

/**
 * Binds narrator identity across a Heimdall-filtered source set using a quote-scope
 * state machine, voice threading, 5 evidence cues, and strict single-winner uniqueness.
 * Never mutates canon cards or merges entities.
 */
export function bindNarratorIdentity(
  passages: readonly NarratorBindingPassageInput[],
  options: NarratorBindingOptions,
): NarratorReading {
  const thresholdMilli = Math.max(
    1,
    Math.min(1000, Math.trunc(options.thresholdMilli ?? DEFAULT_NARRATOR_BIND_THRESHOLD_MILLI)),
  );
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const knownEntities = Array.from(
    new Set((options.knownEntities ?? []).map((e) => e.trim()).filter((e) => e.length > 0)),
  ).sort(compareCodeUnit);
  const entityCards = options.entityCards ?? [];
  const seq = Math.max(
    1,
    Math.trunc(options.sequence ?? options.readingStore?.nextSequence(options.sourceSetId) ?? 1),
  );
  const readingId = `narr:${options.sourceSetId}:${seq}`;

  const { visible } = filterVisiblePassages(passages, {
    observerRole: options.observerRole,
    world: options.world,
    includeSealedForCreator: options.includeSealedForCreator,
  });

  const accMap = new Map<string, CandidateAccumulator>();
  const voiceSegments: NarratorVoiceSegment[] = [];
  const quotedBindings: QuotedUtteranceBinding[] = [];

  let activeVoice: string | null = options.priorReading?.boundName ?? null;
  let sawFirstPerson = false;
  let orderCounter = 0;

  for (let pIdx = 0; pIdx < visible.length; pIdx += 1) {
    const passage = visible[pIdx];
    const lines = splitNonEmptyLines(passage.text);
    let passageHasFirstPerson = false;
    for (let l = 0; l < lines.length; l += 1) {
      if (hasUnquotedFirstPerson(lines[l])) {
        passageHasFirstPerson = true;
        break;
      }
    }

    // Check explicit passage heading and heading/signature lines.
    if (passage.heading && passage.heading.trim()) {
      const headingText = passage.heading.trim();
      activeVoice = options.priorReading?.boundName ?? null;
      const headingName = extractHeadingOrSignatureName(headingText, tables, false);
      if (headingName) {
        activeVoice = headingName;
        recordCandidateEvidence(accMap, headingName, 'signature_heading', 650, headingText, orderCounter);
        orderCounter += 1;
      }
    }

    for (let l = 0; l < lines.length; l += 1) {
      const line = lines[l];
      const isHead = isHeadingLine(line);
      const isClosingLine = l >= Math.max(0, lines.length - 2);
      const sigName = extractHeadingOrSignatureName(line, tables, isClosingLine && passageHasFirstPerson);
      if (sigName && (isHead || isClosingLine)) {
        recordCandidateEvidence(accMap, sigName, 'signature_heading', 650, line, orderCounter);
        if (isHead) {
          activeVoice = sigName;
          voiceSegments.push({
            passageId: passage.passageId,
            sentenceNumber: 0,
            scope: 'frame',
            activeVoice,
            breakReason: 'heading',
            quote: line,
          });
        }
        orderCounter += 1;
      } else if (isHead) {
        activeVoice = null;
        voiceSegments.push({
          passageId: passage.passageId,
          sentenceNumber: 0,
          scope: 'frame',
          activeVoice: null,
          breakReason: 'heading',
          quote: line,
        });
        orderCounter += 1;
      }
    }

    const sentences = splitIntoSentences(passage.text);
    for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
      const sentence = sentences[sIdx];
      const sentenceNumber = sIdx + 1;
      const spans = parseQuoteScopes(sentence);
      const frameText = getFrameText(spans);
      const unquotedFp = hasUnquotedFirstPerson(sentence);
      if (unquotedFp) sawFirstPerson = true;

      let breakReason: NarratorVoiceSegment['breakReason'] =
        voiceSegments.length === 0 ? 'initial' : null;

      // Cue 1: unquoted self-naming in narrative frame
      const selfName = frameText ? detectSelfNameInClause(frameText, tables) : null;
      if (selfName) {
        recordCandidateEvidence(accMap, selfName, 'self_naming', 700, sentence, orderCounter);
        activeVoice = selfName;
        breakReason = 'self_name';
      }

      // Cue 4a: first-person appositive speech tag in narrative frame
      const fpApp = frameText ? detectFirstPersonAppositive(frameText, tables) : null;
      if (fpApp) {
        recordCandidateEvidence(accMap, fpApp, 'speech_tag', 550, sentence, orderCounter);
      }

      // Cue 5: first-person relations matching known entity cards
      if (unquotedFp && frameText && entityCards.length > 0) {
        matchCardRelations(frameText, entityCards, tables, accMap, sentence, orderCounter);
      }

      // Handle quoted dialogue spans strictly without overwriting frame narrator.
      let sawQuoteInSentence = false;
      const hasAddressee = frameHasAddresseeCue(frameText);
      const tagSpeaker = detectQuotedSpeakerTag(frameText, knownEntities, tables);
      for (let sp = 0; sp < spans.length; sp += 1) {
        if (!spans[sp].inQuotes) continue;
        sawQuoteInSentence = true;
        const quotedText = spans[sp].text.trim();
        const selfNamedInQuote = detectSelfNameInClause(quotedText, tables);
        quotedBindings.push({
          passageId: passage.passageId,
          sentenceNumber,
          quotedText,
          quotedSpeaker: tagSpeaker ?? selfNamedInQuote,
          selfNamedInQuote,
          preservesFrameNarrator: true,
        });
        voiceSegments.push({
          passageId: passage.passageId,
          sentenceNumber,
          scope: 'quote',
          activeVoice: tagSpeaker ?? selfNamedInQuote,
          breakReason: 'quoted_speech',
          quote: quotedText,
        });

        // Cue 2: direct address vocative inside quote when outer frame explicitly addresses "me"
        if (hasAddressee) {
          const vocative = extractDirectAddressVocative(quotedText, selfNamedInQuote, tables);
          if (vocative) {
            recordCandidateEvidence(accMap, vocative, 'direct_address', 620, sentence, orderCounter);
          }
        }
      }

      voiceSegments.push({
        passageId: passage.passageId,
        sentenceNumber,
        scope: 'frame',
        activeVoice,
        breakReason: sawQuoteInSentence ? 'returned_to_frame' : breakReason,
        quote: sentence,
      });

      orderCounter += 1;
    }
  }

  const candidates: NarratorCandidate[] = Array.from(accMap.values())
    .sort((a, b) => {
      if (b.scoreMilli !== a.scoreMilli) return b.scoreMilli - a.scoreMilli;
      if (a.firstOrder !== b.firstOrder) return a.firstOrder - b.firstOrder;
      return compareCodeUnit(a.name, b.name);
    })
    .map((acc) => ({
      name: acc.name,
      scoreMilli: acc.scoreMilli,
      evidenceQuotes: Array.from(acc.evidenceQuotes).sort(compareCodeUnit),
      cueKinds: Array.from(acc.cueKinds).sort(compareCodeUnit) as NarratorCueKind[],
    }));

  const clearing = candidates.filter((c) => c.scoreMilli >= thresholdMilli);
  let boundName: string | null = null;
  let status: NarratorReading['status'] = 'unbound';
  let unboundReason: NarratorUnboundReason | null = null;
  let evidenceQuotes: string[] = [];
  let hypothesisLinks: NarratorHypothesisLink[] = [];

  if (clearing.length === 1) {
    const winner = clearing[0];
    boundName = winner.name;
    status = 'bound';
    evidenceQuotes = [...winner.evidenceQuotes];
    hypothesisLinks = [
      {
        linkId: `hyp:${readingId}:${winner.name.toLowerCase().replace(/\s+/g, '_')}`,
        readingId,
        sourceSetId: options.sourceSetId,
        speakerLabel: 'I',
        entityName: winner.name,
        relation: 'speaker_equals_entity',
        kind: 'hypothesis_link',
        confidenceMilli: winner.scoreMilli,
        evidenceQuotes: [...winner.evidenceQuotes],
        isEntityMerge: false,
        undoable: true,
        canonWrite: false,
      },
    ];
  } else if (clearing.length > 1) {
    unboundReason = 'ambiguous_multi_candidate';
  } else if (sawFirstPerson || candidates.length > 0) {
    unboundReason = 'no_candidate_cleared_threshold';
  } else {
    unboundReason = 'no_first_person_signal';
  }

  return {
    readingId,
    sourceSetId: options.sourceSetId,
    boundName,
    displayLabel: boundName ?? UNBOUND_NARRATOR_LABEL,
    status,
    candidates,
    evidenceQuotes,
    selfClaim: true,
    undoable: true,
    canonWrite: false,
    thresholdMilli,
    unboundReason,
    hypothesisLinks,
    voiceSegments,
    quotedBindings,
    ...(options.batchId ? { batchId: options.batchId } : {}),
  };
}

const hasOwnProp = Object.prototype.hasOwnProperty;

function parseReadingSequence(readingId: string, sourceSetId: string): number {
  const prefix = `narr:${sourceSetId}:`;
  if (!readingId.startsWith(prefix)) return 0;
  const suffix = readingId.slice(prefix.length);
  if (!suffix) return 0;
  for (let i = 0; i < suffix.length; i += 1) {
    const code = suffix.charCodeAt(i);
    if (code < 48 || code > 57) return 0;
  }
  const parsed = Number.parseInt(suffix, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 0;
}

function cloneNarratorReading(reading: NarratorReading): NarratorReading {
  return {
    ...reading,
    selfClaim: true,
    undoable: true,
    canonWrite: false,
    candidates: (reading.candidates ?? []).map((c) => ({
      ...c,
      evidenceQuotes: [...(c.evidenceQuotes ?? [])],
      cueKinds: [...(c.cueKinds ?? [])],
    })),
    evidenceQuotes: [...(reading.evidenceQuotes ?? [])],
    hypothesisLinks: (reading.hypothesisLinks ?? []).map((l) => ({
      ...l,
      evidenceQuotes: [...(l.evidenceQuotes ?? [])],
      isEntityMerge: false,
      undoable: true,
      canonWrite: false,
    })),
    voiceSegments: (reading.voiceSegments ?? []).map((s) => ({ ...s })),
    quotedBindings: (reading.quotedBindings ?? []).map((q) => ({ ...q, preservesFrameNarrator: true })),
  };
}

/**
 * Non-canon, undoable sidecar store for NarratorReading records and hypothesis links.
 * Never mutates canon cards or merges entities.
 */
export class NarratorReadingStore {
  private readonly recordsById = new Map<string, NarratorReading>();
  private readonly historyBySource = new Map<string, string[]>();
  private readonly undoneIds = new Set<string>();
  private readonly nextSeqBySource = new Map<string, number>();

  get size(): number {
    return this.recordsById.size;
  }

  isUndone(readingId: string): boolean {
    return this.undoneIds.has(readingId);
  }

  nextSequence(sourceSetId: string): number {
    let maxUsed = (this.nextSeqBySource.get(sourceSetId) ?? 1) - 1;
    const stack = this.historyBySource.get(sourceSetId);
    if (stack) {
      if (stack.length > maxUsed) maxUsed = stack.length;
      for (let i = 0; i < stack.length; i += 1) {
        const parsed = parseReadingSequence(stack[i], sourceSetId);
        if (parsed > maxUsed) maxUsed = parsed;
      }
    }
    return Math.max(1, maxUsed + 1);
  }

  record(reading: NarratorReading): NarratorReading {
    this.recordsById.set(reading.readingId, reading);
    this.undoneIds.delete(reading.readingId);
    let stack = this.historyBySource.get(reading.sourceSetId);
    if (!stack) {
      stack = [];
      this.historyBySource.set(reading.sourceSetId, stack);
    }
    const existingIdx = stack.indexOf(reading.readingId);
    if (existingIdx !== -1) stack.splice(existingIdx, 1);
    stack.push(reading.readingId);

    const parsedSeq = parseReadingSequence(reading.readingId, reading.sourceSetId);
    const prevNext = this.nextSeqBySource.get(reading.sourceSetId) ?? 1;
    const nextHighWater = Math.max(
      prevNext,
      parsedSeq > 0 ? parsedSeq + 1 : prevNext + 1,
      stack.length + 1,
    );
    this.nextSeqBySource.set(reading.sourceSetId, nextHighWater);
    return reading;
  }

  getActive(sourceSetId: string): NarratorReading | null {
    const stack = this.historyBySource.get(sourceSetId);
    if (!stack) return null;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const id = stack[i];
      if (!this.undoneIds.has(id)) {
        return this.recordsById.get(id) ?? null;
      }
    }
    return null;
  }

  getById(readingId: string): NarratorReading | null {
    return this.recordsById.get(readingId) ?? null;
  }

  list(sourceSetId?: string): NarratorReading[] {
    if (sourceSetId !== undefined) {
      const stack = this.historyBySource.get(sourceSetId) ?? [];
      const out: NarratorReading[] = [];
      for (let i = 0; i < stack.length; i += 1) {
        const id = stack[i];
        if (!this.undoneIds.has(id)) {
          const rec = this.recordsById.get(id);
          if (rec) out.push(rec);
        }
      }
      return out;
    }

    const out: NarratorReading[] = [];
    const sourceIds = Array.from(this.historyBySource.keys()).sort(compareCodeUnit);
    for (let i = 0; i < sourceIds.length; i += 1) {
      const stack = this.historyBySource.get(sourceIds[i]) ?? [];
      for (let j = 0; j < stack.length; j += 1) {
        const id = stack[j];
        if (!this.undoneIds.has(id)) {
          const rec = this.recordsById.get(id);
          if (rec) out.push(rec);
        }
      }
    }
    return out;
  }

  listHypothesisLinks(sourceSetId?: string): NarratorHypothesisLink[] {
    const out: NarratorHypothesisLink[] = [];
    const readings = this.list(sourceSetId);
    for (let i = 0; i < readings.length; i += 1) {
      const links = readings[i].hypothesisLinks;
      for (let j = 0; j < links.length; j += 1) {
        out.push(links[j]);
      }
    }
    return out;
  }

  undo(readingId: string): boolean {
    if (!this.recordsById.has(readingId) || this.undoneIds.has(readingId)) {
      return false;
    }
    this.undoneIds.add(readingId);
    return true;
  }

  undoByBatchId(batchId: string): number {
    if (!batchId) return 0;
    const toUndo: string[] = [];
    this.recordsById.forEach((rec, id) => {
      if (!this.undoneIds.has(id) && rec.batchId === batchId) {
        toUndo.push(id);
      }
    });
    for (let i = toUndo.length - 1; i >= 0; i -= 1) {
      this.undoneIds.add(toUndo[i]);
    }
    return toUndo.length;
  }

  exportSnapshot(): NarratorReadingStoreSnapshot {
    const records = Array.from(this.recordsById.values())
      .sort((a, b) => compareCodeUnit(a.readingId, b.readingId))
      .map(cloneNarratorReading);

    const historyBySource: Record<string, string[]> = {};
    const historyKeys = Array.from(this.historyBySource.keys()).sort(compareCodeUnit);
    for (let i = 0; i < historyKeys.length; i += 1) {
      const src = historyKeys[i];
      historyBySource[src] = [...(this.historyBySource.get(src) ?? [])];
    }

    const undoneIds = Array.from(this.undoneIds).sort(compareCodeUnit);

    const seqSources = new Set<string>();
    this.historyBySource.forEach((_, src) => seqSources.add(src));
    this.nextSeqBySource.forEach((_, src) => seqSources.add(src));
    const nextSeqBySource: Record<string, number> = {};
    const sortedSeqSources = Array.from(seqSources).sort(compareCodeUnit);
    for (let i = 0; i < sortedSeqSources.length; i += 1) {
      const src = sortedSeqSources[i];
      nextSeqBySource[src] = this.nextSequence(src);
    }

    return {
      schemaVersion: 1,
      canonWrite: false,
      records,
      historyBySource,
      undoneIds,
      nextSeqBySource,
    };
  }

  restoreSnapshot(snapshot: NarratorReadingStoreSnapshot | null | undefined): void {
    this.clear();
    if (!snapshot || snapshot.schemaVersion !== 1) return;

    const rawRecords = Array.isArray(snapshot.records) ? snapshot.records : [];
    for (let i = 0; i < rawRecords.length; i += 1) {
      const rec = rawRecords[i];
      if (!rec || typeof rec.readingId !== 'string' || !rec.readingId) continue;
      if (typeof rec.sourceSetId !== 'string' || !rec.sourceSetId) continue;
      this.recordsById.set(rec.readingId, cloneNarratorReading(rec));
    }

    const seenInHistory = new Set<string>();
    if (snapshot.historyBySource && typeof snapshot.historyBySource === 'object') {
      const keys = Object.keys(snapshot.historyBySource).sort(compareCodeUnit);
      for (let i = 0; i < keys.length; i += 1) {
        const src = keys[i];
        if (!hasOwnProp.call(snapshot.historyBySource, src)) continue;
        const arr = snapshot.historyBySource[src];
        if (!Array.isArray(arr)) continue;
        const stack: string[] = [];
        for (let j = 0; j < arr.length; j += 1) {
          const id = arr[j];
          if (typeof id !== 'string' || !this.recordsById.has(id) || seenInHistory.has(id)) continue;
          seenInHistory.add(id);
          stack.push(id);
        }
        if (stack.length > 0) {
          this.historyBySource.set(src, stack);
        }
      }
    }

    const recIds = Array.from(this.recordsById.keys()).sort(compareCodeUnit);
    for (let i = 0; i < recIds.length; i += 1) {
      const id = recIds[i];
      if (seenInHistory.has(id)) continue;
      const rec = this.recordsById.get(id)!;
      let stack = this.historyBySource.get(rec.sourceSetId);
      if (!stack) {
        stack = [];
        this.historyBySource.set(rec.sourceSetId, stack);
      }
      stack.push(id);
      seenInHistory.add(id);
    }

    const rawUndone = Array.isArray(snapshot.undoneIds) ? snapshot.undoneIds : [];
    for (let i = 0; i < rawUndone.length; i += 1) {
      const id = rawUndone[i];
      if (typeof id === 'string' && this.recordsById.has(id)) {
        this.undoneIds.add(id);
      }
    }

    const allSources = new Set<string>();
    this.historyBySource.forEach((_, src) => allSources.add(src));
    if (snapshot.nextSeqBySource && typeof snapshot.nextSeqBySource === 'object') {
      const seqKeys = Object.keys(snapshot.nextSeqBySource);
      for (let i = 0; i < seqKeys.length; i += 1) {
        if (hasOwnProp.call(snapshot.nextSeqBySource, seqKeys[i])) {
          allSources.add(seqKeys[i]);
        }
      }
    }

    const sortedSources = Array.from(allSources).sort(compareCodeUnit);
    for (let i = 0; i < sortedSources.length; i += 1) {
      const src = sortedSources[i];
      let savedNext = 1;
      if (
        snapshot.nextSeqBySource &&
        typeof snapshot.nextSeqBySource === 'object' &&
        hasOwnProp.call(snapshot.nextSeqBySource, src)
      ) {
        const rawVal = Number(snapshot.nextSeqBySource[src]);
        if (Number.isFinite(rawVal) && rawVal >= 1) savedNext = Math.trunc(rawVal);
      }
      const stack = this.historyBySource.get(src) ?? [];
      let maxParsed = 0;
      for (let j = 0; j < stack.length; j += 1) {
        const p = parseReadingSequence(stack[j], src);
        if (p > maxParsed) maxParsed = p;
      }
      this.nextSeqBySource.set(src, Math.max(savedNext, maxParsed + 1, stack.length + 1));
    }
  }

  clear(): void {
    this.recordsById.clear();
    this.historyBySource.clear();
    this.undoneIds.clear();
    this.nextSeqBySource.clear();
  }
}
