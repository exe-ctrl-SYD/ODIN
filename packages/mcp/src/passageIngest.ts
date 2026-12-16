// @target: /packages/mcp/src/passageIngest.ts | @lang: typescript | @theory: Symbolic Ingestion
// @intent: Keep an ingested passage as stored text, record every mention against its card and sentence, stub missing triple ends, and bind a conservative first-person self-introduction.

import type { CoreCardRecord, CoreLinkRecord, CoreWorldState } from '@workspace/core';
import type { TextacyExtractedEntity, TextacyProseAnalysis, TextacySVOTriple } from '@workspace/linguistics';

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
]);

const NUMBER_WORDS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'first', 'second', 'third',
]);

const NAME_LEAD = new Set(['the', 'a', 'an']);

export interface LemmaLexicon {
  lookupLemmaAndPos(word: string): { pos: string } | null;
}

export interface NarratorBinding {
  name: string | null;
  basis: 'self-introduction' | 'same-source' | null;
  conflict: string | null;
  limits: string[];
}

export interface IngestPassageResult {
  passageNuid: string;
  passageTitle: string;
  createdNuids: string[];
  mentionedNuids: string[];
  createdLinks: number;
  arrows: string[];
  narrator: NarratorBinding;
  stubNuids: string[];
}

export interface IngestPassageDeps {
  world: CoreWorldState;
  worldId: string;
  lexicon: LemmaLexicon;
  actor: string;
  batchId: string;
  sourceTitle: string;
  prose: string;
  analysis: TextacyProseAnalysis;
  rootNuid: string;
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
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
    .trim();
}

function headWord(name: string): string {
  const parts = name.split(/\s+/);
  return (parts[parts.length - 1] ?? '').replace(/[^A-Za-z'-]/g, '');
}

function isFirstPersonSentence(sentence: string): boolean {
  return /(?:^|[^A-Za-z])(I|I\x27m|I\u2019m|I\x27d|I\u2019d|I\x27ll|I\u2019ll|I\x27ve|I\u2019ve|me|my|myself)(?:[^A-Za-z]|$)/.test(
    sentence,
  );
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
 * Bind "I am Name", "I'm Name", or "my name is Name" at the start of a sentence.
 * Returns null when the sentence does not make that introduction.
 */
export function detectSelfIntroduction(sentence: string): string | null {
  const text = sentence.trim();
  const patterns = [
    /^I am ([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/,
    /^I\x27m ([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/,
    /^I\u2019m ([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/,
    /^[Mm]y name is ([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (!match?.[1]) continue;
    const name = cleanName(match[1]);
    const lead = name.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (!name || NAME_LEAD.has(lead)) continue;
    return name;
  }
  return null;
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

/** A single word used as a verb, a pronoun, or a function word is not an entity card. */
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
    if (NOT_ENTITIES.has(token) || NUMBER_WORDS.has(token)) return true;
    if (verbSurfaces.has(token)) return true;
    if (lookupPos(lexicon, token) === 'VERB') return true;
    if (usedOnlyAsVerb(token, prose)) return true;
    return false;
  }
  const head = headWord(cleaned).toLowerCase();
  if (!head || NOT_ENTITIES.has(head) || NUMBER_WORDS.has(head)) return true;
  if (verbSurfaces.has(head) && tokens.every((token) => verbSurfaces.has(token) || lookupPos(lexicon, token) === 'VERB')) {
    return true;
  }
  return false;
}

function findSourceNarrator(world: CoreWorldState, sourceTitle: string): string | null {
  let found: string | null = null;
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (!(card.tags ?? []).includes(PASSAGE_TAG)) continue;
    if (String(card.fields?.source_title ?? '') !== sourceTitle) continue;
    const name = cleanName(String(card.fields?.narrator_name ?? ''));
    if (!name) continue;
    if (!found) found = name;
  }
  return found;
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

export function ingestStoredPassage(deps: IngestPassageDeps): IngestPassageResult {
  const sourceTitle = cleanName(deps.sourceTitle) || 'Ingested passage';
  const sentences = splitProseSentences(deps.prose);
  const verbSurfaces = new Set<string>();
  for (const triple of deps.analysis.svoTriples) {
    const surfaces = [triple.verb, triple.verbLemma, triple.predicate];
    for (const surface of surfaces) {
      const token = cleanName(String(surface ?? '')).toLowerCase();
      if (token) verbSurfaces.add(token);
    }
  }

  let introduced: string | null = null;
  for (const sentence of sentences) {
    const name = detectSelfIntroduction(sentence);
    if (name && !isRejectedEntityName(name, deps.lexicon, verbSurfaces, deps.prose)) {
      introduced = name;
      break;
    }
  }
  const prior = findSourceNarrator(deps.world, sourceTitle);
  let narratorName: string | null = null;
  let basis: NarratorBinding['basis'] = null;
  let conflict: string | null = null;
  if (introduced && prior && introduced.toLowerCase() !== prior.toLowerCase()) {
    narratorName = prior;
    basis = 'same-source';
    conflict = `This passage says "I am ${introduced}", but source "${sourceTitle}" is already bound to ${prior}. First-person sentences stay with ${prior}.`;
  } else if (introduced) {
    narratorName = introduced;
    basis = 'self-introduction';
  } else if (prior) {
    narratorName = prior;
    basis = 'same-source';
  }

  const passageTitle = uniqueTitle(deps.findCard, sourceTitle);
  const passageSig = 'DOC';
  const passageNuid = deps.allocateNuid(passageTitle, passageSig);
  const passageCard: CoreCardRecord = {
    id: passageNuid,
    nuid: passageNuid,
    version: 1,
    title: passageTitle,
    sig: passageSig,
    type: passageSig,
    templateId: deps.templateId(passageSig),
    content: deps.prose,
    tags: [PASSAGE_TAG, INGEST_TAG],
    fields: {
      summary: sentences[0]?.slice(0, 180) || `Passage from ${sourceTitle}`,
      source_title: sourceTitle,
      passage_id: sourceTitle,
      ...(narratorName ? { narrator_name: narratorName, narrator_basis: basis ?? '' } : {}),
    },
  };
  deps.createCard(passageCard);

  const byKey = new Map<string, MentionBucket>();
  const createdNuids: string[] = [passageNuid];
  const stubNuids: string[] = [];

  const remember = (card: CoreCardRecord, fresh: boolean): MentionBucket => {
    const key = card.title.toLowerCase();
    const existing = byKey.get(key);
    if (existing) return existing;
    const bucket: MentionBucket = { card, sentences: [], fresh };
    byKey.set(key, bucket);
    return bucket;
  };

  const ensureCard = (
    rawName: string,
    sigHint: string | undefined,
    provenance: string,
    sentence: string,
  ): CoreCardRecord | null => {
    const name = cleanName(rawName);
    if (!name || isRejectedEntityName(name, deps.lexicon, verbSurfaces, deps.prose)) return null;
    const key = name.toLowerCase();
    const known = byKey.get(key);
    if (known) return known.card;
    const existing = deps.findCard(name);
    if (existing && existing.nuid !== deps.rootNuid && !(existing.tags ?? []).includes(PASSAGE_TAG)) {
      return remember(existing, false).card;
    }
    const sig = deps.inferSig(name, sigHint);
    const nuid = deps.allocateNuid(name, sig);
    const card: CoreCardRecord = {
      id: nuid,
      nuid,
      version: 1,
      title: name,
      sig,
      type: sig,
      templateId: deps.templateId(sig),
      content: sentence.slice(0, 2000),
      tags: provenance === 'ingest-stub' ? [INGEST_TAG, STUB_TAG] : [INGEST_TAG],
      fields: {
        summary: `Mentioned in ${sourceTitle}`,
        source_title: sourceTitle,
        provenance,
        provenance_sentence: sentence.slice(0, 500),
      },
    };
    deps.createCard(card);
    createdNuids.push(nuid);
    if (provenance === 'ingest-stub') stubNuids.push(nuid);
    return remember(card, true).card;
  };

  const names: Array<{ name: string; sig?: string; sentence: string }> = [];
  const pushName = (raw: string, sig: string | undefined, sentence: string): void => {
    const name = cleanName(raw);
    if (!name) return;
    names.push({ name, sig, sentence });
  };

  if (narratorName) pushName(narratorName, undefined, sentences.find((s) => detectSelfIntroduction(s)) ?? sentences[0] ?? deps.prose);
  if (conflict && introduced) {
    pushName(introduced, undefined, sentences.find((s) => detectSelfIntroduction(s)) ?? deps.prose);
  }

  for (const entity of deps.analysis.entities as TextacyExtractedEntity[]) {
    const evidence = entity.evidenceSentences?.[0] || sentences[0] || deps.prose;
    pushName(entity.name, entity.sig, evidence);
  }
  for (const chunk of deps.analysis.nounChunks) {
    const phrase = cleanName(chunk.text || chunk.head || '');
    const head = cleanName(chunk.head || '');
    const chosen = phrase.includes(' ') ? phrase : head || phrase;
    pushName(chosen, chunk.inferredSig, sentences[0] || deps.prose);
  }

  const longer = names
    .map((entry) => entry.name.toLowerCase())
    .filter((name) => name.includes(' '))
    .sort((a, b) => b.length - a.length);
  const suppressed = new Set<string>();
  for (const entry of names) {
    const lower = entry.name.toLowerCase();
    if (lower.includes(' ')) continue;
    if (longer.some((full) => full.endsWith(` ${lower}`) || full.startsWith(`${lower} `))) suppressed.add(lower);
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
    if (narratorName && isFirstPersonSentence(sentence)) {
      addSentence(byKey.get(narratorName.toLowerCase())?.card ?? deps.findCard(narratorName), sentence);
    }
    const titled = Array.from(byKey.values()).sort((a, b) => b.card.title.length - a.card.title.length);
    for (const bucket of titled) {
      if (containsWholeTerm(sentence, bucket.card.title)) addSentence(bucket.card, sentence);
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
  const arrows: string[] = [];
  const linked = new Set<string>();

  const addLink = (source: CoreCardRecord, target: CoreCardRecord, rel: string): void => {
    if (source.nuid === target.nuid) return;
    const key = `${source.nuid}|${rel}|${target.nuid}`;
    if (linked.has(key)) return;
    if (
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
      axis: deps.axisFor(rel),
      weightMilli: rel === 'mentioned_in' ? 700 : 1000,
      isBidirectional: false,
    });
    linked.add(key);
    createdLinks += 1;
    arrows.push(deps.formatArrow(source.title, rel, target.title));
  };

  const resolveEnd = (raw: string, triple: TextacySVOTriple): CoreCardRecord | null => {
    const name = cleanName(raw);
    if (!name) return null;
    const lower = name.toLowerCase();
    if (narratorName && (lower === 'i' || lower === 'me' || lower === 'narrator' || lower === narratorName.toLowerCase())) {
      return byKey.get(narratorName.toLowerCase())?.card ?? deps.findCard(narratorName);
    }
    if (isRejectedEntityName(name, deps.lexicon, verbSurfaces, deps.prose)) return null;
    return (
      byKey.get(lower)?.card ??
      deps.findCard(name) ??
      ensureCard(name, undefined, 'ingest-stub', triple.sentence || deps.prose)
    );
  };

  for (const triple of deps.analysis.svoTriples.slice(0, 48)) {
    const subject = resolveEnd(triple.subject, triple);
    const object = resolveEnd(triple.object, triple);
    if (!subject || !object) continue;
    const rel = relSlug(triple.verbLemma || triple.verb || triple.predicate || 'relates_to');
    addSentence(subject, triple.sentence);
    addSentence(object, triple.sentence);
    addLink(subject, object, rel);
  }

  for (const bucket of byKey.values()) {
    if (bucket.sentences.length === 0) continue;
    const priorLog = String(bucket.card.fields?.mention_log ?? '').trim();
    const freshLines = bucket.sentences.filter((sentence) => !priorLog.includes(`${sourceTitle}\t${sentence}`));
    if (freshLines.length === 0) {
      addLink(bucket.card, passageCard, 'mentioned_in');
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
    addLink(bucket.card, passageCard, 'mentioned_in');
  }

  return {
    passageNuid,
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
    },
    stubNuids,
  };
}
