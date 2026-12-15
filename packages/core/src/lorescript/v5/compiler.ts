// @target: /packages/core/src/lorescript/v5/compiler.ts [new file] | @lang: typescript | @theory: Compiler Theory & Neuro-Symbolic Integration
// @intent: Canonical LoreScript v5.0 ("Odin Native") unified compiler entrypoint assembling math DAGs, conformance AST, typed directional edges, cognitive blocks, @CONCEPT, @FORK, and @QUERY directives.

import { formatConceptId } from '../../cards/nuid';
import { classifyEdgeVerbToAxis } from '../../cognition/cognitiveNode';
import {
  compileUnifiedLoreScriptBundle,
  type UnifiedLoreScriptBundle,
} from '../../cognition/loreScriptCompiler';
import {
  parseAllLoreScriptQueryDirectives,
  parseCognitiveLidQueryDirective,
  type CognitiveLidQuery,
  type LoreGraphQuery,
} from '../../knowledge/huginn/graphWalkEngine';
import type { ContainmentAxis, EdgeDirection } from '../../persistence/store';
import {
  compileLoreScriptGoapActionsWithDiagnostics,
  type ActionValidationDiagnostic,
} from '../../sim/abilityCompiler';
import {
  evaluateRuleset,
  inspectLoreScriptVersion,
  unknownLoreScriptVersionError,
  type LoreScriptVersionMode,
  type RulesetEvaluation,
} from '../loreScriptRuleset';
import { parseLoreScript, type LoreToken } from '../parseLoreScript';
import {
  analyzeLoreScriptDocument,
  type AnalyzeLoreScriptOptions,
  type LoreScriptAnalysisResult,
} from '../v4/conformance';
import { detectPromiseBookTampering } from './promises';

export interface CompiledConceptBlock {
  readonly id: string;
  readonly conceptId: string;
  readonly lemma: string;
  readonly pos: 'NOUN' | 'VERB' | 'ADJ' | 'ADV';
  readonly sig?: string;
  readonly hypernym: string;
  readonly gloss: string;
  readonly meronyms: readonly string[];
  readonly synonyms: readonly string[];
  readonly tags: readonly string[];
}

export interface CompiledValkyrieForkSpec {
  readonly forkId: string;
  readonly focal: string;
  readonly scope?: string;
  readonly goal: string;
  readonly maxRounds: number;
  readonly forbiddenFields: readonly string[];
  readonly valkyries: readonly string[];
  readonly autoMerge: boolean;
}

export interface UnifiedLoreEdge {
  readonly source: string;
  readonly relation: string;
  readonly target: string;
  readonly direction: EdgeDirection;
  readonly axis: ContainmentAxis;
}

export type UnifiedLoreQueryDirective =
  | { kind: 'graph'; query: LoreGraphQuery; raw: string }
  | { kind: 'lid'; directive: CognitiveLidQuery; raw: string }
  | { kind: 'recall'; queryText: string; topK: number; raw: string };

export interface LoreScriptProgram {
  readonly version: LoreScriptVersionMode;
  readonly tokens: LoreToken[];
  readonly ruleset: RulesetEvaluation;
  readonly conformance: LoreScriptAnalysisResult;
  readonly bundle: UnifiedLoreScriptBundle;
  readonly edges: UnifiedLoreEdge[];
  readonly concepts: CompiledConceptBlock[];
  readonly forks: CompiledValkyrieForkSpec[];
  readonly queries: UnifiedLoreQueryDirective[];
  readonly actionDiagnostics: ActionValidationDiagnostic[];
  readonly legacyVttTokensDetected: number;
  readonly promiseTamperReasons: readonly string[];
  readonly ok: boolean;
}

function scanNamedBlocks(
  source: string,
  targetKind: 'CONCEPT' | 'FORK',
): Array<{ id: string; headerTail: string; body: string }> {
  const blocks: Array<{ id: string; headerTail: string; body: string }> = [];
  const headerRe = new RegExp(`@${targetKind}(?:\\s*:\\s*([A-Za-z0-9_.:-]+))?([^\\{\\n]*)\\{`, 'g');
  let m: RegExpExecArray | null;
  while ((m = headerRe.exec(source)) !== null) {
    const id = (m[1] ?? '').trim() || `${targetKind.toLowerCase()}_${blocks.length + 1}`;
    const headerTail = (m[2] ?? '').trim();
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
    if (closeBraceIdx === -1) continue;
    blocks.push({
      id,
      headerTail,
      body: source.slice(openBraceIdx + 1, closeBraceIdx),
    });
    headerRe.lastIndex = closeBraceIdx + 1;
  }
  return blocks;
}

function splitTopLevelBody(body: string): string[] {
  const entries: string[] = [];
  let buf = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '\r') continue;
    if ((ch === '\x22' || ch === '\x27') && body[i - 1] !== '\\') {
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

function unquoteScalar(raw: string): string {
  const t = raw.trim();
  if (t.length >= 2 && ((t.startsWith('\x22') && t.endsWith('\x22')) || (t.startsWith('\x27') && t.endsWith('\x27')))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function parseListValue(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '').trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((s) => unquoteScalar(s).replace(/^#/, '').trim())
    .filter(Boolean);
}

function parseKvEntries(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of splitTopLevelBody(body)) {
    const idx = entry.indexOf(':');
    if (idx <= 0) continue;
    const key = entry.slice(0, idx).trim().toLowerCase().replace(/[\s-]+/g, '_');
    const val = entry.slice(idx + 1).trim();
    map.set(key, val);
  }
  return map;
}

function normalizeAxis(rawAxis: string | undefined, relType: string): ContainmentAxis {
  const clean = (rawAxis ?? '').trim().toLowerCase();
  if (clean === 'spatial') return 'spatial';
  if (clean === 'taxonomic' || clean === 'taxonomy') return 'taxonomic';
  if (clean === 'compositional' || clean === 'composition' || clean === 'meronym') return 'compositional';
  if (clean === 'scope' || clean === 'containment') return 'scope';
  if (clean === 'causal') return 'causal';
  if (clean === 'associative' || clean === 'semantic' || clean === 'epistemic' || clean === 'temporal') {
    return 'associative';
  }
  return classifyEdgeVerbToAxis(relType);
}

/** Compiles `@CONCEPT:<lemma> { ... }` blocks into Yggdrasil assimilation specs with `CONCEPT:<lemma>.01` IDs. */
export function compileLoreScriptConcepts(source: string): CompiledConceptBlock[] {
  const blocks = scanNamedBlocks(source, 'CONCEPT');
  const out: CompiledConceptBlock[] = [];
  for (const blk of blocks) {
    const kv = parseKvEntries(blk.body);
    const lemma = unquoteScalar(kv.get('lemma') ?? kv.get('word') ?? blk.id).toLowerCase();
    const posRaw = unquoteScalar(kv.get('pos') ?? 'NOUN').toUpperCase();
    const pos: CompiledConceptBlock['pos'] =
      posRaw === 'VERB' || posRaw === 'ADJ' || posRaw === 'ADV' ? posRaw : 'NOUN';
    const rawSig = kv.has('sig') ? unquoteScalar(kv.get('sig')!).toUpperCase() : '';
    const senseNum = Number.parseInt(unquoteScalar(kv.get('sense') ?? '1'), 10);
    const conceptId = formatConceptId(lemma, Number.isFinite(senseNum) && senseNum > 0 ? senseNum : 1);
    const hypernym = unquoteScalar(kv.get('hypernym') ?? kv.get('parent') ?? 'entity').toLowerCase();
    const gloss = unquoteScalar(kv.get('gloss') ?? kv.get('definition') ?? `Concept "${lemma}" (${hypernym}).`);
    const meronyms = kv.has('meronyms') ? parseListValue(kv.get('meronyms')!) : parseListValue(kv.get('parts') ?? '');
    const synonyms = parseListValue(kv.get('synonyms') ?? '');
    const tags = parseListValue(kv.get('tags') ?? '');
    out.push({
      id: blk.id,
      conceptId,
      lemma,
      pos,
      ...(rawSig ? { sig: rawSig } : {}),
      hypernym,
      gloss,
      meronyms,
      synonyms,
      tags,
    });
  }
  return out;
}

/** Compiles `@FORK:<id> { ... }` blocks into declarative Valkyrie Goal-Bound Fork specs. */
export function compileLoreScriptForks(source: string): CompiledValkyrieForkSpec[] {
  const blocks = scanNamedBlocks(source, 'FORK');
  const out: CompiledValkyrieForkSpec[] = [];
  for (const blk of blocks) {
    const kv = parseKvEntries(blk.body);
    const titleMatch = /\x22([^\x22]+)\x22/.exec(blk.headerTail);
    const focal = unquoteScalar(kv.get('focal') ?? kv.get('target') ?? 'SCOPE-ROOT');
    const scopeRaw = kv.get('scope') ?? kv.get('scope_root');
    const scope = scopeRaw ? unquoteScalar(scopeRaw) : undefined;
    const goal = unquoteScalar(kv.get('goal') ?? titleMatch?.[1] ?? `Resolve goal for ${focal}`);
    const roundsRaw = Number.parseInt(unquoteScalar(kv.get('max_rounds') ?? kv.get('rounds') ?? '3'), 10);
    const maxRounds = Number.isFinite(roundsRaw) ? Math.max(1, Math.min(8, roundsRaw)) : 3;
    const forbiddenFields = parseListValue(kv.get('forbidden') ?? kv.get('forbidden_fields') ?? '');
    const valkyries = parseListValue(kv.get('valkyries') ?? '[skuld, sigrun, eir]');
    const autoMergeRaw = unquoteScalar(kv.get('auto_merge') ?? 'false').toLowerCase();
    const autoMerge = autoMergeRaw === 'true' || autoMergeRaw === '1' || autoMergeRaw === 'yes';
    out.push({
      forkId: blk.id,
      focal,
      ...(scope ? { scope } : {}),
      goal,
      maxRounds,
      forbiddenFields,
      valkyries: valkyries.length > 0 ? valkyries : ['skuld', 'sigrun', 'eir'],
      autoMerge,
    });
  }
  return out;
}

/** Parses `@QUERY:recall(query: "...", topK: 5)` directives for LocalSemanticIndex vector recall. */
export function parseRecallQueryDirectives(
  source: string,
): Array<{ kind: 'recall'; queryText: string; topK: number; raw: string }> {
  const out: Array<{ kind: 'recall'; queryText: string; topK: number; raw: string }> = [];
  const callRe = /@QUERY\s*:\s*recall\s*\(([^)]*)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = callRe.exec(source)) !== null) {
    const args = m[1].trim();
    const qMatch = /(?:query|q)\s*[:=]\s*(\x22[^\x22]*\x22|\x27[^\x27]*\x27|[^,]+)/i.exec(args);
    const kMatch = /(?:top_?k|limit|k)\s*[:=]\s*(\d+)/i.exec(args);
    const queryText = qMatch ? unquoteScalar(qMatch[1]) : unquoteScalar(args);
    const topK = kMatch ? Math.max(1, Math.min(25, Number.parseInt(kMatch[1], 10))) : 5;
    if (queryText) {
      out.push({ kind: 'recall', queryText, topK, raw: m[0] });
    }
  }
  const inlineRe = /@QUERY\s*:\s*recall\s+(\x22[^\x22]+\x22|\x27[^\x27]+\x27|[^\r\n]+)/gi;
  while ((m = inlineRe.exec(source)) !== null) {
    const queryText = unquoteScalar(m[1]);
    if (queryText && !out.some((o) => o.raw === m![0])) {
      out.push({ kind: 'recall', queryText, topK: 5, raw: m[0] });
    }
  }
  return out;
}

export function serializeConceptToLoreScript(concept: CompiledConceptBlock): string {
  const lines = [
    `@CONCEPT:${concept.lemma} {`,
    `  concept_id: ${concept.conceptId}`,
    `  pos: ${concept.pos.toLowerCase()}`,
    `  hypernym: ${concept.hypernym}`,
    `  gloss: ${JSON.stringify(concept.gloss)}`,
  ];
  if (concept.meronyms.length > 0) {
    lines.push(`  meronyms: [${concept.meronyms.join(', ')}]`);
  }
  if (concept.synonyms.length > 0) {
    lines.push(`  synonyms: [${concept.synonyms.join(', ')}]`);
  }
  lines.push('}');
  lines.push(`[[${concept.lemma}]] >>taxonomic:is_a>> [[${concept.hypernym}]]`);
  for (const part of concept.meronyms) {
    lines.push(`[[${concept.lemma}]] >>compositional:has_part>> [[${part}]]`);
  }
  return lines.join('\n');
}

export function serializeForkSpecToLoreScript(fork: CompiledValkyrieForkSpec): string {
  const lines = [
    `@FORK:${fork.forkId} ${JSON.stringify(fork.goal)} {`,
    `  focal: ${JSON.stringify(fork.focal)}`,
    ...(fork.scope ? [`  scope: ${JSON.stringify(fork.scope)}`] : []),
    `  goal: ${JSON.stringify(fork.goal)}`,
    `  max_rounds: ${fork.maxRounds}`,
    ...(fork.forbiddenFields.length > 0 ? [`  forbidden: [${fork.forbiddenFields.join(', ')}]`] : []),
    `  valkyries: [${fork.valkyries.join(', ')}]`,
    `  auto_merge: ${fork.autoMerge}`,
    '}',
  ];
  return lines.join('\n');
}

/**
 * Single canonical LoreScript compiler entrypoint unifying math DAGs, conformance AST,
 * typed directional edges, cognitive blocks, `@CONCEPT`, `@FORK`, and `@QUERY` directives.
 */
export function compileLoreScriptProgram(
  source: string,
  options: AnalyzeLoreScriptOptions = {},
): LoreScriptProgram {
  const inspected = inspectLoreScriptVersion(source);
  const version = inspected.version;
  const tokens = parseLoreScript(source);
  const ruleset = evaluateRuleset(tokens, { versionMode: version });
  if (inspected.unknownVersion) {
    ruleset.errors.push(unknownLoreScriptVersionError(inspected.unknownVersion));
  }
  const conformance = analyzeLoreScriptDocument(source, options);
  const bundle = compileUnifiedLoreScriptBundle(source);
  const { diagnostics: actionDiagnostics } = compileLoreScriptGoapActionsWithDiagnostics(source);
  const concepts = compileLoreScriptConcepts(source);
  const forks = compileLoreScriptForks(source);

  const edges: UnifiedLoreEdge[] = [];
  for (const tok of tokens) {
    if (tok.kind === 'relationship') {
      edges.push({
        source: tok.source,
        relation: tok.relType,
        target: tok.target,
        direction: tok.direction,
        axis: normalizeAxis(tok.axis, tok.relType),
      });
    }
  }

  const queries: UnifiedLoreQueryDirective[] = [];
  for (const gq of parseAllLoreScriptQueryDirectives(source)) {
    queries.push({ kind: 'graph', query: gq, raw: gq.rawLoreScript });
  }
  const normalizedLines = source.replace(/\r\n/g, '\n').split('\n');
  for (const line of normalizedLines) {
    if (line.includes('@QUERY:')) {
      const lidQ = parseCognitiveLidQueryDirective(line);
      if (lidQ) {
        queries.push({ kind: 'lid', directive: lidQ, raw: lidQ.rawLoreScript });
      }
    }
  }
  for (const rq of parseRecallQueryDirectives(source)) {
    queries.push(rq);
  }

  let legacyVttTokensDetected = 0;
  for (const tok of tokens) {
    if (tok.kind === 'roll_table' || tok.kind === 'spatial_spawn') {
      legacyVttTokensDetected += 1;
    }
  }
  for (const node of conformance.ast) {
    if (node.kind === 'dc' || node.kind === 'save' || node.kind === 'dice') {
      legacyVttTokensDetected += 1;
    }
  }

  const tamper = detectPromiseBookTampering(source);
  const hasActionErrors = actionDiagnostics.some((d) => d.severity === 'error');
  const hasConformanceErrors =
    conformance.diagnostics.some((d) => d.severity === 'error') ||
    conformance.integrityErrors.length > 0;
  const ok =
    !conformance.failedInStrict &&
    !hasConformanceErrors &&
    ruleset.errors.length === 0 &&
    conformance.quarantinedBlocks.length === 0 &&
    !hasActionErrors &&
    !tamper.tampered;

  return {
    version,
    tokens,
    ruleset,
    conformance,
    bundle,
    edges,
    concepts,
    forks,
    queries,
    actionDiagnostics,
    legacyVttTokensDetected,
    promiseTamperReasons: tamper.reasons,
    ok,
  };
}
