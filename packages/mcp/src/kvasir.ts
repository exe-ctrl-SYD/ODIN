// @target: /packages/mcp/src/kvasir.ts | @lang: typescript | @theory: Deterministic Human-First Entity Resolution & Heimdall Pre-Filtering
// @intent: Kvasir — resolve human-first card references (NUID, NUID alias, repo-relative file_path, exact title, symbol, alias, ASCII-folded, sub_anchor file::symbol, and path/qualified suffix) strictly over Heimdall-visible, non-cold-storage cards with fail-closed ambiguous_ref reporting.

import fs from 'node:fs';
import {
  CognitiveSymbolTable,
  NodeBoundaryTable,
  buildEpistemicWorldIndex,
  canCrossContainerEnvelopes,
  compareCodeUnit,
  defaultPermsForBoundaryState,
  filterCardForObserver,
  isAuthorUnfilteredRole,
  isColdStorageCard,
  listPantheonOrganAliases,
  matchPantheonEntryToModulePaths,
  PANTHEON_MANIFEST,
  resolveDeterministicParentContainerId,
  type ContainerSeamGrant,
  type CoreCardRecord,
  type CoreWorldState,
  type EpistemicWorldIndex,
  type FieldVisibility,
  type ReadObserverContext,
} from '@workspace/core';
import {
  loadCartridgeStackTree,
  type CartridgeStackTreeNode,
} from '@workspace/core-store-json';
import type { McpToolResult } from './protocol';

export const KVASIR_CODENAME = 'Kvasir';

export type KvasirMatchTier =
  | 'nuid'
  | 'nuid_alias'
  | 'file_path'
  | 'title_exact'
  | 'symbol_exact'
  | 'alias_exact'
  | 'folded_exact'
  | 'sub_anchor'
  | 'suffix';

export interface KvasirCandidateSummary {
  readonly nuid: string;
  readonly title: string;
  readonly sig: string;
  readonly filePath?: string;
  readonly matchedBy: KvasirMatchTier;
}

export interface KvasirResolutionOk {
  readonly ok: true;
  readonly card: CoreCardRecord;
  readonly matchedBy: KvasirMatchTier;
}

export interface KvasirResolutionNotFound {
  readonly ok: false;
  readonly error: 'not_found_or_inaccessible';
}

export interface KvasirResolutionAmbiguous {
  readonly ok: false;
  readonly error: 'ambiguous_ref';
  readonly candidates: readonly KvasirCandidateSummary[];
}

export type KvasirResolutionFailure = KvasirResolutionNotFound | KvasirResolutionAmbiguous;
export type KvasirResolutionResult = KvasirResolutionOk | KvasirResolutionFailure;

export function isKvasirRefFailure(res: KvasirResolutionResult): res is KvasirResolutionFailure {
  return !res.ok;
}

export function isKvasirRefAmbiguous(res: KvasirResolutionResult): res is KvasirResolutionAmbiguous {
  return !res.ok && (res as KvasirResolutionFailure).error === 'ambiguous_ref';
}

export interface ContainerEnvelopeContext {
  readonly symbols: CognitiveSymbolTable;
  readonly boundaries: NodeBoundaryTable;
}

/**
 * Builds a deterministic `CognitiveSymbolTable` + `NodeBoundaryTable` covering
 * mounted Wave D `CartridgeStackTreeNode` trees (`loadCartridgeStackTree`),
 * world cards (`resolveDeterministicParentContainerId` + `card.boundary`), and
 * explicit clearance-checked `ContainerSeamGrant` seams.
 * Missing cartridge directories are skipped; cyclic manifests fail closed with
 * `CARTRIDGE_CONTAINER_CYCLE`.
 */
export function buildContainerEnvelopeContext(
  world: CoreWorldState,
  options: {
    readonly cartridgeDirs?: readonly string[];
    readonly cartridgeTrees?: readonly CartridgeStackTreeNode[];
    readonly seams?: readonly ContainerSeamGrant[];
  } = {},
): ContainerEnvelopeContext {
  const symbols = new CognitiveSymbolTable();
  const boundaries = new NodeBoundaryTable();
  const explicitBoundaries = new Set<number>();
  const pendingParents: Array<{ childId: number; parentId: number }> = [];

  const registerCartridgeNode = (node: CartridgeStackTreeNode): void => {
    const cid = symbols.internEntity(node.containerId);
    boundaries.setBoundary(cid, {
      state: 'open',
      ...defaultPermsForBoundaryState('open'),
      clearance: 'public',
    });
    explicitBoundaries.add(cid);
    if (node.parentContainerId) {
      pendingParents.push({
        childId: cid,
        parentId: symbols.internEntity(node.parentContainerId),
      });
    }
    for (const box of node.boxes ?? []) {
      const bid = symbols.internEntity(box.id);
      boundaries.setBoundary(bid, box.boundary ?? {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'public',
      });
      explicitBoundaries.add(bid);
      if (box.parentContainerId) {
        pendingParents.push({
          childId: bid,
          parentId: symbols.internEntity(box.parentContainerId),
        });
      }
      for (const nuid of box.childCardNuids ?? []) {
        const kid = symbols.internEntity(nuid);
        pendingParents.push({ childId: kid, parentId: bid });
      }
    }
    for (const child of node.children ?? []) {
      registerCartridgeNode(child);
    }
  };

  for (const dir of options.cartridgeDirs ?? []) {
    if (!dir || !fs.existsSync(dir)) continue;
    registerCartridgeNode(loadCartridgeStackTree(dir));
  }
  for (const tree of options.cartridgeTrees ?? []) {
    if (tree) registerCartridgeNode(tree);
  }

  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    const eid = symbols.internEntity(card.nuid);
    if (card.boundary) {
      boundaries.setBoundary(eid, card.boundary);
      explicitBoundaries.add(eid);
    } else if (!explicitBoundaries.has(eid)) {
      boundaries.setBoundary(eid, {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'public',
      });
      explicitBoundaries.add(eid);
    }
    const parentStr = card.parentContainerId ?? resolveDeterministicParentContainerId(card, null);
    if (parentStr && parentStr !== card.nuid) {
      pendingParents.push({
        childId: eid,
        parentId: symbols.internEntity(parentStr),
      });
    }
  }

  for (const edge of pendingParents) {
    boundaries.setParentContainer(edge.childId, edge.parentId);
  }

  for (const seam of options.seams ?? []) {
    if (!seam) continue;
    boundaries.registerEnvelopeSeam(
      symbols.internEntity(seam.fromContainerId),
      symbols.internEntity(seam.toContainerId),
      symbols.internEntity(seam.lcaContainerId),
      seam.clearance,
    );
  }

  return { symbols, boundaries };
}

export interface KvasirResolveOptions {
  readonly epistemicIndex?: EpistemicWorldIndex;
  readonly maxCandidates?: number;
  /** Defaults to false for non-creators; creators always see cold-storage cards. */
  readonly includeColdStorage?: boolean;
  readonly sourceContainerId?: string;
  readonly observerClearance?: FieldVisibility;
  readonly cartridgeDirs?: readonly string[];
  readonly cartridgeTrees?: readonly CartridgeStackTreeNode[];
  readonly seams?: readonly ContainerSeamGrant[];
  readonly envelopeContext?: ContainerEnvelopeContext;
}

/** Pure ASCII lowercase folding — immune to locale-specific rules (e.g. Turkish tr_TR I -> dotless i). */
export function toAsciiLower(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    out += ch >= 65 && ch <= 90 ? String.fromCharCode(ch + 32) : input[i];
  }
  return out;
}

/** Normalize repository-relative paths (`\` -> `/`, strip leading `./` and leading `/`). */
export function normalizeRepoPath(raw: string): string {
  let s = raw.trim().replace(/\\/g, '/');
  while (s.startsWith('./')) s = s.slice(2);
  while (s.startsWith('/')) s = s.slice(1);
  return s;
}

function readCardAliases(card: CoreCardRecord): string[] {
  const raw = card.fields?.aliases ?? card.fields?.cpt_synonyms;
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      const s = String(item ?? '').trim();
      if (s) out.push(s);
    }
    return out;
  }
  if (typeof raw === 'string' && raw.length > 0) {
    return raw
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function readCardFilePath(card: CoreCardRecord): string {
  const fp = card.fields?.file_path;
  if (typeof fp === 'string' && fp.trim()) return fp.trim();
  const sf = card.fields?.source_file;
  if (typeof sf === 'string' && sf.trim()) return sf.trim();
  return '';
}

function readCardSymbolNames(card: CoreCardRecord): string[] {
  const out: string[] = [];
  const sym = card.fields?.symbol_name;
  if (typeof sym === 'string' && sym.trim()) out.push(sym.trim());
  const qname = card.fields?.qualified_name;
  if (typeof qname === 'string' && qname.trim()) out.push(qname.trim());
  return out;
}

function splitSubAnchor(trimmed: string): { lhs: string; rhs: string } | null {
  const doubleColon = trimmed.lastIndexOf('::');
  if (doubleColon > 0 && doubleColon + 2 < trimmed.length) {
    const lhs = trimmed.slice(0, doubleColon).trim();
    const rhs = trimmed.slice(doubleColon + 2).trim();
    if (lhs && rhs) return { lhs, rhs };
  }
  const singleColon = trimmed.lastIndexOf(':');
  // Avoid splitting Windows drive prefixes like "C:\foo" or "C:/foo".
  if (singleColon > 1 && singleColon + 1 < trimmed.length) {
    const nextCh = trimmed[singleColon + 1];
    if (nextCh !== '/' && nextCh !== '\\') {
      const lhs = trimmed.slice(0, singleColon).trim();
      const rhs = trimmed.slice(singleColon + 1).trim();
      if (lhs && rhs) return { lhs, rhs };
    }
  }
  return null;
}

function pushUnique(map: Map<string, CoreCardRecord>, card: CoreCardRecord): void {
  if (!map.has(card.nuid)) {
    map.set(card.nuid, card);
  }
}

function toCandidateSummary(card: CoreCardRecord, matchedBy: KvasirMatchTier): KvasirCandidateSummary {
  const fp = readCardFilePath(card);
  return {
    nuid: card.nuid,
    title: card.title,
    sig: String(card.sig || card.type || 'CPT').trim().toUpperCase(),
    ...(fp ? { filePath: normalizeRepoPath(fp) } : {}),
    matchedBy,
  };
}

function finalizeTier(
  bucket: Map<string, CoreCardRecord>,
  matchedBy: KvasirMatchTier,
  maxCandidates: number,
): KvasirResolutionResult | null {
  if (bucket.size === 0) return null;
  if (bucket.size === 1) {
    const only = bucket.values().next().value as CoreCardRecord;
    return { ok: true, card: only, matchedBy };
  }
  const sorted = Array.from(bucket.values()).sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
  return {
    ok: false,
    error: 'ambiguous_ref',
    candidates: sorted.slice(0, maxCandidates).map((c) => toCandidateSummary(c, matchedBy)),
  };
}

/**
 * Resolve a caller-supplied card reference strictly over Heimdall-visible cards.
 *
 * Pre-filter invariant: every candidate must pass `filterCardForObserver(..., epIdx)`
 * and (for non-creators unless `includeColdStorage`) `!isColdStorageCard(card)` BEFORE
 * entering any tier bucket, so sealed or cold cards can never shadow visible cards or
 * leak into `ambiguous_ref` candidate lists.
 */
export function kvasirResolveCardRef(
  world: CoreWorldState,
  rawRef: string,
  obsCtx: ReadObserverContext,
  options: KvasirResolveOptions = {},
): KvasirResolutionResult {
  const trimmed = String(rawRef ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'not_found_or_inaccessible' };
  }

  const maxCandidates = Math.max(1, Math.min(20, options.maxCandidates ?? 5));
  const includeCold = obsCtx.role === 'creator' || Boolean(options.includeColdStorage);
  const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
  let cachedEpIdx: EpistemicWorldIndex | undefined = options.epistemicIndex;
  const getEpIdx = (): EpistemicWorldIndex | undefined => {
    if (authorUnfiltered) return undefined;
    if (!cachedEpIdx) cachedEpIdx = buildEpistemicWorldIndex(world);
    return cachedEpIdx;
  };
  const needsEnvelopeCheck =
    !authorUnfiltered &&
    typeof options.sourceContainerId === 'string' &&
    options.sourceContainerId.trim().length > 0;
  const envCtx = needsEnvelopeCheck
    ? (options.envelopeContext ??
      buildContainerEnvelopeContext(world, {
        cartridgeDirs: options.cartridgeDirs,
        cartridgeTrees: options.cartridgeTrees,
        seams: options.seams,
      }))
    : undefined;
  const effClearance: FieldVisibility = options.observerClearance ?? 'public';
  const sourceEntityId =
    needsEnvelopeCheck && envCtx
      ? envCtx.symbols.internEntity(options.sourceContainerId!.trim())
      : -1;

  const visibleOrNull = (raw: CoreCardRecord | undefined): CoreCardRecord | null => {
    if (!raw || raw.deleted) return null;
    if (!includeCold && isColdStorageCard(raw)) return null;
    const filtered = filterCardForObserver(world, raw, obsCtx, getEpIdx());
    if (!filtered) return null;
    if (needsEnvelopeCheck && envCtx && sourceEntityId >= 0) {
      const targetEntityId = envCtx.symbols.getEntityId(filtered.nuid);
      if (
        targetEntityId >= 0 &&
        !canCrossContainerEnvelopes(sourceEntityId, targetEntityId, envCtx.boundaries, {
          observerClearance: effClearance,
        }).allowed
      ) {
        return null;
      }
    }
    return filtered;
  };

  // Tier 1: Exact NUID and world.nuidAliases (preserving exact internal identity lookups).
  const direct = visibleOrNull(world.cards.get(trimmed));
  if (direct) {
    return { ok: true, card: direct, matchedBy: 'nuid' };
  }
  const aliasRec = world.nuidAliases.get(trimmed);
  if (aliasRec) {
    const aliasTarget = visibleOrNull(world.cards.get(aliasRec.targetNuid));
    if (aliasTarget) {
      return { ok: true, card: aliasTarget, matchedBy: 'nuid_alias' };
    }
  }

  // Prepare normalized needles once for single-pass tier bucketing.
  const normPathNeedle = normalizeRepoPath(trimmed);
  const normPathFold = toAsciiLower(normPathNeedle);
  const foldedNeedle = toAsciiLower(trimmed);
  const subAnchor = splitSubAnchor(trimmed);
  const subLhsPathFold = subAnchor ? toAsciiLower(normalizeRepoPath(subAnchor.lhs)) : '';
  const subLhsFold = subAnchor ? toAsciiLower(subAnchor.lhs) : '';
  const subRhsFold = subAnchor ? toAsciiLower(subAnchor.rhs) : '';
  const allowSuffix = normPathFold.length >= 2;
  const allowQualifiedSuffix = allowSuffix && !normPathFold.includes('/');

  const fileCardPathBucket = new Map<string, CoreCardRecord>();
  const symbolFilePathBucket = new Map<string, CoreCardRecord>();
  const titleExactBucket = new Map<string, CoreCardRecord>();
  const symbolExactBucket = new Map<string, CoreCardRecord>();
  const aliasExactBucket = new Map<string, CoreCardRecord>();
  const foldedFileCardPathBucket = new Map<string, CoreCardRecord>();
  const foldedExactBucket = new Map<string, CoreCardRecord>();
  const subAnchorBucket = new Map<string, CoreCardRecord>();
  const fileCardSuffixBucket = new Map<string, CoreCardRecord>();
  const suffixBucket = new Map<string, CoreCardRecord>();

  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted) continue;

    const rawFilePath = readCardFilePath(raw);
    const normFilePath = rawFilePath ? normalizeRepoPath(rawFilePath) : '';
    const normFilePathFold = normFilePath ? toAsciiLower(normFilePath) : '';
    const titleTrim = typeof raw.title === 'string' ? raw.title.trim() : '';
    const titleFold = toAsciiLower(titleTrim);
    const symbols = readCardSymbolNames(raw);
    const isFileLevel = symbols.length === 0;
    const aliases = readCardAliases(raw);

    let matchedTier: KvasirMatchTier | null = null;
    let foldedFilePathHit = false;
    let pathSuffixHit = false;

    if (normFilePath && normFilePath === normPathNeedle) {
      matchedTier = 'file_path';
    } else if (titleTrim === trimmed) {
      matchedTier = 'title_exact';
    } else if (symbols.some((s) => s === trimmed)) {
      matchedTier = 'symbol_exact';
    } else if (aliases.some((a) => a === trimmed)) {
      matchedTier = 'alias_exact';
    } else if (normFilePathFold && normFilePathFold === normPathFold) {
      matchedTier = 'folded_exact';
      foldedFilePathHit = true;
    } else if (
      titleFold === foldedNeedle ||
      symbols.some((s) => toAsciiLower(s) === foldedNeedle) ||
      aliases.some((a) => toAsciiLower(a) === foldedNeedle)
    ) {
      matchedTier = 'folded_exact';
    } else if (subAnchor) {
      const sourceDocFold =
        typeof raw.fields?.source_doc === 'string'
          ? toAsciiLower(normalizeRepoPath(raw.fields.source_doc))
          : '';
      const lhsMatches =
        (normFilePathFold &&
          (normFilePathFold === subLhsPathFold || normFilePathFold.endsWith(`/${subLhsPathFold}`))) ||
        titleFold === subLhsFold ||
        (sourceDocFold && sourceDocFold === subLhsPathFold) ||
        symbols.some((s) => {
          const sf = toAsciiLower(s);
          return sf.startsWith(`${subLhsFold}::`) || sf.startsWith(`${subLhsFold}.`);
        });
      if (lhsMatches) {
        const rhsMatches =
          titleFold === subRhsFold ||
          symbols.some((s) => {
            const sf = toAsciiLower(s);
            return sf === subRhsFold || sf.endsWith(`::${subRhsFold}`) || sf.endsWith(`.${subRhsFold}`);
          }) ||
          aliases.some((a) => toAsciiLower(a) === subRhsFold);
        if (rhsMatches) {
          matchedTier = 'sub_anchor';
        }
      }
    }

    if (!matchedTier && allowSuffix) {
      pathSuffixHit =
        Boolean(normFilePathFold) && normFilePathFold.endsWith(`/${normPathFold}`);
      const qualSuffixMatch =
        allowQualifiedSuffix &&
        (titleFold.endsWith(`::${normPathFold}`) ||
          titleFold.endsWith(`.${normPathFold}`) ||
          symbols.some((s) => {
            const sf = toAsciiLower(s);
            return sf.endsWith(`::${normPathFold}`) || sf.endsWith(`.${normPathFold}`);
          }));
      if (pathSuffixHit || qualSuffixMatch) {
        matchedTier = 'suffix';
      }
    }

    if (!matchedTier) continue;

    // Pre-filter gate: sealed, unauthorized, or non-creator cold-storage cards NEVER enter buckets.
    const vis = visibleOrNull(raw);
    if (!vis) continue;

    if (matchedTier === 'file_path') {
      pushUnique(isFileLevel ? fileCardPathBucket : symbolFilePathBucket, vis);
    } else if (matchedTier === 'title_exact') pushUnique(titleExactBucket, vis);
    else if (matchedTier === 'symbol_exact') pushUnique(symbolExactBucket, vis);
    else if (matchedTier === 'alias_exact') pushUnique(aliasExactBucket, vis);
    else if (matchedTier === 'folded_exact') {
      pushUnique(foldedFilePathHit && isFileLevel ? foldedFileCardPathBucket : foldedExactBucket, vis);
    } else if (matchedTier === 'sub_anchor') pushUnique(subAnchorBucket, vis);
    else if (matchedTier === 'suffix') {
      pushUnique(pathSuffixHit && isFileLevel ? fileCardSuffixBucket : suffixBucket, vis);
    }
  }

  const tierHit =
    finalizeTier(fileCardPathBucket, 'file_path', maxCandidates) ??
    finalizeTier(symbolFilePathBucket, 'file_path', maxCandidates) ??
    finalizeTier(titleExactBucket, 'title_exact', maxCandidates) ??
    finalizeTier(symbolExactBucket, 'symbol_exact', maxCandidates) ??
    finalizeTier(aliasExactBucket, 'alias_exact', maxCandidates) ??
    finalizeTier(foldedFileCardPathBucket, 'folded_exact', maxCandidates) ??
    finalizeTier(foldedExactBucket, 'folded_exact', maxCandidates) ??
    finalizeTier(subAnchorBucket, 'sub_anchor', maxCandidates) ??
    finalizeTier(fileCardSuffixBucket, 'suffix', maxCandidates) ??
    finalizeTier(suffixBucket, 'suffix', maxCandidates);
  if (tierHit) return tierHit;

  const pantheonHit = resolvePantheonOrganRef(world, trimmed, visibleOrNull, maxCandidates);
  if (pantheonHit) return pantheonHit;

  return {
    ok: false,
    error: 'not_found_or_inaccessible',
  };
}

function resolvePantheonOrganRef(
  world: CoreWorldState,
  rawRef: string,
  visibleOrNull: (raw: CoreCardRecord | undefined) => CoreCardRecord | null,
  maxCandidates: number,
): KvasirResolutionResult | null {
  const foldedNeedle = toAsciiLower(rawRef);
  let matchedEntry: (typeof PANTHEON_MANIFEST)[number] | undefined;
  for (const entry of PANTHEON_MANIFEST) {
    const aliases = listPantheonOrganAliases(entry);
    if (aliases.some((a) => a === rawRef || toAsciiLower(a) === foldedNeedle)) {
      matchedEntry = entry;
      break;
    }
  }
  if (!matchedEntry) return null;

  const modulePaths: string[] = [];
  const cardsByPath = new Map<string, CoreCardRecord>();
  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted) continue;
    const sig = String(raw.sig || raw.type || '').trim().toUpperCase();
    if (sig !== 'MOD') continue;
    const fp = readCardFilePath(raw);
    if (!fp) continue;
    const norm = normalizeRepoPath(fp);
    modulePaths.push(norm);
    if (!cardsByPath.has(norm)) cardsByPath.set(norm, raw);
  }
  const hits = matchPantheonEntryToModulePaths(matchedEntry, modulePaths);
  const bucket = new Map<string, CoreCardRecord>();
  for (const hit of hits) {
    const vis = visibleOrNull(cardsByPath.get(hit));
    if (vis) pushUnique(bucket, vis);
  }
  return finalizeTier(bucket, 'alias_exact', maxCandidates);
}

/**
 * Format a failed `RefResolutionResult` into an MCP tool result.
 * Opaque misses never reveal whether a sealed or cold-storage card exists.
 */
export function formatKvasirRefError(
  res: KvasirResolutionFailure,
  rawRef: string,
  extra: Record<string, unknown> = {},
): McpToolResult {
  if (res.error === 'ambiguous_ref') {
    const lines = res.candidates.map((c, idx) => {
      const loc = c.filePath ? ` file=${c.filePath}` : '';
      return `  ${idx + 1}. "${c.title}" (${c.nuid}) [${c.sig}]${loc} match=${c.matchedBy}`;
    });
    const text = [
      `[Heimdall / Kvasir] Ambiguous reference "${rawRef}" matched multiple visible cards. Re-call with an explicit NUID or file::symbol:`,
      ...lines,
    ].join('\n');
    return {
      content: [{ type: 'text', text }],
      structuredContent: {
        ...extra,
        ok: false,
        error: 'ambiguous_ref',
        ref: rawRef,
        candidates: res.candidates,
      },
      isError: true,
    };
  }

  const opaqueError = typeof extra.error === 'string' ? extra.error : 'not_found_or_inaccessible';
  return {
    content: [
      {
        type: 'text',
        text: `[Heimdall / Kvasir] Card "${rawRef}" not found or inaccessible.`,
      },
    ],
    structuredContent: {
      ...extra,
      ok: false,
      error: opaqueError,
      ref: rawRef,
    },
    isError: true,
  };
}
