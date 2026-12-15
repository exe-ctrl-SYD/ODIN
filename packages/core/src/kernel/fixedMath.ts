// @target: /packages/core/src/kernel/fixedMath.ts [new file] | @lang: typescript | @theory: Computability Theory
// @intent: Provide LoreScript v4.1 Addendum A1.2 integer/fixed-point (x1000) arithmetic and A12.3 TBD sentinel propagation.

export const FIXED_SCALE = 1000 as const;
export const INT32_MIN = -2147483648 as const;
export const INT32_MAX = 2147483647 as const;

/**
 * Addendum A12.3: [TBD] is carried on the stack as the sentinel -(2^53 - 1),
 * which is Number.MIN_SAFE_INTEGER in JavaScript.
 */
export const TBD_SENTINEL = Number.MIN_SAFE_INTEGER;

export type MathDiagnosticCode = 'LS5102' | 'LS5104' | 'LS5110' | 'LS5111';

export interface MathResult {
  value: number;
  diagnostic?: MathDiagnosticCode;
}

export function isTbdSentinel(value: number): boolean {
  return value === TBD_SENTINEL;
}

/**
 * Addendum A1.2: Stored values outside int32 saturate to [-2^31, 2^31 - 1]
 * and raise runtime diagnostic LS5104. TBD_SENTINEL passes through untouched.
 */
export function saturateInt32(value: number): MathResult {
  if (isTbdSentinel(value)) return { value: TBD_SENTINEL };
  const truncated = Math.trunc(value);
  if (truncated < INT32_MIN) {
    return { value: INT32_MIN, diagnostic: 'LS5104' };
  }
  if (truncated > INT32_MAX) {
    return { value: INT32_MAX, diagnostic: 'LS5104' };
  }
  return { value: truncated || 0 };
}

export function intAdd(a: number, b: number): number {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return (Math.trunc(a) + Math.trunc(b)) || 0;
}

export function intSub(a: number, b: number): number {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return (Math.trunc(a) - Math.trunc(b)) || 0;
}

export function intMul(a: number, b: number): number {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return (Math.trunc(a) * Math.trunc(b)) || 0;
}

/**
 * Addendum A1.2: Division is floor division (-7 / 2 = -4).
 * Dividing by zero traps: result is 0 and runtime diagnostic LS5102 fires.
 */
export function intDivFloor(a: number, b: number): MathResult {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return { value: TBD_SENTINEL };
  const divisor = Math.trunc(b);
  if (divisor === 0) {
    return { value: 0, diagnostic: 'LS5102' };
  }
  return { value: Math.floor(Math.trunc(a) / divisor) || 0 };
}

/**
 * Addendum A1.2: MOD is floored modulo (-7 MOD 3 = 2).
 * Dividing by zero traps: result is 0 and runtime diagnostic LS5102 fires.
 */
export function intModFloor(a: number, b: number): MathResult {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return { value: TBD_SENTINEL };
  const divisor = Math.trunc(b);
  if (divisor === 0) {
    return { value: 0, diagnostic: 'LS5102' };
  }
  const dividend = Math.trunc(a);
  const q = Math.floor(dividend / divisor);
  return { value: (dividend - q * divisor) || 0 };
}

/** Promotes an integer to fixed-point milli-units (x1000). */
export function fxFromInt(a: number): number {
  if (isTbdSentinel(a)) return TBD_SENTINEL;
  return (Math.trunc(a) * FIXED_SCALE) || 0;
}

/** Parses a decimal literal string (at most 3 fractional digits) into fixed-point milli-units. */
export function parseFixedLiteral(literal: string): number {
  const cleaned = literal.replace(/_/g, '').trim();
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '000').slice(0, 3);
  const magnitude = Number.parseInt(wholePart, 10) * FIXED_SCALE + Number.parseInt(paddedFrac, 10);
  return negative ? -magnitude || 0 : magnitude || 0;
}

/** Appendix B.3 FX_MUL: floor(a * b / 1000). */
export function fxMul(a: number, b: number): number {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return Math.floor((Math.trunc(a) * Math.trunc(b)) / FIXED_SCALE) || 0;
}

/** Appendix B.3 FX_DIV: floor(a * 1000 / b); b = 0 traps with LS5102 and returns 0. */
export function fxDiv(a: number, b: number): MathResult {
  if (isTbdSentinel(a) || isTbdSentinel(b)) return { value: TBD_SENTINEL };
  const divisor = Math.trunc(b);
  if (divisor === 0) {
    return { value: 0, diagnostic: 'LS5102' };
  }
  return { value: Math.floor((Math.trunc(a) * FIXED_SCALE) / divisor) || 0 };
}

/**
 * Addendum A12.2: Three-valued Kleene logic on booleans (0, 1, or TBD_SENTINEL).
 * false AND TBD = false (0); true OR TBD = true (1); NOT TBD = TBD.
 */
export function kleeneNot(a: number): number {
  if (isTbdSentinel(a)) return TBD_SENTINEL;
  return a === 0 ? 1 : 0;
}

export function kleeneAnd(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return 1;
}

export function kleeneOr(a: number, b: number): number {
  if (a !== 0 && !isTbdSentinel(a)) return 1;
  if (b !== 0 && !isTbdSentinel(b)) return 1;
  if (isTbdSentinel(a) || isTbdSentinel(b)) return TBD_SENTINEL;
  return 0;
}

/** Exact integer LUT for exp(-0..8) scaled to 1000 (milli-units). */
export const EXP_NEG_MILLI_LUT: readonly number[] = [1000, 368, 135, 50, 18, 7, 2, 1, 0];

const COSINE_SCALE_BIG = 1_000_000n;

/** Exact integer floor square root via BigInt Newton iteration. */
export function isqrtBig(n: bigint): bigint {
  if (n <= 0n) return 0n;
  let x0 = n;
  let x1 = (x0 + n / x0) >> 1n;
  while (x1 < x0) {
    x0 = x1;
    x1 = (x0 + n / x0) >> 1n;
  }
  return x0;
}

/** Integer floor square root on finite numbers. Returns TBD_SENTINEL on [TBD] or negative input. */
export function isqrt(n: number): number {
  if (isTbdSentinel(n)) return TBD_SENTINEL;
  const truncated = Math.trunc(n);
  if (truncated < 0) return TBD_SENTINEL;
  return Number(isqrtBig(BigInt(truncated)));
}

/** Fixed-point milli-unit square root: floor(sqrt(milli * 1000)). */
export function fxSqrt(milli: number): number {
  if (isTbdSentinel(milli)) return TBD_SENTINEL;
  const t = Math.trunc(milli);
  if (t < 0) return TBD_SENTINEL;
  return Number(isqrtBig(BigInt(t) * 1000n));
}

/** BigInt floor division (rounds toward -infinity). */
export function floorDivBig(a: bigint, b: bigint): bigint {
  if (b === 0n) return 0n;
  let q = a / b;
  const r = a % b;
  if (r !== 0n && ((a < 0n && b > 0n) || (a > 0n && b < 0n))) q -= 1n;
  return q;
}

export interface IntCosineResult {
  readonly milli: number;
  readonly dot: number;
  readonly aa: number;
  readonly bb: number;
}

/** Exact BigInt integer cosine similarity in [-1000, 1000] milli-units. */
export function intCosineMilli(a: readonly number[], b: readonly number[]): IntCosineResult {
  if (a.length !== b.length) {
    throw new Error(`intCosineMilli requires matching vector lengths (${a.length} !== ${b.length})`);
  }
  let dot = 0n;
  let aa = 0n;
  let bb = 0n;
  for (let i = 0; i < a.length; i += 1) {
    const ai = BigInt(Math.trunc(a[i]));
    const bi = BigInt(Math.trunc(b[i]));
    dot += ai * bi;
    aa += ai * ai;
    bb += bi * bi;
  }
  if (aa === 0n || bb === 0n) {
    return { milli: 0, dot: Number(dot), aa: Number(aa), bb: Number(bb) };
  }
  const denom = isqrtBig(aa * bb * COSINE_SCALE_BIG * COSINE_SCALE_BIG);
  if (denom === 0n) {
    return { milli: 0, dot: Number(dot), aa: Number(aa), bb: Number(bb) };
  }
  let milli = Number(floorDivBig(dot * 1000n * COSINE_SCALE_BIG, denom));
  if (milli > 1000) milli = 1000;
  if (milli < -1000) milli = -1000;
  return { milli, dot: Number(dot), aa: Number(aa), bb: Number(bb) };
}

/** Temperature-scaled softmax bin from cosine milli score. */
export function softmaxBin(cosineMilli: number, temperature = 1): number {
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new Error('softmaxBin temperature must be greater than zero');
  }
  return Math.floor(Math.trunc(cosineMilli) / (10 * Math.max(1, Math.trunc(temperature))));
}

/** Integer softmax returning LUT exps, sum, and milli shares summing strictly to 1000. */
export function fxSoftmaxMilli(inputs: readonly number[]): {
  readonly exps: number[];
  readonly sum: number;
  readonly milli: number[];
} {
  if (inputs.length === 0) return { exps: [], sum: 0, milli: [] };
  let maxVal = Math.trunc(inputs[0]);
  for (let i = 1; i < inputs.length; i += 1) {
    const v = Math.trunc(inputs[i]);
    if (v > maxVal) maxVal = v;
  }
  const exps: number[] = new Array(inputs.length);
  let sum = 0;
  for (let i = 0; i < inputs.length; i += 1) {
    const delta = maxVal - Math.trunc(inputs[i]);
    const e = delta < 0 ? 1000 : delta >= EXP_NEG_MILLI_LUT.length ? 0 : EXP_NEG_MILLI_LUT[delta];
    exps[i] = e;
    sum += e;
  }
  if (sum === 0) {
    return { exps, sum: 0, milli: inputs.map(() => 0) };
  }
  const milli: number[] = new Array(inputs.length);
  let running = 0;
  for (let i = 0; i < inputs.length - 1; i += 1) {
    const share = Math.floor((exps[i] * 1000) / sum);
    milli[i] = share;
    running += share;
  }
  milli[inputs.length - 1] = 1000 - running;
  return { exps, sum, milli };
}

/** Locale-independent UTF-16 code-unit string comparator for deterministic tie-breaking across OS locales. */
export function compareCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
