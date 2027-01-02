// @target: /packages/linguistics/src/geriFrekiIndex.ts [new file] | @lang: typescript | @theory: Information Retrieval & Quantized Vector Spaces
// @intent: GeriFreki — Lightweight local semantic vector index using quantized Int8Array projections (offline char-3gram + Yggdrasil hypernym expansion) with optional loopback Ollama /api/embeddings upgrade.

import {
  compareCodeUnit,
  getDefaultYggdrasilLexicon,
  multiplyMilliInt,
  quantizeUnitScoreToMilliInt,
  toAsciiLower,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import { isLoopbackEndpoint } from './localModelBridge';

export const GERI_FREKI_CODENAME = 'GeriFreki';

export const GERI_FREKI_VECTOR_DIM = 256 as const;

export interface GeriFrekiSearchHit {
  nuid: string;
  title: string;
  scoreMilli: number;
  matchedTerms: string[];
}

interface IndexedEntry {
  nuid: string;
  title: string;
  vector: Int8Array;
  normSq: number;
  neuralVector?: Int8Array;
  neuralNormSq?: number;
  tokenIds: Uint32Array;
  titleTokenIds: Uint32Array;
  viewScopeDigest?: string;
}

const MAX_ENTRY_TOKEN_IDS = 96;
const MAX_TITLE_TOKEN_IDS = 32;

function hasUint32(sorted: Uint32Array, target: number): boolean {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const val = sorted[mid];
    if (val === target) return true;
    if (val < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function fnv1a32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'what', 'when', 'where', 'why', 'how',
  'into', 'about', 'your', 'our', 'their', 'can', 'will', 'would', 'should',
]);

function extractNormalizedTokens(text: string): string[] {
  const folded = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const out: string[] = [];
  let start = -1;
  for (let i = 0; i <= folded.length; i += 1) {
    const ch = i < folded.length ? folded.charCodeAt(i) : 32;
    const isAlnum =
      (ch >= 48 && ch <= 57) ||
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      ch === 95 ||
      (ch >= 0xc0 && /\p{L}/u.test(folded[i]));
    if (isAlnum) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const tok = folded.slice(start, i).toLowerCase();
      start = -1;
      if (tok.length >= 2 && !STOP_WORDS.has(tok)) {
        out.push(tok);
      }
    }
  }
  return out;
}

function quantizeFloatToInt8(acc: Float32Array): { vector: Int8Array; normSq: number } {
  let maxAbs = 0;
  for (let i = 0; i < acc.length; i += 1) {
    const a = Math.abs(acc[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const vector = new Int8Array(acc.length);
  if (maxAbs === 0) return { vector, normSq: 0 };
  const scale = 127 / maxAbs;
  let normSq = 0;
  for (let i = 0; i < acc.length; i += 1) {
    const q = Math.max(-127, Math.min(127, Math.round(acc[i] * scale)));
    vector[i] = q;
    normSq += q * q;
  }
  return { vector, normSq };
}

/**
 * Projects arbitrary prose into a deterministic 256-dim Int8Array vector combining:
 * 1. Exact word hashes (weight 3.0)
 * 2. Character 3-grams (weight 1.0 — resilient to plurals, suffixes, and typos)
 * 3. Yggdrasil hypernym & synonym expansion (weight 1.8 — connects "poodle" -> "dog" -> "canine" -> "animal")
 */
const VECTOR_SCRATCH_ACC = new Float32Array(GERI_FREKI_VECTOR_DIM);
let inVectorBuild = false;

export interface BuildGeriFrekiVectorOptions {
  readonly lexicon?: YggdrasilLexicalGraph;
  readonly viewScopeDigest?: string;
  readonly includeFrameAxes?: boolean;
}

export function buildGeriFrekiVector(
  text: string,
  options?: BuildGeriFrekiVectorOptions,
): {
  vector: Int8Array;
  normSq: number;
  tokens: Set<string>;
  viewScopeDigest?: string;
} {
  if (inVectorBuild) {
    throw new Error('VECTOR_SCRATCH_REENTRANCY: buildGeriFrekiVector cannot be re-entered');
  }
  inVectorBuild = true;
  try {
    const acc = VECTOR_SCRATCH_ACC;
    acc.fill(0);
    const tokens = extractNormalizedTokens(text);
    const tokenSet = new Set<string>(tokens);
    const lexicon = options?.lexicon ?? getDefaultYggdrasilLexicon();

    const addFeature = (feat: string, weight: number): void => {
      const h = fnv1a32(feat);
      const idx = h & (GERI_FREKI_VECTOR_DIM - 1);
      const sign = (h & 0x100) === 0 ? 1 : -1;
      acc[idx] += sign * weight;
    };

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      addFeature(`w:${tok}`, 3.0);

      // Simple plural/verb stem boost
      if (tok.length > 4 && tok.endsWith('s')) {
        addFeature(`w:${tok.slice(0, -1)}`, 1.8);
      } else if (tok.length > 5 && tok.endsWith('ed')) {
        addFeature(`w:${tok.slice(0, -2)}`, 1.8);
      } else if (tok.length > 6 && tok.endsWith('ing')) {
        addFeature(`w:${tok.slice(0, -3)}`, 1.8);
      }

      // Character 3-grams
      if (tok.length >= 3) {
        const padded = `^${tok}$`;
        for (let j = 0; j <= padded.length - 3; j += 1) {
          addFeature(`g:${padded.slice(j, j + 3)}`, 1.0);
        }
      }

      // Yggdrasil hypernym + synonym expansion (bridges lexical synonyms offline)
      const resolved = lexicon.resolveInheritedSigAndTags(tok);
      if (resolved) {
        const lineageParts = typeof resolved.phylum === 'string' && resolved.phylum.length > 0
          ? resolved.phylum.split('.')
          : [];
        const extraTags = Array.isArray(resolved.inheritedTags) ? resolved.inheritedTags : [];
        for (const ancestor of [...lineageParts, ...extraTags].slice(0, 8)) {
          const cleanAnc = String(ancestor).trim().toLowerCase();
          if (cleanAnc.length >= 2) {
            tokenSet.add(cleanAnc);
            addFeature(`y:${cleanAnc}`, 1.8);
          }
        }
      }

      // Opt-in sparse frame axes (troponymOf / causes) — disabled by default for hash invariance
      if (options?.includeFrameAxes === true) {
        const synset = resolved?.synset ?? lexicon.disambiguateWordSense(tok);
        if (synset && synset.status !== 'tbd') {
          if (synset.troponymOf) {
            const tropTarget = lexicon.peekSynset(synset.troponymOf);
            if (!tropTarget || tropTarget.status !== 'tbd') {
              const tropLemma = toAsciiLower(
                (tropTarget ? tropTarget.lemma : synset.troponymOf.replace(/\.(?:[nvrapcdi]|prn)\.\d+$/, '')).trim(),
              );
              if (tropLemma.length >= 2) {
                addFeature(`f:troponym:${tropLemma}`, 0.9);
              }
            }
          }
          if (Array.isArray(synset.causes) && synset.causes.length > 0) {
            const sortedCauses = [...synset.causes].sort(compareCodeUnit).slice(0, 4);
            for (const ref of sortedCauses) {
              const causeTarget = lexicon.peekSynset(ref);
              if (causeTarget && causeTarget.status === 'tbd') continue;
              const causeLemma = toAsciiLower(
                (causeTarget ? causeTarget.lemma : ref.replace(/\.(?:[nvrapcdi]|prn)\.\d+$/, '')).trim(),
              );
              if (causeLemma.length >= 2) {
                addFeature(`f:causes:${causeLemma}`, 0.9);
              }
            }
          }
        }
      }
    }

    const { vector, normSq } = quantizeFloatToInt8(acc);
    return {
      vector,
      normSq,
      tokens: tokenSet,
      ...(options?.viewScopeDigest ? { viewScopeDigest: options.viewScopeDigest } : {}),
    };
  } finally {
    inVectorBuild = false;
  }
}

/**
 * Optional local loopback Ollama embedding call (`http://127.0.0.1:11434/api/embeddings`).
 * Strictly rejects non-loopback URLs and falls back cleanly to `null` when unreachable.
 */
export async function embedViaLoopback(
  text: string,
  options: { endpointUrl?: string; model?: string; timeoutMs?: number } = {},
): Promise<{ vector: Int8Array; normSq: number } | null> {
  const endpointUrl = options.endpointUrl?.trim();
  if (!endpointUrl || !isLoopbackEndpoint(endpointUrl)) {
    return null;
  }
  const model = options.model?.trim() || 'nomic-embed-text';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 2500);
  try {
    const resp = await fetch(endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: text.slice(0, 4000) }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { embedding?: number[] };
    if (!Array.isArray(data.embedding) || data.embedding.length === 0) return null;

    // Fold arbitrary embedding dimension into GERI_FREKI_VECTOR_DIM via signed deterministic CountSketch
    const acc = new Float32Array(GERI_FREKI_VECTOR_DIM);
    for (let i = 0; i < data.embedding.length; i += 1) {
      const val = Number(data.embedding[i]);
      if (!Number.isFinite(val)) continue;
      const sign = ((Math.imul(i + 1, 2654435761) >>> 31) & 1) === 1 ? -1 : 1;
      acc[i & (GERI_FREKI_VECTOR_DIM - 1)] += val * sign;
    }
    return quantizeFloatToInt8(acc);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface GeriFrekiUpsertOptions {
  aliases?: readonly string[];
  relations?: readonly string[];
  lexicon?: YggdrasilLexicalGraph;
  viewScopeDigest?: string;
  includeFrameAxes?: boolean;
}

export interface GeriFrekiIndexOptions {
  readonly lexicon?: YggdrasilLexicalGraph;
  readonly viewScopeDigest?: string;
  readonly includeFrameAxes?: boolean;
}

export class GeriFrekiIndex {
  private readonly entries = new Map<string, IndexedEntry>();
  private readonly tokenToId = new Map<string, number>();
  private readonly idToToken: string[] = [];
  private readonly docFreqById: number[] = [];
  private readonly lexicon?: YggdrasilLexicalGraph;
  private readonly viewScopeDigest?: string;
  private readonly includeFrameAxes?: boolean;

  constructor(options?: GeriFrekiIndexOptions) {
    this.lexicon = options?.lexicon;
    this.viewScopeDigest = options?.viewScopeDigest;
    this.includeFrameAxes = options?.includeFrameAxes;
  }

  public get size(): number {
    return this.entries.size;
  }

  public clear(): void {
    this.entries.clear();
    this.tokenToId.clear();
    this.idToToken.length = 0;
    this.docFreqById.length = 0;
  }

  private internToken(tok: string): number {
    const existing = this.tokenToId.get(tok);
    if (existing !== undefined) return existing;
    const id = this.idToToken.length;
    this.idToToken.push(tok);
    this.docFreqById.push(0);
    this.tokenToId.set(tok, id);
    return id;
  }

  private packTokenIds(tokens: Iterable<string>, maxCount: number): Uint32Array {
    const ids: number[] = [];
    const seen = new Set<number>();
    for (const tok of tokens) {
      if (ids.length >= maxCount) break;
      const id = this.internToken(tok);
      if (seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    ids.sort((a, b) => a - b);
    return Uint32Array.from(ids);
  }

  private decrementDocFreq(entry: IndexedEntry): void {
    const ids = entry.tokenIds;
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      if (id < this.docFreqById.length && this.docFreqById[id] > 0) {
        this.docFreqById[id] -= 1;
      }
    }
  }

  private incrementDocFreq(tokenIds: Uint32Array): void {
    for (let i = 0; i < tokenIds.length; i += 1) {
      const id = tokenIds[i];
      if (id < this.docFreqById.length) {
        this.docFreqById[id] += 1;
      }
    }
  }

  public remove(nuid: string): void {
    const prev = this.entries.get(nuid);
    if (prev) {
      this.decrementDocFreq(prev);
      this.entries.delete(nuid);
    }
  }

  public upsert(
    nuid: string,
    title: string,
    body = '',
    tags: readonly string[] = [],
    extra?: GeriFrekiUpsertOptions,
  ): void {
    const aliases = extra?.aliases ?? [];
    const relations = extra?.relations ?? [];
    const aliasText = aliases.join(' ');
    const relationText = relations.slice(0, 12).join(' ');
    const combined = `${title} ${title} ${aliasText} ${tags.join(' ')} ${relationText} ${body.slice(0, 2400)}`;
    const effLex = extra?.lexicon ?? this.lexicon;
    const effDigest = extra?.viewScopeDigest ?? this.viewScopeDigest;
    const effIncludeFrameAxes = extra?.includeFrameAxes ?? this.includeFrameAxes;
    const { vector, normSq, tokens } = buildGeriFrekiVector(combined, {
      ...(effLex ? { lexicon: effLex } : {}),
      ...(effDigest ? { viewScopeDigest: effDigest } : {}),
      ...(effIncludeFrameAxes !== undefined ? { includeFrameAxes: effIncludeFrameAxes } : {}),
    });
    const titleTokenIds = this.packTokenIds(extractNormalizedTokens(`${title} ${aliasText}`), MAX_TITLE_TOKEN_IDS);
    const tokenIds = this.packTokenIds(tokens, MAX_ENTRY_TOKEN_IDS);
    const prev = this.entries.get(nuid);
    if (prev) this.decrementDocFreq(prev);
    this.incrementDocFreq(tokenIds);
    this.entries.set(nuid, {
      nuid,
      title,
      vector,
      normSq,
      tokenIds,
      titleTokenIds,
      ...(effDigest ? { viewScopeDigest: effDigest } : {}),
    });
  }

  public async upsertWithOptionalLoopback(
    nuid: string,
    title: string,
    body = '',
    tags: readonly string[] = [],
    loopback?: { endpointUrl?: string; model?: string },
    extra?: GeriFrekiUpsertOptions,
  ): Promise<'loopback-embedding' | 'offline-quantized'> {
    const aliases = extra?.aliases ?? [];
    const relations = extra?.relations ?? [];
    const aliasText = aliases.join(' ');
    const relationText = relations.slice(0, 12).join(' ');
    const combined = `${title} ${title} ${aliasText} ${tags.join(' ')} ${relationText} ${body.slice(0, 2400)}`;
    const effLex = extra?.lexicon ?? this.lexicon;
    const effDigest = extra?.viewScopeDigest ?? this.viewScopeDigest;
    const effIncludeFrameAxes = extra?.includeFrameAxes ?? this.includeFrameAxes;
    const offline = buildGeriFrekiVector(combined, {
      ...(effLex ? { lexicon: effLex } : {}),
      ...(effDigest ? { viewScopeDigest: effDigest } : {}),
      ...(effIncludeFrameAxes !== undefined ? { includeFrameAxes: effIncludeFrameAxes } : {}),
    });
    const titleTokenIds = this.packTokenIds(extractNormalizedTokens(`${title} ${aliasText}`), MAX_TITLE_TOKEN_IDS);
    const tokenIds = this.packTokenIds(offline.tokens, MAX_ENTRY_TOKEN_IDS);
    const prev = this.entries.get(nuid);
    if (prev) this.decrementDocFreq(prev);
    this.incrementDocFreq(tokenIds);
    if (loopback?.endpointUrl) {
      const emb = await embedViaLoopback(combined, loopback);
      if (emb && emb.normSq > 0) {
        this.entries.set(nuid, {
          nuid,
          title,
          vector: offline.vector,
          normSq: offline.normSq,
          neuralVector: emb.vector,
          neuralNormSq: emb.normSq,
          tokenIds,
          titleTokenIds,
          ...(effDigest ? { viewScopeDigest: effDigest } : {}),
        });
        return 'loopback-embedding';
      }
    }
    this.entries.set(nuid, {
      nuid,
      title,
      vector: offline.vector,
      normSq: offline.normSq,
      tokenIds,
      titleTokenIds,
      ...(effDigest ? { viewScopeDigest: effDigest } : {}),
    });
    return 'offline-quantized';
  }

  public async searchWithLoopback(
    query: string,
    topK = 5,
    loopback?: { endpointUrl?: string; model?: string },
  ): Promise<GeriFrekiSearchHit[]> {
    const offlineHits = this.search(query, Math.max(topK * 2, 10));
    if (!loopback?.endpointUrl || !isLoopbackEndpoint(loopback.endpointUrl) || !query.trim()) {
      return offlineHits.slice(0, topK);
    }
    const qEmb = await embedViaLoopback(query, loopback);
    if (!qEmb || qEmb.normSq === 0) return offlineHits.slice(0, topK);
    const qNorm = Math.sqrt(qEmb.normSq);
    const offlineMap = new Map(offlineHits.map((h) => [h.nuid, h]));
    const blended: GeriFrekiSearchHit[] = [];
    for (const entry of this.entries.values()) {
      const base = offlineMap.get(entry.nuid);
      let neuralCos = 0;
      if (entry.neuralVector && entry.neuralNormSq) {
        let dot = 0;
        for (let i = 0; i < GERI_FREKI_VECTOR_DIM; i += 1) {
          dot += qEmb.vector[i] * entry.neuralVector[i];
        }
        neuralCos = Math.max(0, dot / (qNorm * Math.sqrt(entry.neuralNormSq)));
      }
      const baseScore = base ? base.scoreMilli : 0;
      const neuralScore = quantizeUnitScoreToMilliInt(neuralCos);
      const combined = baseScore > 0 && neuralScore > 0
        ? Math.min(1000, multiplyMilliInt(baseScore, 550) + multiplyMilliInt(neuralScore, 450))
        : Math.max(baseScore, neuralScore);
      if (combined > 50) {
        blended.push({
          nuid: entry.nuid,
          title: entry.title,
          scoreMilli: Math.min(1000, combined),
          matchedTerms: base?.matchedTerms ?? [],
        });
      }
    }
    blended.sort((x, y) => y.scoreMilli - x.scoreMilli || compareCodeUnit(x.nuid, y.nuid));
    return blended.slice(0, topK);
  }

  public search(
    query: string,
    topK = 5,
    options?: BuildGeriFrekiVectorOptions,
  ): GeriFrekiSearchHit[] {
    if (this.entries.size === 0 || !query.trim()) return [];
    const effLex = options?.lexicon ?? this.lexicon;
    const effDigest = options?.viewScopeDigest ?? this.viewScopeDigest;
    const effIncludeFrameAxes = options?.includeFrameAxes ?? this.includeFrameAxes;
    const q = buildGeriFrekiVector(query, {
      ...(effLex ? { lexicon: effLex } : {}),
      ...(effDigest ? { viewScopeDigest: effDigest } : {}),
      ...(effIncludeFrameAxes !== undefined ? { includeFrameAxes: effIncludeFrameAxes } : {}),
    });
    if (q.normSq === 0) return [];
    const qNorm = Math.sqrt(q.normSq);
    const docCount = Math.max(1, this.entries.size);
    const queryRawTokens = extractNormalizedTokens(query);
    const queryUnique = Array.from(new Set(queryRawTokens));

    let maxPossibleIdf = 0;
    const queryTermDefs: Array<{ id: number; tok: string; idf: number; isRaw: boolean }> = [];
    for (const tok of q.tokens) {
      const id = this.tokenToId.get(tok);
      const df = id !== undefined ? (this.docFreqById[id] ?? 0) : 0;
      const idf = Math.log(1 + (docCount + 1) / (1 + df));
      const isRaw = queryUnique.includes(tok);
      if (isRaw) maxPossibleIdf += idf;
      if (id !== undefined) {
        queryTermDefs.push({ id, tok, idf, isRaw });
      }
    }
    if (maxPossibleIdf <= 0) {
      for (const tok of q.tokens) {
        const id = this.tokenToId.get(tok);
        const df = id !== undefined ? (this.docFreqById[id] ?? 0) : 0;
        maxPossibleIdf += Math.log(1 + (docCount + 1) / (1 + df));
      }
    }

    const hits: GeriFrekiSearchHit[] = [];
    for (const entry of this.entries.values()) {
      if (entry.normSq === 0) continue;
      let dot = 0;
      const a = q.vector;
      const b = entry.vector;
      for (let i = 0; i < GERI_FREKI_VECTOR_DIM; i += 1) {
        dot += a[i] * b[i];
      }
      const cosine = Math.max(0, dot / (qNorm * Math.sqrt(entry.normSq)));
      const matchedTerms: string[] = [];
      let matchedIdf = 0;
      let titleBoost = 0;
      for (let j = 0; j < queryTermDefs.length; j += 1) {
        const qt = queryTermDefs[j];
        if (!hasUint32(entry.tokenIds, qt.id)) continue;
        matchedTerms.push(qt.tok);
        matchedIdf += qt.idf * (qt.isRaw ? 1.0 : 0.35);
        if (hasUint32(entry.titleTokenIds, qt.id)) {
          titleBoost += Math.min(0.18, qt.idf * 0.06);
        }
      }
      const idfRatio = maxPossibleIdf > 0 ? Math.min(1, matchedIdf / maxPossibleIdf) : 0;
      const score = cosine * 0.45 + idfRatio * 0.45 + Math.min(0.28, titleBoost);
      const scoreMilli = quantizeUnitScoreToMilliInt(score);
      if (scoreMilli > 50) {
        hits.push({ nuid: entry.nuid, title: entry.title, scoreMilli, matchedTerms });
      }
    }

    hits.sort((x, y) => y.scoreMilli - x.scoreMilli || compareCodeUnit(x.nuid, y.nuid));
    return hits.slice(0, topK);
  }
}
