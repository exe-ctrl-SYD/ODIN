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

function updateBraceDelta(line: string, state: { inBlockComment: boolean }): number {
  let delta = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];
    if (state.inBlockComment) {
      if (ch === '*' && next === '/') {
        state.inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      state.inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === '`') { inTemplate = true; continue; }
    if (ch === '{') delta += 1;
    else if (ch === '}') delta -= 1;
  }
  return delta;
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

/**
 * Single-pass line-oriented AST-Ear extractor returning exact 1-based `startLine`/`endLine`
 * spans for imports, re-exports, exported/top-level declarations, and `test(...)` blocks.
 */
export function extractSourceFileAst(relPath: string, sourceText: string): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const state = { inBlockComment: false };

  let depth = 0;
  let lineNo = 0;
  let start = 0;
  const active: {
    name: string;
    kind: AstSymbolKind;
    exported: boolean;
    startLine: number;
    entryDepth: number;
    calls: Set<string>;
  }[] = [];

  const finalizeTop = (endLine: number): void => {
    const top = active.pop();
    if (!top) return;
    const span = `${normPath}:${top.startLine}-${Math.max(top.startLine, endLine)}`;
    top.calls.delete(top.name);
    symbols.push({
      name: top.name,
      kind: top.kind,
      exported: top.exported,
      startLine: top.startLine,
      endLine: Math.max(top.startLine, endLine),
      span,
      calls: Array.from(top.calls).sort(compareCodeUnit),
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

    if (!state.inBlockComment && depthBefore === 0 && trimmed) {
      const im = IMPORT_FROM_RE.exec(line) ?? SIDE_EFFECT_IMPORT_RE.exec(line);
      if (im) {
        imports.push({ specifier: im[1], line: lineNo, kind: 'import' });
      } else {
        const re = REEXPORT_FROM_RE.exec(line);
        if (re) {
          imports.push({ specifier: re[1], line: lineNo, kind: 'reexport' });
        }
      }

      const fm = FN_DECL_RE.exec(line);
      const cm = !fm ? CLASS_DECL_RE.exec(line) : null;
      const imf = !fm && !cm ? IFACE_DECL_RE.exec(line) : null;
      const tm = !fm && !cm && !imf ? TYPE_DECL_RE.exec(line) : null;
      const em = !fm && !cm && !imf && !tm ? ENUM_DECL_RE.exec(line) : null;
      const km = !fm && !cm && !imf && !tm && !em ? CONST_DECL_RE.exec(line) : null;
      const tsm = !fm && !cm && !imf && !tm && !em && !km ? TEST_DECL_RE.exec(line) : null;

      if (fm) {
        active.push({
          name: fm[4],
          kind: 'function',
          exported: Boolean(fm[1]),
          startLine: lineNo,
          entryDepth: depthBefore,
          calls: new Set(),
        });
      } else if (cm) {
        active.push({
          name: cm[4],
          kind: 'class',
          exported: Boolean(cm[1]),
          startLine: lineNo,
          entryDepth: depthBefore,
          calls: new Set(),
        });
      } else if (imf) {
        active.push({
          name: imf[2],
          kind: 'interface',
          exported: Boolean(imf[1]),
          startLine: lineNo,
          entryDepth: depthBefore,
          calls: new Set(),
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
        });
      } else if (em) {
        active.push({
          name: em[3],
          kind: 'enum',
          exported: Boolean(em[1]),
          startLine: lineNo,
          entryDepth: depthBefore,
          calls: new Set(),
        });
      } else if (km) {
        const name = km[2];
        const calls = new Set<string>();
        collectCallNames(line, calls);
        if (line.includes('{') && !line.includes('}')) {
          active.push({
            name,
            kind: 'const',
            exported: true,
            startLine: lineNo,
            entryDepth: depthBefore,
            calls,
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
          });
        }
      } else if (tsm) {
        active.push({
          name: tsm[2].slice(0, 64),
          kind: 'test',
          exported: false,
          startLine: lineNo,
          entryDepth: depthBefore,
          calls: new Set(),
        });
      }
    }

    if (active.length > 0 && !state.inBlockComment) {
      collectCallNames(line, active[active.length - 1].calls);
    }

    const delta = updateBraceDelta(line, state);
    depth = Math.max(0, depth + delta);

    while (active.length > 0) {
      const top = active[active.length - 1];
      if (lineNo > top.startLine && depth <= top.entryDepth) {
        finalizeTop(lineNo);
      } else if (lineNo === top.startLine && delta === 0 && (trimmed.endsWith(';') || trimmed.endsWith('{}'))) {
        finalizeTop(lineNo);
      } else {
        break;
      }
    }

    if (nl === -1) break;
  }

  while (active.length > 0) {
    finalizeTop(lineNo);
  }

  return {
    relPath: normPath,
    lineCount: lineNo,
    imports,
    symbols,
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
  const roots: string[] = [];
  const packagesDir = path.join(repoRoot, 'packages');
  if (fs.existsSync(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name))) {
      if (!entry.isDirectory()) continue;
      const srcDir = path.join(packagesDir, entry.name, 'src');
      if (fs.existsSync(srcDir)) roots.push(`packages/${entry.name}/src`);
    }
  }
  if (fs.existsSync(path.join(repoRoot, 'apps', 'observatory'))) {
    roots.push('apps/observatory');
  }
  if (fs.existsSync(path.join(repoRoot, 'scripts'))) {
    roots.push('scripts');
  }
  return roots;
}

/**
 * Indexes repository source files into Odin cards (`MOD` + `TEC`), directional links
 * (`imports`, `exports`, `calls`, `tests`), and a populated `FactArena` with exact
 * `file:line` spans under the 96 MB heap profile and Heimdall observer isolation.
 */
export function indexRepositoryWithAstEar(options: AstEarIndexOptions): AstEarIndexResult {
  const repoRoot = path.resolve(options.repoRoot);
  const maxFiles = Math.max(1, Math.min(2000, Math.trunc(options.maxFiles ?? 500)));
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
          summaryDigest: `${relPath} (${summary.lineCount} lines, ${summary.symbols.length} symbols)`,
        };

    cards.push({
      id: fileNuid,
      nuid: fileNuid,
      title: relPath,
      type: 'MOD',
      sig: 'MOD',
      tags: ['ast-ear', 'module'],
      content: sealed ? 'Sealed module source.' : `Source module ${relPath} (${summary.lineCount} lines).`,
      fields: {
        file_path: relPath,
        line_count: summary.lineCount,
        start_line: 1,
        end_line: summary.lineCount,
        span: `${relPath}:1-${summary.lineCount}`,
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
      const symNuid = `ODIN-TEC-SYM_${slugToken(sym.name)}_${i}_${s}`;
      if (sym.exported && !exportedSymbolNuidByName.has(sym.name)) {
        exportedSymbolNuidByName.set(sym.name, symNuid);
      }
      cards.push({
        id: symNuid,
        nuid: symNuid,
        title: `${sym.name} (${relPath}:${sym.startLine})`,
        type: 'TEC',
        sig: 'TEC',
        tags: ['ast-ear', sym.kind, ...(sym.exported ? ['exported'] : [])],
        parentPlaceNuid: fileNuid,
        content: sealed ? 'Sealed symbol.' : `${sym.kind} ${sym.name} at ${sym.span}`,
        fields: {
          file_path: relPath,
          symbol_name: sym.name,
          symbol_kind: sym.kind,
          exported: sym.exported,
          start_line: sym.startLine,
          end_line: sym.endLine,
          span: sym.span,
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
              summaryDigest: `${sym.kind} ${sym.name} (${sym.span})`,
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

  // Second pass: resolve relative import edges and call/test edges
  let linkSeq = 0;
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
      linkSeq += 1;
      links.push({
        id: `ast-imp-${linkSeq}`,
        sourceNuid: fileNuid,
        targetNuid: fileNuidByPath.get(hit)!,
        relationshipType: imp.kind === 'reexport' ? 'reexports' : 'imports',
        direction: 'forward',
        axis: 'causal',
        weightMilli: 800,
        ...(sealedFile || isSealedFile(hit) ? { isSecret: true } : {}),
      });
    }

    for (let s = 0; s < file.symbols.length; s += 1) {
      const sym = file.symbols[s];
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
