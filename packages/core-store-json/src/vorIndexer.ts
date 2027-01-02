// @target: /packages/core-store-json/src/vorIndexer.ts [new file] | @lang: typescript | @theory: Single-Pass Lexical Scanning & Self-Referential Knowledge Indexing
// @intent: Vor — Deterministically index exe-ctrl-SYD/ODIN source files into CoreCardRecords, directional CoreLinkRecords, and FactArena entries with exact file:line spans under the 96 MB heap profile and Heimdall observer isolation.

import fs from 'node:fs'; import { createHash } from 'node:crypto'; import os from 'node:os';
import path from 'node:path';
import { createFileJournalSpillPort } from './odrerirBlobStore.js'; import { goExtractor, pythonExtractor } from './vorLanguageExtractors.js'; import { cExtractor, discoverDefaultCIncludeDirs, extractCFileAst, extractCIncludeSpecifiers, resolveCIncludeOnDisk } from './vorCExtractor.js';
import { extractSeamsFromConfig, extractSeamsFromSource, isAllowedConfigFile, isSecretConfigFile, readVorSeamExtractMeta, reattachVorSeamExtractMeta, type VorSeamRecord } from './vorCrossServiceSeams.js';
import {
  CognitiveSymbolTable,
  FactArena,
  FactKind,
  FactVisibilityCode,
  LexicalOverlayView,
  compareCodeUnit,
  createEngine,
  defaultPermsForBoundaryState,
  isContainerBoundaryVisibleToObserver,
  listPantheonOrganAliases,
  matchPantheonEntryToModulePaths,
  PANTHEON_MANIFEST,
  toAsciiLower as coreToAsciiLower,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type FieldVisibility,
  type LexicalOverlayLayer,
  type LexicalRegisterPolarity,
  type LexicalSynsetNode,
  type LoreEngineInstance,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
export const VOR_CODENAME = 'Vor';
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
  readonly membersPreview?: string; readonly bases?: readonly string[]; readonly isStatic?: boolean; readonly visibility?: 'public' | 'static'; readonly qualifiedName?: string; readonly isOpsTable?: boolean; readonly configGuards?: readonly string[]; readonly callConfigGuards?: Readonly<Record<string, readonly string[]>>; readonly opsCalls?: readonly string[]; readonly testAssertionsSummary?: string;
}

export interface AstImportRecord {
  readonly specifier: string;
  readonly line: number;
  readonly kind: 'import' | 'reexport'; readonly importedNames?: readonly string[]; readonly exportedAliases?: Readonly<Record<string, string>>; readonly namespaceAlias?: string; readonly isWildcard?: boolean;
}

export interface SourceFileAstSummary {
  readonly relPath: string;
  readonly lineCount: number;
  readonly imports: readonly AstImportRecord[];
  readonly symbols: readonly AstSymbolRecord[];
  readonly intentSummary?: string; readonly isTestFile?: boolean; readonly dynamicSuspect?: boolean; readonly dynamicReasons?: readonly string[]; readonly localExports?: readonly string[]; readonly externDecls?: readonly string[]; readonly headerPrototypes?: readonly string[]; readonly symbolsTruncated?: boolean; readonly symbolsKept?: number; readonly symbolsSeen?: number;
}

export interface AstCallEdge {
  readonly fromSpan: string;
  readonly toSymbol: string;
  readonly kind: 'calls' | 'tests';
}

export interface VorIndexOptions {
  readonly repoRoot: string;
  readonly includeRoots?: readonly string[]; readonly includeExcludedDirs?: readonly string[];
  readonly sealedPaths?: readonly string[];
  readonly engine?: LoreEngineInstance;
  readonly maxFiles?: number;
  readonly includeTests?: boolean;
  readonly scope?: string; readonly serviceBox?: string; readonly followIncludes?: boolean; readonly includeSearchPaths?: readonly string[]; readonly headerCacheDir?: string; readonly skipEngine?: boolean; readonly skipArena?: boolean; readonly skipFilesSummary?: boolean; readonly onFileSummary?: (summary: SourceFileAstSummary) => void; readonly skipLinksArray?: boolean; readonly onLink?: (link: CoreLinkRecord) => void; readonly onUnresolvedCall?: (rec: { readonly sourceNuid: string; readonly targetSymbol: string; readonly relationshipType: 'calls' | 'tests'; readonly isSecret: boolean; readonly configGuards?: readonly string[] }) => void; readonly onOpsCall?: (rec: { readonly sourceNuid: string; readonly opsSlot: string; readonly isSecret: boolean; readonly configGuards?: readonly string[] }) => void; readonly onOverflowSymbol?: (rec: { readonly relPath: string; readonly isSecret: boolean; readonly symbol: AstSymbolRecord }) => void; readonly onOverflowSeam?: (rec: { readonly relPath: string; readonly isSecret: boolean; readonly seam: VorSeamRecord }) => void; readonly includeNuidMigrationMap?: boolean; readonly onFileContentHash?: (relPath: string, contentSha256: string, sealed: boolean) => void; readonly onlyFiles?: ReadonlySet<string>; readonly skipConfigScan?: boolean; readonly includeDocs?: boolean;
}
export interface VorIndexResult {
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly linkCount: number;
  readonly arenaFactCount: number;
  readonly includeRoots: readonly string[]; readonly truncatedByCap: boolean; readonly skippedSecretFilesCount?: number; readonly skippedExcludedDirs?: readonly string[]; readonly emptyScanHint?: string; readonly truncatedSymbolFilesCount?: number; readonly truncatedSeamFilesCount?: number; readonly nuidMigrationMap?: Readonly<Record<string, string>>; readonly docFileCount?: number; readonly docSectionCount?: number;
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

for (const _extraDir of ['__pycache__', '.venv', 'venv', '.pytest_cache', '.mypy_cache', 'vendor', 'target', 'build', 'out', 'third_party']) {
  EXCLUDED_DIRS.add(_extraDir);
}

const SOURCE_EXT_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|c|cc|cpp|cxx|h|hh|hpp|hxx)$/i;
const TEST_FILE_RE = /(?:^|\/)(?:__tests__\/.*|selftests\/.*\.c|[^/]+\.(?:test|spec)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)|[^/]+[-_]test\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|c)|test_[^/]+\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|c)|[^/]*kunit[^/]*\.c)$/i;
const IMPORT_FROM_RE = /^\s*import\b[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/;
const SIDE_EFFECT_IMPORT_RE = /^\s*import\s*['"]([^'"]+)['"]/;
const REEXPORT_FROM_RE = /^\s*export\b[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/;
const FN_DECL_RE = /^\s*(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[(<]/;
const CLASS_DECL_RE = /^\s*(export\s+)?(default\s+)?(abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const IFACE_DECL_RE = /^\s*(export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const TYPE_DECL_RE = /^\s*(export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=|<)/;
const ENUM_DECL_RE = /^\s*(export\s+)?(const\s+)?enum\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const CONST_DECL_RE = /^\s*(export\s+)(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/;
const TEST_DECL_RE = /^\s*(?:await\s+)?(?:test|it)(?:\.(?:only|skip|todo|concurrent))?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/;
const DESCRIBE_DECL_RE = /^\s*(?:await\s+)?(?:describe|suite)(?:\.(?:only|skip|concurrent))?\s*\(\s*(['"`])/;
const TEST_ASSERT_METHOD_RE = /\bassert\.([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
const TEST_FIELD_ACCESS_RE = /\b(?:fields|stats)\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
const TEST_UPPER_CODE_RE = /['"`]([A-Z][A-Z0-9_]{3,32})['"`]/g;
const CALL_TOKEN_RE = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;

export interface CallsPreviewResult {
  readonly preview: string;
  readonly totalCount: number;
  readonly truncated: boolean;
}

/**
 * Formats a bounded comma-separated call preview strictly on identifier boundaries
 * (never slicing mid-identifier) and returns accurate truncation metadata.
 */
export function formatCallsPreview(
  calls: readonly string[],
  maxItems = 6,
  maxChars = 120,
): CallsPreviewResult {
  const totalCount = calls.length;
  if (totalCount === 0) {
    return { preview: '', totalCount: 0, truncated: false };
  }
  const itemLimit = Math.max(0, Math.min(totalCount, Math.trunc(maxItems)));
  const charLimit = Math.max(0, Math.trunc(maxChars));
  let preview = '';
  let emittedItems = 0;
  for (let i = 0; i < itemLimit; i += 1) {
    const item = String(calls[i] ?? '').trim();
    if (!item) continue;
    const candidateLen = preview.length === 0 ? item.length : preview.length + 2 + item.length;
    if (candidateLen > charLimit) {
      break;
    }
    preview = preview.length === 0 ? item : `${preview}, ${item}`;
    emittedItems += 1;
  }
  return {
    preview,
    totalCount,
    truncated: emittedItems < totalCount,
  };
}

const TEST_ASSERTIONS_MAX_ITEMS = 12;
const TEST_ASSERTIONS_MAX_CHARS = 160;

function collectTestAssertionTokens(line: string, out: Set<string>): void {
  if (out.size >= 32) return;
  TEST_ASSERT_METHOD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TEST_ASSERT_METHOD_RE.exec(line)) !== null) {
    if (out.size >= 32) return;
    out.add(`assert.${m[1]}`);
  }
  TEST_FIELD_ACCESS_RE.lastIndex = 0;
  while ((m = TEST_FIELD_ACCESS_RE.exec(line)) !== null) {
    if (out.size >= 32) return;
    out.add(m[0]);
  }
  TEST_UPPER_CODE_RE.lastIndex = 0;
  while ((m = TEST_UPPER_CODE_RE.exec(line)) !== null) {
    if (out.size >= 32) return;
    out.add(m[1]);
  }
}

function formatTestAssertionsSummary(tokens: ReadonlySet<string> | undefined): string | undefined {
  if (!tokens || tokens.size === 0) return undefined;
  const sorted = Array.from(tokens).sort(compareCodeUnit);
  let out = '';
  let emitted = 0;
  for (let i = 0; i < sorted.length && emitted < TEST_ASSERTIONS_MAX_ITEMS; i += 1) {
    const tok = sorted[i];
    const nextLen = out.length === 0 ? tok.length : out.length + 2 + tok.length;
    if (nextLen > TEST_ASSERTIONS_MAX_CHARS) break;
    out = out.length === 0 ? tok : `${out}, ${tok}`;
    emitted += 1;
  }
  return out || undefined;
}

interface JsScanState {
  inBlockComment: boolean;
  inTemplate: boolean;
  templateExprDepths: number[];
}

function updateJsDelimiterDeltas(
  line: string,
  state: JsScanState,
): { braceDelta: number; bracketDelta: number } {
  let braceDelta = 0;
  let bracketDelta = 0;
  let inSingle = false;
  let inDouble = false;
  let inRegex = false;
  let inRegexClass = false;
  let inBlock = state.inBlockComment;
  let inTemplate = state.inTemplate;
  const tplDepths = state.templateExprDepths;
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
    if (inTemplate) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '`') {
        inTemplate = false;
        lastSigChar = '`';
        lastWord = '';
        curWord = '';
        continue;
      }
      if (ch === '$' && next === '{') {
        tplDepths.push(0);
        inTemplate = false;
        lastSigChar = '{';
        lastWord = '';
        curWord = '';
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
    if (ch === '{') {
      if (tplDepths.length > 0) {
        tplDepths[tplDepths.length - 1] += 1;
      } else {
        braceDelta += 1;
      }
    } else if (ch === '}') {
      if (tplDepths.length > 0) {
        const topIdx = tplDepths.length - 1;
        if (tplDepths[topIdx] > 0) {
          tplDepths[topIdx] -= 1;
        } else {
          tplDepths.pop();
          inTemplate = true;
        }
      } else {
        braceDelta -= 1;
      }
    } else if (ch === '[') {
      if (tplDepths.length === 0) bracketDelta += 1;
    } else if (ch === ']') {
      if (tplDepths.length === 0) bracketDelta -= 1;
    }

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
  state.inBlockComment = inBlock;
  state.inTemplate = inTemplate;
  return { braceDelta, bracketDelta };
}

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

function readAliasList(card: CoreCardRecord): string[] {
  const raw = card.fields?.aliases;
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      const s = String(item ?? '').trim();
      if (s && !out.includes(s)) out.push(s);
    }
    return out;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function attachPantheonOrganAliases(cards: CoreCardRecord[]): void {
  const moduleCards: CoreCardRecord[] = [];
  const modulePaths: string[] = [];
  for (const card of cards) {
    const sig = String(card.sig || card.type || '').trim().toUpperCase();
    if (sig !== 'MOD') continue;
    const fp = typeof card.fields?.file_path === 'string' ? normalizeRelPath(card.fields.file_path) : '';
    if (!fp) continue;
    moduleCards.push(card);
    modulePaths.push(fp);
  }
  for (const entry of PANTHEON_MANIFEST) {
    const aliases = listPantheonOrganAliases(entry);
    if (aliases.length === 0) continue;
    const hits = matchPantheonEntryToModulePaths(entry, modulePaths);
    if (hits.length === 0) continue;
    const hitSet = new Set(hits);
    for (const card of moduleCards) {
      const fp = typeof card.fields?.file_path === 'string' ? normalizeRelPath(card.fields.file_path) : '';
      if (!hitSet.has(fp)) continue;
      if (!card.fields) card.fields = {};
      const merged = readAliasList(card);
      for (const alias of aliases) {
        if (!merged.includes(alias)) merged.push(alias);
      }
      card.fields.aliases = merged;
      card.fields.pantheon_organ = entry.norseName;
    }
  }
}

function slugToken(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'NODE';
}

export function normalizeRepoScope(rawScope: string): string {
  return toAsciiLower(String(rawScope ?? '').trim())
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const DEFAULT_VOR_MAX_FILES = 500;
export const HARD_VOR_MAX_FILES = 100_000;
export const VOR_INDEXER_VERSION = 2;

export function buildLegacyFileNuid(relPath: string, fileIndex: number, scope?: string): string {
  const normPath = normalizeRelPath(relPath);
  const rawScope = typeof scope === 'string' ? scope.trim() : '';
  const scopeSlug = rawScope ? slugToken(rawScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  return `ODIN-MOD-AST_${scopePrefix}${slugToken(normPath)}_${Math.max(0, Math.trunc(fileIndex))}`;
}

export function qualifyStaticSymbolName(repoRelPath: string, name: string): string {
  return `static:${normalizeRelPath(repoRelPath)}:${name}`;
}

function isCCppExtLower(extLower: string): boolean {
  return (
    extLower === '.c' ||
    extLower === '.h' ||
    extLower === '.cc' ||
    extLower === '.cpp' ||
    extLower === '.cxx' ||
    extLower === '.hh' ||
    extLower === '.hpp' ||
    extLower === '.hxx'
  );
}

export function buildLegacySymbolNuid(
  symbolName: string,
  fileIndex: number,
  symbolIndex: number,
  scope?: string,
): string {
  const rawScope = typeof scope === 'string' ? scope.trim() : '';
  const scopeSlug = rawScope ? slugToken(rawScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  return `ODIN-TEC-SYM_${scopePrefix}${slugToken(symbolName)}_${Math.max(0, Math.trunc(fileIndex))}_${Math.max(0, Math.trunc(symbolIndex))}`;
}

export function buildStableFileNuid(relPath: string, scope?: string): string {
  const normPath = normalizeRelPath(relPath);
  const rawScope = typeof scope === 'string' ? scope.trim() : '';
  const scopeSlug = rawScope ? slugToken(rawScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  const hash12 = createHash('sha256')
    .update(`${rawScope}\0MOD\0${normPath}`, 'utf8')
    .digest('hex')
    .slice(0, 12);
  return `ODIN-MOD-AST_${scopePrefix}${slugToken(normPath)}_${hash12}`;
}

export function buildStableSymbolNuid(
  relPath: string,
  symbolName: string,
  symbolKind: AstSymbolKind | string,
  ordinal = 0,
  scope?: string,
): string {
  const normPath = normalizeRelPath(relPath);
  const rawScope = typeof scope === 'string' ? scope.trim() : '';
  const scopeSlug = rawScope ? slugToken(rawScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  const kindSlug = slugToken(String(symbolKind)).slice(0, 8);
  const hash12 = createHash('sha256')
    .update(`${rawScope}\0TEC\0${normPath}\0${symbolKind}\0${symbolName}`, 'utf8')
    .digest('hex')
    .slice(0, 12);
  const ordSuffix = ordinal > 0 ? `_o${Math.trunc(ordinal)}` : '';
  return `ODIN-TEC-SYM_${scopePrefix}${slugToken(symbolName)}_${kindSlug}_${hash12}${ordSuffix}`;
}

export function buildStableLinkId(
  linkPrefix: string,
  tag: string,
  sourceNuid: string,
  relationshipType: string,
  targetNuid: string,
): string {
  const hash12 = createHash('sha256')
    .update(`${sourceNuid}\0${relationshipType}\0${targetNuid}`, 'utf8')
    .digest('hex')
    .slice(0, 12);
  return `${linkPrefix}ast-${tag}-${hash12}`;
}

export function migrateLegacyCatalogNuids(
  legacyCatalog: {
    readonly files: readonly { readonly filePath: string; readonly nuid: string }[];
    readonly symbols: Readonly<Record<string, readonly { readonly filePath: string; readonly nuid: string }[]>>;
  },
  currentCatalog: {
    readonly files: readonly { readonly filePath: string; readonly nuid: string }[];
    readonly symbols: Readonly<Record<string, readonly { readonly filePath: string; readonly nuid: string }[]>>;
  },
): Record<string, string> {
  const map: Record<string, string> = {};
  const curFilesByPath = new Map<string, string>();
  for (const f of currentCatalog.files) {
    curFilesByPath.set(normalizeRelPath(f.filePath), f.nuid);
  }
  for (const f of legacyCatalog.files) {
    const nextNuid = curFilesByPath.get(normalizeRelPath(f.filePath));
    if (nextNuid && f.nuid !== nextNuid) {
      map[f.nuid] = nextNuid;
    }
  }
  for (const symName of Object.keys(legacyCatalog.symbols).sort(compareCodeUnit)) {
    const oldList = legacyCatalog.symbols[symName];
    const newList = currentCatalog.symbols[symName];
    if (!Array.isArray(oldList) || !Array.isArray(newList)) continue;
    const oldByPath = new Map<string, string[]>();
    for (const e of oldList) {
      const p = normalizeRelPath(e.filePath);
      const arr = oldByPath.get(p) ?? [];
      arr.push(e.nuid);
      oldByPath.set(p, arr);
    }
    const newByPath = new Map<string, string[]>();
    for (const e of newList) {
      const p = normalizeRelPath(e.filePath);
      const arr = newByPath.get(p) ?? [];
      arr.push(e.nuid);
      newByPath.set(p, arr);
    }
    for (const [p, olds] of oldByPath) {
      const news = newByPath.get(p);
      if (!news) continue;
      const limit = Math.min(olds.length, news.length);
      for (let i = 0; i < limit; i += 1) {
        if (olds[i] !== news[i]) {
          map[olds[i]] = news[i];
        }
      }
    }
  }
  return map;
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
const CONST_TABLE_MAX_ENTRIES = 64;
const CONST_TABLE_MAX_CHARS = 3200;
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

const DEFAULT_EXPORT_RE = /^\s*export\s+default\b/;
const IDENT_NAME_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const NAMESPACE_REEXPORT_RE = /^\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/;

function stripJsComments(text: string): string {
  let out = '';
  let quote = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text.charCodeAt(i);
    const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
    if (quote !== 0) {
      out += text[i];
      if (ch === 92 && i + 1 < text.length) {
        out += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = 0;
      i += 1;
      continue;
    }
    if (ch === 47 && next === 47) {
      const nl = text.indexOf('\n', i + 2);
      if (nl === -1) break;
      out += ' ';
      i = nl + 1;
      continue;
    }
    if (ch === 47 && next === 42) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) break;
      out += ' ';
      i = end + 2;
      continue;
    }
    if (ch === 34 || ch === 39 || ch === 96) {
      quote = ch;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function findLastFromClauseIndex(cleaned: string): number {
  let quote = 0;
  let lastIdx = -1;
  for (let i = 0; i <= cleaned.length - 4; i += 1) {
    const ch = cleaned.charCodeAt(i);
    if (quote !== 0) {
      if (ch === 92) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = 0;
      continue;
    }
    if (ch === 34 || ch === 39 || ch === 96) {
      quote = ch;
      continue;
    }
    if (ch === 102 && cleaned.slice(i, i + 4) === 'from') {
      const prev = i > 0 ? cleaned.charCodeAt(i - 1) : 0;
      const prevOk = i === 0 || (!isIdentCharCode(prev) && prev !== 46);
      if (!prevOk) continue;
      const ws = skipWs(cleaned, i + 4);
      const nextCh = ws < cleaned.length ? cleaned.charCodeAt(ws) : 0;
      if (nextCh === 34 || nextCh === 39) {
        lastIdx = i;
      }
    }
  }
  return lastIdx;
}

function parseNamedBraceList(braceContent: string): Array<{ sourceName: string; exportedName: string }> {
  const result: Array<{ sourceName: string; exportedName: string }> = [];
  const parts = braceContent.split(',');
  for (const rawPart of parts) {
    let entry = rawPart.trim();
    if (!entry) continue;
    if (entry.startsWith('type ') || entry.startsWith('type\t')) {
      entry = entry.slice(4).trim();
    }
    if (!entry) continue;
    const asMatch = /\s+as\s+/.exec(entry);
    if (asMatch) {
      const left = entry.slice(0, asMatch.index).trim();
      const right = entry.slice(asMatch.index + asMatch[0].length).trim();
      if (IDENT_NAME_RE.test(left) && IDENT_NAME_RE.test(right)) {
        result.push({ sourceName: left, exportedName: right });
      }
    } else if (IDENT_NAME_RE.test(entry)) {
      result.push({ sourceName: entry, exportedName: entry });
    }
  }
  return result;
}

function parseImportStatementDetails(
  stmtText: string,
  kind: 'import' | 'reexport',
  truncated: boolean,
): Pick<AstImportRecord, 'importedNames' | 'exportedAliases' | 'namespaceAlias' | 'isWildcard'> {
  if (truncated) return { isWildcard: true };
  const cleaned = stripJsComments(stmtText).replace(/\s+/g, ' ').trim();
  const fromIdx = findLastFromClauseIndex(cleaned);
  if (fromIdx < 0) return { isWildcard: true };

  if (kind === 'import') {
    let clause = cleaned.slice(0, fromIdx).trim();
    clause = clause.replace(/^import\s+/, '').trim();
    if (clause.startsWith('type ') || clause.startsWith('type\t')) {
      clause = clause.slice(4).trim();
    }
    if (!clause || clause.includes('*')) return { isWildcard: true };
    const names = new Set<string>();
    const openBrace = clause.indexOf('{');
    const closeBrace = clause.lastIndexOf('}');
    if (openBrace >= 0 && closeBrace > openBrace) {
      const before = clause.slice(0, openBrace).trim().replace(/,+$/, '').trim();
      if (before && IDENT_NAME_RE.test(before)) {
        names.add('default');
      }
      const inside = clause.slice(openBrace + 1, closeBrace);
      for (const item of parseNamedBraceList(inside)) {
        names.add(item.sourceName);
      }
    } else if (IDENT_NAME_RE.test(clause)) {
      names.add('default');
    }
    if (names.size === 0) return { isWildcard: true };
    return { importedNames: Array.from(names).sort(compareCodeUnit) };
  }

  let clause = cleaned.slice(0, fromIdx).trim();
  clause = clause.replace(/^export\s+/, '').trim();
  if (clause.startsWith('type ') || clause.startsWith('type\t')) {
    clause = clause.slice(4).trim();
  }
  const nsMatch = NAMESPACE_REEXPORT_RE.exec(clause);
  if (nsMatch) {
    return { isWildcard: true, namespaceAlias: nsMatch[1] };
  }
  if (clause === '*') {
    return { isWildcard: true };
  }
  const openBrace = clause.indexOf('{');
  const closeBrace = clause.lastIndexOf('}');
  if (openBrace < 0 || closeBrace <= openBrace) {
    return { isWildcard: true };
  }
  const items = parseNamedBraceList(clause.slice(openBrace + 1, closeBrace));
  if (items.length === 0) {
    return { isWildcard: true };
  }
  const aliases: Record<string, string> = Object.create(null);
  const srcNames = new Set<string>();
  for (const item of items) {
    aliases[item.exportedName] = item.sourceName;
    srcNames.add(item.sourceName);
  }
  return {
    importedNames: Array.from(srcNames).sort(compareCodeUnit),
    exportedAliases: aliases,
  };
}

function extractLocalNamedExports(stmtText: string, outSet: Set<string>): void {
  const cleaned = stripJsComments(stmtText).replace(/\s+/g, ' ').trim();
  if (!/^export\s+/.test(cleaned)) return;
  const openBrace = cleaned.indexOf('{');
  const closeBrace = cleaned.lastIndexOf('}');
  if (openBrace < 0 || closeBrace <= openBrace) return;
  for (const item of parseNamedBraceList(cleaned.slice(openBrace + 1, closeBrace))) {
    outSet.add(item.exportedName);
  }
}

/**
 * Single-pass line-oriented AST-Ear extractor returning exact 1-based `startLine`/`endLine`
 * spans for imports, re-exports (including multi-line), exported/top-level declarations,
 * `@intent:` / JSDoc summaries, const-table summaries, and `test(...)` blocks.
 */
function toAsciiLower(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    out += c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : s[i];
  }
  return out;
}

export interface VorRepoContext {
  readonly repoRoot: string;
  readonly workspacePkgs: ReadonlyMap<string, WorkspacePackageEntry>;
  readonly goModulePath: string | null;
  readonly goFilesByDir: ReadonlyMap<string, readonly string[]>;
  readonly cIncludeDirs: readonly string[];
}

export interface VorLanguageExtractor {
  readonly id: 'ts-js' | 'python' | 'go' | 'c';
  readonly extensions: readonly string[];
  extractFile(relPath: string, sourceText: string): SourceFileAstSummary;
  resolveImport?(
    fromRelPath: string,
    specifier: string,
    fileNuidByPath: ReadonlyMap<string, string>,
    ctx: VorRepoContext,
    importedNames?: readonly string[],
  ): string | readonly string[] | null;
}

function readGoModulePath(repoRoot: string): string | null {
  const goModPath = path.join(repoRoot, 'go.mod');
  if (!fs.existsSync(goModPath)) return null;
  try {
    const stat = fs.statSync(goModPath);
    if (stat.size <= 0 || stat.size > 65536) return null;
    const text = fs.readFileSync(goModPath, 'utf8');
    let start = 0;
    while (start <= text.length) {
      const nl = text.indexOf('\n', start);
      const line = (nl === -1 ? text.slice(start) : text.slice(start, nl)).trim();
      start = nl === -1 ? text.length + 1 : nl + 1;
      const m = /^module\s+(\S+)/.exec(line);
      if (m) return m[1];
      if (nl === -1) break;
    }
  } catch {
    return null;
  }
  return null;
}

function maskJsLineCommentsAndStrings(line: string, inBlockComment: boolean): string {
  let out = '';
  let inBlock = inBlockComment;
  let quote = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charCodeAt(i);
    const next = i + 1 < line.length ? line.charCodeAt(i + 1) : 0;
    if (inBlock) {
      if (ch === 42 && next === 47) {
        out += '  ';
        inBlock = false;
        i += 1;
      } else {
        out += ' ';
      }
      continue;
    }
    if (quote !== 0) {
      if (ch === 92 && i + 1 < line.length) {
        out += '  ';
        i += 1;
      } else if (ch === quote) {
        out += ' ';
        quote = 0;
      } else {
        out += ' ';
      }
      continue;
    }
    if (ch === 47 && next === 47) {
      out += ' '.repeat(line.length - i);
      break;
    }
    if (ch === 47 && next === 42) {
      out += '  ';
      inBlock = true;
      i += 1;
      continue;
    }
    if (ch === 39 || ch === 34 || ch === 96) {
      out += ' ';
      quote = ch;
      continue;
    }
    out += line[i];
  }
  return out;
}

function extractTsJsFileAst(relPath: string, sourceText: string): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const localExportSet = new Set<string>();
  const dynamicReasonSet = new Set<string>();
  const state: JsScanState = { inBlockComment: false, inTemplate: false, templateExprDepths: [] };
  const describeEntryDepths: number[] = [];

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
    testAssertions?: Set<string>;
  }[] = [];

  const splitSemicolonStatements = (text: string): string[] => {
    if (!text.includes(';')) return [text];
    const parts: string[] = [];
    let quote = 0;
    let braceDepth = 0;
    let segStart = 0;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text.charCodeAt(i);
      if (quote !== 0) {
        if (ch === 92) {
          i += 1;
          continue;
        }
        if (ch === quote) quote = 0;
        continue;
      }
      if (ch === 34 || ch === 39 || ch === 96) {
        quote = ch;
        continue;
      }
      if (ch === 123) {
        braceDepth += 1;
      } else if (ch === 125 && braceDepth > 0) {
        braceDepth -= 1;
      } else if (ch === 59 && braceDepth === 0) {
        const piece = text.slice(segStart, i).trim();
        if (piece) parts.push(piece);
        segStart = i + 1;
      }
    }
    const tail = text.slice(segStart).trim();
    if (tail) parts.push(tail);
    return parts;
  };

  const emitStatementImports = (
    stmtText: string,
    stmtLine: number,
    truncated: boolean,
    checkLocalExports: boolean,
  ): boolean => {
    let matchedAny = false;
    for (const part of splitSemicolonStatements(stmtText)) {
      if (!part) continue;
      const im = IMPORT_FROM_RE.exec(part) ?? SIDE_EFFECT_IMPORT_RE.exec(part);
      if (im) {
        const details = parseImportStatementDetails(part, 'import', truncated);
        imports.push({ specifier: im[1], line: stmtLine, kind: 'import', ...details });
        matchedAny = true;
        continue;
      }
      const re = REEXPORT_FROM_RE.exec(part);
      if (re) {
        const details = parseImportStatementDetails(part, 'reexport', truncated);
        imports.push({ specifier: re[1], line: stmtLine, kind: 'reexport', ...details });
        matchedAny = true;
        continue;
      }
      if (checkLocalExports && !truncated && /^\s*export\b/.test(part)) {
        extractLocalNamedExports(part, localExportSet);
      }
    }
    return matchedAny;
  };

  const flushPendingStatement = (): void => {
    if (!pendingStatement) return;
    const stmt = pendingStatement;
    pendingStatement = null;
    const truncated =
      stmt.lines >= MULTILINE_IMPORT_MAX_LINES ||
      stmt.text.length >= MULTILINE_IMPORT_MAX_CHARS;
    emitStatementImports(stmt.text, stmt.startLine, truncated, stmt.isExport);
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
    const testAssertionsSummary =
      top.kind === 'test' ? formatTestAssertionsSummary(top.testAssertions) : undefined;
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
      ...(testAssertionsSummary ? { testAssertionsSummary } : {}),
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
    const lineStartInBlockComment = state.inBlockComment;
    const lineStartInTemplate = state.inTemplate;
    const inDescribeTopLevel =
      describeEntryDepths.length > 0 &&
      depthBefore === describeEntryDepths[describeEntryDepths.length - 1] + 1;

    // Capture file-level @intent: header comment
    if (!intentSummary && lineNo <= 20) {
      const intentHit = INTENT_COMMENT_RE.exec(trimmed);
      if (intentHit) {
        intentSummary = clipDocSummary(intentHit[1]);
      }
    }

    // Track preceding JSDoc / header comments cleanly
    if (!lineStartInTemplate && depthBefore === 0 && !pendingStatement) {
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
    } else if (!lineStartInBlockComment && !lineStartInTemplate && inDescribeTopLevel && trimmed && !inJsDoc) {
      const tsmDesc = TEST_DECL_RE.exec(line);
      if (tsmDesc) {
        const docSummary = pendingDocLines.length > 0 ? clipDocSummary(pendingDocLines.join(' ')) : undefined;
        pendingDocLines = [];
        active.push({
          name: tsmDesc[2].slice(0, 64),
          kind: 'test',
          exported: false,
          startLine: lineNo,
          entryDepth: depthBefore,
          entryBracketDepth: bracketBefore,
          tracksBracket: false,
          calls: new Set(),
          docSummary,
          signature: clipDocSummary(trimmed, 240),
          tableEntries: [],
          memberEntries: [],
          subAnchorsCount: 0,
          testAssertions: new Set(),
        });
      } else if (DESCRIBE_DECL_RE.test(line)) {
        describeEntryDepths.push(depthBefore);
      }
    } else if (!lineStartInBlockComment && !lineStartInTemplate && depthBefore === 0 && trimmed && !inJsDoc) {
      const matchedImportOrReexport = emitStatementImports(line, lineNo, false, false);
      if (matchedImportOrReexport) {
        pendingDocLines = [];
      } else if (
        IMPORT_START_RE.test(line) &&
        !EXPORT_DECL_KEYWORD_RE.test(line) &&
        !trimmed.endsWith(';')
      ) {
        if (DEFAULT_EXPORT_RE.test(line)) {
          localExportSet.add('default');
        }
        pendingStatement = {
          text: line,
          startLine: lineNo,
          lines: 1,
          isExport: /^\s*export\b/.test(line),
        };
        pendingDocLines = [];
      } else if (trimmed.endsWith(';') && /^\s*export\s+(?:type\s+)?\{/.test(line)) {
        extractLocalNamedExports(line, localExportSet);
      }

      if (DEFAULT_EXPORT_RE.test(line)) {
        localExportSet.add('default');
      }

      if (!pendingStatement && !matchedImportOrReexport) {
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
            testAssertions: new Set(),
          });
        } else if (DESCRIBE_DECL_RE.test(line)) {
          describeEntryDepths.push(depthBefore);
        }
      }
    }

    if (active.length > 0 && !lineStartInBlockComment && !lineStartInTemplate) {
      const top = active[active.length - 1];
      collectCallNames(line, top.calls);
      if (top.kind === 'test' && top.testAssertions) {
        collectTestAssertionTokens(line, top.testAssertions);
      } else if (top.kind === 'const' && lineNo > top.startLine) {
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

    if (!lineStartInTemplate) {
      scanLineDynamicWiring(line, lineStartInBlockComment, dynamicReasonSet);
    }
    if (!lineStartInBlockComment && !lineStartInTemplate && trimmed) {
      // Mask comments & string interiors without mutating state.inBlockComment (owned by updateJsDelimiterDeltas).
      const codeLine = maskJsLineCommentsAndStrings(line, lineStartInBlockComment);
      // CJS require(...) imports (including destructured bindings) — code context only.
      const reqCallRe = /\brequire\s*\(/g;
      let reqMatch: RegExpExecArray | null;
      while ((reqMatch = reqCallRe.exec(codeLine)) !== null) {
        const afterParen = line.slice(reqMatch.index + reqMatch[0].length);
        const specMatch = /^\s*['"]([^'"]+)['"]\s*\)/.exec(afterParen);
        if (!specMatch) continue;
        const spec = specMatch[1];
        if (!spec) continue;
        const importedNames: string[] = [];
        const beforeReq = codeLine.slice(0, reqMatch.index);
        const destrMatch = /\{\s*([^}]+)\}\s*=\s*$/.exec(beforeReq);
        if (destrMatch) {
          for (const part of destrMatch[1].split(',')) {
            const p = part.trim();
            if (!p) continue;
            const colon = p.indexOf(':');
            const orig = (colon >= 0 ? p.slice(0, colon) : p).trim();
            if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(orig)) importedNames.push(orig);
          }
          importedNames.sort(compareCodeUnit);
        }
        imports.push({
          specifier: spec,
          line: lineNo,
          kind: 'import',
          ...(importedNames.length > 0 ? { importedNames } : {}),
        });
      }
      if (depthBefore === 0) {
        const cjsPropRe = /(?:^|[;\s])(?:module\.)?exports\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g;
        let propMatch: RegExpExecArray | null;
        while ((propMatch = cjsPropRe.exec(codeLine)) !== null) {
          if (propMatch[1] && propMatch[1] !== 'default') localExportSet.add(propMatch[1]);
        }
        const cjsObjMatch = /\bmodule\.exports\s*=\s*\{([^}]*)\}/.exec(codeLine);
        if (cjsObjMatch) {
          for (const part of cjsObjMatch[1].split(',')) {
            const p = part.trim();
            if (!p) continue;
            const colon = p.indexOf(':');
            const key = (colon >= 0 ? p.slice(0, colon) : p).trim();
            if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) && key !== 'default') {
              localExportSet.add(key);
            }
          }
        }
      }
    }
    const { braceDelta: delta, bracketDelta: bDelta } = updateJsDelimiterDeltas(line, state);
    depth = Math.max(0, depth + delta);
    bracketDepth = Math.max(0, bracketDepth + bDelta);
    while (describeEntryDepths.length > 0 && depth <= describeEntryDepths[describeEntryDepths.length - 1]) {
      describeEntryDepths.pop();
    }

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

  for (let i = 0; i < symbols.length; i += 1) {
    const sym = symbols[i];
    if (sym.kind === 'test') continue;
    if (sym.exported || localExportSet.has(sym.name)) {
      symbols[i] = { ...sym, exported: true, visibility: 'public' };
    } else {
      symbols[i] = {
        ...sym,
        exported: false,
        isStatic: true,
        visibility: 'static',
        qualifiedName: qualifyStaticSymbolName(normPath, sym.name),
      };
    }
  }

  const dynamicReasons = Array.from(dynamicReasonSet).sort(compareCodeUnit);
  const localExports = Array.from(localExportSet).sort(compareCodeUnit);
  const isTestFile = TEST_FILE_RE.test(normPath);

  return {
    relPath: normPath,
    lineCount: lineNo,
    imports,
    symbols,
    ...(intentSummary ? { intentSummary } : {}),
    ...(isTestFile ? { isTestFile: true } : {}),
    ...(dynamicReasons.length > 0 ? { dynamicSuspect: true, dynamicReasons } : {}),
    ...(localExports.length > 0 ? { localExports } : {}),
  };
}

const tsJsExtractor: VorLanguageExtractor = {
  id: 'ts-js',
  extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'],
  extractFile: extractTsJsFileAst,
  resolveImport(fromRelPath, specifier, fileNuidByPath, ctx) {
    return resolveImportTargetPath(fromRelPath, specifier, fileNuidByPath, ctx.workspacePkgs);
  },
};

const EXTRACTOR_REGISTRY = new Map<string, VorLanguageExtractor>();
for (const ext of [tsJsExtractor, pythonExtractor, goExtractor, cExtractor]) {
  for (const suffix of ext.extensions) {
    EXTRACTOR_REGISTRY.set(toAsciiLower(suffix), ext);
  }
}

export function getVorLanguageExtractor(relPath: string): VorLanguageExtractor {
  const normPath = normalizeRelPath(relPath);
  const dot = normPath.lastIndexOf('.');
  const suffix = dot !== -1 ? toAsciiLower(normPath.slice(dot)) : '';
  return EXTRACTOR_REGISTRY.get(suffix) ?? tsJsExtractor;
}

/**
 * Dispatches single-pass extraction through the VorLanguageExtractor registry
 * (TS/JS, Python `.py`, Go `.go`, C/H `.c`/`.h`).
 */
export function extractSourceFileAst(
  relPath: string,
  sourceText: string,
  options?: { readonly onOverflowSymbol?: (sym: AstSymbolRecord) => void },
): SourceFileAstSummary {
  const extractor = getVorLanguageExtractor(relPath);
  if (options?.onOverflowSymbol && extractor.id === cExtractor.id) {
    return extractCFileAst(relPath, sourceText, { onOverflowSymbol: options.onOverflowSymbol });
  }
  return extractor.extractFile(relPath, sourceText);
}

/**
 * Returns true if the given file path uses a source extension supported by Vör.
 */
export function isVorSupportedSourcePath(filePath: string): boolean {
  const normPath = normalizeRelPath(String(filePath ?? '').trim());
  const dot = normPath.lastIndexOf('.');
  if (dot === -1) return false;
  return EXTRACTOR_REGISTRY.has(toAsciiLower(normPath.slice(dot)));
}

function detectVorLanguageName(relPath: string): string {
  const lower = toAsciiLower(normalizeRelPath(relPath));
  if (/\.(?:[cm]?tsx?)$/i.test(lower)) return 'typescript';
  if (/\.(?:[cm]?jsx?)$/i.test(lower)) return 'javascript';
  if (/\.py$/i.test(lower)) return 'python';
  if (/\.go$/i.test(lower)) return 'go';
  if (/\.[ch]$/i.test(lower)) return 'c';
  return getVorLanguageExtractor(relPath).id;
}

/**
 * Deterministically extracts a single source file into Vör `MOD` + `TEC` cards and
 * intra-file `defines` / `calls` / `tests` links without scanning a repository.
 */
export function extractSingleFileWithVor(options: {
  readonly relPath: string;
  readonly sourceText: string;
  readonly indexOffset?: number;
  readonly scope?: string;
  readonly serviceBox?: string;
  readonly includeTests?: boolean;
}): {
  readonly summary: SourceFileAstSummary;
  readonly language: string;
  readonly fileNuid: string;
  readonly cards: readonly CoreCardRecord[];
  readonly links: readonly CoreLinkRecord[];
} {
  const relPath = normalizeRelPath(options.relPath);
  const idx = Math.max(0, Math.trunc(options.indexOffset ?? 0));
  const includeTests = options.includeTests !== false;
  const rawScope = typeof options.scope === 'string' ? options.scope.trim() : '';
  const normScope = rawScope ? normalizeRepoScope(rawScope) : '';
  const scopeSlug = normScope ? slugToken(normScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  const linkPrefix = scopeSlug ? `${scopeSlug}-` : '';
  const rawBox = typeof options.serviceBox === 'string' ? options.serviceBox.trim() : '';
  const normBox = rawBox ? normalizeRepoScope(rawBox) : '';
  const scopeTag = normScope ? `scope:${normScope}` : '';
  const boxTag = normBox ? `box:${normBox}` : '';

  const summary = extractSourceFileAst(relPath, options.sourceText);
  const language = detectVorLanguageName(relPath);
  const fileNuid = buildStableFileNuid(relPath, rawScope);
  const fileSeams = extractSeamsFromSource(relPath, options.sourceText, normScope || undefined);
  const modSummaryText = summary.intentSummary
    ? `${summary.intentSummary} (${relPath}, ${summary.lineCount} lines, ${summary.symbols.length} symbols)`
    : `${relPath} (${summary.lineCount} lines, ${summary.symbols.length} symbols)`;
  const sourcePreview = options.sourceText.slice(0, 512);

  const cards: CoreCardRecord[] = [];
  const links: CoreLinkRecord[] = [];
  cards.push({
    id: fileNuid,
    nuid: fileNuid,
    title: relPath,
    type: 'MOD',
    sig: 'MOD',
    tags: [
      'ast-ear',
      'module',
      'code-module',
      ...(summary.isTestFile ? ['test-file'] : []),
      ...(summary.dynamicSuspect ? ['dynamic-suspect'] : []),
      ...(scopeTag ? [scopeTag] : []),
      ...(boxTag ? [boxTag] : []),
    ],
    content: summary.intentSummary
      ? `Source module ${relPath} (${summary.lineCount} lines).\nIntent: ${summary.intentSummary}\n${sourcePreview}`
      : `Source module ${relPath} (${summary.lineCount} lines).\n${sourcePreview}`,
    fields: {
      file_path: relPath,
      code_language: language,
      line_count: summary.lineCount,
      start_line: 1,
      end_line: summary.lineCount,
      span: `${relPath}:1-${summary.lineCount}`,
      symbol_count: summary.symbols.length,
      summary: modSummaryText,
      ...(summary.symbolsTruncated
        ? {
            symbolsTruncated: true,
            symbolsKept: summary.symbolsKept ?? summary.symbols.length,
            symbolsSeen: summary.symbolsSeen ?? summary.symbols.length,
          }
        : {}),
      ...(readVorSeamExtractMeta(fileSeams).seamsTruncated
        ? {
            seamsTruncated: true,
            seamsKept: readVorSeamExtractMeta(fileSeams).seamsKept,
            seamsSeen: readVorSeamExtractMeta(fileSeams).seamsSeen,
          }
        : {}),
      ...(summary.intentSummary ? { intent_summary: summary.intentSummary } : {}),
      ...(normScope ? { repo_scope: normScope } : {}),
      ...(normBox ? { service_box: normBox } : {}),
      ...(summary.dynamicSuspect ? { dynamic_suspect: true, dynamic_reasons: [...summary.dynamicReasons] } : {}),
      ...(fileSeams.length > 0 ? { seams: [...fileSeams] } : {}),
    },
    boundary: {
      state: 'open',
      ...defaultPermsForBoundaryState('open'),
      clearance: 'public',
    },
    version: 1,
  });

  const localSymNuid = new Map<string, string>();
  const localSymNuidByIdx: Array<string | undefined> = new Array(summary.symbols.length);
  const seenKindName = new Map<string, number>();
  for (let s = 0; s < summary.symbols.length; s += 1) {
    const sym = summary.symbols[s];
    if (!includeTests && sym.kind === 'test') continue;
    const knKey = `${sym.kind}\0${sym.name}`;
    const ordinal = seenKindName.get(knKey) ?? 0;
    seenKindName.set(knKey, ordinal + 1);
    const symNuid = buildStableSymbolNuid(relPath, sym.name, sym.kind, ordinal, rawScope);
    localSymNuidByIdx[s] = symNuid;
    if (!localSymNuid.has(sym.name)) {
      localSymNuid.set(sym.name, symNuid);
    }
    const {
      preview: callsPreview,
      totalCount: callsTotalCount,
      truncated: callsPreviewTruncated,
    } = formatCallsPreview(sym.calls, 6, 120);
    const symSummaryText = sym.docSummary
      ? `${sym.kind} ${sym.name} (${sym.span}): ${sym.docSummary}`.slice(0, 400)
      : sym.signature
        ? `${sym.kind} ${sym.name} (${sym.span}) — ${sym.signature}`.slice(0, 400)
        : `${sym.kind} ${sym.name} (${sym.span})`;
    cards.push({
      id: symNuid,
      nuid: symNuid,
      title: sym.name,
      type: 'TEC',
      sig: 'TEC',
      tags: [
        'ast-ear',
        sym.kind,
        ...(sym.exported ? ['exported'] : []),
        ...(scopeTag ? [scopeTag] : []),
        ...(boxTag ? [boxTag] : []),
      ],
      parentPlaceNuid: fileNuid,
      content: '',
      fields: {
        file_path: relPath,
        symbol_name: sym.name,
        symbol_kind: sym.kind,
        exported: sym.exported,
        start_line: sym.startLine,
        end_line: sym.endLine,
        span: sym.span,
        summary: symSummaryText,
        ...(normScope ? { repo_scope: normScope } : {}),
        ...(normBox ? { service_box: normBox } : {}),
        ...(sym.docSummary ? { doc_summary: sym.docSummary } : {}),
        ...(sym.signature ? { signature: sym.signature } : {}),
        ...(callsPreview ? { calls_preview: callsPreview } : {}),
        ...(callsTotalCount > 0 ? { callsTotalCount } : {}),
        ...(callsPreviewTruncated ? { callsPreviewTruncated: true } : {}),
        ...(sym.kind === 'test' && sym.testAssertionsSummary ? { test_assertions_summary: sym.testAssertionsSummary } : {}),
      },
      boundary: {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'public',
      },
      version: 1,
    });
    links.push({
      id: buildStableLinkId(linkPrefix, 'def', fileNuid, 'defines', symNuid),
      sourceNuid: fileNuid,
      targetNuid: symNuid,
      relationshipType: 'defines',
      direction: 'forward',
      axis: 'compositional',
      weightMilli: 900,
    });
  }

  for (let s = 0; s < summary.symbols.length; s += 1) {
    const sym = summary.symbols[s];
    const symNuid = localSymNuidByIdx[s];
    if (!symNuid) continue;
    for (const callee of sym.calls) {
      if (callee === sym.name) continue;
      const tgtNuid = localSymNuid.get(callee);
      if (!tgtNuid) continue;
      const relType = sym.kind === 'test' ? 'tests' : 'calls';
      links.push({
        id: buildStableLinkId(linkPrefix, 'call', symNuid, relType, tgtNuid),
        sourceNuid: symNuid,
        targetNuid: tgtNuid,
        relationshipType: relType,
        direction: 'forward',
        axis: 'causal',
        weightMilli: 700,
      });
    }
  }

  const seenImportSpec = new Set<string>();
  for (let i = 0; i < summary.imports.length; i += 1) {
    const imp = summary.imports[i];
    const spec = imp.specifier.trim();
    if (!spec || seenImportSpec.has(spec)) continue;
    seenImportSpec.add(spec);
    const depNuid = `ODIN-MOD-DEP_${scopePrefix}${slugToken(spec)}`;
    cards.push({
      id: depNuid,
      nuid: depNuid,
      title: spec,
      type: 'TEC',
      sig: 'TEC',
      tags: [
        'ast-ear',
        'code-symbol',
        'code-dependency',
        ...(scopeTag ? [scopeTag] : []),
        ...(boxTag ? [boxTag] : []),
      ],
      content: `External or module dependency "${spec}" imported by ${relPath}.`,
      fields: {
        specifier: spec,
        imported_by: relPath,
        summary: `Dependency ${spec}`.slice(0, 220),
        ...(normScope ? { repo_scope: normScope } : {}),
        ...(normBox ? { service_box: normBox } : {}),
      },
      boundary: {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'public',
      },
      version: 1,
    });
    links.push({
      id: buildStableLinkId(linkPrefix, 'dep', fileNuid, 'depends_on', depNuid),
      sourceNuid: fileNuid,
      targetNuid: depNuid,
      relationshipType: 'depends_on',
      direction: 'forward',
      axis: 'compositional',
      weightMilli: 750,
    });
  }

  const seenBaseName = new Set<string>();
  const baseNuidByName = new Map<string, string>();
  for (let s = 0; s < summary.symbols.length; s += 1) {
    const sym = summary.symbols[s];
    const symNuid = localSymNuidByIdx[s];
    if (!symNuid || !Array.isArray(sym.bases) || sym.bases.length === 0) continue;
    for (const rawBase of sym.bases) {
      const baseName = rawBase.trim();
      if (!baseName || baseName === sym.name) continue;
      let baseNuid = localSymNuid.get(baseName) ?? baseNuidByName.get(baseName);
      if (!baseNuid) {
        baseNuid = `ODIN-TEC-BASE_${scopePrefix}${slugToken(baseName)}`;
        baseNuidByName.set(baseName, baseNuid);
        if (!seenBaseName.has(baseName)) {
          seenBaseName.add(baseName);
          cards.push({
            id: baseNuid,
            nuid: baseNuid,
            title: baseName,
            type: 'TEC',
            sig: 'TEC',
            tags: [
              'ast-ear',
              'code-symbol',
              'code-base',
              ...(scopeTag ? [scopeTag] : []),
              ...(boxTag ? [boxTag] : []),
            ],
            content: `Base class or trait "${baseName}" inherited in ${relPath}.`,
            fields: {
              symbol_name: baseName,
              referenced_by: relPath,
              summary: `Base ${baseName}`.slice(0, 220),
              ...(rawScope ? { repo_scope: rawScope } : {}),
              ...(rawBox ? { service_box: rawBox } : {}),
            },
            boundary: {
              state: 'open',
              ...defaultPermsForBoundaryState('open'),
              clearance: 'public',
            },
            version: 1,
          });
        }
      }
      links.push({
        id: buildStableLinkId(linkPrefix, 'isa', symNuid, 'is_a', baseNuid),
        sourceNuid: symNuid,
        targetNuid: baseNuid,
        relationshipType: 'is_a',
        direction: 'forward',
        axis: 'taxonomic',
        weightMilli: 850,
      });
    }
  }

  attachPantheonOrganAliases(cards);
  return { summary, language, fileNuid, cards, links };
}

interface VorHeaderCacheEntry {
  readonly relPath: string;
  readonly scope: string;
  readonly contentHash: string;
  readonly summary: SourceFileAstSummary;
  readonly seams: readonly VorSeamRecord[];
  readonly seamsTruncated?: boolean;
  readonly seamsKept?: number;
  readonly seamsSeen?: number;
}

const HEADER_CACHE_MAX_MEM = 64;

class SharedHeaderCache {
  private readonly cacheDir: string | null;
  private readonly mem = new Map<string, VorHeaderCacheEntry>();

  public constructor(cacheDir?: string) {
    const trimmed = typeof cacheDir === 'string' ? cacheDir.trim() : '';
    this.cacheDir = trimmed ? path.resolve(trimmed) : null;
    if (this.cacheDir) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  private diskPathForKey(key: string): string | null {
    if (!this.cacheDir) return null;
    const hex = createHash('sha256').update(key).digest('hex').slice(0, 32);
    return path.join(this.cacheDir, `${hex}.json`);
  }

  private rememberInMem(key: string, entry: VorHeaderCacheEntry): void {
    if (this.mem.has(key)) {
      this.mem.delete(key);
    } else if (this.mem.size >= HEADER_CACHE_MAX_MEM) {
      const oldest = this.mem.keys().next().value;
      if (oldest !== undefined) this.mem.delete(oldest);
    }
    this.mem.set(key, entry);
  }

  public getOrParse(
    relPath: string,
    scope: string,
    sourceText: string,
    overflow?: {
      readonly onOverflowSymbol?: (sym: AstSymbolRecord) => void;
      readonly onOverflowSeam?: (rec: VorSeamRecord) => void;
    },
  ): { readonly summary: SourceFileAstSummary; readonly seams: readonly VorSeamRecord[] } {
    const key = `${relPath}\0${scope}`;
    const contentHash = createHash('sha256').update(sourceText).digest('hex');
    const needsOverflow = Boolean(overflow?.onOverflowSymbol || overflow?.onOverflowSeam);

    const memHit = this.mem.get(key);
    if (
      memHit &&
      memHit.contentHash === contentHash &&
      memHit.relPath === relPath &&
      memHit.scope === scope &&
      !(needsOverflow && (memHit.summary.symbolsTruncated || memHit.seamsTruncated))
    ) {
      this.rememberInMem(key, memHit);
      return {
        summary: memHit.summary,
        seams: reattachVorSeamExtractMeta(memHit.seams, memHit),
      };
    }

    const diskPath = this.diskPathForKey(key);
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as VorHeaderCacheEntry;
        if (
          parsed &&
          parsed.contentHash === contentHash &&
          parsed.relPath === relPath &&
          parsed.scope === scope &&
          parsed.summary &&
          typeof parsed.summary.symbolsSeen === 'number' &&
          typeof parsed.seamsSeen === 'number' &&
          !(needsOverflow && (parsed.summary.symbolsTruncated || parsed.seamsTruncated))
        ) {
          this.rememberInMem(key, parsed);
          return {
            summary: parsed.summary,
            seams: reattachVorSeamExtractMeta(parsed.seams ?? [], parsed),
          };
        }
      } catch {
        // corrupt or stale cache entry — fall through to re-parse
      }
    }

    const summary = extractSourceFileAst(
      relPath,
      sourceText,
      overflow?.onOverflowSymbol ? { onOverflowSymbol: overflow.onOverflowSymbol } : undefined,
    );
    const seams = extractSeamsFromSource(
      relPath,
      sourceText,
      scope || undefined,
      overflow?.onOverflowSeam ? { onOverflowSeam: overflow.onOverflowSeam } : undefined,
    );
    const seamMeta = readVorSeamExtractMeta(seams);
    const entry: VorHeaderCacheEntry = {
      relPath,
      scope,
      contentHash,
      summary,
      seams,
      seamsTruncated: seamMeta.seamsTruncated,
      seamsKept: seamMeta.seamsKept,
      seamsSeen: seamMeta.seamsSeen,
    };
    this.rememberInMem(key, entry);
    if (diskPath) {
      try {
        const tmpPath = `${diskPath}.tmp-${process.pid}`;
        fs.writeFileSync(tmpPath, JSON.stringify(entry), 'utf8');
        fs.renameSync(tmpPath, diskPath);
      } catch {
        // non-fatal disk cache write error
      }
    }
    return { summary, seams };
  }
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

const NON_SOURCE_TOP_DIRS = new Set([
  'docs',
  'data',
  'assets',
  'public',
  'static',
  'build',
  'out',
  'tmp',
  'vendor',
  'target',
  'third_party',
  '__pycache__',
  'venv',
  '.venv',
  'secrets',
  'credentials',
  '.pytest_cache',
  '.mypy_cache',
]);

function isSecretOrEnvEntry(name: string): boolean {
  const lower = toAsciiLower(name);
  if (lower === '.env' || lower.startsWith('.env.')) return true;
  if (lower.startsWith('secrets') || lower.startsWith('credentials')) return true;
  if (lower.endsWith('.pem') || lower.endsWith('.key') || lower.endsWith('.p12') || lower.endsWith('.pfx')) {
    return true;
  }
  if (lower.startsWith('id_rsa') || lower.startsWith('id_ed25519')) return true;
  return false;
}

function isProtectedDir(name: string): boolean {
  return name === ('ODIN' + '-sealed') || name === '.git' || isSecretOrEnvEntry(name);
}

function buildExcludedDirOverrideSet(dirs?: readonly string[]): Set<string> {
  const set = new Set<string>();
  if (!dirs) return set;
  for (const raw of dirs) {
    const trimmed = String(raw ?? '').trim().replace(/^[/\\]+|[/\\]+$/g, '');
    if (!trimmed || trimmed === '.' || trimmed === '..') continue;
    if (isProtectedDir(trimmed) || EXCLUDED_FILES.has(trimmed)) continue;
    set.add(trimmed);
    set.add(toAsciiLower(trimmed));
  }
  return set;
}

function isDirExcluded(name: string, overrideSet: ReadonlySet<string>): boolean {
  if (isProtectedDir(name)) return true;
  if (overrideSet.has(name) || overrideSet.has(toAsciiLower(name))) return false;
  return EXCLUDED_DIRS.has(name);
}

function isTopDirNonSource(name: string, overrideSet: ReadonlySet<string>): boolean {
  if (isProtectedDir(name)) return true;
  if (overrideSet.has(name) || overrideSet.has(toAsciiLower(name))) return false;
  return NON_SOURCE_TOP_DIRS.has(toAsciiLower(name));
}

function recordSkippedExcludedDir(
  skippedDirs: Set<string> | undefined,
  repoRoot: string,
  dirPath: string,
  entryName: string,
): void {
  if (!skippedDirs || skippedDirs.size >= 64 || isProtectedDir(entryName)) return;
  const rel = normalizeRelPath(path.relative(repoRoot, dirPath));
  if (rel && !rel.startsWith('..')) {
    skippedDirs.add(rel);
  } else {
    skippedDirs.add(entryName);
  }
}

function directoryHasSourceFile(
  dirPath: string,
  depth: number,
  budget: { left: number },
  overrideSet: ReadonlySet<string>,
): boolean {
  if (depth > 2 || budget.left <= 0) return false;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (budget.left <= 0) return false;
    budget.left -= 1;
    if (EXCLUDED_FILES.has(entry.name) || isSecretOrEnvEntry(entry.name)) {
      continue;
    }
    if (entry.isDirectory()) {
      if (isDirExcluded(entry.name, overrideSet)) continue;
      if (depth < 2 && directoryHasSourceFile(path.join(dirPath, entry.name), depth + 1, budget, overrideSet)) {
        return true;
      }
      continue;
    }
    if (entry.isFile() && SOURCE_EXT_RE.test(entry.name)) {
      return true;
    }
  }
  return false;
}

function collectSourceFiles(
  rootDir: string,
  rootReal: string,
  currentDir: string,
  out: string[],
  maxFiles: number,
  visitedDirs: Set<string>,
  includeTests: boolean,
  overrideSet: ReadonlySet<string>,
  skippedDirs?: Set<string>,
): void {
  if (out.length >= maxFiles || !fs.existsSync(currentDir)) return;
  if (!isContainedInsideRoot(rootReal, currentDir)) return;
  let lstRoot: fs.Stats;
  try {
    lstRoot = fs.lstatSync(currentDir);
  } catch {
    return;
  }
  if (lstRoot.isFile() || (lstRoot.isSymbolicLink() && !fs.statSync(currentDir).isDirectory())) {
    const baseName = path.basename(currentDir);
    if (EXCLUDED_FILES.has(baseName) || isSecretOrEnvEntry(baseName)) return;
    if (!SOURCE_EXT_RE.test(baseName)) return;
    const rel = normalizeRelPath(path.relative(rootDir, currentDir));
    if (!includeTests && TEST_FILE_RE.test(rel)) return;
    out.push(rel);
    return;
  }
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
    if (EXCLUDED_FILES.has(entry.name) || isSecretOrEnvEntry(entry.name)) continue;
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
      if (isDirExcluded(entry.name, overrideSet)) {
        recordSkippedExcludedDir(skippedDirs, rootDir, full, entry.name);
        continue;
      }
      collectSourceFiles(rootDir, rootReal, full, out, maxFiles, visitedDirs, includeTests, overrideSet, skippedDirs);
    } else if ((entry.isFile() || lst.isSymbolicLink()) && SOURCE_EXT_RE.test(entry.name)) {
      if (!isContainedInsideRoot(rootReal, full)) continue;
      const rel = normalizeRelPath(path.relative(rootDir, full));
      if (!includeTests && TEST_FILE_RE.test(rel)) continue;
      out.push(rel);
    }
  }
}

function discoverDefaultIncludeRoots(
  repoRoot: string,
  overrideSet: ReadonlySet<string>,
  skippedDirs?: Set<string>,
): string[] {
  const roots = new Set<string>();
  const packagesDir = path.join(repoRoot, 'packages');
  if (fs.existsSync(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name))) {
      if (!entry.isDirectory()) continue;
      if (isDirExcluded(entry.name, overrideSet)) {
        recordSkippedExcludedDir(skippedDirs, repoRoot, path.join(packagesDir, entry.name), entry.name);
        continue;
      }
      const srcDir = path.join(packagesDir, entry.name, 'src');
      if (fs.existsSync(srcDir)) roots.add(`packages/${entry.name}/src`);
    }
  }
  const appsDir = path.join(repoRoot, 'apps');
  if (fs.existsSync(appsDir)) {
    for (const entry of fs.readdirSync(appsDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name))) {
      if (!entry.isDirectory()) continue;
      if (isDirExcluded(entry.name, overrideSet)) {
        recordSkippedExcludedDir(skippedDirs, repoRoot, path.join(appsDir, entry.name), entry.name);
        continue;
      }
      roots.add(`apps/${entry.name}`);
    }
  }
  for (const genericRoot of ['src', 'lib', 'scripts', 'tests', 'test', 'web-console', 'cmd', 'internal', 'pkg', 'bot', 'app', 'services']) {
    if (fs.existsSync(path.join(repoRoot, genericRoot))) {
      roots.add(genericRoot);
    }
  }
  try {
    const topEntries = fs.readdirSync(repoRoot, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
    for (const entry of topEntries) {
      if (!entry.isDirectory()) continue;
      const name = entry.name;
      if (name.startsWith('.') || name === 'packages' || name === 'apps') continue;
      if (roots.has(name)) continue;
      if (isDirExcluded(name, overrideSet) || isTopDirNonSource(name, overrideSet)) {
        recordSkippedExcludedDir(skippedDirs, repoRoot, path.join(repoRoot, name), name);
        continue;
      }
      const budget = { left: 64 };
      if (directoryHasSourceFile(path.join(repoRoot, name), 0, budget, overrideSet)) {
        roots.add(name);
      }
    }
  } catch {
    // non-fatal directory scan failure
  }
  if (roots.size === 0) {
    return ['.'];
  }
  try {
    const topFiles = fs.readdirSync(repoRoot, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
    for (const entry of topFiles) {
      if (!entry.isFile()) continue;
      if (EXCLUDED_FILES.has(entry.name) || isSecretOrEnvEntry(entry.name)) continue;
      if (SOURCE_EXT_RE.test(entry.name)) {
        roots.add(entry.name);
      }
    }
  } catch {
    // non-fatal root file scan failure
  }
  return Array.from(roots).sort(compareCodeUnit);
}

interface WorkspacePackageEntry {
  readonly entryPath: string;
  readonly srcDir: string;
}

function discoverWorkspacePackageEntries(
  repoRoot: string,
  repoRootReal: string,
  fileNuidByPath: ReadonlyMap<string, string>,
): Map<string, WorkspacePackageEntry> {
  const map = new Map<string, WorkspacePackageEntry>();
  const packagesDir = path.join(repoRoot, 'packages');
  if (!fs.existsSync(packagesDir) || !isContainedInsideRoot(repoRootReal, packagesDir)) {
    return map;
  }
  const entries = fs
    .readdirSync(packagesDir, { withFileTypes: true })
    .sort((a, b) => compareCodeUnit(a.name, b.name));
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const pkgJsonPath = path.join(packagesDir, entry.name, 'package.json');
    if (!fs.existsSync(pkgJsonPath) || !isContainedInsideRoot(repoRootReal, pkgJsonPath)) continue;
    let pkgName = '';
    try {
      const parsed = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as { name?: unknown };
      if (typeof parsed.name === 'string' && parsed.name.trim()) {
        pkgName = parsed.name.trim();
      }
    } catch {
      continue;
    }
    if (!pkgName) continue;
    const candidates = [
      `packages/${entry.name}/src/index.ts`,
      `packages/${entry.name}/src/index.tsx`,
      `packages/${entry.name}/src/index.js`,
      `packages/${entry.name}/src/index.mjs`,
      `packages/${entry.name}/index.ts`,
      `packages/${entry.name}/index.js`,
      `packages/${entry.name}/index.mjs`,
    ];
    const hit = candidates.find((c) => fileNuidByPath.has(c));
    if (!hit) continue;
    const srcDir = hit.includes('/src/')
      ? `packages/${entry.name}/src`
      : `packages/${entry.name}`;
    map.set(pkgName, { entryPath: hit, srcDir });
  }
  return map;
}

function matchFileCandidates(
  joinedPath: string,
  fileNuidByPath: ReadonlyMap<string, string>,
): string | null {
  const norm = normalizeRelPath(joinedPath);
  const candidates = [
    norm,
    `${norm}.ts`,
    `${norm}.tsx`,
    `${norm}.js`,
    `${norm}.mjs`,
    `${norm}.cjs`,
    norm.replace(/\.m?js$/i, '.ts'),
    norm.replace(/\.m?js$/i, '.tsx'),
    `${norm}/index.ts`,
    `${norm}/index.tsx`,
    `${norm}/index.js`,
    `${norm}/index.mjs`,
  ];
  return candidates.find((c) => fileNuidByPath.has(c)) ?? null;
}

function resolveImportTargetPath(
  fromRelPath: string,
  specifier: string,
  fileNuidByPath: ReadonlyMap<string, string>,
  workspacePkgs: ReadonlyMap<string, WorkspacePackageEntry>,
): string | null {
  if (specifier.startsWith('.')) {
    const baseDir = path.posix.dirname(fromRelPath);
    const joined = normalizeRelPath(path.posix.normalize(path.posix.join(baseDir, specifier)));
    const direct = matchFileCandidates(joined, fileNuidByPath);
    if (direct) return direct;
    if (joined.includes('/dist/')) {
      const srcJoined = joined.replace('/dist/', '/src/');
      const fromSrc = matchFileCandidates(srcJoined, fileNuidByPath);
      if (fromSrc) return fromSrc;
    } else if (joined.startsWith('dist/')) {
      const srcJoined = `src/${joined.slice('dist/'.length)}`;
      const fromSrc = matchFileCandidates(srcJoined, fileNuidByPath);
      if (fromSrc) return fromSrc;
    }
    return null;
  }
  const exact = workspacePkgs.get(specifier);
  if (exact) return exact.entryPath;
  for (const [pkgName, entry] of workspacePkgs.entries()) {
    if (specifier.startsWith(`${pkgName}/`)) {
      const sub = path.posix.join(entry.srcDir, specifier.slice(pkgName.length + 1));
      const hit = matchFileCandidates(sub, fileNuidByPath);
      if (hit) return hit;
    }
  }
  return null;
}

export function discoverVorSourceFiles(
  options: Pick<
    VorIndexOptions,
    | 'repoRoot'
    | 'includeRoots'
    | 'includeExcludedDirs'
    | 'maxFiles'
    | 'includeTests'
    | 'followIncludes'
    | 'includeSearchPaths'
  >,
): {
  readonly relFiles: string[];
  readonly includeRoots: string[];
  readonly maxFiles: number;
  readonly truncatedByCap: boolean;
  readonly skippedDirs: Set<string>;
  readonly cIncludeDirs: string[];
  readonly repoRoot: string;
  readonly repoRootReal: string;
  readonly overrideSet: Set<string>;
} {
  const repoRoot = path.resolve(options.repoRoot);
  const maxFiles =
    options.maxFiles !== undefined && Number.isFinite(options.maxFiles)
      ? Math.max(1, Math.min(HARD_VOR_MAX_FILES, Math.trunc(options.maxFiles)))
      : DEFAULT_VOR_MAX_FILES;
  const includeTests = options.includeTests !== false;
  const overrideSet = buildExcludedDirOverrideSet(options.includeExcludedDirs);
  const skippedDirs = new Set<string>();
  const includeRoots = options.includeRoots
    ? [...options.includeRoots]
    : discoverDefaultIncludeRoots(repoRoot, overrideSet, skippedDirs);
  let repoRootReal = repoRoot;
  try {
    repoRootReal = fs.realpathSync(repoRoot);
  } catch {
    repoRootReal = repoRoot;
  }

  const visitedDirs = new Set<string>();
  const relFilesSet = new Set<string>();
  const relFiles: string[] = [];
  const probeLimit = maxFiles + 1;
  for (const relRoot of includeRoots) {
    if (relFiles.length >= probeLimit) break;
    const abs = path.resolve(repoRoot, relRoot);
    if (!isContainedInsideRoot(repoRootReal, abs)) continue;
    const local: string[] = [];
    collectSourceFiles(repoRoot, repoRootReal, abs, local, probeLimit - relFiles.length, visitedDirs, includeTests, overrideSet, skippedDirs);
    for (const f of local) {
      if (relFilesSet.has(f)) continue;
      relFilesSet.add(f);
      relFiles.push(f);
      if (relFiles.length >= probeLimit) break;
    }
  }
  let truncatedByCap = relFiles.length > maxFiles;
  if (truncatedByCap) {
    relFiles.length = maxFiles;
  }

  const cIncludeDirSet = new Set<string>(discoverDefaultCIncludeDirs(repoRoot, repoRootReal));
  if (options.includeSearchPaths) {
    for (const p of options.includeSearchPaths) {
      const norm = normalizeRelPath(String(p ?? '').trim());
      if (norm && !norm.startsWith('..') && !path.posix.isAbsolute(norm)) {
        cIncludeDirSet.add(norm);
      }
    }
  }
  const cIncludeDirs = Array.from(cIncludeDirSet).sort(compareCodeUnit);

  if (options.followIncludes) {
    const isSafeIncludeRel = (rel: string): boolean => {
      const parts = rel.split('/');
      for (let pi = 0; pi < parts.length; pi += 1) {
        const part = parts[pi];
        if (isSecretOrEnvEntry(part)) return false;
        if (pi < parts.length - 1 && isDirExcluded(part, overrideSet)) {
          recordSkippedExcludedDir(skippedDirs, repoRoot, path.join(repoRoot, ...parts.slice(0, pi + 1)), part);
          return false;
        }
      }
      const base = parts[parts.length - 1] ?? '';
      return !EXCLUDED_FILES.has(base);
    };
    const queue: Array<{ rel: string; depth: number }> = [];
    for (const rf of relFiles) {
      const ext = toAsciiLower(path.posix.extname(rf));
      if (isCCppExtLower(ext)) queue.push({ rel: rf, depth: 0 });
    }
    let qIdx = 0;
    while (qIdx < queue.length && relFiles.length < maxFiles) {
      const item = queue[qIdx];
      qIdx += 1;
      if (item.depth >= 2) continue;
      let src = '';
      try {
        src = fs.readFileSync(path.join(repoRoot, item.rel), 'utf8');
      } catch {
        continue;
      }
      const incSpecs = extractCIncludeSpecifiers(src);
      for (const spec of incSpecs) {
        if (relFiles.length >= maxFiles) {
          truncatedByCap = true;
          break;
        }
        const resolved = resolveCIncludeOnDisk(item.rel, spec, repoRoot, repoRootReal, cIncludeDirs);
        if (!resolved || relFilesSet.has(resolved) || !isSafeIncludeRel(resolved)) continue;
        relFilesSet.add(resolved);
        relFiles.push(resolved);
        if (item.depth + 1 < 2) {
          queue.push({ rel: resolved, depth: item.depth + 1 });
        }
      }
    }
  }
  relFiles.sort(compareCodeUnit);
  return { relFiles, includeRoots, maxFiles, truncatedByCap, skippedDirs, cIncludeDirs, repoRoot, repoRootReal, overrideSet };
}

const MAX_DOC_FILES_DEFAULT = 128;
const MAX_DOC_BYTES = 256 * 1024;
const MAX_DOC_SECTIONS_PER_FILE = 32;
const MAX_DOC_SECTION_BODY_CHARS = 1200;
const MAX_DOC_DIR_DEPTH = 4;
const DOC_EXT_RE = /\.md$/i;
const DOC_HEADING_RE = /^(#{1,3})\s+(.*?)\s*#*\s*$/;

export interface VorMarkdownSection {
  readonly heading: string;
  readonly level: 1 | 2 | 3;
  readonly startLine: number;
  readonly endLine: number;
  readonly span: string;
  readonly summary: string;
  readonly body: string;
}

/**
 * Pure single-pass deterministic Markdown heading splitter (`^#{1,3}\s+`) safe under
 * the 96 MB heap budget (no `.split('\n')` or global `.match(/.../g)` arrays).
 */
function clipDocText(raw: string, maxLen = 200): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

export function extractMarkdownSections(
  relPath: string,
  sourceText: string,
  options?: { readonly maxSections?: number; readonly maxBodyChars?: number },
): VorMarkdownSection[] {
  const normPath = normalizeRelPath(relPath);
  const maxSections = Math.max(1, Math.min(128, Math.trunc(options?.maxSections ?? MAX_DOC_SECTIONS_PER_FILE)));
  const maxBodyChars = Math.max(64, Math.min(8192, Math.trunc(options?.maxBodyChars ?? MAX_DOC_SECTION_BODY_CHARS)));

  const sections: VorMarkdownSection[] = [];
  let curHeading = '';
  let curLevel: 1 | 2 | 3 = 1;
  let curStartLine = 1;
  let curBody = '';
  let curSummary = '';
  let curHasContent = false;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const flush = (endLine: number): void => {
    if (sections.length >= maxSections) return;
    if (!curHeading && !curHasContent) return;
    const heading = curHeading || path.posix.basename(normPath) || normPath;
    const safeEnd = Math.max(curStartLine, endLine);
    const body = curBody.trim();
    const summary = clipDocText(curSummary || heading, 200);
    sections.push({
      heading,
      level: curLevel,
      startLine: curStartLine,
      endLine: safeEnd,
      span: `${normPath}:${curStartLine}-${safeEnd}`,
      summary,
      body,
    });
  };

  let lineNo = 0;
  let start = 0;
  while (start <= sourceText.length) {
    const nl = sourceText.indexOf('\n', start);
    const rawLine = nl === -1 ? sourceText.slice(start) : sourceText.slice(start, nl);
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    start = nl === -1 ? sourceText.length + 1 : nl + 1;
    lineNo += 1;

    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const ch = trimmed[0];
      let run = 0;
      while (run < trimmed.length && trimmed[run] === ch) run += 1;
      if (!inFence && run >= 3) {
        inFence = true;
        fenceChar = ch;
        fenceLen = run;
      } else if (inFence && ch === fenceChar && run >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
    } else if (!inFence) {
      const hm = DOC_HEADING_RE.exec(line);
      if (hm) {
        const headingText = hm[2].trim();
        if (headingText) {
          flush(lineNo - 1);
          if (sections.length >= maxSections) break;
          curHeading = clipDocText(headingText, 160);
          curLevel = Math.min(3, Math.max(1, hm[1].length)) as 1 | 2 | 3;
          curStartLine = lineNo;
          curBody = line;
          curSummary = '';
          curHasContent = true;
          if (nl === -1) break;
          continue;
        }
      }
    }

    if (trimmed.length > 0) {
      curHasContent = true;
      if (!curSummary) {
        curSummary = trimmed.startsWith('```') || trimmed.startsWith('~~~') ? '' : trimmed;
      }
    }
    if (curBody.length < maxBodyChars) {
      const nextChunk = curBody.length > 0 ? `\n${line}` : line;
      const room = maxBodyChars - curBody.length;
      curBody += nextChunk.length <= room ? nextChunk : nextChunk.slice(0, room);
    }

    if (nl === -1) break;
  }

  flush(Math.max(1, lineNo));
  return sections;
}

/**
 * Indexes repository source files into Odin cards (`MOD` + `TEC`), directional links
 * (`imports`, `exports`, `calls`, `tests`), and a populated `FactArena` with exact
 * `file:line` spans under the 96 MB heap profile and Heimdall observer isolation.
 */
export function indexRepositoryWithVor(options: VorIndexOptions): VorIndexResult {
  const discovered = discoverVorSourceFiles(options);
  const { repoRoot, repoRootReal, overrideSet, skippedDirs, cIncludeDirs, includeRoots } = discovered;
  const relFiles = discovered.relFiles;
  const truncatedByCap = discovered.truncatedByCap;
  const includeTests = options.includeTests !== false;
  const sealedSet = new Set((options.sealedPaths ?? []).map((p) => normalizeRelPath(p)));
  const onlyFiles = options.onlyFiles;
  const skipConfigScan = Boolean(options.skipConfigScan);

  const rawScope = typeof options.scope === 'string' ? options.scope.trim() : '';
  const normScope = rawScope ? normalizeRepoScope(rawScope) : '';
  const scopeSlug = normScope ? slugToken(normScope) : '';
  const scopePrefix = scopeSlug ? `${scopeSlug}_` : '';
  const linkPrefix = scopeSlug ? `${scopeSlug}-` : '';
  const rawBox = typeof options.serviceBox === 'string' ? options.serviceBox.trim() : '';
  const normBox = rawBox ? normalizeRepoScope(rawBox) : '';
  const scopeTag = normScope ? `scope:${normScope}` : '';
  const boxTag = normBox ? `box:${normBox}` : '';

  const headerCache = options.headerCacheDir ? new SharedHeaderCache(options.headerCacheDir) : null;

  const skipFilesSummary = Boolean(options.skipFilesSummary);
  const files: SourceFileAstSummary[] = [];
  const fileIndices: number[] = [];
  const fileNuidByPath = new Map<string, string>();
  type ExportedSymbolEntry = { relPath: string; symNuid: string };
  const exportedSymbolsByName = new Map<string, ExportedSymbolEntry | ExportedSymbolEntry[]>();
  const localSymbolNuidByFile = new Map<string, Map<string, string>>();
  const symNuidsByFileIdx = new Map<string, string[]>();
  const sealedSymbolNuids = new Set<string>();
  const nuidMigrationMap: Record<string, string> | null = options.includeNuidMigrationMap ? {} : null;
  const onFileContentHash = options.onFileContentHash;
  const cards: CoreCardRecord[] = [];
  const links: CoreLinkRecord[] = [];
  const skipLinksArray = Boolean(options.skipLinksArray);
  const onLink = options.onLink;
  let linkCount = 0;
  const linkStringPool = new Map<string, string>();
  const internLinkString = (value: string): string => {
    const existing = linkStringPool.get(value);
    if (existing !== undefined) return existing;
    if (linkStringPool.size < 64) {
      linkStringPool.set(value, value);
    }
    return value;
  };
  const emitLink = (link: CoreLinkRecord): void => {
    linkCount += 1;
    const normalized: CoreLinkRecord = {
      ...link,
      relationshipType: internLinkString(link.relationshipType),
      direction: internLinkString(link.direction) as CoreLinkRecord['direction'],
      ...(link.axis ? { axis: internLinkString(link.axis) as CoreLinkRecord['axis'] } : {}),
    };
    onLink?.(normalized);
    if (!skipLinksArray) {
      links.push(normalized);
    }
  };
  const skipArena = Boolean(options.skipArena);
  const symbols = new CognitiveSymbolTable();
  const arena = new FactArena({
    symbols,
    initialCapacity: skipArena ? 8 : Math.max(512, relFiles.length * 8),
  });
  const kLineCount = skipArena ? 0 : symbols.internKey('line_count');
  const kStartLine = skipArena ? 0 : symbols.internKey('start_line');
  const kEndLine = skipArena ? 0 : symbols.internKey('end_line');
  const kSpan = skipArena ? 0 : symbols.internKey('span');
  const kKind = skipArena ? 0 : symbols.internKey('symbol_kind');
  let arenaFactCount = 0;
  let symbolCount = 0;
  let fileCount = 0;
  let truncatedSymbolFilesCount = 0;
  let truncatedSeamFilesCount = 0;

  interface VorLinkInputSymbol {
    readonly index?: number;
    readonly symNuid?: string;
    readonly name: string;
    readonly kind: AstSymbolKind;
    readonly exported: boolean;
    readonly isStatic?: boolean;
    readonly configGuards?: readonly string[];
    readonly callConfigGuards?: Readonly<Record<string, readonly string[]>>;
    readonly calls: readonly string[];
  }
  interface VorLinkInputFile {
    readonly fileIndex: number;
    readonly relPath: string;
    readonly isTestFile: boolean;
    readonly sealed: boolean;
    readonly dynamicSuspect: boolean;
    readonly hasDynamicModuleImport: boolean;
    readonly imports: readonly AstImportRecord[];
    readonly localExports?: readonly string[];
    readonly symbols: readonly VorLinkInputSymbol[];
  }
  const LINK_INPUT_SPILL_MAX_FILES = 32;
  const LINK_INPUT_SPILL_HEAP_BYTES = 24 * 1024 * 1024;
  const LINK_INPUT_SPILL_BATCH_LINES = 32;
  const linkInputFiles: VorLinkInputFile[] = [];
  const linkSpillPendingLines: string[] = [];
  let linkSpillDir: string | null = null;
  let linkSpillPort: ReturnType<typeof createFileJournalSpillPort> | null = null;

  const flushLinkSpillPending = (): void => {
    if (!linkSpillPort || linkSpillPendingLines.length === 0) return;
    linkSpillPort.appendLines(linkSpillPendingLines);
    linkSpillPendingLines.length = 0;
  };

  const recordLinkInputFile = (
    summary: SourceFileAstSummary,
    fileIndex: number,
    sealed: boolean,
    symNuidsByIdx: readonly (string | undefined)[],
  ): void => {
    const localExportSet = new Set<string>();
    if (summary.localExports) {
      for (const name of summary.localExports) localExportSet.add(name);
    }
    const linkSymbols: VorLinkInputSymbol[] = [];
    for (let s = 0; s < summary.symbols.length; s += 1) {
      const sym = summary.symbols[s];
      if (sym.exported) localExportSet.add(sym.name);
      if ((includeTests || sym.kind !== 'test') && sym.calls.length > 0) {
        const sn = symNuidsByIdx[s];
        linkSymbols.push({
          index: s,
          ...(sn ? { symNuid: sn } : {}),
          name: sym.name,
          kind: sym.kind,
          exported: sym.exported,
          ...(sym.isStatic ? { isStatic: true } : {}),
          ...(sym.configGuards && sym.configGuards.length > 0 ? { configGuards: sym.configGuards } : {}),
          ...(sym.callConfigGuards ? { callConfigGuards: sym.callConfigGuards } : {}),
          calls: sym.calls,
        });
      }
    }
    const rec: VorLinkInputFile = {
      fileIndex,
      relPath: summary.relPath,
      isTestFile: Boolean(summary.isTestFile),
      sealed,
      dynamicSuspect: Boolean(summary.dynamicSuspect),
      hasDynamicModuleImport: Boolean(
        summary.dynamicReasons?.includes('dynamic_import') ||
        summary.dynamicReasons?.includes('computed_require'),
      ),
      imports: summary.imports,
      ...(localExportSet.size > 0 ? { localExports: Array.from(localExportSet) } : {}),
      symbols: linkSymbols,
    };
    if (linkSpillPort) {
      linkSpillPendingLines.push(`${JSON.stringify(rec)}\n`);
      if (linkSpillPendingLines.length >= LINK_INPUT_SPILL_BATCH_LINES) {
        flushLinkSpillPending();
      }
      return;
    }
    linkInputFiles.push(rec);
    if (
      linkInputFiles.length >= LINK_INPUT_SPILL_MAX_FILES ||
      process.memoryUsage().heapUsed >= LINK_INPUT_SPILL_HEAP_BYTES
    ) {
      linkSpillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vor-link-spill-'));
      linkSpillPort = createFileJournalSpillPort(path.join(linkSpillDir, 'link-inputs.jsonl'), {
        writable: true,
      });
      for (let k = 0; k < linkInputFiles.length; k += 1) {
        linkSpillPendingLines.push(`${JSON.stringify(linkInputFiles[k])}\n`);
        if (linkSpillPendingLines.length >= LINK_INPUT_SPILL_BATCH_LINES) {
          flushLinkSpillPending();
        }
      }
      flushLinkSpillPending();
      linkInputFiles.length = 0;
    }
  };

  const isSealedFile = (relPath: string): boolean => {
    if (sealedSet.has(relPath)) return true;
    for (const prefix of sealedSet) {
      if (prefix && relPath.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
        return true;
      }
    }
    return false;
  };

  try {
  for (let i = 0; i < relFiles.length; i += 1) {
    const relPath = relFiles[i];
    if (onlyFiles && !onlyFiles.has(relPath)) {
      continue;
    }
    const abs = path.join(repoRoot, relPath);
    let source = '';
    try {
      source = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const sealed = isSealedFile(relPath);
    if (onFileContentHash) {
      onFileContentHash(relPath, createHash('sha256').update(source, 'utf8').digest('hex'), sealed);
    }
    const isHdr = toAsciiLower(path.posix.extname(relPath)) === '.h';
    const fileOverflowSym = options.onOverflowSymbol
      ? (symbol: AstSymbolRecord) => options.onOverflowSymbol!({ relPath, isSecret: sealed, symbol })
      : undefined;
    const fileOverflowSeam = options.onOverflowSeam && !sealed
      ? (seam: VorSeamRecord) => options.onOverflowSeam!({ relPath, isSecret: false, seam })
      : undefined;
    const cachedHdr = headerCache && isHdr && !sealed
      ? headerCache.getOrParse(
          relPath,
          normScope,
          source,
          fileOverflowSym || fileOverflowSeam
            ? { onOverflowSymbol: fileOverflowSym, onOverflowSeam: fileOverflowSeam }
            : undefined,
        )
      : null;
    const summary = cachedHdr
      ? cachedHdr.summary
      : extractSourceFileAst(relPath, source, fileOverflowSym ? { onOverflowSymbol: fileOverflowSym } : undefined);
    fileCount += 1;
    if (!sealed && summary.symbolsTruncated) {
      truncatedSymbolFilesCount += 1;
    }
    options.onFileSummary?.(summary);
    if (!skipFilesSummary) {
      files.push(summary);
      fileIndices.push(i);
    }

    const fileNuid = buildStableFileNuid(relPath, rawScope);
    if (nuidMigrationMap) {
      const legacyFileNuid = buildLegacyFileNuid(relPath, i, rawScope);
      if (legacyFileNuid !== fileNuid) nuidMigrationMap[legacyFileNuid] = fileNuid;
    }
    fileNuidByPath.set(relPath, fileNuid);
    const fileSeams: readonly VorSeamRecord[] = sealed
      ? []
      : cachedHdr
        ? cachedHdr.seams
        : extractSeamsFromSource(
            relPath,
            source,
            normScope || undefined,
            fileOverflowSeam ? { onOverflowSeam: fileOverflowSeam } : undefined,
          );
    const fileSeamMeta = readVorSeamExtractMeta(fileSeams);
    if (!sealed && fileSeamMeta.seamsTruncated) {
      truncatedSeamFilesCount += 1;
    }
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
        };

    const modTags = [
      'ast-ear',
      'module',
      ...(summary.isTestFile ? ['test-file'] : []),
      ...(summary.dynamicSuspect ? ['dynamic-suspect'] : []),
      ...(scopeTag ? [scopeTag] : []),
      ...(boxTag ? [boxTag] : []),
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
        ...(normScope ? { repo_scope: normScope } : {}),
        ...(normBox ? { service_box: normBox } : {}),
        ...(!sealed && summary.symbolsTruncated
          ? {
              symbolsTruncated: true,
              symbolsKept: summary.symbolsKept ?? summary.symbols.length,
              symbolsSeen: summary.symbolsSeen ?? summary.symbols.length,
            }
          : {}),
        ...(!sealed && fileSeamMeta.seamsTruncated
          ? {
              seamsTruncated: true,
              seamsKept: fileSeamMeta.seamsKept,
              seamsSeen: fileSeamMeta.seamsSeen,
            }
          : {}),
        ...(!sealed && summary.intentSummary ? { intent: summary.intentSummary } : {}),
        ...(!sealed && summary.dynamicSuspect && summary.dynamicReasons
          ? { dynamic_reasons: [...summary.dynamicReasons] }
          : {}),
        ...(!sealed && fileSeams.length > 0 ? { seams: [...fileSeams] } : {}),
      },
      boundary,
      version: 1,
    });

    const vis = sealed ? FactVisibilityCode.AUTHOR_ONLY : FactVisibilityCode.PUBLIC;
    if (!skipArena) {
      const fEnt = symbols.internEntity(fileNuid);
      arena.setFact(fEnt, kLineCount, FactKind.MILLI, summary.lineCount, { visibility: vis });
      arena.setFact(fEnt, kStartLine, FactKind.MILLI, 1, { visibility: vis });
      arena.setFact(fEnt, kEndLine, FactKind.MILLI, summary.lineCount, { visibility: vis });
      arena.setFact(fEnt, kSpan, FactKind.SYMBOL, symbols.internSymbol(`${relPath}:1-${summary.lineCount}`), { visibility: vis });
      arenaFactCount += 4;
    }

    let localSymMap = localSymbolNuidByFile.get(relPath);
    if (!localSymMap) {
      localSymMap = new Map<string, string>();
      localSymbolNuidByFile.set(relPath, localSymMap);
    }

    const seenKindName = new Map<string, number>();
    const fileSymNuidsByIdx: string[] = new Array(summary.symbols.length).fill('');
    for (let s = 0; s < summary.symbols.length; s += 1) {
      const sym = summary.symbols[s];
      if (!includeTests && sym.kind === 'test') continue;
      const knKey = `${sym.kind}\0${sym.name}`;
      const ordinal = seenKindName.get(knKey) ?? 0;
      seenKindName.set(knKey, ordinal + 1);
      const symNuid = buildStableSymbolNuid(relPath, sym.name, sym.kind, ordinal, rawScope);
      fileSymNuidsByIdx[s] = symNuid;
      if (nuidMigrationMap) {
        const legacySymNuid = buildLegacySymbolNuid(sym.name, i, s, rawScope);
        if (legacySymNuid !== symNuid) nuidMigrationMap[legacySymNuid] = symNuid;
      }
      if (!localSymMap.has(sym.name)) {
        localSymMap.set(sym.name, symNuid);
      }
      if (sealed) {
        sealedSymbolNuids.add(symNuid);
      }
      if (sym.exported) {
        const entry: ExportedSymbolEntry = { relPath, symNuid };
        const existingExp = exportedSymbolsByName.get(sym.name);
        if (!existingExp) {
          exportedSymbolsByName.set(sym.name, entry);
        } else if (Array.isArray(existingExp)) {
          existingExp.push(entry);
        } else {
          exportedSymbolsByName.set(sym.name, [existingExp, entry]);
        }
      }
      const callsFmt = sealed
        ? { preview: '', totalCount: 0, truncated: false }
        : formatCallsPreview(sym.calls, 6, 120);
      const callsPreview = callsFmt.preview;
      const callsTotalCount = callsFmt.totalCount;
      const callsPreviewTruncated = callsFmt.truncated;
      const symContentLines = sealed ? ['Sealed symbol.'] : [];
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
        tags: [
          'ast-ear',
          sym.kind,
          ...(sym.exported ? ['exported'] : []),
          ...(scopeTag ? [scopeTag] : []),
          ...(boxTag ? [boxTag] : []),
        ],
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
          ...(normScope ? { repo_scope: normScope } : {}),
          ...(normBox ? { service_box: normBox } : {}),
          ...(!sealed && sym.docSummary ? { doc_summary: sym.docSummary } : {}),
          ...(!sealed && sym.signature ? { signature: sym.signature } : {}),
          ...(!sealed && sym.membersPreview ? { members_preview: sym.membersPreview } : {}),
          ...(!sealed && callsPreview ? { calls_preview: callsPreview } : {}),
          ...(!sealed && callsTotalCount > 0 ? { callsTotalCount } : {}),
          ...(!sealed && callsPreviewTruncated ? { callsPreviewTruncated: true } : {}),
          ...(!sealed && sym.kind === 'test' && sym.testAssertionsSummary
            ? { test_assertions_summary: sym.testAssertionsSummary }
            : {}),
          ...(!sealed && sym.constTableSummary ? { const_table_summary: sym.constTableSummary } : {}),
          ...(!sealed && sym.isStatic ? { is_static: true } : {}),
          ...(!sealed ? { visibility: sym.visibility ?? (sym.isStatic ? 'static' : 'public') } : {}),
          ...(!sealed && (sym.visibility === 'static' || sym.isStatic)
            ? { qualified_name: sym.qualifiedName ?? qualifyStaticSymbolName(relPath, sym.name) }
            : {}),
          ...(!sealed && sym.isOpsTable ? { is_ops_table: true } : {}),
          ...(!sealed && sym.configGuards && sym.configGuards.length > 0 ? { config_guards: [...sym.configGuards] } : {}),
          ...(!sealed && sym.opsCalls && sym.opsCalls.length > 0 ? { ops_calls_unresolved: [...sym.opsCalls] } : {}),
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
            },
        version: 1,
      });
      symbolCount += 1;

      if (!skipArena) {
        const sEnt = symbols.internEntity(symNuid);
        arena.setFact(sEnt, kStartLine, FactKind.MILLI, sym.startLine, { visibility: vis });
        arena.setFact(sEnt, kEndLine, FactKind.MILLI, sym.endLine, { visibility: vis });
        arena.setFact(sEnt, kSpan, FactKind.SYMBOL, symbols.internSymbol(sym.span), { visibility: vis });
        arena.setFact(sEnt, kKind, FactKind.SYMBOL, symbols.internSymbol(sym.kind), { visibility: vis });
        arenaFactCount += 4;
      }

      emitLink({
        id: buildStableLinkId(linkPrefix, 'exp', fileNuid, sym.exported ? 'exports' : 'defines', symNuid),
        sourceNuid: fileNuid,
        targetNuid: symNuid,
        relationshipType: sym.exported ? 'exports' : 'defines',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 900,
        ...(sealed ? { isSecret: true } : {}),
      });
      if (options.onOpsCall && sym.opsCalls && sym.opsCalls.length > 0) {
        const opsGuards = sym.configGuards && sym.configGuards.length > 0 ? sym.configGuards : undefined;
        for (let oi = 0; oi < sym.opsCalls.length; oi += 1) {
          options.onOpsCall({
            sourceNuid: symNuid,
            opsSlot: sym.opsCalls[oi],
            isSecret: sealed,
            ...(opsGuards ? { configGuards: opsGuards } : {}),
          });
        }
      }
    }
    if (!skipFilesSummary) {
      symNuidsByFileIdx.set(relPath, fileSymNuidsByIdx);
    } else {
      recordLinkInputFile(summary, i, sealed, fileSymNuidsByIdx);
    }
  }

  // Second pass: resolve workspace/dist specifiers, pierce barrels by imported symbol,
  // and emit deduplicated imports, reexports, depends_on, barrel_via, and call/test edges.
  const forEachLinkInputFile = (
    visitor: (
      file: {
        readonly relPath: string;
        readonly isTestFile?: boolean;
        readonly dynamicSuspect?: boolean;
        readonly imports: readonly AstImportRecord[];
        readonly localExports?: readonly string[];
        readonly symbols: readonly VorLinkInputSymbol[];
      },
      fileIndex: number,
      sealedFile: boolean,
      hasDynamicModuleImport: boolean,
    ) => void,
  ): void => {
    flushLinkSpillPending();
    if (!skipFilesSummary) {
      for (let idx = 0; idx < files.length; idx += 1) {
        const file = files[idx];
        const hasDyn = Boolean(
          file.dynamicReasons?.includes('dynamic_import') ||
          file.dynamicReasons?.includes('computed_require'),
        );
        visitor(file, fileIndices[idx], isSealedFile(file.relPath), hasDyn);
      }
      return;
    }
    if (linkSpillPort) {
      linkSpillPort.forEachLine((line) => {
        const rec = JSON.parse(line) as VorLinkInputFile;
        visitor(rec, rec.fileIndex, rec.sealed, rec.hasDynamicModuleImport);
      });
      return;
    }
    for (let idx = 0; idx < linkInputFiles.length; idx += 1) {
      const rec = linkInputFiles[idx];
      visitor(rec, rec.fileIndex, rec.sealed, rec.hasDynamicModuleImport);
    }
  };

  const workspacePkgs = discoverWorkspacePackageEntries(repoRoot, repoRootReal, fileNuidByPath);

  interface FileExportMeta {
    readonly localExports: Set<string>;
    readonly namedReexports: Map<string, { targetRelPath: string; sourceName: string }>;
    readonly namespaceReexports: Map<string, string>;
    readonly starReexports: string[];
    readonly isBarrelCandidate: boolean;
  }
  const exportMetaByPath = new Map<string, FileExportMeta>();
  const emptyLocalExports = new Set<string>();
  const emptyNamedReexports = new Map<string, { targetRelPath: string; sourceName: string }>();
  const emptyNamespaceReexports = new Map<string, string>();
  const emptyStarReexports: string[] = [];
  const goModulePath = readGoModulePath(repoRoot);
  const goFilesByDir = new Map<string, string[]>();
  const cFilesByDir = new Map<string, string[]>();

  // Sub-pass 2A: collect export/barrel metadata plus Go/C directory maps in a single stream.
  forEachLinkInputFile((file) => {
    const ext = toAsciiLower(path.posix.extname(file.relPath));
    let namedReexports: Map<string, { targetRelPath: string; sourceName: string }> | null = null;
    let namespaceReexports: Map<string, string> | null = null;
    let starSet: Set<string> | null = null;
    for (const imp of file.imports) {
      if (imp.kind !== 'reexport') continue;
      const hit = resolveImportTargetPath(file.relPath, imp.specifier, fileNuidByPath, workspacePkgs);
      if (!hit || hit === file.relPath) continue;
      if (imp.namespaceAlias) {
        if (!namespaceReexports) namespaceReexports = new Map();
        namespaceReexports.set(imp.namespaceAlias, hit);
      } else if (imp.isWildcard) {
        if (!starSet) starSet = new Set();
        starSet.add(hit);
      } else if (imp.exportedAliases) {
        for (const exportedName of Object.keys(imp.exportedAliases)) {
          if (!namedReexports) namedReexports = new Map();
          namedReexports.set(exportedName, {
            targetRelPath: hit,
            sourceName: imp.exportedAliases[exportedName],
          });
        }
      }
    }
    const hasReexports = Boolean(namedReexports || namespaceReexports || starSet);
    if (ext !== '.c' || hasReexports) {
      let localExports: Set<string> | null = null;
      for (const sym of file.symbols) {
        if (sym.exported) {
          if (!localExports) localExports = new Set();
          localExports.add(sym.name);
        }
      }
      if (file.localExports) {
        for (const name of file.localExports) {
          if (!localExports) localExports = new Set();
          localExports.add(name);
        }
      }
      const starReexports = starSet ? Array.from(starSet).sort(compareCodeUnit) : emptyStarReexports;
      const isBarrelCandidate = hasReexports && !file.dynamicSuspect;
      exportMetaByPath.set(file.relPath, {
        localExports: localExports ?? emptyLocalExports,
        namedReexports: namedReexports ?? emptyNamedReexports,
        namespaceReexports: namespaceReexports ?? emptyNamespaceReexports,
        starReexports,
        isBarrelCandidate,
      });
    }

    if (!file.isTestFile && ext === '.go') {
      const dir = normalizeRelPath(path.posix.dirname(file.relPath)) || '.';
      let list = goFilesByDir.get(dir);
      if (!list) {
        list = [];
        goFilesByDir.set(dir, list);
      }
      list.push(file.relPath);
    }
    if (isCCppExtLower(ext)) {
      const dir = normalizeRelPath(path.posix.dirname(file.relPath)) || '.';
      let list = cFilesByDir.get(dir);
      if (!list) {
        list = [];
        cFilesByDir.set(dir, list);
      }
      list.push(file.relPath);
    }
  });
  for (const list of goFilesByDir.values()) {
    list.sort(compareCodeUnit);
  }
  for (const list of cFilesByDir.values()) {
    list.sort(compareCodeUnit);
  }

  const barrelOriginMemo = new Map<string, { origins: readonly string[]; barrels: readonly string[] }>();
  const resolveSymbolOriginsThroughBarrel = (
    entryRelPath: string,
    symName: string,
  ): { origins: readonly string[]; barrels: readonly string[] } => {
    const memoKey = `${entryRelPath}|${symName}`;
    const cached = barrelOriginMemo.get(memoKey);
    if (cached) return cached;
    const origins = new Set<string>();
    const barrels = new Set<string>();
    const visited = new Set<string>();
    const visit = (curPath: string, curSym: string, depth: number): boolean => {
      if (depth > 16) return false;
      const vk = `${curPath}|${curSym}`;
      if (visited.has(vk)) return false;
      visited.add(vk);
      const meta = exportMetaByPath.get(curPath);
      if (!meta) return false;
      if (meta.localExports.has(curSym)) {
        origins.add(curPath);
        return true;
      }
      const nsTarget = meta.namespaceReexports.get(curSym);
      if (nsTarget) {
        barrels.add(curPath);
        origins.add(nsTarget);
        return true;
      }
      const namedTarget = meta.namedReexports.get(curSym);
      if (namedTarget) {
        const found = visit(namedTarget.targetRelPath, namedTarget.sourceName, depth + 1);
        if (found) barrels.add(curPath);
        return found;
      }
      if (meta.starReexports.length > 0) {
        let foundAny = false;
        for (const st of meta.starReexports) {
          if (visit(st, curSym, depth + 1)) foundAny = true;
        }
        if (foundAny) barrels.add(curPath);
        return foundAny;
      }
      return false;
    };
    visit(entryRelPath, symName, 0);
    const out = {
      origins: Array.from(origins).sort(compareCodeUnit),
      barrels: Array.from(barrels).sort(compareCodeUnit),
    };
    barrelOriginMemo.set(memoKey, out);
    return out;
  };

  const transitiveReexportMemo = new Map<string, readonly string[]>();
  const collectTransitiveReexportFiles = (entryRelPath: string): readonly string[] => {
    const cached = transitiveReexportMemo.get(entryRelPath);
    if (cached) return cached;
    const out = new Set<string>();
    const stack: Array<{ p: string; d: number }> = [{ p: entryRelPath, d: 0 }];
    while (stack.length > 0) {
      const { p, d } = stack.pop()!;
      if (out.has(p) || d > 16) continue;
      out.add(p);
      const meta = exportMetaByPath.get(p);
      if (!meta) continue;
      for (const st of meta.starReexports) {
        if (!out.has(st)) stack.push({ p: st, d: d + 1 });
      }
      for (const target of meta.namedReexports.values()) {
        if (!out.has(target.targetRelPath)) stack.push({ p: target.targetRelPath, d: d + 1 });
      }
      for (const nsTarget of meta.namespaceReexports.values()) {
        if (!out.has(nsTarget)) stack.push({ p: nsTarget, d: d + 1 });
      }
    }
    const result = Array.from(out).sort(compareCodeUnit);
    transitiveReexportMemo.set(entryRelPath, result);
    return result;
  };

  const importedSet = new Set<string>();
  const recordImportedTarget = (dstRelPath: string): void => {
    for (const rp of collectTransitiveReexportFiles(dstRelPath)) {
      importedSet.add(rp);
    }
  };

  const seenImpKeys = new Set<string>();
  const seenDepKeys = new Set<string>();
  const seenBarrelViaKeys = new Set<string>();
  const emitDepEdge = (
    srcNuid: string,
    dstNuid: string,
    relType: 'imports' | 'reexports',
    isSecret: boolean,
  ): void => {
    if (srcNuid === dstNuid) return;
    const impKey = `${srcNuid}|${dstNuid}|${relType}`;
    if (!seenImpKeys.has(impKey)) {
      seenImpKeys.add(impKey);
      emitLink({
        id: buildStableLinkId(linkPrefix, 'imp', srcNuid, relType, dstNuid),
        sourceNuid: srcNuid,
        targetNuid: dstNuid,
        relationshipType: relType,
        direction: 'forward',
        axis: 'causal',
        weightMilli: 800,
        ...(isSecret ? { isSecret: true } : {}),
      });
    }
    const depKey = `${srcNuid}|${dstNuid}`;
    if (!seenDepKeys.has(depKey)) {
      seenDepKeys.add(depKey);
      emitLink({
        id: buildStableLinkId(linkPrefix, 'dep', srcNuid, 'depends_on', dstNuid),
        sourceNuid: srcNuid,
        targetNuid: dstNuid,
        relationshipType: 'depends_on',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 750,
        ...(isSecret ? { isSecret: true } : {}),
      });
    }
  };
  const emitBarrelVia = (srcNuid: string, barrelNuid: string, isSecret: boolean): void => {
    if (srcNuid === barrelNuid) return;
    const bvKey = `${srcNuid}|${barrelNuid}`;
    if (seenBarrelViaKeys.has(bvKey)) return;
    seenBarrelViaKeys.add(bvKey);
    emitLink({
      id: buildStableLinkId(linkPrefix, 'bvia', srcNuid, 'barrel_via', barrelNuid),
      sourceNuid: srcNuid,
      targetNuid: barrelNuid,
      relationshipType: 'barrel_via',
      direction: 'forward',
      axis: 'compositional',
      weightMilli: 300,
      ...(isSecret ? { isSecret: true } : {}),
    });
  };

  const repoCtx: VorRepoContext = {
    repoRoot,
    workspacePkgs,
    goModulePath,
    goFilesByDir,
    cIncludeDirs,
  };

  // Sub-pass 2B: resolve imports, barrel piercing, and calls/tests in exact file order.
  forEachLinkInputFile((file, _fileIndex, sealedFile, hasDynamicModuleImport) => {
    const fileNuid = fileNuidByPath.get(file.relPath);
    if (!fileNuid) return;
    seenImpKeys.clear();
    seenDepKeys.clear();
    seenBarrelViaKeys.clear();
    importedSet.clear();
    const extractor = getVorLanguageExtractor(file.relPath);

    for (const imp of file.imports) {
      const resolvedRaw = extractor.resolveImport
        ? extractor.resolveImport(file.relPath, imp.specifier, fileNuidByPath, repoCtx, imp.importedNames)
        : resolveImportTargetPath(file.relPath, imp.specifier, fileNuidByPath, workspacePkgs);
      if (!resolvedRaw) continue;
      if (Array.isArray(resolvedRaw)) {
        for (const targetPath of resolvedRaw) {
          const tgtNuid = fileNuidByPath.get(targetPath);
          if (!tgtNuid || tgtNuid === fileNuid) continue;
          const isHitSecret = sealedFile || isSealedFile(targetPath);
          emitDepEdge(fileNuid, tgtNuid, imp.kind === 'reexport' ? 'reexports' : 'imports', isHitSecret);
          if (imp.kind !== 'reexport') {
            recordImportedTarget(targetPath);
          }
        }
        continue;
      }
      const hit = resolvedRaw as string;
      const tgtFileNuid = fileNuidByPath.get(hit);
      if (!tgtFileNuid || tgtFileNuid === fileNuid) continue;
      const isHitSecret = sealedFile || isSealedFile(hit);

      if (imp.kind === 'reexport') {
        emitDepEdge(fileNuid, tgtFileNuid, 'reexports', isHitSecret);
        continue;
      }

      const tgtMeta = exportMetaByPath.get(hit);
      if (
        tgtMeta?.isBarrelCandidate &&
        !imp.isWildcard &&
        imp.importedNames &&
        imp.importedNames.length > 0
      ) {
        const piercedOrigins = new Set<string>();
        const traversedBarrels = new Set<string>([hit]);
        let anyUnresolved = false;
        for (const symName of imp.importedNames) {
          const resolved = resolveSymbolOriginsThroughBarrel(hit, symName);
          if (resolved.origins.length === 0) {
            anyUnresolved = true;
          } else {
            for (const o of resolved.origins) piercedOrigins.add(o);
            for (const b of resolved.barrels) traversedBarrels.add(b);
          }
        }
        const sortedOrigins = Array.from(piercedOrigins).sort(compareCodeUnit);
        for (const originPath of sortedOrigins) {
          const oNuid = fileNuidByPath.get(originPath);
          if (oNuid && oNuid !== fileNuid) {
            emitDepEdge(fileNuid, oNuid, 'imports', sealedFile || isSealedFile(originPath));
            recordImportedTarget(originPath);
          }
        }
        if (!anyUnresolved && piercedOrigins.size > 0) {
          const sortedBarrels = Array.from(traversedBarrels).sort(compareCodeUnit);
          for (const bPath of sortedBarrels) {
            if (piercedOrigins.has(bPath)) continue;
            const bNuid = fileNuidByPath.get(bPath);
            if (bNuid && bNuid !== fileNuid) {
              emitBarrelVia(fileNuid, bNuid, sealedFile || isSealedFile(bPath));
            }
          }
        } else {
          // Fail-closed conservative fallback when any imported symbol cannot be traced.
          emitDepEdge(fileNuid, tgtFileNuid, 'imports', isHitSecret);
          recordImportedTarget(hit);
        }
      } else {
        emitDepEdge(fileNuid, tgtFileNuid, 'imports', isHitSecret);
        recordImportedTarget(hit);
      }
    }

    const localSymMap = localSymbolNuidByFile.get(file.relPath);
    const fileExtLower = toAsciiLower(path.posix.extname(file.relPath));
    const isCFile = isCCppExtLower(fileExtLower);
    const sameGoPkgFiles =
      fileExtLower === '.go'
        ? goFilesByDir.get(normalizeRelPath(path.posix.dirname(file.relPath)) || '.')
        : undefined;
    const sameCDirFiles = isCFile
      ? cFilesByDir.get(normalizeRelPath(path.posix.dirname(file.relPath)) || '.')
      : undefined;
    const fileSymNuids = symNuidsByFileIdx.get(file.relPath);
    for (let s = 0; s < file.symbols.length; s += 1) {
      const sym = file.symbols[s];
      if (!includeTests && sym.kind === 'test') continue;
      const symIdx = sym.index !== undefined ? sym.index : s;
      const symNuid =
        sym.symNuid ||
        fileSymNuids?.[symIdx] ||
        localSymMap?.get(sym.name) ||
        buildStableSymbolNuid(file.relPath, sym.name, sym.kind, 0, rawScope);
      const seenTargets = new Set<string>();
      let seenUnresolved: Set<string> | null = null;
      const onUnresolvedCall = options.onUnresolvedCall;
      for (const callee of sym.calls) {
        let tgtNuid: string | undefined;
        if (localSymMap?.has(callee)) {
          tgtNuid = localSymMap.get(callee);
        } else {
          const candidates = exportedSymbolsByName.get(callee);
          if (candidates) {
            if (Array.isArray(candidates)) {
              if (importedSet.size > 0) {
                const matched = candidates.find((c) => importedSet.has(c.relPath));
                if (matched) tgtNuid = matched.symNuid;
              }
              if (!tgtNuid && sameGoPkgFiles) {
                const samePkgMatch = candidates.find(
                  (c) => c.relPath !== file.relPath && sameGoPkgFiles.includes(c.relPath),
                );
                if (samePkgMatch) tgtNuid = samePkgMatch.symNuid;
              }
              if (!tgtNuid && isCFile) {
                const preferC = (list: ExportedSymbolEntry[]) =>
                  list.find((c) => toAsciiLower(path.posix.extname(c.relPath)) === '.c') ?? list[0];
                if (sameCDirFiles) {
                  const siblingMatches = candidates.filter(
                    (c) => c.relPath !== file.relPath && sameCDirFiles.includes(c.relPath),
                  );
                  if (siblingMatches.length > 0) tgtNuid = preferC(siblingMatches).symNuid;
                }
                if (!tgtNuid && importedSet.size > 0) {
                  let declaredInIncludedHeader = false;
                  for (const hPath of importedSet) {
                    if (
                      exportMetaByPath.get(hPath)?.localExports.has(callee) ||
                      localSymbolNuidByFile.get(hPath)?.has(callee)
                    ) {
                      declaredInIncludedHeader = true;
                      break;
                    }
                  }
                  if (declaredInIncludedHeader) {
                    const implMatches = candidates.filter((c) => c.relPath !== file.relPath);
                    if (implMatches.length > 0) tgtNuid = preferC(implMatches).symNuid;
                  }
                }
                if (!tgtNuid) {
                  const cImpls = candidates.filter(
                    (c) => c.relPath !== file.relPath && toAsciiLower(path.posix.extname(c.relPath)) === '.c',
                  );
                  if (cImpls.length === 1) tgtNuid = cImpls[0].symNuid;
                }
              }
              if (!tgtNuid && hasDynamicModuleImport) {
                tgtNuid = candidates[0].symNuid;
              }
            } else {
              if (importedSet.size > 0 && importedSet.has(candidates.relPath)) {
                tgtNuid = candidates.symNuid;
              } else if (
                sameGoPkgFiles &&
                candidates.relPath !== file.relPath &&
                sameGoPkgFiles.includes(candidates.relPath)
              ) {
                tgtNuid = candidates.symNuid;
              } else if (isCFile && candidates.relPath !== file.relPath) {
                if (sameCDirFiles && sameCDirFiles.includes(candidates.relPath)) {
                  tgtNuid = candidates.symNuid;
                } else if (importedSet.size > 0) {
                  let declaredInIncludedHeader = false;
                  for (const hPath of importedSet) {
                    if (
                      exportMetaByPath.get(hPath)?.localExports.has(callee) ||
                      localSymbolNuidByFile.get(hPath)?.has(callee)
                    ) {
                      declaredInIncludedHeader = true;
                      break;
                    }
                  }
                  if (declaredInIncludedHeader) {
                    tgtNuid = candidates.symNuid;
                  }
                }
                if (!tgtNuid && toAsciiLower(path.posix.extname(candidates.relPath)) === '.c') {
                  tgtNuid = candidates.symNuid;
                }
              }
              if (!tgtNuid && hasDynamicModuleImport) {
                tgtNuid = candidates.symNuid;
              }
            }
          }
        }
        if (!tgtNuid) {
          if (onUnresolvedCall) {
            if (!seenUnresolved) seenUnresolved = new Set<string>();
            if (!seenUnresolved.has(callee)) {
              seenUnresolved.add(callee);
              const symGuards = sym.configGuards;
              const calleeGuards = sym.callConfigGuards?.[callee];
              let mergedGuards: string[] | undefined;
              if ((symGuards && symGuards.length > 0) || (calleeGuards && calleeGuards.length > 0)) {
                const gSet = new Set<string>();
                if (symGuards) {
                  for (let gi = 0; gi < symGuards.length && gSet.size < 8; gi += 1) gSet.add(symGuards[gi]);
                }
                if (calleeGuards) {
                  for (let gi = 0; gi < calleeGuards.length && gSet.size < 8; gi += 1) gSet.add(calleeGuards[gi]);
                }
                mergedGuards = Array.from(gSet).sort(compareCodeUnit);
              }
              onUnresolvedCall({
                sourceNuid: symNuid,
                targetSymbol: callee,
                relationshipType: sym.kind === 'test' ? 'tests' : 'calls',
                isSecret: sealedFile,
                ...(mergedGuards && mergedGuards.length > 0 ? { configGuards: mergedGuards } : {}),
              });
            }
          }
          continue;
        }
        if (tgtNuid === symNuid || seenTargets.has(tgtNuid)) continue;
        seenTargets.add(tgtNuid);
        const isCallSecret = sealedFile || sealedSymbolNuids.has(tgtNuid);
        const symGuards = sym.configGuards;
        const calleeGuards = sym.callConfigGuards?.[callee];
        let mergedGuards: string[] | undefined;
        if ((symGuards && symGuards.length > 0) || (calleeGuards && calleeGuards.length > 0)) {
          const gSet = new Set<string>();
          if (symGuards) {
            for (let gi = 0; gi < symGuards.length && gSet.size < 8; gi += 1) gSet.add(symGuards[gi]);
          }
          if (calleeGuards) {
            for (let gi = 0; gi < calleeGuards.length && gSet.size < 8; gi += 1) gSet.add(calleeGuards[gi]);
          }
          mergedGuards = Array.from(gSet).sort(compareCodeUnit);
        }
        const relType = sym.kind === 'test' ? 'tests' : 'calls';
        emitLink({
          id: buildStableLinkId(linkPrefix, 'call', symNuid, relType, tgtNuid),
          sourceNuid: symNuid,
          targetNuid: tgtNuid,
          relationshipType: relType,
          direction: 'forward',
          axis: 'causal',
          weightMilli: 700,
          ...(isCallSecret ? { isSecret: true } : {}),
          ...(mergedGuards && mergedGuards.length > 0 ? { configGuards: mergedGuards } : {}),
        });
      }
    }
  });

  exportMetaByPath.clear();
  barrelOriginMemo.clear();
  transitiveReexportMemo.clear();
  importedSet.clear();
  seenImpKeys.clear();
  seenDepKeys.clear();
  seenBarrelViaKeys.clear();
  goFilesByDir.clear();
  cFilesByDir.clear();
  fileNuidByPath.clear();
  exportedSymbolsByName.clear();
  localSymbolNuidByFile.clear();
  symNuidsByFileIdx.clear();
  sealedSymbolNuids.clear();
  } finally {
    sealedSymbolNuids.clear();
    linkInputFiles.length = 0;
    linkSpillPendingLines.length = 0;
    if (linkSpillDir) {
      try {
        fs.rmSync(linkSpillDir, { recursive: true, force: true });
      } catch {
        // non-fatal temp spill cleanup failure
      }
      linkSpillDir = null;
    }
    linkSpillPort = null;
  }

  // Bounded safe config seam scan (names/crons only; NEVER opens secret files)
  const MAX_CONFIG_FILES = 64;
  const MAX_CONFIG_BYTES = 256 * 1024;
  let skippedSecretFilesCount = 0;
  const seenConfigRel = new Set<string>();
  const configCandidates: string[] = [];
  const scanConfigDir = (absDir: string, depth: number, maxDepth: number): void => {
    if (depth > maxDepth || !isContainedInsideRoot(repoRootReal, absDir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => compareCodeUnit(a.name, b.name));
    for (const ent of entries) {
      if (ent.name === '.' || ent.name === '..') continue;
      if (ent.isDirectory()) {
        if (isDirExcluded(ent.name, overrideSet)) {
          recordSkippedExcludedDir(skippedDirs, repoRoot, path.join(absDir, ent.name), ent.name);
          continue;
        }
        if (depth < maxDepth) {
          scanConfigDir(path.join(absDir, ent.name), depth + 1, maxDepth);
        }
        continue;
      }
      if (!ent.isFile()) continue;
      const absFile = path.join(absDir, ent.name);
      const relPath = normalizeRelPath(path.relative(repoRoot, absFile));
      if (!relPath || seenConfigRel.has(relPath)) continue;
      seenConfigRel.add(relPath);
      if (isSecretConfigFile(relPath)) {
        skippedSecretFilesCount += 1;
        continue;
      }
      if (configCandidates.length < MAX_CONFIG_FILES && isAllowedConfigFile(relPath)) {
        configCandidates.push(relPath);
      }
    }
  };
  scanConfigDir(repoRoot, 0, 0);
  for (const relRoot of includeRoots) {
    const absRoot = path.resolve(repoRoot, relRoot);
    if (absRoot !== repoRoot && isContainedInsideRoot(repoRootReal, absRoot) && fs.existsSync(absRoot) && fs.statSync(absRoot).isDirectory()) {
      scanConfigDir(absRoot, 0, 2);
    }
  }
  configCandidates.sort(compareCodeUnit);
  let cfgIdx = 0;
  if (!skipConfigScan) for (const relPath of configCandidates) {
    if (isSealedFile(relPath) || isSecretConfigFile(relPath)) continue;
    const absFile = path.join(repoRoot, relPath);
    if (!isContainedInsideRoot(repoRootReal, absFile)) continue;
    let content = '';
    try {
      const stat = fs.statSync(absFile);
      if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) continue;
      content = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }
    const cfgSeams = extractSeamsFromConfig(
      relPath,
      content,
      normScope || undefined,
      options.onOverflowSeam
        ? { onOverflowSeam: (seam) => options.onOverflowSeam!({ relPath, isSecret: false, seam }) }
        : undefined,
    );
    if (cfgSeams.length === 0) continue;
    const cfgSeamMeta = readVorSeamExtractMeta(cfgSeams);
    if (cfgSeamMeta.seamsTruncated) truncatedSeamFilesCount += 1;
    const cfgNuid = `ODIN-MOD-CFG_${scopePrefix}${slugToken(relPath)}_${cfgIdx}`;
    cfgIdx += 1;
    const summaryText = `Config seam index for ${relPath} (${cfgSeams.length} name-only seams)`;
    cards.push({
      id: cfgNuid,
      nuid: cfgNuid,
      title: relPath,
      type: 'MOD',
      sig: 'MOD',
      tags: [
        'ast-ear',
        'module',
        'vor-config',
        ...(scopeTag ? [scopeTag] : []),
        ...(boxTag ? [boxTag] : []),
      ],
      content: summaryText,
      fields: {
        file_path: relPath,
        summary: summaryText,
        seams: [...cfgSeams],
        ...(cfgSeamMeta.seamsTruncated
          ? {
              seamsTruncated: true,
              seamsKept: cfgSeamMeta.seamsKept,
              seamsSeen: cfgSeamMeta.seamsSeen,
            }
          : {}),
        ...(normScope ? { repo_scope: normScope } : {}),
        ...(normBox ? { service_box: normBox } : {}),
      },
      boundary: {
        state: 'open' as const,
        ...defaultPermsForBoundaryState('open'),
        clearance: 'public' as const,
      },
      version: 1,
    });
  }

  // Opt-in deterministic Markdown doc section indexing (`--include-docs` / DF-3)
  const includeDocs = Boolean(options.includeDocs);
  let docFileCount = 0;
  let docSectionCount = 0;
  if (includeDocs) {
    const docCap = Math.min(discovered.maxFiles, MAX_DOC_FILES_DEFAULT);
    const seenDocRel = new Set<string>();
    const docCandidates: string[] = [];
    const visitedDocDirs = new Set<string>();
    const scanDocDir = (absDir: string, depth: number, maxDepth: number): void => {
      if (depth > maxDepth || docCandidates.length >= docCap || !isContainedInsideRoot(repoRootReal, absDir)) return;
      let dirReal: string;
      try {
        dirReal = fs.realpathSync(absDir);
      } catch {
        return;
      }
      if (visitedDocDirs.has(dirReal)) return;
      visitedDocDirs.add(dirReal);
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
      } catch {
        return;
      }
      for (const ent of entries) {
        if (docCandidates.length >= docCap) break;
        if (ent.name === '.' || ent.name === '..') continue;
        if (EXCLUDED_FILES.has(ent.name) || isSecretOrEnvEntry(ent.name) || isProtectedDir(ent.name)) continue;
        const absEntry = path.join(absDir, ent.name);
        let lst: fs.Stats;
        try {
          lst = fs.lstatSync(absEntry);
        } catch {
          continue;
        }
        if (lst.isSymbolicLink() && !isContainedInsideRoot(repoRootReal, absEntry)) continue;
        if (ent.isDirectory() || (lst.isSymbolicLink() && fs.statSync(absEntry).isDirectory())) {
          if (isDirExcluded(ent.name, overrideSet)) continue;
          if (depth < maxDepth) {
            scanDocDir(absEntry, depth + 1, maxDepth);
          }
          continue;
        }
        if (!(ent.isFile() || lst.isSymbolicLink()) || !DOC_EXT_RE.test(ent.name)) continue;
        if (!isContainedInsideRoot(repoRootReal, absEntry)) continue;
        const relPath = normalizeRelPath(path.relative(repoRoot, absEntry));
        if (!relPath || seenDocRel.has(relPath) || isSealedFile(relPath)) continue;
        seenDocRel.add(relPath);
        docCandidates.push(relPath);
      }
    };
    scanDocDir(repoRoot, 0, 0);
    const docsRoot = path.join(repoRoot, 'docs');
    if (fs.existsSync(docsRoot) && isContainedInsideRoot(repoRootReal, docsRoot)) {
      scanDocDir(docsRoot, 0, MAX_DOC_DIR_DEPTH);
    }
    docCandidates.sort(compareCodeUnit);
    const docContainerId = normBox ? `box:${normBox}` : (normScope ? `scope:${normScope}` : 'vault:root');
    let docIdx = 0;
    for (const relPath of docCandidates) {
      if (isSealedFile(relPath) || isSecretOrEnvEntry(path.posix.basename(relPath))) continue;
      const absFile = path.join(repoRoot, relPath);
      if (!isContainedInsideRoot(repoRootReal, absFile)) continue;
      let text = '';
      try {
        const stat = fs.statSync(absFile);
        if (!stat.isFile() || stat.size > MAX_DOC_BYTES) continue;
        text = fs.readFileSync(absFile, 'utf8');
      } catch {
        continue;
      }
      const sections = extractMarkdownSections(relPath, text);
      let lineCount = 1;
      let nlPos = text.indexOf('\n');
      while (nlPos !== -1) {
        lineCount += 1;
        nlPos = text.indexOf('\n', nlPos + 1);
      }
      const docFileNuid = `ODIN-DOC-${scopePrefix}${slugToken(relPath)}_${docIdx}`;
      const fileSummary = sections[0]?.summary ?? `Markdown document ${relPath}`;
      const fileContent = `Markdown document ${relPath} (${sections.length} section(s))`;
      cards.push({
        id: docFileNuid,
        nuid: docFileNuid,
        title: relPath,
        type: 'DOC',
        sig: 'DOC',
        parentContainerId: docContainerId,
        tags: [
          'ast-ear',
          'doc',
          'vor-doc',
          ...(scopeTag ? [scopeTag] : []),
          ...(boxTag ? [boxTag] : []),
        ],
        content: fileContent,
        fields: {
          file_path: relPath,
          span: `${relPath}:1-${lineCount}`,
          section_count: sections.length,
          summary: fileSummary,
          parent_container_id: docContainerId,
          ...(normScope ? { repo_scope: normScope } : {}),
          ...(normBox ? { service_box: normBox } : {}),
        },
        boundary: {
          state: 'open' as const,
          ...defaultPermsForBoundaryState('open'),
          clearance: 'public' as const,
        },
        version: 1,
      });
      docFileCount += 1;

      for (let secIdx = 0; secIdx < sections.length; secIdx += 1) {
        const sec = sections[secIdx];
        const secNuid = `ODIN-DOC-SEC_${scopePrefix}${slugToken(relPath)}_${secIdx}`;
        cards.push({
          id: secNuid,
          nuid: secNuid,
          title: `${relPath} :: ${sec.heading}`,
          type: 'DOC',
          sig: 'DOC',
          parentContainerId: docFileNuid,
          tags: [
            'ast-ear',
            'doc',
            'vor-doc-section',
            ...(scopeTag ? [scopeTag] : []),
            ...(boxTag ? [boxTag] : []),
          ],
          content: sec.body,
          fields: {
            file_path: relPath,
            heading: sec.heading,
            heading_level: sec.level,
            start_line: sec.startLine,
            end_line: sec.endLine,
            span: sec.span,
            summary: sec.summary,
            parent_container_id: docFileNuid,
            ...(normScope ? { repo_scope: normScope } : {}),
            ...(normBox ? { service_box: normBox } : {}),
          },
          boundary: {
            state: 'open' as const,
            ...defaultPermsForBoundaryState('open'),
            clearance: 'public' as const,
          },
          version: 1,
        });
        emitLink({
          id: `${linkPrefix}ast-doc-${docIdx}-sec-${secIdx}`,
          sourceNuid: docFileNuid,
          targetNuid: secNuid,
          relationshipType: 'contains',
          direction: 'forward',
          axis: 'compositional',
          weightMilli: 900,
        });
        docSectionCount += 1;
      }
      docIdx += 1;
    }
  }

  attachPantheonOrganAliases(cards);

  const engine = options.skipEngine
    ? (undefined as unknown as LoreEngineInstance)
    : (options.engine ?? createEngine());
  if (engine) {
    const world = engine.store.getWorld('default');
    for (const card of cards) {
      world.cards.set(card.nuid, card);
    }
    for (const link of links) {
      world.links.push(link);
    }
  }

  const skippedExcludedDirs = Array.from(skippedDirs).sort(compareCodeUnit);
  const emptyScanHint = fileCount === 0 && skippedExcludedDirs.length > 0
    ? `No source files found. Skipped excluded directories: ${skippedExcludedDirs.join(', ')}. Pass --include-excluded-dirs <dir1,dir2> to include any of these non-secret directories.`
    : undefined;

  return {
    fileCount,
    symbolCount,
    linkCount,
    arenaFactCount,
    includeRoots: [...includeRoots],
    truncatedByCap,
    skippedSecretFilesCount,
    skippedExcludedDirs,
    truncatedSymbolFilesCount,
    truncatedSeamFilesCount,
    ...(includeDocs ? { docFileCount, docSectionCount } : {}),
    ...(emptyScanHint ? { emptyScanHint } : {}),
    ...(nuidMigrationMap ? { nuidMigrationMap } : {}),
    files,
    cards,
    links,
    symbols,
    arena,
    engine,
  };
}

export const DEFAULT_CODE_DIALECT_OVERLAY_MAX_SYMBOLS = 512 as const;

export interface CodeDialectFrameOverlayOptions {
  readonly baseLexicon: YggdrasilLexicalGraph;
  readonly containerId?: string;
  readonly boundary?: CoreNodeBoundary;
  readonly observerClearance?: FieldVisibility;
  readonly parentLayers?: readonly LexicalOverlayLayer[];
  readonly cards?: readonly CoreCardRecord[];
  readonly files?: readonly SourceFileAstSummary[];
  readonly maxSymbols?: number;
}

export interface CodeDialectFrameOverlayResult {
  readonly overlay: LexicalOverlayView;
  readonly containerId: string;
  readonly projectedCount: number;
  readonly truncatedByCap: boolean;
  readonly frameIds: readonly string[];
}

function normalizeCodeDialectToken(raw: string): string {
  const lowered = coreToAsciiLower(String(raw ?? '').trim());
  return lowered.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
}

function inferArityFromSignature(sigText: string | undefined, explicitArity: unknown): 0 | 1 | 2 | 3 {
  if (typeof explicitArity === 'number' && Number.isFinite(explicitArity)) {
    const n = Math.trunc(explicitArity);
    return (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : 3);
  }
  if (!sigText) return 0;
  const open = sigText.indexOf('(');
  const close = sigText.indexOf(')', open + 1);
  if (open < 0 || close <= open + 1) return 0;
  const inner = sigText.slice(open + 1, close).trim();
  if (!inner) return 0;
  const count = inner.split(',').filter((p) => p.trim().length > 0).length;
  return (count <= 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3);
}

function inferCodeRegisterPolarity(input: {
  readonly kind: string;
  readonly exported: boolean;
  readonly isStatic?: boolean;
  readonly tags?: readonly string[];
}): LexicalRegisterPolarity {
  const tagSet = new Set((input.tags ?? []).map((t) => coreToAsciiLower(t)));
  if (tagSet.has('deprecated') || tagSet.has('legacy')) {
    return { register: 'archaic', intensityMilli: -300 };
  }
  if (input.kind === 'test' || tagSet.has('test')) {
    return { register: 'colloquial', intensityMilli: 0 };
  }
  if (input.exported) {
    return { register: 'formal', intensityMilli: 500 };
  }
  if (input.isStatic || tagSet.has('internal')) {
    return { register: 'technical', intensityMilli: 250 };
  }
  return { register: 'technical', intensityMilli: 200 };
}

function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value.split(',').map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Projects extracted code symbol/card metadata into a strictly read-only `LexicalOverlayView`
 * layer scoped by container clearance. Never mutates `baseLexicon` (prose base spine).
 */
export function projectCodeDialectFrameOverlay(
  options: CodeDialectFrameOverlayOptions,
): CodeDialectFrameOverlayResult {
  const containerId = options.containerId ?? 'code-dialect:default';
  const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
  const overlay = new LexicalOverlayView(options.baseLexicon, {
    observerClearance,
    containerId,
    ...(options.boundary ? { boundary: options.boundary } : {}),
    ...(options.parentLayers ? { parentLayers: options.parentLayers } : {}),
  });

  if (!isContainerBoundaryVisibleToObserver(options.boundary, observerClearance)) {
    return { overlay, containerId, projectedCount: 0, truncatedByCap: false, frameIds: [] };
  }

  const maxSymbols = Math.max(
    1,
    Math.min(2048, Math.trunc(options.maxSymbols ?? DEFAULT_CODE_DIALECT_OVERLAY_MAX_SYMBOLS)),
  );
  const candidates: Array<{ sortKey: string; node: LexicalSynsetNode }> = [];
  const seenIds = new Set<string>();

  const pushNode = (node: LexicalSynsetNode, sortKey: string): void => {
    if (seenIds.has(node.id)) return;
    seenIds.add(node.id);
    candidates.push({ sortKey, node });
  };

  for (const card of options.cards ?? []) {
    if (!card || card.deleted) continue;
    if (!isContainerBoundaryVisibleToObserver(card.boundary, observerClearance)) continue;
    const fields = card.fields ?? {};
    const symbolName =
      typeof fields.symbol_name === 'string' && fields.symbol_name.trim()
        ? fields.symbol_name.trim()
        : card.title;
    const normLemma = normalizeCodeDialectToken(symbolName);
    if (!normLemma) continue;
    const symbolKind = typeof fields.symbol_kind === 'string' ? coreToAsciiLower(fields.symbol_kind) : 'const';
    const isVerb = symbolKind === 'function' || symbolKind === 'method' || symbolKind === 'test';
    const pos: LexicalSynsetNode['pos'] = isVerb ? 'VERB' : 'NOUN';
    const posChar = isVerb ? 'v' : 'n';
    const id = `code:${normLemma}.${posChar}.01`;

    const callsList = toStringList(fields.calls_preview);
    const invariantsList = [
      ...toStringList(fields.invariants),
      ...toStringList(fields.entails),
      ...toStringList(fields.causes),
      ...toStringList(fields.config_guards),
    ];
    const preconditions = toStringList(fields.preconditions);
    const effects = toStringList(fields.effects);
    const wrapsRaw = typeof fields.wraps === 'string'
      ? fields.wraps.trim()
      : typeof fields.derives_from === 'string'
        ? fields.derives_from.trim()
        : '';
    const exported = fields.exported === true || fields.visibility === 'public';
    const arity = inferArityFromSignature(
      typeof fields.signature === 'string' ? fields.signature : undefined,
      fields.arity,
    );
    const registerPolarity = inferCodeRegisterPolarity({
      kind: symbolKind,
      exported,
      isStatic: fields.visibility === 'static',
      tags: card.tags,
    });
    const uniqueInvariants = Array.from(new Set(invariantsList.map((x) => coreToAsciiLower(x)).filter(Boolean))).sort(compareCodeUnit);
    const tropRef = callsList.length > 0 ? normalizeCodeDialectToken(callsList[0]) : '';
    const derivesBase = wrapsRaw ? normalizeCodeDialectToken(wrapsRaw) : '';

    pushNode(
      {
        id,
        lemma: normLemma,
        pos,
        gloss: typeof fields.summary === 'string' && fields.summary.trim()
          ? fields.summary.trim().slice(0, 200)
          : `Code-dialect ${symbolKind} frame for ${symbolName}.`,
        sig: String(card.sig || 'TEC').toUpperCase(),
        hypernymId: isVerb ? 'act.v.01' : 'entity.n.01',
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: [],
        tags: ['code-dialect', symbolKind, ...(exported ? ['exported'] : ['internal'])],
        contextCueTags: callsList.slice(0, 6).map((c) => normalizeCodeDialectToken(c)).filter(Boolean),
        arity,
        ...(preconditions.length > 0 ? { preconditions: preconditions.slice(0, 8) } : {}),
        ...(effects.length > 0 ? { effects: effects.slice(0, 8) } : {}),
        ...(tropRef ? { troponymOf: `code:${tropRef}.v.01` } : {}),
        ...(uniqueInvariants.length > 0 ? { entails: uniqueInvariants.slice(0, 6), causes: uniqueInvariants.slice(0, 6) } : {}),
        ...(derivesBase ? { derivesFrom: { baseId: `code:${derivesBase}.${posChar}.01`, affixRuleId: 'adapter' } } : {}),
        registerPolarity,
        status: 'provisional',
        provenance: `vor:${containerId}`,
      },
      id,
    );
  }

  for (const file of options.files ?? []) {
    if (!file) continue;
    for (const sym of file.symbols ?? []) {
      const normLemma = normalizeCodeDialectToken(sym.qualifiedName ?? sym.name);
      if (!normLemma) continue;
      const isVerb = sym.kind === 'function' || sym.kind === 'test';
      const pos: LexicalSynsetNode['pos'] = isVerb ? 'VERB' : 'NOUN';
      const posChar = isVerb ? 'v' : 'n';
      const id = `code:${normLemma}.${posChar}.01`;
      const arity = inferArityFromSignature(sym.signature, undefined);
      const tropRef = sym.calls.length > 0 ? normalizeCodeDialectToken(sym.calls[0]) : '';
      const guards = (sym.configGuards ?? []).map((g) => coreToAsciiLower(g)).filter(Boolean).sort(compareCodeUnit);
      const ops = (sym.opsCalls ?? []).map((o) => normalizeCodeDialectToken(o)).filter(Boolean);
      const baseRef = sym.bases && sym.bases.length > 0 ? normalizeCodeDialectToken(sym.bases[0]) : '';
      const registerPolarity = inferCodeRegisterPolarity({
        kind: sym.kind,
        exported: sym.exported,
        isStatic: sym.isStatic,
      });

      pushNode(
        {
          id,
          lemma: normLemma,
          pos,
          gloss: (sym.docSummary ?? `Code-dialect ${sym.kind} frame at ${sym.span}.`).slice(0, 200),
          sig: 'TEC',
          hypernymId: isVerb ? 'act.v.01' : 'entity.n.01',
          hyponymIds: [],
          meronymPartIds: [],
          holonymIds: [],
          synonyms: [],
          antonyms: [],
          inflections: [],
          tags: ['code-dialect', sym.kind, ...(sym.exported ? ['exported'] : ['internal'])],
          contextCueTags: sym.calls.slice(0, 6).map((c) => normalizeCodeDialectToken(c)).filter(Boolean),
          arity,
          ...(guards.length > 0 ? { preconditions: guards.slice(0, 8), entails: guards.slice(0, 6), causes: guards.slice(0, 6) } : {}),
          ...(ops.length > 0 ? { effects: ops.slice(0, 8) } : {}),
          ...(tropRef ? { troponymOf: `code:${tropRef}.v.01` } : {}),
          ...(baseRef ? { derivesFrom: { baseId: `code:${baseRef}.${posChar}.01`, affixRuleId: 'extends' } } : {}),
          registerPolarity,
          status: 'provisional',
          provenance: `vor:${file.relPath}`,
        },
        id,
      );
    }
  }

  candidates.sort((a, b) => compareCodeUnit(a.sortKey, b.sortKey));
  const truncatedByCap = candidates.length > maxSymbols;
  const kept = truncatedByCap ? candidates.slice(0, maxSymbols) : candidates;
  const nodes = kept.map((c) => c.node);
  if (nodes.length > 0) {
    overlay.registerSynsetOverlay(nodes, { overwriteExisting: false });
  }
  return {
    overlay,
    containerId,
    projectedCount: nodes.length,
    truncatedByCap,
    frameIds: nodes.map((n) => n.id),
  };
}
