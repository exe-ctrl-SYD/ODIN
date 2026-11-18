// @target: /packages/core/src/sim/abilityCompiler.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Compile LoreScript-annotated ability and mechanic cards into deterministic ActionCard definitions.

import { parseLoreScript } from '../lorescript/parseLoreScript';
import { evaluateRuleset } from '../lorescript/loreScriptRuleset';
import type { ActionCard } from '../time/types';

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
