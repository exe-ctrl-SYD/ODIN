// @target: /packages/core/src/cognition/templateMining.ts [new file] | @lang: typescript | @theory: Bidirectional Grammars, AC-3 Seam Checking & Slime-Mold Selection
// @intent: Distill verified prose and AST-passing code into delexicalized typed-slot rules usable as both Ear (parser) and Mouth (realizer), with GOAP/AC-3 seam contracts and bounded slime-mold + Rune Descent counterfactual (+5) selection.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { CoreCardRecord, CoreLinkRecord } from '../persistence/store';
import type { ActionDefinition } from '../sim/contracts';
import type { ConceptHabitOverlay } from './conceptHabitOverlay';
import {
  collapseSuperpositions,
  type CspConstraintDef,
  type CspProblem,
  type CspVariableDef,
} from './cspWfc';
import { runRuneDescentSleepStep, type CalibrationTally } from './runeDescent';
import type { SituationalCortex } from './situationalCortex';

export type TemplateSlotKind =
  | 'entity'
  | 'relation'
  | 'value'
  | 'sig'
  | 'identifier'
  | 'expr'
  | 'type';

export interface TemplateSlotSpec {
  readonly name: string;
  readonly kind: TemplateSlotKind;
  readonly required: boolean;
  readonly allowedTypes?: readonly string[];
}

export interface TemplateContract {
  readonly requires: readonly string[];
  readonly produces: readonly string[];
  readonly pure: boolean;
}

export interface BidirectionalTemplateRule {
  readonly id: string;
  readonly modality: 'prose' | 'code';
  /** Delexicalized pattern using `{{NAME:kind}}` typed slot placeholders. */
  readonly pattern: string;
  readonly slots: readonly TemplateSlotSpec[];
  readonly contract: TemplateContract;
  readonly supportCount: number;
  /** Integer confidence in [0, 1000] milli-units. */
  readonly confidenceMilli: number;
  /** Integer slime-mold conductivity / flux fitness in [0, 1000] milli-units. */
  readonly fitnessMilli: number;
  readonly provenance: readonly string[];
}

export interface CodeTemplateSnippetInput {
  readonly id: string;
  readonly code: string;
  readonly astPassed: boolean;
  readonly requires?: readonly string[];
  readonly produces?: readonly string[];
  readonly pure?: boolean;
}

export interface TemplateParseResult {
  readonly matched: boolean;
  readonly ruleId: string;
  readonly bindings: Record<string, string>;
  readonly missingSlots: string[];
}

export interface TemplateRealizeResult {
  readonly ok: boolean;
  readonly text: string;
  readonly missingSlots: string[];
}

export interface TemplateSeamCheckResult {
  readonly consistent: boolean;
  readonly selectedChain: BidirectionalTemplateRule[];
  readonly domains: Record<string, string[]>;
  readonly conflictStages: string[];
  readonly arcChecks: number;
}

export interface SlimeMoldTemplateOutcome {
  readonly ruleId: string;
  readonly hit: boolean;
  readonly missedRuleId?: string;
  readonly conceptKeys?: readonly string[];
  readonly observedConceptKeys?: readonly string[];
  readonly hardVerifier?: 'sealed_key' | 'unit_test' | 'ast_parse' | 'ac3_seam';
  readonly citationId?: string;
}

export interface SlimeMoldSelectionReport {
  readonly survivingRules: BidirectionalTemplateRule[];
  readonly prunedRuleIds: string[];
  readonly reinforcedRuleIds: string[];
  readonly counterfactualRuleIds: string[];
  readonly decayedRuleIds: string[];
  readonly runeDescentEvents: number;
  readonly cortexHebbianBonusApplied: number;
}

interface ParsedPatternPart {
  readonly kind: 'literal' | 'slot';
  readonly text: string;
  readonly slotName?: string;
  readonly slotKind?: TemplateSlotKind;
}

function clampMilli(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1000, Math.trunc(val)));
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function parsePatternParts(pattern: string): ParsedPatternPart[] {
  const parts: ParsedPatternPart[] = [];
  let cursor = 0;
  while (cursor < pattern.length) {
    const openIdx = pattern.indexOf('{{', cursor);
    if (openIdx === -1) {
      parts.push({ kind: 'literal', text: pattern.slice(cursor) });
      break;
    }
    if (openIdx > cursor) {
      parts.push({ kind: 'literal', text: pattern.slice(cursor, openIdx) });
    }
    const closeIdx = pattern.indexOf('}}', openIdx + 2);
    if (closeIdx === -1) {
      parts.push({ kind: 'literal', text: pattern.slice(openIdx) });
      break;
    }
    const inner = pattern.slice(openIdx + 2, closeIdx).trim();
    const colonIdx = inner.indexOf(':');
    const slotName = (colonIdx >= 0 ? inner.slice(0, colonIdx) : inner).trim();
    const rawKind = (colonIdx >= 0 ? inner.slice(colonIdx + 1) : 'value').trim() as TemplateSlotKind;
    parts.push({
      kind: 'slot',
      text: `{{${inner}}}`,
      slotName,
      slotKind: rawKind,
    });
    cursor = closeIdx + 2;
  }
  return parts;
}

function hasBalancedDelimiters(code: string): boolean {
  const stack: string[] = [];
  let inSingle = false;
  let inDouble = false;
  let inTick = false;
  let escaped = false;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code.charCodeAt(i);
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === 92) {
      // backslash
      if (inSingle || inDouble || inTick) escaped = true;
      continue;
    }
    if (inSingle) {
      if (ch === 39) inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === 34) inDouble = false;
      continue;
    }
    if (inTick) {
      if (ch === 96) inTick = false;
      continue;
    }
    if (ch === 39) {
      inSingle = true;
      continue;
    }
    if (ch === 34) {
      inDouble = true;
      continue;
    }
    if (ch === 96) {
      inTick = true;
      continue;
    }
    if (ch === 40 || ch === 91 || ch === 123) {
      stack.push(String.fromCharCode(ch));
    } else if (ch === 41 || ch === 93 || ch === 125) {
      const open = stack.pop();
      if (
        (ch === 41 && open !== '(') ||
        (ch === 93 && open !== '[') ||
        (ch === 125 && open !== '{')
      ) {
        return false;
      }
    }
  }
  return !inSingle && !inDouble && !inTick && stack.length === 0;
}

function hasUnresolvedTbdMarker(text: string): boolean {
  let inBacktick = false;
  let i = 0;
  while (i < text.length) {
    const code = text.charCodeAt(i);
    if (code === 96) {
      inBacktick = !inBacktick;
      i += 1;
      continue;
    }
    if (!inBacktick && code === 91 && text.startsWith('[TBD', i)) {
      return true;
    }
    i += 1;
  }
  return false;
}

function isVerifiedCanonCard(card: CoreCardRecord | undefined): card is CoreCardRecord {
  if (!card || card.deleted) return false;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') return false;
  if ((card.tags ?? []).some((t) => String(t).trim().toLowerCase() === 'cold-storage')) return false;

  const status = String(card.fields?.status ?? '').trim().toLowerCase();
  if (
    status === 'tbd' ||
    status === 'provisional' ||
    status === 'disputed' ||
    status === 'rumor' ||
    status === 'unverified'
  ) {
    return false;
  }
  const rawConf = Number(card.fields?.confidence_milli ?? card.fields?.confidence ?? 0);
  const confMilli = Number.isFinite(rawConf)
    ? rawConf <= 1 && rawConf > 0
      ? Math.round(rawConf * 1000)
      : Math.round(rawConf)
    : 0;
  const tags = Array.isArray(card.tags) ? card.tags : [];
  const isWorkspaceCanonCard =
    (status === '' || status === 'asserted') &&
    tags.some((t) => {
      const low = String(t ?? '').trim().toLowerCase();
      return low === 'odin-doc' || low === 'ast-ear';
    });
  if (status !== 'asserted' && confMilli < 750 && !isWorkspaceCanonCard) return false;

  if (typeof card.content === 'string' && hasUnresolvedTbdMarker(card.content)) return false;
  for (const val of Object.values(card.fields ?? {})) {
    if (typeof val === 'string' && val.includes('[TBD')) return false;
  }
  return true;
}

/**
 * Distills verified (asserted / conf >= 750, non-sealed, non-[TBD]) prose cards & links
 * into delexicalized bidirectional relational and property template rules.
 */
export function mineProseTemplates(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
  options: { readonly minSupport?: number } = {},
): BidirectionalTemplateRule[] {
  const minSupport = Math.max(1, Math.trunc(options.minSupport ?? 1));
  const verifiedByNuid = new Map<string, CoreCardRecord>();
  for (const card of cards) {
    if (isVerifiedCanonCard(card)) verifiedByNuid.set(card.nuid, card);
  }

  const relBuckets = Object.create(null) as Record<
    string,
    { srcSig: string; rel: string; tgtSig: string; count: number; provenance: string[] }
  >;
  for (const link of links) {
    if (link.isSecret) continue;
    const src = verifiedByNuid.get(link.sourceNuid);
    const tgt = verifiedByNuid.get(link.targetNuid);
    if (!src || !tgt) continue;
    const rel = String(link.relationshipType ?? '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!rel) continue;
    const srcSig = String(src.sig || 'CPT').trim().toUpperCase();
    const tgtSig = String(tgt.sig || 'CPT').trim().toUpperCase();
    const key = `${srcSig}::${rel}::${tgtSig}`;
    if (!hasOwn(relBuckets, key)) {
      relBuckets[key] = { srcSig, rel, tgtSig, count: 0, provenance: [] };
    }
    const bucket = relBuckets[key];
    bucket.count += 1;
    if (bucket.provenance.length < 8) bucket.provenance.push(link.id);
  }

  const rules: BidirectionalTemplateRule[] = [];
  for (const key of Object.keys(relBuckets).sort(compareCodeUnit)) {
    const b = relBuckets[key];
    if (b.count < minSupport) continue;
    const relPhrase = b.rel.replace(/_/g, ' ');
    rules.push({
      id: `tpl:prose:rel:${b.srcSig.toLowerCase()}:${b.rel}:${b.tgtSig.toLowerCase()}`,
      modality: 'prose',
      pattern: `{{SUBJ:entity}} ${relPhrase} {{OBJ:entity}}.`,
      slots: [
        { name: 'SUBJ', kind: 'entity', required: true, allowedTypes: [b.srcSig] },
        { name: 'OBJ', kind: 'entity', required: true, allowedTypes: [b.tgtSig] },
      ],
      contract: {
        requires: [`entity:${b.srcSig}`, `entity:${b.tgtSig}`],
        produces: [`relation:${b.rel}`],
        pure: true,
      },
      supportCount: b.count,
      confidenceMilli: clampMilli(650 + Math.min(300, b.count * 75)),
      fitnessMilli: clampMilli(500 + Math.min(350, b.count * 70)),
      provenance: b.provenance,
    });
  }

  const attrBuckets = Object.create(null) as Record<
    string,
    { sig: string; attrKey: string; count: number; provenance: string[] }
  >;
  const skipAttrs = new Set([
    'status',
    'confidence',
    'confidence_milli',
    'source_doc',
    'source_docs',
    'source_tier',
    'mention_count',
    'sleep_context_cues',
    'sleep_context_summary',
    'canon_sealed',
    'canon_sealed_cycle',
    'canon_seal_digest',
  ]);
  for (const card of verifiedByNuid.values()) {
    const sig = String(card.sig || 'CPT').trim().toUpperCase();
    for (const [rawKey, rawVal] of Object.entries(card.fields ?? {})) {
      const attrKey = rawKey.trim().toLowerCase();
      if (!attrKey || skipAttrs.has(attrKey)) continue;
      if (typeof rawVal !== 'string' || !rawVal.trim() || rawVal.includes('[TBD')) continue;
      const bKey = `${sig}::${attrKey}`;
      if (!hasOwn(attrBuckets, bKey)) {
        attrBuckets[bKey] = { sig, attrKey, count: 0, provenance: [] };
      }
      const bucket = attrBuckets[bKey];
      bucket.count += 1;
      if (bucket.provenance.length < 8) bucket.provenance.push(card.nuid);
    }
  }

  for (const key of Object.keys(attrBuckets).sort(compareCodeUnit)) {
    const b = attrBuckets[key];
    if (b.count < minSupport) continue;
    const label = b.attrKey.replace(/_/g, ' ');
    rules.push({
      id: `tpl:prose:prop:${b.sig.toLowerCase()}:${b.attrKey}`,
      modality: 'prose',
      pattern: `{{SUBJ:entity}} is a {{SIG:sig}} with ${label} {{ATTR:value}}.`,
      slots: [
        { name: 'SUBJ', kind: 'entity', required: true, allowedTypes: [b.sig] },
        { name: 'SIG', kind: 'sig', required: true, allowedTypes: [b.sig] },
        { name: 'ATTR', kind: 'value', required: true },
      ],
      contract: {
        requires: [`entity:${b.sig}`],
        produces: [`attr:${b.attrKey}`],
        pure: true,
      },
      supportCount: b.count,
      confidenceMilli: clampMilli(620 + Math.min(320, b.count * 65)),
      fitnessMilli: clampMilli(480 + Math.min(360, b.count * 65)),
      provenance: b.provenance,
    });
  }

  return rules;
}

/**
 * Distills AST-passing, delimiter-balanced typed function/arrow snippets into
 * delexicalized bidirectional code template rules with requires/produces/pure contracts.
 */
export function mineCodeTemplates(
  snippets: readonly CodeTemplateSnippetInput[],
): BidirectionalTemplateRule[] {
  const buckets = Object.create(null) as Record<
    string,
    {
      pattern: string;
      slots: TemplateSlotSpec[];
      requires: string[];
      produces: string[];
      pure: boolean;
      count: number;
      provenance: string[];
    }
  >;

  const fnDeclRe =
    /^(?:export\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*([^)]+?)\s*\)\s*:\s*([^{]+?)\s*\{\s*return\s+([^;]+?)\s*;?\s*\}$/;
  const arrowDeclRe =
    /^(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*\(\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*([^)]+?)\s*\)\s*:\s*([^=]+?)\s*=>\s*([^;]+?)\s*;?$/;

  for (const snippet of snippets) {
    if (!snippet || snippet.astPassed !== true) continue;
    const code = String(snippet.code ?? '').trim();
    if (!code || !hasBalancedDelimiters(code)) continue;

    let shapeKey: string | null = null;
    let pattern = '';
    let slots: TemplateSlotSpec[] = [];
    let inType = '';
    let outType = '';

    const fnMatch = fnDeclRe.exec(code);
    const arrowMatch = !fnMatch ? arrowDeclRe.exec(code) : null;
    if (fnMatch) {
      inType = fnMatch[3].trim();
      outType = fnMatch[4].trim();
      shapeKey = `fn:${inType}->${outType}`;
      pattern = 'function {{FN:identifier}}({{ARG:identifier}}: {{IN_TYPE:type}}): {{OUT_TYPE:type}} { return {{EXPR:expr}}; }';
      slots = [
        { name: 'FN', kind: 'identifier', required: true },
        { name: 'ARG', kind: 'identifier', required: true },
        { name: 'IN_TYPE', kind: 'type', required: true, allowedTypes: [inType] },
        { name: 'OUT_TYPE', kind: 'type', required: true, allowedTypes: [outType] },
        { name: 'EXPR', kind: 'expr', required: true },
      ];
    } else if (arrowMatch) {
      inType = arrowMatch[3].trim();
      outType = arrowMatch[4].trim();
      shapeKey = `arrow:${inType}->${outType}`;
      pattern = 'const {{FN:identifier}} = ({{ARG:identifier}}: {{IN_TYPE:type}}): {{OUT_TYPE:type}} => {{EXPR:expr}};';
      slots = [
        { name: 'FN', kind: 'identifier', required: true },
        { name: 'ARG', kind: 'identifier', required: true },
        { name: 'IN_TYPE', kind: 'type', required: true, allowedTypes: [inType] },
        { name: 'OUT_TYPE', kind: 'type', required: true, allowedTypes: [outType] },
        { name: 'EXPR', kind: 'expr', required: true },
      ];
    } else {
      continue;
    }

    const reqs = snippet.requires && snippet.requires.length > 0
      ? [...snippet.requires]
      : [`type:${inType}`];
    const prods = snippet.produces && snippet.produces.length > 0
      ? [...snippet.produces]
      : [`type:${outType}`];
    const pure = snippet.pure !== false;
    const key = `${shapeKey}|${reqs.join(',')}|${prods.join(',')}|${pure ? '1' : '0'}`;
    if (!hasOwn(buckets, key)) {
      buckets[key] = {
        pattern,
        slots,
        requires: reqs,
        produces: prods,
        pure,
        count: 0,
        provenance: [],
      };
    }
    buckets[key].count += 1;
    if (buckets[key].provenance.length < 8) buckets[key].provenance.push(snippet.id);
  }

  const out: BidirectionalTemplateRule[] = [];
  for (const key of Object.keys(buckets).sort(compareCodeUnit)) {
    const b = buckets[key];
    const slug = key.toLowerCase().replace(/[^a-z0-9:_-]+/g, '_').slice(0, 64);
    out.push({
      id: `tpl:code:${slug}`,
      modality: 'code',
      pattern: b.pattern,
      slots: b.slots,
      contract: {
        requires: b.requires,
        produces: b.produces,
        pure: b.pure,
      },
      supportCount: b.count,
      confidenceMilli: clampMilli(700 + Math.min(250, b.count * 60)),
      fitnessMilli: clampMilli(520 + Math.min(330, b.count * 65)),
      provenance: b.provenance,
    });
  }
  return out;
}

/**
 * Ear: deterministically extracts typed slot bindings from prose or code using
 * literal-segment `indexOf` scanning (zero catastrophic regex backtracking).
 */
export function parseWithBidirectionalTemplate(
  rule: BidirectionalTemplateRule,
  text: string,
): TemplateParseResult {
  const input = String(text ?? '');
  const parts = parsePatternParts(rule.pattern);
  const bindings: Record<string, string> = {};
  const missingSlots: string[] = [];
  let cursor = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part.kind === 'literal') {
      const idx = input.indexOf(part.text, cursor);
      if (idx !== cursor) {
        return { matched: false, ruleId: rule.id, bindings: {}, missingSlots: rule.slots.map((s) => s.name) };
      }
      cursor = idx + part.text.length;
      continue;
    }

    const nextLiteral = i + 1 < parts.length && parts[i + 1].kind === 'literal' ? parts[i + 1].text : null;
    let endIdx: number;
    if (nextLiteral !== null && nextLiteral.length > 0) {
      endIdx = input.indexOf(nextLiteral, cursor);
      if (endIdx === -1) {
        return { matched: false, ruleId: rule.id, bindings: {}, missingSlots: rule.slots.map((s) => s.name) };
      }
    } else {
      endIdx = input.length;
    }
    const rawVal = input.slice(cursor, endIdx).trim();
    if (!rawVal) {
      if (part.slotName) missingSlots.push(part.slotName);
      return { matched: false, ruleId: rule.id, bindings: {}, missingSlots };
    }
    if (part.slotName) {
      bindings[part.slotName] = rawVal;
    }
    cursor = endIdx;
  }

  if (cursor !== input.length) {
    return { matched: false, ruleId: rule.id, bindings: {}, missingSlots: rule.slots.map((s) => s.name) };
  }

  for (const slot of rule.slots) {
    if (slot.required && (!hasOwn(bindings, slot.name) || !bindings[slot.name])) {
      missingSlots.push(slot.name);
    }
  }
  return {
    matched: missingSlots.length === 0,
    ruleId: rule.id,
    bindings,
    missingSlots,
  };
}

/**
 * Mouth: deterministically realizes a typed-slot template into prose or code,
 * honestly emitting `[TBD]` for any missing required slot.
 */
export function realizeWithBidirectionalTemplate(
  rule: BidirectionalTemplateRule,
  bindings: Readonly<Record<string, string>>,
): TemplateRealizeResult {
  const parts = parsePatternParts(rule.pattern);
  const slotByName = new Map(rule.slots.map((s) => [s.name, s]));
  const missingSlots: string[] = [];
  const out: string[] = [];

  for (const part of parts) {
    if (part.kind === 'literal') {
      out.push(part.text);
      continue;
    }
    const name = part.slotName ?? '';
    const spec = slotByName.get(name);
    const val = name && hasOwn(bindings, name) ? String(bindings[name] ?? '').trim() : '';
    if (!val) {
      if (!spec || spec.required) {
        missingSlots.push(name);
        out.push('[TBD]');
      }
    } else {
      out.push(val);
    }
  }

  return {
    ok: missingSlots.length === 0,
    text: out.join(''),
    missingSlots,
  };
}

/**
 * Projects a BidirectionalTemplateRule into a Norn/Ymir STRIPS GOAP ActionDefinition.
 */
export function toGoapActionFromTemplate(rule: BidirectionalTemplateRule): ActionDefinition {
  const cost = Math.max(1, Math.round((1100 - clampMilli(rule.fitnessMilli)) / 100));
  return {
    id: rule.id,
    cost,
    preconditions: rule.contract.requires.map((fact) => ({
      fact,
      operator: 'equals' as const,
      value: true,
    })),
    effects: rule.contract.produces.map((fact) => ({
      fact,
      operation: 'set' as const,
      value: true,
    })),
    blockedBy: rule.contract.pure ? [] : ['pure_only'],
  };
}

/**
 * Checks multi-stage template seam compatibility using Odin's Bitset AC-3 CSP solver.
 */
export function checkTemplateSeamConsistencyAc3(
  stages: readonly (readonly BidirectionalTemplateRule[])[],
  options: {
    readonly initialFacts?: readonly string[];
    readonly requirePure?: boolean;
    readonly seed?: number;
  } = {},
): TemplateSeamCheckResult {
  if (stages.length === 0) {
    return { consistent: true, selectedChain: [], domains: {}, conflictStages: [], arcChecks: 0 };
  }

  const initialSet = new Set(options.initialFacts ?? []);
  const requirePure = Boolean(options.requirePure);
  const byId = new Map<string, BidirectionalTemplateRule>();
  const variables: CspVariableDef[] = [];
  const constraints: CspConstraintDef[] = [];

  for (let i = 0; i < stages.length; i += 1) {
    const varId = `stage_${i}`;
    const candidates = stages[i].filter((r) => !requirePure || r.contract.pure);
    if (candidates.length === 0) {
      return {
        consistent: false,
        selectedChain: [],
        domains: { [varId]: [] },
        conflictStages: [varId],
        arcChecks: 0,
      };
    }
    for (const r of candidates) byId.set(r.id, r);
    variables.push({
      id: varId,
      domain: candidates.map((r) => r.id),
      weightsMilli: candidates.map((r) => Math.max(1, r.fitnessMilli)),
    });
  }

  // Unary check on stage_0 against initialFacts when initialFacts are specified
  if (options.initialFacts !== undefined) {
    const allowedFirst = stages[0]
      .filter((r) => (!requirePure || r.contract.pure) && r.contract.requires.every((req) => initialSet.has(req)))
      .map((r) => r.id);
    if (allowedFirst.length === 0) {
      return {
        consistent: false,
        selectedChain: [],
        domains: { stage_0: [] },
        conflictStages: ['stage_0'],
        arcChecks: 0,
      };
    }
    constraints.push({ kind: 'unary_allow', variable: 'stage_0', values: allowedFirst });
  }

  for (let i = 0; i < stages.length - 1; i += 1) {
    const leftVar = `stage_${i}`;
    const rightVar = `stage_${i + 1}`;
    const leftRules = stages[i].filter((r) => !requirePure || r.contract.pure);
    const rightRules = stages[i + 1].filter((r) => !requirePure || r.contract.pure);
    const pairs: Array<readonly [string, string]> = [];
    for (const lRule of leftRules) {
      const provided = new Set<string>([...initialSet, ...lRule.contract.produces]);
      for (const rRule of rightRules) {
        if (rRule.contract.requires.every((req) => provided.has(req))) {
          pairs.push([lRule.id, rRule.id]);
        }
      }
    }
    constraints.push({
      kind: 'allowed_pairs',
      left: leftVar,
      right: rightVar,
      pairs,
    });
  }

  const problem: CspProblem = { variables, constraints };
  const solved = collapseSuperpositions(problem, {
    mode: 'solve_one',
    seed: Math.trunc(options.seed ?? 1),
  });

  if (solved.status !== 'solved' && solved.status !== 'consistent') {
    return {
      consistent: false,
      selectedChain: [],
      domains: solved.domains,
      conflictStages: solved.conflictVars,
      arcChecks: solved.arcChecks,
    };
  }

  const selectedChain: BidirectionalTemplateRule[] = [];
  for (let i = 0; i < stages.length; i += 1) {
    const chosenId = solved.assignment[`stage_${i}`];
    const found = chosenId ? byId.get(chosenId) : undefined;
    if (found) selectedChain.push(found);
  }

  return {
    consistent: selectedChain.length === stages.length,
    selectedChain,
    domains: solved.domains,
    conflictStages: [],
    arcChecks: solved.arcChecks,
  };
}

/**
 * Slime-mold flux selection over bidirectional template rules:
 * - Reinforces hit rules (optionally adding bounded SituationalCortex Hebbian offset)
 * - Penalizes missed rules
 * - Awards bounded `+5` counterfactual credit to missed-but-valid rules (matching Rune Descent)
 * - Runs `runRuneDescentSleepStep` when `habitOverlay` & `calibrationTally` are provided
 * - Evaporates idle rules and prunes withered tubes below `pruneThresholdMilli`
 */
export function runSlimeMoldTemplateSelection(
  rules: readonly BidirectionalTemplateRule[],
  outcomes: readonly SlimeMoldTemplateOutcome[],
  options: {
    readonly situationalCortex?: SituationalCortex;
    readonly habitOverlay?: ConceptHabitOverlay;
    readonly calibrationTally?: CalibrationTally;
    readonly sleepStep?: number;
    readonly pruneThresholdMilli?: number;
    readonly decayMilli?: number;
    readonly counterfactualBonusMilli?: number;
  } = {},
): SlimeMoldSelectionReport {
  const pruneThreshold = clampMilli(options.pruneThresholdMilli ?? 150);
  const decayMilli = clampMilli(options.decayMilli ?? 25);
  const counterfactualBonus = Math.max(1, Math.min(5, Math.trunc(options.counterfactualBonusMilli ?? 5)));

  const working = new Map<string, BidirectionalTemplateRule>();
  for (const r of rules) {
    working.set(r.id, { ...r });
  }

  const touched = new Set<string>();
  const reinforcedSet = new Set<string>();
  const counterfactualSet = new Set<string>();
  let cortexHebbianBonusApplied = 0;

  for (const outcome of outcomes) {
    const rule = working.get(outcome.ruleId);
    if (rule) {
      touched.add(rule.id);
      if (outcome.hit) {
        let hebbBonus = 0;
        if (options.situationalCortex && outcome.conceptKeys && outcome.conceptKeys.length >= 2) {
          const a = outcome.conceptKeys[0].trim().toLowerCase();
          const b = outcome.conceptKeys[1].trim().toLowerCase();
          const pairKey = a < b ? `${a}|${b}` : `${b}|${a}`;
          const offset = options.situationalCortex.getGeneralOffset(pairKey);
          if (offset > 0) {
            hebbBonus = Math.min(20, Math.floor(offset / 5));
            cortexHebbianBonusApplied += hebbBonus;
          }
        }
        working.set(rule.id, {
          ...rule,
          fitnessMilli: clampMilli(rule.fitnessMilli + 60 + hebbBonus),
        });
        reinforcedSet.add(rule.id);
      } else {
        working.set(rule.id, {
          ...rule,
          fitnessMilli: clampMilli(rule.fitnessMilli - 80),
        });
      }
    }

    if (outcome.missedRuleId && working.has(outcome.missedRuleId)) {
      const missed = working.get(outcome.missedRuleId)!;
      touched.add(missed.id);
      working.set(missed.id, {
        ...missed,
        fitnessMilli: clampMilli(missed.fitnessMilli + counterfactualBonus),
      });
      counterfactualSet.add(missed.id);
    }
  }

  let runeDescentEvents = 0;
  if (options.habitOverlay && options.calibrationTally && outcomes.length > 0) {
    const stepNum = options.sleepStep ?? 1;
    const hashAttention = (raw: string): string => {
      let h = 2166136261;
      for (let i = 0; i < raw.length; i += 1) {
        h ^= raw.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    };
    const predictions = outcomes
      .filter((o) => (o.conceptKeys?.length ?? 0) > 0 && (o.observedConceptKeys?.length ?? 0) > 0)
      .map((o, idx) => {
        const id = `tpl_rd_${stepNum}_${idx}`;
        const conceptKeys = [...(o.conceptKeys ?? [])];
        return {
          id,
          step: stepNum,
          conceptKeys,
          statedConfidenceMilli: working.get(o.ruleId)?.confidenceMilli ?? 600,
          tbdSinkMilli: 200,
          skuldExploreShareMilli: 200,
          sourceTier: 'verified' as const,
          attentionHash: hashAttention(`${id}|${conceptKeys.join(',')}`),
        };
      });
    const rdOutcomes = outcomes
      .filter((o) => (o.conceptKeys?.length ?? 0) > 0 && (o.observedConceptKeys?.length ?? 0) > 0)
      .map((o, idx) => ({
        predictionId: `tpl_rd_${options.sleepStep ?? 1}_${idx}`,
        observedConcepts: [...(o.observedConceptKeys ?? [])],
        hit: o.hit,
        hardVerifier: (o.hardVerifier ?? 'sealed_key') as 'sealed_key',
        citationId: o.citationId ?? `tpl:${o.ruleId}`,
      }));
    if (predictions.length > 0) {
      const rdRes = runRuneDescentSleepStep(
        options.habitOverlay,
        options.calibrationTally,
        predictions,
        rdOutcomes,
        { sleepStep: options.sleepStep ?? 1 },
      );
      runeDescentEvents = rdRes.appliedEvents.length;
    }
  }

  const decayedRuleIds: string[] = [];
  const prunedRuleIds: string[] = [];
  const survivingRules: BidirectionalTemplateRule[] = [];

  for (const rule of working.values()) {
    let nextFitness = rule.fitnessMilli;
    if (!touched.has(rule.id) && decayMilli > 0) {
      nextFitness = clampMilli(nextFitness - decayMilli);
      decayedRuleIds.push(rule.id);
    }
    if (nextFitness < pruneThreshold) {
      prunedRuleIds.push(rule.id);
    } else {
      survivingRules.push({
        ...rule,
        fitnessMilli: nextFitness,
      });
    }
  }

  survivingRules.sort(
    (a, b) => b.fitnessMilli - a.fitnessMilli || compareCodeUnit(a.id, b.id),
  );
  prunedRuleIds.sort(compareCodeUnit);
  decayedRuleIds.sort(compareCodeUnit);

  return {
    survivingRules,
    prunedRuleIds,
    reinforcedRuleIds: Array.from(reinforcedSet).sort(compareCodeUnit),
    counterfactualRuleIds: Array.from(counterfactualSet).sort(compareCodeUnit),
    decayedRuleIds,
    runeDescentEvents,
    cortexHebbianBonusApplied,
  };
}
