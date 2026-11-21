// @target: /packages/linguistics/src/traceryEngine.ts [new file] | @lang: typescript | @theory: Formal Grammars & Computability Theory
// @intent: Provide a deterministic SplitMix64 counter-addressed Tracery grammar synthesizer bound strictly to Huginn-filtered @LORE_CONTEXT facts and Norn GOAP plans.

import { getDefaultYggdrasilLexicon, openStream, parseLoreContext } from '@workspace/core';

export type TraceryGrammar = Record<string, string | readonly string[]>;

export interface TraceryExpansionResult {
  text: string;
  usedSymbols: string[];
  drawCount: number;
  bindings: Record<string, string>;
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

const MODIFIERS: Record<string, (input: string) => string> = {
  capitalize(s: string): string {
    return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
  },
  capitalizeAll(s: string): string {
    return s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
  },
  lowercase(s: string): string {
    return s.toLowerCase();
  },
  uppercase(s: string): string {
    return s.toUpperCase();
  },
  a(s: string): string {
    const trimmed = s.trim();
    if (!trimmed) return trimmed;
    const first = trimmed[0].toLowerCase();
    return `${VOWELS.has(first) ? 'an' : 'a'} ${trimmed}`;
  },
  s(s: string): string {
    const t = s.trim();
    if (!t) return t;
    if (/(?:s|sh|ch|x|z)$/i.test(t)) return `${t}es`;
    if (/[^aeiou]y$/i.test(t)) return `${t.slice(0, -1)}ies`;
    return `${t}s`;
  },
  ed(s: string): string {
    const t = s.trim();
    if (!t) return t;
    if (t.endsWith('e')) return `${t}d`;
    if (/[^aeiou]y$/i.test(t)) return `${t.slice(0, -1)}ied`;
    return `${t}ed`;
  },
};

function applyModifiers(value: string, modList: readonly string[]): string {
  let out = value;
  for (const mod of modList) {
    const fn = MODIFIERS[mod];
    if (fn) out = fn(out);
  }
  return out;
}

/**
 * Expands a Tracery grammar deterministically using `@workspace/core`'s `openStream`.
 * Supports `[var:expr]` push, `[var:POP]` pop, `#rule#` expansion, and `#rule.mod1.mod2#` modifiers.
 */
export function expandTraceryGrammar(
  grammar: TraceryGrammar,
  originRule = 'origin',
  seed: string | number = 42,
  initialBindings: Record<string, string> = {},
): TraceryExpansionResult {
  const stacks = new Map<string, string[]>();
  for (const [k, v] of Object.entries(initialBindings)) {
    stacks.set(k, [String(v)]);
  }

  const usedSymbols: string[] = [];
  let drawCount = 0;

  const pickOption = (key: string, options: readonly string[]): string => {
    if (options.length === 0) return `((${key}))`;
    if (options.length === 1) return options[0];
    const stream = openStream(String(seed), 'tracery', `${key}#${drawCount}`);
    drawCount += 1;
    const idx = stream.int(options.length);
    return options[idx] ?? options[0];
  };

  const resolveKey = (key: string): string => {
    const stack = stacks.get(key);
    if (stack && stack.length > 0) {
      return stack[stack.length - 1];
    }
    const raw = grammar[key];
    if (raw === undefined) {
      if (key.toLowerCase().startsWith('lex:')) {
        const pool = getDefaultYggdrasilLexicon().queryLexicalPool(key.slice(4));
        if (pool.length > 0) {
          return pickOption(key, pool);
        }
      }
      return `((${key}))`;
    }
    const list = Array.isArray(raw) ? (raw as readonly string[]) : [String(raw)];
    return pickOption(key, list);
  };

  const expandText = (template: string, depth = 0): string => {
    if (depth > 32) return template;
    let out = '';
    let i = 0;
    while (i < template.length) {
      const ch = template[i];

      // Variable action: [key:value] or [key:POP]
      if (ch === '[') {
        const closeIdx = template.indexOf(']', i + 1);
        if (closeIdx > i + 1) {
          const inner = template.slice(i + 1, closeIdx);
          const colonIdx = inner.indexOf(':');
          if (colonIdx > 0) {
            const varName = inner.slice(0, colonIdx).trim();
            const rawVal = inner.slice(colonIdx + 1).trim();
            if (rawVal === 'POP') {
              const st = stacks.get(varName);
              if (st && st.length > 0) st.pop();
            } else {
              const evaluated = expandText(rawVal, depth + 1);
              const st = stacks.get(varName) ?? [];
              st.push(evaluated);
              stacks.set(varName, st);
            }
            i = closeIdx + 1;
            continue;
          }
        }
      }

      // Symbol expansion: #symbol.mod1.mod2#
      if (ch === '#') {
        const closeIdx = template.indexOf('#', i + 1);
        if (closeIdx > i + 1) {
          const expr = template.slice(i + 1, closeIdx);
          const [rawKey, ...mods] = expr.split('.').map((p) => p.trim()).filter(Boolean);
          if (rawKey) {
            if (!usedSymbols.includes(rawKey)) usedSymbols.push(rawKey);
            const selected = resolveKey(rawKey);
            const expanded = expandText(selected, depth + 1);
            out += applyModifiers(expanded, mods);
            i = closeIdx + 1;
            continue;
          }
        }
      }

      out += ch;
      i += 1;
    }
    return out;
  };

  const entry = grammar[originRule];
  const originTemplate =
    entry === undefined
      ? `#${originRule}#`
      : Array.isArray(entry)
        ? pickOption(originRule, entry as readonly string[])
        : String(entry);

  const text = expandText(originTemplate, 0).replace(/\s+/g, ' ').trim();
  const finalBindings: Record<string, string> = {};
  for (const [k, st] of stacks.entries()) {
    if (st.length > 0) finalBindings[k] = st[st.length - 1];
  }

  return { text, usedSymbols, drawCount, bindings: finalBindings };
}

export const DEFAULT_ODIN_TRACERY_GRAMMAR: TraceryGrammar = {
  cadence_verb: ['locked onto', 'converged on', 'verified', 'synchronized around', 'resolved'],
  assurance: [
    'with zero hallucinated side effects',
    'under fail-closed Huginn epistemic scope',
    'against deterministic integer invariants',
    'preserving an unbroken cryptographic hash chain',
  ],
  branch_phrase: [
    'after pruning competing speculative futures down to #branch_id#',
    'selecting optimal branch #branch_id# (score #branch_score#)',
    'elevating speculative trajectory #branch_id# into active canon',
  ],
  origin: [
    '#actor.capitalize# #cadence_verb# #goal_summary# #branch_phrase#; executed [#plan_chain#] across #node_count# verified context nodes #assurance#.',
    'Odin verified #focal_label# (#focal_type#) #branch_phrase#: executed [#plan_chain#] on #relation_note# #assurance#.',
  ],
};

export interface GroundedSynthesisInput {
  seed?: string | number;
  loreContextText: string;
  actorLabel?: string;
  goalSummary?: string;
  planSteps?: readonly string[];
  branchId?: string;
  branchScore?: number;
  grammar?: TraceryGrammar;
}

/**
 * Synthesizes surface prose exclusively from Huginn-filtered `@LORE_CONTEXT 1` facts
 * and verified GOAP plan actions. Hidden secrets excluded from `loreContextText` never appear.
 */
export function synthesizeGroundedResponse(input: GroundedSynthesisInput): TraceryExpansionResult {
  const parsed = parseLoreContext(input.loreContextText);
  const focal = parsed.document.nodes[0];
  const nodeLabels = parsed.document.nodes.map((n) => n.label);
  const firstEdge = parsed.document.edges[0];
  const relationNote = firstEdge
    ? `${firstEdge.source} -> ${firstEdge.relation} -> ${firstEdge.target}`
    : nodeLabels.join(', ') || 'isolated state';

  const planChain =
    input.planSteps && input.planSteps.length > 0 ? input.planSteps.join(' -> ') : 'observe_only';

  const mergedGrammar: TraceryGrammar = {
    ...DEFAULT_ODIN_TRACERY_GRAMMAR,
    ...(input.grammar ?? {}),
  };

  return expandTraceryGrammar(mergedGrammar, 'origin', input.seed ?? 42, {
    actor: input.actorLabel ?? focal?.label ?? 'Odin',
    focal_label: focal?.label ?? 'Unknown',
    focal_type: focal?.type ?? 'CORE',
    node_count: String(parsed.document.nodes.length),
    relation_note: relationNote,
    goal_summary: input.goalSummary ?? 'target invariant',
    plan_chain: planChain,
    branch_id: input.branchId ?? 'canon',
    branch_score: String(input.branchScore ?? 100),
  });
}
