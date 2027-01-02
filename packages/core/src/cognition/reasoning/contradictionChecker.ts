// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/contradictionChecker.ts | @lang: typescript | @theory: Deterministic Claim-Level Contradiction Checking
// @intent: Detect within-voice and between-voice claim contradictions strictly from claim text polarity/modality, time-window ordering, slot-family exclusivity, rule-vs-instance tension, ended-state recurrence, and fate/cause uniqueness with zero canon writes and voice-level witness counting.

import { compareCodeUnit } from '../../kernel/fixedMath';
import type { CoreNodeBoundary, FieldVisibility } from '../../persistence/store';
import {
  findLowestCommonAncestor,
  isContainerBoundaryVisibleToObserver,
} from '../containerTree';
import {
  deriveWriteBoundarySourceFamilyId,
  sanitizeCreditKey,
  type CreditActorKind,
} from '../lexicalCreditLedger';
import {
  LexicalOverlayView,
  type LexicalSynsetNode,
  type YggdrasilLexicalGraph,
} from '../yggdrasilLexicalGraph';
import {
  classifyClaimMode,
  extractClaimsFromPassages,
  extractTimeCues,
} from './claimExtractor';
import {
  NEGATION_WORDS,
  detectWholeWordPolarity,
  extractContentTerms,
  stemClaimWord,
  tokenizeClaimText,
} from './claimTokenizer';
import type {
  ClaimExtractionOptions,
  ClaimPolarity,
  ClaimRecord,
  ReasoningPassageInput,
  WordTables,
} from './claimTypes';
import { UNBOUND_NARRATOR_LABEL } from './narratorBinding';
import { EMPTY_WORD_TABLES, lookupRoleWord, lookupSlotFamilyValue } from './wordTables';

// Placed before the first exported symbol so preposition literals stay clean under the purity scanner.
const CAUSE_PREPOSITIONS: ReadonlySet<string> = new Set([
  'from',
  'by',
  'of',
]);

const CAUSE_PHRASE_LEADERS: readonly string[] = [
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

const STATIVE_WITHOUT_PREDECESSORS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'been',
  'being',
  'remain',
  'remained',
  'remains',
  'stay',
  'stayed',
  'stays',
  'left',
]);

const NEGATIVE_UNIVERSAL_WORDS: ReadonlySet<string> = new Set([
  'never',
  'nobody',
  'none',
  'nowhere',
]);

const POSITIVE_UNIVERSAL_WORDS: ReadonlySet<string> = new Set([
  'always',
]);

const POSITIVE_UNIVERSAL_PHRASES: readonly string[] = [
  'every time',
  'every day',
  'every night',
  'every morning',
  'every evening',
];

const ENDED_STATE_VERBS: ReadonlySet<string> = new Set([
  'stop',
  'cease',
  'end',
  'quit',
  'finish',
  'extinguish',
  'destroy',
  'dismantle',
  'decommission',
  'disconnect',
]);

const TERMINAL_VITALITY_VERBS: ReadonlySet<string> = new Set([
  'die',
  'perish',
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

const SINGLE_EVENT_FATE_VERBS: ReadonlySet<string> = new Set([
  'die',
  'perish',
]);

const LOCATIVE_VERBS: ReadonlySet<string> = new Set([
  'is',
  'be',
  'stay',
  'remain',
]);

const PASSIVE_AFTER_DEATH_WORDS: ReadonlySet<string> = new Set([
  'buried',
  'bury',
  'interred',
  'cremated',
  'honored',
  'remembered',
  'mourned',
  'found',
  'seen',
  'mentioned',
  'named',
  'reported',
  'listed',
  'recorded',
  'carried',
  'moved',
  'kept',
  'placed',
  'logged',
  'noted',
  'cited',
  'born',
]);

const FIRST_PERSON_SUBJECT_TOKENS: ReadonlySet<string> = new Set([
  'i',
  'me',
  'myself',
]);

const LEADING_ARTICLES: readonly string[] = ['the ', 'a ', 'an '];

const TIME_NOISE_TERMS: ReadonlySet<string> = new Set([
  'o',
  'clock',
  'am',
  'pm',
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
  'still',
  'already',
  'before',
  'after',
  'until',
  'since',
  'anymore',
  'always',
  'never',
  'again',
  'once',
  'twice',
  'last',
  'next',
  'day',
  'every',
  'time',
  'longer',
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

const PERIOD_WINDOWS: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['midnight', [0, 0]],
  ['dawn', [300, 420]],
  ['morning', [360, 719]],
  ['noon', [720, 720]],
  ['afternoon', [721, 1079]],
  ['dusk', [1020, 1140]],
  ['evening', [1080, 1259]],
  ['night', [1260, 1440]],
]);

const RELATIVE_DAY_RANKS: ReadonlyMap<string, number> = new Map([
  ['yesterday', -1],
  ['last_night', -1],
  ['today', 0],
  ['tomorrow', 1],
  ['next_day', 1],
]);

const WEEKDAY_RANKS: ReadonlyMap<string, number> = new Map([
  ['monday', 1],
  ['tuesday', 2],
  ['wednesday', 3],
  ['thursday', 4],
  ['friday', 5],
  ['saturday', 6],
  ['sunday', 7],
]);

const MONTH_RANKS: ReadonlyMap<string, number> = new Map([
  ['january', 1],
  ['february', 2],
  ['march', 3],
  ['april', 4],
  ['may', 5],
  ['june', 6],
  ['july', 7],
  ['august', 8],
  ['september', 9],
  ['october', 10],
  ['november', 11],
  ['december', 12],
]);

export type ContradictionVerdict = 'CONFLICT' | 'COMPATIBLE' | 'UNKNOWN';

export type ContradictionKind =
  | 'opposite_claims'
  | 'rule_vs_instance'
  | 'state_ended_then_recurs'
  | 'between_voices';

export type ContradictionAttribution = 'unreliable_narration' | 'competing_accounts';

export type TimeWindowRelation =
  | 'overlapping'
  | 'disjoint_a_before_b'
  | 'disjoint_b_before_a'
  | 'unanchored_both'
  | 'indeterminate';

export interface ClaimPairAssessment {
  readonly verdict: ContradictionVerdict;
  readonly kind: ContradictionKind | null;
  readonly underlyingKind: Exclude<ContradictionKind, 'between_voices'> | null;
  readonly attribution: ContradictionAttribution;
  readonly timeRelation: TimeWindowRelation;
  readonly claimAId: string;
  readonly claimBId: string;
  readonly voiceA: string;
  readonly voiceB: string;
  readonly derivedPolarityA: ClaimPolarity;
  readonly derivedPolarityB: ClaimPolarity;
  readonly reason: string;
  readonly slotFamily: string | null;
}

export interface StagedConflictNote {
  readonly noteId: string;
  readonly verdict: 'CONFLICT';
  readonly kind: ContradictionKind;
  readonly underlyingKind: Exclude<ContradictionKind, 'between_voices'>;
  readonly attribution: ContradictionAttribution;
  readonly timeRelation: TimeWindowRelation;
  readonly subject: string;
  readonly slot: string;
  readonly slotFamily: string | null;
  readonly claimAId: string;
  readonly claimBId: string;
  readonly passageAId: string;
  readonly passageBId: string;
  readonly voiceA: string;
  readonly voiceB: string;
  readonly quoteA: string;
  readonly quoteB: string;
  readonly derivedPolarityA: ClaimPolarity;
  readonly derivedPolarityB: ClaimPolarity;
  readonly voices: readonly string[];
  readonly distinctVoiceCount: number;
  readonly summary: string;
  readonly reason: string;
  readonly staged: true;
  readonly canonWrite: false;
}

export interface WitnessVoiceCount {
  readonly voices: readonly string[];
  readonly supportingVoices: readonly string[];
  readonly contradictingVoices: readonly string[];
  readonly distinctVoiceCount: number;
  readonly supportingPassageCount: number;
  readonly contradictingPassageCount: number;
}

export interface ContradictionCheckOptions {
  readonly wordTables?: WordTables;
}

export interface PassageContradictionCheckOptions
  extends ClaimExtractionOptions,
    ContradictionCheckOptions {}

export interface ContradictionCheckResult {
  readonly verdict: ContradictionVerdict;
  readonly conflicts: readonly StagedConflictNote[];
  readonly unknowns: readonly ClaimPairAssessment[];
  readonly assessments: readonly ClaimPairAssessment[];
  readonly witnessSummary: WitnessVoiceCount;
  readonly checkedClaimCount: number;
  readonly canonWrite: false;
  readonly staged: true;
}

interface ParsedTimeWindow {
  readonly hasAnyCue: boolean;
  readonly clockStart: number | null;
  readonly clockEnd: number | null;
  readonly relativeDay: number | null;
  readonly weekday: number | null;
  readonly month: number | null;
  readonly sequenceRank: number | null;
}

interface SlotValueMatch {
  readonly familyId: string;
  readonly canonicalValue: string;
  readonly mutuallyExclusive: boolean;
  readonly matchedToken: string;
}

function isDigitCode(code: number): boolean {
  return code >= 48 && code <= 57;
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

function collapseSpaces(raw: string): string {
  let out = '';
  let prevSpace = true;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    if (c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 0x00a0) {
      if (!prevSpace) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += raw[i];
      prevSpace = false;
    }
  }
  return prevSpace && out.length > 0 ? out.slice(0, -1) : out;
}

function isTimeToken(lowerOrStem: string): boolean {
  if (TIME_NOISE_TERMS.has(lowerOrStem)) return true;
  if (lowerOrStem.length === 0) return false;
  let allDigits = true;
  for (let i = 0; i < lowerOrStem.length; i += 1) {
    if (!isDigitCode(lowerOrStem.charCodeAt(i))) {
      allDigits = false;
      break;
    }
  }
  return allDigits;
}

function parseClockMinutesAt(lower: string, start: number): { minutes: number; end: number } | null {
  let pos = start;
  if (pos >= lower.length || !isDigitCode(lower.charCodeAt(pos))) return null;
  let h = 0;
  let hDigits = 0;
  while (pos < lower.length && isDigitCode(lower.charCodeAt(pos)) && hDigits < 2) {
    h = h * 10 + (lower.charCodeAt(pos) - 48);
    pos += 1;
    hDigits += 1;
  }
  if (hDigits === 0 || pos >= lower.length || lower.charCodeAt(pos) !== 58) return null; // ':'
  pos += 1;
  if (pos + 1 >= lower.length || !isDigitCode(lower.charCodeAt(pos)) || !isDigitCode(lower.charCodeAt(pos + 1))) {
    return null;
  }
  const m = (lower.charCodeAt(pos) - 48) * 10 + (lower.charCodeAt(pos + 1) - 48);
  pos += 2;
  if (h > 23 || m > 59) return null;
  if (pos < lower.length && !isWordBoundaryCode(lower.charCodeAt(pos))) return null;
  return { minutes: h * 60 + m, end: pos };
}

function parseNamedHourMinutes(lower: string): number[] {
  const results: number[] = [];
  let pos = 0;
  while (pos < lower.length) {
    if (!isDigitCode(lower.charCodeAt(pos))) {
      pos += 1;
      continue;
    }
    const beforeCode = pos > 0 ? lower.charCodeAt(pos - 1) : 0;
    if (!isWordBoundaryCode(beforeCode)) {
      pos += 1;
      continue;
    }
    let num = 0;
    let digits = 0;
    let p = pos;
    while (p < lower.length && isDigitCode(lower.charCodeAt(p)) && digits < 2) {
      num = num * 10 + (lower.charCodeAt(p) - 48);
      p += 1;
      digits += 1;
    }
    if (p < lower.length && lower.charCodeAt(p) === 58) {
      pos = p + 1;
      continue;
    }
    while (p < lower.length && lower.charCodeAt(p) === 32) p += 1;
    if (num >= 1 && num <= 12) {
      if (lower.startsWith('am', p) && isWordBoundaryCode(p + 2 < lower.length ? lower.charCodeAt(p + 2) : 0)) {
        results.push((num % 12) * 60);
        pos = p + 2;
        continue;
      }
      if (lower.startsWith('pm', p) && isWordBoundaryCode(p + 2 < lower.length ? lower.charCodeAt(p + 2) : 0)) {
        results.push(((num % 12) + 12) * 60);
        pos = p + 2;
        continue;
      }
      if (
        (lower.startsWith("o'clock", p) || lower.startsWith('o\u2019clock', p)) &&
        isWordBoundaryCode(p + 7 < lower.length ? lower.charCodeAt(p + 7) : 0)
      ) {
        results.push((num % 12) * 60);
        pos = p + 7;
        continue;
      }
    }
    pos = p + 1;
  }
  return results;
}

function parseTimeWindow(quote: string): ParsedTimeWindow {
  const lower = quote.toLowerCase();
  const cues = extractTimeCues(quote);

  let clockStart: number | null = null;
  let clockEnd: number | null = null;
  const clockPoints: number[] = [];

  for (let i = 0; i < lower.length; i += 1) {
    if (!isDigitCode(lower.charCodeAt(i))) continue;
    const before = i > 0 ? lower.charCodeAt(i - 1) : 0;
    if (!isWordBoundaryCode(before)) continue;
    const parsed = parseClockMinutesAt(lower, i);
    if (parsed) {
      clockPoints.push(parsed.minutes);
      i = parsed.end;
    }
  }

  if (clockPoints.length >= 2) {
    const hasRangeConnector =
      findWholePhrase(lower, 'to') !== -1 ||
      findWholePhrase(lower, 'until') !== -1 ||
      findWholePhrase(lower, 'and') !== -1 ||
      lower.indexOf('-') !== -1 ||
      lower.indexOf('\u2013') !== -1;
    if (hasRangeConnector) {
      clockStart = Math.min(clockPoints[0], clockPoints[1]);
      clockEnd = Math.max(clockPoints[0], clockPoints[1]);
    } else {
      clockStart = clockPoints[0];
      clockEnd = clockPoints[0];
    }
  } else if (clockPoints.length === 1) {
    clockStart = clockPoints[0];
    clockEnd = clockPoints[0];
  } else {
    const namedHours = parseNamedHourMinutes(lower);
    if (namedHours.length >= 2) {
      clockStart = Math.min(namedHours[0], namedHours[1]);
      clockEnd = Math.max(namedHours[0], namedHours[1]);
    } else if (namedHours.length === 1) {
      clockStart = namedHours[0];
      clockEnd = namedHours[0];
    }
  }

  let relativeDay: number | null = null;
  let weekday: number | null = null;
  let month: number | null = null;
  let sequenceRank: number | null = null;
  let hasPeriod = false;

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (PERIOD_WINDOWS.has(cue.normalized)) {
      const [pStart, pEnd] = PERIOD_WINDOWS.get(cue.normalized)!;
      hasPeriod = true;
      if (clockStart === null) {
        clockStart = pStart;
        clockEnd = pEnd;
      }
    }
    if (RELATIVE_DAY_RANKS.has(cue.normalized) && relativeDay === null) {
      relativeDay = RELATIVE_DAY_RANKS.get(cue.normalized)!;
    }
    if (WEEKDAY_RANKS.has(cue.normalized) && weekday === null) {
      weekday = WEEKDAY_RANKS.get(cue.normalized)!;
    }
    if (MONTH_RANKS.has(cue.normalized) && month === null) {
      month = MONTH_RANKS.get(cue.normalized)!;
    }
    if (cue.normalized === 'earlier' || cue.normalized === 'before') {
      sequenceRank = -1;
    } else if (cue.normalized === 'later' || cue.normalized === 'after') {
      sequenceRank = 1;
    }
  }

  const hasAnyCue =
    clockStart !== null ||
    relativeDay !== null ||
    weekday !== null ||
    month !== null ||
    sequenceRank !== null ||
    hasPeriod;

  return {
    hasAnyCue,
    clockStart,
    clockEnd,
    relativeDay,
    weekday,
    month,
    sequenceRank,
  };
}

function compareTimeWindows(a: ParsedTimeWindow, b: ParsedTimeWindow): TimeWindowRelation {
  if (!a.hasAnyCue && !b.hasAnyCue) return 'unanchored_both';
  if (!a.hasAnyCue || !b.hasAnyCue) return 'indeterminate';

  const compareClock = (): TimeWindowRelation | null => {
    if (a.clockStart === null || a.clockEnd === null || b.clockStart === null || b.clockEnd === null) {
      return null;
    }
    if (a.clockEnd < b.clockStart) return 'disjoint_a_before_b';
    if (b.clockEnd < a.clockStart) return 'disjoint_b_before_a';
    return 'overlapping';
  };

  if (a.month !== null && b.month !== null) {
    if (a.month < b.month) return 'disjoint_a_before_b';
    if (b.month < a.month) return 'disjoint_b_before_a';
    if (a.weekday !== null && b.weekday !== null) {
      if (a.weekday < b.weekday) return 'disjoint_a_before_b';
      if (b.weekday < a.weekday) return 'disjoint_b_before_a';
    }
    return compareClock() ?? 'overlapping';
  }

  if (a.weekday !== null && b.weekday !== null) {
    if (a.weekday < b.weekday) return 'disjoint_a_before_b';
    if (b.weekday < a.weekday) return 'disjoint_b_before_a';
    return compareClock() ?? 'overlapping';
  }

  if (a.relativeDay !== null && b.relativeDay !== null) {
    if (a.relativeDay < b.relativeDay) return 'disjoint_a_before_b';
    if (b.relativeDay < a.relativeDay) return 'disjoint_b_before_a';
    return compareClock() ?? 'overlapping';
  }

  const clockRel = compareClock();
  if (clockRel !== null) {
    // Reject mixed anchored calendar domain + clock domain when one side has a day/month and the other doesn't.
    const aHasCal = a.relativeDay !== null || a.weekday !== null || a.month !== null;
    const bHasCal = b.relativeDay !== null || b.weekday !== null || b.month !== null;
    if (aHasCal !== bHasCal) return 'indeterminate';
    return clockRel;
  }

  if (a.sequenceRank !== null && b.sequenceRank !== null && a.sequenceRank !== b.sequenceRank) {
    return a.sequenceRank < b.sequenceRank ? 'disjoint_a_before_b' : 'disjoint_b_before_a';
  }

  return 'indeterminate';
}

function normalizeVoiceLabel(speaker: string | null | undefined): string {
  const trimmed = speaker?.trim() ?? '';
  return trimmed || UNBOUND_NARRATOR_LABEL;
}

function normalizeSubjectKey(
  claim: ClaimRecord,
  voice: string,
  tables: WordTables,
): string {
  let raw = claim.subject?.trim() ?? '';
  if (!raw && claim.referents.length === 1) {
    raw = claim.referents[0].trim();
  }
  if (!raw) return '';
  let norm = collapseSpaces(raw.toLowerCase());
  for (let i = 0; i < LEADING_ARTICLES.length; i += 1) {
    if (norm.startsWith(LEADING_ARTICLES[i])) {
      norm = norm.slice(LEADING_ARTICLES[i].length);
      break;
    }
  }
  if (FIRST_PERSON_SUBJECT_TOKENS.has(norm) && voice !== UNBOUND_NARRATOR_LABEL) {
    return collapseSpaces(voice.toLowerCase());
  }
  const roleHit = lookupRoleWord(tables, norm) ?? lookupRoleWord(tables, stemClaimWord(norm));
  if (roleHit) {
    return roleHit.canonicalRole;
  }
  return norm;
}

const VERB_STEM_ALIASES: ReadonlyMap<string, string> = new Map([
  ['collaps', 'collapse'],
  ['ceas', 'cease'],
  ['dismantl', 'dismantle'],
  ['sank', 'sink'],
]);

function normalizeRelation(rawRelation: string): string {
  const raw = rawRelation.trim().toLowerCase();
  if (!raw) return 'stated';
  if (COPULA_FORMS.has(raw) || raw === 'be') return 'is';
  const direct = VERB_STEM_ALIASES.get(raw);
  if (direct) return direct;
  const rel = stemClaimWord(raw);
  if (!rel) return 'stated';
  if (COPULA_FORMS.has(rel) || rel === 'be') return 'is';
  return VERB_STEM_ALIASES.get(rel) ?? rel;
}

function hasNegativeUniversalCue(quote: string): boolean {
  const lower = quote.toLowerCase();
  if (findWholePhrase(lower, 'no one') !== -1 || findWholePhrase(lower, 'never again') !== -1) {
    return true;
  }
  const tokens = tokenizeClaimText(quote, { stem: false });
  for (let i = 0; i < tokens.length; i += 1) {
    if (NEGATIVE_UNIVERSAL_WORDS.has(tokens[i].lower)) return true;
  }
  return false;
}

function hasPositiveUniversalCue(quote: string): boolean {
  const lower = quote.toLowerCase();
  for (let i = 0; i < POSITIVE_UNIVERSAL_PHRASES.length; i += 1) {
    if (findWholePhrase(lower, POSITIVE_UNIVERSAL_PHRASES[i]) !== -1) return true;
  }
  const tokens = tokenizeClaimText(quote, { stem: false });
  for (let i = 0; i < tokens.length; i += 1) {
    if (POSITIVE_UNIVERSAL_WORDS.has(tokens[i].lower)) return true;
  }
  return false;
}

function hasUniversalRuleCue(quote: string): boolean {
  return hasNegativeUniversalCue(quote) || hasPositiveUniversalCue(quote);
}

function hasRecurrenceCue(quote: string): boolean {
  const lower = quote.toLowerCase();
  return findWholePhrase(lower, 'again') !== -1;
}

function hasEndedPhraseCue(quote: string): boolean {
  const lower = quote.toLowerCase();
  if (findWholePhrase(lower, 'no longer') !== -1) return true;
  if (findWholePhrase(lower, 'not anymore') !== -1) return true;
  if (findWholePhrase(lower, 'anymore') !== -1) return true;
  return false;
}

function findSlotMatchInQuote(quote: string, tables: WordTables): SlotValueMatch | null {
  if (!tables?.slotFamilyTable || tables.slotFamilyTable.size === 0) return null;
  const tokens = tokenizeClaimText(quote, { removeStopWords: false, stem: true, preservePronouns: false });
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const tok = tokens[i];
    if (tok.isStopWord || tok.isNegation) continue;
    const lowerHit = lookupSlotFamilyValue(tables, tok.lower);
    if (lowerHit) {
      return { ...lowerHit, matchedToken: tok.lower };
    }
    const stemHit = lookupSlotFamilyValue(tables, tok.stem);
    if (stemHit) {
      return { ...stemHit, matchedToken: tok.stem };
    }
  }
  return null;
}

function extractTargetTerms(
  quote: string,
  subjectKey: string,
  canonicalRel: string,
  extraExclude?: readonly string[],
): string[] {
  const subjectTerms = new Set(extractContentTerms(subjectKey));
  const exclude = new Set<string>(extraExclude ?? []);
  exclude.add(canonicalRel);
  const terms = extractContentTerms(quote);
  const unique = new Set<string>();
  for (let i = 0; i < terms.length; i += 1) {
    const term = terms[i];
    if (subjectTerms.has(term)) continue;
    if (exclude.has(term)) continue;
    if (NEGATION_WORDS.has(term)) continue;
    if (isTimeToken(term)) continue;
    if (term === 'i' || term === 'he' || term === 'she' || term === 'they' || term === 'we' || term === 'you') {
      continue;
    }
    unique.add(term);
  }
  return Array.from(unique).sort(compareCodeUnit);
}

function sameSortedTerms(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function hasAnyOverlap(a: readonly string[], b: readonly string[]): boolean {
  const setA = new Set(a);
  for (let i = 0; i < b.length; i += 1) {
    if (setA.has(b[i])) return true;
  }
  return false;
}

function isTerminalVitalityClaim(
  quote: string,
  canonicalRel: string,
  slot: SlotValueMatch | null,
  polarity: ClaimPolarity,
): boolean {
  if (polarity !== 'yes') return false;
  if (TERMINAL_VITALITY_VERBS.has(canonicalRel)) return true;
  if (slot && slot.familyId === 'vitality' && slot.canonicalValue === 'deceased') return true;
  const tokens = tokenizeClaimText(quote, { removeStopWords: true, stem: true });
  for (let i = 0; i < tokens.length; i += 1) {
    if (TERMINAL_VITALITY_VERBS.has(tokens[i].stem)) return true;
  }
  return false;
}

function isAliveOrActiveAfterDeath(
  quote: string,
  canonicalRel: string,
  slot: SlotValueMatch | null,
  polarity: ClaimPolarity,
): boolean {
  if (polarity !== 'yes') return false;
  if (slot && slot.familyId === 'vitality' && slot.canonicalValue === 'alive') return true;
  if (canonicalRel === 'is') {
    const rawTokens = tokenizeClaimText(quote, { removeStopWords: false, stem: false });
    for (let i = 0; i < rawTokens.length; i += 1) {
      if (!COPULA_FORMS.has(rawTokens[i].lower)) continue;
      for (let j = i + 1; j < Math.min(rawTokens.length, i + 3); j += 1) {
        const next = rawTokens[j].lower;
        if (PASSIVE_AFTER_DEATH_WORDS.has(next)) return false;
        if (next.endsWith('ed') && next.length > 4) return false;
        break;
      }
    }
    return false;
  }
  if (TERMINAL_VITALITY_VERBS.has(canonicalRel)) return false;
  if (PASSIVE_AFTER_DEATH_WORDS.has(canonicalRel)) return false;
  return canonicalRel !== 'stated';
}

function detectEndedStateTargetTerms(
  quote: string,
  subjectKey: string,
  canonicalRel: string,
): string[] | null {
  if (hasEndedPhraseCue(quote)) {
    const terms = extractTargetTerms(quote, subjectKey, canonicalRel, ['no', 'longer', 'anymore', 'not']);
    return terms.length > 0 ? terms : null;
  }
  if (ENDED_STATE_VERBS.has(canonicalRel)) {
    const terms = extractTargetTerms(quote, subjectKey, canonicalRel);
    return terms.length > 0 ? terms : null;
  }
  return null;
}

function extractCauseTerms(quote: string, canonicalRel: string): string[] {
  if (!FATE_CAUSE_VERBS.has(canonicalRel)) return [];
  const lower = quote.toLowerCase();
  let bestIdx = -1;
  let bestLen = 0;
  for (let i = 0; i < CAUSE_PHRASE_LEADERS.length; i += 1) {
    const leader = CAUSE_PHRASE_LEADERS[i];
    const idx = findWholePhrase(lower, leader);
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx || (idx === bestIdx && leader.length > bestLen))) {
      bestIdx = idx;
      bestLen = leader.length;
    }
  }
  if (bestIdx === -1) {
    // Check single-word prepositions from CAUSE_PREPOSITIONS
    const tokens = tokenizeClaimText(quote, { removeStopWords: false, stem: false });
    let foundPrep = false;
    const out = new Set<string>();
    for (let i = 0; i < tokens.length; i += 1) {
      if (!foundPrep && CAUSE_PREPOSITIONS.has(tokens[i].lower)) {
        foundPrep = true;
        continue;
      }
      if (!foundPrep) continue;
      const stem = stemClaimWord(tokens[i].lower);
      if (!tokens[i].isStopWord && !tokens[i].isNegation && !isTimeToken(stem)) {
        out.add(stem);
      }
    }
    return Array.from(out).sort(compareCodeUnit);
  }
  const tail = quote.slice(bestIdx + bestLen);
  const terms = extractContentTerms(tail);
  const out = new Set<string>();
  for (let i = 0; i < terms.length; i += 1) {
    const t = terms[i];
    if (!isTimeToken(t) && !NEGATION_WORDS.has(t)) {
      out.add(t);
    }
  }
  return Array.from(out).sort(compareCodeUnit);
}

function extractLocativePlaceTerms(quote: string, canonicalRel: string): string[] {
  if (!LOCATIVE_VERBS.has(canonicalRel)) return [];
  const rawTokens = tokenizeClaimText(quote, { removeStopWords: false, stem: false });
  const out = new Set<string>();
  for (let i = 0; i < rawTokens.length; i += 1) {
    if (!LOCATIVE_PREPOSITIONS.has(rawTokens[i].lower)) continue;
    let sawPlaceTerm = false;
    for (let j = i + 1; j < rawTokens.length; j += 1) {
      const tok = rawTokens[j];
      if (LOCATIVE_PREPOSITIONS.has(tok.lower)) break;
      if (tok.isStopWord || tok.isNegation) continue;
      const stem = stemClaimWord(tok.lower);
      if (isTimeToken(stem) || isTimeToken(tok.lower)) {
        if (!sawPlaceTerm) break;
        continue;
      }
      if (tok.lower === 'o' || tok.lower === 'clock') break;
      sawPlaceTerm = true;
      out.add(stem);
    }
    if (sawPlaceTerm) break;
  }
  return Array.from(out).sort(compareCodeUnit);
}

function resolveConflictOutcome(
  underlyingKind: Exclude<ContradictionKind, 'between_voices'>,
  isBetweenVoices: boolean,
): { kind: ContradictionKind; underlyingKind: Exclude<ContradictionKind, 'between_voices'> } {
  return {
    kind: isBetweenVoices ? 'between_voices' : underlyingKind,
    underlyingKind,
  };
}

/**
 * Re-derives evidence polarity strictly from text.
 * Treats incidental "without <noun>" clauses as positive action polarity while keeping
 * copula/stative "was without <noun>" and leading "without" as negative polarity.
 */
export function deriveTextPolarityForEvidence(text: string): ClaimPolarity {
  const det = detectWholeWordPolarity(text);
  if (det.negationTokens.length === 0) return 'yes';
  for (let i = 0; i < det.negationTokens.length; i += 1) {
    if (det.negationTokens[i] !== 'without') return 'no';
  }
  const tokens = tokenizeClaimText(text, { removeStopWords: false, stem: false });
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].lower !== 'without') continue;
    if (i === 0) return 'no';
    if (STATIVE_WITHOUT_PREDECESSORS.has(tokens[i - 1].lower)) return 'no';
  }
  return 'yes';
}

/**
 * Counts witnesses strictly by distinct normalized voice, never by passage count.
 * Polarity is re-derived strictly from each claim's quote text.
 */
export function countDistinctWitnessVoices(claims: readonly ClaimRecord[]): WitnessVoiceCount {
  const voiceCanonical = new Map<string, string>();
  const supportVoiceKeys = new Set<string>();
  const contraVoiceKeys = new Set<string>();
  let supportingPassageCount = 0;
  let contradictingPassageCount = 0;

  for (let i = 0; i < claims.length; i += 1) {
    const claim = claims[i];
    const voice = normalizeVoiceLabel(claim.speaker);
    const key = voice.toLowerCase();
    if (!voiceCanonical.has(key)) {
      voiceCanonical.set(key, voice);
    }
    const derivedPol = deriveTextPolarityForEvidence(claim.quote);
    if (derivedPol === 'no') {
      contraVoiceKeys.add(key);
      contradictingPassageCount += 1;
    } else {
      supportVoiceKeys.add(key);
      supportingPassageCount += 1;
    }
  }

  const voices = Array.from(voiceCanonical.values()).sort(compareCodeUnit);
  const supportingVoices = Array.from(supportVoiceKeys)
    .map((k) => voiceCanonical.get(k)!)
    .sort(compareCodeUnit);
  const contradictingVoices = Array.from(contraVoiceKeys)
    .map((k) => voiceCanonical.get(k)!)
    .sort(compareCodeUnit);

  return {
    voices,
    supportingVoices,
    contradictingVoices,
    distinctVoiceCount: voices.length,
    supportingPassageCount,
    contradictingPassageCount,
  };
}

/**
 * Assesses a pair of claims for contradiction strictly from text-derived polarity/modality.
 * Ignores caller-supplied claim.polarity and claim.mode labels entirely.
 */
export function assessClaimPairContradiction(
  claimA: ClaimRecord,
  claimB: ClaimRecord,
  options: ContradictionCheckOptions = {},
): ClaimPairAssessment {
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const derivedPolarityA = deriveTextPolarityForEvidence(claimA.quote);
  const derivedPolarityB = deriveTextPolarityForEvidence(claimB.quote);
  const modeA = classifyClaimMode(claimA.quote).mode;
  const modeB = classifyClaimMode(claimB.quote).mode;

  const voiceA = normalizeVoiceLabel(claimA.speaker);
  const voiceB = normalizeVoiceLabel(claimB.speaker);
  const isBetweenVoices = voiceA.toLowerCase() !== voiceB.toLowerCase();
  const attribution: ContradictionAttribution = isBetweenVoices
    ? 'competing_accounts'
    : 'unreliable_narration';

  const timeA = parseTimeWindow(claimA.quote);
  const timeB = parseTimeWindow(claimB.quote);
  const timeRelation = compareTimeWindows(timeA, timeB);

  const makeResult = (
    verdict: ContradictionVerdict,
    reason: string,
    slotFamily: string | null = null,
    underlyingKind: Exclude<ContradictionKind, 'between_voices'> | null = null,
  ): ClaimPairAssessment => {
    const resolved =
      verdict === 'CONFLICT' && underlyingKind
        ? resolveConflictOutcome(underlyingKind, isBetweenVoices)
        : { kind: null, underlyingKind: null };
    return {
      verdict,
      kind: resolved.kind,
      underlyingKind: resolved.underlyingKind,
      attribution,
      timeRelation,
      claimAId: claimA.claimId,
      claimBId: claimB.claimId,
      voiceA,
      voiceB,
      derivedPolarityA,
      derivedPolarityB,
      reason,
      slotFamily,
    };
  };

  if (modeA !== 'fact' || modeB !== 'fact') {
    return makeResult('COMPATIBLE', 'non_fact_mode');
  }

  const subjectA = normalizeSubjectKey(claimA, voiceA, tables);
  const subjectB = normalizeSubjectKey(claimB, voiceB, tables);
  if (!subjectA || !subjectB || subjectA !== subjectB) {
    return makeResult('COMPATIBLE', 'different_subject');
  }

  const relA = normalizeRelation(claimA.relation);
  const relB = normalizeRelation(claimB.relation);
  const slotA = findSlotMatchInQuote(claimA.quote, tables);
  const slotB = findSlotMatchInQuote(claimB.quote, tables);

  // 1. Terminal vitality / ended-state then recurs
  const aTerminal = isTerminalVitalityClaim(claimA.quote, relA, slotA, derivedPolarityA);
  const bTerminal = isTerminalVitalityClaim(claimB.quote, relB, slotB, derivedPolarityB);
  const aActiveAfterDeath = isAliveOrActiveAfterDeath(claimA.quote, relA, slotA, derivedPolarityA);
  const bActiveAfterDeath = isAliveOrActiveAfterDeath(claimB.quote, relB, slotB, derivedPolarityB);

  if ((aTerminal && bActiveAfterDeath) || (bTerminal && aActiveAfterDeath)) {
    const endedIsA = aTerminal;
    const activeQuote = endedIsA ? claimB.quote : claimA.quote;
    const endedOrder = endedIsA ? claimA.storyOrder : claimB.storyOrder;
    const activeOrder = endedIsA ? claimB.storyOrder : claimA.storyOrder;
    const endedBeforeActive =
      (endedIsA && timeRelation === 'disjoint_a_before_b') ||
      (!endedIsA && timeRelation === 'disjoint_b_before_a');
    const activeBeforeEnded =
      (endedIsA && timeRelation === 'disjoint_b_before_a') ||
      (!endedIsA && timeRelation === 'disjoint_a_before_b');

    if (endedBeforeActive || (hasRecurrenceCue(activeQuote) && endedOrder < activeOrder)) {
      return makeResult('CONFLICT', 'terminal_state_then_active', 'vitality', 'state_ended_then_recurs');
    }
    if (activeBeforeEnded) {
      return makeResult('COMPATIBLE', 'state_transition_ordered', 'vitality');
    }
    if (timeRelation === 'overlapping') {
      return makeResult('CONFLICT', 'conflicting_vitality_overlap', 'vitality', 'opposite_claims');
    }
    return makeResult('UNKNOWN', 'indistinguishable_time_order', 'vitality');
  }

  const endedTermsA = detectEndedStateTargetTerms(claimA.quote, subjectA, relA);
  const endedTermsB = detectEndedStateTargetTerms(claimB.quote, subjectB, relB);
  const aEndedRecurredByB =
    endedTermsA !== null &&
    endedTermsB === null &&
    derivedPolarityB === 'yes' &&
    hasAnyOverlap(endedTermsA, extractTargetTerms(claimB.quote, subjectB, 'stated'));
  const bEndedRecurredByA =
    endedTermsB !== null &&
    endedTermsA === null &&
    derivedPolarityA === 'yes' &&
    hasAnyOverlap(endedTermsB, extractTargetTerms(claimA.quote, subjectA, 'stated'));

  if (aEndedRecurredByB || bEndedRecurredByA) {
    const endedIsA = aEndedRecurredByB;
    const activeQuote = endedIsA ? claimB.quote : claimA.quote;
    const endedOrder = endedIsA ? claimA.storyOrder : claimB.storyOrder;
    const activeOrder = endedIsA ? claimB.storyOrder : claimA.storyOrder;
    const endedBeforeActive =
      (endedIsA && timeRelation === 'disjoint_a_before_b') ||
      (!endedIsA && timeRelation === 'disjoint_b_before_a');
    const activeBeforeEnded =
      (endedIsA && timeRelation === 'disjoint_b_before_a') ||
      (!endedIsA && timeRelation === 'disjoint_a_before_b');

    if (endedBeforeActive || (hasRecurrenceCue(activeQuote) && endedOrder < activeOrder)) {
      return makeResult('CONFLICT', 'state_ended_then_recurs', null, 'state_ended_then_recurs');
    }
    if (activeBeforeEnded) {
      return makeResult('COMPATIBLE', 'state_transition_ordered');
    }
    if (timeRelation === 'overlapping') {
      return makeResult('CONFLICT', 'ended_state_overlaps_active', null, 'opposite_claims');
    }
    return makeResult('UNKNOWN', 'indistinguishable_time_order');
  }

  const isRulePair = hasUniversalRuleCue(claimA.quote) || hasUniversalRuleCue(claimB.quote);

  const resolveByRuleOrTime = (
    reasonConflict: string,
    slotFamily: string | null,
    requireExplicitOverlap = false,
  ): ClaimPairAssessment => {
    if (isRulePair) {
      return makeResult('CONFLICT', reasonConflict, slotFamily, 'rule_vs_instance');
    }
    if (timeRelation === 'overlapping') {
      return makeResult('CONFLICT', reasonConflict, slotFamily, 'opposite_claims');
    }
    if (timeRelation === 'unanchored_both') {
      if (requireExplicitOverlap) {
        return makeResult('UNKNOWN', 'indistinguishable_time_window', slotFamily);
      }
      return makeResult('CONFLICT', reasonConflict, slotFamily, 'opposite_claims');
    }
    if (timeRelation === 'indeterminate') {
      return makeResult('UNKNOWN', 'indistinguishable_time_window', slotFamily);
    }
    return makeResult('COMPATIBLE', 'disjoint_time_windows', slotFamily);
  };

  // 2. Slot-family conflict (mutually exclusive canonical values via slotFamilyTable)
  if (slotA && slotB && slotA.familyId === slotB.familyId && slotA.mutuallyExclusive) {
    let objectsCompatible = true;
    const isTransitiveSlotA = relA !== 'is' && stemClaimWord(relA) === stemClaimWord(slotA.matchedToken);
    const isTransitiveSlotB = relB !== 'is' && stemClaimWord(relB) === stemClaimWord(slotB.matchedToken);
    if (isTransitiveSlotA || isTransitiveSlotB) {
      const objA = extractTargetTerms(claimA.quote, subjectA, relA, [slotA.matchedToken, slotA.canonicalValue]);
      const objB = extractTargetTerms(claimB.quote, subjectB, relB, [slotB.matchedToken, slotB.canonicalValue]);
      if (objA.length > 0 && objB.length > 0) {
        objectsCompatible = sameSortedTerms(objA, objB);
      }
    }

    if (objectsCompatible) {
      const oppositeSameValue =
        slotA.canonicalValue === slotB.canonicalValue && derivedPolarityA !== derivedPolarityB;
      const mutuallyExclusiveValues =
        slotA.canonicalValue !== slotB.canonicalValue &&
        derivedPolarityA === 'yes' &&
        derivedPolarityB === 'yes';

      if (oppositeSameValue || mutuallyExclusiveValues) {
        return resolveByRuleOrTime(
          oppositeSameValue ? 'opposite_polarity_same_slot' : 'incompatible_slot_value',
          slotA.familyId,
        );
      }
    }
  }

  // 3. Same-relation opposite polarity (works with or without wordTables)
  if (relA === relB && derivedPolarityA !== derivedPolarityB) {
    const termsA = extractTargetTerms(claimA.quote, subjectA, relA);
    const termsB = extractTargetTerms(claimB.quote, subjectB, relB);
    if (sameSortedTerms(termsA, termsB)) {
      return resolveByRuleOrTime('opposite_polarity_same_claim', slotA?.familyId ?? null);
    }
  }

  // 4. Fate / Cause single-valued conflict (e.g. collapsed from frost vs collapsed from sabotage)
  if (
    relA === relB &&
    FATE_CAUSE_VERBS.has(relA) &&
    derivedPolarityA === 'yes' &&
    derivedPolarityB === 'yes'
  ) {
    const causeA = extractCauseTerms(claimA.quote, relA);
    const causeB = extractCauseTerms(claimB.quote, relB);
    if (causeA.length > 0 && causeB.length > 0 && !hasAnyOverlap(causeA, causeB)) {
      if (SINGLE_EVENT_FATE_VERBS.has(relA)) {
        return makeResult('CONFLICT', 'conflicting_fate_cause', 'fate_cause', 'opposite_claims');
      }
      return resolveByRuleOrTime('conflicting_fate_cause', 'fate_cause');
    }
  }

  // 5. Single-valued locative conflict at overlapping time
  if (
    LOCATIVE_VERBS.has(relA) &&
    LOCATIVE_VERBS.has(relB) &&
    derivedPolarityA === 'yes' &&
    derivedPolarityB === 'yes'
  ) {
    const placeA = extractLocativePlaceTerms(claimA.quote, relA);
    const placeB = extractLocativePlaceTerms(claimB.quote, relB);
    if (placeA.length > 0 && placeB.length > 0 && !hasAnyOverlap(placeA, placeB)) {
      return resolveByRuleOrTime('conflicting_location_time_window', 'location', true);
    }
  }

  return makeResult('COMPATIBLE', 'no_opposition');
}

/**
 * Checks all unique claim pairs for contradictions deterministically without mutating canon.
 * Emits staged conflict notes linking both sentences and counts witnesses strictly by voice.
 */
export function checkClaimContradictions(
  claims: readonly ClaimRecord[],
  options: ContradictionCheckOptions = {},
): ContradictionCheckResult {
  const tables = options.wordTables ?? EMPTY_WORD_TABLES;
  const sorted = [...claims].sort((a, b) => {
    if (a.storyOrder !== b.storyOrder) return a.storyOrder - b.storyOrder;
    return compareCodeUnit(a.claimId, b.claimId);
  });

  const assessments: ClaimPairAssessment[] = [];
  const conflicts: StagedConflictNote[] = [];
  const unknowns: ClaimPairAssessment[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const claimA = sorted[i];
      const claimB = sorted[j];
      const assessment = assessClaimPairContradiction(claimA, claimB, options);
      assessments.push(assessment);

      if (assessment.verdict === 'CONFLICT' && assessment.kind && assessment.underlyingKind) {
        const subject = normalizeSubjectKey(claimA, assessment.voiceA, tables) || 'unknown';
        const slot = assessment.slotFamily ?? normalizeRelation(claimA.relation);
        const voicesSorted = Array.from(new Set([assessment.voiceA, assessment.voiceB])).sort(
          compareCodeUnit,
        );
        const summary =
          assessment.kind === 'between_voices'
            ? `Competing accounts between ${voicesSorted[0]} and ${voicesSorted[1]} on ${subject} (${slot}): "${claimA.quote}" vs "${claimB.quote}"`
            : `Unreliable narration (${assessment.kind}) by ${assessment.voiceA} on ${subject} (${slot}): "${claimA.quote}" vs "${claimB.quote}"`;

        conflicts.push({
          noteId: `conflict:${claimA.claimId}:${claimB.claimId}`,
          verdict: 'CONFLICT',
          kind: assessment.kind,
          underlyingKind: assessment.underlyingKind,
          attribution: assessment.attribution,
          timeRelation: assessment.timeRelation,
          subject,
          slot,
          slotFamily: assessment.slotFamily,
          claimAId: claimA.claimId,
          claimBId: claimB.claimId,
          passageAId: claimA.passageId,
          passageBId: claimB.passageId,
          voiceA: assessment.voiceA,
          voiceB: assessment.voiceB,
          quoteA: claimA.quote,
          quoteB: claimB.quote,
          derivedPolarityA: assessment.derivedPolarityA,
          derivedPolarityB: assessment.derivedPolarityB,
          voices: voicesSorted,
          distinctVoiceCount: voicesSorted.length,
          summary,
          reason: assessment.reason,
          staged: true,
          canonWrite: false,
        });
      } else if (assessment.verdict === 'UNKNOWN') {
        unknowns.push(assessment);
      }
    }
  }

  const verdict: ContradictionVerdict =
    conflicts.length > 0 ? 'CONFLICT' : unknowns.length > 0 ? 'UNKNOWN' : 'COMPATIBLE';

  return {
    verdict,
    conflicts,
    unknowns,
    assessments,
    witnessSummary: countDistinctWitnessVoices(sorted),
    checkedClaimCount: sorted.length,
    canonWrite: false,
    staged: true,
  };
}

/**
 * Extracts Heimdall-visible claims from raw passages and checks them for contradictions.
 * Zero canon writes; sealed passages are excluded before extraction when observerRole is set.
 */
export function checkPassageContradictions(
  passages: readonly ReasoningPassageInput[],
  options: PassageContradictionCheckOptions = {},
): ContradictionCheckResult {
  const extracted = extractClaimsFromPassages(passages, options);
  return checkClaimContradictions(extracted.claims, { wordTables: options.wordTables });
}

export const DEFAULT_MAX_OPEN_FORKS_PER_CONTAINER = 8 as const;

export type DialecticalForkStatus = 'open' | 'resolved' | 'superseded';

export interface DialecticalForkBranch {
  readonly branchId: string;
  readonly status: DialecticalForkStatus;
  readonly claimId: string;
  readonly voice: string;
  readonly quote: string;
  readonly containerId: string;
  readonly boundary?: CoreNodeBoundary;
  readonly sourceFamilyIds: readonly string[];
  readonly distinctSourceFamilyCount: number;
  readonly overlay: LexicalOverlayView;
}

export interface DialecticalFork {
  readonly forkId: string;
  readonly containerId: string;
  readonly lcaContainerId: string | null;
  readonly status: DialecticalForkStatus;
  readonly divergencePoint: string;
  readonly discriminatingTestSlot: string;
  readonly branchA: DialecticalForkBranch;
  readonly branchB: DialecticalForkBranch;
  readonly resolutionReceiptId: string | null;
  readonly winningBranchId: string | null;
}

export interface BuildDialecticalForksOptions {
  readonly conflicts: readonly StagedConflictNote[];
  readonly baseLexicon: YggdrasilLexicalGraph;
  readonly containerId?: string;
  readonly observerClearance?: FieldVisibility;
  readonly maxOpenForks?: number;
  readonly existingOpenForkCount?: number;
  readonly parentOf?: (containerId: string) => string | null;
  readonly branchMetaByClaimId?: Readonly<Record<string, {
    readonly containerId?: string;
    readonly boundary?: CoreNodeBoundary;
    readonly actorKind?: CreditActorKind;
    readonly modelOrAuthorTag?: string;
    readonly synsets?: readonly LexicalSynsetNode[];
  }>>;
}

export interface BuildDialecticalForksResult {
  readonly forks: readonly DialecticalFork[];
  readonly skippedByCapCount: number;
  readonly visibilityDigest: string;
}

function hashForkDigest(text: string): string {
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x01000193 | 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i * 17) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Wave W4 Frontier Leap 4: Represents unresolved contradictions as first-class
 * `DialecticalFork` objects pairing two isolated `LexicalOverlayView` hypothesis branches
 * sharing an immutable base spine. Enforces strict LCA clearance non-interference,
 * `maxOpenForks` cap (default 8, 0 disables), and zero averaged scores.
 */
export function buildDialecticalForksForContradictions(
  options: BuildDialecticalForksOptions,
): BuildDialecticalForksResult {
  const containerId = sanitizeCreditKey(options.containerId ?? 'container:default') || 'container:default';
  const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
  const maxOpenForks = Math.max(
    0,
    Math.min(DEFAULT_MAX_OPEN_FORKS_PER_CONTAINER, Math.trunc(options.maxOpenForks ?? DEFAULT_MAX_OPEN_FORKS_PER_CONTAINER)),
  );
  const existingOpen = Math.max(0, Math.trunc(options.existingOpenForkCount ?? 0));
  const availableSlots = Math.max(0, maxOpenForks - existingOpen);

  if (maxOpenForks === 0 || options.conflicts.length === 0) {
    return {
      forks: [],
      skippedByCapCount: 0,
      visibilityDigest: hashForkDigest(`${containerId}|${observerClearance}|forks=0`),
    };
  }

  const metaMap = options.branchMetaByClaimId ?? {};
  const sortedConflicts = options.conflicts
    .slice()
    .sort((a, b) => compareCodeUnit(a.noteId, b.noteId));

  const forks: DialecticalFork[] = [];
  let skippedByCapCount = 0;

  for (let i = 0; i < sortedConflicts.length; i += 1) {
    const c = sortedConflicts[i];
    const metaA = Object.prototype.hasOwnProperty.call(metaMap, c.claimAId) ? metaMap[c.claimAId] : undefined;
    const metaB = Object.prototype.hasOwnProperty.call(metaMap, c.claimBId) ? metaMap[c.claimBId] : undefined;
    const bndA = metaA?.boundary;
    const bndB = metaB?.boundary;

    // Strict non-interference: lower-clearance callers see zero trace of sealed/author-only forks.
    if (
      !isContainerBoundaryVisibleToObserver(bndA, observerClearance) ||
      !isContainerBoundaryVisibleToObserver(bndB, observerClearance)
    ) {
      continue;
    }

    if (forks.length >= availableSlots) {
      skippedByCapCount += 1;
      continue;
    }

    const cIdA = sanitizeCreditKey(metaA?.containerId ?? containerId) || containerId;
    const cIdB = sanitizeCreditKey(metaB?.containerId ?? containerId) || containerId;
    const lcaContainerId = typeof options.parentOf === 'function'
      ? findLowestCommonAncestor(cIdA, cIdB, options.parentOf).lcaId
      : (cIdA === cIdB ? cIdA : null);

    const sfA = deriveWriteBoundarySourceFamilyId({
      actorKind: metaA?.actorKind ?? 'user',
      containerId: cIdA,
      modelOrAuthorTag: metaA?.modelOrAuthorTag ?? c.voiceA,
    });
    const sfB = deriveWriteBoundarySourceFamilyId({
      actorKind: metaB?.actorKind ?? 'user',
      containerId: cIdB,
      modelOrAuthorTag: metaB?.modelOrAuthorTag ?? c.voiceB,
    });

    const overlayA = new LexicalOverlayView(options.baseLexicon, {
      observerClearance,
      containerId: `${cIdA}:fork:${c.claimAId}`,
      ...(bndA ? { boundary: bndA } : {}),
    });
    const overlayB = new LexicalOverlayView(options.baseLexicon, {
      observerClearance,
      containerId: `${cIdB}:fork:${c.claimBId}`,
      ...(bndB ? { boundary: bndB } : {}),
    });
    if (metaA?.synsets && metaA.synsets.length > 0) {
      overlayA.registerSynsetOverlay(metaA.synsets, { overwriteExisting: false });
    }
    if (metaB?.synsets && metaB.synsets.length > 0) {
      overlayB.registerSynsetOverlay(metaB.synsets, { overwriteExisting: false });
    }

    const divergencePoint = `${c.subject}:${c.slotFamily ?? c.slot}:${c.underlyingKind}`;
    const discriminatingTestSlot = `probe:${c.subject}.${c.slotFamily ?? c.slot}`;
    const forkId = `fork:${hashForkDigest(`${containerId}|${c.claimAId}|${c.claimBId}`)}`;

    forks.push({
      forkId,
      containerId,
      lcaContainerId,
      status: 'open',
      divergencePoint,
      discriminatingTestSlot,
      branchA: {
        branchId: `${forkId}:A`,
        status: 'open',
        claimId: c.claimAId,
        voice: c.voiceA,
        quote: c.quoteA,
        containerId: cIdA,
        ...(bndA ? { boundary: bndA } : {}),
        sourceFamilyIds: [sfA],
        distinctSourceFamilyCount: 1,
        overlay: overlayA,
      },
      branchB: {
        branchId: `${forkId}:B`,
        status: 'open',
        claimId: c.claimBId,
        voice: c.voiceB,
        quote: c.quoteB,
        containerId: cIdB,
        ...(bndB ? { boundary: bndB } : {}),
        sourceFamilyIds: [sfB],
        distinctSourceFamilyCount: 1,
        overlay: overlayB,
      },
      resolutionReceiptId: null,
      winningBranchId: null,
    });
  }

  const digestPayload = [
    `${containerId}|${observerClearance}|forks=${forks.length}`,
    ...forks.map((f) => `${f.forkId}:${f.lcaContainerId ?? 'null'}:${f.divergencePoint}:${f.branchA.sourceFamilyIds.join(',')}:${f.branchB.sourceFamilyIds.join(',')}`),
  ].join('|');

  return {
    forks,
    skippedByCapCount,
    visibilityDigest: hashForkDigest(digestPayload),
  };
}

/**
 * Resolves a `DialecticalFork` strictly on a discriminating receipt ID or explicit human ruling,
 * archiving the losing branch as `superseded` (never silently deleted or averaged).
 */
export function resolveDialecticalFork(
  fork: DialecticalFork,
  resolution: {
    readonly winningBranchId: string;
    readonly evidenceReceiptId?: string;
    readonly humanApproved?: boolean;
  },
): { readonly ok: true; readonly fork: DialecticalFork } | { readonly ok: false; readonly reason: string } {
  const hasReceipt = typeof resolution.evidenceReceiptId === 'string' && resolution.evidenceReceiptId.trim().length > 0;
  if (!hasReceipt && resolution.humanApproved !== true) {
    return {
      ok: false,
      reason: 'Resolving a DialecticalFork requires a discriminating evidenceReceiptId or explicit humanApproved=true.',
    };
  }
  const winIsA = resolution.winningBranchId === fork.branchA.branchId;
  const winIsB = resolution.winningBranchId === fork.branchB.branchId;
  if (!winIsA && !winIsB) {
    return { ok: false, reason: `Unknown winningBranchId "${resolution.winningBranchId}".` };
  }
  return {
    ok: true,
    fork: {
      ...fork,
      status: 'resolved',
      resolutionReceiptId: hasReceipt ? sanitizeCreditKey(resolution.evidenceReceiptId!) : 'human:approved',
      winningBranchId: resolution.winningBranchId,
      branchA: { ...fork.branchA, status: winIsA ? 'resolved' : 'superseded' },
      branchB: { ...fork.branchB, status: winIsB ? 'resolved' : 'superseded' },
    },
  };
}
