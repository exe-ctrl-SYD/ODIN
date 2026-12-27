// @target: /packages/mcp/src/gjallarhorn.ts | @lang: typescript | @theory: Deterministic Impact Analysis & Fail-Closed Main Bus Escalation
// @intent: Gjallarhorn — zero-config, repo-agnostic Auto-Breaker Board planner, next_best_clue failure triage helper, and compact LOTO receipt formatter operating strictly on Heimdall-visible AST-Ear graphs.

import {
  buildEpistemicWorldIndex,
  compareCodeUnit,
  createInfluenceFieldSet,
  diffuseChannel,
  filterCardForObserver,
  isColdStorageCard,
  nextBestClue,
  seedChannel,
  type BlindClueProbe,
  type CluePickerCandidate,
  type CoreCardRecord,
  type CoreWorldState,
  type CsrGraph,
  type ReadObserverContext,
} from '@workspace/core';
import {
  isKvasirRefAmbiguous,
  kvasirResolveCardRef,
  normalizeRepoPath,
  toAsciiLower,
  type KvasirCandidateSummary,
} from './kvasir';

export const GJALLARHORN_CODENAME = 'Gjallarhorn';

export const DEFAULT_HUB_THRESHOLD_PCT = 30;
export const LOTO_STALE_FOOTER = 'MASTER CHECK: STALE — required before commit/PR';
export const LOTO_VERIFIED_FOOTER = 'MASTER CHECK: VERIFIED (M0:master PASS)';

const GENERIC_TEST_FILE_RE =
  /(?:^|\/)(?:__tests__\/.*|[^/]+\.(?:test|spec)\.[a-z0-9]+|[^/]+_test\.[a-z0-9]+|test_[^/]+\.[a-z0-9]+)$/i;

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
  }[];
  readonly coverage: BreakerCoverage;
  readonly hubThresholdPct: number;
  readonly triage: readonly BreakerTriageSuggestion[];
  readonly lotoFooter: string;
  readonly receipt: string;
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
  for (const prefix of CONFIG_PREFIXES) {
    if (base.startsWith(prefix)) return true;
  }
  return false;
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
    .replace(/_test$/i, '')
    .replace(/^test_/i, '');
  return stripped || noExt || 'suite';
}

function deriveCircuitId(filePath: string): string {
  const norm = normalizeRepoPath(filePath);
  const parts = norm.split('/').filter(Boolean);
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
  readonly csr: CsrGraph;
  readonly testModCards: CoreCardRecord[];
  readonly sourceModCards: CoreCardRecord[];
  readonly allCircuits: BreakerCircuit[];
  readonly circuitByTestNuid: Map<string, string>;
  readonly circuitsBySourceNuid: Map<string, Set<string>>;
}

function buildVisibleBreakerGraph(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  manifest?: BreakerManifest,
): VisibleGraph {
  const epIdx = buildEpistemicWorldIndex(world);
  const includeCold = obsCtx.role === 'creator';
  const cardsByNuid = new Map<string, CoreCardRecord>();
  const modByPath = new Map<string, CoreCardRecord>();
  const testPathsFromSymbols = new Set<string>();

  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted) continue;
    if (!includeCold && isColdStorageCard(raw)) continue;
    const vis = filterCardForObserver(world, raw, obsCtx, epIdx);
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
  const nodeIds = Array.from(cardsByNuid.keys()).sort(compareCodeUnit);
  const nodeToId = new Map<string, number>();
  for (let i = 0; i < nodeIds.length; i += 1) nodeToId.set(nodeIds[i], i);

  const dirEdges: Array<[number, number, number]> = [];
  const pushAdj = (map: Map<string, string[]>, from: string, to: string): void => {
    let list = map.get(from);
    if (!list) {
      list = [];
      map.set(from, list);
    }
    list.push(to);
  };

  // Connect symbols to their owning MOD card so symbol edits always propagate cleanly.
  for (const [nuid, mod] of owningModByNuid.entries()) {
    if (nuid === mod.nuid) continue;
    const u = nodeToId.get(nuid);
    const v = nodeToId.get(mod.nuid);
    if (u === undefined || v === undefined) continue;
    pushAdj(forwardAdj, nuid, mod.nuid);
    pushAdj(reverseAdj, mod.nuid, nuid);
    dirEdges.push([u, v, 1000]);
    dirEdges.push([v, u, 1000]);
  }

  for (const link of world.links) {
    if (link.isSecret && obsCtx.role !== 'creator') continue;
    if (link.relationshipType === 'mentioned_in' || link.relationshipType === 'part_of') continue;
    if (!cardsByNuid.has(link.sourceNuid) || !cardsByNuid.has(link.targetNuid)) continue;
    const u = nodeToId.get(link.sourceNuid);
    const v = nodeToId.get(link.targetNuid);
    if (u === undefined || v === undefined) continue;

    pushAdj(forwardAdj, link.sourceNuid, link.targetNuid);
    pushAdj(reverseAdj, link.targetNuid, link.sourceNuid);
    if (link.direction === 'bidirectional') {
      pushAdj(forwardAdj, link.targetNuid, link.sourceNuid);
      pushAdj(reverseAdj, link.sourceNuid, link.targetNuid);
    }

    const fwdWeight = link.relationshipType === 'calls' ? 600 : 400;
    const revWeight = link.relationshipType === 'calls' ? 1000 : 500;
    dirEdges.push([u, v, fwdWeight]);
    dirEdges.push([v, u, revWeight]);
  }

  const n = nodeIds.length;
  const rowOffsets = new Int32Array(n + 1);
  for (const [u] of dirEdges) rowOffsets[u + 1] += 1;
  for (let i = 1; i <= n; i += 1) rowOffsets[i] += rowOffsets[i - 1];
  const colIndices = new Int32Array(dirEdges.length);
  const edgeWeightsMilli = new Int32Array(dirEdges.length);
  const writePos = new Int32Array(rowOffsets);
  for (const [u, v, w] of dirEdges) {
    const p = writePos[u]++;
    colIndices[p] = v;
    edgeWeightsMilli[p] = w;
  }
  const csr: CsrGraph = {
    nodeCount: n,
    edgeCount: dirEdges.length,
    rowOffsets,
    colIndices,
    edgeWeightsMilli,
    idToNode: nodeIds,
    nodeToId,
  };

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

  // Map each visible source MOD card to all test circuits that can reach it forward.
  const circuitsBySourceNuid = new Map<string, Set<string>>();
  for (const tCard of testModCards) {
    const cId = circuitByTestNuid.get(tCard.nuid);
    if (!cId) continue;
    const visited = new Set<string>([tCard.nuid]);
    const queue: string[] = [tCard.nuid];
    // Seed any visible symbol cards owned by this test module so `tests` edges count.
    for (const [symNuid, mod] of owningModByNuid.entries()) {
      if (mod.nuid === tCard.nuid && !visited.has(symNuid)) {
        visited.add(symNuid);
        queue.push(symNuid);
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curMod = owningModByNuid.get(cur);
      if (curMod && curMod.nuid !== tCard.nuid && !isTestModCard(curMod, testPathsFromSymbols)) {
        let set = circuitsBySourceNuid.get(curMod.nuid);
        if (!set) {
          set = new Set();
          circuitsBySourceNuid.set(curMod.nuid, set);
        }
        set.add(cId);
      }
      const nexts = forwardAdj.get(cur);
      if (!nexts) continue;
      for (const nxt of nexts) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
  }

  return {
    cardsByNuid,
    modByPath,
    owningModByNuid,
    forwardAdj,
    reverseAdj,
    csr,
    testModCards,
    sourceModCards,
    allCircuits,
    circuitByTestNuid,
    circuitsBySourceNuid,
  };
}

function triageFromGraph(
  world: CoreWorldState,
  obsCtx: ReadObserverContext,
  graph: VisibleGraph,
  failingSymbols: readonly string[],
  limit = 3,
): BreakerTriageSuggestion[] {
  if (failingSymbols.length === 0) return [];
  const resolved: CoreCardRecord[] = [];
  const seen = new Set<string>();
  const epIdx = buildEpistemicWorldIndex(world);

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
  const graph = buildVisibleBreakerGraph(world, obsCtx, options.manifest);
  const totalSourceFiles = graph.sourceModCards.length;
  let mappedFiles = 0;
  for (const sCard of graph.sourceModCards) {
    if ((graph.circuitsBySourceNuid.get(sCard.nuid)?.size ?? 0) > 0) {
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

  const epIdx = buildEpistemicWorldIndex(world);
  const reasons = new Set<string>();
  const selectedCircuitIds = new Set<string>();
  const impactedFileSet = new Set<string>();
  const resolvedInputs: Array<{
    input: string;
    nuid: string;
    title: string;
    filePath?: string;
    matchedBy: string;
  }> = [];

  const rawChanged = (options.changedPaths ?? [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);

  if (graph.testModCards.length === 0) {
    reasons.add('TESTS_NOT_INDEXED');
  }

  for (const rawRef of rawChanged) {
    if (isMainBusConfigPath(rawRef)) {
      reasons.add(`CONFIG_FILE:${normalizeRepoPath(rawRef)}`);
      continue;
    }

    const res = kvasirResolveCardRef(world, rawRef, obsCtx, { epistemicIndex: epIdx });
    if (isKvasirRefAmbiguous(res)) {
      return {
        ok: false,
        error: 'ambiguous_ref',
        ref: rawRef,
        candidates: res.candidates,
      };
    }

    if (!res.ok) {
      reasons.add(`UNMAPPED_ORPHAN:${normalizeRepoPath(rawRef)}`);
      continue;
    }

    const card = res.card;
    const owningMod = graph.owningModByNuid.get(card.nuid) ?? (isModCard(card) ? card : undefined);
    const displayPath = owningMod ? readCardFilePath(owningMod) : readCardFilePath(card);
    resolvedInputs.push({
      input: rawRef,
      nuid: card.nuid,
      title: card.title,
      ...(displayPath ? { filePath: displayPath } : {}),
      matchedBy: res.matchedBy,
    });

    if (!owningMod) {
      reasons.add(`UNMAPPED_ORPHAN:${normalizeRepoPath(rawRef)}`);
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

    // Reachable circuits for non-test source MOD card.
    const reachableCircuits = graph.circuitsBySourceNuid.get(owningMod.nuid);
    if (!reachableCircuits || reachableCircuits.size === 0) {
      if (graph.testModCards.length > 0) {
        reasons.add(`UNMAPPED_ORPHAN:${displayPath || owningMod.title}`);
      }
    } else {
      for (const cId of reachableCircuits) selectedCircuitIds.add(cId);
    }

    // CSR blast_radius diffusion for hub escalation (>30% of visible indexed source files).
    const seedIdx = graph.csr.nodeToId.get(owningMod.nuid);
    if (seedIdx !== undefined && totalSourceFiles > 0) {
      const fields = createInfluenceFieldSet(graph.csr.nodeCount);
      seedChannel(fields, 'blast_radius', [{ nodeIdx: seedIdx, valueMilli: 1000 }], { clearFirst: true });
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

  const selectedCircuits = escalatedToMaster
    ? graph.allCircuits
    : graph.allCircuits.filter((c) => selectedCircuitIds.has(c.id));

  const triage = triageFromGraph(
    world,
    obsCtx,
    graph,
    options.failingSymbols ?? [],
    options.limit ?? 3,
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
    lotoFooter: LOTO_STALE_FOOTER,
    receipt: '',
  };

  return {
    ...partialPlan,
    receipt: formatGjallarhornReceipt({ plan: partialPlan }),
  };
}
