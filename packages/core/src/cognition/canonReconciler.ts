// @target: /packages/core/src/cognition/canonReconciler.ts [new file] | @lang: typescript | @theory: Inverted-Index Canon Reconciliation & Epistemic Hygiene
// @intent: Pure, O(N) inverted-index Mimir canon fact-checker that retroactively reparents generic/stub synsets, re-scores drifted SIGs, discovers missing cross-links, appends incomplete card fields safely, fact-checks staged whispers, and evaluates hard database caps under the 96 MB heap budget.

import {
  ANIMATE_AGENT_VERBS,
  STRONG_VISCERAL_ANIMATE_VERBS,
  classifyEntitySig,
  inferSemanticRelationVerb,
  type EntityVerbRole,
} from '../cards/sigClassifier';
import { compareCodeUnit } from '../kernel/fixedMath';
import { getDefaultTemplateForSig, listTemplateFields } from '../cards/templateRegistry';
import { isLexicalConceptCard, isReservedSigOrSystemRef, isSystemProtectedCard } from '../knowledge/huginn/systemBoundaryGuard';
import type { ContainmentAxis, CoreCardRecord, CoreLinkRecord } from '../persistence/store';
import {
  classifyEdgeVerbToAxis,
  extractNonTaxonomicRelationMentions,
} from './cognitiveNode';
import {
  defaultRootSynsetForPos,
  normalizeLexicalPos,
  type LexicalPos,
  type LexicalSynsetNode,
  type YggdrasilLexicalGraph,
} from './yggdrasilLexicalGraph';

export const RESIG_CONCEPT_UPGRADE_MARGIN = 0.14;
export const RESIG_STRONG_FLIP_MARGIN = 0.24;
export const RESIG_MAX_FLIPS_PER_CARD = 2;

export type ReconciliationKind =
  | 'prune_stub'
  | 'reparent_synset'
  | 'reclassify_sig'
  | 'auto_link'
  | 'append_card_fact'
  | 'contradiction_flag'
  | 'whisper_fact_check';

export type ReconciliationConfidenceTier = 'high' | 'medium' | 'low';

export interface StagedWhisperFactCheckInput {
  whisperId: string;
  kind: string;
  targetNuid?: string;
  synsetId?: string;
  lemma?: string;
  pos?: string;
  sig?: string;
  hypernym?: string;
  definition?: string;
  field?: string;
  suggestedValue?: string;
  title?: string;
}

export interface ReconciliationProposal {
  id: string;
  kind: ReconciliationKind;
  confidence: number;
  tier: ReconciliationConfidenceTier;
  safeToAutoApply: boolean;
  targetCardNuid?: string;
  targetSynsetId?: string;
  sourceWhisperId?: string;
  targetTitle: string;
  summary: string;
  evidence: string[];
  payload: {
    pruneSynsetId?: string;
    prevHypernymId?: string | null;
    nextHypernymId?: string;
    nextHypernymLemma?: string;
    matchedCues?: Array<'genusPhrase' | 'glossMatch' | 'exactLemmaBonus' | 'sigMatchBonus'>;
    prevSig?: string;
    nextSig?: string;
    nextTemplateId?: string;
    link?: {
      sourceNuid: string;
      targetNuid: string;
      targetTitle: string;
      relationshipType: string;
      direction: 'forward' | 'bidirectional';
      axis: ContainmentAxis;
    };
    appendField?: {
      fieldKey: string;
      value: string;
      mode: 'fill_tbd' | 'merge_list' | 'append_note';
    };
    appendTags?: string[];
    appendContextCues?: string[];
    contradiction?: {
      severity: 'high' | 'medium';
      conflictType:
        | 'antonym_sig_conflict'
        | 'bad_whisper_hypernym'
        | 'whisper_sig_contradiction'
        | 'stale_whisper_resolved';
      opposingTokens: string[];
    };
    whisperAction?: 'dismiss_resolved' | 'flag_contradiction' | 'repair_hypernym';
  };
}

export interface ReconciliationInput {
  cards: readonly CoreCardRecord[];
  links: readonly CoreLinkRecord[];
  lexicon: YggdrasilLexicalGraph;
  stagedWhispers?: readonly StagedWhisperFactCheckInput[];
  dismissedIds?: ReadonlySet<string>;
  options?: {
    maxProposals?: number;
    minConfidence?: number;
    highConfidenceThreshold?: number;
    maxLinksPerCard?: number;
    includeKinds?: readonly ReconciliationKind[];
    reparentWeights?: {
      genusPhrase?: number;
      glossMatch?: number;
      exactLemmaBonus?: number;
      sigMatchBonus?: number;
    };
  };
}

export interface ReconciliationSummary {
  total: number;
  highConfidence: number;
  byKind: Record<ReconciliationKind, number>;
  contradictions: number;
  scannedCards: number;
  scannedSynsets: number;
  scannedWhispers: number;
}

export interface ReconciliationReport {
  proposals: ReconciliationProposal[];
  summary: ReconciliationSummary;
}

export interface DatabaseCapUsage {
  cards: number;
  synsets: number;
  links: number;
  whispers: number;
  heapUsedMb: number;
}

export interface DatabaseCapLimits {
  maxTotalCards: number;
  maxTotalSynsets: number;
  maxTotalLinks: number;
  maxActiveWhispers: number;
  heapGuardMb: number;
}

export interface DatabaseCapStatus {
  canCreateCard: boolean;
  canCreateSynset: boolean;
  canCreateLink: boolean;
  canRaiseWhisper: boolean;
  heapExceeded: boolean;
  anyGrowthCapHit: boolean;
  reasons: string[];
}

const CLOSED_CLASS_POS = new Set<LexicalPos>(['PRON', 'ADP', 'CONJ', 'DET', 'INTJ', 'ADV']);

const RECONCILE_ROOT_IDS = new Set<string>([
  'entity.n.01',
  'act.v.01',
  'state_property.a.01',
  'manner_modifier.r.01',
  'spatial_relation.p.01',
  'pronoun.prn.01',
  'clause_connector.c.01',
  'specifier.d.01',
  'utterance_cue.i.01',
]);

const RECONCILE_STOPWORDS = new Set<string>([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'yet', 'so', 'for', 'of', 'in', 'on', 'to', 'at', 'by', 'as',
  'with', 'into', 'onto', 'over', 'under', 'through', 'between', 'within', 'without', 'above', 'below', 'near',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'this', 'that', 'these', 'those', 'it', 'its', 'they', 'them', 'their', 'we', 'our', 'he', 'she', 'his', 'her',
  'who', 'whom', 'whose', 'which', 'what', 'when', 'where', 'why', 'how', 'each', 'every', 'some', 'any', 'both',
  'few', 'many', 'more', 'most', 'other', 'another', 'such', 'same', 'very', 'also', 'just', 'then', 'than',
  'type', 'kind', 'sort', 'form', 'way', 'ways', 'thing', 'things', 'item', 'items', 'object', 'entity', 'concept',
  'category', 'used', 'using', 'made', 'consisting', 'composed', 'comprising', 'including', 'relating', 'related',
  'characterized', 'found', 'known', 'called', 'defined', 'study', 'analysis', 'particular', 'context',
  'fr' + 'om',
]);

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function isWordCharCode(cc: number): boolean {
  return (cc >= 97 && cc <= 122) || (cc >= 65 && cc <= 90) || (cc >= 48 && cc <= 57) || cc === 95 || cc === 45;
}

function scanLowerTokensFast(text: string, onToken: (tok: string) => void): void {
  if (!text) return;
  const len = text.length;
  let start = -1;
  for (let i = 0; i <= len; i += 1) {
    const cc = i < len ? text.charCodeAt(i) : 0;
    if (i < len && isWordCharCode(cc)) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const tok = text.slice(start, i).toLowerCase();
      if (tok.length > 0) onToken(tok);
      start = -1;
    }
  }
}

function scanWikiRefsFast(text: string, onRef: (ref: string) => void): void {
  if (!text) return;
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    const open = text.indexOf('[[', pos);
    if (open === -1) break;
    const close = text.indexOf(']]', open + 2);
    if (close === -1) break;
    let raw = text.slice(open + 2, close).trim();
    const pipe = raw.indexOf('|');
    if (pipe !== -1) raw = raw.slice(0, pipe).trim();
    const hash = raw.indexOf('#');
    if (hash !== -1) raw = raw.slice(0, hash).trim();
    if (raw.length >= 2 && raw.length <= 64 && !raw.includes('\n')) {
      onRef(raw.toLowerCase());
    }
    pos = close + 2;
  }
}

function isSyntheticStub(s: LexicalSynsetNode): boolean {
  if (s.status === 'tbd' || s.id.endsWith('.part') || s.tags.includes('auto-hypernym')) return true;
  const g = String(s.gloss ?? '').trim();
  return /^Component\/phase of\b/i.test(g) || /^Taxonomic category containing\b/i.test(g);
}

function isTbdOrBlankValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') {
    const t = val.trim();
    if (!t) return true;
    return /^\[?(?:TBD|To Be Determined)(?::[^\]]*)?\]?\.?$/i.test(t);
  }
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') {
    const rec = val as { kind?: unknown };
    if (rec.kind === 'tbd') return true;
    return Object.keys(val).length === 0;
  }
  return false;
}

function splitCommaTerms(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  if (typeof val !== 'string') return [];
  const clean = val.trim();
  if (!clean || isTbdOrBlankValue(clean)) return [];
  return clean
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

function extractCardBodyText(card: CoreCardRecord): string {
  const parts: string[] = [];
  if (typeof card.content === 'string' && card.content.trim()) {
    parts.push(card.content.trim());
  }
  const fields = card.fields ?? {};
  for (const k of Object.keys(fields)) {
    if (!hasOwn(fields, k)) continue;
    if (k.startsWith('odin_') || k === 'cpt_concept_id' || k === 'cpt_synset_id' || k === 'cpt_hypernym' || k === 'cpt_pos') continue;
    const v = fields[k];
    if (typeof v === 'string' && v.trim() && !isTbdOrBlankValue(v)) {
      parts.push(v.trim());
    } else if (Array.isArray(v) && v.length > 0) {
      parts.push(v.map((x) => String(x ?? '')).join(' '));
    }
  }
  return parts.join(' ');
}

function isBadHypernymTerm(
  term: string,
  pos: LexicalPos,
  lexicon: YggdrasilLexicalGraph,
): boolean {
  const clean = term.trim().toLowerCase();
  if (!clean || clean.length < 2) return true;
  const posRootId = defaultRootSynsetForPos(pos);
  const posRootLemma = posRootId.split('.')[0] || 'entity';
  if (clean === posRootLemma || clean === posRootId || RECONCILE_ROOT_IDS.has(clean)) {
    return false;
  }
  const samePosSeeds = lexicon
    .lookupSynsetsForWord(clean, pos)
    .filter((s) => !isSyntheticStub(s) && (s.status === 'seed' || s.provenance === 'yggdrasil-seed') && s.lemma === clean);
  if (samePosSeeds.length > 0) {
    return false;
  }
  if (RECONCILE_STOPWORDS.has(clean)) return true;
  if (!CLOSED_CLASS_POS.has(pos)) {
    const allSyns = lexicon.lookupSynsetsForWord(clean);
    if (allSyns.length > 0 && allSyns.every((s) => CLOSED_CLASS_POS.has(s.pos))) {
      return true;
    }
  }
  return false;
}

function collectAncestorIds(
  startId: string | null | undefined,
  byId: Map<string, LexicalSynsetNode>,
): Set<string> {
  const visited = new Set<string>();
  let cur = startId ?? null;
  let guard = 0;
  while (cur && !visited.has(cur) && guard < 24) {
    visited.add(cur);
    const node = byId.get(cur);
    cur = node?.hypernymId ?? null;
    guard += 1;
  }
  return visited;
}

const TRANSPARENT_TAXONOMIC_HEADS = new Set([
  'piece',
  'part',
  'item',
  'article',
  'type',
  'kind',
  'form',
  'sort',
  'unit',
  'thing',
  'object',
  'entity',
  'stuff',
  'material',
  'element',
  'component',
]);

function extractTaxonomicGenusPhrases(gloss: string): string[] {
  const out: string[] = [];
  if (!gloss) return out;
  const firstClauseEnd = (() => {
    const dot = gloss.indexOf('.');
    const semi = gloss.indexOf(';');
    const comma = gloss.indexOf(',');
    let end = Math.min(gloss.length, 220);
    if (dot !== -1) end = Math.min(end, dot);
    if (semi !== -1) end = Math.min(end, semi);
    if (comma !== -1) end = Math.min(end, comma);
    return end;
  })();
  const head = gloss.slice(0, firstClauseEnd);

  const trimAtRelationalClause = (raw: string): string => {
    const stopMatch = /\s+(?:worn|made|crafted|forged|built|composed|constructed|located|situated|placed|used|designed|intended|powered|fueled|owned|authored|created|founded|that|which|who|where|when)\b/i.exec(raw);
    return (stopMatch ? raw.slice(0, stopMatch.index) : raw).trim();
  };

  const markers = [
    'is a branch of ',
    'is a field of ',
    'is a school of ',
    'is a type of ',
    'is a kind of ',
    'is a form of ',
    'is a piece of ',
    'is an ',
    'is a ',
    'are ',
    'branch of ',
    'field of ',
    'school of ',
    'system of ',
    'study of ',
    'science of ',
  ];
  const lowHead = head.toLowerCase();
  for (const mk of markers) {
    const idx = lowHead.indexOf(mk);
    if (idx === -1) continue;
    const after = head.slice(idx + mk.length).trim();
    const stopIdx = after.search(/[,.;:()]/);
    const phrase = trimAtRelationalClause((stopIdx === -1 ? after : after.slice(0, stopIdx)).trim());
    if (phrase) out.push(phrase);
  }

  // Leading definition style: "The study and analysis of language ..." or "A towering tree ..."
  const trimmed = head.trim();
  const lowTrimmed = trimmed.toLowerCase();
  for (const lead of ['the ', 'an ', 'a ']) {
    if (lowTrimmed.startsWith(lead)) {
      const rest = trimAtRelationalClause(trimmed.slice(lead.length).trim());
      if (rest) out.push(rest);
      break;
    }
  }
  return out;
}

function assignConfidenceTier(
  confidence: number,
  highThreshold: number,
): ReconciliationConfidenceTier {
  if (confidence >= highThreshold) return 'high';
  if (confidence >= 0.6) return 'medium';
  return 'low';
}

export function evaluateDatabaseCapStatus(
  usage: DatabaseCapUsage,
  limits: DatabaseCapLimits,
): DatabaseCapStatus {
  const heapExceeded = usage.heapUsedMb >= limits.heapGuardMb;
  const canCreateCard = !heapExceeded && usage.cards < limits.maxTotalCards;
  const canCreateSynset = !heapExceeded && usage.synsets < limits.maxTotalSynsets;
  const canCreateLink = !heapExceeded && usage.links < limits.maxTotalLinks;
  const canRaiseWhisper = !heapExceeded && usage.whispers < limits.maxActiveWhispers;
  const reasons: string[] = [];
  if (heapExceeded) reasons.push(`Heap ${usage.heapUsedMb} MB >= ${limits.heapGuardMb} MB cap`);
  if (usage.cards >= limits.maxTotalCards) reasons.push(`Cards ${usage.cards} >= ${limits.maxTotalCards} cap`);
  if (usage.synsets >= limits.maxTotalSynsets) reasons.push(`Synsets ${usage.synsets} >= ${limits.maxTotalSynsets} cap`);
  if (usage.links >= limits.maxTotalLinks) reasons.push(`Links ${usage.links} >= ${limits.maxTotalLinks} cap`);
  if (usage.whispers >= limits.maxActiveWhispers) reasons.push(`Whispers ${usage.whispers} >= ${limits.maxActiveWhispers} cap`);
  return {
    canCreateCard,
    canCreateSynset,
    canCreateLink,
    canRaiseWhisper,
    heapExceeded,
    anyGrowthCapHit: !canCreateCard || !canCreateSynset || !canCreateLink,
    reasons,
  };
}

/**
 * Runs a 5-pass O(N) inverted-index canon reconciliation & whisper fact-check pass
 * across Vault Cards, Yggdrasil Synsets, Links, and Staged Whispers.
 */
export function reconcileCanon(input: ReconciliationInput): ReconciliationReport {
  const maxProposals = Math.max(1, Math.min(300, Math.round(input.options?.maxProposals ?? 120)));
  const minConfidence = input.options?.minConfidence ?? 0.55;
  const highThreshold = input.options?.highConfidenceThreshold ?? 0.85;
  const maxLinksPerCard = Math.max(1, Math.min(12, Math.round(input.options?.maxLinksPerCard ?? 4)));
  const includeKinds = input.options?.includeKinds ? new Set<ReconciliationKind>(input.options.includeKinds) : null;
  const dismissedIds = input.dismissedIds ?? new Set<string>();
  const repWeights = {
    genusPhrase: input.options?.reparentWeights?.genusPhrase ?? 0.76,
    glossMatch: input.options?.reparentWeights?.glossMatch ?? 0.66,
    exactLemmaBonus: input.options?.reparentWeights?.exactLemmaBonus ?? 0.08,
    sigMatchBonus: input.options?.reparentWeights?.sigMatchBonus ?? 0.10,
  };

  const activeCards = input.cards.filter((c) => c && !c.deleted);
  const allSynsets = input.lexicon.listSynsets();
  const stagedWhispers = input.stagedWhispers ?? [];

  const synsetById = new Map<string, LexicalSynsetNode>();
  const verifiedSynsetsByLemmaPos = Object.create(null) as Record<string, LexicalSynsetNode[]>;
  for (const s of allSynsets) {
    synsetById.set(s.id, s);
    if (RECONCILE_ROOT_IDS.has(s.id) || isSyntheticStub(s)) continue;
    const key = `${s.pos}:${s.lemma.toLowerCase()}`;
    if (!hasOwn(verifiedSynsetsByLemmaPos, key)) verifiedSynsetsByLemmaPos[key] = [];
    verifiedSynsetsByLemmaPos[key].push(s);
    for (const syn of s.synonyms) {
      const sk = `${s.pos}:${syn.trim().toLowerCase()}`;
      if (!sk.endsWith(':')) {
        if (!hasOwn(verifiedSynsetsByLemmaPos, sk)) verifiedSynsetsByLemmaPos[sk] = [];
        verifiedSynsetsByLemmaPos[sk].push(s);
      }
    }
  }

  // Build inverted index over active Vault Cards + edge lookup
  const cardByNuid = new Map<string, CoreCardRecord>();
  const cardBySynsetId = new Map<string, CoreCardRecord>();
  const cardTitleIndex = Object.create(null) as Record<string, CoreCardRecord[]>;

  const indexCardKey = (rawKey: string, card: CoreCardRecord): void => {
    const clean = rawKey.trim().toLowerCase().replace(/_/g, ' ');
    if (clean.length < 3 || RECONCILE_STOPWORDS.has(clean)) return;
    if (!hasOwn(cardTitleIndex, clean)) cardTitleIndex[clean] = [];
    if (!cardTitleIndex[clean].some((c) => c.nuid === card.nuid)) {
      cardTitleIndex[clean].push(card);
    }
  };

  for (const card of activeCards) {
    cardByNuid.set(card.nuid, card);
    if (isSystemProtectedCard(card)) {
      continue;
    }
    const synId = typeof card.fields?.cpt_synset_id === 'string' ? card.fields.cpt_synset_id.trim().toLowerCase() : '';
    if (synId && !cardBySynsetId.has(synId)) {
      cardBySynsetId.set(synId, card);
    }
    indexCardKey(card.title, card);
    for (const syn of splitCommaTerms(card.fields?.cpt_synonyms)) {
      indexCardKey(syn, card);
    }
  }

  const existingEdges = new Set<string>();
  const linkedCardsByNuid = new Map<string, CoreCardRecord[]>();
  for (const lnk of input.links) {
    if (!lnk) continue;
    existingEdges.add(`${lnk.sourceNuid}::${lnk.targetNuid}`);
    existingEdges.add(`${lnk.targetNuid}::${lnk.sourceNuid}`);
    const srcCard = cardByNuid.get(lnk.sourceNuid);
    const tgtCard = cardByNuid.get(lnk.targetNuid);
    if (tgtCard) {
      let arr = linkedCardsByNuid.get(lnk.sourceNuid);
      if (!arr) {
        arr = [];
        linkedCardsByNuid.set(lnk.sourceNuid, arr);
      }
      arr.push(tgtCard);
    }
    if (srcCard) {
      let arr = linkedCardsByNuid.get(lnk.targetNuid);
      if (!arr) {
        arr = [];
        linkedCardsByNuid.set(lnk.targetNuid, arr);
      }
      arr.push(srcCard);
    }
  }

  const proposals: ReconciliationProposal[] = [];
  const seenProposalIds = new Set<string>();
  const proposedLinkPairs = new Set<string>();
  const proposedAutoLinkTargetsBySource = new Map<string, CoreCardRecord[]>();

  const pushProposal = (p: ReconciliationProposal): void => {
    if (dismissedIds.has(p.id) || seenProposalIds.has(p.id)) return;
    if (includeKinds && !includeKinds.has(p.kind)) return;
    if (p.confidence < minConfidence) return;
    seenProposalIds.add(p.id);
    proposals.push(p);
    if (p.kind === 'auto_link' && p.payload.link) {
      const cand = cardByNuid.get(p.payload.link.targetNuid);
      if (cand) {
        let arr = proposedAutoLinkTargetsBySource.get(p.payload.link.sourceNuid);
        if (!arr) {
          arr = [];
          proposedAutoLinkTargetsBySource.set(p.payload.link.sourceNuid, arr);
        }
        arr.push(cand);
      }
    }
  };

  // ── Pass 1: Stub & Function-Word Hypernym Hygiene ───────────────────────────
  for (const s of allSynsets) {
    if (RECONCILE_ROOT_IDS.has(s.id)) continue;
    const isUnenrichedPart = s.id.endsWith('.part') && (s.status === 'tbd' || /^Component\/phase of\b/i.test(s.gloss));
    const isAutoHypStub = s.tags.includes('auto-hypernym') && /^Taxonomic category containing\b/i.test(s.gloss);
    if (!isUnenrichedPart && !isAutoHypStub) continue;

    const badFunctionHyp = isAutoHypStub && isBadHypernymTerm(s.lemma, s.pos, input.lexicon);
    const orphanAutoHyp = isAutoHypStub && s.hyponymIds.length === 0;
    if (!isUnenrichedPart && !badFunctionHyp && !orphanAutoHyp) continue;

    const conf = badFunctionHyp ? 0.94 : 0.90;
    const reason = badFunctionHyp
      ? `Closed-class/stopword "${s.lemma}" was erroneously materialized as a noun hypernym.`
      : isUnenrichedPart
        ? `Unenriched .part stub "${s.id}" adds placeholder gloss boilerplate.`
        : `Orphan auto-hypernym stub "${s.id}" has zero remaining children.`;
    pushProposal({
      id: `prune:${s.id}`,
      kind: 'prune_stub',
      confidence: round3(conf),
      tier: assignConfidenceTier(conf, highThreshold),
      safeToAutoApply: true,
      targetSynsetId: s.id,
      targetTitle: s.lemma,
      summary: `Prune synthetic stub "${s.id}" (${s.lemma})`,
      evidence: [reason],
      payload: { pruneSynsetId: s.id },
    });
  }

  // ── Pass 2: Retroactive Taxonomy Reparenting ────────────────────────────────
  for (const s of allSynsets) {
    if (
      RECONCILE_ROOT_IDS.has(s.id) ||
      isSyntheticStub(s) ||
      s.status === 'seed' ||
      s.provenance === 'yggdrasil-seed' ||
      s.tags.includes('reparent-locked')
    ) {
      continue;
    }
    const pairedCard = cardBySynsetId.get(s.id);
    if (
      pairedCard?.fields?.odin_reparent_locked === 'true' ||
      pairedCard?.fields?.odin_reparent_locked === true
    ) {
      continue;
    }
    const curParent = s.hypernymId ? synsetById.get(s.hypernymId) : undefined;
    const parkedOnGenericOrStub =
      !s.hypernymId ||
      RECONCILE_ROOT_IDS.has(s.hypernymId) ||
      Boolean(curParent && isSyntheticStub(curParent));
    if (!parkedOnGenericOrStub) continue;

    const contextText = `${s.gloss} ${pairedCard ? extractCardBodyText(pairedCard) : ''}`.trim();
    const genusPhrases = extractTaxonomicGenusPhrases(contextText);
    const cardCls = classifyEntitySig({
      title: s.lemma,
      body: contextText,
      pos: s.pos,
    });

    const candidateMap = new Map<
      string,
      {
        target: LexicalSynsetNode;
        score: number;
        cues: string[];
        cueKeys: Array<'genusPhrase' | 'glossMatch' | 'exactLemmaBonus' | 'sigMatchBonus'>;
      }
    >();

    const scoreCandidate = (
      tok: string,
      basePts: number,
      baseKey: 'genusPhrase' | 'glossMatch',
      cueLabel: string,
    ): void => {
      if (tok.length < 3 || RECONCILE_STOPWORDS.has(tok) || tok === s.lemma.toLowerCase()) return;
      const key = `${s.pos}:${tok}`;
      if (!hasOwn(verifiedSynsetsByLemmaPos, key)) return;
      for (const cand of verifiedSynsetsByLemmaPos[key]) {
        if (cand.id === s.id || isSyntheticStub(cand) || RECONCILE_ROOT_IDS.has(cand.id)) continue;
        // Cycle safety: never reparent under self or any descendant of s.id
        const candAncestors = collectAncestorIds(cand.id, synsetById);
        if (candAncestors.has(s.id)) continue;
        // Never treat a direct meronym of s as its hypernym
        if (s.meronymPartIds.includes(cand.id)) continue;

        let pts = basePts;
        const cues = [cueLabel];
        const cueKeys: Array<'genusPhrase' | 'glossMatch' | 'exactLemmaBonus' | 'sigMatchBonus'> = [baseKey];
        if (cand.lemma.toLowerCase() === tok) {
          pts += repWeights.exactLemmaBonus;
          cueKeys.push('exactLemmaBonus');
        }
        if (cand.sig !== 'CPT' && cand.sig === cardCls.sig && cardCls.confidence >= 0.72) {
          pts += repWeights.sigMatchBonus;
          cues.push(`SIG match (${cand.sig})`);
          cueKeys.push('sigMatchBonus');
        }
        const prev = candidateMap.get(cand.id);
        if (!prev || pts > prev.score) {
          candidateMap.set(cand.id, { target: cand, score: pts, cues, cueKeys });
        }
      }
    };

    const nonTaxonomicMentions = extractNonTaxonomicRelationMentions(contextText);
    const nonTaxonomicTargetTokens = new Set<string>();
    for (const relM of nonTaxonomicMentions) {
      scanLowerTokensFast(relM.targetPhrase, (tok) => {
        if (tok.length >= 3) nonTaxonomicTargetTokens.add(tok);
      });
    }

    for (const phrase of genusPhrases) {
      scanLowerTokensFast(phrase, (tok) => {
        if (TRANSPARENT_TAXONOMIC_HEADS.has(tok) || nonTaxonomicTargetTokens.has(tok)) return;
        scoreCandidate(tok, repWeights.genusPhrase, 'genusPhrase', `genus phrase "${tok}"`);
      });
    }

    // Pass 2b: Emit non-taxonomic relationship link proposals (e.g., worn_on, made_of, protects,
    // powered_by, located_in, owned_by, part_of) from gloss cues instead of false reparenting.
    if (pairedCard && nonTaxonomicMentions.length > 0) {
      const cardMatchesLabel = (c: CoreCardRecord, lowTarget: string): boolean => {
        if (c.title.trim().toLowerCase() === lowTarget) return true;
        const rawAliases = c.fields?.aliases ?? c.fields?.cpt_synonyms;
        if (Array.isArray(rawAliases)) {
          return rawAliases.some((a) => String(a).trim().toLowerCase() === lowTarget);
        }
        if (typeof rawAliases === 'string' && rawAliases.trim()) {
          return rawAliases
            .split(',')
            .some((a) => a.trim().toLowerCase() === lowTarget);
        }
        return false;
      };
      for (const relM of nonTaxonomicMentions) {
        const tgtLow = relM.targetPhrase.toLowerCase();
        const tgtCard = activeCards.find(
          (c) =>
            c.nuid !== pairedCard.nuid &&
            !isSystemProtectedCard(c) &&
            cardMatchesLabel(c, tgtLow),
        );
        if (!tgtCard) continue;
        const alreadyLinked = input.links.some(
          (l) =>
            l.sourceNuid === pairedCard.nuid &&
            l.targetNuid === tgtCard.nuid &&
            String(l.relationshipType ?? '').toLowerCase() === relM.relationshipType,
        );
        if (alreadyLinked) continue;
        pushProposal({
          id: `autolink:rel:${pairedCard.nuid}:${relM.relationshipType}:${tgtCard.nuid}`,
          kind: 'auto_link',
          confidence: 0.84,
          tier: assignConfidenceTier(0.84, highThreshold),
          safeToAutoApply: true,
          targetCardNuid: pairedCard.nuid,
          targetSynsetId: s.id,
          targetTitle: pairedCard.title,
          summary: `Link "${pairedCard.title}" >>${relM.relationshipType}>> "${tgtCard.title}" (via "${relM.cuePhrase}")`,
          evidence: [`Non-taxonomic gloss cue "${relM.cuePhrase} ${relM.targetPhrase}"`],
          payload: {
            link: {
              sourceNuid: pairedCard.nuid,
              targetNuid: tgtCard.nuid,
              targetTitle: tgtCard.title,
              relationshipType: relM.relationshipType,
              direction: 'forward',
              axis: classifyEdgeVerbToAxis(relM.relationshipType),
            },
          },
        });
      }
    }

    if (candidateMap.size === 0) continue;
    const bestEntry = Array.from(candidateMap.values()).sort(
      (a, b) => b.score - a.score || compareCodeUnit(a.target.id, b.target.id),
    )[0];
    const conf = Math.min(0.95, bestEntry.score);
    const parentLabel = s.hypernymId || defaultRootSynsetForPos(s.pos);

    pushProposal({
      id: `reparent:${s.id}->${bestEntry.target.id}`,
      kind: 'reparent_synset',
      confidence: round3(conf),
      tier: assignConfidenceTier(conf, highThreshold),
      // Never blindly auto-reparent without LLM verification or explicit user confirmation
      safeToAutoApply: false,
      ...(pairedCard ? { targetCardNuid: pairedCard.nuid } : {}),
      targetSynsetId: s.id,
      targetTitle: pairedCard ? pairedCard.title : s.lemma,
      summary: `Reparent "${s.lemma}" from ${parentLabel} → ${bestEntry.target.id} (${bestEntry.target.lemma})`,
      evidence: bestEntry.cues,
      payload: {
        prevHypernymId: s.hypernymId,
        nextHypernymId: bestEntry.target.id,
        nextHypernymLemma: bestEntry.target.lemma,
        matchedCues: bestEntry.cueKeys,
      },
    });
  }

const RELATION_VERB_IRREGULAR: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, {
  ate: 'eat',
  spoke: 'speak',
  fled: 'flee',
  bought: 'buy',
  left: 'leave',
  found: 'find',
  sent: 'send',
  said: 'say',
  rang: 'ring',
  held: 'hold',
  slept: 'sleep',
  wrote: 'write',
  sold: 'sell',
});

function normalizeRelationVerbForSig(rawRel: string): string {
  const clean = String(rawRel ?? '').trim().toLowerCase().replace(/[^a-z_]+/g, '_');
  const head = clean.split('_')[0] ?? '';
  if (!head || head.length < 2) return '';
  if (Object.prototype.hasOwnProperty.call(RELATION_VERB_IRREGULAR, head)) {
    return RELATION_VERB_IRREGULAR[head];
  }
  if (ANIMATE_AGENT_VERBS.has(head)) return head;
  if (head.endsWith('ed') && head.length > 4) {
    const stem = head.slice(0, -2);
    if (ANIMATE_AGENT_VERBS.has(stem)) return stem;
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2] && ANIMATE_AGENT_VERBS.has(stem.slice(0, -1))) {
      return stem.slice(0, -1);
    }
    if (ANIMATE_AGENT_VERBS.has(`${stem}e`)) return `${stem}e`;
    const eStem = head.slice(0, -1);
    if (ANIMATE_AGENT_VERBS.has(eStem)) return eStem;
  }
  if (head.endsWith('es') && head.length > 4) {
    if (ANIMATE_AGENT_VERBS.has(head.slice(0, -2))) return head.slice(0, -2);
    if (ANIMATE_AGENT_VERBS.has(head.slice(0, -1))) return head.slice(0, -1);
  }
  if (head.endsWith('s') && head.length > 3 && ANIMATE_AGENT_VERBS.has(head.slice(0, -1))) {
    return head.slice(0, -1);
  }
  return head;
}

function parseSigFlipHistory(card: CoreCardRecord): { flipCount: number; prevSigs: Set<string> } {
  const rawHist = String(card.fields?.sig_flip_history ?? '').trim();
  const prevSigs = new Set<string>();
  let entries = 0;
  if (rawHist) {
    for (const seg of rawHist.split('|')) {
      const clean = seg.trim();
      if (!clean) continue;
      entries += 1;
      const arrow = clean.indexOf('->');
      if (arrow > 0) {
        prevSigs.add(clean.slice(0, arrow).trim().toUpperCase());
      }
    }
  }
  const explicitCount = Math.max(0, Math.trunc(Number(card.fields?.sig_flip_count ?? 0) || 0));
  return { flipCount: Math.max(entries, explicitCount), prevSigs };
}

  // ── Pass 3 & Pass 4: Card Re-SIG, Contradictions, Auto-Links & Appends ──────
  const outgoingVerbsByNuid = new Map<string, EntityVerbRole[]>();
  for (const link of input.links) {
    const src = String(link?.sourceNuid ?? '').trim();
    if (!src) continue;
    const v = normalizeRelationVerbForSig(String(link.relationshipType ?? ''));
    if (!v || !ANIMATE_AGENT_VERBS.has(v)) continue;
    const arr = outgoingVerbsByNuid.get(src) ?? [];
    arr.push({ verb: v, role: 'subject' });
    outgoingVerbsByNuid.set(src, arr);
  }

  for (const card of activeCards) {
    if (isSystemProtectedCard(card)) continue;
    const curSig = String(card.sig || card.type || 'CPT').trim().toUpperCase();
    if (curSig === 'RUNE') continue;

    const bodyText = extractCardBodyText(card);
    const synId = typeof card.fields?.cpt_synset_id === 'string' ? card.fields.cpt_synset_id.trim().toLowerCase() : '';
    const pairedSynset = synId ? synsetById.get(synId) : undefined;
    const rawPos = card.fields?.cpt_pos ? normalizeLexicalPos(String(card.fields.cpt_pos)) : pairedSynset?.pos;
    const sigLocked =
      card.fields?.odin_sig_locked === 'true' ||
      card.fields?.odin_sig_locked === true ||
      card.fields?.odin_reconcile_locked === 'true' ||
      card.fields?.odin_reconcile_locked === true;
    const cardVerbRoles = outgoingVerbsByNuid.get(card.nuid) ?? [];

    const cls = classifyEntitySig({
      title: card.title,
      body: bodyText,
      tags: card.tags,
      ...(rawPos ? { pos: rawPos } : {}),
      ...(cardVerbRoles.length > 0 ? { verbRoles: cardVerbRoles } : {}),
      ignoreSelfLexicalSig: true,
    });
    const affs = input.lexicon.scoreTextSigAffinities(`${card.title} ${bodyText}`, {
      ...(rawPos ? { posHint: rawPos } : {}),
      includeNeighbors: true,
    });
    const curAff = affs.find((a) => a.sig === curSig);
    const bestAff = affs.find((a) => a.sig === cls.sig);

    // 3A. Antonym Contradiction Detection
    if (curAff && curAff.antonymPenalty >= 1.5 && (curAff.directScore < curAff.antonymPenalty || cls.sig !== curSig)) {
      const oppTokens = curAff.antonymPenalties.map((p) => `${p.token} (opposes ${p.opposes})`);
      const contraConf = Math.min(0.96, 0.74 + curAff.antonymPenalty * 0.06);
      pushProposal({
        id: `contradiction:card:${card.nuid}:${curSig}`,
        kind: 'contradiction_flag',
        confidence: round3(contraConf),
        tier: assignConfidenceTier(contraConf, highThreshold),
        safeToAutoApply: false,
        targetCardNuid: card.nuid,
        ...(pairedSynset ? { targetSynsetId: pairedSynset.id } : {}),
        targetTitle: card.title,
        summary: `SIG contradiction on "${card.title}" (${curSig}): antonym penalty ${curAff.antonymPenalty.toFixed(2)}`,
        evidence: [
          `Antonym penalties against ${curSig}: ${oppTokens.join(', ') || 'opposing sense terms'}`,
          `Suggested alternative SIG: ${cls.sig} (${Math.round(cls.confidence * 100)}%)`,
        ],
        payload: {
          contradiction: {
            severity: 'high',
            conflictType: 'antonym_sig_conflict',
            opposingTokens: curAff.antonymPenalties.map((p) => p.token),
          },
        },
      });
    }

    // 3B. Retroactive SIG Upgrade (respects user lock, authoritative code/doc cards, flip-flop hysteresis & margins)
    const isAuthoritativeCodeOrDocCard =
      (card.tags ?? []).some(
        (t) => t === 'ast-ear' || t === 'module' || t === 'package' || t === 'self-vault-auto',
      ) ||
      typeof card.fields?.symbol_kind === 'string' ||
      typeof card.fields?.file_path === 'string' ||
      curSig === 'MOD' ||
      curSig === 'TEC' ||
      curSig === 'DOC' ||
      curSig === 'SYS';
    const isCodeOrTechnicalCard =
      isAuthoritativeCodeOrDocCard ||
      /\b(?:cause|policy|mapper|gateway|timeout|handler|service|system|module|protocol|schema|config|audit|memo)\b/i.test(
        `${card.title} ${bodyText}`,
      );
    const hasExplicitBioOrItemCue = /\b(?:plant|herb|flower|fungus|botanical|moss|foliage|weapon|armor|potion|gear|loot|sword|shield|creature|beast|monster)\b/i.test(
      `${card.title} ${bodyText}`,
    );
    const blockedLegacyBleed =
      isCodeOrTechnicalCard &&
      !hasExplicitBioOrItemCue &&
      (cls.sig === 'FLO' ||
        cls.sig === 'FAU' ||
        cls.sig === 'CRE' ||
        cls.sig === 'ITM' ||
        cls.sig === 'CHA' ||
        cls.sig === 'LOC' ||
        cls.sig === 'CHP' ||
        cls.sig === 'LAN' ||
        cls.sig === 'PER' ||
        cls.sig === 'NPC' ||
        cls.sig === 'MON' ||
        cls.sig === 'SPE' ||
        cls.sig === 'REL');
    if (
      !sigLocked &&
      !isAuthoritativeCodeOrDocCard &&
      !blockedLegacyBleed &&
      cls.sig !== curSig &&
      cls.sig !== 'CPT' &&
      cls.confidence >= 0.72
    ) {
      const { flipCount, prevSigs } = parseSigFlipHistory(card);
      const flipBlockedByHistory = flipCount >= RESIG_MAX_FLIPS_PER_CARD || prevSigs.has(cls.sig);
      const curScore = curAff?.score ?? 0;
      const bestDirect = bestAff?.directScore ?? 0;
      const curDirect = curAff?.directScore ?? 0;
      const curCand = cls.topCandidates.find((c) => c.sig === curSig);
      const topScoreGap = 1 - (curCand?.score ?? 0);
      const hasStrongVerbVote = cardVerbRoles.some((vr) => STRONG_VISCERAL_ANIMATE_VERBS.has(vr.verb));
      const isWeakConcept = curSig === 'CPT' || curSig === 'LOR';
      const isProtectedSpecificSig = curSig === 'LOC' || curSig === 'ITM';
      const clearlyStronger =
        !flipBlockedByHistory &&
        (isWeakConcept
          ? topScoreGap >= RESIG_CONCEPT_UPGRADE_MARGIN && cls.confidence >= 0.72
          : isProtectedSpecificSig
            ? cls.confidence >= 0.88 &&
              topScoreGap >= RESIG_STRONG_FLIP_MARGIN &&
              (hasStrongVerbVote || cardVerbRoles.length >= 2 || (bestDirect > curDirect && cls.confidence >= 0.90))
            : (cls.confidence >= 0.88 && topScoreGap >= RESIG_STRONG_FLIP_MARGIN) ||
              (cls.confidence >= 0.82 &&
                topScoreGap >= RESIG_CONCEPT_UPGRADE_MARGIN &&
                (bestDirect > curDirect || (bestAff?.score ?? 0) > curScore + 1.5 || (curAff?.antonymPenalty ?? 0) >= 1.0)));
      if (clearlyStronger) {
        const nextTplId = isLexicalConceptCard(card)
          ? 'yggdrasil-lexical-node'
          : (getDefaultTemplateForSig(cls.sig)?.id ?? '');
        const evidence: string[] = [];
        if (bestAff && bestAff.contributors.length > 0) {
          evidence.push(
            `Empirical ${cls.sig} contributors: ${bestAff.contributors
              .slice(0, 5)
              .map((c) => `${c.token}(+${c.weight.toFixed(2)})`)
              .join(', ')}`,
          );
        }
        evidence.push(`Classifier confidence ${Math.round(cls.confidence * 100)}% (was ${curSig})`);
        const safe = (curSig === 'CPT' && cls.confidence >= 0.85) || cls.confidence >= 0.88;
        pushProposal({
          id: `resig:${card.nuid}->${cls.sig}`,
          kind: 'reclassify_sig',
          confidence: round3(cls.confidence),
          tier: assignConfidenceTier(cls.confidence, highThreshold),
          safeToAutoApply: safe,
          targetCardNuid: card.nuid,
          ...(pairedSynset ? { targetSynsetId: pairedSynset.id } : {}),
          targetTitle: card.title,
          summary: `Fact-check SIG on "${card.title}": ${curSig} → ${cls.sig} (${cls.label})`,
          evidence,
          payload: {
            prevSig: curSig,
            nextSig: cls.sig,
            ...(nextTplId ? { nextTemplateId: nextTplId } : {}),
          },
        });
      }
    }

    // 4A. O(N) Inverted-Index Auto-Linking (capped per card)
    let linksForCard = 0;
    const tryAddLink = (
      target: CoreCardRecord,
      relationshipType: string,
      axis: ContainmentAxis,
      conf: number,
      reason: string,
    ): void => {
      if (linksForCard >= maxLinksPerCard) return;
      if (target.nuid === card.nuid || target.nuid === 'ODIN-RUNE-ROOT-FE-SYD') return;
      const forwardKey = `${card.nuid}::${target.nuid}`;
      const reverseKey = `${target.nuid}::${card.nuid}`;
      if (existingEdges.has(forwardKey) || proposedLinkPairs.has(forwardKey) || proposedLinkPairs.has(reverseKey)) {
        return;
      }
      proposedLinkPairs.add(forwardKey);
      linksForCard += 1;
      pushProposal({
        id: `link:${card.nuid}->${target.nuid}:${relationshipType}`,
        kind: 'auto_link',
        confidence: round3(conf),
        tier: assignConfidenceTier(conf, highThreshold),
        safeToAutoApply: true,
        targetCardNuid: card.nuid,
        targetTitle: card.title,
        summary: `Link [[${card.title}]] >>${axis}:${relationshipType}>> [[${target.title}]]`,
        evidence: [reason],
        payload: {
          link: {
            sourceNuid: card.nuid,
            targetNuid: target.nuid,
            targetTitle: target.title,
            relationshipType,
            direction: 'forward',
            axis,
          },
        },
      });
    };

    if (pairedSynset) {
      if (pairedSynset.hypernymId && !RECONCILE_ROOT_IDS.has(pairedSynset.hypernymId)) {
        const hypCard = cardBySynsetId.get(pairedSynset.hypernymId);
        if (hypCard) {
          tryAddLink(hypCard, 'is_a', 'taxonomic', 0.94, `Yggdrasil hypernym lineage (${pairedSynset.id} → ${pairedSynset.hypernymId})`);
        }
      }
      for (const mId of pairedSynset.meronymPartIds) {
        const partCard = cardBySynsetId.get(mId);
        if (partCard) {
          tryAddLink(partCard, 'has_part', 'compositional', 0.92, `Yggdrasil meronym link (${pairedSynset.id} → ${mId})`);
        }
      }
    }

    const explicitWikiRefs = new Set<string>();
    scanWikiRefsFast(bodyText, (ref) => explicitWikiRefs.add(ref));
    for (const ref of explicitWikiRefs) {
      if (hasOwn(cardTitleIndex, ref)) {
        for (const target of cardTitleIndex[ref]) {
          const verb = inferSemanticRelationVerb(curSig, target.sig, bodyText);
          tryAddLink(target, verb, 'associative', 0.91, `Explicit [[${ref}]] mention in prose`);
        }
      }
    }

    const contentLowerTokens: string[] = [];
    scanLowerTokensFast(bodyText, (tok) => {
      if (tok.length >= 2) contentLowerTokens.push(tok);
    });
    for (let i = 0; i < contentLowerTokens.length && linksForCard < maxLinksPerCard; i += 1) {
      const tok = contentLowerTokens[i];
      if (tok.length >= 4 && !RECONCILE_STOPWORDS.has(tok) && hasOwn(cardTitleIndex, tok)) {
        for (const target of cardTitleIndex[tok]) {
          const verb = inferSemanticRelationVerb(curSig, target.sig, bodyText);
          tryAddLink(target, verb, 'associative', 0.87, `Matched existing card "${target.title}" (${target.sig}) in prose`);
        }
      }
      if (i + 1 < contentLowerTokens.length) {
        const bigram = `${tok} ${contentLowerTokens[i + 1]}`;
        if (bigram.length >= 6 && hasOwn(cardTitleIndex, bigram)) {
          for (const target of cardTitleIndex[bigram]) {
            const verb = inferSemanticRelationVerb(curSig, target.sig, bodyText);
            tryAddLink(target, verb, 'associative', 0.89, `Matched compound card title "${target.title}" (${target.sig})`);
          }
        }
      }
    }

    // 4B. Append-Only Incomplete Card Completion
    if (pairedSynset) {
      const cardHyp = typeof card.fields?.cpt_hypernym === 'string' ? card.fields.cpt_hypernym.trim().toLowerCase() : '';
      const synHyp = pairedSynset.hypernymId ?? '';
      const synHypNode = synHyp ? synsetById.get(synHyp) : undefined;
      if (
        synHyp &&
        !RECONCILE_ROOT_IDS.has(synHyp) &&
        synHypNode &&
        !isSyntheticStub(synHypNode) &&
        (isTbdOrBlankValue(cardHyp) || RECONCILE_ROOT_IDS.has(cardHyp) || Boolean(synsetById.get(cardHyp) && isSyntheticStub(synsetById.get(cardHyp)!))) &&
        cardHyp !== synHyp
      ) {
        pushProposal({
          id: `append:${card.nuid}:cpt_hypernym`,
          kind: 'append_card_fact',
          confidence: 0.92,
          tier: assignConfidenceTier(0.92, highThreshold),
          safeToAutoApply: true,
          targetCardNuid: card.nuid,
          targetSynsetId: pairedSynset.id,
          targetTitle: card.title,
          summary: `Update "${card.title}" cpt_hypernym → ${synHyp} (${synHypNode.lemma})`,
          evidence: [`Synset ${pairedSynset.id} now inherits from verified ${synHyp}`],
          payload: {
            appendField: { fieldKey: 'cpt_hypernym', value: synHyp, mode: 'fill_tbd' },
          },
        });
      }

      if (pairedSynset.synonyms.length > 0) {
        const curSyns = new Set(splitCommaTerms(card.fields?.cpt_synonyms).map((s) => s.toLowerCase()));
        const missingSyns = pairedSynset.synonyms.filter((s) => s.trim() && !curSyns.has(s.trim().toLowerCase()));
        if (missingSyns.length > 0) {
          pushProposal({
            id: `append:${card.nuid}:cpt_synonyms`,
            kind: 'append_card_fact',
            confidence: 0.90,
            tier: assignConfidenceTier(0.90, highThreshold),
            safeToAutoApply: true,
            targetCardNuid: card.nuid,
            targetSynsetId: pairedSynset.id,
            targetTitle: card.title,
            summary: `Append missing synonyms to "${card.title}": ${missingSyns.join(', ')}`,
            evidence: [`Synced from Yggdrasil synset ${pairedSynset.id}`],
            payload: {
              appendField: { fieldKey: 'cpt_synonyms', value: missingSyns.join(', '), mode: 'merge_list' },
            },
          });
        }
      }

      const partLemmas = pairedSynset.meronymPartIds
        .map((id) => synsetById.get(id))
        .filter((p): p is LexicalSynsetNode => Boolean(p && !isSyntheticStub(p)))
        .map((p) => p.lemma);
      if (partLemmas.length > 0) {
        const curParts = new Set(splitCommaTerms(card.fields?.cpt_meronyms).map((s) => s.toLowerCase()));
        const missingParts = partLemmas.filter((p) => !curParts.has(p.toLowerCase()));
        if (missingParts.length > 0) {
          pushProposal({
            id: `append:${card.nuid}:cpt_meronyms`,
            kind: 'append_card_fact',
            confidence: 0.88,
            tier: assignConfidenceTier(0.88, highThreshold),
            safeToAutoApply: true,
            targetCardNuid: card.nuid,
            targetSynsetId: pairedSynset.id,
            targetTitle: card.title,
            summary: `Append meronyms to "${card.title}": ${missingParts.join(', ')}`,
            evidence: [`Synced verified component synsets from ${pairedSynset.id}`],
            payload: {
              appendField: { fieldKey: 'cpt_meronyms', value: missingParts.join(', '), mode: 'merge_list' },
            },
          });
        }
      }
    }

    // 4C. Multi-Layer Semantic & Taxonomic Tag Backfill for Sparse Cards
    const genericTagSet = new Set<string>([
      'concept', 'noun', 'verb', 'adj', 'adv', 'pron', 'adp', 'prep', 'conj', 'det', 'intj',
      'auto-hypernym', 'whisper-discovered', 'card', 'entity',
    ]);
    const normalizeTagToken = (rawTag: string): string => {
      const low = String(rawTag ?? '').trim().toLowerCase();
      if (!low) return '';
      if (low.startsWith('part:')) {
        const rest = low.slice(5).trim().replace(/\s+/g, '_');
        return rest ? `part:${rest}` : '';
      }
      return low.replace(/\s+/g, '_');
    };
    const currentCardTags = (card.tags ?? []).map(normalizeTagToken).filter(Boolean);
    const currentTagSet = new Set<string>(currentCardTags);
    const substantiveTagCount = currentCardTags.filter((t) => !genericTagSet.has(t)).length;
    if (substantiveTagCount < 3) {
      const derivedTagging = input.lexicon.deriveSemanticTagsForSynset({
        lemma: pairedSynset?.lemma ?? card.title,
        pos: pairedSynset?.pos ?? rawPos ?? 'NOUN',
        gloss: `${bodyText} ${pairedSynset?.gloss ?? ''}`.trim(),
        sig: !blockedLegacyBleed && cls.confidence >= 0.85 && cls.sig !== 'CPT' ? cls.sig : curSig,
        hypernymId:
          pairedSynset?.hypernymId ??
          (typeof card.fields?.cpt_hypernym === 'string' ? card.fields.cpt_hypernym : null),
        meronymParts:
          pairedSynset && pairedSynset.meronymPartIds.length > 0
            ? pairedSynset.meronymPartIds
            : splitCommaTerms(card.fields?.cpt_meronyms),
        synonyms: pairedSynset?.synonyms ?? splitCommaTerms(card.fields?.cpt_synonyms),
        existingTags: pairedSynset?.tags ?? [],
        existingContextCues: pairedSynset?.contextCueTags ?? [],
      });
      const missingTags = derivedTagging.tags
        .map(normalizeTagToken)
        .filter((t) => Boolean(t) && !currentTagSet.has(t) && !genericTagSet.has(t));
      if (missingTags.length >= 2) {
        const tagSlice = missingTags.slice(0, 6);
        pushProposal({
          id: `append:${card.nuid}:odin_tags`,
          kind: 'append_card_fact',
          confidence: 0.91,
          tier: assignConfidenceTier(0.91, highThreshold),
          safeToAutoApply: true,
          targetCardNuid: card.nuid,
          ...(pairedSynset ? { targetSynsetId: pairedSynset.id } : {}),
          targetTitle: card.title,
          summary: `Enrich semantic tags on "${card.title}": +${tagSlice.join(', ')}`,
          evidence: [
            `Derived from Yggdrasil taxonomic lineage, SIG domain (${curSig}), and gloss keywords (${substantiveTagCount} substantive tag(s) currently present)`,
          ],
          payload: {
            appendField: {
              fieldKey: 'odin_tags',
              value: tagSlice.join(', '),
              mode: 'merge_list',
            },
            appendTags: tagSlice,
            appendContextCues: derivedTagging.contextCueTags.slice(0, 8),
          },
        });
      }
    }

    // Check incomplete template fields with links_to against discovered/existing linked cards
    const tplId =
      typeof card.templateId === 'string' && card.templateId.trim()
        ? card.templateId.trim()
        : getDefaultTemplateForSig(curSig)?.id ?? '';
    if (tplId) {
      const fieldsList = listTemplateFields(tplId, { includeShadow: false });
      for (const tf of fieldsList) {
        const linksTo = tf.field.links_to ?? [];
        if (linksTo.length === 0) continue;
        const curVal = card.fields?.[tf.slugKey] ?? card.fields?.[tf.path];
        if (!isTbdOrBlankValue(curVal)) continue;

        let matchedTarget: CoreCardRecord | null = null;
        const linkedCandidates = linkedCardsByNuid.get(card.nuid);
        if (linkedCandidates) {
          for (const other of linkedCandidates) {
            if (linksTo.includes(other.sig)) {
              matchedTarget = other;
              break;
            }
          }
        }
        if (!matchedTarget) {
          const proposedCandidates = proposedAutoLinkTargetsBySource.get(card.nuid);
          if (proposedCandidates) {
            for (const cand of proposedCandidates) {
              if (linksTo.includes(cand.sig)) {
                matchedTarget = cand;
                break;
              }
            }
          }
        }
        if (matchedTarget) {
          pushProposal({
            id: `append:${card.nuid}:${tf.slugKey}`,
            kind: 'append_card_fact',
            confidence: 0.83,
            tier: assignConfidenceTier(0.83, highThreshold),
            safeToAutoApply: false,
            targetCardNuid: card.nuid,
            targetTitle: card.title,
            summary: `Fill "${tf.field.label}" on "${card.title}" with [[${matchedTarget.title}]] (${matchedTarget.sig})`,
            evidence: [`Template field links_to [${linksTo.join(', ')}] matches connected card "${matchedTarget.title}"`],
            payload: {
              appendField: {
                fieldKey: tf.slugKey,
                value: `[[${matchedTarget.title}]]`,
                mode: 'fill_tbd',
              },
            },
          });
        }
      }
    }
  }

  // ── Pass 5: Staged Whisper Fact-Check ───────────────────────────────────────
  for (const w of stagedWhispers) {
    if (!w || !w.whisperId) continue;
    const normPos = normalizeLexicalPos(String(w.pos ?? 'NOUN')) ?? 'NOUN';

    // 5A.0 Dismiss staged whispers targeting system-protected cards or reserved SIG/Pantheon terms
    const targetSystemCard = w.targetNuid ? cardByNuid.get(w.targetNuid) : undefined;
    const hasReservedTarget =
      isSystemProtectedCard(targetSystemCard) ||
      (w.kind === 'lexical_gap' && Boolean(w.lemma) && isReservedSigOrSystemRef(w.lemma!, { strictUppercaseSig: false })) ||
      (w.kind === 'unlinked_mention' && Boolean(w.title) && isReservedSigOrSystemRef(w.title!, { strictUppercaseSig: true }));
    if (hasReservedTarget) {
      pushProposal({
        id: `whisper:resolved:${w.whisperId}`,
        kind: 'whisper_fact_check',
        confidence: 0.98,
        tier: 'high',
        safeToAutoApply: true,
        sourceWhisperId: w.whisperId,
        targetTitle: w.lemma || w.title || w.whisperId,
        summary: `Dismiss system/reserved-term whisper "${w.lemma || w.title || w.whisperId}"`,
        evidence: ['Protected Odin system cards, SIG codes, and Pantheon terms are excluded from world-lore whispers'],
        payload: {
          whisperAction: 'dismiss_resolved',
          contradiction: {
            severity: 'medium',
            conflictType: 'stale_whisper_resolved',
            opposingTokens: [],
          },
        },
      });
      continue;
    }

    // 5A. Check if whisper was already resolved in canon since staging
    if (w.kind === 'lexical_gap' && w.lemma) {
      const existingKnown = input.lexicon.lookupSynsetsForWord(w.lemma.trim().toLowerCase()).filter((s) => !isSyntheticStub(s));
      if (existingKnown.length > 0) {
        pushProposal({
          id: `whisper:resolved:${w.whisperId}`,
          kind: 'whisper_fact_check',
          confidence: 0.96,
          tier: 'high',
          safeToAutoApply: true,
          sourceWhisperId: w.whisperId,
          targetSynsetId: existingKnown[0].id,
          targetTitle: w.lemma,
          summary: `Dismiss already-resolved staged whisper "${w.lemma}" (exists as ${existingKnown[0].id})`,
          evidence: [`Yggdrasil already contains verified synset ${existingKnown[0].id}`],
          payload: {
            whisperAction: 'dismiss_resolved',
            contradiction: {
              severity: 'medium',
              conflictType: 'stale_whisper_resolved',
              opposingTokens: [],
            },
          },
        });
        continue;
      }
    } else if ((w.kind === 'missing_sig_field' || w.kind === 'tbd_field') && w.targetNuid && w.field) {
      const targetCard = cardByNuid.get(w.targetNuid);
      if (targetCard && !isTbdOrBlankValue(targetCard.fields?.[w.field])) {
        pushProposal({
          id: `whisper:resolved:${w.whisperId}`,
          kind: 'whisper_fact_check',
          confidence: 0.96,
          tier: 'high',
          safeToAutoApply: true,
          sourceWhisperId: w.whisperId,
          targetCardNuid: targetCard.nuid,
          targetTitle: `${targetCard.title}.${w.field}`,
          summary: `Dismiss resolved staged whisper on "${targetCard.title}.${w.field}"`,
          evidence: [`Field "${w.field}" is now populated on card ${targetCard.nuid}`],
          payload: {
            whisperAction: 'dismiss_resolved',
            contradiction: {
              severity: 'medium',
              conflictType: 'stale_whisper_resolved',
              opposingTokens: [],
            },
          },
        });
        continue;
      }
    }

    // 5B. Check staged whisper for closed-class / bad hypernym (never repair a canonical POS root into itself)
    const cleanRootHyp = defaultRootSynsetForPos(normPos).split('.')[0] || 'entity';
    if (
      w.hypernym &&
      w.hypernym.trim().toLowerCase() !== cleanRootHyp &&
      isBadHypernymTerm(w.hypernym, normPos, input.lexicon)
    ) {
      pushProposal({
        id: `whisper:bad-hyp:${w.whisperId}`,
        kind: 'whisper_fact_check',
        confidence: 0.91,
        tier: assignConfidenceTier(0.91, highThreshold),
        safeToAutoApply: false,
        sourceWhisperId: w.whisperId,
        targetTitle: w.lemma || w.title || w.whisperId,
        summary: `Repair bad whisper hypernym "${w.hypernym}" → "${cleanRootHyp}" before commit`,
        evidence: [`Function/stopword "${w.hypernym}" cannot act as a ${normPos} taxonomic parent`],
        payload: {
          whisperAction: 'repair_hypernym',
          nextHypernymId: defaultRootSynsetForPos(normPos),
          nextHypernymLemma: cleanRootHyp,
          contradiction: {
            severity: 'medium',
            conflictType: 'bad_whisper_hypernym',
            opposingTokens: [w.hypernym.trim().toLowerCase()],
          },
        },
      });
    }

    // 5C. Check staged whisper gloss/suggestion for antonym-SIG contradiction
    const isSeedMeronymEnrichment =
      w.kind === 'synset_enrichment' &&
      w.field === 'meronym_parts' &&
      Boolean(w.synsetId && synsetById.get(w.synsetId)?.status === 'seed');
    const textToCheck = `${w.definition ?? ''} ${w.suggestedValue ?? ''}`.trim();
    const targetCardSig = w.targetNuid ? cardByNuid.get(w.targetNuid)?.sig : undefined;
    const claimedSig = (w.sig || targetCardSig || '').trim().toUpperCase();
    if (!isSeedMeronymEnrichment && textToCheck && claimedSig && claimedSig !== 'CPT') {
      const affsCheck = input.lexicon.scoreTextSigAffinities(textToCheck, {
        posHint: normPos,
        includeNeighbors: true,
      });
      const sigCheck = affsCheck.find((a) => a.sig === claimedSig);
      if (sigCheck && sigCheck.antonymPenalty >= 1.2 && sigCheck.directScore < sigCheck.antonymPenalty) {
        const opp = sigCheck.antonymPenalties.map((p) => p.token);
        const conf = Math.min(0.95, 0.72 + sigCheck.antonymPenalty * 0.08);
        pushProposal({
          id: `contradiction:whisper:${w.whisperId}`,
          kind: 'contradiction_flag',
          confidence: round3(conf),
          tier: assignConfidenceTier(conf, highThreshold),
          safeToAutoApply: false,
          sourceWhisperId: w.whisperId,
          ...(w.targetNuid ? { targetCardNuid: w.targetNuid } : {}),
          targetTitle: w.lemma || w.title || w.whisperId,
          summary: `Staged whisper contradiction vs ${claimedSig}: opposing tokens [${opp.join(', ')}]`,
          evidence: [
            `Antonym penalty ${sigCheck.antonymPenalty.toFixed(2)} against ${claimedSig}`,
            ...sigCheck.antonymPenalties.map((p) => `"${p.token}" opposes ${p.opposes}`),
          ],
          payload: {
            whisperAction: 'flag_contradiction',
            contradiction: {
              severity: 'high',
              conflictType: 'whisper_sig_contradiction',
              opposingTokens: opp,
            },
          },
        });
      }
    }
  }

  proposals.sort((a, b) => {
    const aContra = a.kind === 'contradiction_flag' ? 1 : 0;
    const bContra = b.kind === 'contradiction_flag' ? 1 : 0;
    if (bContra !== aContra) return bContra - aContra;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return compareCodeUnit(a.id, b.id);
  });

  const sliced = proposals.slice(0, maxProposals);
  const byKind: Record<ReconciliationKind, number> = {
    prune_stub: 0,
    reparent_synset: 0,
    reclassify_sig: 0,
    auto_link: 0,
    append_card_fact: 0,
    contradiction_flag: 0,
    whisper_fact_check: 0,
  };
  let highConfidence = 0;
  let contradictions = 0;
  for (const p of sliced) {
    byKind[p.kind] += 1;
    if (p.tier === 'high') highConfidence += 1;
    if (p.kind === 'contradiction_flag' || p.payload.contradiction) contradictions += 1;
  }

  return {
    proposals: sliced,
    summary: {
      total: sliced.length,
      highConfidence,
      byKind,
      contradictions,
      scannedCards: activeCards.length,
      scannedSynsets: allSynsets.length,
      scannedWhispers: stagedWhispers.length,
    },
  };
}
