// @target: /packages/linguistics/src/bragiEngine.ts [new file] | @lang: typescript | @theory: Formal Grammars & Computability Theory
// @intent: Bragi — Provide a deterministic SplitMix64 counter-addressed Tracery grammar synthesizer bound strictly to Huginn-filtered @LORE_CONTEXT facts and Norn GOAP plans.

import {
  ALL_NINE_LEXICAL_POS,
  MAX_CREDIT_KEY_CHARS,
  compareCodeUnit,
  deriveWriteBoundarySourceFamilyId,
  getCategoryForSig,
  getDefaultYggdrasilLexicon,
  normalizeLexicalPos,
  normalizeLexicalRegister,
  openStream,
  parseLoreContext,
  quantizeToMilliInt,
  sanitizeCreditKey,
  toAsciiLower,
  type CreditActorKind,
  type EvidencePacket,
  type LexicalPos,
  type LexicalReceiptEntry,
  type LexicalRegister,
  type LexicalSynsetNode,
  type ScoredSlotCandidate,
  type YggdrasilLexicalGraph,
  type YggdrasilWordProfile,
} from '@workspace/core';
import { analyzeProseWithSaga, type SagaProseAnalysis } from './sagaProseEngine';

export const BRAGI_CODENAME = 'Bragi';
export const MAX_BRAGI_SKIPPED_TBD_IDS = 32 as const;

export type BragiGrammar = Record<string, string | readonly string[]>;
export type YggdrasilBragiGrammar = BragiGrammar & { skippedTbdIds: string[] };

export interface BragiExpansionResult {
  text: string;
  usedSymbols: string[];
  drawCount: number;
  bindings: Record<string, string>;
  abstained?: boolean;
  skippedTbdIds?: string[];
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

const IRREGULAR_PAST: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, {
  be: 'was',
  go: 'went',
  run: 'ran',
  take: 'took',
  make: 'made',
  build: 'built',
  hold: 'held',
  keep: 'kept',
  give: 'gave',
  get: 'got',
  see: 'saw',
  say: 'said',
  know: 'knew',
  think: 'thought',
  grow: 'grew',
  rise: 'rose',
  fall: 'fell',
  break: 'broke',
  speak: 'spoke',
  steal: 'stole',
  leap: 'leapt',
  find: 'found',
  bind: 'bound',
});

function lookupYggdrasilInflection(
  word: string,
  kind: 's' | 'ed' | 'ing',
  lexicon?: YggdrasilLexicalGraph,
): string | null {
  const clean = word.trim().toLowerCase();
  if (!clean) return null;
  const lex = lexicon ?? getDefaultYggdrasilLexicon();
  const hit = lex.disambiguateWordSense(clean, { pos: kind === 's' ? undefined : 'VERB' });
  if (!hit) return null;
  const stemPrefix = hit.lemma.slice(0, Math.min(2, hit.lemma.length));
  if (kind === 'ed') {
    if (Object.prototype.hasOwnProperty.call(IRREGULAR_PAST, hit.lemma)) {
      return IRREGULAR_PAST[hit.lemma];
    }
    const edMatch = hit.inflections.find(
      (inf) => inf.startsWith(stemPrefix) && (inf.endsWith('ed') || inf.endsWith('d') || inf === IRREGULAR_PAST[hit.lemma]),
    );
    if (edMatch) return edMatch;
  } else if (kind === 'ing') {
    const ingMatch = hit.inflections.find((inf) => inf.startsWith(stemPrefix) && inf.endsWith('ing'));
    if (ingMatch) return ingMatch;
  } else if (kind === 's') {
    const sMatch = hit.inflections.find((inf) => inf.startsWith(stemPrefix) && inf.endsWith('s') && !inf.endsWith('ss'));
    if (sMatch) return sMatch;
  }
  return null;
}

const SILENT_H_RE = /^(?:hour(?:ly|s)?|honest(?:ly|y)?|honou?r(?:abl[ey]|ed|s)?|heir(?:ess|loom|s)?)\b/i;
const CONSONANT_SOUND_VOWEL_RE =
  /^(?:uni(?:vers|t|on|que|form|corn|lateral|sex|son)|us(?:e[dr]?|eful|age|ual(?:ly)?|er)|utilit|eu(?:ro|log|phem|phor)|one(?:[- ]|$)|once\b)/i;

function indefiniteArticleFor(phrase: string): 'a' | 'an' {
  const trimmed = phrase.trim();
  if (!trimmed) return 'a';
  const firstWord = trimmed.split(/\s+/)[0] ?? '';
  if (!firstWord) return 'a';
  if (/^U(?:RL|RI|ID|TF|SB|IX)\b/.test(firstWord)) return 'a';
  if (/^[AEFHILMNORSX][A-Z0-9-]*$/.test(firstWord) && firstWord.length >= 2) return 'an';
  if (SILENT_H_RE.test(firstWord)) return 'an';
  if (CONSONANT_SOUND_VOWEL_RE.test(firstWord)) return 'a';
  return VOWELS.has(toAsciiLower(firstWord[0])) ? 'an' : 'a';
}

function findMatchingCloseBracket(template: string, openIdx: number): number {
  let depth = 0;
  for (let j = openIdx; j < template.length; j += 1) {
    const c = template[j];
    if (c === '[') depth += 1;
    else if (c === ']') {
      depth -= 1;
      if (depth === 0) return j;
    }
  }
  return -1;
}

const MODIFIERS: Record<string, (input: string, lexicon?: YggdrasilLexicalGraph) => string> = Object.assign(Object.create(null), {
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
    return `${indefiniteArticleFor(trimmed)} ${trimmed}`;
  },
  s(s: string, lexicon?: YggdrasilLexicalGraph): string {
    const t = s.trim();
    if (!t) return t;
    const fromLex = lookupYggdrasilInflection(t, 's', lexicon);
    if (fromLex) return fromLex;
    if (/(?:s|sh|ch|x|z)$/i.test(t)) return `${t}es`;
    if (/[^aeiou]y$/i.test(t)) return `${t.slice(0, -1)}ies`;
    return `${t}s`;
  },
  ed(s: string, lexicon?: YggdrasilLexicalGraph): string {
    const t = s.trim();
    if (!t) return t;
    const low = t.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(IRREGULAR_PAST, low)) return IRREGULAR_PAST[low];
    const fromLex = lookupYggdrasilInflection(t, 'ed', lexicon);
    if (fromLex) return fromLex;
    if (t.endsWith('e')) return `${t}d`;
    if (/[^aeiou]y$/i.test(t)) return `${t.slice(0, -1)}ied`;
    return `${t}ed`;
  },
  ing(s: string, lexicon?: YggdrasilLexicalGraph): string {
    const t = s.trim();
    if (!t) return t;
    const fromLex = lookupYggdrasilInflection(t, 'ing', lexicon);
    if (fromLex) return fromLex;
    if (t.endsWith('e') && !/(?:ee|ye|oe)$/i.test(t)) return `${t.slice(0, -1)}ing`;
    return `${t}ing`;
  },
  possessive(s: string): string {
    const t = s.trim();
    if (!t) return t;
    return t.endsWith('s') || t.endsWith('S') ? `${t}'` : `${t}'s`;
  },
});

const LEX_POOL_RELATIONS = new Set([
  'sig', 'pos', 'tag', 'tags',
  'hyponym', 'hyponyms', 'children',
  'meronym', 'meronyms', 'parts',
  'synonym', 'synonyms',
  'antonym', 'antonyms',
  'hypernym', 'hypernyms',
  'gloss', 'definition',
  'phylum', 'category',
  'inflection', 'inflections',
]);

function applyModifiers(
  value: string,
  modList: readonly string[],
  lexicon?: YggdrasilLexicalGraph,
): string {
  let out = value;
  for (const mod of modList) {
    if (!Object.prototype.hasOwnProperty.call(MODIFIERS, mod)) continue;
    const fn = MODIFIERS[mod];
    if (typeof fn === 'function') out = fn(out, lexicon);
  }
  return out;
}

const FORBIDDEN_BINDING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const CASE_GRAMMAR_ROLES = new Set(['instrument', 'agent', 'patient', 'source', 'goal']);

function formatFrameLabel(raw: string): string {
  return String(raw ?? '').replace(/_/g, ' ').trim();
}

function recordIfTbdSynset(
  lex: YggdrasilLexicalGraph,
  ref: string,
  skippedTbdSet: Set<string>,
): LexicalSynsetNode | undefined {
  const clean = toAsciiLower(ref.trim());
  const node = lex.getSynset(clean) ?? lex.disambiguateWordSense(clean) ?? undefined;
  if (node && node.status === 'tbd' && !node.id.endsWith('.part')) {
    skippedTbdSet.add(node.id);
  }
  return node;
}

function collectDerivedMatchesForBragi(
  lex: YggdrasilLexicalGraph,
  target: { id: string; lemma: string },
  affixRule: string,
  skippedTbdSet: Set<string>,
): string[] {
  const ruleClean = toAsciiLower(affixRule.trim());
  const matches: string[] = [];
  const seen = new Set<string>();
  lex.forEachSynset((s) => {
    if (!s.derivesFrom) return;
    if (ruleClean && toAsciiLower(s.derivesFrom.affixRuleId) !== ruleClean) return;
    const baseClean = toAsciiLower(s.derivesFrom.baseId.trim());
    let baseMatches = baseClean === target.id || baseClean === target.lemma;
    if (!baseMatches) {
      const baseNode = lex.peekSynset(baseClean);
      if (baseNode && (baseNode.id === target.id || baseNode.lemma === target.lemma)) {
        baseMatches = true;
      }
    }
    if (!baseMatches) return;
    if (s.status === 'tbd') {
      if (!s.id.endsWith('.part')) skippedTbdSet.add(s.id);
      return;
    }
    const label = formatFrameLabel(s.lemma);
    if (label && !seen.has(label)) {
      seen.add(label);
      matches.push(label);
    }
  });
  return matches.sort(compareCodeUnit);
}

function extractCaseGrammarRoleValues(
  node: LexicalSynsetNode,
  role: string,
): string[] {
  const prefixes = [`${role}:`, `requires_${role}:`];
  const out: string[] = [];
  const seen = new Set<string>();
  const sources = [
    ...(node.preconditions ?? []),
    ...node.tags,
    ...node.contextCueTags,
  ];
  for (const entry of sources) {
    const low = toAsciiLower(String(entry ?? '').trim());
    for (const pfx of prefixes) {
      if (low.startsWith(pfx)) {
        const val = formatFrameLabel(String(entry).trim().slice(pfx.length));
        if (val && !seen.has(val)) {
          seen.add(val);
          out.push(val);
        }
      }
    }
  }
  return out.sort(compareCodeUnit);
}

/**
 * Expands a Tracery grammar deterministically using `@workspace/core`'s `openStream`.
 * Supports `[var:expr]` push, `[var:POP]` pop, `#rule#` expansion, `#rule.mod1.mod2#` modifiers,
 * `#lex:...#` pool queries, and `#ygg:frame|morph|material|size|register(...)#` slot selectors.
 */
export function expandBragiGrammar(
  grammar: BragiGrammar,
  originRule = 'origin',
  seed: string | number = 42,
  initialBindings: Record<string, string> = {},
  options?: { readonly lexicon?: YggdrasilLexicalGraph },
): BragiExpansionResult {
  const injectedLexicon = options?.lexicon;
  const stacks = new Map<string, string[]>();
  for (const [k, v] of Object.entries(initialBindings)) {
    if (!FORBIDDEN_BINDING_KEYS.has(k)) {
      stacks.set(k, [String(v)]);
    }
  }

  const usedSymbols: string[] = [];
  const skippedTbdSet = new Set<string>();
  let drawCount = 0;

  const pickOption = (key: string, options: readonly string[]): string => {
    if (options.length === 0) return `((${key}))`;
    if (options.length === 1) return options[0];
    const stream = openStream(String(seed), 'tracery', `${key}#${drawCount}`);
    drawCount += 1;
    const idx = stream.int(options.length);
    return options[idx] ?? options[0];
  };

  const resolveArgValue = (rawArg: string): string => {
    const trimmed = rawArg.trim();
    if (!trimmed) return '';
    const stack = stacks.get(trimmed);
    if (stack && stack.length > 0) return stack[stack.length - 1];
    return trimmed;
  };

  const resolveYggSelector = (key: string): string => {
    const body = key.slice(4).trim();
    const openParen = body.indexOf('(');
    const closeParen = body.lastIndexOf(')');
    if (openParen <= 0 || closeParen <= openParen) {
      return `((${key}))`;
    }
    const head = toAsciiLower(body.slice(0, openParen).trim());
    const rawArgText = body.slice(openParen + 1, closeParen).trim();
    const lex = injectedLexicon ?? getDefaultYggdrasilLexicon();

    if (head.startsWith('frame:')) {
      const axis = toAsciiLower(head.slice(6).trim());
      const targetRef = resolveArgValue(rawArgText);
      if (!targetRef) return '[TBD]';
      const node = recordIfTbdSynset(lex, targetRef, skippedTbdSet);
      if (!node || node.status === 'tbd') return '[TBD]';

      if (axis === 'causes' || axis === 'cause' || axis === 'entails' || axis === 'entail') {
        const refs = axis.startsWith('cause') ? node.causes : node.entails;
        if (!refs || refs.length === 0) return '[TBD]';
        const resolved: string[] = [];
        const seen = new Set<string>();
        for (const r of refs) {
          const targetNode = recordIfTbdSynset(lex, r, skippedTbdSet);
          if (!targetNode || targetNode.status === 'tbd') continue;
          const label = formatFrameLabel(targetNode.lemma);
          if (label && !seen.has(label)) {
            seen.add(label);
            resolved.push(label);
          }
        }
        if (resolved.length === 0) return '[TBD]';
        return pickOption(key, resolved.sort(compareCodeUnit));
      }

      if (axis === 'troponymof' || axis === 'manner_parent') {
        if (!node.troponymOf) return '[TBD]';
        const parentNode = recordIfTbdSynset(lex, node.troponymOf, skippedTbdSet);
        if (!parentNode || parentNode.status === 'tbd') return '[TBD]';
        return formatFrameLabel(parentNode.lemma) || '[TBD]';
      }

      if (axis === 'troponym' || axis === 'troponyms') {
        const matches: string[] = [];
        const seen = new Set<string>();
        lex.forEachSynset((s) => {
          if (!s.troponymOf) return;
          const tClean = toAsciiLower(s.troponymOf.trim());
          if (tClean !== node.id && tClean !== node.lemma) return;
          if (s.status === 'tbd') {
            if (!s.id.endsWith('.part')) skippedTbdSet.add(s.id);
            return;
          }
          const label = formatFrameLabel(s.lemma);
          if (label && !seen.has(label)) {
            seen.add(label);
            matches.push(label);
          }
        });
        if (matches.length === 0) return '[TBD]';
        return pickOption(key, matches.sort(compareCodeUnit));
      }

      if (axis === 'preconditions') {
        if (!node.preconditions || node.preconditions.length === 0) return '[TBD]';
        const items = node.preconditions.map(formatFrameLabel).filter(Boolean).sort(compareCodeUnit);
        return items.length > 0 ? pickOption(key, items) : '[TBD]';
      }

      if (axis === 'effects') {
        if (!node.effects || node.effects.length === 0) return '[TBD]';
        const items = node.effects.map(formatFrameLabel).filter(Boolean).sort(compareCodeUnit);
        return items.length > 0 ? pickOption(key, items) : '[TBD]';
      }

      if (axis === 'arity') {
        return node.arity !== undefined ? String(node.arity) : '[TBD]';
      }

      if (axis === 'size' || axis === 'sizecategory') {
        return node.sizeCategory ?? '[TBD]';
      }

      if (axis === 'material') {
        return node.primaryMaterial ?? '[TBD]';
      }

      if (CASE_GRAMMAR_ROLES.has(axis)) {
        const direct = extractCaseGrammarRoleValues(node, axis);
        if (direct.length > 0) return pickOption(key, direct);
        if (axis === 'agent' && node.pos === 'VERB') {
          const derived = collectDerivedMatchesForBragi(lex, { id: node.id, lemma: node.lemma }, 'agent', skippedTbdSet);
          if (derived.length > 0) return pickOption(key, derived);
        }
        return '[TBD]';
      }

      return '[TBD]';
    }

    if (head.startsWith('morph:')) {
      const affixRule = toAsciiLower(head.slice(6).trim());
      const targetRef = resolveArgValue(rawArgText);
      if (!affixRule || !targetRef) return '[TBD]';
      const node = recordIfTbdSynset(lex, targetRef, skippedTbdSet);
      if (node && node.status === 'tbd') return '[TBD]';
      const target = node
        ? { id: node.id, lemma: node.lemma }
        : { id: toAsciiLower(targetRef), lemma: toAsciiLower(targetRef).replace(/[^a-z0-9_]+/g, '_') };
      const derived = collectDerivedMatchesForBragi(lex, target, affixRule, skippedTbdSet);
      return derived.length > 0 ? pickOption(key, derived) : '[TBD]';
    }

    if (head === 'material') {
      const targetRef = resolveArgValue(rawArgText);
      if (!targetRef) return '[TBD]';
      const node = recordIfTbdSynset(lex, targetRef, skippedTbdSet);
      if (!node || node.status === 'tbd') return '[TBD]';
      if (node.primaryMaterial) return node.primaryMaterial;
      const chain = lex.walkHypernymChain(node.id);
      for (const anc of chain) {
        if (anc.status !== 'tbd' && anc.primaryMaterial) return anc.primaryMaterial;
      }
      return '[TBD]';
    }

    if (head === 'size') {
      const targetRef = resolveArgValue(rawArgText);
      if (!targetRef) return '[TBD]';
      const node = recordIfTbdSynset(lex, targetRef, skippedTbdSet);
      if (!node || node.status === 'tbd') return '[TBD]';
      return node.sizeCategory ?? '[TBD]';
    }

    if (head === 'register') {
      const rawArgs = rawArgText.split(',').map((a) => a.trim()).filter(Boolean);
      if (rawArgs.length < 2) return '[TBD]';
      const reg = normalizeLexicalRegister(resolveArgValue(rawArgs[0]));
      const pos = normalizeLexicalPos(resolveArgValue(rawArgs[1]));
      const focus = rawArgs[2] ? resolveArgValue(rawArgs[2]) : '';
      if (!reg || !pos) return '[TBD]';
      lex.forEachSynset((s) => {
        if (
          s.status === 'tbd' &&
          !s.id.endsWith('.part') &&
          s.pos === pos &&
          (s.registerPolarity?.register === reg || s.tags.includes(reg))
        ) {
          skippedTbdSet.add(s.id);
        }
      });
      const cands = lex.scoreCandidateWordsForSlot({
        pos,
        register: reg,
        ...(focus ? { focusTerm: focus } : {}),
        requireFrameMatch: true,
        limit: 8,
      });
      if (cands.length === 0) return '[TBD]';
      return pickOption(key, cands.map((c) => c.lemma));
    }

    return `((${key}))`;
  };

  const resolveKey = (key: string): string => {
    const stack = stacks.get(key);
    if (stack && stack.length > 0) {
      return stack[stack.length - 1];
    }
    const raw = Object.prototype.hasOwnProperty.call(grammar, key) ? grammar[key] : undefined;
    if (raw === undefined) {
      const lowKey = toAsciiLower(key);
      if (lowKey.startsWith('ygg:')) {
        return resolveYggSelector(key);
      }
      if (lowKey.startsWith('lex:')) {
        const lex = injectedLexicon ?? getDefaultYggdrasilLexicon();
        const pool = lex.queryLexicalPool(key.slice(4));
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

      // Variable action: [key:value] or [key:POP] with balanced nested bracket scanning
      if (ch === '[') {
        const closeIdx = findMatchingCloseBracket(template, i);
        if (closeIdx > i + 1) {
          const inner = template.slice(i + 1, closeIdx);
          const colonIdx = inner.indexOf(':');
          if (colonIdx > 0) {
            const varName = inner.slice(0, colonIdx).trim();
            const rawVal = inner.slice(colonIdx + 1).trim();
            if (!FORBIDDEN_BINDING_KEYS.has(varName)) {
              if (rawVal === 'POP') {
                const st = stacks.get(varName);
                if (st && st.length > 0) st.pop();
              } else {
                const evaluated = expandText(rawVal, depth + 1);
                const st = stacks.get(varName) ?? [];
                st.push(evaluated);
                stacks.set(varName, st);
              }
            }
            i = closeIdx + 1;
            continue;
          }
        }
      }

      // Symbol expansion: #symbol.mod1.mod2# (preserving #lex:...# and #ygg:...(...)# selectors)
      if (ch === '#') {
        const closeIdx = template.indexOf('#', i + 1);
        if (closeIdx > i + 1) {
          const expr = template.slice(i + 1, closeIdx);
          let rawKey = '';
          let mods: string[] = [];
          const lowExpr = toAsciiLower(expr.trim());
          if (lowExpr.startsWith('ygg:')) {
            const trimmedExpr = expr.trim();
            const closeParen = trimmedExpr.lastIndexOf(')');
            if (closeParen > 0) {
              rawKey = trimmedExpr.slice(0, closeParen + 1).trim();
              const tail = trimmedExpr.slice(closeParen + 1);
              if (tail.startsWith('.')) {
                mods = tail.slice(1).split('.').map((p) => p.trim()).filter(Boolean);
              }
            } else {
              const parts = trimmedExpr.split('.').map((p) => p.trim()).filter(Boolean);
              rawKey = parts[0] ?? '';
              mods = parts.slice(1);
            }
          } else {
            const parts = expr.split('.').map((p) => p.trim()).filter(Boolean);
            rawKey = parts[0] ?? '';
            mods = parts.slice(1);
            if (toAsciiLower(rawKey).startsWith('lex:score:')) {
              mods = parts.slice(1);
            } else if (toAsciiLower(rawKey).startsWith('lex:') && parts.length >= 2) {
              let consumed = 1;
              while (consumed < parts.length) {
                const segLow = toAsciiLower(parts[consumed]);
                if (LEX_POOL_RELATIONS.has(segLow)) {
                  rawKey = `${rawKey}.${parts[consumed]}`;
                  consumed += 1;
                  break;
                }
                if (/^(?:[nvrapcdi]|prn)$/.test(segLow) || /^\d{2}$/.test(segLow)) {
                  rawKey = `${rawKey}.${parts[consumed]}`;
                  consumed += 1;
                  continue;
                }
                break;
              }
              mods = parts.slice(consumed);
            }
          }
          if (rawKey) {
            if (!usedSymbols.includes(rawKey)) usedSymbols.push(rawKey);
            const selected = resolveKey(rawKey);
            const expanded = expandText(selected, depth + 1);
            out += applyModifiers(expanded, mods, injectedLexicon);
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

  const entry = Object.prototype.hasOwnProperty.call(grammar, originRule) ? grammar[originRule] : undefined;
  const originTemplate =
    entry === undefined
      ? `#${originRule}#`
      : Array.isArray(entry)
        ? pickOption(originRule, entry as readonly string[])
        : String(entry);

  const text = expandText(originTemplate, 0).replace(/\s+/g, ' ').trim();
  const finalBindings: Record<string, string> = Object.create(null);
  for (const [k, st] of stacks.entries()) {
    if (st.length > 0 && !FORBIDDEN_BINDING_KEYS.has(k)) finalBindings[k] = st[st.length - 1];
  }
  const skippedTbdIds = Array.from(skippedTbdSet)
    .sort(compareCodeUnit)
    .slice(0, MAX_BRAGI_SKIPPED_TBD_IDS);

  return {
    text,
    usedSymbols,
    drawCount,
    bindings: finalBindings,
    ...(skippedTbdIds.length > 0 ? { skippedTbdIds } : {}),
  };
}

export const DEFAULT_ODIN_BRAGI_GRAMMAR: BragiGrammar = {
  cadence_verb: ['recorded', 'verified', 'evaluated', 'confirmed', 'grounded'],
  assurance: [
    'with zero ungrounded side effects',
    'under Heimdall observer scope',
    'against deterministic integer invariants',
    'preserving an unbroken provenance chain',
  ],
  branch_phrase: [
    'on branch #branch_id# (score #branch_score#)',
    'after selecting branch #branch_id# (score #branch_score#)',
    'promoting branch #branch_id# into canon',
  ],
  register_analytical: [
    '#actor.capitalize# #cadence_verb# #goal_summary# #branch_phrase#; executed [#plan_chain#] across #node_count# grounded node(s) (#relation_note#) #assurance#.',
  ],
  register_concise: [
    '#focal_label# (#focal_type#): [#plan_chain#] #branch_phrase# across #node_count# node(s).',
  ],
  register_audit: [
    'Audit for #focal_label# (#focal_type#): #cadence_verb# [#plan_chain#] over #relation_note# #branch_phrase# #assurance#.',
  ],
  register_exploratory: [
    'Considering #goal_summary# around #focal_label# (#focal_type#): candidate steps [#plan_chain#] #branch_phrase# cover #relation_note#.',
  ],
  origin: [
    '#register_analytical#',
    '#register_concise#',
    '#register_audit#',
    '#register_exploratory#',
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
  grammar?: BragiGrammar;
  requireGrounding?: boolean;
  lexicon?: YggdrasilLexicalGraph;
}

/**
 * Synthesizes surface prose exclusively from Huginn-filtered `@LORE_CONTEXT 1` facts
 * and verified GOAP plan actions. Hidden secrets excluded from `loreContextText` never appear.
 */
export function synthesizeGroundedResponse(input: GroundedSynthesisInput): BragiExpansionResult {
  const parsed = parseLoreContext(input.loreContextText);
  if (parsed.document.nodes.length === 0 && (input.requireGrounding || !(input.planSteps && input.planSteps.length > 0))) {
    return {
      text: 'I do not have grounded evidence in canon to answer this request. [TBD]',
      usedSymbols: ['abstain'],
      drawCount: 0,
      bindings: {},
      abstained: true,
    };
  }
  const focal = parsed.document.nodes[0];
  const nodeLabels = parsed.document.nodes.map((n) => n.label);
  const firstEdge = parsed.document.edges[0];
  const relationNote = firstEdge
    ? `${firstEdge.source} -> ${firstEdge.relation} -> ${firstEdge.target}`
    : nodeLabels.join(', ') || 'isolated state';

  const planChain =
    input.planSteps && input.planSteps.length > 0 ? input.planSteps.join(' -> ') : 'observe_only';

  const mergedGrammar: BragiGrammar = {
    ...DEFAULT_ODIN_BRAGI_GRAMMAR,
    ...(input.grammar ?? {}),
  };

  return expandBragiGrammar(mergedGrammar, 'origin', input.seed ?? 42, {
    actor: input.actorLabel ?? focal?.label ?? 'Odin',
    focal_label: focal?.label ?? 'Unknown',
    focal_type: focal?.type ?? 'CORE',
    node_count: String(parsed.document.nodes.length),
    relation_note: relationNote,
    goal_summary: input.goalSummary ?? 'target invariant',
    plan_chain: planChain,
    branch_id: input.branchId ?? 'canon',
    branch_score: String(input.branchScore ?? 100),
  }, input.lexicon ? { lexicon: input.lexicon } : undefined);
}

/**
 * Dynamically compiles a Tracery grammar directly from the live Yggdrasil lexicon so
 * every newly learned word across all 9 POS classes, SIGs, hypernyms, and meronyms
 * automatically expands Tracery's vocabulary.
 */
export function buildYggdrasilBragiGrammar(options: {
  focusTerms?: readonly string[];
  extraRules?: BragiGrammar;
  lexicon?: YggdrasilLexicalGraph;
} = {}): YggdrasilBragiGrammar {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const allSynsets: ReturnType<YggdrasilLexicalGraph['listSynsets']> = [];
  const skippedTbdSet = new Set<string>();
  for (const s of lexicon.listSynsets()) {
    if (s.id.endsWith('.part')) continue;
    if (s.status === 'tbd') {
      skippedTbdSet.add(s.id);
      continue;
    }
    allSynsets.push(s);
  }
  const skippedTbdIds = Array.from(skippedTbdSet)
    .sort(compareCodeUnit)
    .slice(0, MAX_BRAGI_SKIPPED_TBD_IDS);
  const posBuckets: Record<LexicalPos, string[]> = {
    NOUN: [],
    PRON: [],
    VERB: [],
    ADJ: [],
    ADV: [],
    ADP: [],
    CONJ: [],
    DET: [],
    INTJ: [],
  };
  const bySig = new Map<string, string[]>();
  const bySigPos = new Map<string, string[]>();

  for (const s of allSynsets) {
    const clean = s.lemma.replace(/_/g, ' ');
    const isArchaicIntj =
      s.pos === 'INTJ' &&
      (clean.toLowerCase() === 'behold' || s.tags.includes('archaic') || s.tags.includes('legacy'));
    if (!isArchaicIntj && s.pos in posBuckets && !posBuckets[s.pos].includes(clean)) {
      posBuckets[s.pos].push(clean);
    }

    const sigLow = (s.sig || 'CPT').toLowerCase();
    const sigKey = `ygg_sig_${sigLow}`;
    const list = bySig.get(sigKey) ?? [];
    if (!list.includes(clean)) list.push(clean);
    bySig.set(sigKey, list);

    const spKey = `ygg_sig_${sigLow}_${s.pos.toLowerCase()}`;
    const spList = bySigPos.get(spKey) ?? [];
    if (!spList.includes(clean)) spList.push(clean);
    bySigPos.set(spKey, spList);
  }

  const grammar: Record<string, string[]> = {
    ygg_noun: posBuckets.NOUN.length > 0 ? posBuckets.NOUN : ['entity'],
    ygg_pron: posBuckets.PRON.length > 0 ? posBuckets.PRON : ['it'],
    ygg_verb: posBuckets.VERB.length > 0 ? posBuckets.VERB : ['act'],
    ygg_adj: posBuckets.ADJ.length > 0 ? posBuckets.ADJ : ['clear'],
    ygg_adv: posBuckets.ADV.length > 0 ? posBuckets.ADV : ['cleanly'],
    ygg_prep: posBuckets.ADP.length > 0 ? posBuckets.ADP : ['with'],
    ygg_adp: posBuckets.ADP.length > 0 ? posBuckets.ADP : ['with'],
    ygg_conj: posBuckets.CONJ.length > 0 ? posBuckets.CONJ : ['and'],
    ygg_det: posBuckets.DET.length > 0 ? posBuckets.DET : ['the'],
    ygg_intj: posBuckets.INTJ.length > 0 ? posBuckets.INTJ : ['note'],
    idea_identity: ['#focus_term.a.capitalize# is a #focus_sig# (#focus_category#) concept under #focus_hypernym#: #focus_gloss#'],
    idea_parts: ['Structurally, #focus_term# comprises #focus_meronyms#.'],
    idea_relation: ['In context, #relation_chain#.'],
    idea_summary: ['Summary for #focus_term# (#focus_sig#): #focus_gloss#'],
    origin: [
      '#idea_identity#',
      '#idea_identity# #idea_parts#',
      '#idea_identity# #idea_relation#',
      '#idea_summary#',
    ],
  };

  for (const [k, pool] of bySig.entries()) {
    grammar[k] = pool;
  }
  for (const [k, pool] of bySigPos.entries()) {
    grammar[k] = pool;
  }

  for (const rawTerm of options.focusTerms ?? []) {
    const prof = lexicon.lookupWordProfile(rawTerm);
    if (!prof) continue;
    const keyBase = prof.lemma.replace(/[^a-z0-9_]/gi, '_');
    grammar[`${keyBase}_gloss`] = [prof.gloss];
    grammar[`${keyBase}_sig`] = [prof.sig];
    grammar[`${keyBase}_hypernym`] = [prof.hypernym ?? 'entity'];
    grammar[`${keyBase}_meronym`] = prof.meronyms.length > 0 ? prof.meronyms : ['unspecified part'];
  }

  if (options.extraRules) {
    for (const [k, v] of Object.entries(options.extraRules)) {
      grammar[k] = Array.isArray(v) ? [...v] : [String(v)];
    }
  }
  return Object.assign(grammar, { skippedTbdIds });
}

const EXPLICIT_LORE_SIGS = new Set(['LOR', 'HIS', 'MYT', 'LEG', 'REL']);
const TECHNICAL_CONTEXT_SIGS = new Set([
  'TEC', 'MEC', 'MOD', 'FUN', 'CLS', 'SYS', 'COD', 'API', 'DAT', 'ALG', 'ARC', 'NET', 'SEC', 'ERR', 'TST', 'CFG', 'DOC',
]);

export function isCodeIdentifierToken(raw: string): boolean {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*_[A-Za-z0-9_$]+$/.test(s)) return true;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s) && /(?:[a-z][A-Z]|[A-Z]{2,}[a-z])/.test(s)) return true;
  return false;
}

function isTechnicalSynthesisContext(
  targetSig: string,
  rawFocus: string,
  promptText: string | undefined,
  register: LexicalRegister | undefined,
): boolean {
  if (register === 'technical') return true;
  if (isCodeIdentifierToken(rawFocus)) return true;
  if (TECHNICAL_CONTEXT_SIGS.has(targetSig)) return true;
  const p = promptText ?? '';
  return /\b(?:function|class|interface|module|import|export|def|return|async|struct)\b|[A-Za-z0-9_]\(\)|::|=>|->/.test(p);
}

function isLoreOrDefaultNarrativeCategory(sigCategoryLower: string): boolean {
  return (
    sigCategoryLower.includes('lore') ||
    sigCategoryLower.includes('history') ||
    sigCategoryLower.includes('myth') ||
    sigCategoryLower.includes('narrative')
  );
}

export interface ScoredSentenceInput {
  focusTerm?: string;
  focusTitle?: string;
  targetSig?: string;
  promptText?: string;
  loreContextText?: string;
  seed?: string | number;
  includeInterjection?: boolean;
  includeContrast?: boolean;
  maxClauses?: number;
  register?: LexicalRegister;
  containerId?: string;
  actorKind?: CreditActorKind;
  modelOrAuthorTag?: string;
  lexicon?: YggdrasilLexicalGraph;
}

export interface ScoredSlotDecision {
  slot: string;
  pos: LexicalPos;
  chosen: string;
  synsetId?: string;
  score: number;
  source: 'canon-fact' | 'yggdrasil-scored' | 'grammar-agreement';
  topAlternatives: Array<{ lemma: string; score: number }>;
}

export interface ScoredSentenceResult {
  text: string;
  clauses: string[];
  targetSig: string;
  posUsed: LexicalPos[];
  slotDecisions: ScoredSlotDecision[];
  affinityEvidence: Array<{ token: string; sig: string; weight: number }>;
  skippedTbdIds: string[];
  pendingReceipts?: LexicalReceiptEntry[];
}

export const SCORED_SENTENCE_THRESHOLDS_MILLI = {
  nearTopWindowMilli: 125,
  minSigAffinityMilli: 30,
  minLeadAdjMilli: 120,
  minContrastAdjMilli: 300,
} as const;

function toUnitScoreMilli(score: number): number {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 0;
  return quantizeToMilliInt(score / 10, 0, 1000);
}

function chooseDeterministicallyFromScored(
  candidates: readonly ScoredSlotCandidate[],
  seed: string | number,
  slotName: string,
  fallback: string,
): { chosen: string; synsetId?: string; score: number; topAlternatives: Array<{ lemma: string; score: number }>; usedFallback: boolean } {
  const viable = candidates.filter((c) => c.score > 0);
  if (viable.length === 0) {
    return { chosen: fallback, score: 0, topAlternatives: [], usedFallback: true };
  }
  const topScoreMilli = toUnitScoreMilli(viable[0].score);
  const nearTop = viable
    .filter((c) => toUnitScoreMilli(c.score) >= topScoreMilli - SCORED_SENTENCE_THRESHOLDS_MILLI.nearTopWindowMilli)
    .slice(0, 3);
  const idx =
    nearTop.length === 1
      ? 0
      : openStream(String(seed), 'tracery-slot', slotName).int(nearTop.length);
  const picked = nearTop[idx] ?? nearTop[0];
  return {
    chosen: picked.lemma,
    synsetId: picked.synsetId,
    score: picked.score,
    topAlternatives: viable.slice(0, 4).map((c) => ({ lemma: c.lemma, score: c.score })),
    usedFallback: false,
  };
}

/**
 * Synthesizes a multi-clause English sentence grounded in Yggdrasil & `@LORE_CONTEXT` facts
 * by scoring every syntactic slot across all 9 word types using the same positive SIG affinity,
 * collocation, and antonym-negative decision engine used during parsing and classification.
 */
export function synthesizeScoredSentence(input: ScoredSentenceInput): ScoredSentenceResult {
  const lexicon = input.lexicon ?? getDefaultYggdrasilLexicon();
  const seed = input.seed ?? 42;
  const parsed = input.loreContextText ? parseLoreContext(input.loreContextText) : null;
  const textacy = input.promptText?.trim()
    ? analyzeProseWithSaga(input.promptText, input.lexicon ? { lexicon: input.lexicon } : undefined)
    : undefined;
  const focalNode = parsed?.document.nodes[0];
  const primaryEnt = textacy?.entities[0];
  const primaryTaxon = textacy?.taxonomicAssertions?.[0];

  const rawFocus =
    input.focusTerm?.trim() ||
    input.focusTitle?.trim() ||
    primaryTaxon?.subject ||
    primaryEnt?.name ||
    focalNode?.label ||
    textacy?.keyterms[0]?.term ||
    'entity';

  const focusProfile =
    lexicon.lookupWordProfile(rawFocus, { contextText: input.promptText }) ??
    (() => {
      const parts = rawFocus.trim().split(/\s+/);
      const last = parts[parts.length - 1] ?? '';
      return last.length >= 2 ? lexicon.lookupWordProfile(last, { contextText: input.promptText }) : null;
    })();

  const combinedText = [
    rawFocus,
    focusProfile?.gloss ?? '',
    focusProfile?.hypernym ?? '',
    ...(focusProfile?.meronyms ?? []),
    input.promptText ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const affinities = lexicon.scoreTextSigAffinities(combinedText, {
    includeNeighbors: true,
    titleTokens: [toAsciiLower(rawFocus)],
  });

  const targetSig = (
    input.targetSig ||
    (focusProfile?.sig && focusProfile.sig !== 'CPT' ? focusProfile.sig : '') ||
    (affinities[0] && toUnitScoreMilli(affinities[0].score) > SCORED_SENTENCE_THRESHOLDS_MILLI.minSigAffinityMilli
      ? affinities[0].sig
      : '') ||
    primaryEnt?.sig ||
    'CPT'
  ).toUpperCase();

  const contextTokens: string[] = [];
  for (const tok of [
    rawFocus,
    focusProfile?.lemma ?? '',
    focusProfile?.hypernym ?? '',
    ...(focusProfile?.meronyms ?? []),
    ...(textacy?.keyterms.map((k) => k.term) ?? []),
  ]) {
    for (const w of toAsciiLower(tok).split(/[^a-z]+/)) {
      if (w.length >= 3 && !contextTokens.includes(w)) contextTokens.push(w);
    }
  }

  const slotDecisions: ScoredSlotDecision[] = [];
  const posUsed = new Set<LexicalPos>();
  const recordDecision = (
    slot: string,
    pos: LexicalPos,
    chosen: string,
    score: number,
    source: ScoredSlotDecision['source'],
    topAlternatives: Array<{ lemma: string; score: number }> = [],
    synsetId?: string,
  ) => {
    posUsed.add(pos);
    slotDecisions.push({
      slot,
      pos,
      chosen,
      ...(synsetId ? { synsetId } : {}),
      score,
      source,
      topAlternatives,
    });
  };

  const preserveIdent = isCodeIdentifierToken(rawFocus);
  const focusLemma = preserveIdent ? rawFocus.trim() : (focusProfile?.lemma ?? toAsciiLower(rawFocus));
  const focusDisplay = preserveIdent ? rawFocus.trim() : focusLemma.replace(/_/g, ' ');
  const hypernymDisplay = (focusProfile?.hypernym ?? primaryTaxon?.hypernym ?? 'concept').replace(/_/g, ' ');
  const meronyms = (
    focusProfile?.meronyms && focusProfile.meronyms.length > 0
      ? focusProfile.meronyms
      : primaryTaxon?.parts ?? []
  ).slice(0, 4);

  // 1. Choose descriptive ADJ (affirmative polarity — antonyms negatively penalized!)
  const adjCands = lexicon.scoreCandidateWordsForSlot({
    pos: 'ADJ',
    targetSig,
    focusTerm: focusLemma,
    contextTokens,
    polarity: 'affirmative',
    ...(input.register ? { register: input.register } : {}),
    exclude: ['state_property', 'empty', 'clear'],
    limit: 6,
  });
  const pickedAdj = chooseDeterministicallyFromScored(adjCands, seed, 'lead_adj', '');
  const adjWord =
    toUnitScoreMilli(pickedAdj.score) > SCORED_SENTENCE_THRESHOLDS_MILLI.minLeadAdjMilli
      ? pickedAdj.chosen
      : '';
  if (adjWord) {
    recordDecision('lead_adj', 'ADJ', adjWord, pickedAdj.score, 'yggdrasil-scored', pickedAdj.topAlternatives, pickedAdj.synsetId);
  }

  // 2. Grammatical DET agreement (phonetic "a"/"an" selection)
  const subjectDet = indefiniteArticleFor(focusDisplay);
  recordDecision('subject_det', 'DET', subjectDet, 1.0, 'grammar-agreement');
  recordDecision('subject_noun', 'NOUN', focusDisplay, 10.0, 'canon-fact');

  const secondDeterminantTarget = adjWord || hypernymDisplay;
  const predDet = indefiniteArticleFor(secondDeterminantTarget);
  recordDecision('predicate_det', 'DET', predDet, 1.0, 'grammar-agreement');
  recordDecision('hypernym_noun', 'NOUN', hypernymDisplay, 10.0, 'canon-fact');

  const clauses: string[] = [];
  if (input.includeInterjection) {
    const intjCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'INTJ',
      targetSig,
      focusTerm: focusLemma,
      contextTokens,
      roleTag: targetSig === 'LOR' ? 'solemn' : 'observational',
      exclude: ['behold', 'lo', 'hark'],
      limit: 5,
    });
    const pickedIntj = chooseDeterministicallyFromScored(intjCands, seed, 'interjection', 'note');
    const intjWord = MODIFIERS.capitalize(pickedIntj.chosen);
    recordDecision('interjection', 'INTJ', pickedIntj.chosen, pickedIntj.score, 'yggdrasil-scored', pickedIntj.topAlternatives);
    clauses.push(`${intjWord}!`);
  }

  let clause1 = `${MODIFIERS.capitalize(subjectDet)} ${focusDisplay} is ${predDet}${adjWord ? ` ${adjWord}` : ''} ${hypernymDisplay}`;
  if (meronyms.length > 0) {
    const prepCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'ADP',
      targetSig,
      focusTerm: focusLemma,
      contextTokens,
      roleTag: 'compositional',
      exclude: ['without'],
      limit: 4,
    });
    const pickedPrep = chooseDeterministicallyFromScored(prepCands, seed, 'parts_prep', 'with');
    recordDecision('parts_prep', 'ADP', pickedPrep.chosen, pickedPrep.score, 'yggdrasil-scored', pickedPrep.topAlternatives);

    const additiveConjCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'CONJ',
      roleTag: 'additive',
      exclude: ['but', 'yet', 'although', 'unless'],
      limit: 3,
    });
    const pickedAnd = chooseDeterministicallyFromScored(additiveConjCands, seed, 'parts_conj', 'and');
    recordDecision('parts_conj', 'CONJ', pickedAnd.chosen, pickedAnd.score, 'yggdrasil-scored', pickedAnd.topAlternatives);

    const formattedParts =
      meronyms.length === 1
        ? meronyms[0]
        : meronyms.length === 2
          ? `${meronyms[0]} ${pickedAnd.chosen} ${meronyms[1]}`
          : `${meronyms.slice(0, -1).join(', ')}, ${pickedAnd.chosen} ${meronyms[meronyms.length - 1]}`;
    clause1 += ` ${pickedPrep.chosen} ${formattedParts}`;
  }

  const maxClauses = Math.max(1, input.maxClauses ?? 2);
  if (maxClauses >= 2) {
    const conjCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'CONJ',
      targetSig,
      contextTokens,
      roleTag: 'additive',
      exclude: ['but', 'yet', 'although', 'unless', 'or'],
      limit: 4,
    });
    const pickedConj = chooseDeterministicallyFromScored(conjCands, seed, 'clause_conj', 'and');
    recordDecision('clause_conj', 'CONJ', pickedConj.chosen, pickedConj.score, 'yggdrasil-scored', pickedConj.topAlternatives);

    const pronRole = focusProfile?.isAnimate ? 'animate' : 'inanimate';
    const pronCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'PRON',
      roleTag: pronRole,
      exclude: ['who', 'which', 'itself', 'they', 'we'],
      limit: 4,
    });
    const pickedPron = chooseDeterministicallyFromScored(
      pronCands,
      seed,
      'anaphoric_pron',
      focusProfile?.isAnimate ? 'he' : 'it',
    );
    recordDecision('anaphoric_pron', 'PRON', pickedPron.chosen, pickedPron.score, 'grammar-agreement', pickedPron.topAlternatives);

    const advCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'ADV',
      targetSig,
      focusTerm: focusLemma,
      contextTokens,
      polarity: 'affirmative',
      ...(input.register ? { register: input.register } : {}),
      limit: 5,
    });
    const pickedAdv = chooseDeterministicallyFromScored(advCands, seed, 'clause_adv', 'steadily');
    recordDecision('clause_adv', 'ADV', pickedAdv.chosen, pickedAdv.score, 'yggdrasil-scored', pickedAdv.topAlternatives);

    const tripleVerb = textacy?.svoTriples[0]?.verbLemma;
    const verbCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'VERB',
      targetSig,
      focusTerm: focusLemma,
      contextTokens,
      polarity: 'affirmative',
      ...(input.register ? { register: input.register } : {}),
      exclude: ['crouch', 'propel', 'unstack'],
      limit: 6,
    });
    const pickedVerb = chooseDeterministicallyFromScored(verbCands, seed, 'clause_verb', tripleVerb || 'act');
    const inflectedVerb = MODIFIERS.s(pickedVerb.chosen, lexicon);
    recordDecision(
      'clause_verb',
      'VERB',
      pickedVerb.chosen,
      pickedVerb.score,
      pickedVerb.usedFallback ? 'canon-fact' : 'yggdrasil-scored',
      pickedVerb.topAlternatives,
    );

    const spatialPrepCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'ADP',
      targetSig,
      contextTokens,
      roleTag: 'spatial',
      exclude: ['without'],
      limit: 5,
    });
    const pickedSpatialPrep = chooseDeterministicallyFromScored(spatialPrepCands, seed, 'spatial_prep', 'in');
    recordDecision('spatial_prep', 'ADP', pickedSpatialPrep.chosen, pickedSpatialPrep.score, 'yggdrasil-scored', pickedSpatialPrep.topAlternatives);

    const sigCategory = toAsciiLower(getCategoryForSig(targetSig));
    const firstSvoObj = textacy?.svoTriples[0]?.object;
    const hasDistinctObj =
      Boolean(firstSvoObj) && toAsciiLower(firstSvoObj!) !== toAsciiLower(focusDisplay);
    const technicalCtx = isTechnicalSynthesisContext(targetSig, rawFocus, input.promptText, input.register);
    const explicitLorePrompt =
      !technicalCtx &&
      typeof input.targetSig === 'string' &&
      EXPLICIT_LORE_SIGS.has(input.targetSig.trim().toUpperCase());
    const relationTarget = hasDistinctObj
      ? firstSvoObj!
      : technicalCtx
        ? 'its target scope'
        : isLoreOrDefaultNarrativeCategory(sigCategory) && !explicitLorePrompt
          ? 'its target context'
          : `the ${sigCategory} domain`;

    clause1 += `, ${pickedConj.chosen} ${pickedPron.chosen} ${pickedAdv.chosen} ${inflectedVerb} ${pickedSpatialPrep.chosen} ${relationTarget}`;
  }

  if (input.includeContrast) {
    const contrastAdjCands = lexicon.scoreCandidateWordsForSlot({
      pos: 'ADJ',
      targetSig,
      focusTerm: focusLemma,
      contextTokens: [...contextTokens, adjWord].filter(Boolean),
      polarity: 'contrast',
      exclude: ['state_property', adjWord].filter(Boolean),
      limit: 5,
    });
    const contrastPick = chooseDeterministicallyFromScored(contrastAdjCands, seed, 'contrast_adj', '');
    if (
      contrastPick.chosen &&
      toUnitScoreMilli(contrastPick.score) >= SCORED_SENTENCE_THRESHOLDS_MILLI.minContrastAdjMilli
    ) {
      const contrastConjCands = lexicon.scoreCandidateWordsForSlot({
        pos: 'CONJ',
        roleTag: 'contrast',
        limit: 4,
      });
      const pickedContrastConj = chooseDeterministicallyFromScored(contrastConjCands, seed, 'contrast_conj', 'yet');
      recordDecision('contrast_conj', 'CONJ', pickedContrastConj.chosen, pickedContrastConj.score, 'yggdrasil-scored', pickedContrastConj.topAlternatives);
      recordDecision('contrast_adj', 'ADJ', contrastPick.chosen, contrastPick.score, 'yggdrasil-scored', contrastPick.topAlternatives);
      clause1 += `, ${pickedContrastConj.chosen} it is not ${contrastPick.chosen}`;
    }
  }

  clauses.push(`${clause1}.`);
  const affinityEvidence: Array<{ token: string; sig: string; weight: number }> = [];
  for (const a of affinities.slice(0, 3)) {
    for (const c of a.contributors.slice(0, 3)) {
      affinityEvidence.push({ token: c.token, sig: a.sig, weight: c.weight });
    }
  }

  const receiptContainerId = sanitizeCreditKey(input.containerId ?? 'lexicon:bragi', MAX_CREDIT_KEY_CHARS) || 'lexicon:bragi';
  const receiptActorKind: CreditActorKind = input.actorKind ?? 'system';
  const receiptModelTag = sanitizeCreditKey(input.modelOrAuthorTag ?? 'bragi-scored', MAX_CREDIT_KEY_CHARS) || 'bragi-scored';
  const receiptSourceFamilyId = deriveWriteBoundarySourceFamilyId({
    actorKind: receiptActorKind,
    containerId: receiptContainerId,
    modelOrAuthorTag: receiptModelTag,
  });
  const pendingReceipts: LexicalReceiptEntry[] = [];
  let nextPendingReceiptId = 1;
  for (let i = 0; i < slotDecisions.length; i += 1) {
    const d = slotDecisions[i];
    if (d.source !== 'yggdrasil-scored') continue;
    const nodeId = sanitizeCreditKey(d.synsetId ?? d.chosen, MAX_CREDIT_KEY_CHARS);
    if (!nodeId) continue;
    pendingReceipts.push({
      receiptId: nextPendingReceiptId++,
      nodeId,
      containerId: receiptContainerId,
      sourceFamilyId: receiptSourceFamilyId,
      deltaMilli: quantizeToMilliInt(d.score),
      kind: 'weight',
      rolledBack: false,
    });
  }

  return {
    text: clauses.join(' '),
    clauses,
    targetSig,
    posUsed: ALL_NINE_LEXICAL_POS.filter((p) => posUsed.has(p)),
    slotDecisions,
    affinityEvidence,
    skippedTbdIds: lexicon.collectSkippedTbdIds(MAX_BRAGI_SKIPPED_TBD_IDS),
    ...(pendingReceipts.length > 0 ? { pendingReceipts } : {}),
  };
}

export interface MultiSentenceSynthesisInput {
  loreContextText?: string;
  promptText?: string;
  seed?: string | number;
  focalTitle?: string;
  maxSentences?: number;
  tbdQuestions?: readonly string[];
  lexicon?: YggdrasilLexicalGraph;
}

export interface MultiSentenceSynthesisResult {
  text: string;
  sentences: string[];
  detectedEntities: Array<{ name: string; sig: string; category: string }>;
  lexicalProfiles: YggdrasilWordProfile[];
  textacyAnalysis?: SagaProseAnalysis;
  scoredSentence?: ScoredSentenceResult;
  grammarSymbolsUsed: string[];
  skippedTbdIds: string[];
}

/**
 * Combines Yggdrasil word/POS/SIG inheritance, Textacy multi-sentence extraction & coreference,
 * and deterministic Tracery expansion into a multi-sentence grounded summary with zero hallucination.
 */
export function synthesizeMultiSentenceResponse(input: MultiSentenceSynthesisInput): MultiSentenceSynthesisResult {
  const lexicon = input.lexicon ?? getDefaultYggdrasilLexicon();
  const parsed = input.loreContextText ? parseLoreContext(input.loreContextText) : null;
  const textacyAnalysis = input.promptText?.trim()
    ? analyzeProseWithSaga(input.promptText, input.lexicon ? { lexicon: input.lexicon } : undefined)
    : undefined;
  const focalNode = parsed?.document.nodes[0];

  const candidateTerms: string[] = [];
  if (input.focalTitle) candidateTerms.push(input.focalTitle);
  if (focalNode?.label) candidateTerms.push(focalNode.label);
  for (const ent of textacyAnalysis?.entities ?? []) {
    if (!candidateTerms.includes(ent.name)) candidateTerms.push(ent.name);
  }
  for (const kt of textacyAnalysis?.keyterms ?? []) {
    if (!candidateTerms.includes(kt.term)) candidateTerms.push(kt.term);
  }

  const profileMap = new Map<string, YggdrasilWordProfile>();
  for (const term of candidateTerms) {
    const prof = lexicon.lookupWordProfile(term, { contextText: input.promptText }) ??
      (() => {
        const words = term.trim().split(/\s+/);
        const tail = words[words.length - 1] ?? '';
        return tail.length >= 3 ? lexicon.lookupWordProfile(tail, { contextText: input.promptText }) : null;
      })();
    if (prof && !profileMap.has(prof.lemma)) {
      profileMap.set(prof.lemma, prof);
    }
  }

  const lexicalProfiles = Array.from(profileMap.values());
  const detectedEntities = (textacyAnalysis?.entities ?? []).map((e) => ({
    name: e.name,
    sig: e.sig,
    category: e.category,
  }));

  const primaryEnt = textacyAnalysis?.entities[0];
  const primaryProf = lexicalProfiles[0];
  const focusLabel = input.focalTitle ?? primaryEnt?.name ?? focalNode?.label ?? primaryProf?.lemma ?? 'Unknown';
  const focusSig = primaryEnt?.sig ?? (focalNode?.type || undefined) ?? primaryProf?.sig ?? 'CPT';
  const focusCat = primaryEnt?.category ?? getCategoryForSig(focusSig);
  const focusHypernym = primaryProf?.hypernym ?? 'entity';
  const focusGloss = primaryProf?.gloss ?? focalNode?.canonicalFacts?.description ?? `tracked under ${focusCat}`;
  const meronymStr = primaryProf && primaryProf.meronyms.length > 0 ? primaryProf.meronyms.slice(0, 5).join(', ') : '';

  const relationDescriptions: string[] = [];
  for (const e of parsed?.document.edges ?? []) {
    if (relationDescriptions.length >= 3) break;
    relationDescriptions.push(`${e.source} ${e.relation.replace(/_/g, ' ')} ${e.target}`);
  }
  for (const t of textacyAnalysis?.svoTriples ?? []) {
    if (relationDescriptions.length >= 4) break;
    const desc = `${t.subject} ${t.predicate.replace(/_/g, ' ')} ${t.object}`;
    if (!relationDescriptions.includes(desc)) relationDescriptions.push(desc);
  }

  const grammar = buildYggdrasilBragiGrammar({
    focusTerms: lexicalProfiles.map((p) => p.lemma),
    ...(input.lexicon ? { lexicon: input.lexicon } : {}),
  });
  const seed = input.seed ?? 42;
  const sentences: string[] = [];
  const used = new Set<string>();

  const s1 = expandBragiGrammar(grammar, 'idea_identity', seed, {
    focus_term: focusLabel,
    focus_sig: focusSig,
    focus_category: focusCat,
    focus_hypernym: focusHypernym,
    focus_gloss: String(focusGloss),
  }, input.lexicon ? { lexicon: input.lexicon } : undefined);
  sentences.push(s1.text);
  s1.usedSymbols.forEach((sym) => used.add(sym));

  if (meronymStr || relationDescriptions.length > 0) {
    if (meronymStr) {
      const s2 = expandBragiGrammar(grammar, 'idea_parts', `${seed}-parts`, {
        focus_term: focusLabel,
        focus_meronyms: meronymStr,
      }, input.lexicon ? { lexicon: input.lexicon } : undefined);
      sentences.push(s2.text);
      s2.usedSymbols.forEach((sym) => used.add(sym));
    }
    if (relationDescriptions.length > 0) {
      const s3 = expandBragiGrammar(grammar, 'idea_relation', `${seed}-rel`, {
        relation_chain: relationDescriptions.join('; '),
      }, input.lexicon ? { lexicon: input.lexicon } : undefined);
      sentences.push(s3.text);
      s3.usedSymbols.forEach((sym) => used.add(sym));
    }
  }

  const maxS = Math.max(1, input.maxSentences ?? 4);
  const scoredSentence =
    focusLabel && focusLabel !== 'Unknown'
      ? synthesizeScoredSentence({
          focusTerm: focusLabel,
          targetSig: focusSig,
          promptText: input.promptText,
          loreContextText: input.loreContextText,
          seed,
          maxClauses: 2,
          ...(input.lexicon ? { lexicon: input.lexicon } : {}),
        })
      : undefined;

  if (scoredSentence && scoredSentence.text && sentences.length < maxS) {
    sentences.push(scoredSentence.text);
  }

  if ((input.tbdQuestions?.length ?? 0) > 0 && sentences.length < maxS) {
    sentences.push(`Open [TBD] frontier: ${input.tbdQuestions!.slice(0, 2).join('; ')}.`);
  }

  const clipped = sentences.slice(0, maxS);
  return {
    text: clipped.join(' '),
    sentences: clipped,
    detectedEntities,
    lexicalProfiles,
    ...(textacyAnalysis ? { textacyAnalysis } : {}),
    ...(scoredSentence ? { scoredSentence } : {}),
    grammarSymbolsUsed: Array.from(used),
    skippedTbdIds: grammar.skippedTbdIds,
  };
}

export interface SynthesizedClusterThesisInput {
  clusterId: string;
  kind: 'convergent_bridge' | 'dialectical_tension' | 'epistemic_closure';
  focalNodes: ReadonlyArray<{
    id: string;
    title: string;
    sig: string;
    epistemicRole: string;
  }>;
  dominantSig: string;
  secondarySig?: string;
  sharedAnchors: readonly string[];
  tensionTokens: readonly string[];
  proposedThesisTitle: string;
  proposedThesisSig: string;
  proposedThesisSummary: string;
  proposedThesisTags: readonly string[];
  proposedLoreScript: string;
  confidence: number;
}

export interface SynthesizedClusterThesisResult {
  clusterId: string;
  kind: SynthesizedClusterThesisInput['kind'];
  title: string;
  sig: string;
  thesisStatement: string;
  scoredSentence: ScoredSentenceResult;
  tags: string[];
  loreScript: string;
  confidence: number;
  skippedTbdIds: string[];
}

/**
 * Weaves an in-house grounded Thesis statement from a discovered cognitive cluster
 * by combining Yggdrasil 9-POS empirical affinities, antonym contrast polarity,
 * and deterministic SplitMix64 Tracery sentence scoring.
 */
export function synthesizeCognitiveThesisFromCluster(
  cluster: SynthesizedClusterThesisInput,
  options: { seed?: string | number; lexicon?: YggdrasilLexicalGraph } = {},
): SynthesizedClusterThesisResult {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const nodeA = cluster.focalNodes[0]?.title ?? 'Concept A';
  const nodeB = cluster.focalNodes[1]?.title ?? 'Concept B';
  const focusTerm = cluster.sharedAnchors[0] ?? nodeA;
  const promptContext = [
    cluster.proposedThesisSummary,
    nodeA,
    nodeB,
    ...cluster.sharedAnchors,
    ...cluster.tensionTokens,
  ].join(' ');

  const scoredSentence = synthesizeScoredSentence({
    focusTerm,
    targetSig: cluster.dominantSig,
    promptText: promptContext,
    seed: options.seed ?? cluster.clusterId,
    includeInterjection: false,
    includeContrast: cluster.kind === 'dialectical_tension',
    maxClauses: 2,
    ...(options.lexicon ? { lexicon: options.lexicon } : {}),
  });

  const thesisStatement = `${cluster.proposedThesisSummary} ${scoredSentence.text}`.trim();
  const derived = lexicon.deriveSemanticTagsForSynset({
    lemma: cluster.proposedThesisTitle,
    pos: 'NOUN',
    gloss: thesisStatement,
    sig: cluster.proposedThesisSig,
    hypernymId: cluster.sharedAnchors[0] ?? null,
    existingTags: [...cluster.proposedThesisTags, 'emergent-thesis'],
  });

  const updatedLoreScript = cluster.proposedLoreScript.replace(
    /gloss:\s*"(?:[^"\\]|\\.)*"/,
    () => `gloss: ${JSON.stringify(thesisStatement)}`,
  );

  return {
    clusterId: cluster.clusterId,
    kind: cluster.kind,
    title: cluster.proposedThesisTitle,
    sig: cluster.proposedThesisSig,
    thesisStatement,
    scoredSentence,
    tags: derived.tags,
    loreScript: updatedLoreScript,
    confidence: cluster.confidence,
    skippedTbdIds: scoredSentence.skippedTbdIds,
  };
}

// ── Grounded Epistemic Curiosity Question Grammar (Task 3.5) ───────────────────

export interface CuriosityCardRef {
  nuid: string;
  title: string;
  sig?: string;
  tags?: readonly string[];
  sourceDoc?: string;
  sourceDocs?: readonly string[];
  fields?: Readonly<Record<string, unknown>>;
  content?: string;
}

export interface CuriosityLinkRef {
  sourceNuid: string;
  targetNuid: string;
  relationshipType?: string;
  relation?: string;
  axis?: string;
}

export interface CuriosityGapSpec {
  kind: 'missing_sig_field' | 'tbd_field' | 'unlinked_mention' | 'low_confidence' | 'relation_gap';
  fieldKey?: string;
  fieldLabel?: string;
  targetRef?: string;
  fallbackQuestion?: string;
  reason?: string;
}

export type CuriosityConnectionReason = 'direct_link' | 'shared_mention' | 'shared_source_doc' | 'unconnected';

export interface CuriosityConnectivityCheck {
  connected: boolean;
  reason: CuriosityConnectionReason;
  relationVerb: string | null;
  sharedSourceDoc: string | null;
}

export interface SynthesizeCuriosityQuestionInput {
  card: CuriosityCardRef;
  relatedCard?: CuriosityCardRef | null;
  candidateCards?: readonly CuriosityCardRef[];
  links?: readonly CuriosityLinkRef[];
  gap: CuriosityGapSpec;
  condition?: string;
  seed?: string | number;
}

export interface SynthesizeCuriosityQuestionResult {
  grounded: boolean;
  source: 'tracery' | 'catalog_fallback' | 'abstained';
  question: string | null;
  patternId: string | null;
  connectionReason: CuriosityConnectionReason;
  relationVerb: string | null;
  referencedTitles: string[];
  usedSymbols: string[];
}

export const CURIOSITY_QUESTION_GRAMMAR: BragiGrammar = {
  missing_field_linked: [
    'Regarding #field_label#, how does #card_title# relate to #related_title# (#relation_phrase#)#condition_clause#?',
    'What #field_label# explains how #card_title# interacts with #related_title# (#relation_phrase#)#condition_clause#?',
    'Given that #card_title# #relation_phrase# #related_title#, what is the #field_label# of #card_title##condition_clause#?',
  ],
  unlinked_mention_linked: [
    'How does #target_ref# fit between #card_title# and #related_title# (#relation_phrase#)#condition_clause#?',
    'Where #card_title# mentions #target_ref#, how does #target_ref# affect #related_title##condition_clause#?',
  ],
  unlinked_mention_direct: [
    'How does #target_ref# connect to #card_title# and what role does it play#condition_clause#?',
    'In what way does #card_title# depend on #target_ref##condition_clause#?',
  ],
  low_confidence_linked: [
    'Which independent source verifies how #card_title# #relation_phrase# #related_title##condition_clause#?',
    'What corroborating evidence confirms the link between #card_title# and #related_title# (#relation_phrase#)#condition_clause#?',
  ],
  relation_gap_linked: [
    'How does #card_title# affect #related_title# (#relation_phrase#)#condition_clause#?',
    'What mechanism connects #card_title# to #related_title# (#relation_phrase#)#condition_clause#?',
  ],
};

function sanitizeBragiSlot(raw: string, maxLen = 80): string {
  return String(raw ?? '')
    .replace(/[#\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeRelationPhrase(raw?: string): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_ ]+/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || 'connects to';
}

function escapeRegExpChars(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cardMentionsTitle(card: CuriosityCardRef, targetTitle: string): boolean {
  const cleanTitle = String(targetTitle ?? '').trim().toLowerCase();
  if (!cleanTitle) return false;
  const wikiTarget = `[[${cleanTitle}]]`;
  const texts: string[] = [];
  if (typeof card.content === 'string' && card.content.trim()) {
    texts.push(card.content.toLowerCase());
  }
  if (card.fields) {
    for (const key of Object.keys(card.fields)) {
      if (!Object.prototype.hasOwnProperty.call(card.fields, key)) continue;
      const v = card.fields[key];
      if (typeof v === 'string' && v.trim()) {
        texts.push(v.toLowerCase());
      }
    }
  }
  if (texts.length === 0) return false;
  const wordRe = cleanTitle.length >= 4 ? new RegExp(`\\b${escapeRegExpChars(cleanTitle)}\\b`, 'i') : null;
  for (const hay of texts) {
    if (hay.includes(wikiTarget)) return true;
    if (wordRe && wordRe.test(hay)) return true;
  }
  return false;
}

/**
 * Checks whether two cards share an explicit vault connection (direct link, mention-scope reference,
 * or non-generic shared source document) before filling curiosity question slots.
 */
export function checkCuriosityCardConnectivity(
  card: CuriosityCardRef,
  other: CuriosityCardRef,
  links: readonly CuriosityLinkRef[] = [],
): CuriosityConnectivityCheck {
  if (!card || !other || !card.nuid || !other.nuid || card.nuid === other.nuid) {
    return { connected: false, reason: 'unconnected', relationVerb: null, sharedSourceDoc: null };
  }

  for (const link of links) {
    if (!link) continue;
    const isForward = link.sourceNuid === card.nuid && link.targetNuid === other.nuid;
    const isReverse = link.sourceNuid === other.nuid && link.targetNuid === card.nuid;
    if (isForward || isReverse) {
      return {
        connected: true,
        reason: 'direct_link',
        relationVerb: normalizeRelationPhrase(link.relationshipType ?? link.relation),
        sharedSourceDoc: null,
      };
    }
  }

  if (cardMentionsTitle(card, other.title) || cardMentionsTitle(other, card.title)) {
    return {
      connected: true,
      reason: 'shared_mention',
      relationVerb: 'references',
      sharedSourceDoc: null,
    };
  }

  return { connected: false, reason: 'unconnected', relationVerb: null, sharedSourceDoc: null };
}

/**
 * Synthesizes a deterministic Tracery curiosity question filled ONLY with connected or mention-scope
 * cards/targets. Unconnected pairs abstain or return the caller's template catalog fallback question.
 */
export function synthesizeCuriosityQuestion(
  input: SynthesizeCuriosityQuestionInput,
): SynthesizeCuriosityQuestionResult {
  const fallback =
    typeof input.gap?.fallbackQuestion === 'string' && input.gap.fallbackQuestion.trim()
      ? input.gap.fallbackQuestion.trim()
      : null;

  const fallbackResult = (reason: CuriosityConnectionReason = 'unconnected'): SynthesizeCuriosityQuestionResult => ({
    grounded: false,
    source: fallback ? 'catalog_fallback' : 'abstained',
    question: fallback,
    patternId: null,
    connectionReason: reason,
    relationVerb: null,
    referencedTitles: [],
    usedSymbols: [],
  });

  const card = input.card;
  const cardTitle = sanitizeBragiSlot(card?.title ?? '', 72);
  if (!card || !card.nuid || !cardTitle) {
    return fallbackResult('unconnected');
  }

  const links = input.links ?? [];
  const seed = input.seed ?? `${card.nuid}:${input.gap?.fieldKey ?? input.gap?.targetRef ?? input.gap?.kind ?? 'gap'}`;

  let chosenNeighbor: CuriosityCardRef | null = null;
  let chosenCheck: CuriosityConnectivityCheck | null = null;

  if (input.relatedCard) {
    const check = checkCuriosityCardConnectivity(card, input.relatedCard, links);
    if (!check.connected || !sanitizeBragiSlot(input.relatedCard.title ?? '', 72)) {
      return fallbackResult('unconnected');
    }
    chosenNeighbor = input.relatedCard;
    chosenCheck = check;
  } else if (Array.isArray(input.candidateCards) && input.candidateCards.length > 0) {
    const matches: Array<{ cand: CuriosityCardRef; check: CuriosityConnectivityCheck; priority: number }> = [];
    const directNeighbors = new Map<string, CuriosityLinkRef>();
    for (const l of links) {
      if (l.sourceNuid === card.nuid && !directNeighbors.has(l.targetNuid)) {
        directNeighbors.set(l.targetNuid, l);
      } else if (l.targetNuid === card.nuid && !directNeighbors.has(l.sourceNuid)) {
        directNeighbors.set(l.sourceNuid, l);
      }
    }
    const candByNuid = new Map<string, CuriosityCardRef>();
    for (const cand of input.candidateCards) {
      if (cand && cand.nuid && cand.nuid !== card.nuid) candByNuid.set(cand.nuid, cand);
    }
    for (const [nuid, link] of directNeighbors.entries()) {
      const cand = candByNuid.get(nuid);
      if (!cand || !sanitizeBragiSlot(cand.title ?? '', 72)) continue;
      matches.push({
        cand,
        check: {
          connected: true,
          reason: 'direct_link',
          relationVerb: normalizeRelationPhrase(link.relationshipType),
          sharedSourceDoc: null,
        },
        priority: 3,
      });
    }
    if (matches.length === 0) {
      for (const cand of input.candidateCards) {
        if (!cand || cand.nuid === card.nuid) continue;
        if (!sanitizeBragiSlot(cand.title ?? '', 72)) continue;
        if (cardMentionsTitle(card, cand.title) || cardMentionsTitle(cand, card.title)) {
          matches.push({
            cand,
            check: {
              connected: true,
              reason: 'shared_mention',
              relationVerb: 'references',
              sharedSourceDoc: null,
            },
            priority: 2,
          });
        }
      }
    }
    if (matches.length > 0) {
      matches.sort((a, b) => b.priority - a.priority || compareCodeUnit(a.cand.nuid, b.cand.nuid));
      const topPriority = matches[0].priority;
      const topMatches = matches.filter((m) => m.priority === topPriority);
      const stream = openStream(String(seed), 'curiosity-neighbor', card.nuid);
      const picked = topMatches[stream.int(topMatches.length)] ?? topMatches[0];
      chosenNeighbor = picked.cand;
      chosenCheck = picked.check;
    }
  }

  const rawCond = sanitizeBragiSlot(input.condition ?? '', 72);
  const conditionClause = rawCond
    ? ` when ${rawCond.replace(/^(?:when|under|during|given)\s+/i, '').trim()}`
    : '';
  const fieldLabel = sanitizeBragiSlot(input.gap?.fieldLabel || input.gap?.fieldKey || 'mechanism', 48) || 'mechanism';
  const targetRef = sanitizeBragiSlot(input.gap?.targetRef || '', 72);

  if (chosenNeighbor && chosenCheck) {
    const relatedTitle = sanitizeBragiSlot(chosenNeighbor.title, 72);
    const relationPhrase = sanitizeBragiSlot(chosenCheck.relationVerb || 'connects to', 40) || 'connects to';
    const gapKind = input.gap?.kind ?? 'missing_sig_field';
    const ruleKey =
      gapKind === 'unlinked_mention' && targetRef
        ? 'unlinked_mention_linked'
        : gapKind === 'low_confidence'
          ? 'low_confidence_linked'
          : gapKind === 'relation_gap'
            ? 'relation_gap_linked'
            : 'missing_field_linked';

    const expanded = expandBragiGrammar(CURIOSITY_QUESTION_GRAMMAR, ruleKey, seed, {
      card_title: cardTitle,
      related_title: relatedTitle,
      target_ref: targetRef || relatedTitle,
      field_label: fieldLabel,
      relation_phrase: relationPhrase,
      condition_clause: conditionClause,
    });

    const refs = [cardTitle, relatedTitle];
    if (gapKind === 'unlinked_mention' && targetRef && !refs.includes(targetRef)) {
      refs.push(targetRef);
    }

    return {
      grounded: true,
      source: 'tracery',
      question: expanded.text,
      patternId: ruleKey,
      connectionReason: chosenCheck.reason,
      relationVerb: chosenCheck.relationVerb,
      referencedTitles: refs,
      usedSymbols: expanded.usedSymbols,
    };
  }

  if (input.gap?.kind === 'unlinked_mention' && targetRef && cardMentionsTitle(card, targetRef)) {
    const expanded = expandBragiGrammar(CURIOSITY_QUESTION_GRAMMAR, 'unlinked_mention_direct', seed, {
      card_title: cardTitle,
      target_ref: targetRef,
      condition_clause: conditionClause,
    });
    return {
      grounded: true,
      source: 'tracery',
      question: expanded.text,
      patternId: 'unlinked_mention_direct',
      connectionReason: 'shared_mention',
      relationVerb: 'mentions',
      referencedTitles: [cardTitle, targetRef],
      usedSymbols: expanded.usedSymbols,
    };
  }

  return fallbackResult('unconnected');
}

// ── EvidencePacket Realization (Voice / Mouth) ──────────────────────────────

export type RealizeEvidenceRegister = 'analytical' | 'concise' | 'audit' | 'exploratory';

export interface RealizeEvidencePacketOptions {
  register?: RealizeEvidenceRegister;
  seed?: string | number;
  maxFacts?: number;
  maxSpans?: number;
  maxHypotheses?: number;
}

export interface RealizedEvidenceResult {
  text: string;
  register: RealizeEvidenceRegister;
  abstained: boolean;
  citedFactIds: string[];
  citedSpanIds: string[];
  tbdGaps: string[];
  packetHash: string;
  usedSymbols: string[];
}

export const EVIDENCE_REALIZATION_GRAMMAR: BragiGrammar = {
  analytical: [
    'Grounded evidence (#packet_hash#): #facts_clause##spans_clause##hypotheses_clause##gaps_clause#',
  ],
  concise: [
    '#facts_clause##spans_clause##gaps_clause#',
  ],
  audit: [
    'Verification audit (#packet_hash#): #facts_clause##spans_clause##gaps_clause# [stress=#stress_milli#m]',
  ],
  exploratory: [
    'Working synthesis (#packet_hash#): #facts_clause##spans_clause##hypotheses_clause##gaps_clause#',
  ],
};

/** Deterministically selects a domain-neutral realization register from RSP modulation telemetry. */
export function selectRegisterFromRspModulation(packet: EvidencePacket): RealizeEvidenceRegister {
  const rsp = packet.rspModulation;
  const sensory = packet.sensoryTelemetry;
  if (
    rsp?.shouldTriggerVerificationAudit ||
    sensory?.shouldTriggerTbdVerification ||
    (rsp?.equilibriumStressMilli ?? 0) >= 650
  ) {
    return 'audit';
  }
  if (rsp?.shouldSuppressLowPriorityTbd || (rsp?.directorTensionMilli ?? 0) >= 600) {
    return 'concise';
  }
  if ((rsp?.mctsExplorationMilli ?? 0) >= 600 || packet.hypotheses.length > 0) {
    return 'exploratory';
  }
  return 'analytical';
}

/**
 * Realizes a Heimdall-filtered `EvidencePacket` into grounded domain-neutral prose citing exact
 * `[F1]` facts and `[S:...]` spans while preserving explicit `[TBD]` gaps verbatim.
 */
export function realizeEvidencePacket(
  packet: EvidencePacket,
  options: RealizeEvidencePacketOptions = {},
): RealizedEvidenceResult {
  const register = options.register ?? selectRegisterFromRspModulation(packet);
  const maxFacts = Math.max(1, Math.min(20, Math.trunc(options.maxFacts ?? 6)));
  const maxSpans = Math.max(1, Math.min(20, Math.trunc(options.maxSpans ?? 6)));
  const maxHypotheses = Math.max(0, Math.min(10, Math.trunc(options.maxHypotheses ?? 3)));

  const tbdGapSet = new Set<string>();
  for (const g of packet.gaps) {
    const clean = String(g ?? '').trim();
    if (clean) tbdGapSet.add(clean.includes('[TBD]') ? clean : `[TBD] ${clean}`);
  }
  for (const f of packet.facts) {
    if (f.line.includes('[TBD')) {
      tbdGapSet.add(`[TBD] unresolved fact in [${f.id}]`);
    }
  }
  for (const s of packet.spans) {
    if (s.text.includes('[TBD')) {
      const normalizedId = s.id.startsWith('S:') ? s.id : `S:${s.id}`;
      tbdGapSet.add(`[TBD] unresolved marker in [${normalizedId}]`);
    }
  }
  const tbdGaps = Array.from(tbdGapSet);

  if (packet.facts.length === 0 && packet.spans.length === 0) {
    const gapText = tbdGaps.length > 0 ? ` Gaps: ${tbdGaps.join('; ')}.` : '';
    return {
      text: `Insufficient grounded evidence in canon. [TBD]${gapText}`,
      register,
      abstained: true,
      citedFactIds: [],
      citedSpanIds: [],
      tbdGaps: tbdGaps.length > 0 ? tbdGaps : ['[TBD] No grounded facts or spans available'],
      packetHash: packet.packetHash,
      usedSymbols: ['abstain'],
    };
  }

  const cleanLiteralText = (raw: string, maxLen: number): string =>
    String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);

  const chosenFacts = packet.facts.slice(0, maxFacts);
  const chosenSpans = packet.spans.slice(0, maxSpans);
  const chosenHyps = maxHypotheses > 0 ? packet.hypotheses.slice(0, maxHypotheses) : [];

  const citedFactIds: string[] = [];
  const citedSpanIdSet = new Set<string>();
  const factParts: string[] = [];
  for (const f of chosenFacts) {
    const factRef = f.id.startsWith('F') ? `[${f.id}]` : `[F:${f.id}]`;
    citedFactIds.push(f.id);
    let spanRef = '';
    if (f.sourceSpanId) {
      const normalizedSpanId = f.sourceSpanId.startsWith('S:') ? f.sourceSpanId : `S:${f.sourceSpanId}`;
      spanRef = ` [${normalizedSpanId}]`;
      citedSpanIdSet.add(f.sourceSpanId);
    }
    let factBody = cleanLiteralText(f.line, 180);
    if (factBody.startsWith(`${f.id} `)) {
      factBody = factBody.slice(f.id.length + 1).trimStart();
    } else if (factBody.startsWith(`${factRef} `)) {
      factBody = factBody.slice(factRef.length + 1).trimStart();
    }
    factParts.push(`${factRef}${spanRef} ${factBody}`);
  }

  const spanParts: string[] = [];
  for (const s of chosenSpans) {
    const spanTag = s.id.startsWith('S:') ? `[${s.id}]` : `[S:${s.id}]`;
    citedSpanIdSet.add(s.id);
    const snippet = cleanLiteralText(s.text, 160);
    spanParts.push(`${spanTag} "${snippet}"`);
  }

  const hypParts = chosenHyps.map((h) => `[${h.id}] ${cleanLiteralText(h.line, 140)}`);

  const factsClause = factParts.length > 0 ? `${factParts.join('; ')}. ` : '';
  const spansClause = spanParts.length > 0 ? `Sources: ${spanParts.join('; ')}. ` : '';
  const hypothesesClause = hypParts.length > 0 ? `Hypotheses: ${hypParts.join('; ')}. ` : '';
  const gapsClause = tbdGaps.length > 0 ? `Open gaps: ${tbdGaps.join('; ')}.` : '';

  // Substitute grounded literal clauses AFTER Tracery expansion so [S:...], [F1], [TBD],
  // and untrusted prose never get interpreted as Tracery [var:val] actions or #rule# calls.
  const expanded = expandBragiGrammar(
    EVIDENCE_REALIZATION_GRAMMAR,
    register,
    options.seed ?? packet.packetHash,
    {
      packet_hash: packet.packetHash,
      facts_clause: '__ODIN_FACTS_SLOT__',
      spans_clause: '__ODIN_SPANS_SLOT__',
      hypotheses_clause: '__ODIN_HYPS_SLOT__',
      gaps_clause: '__ODIN_GAPS_SLOT__',
      stress_milli: String(packet.rspModulation?.equilibriumStressMilli ?? 0),
    },
  );
  const text = expanded.text
    .replace('__ODIN_FACTS_SLOT__', factsClause)
    .replace('__ODIN_SPANS_SLOT__', spansClause)
    .replace('__ODIN_HYPS_SLOT__', hypothesesClause)
    .replace('__ODIN_GAPS_SLOT__', gapsClause)
    .replace(/\s+/g, ' ')
    .trim();

  return {
    text,
    register,
    abstained: false,
    citedFactIds,
    citedSpanIds: Array.from(citedSpanIdSet),
    tbdGaps,
    packetHash: packet.packetHash,
    usedSymbols: expanded.usedSymbols,
  };
}
