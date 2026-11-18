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
 * Deterministic GPT-style subword/punctuation token estimator (runs with zero external native tokenizer binaries).
 */
export function estimateTokenCount(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  const parts = clean.match(/[A-Za-z0-9_]+|[^\sA-Za-z0-9_]/g);
  if (!parts) return 0;
  let total = 0;
  for (const part of parts) {
    if (part.length <= 4) {
      total += 1;
    } else {
      total += Math.ceil(part.length / 4);
    }
  }
  return total;
}

export function stripLoreBoilerplateLines(loreScriptText: string): string {
  return (loreScriptText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('//') && !line.startsWith('(|keyterms:'))
    .join('\n');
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
