// @target: /packages/linguistics/src/semanticIndex.ts [new file] | @lang: typescript | @theory: Information Retrieval & Quantized Vector Spaces
// @intent: Lightweight local semantic vector index using quantized Int8Array projections (offline char-3gram + Yggdrasil hypernym expansion) with optional loopback Ollama /api/embeddings upgrade.

import { getDefaultYggdrasilLexicon } from '@workspace/core';
import { isLoopbackEndpoint } from './localModelBridge';

export const SEMANTIC_VECTOR_DIM = 256 as const;

export interface SemanticSearchHit {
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
  tokens: Set<string>;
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
  const out: string[] = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const ch = i < text.length ? text.charCodeAt(i) : 32;
    const isAlnum =
      (ch >= 48 && ch <= 57) ||
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      ch === 95;
    if (isAlnum) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const tok = text.slice(start, i).toLowerCase();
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
export function buildOfflineSemanticVector(text: string): {
  vector: Int8Array;
  normSq: number;
  tokens: Set<string>;
} {
  const acc = new Float32Array(SEMANTIC_VECTOR_DIM);
  const tokens = extractNormalizedTokens(text);
  const tokenSet = new Set<string>(tokens);
  const lexicon = getDefaultYggdrasilLexicon();

  const addFeature = (feat: string, weight: number): void => {
    const h = fnv1a32(feat);
    const idx = h & (SEMANTIC_VECTOR_DIM - 1);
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
  }

  const { vector, normSq } = quantizeFloatToInt8(acc);
  return { vector, normSq, tokens: tokenSet };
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
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { embedding?: number[] };
    if (!Array.isArray(data.embedding) || data.embedding.length === 0) return null;

    // Fold arbitrary embedding dimension into SEMANTIC_VECTOR_DIM via deterministic random projection
    const acc = new Float32Array(SEMANTIC_VECTOR_DIM);
    for (let i = 0; i < data.embedding.length; i += 1) {
      const val = Number(data.embedding[i]);
      if (!Number.isFinite(val)) continue;
      acc[i & (SEMANTIC_VECTOR_DIM - 1)] += val;
    }
    return quantizeFloatToInt8(acc);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class LocalSemanticIndex {
  private readonly entries = new Map<string, IndexedEntry>();

  public get size(): number {
    return this.entries.size;
  }

  public clear(): void {
    this.entries.clear();
  }

  public remove(nuid: string): void {
    this.entries.delete(nuid);
  }

  public upsert(nuid: string, title: string, body = '', tags: readonly string[] = []): void {
    const combined = `${title} ${title} ${tags.join(' ')} ${body.slice(0, 2000)}`;
    const { vector, normSq, tokens } = buildOfflineSemanticVector(combined);
    this.entries.set(nuid, { nuid, title, vector, normSq, tokens });
  }

  public async upsertWithOptionalLoopback(
    nuid: string,
    title: string,
    body = '',
    tags: readonly string[] = [],
    loopback?: { endpointUrl?: string; model?: string },
  ): Promise<'loopback-embedding' | 'offline-quantized'> {
    const combined = `${title} ${tags.join(' ')} ${body.slice(0, 2000)}`;
    const offline = buildOfflineSemanticVector(combined);
    if (loopback?.endpointUrl) {
      const emb = await embedViaLoopback(combined, loopback);
      if (emb && emb.normSq > 0) {
        this.entries.set(nuid, {
          nuid,
          title,
          vector: emb.vector,
          normSq: emb.normSq,
          tokens: offline.tokens,
        });
        return 'loopback-embedding';
      }
    }
    this.entries.set(nuid, {
      nuid,
      title,
      vector: offline.vector,
      normSq: offline.normSq,
      tokens: offline.tokens,
    });
    return 'offline-quantized';
  }

  public search(query: string, topK = 5): SemanticSearchHit[] {
    if (this.entries.size === 0 || !query.trim()) return [];
    const q = buildOfflineSemanticVector(query);
    if (q.normSq === 0) return [];
    const qNorm = Math.sqrt(q.normSq);

    const hits: SemanticSearchHit[] = [];
    for (const entry of this.entries.values()) {
      if (entry.normSq === 0) continue;
      let dot = 0;
      const a = q.vector;
      const b = entry.vector;
      for (let i = 0; i < SEMANTIC_VECTOR_DIM; i += 1) {
        dot += a[i] * b[i];
      }
      const cosine = dot / (qNorm * Math.sqrt(entry.normSq));
      const matchedTerms: string[] = [];
      for (const tok of q.tokens) {
        if (entry.tokens.has(tok)) matchedTerms.push(tok);
      }
      // Combine quantized cosine + direct/Yggdrasil token overlap boost
      const overlapBoost = matchedTerms.length > 0 ? Math.min(0.25, matchedTerms.length * 0.08) : 0;
      const scoreMilli = Math.max(0, Math.min(1000, Math.round((cosine + overlapBoost) * 1000)));
      if (scoreMilli > 50) {
        hits.push({ nuid: entry.nuid, title: entry.title, scoreMilli, matchedTerms });
      }
    }

    hits.sort((x, y) => y.scoreMilli - x.scoreMilli || x.nuid.localeCompare(y.nuid));
    return hits.slice(0, topK);
  }
}
