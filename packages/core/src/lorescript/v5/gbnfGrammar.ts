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
