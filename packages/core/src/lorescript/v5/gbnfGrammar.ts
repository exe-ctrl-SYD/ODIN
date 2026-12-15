// @target: /packages/core/src/lorescript/v5/gbnfGrammar.ts [new file] | @lang: typescript | @theory: Formal Grammars & Constrained Decoding
// @intent: Provide GBNF grammars (llama.cpp compatible) for LoreScript v5 blocks and enum-constrained Odin OpCall JSON so small local LMs emit valid syntax.

import { ODIN_OP_CATALOGUE } from '../../knowledge/opCatalogue';

/**
 * GBNF grammar constraining local SLM output to valid LoreScript v5 statements
 * (frontmatter, variables, directional links, @QUERY, @FSM, and comments).
 */
export const LORESCRIPT_V5_GBNF_GRAMMAR = [
  'root ::= header? line+',
  'header ::= "---" nl frontmatter-line+ "---" nl',
  'frontmatter-line ::= key ":" ws value nl',
  'line ::= comment | var-assign | link-stmt | query-stmt | nl',
  'comment ::= "//" [^\\n]* nl',
  'var-assign ::= "$" ident ws "=" ws "[" number "]" nl',
  'link-stmt ::= "[[" entity "]]" arrow rel arrow "[[" entity "]]" nl',
  'query-stmt ::= "@QUERY:" ("parents"|"children"|"bfs"|"path"|"lid"|"open") "(" string ("," ws number)? ")" nl',
  'arrow ::= ">>" | "<<"',
  'rel ::= [a-z][a-z0-9_]*',
  'entity ::= [^\\]\\n]+',
  'ident ::= [A-Za-z_][A-Za-z0-9_]*',
  'key ::= [a-z_][a-z0-9_]*',
  'value ::= string | number | ident',
  'string ::= "\\x22" [^\\x22\\n]* "\\x22"',
  'number ::= "-"? [0-9]+',
  'ws ::= [ \\t]*',
  'nl ::= "\\n"',
].join('\n');

/**
 * Generates a GBNF grammar constraining JSON output to `{ "ops": [ { "op": <enum>, "entity": <candidateId?>, ... } ] }`.
 */
export function buildOpCallGbnfGrammar(candidateIds: readonly string[] = []): string {
  const opChoices = ODIN_OP_CATALOGUE.map((op) => `("\\x22" "${op}" "\\x22")`).join(' | ');
  const safeCandidates = candidateIds
    .map((id) => id.replace(/[\x22\\\n\r]/g, '').trim())
    .filter(Boolean)
    .slice(0, 64);
  const entityRule =
    safeCandidates.length > 0
      ? safeCandidates.map((id) => `("\\x22" "${id}" "\\x22")`).join(' | ')
      : 'string';

  return [
    'root ::= "{" ws "\\x22ops\\x22" ws ":" ws "[" ws op-call (ws "," ws op-call)* ws "]" ws "}"',
    'op-call ::= "{" ws "\\x22op\\x22" ws ":" ws op-name (ws "," ws "\\x22entity\\x22" ws ":" ws entity-id)? (ws "," ws "\\x22targetEntity\\x22" ws ":" ws entity-id)? (ws "," ws "\\x22field\\x22" ws ":" ws string)? (ws "," ws "\\x22depth\\x22" ws ":" ws number)? ws "}"',
    `op-name ::= ${opChoices}`,
    `entity-id ::= ${entityRule}`,
    'string ::= "\\x22" [^\\x22\\n]* "\\x22"',
    'number ::= [0-9]+',
    'ws ::= [ \\t\\n\\r]*',
  ].join('\n');
}

export interface GbnfValidationResult {
  readonly valid: boolean;
  readonly grammarHash: string;
  readonly lineCount: number;
  readonly statementCount: number;
  readonly errors: readonly string[];
}

const V5_HEADER_KV_RE = /^[A-Za-z_][A-Za-z0-9_-]*:[ \t]*[^\n]*$/;
const V5_VAR_ASSIGN_RE = /^\$[A-Za-z_][A-Za-z0-9_]*[ \t]*=[ \t]*\[[0-9]+\]$/;
const V5_LINK_STMT_RE =
  /^\[\[[^\]\n]+\]\](?:>>[A-Za-z_][A-Za-z0-9_-]*>>|<<[A-Za-z_][A-Za-z0-9_-]*<<|<<[A-Za-z_][A-Za-z0-9_-]*>>)\[\[[^\]\n]+\]\]$/;
const V5_QUERY_STMT_RE =
  /^@QUERY:(?:parents|children|bfs|path|lid|open)\(\x22[^\x22\n]*\x22(?:,[ \t]*[0-9]+)?\)$/;

export function computeGbnfGrammarHash(grammar: string = LORESCRIPT_V5_GBNF_GRAMMAR): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < grammar.length; i += 1) {
    const code = grammar.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `gbnf-v5-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function validateLoreScriptV5AgainstGbnf(source: string): GbnfValidationResult {
  const grammarHash = computeGbnfGrammarHash();
  const normalized = source.replace(/\r\n/g, '\n');
  const errors: string[] = [];
  let statementCount = 0;
  let lineCount = 0;
  let inHeader = false;
  let headerClosed = false;
  let sawAnyLine = false;

  let start = 0;
  while (start <= normalized.length) {
    const nlIdx = normalized.indexOf('\n', start);
    const lineEnd = nlIdx === -1 ? normalized.length : nlIdx;
    const rawLine = normalized.slice(start, lineEnd);
    const trimmed = rawLine.trim();
    lineCount += 1;

    if (!sawAnyLine && !inHeader && !headerClosed && trimmed === '---') {
      inHeader = true;
      sawAnyLine = true;
    } else if (inHeader) {
      if (trimmed === '---') {
        inHeader = false;
        headerClosed = true;
      } else if (!V5_HEADER_KV_RE.test(trimmed)) {
        errors.push(`line ${lineCount}: invalid v5 header line`);
      }
    } else if (trimmed.length === 0 || trimmed.startsWith('//')) {
      sawAnyLine = true;
    } else {
      sawAnyLine = true;
      if (
        V5_VAR_ASSIGN_RE.test(trimmed) ||
        V5_LINK_STMT_RE.test(trimmed) ||
        V5_QUERY_STMT_RE.test(trimmed)
      ) {
        statementCount += 1;
      } else {
        errors.push(`line ${lineCount}: statement violates LORESCRIPT_V5_GBNF_GRAMMAR`);
      }
    }

    if (nlIdx === -1) break;
    start = nlIdx + 1;
  }

  if (inHeader) {
    errors.push('unterminated v5 frontmatter header');
  }
  if (statementCount === 0 && errors.length === 0) {
    errors.push('v5 program has zero executable statements');
  }

  return {
    valid: errors.length === 0,
    grammarHash,
    lineCount,
    statementCount,
    errors,
  };
}
