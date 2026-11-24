// @target: /packages/core/src/lorescript/loreScriptCondition.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Recursive-descent condition parser and evaluator for LoreScript conditional triggers and behavioral tag rules.

import { isTbdSentinel } from '../kernel/fixedMath';
import type { LoreToken } from './parseLoreScript';

export interface ExecutionContext {
  actor: string | null;
  target: string | null;
  self: string | null;
  bindings: Record<string, number | string>;
  actorInventory?: string[];
  actorLinks?: string[];
  topologyLookup?: {
    hasChild(parent: string, child: string): boolean;
    isInContainer(item: string, container: string): boolean;
    isLinkedTo(source: string, target: string): boolean;
  };
}

export type ConditionError =
  | { type: 'parse_error'; message: string }
  | { type: 'runtime_error'; message: string };

export type KleeneValue = 'true' | 'false' | 'unknown';

export interface ConditionResult {
  /** True only for Kleene true. Unknown is false here so `NOT [TBD]` does not pass a boolean guard. */
  value: boolean;
  /** Three-valued result. `NOT` of unknown stays unknown. */
  kleene: KleeneValue;
  error?: ConditionError;
}

type OperandValue =
  | { tag: 'number'; v: number }
  | { tag: 'string'; v: string }
  | { tag: 'entity'; label: string }
  | { tag: 'stat'; label: string }
  | { tag: 'unknown' };

type Kleene = KleeneValue;

function kleeneNot(value: Kleene): Kleene {
  if (value === 'unknown') return 'unknown';
  return value === 'true' ? 'false' : 'true';
}

function kleeneAnd(left: Kleene, right: Kleene): Kleene {
  if (left === 'false' || right === 'false') return 'false';
  if (left === 'unknown' || right === 'unknown') return 'unknown';
  return 'true';
}

function kleeneOr(left: Kleene, right: Kleene): Kleene {
  if (left === 'true' || right === 'true') return 'true';
  if (left === 'unknown' || right === 'unknown') return 'unknown';
  return 'false';
}

function kleeneFromBool(value: boolean): Kleene {
  return value ? 'true' : 'false';
}

class ConditionParseError extends Error {
  constructor(msg: string) {
    super(msg);
  }
}

type CToken =
  | { type: 'ENTITY'; value: string }
  | { type: 'VAR'; value: string }
  | { type: 'STAT'; value: string }
  | { type: 'NUMBER'; value: number }
  | { type: 'STRING'; value: string }
  | { type: 'IDENT'; value: string }
  | { type: 'OP'; value: string }
  | { type: 'AND' }
  | { type: 'OR' }
  | { type: 'NOT' }
  | { type: 'ELSE' }
  | { type: 'HAS' }
  | { type: 'IS_IN' }
  | { type: 'IS_LINKED_TO' }
  | { type: 'EOF' };

const CTOK_RE = new RegExp(
  '(\\[\\[[^\\]\\[\\n]+\\]\\])' +
    '|(%([A-Za-z_][A-Za-z0-9_ -]{0,62}[A-Za-z0-9_]|[A-Za-z_])%)' +
    '|(\\{[^{}\\n]+\\})' +
    '|(-?(?:0|[1-9]\\d*)(?:\\.\\d+)?)' +
    '|("([^"\\n]*)")' +
    '|(<=|>=|!=|<|>|=)' +
    '|(\\bis\\s+linked\\s+to\\b)' +
    '|(\\bis\\s+in\\b)' +
    '|(\\bhas\\b)' +
    '|(\\bAND\\b)' +
    '|(\\bOR\\b)' +
    '|(\\bNOT\\b)' +
    '|(\\bELSE\\b)' +
    '|([A-Za-z_][A-Za-z0-9_]*)',
  'gi',
);

function tokenise(input: string): CToken[] {
  const tokens: CToken[] = [];
  CTOK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  let expectedPos = 0;

  while ((m = CTOK_RE.exec(input)) !== null) {
    const gap = input.slice(expectedPos, m.index);
    if (gap.trim() !== '') {
      throw new ConditionParseError(`unexpected character(s): ${JSON.stringify(gap.trim())}`);
    }
    expectedPos = m.index + m[0].length;

    if (m[1] != null) {
      tokens.push({ type: 'ENTITY', value: m[1].slice(2, -2).trim() });
    } else if (m[2] != null) {
      tokens.push({ type: 'VAR', value: m[3].trim() });
    } else if (m[4] != null) {
      tokens.push({ type: 'STAT', value: m[4].slice(1, -1).trim() });
    } else if (m[5] != null) {
      tokens.push({ type: 'NUMBER', value: parseFloat(m[5]) });
    } else if (m[6] != null) {
      tokens.push({ type: 'STRING', value: m[7] });
    } else if (m[8] != null) {
      tokens.push({ type: 'OP', value: m[8] });
    } else if (m[9] != null) {
      tokens.push({ type: 'IS_LINKED_TO' });
    } else if (m[10] != null) {
      tokens.push({ type: 'IS_IN' });
    } else if (m[11] != null) {
      tokens.push({ type: 'HAS' });
    } else if (m[12] != null) {
      tokens.push({ type: 'AND' });
    } else if (m[13] != null) {
      tokens.push({ type: 'OR' });
    } else if (m[14] != null) {
      tokens.push({ type: 'NOT' });
    } else if (m[15] != null) {
      tokens.push({ type: 'ELSE' });
    } else if (m[16] != null) {
      tokens.push({ type: 'IDENT', value: m[16] });
    }
  }

  const trailing = input.slice(expectedPos);
  if (trailing.trim() !== '') {
    throw new ConditionParseError(`unexpected trailing character(s): ${JSON.stringify(trailing.trim())}`);
  }

  tokens.push({ type: 'EOF' });
  return tokens;
}

class ConditionEvaluator {
  private tokens: CToken[];
  private pos = 0;

  constructor(
    private readonly input: string,
    private readonly ctx: ExecutionContext,
  ) {
    this.tokens = tokenise(input);
  }

  private peek(): CToken {
    return this.tokens[this.pos];
  }

  private advance(): CToken {
    const t = this.tokens[this.pos];
    if (t.type !== 'EOF') this.pos++;
    return t;
  }

  parseCondition(): Kleene {
    const v = this.parseOrExpr();
    if (this.peek().type !== 'EOF') {
      throw new ConditionParseError(`unexpected token: ${JSON.stringify(this.peek())}`);
    }
    return v;
  }

  private parseOrExpr(): Kleene {
    let v = this.parseAndExpr();
    while (this.peek().type === 'OR') {
      this.advance();
      v = kleeneOr(v, this.parseAndExpr());
    }
    return v;
  }

  private parseAndExpr(): Kleene {
    let v = this.parseNotExpr();
    while (this.peek().type === 'AND') {
      this.advance();
      v = kleeneAnd(v, this.parseNotExpr());
    }
    return v;
  }

  private parseNotExpr(): Kleene {
    if (this.peek().type === 'NOT') {
      this.advance();
      return kleeneNot(this.parseNotExpr());
    }
    return this.parsePredicate();
  }

  private parsePredicate(): Kleene {
    if (this.peek().type === 'ELSE') {
      this.advance();
      return 'true';
    }

    const left = this.parseOperand();
    const op = this.peek();

    if (op.type === 'OP') {
      this.advance();
      const right = this.parseOperand();
      return this.compareOperands(left, op.value, right);
    }

    if (op.type === 'HAS') {
      this.advance();
      const right = this.parseOperand();
      if (this.isUnknownOperand(left) || this.isUnknownOperand(right)) return 'unknown';
      return kleeneFromBool(this.checkHas(left, right));
    }
    if (op.type === 'IS_IN') {
      this.advance();
      const right = this.parseOperand();
      if (this.isUnknownOperand(left) || this.isUnknownOperand(right)) return 'unknown';
      return kleeneFromBool(this.checkIsIn(left, right));
    }
    if (op.type === 'IS_LINKED_TO') {
      this.advance();
      const right = this.parseOperand();
      if (this.isUnknownOperand(left) || this.isUnknownOperand(right)) return 'unknown';
      return kleeneFromBool(this.checkIsLinkedTo(left, right));
    }

    if (this.isUnknownOperand(left)) return 'unknown';
    return kleeneFromBool(this.operandTruthy(left));
  }

  private parseOperand(): OperandValue {
    const t = this.peek();

    if (t.type === 'ENTITY') {
      this.advance();
      return { tag: 'entity', label: t.value };
    }
    if (t.type === 'STAT') {
      this.advance();
      return { tag: 'stat', label: t.value };
    }
    if (t.type === 'NUMBER') {
      this.advance();
      return { tag: 'number', v: t.value };
    }
    if (t.type === 'STRING') {
      this.advance();
      return { tag: 'string', v: t.value };
    }
    if (t.type === 'IDENT') {
      this.advance();
      if (this.ctx.bindings && Object.prototype.hasOwnProperty.call(this.ctx.bindings, t.value)) {
        const bound = this.ctx.bindings[t.value];
        if (typeof bound === 'number') {
          if (isTbdSentinel(bound)) return { tag: 'unknown' };
          return { tag: 'number', v: bound };
        }
        if (typeof bound === 'string') {
          if (this.isTbdText(bound)) return { tag: 'unknown' };
          return { tag: 'string', v: bound };
        }
      }
      return { tag: 'string', v: t.value };
    }
    if (t.type === 'VAR') {
      this.advance();
      return this.resolveVar(t.value);
    }

    throw new ConditionParseError(`unexpected token as operand: ${t.type}`);
  }

  private resolveVar(name: string): OperandValue {
    if (name === 'Actor') {
      const v = this.ctx.actor ?? '';
      return { tag: 'string', v };
    }
    if (name === 'Target') {
      const v = this.ctx.target ?? '';
      return { tag: 'string', v };
    }
    if (name === 'Self') {
      const v = this.ctx.self ?? '';
      return { tag: 'string', v };
    }

    const bound = this.ctx.bindings[name];
    if (typeof bound === 'number') {
      if (isTbdSentinel(bound)) return { tag: 'unknown' };
      return { tag: 'number', v: bound };
    }
    if (typeof bound === 'string') {
      if (this.isTbdText(bound)) return { tag: 'unknown' };
      return { tag: 'string', v: bound };
    }

    return { tag: 'string', v: '' };
  }

  private isTbdText(value: string): boolean {
    return /^(?:\[)?(?:TBD|To Be Determined)(?::[^\]]*)?\]?$/i.test(value.trim());
  }

  private isUnknownOperand(op: OperandValue): boolean {
    if (op.tag === 'unknown') return true;
    if (op.tag === 'number' && isTbdSentinel(op.v)) return true;
    if (op.tag === 'string' && this.isTbdText(op.v)) return true;
    return false;
  }

  private operandToScalar(op: OperandValue): number | string {
    switch (op.tag) {
      case 'number':
        return op.v;
      case 'string':
        return op.v;
      case 'entity':
        return op.label;
      case 'stat':
        return op.label;
      case 'unknown':
        return '';
    }
  }

  private operandTruthy(op: OperandValue): boolean {
    const s = this.operandToScalar(op);
    if (typeof s === 'number') return s !== 0;
    return s !== '';
  }

  private compareOperands(left: OperandValue, op: string, right: OperandValue): Kleene {
    if (this.isUnknownOperand(left) || this.isUnknownOperand(right)) return 'unknown';
    const l = this.operandToScalar(left);
    const r = this.operandToScalar(right);

    if (typeof l === 'number' && typeof r === 'number') {
      switch (op) {
        case '=':
          return kleeneFromBool(l === r);
        case '!=':
          return kleeneFromBool(l !== r);
        case '<':
          return kleeneFromBool(l < r);
        case '>':
          return kleeneFromBool(l > r);
        case '<=':
          return kleeneFromBool(l <= r);
        case '>=':
          return kleeneFromBool(l >= r);
      }
    }

    const ls = String(l);
    const rs = String(r);
    switch (op) {
      case '=':
        return kleeneFromBool(ls === rs);
      case '!=':
        return kleeneFromBool(ls !== rs);
      case '<':
        return kleeneFromBool(ls < rs);
      case '>':
        return kleeneFromBool(ls > rs);
      case '<=':
        return kleeneFromBool(ls <= rs);
      case '>=':
        return kleeneFromBool(ls >= rs);
    }
    return 'false';
  }

  private checkHas(left: OperandValue, right: OperandValue): boolean {
    const item = String(this.operandToScalar(right));
    if (this.ctx.topologyLookup) {
      const owner = String(this.operandToScalar(left) || this.ctx.actor || this.ctx.self || '');
      if (owner && this.ctx.topologyLookup.hasChild(owner, item)) return true;
      if (this.ctx.actor && this.ctx.topologyLookup.hasChild(this.ctx.actor, item)) return true;
      if (this.ctx.self && this.ctx.topologyLookup.hasChild(this.ctx.self, item)) return true;
    }
    const inv = this.ctx.actorInventory ?? [];
    return inv.includes(item);
  }

  private checkIsIn(left: OperandValue, right: OperandValue): boolean {
    const item = String(this.operandToScalar(left));
    const collection = String(this.operandToScalar(right));
    if (this.ctx.topologyLookup && this.ctx.topologyLookup.isInContainer(item, collection)) {
      return true;
    }
    const inv = this.ctx.actorInventory ?? [];
    return inv.includes(item) || item === collection;
  }

  private checkIsLinkedTo(left: OperandValue, right: OperandValue): boolean {
    const target = String(this.operandToScalar(right));
    if (this.ctx.topologyLookup) {
      const source = String(this.operandToScalar(left) || this.ctx.actor || this.ctx.self || '');
      if (source && this.ctx.topologyLookup.isLinkedTo(source, target)) return true;
      if (this.ctx.actor && this.ctx.topologyLookup.isLinkedTo(this.ctx.actor, target)) return true;
      if (this.ctx.self && this.ctx.topologyLookup.isLinkedTo(this.ctx.self, target)) return true;
    }
    const links = this.ctx.actorLinks ?? [];
    return links.includes(target);
  }
}

export function evaluateCondition(conditionText: string, ctx: ExecutionContext): ConditionResult {
  if (!conditionText.trim()) {
    return { value: false, kleene: 'false', error: { type: 'parse_error', message: 'empty condition' } };
  }
  try {
    const evaluator = new ConditionEvaluator(conditionText, ctx);
    const kleene = evaluator.parseCondition();
    return { value: kleene === 'true', kleene };
  } catch (err) {
    if (err instanceof ConditionParseError) {
      return { value: false, kleene: 'false', error: { type: 'parse_error', message: err.message } };
    }
    return { value: false, kleene: 'false', error: { type: 'runtime_error', message: String(err) } };
  }
}

export function evaluateToken(
  token: Extract<LoreToken, { kind: 'conditional' | 'dialogue' }>,
  ctx: ExecutionContext,
): ConditionResult {
  const conditionText = token.kind === 'conditional' ? token.condition : token.quote;
  return evaluateCondition(conditionText, ctx);
}
