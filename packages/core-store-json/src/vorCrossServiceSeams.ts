// @target: /packages/core-store-json/src/vorCrossServiceSeams.ts [new file] | @lang: typescript | @theory: Cross-Service Static Seam Analysis & Name-Only Config Hygiene
// @intent: Pure deterministic single-pass seam extractor, normalizer, cross-repo linker, and disconnected-seam reporter for Vor under the 96 MB heap profile.

import {
  compareCodeUnit,
  type CoreCardRecord,
  type CoreLinkRecord,
} from '@workspace/core';

export type SeamKind =
  | 'exposes_route'
  | 'exposes_command'
  | 'consumes_queue'
  | 'exposes_webhook'
  | 'schedules_job'
  | 'calls_route'
  | 'publishes_queue'
  | 'calls_external'
  | 'touches_table'
  | 'references_env'
  | 'exports_symbol'
  | 'consumes_symbol'
  | 'exposes_syscall'
  | 'exposes_uapi'
  | 'registers_ops'
  | 'references_kconfig';

export type SeamDirection = 'in' | 'out' | 'shared';

export type SeamConfidenceTier = 'static_match' | 'dynamic_host_suspect';

export interface VorSeamRecord {
  readonly kind: SeamKind;
  readonly key: string;
  readonly direction: SeamDirection;
  readonly method?: string;
  readonly rawTarget?: string;
  readonly file: string;
  readonly line: number;
  readonly span: string;
  readonly scope?: string;
  readonly confidenceTier: SeamConfidenceTier;
}

export interface VorSeamExtractMeta {
  readonly seamsTruncated: boolean;
  readonly seamsKept: number;
  readonly seamsSeen: number;
}

export type VorSeamExtractList = readonly VorSeamRecord[] & VorSeamExtractMeta;

export interface CrossServiceMatch {
  readonly seamKey: string;
  readonly channel: 'route' | 'queue' | 'ksym';
  readonly outSeam: VorSeamRecord;
  readonly inSeam: VorSeamRecord;
  readonly outCardNuid: string;
  readonly inCardNuid: string;
  readonly outScope: string;
  readonly inScope: string;
  readonly confidenceTier: SeamConfidenceTier;
}

export interface CrossServiceUnmatchedSeam {
  readonly seam: VorSeamRecord;
  readonly cardNuid: string;
  readonly scope: string;
  readonly confidenceTier: SeamConfidenceTier;
}

export interface CrossServiceSeamOccurrence {
  readonly cardNuid: string;
  readonly scope: string;
  readonly file: string;
  readonly line: number;
  readonly span: string;
}

export interface CrossServiceSharedBucket {
  readonly key: string;
  readonly name: string;
  readonly scopes: readonly string[];
  readonly occurrences: readonly CrossServiceSeamOccurrence[];
}

export interface CrossServiceSingleEntry {
  readonly key: string;
  readonly value: string;
  readonly cardNuid: string;
  readonly scope: string;
  readonly file: string;
  readonly line: number;
  readonly span: string;
}

export interface AnalyzeCrossServiceSeamsOptions {
  readonly includeTests?: boolean;
}

export interface CrossServiceSeamSummary {
  readonly totalSeams: number;
  readonly matchedCount: number;
  readonly unmatchedWaysInCount: number;
  readonly unmatchedWaysOutCount: number;
  readonly sharedTableCount: number;
  readonly sharedEnvCount: number;
  readonly exposedCommandCount: number;
  readonly scheduledJobCount: number;
  readonly externalCallCount: number;
  readonly sharedKconfigCount: number;
  readonly exposedSyscallCount: number;
  readonly exposedUapiCount: number;
  readonly registeredOpsCount: number;
  readonly crossServiceLinkCount: number;
  readonly skippedTestCards: number;
  readonly scopes: readonly string[];
}

export interface CrossServiceSeamReport {
  readonly matchedConnections: readonly CrossServiceMatch[];
  readonly unmatchedWaysIn: readonly CrossServiceUnmatchedSeam[];
  readonly unmatchedWaysOut: readonly CrossServiceUnmatchedSeam[];
  readonly sharedTables: readonly CrossServiceSharedBucket[];
  readonly sharedEnvNames: readonly CrossServiceSharedBucket[];
  readonly exposedCommands: readonly CrossServiceSingleEntry[];
  readonly scheduledJobs: readonly CrossServiceSingleEntry[];
  readonly externalCalls: readonly CrossServiceSingleEntry[];
  readonly sharedKconfigSymbols: readonly CrossServiceSharedBucket[];
  readonly exposedSyscalls: readonly CrossServiceSingleEntry[];
  readonly exposedUapiEndpoints: readonly CrossServiceSingleEntry[];
  readonly registeredOpsTables: readonly CrossServiceSingleEntry[];
  readonly crossServiceLinks: readonly CoreLinkRecord[];
  readonly summary: CrossServiceSeamSummary;
}

const MAX_SEAMS_PER_FILE = 40;

function isExportTypeSeam(kind: SeamKind): boolean {
  return kind === 'exports_symbol';
}

function attachSeamExtractMeta(seams: VorSeamRecord[], seamsSeen: number): VorSeamExtractList {
  const list = seams as VorSeamRecord[] & {
    seamsTruncated: boolean;
    seamsKept: number;
    seamsSeen: number;
  };
  const seamsKept = seams.length;
  Object.defineProperties(list, {
    seamsTruncated: { value: seamsSeen > seamsKept, enumerable: false },
    seamsKept: { value: seamsKept, enumerable: false },
    seamsSeen: { value: seamsSeen, enumerable: false },
  });
  return list;
}

function emptySeamExtractList(): VorSeamExtractList {
  return attachSeamExtractMeta([], 0);
}

export function readVorSeamExtractMeta(seams: readonly VorSeamRecord[]): VorSeamExtractMeta {
  const rec = seams as VorSeamExtractList;
  const seamsKept = typeof rec.seamsKept === 'number' ? rec.seamsKept : seams.length;
  const seamsSeen = typeof rec.seamsSeen === 'number' ? rec.seamsSeen : seamsKept;
  return {
    seamsTruncated: rec.seamsTruncated === true || seamsSeen > seamsKept,
    seamsKept,
    seamsSeen,
  };
}

export function reattachVorSeamExtractMeta(
  seams: readonly VorSeamRecord[],
  meta?: Partial<VorSeamExtractMeta> | null,
): VorSeamExtractList {
  const kept = Array.isArray(seams) ? seams.slice() : [];
  const seamsKept = kept.length;
  const seamsSeen =
    typeof meta?.seamsSeen === 'number'
      ? meta.seamsSeen
      : meta?.seamsTruncated === true
        ? seamsKept + 1
        : seamsKept;
  return attachSeamExtractMeta(kept, seamsSeen);
}

const ALLOWED_ENV_TEMPLATE_BASES = new Set([
  '.env.example',
  '.env.sample',
  '.env.template',
]);

const SECRET_EXTENSIONS = new Set([
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.jks',
  '.keystore',
]);

const SECRET_PATH_SEGMENTS = new Set([
  'secrets',
  'credentials',
]);

const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '0.0.0.0',
  'example.com',
  'example.org',
  'example.net',
]);

const RESERVED_HOST_SUFFIXES = [
  '.example',
  '.example.com',
  '.example.org',
  '.example.net',
  '.invalid',
  '.test',
  '.localhost',
  '.local',
];

const TEST_SEAM_PATH_RE = /(?:^|\/)(?:__tests__\/.*|selftests\/.*\.c|[^/]+\.(?:test|spec)\.[^/]+|[^/]+[-_]test\.[^/]+|test_[^/]+\.[^/]+|[^/]*kunit[^/]*\.c)$/i;

function isReservedOrLocalHost(hostLower: string): boolean {
  if (!hostLower || LOCAL_HOSTS.has(hostLower)) return true;
  for (let i = 0; i < RESERVED_HOST_SUFFIXES.length; i += 1) {
    if (hostLower.endsWith(RESERVED_HOST_SUFFIXES[i])) return true;
  }
  return false;
}

function isTestSeamCard(card: CoreCardRecord): boolean {
  if (Array.isArray(card.tags) && (card.tags.includes('test-file') || card.tags.includes('test'))) {
    return true;
  }
  const fp = typeof card.fields?.file_path === 'string' ? card.fields.file_path.replace(/\\/g, '/') : '';
  return fp.length > 0 && TEST_SEAM_PATH_RE.test(fp);
}

const SQL_STOP_WORDS = new Set([
  'select',
  'where',
  'set',
  'values',
  'null',
  'true',
  'false',
  'the',
  'a',
  'an',
  'this',
  'that',
  'and',
  'or',
  'not',
  'as',
  'on',
  'in',
  'is',
  'of',
  'to',
  'for',
  'with',
  'by',
  'from',
  'into',
  'update',
  'join',
  'table',
  'exists',
  'if',
  'inner',
  'left',
  'right',
  'outer',
  'cross',
  'natural',
  'lateral',
  'only',
  'each',
  'all',
  'any',
  'some',
  'new',
  'old',
  'dual',
  'json',
  'unnest',
  'values',
  'xml',
]);

const ENV_KEY_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

export function toAsciiLower(input: string): string {
  let out = '';
  let changed = false;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      if (!changed) {
        out = input.slice(0, i);
        changed = true;
      }
      out += String.fromCharCode(code + 32);
    } else if (changed) {
      out += input[i];
    }
  }
  return changed ? out : input;
}

export function toAsciiUpper(input: string): string {
  let out = '';
  let changed = false;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 97 && code <= 122) {
      if (!changed) {
        out = input.slice(0, i);
        changed = true;
      }
      out += String.fromCharCode(code - 32);
    } else if (changed) {
      out += input[i];
    }
  }
  return changed ? out : input;
}

function normalizePosix(relPath: string): string {
  return String(relPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

function posixBasename(posixPath: string): string {
  const idx = posixPath.lastIndexOf('/');
  return idx === -1 ? posixPath : posixPath.slice(idx + 1);
}

function posixExtLower(baseLower: string): string {
  const idx = baseLower.lastIndexOf('.');
  return idx <= 0 ? '' : baseLower.slice(idx);
}

/**
 * Hard security guard: returns true for any secret/credential/private-key file
 * that Vor MUST skip without opening or reading.
 * Explicitly allows `.env.example`, `.env.sample`, and `.env.template` for key-names-only scanning.
 */
export function isSecretConfigFile(relPath: string): boolean {
  const norm = normalizePosix(relPath);
  const normLower = toAsciiLower(norm);
  const baseLower = posixBasename(normLower);

  // Check path segments for sensitive directories first.
  let pos = 0;
  while (pos < normLower.length) {
    const slash = normLower.indexOf('/', pos);
    if (slash === -1) break;
    const seg = normLower.slice(pos, slash);
    if (SECRET_PATH_SEGMENTS.has(seg)) return true;
    pos = slash + 1;
  }

  if (ALLOWED_ENV_TEMPLATE_BASES.has(baseLower)) {
    return false;
  }

  if (baseLower === '.env' || baseLower.startsWith('.env.')) {
    return true;
  }
  const ext = posixExtLower(baseLower);
  if (SECRET_EXTENSIONS.has(ext)) {
    return true;
  }
  if (
    baseLower.startsWith('credentials') ||
    baseLower.startsWith('secrets') ||
    baseLower.includes('.credentials.') ||
    baseLower.includes('.secrets.') ||
    baseLower.startsWith('id_rsa') ||
    baseLower.startsWith('id_ed25519')
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true only for safe non-secret config files eligible for names-only seam extraction.
 */
export function isAllowedConfigFile(relPath: string): boolean {
  if (isSecretConfigFile(relPath)) return false;
  const baseLower = toAsciiLower(posixBasename(normalizePosix(relPath)));
  if (ALLOWED_ENV_TEMPLATE_BASES.has(baseLower)) return true;
  if (baseLower === 'dockerfile' || baseLower.startsWith('dockerfile.')) return true;
  if (
    baseLower.startsWith('docker-compose') &&
    (baseLower.endsWith('.yml') || baseLower.endsWith('.yaml'))
  ) {
    return true;
  }
  if (baseLower.endsWith('.yml') || baseLower.endsWith('.yaml') || baseLower.endsWith('.toml')) {
    return true;
  }
  if (
    baseLower === 'kconfig' ||
    baseLower.startsWith('kconfig.') ||
    baseLower === 'makefile' ||
    baseLower.startsWith('makefile.') ||
    baseLower === 'kbuild'
  ) {
    return true;
  }
  return false;
}

function isDigitsOnly(seg: string): boolean {
  if (seg.length === 0) return false;
  for (let i = 0; i < seg.length; i += 1) {
    const c = seg.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isDynamicSegment(seg: string, prevSeg: string): boolean {
  if (seg.length === 0) return false;
  if (seg === '{*}') return true;
  if (seg.charCodeAt(0) === 58 && seg.length > 1) return true; // :id
  if (seg.startsWith('{') && seg.endsWith('}')) return true; // {id}
  if (seg.startsWith('<') && seg.endsWith('>')) return true; // <id> or <int:id>
  if (seg.includes('${') && seg.includes('}')) return true; // ${id}
  if (seg === '%s' || seg === '%d' || seg === '%v') return true;
  if (isDigitsOnly(seg) && prevSeg.length > 0 && prevSeg !== '{*}') return true; // /users/42
  return false;
}

function stripHostPort(hostLower: string): string {
  // Preserve IPv6 literal in brackets as-is
  if (hostLower.startsWith('[')) {
    const end = hostLower.indexOf(']');
    return end === -1 ? hostLower : hostLower.slice(0, end + 1);
  }
  const colon = hostLower.indexOf(':');
  return colon === -1 ? hostLower : hostLower.slice(0, colon);
}

/**
 * Normalizes a URL or route path literal into a canonical route path suitable
 * for cross-service matching without retaining query strings or host secrets.
 */
export function normalizeSeamRoutePath(rawUrlOrPath: string): {
  normPath: string;
  externalHost?: string;
  dynamicHost: boolean;
} {
  let s = String(rawUrlOrPath ?? '').trim();
  // Strip optional Python f-string prefix and outer quotes
  if (s.length >= 2 && (s[0] === 'f' || s[0] === 'F') && (s[1] === '"' || s[1] === "'")) {
    s = s.slice(2, s.endsWith(s[1]) ? -1 : undefined);
  } else if (
    s.length >= 2 &&
    (s[0] === '"' || s[0] === "'" || s[0] === '`') &&
    s[s.length - 1] === s[0]
  ) {
    s = s.slice(1, -1);
  }
  s = s.trim();

  let dynamicHost = false;
  let externalHost: string | undefined;

  // Detect dynamic host prefix: ${BASE_URL}/api/... or {base_url}/api/... or BASE_URL + "/api/..."
  if (s.startsWith('${') || s.startsWith('{')) {
    const firstSlash = s.indexOf('/');
    if (firstSlash !== -1) {
      dynamicHost = true;
      s = s.slice(firstSlash);
    } else {
      return { normPath: '/', dynamicHost: true };
    }
  } else if (s.startsWith('http://') || s.startsWith('https://')) {
    const afterScheme = s.indexOf('://') + 3;
    const slashIdx = s.indexOf('/', afterScheme);
    const queryIdx = s.indexOf('?', afterScheme);
    const hashIdx = s.indexOf('#', afterScheme);
    let authorityEnd = s.length;
    if (slashIdx !== -1 && slashIdx < authorityEnd) authorityEnd = slashIdx;
    if (queryIdx !== -1 && queryIdx < authorityEnd) authorityEnd = queryIdx;
    if (hashIdx !== -1 && hashIdx < authorityEnd) authorityEnd = hashIdx;
    const rawHost = s.slice(afterScheme, authorityEnd);
    if (rawHost.includes('{') || rawHost.includes('$') || rawHost.includes('%')) {
      dynamicHost = true;
    } else {
      const hostOnly = stripHostPort(toAsciiLower(rawHost));
      if (hostOnly && hostOnly.includes('.') && !isReservedOrLocalHost(hostOnly)) {
        externalHost = hostOnly;
      }
    }
    s = slashIdx === -1 ? '/' : s.slice(slashIdx);
  }

  // Strip query and fragment
  const qIdx = s.indexOf('?');
  if (qIdx !== -1) s = s.slice(0, qIdx);
  const hIdx = s.indexOf('#');
  if (hIdx !== -1) s = s.slice(0, hIdx);

  // Strip trailing concatenation artifacts or whitespace
  s = s.trim();
  if (!s) return { normPath: '/', ...(externalHost ? { externalHost } : {}), dynamicHost };
  if (!s.startsWith('/')) s = `/${s}`;

  // Collapse duplicate slashes and normalize dynamic segments
  const normSegs: string[] = [];
  let pos = 0;
  let prevSeg = '';
  while (pos < s.length) {
    while (pos < s.length && s.charCodeAt(pos) === 47) pos += 1;
    if (pos >= s.length) break;
    const nextSlash = s.indexOf('/', pos);
    const segEnd = nextSlash === -1 ? s.length : nextSlash;
    const rawSeg = s.slice(pos, segEnd);
    const seg = isDynamicSegment(rawSeg, prevSeg) ? '{*}' : rawSeg;
    normSegs.push(seg);
    prevSeg = seg;
    if (nextSlash === -1) break;
    pos = nextSlash + 1;
  }

  const normPath = normSegs.length === 0 ? '/' : `/${normSegs.join('/')}`;
  return {
    normPath,
    ...(externalHost ? { externalHost } : {}),
    dynamicHost,
  };
}

function peekNextDefName(source: string, afterLineEnd: number): string | undefined {
  let pos = afterLineEnd;
  const len = source.length;
  for (let steps = 0; steps < 6 && pos < len; steps += 1) {
    const nl = source.indexOf('\n', pos);
    const end = nl === -1 ? len : nl;
    const rawEnd = end > pos && source.charCodeAt(end - 1) === 13 ? end - 1 : end;
    const trimmed = source.slice(pos, rawEnd).trim();
    if (trimmed.length > 0 && !trimmed.startsWith('@') && !trimmed.startsWith('#')) {
      const m = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(trimmed);
      return m ? m[1] : undefined;
    }
    if (nl === -1) break;
    pos = nl + 1;
  }
  return undefined;
}

function peekFetchMethod(source: string, lineStart: number, afterLineEnd: number): string {
  const sameLineEnd = afterLineEnd > lineStart ? afterLineEnd : lineStart;
  const firstWindow = source.slice(lineStart, Math.min(source.length, sameLineEnd + 200));
  const m = /\bmethod\s*:\s*['"](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)['"]/i.exec(firstWindow);
  if (m) return toAsciiUpper(m[1]);
  return 'ANY';
}

function isPureCommentLine(trimmed: string): boolean {
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('* ')) return true;
  if (trimmed.startsWith('#')) return true;
  return false;
}

function isLineInsideImport(trimmed: string): boolean {
  if (trimmed.startsWith('import ') || trimmed.startsWith('import\t')) return true;
  if (trimmed.startsWith('export ') && trimmed.includes(' from ')) return true;
  if (/^from\s+[A-Za-z_.][A-Za-z0-9_.]*\s+import\b/.test(trimmed)) return true;
  return false;
}

// Precompiled single-line regexes (no quotes inside char classes that confuse purity scanners; this file is outside core anyway)
const JS_ROUTE_RE = /\b(?:app|router|server|fastify)\.(get|post|put|patch|delete|options|head|all)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
const PY_ROUTE_RE = /^@(?:app|router|bp|blueprint)\.(get|post|put|patch|delete|route)\s*\(\s*['"]([^'"]+)['"](.*)$/;
const PY_ROUTE_METHODS_RE = /methods\s*=\s*\[([^\]]+)\]/;
const GO_HANDLE_FUNC_RE = /\b(?:http|mux)\.HandleFunc\s*\(\s*"([^"]+)"/;
const GO_ROUTER_METHOD_RE = /\b[A-Za-z_][A-Za-z0-9_]*\.(Get|Post|Put|Patch|Delete|GET|POST|PUT|PATCH|DELETE)\s*\(\s*"([^"]+)"/g;

const PY_DISCORD_CMD_RE = /^@(?:bot|client|tree|app_commands)\.(?:command|hybrid_command)\s*(?:\(([^)]*)\))?/;
const DISCORD_NAME_ARG_RE = /\bname\s*=\s*['"]([A-Za-z0-9_-]{1,32})['"]/;
const JS_SLASH_CMD_RE = /SlashCommandBuilder\s*\(\s*\)\s*\.setName\s*\(\s*['"]([A-Za-z0-9_-]{1,32})['"]\s*\)/g;
const JS_SET_NAME_RE = /\.setName\s*\(\s*['"]([a-z0-9_-]{1,32})['"]\s*\)/;

const PY_CELERY_TASK_RE = /^@(?:celery|app)\.task\s*(?:\(([^)]*)\))?/;
const QUEUE_ARG_RE = /\bqueue\s*=\s*['"]([^'"]+)['"]/;
const QUEUE_CONSUME_RE = /\.(?:subscribe|psubscribe|blpop|brpop|consume)\s*\(\s*['"]([^'"]+)['"]/g;
const BULL_WORKER_RE = /\bnew\s+Worker\s*\(\s*['"]([^'"]+)['"]/g;

const PY_CRON_RE = /^@(?:tasks\.loop|scheduler\.scheduled_job)\s*\(([^)]*)\)/;
const JS_CRON_RE = /\bcron\.schedule\s*\(\s*['"]([^'"]+)['"]/g;
const JS_CRONJOB_RE = /\bnew\s+CronJob\s*\(\s*['"]([^'"]+)['"]/g;

const JS_FETCH_RE = /\bfetch\s*\(\s*(f?['"`][^'"`]+['"`])/g;
const JS_FETCH_CONCAT_RE = /\bfetch\s*\(\s*[A-Za-z_$][A-Za-z0-9_$.]*\s*\+\s*(['"`][^'"`]+['"`])/g;
const JS_AXIOS_METHOD_RE = /\baxios\.(get|post|put|patch|delete)\s*\(\s*(['"`][^'"`]+['"`])/gi;
const PY_HTTP_CALL_RE = /\b(?:requests|httpx|aiohttp|session|client)\.(get|post|put|patch|delete)\s*\(\s*(f?['"][^'"]+['"])/gi;
const PY_HTTP_CONCAT_RE = /\b(?:requests|httpx|aiohttp|session|client)\.(get|post|put|patch|delete)\s*\(\s*[A-Za-z_][A-Za-z0-9_.]*\s*\+\s*(['"][^'"]+['"])/gi;
const GO_HTTP_SHORT_RE = /\bhttp\.(Get|Post)\s*\(\s*"([^"]+)"/g;
const GO_HTTP_NEWREQ_RE = /\bhttp\.NewRequest(?:WithContext)?\s*\(\s*(?:[^,"]+,\s*)?(?:"(GET|POST|PUT|PATCH|DELETE)"|http\.Method(Get|Post|Put|Patch|Delete))\s*,\s*"([^"]+)"/g;

const QUEUE_PUBLISH_RE = /\.(?:publish|rpush|lpush|xadd|enqueue)\s*\(\s*['"]([^'"]+)['"]/g;
const QUEUE_ADD_RE = /\bqueue\.add\s*\(\s*['"]([^'"]+)['"]/g;
const CELERY_DISPATCH_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\.(?:delay|apply_async)\s*\(([^)]*)\)/g;

const SQL_TABLE_UPPER_RE = /\b(?:FROM|INTO|UPDATE|JOIN|CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?)\s+[`"\[]?([A-Za-z_][A-Za-z0-9_]*)[`"\]]?/g;
const ORM_TABLENAME_RE = /__tablename__\s*=\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/;
const ORM_TABLE_FN_RE = /(?:\bTable|\.table)\s*\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g;

const JS_ENV_DOT_RE = /\b(?:process\.env|import\.meta\.env)\.([A-Z][A-Z0-9_]{1,63})\b/g;
const JS_ENV_IDX_RE = /\bprocess\.env\s*\[\s*['"]([A-Z][A-Z0-9_]{1,63})['"]\s*\]/g;
const PY_ENV_RE = /\bos\.(?:getenv|environ\.get)\s*\(\s*['"]([A-Z][A-Z0-9_]{1,63})['"]/g;
const PY_ENV_BRACKET_RE = /\bos\.environ\s*\[\s*['"]([A-Z][A-Z0-9_]{1,63})['"]\s*\]/g;
const GO_ENV_RE = /\bos\.(?:Getenv|LookupEnv)\s*\(\s*"([A-Z][A-Z0-9_]{1,63})"/g;

const BUCKET_KV_RE = /\b(?:Bucket|bucket|bucket_name)\s*[:=]\s*['"]([a-z0-9][a-z0-9.-]{2,62})['"]/g;
const S3_URI_RE = /s3:\/\/([a-z0-9][a-z0-9.-]{2,62})/g;
const HTTPS_URL_RE = /https:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

function normalizeQueueTopic(raw: string): string {
  return toAsciiLower(raw.trim());
}

function normalizeTableName(raw: string): string {
  return toAsciiLower(raw.trim());
}

function compareSeamRecords(a: VorSeamRecord, b: VorSeamRecord): number {
  if (a.line !== b.line) return a.line - b.line;
  const kc = compareCodeUnit(a.kind, b.kind);
  if (kc !== 0) return kc;
  return compareCodeUnit(a.key, b.key);
}

/**
 * Single-pass (`indexOf('\n')`) extractor for all 9 cross-service seam channels
 * across TypeScript/JavaScript, Python, and Go source files.
 * Never extracts secret values or env defaults.
 */
export function extractSeamsFromSource(
  relPath: string,
  source: string,
  scope?: string,
  options?: { readonly onOverflowSeam?: (rec: VorSeamRecord) => void },
): VorSeamExtractList {
  const normFile = normalizePosix(relPath);
  if (!source || isSecretConfigFile(normFile)) return emptySeamExtractList();

  const onOverflowSeam = options?.onOverflowSeam;
  const seams: VorSeamRecord[] = [];
  const seenKeys = new Set<string>();
  let seamsSeen = 0;
  let cappedKept = 0;
  const addSeam = (rec: VorSeamRecord): void => {
    const dedup = `${rec.kind}|${rec.key}|${rec.line}`;
    if (seenKeys.has(dedup)) return;
    seenKeys.add(dedup);
    seamsSeen += 1;
    if (!isExportTypeSeam(rec.kind)) {
      if (cappedKept >= MAX_SEAMS_PER_FILE) {
        onOverflowSeam?.(rec);
        return;
      }
      cappedKept += 1;
    }
    seams.push(rec);
  };

  const emitRoute = (
    kind: 'exposes_route' | 'calls_route',
    methodRaw: string,
    rawTarget: string,
    line: number,
    forcedDynamicHost = false,
  ): void => {
    const method = methodRaw === 'ALL' ? 'ANY' : toAsciiUpper(methodRaw || 'ANY');
    const norm = normalizeSeamRoutePath(rawTarget);
    const dynamicHost = forcedDynamicHost || norm.dynamicHost;
    const tier: SeamConfidenceTier = dynamicHost ? 'dynamic_host_suspect' : 'static_match';
    const key = `route:${method}:${norm.normPath}`;
    addSeam({
      kind,
      key,
      direction: kind === 'exposes_route' ? 'in' : 'out',
      method,
      rawTarget: norm.normPath,
      file: normFile,
      line,
      span: `${normFile}:${line}`,
      ...(scope ? { scope } : {}),
      confidenceTier: tier,
    });
    if (kind === 'exposes_route' && toAsciiLower(norm.normPath).includes('/webhook')) {
      addSeam({
        kind: 'exposes_webhook',
        key: `webhook:${norm.normPath}`,
        direction: 'in',
        method,
        rawTarget: norm.normPath,
        file: normFile,
        line,
        span: `${normFile}:${line}`,
        ...(scope ? { scope } : {}),
        confidenceTier: 'static_match',
      });
    }
    if (kind === 'calls_route' && norm.externalHost) {
      addSeam({
        kind: 'calls_external',
        key: `ext:${norm.externalHost}`,
        direction: 'out',
        rawTarget: norm.externalHost,
        file: normFile,
        line,
        span: `${normFile}:${line}`,
        ...(scope ? { scope } : {}),
        confidenceTier: 'static_match',
      });
    }
  };

  const isPy = normFile.endsWith('.py');
  const isGo = normFile.endsWith('.go');
  const isC = normFile.endsWith('.c') || normFile.endsWith('.h');
  const len = source.length;
  let pos = 0;
  let lineNo = 0;
  let sawSlashCmdBuilder = false;
  let inCBlockComment = false;

  if (isC) {
    const C_EXPORT_RE = /\bEXPORT_SYMBOL(?:_GPL|_NS|_NS_GPL)?\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/g;
    const C_SYM_GET_RE = /\b(?:__symbol_get|symbol_get|symbol_request)\s*\(\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?\s*\)/g;
    const C_SYSCALL_SEAM_RE = /\b(?:COMPAT_)?SYSCALL_DEFINE[0-6]\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/g;
    const C_IOCTL_DEF_RE = /^#\s*define\s+([A-Z_][A-Z0-9_]*)\s+_IO[WR]{0,2}\s*\(/;
    const C_IOCTL_SLOT_RE = /\.(?:unlocked_ioctl|compat_ioctl)\s*=\s*&?([A-Za-z_][A-Za-z0-9_]*)\b/g;
    const C_SYSFS_ATTR_RE = /\b(?:DEVICE|CLASS|BUS|DRIVER|KOBJ)_ATTR(?:_RO|_WO|_RW|_ADMIN_RO|_ADMIN_RW)?\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\b/g;
    const C_PROCFS_RE = /\bproc_create(?:_data|_single|_seq|_net|_net_single)?\s*\(\s*\x22([^\x22]+)\x22/g;
    const C_NETLINK_RE = /\b(?:genl_register_family|netlink_kernel_create)\s*\(\s*&?([A-Za-z_][A-Za-z0-9_]*)\b/g;
    const C_OPS_REG_RE = /\bstruct\s+([A-Za-z_][A-Za-z0-9_]*(?:_ops|_operations|_class|_driver|_bus_type))\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/g;
    const C_CONFIG_REF_RE = /\bCONFIG_([A-Z][A-Z0-9_]{1,63})\b/g;
    const seenKconfig = new Set<string>();

    const stripCLineComments = (rawLine: string): string => {
      let out = '';
      let quote = 0;
      for (let i = 0; i < rawLine.length; i += 1) {
        const c = rawLine.charCodeAt(i);
        const next = i + 1 < rawLine.length ? rawLine.charCodeAt(i + 1) : 0;
        if (inCBlockComment) {
          if (c === 42 && next === 47) {
            inCBlockComment = false;
            out += ' ';
            i += 1;
          }
          continue;
        }
        if (quote !== 0) {
          out += rawLine[i];
          if (c === 92 && i + 1 < rawLine.length) {
            out += rawLine[i + 1];
            i += 1;
            continue;
          }
          if (c === quote) quote = 0;
          continue;
        }
        if (c === 47 && next === 47) break;
        if (c === 47 && next === 42) {
          inCBlockComment = true;
          out += ' ';
          i += 1;
          continue;
        }
        if (c === 34 || c === 39) quote = c;
        out += rawLine[i];
      }
      return out;
    };

    while (pos < len) {
      const nl = source.indexOf('\n', pos);
      const lineEnd = nl === -1 ? len : nl;
      const rawEnd = lineEnd > pos && source.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
      lineNo += 1;
      const rawLine = source.slice(pos, rawEnd);
      const afterLineEnd = nl === -1 ? len : nl + 1;
      pos = afterLineEnd;

      const cleaned = stripCLineComments(rawLine);
      const trimmedC = cleaned.trim();
      if (!trimmedC) {
        if (nl === -1) break;
        continue;
      }

      let m: RegExpExecArray | null;
      if (!trimmedC.startsWith('#')) {
        C_EXPORT_RE.lastIndex = 0;
        while ((m = C_EXPORT_RE.exec(cleaned)) !== null) {
          if (m[1].length < 2) continue;
          addSeam({
            kind: 'exports_symbol',
            key: `ksym:${m[1]}`,
            direction: 'in',
            rawTarget: m[1],
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }

      C_SYM_GET_RE.lastIndex = 0;
      while ((m = C_SYM_GET_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'consumes_symbol',
          key: `ksym:${m[1]}`,
          direction: 'out',
          rawTarget: m[1],
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_SYSCALL_SEAM_RE.lastIndex = 0;
      while ((m = C_SYSCALL_SEAM_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'exposes_syscall',
          key: `syscall:${m[1]}`,
          direction: 'in',
          rawTarget: m[1],
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      const ioctlDef = C_IOCTL_DEF_RE.exec(trimmedC);
      if (ioctlDef) {
        addSeam({
          kind: 'exposes_uapi',
          key: `uapi:ioctl:${ioctlDef[1]}`,
          direction: 'in',
          rawTarget: `ioctl:${ioctlDef[1]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_IOCTL_SLOT_RE.lastIndex = 0;
      while ((m = C_IOCTL_SLOT_RE.exec(cleaned)) !== null) {
        if (m[1] === 'NULL') continue;
        addSeam({
          kind: 'exposes_uapi',
          key: `uapi:ioctl:${m[1]}`,
          direction: 'in',
          rawTarget: `ioctl:${m[1]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_SYSFS_ATTR_RE.lastIndex = 0;
      while ((m = C_SYSFS_ATTR_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'exposes_uapi',
          key: `uapi:sysfs:${m[1]}`,
          direction: 'in',
          rawTarget: `sysfs:${m[1]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_PROCFS_RE.lastIndex = 0;
      while ((m = C_PROCFS_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'exposes_uapi',
          key: `uapi:procfs:${m[1]}`,
          direction: 'in',
          rawTarget: `procfs:${m[1]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_NETLINK_RE.lastIndex = 0;
      while ((m = C_NETLINK_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'exposes_uapi',
          key: `uapi:netlink:${m[1]}`,
          direction: 'in',
          rawTarget: `netlink:${m[1]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_OPS_REG_RE.lastIndex = 0;
      while ((m = C_OPS_REG_RE.exec(cleaned)) !== null) {
        addSeam({
          kind: 'registers_ops',
          key: `ops:${m[1]}:${m[2]}`,
          direction: 'in',
          rawTarget: `${m[1]}:${m[2]}`,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      C_CONFIG_REF_RE.lastIndex = 0;
      while ((m = C_CONFIG_REF_RE.exec(cleaned)) !== null) {
        const cfgName = `CONFIG_${m[1]}`;
        const cfgKey = `kconfig:${cfgName}`;
        if (seenKconfig.has(cfgKey)) continue;
        seenKconfig.add(cfgKey);
        addSeam({
          kind: 'references_kconfig',
          key: cfgKey,
          direction: 'shared',
          rawTarget: cfgName,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }

      if (nl === -1) break;
    }

    seams.sort(compareSeamRecords);
    return attachSeamExtractMeta(seams, seamsSeen);
  }

  while (pos < len) {
    const nl = source.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && source.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    lineNo += 1;
    const line = source.slice(pos, rawEnd);
    const trimmed = line.trim();
    const afterLineEnd = nl === -1 ? len : nl + 1;

    if (trimmed.length === 0 || isPureCommentLine(trimmed)) {
      pos = afterLineEnd;
      continue;
    }

    // Channel 1: HTTP routes (server/producer)
    if (isPy) {
      const pm = PY_ROUTE_RE.exec(trimmed);
      if (pm) {
        const verb = toAsciiLower(pm[1]);
        const routePath = pm[2];
        if (verb === 'route') {
          const mm = PY_ROUTE_METHODS_RE.exec(pm[3] ?? '');
          if (mm) {
            const methRe = /['"](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)['"]/gi;
            let matchedAny = false;
            let rm: RegExpExecArray | null;
            while ((rm = methRe.exec(mm[1])) !== null) {
              matchedAny = true;
              emitRoute('exposes_route', rm[1], routePath, lineNo);
            }
            if (!matchedAny) emitRoute('exposes_route', 'GET', routePath, lineNo);
          } else {
            emitRoute('exposes_route', 'GET', routePath, lineNo);
          }
        } else {
          emitRoute('exposes_route', verb, routePath, lineNo);
        }
      }
    } else if (isGo) {
      const ghm = GO_HANDLE_FUNC_RE.exec(line);
      if (ghm) {
        emitRoute('exposes_route', 'ANY', ghm[1], lineNo);
      }
      GO_ROUTER_METHOD_RE.lastIndex = 0;
      let grm: RegExpExecArray | null;
      while ((grm = GO_ROUTER_METHOD_RE.exec(line)) !== null) {
        emitRoute('exposes_route', grm[1], grm[2], lineNo);
      }
    } else {
      JS_ROUTE_RE.lastIndex = 0;
      let jm: RegExpExecArray | null;
      while ((jm = JS_ROUTE_RE.exec(line)) !== null) {
        emitRoute('exposes_route', jm[1], jm[2], lineNo);
      }
    }

    // Channel 2: Discord commands
    if (isPy) {
      const dm = PY_DISCORD_CMD_RE.exec(trimmed);
      if (dm) {
        const nameArg = dm[1] ? DISCORD_NAME_ARG_RE.exec(dm[1]) : null;
        const cmdName = nameArg ? nameArg[1] : peekNextDefName(source, afterLineEnd);
        if (cmdName) {
          const normCmd = toAsciiLower(cmdName);
          addSeam({
            kind: 'exposes_command',
            key: `cmd:${normCmd}`,
            direction: 'in',
            rawTarget: normCmd,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    } else if (!isGo) {
      JS_SLASH_CMD_RE.lastIndex = 0;
      let jcm: RegExpExecArray | null;
      let foundDirect = false;
      while ((jcm = JS_SLASH_CMD_RE.exec(line)) !== null) {
        foundDirect = true;
        const normCmd = toAsciiLower(jcm[1]);
        addSeam({
          kind: 'exposes_command',
          key: `cmd:${normCmd}`,
          direction: 'in',
          rawTarget: normCmd,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
      if (!foundDirect && line.includes('SlashCommandBuilder')) {
        sawSlashCmdBuilder = true;
      } else if (sawSlashCmdBuilder) {
        const snm = JS_SET_NAME_RE.exec(line);
        if (snm) {
          const normCmd = toAsciiLower(snm[1]);
          addSeam({
            kind: 'exposes_command',
            key: `cmd:${normCmd}`,
            direction: 'in',
            rawTarget: normCmd,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
          sawSlashCmdBuilder = false;
        } else if (trimmed.endsWith(';')) {
          sawSlashCmdBuilder = false;
        }
      }
    }

    // Channel 3: Queue consumers
    if (isPy) {
      const ctm = PY_CELERY_TASK_RE.exec(trimmed);
      if (ctm) {
        const args = ctm[1] ?? '';
        const qm = QUEUE_ARG_RE.exec(args);
        const nm = DISCORD_NAME_ARG_RE.exec(args);
        const topic = qm ? qm[1] : (nm ? nm[1] : peekNextDefName(source, afterLineEnd));
        if (topic) {
          const normTopic = normalizeQueueTopic(topic);
          addSeam({
            kind: 'consumes_queue',
            key: `queue:${normTopic}`,
            direction: 'in',
            rawTarget: normTopic,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    }
    QUEUE_CONSUME_RE.lastIndex = 0;
    let qcm: RegExpExecArray | null;
    while ((qcm = QUEUE_CONSUME_RE.exec(line)) !== null) {
      const normTopic = normalizeQueueTopic(qcm[1]);
      if (normTopic) {
        addSeam({
          kind: 'consumes_queue',
          key: `queue:${normTopic}`,
          direction: 'in',
          rawTarget: normTopic,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    }
    if (!isPy && !isGo) {
      BULL_WORKER_RE.lastIndex = 0;
      let bwm: RegExpExecArray | null;
      while ((bwm = BULL_WORKER_RE.exec(line)) !== null) {
        const normTopic = normalizeQueueTopic(bwm[1]);
        if (normTopic) {
          addSeam({
            kind: 'consumes_queue',
            key: `queue:${normTopic}`,
            direction: 'in',
            rawTarget: normTopic,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    }

    // Channel 4: Scheduled jobs / Crons
    if (isPy) {
      const crm = PY_CRON_RE.exec(trimmed);
      if (crm) {
        const spec = crm[1].trim() || 'scheduled';
        addSeam({
          kind: 'schedules_job',
          key: `cron:${spec}`,
          direction: 'in',
          rawTarget: spec,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    } else if (!isGo) {
      JS_CRON_RE.lastIndex = 0;
      let jcr: RegExpExecArray | null;
      while ((jcr = JS_CRON_RE.exec(line)) !== null) {
        const spec = jcr[1].trim();
        if (spec) {
          addSeam({
            kind: 'schedules_job',
            key: `cron:${spec}`,
            direction: 'in',
            rawTarget: spec,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
      JS_CRONJOB_RE.lastIndex = 0;
      let jcj: RegExpExecArray | null;
      while ((jcj = JS_CRONJOB_RE.exec(line)) !== null) {
        const spec = jcj[1].trim();
        if (spec) {
          addSeam({
            kind: 'schedules_job',
            key: `cron:${spec}`,
            direction: 'in',
            rawTarget: spec,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    }

    // Channel 5: HTTP calls (client/consumer)
    if (isPy) {
      PY_HTTP_CALL_RE.lastIndex = 0;
      let phm: RegExpExecArray | null;
      while ((phm = PY_HTTP_CALL_RE.exec(line)) !== null) {
        emitRoute('calls_route', phm[1], phm[2], lineNo);
      }
      PY_HTTP_CONCAT_RE.lastIndex = 0;
      let phcm: RegExpExecArray | null;
      while ((phcm = PY_HTTP_CONCAT_RE.exec(line)) !== null) {
        emitRoute('calls_route', phcm[1], phcm[2], lineNo, true);
      }
    } else if (isGo) {
      GO_HTTP_SHORT_RE.lastIndex = 0;
      let ghs: RegExpExecArray | null;
      while ((ghs = GO_HTTP_SHORT_RE.exec(line)) !== null) {
        emitRoute('calls_route', ghs[1], ghs[2], lineNo);
      }
      GO_HTTP_NEWREQ_RE.lastIndex = 0;
      let gnr: RegExpExecArray | null;
      while ((gnr = GO_HTTP_NEWREQ_RE.exec(line)) !== null) {
        const meth = gnr[1] || gnr[2] || 'ANY';
        emitRoute('calls_route', meth, gnr[3], lineNo);
      }
    } else {
      JS_FETCH_RE.lastIndex = 0;
      let jfm: RegExpExecArray | null;
      while ((jfm = JS_FETCH_RE.exec(line)) !== null) {
        const meth = peekFetchMethod(source, pos, lineEnd);
        emitRoute('calls_route', meth, jfm[1], lineNo);
      }
      JS_FETCH_CONCAT_RE.lastIndex = 0;
      let jfcm: RegExpExecArray | null;
      while ((jfcm = JS_FETCH_CONCAT_RE.exec(line)) !== null) {
        const meth = peekFetchMethod(source, pos, lineEnd);
        emitRoute('calls_route', meth, jfcm[1], lineNo, true);
      }
      JS_AXIOS_METHOD_RE.lastIndex = 0;
      let jam: RegExpExecArray | null;
      while ((jam = JS_AXIOS_METHOD_RE.exec(line)) !== null) {
        emitRoute('calls_route', jam[1], jam[2], lineNo);
      }
    }

    // Channel 6: Queue publishes
    QUEUE_PUBLISH_RE.lastIndex = 0;
    let qpm: RegExpExecArray | null;
    while ((qpm = QUEUE_PUBLISH_RE.exec(line)) !== null) {
      const normTopic = normalizeQueueTopic(qpm[1]);
      if (normTopic) {
        addSeam({
          kind: 'publishes_queue',
          key: `queue:${normTopic}`,
          direction: 'out',
          rawTarget: normTopic,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    }
    QUEUE_ADD_RE.lastIndex = 0;
    let qam: RegExpExecArray | null;
    while ((qam = QUEUE_ADD_RE.exec(line)) !== null) {
      const normTopic = normalizeQueueTopic(qam[1]);
      if (normTopic) {
        addSeam({
          kind: 'publishes_queue',
          key: `queue:${normTopic}`,
          direction: 'out',
          rawTarget: normTopic,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    }
    if (isPy) {
      CELERY_DISPATCH_RE.lastIndex = 0;
      let cdm: RegExpExecArray | null;
      while ((cdm = CELERY_DISPATCH_RE.exec(line)) !== null) {
        const qm = cdm[2] ? QUEUE_ARG_RE.exec(cdm[2]) : null;
        const normTopic = normalizeQueueTopic(qm ? qm[1] : cdm[1]);
        if (normTopic) {
          addSeam({
            kind: 'publishes_queue',
            key: `queue:${normTopic}`,
            direction: 'out',
            rawTarget: normTopic,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    }

    // Channel 7: DB tables (guard against import lines & stop words)
    if (!isLineInsideImport(trimmed)) {
      const ormTn = ORM_TABLENAME_RE.exec(line);
      if (ormTn) {
        const normTable = normalizeTableName(ormTn[1]);
        if (normTable && !SQL_STOP_WORDS.has(normTable)) {
          addSeam({
            kind: 'touches_table',
            key: `table:${normTable}`,
            direction: 'shared',
            rawTarget: normTable,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
      ORM_TABLE_FN_RE.lastIndex = 0;
      let otf: RegExpExecArray | null;
      while ((otf = ORM_TABLE_FN_RE.exec(line)) !== null) {
        const normTable = normalizeTableName(otf[1]);
        if (normTable && !SQL_STOP_WORDS.has(normTable)) {
          addSeam({
            kind: 'touches_table',
            key: `table:${normTable}`,
            direction: 'shared',
            rawTarget: normTable,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
      // Uppercase SQL clauses avoid matching English prose or lowercase `from`
      SQL_TABLE_UPPER_RE.lastIndex = 0;
      let sqm: RegExpExecArray | null;
      while ((sqm = SQL_TABLE_UPPER_RE.exec(line)) !== null) {
        const candidate = sqm[1];
        const normTable = normalizeTableName(candidate);
        if (normTable.length >= 2 && !SQL_STOP_WORDS.has(normTable)) {
          addSeam({
            kind: 'touches_table',
            key: `table:${normTable}`,
            direction: 'shared',
            rawTarget: normTable,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    }

    // Channel 8: Env / Config NAMES ONLY (never values/defaults)
    const emitEnv = (name: string): void => {
      if (!ENV_KEY_RE.test(name)) return;
      addSeam({
        kind: 'references_env',
        key: `env:${name}`,
        direction: 'shared',
        rawTarget: name,
        file: normFile,
        line: lineNo,
        span: `${normFile}:${lineNo}`,
        ...(scope ? { scope } : {}),
        confidenceTier: 'static_match',
      });
    };
    if (isPy) {
      PY_ENV_RE.lastIndex = 0;
      let pem: RegExpExecArray | null;
      while ((pem = PY_ENV_RE.exec(line)) !== null) emitEnv(pem[1]);
      PY_ENV_BRACKET_RE.lastIndex = 0;
      let pebm: RegExpExecArray | null;
      while ((pebm = PY_ENV_BRACKET_RE.exec(line)) !== null) emitEnv(pebm[1]);
    } else if (isGo) {
      GO_ENV_RE.lastIndex = 0;
      let gem: RegExpExecArray | null;
      while ((gem = GO_ENV_RE.exec(line)) !== null) emitEnv(gem[1]);
    } else {
      JS_ENV_DOT_RE.lastIndex = 0;
      let jem: RegExpExecArray | null;
      while ((jem = JS_ENV_DOT_RE.exec(line)) !== null) emitEnv(jem[1]);
      JS_ENV_IDX_RE.lastIndex = 0;
      let jeim: RegExpExecArray | null;
      while ((jeim = JS_ENV_IDX_RE.exec(line)) !== null) emitEnv(jeim[1]);
    }

    // Channel 9: Storage buckets & external HTTPS APIs
    BUCKET_KV_RE.lastIndex = 0;
    let bkm: RegExpExecArray | null;
    while ((bkm = BUCKET_KV_RE.exec(line)) !== null) {
      const bucket = toAsciiLower(bkm[1]);
      addSeam({
        kind: 'calls_external',
        key: `ext:bucket:${bucket}`,
        direction: 'out',
        rawTarget: `bucket:${bucket}`,
        file: normFile,
        line: lineNo,
        span: `${normFile}:${lineNo}`,
        ...(scope ? { scope } : {}),
        confidenceTier: 'static_match',
      });
    }
    S3_URI_RE.lastIndex = 0;
    let s3m: RegExpExecArray | null;
    while ((s3m = S3_URI_RE.exec(line)) !== null) {
      const bucket = toAsciiLower(s3m[1]);
      addSeam({
        kind: 'calls_external',
        key: `ext:bucket:${bucket}`,
        direction: 'out',
        rawTarget: `bucket:${bucket}`,
        file: normFile,
        line: lineNo,
        span: `${normFile}:${lineNo}`,
        ...(scope ? { scope } : {}),
        confidenceTier: 'static_match',
      });
    }
    HTTPS_URL_RE.lastIndex = 0;
    let hum: RegExpExecArray | null;
    while ((hum = HTTPS_URL_RE.exec(line)) !== null) {
      const host = stripHostPort(toAsciiLower(hum[1]));
      if (host && !isReservedOrLocalHost(host)) {
        addSeam({
          kind: 'calls_external',
          key: `ext:${host}`,
          direction: 'out',
          rawTarget: host,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    }

    if (nl === -1) break;
    pos = afterLineEnd;
  }

  seams.sort(compareSeamRecords);
  return attachSeamExtractMeta(seams, seamsSeen);
}

const ENV_TEMPLATE_LINE_RE = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]{1,63})\s*=/;
const DOCKERFILE_ENV_RE = /^\s*(?:ENV|ARG)\s+([A-Z][A-Z0-9_]{1,63})(?:\s|=|$)/;
const STRUCTURED_ENV_KEY_RE = /^\s*(?:-\s*)?([A-Z][A-Z0-9_]{2,63})\s*(?:=|:)/;
const YAML_CRON_RE = /^\s*(?:cron|schedule)\s*:\s*['"]?([^'"#\r\n]+)['"]?/;
const KCONFIG_DECL_RE = /^\s*(?:menu)?config\s+([A-Z][A-Z0-9_]{1,63})\b/;
const KCONFIG_REF_LINE_RE = /^\s*(?:depends\s+on|select|imply)\s+(.+)$/;
const KCONFIG_TOKEN_RE = /\b([A-Z][A-Z0-9_]{1,63})\b/g;
const KCONFIG_SKIP_TOKENS = new Set(['IF', 'AND', 'OR', 'NOT', 'TRISTATE', 'BOOL', 'INT', 'HEX', 'STRING']);
const MAKEFILE_CONFIG_RE = /\bCONFIG_([A-Z][A-Z0-9_]{1,63})\b/g;

/**
 * Single-pass (`indexOf('\n')`) names-only extractor for safe non-secret config files
 * (`.env.example`, `.env.sample`, `.env.template`, `Dockerfile*`, `docker-compose*.yml`, `*.yml`, `*.yaml`, `*.toml`, `Kconfig*`, `Makefile*`, `Kbuild`).
 * NEVER emits values or connection strings. Hard-returns `[]` for secret files.
 */
export function extractSeamsFromConfig(
  relPath: string,
  content: string,
  scope?: string,
  options?: { readonly onOverflowSeam?: (rec: VorSeamRecord) => void },
): VorSeamExtractList {
  const normFile = normalizePosix(relPath);
  if (!content || isSecretConfigFile(normFile) || !isAllowedConfigFile(normFile)) return emptySeamExtractList();

  const baseLower = toAsciiLower(posixBasename(normFile));
  const isEnvTemplate = ALLOWED_ENV_TEMPLATE_BASES.has(baseLower);
  const isDockerfile = baseLower === 'dockerfile' || baseLower.startsWith('dockerfile.');
  const isYamlOrToml =
    baseLower.endsWith('.yml') || baseLower.endsWith('.yaml') || baseLower.endsWith('.toml');
  const isKconfig = baseLower === 'kconfig' || baseLower.startsWith('kconfig.');
  const isMakefile =
    baseLower === 'makefile' || baseLower.startsWith('makefile.') || baseLower === 'kbuild';

  const onOverflowSeam = options?.onOverflowSeam;
  const seams: VorSeamRecord[] = [];
  const seenKeys = new Set<string>();
  let seamsSeen = 0;
  let cappedKept = 0;
  const addSeam = (rec: VorSeamRecord): void => {
    const dedup = `${rec.kind}|${rec.key}`;
    if (seenKeys.has(dedup)) return;
    seenKeys.add(dedup);
    seamsSeen += 1;
    if (!isExportTypeSeam(rec.kind)) {
      if (cappedKept >= MAX_SEAMS_PER_FILE) {
        onOverflowSeam?.(rec);
        return;
      }
      cappedKept += 1;
    }
    seams.push(rec);
  };

  const len = content.length;
  let pos = 0;
  let lineNo = 0;

  while (pos < len) {
    const nl = content.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && content.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    lineNo += 1;
    const line = content.slice(pos, rawEnd);
    const trimmed = line.trim();
    const afterLineEnd = nl === -1 ? len : nl + 1;

    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      if (nl === -1) break;
      pos = afterLineEnd;
      continue;
    }

    if (isEnvTemplate) {
      const m = ENV_TEMPLATE_LINE_RE.exec(line);
      if (m && ENV_KEY_RE.test(m[1])) {
        const name = m[1];
        addSeam({
          kind: 'references_env',
          key: `env:${name}`,
          direction: 'shared',
          rawTarget: name,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    } else if (isDockerfile) {
      const m = DOCKERFILE_ENV_RE.exec(line);
      if (m && ENV_KEY_RE.test(m[1])) {
        const name = m[1];
        addSeam({
          kind: 'references_env',
          key: `env:${name}`,
          direction: 'shared',
          rawTarget: name,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    } else if (isYamlOrToml) {
      const km = STRUCTURED_ENV_KEY_RE.exec(line);
      if (km && ENV_KEY_RE.test(km[1])) {
        const name = km[1];
        addSeam({
          kind: 'references_env',
          key: `env:${name}`,
          direction: 'shared',
          rawTarget: name,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
      const cm = YAML_CRON_RE.exec(line);
      if (cm) {
        const spec = cm[1].trim();
        if (spec) {
          addSeam({
            kind: 'schedules_job',
            key: `cron:${spec}`,
            direction: 'in',
            rawTarget: spec,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    } else if (isKconfig) {
      const dm = KCONFIG_DECL_RE.exec(line);
      if (dm) {
        const cfgName = `CONFIG_${dm[1]}`;
        addSeam({
          kind: 'references_kconfig',
          key: `kconfig:${cfgName}`,
          direction: 'shared',
          rawTarget: cfgName,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
      const rm = KCONFIG_REF_LINE_RE.exec(line);
      if (rm) {
        const expr = rm[1].replace(/#.*$/, '');
        KCONFIG_TOKEN_RE.lastIndex = 0;
        let tm: RegExpExecArray | null;
        while ((tm = KCONFIG_TOKEN_RE.exec(expr)) !== null) {
          const tok = tm[1];
          if (KCONFIG_SKIP_TOKENS.has(tok)) continue;
          const cfgName = tok.startsWith('CONFIG_') ? tok : `CONFIG_${tok}`;
          addSeam({
            kind: 'references_kconfig',
            key: `kconfig:${cfgName}`,
            direction: 'shared',
            rawTarget: cfgName,
            file: normFile,
            line: lineNo,
            span: `${normFile}:${lineNo}`,
            ...(scope ? { scope } : {}),
            confidenceTier: 'static_match',
          });
        }
      }
    } else if (isMakefile) {
      const noComment = line.replace(/#.*$/, '');
      MAKEFILE_CONFIG_RE.lastIndex = 0;
      let mm: RegExpExecArray | null;
      while ((mm = MAKEFILE_CONFIG_RE.exec(noComment)) !== null) {
        const cfgName = `CONFIG_${mm[1]}`;
        addSeam({
          kind: 'references_kconfig',
          key: `kconfig:${cfgName}`,
          direction: 'shared',
          rawTarget: cfgName,
          file: normFile,
          line: lineNo,
          span: `${normFile}:${lineNo}`,
          ...(scope ? { scope } : {}),
          confidenceTier: 'static_match',
        });
      }
    }

    if (nl === -1) break;
    pos = afterLineEnd;
  }

  seams.sort(compareSeamRecords);
  return attachSeamExtractMeta(seams, seamsSeen);
}

interface IndexedSeam {
  readonly seam: VorSeamRecord;
  readonly cardNuid: string;
  readonly scope: string;
}

function routePathFromSeam(seam: VorSeamRecord): string {
  if (typeof seam.rawTarget === 'string' && seam.rawTarget.startsWith('/')) {
    return seam.rawTarget;
  }
  if (seam.key.startsWith('route:')) {
    const first = seam.key.indexOf(':', 6);
    if (first !== -1) return seam.key.slice(first + 1);
  }
  return '/';
}

function routeMethodFromSeam(seam: VorSeamRecord): string {
  if (seam.method) return toAsciiUpper(seam.method);
  if (seam.key.startsWith('route:')) {
    const first = seam.key.indexOf(':', 6);
    if (first !== -1) return toAsciiUpper(seam.key.slice(6, first));
  }
  return 'ANY';
}

function routeMethodsMatch(outMethod: string, inMethod: string): boolean {
  return outMethod === inMethod || outMethod === 'ANY' || inMethod === 'ANY';
}

function isValidVorSeam(v: unknown): v is VorSeamRecord {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.kind === 'string' &&
    typeof o.key === 'string' &&
    typeof o.file === 'string' &&
    typeof o.line === 'number' &&
    typeof o.span === 'string'
  );
}

/**
 * Links Ways Out ↔ Ways In across all indexed scopes in a vault and reports
 * matched connections, unmatched seams (with confidence tier & `file:line`),
 * shared tables, shared env names, exposed commands, scheduled jobs, and external calls.
 */
export function analyzeCrossServiceSeams(
  worldOrCards: {
    readonly cards: ReadonlyMap<string, CoreCardRecord> | readonly CoreCardRecord[];
    readonly links?: readonly CoreLinkRecord[];
  },
  options?: AnalyzeCrossServiceSeamsOptions,
): CrossServiceSeamReport {
  const includeTests = Boolean(options?.includeTests);
  const cardList: CoreCardRecord[] = Array.isArray(worldOrCards.cards)
    ? [...worldOrCards.cards]
    : Array.from((worldOrCards.cards as ReadonlyMap<string, CoreCardRecord>).values());

  const routeIns: IndexedSeam[] = [];
  const routeOuts: IndexedSeam[] = [];
  const queueIns: IndexedSeam[] = [];
  const queueOuts: IndexedSeam[] = [];
  const ksymIns: IndexedSeam[] = [];
  const ksymOuts: IndexedSeam[] = [];
  const webhookIns: IndexedSeam[] = [];
  const tableMap = new Map<string, { name: string; scopes: Set<string>; occs: CrossServiceSeamOccurrence[] }>();
  const envMap = new Map<string, { name: string; scopes: Set<string>; occs: CrossServiceSeamOccurrence[] }>();
  const kconfigMap = new Map<string, { name: string; scopes: Set<string>; occs: CrossServiceSeamOccurrence[] }>();
  const exposedCommands: CrossServiceSingleEntry[] = [];
  const scheduledJobs: CrossServiceSingleEntry[] = [];
  const externalCalls: CrossServiceSingleEntry[] = [];
  const exposedSyscalls: CrossServiceSingleEntry[] = [];
  const exposedUapiEndpoints: CrossServiceSingleEntry[] = [];
  const registeredOpsTables: CrossServiceSingleEntry[] = [];
  const modCardByNuid = new Map<string, CoreCardRecord>();
  const tecCardByNuid = new Map<string, CoreCardRecord>();
  const scopeSet = new Set<string>();
  let totalSeams = 0;
  let skippedTestCards = 0;

  for (const card of cardList) {
    if (!card || card.deleted || card.boundary?.state === 'sealed') continue;
    const sig = toAsciiUpper(String(card.sig || card.type || ''));
    if (sig === 'MOD') modCardByNuid.set(card.nuid, card);
    else if (sig === 'TEC') tecCardByNuid.set(card.nuid, card);

    const rawSeams = card.fields?.seams;
    if (!Array.isArray(rawSeams) || rawSeams.length === 0) continue;
    if (!includeTests && isTestSeamCard(card)) {
      skippedTestCards += 1;
      continue;
    }
    const cardScope =
      typeof card.fields?.repo_scope === 'string' && card.fields.repo_scope.trim()
        ? card.fields.repo_scope.trim()
        : 'default';

    for (const raw of rawSeams) {
      if (!isValidVorSeam(raw)) continue;
      const scope = raw.scope && raw.scope.trim() ? raw.scope.trim() : cardScope;
      const seam: VorSeamRecord = {
        ...raw,
        scope,
        confidenceTier: raw.confidenceTier === 'dynamic_host_suspect' ? 'dynamic_host_suspect' : 'static_match',
      };
      scopeSet.add(scope);
      totalSeams += 1;
      const entry: IndexedSeam = { seam, cardNuid: card.nuid, scope };

      if (seam.kind === 'exposes_route') {
        routeIns.push(entry);
      } else if (seam.kind === 'calls_route') {
        routeOuts.push(entry);
      } else if (seam.kind === 'consumes_queue') {
        queueIns.push(entry);
      } else if (seam.kind === 'publishes_queue') {
        queueOuts.push(entry);
      } else if (seam.kind === 'exports_symbol') {
        ksymIns.push(entry);
      } else if (seam.kind === 'consumes_symbol') {
        ksymOuts.push(entry);
      } else if (seam.kind === 'exposes_webhook') {
        webhookIns.push(entry);
      } else if (seam.kind === 'touches_table') {
        const name = seam.rawTarget || seam.key.replace(/^table:/, '');
        let bucket = tableMap.get(seam.key);
        if (!bucket) {
          bucket = { name, scopes: new Set<string>(), occs: [] };
          tableMap.set(seam.key, bucket);
        }
        bucket.scopes.add(scope);
        bucket.occs.push({ cardNuid: card.nuid, scope, file: seam.file, line: seam.line, span: seam.span });
      } else if (seam.kind === 'references_env') {
        const name = seam.rawTarget || seam.key.replace(/^env:/, '');
        let bucket = envMap.get(seam.key);
        if (!bucket) {
          bucket = { name, scopes: new Set<string>(), occs: [] };
          envMap.set(seam.key, bucket);
        }
        bucket.scopes.add(scope);
        bucket.occs.push({ cardNuid: card.nuid, scope, file: seam.file, line: seam.line, span: seam.span });
      } else if (seam.kind === 'references_kconfig') {
        const name = seam.rawTarget || seam.key.replace(/^kconfig:/, '');
        let bucket = kconfigMap.get(seam.key);
        if (!bucket) {
          bucket = { name, scopes: new Set<string>(), occs: [] };
          kconfigMap.set(seam.key, bucket);
        }
        bucket.scopes.add(scope);
        bucket.occs.push({ cardNuid: card.nuid, scope, file: seam.file, line: seam.line, span: seam.span });
      } else if (seam.kind === 'exposes_command') {
        exposedCommands.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^cmd:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: seam.line,
          span: seam.span,
        });
      } else if (seam.kind === 'schedules_job') {
        scheduledJobs.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^cron:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: lineNumberOr(seam.line),
          span: seam.span,
        });
      } else if (seam.kind === 'calls_external') {
        externalCalls.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^ext:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: seam.line,
          span: seam.span,
        });
      } else if (seam.kind === 'exposes_syscall') {
        exposedSyscalls.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^syscall:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: seam.line,
          span: seam.span,
        });
      } else if (seam.kind === 'exposes_uapi') {
        exposedUapiEndpoints.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^uapi:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: seam.line,
          span: seam.span,
        });
      } else if (seam.kind === 'registers_ops') {
        registeredOpsTables.push({
          key: seam.key,
          value: seam.rawTarget || seam.key.replace(/^ops:/, ''),
          cardNuid: card.nuid,
          scope,
          file: seam.file,
          line: seam.line,
          span: seam.span,
        });
      }
    }
  }

  // Link-assisted ksym consumer matching: synthesize consumes_symbol entries for cross-file calls to EXPORT_SYMBOL* targets
  if (Array.isArray(worldOrCards.links) && worldOrCards.links.length > 0 && ksymIns.length > 0) {
    const ksymInsByName = new Set<string>();
    for (const kIn of ksymIns) {
      if (kIn.seam.key.startsWith('ksym:')) {
        ksymInsByName.add(kIn.seam.key.slice('ksym:'.length));
      }
    }
    const seenSynthKsym = new Set<string>();
    for (const existing of ksymOuts) {
      seenSynthKsym.add(`${existing.cardNuid}|${existing.seam.key}`);
    }
    for (const link of worldOrCards.links) {
      if (!link || link.relationshipType !== 'calls') continue;
      const srcCard = tecCardByNuid.get(link.sourceNuid) ?? modCardByNuid.get(link.sourceNuid);
      const tgtCard = tecCardByNuid.get(link.targetNuid) ?? modCardByNuid.get(link.targetNuid);
      if (!srcCard || !tgtCard) continue;
      const symName = typeof tgtCard.fields?.symbol_name === 'string' ? tgtCard.fields.symbol_name : '';
      if (!symName || !ksymInsByName.has(symName)) continue;

      const srcModNuid = srcCard.parentPlaceNuid || srcCard.nuid;
      const tgtModNuid = tgtCard.parentPlaceNuid || tgtCard.nuid;
      if (srcModNuid === tgtModNuid) continue;

      const srcModCard = modCardByNuid.get(srcModNuid) ?? srcCard;
      if (!includeTests && (isTestSeamCard(srcCard) || isTestSeamCard(srcModCard))) continue;
      const key = `ksym:${symName}`;
      const dedup = `${srcModNuid}|${key}`;
      if (seenSynthKsym.has(dedup)) continue;
      seenSynthKsym.add(dedup);

      const scope =
        typeof srcModCard.fields?.repo_scope === 'string' && srcModCard.fields.repo_scope.trim()
          ? srcModCard.fields.repo_scope.trim()
          : 'default';
      const file =
        typeof srcModCard.fields?.file_path === 'string'
          ? srcModCard.fields.file_path
          : (typeof srcCard.fields?.file_path === 'string' ? srcCard.fields.file_path : srcModNuid);
      const line = typeof srcCard.fields?.start_line === 'number' ? srcCard.fields.start_line : 1;
      const span = typeof srcCard.fields?.span === 'string' ? srcCard.fields.span : `${file}:${line}`;
      scopeSet.add(scope);
      ksymOuts.push({
        seam: {
          kind: 'consumes_symbol',
          key,
          direction: 'out',
          rawTarget: symName,
          file,
          line,
          span,
          scope,
          confidenceTier: 'static_match',
        },
        cardNuid: srcModNuid,
        scope,
      });
    }
  }

  const cmpIndexed = (a: IndexedSeam, b: IndexedSeam): number => {
    const kc = compareCodeUnit(a.seam.key, b.seam.key);
    if (kc !== 0) return kc;
    const sc = compareCodeUnit(a.seam.span, b.seam.span);
    if (sc !== 0) return sc;
    return compareCodeUnit(a.cardNuid, b.cardNuid);
  };
  routeIns.sort(cmpIndexed);
  routeOuts.sort(cmpIndexed);
  queueIns.sort(cmpIndexed);
  queueOuts.sort(cmpIndexed);
  ksymIns.sort(cmpIndexed);
  ksymOuts.sort(cmpIndexed);
  webhookIns.sort(cmpIndexed);

  const matchedConnections: CrossServiceMatch[] = [];
  const matchedRouteInIdx = new Set<number>();
  const matchedRouteOutIdx = new Set<number>();
  const matchedQueueInIdx = new Set<number>();
  const matchedQueueOutIdx = new Set<number>();
  const matchedKsymInIdx = new Set<number>();
  const matchedKsymOutIdx = new Set<number>();

  // Group routeIns by normalized path for O(1) lookup
  const routeInsByPath = new Map<string, Array<{ idx: number; item: IndexedSeam; method: string }>>();
  for (let i = 0; i < routeIns.length; i += 1) {
    const item = routeIns[i];
    const p = routePathFromSeam(item.seam);
    const m = routeMethodFromSeam(item.seam);
    let list = routeInsByPath.get(p);
    if (!list) {
      list = [];
      routeInsByPath.set(p, list);
    }
    list.push({ idx: i, item, method: m });
  }

  // Track paths that have dynamic-host callers to annotate unmatched Ways In
  const dynamicCallPaths = new Set<string>();
  for (const outItem of routeOuts) {
    if (outItem.seam.confidenceTier === 'dynamic_host_suspect') {
      dynamicCallPaths.add(routePathFromSeam(outItem.seam));
    }
  }

  for (let o = 0; o < routeOuts.length; o += 1) {
    const outItem = routeOuts[o];
    const outPath = routePathFromSeam(outItem.seam);
    const outMethod = routeMethodFromSeam(outItem.seam);
    const candidates = routeInsByPath.get(outPath);
    if (!candidates) continue;

    // Prefer exact method match before ANY wildcard match
    const exactMatches = candidates.filter((c) => c.method === outMethod);
    const matches = exactMatches.length > 0
      ? exactMatches
      : candidates.filter((c) => routeMethodsMatch(outMethod, c.method));
    if (matches.length === 0) continue;

    matchedRouteOutIdx.add(o);
    for (const hit of matches) {
      matchedRouteInIdx.add(hit.idx);
      const seamKey =
        hit.method !== 'ANY'
          ? `route:${hit.method}:${outPath}`
          : `route:${outMethod}:${outPath}`;
      const tier: SeamConfidenceTier =
        outItem.seam.confidenceTier === 'dynamic_host_suspect' ||
        hit.item.seam.confidenceTier === 'dynamic_host_suspect'
          ? 'dynamic_host_suspect'
          : 'static_match';
      matchedConnections.push({
        seamKey,
        channel: 'route',
        outSeam: outItem.seam,
        inSeam: hit.item.seam,
        outCardNuid: outItem.cardNuid,
        inCardNuid: hit.item.cardNuid,
        outScope: outItem.scope,
        inScope: hit.item.scope,
        confidenceTier: tier,
      });
    }
  }

  // Match queues by canonical key
  const queueInsByKey = new Map<string, Array<{ idx: number; item: IndexedSeam }>>();
  for (let i = 0; i < queueIns.length; i += 1) {
    const item = queueIns[i];
    let list = queueInsByKey.get(item.seam.key);
    if (!list) {
      list = [];
      queueInsByKey.set(item.seam.key, list);
    }
    list.push({ idx: i, item });
  }
  for (let o = 0; o < queueOuts.length; o += 1) {
    const outItem = queueOuts[o];
    const matches = queueInsByKey.get(outItem.seam.key);
    if (!matches || matches.length === 0) continue;
    matchedQueueOutIdx.add(o);
    for (const hit of matches) {
      matchedQueueInIdx.add(hit.idx);
      matchedConnections.push({
        seamKey: outItem.seam.key,
        channel: 'queue',
        outSeam: outItem.seam,
        inSeam: hit.item.seam,
        outCardNuid: outItem.cardNuid,
        inCardNuid: hit.item.cardNuid,
        outScope: outItem.scope,
        inScope: hit.item.scope,
        confidenceTier: 'static_match',
      });
    }
  }

  // Match kernel exported symbols (EXPORT_SYMBOL*) against consumers
  const ksymInsByKey = new Map<string, Array<{ idx: number; item: IndexedSeam }>>();
  for (let i = 0; i < ksymIns.length; i += 1) {
    const item = ksymIns[i];
    let list = ksymInsByKey.get(item.seam.key);
    if (!list) {
      list = [];
      ksymInsByKey.set(item.seam.key, list);
    }
    list.push({ idx: i, item });
  }
  for (let o = 0; o < ksymOuts.length; o += 1) {
    const outItem = ksymOuts[o];
    const matches = ksymInsByKey.get(outItem.seam.key);
    if (!matches || matches.length === 0) continue;
    matchedKsymOutIdx.add(o);
    for (const hit of matches) {
      matchedKsymInIdx.add(hit.idx);
      matchedConnections.push({
        seamKey: outItem.seam.key,
        channel: 'ksym',
        outSeam: outItem.seam,
        inSeam: hit.item.seam,
        outCardNuid: outItem.cardNuid,
        inCardNuid: hit.item.cardNuid,
        outScope: outItem.scope,
        inScope: hit.item.scope,
        confidenceTier: 'static_match',
      });
    }
  }

  const unmatchedWaysIn: CrossServiceUnmatchedSeam[] = [];
  for (let i = 0; i < routeIns.length; i += 1) {
    if (matchedRouteInIdx.has(i)) continue;
    const item = routeIns[i];
    const p = routePathFromSeam(item.seam);
    const tier: SeamConfidenceTier =
      item.seam.confidenceTier === 'dynamic_host_suspect' || dynamicCallPaths.has(p)
        ? 'dynamic_host_suspect'
        : 'static_match';
    unmatchedWaysIn.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: tier });
  }
  for (let i = 0; i < queueIns.length; i += 1) {
    if (matchedQueueInIdx.has(i)) continue;
    const item = queueIns[i];
    unmatchedWaysIn.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: 'static_match' });
  }
  for (let i = 0; i < ksymIns.length; i += 1) {
    if (matchedKsymInIdx.has(i)) continue;
    const item = ksymIns[i];
    unmatchedWaysIn.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: 'static_match' });
  }
  for (const item of webhookIns) {
    unmatchedWaysIn.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: 'static_match' });
  }

  const unmatchedWaysOut: CrossServiceUnmatchedSeam[] = [];
  for (let o = 0; o < routeOuts.length; o += 1) {
    if (matchedRouteOutIdx.has(o)) continue;
    const item = routeOuts[o];
    unmatchedWaysOut.push({
      seam: item.seam,
      cardNuid: item.cardNuid,
      scope: item.scope,
      confidenceTier: item.seam.confidenceTier,
    });
  }
  for (let o = 0; o < queueOuts.length; o += 1) {
    if (matchedQueueOutIdx.has(o)) continue;
    const item = queueOuts[o];
    unmatchedWaysOut.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: 'static_match' });
  }
  for (let o = 0; o < ksymOuts.length; o += 1) {
    if (matchedKsymOutIdx.has(o)) continue;
    const item = ksymOuts[o];
    unmatchedWaysOut.push({ seam: item.seam, cardNuid: item.cardNuid, scope: item.scope, confidenceTier: 'static_match' });
  }

  // Deterministic sorting
  matchedConnections.sort((a, b) => {
    const kc = compareCodeUnit(a.seamKey, b.seamKey);
    if (kc !== 0) return kc;
    const oc = compareCodeUnit(a.outSeam.span, b.outSeam.span);
    if (oc !== 0) return oc;
    return compareCodeUnit(a.inSeam.span, b.inSeam.span);
  });
  const cmpUnmatched = (a: CrossServiceUnmatchedSeam, b: CrossServiceUnmatchedSeam): number => {
    const kc = compareCodeUnit(a.seam.key, b.seam.key);
    if (kc !== 0) return kc;
    return compareCodeUnit(a.seam.span, b.seam.span);
  };
  unmatchedWaysIn.sort(cmpUnmatched);
  unmatchedWaysOut.sort(cmpUnmatched);

  const finalizeBuckets = (
    map: Map<string, { name: string; scopes: Set<string>; occs: CrossServiceSeamOccurrence[] }>,
  ): CrossServiceSharedBucket[] => {
    const out: CrossServiceSharedBucket[] = [];
    for (const [key, val] of map.entries()) {
      const occs = [...val.occs].sort((a, b) => {
        const sc = compareCodeUnit(a.span, b.span);
        if (sc !== 0) return sc;
        return compareCodeUnit(a.cardNuid, b.cardNuid);
      });
      out.push({
        key,
        name: val.name,
        scopes: Array.from(val.scopes).sort(compareCodeUnit),
        occurrences: occs,
      });
    }
    out.sort((a, b) => compareCodeUnit(a.key, b.key));
    return out;
  };
  const sharedTables = finalizeBuckets(tableMap);
  const sharedEnvNames = finalizeBuckets(envMap);
  const sharedKconfigSymbols = finalizeBuckets(kconfigMap);

  const cmpSingle = (a: CrossServiceSingleEntry, b: CrossServiceSingleEntry): number => {
    const kc = compareCodeUnit(a.key, b.key);
    if (kc !== 0) return kc;
    return compareCodeUnit(a.span, b.span);
  };
  exposedCommands.sort(cmpSingle);
  scheduledJobs.sort(cmpSingle);
  externalCalls.sort(cmpSingle);
  exposedSyscalls.sort(cmpSingle);
  exposedUapiEndpoints.sort(cmpSingle);
  registeredOpsTables.sort(cmpSingle);

  // Build deterministic cross-service CoreLinkRecord[]
  const edgeCandidates: Array<{ sourceNuid: string; targetNuid: string; relationshipType: 'calls_route' | 'publishes_queue' | 'uses_ksym' }> = [];
  const seenEdge = new Set<string>();
  for (const m of matchedConnections) {
    if (m.outCardNuid === m.inCardNuid) continue;
    const relType =
      m.channel === 'route'
        ? 'calls_route'
        : (m.channel === 'queue' ? 'publishes_queue' : 'uses_ksym');
    const ek = `${m.outCardNuid}|${m.inCardNuid}|${relType}`;
    if (seenEdge.has(ek)) continue;
    seenEdge.add(ek);
    edgeCandidates.push({
      sourceNuid: m.outCardNuid,
      targetNuid: m.inCardNuid,
      relationshipType: relType,
    });
  }
  edgeCandidates.sort((a, b) => {
    const sc = compareCodeUnit(a.sourceNuid, b.sourceNuid);
    if (sc !== 0) return sc;
    const tc = compareCodeUnit(a.targetNuid, b.targetNuid);
    if (tc !== 0) return tc;
    return compareCodeUnit(a.relationshipType, b.relationshipType);
  });
  const crossServiceLinks: CoreLinkRecord[] = edgeCandidates.map((e, idx) => ({
    id: `seam-${idx + 1}`,
    sourceNuid: e.sourceNuid,
    targetNuid: e.targetNuid,
    relationshipType: e.relationshipType,
    direction: 'forward',
    axis: 'causal',
    weightMilli: 750,
  }));

  const scopes = Array.from(scopeSet).sort(compareCodeUnit);
  const summary: CrossServiceSeamSummary = {
    totalSeams,
    matchedCount: matchedConnections.length,
    unmatchedWaysInCount: unmatchedWaysIn.length,
    unmatchedWaysOutCount: unmatchedWaysOut.length,
    sharedTableCount: sharedTables.length,
    sharedEnvCount: sharedEnvNames.length,
    exposedCommandCount: exposedCommands.length,
    scheduledJobCount: scheduledJobs.length,
    externalCallCount: externalCalls.length,
    sharedKconfigCount: sharedKconfigSymbols.length,
    exposedSyscallCount: exposedSyscalls.length,
    exposedUapiCount: exposedUapiEndpoints.length,
    registeredOpsCount: registeredOpsTables.length,
    crossServiceLinkCount: crossServiceLinks.length,
    skippedTestCards,
    scopes,
  };

  return {
    matchedConnections,
    unmatchedWaysIn,
    unmatchedWaysOut,
    sharedTables,
    sharedEnvNames,
    exposedCommands,
    scheduledJobs,
    externalCalls,
    sharedKconfigSymbols,
    exposedSyscalls,
    exposedUapiEndpoints,
    registeredOpsTables,
    crossServiceLinks,
    summary,
  };
}

function lineNumberOr(n: number): number {
  return Number.isFinite(n) ? n : 1;
}

export function formatCrossServiceSeamReport(report: CrossServiceSeamReport): string {
  const s = report.summary;
  const lines: string[] = [
    'Vor Cross-Service Seam Report',
    `  scopes: ${s.scopes.length > 0 ? s.scopes.join(', ') : '(none)'}`,
    `  totalSeams=${s.totalSeams} matched=${s.matchedCount} unmatchedIn=${s.unmatchedWaysInCount} unmatchedOut=${s.unmatchedWaysOutCount} links=${s.crossServiceLinkCount}`,
    `  sharedTables=${s.sharedTableCount} sharedEnvNames=${s.sharedEnvCount} commands=${s.exposedCommandCount} crons=${s.scheduledJobCount} external=${s.externalCallCount}${s.skippedTestCards > 0 ? ` skippedTestCards=${s.skippedTestCards}` : ''}`,
  ];

  if (report.matchedConnections.length > 0) {
    lines.push('', 'Matched Connections:');
    for (const m of report.matchedConnections) {
      lines.push(
        `  [${m.channel}] ${m.seamKey} (${m.confidenceTier}): ${m.outScope}@${m.outSeam.span} -> ${m.inScope}@${m.inSeam.span}`,
      );
    }
  }
  if (report.unmatchedWaysIn.length > 0) {
    lines.push('', 'Unmatched Ways In:');
    for (const u of report.unmatchedWaysIn) {
      lines.push(`  [${u.seam.kind}] ${u.seam.key} (${u.confidenceTier}) @ ${u.scope}:${u.seam.span}`);
    }
  }
  if (report.unmatchedWaysOut.length > 0) {
    lines.push('', 'Unmatched Ways Out:');
    for (const u of report.unmatchedWaysOut) {
      lines.push(`  [${u.seam.kind}] ${u.seam.key} (${u.confidenceTier}) @ ${u.scope}:${u.seam.span}`);
    }
  }
  if (report.sharedTables.length > 0) {
    lines.push('', 'DB Tables:');
    for (const b of report.sharedTables) {
      lines.push(`  ${b.key} [scopes: ${b.scopes.join(', ')}] (${b.occurrences.map((o) => o.span).join(', ')})`);
    }
  }
  if (report.sharedEnvNames.length > 0) {
    lines.push('', 'Env / Config Names (names only):');
    for (const b of report.sharedEnvNames) {
      lines.push(`  ${b.key} [scopes: ${b.scopes.join(', ')}] (${b.occurrences.map((o) => o.span).join(', ')})`);
    }
  }
  if (report.exposedCommands.length > 0) {
    lines.push('', 'Exposed Commands:');
    for (const c of report.exposedCommands) {
      lines.push(`  ${c.key} @ ${c.scope}:${c.span}`);
    }
  }
  if (report.scheduledJobs.length > 0) {
    lines.push('', 'Scheduled Jobs:');
    for (const j of report.scheduledJobs) {
      lines.push(`  ${j.key} @ ${j.scope}:${j.span}`);
    }
  }
  if (report.externalCalls.length > 0) {
    lines.push('', 'External APIs / Storage:');
    for (const e of report.externalCalls) {
      lines.push(`  ${e.key} @ ${e.scope}:${e.span}`);
    }
  }
  if (s.sharedKconfigCount > 0 || s.exposedSyscallCount > 0 || s.exposedUapiCount > 0 || s.registeredOpsCount > 0) {
    lines.push(
      `  kernel: syscalls=${s.exposedSyscallCount} uapi=${s.exposedUapiCount} opsTables=${s.registeredOpsCount} kconfig=${s.sharedKconfigCount}`,
    );
  }
  if (report.exposedSyscalls.length > 0) {
    lines.push('', 'Kernel Syscalls:');
    for (const sc of report.exposedSyscalls) {
      lines.push(`  ${sc.key} @ ${sc.scope}:${sc.span}`);
    }
  }
  if (report.exposedUapiEndpoints.length > 0) {
    lines.push('', 'Kernel UAPI Endpoints:');
    for (const u of report.exposedUapiEndpoints) {
      lines.push(`  ${u.key} @ ${u.scope}:${u.span}`);
    }
  }
  if (report.registeredOpsTables.length > 0) {
    lines.push('', 'Kernel Ops Tables:');
    for (const op of report.registeredOpsTables) {
      lines.push(`  ${op.key} @ ${op.scope}:${op.span}`);
    }
  }
  if (report.sharedKconfigSymbols.length > 0) {
    lines.push('', 'Kconfig Symbols:');
    for (const b of report.sharedKconfigSymbols) {
      lines.push(`  ${b.key} [scopes: ${b.scopes.join(', ')}] (${b.occurrences.map((o) => o.span).join(', ')})`);
    }
  }
  return lines.join('\n');
}
