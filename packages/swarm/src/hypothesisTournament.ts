// @target: /packages/swarm/src/hypothesisTournament.ts [new file] | @lang: typescript | @theory: Speculative CoW Search & Symbolic Evidence Arbitration
// @intent: Domain-general 6-Valkyrie Hypothesis Tournament (Rota, Skuld, Sigrun, Brynhildr, Eir, Freya) over visible Mimir Cards and Links. Zero domain hardcoding and zero mutation of main canon.

import {
  classifyClaimMode,
  compareCodeUnit,
  computeSealedSafeTermIdfMilli,
  detectWholeWordPolarity,
  extractContentTerms,
  getDefaultYggdrasilLexicon,
  type ClaimMode,
  type ClaimPolarity,
  type CoreCardRecord,
  type CoreLinkRecord,
  type LoreEngineInstance,
  type ObserverRole,
  type WordTables,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import { lemmatizeVerb, segmentProseSentences } from '@workspace/linguistics';
import {
  forkSpeculativeBranch,
  type TrainingTrajectoryRecord,
} from './index';
import type { PartialOrderChain } from './graphStructure';
import type { ValkyrieDutyVerdict } from './valkyrieDuties';

export interface TaskQueryFrame {
  goalText: string;
  targetPredicates: string[];
  predicateStems: string[];
  seekingAgentRole: boolean;
  seekingTargetRole: boolean;
  exploratory?: boolean;
}

export interface TournamentExtraCandidate {
  subjectTitle: string;
  predicate: string;
  objectTitle: string;
  polarity?: 'positive' | 'negative';
  sourceCardNuid: string;
  reason?: string;
}

export interface HypothesisCandidate {
  id: string;
  label: string;
  subjectNuid?: string;
  subjectTitle?: string;
  predicate: string;
  objectNuid?: string;
  objectTitle?: string;
  claimText: string;
  sourceCardNuids: string[];
}

export type TournamentScoringMode = 'idf_coverage' | 'conserved_slot_budget';

export interface EvidenceCitation {
  cardNuid: string;
  reason: string;
  weightMilli: number;
  voiceKey?: string;
  polarity?: ClaimPolarity;
  mode?: ClaimMode;
  storyOrder?: number;
}

export interface HoldingPenEntry {
  cardNuid: string;
  storyOrder: number;
  sentence: string;
  matchedVerb: string;
  polarity: ClaimPolarity;
  mode: ClaimMode;
  voiceKey: string;
  reason: 'zero_referents_rule_out' | 'zero_referents_context';
}

export interface ComparisonNote {
  cardNuid: string;
  storyOrder: number;
  sentence: string;
  matchedVerb: string;
  mode: ClaimMode;
}

export interface TournamentLedger {
  readonly scoringMode: TournamentScoringMode;
  readonly totalBudgetMilli: 1000;
  readonly supportAwardedMilli: number;
  readonly supportDiscardedMilli: number;
  readonly perHypothesisMilli: ReadonlyArray<{
    readonly hypothesisId: string;
    readonly label: string;
    readonly awardedMilli: number;
  }>;
  readonly discardedReasons: ReadonlyArray<{
    readonly reason: string;
    readonly discardedMilli: number;
  }>;
}

export interface HypothesisScorecard {
  hypothesis: HypothesisCandidate;
  score: number;
  confidenceMilli: number;
  commitTier: 'asserted' | 'provisional' | 'staged_low_confidence';
  supports: EvidenceCitation[];
  contradictions: EvidenceCitation[];
  openGaps: string[];
  verdicts: ValkyrieDutyVerdict[];
  pivotsTaken: number;
  firstStoryOrder: number;
  ledgerAwardedMilli: number;
  correlatedCappedCount: number;
}

export interface HypothesisTournamentOptions {
  worldId?: string;
  scopeRootNuids?: readonly string[];
  scopedCardNuids?: readonly string[];
  scopeSourceTitles?: readonly string[];
  goalText: string;
  observer?: string;
  role?: ObserverRole;
  lexicon?: YggdrasilLexicalGraph;
  extraCandidates?: readonly TournamentExtraCandidate[];
  orderingChains?: readonly PartialOrderChain[];
  confidenceThresholds?: {
    assertedMilli?: number;
    provisionalMilli?: number;
  };
  seed?: number;
  /** Switchable R5 scoring mode (Locked Decision #1: defaults to 'idf_coverage'). */
  scoringMode?: TournamentScoringMode;
  /** Optional bonus for naming both subject and object (defaults to 0 for name invariance). */
  nameBonusMilli?: number;
  /** Max support citations counted per distinct voice per hypothesis (default 1). */
  maxSupportPerVoice?: number;
  /** Optional speaker/voice lookup per card NUID (for narrator-bound first-person passages). */
  speakerByCardNuid?: Readonly<Record<string, string | null | undefined>>;
  /** Optional neutral word tables for claim extraction / modality checks. */
  wordTables?: WordTables;
}

export interface HypothesisTournamentResult {
  queryFrame: TaskQueryFrame;
  ranked: HypothesisScorecard[];
  rejected: HypothesisScorecard[];
  openGaps: string[];
  trainingTrajectories: TrainingTrajectoryRecord[];
  mainCanonHashBefore: string;
  mainCanonHashAfter: string;
  scoringMode: TournamentScoringMode;
  nameBonusMilli: number;
  holdingPen: HoldingPenEntry[];
  comparisons: ComparisonNote[];
  ambiguityReport: string | null;
  tiedTopLabels: string[];
  ledger: TournamentLedger;
}

const GOAL_STOPWORDS = new Set([
  'who', 'whom', 'whose', 'what', 'which', 'where', 'when', 'why', 'how',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'done',
  'has', 'have', 'had', 'can', 'could', 'will', 'would', 'should', 'may', 'might',
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'by', 'to', 'of', 'for',
  'with', 'from', 'into', 'about', 'task', 'your', 'my', 'our', 'this', 'that',
  'discover', 'find', 'determine', 'solve', 'work', 'investigate', 'identify', 'show',
  'tell', 'explain', 'story', 'book', 'document', 'report', 'cards', 'vault', 'case',
]);

const EXPLICIT_REFUTATION_RE =
  /\b(?:allegedly|falsely|denied|denies|alibi|innocent|ruled out|unrelated|uninvolved|not responsible)\b/i;

const PASSIVE_BY_RE = /\b(?:was|were|is|are|been)\s+([a-z]{3,20})\s+by\s+/i;
const FIRST_PERSON_I_RE = /\b(?:i|i['’]m|i['’]ve|i['’]d|i['’]ll|my|me|myself)\b/i;

function stemWord(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return w;
  if (w.endsWith('ied') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('er') && w.length > 5) w = w.slice(0, -2);
  else if (w.endsWith('es') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('s') && w.length > 4 && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length >= 4 && w[w.length - 1] === w[w.length - 2]) {
    w = w.slice(0, -1);
  }
  return w;
}

function addPredicateVariant(set: Set<string>, stems: Set<string>, word: string): void {
  const clean = word.toLowerCase().replace(/[^a-z0-9_ -]/g, '').trim();
  if (!clean || clean.length < 3 || GOAL_STOPWORDS.has(clean)) return;
  for (const part of clean.split(/[\s_]+/)) {
    if (part.length < 3 || GOAL_STOPWORDS.has(part)) continue;
    set.add(part);
    const lv = lemmatizeVerb(part);
    if (lv && lv.length >= 3) set.add(lv);
    const st = stemWord(part);
    if (st.length >= 3) stems.add(st);
    if (part.endsWith('e') && part.length >= 4) stems.add(part.slice(0, -1));
  }
}

function stripSourceTitlesFromGoal(
  rawGoal: string,
  scopeSourceTitles?: readonly string[],
): string {
  let stripped = String(rawGoal ?? '').trim();
  if (!stripped || !scopeSourceTitles || scopeSourceTitles.length === 0) return stripped;
  const sortedTitles = Array.from(
    new Set(scopeSourceTitles.map((t) => String(t ?? '').trim()).filter((t) => t.length >= 2)),
  ).sort((a, b) => b.length - a.length);
  for (const title of sortedTitles) {
    const escaped = title
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/['’]/g, "['’]?");
    const prepRe = new RegExp(`\\b(?:in|from|of|about|on|for|within|across)\\s+(?:the\\s+)?${escaped}\\b`, 'gi');
    stripped = stripped.replace(prepRe, ' ');
    const bareRe = new RegExp(`\\b${escaped}\\b`, 'gi');
    stripped = stripped.replace(bareRe, ' ');
  }
  return stripped.replace(/\s+/g, ' ').trim();
}

/** Expands a user's task goal into predicates and semantic role expectations via Yggdrasil. */
export function expandGoalQueryFrame(
  goalText: string,
  lexicon: YggdrasilLexicalGraph = getDefaultYggdrasilLexicon(),
  options: { scopeSourceTitles?: readonly string[] } = {},
): TaskQueryFrame {
  const cleanGoal = String(goalText ?? '').trim();
  const predicateSourceText = stripSourceTitlesFromGoal(cleanGoal, options.scopeSourceTitles);
  const predicates = new Set<string>();
  const stems = new Set<string>();

  let tok = '';
  for (let i = 0; i <= predicateSourceText.length; i += 1) {
    const ch = i < predicateSourceText.length ? predicateSourceText.charCodeAt(i) : 32;
    const low = ch >= 65 && ch <= 90 ? ch + 32 : ch;
    if (low >= 97 && low <= 122) {
      tok += String.fromCharCode(low);
    } else if (tok.length > 0) {
      if (!GOAL_STOPWORDS.has(tok) && tok.length >= 3) {
        addPredicateVariant(predicates, stems, tok);
        const syns = lexicon.lookupSynsetsForWord(tok);
        for (const syn of syns.slice(0, 4)) {
          addPredicateVariant(predicates, stems, syn.lemma);
          for (const s of syn.synonyms ?? []) addPredicateVariant(predicates, stems, s);
          if (syn.hypernymId) {
            const hyp = lexicon.getSynset(syn.hypernymId);
            if (hyp && !hyp.tags.includes('root')) addPredicateVariant(predicates, stems, hyp.lemma);
          }
          for (const hId of (syn.hyponymIds ?? []).slice(0, 6)) {
            const hy = lexicon.getSynset(hId);
            if (hy) addPredicateVariant(predicates, stems, hy.lemma);
          }
        }
        // Reverse check: learned Yggdrasil synsets whose gloss or synonyms reference this goal term.
        const stemTok = stemWord(tok);
        if (stemTok.length >= 3) {
          let matchesFound = 0;
          lexicon.forEachSynset((syn) => {
            if (matchesFound >= 40) return;
            if (syn.id.endsWith('.part') || syn.status === 'tbd' || syn.tags.includes('root')) return;
            const glossLow = syn.gloss.toLowerCase();
            if (glossLow.includes(tok) || (stemTok.length >= 4 && glossLow.includes(stemTok))) {
              if (syn.pos === 'VERB' || syn.pos === 'NOUN') {
                addPredicateVariant(predicates, stems, syn.lemma);
                matchesFound += 1;
              }
            }
          });
        }
      }
      tok = '';
    }
  }

  const seekingAgentRole = /\b(?:by\s+whom|who\s+(?:caused|did|killed|triggered|broke|wrote|created)|which\s+\w+\s+(?:caused|broke|triggered)|agent|perpetrator|culprit|author|root\s+cause|source)\b/i.test(
    cleanGoal,
  );
  const seekingTargetRole = /\b(?:who|whom|what|which)\b/i.test(cleanGoal);
  const exploratory = predicates.size === 0;

  return {
    goalText: cleanGoal,
    targetPredicates: Array.from(predicates),
    predicateStems: Array.from(stems),
    seekingAgentRole,
    seekingTargetRole,
    ...(exploratory ? { exploratory: true } : {}),
  };
}

function sentenceMatchesQuery(sentLower: string, frame: TaskQueryFrame): string | null {
  if (frame.predicateStems.length === 0) return 'related_to';
  let tok = '';
  for (let i = 0; i <= sentLower.length; i += 1) {
    const ch = i < sentLower.length ? sentLower.charCodeAt(i) : 32;
    if (ch >= 97 && ch <= 122) {
      tok += String.fromCharCode(ch);
    } else if (tok.length > 0) {
      if (!GOAL_STOPWORDS.has(tok) && tok.length >= 3) {
        const st = stemWord(tok);
        for (const p of frame.predicateStems) {
          if (st === p || tok === p || (p.length >= 4 && st.startsWith(p))) {
            return tok;
          }
        }
      }
      tok = '';
    }
  }
  return null;
}

function predicateMatchesQuery(rel: string, frame: TaskQueryFrame): boolean {
  const norm = rel.toLowerCase().replace(/[_-]+/g, ' ');
  if (frame.predicateStems.length === 0) return true;
  for (const w of norm.split(/\s+/)) {
    const st = stemWord(w);
    if (frame.predicateStems.some((p) => st === p || w === p || (p.length >= 4 && st.startsWith(p)))) {
      return true;
    }
  }
  return false;
}

function isGenericModuleBlurb(c: CoreCardRecord): boolean {
  const sig = String(c.sig || c.type || '').trim().toUpperCase();
  if (sig !== 'MOD') return false;
  const text = String(c.content ?? '').trim();
  if (!text.startsWith('Source module ')) return false;
  return text.includes(' lines).') || text.includes(' lines).\n');
}

function codeEvidenceBoostMilli(c: CoreCardRecord): number {
  const sig = String(c.sig || c.type || '').trim().toUpperCase();
  if (sig === 'DOC' || sig === 'CPT' || sig === 'SEC' || sig === 'CHP') return 80;
  if (typeof c.fields?.doc_summary === 'string' && c.fields.doc_summary.trim()) return 90;
  if (typeof c.fields?.intent === 'string' && c.fields.intent.trim()) return 50;
  if (sig === 'TEC' && typeof c.fields?.signature === 'string' && c.fields.signature.trim()) return 40;
  if (isGenericModuleBlurb(c)) return -180;
  return 0;
}

function isHubCard(c: CoreCardRecord): boolean {
  const sig = String(c.sig ?? '').toUpperCase();
  if (sig === 'REF' || sig === 'SEC' || sig === 'CHP' || sig === 'PRJ' || sig === 'RUNE' || sig === 'TSK') return true;
  const tags = Array.isArray(c.tags) ? c.tags.map((t) => String(t).toLowerCase()) : [];
  if (
    tags.includes('source-box') ||
    tags.includes('odin-task') ||
    tags.includes('emergent-thesis') ||
    tags.includes('source-passage')
  ) {
    return true;
  }
  const fields = c.fields ?? {};
  if (
    fields.odin_container_kind === 'source_box' ||
    fields.odin_epistemic_role === 'emergent_thesis' ||
    Boolean(fields.task_goal) ||
    Boolean(fields.odin_task_goal)
  ) {
    return true;
  }
  if (/\b(?:Bridge|Synthesis|Dialectic)\b/i.test(String(c.title ?? ''))) return true;
  return false;
}

/**
 * Runs the domain-general 6-Valkyrie Hypothesis Tournament in an isolated CoW fork.
 * Never mutates `mainEngine`.
 */
export function runHypothesisTournament(
  mainEngine: LoreEngineInstance,
  options: HypothesisTournamentOptions,
): HypothesisTournamentResult {
  const worldId = options.worldId ?? 'default';
  const observer = options.observer ?? 'creator:odin';
  const role = options.role ?? 'creator';
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const assertedMilli = options.confidenceThresholds?.assertedMilli ?? 600;
  const provisionalMilli = options.confidenceThresholds?.provisionalMilli ?? 350;
  const scoringMode: TournamentScoringMode =
    options.scoringMode === 'conserved_slot_budget' ? 'conserved_slot_budget' : 'idf_coverage';
  const nameBonusMilli = Math.max(0, Math.min(200, Math.trunc(options.nameBonusMilli ?? 0)));
  const maxSupportPerVoice = Math.max(1, Math.trunc(options.maxSupportPerVoice ?? 1));
  const mainWorld = mainEngine.store.getWorld(worldId);
  const computeTournamentWorldFingerprint = (): string => {
    if (mainWorld.cards.size <= 500) {
      return mainEngine.queries.canonicalHash({ worldId });
    }
    const lastChange = mainWorld.changes[mainWorld.changes.length - 1];
    return `fp:${mainWorld.tick}:${mainWorld.cards.size}:${mainWorld.links.length}:${mainWorld.changes.length}:${mainWorld.whispers.size}:${lastChange?.seq ?? 0}:${lastChange?.batchId ?? ''}`;
  };
  const mainCanonHashBefore = computeTournamentWorldFingerprint();

  const sourceTitleSet = new Set<string>(
    (options.scopeSourceTitles ?? []).map((t) => String(t ?? '').trim()).filter(Boolean),
  );
  for (const rNuid of options.scopeRootNuids ?? []) {
    const boxCard = mainWorld.cards.get(rNuid);
    if (boxCard && boxCard.title) sourceTitleSet.add(boxCard.title.trim());
  }
  for (const card of mainWorld.cards.values()) {
    if (!card || card.deleted) continue;
    if (card.tags?.includes('source-box') || card.fields?.odin_container_kind === 'source_box') {
      if (card.title) sourceTitleSet.add(card.title.trim());
    }
  }
  const queryFrame = expandGoalQueryFrame(options.goalText, lexicon, {
    scopeSourceTitles: Array.from(sourceTitleSet),
  });

  const hasExplicitScopedNuids = Array.isArray(options.scopedCardNuids) && options.scopedCardNuids.length > 0;
  const visibleMap = new Map<string, CoreCardRecord>();
  if (hasExplicitScopedNuids) {
    for (const id of options.scopedCardNuids!) {
      const c = mainEngine.queries.card.get({ worldId, nuid: id, observer, role });
      if (c && !c.deleted) visibleMap.set(c.nuid, c);
    }
  } else {
    for (const c of mainEngine.queries.card.list({ worldId, observer, role })) {
      if (!c.deleted) visibleMap.set(c.nuid, c);
    }
  }

  const forkEngine = forkSpeculativeBranch(mainEngine, {
    worldId,
    ...(options.scopeRootNuids && options.scopeRootNuids.length === 1 ? { scopeRootNuid: options.scopeRootNuids[0] } : {}),
    ...(hasExplicitScopedNuids ? { scopedCardNuids: Array.from(visibleMap.keys()), maxForkCards: Math.min(500, visibleMap.size) } : { maxForkCards: 500 }),
    queryText: options.goalText,
    observer,
    role,
  });
  const forkWorld = forkEngine.store.getWorld(worldId);

  let scopedSet: Set<string>;
  if (hasExplicitScopedNuids) {
    scopedSet = new Set(visibleMap.keys());
  } else if (visibleMap.size > 500) {
    const forkScoped: string[] = [];
    for (const nuid of forkWorld.cards.keys()) {
      if (visibleMap.has(nuid)) {
        forkScoped.push(nuid);
        if (forkScoped.length >= 500) break;
      }
    }
    scopedSet = new Set(forkScoped);
  } else {
    scopedSet = new Set(visibleMap.keys());
  }

  try {
  const scopedCards: CoreCardRecord[] = [];
  for (const nuid of scopedSet) {
    const c = visibleMap.get(nuid);
    if (c && !c.deleted) scopedCards.push(c);
  }
  const readExplicitStoryOrder = (card: CoreCardRecord): number | null => {
    const raw =
      card.fields?.story_order ??
      card.fields?.storyOrder ??
      card.fields?.passage_order;
    if (typeof raw === 'number' && Number.isFinite(raw)) return Math.trunc(raw);
    if (typeof raw === 'string' && raw.trim().length > 0) {
      const parsed = Number(raw.trim());
      if (Number.isFinite(parsed)) return Math.trunc(parsed);
    }
    return null;
  };
  scopedCards.sort((a, b) => {
    const oa = readExplicitStoryOrder(a);
    const ob = readExplicitStoryOrder(b);
    if (oa !== null && ob !== null && oa !== ob) return oa - ob;
    if (oa !== null && ob === null) return -1;
    if (oa === null && ob !== null) return 1;
    return compareCodeUnit(a.nuid, b.nuid);
  });

  const resolveCardVoiceKey = (card: CoreCardRecord): string => {
    const explicit = options.speakerByCardNuid?.[card.nuid];
    if (typeof explicit === 'string' && explicit.trim()) return `voice:${explicit.trim().toLowerCase()}`;
    const fieldSpeaker =
      typeof card.fields?.speaker === 'string' && card.fields.speaker.trim()
        ? card.fields.speaker.trim()
        : typeof card.fields?.narrator_name === 'string' && card.fields.narrator_name.trim()
          ? card.fields.narrator_name.trim()
          : '';
    if (fieldSpeaker) return `voice:${fieldSpeaker.toLowerCase()}`;
    return `card:${card.nuid}`;
  };

  // Pure BigInt IDF strictly over Heimdall-visible scoped cards (zero sealed side-channel).
  const idfStats = computeSealedSafeTermIdfMilli(
    scopedCards.map((c) => ({
      passageId: c.nuid,
      text: String(c.content ?? ''),
      title: c.title,
      boundary: c.boundary ?? null,
      parentPlaceNuid: c.parentPlaceNuid ?? null,
    })),
    {
      observerRole: role,
      world: mainWorld,
      wordTables: options.wordTables,
    },
  );
  let maxIdfMilli = 1;
  idfStats.idfMilli.forEach((v) => {
    if (v > maxIdfMilli) maxIdfMilli = v;
  });
  const idfForSentence = (sent: string, matchedVerb: string, hasSubj: boolean, hasObj: boolean): number => {
    const terms = extractContentTerms(sent);
    const seen = new Set<string>();
    let sum = 0;
    for (const t of terms) {
      if (seen.has(t)) continue;
      seen.add(t);
      sum += idfStats.idfMilli.get(t) ?? Math.floor(maxIdfMilli / 2);
    }
    const avgIdf = seen.size > 0 ? Math.floor(sum / seen.size) : Math.floor(maxIdfMilli / 2);
    const normRatioMilli = Math.min(1000, Math.floor((avgIdf * 1000) / Math.max(1, maxIdfMilli)));
    const verbIdf = idfStats.idfMilli.get(stemWord(matchedVerb)) ?? avgIdf;
    const verbRatioMilli = Math.min(1000, Math.floor((verbIdf * 1000) / Math.max(1, maxIdfMilli)));
    // Pure integer coverage weight (default nameBonusMilli === 0 ensures name-rename invariance)
    const slotBonus = hasSubj && hasObj ? nameBonusMilli : 0;
    const base =
      scoringMode === 'conserved_slot_budget'
        ? 250 + (hasSubj ? 100 : 0) + (hasObj ? 100 : 0) + Math.floor(verbRatioMilli / 10)
        : 280 + Math.floor((normRatioMilli * 100) / 1000) + Math.floor((verbRatioMilli * 100) / 1000);
    return Math.max(100, Math.min(600, base + slotBonus));
  };

  const isAuthor = role === 'creator' || observer.startsWith('creator:');
  const scopedLinks: CoreLinkRecord[] = mainWorld.links.filter(
    (l) =>
      (!l.isSecret || isAuthor) &&
      scopedSet.has(l.sourceNuid) &&
      scopedSet.has(l.targetNuid),
  );

  // Build lookup of mentionable entity cards in scope
  const entityCards = scopedCards.filter(
    (c) => !isHubCard(c) && !(Array.isArray(c.tags) && c.tags.includes('odin-task')),
  );
  const findMentionedEntities = (sent: string): Array<{ card: CoreCardRecord; pos: number }> => {
    const low = sent.toLowerCase();
    const hits: Array<{ card: CoreCardRecord; pos: number }> = [];
    for (const ec of entityCards) {
      const names = [ec.title];
      if (ec.fields?.aliases) {
        for (const a of String(ec.fields.aliases).split('|')) {
          const t = a.trim();
          if (t.length >= 3) names.push(t);
        }
      }
      let bestPos = -1;
      for (const nm of names) {
        const cleanNm = nm.trim().toLowerCase();
        if (cleanNm.length < 3) continue;
        const idx = low.indexOf(cleanNm);
        if (idx >= 0) {
          const prevCh = idx > 0 ? low[idx - 1] : ' ';
          const nextCh = idx + cleanNm.length < low.length ? low[idx + cleanNm.length] : ' ';
          if (!/[a-z0-9]/.test(prevCh) && !/[a-z0-9]/.test(nextCh)) {
            if (bestPos < 0 || idx < bestPos) bestPos = idx;
          }
        }
      }
      if (bestPos >= 0) hits.push({ card: ec, pos: bestPos });
    }
    return hits.sort((a, b) => a.pos - b.pos);
  };

  interface RawEvidence {
    key: string;
    subject?: CoreCardRecord;
    object?: CoreCardRecord;
    predicate: string;
    supports: EvidenceCitation[];
    contradictions: EvidenceCitation[];
    sources: Set<string>;
    claimText: string;
    firstStoryOrder: number;
    seqOrder: number;
  }

  let bucketSeq = 0;
  const buckets = new Map<string, RawEvidence>();
  const ensureBucket = (
    subj: CoreCardRecord | undefined,
    pred: string,
    obj: CoreCardRecord | undefined,
    claimText: string,
    storyOrder: number,
  ): RawEvidence => {
    const key = `${subj?.nuid ?? '_'}|${pred.toLowerCase()}|${obj?.nuid ?? '_'}`;
    let b = buckets.get(key);
    if (!b) {
      bucketSeq += 1;
      b = {
        key,
        subject: subj,
        object: obj,
        predicate: pred,
        supports: [],
        contradictions: [],
        sources: new Set<string>(),
        claimText,
        firstStoryOrder: storyOrder,
        seqOrder: bucketSeq,
      };
      buckets.set(key, b);
    } else if (storyOrder < b.firstStoryOrder) {
      b.firstStoryOrder = storyOrder;
    }
    return b;
  };

  const holdingPen: HoldingPenEntry[] = [];
  const comparisons: ComparisonNote[] = [];
  const discardedReasonsMap = new Map<string, number>();
  const addDiscarded = (reason: string, milli: number): void => {
    if (milli <= 0) return;
    discardedReasonsMap.set(reason, (discardedReasonsMap.get(reason) ?? 0) + milli);
  };

  // Step 1 (Rota): Mine candidate claims + negation contradictions from scoped links
  const explicitContradictLinks: CoreLinkRecord[] = [];
  for (const l of scopedLinks) {
    const src = visibleMap.get(l.sourceNuid);
    const tgt = visibleMap.get(l.targetNuid);
    if (!src || !tgt) continue;
    const relLow = l.relationshipType.trim().toLowerCase();
    if (/^(?:contradicts|refutes|disproves|alibi_for|ruled_out)$/.test(relLow)) {
      explicitContradictLinks.push(l);
      continue;
    }
    if (relLow === 'part_of' || relLow === 'contains' || relLow === 'mentions' || relLow === 'about') continue;
    const isClaimSupportRel = /^(?:supports|corroborates|claims|alleges|proposes|hypothesizes|evidence_for)$/.test(relLow);
    const srcMatches = sentenceMatchesQuery(src.title.toLowerCase(), queryFrame) || sentenceMatchesQuery(String(src.content ?? '').slice(0, 240).toLowerCase(), queryFrame);
    const tgtMatches = sentenceMatchesQuery(tgt.title.toLowerCase(), queryFrame) || sentenceMatchesQuery(String(tgt.content ?? '').slice(0, 240).toLowerCase(), queryFrame);
    if (predicateMatchesQuery(relLow, queryFrame) || (isClaimSupportRel && (srcMatches || tgtMatches))) {
      const claimTarget = isClaimSupportRel && tgtMatches ? tgt : src;
      const b = ensureBucket(
        src,
        relLow,
        tgt,
        `${src.title} ${relLow.replace(/_/g, ' ')} ${tgt.title} (${claimTarget.title})`,
        0,
      );
      const w = Math.max(200, Math.min(520, Math.round((l.weightMilli ?? 800) * 0.55)));
      b.supports.push({
        cardNuid: src.nuid,
        reason: `direct graph link "${src.title}" >>${relLow}>> "${tgt.title}"`,
        weightMilli: w,
        voiceKey: resolveCardVoiceKey(src),
        polarity: 'yes',
        mode: 'fact',
        storyOrder: 0,
      });
      b.sources.add(src.nuid);
      b.sources.add(tgt.nuid);
    }
  }

  // Mine prose sentences across scoped Passage & Entity cards (deterministic story order)
  for (let cardIdx = 0; cardIdx < scopedCards.length; cardIdx += 1) {
    const card = scopedCards[cardIdx];
    if (isGenericModuleBlurb(card)) continue;
    const text = String(card.content ?? '').trim();
    if (!text) continue;
    const voiceKey = resolveCardVoiceKey(card);
    const speakerName =
      (typeof options.speakerByCardNuid?.[card.nuid] === 'string' && options.speakerByCardNuid[card.nuid]!.trim()) ||
      (typeof card.fields?.speaker === 'string' && card.fields.speaker.trim()) ||
      (typeof card.fields?.narrator_name === 'string' && card.fields.narrator_name.trim()) ||
      null;
    const speakerCard = speakerName
      ? entityCards.find((ec) => ec.title.trim().toLowerCase() === speakerName.toLowerCase())
      : undefined;
    const explicitOrder = readExplicitStoryOrder(card);
    const cardOrderBase = (explicitOrder !== null ? explicitOrder : cardIdx) * 1000;
    const sents = segmentProseSentences(text).slice(0, 32);

    for (let sentIdx = 0; sentIdx < sents.length; sentIdx += 1) {
      const sent = sents[sentIdx];
      const storyOrder = cardOrderBase + sentIdx;
      const low = sent.toLowerCase();
      const matchedVerb = sentenceMatchesQuery(low, queryFrame);
      if (!matchedVerb) continue;

      const modeInfo = classifyClaimMode(sent);
      const polarityInfo = detectWholeWordPolarity(sent);
      const isNegated = polarityInfo.polarity === 'no' || EXPLICIT_REFUTATION_RE.test(low);

      // Keep "as if" / comparisons strictly as comparison notes — never collapse into rejection/contradiction!
      if (modeInfo.mode === 'comparison') {
        comparisons.push({
          cardNuid: card.nuid,
          storyOrder,
          sentence: sent.slice(0, 220),
          matchedVerb,
          mode: modeInfo.mode,
        });
        continue;
      }

      const mentioned = findMentionedEntities(sent);
      // Bind "I" to explicit narrator speaker card when present in scope
      if (speakerCard && FIRST_PERSON_I_RE.test(sent) && !mentioned.some((m) => m.card.nuid === speakerCard.nuid)) {
        mentioned.unshift({ card: speakerCard, pos: 0 });
      }

      // Holding pen: zero-referent sentences are NEVER dropped; they never lift a claim above 0.
      if (mentioned.length === 0) {
        holdingPen.push({
          cardNuid: card.nuid,
          storyOrder,
          sentence: sent.slice(0, 220),
          matchedVerb,
          polarity: isNegated ? 'no' : 'yes',
          mode: modeInfo.mode,
          voiceKey,
          reason: isNegated ? 'zero_referents_rule_out' : 'zero_referents_context',
        });
        continue;
      }

      // Non-fact modal statements (intention, expectation, hypothetical) never count as positive fact supports.
      if (modeInfo.mode !== 'fact') {
        holdingPen.push({
          cardNuid: card.nuid,
          storyOrder,
          sentence: sent.slice(0, 220),
          matchedVerb,
          polarity: isNegated ? 'no' : 'yes',
          mode: modeInfo.mode,
          voiceKey,
          reason: 'zero_referents_context',
        });
        continue;
      }

      const passiveMatch = PASSIVE_BY_RE.exec(low);
      let subj: CoreCardRecord | undefined;
      let obj: CoreCardRecord | undefined;

      if (mentioned.length >= 2) {
        if (passiveMatch) {
          // "<Target> was <verb>ed by <Agent>"
          obj = mentioned[0].card;
          subj = mentioned[1].card;
        } else {
          subj = mentioned[0].card;
          obj = mentioned[1].card;
        }
      } else {
        // Single entity mentioned with predicate; if target role expected (e.g. "died"), treat as object/affected
        if (queryFrame.seekingAgentRole) obj = mentioned[0].card;
        else subj = mentioned[0].card;
      }

      // Skip self-referential entity card echoes like card "Hatch" matching "hatch" inside its own blurb.
      if (subj && !obj && subj.nuid === card.nuid && (subj.title.trim().toLowerCase() === matchedVerb || stemWord(subj.title) === matchedVerb)) {
        continue;
      }

      const b = ensureBucket(subj, matchedVerb, obj, sent.slice(0, 220), storyOrder);
      b.sources.add(card.nuid);
      if (isNegated) {
        b.contradictions.push({
          cardNuid: card.nuid,
          reason: `negated statement in "${card.title}": "${sent.slice(0, 140)}"`,
          weightMilli: 360,
          voiceKey,
          polarity: 'no',
          mode: modeInfo.mode,
          storyOrder,
        });
      } else {
        const w = Math.max(
          80,
          Math.min(600, idfForSentence(sent, matchedVerb, Boolean(subj), Boolean(obj)) + codeEvidenceBoostMilli(card)),
        );
        b.supports.push({
          cardNuid: card.nuid,
          reason: `evidence in "${card.title}": "${sent.slice(0, 140)}"`,
          weightMilli: w,
          voiceKey,
          polarity: 'yes',
          mode: modeInfo.mode,
          storyOrder,
        });
      }
    }
  }

  // Fallback: if strict verb-stem matching yielded zero buckets, match explicit claim/evidence cards by query stem overlap
  if (
    buckets.size === 0 &&
    holdingPen.length === 0 &&
    comparisons.length === 0 &&
    queryFrame.predicateStems.length > 0
  ) {
    for (let cardIdx = 0; cardIdx < scopedCards.length; cardIdx += 1) {
      const card = scopedCards[cardIdx];
      if (isHubCard(card) || card.deleted || card.boundary?.state === 'sealed' || card.boundary?.state === 'isolated') continue;
      if (isGenericModuleBlurb(card)) continue;
      const hay = `${card.title} ${String(card.fields?.summary ?? '')} ${String(card.content ?? '').slice(0, 600)}`.toLowerCase();
      const matchedStem = sentenceMatchesQuery(hay, queryFrame);
      if (!matchedStem) continue;
      const modeInfo = classifyClaimMode(hay);
      if (modeInfo.mode === 'comparison') continue;
      // Avoid self-referential fallback hypotheses like "Hatch -> hatch" absorbing ledger share.
      const titleLow = card.title.trim().toLowerCase();
      if (titleLow === matchedStem || stemWord(card.title) === matchedStem) continue;
      const isNegated = detectWholeWordPolarity(hay).polarity === 'no' || EXPLICIT_REFUTATION_RE.test(hay);
      const b = ensureBucket(
        card,
        matchedStem,
        undefined,
        `${card.title}: ${String(card.fields?.summary ?? card.content ?? '').slice(0, 180)}`,
        cardIdx * 1000,
      );
      b.sources.add(card.nuid);
      const voiceKey = resolveCardVoiceKey(card);
      if (isNegated) {
        b.contradictions.push({
          cardNuid: card.nuid,
          reason: `negated claim card "${card.title}"`,
          weightMilli: 320,
          voiceKey,
          polarity: 'no',
          mode: modeInfo.mode,
          storyOrder: cardIdx * 1000,
        });
      } else {
        b.supports.push({
          cardNuid: card.nuid,
          reason: `query-term match "${matchedStem}" in "${card.title}"`,
          weightMilli: Math.max(80, Math.min(600, 300 + codeEvidenceBoostMilli(card))),
          voiceKey,
          polarity: 'yes',
          mode: modeInfo.mode,
          storyOrder: cardIdx * 1000,
        });
      }
    }
  }

  // Merge extraCandidates provided by scoped passive LM backboard (only if sourceCardNuid is visible)
  const titleToCard = new Map<string, CoreCardRecord>();
  for (const ec of entityCards) {
    titleToCard.set(ec.title.trim().toLowerCase(), ec);
  }
  for (let exIdx = 0; exIdx < (options.extraCandidates ?? []).length; exIdx += 1) {
    const ex = options.extraCandidates![exIdx];
    if (!visibleMap.has(ex.sourceCardNuid)) continue;
    const srcCard = visibleMap.get(ex.sourceCardNuid)!;
    const subj = ex.subjectTitle ? titleToCard.get(ex.subjectTitle.trim().toLowerCase()) : undefined;
    const obj = ex.objectTitle ? titleToCard.get(ex.objectTitle.trim().toLowerCase()) : undefined;
    if (!subj && !obj) continue;
    const b = ensureBucket(
      subj,
      ex.predicate || 'related_to',
      obj,
      ex.reason || `${ex.subjectTitle} ${ex.predicate} ${ex.objectTitle}`,
      scopedCards.length * 1000 + exIdx,
    );
    b.sources.add(ex.sourceCardNuid);
    const voiceKey = resolveCardVoiceKey(srcCard);
    if (ex.polarity === 'negative') {
      b.contradictions.push({
        cardNuid: ex.sourceCardNuid,
        reason: ex.reason || 'contradicted in source card',
        weightMilli: 340,
        voiceKey,
        polarity: 'no',
        mode: 'fact',
      });
    } else {
      b.supports.push({
        cardNuid: ex.sourceCardNuid,
        reason: ex.reason || 'extracted card claim',
        weightMilli: 360,
        voiceKey,
        polarity: 'yes',
        mode: 'fact',
      });
    }
  }

  // Step 2 (Skuld): 2-hop Huginn path corroboration inside isolated forkWorld
  const forkLinks = forkWorld.links;
  for (const b of buckets.values()) {
    if (!b.subject || !b.object) continue;
    for (const l of forkLinks) {
      if (l.sourceNuid === b.subject.nuid && l.targetNuid !== b.object.nuid) {
        const hop2 = forkLinks.find((l2) => l2.sourceNuid === l.targetNuid && l2.targetNuid === b.object!.nuid);
        if (hop2 && visibleMap.has(l.targetNuid)) {
          const mid = visibleMap.get(l.targetNuid)!;
          b.supports.push({
            cardNuid: mid.nuid,
            reason: `Huginn 2-hop path via "${mid.title}" (${l.relationshipType} -> ${hop2.relationshipType})`,
            weightMilli: 220,
          });
          b.sources.add(mid.nuid);
          break;
        }
      }
    }
  }

  // Step 3-6 (Sigrun, Brynhildr, Eir, Freya): Audit, guard boundaries, pivot once, rank
  const orderingChains = options.orderingChains ?? [];
  const ranked: HypothesisScorecard[] = [];
  const rejected: HypothesisScorecard[] = [];
  const globalGaps = new Set<string>();

  let seq = 0;
  for (const b of buckets.values()) {
    seq += 1;
    // Sigrun: attach explicit contradict/alibi links referencing subject or object
    for (const cl of explicitContradictLinks) {
      if (
        (b.subject && (cl.sourceNuid === b.subject.nuid || cl.targetNuid === b.subject.nuid)) ||
        (b.object && (cl.sourceNuid === b.object.nuid || cl.targetNuid === b.object.nuid))
      ) {
        const cCard = visibleMap.get(cl.sourceNuid);
        if (cCard) {
          b.contradictions.push({
            cardNuid: cCard.nuid,
            reason: `explicit ${cl.relationshipType} link from "${cCard.title}"`,
            weightMilli: 380,
          });
        }
      }
    }

    // Sigrun: ordering contradiction check if object is active in a later passage card after terminal event card
    if (b.object && b.supports.length > 0 && orderingChains.length > 0) {
      const evCard = b.supports[0].cardNuid;
      for (const ch of orderingChains) {
        const evPos = ch.cardNuids.indexOf(evCard);
        if (evPos >= 0 && evPos < ch.cardNuids.length - 1) {
          const laterNuid = ch.cardNuids[evPos + 1];
          const laterCard = visibleMap.get(laterNuid);
          if (laterCard && laterCard.content.toLowerCase().includes(b.object.title.toLowerCase())) {
            const firstPersonAct = /\bI\s+(?:walked|spoke|went|wrote|said|saw|ran)\b/i.test(laterCard.content);
            if (firstPersonAct && String(laterCard.content).toLowerCase().includes(b.object.title.toLowerCase())) {
              b.contradictions.push({
                cardNuid: laterNuid,
                reason: `ordering tension: "${laterCard.title}" follows "${visibleMap.get(evCard)?.title ?? evCard}"`,
                weightMilli: 240,
              });
            }
          }
        }
      }
    }

    // Deduplicate citations per cardNuid
    const dedup = (arr: EvidenceCitation[]) => {
      const seen = new Map<string, EvidenceCitation>();
      for (const it of arr) {
        const prev = seen.get(it.cardNuid);
        if (!prev || it.weightMilli > prev.weightMilli) seen.set(it.cardNuid, it);
      }
      return Array.from(seen.values());
    };
    const rawDedupSupports = dedup(b.supports);
    const contradictions = dedup(b.contradictions);

    // Correlated-sentence cap: repeated restatements by the same voice do not stack
    const supportsByVoice = new Map<string, EvidenceCitation[]>();
    for (const s of rawDedupSupports) {
      const vk = s.voiceKey ?? `card:${s.cardNuid}`;
      let list = supportsByVoice.get(vk);
      if (!list) {
        list = [];
        supportsByVoice.set(vk, list);
      }
      list.push(s);
    }
    let supports: EvidenceCitation[] = [];
    let correlatedCappedCount = 0;
    const sortedVoiceKeys = Array.from(supportsByVoice.keys()).sort(compareCodeUnit);
    for (const vk of sortedVoiceKeys) {
      const list = supportsByVoice.get(vk)!;
      list.sort(
        (a, c) =>
          c.weightMilli - a.weightMilli ||
          (a.storyOrder ?? 0) - (c.storyOrder ?? 0) ||
          compareCodeUnit(a.cardNuid, c.cardNuid),
      );
      const kept = list.slice(0, maxSupportPerVoice);
      const dropped = list.slice(maxSupportPerVoice);
      for (const k of kept) supports.push(k);
      for (const d of dropped) {
        correlatedCappedCount += 1;
        addDiscarded('correlated_same_voice_cap', d.weightMilli);
      }
    }

    // Brynhildr: enforce >= 1 visible non-sealed source card
    const visibleSources = Array.from(b.sources).filter((id) => {
      const c = visibleMap.get(id);
      return Boolean(c && !c.deleted && c.boundary?.state !== 'sealed' && c.boundary?.state !== 'isolated');
    });

    const openGaps: string[] = [];
    if (queryFrame.seekingAgentRole && !b.subject) {
      const g = `Agent/cause for "${b.object?.title ?? b.predicate}" is [TBD]`;
      openGaps.push(g);
      globalGaps.add(g);
    }

    // Eir: single holdover pivot if contested (contradictions alongside weaker transitive supports)
    let pivotsTaken = 0;
    const verdicts: ValkyrieDutyVerdict[] = [
      {
        valkyrie: 'rota',
        ok: supports.length > 0 || contradictions.length > 0,
        codes: [],
        reasons: [`mined ${supports.length} supporting & ${contradictions.length} contradicting citation(s)`],
        evidenceNuids: visibleSources,
      },
      {
        valkyrie: 'skuld',
        ok: supports.length > 0,
        codes: supports.length > 0 ? [] : ['no_positive_support'],
        reasons: [supports.length > 0 ? `${supports.length} grounded evidence path(s)` : 'only negated or speculative mentions found'],
      },
      {
        valkyrie: 'sigrun',
        ok: contradictions.length === 0,
        codes: contradictions.length > 0 ? ['contradiction_detected'] : [],
        reasons: [contradictions.length === 0 ? 'no negation or ordering contradictions' : `${contradictions.length} contradiction(s) flagged`],
      },
      {
        valkyrie: 'brynhildr',
        ok: visibleSources.length > 0,
        codes: visibleSources.length > 0 ? [] : ['missing_visible_provenance'],
        reasons: [visibleSources.length > 0 ? `${visibleSources.length} visible source card(s)` : 'lacks non-sealed card provenance'],
        evidenceNuids: visibleSources,
      },
    ];

    if (supports.length > 0 && contradictions.length > 0) {
      // Drop secondary 2-hop transitive guesses when direct contradiction exists (max 1 pivot)
      const directOnly = supports.filter((s) => !s.reason.startsWith('Huginn 2-hop'));
      if (directOnly.length < supports.length) {
        for (const s of supports) {
          if (s.reason.startsWith('Huginn 2-hop')) addDiscarded('pruned_transitive_contested', s.weightMilli);
        }
        supports = directOnly;
      }
      pivotsTaken = 1;
      verdicts.push({
        valkyrie: 'eir',
        ok: true,
        codes: ['pivoted_contested_evidence'],
        reasons: ['pruned weaker transitive support and kept direct contradiction for arbitration'],
      });
    }

    const sumSupport = supports.reduce((acc, s) => acc + s.weightMilli, 0);
    const sumContra = contradictions.reduce((acc, c) => acc + c.weightMilli, 0);
    // Pure integer saturating confidence curve (zero Math.exp float drift)
    const rawConf =
      supports.length === 0
        ? 0
        : Number((960n * BigInt(sumSupport)) / BigInt(sumSupport + 400)) - sumContra;
    const confidenceMilli = Math.max(0, Math.min(980, rawConf));
    const score = sumSupport - sumContra;

    const label = b.subject && b.object
      ? `${b.subject.title} -> ${b.predicate} -> ${b.object.title}`
      : b.object
        ? `[TBD Agent] -> ${b.predicate} -> ${b.object.title}`
        : `${b.subject?.title ?? '[TBD]'} -> ${b.predicate}`;

    const commitTier: HypothesisScorecard['commitTier'] =
      confidenceMilli >= assertedMilli && contradictions.length === 0
        ? 'asserted'
        : confidenceMilli >= provisionalMilli && contradictions.length === 0
          ? 'provisional'
          : 'staged_low_confidence';

    verdicts.push({
      valkyrie: 'freya',
      ok: supports.length > 0 && visibleSources.length > 0,
      codes: [commitTier],
      reasons: [`confidence=${confidenceMilli}/1000 (${commitTier})`],
    });

    const card: HypothesisScorecard = {
      hypothesis: {
        id: `hyp-${seq}`,
        label,
        ...(b.subject ? { subjectNuid: b.subject.nuid, subjectTitle: b.subject.title } : {}),
        predicate: b.predicate,
        ...(b.object ? { objectNuid: b.object.nuid, objectTitle: b.object.title } : {}),
        claimText: b.claimText,
        sourceCardNuids: visibleSources,
      },
      score,
      confidenceMilli,
      commitTier,
      supports,
      contradictions,
      openGaps,
      verdicts,
      pivotsTaken,
      firstStoryOrder: b.firstStoryOrder,
      ledgerAwardedMilli: 0,
      correlatedCappedCount,
    };

    if (supports.length === 0 || visibleSources.length === 0) {
      addDiscarded(
        supports.length === 0 ? 'rejected_no_positive_support' : 'rejected_missing_provenance',
        Math.max(0, sumContra),
      );
      rejected.push(card);
    } else {
      ranked.push(card);
    }
  }

  // Story-order ambiguity tie-break (zero alphabetical tie-break!)
  ranked.sort(
    (a, b) =>
      b.confidenceMilli - a.confidenceMilli ||
      b.score - a.score ||
      a.firstStoryOrder - b.firstStoryOrder ||
      compareCodeUnit(a.hypothesis.id, b.hypothesis.id),
  );
  rejected.sort(
    (a, b) =>
      b.contradictions.length - a.contradictions.length ||
      a.firstStoryOrder - b.firstStoryOrder,
  );

  // Conservation ledger: supportAwardedMilli + supportDiscardedMilli === 1000 ALWAYS in both modes
  const TOTAL_BUDGET_BIG = 1000n;
  const perHypothesisMilli: Array<{ hypothesisId: string; label: string; awardedMilli: number }> = [];
  let supportAwardedMilli = 0;

  if (ranked.length > 0) {
    const rawWeights = ranked.map((c) => BigInt(Math.max(0, c.score)));
    const totalRawWeight = rawWeights.reduce((acc, w) => acc + w, 0n);

    const recordedDiscardWeight = Array.from(discardedReasonsMap.values()).reduce(
      (acc, v) => acc + BigInt(Math.max(0, v)),
      0n,
    );
    const extraDiscardWeight =
      BigInt(
        holdingPen.length * 40 +
          comparisons.length * 20 +
          rejected.reduce((acc, r) => acc + Math.max(0, r.contradictions.length * 50), 0),
      ) + recordedDiscardWeight;
    const ledgerDenominator =
      scoringMode === 'conserved_slot_budget'
        ? totalRawWeight + extraDiscardWeight
        : totalRawWeight > 0n
          ? totalRawWeight + extraDiscardWeight
          : 0n;

    if (ledgerDenominator > 0n && totalRawWeight > 0n) {
      const floors = rawWeights.map((w) => (w * TOTAL_BUDGET_BIG) / ledgerDenominator);
      const rems = rawWeights.map((w, idx) => ({
        idx,
        rem: (w * TOTAL_BUDGET_BIG) % ledgerDenominator,
      }));
      const awardedSum = floors.reduce((acc, f) => acc + f, 0n);
      const targetAwarded = (totalRawWeight * TOTAL_BUDGET_BIG) / ledgerDenominator;
      let remainderToDistribute = targetAwarded - awardedSum;

      rems.sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
      for (let i = 0; i < rems.length && remainderToDistribute > 0n; i += 1) {
        floors[rems[i].idx] += 1n;
        remainderToDistribute -= 1n;
      }

      for (let i = 0; i < ranked.length; i += 1) {
        const awarded = Number(floors[i]);
        ranked[i].ledgerAwardedMilli = awarded;
        supportAwardedMilli += awarded;
        perHypothesisMilli.push({
          hypothesisId: ranked[i].hypothesis.id,
          label: ranked[i].hypothesis.label,
          awardedMilli: awarded,
        });
      }
    }
  }

  const supportDiscardedMilli = 1000 - supportAwardedMilli;
  let discardedReasons: Array<{ reason: string; discardedMilli: number }> = [];
  if (supportDiscardedMilli > 0) {
    if (discardedReasonsMap.size === 0) {
      discardedReasonsMap.set(
        ranked.length === 0 ? 'no_grounded_hypotheses' : 'unallocated_budget_residual',
        supportDiscardedMilli,
      );
    }
    const rawEntries = Array.from(discardedReasonsMap.entries())
      .filter(([, v]) => v > 0)
      .sort(([a], [b]) => compareCodeUnit(a, b));
    const totalRawDiscard = rawEntries.reduce((acc, [, v]) => acc + BigInt(v), 0n);
    const targetBig = BigInt(supportDiscardedMilli);
    if (totalRawDiscard > 0n) {
      const floors = rawEntries.map(([, v]) => (BigInt(v) * targetBig) / totalRawDiscard);
      const rems = rawEntries.map(([, v], idx) => ({
        idx,
        rem: (BigInt(v) * targetBig) % totalRawDiscard,
      }));
      let remToDist = targetBig - floors.reduce((acc, f) => acc + f, 0n);
      rems.sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
      for (let i = 0; i < rems.length && remToDist > 0n; i += 1) {
        floors[rems[i].idx] += 1n;
        remToDist -= 1n;
      }
      discardedReasons = rawEntries
        .map(([reason], idx) => ({ reason, discardedMilli: Number(floors[idx]) }))
        .filter((d) => d.discardedMilli > 0);
    }
  }

  const ledger: TournamentLedger = {
    scoringMode,
    totalBudgetMilli: 1000,
    supportAwardedMilli,
    supportDiscardedMilli,
    perHypothesisMilli,
    discardedReasons,
  };

  // Explicit story-order ambiguity reporting when top candidates tie
  let tiedTopLabels: string[] = [];
  let ambiguityReport: string | null = null;
  if (ranked.length >= 2) {
    const top = ranked[0];
    const tied = ranked.filter(
      (c) => c.confidenceMilli === top.confidenceMilli && c.score === top.score,
    );
    if (tied.length >= 2) {
      tiedTopLabels = tied.map((t) => t.hypothesis.label);
      ambiguityReport = `ambiguous between ${tiedTopLabels.join(' and ')}`;
    }
  }

  if (ranked.length === 0) {
    globalGaps.add(`No grounded claims in scoped cards matched "${options.goalText}".`);
  }

  // Export SFT / DPO refinery trajectories from winner vs rejected/lower-ranked
  const trainingTrajectories: TrainingTrajectoryRecord[] = [];
  if (ranked.length > 0) {
    const win = ranked[0];
    const prompt = `Goal: ${options.goalText}\nPredicates: ${queryFrame.targetPredicates.join(', ')}\nEmit verified card-cited conclusion without ignoring negation or missing evidence.`;
    const chosen = `${win.hypothesis.label} | conf=${win.confidenceMilli} (${win.commitTier}) | supports=[${win.supports.map((s) => s.cardNuid).join(',')}]`;
    trainingTrajectories.push({
      id: `sft-tourn-${win.hypothesis.id}`,
      format: 'sft',
      source: 'swarm',
      system: 'Odin Valkyrie Tournament: arbitrate evidence across Mimir cards with explicit provenance and [TBD] honesty.',
      prompt,
      chosen,
      metadata: {
        goalText: options.goalText,
        confidenceMilli: win.confidenceMilli,
        commitTier: win.commitTier,
        sourceCardNuids: win.hypothesis.sourceCardNuids,
        scoringMode,
        ...(ambiguityReport ? { ambiguityReport } : {}),
      },
    });
    for (const loser of rejected.slice(0, 3)) {
      trainingTrajectories.push({
        id: `dpo-tourn-${win.hypothesis.id}-vs-${loser.hypothesis.id}`,
        format: 'dpo',
        source: 'swarm',
        system: 'Odin Valkyrie Tournament: reject negated or unprovenanced hypotheses.',
        prompt,
        chosen,
        rejected: `${loser.hypothesis.label} | contradictions=[${loser.contradictions.map((c) => c.reason).join('; ')}]`,
        metadata: {
          chosenLabel: win.hypothesis.label,
          rejectedLabel: loser.hypothesis.label,
        },
      });
    }
  }

  const mainCanonHashAfter = computeTournamentWorldFingerprint();
  return {
    queryFrame,
    ranked,
    rejected,
    openGaps: Array.from(globalGaps),
    trainingTrajectories,
    mainCanonHashBefore,
    mainCanonHashAfter,
    scoringMode,
    nameBonusMilli,
    holdingPen,
    comparisons,
    ambiguityReport,
    tiedTopLabels,
    ledger,
  };
  } finally {
    forkWorld.cards.clear();
    forkWorld.links.length = 0;
  }
}
