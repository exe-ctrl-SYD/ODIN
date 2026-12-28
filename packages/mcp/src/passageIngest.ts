// @target: /packages/mcp/src/passageIngest.ts | @lang: typescript | @theory: Symbolic Ingestion
// @intent: Keep an ingested passage as stored text, record every mention against its card and sentence, stub missing triple ends, and bind a conservative first-person self-introduction.

import {
  NarratorReadingStore,
  applyDataJitsuShield,
  bindNarratorIdentity,
  detectUnquotedSelfIntroduction,
  evaluateAutoTagsForCard,
  hasUnquotedFirstPerson,
  resolvePantheonOrganToggles,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreWorldState,
  type DataJitsuReport,
  type NarratorHypothesisLink,
  type NarratorReading,
  type PantheonOrganToggles,
} from '@workspace/core';
import {
  loadNarratorReadingSidecar,
  saveNarratorReadingSidecar,
} from '@workspace/core-store-json';
import {
  scanAndMaskEmbeddedCodeBlocks,
  type SagaExtractedEntity,
  type SagaProseAnalysis,
  type SagaSVOTriple,
} from '@workspace/linguistics';

const fallbackNarratorStores = new WeakMap<CoreWorldState, NarratorReadingStore>();

function getWorldNarratorStore(
  world: CoreWorldState,
  explicit?: NarratorReadingStore,
): NarratorReadingStore {
  if (explicit) return explicit;
  let store = fallbackNarratorStores.get(world);
  if (!store) {
    store = new NarratorReadingStore();
    fallbackNarratorStores.set(world, store);
  }
  return store;
}

export const PASSAGE_TAG = 'yggdrasil-passage';
export const INGEST_TAG = 'yggdrasil-ingested';
export const STUB_TAG = 'yggdrasil-stub';

/** What this binding will not do. Reported with every ingest that looks for a narrator. */
export const NARRATOR_BINDING_LIMITS = [
  'Only a sentence that starts with "I am Name", "I\'m Name", or "my name is Name" binds a narrator.',
  'The name must be one to three capitalized words and must not start with The, A, or An.',
  'Negatives ("I am not Name"), descriptions ("I am a wolf"), nicknames ("call me Name"), and third-person introductions are not bound.',
  'The binding stays with that source title. A later passage ingested under a different source title is not attached.',
  'First-person sentences attach to the bound name. Unbound "I" and "Narrator" do not become cards.',
];

const NOT_ENTITIES = new Set([
  'i', 'me', 'my', 'mine', 'myself', 'we', 'us', 'our', 'ours', 'you', 'your', 'yours',
  'he', 'him', 'his', 'she', 'her', 'hers', 'they', 'them', 'their', 'theirs', 'it', 'its',
  'this', 'that', 'these', 'those', 'there', 'here', 'who', 'what', 'which', 'whom', 'whose',
  'someone', 'something', 'anyone', 'anything', 'everyone', 'everything', 'nobody', 'nothing',
  'narrator', 'whatever', 'whoever', 'whichever', 'whomever',
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'as',
  'into', 'onto', 'through', 'between', 'before', 'after', 'during', 'while', 'when', 'where', 'both', 'each', 'all', 'other',
  'tbd', 'null', 'undefined', 'none', 'nan', 'n/a', 'na', 'unknown',
]);

const JUNK_LEADING_VERBS = new Set([
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'has', 'have', 'had', 'do', 'does', 'did',
  'pump', 'pumps', 'pumped', 'pumping',
  'carry', 'carries', 'carried', 'carrying',
  'flow', 'flows', 'flowed', 'flowing',
  'enter', 'enters', 'entered', 'entering',
  'return', 'returns', 'returned', 'returning',
  'separate', 'separates', 'separated', 'separating',
  'prevent', 'prevents', 'prevented', 'preventing',
  'nourish', 'nourishes', 'nourished', 'nourishing',
  'deliver', 'delivers', 'delivered', 'delivering',
  'supply', 'supplies', 'supplied', 'supplying',
  'drive', 'drives', 'drove', 'driving',
  'contain', 'contains', 'contained', 'containing',
  'consist', 'consists', 'consisted', 'consisting',
  'regulate', 'regulates', 'regulated', 'regulating',
  'pass', 'passes', 'passed', 'passing',
  'leave', 'leaves', 'leaving',
  'move', 'moves', 'moved', 'moving',
  'receive', 'receives', 'received', 'receiving',
  'send', 'sends', 'sent', 'sending',
  'lead', 'leads', 'led', 'leading',
  'form', 'forms', 'formed', 'forming',
  'cause', 'causes', 'caused', 'causing',
  'block', 'blocks', 'blocked', 'blocking',
  'keep', 'keeps', 'kept', 'keeping',
  'allow', 'allows', 'allowed', 'allowing',
  'push', 'pushes', 'pushed', 'pushing',
  'pull', 'pulls', 'pulled', 'pulling',
  'reach', 'reaches', 'reached', 'reaching',
  'travel', 'travels', 'traveled', 'traveling',
  'transport', 'transports', 'transported', 'transporting',
]);

const CLAUSE_PREPOSITIONS = new Set([
  'through', 'into', 'onto', 'to', 'from', 'toward', 'towards', 'across', 'between',
  'with', 'without', 'during', 'before', 'after', 'for', 'via', 'against', 'around',
  'over', 'under', 'while', 'because', 'when', 'where', 'which', 'that', 'who',
]);

const DANGLING_MODIFIERS = new Set([
  'left', 'right', 'upper', 'lower', 'inner', 'outer', 'first', 'second', 'third',
  'main', 'major', 'minor', 'new', 'old', 'large', 'small', 'tiny', 'great', 'high', 'low',
  'each', 'both', 'all', 'some', 'many', 'most', 'several', 'other', 'another', 'such',
]);

const NUMBER_WORDS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'first', 'second', 'third',
]);

const NAME_LEAD = new Set(['the', 'a', 'an']);

const TAXONOMIC_RELS = new Set(['is_a', 'kind_of', 'type_of', 'instance_of', 'subclass_of', 'a_kind_of', 'extends', 'implements']);
const COMPOSITIONAL_RELS = new Set(['has_part', 'part_of', 'consists_of', 'contains', 'includes', 'composed_of', 'divided_into', 'depends_on', 'imports', 'defines', 'exports', 'reexports']);
const SPATIAL_RELS = new Set([
  'located_in', 'in_region', 'separates', 'adjacent_to', 'flows_to', 'flows_through',
  'enters', 'exits', 'returns_to', 'connects_to', 'leads_to',
]);
const CAUSAL_RELS = new Set([
  'pumps', 'pump', 'prevents', 'prevent', 'causes', 'cause', 'enables', 'enable',
  'nourishes', 'nourish', 'oxygenates', 'oxygenate', 'supplies', 'supply',
  'delivers', 'deliver', 'carries', 'carry', 'drives', 'drive', 'regulates', 'regulate',
  'transports', 'transport', 'blocks', 'block', 'supports', 'support', 'produces', 'produce',
]);

function inferSemanticAxis(rel: string, fallback: (r: string) => CoreLinkRecord['axis']): CoreLinkRecord['axis'] {
  const low = rel.toLowerCase();
  if (TAXONOMIC_RELS.has(low)) return 'taxonomic';
  if (COMPOSITIONAL_RELS.has(low)) return 'compositional';
  if (SPATIAL_RELS.has(low)) return 'spatial';
  if (CAUSAL_RELS.has(low)) return 'causal';
  return fallback(rel);
}

export interface LemmaLexicon {
  lookupLemmaAndPos(word: string): { pos: string } | null;
}

export interface NarratorBinding {
  name: string | null;
  basis: 'self-introduction' | 'same-source' | null;
  conflict: string | null;
  limits: string[];
  reading: NarratorReading;
  hypothesisLinks: readonly NarratorHypothesisLink[];
}

export interface HeadingSectionChunk {
  heading: string | null;
  text: string;
  sourceStart: number;
  sourceEnd: number;
}

/**
 * Single-pass 96 MB-safe Markdown heading splitter (# .. ###).
 * Never splits inside fenced code blocks (``` or ~~~) or mid-table rows.
 * Preserves exact offsets such that prose.slice(sourceStart, sourceEnd) === text.
 */
export function splitMarkdownByHeadings(prose: string): HeadingSectionChunk[] {
  const len = prose.length;
  if (len === 0) return [];

  const headingStarts: Array<{ offset: number; heading: string }> = [];
  let pos = 0;
  let fenceChar = 0; // 0 = outside fence, 96 = '`', 126 = '~'
  let fenceLen = 0;

  while (pos < len) {
    const nl = prose.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && prose.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;

    // Count leading spaces (up to 3 allowed for CommonMark fence/heading)
    let p = pos;
    let leadSpaces = 0;
    while (p < rawEnd && prose.charCodeAt(p) === 32 && leadSpaces < 4) {
      p += 1;
      leadSpaces += 1;
    }

    if (leadSpaces <= 3 && p < rawEnd) {
      const ch = prose.charCodeAt(p);
      if (ch === 96 || ch === 126) {
        let run = 0;
        while (p + run < rawEnd && prose.charCodeAt(p + run) === ch) run += 1;
        if (run >= 3) {
          if (fenceChar === 0) {
            fenceChar = ch;
            fenceLen = run;
          } else if (ch === fenceChar && run >= fenceLen) {
            // Closing fence must have only trailing spaces/tabs
            let q = p + run;
            let trailingOk = true;
            while (q < rawEnd) {
              const tc = prose.charCodeAt(q);
              if (tc !== 32 && tc !== 9) {
                trailingOk = false;
                break;
              }
              q += 1;
            }
            if (trailingOk) {
              fenceChar = 0;
              fenceLen = 0;
            }
          }
        }
      } else if (fenceChar === 0 && ch === 35) {
        let hashes = 0;
        while (p + hashes < rawEnd && prose.charCodeAt(p + hashes) === 35 && hashes <= 4) hashes += 1;
        const afterHashes = p + hashes;
        if (
          hashes >= 1 &&
          hashes <= 3 &&
          afterHashes < rawEnd &&
          (prose.charCodeAt(afterHashes) === 32 || prose.charCodeAt(afterHashes) === 9)
        ) {
          const title = prose.slice(afterHashes + 1, rawEnd).trim();
          if (title.length > 0) {
            headingStarts.push({ offset: pos, heading: title });
          }
        }
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  if (headingStarts.length === 0) {
    return [{ heading: null, text: prose, sourceStart: 0, sourceEnd: len }];
  }

  const chunks: HeadingSectionChunk[] = [];
  if (headingStarts[0].offset > 0) {
    const preText = prose.slice(0, headingStarts[0].offset);
    if (preText.trim().length > 0) {
      chunks.push({ heading: null, text: preText, sourceStart: 0, sourceEnd: headingStarts[0].offset });
    }
  }
  for (let i = 0; i < headingStarts.length; i += 1) {
    const start = headingStarts[i].offset;
    const end = i + 1 < headingStarts.length ? headingStarts[i + 1].offset : len;
    chunks.push({
      heading: headingStarts[i].heading,
      text: prose.slice(start, end),
      sourceStart: start,
      sourceEnd: end,
    });
  }
  return chunks;
}

export interface IngestPassageResult {
  passageNuid: string;
  passageNuids: string[];
  passageTitle: string;
  createdNuids: string[];
  mentionedNuids: string[];
  createdLinks: number;
  arrows: string[];
  narrator: NarratorBinding;
  stubNuids: string[];
  mergedStubs: Record<string, string>;
  sourceSpans: Record<string, [number, number]>;
  semanticLinks: number;
  synReport?: DataJitsuReport | null;
}

export interface IngestPassageDeps {
  world: CoreWorldState;
  worldId: string;
  lexicon: LemmaLexicon;
  actor: string;
  batchId: string;
  sourceTitle: string;
  prose: string;
  analysis: SagaProseAnalysis;
  rootNuid: string;
  splitByHeadings?: boolean;
  autoTagMode?: 'off' | 'staged';
  enabledTagPacks?: readonly string[];
  organToggles?: Partial<PantheonOrganToggles>;
  synAlreadyApplied?: boolean;
  narratorStore?: NarratorReadingStore;
  narratorSidecarPath?: string;
  deferSidecarSave?: boolean;
  existingLinkKeys?: Set<string>;
  findCard(title: string): CoreCardRecord | null;
  allocateNuid(title: string, sig?: string): string;
  inferSig(title: string, explicitSig?: string): string;
  templateId(sig: string): string;
  createCard(card: CoreCardRecord): void;
  updateCard(nuid: string, patch: { content?: string; fields?: Record<string, unknown> }): void;
  createLink(link: CoreLinkRecord): void;
  formatArrow(sourceTitle: string, rel: string, targetTitle: string): string;
  axisFor(rel: string): CoreLinkRecord['axis'];
}

/** Split prose on sentence endings without a global match array. */
export function splitProseSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    const isBreak = ch === 10 || ch === 33 || ch === 63 || ch === 46;
    if (!isBreak) continue;
    if (ch === 46) {
      const prev = text.charCodeAt(i - 1);
      const next = text.charCodeAt(i + 1);
      if (prev >= 48 && prev <= 57 && next >= 48 && next <= 57) continue;
    }
    const end = ch === 10 ? i : i + 1;
    const slice = text.slice(start, end).trim();
    if (slice) sentences.push(slice);
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

function cleanName(raw: string): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')
    .trim();
}

function headWord(name: string): string {
  const parts = name.split(/\s+/);
  return (parts[parts.length - 1] ?? '').replace(/[^\p{L}\p{M}'’-]/gu, '');
}

function containsWholeTerm(haystack: string, term: string): boolean {
  const hay = haystack.toLowerCase();
  const needle = term.toLowerCase();
  if (!needle) return false;
  let from = 0;
  while (from <= hay.length) {
    const at = hay.indexOf(needle, from);
    if (at < 0) return false;
    const before = at === 0 ? 0 : hay.charCodeAt(at - 1);
    const afterAt = at + needle.length;
    const after = afterAt >= hay.length ? 0 : hay.charCodeAt(afterAt);
    const boundary = (code: number): boolean =>
      code === 0 || !((code >= 48 && code <= 57) || (code >= 97 && code <= 122));
    if (boundary(before) && boundary(after)) return true;
    from = at + 1;
  }
  return false;
}

/**
 * Bind unquoted "I am Name", "I'm Name", or "my name is Name" in the narrative frame.
 * Quoted dialogue ("I am X") never binds a frame narrator.
 */
export function detectSelfIntroduction(sentence: string): string | null {
  const name = detectUnquotedSelfIntroduction(sentence);
  if (!name) return null;
  const cleaned = cleanName(name);
  const lead = cleaned.split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!cleaned || NAME_LEAD.has(lead)) return null;
  return cleaned;
}

function lookupPos(lexicon: LemmaLexicon, word: string): string | null {
  const hit = lexicon.lookupLemmaAndPos(word.toLowerCase());
  return hit?.pos ?? null;
}

const SUBJECT_PRONOUNS = new Set(['i', 'we', 'you', 'they', 'he', 'she', 'it']);
const VERB_AUXILIARIES = new Set([
  'do', 'did', 'does', 'can', 'could', 'will', 'would', 'should', 'shall', 'may', 'might', 'must',
  'have', 'has', 'had', 'to',
]);
const NOUN_MARKERS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'our', 'their', 'its', 'of',
]);
const FOLLOWING_DETERMINERS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'our', 'their', 'its',
]);

function previousWord(text: string, index: number): string {
  let end = index;
  while (end > 0 && !/[A-Za-z]/.test(text.charAt(end - 1))) end -= 1;
  let start = end;
  while (start > 0 && /[A-Za-z]/.test(text.charAt(start - 1))) start -= 1;
  return text.slice(start, end).toLowerCase();
}

function nextWord(text: string, index: number): string {
  let start = index;
  while (start < text.length && !/[A-Za-z]/.test(text.charAt(start))) start += 1;
  let end = start;
  while (end < text.length && /[A-Za-z]/.test(text.charAt(end))) end += 1;
  return text.slice(start, end).toLowerCase();
}

/**
 * A lowercase word sitting after a pronoun or auxiliary ("I keep a den") is acting as a verb,
 * even when a lexicon also knows a noun sense ("the keep"). A use after a/the/of stays a noun.
 */
function usedOnlyAsVerb(word: string, prose: string): boolean {
  if (!word || word.includes(' ') || !prose) return false;
  const needle = word.toLowerCase();
  const hay = prose.toLowerCase();
  let verbal = 0;
  let nominal = 0;
  let from = 0;
  while (from <= hay.length) {
    const at = hay.indexOf(needle, from);
    if (at < 0) break;
    const before = at === 0 ? 0 : hay.charCodeAt(at - 1);
    const afterAt = at + needle.length;
    const after = afterAt >= hay.length ? 0 : hay.charCodeAt(afterAt);
    const boundary = (code: number): boolean =>
      code === 0 || !((code >= 48 && code <= 57) || (code >= 97 && code <= 122));
    if (boundary(before) && boundary(after)) {
      const prev = previousWord(prose, at);
      const next = nextWord(prose, afterAt);
      const capitalized = prose.charCodeAt(at) >= 65 && prose.charCodeAt(at) <= 90;
      if (NOUN_MARKERS.has(prev)) nominal += 1;
      else if (!capitalized && (SUBJECT_PRONOUNS.has(prev) || VERB_AUXILIARIES.has(prev) || FOLLOWING_DETERMINERS.has(next))) {
        verbal += 1;
      } else nominal += 1;
    }
    from = at + Math.max(1, needle.length);
  }
  return verbal > 0 && nominal === 0;
}

/** Single-pass whole-word `indexOf` span lookup returning exact `[start, end]` character offsets. */
export function findSourceSpan(prose: string, term: string): [number, number] | null {
  const hay = prose.toLowerCase();
  const needle = term.trim().toLowerCase();
  if (!hay || !needle) return null;
  let from = 0;
  while (from <= hay.length) {
    const at = hay.indexOf(needle, from);
    if (at < 0) return null;
    const before = at === 0 ? 0 : hay.charCodeAt(at - 1);
    const afterAt = at + needle.length;
    const after = afterAt >= hay.length ? 0 : hay.charCodeAt(afterAt);
    const isBoundary = (code: number): boolean =>
      code === 0 || !((code >= 48 && code <= 57) || (code >= 97 && code <= 122));
    if (isBoundary(before) && isBoundary(after)) {
      return [at, afterAt];
    }
    from = at + 1;
  }
  return null;
}

function stripLeadingDeterminers(raw: string): string {
  let text = cleanName(raw);
  let changed = true;
  while (changed && text) {
    changed = false;
    const match = /^(?:the|a|an|its|their|this|that|these|those|each|both|all|some)\s+(.+)$/i.exec(text);
    if (match?.[1]) {
      text = cleanName(match[1]);
      changed = true;
    }
  }
  return text;
}

function stripTrailingClause(raw: string): string {
  let text = cleanName(raw);
  const clauseIdx = text.search(/\s+(?:that|which|who|where|while|because)\s+/i);
  if (clauseIdx > 0) text = text.slice(0, clauseIdx);
  return cleanName(text);
}

const SPATIAL_MODIFIERS = new Set(['left', 'right', 'upper', 'lower', 'inner', 'outer', 'anterior', 'posterior']);

/** A single word used as a verb, a pronoun, or a verb-headed / prepositional fragment is not an entity card. */
export function isRejectedEntityName(
  name: string,
  lexicon: LemmaLexicon,
  verbSurfaces: ReadonlySet<string>,
  prose = '',
): boolean {
  const cleaned = cleanName(name);
  if (cleaned.length < 2) return true;
  const lower = cleaned.toLowerCase();
  if (NOT_ENTITIES.has(lower) || NUMBER_WORDS.has(lower) || /^\d+$/.test(lower)) return true;
  const tokens = lower.split(/\s+/);
  if (tokens.length === 1) {
    const token = tokens[0] ?? '';
    if (NOT_ENTITIES.has(token) || NUMBER_WORDS.has(token) || DANGLING_MODIFIERS.has(token)) return true;
    if (verbSurfaces.has(token)) return true;
    if (lookupPos(lexicon, token) === 'VERB') return true;
    if (usedOnlyAsVerb(token, prose)) return true;
    return false;
  }
  const first = tokens[0] ?? '';
  const head = headWord(cleaned).toLowerCase();
  if (!head || NOT_ENTITIES.has(head) || NUMBER_WORDS.has(head)) return true;
  if (JUNK_LEADING_VERBS.has(first) || (verbSurfaces.has(first) && !SPATIAL_MODIFIERS.has(first))) return true;
  if (NOT_ENTITIES.has(first) && tokens.length >= 2) return true;
  for (let i = 1; i < tokens.length - 1; i += 1) {
    if (CLAUSE_PREPOSITIONS.has(tokens[i] ?? '')) return true;
  }
  if (NOT_ENTITIES.has(tokens[tokens.length - 1] ?? '')) return true;
  if (verbSurfaces.has(head) && tokens.every((token) => verbSurfaces.has(token) || lookupPos(lexicon, token) === 'VERB')) {
    return true;
  }
  return false;
}

function relSlug(raw: string): string {
  const slug = String(raw || 'relates_to')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'relates_to';
}

function uniqueTitle(findCard: (title: string) => CoreCardRecord | null, base: string): string {
  const cleaned = cleanName(base) || 'Passage';
  if (!findCard(cleaned)) return cleaned;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${cleaned} ${n}`;
    if (!findCard(candidate)) return candidate;
  }
  return `${cleaned} passage`;
}

interface MentionBucket {
  card: CoreCardRecord;
  sentences: string[];
  fresh: boolean;
}

function extractSentenceOneDefinition(sentence: string): { subject: string; definition: string; headTerm: string } | null {
  const text = String(sentence ?? '').trim().replace(/\.$/, '');
  const m = /^(?:The\s+|A\s+|An\s+)?([A-Za-z][A-Za-z0-9\s'-]{1,48}?)\s+(?:is|are)\s+((?:a|an|the)\s+[^;]{4,220})$/i.exec(text);
  if (!m?.[1] || !m?.[2]) return null;
  const subject = stripLeadingDeterminers(m[1]);
  const definition = cleanName(m[2]);
  const headClause = stripTrailingClause(definition);
  const headTerm = stripLeadingDeterminers(headClause.split(/\s+(?:in|of|with|for|from|on|at|by|through|into|that|which)\s+/i)[0] ?? '');
  if (!subject || !definition) return null;
  return { subject, definition, headTerm };
}

interface LiftedSemanticTriple {
  subject: string;
  rel: string;
  object: string;
  sentence: string;
}

/** Deterministically lift taxonomic, compositional, spatial, and causal triples from passage prose. */
function liftWikiSemanticTriples(sentences: readonly string[]): LiftedSemanticTriple[] {
  const out: LiftedSemanticTriple[] = [];
  const pushTriple = (rawS: string, rel: string, rawO: string, sentence: string): void => {
    const s = stripLeadingDeterminers(stripTrailingClause(rawS));
    const o = stripLeadingDeterminers(stripTrailingClause(rawO));
    if (!s || !o || s.toLowerCase() === o.toLowerCase()) return;
    if (s.split(/\s+/).length > 5 || o.split(/\s+/).length > 5) return;
    out.push({ subject: s, rel, object: o, sentence });
  };

  for (const sentence of sentences) {
    const trimmed = sentence.trim().replace(/\.$/, '');
    if (!trimmed) continue;

    // 1. Taxonomic definition: "<S> is a/an <O> [in the <Loc>] [that <verb> <Obj> ...]"
    const def = extractSentenceOneDefinition(trimmed);
    if (def) {
      if (def.headTerm) pushTriple(def.subject, 'is_a', def.headTerm, sentence);
      const locMatch = /\bin\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{2,40}?)(?:\s+(?:that|which|and|of|,)|$)/i.exec(def.definition);
      if (locMatch?.[1]) pushTriple(def.subject, 'located_in', locMatch[1], sentence);
      const relClause = /\b(?:that|which)\s+(pumps?|carries|supplies|delivers|prevents?|regulates?|drives?|nourishes?|oxygenates?|transports?)\s+([A-Za-z][A-Za-z\s-]{2,40}?)(?:\s+(through|into|to|from)\s+(.+)|$)/i.exec(def.definition);
      if (relClause) {
        const verb = relClause[1].toLowerCase();
        const obj = relClause[2];
        pushTriple(def.subject, verb, obj, sentence);
        if (relClause[3] && relClause[4]) {
          const prep = relClause[3].toLowerCase();
          const targets = relClause[4]
            .split(/\s+and\s+|\s*,\s*/i)
            .map((t) => stripLeadingDeterminers(t.replace(/\s+of\s+.+$/i, '')))
            .filter(Boolean);
          const spRel = prep === 'through' ? 'flows_through' : 'flows_to';
          for (const tgt of targets) {
            pushTriple(obj, spRel, tgt, sentence);
            pushTriple(def.subject, spRel, tgt, sentence);
          }
        }
      }
    }

    // 2. Compositional colon list: "<S> has/contains/consists of ...: <A>, <B>, <C>, and <D>"
    const listMatch = /^(?:The\s+|A\s+|An\s+|It\s+)?([A-Za-z][A-Za-z\s-]{1,40}?)\s+(?:has|have|contains?|consists?\s+of|comprises?|is\s+divided\s+into)\s+[^:]{1,40}:\s*(.+)$/i.exec(trimmed);
    if (listMatch?.[1] && listMatch?.[2]) {
      const whole = listMatch[1];
      const parts = listMatch[2]
        .split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
        .map((p) => stripLeadingDeterminers(p))
        .filter((p) => p.length >= 2);
      for (const part of parts) {
        pushTriple(whole, 'has_part', part, sentence);
        pushTriple(part, 'part_of', whole, sentence);
      }
    }

    // 3. Spatial "separates A and B"
    const sepMatch = /\b([A-Za-z][A-Za-z\s-]{1,36}?)\s+separates\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,36}?)\s+(?:and|from)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,36}?)(?:\s+(?:and|to|which|that)|,|$)/i.exec(trimmed);
    if (sepMatch) {
      pushTriple(sepMatch[1], 'separates', sepMatch[2], sentence);
      pushTriple(sepMatch[1], 'separates', sepMatch[3], sentence);
      pushTriple(sepMatch[2], 'adjacent_to', sepMatch[3], sentence);
    }

    // 4. Causal "prevents <X> (into/from <Y>)"
    const prevMatch = /\b([A-Za-z][A-Za-z\s-]{1,36}?)\s+and\s+prevents\s+([A-Za-z][A-Za-z\s-]{1,36}?)(?:\s+of\s+([A-Za-z][A-Za-z\s-]{1,28}?))?(?:\s+into\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?))?(?:,|$)/i.exec(trimmed)
      ?? /\b([A-Za-z][A-Za-z\s-]{1,36}?)\s+prevents\s+([A-Za-z][A-Za-z\s-]{1,36}?)(?:\s+of\s+([A-Za-z][A-Za-z\s-]{1,28}?))?(?:\s+into\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?))?(?:,|$)/i.exec(trimmed);
    if (prevMatch) {
      const actor = sepMatch ? sepMatch[1] : prevMatch[1];
      const preventedObj = prevMatch[3] ? prevMatch[3] : prevMatch[2];
      pushTriple(actor, 'prevents', preventedObj, sentence);
      if (prevMatch[4]) pushTriple(actor, 'protects', prevMatch[4], sentence);
    }

    // 5. Flow patterns: "<X> enters <Y>", "<X> returns to <Y>", "<X> pumps <Y> (to|into) <Z>"
    const enterMatch = /\b([A-Za-z][A-Za-z\s-]{1,32}?)\s+enters\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)(?:\s*(?:,|;|and\s+is|\.)|$)/i.exec(trimmed);
    if (enterMatch) {
      pushTriple(enterMatch[1], 'flows_to', enterMatch[2], sentence);
    }
    const returnMatch = /\b([A-Za-z][A-Za-z\s-]{1,32}?)\s+returns\s+to\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)(?:\s*(?:,|;|and\s+|\.)|$)/i.exec(trimmed);
    if (returnMatch) {
      pushTriple(returnMatch[1], 'returns_to', returnMatch[2], sentence);
    }
    const pumpToMatch = /\b(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)\s+pumps\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)\s+(?:to|into)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)(?:\s+(?:for|to|through|which|that)|,|$)/i.exec(trimmed);
    if (pumpToMatch) {
      pushTriple(pumpToMatch[1], 'pumps', pumpToMatch[2], sentence);
      pushTriple(pumpToMatch[1], 'flows_to', pumpToMatch[3], sentence);
      pushTriple(pumpToMatch[2], 'flows_to', pumpToMatch[3], sentence);
    }
    const forPurpMatch = /\bfor\s+([A-Za-z][A-Za-z-]{3,28})\b/i.exec(trimmed);
    if (forPurpMatch && pumpToMatch) {
      pushTriple(pumpToMatch[3], 'enables', forPurpMatch[1], sentence);
    }
    const isPumpedMatch = /\b(?:is|are)\s+pumped\s+(?:by\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,30}?)\s+)?(?:to|into)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,30}?)(?:\s+(?:for|to|through)|,|$)/i.exec(trimmed);
    if (isPumpedMatch) {
      if (isPumpedMatch[1] && enterMatch) {
        pushTriple(isPumpedMatch[1], 'pumps', enterMatch[1], sentence);
        pushTriple(isPumpedMatch[1], 'flows_to', isPumpedMatch[2], sentence);
      }
      if (enterMatch) pushTriple(enterMatch[1], 'flows_to', isPumpedMatch[2], sentence);
    }

    // 6. Compositional "is part of the <System>"
    const partOfMatch = /^(?:The\s+|A\s+|An\s+)?([A-Za-z][A-Za-z\s-]{1,36}?)\s+is\s+(?:part|a\s+part)\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,36}?)$/i.exec(trimmed);
    if (partOfMatch) {
      pushTriple(partOfMatch[1], 'part_of', partOfMatch[2], sentence);
      pushTriple(partOfMatch[2], 'has_part', partOfMatch[1], sentence);
    }

    // 7. Generic causal verbs
    const genCausal = /\b(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)\s+(nourishes?|supplies?|delivers?|carries|drives?|regulates?|transports?)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,36}?)(?:\s+(?:via|through|into|to|across)|,|$)/i.exec(trimmed);
    if (genCausal) {
      pushTriple(genCausal[1], genCausal[2].toLowerCase(), genCausal[3], sentence);
    }
    const toVerbMatch = /\b(?:to\s+)(nourish|supply|deliver|oxygenate|regulate|support)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{1,32}?)(?:,|\.|;|$)/i.exec(trimmed);
    if (toVerbMatch) {
      const anchor = def?.subject || pumpToMatch?.[1] || returnMatch?.[2] || '';
      if (anchor) pushTriple(anchor, toVerbMatch[1].toLowerCase(), toVerbMatch[2], sentence);
      if (pumpToMatch?.[3]) pushTriple(pumpToMatch[3], toVerbMatch[1].toLowerCase(), toVerbMatch[2], sentence);
    }

    // 8. Generic "<A> of the <B>" compositional link
    const ofMatch = /\b([A-Za-z][A-Za-z-]{2,24})\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{2,28}?)(?=[,.;:]|\s+(?:is|are|has|have|and|or|to|in|that|which)|$)/i.exec(trimmed);
    if (ofMatch && !/^(?:backflow|flow|type|kind|part|rest|end|amount|level|rate|form)$/i.test(ofMatch[1])) {
      pushTriple(ofMatch[1], 'part_of', ofMatch[2], sentence);
    }
  }

  return out;
}

export function ingestStoredPassage(deps: IngestPassageDeps): IngestPassageResult {
  const organToggles = resolvePantheonOrganToggles(process.env, deps.organToggles);
  let effectiveProse = deps.prose;
  let synReport: DataJitsuReport | null = null;
  if (organToggles.syn && !deps.synAlreadyApplied) {
    const shield = applyDataJitsuShield(deps.prose);
    effectiveProse = shield.sanitizedText;
    synReport = shield.report;
  }
  const isCodeMode = deps.analysis.codeMeta?.mode === 'code';
  const sourceTitle = isCodeMode
    ? String(deps.sourceTitle ?? '').trim() || 'Ingested code'
    : cleanName(deps.sourceTitle) || 'Ingested passage';
  const proseMask = isCodeMode ? null : scanAndMaskEmbeddedCodeBlocks(effectiveProse);
  const linguisticsText = isCodeMode ? '' : (proseMask ? proseMask.maskedText : effectiveProse);
  const sentences = isCodeMode ? [] : splitProseSentences(linguisticsText);
  const verbSurfaces = new Set<string>();
  if (!isCodeMode) {
    for (const triple of deps.analysis.svoTriples) {
      const surfaces = [triple.verb, triple.verbLemma, triple.predicate];
      for (const surface of surfaces) {
        const token = cleanName(String(surface ?? '')).toLowerCase();
        if (token) verbSurfaces.add(token);
      }
    }
  }

  const liftedTriples = isCodeMode ? [] : liftWikiSemanticTriples(sentences);
  const sentenceOneDef = !isCodeMode && sentences[0] ? extractSentenceOneDefinition(sentences[0]) : null;

  const narratorStore = getWorldNarratorStore(deps.world, deps.narratorStore);
  if (deps.narratorSidecarPath && !deps.narratorStore && narratorStore.size === 0) {
    try {
      const saved = loadNarratorReadingSidecar(deps.narratorSidecarPath);
      if (saved) narratorStore.restoreSnapshot(saved);
    } catch {
      // non-fatal sidecar load failure
    }
  }
  const priorReading = narratorStore.getActive(sourceTitle);
  const prior = priorReading?.boundName ?? null;
  const knownEntityNames: string[] = [];
  if (!isCodeMode) {
    for (const existing of deps.world.cards.values()) {
      if (!existing || existing.deleted || existing.nuid === deps.rootNuid) continue;
      if ((existing.tags ?? []).includes(PASSAGE_TAG)) continue;
      if (existing.title.trim()) knownEntityNames.push(existing.title.trim());
    }
  }

  let reading: NarratorReading = bindNarratorIdentity(
    [{ passageId: sourceTitle, text: linguisticsText }],
    {
      sourceSetId: sourceTitle,
      knownEntities: knownEntityNames,
      priorReading,
      sequence: narratorStore.nextSequence(sourceTitle),
      batchId: deps.batchId,
    },
  );

  let introduced: string | null = null;
  for (const sentence of sentences) {
    const name = detectSelfIntroduction(sentence);
    if (name && !isRejectedEntityName(name, deps.lexicon, verbSurfaces, effectiveProse)) {
      introduced = name;
      break;
    }
  }

  const boundIsRejected = Boolean(
    reading.boundName && isRejectedEntityName(reading.boundName, deps.lexicon, verbSurfaces, effectiveProse),
  );
  if (boundIsRejected) {
    reading = {
      ...reading,
      boundName: null,
      displayLabel: 'Narrator (unbound)',
      status: 'unbound',
      evidenceQuotes: [],
      unboundReason: 'no_candidate_cleared_threshold',
      hypothesisLinks: [],
    };
  }

  let narratorName: string | null = null;
  let basis: NarratorBinding['basis'] = null;
  let conflict: string | null = null;
  if (introduced && prior && introduced.toLowerCase() !== prior.toLowerCase()) {
    narratorName = prior;
    basis = 'same-source';
    conflict = `This passage says "I am ${introduced}", but source "${sourceTitle}" is already bound to ${prior}. First-person sentences stay with ${prior}.`;
    reading = {
      ...reading,
      boundName: prior,
      displayLabel: prior,
      status: 'bound',
      evidenceQuotes: priorReading?.evidenceQuotes ?? reading.evidenceQuotes,
      unboundReason: null,
      hypothesisLinks: priorReading?.hypothesisLinks ?? [],
    };
  } else if (introduced) {
    narratorName = introduced;
    basis = 'self-introduction';
    if (reading.boundName?.toLowerCase() !== introduced.toLowerCase() || reading.status !== 'bound') {
      const evidenceLine = sentences.find((s) => detectSelfIntroduction(s) === introduced) ?? effectiveProse;
      reading = {
        ...reading,
        boundName: introduced,
        displayLabel: introduced,
        status: 'bound',
        evidenceQuotes: [evidenceLine],
        unboundReason: null,
        hypothesisLinks: [
          {
            linkId: `hyp:${reading.readingId}:${introduced.toLowerCase().replace(/\s+/g, '_')}`,
            readingId: reading.readingId,
            sourceSetId: sourceTitle,
            speakerLabel: 'I',
            entityName: introduced,
            relation: 'speaker_equals_entity',
            kind: 'hypothesis_link',
            confidenceMilli: 700,
            evidenceQuotes: [evidenceLine],
            isEntityMerge: false,
            undoable: true,
            canonWrite: false,
          },
        ],
      };
    }
  } else if (reading.status === 'bound' && reading.boundName) {
    narratorName = reading.boundName;
    basis = prior && prior.toLowerCase() === reading.boundName.toLowerCase() ? 'same-source' : 'self-introduction';
  } else if (prior && priorReading) {
    narratorName = prior;
    basis = 'same-source';
    reading = {
      ...reading,
      boundName: prior,
      displayLabel: prior,
      status: 'bound',
      evidenceQuotes: priorReading.evidenceQuotes,
      unboundReason: null,
      hypothesisLinks: priorReading.hypothesisLinks.map((link) => ({
        ...link,
        linkId: `hyp:${reading.readingId}:${prior.toLowerCase().replace(/\s+/g, '_')}`,
        readingId: reading.readingId,
      })),
    };
  }
  narratorStore.record(reading);
  if (!deps.deferSidecarSave && deps.narratorSidecarPath) {
    try {
      saveNarratorReadingSidecar(deps.narratorSidecarPath, narratorStore.exportSnapshot());
    } catch {
      // non-fatal sidecar save failure
    }
  }

  const rawChunks: HeadingSectionChunk[] = deps.splitByHeadings
    ? splitMarkdownByHeadings(effectiveProse)
    : [{ heading: null, text: effectiveProse, sourceStart: 0, sourceEnd: effectiveProse.length }];
  const passageCards: CoreCardRecord[] = [];
  const passageNuids: string[] = [];
  const takenTitles = new Set<string>();
  const findUnique = (title: string): CoreCardRecord | null =>
    takenTitles.has(title.toLowerCase()) ? ({} as CoreCardRecord) : deps.findCard(title);

  for (const chunk of rawChunks) {
    const chunkTitle = uniqueTitle(findUnique, sourceTitle);
    takenTitles.add(chunkTitle.toLowerCase());
    const chunkNuid = deps.allocateNuid(chunkTitle, 'DOC');
    const chunkSentences = chunk.text === effectiveProse ? sentences : splitProseSentences(chunk.text);
    const chunkSummary = isCodeMode
      ? deps.analysis.codeMeta?.intentSummary || deps.analysis.loreScriptSummary || `Source file ${sourceTitle}`
      : chunkSentences[0]?.slice(0, 180) || chunk.heading || `Passage from ${sourceTitle}`;
    const chunkCard: CoreCardRecord = {
      id: chunkNuid,
      nuid: chunkNuid,
      version: 1,
      title: chunkTitle,
      sig: 'DOC',
      type: 'DOC',
      templateId: deps.templateId('DOC'),
      content: chunk.text,
      tags: isCodeMode ? [PASSAGE_TAG, INGEST_TAG, 'code-module'] : [PASSAGE_TAG, INGEST_TAG],
      fields: {
        summary: chunkSummary.slice(0, 240),
        source_title: sourceTitle,
        passage_id: sourceTitle,
        source_span: [chunk.sourceStart, chunk.sourceEnd],
        source_start: chunk.sourceStart,
        source_end: chunk.sourceEnd,
        ...(isCodeMode && deps.analysis.codeMeta?.language ? { code_language: deps.analysis.codeMeta.language } : {}),
        ...(chunk.heading ? { section_heading: chunk.heading } : {}),
        ...(synReport && synReport.securityTags.length > 0 ? { syn_security_tags: synReport.securityTags } : {}),
      },
    };
    if (deps.autoTagMode !== 'off') {
      const autoRes = evaluateAutoTagsForCard({
        card: chunkCard,
        world: deps.world,
        currentTick: deps.world.tick,
        enabledPacks: deps.enabledTagPacks,
      });
      if (autoRes.nextInferredTags.length > 0) {
        chunkCard.fields.inferred_tags = autoRes.nextInferredTags;
      }
    }
    deps.createCard(chunkCard);
    passageCards.push(chunkCard);
    passageNuids.push(chunkNuid);
  }
  const passageCard = passageCards[0];
  const passageNuid = passageCard.nuid;
  const passageTitle = passageCard.title;

  const byKey = new Map<string, MentionBucket>();
  const createdNuids: string[] = [...passageNuids];
  const stubNuids: string[] = [];
  const mergedStubs: Record<string, string> = {};
  const sourceSpans: Record<string, [number, number]> = {};
  const aliasesByKey = new Map<string, Set<string>>();

  const remember = (card: CoreCardRecord, fresh: boolean): MentionBucket => {
    const key = card.title.toLowerCase();
    const existing = byKey.get(key);
    if (existing) return existing;
    const bucket: MentionBucket = { card, sentences: [], fresh };
    byKey.set(key, bucket);
    return bucket;
  };

  const names: Array<{ name: string; sig?: string; sentence: string }> = [];
  const sanitizeDerivedText = (text: string): string =>
    organToggles.syn && !deps.synAlreadyApplied && text
      ? applyDataJitsuShield(text).sanitizedText
      : text;
  const pushName = (raw: string, sig: string | undefined, sentence: string): void => {
    if (isCodeMode) {
      const exact = String(raw ?? '').trim();
      if (!exact || exact.toLowerCase() === sourceTitle.toLowerCase()) return;
      names.push({ name: exact, sig, sentence: sanitizeDerivedText(sentence) });
      return;
    }
    const cleaned = stripLeadingDeterminers(stripTrailingClause(raw));
    if (!cleaned || isRejectedEntityName(cleaned, deps.lexicon, verbSurfaces, effectiveProse)) return;
    names.push({ name: cleaned, sig, sentence: sanitizeDerivedText(sentence) });
  };

  if (narratorName) pushName(narratorName, undefined, sentences.find((s) => detectSelfIntroduction(s)) ?? sentences[0] ?? effectiveProse);
  if (conflict && introduced) {
    pushName(introduced, undefined, sentences.find((s) => detectSelfIntroduction(s)) ?? sentences[0] ?? effectiveProse);
  }

  for (const entity of deps.analysis.entities as SagaExtractedEntity[]) {
    const evidence = entity.evidenceSentences?.[0] || sentences[0] || (isCodeMode ? entity.name : effectiveProse);
    pushName(entity.name, entity.sig, evidence);
  }
  for (const chunk of deps.analysis.nounChunks) {
    const phrase = cleanName(chunk.text || chunk.head || '');
    const head = cleanName(chunk.head || '');
    const chosen = phrase.includes(' ') ? phrase : head || phrase;
    pushName(chosen, chunk.inferredSig, sentences[0] || effectiveProse);
  }
  for (const lt of liftedTriples) {
    pushName(lt.subject, undefined, lt.sentence);
    pushName(lt.object, undefined, lt.sentence);
  }

  const multiWordUnique = isCodeMode
    ? []
    : Array.from(new Set(names.map((e) => e.name).filter((n) => n.includes(' ')))).sort((a, b) => b.length - a.length);
  const stubAliasMap = new Map<string, string>();
  const singleWordCandidates = isCodeMode
    ? []
    : Array.from(new Set(names.map((e) => e.name.toLowerCase()).filter((n) => !n.includes(' '))));
  for (const shortName of singleWordCandidates) {
    const tailMatches = multiWordUnique.filter((full) => full.toLowerCase().endsWith(` ${shortName}`));
    if (tailMatches.length === 1) {
      const target = tailMatches[0];
      stubAliasMap.set(shortName, target);
      mergedStubs[shortName] = target;
      const tKey = target.toLowerCase();
      if (!aliasesByKey.has(tKey)) aliasesByKey.set(tKey, new Set());
      aliasesByKey.get(tKey)!.add(shortName);
    }
  }
  const canonicalEntityName = (raw: string): string => {
    if (isCodeMode) return String(raw ?? '').trim();
    const cleaned = stripLeadingDeterminers(stripTrailingClause(raw));
    return stubAliasMap.get(cleaned.toLowerCase()) ?? cleaned;
  };

  const longer = multiWordUnique.map((n) => n.toLowerCase());
  const suppressed = new Set<string>();
  if (!isCodeMode) {
    for (const entry of names) {
      const lower = entry.name.toLowerCase();
      if (lower.includes(' ')) continue;
      if (stubAliasMap.has(lower) || longer.some((full) => full.endsWith(` ${lower}`) || full.startsWith(`${lower} `))) {
        suppressed.add(lower);
      }
    }
  }

  const ensureCard = (
    rawName: string,
    sigHint: string | undefined,
    provenance: string,
    sentence: string,
  ): CoreCardRecord | null => {
    const name = canonicalEntityName(rawName);
    if (!name || (!isCodeMode && isRejectedEntityName(name, deps.lexicon, verbSurfaces, effectiveProse))) return null;
    const key = name.toLowerCase();
    const known = byKey.get(key);
    if (known) return known.card;
    const existing = deps.findCard(name);
    if (existing && existing.nuid !== deps.rootNuid && !(existing.tags ?? []).includes(PASSAGE_TAG)) {
      return remember(existing, false).card;
    }
    const sig = deps.inferSig(name, sigHint);
    const nuid = deps.allocateNuid(name, sig);
    const span = isCodeMode ? null : findSourceSpan(effectiveProse, name);
    if (span) sourceSpans[nuid] = span;

    const isDefSubject =
      Boolean(sentenceOneDef) &&
      (canonicalEntityName(sentenceOneDef!.subject).toLowerCase() === key ||
        sentenceOneDef!.subject.toLowerCase() === key);
    const summaryText = isDefSubject
      ? sentenceOneDef!.definition
      : isCodeMode
        ? sentence.slice(0, 180) || `Referenced in ${sourceTitle}`
        : `Mentioned in ${sourceTitle}`;
    const aliasSet = aliasesByKey.get(key);
    const safeSentence = sanitizeDerivedText(sentence);

    const card: CoreCardRecord = {
      id: nuid,
      nuid,
      version: 1,
      title: name,
      sig,
      type: sig,
      templateId: deps.templateId(sig),
      content: safeSentence.slice(0, 2000),
      tags: provenance === 'ingest-stub' ? [INGEST_TAG, STUB_TAG] : isCodeMode ? [INGEST_TAG, 'code-symbol'] : [INGEST_TAG],
      fields: {
        summary: summaryText,
        ...(isDefSubject ? { definition: sentenceOneDef!.definition } : {}),
        ...(aliasSet && aliasSet.size > 0 ? { aliases: Array.from(aliasSet) } : {}),
        ...(span ? { source_span: span, source_start: span[0], source_end: span[1] } : {}),
        source_title: sourceTitle,
        provenance,
        provenance_sentence: safeSentence.slice(0, 500),
      },
    };
    deps.createCard(card);
    createdNuids.push(nuid);
    if (provenance === 'ingest-stub') stubNuids.push(nuid);
    return remember(card, true).card;
  };

  if (!isCodeMode) {
    for (const entry of names) {
      const lower = entry.name.toLowerCase();
      if (lower.includes(' ')) continue;
      if (longer.some((full) => full.endsWith(` ${lower}`) || full.startsWith(`${lower} `))) suppressed.add(lower);
    }
  }

  for (const entry of names) {
    if (suppressed.has(entry.name.toLowerCase())) continue;
    ensureCard(entry.name, entry.sig, 'ingest-entity', entry.sentence);
  }

  const addSentence = (card: CoreCardRecord | null, sentence: string): void => {
    if (!card) return;
    const bucket = remember(card, false);
    const line = sentence.trim();
    if (!line || bucket.sentences.includes(line)) return;
    if (bucket.sentences.length >= 80) return;
    bucket.sentences.push(line);
  };

  for (const sentence of sentences) {
    if (narratorName && hasUnquotedFirstPerson(sentence)) {
      addSentence(byKey.get(narratorName.toLowerCase())?.card ?? deps.findCard(narratorName), sentence);
    }
    const titled = Array.from(byKey.values()).sort((a, b) => b.card.title.length - a.card.title.length);
    for (const bucket of titled) {
      if (containsWholeTerm(sentence, bucket.card.title)) {
        addSentence(bucket.card, sentence);
      } else {
        const aliasSet = aliasesByKey.get(bucket.card.title.toLowerCase());
        if (aliasSet) {
          for (const alias of aliasSet) {
            if (containsWholeTerm(sentence, alias)) {
              addSentence(bucket.card, sentence);
              break;
            }
          }
        }
      }
    }
    const seenTitles = new Set(titled.map((bucket) => bucket.card.title.toLowerCase()));
    for (const card of deps.world.cards.values()) {
      if (!card || card.deleted || card.nuid === deps.rootNuid) continue;
      if ((card.tags ?? []).includes(PASSAGE_TAG)) continue;
      const title = cleanName(card.title);
      if (title.length < 3 || seenTitles.has(title.toLowerCase())) continue;
      if (!containsWholeTerm(sentence, title)) continue;
      seenTitles.add(title.toLowerCase());
      addSentence(card, sentence);
    }
  }

  let linkSeq = deps.world.links.length + 1;
  let createdLinks = 0;
  let semanticLinks = 0;
  const arrows: string[] = [];
  const linked = new Set<string>();

  const addLink = (source: CoreCardRecord, target: CoreCardRecord, rel: string): void => {
    if (source.nuid === target.nuid) return;
    const key = `${source.nuid}|${rel}|${target.nuid}`;
    if (linked.has(key)) return;
    if (deps.existingLinkKeys) {
      if (deps.existingLinkKeys.has(key)) {
        linked.add(key);
        return;
      }
    } else if (
      deps.world.links.some(
        (link) => link.sourceNuid === source.nuid && link.targetNuid === target.nuid && link.relationshipType === rel,
      )
    ) {
      linked.add(key);
      return;
    }
    const id = `lnk-ing-${linkSeq}`;
    linkSeq += 1;
    deps.createLink({
      id,
      sourceNuid: source.nuid,
      targetNuid: target.nuid,
      relationshipType: rel,
      direction: 'forward',
      axis: inferSemanticAxis(rel, deps.axisFor),
      weightMilli: rel === 'mentioned_in' ? 700 : 1000,
      isBidirectional: false,
    });
    linked.add(key);
    if (deps.existingLinkKeys) deps.existingLinkKeys.add(key);
    createdLinks += 1;
    if (rel !== 'mentioned_in') semanticLinks += 1;
    arrows.push(deps.formatArrow(source.title, rel, target.title));
  };

  const resolveEnd = (raw: string, sentence: string): CoreCardRecord | null => {
    const cleaned = canonicalEntityName(raw);
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    if (isCodeMode && (lower === sourceTitle.toLowerCase() || lower === passageTitle.toLowerCase())) {
      return passageCard;
    }
    if (
      narratorName &&
      (((lower === 'i' || lower === 'me') && hasUnquotedFirstPerson(sentence)) ||
        lower === 'narrator' ||
        lower === narratorName.toLowerCase())
    ) {
      return byKey.get(narratorName.toLowerCase())?.card ?? deps.findCard(narratorName);
    }
    if (!isCodeMode && isRejectedEntityName(cleaned, deps.lexicon, verbSurfaces, effectiveProse)) return null;
    return (
      byKey.get(lower)?.card ??
      deps.findCard(cleaned) ??
      ensureCard(cleaned, undefined, 'ingest-stub', sanitizeDerivedText(sentence || effectiveProse))
    );
  };

  for (const triple of deps.analysis.svoTriples.slice(0, isCodeMode ? 96 : 48)) {
    const safeTripleSentence = sanitizeDerivedText(triple.sentence);
    const subject = resolveEnd(triple.subject, safeTripleSentence);
    const object = resolveEnd(triple.object, safeTripleSentence);
    if (!subject || !object) continue;
    const rel = relSlug(triple.predicate || triple.verbLemma || triple.verb || 'relates_to');
    if (subject.nuid !== passageCard.nuid) addSentence(subject, safeTripleSentence);
    if (object.nuid !== passageCard.nuid) addSentence(object, safeTripleSentence);
    addLink(subject, object, rel);
  }

  for (const lt of liftedTriples) {
    const subject = resolveEnd(lt.subject, lt.sentence);
    const object = resolveEnd(lt.object, lt.sentence);
    if (!subject || !object) continue;
    const rel = relSlug(lt.rel);
    addSentence(subject, lt.sentence);
    addSentence(object, lt.sentence);
    addLink(subject, object, rel);
  }

  const linkMentionedChunks = (entityCard: CoreCardRecord, mentionSentences: readonly string[]): void => {
    if (passageCards.length === 1) {
      addLink(entityCard, passageCard, 'mentioned_in');
      return;
    }
    let linked = 0;
    for (const chunkCard of passageCards) {
      const chunkBody = String(chunkCard.content ?? '');
      if (mentionSentences.some((s) => s && chunkBody.includes(s))) {
        addLink(entityCard, chunkCard, 'mentioned_in');
        linked += 1;
      }
    }
    if (linked === 0) {
      addLink(entityCard, passageCard, 'mentioned_in');
    }
  };

  for (const bucket of byKey.values()) {
    if (bucket.sentences.length === 0) continue;
    const priorLog = String(bucket.card.fields?.mention_log ?? '').trim();
    const freshLines = bucket.sentences.filter((sentence) => !priorLog.includes(`${sourceTitle}\t${sentence}`));
    if (freshLines.length === 0) {
      linkMentionedChunks(bucket.card, bucket.sentences);
      continue;
    }
    const line = freshLines.map((sentence) => `${sourceTitle}\t${sentence}`).join('\n');
    const mentionLog = priorLog ? `${priorLog}\n${line}` : line;
    const content = String(bucket.card.content ?? '');
    const addition = bucket.sentences.filter((sentence) => sentence && !content.includes(sentence)).join('\n');
    const nextContent =
      addition && content.length < 8000 ? `${content}${content ? '\n' : ''}${addition}`.slice(0, 8000) : content;
    deps.updateCard(bucket.card.nuid, {
      ...(nextContent !== content ? { content: nextContent } : {}),
      fields: {
        mention_log: mentionLog,
        mention_count: String(mentionLog.split('\n').filter(Boolean).length),
      },
    });
    linkMentionedChunks(bucket.card, bucket.sentences);
  }

  return {
    passageNuid,
    passageNuids,
    passageTitle,
    createdNuids,
    mentionedNuids: Array.from(byKey.values())
      .filter((bucket) => bucket.sentences.length > 0)
      .map((bucket) => bucket.card.nuid),
    createdLinks,
    arrows,
    narrator: {
      name: narratorName,
      basis,
      conflict,
      limits: conflict ? [...NARRATOR_BINDING_LIMITS, conflict] : [...NARRATOR_BINDING_LIMITS],
      reading,
      hypothesisLinks: reading.hypothesisLinks,
    },
    stubNuids,
    mergedStubs,
    sourceSpans,
    semanticLinks,
    ...(synReport ? { synReport } : {}),
  };
}
