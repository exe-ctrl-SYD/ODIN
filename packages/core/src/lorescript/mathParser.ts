// @target: /packages/core/src/lorescript/mathParser.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Parse and evaluate arithmetic expressions in both v4.1 integer/fixed-point mode and v3 compatibility mode without eval().

import {
  FIXED_SCALE,
  TBD_SENTINEL,
  fxDiv,
  fxMul,
  fxSqrt,
  intAdd,
  intDivFloor,
  intModFloor,
  intMul,
  intSub,
  isTbdSentinel,
  isqrt,
  parseFixedLiteral,
} from '../kernel/fixedMath';

type Token =
  | { type: 'number'; value: number; raw: string; isDecimal: boolean }
  | { type: 'identifier'; value: string }
  | { type: 'operator'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenize(expr: string, allowDigitSeparators = false): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const char = expr[i];

    if (/\s/.test(char)) {
      i++;
      continue;
    }

    if (/[0-9]/.test(char)) {
      const pattern = allowDigitSeparators
        ? /^(?:0|[1-9](?:_?\d)*)(?:\.\d+)?/
        : /^(?:0|[1-9]\d*)(?:\.\d+)?/;
      const numeric = pattern.exec(expr.slice(i));
      if (!numeric) throw new Error(`Malformed numeric token at position ${i}`);
      const end = i + numeric[0].length;
      if (end < expr.length && /[.\d_]/.test(expr[end])) {
        throw new Error(`Malformed numeric token at position ${i}`);
      }
      const raw = numeric[0];
      const isDecimal = raw.includes('.');
      const value = Number(raw.replace(/_/g, ''));
      if (!Number.isFinite(value)) throw new Error(`Non-finite numeric token at position ${i}`);
      tokens.push({ type: 'number', value, raw, isDecimal });
      i = end;
      continue;
    }

    if (/[a-zA-Z_$]/.test(char)) {
      let idStr = '';
      while (i < expr.length && /[a-zA-Z0-9_$]/.test(expr[i])) {
        idStr += expr[i];
        i++;
      }
      if (idStr.toUpperCase() === 'MOD') {
        tokens.push({ type: 'operator', value: 'MOD' });
      } else {
        tokens.push({ type: 'identifier', value: idStr });
      }
      continue;
    }

    if (/[+\-*/%]/.test(char)) {
      tokens.push({ type: 'operator', value: char });
      i++;
      continue;
    }

    if (char === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (char === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (char === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    throw new Error(`Unexpected character: ${char}`);
  }

  return tokens;
}

function cleanFloatDrift(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return value;
  return Number(value.toFixed(12));
}

function parseExpressionInternal(
  expr: string,
  scope: Record<string, number>,
  syntaxOnly: boolean,
  integerMode = false,
): number {
  // Pre-process dice notation e.g., 2d6 -> expected value
  expr = expr.replace(/(?<![A-Za-z0-9_])(\d+)?d(\d+)\b/gi, (_, countStr, sidesStr) => {
    const count = countStr ? parseInt(countStr, 10) : 1;
    const sides = parseInt(sidesStr, 10);
    const expected = integerMode
      ? Math.floor((count * (sides + 1)) / 2)
      : (count * (sides + 1)) / 2;
    if (!Number.isFinite(expected)) throw new Error('Non-finite dice result');
    return String(expected);
  });
  const normalizedScope: Record<string, number> = Object.create(null);
  for (const [name, value] of Object.entries(scope)) {
    normalizedScope[name.toLowerCase().replace(/\$/g, '')] = value;
  }

  type ScaledValue = { value: number; milli: boolean };
  const scaledTbd = (): ScaledValue => ({ value: TBD_SENTINEL, milli: false });

  const tokens = tokenize(expr, integerMode);
  let pos = 0;

  function peek(): Token | null {
    return pos < tokens.length ? tokens[pos] : null;
  }

  function consume(): Token {
    return tokens[pos++];
  }

  function match(type: string, value?: string): boolean {
    const token = peek();
    if (!token) return false;
    if (token.type === type && (value === undefined || (token as any).value === value)) {
      consume();
      return true;
    }
    return false;
  }

  function parsePrimary(): ScaledValue {
    const token = peek();
    if (!token) throw new Error('Unexpected end of expression');

    if (token.type === 'number') {
      consume();
      if (integerMode) {
        return {
          value: token.isDecimal ? parseFixedLiteral(token.raw) : Math.trunc(token.value),
          milli: token.isDecimal,
        };
      }
      return { value: token.value, milli: false };
    }

    if (token.type === 'identifier') {
      consume();
      const rawId = token.value;
      if (rawId.toUpperCase() === 'TBD') {
        return scaledTbd();
      }
      const id = rawId.toLowerCase().replace(/\$/g, '');

      // Function call?
      if (peek()?.type === 'lparen') {
        consume(); // '('
        const args: ScaledValue[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (match('comma')) {
            args.push(parseExpression());
          }
        }
        if (!match('rparen')) throw new Error('Expected ) after function arguments');

        const requireArgs = (minimum: number, maximum = minimum) => {
          if (args.length < minimum || args.length > maximum) {
            const expected = minimum === maximum ? String(minimum) : `${minimum}-${maximum}`;
            throw new Error(`${id}() expects ${expected} argument(s)`);
          }
        };

        if (args.some((a) => isTbdSentinel(a.value))) return scaledTbd();

        const milli = integerMode && args.some((a) => a.milli);
        const nums = args.map((a) => (milli && !a.milli ? intMul(a.value, FIXED_SCALE) : a.value));

        switch (id) {
          case 'floor':
            requireArgs(1);
            return {
              value: milli ? Math.floor(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.floor(nums[0]),
              milli,
            };
          case 'ceil':
            requireArgs(1);
            return {
              value: milli ? Math.ceil(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.ceil(nums[0]),
              milli,
            };
          case 'round':
            requireArgs(1);
            return {
              value: milli ? Math.round(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.round(nums[0]),
              milli,
            };
          case 'abs':
            requireArgs(1);
            return { value: Math.abs(nums[0]), milli };
          case 'clamp':
            requireArgs(3);
            return { value: Math.max(nums[1], Math.min(nums[2], nums[0])), milli };
          case 'max':
            requireArgs(1, Number.MAX_SAFE_INTEGER);
            return { value: Math.max(...nums), milli };
          case 'min':
            requireArgs(1, Number.MAX_SAFE_INTEGER);
            return { value: Math.min(...nums), milli };
          case 'isqrt':
            requireArgs(1);
            if (nums[0] < 0) throw new Error('isqrt() expects non-negative input');
            return { value: milli ? fxSqrt(nums[0]) : isqrt(nums[0]), milli };
          default:
            throw new Error(`Unknown function: ${id}`);
        }
      }

      // Variable lookup
      if (!Object.prototype.hasOwnProperty.call(normalizedScope, id)) {
        if (syntaxOnly) return { value: 0, milli: false };
        throw new Error(`Undeclared variable: ${rawId}`);
      }
      const bound = normalizedScope[id];
      if (isTbdSentinel(bound)) return scaledTbd();
      return { value: bound, milli: false };
    }

    if (match('lparen')) {
      const val = parseExpression();
      if (!match('rparen')) throw new Error('Expected )');
      return val;
    }

    throw new Error(`Unexpected token: ${JSON.stringify(token)}`);
  }

  function parsePower(): ScaledValue {
    const base = parsePrimary();
    if (
      peek()?.type === 'operator' &&
      (peek() as any).value === '*' &&
      tokens[pos + 1]?.type === 'operator' &&
      (tokens[pos + 1] as any).value === '*'
    ) {
      consume();
      consume();
      const exponent = parseUnary();
      if (isTbdSentinel(base.value) || isTbdSentinel(exponent.value)) return scaledTbd();
      if (Math.abs(exponent.value) > 64) throw new Error('Exponent too large (max 64)');
      if (syntaxOnly) return { value: 0, milli: false };
      if (integerMode && base.milli && !exponent.milli && exponent.value >= 0) {
        const count = Math.trunc(exponent.value);
        let acc: number = FIXED_SCALE;
        for (let k = 0; k < count; k += 1) {
          acc = fxMul(acc, base.value);
        }
        return { value: acc, milli: true };
      }
      const result = base.value ** exponent.value;
      if (!Number.isFinite(result)) throw new Error('Formula result must be finite');
      return { value: integerMode ? Math.floor(result) : result, milli: base.milli };
    }
    return base;
  }

  function parseUnary(): ScaledValue {
    if (match('operator', '-')) {
      const inner = parseUnary();
      if (isTbdSentinel(inner.value)) return scaledTbd();
      return { value: -inner.value || 0, milli: inner.milli };
    }
    if (match('operator', '+')) {
      return parseUnary();
    }
    return parsePower();
  }

  function parseMultiplicative(): ScaledValue {
    let left = parseUnary();
    while (true) {
      if (
        peek()?.type === 'operator' &&
        (peek() as any).value === '*' &&
        tokens[pos + 1]?.type === 'operator' &&
        (tokens[pos + 1] as any).value === '*'
      ) {
        break;
      } else if (match('operator', '*')) {
        const right = parseUnary();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else if (integerMode) {
          left =
            left.milli && right.milli
              ? { value: fxMul(left.value, right.value), milli: true }
              : { value: intMul(left.value, right.value), milli: left.milli || right.milli };
        } else {
          left = { value: cleanFloatDrift(left.value * right.value), milli: false };
        }
      } else if (
        peek()?.type === 'operator' &&
        (peek() as any).value === '/' &&
        tokens[pos + 1]?.type === 'operator' &&
        (tokens[pos + 1] as any).value === '/'
      ) {
        consume();
        consume();
        const right = parseUnary();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else {
          if (!syntaxOnly && right.value === 0) throw new Error('Division by zero');
          left = syntaxOnly ? { value: 0, milli: false } : { value: Math.floor(left.value / right.value), milli: false };
        }
      } else if (match('operator', '/')) {
        const right = parseUnary();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else {
          if (!syntaxOnly && right.value === 0) throw new Error('Division by zero');
          if (syntaxOnly) {
            left = { value: 0, milli: false };
          } else if (integerMode) {
            left =
              left.milli && right.milli
                ? { value: fxDiv(left.value, right.value).value, milli: true }
                : { value: intDivFloor(left.value, right.value).value, milli: left.milli };
          } else {
            left = { value: cleanFloatDrift(left.value / right.value), milli: false };
          }
        }
      } else if (match('operator', '%') || match('operator', 'MOD')) {
        const right = parseUnary();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else {
          if (!syntaxOnly && right.value === 0) throw new Error('Division by zero');
          left = syntaxOnly
            ? { value: 0, milli: false }
            : integerMode
              ? { value: intModFloor(left.value, right.value).value, milli: left.milli && !right.milli }
              : { value: ((left.value % right.value) + right.value) % right.value, milli: false };
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseAdditive(): ScaledValue {
    let left = parseMultiplicative();
    while (true) {
      if (match('operator', '+')) {
        const right = parseMultiplicative();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else if (integerMode) {
          const resultMilli = left.milli || right.milli;
          const lhsVal = resultMilli && !left.milli ? intMul(left.value, FIXED_SCALE) : left.value;
          const rhsVal = resultMilli && !right.milli ? intMul(right.value, FIXED_SCALE) : right.value;
          left = { value: intAdd(lhsVal, rhsVal), milli: resultMilli };
        } else {
          left = { value: cleanFloatDrift(left.value + right.value), milli: false };
        }
      } else if (match('operator', '-')) {
        const right = parseMultiplicative();
        if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) {
          left = scaledTbd();
        } else if (integerMode) {
          const resultMilli = left.milli || right.milli;
          const lhsVal = resultMilli && !left.milli ? intMul(left.value, FIXED_SCALE) : left.value;
          const rhsVal = resultMilli && !right.milli ? intMul(right.value, FIXED_SCALE) : right.value;
          left = { value: intSub(lhsVal, rhsVal), milli: resultMilli };
        } else {
          left = { value: cleanFloatDrift(left.value - right.value), milli: false };
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseExpression(): ScaledValue {
    return parseAdditive();
  }

  if (tokens.length === 0) return 0;

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing tokens starting at: ${JSON.stringify(tokens[pos])}`);
  }
  if (!isTbdSentinel(result.value) && !Number.isFinite(result.value)) {
    throw new Error('Formula result must be finite');
  }
  return result.value;
}

export function parseAndEvaluate(expr: string, scope: Record<string, number>): number {
  return parseExpressionInternal(expr, scope, false, false);
}

/**
 * Addendum A1.2: Evaluates an expression using integer math (floor division `/`,
 * floored `MOD`, fixed-point x1000 for decimal literals, and TBD_SENTINEL propagation).
 */
export function parseAndEvaluateInteger(expr: string, scope: Record<string, number> = {}): number {
  return parseExpressionInternal(expr, scope, false, true);
}

/** Alias used by commandBus.ts and expression callers. */
export function parseMathExpression(
  expr: string,
  scope: Record<string, number> = {},
): { value: number | null; error?: string } {
  try {
    return { value: parseExpressionInternal(expr, scope, false, false) };
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Parse only the safe grammar; do not exercise arithmetic with fake values. */
export function validateMathExpression(expr: string): void {
  parseExpressionInternal(expr, {}, true, false);
}

export { FIXED_SCALE };
