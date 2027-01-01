// @target: /packages/mcp/src/tools/pantheonTools.ts | @lang: typescript | @theory: Neuro-Cognitive Exocortex & Symbolic Tooling
// @intent: Implement Odin MCP Pantheon tools #1-#7 (odin_huginn, odin_muninn, odin_mimir, odin_yggdrasil, odin_lorescript, odin_norn, odin_valkyrie) under Strict Box-and-Lid, Heimdall ceiling clamping, and Two-Stage Crucible flight recording.

import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  CognitiveSymbolTable,
  FactArena,
  FactKind,
  LORESCRIPT_V5_GBNF_GRAMMAR,
  NEUTRAL_TEST_WORD_TABLES,
  TBD_SENTINEL,
  answerQuestionFromPassages,
  applyDataJitsuShield,
  buildCanonicalTaskFields,
  buildDirectedGraphIndexFromCoreWorld,
  buildEpistemicWorldIndex,
  buildEvidencePacket,
  buildOpCallGbnfGrammar,
  buildTaskHtnPlan,
  buildWakeUpActionQueueFromWorld,
  captureDeterministicTurnTrace,
  checkClaimContradictions,
  clampWakeUpQueueLimit,
  classifyTaskMode,
  compareCodeUnit,
  compileAfferentSensoryFrame,
  compileLoreScriptHtnTasks,
  compileLoreScriptProgram,
  compileUnifiedLoreScriptBundle,
  createCoreDrives,
  createMcpToolDispatcher,
  createTagBehaviorRegistryForPacks,
  deduplicateHorizonByCmi,
  detectTaskScopeSignals,
  evaluateLoreScript,
  evaluateUnifiedSmartActions,
  executeCatalogueOp,
  executeLoreGraphQuery,
  extractClaimsFromPassages,
  filterCardForObserver,
  getDomainGeneralGapQuestion,
  isAuthorUnfilteredRole,
  isCardHeimdallBoundaryRestricted,
  isLegacyTabletopQuestionText,
  isTaskCardRecord,
  loadWorldIntoArena,
  normalizeLexicalPos,
  normalizeTaskCardView,
  parseCognitiveLidQueryDirective,
  parseLoreScriptQueryDirective,
  parseRuneContext,
  planCoreNarrativeFromDrives,
  planHtnTask,
  rankByHybridRelevance,
  readInferredTagsFromCard,
  renderTaskLoreScriptBlock,
  resolveActionSafetyMeta,
  resolvePantheonOrganToggles,
  validateLmProposalAgainstProprioception,
  validateLoreScriptV5AgainstGbnf,
  type BoundaryState,
  type ContextPurpose,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreNodeBoundary,
  type CoreWorldState,
  type EpistemicWorldIndex,
  type LoreContextEdge,
  type LoreContextNode,
  type LoreMemoryReference,
  type ObserverRole,
  type OdinCatalogueOpName,
  type ReasoningPassageInput,
  type RuneGapEntry,
  type RuneNextProbe,
  type RunePacketPassageItem,
} from '@workspace/core';
import { executeHeadlessTaskStep } from '../taskExecutor';
import { restoreCanon, snapshotCanon } from '../canonSnapshot';
import { ingestStoredPassage } from '../passageIngest';
import {
  applyHeimdallRoleMask,
  buildRuneContextDeltaPacket,
  computeDynamicZoomWithNovelty,
  evaluateAndStageProposal,
  getSessionPacketState,
  listStagedProposals,
  recordSessionContextSnapshot,
  recordSessionEnvelopeDigest,
  serializeMcpContextPacket,
} from '../packetSerializer';
import {
  FENSALIR_SHADOW_SIDECAR_FILENAME,
  extractSingleFileWithVor,
  isDerivedCartridgeCard,
  isVorSupportedSourcePath,
  runVarDoctor,
  type MountedCartridgeRecord,
} from '@workspace/core-store-json';
import {
  analyzeLargeProseInChunks,
  computeCompressionMetrics,
  estimateTokenCount,
  extractCompoundConceptCandidates,
  realizeEvidencePacket,
  scanAndMaskEmbeddedCodeBlocks,
} from '@workspace/linguistics';
import {
  brynhildrAuditConcept,
  cherryPickBranchToCanon,
  runHypothesisTournament,
  runSpeculativeSwarm,
  runValkyrieFork,
  sigrunVerifyConcept,
  type ConceptProposal,
  type SubAgentStrategy,
} from '@workspace/swarm';
import {
  ROOT_ANCHOR_NUID,
  formatDirectionalLinkArrow,
  getCardCategoryLabel,
  getCardSummary,
  getDefaultTemplateIdSafe,
  inferCardSigSafe,
  isTransientCartridgeBoxCard,
  normalizeMcpAxis,
  getWorldAdjacencyEpoch,
  normalizeMcpDirection,
  type OdinMcpSession,
} from '../headlessSession';
import {
  isValkyrieDoCalculusFailure,
  scoreMuninnInformationBottleneck,
  runValkyrieDoCalculusAce,
} from '../valkyrieDiamonds';
import {
  isHelheimPagingFailure,
  runHelheimPagingAction,
  runRatatoskrMyceliumRebalance,
} from '../gladsheimBlackboard';
import { scanVisibleProseWhispers } from '../idleSleep';
import {
  formatKvasirRefError,
  isKvasirRefAmbiguous,
  isKvasirRefFailure,
  type KvasirResolutionFailure,
} from '../kvasir';
import type { McpToolDefinition, McpToolResult } from '../protocol';
import { READ_ONLY_SAFE_TOOLS, canDirectlyCommitCanon, resolveEffectiveObserver } from '../security';
import { HLIDSKJALF_UI_URI } from '../uiApp';

const SPECIALIST_TOOL_NAMES = [
  'odin_yggdrasil',
  'odin_lorescript',
  'odin_norn',
  'odin_valkyrie',
  'odin_synthesis',
  'odin_cortex',
  'odin_crucible',
] as const;

const SOURCE_BASELINE_EXT_RE = /\.(?:ts|tsx|js|mjs|cjs)$/i;
const SOURCE_BASELINE_DENY_RE = /(?:^|\/)(?:node_modules|dist|\.git)(?:\/|$)/i;

function isAstIndexedCodeCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  if (sig === 'MOD' || sig === 'TEC') return true;
  return (card.tags ?? []).includes('ast-ear');
}

function readCardRepoPath(card: CoreCardRecord): string {
  const fp = card.fields?.file_path;
  if (typeof fp === 'string' && fp.trim()) return fp.trim().replace(/\\/g, '/');
  const sf = card.fields?.source_file;
  if (typeof sf === 'string' && sf.trim()) return sf.trim().replace(/\\/g, '/');
  return '';
}

export function listOdinRepoRootCandidates(): string[] {
  const roots = [process.cwd()];
  const envRoot = typeof process.env.ODIN_REPO_ROOT === 'string' ? process.env.ODIN_REPO_ROOT.trim() : '';
  if (envRoot) roots.push(envRoot);
  return roots;
}

export function resolveOdinRepoRoot(explicitRoot?: string): string {
  if (explicitRoot && explicitRoot.trim()) return path.resolve(explicitRoot.trim());
  const roots = listOdinRepoRootCandidates();
  const envRoot = roots.length > 1 ? roots[roots.length - 1] : '';
  if (envRoot) return path.resolve(envRoot);
  return path.resolve(roots[0] ?? process.cwd());
}

function tryReadOwningSourceFile(relPath: string): string | null {
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!norm || !SOURCE_BASELINE_EXT_RE.test(norm) || SOURCE_BASELINE_DENY_RE.test(norm)) return null;
  if (norm.includes('..')) return null;
  const roots = listOdinRepoRootCandidates();
  for (const root of roots) {
    const abs = path.resolve(root, norm);
    const rootAbs = path.resolve(root);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) continue;
    try {
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      return fs.readFileSync(abs, 'utf8');
    } catch {
      // try next root
    }
  }
  return null;
}

function resolveOwningSourceFileBaseline(
  session: OdinMcpSession,
  world: CoreWorldState,
  focalCard: CoreCardRecord,
  observer: string,
  role: ObserverRole,
): { text: string; kind: 'owning_source_file' | 'owning_module_cards'; filePath: string } | null {
  if (!isAstIndexedCodeCard(focalCard)) return null;
  const filePath = readCardRepoPath(focalCard);
  if (!filePath) return null;
  const disk = tryReadOwningSourceFile(filePath);
  if (disk && disk.trim()) {
    return { text: disk, kind: 'owning_source_file', filePath };
  }
  const parts: string[] = [];
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (readCardRepoPath(card) !== filePath) continue;
    const body = session.readCardBoxContent(card, observer, role).trim();
    if (body) parts.push(body);
  }
  if (parts.length === 0) return null;
  return { text: parts.join('\n\n'), kind: 'owning_module_cards', filePath };
}

function makeToolResult(
  text: string,
  structured: Record<string, unknown>,
  isError = false,
): McpToolResult {
  return {
    content: [{ type: 'text', text }],
    structuredContent: structured,
    ...(isError ? { isError: true } : {}),
  };
}

const adjacencyCache = new WeakMap<
  CoreWorldState,
  {
    epoch: number;
    linkCount: number;
    cardCount: number;
    changeCount: number;
    out: Map<string, CoreLinkRecord[]>;
    inc: Map<string, CoreLinkRecord[]>;
    childrenByParent: Map<string, string[]>;
  }
>();

export function getWorldAdjacencyIndex(world: CoreWorldState) {
  const epoch = getWorldAdjacencyEpoch(world);
  const cached = adjacencyCache.get(world);
  if (
    cached &&
    cached.epoch === epoch &&
    cached.linkCount === world.links.length &&
    cached.cardCount === world.cards.size &&
    cached.changeCount === world.changes.length
  ) {
    return cached;
  }
  const out = new Map<string, CoreLinkRecord[]>();
  const inc = new Map<string, CoreLinkRecord[]>();
  const childrenByParent = new Map<string, string[]>();

  for (const l of world.links) {
    let oList = out.get(l.sourceNuid);
    if (!oList) {
      oList = [];
      out.set(l.sourceNuid, oList);
    }
    oList.push(l);

    let iList = inc.get(l.targetNuid);
    if (!iList) {
      iList = [];
      inc.set(l.targetNuid, iList);
    }
    iList.push(l);
  }

  for (const c of world.cards.values()) {
    if (!c || c.deleted || !c.parentPlaceNuid) continue;
    let pList = childrenByParent.get(c.parentPlaceNuid);
    if (!pList) {
      pList = [];
      childrenByParent.set(c.parentPlaceNuid, pList);
    }
    pList.push(c.nuid);
  }

  const built = {
    epoch,
    linkCount: world.links.length,
    cardCount: world.cards.size,
    changeCount: world.changes.length,
    out,
    inc,
    childrenByParent,
  };
  adjacencyCache.set(world, built);
  return built;
}

export interface WorldAdjacencySlice {
  out: Map<string, CoreLinkRecord[]>;
  inc: Map<string, CoreLinkRecord[]>;
  childrenByParent: Map<string, string[]>;
}

/**
 * Returns adjacency slices for `targetNuids` without building or pinning a full
 * world adjacency cache on large workspaces (>= 2,000 cards).
 */
export function getAdjacencyForBatch(
  world: CoreWorldState,
  targetNuids: ReadonlySet<string>,
): WorldAdjacencySlice {
  const epoch = getWorldAdjacencyEpoch(world);
  const cached = adjacencyCache.get(world);
  if (
    cached &&
    cached.epoch === epoch &&
    cached.linkCount === world.links.length &&
    cached.cardCount === world.cards.size &&
    cached.changeCount === world.changes.length
  ) {
    return cached;
  }
  if (world.cards.size < 2_000) {
    return getWorldAdjacencyIndex(world);
  }
  const out = new Map<string, CoreLinkRecord[]>();
  const inc = new Map<string, CoreLinkRecord[]>();
  const childrenByParent = new Map<string, string[]>();
  if (targetNuids.size === 0) {
    return { out, inc, childrenByParent };
  }
  for (const l of world.links) {
    if (targetNuids.has(l.sourceNuid)) {
      let oList = out.get(l.sourceNuid);
      if (!oList) {
        oList = [];
        out.set(l.sourceNuid, oList);
      }
      oList.push(l);
    }
    if (targetNuids.has(l.targetNuid)) {
      let iList = inc.get(l.targetNuid);
      if (!iList) {
        iList = [];
        inc.set(l.targetNuid, iList);
      }
      iList.push(l);
    }
  }
  for (const c of world.cards.values()) {
    if (!c || c.deleted || !c.parentPlaceNuid || !targetNuids.has(c.parentPlaceNuid)) continue;
    let pList = childrenByParent.get(c.parentPlaceNuid);
    if (!pList) {
      pList = [];
      childrenByParent.set(c.parentPlaceNuid, pList);
    }
    pList.push(c.nuid);
  }
  return { out, inc, childrenByParent };
}

function getVisibleCardCached(
  world: CoreWorldState,
  nuid: string,
  observer: string,
  role: ObserverRole,
  cache: Map<string, CoreCardRecord | null>,
  epIdx?: EpistemicWorldIndex,
): CoreCardRecord | null {
  if (cache.has(nuid)) return cache.get(nuid) ?? null;
  const raw = world.cards.get(nuid);
  if (!raw || raw.deleted) {
    cache.set(nuid, null);
    return null;
  }
  const vis = filterCardForObserver(
    world,
    raw,
    { observer, role, actingForCreator: role === 'creator' },
    epIdx,
  );
  cache.set(nuid, vis);
  return vis;
}

const ARCHITECTURAL_QUERY_STOPWORDS = new Set([
  'what', 'where', 'when', 'how', 'who', 'why', 'is', 'are', 'the', 'for', 'and',
  'in', 'of', 'to', 'does', 'do', 'did', 'can', 'with', 'about', 'from', 'this',
  'that', 'explain', 'list', 'show', 'tell', 'me', 'all', 'work', 'works', 'defined',
]);

function foldArchitecturalText(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenizeArchitecturalQuery(rawQuery: string): string[] {
  const folded = foldArchitecturalText(rawQuery);
  const rawTokens = folded.split(/[^a-z0-9_]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (tok.length < 2 || ARCHITECTURAL_QUERY_STOPWORDS.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
  }
  return out;
}

function isAstTestCard(card: CoreCardRecord): boolean {
  const tags = Array.isArray(card.tags) ? card.tags : [];
  return tags.includes('test') || String(card.fields?.symbol_kind ?? '') === 'test';
}

function isArchDocCard(card: CoreCardRecord): boolean {
  const tags = Array.isArray(card.tags) ? card.tags : [];
  return card.sig === 'DOC' || card.type === 'DOC' || tags.includes('odin-doc');
}

function isVorCard(card: CoreCardRecord): boolean {
  const tags = Array.isArray(card.tags) ? card.tags : [];
  return tags.includes('ast-ear');
}

function scoreCardForArchitecturalQuery(
  card: CoreCardRecord,
  rawQuery: string,
  foldedTerms: readonly string[],
): { score: number; exactMatch: boolean; isDoc: boolean; isAst: boolean; isTest: boolean } {
  const isTest = isAstTestCard(card);
  const isDoc = isArchDocCard(card);
  const isAst = isVorCard(card);
  const tags = Array.isArray(card.tags) ? card.tags : [];
  const isExported = tags.includes('exported') || card.fields?.exported === true;

  const titleFolded = foldArchitecturalText(card.title);
  const symNameFolded = foldArchitecturalText(typeof card.fields?.symbol_name === 'string' ? card.fields.symbol_name : '');
  const filePathFolded = foldArchitecturalText(typeof card.fields?.file_path === 'string' ? card.fields.file_path : '');
  const headingFolded = foldArchitecturalText(typeof card.fields?.section_heading === 'string' ? card.fields.section_heading : '');
  const summaryFolded = foldArchitecturalText(typeof card.fields?.summary === 'string' ? card.fields.summary : '');
  const docSummaryFolded = foldArchitecturalText(typeof card.fields?.doc_summary === 'string' ? card.fields.doc_summary : '');
  const constTableFolded = foldArchitecturalText(
    typeof card.fields?.const_table_summary === 'string' ? card.fields.const_table_summary : '',
  );
  const baseSlashIdx = filePathFolded.lastIndexOf('/');
  const baseName = baseSlashIdx >= 0 ? filePathFolded.slice(baseSlashIdx + 1) : filePathFolded;
  const dotIdx = baseName.lastIndexOf('.');
  const baseStem = dotIdx > 0 ? baseName.slice(0, dotIdx) : baseName;

  const terms = foldedTerms.length > 0 ? foldedTerms : tokenizeArchitecturalQuery(rawQuery);
  let exactMatch = false;
  let detailScore = 0;
  let matchedAny = false;

  for (const term of terms) {
    if (
      symNameFolded === term ||
      titleFolded === term ||
      titleFolded.startsWith(`${term} (`) ||
      (baseName !== '' && (baseName === term || baseStem === term))
    ) {
      exactMatch = true;
      matchedAny = true;
      detailScore += 1000;
      continue;
    }
    let termHit = false;
    if (titleFolded.includes(term)) { detailScore += 110; termHit = true; }
    if (headingFolded.includes(term)) { detailScore += 100; termHit = true; }
    if (symNameFolded.includes(term)) { detailScore += 90; termHit = true; }
    if (filePathFolded.includes(term)) { detailScore += 75; termHit = true; }
    if (constTableFolded.includes(term)) { detailScore += 70; termHit = true; }
    if (docSummaryFolded.includes(term)) { detailScore += 50; termHit = true; }
    if (summaryFolded.includes(term)) { detailScore += 40; termHit = true; }
    if (termHit) matchedAny = true;
  }

  if (!matchedAny) {
    return { score: 0, exactMatch: false, isDoc, isAst, isTest };
  }

  let score = detailScore;
  if (exactMatch) {
    score += 1000;
    if (isExported) score += 60;
    if (card.sig === 'MOD') score += 40;
  } else if (isDoc) {
    score += 200;
  } else if (isAst && !isTest) {
    score += 120 + (isExported ? 30 : 0);
  }
  if (isTest) {
    score -= 300;
  }
  return { score, exactMatch, isDoc, isAst, isTest };
}

function buildCardCitation(card: CoreCardRecord): string {
  const span = typeof card.fields?.span === 'string' && card.fields.span.trim() ? card.fields.span.trim() : '';
  if (span) return span;
  const filePath = typeof card.fields?.file_path === 'string' && card.fields.file_path.trim()
    ? card.fields.file_path.trim()
    : '';
  const sourceTitle = typeof card.fields?.source_title === 'string' && card.fields.source_title.trim()
    ? card.fields.source_title.trim()
    : '';
  const start = card.fields?.source_start;
  const end = card.fields?.source_end;
  const base = filePath || sourceTitle || card.title;
  if (typeof start === 'number' && Number.isInteger(start) && typeof end === 'number' && Number.isInteger(end)) {
    return `${base}@${start}-${end}`;
  }
  return base;
}

function buildGroundedExcerpt(
  session: OdinMcpSession,
  card: CoreCardRecord,
  observer: string,
  role: ObserverRole,
): { nuid: string; title: string; citation: string; excerpt: string } | null {
  const body = session.readCardBoxContent(card, observer, role).trim();
  const hasConstTable = typeof card.fields?.const_table_summary === 'string' && card.fields.const_table_summary.trim().length > 0;
  const maxLen = hasConstTable ? 1000 : 320;
  const raw = body || String(card.fields?.summary ?? '').trim();
  if (!raw) return null;
  const compact = raw.replace(/\s+/g, ' ').trim();
  const excerpt = compact.length <= maxLen ? compact : `${compact.slice(0, maxLen - 1)}…`;
  return {
    nuid: card.nuid,
    title: card.title,
    citation: buildCardCitation(card),
    excerpt,
  };
}

function formatLidSummaryLine(
  session: OdinMcpSession,
  card: CoreCardRecord,
  observer: string,
  role: ObserverRole,
  shared?: {
    adj?: WorldAdjacencySlice;
    visCache?: Map<string, CoreCardRecord | null>;
    epIdx?: EpistemicWorldIndex;
  },
): {
  line: string;
  lid: Record<string, unknown>;
} | null {
  const world = session.getWorld();
  const adj = shared?.adj ?? getAdjacencyForBatch(world, new Set([card.nuid]));
  const visCache = shared?.visCache ?? new Map<string, CoreCardRecord | null>();
  const obsCtx = { observer, role, actingForCreator: role === 'creator' };
  const epIdx =
    shared?.epIdx ??
    (isAuthorUnfilteredRole(obsCtx) ? undefined : buildEpistemicWorldIndex(world));
  const outLinks = adj.out.get(card.nuid) ?? [];
  const incLinks = adj.inc.get(card.nuid) ?? [];
  let candidateLinks: CoreLinkRecord[];
  if (outLinks.length === 0) {
    candidateLinks = incLinks;
  } else if (incLinks.length === 0) {
    candidateLinks = outLinks;
  } else {
    const seenLinkIds = new Set<string>();
    candidateLinks = [];
    for (const l of outLinks) {
      if (!seenLinkIds.has(l.id)) {
        seenLinkIds.add(l.id);
        candidateLinks.push(l);
      }
    }
    for (const l of incLinks) {
      if (!seenLinkIds.has(l.id)) {
        seenLinkIds.add(l.id);
        candidateLinks.push(l);
      }
    }
  }
  const lidView = session.extractCardLid(card, observer, role, {
    index: epIdx,
    candidateLinks,
  });
  if (!lidView) return null;
  const edges: string[] = [];
  const allowedNeighborRefs = new Set<string>();
  for (const e of lidView.topology.lateralEdges) allowedNeighborRefs.add(e.targetNuid);
  for (const list of Object.values(lidView.topology.childrenByAxis)) {
    for (const r of list ?? []) allowedNeighborRefs.add(r);
  }
  for (const list of Object.values(lidView.topology.parentsByAxis)) {
    for (const r of list ?? []) allowedNeighborRefs.add(r);
  }
  for (const r of lidView.topology.adjacentNodes) allowedNeighborRefs.add(r);
  const canEmitEdgeTo = (otherNuid: string, isSecret?: boolean): boolean => {
    if (role === 'creator') return true;
    if (isSecret) return false;
    return allowedNeighborRefs.has(otherNuid);
  };
  let totalVisibleEdges = 0;

  for (const l of outLinks) {
    if (!canEmitEdgeTo(l.targetNuid, l.isSecret)) continue;
    const tgt = getVisibleCardCached(world, l.targetNuid, observer, role, visCache, epIdx);
    if (tgt) {
      totalVisibleEdges += 1;
      if (edges.length < 8) {
        edges.push(formatDirectionalLinkArrow(card.title, l.relationshipType, tgt.title, l.direction));
      }
    }
  }
  for (const l of incLinks) {
    if (!canEmitEdgeTo(l.sourceNuid, l.isSecret)) continue;
    const src = getVisibleCardCached(world, l.sourceNuid, observer, role, visCache, epIdx);
    if (src) {
      totalVisibleEdges += 1;
      if (edges.length < 8) {
        edges.push(formatDirectionalLinkArrow(src.title, l.relationshipType, card.title, l.direction));
      }
    }
  }

  const boundaryState = lidView.boundary.state;
  const tbdCount = Math.max(lidView.state.unresolvedTbd.length, lidView.boundary.rolledUpTbdCount);
  const isSealedToNonCreator =
    role !== 'creator' && (boundaryState === 'sealed' || boundaryState === 'isolated');

  let topologyForLid = lidView.topology;
  if (!isSealedToNonCreator) {
    const childNuids = adj.childrenByParent.get(card.nuid) ?? [];
    if (childNuids.length > 0) {
      const existingSpatial = lidView.topology.childrenByAxis.spatial ?? [];
      const spatialSet = new Set<string>(existingSpatial);
      const visibleNewChildren: CoreCardRecord[] = [];
      for (const childNuid of childNuids) {
        if (spatialSet.has(childNuid)) continue;
        const childCard = getVisibleCardCached(world, childNuid, observer, role, visCache, epIdx);
        if (!childCard) continue;
        spatialSet.add(childNuid);
        visibleNewChildren.push(childCard);
      }
      if (visibleNewChildren.length > 0) {
        visibleNewChildren.sort((a, b) => a.nuid.localeCompare(b.nuid));
        const mergedSpatial = Array.from(spatialSet).sort((a, b) => a.localeCompare(b));
        topologyForLid = {
          ...lidView.topology,
          childrenByAxis: {
            ...lidView.topology.childrenByAxis,
            spatial: mergedSpatial,
          },
        };
        for (const childCard of visibleNewChildren) {
          totalVisibleEdges += 1;
          if (edges.length < 8) {
            edges.push(formatDirectionalLinkArrow(card.title, 'contains_place', childCard.title, 'forward'));
          }
        }
      }
    }
  }

  const fieldsObj =
    !isSealedToNonCreator && card.fields && typeof card.fields === 'object'
      ? (card.fields as Record<string, unknown>)
      : undefined;
  const answerLabel =
    typeof fieldsObj?.cartridge_answer_label === 'string'
      ? fieldsObj.cartridge_answer_label
      : undefined;
  const cartridgeSubsystemId =
    typeof fieldsObj?.cartridge_subsystem_id === 'string'
      ? fieldsObj.cartridge_subsystem_id
      : undefined;
  const cartridgeBadge = answerLabel
    ? ` [${answerLabel}${cartridgeSubsystemId ? ` | cartridge:${cartridgeSubsystemId}` : ''}]`
    : '';

  const catLabel = getCardCategoryLabel(card);
  const summary = isSealedToNonCreator
    ? String(lidView.boundary.summaryDigest ?? '').trim()
    : getCardSummary(card) || String(lidView.boundary.summaryDigest ?? '').trim();
  const summaryDisplay = summary.length > 240 ? `${summary.slice(0, 239)}…` : summary;
  const overflowSuffix = totalVisibleEdges > edges.length ? ` (+${totalVisibleEdges - edges.length} more)` : '';
  const line = [
    `@LID [[${card.title}]] (${card.nuid}) [${catLabel}] boundary=${boundaryState} tbd=${tbdCount}${cartridgeBadge}`,
    ...(summaryDisplay ? [`  summary: ${summaryDisplay}`] : []),
    ...(edges.length > 0 ? [`  edges: ${edges.join(' ; ')}${overflowSuffix}`] : []),
  ].join('\n');

  let ports =
    fieldsObj?.ports && typeof fieldsObj.ports === 'object' ? fieldsObj.ports : undefined;
  let folders: readonly unknown[] | undefined = Array.isArray(fieldsObj?.folders)
    ? fieldsObj.folders
    : undefined;
  if (
    !ports &&
    fieldsObj?.derived_cartridge_lid === true &&
    fieldsObj?.lid_level === 'L1' &&
    typeof fieldsObj?.subsystem_id === 'string'
  ) {
    const hdr = session.getCartridgeShelf()?.loadLidHeader(fieldsObj.subsystem_id);
    if (hdr) {
      ports = {
        exportedKsyms: hdr.exportedKsyms,
        consumedKsyms: hdr.consumedKsyms,
        kconfigSymbols: hdr.kconfigSymbols,
        syscalls: hdr.syscalls,
        uapiEndpoints: hdr.uapiEndpoints,
        opsTables: hdr.opsTables,
      };
      folders = hdr.folders;
    }
  }

  return {
    line,
    lid: {
      nuid: card.nuid,
      title: card.title,
      sig: card.sig || card.type,
      category: catLabel,
      boundaryState,
      tbdCount,
      totalEdges: totalVisibleEdges,
      summary: summaryDisplay,
      ...(answerLabel ? { answerLabel } : {}),
      ...(cartridgeSubsystemId ? { cartridgeSubsystemId } : {}),
      ...(ports ? { ports } : {}),
      ...(folders ? { folders } : {}),
      pillars: {
        identity: lidView.identity,
        state: lidView.state,
        boundary: lidView.boundary,
        topology: topologyForLid,
        kinetics: lidView.kinetics,
      },
      directionalEdges: edges,
    },
  };
}

export function createCorePantheonTools(session: OdinMcpSession): McpToolDefinition[] {
  // 1. ODIN_HUGINN — Strict Box & Lid + GraphWalks + Side-Pane UI Entrypoint
  const huginnSchema = z.object({
    action: z
      .enum([
        'lid',
        'open',
        'lookup',
        'search',
        'parents',
        'children',
        'bfs',
        'path',
        'relations',
        'who_knows',
        'compare',
        'count',
        'timeline',
        'mount_organ',
        'doctor',
        'trace',
        'ask',
      ])
      .optional()
      .describe('Graph/Lid op (default "lid"). Use "open" for Box prose/Rune.'),
    entity: z.string().optional().describe('Target card title, alias, or NUID.'),
    nuid: z.string().optional(),
    targetEntity: z.string().optional().describe('Destination card title/NUID for path or compare.'),
    query: z.string().optional().describe('Search keyword, tag, or organ name for mount_organ. A multi-word query matches its meaningful words and is ranked. Wrap the query in quotes, or pass exact=true, for one exact phrase.'),
    exact: z.boolean().optional().describe('When true, search requires the whole query as one exact phrase. Otherwise multi-word queries match their meaningful words.'),
    axis: z
      .string()
      .optional()
      .describe('Edge axis filter (compositional, spatial, causal, taxonomic, epistemic, temporal, semantic; legacy alias: composition, scope, associative).'),
    directionMode: z
      .enum(['both', 'outgoing', 'incoming'])
      .optional()
      .describe('Traversal direction filter (default "both" for bfs/path, "outgoing" for children, "incoming" for parents).'),
    depth: z.number().int().min(1).max(8).optional().describe('Max hop depth for bfs/path (1-8).'),
    limit: z.number().int().min(1).max(200).optional().describe('Max edges/nodes to include in text replies (default 25, up to 200).'),
    maxChars: z.number().int().min(128).max(32768).optional().describe('Max characters when opening a Box via action="open".'),
    offsetChars: z.number().int().min(0).optional().describe('Character offset for paging large Box prose.'),
    maxTokens: z.number().int().min(64).max(16384).optional().describe('Token budget for ask/search/open.'),
    minFitMilli: z.number().int().min(300).max(900).optional().describe('Fit dial 300-900 for ask.'),
    asObserver: z.string().optional().describe('Optional voluntary step-down observer ID (cannot escalate above server ceiling).'),
    asRole: z.string().optional().describe('Step-down role (external, user, agent, vault-assistant, writing-assistant, creator).'),
  });

  const odinHuginn: McpToolDefinition<typeof huginnSchema> = {
    name: 'odin_huginn',
    title: 'Odin Huginn — GraphWalks & Box/Lid Inspector',
    description:
      'Navigate Odin graph topology and 5-pillar CognitiveNodeView Lids under Heimdall boundaries. Returns compact Lid summaries + directional >>rel>> edges by default; pass action="open" to read raw Box prose/Rune.',
    schema: huginnSchema,
    readOnlyHint: true,
    organGroup: 'core',
    _meta: {
      ui: { resourceUri: HLIDSKJALF_UI_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Hlidskjalf Studio' },
          { type: 'global', title: 'Odin Hlidskjalf' },
        ],
      },
    },
    handler: (rawArgs, rpcCtx) => {
      const args = rawArgs.entity === undefined && rawArgs.nuid !== undefined
        ? { ...rawArgs, entity: rawArgs.nuid }
        : rawArgs;
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const action = args.action ?? 'lid';
      const engine = session.getEngine();
      const worldId = session.getWorldId();
      let cachedTbdCount: number | null = null;
      const getTbdCount = (): number => {
        if (cachedTbdCount === null) {
          cachedTbdCount = session.countVisibleTbds(eff.observer, eff.role);
        }
        return cachedTbdCount;
      };

      if (action === 'mount_organ') {
        const requested = String(args.query ?? args.entity ?? 'all').trim().toLowerCase();
        const mounted: string[] = [];
        const skippedReadOnly: string[] = [];
        for (const name of SPECIALIST_TOOL_NAMES) {
          if (requested === 'all' || name.includes(requested)) {
            if (session.security.readOnly && !READ_ONLY_SAFE_TOOLS.has(name)) {
              skippedReadOnly.push(name);
              continue;
            }
            session.mountedSpecialistOrgans.add(name);
            mounted.push(name);
          }
        }
        if (mounted.length > 0) {
          rpcCtx.notifyToolsListChanged();
        }
        const activeOrgans = [...session.mountedSpecialistOrgans].filter(
          (name) => !session.security.readOnly || READ_ONLY_SAFE_TOOLS.has(name),
        );
        const skippedNote =
          skippedReadOnly.length > 0 ? `\n// Skipped in read-only mode: ${skippedReadOnly.join(', ')}` : '';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Mounted specialist Odin organs: ${mounted.join(', ') || 'none'}${skippedNote}`,
          {
            ok: true,
            action: 'mount_organ',
            mounted,
            ...(skippedReadOnly.length > 0 ? { skippedReadOnly } : {}),
            activeOrgans,
          },
        );
      }

      if (action === 'doctor') {
        const wsPaths = session.getWorkspacePaths();
        const report = runVarDoctor({
          dataDir: wsPaths.dir,
          ...(wsPaths.romDir ? { romDir: wsPaths.romDir } : {}),
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// odin doctor: ${report.ok ? 'HEALTHY' : 'UNHEALTHY'} (heap=${report.heapUsedMb}/${report.heapLimitMb}MB, node=${report.nodeVersion})\n` +
            report.checks.map((c) => `- [${c.ok ? 'PASS' : 'FAIL'}] ${c.id}: ${c.detail}`).join('\n'),
          { ok: report.ok, action: 'doctor', report },
        );
      }

      if (action === 'trace') {
        let focalCard: CoreCardRecord | null = null;
        if (args.entity) {
          const focalRes = session.resolveVisibleCardRefDetailed(args.entity, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(focalRes)) {
            return formatKvasirRefError(focalRes, args.entity, { action: 'trace' });
          }
          focalCard = focalRes.ok ? focalRes.card : null;
        }
        const trace = captureDeterministicTurnTrace(session.getWorld(), {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
          ...(focalCard ? { focalNuid: focalCard.nuid } : {}),
          ...(args.maxChars ? { maxBytes: args.maxChars } : {}),
          ...(args.depth ? { maxDepth: args.depth } : {}),
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Deterministic turn trace (bytes=${trace.byteLength}/${trace.maxBytes}, truncated=${trace.truncated}, hash=${trace.traceHash})\n${JSON.stringify(trace)}`,
          { ok: true, action: 'trace', trace },
        );
      }

      if (action === 'ask') {
        const question = String(args.query ?? '').trim();
        if (!question) {
          return makeToolResult('Provide a non-empty "query" question for action="ask".', { ok: false, error: 'missing_query' }, true);
        }
        const callerQueryMatch = /\b(?:who\s+calls|callers?\s+of|what\s+calls)\s+([A-Za-z_][A-Za-z0-9_]*)\b/i.exec(question);
        if (callerQueryMatch && session.queryCartridgeCallers) {
          const calleeName = callerQueryMatch[1];
          const callerRes = session.queryCartridgeCallers(calleeName, eff.observer, eff.role, {
            limit: args.limit ?? 25,
          });
          if (callerRes && (callerRes.targetNuids.length > 0 || callerRes.callers.length > 0 || callerRes.usedCallLinkIndex)) {
            const targetLabel = callerRes.targetSymbol ?? calleeName;
            const lines = [
              `@RUNE_CONTEXT 1`,
              `// callers(${targetLabel}): ${callerRes.totalMatches} visible caller(s) [${callerRes.answerLabel}]`,
              ...callerRes.callers.map((c) => {
                const guards = c.configGuards && c.configGuards.length > 0 ? ` [guards=${c.configGuards.join(',')}]` : '';
                return `[[${c.callerSymbol}]]>>${c.relationshipType}>>[[${targetLabel}]] (${c.callerFile})${guards} [${c.confirmation}]`;
              }),
              ...(callerRes.callers.length === 0 ? ['// (0 visible callers)'] : []),
            ];
            return makeToolResult(lines.join('\n'), {
              ok: true,
              action: 'ask',
              query: question,
              callee: targetLabel,
              answerLabel: callerRes.answerLabel,
              partial: callerRes.partial,
              graphCompleteness: callerRes.graphCompleteness,
              usedCallLinkIndex: callerRes.usedCallLinkIndex,
              totalCallers: callerRes.totalMatches,
              callers: callerRes.callers.map((c) => ({
                sourceNuid: c.sourceNuid,
                targetNuid: c.targetNuid,
                callerSymbol: c.callerSymbol,
                callerFile: c.callerFile,
                subsystemId: c.subsystemId,
                relationshipType: c.relationshipType,
                ...(c.configGuards ? { configGuards: c.configGuards } : {}),
                confirmation: c.confirmation,
              })),
              searchedCartridges: callerRes.searchedCartridges,
              truncatedCartridges: callerRes.truncatedCartridges,
              citedNuids: [
                ...callerRes.targetNuids,
                ...callerRes.callers.map((c) => c.sourceNuid),
              ],
            });
          }
        }
        const visibleCards = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
          .sort((a, b) => compareCodeUnit(a.nuid, b.nuid));

        const foldedAskTerms = tokenizeArchitecturalQuery(question);
        const scoredVisible = new Map<
          string,
          { card: CoreCardRecord; score: number; exactMatch: boolean; isDoc: boolean; isAst: boolean; isTest: boolean }
        >();
        for (const c of visibleCards) {
          const info = scoreCardForArchitecturalQuery(c, question, foldedAskTerms);
          if (info.score !== 0) {
            scoredVisible.set(c.nuid, { card: c, ...info });
          }
        }
        const compareScored = (
          a: { card: CoreCardRecord; score: number; isTest: boolean },
          b: { card: CoreCardRecord; score: number; isTest: boolean },
        ): number => {
          if (a.isTest !== b.isTest) return a.isTest ? 1 : -1;
          return (b.score - a.score) || compareCodeUnit(a.card.nuid, b.card.nuid);
        };

        const taggedPassages = visibleCards.filter((c) => {
          const tags = c.tags ?? [];
          return tags.includes('yggdrasil-passage');
        });
        let rawPassageCards: CoreCardRecord[];
        let engineSearchMatchedNuids = new Set<string>();
        if (taggedPassages.length > 0) {
          const matchingAstCards = Array.from(scoredVisible.values())
            .filter((e) => e.isAst && !e.isTest && e.score > 0 && (e.card.sig === 'MOD' || e.card.sig === 'TEC'))
            .sort(compareScored)
            .slice(0, 24)
            .map((e) => e.card);
          rawPassageCards = matchingAstCards.length > 0
            ? [...taggedPassages, ...matchingAstCards]
            : taggedPassages;
        } else if (visibleCards.length <= 64) {
          rawPassageCards = visibleCards.filter(
            (c) => session.readCardBoxContent(c, eff.observer, eff.role).trim().length > 0,
          );
        } else {
          const searchHits = engine.queries.card
            .search({
              worldId,
              query: question,
              match: 'terms',
              observer: eff.observer,
              role: eff.role,
              actingForCreator: eff.actingForCreator,
            })
            .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
          engineSearchMatchedNuids = new Set(searchHits.map((c) => c.nuid));
          for (const c of searchHits) {
            if (!scoredVisible.has(c.nuid)) {
              const isTest = isAstTestCard(c);
              scoredVisible.set(c.nuid, {
                card: c,
                score: isTest ? -250 : 50,
                exactMatch: false,
                isDoc: isArchDocCard(c),
                isAst: isVorCard(c),
                isTest,
              });
            }
          }
          const rankedAll = Array.from(scoredVisible.values()).sort(compareScored);
          const picked: CoreCardRecord[] = [];
          const pickedSet = new Set<string>();
          const pushCard = (c: CoreCardRecord): void => {
            if (picked.length >= 24 || pickedSet.has(c.nuid)) return;
            if (session.readCardBoxContent(c, eff.observer, eff.role).trim().length === 0) return;
            pickedSet.add(c.nuid);
            picked.push(c);
          };
          // Ensure top exact symbol/module hits and top architecture docs are both represented
          for (const e of rankedAll) {
            if (picked.length >= 8) break;
            if (!e.isTest && e.exactMatch) pushCard(e.card);
          }
          let docAdded = 0;
          for (const e of rankedAll) {
            if (docAdded >= 10 || picked.length >= 24) break;
            if (!e.isTest && e.isDoc) {
              const before = picked.length;
              pushCard(e.card);
              if (picked.length > before) docAdded += 1;
            }
          }
          for (const e of rankedAll) {
            if (picked.length >= 24) break;
            pushCard(e.card);
          }
          rawPassageCards = picked;
        }

        // Opt-in heading-split ordering: only activates when a shared source_title has >= 2 passages
        // with integer source_start; single-passage docs stay byte-identically ordered by nuid.
        const sourceGroupCount = new Map<string, number>();
        const minNuidBySource = new Map<string, string>();
        for (const c of rawPassageCards) {
          const st = typeof c.fields?.source_title === 'string' && c.fields.source_title.trim()
            ? c.fields.source_title.trim()
            : '';
          if (!st) continue;
          sourceGroupCount.set(st, (sourceGroupCount.get(st) ?? 0) + 1);
          const prev = minNuidBySource.get(st);
          if (prev === undefined || compareCodeUnit(c.nuid, prev) < 0) {
            minNuidBySource.set(st, c.nuid);
          }
        }
        const readAskSourceStart = (c: CoreCardRecord): number | null => {
          const v = c.fields?.source_start;
          return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
        };
        const passageCards = [...rawPassageCards].sort((a, b) => {
          const stA = typeof a.fields?.source_title === 'string' ? a.fields.source_title.trim() : '';
          const stB = typeof b.fields?.source_title === 'string' ? b.fields.source_title.trim() : '';
          const multiA = stA !== '' && (sourceGroupCount.get(stA) ?? 0) >= 2 && readAskSourceStart(a) !== null;
          const multiB = stB !== '' && (sourceGroupCount.get(stB) ?? 0) >= 2 && readAskSourceStart(b) !== null;
          if (multiA && multiB && stA === stB) {
            return (readAskSourceStart(a)! - readAskSourceStart(b)!) || compareCodeUnit(a.nuid, b.nuid);
          }
          const keyA = multiA ? (minNuidBySource.get(stA) ?? a.nuid) : a.nuid;
          const keyB = multiB ? (minNuidBySource.get(stB) ?? b.nuid) : b.nuid;
          return compareCodeUnit(keyA, keyB) || compareCodeUnit(a.nuid, b.nuid);
        });
        const passageNuids = new Set(passageCards.map((c) => c.nuid));

        const knownEntitySource =
          taggedPassages.length === 0 && visibleCards.length > 64
            ? [
                ...visibleCards.filter((c) => !passageNuids.has(c.nuid) && !isVorCard(c)),
                ...Array.from(scoredVisible.values())
                  .filter((e) => !passageNuids.has(e.card.nuid) && !e.isTest && e.score > 0)
                  .sort(compareScored)
                  .slice(0, 128)
                  .map((e) => e.card),
              ]
            : visibleCards.filter((c) => !passageNuids.has(c.nuid));

        const knownEntities = Array.from(
          new Set(
            knownEntitySource
              .map((c) => c.title.trim())
              .filter((t) => t.length > 0),
          ),
        ).sort(compareCodeUnit);

        const narratorStore = session.getNarratorReadingStore?.();
        const passages: ReasoningPassageInput[] = passageCards.map((card, idx) => {
          const sourceTitle = String(card.fields?.source_title ?? card.title).trim();
          const activeReading = narratorStore?.getActive(sourceTitle) ?? null;
          const explicitSpeaker =
            typeof card.fields?.speaker === 'string' && card.fields.speaker.trim()
              ? card.fields.speaker.trim()
              : null;
          return {
            passageId: card.nuid,
            text: session.readCardBoxContent(card, eff.observer, eff.role),
            title: card.title,
            speaker: explicitSpeaker ?? activeReading?.boundName ?? null,
            storyOrderBase: idx * 1000,
            boundary: card.boundary ?? null,
            parentPlaceNuid: card.parentPlaceNuid ?? null,
          };
        });

        const res = answerQuestionFromPassages(question, passages, {
          observerRole: eff.role,
          world: session.getWorld(),
          knownEntities,
          wordTables: NEUTRAL_TEST_WORD_TABLES,
          ...(args.minFitMilli !== undefined ? { minFitMilli: args.minFitMilli } : {}),
        });

        const askWorld = session.getWorld();
        const askRevision =
          (Number.isInteger(askWorld.tick) && askWorld.tick >= 0 ? askWorld.tick : 0) +
          (Array.isArray(askWorld.changes) ? askWorld.changes.length : 0);
        const askRolePerm = eff.role === 'creator'
          ? 1000
          : (eff.role === 'player' || eff.role === 'external' || eff.role === 'npc-agent' ? 500 : 800);

        const tryStructuredCodeAnswer = (allowTableOverride: boolean): {
          verdict: 'STATED';
          answer: string;
          decidingRule: 'structured_code_table_match' | 'structured_code_symbol_match';
          card: CoreCardRecord;
          citation: string;
        } | null => {
          const candidates = Array.from(scoredVisible.values())
            .filter((e) => !e.isTest && e.score > 0 && (e.card.sig === 'TEC' || e.card.sig === 'MOD'))
            .sort(compareScored)
            .slice(0, 16);
          if (candidates.length === 0) return null;

          const qFold = foldArchitecturalText(question);
          const qNorm = qFold.replace(/[-_]+/g, ' ');
          const asksForList = /\b(?:list|entries|members|which|what\s+is\s+in|what\s+are\s+in)\b/.test(qNorm);

          // Rule A1: Status-filtered const_table_summary across ALL candidates first
          // (e.g. "Entries: Name (opt-in), ..." beats an untagged list card earlier in rank)
          const entryStatusRe = /^(.*?)\s*\(([^()]{2,24})\)\s*$/;
          const parsedTables: Array<{
            card: CoreCardRecord;
            exactMatch: boolean;
            symName: string;
            citation: string;
            rawTable: string;
            items: Array<{ raw: string; name: string; status: string | null }>;
          }> = [];
          for (const e of candidates) {
            const rawTable = e.card.fields?.const_table_summary;
            if (typeof rawTable !== 'string' || !rawTable.trim()) continue;
            const symName = String(e.card.fields?.symbol_name ?? e.card.title).trim();
            const citation = String(e.card.fields?.span ?? e.card.fields?.file_path ?? e.card.nuid).trim();
            const items = rawTable
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .map((raw) => {
                const m = entryStatusRe.exec(raw);
                return m
                  ? { raw, name: m[1].trim(), status: m[2].trim().toLowerCase() }
                  : { raw, name: raw, status: null as string | null };
              });
            parsedTables.push({ card: e.card, exactMatch: e.exactMatch, symName, citation, rawTable, items });
            const distinctStatuses = Array.from(
              new Set(items.map((it) => it.status).filter((s): s is string => Boolean(s))),
            ).sort(compareCodeUnit);
            const matchedStatuses = distinctStatuses.filter((st) => {
              const stFold = st.toLowerCase();
              const stSpace = stFold.replace(/[-_]+/g, ' ');
              return qFold.includes(stFold) || qNorm.includes(stSpace);
            });
            if (matchedStatuses.length > 0) {
              const matched = items.filter((it) => it.status !== null && matchedStatuses.includes(it.status));
              if (matched.length > 0) {
                const label = matchedStatuses.join('/');
                return {
                  verdict: 'STATED',
                  answer: `In ${symName} (${citation}), the ${matched.length} ${label} entries are: ${matched.map((it) => it.raw).join(', ')}.`,
                  decidingRule: 'structured_code_table_match',
                  card: e.card,
                  citation,
                };
              }
            }
          }

          // Rule A2 & Rule B: Exact list/symbol fallbacks strictly when prose answerer abstained
          if (allowTableOverride && res.verdict !== 'NOT STATED') return null;
          for (const t of parsedTables) {
            if (t.exactMatch && asksForList) {
              return {
                verdict: 'STATED',
                answer: `${t.symName} (${t.citation}) contains ${t.items.length} entries: ${t.rawTable.slice(0, 600)}.`,
                decidingRule: 'structured_code_table_match',
                card: t.card,
                citation: t.citation,
              };
            }
          }
          for (const e of candidates) {
            if (!e.exactMatch) continue;
            const f = e.card.fields ?? {};
            const symName = String(f.symbol_name ?? e.card.title).trim();
            const citation = String(f.span ?? f.file_path ?? e.card.nuid).trim();
            const docSum = typeof f.doc_summary === 'string' && f.doc_summary.trim() ? f.doc_summary.trim() : '';
            const sig = typeof f.signature === 'string' && f.signature.trim() ? f.signature.trim() : '';
            const members = typeof f.members_preview === 'string' && f.members_preview.trim() ? f.members_preview.trim() : '';
            const intent = typeof f.intent === 'string' && f.intent.trim() ? f.intent.trim() : '';
            const parts: string[] = [];
            if (docSum) parts.push(docSum);
            else if (intent) parts.push(intent);
            if (sig) parts.push(`Signature: ${sig}`);
            if (members) parts.push(`Members: ${members}`);
            if (parts.length > 0) {
              return {
                verdict: 'STATED',
                answer: `${symName} (${citation}): ${parts.join(' ')}`.slice(0, 700),
                decidingRule: 'structured_code_symbol_match',
                card: e.card,
                citation,
              };
            }
          }

          return null;
        };

        const structuredHit =
          res.verdict !== 'CONFLICTED' ? tryStructuredCodeAnswer(res.verdict !== 'NOT STATED') : null;
        const effectiveVerdict = structuredHit ? structuredHit.verdict : res.verdict;
        const effectiveAnswer = structuredHit ? structuredHit.answer : res.answer;
        const effectiveDecidingRule = structuredHit ? structuredHit.decidingRule : res.receipt.decidingRule;

        const groundedExcerpts: Array<{ nuid: string; title: string; citation: string; excerpt: string }> = [];
        if (structuredHit) {
          const sExcerpt = buildGroundedExcerpt(session, structuredHit.card, eff.observer, eff.role);
          if (sExcerpt) groundedExcerpts.push(sExcerpt);
        }
        if (effectiveVerdict === 'NOT STATED' || res.receipt.checkedPassageIds.length > 24) {
          const excerptCandidates = Array.from(scoredVisible.values())
            .filter(
              (e) =>
                !e.isTest &&
                e.score > 0 &&
                (e.isAst || e.isDoc || e.card.sig === 'MOD' || e.card.sig === 'TEC' || e.card.sig === 'DOC' || engineSearchMatchedNuids.has(e.card.nuid)),
            )
            .sort(compareScored);
          const pickedExcerptNuids = new Set<string>(groundedExcerpts.map((g) => g.nuid));
          const pushExcerpt = (c: CoreCardRecord): void => {
            if (groundedExcerpts.length >= 3 || pickedExcerptNuids.has(c.nuid)) return;
            const built = buildGroundedExcerpt(session, c, eff.observer, eff.role);
            if (!built) return;
            pickedExcerptNuids.add(c.nuid);
            groundedExcerpts.push(built);
          };
          const topExact = excerptCandidates.find((e) => e.exactMatch);
          if (topExact) pushExcerpt(topExact.card);
          const topDoc = excerptCandidates.find((e) => e.isDoc && !pickedExcerptNuids.has(e.card.nuid));
          if (topDoc) pushExcerpt(topDoc.card);
          for (const e of excerptCandidates) {
            if (groundedExcerpts.length >= 3) break;
            pushExcerpt(e.card);
          }
        }

        const effectiveSourceIds =
          structuredHit || res.receipt.checkedPassageIds.length > 24
            ? Array.from(
                new Set([
                  ...(structuredHit ? [structuredHit.card.nuid] : []),
                  ...res.receipt.matchedClaims.map((m) => m.passageId),
                  ...groundedExcerpts.map((g) => g.nuid),
                  ...res.receipt.checkedPassageIds,
                ]),
              ).slice(0, 24)
            : res.receipt.checkedPassageIds;

        const structuredClaims = structuredHit
          ? [
              {
                claimId: `${structuredHit.card.nuid}#structured`,
                passageId: structuredHit.card.nuid,
                quote: structuredHit.answer,
                citation: structuredHit.citation,
                mode: 'structured_code',
              },
            ]
          : res.receipt.matchedClaims.map((m) => ({ ...m }));

        const askPayload: Record<string, unknown> = {
          query: question,
          verdict: effectiveVerdict,
          answer: effectiveAnswer,
          attributedSpeaker: res.attributedSpeaker,
          claims: structuredClaims,
          verdicts: [{
            query: question,
            verdict: effectiveVerdict,
            answer: effectiveAnswer,
            decidingRule: effectiveDecidingRule,
          }],
          contradictions: res.conflicts.map((cf) => ({ ...cf })),
          narratorBindings: [],
          gapCount: effectiveVerdict === 'NOT STATED' || effectiveVerdict === 'CONFLICTED' ? 1 : 0,
          gapRef: null,
          receiptHash: res.receipt.contentHash,
          decidingRule: effectiveDecidingRule,
          ...(!structuredHit && res.receipt.nearestRejected ? { nearestRejected: { ...res.receipt.nearestRejected } } : {}),
          ...(groundedExcerpts.length > 0 ? { groundedExcerpts } : {}),
        };
        const askPkt = serializeMcpContextPacket({
          packetType: 'reasoning',
          epistemicAuthority: 'derived_receipt',
          producer: 'odin_huginn',
          contextRevision: askRevision,
          boundaryState: 'open',
          epistemicPermMilli: askRolePerm,
          causalPermMilli: 1000,
          queryTextArgs: [question],
          maxTokens: args.maxTokens ?? 1600,
          nodes: [],
          edges: [],
          passages: [],
          sourceIds: effectiveSourceIds,
          customPayload: askPayload,
        });
        recordSessionEnvelopeDigest(session, askPkt.packetMeta.contentHash, askRevision);
        return makeToolResult(askPkt.text, {
          ok: true,
          action: 'ask',
          ...res,
          verdict: effectiveVerdict,
          answer: effectiveAnswer,
          decidingRule: effectiveDecidingRule,
          gapCount: effectiveVerdict === 'NOT STATED' || effectiveVerdict === 'CONFLICTED' ? 1 : 0,
          ...(structuredHit ? { structuredClaims } : {}),
          ...(groundedExcerpts.length > 0 ? { groundedExcerpts } : {}),
          tokensIn: askPkt.tokensIn,
          tokensOut: askPkt.tokensOut,
          estimatedTokens: askPkt.estimatedTokens,
          maxTokens: askPkt.maxTokens,
          truncated: askPkt.truncated,
          packetMeta: askPkt.packetMeta,
        });
      }

      if (action === 'lid') {
        if (!args.entity) {
          const visible = engine.queries.card
            .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
            .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
          const lids = visible
            .slice(0, 16)
            .map((c) => formatLidSummaryLine(session, c, eff.observer, eff.role))
            .filter((x): x is { line: string; lid: Record<string, unknown> } => x !== null);
          const header = `@RUNE_CONTEXT 1\n// Vault="${session.getActiveWorkspaceId()}" observer="${eff.observer}" role="${eff.role}" visible_nodes=${visible.length} visible_tbd=${getTbdCount()}`;
          const text = [header, ...lids.map((x) => x.line)].join('\n');
          return makeToolResult(text, {
            ok: true,
            action: 'lid',
            workspaceId: session.getActiveWorkspaceId(),
            effectiveRole: eff.role,
            clampedFromEscalation: eff.clampedFromEscalation,
            totalVisible: visible.length,
            lids: lids.map((x) => x.lid),
          });
        }
        const cardRes = session.resolveVisibleCardRefDetailed(args.entity, eff.observer, eff.role);
        if (isKvasirRefFailure(cardRes)) {
          return formatKvasirRefError(cardRes, args.entity, {
            action: 'lid',
            error: 'not_found_or_sealed',
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }
        const card = cardRes.card;
        const formatted = formatLidSummaryLine(session, card, eff.observer, eff.role);
        if (!formatted) {
          return makeToolResult(
            `[Heimdall / Huginn] Card "${args.entity}" not found or sealed to observer "${eff.observer}" (${eff.role}).`,
            { ok: false, action: 'lid', error: 'not_found_or_sealed', clampedFromEscalation: eff.clampedFromEscalation },
            true,
          );
        }
        session.crucible.recordStep({
          tool: 'odin_huginn',
          action: 'lid',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: `lid:${card.title}`,
          targetLoreScriptV5: `@QUERY:lid("${card.title}")`,
          citedNuids: [card.nuid],
          tbdBefore: getTbdCount(),
          tbdAfter: getTbdCount(),
          rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
        });
        const lidAnswerLabel =
          typeof card.fields?.cartridge_answer_label === 'string'
            ? card.fields.cartridge_answer_label
            : undefined;
        const lidCartridgeSub =
          typeof card.fields?.cartridge_subsystem_id === 'string'
            ? card.fields.cartridge_subsystem_id
            : undefined;
        return makeToolResult(`@RUNE_CONTEXT 1\n${formatted.line}`, {
          ok: true,
          action: 'lid',
          clampedFromEscalation: eff.clampedFromEscalation,
          ...(lidAnswerLabel ? { answerLabel: lidAnswerLabel } : {}),
          ...(lidCartridgeSub ? { cartridgeSubsystemId: lidCartridgeSub } : {}),
          lid: formatted.lid,
        });
      }

      if (action === 'open') {
        if (!args.entity) {
          return makeToolResult('Missing "entity" to open.', { ok: false, error: 'missing_entity' }, true);
        }
        const cardRes = session.resolveVisibleCardRefDetailed(args.entity, eff.observer, eff.role);
        if (isKvasirRefFailure(cardRes)) {
          if (cardRes.error === 'not_found_or_inaccessible') {
            session.crucible.recordStep({
              tool: 'odin_huginn',
              action: 'open',
              observer: eff.observer,
              role: eff.role,
              deterministicOrganSolved: true,
              sourceText: `open:${args.entity}`,
              targetLoreScriptV5: `@QUERY:open("${args.entity.replace(/"/g, '')}")`,
              citedNuids: [],
              tbdBefore: getTbdCount(),
              tbdAfter: getTbdCount(),
              rejectReason: 'seal_leak',
            });
          }
          return formatKvasirRefError(cardRes, args.entity, {
            action: 'open',
            error: 'not_found_or_sealed',
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }
        const card = cardRes.card;
        if (card.boundary?.state === 'sealed' && eff.role !== 'creator') {
          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'open',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `open:${card.title}`,
            targetLoreScriptV5: `@QUERY:open("${card.title.replace(/"/g, '')}")`,
            citedNuids: [card.nuid],
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: 'seal_leak',
          });
          return makeToolResult(
            `[Heimdall Seal Gate] Container "${card.title}" (${card.nuid}) is SEALED to role "${eff.role}". Inspect its @LID instead.`,
            { ok: false, action: 'open', error: 'sealed_boundary', nuid: card.nuid },
            true,
          );
        }
        const fullBody = session.readCardBoxContent(card, eff.observer, eff.role);
        const offset = Math.max(0, args.offsetChars ?? 0);
        const maxChars = Math.max(128, Math.min(32768, args.maxChars ?? 4000));
        const slice = fullBody.slice(offset, offset + maxChars);
        const hasMore = offset + maxChars < fullBody.length;
        const formattedLid = formatLidSummaryLine(session, card, eff.observer, eff.role);
        if (!formattedLid) {
          return makeToolResult(
            `[Heimdall / Huginn] Card "${args.entity}" not found or sealed to observer "${eff.observer}" (${eff.role}).`,
            { ok: false, action: 'open', error: 'not_found_or_sealed', clampedFromEscalation: eff.clampedFromEscalation },
            true,
          );
        }
        const openWorld = session.getWorld();
        const openRevision =
          (Number.isInteger(openWorld.tick) && openWorld.tick >= 0 ? openWorld.tick : 0) +
          (Array.isArray(openWorld.changes) ? openWorld.changes.length : 0);
        const openMask = applyHeimdallRoleMask(openWorld, card, eff.observer, eff.role);
        if (!openMask) {
          return makeToolResult(
            `[Heimdall / Huginn] Card "${args.entity}" not found or sealed to observer "${eff.observer}" (${eff.role}).`,
            { ok: false, action: 'open', error: 'not_found_or_sealed', clampedFromEscalation: eff.clampedFromEscalation },
            true,
          );
        }
        const openFacts: Record<string, string | number | boolean | null> = {};
        if (openMask.card.fields && typeof openMask.card.fields === 'object') {
          for (const [k, v] of Object.entries(openMask.card.fields)) {
            if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
              openFacts[k] = v as string | number | boolean | null;
            }
          }
        }
        const focalOpenNode: LoreContextNode = {
          id: openMask.card.nuid,
          type: getCardCategoryLabel(openMask.card),
          label: openMask.card.title,
          canonicalFacts: openFacts,
          tags: [...new Set((openMask.card.tags ?? []).filter((t): t is string => typeof t === 'string' && t.trim().length > 0))].sort(compareCodeUnit),
          utilities: {},
          zoom: 2,
          ...(openMask.boundaryState !== 'open' || openMask.epistemicPermMilli !== 1000 || openMask.causalPermMilli !== 1000
            ? {
                boundary: {
                  state: openMask.boundaryState,
                  epistemicPermMilli: openMask.epistemicPermMilli,
                  causalPermMilli: openMask.causalPermMilli,
                  ...(openMask.summaryDigest !== undefined ? { summaryDigest: openMask.summaryDigest } : {}),
                },
              }
            : {}),
        };
        const sourceTitleRaw = openMask.card.fields?.source_title;
        const sliceTokenEstimate = Math.ceil(slice.length / 2) + 256;
        const openMaxTokens = args.maxTokens ?? Math.min(16384, Math.max(1024, sliceTokenEstimate + 1024));
        const nextOffsetChars = hasMore ? offset + slice.length : undefined;
        const openPaging = hasMore
          ? {
              offsetChars: offset,
              returnedChars: slice.length,
              totalChars: fullBody.length,
              hasMore: true,
              nextOffsetChars,
            }
          : undefined;
        const openPagingHint = hasMore
          ? `More content available: totalChars=${fullBody.length}, offsetChars=${offset}, nextOffsetChars=${nextOffsetChars}. Call action="open" with offsetChars=${nextOffsetChars} to continue.`
          : undefined;
        const buildOpenPkt = (budgetTokens: number) =>
          serializeMcpContextPacket({
            packetType: 'context',
            epistemicAuthority: 'canon',
            producer: 'odin_huginn',
            contextRevision: openRevision,
            boundaryState: openMask.boundaryState,
            epistemicPermMilli: openMask.epistemicPermMilli,
            causalPermMilli: openMask.causalPermMilli,
            ...(openMask.summaryDigest !== undefined ? { summaryDigest: openMask.summaryDigest } : {}),
            queryTextArgs: [args.entity],
            maxTokens: budgetTokens,
            nodes: [focalOpenNode],
            edges: [],
            focalNodeId: openMask.card.nuid,
            passages: [{
              passageId: openMask.card.nuid,
              sourceTitle: typeof sourceTitleRaw === 'string' && sourceTitleRaw.trim() ? sourceTitleRaw.trim() : null,
              sourceStart: offset,
              sourceEnd: offset + slice.length,
              text: slice,
            }],
            focalTitle: openMask.card.title,
            ...(openPaging ? { paging: openPaging } : {}),
            ...(openPagingHint ? { pagingHint: openPagingHint } : {}),
          });
        let openPkt = buildOpenPkt(openMaxTokens);
        if (args.maxTokens === undefined && openPkt.truncated && openMaxTokens < 16384) {
          openPkt = buildOpenPkt(Math.min(16384, openMaxTokens + 2048));
        }
        recordSessionEnvelopeDigest(session, openPkt.packetMeta.contentHash, openRevision);
        const openAnswerLabel =
          typeof card.fields?.cartridge_answer_label === 'string'
            ? card.fields.cartridge_answer_label
            : undefined;
        const openCartridgeSub =
          typeof card.fields?.cartridge_subsystem_id === 'string'
            ? card.fields.cartridge_subsystem_id
            : undefined;
        return makeToolResult(openPkt.text, {
          ok: true,
          action: 'open',
          nuid: card.nuid,
          title: card.title,
          ...(openAnswerLabel ? { answerLabel: openAnswerLabel } : {}),
          ...(openCartridgeSub ? { cartridgeSubsystemId: openCartridgeSub } : {}),
          fields: card.fields ?? {},
          content: slice,
          totalChars: fullBody.length,
          offsetChars: offset,
          hasMore,
          ...(nextOffsetChars !== undefined ? { nextOffsetChars } : {}),
          lid: formattedLid.lid,
          tokensIn: openPkt.tokensIn,
          tokensOut: openPkt.tokensOut,
          estimatedTokens: openPkt.estimatedTokens,
          maxTokens: openPkt.maxTokens,
          packetMeta: openPkt.packetMeta,
        });
      }

      if (action === 'search') {
        const q = String(args.query ?? args.entity ?? '').trim();
        const match = args.exact ? 'phrase' : 'terms';
        const limit = Math.max(1, Math.min(200, args.limit ?? 25));
        let rawHits = engine.queries.card
          .search({
            worldId,
            query: q || undefined,
            match,
            observer: eff.observer,
            role: eff.role,
            actingForCreator: eff.actingForCreator,
          })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
        let demandPagedCount = 0;
        const colander = session.getHelheimPager?.();
        if (q && rawHits.length < 3 && colander && colander.getColdCardCount() > 0) {
          const paged = colander.pageInFromHelheim(engine, q, {
            worldId,
            maxRestore: 8,
            includeOneHopNeighbors: false,
          });
          if (paged.restoredNuids.length > 0) {
            demandPagedCount = paged.restoredNuids.length;
            rawHits = engine.queries.card
              .search({
                worldId,
                query: q || undefined,
                match,
                observer: eff.observer,
                role: eff.role,
                actingForCreator: eff.actingForCreator,
              })
              .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
          }
        }
        // Keep search independent of hot-cache history: drop transient Box copies before merging deterministic L0 hits.
        rawHits = rawHits.filter((c) => !isTransientCartridgeBoxCard(c));
        let cartSearch: ReturnType<NonNullable<OdinMcpSession['searchCartridgeShelfL0']>> | undefined;
        let cartridgeHitsCount = 0;
        const cartridgeSubsystemSet = new Set<string>();
        if (q && session.searchCartridgeShelfL0) {
          cartSearch = session.searchCartridgeShelfL0(q, eff.observer, eff.role, {
            maxHits: Math.min(limit, 8),
            exact: Boolean(args.exact),
          });
          if (cartSearch.hits.length > 0) {
            const seenNuids = new Set(rawHits.map((c) => c.nuid));
            for (const ch of cartSearch.hits) {
              if (seenNuids.has(ch.card.nuid)) continue;
              seenNuids.add(ch.card.nuid);
              rawHits.push(ch.card);
              cartridgeHitsCount += 1;
              cartridgeSubsystemSet.add(ch.subsystemId);
            }
          }
        }
        const cartridgeSubsystems = Array.from(cartridgeSubsystemSet).sort(compareCodeUnit);
        const foldedSearchTerms = q ? tokenizeArchitecturalQuery(q) : [];
        let hybridTopHits: Array<{
          id: string;
          scoreMilli: number;
          bm25Milli: number;
          cmiResidualMilli: number;
          ncdSimilarityMilli: number;
        }> | undefined;
        const hybridScoreByNuid = new Map<string, number>();
        if (q && !args.exact && rawHits.length >= 2) {
          const nonTestPool = rawHits
            .filter((c) => !scoreCardForArchitecturalQuery(c, q, foldedSearchTerms).isTest)
            .slice(0, 48);
          if (nonTestPool.length >= 2) {
            const hybridRes = rankByHybridRelevance(
              nonTestPool.map((c) => ({
                id: c.nuid,
                text: `${c.title} ${getCardSummary(c)}`.trim(),
                boundary: { state: c.boundary?.state ?? 'open' },
              })),
              {
                queryText: q,
                observerRole: eff.role,
                maxResults: 8,
              },
            );
            hybridTopHits = hybridRes.ranked.map((r) => ({
              id: r.candidate.id,
              scoreMilli: r.scoreMilli,
              bm25Milli: r.bm25Milli,
              cmiResidualMilli: r.cmiResidualMilli,
              ncdSimilarityMilli: r.ncdSimilarityMilli,
            }));
            for (const r of hybridRes.ranked) {
              hybridScoreByNuid.set(r.candidate.id, r.scoreMilli);
            }
          }
        }
        const allHits = q
          ? rawHits
              .map((card, idx) => {
                const info = scoreCardForArchitecturalQuery(card, q, foldedSearchTerms);
                const tags = Array.isArray(card.tags) ? card.tags : [];
                const isExportedAst = info.isAst && !info.isTest && (tags.includes('exported') || card.fields?.exported === true || card.sig === 'MOD');
                const tier = info.isTest
                  ? -1
                  : info.exactMatch
                    ? 3
                    : info.isDoc
                      ? 2
                      : isExportedAst
                        ? 1
                        : 0;
                return {
                  card,
                  idx,
                  tier,
                  score: info.score,
                  hybridScore: hybridScoreByNuid.get(card.nuid) ?? -1,
                };
              })
              .sort((a, b) =>
                (b.tier - a.tier) ||
                (a.tier > 0 ? b.score - a.score : 0) ||
                (b.hybridScore - a.hybridScore) ||
                (a.idx - b.idx),
              )
              .map((entry) => entry.card)
          : rawHits;
        const hits = allHits.slice(0, limit);
        const searchWorld = session.getWorld();
        const searchShared =
          hits.length > 0
            ? {
                adj: getAdjacencyForBatch(searchWorld, new Set(hits.map((c) => c.nuid))),
                visCache: new Map<string, CoreCardRecord | null>(),
                epIdx: isAuthorUnfilteredRole(eff)
                  ? undefined
                  : buildEpistemicWorldIndex(searchWorld),
              }
            : undefined;
        const lids = hits
          .map((c) => formatLidSummaryLine(session, c, eff.observer, eff.role, searchShared))
          .filter((x): x is { line: string; lid: Record<string, unknown> } => x !== null);
        const quoted = q.length >= 2 && q.startsWith('"') && q.endsWith('"');
        const how = args.exact || quoted ? 'exact phrase' : 'meaningful words, ranked';
        const searchRevision =
          (Number.isInteger(searchWorld.tick) && searchWorld.tick >= 0 ? searchWorld.tick : 0) +
          (Array.isArray(searchWorld.changes) ? searchWorld.changes.length : 0);
        const searchRolePerm = eff.role === 'creator'
          ? 1000
          : (eff.role === 'player' || eff.role === 'external' || eff.role === 'npc-agent' ? 500 : 800);
        const compactResults = lids.map((entry) => {
          const lid = entry.lid;
          const rawSummary = typeof lid.summary === 'string' ? lid.summary.trim() : '';
          const shortSummary = rawSummary.length > 100 ? `${rawSummary.slice(0, 99)}…` : rawSummary;
          const answerLabel = typeof lid.answerLabel === 'string' ? lid.answerLabel : '';
          const cartridgeSubsystemId = typeof lid.cartridgeSubsystemId === 'string' ? lid.cartridgeSubsystemId : '';
          return {
            nuid: String(lid.nuid ?? ''),
            title: String(lid.title ?? ''),
            sig: String(lid.sig ?? ''),
            boundary: String(lid.boundaryState ?? 'open'),
            ...(shortSummary ? { summary: shortSummary } : {}),
            ...(answerLabel ? { answerLabel } : {}),
            ...(cartridgeSubsystemId ? { cartridgeSubsystemId } : {}),
          };
        });
        const searchPkt = serializeMcpContextPacket({
          packetType: 'context',
          epistemicAuthority: 'canon',
          producer: 'odin_huginn',
          contextRevision: searchRevision,
          boundaryState: 'open',
          epistemicPermMilli: searchRolePerm,
          causalPermMilli: 1000,
          queryTextArgs: [q],
          maxTokens: args.maxTokens ?? 2400,
          nodes: [],
          edges: [],
          passages: [],
          customPayload: {
            count: compactResults.length,
            how,
            match,
            passages: [],
            query: q,
            results: compactResults,
            returnedCount: compactResults.length,
            totalMatches: allHits.length,
          },
        });
        const keptResultsCount = Array.isArray(searchPkt.payload?.results)
          ? searchPkt.payload.results.length
          : 0;
        recordSessionEnvelopeDigest(session, searchPkt.packetMeta.contentHash, searchRevision);
        return makeToolResult(searchPkt.text, {
          ok: true,
          action: 'search',
          query: q,
          match,
          count: hits.length,
          returnedCount: keptResultsCount,
          totalMatches: allHits.length,
          truncated: allHits.length > hits.length,
          packetTruncated: searchPkt.truncated,
          lids: lids.map((l) => l.lid),
          ...(hybridTopHits ? { hybridTopHits } : {}),
          ...(demandPagedCount > 0 ? { demandPagedCount } : {}),
          ...(cartridgeHitsCount > 0 ? { cartridgeHitsCount, cartridgeSubsystems } : {}),
          ...(cartSearch && cartSearch.truncatedCartridges.length > 0
            ? { truncatedCartridges: cartSearch.truncatedCartridges }
            : {}),
          tokensIn: searchPkt.tokensIn,
          tokensOut: searchPkt.tokensOut,
          estimatedTokens: searchPkt.estimatedTokens,
          maxTokens: searchPkt.maxTokens,
          packetMeta: searchPkt.packetMeta,
        });
      }

      if (
        action === 'relations' ||
        action === 'parents' ||
        action === 'children' ||
        action === 'bfs' ||
        action === 'path' ||
        action === 'compare'
      ) {
        if (!args.entity) {
          return makeToolResult(`Missing "entity" for ${action}.`, { ok: false, error: 'missing_entity' }, true);
        }
        const cardRes = session.resolveVisibleCardRefDetailed(args.entity, eff.observer, eff.role);
        if (isKvasirRefFailure(cardRes)) {
          return formatKvasirRefError(cardRes, args.entity, {
            action,
            error: 'not_found_or_sealed',
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }
        const card = cardRes.card;

        const world = session.getWorld();
        const adj = getWorldAdjacencyIndex(world);
        const visCache = new Map<string, CoreCardRecord | null>();
        visCache.set(card.nuid, card);
        const limit = args.limit ?? 25;
        const axisFilter = args.axis?.trim() ? normalizeMcpAxis(args.axis) : null;
        const matchesAxis = (l: CoreLinkRecord): boolean =>
          !axisFilter || (l.axis ?? 'associative') === axisFilter;
        const linkAllowed = (l: CoreLinkRecord): boolean =>
          (!l.isSecret || eff.role === 'creator') && matchesAxis(l);

        if (action === 'relations') {
          const dirMode = args.directionMode ?? 'both';
          const seenIds = new Set<string>();
          const seenPairs = new Set<string>();
          const relEntries: Array<{
            id: string;
            sourceNuid: string;
            targetNuid: string;
            relationshipType: string;
            axis: string;
            direction: string;
            arrow: string;
            confirmation?: 'Box-confirmed';
            configGuards?: readonly string[];
          }> = [];

          const adjCandidates =
            dirMode === 'outgoing'
              ? [...(adj.out.get(card.nuid) ?? [])]
              : dirMode === 'incoming'
                ? [...(adj.inc.get(card.nuid) ?? [])]
                : [...(adj.out.get(card.nuid) ?? []), ...(adj.inc.get(card.nuid) ?? [])];

          for (const l of adjCandidates) {
            if (seenIds.has(l.id) || !linkAllowed(l)) continue;
            seenIds.add(l.id);
            const src = getVisibleCardCached(world, l.sourceNuid, eff.observer, eff.role, visCache);
            const tgt = getVisibleCardCached(world, l.targetNuid, eff.observer, eff.role, visCache);
            if (!src || !tgt) continue;
            seenPairs.add(`${src.nuid}|${tgt.nuid}|${l.relationshipType}`);
            relEntries.push({
              id: l.id,
              sourceNuid: src.nuid,
              targetNuid: tgt.nuid,
              relationshipType: l.relationshipType,
              axis: l.axis ?? 'associative',
              direction: l.direction ?? 'forward',
              arrow: formatDirectionalLinkArrow(src.title, l.relationshipType, tgt.title, l.direction),
              ...(l.configGuards && l.configGuards.length > 0 ? { configGuards: l.configGuards } : {}),
            });
          }

          let cartCallIndexPresent = false;
          let cartCallTruncated = false;
          let cartCallLinksAdded = 0;
          if (
            (!axisFilter || axisFilter === 'causal') &&
            card.fields?.cartridge_subsystem_id &&
            session.queryCartridgeCallLinksForCard
          ) {
            const cartCallRes = session.queryCartridgeCallLinksForCard(
              card,
              eff.observer,
              eff.role,
              dirMode,
              limit,
            );
            cartCallIndexPresent = cartCallRes.hasCallLinkIndex;
            cartCallTruncated = cartCallRes.isTruncated;
            const shelf = session.getCartridgeShelf?.();
            const readEndpoint = (subId: string, epNuid: string): CoreCardRecord | null => {
              const cached = getVisibleCardCached(world, epNuid, eff.observer, eff.role, visCache);
              if (cached) return cached;
              if (!shelf) return null;
              const raw = shelf.readCardFromSubsystem(subId, epNuid, eff.role, {
                autoMount: false,
                releaseAfterRead: true,
              });
              if (!raw) return null;
              if (eff.role !== 'creator' && raw.boundary?.state === 'sealed') return null;
              visCache.set(epNuid, raw);
              return raw;
            };
            for (const cl of cartCallRes.links) {
              const pKey = `${cl.sourceNuid}|${cl.targetNuid}|${cl.relationshipType}`;
              if (seenPairs.has(pKey)) continue;
              const src = readEndpoint(cl.subsystemId, cl.sourceNuid);
              const tgt = readEndpoint(cl.subsystemId, cl.targetNuid);
              if (!src || !tgt) continue;
              seenPairs.add(pKey);
              cartCallLinksAdded += 1;
              relEntries.push({
                id: `cartridge-call:${cl.subsystemId}:${cl.sourceNuid}->${cl.targetNuid}`,
                sourceNuid: src.nuid,
                targetNuid: tgt.nuid,
                relationshipType: cl.relationshipType,
                axis: 'causal',
                direction: 'forward',
                arrow: formatDirectionalLinkArrow(src.title, cl.relationshipType, tgt.title, 'forward'),
                confirmation: 'Box-confirmed',
                ...(cl.configGuards && cl.configGuards.length > 0 ? { configGuards: cl.configGuards } : {}),
              });
            }
          }

          const shown = relEntries.slice(0, limit);
          const more = relEntries.length > shown.length ? `\n// (+${relEntries.length - shown.length} more relations; pass limit= up to 100)` : '';
          const isBoxConfirmedView =
            cartCallIndexPresent && (dirMode === 'incoming' || cartCallLinksAdded > 0);
          const isPartialGraph = isBoxConfirmedView
            ? cartCallTruncated
            : card.fields?.cartridge_partial_graph === true ||
              shown.some(
                (r) =>
                  world.cards.get(r.sourceNuid)?.fields?.cartridge_partial_graph === true ||
                  world.cards.get(r.targetNuid)?.fields?.cartridge_partial_graph === true,
              );
          const answerLabel = isBoxConfirmedView
            ? (cartCallTruncated ? 'partial' : 'Box-confirmed')
            : undefined;
          const partialSuffix = isBoxConfirmedView
            ? (cartCallTruncated ? ' [partial: truncated cartridge]' : ' [Box-confirmed]')
            : isPartialGraph
              ? ' [PARTIAL: cartridge containment only; call/import links pending LKI-046]'
              : '';
          const text = [
            `@RUNE_CONTEXT 1\n// "${card.title}" (${card.nuid}) has ${relEntries.length} visible relation(s)${axisFilter ? ` on axis=${axisFilter}` : ''}${partialSuffix}`,
            ...shown.map((r) => `${r.arrow} [axis=${r.axis}]${r.configGuards?.length ? ` [guards=${r.configGuards.join(',')}]` : ''}`),
            ...(shown.length === 0 ? ['// (none)'] : []),
          ].join('\n') + more;

          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'relations',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `relations:${card.title}`,
            targetLoreScriptV5: shown.slice(0, 6).map((r) => r.arrow).join('\n') || `// relations:${card.title}`,
            citedNuids: [card.nuid],
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
          });

          return makeToolResult(text, {
            ok: true,
            action: 'relations',
            totalRelations: relEntries.length,
            relations: shown,
            citedNuids: [card.nuid],
            ...(answerLabel ? { answerLabel } : {}),
            ...(isBoxConfirmedView && !cartCallTruncated
              ? { graphCompleteness: 'box_confirmed' }
              : isPartialGraph
                ? { partial: true, graphCompleteness: cartCallTruncated ? 'partial_truncated' : 'partial_containment_only' }
                : {}),
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }

        if (action === 'children') {
          const childNodes: Array<{ nuid: string; title: string; sig: string; rel: string; axis: string; arrow: string }> = [];
          const seenChild = new Set<string>();

          for (const cNuid of adj.childrenByParent.get(card.nuid) ?? []) {
            if (seenChild.has(cNuid)) continue;
            const child = getVisibleCardCached(world, cNuid, eff.observer, eff.role, visCache);
            if (!child) continue;
            seenChild.add(child.nuid);
            childNodes.push({
              nuid: child.nuid,
              title: child.title,
              sig: child.sig || child.type,
              rel: 'contains_place',
              axis: 'spatial',
              arrow: formatDirectionalLinkArrow(card.title, 'contains_place', child.title, 'forward'),
            });
          }

          const outLinks = (adj.out.get(card.nuid) ?? []).filter(linkAllowed);
          for (const l of outLinks) {
            if (l.targetNuid === card.nuid || seenChild.has(l.targetNuid)) continue;
            const tgt = getVisibleCardCached(world, l.targetNuid, eff.observer, eff.role, visCache);
            if (!tgt) continue;
            seenChild.add(tgt.nuid);
            childNodes.push({
              nuid: tgt.nuid,
              title: tgt.title,
              sig: tgt.sig || tgt.type,
              rel: l.relationshipType,
              axis: l.axis ?? 'associative',
              arrow: formatDirectionalLinkArrow(card.title, l.relationshipType, tgt.title, l.direction),
            });
          }

          const shown = childNodes.slice(0, limit);
          const more = childNodes.length > shown.length ? `\n// (+${childNodes.length - shown.length} more children)` : '';
          const isPartialChildren =
            card.fields?.cartridge_partial_graph === true ||
            shown.some((c) => world.cards.get(c.nuid)?.fields?.cartridge_partial_graph === true);
          const partialChildSuffix = isPartialChildren
            ? ' [PARTIAL: cartridge containment only; call/import links pending LKI-046]'
            : '';
          const text = [
            `@RUNE_CONTEXT 1\n// children(${card.title}): ${childNodes.length} visible node(s)${partialChildSuffix}`,
            ...shown.map((c) => `${c.arrow} (${c.nuid}) [${c.sig}] [axis=${c.axis}]`),
            ...(shown.length === 0 ? ['// (no outgoing children or containment links)'] : []),
          ].join('\n') + more;

          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'children',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `children:${card.title}`,
            targetLoreScriptV5: `@QUERY:children("${card.title.replace(/"/g, '')}")`,
            citedNuids: [card.nuid, ...shown.map((c) => c.nuid)],
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
          });

          return makeToolResult(text, {
            ok: true,
            action: 'children',
            totalChildren: childNodes.length,
            children: shown,
            citedNuids: [card.nuid, ...shown.map((c) => c.nuid)],
            ...(isPartialChildren
              ? { partial: true, graphCompleteness: 'partial_containment_only' }
              : {}),
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }

        if (action === 'parents') {
          const parentNodes: Array<{ nuid: string; title: string; sig: string; rel: string; axis: string; arrow: string }> = [];
          const seenParent = new Set<string>();

          if (card.parentPlaceNuid) {
            const pCard = getVisibleCardCached(world, card.parentPlaceNuid, eff.observer, eff.role, visCache);
            if (pCard) {
              seenParent.add(pCard.nuid);
              parentNodes.push({
                nuid: pCard.nuid,
                title: pCard.title,
                sig: pCard.sig || pCard.type,
                rel: 'contains_place',
                axis: 'spatial',
                arrow: formatDirectionalLinkArrow(pCard.title, 'contains_place', card.title, 'forward'),
              });
            }
          }

          for (const l of (adj.inc.get(card.nuid) ?? []).filter(linkAllowed)) {
            if (l.sourceNuid === card.nuid || seenParent.has(l.sourceNuid)) continue;
            const src = getVisibleCardCached(world, l.sourceNuid, eff.observer, eff.role, visCache);
            if (!src) continue;
            seenParent.add(src.nuid);
            parentNodes.push({
              nuid: src.nuid,
              title: src.title,
              sig: src.sig || src.type,
              rel: l.relationshipType,
              axis: l.axis ?? 'associative',
              arrow: formatDirectionalLinkArrow(src.title, l.relationshipType, card.title, l.direction),
            });
          }

          const shown = parentNodes.slice(0, limit);
          const more = parentNodes.length > shown.length ? `\n// (+${parentNodes.length - shown.length} more parents)` : '';
          const isPartialParents =
            card.fields?.cartridge_partial_graph === true ||
            shown.some((p) => world.cards.get(p.nuid)?.fields?.cartridge_partial_graph === true);
          const partialParentSuffix = isPartialParents
            ? ' [PARTIAL: cartridge containment only; call/import links pending LKI-046]'
            : '';
          const text = [
            `@RUNE_CONTEXT 1\n// parents(${card.title}): ${parentNodes.length} visible node(s)${partialParentSuffix}`,
            ...shown.map((p) => `${p.arrow} (${p.nuid}) [${p.sig}] [axis=${p.axis}]`),
            ...(shown.length === 0 ? ['// (no visible parent nodes)'] : []),
          ].join('\n') + more;

          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'parents',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `parents:${card.title}`,
            targetLoreScriptV5: `@QUERY:parents("${card.title.replace(/"/g, '')}")`,
            citedNuids: [card.nuid, ...shown.map((p) => p.nuid)],
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
          });

          return makeToolResult(text, {
            ok: true,
            action: 'parents',
            totalParents: parentNodes.length,
            parents: shown,
            citedNuids: [card.nuid, ...shown.map((p) => p.nuid)],
            ...(isPartialParents
              ? { partial: true, graphCompleteness: 'partial_containment_only' }
              : {}),
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }

        if (action === 'bfs') {
          const maxDepth = Math.max(1, Math.min(8, args.depth ?? 2));
          const dirMode = args.directionMode ?? 'both';
          const visited = new Set<string>([card.nuid]);
          const queue: Array<{ nuid: string; depth: number }> = [{ nuid: card.nuid, depth: 0 }];
          const discovered: Array<{ nuid: string; title: string; sig: string; depth: number; edgeArrow: string }> = [];

          while (queue.length > 0 && discovered.length < limit * 2) {
            const cur = queue.shift()!;
            if (cur.depth >= maxDepth) continue;
            const curCard = getVisibleCardCached(world, cur.nuid, eff.observer, eff.role, visCache);
            if (!curCard) continue;

            const allowRootHub = card.nuid === ROOT_ANCHOR_NUID;
            const neighbors: Array<{ nextNuid: string; arrow: string }> = [];
            if (dirMode === 'both' || dirMode === 'outgoing') {
              for (const l of (adj.out.get(cur.nuid) ?? []).filter(linkAllowed)) {
                if (!allowRootHub && l.targetNuid === ROOT_ANCHOR_NUID) continue;
                const tgt = getVisibleCardCached(world, l.targetNuid, eff.observer, eff.role, visCache);
                if (tgt) {
                  neighbors.push({
                    nextNuid: tgt.nuid,
                    arrow: formatDirectionalLinkArrow(curCard.title, l.relationshipType, tgt.title, l.direction),
                  });
                }
              }
            }
            if (dirMode === 'both' || dirMode === 'incoming') {
              for (const l of (adj.inc.get(cur.nuid) ?? []).filter(linkAllowed)) {
                if (!allowRootHub && l.sourceNuid === ROOT_ANCHOR_NUID) continue;
                const src = getVisibleCardCached(world, l.sourceNuid, eff.observer, eff.role, visCache);
                if (src) {
                  neighbors.push({
                    nextNuid: src.nuid,
                    arrow: formatDirectionalLinkArrow(src.title, l.relationshipType, curCard.title, l.direction),
                  });
                }
              }
            }

            for (const nb of neighbors) {
              if (visited.has(nb.nextNuid)) continue;
              visited.add(nb.nextNuid);
              const nextCard = getVisibleCardCached(world, nb.nextNuid, eff.observer, eff.role, visCache);
              if (!nextCard) continue;
              discovered.push({
                nuid: nextCard.nuid,
                title: nextCard.title,
                sig: nextCard.sig || nextCard.type,
                depth: cur.depth + 1,
                edgeArrow: nb.arrow,
              });
              queue.push({ nuid: nextCard.nuid, depth: cur.depth + 1 });
              if (discovered.length >= limit * 2) break;
            }
          }

          const shown = discovered.slice(0, limit);
          const more = discovered.length > shown.length ? `\n// (+${discovered.length - shown.length} more nodes reached)` : '';
          const isPartialBfs =
            card.fields?.cartridge_partial_graph === true ||
            shown.some((d) => world.cards.get(d.nuid)?.fields?.cartridge_partial_graph === true);
          const partialBfsSuffix = isPartialBfs
            ? ' [PARTIAL: cartridge containment only; call/import links pending LKI-046]'
            : '';
          const text = [
            `@RUNE_CONTEXT 1\n// bfs(${card.title}, depth=${maxDepth}, direction=${dirMode}): ${discovered.length} node(s)${partialBfsSuffix}`,
            ...shown.map((d) => `[hop=${d.depth}] ${d.edgeArrow} (${d.nuid}) [${d.sig}]`),
            ...(shown.length === 0 ? ['// (isolated node — 0 visible neighbors)'] : []),
          ].join('\n') + more;

          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'bfs',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `bfs:${card.title}`,
            targetLoreScriptV5: `@QUERY:bfs("${card.title.replace(/"/g, '')}", ${maxDepth})`,
            citedNuids: [card.nuid, ...shown.map((d) => d.nuid)],
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
          });

          return makeToolResult(text, {
            ok: true,
            action: 'bfs',
            startNuid: card.nuid,
            depth: maxDepth,
            directionMode: dirMode,
            totalNodes: discovered.length,
            nodes: shown,
            citedNuids: [card.nuid, ...shown.map((d) => d.nuid)],
            ...(isPartialBfs
              ? { partial: true, graphCompleteness: 'partial_containment_only' }
              : {}),
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }

        if (action === 'path') {
          let targetCard: CoreCardRecord | null = null;
          if (args.targetEntity) {
            const tgtRes = session.resolveVisibleCardRefDetailed(args.targetEntity, eff.observer, eff.role);
            if (isKvasirRefFailure(tgtRes)) {
              return formatKvasirRefError(tgtRes, args.targetEntity, {
                action: 'path',
                error: 'target_not_visible',
              });
            }
            targetCard = tgtRes.card;
          }
          if (!targetCard) {
            return makeToolResult(
              `[Heimdall / Huginn] Path target "${args.targetEntity ?? ''}" not found or sealed to observer "${eff.observer}".`,
              { ok: false, action: 'path', error: 'target_not_visible' },
              true,
            );
          }
          visCache.set(targetCard.nuid, targetCard);
          const maxDepth = Math.max(2, Math.min(8, args.depth ?? 6));
          const dirMode = args.directionMode ?? 'both';

          const runShortestPath = (allowReverse: boolean): Array<{ fromNuid: string; toNuid: string; arrow: string }> | null => {
            if (card.nuid === targetCard.nuid) return [];
            const visited = new Set<string>([card.nuid]);
            const parent = new Map<string, { prev: string; arrow: string }>();
            const queue: Array<{ nuid: string; depth: number }> = [{ nuid: card.nuid, depth: 0 }];

            while (queue.length > 0) {
              const cur = queue.shift()!;
              if (cur.depth >= maxDepth) continue;
              const curCard = getVisibleCardCached(world, cur.nuid, eff.observer, eff.role, visCache);
              if (!curCard) continue;

              const allowRootHub = card.nuid === ROOT_ANCHOR_NUID || targetCard.nuid === ROOT_ANCHOR_NUID;
              const steps: Array<{ nextNuid: string; arrow: string }> = [];
              if (dirMode === 'both' || dirMode === 'outgoing') {
                for (const l of (adj.out.get(cur.nuid) ?? []).filter(linkAllowed)) {
                  if (!allowRootHub && l.targetNuid === ROOT_ANCHOR_NUID) continue;
                  const tgt = getVisibleCardCached(world, l.targetNuid, eff.observer, eff.role, visCache);
                  if (tgt) {
                    steps.push({
                      nextNuid: tgt.nuid,
                      arrow: formatDirectionalLinkArrow(curCard.title, l.relationshipType, tgt.title, l.direction),
                    });
                  }
                }
              }
              if (allowReverse && (dirMode === 'both' || dirMode === 'incoming')) {
                for (const l of (adj.inc.get(cur.nuid) ?? []).filter(linkAllowed)) {
                  if (!allowRootHub && l.sourceNuid === ROOT_ANCHOR_NUID) continue;
                  const src = getVisibleCardCached(world, l.sourceNuid, eff.observer, eff.role, visCache);
                  if (src) {
                    steps.push({
                      nextNuid: src.nuid,
                      arrow: formatDirectionalLinkArrow(src.title, l.relationshipType, curCard.title, l.direction),
                    });
                  }
                }
              }

              for (const st of steps) {
                if (visited.has(st.nextNuid)) continue;
                visited.add(st.nextNuid);
                parent.set(st.nextNuid, { prev: cur.nuid, arrow: st.arrow });
                if (st.nextNuid === targetCard.nuid) {
                  const chain: Array<{ fromNuid: string; toNuid: string; arrow: string }> = [];
                  let cursor: string | undefined = targetCard.nuid;
                  while (cursor && cursor !== card.nuid) {
                    const p = parent.get(cursor);
                    if (!p) break;
                    chain.unshift({ fromNuid: p.prev, toNuid: cursor, arrow: p.arrow });
                    cursor = p.prev;
                  }
                  return chain;
                }
                queue.push({ nuid: st.nextNuid, depth: cur.depth + 1 });
              }
            }
            return null;
          };

          let chain = runShortestPath(dirMode === 'incoming');
          let usedUndirectedBridge = false;
          if (!chain && dirMode === 'both') {
            chain = runShortestPath(true);
            usedUndirectedBridge = Boolean(chain);
          }

          const citedNuids = [card.nuid, ...(chain ?? []).map((h) => h.toNuid)];
          const isPartialPath =
            card.fields?.cartridge_partial_graph === true ||
            targetCard.fields?.cartridge_partial_graph === true ||
            citedNuids.some((id) => world.cards.get(id)?.fields?.cartridge_partial_graph === true);
          const partialPathSuffix = isPartialPath
            ? ' [PARTIAL: cartridge containment only; call/import links pending LKI-046]'
            : '';
          const text = chain
            ? [
                `@RUNE_CONTEXT 1\n// path("${card.title}" -> "${targetCard.title}"): ${chain.length} hop(s)${usedUndirectedBridge ? ' (bidirectional traversal)' : ''}${partialPathSuffix}`,
                ...chain.map((h, i) => `  ${i + 1}. ${h.arrow}`),
              ].join('\n')
            : `@RUNE_CONTEXT 1\n// No visible path within ${maxDepth} hops between "${card.title}" and "${targetCard.title}".${partialPathSuffix}`;

          session.crucible.recordStep({
            tool: 'odin_huginn',
            action: 'path',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `path:${card.title}->${targetCard.title}`,
            targetLoreScriptV5: `@QUERY:path("${card.title.replace(/"/g, '')}", "${targetCard.title.replace(/"/g, '')}")`,
            citedNuids,
            tbdBefore: getTbdCount(),
            tbdAfter: getTbdCount(),
            rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
          });

          return makeToolResult(text, {
            ok: Boolean(chain),
            action: 'path',
            found: Boolean(chain),
            hops: chain?.length ?? 0,
            path: chain ?? [],
            citedNuids,
            ...(isPartialPath
              ? { partial: true, graphCompleteness: 'partial_containment_only' }
              : {}),
            clampedFromEscalation: eff.clampedFromEscalation,
          });
        }

        // compare
        let other: CoreCardRecord | null = null;
        if (args.targetEntity) {
          const otherRes = session.resolveVisibleCardRefDetailed(args.targetEntity, eff.observer, eff.role);
          if (isKvasirRefFailure(otherRes)) {
            return formatKvasirRefError(otherRes, args.targetEntity, {
              action: 'compare',
              error: 'target_not_visible',
            });
          }
          other = otherRes.card;
        }
        if (!other) {
          return makeToolResult(
            `[Heimdall / Huginn] Comparison target "${args.targetEntity ?? ''}" not found or sealed.`,
            { ok: false, action: 'compare', error: 'target_not_visible' },
            true,
          );
        }
        const lidA = formatLidSummaryLine(session, card, eff.observer, eff.role);
        const lidB = formatLidSummaryLine(session, other, eff.observer, eff.role);
        if (!lidA || !lidB) {
          return makeToolResult(
            `[Heimdall / Huginn] Comparison target "${!lidA ? args.entity ?? '' : args.targetEntity ?? ''}" not found or sealed.`,
            { ok: false, action: 'compare', error: 'target_not_visible' },
            true,
          );
        }

        const neighborsOf = (nuid: string): Set<string> => {
          const s = new Set<string>();
          for (const l of adj.out.get(nuid) ?? []) if (linkAllowed(l) && l.targetNuid !== ROOT_ANCHOR_NUID) s.add(l.targetNuid);
          for (const l of adj.inc.get(nuid) ?? []) if (linkAllowed(l) && l.sourceNuid !== ROOT_ANCHOR_NUID) s.add(l.sourceNuid);
          return s;
        };
        const nA = neighborsOf(card.nuid);
        const nB = neighborsOf(other.nuid);
        const sharedNeighborTitles: string[] = [];
        for (const nid of nA) {
          if (!nB.has(nid)) continue;
          const nc = getVisibleCardCached(world, nid, eff.observer, eff.role, visCache);
          if (nc) sharedNeighborTitles.push(nc.title);
          if (sharedNeighborTitles.length >= 10) break;
        }

        const allKeys = Array.from(
          new Set([...Object.keys(card.fields ?? {}), ...Object.keys(other.fields ?? {})]),
        ).filter((k) => k !== 'mcp_provenance_actor');
        const fieldLines = allKeys.slice(0, 12).map((k) => {
          const va = card.fields?.[k] ?? '[TBD]';
          const vb = other.fields?.[k] ?? '[TBD]';
          return `  - ${k}: "${String(va).slice(0, 80)}"  vs  "${String(vb).slice(0, 80)}"`;
        });

        const text = [
          `@RUNE_CONTEXT 1\n// Compare [[${card.title}]] vs [[${other.title}]]`,
          lidA.line,
          lidB.line,
          `// Shared Neighbors (${sharedNeighborTitles.length}): ${sharedNeighborTitles.join(', ') || 'none'}`,
          ...(fieldLines.length > 0 ? ['// Field Comparison:', ...fieldLines] : []),
        ].join('\n');

        return makeToolResult(text, {
          ok: true,
          action: 'compare',
          a: lidA.lid,
          b: lidB.lid,
          sharedNeighbors: sharedNeighborTitles,
          citedNuids: [card.nuid, other.nuid],
        });
      }

      let resolvedCatalogueEntity = args.entity;
      let resolvedCatalogueTarget = args.targetEntity;
      let resolvedLookupCard: CoreCardRecord | null = null;
      if (args.entity && (action === 'lookup' || action === 'who_knows')) {
        const entityRes = session.resolveVisibleCardRefDetailed(args.entity, eff.observer, eff.role);
        if (isKvasirRefAmbiguous(entityRes)) {
          return formatKvasirRefError(entityRes, args.entity, { action });
        }
        if (entityRes.ok) {
          resolvedCatalogueEntity = entityRes.card.nuid;
          if (action === 'lookup') resolvedLookupCard = entityRes.card;
        }
      }
      if (args.targetEntity && (action === 'lookup' || action === 'who_knows')) {
        const tgtRes = session.resolveVisibleCardRefDetailed(args.targetEntity, eff.observer, eff.role);
        if (isKvasirRefAmbiguous(tgtRes)) {
          return formatKvasirRefError(tgtRes, args.targetEntity, { action });
        }
        if (tgtRes.ok) {
          resolvedCatalogueTarget = tgtRes.card.nuid;
        }
      }

      const opRes = executeCatalogueOp(
        engine,
        worldId,
        {
          op: action as OdinCatalogueOpName,
          entity: resolvedCatalogueEntity,
          targetEntity: resolvedCatalogueTarget,
          axis: args.axis,
          text: args.query,
          depth: args.depth,
        },
        { observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator },
      );

      let textOut = `@RUNE_CONTEXT 1\n${opRes.summary}`;
      let lidAttachment: Record<string, unknown> | undefined;
      if (action === 'lookup' && resolvedLookupCard) {
        const fl = formatLidSummaryLine(session, resolvedLookupCard, eff.observer, eff.role);
        if (fl) {
          textOut = `@RUNE_CONTEXT 1\n${fl.line}`;
          lidAttachment = fl.lid;
        }
      }

      const lsQuery = `// huginn:${action}`;

      session.crucible.recordStep({
        tool: 'odin_huginn',
        action,
        observer: eff.observer,
        role: eff.role,
        deterministicOrganSolved: true,
        sourceText: `${action}:${args.entity ?? args.query ?? ''}`,
        targetLoreScriptV5: lsQuery,
        citedNuids: opRes.citedNuids,
        tbdBefore: getTbdCount(),
        tbdAfter: getTbdCount(),
        rejectReason: eff.clampedFromEscalation ? 'seal_leak' : 'none',
      });

      const lookupAnswerLabel =
        resolvedLookupCard && typeof resolvedLookupCard.fields?.cartridge_answer_label === 'string'
          ? resolvedLookupCard.fields.cartridge_answer_label
          : undefined;
      const lookupCartridgeSub =
        resolvedLookupCard && typeof resolvedLookupCard.fields?.cartridge_subsystem_id === 'string'
          ? resolvedLookupCard.fields.cartridge_subsystem_id
          : undefined;
      return makeToolResult(
        textOut,
        {
          ok: opRes.ok,
          action,
          summary: opRes.summary,
          citedNuids: opRes.citedNuids,
          ...(lookupAnswerLabel ? { answerLabel: lookupAnswerLabel } : {}),
          ...(lookupCartridgeSub ? { cartridgeSubsystemId: lookupCartridgeSub } : {}),
          ...(lidAttachment ? { lid: lidAttachment } : { data: opRes.data }),
          clampedFromEscalation: eff.clampedFromEscalation,
        },
        !opRes.ok,
      );
    },
  };

  // 2. ODIN_MUNINN — Token-Budgeted @RUNE_CONTEXT 1 Horizon & Episodic Memory
  const muninnSchema = z.object({
    action: z
      .enum(['context', 'recall', 'note', 'token_metrics', 'realize', 'stage_proposal', 'list_proposals'])
      .default('context')
      .describe('Compile @RUNE_CONTEXT 1, recall/note memory, measure compression, or realize grounded EvidencePacket.'),
    focalEntity: z.string().optional().describe('Focal card title or NUID for @RUNE_CONTEXT 1 assembly or focal token_metrics.'),
    prose: z.string().optional().describe('Raw prose text to measure directly in token_metrics.'),
    query: z.string().optional().describe('Recall query or raw prose text for token_metrics comparison.'),
    summary: z.string().optional().describe('Episodic memory summary when action="note".'),
    purpose: z
      .enum(['research', 'engineering', 'synthesis', 'analysis', 'writing', 'general', 'dialogue', 'combat', 'travel'])
      .optional()
      .describe('Domain-general context assembly purpose.'),
    maxTokens: z.number().int().min(64).max(16384).optional().describe('Hard token budget cap for compiled @RUNE_CONTEXT 1.'),
    packetType: z.enum(['context', 'reasoning', 'gap']).optional().describe('Packet type.'),
    embedGapsInReasoning: z.boolean().optional().describe('Embed gaps in reasoning.'),
    proposal: z.union([z.string(), z.record(z.unknown())]).optional().describe('Proposal JSON/text (mem).'),
    deliveryMode: z.enum(['full', 'delta']).optional().describe('full|delta.'),
    fromRevision: z.number().int().min(0).optional().describe('Delta base rev.'),
    salience: z.number().int().min(0).max(1000).optional().describe('Memory salience (0-1000) for action="note".'),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinMuninn: McpToolDefinition<typeof muninnSchema> = {
    name: 'odin_muninn',
    title: 'Odin Muninn — Fractal @RUNE_CONTEXT 1 Compiler',
    description:
      'Compile token-budgeted @RUNE_CONTEXT 1 working horizons, recall or store observer-scoped episodic memories, and measure symbolic token compression vs raw prose.',
    schema: muninnSchema,
    readOnlyHint: false,
    organGroup: 'core',
    handler: (args) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const dispatcher = createMcpToolDispatcher(engine);
      const worldId = session.getWorldId();

      if (args.action === 'recall') {
        const memories = dispatcher.memory_recall(
          { worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator },
          { query: args.query },
        );
        const allMemories = Array.isArray(memories) ? memories : [];
        const list = allMemories.slice(0, 50);
        const recallWorld = session.getWorld();
        const recallRevision =
          (Number.isInteger(recallWorld.tick) && recallWorld.tick >= 0 ? recallWorld.tick : 0) +
          (Array.isArray(recallWorld.changes) ? recallWorld.changes.length : 0);
        const recallRolePerm = eff.role === 'creator'
          ? 1000
          : (eff.role === 'player' || eff.role === 'external' || eff.role === 'npc-agent' ? 500 : 800);
        const memoryReferences: LoreMemoryReference[] = list.map((m, idx) => ({
          id: `mem:${m.tick}:${idx}`,
          summary: String(m.summary ?? ''),
          sourceEventIds: [`tick:${m.tick}`],
          provenance: 'odin_muninn:episodic',
        }));
        const recallPkt = serializeMcpContextPacket({
          packetType: 'context',
          epistemicAuthority: 'canon',
          producer: 'odin_muninn',
          contextRevision: recallRevision,
          boundaryState: 'open',
          epistemicPermMilli: recallRolePerm,
          causalPermMilli: 1000,
          queryTextArgs: [args.query],
          maxTokens: args.maxTokens ?? 1200,
          nodes: [],
          edges: [],
          passages: [],
          memoryReferences,
          customPayload: {
            count: list.length,
            passages: [],
            returnedCount: list.length,
            totalCount: allMemories.length,
            ...(args.query ? { query: args.query } : {}),
          },
        });
        const keptCount = recallPkt.memoryReferences.length;
        const keptMemories = list.slice(0, keptCount);
        recordSessionEnvelopeDigest(session, recallPkt.packetMeta.contentHash, recallRevision);
        return makeToolResult(recallPkt.text, {
          ok: true,
          action: 'recall',
          count: keptCount,
          returnedCount: keptCount,
          totalCount: allMemories.length,
          memories: keptMemories,
          tokensIn: recallPkt.tokensIn,
          tokensOut: recallPkt.tokensOut,
          estimatedTokens: recallPkt.estimatedTokens,
          maxTokens: recallPkt.maxTokens,
          truncated: recallPkt.truncated,
          packetMeta: recallPkt.packetMeta,
        });
      }

      if (args.action === 'note') {
        if (session.security.readOnly) {
          return makeToolResult('[Heimdall] Session is read-only; episodic memory writes are disabled.', { ok: false, error: 'read_only' }, true);
        }
        const summary = String(args.summary ?? args.query ?? '').trim();
        if (!summary) {
          return makeToolResult('Missing "summary" for episodic note.', { ok: false, error: 'missing_summary' }, true);
        }
        let subj: string | undefined;
        if (args.focalEntity) {
          const subjRes = session.resolveVisibleCardRefDetailed(args.focalEntity, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(subjRes)) {
            return formatKvasirRefError(subjRes, args.focalEntity, { action: 'note' });
          }
          subj = subjRes.ok ? subjRes.card.nuid : undefined;
        }
        const recorded = dispatcher.memory_note(
          { worldId, observer: eff.observer, role: eff.role, actor: `mcp:${eff.observer}` },
          { summary, subjectNuid: subj, salience: args.salience ?? 700 },
        );
        session.persistVault();
        return makeToolResult(`@RUNE_CONTEXT 1\n// Recorded episodic memory note for ${eff.observer}`, {
          ok: true,
          action: 'note',
          recorded,
        });
      }

      if (args.action === 'realize') {
        const queryEntities = [args.focalEntity, args.query]
          .map((s) => String(s ?? '').trim())
          .filter(Boolean);
        const packet = buildEvidencePacket(engine, worldId, queryEntities, {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
          ...(args.maxTokens !== undefined ? { tokenBudget: args.maxTokens } : {}),
          rspEngine: session.getRspEngine(),
        });
        const realized = realizeEvidencePacket(packet, {
          seed: session.getWorld().tick,
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Realized EvidencePacket (register=${realized.register}, facts=${realized.citedFactIds.length}, spans=${realized.citedSpanIds.length}, gaps=${realized.tbdGaps.length})\n${realized.text}`,
          {
            ok: true,
            action: 'realize',
            realized,
            packet,
          },
        );
      }

      if (args.action === 'token_metrics' && (args.prose || args.query) && !args.focalEntity) {
        const rawProse = String(args.prose ?? args.query ?? '').trim();
        const analysis = analyzeLargeProseInChunks(rawProse, {
          maxChunkChars: 12000,
          lexicon: session.getLexicon(),
        });
        const compactLines: string[] = ['@RUNE_CONTEXT 1'];
        for (const chunk of analysis.nounChunks.slice(0, 16)) {
          const title = String(chunk.head || chunk.text || '').trim();
          if (title) compactLines.push(`@NODE [[${title}]] [${chunk.inferredSig || 'CPT'}]`);
        }
        for (const triple of analysis.svoTriples.slice(0, 24)) {
          const rel = String(triple.verbLemma || triple.verb || 'relates_to')
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_');
          compactLines.push(`[[${triple.subject}]]>>${rel}>>[[${triple.object}]]`);
        }
        if (compactLines.length === 1) {
          compactLines.push(`// keyterms: ${analysis.keyterms.slice(0, 8).map((k) => k.term).join(', ') || 'none'}`);
        }
        const compiledLore = compactLines.join('\n');
        const metrics = computeCompressionMetrics(rawProse, compiledLore, compiledLore);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Token Compression Metrics (measured supplied text: ${rawProse.length} chars)\n` +
            `rawTokens=${metrics.rawTokens} compiledLoreTokens=${metrics.loreContextTokens} savings=${metrics.tokenSavingsPct.toFixed(1)}% ratio=${metrics.compressionRatio.toFixed(2)}x\n` +
            `--- COMPILED SAMPLE ---\n${compiledLore}`,
          { ok: true, action: 'token_metrics', measuredInputText: true, metrics, compiledLore },
        );
      }

      const askedFocal = String(args.focalEntity ?? '').trim();
      const askedQuery = String(args.query ?? '').trim();
      const requestedPacketType = args.packetType ?? 'context';
      const world = session.getWorld();
      const contextRevision =
        (Number.isInteger(world.tick) && world.tick >= 0 ? world.tick : 0) +
        (Array.isArray(world.changes) ? world.changes.length : 0);

      // Heimdall sealed-first role mask helper: applied BEFORE zoom, kinetics, claim/gap extraction, or budgeting.
      const maskVisible = (raw: CoreCardRecord | null | undefined) =>
        applyHeimdallRoleMask(world, raw, eff.observer, eff.role);

      let focalRaw: CoreCardRecord | null = null;
      let focalMiss: KvasirResolutionFailure | null = null;
      if (askedFocal) {
        const focalRes = session.resolveVisibleCardRefDetailed(askedFocal, eff.observer, eff.role);
        if (isKvasirRefAmbiguous(focalRes)) {
          return formatKvasirRefError(focalRes, askedFocal, { action: args.action });
        }
        if (isKvasirRefFailure(focalRes)) {
          focalMiss = focalRes;
        } else {
          focalRaw = focalRes.card;
        }
      }
      const focalMasked = focalRaw ? maskVisible(focalRaw) : null;
      const focalByName = focalMasked?.card ?? null;
      const focalIsMultiWordQuestion = Boolean(askedFocal && !focalByName && askedFocal.includes(' '));
      if (askedFocal && !focalByName && !focalIsMultiWordQuestion) {
        return formatKvasirRefError(
          focalMiss ?? { ok: false, error: 'not_found_or_inaccessible' },
          askedFocal,
          {
            action: args.action,
            matchCount: 0,
            nodes: [],
            passages: [],
          },
        );
      }
      const question = askedQuery || (focalIsMultiWordQuestion ? askedFocal : '');
      const ranked = question
        ? engine.queries.card
            .search({
              worldId,
              query: question,
              match: 'terms',
              observer: eff.observer,
              role: eff.role,
              actingForCreator: eff.actingForCreator,
            })
            .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
            .map((c) => maskVisible(c)?.card ?? null)
            .filter((c): c is CoreCardRecord => c !== null)
        : [];
      const isPassageCard = (c: CoreCardRecord): boolean =>
        (c.tags ?? []).includes('yggdrasil-passage');
      const readSourceStart = (c: CoreCardRecord): number | null => {
        const direct = c.fields?.source_start;
        if (typeof direct === 'number' && Number.isInteger(direct) && direct >= 0) return direct;
        const span = c.fields?.source_span;
        if (Array.isArray(span) && typeof span[0] === 'number' && Number.isInteger(span[0]) && span[0] >= 0) {
          return span[0];
        }
        return null;
      };
      const readSourceEnd = (c: CoreCardRecord): number | null => {
        const direct = c.fields?.source_end;
        if (typeof direct === 'number' && Number.isInteger(direct) && direct >= 0) return direct;
        const span = c.fields?.source_span;
        if (Array.isArray(span) && typeof span[1] === 'number' && Number.isInteger(span[1]) && span[1] >= 0) {
          return span[1];
        }
        return null;
      };
      const maxTokens = args.maxTokens ?? 1200;
      const queryTextArgs = [askedQuery || question, askedFocal, args.purpose];
      const scopeKey = `${eff.observer}|${eff.role}|${askedFocal}|${question}`;

      const shadowQueuePath = path.join(session.getWorkspacePaths().dir, FENSALIR_SHADOW_SIDECAR_FILENAME);

      if (args.action === 'list_proposals') {
        const listed = listStagedProposals(session, world, {
          shadowQueuePath,
          readOnly: session.security.readOnly,
          contextRevision,
          maxTokens,
          observer: eff.observer,
          role: eff.role,
        });
        return makeToolResult(listed.text, {
          ok: true,
          action: 'list_proposals',
          proposals: listed.proposals,
          queuedCount: listed.queuedCount,
          ...(listed.restricted ? { restricted: true } : {}),
          stagingPersistence: listed.stagingPersistence,
          ...(listed.stagingFile ? { stagingFile: listed.stagingFile } : {}),
          stagingCap: 32,
          commitOpsCount: 0,
          tokensIn: listed.tokensIn,
          tokensOut: listed.tokensOut,
          estimatedTokens: listed.estimatedTokens,
          maxTokens: listed.maxTokens,
          truncated: listed.truncated,
          packetMeta: listed.packetMeta,
        });
      }

      if (args.action === 'stage_proposal') {
        const res = evaluateAndStageProposal(session, world, {
          observer: eff.observer,
          role: eff.role,
          contextRevision,
          rawProposal: args.proposal,
          maxTokens,
          readCardBoxContent: (c) => session.readCardBoxContent(c, eff.observer, eff.role),
          shadowQueuePath,
          readOnly: session.security.readOnly,
        });
        return makeToolResult(
          res.text,
          {
            ok: res.ok,
            action: 'stage_proposal',
            status: res.status,
            stagedInShadow: res.stagedInShadow,
            stagingPersistence: res.stagingPersistence,
            ...(res.stagingFile ? { stagingFile: res.stagingFile } : {}),
            queuedCount: res.queuedCount,
            stagingCap: 32,
            commitOpsCount: 0,
            rejectReasons: res.rejectReasons,
            quarantineReasons: res.quarantineReasons,
            tokensIn: res.tokensIn,
            tokensOut: res.tokensOut,
            estimatedTokens: res.estimatedTokens,
            maxTokens: res.maxTokens,
            truncated: res.truncated,
            ...(res.packetMeta ? { packetMeta: res.packetMeta } : {}),
          },
          !res.ok,
        );
      }

      // Typed M2 Reasoning / Gap packets (Heimdall sealed-first, zero canon mutation)
      if (args.action === 'context' && (requestedPacketType === 'reasoning' || requestedPacketType === 'gap')) {
        const allMaskedVisible = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
          .map((c) => maskVisible(c))
          .filter((m): m is NonNullable<typeof m> => m !== null)
          .sort((a, b) => compareCodeUnit(a.card.nuid, b.card.nuid));

        const visiblePassageMasks = allMaskedVisible.filter((m) => isPassageCard(m.card));
        const visibleByNuid = new Map<string, CoreCardRecord>();
        for (const m of allMaskedVisible) visibleByNuid.set(m.card.nuid, m.card);

        // Group-order split sections deterministically (matches huginn ask)
        const srcCounts = new Map<string, number>();
        const minBySrc = new Map<string, string>();
        for (const m of visiblePassageMasks) {
          const st = typeof m.card.fields?.source_title === 'string' && m.card.fields.source_title.trim()
            ? m.card.fields.source_title.trim()
            : '';
          if (!st) continue;
          srcCounts.set(st, (srcCounts.get(st) ?? 0) + 1);
          const prev = minBySrc.get(st);
          if (prev === undefined || compareCodeUnit(m.card.nuid, prev) < 0) minBySrc.set(st, m.card.nuid);
        }
        const orderedPassageMasks = [...visiblePassageMasks].sort((a, b) => {
          const stA = typeof a.card.fields?.source_title === 'string' ? a.card.fields.source_title.trim() : '';
          const stB = typeof b.card.fields?.source_title === 'string' ? b.card.fields.source_title.trim() : '';
          const mA = stA !== '' && (srcCounts.get(stA) ?? 0) >= 2 && readSourceStart(a.card) !== null;
          const mB = stB !== '' && (srcCounts.get(stB) ?? 0) >= 2 && readSourceStart(b.card) !== null;
          if (mA && mB && stA === stB) {
            return (readSourceStart(a.card)! - readSourceStart(b.card)!) || compareCodeUnit(a.card.nuid, b.card.nuid);
          }
          const kA = mA ? (minBySrc.get(stA) ?? a.card.nuid) : a.card.nuid;
          const kB = mB ? (minBySrc.get(stB) ?? b.card.nuid) : b.card.nuid;
          return compareCodeUnit(kA, kB) || compareCodeUnit(a.card.nuid, b.card.nuid);
        });

        const passageNuidsSet = new Set(orderedPassageMasks.map((m) => m.card.nuid));
        const knownEntities = Array.from(
          new Set(
            allMaskedVisible
              .filter((m) => !passageNuidsSet.has(m.card.nuid))
              .map((m) => m.card.title.trim())
              .filter((t) => t.length > 0),
          ),
        ).sort(compareCodeUnit);

        const narratorStore = session.getNarratorReadingStore?.();
        const visibleSourceTitles = new Set<string>();
        const reasoningPassages: ReasoningPassageInput[] = orderedPassageMasks.map((m, idx) => {
          const st = String(m.card.fields?.source_title ?? m.card.title).trim();
          if (st) visibleSourceTitles.add(st);
          const activeReading = narratorStore?.getActive(st) ?? null;
          const explicitSpeaker =
            typeof m.card.fields?.speaker === 'string' && m.card.fields.speaker.trim()
              ? m.card.fields.speaker.trim()
              : null;
          return {
            passageId: m.card.nuid,
            text: session.readCardBoxContent(m.card, eff.observer, eff.role),
            title: m.card.title,
            speaker: explicitSpeaker ?? activeReading?.boundName ?? null,
            storyOrderBase: idx * 1000,
            boundary: m.card.boundary ?? null,
            parentPlaceNuid: m.card.parentPlaceNuid ?? null,
          };
        });

        const narratorBindings = Array.from(visibleSourceTitles)
          .sort(compareCodeUnit)
          .map((sourceTitle) => {
            const r = narratorStore?.getActive(sourceTitle) ?? null;
            if (!r) return null;
            return {
              sourceTitle,
              boundName: r.boundName,
              status: r.status,
              readingId: r.readingId,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        // Strictly double-check TBD frontier through Heimdall role mask so sealed nodes never leak into gaps/counts
        const maskedFrontier = engine.queries.tbd
          .frontier({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((f) => visibleByNuid.has(f.nuid))
          .sort((a, b) => compareCodeUnit(a.nuid, b.nuid) || compareCodeUnit(a.field, b.field));

        const gapEntries: RuneGapEntry[] = maskedFrontier.slice(0, 16).map((f) => {
          const c = visibleByNuid.get(f.nuid)!;
          return {
            id: `tbd:${f.nuid}:${f.field}`,
            nuid: f.nuid,
            title: c.title,
            field: f.field,
            kind: 'tbd_frontier',
            question: f.question && !isLegacyTabletopQuestionText(f.question)
              ? f.question
              : getDomainGeneralGapQuestion(c.sig ?? 'CPT', c.title, f.field),
          };
        });

        const ansRes = question
          ? answerQuestionFromPassages(question, reasoningPassages, {
              observerRole: eff.role,
              world,
              knownEntities,
              wordTables: NEUTRAL_TEST_WORD_TABLES,
            })
          : null;

        const minEpistemic = allMaskedVisible.length > 0
          ? Math.min(...allMaskedVisible.map((m) => m.epistemicPermMilli))
          : (eff.role === 'creator'
              ? 1000
              : (eff.role === 'player' || eff.role === 'external' || eff.role === 'npc-agent' ? 500 : 800));
        const minCausal = allMaskedVisible.length > 0
          ? Math.min(...allMaskedVisible.map((m) => m.causalPermMilli))
          : 1000;

        if (requestedPacketType === 'reasoning') {
          const effectiveQuery = question || askedFocal || 'vault status';
          const resolvedAns = ansRes ?? answerQuestionFromPassages(effectiveQuery, reasoningPassages, {
            observerRole: eff.role,
            world,
            knownEntities,
            wordTables: NEUTRAL_TEST_WORD_TABLES,
          });
          const extracted = extractClaimsFromPassages(reasoningPassages, {
            observerRole: eff.role,
            world,
            knownEntities,
            wordTables: NEUTRAL_TEST_WORD_TABLES,
          });
          const contra = checkClaimContradictions(extracted.claims, {
            wordTables: NEUTRAL_TEST_WORD_TABLES,
          });

          const reasoningGaps: RuneGapEntry[] = [...gapEntries];
          if (resolvedAns.verdict === 'NOT STATED') {
            reasoningGaps.push({
              id: `unanswered:${resolvedAns.receipt.contentHash}`,
              kind: 'unanswered_query',
              question: effectiveQuery,
            });
          } else if (resolvedAns.verdict === 'CONFLICTED') {
            reasoningGaps.push({
              id: `conflict:${resolvedAns.receipt.contentHash}`,
              kind: 'conflicted_claim',
              question: effectiveQuery,
            });
          }

          const customPayload: Record<string, unknown> = {
            query: effectiveQuery,
            verdict: resolvedAns.verdict,
            answer: resolvedAns.answer,
            attributedSpeaker: resolvedAns.attributedSpeaker,
            claims: extracted.claims.slice(0, 16).map((c) => ({
              claimId: c.claimId,
              mode: c.mode,
              passageId: c.passageId,
              polarity: c.polarity,
              quote: c.quote,
              relation: c.relation,
              speaker: c.speaker,
              subject: c.subject,
              value: c.value,
            })),
            verdicts: [
              {
                decidingRule: resolvedAns.receipt.decidingRule,
                query: effectiveQuery,
                verdict: resolvedAns.verdict,
                answer: resolvedAns.answer,
              },
            ],
            contradictions: contra.conflicts.slice(0, 12).map((cf) => ({
              noteId: cf.noteId,
              kind: cf.kind,
              subject: cf.subject,
              slot: cf.slot,
              passageAId: cf.passageAId,
              passageBId: cf.passageBId,
              summary: cf.summary,
            })),
            narratorBindings,
            gapCount: reasoningGaps.length,
            gapRef: reasoningGaps.length > 0 ? `gap:${resolvedAns.receipt.contentHash}` : null,
            ...(args.embedGapsInReasoning ? { embeddedGaps: reasoningGaps } : {}),
            receiptHash: resolvedAns.receipt.contentHash,
            decidingRule: resolvedAns.receipt.decidingRule,
          };

          const pkt = serializeMcpContextPacket({
            packetType: 'reasoning',
            epistemicAuthority: 'derived_receipt',
            producer: 'odin_muninn',
            contextRevision,
            boundaryState: 'open',
            epistemicPermMilli: minEpistemic,
            causalPermMilli: minCausal,
            queryTextArgs,
            maxTokens,
            nodes: [],
            edges: [],
            passages: [],
            sourceIds: resolvedAns.receipt.checkedPassageIds,
            customPayload,
          });
          recordSessionEnvelopeDigest(session, pkt.packetMeta.contentHash, contextRevision);
          return makeToolResult(pkt.text, {
            ok: true,
            action: 'context',
            packetType: 'reasoning',
            embedGapsInReasoning: Boolean(args.embedGapsInReasoning),
            verdict: resolvedAns.verdict,
            answer: resolvedAns.answer,
            gapCount: reasoningGaps.length,
            tokensIn: pkt.tokensIn,
            tokensOut: pkt.tokensOut,
            estimatedTokens: pkt.estimatedTokens,
            maxTokens: pkt.maxTokens,
            truncated: pkt.truncated,
            packetMeta: pkt.packetMeta,
            payload: customPayload,
          });
        }

        // packetType === 'gap'
        const checkedPassageIds = ansRes
          ? [...ansRes.receipt.checkedPassageIds].sort(compareCodeUnit)
          : orderedPassageMasks.map((m) => m.card.nuid).sort(compareCodeUnit);
        const blockedConclusions: string[] = [];
        if (ansRes && ansRes.verdict === 'NOT STATED') {
          gapEntries.push({
            id: `unanswered:${ansRes.receipt.contentHash}`,
            kind: 'unanswered_query',
            question,
          });
          blockedConclusions.push(`Cannot conclude answer for "${question}": NOT STATED in visible passages.`);
        } else if (ansRes && ansRes.verdict === 'CONFLICTED') {
          gapEntries.push({
            id: `conflict:${ansRes.receipt.contentHash}`,
            kind: 'conflicted_claim',
            question,
          });
          blockedConclusions.push(`Cannot conclude answer for "${question}": conflicting claims across visible passages.`);
        }
        for (const f of maskedFrontier.slice(0, 8)) {
          const c = visibleByNuid.get(f.nuid)!;
          blockedConclusions.push(`${c.title}.${f.field} is [TBD].`);
        }

        const nextProbes: RuneNextProbe[] = [];
        let rank = 1;
        if (ansRes && ansRes.verdict === 'CONFLICTED') {
          nextProbes.push({
            rank: rank++,
            target: question,
            reason: 'conflicting_visible_claims',
            action: 'odin_synthesis:weigh_evidence',
          });
        } else if (ansRes && ansRes.verdict === 'NOT STATED') {
          nextProbes.push({
            rank: rank++,
            target: question,
            reason: 'missing_visible_evidence',
            action: 'odin_yggdrasil:ingest_or_semantic_search',
          });
        }
        for (const f of maskedFrontier.slice(0, 5)) {
          nextProbes.push({
            rank: rank++,
            target: `${f.nuid}.${f.field}`,
            reason: 'unresolved_tbd',
            action: 'odin_yggdrasil:inspect_gap',
          });
        }

        const gapPayload: Record<string, unknown> = {
          ...(question ? { query: question } : {}),
          gaps: gapEntries,
          checkedPassageIds,
          blockedConclusions,
          nextProbes,
          budgetNote: `maxTokens=${maxTokens}`,
        };

        const gapPkt = serializeMcpContextPacket({
          packetType: 'gap',
          epistemicAuthority: 'absence_map',
          producer: 'odin_muninn',
          contextRevision,
          boundaryState: 'open',
          epistemicPermMilli: minEpistemic,
          causalPermMilli: minCausal,
          queryTextArgs,
          maxTokens,
          nodes: [],
          edges: [],
          passages: [],
          sourceIds: checkedPassageIds,
          customPayload: gapPayload,
        });
        recordSessionEnvelopeDigest(session, gapPkt.packetMeta.contentHash, contextRevision);
        return makeToolResult(gapPkt.text, {
          ok: true,
          action: 'context',
          packetType: 'gap',
          gapCount: gapEntries.length,
          checkedPassageIds,
          blockedConclusions,
          nextProbes,
          tokensIn: gapPkt.tokensIn,
          tokensOut: gapPkt.tokensOut,
          estimatedTokens: gapPkt.estimatedTokens,
          maxTokens: gapPkt.maxTokens,
          truncated: gapPkt.truncated,
          packetMeta: gapPkt.packetMeta,
          payload: gapPayload,
        });
      }

      const toPacketNode = (
        card: CoreCardRecord,
        maskInfo: { boundaryState: BoundaryState; epistemicPermMilli: number; causalPermMilli: number; summaryDigest?: string },
        zoomResult: { zoom: 0 | 1 | 2; kinetics: { salienceMilli: number; tbdUncertaintyMilli: number; causalRiskMilli: number }; cooledByNovelty: boolean },
      ): LoreContextNode => {
        const facts: Record<string, string | number | boolean | null> = {};
        if (card.fields && typeof card.fields === 'object') {
          for (const [k, v] of Object.entries(card.fields)) {
            if (
              v === null
              || typeof v === 'string'
              || typeof v === 'boolean'
              || (typeof v === 'number' && Number.isFinite(v))
            ) {
              // When cooled by novelty brake to zoom:1, omit verbose summary/mention_log blobs
              if (zoomResult.zoom < 2 && (k === 'mention_log' || k === 'summary')) continue;
              facts[k] = v as string | number | boolean | null;
            }
          }
        }
        const hasNonDefaultBoundary =
          Boolean((card as { boundary?: CoreNodeBoundary }).boundary) ||
          maskInfo.boundaryState !== 'open' ||
          maskInfo.epistemicPermMilli !== 1000 ||
          maskInfo.causalPermMilli !== 1000 ||
          maskInfo.summaryDigest !== undefined;
        return {
          id: card.nuid,
          type: getCardCategoryLabel(card),
          label: card.title,
          canonicalFacts: facts,
          tags: [...new Set((card.tags ?? []).filter((t): t is string => typeof t === 'string' && t.trim().length > 0))].sort(compareCodeUnit),
          utilities: {},
          zoom: zoomResult.zoom,
          ...(hasNonDefaultBoundary
            ? {
                boundary: {
                  state: maskInfo.boundaryState,
                  epistemicPermMilli: maskInfo.epistemicPermMilli,
                  causalPermMilli: maskInfo.causalPermMilli,
                  ...(maskInfo.summaryDigest !== undefined ? { summaryDigest: maskInfo.summaryDigest } : {}),
                },
              }
            : {}),
          kinetics: zoomResult.kinetics,
        };
      };

      const passageHits = ranked.filter(isPassageCard);
      const focalCard =
        focalByName ??
        passageHits[0] ??
        ranked[0] ??
        (question || askedFocal
          ? null
          : engine.queries.card
              .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
              .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
              .map((c) => maskVisible(c)?.card ?? null)
              .find((c): c is CoreCardRecord => c !== null) ?? null);

      if (!focalCard) {
        const emptyReason = question
          ? `No stored passage matched "${question}".`
          : 'Vault has no visible focal cards yet.';
        const emptyPacket = serializeMcpContextPacket({
          packetType: 'context',
          epistemicAuthority: 'canon',
          producer: 'odin_muninn',
          contextRevision,
          boundaryState: 'open',
          epistemicPermMilli: 1000,
          causalPermMilli: 1000,
          queryTextArgs,
          maxTokens,
          nodes: [],
          edges: [],
          passages: [],
          query: question || undefined,
          emptyReason,
        });
        recordSessionEnvelopeDigest(session, emptyPacket.packetMeta.contentHash, contextRevision);
        const parsedEmpty = parseRuneContext(emptyPacket.text);
        if (parsedEmpty.valid) {
          recordSessionContextSnapshot(session, `${scopeKey}|${contextRevision}`, parsedEmpty.document);
        }
        return makeToolResult(emptyPacket.text, {
          ok: true,
          action: args.action,
          loreContext: emptyPacket.text,
          passages: [],
          passageNuids: [],
          nodes: [],
          edges: [],
          tokensIn: emptyPacket.tokensIn,
          tokensOut: emptyPacket.tokensOut,
          estimatedTokens: emptyPacket.estimatedTokens,
          maxTokens: emptyPacket.maxTokens,
          truncated: emptyPacket.truncated,
          packetMeta: emptyPacket.packetMeta,
          query: question || undefined,
          matchCount: 0,
        });
      }

      // Build canonical neighborhood nodes & edges (Heimdall sealed-first + novelty-braked dynamic zoom)
      const requestedDelta = args.action === 'context' && args.deliveryMode === 'delta';
      const pktSnapshots = getSessionPacketState(session).snapshots;
      let effectiveFromRevision = args.fromRevision;
      if (requestedDelta && effectiveFromRevision === undefined) {
        const prefix = `${scopeKey}|`;
        let bestRev = -1;
        for (const k of pktSnapshots.keys()) {
          if (!k.startsWith(prefix)) continue;
          const rev = Number.parseInt(k.slice(prefix.length), 10);
          if (Number.isInteger(rev) && rev <= contextRevision && rev > bestRev) {
            bestRev = rev;
          }
        }
        if (bestRev >= 0) effectiveFromRevision = bestRev;
      }
      const baseSnap = requestedDelta && effectiveFromRevision !== undefined
        ? pktSnapshots.get(`${scopeKey}|${effectiveFromRevision}`)
        : undefined;
      const canAttemptDelta = Boolean(
        requestedDelta && baseSnap && effectiveFromRevision !== undefined && effectiveFromRevision <= contextRevision,
      );

      const adj = getWorldAdjacencyIndex(world);
      const visCache = new Map<string, CoreCardRecord | null>();
      const visibleTbdCounts = new Map<string, number>();
      for (const f of engine.queries.tbd.frontier({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })) {
        visibleTbdCounts.set(f.nuid, (visibleTbdCounts.get(f.nuid) ?? 0) + 1);
      }
      const focalMaskInfo = maskVisible(focalCard)!;
      const focalBodyText = session.readCardBoxContent(focalMaskInfo.card, eff.observer, eff.role);
      const focalZoom = computeDynamicZoomWithNovelty(session, {
        observer: eff.observer,
        role: eff.role,
        card: focalMaskInfo.card,
        bodyText: focalBodyText,
        isFocal: true,
        isNeighbor: false,
        visibleTbdCount: visibleTbdCounts.get(focalMaskInfo.card.nuid) ?? 0,
        hasConflict: false,
        skipNoveltyUpdate: canAttemptDelta,
      });
      const packetNodes: LoreContextNode[] = [toPacketNode(focalMaskInfo.card, focalMaskInfo, focalZoom)];
      const packetEdges: LoreContextEdge[] = [];
      const seenNodeIds = new Set<string>([focalMaskInfo.card.nuid]);
      const seenEdge = new Set<string>();

      for (const l of [...(adj.out.get(focalMaskInfo.card.nuid) ?? []), ...(adj.inc.get(focalMaskInfo.card.nuid) ?? [])]) {
        if (seenEdge.has(l.id) || (l.isSecret && eff.role !== 'creator')) continue;
        if (focalMaskInfo.card.nuid !== ROOT_ANCHOR_NUID && (l.sourceNuid === ROOT_ANCHOR_NUID || l.targetNuid === ROOT_ANCHOR_NUID)) continue;
        seenEdge.add(l.id);
        const srcRaw = getVisibleCardCached(world, l.sourceNuid, eff.observer, eff.role, visCache);
        const tgtRaw = getVisibleCardCached(world, l.targetNuid, eff.observer, eff.role, visCache);
        const srcMask = srcRaw ? maskVisible(srcRaw) : null;
        const tgtMask = tgtRaw ? maskVisible(tgtRaw) : null;
        if (!srcMask || !tgtMask) continue;
        if (!seenNodeIds.has(srcMask.card.nuid)) {
          seenNodeIds.add(srcMask.card.nuid);
          const z = computeDynamicZoomWithNovelty(session, {
            observer: eff.observer,
            role: eff.role,
            card: srcMask.card,
            bodyText: session.readCardBoxContent(srcMask.card, eff.observer, eff.role),
            isFocal: false,
            isNeighbor: true,
            visibleTbdCount: visibleTbdCounts.get(srcMask.card.nuid) ?? 0,
            hasConflict: false,
            skipNoveltyUpdate: true,
          });
          packetNodes.push(toPacketNode(srcMask.card, srcMask, z));
        }
        if (!seenNodeIds.has(tgtMask.card.nuid)) {
          seenNodeIds.add(tgtMask.card.nuid);
          const z = computeDynamicZoomWithNovelty(session, {
            observer: eff.observer,
            role: eff.role,
            card: tgtMask.card,
            bodyText: session.readCardBoxContent(tgtMask.card, eff.observer, eff.role),
            isFocal: false,
            isNeighbor: true,
            visibleTbdCount: visibleTbdCounts.get(tgtMask.card.nuid) ?? 0,
            hasConflict: false,
            skipNoveltyUpdate: true,
          });
          packetNodes.push(toPacketNode(tgtMask.card, tgtMask, z));
        }
        const direction = (l.direction === 'reverse' || l.direction === 'bidirectional' ? l.direction : 'forward') as LoreContextEdge['direction'];
        packetEdges.push({
          id: l.id,
          source: srcMask.card.nuid,
          relation: l.relationshipType,
          target: tgtMask.card.nuid,
          direction,
          ...(l.axis ? { axis: l.axis as LoreContextEdge['axis'] } : {}),
        });
        if (packetEdges.length >= 24) break;
      }

      // Confirmed no-question focal-card rule + deterministic two-pass per-source cap (MAX_PASSAGES=3, MAX_PER_SOURCE=2)
      const dedupedPassages = (question ? passageHits : isPassageCard(focalMaskInfo.card) ? [focalMaskInfo.card] : [])
        .filter((card, index, list) => list.findIndex((other) => other.nuid === card.nuid) === index);
      const MAX_PASSAGES = 3;
      const MAX_PER_SOURCE = 2;
      const sourceCounts = new Map<string, number>();
      const candidatePassages: CoreCardRecord[] = [];
      const selectedNuids = new Set<string>();
      const sourceKeyFor = (c: CoreCardRecord): string =>
        typeof c.fields?.source_title === 'string' && c.fields.source_title.trim()
          ? c.fields.source_title.trim()
          : c.nuid;
      // Pass 1: up to 1 highest-ranked passage per distinct source_title
      for (const c of dedupedPassages) {
        if (candidatePassages.length >= MAX_PASSAGES) break;
        const sk = sourceKeyFor(c);
        if ((sourceCounts.get(sk) ?? 0) >= 1) continue;
        sourceCounts.set(sk, 1);
        selectedNuids.add(c.nuid);
        candidatePassages.push(c);
      }
      // Pass 2: fill remaining slots up to MAX_PER_SOURCE per source_title
      for (const c of dedupedPassages) {
        if (candidatePassages.length >= MAX_PASSAGES) break;
        if (selectedNuids.has(c.nuid)) continue;
        const sk = sourceKeyFor(c);
        const used = sourceCounts.get(sk) ?? 0;
        if (used >= MAX_PER_SOURCE) continue;
        sourceCounts.set(sk, used + 1);
        selectedNuids.add(c.nuid);
        candidatePassages.push(c);
      }

      const passages: RunePacketPassageItem[] = [];
      for (const card of candidatePassages) {
        const body = session.readCardBoxContent(card, eff.observer, eff.role).trim();
        if (!body) continue;
        const sourceTitleRaw = card.fields?.source_title;
        passages.push({
          passageId: card.nuid,
          sourceTitle: typeof sourceTitleRaw === 'string' && sourceTitleRaw.trim() ? sourceTitleRaw.trim() : null,
          sourceStart: readSourceStart(card),
          sourceEnd: readSourceEnd(card),
          text: body,
        });
      }

      // Apply Forseti CMI redundancy killer over neighbor nodes conditioned on focal Lid (zero context loss).
      const queryForCmi = question || focalMaskInfo.card.title;
      let cmiDroppedCount = 0;
      let finalPacketNodes = packetNodes;
      let finalPacketEdges = packetEdges;
      const neighborNodes = packetNodes.filter((n) => n.id !== focalMaskInfo.card.nuid);
      if (neighborNodes.length > 0 && queryForCmi) {
        const focalSummary = `${focalMaskInfo.card.title} ${getCardSummary(focalMaskInfo.card)}`;
        const dedup = deduplicateHorizonByCmi(
          neighborNodes.map((n) => ({
            id: n.id,
            text: `${n.label ?? ''} ${n.canonicalFacts?.summary ?? ''}`.trim(),
            baseScoreMilli: 500,
          })),
          {
            goalText: queryForCmi,
            parentLidText: focalSummary,
            minResidualMilli: 1,
            maxSelected: neighborNodes.length,
            observerRole: eff.role,
          },
        );
        cmiDroppedCount = dedup.suppressed.length;
        if (dedup.selected.length > 0 && cmiDroppedCount > 0) {
          const keptIds = new Set<string>([focalMaskInfo.card.nuid, ...dedup.selected.map((s) => s.candidate.id)]);
          finalPacketNodes = packetNodes.filter((n) => keptIds.has(n.id));
          finalPacketEdges = packetEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
        }
      }

      const packet = serializeMcpContextPacket({
        packetType: 'context',
        epistemicAuthority: 'canon',
        producer: 'odin_muninn',
        contextRevision,
        boundaryState: focalMaskInfo.boundaryState,
        epistemicPermMilli: focalMaskInfo.epistemicPermMilli,
        causalPermMilli: focalMaskInfo.causalPermMilli,
        ...(focalMaskInfo.summaryDigest !== undefined ? { summaryDigest: focalMaskInfo.summaryDigest } : {}),
        queryTextArgs,
        maxTokens,
        nodes: finalPacketNodes,
        edges: finalPacketEdges,
        focalNodeId: focalMaskInfo.card.nuid,
        passages,
        query: question || undefined,
        focalTitle: focalMaskInfo.card.title,
      });

      const ibScore = scoreMuninnInformationBottleneck(
        focalBodyText || focalMaskInfo.card.title,
        packet.text,
        queryForCmi,
      );

      if (args.action === 'token_metrics') {
        const stubText = args.prose ?? args.query ?? session.readCardBoxContent(focalCard, eff.observer, eff.role) ?? packet.text;
        const owningBaseline = resolveOwningSourceFileBaseline(session, world, focalCard, eff.observer, eff.role);
        const rawProse = owningBaseline?.text ?? stubText;
        const metrics = computeCompressionMetrics(rawProse, packet.text, packet.text);
        const stubMetrics = owningBaseline ? computeCompressionMetrics(stubText, packet.text, packet.text) : undefined;
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Compression for "${focalCard.title}": rawTokens=${metrics.rawTokens} loreTokens=${metrics.loreContextTokens} savings=${metrics.tokenSavingsPct.toFixed(1)}%` +
            (owningBaseline
              ? ` baseline=${owningBaseline.kind} stubTokens=${stubMetrics?.rawTokens ?? 0}`
              : ''),
          {
            ok: true,
            action: 'token_metrics',
            focalNuid: focalCard.nuid,
            metrics,
            ...(owningBaseline
              ? {
                  baselineKind: owningBaseline.kind,
                  owningFilePath: owningBaseline.filePath,
                  stubMetrics,
                }
              : {}),
          },
        );
      }

      recordSessionEnvelopeDigest(session, packet.packetMeta.contentHash, contextRevision);
      const parsedTarget = parseRuneContext(packet.text);
      if (parsedTarget.valid) {
        recordSessionContextSnapshot(session, `${scopeKey}|${contextRevision}`, parsedTarget.document);
      }

      if (requestedDelta) {
        let deltaNotSmaller = false;
        if (canAttemptDelta && baseSnap && parsedTarget.valid) {
          const deltaPkt = buildRuneContextDeltaPacket(baseSnap, parsedTarget.document, maxTokens, packet.tokensIn);
          if (deltaPkt && deltaPkt.text.length < packet.text.length) {
            return makeToolResult(deltaPkt.text, {
              ok: true,
              action: 'context',
              deliveryMode: 'delta',
              fromRevision: effectiveFromRevision,
              toRevision: contextRevision,
              snapshotHash: packet.packetMeta.contentHash,
              fallbackToFull: false,
              noveltyCoolingApplied: false,
              deltaContract: 'Reconstructs fresh Context(r2) prior to novelty cooling',
              focalNuid: focalCard.nuid,
              focalTitle: focalCard.title,
              query: question || undefined,
              passages: packet.passages,
              passageNuids: packet.passages.map((p) => p.passageId),
              nodes: deltaPkt.nodes,
              edges: deltaPkt.edges,
              tokensIn: deltaPkt.tokensIn,
              tokensOut: deltaPkt.tokensOut,
              estimatedTokens: deltaPkt.estimatedTokens,
              maxTokens: deltaPkt.maxTokens,
              truncated: deltaPkt.truncated,
              packetMeta: deltaPkt.packetMeta,
            });
          }
          if (deltaPkt) {
            deltaNotSmaller = true;
          }
        }
        return makeToolResult(packet.text, {
          ok: true,
          action: 'context',
          deliveryMode: 'full',
          fallbackToFull: true,
          fallbackReason: !baseSnap || effectiveFromRevision === undefined || effectiveFromRevision > contextRevision
            ? 'stale_or_unknown_from_revision'
            : (deltaNotSmaller ? 'delta_not_smaller' : 'delta_exceeded_max_tokens'),
          focalNuid: focalCard.nuid,
          focalTitle: focalCard.title,
          query: question || undefined,
          passages: packet.passages,
          passageNuids: packet.passages.map((p) => p.passageId),
          nodes: packet.nodes,
          edges: packet.edges,
          edgeCountIncluded: packet.edges.length,
          tokensIn: packet.tokensIn,
          tokensOut: packet.tokensOut,
          estimatedTokens: packet.estimatedTokens,
          maxTokens: packet.maxTokens,
          truncated: packet.truncated,
          packetMeta: packet.packetMeta,
        });
      }

      return makeToolResult(packet.text, {
        ok: true,
        action: 'context',
        focalNuid: focalCard.nuid,
        focalTitle: focalCard.title,
        query: question || undefined,
        passages: packet.passages,
        passageNuids: packet.passages.map((p) => p.passageId),
        nodes: packet.nodes,
        edges: packet.edges,
        edgeCountIncluded: packet.edges.length,
        cmiDedupApplied: neighborNodes.length > 0 && Boolean(queryForCmi),
        cmiDroppedCount,
        informationBottleneck: ibScore,
        tokensIn: packet.tokensIn,
        tokensOut: packet.tokensOut,
        estimatedTokens: packet.estimatedTokens,
        maxTokens: packet.maxTokens,
        truncated: packet.truncated,
        packetMeta: packet.packetMeta,
      });
    },
  };

  // 3. ODIN_MIMIR — Verified Undoable Canon Writes & Workspace Management
  const mimirSchema = z.object({
    action: z
      .enum([
        'upsert_card',
        'link',
        'unlink',
        'set_boundary',
        'undo',
        'changes',
        'workspaces',
        'switch_workspace',
        'mount_cartridge',
        'compile_rom',
        'rom_status',
        'mycelium_rebalance',
        'colander_page',
      ])
      .describe('Canon persistence, directional linking, link retraction/deletion (unlink), boundary sealing, undo batchId, or workspace operation.'),
    linkId: z.string().optional().describe('Exact link ID to retract/delete when action="unlink".'),
    title: z.string().optional().describe('Card title for upsert_card or source card ref for link.'),
    nuid: z.string().optional().describe('Existing card NUID (optional for upsert_card; resolves by title if omitted).'),
    sig: z.string().optional().describe('Semantic SIG code (e.g. CPT, ENT, LOC, ORG, SYS, TSK).'),
    summary: z.string().optional().describe('Concise Lid summary (<= 240 chars).'),
    content: z.string().optional().describe('Box prose and/or Rune blocks. Validated for LS* diagnostics.'),
    fields: z.record(z.unknown()).optional().describe('Structured card fields (never coerce [TBD] to 0).'),
    tags: z.array(z.string()).optional().describe('Card tags.'),
    targetEntity: z.string().optional().describe('Target card title or NUID for link.'),
    relation: z.string().optional().describe('Edge verb (e.g. causes, contains, depends_on, leads_to).'),
    direction: z.enum(['forward', 'reverse', 'bidirectional']).optional().describe('>> (forward), << (reverse), or <<>> (bidirectional).'),
    axis: z
      .string()
      .optional()
      .describe('Edge axis (compositional, spatial, causal, taxonomic, epistemic, temporal, semantic; legacy alias: composition).'),
    weightMilli: z.number().int().min(0).max(2000).optional().describe('Fixed-point edge weight in milli-units (default 1000).'),
    boundaryState: z.enum(['open', 'sealed', 'isolated', 'breached', 'abstract']).optional(),
    clearance: z.enum(['public', 'known-to-related', 'hidden', 'author-only']).optional(),
    batchId: z.string().optional().describe('Undoable batchId (or changeId for action="undo").'),
    workspaceId: z.string().optional().describe('Target workspace slug for switch_workspace.'),
    cartridgePath: z.string().optional().describe('Path to read-only .cartridge.json file for mount_cartridge.'),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinMimir: McpToolDefinition<typeof mimirSchema> = {
    name: 'odin_mimir',
    title: 'Odin Mimir — Verified Canon Persistence & Undo',
    description:
      'Create/update Box & Lid cards (pre-validated by LoreScript compiler), wire directional >>rel>> / <<rel<< / <<rel>> links with axis & weightMilli, seal containers, undo by batchId, or inspect/switch workspaces.',
    schema: mimirSchema,
    readOnlyHint: false,
    organGroup: 'core',
    handler: (args, rpcCtx) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const tbdBefore = session.countVisibleTbds(eff.observer, eff.role);

      if (args.action === 'workspaces') {
        const list = session.listWorkspaces();
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Workspaces (${list.length}): ${list.map((w) => `${w.id}${w.active ? '*' : ''}`).join(', ')}`,
          { ok: true, action: 'workspaces', activeWorkspaceId: session.getActiveWorkspaceId(), workspaces: list },
        );
      }

      if (args.action === 'rom_status') {
        const st = session.getRomStatus?.(eff.role);
        if (!st) {
          return makeToolResult('Urðarbrunnr ROM status unavailable.', { ok: false, error: 'rom_unavailable' }, true);
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Urðarbrunnr Binary ROM: mounted=${st.mounted} shards=[${st.openedShards.join(',')}] beacons=${st.beaconCount} crossings=${st.crossingCount} delta=${st.deltaCardCount}`,
          { ok: true, action: 'rom_status', role: eff.role, ...st },
        );
      }

      if (args.action === 'mycelium_rebalance') {
        const res = runRatatoskrMyceliumRebalance(session, eff.role);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Ratatoskr Mycelium Rebalance (tick=${res.tick}): shards=[${res.visibleShards.join(',')}] transfers=${res.transfers.length} redactedSecret=${res.redactedSecretTransfers} bw=${res.totalBandwidthBeforeMilli}->${res.totalBandwidthAfterMilli}m`,
          { ...res, action: 'mycelium_rebalance' },
        );
      }

      if (args.action === 'colander_page') {
        const rawMode = String(args.fields?.mode ?? 'status').trim().toLowerCase();
        const mode: 'status' | 'evict' | 'page_in' =
          rawMode === 'evict' ? 'evict' : rawMode === 'page_in' ? 'page_in' : 'status';
        const maxHotCards =
          typeof args.fields?.maxHotCards === 'number' ? args.fields.maxHotCards : undefined;
        const query =
          typeof args.fields?.query === 'string'
            ? args.fields.query
            : typeof args.title === 'string'
              ? args.title
              : '';
        const res = runHelheimPagingAction(session, {
          mode,
          ...(maxHotCards !== undefined ? { maxHotCards } : {}),
          query,
          observer: eff.observer,
          role: eff.role,
        });
        if (isHelheimPagingFailure(res)) {
          return makeToolResult(`[Heimdall / Colander] ${res.error}`, { ...res, action: 'colander_page' }, true);
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Colander Pager (mode=${res.mode}): hot=${res.hotCardCount} cold=${res.coldCardCount} bytes=${res.coldBytesOnDisk}` +
            (res.evictedCount !== undefined ? ` evicted=${res.evictedCount}` : '') +
            (res.restoredNuids !== undefined ? ` restored=${res.restoredNuids.length}` : ''),
          { ...res, action: 'colander_page' },
        );
      }

      if (args.action === 'compile_rom') {
        if (session.security.readOnly) {
          return makeToolResult('[Heimdall] Session is read-only; ROM compilation disabled.', { ok: false, error: 'read_only' }, true);
        }
        if (eff.role !== 'creator') {
          return makeToolResult('[Heimdall] Compiling seal-sharded ROM requires creator role.', { ok: false, error: 'creator_required' }, true);
        }
        if (!session.compileWorkspaceRom) {
          return makeToolResult('Urðarbrunnr ROM compilation unavailable in this session.', { ok: false, error: 'rom_unavailable' }, true);
        }
        const report = session.compileWorkspaceRom();
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Urðarbrunnr Binary ROM Compiled: public=${report.shardCounts.public} guild=${report.shardCounts.guild} secret=${report.shardCounts.secret} chunks=${report.chunkCount} beacons=${report.beaconCount} crossings=${report.crossingCount}`,
          { ok: true, action: 'compile_rom', report },
        );
      }

      if (args.action === 'changes') {
        const isCreator = eff.role === 'creator';
        const rawChanges = engine.queries.changes
          .list({
            worldId,
            observer: eff.observer,
            role: eff.role,
            actingForCreator: isCreator,
          })
          .slice(-20);
        const changes = isCreator
          ? rawChanges
          : rawChanges.map((c) => {
              const { metadata: _meta, ...rest } = c as typeof c & { metadata?: unknown; actor?: unknown };
              return {
                ...rest,
                batchId: 'redacted',
                ...('actor' in rest ? { actor: 'redacted' } : {}),
              };
            });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Recent journal changes (${changes.length})\n` +
            changes
              .map((c) =>
                isCreator
                  ? `- ${c.changeId} [${c.command}] batch=${c.batchId} status=${c.status}`
                  : `- ${c.changeId} [${c.command}] status=${c.status}`,
              )
              .join('\n'),
          { ok: true, action: 'changes', changes },
        );
      }

      if (session.security.readOnly) {
        return makeToolResult(
          '[Heimdall Gate] MCP session is locked READ-ONLY; Mimir canon mutations are blocked.',
          { ok: false, error: 'read_only_session' },
          true,
        );
      }

      if (args.action === 'switch_workspace') {
        if (eff.role !== 'creator' || session.security.workspaceLocked) {
          return makeToolResult(
            '[Heimdall Gate] Workspace switching requires unlocked creator clearance.',
            { ok: false, error: 'workspace_locked' },
            true,
          );
        }
        const wsManifest = session.switchWorkspace(String(args.workspaceId ?? 'default'));
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Switched active vault workspace to "${wsManifest.id}" (${wsManifest.name})`,
          { ok: true, action: 'switch_workspace', manifest: wsManifest },
        );
      }

      if (args.action === 'mount_cartridge') {
        if (eff.role !== 'creator' || !args.cartridgePath) {
          return makeToolResult('Mounting a cartridge requires creator role and "cartridgePath".', { ok: false, error: 'invalid_mount' }, true);
        }
        const rawPath = String(args.cartridgePath).trim();
        const resolvedPath = path.resolve(session.getWorkspacePaths().dir, rawPath);
        const allowedRoots = [path.resolve(session.getWorkspacePaths().dir), path.resolve(session.dataRootDir)];
        const isContained = allowedRoots.some((root) => {
          const rel = path.relative(root, resolvedPath);
          return rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel);
        });
        if (!isContained || !resolvedPath.toLowerCase().endsWith('.cartridge.json')) {
          return makeToolResult(
            '[Heimdall Gate] cartridgePath must be a .cartridge.json file contained within the active workspace or data directory.',
            { ok: false, error: 'invalid_cartridge_path' },
            true,
          );
        }
        try {
          fs.lstatSync(resolvedPath);
        } catch {
          return makeToolResult('Cartridge file not found.', { ok: false, error: 'cartridge_not_found' }, true);
        }
        let realTarget: string;
        try {
          realTarget = fs.realpathSync(resolvedPath);
        } catch {
          return makeToolResult(
            '[Heimdall Gate] cartridgePath target could not be resolved safely inside allowed roots.',
            { ok: false, error: 'invalid_cartridge_path' },
            true,
          );
        }
        const isRealContained = allowedRoots.some((root) => {
          try {
            const realRoot = fs.realpathSync(root);
            const rel = path.relative(realRoot, realTarget);
            return rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel);
          } catch {
            return false;
          }
        });
        if (!isRealContained || !realTarget.toLowerCase().endsWith('.cartridge.json')) {
          return makeToolResult(
            '[Heimdall Gate] cartridgePath symlink target escapes allowed workspace or data directory.',
            { ok: false, error: 'invalid_cartridge_path' },
            true,
          );
        }
        let stat: fs.Stats;
        try {
          stat = fs.statSync(realTarget);
        } catch {
          return makeToolResult('Cartridge file not found.', { ok: false, error: 'cartridge_not_found' }, true);
        }
        if (!stat.isFile() || stat.size > 4 * 1024 * 1024) {
          return makeToolResult(
            'Cartridge must be a regular file no larger than 4 MB.',
            { ok: false, error: 'invalid_cartridge_file' },
            true,
          );
        }
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(fs.readFileSync(realTarget, 'utf8'));
        } catch {
          return makeToolResult('Cartridge file contains invalid JSON.', { ok: false, error: 'invalid_cartridge_json' }, true);
        }
        const cartridgeSchema = z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          license: z.string(),
          credits: z.string(),
          versionTag: z.string(),
          subject: z.string(),
          mountedAt: z.string(),
          mountedCardNuids: z.array(z.string()),
          mountedLinkIds: z.array(z.string()),
          mountedAliasNuids: z.array(z.string()),
          addedMergeCandidates: z.array(z.object({ targetNuid: z.string(), token: z.string() })),
          overlapCount: z.number().int().min(0),
        });
        const validated = cartridgeSchema.safeParse(rawJson);
        if (!validated.success) {
          const detail = validated.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ');
          return makeToolResult(
            `Invalid cartridge schema: ${detail}`,
            { ok: false, error: 'invalid_cartridge_schema', details: detail },
            true,
          );
        }
        const parsed = validated.data as MountedCartridgeRecord;
        session.getMountedCartridges().set(parsed);
        return makeToolResult(`@RUNE_CONTEXT 1\n// Mounted read-only cartridge "${parsed.id}"`, {
          ok: true,
          action: 'mount_cartridge',
          cartridge: parsed,
        });
      }

      if (!canDirectlyCommitCanon(eff.role, session.security.readOnly)) {
        return makeToolResult(
          `[Heimdall Gate] Role "${eff.role}" cannot directly mutate Mimir canon; run a speculative branch via odin_valkyrie instead.`,
          { ok: false, error: 'insufficient_role_for_direct_write', role: eff.role },
          true,
        );
      }

      const batchId = args.batchId?.trim() || `mcp-batch-${world.tick + 1}-${world.changes.length + 1}`;
      const actor = `mcp:${eff.observer}`;

      if (args.action === 'undo') {
        const targetId = String(args.batchId ?? args.nuid ?? '').trim();
        if (!targetId) {
          return makeToolResult('Pass "batchId" (changeId or batchId) to undo.', { ok: false, error: 'missing_target_id' }, true);
        }
        const byBatch = world.changes.filter((c) => c.batchId === targetId);
        const byChange = world.changes.filter((c) => c.changeId === targetId);
        if (byBatch.length === 0 && byChange.length > 1) {
          const batchIds = Array.from(new Set(byChange.map((c) => c.batchId)));
          return makeToolResult(
            `Change number "${targetId}" is shared by ${byChange.length} canon changes (${batchIds.join(', ')}). Undo the batchId of the change you mean. Nothing was undone.`,
            { ok: false, action: 'undo', targetId, error: 'ambiguous_change_id', batchIds },
            true,
          );
        }
        const requested = byBatch.length > 0 ? byBatch : byChange;
        if (requested.length === 0) {
          return makeToolResult(
            `No canon change is recorded for "${targetId}". Nothing was undone.`,
            { ok: false, action: 'undo', targetId, error: 'not_found' },
            true,
          );
        }
        const activeRequested = requested.filter((c) => c.status === 'active');
        if (activeRequested.length === 0) {
          return makeToolResult(
            `Change "${targetId}" is already undone.`,
            { ok: false, action: 'undo', targetId, error: 'already_undone' },
            true,
          );
        }
        const liveBefore = new Set<string>();
        for (const card of world.cards.values()) {
          if (card && !card.deleted) liveBefore.add(card.nuid);
        }
        const mayRemove = new Set<string>();
        for (const change of activeRequested) {
          for (const cd of change.cardDiffs ?? []) {
            if (!cd.existedBefore && cd.existedAfter) mayRemove.add(cd.nuid);
          }
        }
        const preUndo = snapshotCanon(engine, worldId);
        const u = engine.commands.change.undo({ worldId, actor, targetId, cascade: true });
        const problems: string[] = [];
        for (const change of activeRequested) {
          if (change.status !== 'undone') {
            problems.push(`still_active:${change.batchId}`);
            continue;
          }
          for (const ld of change.linkDiffs ?? []) {
            if (!ld.before && ld.linkId && world.links.some((l) => l.id === ld.linkId)) {
              problems.push(`link_remains:${ld.linkId}`);
            }
          }
          for (const cd of change.cardDiffs ?? []) {
            if (!cd.existedBefore && cd.existedAfter) {
              const card = world.cards.get(cd.nuid);
              if (card && !card.deleted) problems.push(`card_remains:${cd.nuid}`);
            }
          }
        }
        for (const nuid of liveBefore) {
          if (mayRemove.has(nuid)) continue;
          const card = world.cards.get(nuid);
          if (!card || card.deleted) problems.push(`unrelated_card_removed:${nuid}`);
        }
        const verified = u.ok && problems.length === 0;
        const undoneChangeIds = verified ? activeRequested.map((c) => c.changeId) : [];
        if (!verified) {
          restoreCanon(engine, worldId, preUndo);
        } else {
          const undoneBatches = new Set(activeRequested.map((c) => c.batchId).filter(Boolean));
          for (const bid of undoneBatches) {
            session.getNarratorReadingStore?.().undoByBatchId(bid);
          }
        }
        session.persistVault();
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        if (!verified) {
          return makeToolResult(
            `Undo of "${targetId}" did not remove that batch. ${problems[0] ?? u.reason ?? 'the canon change is still active'}.`,
            {
              ok: false,
              action: 'undo',
              targetId,
              error: 'undo_not_applied',
              reason: u.reason,
              problems,
            },
            true,
          );
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Undid ${undoneChangeIds.length} change(s) for "${targetId}"`,
          { ok: true, action: 'undo', targetId, undoneChangeIds },
        );
      }

      if (args.action === 'upsert_card') {
        let existing: CoreCardRecord | null = null;
        if (args.nuid) {
          const nuidRes = session.resolveVisibleCardRefDetailed(args.nuid, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(nuidRes)) {
            return formatKvasirRefError(nuidRes, args.nuid, { action: 'upsert_card' });
          }
          if (nuidRes.ok) {
            existing = nuidRes.card;
          } else if (isKvasirRefFailure(nuidRes) && world.cards.has(args.nuid.trim())) {
            // Card exists in world but is inaccessible/sealed/cold-storage to this observer — fail closed.
            return formatKvasirRefError(nuidRes, args.nuid, { action: 'upsert_card' });
          }
        }
        if (!existing && args.title) {
          const titleRes = session.resolveVisibleCardRefDetailed(args.title, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(titleRes)) {
            return formatKvasirRefError(titleRes, args.title, { action: 'upsert_card' });
          }
          if (titleRes.ok) {
            existing = titleRes.card;
          }
        }
        const title = String(args.title ?? existing?.title ?? '').trim();
        if (!title) {
          return makeToolResult('Missing "title" for upsert_card.', { ok: false, error: 'missing_title' }, true);
        }

        if (typeof args.content === 'string' && args.content.trim()) {
          const rulesetEval = evaluateLoreScript(args.content);
          const hardErrors = rulesetEval.errors ?? [];
          if (hardErrors.length > 0) {
            const diagText = hardErrors.map((e) => `${e.type}: ${e.message}`).join('; ');
            session.crucible.recordStep({
              tool: 'odin_mimir',
              action: 'upsert_card',
              observer: eff.observer,
              role: eff.role,
              deterministicOrganSolved: false,
              sourceText: `upsert:${title}`,
              targetLoreScriptV5: args.content,
              citedNuids: existing ? [existing.nuid] : [],
              tbdBefore,
              tbdAfter: tbdBefore,
              rejectReason: 'gbnf_invalid',
            });
            return makeToolResult(
              `[Mimir LoreScript Gate Rejected] ${diagText}`,
              { ok: false, action: 'upsert_card', error: 'lorescript_diagnostics', diagnostics: hardErrors },
              true,
            );
          }
        }

        if (existing && args.fields) {
          for (const [fk, prevVal] of Object.entries(existing.fields ?? {})) {
            const wasTbd = typeof prevVal === 'string' && prevVal.includes('[TBD');
            if (wasTbd && args.fields[fk] === 0) {
              session.crucible.recordStep({
                tool: 'odin_mimir',
                action: 'upsert_card',
                observer: eff.observer,
                role: eff.role,
                deterministicOrganSolved: false,
                sourceText: `upsert:${title}.${fk}`,
                targetLoreScriptV5: `$${fk} = [0]`,
                citedNuids: [existing.nuid],
                tbdBefore,
                tbdAfter: Math.max(0, tbdBefore - 1),
                rejectReason: 'tbd_dropped',
              });
              return makeToolResult(
                `[Mimir TBD Invariant Rejected] Field "${fk}" was [TBD] and cannot be silently coerced to 0.`,
                { ok: false, action: 'upsert_card', error: 'tbd_coerced_to_zero', field: fk },
                true,
              );
            }
          }
        }

        const sig = inferCardSigSafe(title, args.sig ?? existing?.sig);
        const nuid = existing?.nuid ?? args.nuid?.trim() ?? session.allocateNextNuid(title, sig);
        const resolvedSummary =
          args.summary ??
          (existing ? getCardSummary(existing) : '') ??
          (args.content ? args.content.slice(0, 180) : title);
        const mergedFields: Record<string, unknown> = {
          ...(existing?.fields ?? {}),
          ...(args.fields ?? {}),
          ...(resolvedSummary ? { summary: resolvedSummary } : {}),
          mcp_provenance_actor: actor,
        };

        if (existing && isDerivedCartridgeCard(existing)) {
          if (existing.fields?.derived_cartridge_lid === true) {
            return makeToolResult(
              `[Mimir] Derived cartridge Lid card "${existing.nuid}" is a read-only projection rebuilt from cartridge catalogs.`,
              { ok: false, action: 'upsert_card', error: 'read_only_cartridge_lid', nuid: existing.nuid },
              true,
            );
          }
          if (existing.fields?.cartridge_rom_readonly === true) {
            const consoleRef = session.getCartridgeConsole?.();
            if (!consoleRef) {
              return makeToolResult(
                `[Mimir] VaultDeltaOverlay unavailable for read-only cartridge card "${existing.nuid}".`,
                { ok: false, action: 'upsert_card', error: 'delta_overlay_unavailable', nuid: existing.nuid },
                true,
              );
            }
            const subId = existing.fields.cartridge_subsystem_id;
            const cartTag = typeof subId === 'string' && subId ? `cartridge:${subId}` : null;
            const nextTags = Array.isArray(args.tags) ? [...args.tags] : Array.isArray(existing.tags) ? [...existing.tags] : [];
            if (cartTag && !nextTags.includes(cartTag)) nextTags.push(cartTag);
            const preservedFields: Record<string, unknown> = {
              ...mergedFields,
              cartridge_rom_readonly: true,
              ...(subId !== undefined ? { cartridge_subsystem_id: subId } : {}),
              ...(existing.fields.cartridge_answer_label !== undefined
                ? { cartridge_answer_label: existing.fields.cartridge_answer_label }
                : {}),
              ...(existing.fields.cartridge_partial_graph !== undefined
                ? { cartridge_partial_graph: existing.fields.cartridge_partial_graph }
                : {}),
            };
            const updatedCard: CoreCardRecord = {
              ...existing,
              version: (existing.version ?? 1) + 1,
              title,
              ...(args.sig ? { sig, type: sig, templateId: getDefaultTemplateIdSafe(sig) } : {}),
              ...(args.content !== undefined ? { content: args.content } : {}),
              tags: nextTags,
              fields: preservedFields,
            };
            consoleRef.delta.putCard(updatedCard);
            world.cards.set(existing.nuid, updatedCard);
            rpcCtx.notifyResourceUpdated(`odin://card/${existing.nuid}/lid`);
            const flDelta = formatLidSummaryLine(session, updatedCard, eff.observer, eff.role);
            return makeToolResult(
              flDelta
                ? `@RUNE_CONTEXT 1\n// Staged edit in VaultDeltaOverlay (ROM & vault.json unchanged)\n${flDelta.line}`
                : `@RUNE_CONTEXT 1\n// Staged edit in VaultDeltaOverlay for "${existing.nuid}"`,
              {
                ok: true,
                action: 'upsert_card',
                writtenTo: 'vault_delta_overlay',
                nuid: existing.nuid,
                batchId,
                ...(flDelta ? { lid: flDelta.lid } : {}),
              },
            );
          }
        }

        let changeId: string | undefined;
        if (!existing) {
          const nextCard: CoreCardRecord = {
            id: nuid,
            nuid,
            version: 1,
            title,
            sig,
            type: sig,
            templateId: getDefaultTemplateIdSafe(sig),
            content: args.content ?? '',
            tags: args.tags ?? ['mcp-authored'],
            fields: mergedFields,
            ...(args.boundaryState
              ? {
                  boundary: {
                    state: args.boundaryState,
                    clearance: args.clearance ?? (args.boundaryState === 'sealed' ? 'hidden' : 'public'),
                    summaryDigest: resolvedSummary || title,
                  } as CoreNodeBoundary,
                }
              : {}),
          };
          engine.commands.card.create({ worldId, actor, batchId, card: nextCard });
          if (!world.links.some((l) => l.sourceNuid === ROOT_ANCHOR_NUID && l.targetNuid === nuid)) {
            world.links.push({
              id: `lnk-root-${nuid}`,
              sourceNuid: ROOT_ANCHOR_NUID,
              targetNuid: nuid,
              relationshipType: 'anchors',
              direction: 'forward',
              axis: 'scope',
              weightMilli: 1000,
              isBidirectional: false,
            });
          }
          changeId = engine.queries.changes.list({ worldId }).at(-1)?.changeId;
        } else {
          const nextBoundary: CoreNodeBoundary | undefined = args.boundaryState
            ? ({
                ...(existing.boundary ?? {}),
                state: args.boundaryState,
                clearance:
                  args.clearance ??
                  existing.boundary?.clearance ??
                  (args.boundaryState === 'sealed' ? 'hidden' : 'public'),
                summaryDigest: resolvedSummary || existing.title,
              } as CoreNodeBoundary)
            : existing.boundary && args.summary !== undefined
              ? {
                  ...existing.boundary,
                  summaryDigest: resolvedSummary || existing.title,
                }
              : undefined;

          engine.commands.card.update({
            worldId,
            actor,
            nuid,
            batchId,
            mode: eff.role === 'creator' ? 'creator' : 'discovery',
            patch: {
              ...(args.sig ? { sig, type: sig, templateId: getDefaultTemplateIdSafe(sig) } : {}),
              ...(args.content !== undefined ? { content: args.content } : {}),
              ...(args.tags ? { tags: [...args.tags] } : {}),
              ...(nextBoundary ? { boundary: nextBoundary } : {}),
              fields: mergedFields,
            },
          });
          changeId = engine.queries.changes.list({ worldId }).at(-1)?.changeId;
        }

        session.reindexSemantics();
        session.persistVault();
        const saved = world.cards.get(nuid)!;
        const tbdAfter = session.countVisibleTbds(eff.observer, eff.role);
        session.crucible.recordStep({
          tool: 'odin_mimir',
          action: 'upsert_card',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: false,
          sourceText: `${title}: ${getCardSummary(saved)}`,
          targetLoreScriptV5: `// card ${nuid}\n[[Yggdrasil Root Anchor]]>>anchors>>[[${title}]]`,
          citedNuids: [nuid],
          tbdBefore,
          tbdAfter,
          rejectReason: 'none',
        });
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        rpcCtx.notifyResourceUpdated(`odin://card/${nuid}/lid`);

        const fl = formatLidSummaryLine(session, saved, eff.observer, eff.role);
        if (!fl) {
          return makeToolResult(`@RUNE_CONTEXT 1\n// Committed batchId="${batchId}" (lid sealed to caller)`, {
            ok: true,
            action: 'upsert_card',
            created: !existing,
            nuid,
            batchId,
            changeId,
            lid: null,
          });
        }
        return makeToolResult(`@RUNE_CONTEXT 1\n// Committed batchId="${batchId}"\n${fl.line}`, {
          ok: true,
          action: 'upsert_card',
          created: !existing,
          nuid,
          batchId,
          changeId,
          lid: fl.lid,
        });
      }

      if (args.action === 'link') {
        const srcRef = String(args.title ?? args.nuid ?? '').trim();
        const tgtRef = String(args.targetEntity ?? '').trim();
        const srcRes = session.resolveVisibleCardRefDetailed(srcRef, eff.observer, eff.role);
        if (isKvasirRefFailure(srcRes)) {
          return formatKvasirRefError(srcRes, srcRef, { action: 'link', error: 'endpoint_not_found' });
        }
        const tgtRes = session.resolveVisibleCardRefDetailed(tgtRef, eff.observer, eff.role);
        if (isKvasirRefFailure(tgtRes)) {
          return formatKvasirRefError(tgtRes, tgtRef, { action: 'link', error: 'endpoint_not_found' });
        }
        const src = srcRes.card;
        const tgt = tgtRes.card;
        const rel = String(args.relation ?? 'related_to')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_') || 'related_to';
        const direction = normalizeMcpDirection(args.direction);
        const axis = normalizeMcpAxis(args.axis, rel);
        const weightMilli = args.weightMilli ?? 1000;
        let maxLinkSeq = 0;
        const existingLinkIds = new Set<string>();
        for (const existing of world.links) {
          existingLinkIds.add(existing.id);
          const m = /^lnk-mcp-(\d+)-/.exec(existing.id);
          if (m) {
            const n = Number.parseInt(m[1], 10);
            if (n > maxLinkSeq) maxLinkSeq = n;
          }
        }
        let nextSeq = maxLinkSeq + 1;
        let linkId = `lnk-mcp-${nextSeq}-${src.nuid.slice(-4)}`;
        while (existingLinkIds.has(linkId)) {
          nextSeq += 1;
          linkId = `lnk-mcp-${nextSeq}-${src.nuid.slice(-4)}`;
        }

        engine.commands.link.create({
          worldId,
          actor,
          batchId,
          link: {
            id: linkId,
            sourceNuid: src.nuid,
            targetNuid: tgt.nuid,
            relationshipType: rel,
            direction,
            axis,
            weightMilli,
            isBidirectional: direction === 'bidirectional',
          },
        });
        session.persistVault();
        const arrow = formatDirectionalLinkArrow(src.title, rel, tgt.title, direction);
        session.crucible.recordStep({
          tool: 'odin_mimir',
          action: 'link',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: false,
          sourceText: `${src.title} ${rel} ${tgt.title}`,
          targetLoreScriptV5: arrow,
          citedNuids: [src.nuid, tgt.nuid],
          tbdBefore,
          tbdAfter: tbdBefore,
          rejectReason: 'none',
        });
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n${arrow} // axis=${axis} weightMilli=${weightMilli} batchId="${batchId}"`,
          {
            ok: true,
            action: 'link',
            linkId,
            arrow,
            axis,
            direction,
            weightMilli,
            batchId,
          },
        );
      }

      if (args.action === 'unlink') {
        const wantedLinkId = args.linkId?.trim();
        let matched: CoreLinkRecord[] = [];
        if (wantedLinkId) {
          matched = world.links.filter((l) => l.id === wantedLinkId);
        } else {
          const srcRef = String(args.title ?? args.nuid ?? '').trim();
          const tgtRef = String(args.targetEntity ?? '').trim();
          if (!srcRef || !tgtRef) {
            return makeToolResult(
              'Provide either "linkId" or both source ("title"/"nuid") and "targetEntity" for action="unlink".',
              { ok: false, action: 'unlink', error: 'missing_unlink_selector' },
              true,
            );
          }
          const srcRes = session.resolveVisibleCardRefDetailed(srcRef, eff.observer, eff.role);
          if (isKvasirRefFailure(srcRes)) {
            return formatKvasirRefError(srcRes, srcRef, { action: 'unlink', error: 'endpoint_not_found' });
          }
          const tgtRes = session.resolveVisibleCardRefDetailed(tgtRef, eff.observer, eff.role);
          if (isKvasirRefFailure(tgtRes)) {
            return formatKvasirRefError(tgtRes, tgtRef, { action: 'unlink', error: 'endpoint_not_found' });
          }
          const src = srcRes.card;
          const tgt = tgtRes.card;
          const relFilter = args.relation
            ? String(args.relation).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_')
            : null;
          matched = world.links.filter(
            (l) =>
              l.sourceNuid === src.nuid &&
              l.targetNuid === tgt.nuid &&
              (!relFilter || l.relationshipType.toLowerCase() === relFilter),
          );
        }

        if (matched.length === 0) {
          return makeToolResult(
            `No matching link found to retract/delete${wantedLinkId ? ` (linkId="${wantedLinkId}")` : ''}.`,
            { ok: false, action: 'unlink', error: 'link_not_found' },
            true,
          );
        }

        const removedLinkIds: string[] = [];
        for (const l of matched) {
          const ok = engine.commands.link.delete({ worldId, actor, id: l.id, batchId });
          if (ok) removedLinkIds.push(l.id);
        }
        session.persistVault();
        session.crucible.recordStep({
          tool: 'odin_mimir',
          action: 'unlink',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: false,
          sourceText: `unlink:${removedLinkIds.join(',')}`,
          targetLoreScriptV5: `// retracted ${removedLinkIds.length} link(s)`,
          citedNuids: matched.flatMap((l) => [l.sourceNuid, l.targetNuid]),
          tbdBefore,
          tbdAfter: tbdBefore,
          rejectReason: 'none',
        });
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Retracted ${removedLinkIds.length} link(s): ${removedLinkIds.join(', ')} (undoable batchId="${batchId}")`,
          {
            ok: true,
            action: 'unlink',
            removedCount: removedLinkIds.length,
            removedLinkIds,
            batchId,
          },
        );
      }

      if (args.action === 'set_boundary') {
        if (eff.role !== 'creator') {
          return makeToolResult(
            '[Heimdall Gate] Only creator role can mutate card boundaries.',
            { ok: false, action: 'set_boundary', error: 'creator_only_boundary_mutation', role: eff.role },
            true,
          );
        }
        const ref = String(args.nuid ?? args.title ?? '').trim();
        const cardRes = session.resolveVisibleCardRefDetailed(ref, eff.observer, eff.role);
        if (isKvasirRefFailure(cardRes)) {
          return formatKvasirRefError(cardRes, ref, {
            action: 'set_boundary',
            error: 'invalid_boundary_target',
          });
        }
        const card = cardRes.card;
        if (!args.boundaryState) {
          return makeToolResult('Provide visible card ("nuid" or "title") and "boundaryState".', { ok: false, error: 'invalid_boundary_target' }, true);
        }
        const nextBoundary = {
          ...(card.boundary ?? {}),
          state: args.boundaryState,
          clearance: args.clearance ?? (args.boundaryState === 'sealed' ? 'hidden' : 'public'),
        } as CoreNodeBoundary;
        engine.commands.card.update({
          worldId,
          actor,
          nuid: card.nuid,
          batchId,
          mode: 'creator',
          patch: { boundary: nextBoundary },
        });
        session.reindexSemantics();
        session.persistVault();
        rpcCtx.notifyResourceUpdated(`odin://card/${card.nuid}/lid`);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Boundary on "${card.title}" (${card.nuid}) -> state=${nextBoundary.state} clearance=${nextBoundary.clearance} batchId="${batchId}"`,
          { ok: true, action: 'set_boundary', nuid: card.nuid, boundary: nextBoundary, batchId },
        );
      }

      return makeToolResult('Unsupported odin_mimir action.', { ok: false }, true);
    },
  };

  // 4. ODIN_YGGDRASIL — Chunked Prose Ingestion, Int8 Semantic Search & Caller-as-Transducer Whispers
  const yggdrasilSchema = z.object({
    action: z
      .enum(['ingest', 'bulk_begin', 'bulk_end', 'semantic_search', 'agenda', 'inspect_gap', 'resolve_whisper', 'scan_gaps'])
      .describe('Chunk-ingest prose, search quantized Int8 semantic index, or inspect/resolve [TBD] whispers via Caller-as-Transducer + Proprioception Gate.'),
    prose: z.string().optional().describe('Document or prose text to ingest via analyzeLargeProseInChunks.'),
    sourceTitle: z.string().optional().describe('Optional title/source label for ingested prose.'),
    splitByHeadings: z.boolean().optional().describe('Split on #..### headings.'),
    contentMode: z.enum(['auto', 'prose', 'code']).optional(),
    deferSave: z.boolean().optional().describe('Defer reindex and vault save.'),
    query: z.string().optional().describe('Search query for semantic_search or target whisper ID/term for inspect_gap / resolve_whisper.'),
    whisperId: z.string().optional().describe('Whisper ID to inspect or resolve.'),
    proposedGloss: z.string().optional().describe('Caller LLM proposed definition/value for resolve_whisper.'),
    proposedHypernym: z.string().optional().describe('Caller LLM proposed hypernym parent noun/verb (e.g. "story", "device", "protocol").'),
    proposedPos: z.enum(['noun', 'verb', 'adjective', 'adverb']).optional(),
    topK: z.number().int().min(1).max(25).optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  let vorSlowPathIngestCount = 0;

  const odinYggdrasil: McpToolDefinition<typeof yggdrasilSchema> = {
    name: 'odin_yggdrasil',
    title: 'Odin Yggdrasil — Ingestion, Taxonomy & Transducer Whispers',
    description:
      'Ingest large prose in 96 MB-safe chunks (pass splitByHeadings: true for #..### section splitting), query Int8 semantic index, and resolve [TBD] whispers via Caller-as-Transducer.',
    schema: yggdrasilSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    handler: (args, rpcCtx) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const lexicon = session.getLexicon();
      const skipBulkTbdBefore =
        args.action === 'ingest' &&
        (Boolean(args.deferSave) || Boolean(session.isBulkIngestActive?.()));
      const tbdBefore = skipBulkTbdBefore ? 0 : session.countVisibleTbds(eff.observer, eff.role);

      if (args.action === 'bulk_begin') {
        if (session.security.readOnly) {
          return makeToolResult(
            'Read-only MCP session cannot start a writable bulk ingest.',
            { ok: false, action: 'bulk_begin', error: 'read_only' },
            true,
          );
        }
        session.beginBulkIngest?.({ chunkSize: 250, singleBatch: true, origin: 'explicit' });
        return makeToolResult(
          'Bulk ingest mode started (chunkSize=250).',
          { ok: true, action: 'bulk_begin', bulkActive: Boolean(session.isBulkIngestActive?.()), chunkSize: 250 },
        );
      }

      if (args.action === 'bulk_end') {
        if (session.security.readOnly) {
          return makeToolResult(
            'Read-only MCP session cannot flush a writable bulk ingest.',
            { ok: false, action: 'bulk_end', error: 'read_only' },
            true,
          );
        }
        const flushedInfo = session.endBulkIngest?.({ flush: true }) ?? { flushed: false, pendingOps: 0 };
        if (flushedInfo.flushed) {
          rpcCtx.notifyResourceUpdated('odin://vault/summary');
          rpcCtx.notifyResourceUpdated('odin://agenda/unknowns');
        }
        return makeToolResult(
          `Bulk ingest finished (flushed=${flushedInfo.flushed}, pendingOps=${flushedInfo.pendingOps}).`,
          {
            ok: true,
            action: 'bulk_end',
            flushed: flushedInfo.flushed,
            pendingOps: flushedInfo.pendingOps,
            bulkActive: Boolean(session.isBulkIngestActive?.()),
          },
        );
      }

      if (args.action === 'semantic_search') {
        const q = String(args.query ?? '').trim();
        const topK = args.topK ?? 8;
        const qLow = q.toLowerCase();
        const qTokens = qLow.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
        const obsCtx = {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        };
        const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
        let lazyEpIdx: EpistemicWorldIndex | undefined;
        const getEpIdx = (): EpistemicWorldIndex | undefined => {
          if (authorUnfiltered) return undefined;
          if (!lazyEpIdx) lazyEpIdx = buildEpistemicWorldIndex(world);
          return lazyEpIdx;
        };

        // 1. Run bounded L0 cartridge shelf routing BEFORE ensureSemanticIndexFresh() so its
        // transient ROM read does not stack on top of GeriFrekiIndex's peak allocation.
        const cartSearchHits =
          q && session.searchCartridgeShelfL0
            ? session.searchCartridgeShelfL0(q, eff.observer, eff.role, {
                maxHits: Math.min(topK, 8),
              }).hits
            : [];

        session.ensureSemanticIndexFresh?.();
        const byNuid = new Map<string, { scoreMilli: number; card: CoreCardRecord }>();

        // 2. Direct visible card title/alias boost so exact & substring title matches always rank accurately
        if (qLow) {
          const allCards = world.cards;
          for (const raw of allCards.values()) {
            if (!raw || raw.deleted || raw.nuid === ROOT_ANCHOR_NUID || isTransientCartridgeBoxCard(raw)) continue;
            const titleLow = raw.title.trim().toLowerCase();
            let titleScore = 0;
            if (titleLow === qLow) {
              titleScore = 1000;
            } else if (titleLow.startsWith(qLow) || titleLow.includes(qLow)) {
              titleScore = 880;
            } else if (qTokens.length > 0 && qTokens.every((t) => titleLow.includes(t))) {
              titleScore = 790;
            } else if (qTokens.length > 1) {
              const matchedCount = qTokens.filter((t) => titleLow.includes(t)).length;
              if (matchedCount >= Math.ceil(qTokens.length * 0.6)) {
                titleScore = 650 + Math.round((matchedCount / qTokens.length) * 100);
              }
            }
            if (titleScore > 0) {
              const vis = filterCardForObserver(world, raw, obsCtx, getEpIdx());
              if (vis) byNuid.set(vis.nuid, { scoreMilli: titleScore, card: vis });
            }
          }
        }

        // 3. Quantized Int8 semantic index hits (direct Map lookup + shared epIdx, zero Kvasir scans)
        const rawHits = session.getGeriFrekiIndex().search(q, topK * 2);
        for (const h of rawHits) {
          const raw = world.cards.get(h.nuid);
          if (!raw || raw.deleted || isTransientCartridgeBoxCard(raw)) continue;
          const c = filterCardForObserver(world, raw, obsCtx, getEpIdx());
          if (!c) continue;
          const prev = byNuid.get(c.nuid);
          if (!prev || h.scoreMilli > prev.scoreMilli) {
            byNuid.set(c.nuid, { scoreMilli: Math.max(h.scoreMilli, prev?.scoreMilli ?? 0), card: c });
          }
        }

        // 4. Merge deterministic L0 cartridge hits (never writes cartridge Box cards into GeriFrekiIndex)
        let cartridgeHitsCount = 0;
        if (cartSearchHits.length > 0) {
          const qNormPath = q.replace(/\\/g, '/').replace(/^\.\//, '');
          for (const ch of cartSearchHits) {
            const exactCart =
              ch.card.title === q ||
              ch.card.fields?.symbol_name === q ||
              (qNormPath.length > 0 && ch.filePath === qNormPath);
            const scoreMilli = exactCart ? 980 : 860;
            const prev = byNuid.get(ch.card.nuid);
            if (!prev || scoreMilli > prev.scoreMilli) {
              byNuid.set(ch.card.nuid, { scoreMilli, card: ch.card });
              if (!prev) cartridgeHitsCount += 1;
            }
          }
        }

        const merged = Array.from(byNuid.values())
          .sort((a, b) => b.scoreMilli - a.scoreMilli || compareCodeUnit(a.card.title, b.card.title) || compareCodeUnit(a.card.nuid, b.card.nuid))
          .slice(0, topK);

        const semShared =
          merged.length > 0
            ? {
                adj: getAdjacencyForBatch(world, new Set(merged.map((m) => m.card.nuid))),
                visCache: new Map<string, CoreCardRecord | null>(),
                epIdx: getEpIdx(),
              }
            : undefined;
        const visibleHits = merged
          .map((m) => {
            const fl = formatLidSummaryLine(session, m.card, eff.observer, eff.role, semShared);
            if (!fl) return null;
            return { scoreMilli: m.scoreMilli, ...fl };
          })
          .filter((h): h is { scoreMilli: number; line: string; lid: Record<string, unknown> } => h !== null);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Quantized Int8 Semantic Search "${q}" (${visibleHits.length})\n` +
            (visibleHits.length > 0
              ? visibleHits.map((h) => `[scoreMilli=${h.scoreMilli}] ${h.line}`).join('\n')
              : '// (no matching cards found)'),
          {
            ok: true,
            action: 'semantic_search',
            ...(cartridgeHitsCount > 0 ? { cartridgeHitsCount } : {}),
            hits: visibleHits.map((h) => {
              const answerLabel = typeof h.lid.answerLabel === 'string' ? h.lid.answerLabel : '';
              const cartridgeSubsystemId =
                typeof h.lid.cartridgeSubsystemId === 'string' ? h.lid.cartridgeSubsystemId : '';
              return {
                scoreMilli: h.scoreMilli,
                lid: h.lid,
                ...(answerLabel ? { answerLabel } : {}),
                ...(cartridgeSubsystemId ? { cartridgeSubsystemId } : {}),
              };
            }),
          },
        );
      }

      const formatWhisperQuestion = (w: { id: string; targetNuid?: string; message: string }) => {
        const targetCard = w.targetNuid
          ? session.findVisibleCardByRef(w.targetNuid, eff.observer, eff.role)
          : null;
        const term = w.id.replace(/^whisper:lex:/, '').replace(/_/g, ' ').trim();
        const displayTitle = targetCard?.title ?? (term || w.id);
        const cat = targetCard ? getCardCategoryLabel(targetCard) : 'CPT / Concept';
        const question = isLegacyTabletopQuestionText(w.message)
          ? getDomainGeneralGapQuestion(targetCard?.sig ?? 'CPT', displayTitle)
          : w.message;
        return {
          id: w.id,
          targetNuid: targetCard?.nuid ?? w.targetNuid ?? null,
          targetTitle: displayTitle,
          category: cat,
          question,
          reframedFromLegacy: isLegacyTabletopQuestionText(w.message),
        };
      };

      if (args.action === 'agenda' || args.action === 'scan_gaps') {
        if (args.action === 'scan_gaps' && !session.security.readOnly && canDirectlyCommitCanon(eff.role, false)) {
          const scanRes = scanVisibleProseWhispers(session, {
            observer: eff.observer,
            role: eff.role,
            actingForCreator: eff.actingForCreator,
            maxCards: 30,
          });
          if (scanRes.newWhispersAdded > 0) {
            session.persistVault();
          }
        }
        const qFilter = String(args.query ?? '').trim().toLowerCase();
        const visibleWhispers = [...world.whispers.values()].filter((w) => !w.dismissed && (eff.actingForCreator || !w.targetNuid || Boolean(session.findVisibleCardByRef(w.targetNuid, eff.observer, eff.role))));
        const allFormattedWhispers = visibleWhispers.map(formatWhisperQuestion);
        const filteredWhispers = qFilter
          ? allFormattedWhispers.filter((w) =>
              w.id.toLowerCase().includes(qFilter) ||
              w.targetTitle.toLowerCase().includes(qFilter) ||
              w.question.toLowerCase().includes(qFilter) ||
              w.category.toLowerCase().includes(qFilter),
            )
          : allFormattedWhispers;
        const formattedWhispers = filteredWhispers.slice(0, 20);
        const rawFrontier = engine.queries.tbd.frontier({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator });
        const allReframedFrontier = rawFrontier.map((f) => {
          const c = session.findVisibleCardByRef(f.nuid, eff.observer, eff.role);
          const q =
            f.question && !isLegacyTabletopQuestionText(f.question)
              ? f.question
              : getDomainGeneralGapQuestion(c?.sig ?? 'CPT', c?.title ?? f.nuid, f.field);
          return { ...f, title: c?.title ?? f.nuid, question: q };
        });
        const filteredFrontier = qFilter
          ? allReframedFrontier.filter((f) =>
              f.nuid.toLowerCase().includes(qFilter) ||
              f.title.toLowerCase().includes(qFilter) ||
              f.field.toLowerCase().includes(qFilter) ||
              f.question.toLowerCase().includes(qFilter),
            )
          : allReframedFrontier;
        const reframedFrontier = filteredFrontier.slice(0, 20);

        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Yggdrasil Learning Agenda: ${filteredWhispers.length} whisper(s), ${filteredFrontier.length} [TBD] frontier gap(s)` +
            (qFilter ? ` (filtered by "${args.query}")` : '') +
            (filteredWhispers.length === 0 && !qFilter
              ? '\n// (0 materialized whispers — run odin_yggdrasil({ action: "scan_gaps" }) to scan DOC/prose cards, or let Nótt idle sleep run automatically)'
              : '') +
            (formattedWhispers.length > 0 ? '\n' : '') +
            formattedWhispers
              .slice(0, 12)
              .map((w) => `- [${w.id}] ${w.targetTitle} [${w.category}]: ${w.question}`)
              .join('\n'),
          {
            ok: true,
            action: args.action,
            ...(qFilter ? { query: args.query } : {}),
            totalWhispers: filteredWhispers.length,
            whispers: formattedWhispers,
            tbdFrontier: reframedFrontier,
          },
        );
      }

      if (args.action === 'inspect_gap') {
        const key = String(args.whisperId ?? args.query ?? '').trim();
        const whisper =
          world.whispers.get(key) ??
          [...world.whispers.values()].find(
            (w) => !w.dismissed && (w.id.includes(key) || w.message.toLowerCase().includes(key.toLowerCase())),
          );
        if (!whisper) {
          return makeToolResult(`No active whisper matching "${key}".`, { ok: false, error: 'whisper_not_found' }, true);
        }
        const formatted = formatWhisperQuestion(whisper);
        const targetCard = whisper.targetNuid
          ? session.findVisibleCardByRef(whisper.targetNuid, eff.observer, eff.role)
          : null;
        const snippet = targetCard ? session.readCardBoxContent(targetCard, eff.observer, eff.role).slice(0, 600) : '';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Surgical Evidence Packet for [${whisper.id}] (${formatted.targetTitle} [${formatted.category}])\nquestion: ${formatted.question}\ncontext: ${snippet}\n// Submit resolution via odin_yggdrasil({ action: "resolve_whisper", whisperId: "${whisper.id}", proposedHypernym, proposedGloss })`,
          {
            ok: true,
            action: 'inspect_gap',
            whisper: { ...whisper, message: formatted.question },
            category: formatted.category,
            targetNuid: targetCard?.nuid ?? null,
            targetTitle: targetCard?.title ?? null,
            evidenceSnippet: snippet,
            requiredTransducerFields: ['proposedHypernym', 'proposedGloss', 'proposedPos'],
          },
        );
      }

      if (session.security.readOnly || !canDirectlyCommitCanon(eff.role, session.security.readOnly)) {
        return makeToolResult('[Heimdall Gate] Ingestion and whisper commits require writable canon clearance.', { ok: false, error: 'read_only' }, true);
      }

      if (args.action === 'resolve_whisper') {
        const wid = String(args.whisperId ?? args.query ?? '').trim();
        const whisper = world.whispers.get(wid);
        const gloss = String(args.proposedGloss ?? '').trim();
        const hypernym = String(args.proposedHypernym ?? 'entity').trim().toLowerCase();
        const pos = normalizeLexicalPos(args.proposedPos ?? 'noun') ?? 'NOUN';
        if (!whisper || !gloss) {
          return makeToolResult('Provide valid "whisperId" and "proposedGloss".', { ok: false, error: 'missing_fields' }, true);
        }

        const term = wid.replace(/^whisper:lex:/, '').replace(/_/g, ' ').trim() || 'concept';
        const parts = term.split(/\s+/);
        const frame = compileAfferentSensoryFrame(gloss, { domain: 'general', lexicon });
        const propCheck = validateLmProposalAgainstProprioception(
          frame,
          { lemma: term, pos, hypernym, definition: gloss, gloss },
          { lexicon },
        );
        const proposalObj: ConceptProposal = {
          phrase: term,
          lemma: term.toLowerCase(),
          modifier: parts[0] ?? term,
          head: parts[parts.length - 1] ?? term,
          components: parts,
          pattern: 'NOUN+NOUN',
          recurrence: 1,
          sourceNuids: whisper.targetNuid ? [whisper.targetNuid] : [],
          sentence: whisper.message,
          gloss,
          hypernym,
          glossSource: 'needs-lm',
          verdicts: [],
          status: 'candidate',
        };
        let sigrun = sigrunVerifyConcept(proposalObj, lexicon);
        if (!sigrun.ok && sigrun.codes.every((c) => c === 'unknown_component')) {
          const unknownComps = parts.filter((comp) => !lexicon.lookupWordProfile(comp));
          const allSingleTokens = unknownComps.every((comp) => comp.length >= 2);
          if (allSingleTokens && hypernym !== proposalObj.lemma && gloss.split(/\s+/).length >= 3) {
            for (const comp of unknownComps) {
              lexicon.commitLexicalProposal({
                lemma: comp.toLowerCase(),
                pos: 'NOUN',
                gloss: `${comp} (component of ${term}: ${gloss})`,
                hypernymId: lexicon.lookupSynsetsForWord(hypernym)[0]?.id ?? null,
              });
            }
            sigrun = sigrunVerifyConcept(proposalObj, lexicon);
          }
        }
        const brynhildr = brynhildrAuditConcept(proposalObj, {});

        if (!propCheck.ok || !sigrun.ok || !brynhildr.ok) {
          const reason = !brynhildr.ok ? 'seal_leak' : 'wrong_collapse';
          const detail =
            propCheck.diagnostic ||
            sigrun.reasons.join('; ') ||
            brynhildr.reasons.join('; ') ||
            'failed_verification';
          session.crucible.recordStep({
            tool: 'odin_yggdrasil',
            action: 'resolve_whisper',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: false,
            sourceText: whisper.message,
            targetLoreScriptV5: `// rejected gloss for ${term}: ${gloss}`,
            citedNuids: whisper.targetNuid ? [whisper.targetNuid] : [],
            tbdBefore,
            tbdAfter: tbdBefore,
            rejectReason: reason,
          });
          return makeToolResult(
            `[Proprioception / Valkyrie Gate Rejected] "${term}": ${detail}`,
            {
              ok: false,
              action: 'resolve_whisper',
              rejectedByGate: true,
              proprioceptionOk: propCheck.ok,
              sigrunOk: sigrun.ok,
              brynhildrOk: brynhildr.ok,
              detail,
            },
            true,
          );
        }

        const commitLex = lexicon.commitLexicalProposal({
          lemma: term,
          pos,
          gloss,
          hypernymId: lexicon.lookupSynsetsForWord(hypernym)[0]?.id ?? null,
        });
        const synsetId =
          commitLex.committedSynset?.id ?? `CONCEPT:${term.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.01`;
        whisper.dismissed = true;
        const nuid = session.allocateNextNuid(term, 'CPT');
        const batchId = `mcp-whisper-${world.tick + 1}`;
        engine.commands.card.create({
          worldId,
          actor: `mcp:${eff.observer}`,
          batchId,
          card: {
            id: nuid,
            nuid,
            title: term,
            sig: 'CPT',
            type: 'CPT',
            templateId: getDefaultTemplateIdSafe('CPT'),
            content: `// Yggdrasil Concept (${synsetId})\n[[${term}]]>>is_a>>[[${hypernym}]]\n${gloss}`,
            tags: ['yggdrasil-concept', 'mcp-transduced'],
            fields: { summary: gloss, cpt_hypernym: hypernym, cpt_gloss: gloss, synset_id: synsetId },
          },
        });
        session.reindexSemantics();
        session.persistVault();
        const tbdAfter = session.countVisibleTbds(eff.observer, eff.role);
        session.crucible.recordStep({
          tool: 'odin_yggdrasil',
          action: 'resolve_whisper',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: false,
          sourceText: whisper.message,
          targetLoreScriptV5: `[[${term}]]>>is_a>>[[${hypernym}]]`,
          citedNuids: [nuid],
          tbdBefore,
          tbdAfter,
          rejectReason: 'none',
        });
        rpcCtx.notifyResourceUpdated('odin://agenda/unknowns');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n[[${term}]]>>is_a>>[[${hypernym}]] // verified & committed (${nuid}, batchId="${batchId}")`,
          { ok: true, action: 'resolve_whisper', whisperId: wid, synsetId, nuid, batchId },
        );
      }

      if (args.action === 'ingest') {
        const rawProse = String(args.prose ?? '').trim();
        if (!rawProse) {
          return makeToolResult('Provide "prose" to ingest.', { ok: false, error: 'missing_prose' }, true);
        }
        const organToggles = resolvePantheonOrganToggles(process.env);
        const synShield = organToggles.syn ? applyDataJitsuShield(rawProse) : null;
        const prose = synShield ? synShield.sanitizedText : rawProse;
        const ingestSourceTitle = String(args.sourceTitle ?? 'mcp-ingest');
        const explicitProseMode = args.contentMode === 'prose';
        const vorSupported = isVorSupportedSourcePath(ingestSourceTitle);
        if (vorSupported && !explicitProseMode) {
          vorSlowPathIngestCount += 1;
          const slowPathWarning =
            vorSlowPathIngestCount >= 2
              ? `Slow-path warning: repeated odin_yggdrasil(ingest) on Vör-supported source files (${vorSlowPathIngestCount} calls). Use "odin-cli index-repo --repo <path> --vault <id>" for bulk repository indexing.`
              : undefined;
          const batchId = `mcp-vor-ingest-${world.tick + 1}-${world.changes.length + 1}`;
          const actor = `mcp:${eff.observer}`;
          const explicitDeferSave = Boolean((args as { deferSave?: unknown }).deferSave);
          if (explicitDeferSave && !session.security.readOnly && !session.isBulkIngestActive?.()) {
            session.beginBulkIngest?.({ chunkSize: 50, singleBatch: true, origin: 'defer' });
          } else if (!explicitDeferSave && !session.security.readOnly && !session.isBulkIngestActive?.()) {
            session.prepareAutoBulkIngest?.();
          }
          const bulkActive = Boolean(session.isBulkIngestActive?.());
          const skipPerCallScans = explicitDeferSave || bulkActive;
          const coldCount = session.getHelheimPager?.().getColdCardCount?.() ?? 0;
          const vorPager = session.getHelheimPager?.();
          const vorIdx = session.nextVorIngestIndex
            ? session.nextVorIngestIndex()
            : world.cards.size + coldCount + world.changes.length;
          const vorOut = extractSingleFileWithVor({
            relPath: ingestSourceTitle,
            sourceText: prose,
            indexOffset: vorIdx,
          });
          const createdNuids: string[] = [];
          const emittedArrows: string[] = [];
          const existingLinkKeys = bulkActive ? session.getBulkLinkKeys?.() : undefined;
          for (const card of vorOut.cards) {
            if (!world.cards.has(card.nuid) && !vorPager?.hasColdStub?.(card.nuid)) {
              engine.commands.card.create({ worldId, actor, batchId, card });
              if (bulkActive) session.noteBulkCardCreated?.(card);
              createdNuids.push(card.nuid);
            }
          }
          let createdLinks = 0;
          for (const link of vorOut.links) {
            const lkKey = `${link.sourceNuid}|${link.targetNuid}|${link.relationshipType}|${link.direction}|${link.axis ?? ''}`;
            if (existingLinkKeys && existingLinkKeys.has(lkKey)) continue;
            engine.commands.link.create({ worldId, actor, batchId, link });
            existingLinkKeys?.add(lkKey);
            createdLinks += 1;
            const srcCard = world.cards.get(link.sourceNuid);
            const dstCard = world.cards.get(link.targetNuid);
            if (srcCard && dstCard) {
              emittedArrows.push(formatDirectionalLinkArrow(srcCard.title, link.relationshipType, dstCard.title, 'forward'));
            }
          }
          if (!explicitDeferSave || bulkActive) {
            session.reindexSemantics();
            session.persistVault();
            if (!explicitDeferSave) {
              if (bulkActive) {
                session.completeAutoBulkIngestStep?.();
              } else {
                session.noteDefaultIngestCompleted?.();
              }
            }
          } else {
            session.reindexSemantics();
            session.persistVault();
          }
          session.crucible.recordStep({
            tool: 'odin_yggdrasil',
            action: 'ingest',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: prose.slice(0, 500),
            targetLoreScriptV5: emittedArrows.slice(0, 8).join('\n') || '// vor single-file ingest',
            citedNuids: createdNuids,
            tbdBefore: skipPerCallScans ? 0 : tbdBefore,
            tbdAfter: skipPerCallScans ? 0 : session.countVisibleTbds(eff.observer, eff.role),
            rejectReason: 'none',
          });
          rpcCtx.notifyResourceUpdated('odin://vault/summary');
          return makeToolResult(
            `@RUNE_CONTEXT 1\n` +
              (slowPathWarning ? `// WARNING: ${slowPathWarning}\n` : '') +
              `// Routed to deterministic Vör extractor batchId="${batchId}": file="${ingestSourceTitle}" +${createdNuids.length} card(s), +${createdLinks} link(s) (pass contentMode="prose" to force prose ingest)\n` +
              emittedArrows.slice(0, 10).join('\n'),
            {
              ok: true,
              action: 'ingest',
              routedToVor: true,
              batchId,
              sourceTitle: ingestSourceTitle,
              passageNuid: vorOut.fileNuid,
              fileNuid: vorOut.fileNuid,
              codeMeta: {
                mode: 'code',
                language: vorOut.language,
              },
              discoveredWhispers: [],
              createdCardCount: createdNuids.length,
              createdNuids,
              createdLinks,
              ...(slowPathWarning ? { warning: slowPathWarning } : {}),
            },
          );
        }
        const analysis = analyzeLargeProseInChunks(prose, {
          maxChunkChars: 12000,
          lexicon,
          sourceDoc: ingestSourceTitle,
          ...(args.contentMode ? { contentMode: args.contentMode } : {}),
        });
        const batchId = `mcp-ingest-${world.tick + 1}-${world.changes.length + 1}`;
        const actor = `mcp:${eff.observer}`;
        const explicitDeferSave = Boolean(args.deferSave);
        if (explicitDeferSave && !session.security.readOnly && !session.isBulkIngestActive?.()) {
          session.beginBulkIngest?.({ chunkSize: 250, singleBatch: true, origin: 'defer' });
        } else if (!explicitDeferSave && !session.security.readOnly && !session.isBulkIngestActive?.()) {
          session.prepareAutoBulkIngest?.();
        }
        const bulkActive = Boolean(session.isBulkIngestActive?.());
        const skipPerCallScans = explicitDeferSave || bulkActive;
        const ingested = ingestStoredPassage({
          world,
          worldId,
          lexicon,
          actor,
          batchId,
          sourceTitle: ingestSourceTitle,
          prose,
          analysis,
          rootNuid: ROOT_ANCHOR_NUID,
          splitByHeadings: Boolean(args.splitByHeadings),
          organToggles,
          synAlreadyApplied: Boolean(synShield),
          narratorStore: session.getNarratorReadingStore?.(),
          deferSidecarSave: true,
          existingLinkKeys: bulkActive ? session.getBulkLinkKeys?.() : undefined,
          findCard: (title) => session.findVisibleCardByRef(title, eff.observer, eff.role),
          allocateNuid: (title, sig) => session.allocateNextNuid(title, sig),
          inferSig: (title, sig) => inferCardSigSafe(title, sig),
          templateId: (sig) => getDefaultTemplateIdSafe(sig),
          createCard: (card) => {
            engine.commands.card.create({ worldId, actor, batchId, card });
            if (bulkActive) session.noteBulkCardCreated?.(card);
          },
          updateCard: (nuid, patch) => {
            engine.commands.card.update({
              worldId,
              actor,
              nuid,
              batchId,
              patch: {
                ...(patch.content !== undefined ? { content: patch.content } : {}),
                ...(patch.fields ? { fields: patch.fields } : {}),
              },
            });
          },
          createLink: (link) => {
            engine.commands.link.create({ worldId, actor, batchId, link });
          },
          formatArrow: (sourceTitle, rel, targetTitle) =>
            formatDirectionalLinkArrow(sourceTitle, rel, targetTitle, 'forward'),
          axisFor: (rel) => normalizeMcpAxis(undefined, rel),
        });
        const createdNuids = ingested.createdNuids;
        const createdLinks = ingested.createdLinks;
        const emittedArrows = ingested.arrows;

        const compounds =
          analysis.codeMeta?.mode === 'code'
            ? []
            : extractCompoundConceptCandidates(scanAndMaskEmbeddedCodeBlocks(prose).maskedText, {
                lexicon,
                maxCompounds: 6,
              });
        for (const c of compounds) {
          const wid = `whisper:lex:${c.phrase.toLowerCase().replace(/\s+/g, '_')}`;
          if (!world.whispers.has(wid)) {
            world.whispers.set(wid, {
              id: wid,
              message: `Compound concept "${c.phrase}" discovered in "${args.sourceTitle ?? 'ingest'}" — define hypernym & gloss.`,
              actor: 'yggdrasil:ingest',
              tick: world.tick,
              dismissed: false,
            });
          }
        }

        if (!explicitDeferSave || bulkActive) {
          session.reindexSemantics();
          session.persistVault();
          if (!explicitDeferSave) {
            if (bulkActive) {
              session.completeAutoBulkIngestStep?.();
            } else {
              session.noteDefaultIngestCompleted?.();
            }
          }
        }
        session.crucible.recordStep({
          tool: 'odin_yggdrasil',
          action: 'ingest',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: prose.slice(0, 500),
          targetLoreScriptV5: emittedArrows.slice(0, 8).join('\n') || '// yggdrasil ingest',
          citedNuids: createdNuids,
          tbdBefore: skipPerCallScans ? 0 : tbdBefore,
          tbdAfter: skipPerCallScans ? 0 : session.countVisibleTbds(eff.observer, eff.role),
          rejectReason: 'none',
        });
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
        rpcCtx.notifyResourceUpdated('odin://agenda/unknowns');

        const narratorLine = ingested.narrator.name
          ? `// Narrator of "${ingested.narrator.basis}" source: ${ingested.narrator.name}`
          : '// No narrator binding (see narrator.limits)';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Ingested batchId="${batchId}": passage="${ingested.passageTitle}" +${createdNuids.length} card(s), +${createdLinks} link(s), +${compounds.length} compound whisper(s)\n` +
            `${narratorLine}\n` +
            emittedArrows.slice(0, 10).join('\n'),
          {
            ok: true,
            action: 'ingest',
            batchId,
            passageNuid: ingested.passageNuid,
            passageNuids: ingested.passageNuids,
            passageTitle: ingested.passageTitle,
            createdCardCount: createdNuids.length,
            createdNuids,
            mentionedNuids: ingested.mentionedNuids,
            createdLinks,
            semanticLinks: ingested.semanticLinks,
            mergedStubs: ingested.mergedStubs,
            sourceSpans: ingested.sourceSpans,
            stubNuids: ingested.stubNuids,
            narrator: ingested.narrator,
            discoveredWhispers: compounds.map((c) => c.phrase),
            ...(analysis.codeMeta ? { codeMeta: analysis.codeMeta } : {}),
            ...(synShield ? { synReport: synShield.report } : {}),
          },
        );
      }

      return makeToolResult('Unsupported odin_yggdrasil action.', { ok: false }, true);
    },
  };

  // 5. ODIN_LORESCRIPT — Symbolic Compiler, Reactive DAGs, @QUERY & GBNF Grammars
  const lorescriptSchema = z.object({
    action: z
      .enum(['compile', 'eval', 'query', 'lint', 'gbnf_grammar'])
      .default('compile')
      .describe('Compile cognitive Rune blocks, evaluate math DAGs preserving [TBD], run @QUERY:*, lint/emit GBNF.'),
    source: z.string().optional().describe('Rune v4/v5 source block or @QUERY directive.'),
    grammarKind: z.enum(['lorescript_v5', 'opcall']).optional().describe('Grammar flavor when action="gbnf_grammar".'),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinLorescript: McpToolDefinition<typeof lorescriptSchema> = {
    name: 'odin_lorescript',
    title: 'Odin Rune — Executable Symbolic Compiler & GBNF',
    description:
      'Compile and evaluate LoreScript (@SCOPE, @TRAIT, @FSM, @TASK, @METHOD, @FUZZY, @BAYES, @CONSTRAINT, @RSP, @QUERY, reactive math DAGs preserving [TBD]) and generate live entity-grounded GBNF grammars for local SLMs.',
    schema: lorescriptSchema,
    readOnlyHint: true,
    organGroup: 'specialist',
    handler: (args) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();

      if (args.action === 'gbnf_grammar') {
        const kind = args.grammarKind ?? 'lorescript_v5';
        const visibleTitles = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
          .map((c) => c.title);
        const grammar =
          kind === 'opcall' ? buildOpCallGbnfGrammar(visibleTitles) : LORESCRIPT_V5_GBNF_GRAMMAR;
        return makeToolResult(grammar, {
          ok: true,
          action: 'gbnf_grammar',
          grammarKind: kind,
          candidateCount: visibleTitles.length,
          grammar,
        });
      }

      const src = String(args.source ?? '').trim();
      if (!src) {
        return makeToolResult('Provide LoreScript "source".', { ok: false, error: 'missing_source' }, true);
      }

      const LORESCRIPT_SYNTAX_GUIDE = [
        'Expected LoreScript syntax examples:',
        '  Link: [[Source]]>>rel>>[[Target]]',
        '  Var:  $threshold = [500]',
        '  Query: @QUERY:parents("Title") | @QUERY:bfs("Title", 2)',
        '  Block: @BAYES:rain { states: yes, no; parents: none; cpt: 300, 700 }',
        '  HTN:   @TASK:root { label: "Goal" } @METHOD:m1 { task: root; subtasks: [step1] }',
      ].join('\n');

      const KNOWN_DIRECTIVES = new Set([
        'TASK', 'METHOD', 'STORYLET', 'FUZZY', 'BAYES', 'CONSTRAINT', 'RSP',
        'SCOPE', 'TRAIT', 'TAGSET', 'TRACE', 'FSM', 'QUERY', 'ACT', 'CONCEPT', 'FORK', 'LORE_CONTEXT',
      ]);

      const checkBraceAndDirectiveErrors = (text: string): string[] => {
        const errs: string[] = [];
        let depth = 0;
        let inQuotes: string | null = null;
        for (let i = 0; i < text.length; i += 1) {
          const ch = text[i];
          if ((ch === '"' || ch === "'") && text[i - 1] !== '\\') {
            inQuotes = inQuotes === ch ? null : !inQuotes ? ch : inQuotes;
            continue;
          }
          if (inQuotes) continue;
          if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth < 0) {
              errs.push('Unexpected closing brace "}".');
              break;
            }
          }
        }
        if (depth > 0) errs.push(`Unclosed brace "{" (${depth} missing "}").`);
        const dirRe = /@([A-Za-z_][A-Za-z0-9_]*)/g;
        let dm: RegExpExecArray | null;
        while ((dm = dirRe.exec(text)) !== null) {
          const name = dm[1].toUpperCase();
          if (!KNOWN_DIRECTIVES.has(name)) {
            errs.push(`Unknown LoreScript directive "@${dm[1]}".`);
          }
        }
        return errs;
      };

      const nonCommentText = src
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('//'))
        .join('\n');

      if (args.action === 'lint') {
        const gbnf = validateLoreScriptV5AgainstGbnf(src);
        const ruleset = evaluateLoreScript(src);
        const bundle = compileUnifiedLoreScriptBundle(src);
        const v5 = compileLoreScriptProgram(src);
        const syntaxErrors = checkBraceAndDirectiveErrors(nonCommentText);
        const blockCount =
          Object.keys(bundle.htnDomain.tasks).length +
          bundle.constraintProblems.length +
          bundle.bayesNodes.length +
          bundle.fuzzyRules.length +
          bundle.storylets.length +
          bundle.scopes.length +
          bundle.traits.length +
          bundle.actions.length +
          v5.concepts.length +
          v5.forks.length;

        const parseFailed =
          syntaxErrors.length > 0 ||
          ruleset.errors.length > 0 ||
          (nonCommentText.length > 0 && blockCount === 0 && (!gbnf.valid || gbnf.statementCount === 0));

        if (parseFailed) {
          const reasons = [
            ...syntaxErrors,
            ...ruleset.errors.map((e) => e.message),
            ...(!gbnf.valid ? gbnf.errors : []),
            ...(blockCount === 0 && gbnf.statementCount === 0 ? ['No valid LoreScript statements or @DIRECTIVE blocks recognized.'] : []),
          ];
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// LoreScript Lint FAILED:\n- ${reasons.join('\n- ')}\n${LORESCRIPT_SYNTAX_GUIDE}`,
            {
              ok: false,
              action: 'lint',
              gbnf,
              diagnostics: [...ruleset.errors, ...reasons.map((m) => ({ type: 'syntax', message: m }))],
              syntaxGuide: LORESCRIPT_SYNTAX_GUIDE,
            },
            true,
          );
        }

        return makeToolResult(
          `@RUNE_CONTEXT 1\n// LoreScript Lint PASSED: statements=${gbnf.statementCount} cognitiveBlocks=${blockCount} errors=0`,
          {
            ok: true,
            action: 'lint',
            gbnf,
            blockCount,
            diagnostics: [],
          },
        );
      }

      if (args.action === 'query') {
        const visibleCards = engine.queries.card.list({
          worldId,
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        });
        const visibleByNuid = new Map<string, CoreCardRecord>();
        for (const vc of visibleCards) visibleByNuid.set(vc.nuid, vc);
        let refAmbiguityResult: McpToolResult | null = null;
        const resolveGraphNodeRef = (ref: string): string => {
          const clean = ref.trim();
          if (!clean) return clean;
          const res = session.resolveVisibleCardRefDetailed(clean, eff.observer, eff.role);
          if (res.ok) return res.card.nuid;
          if (isKvasirRefAmbiguous(res) && !refAmbiguityResult) {
            refAmbiguityResult = formatKvasirRefError(res, clean, { action: 'query' });
          }
          return clean;
        };
        const graphQuery = parseLoreScriptQueryDirective(src);
        if (graphQuery) {
          const resolvedQuery =
            graphQuery.op === 'parents'
              ? { ...graphQuery, target: resolveGraphNodeRef(graphQuery.target) }
              : graphQuery.op === 'bfs'
                ? { ...graphQuery, start: resolveGraphNodeRef(graphQuery.start) }
                : { ...graphQuery, from: resolveGraphNodeRef(graphQuery.from), to: resolveGraphNodeRef(graphQuery.to) };
          if (refAmbiguityResult) return refAmbiguityResult;
          const visibleLinks = eff.actingForCreator ? world.links : world.links.filter((l) => !l.isSecret);
          const dgi = buildDirectedGraphIndexFromCoreWorld(visibleCards, visibleLinks);
          const res = executeLoreGraphQuery(dgi, resolvedQuery);
          const resolveTitle = (nuid: string): string => {
            const c = visibleByNuid.get(nuid);
            return c ? `${c.title} (${nuid})` : nuid;
          };
          const edgeLines = res.proofEdges
            .slice(0, 40)
            .map((e) => `  [[${visibleByNuid.get(e.source)?.title ?? e.source}]] >>${e.relation}>> [[${visibleByNuid.get(e.target)?.title ?? e.target}]]`);
          const answerLines = res.answerNodes.slice(0, 40).map((id) => `- ${resolveTitle(id)}`);
          const overflow =
            res.answerNodes.length > 40 ? `\n// (+${res.answerNodes.length - 40} more nodes)` : '';

          return makeToolResult(
            [
              `@RUNE_CONTEXT 1\n// @QUERY(${resolvedQuery.op}) -> ${res.answerNodes.length} node(s), ${res.proofEdges.length} proof edge(s)`,
              ...answerLines,
              ...(edgeLines.length > 0 ? ['// Proof Edges:', ...edgeLines] : []),
            ].join('\n') + overflow,
            {
              ok: true,
              action: 'query',
              directive: resolvedQuery,
              resolvedAnswers: res.answerNodes.slice(0, 100).map((id) => ({
                nuid: id,
                title: visibleByNuid.get(id)?.title ?? id,
              })),
              result: res,
            },
          );
        }
        const lidDir = parseCognitiveLidQueryDirective(src);
        if (lidDir && lidDir.op === 'children') {
          const targetNuid = resolveGraphNodeRef(lidDir.target);
          if (refAmbiguityResult) return refAmbiguityResult;
          const visibleSet = new Set(visibleCards.map((c) => c.nuid));
          const childNuids: string[] = [];
          const proofEdges: Array<{ source: string; relation: string; target: string }> = [];
          const seenChildren = new Set<string>();
          if (visibleSet.has(targetNuid)) {
            for (const l of world.links) {
              if (l.isSecret && !eff.actingForCreator) continue;
              if (l.sourceNuid === targetNuid && visibleSet.has(l.targetNuid)) {
                if (!seenChildren.has(l.targetNuid)) {
                  seenChildren.add(l.targetNuid);
                  childNuids.push(l.targetNuid);
                }
                proofEdges.push({ source: l.sourceNuid, relation: l.relationshipType, target: l.targetNuid });
              } else if (l.direction === 'bidirectional' && l.targetNuid === targetNuid && visibleSet.has(l.sourceNuid)) {
                if (!seenChildren.has(l.sourceNuid)) {
                  seenChildren.add(l.sourceNuid);
                  childNuids.push(l.sourceNuid);
                }
                proofEdges.push({ source: l.targetNuid, relation: l.relationshipType, target: l.sourceNuid });
              }
            }
          }
          const resolveTitle = (nuid: string): string => {
            const c = visibleByNuid.get(nuid);
            return c ? `${c.title} (${nuid})` : nuid;
          };
          const answerLines = childNuids.slice(0, 40).map((id) => `- ${resolveTitle(id)}`);
          const edgeLines = proofEdges
            .slice(0, 40)
            .map((e) => `  [[${visibleByNuid.get(e.source)?.title ?? e.source}]] >>${e.relation}>> [[${visibleByNuid.get(e.target)?.title ?? e.target}]]`);
          return makeToolResult(
            [
              `@RUNE_CONTEXT 1\n// @QUERY(children) -> ${childNuids.length} node(s), ${proofEdges.length} proof edge(s)`,
              ...answerLines,
              ...(edgeLines.length > 0 ? ['// Proof Edges:', ...edgeLines] : []),
            ].join('\n'),
            {
              ok: true,
              action: 'query',
              directive: { ...lidDir, target: targetNuid },
              resolvedAnswers: childNuids.slice(0, 100).map((id) => ({
                nuid: id,
                title: visibleByNuid.get(id)?.title ?? id,
              })),
              result: { answerNodes: childNuids, proofEdges },
            },
          );
        }
        const prog = compileLoreScriptProgram(src);
        if (!lidDir && (!prog.queries || prog.queries.length === 0)) {
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Invalid @QUERY syntax: "${src}"\n// Expected: @QUERY:parents("Card Title") | @QUERY:children("Card Title") | @QUERY:bfs("Card Title", 2) | @QUERY:path("From", "To") | @QUERY:lid("Card Title")`,
            { ok: false, action: 'query', error: 'invalid_query_syntax' },
            true,
          );
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Compiled ${prog.queries?.length ?? 0} query directive(s)`,
          { ok: true, action: 'query', ...(lidDir ? { lidDirective: lidDir } : {}), program: prog },
        );
      }

      if (args.action === 'eval') {
        const v5 = compileLoreScriptProgram(src);
        const evaluated = evaluateLoreScript(src);
        const safeBindings: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(v5.ruleset.bindings)) {
          safeBindings[k] = v === TBD_SENTINEL ? '[TBD]' : v;
        }
        const allDiags = [...v5.ruleset.diagnostics, ...evaluated.errors];
        const hasErrors = v5.ruleset.diagnostics.some((d) => d.severity === 'error') || evaluated.errors.length > 0;
        const bindingLines = Object.entries(safeBindings).map(([k, v]) => `  $${k} = ${String(v)}`);
        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Reactive Math & Token DAG (${Object.keys(safeBindings).length} bindings, ${evaluated.tokens.length} tokens, ${allDiags.length} diagnostics)`,
            ...bindingLines,
          ].join('\n'),
          {
            ok: !hasErrors,
            action: 'eval',
            bindings: safeBindings,
            tbdBindings: v5.ruleset.tbdBindings,
            ruleset: {
              ...v5.ruleset,
              bindings: safeBindings,
            },
            tokens: evaluated.tokens,
            diagnostics: allDiags,
          },
          hasErrors,
        );
      }

      const bundle = compileUnifiedLoreScriptBundle(src);
      const v5 = compileLoreScriptProgram(src);
      const ruleset = evaluateLoreScript(src);
      const gbnf = validateLoreScriptV5AgainstGbnf(src);
      const syntaxErrors = checkBraceAndDirectiveErrors(nonCommentText);
      const totalCompiled =
        Object.keys(bundle.htnDomain.tasks).length +
        bundle.constraintProblems.length +
        bundle.bayesNodes.length +
        bundle.fuzzyRules.length +
        bundle.storylets.length +
        bundle.scopes.length +
        bundle.traits.length +
        bundle.actions.length +
        v5.concepts.length +
        v5.forks.length +
        (gbnf.valid ? gbnf.statementCount : 0);

      if (syntaxErrors.length > 0 || ruleset.errors.length > 0 || (nonCommentText.length > 0 && totalCompiled === 0)) {
        const reasons = [
          ...syntaxErrors,
          ...ruleset.errors.map((e) => e.message),
          ...(totalCompiled === 0 ? ['Zero valid LoreScript blocks or v5 statements were compiled from input.'] : []),
        ];
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// LoreScript Compile FAILED:\n- ${reasons.join('\n- ')}\n${LORESCRIPT_SYNTAX_GUIDE}`,
          {
            ok: false,
            action: 'compile',
            error: 'compile_failed',
            diagnostics: [...ruleset.errors, ...reasons.map((m) => ({ type: 'syntax', message: m }))],
            syntaxGuide: LORESCRIPT_SYNTAX_GUIDE,
          },
          true,
        );
      }

      return makeToolResult(
        `@RUNE_CONTEXT 1\n// Compiled LoreScript bundle: tasks=${Object.keys(bundle.htnDomain.tasks).length} constraints=${bundle.constraintProblems.length} bayes=${bundle.bayesNodes.length} fuzzy=${bundle.fuzzyRules.length} scopes=${bundle.scopes.length} v5Statements=${gbnf.valid ? gbnf.statementCount : 0} errors=0`,
        {
          ok: true,
          action: 'compile',
          counts: {
            htnTasks: Object.keys(bundle.htnDomain.tasks).length,
            constraintProblems: bundle.constraintProblems.length,
            bayesNodes: bundle.bayesNodes.length,
            fuzzyRules: bundle.fuzzyRules.length,
            storylets: bundle.storylets.length,
            scopes: bundle.scopes.length,
            traits: bundle.traits.length,
            actions: bundle.actions.length,
            concepts: v5.concepts.length,
            forks: v5.forks.length,
            v5Statements: gbnf.valid ? gbnf.statementCount : 0,
          },
          diagnostics: [],
        },
      );
    },
  };

  // 6. ODIN_NORN — STRIPS/GOAP, HTN Decomposition & Task Queue
  const nornSchema = z.object({
    action: z
      .enum(['plan', 'htn_decompose', 'task_create', 'task_step', 'task_status', 'list_smart_actions', 'evaluate_tag_actions'])
      .default('plan')
      .describe('GOAP/HTN plans, tasks, or read-only smart-action/tag checks.'),
    focalEntity: z.string().optional(),
    goal: z.string().optional(),
    loreScriptHtn: z.string().optional(),
    drives: z.record(z.number()).optional(),
    taskNuid: z.string().optional(),
    mode: z.enum(['investigate', 'learn', 'create']).optional(),
    commitPolicy: z.enum(['stage', 'commit']).optional(),
    scopeBoxes: z.array(z.string()).optional(),
    scopeDocs: z.array(z.string()).optional(),
    cardNuid: z.string().optional(),
    tags: z.array(z.string()).optional(),
    blockers: z.array(z.string()).optional(),
    enabledPacks: z.array(z.string()).optional(),
    context: z.record(z.unknown()).optional(),
    facts: z.record(z.union([z.boolean(), z.number(), z.string()])).optional(),
    maxActions: z.number().int().min(1).max(64).optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinNorn: McpToolDefinition<typeof nornSchema> = {
    name: 'odin_norn',
    title: 'Odin Norn — GOAP / HTN Fate Weaver & Task Planner',
    description:
      'Execute deterministic STRIPS/GOAP action planning, checkpointed HTN (@TASK / @METHOD) task decomposition, and persistent Norn task queue tracking.',
    schema: nornSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    handler: async (args, rpcCtx) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();

      if (args.action === 'list_smart_actions') {
        const tagRegistry = createTagBehaviorRegistryForPacks(args.enabledPacks);
        const maxActions = args.maxActions ?? 32;
        if (args.cardNuid) {
          const visibleCard = engine.queries.card.get({
            worldId,
            nuid: args.cardNuid,
            observer: eff.observer,
            role: eff.role,
            actingForCreator: eff.actingForCreator,
          });
          if (!visibleCard) {
            return makeToolResult(
              `@RUNE_CONTEXT 1\n// Norn list_smart_actions: card unavailable under current clearance (readOnly=true, packDigest=${tagRegistry.activePackDigest})`,
              {
                ok: true,
                action: 'list_smart_actions',
                readOnly: true,
                observer: eff.observer,
                role: eff.role,
                cardVisible: false,
                activePackDigest: tagRegistry.activePackDigest,
                enabledPacks: tagRegistry.enabledPacks,
                available: [],
                blocked: [],
              },
            );
          }
        }
        const evaluation = evaluateUnifiedSmartActions(
          world,
          {
            actorId: eff.observer,
            role: eff.role,
            facts: args.facts ?? {},
            needs: {},
          },
          {
            cardNuid: args.cardNuid,
            tags: args.tags,
            activeBlockers: args.blockers,
            tagRegistry,
            maxActions,
          },
        );
        const wakeUpActionQueue = buildWakeUpActionQueueFromWorld(world, {
          observer: eff.observer,
          role: eff.role,
          limit: args.maxActions ? clampWakeUpQueueLimit(args.maxActions) : 12,
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Norn list_smart_actions (readOnly=true, packDigest=${evaluation.activePackDigest}): ${evaluation.available.length} available, ${evaluation.blocked.length} blocked, wakeup=${wakeUpActionQueue.length}`,
          {
            ok: true,
            action: 'list_smart_actions',
            readOnly: true,
            ...evaluation,
            wakeUpActionQueue,
          },
        );
      }

      if (args.action === 'evaluate_tag_actions') {
        const tagRegistry = createTagBehaviorRegistryForPacks(args.enabledPacks);
        const isCreator = eff.role === 'creator';
        let cardVisible = true;
        const resolvedTags: string[] = [...(args.tags ?? [])];
        if (args.cardNuid) {
          const visibleCard = engine.queries.card.get({
            worldId,
            nuid: args.cardNuid,
            observer: eff.observer,
            role: eff.role,
            actingForCreator: eff.actingForCreator,
          });
          if (!visibleCard) {
            cardVisible = false;
            return makeToolResult(
              `@RUNE_CONTEXT 1\n// Norn evaluate_tag_actions: card unavailable under current clearance (readOnly=true, packDigest=${tagRegistry.activePackDigest})`,
              {
                ok: true,
                action: 'evaluate_tag_actions',
                readOnly: true,
                observer: eff.observer,
                role: eff.role,
                cardVisible: false,
                activePackDigest: tagRegistry.activePackDigest,
                enabledPacks: tagRegistry.enabledPacks,
                matchedTags: [],
                selectedTag: null,
                selectedActionId: null,
                selectedLabel: null,
                status: 'failure',
                trace: [],
                unlockedActions: [],
                whyBlocked: [],
              },
            );
          }
          resolvedTags.push(...(visibleCard.tags ?? []));
          resolvedTags.push(...readInferredTagsFromCard(visibleCard).map((t) => t.tag));
        }

        const evalRes = tagRegistry.evaluateTagsBehavior(resolvedTags, args.context ?? {}, {
          blockers: args.blockers,
        });
        const maxActions = args.maxActions ?? 32;
        const filteredUnlocked = evalRes.unlockedActions
          .filter((a) => {
            const safety = resolveActionSafetyMeta({ safety: a.safety, effects: a.effects });
            return isCreator || safety.privacyBoundary !== 'sealed';
          })
          .slice(0, maxActions);
        const filteredWhyBlocked = (evalRes.prunedActions ?? [])
          .filter((r) => {
            if (isCreator) return true;
            const orig = evalRes.matchedTags
              .map((t) => tagRegistry.get(t)?.actions.find((a) => a.actionId === r.actionId))
              .find(Boolean);
            const safety = resolveActionSafetyMeta({ safety: orig?.safety, effects: orig?.effects });
            return safety.privacyBoundary !== 'sealed';
          })
          .slice(0, maxActions);
        const selectedActionObj = evalRes.selectedActionId
          ? filteredUnlocked.find((a) => a.actionId === evalRes.selectedActionId)
          : undefined;
        const selectedVisible = Boolean(selectedActionObj);

        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Norn evaluate_tag_actions (readOnly=true, packDigest=${tagRegistry.activePackDigest}): status=${selectedVisible ? evalRes.status : 'failure'} selected=${selectedVisible ? evalRes.selectedActionId : 'none'}`,
          {
            ok: true,
            action: 'evaluate_tag_actions',
            readOnly: true,
            observer: eff.observer,
            role: eff.role,
            cardVisible,
            activePackDigest: tagRegistry.activePackDigest,
            enabledPacks: tagRegistry.enabledPacks,
            matchedTags: evalRes.matchedTags,
            selectedTag: selectedVisible ? evalRes.selectedTag : null,
            selectedActionId: selectedVisible ? evalRes.selectedActionId : null,
            selectedLabel: selectedVisible ? evalRes.selectedLabel : null,
            status: selectedVisible ? evalRes.status : 'failure',
            trace: isCreator ? evalRes.trace : evalRes.trace.filter((t) => !t.includes('sealed')),
            unlockedActions: filteredUnlocked,
            whyBlocked: filteredWhyBlocked,
          },
        );
      }

      if (args.action === 'htn_decompose') {
        const HTN_SYNTAX_GUIDE = [
          'Expected HTN LoreScript syntax:',
          '  @TASK:diagnose { label: "Diagnose System" }',
          '  @METHOD:m_diag { task: diagnose; priority: 10; pre: ready; subtasks: [inspect, verify] }',
          '  @ACT:inspect { cost: 1; effects: inspected }',
          '  @ACT:verify { cost: 1; pre: inspected; effects: verified }',
        ].join('\n');

        const src = String(args.loreScriptHtn ?? '').trim();
        if (!src) {
          return makeToolResult(
            `Provide "loreScriptHtn" containing @TASK / @METHOD / @ACT blocks.\n${HTN_SYNTAX_GUIDE}`,
            { ok: false, error: 'missing_htn_source', syntaxGuide: HTN_SYNTAX_GUIDE },
            true,
          );
        }
        const domain = compileLoreScriptHtnTasks(src);
        const taskKeys = Object.keys(domain.tasks);
        if (taskKeys.length === 0) {
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Norn HTN Parse Error: No @TASK or @METHOD blocks found in "loreScriptHtn".\n${HTN_SYNTAX_GUIDE}`,
            { ok: false, action: 'htn_decompose', error: 'no_htn_tasks_parsed', syntaxGuide: HTN_SYNTAX_GUIDE },
            true,
          );
        }
        const symbols = new CognitiveSymbolTable();
        const arena = new FactArena({ symbols });
        loadWorldIntoArena(world, arena);
        if (args.facts && typeof args.facts === 'object') {
          for (const [k, v] of Object.entries(args.facts)) {
            const keyId = symbols.internKey(k);
            if (typeof v === 'boolean') {
              arena.setFact(1, keyId, FactKind.BOOL, v ? 1 : 0);
            } else if (typeof v === 'number' && Number.isFinite(v)) {
              arena.setFact(1, keyId, FactKind.MILLI, Math.round(v * 1000));
            } else if (v !== undefined && v !== null) {
              arena.setFact(1, keyId, FactKind.SYMBOL, symbols.internSymbol(String(v)));
            }
          }
        }
        const rootTaskId = args.goal?.trim() || taskKeys[0] || 'root';
        const plan = planHtnTask({
          domain,
          rootTaskId,
          arena,
          entityId: 1,
          cycle: {
            contractVersion: 1,
            id: 'mcp-htn',
            index: Math.max(1, world.tick),
            seed: 42,
            elapsedMs: 0,
          },
        });
        const steps = plan.plan?.steps.map((s) => s.actionId) ?? [];
        if (!plan.ok) {
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Norn HTN "${rootTaskId}" FAILED: ${plan.reason ?? 'No valid decomposition found (ensure @METHOD defines subtasks and primitive @ACTs or subtasks exist)'}\n${HTN_SYNTAX_GUIDE}`,
            { ok: false, action: 'htn_decompose', rootTaskId, reason: plan.reason, plan, syntaxGuide: HTN_SYNTAX_GUIDE },
            true,
          );
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Norn HTN "${rootTaskId}" decomposed (${steps.length} step(s)): [${steps.join(' -> ')}]`,
          { ok: true, action: 'htn_decompose', rootTaskId, steps, plan },
        );
      }

      if (args.action === 'task_status') {
        const tasks = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => isTaskCardRecord(c))
          .map((t) => normalizeTaskCardView(t));
        const filtered = args.taskNuid
          ? tasks.filter((t) => t.nuid.toLowerCase() === args.taskNuid!.trim().toLowerCase())
          : tasks;
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Active Norn Tasks (${filtered.length})\n` +
            filtered
              .map(
                (t) =>
                  `- ${t.nuid} "${t.title}" status=${t.status} step=${t.stepIndex}/${t.steps.length} (${t.currentStep}) slices=${t.slicesRun}` +
                  (t.blockReason ? ` block="${t.blockReason}"` : ''),
              )
              .join('\n'),
          {
            ok: true,
            action: 'task_status',
            tasks: filtered.map((t) => ({
              nuid: t.nuid,
              taskId: t.taskId,
              title: t.title,
              goal: t.goal,
              mode: t.mode,
              status: t.status,
              currentStep: t.currentStep,
              stepIndex: t.stepIndex,
              steps: t.steps,
              slicesRun: t.slicesRun,
              quietPasses: t.quietPasses,
              commitPolicy: t.commitPolicy,
              blockReason: t.blockReason,
              updatedAt: t.updatedAt,
              lastBatchId: t.lastBatchId,
              findingsSummary: t.findingsSummary,
            })),
          },
        );
      }

      if (args.action === 'task_create' || args.action === 'task_step') {
        if (session.security.readOnly || !canDirectlyCommitCanon(eff.role, session.security.readOnly)) {
          return makeToolResult('[Heimdall Gate] Task mutations require writable clearance.', { ok: false, error: 'read_only' }, true);
        }
        if (args.action === 'task_create') {
          const goal = String(args.goal ?? 'Synthesize vault frontier').trim();
          const scopeBoxes: string[] = [];
          if (Array.isArray(args.scopeBoxes)) {
            for (const rawBoxRef of args.scopeBoxes) {
              const boxRes = session.resolveVisibleCardRefDetailed(rawBoxRef, eff.observer, eff.role);
              if (isKvasirRefAmbiguous(boxRes)) {
                return formatKvasirRefError(boxRes, rawBoxRef, { action: 'task_create' });
              }
              if (boxRes.ok) scopeBoxes.push(boxRes.card.nuid);
            }
          }
          const scopeDocs = Array.isArray(args.scopeDocs) ? args.scopeDocs : [];
          const hasExplicitScope = scopeBoxes.length > 0 || scopeDocs.length > 0;
          const taskMode = classifyTaskMode(goal, args.mode, hasExplicitScope);
          const commitPolicy = args.commitPolicy === 'commit' ? 'commit' : 'stage';
          const scopeBoxSet = new Set(scopeBoxes);
          const scopeDocNorms = new Set(scopeDocs.map((d) => String(d).toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^a-z0-9]+/g, ' ').trim()).filter(Boolean));
          const hasScopeFilter = scopeBoxSet.size > 0 || scopeDocNorms.size > 0;
          let heimdallBlockedCount = 0;
          const scopedVisible: CoreCardRecord[] = [];
          for (const raw of world.cards.values()) {
            if (!raw || raw.deleted || isTaskCardRecord(raw) || raw.nuid === ROOT_ANCHOR_NUID) continue;
            const docNorm = String(raw.fields?.source_doc ?? '').toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^a-z0-9]+/g, ' ').trim();
            const inScope = !hasScopeFilter || scopeBoxSet.has(raw.nuid) || (raw.parentPlaceNuid ? scopeBoxSet.has(raw.parentPlaceNuid) : false) || Boolean(docNorm && scopeDocNorms.has(docNorm));
            if (!inScope) continue;
            if (isCardHeimdallBoundaryRestricted(world, raw)) {
              heimdallBlockedCount += 1;
              continue;
            }
            const vis = filterCardForObserver(world, raw, { observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator });
            if (!vis) {
              heimdallBlockedCount += 1;
              continue;
            }
            scopedVisible.push(vis);
          }
          const scopedIds = new Set(scopedVisible.map((c) => c.nuid));
          const scopedLinks = world.links.filter((l) => scopedIds.has(l.sourceNuid) && scopedIds.has(l.targetNuid));
          const signals = detectTaskScopeSignals(scopedVisible, scopedLinks, heimdallBlockedCount, []);
          const safeScopeBoxes = scopeBoxes.filter((id) => !isCardHeimdallBoundaryRestricted(world, world.cards.get(id)));
          const steps = buildTaskHtnPlan(goal, signals.hasScopeCards, taskMode, {
            hasGoal: Boolean(goal),
            hasScopeCards: signals.hasScopeCards,
            hasTbdGaps: signals.hasTbdGaps,
            hasConflicts: signals.hasConflicts,
            heimdallBlocked: signals.heimdallBlocked,
          });
          const nuid = session.allocateNextNuid(`Task ${goal.slice(0, 24)}`, 'PRJ');
          const nextTick = Math.max(0, Math.trunc(world.tick ?? 0)) + 1;
          const batchId = `mcp-task-${nextTick}-${nuid}`;
          const nowIso = `tick:${String(nextTick).padStart(8, '0')}:step:000000`;
          const canonicalFields = buildCanonicalTaskFields({
            taskId: nuid,
            goal,
            mode: taskMode,
            status: 'running',
            commitPolicy,
            steps,
            stepIndex: 0,
            slicesRun: 0,
            quietPasses: 0,
            lmCalls: 0,
            scopeBoxes: safeScopeBoxes,
            scopeDocs,
            frontier: [],
            artifacts: [],
            findings: [],
            findingsSummary: '',
            openGaps: [],
            stagedLowConf: [],
            blockReason: '',
            lastBatchId: batchId,
            updatedAt: nowIso,
            repairDepth: 0,
            intentionId: null,
          });
          engine.commands.card.create({
            worldId,
            actor: `mcp:${eff.observer}`,
            batchId,
            mode: 'discovery',
            card: {
              id: nuid,
              nuid,
              title: `Task: ${goal.slice(0, 44)}${goal.length > 44 ? '...' : ''}`,
              sig: 'PRJ',
              type: 'PRJ',
              parentPlaceNuid: ROOT_ANCHOR_NUID,
              templateId: getDefaultTemplateIdSafe('PRJ'),
              content: renderTaskLoreScriptBlock({
                nuid,
                goal,
                mode: taskMode,
                commitPolicy,
                status: 'running',
                scopeDocs,
                steps,
                stepIndex: 0,
              }),
              tags: ['odin-task', 'htn-planned', `task-mode-${taskMode}`],
              fields: {
                summary: goal,
                ...canonicalFields,
              },
            },
          });
          session.persistVault();
          rpcCtx.notifyResourceUpdated('odin://tasks/active');
          const createdView = normalizeTaskCardView(world.cards.get(nuid)!);
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Created Norn Task ${nuid} (${taskMode}, policy=${commitPolicy}, ${steps.length} HTN steps): "${goal}"`,
            {
              ok: true,
              action: 'task_create',
              taskNuid: nuid,
              goal,
              batchId,
              task: createdView,
            },
          );
        }

        let taskCard: CoreCardRecord | undefined;
        if (args.taskNuid) {
          const taskRes = session.resolveVisibleCardRefDetailed(args.taskNuid, eff.observer, eff.role);
          if (isKvasirRefFailure(taskRes)) {
            return formatKvasirRefError(taskRes, args.taskNuid, {
              action: 'task_step',
              error: 'task_not_found',
            });
          }
          taskCard = taskRes.card;
        } else {
          taskCard = [...world.cards.values()].find((c) => isTaskCardRecord(c));
        }
        if (!taskCard || !isTaskCardRecord(taskCard)) {
          return makeToolResult('No active Norn task card found to step.', { ok: false, error: 'task_not_found' }, true);
        }

        const stepRes = session.stepTaskCard
          ? await session.stepTaskCard(taskCard.nuid, eff.observer, eff.role)
          : await executeHeadlessTaskStep(session, taskCard.nuid, eff.observer, eff.role);

        rpcCtx.notifyResourceUpdated('odin://tasks/active');
        if (!stepRes.ok) {
          return makeToolResult(
            `Task step failed: ${String(stepRes.error ?? 'unknown error')}`,
            { ok: false, action: 'task_step', taskNuid: taskCard.nuid, error: stepRes.error },
            true,
          );
        }
        const taskView = (stepRes.task as Record<string, unknown> | undefined) ?? normalizeTaskCardView(world.cards.get(taskCard.nuid)!);
        const execStep = String(stepRes.executedStep ?? taskView.currentStep ?? 'none');
        const nextStatus = String(taskView.status ?? stepRes.status ?? 'running');
        const slices = Number(taskView.slicesRun ?? 0);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Stepped Norn Task ${taskCard.nuid} step="${execStep}" status=${nextStatus} slices=${slices}` +
            (taskView.findingsSummary ? `\n// ${String(taskView.findingsSummary)}` : '') +
            (taskView.blockReason ? `\n// Block: ${String(taskView.blockReason)}` : ''),
          {
            ok: true,
            action: 'task_step',
            taskNuid: taskCard.nuid,
            executedStep: execStep,
            status: nextStatus,
            steps: slices,
            committedOps: stepRes.committedOps ?? 0,
            batchId: stepRes.batchId ?? null,
            pausedByBrake: Boolean(stepRes.pausedByBrake),
            deferredByBrake: Boolean(stepRes.deferredByBrake),
            task: taskView,
          },
        );
      }

      const askedNornFocal = String(args.focalEntity ?? '').trim();
      let focalFromArg: CoreCardRecord | null = null;
      if (askedNornFocal) {
        const focalRes = session.resolveVisibleCardRefDetailed(askedNornFocal, eff.observer, eff.role);
        if (isKvasirRefFailure(focalRes)) {
          return formatKvasirRefError(focalRes, askedNornFocal, { action: args.action });
        }
        focalFromArg = focalRes.card;
      }
      const focal =
        focalFromArg ??
        engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .find((c) => c.nuid !== ROOT_ANCHOR_NUID);

      const drives = createCoreDrives(args.drives ?? { curiosity: 750, safety: 500 });
      const facts: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(focal?.fields ?? {})) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') facts[k] = v;
      }
      const plan = planCoreNarrativeFromDrives({
        entityId: focal?.nuid ?? ROOT_ANCHOR_NUID,
        drives,
        componentsPresent: new Set<string>(),
        facts,
        cycle: {
          contractVersion: 1,
          id: 'mcp-norn-plan',
          index: Math.max(1, world.tick),
          seed: 42,
          elapsedMs: 0,
        },
      });
      session.crucible.recordStep({
        tool: 'odin_norn',
        action: 'plan',
        observer: eff.observer,
        role: eff.role,
        deterministicOrganSolved: true,
        sourceText: `plan:${focal?.title ?? 'vault'}:${args.goal ?? 'curiosity'}`,
        targetLoreScriptV5: `// norn plan for ${focal?.title ?? 'root'}`,
        citedNuids: focal ? [focal.nuid] : [],
        tbdBefore: session.countVisibleTbds(eff.observer, eff.role),
        tbdAfter: session.countVisibleTbds(eff.observer, eff.role),
        rejectReason: 'none',
      });
      const pr = plan.planResult;
      const stepIds = pr && 'plan' in pr ? pr.plan.steps.map((s) => s.actionId) : [];
      const selectedDrive = plan.driveSelection?.selected?.driveId ?? 'curiosity';
      const selectedGoal = plan.selectedGoal?.id ?? (args.goal || 'explore_frontier');
      const noStepsNote = pr && 'failure' in pr
        ? `none (${pr.failure.reason}; add @ACT / goal predicates)`
        : 'none (add @ACT / goal predicates)';
      return makeToolResult(
        `@RUNE_CONTEXT 1\n// Norn GOAP Plan for "${focal?.title ?? 'Vault'}" (${focal?.nuid ?? ROOT_ANCHOR_NUID})\n` +
          `selectedDrive=${selectedDrive} goal=${selectedGoal}\n` +
          `steps (${stepIds.length}): ${stepIds.join(' -> ') || noStepsNote}`,
        { ok: true, action: 'plan', focalNuid: focal?.nuid ?? ROOT_ANCHOR_NUID, plan },
      );
    },
  };

  // 7. ODIN_VALKYRIE — Speculative @workspace/swarm Forks, 6-Valkyrie Hypothesis Tournament & Freya Promotion
  const valkyrieSchema = z.object({
    action: z
      .enum(['branch', 'tournament', 'promote', 'do_calculus', 'job_status', 'job_list', 'job_cancel'])
      .default('tournament')
      .describe('Scoped Valkyrie fork, 6-Valkyrie Tournament, Pearl do-calculus ACE, Freya promotion, or job control.'),
    focalEntity: z.string().optional().describe('Focal card title or NUID.'),
    targetEntity: z.string().optional(),
    treatmentField: z.string().optional(),
    outcomeField: z.string().optional(),
    goal: z.string().optional().describe('Investigation question or goal for the 6-Valkyrie Hypothesis Tournament.'),
    background: z.boolean().optional().describe('Run tournament asynchronously and return jobId immediately (default true when vault > 1500 cards).'),
    jobId: z.string().optional().describe('Background job ID for job_status or job_cancel.'),
    maxScopeCards: z.number().int().min(10).max(500).optional().describe('Max pre-scoped cards on large vaults (default 120).'),
    candidateWrites: z
      .array(
        z.object({
          branchName: z.string(),
          targetNuid: z.string().optional(),
          title: z.string().optional(),
          summary: z.string().optional(),
          fields: z.record(z.unknown()).optional(),
        }),
      )
      .optional()
      .describe('Competing candidate branch edits to score in isolated copy-on-write forks before touching canon.'),
    batchId: z.string().optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinValkyrie: McpToolDefinition<typeof valkyrieSchema> = {
    name: 'odin_valkyrie',
    title: 'Odin Valkyries — Speculative Branches & Hypothesis Tournament',
    description:
      'Spawn disposable copy-on-write Valkyrie branches (Freya, Skuld, Sigrún, Brynhildr, Róta, Eir) and 6-Valkyrie Hypothesis Tournaments without mutating main canon; supports non-blocking background jobs on large vaults and Freya single-batchId promotion.',
    schema: valkyrieSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    _meta: { ui: { resourceUri: HLIDSKJALF_UI_URI } },
    handler: (args, rpcCtx) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const tbdBefore = session.countVisibleTbds(eff.observer, eff.role);

      if (args.action === 'job_list') {
        const list = session.jobs.listJobs().filter((j) => j.kind === 'valkyrie_tournament');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Valkyrie Background Jobs (${list.length})\n` +
            (list.map((j) => `- ${j.id} [${j.status}] ${j.progress}`).join('\n') || '// none'),
          { ok: true, action: 'job_list', jobs: list },
        );
      }

      if (args.action === 'job_cancel') {
        const rec = args.jobId ? session.jobs.cancelJob(args.jobId) : null;
        if (!rec) return makeToolResult(`Job "${args.jobId ?? ''}" not found.`, { ok: false, error: 'job_not_found' }, true);
        return makeToolResult(`@RUNE_CONTEXT 1\n// Cancelled job ${rec.id} (status=${rec.status})`, { ok: true, action: 'job_cancel', job: rec });
      }

      if (args.action === 'job_status') {
        const rec = args.jobId ? session.jobs.getStatus(args.jobId) : null;
        if (!rec) return makeToolResult(`Job "${args.jobId ?? ''}" not found.`, { ok: false, error: 'job_not_found' }, true);
        if (rec.status === 'completed' && rec.resultText) {
          return makeToolResult(rec.resultText, { ok: true, action: 'job_status', job: rec, ...(rec.resultData ?? {}) });
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Job ${rec.id}: status=${rec.status} progress="${rec.progress}"${rec.error ? ` error="${rec.error}"` : ''}`,
          { ok: rec.status !== 'failed', action: 'job_status', job: rec },
          rec.status === 'failed',
        );
      }

      if (args.action === 'do_calculus') {
        const treatmentRef = String(args.focalEntity ?? '').trim();
        if (!treatmentRef) {
          return makeToolResult('Provide "focalEntity" (treatment card) for do_calculus.', { ok: false, error: 'missing_treatment' }, true);
        }
        const out = runValkyrieDoCalculusAce(session, {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
          treatmentRef,
          outcomeRef: args.targetEntity,
          treatmentField: args.treatmentField,
          outcomeField: args.outcomeField,
          trials: 1,
        });
        if (isValkyrieDoCalculusFailure(out)) {
          if (out.mcpError) return out.mcpError;
          return makeToolResult(`do_calculus failed: ${out.error}`, { ok: false, error: out.error }, true);
        }
        const r = out.result;
        session.crucible.recordStep({
          tool: 'odin_valkyrie',
          action: 'do_calculus',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: `do(${treatmentRef}) -> ${args.targetEntity ?? treatmentRef}`,
          targetLoreScriptV5: `// ACE=${r.aceMilli}m dir=${r.direction}`,
          citedNuids: [],
          tbdBefore: 0,
          tbdAfter: 0,
          rejectReason: 'none',
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Pearl do-Calculus ACE (Valkyrie=${out.valkyrieSquad.join('/')} | canonUnmutated=true): do(${out.treatmentTitle}) -> ${out.outcomeTitle} | E[Y|do=1]=${r.expectedDo1Milli}m E[Y|do=0]=${r.expectedDo0Milli}m ACE=${r.aceMilli}m (${r.direction}) blockedByHeimdall=${r.blockedByHeimdall}`,
          {
            ok: true,
            action: 'do_calculus',
            canonUnmutated: out.canonUnmutated,
            valkyrieSquad: out.valkyrieSquad,
            treatmentTitle: out.treatmentTitle,
            outcomeTitle: out.outcomeTitle,
            result: r,
          },
        );
      }

      if (args.action === 'tournament') {
        const goalText = String(args.goal ?? args.focalEntity ?? 'Evaluate leading hypotheses across visible vault').trim();
        const maxScope = args.maxScopeCards ?? 120;

        const askedTourneyFocal = String(args.focalEntity ?? '').trim();
        let tournamentFocalNuid: string | undefined;
        if (askedTourneyFocal) {
          const focalRes = session.resolveVisibleCardRefDetailed(askedTourneyFocal, eff.observer, eff.role);
          if (isKvasirRefFailure(focalRes)) {
            return formatKvasirRefError(focalRes, askedTourneyFocal, { action: 'tournament' });
          }
          tournamentFocalNuid = focalRes.card.nuid;
        }
        const resolvedCandidateTargets = new Map<number, CoreCardRecord>();
        for (let i = 0; i < (args.candidateWrites ?? []).length; i += 1) {
          const cw = args.candidateWrites![i];
          if (!cw.targetNuid) continue;
          const tRes = session.resolveVisibleCardRefDetailed(cw.targetNuid, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(tRes)) {
            return formatKvasirRefError(tRes, cw.targetNuid, { action: 'tournament' });
          }
          if (tRes.ok) resolvedCandidateTargets.set(i, tRes.card);
        }

        const runTournamentTask = () => {
          let scopedCardNuids: string[] | undefined;
          if (world.cards.size > 200 || args.maxScopeCards !== undefined) {
            const scoped = new Set<string>();
            const adj = getWorldAdjacencyIndex(world);
            const qLow = goalText.toLowerCase();
            for (const c of world.cards.values()) {
              if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) continue;
              if (c.title.toLowerCase().includes(qLow) || qLow.includes(c.title.toLowerCase())) {
                scoped.add(c.nuid);
                if (scoped.size >= Math.floor(maxScope / 2)) break;
              }
            }
            for (const hit of session.getGeriFrekiIndex().search(goalText, Math.min(60, maxScope))) {
              scoped.add(hit.nuid);
              for (const l of [...(adj.out.get(hit.nuid) ?? []), ...(adj.inc.get(hit.nuid) ?? [])].slice(0, 4)) {
                scoped.add(l.sourceNuid);
                scoped.add(l.targetNuid);
                if (scoped.size >= maxScope) break;
              }
              if (scoped.size >= maxScope) break;
            }
            if (scoped.size > 0) scopedCardNuids = Array.from(scoped).slice(0, maxScope);
          }

          const fallbackSourceNuid =
            tournamentFocalNuid ??
            scopedCardNuids?.[0] ??
            engine.queries.card.list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator }).find((c) => c.nuid !== ROOT_ANCHOR_NUID)?.nuid;
          const extraCandidates = (args.candidateWrites ?? []).flatMap((cw, idx) => {
            const targetCard = cw.targetNuid
              ? (resolvedCandidateTargets.get(idx) ?? null)
              : fallbackSourceNuid
                ? session.findVisibleCardByRef(fallbackSourceNuid, eff.observer, eff.role)
                : null;
            const sourceNuid = targetCard?.nuid ?? fallbackSourceNuid;
            if (!sourceNuid) return [];
            const trimmedBranch = cw.branchName.trim();
            const subjectTitle = cw.title ?? (trimmedBranch || targetCard?.title || cw.branchName);
            return [{
              sourceCardNuid: sourceNuid,
              subjectTitle,
              objectTitle: targetCard?.title ?? subjectTitle,
              predicate: cw.branchName.replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase() || 'supports',
              reason: cw.summary ?? `Candidate hypothesis: ${cw.branchName}`,
              polarity: 'positive' as const,
            }];
          });

          const tourney = runHypothesisTournament(engine, {
            worldId,
            goalText,
            observer: eff.observer,
            role: eff.role,
            lexicon: session.getLexicon(),
            ...(scopedCardNuids ? { scopedCardNuids } : {}),
            ...(extraCandidates.length > 0 ? { extraCandidates } : {}),
          });
          const isAmbiguous = Boolean(tourney.ambiguityReport);
          const topHypothesis = isAmbiguous ? null : (tourney.ranked[0] ?? null);
          session.crucible.recordStep({
            tool: 'odin_valkyrie',
            action: 'tournament',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: goalText,
            targetLoreScriptV5: `// 6-Valkyrie Tournament: ${goalText.slice(0, 80)}`,
            citedNuids: [],
            tbdBefore,
            tbdAfter: tbdBefore,
            rejectReason: 'none',
          });
          const rankedLines = tourney.ranked.slice(0, 6).map(
            (r, i) =>
              `  #${i + 1} [${r.commitTier}, conf=${r.confidenceMilli}m, score=${r.score}] ${r.hypothesis.claimText} (supports=${r.supports.length}, contra=${r.contradictions.length})`,
          );
          const text = [
            `@RUNE_CONTEXT 1\n// 6-Valkyrie Hypothesis Tournament (canonUnmutated=${tourney.mainCanonHashBefore === tourney.mainCanonHashAfter}, scoped=${scopedCardNuids?.length ?? world.cards.size} cards)`,
            `goal: "${goalText}"`,
            ...(tourney.ambiguityReport ? [`// Ambiguity: ${tourney.ambiguityReport}`] : []),
            ...(rankedLines.length > 0 ? ['// Ranked Hypotheses:', ...rankedLines] : ['// Ranked Hypotheses: none found in scope']),
            ...(tourney.openGaps.length > 0 ? [`// Open Gaps (${tourney.openGaps.length}): ${tourney.openGaps.slice(0, 5).join(' ; ')}`] : []),
          ].join('\n');
          return {
            text,
            data: {
              ok: true,
              action: 'tournament',
              canonUnmutated: tourney.mainCanonHashBefore === tourney.mainCanonHashAfter,
              topHypothesis,
              ambiguityReport: tourney.ambiguityReport,
              tiedTopLabels: tourney.tiedTopLabels,
              rankedCount: tourney.ranked.length,
              tournament: tourney,
            },
          };
        };

        const runAsync = args.background ?? world.cards.size > 1500;
        if (runAsync) {
          const job = session.jobs.enqueue('valkyrie_tournament', () => runTournamentTask());
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Started background 6-Valkyrie Hypothesis Tournament jobId="${job.id}" (status=${job.status}). Poll via odin_valkyrie({ action: "job_status", jobId: "${job.id}" }).`,
            { ok: true, action: 'tournament', status: job.status, jobId: job.id, background: true },
          );
        }

        const syncRes = runTournamentTask();
        return makeToolResult(syncRes.text, syncRes.data);
      }

      const askedValkFocal = String(args.focalEntity ?? '').trim();
      let valkFocalFromArg: CoreCardRecord | null = null;
      if (askedValkFocal) {
        const focalRes = session.resolveVisibleCardRefDetailed(askedValkFocal, eff.observer, eff.role);
        if (isKvasirRefFailure(focalRes)) {
          return formatKvasirRefError(focalRes, askedValkFocal, { action: args.action });
        }
        valkFocalFromArg = focalRes.card;
      }
      const focal =
        valkFocalFromArg ??
        engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .find((c) => c.nuid !== ROOT_ANCHOR_NUID);

      if (!focal) {
        return makeToolResult('Create or specify at least one visible focal card before branching.', { ok: false, error: 'no_focal_card' }, true);
      }

      if (!args.candidateWrites || args.candidateWrites.length === 0) {
        const dryFork = runValkyrieFork(engine, {
          forkId: `mcp-fork-${session.getWorld().tick + 1}`,
          worldId,
          focalNuid: focal.nuid,
          goalSummary: args.goal ?? `Audit ${focal.title}`,
          autoCanonicalizeOnPass: false,
          persistLessonsToMimir: false,
          planRound: () => ({
            strategies: [
              {
                branchId: 'skuld-audit-1',
                name: 'Skuld Read-Only Audit',
                actor: 'valkyrie:skuld',
                observer: eff.observer,
                role: eff.role,
                driveWeights: { curiosity: 750, safety: 800 },
                facts: {},
                candidateWrites: [],
              },
            ],
          }),
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Valkyrie dry-run fork on "${focal.title}" (${focal.nuid}) — main canon untouched`,
          { ok: true, action: 'branch', dryRun: true, fork: dryFork },
        );
      }

      const resolvedBranchTargets: string[] = [];
      for (const cw of args.candidateWrites) {
        if (!cw.targetNuid) {
          resolvedBranchTargets.push(focal.nuid);
          continue;
        }
        const tRes = session.resolveVisibleCardRefDetailed(cw.targetNuid, eff.observer, eff.role);
        if (isKvasirRefFailure(tRes)) {
          return formatKvasirRefError(tRes, cw.targetNuid, { action: args.action });
        }
        resolvedBranchTargets.push(tRes.card.nuid);
      }

      const strategies: SubAgentStrategy[] = args.candidateWrites.map((cw, idx) => ({
        branchId: `valk-br-${idx + 1}`,
        name: cw.branchName,
        actor: `valkyrie:skuld-${idx + 1}`,
        observer: eff.observer,
        role: eff.role,
        driveWeights: { curiosity: 800, safety: 700 },
        facts: {},
        candidateWrites: [
          {
            targetNuid: resolvedBranchTargets[idx],
            ...(cw.title ? { title: cw.title } : {}),
            ...(cw.fields ? { fields: cw.fields } : {}),
          },
        ],
      }));

      const swarmRes = runSpeculativeSwarm(engine, {
        worldId,
        focalNuid: focal.nuid,
        strategies,
        observer: eff.observer,
        role: eff.role,
      });

      let promotedBatchId: string | null = null;
      if (args.action === 'promote' && swarmRes.winner) {
        if (session.security.readOnly || !canDirectlyCommitCanon(eff.role, session.security.readOnly)) {
          return makeToolResult('[Heimdall Gate] Freya promotion requires writable clearance.', { ok: false, error: 'read_only' }, true);
        }
        if (swarmRes.winner.score.verdict === 'failed') {
          session.crucible.recordStep({
            tool: 'odin_valkyrie',
            action: 'promote',
            observer: eff.observer,
            role: eff.role,
            deterministicOrganSolved: true,
            sourceText: `promote:${swarmRes.winner.name}`,
            targetLoreScriptV5: `// rejected failed branch ${swarmRes.winner.branchId}`,
            citedNuids: [focal.nuid],
            tbdBefore,
            tbdAfter: tbdBefore,
            rejectReason: 'promise_violation',
          });
          return makeToolResult(
            `[Freya Arbiter Rejected] Winning branch "${swarmRes.winner.name}" had verdict="failed" and cannot touch canon.`,
            { ok: false, action: 'promote', verdict: 'failed' },
            true,
          );
        }
        promotedBatchId = args.batchId?.trim() || `freya-promote-${session.getWorld().tick + 1}`;
        cherryPickBranchToCanon(engine, swarmRes.winner, {
          worldId,
          actor: `freya:mcp:${eff.observer}`,
          batchId: promotedBatchId,
        });
        session.persistVault();
        rpcCtx.notifyResourceUpdated('odin://vault/summary');
      }

      session.crucible.recordStep({
        tool: 'odin_valkyrie',
        action: args.action,
        observer: eff.observer,
        role: eff.role,
        deterministicOrganSolved: true,
        sourceText: `valkyrie:${args.action}:${focal.title}`,
        targetLoreScriptV5: `// Freya winner=${swarmRes.winner?.name ?? 'none'}`,
        citedNuids: [focal.nuid],
        tbdBefore,
        tbdAfter: session.countVisibleTbds(eff.observer, eff.role),
        rejectReason: 'none',
      });

      return makeToolResult(
        `@RUNE_CONTEXT 1\n// Valkyrie Swarm (${swarmRes.branches.length} branches) -> Freya winner="${swarmRes.winner?.name ?? 'none'}" score=${swarmRes.winner?.score.totalScore ?? 0}${promotedBatchId ? ` PROMOTED batchId="${promotedBatchId}"` : ' (speculative only)'}`,
        {
          ok: true,
          action: args.action,
          focalNuid: focal.nuid,
          promotedBatchId,
          winnerBranchId: swarmRes.winner?.branchId ?? null,
          winnerName: swarmRes.winner?.name ?? null,
          winnerScore: swarmRes.winner?.score ?? null,
          marginOverRunnerUp: swarmRes.marginOverRunnerUp,
          branches: swarmRes.branches.map((b) => ({
            branchId: b.branchId,
            name: b.name,
            score: b.score,
            planSteps: b.planSteps,
          })),
        },
      );
    },
  };

  return [
    odinHuginn,
    odinMuninn,
    odinMimir,
    odinYggdrasil,
    odinLorescript,
    odinNorn,
    odinValkyrie,
  ];
}
