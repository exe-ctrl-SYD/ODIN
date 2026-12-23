// @target: /packages/core/src/sim/abilityCompiler.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Compile LoreScript-annotated ability and mechanic cards into deterministic ActionCard definitions.

import { parseLoreScript } from '../lorescript/parseLoreScript';
import { evaluateRuleset } from '../lorescript/loreScriptRuleset';
import type { ActionCard } from '../time/types';
import type { ActionDefinition, FactEffect, FactPredicate, FactValue } from './contracts';

const TARGET_SIGS = ['SPL', 'BIA', 'MEC', 'IMA'];

function flattenFields(
  value: Record<string, unknown> | undefined,
  output: Record<string, string | number> = {},
): Record<string, string | number> {
  if (!value) return output;
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === 'string' || typeof child === 'number') output[key] = child;
    else if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenFields(child as Record<string, unknown>, output);
    }
  }
  return output;
}

export function compileCanvasAbilities(cards: Record<string, any>): ActionCard[] {
  const actions: ActionCard[] = [];

  for (const card of Object.values(cards)) {
    const sig = typeof card.sig === 'string'
      ? card.sig.toUpperCase()
      : card.id.match(/^([A-Z]{3})-/)?.[1];
    if (!sig || !TARGET_SIGS.includes(sig)) continue;
    if (!card.content) continue;

    const tokens = parseLoreScript(card.content);
    const ruleset = evaluateRuleset(tokens);
    const bindings = { ...ruleset.bindings };
    const attrs: Record<string, string> = {};
    for (const t of tokens) {
      if (t.kind === 'attribute_block') {
        Object.assign(attrs, t.attributes);
      }
    }
    // Preserve compatibility with the historical (|key: value|) action syntax
    // even when the general-purpose token renderer does not classify it.
    for (const match of card.content.matchAll(/\(\|([^|]+)\|\)/g)) {
      const separator = match[1].indexOf(':');
      if (separator < 0) continue;
      attrs[match[1].slice(0, separator).trim()] = match[1].slice(separator + 1).trim();
    }
    for (const [field, value] of Object.entries(flattenFields(card.semanticFields))) {
      if (typeof value === 'number' || Number.isFinite(Number(value))) bindings[field] = Number(value);
      else attrs[field.toLowerCase()] = String(value);
    }

    // If there's no utility base or 'is_action' attribute, it's just a passive item/spell
    const hasUtilBase = Object.keys(bindings).some(k => k.toLowerCase() === 'util_base');
    const hasIsAction = attrs['is_action'] === 'true' || attrs['is_action'] === '1';

    if (!hasUtilBase && !hasIsAction) continue;

    const getNum = (key: string, def: number = 0): number => {
      const lowerKey = key.toLowerCase();
      const foundKey = Object.keys(bindings).find(k => k.toLowerCase() === lowerKey);
      return foundKey ? bindings[foundKey] : def;
    };
    const getNumOpt = (key: string): number | undefined => {
      const lowerKey = key.toLowerCase();
      const foundKey = Object.keys(bindings).find(k => k.toLowerCase() === lowerKey);
      return foundKey ? bindings[foundKey] : undefined;
    };

    const reqTarget = getNum('Req_Target', 0) > 0;

    const tagModifiers: Record<string, number> = {};
    if (attrs['action_tags']) {
      const pairs = attrs['action_tags'].split(',');
      for (const p of pairs) {
        const sep = p.indexOf(':');
        if (sep > -1) {
          const t = p.slice(0, sep).trim().toLowerCase();
          const v = p.slice(sep + 1).trim();
          tagModifiers[t] = parseFloat(v) || 0;
        }
      }
    }

    let forbiddenTags: string[] = [];
    if (attrs['action_forbidden']) {
      forbiddenTags = attrs['action_forbidden'].split(',').map(s => s.trim().toLowerCase());
    }

    let requiredTags: string[] = [];
    if (attrs['action_required']) {
      requiredTags = attrs['action_required'].split(',').map(s => s.trim().toLowerCase());
    }

    const action: ActionCard = {
      id: `@ACT:${card.id}`,
      name: card.title,
      preconditions: {
        requiresTarget: reqTarget,
        minDistance: getNumOpt('Range_Min'),
        maxDistance: getNumOpt('Range_Max'),
        requiredTags: requiredTags.length > 0 ? requiredTags : undefined,
      },
      utilityWeights: {
        baseScore: getNum('Util_Base', 0),
        healthFactor: getNum('Util_Health', 0),
        threatFactor: getNum('Util_Threat', 0),
        aggressionFactor: getNum('Util_Aggression', 0),
        selfPreservationFactor: getNum('Util_SelfPres', 0),
      },
      tagModifiers: Object.keys(tagModifiers).length > 0 ? tagModifiers : undefined,
      forbiddenTags: forbiddenTags.length > 0 ? forbiddenTags : undefined,
      postconditions: {
        changesSelfHealth: getNumOpt('Post_SelfHealth'),
        changesTargetHealth: getNumOpt('Post_TargetHealth'),
        changesSelfHealthExpr: attrs['self_health_expr'],
        changesTargetHealthExpr: attrs['target_health_expr'],
        changesDistance: getNumOpt('Post_Distance'),
        addsTargetTags: attrs['adds_target_tags'] ? attrs['adds_target_tags'].split(',').map(s => s.trim()) : undefined,
        removesTargetTags: attrs['removes_target_tags'] ? attrs['removes_target_tags'].split(',').map(s => s.trim()) : undefined,
        addsSelfTags: attrs['adds_self_tags'] ? attrs['adds_self_tags'].split(',').map(s => s.trim()) : undefined,
        removesSelfTags: attrs['removes_self_tags'] ? attrs['removes_self_tags'].split(',').map(s => s.trim()) : undefined,
      },
    };

    actions.push(action);
  }

  return actions;
}

// ── Domain-General LoreScript @ACT -> STRIPS GOAP Action Compiler ─────────────

export interface ActionValidationDiagnostic {
  code:
    | 'ACT_DUPLICATE_ID'
    | 'ACT_UNKNOWN_KEY'
    | 'ACT_INVALID_COST'
    | 'ACT_INVALID_PREDICATE'
    | 'ACT_INVALID_EFFECT'
    | 'ACT_SYNTAX_ERROR'
    | 'ACT_UNCLOSED_BLOCK'
    | 'ACT_NO_EFFECTS'
    | 'ACT_INVALID_ID'
    | 'ACT_TBD_INPUT'
    | 'ACT_INVALID_SAFETY';
  severity: 'error' | 'warning';
  actionId: string;
  message: string;
}

export type ActionAuthorKind = 'user' | 'odin' | 'model' | 'system';

export type CompiledActionRiskTier =
  | 'read_only'
  | 'stage_proposal'
  | 'confirm_required'
  | 'privacy_restricted';

export type CompiledActionPrivacyBoundary = 'public' | 'private' | 'sealed';

export interface CompiledLoreGoapAction extends ActionDefinition {
  name: string;
  domain: string;
  tags: string[];
  parents: string[];
  loreScriptSource: string;
  author?: ActionAuthorKind;
  verb?: string;
  bark?: string;
  beat?: string;
  primitive?: string;
  riskTier?: CompiledActionRiskTier;
  requiresConfirm?: boolean;
  privacyBoundary?: CompiledActionPrivacyBoundary;
}

export function parseFactScalar(raw: string): FactValue {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  const low = s.toLowerCase();
  if (low === 'true') return true;
  if (low === 'false') return false;
  if (low === 'null') return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

export function splitClauseList(raw: string): string[] {
  const items: string[] = [];
  let cur = '';
  let inQuotes: string | null = null;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if ((ch === '"' || ch === "'") && raw[i - 1] !== '\\') {
      if (inQuotes === ch) inQuotes = null;
      else if (!inQuotes) inQuotes = ch;
      cur += ch;
      continue;
    }
    if (!inQuotes && (ch === ',' || ch === ';')) {
      if (cur.trim()) items.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

export function parseFactPredicateToken(raw: string): FactPredicate | null {
  const s = raw.trim();
  if (!s) return null;

  const negMatch = /^(?:!|not\s+)([A-Za-z_][A-Za-z0-9_.:-]*)$/i.exec(s);
  if (negMatch) {
    return { fact: negMatch[1], operator: 'falsy' };
  }

  const cmpMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)\s*(==|!=|>=|<=|=|>|<)\s*(.+)$/.exec(s);
  if (cmpMatch) {
    const fact = cmpMatch[1];
    const opRaw = cmpMatch[2];
    const value = parseFactScalar(cmpMatch[3]);
    const operator: FactPredicate['operator'] =
      opRaw === '==' || opRaw === '='
        ? 'equals'
        : opRaw === '!='
          ? 'not_equals'
          : opRaw === '>='
            ? 'greater_than_or_equal'
            : opRaw === '<='
              ? 'less_than_or_equal'
              : opRaw === '>'
                ? 'greater_than'
                : 'less_than';
    return { fact, operator, value };
  }

  const identMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)$/.exec(s);
  if (identMatch) {
    return { fact: identMatch[1], operator: 'truthy' };
  }
  return null;
}

export function parseFactEffectToken(raw: string): FactEffect | null {
  const s = raw.trim();
  if (!s) return null;

  const remMatch = /^(?:remove|unset|!)\s*([A-Za-z_][A-Za-z0-9_.:-]*)$/i.exec(s);
  if (remMatch) {
    return { fact: remMatch[1], operation: 'remove' };
  }

  const incDecMatch = /^(?:(?:inc|dec)\s+)?([A-Za-z_][A-Za-z0-9_.:-]*)\s*(\+=|-=)\s*(-?\d+(?:\.\d+)?)$/i.exec(s);
  if (incDecMatch) {
    const fact = incDecMatch[1];
    const num = Number(incDecMatch[3]);
    if (!Number.isFinite(num)) return null;
    const isDec = incDecMatch[2] === '-=' || /^dec\b/i.test(s);
    return { fact, operation: 'increment', value: isDec ? -num : num };
  }

  const setMatch = /^(?:set\s+)?([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(.+)$/i.exec(s);
  if (setMatch) {
    return { fact: setMatch[1], operation: 'set', value: parseFactScalar(setMatch[2]) };
  }

  const bareMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)$/.exec(s);
  if (bareMatch) {
    return { fact: bareMatch[1], operation: 'set', value: true };
  }
  return null;
}

const ALLOWED_ACT_KEYS = new Set([
  'name',
  'label',
  'domain',
  'cost',
  'tags',
  'parent',
  'parents',
  'family',
  'relates_to',
  'pre',
  'precondition',
  'preconditions',
  'eff',
  'effect',
  'effects',
  'author',
  'verb',
  'bark',
  'beat',
  'primitive',
  'risk_tier',
  'requires_confirm',
  'privacy_boundary',
]);

function parseActListValues(val: string): string[] {
  const cleaned = val.trim().replace(/^\[/, '').replace(/\]$/, '');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of splitClauseList(cleaned)) {
    const scalar = String(parseFactScalar(part)).trim().replace(/^#/, '');
    if (!scalar) continue;
    const low = scalar.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    out.push(scalar);
  }
  return out;
}

function appendUniqueItems(target: string[], additions: readonly string[]): void {
  const seen = new Set(target.map((x) => x.toLowerCase()));
  for (const item of additions) {
    const low = item.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      target.push(item);
    }
  }
}

/**
 * Compiles domain-general LoreScript `@ACT:<id> { ... }` blocks and validates
 * keys, IDs, duplicate definitions, numeric costs, predicates, and effects.
 */
export function compileLoreScriptGoapActionsWithDiagnostics(source: string): {
  actions: CompiledLoreGoapAction[];
  diagnostics: ActionValidationDiagnostic[];
} {
  if (!source || typeof source !== 'string') {
    return { actions: [], diagnostics: [] };
  }
  const actions: CompiledLoreGoapAction[] = [];
  const diagnostics: ActionValidationDiagnostic[] = [];
  const seenIds = new Set<string>();

  const actHeaderRe = /@ACT([^\r\n{]*)\{/g;
  const validHeaderRe = /^\s*:\s*([A-Za-z0-9_.:-]+)(?:\s+(?:\x22([^\x22]+)\x22|\x27([^\x27]+)\x27))?\s*$/;
  let m: RegExpExecArray | null;
  while ((m = actHeaderRe.exec(source)) !== null) {
    const rawHeader = m[1];
    const headerMatch = validHeaderRe.exec(rawHeader);
    const openBraceIdx = m.index + m[0].length - 1;
    let depth = 0;
    let inQuotes: string | null = null;
    let closeBraceIdx = -1;
    for (let i = openBraceIdx; i < source.length; i += 1) {
      const ch = source[i];
      if ((ch === '\x22' || ch === '\x27') && source[i - 1] !== '\\') {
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
    if (closeBraceIdx === -1) {
      const fallbackId = headerMatch?.[1]?.trim() || rawHeader.trim() || 'unknown';
      diagnostics.push({
        code: 'ACT_UNCLOSED_BLOCK',
        severity: 'error',
        actionId: fallbackId,
        message: `Unclosed @ACT block "${fallbackId}": missing closing "}".`,
      });
      break;
    }

    actHeaderRe.lastIndex = closeBraceIdx + 1;

    if (!headerMatch) {
      diagnostics.push({
        code: 'ACT_INVALID_ID',
        severity: 'error',
        actionId: rawHeader.trim() || '(empty)',
        message: `Malformed @ACT header "@ACT${rawHeader}{": expected "@ACT:<id> [\\"Title\\"] {".`,
      });
      continue;
    }

    const actId = headerMatch[1].trim();
    const headerTitle = (headerMatch[2] ?? headerMatch[3])?.trim();
    const isDuplicate = seenIds.has(actId);
    if (isDuplicate) {
      diagnostics.push({
        code: 'ACT_DUPLICATE_ID',
        severity: 'error',
        actionId: actId,
        message: `Duplicate @ACT definition "${actId}" in the same LoreScript document.`,
      });
    }

    const rawBlock = source.slice(m.index, closeBraceIdx + 1);
    const body = source.slice(openBraceIdx + 1, closeBraceIdx);
    let name = headerTitle ?? actId;
    let domain = 'general';
    let cost = 1;
    const tags: string[] = [];
    const parents: string[] = [];
    const preconditions: FactPredicate[] = [];
    const effects: FactEffect[] = [];
    let author: ActionAuthorKind | undefined;
    let verb: string | undefined;
    let bark: string | undefined;
    let beat: string | undefined;
    let primitive: string | undefined;
    let riskTier: CompiledActionRiskTier | undefined;
    let requiresConfirm: boolean | undefined;
    let privacyBoundary: CompiledActionPrivacyBoundary | undefined;

    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//')) continue;
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) {
        diagnostics.push({
          code: 'ACT_SYNTAX_ERROR',
          severity: 'error',
          actionId: actId,
          message: `Invalid @ACT body line "${line}" on "${actId}": expected "key: value".`,
        });
        continue;
      }
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      const val = line.slice(colonIdx + 1).trim();

      if (!ALLOWED_ACT_KEYS.has(key)) {
        diagnostics.push({
          code: 'ACT_UNKNOWN_KEY',
          severity: 'error',
          actionId: actId,
          message: `Unknown @ACT key "${key}" on "${actId}".`,
        });
        continue;
      }

      if (key === 'name' || key === 'label') {
        name = String(parseFactScalar(val));
      } else if (key === 'domain') {
        domain = String(parseFactScalar(val));
      } else if (key === 'cost') {
        const parsedCost = val.length > 0 ? Number(val) : Number.NaN;
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          diagnostics.push({
            code: 'ACT_INVALID_COST',
            severity: 'error',
            actionId: actId,
            message: `Invalid @ACT cost "${val}" on "${actId}": expected non-negative number.`,
          });
        } else {
          cost = parsedCost;
        }
      } else if (key === 'tags') {
        appendUniqueItems(tags, parseActListValues(val));
      } else if (key === 'parent' || key === 'parents' || key === 'family' || key === 'relates_to') {
        appendUniqueItems(parents, parseActListValues(val));
      } else if (key === 'pre' || key === 'precondition' || key === 'preconditions') {
        if (val) {
          for (const clause of splitClauseList(val)) {
            const pred = parseFactPredicateToken(clause);
            if (pred) preconditions.push(pred);
            else {
              diagnostics.push({
                code: 'ACT_INVALID_PREDICATE',
                severity: 'error',
                actionId: actId,
                message: `Malformed precondition "${clause}" on @ACT "${actId}".`,
              });
            }
          }
        }
      } else if (key === 'eff' || key === 'effect' || key === 'effects') {
        if (val) {
          for (const clause of splitClauseList(val)) {
            const eff = parseFactEffectToken(clause);
            if (eff) effects.push(eff);
            else {
              diagnostics.push({
                code: 'ACT_INVALID_EFFECT',
                severity: 'error',
                actionId: actId,
                message: `Malformed effect "${clause}" on @ACT "${actId}".`,
              });
            }
          }
        }
      } else if (key === 'author') {
        const parsedAuthor = String(parseFactScalar(val)).trim().toLowerCase();
        if (parsedAuthor === 'user' || parsedAuthor === 'odin' || parsedAuthor === 'model' || parsedAuthor === 'system') {
          author = parsedAuthor;
        }
      } else if (key === 'verb') {
        verb = String(parseFactScalar(val));
      } else if (key === 'bark') {
        bark = String(parseFactScalar(val));
      } else if (key === 'beat') {
        beat = String(parseFactScalar(val));
      } else if (key === 'primitive') {
        primitive = String(parseFactScalar(val));
      } else if (key === 'risk_tier') {
        const parsedTier = String(parseFactScalar(val)).trim().toLowerCase();
        if (
          parsedTier === 'read_only' ||
          parsedTier === 'stage_proposal' ||
          parsedTier === 'confirm_required' ||
          parsedTier === 'privacy_restricted'
        ) {
          riskTier = parsedTier;
        } else {
          diagnostics.push({
            code: 'ACT_INVALID_SAFETY',
            severity: 'error',
            actionId: actId,
            message: `Invalid @ACT risk_tier "${val}" on "${actId}".`,
          });
        }
      } else if (key === 'requires_confirm') {
        const parsedBool = parseFactScalar(val);
        if (typeof parsedBool === 'boolean') {
          requiresConfirm = parsedBool;
        } else {
          diagnostics.push({
            code: 'ACT_INVALID_SAFETY',
            severity: 'error',
            actionId: actId,
            message: `Invalid @ACT requires_confirm "${val}" on "${actId}": expected true or false.`,
          });
        }
      } else if (key === 'privacy_boundary') {
        const parsedBoundary = String(parseFactScalar(val)).trim().toLowerCase();
        if (parsedBoundary === 'public' || parsedBoundary === 'private' || parsedBoundary === 'sealed') {
          privacyBoundary = parsedBoundary;
        } else {
          diagnostics.push({
            code: 'ACT_INVALID_SAFETY',
            severity: 'error',
            actionId: actId,
            message: `Invalid @ACT privacy_boundary "${val}" on "${actId}": expected public, private, or sealed.`,
          });
        }
      }
    }

    if (effects.length === 0) {
      diagnostics.push({
        code: 'ACT_NO_EFFECTS',
        severity: 'warning',
        actionId: actId,
        message: `@ACT "${actId}" defines zero effects and cannot advance a GOAP goal.`,
      });
    }

    if (!isDuplicate) {
      seenIds.add(actId);
      actions.push({
        id: actId,
        name,
        domain,
        cost,
        tags,
        parents,
        preconditions,
        effects,
        loreScriptSource: rawBlock,
        ...(author !== undefined ? { author } : {}),
        ...(verb !== undefined ? { verb } : {}),
        ...(bark !== undefined ? { bark } : {}),
        ...(beat !== undefined ? { beat } : {}),
        ...(primitive !== undefined ? { primitive } : {}),
        ...(riskTier !== undefined ? { riskTier } : {}),
        ...(requiresConfirm !== undefined ? { requiresConfirm } : {}),
        ...(privacyBoundary !== undefined ? { privacyBoundary } : {}),
      });
    }
  }

  return { actions, diagnostics };
}

/**
 * Compiles domain-general LoreScript `@ACT:<id> { ... }` blocks and inline
 * `(|goap_pre: ..., goap_eff: ...|)` directives into STRIPS `ActionDefinition`s
 * directly executable by `planGoal`.
 */
export function compileLoreScriptGoapActions(source: string): CompiledLoreGoapAction[] {
  return compileLoreScriptGoapActionsWithDiagnostics(source).actions;
}

/**
 * Extracts domain-general GOAP `ActionDefinition`s from any card collection
 * (supports `@ACT:<id> { ... }` blocks and inline `(|goap_pre: ..., goap_eff: ...|)` attributes).
 */
export function compileCardGoapActions(
  cards: Record<string, any> | Iterable<any>,
): CompiledLoreGoapAction[] {
  const list = Symbol.iterator in Object(cards)
    ? Array.from(cards as Iterable<any>)
    : Object.values(cards as Record<string, any>);
  const actions: CompiledLoreGoapAction[] = [];
  const seenIds = new Set<string>();

  for (const card of list) {
    if (!card || card.deleted || typeof card.content !== 'string' || !card.content.trim()) continue;

    for (const act of compileLoreScriptGoapActions(card.content)) {
      if (!seenIds.has(act.id)) {
        seenIds.add(act.id);
        actions.push(act);
      }
    }

    const tokens = parseLoreScript(card.content);
    for (const tok of tokens) {
      if (tok.kind !== 'attribute_block') continue;
      const attrs = tok.attributes;
      const hasGoap = Boolean(attrs['goap_pre'] || attrs['goap_eff'] || attrs['act_id']);
      const isAction = attrs['is_action'] === 'true' || attrs['is_action'] === '1' || hasGoap;
      if (!isAction || !hasGoap) continue;

      const id = String(attrs['act_id'] ?? card.nuid ?? card.id ?? `act_${actions.length + 1}`).trim();
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const preconditions: FactPredicate[] = [];
      for (const clause of splitClauseList(attrs['goap_pre'] ?? '')) {
        const pred = parseFactPredicateToken(clause);
        if (pred) preconditions.push(pred);
      }
      const effects: FactEffect[] = [];
      for (const clause of splitClauseList(attrs['goap_eff'] ?? '')) {
        const eff = parseFactEffectToken(clause);
        if (eff) effects.push(eff);
      }
      const parents = attrs['goap_parents'] ? parseActListValues(attrs['goap_parents']) : [];
      const costVal = Number(attrs['goap_cost'] ?? 1);
      actions.push({
        id,
        name: String(attrs['act_name'] ?? card.title ?? id),
        domain: String(attrs['domain'] ?? 'general'),
        cost: Number.isFinite(costVal) && costVal >= 0 ? costVal : 1,
        tags: Array.isArray(card.tags) ? [...card.tags] : [],
        parents,
        preconditions,
        effects,
        loreScriptSource: tok.raw,
        ...(attrs['verb'] ? { verb: String(attrs['verb']) } : {}),
        ...(attrs['bark'] ? { bark: String(attrs['bark']) } : {}),
        ...(attrs['beat'] ? { beat: String(attrs['beat']) } : {}),
        ...(attrs['primitive'] ? { primitive: String(attrs['primitive']) } : {}),
      });
    }
  }

  return actions;
}
