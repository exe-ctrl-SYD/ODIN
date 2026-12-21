// @target: /packages/core/src/cognition/relevance/hybridScorer.ts [new file] | @lang: typescript | @theory: BM25 Lexical Retrieval & Multi-Framework Relevance Fusion
// @intent: Opt-in pure integer-milli hybrid relevance scorer uniting BM25 front-door filtering, CMI residual information, NCD structural analogy/novelty, and optional Pearl ACE causal leverage with explicit [TBD] preservation.

import { TBD_SENTINEL, compareCodeUnit, floorDivBig, isTbdSentinel } from '../../kernel/fixedMath';
import { fxLog2Micro } from '../../sim/planetary/equilibrium';
import { scoreCardResidualInfoMilli, tokenizeRelevanceTerms } from './cmi';
import { type NcdOptions, computeNcdMilli } from './ncd';

const MICRO = 1_000_000n;

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

function isTbdQuery(queryText: string): boolean {
  const trimmed = queryText.trim();
  return trimmed.length === 0 || trimmed === '[TBD]' || trimmed.startsWith('[TBD:');
}

export interface RelevanceCandidate {
  readonly id: string;
  readonly text: string;
  readonly boundary?: { readonly state?: string } | null;
  /** Optional pre-computed Pearl `|ACE|` or signed `ACE` in milli (omit or pass `TBD_SENTINEL` when unknown). */
  readonly aceMilli?: number;
}

export interface Bm25FrontDoorOptions {
  readonly k1Milli?: number;
  readonly bMilli?: number;
  readonly observerRole?: string;
}

export interface Bm25CandidateScore<T extends RelevanceCandidate> {
  readonly candidate: T;
  readonly rawScoreMilli: number;
  readonly scoreMilli: number;
  readonly matchedTerms: readonly string[];
}

export interface Bm25FrontDoorResult<T extends RelevanceCandidate> {
  readonly ranked: Array<Bm25CandidateScore<T>>;
  readonly sealedSkippedCount: number;
  readonly visibleCount: number;
}

/**
 * Pure integer BM25 front-door pre-filter.
 * Enforces Heimdall sealed-boundary filtering BEFORE computing DF/IDF/avgDL so sealed
 * cards produce zero statistical side-channels.
 */
export function scoreBm25FrontDoorMilli<T extends RelevanceCandidate>(
  candidates: readonly T[],
  queryText: string,
  options: Bm25FrontDoorOptions = {},
): Bm25FrontDoorResult<T> {
  const isCreator = options.observerRole === 'creator';
  const k1Milli = Math.max(0, Math.trunc(options.k1Milli ?? 1200));
  const bMilli = Math.max(0, Math.min(1000, Math.trunc(options.bMilli ?? 750)));

  const visible: T[] = [];
  let sealedSkippedCount = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    if (!isCreator && c.boundary?.state === 'sealed') {
      sealedSkippedCount += 1;
      continue;
    }
    visible.push(c);
  }

  const queryTerms = [...new Set(tokenizeRelevanceTerms(queryText))].sort(compareCodeUnit);
  if (visible.length === 0 || queryTerms.length === 0 || isTbdQuery(queryText)) {
    return {
      ranked: visible
        .map((c) => ({ candidate: c, rawScoreMilli: 0, scoreMilli: 0, matchedTerms: [] }))
        .sort((a, b) => compareCodeUnit(a.candidate.id, b.candidate.id)),
      sealedSkippedCount,
      visibleCount: visible.length,
    };
  }

  const docTermFreqs: Array<Map<string, number>> = [];
  const docLengths: number[] = [];
  const docFreq = new Map<string, number>();
  let totalDocLen = 0;

  for (let i = 0; i < visible.length; i += 1) {
    const tokens = tokenizeRelevanceTerms(visible[i].text);
    const tf = new Map<string, number>();
    for (let j = 0; j < tokens.length; j += 1) {
      const tok = tokens[j];
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    docTermFreqs.push(tf);
    docLengths.push(tokens.length);
    totalDocLen += tokens.length;

    for (let q = 0; q < queryTerms.length; q += 1) {
      const qt = queryTerms[q];
      if (tf.has(qt)) {
        docFreq.set(qt, (docFreq.get(qt) ?? 0) + 1);
      }
    }
  }

  const nDocs = visible.length;
  const avgDlMilli = Math.max(1, Math.floor((totalDocLen * 1000) / nDocs));

  // Pure BigInt IDF: log2(1 + (N - df + 0.5) / (df + 0.5)) scaled to milli
  const idfMilli = new Map<string, number>();
  for (let q = 0; q < queryTerms.length; q += 1) {
    const qt = queryTerms[q];
    const df = docFreq.get(qt) ?? 0;
    const numMicro = BigInt((nDocs - df) * 2 + 1) * MICRO;
    const denBig = BigInt(df * 2 + 1);
    const ratioMicro = MICRO + floorDivBig(numMicro, denBig);
    const logMicro = fxLog2Micro(ratioMicro > 0n ? ratioMicro : MICRO);
    idfMilli.set(qt, Math.max(0, Number(floorDivBig(logMicro, 1000n))));
  }

  const rawEntries: Array<{
    candidate: T;
    rawScoreMilli: number;
    matchedTerms: string[];
  }> = [];
  let maxRaw = 0;

  for (let i = 0; i < visible.length; i += 1) {
    const tfMap = docTermFreqs[i];
    const dlMilli = docLengths[i] * 1000;
    const lengthNormMilli =
      1000 - bMilli + Math.floor((bMilli * dlMilli) / avgDlMilli);
    const kTermMilli = Math.floor((k1Milli * lengthNormMilli) / 1000);

    let sumScore = 0;
    const matchedTerms: string[] = [];

    for (let q = 0; q < queryTerms.length; q += 1) {
      const qt = queryTerms[q];
      const tf = tfMap.get(qt) ?? 0;
      if (tf === 0) continue;
      matchedTerms.push(qt);

      const tfMilli = tf * 1000;
      const denom = tfMilli + kTermMilli;
      if (denom <= 0) continue;
      const tfSatMilli = Math.floor((tfMilli * (k1Milli + 1000)) / denom);
      const idf = idfMilli.get(qt) ?? 0;
      sumScore += Math.floor((idf * tfSatMilli) / 1000);
    }

    if (sumScore > maxRaw) maxRaw = sumScore;
    rawEntries.push({ candidate: visible[i], rawScoreMilli: sumScore, matchedTerms });
  }

  const ranked: Array<Bm25CandidateScore<T>> = rawEntries.map((entry) => ({
    candidate: entry.candidate,
    rawScoreMilli: entry.rawScoreMilli,
    scoreMilli:
      maxRaw === 0 ? 0 : clampMilli(Math.floor((entry.rawScoreMilli * 1000) / maxRaw)),
    matchedTerms: entry.matchedTerms,
  }));

  ranked.sort((a, b) => {
    if (b.rawScoreMilli !== a.rawScoreMilli) return b.rawScoreMilli - a.rawScoreMilli;
    return compareCodeUnit(a.candidate.id, b.candidate.id);
  });

  return {
    ranked,
    sealedSkippedCount,
    visibleCount: visible.length,
  };
}

export interface HybridRelevanceWeights {
  readonly bm25Milli?: number;
  readonly cmiMilli?: number;
  readonly ncdMilli?: number;
  readonly aceMilli?: number;
}

export interface HybridRelevanceOptions extends NcdOptions {
  readonly queryText: string;
  readonly parentLidText?: string;
  readonly observerRole?: string;
  readonly weights?: HybridRelevanceWeights;
  /** Optional fast BM25 cutoff applied before CMI/NCD scoring (default 0 = score all visible). */
  readonly minBm25PreFilterMilli?: number;
  readonly maxResults?: number;
}

export interface HybridRelevanceEntry<T extends RelevanceCandidate> {
  readonly candidate: T;
  /** Combined score in [0, 1000] milli, or `TBD_SENTINEL` when query is missing/`[TBD]`. */
  readonly scoreMilli: number;
  readonly bm25Milli: number;
  readonly cmiResidualMilli: number;
  readonly ncdSimilarityMilli: number;
  readonly ncdNoveltyFromLidMilli: number;
  readonly aceLeverageMilli: number;
  readonly tbdComponents: readonly string[];
  readonly matchedTerms: readonly string[];
}

export interface HybridRelevanceResult<T extends RelevanceCandidate> {
  readonly ranked: Array<HybridRelevanceEntry<T>>;
  readonly sealedSkippedCount: number;
  readonly preFilteredOutCount: number;
}

/**
 * Composable 4-framework pure integer-milli relevance combiner:
 *   BM25 front-door + CMI residual (`I(X; Y | Z)`) + NCD analogy/novelty + optional Pearl `ACE`.
 * Explicitly records missing or `TBD_SENTINEL` inputs in `tbdComponents` without coercing to `0`.
 */
export function rankByHybridRelevance<T extends RelevanceCandidate>(
  candidates: readonly T[],
  options: HybridRelevanceOptions,
): HybridRelevanceResult<T> {
  const isCreator = options.observerRole === 'creator';
  const wBm25 = Math.max(0, Math.trunc(options.weights?.bm25Milli ?? 350));
  const wCmi = Math.max(0, Math.trunc(options.weights?.cmiMilli ?? 300));
  const wNcd = Math.max(0, Math.trunc(options.weights?.ncdMilli ?? 200));
  const wAce = Math.max(0, Math.trunc(options.weights?.aceMilli ?? 150));

  if (isTbdQuery(options.queryText)) {
    let sealedSkippedCount = 0;
    const ranked: Array<HybridRelevanceEntry<T>> = [];
    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (!isCreator && c.boundary?.state === 'sealed') {
        sealedSkippedCount += 1;
        continue;
      }
      ranked.push({
        candidate: c,
        scoreMilli: TBD_SENTINEL,
        bm25Milli: TBD_SENTINEL,
        cmiResidualMilli: TBD_SENTINEL,
        ncdSimilarityMilli: TBD_SENTINEL,
        ncdNoveltyFromLidMilli: TBD_SENTINEL,
        aceLeverageMilli:
          c.aceMilli === undefined || isTbdSentinel(c.aceMilli)
            ? TBD_SENTINEL
            : clampMilli(Math.abs(Math.trunc(c.aceMilli))),
        tbdComponents: ['query', 'bm25', 'cmi', 'ncd'],
        matchedTerms: [],
      });
    }
    ranked.sort((a, b) => compareCodeUnit(a.candidate.id, b.candidate.id));
    return { ranked, sealedSkippedCount, preFilteredOutCount: 0 };
  }

  const frontDoor = scoreBm25FrontDoorMilli(candidates, options.queryText, {
    observerRole: options.observerRole,
  });
  const minBm25 = Math.max(0, Math.trunc(options.minBm25PreFilterMilli ?? 0));
  const parentLid = options.parentLidText ?? '';
  const hasParentLid = parentLid.trim().length > 0;

  let preFilteredOutCount = 0;
  const entries: Array<HybridRelevanceEntry<T>> = [];

  for (let i = 0; i < frontDoor.ranked.length; i += 1) {
    const bm = frontDoor.ranked[i];
    if (minBm25 > 0 && bm.scoreMilli < minBm25) {
      preFilteredOutCount += 1;
      continue;
    }

    const cand = bm.candidate;
    const tbdComponents: string[] = [];

    const cmi = scoreCardResidualInfoMilli(cand.text, options.queryText, parentLid);
    const ncdGoal = computeNcdMilli(cand.text, options.queryText, { compressor: options.compressor });
    const ncdLid = hasParentLid
      ? computeNcdMilli(cand.text, parentLid, { compressor: options.compressor })
      : null;
    const ncdNoveltyFromLidMilli = ncdLid ? ncdLid.distanceMilli : 1000;
    // Gate parent-Lid novelty by goal similarity so off-topic noise never outranks relevant matches
    const ncdCombinedMilli = hasParentLid
      ? clampMilli(
          Math.floor((ncdGoal.similarityMilli * (1000 + ncdNoveltyFromLidMilli)) / 2000),
        )
      : ncdGoal.similarityMilli;

    let activeWeight = wBm25 + wCmi + wNcd;
    let weightedSum =
      bm.scoreMilli * wBm25 +
      cmi.normalizedResidualMilli * wCmi +
      ncdCombinedMilli * wNcd;

    let aceLeverageMilli: number = TBD_SENTINEL;
    if (cand.aceMilli === undefined || isTbdSentinel(cand.aceMilli) || !Number.isFinite(cand.aceMilli)) {
      tbdComponents.push('ace');
    } else {
      aceLeverageMilli = clampMilli(Math.abs(Math.trunc(cand.aceMilli)));
      activeWeight += wAce;
      weightedSum += aceLeverageMilli * wAce;
    }

    const scoreMilli =
      activeWeight === 0 ? 0 : clampMilli(Math.floor(weightedSum / activeWeight));

    entries.push({
      candidate: cand,
      scoreMilli,
      bm25Milli: bm.scoreMilli,
      cmiResidualMilli: cmi.normalizedResidualMilli,
      ncdSimilarityMilli: ncdGoal.similarityMilli,
      ncdNoveltyFromLidMilli,
      aceLeverageMilli,
      tbdComponents,
      matchedTerms: bm.matchedTerms,
    });
  }

  entries.sort((a, b) => {
    if (b.scoreMilli !== a.scoreMilli) return b.scoreMilli - a.scoreMilli;
    if (b.bm25Milli !== a.bm25Milli) return b.bm25Milli - a.bm25Milli;
    return compareCodeUnit(a.candidate.id, b.candidate.id);
  });

  const maxResults =
    options.maxResults !== undefined
      ? Math.max(0, Math.trunc(options.maxResults))
      : entries.length;

  return {
    ranked: entries.slice(0, maxResults),
    sealedSkippedCount: frontDoor.sealedSkippedCount,
    preFilteredOutCount,
  };
}
