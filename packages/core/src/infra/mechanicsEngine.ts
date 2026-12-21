// @target: /packages/core/src/infra/mechanicsEngine.ts [new file] | @lang: typescript | @theory: Recursive-Descent Parsing, Graph Cycle Detection & Deterministic Evaluation
// @intent: Opt-in zero-eval TypeScript port of LoreEngine's mechanics_engine.py with safe AST validation, 3-color cycle detection, openStream-seeded dice, and TBD_SENTINEL preservation.

import { TBD_SENTINEL, compareCodeUnit, isTbdSentinel } from '../kernel/fixedMath';
import { openStream } from '../rng/stream';

export class FormulaEvalError extends Error {
  public readonly reason: string;

  constructor(message: string, reason = 'eval_error') {
    super(message);
    this.name = 'FormulaEvalError';
    this.reason = reason;
  }
}

export type FormulaHelperName = 'floor' | 'ceil' | 'round' | 'max' | 'min' | 'abs';
export type FormulaBinaryOp = '+' | '-' | '*' | '/' | '//' | '%' | '**';
export type FormulaUnaryOp = '+' | '-';

export type FormulaAstNode =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'dice'; readonly count: number; readonly sides: number; readonly raw: string }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'unary'; readonly op: FormulaUnaryOp; readonly operand: FormulaAstNode }
  | {
      readonly kind: 'binary';
      readonly op: FormulaBinaryOp;
      readonly left: FormulaAstNode;
      readonly right: FormulaAstNode;
    }
  | {
      readonly kind: 'call';
      readonly name: FormulaHelperName;
      readonly args: readonly FormulaAstNode[];
    };

const SAFE_HELPERS = new Set<string>(['floor', 'ceil', 'round', 'max', 'min', 'abs']);
const IGNORED_REF_KEYWORDS = new Set<string>([
  'floor',
  'ceil',
  'round',
  'max',
  'min',
  'abs',
  'd',
  'true',
  'false',
  'and',
  'or',
  'not',
]);

function isWs(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= 'a' && ch <= 'z') ||
    ch === '_' ||
    ch === '$'
  );
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function jsRound(val: number): number {
  return Math.floor(val + 0.5);
}

function pythonMod(left: number, right: number): number {
  return left - Math.floor(left / right) * right;
}

function staticNumericValue(node: FormulaAstNode): number | null {
  if (node.kind === 'number') return node.value;
  if (node.kind === 'unary') {
    const inner = staticNumericValue(node.operand);
    if (inner === null) return null;
    return node.op === '+' ? inner : -inner;
  }
  return null;
}

function astHasIdentifiers(node: FormulaAstNode): boolean {
  switch (node.kind) {
    case 'ident':
      return true;
    case 'number':
    case 'dice':
      return false;
    case 'unary':
      return astHasIdentifiers(node.operand);
    case 'binary':
      return astHasIdentifiers(node.left) || astHasIdentifiers(node.right);
    case 'call':
      return node.args.some(astHasIdentifiers);
  }
}

/**
 * Pure recursive-descent formula parser (zero `eval`, zero `Function`).
 */
export function parseFormulaAst(expr: string): FormulaAstNode {
  const input = expr.trim();
  if (!input) {
    return { kind: 'number', value: 0 };
  }

  let pos = 0;

  function skipWs(): void {
    while (pos < input.length && isWs(input[pos])) pos += 1;
  }

  function parseAtom(): FormulaAstNode {
    skipWs();
    if (pos >= input.length) {
      throw new FormulaEvalError('Unexpected end of formula');
    }

    if (input[pos] === '(') {
      pos += 1;
      const inner = parseExpr();
      skipWs();
      if (pos >= input.length || input[pos] !== ')') {
        throw new FormulaEvalError('Unclosed parenthesis in formula');
      }
      pos += 1;
      return inner;
    }

    // Dice notation: e.g. 2d6, 1d20, d6 (not followed by identifier char)
    const rest = input.slice(pos);
    const diceMatch = /^(\d+)?d(\d+)(?![A-Za-z0-9_])/i.exec(rest);
    if (diceMatch) {
      const raw = diceMatch[0];
      const count = diceMatch[1] ? Number.parseInt(diceMatch[1], 10) : 1;
      const sides = Number.parseInt(diceMatch[2], 10);
      if (!Number.isSafeInteger(count) || !Number.isSafeInteger(sides) || count <= 0 || sides <= 0) {
        throw new FormulaEvalError(`Invalid dice literal: ${raw}`);
      }
      pos += raw.length;
      return { kind: 'dice', count, sides, raw };
    }

    // Numeric literal
    const numMatch = /^(?:0|[1-9]\d*)(?:\.\d+)?/.exec(rest);
    if (numMatch) {
      const endPos = pos + numMatch[0].length;
      if (endPos < input.length && /[.\d_]/.test(input[endPos])) {
        throw new FormulaEvalError(`Malformed numeric token at position ${pos}`);
      }
      const value = Number(numMatch[0]);
      if (!Number.isFinite(value)) {
        throw new FormulaEvalError('Formula constants must be finite');
      }
      pos = endPos;
      return { kind: 'number', value };
    }

    // Identifier or whitelisted helper call
    if (isIdentStart(input[pos])) {
      const start = pos;
      pos += 1;
      while (pos < input.length && isIdentPart(input[pos])) pos += 1;
      const ident = input.slice(start, pos);
      skipWs();

      if (pos < input.length && input[pos] === '(') {
        const helper = ident.toLowerCase();
        if (!SAFE_HELPERS.has(helper)) {
          throw new FormulaEvalError(`Unknown function: ${ident}`);
        }
        pos += 1;
        const args: FormulaAstNode[] = [];
        skipWs();
        if (pos < input.length && input[pos] !== ')') {
          while (true) {
            args.push(parseExpr());
            skipWs();
            if (pos < input.length && input[pos] === ',') {
              pos += 1;
              continue;
            }
            break;
          }
        }
        skipWs();
        if (pos >= input.length || input[pos] !== ')') {
          throw new FormulaEvalError(`Unclosed parenthesis in function ${helper}`);
        }
        pos += 1;

        if ((helper === 'floor' || helper === 'ceil' || helper === 'abs' || helper === 'round') && args.length !== 1) {
          throw new FormulaEvalError(`${helper}() expects 1 argument`);
        }
        if ((helper === 'max' || helper === 'min') && args.length < 1) {
          throw new FormulaEvalError(`${helper}() expects at least 1 argument`);
        }
        return { kind: 'call', name: helper as FormulaHelperName, args };
      }

      return { kind: 'ident', name: ident };
    }

    throw new FormulaEvalError(`Unexpected token at position ${pos}: ${input.slice(pos)}`);
  }

  function parsePower(): FormulaAstNode {
    const base = parseAtom();
    skipWs();
    if (pos + 1 < input.length && input[pos] === '*' && input[pos + 1] === '*') {
      pos += 2;
      const exponent = parseUnary();
      const staticExp = staticNumericValue(exponent);
      if (staticExp !== null && Math.abs(staticExp) > 64) {
        throw new FormulaEvalError('Exponent too large (max 64)');
      }
      return { kind: 'binary', op: '**', left: base, right: exponent };
    }
    return base;
  }

  function parseUnary(): FormulaAstNode {
    skipWs();
    if (pos < input.length && (input[pos] === '+' || input[pos] === '-')) {
      const op = input[pos] as FormulaUnaryOp;
      pos += 1;
      return { kind: 'unary', op, operand: parseUnary() };
    }
    return parsePower();
  }

  function parseTerm(): FormulaAstNode {
    let left = parseUnary();
    while (true) {
      skipWs();
      if (pos + 1 < input.length && input[pos] === '/' && input[pos + 1] === '/') {
        pos += 2;
        left = { kind: 'binary', op: '//', left, right: parseUnary() };
      } else if (pos < input.length && (input[pos] === '*' || input[pos] === '/' || input[pos] === '%')) {
        const op = input[pos] as FormulaBinaryOp;
        pos += 1;
        left = { kind: 'binary', op, left, right: parseUnary() };
      } else {
        break;
      }
    }
    return left;
  }

  function parseExpr(): FormulaAstNode {
    let left = parseTerm();
    while (true) {
      skipWs();
      if (pos < input.length && (input[pos] === '+' || input[pos] === '-')) {
        const op = input[pos] as FormulaBinaryOp;
        pos += 1;
        left = { kind: 'binary', op, left, right: parseTerm() };
      } else {
        break;
      }
    }
    return left;
  }

  const root = parseExpr();
  skipWs();
  if (pos < input.length) {
    throw new FormulaEvalError(`Trailing unexpected tokens: ${input.slice(pos)}`);
  }
  return root;
}

/**
 * Validates mechanic formula syntax, helper allow-lists, arity, and exponent bounds.
 * Constant-only formulas are also evaluated so fixed domain errors (e.g. `10 / 0`) fail fast.
 */
export function validateFormulaExpression(expr: string): FormulaAstNode {
  const ast = parseFormulaAst(expr);
  if (!astHasIdentifiers(ast)) {
    const check = evaluateExpressionWithSteps(expr, {});
    if (check.error) {
      throw new FormulaEvalError(check.error);
    }
  }
  return ast;
}

/**
 * Extracts unique field identifier references from a formula expression in encounter order,
 * ignoring dice literals (`2d6`) and whitelisted helper names (`floor`, `max`, etc.).
 */
export function extractFieldReferences(expr: string): string[] {
  const seen = new Set<string>();
  const refs: string[] = [];

  try {
    const ast = parseFormulaAst(expr);
    const walk = (node: FormulaAstNode): void => {
      switch (node.kind) {
        case 'ident': {
          const clean = node.name.startsWith('$') ? node.name.slice(1) : node.name;
          if (clean && !IGNORED_REF_KEYWORDS.has(clean.toLowerCase()) && !seen.has(clean)) {
            seen.add(clean);
            refs.push(clean);
          }
          break;
        }
        case 'unary':
          walk(node.operand);
          break;
        case 'binary':
          walk(node.left);
          walk(node.right);
          break;
        case 'call':
          for (let i = 0; i < node.args.length; i += 1) walk(node.args[i]);
          break;
        default:
          break;
      }
    };
    walk(ast);
    return refs;
  } catch {
    // Fallback lexical extraction matching Python behavior on partially authored formulas
    const withoutDice = expr.replace(/(?<![A-Za-z0-9_])(?:\d+)?d\d+\b/gi, '');
    const tokens = withoutDice.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g) ?? [];
    for (let i = 0; i < tokens.length; i += 1) {
      const t = tokens[i];
      if (!IGNORED_REF_KEYWORDS.has(t.toLowerCase()) && !seen.has(t)) {
        seen.add(t);
        refs.push(t);
      }
    }
    return refs;
  }
}

/**
 * Detects dependency cycles via deterministic 3-color DFS (0=unvisited, 1=visiting, 2=visited).
 */
export function detectDependencyCycles(
  graph: Readonly<Record<string, readonly string[]>>,
): string[][] {
  const visited: Record<string, number> = Object.create(null);
  const cycles: string[][] = [];
  const path: string[] = [];
  const nodes = Object.keys(graph).sort(compareCodeUnit);

  const dfs = (node: string): void => {
    visited[node] = 1;
    path.push(node);
    const neighbors = Object.prototype.hasOwnProperty.call(graph, node) ? graph[node] : [];
    for (let i = 0; i < neighbors.length; i += 1) {
      const nb = neighbors[i];
      const state = Object.prototype.hasOwnProperty.call(visited, nb) ? visited[nb] : 0;
      if (state === 0) {
        dfs(nb);
      } else if (state === 1) {
        const startIdx = path.indexOf(nb);
        if (startIdx >= 0) {
          cycles.push([...path.slice(startIdx), nb]);
        }
      }
    }
    path.pop();
    visited[node] = 2;
  };

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!Object.prototype.hasOwnProperty.call(visited, node)) {
      dfs(node);
    }
  }

  return cycles;
}

export interface EvaluateExpressionOptions {
  /** When true, rolls dice deterministically via `openStream`. When false (default), uses expected value. */
  readonly rollDice?: boolean;
  readonly seed?: string | number;
  readonly streamEntity?: string;
  readonly formulaName?: string;
}

export interface EvaluateExpressionResult {
  readonly value: number;
  readonly valueMilli: number;
  readonly steps: string[];
  readonly error?: string;
}

/**
 * Safely evaluates a mechanic formula with step-by-step trace output.
 * Preserves `TBD_SENTINEL` without coercing unknowns to `0`.
 */
export function evaluateExpressionWithSteps(
  expr: string,
  scope: Readonly<Record<string, unknown>>,
  options: EvaluateExpressionOptions = {},
): EvaluateExpressionResult {
  const input = expr.trim();
  if (!input) {
    return { value: 0, valueMilli: 0, steps: ['Empty expression'] };
  }

  const normalizedScope: Record<string, unknown> = Object.create(null);
  const scopeKeys = Object.keys(scope);
  for (let i = 0; i < scopeKeys.length; i += 1) {
    const k = scopeKeys[i];
    const cleanK = k.startsWith('$') ? k.slice(1) : k;
    normalizedScope[cleanK.toLowerCase()] = scope[k];
  }

  const steps: string[] = [];
  let rngStream: ReturnType<typeof openStream> | null = null;
  const getRng = () => {
    if (!rngStream) {
      rngStream = openStream(
        options.seed ?? 'mechanics-default',
        'infra:mechanics',
        options.streamEntity ?? options.formulaName ?? 'dice',
      );
    }
    return rngStream;
  };

  const evalNode = (node: FormulaAstNode): number => {
    switch (node.kind) {
      case 'number':
        return node.value;
      case 'dice': {
        if (options.rollDice) {
          const rng = getRng();
          let total = 0;
          const rolls: number[] = [];
          for (let i = 0; i < node.count; i += 1) {
            const d = rng.die(node.sides);
            rolls.push(d);
            total += d;
          }
          steps.push(`Rolled ${node.raw} -> [${rolls.join(', ')}] = ${total}`);
          return total;
        }
        const expected = (node.count * (node.sides + 1)) / 2;
        if (!Number.isFinite(expected)) {
          throw new FormulaEvalError('Non-finite dice result');
        }
        steps.push(`Evaluated dice ${node.raw} to expected value ${expected}`);
        return expected;
      }
      case 'ident': {
        const clean = (node.name.startsWith('$') ? node.name.slice(1) : node.name).toLowerCase();
        if (Object.prototype.hasOwnProperty.call(normalizedScope, clean)) {
          const raw = normalizedScope[clean];
          if (typeof raw === 'number' && isTbdSentinel(raw)) {
            steps.push(`${node.name} = [TBD]`);
            return TBD_SENTINEL;
          }
          if (typeof raw === 'string' && raw.trim().startsWith('[TBD')) {
            steps.push(`${node.name} = [TBD]`);
            return TBD_SENTINEL;
          }
          if (raw === null || raw === undefined) {
            steps.push(`${node.name} = 0 (null)`);
            return 0;
          }
          const num = Number(raw);
          if (Number.isFinite(num)) {
            steps.push(`${node.name} = ${num}`);
            return num;
          }
          steps.push(`${node.name} (non-numeric: ${String(raw)})`);
          return 0;
        }
        steps.push(`${node.name} = 0 (undefined)`);
        return 0;
      }
      case 'unary': {
        const inner = evalNode(node.operand);
        if (isTbdSentinel(inner)) return TBD_SENTINEL;
        return node.op === '+' ? inner : -inner;
      }
      case 'binary': {
        const left = evalNode(node.left);
        const right = evalNode(node.right);
        if (isTbdSentinel(left) || isTbdSentinel(right)) return TBD_SENTINEL;
        let res = 0;
        switch (node.op) {
          case '+':
            res = left + right;
            break;
          case '-':
            res = left - right;
            break;
          case '*':
            res = left * right;
            break;
          case '/':
            if (right === 0) throw new FormulaEvalError('Division by zero', 'division_by_zero');
            res = left / right;
            break;
          case '//':
            if (right === 0) throw new FormulaEvalError('Division by zero', 'division_by_zero');
            res = Math.floor(left / right);
            break;
          case '%':
            if (right === 0) throw new FormulaEvalError('Division by zero', 'division_by_zero');
            res = pythonMod(left, right);
            break;
          case '**':
            if (Math.abs(right) > 64) throw new FormulaEvalError('Exponent too large (max 64)');
            res = left ** right;
            if (!Number.isFinite(res)) {
              throw new FormulaEvalError('Power operation produced a non-real or infinite result');
            }
            break;
        }
        steps.push(`${left} ${node.op} ${right} = ${res}`);
        return res;
      }
      case 'call': {
        const vals: number[] = [];
        for (let i = 0; i < node.args.length; i += 1) {
          const v = evalNode(node.args[i]);
          if (isTbdSentinel(v)) return TBD_SENTINEL;
          vals.push(v);
        }
        let res = 0;
        switch (node.name) {
          case 'floor':
            res = Math.floor(vals[0]);
            break;
          case 'ceil':
            res = Math.ceil(vals[0]);
            break;
          case 'round':
            res = jsRound(vals[0]);
            break;
          case 'abs':
            res = Math.abs(vals[0]);
            break;
          case 'min':
            res = Math.min(...vals);
            break;
          case 'max':
            res = Math.max(...vals);
            break;
        }
        steps.push(`${node.name}(${vals.join(', ')}) = ${res}`);
        return res;
      }
    }
  };

  try {
    const ast = parseFormulaAst(input);
    const rawResult = evalNode(ast);
    if (isTbdSentinel(rawResult)) {
      if (options.formulaName) steps.push(`${options.formulaName} = [TBD]`);
      return { value: TBD_SENTINEL, valueMilli: TBD_SENTINEL, steps };
    }
    if (!Number.isFinite(rawResult)) {
      throw new FormulaEvalError('Formula result must be finite');
    }
    const formatted = Number.isInteger(rawResult) ? rawResult : Number(rawResult.toFixed(4));
    const valueMilli = Math.round(rawResult * 1000);
    if (options.formulaName) steps.push(`${options.formulaName} = ${formatted}`);
    return { value: formatted, valueMilli, steps };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      value: 0,
      valueMilli: 0,
      steps: [...steps, `Error in formula: ${message}`],
      error: message,
    };
  }
}

export interface MechanicFieldSpec {
  readonly id: string;
  readonly name: string;
  readonly type: 'number' | 'boolean' | 'dice' | 'text' | 'derived';
  readonly defaultValue: number | boolean | string;
  readonly derived: boolean;
  readonly formula: string | null;
  readonly dependencies: readonly string[];
  readonly constraints?: {
    readonly min?: number;
    readonly max?: number;
    readonly integer?: boolean;
  };
}

export interface ParsedMechanicSpec {
  readonly name: string;
  readonly version: string;
  readonly fields: MechanicFieldSpec[];
}

export interface MechanicEvaluationResult {
  readonly results: Record<string, number | boolean | string>;
  readonly resultsMilli: Record<string, number>;
  readonly steps: Array<{ readonly field: string; readonly step: string; readonly value: number | boolean | string }>;
  readonly errors: string[];
  readonly cycles: string[][];
}

function titleFromSnake(name: string): string {
  return name
    .split('_')
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1).toLowerCase() : ''))
    .join(' ');
}

/**
 * Parses a LoreScript `@Mechanic(...)` definition with `$Var = [literal]` and `$Derived = { expr }`.
 */
export function parseLoreScriptMechanic(lorescript: string): ParsedMechanicSpec {
  let name = 'Custom Mechanic';
  let version = '1.0';

  const headerMatch = /@Mechanic\(\s*(?:name:\s*[\x22\x27]([^\x22\x27]+)[\x22\x27])?(?:\s*,\s*version:\s*[\x22\x27]([^\x22\x27]+)[\x22\x27])?\s*\)/i.exec(lorescript);
  if (headerMatch) {
    if (headerMatch[1]) name = headerMatch[1];
    if (headerMatch[2]) version = headerMatch[2];
  }

  const fields: MechanicFieldSpec[] = [];
  const seenIds = new Set<string>();

  const varRegex = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\[([^\]\n]*)\]/gm;
  let varMatch: RegExpExecArray | null;
  while ((varMatch = varRegex.exec(lorescript)) !== null) {
    const varName = varMatch[1].trim();
    const rawVal = varMatch[2].trim();
    const fieldId = varName.toLowerCase();
    if (seenIds.has(fieldId)) continue;
    seenIds.add(fieldId);

    let fieldType: MechanicFieldSpec['type'] = 'text';
    let defaultValue: number | boolean | string = rawVal;
    if (/^-?\d+(?:\.\d+)?$/.test(rawVal)) {
      const parsed = Number(rawVal);
      if (Number.isFinite(parsed)) {
        fieldType = 'number';
        defaultValue = parsed;
      }
    } else if (rawVal.toLowerCase() === 'true' || rawVal.toLowerCase() === 'false') {
      fieldType = 'boolean';
      defaultValue = rawVal.toLowerCase() === 'true';
    } else if (/^(?:\d+)?d\d+$/i.test(rawVal)) {
      fieldType = 'dice';
    }

    fields.push({
      id: fieldId,
      name: titleFromSnake(varName),
      type: fieldType,
      defaultValue,
      derived: false,
      formula: null,
      dependencies: [],
    });
  }

  const formulaRegex = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{([^{}\n]+)\}/gm;
  let fMatch: RegExpExecArray | null;
  while ((fMatch = formulaRegex.exec(lorescript)) !== null) {
    const varName = fMatch[1].trim();
    const expr = fMatch[2].trim();
    const fieldId = varName.toLowerCase();
    if (seenIds.has(fieldId)) continue;
    seenIds.add(fieldId);
    fields.push({
      id: fieldId,
      name: titleFromSnake(varName),
      type: 'derived',
      defaultValue: 0,
      derived: true,
      formula: expr,
      dependencies: extractFieldReferences(expr),
    });
  }

  return { name, version, fields };
}

/**
 * Evaluates mechanic fields in deterministic topological order with cycle detection
 * and constraint clamping (`min`, `max`, `integer`).
 */
export function evaluateMechanicFields(
  fields: readonly MechanicFieldSpec[],
  fieldInputs: Readonly<Record<string, number | boolean | string>> = {},
  options: EvaluateExpressionOptions = {},
): MechanicEvaluationResult {
  const graph: Record<string, string[]> = Object.create(null);
  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i];
    const deps = new Set<string>();
    const formulaDeps = f.formula ? extractFieldReferences(f.formula) : [];
    for (let j = 0; j < formulaDeps.length; j += 1) deps.add(formulaDeps[j].toLowerCase());
    for (let j = 0; j < f.dependencies.length; j += 1) deps.add(f.dependencies[j].toLowerCase());
    graph[f.id.toLowerCase()] = [...deps];
  }

  const cycles = detectDependencyCycles(graph);
  const errors: string[] = [];
  for (let i = 0; i < cycles.length; i += 1) {
    errors.push(`Circular dependency detected: ${cycles[i].join(' -> ')}`);
  }

  const context: Record<string, number | boolean | string> = Object.create(null);
  const resolvedIds = new Set<string>();
  const steps: Array<{ field: string; step: string; value: number | boolean | string }> = [];

  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i];
    const key = f.id.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(fieldInputs, f.id)) {
      const val = fieldInputs[f.id];
      context[key] = val;
      context[f.name.toLowerCase()] = val;
      resolvedIds.add(key);
      steps.push({ field: f.name, step: `${f.name} = ${String(val)} (input override)`, value: val });
    } else if (!f.derived) {
      const val = f.defaultValue;
      context[key] = val;
      context[f.name.toLowerCase()] = val;
      resolvedIds.add(key);
      steps.push({ field: f.name, step: `${f.name} = ${String(val)} (default)`, value: val });
    }
  }

  const derived = fields.filter((f) => f.derived);
  const maxPasses = derived.length + 2;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let progressed = false;
    for (let i = 0; i < derived.length; i += 1) {
      const f = derived[i];
      const key = f.id.toLowerCase();
      if (resolvedIds.has(key)) continue;

      const deps = graph[key] ?? [];
      const ready = deps.every((d) => Object.prototype.hasOwnProperty.call(context, d));
      if (!ready) continue;

      const res = evaluateExpressionWithSteps(f.formula ?? '', context, {
        ...options,
        formulaName: f.name,
        streamEntity: options.streamEntity ?? f.id,
      });
      if (res.error) {
        errors.push(`${f.name}: ${res.error}`);
      }

      let val = res.value;
      if (!isTbdSentinel(val) && f.constraints) {
        if (f.constraints.min !== undefined && val < f.constraints.min) val = f.constraints.min;
        if (f.constraints.max !== undefined && val > f.constraints.max) val = f.constraints.max;
        if (f.constraints.integer) val = jsRound(val);
      }

      context[key] = val;
      context[f.name.toLowerCase()] = val;
      resolvedIds.add(key);
      for (let s = 0; s < res.steps.length; s += 1) {
        steps.push({ field: f.name, step: res.steps[s], value: val });
      }
      progressed = true;
    }
    if (!progressed) break;
  }

  const results: Record<string, number | boolean | string> = {};
  const resultsMilli: Record<string, number> = {};
  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i];
    const key = f.id.toLowerCase();
    if (!resolvedIds.has(key)) {
      context[key] = TBD_SENTINEL;
      steps.push({
        field: f.name,
        step: `${f.name} = [TBD] (could not resolve dependencies)`,
        value: TBD_SENTINEL,
      });
    }
    const finalVal = context[key];
    results[f.id] = finalVal;
    if (typeof finalVal === 'number') {
      resultsMilli[f.id] = isTbdSentinel(finalVal) ? TBD_SENTINEL : Math.round(finalVal * 1000);
    }
  }

  return { results, resultsMilli, steps, errors, cycles };
}
