// @target: /packages/core-store-json/src/astEarIndexer.ts [new file] | @lang: typescript | @theory: Single-Pass Lexical Scanning & Self-Referential Knowledge Indexing
// @intent: Deterministically index exe-ctrl-SYD/ODIN source files into CoreCardRecords, directional CoreLinkRecords, and FactArena entries with exact file:line spans under the 96 MB heap profile and Heimdall observer isolation.

import fs from 'node:fs';
import path from 'node:path';
import {
  CognitiveSymbolTable,
  FactArena,
  FactKind,
  FactVisibilityCode,
  compareCodeUnit,
  createEngine,
  defaultPermsForBoundaryState,
  type CoreCardRecord,
  type CoreLinkRecord,
  type LoreEngineInstance,
} from '@workspace/core';

export type AstSymbolKind = 'function' | 'class' | 'interface' | 'type' | 'enum' | 'const' | 'test';

export interface AstSymbolRecord {
  readonly name: string;
  readonly kind: AstSymbolKind;
  readonly exported: boolean;
  readonly startLine: number;
  readonly endLine: number;
  readonly span: string;
  readonly calls: readonly string[];
  readonly docSummary?: string;
  readonly signature?: string;
  readonly constTableSummary?: string;
  readonly membersPreview?: string;
}

export interface AstImportRecord {
  readonly specifier: string;
  readonly line: number;
  readonly kind: 'import' | 'reexport';
}

export interface SourceFileAstSummary {
  readonly relPath: string;
  readonly lineCount: number;
  readonly imports: readonly AstImportRecord[];
  readonly symbols: readonly AstSymbolRecord[];
  readonly intentSummary?: string; readonly isTestFile?: boolean; readonly dynamicSuspect?: boolean; readonly dynamicReasons?: readonly string[];
}

export interface AstCallEdge {
  readonly fromSpan: string;
  readonly toSymbol: string;
  readonly kind: 'calls' | 'tests';
}

export interface AstEarIndexOptions {
  readonly repoRoot: string;
  readonly includeRoots?: readonly string[];
  readonly sealedPaths?: readonly string[];
  readonly engine?: LoreEngineInstance;
  readonly maxFiles?: number;
  /** Defaults to true for backward compatibility with existing tests. Set false in index:self to skip test cards/edges. */
  readonly includeTests?: boolean;
}

export interface AstEarIndexResult {
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly linkCount: number;
  readonly arenaFactCount: number;
  readonly files: readonly SourceFileAstSummary[];
  readonly cards: readonly CoreCardRecord[];
  readonly links: readonly CoreLinkRecord[];
  readonly symbols: CognitiveSymbolTable;
  readonly arena: FactArena;
  readonly engine: LoreEngineInstance;
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'ODIN-sealed',
  '.next',
  '.turbo',
  'coverage',
]);

const EXCLUDED_FILES = new Set([
  'blackboard.md',
  'cains-jawbone.txt',
]);

const SOURCE_EXT_RE = /\.(?:ts|tsx|js|mjs|cjs)$/i;
const TEST_FILE_RE = /(?:^|\/)(?:__tests__\/.*|[^/]+\.(?:test|spec)\.(?:ts|tsx|js|mjs|cjs)|[^/]+_test\.(?:ts|tsx|js|mjs|cjs|py|go|rs)|test_[^/]+\.(?:ts|tsx|js|mjs|cjs|py|go|rs))$/i;
const IMPORT_FROM_RE = /^\s*import\b[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/;
const SIDE_EFFECT_IMPORT_RE = /^\s*import\s*['"]([^'"]+)['"]/;
const REEXPORT_FROM_RE = /^\s*export\b[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/;
const FN_DECL_RE = /^\s*(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[(<]/;
const CLASS_DECL_RE = /^\s*(export\s+)?(default\s+)?(abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const IFACE_DECL_RE = /^\s*(export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const TYPE_DECL_RE = /^\s*(export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=|<)/;
const ENUM_DECL_RE = /^\s*(export\s+)?(const\s+)?enum\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const CONST_DECL_RE = /^\s*(export\s+)(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const TEST_DECL_RE = /^\s*(?:test|it)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/;
const CALL_TOKEN_RE = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;

const JS_KEYWORDS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'return', 'new', 'function',
  'import', 'export', 'typeof', 'instanceof', 'super', 'this', 'await',
  'delete', 'void', 'throw', 'case', 'default', 'try', 'finally', 'test',
  'it', 'describe', 'assert', 'expect', 'String', 'Number', 'Boolean',
  'Array', 'Object', 'Map', 'Set', 'WeakMap', 'Error', 'Promise', 'JSON',
  'Math', 'Date', 'Buffer', 'RegExp', 'Symbol', 'Int32Array', 'Float64Array',
  'Uint8Array', 'Uint16Array', 'Uint32Array',
]);

function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function slugToken(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'NODE';
}

const REGEX_PREV_KEYWORDS = new Set([
  'return',
  'case',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'throw',
  'new',
  'else',
  'do',
  'yield',
  'await',
]);
const REGEX_PREV_CHARS = '=(,[:!&|?;{}~^+-*%<>';

function isIdentWordChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (
    (c >= 48 && c <= 57) ||
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    c === 95 ||
    c === 36
  );
}

function scanDelimiterDelta(
  line: string,
  state: { inBlockComment: boolean },
  openCh: string,
  closeCh: string,
  mutateBlockState: boolean,
): number {
  let delta = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inRegex = false;
  let inRegexClass = false;
  let inBlock = state.inBlockComment;
  let lastSigChar = '';
  let lastWord = '';
  let curWord = '';

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];
    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === "'") {
        inSingle = false;
        lastSigChar = "'";
        lastWord = '';
        curWord = '';
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '"') {
        inDouble = false;
        lastSigChar = '"';
        lastWord = '';
        curWord = '';
      }
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '`') {
        inTemplate = false;
        lastSigChar = '`';
        lastWord = '';
        curWord = '';
      }
      continue;
    }
    if (inRegex) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '[') { inRegexClass = true; continue; }
      if (ch === ']') { inRegexClass = false; continue; }
      if (ch === '/' && !inRegexClass) {
        inRegex = false;
        lastSigChar = '/';
        lastWord = '';
        curWord = '';
      }
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      inBlock = true;
      i += 1;
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === '`') { inTemplate = true; continue; }
    if (ch === '/') {
      if (curWord) {
        lastWord = curWord;
        curWord = '';
      }
      const canStartRegex =
        lastSigChar === '' ||
        (lastWord !== '' && REGEX_PREV_KEYWORDS.has(lastWord)) ||
        (lastWord === '' && REGEX_PREV_CHARS.includes(lastSigChar));
      if (canStartRegex) {
        inRegex = true;
        inRegexClass = false;
        continue;
      }
      lastSigChar = '/';
      lastWord = '';
      continue;
    }
    if (ch === openCh) delta += 1;
    else if (ch === closeCh) delta -= 1;

    if (isIdentWordChar(ch)) {
      curWord += ch;
      lastSigChar = ch;
    } else if (ch === ' ' || ch === '\t' || ch === '\r') {
      if (curWord) {
        lastWord = curWord;
        curWord = '';
      }
    } else {
      curWord = '';
      lastWord = '';
      lastSigChar = ch;
    }
  }
  if (mutateBlockState) {
    state.inBlockComment = inBlock;
  }
  return delta;
}

function updateBraceDelta(line: string, state: { inBlockComment: boolean }): number {
  return scanDelimiterDelta(line, state, '{', '}', true);
}

function collectCallNames(text: string, out: Set<string>): void {
  CALL_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CALL_TOKEN_RE.exec(text)) !== null) {
    const id = m[1];
    if (!JS_KEYWORDS.has(id) && id.length >= 3 && out.size < 48) {
      out.add(id);
    }
  }
}

const MULTILINE_IMPORT_MAX_LINES = 64;
const MULTILINE_IMPORT_MAX_CHARS = 4096;
const DOC_SUMMARY_MAX_CHARS = 400;
const CONST_TABLE_MAX_ENTRIES = 32;
const CONST_TABLE_MAX_CHARS = 1600;
const EXPORT_DECL_KEYWORD_RE = /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum|const|let|var)\b/;
const IMPORT_START_RE = /^\s*(?:import|export)\b/;
const INTENT_COMMENT_RE = /@intent:\s*(.+)$/;
const TABLE_ENTRY_KEY_RE = /(?:norseName|name|id|key)\s*:\s*['"]([^'"]+)['"]/;
const TABLE_ENTRY_STATUS_RE = /\bstatus\s*:\s*['"]([^'"]+)['"]/;

function clipDocSummary(raw: string, maxChars = DOC_SUMMARY_MAX_CHARS): string {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length <= maxChars ? cleaned : `${cleaned.slice(0, maxChars - 1)}…`;
}

function isIdentCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 36
  );
}

function skipWs(line: string, idx: number): number {
  let i = idx;
  while (i < line.length) {
    const c = line.charCodeAt(i);
    if (c === 32 || c === 9 || c === 13) i += 1;
    else break;
  }
  return i;
}

function matchWordAt(line: string, idx: number, word: string): boolean {
  if (idx + word.length > line.length) return false;
  if (line.slice(idx, idx + word.length) !== word) return false;
  if (idx > 0) {
    const prev = line.charCodeAt(idx - 1);
    if (prev === 46 || isIdentCharCode(prev)) return false;
  }
  return true;
}

/**
 * Single-pass, zero-backtracking scan for dynamic wiring constructs on one source line.
 * Skips line comments, block comments, and string/template literals without mutating caller state.
 */
function scanLineDynamicWiring(
  line: string,
  inBlockCommentStart: boolean,
  outReasons: Set<string>,
): void {
  let inBlock = inBlockCommentStart;
  let quote = 0; // 0 = none, 34 = ", 39 = ', 96 = `
  let i = 0;
  while (i < line.length) {
    const ch = line.charCodeAt(i);
    const next = i + 1 < line.length ? line.charCodeAt(i + 1) : 0;

    if (inBlock) {
      if (ch === 42 && next === 47) {
        inBlock = false;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (quote !== 0) {
      if (ch === 92) {
        i += 2;
        continue;
      }
      if (ch === quote) quote = 0;
      i += 1;
      continue;
    }

    if (ch === 47 && next === 47) break;
    if (ch === 47 && next === 42) {
      inBlock = true;
      i += 2;
      continue;
    }
    if (ch === 34 || ch === 39 || ch === 96) {
      quote = ch;
      i += 1;
      continue;
    }

    if (ch === 105 && matchWordAt(line, i, 'import')) {
      const ws = skipWs(line, i + 6);
      if (ws < line.length && line.charCodeAt(ws) === 40) {
        outReasons.add('dynamic_import');
      }
      i += 6;
      continue;
    }
    if (ch === 114 && matchWordAt(line, i, 'require')) {
      const ws = skipWs(line, i + 7);
      if (ws < line.length && line.charCodeAt(ws) === 40) {
        const argPos = skipWs(line, ws + 1);
        if (argPos < line.length) {
          const argCh = line.charCodeAt(argPos);
          if (argCh !== 34 && argCh !== 39) {
            outReasons.add('computed_require');
          }
        }
      }
      i += 7;
      continue;
    }
    if (ch === 112 && matchWordAt(line, i, 'process.env')) {
      const end = i + 11;
      if (end >= line.length || !isIdentCharCode(line.charCodeAt(end))) {
        outReasons.add('process_env');
      }
      i += 11;
      continue;
    }
    if (ch === 101 && matchWordAt(line, i, 'eval')) {
      const ws = skipWs(line, i + 4);
      if (ws < line.length && line.charCodeAt(ws) === 40) {
        outReasons.add('eval_or_function');
      }
      i += 4;
      continue;
    }
    if (ch === 110 && matchWordAt(line, i, 'new')) {
      const ws = skipWs(line, i + 3);
      if (matchWordAt(line, ws, 'Function')) {
        const pws = skipWs(line, ws + 8);
        if (pws < line.length && line.charCodeAt(pws) === 40) {
          outReasons.add('eval_or_function');
        }
      }
      i += 3;
      continue;
    }

    i += 1;
  }
}

function updateBracketDelta(line: string, state: { inBlockComment: boolean }): number {
  return scanDelimiterDelta(line, state, '[', ']', false);
}

function formatConstTableEntries(entries: readonly string[]): string {
  if (entries.length === 0) return '';
  const capped = entries.slice(0, CONST_TABLE_MAX_ENTRIES);
  const joined = capped.join(', ');
  if (joined.length <= CONST_TABLE_MAX_CHARS) return joined;
  return `${joined.slice(0, CONST_TABLE_MAX_CHARS - 1)}…`;
}

function parseConstTableLine(line: string, out: string[]): void {
  if (out.length >= CONST_TABLE_MAX_ENTRIES) return;
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//')) return;
  const km = TABLE_ENTRY_KEY_RE.exec(trimmed);
  if (km) {
    const sm = TABLE_ENTRY_STATUS_RE.exec(trimmed);
    out.push(sm ? `${km[1]} (${sm[1]})` : km[1]);
    return;
  }
  const strItem = /^['"]([^'"]{1,48})['"]\s*,?$/.exec(trimmed);
  if (strItem) {
    out.push(strItem[1]);
  }
}

const MEMBER_PROP_RE = /^(?:readonly\s+|public\s+|private\s+|protected\s+|static\s+|async\s+)*([A-Za-z_$][\w$]*)\s*(\??\s*:|\()/;
const ENUM_MEMBER_RE = /^([A-Za-z_$][\w$]*)\s*(?:=|,|$)/;
const SUB_TOOL_NAME_RE = /^\s*name\s*:\s*['"](odin_[a-z0-9_]+|_odin_[a-z0-9_]+)['"]/;
const NESTED_FN_RE = /^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/;

function parseMemberPreviewLine(line: string, kind: AstSymbolKind, out: string[]): void {
  if (out.length >= 12) return;
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return;
  if (kind === 'enum') {
    const em = ENUM_MEMBER_RE.exec(trimmed);
    if (em && !out.includes(em[1])) out.push(em[1]);
    return;
  }
  const mm = MEMBER_PROP_RE.exec(trimmed);
  if (mm && mm[1] && !JS_KEYWORDS.has(mm[1])) {
    const entry = mm[2].startsWith('(') ? `${mm[1]}()` : mm[1];
    if (!out.includes(entry)) out.push(entry);
  }
}

/**
 * Single-pass line-oriented AST-Ear extractor returning exact 1-based `startLine`/`endLine`
 * spans for imports, re-exports (including multi-line), exported/top-level declarations,
 * `@intent:` / JSDoc summaries, const-table summaries, and `test(...)` blocks.
 */
export function extractSourceFileAst(relPath: string, sourceText: string): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const dynamicReasonSet = new Set<string>();
  const state = { inBlockComment: false };

  let depth = 0;
  let bracketDepth = 0;
  let lineNo = 0;
  let start = 0;
  let intentSummary = '';
  let pendingDocLines: string[] = [];
  let inJsDoc = false;
  let pendingStatement: { text: string; startLine: number; lines: number; isExport: boolean } | null = null;
  const active: {
    name: string;
    kind: AstSymbolKind;
    exported: boolean;
    startLine: number;
    entryDepth: number;
    entryBracketDepth: number;
    tracksBracket: boolean;
    calls: Set<string>;
    docSummary?: string;
    signature?: string;
    tableEntries: string[];
    memberEntries: string[];
    subAnchorsCount: number;
  }[] = [];

  const flushPendingStatement = (): void => {
    if (!pendingStatement) return;
    const stmt = pendingStatement;
    pendingStatement = null;
    const im = IMPORT_FROM_RE.exec(stmt.text) ?? SIDE_EFFECT_IMPORT_RE.exec(stmt.text);
    if (im) {
      imports.push({ specifier: im[1], line: stmt.startLine, kind: 'import' });
      return;
    }
    const re = REEXPORT_FROM_RE.exec(stmt.text);
    if (re) {
      imports.push({ specifier: re[1], line: stmt.startLine, kind: 'reexport' });
    }
  };

  const finalizeTop = (endLine: number): void => {
    const top = active.pop();
    if (!top) return;
    const span = `${normPath}:${top.startLine}-${Math.max(top.startLine, endLine)}`;
    top.calls.delete(top.name);
    const constTableSummary =
      top.kind === 'const' && top.tableEntries.length > 0
        ? formatConstTableEntries(top.tableEntries)
        : undefined;
    const membersPreview =
      top.memberEntries.length > 0 ? top.memberEntries.join(', ').slice(0, 240) : undefined;
    symbols.push({
      name: top.name,
      kind: top.kind,
      exported: top.exported,
      startLine: top.startLine,
      endLine: Math.max(top.startLine, endLine),
      span,
      calls: Array.from(top.calls).sort(compareCodeUnit),
      ...(top.docSummary ? { docSummary: top.docSummary } : {}),
      ...(top.signature ? { signature: top.signature } : {}),
      ...(constTableSummary ? { constTableSummary } : {}),
      ...(membersPreview ? { membersPreview } : {}),
    });
  };

  while (start <= sourceText.length) {
    const nl = sourceText.indexOf('\n', start);
    const rawLine = nl === -1 ? sourceText.slice(start) : sourceText.slice(start, nl);
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    start = nl === -1 ? sourceText.length + 1 : nl + 1;
    lineNo += 1;

    const trimmed = line.trim();
    const depthBefore = depth;
    const bracketBefore = bracketDepth;

    // Capture file-level @intent: header comment
    if (!intentSummary && lineNo <= 20) {
      const intentHit = INTENT_COMMENT_RE.exec(trimmed);
      if (intentHit) {
        intentSummary = clipDocSummary(intentHit[1]);
      }
    }

    // Track preceding JSDoc / header comments cleanly
    if (depthBefore === 0 && !pendingStatement) {
      if (inJsDoc) {
        const endIdx = trimmed.indexOf('*/');
        if (endIdx >= 0) {
          const piece = trimmed.slice(0, endIdx).replace(/^\*\s?/, '').trim();
          if (piece && !piece.startsWith('@')) pendingDocLines.push(piece);
          inJsDoc = false;
        } else {
          const piece = trimmed.replace(/^\*\s?/, '').trim();
          if (piece && !piece.startsWith('@')) pendingDocLines.push(piece);
        }
      } else if (trimmed.startsWith('/**')) {
        pendingDocLines = [];
        const rest = trimmed.slice(3);
        const endIdx = rest.indexOf('*/');
        if (endIdx >= 0) {
          const piece = rest.slice(0, endIdx).replace(/^\*\s?/, '').trim();
          if (piece && !piece.startsWith('@')) pendingDocLines.push(piece);
        } else {
          const piece = rest.replace(/^\*\s?/, '').trim();
          if (piece && !piece.startsWith('@')) pendingDocLines.push(piece);
          inJsDoc = true;
        }
      } else if (trimmed.startsWith('//') && !trimmed.startsWith('// @')) {
        const piece = trimmed.slice(2).trim();
        if (piece) {
          if (pendingDocLines.length < 6) pendingDocLines.push(piece);
        }
      }
    }

    // Handle active multi-line import/re-export statement accumulation
    if (pendingStatement) {
      pendingStatement.text += `\n${line}`;
      pendingStatement.lines += 1;
      const done =
        IMPORT_FROM_RE.test(pendingStatement.text) ||
        REEXPORT_FROM_RE.test(pendingStatement.text) ||
        SIDE_EFFECT_IMPORT_RE.test(pendingStatement.text) ||
        trimmed.endsWith(';') ||
        pendingStatement.lines >= MULTILINE_IMPORT_MAX_LINES ||
        pendingStatement.text.length >= MULTILINE_IMPORT_MAX_CHARS;
      if (done) {
        flushPendingStatement();
      }
    } else if (!state.inBlockComment && depthBefore === 0 && trimmed && !inJsDoc) {
      const im = IMPORT_FROM_RE.exec(line) ?? SIDE_EFFECT_IMPORT_RE.exec(line);
      if (im) {
        imports.push({ specifier: im[1], line: lineNo, kind: 'import' });
        pendingDocLines = [];
      } else {
        const re = REEXPORT_FROM_RE.exec(line);
        if (re) {
          imports.push({ specifier: re[1], line: lineNo, kind: 'reexport' });
          pendingDocLines = [];
        } else if (
          IMPORT_START_RE.test(line) &&
          !EXPORT_DECL_KEYWORD_RE.test(line) &&
          !trimmed.endsWith(';')
        ) {
          pendingStatement = {
            text: line,
            startLine: lineNo,
            lines: 1,
            isExport: /^\s*export\b/.test(line),
          };
          pendingDocLines = [];
        }
      }

      if (!pendingStatement && !im && !REEXPORT_FROM_RE.test(line)) {
        const fm = FN_DECL_RE.exec(line);
        const cm = !fm ? CLASS_DECL_RE.exec(line) : null;
        const imf = !fm && !cm ? IFACE_DECL_RE.exec(line) : null;
        const tm = !fm && !cm && !imf ? TYPE_DECL_RE.exec(line) : null;
        const em = !fm && !cm && !imf && !tm ? ENUM_DECL_RE.exec(line) : null;
        const km = !fm && !cm && !imf && !tm && !em ? CONST_DECL_RE.exec(line) : null;
        const tsm = !fm && !cm && !imf && !tm && !em && !km ? TEST_DECL_RE.exec(line) : null;

        const docSummary = pendingDocLines.length > 0 ? clipDocSummary(pendingDocLines.join(' ')) : undefined;
        const hasDecl = Boolean(fm || cm || imf || tm || em || km || tsm);
        if (hasDecl || (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('/*') && !trimmed.endsWith('*/'))) {
          pendingDocLines = [];
        }
        const sigText = hasDecl ? clipDocSummary(trimmed, 240) : undefined;

        if (fm) {
          active.push({
            name: fm[4],
            kind: 'function',
            exported: Boolean(fm[1]),
            startLine: lineNo,
            entryDepth: depthBefore,
            entryBracketDepth: bracketBefore,
            tracksBracket: false,
            calls: new Set(),
            docSummary,
            signature: sigText,
            tableEntries: [],
            memberEntries: [],
            subAnchorsCount: 0,
          });
        } else if (cm) {
          active.push({
            name: cm[4],
            kind: 'class',
            exported: Boolean(cm[1]),
            startLine: lineNo,
            entryDepth: depthBefore,
            entryBracketDepth: bracketBefore,
            tracksBracket: false,
            calls: new Set(),
            docSummary,
            signature: sigText,
            tableEntries: [],
            memberEntries: [],
            subAnchorsCount: 0,
          });
        } else if (imf) {
          active.push({
            name: imf[2],
            kind: 'interface',
            exported: Boolean(imf[1]),
            startLine: lineNo,
            entryDepth: depthBefore,
            entryBracketDepth: bracketBefore,
            tracksBracket: false,
            calls: new Set(),
            docSummary,
            signature: sigText,
            tableEntries: [],
            memberEntries: [],
            subAnchorsCount: 0,
          });
        } else if (tm) {
          symbols.push({
            name: tm[2],
            kind: 'type',
            exported: Boolean(tm[1]),
            startLine: lineNo,
            endLine: lineNo,
            span: `${normPath}:${lineNo}-${lineNo}`,
            calls: [],
            ...(docSummary ? { docSummary } : {}),
            ...(sigText ? { signature: sigText } : {}),
          });
        } else if (em) {
          active.push({
            name: em[3],
            kind: 'enum',
            exported: Boolean(em[1]),
            startLine: lineNo,
            entryDepth: depthBefore,
            entryBracketDepth: bracketBefore,
            tracksBracket: false,
            calls: new Set(),
            docSummary,
            signature: sigText,
            tableEntries: [],
            memberEntries: [],
            subAnchorsCount: 0,
          });
        } else if (km) {
          const name = km[2];
          const calls = new Set<string>();
          collectCallNames(line, calls);
          const opensBrace = line.includes('{') && !line.includes('}');
          const eqIdx = line.indexOf('=');
          const afterEq = eqIdx >= 0 ? line.slice(eqIdx + 1) : '';
          const opensBracket = afterEq.includes('[') && !afterEq.includes(']');
          if (opensBrace || opensBracket) {
            active.push({
              name,
              kind: 'const',
              exported: true,
              startLine: lineNo,
              entryDepth: depthBefore,
              entryBracketDepth: bracketBefore,
              tracksBracket: opensBracket && !opensBrace,
              calls,
              docSummary,
              signature: sigText,
              tableEntries: [],
              memberEntries: [],
              subAnchorsCount: 0,
            });
          } else {
            calls.delete(name);
            symbols.push({
              name,
              kind: 'const',
              exported: true,
              startLine: lineNo,
              endLine: lineNo,
              span: `${normPath}:${lineNo}-${lineNo}`,
              calls: Array.from(calls).sort(compareCodeUnit),
              ...(docSummary ? { docSummary } : {}),
              ...(sigText ? { signature: sigText } : {}),
            });
          }
        } else if (tsm) {
          active.push({
            name: tsm[2].slice(0, 64),
            kind: 'test',
            exported: false,
            startLine: lineNo,
            entryDepth: depthBefore,
            entryBracketDepth: bracketBefore,
            tracksBracket: false,
            calls: new Set(),
            docSummary,
            signature: sigText,
            tableEntries: [],
            memberEntries: [],
            subAnchorsCount: 0,
          });
        }
      }
    }

    if (active.length > 0 && !state.inBlockComment) {
      const top = active[active.length - 1];
      collectCallNames(line, top.calls);
      if (top.kind === 'const' && lineNo > top.startLine) {
        parseConstTableLine(line, top.tableEntries);
      } else if ((top.kind === 'interface' || top.kind === 'class' || top.kind === 'enum') && lineNo > top.startLine) {
        parseMemberPreviewLine(line, top.kind, top.memberEntries);
      } else if (top.kind === 'function' && top.exported && lineNo > top.startLine && top.subAnchorsCount < 20) {
        const tmSub = SUB_TOOL_NAME_RE.exec(line);
        const subLabel = tmSub?.[1];
        if (subLabel) {
          top.subAnchorsCount += 1;
          symbols.push({
            name: `${top.name}::${subLabel}`,
            kind: 'const',
            exported: false,
            startLine: lineNo,
            endLine: lineNo,
            span: `${normPath}:${lineNo}-${lineNo}`,
            calls: [],
            docSummary: `Sub-anchor inside ${top.name} (${normPath}:${lineNo})`,
            signature: clipDocSummary(trimmed, 140),
          });
        }
      }
    }

    scanLineDynamicWiring(line, state.inBlockComment, dynamicReasonSet);
    const bDelta = updateBracketDelta(line, state);
    const delta = updateBraceDelta(line, state);
    depth = Math.max(0, depth + delta);
    bracketDepth = Math.max(0, bracketDepth + bDelta);

    while (active.length > 0) {
      const top = active[active.length - 1];
      if (top.tracksBracket) {
        if (lineNo > top.startLine && bracketDepth <= top.entryBracketDepth && depth <= top.entryDepth) {
          finalizeTop(lineNo);
        } else {
          break;
        }
      } else if (lineNo > top.startLine && depth <= top.entryDepth) {
        finalizeTop(lineNo);
      } else if (lineNo === top.startLine && delta === 0 && (trimmed.endsWith(';') || trimmed.endsWith('{}'))) {
        finalizeTop(lineNo);
      } else {
        break;
      }
    }

    if (nl === -1) break;
  }

  flushPendingStatement();
  while (active.length > 0) {
    finalizeTop(lineNo);
  }

  const dynamicReasons = Array.from(dynamicReasonSet).sort(compareCodeUnit);
  const isTestFile = TEST_FILE_RE.test(normPath);

  return {
    relPath: normPath,
    lineCount: lineNo,
    imports,
    symbols,
    ...(intentSummary ? { intentSummary } : {}),
    ...(isTestFile ? { isTestFile: true } : {}),
    ...(dynamicReasons.length > 0 ? { dynamicSuspect: true, dynamicReasons } : {}),
  };
}

function isContainedInsideRoot(rootReal: string, candidatePath: string): boolean {
  try {
    const candidateReal = fs.realpathSync(candidatePath);
    const rel = path.relative(rootReal, candidateReal);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  } catch {
    return false;
  }
}

function collectSourceFiles(
  rootDir: string,
  rootReal: string,
  currentDir: string,
  out: string[],
  maxFiles: number,
  visitedDirs: Set<string>,
): void {
  if (out.length >= maxFiles || !fs.existsSync(currentDir)) return;
  if (!isContainedInsideRoot(rootReal, currentDir)) return;
  let dirReal: string;
  try {
    dirReal = fs.realpathSync(currentDir);
  } catch {
    return;
  }
  if (visitedDirs.has(dirReal)) return;
  visitedDirs.add(dirReal);
  const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
  for (const entry of entries) {
    if (out.length >= maxFiles) return;
    if (EXCLUDED_DIRS.has(entry.name) || EXCLUDED_FILES.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    let lst: fs.Stats;
    try {
      lst = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (lst.isSymbolicLink() && !isContainedInsideRoot(rootReal, full)) {
      continue;
    }
    if (entry.isDirectory() || (lst.isSymbolicLink() && fs.statSync(full).isDirectory())) {
      collectSourceFiles(rootDir, rootReal, full, out, maxFiles, visitedDirs);
    } else if ((entry.isFile() || lst.isSymbolicLink()) && SOURCE_EXT_RE.test(entry.name)) {
      if (!isContainedInsideRoot(rootReal, full)) continue;
      out.push(normalizeRelPath(path.relative(rootDir, full)));
    }
  }
}

function discoverDefaultIncludeRoots(repoRoot: string): string[] {
  const roots = new Set<string>();
  const packagesDir = path.join(repoRoot, 'packages');
  if (fs.existsSync(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name))) {
      if (!entry.isDirectory()) continue;
      const srcDir = path.join(packagesDir, entry.name, 'src');
      if (fs.existsSync(srcDir)) roots.add(`packages/${entry.name}/src`);
    }
  }
  const appsDir = path.join(repoRoot, 'apps');
  if (fs.existsSync(appsDir)) {
    for (const entry of fs.readdirSync(appsDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name))) {
      if (!entry.isDirectory() || EXCLUDED_DIRS.has(entry.name)) continue;
      roots.add(`apps/${entry.name}`);
    }
  }
  for (const genericRoot of ['src', 'lib', 'scripts', 'tests', 'test']) {
    if (fs.existsSync(path.join(repoRoot, genericRoot))) {
      roots.add(genericRoot);
    }
  }
  return Array.from(roots).sort(compareCodeUnit);
}

/**
 * Indexes repository source files into Odin cards (`MOD` + `TEC`), directional links
 * (`imports`, `exports`, `calls`, `tests`), and a populated `FactArena` with exact
 * `file:line` spans under the 96 MB heap profile and Heimdall observer isolation.
 */
export function indexRepositoryWithAstEar(options: AstEarIndexOptions): AstEarIndexResult {
  const repoRoot = path.resolve(options.repoRoot);
  const maxFiles = Math.max(1, Math.min(2000, Math.trunc(options.maxFiles ?? 500)));
  const includeTests = options.includeTests !== false;
  const includeRoots = options.includeRoots ?? discoverDefaultIncludeRoots(repoRoot);
  const sealedSet = new Set((options.sealedPaths ?? []).map((p) => normalizeRelPath(p)));

  let repoRootReal = repoRoot;
  try {
    repoRootReal = fs.realpathSync(repoRoot);
  } catch {
    repoRootReal = repoRoot;
  }
  const visitedDirs = new Set<string>();
  const relFilesSet = new Set<string>();
  const relFiles: string[] = [];
  for (const relRoot of includeRoots) {
    const abs = path.resolve(repoRoot, relRoot);
    if (!isContainedInsideRoot(repoRootReal, abs)) continue;
    const local: string[] = [];
    collectSourceFiles(repoRoot, repoRootReal, abs, local, maxFiles - relFiles.length, visitedDirs);
    for (const f of local) {
      if (!includeTests && TEST_FILE_RE.test(f)) continue;
      if (relFilesSet.has(f)) continue;
      relFilesSet.add(f);
      relFiles.push(f);
    }
  }
  relFiles.sort(compareCodeUnit);

  const files: SourceFileAstSummary[] = [];
  const fileNuidByPath = new Map<string, string>();
  const exportedSymbolNuidByName = new Map<string, string>();
  const cards: CoreCardRecord[] = [];
  const links: CoreLinkRecord[] = [];
  const symbols = new CognitiveSymbolTable();
  const arena = new FactArena({ symbols, initialCapacity: Math.max(512, relFiles.length * 8) });
  const kLineCount = symbols.internKey('line_count');
  const kStartLine = symbols.internKey('start_line');
  const kEndLine = symbols.internKey('end_line');
  const kSpan = symbols.internKey('span');
  const kKind = symbols.internKey('symbol_kind');
  let arenaFactCount = 0;

  const isSealedFile = (relPath: string): boolean => {
    if (sealedSet.has(relPath)) return true;
    for (const prefix of sealedSet) {
      if (prefix && relPath.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < relFiles.length; i += 1) {
    const relPath = relFiles[i];
    const abs = path.join(repoRoot, relPath);
    let source = '';
    try {
      source = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const summary = extractSourceFileAst(relPath, source);
    files.push(summary);

    const fileNuid = `ODIN-MOD-AST_${slugToken(relPath)}_${i}`;
    fileNuidByPath.set(relPath, fileNuid);
    const sealed = isSealedFile(relPath);
    const modSummaryText = summary.intentSummary
      ? `${summary.intentSummary} (${relPath}, ${summary.lineCount} lines, ${summary.symbols.length} symbols)`
      : `${relPath} (${summary.lineCount} lines, ${summary.symbols.length} symbols)`;
    const boundary = sealed
      ? {
          state: 'sealed' as const,
          epistemicPermMilli: 0,
          causalPermMilli: 0,
          kineticPermMilli: 0,
          physicalPermMilli: 0,
          clearance: 'author-only' as const,
          summaryDigest: 'Sealed module',
        }
      : {
          state: 'open' as const,
          ...defaultPermsForBoundaryState('open'),
          clearance: 'public' as const,
          summaryDigest: modSummaryText.slice(0, 220),
        };

    const modTags = [
      'ast-ear',
      'module',
      ...(summary.isTestFile ? ['test-file'] : []),
      ...(summary.dynamicSuspect ? ['dynamic-suspect'] : []),
    ];

    cards.push({
      id: fileNuid,
      nuid: fileNuid,
      title: relPath,
      type: 'MOD',
      sig: 'MOD',
      tags: modTags,
      content: sealed
        ? 'Sealed module source.'
        : summary.intentSummary
          ? `Source module ${relPath} (${summary.lineCount} lines).\nIntent: ${summary.intentSummary}`
          : `Source module ${relPath} (${summary.lineCount} lines).`,
      fields: {
        file_path: relPath,
        line_count: summary.lineCount,
        start_line: 1,
        end_line: summary.lineCount,
        span: `${relPath}:1-${summary.lineCount}`,
        summary: sealed ? 'Sealed module' : modSummaryText.slice(0, 400),
        ...(!sealed && summary.intentSummary ? { intent: summary.intentSummary } : {}),
        ...(!sealed && summary.dynamicSuspect && summary.dynamicReasons
          ? { dynamic_reasons: [...summary.dynamicReasons] }
          : {}),
      },
      boundary,
      version: 1,
    });

    const fEnt = symbols.internEntity(fileNuid);
    const vis = sealed ? FactVisibilityCode.AUTHOR_ONLY : FactVisibilityCode.PUBLIC;
    arena.setFact(fEnt, kLineCount, FactKind.MILLI, summary.lineCount, { visibility: vis });
    arena.setFact(fEnt, kStartLine, FactKind.MILLI, 1, { visibility: vis });
    arena.setFact(fEnt, kEndLine, FactKind.MILLI, summary.lineCount, { visibility: vis });
    arena.setFact(fEnt, kSpan, FactKind.SYMBOL, symbols.internSymbol(`${relPath}:1-${summary.lineCount}`), { visibility: vis });
    arenaFactCount += 4;

    for (let s = 0; s < summary.symbols.length; s += 1) {
      const sym = summary.symbols[s];
      if (!includeTests && sym.kind === 'test') continue;
      const symNuid = `ODIN-TEC-SYM_${slugToken(sym.name)}_${i}_${s}`;
      if (sym.exported && !exportedSymbolNuidByName.has(sym.name)) {
        exportedSymbolNuidByName.set(sym.name, symNuid);
      }
      const callsPreview = !sealed && sym.calls.length > 0 ? sym.calls.slice(0, 6).join(', ').slice(0, 120) : '';
      const symContentLines = sealed
        ? ['Sealed symbol.']
        : [
            `${sym.kind} ${sym.name} at ${sym.span}`,
            ...(sym.signature ? [`Signature: ${sym.signature}`] : []),
            ...(sym.docSummary ? [`Summary: ${sym.docSummary}`] : []),
            ...(sym.membersPreview ? [`Members: ${sym.membersPreview}`] : []),
            ...(callsPreview ? [`Calls: ${callsPreview}`] : []),
            ...(sym.constTableSummary ? [`Entries: ${sym.constTableSummary}`] : []),
          ];
      const symSummaryText = sealed
        ? 'Sealed symbol'
        : sym.docSummary
          ? `${sym.kind} ${sym.name}: ${sym.docSummary}`.slice(0, 400)
          : sym.membersPreview
            ? `${sym.kind} ${sym.name} { ${sym.membersPreview} }`.slice(0, 400)
            : sym.constTableSummary
              ? `${sym.kind} ${sym.name} [${sym.constTableSummary}]`.slice(0, 400)
              : `${sym.kind} ${sym.name} (${sym.span})`;
      cards.push({
        id: symNuid,
        nuid: symNuid,
        title: `${sym.name} (${relPath}:${sym.startLine})`,
        type: 'TEC',
        sig: 'TEC',
        tags: ['ast-ear', sym.kind, ...(sym.exported ? ['exported'] : [])],
        parentPlaceNuid: fileNuid,
        content: symContentLines.join('\n'),
        fields: {
          file_path: relPath,
          symbol_name: sym.name,
          symbol_kind: sym.kind,
          exported: sym.exported,
          start_line: sym.startLine,
          end_line: sym.endLine,
          span: sym.span,
          summary: symSummaryText,
          ...(!sealed && sym.docSummary ? { doc_summary: sym.docSummary } : {}),
          ...(!sealed && sym.signature ? { signature: sym.signature } : {}),
          ...(!sealed && sym.membersPreview ? { members_preview: sym.membersPreview } : {}),
          ...(!sealed && callsPreview ? { calls_preview: callsPreview } : {}),
          ...(!sealed && sym.constTableSummary ? { const_table_summary: sym.constTableSummary } : {}),
        },
        boundary: sealed
          ? {
              state: 'sealed',
              epistemicPermMilli: 0,
              causalPermMilli: 0,
              kineticPermMilli: 0,
              physicalPermMilli: 0,
              clearance: 'author-only',
              summaryDigest: 'Sealed symbol',
            }
          : {
              state: 'open',
              ...defaultPermsForBoundaryState('open'),
              clearance: 'public',
              summaryDigest: symSummaryText.slice(0, 220),
            },
        version: 1,
      });

      const sEnt = symbols.internEntity(symNuid);
      arena.setFact(sEnt, kStartLine, FactKind.MILLI, sym.startLine, { visibility: vis });
      arena.setFact(sEnt, kEndLine, FactKind.MILLI, sym.endLine, { visibility: vis });
      arena.setFact(sEnt, kSpan, FactKind.SYMBOL, symbols.internSymbol(sym.span), { visibility: vis });
      arena.setFact(sEnt, kKind, FactKind.SYMBOL, symbols.internSymbol(sym.kind), { visibility: vis });
      arenaFactCount += 4;

      links.push({
        id: `ast-exp-${i}-${s}`,
        sourceNuid: fileNuid,
        targetNuid: symNuid,
        relationshipType: sym.exported ? 'exports' : 'defines',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 900,
        ...(sealed ? { isSecret: true } : {}),
      });
    }
  }

  // Second pass: resolve deduplicated relative import/reexport edges, depends_on edges, and call/test edges
  let linkSeq = 0;
  const seenImpKeys = new Set<string>();
  const seenDepKeys = new Set<string>();
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const fileNuid = fileNuidByPath.get(file.relPath);
    if (!fileNuid) continue;
    const baseDir = path.posix.dirname(file.relPath);
    const sealedFile = isSealedFile(file.relPath);

    for (const imp of file.imports) {
      if (!imp.specifier.startsWith('.')) continue;
      const joined = normalizeRelPath(path.posix.normalize(path.posix.join(baseDir, imp.specifier)));
      const candidates = [
        joined,
        `${joined}.ts`,
        `${joined}.tsx`,
        `${joined}.js`,
        `${joined}.mjs`,
        `${joined.replace(/\.js$/i, '.ts')}`,
        `${joined}/index.ts`,
        `${joined}/index.js`,
      ];
      const hit = candidates.find((c) => fileNuidByPath.has(c));
      if (!hit) continue;
      const tgtFileNuid = fileNuidByPath.get(hit)!;
      if (tgtFileNuid === fileNuid) continue;
      const relType = imp.kind === 'reexport' ? 'reexports' : 'imports';
      const impKey = `${fileNuid}|${tgtFileNuid}|${relType}`;
      if (!seenImpKeys.has(impKey)) {
        seenImpKeys.add(impKey);
        linkSeq += 1;
        links.push({
          id: `ast-imp-${linkSeq}`,
          sourceNuid: fileNuid,
          targetNuid: tgtFileNuid,
          relationshipType: relType,
          direction: 'forward',
          axis: 'causal',
          weightMilli: 800,
          ...(sealedFile || isSealedFile(hit) ? { isSecret: true } : {}),
        });
      }
      const depKey = `${fileNuid}|${tgtFileNuid}`;
      if (!seenDepKeys.has(depKey)) {
        seenDepKeys.add(depKey);
        linkSeq += 1;
        links.push({
          id: `ast-dep-${linkSeq}`,
          sourceNuid: fileNuid,
          targetNuid: tgtFileNuid,
          relationshipType: 'depends_on',
          direction: 'forward',
          axis: 'compositional',
          weightMilli: 750,
          ...(sealedFile || isSealedFile(hit) ? { isSecret: true } : {}),
        });
      }
    }

    for (let s = 0; s < file.symbols.length; s += 1) {
      const sym = file.symbols[s];
      if (!includeTests && sym.kind === 'test') continue;
      const symNuid = `ODIN-TEC-SYM_${slugToken(sym.name)}_${i}_${s}`;
      const seenTargets = new Set<string>();
      for (const callee of sym.calls) {
        const tgtNuid = exportedSymbolNuidByName.get(callee);
        if (!tgtNuid || tgtNuid === symNuid || seenTargets.has(tgtNuid)) continue;
        seenTargets.add(tgtNuid);
        linkSeq += 1;
        links.push({
          id: `ast-call-${linkSeq}`,
          sourceNuid: symNuid,
          targetNuid: tgtNuid,
          relationshipType: sym.kind === 'test' ? 'tests' : 'calls',
          direction: 'forward',
          axis: 'causal',
          weightMilli: 700,
          ...(sealedFile ? { isSecret: true } : {}),
        });
      }
    }
  }

  const engine = options.engine ?? createEngine();
  const world = engine.store.getWorld('default');
  for (const card of cards) {
    world.cards.set(card.nuid, card);
  }
  for (const link of links) {
    world.links.push(link);
  }

  return {
    fileCount: files.length,
    symbolCount: cards.length - files.length,
    linkCount: links.length,
    arenaFactCount,
    files,
    cards,
    links,
    symbols,
    arena,
    engine,
  };
}
