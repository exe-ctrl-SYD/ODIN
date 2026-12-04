// @target: /packages/core/src/lorescript/loreScriptRuleset.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Evaluate LoreScript ruleset variables and formula dependency graphs across v3 compatibility mode and v4.1 integer/fixed-point mode.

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
      /** The formula whose evaluation failed (bound to 0 unless undeclared). */
      formula: string;
      reason:
        | 'division_by_zero'
        | 'unsafe_expression'
        | 'non_finite_result'
        | 'undeclared_variable'
        | 'eval_error';
      message: string;
    }
  | {
      type: 'unknown_version';
      version: string;
      message: string;
    };

export type LoreScriptVersionMode = '3.0' | '4.0' | '4.1' | '5.0';

export interface RulesetDiagnostic {
  code: 'LS1402' | 'LS1602' | 'LS3123' | 'LS4110' | 'LS5102' | 'LS5104';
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
  /** Structured v4.0/v4.1 diagnostics (LS1402, LS1602, LS3123, LS4110, LS5104). */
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
  | 'undeclared_variable'
  | 'eval_error';

class FormulaEvalError extends Error {
  reason: FormulaFailureReason;

  constructor(message: string, reason: FormulaFailureReason = 'eval_error') {
    super(message);
    this.reason = reason;
  }
}

export interface LoreScriptVersionInspection {
  /** Version used for evaluation. Missing frontmatter selects 5.0. */
  version: LoreScriptVersionMode;
  /** Set when frontmatter names a version this compiler does not accept. */
  unknownVersion: string | null;
}

const EXPLICIT_TBD_RE = /^(?:\[)?(?:TBD|To Be Determined)(?::[^\]]*)?\]?$/i;

export function unknownLoreScriptVersionError(rawVersion: string): RulesetError {
  return {
    type: 'unknown_version',
    version: rawVersion,
    message: `Unknown LoreScript version "${rawVersion}". Expected "3.0", "4.0", "4.1", or "5.0".`,
  };
}

/**
 * Reads frontmatter `lorescript:` at byte 0.
 * Missing frontmatter or a missing key selects `'5.0'` so `[TBD]` is never coerced.
 * An explicit `"3.0"` / `"4.0"` / `"4.1"` / `"5.0"` is honored.
 * Any other value is reported as `unknownVersion` and still evaluates as 5.0 (fail closed, no float coercion).
 */
export function inspectLoreScriptVersion(text: string): LoreScriptVersionInspection {
  const normalized = text.replace(/^\uFEFF/, '');
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(normalized);
  if (!fmMatch) return { version: '5.0', unknownVersion: null };
  const versionLine = /^\s*lorescript\s*:\s*["']?([^"'\s#]+)["']?/m.exec(fmMatch[1]);
  if (!versionLine) return { version: '5.0', unknownVersion: null };
  const raw = versionLine[1].trim();
  if (raw === '5' || raw === '5.0') return { version: '5.0', unknownVersion: null };
  if (raw === '4.1') return { version: '4.1', unknownVersion: null };
  if (raw === '4' || raw === '4.0') return { version: '4.0', unknownVersion: null };
  if (raw === '3' || raw === '3.0') return { version: '3.0', unknownVersion: null };
  return { version: '5.0', unknownVersion: raw };
}

/** Detects the LoreScript version. Missing frontmatter is `'5.0'`. Unknown versions also report as `'5.0'` here; use `inspectLoreScriptVersion` for the error. */
export function detectLoreScriptVersion(text: string): LoreScriptVersionMode {
  return inspectLoreScriptVersion(text).version;
}

type ScaledValue = { value: number; milli: boolean };

function scaledTbd(): ScaledValue {
  return { value: TBD_SENTINEL, milli: false };
}

function evaluateExpressionStrict(
  expr: string,
  scope: Record<string, number>,
  integerMode = false,
  milliNames?: ReadonlySet<string>,
): ScaledValue {
  let pos = 0;
  const input = expr;

  function skipWs() {
    while (pos < input.length && /\s/.test(input[pos])) pos++;
  }

  function parseAtom(): ScaledValue {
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
      return scaledTbd();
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
      return { value: expected, milli: false };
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
        const milli = Boolean(numMatch[2]);
        return {
          value: milli ? parseFixedLiteral(numMatch[0]) : Number.parseInt(numMatch[1].replace(/_/g, ''), 10),
          milli,
        };
      }
      const value = Number(numMatch[0]);
      if (!Number.isFinite(value)) {
        throw new FormulaEvalError('non-finite literal', 'non_finite_result');
      }
      return { value, milli: false };
    }
    const nameMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(input.slice(pos));
    if (nameMatch) {
      pos += nameMatch[0].length;
      if (nameMatch[0].toUpperCase() === 'TBD') {
        return scaledTbd();
      }
      skipWs();
      if (input[pos] === '(') {
        const helper = nameMatch[0].toLowerCase();
        const allowed = integerMode
          ? ['floor', 'ceil', 'round', 'abs', 'min', 'max', 'clamp', 'isqrt']
          : ['floor', 'ceil', 'round', 'abs', 'min', 'max', 'isqrt'];
        if (!allowed.includes(helper)) {
          throw new FormulaEvalError(`function not allowed: ${nameMatch[0]}`, 'unsafe_expression');
        }
        pos++;
        const args: ScaledValue[] = [];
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
        if (['floor', 'ceil', 'round', 'abs', 'isqrt'].includes(helper) && args.length !== 1) {
          throw new FormulaEvalError(`${helper}() expects 1 argument`, 'unsafe_expression');
        }
        if (helper === 'clamp' && args.length !== 3) {
          throw new FormulaEvalError('clamp() expects 3 arguments', 'unsafe_expression');
        }
        if (['min', 'max'].includes(helper) && args.length < 1) {
          throw new FormulaEvalError(`${helper}() expects at least 1 argument`, 'unsafe_expression');
        }
        if (args.some((arg) => isTbdSentinel(arg.value))) return scaledTbd();
        const milli = integerMode && args.some((arg) => arg.milli);
        const nums = args.map((arg) =>
          milli && !arg.milli ? intMul(arg.value, FIXED_SCALE) : arg.value,
        );
        if (helper === 'isqrt') {
          if (nums[0] < 0) {
            throw new FormulaEvalError('isqrt() negative input not allowed', 'unsafe_expression');
          }
          return {
            value: milli ? fxSqrt(nums[0]) : isqrt(nums[0]),
            milli,
          };
        }
        if (helper === 'floor') {
          return {
            value: milli ? Math.floor(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.floor(nums[0]),
            milli,
          };
        }
        if (helper === 'ceil') {
          return {
            value: milli ? Math.ceil(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.ceil(nums[0]),
            milli,
          };
        }
        if (helper === 'round') {
          return {
            value: milli ? Math.round(nums[0] / FIXED_SCALE) * FIXED_SCALE : Math.round(nums[0]),
            milli,
          };
        }
        if (helper === 'abs') return { value: Math.abs(nums[0]), milli };
        if (helper === 'clamp') return { value: Math.max(nums[1], Math.min(nums[2], nums[0])), milli };
        return { value: helper === 'min' ? Math.min(...nums) : Math.max(...nums), milli };
      }
      if (input[pos] === '.') {
        throw new FormulaEvalError(`member access not allowed: ${nameMatch[0]}`, 'unsafe_expression');
      }
      const key = nameMatch[0].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(scope, key)) {
        throw new FormulaEvalError(`undeclared variable: ${nameMatch[0]}`, 'undeclared_variable');
      }
      const v = scope[key];
      if (isTbdSentinel(v)) return scaledTbd();
      if (typeof v === 'number' && Number.isFinite(v)) {
        return { value: v, milli: integerMode && (milliNames?.has(key) ?? false) };
      }
      throw new FormulaEvalError(`non-numeric variable: ${nameMatch[0]}`, 'eval_error');
    }
    throw new FormulaEvalError(`unexpected character at ${pos}`);
  }

  function mulScaled(left: ScaledValue, right: ScaledValue): ScaledValue {
    if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) return scaledTbd();
    if (!integerMode) return { value: left.value * right.value, milli: false };
    if (left.milli && right.milli) return { value: fxMul(left.value, right.value), milli: true };
    return { value: intMul(left.value, right.value), milli: left.milli || right.milli };
  }

  function divScaled(left: ScaledValue, right: ScaledValue, floorOnly: boolean): ScaledValue {
    if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) return scaledTbd();
    if (right.value === 0) {
      throw new FormulaEvalError(floorOnly ? 'floor division by zero' : 'division by zero', 'division_by_zero');
    }
    if (!integerMode) {
      const quotient = left.value / right.value;
      return { value: floorOnly ? Math.floor(quotient) : quotient, milli: false };
    }
    if (left.milli && right.milli) return { value: fxDiv(left.value, right.value).value, milli: true };
    if (left.milli) return { value: intDivFloor(left.value, right.value).value, milli: true };
    return { value: intDivFloor(left.value, right.value).value, milli: false };
  }

  function modScaled(left: ScaledValue, right: ScaledValue, integer: boolean): ScaledValue {
    if (isTbdSentinel(left.value) || isTbdSentinel(right.value)) return scaledTbd();
    if (right.value === 0) throw new FormulaEvalError('modulo by zero', 'division_by_zero');
    if (!integer) {
      return { value: ((left.value % right.value) + right.value) % right.value, milli: false };
    }
    return { value: intModFloor(left.value, right.value).value, milli: left.milli && !right.milli };
  }

  function parsePower(): ScaledValue {
    const base = parseAtom();
    skipWs();
    if (input[pos] === '*' && input[pos + 1] === '*') {
      pos += 2;
      const exp = parseUnary();
      if (isTbdSentinel(base.value) || isTbdSentinel(exp.value)) return scaledTbd();
      if (Math.abs(exp.value) > MAX_POW_EXPONENT) {
        throw new FormulaEvalError('exponent too large', 'unsafe_expression');
      }
      if (integerMode && base.milli && !exp.milli && exp.value >= 0) {
        const count = Math.trunc(exp.value);
        let acc: number = FIXED_SCALE;
        for (let k = 0; k < count; k += 1) {
          acc = fxMul(acc, base.value);
        }
        return { value: acc, milli: true };
      }
      const powered = base.value ** exp.value;
      return { value: integerMode ? Math.floor(powered) : powered, milli: base.milli };
    }
    return base;
  }

  function parseUnary(): ScaledValue {
    skipWs();
    if (input[pos] === '-') {
      pos++;
      const inner = parseUnary();
      if (isTbdSentinel(inner.value)) return scaledTbd();
      return { value: -inner.value, milli: inner.milli };
    }
    if (input[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePower();
  }

  function parseTerm(): ScaledValue {
    let v = parseUnary();
    for (;;) {
      skipWs();
      if (input[pos] === '*' && input[pos + 1] !== '*') {
        pos++;
        v = mulScaled(v, parseUnary());
      } else if (input[pos] === '/' && input[pos + 1] === '/') {
        pos += 2;
        v = divScaled(v, parseUnary(), true);
      } else if (input[pos] === '/') {
        pos++;
        v = divScaled(v, parseUnary(), false);
      } else if (input[pos] === '%') {
        pos++;
        v = modScaled(v, parseUnary(), integerMode);
      } else if (integerMode && /^MOD\b/i.test(input.slice(pos))) {
        pos += 3;
        v = modScaled(v, parseUnary(), true);
      } else break;
    }
    return v;
  }

  function parseExpr(): ScaledValue {
    let v = parseTerm();
    for (;;) {
      skipWs();
      const ch = input[pos];
      if (ch === '+' || ch === '-') {
        pos++;
        const rhs = parseTerm();
        if (isTbdSentinel(v.value) || isTbdSentinel(rhs.value)) {
          v = scaledTbd();
        } else if (!integerMode) {
          v = { value: ch === '+' ? v.value + rhs.value : v.value - rhs.value, milli: false };
        } else {
          const resultMilli = v.milli || rhs.milli;
          const lhsVal = resultMilli && !v.milli ? intMul(v.value, FIXED_SCALE) : v.value;
          const rhsVal = resultMilli && !rhs.milli ? intMul(rhs.value, FIXED_SCALE) : rhs.value;
          v = {
            value: ch === '+' ? intAdd(lhsVal, rhsVal) : intSub(lhsVal, rhsVal),
            milli: resultMilli,
          };
        }
      } else break;
    }
    return v;
  }

  const result = parseExpr();
  skipWs();
  if (pos !== input.length) throw new FormulaEvalError('trailing input');
  if (!isTbdSentinel(result.value) && !Number.isFinite(result.value)) {
    throw new FormulaEvalError('non-finite result', 'non_finite_result');
  }
  return result;
}

function evaluateExpression(
  expr: string,
  scope: Record<string, number>,
  integerMode = false,
  milliNames?: ReadonlySet<string>,
):
  | { ok: true; value: number; milli: boolean }
  | { ok: false; value: 0; milli: false; reason: FormulaFailureReason; message: string } {
  try {
    const scaled = evaluateExpressionStrict(expr, scope, integerMode, milliNames);
    return { ok: true, value: scaled.value, milli: scaled.milli && !isTbdSentinel(scaled.value) };
  } catch (err) {
    if (err instanceof FormulaEvalError) {
      return { ok: false, value: 0, milli: false, reason: err.reason, message: err.message };
    }
    return { ok: false, value: 0, milli: false, reason: 'eval_error', message: String(err) };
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
  const versionMode: LoreScriptVersionMode = options.versionMode ?? '5.0';
  const integerMode = versionMode === '4.0' || versionMode === '4.1' || versionMode === '5.0';

  const decls = tokens.filter((t): t is VariableDeclToken => t.kind === 'variable_decl');
  const formulas = tokens.filter((t): t is FormulaToken => t.kind === 'formula');

  const bindings: Record<string, number> = {};
  const stringBindings: Record<string, string> = {};
  const tbdBindings: Record<string, string> = {};
  const diagnostics: RulesetDiagnostic[] = [];
  const errors: RulesetEvaluation['errors'] = [];
  const milliNames = new Set<string>();

  for (const d of decls) {
    const trimmed = d.value.trim();
    if (EXPLICIT_TBD_RE.test(trimmed)) {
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
        milliNames.add(d.name.toLowerCase());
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
    const scope: Record<string, number> = Object.create(null);
    for (const [bindingName, value] of Object.entries(bindings)) {
      scope[bindingName.toLowerCase()] = value;
    }
    const result = evaluateExpression(exprClean, scope, integerMode, milliNames);
    if (!result.ok && 'reason' in result) {
      if (result.reason === 'undeclared_variable') {
        diagnostics.push({
          code: 'LS3123',
          severity: 'error',
          name,
          message: `Formula '${name}' references an undeclared variable (${result.message}).`,
        });
      } else {
        bindings[name] = result.value;
      }
      errors.push({
        type: 'formula_error',
        formula: name,
        reason: result.reason,
        message: `Formula '${name}': ${result.message}`,
      });
      continue;
    }
    if (result.ok && result.milli) milliNames.add(name.toLowerCase());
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
  }

  return { bindings, stringBindings, tbdBindings, diagnostics, versionMode, errors };
}

/** Convenience: parse raw text and evaluate in one call. Missing frontmatter is v5.0. */
export function evaluateLoreScript(
  text: string,
  options: EvaluateRulesetOptions = {},
): RulesetEvaluation & { tokens: LoreToken[] } {
  const inspected = inspectLoreScriptVersion(text);
  const versionMode = options.versionMode ?? inspected.version;
  const tokens = parseLoreScript(text);
  const evaluated = evaluateRuleset(tokens, { versionMode });
  if (options.versionMode === undefined && inspected.unknownVersion) {
    evaluated.errors.push(unknownLoreScriptVersionError(inspected.unknownVersion));
  }
  return { tokens, ...evaluated };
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
