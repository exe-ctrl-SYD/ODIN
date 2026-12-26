// @target: /packages/core/src/cognition/loreScriptCompiler.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Compile domain-general LoreScript v4.1+ cognitive blocks (@TASK, @METHOD, @STORYLET, @FUZZY, @BAYES, @CONSTRAINT) into executable Unified Core specs.

import type { FactEffect, FactPredicate, FactValue } from '../sim/contracts';
import type { FieldVisibility, NodeContainmentState } from '../persistence/store';
import { defaultPermsForBoundaryState } from '../ucs/cognitiveNodeSchema';
import {
  compileLoreScriptGoapActions,
  parseFactEffectToken,
  parseFactPredicateToken,
  parseFactScalar,
  splitClauseList,
  type CompiledLoreGoapAction,
} from '../sim/abilityCompiler';
import type { BayesNodeDef } from './bayesian';
import type {
  CognitivePolarity,
  CognitivePrimitiveDef,
  CognitivePrimitiveFamily,
} from './cognitiveOntology';
import type { CspConstraintDef, CspProblem, CspVariableDef } from './cspWfc';
import type { FuzzyHedgeKind, FuzzyRuleDef, FuzzyTermDef, FuzzyTrapezoid } from './fuzzy';
import type { HtnDomain, HtnMethodDef, HtnTaskDef } from './htn';
import type { ReteCondition } from './rete';
import type { StoryletDef } from './storylets';

export interface CompiledScopeBoundary {
  readonly id: string;
  readonly state: NodeContainmentState;
  readonly epistemicPermMilli: number;
  readonly causalPermMilli: number;
  readonly kineticPermMilli: number;
  readonly physicalPermMilli: number;
  readonly clearance: FieldVisibility;
  readonly shadowGated: boolean;
  readonly summaryDigest?: string;
}

export interface CompiledTraitDef {
  readonly id: string;
  readonly addComponents: readonly string[];
  readonly removeComponents: readonly string[];
  readonly attrBindings: Readonly<Record<string, FactValue>>;
}

export interface CompiledTagsetDef {
  readonly id: string;
  readonly packId?: string;
  readonly tags: readonly string[];
}

export interface CompiledTraceDef {
  readonly id: string;
  readonly provenance?: string;
  readonly entries: readonly string[];
  readonly stimuli: ReadonlyArray<{ id: string; deltaPpm: number }>;
}

export interface CompiledFsmTransition {
  readonly from: string;
  readonly to: string;
  readonly guard: string;
  readonly actions: readonly string[];
}

export interface CompiledFsmDef {
  readonly id: string;
  readonly initial: string;
  readonly transitions: readonly CompiledFsmTransition[];
}

export interface CompiledReactiveRuleDef {
  readonly id: string;
  readonly scope: 'edge' | 'level';
  readonly eventName?: string;
  readonly guardText: string;
  readonly conditions: readonly ReteCondition[];
  readonly actions: readonly string[];
}

export interface UnifiedLoreScriptBundle {
  readonly actions: CompiledLoreGoapAction[];
  readonly htnDomain: HtnDomain;
  readonly storylets: StoryletDef[];
  readonly fuzzyRules: FuzzyRuleDef[];
  readonly bayesNodes: BayesNodeDef[];
  readonly constraintProblems: CspProblem[];
  readonly rspPrimitives: CognitivePrimitiveDef[];
  readonly rspInitialStimuli: Array<{ id: string; deltaPpm: number }>;
  readonly scopes: CompiledScopeBoundary[];
  readonly traits: CompiledTraitDef[];
  readonly tagsets: CompiledTagsetDef[];
  readonly traces: CompiledTraceDef[];
  readonly fsms: CompiledFsmDef[];
  readonly reactiveRules: CompiledReactiveRuleDef[];
}

interface ParsedDirectiveBlock {
  readonly kind:
    | 'TASK'
    | 'METHOD'
    | 'STORYLET'
    | 'FUZZY'
    | 'BAYES'
    | 'CONSTRAINT'
    | 'RSP'
    | 'SCOPE'
    | 'TRAIT'
    | 'TAGSET'
    | 'TRACE'
    | 'FSM';
  readonly id: string;
  readonly title?: string;
  readonly headerTail?: string;
  readonly body: string;
}

function scanDirectiveBlocks(source: string): ParsedDirectiveBlock[] {
  if (!source || typeof source !== 'string') return [];
  const blocks: ParsedDirectiveBlock[] = [];
  const headerRe =
    /@(?:(TASK|METHOD|STORYLET|FUZZY|BAYES|CONSTRAINT|RSP)\s*:\s*([A-Za-z0-9_.:-]+)|(SCOPE|TRAIT|TAGSET|TRACE|FSM)(?=[:\s\{])(?:\s*:\s*([A-Za-z0-9_.:-]+))?)([^\{\n]*)\{/g;
  let m: RegExpExecArray | null;

  while ((m = headerRe.exec(source)) !== null) {
    const kind = (m[1] ?? m[3]) as ParsedDirectiveBlock['kind'];
    const id = (m[2] ?? m[4])?.trim() || `${kind.toLowerCase()}_${blocks.length + 1}`;
    const headerTail = (m[5] ?? '').trim();
    const titleMatch = /\x22([^\x22]+)\x22/.exec(headerTail);
    const title = titleMatch?.[1]?.trim();
    const openBraceIdx = m.index + m[0].length - 1;

    let depth = 0;
    let inQuotes: string | null = null;
    let closeBraceIdx = -1;
    for (let i = openBraceIdx; i < source.length; i += 1) {
      const ch = source[i];
      if ((ch === '"' || ch === "'") && source[i - 1] !== '\\') {
        if (inQuotes === ch) inQuotes = null;
        else if (!inQuotes) inQuotes = ch;
        continue;
      }
      if (inQuotes) continue;
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          closeBraceIdx = i;
          break;
        }
      }
    }

    if (closeBraceIdx === -1) continue;
    blocks.push({
      kind,
      id,
      title,
      ...(headerTail ? { headerTail } : {}),
      body: source.slice(openBraceIdx + 1, closeBraceIdx),
    });
    headerRe.lastIndex = closeBraceIdx + 1;
  }

  return blocks;
}

function splitTopLevelBodyEntries(body: string): string[] {
  const entries: string[] = [];
  let buf = '';
  let quote: string | null = null;
  let depth = 0;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '\r') continue;
    if ((ch === '"' || ch === "'") && body[i - 1] !== '\\') {
      if (quote === ch) quote = null;
      else if (!quote) quote = ch;
      buf += ch;
      continue;
    }
    if (!quote) {
      if (ch === '[' || ch === '{' || ch === '(') depth += 1;
      else if ((ch === ']' || ch === '}' || ch === ')') && depth > 0) depth -= 1;
      if (ch === '\n' || ((ch === ',' || ch === ';') && depth === 0)) {
        const clean = buf.trim();
        if (clean) entries.push(clean);
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  const tail = buf.trim();
  if (tail) entries.push(tail);
  return entries;
}

function splitSemicolonOrNewlineEntries(body: string): string[] {
  const entries: string[] = [];
  let buf = '';
  let quote: string | null = null;
  let depth = 0;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '\r') continue;
    if ((ch === '"' || ch === "'") && body[i - 1] !== '\\') {
      if (quote === ch) quote = null;
      else if (!quote) quote = ch;
      buf += ch;
      continue;
    }
    if (!quote) {
      if (ch === '[' || ch === '{' || ch === '(') depth += 1;
      else if ((ch === ']' || ch === '}' || ch === ')') && depth > 0) depth -= 1;
      if (ch === '\n' || (ch === ';' && depth === 0)) {
        const clean = buf.trim();
        if (clean) entries.push(clean);
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  const tail = buf.trim();
  if (tail) entries.push(tail);
  return entries;
}

function parseBodyKeyValues(body: string): Array<{ key: string; value: string }> {
  const out: Array<{ key: string; value: string }> = [];
  for (const rawLine of splitSemicolonOrNewlineEntries(body)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx < 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();
    out.push({ key, value });
  }
  return out;
}

function parseTopLevelBodyKeyValues(body: string): Array<{ key: string; value: string }> {
  const out: Array<{ key: string; value: string }> = [];
  for (const rawEntry of splitTopLevelBodyEntries(body)) {
    const line = rawEntry.trim();
    if (!line || line.startsWith('//')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx < 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();
    out.push({ key, value });
  }
  return out;
}

function parseReteConditionClause(raw: string): ReteCondition | null {
  let s = raw.trim();
  if (!s) return null;

  const isTbdFn = /^is_tbd\s*\(\s*\$?([A-Za-z_][A-Za-z0-9_.:-]*)\s*\)$/i.exec(s);
  if (isTbdFn) return { key: isTbdFn[1], op: 'is_tbd' };

  const notTbdFn = /^not_tbd\s*\(\s*\$?([A-Za-z_][A-Za-z0-9_.:-]*)\s*\)$/i.exec(s);
  if (notTbdFn) return { key: notTbdFn[1], op: 'not_tbd' };

  const postfixIsTbd = /^\$?([A-Za-z_][A-Za-z0-9_.:-]*)\s+is\s+tbd$/i.exec(s);
  if (postfixIsTbd) return { key: postfixIsTbd[1], op: 'is_tbd' };

  const postfixNotTbd = /^\$?([A-Za-z_][A-Za-z0-9_.:-]*)\s+is\s+not\s+tbd$/i.exec(s);
  if (postfixNotTbd) return { key: postfixNotTbd[1], op: 'not_tbd' };

  const negMatch = /^(?:!|not\s+)\$?([A-Za-z_][A-Za-z0-9_.:-]*)$/i.exec(s);
  if (negMatch) return { key: negMatch[1], op: 'falsy' };

  if (s.startsWith('$')) s = s.slice(1);
  const cmpMatch = /^\$?([A-Za-z_][A-Za-z0-9_.:-]*)\s*(==|!=|>=|<=|=|>|<)\s*(.+)$/.exec(s);
  if (cmpMatch) {
    const key = cmpMatch[1];
    const opRaw = cmpMatch[2];
    const scalar = parseFactScalar(cmpMatch[3]);
    if (scalar === null) return null;
    const op: ReteCondition['op'] =
      opRaw === '==' || opRaw === '='
        ? 'eq'
        : opRaw === '!='
          ? 'neq'
          : opRaw === '>='
            ? 'gte'
            : opRaw === '<='
              ? 'lte'
              : opRaw === '>'
                ? 'gt'
                : 'lt';
    return { key, op, value: scalar };
  }

  const identMatch = /^\$?([A-Za-z_][A-Za-z0-9_.:-]*)$/.exec(s);
  if (identMatch) return { key: identMatch[1], op: 'truthy' };
  return null;
}

export function compileLoreScriptHtnTasks(source: string): HtnDomain {
  const blocks = scanDirectiveBlocks(source);
  const actions = compileLoreScriptGoapActions(source);
  const tasks: Record<string, HtnTaskDef> = Object.create(null);
  const methodsByTask = new Map<string, HtnMethodDef[]>();

  for (const blk of blocks) {
    if (blk.kind === 'TASK') {
      let label = blk.title ?? blk.id;
      let domain = 'general';
      for (const { key, value } of parseBodyKeyValues(blk.body)) {
        if (key === 'name' || key === 'label') label = String(parseFactScalar(value));
        else if (key === 'domain') domain = String(parseFactScalar(value));
      }
      tasks[blk.id] = { id: blk.id, label, domain, methods: [] };
    }
  }

  for (const blk of blocks) {
    if (blk.kind !== 'METHOD') continue;
    let taskId = '';
    let priority = 10;
    const preconditions: FactPredicate[] = [];
    let subtasks: string[] = [];

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'task') {
        taskId = String(parseFactScalar(value));
      } else if (key === 'priority') {
        const p = Number(value);
        if (Number.isFinite(p)) priority = Math.trunc(p);
      } else if (key === 'pre' || key === 'precondition' || key === 'preconditions') {
        for (const clause of splitClauseList(value)) {
          const pred = parseFactPredicateToken(clause);
          if (pred) preconditions.push(pred);
        }
      } else if (key === 'subtasks' || key === 'tasks' || key === 'steps') {
        subtasks = value
          .replace(/^\[/, '')
          .replace(/\]$/, '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    if (!taskId) continue;
    if (!Object.prototype.hasOwnProperty.call(tasks, taskId)) {
      tasks[taskId] = { id: taskId, methods: [] };
    }
    let list = methodsByTask.get(taskId);
    if (!list) {
      list = [];
      methodsByTask.set(taskId, list);
    }
    list.push({ id: blk.id, taskId, priority, preconditions, subtasks });
  }

  for (const [taskId, list] of methodsByTask.entries()) {
    const existing = tasks[taskId];
    tasks[taskId] = { ...existing, methods: list };
  }

  return { tasks, primitives: actions };
}

export function compileLoreScriptStorylets(source: string): StoryletDef[] {
  const blocks = scanDirectiveBlocks(source);
  const out: StoryletDef[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'STORYLET') continue;
    let title = blk.title ?? blk.id;
    let domain = 'general';
    const tags: string[] = [];
    const prerequisites: ReteCondition[] = [];
    let baseUrgencyMilli = 500;
    let cooldownTicks = 0;
    let maxTriggers = 0;
    let exclusiveGroup: string | undefined;
    let tensionDeltaMilli = 0;
    let taskId: string | undefined;
    const effects: FactEffect[] = [];
    const payload: Record<string, unknown> = Object.create(null);

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'title' || key === 'name') {
        title = String(parseFactScalar(value));
      } else if (key === 'domain') {
        domain = String(parseFactScalar(value));
      } else if (key === 'tags') {
        for (const t of value.split(',').map((s) => s.trim()).filter(Boolean)) {
          tags.push(t.replace(/^#/, ''));
        }
      } else if (key === 'when' || key === 'pre' || key === 'prerequisites') {
        for (const clause of splitClauseList(value)) {
          const cond = parseReteConditionClause(clause);
          if (cond) prerequisites.push(cond);
        }
      } else if (key === 'urgency' || key === 'urgency_milli') {
        const n = Number(value);
        if (Number.isFinite(n)) baseUrgencyMilli = Math.trunc(n);
      } else if (key === 'cooldown' || key === 'cooldown_ticks') {
        const n = Number(value);
        if (Number.isFinite(n) && n >= 0) cooldownTicks = Math.trunc(n);
      } else if (key === 'max_triggers') {
        const n = Number(value);
        if (Number.isFinite(n) && n >= 0) maxTriggers = Math.trunc(n);
      } else if (key === 'group' || key === 'exclusive_group') {
        exclusiveGroup = String(parseFactScalar(value));
      } else if (key === 'tension' || key === 'tension_delta') {
        const n = Number(value);
        if (Number.isFinite(n)) tensionDeltaMilli = Math.trunc(n);
      } else if (key === 'task' || key === 'task_id') {
        taskId = String(parseFactScalar(value));
      } else if (key === 'eff' || key === 'effect' || key === 'effects') {
        for (const clause of splitClauseList(value)) {
          const eff = parseFactEffectToken(clause);
          if (eff) effects.push(eff);
        }
      } else {
        payload[key] = parseFactScalar(value);
      }
    }

    out.push({
      id: blk.id,
      title,
      domain,
      tags,
      prerequisites,
      baseUrgencyMilli,
      cooldownTicks,
      maxTriggers,
      ...(exclusiveGroup ? { exclusiveGroup } : {}),
      tensionDeltaMilli,
      ...(taskId ? { taskId } : {}),
      ...(effects.length > 0 ? { effects } : {}),
      payload,
    });
  }

  return out;
}

function parseCurveNumbers(raw: string): FuzzyTrapezoid | null {
  const parts = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 3) {
    return { a: Math.trunc(parts[0]), b: Math.trunc(parts[1]), c: Math.trunc(parts[1]), d: Math.trunc(parts[2]) };
  }
  if (parts.length >= 4) {
    return { a: Math.trunc(parts[0]), b: Math.trunc(parts[1]), c: Math.trunc(parts[2]), d: Math.trunc(parts[3]) };
  }
  return null;
}

export function compileLoreScriptFuzzyRules(source: string): FuzzyRuleDef[] {
  const blocks = scanDirectiveBlocks(source);
  const rules: FuzzyRuleDef[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'FUZZY') continue;
    let aggregator: 'and' | 'or' = 'and';
    let outputMilli = 500;
    let weightMilli = 1000;
    const terms: FuzzyTermDef[] = [];

    let singleKey = '';
    let singleCurve: FuzzyTrapezoid | null = null;
    let singleHedge: FuzzyHedgeKind = 'none';
    let singleNegated = false;
    let leftShoulder = false;
    let rightShoulder = false;

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'aggregator') {
        aggregator = value.trim().toLowerCase() === 'or' ? 'or' : 'and';
      } else if (key === 'output' || key === 'output_milli') {
        const n = Number(value);
        if (Number.isFinite(n)) outputMilli = Math.trunc(n);
      } else if (key === 'weight' || key === 'weight_milli') {
        const n = Number(value);
        if (Number.isFinite(n)) weightMilli = Math.trunc(n);
      } else if (key === 'key' || key === 'target') {
        singleKey = String(parseFactScalar(value));
      } else if (key === 'curve') {
        singleCurve = parseCurveNumbers(value);
      } else if (key === 'left_shoulder') {
        leftShoulder = parseFactScalar(value) === true;
      } else if (key === 'right_shoulder') {
        rightShoulder = parseFactScalar(value) === true;
      } else if (key === 'hedge') {
        const h = value.trim().toLowerCase();
        if (h === 'very' || h === 'somewhat' || h === 'barely') singleHedge = h;
      } else if (key === 'negated') {
        singleNegated = parseFactScalar(value) === true;
      } else if (key === 'term') {
        // Format: key | a,b,c,d | left/right/none | very/somewhat/barely/none
        const segs = value.split('|').map((s) => s.trim());
        const tKey = segs[0];
        const tCurve = segs[1] ? parseCurveNumbers(segs[1]) : null;
        if (tKey && tCurve) {
          const shoulder = (segs[2] ?? '').toLowerCase();
          const h = (segs[3] ?? 'none').toLowerCase();
          terms.push({
            key: tKey,
            curve: {
              ...tCurve,
              ...(shoulder === 'left' ? { leftShoulder: true } : {}),
              ...(shoulder === 'right' ? { rightShoulder: true } : {}),
            },
            ...(h === 'very' || h === 'somewhat' || h === 'barely' ? { hedge: h } : {}),
          });
        }
      }
    }

    if (singleKey && singleCurve) {
      terms.push({
        key: singleKey,
        curve: {
          ...singleCurve,
          ...(leftShoulder ? { leftShoulder: true } : {}),
          ...(rightShoulder ? { rightShoulder: true } : {}),
        },
        hedge: singleHedge,
        negated: singleNegated,
      });
    }

    if (terms.length > 0) {
      rules.push({
        id: blk.id,
        aggregator,
        terms,
        outputMilli,
        weightMilli,
      });
    }
  }

  return rules;
}

export function compileLoreScriptBayesNodes(source: string): BayesNodeDef[] {
  const blocks = scanDirectiveBlocks(source);
  const nodes: BayesNodeDef[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'BAYES') continue;
    let states: string[] = [];
    let parents: string[] = [];
    let cptMilli: number[] = [];

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'states') {
        states = value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (key === 'parents') {
        const clean = value.trim();
        if (clean && clean.toLowerCase() !== 'none') {
          parents = clean
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      } else if (key === 'cpt' || key === 'cpt_milli') {
        cptMilli = value
          .split(/[|,;\s]+/)
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n))
          .map((n) => Math.trunc(n));
      }
    }

    if (states.length >= 2 && cptMilli.length > 0) {
      nodes.push({ id: blk.id, states, parents, cptMilli });
    }
  }

  return nodes;
}

function parseTuplePairs(raw: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  const re = /\(\s*([^,)]+)\s*,\s*([^)]+)\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    pairs.push([String(parseFactScalar(m[1])), String(parseFactScalar(m[2]))]);
  }
  return pairs;
}

export function compileLoreScriptConstraints(source: string): CspProblem[] {
  const blocks = scanDirectiveBlocks(source);
  const problems: CspProblem[] = [];

  const splitPairArgs = (raw: string): string[] => {
    const sep = raw.includes(',') ? ',' : raw.includes('=') ? '=' : '|';
    return raw
      .split(sep)
      .map((s) => String(parseFactScalar(s)))
      .filter(Boolean);
  };

  for (const blk of blocks) {
    if (blk.kind !== 'CONSTRAINT') continue;
    const varMap = new Map<string, { domain: string[]; weightsMilli?: number[] }>();
    const constraints: CspConstraintDef[] = [];

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'var') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vName = value.slice(0, eqIdx).trim();
          const dom = value
            .slice(eqIdx + 1)
            .split(',')
            .map((s) => String(parseFactScalar(s)))
            .filter(Boolean);
          varMap.set(vName, { domain: dom });
        }
      } else if (key === 'group') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vars = value
            .slice(0, eqIdx)
            .split(',')
            .map((s) => String(parseFactScalar(s)))
            .filter(Boolean);
          const dom = value
            .slice(eqIdx + 1)
            .split(',')
            .map((s) => String(parseFactScalar(s)))
            .filter(Boolean);
          for (const vName of vars) {
            varMap.set(vName, { domain: [...dom] });
          }
          if (vars.length >= 2) {
            constraints.push({ kind: 'all_different', variables: vars });
          }
        }
      } else if (key === 'weights') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vName = value.slice(0, eqIdx).trim();
          const existing = varMap.get(vName);
          if (existing) {
            existing.weightsMilli = value
              .slice(eqIdx + 1)
              .split(',')
              .map((s) => Math.trunc(Number(s.trim())))
              .filter((n) => Number.isFinite(n));
          }
        }
      } else if (key === 'unary_allow' || key === 'unary_forbid' || key === 'at' || key === 'not_at') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vName = value.slice(0, eqIdx).trim();
          const vals = value
            .slice(eqIdx + 1)
            .split(',')
            .map((s) => String(parseFactScalar(s)))
            .filter(Boolean);
          const kind: 'unary_allow' | 'unary_forbid' =
            key === 'at' || key === 'unary_allow' ? 'unary_allow' : 'unary_forbid';
          constraints.push({ kind, variable: vName, values: vals });
        }
      } else if (key === 'all_different') {
        const vars = value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (vars.length >= 2) constraints.push({ kind: 'all_different', variables: vars });
      } else if (key === 'not_equal' || key === 'equal' || key === 'same' || key === 'diff') {
        const parts = splitPairArgs(value);
        const kind: 'equal' | 'not_equal' =
          key === 'equal' || key === 'same' ? 'equal' : 'not_equal';
        if (parts.length >= 2) constraints.push({ kind, left: parts[0], right: parts[1] });
      } else if (
        key === 'left_of' ||
        key === 'right_of' ||
        key === 'next_to' ||
        key === 'adjacent' ||
        key === 'before' ||
        key === 'after'
      ) {
        const parts = splitPairArgs(value);
        if (parts.length >= 2) {
          const kind: CspConstraintDef['kind'] =
            key === 'left_of'
              ? 'left_of'
              : key === 'right_of'
                ? 'right_of'
                : key === 'next_to' || key === 'adjacent'
                  ? 'adjacent'
                  : key === 'before'
                    ? 'order_lt'
                    : 'order_gt';
          constraints.push({ kind, left: parts[0], right: parts[1] });
        }
      } else if (key === 'distance') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vars = splitPairArgs(value.slice(0, eqIdx));
          const dist = Math.trunc(Number(value.slice(eqIdx + 1).trim()));
          if (vars.length >= 2 && Number.isFinite(dist)) {
            constraints.push({ kind: 'distance', left: vars[0], right: vars[1], distance: dist });
          }
        }
      } else if (key === 'allow' || key === 'forbid') {
        const eqIdx = value.indexOf('=');
        if (eqIdx > 0) {
          const vars = value.slice(0, eqIdx).split(',').map((s) => s.trim()).filter(Boolean);
          const pairs = parseTuplePairs(value.slice(eqIdx + 1));
          if (vars.length >= 2 && pairs.length > 0) {
            constraints.push({
              kind: key === 'allow' ? 'allowed_pairs' : 'forbidden_pairs',
              left: vars[0],
              right: vars[1],
              pairs,
            });
          }
        }
      }
    }

    const variables: CspVariableDef[] = [];
    for (const [id, entry] of varMap.entries()) {
      variables.push({
        id,
        domain: entry.domain,
        ...(entry.weightsMilli ? { weightsMilli: entry.weightsMilli } : {}),
      });
    }
    problems.push({ variables, constraints });
  }

  return problems;
}

export function compileLoreScriptRspElements(source: string): {
  primitives: CognitivePrimitiveDef[];
  initialStimuli: Array<{ id: string; deltaPpm: number }>;
} {
  const blocks = scanDirectiveBlocks(source);
  const primitives: CognitivePrimitiveDef[] = [];
  const initialStimuli: Array<{ id: string; deltaPpm: number }> = [];

  const splitTagList = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.replace(/^[#@]/, '').trim().toLowerCase())
      .filter(Boolean);

  for (const blk of blocks) {
    if (blk.kind !== 'RSP') continue;
    const normId = blk.id.replace(/^[#@]/, '').trim().toLowerCase();
    let label = blk.title ?? normId;
    let family: CognitivePrimitiveFamily = 'metacognitive';
    let volatilityMilli = 150;
    let bindingMilli = 700;
    let activationEnergyMilli = 350;
    let polarity: CognitivePolarity = '0';
    let catalysts: string[] = [];
    let inhibitors: string[] = [];
    let counterparts: string[] = [];
    let conflicts: string[] = [];
    let requires: string[] = [];
    let implies: string[] = [];
    let description = `Custom LoreScript RSP primitive ${normId}`;
    let initialPpm = 0;

    for (const { key, value } of parseBodyKeyValues(blk.body)) {
      if (key === 'label' || key === 'name') {
        label = String(parseFactScalar(value));
      } else if (key === 'family') {
        const f = String(parseFactScalar(value)).toLowerCase();
        if (f === 'metacognitive' || f === 'epistemic' || f === 'causal' || f === 'relational') {
          family = f;
        }
      } else if (key === 'volatility' || key === 'volatility_milli') {
        const n = Number(value);
        if (Number.isFinite(n)) volatilityMilli = Math.max(0, Math.min(1000, Math.trunc(n)));
      } else if (key === 'binding' || key === 'binding_milli') {
        const n = Number(value);
        if (Number.isFinite(n)) bindingMilli = Math.max(0, Math.min(1000, Math.trunc(n)));
      } else if (key === 'activation' || key === 'activation_milli' || key === 'ea') {
        const n = Number(value);
        if (Number.isFinite(n)) activationEnergyMilli = Math.max(0, Math.min(1000, Math.trunc(n)));
      } else if (key === 'polarity') {
        const pVal = String(parseFactScalar(value));
        if (pVal === '+' || pVal === '-' || pVal === '0' || pVal === '+/-') polarity = pVal;
      } else if (key === 'catalysts') {
        catalysts = splitTagList(value);
      } else if (key === 'inhibitors') {
        inhibitors = splitTagList(value);
      } else if (key === 'counterparts') {
        counterparts = splitTagList(value);
      } else if (key === 'conflicts') {
        conflicts = splitTagList(value);
      } else if (key === 'requires') {
        requires = splitTagList(value);
      } else if (key === 'implies') {
        implies = splitTagList(value);
      } else if (key === 'description' || key === 'desc') {
        description = String(parseFactScalar(value));
      } else if (key === 'ppm' || key === 'stimulate') {
        const n = Number(value);
        if (Number.isFinite(n) && n > 0) initialPpm = Math.trunc(n);
      }
    }

    primitives.push({
      id: normId,
      tag: `#${normId}`,
      label,
      family,
      volatilityMilli,
      bindingMilli,
      activationEnergyMilli,
      polarity,
      catalysts,
      inhibitors,
      counterparts,
      conflicts,
      requires,
      implies,
      description,
    });
    if (initialPpm > 0) {
      initialStimuli.push({ id: normId, deltaPpm: initialPpm });
    }
  }

  return { primitives, initialStimuli };
}

function parseScopePermValue(raw: string): number | undefined {
  const s = String(raw ?? '').split('//')[0].trim();
  if (!s) return undefined;
  if (s.endsWith('%')) {
    const n = Number(s.slice(0, -1).trim());
    return Number.isFinite(n) ? Math.max(0, Math.min(1000, Math.round(n * 10))) : undefined;
  }
  const hasDecimal = s.includes('.');
  const n = Number(s);
  if (!Number.isFinite(n)) return undefined;
  if (n <= 0) return 0;
  if (hasDecimal && n <= 1) return Math.round(n * 1000);
  return Math.min(1000, Math.round(n));
}

export function compileLoreScriptScopeBoundaries(source: string): CompiledScopeBoundary[] {
  const blocks = scanDirectiveBlocks(source);
  const out: CompiledScopeBoundary[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'SCOPE') continue;
    let state: NodeContainmentState = 'open';
    let epistemicOverride: number | undefined;
    let causalOverride: number | undefined;
    let kineticOverride: number | undefined;
    let physicalOverride: number | undefined;
    let clearance: FieldVisibility = 'public';
    let shadowGated = false;
    let summaryDigest = blk.title;

    for (const { key, value } of parseTopLevelBodyKeyValues(blk.body)) {
      const cleanVal = value.split('//')[0].trim();
      if (!cleanVal) continue;
      if (key === 'state' || key === 'containment' || key === 'containment_state') {
        const s = String(parseFactScalar(cleanVal)).toLowerCase();
        if (s === 'open' || s === 'sealed' || s === 'isolated' || s === 'breached' || s === 'abstract') {
          state = s;
        } else {
          state = 'sealed';
        }
      } else if (key === 'epistemic_perm' || key === 'epistemic_perm_milli' || key === 'epistemic') {
        epistemicOverride = parseScopePermValue(cleanVal);
      } else if (key === 'causal_perm' || key === 'causal_perm_milli' || key === 'causal') {
        causalOverride = parseScopePermValue(cleanVal);
      } else if (key === 'kinetic_perm' || key === 'kinetic_perm_milli' || key === 'kinetic') {
        kineticOverride = parseScopePermValue(cleanVal);
      } else if (key === 'physical_perm' || key === 'physical_perm_milli' || key === 'physical' || key === 'permeability') {
        physicalOverride = parseScopePermValue(cleanVal);
      } else if (key === 'clearance' || key === 'visibility') {
        const v = String(parseFactScalar(cleanVal)).toLowerCase();
        if (v === 'public' || v === 'open') {
          clearance = 'public';
        } else if (v === 'restricted' || v === 'hidden' || v === 'top_secret' || v === 'secret') {
          clearance = 'hidden';
        } else if (v === 'author-only' || v === 'author') {
          clearance = 'author-only';
        } else if (v === 'known-to-related' || v === 'related' || v === 'guild') {
          clearance = 'known-to-related';
        } else {
          clearance = 'hidden';
        }
      } else if (key === 'shadow' || key === 'shadow_gated') {
        shadowGated = parseFactScalar(cleanVal) === true;
      } else if (key === 'summary' || key === 'summary_digest' || key === 'digest') {
        summaryDigest = String(parseFactScalar(cleanVal));
      }
    }

    const base = defaultPermsForBoundaryState(state);
    out.push({
      id: blk.id,
      state,
      epistemicPermMilli: epistemicOverride ?? base.epistemicPermMilli,
      causalPermMilli: causalOverride ?? base.causalPermMilli,
      kineticPermMilli: kineticOverride ?? base.kineticPermMilli,
      physicalPermMilli: physicalOverride ?? base.physicalPermMilli,
      clearance,
      shadowGated,
      ...(summaryDigest ? { summaryDigest } : {}),
    });
  }

  return out;
}

export function compileLoreScriptTraits(source: string): CompiledTraitDef[] {
  const blocks = scanDirectiveBlocks(source);
  const out: CompiledTraitDef[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'TRAIT') continue;
    const addComponents: string[] = [];
    const removeComponents: string[] = [];
    const attrBindings: Record<string, FactValue> = Object.create(null);

    for (const rawEntry of splitTopLevelBodyEntries(blk.body)) {
      const line = rawEntry.split('//')[0].trim();
      if (!line) continue;
      if (line.startsWith('+')) {
        const comp = line.slice(1).trim();
        if (comp && !addComponents.includes(comp)) addComponents.push(comp);
        continue;
      }
      if (line.startsWith('-')) {
        const comp = line.slice(1).trim();
        if (comp && !removeComponents.includes(comp)) removeComponents.push(comp);
        continue;
      }
      const varMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(line);
      if (varMatch) {
        const rawRhs = varMatch[2].trim();
        const unwrapped =
          rawRhs.startsWith('[') && rawRhs.endsWith(']') && !/^\[(?:TBD|To Be Determined)/i.test(rawRhs)
            ? rawRhs.slice(1, -1).trim()
            : rawRhs;
        attrBindings[varMatch[1].trim()] = parseFactScalar(unwrapped);
        continue;
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const k = line.slice(0, colonIdx).trim();
        const kLow = k.toLowerCase();
        const v = line.slice(colonIdx + 1).trim();
        if (kLow === 'addcomponents' || kLow === 'add_components' || kLow === 'add') {
          const inner = v.startsWith('[') && v.endsWith(']') ? v.slice(1, -1) : v;
          for (const item of splitClauseList(inner)) {
            const cleanComp = String(parseFactScalar(item)).trim();
            if (cleanComp && !addComponents.includes(cleanComp)) addComponents.push(cleanComp);
          }
          continue;
        }
        if (kLow === 'removecomponents' || kLow === 'remove_components' || kLow === 'remove') {
          const inner = v.startsWith('[') && v.endsWith(']') ? v.slice(1, -1) : v;
          for (const item of splitClauseList(inner)) {
            const cleanComp = String(parseFactScalar(item)).trim();
            if (cleanComp && !removeComponents.includes(cleanComp)) removeComponents.push(cleanComp);
          }
          continue;
        }
        if (k) attrBindings[k] = parseFactScalar(v);
      }
    }

    out.push({ id: blk.id, addComponents, removeComponents, attrBindings });
  }

  return out;
}

export function compileLoreScriptTagsets(source: string): CompiledTagsetDef[] {
  const blocks = scanDirectiveBlocks(source);
  const out: CompiledTagsetDef[] = [];
  for (const blk of blocks) {
    if (blk.kind !== 'TAGSET') continue;
    let packId: string | undefined;
    const tags: string[] = [];
    for (const rawEntry of splitTopLevelBodyEntries(blk.body)) {
      const line = rawEntry.split('//')[0].trim();
      if (!line) continue;
      const kvMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/.exec(line);
      if (kvMatch) {
        const k = kvMatch[1].toLowerCase();
        const v = kvMatch[2].trim();
        if (k === 'pack' || k === 'pack_id') packId = String(parseFactScalar(v));
        else if (k === 'tags' || k === 'members') {
          const inner = v.startsWith('[') && v.endsWith(']') ? v.slice(1, -1) : v;
          for (const raw of inner.split(',')) {
            const t = String(parseFactScalar(raw)).replace(/^[#@]/, '').trim().toLowerCase();
            if (t && !tags.includes(t)) tags.push(t);
          }
        }
        continue;
      }
      for (const tok of line.split(/[,\s]+/).filter(Boolean)) {
        if (tok.startsWith('#')) {
          const clean = tok.slice(1).toLowerCase();
          if (clean && !tags.includes(clean)) tags.push(clean);
        }
      }
    }
    out.push({ id: blk.id, ...(packId ? { packId } : {}), tags });
  }
  return out;
}

export function compileLoreScriptTraces(source: string): CompiledTraceDef[] {
  const blocks = scanDirectiveBlocks(source);
  const out: CompiledTraceDef[] = [];
  for (const blk of blocks) {
    if (blk.kind !== 'TRACE') continue;
    let provenance = blk.title;
    const entries: string[] = [];
    const stimuli: Array<{ id: string; deltaPpm: number }> = [];
    for (const rawEntry of splitTopLevelBodyEntries(blk.body)) {
      const line = rawEntry.split('//')[0].trim();
      if (!line) continue;
      const stimMatch = /^stimulate\s*\(\s*#?([A-Za-z_][A-Za-z0-9_]*)\s*,\s*(-?\d+)\s*\)$/i.exec(line);
      if (stimMatch) {
        stimuli.push({ id: stimMatch[1].toLowerCase(), deltaPpm: Math.trunc(Number(stimMatch[2])) });
        continue;
      }
      const kv = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/.exec(line);
      if (kv && (kv[1].toLowerCase() === 'provenance' || kv[1].toLowerCase() === 'source')) {
        provenance = String(parseFactScalar(kv[2]));
        continue;
      }
      if (kv && kv[1].toLowerCase() === 'stimuli') {
        const objRe = /\{[^}]*id\s*:\s*(\x22[^\x22]+\x22|\x27[^\x27]+\x27|#[A-Za-z0-9_]+)[^}]*deltaPpm\s*:\s*(-?\d+)[^}]*\}/gi;
        let sm: RegExpExecArray | null;
        while ((sm = objRe.exec(kv[2])) !== null) {
          const tid = String(parseFactScalar(sm[1])).replace(/^[#@]/, '').trim().toLowerCase();
          const ppm = Math.trunc(Number(sm[2]));
          if (tid && Number.isFinite(ppm)) stimuli.push({ id: tid, deltaPpm: ppm });
        }
        continue;
      }
      if (kv && (kv[1].toLowerCase() === 'tag' || kv[1].toLowerCase() === 'rsp')) {
        const parts = kv[2].split(',').map((s) => s.trim());
        const tid = parts[0].replace(/^[#@]/, '').toLowerCase();
        const ppm = parts[1] ? Math.trunc(Number(parts[1])) : 250_000;
        if (tid && Number.isFinite(ppm)) stimuli.push({ id: tid, deltaPpm: ppm });
        continue;
      }
      entries.push(line);
    }
    out.push({ id: blk.id, ...(provenance ? { provenance } : {}), entries, stimuli });
  }
  return out;
}

export function compileLoreScriptFsms(source: string): CompiledFsmDef[] {
  const blocks = scanDirectiveBlocks(source);
  const out: CompiledFsmDef[] = [];

  for (const blk of blocks) {
    if (blk.kind !== 'FSM') continue;
    const initFromHeader = /initial\s*:\s*([A-Za-z0-9_]+)/i.exec(blk.headerTail ?? '')?.[1];
    let initial = initFromHeader ?? '';
    const transitions: CompiledFsmTransition[] = [];
    let malformed = false;

    for (const rawLine of blk.body.split(/[\r\n;]+/)) {
      const line = rawLine.split('//')[0].trim();
      if (!line) continue;
      if (!initial) {
        const initLine = /^initial\s*:\s*([A-Za-z0-9_]+)$/i.exec(line);
        if (initLine) {
          initial = initLine[1];
          continue;
        }
      }
      const openGuardIdx = line.indexOf('>>[');
      if (openGuardIdx >= 0) {
        const closeGuardIdx = line.indexOf(']', openGuardIdx + 3);
        const endArrow = line.indexOf('>>', openGuardIdx + 3);
        if (closeGuardIdx === -1 || (endArrow !== -1 && closeGuardIdx > endArrow)) {
          malformed = true;
          break;
        }
      }
      const slashIdx = line.indexOf('] /');
      const lastArrow = line.lastIndexOf('>>');
      if (slashIdx >= 0 && lastArrow > slashIdx) {
        if (line.slice(slashIdx + 3, lastArrow).includes(';')) {
          malformed = true;
          break;
        }
      }
      const transMatch = /^\(([^)]+)\)\s*>>\[([^\]]+)\]\s*(?:\/\s*(.+?))?>>\s*\(([^)]+)\)$/.exec(line);
      if (transMatch) {
        transitions.push({
          from: transMatch[1].trim(),
          guard: transMatch[2].trim(),
          actions: transMatch[3] ? splitClauseList(transMatch[3]) : [],
          to: transMatch[4].trim(),
        });
        continue;
      }
      const arrowWhenMatch =
        /^([A-Za-z0-9_]+)\s*->\s*([A-Za-z0-9_]+)\s+when\s+\x22([^\x22]+)\x22(?:\s+do\s+\x22([^\x22]*)\x22)?$/i.exec(line);
      if (arrowWhenMatch) {
        transitions.push({
          from: arrowWhenMatch[1].trim(),
          to: arrowWhenMatch[2].trim(),
          guard: arrowWhenMatch[3].trim(),
          actions: arrowWhenMatch[4] ? splitClauseList(arrowWhenMatch[4]) : [],
        });
        continue;
      }
      if (line.includes('>>')) {
        malformed = true;
        break;
      }
    }

    if (!malformed && transitions.length > 0) {
      out.push({
        id: blk.id,
        initial: initial || transitions[0].from,
        transitions,
      });
    }
  }

  return out;
}

export function compileLoreScriptReactiveRules(source: string): CompiledReactiveRuleDef[] {
  if (!source || typeof source !== 'string') return [];
  const out: CompiledReactiveRuleDef[] = [];
  const normalized = source.replace(/\r\n/g, '\n');
  let blockDepth = 0;
  let ruleSeq = 0;

  for (const rawLine of normalized.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    for (let i = 0; i < trimmed.length; i += 1) {
      if (trimmed[i] === '{') blockDepth += 1;
      else if (trimmed[i] === '}' && blockDepth > 0) blockDepth -= 1;
    }
    if (blockDepth > 0) continue;

    const ruleMatch = /^(?:on\s+\(\(([^)]+)\)\)\s*:\s*)?(when\s+)?\?\s*\[\s*(.+?)\s*\]\s*->\s*(.+)$/.exec(trimmed);
    const simpleOnMatch = !ruleMatch ? /^on\s+\(\(([^)]+)\)\)\s*:\s*(.+)$/.exec(trimmed) : null;

    if (ruleMatch) {
      ruleSeq += 1;
      const eventName = ruleMatch[1]?.trim();
      const scope: 'edge' | 'level' = ruleMatch[2] ? 'edge' : 'level';
      const guardText = ruleMatch[3].trim();
      let actionRaw = ruleMatch[4].trim();
      if (actionRaw.startsWith('[') && actionRaw.endsWith(']')) {
        actionRaw = actionRaw.slice(1, -1);
      }
      const clauses = guardText.split(/\s+\bAND\b\s+|,/i).map((c) => c.trim()).filter(Boolean);
      const conditions: ReteCondition[] = [];
      for (const c of clauses) {
        const cond = parseReteConditionClause(c);
        if (cond) conditions.push(cond);
      }
      out.push({
        id: eventName ? `rule:${eventName}:${ruleSeq}` : `rule:${scope}:${ruleSeq}`,
        scope,
        ...(eventName ? { eventName } : {}),
        guardText,
        conditions,
        actions: splitClauseList(actionRaw),
      });
    } else if (simpleOnMatch) {
      ruleSeq += 1;
      const eventName = simpleOnMatch[1].trim();
      let actionRaw = simpleOnMatch[2].trim();
      if (actionRaw.startsWith('[') && actionRaw.endsWith(']')) {
        actionRaw = actionRaw.slice(1, -1);
      }
      out.push({
        id: `rule:${eventName}:${ruleSeq}`,
        scope: 'level',
        eventName,
        guardText: 'true',
        conditions: [],
        actions: splitClauseList(actionRaw),
      });
    }
  }

  return out;
}

export function compileUnifiedLoreScriptBundle(source: string): UnifiedLoreScriptBundle {
  const actions = compileLoreScriptGoapActions(source);
  const htnDomain = compileLoreScriptHtnTasks(source);
  const storylets = compileLoreScriptStorylets(source);
  const fuzzyRules = compileLoreScriptFuzzyRules(source);
  const bayesNodes = compileLoreScriptBayesNodes(source);
  const constraintProblems = compileLoreScriptConstraints(source);
  const rspCompiled = compileLoreScriptRspElements(source);
  const scopes = compileLoreScriptScopeBoundaries(source);
  const traits = compileLoreScriptTraits(source);
  const tagsets = compileLoreScriptTagsets(source);
  const traces = compileLoreScriptTraces(source);
  const fsms = compileLoreScriptFsms(source);
  const reactiveRules = compileLoreScriptReactiveRules(source);

  return {
    actions,
    htnDomain,
    storylets,
    fuzzyRules,
    bayesNodes,
    constraintProblems,
    rspPrimitives: rspCompiled.primitives,
    rspInitialStimuli: rspCompiled.initialStimuli,
    scopes,
    traits,
    tagsets,
    traces,
    fsms,
    reactiveRules,
  };
}
