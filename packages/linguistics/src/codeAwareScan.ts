// @target: /packages/linguistics/src/codeAwareScan.ts | @lang: typescript | @theory: Lexical Scanning & Deterministic Code Graph Extraction
// @intent: Single-pass 96 MB-safe code-block masking (fenced markdown + braced Rune/LoreScript blocks) and deterministic source-code analysis (imports, exports, inheritance, intent comments) fused with Textacy.

import type {
  TextacyExtractedEntity,
  TextacyKeyterm,
  TextacyProseAnalysis,
  TextacySVOTriple,
} from './textacyProseEngine';

export type TextacyContentMode = 'auto' | 'prose' | 'code';

export interface MaskedCodeBlockSpan {
  readonly kind: 'fenced' | 'rune_block';
  readonly language: string;
  readonly start: number;
  readonly end: number;
  readonly lineCount: number;
}

export interface CodeBlockMaskResult {
  readonly maskedText: string;
  readonly codeBlocks: readonly MaskedCodeBlockSpan[];
  readonly inlineCodeCount: number;
  readonly maskedCharCount: number;
}

export interface TextacyCodeAnalysisMeta {
  readonly mode: 'prose' | 'code';
  readonly language?: string;
  readonly codeBlockCount: number;
  readonly inlineCodeCount?: number;
  readonly maskedCharCount: number;
  readonly imports?: readonly string[];
  readonly exports?: readonly string[];
  readonly intentSummary?: string;
}

const RUNE_DIRECTIVE_KEYWORDS = new Set<string>([
  'TASK',
  'METHOD',
  'STORYLET',
  'FUZZY',
  'BAYES',
  'CONSTRAINT',
  'RSP',
  'SCOPE',
  'TRAIT',
  'TAGSET',
  'TRACE',
  'FSM',
  'ACT',
  'ROUND',
  'STYLE',
  'CONCEPT',
  'FORK',
  'SHADOW',
]);

const EXT_TO_LANG: Readonly<Record<string, string>> = Object.assign(Object.create(null) as Record<string, string>, {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.pyi': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.java': 'java',
  '.c': 'c_family',
  '.h': 'c_family',
  '.cpp': 'c_family',
  '.hpp': 'c_family',
  '.cc': 'c_family',
  '.rune': 'lorescript',
  '.lore': 'lorescript',
});

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isRuneDirectiveStart(text: string, p: number, rawEnd: number): number {
  if (p >= rawEnd || text.charCodeAt(p) !== 64) return -1; // '@'
  let q = p + 1;
  while (q < rawEnd) {
    const code = text.charCodeAt(q);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) q += 1;
    else break;
  }
  if (q === p + 1) return -1;
  const keyword = text.slice(p + 1, q).toUpperCase();
  if (!RUNE_DIRECTIVE_KEYWORDS.has(keyword)) return -1;
  if (q < rawEnd) {
    const nextCode = text.charCodeAt(q);
    if (nextCode !== 58 && nextCode !== 32 && nextCode !== 9 && nextCode !== 123) {
      return -1; // Must be followed by ':', whitespace, or '{'
    }
  }
  // Must have an unquoted '{' on this header line
  let quote = 0;
  for (let i = q; i < rawEnd; i += 1) {
    const ch = text.charCodeAt(i);
    if (quote !== 0) {
      if (ch === 92) {
        i += 1; // skip escaped char
        continue;
      }
      if (ch === quote) quote = 0;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 123) {
      return i;
    }
  }
  return -1;
}

function scanBalancedBraceEnd(text: string, openBraceIdx: number): { closeEnd: number; lineCount: number } {
  const len = text.length;
  let depth = 0;
  let quote = 0;
  let lineCount = 1;
  let closeIdx = -1;

  for (let i = openBraceIdx; i < len; i += 1) {
    const ch = text.charCodeAt(i);
    if (ch === 10) lineCount += 1;
    if (quote !== 0) {
      if (ch === 92 && i + 1 < len) {
        if (text.charCodeAt(i + 1) === 10) lineCount += 1;
        i += 1;
        continue;
      }
      if (ch === quote) quote = 0;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 123) {
      depth += 1;
    } else if (ch === 125) {
      depth -= 1;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }

  if (closeIdx === -1) {
    return { closeEnd: len, lineCount };
  }
  const nlAfter = text.indexOf('\n', closeIdx);
  return {
    closeEnd: nlAfter === -1 ? len : nlAfter,
    lineCount,
  };
}

function maskSpanPreservingLines(rawText: string, start: number, end: number, outChunks: string[]): number {
  let cursor = start;
  let maskedChars = 0;
  while (cursor < end) {
    const nl = rawText.indexOf('\n', cursor);
    const lineEnd = nl === -1 || nl >= end ? end : nl;
    const hasCr = lineEnd > cursor && rawText.charCodeAt(lineEnd - 1) === 13;
    const contentLen = (hasCr ? lineEnd - 1 : lineEnd) - cursor;
    if (contentLen > 0) {
      outChunks.push(' '.repeat(contentLen));
      maskedChars += contentLen;
    }
    if (hasCr) outChunks.push('\r');
    if (nl !== -1 && nl < end) {
      outChunks.push('\n');
      cursor = nl + 1;
    } else {
      break;
    }
  }
  return maskedChars;
}

/**
 * Single-pass scanner that masks markdown fenced code blocks (``` / ~~~) and
 * standalone braced Rune/LoreScript blocks (@TASK, @BAYES, @SCOPE, etc.) with
 * spaces while preserving exact string length and line offsets.
 */
export function scanAndMaskEmbeddedCodeBlocks(rawText: string): CodeBlockMaskResult {
  if (
    !rawText ||
    (rawText.indexOf('`') === -1 && rawText.indexOf('~~~') === -1 && rawText.indexOf('@') === -1)
  ) {
    return { maskedText: rawText, codeBlocks: [], inlineCodeCount: 0, maskedCharCount: 0 };
  }

  const len = rawText.length;
  const codeBlocks: MaskedCodeBlockSpan[] = [];
  const maskSpans: Array<{ start: number; end: number }> = [];
  let inlineCodeCount = 0;
  let pos = 0;

  while (pos < len) {
    const nl = rawText.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && rawText.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;

    let p = pos;
    let leadSpaces = 0;
    while (p < rawEnd && rawText.charCodeAt(p) === 32 && leadSpaces < 4) {
      p += 1;
      leadSpaces += 1;
    }

    if (leadSpaces <= 3 && p < rawEnd) {
      const ch = rawText.charCodeAt(p);
      // 1. CommonMark fenced block (``` or ~~~)
      if (ch === 96 || ch === 126) {
        let run = 0;
        while (p + run < rawEnd && rawText.charCodeAt(p + run) === ch) run += 1;
        if (run >= 3) {
          const info = rawText.slice(p + run, rawEnd).trim();
          let langEnd = 0;
          while (langEnd < info.length) {
            const ic = info.charCodeAt(langEnd);
            if (ic <= 32) break;
            langEnd += 1;
          }
          const language = (langEnd > 0 ? info.slice(0, langEnd).toLowerCase() : 'text');
          const fenceStart = pos;
          let lineCount = 1;
          let scanPos = nl === -1 ? len : nl + 1;
          let fenceEnd = len;

          while (scanPos < len) {
            const cNl = rawText.indexOf('\n', scanPos);
            const cLineEnd = cNl === -1 ? len : cNl;
            const cRawEnd = cLineEnd > scanPos && rawText.charCodeAt(cLineEnd - 1) === 13 ? cLineEnd - 1 : cLineEnd;
            lineCount += 1;

            let cp = scanPos;
            let cLead = 0;
            while (cp < cRawEnd && rawText.charCodeAt(cp) === 32 && cLead < 4) {
              cp += 1;
              cLead += 1;
            }
            if (cLead <= 3 && cp < cRawEnd && rawText.charCodeAt(cp) === ch) {
              let cRun = 0;
              while (cp + cRun < cRawEnd && rawText.charCodeAt(cp + cRun) === ch) cRun += 1;
              if (cRun >= run) {
                let trailingOk = true;
                for (let t = cp + cRun; t < cRawEnd; t += 1) {
                  const tc = rawText.charCodeAt(t);
                  if (tc !== 32 && tc !== 9) {
                    trailingOk = false;
                    break;
                  }
                }
                if (trailingOk) {
                  fenceEnd = cLineEnd;
                  scanPos = cNl === -1 ? len : cNl + 1;
                  break;
                }
              }
            }
            if (cNl === -1) {
              scanPos = len;
              break;
            }
            scanPos = cNl + 1;
          }

          codeBlocks.push({
            kind: 'fenced',
            language,
            start: fenceStart,
            end: fenceEnd,
            lineCount,
          });
          maskSpans.push({ start: fenceStart, end: fenceEnd });
          pos = scanPos;
          continue;
        }
      }

      // 2. Standalone braced Rune / LoreScript block
      const openBraceIdx = isRuneDirectiveStart(rawText, p, rawEnd);
      if (openBraceIdx >= 0) {
        const { closeEnd, lineCount } = scanBalancedBraceEnd(rawText, openBraceIdx);
        codeBlocks.push({
          kind: 'rune_block',
          language: 'lorescript',
          start: pos,
          end: closeEnd,
          lineCount,
        });
        maskSpans.push({ start: pos, end: closeEnd });
        const nextNl = rawText.indexOf('\n', closeEnd);
        pos = closeEnd >= len ? len : nextNl === -1 ? len : nextNl + 1;
        continue;
      }
    }

    // 3. Single-line inline backtick code spans on non-block prose lines
    let i = pos;
    while (i < rawEnd) {
      if (rawText.charCodeAt(i) !== 96) {
        i += 1;
        continue;
      }
      let run = 1;
      while (i + run < rawEnd && rawText.charCodeAt(i + run) === 96) run += 1;
      let j = i + run;
      let matched = false;
      while (j < rawEnd) {
        if (rawText.charCodeAt(j) !== 96) {
          j += 1;
          continue;
        }
        let cRun = 1;
        while (j + cRun < rawEnd && rawText.charCodeAt(j + cRun) === 96) cRun += 1;
        if (cRun === run && j > i + run) {
          maskSpans.push({ start: i, end: j + cRun });
          inlineCodeCount += 1;
          i = j + cRun;
          matched = true;
          break;
        }
        j += cRun;
      }
      if (!matched) {
        i += run;
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  if (maskSpans.length === 0) {
    return { maskedText: rawText, codeBlocks: [], inlineCodeCount: 0, maskedCharCount: 0 };
  }

  const outChunks: string[] = [];
  let cursor = 0;
  let maskedCharCount = 0;
  for (const span of maskSpans) {
    if (span.start > cursor) {
      outChunks.push(rawText.slice(cursor, span.start));
    }
    maskedCharCount += maskSpanPreservingLines(rawText, span.start, span.end, outChunks);
    cursor = span.end;
  }
  if (cursor < len) {
    outChunks.push(rawText.slice(cursor));
  }
  return {
    maskedText: outChunks.join(''),
    codeBlocks,
    inlineCodeCount,
    maskedCharCount,
  };
}

/**
 * Detects source-code language strictly from `sourceDoc` file extension so
 * natural prose documents never accidentally switch into code mode.
 */
export function detectSourceCodeLanguage(sourceDoc?: string): string | null {
  if (!sourceDoc) return null;
  let clean = sourceDoc.trim().toLowerCase();
  const qIdx = clean.indexOf('?');
  if (qIdx >= 0) clean = clean.slice(0, qIdx);
  const hIdx = clean.indexOf('#');
  if (hIdx >= 0) clean = clean.slice(0, hIdx);
  const slashIdx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const ext = base.slice(dotIdx);
  return hasOwn(EXT_TO_LANG, ext) ? EXT_TO_LANG[ext] : null;
}

const CONTENT_CODE_JS_TS_HEADER_RE =
  /^(?:import\s+(?:type\s+)?[\{\*\w][^\n]*\bfrom\s+[\x27\x22][^\x27\x22]+[\x27\x22]|export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum|const)\s+[A-Za-z_$][\w$]*|(?:export\s+)?(?:interface|type)\s+[A-Z][\w$]*(?:<[^>\n]+>)?\s*(?:extends\s+[\w$.<>, ]+)?\{|(?:export\s+)?(?:abstract\s+)?class\s+[A-Z][\w$]*(?:\s+(?:extends|implements)\s+[\w$.<>, ]+)?\s*\{)/;
const CONTENT_CODE_PY_RE =
  /^(?:from\s+[\w.]+\s+import\s+[\w*, ]+|import\s+[A-Za-z_]\w*|class\s+[A-Za-z_]\w*(?:\([^)]*\))?:\s*$|(?:async\s+)?def\s+[A-Za-z_]\w*\s*\([^)]*\)\s*(?:->\s*[^:\n]+)?:\s*$)/;
const CONTENT_CODE_GO_RE =
  /^(?:package\s+[a-z_]\w*|func\s+(?:\([^)]+\)\s*)?[A-Za-z_]\w*\s*\([^)]*\)[^{\n]*\{)/;
const CONTENT_CODE_RUST_RE =
  /^(?:pub\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+[A-Za-z_]\w*|use\s+[\w:]+(?:::\{[^}]+\})?;)/;
const CONTENT_CODE_SYNTAX_SIGNAL_RE = /(?:[{};]|=>|\breturn\s+|\b(?:private|public|protected|readonly)\s+\w+)/;

/**
 * Conservative content-based code detector for `contentMode: "auto"` when `sourceDoc`
 * lacks a file extension. Requires the document to start as source code (no markdown fences)
 * and contain syntax punctuation so prose documents with embedded code blocks stay in prose mode.
 */
export function detectSourceCodeLanguageFromContent(sourceText?: string): string | null {
  if (!sourceText) return null;
  const head = sourceText.slice(0, 2400);
  if (/^(?:```|~~~)/m.test(head)) return null;
  // Find first non-empty, non-comment/shebang line
  const lines = head.split('\n');
  let firstCodeLine = '';
  for (let i = 0; i < lines.length && i < 20; i += 1) {
    const t = lines[i].trim();
    if (!t || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('#!') || t.startsWith('#')) {
      continue;
    }
    firstCodeLine = t;
    break;
  }
  if (!firstCodeLine) return null;
  if (CONTENT_CODE_JS_TS_HEADER_RE.test(firstCodeLine) && CONTENT_CODE_SYNTAX_SIGNAL_RE.test(head)) {
    return 'typescript';
  }
  if (CONTENT_CODE_PY_RE.test(firstCodeLine)) return 'python';
  if (CONTENT_CODE_GO_RE.test(firstCodeLine)) return 'go';
  if (CONTENT_CODE_RUST_RE.test(firstCodeLine) && CONTENT_CODE_SYNTAX_SIGNAL_RE.test(head)) return 'rust';
  return null;
}

export function inferCodeLanguageFallback(sample: string): string {
  const head = sample.slice(0, 2000);
  if (/^\s*(?:def\s+\w+\s*\(|async\s+def\s+\w+\s*\(|class\s+\w+(?:\([^)]*\))?:|from\s+[\w.]+\s+import\s+)/m.test(head)) {
    return 'python';
  }
  if (/^\s*(?:package\s+\w+|func\s+\w+\s*\()/m.test(head)) {
    return 'go';
  }
  if (/^\s*(?:pub\s+(?:fn|struct|enum|trait)\s+|use\s+[\w:]+;)/m.test(head)) {
    return 'rust';
  }
  return 'typescript';
}

interface ExtractedSymbol {
  readonly name: string;
  readonly kind: 'function' | 'class' | 'interface' | 'type' | 'enum' | 'const' | 'struct' | 'trait';
  readonly extendsName?: string;
  readonly line: string;
  readonly spanStart: number;
  readonly spanEnd: number;
}

interface ExtractedImport {
  readonly specifier: string;
  readonly line: string;
  readonly spanStart: number;
  readonly spanEnd: number;
}

const PYTHON_IGNORED_BASES = new Set(['object', 'exception', 'baseexception', 'protocol', 'abc', 'enum']);

function extractJsTsSpecifier(stmt: string): string | null {
  const fromMatch = /\bfrom\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/.exec(stmt);
  if (fromMatch?.[1]) return fromMatch[1].trim();
  const sideEffectMatch = /^\s*import\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/.exec(stmt);
  if (sideEffectMatch?.[1]) return sideEffectMatch[1].trim();
  const reqMatch = /\brequire\s*\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\)/.exec(stmt);
  if (reqMatch?.[1]) return reqMatch[1].trim();
  return null;
}

export interface AnalyzeSourceCodeOptions {
  sourceDoc?: string;
  language?: string;
  maxSymbols?: number;
}

/**
 * Deterministic, single-pass source-code analyzer producing a TextacyProseAnalysis
 * compatible payload (depends_on imports, defines symbols, is_a inheritance, intent summary).
 */
export function analyzeSourceCodeForTextacy(
  sourceText: string,
  options: AnalyzeSourceCodeOptions = {},
): TextacyProseAnalysis {
  const moduleName = (options.sourceDoc ?? '').trim() || 'module';
  const language = options.language ?? detectSourceCodeLanguage(moduleName) ?? inferCodeLanguageFallback(sourceText);
  const maxSymbols = Math.max(8, Math.trunc(options.maxSymbols ?? 48));
  const len = sourceText.length;

  const imports: ExtractedImport[] = [];
  const seenImports = new Set<string>();
  const exportedSymbols: ExtractedSymbol[] = [];
  const seenExports = new Set<string>();
  const fallbackSymbols: ExtractedSymbol[] = [];
  const seenFallback = new Set<string>();

  const pushImport = (specifier: string, line: string, spanStart: number, spanEnd: number): void => {
    const cleanSpec = specifier.trim();
    if (!cleanSpec || seenImports.has(cleanSpec)) return;
    seenImports.add(cleanSpec);
    imports.push({ specifier: cleanSpec, line: line.trim().slice(0, 220), spanStart, spanEnd });
  };

  const pushSymbol = (
    target: ExtractedSymbol[],
    seen: Set<string>,
    sym: ExtractedSymbol,
  ): void => {
    if (!sym.name || seen.has(sym.name) || target.length >= maxSymbols) return;
    seen.add(sym.name);
    target.push({ ...sym, line: sym.line.trim().slice(0, 220) });
  };

  let intentSummary = '';
  let fallbackDocComment = '';
  let inBlockComment = false;
  let inPyDocstring = false;
  let pendingStmt = '';
  let pendingStmtStart = 0;
  let pendingStmtLines = 0;
  let lineCount = 0;
  let pos = 0;

  while (pos < len) {
    const nl = sourceText.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && sourceText.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    const rawLine = sourceText.slice(pos, rawEnd);
    const trimmed = rawLine.trim();
    lineCount += 1;

    // 1. Multi-line block comments (JS/TS/Go/Rust/Java/C)
    if (inBlockComment) {
      const closeIdx = trimmed.indexOf('*/');
      const commentBody = (closeIdx >= 0 ? trimmed.slice(0, closeIdx) : trimmed).replace(/^\*+\s*/, '').trim();
      if (!fallbackDocComment && commentBody && !commentBody.startsWith('@')) {
        fallbackDocComment = commentBody.slice(0, 220);
      }
      if (closeIdx >= 0) inBlockComment = false;
      if (nl === -1) break;
      pos = nl + 1;
      continue;
    }

    // 2. Python triple-quote docstring
    if (language === 'python' && inPyDocstring) {
      const closeIdx = trimmed.indexOf('"""');
      const closeSingle = trimmed.indexOf("'''");
      const endPos = closeIdx >= 0 ? closeIdx : closeSingle;
      const body = (endPos >= 0 ? trimmed.slice(0, endPos) : trimmed).trim();
      if (!fallbackDocComment && body) fallbackDocComment = body.slice(0, 220);
      if (endPos >= 0) inPyDocstring = false;
      if (nl === -1) break;
      pos = nl + 1;
      continue;
    }

    // 3. Intent/comment lines
    if (trimmed.startsWith('//') || (language === 'python' && trimmed.startsWith('#'))) {
      const body = trimmed.startsWith('//') ? trimmed.slice(2).trim() : trimmed.slice(1).trim();
      const intentMatch = /^@intent\s*:\s*(.+)$/i.exec(body);
      if (intentMatch?.[1] && !intentSummary) {
        intentSummary = intentMatch[1].trim().slice(0, 240);
      } else if (!fallbackDocComment && body && !body.startsWith('@target:') && !body.startsWith('!')) {
        fallbackDocComment = body.slice(0, 220);
      }
      if (nl === -1) break;
      pos = nl + 1;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      const closeIdx = trimmed.indexOf('*/', 2);
      const inner = (closeIdx >= 0 ? trimmed.slice(2, closeIdx) : trimmed.slice(2)).replace(/^\*+\s*/, '').trim();
      if (!fallbackDocComment && inner && !inner.startsWith('@')) {
        fallbackDocComment = inner.slice(0, 220);
      }
      if (closeIdx < 0) inBlockComment = true;
      if (nl === -1) break;
      pos = nl + 1;
      continue;
    }

    // 4. Language-specific imports & declarations
    if (language === 'typescript' || language === 'javascript') {
      if (pendingStmt) {
        pendingStmt += ` ${trimmed}`;
        pendingStmtLines += 1;
        const spec = extractJsTsSpecifier(pendingStmt);
        if (spec) {
          pushImport(spec, pendingStmt, pendingStmtStart, rawEnd);
          pendingStmt = '';
          pendingStmtLines = 0;
        } else if (trimmed.endsWith(';') || pendingStmtLines >= 40) {
          pendingStmt = '';
          pendingStmtLines = 0;
        }
        if (nl === -1) break;
        pos = nl + 1;
        continue;
      }

      if (trimmed.startsWith('import ') || /^export\s+(?:type\s+)?(?:\*|\{)/.test(trimmed)) {
        const spec = extractJsTsSpecifier(trimmed);
        if (spec) {
          pushImport(spec, trimmed, pos, rawEnd);
        } else if (!trimmed.endsWith(';')) {
          pendingStmt = trimmed;
          pendingStmtStart = pos;
          pendingStmtLines = 1;
        }
      } else {
        const reqSpec = /\brequire\s*\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\)/.exec(trimmed);
        if (reqSpec?.[1]) {
          pushImport(reqSpec[1], trimmed, pos, rawEnd);
        }
      }

      // Exported declarations
      let m: RegExpExecArray | null;
      if ((m = /^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'function', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^export\s+(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$]*))?/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'class', ...(m[2] ? { extendsName: m[2] } : {}), line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^export\s+interface\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$]*))?/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'interface', ...(m[2] ? { extendsName: m[2] } : {}), line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^export\s+type\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'type', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^export\s+enum\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'enum', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^export\s+(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'const', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(rawLine))) {
        pushSymbol(fallbackSymbols, seenFallback, { name: m[1], kind: 'function', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^class\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$]*))?/.exec(rawLine))) {
        pushSymbol(fallbackSymbols, seenFallback, { name: m[1], kind: 'class', ...(m[2] ? { extendsName: m[2] } : {}), line: trimmed, spanStart: pos, spanEnd: rawEnd });
      }
    } else if (language === 'python') {
      if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
        const delim = trimmed.slice(0, 3);
        const closeIdx = trimmed.indexOf(delim, 3);
        const body = (closeIdx >= 0 ? trimmed.slice(3, closeIdx) : trimmed.slice(3)).trim();
        if (!fallbackDocComment && body) fallbackDocComment = body.slice(0, 220);
        if (closeIdx < 0) inPyDocstring = true;
      } else {
        let m: RegExpExecArray | null;
        if ((m = /^from\s+([A-Za-z0-9_.]+)\s+import\b/.exec(trimmed))) {
          pushImport(m[1], trimmed, pos, rawEnd);
        } else if ((m = /^import\s+([A-Za-z0-9_.]+)/.exec(trimmed))) {
          pushImport(m[1], trimmed, pos, rawEnd);
        }
        if ((m = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(rawLine))) {
          pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'function', line: trimmed, spanStart: pos, spanEnd: rawEnd });
        } else if ((m = /^class\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*(?:,|\)))?/.exec(rawLine))) {
          const base = m[2] && !PYTHON_IGNORED_BASES.has(m[2].toLowerCase()) ? m[2] : undefined;
          pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'class', ...(base ? { extendsName: base } : {}), line: trimmed, spanStart: pos, spanEnd: rawEnd });
        }
      }
    } else if (language === 'go') {
      let m: RegExpExecArray | null;
      if ((m = /^import\s+(?:[A-Za-z_]\w*\s+)?\x22([^\x22]+)\x22/.exec(trimmed))) {
        pushImport(m[1], trimmed, pos, rawEnd);
      } else if ((m = /^func\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'function', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^type\s+([A-Za-z_][A-Za-z0-9_]*)\s+(struct|interface)\b/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: m[2] === 'struct' ? 'struct' : 'interface', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      }
    } else if (language === 'rust') {
      let m: RegExpExecArray | null;
      if ((m = /^use\s+([A-Za-z0-9_:{} ,]+);/.exec(trimmed))) {
        pushImport(m[1], trimmed, pos, rawEnd);
      } else if ((m = /^pub\s+(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[1], kind: 'function', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      } else if ((m = /^pub\s+(struct|enum|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(rawLine))) {
        pushSymbol(exportedSymbols, seenExports, { name: m[2], kind: m[1] as 'struct' | 'enum' | 'trait', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      }
    } else if (language === 'java' || language === 'c_family') {
      let m: RegExpExecArray | null;
      if ((m = /^(?:import\s+([A-Za-z0-9_.*]+)\s*;|#include\s*[<"]([^>"]+)[>"])/.exec(trimmed))) {
        pushImport(m[1] ?? m[2], trimmed, pos, rawEnd);
      } else if ((m = /^public\s+(?:abstract\s+|final\s+)?(class|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+extends\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(trimmed))) {
        pushSymbol(exportedSymbols, seenExports, {
          name: m[2],
          kind: m[1] as 'class' | 'interface' | 'enum',
          ...(m[3] ? { extendsName: m[3] } : {}),
          line: trimmed,
          spanStart: pos,
          spanEnd: rawEnd,
        });
      }
    } else if (language === 'lorescript') {
      let m: RegExpExecArray | null;
      if ((m = /^@(TASK|METHOD|STORYLET|FUZZY|BAYES|CONSTRAINT|RSP|SCOPE|TRAIT|TAGSET|TRACE|FSM|ACT|CONCEPT)\s*:\s*([A-Za-z0-9_.:-]+)/.exec(trimmed))) {
        pushSymbol(exportedSymbols, seenExports, { name: `${m[1]}:${m[2]}`, kind: 'const', line: trimmed, spanStart: pos, spanEnd: rawEnd });
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  const symbols = exportedSymbols.length > 0 ? exportedSymbols : fallbackSymbols;
  const resolvedIntent = intentSummary || fallbackDocComment;
  const entities: TextacyExtractedEntity[] = [];
  const svoTriples: TextacySVOTriple[] = [];

  for (const imp of imports) {
    entities.push({
      name: imp.specifier,
      sig: 'SYS',
      sigLabel: 'System',
      category: 'Systems',
      color: '#60a5fa',
      confidence: 0.98,
      rolesAndTitles: [],
      adjectives: [],
      actionsPerformed: [],
      actionsReceived: [],
      associatedItems: [],
      associatedLocations: [],
      quotations: [],
      evidenceSentences: [imp.line],
      rspTraces: [],
      loreScript: `@System:[${imp.specifier}]`,
      fields: {
        name: imp.specifier,
        kind: 'module_dependency',
        source_doc: moduleName,
        source_start: String(imp.spanStart),
        source_end: String(imp.spanEnd),
      },
      aliases: [],
      mergeCandidates: [],
      spanStart: imp.spanStart,
      spanEnd: imp.spanEnd,
      status: 'asserted',
      sourceDoc: moduleName,
    });
    svoTriples.push({
      subject: moduleName,
      verb: 'depends_on',
      verbLemma: 'depends_on',
      predicate: 'depends_on',
      object: imp.specifier,
      negated: false,
      passive: false,
      sentence: imp.line,
      confidence: 0.98,
      spanStart: imp.spanStart,
      spanEnd: imp.spanEnd,
      status: 'asserted',
      sourceDoc: moduleName,
    });
  }

  for (const sym of symbols) {
    const isSystemLike = sym.kind === 'class' || sym.kind === 'interface' || sym.kind === 'struct' || sym.kind === 'trait';
    const sig = isSystemLike ? 'SYS' : 'CPT';
    entities.push({
      name: sym.name,
      sig,
      sigLabel: isSystemLike ? 'System' : 'Concept',
      category: isSystemLike ? 'Systems' : 'Concepts',
      color: isSystemLike ? '#60a5fa' : '#9ca3af',
      confidence: 0.96,
      rolesAndTitles: [],
      adjectives: [],
      actionsPerformed: [],
      actionsReceived: [],
      associatedItems: [],
      associatedLocations: [],
      quotations: [],
      evidenceSentences: [sym.line],
      rspTraces: [],
      loreScript: `@${isSystemLike ? 'System' : 'Concept'}:[${sym.name}]`,
      fields: {
        name: sym.name,
        symbol_kind: sym.kind,
        source_doc: moduleName,
        source_start: String(sym.spanStart),
        source_end: String(sym.spanEnd),
      },
      aliases: [],
      mergeCandidates: [],
      spanStart: sym.spanStart,
      spanEnd: sym.spanEnd,
      status: 'asserted',
      sourceDoc: moduleName,
    });
    svoTriples.push({
      subject: moduleName,
      verb: 'defines',
      verbLemma: 'defines',
      predicate: 'defines',
      object: sym.name,
      negated: false,
      passive: false,
      sentence: sym.line,
      confidence: 0.96,
      spanStart: sym.spanStart,
      spanEnd: sym.spanEnd,
      status: 'asserted',
      sourceDoc: moduleName,
    });
    if (sym.extendsName) {
      svoTriples.push({
        subject: sym.name,
        verb: 'extends',
        verbLemma: 'is_a',
        predicate: 'is_a',
        object: sym.extendsName,
        negated: false,
        passive: false,
        sentence: sym.line,
        confidence: 0.95,
        spanStart: sym.spanStart,
        spanEnd: sym.spanEnd,
        status: 'asserted',
        sourceDoc: moduleName,
      });
    }
  }

  const keyterms: TextacyKeyterm[] = [];
  for (const sym of symbols) {
    if (keyterms.length >= 12) break;
    keyterms.push({ term: sym.name, score: 0.9, posPattern: 'CODE_SYMBOL', count: 1 });
  }
  for (const imp of imports) {
    if (keyterms.length >= 12) break;
    keyterms.push({ term: imp.specifier, score: 0.8, posPattern: 'CODE_IMPORT', count: 1 });
  }

  const loreScriptSummary =
    resolvedIntent || `${language} module ${moduleName}: ${imports.length} import(s), ${symbols.length} symbol(s).`;
  const contextLines: string[] = [
    '@RUNE_CONTEXT 1',
    `// ${loreScriptSummary}`,
    ...svoTriples.slice(0, 64).map((t) => `[[${t.subject}]]>>${t.predicate}>>[[${t.object}]]`),
  ];

  return {
    engine: 'textacy-linguistic-v1',
    sentenceCount: lineCount,
    tokenCount: imports.length + symbols.length,
    svoTriples,
    nounChunks: [],
    quotations: [],
    keyterms,
    entities,
    loreScriptContext: contextLines.join('\n'),
    loreScriptSummary,
    codeMeta: {
      mode: 'code',
      language,
      codeBlockCount: 1,
      maskedCharCount: sourceText.length,
      imports: imports.map((i) => i.specifier),
      exports: symbols.map((s) => s.name),
      ...(resolvedIntent ? { intentSummary: resolvedIntent } : {}),
    },
  };
}
