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
