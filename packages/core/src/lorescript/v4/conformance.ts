// @target: /packages/core/src/lorescript/v4/conformance.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Implement pure LoreScript v4.1 Addendum A4-A14 structural diagnostics, AST nodes, tracker clamp, round ordering, latency cancellation, UID/unfilled checks, and integrity helpers.

import { CATALOG_V2, getPresetBundle, resolveEntityField } from '../../cards/componentRegistry';
import { getDefaultTemplateForSig, listTemplateFields } from '../../cards/templateRegistry';
import { NexusRegistry, tryParseUID, validateUID } from '../../cards/nuid';
import { evaluateRuleset, inspectLoreScriptVersion, unknownLoreScriptVersionError, type LoreScriptVersionMode } from '../loreScriptRuleset';
import { parseLoreScript } from '../parseLoreScript';

export type LoreScriptCompileMode = 'draft' | 'strict';
export type TbdPolicy = 'allow' | 'warn' | 'deny';

export interface LoreDiagnostic {
  code: string;
  severity: 'info' | 'warning' | 'error';
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  message: string;
  hint?: string;
  blockKind?: string | null;
}

export type LoreAstNode =
  | { kind: 'prose'; text: string; line: number }
  | { kind: 'heading'; level: number; text: string; line: number }
  | { kind: 'tag'; tag: string; raw: string; line: number }
  | { kind: 'color'; hex: string; line: number }
  | { kind: 'text'; text: string; line: number }
  | {
      kind: 'error';
      code: string;
      severity: 'error';
      message: string;
      hint?: string;
      span: { line: number; column: number; endLine: number; endColumn: number };
      raw: string;
      blockKind: string | null;
    }
  | { kind: 'dice'; count: string; sides: number; keepHighest?: number; modifier?: string; line: number }
  | { kind: 'dc'; target: number; line: number }
  | { kind: 'save'; stat: string; dc: number | null; line: number }
  | { kind: 'stat_block'; stats: Array<{ key: string; value: string | number }>; line: number }
  | {
      kind: 'fsm';
      name: string;
      initial?: string;
      quarantined: boolean;
      transitions: Array<{ from: string; to: string; guard: string; actions: string[]; line: number }>;
      line: number;
    }
  | { kind: 'rule'; scope: 'level' | 'edge'; guard: string; target?: string; consequences: string[]; line: number }
  | { kind: 'entity'; sig: string; name: string; uid: string; provisional: boolean; line: number }
  | { kind: 'tbd'; target?: string; question?: string; line: number }
  | {
      kind: 'cognition_block';
      blockKind:
        | 'TASK'
        | 'METHOD'
        | 'STORYLET'
        | 'FUZZY'
        | 'BAYES'
        | 'CONSTRAINT'
        | 'RSP'
        | 'CONCEPT'
        | 'FORK'
        | 'ACT'
        | 'SCOPE'
        | 'TRAIT'
        | 'TAGSET'
        | 'TRACE';
      name: string;
      line: number;
    };

export interface DeclaredEntityInfo {
  name: string;
  slug: string;
  sig: string;
  uid: string;
  declaredUid?: string;
  provisional: boolean;
  line: number;
  fields: Record<string, string>;
}

export interface UnfilledCardReport {
  nuid: string;
  sig: string;
  filled: number;
  tbd: number;
  blank: number;
  total: number;
}

export interface LoreScriptCardContext {
  nuid?: string;
  title?: string;
  sig?: string;
  fields?: Record<string, unknown>;
}

export interface AnalyzeLoreScriptOptions {
  compileMode?: LoreScriptCompileMode;
  tbdPolicy?: TbdPolicy;
  worldCode?: string;
  creatorCode?: string;
  cards?: readonly LoreScriptCardContext[];
  attributes?: Record<string, number | string>;
}

export interface LoreScriptAnalysisResult {
  versionMode: LoreScriptVersionMode;
  compileMode: LoreScriptCompileMode;
  tbdPolicy: TbdPolicy;
  worldCode: string;
  creatorCode: string;
  ast: LoreAstNode[];
  diagnostics: LoreDiagnostic[];
  quarantinedBlocks: Array<{ kind: string; name: string; line: number }>;
  entities: DeclaredEntityInfo[];
  unfilledReports: UnfilledCardReport[];
  integrityErrors: Array<{ code: string; message: string; name?: string }>;
  failedInStrict: boolean;
}

function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function extractFrontmatterMeta(text: string): {
  bodyStartLine: number;
  worldCode?: string;
  creatorCode?: string;
  tbdPolicy?: TbdPolicy;
  knownKeys: Set<string>;
} {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  if (!match) {
    return { bodyStartLine: 1, knownKeys: new Set() };
  }
  const fmText = match[1];
  const worldMatch = /^\s*world\s*:\s*["']?([^"'\s#]+)["']?/m.exec(fmText);
  const creatorMatch = /^\s*creator\s*:\s*["']?([^"'\s#]+)["']?/m.exec(fmText);
  const policyMatch = /^\s*tbd_policy\s*:\s*["']?(allow|warn|deny)["']?/m.exec(fmText);
  const lineCount = match[0].split('\n').length - (match[0].endsWith('\n') ? 1 : 0);
  return {
    bodyStartLine: lineCount + 1,
    worldCode: worldMatch?.[1]?.trim().toUpperCase(),
    creatorCode: creatorMatch?.[1]?.trim().toUpperCase(),
    tbdPolicy: policyMatch?.[1] as TbdPolicy | undefined,
    knownKeys: new Set(['lorescript', 'module', 'world', 'creator', 'tbd_policy']),
  };
}

function splitTopLevelCommas(text: string): string[] {
  const items: string[] = [];
  let current = '';
  let depth = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') inQuotes = !inQuotes;
    if (!inQuotes) {
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if ((ch === ')' || ch === ']' || ch === '}') && depth > 0) depth -= 1;
      else if (ch === ',' && depth === 0) {
        if (current.trim()) items.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) items.push(current.trim());
  return items;
}

function findBlockEnd(lines: string[], startIndex: number): { endIndex: number; terminated: boolean } {
  let depth = 0;
  let started = false;
  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i];
    let inQuotes = false;
    for (let j = 0; j < line.length; j += 1) {
      const ch = line[j];
      if (ch === '"' && line[j - 1] !== '\\') {
        inQuotes = !inQuotes;
        continue;
      }
      if (inQuotes) continue;
      if (ch === '{') {
        depth += 1;
        started = true;
      } else if (ch === '}') {
        depth -= 1;
        if (started && depth === 0) {
          return { endIndex: i, terminated: true };
        }
      }
    }
    if (i > startIndex && !started) break;
    if (
      started &&
      i > startIndex &&
      depth > 0 &&
      /^(?:\s*@(?:SCOPE|TRAIT|TAGSET|STYLE|FSM|ACT|ROUND|TRACE)\b|#\s)/.test(line)
    ) {
      return { endIndex: i - 1, terminated: false };
    }
  }
  return { endIndex: lines.length - 1, terminated: !started || depth === 0 };
}

function isBlankGuidanceValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\([^)]{3,}\)\.?$/.test(trimmed)) return true;
  return false;
}

function isExplicitTbdValue(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]\.?$/i.test(value.trim()) || /^TBD$/i.test(value.trim());
}

function getSigCatalogFields(sig: string): string[] {
  const normalized = sig.toUpperCase();
  const typeEntry = CATALOG_V2.types.find((t) => t.sig.toUpperCase() === normalized);
  if (typeEntry) {
    return typeEntry.sections.flatMap((s) => s.fields.map((f) => f.key));
  }
  const tpl = getDefaultTemplateForSig(normalized);
  if (tpl) {
    return listTemplateFields(tpl.id).map((f) => f.path);
  }
  const preset = getPresetBundle(normalized);
  return preset ? preset.section_layout.flatMap((s) => s.fields) : [];
}

export function computeCardUnfilledReport(card: LoreScriptCardContext): UnfilledCardReport {
  const sig = String(card.sig ?? 'CPT').toUpperCase();
  const catalogKeys = getSigCatalogFields(sig);
  const fields = card.fields ?? {};
  const keySet = Array.from(new Set([...catalogKeys, ...Object.keys(fields)]));

  let filled = 0;
  let tbd = 0;
  let blank = 0;
  for (const key of keySet) {
    const val = fields[key];
    if (isExplicitTbdValue(val)) {
      tbd += 1;
    } else if (isBlankGuidanceValue(val)) {
      blank += 1;
    } else {
      filled += 1;
    }
  }

  return {
    nuid: card.nuid ?? card.title ?? 'unknown',
    sig,
    filled,
    tbd,
    blank,
    total: keySet.length,
  };
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function classifyHashLine(
  lineText: string,
  lineNum: number,
  diagnostics: LoreDiagnostic[],
  ast: LoreAstNode[],
  seenTags: Map<string, string>,
): void {
  const headingMatch = /^(#{1,6})\s+(.+)$/.exec(lineText.trim());
  if (headingMatch) {
    ast.push({ kind: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim(), line: lineNum });
    return;
  }

  const hashTokens = lineText.match(/#[^\s]+/g) ?? [];
  for (const tok of hashTokens) {
    const body = tok.slice(1);
    if (/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(body) && /\d/.test(body)) {
      ast.push({ kind: 'color', hex: tok.toLowerCase(), line: lineNum });
    } else if (/^[A-Za-z][A-Za-z0-9_/-]*$/.test(body)) {
      const canonical = `#${body.toLowerCase()}`;
      const prev = seenTags.get(canonical);
      if (prev && prev !== tok) {
        diagnostics.push({
          code: 'LS1303',
          severity: 'warning',
          line: lineNum,
          column: [...lineText.slice(0, lineText.indexOf(tok))].length + 1,
          message: `LS1303: mixed-case tag "${tok}" differs from earlier "${prev}".`,
        });
      } else if (!prev) {
        seenTags.set(canonical, tok);
      }
      ast.push({ kind: 'tag', tag: canonical, raw: tok, line: lineNum });
    } else {
      ast.push({ kind: 'text', text: tok, line: lineNum });
    }
  }
}

function parseInlineBraceTerms(
  lineText: string,
  lineNum: number,
  diagnostics: LoreDiagnostic[],
  ast: LoreAstNode[],
): void {
  const regex = /\{([^{}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(lineText)) !== null) {
    const body = m[1].trim();
    const col = [...lineText.slice(0, m.index)].length + 1;

    // Stat block: {STR: 18, DEX: 12}
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*:/.test(body)) {
      const stats = splitTopLevelCommas(body)
        .map((pair) => {
          const idx = pair.indexOf(':');
          if (idx === -1) return null;
          const k = pair.slice(0, idx).trim();
          const v = pair.slice(idx + 1).trim();
          return { key: k, value: /^-?\d+$/.test(v) ? Number.parseInt(v, 10) : v };
        })
        .filter((x): x is { key: string; value: string | number } => x !== null);
      if (stats.length > 0) {
        ast.push({ kind: 'stat_block', stats, line: lineNum });
        continue;
      }
    }

    // DC N
    const dcMatch = /^DC\s+(\d+)$/i.exec(body);
    if (dcMatch) {
      ast.push({ kind: 'dc', target: Number.parseInt(dcMatch[1], 10), line: lineNum });
      continue;
    }

    // Stat save [DC N]
    const saveMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s+save(?:\s+DC\s+(\d+))?$/i.exec(body);
    if (saveMatch) {
      ast.push({
        kind: 'save',
        stat: saveMatch[1],
        dc: saveMatch[2] ? Number.parseInt(saveMatch[2], 10) : null,
        line: lineNum,
      });
      continue;
    }

    // Mistyped `$Heartd6` adjacent identifier + dice suffix -> LS3102 with hint
    const mergedDice = /^\$([A-Za-z_][A-Za-z0-9_]*d\d+)\b/.exec(body);
    if (mergedDice) {
      const attrBase = mergedDice[1].replace(/d\d+$/i, '');
      diagnostics.push({
        code: 'LS3102',
        severity: 'error',
        line: lineNum,
        column: col,
        message: `LS3102: unknown attribute "${mergedDice[1]}".`,
        hint: `use \`($${attrBase})d${mergedDice[1].match(/d(\d+)$/i)?.[1] ?? '6'}\``,
      });
      continue;
    }

    // Dice expressions: 2d6+3, d20, ($Heart + 1)d6, 2d20kh1 + $Grace
    const diceExprMatch = /^(\([^)]+\)|\d+)?d(\d+)(kh\d+|kl\d+)?(?:\s*([+-]\s*.+))?$/i.exec(body);
    if (diceExprMatch) {
      ast.push({
        kind: 'dice',
        count: diceExprMatch[1] ?? '1',
        sides: Number.parseInt(diceExprMatch[2], 10),
        ...(diceExprMatch[3] ? { keepHighest: Number.parseInt(diceExprMatch[3].slice(2), 10) } : {}),
        ...(diceExprMatch[4] ? { modifier: diceExprMatch[4].trim() } : {}),
        line: lineNum,
      });
    }
  }
}

export function analyzeLoreScriptDocument(
  source: string,
  options: AnalyzeLoreScriptOptions = {},
): LoreScriptAnalysisResult {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const compileMode: LoreScriptCompileMode = options.compileMode ?? 'draft';
  const inspectedVersion = inspectLoreScriptVersion(normalized);
  const versionMode = inspectedVersion.version;
  const fm = extractFrontmatterMeta(normalized);
  const worldCode = (options.worldCode ?? fm.worldCode ?? 'WLD').toUpperCase();
  const creatorCode = (options.creatorCode ?? fm.creatorCode ?? 'SYD').toUpperCase();
  const tbdPolicy: TbdPolicy = options.tbdPolicy ?? fm.tbdPolicy ?? 'allow';

  const lines = normalized.split('\n');
  const ast: LoreAstNode[] = [];
  const diagnostics: LoreDiagnostic[] = [];
  if (inspectedVersion.unknownVersion) {
    diagnostics.push({
      code: 'LS1001',
      severity: 'error',
      line: 1,
      column: 1,
      message: unknownLoreScriptVersionError(inspectedVersion.unknownVersion).message,
    });
  }
  const quarantinedBlocks: Array<{ kind: string; name: string; line: number }> = [];
  const entities: DeclaredEntityInfo[] = [];
  const declaredVars = new Map<string, number>();
  const tbdVars = new Set<string>();
  const localAttrs = new Set<string>(Object.keys(options.attributes ?? {}).map((k) => k.toLowerCase()));
  const seenTags = new Map<string, string>();
  const nuidRegistry = new NexusRegistry();

  // Check duplicate variable declarations and missing formula references + ruleset diagnostics
  const tokens = parseLoreScript(normalized);
  for (const tok of tokens) {
    if (tok.kind === 'variable_decl') {
      const lower = tok.name.toLowerCase();
      if (declaredVars.has(lower)) {
        diagnostics.push({
          code: 'duplicate_field',
          severity: 'error',
          line: 1,
          column: 1,
          message: `Duplicate variable declaration "$${tok.name}".`,
        });
      }
      declaredVars.set(lower, (declaredVars.get(lower) ?? 0) + 1);
      localAttrs.add(lower);
      if (isExplicitTbdValue(tok.value)) {
        tbdVars.add(lower);
      }
    } else if (tok.kind === 'formula') {
      localAttrs.add(tok.name.toLowerCase());
      for (const dep of tok.deps) {
        const depLower = dep.toLowerCase();
        const isDeclaredLaterOrEarlier = tokens.some(
          (other) =>
            (other.kind === 'variable_decl' || other.kind === 'formula') &&
            other.name.toLowerCase() === depLower,
        );
        if (!isDeclaredLaterOrEarlier) {
          diagnostics.push({
            code: 'missing_reference',
            severity: 'error',
            line: 1,
            column: 1,
            message: `Formula "$${tok.name}" references undeclared identifier "${dep}".`,
          });
        }
      }
    }
  }

  const evalResult = evaluateRuleset(tokens, { versionMode });
  const integrityErrors: Array<{ code: string; message: string; name?: string }> = [];
  for (const err of evalResult.errors) {
    integrityErrors.push({
      code: err.type === 'cyclic_dependency' ? 'cyclic_dependency' : 'reason' in err ? err.reason : err.type,
      message: err.message,
      name: err.type === 'formula_error' ? err.formula : undefined,
    });
  }
  for (const d of evalResult.diagnostics ?? []) {
    diagnostics.push({
      code: d.code,
      severity: d.severity,
      line: 1,
      column: 1,
      message: d.message,
    });
  }
  for (const d of diagnostics) {
    if (d.code === 'duplicate_field' || d.code === 'missing_reference') {
      integrityErrors.push({ code: d.code, message: d.message });
    }
  }

  let currentEntity: DeclaredEntityInfo | null = null;
  let i = fm.bodyStartLine - 1;

  while (i < lines.length) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Track attributes set directly on the line
    const attrAssignMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(trimmed);
    if (attrAssignMatch) {
      localAttrs.add(attrAssignMatch[1].toLowerCase());
      if (/\[(?:TBD|To Be Determined)/i.test(attrAssignMatch[2]) || /^TBD$/i.test(attrAssignMatch[2].trim())) {
        tbdVars.add(attrAssignMatch[1].toLowerCase());
      }
    }

    // Block directives: @FSM, @ACT, @ROUND, @TRAIT, @SCOPE, @TRACE, @TAGSET, @STYLE, @TASK, @METHOD, @STORYLET, @FUZZY, @BAYES, @CONSTRAINT, @RSP, @CONCEPT, @FORK
    const blockStartMatch = /^@(FSM|ACT|ROUND|TRAIT|SCOPE|TRACE|TAGSET|STYLE|TASK|METHOD|STORYLET|FUZZY|BAYES|CONSTRAINT|RSP|CONCEPT|FORK)(?::([^\s[{]+))?(.*)$/.exec(trimmed);
    if (blockStartMatch && rawLine.includes('{')) {
      const kind = blockStartMatch[1];
      const blockName = blockStartMatch[2] ?? kind.toLowerCase();
      const { endIndex, terminated } = findBlockEnd(lines, i);
      const blockLines = lines.slice(i, endIndex + 1);
      let blockHadError = false;

      if (!terminated) {
        blockHadError = true;
        const msg = `Unterminated @${kind} block "${blockName}".`;
        diagnostics.push({
          code: 'LS2001',
          severity: 'error',
          line: lineNum,
          column: 1,
          endLine: endIndex + 1,
          endColumn: Math.max(1, [...(lines[endIndex] ?? '')].length),
          message: msg,
          blockKind: kind,
        });
      }

      if (kind === 'TRAIT') {
        for (let bi = 1; bi < blockLines.length; bi += 1) {
          const bLine = blockLines[bi].trim();
          const bAttr = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(bLine);
          if (bAttr) {
            localAttrs.add(bAttr[1].toLowerCase());
            if (/\[(?:TBD|To Be Determined)/i.test(bAttr[2]) || /^TBD$/i.test(bAttr[2].trim())) {
              tbdVars.add(bAttr[1].toLowerCase());
            }
          }
        }
      }

      if (kind === 'FSM') {
        const transitions: Array<{ from: string; to: string; guard: string; actions: string[]; line: number }> = [];
        const initMatch = /initial\s*:\s*([A-Za-z0-9_]+)/.exec(blockLines[0]);
        for (let bi = 1; bi < blockLines.length; bi += 1) {
          const bLine = blockLines[bi];
          const bTrimmed = bLine.trim();
          const bLineNum = i + bi + 1;
          if (!bTrimmed || bTrimmed === '}') continue;

          // Check unclosed guard bracket before `>>` (A14.2 T09)
          const openGuardIdx = bLine.indexOf('>>[');
          const secondArrowIdx = openGuardIdx >= 0 ? bLine.indexOf('>>', openGuardIdx + 3) : -1;
          if (openGuardIdx >= 0) {
            const closeBracketIdx = bLine.indexOf(']', openGuardIdx + 3);
            if (closeBracketIdx === -1 || (secondArrowIdx !== -1 && closeBracketIdx > secondArrowIdx)) {
              blockHadError = true;
              const col = [...bLine.slice(0, openGuardIdx + 2)].length + 1;
              diagnostics.push({
                code: 'LS2104',
                severity: 'error',
                line: lineNum,
                column: 1,
                endLine: endIndex + 1,
                endColumn: 1,
                message: `LS2104: Unclosed guard bracket at line ${bLineNum}, column ${col}.`,
                blockKind: 'FSM',
              });
              // Push exact line:column detail too via span field
              ast.push({
                kind: 'error',
                code: 'LS2104',
                severity: 'error',
                message: `LS2104 at ${bLineNum}:${col}: Expected ']' before '>>' in @FSM transition`,
                hint: 'Close the guard condition with ] before / or >>.',
                span: { line: lineNum, column: 1, endLine: endIndex + 1, endColumn: 1 },
                raw: blockLines.join('\n'),
                blockKind: 'FSM',
              });
              continue;
            }
          }

          // Check `;` inside action_list (A14.2 T06)
          const slashIdx = bLine.indexOf('] /');
          const endArrowIdx = bLine.lastIndexOf('>>');
          if (slashIdx >= 0 && endArrowIdx > slashIdx) {
            const actionPart = bLine.slice(slashIdx + 3, endArrowIdx);
            const semiOffset = actionPart.indexOf(';');
            if (semiOffset >= 0) {
              blockHadError = true;
              const absIdx = slashIdx + 3 + semiOffset;
              const col = [...bLine.slice(0, absIdx)].length + 1;
              diagnostics.push({
                code: 'LS2301',
                severity: 'error',
                line: bLineNum,
                column: col,
                message: `LS2301: ';' in action_list; use ','.`,
                blockKind: 'FSM',
              });
              continue;
            }
          }

          const transMatch = /^\(([^)]+)\)\s*>>\[([^\]]+)\]\s*(?:\/\s*(.+?))?>>\s*\(([^)]+)\)$/.exec(bTrimmed);
          if (transMatch) {
            transitions.push({
              from: transMatch[1].trim(),
              guard: transMatch[2].trim(),
              actions: transMatch[3] ? splitTopLevelCommas(transMatch[3]) : [],
              to: transMatch[4].trim(),
              line: bLineNum,
            });
          } else if (bTrimmed.includes('>>')) {
            blockHadError = true;
            diagnostics.push({
              code: 'LS2104',
              severity: 'error',
              line: bLineNum,
              column: 1,
              message: `LS2104: Malformed FSM transition.`,
              blockKind: 'FSM',
            });
          }
        }

        if (blockHadError) {
          quarantinedBlocks.push({ kind: 'FSM', name: blockName, line: lineNum });
        }
        if (!blockHadError) {
          ast.push({
            kind: 'fsm',
            name: blockName,
            initial: initMatch?.[1],
            quarantined: false,
            transitions,
            line: lineNum,
          });
        }
      } else if (
        kind === 'TASK' ||
        kind === 'METHOD' ||
        kind === 'STORYLET' ||
        kind === 'FUZZY' ||
        kind === 'BAYES' ||
        kind === 'CONSTRAINT' ||
        kind === 'RSP' ||
        kind === 'CONCEPT' ||
        kind === 'FORK' ||
        kind === 'ACT' ||
        kind === 'SCOPE' ||
        kind === 'TRAIT' ||
        kind === 'TAGSET' ||
        kind === 'TRACE'
      ) {
        if (blockHadError) {
          quarantinedBlocks.push({ kind, name: blockName, line: lineNum });
        } else {
          ast.push({
            kind: 'cognition_block',
            blockKind: kind,
            name: blockName,
            line: lineNum,
          });
        }
      }

      i = endIndex + 1;
      continue;
    }

    // Entity declaration: @CHA:[Name] ... (|uid: "..."|)
    const entityDeclMatch = /^@([A-Z]{2,6}):\[([^\]]+)\](.*)$/.exec(trimmed);
    if (entityDeclMatch) {
      const sig = entityDeclMatch[1].toUpperCase();
      const name = entityDeclMatch[2].trim();
      const tail = entityDeclMatch[3] ?? '';
      const uidFacetMatch = /\(\|[^|]*\buid\s*:\s*"([^"]+)"[^|]*\|\)/.exec(tail);
      let assignedUid = '';
      let provisional = false;

      if (uidFacetMatch) {
        assignedUid = uidFacetMatch[1].trim().toUpperCase();
        const validation = validateUID(assignedUid);
        const parsed = validation.isValid ? tryParseUID(assignedUid) : null;
        if (!validation.isValid || !parsed) {
          diagnostics.push({
            code: 'LS3131',
            severity: 'error',
            line: lineNum,
            column: [...rawLine.slice(0, Math.max(0, rawLine.indexOf(assignedUid)))].length + 1,
            message: `LS3131: Malformed UID "${assignedUid}": ${validation.errors.join('; ') || 'invalid NUID format'}.`,
          });
        } else if (parsed.sigil !== sig) {
          diagnostics.push({
            code: 'LS3130',
            severity: 'error',
            line: lineNum,
            column: [...rawLine.slice(0, Math.max(0, rawLine.indexOf(assignedUid)))].length + 1,
            message: `LS3130: UID "${assignedUid}" has SIG "${parsed.sigil}" but declaration says "${sig}".`,
          });
        }
      } else {
        provisional = true;
        try {
          assignedUid = nuidRegistry.register(worldCode, sig, name, creatorCode);
          diagnostics.push({
            code: 'LS3132',
            severity: 'warning',
            line: lineNum,
            column: 1,
            message: `LS3132: Derived provisional UID "${assignedUid}" for @${sig}:[${name}].`,
          });
          if (compileMode === 'strict') {
            diagnostics.push({
              code: 'LS3133',
              severity: 'error',
              line: lineNum,
              column: 1,
              message: `LS3133: Missing explicit UID in strict mode for @${sig}:[${name}].`,
            });
          }
        } catch (err) {
          assignedUid = `INVALID-${sig}-L${lineNum}`;
          diagnostics.push({
            code: 'LS3131',
            severity: 'error',
            line: lineNum,
            column: 1,
            message: `LS3131: Could not derive NUID for @${sig}:[${name}]: ${err instanceof Error ? err.message : String(err)}.`,
          });
        }
      }

      const entityRecord: DeclaredEntityInfo = {
        name,
        slug: toSlug(name),
        sig,
        uid: assignedUid,
        declaredUid: uidFacetMatch?.[1],
        provisional,
        line: lineNum,
        fields: {},
      };
      entities.push(entityRecord);
      currentEntity = entityRecord;
      ast.push({ kind: 'entity', sig, name, uid: assignedUid, provisional, line: lineNum });
    }

    // Bullet field inside entity declaration: * **Field Label:** value
    const fieldBulletMatch = /^\*\s+\*\*([^*]+?):\*\*\s*(.*)$/.exec(trimmed);
    if (fieldBulletMatch && currentEntity) {
      const rawLabel = fieldBulletMatch[1].trim();
      const val = fieldBulletMatch[2].trim();
      const slug = toSlug(rawLabel);
      const fullKey = `${currentEntity.sig.toLowerCase()}_${slug}`;
      currentEntity.fields[fullKey] = val;
      if (isExplicitTbdValue(val)) {
        const qMatch = /^\[(?:TBD|To Be Determined)\s*:\s*([^\]]+)\]$/i.exec(val);
        diagnostics.push({
          code: 'LS1602',
          severity: tbdPolicy === 'warn' ? 'warning' : tbdPolicy === 'deny' ? 'error' : 'info',
          line: lineNum,
          column: 1,
          message: `LS1602: Field "${fullKey}" is explicitly [TBD].`,
          hint: qMatch?.[1]?.trim(),
        });
        ast.push({ kind: 'tbd', target: `${currentEntity.uid}.${fullKey}`, question: qMatch?.[1]?.trim(), line: lineNum });
      }
    }

    // Wiki-link ambiguity check (T16)
    const linkRe = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRe.exec(rawLine)) !== null) {
      const targetRef = linkMatch[1].trim();
      if (/^[A-Z0-9]{3,4}-[A-Z]{3}-/.test(targetRef)) continue;
      const matched = entities.filter((e) => e.name.toLowerCase() === targetRef.toLowerCase());
      if (matched.length > 1) {
        diagnostics.push({
          code: 'LS3103',
          severity: 'error',
          line: lineNum,
          column: [...rawLine.slice(0, linkMatch.index)].length + 1,
          message: `LS3103: Ambiguous reference "[[${targetRef}]]". Candidates: ${matched.map((m) => m.uid).join(', ')}.`,
          hint: `Use [[${matched[matched.length - 1].uid}|${targetRef}]].`,
        });
      }
    }

    // Forward rule / on-handler (T02, T14, T15)
    const ruleMatch = /^(?:on\s+\(\(([^)]+)\)\)\s*:\s*)?(when\s+)?\?\s*\[\s*(.+)\s*\]\s*->\s*(.+)$/.exec(trimmed);
    const simpleOnMatch = !ruleMatch ? /^on\s+\(\(([^)]+)\)\)\s*:\s*(.+)$/.exec(trimmed) : null;

    if (ruleMatch) {
      const guardExpr = ruleMatch[3].trim();
      const consequenceText = ruleMatch[4].trim();
      const hasStaticFalseAnd = /\bfalse\s+AND\b/i.test(guardExpr);

      if (!hasStaticFalseAnd) {
        // Check if guard references any known TBD variable without `IS TBD` / `IS NOT TBD`
        const guardWithoutExplicitTbdTest = guardExpr.replace(/\$[A-Za-z_][A-Za-z0-9_]*\s+IS\s+(?:NOT\s+)?TBD\b/gi, '');
        const attrRefs = guardWithoutExplicitTbdTest.match(/\$([A-Za-z_][A-Za-z0-9_]*)/g) ?? [];
        const reportedTbdRefs = new Set<string>();
        for (const ref of attrRefs) {
          const clean = ref.slice(1).toLowerCase();
          if (tbdVars.has(clean) && !reportedTbdRefs.has(clean)) {
            reportedTbdRefs.add(clean);
            diagnostics.push({
              code: 'LS4110',
              severity: compileMode === 'strict' ? 'error' : 'warning',
              line: lineNum,
              column: [...rawLine.slice(0, Math.max(0, rawLine.indexOf(ref)))].length + 1,
              message: `LS4110: Guard reads [TBD] variable "${ref}".`,
            });
          }
        }
      }

      // Check `[[Entity]].field_or_attr` references inside guard (T14)
      const memberRe = /\[\[([^\]]+)\]\]\.([A-Za-z0-9_.]+)(?:\s*([+\-*/]|==|IS\s+TBD))?/gi;
      let mem: RegExpExecArray | null;
      while ((mem = memberRe.exec(guardExpr)) !== null) {
        const entRef = mem[1].trim();
        const fieldRef = mem[2].trim();
        const op = mem[3]?.trim() ?? '';
        const targetEntity = entities.find(
          (e) => e.name.toLowerCase() === entRef.toLowerCase() || e.uid.toLowerCase() === entRef.toLowerCase(),
        );
        const contextCard = (options.cards ?? []).find(
          (c) =>
            (c.title && c.title.toLowerCase() === entRef.toLowerCase()) ||
            (c.nuid && c.nuid.toLowerCase() === entRef.toLowerCase()),
        );
        const cardInput = contextCard
          ? contextCard
          : targetEntity
            ? { nuid: targetEntity.uid, title: targetEntity.name, sig: targetEntity.sig, fields: targetEntity.fields }
            : null;
        if (cardInput) {
          const attrScope: Record<string, unknown> = {};
          for (const k of localAttrs) attrScope[k] = 1;
          const res = resolveEntityField(cardInput, fieldRef, { attributes: attrScope });
          for (const d of res.diagnostics) {
            diagnostics.push({
              code: d.code,
              severity: d.severity,
              line: lineNum,
              column: 1,
              message: d.message,
            });
          }
          if (!res.found) {
            const candidateKeys = Object.keys(cardInput.fields ?? {});
            let bestHint: string | undefined;
            let bestDist = Infinity;
            for (const ck of candidateKeys) {
              const dist = levenshteinDistance(fieldRef.toLowerCase(), ck.toLowerCase().replace(/^[a-z]{3}_/, ''));
              if (dist < bestDist) {
                bestDist = dist;
                bestHint = ck;
              }
            }
            diagnostics.push({
              code: 'LS3120',
              severity: 'error',
              line: lineNum,
              column: 1,
              message: `LS3120: Unknown field "${fieldRef}" on "${entRef}".`,
              ...(bestHint ? { hint: `did you mean \`${bestHint}\`?` } : {}),
            });
          } else if (res.kind === 'field' && /^[+\-*/]$/.test(op) && typeof res.value === 'string') {
            diagnostics.push({
              code: 'LS4111',
              severity: 'error',
              line: lineNum,
              column: 1,
              message: `LS4111: Arithmetic operator "${op}" applied to text field "${res.fieldKey}".`,
            });
          }
        }
      }

      // Check dice/math inside consequences
      const tbdConsDice = /\(\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*\)d\d+/i.exec(consequenceText);
      if (tbdConsDice && tbdVars.has(tbdConsDice[1].toLowerCase())) {
        diagnostics.push({
          code: 'LS4110',
          severity: compileMode === 'strict' ? 'error' : 'warning',
          line: lineNum,
          column: 1,
          message: `LS4110: Dice count reads [TBD] variable "$${tbdConsDice[1]}".`,
        });
      }
      const selfArith = /self\.([A-Za-z_][A-Za-z0-9_]*)\s*[+\-*/]/i.exec(consequenceText);
      if (selfArith && tbdVars.has(selfArith[1].toLowerCase())) {
        diagnostics.push({
          code: 'LS4110',
          severity: compileMode === 'strict' ? 'error' : 'warning',
          line: lineNum,
          column: 1,
          message: `LS4110: Consequence arithmetic reads [TBD] variable "${selfArith[1]}".`,
        });
      }

      ast.push({
        kind: 'rule',
        scope: ruleMatch[2] ? 'edge' : 'level',
        guard: guardExpr,
        consequences: splitTopLevelCommas(consequenceText),
        line: lineNum,
      });
    } else if (simpleOnMatch) {
      const consequenceText = simpleOnMatch[2].trim();
      const tbdDice = /\(\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*\)d\d+/i.exec(consequenceText);
      if (tbdDice && tbdVars.has(tbdDice[1].toLowerCase())) {
        diagnostics.push({
          code: 'LS4110',
          severity: compileMode === 'strict' ? 'error' : 'warning',
          line: lineNum,
          column: 1,
          message: `LS4110: Dice count reads [TBD] variable "$${tbdDice[1]}".`,
        });
      }
      const selfArith = /self\.([A-Za-z_][A-Za-z0-9_]*)\s*[+\-*/]/i.exec(consequenceText);
      if (selfArith && tbdVars.has(selfArith[1].toLowerCase())) {
        diagnostics.push({
          code: 'LS4110',
          severity: compileMode === 'strict' ? 'error' : 'warning',
          line: lineNum,
          column: 1,
          message: `LS4110: Consequence arithmetic reads [TBD] variable "${selfArith[1]}".`,
        });
      }
    } else if (trimmed.startsWith('#')) {
      classifyHashLine(rawLine, lineNum, diagnostics, ast, seenTags);
    } else {
      ast.push({ kind: 'prose', text: trimmed, line: lineNum });
    }

    // Parse inline `{...}` terms (dice, DC, saves, stat blocks, LS3102)
    parseInlineBraceTerms(rawLine, lineNum, diagnostics, ast);

    i += 1;
  }

  // Generate unfilled reports for declared entities + passed card context
  const unfilledReports: UnfilledCardReport[] = [
    ...entities.map((e) => computeCardUnfilledReport({ nuid: e.uid, title: e.name, sig: e.sig, fields: e.fields })),
    ...(options.cards ?? []).map((c) => computeCardUnfilledReport(c)),
  ];

  const hasErrorDiag = diagnostics.some((d) => d.severity === 'error');
  const failedInStrict = compileMode === 'strict' && (hasErrorDiag || integrityErrors.length > 0);

  return {
    versionMode,
    compileMode,
    tbdPolicy,
    worldCode,
    creatorCode,
    ast,
    diagnostics,
    quarantinedBlocks,
    entities,
    unfilledReports,
    integrityErrors,
    failedInStrict,
  };
}

export interface TrackerClampResult {
  attr: string;
  entity: string;
  before: number;
  requested: number;
  stored: number;
  clamped_by: number;
  bound: 'min' | 'max' | null;
}

/** Addendum A4.4 / T07: Implicit clamp 0..max returning structured clamp event details. */
export function clampTrackerWrite(params: {
  attr: string;
  entity: string;
  before: number;
  requested: number;
  min?: number;
  max: number;
}): TrackerClampResult {
  const min = params.min ?? 0;
  const max = params.max;
  if (params.requested < min) {
    return {
      attr: params.attr,
      entity: params.entity,
      before: params.before,
      requested: params.requested,
      stored: min,
      clamped_by: min - params.requested,
      bound: 'min',
    };
  }
  if (params.requested > max) {
    return {
      attr: params.attr,
      entity: params.entity,
      before: params.before,
      requested: params.requested,
      stored: max,
      clamped_by: params.requested - max,
      bound: 'max',
    };
  }
  return {
    attr: params.attr,
    entity: params.entity,
    before: params.before,
    requested: params.requested,
    stored: params.requested,
    clamped_by: 0,
    bound: null,
  };
}

export interface RoundParticipant {
  id: string;
  [key: string]: unknown;
}

/** Addendum A5.6 / T11: Deterministic @ROUND participant sort with mandatory final `asc id`. */
export function computeRoundOrder<T extends RoundParticipant>(
  participants: readonly T[],
  sortKeys: ReadonlyArray<{ key: string; dir: 'asc' | 'desc' }>,
): T[] {
  return [...participants].sort((a, b) => {
    for (const sk of sortKeys) {
      const va = a[sk.key];
      const vb = b[sk.key];
      if (va === vb) continue;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sk.dir === 'desc' ? vb - va : va - vb;
      }
      const sa = String(va ?? '');
      const sb = String(vb ?? '');
      if (sa !== sb) {
        return sk.dir === 'desc' ? (sb < sa ? -1 : 1) : sa < sb ? -1 : 1;
      }
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export interface QueuedLatencyItem {
  enqueueSeq: number;
  dueTick: number;
  source: string;
  target: string;
  signal: string;
  persist: boolean;
}

export interface QueuedEventCancelled {
  enqueueSeq: number;
  dueTick: number;
  source: string;
  target: string;
  signal: string;
  reason: 'source_destroyed';
}

/** Addendum A7.3 / T10: Deterministic latency delivery & source-destruction cancellation queue. */
export function createLatencyQueue() {
  let seq = 0;
  const items: QueuedLatencyItem[] = [];

  return {
    enqueue(params: {
      currentTick: number;
      delayTicks: number;
      source: string;
      target: string;
      signal: string;
      persist?: boolean;
    }): QueuedLatencyItem {
      seq += 1;
      const entry: QueuedLatencyItem = {
        enqueueSeq: seq,
        dueTick: params.currentTick + Math.max(0, Math.trunc(params.delayTicks)),
        source: params.source,
        target: params.target,
        signal: params.signal,
        persist: Boolean(params.persist),
      };
      items.push(entry);
      return { ...entry };
    },

    destroyEntity(entityId: string): QueuedEventCancelled[] {
      const cancelled: QueuedEventCancelled[] = [];
      for (let idx = items.length - 1; idx >= 0; idx -= 1) {
        const item = items[idx];
        if (item.source === entityId && !item.persist) {
          items.splice(idx, 1);
          cancelled.push({
            enqueueSeq: item.enqueueSeq,
            dueTick: item.dueTick,
            source: item.source,
            target: item.target,
            signal: item.signal,
            reason: 'source_destroyed',
          });
        }
      }
      return cancelled.reverse();
    },

    drainDue(tick: number): QueuedLatencyItem[] {
      const due = items
        .filter((it) => it.dueTick <= tick)
        .sort((a, b) => (a.dueTick !== b.dueTick ? a.dueTick - b.dueTick : a.enqueueSeq - b.enqueueSeq));
      const dueSeqs = new Set(due.map((d) => d.enqueueSeq));
      for (let idx = items.length - 1; idx >= 0; idx -= 1) {
        if (dueSeqs.has(items[idx].enqueueSeq)) {
          items.splice(idx, 1);
        }
      }
      return due.map((d) => ({ ...d }));
    },

    listPending(): QueuedLatencyItem[] {
      return items.map((d) => ({ ...d }));
    },
  };
}

/** Addendum A12.6 / T17: Validates proposal provenance flags before queueing. */
export function validateTbdProposal(proposal: {
  target: string;
  kind: 'value' | 'question';
  generator?: string;
  flags?: readonly string[];
}): { accepted: boolean; reason?: string } {
  if (proposal.kind === 'question') {
    return { accepted: true };
  }
  const flags = new Set((proposal.flags ?? []).map((f) => f.toUpperCase()));
  if (proposal.generator === 'extrapolate' && !flags.has('LORE EXTRAPOLATION')) {
    return { accepted: false, reason: 'Extrapolation value proposal requires [LORE EXTRAPOLATION] flag' };
  }
  if (proposal.generator === 'interpolate' && !flags.has('LORE INTERPOLATION')) {
    return { accepted: false, reason: 'Interpolation value proposal requires [LORE INTERPOLATION] flag' };
  }
  return { accepted: true };
}
