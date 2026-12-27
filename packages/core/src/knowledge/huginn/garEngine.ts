// @target: /packages/core/src/knowledge/huginn/garEngine.ts [new file] | @lang: typescript | @theory: Guess-Crawl-Prune-Judge Hypothesis Retrieval over Huginn & Muninn
// @intent: Implement Odin's Phase 8 Real-Graph GAR loop over vault cards, typed axes, Yggdrasil/Encyclopedia similarity, BeliefLedger Tier-1 lookup, Tier-3 [GAR_ASK] whispers, Huginn secrecy, and cycle-free receipts.

import { fxSoftmaxMilli, softmaxBin } from '../../kernel/fixedMath';
import type { CoreCardRecord, CoreLinkRecord, CoreWorldState } from '../../persistence/store';
import type { BeliefLedger } from '../../cognition/factHistory';
import type { MetacognitiveRspEngine } from '../../cognition/metacognitiveRsp';
import type { ExtrapolationPredictionLedger } from '../../cognition/runeDescent';
import {
  CORTEX_BASE_EDGE_WEIGHT,
  CORTEX_DORM_SIM,
  CORTEX_SIM_MIN,
  computeSituationSimilarity,
  normalizeConceptPairKey,
  type CortexCaseRecord,
  type SituationContext,
  type SituationalCortex,
} from '../../cognition/situationalCortex';
import type { YggdrasilLexicalGraph } from '../../cognition/yggdrasilLexicalGraph';
import { lookupTag } from '../../tags/tagEncyclopedia';
import {
  buildEpistemicWorldIndex,
  evaluateEpistemicAccess,
  type EpistemicWorldIndex,
  type ObserverRole,
} from './chokePoint';

export const GAR_MAX_LAYERS = 3 as const;
export const GAR_TOP_K_PER_NODE = 3 as const;
export const GAR_RESIDUAL_MILLI = 300 as const;
export const GAR_SINK_LOGIT_MILLI = 100 as const;
export const GAR_CANDIDATES_K = 3 as const;
export const GAR_CRAWL_HOPS = 2 as const;
export const GAR_CRAWL_NODE_BUDGET = 40 as const;
export const GAR_DESK_MAX = 6 as const;
export const GAR_CONFLICT_SHARE = 250 as const;
export const GAR_ASK_MARGIN = 120 as const;
export const GAR_WEIGHT_CLUE = 350 as const;
export const GAR_WEIGHT_CASE = 300 as const;
export const GAR_WEIGHT_UNIFIED_CLUE = 350 as const;

export interface GarForwardOptions {
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly layers?: number;
  readonly topK?: number;
  readonly temperature?: number;
  readonly rsp?: MetacognitiveRspEngine;
  readonly outcomeNuids?: readonly string[];
  readonly outcomeKeys?: readonly string[];
  readonly lexicon?: YggdrasilLexicalGraph;
}

export interface GarForwardTraceHop {
  readonly fromIdx: number;
  readonly toIdx: number;
  readonly edgeKey: string;
  readonly logitMilli: number;
  readonly shareMilli: number;
  readonly contribMilli: number;
}

export interface GarRankedCandidate {
  readonly outcomeNuid: string;
  readonly outcomeKey: string;
  readonly title: string;
  readonly actMilli: number;
  readonly ruledOut: boolean;
  readonly receipt: string;
}

export interface GarForwardResult {
  readonly ctx: SituationContext;
  readonly isNovelOod: boolean;
  readonly activations: readonly number[];
  readonly ranked: readonly GarRankedCandidate[];
  readonly edgePathsByOutcome: Readonly<
    Record<string, ReadonlyArray<{ readonly edgeKey: string; readonly shareMilli: number; readonly logitMilli: number }>>
  >;
  readonly blockedBySecrecy: number;
  readonly actHash: string;
}

export interface GarCrawlResult {
  readonly visitedNuids: readonly string[];
  readonly clueSetsByOutcome: ReadonlyMap<string, ReadonlySet<string>>;
  readonly candidateCases: readonly CortexCaseRecord[];
  readonly blockedBySecrecy: number;
}

export interface GarPrunedDeskEntry {
  readonly caseKey: string;
  readonly truthOutcome: string;
  readonly simMilli: number;
  readonly clueOverlapMilli: number;
  readonly count: number;
  readonly notHereOutcomes: readonly string[];
}

export interface GarPrunedDeskResult {
  readonly desk: readonly GarPrunedDeskEntry[];
  readonly droppedCount: number;
  readonly asleepCount: number;
}

export interface GarPendingWhisperAsk {
  readonly id: string;
  readonly tag: string;
  readonly between: readonly [string, string];
  readonly situationSig: string;
  readonly expectedGainMilli: number;
  readonly message: string;
  readonly question: string;
}

export interface GarAskOutcome {
  readonly tag: string;
  readonly source: 'vault' | 'external' | 'unresolved_whisper';
  readonly answerMilli: number | null;
  readonly absent: boolean;
  readonly between: readonly [string, string];
  readonly expectedGainMilli: number;
}

export interface GarJudgedScore {
  readonly outcomeKey: string;
  readonly outcomeNuid: string;
  readonly title: string;
  readonly actMilli: number;
  readonly clueSupMilli: number;
  readonly caseSupMilli: number;
  readonly unifiedClueEvMilli: number;
  readonly totalScoreMilli: number;
  readonly ruledOut: boolean;
  readonly receipt: string;
}

export interface GarDecisionOptions {
  readonly predictionId?: string;
  readonly seeds: readonly string[];
  readonly clues?: Readonly<Record<string, number>>;
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly outcomeNuids?: readonly string[];
  readonly outcomeKeys?: readonly string[];
  readonly rsp?: MetacognitiveRspEngine;
  readonly lexicon?: YggdrasilLexicalGraph;
  readonly beliefLedger?: BeliefLedger;
  readonly predictionLedger?: ExtrapolationPredictionLedger;
  readonly temperature?: number;
  readonly resolveExternalClue?: (
    tag: string,
    context: { readonly ctx: SituationContext; readonly between: readonly [string, string] },
  ) => number | null | undefined;
}

export interface GarDecisionResult {
  readonly pick: string | null;
  readonly pickNuid: string | null;
  readonly pickTitle: string | null;
  readonly ranked: readonly GarJudgedScore[];
  readonly receipt: string;
  readonly desk: readonly GarPrunedDeskEntry[];
  readonly askOutcome: GarAskOutcome | null;
  readonly pendingWhisperAsk: GarPendingWhisperAsk | null;
  readonly isNovelOod: boolean;
  readonly ctx: SituationContext;
  readonly stats: {
    readonly visitedNodes: number;
    readonly deskSize: number;
    readonly droppedCases: number;
    readonly asleepCases: number;
    readonly blockedBySecrecy: number;
    readonly asksUsed: number;
  };
  readonly replayHash: string;
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function deterministicRank(seed: number, a: number, b: number): number {
  let h = (seed | 0) ^ Math.imul(a + 1, 0x9e3779b1);
  h = Math.imul(h ^ (b + 1), 0x45d9f3b);
  h ^= h >>> 16;
  return h >>> 0;
}

function normalizeKey(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function cardVisibleToObserver(
  world: CoreWorldState,
  card: CoreCardRecord,
  observer: string,
  role: ObserverRole,
  index?: EpistemicWorldIndex,
): boolean {
  if (!card || card.deleted) return false;
  return evaluateEpistemicAccess(
    world,
    card,
    {
      observer,
      role,
      actingForCreator: role === 'creator',
    },
    index,
  ).allowed;
}

function linkVisibleToObserver(link: CoreLinkRecord, isCreator: boolean): boolean {
  if (!link) return false;
  if (link.isSecret && !isCreator) return false;
  return true;
}

function extractCardFeatureTags(card: CoreCardRecord): Set<string> {
  const tags = new Set<string>();
  for (const t of card.tags ?? []) {
    const clean = normalizeKey(String(t).replace(/^#/, ''));
    if (clean && clean !== 'outcome' && clean !== 'action' && clean !== 'seed') tags.add(clean);
  }
  const fields = card.fields ?? {};
  for (const fk of Object.keys(fields)) {
    if (!Object.prototype.hasOwnProperty.call(fields, fk)) continue;
    if (fk === 'kind' || fk === 'status' || fk === 'source_doc') continue;
    const raw = fields[fk];
    if (typeof raw === 'string' && raw.trim() && !raw.trim().startsWith('[TBD')) {
      if (raw.includes('|')) {
        for (const p of raw.split('|')) {
          const clean = normalizeKey(p);
          if (clean) tags.add(clean);
        }
      } else if (fk === 'clues' || fk === 'tags') {
        for (const p of raw.split(',')) {
          const clean = normalizeKey(p);
          if (clean) tags.add(clean);
        }
      }
    }
  }
  return tags;
}

function isOutcomeCard(
  card: CoreCardRecord,
  explicitNuids?: Set<string>,
  explicitKeys?: Set<string>,
): boolean {
  if (explicitNuids && explicitNuids.size > 0) return explicitNuids.has(card.nuid);
  const titleKey = normalizeKey(card.title);
  if (explicitKeys && explicitKeys.size > 0) {
    return explicitKeys.has(titleKey) || explicitKeys.has(card.nuid.toLowerCase());
  }
  const kindField = String(card.fields?.kind ?? '').trim().toLowerCase();
  if (kindField === 'outcome' || kindField === 'fix' || kindField === 'response') return true;
  if ((card.tags ?? []).some((t) => {
    const low = String(t).toLowerCase().replace(/^#/, '');
    return low === 'outcome' || low === 'fix' || low === 'action';
  })) {
    return true;
  }
  return card.sig === 'ACT';
}

function computeTagJaccardMilli(setA: ReadonlySet<string>, setB: ReadonlySet<string>): number {
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  if (inter === 0) return 0;
  const union = setA.size + setB.size - inter;
  return union > 0 ? Math.floor((inter * 1000) / union) : 0;
}

/**
 * Builds cycle-free receipt string joining highest-contribution non-repeating hops
 * back to a pinned seed node.
 */
function buildCycleFreeReceipt(
  targetIdx: number,
  traceByLayer: ReadonlyArray<ReadonlyArray<{ readonly prev: number; readonly cands: readonly GarForwardTraceHop[] } | null>>,
  cards: readonly CoreCardRecord[],
  pinnedSet: ReadonlySet<number>,
): { readonly receipt: string; readonly pathEdges: Array<{ edgeKey: string; shareMilli: number; logitMilli: number }> } {
  const hops: string[] = [];
  const pathEdges: Array<{ edgeKey: string; shareMilli: number; logitMilli: number }> = [];
  const visited = new Set<number>([targetIdx]);
  let cur = targetIdx;

  for (let layer = traceByLayer.length - 1; layer >= 0; layer -= 1) {
    const row = traceByLayer[layer]?.[cur];
    if (!row || row.cands.length === 0) continue;
    const candidates = [...row.cands].sort((a, b) => b.contribMilli - a.contribMilli || a.toIdx - b.toIdx);
    const chosen = candidates.find((c) => c.contribMilli > 0 && !visited.has(c.toIdx));
    if (!chosen) continue;

    visited.add(chosen.toIdx);
    const srcKey = normalizeKey(String(cards[chosen.toIdx]?.title ?? chosen.toIdx));
    const dstKey = normalizeKey(String(cards[cur]?.title ?? cur));
    hops.unshift(`${srcKey}->${dstKey} (logit ${chosen.logitMilli}, share ${chosen.shareMilli})`);
    pathEdges.push({
      edgeKey: chosen.edgeKey,
      shareMilli: chosen.shareMilli,
      logitMilli: chosen.logitMilli,
    });
    cur = chosen.toIdx;
    if (pinnedSet.has(cur)) break;
  }
  return { receipt: hops.join(' ; '), pathEdges };
}

/** Stage 1 (Guess): Integer multi-layer spreading activation over visible vault + overlay sprouts. */
export function runCortexForwardPass(
  world: CoreWorldState,
  cortex: SituationalCortex,
  seeds: readonly string[],
  clues: Readonly<Record<string, number>> = {},
  options: GarForwardOptions = {},
): GarForwardResult {
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? (observer.startsWith('creator:') ? 'creator' : 'player');
  const isCreator = role === 'creator';
  const layers = clampInt(options.layers ?? GAR_MAX_LAYERS, 1, 5);
  const topK = clampInt(options.topK ?? GAR_TOP_K_PER_NODE, 1, 8);

  let temp = clampInt(options.temperature ?? 5, 1, 20);
  if (options.rsp) {
    const mod = options.rsp.computeModulation();
    if (mod.equilibriumStressMilli >= 700) temp = Math.max(1, temp - 1);
  }

  const ctx = cortex.makeContext(seeds, clues, isCreator ? 'PUBLIC' : observer);
  const novelty = cortex.assessContextNovelty(ctx, options.lexicon);
  const fitMap = cortex.getFitMapForContext(ctx, options.lexicon);

  const allCards = Array.from(world.cards.values()).filter((c) => c && !c.deleted);
  allCards.sort((a, b) => (a.nuid < b.nuid ? -1 : a.nuid > b.nuid ? 1 : 0));

  const idxByNuid = new Map<string, number>();
  const idxByTitle = new Map<string, number>();
  const visible: boolean[] = new Array(allCards.length);
  const cardTags: Set<string>[] = new Array(allCards.length);
  let blockedBySecrecy = 0;

  const epIdx = buildEpistemicWorldIndex(world);
  for (let i = 0; i < allCards.length; i += 1) {
    const c = allCards[i];
    idxByNuid.set(c.nuid, i);
    const tKey = normalizeKey(c.title);
    if (tKey && !idxByTitle.has(tKey)) idxByTitle.set(tKey, i);
    const vis = cardVisibleToObserver(world, c, observer, role, epIdx);
    visible[i] = vis;
    if (!vis) blockedBySecrecy += 1;
    cardTags[i] = extractCardFeatureTags(c);
  }

  // Adjacency: incoming edges into i so activation spreads along real directed links + overlay sprouts
  const adjIn: Array<Array<{ fromIdx: number; edgeId: string; baseWeightMilli: number; edgeKey: string }>> =
    allCards.map(() => []);

  for (const link of world.links) {
    if (!linkVisibleToObserver(link, isCreator)) {
      blockedBySecrecy += 1;
      continue;
    }
    const sIdx = idxByNuid.get(link.sourceNuid);
    const tIdx = idxByNuid.get(link.targetNuid);
    if (sIdx === undefined || tIdx === undefined || !visible[sIdx] || !visible[tIdx]) continue;
    const baseW = Number.isFinite(link.weightMilli) ? clampInt(Number(link.weightMilli), 100, 1000) : CORTEX_BASE_EDGE_WEIGHT;
    const eKey = normalizeConceptPairKey(allCards[sIdx].title, allCards[tIdx].title);
    if (cortex.isEdgeDormant(link.id) || cortex.isEdgeDormant(eKey)) continue;
    if (link.direction === 'reverse') {
      adjIn[sIdx].push({ fromIdx: tIdx, edgeId: link.id, baseWeightMilli: baseW, edgeKey: eKey });
    } else {
      adjIn[tIdx].push({ fromIdx: sIdx, edgeId: link.id, baseWeightMilli: baseW, edgeKey: eKey });
      if (link.isBidirectional || link.direction === 'bidirectional') {
        adjIn[sIdx].push({ fromIdx: tIdx, edgeId: `${link.id}:rev`, baseWeightMilli: baseW, edgeKey: eKey });
      }
    }
  }

  // Overlay-only Sprout shortcuts (never alter world.links!)
  for (const sp of cortex.getSprouts()) {
    const sIdx = idxByTitle.get(normalizeKey(sp.sourceConcept));
    const tIdx = idxByTitle.get(normalizeKey(sp.targetConcept));
    if (sIdx === undefined || tIdx === undefined || !visible[sIdx] || !visible[tIdx]) continue;
    const eKey = normalizeConceptPairKey(sp.sourceConcept, sp.targetConcept);
    adjIn[tIdx].push({ fromIdx: sIdx, edgeId: sp.id, baseWeightMilli: sp.weightMilli, edgeKey: eKey });
  }

  const clueSet = new Set<string>(Object.keys(ctx.clues));
  const pinnedSet = new Set<number>();
  let act = new Array<number>(allCards.length).fill(0);

  for (const s of ctx.seeds) {
    const hit = idxByTitle.get(s) ?? idxByNuid.get(s.toUpperCase());
    if (hit !== undefined && visible[hit]) {
      act[hit] = 1000;
      pinnedSet.add(hit);
    }
  }

  // When no seed matched (or seeds is empty), activate visible non-provisional cards so GAR can still pick.
  if (pinnedSet.size === 0) {
    const degCount = new Int32Array(allCards.length);
    for (let i = 0; i < allCards.length; i += 1) {
      degCount[i] = adjIn[i].length;
    }
    const candidates: Array<{ idx: number; clueHits: number; deg: number; assertedBonus: number }> = [];
    for (let i = 0; i < allCards.length; i += 1) {
      if (!visible[i]) continue;
      const c = allCards[i];
      if (!c || c.nuid === 'ODIN-RUNE-ROOT-FE-SYD') continue;
      const st = String(c.fields?.status ?? '').trim().toLowerCase();
      if (st === 'faded') continue;
      if (String(c.fields?.provisional_coined ?? '').trim().toLowerCase() === 'true' && st === 'provisional') {
        continue;
      }
      if (
        c.fields?.odin_container_kind === 'source_box' ||
        c.fields?.odin_container_kind === 'source_passage' ||
        Boolean(c.fields?.task_goal) ||
        Boolean(c.fields?.odin_task_goal)
      ) {
        continue;
      }
      let clueHits = 0;
      for (const ct of clueSet) {
        if (cardTags[i].has(ct)) clueHits += 1;
      }
      candidates.push({
        idx: i,
        clueHits,
        deg: degCount[i],
        assertedBonus: st === 'asserted' ? 3 : 0,
      });
    }
    candidates.sort(
      (a, b) =>
        b.clueHits - a.clueHits ||
        b.assertedBonus - a.assertedBonus ||
        b.deg - a.deg ||
        deterministicRank(cortex.seed, 0, a.idx) - deterministicRank(cortex.seed, 0, b.idx),
    );
    for (const cand of candidates.slice(0, 3)) {
      act[cand.idx] = cand.clueHits > 0 ? Math.min(950, 600 + cand.clueHits * 150) : 500;
    }
  }

  const traceByLayer: Array<Array<{ prev: number; cands: GarForwardTraceHop[] } | null>> = [];
  for (let layer = 1; layer <= layers; layer += 1) {
    const prev = act;
    const next = new Array<number>(allCards.length).fill(0);
    const layerTrace: Array<{ prev: number; cands: GarForwardTraceHop[] } | null> = new Array(allCards.length).fill(null);

    for (let i = 0; i < allCards.length; i += 1) {
      if (!visible[i]) continue;
      if (pinnedSet.has(i)) {
        next[i] = 1000;
        layerTrace[i] = { prev: 1000, cands: [] };
        continue;
      }

      const targetTagSet = cardTags[i];
      // Direct clue bonus on outcome node matching active situation clues
      let directClueHit = 0;
      for (const ct of clueSet) {
        if (targetTagSet.has(ct)) directClueHit += 1;
      }

      const rawCands: GarForwardTraceHop[] = [];
      for (const edge of adjIn[i]) {
        if (prev[edge.fromIdx] <= 0) continue;
        const cos = computeTagJaccardMilli(targetTagSet, cardTags[edge.fromIdx]);
        const effW = cortex.getEffectiveEdgeWeightMilli(
          allCards[edge.fromIdx].title,
          allCards[i].title,
          fitMap,
          edge.baseWeightMilli,
        );
        const clueBoost = directClueHit > 0 ? Math.min(350, directClueHit * 150) : 0;
        const logitMilli = clampInt(
          Math.floor((effW * (500 + Math.floor(cos / 2))) / 1000) + clueBoost,
          0,
          1000,
        );
        rawCands.push({
          fromIdx: i,
          toIdx: edge.fromIdx,
          edgeKey: edge.edgeKey,
          logitMilli,
          shareMilli: 0,
          contribMilli: 0,
        });
      }

      rawCands.sort(
        (a, b) =>
          b.logitMilli - a.logitMilli ||
          deterministicRank(cortex.seed, layer, a.toIdx) - deterministicRank(cortex.seed, layer, b.toIdx),
      );
      const kept = rawCands.slice(0, topK);

      if (kept.length === 0) {
        next[i] = prev[i];
        layerTrace[i] = { prev: prev[i], cands: [] };
        continue;
      }

      const bins = kept.map((c) => softmaxBin(c.logitMilli, temp));
      bins.push(softmaxBin(GAR_SINK_LOGIT_MILLI, temp)); // [TBD] sink competes fairly
      const soft = fxSoftmaxMilli(bins);

      let msgSum = 0;
      const finalCands: GarForwardTraceHop[] = [];
      for (let k = 0; k < kept.length; k += 1) {
        const c = kept[k];
        const share = soft.milli[k] ?? 0;
        const contrib = Math.floor((share * Math.floor((prev[c.toIdx] * c.logitMilli) / 1000)) / 1000);
        msgSum += contrib;
        finalCands.push({ ...c, shareMilli: share, contribMilli: contrib });
      }
      next[i] = clampInt(
        Math.floor((GAR_RESIDUAL_MILLI * prev[i] + (1000 - GAR_RESIDUAL_MILLI) * msgSum) / 1000),
        0,
        1000,
      );
      layerTrace[i] = { prev: prev[i], cands: finalCands };
    }

    act = next;
    traceByLayer.push(layerTrace);
  }

  const explicitNuidSet = options.outcomeNuids ? new Set(options.outcomeNuids) : undefined;
  const explicitKeySet = options.outcomeKeys ? new Set(options.outcomeKeys.map(normalizeKey)) : undefined;

  const ranked: GarRankedCandidate[] = [];
  const edgePathsByOutcome: Record<string, Array<{ edgeKey: string; shareMilli: number; logitMilli: number }>> =
    Object.create(null);

  for (let i = 0; i < allCards.length; i += 1) {
    if (!visible[i] || pinnedSet.has(i)) continue;
    const card = allCards[i];
    if (!isOutcomeCard(card, explicitNuidSet, explicitKeySet)) continue;
    const outKey = normalizeKey(card.title);
    const ruled = !novelty.isNovelOod && cortex.isRuledOut(ctx, outKey, options.lexicon);
    const built = buildCycleFreeReceipt(i, traceByLayer, allCards, pinnedSet);
    edgePathsByOutcome[outKey] = built.pathEdges;
    ranked.push({
      outcomeNuid: card.nuid,
      outcomeKey: outKey,
      title: card.title,
      actMilli: act[i],
      ruledOut: ruled,
      receipt: built.receipt,
    });
  }

  const tier = (r: GarRankedCandidate): number => (r.actMilli === 0 ? 2 : r.ruledOut ? 1 : 0);
  ranked.sort(
    (a, b) =>
      tier(a) - tier(b) ||
      b.actMilli - a.actMilli ||
      (a.outcomeKey < b.outcomeKey ? -1 : a.outcomeKey > b.outcomeKey ? 1 : 0),
  );

  return {
    ctx,
    isNovelOod: novelty.isNovelOod,
    activations: act,
    ranked,
    edgePathsByOutcome,
    blockedBySecrecy,
    actHash: fnv1aHex(act.join(',')),
  };
}

/** Stage 2 (Crawl): Huginn guess-steered BFS (<= 2 hops, <= 40 nodes, strict POV secrecy gate). */
export function crawlHypothesesWithHuginn(
  world: CoreWorldState,
  cortex: SituationalCortex,
  guesses: readonly GarRankedCandidate[],
  options: {
    readonly observer?: string;
    readonly role?: ObserverRole;
    readonly maxHops?: number;
    readonly maxNodes?: number;
  } = {},
): GarCrawlResult {
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? (observer.startsWith('creator:') ? 'creator' : 'player');
  const isCreator = role === 'creator';
  const maxHops = clampInt(options.maxHops ?? GAR_CRAWL_HOPS, 1, 4);
  const maxNodes = clampInt(options.maxNodes ?? GAR_CRAWL_NODE_BUDGET, 4, 80);

  const visited = new Set<string>();
  const visitedList: string[] = [];
  let blockedBySecrecy = 0;

  const adjByNuid = new Map<string, Array<{ link: CoreLinkRecord; neighborNuid: string }>>();
  for (const link of world.links) {
    const arrA = adjByNuid.get(link.sourceNuid) ?? [];
    arrA.push({ link, neighborNuid: link.targetNuid });
    adjByNuid.set(link.sourceNuid, arrA);

    const arrB = adjByNuid.get(link.targetNuid) ?? [];
    arrB.push({ link, neighborNuid: link.sourceNuid });
    adjByNuid.set(link.targetNuid, arrB);
  }

  const topGuesses = guesses.slice(0, GAR_CANDIDATES_K);
  const guessNuidSet = new Set<string>(topGuesses.map((g) => g.outcomeNuid));
  // Any non-guess card touching >= 2 candidate guesses is a shared seed/hub: inspect its tags,
  // but stop expanding through it so sibling hypotheses do not bleed clues into one another.
  const hubTouchCount = new Map<string, number>();
  for (const g of topGuesses) {
    const seenNb = new Set<string>();
    for (const { neighborNuid } of adjByNuid.get(g.outcomeNuid) ?? []) {
      if (guessNuidSet.has(neighborNuid) || seenNb.has(neighborNuid)) continue;
      seenNb.add(neighborNuid);
      hubTouchCount.set(neighborNuid, (hubTouchCount.get(neighborNuid) ?? 0) + 1);
    }
  }
  const sharedHubSet = new Set<string>();
  for (const [nid, cnt] of hubTouchCount.entries()) {
    if (cnt >= 2) sharedHubSet.add(nid);
  }

  const clueSetsByOutcome = new Map<string, Set<string>>();
  const recordGlobalVisit = (nuid: string): void => {
    if (visited.has(nuid) || visitedList.length >= maxNodes) return;
    visited.add(nuid);
    visitedList.push(nuid);
  };

  const epIdx = buildEpistemicWorldIndex(world);
  for (const g of topGuesses) {
    const clueBag = new Set<string>();
    clueSetsByOutcome.set(g.outcomeKey, clueBag);
    const rootCard = world.cards.get(g.outcomeNuid);
    if (!rootCard || !cardVisibleToObserver(world, rootCard, observer, role, epIdx)) {
      blockedBySecrecy += 1;
      continue;
    }
    recordGlobalVisit(g.outcomeNuid);
    for (const t of extractCardFeatureTags(rootCard)) clueBag.add(t);

    const localVisited = new Set<string>([g.outcomeNuid]);
    let frontier = [g.outcomeNuid];
    for (let hop = 1; hop <= maxHops && frontier.length > 0 && visitedList.length < maxNodes; hop += 1) {
      const nextFrontier: string[] = [];
      for (const curNuid of frontier) {
        const edges = adjByNuid.get(curNuid) ?? [];
        for (const { link, neighborNuid } of edges) {
          if (!linkVisibleToObserver(link, isCreator)) {
            blockedBySecrecy += 1;
            continue;
          }
          if (cortex.isEdgeDormant(link.id)) continue;
          if (guessNuidSet.has(neighborNuid) && neighborNuid !== g.outcomeNuid) continue;
          const nbCard = world.cards.get(neighborNuid);
          if (!nbCard || !cardVisibleToObserver(world, nbCard, observer, role, epIdx)) {
            blockedBySecrecy += 1;
            continue;
          }
          for (const t of extractCardFeatureTags(nbCard)) clueBag.add(t);
          if (!localVisited.has(neighborNuid)) {
            localVisited.add(neighborNuid);
            recordGlobalVisit(neighborNuid);
            if (!sharedHubSet.has(neighborNuid)) {
              nextFrontier.push(neighborNuid);
            }
          }
        }
      }
      frontier = nextFrontier;
    }
  }

  const candidateCases = cortex.getCases().filter((c) => {
    const truthMatch = guesses.some((g) => g.outcomeKey === c.truthOutcome);
    const notHereMatch = c.notHereOutcomes.some((nh) => guesses.some((g) => g.outcomeKey === nh));
    return truthMatch || notHereMatch;
  });

  return {
    visitedNuids: visitedList,
    clueSetsByOutcome,
    candidateCases,
    blockedBySecrecy,
  };
}

/** Stage 3 (Prune): Muninn cuts crawled cases down to `<= 6` desk slots using similarity & OOD rules. */
export function pruneGarDeskWithMuninn(
  cortex: SituationalCortex,
  candidateCases: readonly CortexCaseRecord[],
  ctx: SituationContext,
  options: { readonly lexicon?: YggdrasilLexicalGraph; readonly deskMax?: number; readonly isNovelOod?: boolean } = {},
): GarPrunedDeskResult {
  const deskMax = clampInt(options.deskMax ?? GAR_DESK_MAX, 1, 16);
  const scored: Array<GarPrunedDeskEntry & { readonly weight: number }> = [];
  let droppedCount = 0;
  let asleepCount = 0;

  const caseContexts = cortex.exportSnapshot().contexts;
  for (const c of candidateCases) {
    const otherCtx = Object.prototype.hasOwnProperty.call(caseContexts, c.ctxSig)
      ? caseContexts[c.ctxSig]
      : undefined;
    if (!otherCtx) {
      droppedCount += 1;
      continue;
    }
    const sim = computeSituationSimilarity(ctx, otherCtx, {
      relLookup: (t) => cortex.getClueRelevanceMilli(t),
      lexicon: options.lexicon,
    });
    if (options.isNovelOod && sim.clueOverlapMilli === 0) {
      droppedCount += 1;
      continue;
    }
    if (sim.totalSimMilli < CORTEX_SIM_MIN) {
      droppedCount += 1;
      continue;
    }
    if (c.notHereOutcomes.length > 0 && sim.totalSimMilli < CORTEX_DORM_SIM) {
      asleepCount += 1;
    }
    scored.push({
      caseKey: c.key,
      truthOutcome: c.truthOutcome,
      simMilli: sim.totalSimMilli,
      clueOverlapMilli: sim.clueOverlapMilli,
      count: c.count,
      notHereOutcomes: options.isNovelOod ? [] : c.notHereOutcomes,
      weight: sim.totalSimMilli * Math.min(c.count, 3),
    });
  }

  scored.sort(
    (a, b) =>
      b.weight - a.weight ||
      (a.caseKey < b.caseKey ? -1 : a.caseKey > b.caseKey ? 1 : 0),
  );

  return {
    desk: scored.slice(0, deskMax).map(({ weight: _w, ...rest }) => rest),
    droppedCount: droppedCount + Math.max(0, scored.length - deskMax),
    asleepCount,
  };
}

/**
 * Tier-1 Vault / BeliefLedger clue resolver before interrupting users with a Whisper.
 * Strictly obeys Huginn secrecy: non-creators never inspect sealed or author-only cards.
 */
function lookupClueInVaultOrLedger(
  world: CoreWorldState,
  clueTag: string,
  observer: string,
  role: ObserverRole,
  beliefLedger?: BeliefLedger,
): number | null {
  const cleanTag = normalizeKey(clueTag);
  const epIdx = buildEpistemicWorldIndex(world);
  const cards = Array.from(world.cards.values()).sort((a, b) => (a.nuid < b.nuid ? -1 : 1));
  for (const card of cards) {
    if (!cardVisibleToObserver(world, card, observer, role, epIdx)) continue;
    if (beliefLedger) {
      const belief = beliefLedger.getBelief(card.nuid, cleanTag);
      if (belief && belief.observations.length > 0 && belief.kind !== 'tbd') {
        const obsVal = belief.value;
        if (obsVal === true || String(obsVal).toLowerCase() === 'true') return 900;
        if (obsVal === false || String(obsVal).toLowerCase() === 'false') return 0;
        const num = Number(obsVal);
        if (Number.isFinite(num) && num > 0) return clampInt(num, 1, 1000);
      }
    }
    const fields = card.fields ?? {};
    if (Object.prototype.hasOwnProperty.call(fields, cleanTag)) {
      const raw = fields[cleanTag];
      if (raw === true || String(raw).toLowerCase() === 'true') return 900;
      if (raw === false || String(raw).toLowerCase() === 'false') return 0;
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) return clampInt(num, 1, 1000);
    }
  }
  return null;
}

/** Runs the full 5-stage Real-Graph GAR cycle: Guess -> Crawl -> Ask Ladder -> Prune -> Judge. */
export function runRealGraphGarDecision(
  world: CoreWorldState,
  cortex: SituationalCortex,
  options: GarDecisionOptions,
): GarDecisionResult {
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? (observer.startsWith('creator:') ? 'creator' : 'player');
  const activeClues: Record<string, number> = Object.create(null);
  for (const k of Object.keys(options.clues ?? {})) {
    if (Object.prototype.hasOwnProperty.call(options.clues, k)) {
      activeClues[normalizeKey(k)] = clampInt(options.clues![k], 0, 1000);
    }
  }

  let forward = runCortexForwardPass(world, cortex, options.seeds, activeClues, {
    observer,
    role,
    rsp: options.rsp,
    outcomeNuids: options.outcomeNuids,
    outcomeKeys: options.outcomeKeys,
    lexicon: options.lexicon,
    temperature: options.temperature,
  });

  const live = forward.ranked.filter((r) => r.actMilli > 0).slice(0, GAR_CANDIDATES_K);
  if (live.length === 0) {
    const emptyReplay = fnv1aHex(`${forward.ctx.sig}:none:${forward.actHash}`);
    return {
      pick: null,
      pickNuid: null,
      pickTitle: null,
      ranked: [],
      receipt: '',
      desk: [],
      askOutcome: null,
      pendingWhisperAsk: null,
      isNovelOod: forward.isNovelOod,
      ctx: forward.ctx,
      stats: {
        visitedNodes: 0,
        deskSize: 0,
        droppedCases: 0,
        asleepCases: 0,
        blockedBySecrecy: forward.blockedBySecrecy,
        asksUsed: 0,
      },
      replayHash: emptyReplay,
    };
  }

  const crawl = crawlHypothesesWithHuginn(world, cortex, live, { observer, role });
  let pruned = pruneGarDeskWithMuninn(cortex, crawl.candidateCases, forward.ctx, {
    lexicon: options.lexicon,
    isNovelOod: forward.isNovelOod,
  });

  const scoreAll = (
    cands: readonly GarRankedCandidate[],
    desk: readonly GarPrunedDeskEntry[],
    presentSet: ReadonlySet<string>,
    absentSet: ReadonlySet<string>,
    ctxSig: string,
    isNovelOod: boolean,
  ): GarJudgedScore[] => {
    const scores: GarJudgedScore[] = [];
    let deskTotalW = 0;
    for (const d of desk) deskTotalW += d.simMilli * Math.min(d.count, 3);

    for (const c of cands) {
      const cClues = crawl.clueSetsByOutcome.get(c.outcomeKey) ?? new Set<string>();
      let presentWeight = 0;
      let absentPenalty = 0;

      for (const ct of presentSet) {
        if (cClues.has(ct)) {
          presentWeight += cortex.getClueRelevanceMilli(ct);
        } else if (options.lexicon) {
          // Semantic Yggdrasil / Encyclopedia check when clue tag wasn't exact
          const defA = lookupTag(ct);
          for (const targetClue of cClues) {
            const defB = lookupTag(targetClue);
            if (defA && defB && defA.section === defB.section) {
              presentWeight += Math.floor(cortex.getClueRelevanceMilli(targetClue) / 2);
              break;
            }
          }
        }
      }
      for (const ab of absentSet) {
        if (cClues.has(ab)) {
          absentPenalty += Math.floor(cortex.getClueRelevanceMilli(ab) / 2);
        }
      }
      const maxClueScale = Math.max(1000, Math.max(1, presentSet.size) * 700);
      const clueSupMilli = clampInt(
        Math.floor(((presentWeight - absentPenalty) * 1000) / maxClueScale),
        0,
        1000,
      );

      let caseHitW = 0;
      for (const d of desk) {
        if (d.truthOutcome === c.outcomeKey) {
          caseHitW += d.simMilli * Math.min(d.count, 3);
        }
      }
      const rawCaseSup = deskTotalW > 0 ? Math.floor((caseHitW * 1000) / deskTotalW) : 0;
      // OOD novelty guard: damp stale seed-only case priors when zero clues overlapped!
      const caseSupMilli = isNovelOod ? Math.floor(rawCaseSup / 5) : rawCaseSup;

      // Unified clue evidence across BOTH up-front visible clues AND resolved asks!
      let unifiedSum = 0;
      let unifiedCount = 0;
      for (const pt of presentSet) {
        const s = cortex.getUnifiedClueSupportMilli(ctxSig, pt, c.outcomeKey, true);
        if (s > 0) {
          unifiedSum += s;
          unifiedCount += 1;
        }
      }
      for (const ab of absentSet) {
        const s = cortex.getUnifiedClueSupportMilli(ctxSig, ab, c.outcomeKey, false);
        if (s > 0) {
          unifiedSum += s;
          unifiedCount += 1;
        }
      }
      const unifiedClueEvMilli = unifiedCount > 0 ? Math.floor(unifiedSum / unifiedCount) : 0;

      const totalScoreMilli =
        c.actMilli +
        Math.floor((GAR_WEIGHT_CLUE * clueSupMilli) / 1000) +
        Math.floor((GAR_WEIGHT_CASE * caseSupMilli) / 1000) +
        Math.floor((GAR_WEIGHT_UNIFIED_CLUE * unifiedClueEvMilli) / 1000);

      scores.push({
        outcomeKey: c.outcomeKey,
        outcomeNuid: c.outcomeNuid,
        title: c.title,
        actMilli: c.actMilli,
        clueSupMilli,
        caseSupMilli,
        unifiedClueEvMilli,
        totalScoreMilli,
        ruledOut: c.ruledOut,
        receipt: c.receipt,
      });
    }
    scores.sort(
      (a, b) =>
        b.totalScoreMilli - a.totalScoreMilli ||
        b.clueSupMilli - a.clueSupMilli ||
        (a.outcomeKey < b.outcomeKey ? -1 : a.outcomeKey > b.outcomeKey ? 1 : 0),
    );
    return scores;
  };

  const presentSet = new Set<string>(Object.keys(activeClues).filter((k) => activeClues[k] > 0));
  const absentSet = new Set<string>();
  let judged = scoreAll(live, pruned.desk, presentSet, absentSet, forward.ctx.sig, forward.isNovelOod);

  let askOutcome: GarAskOutcome | null = null;
  let pendingWhisperAsk: GarPendingWhisperAsk | null = null;

  if (judged.length >= 2) {
    let deskTotalW = 0;
    for (const d of pruned.desk) deskTotalW += d.simMilli * Math.min(d.count, 3);
    const shareOf = (k: string): number => {
      if (deskTotalW <= 0) return 0;
      let hit = 0;
      for (const d of pruned.desk) if (d.truthOutcome === k) hit += d.simMilli * Math.min(d.count, 3);
      return Math.floor((hit * 1000) / deskTotalW);
    };
    const conflicted = judged.filter((j) => shareOf(j.outcomeKey) >= GAR_CONFLICT_SHARE).slice(0, 2);
    const tightMargin = judged[0].totalScoreMilli - judged[1].totalScoreMilli < GAR_ASK_MARGIN;

    if (conflicted.length >= 2 || tightMargin) {
      const candA = conflicted.length >= 2 ? conflicted[0].outcomeKey : judged[0].outcomeKey;
      const candB = conflicted.length >= 2 ? conflicted[1].outcomeKey : judged[1].outcomeKey;
      const setA = crawl.clueSetsByOutcome.get(candA) ?? new Set<string>();
      const setB = crawl.clueSetsByOutcome.get(candB) ?? new Set<string>();
      const diffTags = Array.from(new Set([...setA, ...setB]))
        .filter((t) => setA.has(t) !== setB.has(t) && !presentSet.has(t) && !absentSet.has(t))
        .sort();

      let bestTag: string | null = null;
      let bestGain = -1;
      for (const tag of diffTags) {
        const rel = cortex.getClueRelevanceMilli(tag);
        const ev = cortex.getClueEvidenceStats(forward.ctx.sig, tag);
        const n = ev?.n ?? 0;
        const exploreBonus = Math.floor(500 / (n + 1));
        const encBonus = lookupTag(tag) ? 100 : 0;
        const gain = Math.floor((rel * (exploreBonus + 250 + encBonus)) / 1000);
        if (gain > bestGain || (gain === bestGain && bestTag !== null && tag < bestTag)) {
          bestGain = gain;
          bestTag = tag;
        }
      }

      if (bestTag) {
        const tier1Val = lookupClueInVaultOrLedger(
          world,
          bestTag,
          observer,
          role,
          options.beliefLedger,
        );
        if (tier1Val !== null) {
          askOutcome = {
            tag: bestTag,
            source: 'vault',
            answerMilli: tier1Val,
            absent: tier1Val <= 0,
            between: [candA, candB],
            expectedGainMilli: bestGain,
          };
          if (tier1Val > 0) {
            activeClues[bestTag] = tier1Val;
            presentSet.add(bestTag);
          } else {
            absentSet.add(bestTag);
          }
        } else if (options.resolveExternalClue) {
          const extVal = options.resolveExternalClue(bestTag, {
            ctx: forward.ctx,
            between: [candA, candB],
          });
          if (extVal !== null && extVal !== undefined) {
            const clamped = clampInt(extVal, 0, 1000);
            askOutcome = {
              tag: bestTag,
              source: 'external',
              answerMilli: clamped,
              absent: clamped <= 0,
              between: [candA, candB],
              expectedGainMilli: bestGain,
            };
            if (clamped > 0) {
              activeClues[bestTag] = clamped;
              presentSet.add(bestTag);
            } else {
              absentSet.add(bestTag);
            }
          }
        }

        if (!askOutcome && bestGain >= 150) {
          const question = `To choose between "${candA}" and "${candB}", is "${bestTag}" present or [TBD]?`;
          pendingWhisperAsk = {
            id: `whisper:gar:${fnv1aHex(`${forward.ctx.sig}:${bestTag}:${candA}:${candB}`)}`,
            tag: bestTag,
            between: [candA, candB],
            situationSig: forward.ctx.sig,
            expectedGainMilli: bestGain,
            question,
            message: `[GAR_ASK] tag="${bestTag}" | between="${candA},${candB}" | sig="${forward.ctx.sig}" | gain="${bestGain}" | question="${question}"`,
          };
          askOutcome = {
            tag: bestTag,
            source: 'unresolved_whisper',
            answerMilli: null,
            absent: false,
            between: [candA, candB],
            expectedGainMilli: bestGain,
          };
        } else if (askOutcome && (presentSet.has(bestTag) || absentSet.has(bestTag))) {
          forward = runCortexForwardPass(world, cortex, options.seeds, activeClues, {
            observer,
            role,
            rsp: options.rsp,
            outcomeNuids: options.outcomeNuids,
            outcomeKeys: options.outcomeKeys,
            lexicon: options.lexicon,
            temperature: options.temperature,
          });
          const refreshedLive = forward.ranked.filter((r) => r.actMilli > 0).slice(0, GAR_CANDIDATES_K);
          pruned = pruneGarDeskWithMuninn(cortex, crawl.candidateCases, forward.ctx, {
            lexicon: options.lexicon,
            isNovelOod: forward.isNovelOod,
          });
          judged = scoreAll(
            refreshedLive,
            pruned.desk,
            presentSet,
            absentSet,
            forward.ctx.sig,
            forward.isNovelOod,
          );
        }
      }
    }
  }

  const winner = judged[0] ?? null;
  if (winner && options.predictionLedger) {
    const seedLabel = String(options.seeds[0] ?? forward.ctx.sig ?? 'gar').trim() || 'gar';
    const garPredId = options.predictionId
      ? `pred:gar:${String(options.predictionId).trim()}`
      : `pred:gar:${forward.ctx.sig}:${winner.outcomeKey}`;
    options.predictionLedger.recordPrediction({
      id: garPredId,
      kind: 'gar_choice',
      source: 'gar',
      subject: seedLabel,
      expectedPredicate: 'gar_pick',
      expectedObject: winner.outcomeKey,
      justifyingMentionIds: [winner.outcomeNuid ?? winner.outcomeKey].filter(Boolean),
      confidenceMilli: clampInt(winner.totalScoreMilli || winner.actMilli || 600, 50, 950),
      createdTick: world.tick,
    });
  }
  if (options.predictionId) {
    cortex.recordPrediction({
      id: options.predictionId,
      ctx: forward.ctx,
      ranked: judged.map((j) => ({ outcomeKey: j.outcomeKey, actMilli: j.actMilli })),
      edgePathsByOutcome: forward.edgePathsByOutcome,
      ...(askOutcome && askOutcome.answerMilli !== null
        ? {
            askInfo: {
              clueTag: askOutcome.tag,
              answerMilli: askOutcome.answerMilli,
              absent: askOutcome.absent,
            },
          }
        : {}),
    });
  }

  const blockedTotal = forward.blockedBySecrecy + crawl.blockedBySecrecy;
  const replayHash = fnv1aHex(
    `${forward.ctx.sig}|${winner?.outcomeKey ?? 'none'}|${winner?.totalScoreMilli ?? 0}|${crawl.visitedNuids.join(',')}|${askOutcome?.tag ?? 'noask'}:${askOutcome?.answerMilli ?? 'tbd'}`,
  );

  return {
    pick: winner?.outcomeKey ?? null,
    pickNuid: winner?.outcomeNuid ?? null,
    pickTitle: winner?.title ?? null,
    ranked: judged,
    receipt: winner?.receipt ?? '',
    desk: pruned.desk,
    askOutcome,
    pendingWhisperAsk,
    isNovelOod: forward.isNovelOod,
    ctx: forward.ctx,
    stats: {
      visitedNodes: crawl.visitedNuids.length,
      deskSize: pruned.desk.length,
      droppedCases: pruned.droppedCount,
      asleepCases: pruned.asleepCount,
      blockedBySecrecy: blockedTotal,
      asksUsed: askOutcome ? 1 : 0,
    },
    replayHash,
  };
}
