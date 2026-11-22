// @target: /packages/core/src/lorescript/loreScriptRuleset.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Evaluate LoreScript ruleset variables and formula dependency graphs across v3 compatibility mode and v4.1 integer/fixed-point mode.

import {
  TBD_SENTINEL,
  intAdd,
  intDivFloor,
  intModFloor,
  intMul,
  intSub,
  isTbdSentinel,
  parseFixedLiteral,
  saturateInt32,
} from '../kernel/fixedMath';
import { parseLoreScript, type LoreToken } from './parseLoreScript';

/** Mirrors the API's structured error contract (loreengine_api/lorescript.py). */
export type RulesetError =
  | {
      type: 'cyclic_dependency';
      cycle: string[];
      /** Formula names to flag with inline error indicators (same as cycle). */
      affectedFormulas: string[];
      message: string;
    }
  | {
      type: 'formula_error';
      /** The formula whose evaluation failed (bound to 0). */
      formula: string;
      reason: 'division_by_zero' | 'unsafe_expression' | 'non_finite_result' | 'eval_error';
      message: string;
    };

export type LoreScriptVersionMode = '3.0' | '4.0' | '4.1' | '5.0';

export interface RulesetDiagnostic {
  code: 'LS1402' | 'LS1602' | 'LS4110' | 'LS5102' | 'LS5104';
  severity: 'info' | 'warning' | 'error';
  name: string;
  message: string;
}

export interface RulesetEvaluation {
  /** name → resolved numeric value (base variables + formulas) */
  bindings: Record<string, number>;
  /** Non-numeric variable declarations, kept as strings for display. */
  stringBindings: Record<string, string>;
  /** Variables or formulas holding an unfilled [TBD] superposition value (Addendum A12). */
  tbdBindings?: Record<string, string>;
  /** Structured v4.0/v4.1 diagnostics (LS1402, LS1602, LS4110, LS5104). */
  diagnostics?: RulesetDiagnostic[];
  /** Detected or requested language version mode. */
  versionMode?: LoreScriptVersionMode;
  errors: RulesetError[];
}

type VariableDeclToken = Extract<LoreToken, { kind: 'variable_decl' }>;
type FormulaToken = Extract<LoreToken, { kind: 'formula' }>;
type TrackerToken = Extract<LoreToken, { kind: 'tracker' }>;
type SequenceToken = Extract<LoreToken, { kind: 'sequence' }>;

const MAX_POW_EXPONENT = 64;

type FormulaFailureReason =
  | 'division_by_zero'
  | 'unsafe_expression'
  | 'non_finite_result'
  | 'eval_error';

class FormulaEvalError extends Error {
  reason: FormulaFailureReason;

  constructor(message: string, reason: FormulaFailureReason = 'eval_error') {
    super(message);
    this.reason = reason;
  }
}

/**
 * Detects frontmatter `lorescript: "5.0"`, `"4.1"`, or `"4.0"` / `"4"` at byte 0.
 * No pragma (or no frontmatter) defaults to `'3.0'`.
 */
export function detectLoreScriptVersion(text: string): LoreScriptVersionMode {
  const normalized = text.replace(/^\uFEFF/, '');
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(normalized);
  if (!fmMatch) return '3.0';
  const versionLine = /^\s*lorescript\s*:\s*["']?([^"'\s#]+)["']?/m.exec(fmMatch[1]);
  if (!versionLine) return '3.0';
  const raw = versionLine[1].trim();
  if (raw === '5' || raw === '5.0') return '5.0';
  if (raw === '4.1') return '4.1';
  if (raw === '4' || raw === '4.0') return '4.0';
  return '3.0';
}

function evaluateExpressionStrict(
  expr: string,
  scope: Record<string, number>,
  integerMode = false,
): number {
  let pos = 0;
  const input = expr;

  function skipWs() {
    while (pos < input.length && /\s/.test(input[pos])) pos++;
  }

  function parseAtom(): number {
    skipWs();
    if (input[pos] === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (input[pos] !== ')') throw new FormulaEvalError('unclosed parenthesis');
      pos++;
      return v;
    }
    const tbdBracketMatch = /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]/i.exec(input.slice(pos));
    if (tbdBracketMatch) {
      pos += tbdBracketMatch[0].length;
      return TBD_SENTINEL;
    }
    const diceMatch = /^(?:(\d+)?d(\d+))\b/i.exec(input.slice(pos));
    if (diceMatch) {
      pos += diceMatch[0].length;
      const count = Number(diceMatch[1] || 1);
      const sides = Number(diceMatch[2]);
      const expected = integerMode
        ? Math.floor((count * (sides + 1)) / 2)
        : (count * (sides + 1)) / 2;
      if (!Number.isFinite(expected)) {
        throw new FormulaEvalError('non-finite dice result', 'non_finite_result');
      }
      return expected;
    }
    const numPattern = integerMode
      ? /^(0|[1-9](?:_?\d)*)(\.\d+)?/
      : /^(0|[1-9]\d*)(\.\d+)?/;
    const numMatch = numPattern.exec(input.slice(pos));
    if (numMatch) {
      const next = input[pos + numMatch[0].length];
      if (next && /[.\d_]/.test(next)) {
        throw new FormulaEvalError(`literal form not allowed: ${numMatch[0]}`, 'unsafe_expression');
      }
      pos += numMatch[0].length;
      if (integerMode) {
        return numMatch[2]
          ? parseFixedLiteral(numMatch[0])
          : Number.parseInt(numMatch[1].replace(/_/g, ''), 10);
      }
      const value = Number(numMatch[0]);
      if (!Number.isFinite(value)) {
        throw new FormulaEvalError('non-finite literal', 'non_finite_result');
      }
      return value;
    }
    const nameMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(input.slice(pos));
    if (nameMatch) {
      pos += nameMatch[0].length;
      if (nameMatch[0].toUpperCase() === 'TBD') {
        return TBD_SENTINEL;
      }
      skipWs();
      if (input[pos] === '(') {
        const helper = nameMatch[0].toLowerCase();
        const allowed = integerMode
          ? ['floor', 'ceil', 'round', 'abs', 'min', 'max', 'clamp']
          : ['floor', 'ceil', 'round', 'abs', 'min', 'max'];
        if (!allowed.includes(helper)) {
          throw new FormulaEvalError(`function not allowed: ${nameMatch[0]}`, 'unsafe_expression');
        }
        pos++;
        const args: number[] = [];
        skipWs();
        if (input[pos] !== ')') {
          for (;;) {
            args.push(parseExpr());
            skipWs();
            if (input[pos] !== ',') break;
            pos++;
          }
        }
        if (input[pos] !== ')') {
          throw new FormulaEvalError('unclosed helper call', 'unsafe_expression');
        }
        pos++;
        if (['floor', 'ceil', 'round', 'abs'].includes(helper) && args.length !== 1) {
          throw new FormulaEvalError(`${helper}() expects 1 argument`, 'unsafe_expression');
        }
        if (helper === 'clamp' && args.length !== 3) {
          throw new FormulaEvalError('clamp() expects 3 arguments', 'unsafe_expression');
        }
        if (['min', 'max'].includes(helper) && args.length < 1) {
          throw new FormulaEvalError(`${helper}() expects at least 1 argument`, 'unsafe_expression');
        }
        if (args.some(isTbdSentinel)) return TBD_SENTINEL;
        if (helper === 'floor') return Math.floor(args[0]);
        if (helper === 'ceil') return Math.ceil(args[0]);
        if (helper === 'round') return Math.round(args[0]);
        if (helper === 'abs') return Math.abs(args[0]);
        if (helper === 'clamp') return Math.max(args[1], Math.min(args[2], args[0]));
        return helper === 'min' ? Math.min(...args) : Math.max(...args);
      }
      if (input[pos] === '.') {
        throw new FormulaEvalError(`member access not allowed: ${nameMatch[0]}`, 'unsafe_expression');
      }
      const v = scope[nameMatch[0].toLowerCase()];
      if (v !== undefined && isTbdSentinel(v)) return TBD_SENTINEL;
      return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    throw new FormulaEvalError(`unexpected character at ${pos}`);
  }

  function parsePower(): number {
    const base = parseAtom();
    skipWs();
    if (input[pos] === '*' && input[pos + 1] === '*') {
      pos += 2;
      const exp = parseUnary();
      if (isTbdSentinel(base) || isTbdSentinel(exp)) return TBD_SENTINEL;
      if (Math.abs(exp) > MAX_POW_EXPONENT) {
        throw new FormulaEvalError('exponent too large', 'unsafe_expression');
      }
      const powered = base ** exp;
      return integerMode ? Math.floor(powered) : powered;
    }
    return base;
  }

  function parseUnary(): number {
    skipWs();
    if (input[pos] === '-') {
      pos++;
      const inner = parseUnary();
      return isTbdSentinel(inner) ? TBD_SENTINEL : -inner;
    }
    if (input[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePower();
  }

  function parseTerm(): number {
    let v = parseUnary();
    for (;;) {
      skipWs();
      if (input[pos] === '*' && input[pos + 1] !== '*') {
        pos++;
        const rhs = parseUnary();
        v = integerMode ? intMul(v, rhs) : v * rhs;
      } else if (input[pos] === '/' && input[pos + 1] === '/') {
        pos += 2;
        const d = parseUnary();
        if (isTbdSentinel(v) || isTbdSentinel(d)) {
          v = TBD_SENTINEL;
        } else {
          if (d === 0) throw new FormulaEvalError('floor division by zero', 'division_by_zero');
          v = Math.floor(v / d);
        }
      } else if (input[pos] === '/') {
        pos++;
        const d = parseUnary();
        if (isTbdSentinel(v) || isTbdSentinel(d)) {
          v = TBD_SENTINEL;
        } else {
          if (d === 0) throw new FormulaEvalError('division by zero', 'division_by_zero');
          v = integerMode ? intDivFloor(v, d).value : v / d;
        }
      } else if (input[pos] === '%') {
        pos++;
        const d = parseUnary();
        if (isTbdSentinel(v) || isTbdSentinel(d)) {
          v = TBD_SENTINEL;
        } else {
          if (d === 0) throw new FormulaEvalError('modulo by zero', 'division_by_zero');
          v = integerMode ? intModFloor(v, d).value : ((v % d) + d) % d;
        }
      } else if (integerMode && /^MOD\b/i.test(input.slice(pos))) {
        pos += 3;
        const d = parseUnary();
        if (isTbdSentinel(v) || isTbdSentinel(d)) {
          v = TBD_SENTINEL;
        } else {
          if (d === 0) throw new FormulaEvalError('modulo by zero', 'division_by_zero');
          v = intModFloor(v, d).value;
        }
      } else break;
    }
    return v;
  }

  function parseExpr(): number {
    let v = parseTerm();
    for (;;) {
      skipWs();
      const ch = input[pos];
      if (ch === '+') {
        pos++;
        const rhs = parseTerm();
        v = integerMode ? intAdd(v, rhs) : v + rhs;
      } else if (ch === '-') {
        pos++;
        const rhs = parseTerm();
        v = integerMode ? intSub(v, rhs) : v - rhs;
      } else break;
    }
    return v;
  }

  const result = parseExpr();
  skipWs();
  if (pos !== input.length) throw new FormulaEvalError('trailing input');
  if (!isTbdSentinel(result) && !Number.isFinite(result)) {
    throw new FormulaEvalError('non-finite result', 'non_finite_result');
  }
  return result;
}

function evaluateExpression(
  expr: string,
  scope: Record<string, number>,
  integerMode = false,
):
  | { ok: true; value: number }
  | { ok: false; value: 0; reason: FormulaFailureReason; message: string } {
  try {
    return { ok: true, value: evaluateExpressionStrict(expr, scope, integerMode) };
  } catch (err) {
    if (err instanceof FormulaEvalError) {
      return { ok: false, value: 0, reason: err.reason, message: err.message };
    }
    return { ok: false, value: 0, reason: 'eval_error', message: String(err) };
  }
}

function topologicalSort(graph: Record<string, string[]>):
  | { order: string[] }
  | { cycle: string[]; partialOrder: string[] } {
  const inDegree: Record<string, number> = {};
  const dependents: Record<string, string[]> = {};
  const nodes = Object.keys(graph);

  for (const n of nodes) {
    inDegree[n] = 0;
    dependents[n] = [];
  }
  for (const n of nodes) {
    for (const dep of graph[n]) {
      if (dep in graph) {
        inDegree[n]++;
        dependents[dep].push(n);
      }
    }
  }

  const queue = nodes.filter((n) => inDegree[n] === 0);
  const order: string[] = [];
  while (queue.length) {
    const n = queue.shift()!;
    order.push(n);
    for (const d of dependents[n]) {
      if (--inDegree[d] === 0) queue.push(d);
    }
  }

  if (order.length !== nodes.length) {
    return { cycle: nodes.filter((n) => !order.includes(n)), partialOrder: order };
  }
  return { order };
}

export interface EvaluateRulesetOptions {
  versionMode?: LoreScriptVersionMode;
}

/** Evaluate all variable declarations + formulas found in a token stream. */
export function evaluateRuleset(
  tokens: LoreToken[],
  options: EvaluateRulesetOptions = {},
): RulesetEvaluation {
  const versionMode: LoreScriptVersionMode = options.versionMode ?? '3.0';
  const integerMode = versionMode === '4.0' || versionMode === '4.1' || versionMode === '5.0';

  const decls = tokens.filter((t): t is VariableDeclToken => t.kind === 'variable_decl');
  const formulas = tokens.filter((t): t is FormulaToken => t.kind === 'formula');

  const bindings: Record<string, number> = {};
  const stringBindings: Record<string, string> = {};
  const tbdBindings: Record<string, string> = {};
  const diagnostics: RulesetDiagnostic[] = [];
  const errors: RulesetEvaluation['errors'] = [];

  for (const d of decls) {
    const trimmed = d.value.trim();
    if (
      integerMode &&
      (/^TBD$/i.test(trimmed) || /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(trimmed))
    ) {
      bindings[d.name] = TBD_SENTINEL;
      tbdBindings[d.name] = trimmed;
      diagnostics.push({
        code: 'LS1602',
        severity: 'info',
        name: d.name,
        message: `Variable '${d.name}' is explicitly [TBD].`,
      });
      continue;
    }

    if (integerMode) {
      if (/^-?(?:0|[1-9](?:_?\d)*)\.\d+$/.test(trimmed)) {
        bindings[d.name] = parseFixedLiteral(trimmed);
        if (versionMode === '4.0') {
          diagnostics.push({
            code: 'LS1402',
            severity: 'warning',
            name: d.name,
            message: `Float literal '${trimmed}' converted to fixed-point milli-units (${bindings[d.name]}) in 4.0 compatibility mode.`,
          });
        }
        continue;
      }
      if (/^-?(?:0|[1-9](?:_?\d)*)$/.test(trimmed)) {
        const parsedInt = Number.parseInt(trimmed.replace(/_/g, ''), 10);
        const sat = saturateInt32(parsedInt);
        bindings[d.name] = sat.value;
        if (sat.diagnostic === 'LS5104') {
          diagnostics.push({
            code: 'LS5104',
            severity: 'warning',
            name: d.name,
            message: `Value for '${d.name}' saturated to int32 bounds.`,
          });
        }
        continue;
      }
      stringBindings[d.name] = d.value;
      continue;
    }

    const n = parseFloat(d.value);
    if (Number.isFinite(n) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      bindings[d.name] = n;
    } else {
      stringBindings[d.name] = d.value;
    }
  }

  if (formulas.length === 0) {
    return { bindings, stringBindings, tbdBindings, diagnostics, versionMode, errors };
  }

  const formulaMap = new Map(formulas.map((f) => [f.name, f]));
  const formulaNameByLower = new Map(formulas.map((f) => [f.name.toLowerCase(), f.name]));
  const graph: Record<string, string[]> = {};
  for (const f of formulas) {
    graph[f.name] = f.deps
      .map((dependency) => formulaNameByLower.get(dependency.toLowerCase()))
      .filter((dependency): dependency is string => dependency !== undefined);
  }

  const sorted = topologicalSort(graph);
  let order: string[];
  if ('cycle' in sorted) {
    errors.push({
      type: 'cyclic_dependency',
      cycle: sorted.cycle,
      affectedFormulas: sorted.cycle,
      message: `Cyclic dependency detected: ${sorted.cycle.join(' → ')}`,
    });
    order = sorted.partialOrder;
  } else {
    order = sorted.order;
  }

  for (const name of order) {
    const f = formulaMap.get(name)!;
    if (versionMode === '4.0' && /(?:^|[^\w.])(?:0|[1-9](?:_?\d)*)\.\d+/.test(f.expr)) {
      diagnostics.push({
        code: 'LS1402',
        severity: 'warning',
        name,
        message: `Formula '${name}' contains float literal converted to fixed-point milli-units in 4.0 compatibility mode.`,
      });
    }
    const exprClean = f.expr.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, '$1');
    const scope = Object.fromEntries(
      Object.entries(bindings).map(([bindingName, value]) => [bindingName.toLowerCase(), value]),
    );
    const result = evaluateExpression(exprClean, scope, integerMode);
    if (result.ok && isTbdSentinel(result.value)) {
      bindings[name] = TBD_SENTINEL;
      tbdBindings[name] = '[TBD]';
      diagnostics.push({
        code: 'LS4110',
        severity: 'warning',
        name,
        message: `Formula '${name}' depends on an unfilled [TBD] value.`,
      });
      continue;
    }
    if (integerMode && result.ok) {
      const sat = saturateInt32(result.value);
      bindings[name] = sat.value;
      if (sat.diagnostic === 'LS5104') {
        diagnostics.push({
          code: 'LS5104',
          severity: 'warning',
          name,
          message: `Formula '${name}' saturated to int32 bounds.`,
        });
      }
    } else {
      bindings[name] = result.value;
    }
    if (!result.ok && 'reason' in result) {
      errors.push({
        type: 'formula_error',
        formula: name,
        reason: result.reason,
        message: `Formula '${name}': ${result.message}`,
      });
    }
  }

  return { bindings, stringBindings, tbdBindings, diagnostics, versionMode, errors };
}

/** Convenience: parse raw text and evaluate in one call (auto-detects v4.0/v4.1 pragma). */
export function evaluateLoreScript(
  text: string,
  options: EvaluateRulesetOptions = {},
): RulesetEvaluation & { tokens: LoreToken[] } {
  const versionMode = options.versionMode ?? detectLoreScriptVersion(text);
  const tokens = parseLoreScript(text);
  return { tokens, ...evaluateRuleset(tokens, { versionMode }) };
}

/** Pull all tracker tokens out of a token stream. */
export function extractTrackers(tokens: LoreToken[]): TrackerToken[] {
  return tokens.filter((t): t is TrackerToken => t.kind === 'tracker');
}

/** Pull all sequence tokens out of a token stream. */
export function extractSequences(tokens: LoreToken[]): SequenceToken[] {
  return tokens.filter((t): t is SequenceToken => t.kind === 'sequence');
}

/**
 * Group variable declarations and formulas by user-defined namespace prefix.
 */
export function groupByNamespace(tokens: LoreToken[]): Record<string, LoreToken[]> {
  const groups: Record<string, LoreToken[]> = {};
  for (const t of tokens) {
    if (t.kind !== 'variable_decl' && t.kind !== 'formula') continue;
    const idx = t.name.indexOf('_');
    const ns = idx > 0 ? t.name.slice(0, idx) : 'General';
    (groups[ns] ??= []).push(t);
  }
  return groups;
}
