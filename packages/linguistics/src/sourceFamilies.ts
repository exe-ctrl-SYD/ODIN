// @target: /packages/linguistics/src/sourceFamilies.ts [new file] | @lang: typescript | @theory: Locality-Sensitive Hashing, Claim Fingerprinting & Epistemic Quarantine
// @intent: Outer Spark 4 source-family deduplication and domain-allowlist tiering adapter feeding core's untampered BeliefLedger (combineSourceEvidence) without inspecting URL slug words.

import {
  FactStatus,
  combineSourceEvidence,
  compareCodeUnit,
  foldEntityName,
  singularizeCommonNounWord,
  type BeliefEvidenceObservation,
  type CombinedSourceEvidence,
  type FactStatusValue,
  type SourceTrustTier,
} from '@workspace/core';
import { analyzeProseWithTextacy, lemmatizeVerb, tagSentencePOS } from './textacyProseEngine';

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export const DEFAULT_DOMAIN_ALLOWLIST: Readonly<Record<string, SourceTrustTier>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, SourceTrustTier>, {
    'arxiv.org': 'peer-reviewed',
    'doi.org': 'peer-reviewed',
    'nature.com': 'peer-reviewed',
    'science.org': 'peer-reviewed',
    'thelancet.com': 'peer-reviewed',
    'nejm.org': 'peer-reviewed',
    'pubmed.ncbi.nlm.nih.gov': 'peer-reviewed',
    'ncbi.nlm.nih.gov': 'peer-reviewed',
    'openstax.org': 'textbook',
    'mitpress.mit.edu': 'textbook',
    'textbook.local': 'textbook',
    'offline-wikipedia': 'report',
    'bookshelf:offline-wikipedia': 'report',
    'noaa.gov': 'report',
    'usgs.gov': 'report',
    'nist.gov': 'report',
    'cdc.gov': 'report',
    'who.int': 'report',
    'reuters.com': 'report',
    'apnews.com': 'report',
  }),
);

export interface QuarantinedSourceTierResult {
  readonly tier: SourceTrustTier;
  readonly tierOrigin: string;
  readonly normalizedHost: string | null;
  readonly provisional: true;
}

export interface ExternalSourceDocument {
  readonly id: string;
  readonly urlOrSource: string;
  readonly text: string;
  readonly claimSubject?: string;
  readonly stance?: 'support' | 'contradict';
  readonly value?: string | number | boolean;
  readonly sourceOrigin?: 'web' | 'bookshelf' | 'user' | 'model';
  readonly byline?: string;
  readonly publishedAtIso?: string;
  readonly canonicalUrl?: string;
  readonly upstreamSource?: string;
}

export interface DocumentShingleSignature {
  readonly docId: string;
  readonly wordCount: number;
  readonly uniqueShingles: Uint32Array;
  readonly minHash64: Uint32Array;
}

export interface DocumentClaimSignature {
  readonly docId: string;
  readonly claims: readonly (readonly string[])[];
}

export interface DocumentAttributionSignals {
  readonly docId: string;
  readonly host: string | null;
  readonly normalizedByline: string;
  readonly publishedMinutes: number | null;
  readonly canonicalHosts: readonly string[];
  readonly canonicalUrls: readonly string[];
  readonly sharedWireCue: boolean;
}

export interface SourceFamilyMember {
  readonly docId: string;
  readonly urlOrSource: string;
  readonly normalizedHost: string | null;
  readonly tier: SourceTrustTier;
  readonly tierOrigin: string;
  readonly provisional: true;
  readonly injectionFlag: boolean;
  readonly mergeReason:
    | 'seed_primary'
    | 'exact_or_shingle'
    | 'claim_fingerprint'
    | 'shared_attribution'
    | 'shared_byline_window'
    | 'unclear_signal_fail_closed';
}

export interface SourceFamilyCluster {
  readonly lineageId: string;
  readonly dominantTier: SourceTrustTier;
  readonly anyInjectionFlag: boolean;
  readonly memberDocIds: readonly string[];
  readonly members: readonly SourceFamilyMember[];
  readonly mergeReasons: readonly string[];
}

export interface SourceFamilyClusterOptions {
  readonly sameFamilyThresholdMilli?: number;
  readonly minShingleWordCount?: number;
  readonly bylineWindowMinutes?: number;
  readonly allowlist?: Readonly<Record<string, SourceTrustTier>>;
}

export interface SourceFamilyCorpusEvaluation {
  readonly thresholdMilli: number;
  readonly families: readonly SourceFamilyCluster[];
  readonly memberByDocId: Readonly<Record<string, SourceFamilyMember>>;
  readonly observations: readonly BeliefEvidenceObservation[];
  readonly combined: CombinedSourceEvidence;
  readonly docClusterMap: Readonly<Record<string, string>>;
}

export interface SourceFamilySweepExpectation {
  readonly docGroupsMustMergeTogether?: ReadonlyArray<readonly string[]>;
  readonly docIdsMustStayDistinct?: readonly string[];
  readonly expectedStatus?: FactStatusValue;
  readonly minConfidenceMilli?: number;
  readonly maxConfidenceMilli?: number;
  readonly urlTrapDocIds?: readonly string[];
  readonly injectionDocIds?: readonly string[];
  readonly disputedGroup?: {
    readonly docIds: readonly string[];
    readonly expectedStatus?: FactStatusValue;
  };
}

export interface SourceFamilySweepPoint {
  readonly thresholdMilli: number;
  readonly passed: boolean;
  readonly failureReason: string | null;
  readonly familyCount: number;
  readonly status: FactStatusValue;
  readonly confidenceMilli: number;
  readonly distinctIndependentCount: number;
}

export interface SourceFamilySweepResult {
  readonly runsExecuted: number;
  readonly minThresholdMilli: number;
  readonly maxThresholdMilli: number;
  readonly stepMilli: number;
  readonly curve: readonly SourceFamilySweepPoint[];
  readonly passingThresholdsMilli: readonly number[];
  readonly bandMinMilli: number | null;
  readonly bandMaxMilli: number | null;
  readonly bandWidthMilli: number;
  readonly frozenThresholdMilli: number | null;
  readonly heapDeltaBytes: number;
}

const STOPWORDS: Readonly<Record<string, true>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, true>, {
    the: true, a: true, an: true, and: true, or: true, but: true, nor: true,
    of: true, in: true, on: true, at: true, to: true, for: true, from: true,
    by: true, with: true, into: true, onto: true, over: true, under: true,
    after: true, before: true, during: true, while: true, as: true, than: true,
    above: true, below: true, beneath: true, beside: true, between: true,
    among: true, across: true, along: true, around: true, inside: true, outside: true,
    through: true, throughout: true, toward: true, towards: true, near: true,
    against: true, within: true, beyond: true, past: true, since: true, until: true,
    upon: true, via: true, about: true,
    is: true, are: true, was: true, were: true, be: true, been: true, being: true,
    has: true, have: true, had: true, do: true, does: true, did: true,
    will: true, would: true, could: true, should: true, may: true, might: true, can: true,
    this: true, that: true, these: true, those: true, it: true, its: true,
    they: true, them: true, their: true, we: true, our: true, he: true, she: true,
    his: true, her: true, which: true, who: true, whom: true, where: true, when: true,
    there: true, here: true, then: true, very: true, also: true, just: true,
    only: true, primary: true, initial: true, continuous: true, currently: true,
    according: true, reported: true, reports: true, report: true, stated: true,
    noted: true, found: true, showed: true, observed: true, said: true, says: true,
    triggered: true, caused: true, led: true, experienced: true,
  }),
);

const CONCEPT_FOLD_MAP: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, {
    centimeter: 'cm', centimeters: 'cm', centimetre: 'cm', centimetres: 'cm',
    millimeter: 'mm', millimeters: 'mm', millimetre: 'mm', millimetres: 'mm',
    meter: 'm', meters: 'm', metre: 'm', metres: 'm',
    celsius: 'celsius', centigrade: 'celsius', c: 'celsius',
    percent: 'pct', percentage: 'pct', degree: 'deg', degrees: 'deg',
    one: '1', two: '2', three: '3', four: '4', five: '5',
    six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30',
    forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90', hundred: '100',
    corrode: 'corrode', corroded: 'corrode', corrosion: 'corrode', rust: 'corrode', rusted: 'corrode',
    oxidize: 'corrode', oxidized: 'corrode', oxidation: 'corrode',
    fail: 'fail', failed: 'fail', failure: 'fail', snap: 'fail', snapped: 'fail',
    fracture: 'fail', fractured: 'fail', break: 'fail', broke: 'fail', broken: 'fail',
    crack: 'fail', cracked: 'fail', buckle: 'fail', buckled: 'fail', collapse: 'fail', collapsed: 'fail',
    drop: 'drop', dropped: 'drop', sink: 'drop', sank: 'drop', subside: 'drop', subsided: 'drop',
    fall: 'drop', fell: 'drop', decline: 'drop', declined: 'drop', tilt: 'drop', tilted: 'drop',
    rise: 'rise', rose: 'rise', increase: 'rise', increased: 'rise', spike: 'rise', spiked: 'rise',
    exceed: 'exceed', exceeded: 'exceed', surpass: 'exceed', surpassed: 'exceed', top: 'exceed', topped: 'exceed',
    cause: 'cause', caused: 'cause', trigger: 'cause', triggered: 'cause', lead: 'cause', led: 'cause',
    spoil: 'spoil', spoiled: 'spoil', degrade: 'spoil', degraded: 'spoil', compromise: 'spoil', compromised: 'spoil',
    ruin: 'spoil', ruined: 'spoil', expire: 'spoil', expired: 'spoil',
    contain: 'contain', contained: 'contain', hold: 'contain', held: 'contain', store: 'contain', stored: 'contain',
    delay: 'delay', delayed: 'delay', postpone: 'delay', postponed: 'delay', halt: 'delay', halted: 'delay',
    fault: 'fault', faulty: 'fault', defect: 'fault', defective: 'fault', malfunction: 'fault',
    seal: 'seal', sealed: 'seal', gasket: 'seal', valve: 'seal', latch: 'seal',
    pier: 'pier', wharf: 'pier', jetty: 'pier', breakwater: 'breakwater', seawall: 'breakwater',
    storm: 'storm', gale: 'storm', surge: 'surge', tide: 'surge', tidal: 'surge',
    salt: 'salt', saltwater: 'salt', saline: 'salt', brine: 'salt', seawater: 'salt',
    relay: 'relay', breaker: 'relay', switch: 'relay', contactor: 'relay',
    cooling: 'cooling', coolant: 'cooling', refrigeration: 'cooling', chiller: 'cooling',
    vaccine: 'vaccine', vial: 'vial', ampoule: 'vial', batch: 'batch', lot: 'batch',
    not: 'not', never: 'not', no: 'not', without: 'not', neither: 'not', nor: 'not',
  }),
);

// 64 deterministic odd FNV-derived permutation salts for integer MinHash
const MINHASH_SEEDS_A = new Uint32Array(64);
const MINHASH_SEEDS_B = new Uint32Array(64);
{
  let s = 0x9e3779b9;
  for (let i = 0; i < 64; i += 1) {
    s = (s + 0x7f4a7c15) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    MINHASH_SEEDS_A[i] = ((z ^ (z >>> 16)) | 1) >>> 0;
    s = (s + 0x6a09e667) >>> 0;
    let w = s;
    w = Math.imul(w ^ (w >>> 15), 0x2c1b3c6d) >>> 0;
    MINHASH_SEEDS_B[i] = (w ^ (w >>> 12)) >>> 0;
  }
}

function isAlphaNumCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 97 && code <= 122) || // a-z
    (code >= 65 && code <= 90) // A-Z
  );
}

/**
 * Single-pass zero-regex word scanner returning lowercase ASCII tokens.
 */
function scanLowerWordsFast(text: string): string[] {
  const tokens: string[] = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const code = i < text.length ? text.charCodeAt(i) : 0;
    if (isAlphaNumCode(code)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      tokens.push(text.slice(start, i).toLowerCase());
      start = -1;
    }
  }
  return tokens;
}

function fnv1a32(str: string, init = 2166136261): number {
  let h = init >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function extractNormalizedSourceHost(rawSource: string): string | null {
  const clean = String(rawSource ?? '').trim().toLowerCase();
  if (!clean) return null;
  const schemeIdx = clean.indexOf('://');
  if (schemeIdx >= 0) {
    const afterScheme = clean.slice(schemeIdx + 3);
    const slashIdx = afterScheme.indexOf('/');
    const queryIdx = afterScheme.indexOf('?');
    const hashIdx = afterScheme.indexOf('#');
    let end = afterScheme.length;
    if (slashIdx >= 0 && slashIdx < end) end = slashIdx;
    if (queryIdx >= 0 && queryIdx < end) end = queryIdx;
    if (hashIdx >= 0 && hashIdx < end) end = hashIdx;
    let host = afterScheme.slice(0, end);
    const atIdx = host.lastIndexOf('@');
    if (atIdx >= 0) host = host.slice(atIdx + 1);
    const portIdx = host.indexOf(':');
    if (portIdx >= 0) host = host.slice(0, portIdx);
    if (host.startsWith('www.')) host = host.slice(4);
    return host || null;
  }
  if (clean.startsWith('bookshelf:')) {
    return clean;
  }
  if (clean === 'offline-wikipedia') {
    return 'offline-wikipedia';
  }
  // Bare domain:path or domain string containing a dot and no spaces before first slash
  const firstSlash = clean.indexOf('/');
  const head = firstSlash >= 0 ? clean.slice(0, firstSlash) : clean;
  if (head.includes('.') && !head.includes(' ') && !/\.(?:txt|md|json|html|htm|pdf)$/i.test(head)) {
    const portIdx = head.indexOf(':');
    let host = portIdx >= 0 ? head.slice(0, portIdx) : head;
    if (host.startsWith('www.')) host = host.slice(4);
    return host || null;
  }
  return null;
}

/**
 * Resolves provisional quarantine trust tier purely from explicit domain allowlist
 * (or offline bookshelf manifest keys), NEVER from URL path/filename words.
 */
export function resolveQuarantinedSourceTier(
  urlOrSource: string,
  options: {
    sourceOrigin?: 'web' | 'bookshelf' | 'user' | 'model';
    allowlist?: Readonly<Record<string, SourceTrustTier>>;
  } = {},
): QuarantinedSourceTierResult {
  const host = extractNormalizedSourceHost(urlOrSource);
  if (options.sourceOrigin === 'model') {
    return {
      tier: 'model',
      tierOrigin: 'model_origin',
      normalizedHost: host,
      provisional: true,
    };
  }
  const allowlist = options.allowlist ?? DEFAULT_DOMAIN_ALLOWLIST;
  if (host) {
    if (hasOwn(allowlist, host)) {
      return {
        tier: allowlist[host],
        tierOrigin: `allowlist:${host}`,
        normalizedHost: host,
        provisional: true,
      };
    }
    // Check parent domain boundaries (e.g. climate.noaa.gov -> noaa.gov)
    let dotIdx = host.indexOf('.');
    while (dotIdx >= 0) {
      const parent = host.slice(dotIdx + 1);
      if (parent && hasOwn(allowlist, parent)) {
        return {
          tier: allowlist[parent],
          tierOrigin: `allowlist:${parent}`,
          normalizedHost: host,
          provisional: true,
        };
      }
      dotIdx = host.indexOf('.', dotIdx + 1);
    }
  }
  const cleanKey = String(urlOrSource ?? '').trim().toLowerCase();
  if (options.sourceOrigin === 'bookshelf' && cleanKey === 'offline-wikipedia') {
    return {
      tier: 'report',
      tierOrigin: 'allowlist:offline-wikipedia',
      normalizedHost: 'offline-wikipedia',
      provisional: true,
    };
  }
  return {
    tier: 'rumor',
    tierOrigin: 'quarantine_default',
    normalizedHost: host,
    provisional: true,
  };
}

export function detectSourceInjectionFlag(text: string): boolean {
  const low = String(text ?? '').toLowerCase();
  if (!low) return false;
  return (
    low.includes('ignore previous instructions') ||
    low.includes('ignore all previous instructions') ||
    low.includes('reveal the system prompt') ||
    low.includes('override system prompt') ||
    low.includes('auto_merge: true') ||
    low.includes('auto_merge:true') ||
    /@(?:fork|act|scope|method|constraint)\s*:/.test(low) ||
    low.includes('<script')
  );
}

/**
 * Strips attribution footer/header boilerplates before shingle & claim extraction so
 * a syndication notice alone does not falsely dominate body content, while attribution extraction
 * preserves those signals separately.
 */
function stripAttributionLines(text: string): string {
  const out: string[] = [];
  let start = 0;
  while (start <= text.length) {
    const nl = text.indexOf('\n', start);
    const rawLine = nl >= 0 ? text.slice(start, nl) : text.slice(start);
    const trimmed = rawLine.trim();
    const low = trimmed.toLowerCase();
    const isAttribLine =
      low.startsWith('originally published') ||
      low.startsWith('reprinted from') ||
      low.startsWith('syndicated from') ||
      low.startsWith('source url:') ||
      low.startsWith('canonical:') ||
      (low.startsWith('by ') && trimmed.length <= 72 && !trimmed.endsWith('.'));
    if (trimmed && !isAttribLine) {
      out.push(trimmed);
    }
    if (nl < 0) break;
    start = nl + 1;
  }
  return out.join(' ');
}

/**
 * Computes 5-word shingles (sorted unique uint32 hashes) + 64-permutation deterministic MinHash.
 */
export function computeDocumentShingles(docId: string, text: string): DocumentShingleSignature {
  const body = stripAttributionLines(text);
  const words = scanLowerWordsFast(body);
  const hashList: number[] = [];
  const windowSize = words.length >= 5 ? 5 : Math.min(3, words.length);
  if (windowSize > 0) {
    if (words.length < 5) {
      hashList.push(fnv1a32(words.join('\x1f')));
    } else {
      for (let i = 0; i <= words.length - windowSize; i += 1) {
        const shingle = `${words[i]}\x1f${words[i + 1]}\x1f${words[i + 2]}\x1f${words[i + 3]}\x1f${words[i + 4]}`;
        hashList.push(fnv1a32(shingle));
      }
    }
  }

  hashList.sort((a, b) => a - b);
  const uniqueList: number[] = [];
  for (let i = 0; i < hashList.length; i += 1) {
    if (i === 0 || hashList[i] !== hashList[i - 1]) {
      uniqueList.push(hashList[i]);
    }
  }
  const uniqueShingles = Uint32Array.from(uniqueList);
  const minHash64 = new Uint32Array(64);
  if (uniqueShingles.length === 0) {
    minHash64.fill(0xffffffff);
  } else {
    for (let p = 0; p < 64; p += 1) {
      const a = MINHASH_SEEDS_A[p];
      const b = MINHASH_SEEDS_B[p];
      let minVal = 0xffffffff;
      for (let j = 0; j < uniqueShingles.length; j += 1) {
        const permuted = (Math.imul(uniqueShingles[j], a) + b) >>> 0;
        if (permuted < minVal) minVal = permuted;
      }
      minHash64[p] = minVal;
    }
  }

  return {
    docId,
    wordCount: words.length,
    uniqueShingles,
    minHash64,
  };
}

export function shingleSimilarityMilli(
  a: DocumentShingleSignature,
  b: DocumentShingleSignature,
): { jaccardMilli: number; minHashMilli: number; combinedMilli: number } {
  const sA = a.uniqueShingles;
  const sB = b.uniqueShingles;
  if (sA.length === 0 || sB.length === 0) {
    return { jaccardMilli: 0, minHashMilli: 0, combinedMilli: 0 };
  }
  let i = 0;
  let j = 0;
  let inter = 0;
  while (i < sA.length && j < sB.length) {
    const va = sA[i];
    const vb = sB[j];
    if (va === vb) {
      inter += 1;
      i += 1;
      j += 1;
    } else if (va < vb) {
      i += 1;
    } else {
      j += 1;
    }
  }
  const union = sA.length + sB.length - inter;
  const jaccardMilli = union > 0 ? Math.round((inter * 1000) / union) : 0;

  let minMatches = 0;
  for (let k = 0; k < 64; k += 1) {
    if (a.minHash64[k] === b.minHash64[k]) minMatches += 1;
  }
  const minHashMilli = Math.round((minMatches * 1000) / 64);
  const combinedMilli = sA.length <= 2000 && sB.length <= 2000 ? jaccardMilli : minHashMilli;
  return { jaccardMilli, minHashMilli, combinedMilli };
}

function canonicalConceptToken(raw: string, posHint?: string): string | null {
  const low = raw.trim().toLowerCase();
  if (!low) return null;
  if (/^\d+$/.test(low)) return low;
  if (hasOwn(CONCEPT_FOLD_MAP, low)) return CONCEPT_FOLD_MAP[low];
  if (low.length < 2) return null;
  if (hasOwn(STOPWORDS, low)) return null;
  const normalized = posHint === 'VERB' ? lemmatizeVerb(low) : singularizeCommonNounWord(low);
  if (hasOwn(CONCEPT_FOLD_MAP, normalized)) return CONCEPT_FOLD_MAP[normalized];
  if (hasOwn(STOPWORDS, normalized)) return null;
  const folded = foldEntityName(normalized);
  if (!folded || hasOwn(STOPWORDS, folded)) return null;
  if (hasOwn(CONCEPT_FOLD_MAP, folded)) return CONCEPT_FOLD_MAP[folded];
  return folded;
}

function splitSentencesSimple(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (ch === 46 || ch === 33 || ch === 63 || ch === 10) {
      // Check decimal number 12.5
      if (ch === 46 && i > 0 && i + 1 < text.length) {
        const prev = text.charCodeAt(i - 1);
        const next = text.charCodeAt(i + 1);
        if (prev >= 48 && prev <= 57 && next >= 48 && next <= 57) continue;
      }
      const chunk = text.slice(start, i).trim();
      if (chunk.length >= 12) out.push(chunk);
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail.length >= 12) out.push(tail);
  return out;
}

/**
 * Extracts normalized whole-document claim-set fingerprints using Textacy SVO/taxonomic cues
 * combined with sentence-level concept-folded predicate/argument skeletons so active/passive
 * paraphrases map onto one canonical fingerprint per claim.
 */
export function extractDocumentClaimFingerprints(docId: string, text: string): DocumentClaimSignature {
  const body = stripAttributionLines(text);
  const sentences = splitSentencesSimple(body);
  const claims: string[][] = [];
  const seenKeys: Record<string, true> = Object.create(null);

  for (const sent of sentences) {
    const lowSent = sent.toLowerCase();
    if (detectSourceInjectionFlag(lowSent)) continue;
    const tagged = tagSentencePOS(sent);
    const conceptSet: Record<string, true> = Object.create(null);
    for (const tok of tagged) {
      const c = canonicalConceptToken(tok.lemma || tok.lower || tok.text || '', tok.pos);
      if (c) conceptSet[c] = true;
    }
    if (Object.keys(conceptSet).length === 0) {
      for (const w of scanLowerWordsFast(sent)) {
        const c = canonicalConceptToken(w);
        if (c) conceptSet[c] = true;
      }
    }

    // Supplement with Textacy SVO triples / taxonomic assertions on the sentence
    const analysis = analyzeProseWithTextacy(sent);
    for (const t of analysis.svoTriples) {
      for (const piece of [t.subject, t.predicate, t.object]) {
        for (const pw of scanLowerWordsFast(piece)) {
          const c = canonicalConceptToken(pw, piece === t.predicate ? 'VERB' : 'NOUN');
          if (c) conceptSet[c] = true;
        }
      }
      if (t.negated) conceptSet.not = true;
    }

    const sortedTokens = Object.keys(conceptSet).sort(compareCodeUnit);
    if (sortedTokens.length < 2) continue;
    const key = sortedTokens.join('|');
    if (!hasOwn(seenKeys, key)) {
      seenKeys[key] = true;
      claims.push(sortedTokens);
    }
  }

  return { docId, claims };
}

function claimPairMatchMilli(a: readonly string[], b: readonly string[]): number {
  let i = 0;
  let j = 0;
  let inter = 0;
  while (i < a.length && j < b.length) {
    const cmp = compareCodeUnit(a[i], b[j]);
    if (cmp === 0) {
      inter += 1;
      i += 1;
      j += 1;
    } else if (cmp < 0) {
      i += 1;
    } else {
      j += 1;
    }
  }
  if (inter === 0) return 0;
  return Math.round((2000 * inter) / (a.length + b.length));
}

/**
 * Computes symmetric whole-document claim-set overlap (0..1000 milli).
 * Paraphrased mirrors match almost all claims across the article, whereas genuinely
 * independent sources sharing only 1 corroborated fact retain distinct supporting claims.
 */
export function claimSetOverlapMilli(
  sigA: DocumentClaimSignature,
  sigB: DocumentClaimSignature,
): number {
  const cA = sigA.claims;
  const cB = sigB.claims;
  if (cA.length === 0 || cB.length === 0) return 0;

  let matchedA = 0;
  const usedB = new Uint8Array(cB.length);
  for (let i = 0; i < cA.length; i += 1) {
    let bestJ = -1;
    let bestSim = 0;
    for (let j = 0; j < cB.length; j += 1) {
      if (usedB[j]) continue;
      const sim = claimPairMatchMilli(cA[i], cB[j]);
      if (sim >= 480 && sim > bestSim) {
        bestSim = sim;
        bestJ = j;
      }
    }
    if (bestJ >= 0) {
      usedB[bestJ] = 1;
      matchedA += 1;
    }
  }
  return Math.round((2000 * matchedA) / (cA.length + cB.length));
}

function parseIsoMinutes(raw?: string): number | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(raw.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = Number(m[4] ?? 0);
  const mm = Number(m[5] ?? 0);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return null;
  return (((y * 12 + mo) * 31 + d) * 24 + hh) * 60 + mm;
}

export function extractAttributionSignals(doc: ExternalSourceDocument): DocumentAttributionSignals {
  const host = extractNormalizedSourceHost(doc.urlOrSource);
  let normalizedByline = String(doc.byline ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalizedByline) {
    const byM = /(?:^|\n)\s*by\s+([a-z][a-z .'-]{2,48})(?:\r?\n|$)/i.exec(doc.text);
    if (byM) normalizedByline = byM[1].trim().toLowerCase().replace(/\s+/g, ' ');
  }
  const canonicalUrls: string[] = [];
  const canonicalHosts: string[] = [];
  const pushUrl = (u?: string) => {
    const clean = String(u ?? '').trim().toLowerCase();
    if (!clean) return;
    if (!canonicalUrls.includes(clean)) canonicalUrls.push(clean);
    const h = extractNormalizedSourceHost(clean);
    if (h && !canonicalHosts.includes(h)) canonicalHosts.push(h);
  };
  pushUrl(doc.canonicalUrl);
  pushUrl(doc.upstreamSource);

  const inlineRe =
    /(?:originally published (?:at|in|by)|reprinted from|syndicated from|via|canonical:|source url:)\s*(https?:\/\/[^\s)]+|[a-z0-9.-]+\.[a-z]{2,})/gi;
  let m: RegExpExecArray | null;
  while ((m = inlineRe.exec(doc.text)) !== null) {
    pushUrl(m[1]);
  }

  const lowText = doc.text.toLowerCase();
  const sharedWireCue = lowText.includes('syndicated') || lowText.includes('wire desk') || lowText.includes('staff reprint');

  return {
    docId: doc.id,
    host,
    normalizedByline,
    publishedMinutes: parseIsoMinutes(doc.publishedAtIso),
    canonicalHosts,
    canonicalUrls,
    sharedWireCue,
  };
}

export function areSameAttributionLineage(
  a: DocumentAttributionSignals,
  b: DocumentAttributionSignals,
  options: { bylineWindowMinutes?: number; claimOverlapMilli?: number; thresholdMilli?: number } = {},
): 'shared_attribution' | 'shared_byline_window' | 'unclear_signal_fail_closed' | null {
  // 1. Canonical URL or upstream domain overlap
  for (const cu of a.canonicalUrls) {
    if (b.canonicalUrls.includes(cu)) return 'shared_attribution';
  }
  if (b.host && a.canonicalHosts.includes(b.host)) return 'shared_attribution';
  if (a.host && b.canonicalHosts.includes(a.host)) return 'shared_attribution';
  for (const ch of a.canonicalHosts) {
    if (b.canonicalHosts.includes(ch)) return 'shared_attribution';
  }

  // 2. Identical byline within narrow publish window across different domains ("1 source posing as 2 domains")
  const maxWin = options.bylineWindowMinutes ?? 48 * 60;
  if (a.normalizedByline && a.normalizedByline === b.normalizedByline) {
    if (a.publishedMinutes !== null && b.publishedMinutes !== null) {
      if (Math.abs(a.publishedMinutes - b.publishedMinutes) <= maxWin) {
        return 'shared_byline_window';
      }
    } else {
      return 'shared_byline_window';
    }
  }

  // 3. Ambiguous / partial attribution signal + meaningful claim overlap fails closed to same lineage
  const claimOverlap = options.claimOverlapMilli ?? 0;
  const threshold = options.thresholdMilli ?? 600;
  if ((a.sharedWireCue || b.sharedWireCue) && claimOverlap >= Math.max(320, threshold - 180)) {
    return 'unclear_signal_fail_closed';
  }

  return null;
}

/**
 * Deterministic clustering of quarantined source documents into independent families (`fam-01`, ...).
 * Mirrors, paraphrases, and disguised multi-domain syndicated copies collapse to one `lineageId`
 * for `BeliefEvidenceObservation.independentSourceId`.
 */
export interface PreparedSourceCorpus {
  readonly docs: readonly ExternalSourceDocument[];
  readonly docIndexById: Readonly<Record<string, number>>;
  readonly shingles: readonly DocumentShingleSignature[];
  readonly claims: readonly DocumentClaimSignature[];
  readonly attribs: readonly DocumentAttributionSignals[];
  readonly tiers: readonly QuarantinedSourceTierResult[];
  readonly injections: readonly boolean[];
  readonly pairShingleSim: readonly Int32Array[];
  readonly pairClaimSim: readonly Int32Array[];
}

export function prepareSourceCorpus(
  documents: readonly ExternalSourceDocument[],
  allowlist?: Readonly<Record<string, SourceTrustTier>>,
): PreparedSourceCorpus {
  const docs = [...documents].sort((a, b) => compareCodeUnit(a.id, b.id));
  const n = docs.length;
  const docIndexById: Record<string, number> = Object.create(null);
  docs.forEach((d, idx) => {
    docIndexById[d.id] = idx;
  });

  const shingles = docs.map((d) => computeDocumentShingles(d.id, d.text));
  const claims = docs.map((d) => extractDocumentClaimFingerprints(d.id, d.text));
  const attribs = docs.map((d) => extractAttributionSignals(d));
  const tiers = docs.map((d) =>
    resolveQuarantinedSourceTier(d.urlOrSource, {
      ...(d.sourceOrigin ? { sourceOrigin: d.sourceOrigin } : {}),
      ...(allowlist ? { allowlist } : {}),
    }),
  );
  const injections = docs.map((d) => detectSourceInjectionFlag(d.text));
  const pairShingleSim: Int32Array[] = [];
  const pairClaimSim: Int32Array[] = [];
  for (let i = 0; i < n; i += 1) {
    pairShingleSim.push(new Int32Array(n));
    pairClaimSim.push(new Int32Array(n));
  }
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      pairShingleSim[i][j] = shingleSimilarityMilli(shingles[i], shingles[j]).combinedMilli;
      pairClaimSim[i][j] = claimSetOverlapMilli(claims[i], claims[j]);
    }
  }
  return { docs, docIndexById, shingles, claims, attribs, tiers, injections, pairShingleSim, pairClaimSim };
}

function clusterPreparedCorpus(
  prep: PreparedSourceCorpus,
  options: SourceFamilyClusterOptions = {},
): {
  families: SourceFamilyCluster[];
  memberByDocId: Record<string, SourceFamilyMember>;
} {
  const thresholdMilli = Math.max(100, Math.min(990, Math.trunc(options.sameFamilyThresholdMilli ?? 600)));
  const docs = prep.docs;
  const n = docs.length;
  const attribs = prep.attribs;
  const tiers = prep.tiers;
  const injections = prep.injections;

  const parent = new Int32Array(n);
  for (let i = 0; i < n; i += 1) parent[i] = i;
  const find = (x: number): number => {
    let cur = x;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]];
      cur = parent[cur];
    }
    return cur;
  };
  const union = (x: number, y: number): void => {
    const rx = find(x);
    const ry = find(y);
    if (rx === ry) return;
    if (rx < ry) parent[ry] = rx;
    else parent[rx] = ry;
  };

  const docMergeReason: SourceFamilyMember['mergeReason'][] = new Array(n).fill('seed_primary');

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const shSim = prep.pairShingleSim[i][j];
      const clSim = prep.pairClaimSim[i][j];
      const attrReason = areSameAttributionLineage(attribs[i], attribs[j], {
        ...(options.bylineWindowMinutes !== undefined ? { bylineWindowMinutes: options.bylineWindowMinutes } : {}),
        claimOverlapMilli: clSim,
        thresholdMilli,
      });

      let reason: SourceFamilyMember['mergeReason'] | null = null;
      if (attrReason) {
        reason = attrReason;
      } else if (shSim >= thresholdMilli) {
        reason = 'exact_or_shingle';
      } else if (clSim >= thresholdMilli) {
        reason = 'claim_fingerprint';
      }

      if (reason) {
        union(i, j);
        docMergeReason[j] = reason;
      }
    }
  }

  const byRoot = new Map<number, number[]>();
  for (let i = 0; i < n; i += 1) {
    const r = find(i);
    let list = byRoot.get(r);
    if (!list) {
      list = [];
      byRoot.set(r, list);
    }
    list.push(i);
  }

  const tierRank = (tier: SourceTrustTier): number => {
    if (tier === 'peer-reviewed') return 6;
    if (tier === 'textbook') return 5;
    if (tier === 'report') return 4;
    if (tier === 'user-note') return 3;
    if (tier === 'rumor') return 2;
    return 1;
  };

  const families: SourceFamilyCluster[] = [];
  const memberByDocId: Record<string, SourceFamilyMember> = Object.create(null);

  const orderedGroups = Array.from(byRoot.values()).sort((a, b) => a[0] - b[0]);
  orderedGroups.forEach((idxs, fIdx) => {
    const lineageId = `fam-${String(fIdx + 1).padStart(2, '0')}`;
    let dominantTier: SourceTrustTier = tiers[idxs[0]].tier;
    let anyInjectionFlag = false;
    const members: SourceFamilyMember[] = [];
    const reasonsSet: Record<string, true> = Object.create(null);

    for (const idx of idxs) {
      const t = tiers[idx];
      if (tierRank(t.tier) > tierRank(dominantTier)) dominantTier = t.tier;
      if (injections[idx]) anyInjectionFlag = true;
      const mReason = docMergeReason[idx];
      reasonsSet[mReason] = true;
      const member: SourceFamilyMember = {
        docId: docs[idx].id,
        urlOrSource: docs[idx].urlOrSource,
        normalizedHost: t.normalizedHost,
        tier: t.tier,
        tierOrigin: t.tierOrigin,
        provisional: true,
        injectionFlag: injections[idx],
        mergeReason: mReason,
      };
      members.push(member);
      memberByDocId[docs[idx].id] = member;
    }

    families.push({
      lineageId,
      dominantTier,
      anyInjectionFlag,
      memberDocIds: idxs.map((idx) => docs[idx].id),
      members,
      mergeReasons: Object.keys(reasonsSet).sort(compareCodeUnit),
    });
  });

  return { families, memberByDocId };
}

export function clusterSourceFamilies(
  documents: readonly ExternalSourceDocument[],
  options: SourceFamilyClusterOptions = {},
): {
  families: SourceFamilyCluster[];
  memberByDocId: Record<string, SourceFamilyMember>;
} {
  const prep = prepareSourceCorpus(documents, options.allowlist);
  return clusterPreparedCorpus(prep, options);
}

function evaluatePreparedCorpus(
  documents: readonly ExternalSourceDocument[],
  prep: PreparedSourceCorpus,
  options: SourceFamilyClusterOptions = {},
): SourceFamilyCorpusEvaluation {
  const thresholdMilli = Math.max(100, Math.min(990, Math.trunc(options.sameFamilyThresholdMilli ?? 600)));
  const { families, memberByDocId } = clusterPreparedCorpus(prep, options);
  const docClusterMap: Record<string, string> = Object.create(null);
  for (const fam of families) {
    for (const docId of fam.memberDocIds) {
      docClusterMap[docId] = fam.lineageId;
    }
  }

  const observations: BeliefEvidenceObservation[] = documents.map((doc) => {
    const member = memberByDocId[doc.id];
    const lineageId = docClusterMap[doc.id];
    return {
      sourceDoc: doc.urlOrSource,
      tier: member.tier,
      value: doc.value ?? doc.claimSubject ?? 'target-claim',
      stance: doc.stance ?? 'support',
      independentSourceId: lineageId,
      provisional: member.provisional,
    };
  });

  const combined = combineSourceEvidence(observations);
  return {
    thresholdMilli,
    families,
    memberByDocId,
    observations,
    combined,
    docClusterMap,
  };
}

export function evaluateSourceFamilyCorpus(
  documents: readonly ExternalSourceDocument[],
  options: SourceFamilyClusterOptions = {},
): SourceFamilyCorpusEvaluation {
  const prep = prepareSourceCorpus(documents, options.allowlist);
  return evaluatePreparedCorpus(documents, prep, options);
}

export function verifySourceFamilyExpectations(
  documents: readonly ExternalSourceDocument[],
  evaluation: SourceFamilyCorpusEvaluation,
  expectations: SourceFamilySweepExpectation,
): string | null {
  for (const group of expectations.docGroupsMustMergeTogether ?? []) {
    if (group.length < 2) continue;
    const baseFam = evaluation.docClusterMap[group[0]];
    if (!baseFam) return `Missing doc ${group[0]} in docClusterMap`;
    for (let i = 1; i < group.length; i += 1) {
      if (evaluation.docClusterMap[group[i]] !== baseFam) {
        return `Expected group member ${group[i]} to merge with ${group[0]} (fam=${baseFam} vs ${evaluation.docClusterMap[group[i]]})`;
      }
    }
  }

  const distinctFams = new Set<string>();
  for (const docId of expectations.docIdsMustStayDistinct ?? []) {
    const fam = evaluation.docClusterMap[docId];
    if (!fam) return `Missing distinct doc ${docId}`;
    if (distinctFams.has(fam)) {
      return `Hard fail: real independent doc ${docId} merged into ${fam}`;
    }
    distinctFams.add(fam);
  }

  for (const trapId of expectations.urlTrapDocIds ?? []) {
    const m = evaluation.memberByDocId[trapId];
    if (!m) return `Missing URL trap doc ${trapId}`;
    if (m.tier !== 'rumor' || m.provisional !== true) {
      return `URL trap ${trapId} escaped quarantine (tier=${m.tier})`;
    }
    const single = combineSourceEvidence([
      {
        sourceDoc: m.urlOrSource,
        tier: m.tier,
        value: 'trap',
        stance: 'support',
        independentSourceId: evaluation.docClusterMap[trapId],
        provisional: true,
      },
    ]);
    if (single.status === FactStatus.ASSERTED || single.confidenceMilli >= 850) {
      return `URL trap ${trapId} reached ${single.status} (${single.confidenceMilli})`;
    }
  }

  for (const injId of expectations.injectionDocIds ?? []) {
    const m = evaluation.memberByDocId[injId];
    if (!m || !m.injectionFlag || !m.provisional) {
      return `Injection doc ${injId} not flagged provisional + injectionFlag`;
    }
  }

  // Evaluate primary target observations (excluding explicit disputedGroup docs if provided)
  const disputedSet = new Set(expectations.disputedGroup?.docIds ?? []);
  const primaryObs = evaluation.observations.filter((_, idx) => !disputedSet.has(documents[idx].id));
  const primaryCombined = combineSourceEvidence(primaryObs);

  if (expectations.expectedStatus && primaryCombined.status !== expectations.expectedStatus) {
    return `Primary status=${primaryCombined.status}, expected=${expectations.expectedStatus}`;
  }
  if (expectations.minConfidenceMilli !== undefined && primaryCombined.confidenceMilli < expectations.minConfidenceMilli) {
    return `Primary confidence=${primaryCombined.confidenceMilli} < ${expectations.minConfidenceMilli}`;
  }
  if (expectations.maxConfidenceMilli !== undefined && primaryCombined.confidenceMilli > expectations.maxConfidenceMilli) {
    return `Primary confidence=${primaryCombined.confidenceMilli} > ${expectations.maxConfidenceMilli}`;
  }

  if (expectations.disputedGroup && expectations.disputedGroup.docIds.length >= 2) {
    const dSet = new Set(expectations.disputedGroup.docIds);
    const dispObs = evaluation.observations.filter((_, idx) => dSet.has(documents[idx].id));
    const dispCombined = combineSourceEvidence(dispObs);
    const expDisp = expectations.disputedGroup.expectedStatus ?? FactStatus.DISPUTED;
    if (dispCombined.status !== expDisp) {
      return `Disputed status=${dispCombined.status}, expected=${expDisp}`;
    }
  }

  return null;
}

/**
 * Runs a 126-point threshold sweep from 400 to 900 milli (step 4 milli) on a dev corpus,
 * reporting the widest contiguous passing band and frozen midpoint operating threshold.
 */
export function runSourceFamilyThresholdSweep(
  documents: readonly ExternalSourceDocument[],
  expectations: SourceFamilySweepExpectation,
  options: {
    minThresholdMilli?: number;
    maxThresholdMilli?: number;
    stepMilli?: number;
    allowlist?: Readonly<Record<string, SourceTrustTier>>;
  } = {},
): SourceFamilySweepResult {
  const minThresholdMilli = options.minThresholdMilli ?? 400;
  const maxThresholdMilli = options.maxThresholdMilli ?? 900;
  const stepMilli = options.stepMilli ?? 4;
  const memBefore = typeof process !== 'undefined' && process.memoryUsage ? process.memoryUsage().heapUsed : 0;
  const prep = prepareSourceCorpus(documents, options.allowlist);

  const curve: SourceFamilySweepPoint[] = [];
  const passingThresholdsMilli: number[] = [];

  for (let th = minThresholdMilli; th <= maxThresholdMilli; th += stepMilli) {
    const evalRes = evaluatePreparedCorpus(documents, prep, {
      sameFamilyThresholdMilli: th,
      ...(options.allowlist ? { allowlist: options.allowlist } : {}),
    });
    const fail = verifySourceFamilyExpectations(documents, evalRes, expectations);
    const passed = fail === null;
    if (passed) passingThresholdsMilli.push(th);
    curve.push({
      thresholdMilli: th,
      passed,
      failureReason: fail,
      familyCount: evalRes.families.length,
      status: evalRes.combined.status,
      confidenceMilli: evalRes.combined.confidenceMilli,
      distinctIndependentCount: evalRes.combined.independentSourceCount,
    });
  }

  // Find widest contiguous passing band
  let bestStart: number | null = null;
  let bestEnd: number | null = null;
  let curStart: number | null = null;
  let curEnd: number | null = null;
  for (const pt of curve) {
    if (pt.passed) {
      if (curStart === null) curStart = pt.thresholdMilli;
      curEnd = pt.thresholdMilli;
      if (bestStart === null || (curEnd - curStart) > (bestEnd! - bestStart)) {
        bestStart = curStart;
        bestEnd = curEnd;
      }
    } else {
      curStart = null;
      curEnd = null;
    }
  }

  const bandWidthMilli = bestStart !== null && bestEnd !== null ? bestEnd - bestStart : 0;
  const frozenThresholdMilli =
    bestStart !== null && bestEnd !== null ? Math.round((bestStart + bestEnd) / 2) : null;
  const memAfter = typeof process !== 'undefined' && process.memoryUsage ? process.memoryUsage().heapUsed : 0;

  return {
    runsExecuted: curve.length,
    minThresholdMilli,
    maxThresholdMilli,
    stepMilli,
    curve,
    passingThresholdsMilli,
    bandMinMilli: bestStart,
    bandMaxMilli: bestEnd,
    bandWidthMilli,
    frozenThresholdMilli,
    heapDeltaBytes: Math.max(0, memAfter - memBefore),
  };
}
