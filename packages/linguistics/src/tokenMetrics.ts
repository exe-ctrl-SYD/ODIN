// @target: /packages/linguistics/src/tokenMetrics.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Measure raw natural-language prose token/byte sizes versus compiled @LORE_CONTEXT 1 and LoreScript compact representations.

export interface TokenCompressionMetrics {
  rawTokens: number;
  rawBytes: number;
  loreContextTokens: number;
  loreContextBytes: number;
  loreScriptTokens: number;
  loreScriptBytes: number;
  tokenSavingsPct: number;
  byteSavingsPct: number;
  compressionRatio: number;
}

/**
 * Deterministic GPT-style subword/punctuation token estimator (single-pass zero-allocation loop,
 * safe on multi-megabyte GraphWalks prompts under 96 MB heap limits).
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  let total = 0;
  let runLen = 0;
  const len = text.length;

  for (let i = 0; i < len; i += 1) {
    const c = text.charCodeAt(i);
    const isWord =
      (c >= 48 && c <= 57) || // 0-9
      (c >= 65 && c <= 90) || // A-Z
      (c >= 97 && c <= 122) || // a-z
      c === 95; // _

    if (isWord) {
      runLen += 1;
      continue;
    }

    if (runLen > 0) {
      total += runLen <= 4 ? 1 : Math.ceil(runLen / 4);
      runLen = 0;
    }

    const isWs =
      c === 32 ||
      c === 10 ||
      c === 13 ||
      c === 9 ||
      c === 11 ||
      c === 12 ||
      c === 160 ||
      (c > 127 && /\s/.test(text[i]));

    if (!isWs) {
      total += 1;
    }
  }

  if (runLen > 0) {
    total += runLen <= 4 ? 1 : Math.ceil(runLen / 4);
  }
  return total;
}

export function stripLoreBoilerplateLines(loreScriptText: string): string {
  const src = loreScriptText || '';
  if (!src) return '';
  const kept: string[] = [];
  let start = 0;
  const len = src.length;
  while (start < len) {
    let nl = src.indexOf('\n', start);
    if (nl < 0) nl = len;
    const rawEnd = nl > start && src.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
    const line = src.slice(start, rawEnd).trim();
    if (line.length > 0 && !line.startsWith('#') && !line.startsWith('//') && !line.startsWith('(|keyterms:')) {
      kept.push(line);
    }
    start = nl + 1;
  }
  return kept.join('\n');
}

/**
 * Compares verbose raw input against high-density `@LORE_CONTEXT 1` and LoreScript representations.
 */
export function computeCompressionMetrics(
  rawText: string,
  loreContextText: string,
  loreScriptText: string,
): TokenCompressionMetrics {
  const cleanLoreScript = stripLoreBoilerplateLines(loreScriptText);
  const rawTokens = Math.max(1, estimateTokenCount(rawText));
  const rawBytes = Math.max(1, Buffer.byteLength(rawText, 'utf8'));
  const loreContextTokens = estimateTokenCount(loreContextText);
  const loreContextBytes = Buffer.byteLength(loreContextText, 'utf8');
  const loreScriptTokens = estimateTokenCount(cleanLoreScript);
  const loreScriptBytes = Buffer.byteLength(cleanLoreScript, 'utf8');

  const compactTokens = loreScriptTokens > 0 && loreScriptTokens < loreContextTokens
    ? loreScriptTokens
    : loreContextTokens;
  const compactBytes = loreScriptBytes > 0 && loreScriptBytes < loreContextBytes
    ? loreScriptBytes
    : loreContextBytes;

  const tokenSavingsPct = Math.round(((rawTokens - compactTokens) / rawTokens) * 100);
  const byteSavingsPct = Math.round(((rawBytes - compactBytes) / rawBytes) * 100);
  const compressionRatio = Number((rawTokens / Math.max(1, compactTokens)).toFixed(2));

  return {
    rawTokens,
    rawBytes,
    loreContextTokens,
    loreContextBytes,
    loreScriptTokens,
    loreScriptBytes,
    tokenSavingsPct,
    byteSavingsPct,
    compressionRatio,
  };
}
