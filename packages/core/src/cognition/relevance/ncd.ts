// @target: /packages/core/src/cognition/relevance/ncd.ts [new file] | @lang: typescript | @theory: Algorithmic Information Theory & Normalized Compression Distance
// @intent: Pure runtime-agnostic deterministic LZ77 byte-length compressor & NCD (0..1000 integer milli) similarity/template-savings scorer with optional external compressor port (e.g. zlib.deflateSync).

function clampMilli(value: number): number {
  const t = Math.trunc(value);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

/**
 * Pure deterministic UTF-8 encoder (zero TextEncoder / Buffer globals).
 */
export function encodeUtf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code <= 0x7f) {
      out.push(code);
    } else if (code <= 0x7ff) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

const HASH_BITS = 12;
const HASH_SIZE = 1 << HASH_BITS;
const HASH_MASK = HASH_SIZE - 1;
const WINDOW_SIZE = 2048;
const MIN_MATCH = 3;
const MAX_MATCH = 258;

/**
 * Pure deterministic LZ77 byte-length estimator using integer hash chaining and bit accounting.
 * - Literal byte: 9 bits (1 flag bit + 8 data bits).
 * - Back-reference match (len 3..258, dist 1..2048): 17 bits (1 flag bit + 16 dist/len bits).
 * Returns exact ceil(bits / 8) bytes (0 for empty input).
 */
export function measureCompressedBytesDeterministic(bytes: Uint8Array): number {
  const len = bytes.length;
  if (len === 0) return 0;
  if (len < MIN_MATCH) return Math.ceil((len * 9) / 8);

  const head = new Int32Array(HASH_SIZE);
  head.fill(-1);
  let bits = 0;
  let pos = 0;

  while (pos < len) {
    let bestLen = 0;
    if (pos + MIN_MATCH <= len) {
      const h =
        (((bytes[pos] << 8) ^ (bytes[pos + 1] << 4) ^ bytes[pos + 2]) * 2654435761 >>>
          (32 - HASH_BITS)) &
        HASH_MASK;
      const cand = head[h];
      head[h] = pos;

      if (cand >= 0 && pos - cand <= WINDOW_SIZE) {
        let matchLen = 0;
        const limit = Math.min(MAX_MATCH, len - pos);
        while (matchLen < limit && bytes[cand + matchLen] === bytes[pos + matchLen]) {
          matchLen += 1;
        }
        if (matchLen >= MIN_MATCH) {
          bestLen = matchLen;
        }
      }
    }

    if (bestLen >= MIN_MATCH) {
      bits += 17;
      // Insert skipped positions into the hash table deterministically for better template reuse
      for (let k = 1; k < bestLen; k += 1) {
        const p = pos + k;
        if (p + MIN_MATCH <= len) {
          const h2 =
            (((bytes[p] << 8) ^ (bytes[p + 1] << 4) ^ bytes[p + 2]) * 2654435761 >>>
              (32 - HASH_BITS)) &
            HASH_MASK;
          head[h2] = p;
        }
      }
      pos += bestLen;
    } else {
      bits += 9;
      pos += 1;
    }
  }

  return Math.ceil(bits / 8);
}

function toBytes(input: string | Uint8Array): Uint8Array {
  return typeof input === 'string' ? encodeUtf8Bytes(input) : input;
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export interface NcdOptions {
  /** Optional lossless byte-length compressor port (e.g. `(b) => zlib.deflateSync(b, { level: 6 }).length`). */
  readonly compressor?: (bytes: Uint8Array) => number;
}

export interface NcdResult {
  /** Symmetrized Normalized Compression Distance in [0, 1000] milli (0 = identical, 1000 = unrelated). */
  readonly distanceMilli: number;
  /** Complement similarity `1000 - distanceMilli` in [0, 1000] milli. */
  readonly similarityMilli: number;
  readonly compressedABytes: number;
  readonly compressedBBytes: number;
  readonly compressedJointBytes: number;
}

/**
 * Computes symmetrized integer-milli Normalized Compression Distance:
 *   NCD(x, y) = (min(C(xy), C(yx)) - min(C(x), C(y))) / max(C(x), C(y))
 * Exact byte equality always returns `distanceMilli = 0, similarityMilli = 1000`.
 */
export function computeNcdMilli(
  a: string | Uint8Array,
  b: string | Uint8Array,
  options: NcdOptions = {},
): NcdResult {
  const compress = options.compressor ?? measureCompressedBytesDeterministic;
  const bytesA = toBytes(a);
  const bytesB = toBytes(b);

  if (bytesA.length === 0 && bytesB.length === 0) {
    return {
      distanceMilli: 0,
      similarityMilli: 1000,
      compressedABytes: 0,
      compressedBBytes: 0,
      compressedJointBytes: 0,
    };
  }

  const cA = Math.max(0, Math.trunc(compress(bytesA)));
  const cB = Math.max(0, Math.trunc(compress(bytesB)));

  if (bytesEqual(bytesA, bytesB)) {
    return {
      distanceMilli: 0,
      similarityMilli: 1000,
      compressedABytes: cA,
      compressedBBytes: cB,
      compressedJointBytes: cA,
    };
  }

  const cAB = Math.max(0, Math.trunc(compress(concatBytes(bytesA, bytesB))));
  const cBA = Math.max(0, Math.trunc(compress(concatBytes(bytesB, bytesA))));
  const cJoint = Math.min(cAB, cBA);

  const minC = Math.min(cA, cB);
  const maxC = Math.max(cA, cB);
  if (maxC === 0) {
    return {
      distanceMilli: 0,
      similarityMilli: 1000,
      compressedABytes: cA,
      compressedBBytes: cB,
      compressedJointBytes: cJoint,
    };
  }

  const rawMilli = Math.floor(((cJoint - minC) * 1000) / maxC);
  const distanceMilli = clampMilli(rawMilli);
  return {
    distanceMilli,
    similarityMilli: 1000 - distanceMilli,
    compressedABytes: cA,
    compressedBBytes: cB,
    compressedJointBytes: cJoint,
  };
}

export interface TemplateCompressionOptions extends NcdOptions {
  /** Indices excluded for non-creator observers (Heimdall sealed isolation). */
  readonly sealedIndices?: ReadonlySet<number>;
  readonly observerRole?: string;
}

export interface TemplateCompressionScore {
  readonly baselineBytes: number;
  readonly templateCostBytes: number;
  readonly conditionalBytes: number;
  readonly netSavingsBytes: number;
  /** Net corpus compression savings ratio in [-1000, 1000] milli (> 0 means template pays for itself). */
  readonly compressionSavingsMilli: number;
  readonly compressesCorpus: boolean;
  readonly perItemSavingsMilli: readonly number[];
  readonly sealedSkippedCount: number;
}

/**
 * Scores whether a mined template `x` actually compresses a corpus `{y_i}` using the
 * conditional Kolmogorov proxy `K(y_i | x) = max(0, C(x || y_i) - C(x))`.
 */
export function scoreTemplateCompressionSavings(
  templateText: string,
  corpusTexts: readonly string[],
  options: TemplateCompressionOptions = {},
): TemplateCompressionScore {
  const compress = options.compressor ?? measureCompressedBytesDeterministic;
  const isCreator = options.observerRole === 'creator';
  const sealed = options.sealedIndices;

  const tplBytes = toBytes(templateText);
  const templateCostBytes = Math.max(0, Math.trunc(compress(tplBytes)));

  let baselineBytes = 0;
  let conditionalBytes = 0;
  let sealedSkippedCount = 0;
  const perItemSavingsMilli: number[] = [];

  for (let i = 0; i < corpusTexts.length; i += 1) {
    if (!isCreator && sealed && sealed.has(i)) {
      sealedSkippedCount += 1;
      continue;
    }
    const itemBytes = toBytes(corpusTexts[i]);
    const cItem = Math.max(0, Math.trunc(compress(itemBytes)));
    const cJoint = Math.max(0, Math.trunc(compress(concatBytes(tplBytes, itemBytes))));
    const kGivenX = Math.max(0, cJoint - templateCostBytes);

    baselineBytes += cItem;
    conditionalBytes += kGivenX;
    if (cItem === 0) {
      perItemSavingsMilli.push(0);
    } else {
      const savedMilli = Math.floor(((cItem - kGivenX) * 1000) / cItem);
      perItemSavingsMilli.push(Math.max(-1000, Math.min(1000, savedMilli)));
    }
  }

  const netSavingsBytes = baselineBytes - (templateCostBytes + conditionalBytes);
  const compressionSavingsMilli =
    baselineBytes === 0
      ? 0
      : Math.max(-1000, Math.min(1000, Math.floor((netSavingsBytes * 1000) / baselineBytes)));

  return {
    baselineBytes,
    templateCostBytes,
    conditionalBytes,
    netSavingsBytes,
    compressionSavingsMilli,
    compressesCorpus: netSavingsBytes > 0,
    perItemSavingsMilli,
    sealedSkippedCount,
  };
}
