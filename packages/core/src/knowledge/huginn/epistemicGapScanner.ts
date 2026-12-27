// @target: /packages/core/src/knowledge/huginn/epistemicGapScanner.ts [new file] | @lang: typescript | @theory: Information Theory & Fractal Epistemology
// @intent: Discover question-driven epistemic gaps across card SIG templates, unlinked [[mentions]], Yggdrasil synset stubs, and seeded gloss closure without allocating whole-document regex arrays.

import {
  getDefaultTemplateForSig,
  getTemplateById,
  isShadowTemplate,
  isShadowTemplateFieldKey,
  listTemplateFields,
  resolveTemplateField,
  type LoreTemplateFieldType,
} from '../../cards/templateRegistry';
import {
  YGGDRASIL_LEXICAL_TEMPLATE,
  type LexicalPos,
  type YggdrasilLexicalGraph,
} from '../../cognition/yggdrasilLexicalGraph';
import type { CoreCardRecord } from '../../persistence/store';
import { isShadowField, stripShadowBoxText } from './chokePoint';
import {
  isLexicalConceptCard,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  isSystemProtectedCard,
} from './systemBoundaryGuard';

export interface MissingTemplateFieldGap {
  cardNuid: string;
  cardTitle: string;
  cardSig: string;
  templateId: string;
  templateTitle: string;
  fieldKey: string;
  fieldPath: string;
  fieldLabel: string;
  fieldType: LoreTemplateFieldType;
  description: string;
  questions: string[];
  examples: string[];
  linksTo: string[];
  reason: 'explicit_tbd' | 'missing_template_field';
  priority: number;
  existingQuestion?: string;
}

export interface UnlinkedMentionGap {
  sourceNuid: string;
  sourceTitle: string;
  sourceSig: string;
  targetRef: string;
  question: string;
}

export interface RawUnknownWordGap {
  word: string;
  spans: Array<{ cardNuid: string; start: number; end: number }>;
  mentionCount: number;
  status: 'provisional' | 'promoted' | 'untracked';
  cardNuid?: string;
}

export interface EpistemicGapScanResult {
  missingTemplateFields: MissingTemplateFieldGap[];
  unlinkedMentions: UnlinkedMentionGap[];
  rawUnknownWords?: RawUnknownWordGap[];
}

export interface SynsetEnrichmentGap {
  synsetId: string;
  lemma: string;
  pos: LexicalPos;
  sig: string;
  field: 'definition' | 'meronym_parts' | 'preconditions' | 'effects';
  fieldLabel: string;
  question: string;
  reason: 'placeholder_stub' | 'missing_meronyms' | 'missing_verb_valency';
  currentGloss: string;
  priority: number;
}

export interface GlossClosureGap {
  term: string;
  frequency: number;
  sources: Array<'seed-gloss' | 'vault-prose'>;
  sampleContext: string;
  sourceIds: string[];
  question: string;
}

export interface LexicalSeedGapScanResult {
  synsetGaps: SynsetEnrichmentGap[];
  glossClosureGaps: GlossClosureGap[];
  totalUndefinedSeedTokens: number;
  rawUnknownWords?: RawUnknownWordGap[];
}

const GAP_SCANNER_STOPWORDS = new Set<string>([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'two', 'three',
  'our', 'out', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how', 'that', 'this',
  'with', 'have', 'has', 'been', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'shall',
  'about', 'above', 'across', 'after', 'against', 'along', 'among', 'around', 'before', 'behind', 'below',
  'beneath', 'beside', 'between', 'beyond', 'during', 'except', 'inside', 'into', 'near', 'onto', 'outside',
  'over', 'past', 'since', 'through', 'throughout', 'toward', 'under', 'underneath', 'until', 'upon',
  'within', 'without', 'than', 'then', 'them', 'they', 'their', 'theirs', 'there', 'these', 'those',
  'she', 'him', 'his', 'hers', 'its', 'itself', 'themselves', 'ourselves', 'yourself', 'myself',
  'such', 'some', 'any', 'each', 'every', 'both', 'few', 'many', 'more', 'most', 'much', 'several',
  'other', 'another', 'same', 'own', 'only', 'also', 'even', 'just', 'still', 'very', 'well', 'often',
  'usually', 'typically', 'generally', 'especially', 'sometimes', 'always', 'never', 'here', 'whereby',
  'being', 'having', 'doing', 'making', 'used', 'using', 'use', 'uses', 'made', 'make', 'makes',
  'type', 'kind', 'sort', 'form', 'way', 'ways', 'thing', 'things', 'something', 'someone', 'anything',
  'everything', 'nothing', 'person', 'entity', 'object', 'concept', 'category', 'meaning', 'sense',
  'containing', 'consisting', 'composed', 'comprising', 'including', 'relating', 'related', 'characterized',
  'associated', 'designed', 'intended', 'built', 'formed', 'found', 'known', 'called', 'defined', 'capable',
  'refers', 'refer', 'indicating', 'indicate', 'following', 'aspects', 'aspect', 'different', 'specific',
  'basic', 'measured', 'changing', 'attached', 'together', 'independent', 'whole', 'unit', 'units',
  'sequence', 'group', 'large', 'small', 'short', 'long', 'upper', 'lower', 'central', 'entries', 'entry',
  'unlinked', 'linked', 'anchored', 'fr' + 'om', 'wh' + 'ere', 'nor', 'yet', 'per', 'via', 'non', 'etc',
]);

interface TbdCheck {
  isTbd: boolean;
  question?: string;
}

function inspectTbdValue(value: unknown): TbdCheck {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const rec = value as { kind?: unknown; question?: unknown };
    if (rec.kind === 'tbd') {
      const q = typeof rec.question === 'string' && rec.question.trim() ? rec.question.trim() : undefined;
      return q ? { isTbd: true, question: q } : { isTbd: true };
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const m = /^\[(?:TBD|To Be Determined)(?::\s*([^\]]*))?\]\.?$/i.exec(trimmed);
    if (m) {
      const q = m[1]?.trim();
      return q ? { isTbd: true, question: q } : { isTbd: true };
    }
    if (/^TBD$/i.test(trimmed)) {
      return { isTbd: true };
    }
  }
  return { isTbd: false };
}

function isPopulatedFieldValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isPopulatedFieldValue(item)) return true;
    }
    return false;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length > 0;
  }
  return false;
}

const STRUCTURAL_GAP_SKIP_TAGS = new Set<string>([
  'source-box',
  'source-section',
  'odin-task',
  'source-passage',
  'passage',
  'model-hypothesis',
  'emergent-thesis',
  'dialectical-bridge',
  'domain-bridge',
  'convergent-bridge',
]);

const REDUNDANT_IDENTITY_FIELD_SLUGS = new Set<string>([
  'name',
  'title',
  'full_name',
  'per_full_name',
  'cha_name',
  'loc_name',
  'loc_location_name',
  'org_name',
  'itm_item_name_designations',
  'concept_definition_term',
]);

function isExcludedContainerOrSynthesisCard(card: CoreCardRecord): boolean {
  for (const rawTag of card.tags ?? []) {
    if (STRUCTURAL_GAP_SKIP_TAGS.has(String(rawTag).trim().toLowerCase())) {
      return true;
    }
  }
  const fields = card.fields ?? {};
  if (
    fields.odin_container_kind === 'source_box' ||
    fields.odin_container_kind === 'source_passage' ||
    fields.odin_epistemic_role === 'emergent_thesis' ||
    String(fields.source ?? '').trim().toLowerCase() === 'model' ||
    String(fields.source_tier ?? '').trim().toLowerCase() === 'model' ||
    (String(fields.provisional_coined ?? '').trim().toLowerCase() === 'true' &&
      String(fields.status ?? '').trim().toLowerCase() === 'provisional') ||
    Boolean(fields.task_goal) ||
    Boolean(fields.odin_task_goal)
  ) {
    return true;
  }
  const title = String(card.title ?? '').trim();
  if (
    /^Task:/i.test(title) ||
    /^(?:Dialectical|Domain|Convergent)\s+Bridge\b/i.test(title) ||
    /^(?:Bridge|Synthesis)\s*:/i.test(title) ||
    /\bCross-Box\s+Bridge\b/i.test(title)
  ) {
    return true;
  }
  return false;
}

export function scanCardMissingTemplateFields(
  cards: readonly CoreCardRecord[],
  options: {
    shadowEnabled?: boolean;
    maxPerCard?: number;
    maxTotal?: number;
    targetNuid?: string;
    includeNonQuestionFields?: boolean;
    excludeCardFieldKeys?: ReadonlySet<string>;
    preferNuids?: readonly string[] | ReadonlySet<string>;
    offset?: number;
  } = {},
): MissingTemplateFieldGap[] {
  const shadowEnabled = options.shadowEnabled ?? false;
  const maxPerCard = Math.max(1, Math.min(25, Math.round(options.maxPerCard ?? 4)));
  const maxTotal = Math.max(1, Math.min(200, Math.round(options.maxTotal ?? 25)));
  const targetNorm = options.targetNuid ? options.targetNuid.trim().toLowerCase() : '';
  const includeNonQuestionFields = options.includeNonQuestionFields ?? true;
  const excludeCardFieldKeys = options.excludeCardFieldKeys ?? null;
  const preferSet =
    options.preferNuids instanceof Set
      ? options.preferNuids
      : Array.isArray(options.preferNuids) && options.preferNuids.length > 0
        ? new Set<string>(options.preferNuids)
        : null;
  const offset = Math.max(0, Math.floor(options.offset ?? 0));

  const isFieldExcluded = (cardNuid: string, keyA: string, keyB?: string): boolean => {
    if (!excludeCardFieldKeys || excludeCardFieldKeys.size === 0) return false;
    const prefix = `${cardNuid.toLowerCase()}::`;
    if (excludeCardFieldKeys.has(`${prefix}${keyA.toLowerCase()}`)) return true;
    if (keyB && excludeCardFieldKeys.has(`${prefix}${keyB.toLowerCase()}`)) return true;
    return false;
  };

  const allGaps: MissingTemplateFieldGap[] = [];
  const eligibleCards: CoreCardRecord[] = [];
  for (const card of cards) {
    if (!card || card.deleted) continue;
    if (isSystemProtectedCard(card)) continue;
    if (targetNorm) {
      if (card.nuid.toLowerCase() !== targetNorm && String(card.id).toLowerCase() !== targetNorm) {
        continue;
      }
      if (isExcludedContainerOrSynthesisCard(card)) continue;
    } else if (isExcludedContainerOrSynthesisCard(card)) {
      continue;
    }
    eligibleCards.push(card);
  }

  const cardCount = eligibleCards.length;
  const startIdx = !targetNorm && cardCount > 1 ? offset % cardCount : 0;

  for (let i = 0; i < cardCount; i += 1) {
    const card = eligibleCards[(startIdx + i) % cardCount];
    if (!targetNorm && allGaps.length >= maxTotal * 4) break;
    const hasTitle = typeof card.title === 'string' && card.title.trim().length > 0;
    const preferBonus = preferSet?.has(card.nuid) ? 25 : 0;

    const lexicalCard = isLexicalConceptCard(card);
    const sig = String(card.sig || card.type || 'CPT').trim().toUpperCase();
    const explicitTplId =
      typeof card.templateId === 'string' && card.templateId.trim() ? card.templateId.trim() : undefined;
    const tpl = (explicitTplId ? getTemplateById(explicitTplId) : undefined) ?? getDefaultTemplateForSig(sig);

    const cardGaps: MissingTemplateFieldGap[] = [];
    const populatedPaths = new Set<string>();
    const populatedSlugs = new Set<string>();
    const explicitTbdByPath = new Map<string, { key: string; question?: string }>();
    const coveredCustomKeys = new Set<string>();

    const fieldsObj = card.fields ?? {};
    const ownerForResolve = tpl?.id ?? sig;

    if (tpl && (!shadowEnabled && isShadowTemplate(tpl.id))) {
      continue;
    }

    for (const key of Object.keys(fieldsObj)) {
      if (!Object.prototype.hasOwnProperty.call(fieldsObj, key)) continue;
      const val = fieldsObj[key];
      const tbd = inspectTbdValue(val);
      const resolved = resolveTemplateField(ownerForResolve, key);
      if (resolved) {
        if (tbd.isTbd) {
          explicitTbdByPath.set(resolved.path, { key, ...(tbd.question ? { question: tbd.question } : {}) });
        } else if (isPopulatedFieldValue(val)) {
          populatedPaths.add(resolved.path);
          populatedSlugs.add(resolved.slugKey.toLowerCase());
        }
      } else if (tbd.isTbd) {
        if (!shadowEnabled && isShadowTemplateFieldKey(key)) continue;
        const customKey = key.trim();
        if (!customKey || coveredCustomKeys.has(customKey.toLowerCase())) continue;
        if (isFieldExcluded(card.nuid, customKey)) continue;
        coveredCustomKeys.add(customKey.toLowerCase());
        const q = tbd.question ?? `Resolve [TBD] field "${customKey}" for "${card.title}".`;
        cardGaps.push({
          cardNuid: card.nuid,
          cardTitle: card.title,
          cardSig: sig,
          templateId: tpl?.id ?? sig,
          templateTitle: tpl?.title ?? sig,
          fieldKey: customKey,
          fieldPath: customKey,
          fieldLabel: customKey,
          fieldType: 'text',
          description: 'Card [TBD] marker',
          questions: [q],
          examples: [],
          linksTo: [],
          reason: 'explicit_tbd',
          priority: 100 + preferBonus,
          ...(tbd.question ? { existingQuestion: tbd.question } : {}),
        });
      }
    }

    if (tpl) {
      const tplFields = listTemplateFields(tpl.id, { includeShadow: shadowEnabled });
      for (const indexed of tplFields) {
        if (!shadowEnabled && indexed.shadow) continue;
        if (populatedPaths.has(indexed.path) || populatedSlugs.has(indexed.slugKey.toLowerCase())) {
          continue;
        }
        const explicit = explicitTbdByPath.get(indexed.path);
        if (lexicalCard && !explicit) {
          continue;
        }
        const slugLow = indexed.slugKey.trim().toLowerCase();
        const labelLow = indexed.field.label.trim().toLowerCase();
        if (
          !explicit &&
          hasTitle &&
          (REDUNDANT_IDENTITY_FIELD_SLUGS.has(slugLow) ||
            labelLow === 'name' ||
            labelLow === 'full name' ||
            labelLow === 'title' ||
            slugLow.endsWith('_name') ||
            slugLow.endsWith('_title'))
        ) {
          continue;
        }
        const candidateFieldKey = explicit?.key ?? indexed.slugKey;
        if (isFieldExcluded(card.nuid, candidateFieldKey, indexed.path)) {
          continue;
        }
        const questions = (indexed.field.questions ?? []).map((q) => String(q).trim()).filter(Boolean);
        const examples = (indexed.field.examples ?? []).map((ex) => String(ex).trim()).filter(Boolean);
        const linksTo = (indexed.field.links_to ?? []).map((lt) => String(lt).trim()).filter(Boolean);
        const description = String(indexed.field.description ?? '').trim();

        const hasQuestions = questions.length > 0;
        const hasLinksTo = linksTo.length > 0;

        let priority = 0;
        if (explicit) {
          priority = 100;
        } else if (hasQuestions && hasLinksTo) {
          priority = 80;
        } else if (hasQuestions) {
          priority = 65;
        } else if (includeNonQuestionFields && (hasLinksTo || description.length > 0)) {
          priority = 40;
        } else {
          continue;
        }
        priority += preferBonus;

        const effectiveQuestions =
          explicit?.question && !questions.includes(explicit.question)
            ? [explicit.question, ...questions]
            : hasQuestions
              ? questions
              : [
                  description
                    ? `${indexed.field.label}: ${description}`
                    : `Provide "${indexed.field.label}" for "${card.title}" (${sig}).`,
                ];

        cardGaps.push({
          cardNuid: card.nuid,
          cardTitle: card.title,
          cardSig: sig,
          templateId: tpl.id,
          templateTitle: tpl.title,
          fieldKey: explicit?.key ?? indexed.slugKey,
          fieldPath: indexed.path,
          fieldLabel: indexed.field.label,
          fieldType: indexed.field.type,
          description,
          questions: effectiveQuestions,
          examples,
          linksTo,
          reason: explicit ? 'explicit_tbd' : 'missing_template_field',
          priority,
          ...(explicit?.question ? { existingQuestion: explicit.question } : {}),
        });
      }
    }

    cardGaps.sort((a, b) => b.priority - a.priority);
    const cappedCardGaps = targetNorm ? cardGaps.slice(0, maxTotal) : cardGaps.slice(0, maxPerCard);
    for (const gap of cappedCardGaps) {
      allGaps.push(gap);
    }
  }

  allGaps.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.cardNuid < b.cardNuid) return -1;
    if (a.cardNuid > b.cardNuid) return 1;
    return 0;
  });

  return allGaps.slice(0, maxTotal);
}

function scanWikiLinksInText(
  text: string,
  onTarget: (targetRef: string) => void,
): void {
  if (!text) return;
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    const open = text.indexOf('[[', pos);
    if (open === -1) break;
    const close = text.indexOf(']]', open + 2);
    if (close === -1) break;
    let raw = text.slice(open + 2, close).trim();
    const pipeIdx = raw.indexOf('|');
    if (pipeIdx !== -1) raw = raw.slice(0, pipeIdx).trim();
    const hashIdx = raw.indexOf('#');
    if (hashIdx !== -1) raw = raw.slice(0, hashIdx).trim();
    if (raw.length >= 2 && raw.length <= 64 && !raw.includes('\n')) {
      onTarget(raw);
    }
    pos = close + 2;
  }
}

export function scanUnlinkedCardMentions(
  cards: readonly CoreCardRecord[],
  options: {
    shadowEnabled?: boolean;
    maxTotal?: number;
    targetNuid?: string;
  } = {},
): UnlinkedMentionGap[] {
  const shadowEnabled = options.shadowEnabled ?? false;
  const maxTotal = Math.max(1, Math.min(100, Math.round(options.maxTotal ?? 20)));
  const targetNorm = options.targetNuid ? options.targetNuid.trim().toLowerCase() : '';

  const knownRefs = new Set<string>();
  for (const card of cards) {
    if (!card || card.deleted) continue;
    knownRefs.add(card.nuid.trim().toLowerCase());
    knownRefs.add(String(card.id).trim().toLowerCase());
    const cleanTitle = card.title.trim().toLowerCase();
    if (cleanTitle) knownRefs.add(cleanTitle);
  }

  const out: UnlinkedMentionGap[] = [];
  const seenPairs = new Set<string>();

  for (const card of cards) {
    if (out.length >= maxTotal) break;
    if (!card || card.deleted) continue;
    if (
      !shadowEnabled &&
      (String(card.sig ?? '').toUpperCase() === 'SEX' || isShadowTemplate(card.templateId ?? ''))
    ) {
      continue;
    }
    if (isSystemProtectedCard(card) || isExcludedContainerOrSynthesisCard(card)) continue;
    if (targetNorm && card.nuid.toLowerCase() !== targetNorm && String(card.id).toLowerCase() !== targetNorm) {
      continue;
    }

    const sig = String(card.sig || card.type || 'CPT').trim().toUpperCase();
    const recordRef = (ref: string): void => {
      if (out.length >= maxTotal) return;
      if (isReservedSigOrSystemRef(ref, { strictUppercaseSig: true }) || isNuidOrLoreDirective(ref)) {
        return;
      }
      const low = ref.toLowerCase();
      if (knownRefs.has(low)) return;
      const pairKey = `${card.nuid.toLowerCase()}::${low}`;
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);
      out.push({
        sourceNuid: card.nuid,
        sourceTitle: card.title,
        sourceSig: sig,
        targetRef: ref,
        question: `Uncharted Lore: [[${ref}]] is referenced by "${card.title}" (${sig}) but has no canonical card. What is [[${ref}]] and what SIG category does it belong to?`,
      });
    };

    if (typeof card.content === 'string' && card.content.includes('[[')) {
      const scanContent = shadowEnabled ? card.content : stripShadowBoxText(card.content);
      if (scanContent.includes('[[')) scanWikiLinksInText(scanContent, recordRef);
    }

    const fieldsObj = card.fields ?? {};
    for (const key of Object.keys(fieldsObj)) {
      if (!Object.prototype.hasOwnProperty.call(fieldsObj, key)) continue;
      if (!shadowEnabled && (isShadowTemplateFieldKey(key) || isShadowField(key, card))) continue;
      const val = fieldsObj[key];
      if (typeof val === 'string' && val.includes('[[')) {
        const scanVal = shadowEnabled ? val : stripShadowBoxText(val);
        if (scanVal.includes('[[')) scanWikiLinksInText(scanVal, recordRef);
      }
    }
  }

  return out;
}

function getLexicalTemplateFieldMeta(fieldId: string): { label: string; question: string } {
  for (const sec of YGGDRASIL_LEXICAL_TEMPLATE.sections) {
    for (const f of sec.fields) {
      if (f.id === fieldId) {
        return {
          label: f.label,
          question: f.questions?.[0] ?? f.description ?? `Provide ${f.label}.`,
        };
      }
    }
  }
  return { label: fieldId, question: `Provide ${fieldId} for this lexical concept.` };
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function scanAlphaWords(text: string, onWord: (word: string) => void): void {
  const len = text.length;
  let start = -1;
  for (let i = 0; i <= len; i += 1) {
    const code = i < len ? text.charCodeAt(i) : 0;
    if (isAsciiLetter(code)) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const wordLen = i - start;
      if (wordLen >= 3 && wordLen <= 24) {
        onWord(text.slice(start, i).toLowerCase());
      }
      start = -1;
    }
  }
}

interface GlossWordAcc {
  count: number;
  sources: Set<'seed-gloss' | 'vault-prose'>;
  sampleContext: string;
  sourceIds: string[];
}

export function scanLexicalSeedAndGlossGaps(
  lexicon: YggdrasilLexicalGraph,
  cards: readonly CoreCardRecord[] = [],
  options: {
    maxSynsetGaps?: number;
    maxGlossGaps?: number;
    includeSeedGlosses?: boolean;
    includeVaultProse?: boolean;
    includeIncompleteMeronyms?: boolean;
    shadowEnabled?: boolean;
  } = {},
): LexicalSeedGapScanResult {
  const maxSynsetGaps = Math.max(0, Math.min(100, Math.round(options.maxSynsetGaps ?? 15)));
  const maxGlossGaps = Math.max(0, Math.min(150, Math.round(options.maxGlossGaps ?? 25)));
  const includeSeedGlosses = options.includeSeedGlosses ?? true;
  const includeVaultProse = options.includeVaultProse ?? true;
  const includeIncompleteMeronyms = options.includeIncompleteMeronyms ?? true;
  const shadowEnabled = options.shadowEnabled ?? false;

  const defMeta = getLexicalTemplateFieldMeta('definition');
  const meronymMeta = getLexicalTemplateFieldMeta('meronym_parts');
  const precondMeta = getLexicalTemplateFieldMeta('preconditions');

  const synsets = lexicon.listSynsets();
  const synsetGaps: SynsetEnrichmentGap[] = [];

  if (maxSynsetGaps > 0) {
    for (const syn of synsets) {
      if (isReservedSigOrSystemRef(syn.lemma, { strictUppercaseSig: false })) continue;
      const glossTrimmed = String(syn.gloss ?? '').trim();
      const isPlaceholderStub =
        syn.status === 'tbd' ||
        syn.id.endsWith('.part') ||
        syn.tags.includes('auto-hypernym') ||
        /^Component\/phase of\b/i.test(glossTrimmed) ||
        /^Taxonomic category containing\b/i.test(glossTrimmed) ||
        glossTrimmed.length < 6;

      if (isPlaceholderStub) {
        synsetGaps.push({
          synsetId: syn.id,
          lemma: syn.lemma,
          pos: syn.pos,
          sig: syn.sig,
          field: 'definition',
          fieldLabel: defMeta.label,
          question: `${defMeta.question} (Placeholder stub "${syn.lemma}" / ${syn.id})`,
          reason: 'placeholder_stub',
          currentGloss: glossTrimmed,
          priority: 95,
        });
        continue;
      }

      if (includeIncompleteMeronyms) {
        const isRoot = syn.hypernymId === null || syn.tags.includes('root');
        const isAbstractGrammarOrConcept = syn.sig === 'LAN' || syn.sig === 'CPT';
        if (!isRoot && !isAbstractGrammarOrConcept && syn.pos === 'NOUN' && syn.meronymPartIds.length === 0) {
          synsetGaps.push({
            synsetId: syn.id,
            lemma: syn.lemma,
            pos: syn.pos,
            sig: syn.sig,
            field: 'meronym_parts',
            fieldLabel: meronymMeta.label,
            question: `${meronymMeta.question} (Noun "${syn.lemma}": ${glossTrimmed})`,
            reason: 'missing_meronyms',
            currentGloss: glossTrimmed,
            priority: 60,
          });
        } else if (!isRoot && syn.pos === 'VERB' && (!syn.preconditions || syn.preconditions.length === 0)) {
          synsetGaps.push({
            synsetId: syn.id,
            lemma: syn.lemma,
            pos: syn.pos,
            sig: syn.sig,
            field: 'preconditions',
            fieldLabel: precondMeta.label,
            question: `${precondMeta.question} (Verb "${syn.lemma}": ${glossTrimmed})`,
            reason: 'missing_verb_valency',
            currentGloss: glossTrimmed,
            priority: 55,
          });
        }
      }
    }

    synsetGaps.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.synsetId < b.synsetId) return -1;
      if (a.synsetId > b.synsetId) return 1;
      return 0;
    });
  }

  const cardTitles = new Set<string>();
  for (const c of cards) {
    if (c && !c.deleted && c.title) {
      cardTitles.add(c.title.trim().toLowerCase());
    }
  }

  const knownWordCache = Object.create(null) as Record<string, boolean>;
  const accMap = Object.create(null) as Record<string, GlossWordAcc>;
  const allTerms: string[] = [];

  const isKnownOrIgnored = (word: string): boolean => {
    if (
      GAP_SCANNER_STOPWORDS.has(word) ||
      cardTitles.has(word) ||
      isReservedSigOrSystemRef(word, { strictUppercaseSig: false })
    ) {
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(knownWordCache, word)) {
      return knownWordCache[word];
    }
    const hitsLexicon = (candidate: string): boolean =>
      Boolean(lexicon.lookupWordProfile(candidate)) || lexicon.lookupSynsetsForWord(candidate).length > 0;
    let known = hitsLexicon(word);
    if (!known && word.length >= 4) {
      const stems: string[] = [];
      if (word.endsWith('ies') && word.length > 4) stems.push(`${word.slice(0, -3)}y`);
      if (word.endsWith('es') && word.length > 4) {
        stems.push(word.slice(0, -2));
        stems.push(word.slice(0, -1));
      }
      if (word.endsWith('s') && !word.endsWith('ss')) stems.push(word.slice(0, -1));
      if (word.endsWith('ed') && word.length > 4) {
        stems.push(word.slice(0, -2));
        stems.push(word.slice(0, -1));
      }
      if (word.endsWith('ing') && word.length > 5) {
        stems.push(word.slice(0, -3));
        stems.push(`${word.slice(0, -3)}e`);
      }
      if (word.endsWith('ly') && word.length > 5) stems.push(word.slice(0, -2));
      for (const st of stems) {
        if (st.length >= 3 && hitsLexicon(st)) {
          known = true;
          break;
        }
      }
    }
    knownWordCache[word] = known;
    return known;
  };

  const recordWord = (
    word: string,
    sourceKind: 'seed-gloss' | 'vault-prose',
    sourceId: string,
    contextSnippet: string,
  ): void => {
    if (isKnownOrIgnored(word)) return;
    if (!Object.prototype.hasOwnProperty.call(accMap, word)) {
      accMap[word] = {
        count: 0,
        sources: new Set<'seed-gloss' | 'vault-prose'>(),
        sampleContext: contextSnippet,
        sourceIds: [],
      };
      allTerms.push(word);
    }
    const entry = accMap[word];
    entry.count += 1;
    entry.sources.add(sourceKind);
    if (entry.sourceIds.length < 5 && !entry.sourceIds.includes(sourceId)) {
      entry.sourceIds.push(sourceId);
    }
  };

  if (includeSeedGlosses) {
    let scannedSeedGlosses = 0;
    for (const syn of synsets) {
      if (!syn.gloss) continue;
      if (
        syn.status === 'tbd' ||
        syn.id.endsWith('.part') ||
        syn.tags.includes('auto-hypernym') ||
        /^Component\/phase of\b/i.test(syn.gloss) ||
        /^Taxonomic category containing\b/i.test(syn.gloss)
      ) {
        continue;
      }
      scannedSeedGlosses += 1;
      if (scannedSeedGlosses > 250) break;
      const snippet = `${syn.gloss.slice(0, 160)} (usage: ${syn.lemma})`;
      scanAlphaWords(syn.gloss, (w) => recordWord(w, 'seed-gloss', syn.id, snippet));
    }
  }

  if (includeVaultProse && cards.length > 0) {
    for (const card of cards) {
      if (!card || card.deleted) continue;
      if (isSystemProtectedCard(card) || isExcludedContainerOrSynthesisCard(card)) continue;
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (
        bState === 'sealed' ||
        bState === 'isolated' ||
        card.boundary?.epistemicPermMilli === 0 ||
        clearance === 'author-only' ||
        clearance === 'hidden'
      ) {
        continue;
      }
      if (
        !shadowEnabled &&
        (String(card.sig ?? '').toUpperCase() === 'SEX' ||
          isShadowTemplate(card.templateId ?? '') ||
          Boolean(card.boundary?.shadowGated))
      ) {
        continue;
      }
      const titleSlice = String(card.title ?? '').slice(0, 160).replace(/@[a-z0-9_:-]+/gi, ' ');
      const rawContent = shadowEnabled ? String(card.content ?? '') : stripShadowBoxText(String(card.content ?? ''));
      const bodyRaw = rawContent.slice(0, 4000).replace(/@[a-z0-9_:-]+/gi, ' ');
      const bodySlice = bodyRaw.replace(/(?<=[a-z0-9,;:]\s+)[A-Z][a-z]{2,}\b/g, ' ');
      const snippet = `Card "${card.title}" (${card.sig}): ${(bodyRaw || titleSlice).replace(/\s+/g, ' ').slice(0, 160)}`;
      if (titleSlice && !/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}$/.test(titleSlice.trim())) {
        scanAlphaWords(titleSlice, (w) => recordWord(w, 'vault-prose', card.nuid, snippet));
      }
      if (bodySlice) scanAlphaWords(bodySlice, (w) => recordWord(w, 'vault-prose', card.nuid, snippet));
    }
  }

  // Fold regular plural/inflected tokens into their singular/base lemma when the base also appears in accMap
  for (let i = allTerms.length - 1; i >= 0; i -= 1) {
    const t = allTerms[i];
    if (t.length < 4) continue;
    const baseCandidates: string[] = [];
    if (t.endsWith('ies') && t.length > 4) baseCandidates.push(`${t.slice(0, -3)}y`);
    if (t.endsWith('es') && t.length > 4) {
      baseCandidates.push(t.slice(0, -2));
      baseCandidates.push(t.slice(0, -1));
    }
    if (t.endsWith('s') && !t.endsWith('ss')) baseCandidates.push(t.slice(0, -1));
    const matchedBase = baseCandidates.find((b) => b.length >= 3 && Object.prototype.hasOwnProperty.call(accMap, b));
    if (matchedBase) {
      const srcAcc = accMap[t];
      const dstAcc = accMap[matchedBase];
      dstAcc.count += srcAcc.count;
      for (const s of srcAcc.sources) dstAcc.sources.add(s);
      for (const sid of srcAcc.sourceIds) {
        if (dstAcc.sourceIds.length < 5 && !dstAcc.sourceIds.includes(sid)) dstAcc.sourceIds.push(sid);
      }
      delete accMap[t];
      allTerms.splice(i, 1);
    }
  }

  allTerms.sort((a, b) => {
    const ca = accMap[a].count;
    const cb = accMap[b].count;
    if (cb !== ca) return cb - ca;
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });

  const glossClosureGaps: GlossClosureGap[] = [];
  const limit = Math.min(maxGlossGaps, allTerms.length);
  for (let i = 0; i < limit; i += 1) {
    const term = allTerms[i];
    const acc = accMap[term];
    const refLabel = acc.count === 1 ? 'entry' : 'entries';
    glossClosureGaps.push({
      term,
      frequency: acc.count,
      sources: Array.from(acc.sources),
      sampleContext: acc.sampleContext,
      sourceIds: acc.sourceIds,
      question: `${defMeta.question} (Term "${term}", referenced in ${acc.count} Odin ${refLabel})`,
    });
  }

  return {
    synsetGaps: maxSynsetGaps > 0 ? synsetGaps.slice(0, maxSynsetGaps) : [],
    glossClosureGaps,
    totalUndefinedSeedTokens: allTerms.length,
    rawUnknownWords: scanRawUnknownProseWords(lexicon, cards),
  };
}

export function scanRawUnknownProseWords(
  lexicon: YggdrasilLexicalGraph,
  cards: readonly CoreCardRecord[],
  options: {
    maxUnknowns?: number;
    maxSpansPerWord?: number;
    includePromoted?: boolean;
  } = {},
): RawUnknownWordGap[] {
  const maxUnknowns = Math.max(1, Math.min(200, Math.round(options.maxUnknowns ?? 50)));
  const maxSpansPerWord = Math.max(1, Math.min(10, Math.round(options.maxSpansPerWord ?? 5)));
  const includePromoted = Boolean(options.includePromoted);

  const cardByLowerTitle = new Map<string, { status: 'provisional' | 'promoted'; nuid: string; mentions: number }>();
  for (const card of cards) {
    if (!card || card.deleted) continue;
    if (String(card.fields?.cold_storage ?? '').trim().toLowerCase() === 'true') continue;
    const titleLow = String(card.title ?? '').trim().toLowerCase();
    if (!titleLow) continue;
    const stLow = String(card.fields?.status ?? '').trim().toLowerCase();
    const isPromoted =
      stLow === 'asserted' ||
      String(card.fields?.provisional_promoted ?? '').trim().toLowerCase() === 'true';
    const isProv =
      String(card.fields?.provisional_coined ?? '').trim().toLowerCase() === 'true' ||
      stLow === 'provisional';
    if (!isPromoted && !isProv) continue;
    cardByLowerTitle.set(titleLow, {
      status: isPromoted ? 'promoted' : 'provisional',
      nuid: card.nuid,
      mentions: Math.max(1, Math.trunc(Number(card.fields?.mention_count ?? 1))),
    });
  }

  const hitsLexicon = (candidate: string): boolean => {
    if (lexicon.lookupWordProfile(candidate)) return true;
    const syns = lexicon.lookupSynsetsForWord(candidate);
    return syns.some((s) => s.status !== 'tbd' && !s.id.endsWith('.part'));
  };

  const knownCache = Object.create(null) as Record<string, boolean>;
  const isKnownWord = (word: string): boolean => {
    if (
      GAP_SCANNER_STOPWORDS.has(word) ||
      isReservedSigOrSystemRef(word, { strictUppercaseSig: false })
    ) {
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(knownCache, word)) {
      return knownCache[word];
    }
    let known = hitsLexicon(word);
    if (!known && word.length >= 4) {
      if (word.endsWith('s') && !word.endsWith('ss') && hitsLexicon(word.slice(0, -1))) known = true;
      else if (word.endsWith('es') && word.length > 4 && (hitsLexicon(word.slice(0, -2)) || hitsLexicon(word.slice(0, -1)))) known = true;
      else if (word.endsWith('ed') && word.length > 4 && (hitsLexicon(word.slice(0, -2)) || hitsLexicon(word.slice(0, -1)))) known = true;
      else if (word.endsWith('ing') && word.length > 5 && (hitsLexicon(word.slice(0, -3)) || hitsLexicon(`${word.slice(0, -3)}e`))) known = true;
    }
    knownCache[word] = known;
    return known;
  };

  const acc = Object.create(null) as Record<string, RawUnknownWordGap>;
  const order: string[] = [];

  const scanTextWithSpans = (cardNuid: string, text: string, onlyTitleMatch: boolean): void => {
    const len = Math.min(text.length, 4000);
    let start = -1;
    for (let i = 0; i <= len; i += 1) {
      const code = i < len ? text.charCodeAt(i) : 0;
      if (isAsciiLetter(code)) {
        if (start === -1) start = i;
      } else if (start !== -1) {
        const wLen = i - start;
        if (wLen >= 3 && wLen <= 24) {
          const rawSlice = text.slice(start, i);
          const isAllLower = rawSlice.charCodeAt(0) >= 97 && rawSlice.charCodeAt(0) <= 122;
          const low = rawSlice.toLowerCase();
          const tracked = cardByLowerTitle.get(low);
          if (tracked) {
            if (!(tracked.status === 'promoted' && !includePromoted)) {
              if (!Object.prototype.hasOwnProperty.call(acc, low)) {
                acc[low] = {
                  word: low,
                  spans: [],
                  mentionCount: 0,
                  status: tracked.status,
                  cardNuid: tracked.nuid,
                };
                order.push(low);
              }
              const entry = acc[low];
              entry.mentionCount += 1;
              if (entry.spans.length < maxSpansPerWord) {
                entry.spans.push({ cardNuid, start, end: i });
              }
            }
          } else if (!onlyTitleMatch && isAllLower && !isKnownWord(low)) {
            if (!Object.prototype.hasOwnProperty.call(acc, low)) {
              acc[low] = {
                word: low,
                spans: [],
                mentionCount: 0,
                status: 'untracked',
              };
              order.push(low);
            }
            const entry = acc[low];
            entry.mentionCount += 1;
            if (entry.spans.length < maxSpansPerWord) {
              entry.spans.push({ cardNuid, start, end: i });
            }
          }
        }
        start = -1;
      }
    }
  };

  for (const card of cards) {
    if (!card || card.deleted) continue;
    if (String(card.fields?.cold_storage ?? '').trim().toLowerCase() === 'true') continue;
    if (isSystemProtectedCard(card)) continue;
    const isProvCard =
      String(card.fields?.provisional_coined ?? '').trim().toLowerCase() === 'true' &&
      String(card.fields?.status ?? '').trim().toLowerCase() === 'provisional';
    if (!isProvCard && isExcludedContainerOrSynthesisCard(card)) continue;

    const title = String(card.title ?? '').trim();
    if (title && (isProvCard || !/^[A-Z]/.test(title))) {
      scanTextWithSpans(card.nuid, title, isProvCard);
    }
    const content = String(card.content ?? '');
    if (content) {
      scanTextWithSpans(card.nuid, content, false);
    }
  }

  for (const [titleLow, info] of cardByLowerTitle) {
    if (info.status === 'promoted' && !includePromoted) continue;
    if (!Object.prototype.hasOwnProperty.call(acc, titleLow)) {
      acc[titleLow] = {
        word: titleLow,
        spans: [],
        mentionCount: info.mentions,
        status: info.status,
        cardNuid: info.nuid,
      };
      order.push(titleLow);
    } else if (info.mentions > acc[titleLow].mentionCount) {
      acc[titleLow].mentionCount = info.mentions;
    }
  }

  order.sort((a, b) => {
    const ca = acc[a].mentionCount;
    const cb = acc[b].mentionCount;
    if (cb !== ca) return cb - ca;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  return order.slice(0, maxUnknowns).map((w) => acc[w]);
}
