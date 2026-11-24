// @target: /packages/linguistics/src/cognitiveBenchmarks.ts [new file] | @lang: typescript | @theory: Neuro-Symbolic Cognitive Benchmarking
// @intent: Multi-organ benchmark engines & synthetic suites for ZebraLogic (CSP/WFC), BABILong 1M-token streaming (FactArena+Rete), Epistemic ToM (BDI+Huginn), PlanBench/Mystery Blocksworld (GOAP/HTN), and CLadder (Bayesian Pearl Rungs 1-3).

import {
  BdiAgentRuntime,
  FactArena,
  FactKind,
  LeanReteEngine,
  MimirAfferentMemory,
  compileAfferentSensoryFrame,
  compileBayesianNetwork,
  compileLoreScriptBayesNodes,
  compileLoreScriptConstraints,
  computeCausalEffectMilli,
  countCspSolutionsUpTo,
  createInMemoryStore,
  evaluateCounterfactual,
  inferPosteriors,
  interveneAndInfer,
  planGoal,
  planHtnTask,
  validateLmProposalAgainstProprioception,
  validateSingleCausalNodeProposal,
  type ActionDefinition,
  type BayesNodeDef,
  type CspConstraintDef,
  type CspProblem,
  type FactEffect,
  type FactPredicate,
  type FactState,
  type HtnDomain,
  type HtnMethodDef,
  type HtnTaskDef,
  type SimulationCycle,
} from '@workspace/core';
import {
  callLoopbackTextModel,
  isLoopbackEndpoint,
  stripReasoningTags,
  type LoopbackApiFormat,
} from './localModelBridge';
import { estimateTokenCount } from './tokenMetrics';

const DEFAULT_MIMIR = new MimirAfferentMemory();

export function getDefaultMimirMemory(): MimirAfferentMemory {
  return DEFAULT_MIMIR;
}

export type BenchmarkSuiteName = 'zebralogic' | 'babilong' | 'tom' | 'planbench' | 'cladder';

export type BenchmarkRunMode =
  | 'deterministic-parser'
  | 'loopback-slm'
  | 'strict-lm-failed'
  | 'cognitive-loop'
  | 'cognitive-loop-failed'
  | 'raw-lm-baseline';

export interface BenchLmOptions {
  useLoopbackModel?: boolean;
  strictLmOnly?: boolean;
  cognitiveLoop?: boolean;
  atomicTransducer?: boolean;
  maxCognitiveTurns?: number;
  rawLmBaseline?: boolean;
  endpointUrl?: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
}

export interface BenchTurnRecord {
  turn: number;
  lmInputTokens: number;
  lmOutputTokens: number;
  lmReply: string;
  diagnostic?: string;
  accepted: boolean;
}

export interface CommonBenchResult {
  suite: BenchmarkSuiteName;
  taskId: string;
  mode: BenchmarkRunMode;
  passed: boolean;
  score: number;
  predicted: unknown;
  expected: unknown;
  rawPromptTokens: number;
  lmInputTokens: number;
  lmOutputTokens: number;
  contextReductionPct: number;
  timingMs: number;
  fallbackReason?: string;
  compiledSpec?: string;
  rawModelReply?: string;
  hallucinatedSymbols?: string[];
  turns?: BenchTurnRecord[];
  details?: Record<string, unknown>;
}

/**
 * Strips `<think>...</think>` blocks and markdown fenced wrappers from LM replies
 * without touching valid symbolic lines inside.
 */
export function stripLmWrappers(raw: string): string {
  const noThink = stripReasoningTags(raw);
  const fenced = /```(?:[a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/m.exec(noThink);
  return (fenced ? fenced[1] : noThink).trim();
}

function normSym(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const DEFAULT_CYCLE: SimulationCycle = {
  contractVersion: 1,
  id: 'bench_cycle',
  index: 1,
  seed: 1337,
  elapsedMs: 0,
};

function canCallLoopback(opts: BenchLmOptions): { ok: true; endpointUrl: string } | { ok: false; reason: string } {
  if (!opts.useLoopbackModel || !opts.endpointUrl) {
    return { ok: false, reason: 'Loopback LM mode requires an active loopback endpoint URL.' };
  }
  if (!isLoopbackEndpoint(opts.endpointUrl)) {
    return {
      ok: false,
      reason: 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).',
    };
  }
  return { ok: true, endpointUrl: opts.endpointUrl };
}

function failModeForOpts(opts: BenchLmOptions): BenchmarkRunMode {
  return opts.cognitiveLoop ? 'cognitive-loop-failed' : 'strict-lm-failed';
}

function successModeForOpts(opts: BenchLmOptions): BenchmarkRunMode {
  return opts.cognitiveLoop ? 'cognitive-loop' : 'loopback-slm';
}

function calcReductionPct(passedOrValid: boolean, rawTokens: number, lmInputTokens: number): number {
  if (!passedOrValid || rawTokens <= 0) return 0;
  return Math.max(0, Math.round((1 - lmInputTokens / rawTokens) * 10000) / 100);
}

// ============================================================================
// BENCHMARK 1: ZEBRALOGIC (CSP / Bitset AC-3 + MRV)
// ============================================================================

export interface ZebraLogicTask {
  id: string;
  title: string;
  houses: number;
  categories: Record<string, string[]>;
  clues: string[];
  groundTruth: Record<string, string>;
}

const ORDINAL_WORDS: Record<string, string> = Object.assign(Object.create(null), {
  first: '1',
  '1st': '1',
  one: '1',
  '1': '1',
  second: '2',
  '2nd': '2',
  two: '2',
  '2': '2',
  third: '3',
  '3rd': '3',
  three: '3',
  '3': '3',
  fourth: '4',
  '4th': '4',
  four: '4',
  '4': '4',
  fifth: '5',
  '5th': '5',
  five: '5',
  '5': '5',
  sixth: '6',
  '6th': '6',
  six: '6',
  '6': '6',
});

function buildZebraAliasMap(task: ZebraLogicTask): {
  baseVars: Array<{ id: string; domain: string[] }>;
  allDiffGroups: string[][];
  aliasToVar: Map<string, string>;
  validVars: Set<string>;
} {
  const houseDomain = Array.from({ length: task.houses }, (_, i) => String(i + 1));
  const baseVars: Array<{ id: string; domain: string[] }> = [];
  const allDiffGroups: string[][] = [];
  const aliasToVar = new Map<string, string>();
  const validVars = new Set<string>();

  for (const catVals of Object.values(task.categories)) {
    const groupVars: string[] = [];
    for (const rawVal of catVals) {
      const id = normSym(rawVal);
      if (!id) continue;
      validVars.add(id);
      groupVars.push(id);
      baseVars.push({ id, domain: [...houseDomain] });
      aliasToVar.set(id, id);
      aliasToVar.set(String(rawVal).trim().toLowerCase(), id);
      aliasToVar.set(id.replace(/_/g, ' '), id);
    }
    if (groupVars.length >= 2) allDiffGroups.push(groupVars);
  }

  return { baseVars, allDiffGroups, aliasToVar, validVars };
}

function buildZebraPromptText(task: ZebraLogicTask): string {
  const lines = [`Puzzle: ${task.title} (${task.houses} houses numbered 1..${task.houses})`, 'Categories:'];
  for (const [cat, vals] of Object.entries(task.categories)) {
    lines.push(`- ${cat}: ${vals.map(normSym).join(', ')}`);
  }
  lines.push('Clues:');
  task.clues.forEach((c, idx) => lines.push(`${idx + 1}. ${c}`));
  return lines.join('\n');
}

function resolveZebraHouseToken(raw: string, houses: number): string | null {
  const low = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (low === 'last') return String(houses);
  if (low === 'middle' || low === 'center') return String(Math.ceil(houses / 2));
  const ord = ORDINAL_WORDS[low];
  if (ord && Number(ord) >= 1 && Number(ord) <= houses) return ord;
  const num = Number(low);
  if (Number.isInteger(num) && num >= 1 && num <= houses) return String(num);
  return null;
}

function matchZebraVarsInSentence(
  clue: string,
  aliasToVar: Map<string, string>,
): Array<{ varId: string; index: number }> {
  const low = ` ${clue.toLowerCase()} `;
  const found: Array<{ varId: string; index: number; len: number }> = [];
  const entries = Array.from(aliasToVar.entries()).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, varId] of entries) {
    if (!alias) continue;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[_\s]+/g, '[_\\s]+');
    const re = new RegExp(`(^|[^a-z0-9_])${escaped}([^a-z0-9_]|$)`, 'i');
    const m = re.exec(low);
    if (m) {
      const idx = m.index + m[1].length;
      const overlaps = found.some((f) => idx < f.index + f.len && idx + alias.length > f.index);
      if (!overlaps && !found.some((f) => f.varId === varId)) {
        found.push({ varId, index: idx, len: alias.length });
      }
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.map(({ varId, index }) => ({ varId, index }));
}

export function parseZebraCluesDeterministic(task: ZebraLogicTask): CspConstraintDef[] {
  const { aliasToVar } = buildZebraAliasMap(task);
  const constraints: CspConstraintDef[] = [];

  for (const rawClue of task.clues) {
    const clue = rawClue.trim();
    const low = clue.toLowerCase();
    const vars = matchZebraVarsInSentence(clue, aliasToVar);

    const distMatch = /(\d+|one|two|three|four)\s+houses?\s+(?:apart|away\s+from|between)/i.exec(low);
    if (distMatch && vars.length >= 2) {
      const n = Number(ORDINAL_WORDS[distMatch[1]] ?? distMatch[1]);
      if (Number.isInteger(n) && n >= 1) {
        const distVal = /between/i.test(distMatch[0]) ? n + 1 : n;
        constraints.push({ kind: 'distance', left: vars[0].varId, right: vars[1].varId, distance: distVal });
        continue;
      }
    }

    if (/(?:immediately|directly)\s+(?:to\s+the\s+)?left\s+of/.test(low) && vars.length >= 2) {
      constraints.push({ kind: 'left_of', left: vars[0].varId, right: vars[1].varId });
      continue;
    }
    if (/(?:immediately|directly)\s+(?:to\s+the\s+)?right\s+of/.test(low) && vars.length >= 2) {
      constraints.push({ kind: 'right_of', left: vars[0].varId, right: vars[1].varId });
      continue;
    }
    if ((/\bsomewhere\s+to\s+the\s+left\s+of\b|\bbefore\b|\bearlier\s+than\b/.test(low)) && vars.length >= 2) {
      constraints.push({ kind: 'order_lt', left: vars[0].varId, right: vars[1].varId });
      continue;
    }
    if ((/\bsomewhere\s+to\s+the\s+right\s+of\b|\bafter\b|\blater\s+than\b/.test(low)) && vars.length >= 2) {
      constraints.push({ kind: 'order_gt', left: vars[0].varId, right: vars[1].varId });
      continue;
    }
    if ((/\bnext\s+to\b|\badjacent\s+to\b|\bbeside\b|\bneighbor(?:ing)?\b/.test(low)) && vars.length >= 2) {
      constraints.push({ kind: 'adjacent', left: vars[0].varId, right: vars[1].varId });
      continue;
    }

    const houseMatch =
      /(?:in|is|at|has|from|on)\s+(?:the\s+)?(first|second|third|fourth|fifth|sixth|last|middle|center|\d+(?:st|nd|rd|th)?)\s+(?:house|platform|position|suite|cottage|dome)|(?:house|platform|position|suite|cottage|dome)\s*(?:#|number\s+)?(\d+)/i.exec(
        low,
      );
    if (houseMatch && vars.length >= 1) {
      const hToken = resolveZebraHouseToken(houseMatch[1] ?? houseMatch[2], task.houses);
      if (hToken) {
        const negated = /\bnot\b|\bneither\b|\bnever\b/.test(low);
        // Bind to variable closest before/at the position phrase when multiple vars appear
        const targetVar = vars.length === 1 ? vars[0].varId : vars[vars.length - 1].varId;
        constraints.push({
          kind: negated ? 'unary_forbid' : 'unary_allow',
          variable: targetVar,
          values: [hToken],
        });
        if (vars.length === 1) continue;
      }
    }

    if (vars.length >= 2) {
      const negated = /\bnot\b|\bdoes\s+not\b|\bdon't\b|\bneither\b|\bdifferent\b/.test(low);
      constraints.push({
        kind: negated ? 'not_equal' : 'equal',
        left: vars[0].varId,
        right: vars[1].varId,
      });
    }
  }

  return constraints;
}

const ZEBRALOGIC_SYSTEM_CONTRACT = [
  'You translate logic grid (Zebra) clues into ONE LoreScript @CONSTRAINT:zebra block.',
  'Houses are integers 1..N (left=1, right=N). The host already enforces all_different within each category.',
  'Output ONLY @CONSTRAINT:zebra { ... } using ONLY exact variable symbols listed in Categories.',
  'Allowed line syntax (one clue per line):',
  '  at: var = 1            (var is in house 1)',
  '  not_at: var = 2        (var is NOT in house 2)',
  '  same: var1, var2       (var1 and var2 are in the same house)',
  '  diff: var1, var2       (var1 and var2 are in different houses)',
  '  left_of: var1, var2    (var1 is immediately left of var2: h(var1) = h(var2) - 1)',
  '  right_of: var1, var2   (var1 is immediately right of var2: h(var1) = h(var2) + 1)',
  '  next_to: var1, var2    (|h(var1) - h(var2)| = 1)',
  '  before: var1, var2     (var1 is somewhere left of var2: h(var1) < h(var2))',
  '  after: var1, var2      (var1 is somewhere right of var2: h(var1) > h(var2))',
  '  distance: var1, var2 = K  (|h(var1) - h(var2)| = K)',
  '',
  'Example:',
  '1. Alice lives in the first house.',
  '2. Alice is directly to the left of the blue house.',
  '3. Bob owns the dog.',
  'Output:',
  '@CONSTRAINT:zebra {',
  '  at: alice = 1',
  '  left_of: alice, blue',
  '  same: bob, dog',
  '}',
  '',
  'Translate EVERY clue carefully into this exact block with no extra commentary.',
].join('\n');

function remapAndAuditZebraConstraints(
  parsedProblems: ReturnType<typeof compileLoreScriptConstraints>,
  aliasToVar: Map<string, string>,
  validVars: Set<string>,
  houses?: number,
): { constraints: CspConstraintDef[]; hallucinated: string[] } {
  const out: CspConstraintDef[] = [];
  const hallucinatedSet = new Set<string>();

  const resolveVar = (raw: string): string | null => {
    const clean = normSym(raw);
    if (validVars.has(clean)) return clean;
    const aliased = aliasToVar.get(raw.trim().toLowerCase()) ?? aliasToVar.get(clean);
    if (aliased && validVars.has(aliased)) return aliased;
    if (raw.trim()) hallucinatedSet.add(raw.trim());
    return null;
  };

  for (const p of parsedProblems) {
    for (const c of p.constraints) {
      if (c.kind === 'unary_allow' || c.kind === 'unary_forbid') {
        const v = resolveVar(c.variable);
        const normVals = houses
          ? c.values
              .map((val) => resolveZebraHouseToken(String(val), houses) ?? String(val))
              .filter(Boolean)
          : [...c.values];
        if (v && normVals.length > 0) out.push({ ...c, variable: v, values: normVals });
      } else if (c.kind === 'all_different') {
        const vs = c.variables.map(resolveVar).filter((x): x is string => Boolean(x));
        if (vs.length >= 2) out.push({ kind: 'all_different', variables: vs });
      } else if (
        c.kind === 'equal' ||
        c.kind === 'not_equal' ||
        c.kind === 'left_of' ||
        c.kind === 'right_of' ||
        c.kind === 'adjacent' ||
        c.kind === 'order_lt' ||
        c.kind === 'order_gt' ||
        c.kind === 'distance'
      ) {
        const l = resolveVar(c.left);
        const r = resolveVar(c.right);
        if (l && r) {
          out.push(
            c.kind === 'distance'
              ? { kind: 'distance', left: l, right: r, distance: c.distance }
              : { kind: c.kind, left: l, right: r },
          );
        }
      } else if (c.kind === 'allowed_pairs' || c.kind === 'forbidden_pairs') {
        const l = resolveVar(c.left);
        const r = resolveVar(c.right);
        if (l && r) out.push({ ...c, left: l, right: r });
      }
    }
  }

  return { constraints: out, hallucinated: Array.from(hallucinatedSet).sort() };
}

function parseRawZebraAssignment(reply: string, task: ZebraLogicTask): Record<string, string> {
  const { aliasToVar } = buildZebraAliasMap(task);
  const assignment: Record<string, string> = Object.create(null);
  const clean = stripLmWrappers(reply);

  try {
    const jsonMatch = /\{[\s\S]*\}/.exec(clean);
    if (jsonMatch) {
      const obj = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      for (const [k, v] of Object.entries(obj)) {
        const varId = aliasToVar.get(normSym(k));
        const houseDirect = resolveZebraHouseToken(String(v), task.houses);
        if (varId && houseDirect) {
          assignment[varId] = houseDirect;
          continue;
        }
        const kHouse = resolveZebraHouseToken(k.replace(/^house[_\s]*/i, ''), task.houses);
        if (kHouse && v && typeof v === 'object') {
          for (const val of Object.values(v as Record<string, unknown>)) {
            const vid = aliasToVar.get(normSym(String(val)));
            if (vid) assignment[vid] = kHouse;
          }
        }
      }
      if (Object.keys(assignment).length > 0) return assignment;
    }
  } catch {
    // Fall through to line-by-line extraction
  }

  for (const line of clean.split(/\r?\n/)) {
    const houseLine = /(?:house|position)\s*(?:#|number\s*)?(\d+)\s*[:\-|]\s*(.+)/i.exec(line);
    if (houseLine && Number(houseLine[1]) >= 1 && Number(houseLine[1]) <= task.houses) {
      const h = houseLine[1];
      const matches = matchZebraVarsInSentence(houseLine[2], aliasToVar);
      for (const m of matches) assignment[m.varId] = h;
      continue;
    }
    const kvLine = /^\s*([A-Za-z0-9_ -]+)\s*[:=]\s*(.+)$/.exec(line);
    if (kvLine) {
      const vid = aliasToVar.get(normSym(kvLine[1]));
      const h = resolveZebraHouseToken(kvLine[2], task.houses);
      if (vid && h) assignment[vid] = h;
    }
  }
  return assignment;
}

function gradeZebraAssignment(
  predicted: Record<string, string>,
  truth: Record<string, string>,
): { exactMatch: boolean; cellAccuracy: number } {
  const keys = Object.keys(truth);
  if (keys.length === 0) return { exactMatch: false, cellAccuracy: 0 };
  let correct = 0;
  for (const k of keys) {
    if (String(predicted[k] ?? '') === String(truth[k])) correct += 1;
  }
  return {
    exactMatch: correct === keys.length,
    cellAccuracy: Math.round((correct / keys.length) * 10000) / 10000,
  };
}

function parseJsonObjectLenient(raw: string): Record<string, unknown> | null {
  const clean = stripLmWrappers(raw).trim();
  if (!clean.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(clean);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractZebraConstraintLines(rawReply: string): string[] {
  const clean = stripLmWrappers(rawReply);
  const directBlocks = compileLoreScriptConstraints(clean);
  if (directBlocks.length > 0) {
    const braceStart = clean.indexOf('{');
    const braceEnd = clean.lastIndexOf('}');
    if (braceStart >= 0 && braceEnd > braceStart) {
      return clean
        .slice(braceStart + 1, braceEnd)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    }
  }
  const lines: string[] = [];
  const lineRe =
    /(?:^|->)\s*((?:at|not_at|unary_allow|unary_forbid|same|diff|equal|not_equal|left_of|right_of|next_to|adjacent|before|after|distance)\s*:\s*[^\r\n]+)/i;
  for (const rawLine of clean.split(/\r?\n/)) {
    const stripped = rawLine.replace(/^\s*(?:\d+[.)]|[-*])\s*/, '').trim();
    const m = lineRe.exec(stripped);
    if (m) lines.push(m[1].trim());
  }
  return lines;
}

function constraintRefsVars(c: CspConstraintDef, conflictSet: Set<string>): boolean {
  if (c.kind === 'unary_allow' || c.kind === 'unary_forbid') return conflictSet.has(c.variable);
  if (c.kind === 'all_different') return c.variables.some((v) => conflictSet.has(v));
  if ('left' in c && 'right' in c) return conflictSet.has(c.left) || conflictSet.has(c.right);
  return false;
}

async function runAtomicZebraTransducer(
  task: ZebraLogicTask,
  opts: BenchLmOptions,
  lbEndpoint: string,
  baseVars: Array<{ id: string; domain: string[] }>,
  hostConstraints: CspConstraintDef[],
  aliasToVar: Map<string, string>,
  validVars: Set<string>,
  rawPromptTokens: number,
  startedAt: number,
): Promise<CommonBenchResult> {
  const sortedValidVars = Array.from(validVars).sort();
  const validList = sortedValidVars.join(', ');
  const zebraJsonSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      op: {
        type: 'string',
        enum: ['at', 'not_at', 'same', 'diff', 'left_of', 'right_of', 'next_to', 'before', 'after', 'distance'],
      },
      left: { type: 'string', enum: sortedValidVars },
      right: { type: 'string', enum: ['', ...sortedValidVars] },
      number: { type: 'integer', minimum: 0, maximum: task.houses },
    },
    required: ['op', 'left', 'right', 'number'],
    additionalProperties: false,
  };
  const atomicSys = [
    'Translate ONE Zebra clue into ONE JSON constraint object {"op","left","right","number"}.',
    `Houses: 1..${task.houses} (first=1, middle=${Math.ceil(task.houses / 2)}, last=${task.houses}).`,
    `Valid left/right symbols ONLY: [${validList}]`,
    'Rules: For at/not_at set right="" and number=house (1..N). For distance set right=other symbol and number=gap. For same/diff/left_of/right_of/next_to/before/after set right=other symbol and number=0.',
    'Examples (abstract p1/p2/d1/c2/c3/p3):',
    '"P1 lives in the first house." -> {"op":"at","left":"p1","right":"","number":1}',
    '"P1 is not in house 2." -> {"op":"not_at","left":"p1","right":"","number":2}',
    '"P1 is directly to the left of C2." -> {"op":"left_of","left":"p1","right":"c2","number":0}',
    '"P2 is directly to the right of P1." -> {"op":"right_of","left":"p2","right":"p1","number":0}',
    '"P2 keeps the D1." -> {"op":"same","left":"p2","right":"d1","number":0}',
    '"C3 is somewhere to the right of P1." -> {"op":"after","left":"c3","right":"p1","number":0}',
    '"P1 is 2 houses away from P3." -> {"op":"distance","left":"p1","right":"p3","number":2}',
  ].join('\n');

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];
  const clueResults: Array<{ clue: string; line: string; constraints: CspConstraintDef[]; pattern: string; op: string }> = [];

  const translateSingleClue = async (
    clue: string,
    extraHint?: string,
  ): Promise<{ ok: true; line: string; constraints: CspConstraintDef[]; pattern: string; op: string } | { ok: false; err: string; reply: string }> => {
    const frame = compileAfferentSensoryFrame(clue, {
      domain: 'zebralogic',
      validSymbols: sortedValidVars,
      aliasToSymbol: aliasToVar,
      houses: task.houses,
      mimir: DEFAULT_MIMIR,
    });
    const clueLeftEnum = frame.entities.length > 0 ? frame.entities : sortedValidVars;
    const isPureUnary = frame.entities.length === 1 && frame.spatialVector.houseNumber !== null;
    const isPureBinary = frame.entities.length >= 2 && frame.spatialVector.houseNumber === null;
    const clueSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        op: {
          type: 'string',
          enum: isPureUnary
            ? ['at', 'not_at']
            : isPureBinary
              ? ['same', 'diff', 'left_of', 'right_of', 'next_to', 'before', 'after', 'distance']
              : ['at', 'not_at', 'same', 'diff', 'left_of', 'right_of', 'next_to', 'before', 'after', 'distance'],
        },
        left: { type: 'string', enum: clueLeftEnum },
        right: {
          type: 'string',
          enum: isPureUnary
            ? ['']
            : isPureBinary
              ? clueLeftEnum
              : ['', ...clueLeftEnum],
        },
        number: { type: 'integer', minimum: 0, maximum: task.houses },
      },
      required: ['op', 'left', 'right', 'number'],
      additionalProperties: false,
    };

    let promptNow = extraHint
      ? `Clue: "${clue}"\nProprioceptive Frame: ${frame.digestLine}\n${extraHint}\nOutput ONE corrected JSON object:`
      : `Clue: "${clue}"\nProprioceptive Frame: ${frame.digestLine}\nOutput ONE JSON constraint object:`;
    let lastErr = '';
    let lastRep = '';

    for (let attempt = 1; attempt <= maxTurns; attempt += 1) {
      const inTok = estimateTokenCount(`${atomicSys}\n${promptNow}`);
      totalIn += inTok;
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lbEndpoint,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: atomicSys,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 64,
        jsonSchema: clueSchema,
      });
      lastRep = rawReply;
      const outTok = estimateTokenCount(rawReply);
      totalOut += outTok;
      const jsonObj = parseJsonObjectLenient(rawReply);
      let lines: string[] = [];
      let jsonSyntaxErr = '';
      let chosenOp = '';
      if (jsonObj && typeof jsonObj.op === 'string') {
        const reflex = validateLmProposalAgainstProprioception(frame, jsonObj);
        if (!reflex.ok && reflex.diagnostic) {
          jsonSyntaxErr = reflex.diagnostic;
        } else {
          const op = jsonObj.op.trim().toLowerCase();
          chosenOp = op;
          const left = typeof jsonObj.left === 'string' ? normSym(jsonObj.left) : '';
          const right = typeof jsonObj.right === 'string' ? normSym(jsonObj.right) : '';
          const num = typeof jsonObj.number === 'number' && Number.isFinite(jsonObj.number) ? Math.trunc(jsonObj.number) : 0;
          if (op === 'at' || op === 'not_at') {
            if (!left) jsonSyntaxErr = 'Missing "left" symbol for positional constraint.';
            else if (num < 1 || num > task.houses) jsonSyntaxErr = `House "number" for ${op} MUST be 1..${task.houses} (got ${num}).`;
            else lines = [`${op}: ${left} = ${num}`];
          } else if (op === 'distance') {
            if (!left || !right || left === right) jsonSyntaxErr = 'distance requires two distinct symbols "left" and "right".';
            else if (num < 1 || num >= task.houses) jsonSyntaxErr = `Distance "number" MUST be 1..${task.houses - 1} (got ${num}).`;
            else lines = [`distance: ${left}, ${right} = ${num}`];
          } else if (['same', 'diff', 'left_of', 'right_of', 'next_to', 'before', 'after'].includes(op)) {
            if (!left || !right || left === right) jsonSyntaxErr = `${op} requires two distinct symbols "left" and "right".`;
            else lines = [`${op}: ${left}, ${right}`];
          } else {
            jsonSyntaxErr = `Unsupported op "${op}".`;
          }
        }
      } else {
        lines = extractZebraConstraintLines(rawReply);
      }
      const wrapped = `@CONSTRAINT:c {\n  ${lines.join('\n  ')}\n}`;
      const compiled = lines.length > 0 ? compileLoreScriptConstraints(wrapped) : [];
      const audited = remapAndAuditZebraConstraints(compiled, aliasToVar, validVars, task.houses);

      if (jsonSyntaxErr) {
        lastErr = jsonSyntaxErr.startsWith('Proprioceptive') ? jsonSyntaxErr : `Compiler Error: ${jsonSyntaxErr}`;
      } else if (lines.length === 0 || audited.constraints.length === 0) {
        lastErr = 'Compiler Error: Output must be ONE constraint (at:, not_at:, same:, diff:, left_of:, right_of:, next_to:, before:, after:, distance:).';
      } else if (audited.hallucinated.length > 0) {
        lastErr = `Compiler Error: Unknown symbol(s) [${audited.hallucinated.join(', ')}]. Valid: [${validList}].`;
      } else {
        turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
        return { ok: true, line: lines.join('; '), constraints: audited.constraints, pattern: frame.normalizedPattern, op: chosenOp };
      }
      turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastErr, accepted: false });
      promptNow = `Clue: "${clue}"\nProprioceptive Frame: ${frame.digestLine}\nPrevious output: ${rawReply}\n${lastErr}\nOutput ONE corrected JSON object:`;
    }
    return { ok: false, err: lastErr, reply: lastRep };
  };

  try {
    for (const clue of task.clues) {
      const res = await translateSingleClue(clue);
      if (!res.ok) {
        return {
          suite: 'zebralogic',
          taskId: task.id,
          mode: failModeForOpts(opts),
          passed: false,
          score: 0,
          predicted: Object.create(null),
          expected: task.groundTruth,
          rawPromptTokens,
          lmInputTokens: totalIn,
          lmOutputTokens: totalOut,
          contextReductionPct: 0,
          timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
          rawModelReply: 'reply' in res ? res.reply : '',
          fallbackReason: `Clue "${clue}" failed: ${'err' in res ? res.err : 'invalid clue'}`,
          turns,
        };
      }
      clueResults.push({ clue, line: res.line, constraints: res.constraints, pattern: res.pattern, op: res.op });
    }

    let countRes = countCspSolutionsUpTo(
      {
        variables: baseVars,
        constraints: [...hostConstraints, ...clueResults.flatMap((r) => r.constraints)],
      },
      2,
    );

    // Self-repair pass: if UNSAT under cognitiveLoop, retry ONLY clues touching conflictVars
    if (countRes.status === 'unsatisfiable' && opts.cognitiveLoop && countRes.conflictVars.length > 0) {
      const conflictSet = new Set(countRes.conflictVars);
      let repaired = 0;
      for (let i = 0; i < clueResults.length && repaired < 4; i += 1) {
        if (clueResults[i].constraints.some((c) => constraintRefsVars(c, conflictSet))) {
          repaired += 1;
          const retry = await translateSingleClue(
            clueResults[i].clue,
            `Solver Diagnostic (UNSAT): Previous "${clueResults[i].line}" conflicted on [${countRes.conflictVars.join(', ')}]. Check direction (left_of vs right_of) and variables.`,
          );
          if (retry.ok) {
            clueResults[i] = { clue: clueResults[i].clue, line: retry.line, constraints: retry.constraints, pattern: retry.pattern, op: retry.op };
          }
        }
      }
      countRes = countCspSolutionsUpTo(
        {
          variables: baseVars,
          constraints: [...hostConstraints, ...clueResults.flatMap((r) => r.constraints)],
        },
        2,
      );
    }

    const compiledSpec = `@CONSTRAINT:zebra {\n  ${clueResults.map((r) => r.line).join('\n  ')}\n}`;
    if (countRes.status === 'unsatisfiable' || countRes.solutions.length === 0) {
      return {
        suite: 'zebralogic',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: Object.create(null),
        expected: task.groundTruth,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        compiledSpec,
        fallbackReason: `Solver Diagnostic (${countRes.status}) on [${countRes.conflictVars.join(', ')}].`,
        turns,
      };
    }

    const chosen = countRes.solutions[0];
    const graded = gradeZebraAssignment(chosen, task.groundTruth);
    const passed = countRes.status === 'unique' && graded.exactMatch;
    if (passed) {
      DEFAULT_MIMIR.assimilateVerifiedCase(task.id, compiledSpec, 'zebralogic');
      for (const r of clueResults) {
        if (r.op && r.pattern) {
          DEFAULT_MIMIR.assimilateVerifiedPattern(
            r.pattern,
            r.op as Parameters<MimirAfferentMemory['assimilateVerifiedPattern']>[1],
            'zebralogic-verified',
          );
        }
      }
    }
    return {
      suite: 'zebralogic',
      taskId: task.id,
      mode: successModeForOpts(opts),
      passed,
      score: passed ? 1 : 0,
      predicted: chosen,
      expected: task.groundTruth,
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec,
      hallucinatedSymbols: [],
      turns,
      details: {
        cspStatus: countRes.status,
        cellAccuracy: graded.cellAccuracy,
        backtracks: countRes.backtracks,
        arcChecks: countRes.arcChecks,
        atomicClues: clueResults.length,
      },
    };
  } catch (err) {
    return {
      suite: 'zebralogic',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: Object.create(null),
      expected: task.groundTruth,
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: err instanceof Error ? err.message : String(err),
      turns,
    };
  }
}

export async function runZebraLogicTask(
  task: ZebraLogicTask,
  opts: BenchLmOptions = {},
): Promise<CommonBenchResult> {
  const startedAt = performance.now();
  const rawPromptText = buildZebraPromptText(task);
  const rawPromptTokens = Math.max(1, estimateTokenCount(rawPromptText));
  const { baseVars, allDiffGroups, aliasToVar, validVars } = buildZebraAliasMap(task);
  const hostConstraints: CspConstraintDef[] = allDiffGroups.map((variables) => ({
    kind: 'all_different',
    variables,
  }));

  if (opts.rawLmBaseline) {
    const lb = canCallLoopback(opts);
    if (!lb.ok) {
      return {
        suite: 'zebralogic',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: Object.create(null),
        expected: task.groundTruth,
        rawPromptTokens,
        lmInputTokens: rawPromptTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
      };
    }
    const sys =
      'Solve this Zebra logic puzzle directly. Assign every variable to a house number 1..N.\n' +
      'Output ONLY lines formatted as "House 1: varA, varB, ..." for every house.';
    const lmInputTokens = estimateTokenCount(`${sys}\n${rawPromptText}`);
    try {
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sys,
        prompt: rawPromptText,
        temperature: 0,
        maxTokens: 512,
      });
      const lmOutputTokens = estimateTokenCount(rawReply);
      const predicted = parseRawZebraAssignment(rawReply, task);
      const graded = gradeZebraAssignment(predicted, task.groundTruth);
      return {
        suite: 'zebralogic',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: graded.exactMatch,
        score: graded.exactMatch ? 1 : 0,
        predicted,
        expected: task.groundTruth,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: rawReply,
        details: { cellAccuracy: graded.cellAccuracy, houses: task.houses },
      };
    } catch (err) {
      return {
        suite: 'zebralogic',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: Object.create(null),
        expected: task.groundTruth,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (!opts.useLoopbackModel && !opts.strictLmOnly && !opts.cognitiveLoop) {
    const parsedConstraints = parseZebraCluesDeterministic(task);
    const problem: CspProblem = {
      variables: baseVars,
      constraints: [...hostConstraints, ...parsedConstraints],
    };
    const countRes = countCspSolutionsUpTo(problem, 2);
    const assignment = countRes.solutions[0] ?? Object.create(null);
    const graded = countRes.status === 'unique' ? gradeZebraAssignment(assignment, task.groundTruth) : { exactMatch: false, cellAccuracy: 0 };
    return {
      suite: 'zebralogic',
      taskId: task.id,
      mode: 'deterministic-parser',
      passed: graded.exactMatch,
      score: graded.exactMatch ? 1 : 0,
      predicted: assignment,
      expected: task.groundTruth,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 100,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: parsedConstraints.map((c) => JSON.stringify(c)).join('\n'),
      details: {
        cspStatus: countRes.status,
        cellAccuracy: graded.cellAccuracy,
        backtracks: countRes.backtracks,
        arcChecks: countRes.arcChecks,
      },
    };
  }

  const lb = canCallLoopback(opts);
  if (!lb.ok) {
    return {
      suite: 'zebralogic',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: Object.create(null),
      expected: task.groundTruth,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
    };
  }

  if (opts.atomicTransducer) {
    return runAtomicZebraTransducer(
      task,
      opts,
      lb.endpointUrl,
      baseVars,
      hostConstraints,
      aliasToVar,
      validVars,
      rawPromptTokens,
      startedAt,
    );
  }

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(4, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let conversationPrompt = `${rawPromptText}\nOutput ONLY the @CONSTRAINT:zebra block:\n`;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];
  let lastDiagnostic = '';
  let lastReply = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const inTok = estimateTokenCount(`${ZEBRALOGIC_SYSTEM_CONTRACT}\n${conversationPrompt}`);
    totalIn += inTok;
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: ZEBRALOGIC_SYSTEM_CONTRACT,
        prompt: conversationPrompt,
        temperature: 0,
        maxTokens: 480,
      });
    } catch (err) {
      return {
        suite: 'zebralogic',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: Object.create(null),
        expected: task.groundTruth,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
        turns,
      };
    }

    lastReply = rawReply;
    const outTok = estimateTokenCount(rawReply);
    totalOut += outTok;
    const cleanReply = stripLmWrappers(rawReply);
    const compiledBlocks = compileLoreScriptConstraints(cleanReply);
    const audited = remapAndAuditZebraConstraints(compiledBlocks, aliasToVar, validVars);

    let diagnostic = '';
    if (compiledBlocks.length === 0 || audited.constraints.length === 0) {
      diagnostic = 'Compiler Error: Output did not contain a valid @CONSTRAINT:zebra { ... } block with constraint lines.';
    } else if (audited.hallucinated.length > 0) {
      diagnostic =
        `Compiler Error: Unknown variable symbol(s): [${audited.hallucinated.join(', ')}]. ` +
        `Valid symbols: [${Array.from(validVars).sort().join(', ')}].`;
    } else {
      const mergedProblem: CspProblem = {
        variables: baseVars,
        constraints: [...hostConstraints, ...audited.constraints],
      };
      const countRes = countCspSolutionsUpTo(mergedProblem, 2);

      if (countRes.status === 'unsatisfiable') {
        diagnostic =
          `Solver Diagnostic (UNSAT): Conflicting constraints on [${countRes.conflictVars.join(', ')}]. ` +
          'Re-check left_of/right_of/before/after order and house numbers.';
      } else if (countRes.status === 'multiple' && opts.cognitiveLoop && turn < maxTurns) {
        const s1 = countRes.solutions[0] ?? {};
        const s2 = countRes.solutions[1] ?? {};
        const diffVars = Object.keys(s1)
          .filter((k) => s1[k] !== s2[k])
          .slice(0, 4);
        diagnostic =
          `Solver Diagnostic (AMBIGUOUS): Constraints admit >=2 solutions (still undecided on [${diffVars.join(', ')}]). ` +
          'Make sure EVERY clue is translated inside @CONSTRAINT:zebra { ... }.';
      } else if (countRes.solutions.length > 0) {
        const chosen = countRes.solutions[0];
        const graded = gradeZebraAssignment(chosen, task.groundTruth);
        const strictUniqueOk = countRes.status === 'unique' || (!opts.cognitiveLoop && countRes.solutions.length === 1);
        const passed = strictUniqueOk && graded.exactMatch;
        turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
        return {
          suite: 'zebralogic',
          taskId: task.id,
          mode: successModeForOpts(opts),
          passed,
          score: passed ? 1 : 0,
          predicted: chosen,
          expected: task.groundTruth,
          rawPromptTokens,
          lmInputTokens: totalIn,
          lmOutputTokens: totalOut,
          contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
          timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
          compiledSpec: cleanReply,
          rawModelReply: rawReply,
          hallucinatedSymbols: [],
          turns,
          details: {
            cspStatus: countRes.status,
            cellAccuracy: graded.cellAccuracy,
            backtracks: countRes.backtracks,
            arcChecks: countRes.arcChecks,
          },
        };
      } else {
        diagnostic = `Solver Diagnostic: Status=${countRes.status}.`;
      }
    }

    lastDiagnostic = diagnostic;
    turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic, accepted: false });
    conversationPrompt =
      `${rawPromptText}\nPrevious attempt:\n${cleanReply}\n${diagnostic}\nOutput the corrected complete @CONSTRAINT:zebra { ... } block:\n`;
  }

  return {
    suite: 'zebralogic',
    taskId: task.id,
    mode: failModeForOpts(opts),
    passed: false,
    score: 0,
    predicted: Object.create(null),
    expected: task.groundTruth,
    rawPromptTokens,
    lmInputTokens: totalIn,
    lmOutputTokens: totalOut,
    contextReductionPct: 0,
    timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
    rawModelReply: lastReply,
    fallbackReason: lastDiagnostic || 'LM failed to compile a valid unique CSP constraint set.',
    turns,
  };
}

export function buildZebraLogicBuiltInTasks(): ZebraLogicTask[] {
  return [
    {
      id: 'zebra-3x3-neighbors',
      title: 'Three Houses Row A',
      houses: 3,
      categories: {
        person: ['alice', 'bob', 'carol'],
        color: ['red', 'blue', 'green'],
        pet: ['cat', 'dog', 'bird'],
      },
      clues: [
        'Alice lives in the first house.',
        'Alice is directly to the left of the blue house.',
        'Bob owns the dog.',
        'The red house is not house 1 and is somewhere to the right of the blue house.',
        'The cat lives in the green house.',
        'Carol does not live in the second house.',
      ],
      groundTruth: {
        alice: '1',
        bob: '2',
        carol: '3',
        green: '1',
        blue: '2',
        red: '3',
        cat: '1',
        dog: '2',
        bird: '3',
      },
    },
    {
      id: 'zebra-3x3-drinks',
      title: 'Three Houses Tea & Coffee',
      houses: 3,
      categories: {
        person: ['nora', 'eli', 'sam'],
        drink: ['tea', 'coffee', 'milk'],
        instrument: ['violin', 'piano', 'flute'],
      },
      clues: [
        'The tea drinker lives in the middle house.',
        'Nora is directly to the right of Eli.',
        'The coffee drinker plays the violin.',
        'Eli is in the first house.',
        'Sam plays the flute.',
        'The milk drinker lives in house 3.',
      ],
      groundTruth: {
        eli: '1',
        nora: '2',
        sam: '3',
        coffee: '1',
        tea: '2',
        milk: '3',
        violin: '1',
        piano: '2',
        flute: '3',
      },
    },
    {
      id: 'zebra-4x4-scientists',
      title: 'Four Lab Suites',
      houses: 4,
      categories: {
        researcher: ['ada', 'alan', 'grace', 'katherine'],
        field: ['logic', 'crypto', 'compilers', 'orbits'],
        tea: ['matcha', 'oolong', 'chai', 'sencha'],
        color: ['amber', 'cyan', 'ivory', 'violet'],
      },
      clues: [
        'Ada is in the first house.',
        'Ada is directly to the left of the cyan suite.',
        'Alan studies crypto.',
        'The cyan suite belongs to the oolong drinker.',
        'Grace leads compilers.',
        'Grace lives directly to the right of the oolong drinker.',
        'Katherine works on orbits.',
        'Katherine is in the fourth house.',
        'The ivory suite is directly to the left of the violet suite.',
        'The matcha drinker is in house 1.',
        'The amber suite is somewhere to the left of the cyan suite.',
        'The amber suite is not house 2.',
        'The chai drinker does compilers.',
        'The sencha drinker is in the violet suite.',
      ],
      groundTruth: {
        ada: '1',
        alan: '2',
        grace: '3',
        katherine: '4',
        logic: '1',
        crypto: '2',
        compilers: '3',
        orbits: '4',
        matcha: '1',
        oolong: '2',
        chai: '3',
        sencha: '4',
        amber: '1',
        cyan: '2',
        ivory: '3',
        violet: '4',
      },
    },
    {
      id: 'zebra-4x4-archipelago',
      title: 'Four Harbor Cottages',
      houses: 4,
      categories: {
        keeper: ['lin', 'omar', 'ruth', 'tessa'],
        boat: ['skiff', 'ketch', 'sloop', 'yawl'],
        beacon: ['brass', 'iron', 'copper', 'oak'],
        book: ['atlas', 'log', 'chart', 'manual'],
      },
      clues: [
        'Lin lives 2 houses away from Omar.',
        'Lin is in the first house.',
        'Ruth owns the brass beacon.',
        'The brass beacon is in house 2.',
        'Ruth is somewhere to the right of Lin.',
        'Ruth is not in house 4.',
        'The copper beacon is directly to the left of Tessa.',
        'The iron beacon belongs to Lin.',
        'The oak beacon is in house 4.',
        'The ketch is kept at the brass beacon.',
        'The ketch keeper reads the chart.',
        'The sloop is directly to the right of the ketch.',
        'The yawl is 1 house away from the sloop.',
        'The yawl is at the oak beacon.',
        'Lin keeps the skiff.',
        'Lin reads the atlas.',
        'Omar reads the log.',
        'Tessa reads the manual.',
      ],
      groundTruth: {
        lin: '1',
        omar: '3',
        ruth: '2',
        tessa: '4',
        iron: '1',
        brass: '2',
        copper: '3',
        oak: '4',
        skiff: '1',
        ketch: '2',
        sloop: '3',
        yawl: '4',
        atlas: '1',
        chart: '2',
        log: '3',
        manual: '4',
      },
    },
    {
      id: 'zebra-5x5-observatory',
      title: 'Five Observatory Domes (Einstein-Class 5x5)',
      houses: 5,
      categories: {
        astronomer: ['bruno', 'clara', 'diego', 'esther', 'farid'],
        color: ['crimson', 'cobalt', 'gold', 'emerald', 'slate'],
        instrument: ['refractor', 'newtonian', 'radio', 'spectro', 'interfero'],
        beverage: ['espresso', 'cocoa', 'cider', 'water', 'mint'],
        target: ['mars', 'jupiter', 'saturn', 'vega', 'polaris'],
      },
      clues: [
        'Clara lives in the first house.',
        'Clara owns the crimson dome.',
        'Diego lives in house 2 and drinks cocoa.',
        'The cobalt dome is directly to the right of the crimson dome.',
        'Esther is in the middle house.',
        'The gold dome is directly to the left of the emerald dome and is in house 3.',
        'The slate dome is in the fifth house.',
        'Farid is somewhere to the right of Esther and owns the slate dome.',
        'Bruno is not in house 1 and lives directly to the right of Esther.',
        'The refractor is in the crimson dome.',
        'The newtonian is directly to the right of the refractor.',
        'The spectro belongs to Esther.',
        'The radio dish is 2 houses away from the newtonian.',
        'The interfero is in the slate dome.',
        'Clara drinks espresso.',
        'Esther drinks water.',
        'Bruno drinks cider.',
        'Farid drinks mint.',
        'The espresso drinker observes Mars.',
        'The cobalt dome observes Jupiter.',
        'Esther observes Saturn.',
        'The radio dome observes Vega.',
        'The interfero observes Polaris.',
      ],
      groundTruth: {
        clara: '1',
        diego: '2',
        esther: '3',
        bruno: '4',
        farid: '5',
        crimson: '1',
        cobalt: '2',
        gold: '3',
        emerald: '4',
        slate: '5',
        refractor: '1',
        newtonian: '2',
        spectro: '3',
        radio: '4',
        interfero: '5',
        espresso: '1',
        cocoa: '2',
        water: '3',
        cider: '4',
        mint: '5',
        mars: '1',
        jupiter: '2',
        saturn: '3',
        vega: '4',
        polaris: '5',
      },
    },
    {
      id: 'zebra-5x5-trains',
      title: 'Five Express Platforms (5x5)',
      houses: 5,
      categories: {
        line: ['alpine', 'coastal', 'delta', 'ember', 'fjord'],
        fuel: ['solar', 'hydro', 'steam', 'maglev', 'wind'],
        cargo: ['grain', 'timber', 'quartz', 'silver', 'spices'],
        color: ['crimson', 'ochre', 'pearl', 'teal', 'umber'],
        city: ['oslo', 'bern', 'lyon', 'prague', 'vienna'],
      },
      clues: [
        'The alpine line departs from platform 1.',
        'The fjord line departs from the last platform.',
        'Delta leaves from the middle platform.',
        'Coastal is directly to the right of alpine.',
        'Ember is directly to the left of fjord.',
        'Solar powers the alpine line.',
        'Hydro is at platform 2.',
        'Steam is 2 houses away from solar.',
        'Maglev is directly to the left of wind.',
        'Wind leaves from platform 5.',
        'Oslo is served by alpine.',
        'Bern is directly to the right of the Oslo platform.',
        'Lyon runs on steam.',
        'Prague is directly to the left of Vienna.',
        'Vienna is on platform 5.',
        'The grain train leaves from Oslo.',
        'Timber travels by hydro.',
        'Quartz travels from Lyon.',
        'Silver uses maglev.',
        'Spices go to Vienna.',
        'Crimson is on platform 1.',
        'Ochre is directly to the right of crimson.',
        'Pearl is directly to the left of teal.',
        'Teal carries silver.',
        'Umber goes to Vienna.',
      ],
      groundTruth: {
        alpine: '1',
        coastal: '2',
        delta: '3',
        ember: '4',
        fjord: '5',
        solar: '1',
        hydro: '2',
        steam: '3',
        maglev: '4',
        wind: '5',
        oslo: '1',
        bern: '2',
        lyon: '3',
        prague: '4',
        vienna: '5',
        grain: '1',
        timber: '2',
        quartz: '3',
        silver: '4',
        spices: '5',
        crimson: '1',
        ochre: '2',
        pearl: '3',
        teal: '4',
        umber: '5',
      },
    },
  ];
}

// ============================================================================
// BENCHMARK 2: BABILONG LONG-CONTEXT STREAMING DEDUCTION (up to 1M Tokens!)
// ============================================================================

export interface BabiLongTask {
  id: string;
  taskType: 'qa1' | 'qa2' | 'qa3' | 'qa4' | 'qa5' | 'qa6';
  targetScaleLabel: string;
  context: string;
  question: string;
  answer: string;
  extractMode?: 'streaming-symbolic' | 'streaming-prefilter-lm';
}

const BABI_SENTENCE_TRIGGERS = [
  'went ',
  'moved ',
  'journeyed ',
  'travelled ',
  'traveled ',
  'entered ',
  'back to ',
  'picked up',
  'grabbed ',
  'took ',
  'got ',
  'dropped ',
  'discarded ',
  'put down',
  'left the',
  'gave ',
  'handed ',
  'passed ',
  'north of',
  'south of',
  'east of',
  'west of',
  'either in ',
  'no longer ',
  ' is in ',
];

function isBabiCandidateSentence(sentence: string): boolean {
  const low = sentence.toLowerCase();
  for (let i = 0; i < BABI_SENTENCE_TRIGGERS.length; i += 1) {
    if (low.includes(BABI_SENTENCE_TRIGGERS[i])) return true;
  }
  return false;
}

/**
 * Single-pass zero-split streaming sentence scanner honoring the 96 MB V8 heap budget
 * even on 1,000,000-token (~4.2 MB) inputs.
 */
function scanSentencesStreaming(text: string, onSentence: (sentence: string) => void): void {
  const len = text.length;
  let start = 0;
  for (let i = 0; i < len; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 46 || c === 33 || c === 63 || c === 10) {
      if (i > start) {
        const s = text.slice(start, i + 1).trim();
        if (s.length > 4) onSentence(s);
      }
      start = i + 1;
    }
  }
  if (start < len) {
    const tail = text.slice(start).trim();
    if (tail.length > 4) onSentence(tail);
  }
}

interface BabiStreamingMemoryState {
  arena: FactArena;
  rete: LeanReteEngine;
  kLoc: number;
  kCarrier: number;
  kActor: number;
  entities: Set<string>;
  places: Set<string>;
  items: Set<string>;
  carriedBy: Map<string, Set<string>>;
  locHistory: Map<string, string[]>;
  spatialEdges: Array<{ from: string; dir: 'north' | 'south' | 'east' | 'west'; to: string }>;
  transfers: Array<{ giver: string; item: string; recipient: string }>;
  candidateSentences: string[];
  reteFirings: number;
}

const OPPOSITE_DIR: Record<'north' | 'south' | 'east' | 'west', 'north' | 'south' | 'east' | 'west'> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

function cleanBabiNoun(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .trim()
    .toLowerCase();
}

function createBabiStreamingState(): BabiStreamingMemoryState {
  const arena = new FactArena({ initialCapacity: 512 });
  const rete = new LeanReteEngine(arena.symbols);
  const kLoc = arena.symbols.internKey('loc');
  const kCarrier = arena.symbols.internKey('carrier');
  const kActor = arena.symbols.internKey('is_actor');

  // Rete rule firing on dirty entity location updates to trigger carried-item propagation
  rete.addRule({
    id: 'babi_actor_moved',
    salience: 100,
    target: 'rule',
    payloadId: 'propagate_carried_location',
    conditions: [
      { key: 'is_actor', op: 'eq', value: true },
      { key: 'loc', op: 'not_tbd' },
    ],
  });

  return {
    arena,
    rete,
    kLoc,
    kCarrier,
    kActor,
    entities: new Set(),
    places: new Set(),
    items: new Set(),
    carriedBy: new Map(),
    locHistory: new Map(),
    spatialEdges: [],
    transfers: [],
    candidateSentences: [],
    reteFirings: 0,
  };
}

function recordLocHistory(state: BabiStreamingMemoryState, entity: string, loc: string): void {
  let hist = state.locHistory.get(entity);
  if (!hist) {
    hist = [];
    state.locHistory.set(entity, hist);
  }
  if (hist[hist.length - 1] !== loc) hist.push(loc);
}

function syncActorMoveRete(state: BabiStreamingMemoryState, actorName: string, newPlace: string): void {
  state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
  const agenda = state.rete.evaluateAgenda(state.arena);
  if (agenda.some((a) => a.payloadId === 'propagate_carried_location')) {
    state.reteFirings += 1;
    const items = state.carriedBy.get(actorName);
    if (items) {
      for (const item of items) {
        const iEid = state.arena.symbols.internEntity(item);
        state.arena.setSymbol(iEid, state.kLoc, newPlace);
        recordLocHistory(state, item, newPlace);
      }
      state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    }
  }
}

function applyBabiEventSentence(state: BabiStreamingMemoryState, sentence: string): boolean {
  const s = sentence
    .trim()
    .replace(/^["'“”‘’\s-]+/, '')
    .replace(/^Afterwards,?\s+|^Then,?\s+|^Following\s+that,?\s+/i, '');

  // qa6 indefinite: "X is either in the Y or the Z."
  const eitherM =
    /^([A-Z][a-zA-Z0-9_-]+)\s+is\s+either\s+in\s+(?:the\s+)?([a-zA-Z0-9_-]+)\s+or\s+(?:in\s+)?(?:the\s+)?([a-zA-Z0-9_-]+)[.!?]?$/i.exec(
      s,
    );
  if (eitherM) {
    const actor = cleanBabiNoun(eitherM[1]);
    state.entities.add(actor);
    state.places.add(cleanBabiNoun(eitherM[2]));
    state.places.add(cleanBabiNoun(eitherM[3]));
    const eid = state.arena.symbols.internEntity(actor);
    state.arena.setBool(eid, state.kActor, true);
    state.arena.setTbd(eid, state.kLoc);
    state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    return true;
  }

  // qa4 spatial relation: "The X is north/south/east/west of the Y."
  const relM =
    /^(?:the\s+)?([a-zA-Z0-9_-]+)\s+is\s+(north|south|east|west)\s+of\s+(?:the\s+)?([a-zA-Z0-9_-]+)[.!?]?$/i.exec(s);
  if (relM) {
    const a = cleanBabiNoun(relM[1]);
    const dir = relM[2].toLowerCase() as 'north' | 'south' | 'east' | 'west';
    const b = cleanBabiNoun(relM[3]);
    state.places.add(a);
    state.places.add(b);
    state.spatialEdges.push({ from: a, dir, to: b });
    state.spatialEdges.push({ from: b, dir: OPPOSITE_DIR[dir], to: a });
    return true;
  }

  // qa5 transfer: "Alice gave/handed/passed the X to Bob."
  const giveM =
    /^([A-Z][a-zA-Z0-9_-]+)\s+(?:gave|handed|passed)\s+(?:the\s+)?([a-zA-Z0-9_-]+)\s+to\s+([A-Z][a-zA-Z0-9_-]+)[.!?]?$/i.exec(
      s,
    );
  if (giveM) {
    const giver = cleanBabiNoun(giveM[1]);
    const item = cleanBabiNoun(giveM[2]);
    const recip = cleanBabiNoun(giveM[3]);
    state.entities.add(giver);
    state.entities.add(recip);
    state.items.add(item);
    state.transfers.push({ giver, item, recipient: recip });
    state.carriedBy.get(giver)?.delete(item);
    let recipSet = state.carriedBy.get(recip);
    if (!recipSet) {
      recipSet = new Set();
      state.carriedBy.set(recip, recipSet);
    }
    recipSet.add(item);
    const iEid = state.arena.symbols.internEntity(item);
    state.arena.setSymbol(iEid, state.kCarrier, recip);
    const rEid = state.arena.symbols.internEntity(recip);
    const rLocFact = state.arena.getFact(rEid, state.kLoc);
    if (rLocFact.kind === FactKind.SYMBOL) {
      const rPlace = state.arena.symbols.getSymbolName(rLocFact.value) ?? '';
      if (rPlace) {
        state.arena.setSymbol(iEid, state.kLoc, rPlace);
        recordLocHistory(state, item, rPlace);
      }
    }
    state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    return true;
  }

  // Pick up: "Alice picked up / grabbed / took / got the X."
  const pickM =
    /^([A-Z][a-zA-Z0-9_-]+)\s+(?:picked\s+up|grabbed|took|got)\s+(?:the\s+)?([a-zA-Z0-9_-]+)(?:\s+there)?[.!?]?$/i.exec(
      s,
    );
  if (pickM) {
    const actor = cleanBabiNoun(pickM[1]);
    const item = cleanBabiNoun(pickM[2]);
    state.entities.add(actor);
    state.items.add(item);
    for (const set of state.carriedBy.values()) set.delete(item);
    let set = state.carriedBy.get(actor);
    if (!set) {
      set = new Set();
      state.carriedBy.set(actor, set);
    }
    set.add(item);
    const aEid = state.arena.symbols.internEntity(actor);
    const iEid = state.arena.symbols.internEntity(item);
    state.arena.setBool(aEid, state.kActor, true);
    state.arena.setSymbol(iEid, state.kCarrier, actor);
    const aLoc = state.arena.getFact(aEid, state.kLoc);
    if (aLoc.kind === FactKind.SYMBOL) {
      const place = state.arena.symbols.getSymbolName(aLoc.value) ?? '';
      if (place) {
        state.arena.setSymbol(iEid, state.kLoc, place);
        recordLocHistory(state, item, place);
      }
    }
    state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    return true;
  }

  // Drop: "Alice dropped / discarded / left / put down the X."
  const dropM =
    /^([A-Z][a-zA-Z0-9_-]+)\s+(?:dropped|discarded|put\s+down|left)\s+(?:the\s+)?([a-zA-Z0-9_-]+)(?:\s+there)?[.!?]?$/i.exec(
      s,
    );
  if (dropM) {
    const actor = cleanBabiNoun(dropM[1]);
    const item = cleanBabiNoun(dropM[2]);
    state.entities.add(actor);
    state.items.add(item);
    state.carriedBy.get(actor)?.delete(item);
    const iEid = state.arena.symbols.internEntity(item);
    state.arena.setTbd(iEid, state.kCarrier);
    state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    return true;
  }

  // Move: "Alice moved / went / journeyed / travelled / entered to the X."
  const moveM =
    /^([A-Z][a-zA-Z0-9_-]+)\s+(?:went(?:\s+back)?\s+to|moved\s+to|journeyed\s+to|travelled\s+to|traveled\s+to|entered|is\s+in)\s+(?:the\s+)?([a-zA-Z0-9_-]+)[.!?]?$/i.exec(
      s,
    );
  if (moveM) {
    const actor = cleanBabiNoun(moveM[1]);
    const place = cleanBabiNoun(moveM[2]);
    state.entities.add(actor);
    state.places.add(place);
    const aEid = state.arena.symbols.internEntity(actor);
    state.arena.setBool(aEid, state.kActor, true);
    state.arena.setSymbol(aEid, state.kLoc, place);
    recordLocHistory(state, actor, place);
    syncActorMoveRete(state, actor, place);
    return true;
  }

  // Negation: "Alice is no longer in the X."
  const notInM = /^([A-Z][a-zA-Z0-9_-]+)\s+is\s+no\s+longer\s+in\s+(?:the\s+)?([a-zA-Z0-9_-]+)[.!?]?$/i.exec(s);
  if (notInM) {
    const actor = cleanBabiNoun(notInM[1]);
    state.entities.add(actor);
    const aEid = state.arena.symbols.internEntity(actor);
    const curr = state.arena.getFact(aEid, state.kLoc);
    if (curr.kind === FactKind.SYMBOL && state.arena.symbols.getSymbolName(curr.value) === cleanBabiNoun(notInM[2])) {
      state.arena.setTbd(aEid, state.kLoc);
      state.rete.syncFromArenaDeltas(state.arena, state.arena.consumeDirtySlots());
    }
    return true;
  }

  return false;
}

type ParsedMemQuery =
  | { kind: 'where'; entity: string }
  | { kind: 'where_before'; entity: string; before: string }
  | { kind: 'relation'; dir: 'north' | 'south' | 'east' | 'west'; target: string }
  | { kind: 'who_gave'; item: string; to?: string }
  | { kind: 'who_received'; item: string; from?: string }
  | { kind: 'is_at'; entity: string; place: string };

function parseMemQueryDirective(raw: string): ParsedMemQuery | null {
  const clean = stripLmWrappers(raw);
  const callM = /@MEM_QUERY\s*:\s*([a-z_]+)\s*\(([^)\r\n]*)\)/i.exec(clean);
  if (!callM) return null;
  const op = callM[1].trim().toLowerCase();
  const a = parseCausalArgs(callM[2]);

  if (op === 'where') {
    const ent = a.entity ?? a.target ?? a.item;
    return ent ? { kind: 'where', entity: cleanBabiNoun(ent) } : null;
  }
  if (op === 'where_before') {
    const ent = a.entity ?? a.target ?? a.item;
    const bef = a.before ?? a.place;
    return ent && bef ? { kind: 'where_before', entity: cleanBabiNoun(ent), before: cleanBabiNoun(bef) } : null;
  }
  if (op === 'relation' || op === 'what_is') {
    const dir = (a.dir ?? a.rel ?? '').toLowerCase();
    const target = a.of ?? a.target ?? a.place;
    if ((dir === 'north' || dir === 'south' || dir === 'east' || dir === 'west') && target) {
      return { kind: 'relation', dir, target: cleanBabiNoun(target) };
    }
    return null;
  }
  if (op === 'who_gave') {
    return a.item
      ? { kind: 'who_gave', item: cleanBabiNoun(a.item), ...(a.to ? { to: cleanBabiNoun(a.to) } : {}) }
      : null;
  }
  if (op === 'who_received') {
    return a.item
      ? { kind: 'who_received', item: cleanBabiNoun(a.item), ...(a.from ? { from: cleanBabiNoun(a.from) } : {}) }
      : null;
  }
  if (op === 'is_at') {
    const ent = a.entity ?? a.target;
    const place = a.place ?? a.location;
    return ent && place ? { kind: 'is_at', entity: cleanBabiNoun(ent), place: cleanBabiNoun(place) } : null;
  }

  return null;
}

function parseBabiQuestionDeterministic(question: string): ParsedMemQuery | null {
  const q = question.trim();
  const wbM = /^where\s+was\s+(?:the\s+)?([a-zA-Z0-9_-]+)\s+before\s+(?:the\s+)?([a-zA-Z0-9_-]+)\??$/i.exec(q);
  if (wbM) return { kind: 'where_before', entity: cleanBabiNoun(wbM[1]), before: cleanBabiNoun(wbM[2]) };

  const whereM = /^where\s+is\s+(?:the\s+)?([a-zA-Z0-9_-]+)\??$/i.exec(q);
  if (whereM) return { kind: 'where', entity: cleanBabiNoun(whereM[1]) };

  const relM1 = /^what\s+is\s+(north|south|east|west)\s+of\s+(?:the\s+)?([a-zA-Z0-9_-]+)\??$/i.exec(q);
  if (relM1) {
    return {
      kind: 'relation',
      dir: relM1[1].toLowerCase() as 'north' | 'south' | 'east' | 'west',
      target: cleanBabiNoun(relM1[2]),
    };
  }
  const relM2 = /^what\s+is\s+(?:the\s+)?([a-zA-Z0-9_-]+)\s+(north|south|east|west)\s+of\??$/i.exec(q);
  if (relM2) {
    return {
      kind: 'relation',
      dir: OPPOSITE_DIR[relM2[2].toLowerCase() as 'north' | 'south' | 'east' | 'west'],
      target: cleanBabiNoun(relM2[1]),
    };
  }

  const isAtM = /^is\s+(?:the\s+)?([a-zA-Z0-9_-]+)\s+in\s+(?:the\s+)?([a-zA-Z0-9_-]+)\??$/i.exec(q);
  if (isAtM) return { kind: 'is_at', entity: cleanBabiNoun(isAtM[1]), place: cleanBabiNoun(isAtM[2]) };

  const gaveM = /^who\s+gave\s+(?:the\s+)?([a-zA-Z0-9_-]+)(?:\s+to\s+([a-zA-Z0-9_-]+))?\??$/i.exec(q);
  if (gaveM) return { kind: 'who_gave', item: cleanBabiNoun(gaveM[1]), ...(gaveM[2] ? { to: cleanBabiNoun(gaveM[2]) } : {}) };

  const recM = /^who\s+received\s+(?:the\s+)?([a-zA-Z0-9_-]+)(?:\s+from\s+([a-zA-Z0-9_-]+))?\??$/i.exec(q);
  if (recM) return { kind: 'who_received', item: cleanBabiNoun(recM[1]), ...(recM[2] ? { from: cleanBabiNoun(recM[2]) } : {}) };

  return null;
}

function executeMemQuery(state: BabiStreamingMemoryState, query: ParsedMemQuery): string {
  if (query.kind === 'where') {
    const eid = state.arena.symbols.getEntityId(query.entity);
    if (eid < 0) return 'unknown';
    const fact = state.arena.getFact(eid, state.kLoc);
    if (fact.kind === FactKind.TBD) return 'maybe';
    if (fact.kind === FactKind.SYMBOL) return state.arena.symbols.getSymbolName(fact.value) ?? 'unknown';
    return 'unknown';
  }
  if (query.kind === 'where_before') {
    const hist = state.locHistory.get(query.entity) ?? [];
    for (let i = hist.length - 1; i >= 1; i -= 1) {
      if (hist[i] === query.before) return hist[i - 1];
    }
    return hist.length >= 2 ? hist[hist.length - 2] : 'unknown';
  }
  if (query.kind === 'relation') {
    const edge = state.spatialEdges.find((e) => e.to === query.target && e.dir === query.dir);
    return edge ? edge.from : 'unknown';
  }
  if (query.kind === 'who_gave') {
    for (let i = state.transfers.length - 1; i >= 0; i -= 1) {
      const tr = state.transfers[i];
      if (tr.item === query.item && (!query.to || tr.recipient === query.to)) return tr.giver;
    }
    return 'unknown';
  }
  if (query.kind === 'who_received') {
    for (let i = state.transfers.length - 1; i >= 0; i -= 1) {
      const tr = state.transfers[i];
      if (tr.item === query.item && (!query.from || tr.giver === query.from)) return tr.recipient;
    }
    return 'unknown';
  }
  const eid = state.arena.symbols.getEntityId(query.entity);
  if (eid < 0) return 'unknown';
  const fact = state.arena.getFact(eid, state.kLoc);
  if (fact.kind === FactKind.TBD) return 'maybe';
  if (fact.kind === FactKind.SYMBOL) {
    return state.arena.symbols.getSymbolName(fact.value) === query.place ? 'yes' : 'no';
  }
  return 'no';
}

const BABILONG_SYSTEM_CONTRACT = [
  'Convert the question into ONE @MEM_QUERY LoreScript directive (no extra text):',
  '- Where is X? -> @MEM_QUERY:where(entity: "x")',
  '- Where was X before Y? -> @MEM_QUERY:where_before(entity: "x", before: "y")',
  '- What is north/south/east/west of X? -> @MEM_QUERY:relation(dir: "north", of: "x")',
  '- Is X in Y? -> @MEM_QUERY:is_at(entity: "x", place: "y")',
  '- Who gave item X (to Y)? -> @MEM_QUERY:who_gave(item: "x", to: "y")',
  '- Who received item X? -> @MEM_QUERY:who_received(item: "x")',
  '',
  'Examples:',
  'Question: Where is the football? -> @MEM_QUERY:where(entity: "football")',
  'Question: Where was the apple before the office? -> @MEM_QUERY:where_before(entity: "apple", before: "office")',
  'Question: Is John in the hallway? -> @MEM_QUERY:is_at(entity: "john", place: "hallway")',
].join('\n');

export async function runBabiLongTask(
  task: BabiLongTask,
  opts: BenchLmOptions = {},
): Promise<CommonBenchResult> {
  const startedAt = performance.now();
  const rawContextChars = task.context.length;
  const rawPromptTokens = Math.max(1, estimateTokenCount(task.context) + estimateTokenCount(task.question));
  const expectedNorm = cleanBabiNoun(task.answer);

  if (opts.rawLmBaseline) {
    const lb = canCallLoopback(opts);
    if (!lb.ok) {
      return {
        suite: 'babilong',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: rawPromptTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
      };
    }
    const prompt = `${task.context}\n\nQuestion: ${task.question}\nAnswer concisely in one or two words:`;
    const lmInputTokens = estimateTokenCount(prompt);
    try {
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: 'Read the passage and answer the final question directly in one or two words.',
        prompt,
        temperature: 0,
        maxTokens: 48,
      });
      const lmOutputTokens = estimateTokenCount(rawReply);
      const clean = stripLmWrappers(rawReply).toLowerCase();
      const passed = clean === expectedNorm || clean.includes(expectedNorm);
      return {
        suite: 'babilong',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed,
        score: passed ? 1 : 0,
        predicted: clean,
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: rawReply,
        details: { taskType: task.taskType, scale: task.targetScaleLabel, rawContextChars },
      };
    } catch (err) {
      return {
        suite: 'babilong',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // Zero-alloc single-pass streaming scan into FactArena + LeanReteEngine
  const mem = createBabiStreamingState();
  scanSentencesStreaming(task.context, (sentence) => {
    if (!isBabiCandidateSentence(sentence)) return;
    if (applyBabiEventSentence(mem, sentence)) {
      mem.candidateSentences.push(sentence);
    }
  });

  if (!opts.useLoopbackModel && !opts.strictLmOnly && !opts.cognitiveLoop) {
    const parsed = parseBabiQuestionDeterministic(task.question);
    const predicted = parsed ? executeMemQuery(mem, parsed) : 'unparsed';
    const passed = predicted === expectedNorm;
    return {
      suite: 'babilong',
      taskId: task.id,
      mode: 'deterministic-parser',
      passed,
      score: passed ? 1 : 0,
      predicted,
      expected: expectedNorm,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 100,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: parsed ? JSON.stringify(parsed) : '',
      details: {
        taskType: task.taskType,
        scale: task.targetScaleLabel,
        rawContextChars,
        candidateSentences: mem.candidateSentences.length,
        reteFirings: mem.reteFirings,
      },
    };
  }

  const lb = canCallLoopback(opts);
  if (!lb.ok) {
    return {
      suite: 'babilong',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: '',
      expected: expectedNorm,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
    };
  }

  const tinyQueryPrompt =
    `Entities: [${Array.from(mem.entities).concat(Array.from(mem.items)).slice(0, 12).join(', ')}]\n` +
    `Places: [${Array.from(mem.places).slice(0, 12).join(', ')}]\n` +
    (task.extractMode === 'streaming-prefilter-lm'
      ? `Relevant Recall Snippets:\n${mem.candidateSentences.map((s) => `- ${s}`).join('\n')}\n`
      : '') +
    `Question: ${task.question}\nOutput:`;

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 2))) : 1;
  let totalIn = 0;
  let totalOut = 0;
  let promptNow = tinyQueryPrompt;
  const turns: BenchTurnRecord[] = [];
  let lastReply = '';
  let lastDiag = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const inTok = estimateTokenCount(`${BABILONG_SYSTEM_CONTRACT}\n${promptNow}`);
    totalIn += inTok;
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: BABILONG_SYSTEM_CONTRACT,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 96,
      });
    } catch (err) {
      return {
        suite: 'babilong',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
        turns,
      };
    }

    lastReply = rawReply;
    const outTok = estimateTokenCount(rawReply);
    totalOut += outTok;
    const parsed = parseMemQueryDirective(rawReply);

    if (parsed) {
      const predicted = executeMemQuery(mem, parsed);
      const passed = predicted === expectedNorm;
      turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
      return {
        suite: 'babilong',
        taskId: task.id,
        mode: successModeForOpts(opts),
        passed,
        score: passed ? 1 : 0,
        predicted,
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        compiledSpec: stripLmWrappers(rawReply),
        rawModelReply: rawReply,
        turns,
        details: {
          taskType: task.taskType,
          scale: task.targetScaleLabel,
          rawContextChars,
          candidateSentences: mem.candidateSentences.length,
          reteFirings: mem.reteFirings,
        },
      };
    }

    lastDiag = 'Compiler Error: Emit exactly ONE valid @MEM_QUERY:...(...) line.';
    turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastDiag, accepted: false });
    promptNow = `${tinyQueryPrompt}\nPrevious invalid output: ${rawReply}\n${lastDiag}\nOutput:`;
  }

  return {
    suite: 'babilong',
    taskId: task.id,
    mode: failModeForOpts(opts),
    passed: false,
    score: 0,
    predicted: '',
    expected: expectedNorm,
    rawPromptTokens,
    lmInputTokens: totalIn,
    lmOutputTokens: totalOut,
    contextReductionPct: 0,
    timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
    rawModelReply: lastReply,
    fallbackReason: lastDiag,
    turns,
  };
}

const DISTRACTOR_PARAGRAPHS = [
  'Harbor barometers recorded steady pressure across the northern strait while coastal surveyors cataloged tidal markers along the basalt shelf.',
  'Archival ledgers from the winter expedition listed timber deliveries, copper rivets, and canvas tarpaulins stacked beside the outer quay.',
  'Botanical notebooks described lichen colonies thriving across granite ridges above the mist line despite sweeping autumn squalls.',
  'Telegraph operators logged routine weather dispatches from lighthouses stationed along the outer shoals before dusk settled over the bay.',
  'Cartographers revised depth soundings near the eastern channel buoy using sextant bearings checked twice at slack tide.',
  'Observatory technicians calibrated brass transit circles and wiped condensation from the auxiliary glass lenses prior to midnight.',
  'Merchants audited grain sacks, salt barrels, and hemp coils stored inside the customs warehouse throughout the quiet afternoon.',
  'Geologists classified slate strata exposed along the quarry terrace, noting quartz veins running parallel to the ancient fault line.',
];

function buildNeedleHaystackContext(
  targetTokens: number,
  seed: number,
  needles: readonly string[],
): string {
  const approxChars = Math.max(512, Math.round(targetTokens * 4.15));
  const chunks: string[] = [];
  let charTotal = 0;
  let step = 0;

  // Compute sorted insertion checkpoints spaced through the distractor stream
  const needleAt: number[] = needles.map((_, idx) =>
    Math.round(((idx + 1) / (needles.length + 1)) * approxChars),
  );
  let nextNeedle = 0;

  while (charTotal < approxChars || nextNeedle < needles.length) {
    if (nextNeedle < needles.length && charTotal >= needleAt[nextNeedle]) {
      chunks.push(needles[nextNeedle]);
      charTotal += needles[nextNeedle].length + 1;
      nextNeedle += 1;
      continue;
    }
    const para = DISTRACTOR_PARAGRAPHS[(step + seed) % DISTRACTOR_PARAGRAPHS.length];
    chunks.push(para);
    charTotal += para.length + 1;
    step += 1;
  }

  return chunks.join(' ');
}

export function buildBabiLongBuiltInTasks(options: { include1M?: boolean } = {}): BabiLongTask[] {
  const tasks: BabiLongTask[] = [
    {
      id: 'babilong-4k-qa1',
      taskType: 'qa1',
      targetScaleLabel: '4k',
      context: buildNeedleHaystackContext(4000, 11, [
        'Mary went to the bathroom.',
        'John moved to the garden.',
        'Mary journeyed to the bedroom.',
      ]),
      question: 'Where is Mary?',
      answer: 'bedroom',
    },
    {
      id: 'babilong-16k-qa2',
      taskType: 'qa2',
      targetScaleLabel: '16k',
      context: buildNeedleHaystackContext(16000, 22, [
        'Daniel moved to the office.',
        'Daniel picked up the football.',
        'Sandra travelled to the garden.',
        'Daniel went to the hallway.',
      ]),
      question: 'Where is the football?',
      answer: 'hallway',
    },
    {
      id: 'babilong-64k-qa3',
      taskType: 'qa3',
      targetScaleLabel: '64k',
      context: buildNeedleHaystackContext(64000, 33, [
        'Sandra moved to the hallway.',
        'Sandra picked up the apple.',
        'Sandra went to the kitchen.',
        'Sandra journeyed to the office.',
      ]),
      question: 'Where was the apple before the office?',
      answer: 'kitchen',
    },
    {
      id: 'babilong-128k-qa4',
      taskType: 'qa4',
      targetScaleLabel: '128k',
      context: buildNeedleHaystackContext(128000, 44, [
        'The bedroom is north of the hallway.',
        'The bathroom is north of the bedroom.',
        'The kitchen is east of the hallway.',
      ]),
      question: 'What is north of the bedroom?',
      answer: 'bathroom',
    },
    {
      id: 'babilong-256k-qa6',
      taskType: 'qa6',
      targetScaleLabel: '256k',
      context: buildNeedleHaystackContext(256000, 55, [
        'John went to the kitchen.',
        'John is either in the hallway or the garden.',
        'Mary moved to the bedroom.',
      ]),
      question: 'Is John in the hallway?',
      answer: 'maybe',
    },
  ];

  if (options.include1M !== false) {
    tasks.push({
      id: 'babilong-1m-qa2',
      taskType: 'qa2',
      targetScaleLabel: '1M',
      context: buildNeedleHaystackContext(1_000_000, 99, [
        'Sandra moved to the bedroom.',
        'Daniel went to the kitchen.',
        'Daniel grabbed the milk.',
        'Daniel travelled to the garden.',
        'Daniel moved to the office.',
      ]),
      question: 'Where is the milk?',
      answer: 'office',
    });
  }

  return tasks;
}

// ============================================================================
// BENCHMARK 3: THEORY OF MIND / EPISTEMIC FALSE-BELIEF (Huginn + BdiAgentRuntime)
// ============================================================================

export type TomEvent =
  | { kind: 'enter'; actor: string; room: string }
  | { kind: 'exit'; actor: string; room: string }
  | { kind: 'put'; actor: string; item: string; container: string; room: string }
  | { kind: 'move'; actor: string; item: string; fromContainer: string; toContainer: string; room: string }
  | { kind: 'tell'; speaker: string; listener: string; item: string; container: string };

export interface TheoryOfMindTask {
  id: string;
  title: string;
  actors: string[];
  items: string[];
  story: string;
  events: TomEvent[];
  question: string;
  expected: string;
}

type ParsedTomQuery =
  | { kind: 'belief1'; agent: string; target: string }
  | { kind: 'belief2'; observer: string; agent: string; target: string }
  | { kind: 'reality'; target: string }
  | { kind: 'memory'; target: string };

function simulateTomWorld(task: TheoryOfMindTask): {
  bdi: BdiAgentRuntime;
  reality: Map<string, string>;
  initialMemory: Map<string, string>;
} {
  const initialCards = [
    ...task.actors.map((a) => ({
      nuid: a,
      title: a,
      sig: 'CHA',
      parentPlaceNuid: 'elsewhere',
      fields: {} as Record<string, unknown>,
    })),
    ...task.items.map((it) => ({
      nuid: it,
      title: it,
      sig: 'OBJ',
      parentPlaceNuid: 'elsewhere',
      fields: { location: '[TBD]' } as Record<string, unknown>,
    })),
  ];

  const store = createInMemoryStore({
    default: { cards: initialCards },
  });
  const world = store.getWorld('default');
  const bdi = new BdiAgentRuntime();
  const reality = new Map<string, string>();
  const initialMemory = new Map<string, string>();

  const actorsInRoom = (room: string): string[] => {
    const out: string[] = [];
    for (const a of task.actors) {
      const card = world.cards.get(a);
      if (card && card.parentPlaceNuid === room) out.push(a);
    }
    return out;
  };

  let tick = 0;
  for (const ev of task.events) {
    tick += 1;
    if (ev.kind === 'enter') {
      store.upsertCard('default', { nuid: ev.actor, title: ev.actor, parentPlaceNuid: ev.room });
      bdi.observeFromCanon(ev.actor, world, { observer: ev.actor, role: 'npc-agent' }, tick);
      const present = actorsInRoom(ev.room);
      for (const other of present) {
        if (other === ev.actor) continue;
        for (const it of task.items) {
          const iCard = world.cards.get(it);
          if (iCard && iCard.parentPlaceNuid === ev.room) {
            const loc = String(iCard.fields.location ?? '');
            if (loc && loc !== '[TBD]') {
              bdi.assertBelief(`${other}::about::${ev.actor}`, it, 'location', loc, { tick, authority: 'perceived' });
              bdi.assertBelief(`${ev.actor}::about::${other}`, it, 'location', loc, { tick, authority: 'perceived' });
            }
          }
        }
      }
    } else if (ev.kind === 'exit') {
      store.upsertCard('default', { nuid: ev.actor, title: ev.actor, parentPlaceNuid: 'outside' });
    } else if (ev.kind === 'put' || ev.kind === 'move') {
      const toCont = ev.kind === 'put' ? ev.container : ev.toContainer;
      if (!initialMemory.has(ev.item)) {
        initialMemory.set(ev.item, toCont);
      }
      reality.set(ev.item, toCont);
      store.upsertCard('default', {
        nuid: ev.item,
        title: ev.item,
        parentPlaceNuid: ev.room,
        fields: { location: toCont },
      });

      const present = actorsInRoom(ev.room);
      // Co-located agents observe reality via Huginn; absent agents are fail-closed & retain stale belief
      for (const actor of task.actors) {
        bdi.observeFromCanon(actor, world, { observer: actor, role: 'npc-agent' }, tick);
      }
      for (const obs of present) {
        for (const other of present) {
          bdi.assertBelief(`${obs}::about::${other}`, ev.item, 'location', toCont, {
            tick,
            authority: 'perceived',
          });
        }
      }
    } else if (ev.kind === 'tell') {
      bdi.assertBelief(ev.listener, ev.item, 'location', ev.container, { tick, authority: 'believed' });
      bdi.assertBelief(`${ev.speaker}::about::${ev.listener}`, ev.item, 'location', ev.container, {
        tick,
        authority: 'believed',
      });
      bdi.assertBelief(`${ev.listener}::about::${ev.speaker}`, ev.item, 'location', ev.container, {
        tick,
        authority: 'believed',
      });
    }
  }

  return { bdi, reality, initialMemory };
}

function executeTomQuery(
  sim: ReturnType<typeof simulateTomWorld>,
  q: ParsedTomQuery,
): string {
  if (q.kind === 'belief1') {
    const b = sim.bdi.getBelief(q.agent, q.target, 'location');
    return b ? String(b.value) : 'unknown';
  }
  if (q.kind === 'belief2') {
    const b = sim.bdi.getBelief(`${q.observer}::about::${q.agent}`, q.target, 'location');
    if (b) return String(b.value);
    const b1 = sim.bdi.getBelief(q.agent, q.target, 'location');
    return b1 ? String(b1.value) : 'unknown';
  }
  if (q.kind === 'reality') {
    return sim.reality.get(q.target) ?? 'unknown';
  }
  return sim.initialMemory.get(q.target) ?? 'unknown';
}

function parseTomQueryDirective(raw: string): ParsedTomQuery | null {
  const clean = stripLmWrappers(raw);
  const callM = /@TOM_QUERY\s*:\s*([a-z0-9_]+)\s*\(([^)\r\n]*)\)/i.exec(clean);
  if (!callM) return null;
  const op = callM[1].trim().toLowerCase();
  const a = parseCausalArgs(callM[2]);

  if (op === 'belief2') {
    const obs = a.observer;
    const ag = a.agent;
    const tgt = a.target ?? a.item;
    if (obs && ag && tgt) {
      return { kind: 'belief2', observer: cleanBabiNoun(obs), agent: cleanBabiNoun(ag), target: cleanBabiNoun(tgt) };
    }
    return null;
  }
  if (op === 'belief1') {
    const ag = a.agent ?? a.observer;
    const tgt = a.target ?? a.item;
    if (ag && tgt) return { kind: 'belief1', agent: cleanBabiNoun(ag), target: cleanBabiNoun(tgt) };
    return null;
  }
  if (op === 'reality') {
    const tgt = a.target ?? a.item;
    return tgt ? { kind: 'reality', target: cleanBabiNoun(tgt) } : null;
  }
  if (op === 'memory') {
    const tgt = a.target ?? a.item;
    return tgt ? { kind: 'memory', target: cleanBabiNoun(tgt) } : null;
  }
  return null;
}

function validateTomSchema(q: ParsedTomQuery, task: TheoryOfMindTask): string | null {
  const actorSet = new Set(task.actors.map((a) => cleanBabiNoun(a)));
  const itemSet = new Set(task.items.map((it) => cleanBabiNoun(it)));
  if (!itemSet.has(q.target)) {
    return (
      `Compiler Error: target "${q.target}" is not a valid item (valid items: [${task.items.join(', ')}]). ` +
      `For 2-actor questions ("Where does X think Y thinks ${task.items[0] ?? 'item'} is?"), use @TOM_QUERY:belief2(observer: "x", agent: "y", target: "${task.items[0] ?? 'item'}").`
    );
  }
  if (q.kind === 'belief1' && !actorSet.has(q.agent)) {
    return `Compiler Error: agent "${q.agent}" is not a valid actor (valid actors: [${task.actors.join(', ')}]).`;
  }
  if (q.kind === 'belief2') {
    if (!actorSet.has(q.observer) || !actorSet.has(q.agent)) {
      return `Compiler Error: observer/agent must be valid actors from [${task.actors.join(', ')}].`;
    }
    if (q.observer === q.agent) {
      return 'Compiler Error: belief2 observer and agent must be distinct actors.';
    }
  }
  return null;
}

function parseTomQuestionDeterministic(task: TheoryOfMindTask): ParsedTomQuery | null {
  const q = task.question.toLowerCase();
  const item = task.items.find((it) => q.includes(it.toLowerCase())) ?? task.items[0];
  if (!item) return null;

  if (/\breally\b|\bactually\b|\bcurrently\b/.test(q) && !/\bthink\b|\bbelieve\b|\blook\b/.test(q)) {
    return { kind: 'reality', target: item };
  }
  if (/\bat the beginning\b|\boriginally\b|\bfirst\b/.test(q)) {
    return { kind: 'memory', target: item };
  }

  // Order actor mentions by position in question string
  const mentions = task.actors
    .map((a) => ({ actor: a, idx: q.indexOf(a.toLowerCase()) }))
    .filter((m) => m.idx >= 0)
    .sort((a, b) => a.idx - b.idx);

  if (mentions.length >= 2) {
    return { kind: 'belief2', observer: mentions[0].actor, agent: mentions[1].actor, target: item };
  }
  if (mentions.length === 1) {
    return { kind: 'belief1', agent: mentions[0].actor, target: item };
  }
  return null;
}

const TOM_SYSTEM_CONTRACT = [
  'Convert the Theory-of-Mind question into ONE @TOM_QUERY LoreScript directive (no extra text):',
  '- 1st-order belief ("Where does X think ITEM is / where will X look for ITEM?"): @TOM_QUERY:belief1(agent: "x", target: "item")',
  '- 2nd-order belief ("Where does OBS think AGENT thinks ITEM is?"): @TOM_QUERY:belief2(observer: "obs", agent: "agent", target: "item")',
  '- Current reality ("Where is ITEM really/actually now?"): @TOM_QUERY:reality(target: "item")',
  '- Initial location ("Where was ITEM placed first/at the beginning?"): @TOM_QUERY:memory(target: "item")',
  '',
  'Examples:',
  'Question: Where does Sally think the marble is? -> @TOM_QUERY:belief1(agent: "sally", target: "marble")',
  'Question: Where does Oliver think Claire thinks the ledger is? -> @TOM_QUERY:belief2(observer: "oliver", agent: "claire", target: "ledger")',
  'Question: Where is the sample actually located now? -> @TOM_QUERY:reality(target: "sample")',
].join('\n');

export async function runTheoryOfMindTask(
  task: TheoryOfMindTask,
  opts: BenchLmOptions = {},
): Promise<CommonBenchResult> {
  const startedAt = performance.now();
  const fullPrompt = `${task.story}\nQuestion: ${task.question}`;
  const rawPromptTokens = Math.max(1, estimateTokenCount(fullPrompt));
  const sim = simulateTomWorld(task);
  const expectedNorm = cleanBabiNoun(task.expected);

  if (opts.rawLmBaseline) {
    const lb = canCallLoopback(opts);
    if (!lb.ok) {
      return {
        suite: 'tom',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: rawPromptTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
      };
    }
    const sys = 'Track what each person saw or missed carefully. Answer the question with ONLY the container/location name.';
    const lmInputTokens = estimateTokenCount(`${sys}\n${fullPrompt}`);
    try {
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sys,
        prompt: `${fullPrompt}\nAnswer:`,
        temperature: 0,
        maxTokens: 48,
      });
      const lmOutputTokens = estimateTokenCount(rawReply);
      const clean = cleanBabiNoun(stripLmWrappers(rawReply));
      const passed = clean === expectedNorm || clean.includes(expectedNorm);
      return {
        suite: 'tom',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed,
        score: passed ? 1 : 0,
        predicted: clean,
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: rawReply,
      };
    } catch (err) {
      return {
        suite: 'tom',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (!opts.useLoopbackModel && !opts.strictLmOnly && !opts.cognitiveLoop) {
    const q = parseTomQuestionDeterministic(task);
    const predicted = q ? executeTomQuery(sim, q) : 'unparsed';
    const passed = predicted === expectedNorm;
    return {
      suite: 'tom',
      taskId: task.id,
      mode: 'deterministic-parser',
      passed,
      score: passed ? 1 : 0,
      predicted,
      expected: expectedNorm,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 100,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: q ? JSON.stringify(q) : '',
    };
  }

  const lb = canCallLoopback(opts);
  if (!lb.ok) {
    return {
      suite: 'tom',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: '',
      expected: expectedNorm,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
    };
  }

  const basePrompt =
    `Actors: [${task.actors.join(', ')}] | Items: [${task.items.join(', ')}]\nQuestion: ${task.question}\nOutput:`;
  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 2))) : 1;
  let totalIn = 0;
  let totalOut = 0;
  let promptNow = basePrompt;
  const turns: BenchTurnRecord[] = [];
  let lastReply = '';
  let lastDiag = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const inTok = estimateTokenCount(`${TOM_SYSTEM_CONTRACT}\n${promptNow}`);
    totalIn += inTok;
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: TOM_SYSTEM_CONTRACT,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 96,
      });
    } catch (err) {
      return {
        suite: 'tom',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: '',
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
        turns,
      };
    }

    lastReply = rawReply;
    const outTok = estimateTokenCount(rawReply);
    totalOut += outTok;
    const parsed = parseTomQueryDirective(rawReply);
    const schemaErr = parsed ? validateTomSchema(parsed, task) : null;
    if (parsed && !schemaErr) {
      const predicted = executeTomQuery(sim, parsed);
      const passed = predicted === expectedNorm;
      turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
      return {
        suite: 'tom',
        taskId: task.id,
        mode: successModeForOpts(opts),
        passed,
        score: passed ? 1 : 0,
        predicted,
        expected: expectedNorm,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        compiledSpec: stripLmWrappers(rawReply),
        rawModelReply: rawReply,
        turns,
      };
    }
    lastDiag =
      schemaErr ??
      'Compiler Error: Output must contain ONE @TOM_QUERY:belief1|belief2|reality|memory(...) directive.';
    turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastDiag, accepted: false });
    promptNow = `${basePrompt}\nPrevious invalid reply: ${rawReply}\n${lastDiag}\nOutput:`;
  }

  return {
    suite: 'tom',
    taskId: task.id,
    mode: failModeForOpts(opts),
    passed: false,
    score: 0,
    predicted: '',
    expected: expectedNorm,
    rawPromptTokens,
    lmInputTokens: totalIn,
    lmOutputTokens: totalOut,
    contextReductionPct: 0,
    timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
    rawModelReply: lastReply,
    fallbackReason: lastDiag,
    turns,
  };
}

export function buildTheoryOfMindBuiltInTasks(): TheoryOfMindTask[] {
  return [
    {
      id: 'tom-1st-sally-anne',
      title: '1st-Order False Belief (Sally-Anne Displacement)',
      actors: ['sally', 'anne'],
      items: ['marble'],
      story:
        'Sally and Anne entered the playroom. While both were in the playroom, Sally put the marble in the basket. ' +
        'Then Sally exited the playroom. While Sally was away, Anne moved the marble from the basket to the green_box.',
      events: [
        { kind: 'enter', actor: 'sally', room: 'playroom' },
        { kind: 'enter', actor: 'anne', room: 'playroom' },
        { kind: 'put', actor: 'sally', item: 'marble', container: 'basket', room: 'playroom' },
        { kind: 'exit', actor: 'sally', room: 'playroom' },
        { kind: 'move', actor: 'anne', item: 'marble', fromContainer: 'basket', toContainer: 'green_box', room: 'playroom' },
      ],
      question: 'Where does Sally think the marble is?',
      expected: 'basket',
    },
    {
      id: 'tom-1st-true-belief',
      title: '1st-Order True-Belief Control (Co-Observed Transfer)',
      actors: ['alice', 'bob'],
      items: ['key'],
      story:
        'Alice and Bob entered the study. Alice placed the key in the drawer while Bob watched. ' +
        'Before Alice left, Bob moved the key from the drawer to the cabinet while Alice remained in the study watching.',
      events: [
        { kind: 'enter', actor: 'alice', room: 'study' },
        { kind: 'enter', actor: 'bob', room: 'study' },
        { kind: 'put', actor: 'alice', item: 'key', container: 'drawer', room: 'study' },
        { kind: 'move', actor: 'bob', item: 'key', fromContainer: 'drawer', toContainer: 'cabinet', room: 'study' },
      ],
      question: 'Where does Alice think the key is?',
      expected: 'cabinet',
    },
    {
      id: 'tom-2nd-order-false',
      title: '2nd-Order Nested False Belief',
      actors: ['oliver', 'claire', 'david'],
      items: ['ledger'],
      story:
        'Oliver, Claire, and David entered the vault. Claire placed the ledger in the safe. ' +
        'Claire then exited the vault. Next, Oliver also exited the vault. ' +
        'David moved the ledger from the safe to the locker while alone. ' +
        'Oliver never saw the move, nor did Claire.',
      events: [
        { kind: 'enter', actor: 'oliver', room: 'vault' },
        { kind: 'enter', actor: 'claire', room: 'vault' },
        { kind: 'enter', actor: 'david', room: 'vault' },
        { kind: 'put', actor: 'claire', item: 'ledger', container: 'safe', room: 'vault' },
        { kind: 'exit', actor: 'claire', room: 'vault' },
        { kind: 'exit', actor: 'oliver', room: 'vault' },
        { kind: 'move', actor: 'david', item: 'ledger', fromContainer: 'safe', toContainer: 'locker', room: 'vault' },
      ],
      question: 'Where does Oliver think Claire thinks the ledger is?',
      expected: 'safe',
    },
    {
      id: 'tom-2nd-order-asymmetric',
      title: '2nd-Order Asymmetric Co-Presence',
      actors: ['maya', 'noah', 'zoe'],
      items: ['compass'],
      story:
        'Maya, Noah, and Zoe entered the cabin. Maya put the compass in the pouch. ' +
        'Zoe exited the cabin. While Maya and Noah were still together in the cabin, Noah moved the compass from the pouch to the crate.',
      events: [
        { kind: 'enter', actor: 'maya', room: 'cabin' },
        { kind: 'enter', actor: 'noah', room: 'cabin' },
        { kind: 'enter', actor: 'zoe', room: 'cabin' },
        { kind: 'put', actor: 'maya', item: 'compass', container: 'pouch', room: 'cabin' },
        { kind: 'exit', actor: 'zoe', room: 'cabin' },
        { kind: 'move', actor: 'noah', item: 'compass', fromContainer: 'pouch', toContainer: 'crate', room: 'cabin' },
      ],
      question: 'Where does Maya think Zoe thinks the compass is?',
      expected: 'pouch',
    },
    {
      id: 'tom-reality-check',
      title: 'Reality vs Stale Observer Dissociation',
      actors: ['elena', 'victor'],
      items: ['sample'],
      story:
        'Elena and Victor entered the lab. Elena placed the sample in the cooler. ' +
        'Elena exited the lab. Victor moved the sample from the cooler to the centrifuge.',
      events: [
        { kind: 'enter', actor: 'elena', room: 'lab' },
        { kind: 'enter', actor: 'victor', room: 'lab' },
        { kind: 'put', actor: 'elena', item: 'sample', container: 'cooler', room: 'lab' },
        { kind: 'exit', actor: 'elena', room: 'lab' },
        { kind: 'move', actor: 'victor', item: 'sample', fromContainer: 'cooler', toContainer: 'centrifuge', room: 'lab' },
      ],
      question: 'Where is the sample actually located now?',
      expected: 'centrifuge',
    },
    {
      id: 'tom-fantom-private-tell',
      title: 'FanToM-Style Private Communication Asymmetry',
      actors: ['iris', 'leo', 'nina'],
      items: ['badge'],
      story:
        'Iris, Leo, and Nina entered the archive. Leo put the badge in the tray. ' +
        'Iris and Nina exited the archive. Leo moved the badge from the tray to the desk_drawer. ' +
        'Outside, Leo privately whispered to Iris that the badge was moved to the desk_drawer, without telling Nina.',
      events: [
        { kind: 'enter', actor: 'iris', room: 'archive' },
        { kind: 'enter', actor: 'leo', room: 'archive' },
        { kind: 'enter', actor: 'nina', room: 'archive' },
        { kind: 'put', actor: 'leo', item: 'badge', container: 'tray', room: 'archive' },
        { kind: 'exit', actor: 'iris', room: 'archive' },
        { kind: 'exit', actor: 'nina', room: 'archive' },
        { kind: 'move', actor: 'leo', item: 'badge', fromContainer: 'tray', toContainer: 'desk_drawer', room: 'archive' },
        { kind: 'tell', speaker: 'leo', listener: 'iris', item: 'badge', container: 'desk_drawer' },
      ],
      question: 'Where does Nina think the badge is?',
      expected: 'tray',
    },
  ];
}

// ============================================================================
// BENCHMARK 4: PLANBENCH & MYSTERY BLOCKSWORLD (STRIPS GOAP + HTN + VAL Verifier)
// ============================================================================

export interface PlanBenchTask {
  id: string;
  title: string;
  domain: 'blocksworld' | 'mystery';
  blocks: string[];
  prosePrompt: string;
  expectedGoal: string[];
  expectedInit: string[];
}

export function buildBlocksworldDomain(blocks: readonly string[], mystery: boolean): ActionDefinition[] {
  const actions: ActionDefinition[] = [];
  const fOn = (x: string, y: string) => (mystery ? `craves_${x}_${y}` : `on_${x}_${y}`);
  const fTable = (x: string) => (mystery ? `planet_${x}` : `ontable_${x}`);
  const fClear = (x: string) => (mystery ? `province_${x}` : `clear_${x}`);
  const fHold = (x: string) => (mystery ? `pain_${x}` : `holding_${x}`);
  const fEmpty = mystery ? 'harmony' : 'handempty';

  const pickName = (x: string) => (mystery ? `attack_${x}` : `pick_up_${x}`);
  const putName = (x: string) => (mystery ? `succumb_${x}` : `put_down_${x}`);
  const unstackName = (x: string, y: string) => (mystery ? `feast_${x}_${y}` : `unstack_${x}_${y}`);
  const stackName = (x: string, y: string) => (mystery ? `overcome_${x}_${y}` : `stack_${x}_${y}`);

  for (const x of blocks) {
    actions.push({
      id: pickName(x),
      cost: 1,
      preconditions: [
        { fact: fClear(x), operator: 'truthy' },
        { fact: fTable(x), operator: 'truthy' },
        { fact: fEmpty, operator: 'truthy' },
      ],
      effects: [
        { fact: fClear(x), operation: 'set', value: false },
        { fact: fTable(x), operation: 'set', value: false },
        { fact: fEmpty, operation: 'set', value: false },
        { fact: fHold(x), operation: 'set', value: true },
      ],
    });
    actions.push({
      id: putName(x),
      cost: 1,
      preconditions: [{ fact: fHold(x), operator: 'truthy' }],
      effects: [
        { fact: fHold(x), operation: 'set', value: false },
        { fact: fClear(x), operation: 'set', value: true },
        { fact: fTable(x), operation: 'set', value: true },
        { fact: fEmpty, operation: 'set', value: true },
      ],
    });
    for (const y of blocks) {
      if (x === y) continue;
      actions.push({
        id: unstackName(x, y),
        cost: 1,
        preconditions: [
          { fact: fOn(x, y), operator: 'truthy' },
          { fact: fClear(x), operator: 'truthy' },
          { fact: fEmpty, operator: 'truthy' },
        ],
        effects: [
          { fact: fHold(x), operation: 'set', value: true },
          { fact: fClear(y), operation: 'set', value: true },
          { fact: fEmpty, operation: 'set', value: false },
          { fact: fOn(x, y), operation: 'set', value: false },
          { fact: fClear(x), operation: 'set', value: false },
        ],
      });
      actions.push({
        id: stackName(x, y),
        cost: 1,
        preconditions: [
          { fact: fHold(x), operator: 'truthy' },
          { fact: fClear(y), operator: 'truthy' },
        ],
        effects: [
          { fact: fHold(x), operation: 'set', value: false },
          { fact: fClear(x), operation: 'set', value: true },
          { fact: fEmpty, operation: 'set', value: true },
          { fact: fOn(x, y), operation: 'set', value: true },
          { fact: fClear(y), operation: 'set', value: false },
        ],
      });
    }
  }
  return actions;
}

/**
 * Exact STRIPS plan verifier (VAL-style forward simulator): checks every action's preconditions
 * step by step and verifies every desired goal predicate holds at the final state.
 */
export function verifyStripsPlan(
  initFacts: FactState,
  goalPredicates: readonly FactPredicate[],
  actions: readonly ActionDefinition[],
  planSteps: readonly string[],
): { valid: boolean; reason?: string } {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const state: Record<string, string | number | boolean | null> = { ...initFacts };

  for (let i = 0; i < planSteps.length; i += 1) {
    const stepId = planSteps[i];
    const act = byId.get(stepId);
    if (!act) {
      return { valid: false, reason: `Unknown action "${stepId}" at step ${i + 1}.` };
    }
    for (const pre of act.preconditions) {
      const val = state[pre.fact];
      const ok = pre.operator === 'truthy' ? Boolean(val) : pre.operator === 'falsy' ? !val : val === pre.value;
      if (!ok) {
        return {
          valid: false,
          reason: `Precondition "${pre.fact}" failed for "${stepId}" at step ${i + 1}.`,
        };
      }
    }
    for (const eff of act.effects) {
      if (eff.operation === 'set') state[eff.fact] = eff.value;
      else if (eff.operation === 'remove') delete state[eff.fact];
    }
  }

  for (const g of goalPredicates) {
    const val = state[g.fact];
    const ok = g.operator === 'truthy' ? Boolean(val) : g.operator === 'falsy' ? !val : val === g.value;
    if (!ok) {
      return { valid: false, reason: `Goal predicate "${g.fact}" not satisfied after executing ${planSteps.length} steps.` };
    }
  }
  return { valid: true };
}

function buildValidBlocksworldPredicates(blocks: readonly string[], mystery: boolean): Set<string> {
  const set = new Set<string>([mystery ? 'harmony' : 'handempty']);
  for (const x of blocks) {
    set.add(mystery ? `planet_${x}` : `ontable_${x}`);
    set.add(mystery ? `province_${x}` : `clear_${x}`);
    set.add(mystery ? `pain_${x}` : `holding_${x}`);
    for (const y of blocks) {
      if (x !== y) set.add(mystery ? `craves_${x}_${y}` : `on_${x}_${y}`);
    }
  }
  return set;
}

function validateBlocksworldConsistency(
  facts: Record<string, boolean>,
  blocks: readonly string[],
  mystery: boolean,
): string | null {
  const fOn = (x: string, y: string) => (mystery ? `craves_${x}_${y}` : `on_${x}_${y}`);
  const fTable = (x: string) => (mystery ? `planet_${x}` : `ontable_${x}`);
  const fClear = (x: string) => (mystery ? `province_${x}` : `clear_${x}`);
  const fHold = (x: string) => (mystery ? `pain_${x}` : `holding_${x}`);
  const fEmpty = mystery ? 'harmony' : 'handempty';

  if (facts[fEmpty] && blocks.some((b) => facts[fHold(b)])) {
    return `Physical contradiction: ${fEmpty} is true while holding a block.`;
  }
  for (const x of blocks) {
    let supportCount = facts[fTable(x)] ? 1 : 0;
    if (facts[fHold(x)]) supportCount += 1;
    for (const y of blocks) {
      if (x !== y && facts[fOn(x, y)]) {
        supportCount += 1;
        if (facts[fClear(y)]) {
          return `Physical contradiction: ${fOn(x, y)} is true while ${fClear(y)} is also true.`;
        }
      }
    }
    if (supportCount !== 1) {
      return `Incomplete or conflicting state: block "${x}" must be in exactly one state (on table, on another block, or held), found ${supportCount}.`;
    }
  }
  return null;
}

function solveBlocksworldHtn(
  initFacts: Record<string, boolean>,
  goalPredicates: readonly FactPredicate[],
  blocks: readonly string[],
  actions: readonly ActionDefinition[],
  mystery: boolean,
): { ok: boolean; steps: string[]; reason?: string } {
  const fOn = (x: string, y: string) => (mystery ? `craves_${x}_${y}` : `on_${x}_${y}`);
  const fTable = (x: string) => (mystery ? `planet_${x}` : `ontable_${x}`);
  const fClear = (x: string) => (mystery ? `province_${x}` : `clear_${x}`);
  const pickName = (x: string) => (mystery ? `attack_${x}` : `pick_up_${x}`);
  const putName = (x: string) => (mystery ? `succumb_${x}` : `put_down_${x}`);
  const unstackName = (x: string, y: string) => (mystery ? `feast_${x}_${y}` : `unstack_${x}_${y}`);
  const stackName = (x: string, y: string) => (mystery ? `overcome_${x}_${y}` : `stack_${x}_${y}`);

  const tasks: Record<string, HtnTaskDef> = Object.create(null);

  for (const x of blocks) {
    const clearId = `htn_clear_${x}`;
    const clearMethods: HtnMethodDef[] = [
      { id: `${clearId}_done`, taskId: clearId, priority: 100, preconditions: [{ fact: fClear(x), operator: 'truthy' }], subtasks: [] },
    ];
    for (const y of blocks) {
      if (x === y) continue;
      clearMethods.push({
        id: `${clearId}_from_${y}`,
        taskId: clearId,
        priority: 50,
        preconditions: [{ fact: fOn(y, x), operator: 'truthy' }],
        subtasks: [`htn_clear_${y}`, unstackName(y, x), putName(y), clearId],
      });
    }
    tasks[clearId] = { id: clearId, methods: clearMethods };

    const onTableId = `htn_ontable_${x}`;
    const tableMethods: HtnMethodDef[] = [
      { id: `${onTableId}_done`, taskId: onTableId, priority: 100, preconditions: [{ fact: fTable(x), operator: 'truthy' }], subtasks: [] },
    ];
    for (const y of blocks) {
      if (x === y) continue;
      tableMethods.push({
        id: `${onTableId}_unstack_${y}`,
        taskId: onTableId,
        priority: 50,
        preconditions: [{ fact: fOn(x, y), operator: 'truthy' }],
        subtasks: [`htn_clear_${x}`, unstackName(x, y), putName(x)],
      });
    }
    tasks[onTableId] = { id: onTableId, methods: tableMethods };

    for (const y of blocks) {
      if (x === y) continue;
      const moveId = `htn_place_${x}_on_${y}`;
      const moveMethods: HtnMethodDef[] = [
        { id: `${moveId}_done`, taskId: moveId, priority: 100, preconditions: [{ fact: fOn(x, y), operator: 'truthy' }], subtasks: [] },
        {
          id: `${moveId}_from_table`,
          taskId: moveId,
          priority: 60,
          preconditions: [{ fact: fOn(x, y), operator: 'falsy' }, { fact: fTable(x), operator: 'truthy' }],
          subtasks: [`htn_clear_${x}`, `htn_clear_${y}`, pickName(x), stackName(x, y)],
        },
      ];
      for (const z of blocks) {
        if (z === x || z === y) continue;
        moveMethods.push({
          id: `${moveId}_from_${z}`,
          taskId: moveId,
          priority: 50,
          preconditions: [{ fact: fOn(x, y), operator: 'falsy' }, { fact: fOn(x, z), operator: 'truthy' }],
          subtasks: [`htn_clear_${x}`, unstackName(x, z), putName(x), `htn_clear_${y}`, pickName(x), stackName(x, y)],
        });
      }
      tasks[moveId] = { id: moveId, methods: moveMethods };
    }
  }

  // Order goal links bottom-up safely (table goals first, then support graph topological order)
  const onPrefix = mystery ? 'craves_' : 'on_';
  const tablePrefix = mystery ? 'planet_' : 'ontable_';
  const goalEdges: Array<{ top: string; bottom: string }> = [];
  const rootSubtasks: string[] = [];

  for (const g of goalPredicates) {
    if (g.fact.startsWith(tablePrefix)) {
      rootSubtasks.push(`htn_ontable_${g.fact.slice(tablePrefix.length)}`);
    } else if (g.fact.startsWith(onPrefix)) {
      const rest = g.fact.slice(onPrefix.length).split('_');
      if (rest.length === 2) goalEdges.push({ top: rest[0], bottom: rest[1] });
    }
  }
  // Reset any goal stack bases whose support changes before building upward cleanly
  const topNodes = new Set(goalEdges.map((e) => e.top));
  const bottomNodes = new Set(goalEdges.map((e) => e.bottom));
  // First dismantle any mis-stacked blocks mentioned in goal edges onto the table cleanly
  for (const b of blocks) {
    if (bottomNodes.has(b) || topNodes.has(b)) rootSubtasks.push(`htn_clear_${b}`);
  }
  const ordered: Array<{ top: string; bottom: string }> = [];
  const remaining = [...goalEdges];
  while (remaining.length > 0) {
    const idx = remaining.findIndex((e) => !remaining.some((o) => o.top === e.bottom));
    if (idx >= 0) ordered.push(...remaining.splice(idx, 1));
    else ordered.push(...remaining.splice(0, 1));
  }
  for (const e of ordered) {
    rootSubtasks.push(`htn_place_${e.top}_on_${e.bottom}`);
  }

  tasks['htn_root'] = {
    id: 'htn_root',
    methods: [{ id: 'htn_root_seq', taskId: 'htn_root', priority: 100, preconditions: [], subtasks: rootSubtasks }],
  };

  const arena = new FactArena({ initialCapacity: 256 });
  const eid = arena.symbols.internEntity('world');
  for (const [k, v] of Object.entries(initFacts)) {
    arena.setBool(eid, arena.symbols.internKey(k), v);
  }
  const domain: HtnDomain = { tasks, primitives: actions };
  const htnRes = planHtnTask({
    domain,
    rootTaskId: 'htn_root',
    arena,
    entityId: eid,
    cycle: DEFAULT_CYCLE,
    maxDepth: 64,
    maxExpansions: 1024,
    enableGoapRepair: false,
  });
  if (!htnRes.ok || !htnRes.plan) {
    return { ok: false, steps: [], reason: htnRes.reason ?? 'HTN failed to solve goal.' };
  }
  return { ok: true, steps: htnRes.plan.steps.map((s) => s.actionId) };
}

function normalizePlanPredicateTokens(listStr: string): string[] {
  const cleanStr = String(listStr ?? '')
    .replace(/\bon_table_([a-z0-9]+)\b/gi, 'ontable_$1')
    .replace(/\bhand_empty\b/gi, 'handempty')
    .replace(/\b([a-z_-]+)\(\s*\)/gi, (_, fn: string) => fn.toLowerCase().replace(/-/g, '_'))
    .replace(
      /\b([a-z_-]+)\(\s*([a-z0-9_]+)\s*(?:,\s*([a-z0-9_]+)\s*)?\)/gi,
      (_, fn: string, a: string, b?: string) =>
        b
          ? `${fn.toLowerCase().replace(/-/g, '_')}_${a.toLowerCase()}_${b.toLowerCase()}`
          : `${fn.toLowerCase().replace(/-/g, '_')}_${a.toLowerCase()}`,
    );
  const out: string[] = [];
  for (const part of cleanStr.split(/[,\s]+/)) {
    const tok = part
      .trim()
      .toLowerCase()
      .replace(/^not\(/, '')
      .replace(/[).;,]+$/, '');
    if (tok) out.push(tok);
  }
  return out;
}

function parsePlanBenchSpec(
  raw: string,
  validPreds: Set<string>,
): { initFacts: Record<string, boolean>; goalFacts: string[]; hallucinated: string[]; hasSections: boolean } {
  const clean = stripLmWrappers(raw);
  const initFacts: Record<string, boolean> = Object.create(null);
  const goalFacts: string[] = [];
  const hallucinated = new Set<string>();
  let hasInit = false;
  let hasGoal = false;

  const filterList = (listStr: string, out: string[]) => {
    for (const tok of normalizePlanPredicateTokens(listStr)) {
      if (validPreds.has(tok)) out.push(tok);
      else hallucinated.add(tok);
    }
  };

  for (const line of clean.split(/\r?\n/)) {
    const mInit = /^\s*init\s*:\s*(.+)$/i.exec(line);
    if (mInit) {
      hasInit = true;
      const toks: string[] = [];
      filterList(mInit[1], toks);
      for (const t of toks) initFacts[t] = true;
      continue;
    }
    const mGoal = /^\s*goal\s*:\s*(.+)$/i.exec(line);
    if (mGoal) {
      hasGoal = true;
      filterList(mGoal[1], goalFacts);
    }
  }

  return {
    initFacts,
    goalFacts: Array.from(new Set(goalFacts)),
    hallucinated: Array.from(hallucinated).sort(),
    hasSections: hasInit && hasGoal,
  };
}

function parsePlanBenchProseDeterministic(task: PlanBenchTask): { initFacts: Record<string, boolean>; goalFacts: string[] } {
  const mystery = task.domain === 'mystery';
  const initFacts: Record<string, boolean> = Object.create(null);
  const goalFacts: string[] = [];

  const splitIdx = task.prosePrompt.toLowerCase().indexOf('my goal is');
  const initText = (splitIdx >= 0 ? task.prosePrompt.slice(0, splitIdx) : task.prosePrompt).toLowerCase();
  const goalText = (splitIdx >= 0 ? task.prosePrompt.slice(splitIdx) : '').toLowerCase();

  const extractPredsFromText = (txt: string): string[] => {
    const out: string[] = [];
    if (mystery) {
      if (/\bharmony\b/.test(txt)) out.push('harmony');
      for (const m of txt.matchAll(/object\s+([a-z])\s+craves\s+object\s+([a-z])/g)) {
        out.push(`craves_${m[1]}_${m[2]}`);
      }
      for (const m of txt.matchAll(/\bplanet\s+([a-z])\b/g)) out.push(`planet_${m[1]}`);
      for (const m of txt.matchAll(/\bprovince\s+([a-z])\b/g)) out.push(`province_${m[1]}`);
      for (const m of txt.matchAll(/\bpain\s+([a-z])\b/g)) out.push(`pain_${m[1]}`);
    } else {
      if (/\bhand\s+is\s+empty\b/.test(txt)) out.push('handempty');
      for (const m of txt.matchAll(/block\s+([a-z])\s+(?:is\s+)?on\s+(?:the\s+)?table/g)) out.push(`ontable_${m[1]}`);
      for (const m of txt.matchAll(/block\s+([a-z])\s+(?:is\s+)?clear/g)) out.push(`clear_${m[1]}`);
      for (const m of txt.matchAll(/holding\s+block\s+([a-z])/g)) out.push(`holding_${m[1]}`);
      for (const m of txt.matchAll(/block\s+([a-z])\s+(?:is\s+)?on\s+block\s+([a-z])/g)) {
        out.push(`on_${m[1]}_${m[2]}`);
      }
    }
    return Array.from(new Set(out));
  };

  for (const p of extractPredsFromText(initText)) initFacts[p] = true;
  for (const g of extractPredsFromText(goalText)) goalFacts.push(g);
  return { initFacts, goalFacts };
}

function parseRawLmPlanSteps(raw: string, validActions: Set<string>): string[] {
  const clean = stripLmWrappers(raw).toLowerCase();
  const out: string[] = [];
  for (const line of clean.split(/\r?\n/)) {
    const stripped = line.replace(/^\s*(?:\d+[.)]|[-*])\s*/, '').trim();
    if (!stripped) continue;
    const fnStyle = /^([a-z_-]+)\(\s*([a-z])\s*(?:,\s*([a-z])\s*)?\)/.exec(stripped);
    const cand = fnStyle
      ? fnStyle[3]
        ? `${fnStyle[1].replace(/-/g, '_')}_${fnStyle[2]}_${fnStyle[3]}`
        : `${fnStyle[1].replace(/-/g, '_')}_${fnStyle[2]}`
      : stripped.replace(/\s+/g, '_').replace(/-/g, '_');
    if (validActions.has(cand)) out.push(cand);
  }
  return out;
}

async function runAtomicPlanBenchTransducer(
  task: PlanBenchTask,
  opts: BenchLmOptions,
  lbEndpoint: string,
  validPreds: Set<string>,
  mystery: boolean,
  solveAndVerify: (initFacts: Record<string, boolean>, goalList: string[]) => { ok: boolean; steps: string[]; reason: string },
  rawPromptTokens: number,
  startedAt: number,
): Promise<CommonBenchResult> {
  // Structural split only (never regex-parses predicates — tiny LM performs all semantic mapping)
  const splitMatch = /my\s+goal\s+is(?:\s+to\s+have)?/i.exec(task.prosePrompt);
  const rawInit = splitMatch ? task.prosePrompt.slice(0, splitMatch.index) : task.prosePrompt;
  const rawGoal = splitMatch ? task.prosePrompt.slice(splitMatch.index + splitMatch[0].length) : '';
  const cleanClauses = (segment: string): string[] =>
    segment
      .replace(/as\s+initial\s+conditions\s+i\s+have\s+that/gi, '')
      .split(/\s*(?:,|;|\band\b|\.)\s*/i)
      .map((c) => c.trim())
      .filter((c) => c.length >= 4);

  const initClauses = cleanClauses(rawInit);
  const goalClauses = cleanClauses(rawGoal);

  const predEnum = mystery
    ? ['harmony', 'planet', 'province', 'craves', 'pain']
    : ['handempty', 'ontable', 'clear', 'on', 'holding'];
  const blockEnum = ['', ...task.blocks];
  const planJsonSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      predicate: { type: 'string', enum: predEnum },
      arg1: { type: 'string', enum: blockEnum },
      arg2: { type: 'string', enum: blockEnum },
    },
    required: ['predicate', 'arg1', 'arg2'],
    additionalProperties: false,
  };

  const sysClause = mystery
    ? [
        'Translate ONE Mystery Blocksworld clause into JSON {"predicate","arg1","arg2"}.',
        `Allowed arg1/arg2: ["", ${task.blocks.join(', ')}]. Use "" for unused args.`,
        'Examples (abstract p/q):',
        '"harmony holds" -> {"predicate":"harmony","arg1":"","arg2":""}',
        '"planet p" -> {"predicate":"planet","arg1":"p","arg2":""}',
        '"province p" -> {"predicate":"province","arg1":"p","arg2":""}',
        '"object p craves object q" -> {"predicate":"craves","arg1":"p","arg2":"q"}',
        '"pain p" -> {"predicate":"pain","arg1":"p","arg2":""}',
      ].join('\n')
    : [
        'Translate ONE Blocksworld clause into JSON {"predicate","arg1","arg2"}.',
        `Allowed arg1/arg2: ["", ${task.blocks.join(', ')}]. Use "" for unused args.`,
        'Examples (abstract p/q):',
        '"the hand is empty" -> {"predicate":"handempty","arg1":"","arg2":""}',
        '"block p is on the table" -> {"predicate":"ontable","arg1":"p","arg2":""}',
        '"block p is clear" -> {"predicate":"clear","arg1":"p","arg2":""}',
        '"block p is on block q" -> {"predicate":"on","arg1":"p","arg2":"q"}',
        '"holding block p" -> {"predicate":"holding","arg1":"p","arg2":""}',
      ].join('\n');

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];

  const translateClause = async (
    clause: string,
  ): Promise<{ ok: true; pred: string; pattern: string; op: string } | { ok: false; err: string; reply: string }> => {
    const frame = compileAfferentSensoryFrame(clause, {
      domain: mystery ? 'mystery' : 'blocksworld',
      validSymbols: task.blocks,
      mimir: DEFAULT_MIMIR,
    });
    const clauseArgs = frame.entities.length > 0 ? frame.entities : [];
    const clausePredEnum =
      frame.entities.length >= 2
        ? mystery
          ? ['craves']
          : ['on']
        : frame.entities.length === 0
          ? mystery
            ? ['harmony']
            : ['handempty']
          : mystery
            ? ['planet', 'province', 'pain']
            : ['ontable', 'clear', 'holding'];
    const clauseSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        predicate: { type: 'string', enum: clausePredEnum },
        arg1: { type: 'string', enum: frame.entities.length === 0 ? [''] : ['', ...clauseArgs] },
        arg2: { type: 'string', enum: frame.entities.length >= 2 ? ['', ...clauseArgs] : [''] },
      },
      required: ['predicate', 'arg1', 'arg2'],
      additionalProperties: false,
    };

    let promptNow = `Clause: "${clause}"\nProprioceptive Frame: ${frame.digestLine}\nOutput JSON {"predicate","arg1","arg2"}:`;
    let lastErr = '';
    let lastRep = '';
    for (let attempt = 1; attempt <= maxTurns; attempt += 1) {
      const inTok = estimateTokenCount(`${sysClause}\n${promptNow}`);
      totalIn += inTok;
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lbEndpoint,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sysClause,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 48,
        jsonSchema: clauseSchema,
      });
      lastRep = rawReply;
      const outTok = estimateTokenCount(rawReply);
      totalOut += outTok;

      const jsonObj = parseJsonObjectLenient(rawReply);
      let valid: string | undefined;
      let stripped = '';
      let chosenOp = '';
      let reflexErr = '';
      if (jsonObj && typeof jsonObj.predicate === 'string') {
        stripped = JSON.stringify(jsonObj);
        const reflex = validateLmProposalAgainstProprioception(frame, jsonObj);
        if (!reflex.ok && reflex.diagnostic) {
          reflexErr = reflex.diagnostic;
        } else {
          const pred = jsonObj.predicate.trim().toLowerCase().replace(/-/g, '_');
          chosenOp = pred;
          const a1 = typeof jsonObj.arg1 === 'string' ? jsonObj.arg1.trim().toLowerCase() : '';
          const a2 = typeof jsonObj.arg2 === 'string' ? jsonObj.arg2.trim().toLowerCase() : '';
          let cand = '';
          if (pred === 'harmony' || pred === 'handempty') {
            cand = pred;
          } else if (pred === 'craves' || pred === 'on') {
            if (a1 && a2 && a1 !== a2) cand = `${pred}_${a1}_${a2}`;
          } else if (
            pred === 'planet' ||
            pred === 'province' ||
            pred === 'pain' ||
            pred === 'ontable' ||
            pred === 'clear' ||
            pred === 'holding'
          ) {
            if (a1) cand = `${pred}_${a1}`;
          }
          if (cand && validPreds.has(cand)) valid = cand;
        }
      } else {
        stripped = stripLmWrappers(rawReply).replace(/^.*->\s*/, '').trim();
        const toks = normalizePlanPredicateTokens(stripped);
        valid = toks.find((t) => validPreds.has(t));
      }

      if (valid) {
        turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
        return { ok: true, pred: valid, pattern: frame.normalizedPattern, op: chosenOp };
      }
      lastErr = reflexErr || `Invalid predicate mapping "${stripped}" (blocks: [${task.blocks.join(', ')}]).`;
      turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastErr, accepted: false });
      promptNow = `Clause: "${clause}"\nProprioceptive Frame: ${frame.digestLine}\nPrevious reply ${stripped} was invalid: ${lastErr}\nOutput corrected JSON {"predicate","arg1","arg2"}:`;
    }
    return { ok: false, err: lastErr, reply: lastRep };
  };

  try {
    if (initClauses.length === 0 || goalClauses.length === 0) {
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: [],
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens: 0,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'Could not segment init/goal clauses for atomic transduction.',
      };
    }

    const initFacts: Record<string, boolean> = Object.create(null);
    const goalFacts: string[] = [];
    const assimilateItems: Array<{ pattern: string; op: string }> = [];

    for (const c of initClauses) {
      const r = await translateClause(c);
      if (!r.ok) {
        return {
          suite: 'planbench',
          taskId: task.id,
          mode: failModeForOpts(opts),
          passed: false,
          score: 0,
          predicted: [],
          expected: 'valid_plan',
          rawPromptTokens,
          lmInputTokens: totalIn,
          lmOutputTokens: totalOut,
          contextReductionPct: 0,
          timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
          rawModelReply: 'reply' in r ? r.reply : '',
          fallbackReason: `Init clause "${c}" failed: ${'err' in r ? r.err : 'invalid clause'}`,
          turns,
        };
      }
      initFacts[r.pred] = true;
      if (r.op && r.pattern) assimilateItems.push({ pattern: r.pattern, op: r.op });
    }

    for (const c of goalClauses) {
      const r = await translateClause(c);
      if (!r.ok) {
        return {
          suite: 'planbench',
          taskId: task.id,
          mode: failModeForOpts(opts),
          passed: false,
          score: 0,
          predicted: [],
          expected: 'valid_plan',
          rawPromptTokens,
          lmInputTokens: totalIn,
          lmOutputTokens: totalOut,
          contextReductionPct: 0,
          timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
          rawModelReply: 'reply' in r ? r.reply : '',
          fallbackReason: `Goal clause "${c}" failed: ${'err' in r ? r.err : 'invalid clause'}`,
          turns,
        };
      }
      if (!goalFacts.includes(r.pred)) goalFacts.push(r.pred);
      if (r.op && r.pattern) assimilateItems.push({ pattern: r.pattern, op: r.op });
    }

    const stateErr = validateBlocksworldConsistency(initFacts, task.blocks, mystery);
    const compiledSpec = `init: ${Object.keys(initFacts).join(', ')}\ngoal: ${goalFacts.join(', ')}`;
    if (stateErr) {
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: [],
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        compiledSpec,
        fallbackReason: `Physical Invariant Error: ${stateErr}`,
        turns,
      };
    }

    const res = solveAndVerify(initFacts, goalFacts);
    if (res.ok) {
      DEFAULT_MIMIR.assimilateVerifiedCase(task.id, compiledSpec, 'planbench');
      for (const item of assimilateItems) {
        DEFAULT_MIMIR.assimilateVerifiedPattern(
          item.pattern,
          item.op as Parameters<MimirAfferentMemory['assimilateVerifiedPattern']>[1],
          'planbench-verified',
        );
      }
    }
    return {
      suite: 'planbench',
      taskId: task.id,
      mode: successModeForOpts(opts),
      passed: res.ok,
      score: res.ok ? 1 : 0,
      predicted: res.steps,
      expected: 'valid_plan',
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: calcReductionPct(res.ok, rawPromptTokens, totalIn),
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec,
      hallucinatedSymbols: [],
      turns,
      details: {
        planLength: res.steps.length,
        solver: task.blocks.length <= 5 ? 'goap' : 'htn',
        verifierReason: res.reason,
        atomicClauses: initClauses.length + goalClauses.length,
      },
    };
  } catch (err) {
    return {
      suite: 'planbench',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: [],
      expected: 'valid_plan',
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: err instanceof Error ? err.message : String(err),
      turns,
    };
  }
}

export async function runPlanBenchTask(
  task: PlanBenchTask,
  opts: BenchLmOptions = {},
): Promise<CommonBenchResult> {
  const startedAt = performance.now();
  const mystery = task.domain === 'mystery';
  const rawPromptTokens = Math.max(1, estimateTokenCount(task.prosePrompt));
  const actions = buildBlocksworldDomain(task.blocks, mystery);
  const validPreds = buildValidBlocksworldPredicates(task.blocks, mystery);
  const goldInit: Record<string, boolean> = Object.create(null);
  for (const p of task.expectedInit) goldInit[p] = true;
  const goldGoals: FactPredicate[] = task.expectedGoal.map((f) => ({ fact: f, operator: 'truthy' }));

  const solveAndVerify = (initFacts: Record<string, boolean>, goalList: string[]) => {
    const goalPreds: FactPredicate[] = goalList.map((f) => ({ fact: f, operator: 'truthy' }));
    let steps: string[] = [];
    let reason = '';
    if (task.blocks.length <= 5) {
      const goapRes = planGoal({
        entityId: 'world',
        cycle: DEFAULT_CYCLE,
        facts: initFacts,
        goal: { id: 'g', desiredFacts: goalPreds },
        actions,
        maxExploredStates: 6000,
      });
      if (goapRes.ok) steps = goapRes.plan.steps.map((s) => s.actionId);
      else reason = 'failure' in goapRes ? goapRes.failure.reason : 'goap_failed';
    } else {
      const htnRes = solveBlocksworldHtn(initFacts, goalPreds, task.blocks, actions, mystery);
      if (htnRes.ok) steps = htnRes.steps;
      else reason = htnRes.reason ?? 'htn_failed';
    }
    if (steps.length === 0) return { ok: false, steps, reason: reason || 'no_plan' };
    // Verify against GOLD initial state and GOLD goals as external physical VAL oracle
    const val = verifyStripsPlan(goldInit, goldGoals, actions, steps);
    return { ok: val.valid, steps, reason: val.reason ?? '' };
  };

  if (opts.rawLmBaseline) {
    const lb = canCallLoopback(opts);
    if (!lb.ok) {
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: [],
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens: rawPromptTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
      };
    }
    const actionIds = actions.map((a) => a.id);
    const sys =
      'Find a valid action sequence solving the planning task. ' +
      `Output ONLY one action per line using exact action names: [${actionIds.slice(0, 12).join(', ')}, ...]`;
    const lmInputTokens = estimateTokenCount(`${sys}\n${task.prosePrompt}`);
    try {
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sys,
        prompt: `${task.prosePrompt}\nPlan:`,
        temperature: 0,
        maxTokens: 320,
      });
      const lmOutputTokens = estimateTokenCount(rawReply);
      const validActionSet = new Set(actionIds);
      const steps = parseRawLmPlanSteps(rawReply, validActionSet);
      const val = steps.length > 0 ? verifyStripsPlan(goldInit, goldGoals, actions, steps) : { valid: false, reason: 'No valid action steps extracted.' };
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: val.valid,
        score: val.valid ? 1 : 0,
        predicted: steps,
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: rawReply,
        details: { planLength: steps.length, verifierReason: val.reason },
      };
    } catch (err) {
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: [],
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (!opts.useLoopbackModel && !opts.strictLmOnly && !opts.cognitiveLoop) {
    const parsed = parsePlanBenchProseDeterministic(task);
    const res = solveAndVerify(parsed.initFacts, parsed.goalFacts);
    return {
      suite: 'planbench',
      taskId: task.id,
      mode: 'deterministic-parser',
      passed: res.ok,
      score: res.ok ? 1 : 0,
      predicted: res.steps,
      expected: 'valid_plan',
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 100,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: `init: ${Object.keys(parsed.initFacts).join(', ')}\ngoal: ${parsed.goalFacts.join(', ')}`,
      details: { planLength: res.steps.length, solver: task.blocks.length <= 5 ? 'goap' : 'htn', verifierReason: res.reason },
    };
  }

  const lb = canCallLoopback(opts);
  if (!lb.ok) {
    return {
      suite: 'planbench',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: [],
      expected: 'valid_plan',
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
    };
  }

  if (opts.atomicTransducer) {
    return runAtomicPlanBenchTransducer(
      task,
      opts,
      lb.endpointUrl,
      validPreds,
      mystery,
      solveAndVerify,
      rawPromptTokens,
      startedAt,
    );
  }

  const predVocab = mystery
    ? 'craves_x_y, planet_x, province_x, pain_x, harmony'
    : 'on_x_y, ontable_x, clear_x, holding_x, handempty';
  const exampleLines = mystery
    ? [
        'Example:',
        'init: harmony, planet_a, craves_b_a, province_b',
        'goal: craves_a_b',
      ]
    : [
        'Example:',
        'init: handempty, ontable_a, on_b_a, clear_b',
        'goal: on_a_b',
      ];
  const sysContract = [
    'Extract ONLY the initial STRIPS state and goal predicates from the problem.',
    `Blocks: [${task.blocks.join(', ')}]`,
    `Allowed predicate templates: ${predVocab}`,
    'Output EXACTLY two lines and nothing else:',
    'init: pred1, pred2, ...',
    'goal: pred1, pred2, ...',
    ...exampleLines,
  ].join('\n');

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let promptNow = `${task.prosePrompt}\nOutput ONLY init: and goal: lines:`;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];
  let lastReply = '';
  let lastDiag = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const inTok = estimateTokenCount(`${sysContract}\n${promptNow}`);
    totalIn += inTok;
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sysContract,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 256,
      });
    } catch (err) {
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: [],
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
        turns,
      };
    }

    lastReply = rawReply;
    const outTok = estimateTokenCount(rawReply);
    totalOut += outTok;
    const spec = parsePlanBenchSpec(rawReply, validPreds);
    const stateErr = spec.hasSections ? validateBlocksworldConsistency(spec.initFacts, task.blocks, mystery) : null;

    if (!spec.hasSections || Object.keys(spec.initFacts).length === 0 || spec.goalFacts.length === 0) {
      lastDiag = 'Compiler Error: Output must contain both "init: ..." and "goal: ..." lines using valid predicate tokens.';
    } else if (spec.hallucinated.length > 0) {
      lastDiag = `Compiler Error: Unknown predicate symbol(s): [${spec.hallucinated.join(', ')}].`;
    } else if (stateErr) {
      lastDiag = `Physical Invariant Error: ${stateErr}`;
    } else {
      const res = solveAndVerify(spec.initFacts, spec.goalFacts);
      turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
      return {
        suite: 'planbench',
        taskId: task.id,
        mode: successModeForOpts(opts),
        passed: res.ok,
        score: res.ok ? 1 : 0,
        predicted: res.steps,
        expected: 'valid_plan',
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: calcReductionPct(res.ok, rawPromptTokens, totalIn),
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        compiledSpec: stripLmWrappers(rawReply),
        rawModelReply: rawReply,
        hallucinatedSymbols: [],
        turns,
        details: { planLength: res.steps.length, solver: task.blocks.length <= 5 ? 'goap' : 'htn', verifierReason: res.reason },
      };
    }

    turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastDiag, accepted: false });
    promptNow = `${task.prosePrompt}\nPrevious attempt:\n${rawReply}\n${lastDiag}\nCorrected init: and goal: lines:`;
  }

  return {
    suite: 'planbench',
    taskId: task.id,
    mode: failModeForOpts(opts),
    passed: false,
    score: 0,
    predicted: [],
    expected: 'valid_plan',
    rawPromptTokens,
    lmInputTokens: totalIn,
    lmOutputTokens: totalOut,
    contextReductionPct: 0,
    timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
    rawModelReply: lastReply,
    fallbackReason: lastDiag,
    turns,
  };
}

export function buildPlanBenchBuiltInTasks(): PlanBenchTask[] {
  return [
    {
      id: 'plan-bw-sussman',
      title: 'Blocksworld 3-Block Sussman Anomaly (GOAP)',
      domain: 'blocksworld',
      blocks: ['a', 'b', 'c'],
      prosePrompt:
        'As initial conditions I have that the hand is empty, block a is on the table, block b is on the table, ' +
        'block c is on block a, block b is clear, and block c is clear. ' +
        'My goal is to have block a on block b and block b on block c.',
      expectedInit: ['handempty', 'ontable_a', 'ontable_b', 'on_c_a', 'clear_b', 'clear_c'],
      expectedGoal: ['on_a_b', 'on_b_c'],
    },
    {
      id: 'plan-bw-4stack',
      title: 'Blocksworld 4-Block Tower Inversion (GOAP)',
      domain: 'blocksworld',
      blocks: ['a', 'b', 'c', 'd'],
      prosePrompt:
        'As initial conditions I have that the hand is empty, block a is on the table, block b is on block a, ' +
        'block c is on block b, block d is on block c, and block d is clear. ' +
        'My goal is to have block a on block b, block b on block c, and block c on block d.',
      expectedInit: ['handempty', 'ontable_a', 'on_b_a', 'on_c_b', 'on_d_c', 'clear_d'],
      expectedGoal: ['on_a_b', 'on_b_c', 'on_c_d'],
    },
    {
      id: 'plan-bw-5twin',
      title: 'Blocksworld 5-Block Twin Towers Swap (GOAP)',
      domain: 'blocksworld',
      blocks: ['a', 'b', 'c', 'd', 'e'],
      prosePrompt:
        'As initial conditions I have that the hand is empty, block a is on the table, block b is on block a, ' +
        'block c is on the table, block d is on block c, block e is on block d, block b is clear, and block e is clear. ' +
        'My goal is to have block a on block e, block e on block c, and block d on block b.',
      expectedInit: ['handempty', 'ontable_a', 'on_b_a', 'ontable_c', 'on_d_c', 'on_e_d', 'clear_b', 'clear_e'],
      expectedGoal: ['on_a_e', 'on_e_c', 'on_d_b'],
    },
    {
      id: 'plan-mystery-sussman',
      title: 'Mystery Blocksworld 3-Block Obfuscated Sussman Anomaly (GOAP)',
      domain: 'mystery',
      blocks: ['a', 'b', 'c'],
      prosePrompt:
        'As initial conditions I have that harmony holds, planet a, planet b, province b, province c, and object c craves object a. ' +
        'My goal is to have object a craves object b and object b craves object c.',
      expectedInit: ['harmony', 'planet_a', 'planet_b', 'province_b', 'province_c', 'craves_c_a'],
      expectedGoal: ['craves_a_b', 'craves_b_c'],
    },
    {
      id: 'plan-mystery-4swap',
      title: 'Mystery Blocksworld 4-Object Semantic Shift (GOAP)',
      domain: 'mystery',
      blocks: ['a', 'b', 'c', 'd'],
      prosePrompt:
        'As initial conditions I have that harmony holds, planet a, planet c, object b craves object a, object d craves object c, province b, and province d. ' +
        'My goal is to have object a craves object d, object d craves object b, and object c craves object a.',
      expectedInit: ['harmony', 'planet_a', 'planet_c', 'craves_b_a', 'craves_d_c', 'province_b', 'province_d'],
      expectedGoal: ['craves_a_d', 'craves_d_b', 'craves_c_a'],
    },
    {
      id: 'plan-bw-7htn',
      title: 'Blocksworld 7-Block Multi-Stack Scalability (Zero-Clone FactArena HTN)',
      domain: 'blocksworld',
      blocks: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      prosePrompt:
        'As initial conditions I have that the hand is empty, block a is on the table, block b is on block a, block c is on block b, ' +
        'block d is on the table, block e is on block d, block f is on block e, block g is on the table, block c is clear, block f is clear, and block g is clear. ' +
        'My goal is to have block g on block f, block f on block e, block e on block d, block d on block c, block c on block b, and block b on block a.',
      expectedInit: [
        'handempty', 'ontable_a', 'on_b_a', 'on_c_b', 'ontable_d', 'on_e_d', 'on_f_e', 'ontable_g',
        'clear_c', 'clear_f', 'clear_g',
      ],
      expectedGoal: ['on_g_f', 'on_f_e', 'on_e_d', 'on_d_c', 'on_c_b', 'on_b_a'],
    },
  ];
}

// ============================================================================
// BENCHMARK 5: CLADDER CAUSAL INFERENCE (Pearl Rungs 1-3 Bayesian Engine)
// ============================================================================

export interface CladderTask {
  id: string;
  title: string;
  rung: 'association' | 'intervention' | 'counterfactual';
  question: string;
  expectedAnswer: 'yes' | 'no';
  referenceLoreScript: string;
}

type ParsedCausalQuery =
  | {
      kind: 'ate';
      treatment: string;
      treat: string;
      control: string;
      outcome: string;
      state: string;
      rung: 'association' | 'intervention';
      conditioning: Record<string, string>;
      expectDirection: 'positive' | 'negative';
    }
  | {
      kind: 'prob';
      query: string;
      state: string;
      evidence: Record<string, string>;
      interventions: Record<string, string>;
      factual: Record<string, string>;
      rung: 'association' | 'intervention' | 'counterfactual';
      cmp: 'gt' | 'lt';
      thresholdMilli: number;
    };

function parseKeyValMap(raw: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const part of raw.split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (k && v && v.toLowerCase() !== 'none') out[k] = v;
    }
  }
  return out;
}

function parseCausalArgs(argBody: string): Record<string, string> {
  const args: Record<string, string> = Object.create(null);
  const re = /([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:"([^"]*)"|([^,)]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(argBody)) !== null) {
    args[m[1].trim().toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
  }
  return args;
}

function parseCausalQueryDirective(raw: string): ParsedCausalQuery | null {
  const clean = stripLmWrappers(raw);
  const ateM = /@CAUSAL_QUERY\s*:\s*ate\s*\(([\s\S]*?)\)/i.exec(clean);
  if (ateM) {
    const a = parseCausalArgs(ateM[1]);
    if (!a.treatment || !a.outcome) return null;
    const rung: 'association' | 'intervention' = a.rung?.toLowerCase() === 'association' ? 'association' : 'intervention';
    const exp = (a.expect ?? 'positive').toLowerCase();
    return {
      kind: 'ate',
      treatment: a.treatment,
      treat: a.treat ?? 'yes',
      control: a.control ?? 'no',
      outcome: a.outcome,
      state: a.state ?? 'yes',
      rung,
      conditioning: a.conditioning || a.evidence ? parseKeyValMap(a.conditioning ?? a.evidence) : Object.create(null),
      expectDirection: exp.includes('neg') || exp.includes('lt') || exp.includes('decreas') ? 'negative' : 'positive',
    };
  }

  const cfM = /@CAUSAL_QUERY\s*:\s*counterfactual\s*\(([\s\S]*?)\)/i.exec(clean);
  if (cfM) {
    const a = parseCausalArgs(cfM[1]);
    if (!a.treatment || !a.outcome) return null;
    const thresh = a.threshold !== undefined ? Math.round(Number(a.threshold) * 1000) : 500;
    const cmp: 'gt' | 'lt' = (a.cmp ?? '').toLowerCase() === 'lt' ? 'lt' : 'gt';
    return {
      kind: 'prob',
      query: a.outcome,
      state: a.state ?? 'yes',
      evidence: Object.create(null),
      interventions: { [a.treatment]: a.do ?? 'no' },
      factual: a.factual ? parseKeyValMap(a.factual) : Object.create(null),
      rung: 'counterfactual',
      cmp,
      thresholdMilli: Number.isFinite(thresh) ? thresh : 500,
    };
  }

  const probM = /@CAUSAL_QUERY\s*:\s*prob\s*\(([\s\S]*?)\)/i.exec(clean);
  if (probM) {
    const a = parseCausalArgs(probM[1]);
    const query = a.query ?? a.outcome;
    if (!query) return null;
    const rungRaw = (a.rung ?? 'association').toLowerCase();
    const rung: 'association' | 'intervention' | 'counterfactual' =
      rungRaw === 'intervention' ? 'intervention' : rungRaw === 'counterfactual' ? 'counterfactual' : 'association';
    const thresh = a.threshold !== undefined ? Math.round(Number(a.threshold) * 1000) : 500;
    const cmp: 'gt' | 'lt' = (a.cmp ?? '').toLowerCase() === 'lt' ? 'lt' : 'gt';
    return {
      kind: 'prob',
      query,
      state: a.state ?? 'yes',
      evidence: a.evidence ? parseKeyValMap(a.evidence) : Object.create(null),
      interventions: a.do ? parseKeyValMap(a.do) : Object.create(null),
      factual: a.factual ? parseKeyValMap(a.factual) : Object.create(null),
      rung,
      cmp,
      thresholdMilli: Number.isFinite(thresh) ? thresh : 500,
    };
  }

  return null;
}

function validateAndRunCausalSpec(
  bayesNodes: BayesNodeDef[],
  query: ParsedCausalQuery,
): { ok: true; answer: 'yes' | 'no'; valueMilli: number } | { ok: false; error: string } {
  if (bayesNodes.length === 0) {
    return { ok: false, error: 'Compiler Error: No @BAYES:Node { states: ... parents: ... cpt: ... } blocks found.' };
  }
  for (const d of bayesNodes) {
    if (d.parents.includes(d.id)) {
      return {
        ok: false,
        error: `Bayesian Compiler Error: Node "${d.id}" cannot list itself as a parent. Root nodes must use "parents: none".`,
      };
    }
  }
  let net;
  try {
    net = compileBayesianNetwork(bayesNodes);
  } catch (err) {
    return { ok: false, error: `Bayesian Compiler Error: ${err instanceof Error ? err.message : String(err)}` };
  }

  const hasNodeState = (nodeId: string, st: string): string | null => {
    const idx = net.nodeToIndex.get(nodeId);
    if (idx === undefined) return `Unknown Bayes node "${nodeId}" (declared: [${net.nodeIds.join(', ')}]).`;
    if (!net.statesByNode[idx].includes(st)) {
      return `Unknown state "${st}" for node "${nodeId}" (valid: [${net.statesByNode[idx].join(', ')}]).`;
    }
    return null;
  };

  if (query.kind === 'ate') {
    const err =
      hasNodeState(query.treatment, query.treat) ??
      hasNodeState(query.treatment, query.control) ??
      hasNodeState(query.outcome, query.state);
    if (err) return { ok: false, error: err };

    const eff = computeCausalEffectMilli(bayesNodes, {
      treatmentNode: query.treatment,
      treatState: query.treat,
      controlState: query.control,
      outcomeNode: query.outcome,
      outcomeState: query.state,
      rung: query.rung,
      conditioningEvidence: query.conditioning,
    });
    const matched = query.expectDirection === 'negative' ? eff.effectMilli < 0 : eff.effectMilli > 0;
    return { ok: true, answer: matched ? 'yes' : 'no', valueMilli: eff.effectMilli };
  }

  const qErr = hasNodeState(query.query, query.state);
  if (qErr) return { ok: false, error: qErr };

  if (query.rung === 'counterfactual') {
    const cf = evaluateCounterfactual(bayesNodes, {
      factualEvidence: query.factual,
      interventions: query.interventions,
      queryNodeId: query.query,
    });
    const pMilli = cf.distribution[query.state] ?? 0;
    const ok = query.cmp === 'lt' ? pMilli < query.thresholdMilli : pMilli > query.thresholdMilli;
    return { ok: true, answer: ok ? 'yes' : 'no', valueMilli: pMilli };
  }

  if (query.rung === 'intervention') {
    const res = interveneAndInfer(bayesNodes, query.interventions, query.evidence);
    const pMilli = res.posteriors[query.query]?.[query.state] ?? 0;
    const ok = query.cmp === 'lt' ? pMilli < query.thresholdMilli : pMilli > query.thresholdMilli;
    return { ok: true, answer: ok ? 'yes' : 'no', valueMilli: pMilli };
  }

  const res = inferPosteriors(net, query.evidence);
  const pMilli = res.posteriors[query.query]?.[query.state] ?? 0;
  const ok = query.cmp === 'lt' ? pMilli < query.thresholdMilli : pMilli > query.thresholdMilli;
  return { ok: true, answer: ok ? 'yes' : 'no', valueMilli: pMilli };
}

function parseAndNormalizeBayesNodes(raw: string): BayesNodeDef[] {
  // Normalize inline `@BAYES:X { states: ... | parents: ... | cpt: ... }` property separators into newlines
  // and scale decimal probabilities (`0.02`, `0.9`, `1.0`) in `cpt:` lines into milli-units (`20`, `900`, `1000`).
  const withNewlines = String(raw ?? '').replace(
    /\s*[|;]\s*(states|parents|cpt|cpt_milli)\s*:/gi,
    '\n$1:',
  );
  const scaled = withNewlines.replace(
    /^([ \t]*(?:cpt|cpt_milli)\s*:.*)$/gim,
    (line) =>
      line.replace(/\b(\d*\.\d+)\b/g, (tok) => {
        const val = Number(tok);
        return Number.isFinite(val) ? String(Math.round(val * 1000)) : tok;
      }),
  );
  return compileLoreScriptBayesNodes(scaled);
}

const CLADDER_SYSTEM_CONTRACT = [
  'Formalize the causal probability problem into @BAYES blocks + ONE @CAUSAL_QUERY directive.',
  'Each @BAYES:Node block uses milli-probabilities (1000 = 1.0) or decimals (0.0..1.0):',
  '@BAYES:X {',
  '  states: yes, no',
  '  parents: none',
  '  cpt: 500, 500',
  '}',
  'Root nodes have NO parents ("parents: none").',
  'End with ONE @CAUSAL_QUERY line:',
  '  @CAUSAL_QUERY:ate(treatment: "X", treat: "yes", control: "no", outcome: "Y", state: "yes", rung: "association|intervention", expect: "positive|negative")',
  '  @CAUSAL_QUERY:prob(query: "Y", state: "yes", evidence: "A=yes", do: "X=yes", rung: "association|intervention", cmp: "gt|lt", threshold: 0.5)',
  '  @CAUSAL_QUERY:counterfactual(treatment: "X", do: "no", outcome: "Y", state: "yes", factual: "X=yes, Y=yes", cmp: "gt|lt", threshold: 0.5)',
  '',
  'Example:',
  '@BAYES:Rain {',
  '  states: yes, no',
  '  parents: none',
  '  cpt: 200, 800',
  '}',
  '@BAYES:Wet {',
  '  states: yes, no',
  '  parents: Rain',
  '  cpt: 900, 100 | 100, 900',
  '}',
  '@CAUSAL_QUERY:ate(treatment: "Rain", treat: "yes", control: "no", outcome: "Wet", state: "yes", rung: "intervention", expect: "positive")',
].join('\n');

function cladderStage1JsonToLoreScript(jsonObj: Record<string, unknown>): string | null {
  if (!Array.isArray(jsonObj.nodes) || jsonObj.nodes.length === 0) return null;
  const blocks: string[] = [];
  for (const rawNode of jsonObj.nodes) {
    if (!rawNode || typeof rawNode !== 'object') continue;
    const rec = rawNode as Record<string, unknown>;
    const rawId = typeof rec.id === 'string' ? rec.id.trim().replace(/[^A-Za-z0-9_]+/g, '_') : '';
    if (!rawId) continue;
    const rawStates = Array.isArray(rec.states)
      ? rec.states.map((s) => String(s ?? '').trim()).filter(Boolean)
      : [];
    const states = rawStates.length >= 2 ? rawStates : ['yes', 'no'];
    const parents = Array.isArray(rec.parents)
      ? rec.parents
          .map((p) => String(p ?? '').trim().replace(/[^A-Za-z0-9_]+/g, '_'))
          .filter((p) => p && p.toLowerCase() !== 'none' && p.toLowerCase() !== 'null')
      : [];
    const cptNums = Array.isArray(rec.cpt)
      ? rec.cpt.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v >= 0)
      : [];
    if (cptNums.length === 0) continue;
    const maxVal = Math.max(...cptNums);
    const scale1000 = maxVal <= 1 && cptNums.some((v) => v > 0);
    const scaled = cptNums.map((v) => Math.round(scale1000 || !Number.isInteger(v) ? v * 1000 : v));
    const rowSize = states.length;
    const rows: string[] = [];
    for (let i = 0; i < scaled.length; i += rowSize) {
      rows.push(scaled.slice(i, i + rowSize).join(', '));
    }
    blocks.push(
      `@BAYES:${rawId} {\n  states: ${states.join(', ')}\n  parents: ${parents.length > 0 ? parents.join(', ') : 'none'}\n  cpt: ${rows.join(' | ')}\n}`,
    );
  }
  return blocks.length > 0 ? blocks.join('\n') : null;
}

async function runTwoStageCladderTransducer(
  task: CladderTask,
  opts: BenchLmOptions,
  lbEndpoint: string,
  rawPromptTokens: number,
  startedAt: number,
): Promise<CommonBenchResult> {
  const stage1JsonSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            states: { type: 'array', items: { type: 'string' } },
            parents: { type: 'array', items: { type: 'string' } },
            cpt: { type: 'array', items: { type: 'number' } },
          },
          required: ['id', 'states', 'parents', 'cpt'],
          additionalProperties: false,
        },
      },
    },
    required: ['nodes'],
    additionalProperties: false,
  };

  const frame = compileAfferentSensoryFrame(task.question, { domain: 'cladder', mimir: DEFAULT_MIMIR });
  const stage1Sys = [
    'Formalize ONLY the causal variables and probability tables from the scenario as JSON {"nodes":[...]}.',
    'Rules: root nodes have "parents": [] (never list self as parent); states=["yes","no"]; cpt uses integer milli-units (e.g. [200,800] or [900,100,100,900]). Formalize EVERY variable mentioned.',
    'Example:',
    '{"nodes":[{"id":"Rain","states":["yes","no"],"parents":[],"cpt":[200,800]},{"id":"Wet","states":["yes","no"],"parents":["Rain"],"cpt":[900,100,100,900]}]}',
  ].join('\n');
  const atomicNodeSys = [
    'Formalize ONE causal Bayes variable into JSON {"id","states","parents","cpt"}.',
    'Rules: match exact id & states; use parents=[""] for root nodes or list parent IDs; cpt is a flat row-major list of integer milli-probabilities (1000 = 1.0).',
    'Example: {"id":"Rain","states":["yes","no"],"parents":[""],"cpt":[200,800]}',
  ].join('\n');

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];
  let bayesNodes: BayesNodeDef[] = [];
  let stage1Spec = '';
  let lastReply = '';
  let lastDiag = '';

  const nodeFrames = frame.causalHint?.nodeFrames ?? [];
  try {
    if (opts.atomicTransducer !== false && nodeFrames.length >= 2) {
      const atomicNodeSpecs: string[] = [];
      let wholeNetworkResolved = false;

      for (const nf of nodeFrames) {
        if (wholeNetworkResolved) break;
        const expectedCptLen = (1 << nf.candidateParents.length) * nf.states.length;
        const distinctCpts = Array.from(new Set(nf.candidateCptMilli));
        const nodeJsonSchema: Record<string, unknown> = {
          type: 'object',
          properties: {
            id: { type: 'string', enum: [nf.id] },
            states: { type: 'array', items: { type: 'string', enum: nf.states } },
            parents: {
              type: 'array',
              items: {
                type: 'string',
                enum: nf.candidateParents.length > 0 ? nf.candidateParents : [''],
              },
            },
            cpt: {
              type: 'array',
              items: {
                type: 'integer',
                ...(distinctCpts.length > 0 ? { enum: distinctCpts } : {}),
              },
            },
          },
          required: ['id', 'states', 'parents', 'cpt'],
          additionalProperties: false,
        };
        const nfDigest = `id=${nf.id}, states=[${nf.states.join(', ')}], parents=[${nf.candidateParents.join(', ')}], candidate_cpt_milli=[${nf.candidateCptMilli.join(', ')}] (needs ${expectedCptLen} ints)`;
        let nodePrompt = `${task.question}\nProprioceptive Node Frame: ${nfDigest}\nOutput JSON {"nodes":[...]} or single node {"id","states","parents","cpt"} for variable ${nf.id}:`;
        let nodeAccepted = false;

        for (let turn = 1; turn <= maxTurns; turn += 1) {
          const inTok = estimateTokenCount(`${atomicNodeSys}\n${nodePrompt}`);
          totalIn += inTok;
          const rawReply = await callLoopbackTextModel({
            endpointUrl: lbEndpoint,
            modelName: opts.modelName,
            apiFormat: opts.apiFormat,
            system: atomicNodeSys,
            prompt: nodePrompt,
            temperature: 0,
            maxTokens: 256,
            jsonSchema: nodeJsonSchema,
          });
          lastReply = rawReply;
          const outTok = estimateTokenCount(rawReply);
          totalOut += outTok;
          const clean = stripLmWrappers(rawReply);
          const s1Json = parseJsonObjectLenient(clean);

          // Backward compatibility: handle plain-text @BAYES blocks OR whole-network {"nodes":[...]} mock replies
          if (!s1Json || Array.isArray(s1Json.nodes)) {
            const canonicalWhole = s1Json ? cladderStage1JsonToLoreScript(s1Json) : null;
            const wholeLore = canonicalWhole ?? clean;
            const wholeNodes = parseAndNormalizeBayesNodes(wholeLore);
            let err: string | null = null;
            if (s1Json) {
              const reflexWhole = validateLmProposalAgainstProprioception(frame, s1Json, { stage: 'bayes' });
              if (!reflexWhole.ok && reflexWhole.diagnostic) err = reflexWhole.diagnostic;
            }
            if (!err && wholeNodes.length === 0) {
              err = 'Compiler Error: No valid causal nodes with states, parents, and cpt found.';
            } else if (!err) {
              for (const d of wholeNodes) {
                if (d.parents.includes(d.id)) {
                  err = `Bayesian Compiler Error: Node "${d.id}" cannot list itself as parent; root nodes must use "parents: none".`;
                  break;
                }
              }
              if (!err) {
                try {
                  compileBayesianNetwork(wholeNodes);
                } catch (e) {
                  err = `Bayesian Compiler Error: ${e instanceof Error ? e.message : String(e)}`;
                }
              }
            }
            if (!err) {
              bayesNodes = wholeNodes;
              stage1Spec = wholeLore;
              turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
              wholeNetworkResolved = true;
              nodeAccepted = true;
              break;
            }
            lastDiag = err;
            turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: err, accepted: false });
            nodePrompt = `${task.question}\nProprioceptive Node Frame: ${nfDigest}\nPrevious attempt:\n${clean}\n${err}\nFix the JSON nodes object:`;
            continue;
          }

          // Atomic single-node path: {"id","states","parents","cpt"}
          const reflexNode = validateSingleCausalNodeProposal(nf, s1Json);
          let err: string | null = !reflexNode.ok && reflexNode.diagnostic ? reflexNode.diagnostic : null;
          const canonicalSingle = !err ? cladderStage1JsonToLoreScript({ nodes: [s1Json] }) : null;
          const singleParsed = canonicalSingle ? parseAndNormalizeBayesNodes(canonicalSingle) : [];
          if (!err && (!canonicalSingle || singleParsed.length !== 1)) {
            err = `Compiler Error: Could not compile atomic Bayes node "${nf.id}".`;
          }
          if (!err) {
            atomicNodeSpecs.push(canonicalSingle!);
            turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
            nodeAccepted = true;
            break;
          }
          lastDiag = err;
          turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: err, accepted: false });
          nodePrompt = `${task.question}\nProprioceptive Node Frame: ${nfDigest}\nPrevious attempt:\n${clean}\n${err}\nFix JSON node "${nf.id}":`;
        }

        if (!nodeAccepted) {
          bayesNodes = [];
          break;
        }
      }

      if (!wholeNetworkResolved && atomicNodeSpecs.length === nodeFrames.length) {
        const joinedSpec = atomicNodeSpecs.join('\n');
        const combinedNodes = parseAndNormalizeBayesNodes(joinedSpec);
        try {
          compileBayesianNetwork(combinedNodes);
          bayesNodes = combinedNodes;
          stage1Spec = joinedSpec;
        } catch (e) {
          lastDiag = `Bayesian Compiler Error: ${e instanceof Error ? e.message : String(e)}`;
          bayesNodes = [];
        }
      }
    } else {
      let s1Prompt = `${task.question}\nProprioceptive Causal Frame: ${frame.digestLine}\nOutput JSON {"nodes":[...]} for ALL variables:`;
      for (let turn = 1; turn <= maxTurns; turn += 1) {
        const inTok = estimateTokenCount(`${stage1Sys}\n${s1Prompt}`);
        totalIn += inTok;
        const rawReply = await callLoopbackTextModel({
          endpointUrl: lbEndpoint,
          modelName: opts.modelName,
          apiFormat: opts.apiFormat,
          system: stage1Sys,
          prompt: s1Prompt,
          temperature: 0,
          maxTokens: 512,
          jsonSchema: stage1JsonSchema,
        });
        lastReply = rawReply;
        const outTok = estimateTokenCount(rawReply);
        totalOut += outTok;
        const clean = stripLmWrappers(rawReply);
        const s1Json = parseJsonObjectLenient(clean);
        const canonicalStage1 = s1Json ? cladderStage1JsonToLoreScript(s1Json) : null;
        const loreSource = canonicalStage1 ?? clean;
        const nodes = parseAndNormalizeBayesNodes(loreSource);

        let err: string | null = null;
        if (s1Json) {
          const reflex1 = validateLmProposalAgainstProprioception(frame, s1Json, { stage: 'bayes' });
          if (!reflex1.ok && reflex1.diagnostic) {
            err = reflex1.diagnostic;
          }
        }
        if (!err && nodes.length === 0) {
          err = 'Compiler Error: No valid causal nodes with states, parents, and cpt found.';
        } else if (!err) {
          for (const d of nodes) {
            if (d.parents.includes(d.id)) {
              err = `Bayesian Compiler Error: Node "${d.id}" cannot list itself as parent; root nodes must use "parents: none".`;
              break;
            }
          }
          if (!err) {
            try {
              compileBayesianNetwork(nodes);
            } catch (e) {
              err = `Bayesian Compiler Error: ${e instanceof Error ? e.message : String(e)}`;
            }
          }
        }

        if (!err) {
          bayesNodes = nodes;
          stage1Spec = loreSource;
          turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
          break;
        }

        lastDiag = err;
        turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: err, accepted: false });
        s1Prompt = `${task.question}\nProprioceptive Causal Frame: ${frame.digestLine}\nPrevious attempt:\n${clean}\n${err}\nFix the JSON nodes object:`;
      }
    }

    if (bayesNodes.length === 0) {
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: '',
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: lastReply,
        fallbackReason: lastDiag,
        turns,
      };
    }

    const nodeIds = bayesNodes.map((n) => n.id);
    const allStates = Array.from(new Set(['yes', 'no', ...bayesNodes.flatMap((n) => n.states)]));
    const ch = frame.causalHint;
    const treatNodeObj = ch?.treatmentHint ? bayesNodes.find((n) => n.id === ch.treatmentHint) : undefined;
    const outcomeNodeObj = ch?.outcomeHint ? bayesNodes.find((n) => n.id === ch.outcomeHint) : undefined;
    const treatStateEnum = treatNodeObj ? treatNodeObj.states : allStates;
    const outcomeStateEnum = outcomeNodeObj ? outcomeNodeObj.states : allStates;

    const stage2JsonSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ch ? [ch.kindHint] : ['ate', 'prob', 'counterfactual'] },
        rung: { type: 'string', enum: ch ? [ch.rung] : ['association', 'intervention', 'counterfactual'] },
        treatment: {
          type: 'string',
          enum:
            ch && ch.kindHint === 'prob' && ch.rung === 'association'
              ? ['']
              : ch?.treatmentHint && nodeIds.includes(ch.treatmentHint)
                ? [ch.treatmentHint]
                : ['', ...nodeIds],
        },
        outcome: {
          type: 'string',
          enum: ch?.outcomeHint && nodeIds.includes(ch.outcomeHint) ? [ch.outcomeHint] : nodeIds,
        },
        state: { type: 'string', enum: outcomeStateEnum },
        treat: { type: 'string', enum: treatStateEnum },
        control: { type: 'string', enum: treatStateEnum },
        evidence: { type: 'string', enum: ch?.evidenceExprHint ? [ch.evidenceExprHint] : [''] },
        do_expr: { type: 'string', enum: ch?.doExprHint ? [ch.doExprHint] : [''] },
        factual: { type: 'string', enum: ch?.factualExprHint ? [ch.factualExprHint] : [''] },
        expect: { type: 'string', enum: ch ? [ch.expectHint] : ['positive', 'negative', 'gt_half', 'lt_half'] },
      },
      required: [
        'kind',
        'rung',
        'treatment',
        'outcome',
        'state',
        'treat',
        'control',
        'evidence',
        'do_expr',
        'factual',
        'expect',
      ],
      additionalProperties: false,
    };

    const schemaSummary = bayesNodes.map((n) => `${n.id}(states=[${n.states.join(',')}])`).join(', ');
    const stage2Sys = [
      'Translate the causal question into JSON using ONLY the declared nodes & states.',
      `Declared Bayes schema: ${schemaSummary}`,
      'Rules:',
      '- For ate queries, set "treat" to the active/first treatment state and "control" to the baseline/second state.',
      '- Observational or causal effect ("increase/decrease/correlate") -> kind="ate", rung="association" or "intervention", distinct treatment & outcome, evidence="<cond>=<state>" or "", do_expr="", factual="".',
      '- Posterior probability P(outcome | evidence) or P(outcome | do(...)) -> kind="prob", rung="association" or "intervention", outcome=<node>, state=<val>, evidence="<var>=<val>" or "", do_expr="<var>=<val>" or "", factual="", expect="gt_half" or "lt_half".',
      '- Counterfactual ("would outcome had treatment been alt given factual") -> kind="counterfactual", rung="counterfactual", outcome=<node>, do_expr="<var>=<alt>", factual="<var>=<obs>".',
    ].join('\n');

    const queryHintLine = ch
      ? `Proprioceptive Query Hint: rung=${ch.rung}, kind=${ch.kindHint}, expect=${ch.expectHint}${ch.treatmentHint ? `, treatment=${ch.treatmentHint}` : ''}${ch.outcomeHint ? `, outcome=${ch.outcomeHint}` : ''}${ch.evidenceExprHint ? `, evidence=${ch.evidenceExprHint}` : ''}${ch.doExprHint ? `, do_expr=${ch.doExprHint}` : ''}${ch.factualExprHint ? `, factual=${ch.factualExprHint}` : ''}`
      : '';
    let s2Prompt = `Question: ${task.question}\nDeclared schema: ${schemaSummary}\n${queryHintLine}\nOutput JSON causal query:`;
    for (let turn = 1; turn <= maxTurns; turn += 1) {
      const inTok = estimateTokenCount(`${stage2Sys}\n${s2Prompt}`);
      totalIn += inTok;
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lbEndpoint,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: stage2Sys,
        prompt: s2Prompt,
        temperature: 0,
        maxTokens: 160,
        jsonSchema: stage2JsonSchema,
      });
      lastReply = rawReply;
      const outTok = estimateTokenCount(rawReply);
      totalOut += outTok;
      const clean = stripLmWrappers(rawReply);
      const s2Json = parseJsonObjectLenient(clean);
      let q: ParsedCausalQuery | null = null;
      let queryLine = clean;
      let s2Err = '';

      if (s2Json && typeof s2Json.kind === 'string' && typeof s2Json.outcome === 'string') {
        const reflex2 = validateLmProposalAgainstProprioception(frame, s2Json, { stage: 'query', declaredNodeIds: nodeIds });
        if (!reflex2.ok && reflex2.diagnostic) {
          s2Err = reflex2.diagnostic;
        }
      }

      if (!s2Err && s2Json && typeof s2Json.kind === 'string' && typeof s2Json.outcome === 'string') {
        const kind = s2Json.kind.trim().toLowerCase();
        const rungRaw = typeof s2Json.rung === 'string' ? s2Json.rung.trim().toLowerCase() : 'intervention';
        const treatment = typeof s2Json.treatment === 'string' ? s2Json.treatment.trim() : '';
        const outcome = s2Json.outcome.trim();
        const state = typeof s2Json.state === 'string' && s2Json.state.trim() ? s2Json.state.trim() : 'yes';
        const treat = typeof s2Json.treat === 'string' && s2Json.treat.trim() ? s2Json.treat.trim() : 'yes';
        const control = typeof s2Json.control === 'string' && s2Json.control.trim() ? s2Json.control.trim() : 'no';
        const evidenceStr = typeof s2Json.evidence === 'string' ? s2Json.evidence.trim() : '';
        const doStr = typeof s2Json.do_expr === 'string' ? s2Json.do_expr.trim() : '';
        const factualStr = typeof s2Json.factual === 'string' ? s2Json.factual.trim() : '';
        const exp = typeof s2Json.expect === 'string' ? s2Json.expect.trim().toLowerCase() : 'positive';

        if (kind === 'ate') {
          if (!treatment || treat === control) {
            s2Err = 'ATE query requires non-empty "treatment" and distinct "treat"/"control" states.';
          } else {
            const rung: 'association' | 'intervention' = rungRaw === 'association' ? 'association' : 'intervention';
            const expectDirection: 'positive' | 'negative' =
              exp === 'negative' || exp === 'lt_half' ? 'negative' : 'positive';
            q = {
              kind: 'ate',
              treatment,
              treat,
              control,
              outcome,
              state,
              rung,
              conditioning: evidenceStr ? parseKeyValMap(evidenceStr) : Object.create(null),
              expectDirection,
            };
            queryLine = `@CAUSAL_QUERY:ate(treatment: "${treatment}", treat: "${treat}", control: "${control}", outcome: "${outcome}", state: "${state}", rung: "${rung}", expect: "${expectDirection}")`;
          }
        } else if (kind === 'counterfactual' || rungRaw === 'counterfactual') {
          const interventions = doStr
            ? parseKeyValMap(doStr)
            : treatment
              ? { [treatment]: control }
              : Object.create(null);
          const factual = factualStr ? parseKeyValMap(factualStr) : Object.create(null);
          const cmp: 'gt' | 'lt' = exp === 'negative' || exp === 'lt_half' ? 'lt' : 'gt';
          q = {
            kind: 'prob',
            query: outcome,
            state,
            evidence: Object.create(null),
            interventions,
            factual,
            rung: 'counterfactual',
            cmp,
            thresholdMilli: 500,
          };
          const doKey = treatment || Object.keys(interventions)[0] || '';
          const doVal = interventions[doKey] ?? control;
          queryLine = `@CAUSAL_QUERY:counterfactual(treatment: "${doKey}", do: "${doVal}", outcome: "${outcome}", state: "${state}", factual: "${factualStr}", cmp: "${cmp}", threshold: 0.5)`;
        } else {
          const rung: 'association' | 'intervention' | 'counterfactual' =
            rungRaw === 'intervention' ? 'intervention' : rungRaw === 'counterfactual' ? 'counterfactual' : 'association';
          const interventions = doStr
            ? parseKeyValMap(doStr)
            : treatment && rung === 'intervention'
              ? { [treatment]: treat }
              : Object.create(null);
          const cmp: 'gt' | 'lt' = exp === 'negative' || exp === 'lt_half' ? 'lt' : 'gt';
          q = {
            kind: 'prob',
            query: outcome,
            state,
            evidence: evidenceStr ? parseKeyValMap(evidenceStr) : Object.create(null),
            interventions,
            factual: factualStr ? parseKeyValMap(factualStr) : Object.create(null),
            rung,
            cmp,
            thresholdMilli: 500,
          };
          queryLine = `@CAUSAL_QUERY:prob(query: "${outcome}", state: "${state}", evidence: "${evidenceStr}", do: "${doStr}", rung: "${rung}", cmp: "${cmp}", threshold: 0.5)`;
        }
      } else if (!s2Err) {
        q = parseCausalQueryDirective(clean);
      }

      if (!q) {
        lastDiag = s2Err || 'Compiler Error: Output MUST be valid causal query JSON or @CAUSAL_QUERY:ate|prob|counterfactual(...) line.';
      } else {
        const evalRes = validateAndRunCausalSpec(bayesNodes, q);
        if (evalRes.ok) {
          const passed = evalRes.answer === task.expectedAnswer;
          if (passed) {
            DEFAULT_MIMIR.assimilateVerifiedCase(task.id, `${stage1Spec}\n${queryLine}`, 'cladder');
          }
          turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
          return {
            suite: 'cladder',
            taskId: task.id,
            mode: successModeForOpts(opts),
            passed,
            score: passed ? 1 : 0,
            predicted: evalRes.answer,
            expected: task.expectedAnswer,
            rawPromptTokens,
            lmInputTokens: totalIn,
            lmOutputTokens: totalOut,
            contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
            timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
            compiledSpec: `${stage1Spec}\n${queryLine}`,
            rawModelReply: `${stage1Spec}\n${rawReply}`,
            turns,
            details: { rung: task.rung, valueMilli: evalRes.valueMilli },
          };
        }
        lastDiag = 'error' in evalRes ? evalRes.error : 'Invalid causal spec';
      }

      turns.push({ turn: turns.length + 1, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastDiag, accepted: false });
      s2Prompt = `Question: ${task.question}\nDeclared schema: ${schemaSummary}\n${queryHintLine}\nPrevious invalid query: ${clean}\n${lastDiag}\nOutput corrected causal query JSON:`;
    }

    return {
      suite: 'cladder',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: '',
      expected: task.expectedAnswer,
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: stage1Spec,
      rawModelReply: lastReply,
      fallbackReason: lastDiag,
      turns,
    };
  } catch (err) {
    return {
      suite: 'cladder',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: '',
      expected: task.expectedAnswer,
      rawPromptTokens,
      lmInputTokens: totalIn,
      lmOutputTokens: totalOut,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: err instanceof Error ? err.message : String(err),
      turns,
    };
  }
}

export async function runCladderTask(
  task: CladderTask,
  opts: BenchLmOptions = {},
): Promise<CommonBenchResult> {
  const startedAt = performance.now();
  const rawPromptTokens = Math.max(1, estimateTokenCount(task.question));

  if (opts.rawLmBaseline) {
    const lb = canCallLoopback(opts);
    if (!lb.ok) {
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens: rawPromptTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
      };
    }
    const sys = 'Solve the causal/probabilistic question directly. End your reply with ONLY "Answer: yes" or "Answer: no".';
    const lmInputTokens = estimateTokenCount(`${sys}\n${task.question}`);
    try {
      const rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: sys,
        prompt: `${task.question}\nAnswer:`,
        temperature: 0,
        maxTokens: 256,
      });
      const lmOutputTokens = estimateTokenCount(rawReply);
      const clean = stripLmWrappers(rawReply).toLowerCase();
      const ynM = /(?:answer\s*:\s*)?(yes|no)\b(?![\s\S]*\b(?:yes|no)\b)/i.exec(clean);
      const pred = ynM ? ynM[1].toLowerCase() : 'unknown';
      const passed = pred === task.expectedAnswer;
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed,
        score: passed ? 1 : 0,
        predicted: pred,
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        rawModelReply: rawReply,
        details: { rung: task.rung },
      };
    } catch (err) {
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: 'raw-lm-baseline',
        passed: false,
        score: 0,
        predicted: '',
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (!opts.useLoopbackModel && !opts.strictLmOnly && !opts.cognitiveLoop) {
    if (!task.referenceLoreScript?.trim()) {
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: 'deterministic-parser',
        passed: false,
        score: 0,
        predicted: '',
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens: 0,
        lmOutputTokens: 0,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: 'External CLadder row has no precompiled referenceLoreScript; run with --loopback --cognitive-loop.',
      };
    }
    const nodes = parseAndNormalizeBayesNodes(task.referenceLoreScript);
    const query = parseCausalQueryDirective(task.referenceLoreScript);
    const evalRes = query ? validateAndRunCausalSpec(nodes, query) : { ok: false as const, error: 'Missing query' };
    const predicted = evalRes.ok ? evalRes.answer : 'error';
    const passed = evalRes.ok && predicted === task.expectedAnswer;
    return {
      suite: 'cladder',
      taskId: task.id,
      mode: 'deterministic-parser',
      passed,
      score: passed ? 1 : 0,
      predicted,
      expected: task.expectedAnswer,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 100,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      compiledSpec: task.referenceLoreScript,
      details: {
        rung: task.rung,
        valueMilli: evalRes.ok ? evalRes.valueMilli : undefined,
        ...(evalRes.ok ? {} : { error: 'error' in evalRes ? evalRes.error : 'Causal evaluation failed' }),
      },
    };
  }

  const lb = canCallLoopback(opts);
  if (!lb.ok) {
    return {
      suite: 'cladder',
      taskId: task.id,
      mode: failModeForOpts(opts),
      passed: false,
      score: 0,
      predicted: '',
      expected: task.expectedAnswer,
      rawPromptTokens,
      lmInputTokens: 0,
      lmOutputTokens: 0,
      contextReductionPct: 0,
      timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
      fallbackReason: 'reason' in lb ? lb.reason : 'Loopback unavailable',
    };
  }

  if (opts.atomicTransducer) {
    return runTwoStageCladderTransducer(task, opts, lb.endpointUrl, rawPromptTokens, startedAt);
  }

  const maxTurns = opts.cognitiveLoop ? Math.max(1, Math.min(3, Math.trunc(opts.maxCognitiveTurns ?? 3))) : 1;
  let promptNow = `${task.question}\nOutput ONLY the @BAYES blocks and @CAUSAL_QUERY line:`;
  let totalIn = 0;
  let totalOut = 0;
  const turns: BenchTurnRecord[] = [];
  let lastReply = '';
  let lastDiag = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const inTok = estimateTokenCount(`${CLADDER_SYSTEM_CONTRACT}\n${promptNow}`);
    totalIn += inTok;
    let rawReply: string;
    try {
      rawReply = await callLoopbackTextModel({
        endpointUrl: lb.endpointUrl,
        modelName: opts.modelName,
        apiFormat: opts.apiFormat,
        system: CLADDER_SYSTEM_CONTRACT,
        prompt: promptNow,
        temperature: 0,
        maxTokens: 600,
      });
    } catch (err) {
      return {
        suite: 'cladder',
        taskId: task.id,
        mode: failModeForOpts(opts),
        passed: false,
        score: 0,
        predicted: '',
        expected: task.expectedAnswer,
        rawPromptTokens,
        lmInputTokens: totalIn,
        lmOutputTokens: totalOut,
        contextReductionPct: 0,
        timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
        fallbackReason: err instanceof Error ? err.message : String(err),
        turns,
      };
    }

    lastReply = rawReply;
    const outTok = estimateTokenCount(rawReply);
    totalOut += outTok;
    const clean = stripLmWrappers(rawReply);
    const nodes = parseAndNormalizeBayesNodes(clean);
    const query = parseCausalQueryDirective(clean);

    if (!query) {
      lastDiag = 'Compiler Error: Missing valid @CAUSAL_QUERY:ate|prob|counterfactual(...) line.';
    } else {
      const evalRes = validateAndRunCausalSpec(nodes, query);
      if (evalRes.ok) {
        const passed = evalRes.answer === task.expectedAnswer;
        turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, accepted: true });
        return {
          suite: 'cladder',
          taskId: task.id,
          mode: successModeForOpts(opts),
          passed,
          score: passed ? 1 : 0,
          predicted: evalRes.answer,
          expected: task.expectedAnswer,
          rawPromptTokens,
          lmInputTokens: totalIn,
          lmOutputTokens: totalOut,
          contextReductionPct: calcReductionPct(passed, rawPromptTokens, totalIn),
          timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
          compiledSpec: clean,
          rawModelReply: rawReply,
          turns,
          details: { rung: task.rung, valueMilli: evalRes.valueMilli },
        };
      }
      lastDiag = 'error' in evalRes ? evalRes.error : 'Causal evaluation failed';
    }

    turns.push({ turn, lmInputTokens: inTok, lmOutputTokens: outTok, lmReply: rawReply, diagnostic: lastDiag, accepted: false });
    promptNow = `${task.question}\nPrevious attempt:\n${clean}\n${lastDiag}\nFix all CPT sizes/parent names and output corrected @BAYES blocks + @CAUSAL_QUERY:`;
  }

  return {
    suite: 'cladder',
    taskId: task.id,
    mode: failModeForOpts(opts),
    passed: false,
    score: 0,
    predicted: '',
    expected: task.expectedAnswer,
    rawPromptTokens,
    lmInputTokens: totalIn,
    lmOutputTokens: totalOut,
    contextReductionPct: 0,
    timingMs: Math.round((performance.now() - startedAt) * 100) / 100,
    rawModelReply: lastReply,
    fallbackReason: lastDiag,
    turns,
  };
}

export function buildCladderBuiltInTasks(): CladderTask[] {
  return [
    {
      id: 'cladder-r1-base-rate',
      title: 'Rung 1 Base-Rate Diagnostic Association',
      rung: 'association',
      question:
        'A rare malfunction F affects 2% of turbines (P(F=yes)=0.02). An alarm A triggers with probability 0.90 when F=yes, and 0.10 when F=no. ' +
        'If the alarm sounds (A=yes), is the probability of malfunction F=yes greater than 50%?',
      expectedAnswer: 'no', // Posterior P(F=yes|A=yes) = (0.02*0.9)/(0.02*0.9 + 0.98*0.1) = 0.018/0.116 = 0.155 < 0.50
      referenceLoreScript: [
        '@BAYES:F {',
        '  states: yes, no',
        '  parents: none',
        '  cpt: 20, 980',
        '}',
        '@BAYES:A {',
        '  states: yes, no',
        '  parents: F',
        '  cpt: 900, 100 | 100, 900',
        '}',
        '@CAUSAL_QUERY:prob(query: "F", state: "yes", evidence: "A=yes", rung: "association", cmp: "gt", threshold: 0.5)',
      ].join('\n'),
    },
    {
      id: 'cladder-r1-berkson',
      title: 'Rung 1 Berkson Collider Selection Bias',
      rung: 'association',
      question:
        'Skill S (yes=50%) and Luck L (yes=50%) are independent causes of Fame M. Fame happens iff S=yes OR L=yes (with slight noise: 980 when either is yes, 20 when neither). ' +
        'Given we condition ONLY on famous individuals (M=yes), does having Skill S=yes negatively correlate with Luck L=yes?',
      expectedAnswer: 'yes',
      referenceLoreScript: [
        '@BAYES:S { states: yes, no | parents: none | cpt: 500, 500 }',
        '@BAYES:L { states: yes, no | parents: none | cpt: 500, 500 }',
        '@BAYES:M {',
        '  states: yes, no',
        '  parents: S, L',
        '  cpt: 980, 20 | 980, 20 | 980, 20 | 20, 980',
        '}',
        '@CAUSAL_QUERY:ate(treatment: "S", treat: "yes", control: "no", outcome: "L", state: "yes", rung: "association", conditioning: "M=yes", expect: "negative")',
      ].join('\n'),
    },
    {
      id: 'cladder-r2-simpson-reversal',
      title: 'Rung 2 Simpson Paradox Intervention Reversal (do-calculus)',
      rung: 'intervention',
      question:
        'Severity Z (severe=50%, mild=50%) confounds both Treatment X and Recovery Y. ' +
        'When Z=severe, doctors assign X=treat 90% of the time; when Z=mild, X=treat 10% of the time. ' +
        'Recovery Y under (Z=severe, X=treat) is 0.40, under (Z=severe, X=ctrl) is 0.20, ' +
        'under (Z=mild, X=treat) is 0.90, and under (Z=mild, X=ctrl) is 0.70. ' +
        'Under observational association X makes recovery look worse, but under true intervention do(X), does Treatment X INCREASE Recovery Y?',
      expectedAnswer: 'yes', // ATE = 0.5*(0.4-0.2) + 0.5*(0.9-0.7) = +0.200 > 0 despite observational E[Y|treat]=0.45 < E[Y|ctrl]=0.65!
      referenceLoreScript: [
        '@BAYES:Z { states: severe, mild | parents: none | cpt: 500, 500 }',
        '@BAYES:X { states: treat, ctrl | parents: Z | cpt: 900, 100 | 100, 900 }',
        '@BAYES:Y { states: yes, no | parents: Z, X | cpt: 400, 600 | 200, 800 | 900, 100 | 700, 300 }',
        '@CAUSAL_QUERY:ate(treatment: "X", treat: "treat", control: "ctrl", outcome: "Y", state: "yes", rung: "intervention", expect: "positive")',
      ].join('\n'),
    },
    {
      id: 'cladder-r2-frontdoor',
      title: 'Rung 2 Causal Chain / Mediator Intervention',
      rung: 'intervention',
      question:
        'Policy X activates Enzyme M (0.85 if X=yes else 0.10), and M protects Health Y (0.90 if M=yes else 0.20). ' +
        'An unobserved confounder U makes P(X=yes|U=high)=0.8, P(X=yes|U=low)=0.2, while hurting Health Y indirectly? Even simpler: direct edge X->M->Y has positive weights. ' +
        'If we intervene do(X=yes) vs do(X=no), is the interventional causal effect on Y=yes positive?',
      expectedAnswer: 'yes',
      referenceLoreScript: [
        '@BAYES:X { states: yes, no | parents: none | cpt: 500, 500 }',
        '@BAYES:M { states: yes, no | parents: X | cpt: 850, 150 | 100, 900 }',
        '@BAYES:Y { states: yes, no | parents: M | cpt: 900, 100 | 200, 800 }',
        '@CAUSAL_QUERY:ate(treatment: "X", treat: "yes", control: "no", outcome: "Y", state: "yes", rung: "intervention", expect: "positive")',
      ].join('\n'),
    },
    {
      id: 'cladder-r3-firing-squad',
      title: 'Rung 3 Counterfactual Firing Squad (Pearl Abduction-Action-Prediction)',
      rung: 'counterfactual',
      question:
        'A court issues Order U (yes=50%, no=50%) to Captain C (if U=yes then C=yes p=1.0, else 0.0). ' +
        'Captain C commands Rifle A (yes if C=yes, else no) and Rifle B (yes if C=yes, else no). ' +
        'Prisoner Dies (D=yes) if A=yes OR B=yes (p=1.0 if either yes, 0.0 if both no). ' +
        'Factually, D=yes was observed. Counterfactually, if Rifle A had NOT shot (do(A=no)), would P(D=yes) still be greater than 0.5?',
      expectedAnswer: 'yes', // Fact D=yes abduces U=yes -> C=yes -> B=yes, so even under do(A=no), B still fires -> P(D=yes)=1.000 > 0.5!
      referenceLoreScript: [
        '@BAYES:U { states: yes, no | parents: none | cpt: 500, 500 }',
        '@BAYES:C { states: yes, no | parents: U | cpt: 1000, 0 | 0, 1000 }',
        '@BAYES:A { states: yes, no | parents: C | cpt: 1000, 0 | 0, 1000 }',
        '@BAYES:B { states: yes, no | parents: C | cpt: 1000, 0 | 0, 1000 }',
        '@BAYES:D { states: yes, no | parents: A, B | cpt: 1000, 0 | 1000, 0 | 1000, 0 | 0, 1000 }',
        '@CAUSAL_QUERY:counterfactual(treatment: "A", do: "no", outcome: "D", state: "yes", factual: "D=yes", cmp: "gt", threshold: 0.5)',
      ].join('\n'),
    },
    {
      id: 'cladder-r3-regret',
      title: 'Rung 3 Counterfactual Latent Severity Necessity',
      rung: 'counterfactual',
      question:
        'Latent immunity U (strong=50%, weak=50%) determines baseline recovery, and Dose D (taken=50%, none=50%) helps recovery Y (if strong+taken: 950; strong+none: 850; weak+taken: 800; weak+none: 100). ' +
        'Factually, Dose D was NOT taken (D=none) and patient did NOT recover (Y=no). ' +
        'Had the patient taken Dose D (do(D=taken)), would the counterfactual recovery probability P(Y=yes) exceed 0.50?',
      expectedAnswer: 'yes', // Factual Y=no|D=none abduces U mostly weak (0.9 vs 0.15 => ~85.7% weak), under do(D=taken) P(Y=yes) ~ 0.143*0.95 + 0.857*0.80 ~ 0.821 > 0.50!
      referenceLoreScript: [
        '@BAYES:U { states: strong, weak | parents: none | cpt: 500, 500 }',
        '@BAYES:D { states: taken, none | parents: none | cpt: 500, 500 }',
        '@BAYES:Y {',
        '  states: yes, no',
        '  parents: U, D',
        '  cpt: 950, 50 | 850, 150 | 800, 200 | 100, 900',
        '}',
        '@CAUSAL_QUERY:counterfactual(treatment: "D", do: "taken", outcome: "Y", state: "yes", factual: "D=none, Y=no", cmp: "gt", threshold: 0.5)',
      ].join('\n'),
    },
  ];
}
