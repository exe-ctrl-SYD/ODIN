// @target: /packages/core/src/lorescript/mathParser.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Parse and evaluate arithmetic expressions in both v4.1 integer/fixed-point mode and v3 compatibility mode without eval().

import {
  FIXED_SCALE,
  TBD_SENTINEL,
  intAdd,
  intDivFloor,
  intModFloor,
  intMul,
  intSub,
  isTbdSentinel,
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
  const normalizedScope = Object.fromEntries(
    Object.entries(scope).map(([name, value]) => [name.toLowerCase().replace(/\$/g, ''), value]),
  );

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

  function parsePrimary(): number {
    const token = peek();
    if (!token) throw new Error('Unexpected end of expression');

    if (token.type === 'number') {
      consume();
      if (integerMode) {
        return token.isDecimal ? parseFixedLiteral(token.raw) : Math.trunc(token.value);
      }
      return token.value;
    }

    if (token.type === 'identifier') {
      consume();
      const rawId = token.value;
      if (rawId.toUpperCase() === 'TBD') {
        return TBD_SENTINEL;
      }
      const id = rawId.toLowerCase().replace(/\$/g, '');

      // Function call?
      if (peek()?.type === 'lparen') {
        consume(); // '('
        const args: number[] = [];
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

        if (args.some(isTbdSentinel)) return TBD_SENTINEL;

        switch (id) {
          case 'floor':
            requireArgs(1);
            return Math.floor(args[0]);
          case 'ceil':
            requireArgs(1);
            return Math.ceil(args[0]);
          case 'round':
            requireArgs(1);
            return Math.round(args[0]);
          case 'abs':
            requireArgs(1);
            return Math.abs(args[0]);
          case 'clamp':
            requireArgs(3);
            return Math.max(args[1], Math.min(args[2], args[0]));
          case 'max':
            requireArgs(1, Number.MAX_SAFE_INTEGER);
            return Math.max(...args);
          case 'min':
            requireArgs(1, Number.MAX_SAFE_INTEGER);
            return Math.min(...args);
          default:
            throw new Error(`Unknown function: ${id}`);
        }
      }

      // Variable
      return normalizedScope[id] ?? 0;
    }

    if (match('lparen')) {
      const val = parseExpression();
      if (!match('rparen')) throw new Error('Expected )');
      return val;
    }

    throw new Error(`Unexpected token: ${JSON.stringify(token)}`);
  }

  function parsePower(): number {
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
      if (isTbdSentinel(base) || isTbdSentinel(exponent)) return TBD_SENTINEL;
      if (Math.abs(exponent) > 64) throw new Error('Exponent too large (max 64)');
      if (syntaxOnly) return 0;
      const result = base ** exponent;
      if (!Number.isFinite(result)) throw new Error('Formula result must be finite');
      return integerMode ? Math.floor(result) : result;
    }
    return base;
  }

  function parseUnary(): number {
    if (match('operator', '-')) {
      const inner = parseUnary();
      if (isTbdSentinel(inner)) return TBD_SENTINEL;
      return -inner || 0;
    }
    if (match('operator', '+')) {
      return parseUnary();
    }
    return parsePower();
  }

  function parseMultiplicative(): number {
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
        left = integerMode ? intMul(left, right) : cleanFloatDrift(left * right);
      } else if (
        peek()?.type === 'operator' &&
        (peek() as any).value === '/' &&
        tokens[pos + 1]?.type === 'operator' &&
        (tokens[pos + 1] as any).value === '/'
      ) {
        consume();
        consume();
        const right = parseUnary();
        if (isTbdSentinel(left) || isTbdSentinel(right)) {
          left = TBD_SENTINEL;
        } else {
          if (!syntaxOnly && right === 0) throw new Error('Division by zero');
          left = syntaxOnly ? 0 : Math.floor(left / right);
        }
      } else if (match('operator', '/')) {
        const right = parseUnary();
        if (isTbdSentinel(left) || isTbdSentinel(right)) {
          left = TBD_SENTINEL;
        } else {
          if (!syntaxOnly && right === 0) throw new Error('Division by zero');
          left = syntaxOnly
            ? 0
            : integerMode
              ? intDivFloor(left, right).value
              : cleanFloatDrift(left / right);
        }
      } else if (match('operator', '%') || match('operator', 'MOD')) {
        const right = parseUnary();
        if (isTbdSentinel(left) || isTbdSentinel(right)) {
          left = TBD_SENTINEL;
        } else {
          if (!syntaxOnly && right === 0) throw new Error('Division by zero');
          left = syntaxOnly
            ? 0
            : integerMode
              ? intModFloor(left, right).value
              : ((left % right) + right) % right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseAdditive(): number {
    let left = parseMultiplicative();
    while (true) {
      if (match('operator', '+')) {
        const right = parseMultiplicative();
        left = integerMode ? intAdd(left, right) : cleanFloatDrift(left + right);
      } else if (match('operator', '-')) {
        const right = parseMultiplicative();
        left = integerMode ? intSub(left, right) : cleanFloatDrift(left - right);
      } else {
        break;
      }
    }
    return left;
  }

  function parseExpression(): number {
    return parseAdditive();
  }

  if (tokens.length === 0) return 0;

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing tokens starting at: ${JSON.stringify(tokens[pos])}`);
  }
  if (!isTbdSentinel(result) && !Number.isFinite(result)) {
    throw new Error('Formula result must be finite');
  }
  return result;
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
