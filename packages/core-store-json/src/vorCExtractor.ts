// @target: /packages/core-store-json/src/vorCExtractor.ts [new file] | @lang: typescript | @theory: Deterministic Single-Pass C/Header Kernel AST Extraction
// @intent: Pure CPU-first, 96 MB heap-safe Linux-kernel-grade C (.c) and Header (.h) extractor for Vor with #ifdef brace-depth snapshotting, ops vtable call edges, kernel macro recognition, demand-pulled #include resolution, ASCII-only folding, and compareCodeUnit ordering.

import fs from 'node:fs';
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

export const MAX_C_DEFINE_CONSTS = 32;
export const MAX_C_SYMBOLS_PER_FILE = 128;
export const MAX_C_SOURCE_SYMBOLS_PER_FILE = 512;
const MAX_C_PP_LINES = 32;
const MAX_C_PP_CHARS = 4096;
const MAX_C_DECL_LINES = 12;
const MAX_C_DECL_CHARS = 1024;
const MAX_C_CALLS_FN = 48;
const MAX_C_CALLS_OPS = 64;
const MAX_C_OPS_CALLS_FN = 16;
const MAX_C_CONFIG_GUARDS = 8;
const MAX_C_MEMBERS = 12;
const MAX_C_CONST_TABLE_ENTRIES = 64;
const MAX_C_CONST_TABLE_CHARS = 3200;

const DEFAULT_C_INCLUDE_CANDIDATES = [
  'include',
  'include/uapi',
  'arch/x86/include',
  'arch/x86/include/uapi',
  'arch/arm64/include',
  'arch/arm64/include/uapi',
  'src/include',
  'lib/include',
] as const;

const C_TEST_FILE_RE =
  /(?:^|\/)(?:selftests\/.*\.c|[^/]+[-_]test\.c|test_[^/]+\.c|[^/]*kunit[^/]*\.c)$/i;

const C_DYNAMIC_CALLS = new Set([
  'request_module',
  'symbol_request',
  '__symbol_get',
  'dlopen',
  'dlsym',
  'getenv',
]);

const C_KEYWORDS_AND_HELPERS = new Set([
  // C keywords
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break',
  'continue', 'return', 'goto', 'sizeof', 'typeof', 'alignof', '_Alignof',
  'struct', 'union', 'enum', 'typedef', 'static', 'extern', 'inline',
  'const', 'volatile', 'restrict', 'register', 'auto', 'signed', 'unsigned',
  'void', 'char', 'short', 'int', 'long', 'float', 'double', 'bool', '_Bool',
  'NULL', 'true', 'false', 'asm', '__asm', '__asm__', 'offsetof',
  // Common trivial kernel helper macros / logging
  'container_of', 'ARRAY_SIZE', 'likely', 'unlikely', 'IS_ERR', 'PTR_ERR',
  'ERR_PTR', 'IS_ERR_OR_NULL', 'READ_ONCE', 'WRITE_ONCE', 'BUG', 'BUG_ON',
  'WARN', 'WARN_ON', 'WARN_ON_ONCE', 'WARN_ONCE', 'BUILD_BUG_ON',
  'pr_debug', 'pr_info', 'pr_err', 'pr_warn', 'pr_notice', 'pr_crit',
  'pr_alert', 'pr_emerg', 'pr_cont', 'printk', 'dev_dbg', 'dev_info',
  'dev_err', 'dev_warn', 'netdev_dbg', 'netdev_info', 'netdev_err',
  '__attribute__', '__aligned', '__section', '__init', '__exit', '__cold',
  '__must_check', '__always_inline', 'noinline', '__rcu', '__user',
  '__kernel', '__iomem', '__percpu', '__bitwise', '__acquires', '__releases',
  '__must_hold', '__printf', '__noreturn', 'asmlinkage', 'min', 'max',
  'clamp', 'swap', 'ABS', 'DIV_ROUND_UP', 'ALIGN', 'BIT', 'GENMASK',
  'KUNIT_CASE', 'KUNIT_CASE_PARAM', 'kunit_test_suite', 'kunit_test_suites',
  'KUNIT_EXPECT_EQ', 'KUNIT_EXPECT_NE', 'KUNIT_EXPECT_TRUE', 'KUNIT_EXPECT_FALSE',
  'KUNIT_EXPECT_NOT_NULL', 'KUNIT_EXPECT_NULL', 'KUNIT_EXPECT_PTR_EQ',
  'KUNIT_ASSERT_EQ', 'KUNIT_ASSERT_NE', 'KUNIT_ASSERT_TRUE', 'KUNIT_ASSERT_FALSE',
  'KUNIT_ASSERT_NOT_NULL', 'KUNIT_ASSERT_NULL', 'KUNIT_ASSERT_PTR_EQ',
  'EXPORT_SYMBOL', 'EXPORT_SYMBOL_GPL', 'EXPORT_SYMBOL_NS', 'EXPORT_SYMBOL_NS_GPL',
  'MODULE_LICENSE', 'MODULE_AUTHOR', 'MODULE_DESCRIPTION', 'MODULE_ALIAS',
  'MODULE_DEVICE_TABLE', 'MODULE_PARM_DESC', 'module_param', 'module_init',
  'module_exit', 'DEFINE_PER_CPU', 'DEFINE_PER_CPU_SHARED_ALIGNED',
  'DEFINE_PER_CPU_READ_MOSTLY', 'TRACE_EVENT', 'DEFINE_EVENT',
]);

const C_CONTROL_NAMES = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'return', 'sizeof', 'typeof',
  'alignof', '_Alignof', 'asm', '__asm', '__asm__', '__attribute__',
  'MODULE_LICENSE', 'MODULE_AUTHOR', 'MODULE_DESCRIPTION', 'MODULE_ALIAS',
  'MODULE_DEVICE_TABLE', 'MODULE_PARM_DESC', 'module_param',
  'EXPORT_SYMBOL', 'EXPORT_SYMBOL_GPL', 'EXPORT_SYMBOL_NS', 'EXPORT_SYMBOL_NS_GPL',
  '__acquires', '__releases', '__must_hold',
]);

const C_INTENT_RE = /@intent:\s*(.+)$/;
const C_INCLUDE_ANGLE_RE = /^#\s*include\s*<([^>\r\n]+)>/;
const C_INCLUDE_QUOTE_RE = /^#\s*include\s*\x22([^\x22\r\n]+)\x22/;
const C_DEFINE_FN_RE = /^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\(([^)]*)\)(?:\s+([\s\S]*))?$/;
const C_DEFINE_OBJ_RE = /^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+([\s\S]+))?$/;
const C_PP_IF_RE = /^#\s*(?:if|ifdef|ifndef)\b/;
const C_PP_ELSE_RE = /^#\s*(?:else|elif)\b/;
const C_PP_ENDIF_RE = /^#\s*endif\b/;
const C_SYSCALL_RE = /\b(?:COMPAT_)?SYSCALL_DEFINE[0-6]\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/;
const C_EXPORT_SYM_RE = /\bEXPORT_SYMBOL(?:_GPL|_NS|_NS_GPL)?\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/;
const C_INITCALL_RE = /\b(?:module_init|module_exit|(?:early|pure|core|postcore|arch|subsys|fs|rootfs|device|late)_initcall(?:_sync)?)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/;
const C_PER_CPU_RE = /\bDEFINE_PER_CPU(?:_SHARED_ALIGNED|_READ_MOSTLY)?\s*\(([\s\S]*)\)/;
const C_TRACE_EVENT_RE = /\bTRACE_EVENT\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/;
const C_DEFINE_EVENT_RE = /\bDEFINE_EVENT\s*\(\s*[A-Za-z_][A-Za-z0-9_]*\s*,\s*([A-Za-z_][A-Za-z0-9_]*)\b/;
const C_KUNIT_CASE_RE = /\bKUNIT_CASE(?:_PARAM)?\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/g;
const C_KUNIT_SUITE_RE = /\bkunit_test_suites?\s*\(/;
const C_OPS_INIT_RE = /^(?:(?:static|const|extern|volatile|__ro_after_init|__read_mostly|__initdata|__initconst|__refdata|__maybe_unused)\s+)*struct\s+[A-Za-z_][A-Za-z0-9_]*\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*$/;
const C_STRUCT_UNION_DEF_RE = /^(?:(?:static|const)\s+)?(struct|union)\s+([A-Za-z_][A-Za-z0-9_]*)$/;
const C_ENUM_DEF_RE = /^(?:(?:static|const)\s+)?enum\s+([A-Za-z_][A-Za-z0-9_]*)$/;
const C_TYPEDEF_AGG_START_RE = /^typedef\s+(struct|union|enum)(?:\s+([A-Za-z_][A-Za-z0-9_]*))?$/;
const C_TYPEDEF_SIMPLE_RE = /^typedef\b[\s\S]*\b([A-Za-z_][A-Za-z0-9_]*)\s*$/;
const C_TYPEDEF_FN_PTR_RE = /^typedef\b[\s\S]*\(\s*\*\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*\(/;
const C_DESIGNATED_INIT_RE = /\.([A-Za-z_][A-Za-z0-9_]*)\s*=\s*&?([A-Za-z_][A-Za-z0-9_]*)\b/g;
const C_CALL_TOKEN_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
const C_CONFIG_TOKEN_RE = /\b(CONFIG_[A-Z0-9_]+)\b/g;
const C_IFDEF_CONFIG_RE = /^#\s*ifdef\s+(CONFIG_[A-Z0-9_]+)\b/;
const C_IFNDEF_CONFIG_RE = /^#\s*ifndef\s+(CONFIG_[A-Z0-9_]+)\b/;
const C_IF_CONFIG_RE = /^#\s*(?:if|elif)\b/;
const C_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const C_STATIC_QUAL_RE = /\bstatic\b/;
const C_INLINE_QUAL_RE = /\b(?:inline|__inline|__inline__|__always_inline)\b/;
const C_MEMBER_FIELD_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\]|:\s*\d+)?\s*;/;
const C_ENUM_ITEM_RE = /^([A-Za-z_][A-Za-z0-9_]*)\b/;

function toAsciiLower(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    out += c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : s[i];
  }
  return out;
}

function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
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

function formatConstTableEntries(entries: readonly string[]): string {
  if (entries.length === 0) return '';
  const capped = entries.slice(0, MAX_C_CONST_TABLE_ENTRIES);
  const joined = capped.join(', ');
  if (joined.length <= MAX_C_CONST_TABLE_CHARS) return joined;
  return `${joined.slice(0, MAX_C_CONST_TABLE_CHARS - 1)}…`;
}

function isSecretOrEnvBasename(relPath: string): boolean {
  const slash = relPath.lastIndexOf('/');
  const base = toAsciiLower(slash === -1 ? relPath : relPath.slice(slash + 1));
  if (base === '.env' || base.startsWith('.env.')) return true;
  if (base.startsWith('secrets') || base.startsWith('credentials')) return true;
  if (base.endsWith('.pem') || base.endsWith('.key') || base.endsWith('.p12') || base.endsWith('.pfx')) {
    return true;
  }
  return base.startsWith('id_rsa') || base.startsWith('id_ed25519');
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

interface CLineScanResult {
  readonly code: string;
  readonly braceDelta: number;
  readonly commentTexts: readonly string[];
  readonly startedDocComment: boolean;
}

function scanCLine(
  line: string,
  state: { inBlockComment: boolean; inDocComment: boolean },
): CLineScanResult {
  let inBlock = state.inBlockComment;
  let inDoc = state.inDocComment;
  let startedDocComment = false;
  let quote = 0; // 0 = none, 34 = ", 39 = '
  let code = '';
  let braceDelta = 0;
  const commentTexts: string[] = [];
  let commentBuf = '';

  const flushComment = () => {
    const trimmed = commentBuf.trim();
    if (trimmed) commentTexts.push(trimmed);
    commentBuf = '';
  };

  for (let i = 0; i < line.length; i += 1) {
    const c = line.charCodeAt(i);
    const next = i + 1 < line.length ? line.charCodeAt(i + 1) : 0;

    if (inBlock) {
      if (c === 42 && next === 47) {
        flushComment();
        inBlock = false;
        inDoc = false;
        code += ' ';
        i += 1;
      } else {
        commentBuf += line[i];
      }
      continue;
    }

    if (quote !== 0) {
      if (c === 92 && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (c === quote) {
        quote = 0;
        code += ' ';
      }
      continue;
    }

    if (c === 47 && next === 47) {
      commentBuf = line.slice(i + 2);
      flushComment();
      break;
    }
    if (c === 47 && next === 42) {
      const next2 = i + 2 < line.length ? line.charCodeAt(i + 2) : 0;
      const next3 = i + 3 < line.length ? line.charCodeAt(i + 3) : 0;
      inBlock = true;
      inDoc = next2 === 42 && next3 !== 47;
      if (inDoc) startedDocComment = true;
      i += 1;
      continue;
    }
    if (c === 34 || c === 39) {
      quote = c;
      code += ' ';
      continue;
    }
    if (c === 123) braceDelta += 1;
    else if (c === 125) braceDelta -= 1;
    code += line[i];
  }

  if (inBlock) flushComment();
  state.inBlockComment = inBlock;
  state.inDocComment = inDoc;
  return { code, braceDelta, commentTexts, startedDocComment };
}

function cleanDocCommentLine(raw: string): string {
  let s = raw.trim();
  while (s.startsWith('*')) s = s.slice(1).trimStart();
  if (!s) return '';
  if (s.startsWith('SPDX-License-Identifier')) return '';
  if (s.startsWith('Copyright')) return '';
  if (/^[-=*_#]{3,}$/.test(s)) return '';
  if (/^@(?:param|return|retval|arg|ingroup|brief|file)\b/i.test(s)) return '';
  if (/^@[A-Za-z_][A-Za-z0-9_]*:/.test(s)) return '';
  if (/^(?:Return|Context|Locking|Note):/i.test(s)) return '';
  return s;
}

function extractDirectiveConfigGuards(cleanedDir: string): string[] {
  const mIfdef = C_IFDEF_CONFIG_RE.exec(cleanedDir);
  if (mIfdef) return [mIfdef[1]];
  const mIfndef = C_IFNDEF_CONFIG_RE.exec(cleanedDir);
  if (mIfndef) return [`!${mIfndef[1]}`];
  if (!C_IF_CONFIG_RE.test(cleanedDir)) return [];
  const out = new Set<string>();
  C_CONFIG_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = C_CONFIG_TOKEN_RE.exec(cleanedDir)) !== null && out.size < MAX_C_CONFIG_GUARDS) {
    const token = m[1];
    const before = cleanedDir.slice(Math.max(0, m.index - 12), m.index);
    const negated = /!\s*$/.test(before) || /!\s*defined\s*\(\s*$/.test(before);
    out.add(negated ? `!${token}` : token);
  }
  return Array.from(out).sort(compareCodeUnit);
}

function negateConfigGuard(guard: string): string {
  return guard.startsWith('!') ? guard.slice(1) : `!${guard}`;
}

function collectActiveConfigGuards(stack: readonly PpDepthFrame[]): string[] {
  if (stack.length === 0) return [];
  const seen = new Set<string>();
  for (let i = 0; i < stack.length; i += 1) {
    const guards = stack[i].configGuards;
    for (let j = 0; j < guards.length; j += 1) {
      if (seen.size >= MAX_C_CONFIG_GUARDS) break;
      seen.add(guards[j]);
    }
  }
  return seen.size > 0 ? Array.from(seen).sort(compareCodeUnit) : [];
}

function extractOpsHolderPrefix(text: string, arrowEndIdx: number): string {
  // arrowEndIdx points at '>' of '->'. Skip '-' too, then walk backward across chained ident->ident.
  let end = arrowEndIdx - 2;
  while (end >= 0 && (text.charCodeAt(end) === 32 || text.charCodeAt(end) === 9)) end -= 1;
  let start = end;
  while (start >= 0) {
    const c = text.charCodeAt(start);
    if (isIdentCharCode(c) || c === 46 /* . */) {
      start -= 1;
      continue;
    }
    if (c === 62 /* > */ && start > 0 && text.charCodeAt(start - 1) === 45 /* - */) {
      start -= 2;
      continue;
    }
    break;
  }
  return text.slice(start + 1, end + 1).trim();
}

function collectCCalls(
  text: string,
  selfName: string,
  outCalls: Set<string>,
  cap: number,
  outDynamicReasons: Set<string>,
  outOpsCalls?: Set<string>,
  activeGuards?: readonly string[],
  outCallConfigGuards?: Map<string, Set<string>>,
): void {
  C_CALL_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = C_CALL_TOKEN_RE.exec(text)) !== null) {
    const id = m[1];
    // Indirect ops-struct call (`ops->probe(...)` or `dev->ops->start(...)`): record as declared unresolved, NOT direct call!
    let prev = m.index - 1;
    while (prev >= 0 && (text.charCodeAt(prev) === 32 || text.charCodeAt(prev) === 9)) prev -= 1;
    if (prev >= 1 && text.charCodeAt(prev) === 62 /* > */ && text.charCodeAt(prev - 1) === 45 /* - */) {
      if (outOpsCalls && id.length >= 2 && !C_KEYWORDS_AND_HELPERS.has(id) && outOpsCalls.size < MAX_C_OPS_CALLS_FN) {
        const prefix = extractOpsHolderPrefix(text, prev);
        outOpsCalls.add(prefix ? `${prefix}->${id}` : `->${id}`);
      }
      continue;
    }
    if (C_DYNAMIC_CALLS.has(id)) {
      outDynamicReasons.add('dynamic_symbol');
    }
    if (
      id !== selfName &&
      id.length >= 2 &&
      !C_KEYWORDS_AND_HELPERS.has(id) &&
      outCalls.size < cap
    ) {
      outCalls.add(id);
      if (activeGuards && activeGuards.length > 0 && outCallConfigGuards) {
        let gSet = outCallConfigGuards.get(id);
        if (!gSet) {
          gSet = new Set<string>();
          outCallConfigGuards.set(id, gSet);
        }
        for (let g = 0; g < activeGuards.length; g += 1) {
          if (gSet.size < MAX_C_CONFIG_GUARDS) gSet.add(activeGuards[g]);
        }
      }
    }
  }
}

function scanDynamicCallsOnly(text: string, outDynamicReasons: Set<string>): void {
  C_CALL_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = C_CALL_TOKEN_RE.exec(text)) !== null) {
    if (C_DYNAMIC_CALLS.has(m[1])) {
      outDynamicReasons.add('dynamic_symbol');
    }
  }
}

function stripTrailingKernelAttributes(header: string): string {
  let s = header.trim();
  let changed = true;
  while (changed) {
    changed = false;
    // Strip trailing GCC/kernel annotation calls like __acquires(lock), __attribute__((unused)), etc.
    if (s.endsWith(')')) {
      let depth = 0;
      let openIdx = -1;
      for (let i = s.length - 1; i >= 0; i -= 1) {
        const c = s.charCodeAt(i);
        if (c === 41) depth += 1;
        else if (c === 40) {
          depth -= 1;
          if (depth === 0) {
            openIdx = i;
            break;
          }
        }
      }
      if (openIdx > 0) {
        let endId = openIdx - 1;
        while (endId >= 0 && (s.charCodeAt(endId) === 32 || s.charCodeAt(endId) === 9 || s.charCodeAt(endId) === 10)) {
          endId -= 1;
        }
        let startId = endId;
        while (startId >= 0 && isIdentCharCode(s.charCodeAt(startId))) {
          startId -= 1;
        }
        const ident = s.slice(startId + 1, endId + 1);
        if (
          ident === '__attribute__' ||
          ident === '__acquires' ||
          ident === '__releases' ||
          ident === '__must_hold' ||
          ident === '__aligned' ||
          ident === '__section' ||
          ident === '__printf' ||
          ident === '__alloc_size' ||
          ident === '__counted_by'
        ) {
          s = s.slice(0, startId + 1).trim();
          changed = true;
        }
      }
    }
  }
  return s;
}

function parseCFunctionHeader(
  rawHeader: string,
): { name: string; isStatic: boolean; isInline: boolean; signature: string } | null {
  const cleaned = stripTrailingKernelAttributes(rawHeader.replace(/\s+/g, ' ').trim());
  if (!cleaned || cleaned.includes('=') || !cleaned.endsWith(')')) return null;

  // Find matching '(' for the trailing parameter list ')'
  let parenDepth = 0;
  let openIdx = -1;
  for (let i = cleaned.length - 1; i >= 0; i -= 1) {
    const c = cleaned.charCodeAt(i);
    if (c === 41) parenDepth += 1;
    else if (c === 40) {
      parenDepth -= 1;
      if (parenDepth === 0) {
        openIdx = i;
        break;
      }
    }
  }
  if (openIdx <= 0) return null;

  let endId = openIdx - 1;
  while (endId >= 0 && cleaned.charCodeAt(endId) === 32) endId -= 1;
  let startId = endId;
  while (startId >= 0 && isIdentCharCode(cleaned.charCodeAt(startId))) startId -= 1;
  const name = cleaned.slice(startId + 1, endId + 1);
  if (!name || !C_IDENT_RE.test(name) || C_CONTROL_NAMES.has(name)) return null;

  const prefix = cleaned.slice(0, startId + 1).trim();
  if (!prefix) return null;
  if (prefix.endsWith('.') || prefix.endsWith('->') || prefix.endsWith(':')) return null;
  // Require at least one valid return-type/qualifier token before the function name.
  if (!/[A-Za-z_*]/.test(prefix)) return null;
  if (/\b(?:return|else|case|goto|typedef)\b/.test(prefix)) return null;

  return {
    name,
    isStatic: C_STATIC_QUAL_RE.test(prefix),
    isInline: C_INLINE_QUAL_RE.test(prefix),
    signature: clipText(cleaned, 140),
  };
}

function splitTopLevelArgs(argText: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < argText.length; i += 1) {
    const c = argText.charCodeAt(i);
    if (c === 40 || c === 91 || c === 123) depth += 1;
    else if (c === 41 || c === 93 || c === 125) depth = Math.max(0, depth - 1);
    else if (c === 44 && depth === 0) {
      out.push(argText.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(argText.slice(start).trim());
  return out;
}

function parseTopLevelMacroDecls(
  stmt: string,
  startLine: number,
  endLine: number,
  normPath: string,
  exportedByMacro: Set<string>,
  initCallRefs: Set<string>,
  localExportSet: Set<string>,
  emitSymbol: (sym: AstSymbolRecord) => void,
  docSummary?: string,
): boolean {
  const expMatch = C_EXPORT_SYM_RE.exec(stmt);
  if (expMatch) {
    exportedByMacro.add(expMatch[1]);
    localExportSet.add(expMatch[1]);
    return true;
  }
  const initMatch = C_INITCALL_RE.exec(stmt);
  if (initMatch) {
    initCallRefs.add(initMatch[1]);
    localExportSet.add(initMatch[1]);
    return true;
  }
  const perCpuMatch = C_PER_CPU_RE.exec(stmt);
  if (perCpuMatch) {
    const args = splitTopLevelArgs(perCpuMatch[1]);
    const rawName = (args[1] ?? '').replace(/\[.*$/, '').trim();
    if (C_IDENT_RE.test(rawName)) {
      const isStatic = C_STATIC_QUAL_RE.test(stmt);
      emitSymbol({
        name: rawName,
        kind: 'const',
        exported: !isStatic,
        ...(isStatic
          ? { isStatic: true, visibility: 'static' as const, qualifiedName: `static:${normPath}:${rawName}` }
          : { visibility: 'public' as const }),
        startLine,
        endLine,
        span: `${normPath}:${startLine}-${endLine}`,
        calls: [],
        signature: clipText(stmt, 140),
        ...(docSummary ? { docSummary } : {}),
      });
      if (!isStatic) localExportSet.add(rawName);
      return true;
    }
  }
  const defEvMatch = C_DEFINE_EVENT_RE.exec(stmt);
  if (defEvMatch) {
    const evName = `trace_${defEvMatch[1]}`;
    emitSymbol({
      name: evName,
      kind: 'const',
      exported: true,
      startLine,
      endLine,
      span: `${normPath}:${startLine}-${endLine}`,
      calls: [],
      signature: clipText(stmt, 140),
      ...(docSummary ? { docSummary } : {}),
    });
    localExportSet.add(evName);
    return true;
  }
  const traceMatch = C_TRACE_EVENT_RE.exec(stmt);
  if (traceMatch) {
    const evName = `trace_${traceMatch[1]}`;
    emitSymbol({
      name: evName,
      kind: 'const',
      exported: true,
      startLine,
      endLine,
      span: `${normPath}:${startLine}-${endLine}`,
      calls: [],
      signature: clipText(stmt, 140),
      ...(docSummary ? { docSummary } : {}),
    });
    localExportSet.add(evName);
    return true;
  }
  return false;
}

interface ActiveCBlock {
  name: string;
  kind: AstSymbolKind;
  exported: boolean;
  isStatic: boolean;
  startLine: number;
  entryDepth: number;
  calls: Set<string>;
  opsCalls: Set<string>;
  symbolConfigGuards: string[];
  callConfigGuards: Map<string, Set<string>>;
  callCap: number;
  signature?: string;
  docSummary?: string;
  memberEntries: string[];
  constTableEntries: string[];
  isOpsTable: boolean;
  isTypedefAggregate: boolean;
  awaitingTypedefName: boolean;
}

interface PpDepthFrame {
  beforeDepth: number;
  afterThenDepth: number | null;
  configGuards: string[];
}

/**
 * Single-pass, zero-allocation-discipline C / Header extractor tailored for
 * Linux kernel idioms under the 96 MB heap profile.
 */
export function extractCFileAst(
  relPath: string,
  sourceText: string,
  options?: { readonly onOverflowSymbol?: (sym: AstSymbolRecord) => void },
): SourceFileAstSummary {
  const normPath = normalizeRelPath(relPath);
  const isHeader = /\.(?:h|hh|hpp|hxx)$/i.test(normPath);
  const imports: AstImportRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const localExportSet = new Set<string>();
  const exportedByMacro = new Set<string>();
  const externDeclSet = new Set<string>();
  const headerProtoSet = new Set<string>();
  const initCallRefs = new Set<string>();
  const kunitCaseSet = new Set<string>();
  const dynamicReasonSet = new Set<string>();
  const commentState = { inBlockComment: false, inDocComment: false };
  const ppDepthStack: PpDepthFrame[] = [];

  let depth = 0;
  let lineNo = 0;
  let start = 0;
  let intentSummary = '';
  let pendingDocLines: string[] = [];
  let defineConstCount = 0;
  let hasKunit = false;

  let pendingPp: { text: string; startLine: number; lines: number } | null = null;
  let pendingDecl: { text: string; startLine: number; lines: number } | null = null;
  const active: ActiveCBlock[] = [];
  let awaitingTypedefBlock: ActiveCBlock | null = null;

  const onOverflowSymbol = options?.onOverflowSymbol;
  const maxSymbols = isHeader ? MAX_C_SYMBOLS_PER_FILE : MAX_C_SOURCE_SYMBOLS_PER_FILE;
  let symbolsSeen = 0;
  const emitSymbol = (sym: AstSymbolRecord): void => {
    if (!sym.name || typeof sym.name !== 'string') return;
    symbolsSeen += 1;
    if (symbols.length >= maxSymbols) {
      onOverflowSymbol?.(sym);
      return;
    }
    symbols.push(sym);
  };

  const consumeDocSummary = (): string | undefined => {
    if (pendingDocLines.length === 0) return undefined;
    const summary = clipText(pendingDocLines.join(' '), 220);
    pendingDocLines = [];
    return summary || undefined;
  };

  const finalizeTop = (endLine: number): void => {
    const top = active.pop();
    if (!top) return;
    const actualEnd = Math.max(top.startLine, endLine);
    let callConfigGuardsObj: Record<string, string[]> | undefined;
    if (top.callConfigGuards.size > 0) {
      callConfigGuardsObj = {};
      for (const key of Array.from(top.callConfigGuards.keys()).sort(compareCodeUnit)) {
        callConfigGuardsObj[key] = Array.from(top.callConfigGuards.get(key)!).sort(compareCodeUnit);
      }
    }
    const sym: AstSymbolRecord = {
      name: top.name,
      kind: top.kind,
      exported: top.exported,
      startLine: top.startLine,
      endLine: actualEnd,
      span: `${normPath}:${top.startLine}-${actualEnd}`,
      calls: Array.from(top.calls).sort(compareCodeUnit),
      ...(top.isStatic
        ? { isStatic: true, visibility: 'static' as const, qualifiedName: `static:${normPath}:${top.name}` }
        : { visibility: 'public' as const }),
      ...(top.isOpsTable ? { isOpsTable: true } : {}),
      ...(top.symbolConfigGuards.length > 0 ? { configGuards: top.symbolConfigGuards } : {}),
      ...(callConfigGuardsObj ? { callConfigGuards: callConfigGuardsObj } : {}),
      ...(top.opsCalls.size > 0 ? { opsCalls: Array.from(top.opsCalls).sort(compareCodeUnit) } : {}),
      ...(top.signature ? { signature: top.signature } : {}),
      ...(top.docSummary ? { docSummary: top.docSummary } : {}),
      ...(top.memberEntries.length > 0 ? { membersPreview: top.memberEntries.join(', ') } : {}),
      ...(top.constTableEntries.length > 0
        ? { constTableSummary: formatConstTableEntries(top.constTableEntries) }
        : {}),
    };
    if (top.exported) localExportSet.add(top.name);
    emitSymbol(sym);
  };

  const processDirective = (rawDir: string, dirStartLine: number, dirEndLine: number): void => {
    // Strip block and line comments inside directive text.
    const dScan = scanCLine(rawDir, { inBlockComment: false, inDocComment: false });
    const dir = rawDir.trim();
    const cleanedDir = dScan.code.trim();
    // Note: #include <...> or #include "..." must be read before stripping strings!
    const incAngle = C_INCLUDE_ANGLE_RE.exec(dir);
    if (incAngle) {
      const target = incAngle[1].trim();
      if (target) {
        imports.push({ specifier: `<${target}>`, line: dirStartLine, kind: 'import' });
      }
      return;
    }
    const incQuote = C_INCLUDE_QUOTE_RE.exec(dir);
    if (incQuote) {
      const target = incQuote[1].trim();
      if (target) {
        imports.push({ specifier: target, line: dirStartLine, kind: 'import' });
      }
      return;
    }

    // #if / #ifdef / #ifndef / #else / #elif / #endif brace-depth snapshotting + CONFIG_* guard tracking
    if (C_PP_IF_RE.test(cleanedDir)) {
      ppDepthStack.push({
        beforeDepth: depth,
        afterThenDepth: null,
        configGuards: extractDirectiveConfigGuards(cleanedDir),
      });
      return;
    }
    if (C_PP_ELSE_RE.test(cleanedDir)) {
      if (ppDepthStack.length > 0) {
        const top = ppDepthStack[ppDepthStack.length - 1];
        if (top.afterThenDepth === null) {
          top.afterThenDepth = depth;
        }
        depth = top.beforeDepth;
        if (/^#\s*elif\b/.test(cleanedDir)) {
          top.configGuards = extractDirectiveConfigGuards(cleanedDir);
        } else {
          top.configGuards = top.configGuards.map(negateConfigGuard);
        }
      }
      return;
    }
    if (C_PP_ENDIF_RE.test(cleanedDir)) {
      if (ppDepthStack.length > 0) {
        const top = ppDepthStack.pop()!;
        if (top.afterThenDepth !== null && depth === top.beforeDepth) {
          depth = top.afterThenDepth;
        }
      }
      return;
    }

    if (depth !== 0) return;

    // #define macros at file scope
    const fnMacro = C_DEFINE_FN_RE.exec(rawDir.trim());
    if (fnMacro) {
      const name = fnMacro[1];
      if (name.length < 2 || C_CONTROL_NAMES.has(name) || C_KEYWORDS_AND_HELPERS.has(name)) {
        pendingDocLines = [];
        return;
      }
      const body = fnMacro[3] ?? '';
      const calls = new Set<string>();
      const opsCalls = new Set<string>();
      const fnMacroGuards = collectActiveConfigGuards(ppDepthStack);
      if (body) {
        collectCCalls(body, name, calls, MAX_C_CALLS_FN, dynamicReasonSet, opsCalls);
      }
      const docSummary = consumeDocSummary();
      emitSymbol({
        name,
        kind: 'function',
        exported: isHeader,
        startLine: dirStartLine,
        endLine: dirEndLine,
        span: `${normPath}:${dirStartLine}-${dirEndLine}`,
        calls: Array.from(calls).sort(compareCodeUnit),
        ...(fnMacroGuards.length > 0 ? { configGuards: fnMacroGuards } : {}),
        ...(opsCalls.size > 0 ? { opsCalls: Array.from(opsCalls).sort(compareCodeUnit) } : {}),
        signature: clipText(rawDir, 140),
        ...(docSummary ? { docSummary } : {}),
      });
      if (isHeader) localExportSet.add(name);
      return;
    }

    const objMacro = C_DEFINE_OBJ_RE.exec(cleanedDir);
    if (objMacro) {
      const name = objMacro[1];
      const value = (objMacro[2] ?? '').trim();
      // Skip empty include guards like `#define _LINUX_SCHED_H`, 1-char macros, and C keywords
      if (!value || name.length < 2 || C_CONTROL_NAMES.has(name) || C_KEYWORDS_AND_HELPERS.has(name)) {
        pendingDocLines = [];
        return;
      }
      if (defineConstCount >= MAX_C_DEFINE_CONSTS || symbols.length >= maxSymbols) {
        symbolsSeen += 1;
        if (onOverflowSymbol) {
          const docSummary = consumeDocSummary();
          onOverflowSymbol({
            name,
            kind: 'const',
            exported: isHeader,
            startLine: dirStartLine,
            endLine: dirEndLine,
            span: `${normPath}:${dirStartLine}-${dirEndLine}`,
            calls: [],
            signature: clipText(rawDir, 140),
            ...(docSummary ? { docSummary } : {}),
          });
        } else {
          pendingDocLines = [];
        }
        return;
      }
      defineConstCount += 1;
      const docSummary = consumeDocSummary();
      emitSymbol({
        name,
        kind: 'const',
        exported: isHeader,
        startLine: dirStartLine,
        endLine: dirEndLine,
        span: `${normPath}:${dirStartLine}-${dirEndLine}`,
        calls: [],
        signature: clipText(rawDir, 140),
        ...(docSummary ? { docSummary } : {}),
      });
      if (isHeader) localExportSet.add(name);
    }
  };

  const handleOpenBrace = (headerRaw: string, declStartLine: number): void => {
    const header = headerRaw.replace(/\s+/g, ' ').trim();
    const docSummary = consumeDocSummary();
    if (!header) return;

    // SYSCALL_DEFINE[0-6](name, ...) / COMPAT_SYSCALL_DEFINE[0-6](name, ...)
    const sysMatch = C_SYSCALL_RE.exec(header);
    if (sysMatch) {
      const syscallName = sysMatch[1];
      const fullName = `sys_${syscallName}`;
      localExportSet.add(fullName);
      active.push({
        name: fullName,
        kind: 'function',
        exported: true,
        isStatic: false,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: MAX_C_CALLS_FN,
        signature: clipText(header, 140),
        docSummary: docSummary
          ? `Linux syscall ${syscallName}: ${docSummary}`
          : `Linux syscall ${syscallName}`,
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: false,
        isTypedefAggregate: false,
        awaitingTypedefName: false,
      });
      return;
    }

    // Ops vtable / designated struct initializer: `[static] [const] struct foo bar = {`
    const opsMatch = C_OPS_INIT_RE.exec(header);
    if (opsMatch) {
      const varName = opsMatch[1];
      const isStatic = C_STATIC_QUAL_RE.test(header);
      if (!isStatic) localExportSet.add(varName);
      active.push({
        name: varName,
        kind: 'const',
        exported: !isStatic,
        isStatic,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: MAX_C_CALLS_OPS,
        signature: clipText(`${header} { ... }`, 140),
        ...(docSummary ? { docSummary } : {}),
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: true,
        isTypedefAggregate: false,
        awaitingTypedefName: false,
      });
      return;
    }

    // typedef struct/union/enum [tag] { ... } alias;
    const tdAggMatch = C_TYPEDEF_AGG_START_RE.exec(header);
    if (tdAggMatch) {
      const kind: AstSymbolKind = tdAggMatch[1] === 'enum' ? 'enum' : 'type';
      const tagName = tdAggMatch[2] ?? '';
      active.push({
        name: tagName || 'anon_typedef',
        kind,
        exported: true,
        isStatic: false,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: 0,
        signature: clipText(header, 140),
        ...(docSummary ? { docSummary } : {}),
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: false,
        isTypedefAggregate: true,
        awaitingTypedefName: true,
      });
      return;
    }

    // struct/union name { ... };
    const structMatch = C_STRUCT_UNION_DEF_RE.exec(header);
    if (structMatch) {
      const name = structMatch[2];
      const isStatic = C_STATIC_QUAL_RE.test(header);
      const exported = isHeader || !isStatic;
      if (exported) localExportSet.add(name);
      active.push({
        name,
        kind: 'type',
        exported,
        isStatic,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: 0,
        signature: clipText(header, 140),
        ...(docSummary ? { docSummary } : {}),
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: false,
        isTypedefAggregate: false,
        awaitingTypedefName: false,
      });
      return;
    }

    // enum name { ... };
    const enumMatch = C_ENUM_DEF_RE.exec(header);
    if (enumMatch) {
      const name = enumMatch[1];
      const isStatic = C_STATIC_QUAL_RE.test(header);
      const exported = isHeader || !isStatic;
      if (exported) localExportSet.add(name);
      active.push({
        name,
        kind: 'enum',
        exported,
        isStatic,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: 0,
        signature: clipText(header, 140),
        ...(docSummary ? { docSummary } : {}),
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: false,
        isTypedefAggregate: false,
        awaitingTypedefName: false,
      });
      return;
    }

    // Standard (possibly multi-line) C function definition
    const fnInfo = parseCFunctionHeader(header);
    if (fnInfo) {
      const exported = !fnInfo.isStatic || (isHeader && fnInfo.isInline);
      if (exported) localExportSet.add(fnInfo.name);
      active.push({
        name: fnInfo.name,
        kind: 'function',
        exported,
        isStatic: fnInfo.isStatic,
        startLine: declStartLine,
        entryDepth: depth,
        calls: new Set<string>(),
        opsCalls: new Set<string>(),
        symbolConfigGuards: collectActiveConfigGuards(ppDepthStack),
        callConfigGuards: new Map(),
        callCap: MAX_C_CALLS_FN,
        signature: fnInfo.signature,
        ...(docSummary ? { docSummary } : {}),
        memberEntries: [],
        constTableEntries: [],
        isOpsTable: false,
        isTypedefAggregate: false,
        awaitingTypedefName: false,
      });
    }
  };

  const handleSemicolonStmt = (stmtRaw: string, stmtStartLine: number, stmtEndLine: number): void => {
    const stmt = stmtRaw.replace(/\s+/g, ' ').trim();
    if (!stmt) return;

    if (awaitingTypedefBlock) {
      const aliasMatch = C_IDENT_RE.exec(stmt);
      const tdBlock = awaitingTypedefBlock;
      awaitingTypedefBlock = null;
      if (aliasMatch) {
        const aliasName = aliasMatch[0];
        localExportSet.add(aliasName);
        emitSymbol({
          name: aliasName,
          kind: tdBlock.kind,
          exported: true,
          startLine: tdBlock.startLine,
          endLine: stmtEndLine,
          span: `${normPath}:${tdBlock.startLine}-${stmtEndLine}`,
          calls: [],
          signature: tdBlock.signature,
          ...(tdBlock.docSummary ? { docSummary: tdBlock.docSummary } : {}),
          ...(tdBlock.memberEntries.length > 0 ? { membersPreview: tdBlock.memberEntries.join(', ') } : {}),
        });
      } else if (tdBlock.name && tdBlock.name !== 'anon_typedef') {
        localExportSet.add(tdBlock.name);
        emitSymbol({
          name: tdBlock.name,
          kind: tdBlock.kind,
          exported: true,
          startLine: tdBlock.startLine,
          endLine: stmtEndLine,
          span: `${normPath}:${tdBlock.startLine}-${stmtEndLine}`,
          calls: [],
          signature: tdBlock.signature,
          ...(tdBlock.docSummary ? { docSummary: tdBlock.docSummary } : {}),
          ...(tdBlock.memberEntries.length > 0 ? { membersPreview: tdBlock.memberEntries.join(', ') } : {}),
        });
      }
      return;
    }

    const docSummary = consumeDocSummary();

    if (
      parseTopLevelMacroDecls(
        stmt,
        stmtStartLine,
        stmtEndLine,
        normPath,
        exportedByMacro,
        initCallRefs,
        localExportSet,
        emitSymbol,
        docSummary,
      )
    ) {
      return;
    }

    // Simple typedef (function pointer or alias)
    if (stmt.startsWith('typedef ')) {
      const fnPtr = C_TYPEDEF_FN_PTR_RE.exec(stmt);
      const simple = !fnPtr ? C_TYPEDEF_SIMPLE_RE.exec(stmt) : null;
      const tdName = fnPtr?.[1] ?? simple?.[1] ?? '';
      if (tdName && !C_KEYWORDS_AND_HELPERS.has(tdName)) {
        localExportSet.add(tdName);
        emitSymbol({
          name: tdName,
          kind: 'type',
          exported: true,
          startLine: stmtStartLine,
          endLine: stmtEndLine,
          span: `${normPath}:${stmtStartLine}-${stmtEndLine}`,
          calls: [],
          signature: clipText(stmt, 140),
          ...(docSummary ? { docSummary } : {}),
        });
      }
      return;
    }

    // Extern declarations (C/C++ linkage boundaries) and header function prototypes.
    if (/^extern\s+(?:"C"\s+)?/.test(stmt)) {
      const strippedExtern = stmt.replace(/^extern\s+(?:"C"\s+)?/, '');
      const fnProto = parseCFunctionHeader(strippedExtern);
      if (fnProto && !fnProto.isStatic) {
        externDeclSet.add(fnProto.name);
        if (isHeader) {
          headerProtoSet.add(fnProto.name);
          localExportSet.add(fnProto.name);
        }
        return;
      }
      const varMatch = /([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\])?\s*$/.exec(strippedExtern);
      if (varMatch && !C_KEYWORDS_AND_HELPERS.has(varMatch[1])) {
        externDeclSet.add(varMatch[1]);
        if (isHeader) headerProtoSet.add(varMatch[1]);
        return;
      }
    }

    // Header function prototypes: record in localExportSet & headerProtoSet WITHOUT emitting a duplicate TEC card.
    if (isHeader) {
      const fnProto = parseCFunctionHeader(stmt);
      if (fnProto && !fnProto.isStatic) {
        localExportSet.add(fnProto.name);
        headerProtoSet.add(fnProto.name);
      }
    }
  };

  while (start <= sourceText.length) {
    const nl = sourceText.indexOf('\n', start);
    const rawLine = nl === -1 ? sourceText.slice(start) : sourceText.slice(start, nl);
    lineNo += 1;
    start = nl === -1 ? sourceText.length + 1 : nl + 1;
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const trimmedRaw = line.trim();

    // Handle active backslash-continued preprocessor directive
    if (pendingPp) {
      if (pendingPp.lines < MAX_C_PP_LINES && pendingPp.text.length < MAX_C_PP_CHARS) {
        const cont = trimmedRaw.endsWith('\\');
        const piece = cont ? trimmedRaw.slice(0, -1) : trimmedRaw;
        pendingPp.text += ` ${piece}`;
        pendingPp.lines += 1;
        if (!cont) {
          processDirective(pendingPp.text, pendingPp.startLine, lineNo);
          pendingPp = null;
        }
      } else {
        processDirective(pendingPp.text, pendingPp.startLine, lineNo);
        pendingPp = null;
      }
      if (nl === -1) break;
      continue;
    }

    // Start of preprocessor directive (only outside block comments)
    if (!commentState.inBlockComment && trimmedRaw.startsWith('#')) {
      const cont = trimmedRaw.endsWith('\\');
      const piece = cont ? trimmedRaw.slice(0, -1) : trimmedRaw;
      if (cont) {
        pendingPp = { text: piece, startLine: lineNo, lines: 1 };
      } else {
        processDirective(piece, lineNo, lineNo);
      }
      if (nl === -1) break;
      continue;
    }

    const wasInDoc = commentState.inDocComment;
    const scan = scanCLine(line, commentState);
    const code = scan.code;
    const codeTrim = code.trim();

    // Collect @intent: and leading doc comments
    for (const cText of scan.commentTexts) {
      if (!intentSummary) {
        const im = C_INTENT_RE.exec(cText);
        if (im) intentSummary = clipText(im[1], 220);
      }
      if (depth === 0 && active.length === 0) {
        const cleanedDoc = cleanDocCommentLine(cText);
        if (cleanedDoc && pendingDocLines.length < 4 && (wasInDoc || scan.startedDocComment || pendingDocLines.length === 0)) {
          pendingDocLines.push(cleanedDoc);
        }
      }
    }

    // Scan KUnit markers at any depth
    if (codeTrim) {
      if (C_KUNIT_SUITE_RE.test(codeTrim)) {
        hasKunit = true;
      }
      C_KUNIT_CASE_RE.lastIndex = 0;
      let km: RegExpExecArray | null;
      while ((km = C_KUNIT_CASE_RE.exec(codeTrim)) !== null) {
        hasKunit = true;
        kunitCaseSet.add(km[1]);
      }
    }

    if (!codeTrim) {
      if (nl === -1) break;
      continue;
    }

    // Inside an active top-level block (function, syscall, struct, union, enum, ops vtable)
    if (active.length > 0) {
      const top = active[active.length - 1];
      if (top.isOpsTable) {
        C_DESIGNATED_INIT_RE.lastIndex = 0;
        let dm: RegExpExecArray | null;
        while ((dm = C_DESIGNATED_INIT_RE.exec(codeTrim)) !== null) {
          const slot = dm[1];
          const handler = dm[2];
          if (
            !handler ||
            handler === 'NULL' ||
            handler === 'true' ||
            handler === 'false' ||
            C_KEYWORDS_AND_HELPERS.has(handler)
          ) {
            continue;
          }
          if (top.constTableEntries.length < MAX_C_CONST_TABLE_ENTRIES) {
            top.constTableEntries.push(`${slot}: ${handler}`);
          }
          if (top.calls.size < top.callCap) {
            top.calls.add(handler);
          }
        }
        scanDynamicCallsOnly(codeTrim, dynamicReasonSet);
      } else if (top.kind === 'type') {
        if (top.memberEntries.length < MAX_C_MEMBERS && codeTrim !== '{' && codeTrim !== '};' && codeTrim !== '}') {
          const fm = C_MEMBER_FIELD_RE.exec(codeTrim);
          if (fm && fm[1] && !C_KEYWORDS_AND_HELPERS.has(fm[1]) && !top.memberEntries.includes(fm[1])) {
            top.memberEntries.push(fm[1]);
          }
        }
      } else if (top.kind === 'enum') {
        if (top.memberEntries.length < MAX_C_MEMBERS && codeTrim !== '{' && codeTrim !== '};' && codeTrim !== '}') {
          const em = C_ENUM_ITEM_RE.exec(codeTrim);
          if (em && em[1] && !C_KEYWORDS_AND_HELPERS.has(em[1]) && !top.memberEntries.includes(em[1])) {
            top.memberEntries.push(em[1]);
          }
        }
      } else {
        const lineGuards = ppDepthStack.length > 0 ? collectActiveConfigGuards(ppDepthStack) : undefined;
        collectCCalls(code, top.name, top.calls, top.callCap, dynamicReasonSet, top.opsCalls, lineGuards, top.callConfigGuards);
      }

      depth = Math.max(0, depth + scan.braceDelta);
      while (active.length > 0 && depth <= active[active.length - 1].entryDepth) {
        const closed = active[active.length - 1];
        if (closed.isTypedefAggregate) {
          active.pop();
          const closeIdx = codeTrim.lastIndexOf('}');
          const tail = closeIdx !== -1 ? codeTrim.slice(closeIdx + 1).trim() : '';
          if (tail.endsWith(';')) {
            const alias = tail.slice(0, -1).trim();
            const emitName = C_IDENT_RE.test(alias) ? alias : (closed.name !== 'anon_typedef' ? closed.name : '');
            if (emitName) {
              localExportSet.add(emitName);
              emitSymbol({
                name: emitName,
                kind: closed.kind,
                exported: true,
                startLine: closed.startLine,
                endLine: lineNo,
                span: `${normPath}:${closed.startLine}-${lineNo}`,
                calls: [],
                signature: closed.signature,
                ...(closed.docSummary ? { docSummary: closed.docSummary } : {}),
                ...(closed.memberEntries.length > 0 ? { membersPreview: closed.memberEntries.join(', ') } : {}),
              });
            }
          } else {
            awaitingTypedefBlock = closed;
          }
        } else {
          finalizeTop(lineNo);
        }
      }
      if (nl === -1) break;
      continue;
    }

    // File scope (depth === 0, no active block)
    scanDynamicCallsOnly(codeTrim, dynamicReasonSet);
    let cursor = 0;
    while (cursor < code.length) {
      const openIdx = code.indexOf('{', cursor);
      const semiIdx = code.indexOf(';', cursor);

      if (openIdx !== -1 && (semiIdx === -1 || openIdx < semiIdx)) {
        const beforeBrace = code.slice(cursor, openIdx);
        const closeIdx = code.indexOf('}', openIdx + 1);
        const combined = pendingDecl ? `${pendingDecl.text} ${beforeBrace}` : beforeBrace;
        const declStart = pendingDecl ? pendingDecl.startLine : lineNo;
        pendingDecl = null;

        handleOpenBrace(combined, declStart);

        if (closeIdx !== -1) {
          // Single-line `{ ... }` body (e.g. `static inline int foo(void) { return bar(); }`)
          const inside = code.slice(openIdx + 1, closeIdx).trim();
          const top = active[active.length - 1];
          if (top) {
            if (top.isOpsTable) {
              C_DESIGNATED_INIT_RE.lastIndex = 0;
              let dm: RegExpExecArray | null;
              while ((dm = C_DESIGNATED_INIT_RE.exec(inside)) !== null) {
                const slot = dm[1];
                const handler = dm[2];
                if (handler && handler !== 'NULL' && !C_KEYWORDS_AND_HELPERS.has(handler)) {
                  if (top.constTableEntries.length < MAX_C_CONST_TABLE_ENTRIES) {
                    top.constTableEntries.push(`${slot}: ${handler}`);
                  }
                  if (top.calls.size < top.callCap) top.calls.add(handler);
                }
              }
            } else if (top.kind === 'function' || top.kind === 'test') {
              const lineGuards = ppDepthStack.length > 0 ? collectActiveConfigGuards(ppDepthStack) : undefined;
              collectCCalls(inside, top.name, top.calls, top.callCap, dynamicReasonSet, top.opsCalls, lineGuards, top.callConfigGuards);
            }
            if (top.isTypedefAggregate) {
              active.pop();
              awaitingTypedefBlock = top;
            } else {
              finalizeTop(lineNo);
            }
          }
          cursor = closeIdx + 1;
        } else {
          depth = Math.max(0, depth + 1);
          cursor = openIdx + 1;
          break;
        }
        continue;
      }

      if (semiIdx !== -1) {
        const beforeSemi = code.slice(cursor, semiIdx);
        const combined = pendingDecl ? `${pendingDecl.text} ${beforeSemi}` : beforeSemi;
        const stmtStart = pendingDecl ? pendingDecl.startLine : lineNo;
        pendingDecl = null;
        handleSemicolonStmt(combined, stmtStart, lineNo);
        cursor = semiIdx + 1;
        continue;
      }

      const rest = code.slice(cursor).trim();
      if (rest) {
        if (!pendingDecl) {
          pendingDecl = { text: rest, startLine: lineNo, lines: 1 };
        } else if (pendingDecl.lines < MAX_C_DECL_LINES && pendingDecl.text.length < MAX_C_DECL_CHARS) {
          pendingDecl.text += ` ${rest}`;
          pendingDecl.lines += 1;
        }
      }
      break;
    }

    if (nl === -1) break;
  }

  if (pendingPp) {
    processDirective(pendingPp.text, pendingPp.startLine, lineNo);
  }
  while (active.length > 0) {
    finalizeTop(lineNo);
  }

  const detach = (s: string): string => (s.length <= 12 ? s : Buffer.from(s, 'utf8').toString('utf8'));

  // Post-pass: upgrade EXPORT_SYMBOL*, initcall targets, and KUNIT_CASE targets, and detach V8 SlicedStrings.
  for (let i = 0; i < symbols.length; i += 1) {
    const sym = symbols[i];
    const shouldExport = exportedByMacro.has(sym.name) || initCallRefs.has(sym.name);
    const shouldBeTest = kunitCaseSet.has(sym.name);
    const effExported = shouldExport ? true : sym.exported;
    const effStatic = !shouldExport && sym.isStatic === true;
    symbols[i] = {
      ...sym,
      name: detach(sym.name),
      span: detach(sym.span),
      ...(sym.signature ? { signature: detach(sym.signature) } : {}),
      ...(sym.docSummary ? { docSummary: detach(sym.docSummary) } : {}),
      ...(sym.calls.length > 0 ? { calls: sym.calls.map(detach) } : {}),
      ...(sym.configGuards && sym.configGuards.length > 0 ? { configGuards: sym.configGuards.map(detach) } : {}),
      ...(sym.opsCalls && sym.opsCalls.length > 0 ? { opsCalls: sym.opsCalls.map(detach) } : {}),
      ...(shouldExport ? { exported: true } : {}),
      ...(shouldBeTest ? { kind: 'test' as AstSymbolKind } : {}),
      ...(effStatic
        ? { isStatic: true, visibility: 'static' as const, qualifiedName: detach(sym.qualifiedName ?? `static:${normPath}:${sym.name}`) }
        : effExported
          ? { visibility: 'public' as const }
          : {}),
    };
  }
  for (let i = 0; i < imports.length; i += 1) {
    const imp = imports[i];
    imports[i] = {
      ...imp,
      specifier: detach(imp.specifier),
    };
  }

  const isTestFile = C_TEST_FILE_RE.test(normPath) || hasKunit;
  const dynamicReasons = Array.from(dynamicReasonSet, detach).sort(compareCodeUnit);
  const localExports = Array.from(localExportSet, detach).sort(compareCodeUnit);
  const externDecls = Array.from(externDeclSet, detach).sort(compareCodeUnit);
  const headerPrototypes = Array.from(headerProtoSet, detach).sort(compareCodeUnit);
  const detachedIntent = intentSummary ? detach(intentSummary) : undefined;
  const symbolsKept = symbols.length;
  const symbolsTruncated = symbolsSeen > symbolsKept;

  return {
    relPath: normPath,
    lineCount: lineNo,
    imports,
    symbols,
    symbolsTruncated,
    symbolsKept,
    symbolsSeen,
    ...(detachedIntent ? { intentSummary: detachedIntent } : {}),
    ...(isTestFile ? { isTestFile: true } : {}),
    ...(dynamicReasons.length > 0 ? { dynamicSuspect: true, dynamicReasons } : {}),
    ...(localExports.length > 0 ? { localExports } : {}),
    ...(externDecls.length > 0 ? { externDecls } : {}),
    ...(headerPrototypes.length > 0 ? { headerPrototypes } : {}),
  };
}

/**
 * Lightweight single-pass `#include` extractor for `--follow-includes` BFS so headers
 * are not full-parsed twice during repository discovery.
 */
export function extractCIncludeSpecifiers(sourceText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const len = sourceText.length;
  let pos = 0;
  while (pos < len) {
    const nl = sourceText.indexOf('\n', pos);
    const end = nl === -1 ? len : nl;
    let i = pos;
    while (i < end && (sourceText.charCodeAt(i) === 32 || sourceText.charCodeAt(i) === 9)) i += 1;
    if (i < end && sourceText.charCodeAt(i) === 35 /* # */) {
      const line = sourceText.slice(i, end);
      const m = /^\s*#\s*include\s*(?:"([^"]+)"|(<[^>]+>))/.exec(line);
      if (m) {
        const raw = (m[1] ?? m[2] ?? '').trim();
        const spec = raw.length <= 12 ? raw : Buffer.from(raw, 'utf8').toString('utf8');
        if (spec && !seen.has(spec)) {
          seen.add(spec);
          out.push(spec);
        }
      }
    }
    if (nl === -1) break;
    pos = nl + 1;
  }
  return out;
}

/**
 * Discovers standard C/Linux kernel include search directories contained inside `repoRootReal`.
 */
export function discoverDefaultCIncludeDirs(repoRoot: string, repoRootReal: string): string[] {
  const found: string[] = [];
  for (const rel of DEFAULT_C_INCLUDE_CANDIDATES) {
    const abs = path.resolve(repoRoot, rel);
    if (!fs.existsSync(abs) || !isContainedInsideRoot(repoRootReal, abs)) continue;
    try {
      if (fs.statSync(abs).isDirectory()) {
        found.push(rel);
      }
    } catch {
      // skip unreadable dir
    }
  }
  found.sort(compareCodeUnit);
  return found;
}

function buildIncludeCandidates(
  fromRelPath: string,
  specifier: string,
  includeSearchPaths: readonly string[],
): string[] {
  const isAngle = specifier.startsWith('<') && specifier.endsWith('>');
  const rawInc = normalizeRelPath(isAngle ? specifier.slice(1, -1).trim() : specifier.trim());
  if (!rawInc || path.posix.isAbsolute(rawInc)) return [];

  const fromDir = normalizeRelPath(path.posix.dirname(fromRelPath));
  const localRel = normalizeRelPath(
    path.posix.normalize(fromDir === '.' ? rawInc : path.posix.join(fromDir, rawInc)),
  );
  const out: string[] = [];
  const pushIfSafe = (p: string) => {
    const norm = normalizeRelPath(path.posix.normalize(p));
    if (!norm || norm === '.' || norm.startsWith('..') || path.posix.isAbsolute(norm)) return;
    if (!out.includes(norm)) out.push(norm);
  };

  if (isAngle) {
    for (const dir of includeSearchPaths) {
      pushIfSafe(path.posix.join(normalizeRelPath(dir), rawInc));
    }
    pushIfSafe(localRel);
  } else {
    pushIfSafe(localRel);
    for (const dir of includeSearchPaths) {
      pushIfSafe(path.posix.join(normalizeRelPath(dir), rawInc));
    }
  }
  return out;
}

/**
 * Resolves a C `#include` specifier strictly against already-indexed repository files.
 */
export function resolveCIncludeTargetPath(
  fromRelPath: string,
  specifier: string,
  fileNuidByPath: ReadonlyMap<string, string>,
  ctx: VorRepoContext,
): string | null {
  const candidates = buildIncludeCandidates(fromRelPath, specifier, ctx.cIncludeDirs);
  for (const cand of candidates) {
    if (fileNuidByPath.has(cand)) return cand;
  }
  return null;
}

/**
 * Resolves a C `#include` specifier on disk (used by `--follow-includes` demand-pull BFS),
 * enforcing repo-root containment and secret/env exclusion.
 */
export function resolveCIncludeOnDisk(
  fromRelPath: string,
  specifier: string,
  repoRoot: string,
  repoRootReal: string,
  includeSearchPaths: readonly string[],
): string | null {
  const candidates = buildIncludeCandidates(fromRelPath, specifier, includeSearchPaths);
  for (const cand of candidates) {
    if (isSecretOrEnvBasename(cand)) continue;
    const abs = path.resolve(repoRoot, cand);
    if (!fs.existsSync(abs) || !isContainedInsideRoot(repoRootReal, abs)) continue;
    try {
      if (fs.statSync(abs).isFile()) {
        return cand;
      }
    } catch {
      // skip unreadable file
    }
  }
  return null;
}

export const cExtractor: VorLanguageExtractor = {
  id: 'c',
  extensions: ['.c', '.h', '.cc', '.cpp', '.cxx', '.hh', '.hpp', '.hxx'],
  extractFile: extractCFileAst,
  resolveImport(fromRelPath, specifier, fileNuidByPath, ctx) {
    return resolveCIncludeTargetPath(fromRelPath, specifier, fileNuidByPath, ctx);
  },
};
