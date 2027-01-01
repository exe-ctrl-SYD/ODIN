// @target: /packages/mcp/src/gjallarhorn.ts | @lang: typescript | @theory: Deterministic Impact Analysis & Fail-Closed Main Bus Escalation
// @intent: Gjallarhorn — zero-config, repo-agnostic Auto-Breaker Board planner, next_best_clue failure triage helper, and compact LOTO receipt formatter operating strictly on Heimdall-visible AST-Ear graphs. package.json is main-bus only after a fail-closed before/after content check that allows solely added test files on existing test scripts.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildEpistemicWorldIndex,
  canCrossContainerEnvelopes,
  compareCodeUnit,
  createInfluenceFieldSet,
  stableJsonStringify,
  diffuseChannel,
  filterCardForObserver,
  huginnNavigator,
  isAuthorUnfilteredRole,
  isColdStorageCard,
  isShadowTemplate,
  nextBestClue,
  seedChannel,
  type BlindClueProbe,
  type CluePickerCandidate,
  type ContainerSeamGrant,
  type CoreCardRecord,
  type CoreWorldState,
  type CsrGraph,
  type DStarLitePlanner,
  type EpistemicWorldIndex,
  type FieldVisibility,
  type HuginnPathEdge,
  type HuginnPathNode,
  type ReadObserverContext,
} from '@workspace/core';
import {
  isDerivedCartridgeCard,
  type SubsystemCartridgeShelf,
} from '@workspace/core-store-json';
import {
  buildContainerEnvelopeContext,
  isKvasirRefAmbiguous,
  kvasirResolveCardRef,
  normalizeRepoPath,
  toAsciiLower,
  type ContainerEnvelopeContext,
  type KvasirCandidateSummary,
} from './kvasir';

export const GJALLARHORN_CODENAME = 'Gjallarhorn';

export const DEFAULT_HUB_THRESHOLD_PCT = 30;
export const LOTO_STALE_FOOTER = 'MASTER CHECK: STALE — required before commit/PR';
export const LOTO_VERIFIED_FOOTER = 'MASTER CHECK: VERIFIED (M0:master PASS)';

const GENERIC_TEST_FILE_RE =
  /(?:^|\/)(?:__tests__\/.*|selftests\/.*\.[ch]|[^/]+\.(?:test|spec)\.[a-z0-9]+|[^/]+[-_]test\.[a-z0-9]+|test_[^/]+\.[a-z0-9]+|[^/]*kunit[^/]*\.[ch])$/i;

const CONFIG_BASENAMES = new Set([
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'yarn.lock',
  'bun.lockb',
  'cargo.toml',
  'cargo.lock',
  'pyproject.toml',
  'poetry.lock',
  'requirements.txt',
  'setup.py',
  'setup.cfg',
  'go.mod',
  'go.sum',
  'makefile',
  'kbuild',
  'kconfig',
  'justfile',
  'breaker-board.json',
  '.gitignore',
  '.npmrc',
  '.nvmrc',
]);

const CONFIG_PREFIXES = [
  'tsconfig',
  'jsconfig',
  'vitest.config.',
  'jest.config.',
  'vite.config.',
  'rollup.config.',
  'webpack.config.',
  'esbuild.config.',
  'eslint.config.',
  '.eslintrc',
  'babel.config.',
  '.prettierrc',
  'turbo.json',
  'nx.json',
];

const FLAT_TEST_DIRS = new Set(['tests', 'test', 'spec', 'specs', 'scripts', '__tests__']);

export interface BreakerManifestCircuit {
  readonly id: string;
  readonly label?: string;
  readonly command?: string;
  readonly testFiles?: readonly string[];
  readonly testPrefixes?: readonly string[];
}

export interface BreakerManifest {
  readonly masterCommand?: string;
  readonly hubThresholdPct?: number;
  readonly circuits?: readonly BreakerManifestCircuit[];
}

export interface BreakerCircuit {
  readonly id: string;
  readonly label: string;
  readonly testFiles: readonly string[];
  readonly command?: string;
}

export interface BreakerCoverage {
  readonly mappedFiles: number;
  readonly unmappedFiles: number;
  readonly totalFiles: number;
  readonly coveragePct: number;
}

export interface BreakerTriageSuggestion {
  readonly nuid: string;
  readonly title: string;
  readonly filePath?: string;
  readonly gainPerCostMilli: number;
  readonly bitsGainMilli: number;
}

export interface GjallarhornProofChain {
  readonly circuitId: string;
  readonly fromPath: string;
  readonly toTestFile: string;
  readonly hops: number;
  readonly totalCostMilli: number;
  readonly chain: readonly string[];
  readonly bottlenecks: readonly string[];
}

export interface GjallarhornHuginnReport {
  readonly proofChains: readonly GjallarhornProofChain[];
  readonly physarumVeins: number;
  readonly physarumBrittleEdges: number;
  readonly physarumCohesionMilli: number;
  readonly dstarCacheHits: number;
  readonly dstarIncrementalExpansions: number;
  readonly dstarReroutedCount: number;
}

export interface GjallarhornEdgeUpdate {
  readonly sourcePath: string;
  readonly targetPath: string;
  readonly isBlocked: boolean;
  readonly newWeight?: number;
}

export interface GjallarhornRouteCache {
  readonly sessions: Map<string, DStarLitePlanner>;
  readonly edgeIdByEndpoints: Map<string, string>;
  verdictFingerprint?: string;
}

export function createGjallarhornRouteCache(): GjallarhornRouteCache {
  return {
    sessions: new Map<string, DStarLitePlanner>(),
    edgeIdByEndpoints: new Map<string, string>(),
  };
}

export interface ChangedFileContents {
  readonly before?: string;
  readonly after?: string;
}

export interface PackageJsonMainBusVerdict {
  readonly path: string;
  readonly treatedAsMainBus: boolean;
  readonly reason: string;
  readonly addedTestFiles: readonly string[];
}

export interface BreakerPlanSuccess {
  readonly ok: true;
  readonly mode: 'PARTIAL_CIRCUITS' | 'MAIN_BUS_ESCALATION' | 'NO_CHANGES';
  readonly escalatedToMaster: boolean;
  readonly masterCircuit: 'M0:master';
  readonly reasons: readonly string[];
  readonly selectedCircuits: readonly BreakerCircuit[];
  readonly allCircuits: readonly BreakerCircuit[];
  readonly impactedFiles: readonly string[];
  readonly resolvedInputs: readonly {
    readonly input: string;
    readonly nuid: string;
    readonly title: string;
    readonly filePath?: string;
    readonly matchedBy: string;
    readonly cartridgeSubsystemId?: string;
    readonly answerLabel?: string;
  }[];
  readonly coverage: BreakerCoverage;
  readonly hubThresholdPct: number;
  readonly triage: readonly BreakerTriageSuggestion[];
  readonly huginn: GjallarhornHuginnReport;
  readonly lotoFooter: string;
  readonly receipt: string;
  readonly packageJsonVerdicts: readonly PackageJsonMainBusVerdict[];
}

export interface BreakerPlanAmbiguous {
  readonly ok: false;
  readonly error: 'ambiguous_ref';
  readonly ref: string;
  readonly candidates: readonly KvasirCandidateSummary[];
}

export type BreakerPlanResult = BreakerPlanSuccess | BreakerPlanAmbiguous;

export function isGjallarhornAmbiguous(res: BreakerPlanResult): res is BreakerPlanAmbiguous {
  return !res.ok;
}

export interface BreakerFailureEntry {
  readonly location: string;
  readonly summary: string;
}

export interface BreakerCircuitExecutionResult {
  readonly circuitId: string;
  readonly passed: boolean;
  readonly durationMs: number;
  readonly fullLogPath: string;
  readonly failures?: readonly BreakerFailureEntry[];
}

export interface PlanBreakerBoardOptions {
  readonly changedPaths?: readonly string[];
  readonly failingSymbols?: readonly string[];
  readonly manifest?: BreakerManifest;
  readonly hubThresholdPct?: number;
  readonly limit?: number;
  readonly routeCache?: GjallarhornRouteCache;
  readonly edgeUpdates?: readonly GjallarhornEdgeUpdate[];
  readonly cartridgeShelf?: SubsystemCartridgeShelf | null;
  readonly epistemicIndex?: EpistemicWorldIndex;
  readonly changedFileContents?: Readonly<Record<string, ChangedFileContents>>;
  readonly cartridgeDirs?: readonly string[];
  readonly sourceContainerId?: string;
  readonly observerClearance?: FieldVisibility;
  readonly seams?: readonly ContainerSeamGrant[];
}

export interface FormatBreakerReceiptInput {
  readonly plan: BreakerPlanSuccess;
  readonly executions?: readonly BreakerCircuitExecutionResult[];
  readonly masterExecuted?: boolean;
  readonly masterPassed?: boolean;
}

export function isGenericTestFilePath(rawPath: string): boolean {
  const norm = toAsciiLower(normalizeRepoPath(rawPath));
  if (!norm) return false;
  return GENERIC_TEST_FILE_RE.test(norm);
}

export function isMainBusConfigPath(rawPath: string): boolean {
  const norm = toAsciiLower(normalizeRepoPath(rawPath));
  if (!norm) return false;
  if (norm.startsWith('.github/workflows/') || norm.startsWith('.gitlab-ci')) return true;
  if (norm.includes('/.github/workflows/')) return true;
  const slash = norm.lastIndexOf('/');
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  if (CONFIG_BASENAMES.has(base)) return true;
  if (base.startsWith('kconfig.') || base.startsWith('makefile.')) return true;
  for (const prefix of CONFIG_PREFIXES) {
    if (base.startsWith(prefix)) return true;
  }
  return false;
}

export function isPackageJsonPath(rawPath: string): boolean {
  const norm = toAsciiLower(normalizeRepoPath(rawPath));
  if (!norm) return false;
  const slash = norm.lastIndexOf('/');
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  return base === 'package.json';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function jsonHasDuplicateObjectKeys(text: string): boolean {
  let i = 0;
  const n = text.length;
  const skipWs = (): void => {
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i += 1;
      else break;
    }
  };
  const parseString = (): string | null => {
    if (text[i] !== '"') return null;
    i += 1;
    let out = '';
    while (i < n) {
      const c = text[i]!;
      i += 1;
      if (c === '"') return out;
      if (c !== '\\') {
        out += c;
        continue;
      }
      if (i >= n) return null;
      const e = text[i]!;
      i += 1;
      if (e === 'u') {
        if (i + 4 > n) return null;
        out += text.slice(i, i + 4);
        i += 4;
        continue;
      }
      out += e;
    }
    return null;
  };
  const walk = (): boolean => {
    skipWs();
    if (i >= n) return false;
    const c = text[i]!;
    if (c === '"') return parseString() !== null;
    if (c === '{') {
      i += 1;
      skipWs();
      const keys = new Set<string>();
      if (text[i] === '}') {
        i += 1;
        return true;
      }
      while (i < n) {
        skipWs();
        const key = parseString();
        if (key === null) return false;
        if (keys.has(key)) {
          duplicateFound = true;
          return false;
        }
        keys.add(key);
        skipWs();
        if (text[i] !== ':') return false;
        i += 1;
        if (!walk()) return false;
        skipWs();
        if (text[i] === ',') {
          i += 1;
          continue;
        }
        if (text[i] === '}') {
          i += 1;
          return true;
        }
        return false;
      }
      return false;
    }
    if (c === '[') {
      i += 1;
      skipWs();
      if (text[i] === ']') {
        i += 1;
        return true;
      }
      while (i < n) {
        if (!walk()) return false;
        skipWs();
        if (text[i] === ',') {
          i += 1;
          continue;
        }
        if (text[i] === ']') {
          i += 1;
          return true;
        }
        return false;
      }
      return false;
    }
    while (i < n) {
      const ch = text[i]!;
      if (ch === ',' || ch === '}' || ch === ']' || ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') break;
      i += 1;
    }
    return true;
  };
  let duplicateFound = false;
  walk();
  return duplicateFound;
}

function tokenizeScriptCommand(command: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < command.length; i += 1) {
    const ch = command.charCodeAt(i);
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += command[i];
  }
  if (cur) out.push(cur);
  return out;
}

function isTestScriptName(name: string): boolean {
  const n = toAsciiLower(name);
  return n === 'test' || n.startsWith('test:');
}

function isPlainRelativeTestFilePath(raw: string): boolean {
  const tok = String(raw ?? '');
  if (!tok || tok.startsWith('/') || tok.startsWith('~') || tok.includes('\\') || tok.includes(':')) return false;
  for (let i = 0; i < tok.length; i += 1) {
    const c = tok.charCodeAt(i);
    const ok =
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 46 ||
      c === 95 ||
      c === 47 ||
      c === 45;
    if (!ok) return false;
  }
  const parts = tok.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return false;
  }
  return isGenericTestFilePath(tok);
}

function addedTestFilesFromScriptTokens(beforeTokens: readonly string[], afterTokens: readonly string[]): string[] | null {
  const added: string[] = [];
  let i = 0;
  for (let j = 0; j < afterTokens.length; j += 1) {
    const tok = afterTokens[j]!;
    if (i < beforeTokens.length && tok === beforeTokens[i]) {
      i += 1;
      continue;
    }
    if (tok.startsWith('-') || !isPlainRelativeTestFilePath(tok)) return null;
    added.push(normalizeRepoPath(tok));
  }
  if (i !== beforeTokens.length) return null;
  return added;
}

function lookupChangedFileContents(
  contents: Readonly<Record<string, ChangedFileContents>> | undefined,
  rawPath: string,
): ChangedFileContents | undefined {
  if (!contents) return undefined;
  const norm = normalizeRepoPath(rawPath);
  if (Object.prototype.hasOwnProperty.call(contents, rawPath)) return contents[rawPath];
  if (norm && Object.prototype.hasOwnProperty.call(contents, norm)) return contents[norm];
  const dotted = norm ? `./${norm}` : '';
  if (dotted && Object.prototype.hasOwnProperty.call(contents, dotted)) return contents[dotted];
  return undefined;
}

/**
 * Fail-closed package.json classifier. The only non-main-bus outcome is a proven
 * addition of test files onto one or more existing `test` / `test:*` scripts.
 */
export function classifyPackageJsonMainBusChange(
  rawPath: string,
  contents: ChangedFileContents | undefined,
): PackageJsonMainBusVerdict {
  const pathNorm = normalizeRepoPath(rawPath) || 'package.json';
  const fail = (reason: string): PackageJsonMainBusVerdict => ({
    path: pathNorm,
    treatedAsMainBus: true,
    reason,
    addedTestFiles: [],
  });
  if (!contents || typeof contents.before !== 'string' || typeof contents.after !== 'string') {
    return fail('content_unavailable');
  }
  if (jsonHasDuplicateObjectKeys(contents.before) || jsonHasDuplicateObjectKeys(contents.after)) {
    return fail('duplicate_json_keys');
  }
  let beforeParsed: unknown;
  let afterParsed: unknown;
  try {
    beforeParsed = JSON.parse(contents.before);
    afterParsed = JSON.parse(contents.after);
  } catch {
    return fail('malformed_json');
  }
  if (!isPlainObject(beforeParsed) || !isPlainObject(afterParsed)) {
    return fail('malformed_json');
  }

  const beforeKeys = Object.keys(beforeParsed).sort(compareCodeUnit);
  const afterKeys = Object.keys(afterParsed).sort(compareCodeUnit);
  if (beforeKeys.length !== afterKeys.length) {
    return fail('unknown_or_removed_fields');
  }
  for (let i = 0; i < beforeKeys.length; i += 1) {
    if (beforeKeys[i] !== afterKeys[i]) return fail('unknown_or_removed_fields');
  }

  for (const key of beforeKeys) {
    if (key === 'scripts') continue;
    if (stableJsonStringify(beforeParsed[key]) !== stableJsonStringify(afterParsed[key])) {
      if (key === 'dependencies' || key === 'devDependencies' || key === 'optionalDependencies' || key === 'peerDependencies') {
        return fail('dependency_or_field_change');
      }
      return fail('dependency_or_field_change');
    }
  }

  const beforeScripts = beforeParsed.scripts;
  const afterScripts = afterParsed.scripts;
  if (beforeScripts === undefined && afterScripts === undefined) {
    return fail('no_test_file_additions');
  }
  if (!isPlainObject(beforeScripts) || !isPlainObject(afterScripts)) {
    return fail('non_test_script_change');
  }
  const beforeScriptKeys = Object.keys(beforeScripts).sort(compareCodeUnit);
  const afterScriptKeys = Object.keys(afterScripts).sort(compareCodeUnit);
  if (beforeScriptKeys.length !== afterScriptKeys.length) {
    return fail('non_test_script_change');
  }
  for (let i = 0; i < beforeScriptKeys.length; i += 1) {
    if (beforeScriptKeys[i] !== afterScriptKeys[i]) return fail('non_test_script_change');
  }

  const addedTestFiles: string[] = [];
  for (const scriptName of beforeScriptKeys) {
    const beforeCmd = beforeScripts[scriptName];
    const afterCmd = afterScripts[scriptName];
    if (typeof beforeCmd !== 'string' || typeof afterCmd !== 'string') {
      return fail('non_test_script_change');
    }
    if (beforeCmd === afterCmd) continue;
    if (!isTestScriptName(scriptName)) {
      return fail('non_test_script_change');
    }
    const added = addedTestFilesFromScriptTokens(tokenizeScriptCommand(beforeCmd), tokenizeScriptCommand(afterCmd));
    if (!added) {
      const beforeTokens = tokenizeScriptCommand(beforeCmd);
      const afterTokens = tokenizeScriptCommand(afterCmd);
      const beforeSet = new Set(beforeTokens);
      const afterSet = new Set(afterTokens);
      for (const tok of beforeTokens) {
        if (!afterSet.has(tok) && isGenericTestFilePath(tok)) return fail('removed_tests');
      }
      for (const tok of afterTokens) {
        if (!beforeSet.has(tok) && !tok.startsWith('-') && !isPlainRelativeTestFilePath(tok)) {
          return fail(isGenericTestFilePath(tok) ? 'unsafe_test_path' : 'changed_runner_flags_or_commands');
        }
      }
      return fail('changed_runner_flags_or_commands');
    }
    if (added.length === 0) return fail('changed_runner_flags_or_commands');
    for (const tf of added) {
      if (!addedTestFiles.includes(tf)) addedTestFiles.push(tf);
    }
  }

  if (addedTestFiles.length === 0) return fail('no_test_file_additions');
  addedTestFiles.sort(compareCodeUnit);
  return {
    path: pathNorm,
    treatedAsMainBus: false,
    reason: 'test_add_only',
    addedTestFiles,
  };
}

function fingerprintChangedFileContents(
  changedPaths: readonly string[],
  contents: Readonly<Record<string, ChangedFileContents>> | undefined,
): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const raw of changedPaths) {
    if (!isPackageJsonPath(raw)) continue;
    const norm = normalizeRepoPath(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const hit = lookupChangedFileContents(contents, raw);
    parts.push(`${norm}\u001f${hit?.before ?? ''}\u001f${hit?.after ?? ''}`);
  }
  parts.sort(compareCodeUnit);
  return parts.join('\u001e');
}

export function isContainedInside(rootReal: string, candidateReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function gitShowFile(repoRoot: string, revPath: string): string | undefined {
  try {
    return execFileSync('git', ['show', revPath], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return undefined;
  }
}

function gitMergeBase(repoRoot: string, ref: string): string | undefined {
  try {
    const out = execFileSync('git', ['merge-base', 'HEAD', ref], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}

function gitRevParse(repoRoot: string, rev: string): string | undefined {
  try {
    const out = execFileSync('git', ['rev-parse', '--verify', rev], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}

function resolvePlanBaseCommit(repoRoot: string, explicitBase?: string): string | undefined {
  const refs = explicitBase && explicitBase.trim()
    ? [explicitBase.trim()]
    : ['origin/main', 'main', 'origin/master', 'master'];
  for (const ref of refs) {
    const merged = gitMergeBase(repoRoot, ref);
    if (merged) return merged;
    const parsed = gitRevParse(repoRoot, ref);
    if (parsed) return parsed;
  }
  return undefined;
}

function gitIndexMatchesWorktree(repoRoot: string, rel: string, worktreeText: string): boolean {
  const indexed = gitShowFile(repoRoot, `:${rel}`);
  return typeof indexed === 'string' && indexed === worktreeText;
}

/**
 * Load before/after package.json text from a real repo checkout.
 * Before is the merge-base with the plan base (CLI `--base`, else main).
 * After is the working tree. Fail closed when the base cannot be determined
 * or the index differs from the working tree.
 */
export function loadChangedFileContentsFromRepo(
  repoRoot: string,
  changedPaths: readonly string[],
  baseRef?: string,
): Record<string, ChangedFileContents> {
  const out: Record<string, ChangedFileContents> = Object.create(null);
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(path.resolve(repoRoot));
  } catch {
    return out;
  }

  const baseCommit = resolvePlanBaseCommit(rootReal, baseRef);

  for (const raw of changedPaths) {
    if (!isPackageJsonPath(raw)) continue;
    const rel = normalizeRepoPath(raw);
    if (!rel || rel.includes('..')) continue;
    const abs = path.resolve(rootReal, rel);
    let after: string | undefined;
    try {
      const real = fs.realpathSync(abs);
      if (!isContainedInside(rootReal, real) || !fs.statSync(real).isFile()) continue;
      after = fs.readFileSync(real, 'utf8');
    } catch {
      after = undefined;
    }

    let before: string | undefined;
    if (typeof after === 'string' && gitIndexMatchesWorktree(rootReal, rel, after) && baseCommit) {
      before = gitShowFile(rootReal, `${baseCommit}:${rel}`);
    }

    const entry: ChangedFileContents = {
      ...(typeof before === 'string' ? { before } : {}),
      ...(typeof after === 'string' && typeof before === 'string' ? { after } : {}),
    };
    out[rel] = entry;
    if (raw !== rel) out[raw] = entry;
  }
  return out;
}

function readCardFilePath(card: CoreCardRecord): string {
  const fp = card.fields?.file_path;
  if (typeof fp === 'string' && fp.trim()) return normalizeRepoPath(fp);
  const sf = card.fields?.source_file;
  if (typeof sf === 'string' && sf.trim()) return normalizeRepoPath(sf);
  return '';
}

function isHubAnchorCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  if (sig === 'RUNE') return true;
  const tags = card.tags ?? [];
  return tags.includes('system-root') || tags.includes('package');
}

function readDynamicReasons(card: CoreCardRecord): string[] {
  const out = new Set<string>();
  const raw = card.fields?.dynamic_reasons;
  if (Array.isArray(raw)) {
    for (const r of raw) {
      const s = String(r ?? '').trim();
      if (s) out.add(s);
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    for (const r of raw.split(/[|,]/)) {
      const s = r.trim();
      if (s) out.add(s);
    }
  }
  if (out.size === 0 && (card.tags ?? []).includes('dynamic-suspect')) {
    out.add('dynamic_suspect');
  }
  return Array.from(out).sort(compareCodeUnit);
}

function stripTestSuffix(fileName: string): string {
  const noExt = fileName.replace(/\.[a-z0-9]+$/i, '');
  const stripped = noExt
    .replace(/\.(?:test|spec)$/i, '')
    .replace(/[-_]test$/i, '')
    .replace(/^test_/i, '')
    .replace(/[_-]?kunit$/i, '');
  return stripped || noExt || 'suite';
}

function deriveCircuitId(filePath: string): string {
  const norm = normalizeRepoPath(filePath);
  const parts = norm.split('/').filter(Boolean);
  const lowerNorm = toAsciiLower(norm);
  if (lowerNorm.endsWith('.c') || lowerNorm.endsWith('.h')) {
    const selftestIdx = parts.findIndex((p) => toAsciiLower(p) === 'selftests');
    if (selftestIdx >= 0) {
      if (parts.length > selftestIdx + 2) {
        return `kselftest:${parts[selftestIdx + 1]}`;
      }
      return `kselftest:${stripTestSuffix(parts[parts.length - 1] ?? 'suite')}`;
    }
    if (isGenericTestFilePath(norm)) {
      const dirParts = parts.slice(0, -1);
      return dirParts.length > 0
        ? `kunit:${dirParts.join('/')}`
        : `kunit:${stripTestSuffix(parts[0] ?? 'suite')}`;
    }
  }
  if (parts.length <= 1) {
    return `root:${stripTestSuffix(parts[0] ?? 'suite')}`;
  }
  const top = toAsciiLower(parts[0]);
  if (top === 'packages' && parts.length >= 3) {
    return `pkg:${parts[1]}`;
  }
  if (top === 'apps' && parts.length >= 3) {
    return `app:${parts[1]}`;
  }
  if (top === 'src' && parts.length >= 3) {
    return `src:${parts[1]}`;
  }
  if (FLAT_TEST_DIRS.has(top) && parts.length === 2) {
    return `${top}:${stripTestSuffix(parts[1])}`;
  }
  if (FLAT_TEST_DIRS.has(top) && parts.length >= 3) {
    return `${top}:${parts[1]}`;
  }
  return `dir:${parts[0]}`;
}

function isModCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  return sig === 'MOD';
}

function isTestModCard(card: CoreCardRecord, testPathsFromSymbols: Set<string>): boolean {
  if (!isModCard(card)) return false;
  const fp = readCardFilePath(card);
  if (fp && (isGenericTestFilePath(fp) || testPathsFromSymbols.has(fp))) return true;
  return (card.tags ?? []).includes('test-file');
}

function buildManifestMatcher(manifest: BreakerManifest | undefined): {
  match: (filePath: string) => BreakerManifestCircuit | null;
} {
  const circuits = manifest?.circuits ?? [];
  return {
    match(filePath: string): BreakerManifestCircuit | null {
      const norm = normalizeRepoPath(filePath);
      const normFold = toAsciiLower(norm);
      for (const c of circuits) {
        for (const tf of c.testFiles ?? []) {
          if (toAsciiLower(normalizeRepoPath(tf)) === normFold) return c;
        }
      }
      for (const c of circuits) {
        for (const pref of c.testPrefixes ?? []) {
          const pf = toAsciiLower(normalizeRepoPath(pref));
          if (pf && (normFold === pf || normFold.startsWith(pf.endsWith('/') ? pf : `${pf}/`) || normFold.startsWith(pf))) {
            return c;
          }
        }
      }
      return null;
    },
  };
}

interface VisibleGraph {
  readonly cardsByNuid: Map<string, CoreCardRecord>;
  readonly modByPath: Map<string, CoreCardRecord>;
  readonly owningModByNuid: Map<string, CoreCardRecord>;
  readonly forwardAdj: Map<string, string[]>;
  readonly reverseAdj: Map<string, string[]>;
  readonly importAdj: Map<string, string[]>;
  readonly callAdj: Map<string, string[]>;
  readonly barrelViaReverseAdj: Map<string, string[]>;
  readonly csr: CsrGraph;
  readonly testModCards: CoreCardRecord[];
  readonly sourceModCards: CoreCardRecord[];
  readonly allCircuits: BreakerCircuit[];
  readonly circuitByTestNuid: Map<string, string>;
  readonly circuitsBySourceNuid: Map<string, Set<string>>;
  readonly barrelDirectCircuitsByNuid: Map<string, Set<string>>;
}

function isTransientCartridgeBoxCard(
  card: { readonly tags?: readonly string[]; readonly fields?: Record<string, unknown> } | null | undefined,
): boolean {
  return isDerivedCartridgeCard(card) && card?.fields?.derived_cartridge_lid !== true;
}

function isCardHeimdallVisibleForBreaker(
  world: CoreWorldState,
  card: CoreCardRecord,
  obsCtx: ReadObserverContext,
  epIdx: EpistemicWorldIndex | undefined,
): boolean {
  if (obsCtx.role === 'creator') return true;
  if (isColdStorageCard(card)) return false;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'author-only' ||
    clearance === 'hidden'
  ) {
    return false;
  }
  return Boolean(filterCardForObserver(world, card, obsCtx, epIdx));
}

interface BuildVisibleGraphOptions {
  readonly epIdx?: EpistemicWorldIndex;
  readonly needCsr?: boolean;
  readonly needTriageAdj?: boolean;
}

function buildVisibleBreakerGraph(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  manifest?: BreakerManifest,
  buildOptions: BuildVisibleGraphOptions = {},
): VisibleGraph {
  const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
  const epIdx = authorUnfiltered
    ? undefined
    : (buildOptions.epIdx ?? buildEpistemicWorldIndex(world));
  const needCsr = buildOptions.needCsr !== false;
  const needTriageAdj = buildOptions.needTriageAdj !== false;
  const shadowAllowed = world.settings.shadowEnabled;
  const includeCold = obsCtx.role === 'creator';
  const cardsByNuid = new Map<string, CoreCardRecord>();
  const modByPath = new Map<string, CoreCardRecord>();
  const testPathsFromSymbols = new Set<string>();

  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted || isDerivedCartridgeCard(raw)) continue;
    if (!includeCold && isColdStorageCard(raw)) continue;
    let vis: CoreCardRecord | null;
    if (authorUnfiltered) {
      if (
        !shadowAllowed &&
        (String(raw.sig ?? '').toUpperCase() === 'SEX' || isShadowTemplate(raw.templateId ?? ''))
      ) {
        continue;
      }
      vis = raw;
    } else {
      vis = filterCardForObserver(world, raw, obsCtx, epIdx);
    }
    if (!vis || isHubAnchorCard(vis)) continue;
    cardsByNuid.set(vis.nuid, vis);
    const fp = readCardFilePath(vis);
    if (isModCard(vis) && fp) {
      modByPath.set(fp, vis);
    } else if (
      fp &&
      ((vis.tags ?? []).includes('test') || String(vis.fields?.symbol_kind ?? '') === 'test')
    ) {
      testPathsFromSymbols.add(fp);
    }
  }

  const owningModByNuid = new Map<string, CoreCardRecord>();
  const testModCards: CoreCardRecord[] = [];
  const sourceModCards: CoreCardRecord[] = [];

  for (const card of cardsByNuid.values()) {
    if (isModCard(card)) {
      owningModByNuid.set(card.nuid, card);
      if (isTestModCard(card, testPathsFromSymbols)) {
        testModCards.push(card);
      } else {
        sourceModCards.push(card);
      }
      continue;
    }
    const parentMod = card.parentPlaceNuid ? cardsByNuid.get(card.parentPlaceNuid) : undefined;
    if (parentMod && isModCard(parentMod)) {
      owningModByNuid.set(card.nuid, parentMod);
      continue;
    }
    const fp = readCardFilePath(card);
    const byPath = fp ? modByPath.get(fp) : undefined;
    if (byPath) owningModByNuid.set(card.nuid, byPath);
  }

  testModCards.sort((a, b) => compareCodeUnit(readCardFilePath(a) || a.nuid, readCardFilePath(b) || b.nuid));
  sourceModCards.sort((a, b) => compareCodeUnit(readCardFilePath(a) || a.nuid, readCardFilePath(b) || b.nuid));

  const forwardAdj = new Map<string, string[]>();
  const reverseAdj = new Map<string, string[]>();
  const importAdj = new Map<string, string[]>();
  const callAdj = new Map<string, string[]>();
  const barrelViaReverseAdj = new Map<string, string[]>();
  const nodeIds = needCsr ? Array.from(cardsByNuid.keys()).sort(compareCodeUnit) : [];
  const nodeToId = new Map<string, number>();
  if (needCsr) {
    for (let i = 0; i < nodeIds.length; i += 1) nodeToId.set(nodeIds[i], i);
  }

  const edgeU: number[] = [];
  const edgeV: number[] = [];
  const edgeW: number[] = [];
  const pushAdj = (map: Map<string, string[]>, from: string, to: string): void => {
    let list = map.get(from);
    if (!list) {
      list = [];
      map.set(from, list);
    }
    list.push(to);
  };

  const shouldScanLinks = testModCards.length > 0 || needCsr || needTriageAdj;

  // Connect symbols to their owning MOD card so symbol edits always propagate cleanly.
  if (needCsr || needTriageAdj) {
    for (const [nuid, mod] of owningModByNuid.entries()) {
      if (nuid === mod.nuid) continue;
      if (needTriageAdj) {
        pushAdj(forwardAdj, nuid, mod.nuid);
        pushAdj(reverseAdj, mod.nuid, nuid);
      }
      if (needCsr) {
        const u = nodeToId.get(nuid);
        const v = nodeToId.get(mod.nuid);
        if (u !== undefined && v !== undefined) {
          edgeU.push(u, v);
          edgeV.push(v, u);
          edgeW.push(1000, 1000);
        }
      }
    }
  }

  if (shouldScanLinks) {
    for (const link of world.links) {
      if (link.isSecret && obsCtx.role !== 'creator') continue;
      if (link.relationshipType === 'mentioned_in' || link.relationshipType === 'part_of') continue;
      if (!cardsByNuid.has(link.sourceNuid) || !cardsByNuid.has(link.targetNuid)) continue;
      if (link.relationshipType === 'barrel_via') {
        pushAdj(barrelViaReverseAdj, link.targetNuid, link.sourceNuid);
        continue;
      }

      if (needTriageAdj) {
        pushAdj(forwardAdj, link.sourceNuid, link.targetNuid);
        pushAdj(reverseAdj, link.targetNuid, link.sourceNuid);
        if (link.direction === 'bidirectional') {
          pushAdj(forwardAdj, link.targetNuid, link.sourceNuid);
          pushAdj(reverseAdj, link.sourceNuid, link.targetNuid);
        }
      }
      if (
        link.relationshipType === 'imports' ||
        link.relationshipType === 'depends_on' ||
        link.relationshipType === 'reexports'
      ) {
        pushAdj(importAdj, link.sourceNuid, link.targetNuid);
      } else if (link.relationshipType === 'calls' || link.relationshipType === 'tests') {
        pushAdj(callAdj, link.sourceNuid, link.targetNuid);
      }

      // Strictly impact-directed CSR: provider (target) -> consumer (source).
      if (needCsr) {
        const u = nodeToId.get(link.sourceNuid);
        const v = nodeToId.get(link.targetNuid);
        if (u === undefined || v === undefined) continue;
        if (link.relationshipType === 'exports' || link.relationshipType === 'defines') {
          edgeU.push(u);
          edgeV.push(v);
          edgeW.push(1000);
          continue;
        }
        const fwdWeight = link.relationshipType === 'calls' ? 600 : 400;
        const revWeight = link.relationshipType === 'calls' ? 1000 : 500;
        edgeU.push(v);
        edgeV.push(u);
        edgeW.push(revWeight);
        if (link.direction === 'bidirectional') {
          edgeU.push(u);
          edgeV.push(v);
          edgeW.push(fwdWeight);
        }
      }
    }
  }

  let csr: CsrGraph;
  if (needCsr) {
    const n = nodeIds.length;
    const edgeCount = edgeU.length;
    const rowOffsets = new Int32Array(n + 1);
    for (let i = 0; i < edgeCount; i += 1) rowOffsets[edgeU[i] + 1] += 1;
    for (let i = 1; i <= n; i += 1) rowOffsets[i] += rowOffsets[i - 1];
    const colIndices = new Int32Array(edgeCount);
    const edgeWeightsMilli = new Int32Array(edgeCount);
    const writePos = new Int32Array(rowOffsets);
    for (let i = 0; i < edgeCount; i += 1) {
      const p = writePos[edgeU[i]]++;
      colIndices[p] = edgeV[i];
      edgeWeightsMilli[p] = edgeW[i];
    }
    csr = {
      nodeCount: n,
      edgeCount,
      rowOffsets,
      colIndices,
      edgeWeightsMilli,
      idToNode: nodeIds,
      nodeToId,
    };
  } else {
    csr = {
      nodeCount: 0,
      edgeCount: 0,
      rowOffsets: new Int32Array(1),
      colIndices: new Int32Array(0),
      edgeWeightsMilli: new Int32Array(0),
      idToNode: [],
      nodeToId,
    };
  }

  // Group visible test files into deterministic circuits.
  const manifestMatcher = buildManifestMatcher(manifest);
  const circuitBuckets = new Map<string, { label: string; command?: string; files: Set<string>; testNuids: Set<string> }>();
  const circuitByTestNuid = new Map<string, string>();

  for (const tCard of testModCards) {
    const fp = readCardFilePath(tCard) || tCard.title;
    const mHit = manifestMatcher.match(fp);
    const id = mHit ? mHit.id : deriveCircuitId(fp);
    const label = mHit?.label ?? id;
    let bucket = circuitBuckets.get(id);
    if (!bucket) {
      bucket = { label, ...(mHit?.command ? { command: mHit.command } : {}), files: new Set(), testNuids: new Set() };
      circuitBuckets.set(id, bucket);
    }
    bucket.files.add(fp);
    bucket.testNuids.add(tCard.nuid);
    circuitByTestNuid.set(tCard.nuid, id);
  }

  const allCircuits: BreakerCircuit[] = Array.from(circuitBuckets.entries())
    .sort(([a], [b]) => compareCodeUnit(a, b))
    .map(([id, b]) => ({
      id,
      label: b.label,
      testFiles: Array.from(b.files).sort(compareCodeUnit),
      ...(b.command ? { command: b.command } : {}),
    }));

  // Map each visible source MOD card to test circuits that can reach it.
  // Module-load edges (imports/depends_on/reexports) propagate transitively.
  // Symbol call/tests edges mark the owning module but do not explode that
  // module's entire import tree — that kept leaf observatory organs on >42% fanout.
  const circuitsBySourceNuid = new Map<string, Set<string>>();
  const markSourceCircuit = (modNuid: string, cId: string): void => {
    let set = circuitsBySourceNuid.get(modNuid);
    if (!set) {
      set = new Set();
      circuitsBySourceNuid.set(modNuid, set);
    }
    set.add(cId);
  };
  for (const tCard of testModCards) {
    const cId = circuitByTestNuid.get(tCard.nuid);
    if (!cId) continue;
    const visited = new Set<string>();
    const loadedMods = new Set<string>();
    const queue: Array<{ id: string; load: boolean }> = [{ id: tCard.nuid, load: true }];
    visited.add(tCard.nuid);
    loadedMods.add(tCard.nuid);
    for (const [symNuid, mod] of owningModByNuid.entries()) {
      if (mod.nuid === tCard.nuid && !visited.has(symNuid)) {
        visited.add(symNuid);
        queue.push({ id: symNuid, load: false });
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curCard = cardsByNuid.get(cur.id);
      const curMod = owningModByNuid.get(cur.id);
      if (curMod && curMod.nuid !== tCard.nuid && !isTestModCard(curMod, testPathsFromSymbols)) {
        markSourceCircuit(curMod.nuid, cId);
      }
      if (cur.load && curCard && isModCard(curCard)) {
        const deps = importAdj.get(cur.id);
        if (deps) {
          for (const nxt of deps) {
            if (!loadedMods.has(nxt)) {
              loadedMods.add(nxt);
              visited.add(nxt);
              queue.push({ id: nxt, load: true });
            }
          }
        }
      }
      const calls = callAdj.get(cur.id);
      if (calls) {
        for (const nxt of calls) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push({ id: nxt, load: false });
          }
          const owner = owningModByNuid.get(nxt);
          if (owner && !visited.has(owner.nuid)) {
            visited.add(owner.nuid);
            queue.push({ id: owner.nuid, load: false });
          }
        }
      }
    }
  }

  // Map barrels to circuits covering consumers that pierced through them (used on direct barrel edits).
  const barrelDirectCircuitsByNuid = new Map<string, Set<string>>();
  for (const [barrelNuid, consumers] of barrelViaReverseAdj.entries()) {
    const set = new Set<string>();
    for (const cNuid of consumers) {
      const directCircuit = circuitByTestNuid.get(cNuid);
      if (directCircuit) set.add(directCircuit);
      const srcCircuits = circuitsBySourceNuid.get(cNuid);
      if (srcCircuits) {
        for (const cId of srcCircuits) set.add(cId);
      }
    }
    if (set.size > 0) {
      barrelDirectCircuitsByNuid.set(barrelNuid, set);
    }
  }

  return {
    cardsByNuid,
    modByPath,
    owningModByNuid,
    forwardAdj,
    reverseAdj,
    importAdj,
    callAdj,
    barrelViaReverseAdj,
    csr,
    testModCards,
    sourceModCards,
    allCircuits,
    circuitByTestNuid,
    circuitsBySourceNuid,
    barrelDirectCircuitsByNuid,
  };
}

function triageFromGraph(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  graph: VisibleGraph,
  failingSymbols: readonly string[],
  limit = 3,
  precomputedEpIdx?: EpistemicWorldIndex,
): BreakerTriageSuggestion[] {
  if (failingSymbols.length === 0) return [];
  const resolved: CoreCardRecord[] = [];
  const seen = new Set<string>();
  const epIdx = isAuthorUnfilteredRole(obsCtx)
    ? undefined
    : (precomputedEpIdx ?? buildEpistemicWorldIndex(world));

  for (const sym of failingSymbols) {
    const res = kvasirResolveCardRef(world, sym, obsCtx, { epistemicIndex: epIdx });
    if (!res.ok || seen.has(res.card.nuid)) continue;
    seen.add(res.card.nuid);
    resolved.push(res.card);
  }
  if (resolved.length === 0) return [];

  const candidateCards = new Map<string, CoreCardRecord>();
  for (const c of resolved) {
    candidateCards.set(c.nuid, c);
    for (const next of graph.forwardAdj.get(c.nuid) ?? []) {
      const nc = graph.cardsByNuid.get(next);
      if (nc && !isModCard(nc) && candidateCards.size < 16) candidateCards.set(nc.nuid, nc);
    }
    for (const prev of graph.reverseAdj.get(c.nuid) ?? []) {
      const pc = graph.cardsByNuid.get(prev);
      if (pc && !isModCard(pc) && candidateCards.size < 16) candidateCards.set(pc.nuid, pc);
    }
  }

  const candList = Array.from(candidateCards.values()).sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
  if (candList.length === 0) return [];

  const candAttrs: Array<Record<string, string>> = candList.map(() => ({}));
  const candidates: CluePickerCandidate[] = candList.map((c, idx) => ({
    id: c.nuid,
    label: c.title,
    knownAttributes: candAttrs[idx],
  }));

  const probes: BlindClueProbe[] = [];
  for (const p of candList) {
    const visited = new Set<string>([p.nuid]);
    const queue: Array<{ id: string; d: number }> = [{ id: p.nuid, d: 0 }];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.d >= 2) continue;
      for (const nxt of [...(graph.forwardAdj.get(cur.id) ?? []), ...(graph.reverseAdj.get(cur.id) ?? [])]) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push({ id: nxt, d: cur.d + 1 });
        }
      }
    }
    const attrKey = `cone_${p.nuid}`;
    for (let i = 0; i < candList.length; i += 1) {
      candAttrs[i][attrKey] = visited.has(candList[i].nuid) ? 'in_cone' : 'outside';
    }
    const startLine = Number(p.fields?.start_line);
    const endLine = Number(p.fields?.end_line);
    const spanLines =
      Number.isFinite(startLine) && Number.isFinite(endLine) && endLine >= startLine
        ? Math.max(1, endLine - startLine + 1)
        : 30;
    const costMilli = Math.max(80, Math.min(600, 80 + Math.round(spanLines / 2)));
    const deg = (graph.forwardAdj.get(p.nuid)?.length ?? 0) + (graph.reverseAdj.get(p.nuid)?.length ?? 0);
    probes.push({
      id: p.nuid,
      kind: 'reveal_attribute',
      attribute: attrKey,
      costMilli,
      degreeHint: deg,
    });
  }

  const picked = nextBestClue({ candidates, probes });
  return picked.rankedProbes
    .slice(0, Math.max(1, Math.min(10, limit)))
    .map((rp) => {
      const card = graph.cardsByNuid.get(rp.probeId);
      const fp = card ? readCardFilePath(card) : '';
      return {
        nuid: rp.probeId,
        title: card?.title ?? rp.probeId,
        ...(fp ? { filePath: fp } : {}),
        gainPerCostMilli: rp.gainPerCostMilli,
        bitsGainMilli: rp.bitsGainMilli,
      };
    });
}

export function gjallarhornTriageSymbols(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  failingSymbols: readonly string[],
  limit = 3,
): BreakerTriageSuggestion[] {
  const graph = buildVisibleBreakerGraph(world, obsCtx);
  return triageFromGraph(world, obsCtx, graph, failingSymbols, limit);
}

/**
 * Compute a compact, deterministic, ~10-line Breaker Board receipt panel.
 * Every partial run carries the Lock-Out/Tag-Out footer reminding callers that M0:master is stale.
 */
export function formatGjallarhornReceipt(input: FormatBreakerReceiptInput): string {
  const { plan, executions, masterExecuted, masterPassed } = input;
  const cov = plan.coverage;
  const lines: string[] = [
    `BREAKER BOARD | mode=${plan.mode} | coverage=${cov.mappedFiles}/${cov.totalFiles} (${cov.coveragePct}%) | circuits=${plan.selectedCircuits.length}/${plan.allCircuits.length}`,
  ];

  if (plan.reasons.length > 0) {
    lines.push(`MAIN BUS: M0:master | reasons=${plan.reasons.join('; ')}`);
  }

  if (plan.packageJsonVerdicts && plan.packageJsonVerdicts.length > 0) {
    for (const verdict of plan.packageJsonVerdicts) {
      const added =
        verdict.addedTestFiles.length > 0 ? ` added=${verdict.addedTestFiles.join(',')}` : '';
      lines.push(
        `PACKAGE.JSON: ${verdict.path} mainBus=${verdict.treatedAsMainBus ? 'yes' : 'no'} reason=${verdict.reason}${added}`,
      );
    }
  }

  if (executions && executions.length > 0) {
    for (const ex of executions) {
      const status = ex.passed ? 'PASS' : 'TRIP';
      lines.push(`- [${status}] ${ex.circuitId} (${ex.durationMs}ms) log=${ex.fullLogPath}`);
      if (!ex.passed && ex.failures && ex.failures.length > 0) {
        for (const f of ex.failures.slice(0, 3)) {
          lines.push(`    ${f.location}: ${f.summary}`);
        }
      }
    }
  } else if (plan.escalatedToMaster) {
    lines.push(
      `- [MAIN BUS] M0:master (${plan.allCircuits.length} circuit${plan.allCircuits.length === 1 ? '' : 's'})`,
    );
  } else if (plan.selectedCircuits.length > 0) {
    const shown = plan.selectedCircuits.slice(0, 8);
    for (const c of shown) {
      lines.push(`- [PLAN] ${c.id} (${c.testFiles.length} test file${c.testFiles.length === 1 ? '' : 's'})`);
    }
    const remaining = plan.selectedCircuits.length - shown.length;
    if (remaining > 0) {
      lines.push(`- ... (+${remaining} more circuit${remaining === 1 ? '' : 's'})`);
    }
  } else if (plan.mode === 'NO_CHANGES') {
    lines.push('- [IDLE] no changedPaths supplied');
  }

  if (plan.triage.length > 0) {
    lines.push(
      `TRIAGE (next_best_clue): ${plan.triage.map((t) => `${t.title}[gain/cost=${t.gainPerCostMilli}]`).join(' | ')}`,
    );
  }

  const h = plan.huginn;
  if (h && (h.proofChains.length > 0 || h.physarumCohesionMilli > 0)) {
    const top = h.proofChains[0];
    if (top) {
      lines.push(
        `HUGINN: A* top=${top.circuitId}(${top.hops}h) | Physarum veins=${h.physarumVeins} cohesion=${h.physarumCohesionMilli}m | D* hits=${h.dstarCacheHits} exp=${h.dstarIncrementalExpansions}`,
      );
    } else {
      lines.push(
        `HUGINN: Physarum veins=${h.physarumVeins} cohesion=${h.physarumCohesionMilli}m | D* hits=${h.dstarCacheHits}`,
      );
    }
  }

  const footer =
    masterExecuted && masterPassed ? LOTO_VERIFIED_FOOTER : LOTO_STALE_FOOTER;
  lines.push(footer);
  return lines.join('\n');
}

/**
 * Plan which test circuits must run for a change set over the caller's Heimdall-visible AST-Ear graph.
 * Strictly read-only, deterministic (`compareCodeUnit` ordered), and fail-closed to `M0:master`.
 */
export function soundGjallarhornPlan(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  options: PlanBreakerBoardOptions = {},
): BreakerPlanResult {
  const hubThresholdPct = Math.max(
    1,
    Math.min(100, options.hubThresholdPct ?? options.manifest?.hubThresholdPct ?? DEFAULT_HUB_THRESHOLD_PCT),
  );
  const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
  let cachedEpIdx: EpistemicWorldIndex | undefined = options.epistemicIndex;
  const getEpIdx = (): EpistemicWorldIndex | undefined => {
    if (authorUnfiltered) return undefined;
    if (!cachedEpIdx) cachedEpIdx = buildEpistemicWorldIndex(world);
    return cachedEpIdx;
  };
  const effClearance: FieldVisibility = options.observerClearance ?? 'public';
  const sourceContainerIdStr =
    typeof options.sourceContainerId === 'string' && options.sourceContainerId.trim().length > 0
      ? options.sourceContainerId.trim()
      : '';
  const needsEnvelopeCtx =
    !authorUnfiltered &&
    (sourceContainerIdStr.length > 0 || (options.cartridgeDirs?.length ?? 0) > 0);
  const envCtx: ContainerEnvelopeContext | undefined = needsEnvelopeCtx
    ? buildContainerEnvelopeContext(world, {
        cartridgeDirs: options.cartridgeDirs,
        seams: options.seams,
      })
    : undefined;
  const sourceEnvEid =
    envCtx && sourceContainerIdStr.length > 0
      ? envCtx.symbols.internEntity(sourceContainerIdStr)
      : -1;
  const isNuidAllowedByEnvelope = (nuid: string): boolean => {
    if (!envCtx || sourceEnvEid < 0) return true;
    const tid = envCtx.symbols.getEntityId(nuid);
    if (tid < 0) return true;
    return canCrossContainerEnvelopes(sourceEnvEid, tid, envCtx.boundaries, {
      observerClearance: effClearance,
    }).allowed;
  };
  if (options.cartridgeShelf && world.cards.size >= 5_000) {
    options.cartridgeShelf.unmountAllReaders?.();
  }

  const reasons = new Set<string>();
  const selectedCircuitIds = new Set<string>();
  const impactedFileSet = new Set<string>();
  const resolvedInputs: Array<{
    input: string;
    nuid: string;
    title: string;
    filePath?: string;
    matchedBy: string;
    cartridgeSubsystemId?: string;
    answerLabel?: string;
  }> = [];
  const liveTargets: Array<{
    rawRef: string;
    card: CoreCardRecord;
    matchedBy: string;
  }> = [];

  const rawChanged = (options.changedPaths ?? [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);

  const packageJsonVerdicts: PackageJsonMainBusVerdict[] = [];
  const pendingChanged = [...rawChanged];
  const seenChanged = new Set<string>();

  const routeCache = options.routeCache;
  if (routeCache) {
    const fingerprint = fingerprintChangedFileContents(rawChanged, options.changedFileContents);
    if (routeCache.verdictFingerprint !== undefined && routeCache.verdictFingerprint !== fingerprint) {
      routeCache.sessions.clear();
      routeCache.edgeIdByEndpoints.clear();
    }
    routeCache.verdictFingerprint = fingerprint;
  }

  // Resolve changedPaths BEFORE allocating the full breaker graph / CSR / Huginn structures.
  for (let pendingIdx = 0; pendingIdx < pendingChanged.length; pendingIdx += 1) {
    const rawRef = pendingChanged[pendingIdx]!;
    const seenKey = normalizeRepoPath(rawRef) || rawRef;
    if (seenChanged.has(seenKey)) continue;
    seenChanged.add(seenKey);

    if (isMainBusConfigPath(rawRef)) {
      if (isPackageJsonPath(rawRef)) {
        const verdict = classifyPackageJsonMainBusChange(
          rawRef,
          lookupChangedFileContents(options.changedFileContents, rawRef),
        );
        packageJsonVerdicts.push(verdict);
        if (!verdict.treatedAsMainBus) {
          for (const added of verdict.addedTestFiles) {
            if (!pendingChanged.includes(added)) pendingChanged.push(added);
          }
          continue;
        }
      }
      reasons.add(`CONFIG_FILE:${normalizeRepoPath(rawRef)}`);
      continue;
    }

    const epIdx = getEpIdx();
    const res = kvasirResolveCardRef(world, rawRef, obsCtx, {
      epistemicIndex: epIdx,
      ...(sourceContainerIdStr ? { sourceContainerId: sourceContainerIdStr } : {}),
      observerClearance: effClearance,
      ...(envCtx ? { envelopeContext: envCtx } : {}),
    });
    let liveCard: CoreCardRecord | undefined;
    let liveMatchedBy = '';
    if (isKvasirRefAmbiguous(res)) {
      const liveCandidates = res.candidates.filter(
        (cand) => !isTransientCartridgeBoxCard(world.cards.get(cand.nuid)),
      );
      if (liveCandidates.length >= 2) {
        return {
          ok: false,
          error: 'ambiguous_ref',
          ref: rawRef,
          candidates: liveCandidates,
        };
      }
      if (liveCandidates.length === 1) {
        const only = liveCandidates[0];
        const candCard = world.cards.get(only.nuid);
        if (candCard) {
          liveCard = filterCardForObserver(world, candCard, obsCtx, epIdx) ?? candCard;
          liveMatchedBy = only.matchedBy;
        }
      }
    } else if (res.ok && !isTransientCartridgeBoxCard(res.card)) {
      liveCard = res.card;
      liveMatchedBy = res.matchedBy;
    }

    if (liveCard && liveCard.fields?.derived_cartridge_lid === true) {
      const subId =
        typeof liveCard.fields.subsystem_id === 'string'
          ? liveCard.fields.subsystem_id
          : liveCard.title;
      const normPath = normalizeRepoPath(rawRef);
      resolvedInputs.push({
        input: rawRef,
        nuid: liveCard.nuid,
        title: liveCard.title,
        ...(normPath ? { filePath: normPath } : {}),
        matchedBy: liveMatchedBy,
        cartridgeSubsystemId: subId,
      });
      reasons.add(`IN_CARTRIDGE:${subId}:${normPath}`);
      continue;
    }

    if (!liveCard) {
      if (options.cartridgeShelf) {
        const shelfRes = options.cartridgeShelf.resolveRefInShelf(rawRef, {
          role: obsCtx.role,
          autoMount: false,
          releaseAfterRead: true,
          maxCandidates: 8,
        });
        const visibleHits = shelfRes.hits
          .filter((h) => isCardHeimdallVisibleForBreaker(world, h.card, obsCtx, epIdx))
          .sort(
            (a, b) =>
              compareCodeUnit(a.nuid, b.nuid) ||
              compareCodeUnit(a.subsystemId, b.subsystemId),
          );
        if (
          visibleHits.length > 1 &&
          shelfRes.matchedBy !== 'file_path' &&
          shelfRes.matchedBy !== 'nuid'
        ) {
          const candidates: KvasirCandidateSummary[] = visibleHits.map((h) => ({
            nuid: h.nuid,
            title: h.card.title,
            sig: String(h.card.sig || h.card.type || 'CPT'),
            ...(h.filePath ? { filePath: h.filePath } : {}),
            matchedBy: shelfRes.matchedBy === 'sub_anchor' ? 'sub_anchor' : 'symbol_exact',
          }));
          return {
            ok: false,
            error: 'ambiguous_ref',
            ref: rawRef,
            candidates,
          };
        }
        if (visibleHits.length > 0) {
          const orderedHits = [...visibleHits].sort(
            (a, b) =>
              compareCodeUnit(a.subsystemId, b.subsystemId) ||
              compareCodeUnit(a.filePath, b.filePath) ||
              compareCodeUnit(a.nuid, b.nuid),
          );
          for (const hit of orderedHits) {
            const fp = hit.filePath || normalizeRepoPath(rawRef);
            resolvedInputs.push({
              input: rawRef,
              nuid: hit.nuid,
              title: hit.card.title,
              ...(fp ? { filePath: fp } : {}),
              matchedBy: `cartridge:${shelfRes.matchedBy}`,
              cartridgeSubsystemId: hit.subsystemId,
              answerLabel: shelfRes.answerLabel,
            });
            if (fp) impactedFileSet.add(fp);
            reasons.add(`IN_CARTRIDGE:${hit.subsystemId}:${fp}`);
          }
          continue;
        }
      }
      reasons.add(`NOT_IN_VAULT:${normalizeRepoPath(rawRef)}`);
      continue;
    }

    liveTargets.push({ rawRef, card: liveCard, matchedBy: liveMatchedBy });
  }

  const graph = buildVisibleBreakerGraph(world, obsCtx, options.manifest, {
    epIdx: getEpIdx(),
    needCsr: liveTargets.length > 0,
    needTriageAdj: (options.failingSymbols?.length ?? 0) > 0,
  });
  const totalSourceFiles = graph.sourceModCards.length;
  let mappedFiles = 0;
  for (const sCard of graph.sourceModCards) {
    if (
      (graph.circuitsBySourceNuid.get(sCard.nuid)?.size ?? 0) > 0 ||
      (graph.barrelDirectCircuitsByNuid.get(sCard.nuid)?.size ?? 0) > 0
    ) {
      mappedFiles += 1;
    }
  }
  const unmappedFiles = Math.max(0, totalSourceFiles - mappedFiles);
  const coveragePct = totalSourceFiles > 0 ? Math.round((mappedFiles * 100) / totalSourceFiles) : 0;
  const coverage: BreakerCoverage = {
    mappedFiles,
    unmappedFiles,
    totalFiles: totalSourceFiles,
    coveragePct,
  };

  if (graph.testModCards.length === 0) {
    reasons.add('TESTS_NOT_INDEXED');
  }

  for (const target of liveTargets) {
    const { rawRef, card, matchedBy: liveMatchedBy } = target;
    const owningMod = graph.owningModByNuid.get(card.nuid) ?? (isModCard(card) ? card : undefined);
    const displayPath = owningMod ? readCardFilePath(owningMod) : readCardFilePath(card);
    resolvedInputs.push({
      input: rawRef,
      nuid: card.nuid,
      title: card.title,
      ...(displayPath ? { filePath: displayPath } : {}),
      matchedBy: liveMatchedBy,
    });

    if (!owningMod) {
      reasons.add(`NO_TEST_CIRCUIT:${displayPath || normalizeRepoPath(rawRef)}`);
      continue;
    }

    if (displayPath) impactedFileSet.add(displayPath);

    // Dynamic-wiring escalation check on owning MOD card.
    const dynReasons = readDynamicReasons(owningMod);
    if (dynReasons.length > 0) {
      reasons.add(`DYNAMIC_WIRING:${displayPath || owningMod.title}(${dynReasons.join(',')})`);
    }

    // Direct test file edit selects its own circuit.
    const directCircuit = graph.circuitByTestNuid.get(owningMod.nuid);
    if (directCircuit) {
      selectedCircuitIds.add(directCircuit);
      continue;
    }

    // Reachable circuits for non-test source MOD card (including barrel_via consumers when this file IS a barrel).
    const reachableCircuits = new Set<string>();
    const directReach = graph.circuitsBySourceNuid.get(owningMod.nuid);
    if (directReach) {
      for (const cId of directReach) reachableCircuits.add(cId);
    }
    const barrelReach = graph.barrelDirectCircuitsByNuid.get(owningMod.nuid);
    if (barrelReach) {
      for (const cId of barrelReach) reachableCircuits.add(cId);
    }
    if (reachableCircuits.size === 0) {
      if (graph.testModCards.length > 0) {
        reasons.add(`NO_TEST_CIRCUIT:${displayPath || owningMod.title}`);
      }
    } else {
      for (const cId of reachableCircuits) selectedCircuitIds.add(cId);
    }

    // Strictly directed CSR blast_radius diffusion (provider -> consumer) for hub escalation.
    const seedIdx = graph.csr.nodeToId.get(owningMod.nuid);
    if (seedIdx !== undefined && totalSourceFiles > 0) {
      const seeds: Array<{ nodeIdx: number; valueMilli: number }> = [{ nodeIdx: seedIdx, valueMilli: 1000 }];
      const barrelConsumers = graph.barrelViaReverseAdj.get(owningMod.nuid);
      if (barrelConsumers) {
        for (const cNuid of barrelConsumers) {
          const cIdx = graph.csr.nodeToId.get(cNuid);
          if (cIdx !== undefined) seeds.push({ nodeIdx: cIdx, valueMilli: 900 });
        }
      }
      const fields = createInfluenceFieldSet(graph.csr.nodeCount);
      seedChannel(fields, 'blast_radius', seeds, { clearFirst: true });
      diffuseChannel(graph.csr, fields, 'blast_radius', {
        retentionMilli: 350,
        spreadMilli: 650,
        iterations: 4,
      });
      const brArr = fields.channels.get('blast_radius');
      const impactedSourceNuids = new Set<string>([owningMod.nuid]);
      for (let i = 0; i < graph.csr.nodeCount; i += 1) {
        if ((brArr?.[i] ?? 0) <= 0) continue;
        const nid = graph.csr.idToNode[i];
        const owner = graph.owningModByNuid.get(nid);
        if (owner && !isNuidAllowedByEnvelope(owner.nuid)) continue;
        if (owner && !graph.circuitByTestNuid.has(owner.nuid)) {
          impactedSourceNuids.add(owner.nuid);
          const fp = readCardFilePath(owner);
          if (fp) impactedFileSet.add(fp);
        }
        const tCircuit = owner ? graph.circuitByTestNuid.get(owner.nuid) : undefined;
        if (tCircuit) selectedCircuitIds.add(tCircuit);
      }
      const impactedCount = impactedSourceNuids.size;
      const impactedOtherCount = impactedCount - 1;
      if (impactedOtherCount > 0 && impactedCount * 100 > totalSourceFiles * hubThresholdPct) {
        const pct = Math.round((impactedCount * 100) / totalSourceFiles);
        reasons.add(`HUB_BLAST_RADIUS:${displayPath || owningMod.title}(${pct}%>${hubThresholdPct}%)`);
      }
    }
  }

  // Escalate when reached circuit fanout exceeds hubThresholdPct across a multi-circuit repo.
  if (
    graph.allCircuits.length >= 4 &&
    selectedCircuitIds.size * 100 > graph.allCircuits.length * hubThresholdPct
  ) {
    const pct = Math.round((selectedCircuitIds.size * 100) / graph.allCircuits.length);
    reasons.add(`HUB_BLAST_RADIUS:circuits(${pct}%>${hubThresholdPct}%)`);
  }

  const sortedReasons = Array.from(reasons).sort(compareCodeUnit);
  const escalatedToMaster = sortedReasons.length > 0;
  const mode: BreakerPlanSuccess['mode'] = escalatedToMaster
    ? 'MAIN_BUS_ESCALATION'
    : rawChanged.length === 0
      ? 'NO_CHANGES'
      : 'PARTIAL_CIRCUITS';

  const baseSelectedCircuits = escalatedToMaster
    ? graph.allCircuits
    : graph.allCircuits.filter((c) => selectedCircuitIds.has(c.id));

  // --- Huginn Deep-Trace: Physarum Slime Mold arteries + strictly directed A* proof chains + D* Lite cache ---
  const originMods: CoreCardRecord[] = [];
  const seenOrigins = new Set<string>();
  for (const r of resolvedInputs) {
    const card = graph.cardsByNuid.get(r.nuid);
    const owner = card ? (graph.owningModByNuid.get(card.nuid) ?? (isModCard(card) ? card : undefined)) : undefined;
    if (owner && !seenOrigins.has(owner.nuid)) {
      seenOrigins.add(owner.nuid);
      originMods.push(owner);
    }
  }

  let huginn: GjallarhornHuginnReport;
  let selectedCircuits = baseSelectedCircuits;
  if (originMods.length === 0) {
    huginn = {
      proofChains: [],
      physarumVeins: 0,
      physarumBrittleEdges: 0,
      physarumCohesionMilli: 0,
      dstarCacheHits: 0,
      dstarIncrementalExpansions: 0,
      dstarReroutedCount: 0,
    };
  } else {
  const originModNuidSet = new Set(originMods.map((m) => m.nuid));

  const MAX_PHYSARUM_EDGES = 600;
  const hNodes = new Map<string, HuginnPathNode>();
  const hModDegree = new Map<string, number>();
  const directedPairKey = (fromNuid: string, toNuid: string): string => `${fromNuid}=>${toNuid}`;
  const hEdgeMap = new Map<string, HuginnPathEdge>();

  const testModNuids = new Set(graph.testModCards.map((c) => c.nuid));
  const testModByPath = new Map<string, CoreCardRecord>();
  for (const tCard of graph.testModCards) {
    const fp = readCardFilePath(tCard);
    if (fp) testModByPath.set(fp, tCard);
  }

  for (const link of world.links) {
    if (link.isSecret && obsCtx.role !== 'creator') continue;
    if (
      link.relationshipType === 'mentioned_in' ||
      link.relationshipType === 'part_of' ||
      link.relationshipType === 'exports' ||
      link.relationshipType === 'defines'
    ) {
      continue;
    }
    const ownerA = graph.owningModByNuid.get(link.sourceNuid); // Consumer
    const ownerB = graph.owningModByNuid.get(link.targetNuid); // Provider
    if (!ownerA || !ownerB || ownerA.nuid === ownerB.nuid) continue;
    if (link.relationshipType === 'barrel_via' && !originModNuidSet.has(ownerB.nuid)) continue;
    // Orient strictly Provider -> Consumer for causal impact proof chains.
    const src = ownerB.nuid;
    const tgt = ownerA.nuid;
    const key = directedPairKey(src, tgt);
    if (hEdgeMap.has(key)) continue;
    const edgeId = `hg_${key}`;
    hEdgeMap.set(key, {
      id: edgeId,
      source: src,
      target: tgt,
      relationshipType: link.relationshipType || 'depends_on',
      direction: link.direction === 'bidirectional' ? 'bidirectional' : 'forward',
      baseWeight: link.relationshipType === 'calls' ? 0.8 : 1.0,
      conductivity: 1.0,
      prerequisites: [],
      isBlocked: false,
    });
    hModDegree.set(src, (hModDegree.get(src) ?? 0) + 1);
    hModDegree.set(tgt, (hModDegree.get(tgt) ?? 0) + 1);
  }

  const allModCards = [...graph.sourceModCards, ...graph.testModCards].sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
  for (const mCard of allModCards) {
    const deg = hModDegree.get(mCard.nuid) ?? 0;
    const degTag = deg >= 6 ? 'hub-artery' : deg >= 3 ? 'branch-artery' : deg >= 1 ? 'leaf-node' : 'isolated';
    const tags = [
      'mod',
      degTag,
      ...(deg >= 3 ? ['connected'] : []),
      ...(testModNuids.has(mCard.nuid) ? ['test-file'] : []),
      ...(readDynamicReasons(mCard).length > 0 ? ['dynamic-suspect'] : []),
    ];
    hNodes.set(mCard.nuid, {
      id: mCard.nuid,
      nuid: mCard.nuid,
      title: readCardFilePath(mCard) || mCard.title,
      sigType: 'MOD',
      tags,
    });
  }

  const hEdges = Array.from(hEdgeMap.entries())
    .sort(([a], [b]) => compareCodeUnit(a, b))
    .map(([, edge]) => edge);

  const physarumEdges = hEdges.slice(0, MAX_PHYSARUM_EDGES);
  let physarumVeins = 0;
  let physarumBrittleEdges = 0;
  let physarumCohesionMilli = 0;
  if (hNodes.size > 0 && physarumEdges.length > 0) {
    const pReport = huginnNavigator.computePhysarumConductivities(hNodes, physarumEdges, 10);
    physarumVeins = pReport.highTrafficVeins.length;
    physarumBrittleEdges = pReport.brittleEdges.length;
    physarumCohesionMilli = Math.round(pReport.globalNetworkCohesion * 1000);
    for (const edge of hEdges) {
      const cond = pReport.edgeConductivities[edge.id];
      if (typeof cond === 'number' && Number.isFinite(cond)) {
        edge.conductivity = cond;
      }
    }
  }

  if (routeCache) {
    for (const [key, edge] of hEdgeMap.entries()) {
      routeCache.edgeIdByEndpoints.set(key, edge.id);
    }
  }

  const bestChainByCircuit = new Map<string, GjallarhornProofChain>();
  let dstarCacheHits = 0;
  let dstarIncrementalExpansions = 0;
  let dstarReroutedCount = 0;
  const maxEvalCircuits = escalatedToMaster ? 8 : 16;
  const evalCircuits = baseSelectedCircuits.slice(0, maxEvalCircuits);

  const normalizedUpdates = (options.edgeUpdates ?? []).flatMap((upd) => {
    const modA = graph.modByPath.get(normalizeRepoPath(upd.sourcePath));
    const modB = graph.modByPath.get(normalizeRepoPath(upd.targetPath));
    if (!modA || !modB) return [];
    const keyFwd = directedPairKey(modA.nuid, modB.nuid);
    const keyRev = directedPairKey(modB.nuid, modA.nuid);
    const edgeId =
      routeCache?.edgeIdByEndpoints.get(keyFwd) ??
      hEdgeMap.get(keyFwd)?.id ??
      routeCache?.edgeIdByEndpoints.get(keyRev) ??
      hEdgeMap.get(keyRev)?.id;
    if (!edgeId) return [];
    return [{ edgeId, isBlocked: upd.isBlocked, newWeight: upd.newWeight ?? 1.0 }];
  });

  for (const origin of originMods) {
    for (const circuit of evalCircuits) {
      for (const tf of circuit.testFiles) {
        const target = testModByPath.get(normalizeRepoPath(tf));
        if (!target || !hNodes.has(target.nuid)) continue;

        let found = false;
        let pathNuids: string[] = [];
        let totalCost = 0;
        let bottlenecks: string[] = [];

        if (routeCache) {
          const cacheKey = `${origin.nuid}=>${target.nuid}`;
          const existingSession = routeCache.sessions.get(cacheKey);
          if (existingSession) {
            dstarCacheHits += 1;
            const prevPath = existingSession.getCurrentPath(0).pathNuids;
            if (normalizedUpdates.length > 0) {
              let lastRes = existingSession.getCurrentPath(0);
              for (const u of normalizedUpdates) {
                const rep = existingSession.updateEdgeCost(u.edgeId, u.isBlocked, u.newWeight);
                dstarIncrementalExpansions += rep.nodesExpandedThisRepair;
                lastRes = rep;
              }
              found = lastRes.found;
              pathNuids = lastRes.pathNuids;
              totalCost = lastRes.totalCost;
              bottlenecks = lastRes.causalBottlenecks;
              if (
                pathNuids.length !== prevPath.length ||
                pathNuids.some((id, idx) => id !== prevPath[idx])
              ) {
                dstarReroutedCount += 1;
              }
            } else {
              const cur = existingSession.getCurrentPath(0);
              found = cur.found;
              pathNuids = cur.pathNuids;
              totalCost = cur.totalCost;
              bottlenecks = cur.causalBottlenecks;
            }
          } else {
            const planner = huginnNavigator.createDStarLiteSession(
              origin.nuid,
              target.nuid,
              hNodes,
              hEdges,
              { biasPreset: 'direct' },
            );
            routeCache.sessions.set(cacheKey, planner);
            const cur = planner.getCurrentPath();
            found = cur.found;
            pathNuids = cur.pathNuids;
            totalCost = cur.totalCost;
            bottlenecks = cur.causalBottlenecks;
          }
        } else {
          const astar = huginnNavigator.findLorePath(
            origin.nuid,
            target.nuid,
            hNodes,
            hEdges,
            { biasPreset: 'direct' },
          );
          found = astar.found;
          pathNuids = astar.pathNuids;
          totalCost = astar.totalCost;
          bottlenecks = astar.causalBottlenecks;
        }

        if (!found) continue;
        const hops = Math.max(0, pathNuids.length - 1);
        const totalCostMilli = Math.round(totalCost * 1000);
        const chain: GjallarhornProofChain = {
          circuitId: circuit.id,
          fromPath: readCardFilePath(origin) || origin.title,
          toTestFile: tf,
          hops,
          totalCostMilli,
          chain: pathNuids.map((nid) => hNodes.get(nid)?.title ?? nid),
          bottlenecks: bottlenecks.map((nid) => hNodes.get(nid)?.title ?? nid),
        };
        const prev = bestChainByCircuit.get(circuit.id);
        if (
          !prev ||
          chain.totalCostMilli < prev.totalCostMilli ||
          (chain.totalCostMilli === prev.totalCostMilli && chain.hops < prev.hops) ||
          (chain.totalCostMilli === prev.totalCostMilli &&
            chain.hops === prev.hops &&
            compareCodeUnit(chain.toTestFile, prev.toTestFile) < 0)
        ) {
          bestChainByCircuit.set(circuit.id, chain);
        }
      }
    }
  }

  const proofChains = Array.from(bestChainByCircuit.values()).sort((a, b) => {
    if (a.totalCostMilli !== b.totalCostMilli) return a.totalCostMilli - b.totalCostMilli;
    if (a.hops !== b.hops) return a.hops - b.hops;
    return compareCodeUnit(a.circuitId, b.circuitId);
  });

  // Fail-fast ordering for partial runs: shortest/cheapest A* proof chain first, never dropping a circuit.
  selectedCircuits = escalatedToMaster
    ? baseSelectedCircuits
    : [...baseSelectedCircuits].sort((a, b) => {
        const ca = bestChainByCircuit.get(a.id);
        const cb = bestChainByCircuit.get(b.id);
        const costA = ca ? ca.totalCostMilli : Number.MAX_SAFE_INTEGER;
        const costB = cb ? cb.totalCostMilli : Number.MAX_SAFE_INTEGER;
        if (costA !== costB) return costA - costB;
        const hopA = ca ? ca.hops : Number.MAX_SAFE_INTEGER;
        const hopB = cb ? cb.hops : Number.MAX_SAFE_INTEGER;
        if (hopA !== hopB) return hopA - hopB;
        return compareCodeUnit(a.id, b.id);
      });

  huginn = {
    proofChains,
    physarumVeins,
    physarumBrittleEdges,
    physarumCohesionMilli,
    dstarCacheHits,
    dstarIncrementalExpansions,
    dstarReroutedCount,
  };
  }

  const triage = triageFromGraph(
    world,
    obsCtx,
    graph,
    options.failingSymbols ?? [],
    options.limit ?? 3,
    getEpIdx(),
  );

  const partialPlan: BreakerPlanSuccess = {
    ok: true,
    mode,
    escalatedToMaster,
    masterCircuit: 'M0:master',
    reasons: sortedReasons,
    selectedCircuits,
    allCircuits: graph.allCircuits,
    impactedFiles: Array.from(impactedFileSet).sort(compareCodeUnit),
    resolvedInputs,
    coverage,
    hubThresholdPct,
    triage,
    huginn,
    lotoFooter: LOTO_STALE_FOOTER,
    receipt: '',
    packageJsonVerdicts: [...packageJsonVerdicts].sort((a, b) => compareCodeUnit(a.path, b.path)),
  };

  return {
    ...partialPlan,
    receipt: formatGjallarhornReceipt({ plan: partialPlan }),
  };
}
