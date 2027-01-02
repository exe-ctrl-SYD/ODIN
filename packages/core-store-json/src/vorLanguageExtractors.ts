// @target: /packages/core-store-json/src/vorLanguageExtractors.ts | @lang: typescript | @theory: Deterministic Single-Pass Multi-Language AST Extraction
// @intent: Pure CPU-first, 96 MB heap-safe Python (.py) and Go (.go) extractors for Vor with ASCII-only folding, compareCodeUnit ordering, exact file:line spans, and zero external parsers/WASM/ML.

import path from 'node:path';
import { compareCodeUnit } from '@workspace/core';
import type {
  AstImportRecord,
  AstSymbolKind,
  AstSymbolRecord,
  SourceFileAstSummary,
  VorLanguageExtractor,
  VorRepoContext,
} from './vorIndexer.js';

const TEST_FILE_RE =
  /(?:^|\/)(?:__tests__\/.*|[^/]+\.(?:test|spec)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)|[^/]+_test\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go)|test_[^/]+\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go))$/i;

const PY_CLASS_RE = /^class\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(([^)]*)\))?\s*:/;
const PY_DEF_RE = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const PY_IMPORT_RE = /^import\s+(.+)$/;
const PY_FROM_IMPORT_RE = /^from\s+(\.*[A-Za-z0-9_.]*)\s+import\s+(.+)$/;
const PY_CALL_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

const GO_PKG_RE = /^package\s+([A-Za-z_][A-Za-z0-9_]*)\b/;
const GO_IMPORT_SINGLE_RE = /^import\s+(?:([A-Za-z0-9_.]+)\s+)?\x22([^\x22]+)\x22/;
const GO_IMPORT_BLOCK_START_RE = /^import\s*\(\s*$/;
const GO_IMPORT_ENTRY_RE = /^(?:([A-Za-z0-9_.]+)\s+)?\x22([^\x22]+)\x22/;
const GO_FUNC_RE = /^func\s+(?:\(([^)]*)\)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const GO_TYPE_RE = /^type\s+([A-Za-z_][A-Za-z0-9_]*)\s+(struct|interface)\b/;
const GO_TYPE_ALIAS_RE = /^type\s+([A-Za-z_][A-Za-z0-9_]*)\s+(?:=\s*)?([^\s{]+)/;
const GO_CALL_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

const PY_KEYWORDS = new Set([
  'if', 'elif', 'else', 'for', 'while', 'with', 'try', 'except', 'finally',
  'return', 'yield', 'raise', 'assert', 'pass', 'break', 'continue', 'def',
  'async', 'await', 'class', 'import', 'from', 'as', 'lambda', 'and', 'or',
  'not', 'in', 'is', 'del', 'global', 'nonlocal', 'print', 'len', 'str',
  'int', 'float', 'bool', 'list', 'dict', 'set', 'tuple', 'range', 'enumerate',
  'zip', 'map', 'filter', 'isinstance', 'issubclass', 'type', 'super', 'self',
  'cls', 'None', 'True', 'False', 'Exception', 'ValueError', 'TypeError',
  'KeyError', 'RuntimeError',
]);

const GO_KEYWORDS = new Set([
  'if', 'else', 'for', 'range', 'switch', 'case', 'select', 'default', 'return',
  'func', 'type', 'struct', 'interface', 'map', 'chan', 'make', 'new', 'len',
  'cap', 'append', 'copy', 'delete', 'close', 'panic', 'recover', 'defer', 'go',
  'var', 'const', 'import', 'package', 'string', 'int', 'int8', 'int16', 'int32',
  'int64', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'float32', 'float64',
  'bool', 'byte', 'rune', 'error', 'any', 'nil', 'true', 'false', 'println',
  'print', 'complex', 'real', 'imag', 'clear', 'min', 'max',
]);

const PY_MAX_MULTILINE_IMPORT_LINES = 24;
const PY_MAX_MULTILINE_IMPORT_CHARS = 4096;
const PY_MAX_SUBMODULE_PROBES = 32;
const PY_MAX_ANCESTOR_ROOT_DEPTH = 8;

function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function isAsciiUpper(code: number): boolean {
  return code >= 65 && code <= 90;
}

function isIdentCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function clipText(raw: string, maxLen = 220): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

function countIndentSpaces(line: string): number {
  let indent = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charCodeAt(i);
    if (ch === 32) indent += 1;
    else if (ch === 9) indent += 4;
    else break;
  }
  return indent;
}

function stripPythonLineComment(line: string): string {
  let quote = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charCodeAt(i);
    if (quote !== 0) {
      if (ch === 92) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = 0;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
      continue;
    }
    if (ch === 35) {
      return line.slice(0, i);
    }
  }
  return line;
}

function stripStringLiterals(code: string, allowBacktick = false): string {
  let out = '';
  let quote = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code.charCodeAt(i);
    if (quote !== 0) {
      if (quote !== 96 && ch === 92) {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = 0;
        out += ' ';
      }
      continue;
    }
    if (ch === 34 || ch === 39 || (allowBacktick && ch === 96)) {
      quote = ch;
      continue;
    }
    out += code[i];
  }
  return out;
}

function collectPythonCalls(codeNoComments: string, selfName: string, out: Set<string>): void {
  const clean = stripStringLiterals(codeNoComments, false);
  PY_CALL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PY_CALL_RE.exec(clean)) !== null) {
    const name = m[1];
    if (!name || name === selfName || PY_KEYWORDS.has(name)) continue;
    // Skip method/attribute prefix check minimally: keep callee name for direct & imported calls
    out.add(name);
    if (out.size >= 40) break;
  }
}

function collectGoCalls(codeNoComments: string, selfName: string, out: Set<string>): void {
  const clean = stripStringLiterals(codeNoComments, true);
  GO_CALL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = GO_CALL_RE.exec(clean)) !== null) {
    const name = m[1];
    if (!name || name === selfName || GO_KEYWORDS.has(name)) continue;
    out.add(name);
    if (out.size >= 40) break;
  }
}

function parsePythonFromImportTail(
  moduleSpec: string,
  rawNames: string,
  startLine: number,
  imports: AstImportRecord[],
): void {
  const cleaned = rawNames.replace(/[()]/g, ' ').replace(/#[^\n]*/g, ' ');
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return;

  const isBareRelative = /^\.+$/.test(moduleSpec);
  if (isBareRelative) {
    for (const part of parts) {
      if (part === '*') {
        imports.push({ specifier: moduleSpec, line: startLine, kind: 'import', isWildcard: true });
        continue;
      }
      const asMatch = /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?$/.exec(part);
      if (!asMatch) continue;
      const importedName = asMatch[1];
      const alias = asMatch[2];
      imports.push({
        specifier: `${moduleSpec}${importedName}`,
        line: startLine,
        kind: 'import',
        importedNames: [importedName],
        ...(alias ? { namespaceAlias: alias } : {}),
      });
    }
    return;
  }

  let isWildcard = false;
  const importedNames: string[] = [];
  for (const part of parts) {
    if (part === '*') {
      isWildcard = true;
      continue;
    }
    const asMatch = /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+as\s+[A-Za-z_][A-Za-z0-9_]*)?$/.exec(part);
    if (asMatch) importedNames.push(asMatch[1]);
  }
  importedNames.sort(compareCodeUnit);
  imports.push({
    specifier: moduleSpec,
    line: startLine,
    kind: 'import',
    ...(importedNames.length > 0 ? { importedNames } : {}),
    ...(isWildcard ? { isWildcard: true } : {}),
  });
}

function matchPythonModuleCandidates(
  relBase: string,
  fileNuidByPath: ReadonlyMap<string, string>,
): string | null {
  const norm = normalizeRelPath(relBase);
  if (!norm || norm === '.') return null;
  const candidates = [
    `${norm}.py`,
    `${norm}/__init__.py`,
  ];
  for (const c of candidates) {
    if (fileNuidByPath.has(c)) return c;
  }
  return null;
}

function resolvePythonSubmodules(
  baseDir: string,
  importedNames: readonly string[] | undefined,
  fileNuidByPath: ReadonlyMap<string, string>,
): string[] {
  if (!importedNames || importedNames.length === 0) return [];
  const uniqueNames = Array.from(new Set(importedNames)).sort(compareCodeUnit).slice(0, PY_MAX_SUBMODULE_PROBES);
  const base = normalizeRelPath(baseDir);
  const hitSet = new Set<string>();
  for (const name of uniqueNames) {
    if (!name || name.includes('/') || name.includes('\\')) continue;
    const subBase = !base || base === '.' ? name : `${base}/${name}`;
    const hit = matchPythonModuleCandidates(subBase, fileNuidByPath);
    if (hit) hitSet.add(hit);
  }
  return Array.from(hitSet).sort(compareCodeUnit);
}

function tryResolvePythonBase(
  baseDir: string,
  importedNames: readonly string[] | undefined,
  fileNuidByPath: ReadonlyMap<string, string>,
): string | readonly string[] | null {
  const subHits = resolvePythonSubmodules(baseDir, importedNames, fileNuidByPath);
  const direct = matchPythonModuleCandidates(baseDir, fileNuidByPath);
  if (subHits.length > 0) {
    if (direct && importedNames && importedNames.length > subHits.length) {
      const merged = new Set<string>(subHits);
      merged.add(direct);
      return Array.from(merged).sort(compareCodeUnit);
    }
    return subHits.length === 1 ? subHits[0] : subHits;
  }
  return direct;
}

function extractPythonFileAst(relPath: string, sourceText: string): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const isTestFile = TEST_FILE_RE.test(normPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const dynamicReasonSet = new Set<string>();
  let intentSummary = '';

  interface PyActiveSymbol {
    name: string;
    kind: AstSymbolKind;
    exported: boolean;
    startLine: number;
    entryIndent: number;
    calls: Set<string>;
    docSummary?: string;
    signature?: string;
    memberEntries: string[];
    bases?: string[];
    awaitingDocstring: boolean;
  }

  const active: PyActiveSymbol[] = [];
  let inTripleQuote: string | null = null;
  let tripleDocTarget: 'module' | PyActiveSymbol | null = null;
  let tripleDocBuf: string[] = [];
  let awaitingModuleDoc = true;
  let pendingFromImport: { spec: string; tail: string; startLine: number; lines: number } | null = null;

  const finalizeTop = (endLine: number): void => {
    const top = active.pop();
    if (!top) return;
    const calls = Array.from(top.calls).sort(compareCodeUnit);
    const membersPreview = top.memberEntries.length > 0
      ? clipText(top.memberEntries.slice(0, 12).join(', '), 240)
      : '';
    const isStatic = !top.exported && top.kind !== 'test';
    symbols.push({
      name: top.name,
      kind: top.kind,
      exported: top.exported,
      ...(isStatic
        ? { isStatic: true, visibility: 'static' as const, qualifiedName: `static:${normPath}:${top.name}` }
        : top.exported
          ? { visibility: 'public' as const }
          : {}),
      startLine: top.startLine,
      endLine: Math.max(top.startLine, endLine),
      span: `${normPath}:${top.startLine}-${Math.max(top.startLine, endLine)}`,
      calls,
      ...(top.docSummary ? { docSummary: top.docSummary } : {}),
      ...(top.signature ? { signature: top.signature } : {}),
      ...(membersPreview ? { membersPreview } : {}),
      ...(top.bases && top.bases.length > 0 ? { bases: top.bases } : {}),
    });
  };

  const flushDocTarget = (target: 'module' | PyActiveSymbol | null, lines: string[]): void => {
    const doc = clipText(lines.join(' '), 220);
    if (!doc) return;
    if (target === 'module' && !intentSummary) {
      intentSummary = doc;
    } else if (target && target !== 'module' && !target.docSummary) {
      target.docSummary = doc;
    }
  };

  let lineNo = 0;
  let start = 0;
  let lastNonEmptyLine = 1;
  while (start <= sourceText.length) {
    const nl = sourceText.indexOf('\n', start);
    const rawLine = nl === -1 ? sourceText.slice(start) : sourceText.slice(start, nl);
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    start = nl === -1 ? sourceText.length + 1 : nl + 1;
    lineNo += 1;

    const trimmed = line.trim();

    // Handle active triple-quoted string / docstring
    if (inTripleQuote !== null) {
      const closeIdx = line.indexOf(inTripleQuote);
      if (closeIdx !== -1) {
        if (tripleDocTarget) {
          tripleDocBuf.push(line.slice(0, closeIdx).trim());
          flushDocTarget(tripleDocTarget, tripleDocBuf);
        }
        inTripleQuote = null;
        tripleDocTarget = null;
        tripleDocBuf = [];
      } else if (tripleDocTarget && tripleDocBuf.length < 6) {
        tripleDocBuf.push(trimmed);
      }
      if (nl === -1) break;
      continue;
    }

    // Handle active multi-line parenthesized from-import
    if (pendingFromImport) {
      pendingFromImport.tail += ` ${trimmed}`;
      pendingFromImport.lines += 1;
      const done =
        trimmed.includes(')') ||
        pendingFromImport.lines >= PY_MAX_MULTILINE_IMPORT_LINES ||
        pendingFromImport.tail.length >= PY_MAX_MULTILINE_IMPORT_CHARS;
      if (done) {
        parsePythonFromImportTail(
          pendingFromImport.spec,
          pendingFromImport.tail,
          pendingFromImport.startLine,
          imports,
        );
        pendingFromImport = null;
      }
      if (nl === -1) break;
      continue;
    }

    if (trimmed.length === 0) {
      if (nl === -1) break;
      continue;
    }

    // Comments and @intent
    if (trimmed.startsWith('#')) {
      const intentIdx = trimmed.indexOf('@intent:');
      if (intentIdx !== -1 && !intentSummary) {
        intentSummary = clipText(trimmed.slice(intentIdx + 8), 220);
      }
      if (nl === -1) break;
      continue;
    }

    // Triple-quoted docstring line detection
    const tripleDbl = trimmed.startsWith('"""');
    const tripleSgl = trimmed.startsWith("'''");
    if (tripleDbl || tripleSgl) {
      const delim = tripleDbl ? '"""' : "'''";
      const rest = trimmed.slice(3);
      const closeIdx = rest.indexOf(delim);
      const target: 'module' | PyActiveSymbol | null =
        active.length > 0 && active[active.length - 1].awaitingDocstring
          ? active[active.length - 1]
          : awaitingModuleDoc
            ? 'module'
            : null;
      if (active.length > 0) active[active.length - 1].awaitingDocstring = false;
      awaitingModuleDoc = false;
      if (closeIdx !== -1) {
        flushDocTarget(target, [rest.slice(0, closeIdx).trim()]);
      } else {
        inTripleQuote = delim;
        tripleDocTarget = target;
        tripleDocBuf = [rest.trim()];
      }
      if (nl === -1) break;
      continue;
    }

    awaitingModuleDoc = false;
    const indent = countIndentSpaces(line);
    while (active.length > 0 && indent <= active[active.length - 1].entryIndent) {
      finalizeTop(lastNonEmptyLine);
    }
    lastNonEmptyLine = lineNo;

    const codeOnly = stripPythonLineComment(line);
    const codeTrim = codeOnly.trim();
    const noStr = stripStringLiterals(codeOnly, false);
    if (noStr.includes('os.environ') || noStr.includes('os.getenv')) {
      dynamicReasonSet.add('os_env');
    }

    // Imports
    if (indent === 0) {
      const fm = PY_FROM_IMPORT_RE.exec(codeTrim);
      if (fm) {
        const spec = fm[1];
        const tail = fm[2];
        if (tail.includes('(') && !tail.includes(')')) {
          pendingFromImport = { spec, tail, startLine: lineNo, lines: 1 };
        } else {
          parsePythonFromImportTail(spec, tail, lineNo, imports);
        }
        if (nl === -1) break;
        continue;
      }
      const im = PY_IMPORT_RE.exec(codeTrim);
      if (im) {
        const items = im[1].split(',').map((x) => x.trim()).filter(Boolean);
        for (const item of items) {
          const m = /^([A-Za-z_][A-Za-z0-9_.]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?$/.exec(item);
          if (!m) continue;
          imports.push({
            specifier: m[1],
            line: lineNo,
            kind: 'import',
            ...(m[2] ? { namespaceAlias: m[2] } : {}),
          });
        }
        if (nl === -1) break;
        continue;
      }
    }

    // Top-level class declaration
    const cm = PY_CLASS_RE.exec(codeTrim);
    if (cm && indent === 0) {
      const name = cm[1];
      const baseSet = new Set<string>();
      if (cm[2]) {
        const excludedBases = new Set(['object', 'ABC', 'Generic', 'Protocol']);
        for (const rawPart of cm[2].split(',')) {
          const part = rawPart.trim();
          if (!part || part.includes('=')) continue;
          const bracketIdx = part.indexOf('[');
          const noGeneric = (bracketIdx === -1 ? part : part.slice(0, bracketIdx)).trim();
          const parts = noGeneric.split('.');
          const ident = (parts[parts.length - 1] ?? '').trim();
          if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(ident) && !excludedBases.has(ident)) {
            baseSet.add(ident);
          }
        }
      }
      const bases = Array.from(baseSet).sort(compareCodeUnit);
      active.push({
        name,
        kind: 'class',
        exported: !name.startsWith('_'),
        startLine: lineNo,
        entryIndent: indent,
        calls: new Set<string>(),
        signature: clipText(codeTrim, 140),
        memberEntries: [],
        ...(bases.length > 0 ? { bases } : {}),
        awaitingDocstring: true,
      });
      if (nl === -1) break;
      continue;
    }

    // Function or method declaration
    const dm = PY_DEF_RE.exec(codeTrim);
    if (dm) {
      const name = dm[1];
      if (indent === 0) {
        const kind: AstSymbolKind = isTestFile && name.startsWith('test_') ? 'test' : 'function';
        active.push({
          name,
          kind,
          exported: !name.startsWith('_'),
          startLine: lineNo,
          entryIndent: indent,
          calls: new Set<string>(),
          signature: clipText(codeTrim, 140),
          memberEntries: [],
          awaitingDocstring: true,
        });
      } else if (active.length > 0) {
        const top = active[active.length - 1];
        if (top.kind === 'class' && top.memberEntries.length < 12) {
          top.memberEntries.push(name);
        }
        top.awaitingDocstring = false;
      }
      if (nl === -1) break;
      continue;
    }

    if (active.length > 0) {
      const top = active[active.length - 1];
      top.awaitingDocstring = false;
      collectPythonCalls(codeOnly, top.name, top.calls);
    }

    if (nl === -1) break;
  }

  if (pendingFromImport) {
    parsePythonFromImportTail(
      pendingFromImport.spec,
      pendingFromImport.tail,
      pendingFromImport.startLine,
      imports,
    );
  }
  while (active.length > 0) {
    finalizeTop(lastNonEmptyLine);
  }

  const dynamicReasons = Array.from(dynamicReasonSet).sort(compareCodeUnit);
  const localExports = symbols
    .filter((s) => s.exported)
    .map((s) => s.name)
    .sort(compareCodeUnit);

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

export const pythonExtractor: VorLanguageExtractor = {
  id: 'python',
  extensions: ['.py'],
  extractFile: extractPythonFileAst,
  resolveImport(
    fromRelPath: string,
    specifier: string,
    fileNuidByPath: ReadonlyMap<string, string>,
    _ctx: VorRepoContext,
    importedNames?: readonly string[],
  ): string | readonly string[] | null {
    if (!specifier) return null;
    const normFrom = normalizeRelPath(fromRelPath);
    const fromDir = path.posix.dirname(normFrom);
    if (specifier.startsWith('.')) {
      let dots = 0;
      while (dots < specifier.length && specifier.charCodeAt(dots) === 46) dots += 1;
      const tail = specifier.slice(dots).replace(/\./g, '/');
      let dir = fromDir;
      for (let i = 1; i < dots; i += 1) {
        const parent = path.posix.dirname(dir);
        dir = parent === dir ? '.' : parent;
      }
      const joined = tail
        ? normalizeRelPath(path.posix.normalize(path.posix.join(dir, tail)))
        : normalizeRelPath(dir);
      return tryResolvePythonBase(joined, importedNames, fileNuidByPath);
    }
    const asPath = specifier.replace(/\./g, '/');
    const direct = tryResolvePythonBase(asPath, importedNames, fileNuidByPath);
    if (direct) return direct;
    const fromSrc = tryResolvePythonBase(`src/${asPath}`, importedNames, fileNuidByPath);
    if (fromSrc) return fromSrc;
    if (fromDir && fromDir !== '.') {
      const sibling = tryResolvePythonBase(`${fromDir}/${asPath}`, importedNames, fileNuidByPath);
      if (sibling) return sibling;
      let curDir = fromDir;
      const hasDot = specifier.includes('.');
      for (let d = 0; d < PY_MAX_ANCESTOR_ROOT_DEPTH; d += 1) {
        const parent = path.posix.dirname(curDir);
        if (!parent || parent === '.' || parent === curDir) break;
        curDir = parent;
        const candBase = `${curDir}/${asPath}`;
        if (hasDot) {
          const hit = tryResolvePythonBase(candBase, importedNames, fileNuidByPath);
          if (hit) return hit;
        } else if (importedNames && importedNames.length > 0) {
          const subHits = resolvePythonSubmodules(candBase, importedNames, fileNuidByPath);
          if (subHits.length > 0) {
            const directInit = matchPythonModuleCandidates(candBase, fileNuidByPath);
            if (directInit && importedNames.length > subHits.length) {
              const merged = new Set<string>(subHits);
              merged.add(directInit);
              return Array.from(merged).sort(compareCodeUnit);
            }
            return subHits.length === 1 ? subHits[0] : subHits;
          }
        }
      }
    }
    return null;
  },
};

function scanGoLineBracesAndComments(
  line: string,
  state: { inBlockComment: boolean; inRawString: boolean },
): { code: string; braceDelta: number } {
  let code = '';
  let braceDelta = 0;
  let quote = 0;
  let i = 0;
  while (i < line.length) {
    const ch = line.charCodeAt(i);
    const next = i + 1 < line.length ? line.charCodeAt(i + 1) : 0;

    if (state.inBlockComment) {
      if (ch === 42 && next === 47) {
        state.inBlockComment = false;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (state.inRawString) {
      if (ch === 96) {
        state.inRawString = false;
        code += ' ';
      }
      i += 1;
      continue;
    }

    if (quote !== 0) {
      if (ch === 92) {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = 0;
        code += ' ';
      }
      i += 1;
      continue;
    }

    if (ch === 47 && next === 47) break;
    if (ch === 47 && next === 42) {
      state.inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === 96) {
      state.inRawString = true;
      i += 1;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
      i += 1;
      continue;
    }

    if (ch === 123) braceDelta += 1;
    else if (ch === 125) braceDelta -= 1;
    code += line[i];
    i += 1;
  }
  return { code, braceDelta };
}

function extractGoFileAst(relPath: string, sourceText: string): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const isTestFile = TEST_FILE_RE.test(normPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const dynamicReasonSet = new Set<string>();
  const state = { inBlockComment: false, inRawString: false };

  let intentSummary = '';
  let packageName = '';
  let pendingDocLines: string[] = [];
  let inImportBlock = false;
  let depth = 0;

  interface GoActiveSymbol {
    name: string;
    kind: AstSymbolKind;
    exported: boolean;
    startLine: number;
    entryDepth: number;
    calls: Set<string>;
    docSummary?: string;
    signature?: string;
    memberEntries: string[];
  }

  const active: GoActiveSymbol[] = [];
  const finalizeTop = (endLine: number): void => {
    const top = active.pop();
    if (!top) return;
    const calls = Array.from(top.calls).sort(compareCodeUnit);
    const membersPreview = top.memberEntries.length > 0
      ? clipText(top.memberEntries.slice(0, 12).join(', '), 240)
      : '';
    symbols.push({
      name: top.name,
      kind: top.kind,
      exported: top.exported,
      startLine: top.startLine,
      endLine: Math.max(top.startLine, endLine),
      span: `${normPath}:${top.startLine}-${Math.max(top.startLine, endLine)}`,
      calls,
      ...(top.docSummary ? { docSummary: top.docSummary } : {}),
      ...(top.signature ? { signature: top.signature } : {}),
      ...(membersPreview ? { membersPreview } : {}),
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
    if (trimmed.length === 0) {
      pendingDocLines = [];
      if (nl === -1) break;
      continue;
    }

    if (trimmed.startsWith('//') && !state.inBlockComment && !state.inRawString) {
      const commentBody = trimmed.slice(2).trim();
      const intentIdx = commentBody.indexOf('@intent:');
      if (intentIdx !== -1 && !intentSummary) {
        intentSummary = clipText(commentBody.slice(intentIdx + 8), 220);
      } else if (depth === 0 && !inImportBlock && pendingDocLines.length < 4) {
        pendingDocLines.push(commentBody);
      }
      if (nl === -1) break;
      continue;
    }

    if (inImportBlock) {
      if (trimmed.startsWith(')')) {
        inImportBlock = false;
      } else {
        const em = GO_IMPORT_ENTRY_RE.exec(trimmed);
        if (em) {
          const alias = em[1];
          const spec = em[2];
          imports.push({
            specifier: spec,
            line: lineNo,
            kind: 'import',
            ...(alias === '.' ? { isWildcard: true } : alias ? { namespaceAlias: alias } : {}),
          });
        }
      }
      if (nl === -1) break;
      continue;
    }

    const { code, braceDelta } = scanGoLineBracesAndComments(line, state);
    const codeTrim = code.trim();

    if (code.includes('os.Getenv') || code.includes('os.LookupEnv')) {
      dynamicReasonSet.add('os_env');
    }

    if (depth === 0 && !packageName) {
      const pm = GO_PKG_RE.exec(codeTrim);
      if (pm) {
        packageName = pm[1];
        if (!intentSummary && pendingDocLines.length > 0) {
          intentSummary = clipText(pendingDocLines.join(' '), 220);
        }
        pendingDocLines = [];
        depth = Math.max(0, depth + braceDelta);
        if (nl === -1) break;
        continue;
      }
    }

    if (depth === 0) {
      if (GO_IMPORT_BLOCK_START_RE.test(codeTrim)) {
        inImportBlock = true;
        pendingDocLines = [];
        if (nl === -1) break;
        continue;
      }
      const im = GO_IMPORT_SINGLE_RE.exec(trimmed);
      if (im) {
        const alias = im[1];
        const spec = im[2];
        imports.push({
          specifier: spec,
          line: lineNo,
          kind: 'import',
          ...(alias === '.' ? { isWildcard: true } : alias ? { namespaceAlias: alias } : {}),
        });
        pendingDocLines = [];
        if (nl === -1) break;
        continue;
      }

      const fm = GO_FUNC_RE.exec(trimmed);
      if (fm) {
        const name = fm[2];
        const isTestFn = isTestFile && (name.startsWith('Test') || name.startsWith('Benchmark'));
        const docSummary = pendingDocLines.length > 0 ? clipText(pendingDocLines.join(' '), 220) : undefined;
        pendingDocLines = [];
        active.push({
          name,
          kind: isTestFn ? 'test' : 'function',
          exported: isAsciiUpper(name.charCodeAt(0)),
          startLine: lineNo,
          entryDepth: depth,
          calls: new Set<string>(),
          signature: clipText(trimmed.replace(/\{.*$/, ''), 140),
          memberEntries: [],
          ...(docSummary ? { docSummary } : {}),
        });
      } else {
        const tm = GO_TYPE_RE.exec(trimmed);
        if (tm) {
          const name = tm[1];
          const kind: AstSymbolKind = tm[2] === 'interface' ? 'interface' : 'type';
          const docSummary = pendingDocLines.length > 0 ? clipText(pendingDocLines.join(' '), 220) : undefined;
          pendingDocLines = [];
          active.push({
            name,
            kind,
            exported: isAsciiUpper(name.charCodeAt(0)),
            startLine: lineNo,
            entryDepth: depth,
            calls: new Set<string>(),
            signature: clipText(trimmed.replace(/\{.*$/, ''), 140),
            memberEntries: [],
            ...(docSummary ? { docSummary } : {}),
          });
        } else {
          const am = GO_TYPE_ALIAS_RE.exec(trimmed);
          if (am) {
            const name = am[1];
            const docSummary = pendingDocLines.length > 0 ? clipText(pendingDocLines.join(' '), 220) : undefined;
            pendingDocLines = [];
            symbols.push({
              name,
              kind: 'type',
              exported: isAsciiUpper(name.charCodeAt(0)),
              startLine: lineNo,
              endLine: lineNo,
              span: `${normPath}:${lineNo}-${lineNo}`,
              calls: [],
              signature: clipText(trimmed, 140),
              ...(docSummary ? { docSummary } : {}),
            });
          } else {
            pendingDocLines = [];
          }
        }
      }
    } else if (active.length > 0) {
      const top = active[active.length - 1];
      if (top.kind === 'interface' || top.kind === 'type') {
        const firstTok = codeTrim.split(/\s+/)[0] ?? '';
        if (
          firstTok.length > 0 &&
          firstTok !== '}' &&
          firstTok !== '{' &&
          isIdentCharCode(firstTok.charCodeAt(0)) &&
          top.memberEntries.length < 12
        ) {
          const parenIdx = firstTok.indexOf('(');
          top.memberEntries.push(parenIdx !== -1 ? firstTok.slice(0, parenIdx) : firstTok);
        }
      } else {
        collectGoCalls(code, top.name, top.calls);
      }
    }

    depth = Math.max(0, depth + braceDelta);
    while (active.length > 0 && lineNo > active[active.length - 1].startLine && depth <= active[active.length - 1].entryDepth) {
      finalizeTop(lineNo);
    }
    if (
      active.length > 0 &&
      lineNo === active[active.length - 1].startLine &&
      braceDelta === 0 &&
      !trimmed.includes('{')
    ) {
      finalizeTop(lineNo);
    }

    if (nl === -1) break;
  }

  while (active.length > 0) {
    finalizeTop(lineNo);
  }

  if (!intentSummary && packageName) {
    intentSummary = `Go package ${packageName}`;
  }
  const dynamicReasons = Array.from(dynamicReasonSet).sort(compareCodeUnit);
  const localExports = symbols
    .filter((s) => s.exported)
    .map((s) => s.name)
    .sort(compareCodeUnit);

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

export const goExtractor: VorLanguageExtractor = {
  id: 'go',
  extensions: ['.go'],
  extractFile: extractGoFileAst,
  resolveImport(
    _fromRelPath: string,
    specifier: string,
    _fileNuidByPath: ReadonlyMap<string, string>,
    ctx: VorRepoContext,
  ): readonly string[] | null {
    const mod = ctx.goModulePath;
    if (!mod) return null;
    if (specifier !== mod && !specifier.startsWith(`${mod}/`)) return null;
    const pkgDir = specifier === mod ? '.' : normalizeRelPath(specifier.slice(mod.length + 1));
    const hits = ctx.goFilesByDir.get(pkgDir);
    return hits && hits.length > 0 ? hits : null;
  },
};
