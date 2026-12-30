// @target: /packages/core-store-json/src/subsystemCartridges.ts [new file] | @lang: typescript | @theory: Cold-by-Default Multi-Subsystem Cartridges & Demand-Paged ROM Working Sets
// @intent: Compile independent repository subsystems into seal-sharded Urðarbrunnr ROM cartridges with compact JSON catalogs, enabling 0-RAM cold discovery, cross-cartridge boundary analysis (ksym/Kconfig/shared headers), pread symbol/file lookup with Heimdall shard isolation, and bounded RAM hydrate/evict cycles under the 96 MB heap profile.

import fs from 'node:fs';
import path from 'node:path';
import {
  compareCodeUnit,
  type CoreCardRecord,
  type CoreLinkRecord,
  type CoreWorldState,
  type ObserverRole,
} from '@workspace/core';
import {
  CartridgeConsole,
  SealShardedRomReader,
  allowedShardsForRole,
  classifyCardRomShard,
  compileSealShardedRom,
  type RomShardName,
} from './cartridgeRomVault.js';
import { writeFileAtomicWithRetry } from './organStateStore.js';
import { analyzeCrossServiceSeams, toAsciiLower } from './vorCrossServiceSeams.js';
import { indexRepositoryWithVor } from './vorIndexer.js';

export const SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME = 'cartridge-catalog.json';
const SAFE_SUBSYSTEM_ID_RE = /^[A-Za-z0-9._-]+$/;
const MAX_UNRESOLVED_CALL_KSYMS = 256;

export interface SubsystemCartridgeFileEntry {
  readonly filePath: string;
  readonly nuid: string;
  readonly shard: RomShardName;
  readonly symbolsTruncated?: boolean;
  readonly symbolsKept?: number;
  readonly symbolsSeen?: number;
  readonly seamsTruncated?: boolean;
  readonly seamsKept?: number;
  readonly seamsSeen?: number;
}

export interface SubsystemCartridgeSymbolEntry {
  readonly nuid: string;
  readonly filePath: string;
  readonly shard: RomShardName;
}

export interface SubsystemCartridgeCatalog {
  readonly version: 1;
  readonly subsystemId: string;
  readonly scope: string;
  readonly includeRoots: readonly string[];
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly linkCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly shardBytes: Record<RomShardName, number>;
  readonly exportedKsyms: readonly string[];
  readonly consumedKsyms: readonly string[];
  readonly kconfigSymbols: readonly string[];
  readonly syscalls: readonly string[];
  readonly uapiEndpoints: readonly string[];
  readonly opsTables: readonly string[];
  readonly files: readonly SubsystemCartridgeFileEntry[];
  readonly symbols: Readonly<Record<string, readonly SubsystemCartridgeSymbolEntry[]>>;
  readonly indexStatus?: 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
  readonly symbolsTruncated?: boolean;
  readonly truncatedSymbolFilesCount?: number;
  readonly symbolsKept?: number;
  readonly symbolsSeen?: number;
  readonly consumedKsymsTruncated?: boolean;
  readonly consumedKsymsKept?: number;
  readonly consumedKsymsSeen?: number;
  readonly seamsTruncated?: boolean;
  readonly truncatedSeamFilesCount?: number;
  readonly seamsKept?: number;
  readonly seamsSeen?: number;
}

export interface CompileSubsystemCartridgeOptions {
  readonly repoRoot: string;
  readonly subsystemId: string;
  readonly outDir: string;
  readonly includeRoots?: readonly string[];
  readonly includeExcludedDirs?: readonly string[];
  readonly followIncludes?: boolean;
  readonly includeSearchPaths?: readonly string[];
  readonly sealedPaths?: readonly string[];
  readonly maxFiles?: number;
  readonly includeTests?: boolean;
  readonly scope?: string;
  readonly serviceBox?: string;
  readonly headerCacheDir?: string;
}

export interface SubsystemCartridgeBuildReport {
  readonly ok: true;
  readonly subsystemId: string;
  readonly romDir: string;
  readonly catalogPath: string;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly linkCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly shardBytes: Record<RomShardName, number>;
  readonly exportedKsymsCount: number;
  readonly kconfigCount: number;
  readonly heapUsedMb: number;
  readonly indexStatus: 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
  readonly symbolsTruncated: boolean;
  readonly truncatedSymbolFilesCount: number;
  readonly symbolsKept: number;
  readonly symbolsSeen: number;
  readonly consumedKsymsTruncated: boolean;
  readonly consumedKsymsKept: number;
  readonly consumedKsymsSeen: number;
  readonly seamsTruncated: boolean;
  readonly truncatedSeamFilesCount: number;
  readonly seamsKept: number;
  readonly seamsSeen: number;
}

export interface SubsystemCartridgeBuildSpec {
  readonly subsystemId: string;
  readonly includeRoots: readonly string[];
  readonly scope?: string;
  readonly serviceBox?: string;
  readonly maxFiles?: number;
  readonly missingIncludeRoot?: string;
}

const BUILD_ALL_SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'ODIN' + '-sealed',
  '.next',
  '.turbo',
  'coverage',
  'target',
  'build',
  'out',
  'third_party',
  'vendor',
  'docs',
  'data',
  'assets',
  'public',
  'static',
  'tmp',
  'secrets',
  'credentials',
  '__pycache__',
  '.venv',
  'venv',
  '.pytest_cache',
  '.mypy_cache',
  'include',
]);

/**
 * Discovers deterministic subsystem cartridge build specs for a repository,
 * either from an explicit subsystem list or from top-level source directories.
 */
export function discoverCartridgeSubsystemSpecs(
  repoRoot: string,
  explicitIds?: readonly string[],
): SubsystemCartridgeBuildSpec[] {
  const resolvedRoot = path.resolve(repoRoot);
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Repository root does not exist or is not a directory: ${resolvedRoot}`);
  }
  const specs: SubsystemCartridgeBuildSpec[] = [];
  if (explicitIds && explicitIds.length > 0) {
    const seen = new Set<string>();
    for (const raw of explicitIds) {
      const id = validateSubsystemId(raw);
      if (seen.has(id)) continue;
      seen.add(id);
      const directPath = path.join(resolvedRoot, id);
      const slashRel = id.includes('_') ? id.replace(/_/g, '/') : '';
      const slashPath = slashRel ? path.join(resolvedRoot, slashRel) : '';
      let includeRoot = id;
      let missingIncludeRoot: string | undefined;
      if (fs.existsSync(directPath) && fs.statSync(directPath).isDirectory()) {
        includeRoot = id;
      } else if (slashRel && fs.existsSync(slashPath) && fs.statSync(slashPath).isDirectory()) {
        includeRoot = slashRel;
      } else {
        missingIncludeRoot = id;
      }
      specs.push({
        subsystemId: id,
        includeRoots: [includeRoot],
        ...(missingIncludeRoot ? { missingIncludeRoot } : {}),
      });
    }
    specs.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
    return specs;
  }

  const entries = fs.readdirSync(resolvedRoot, { withFileTypes: true });
  entries.sort((a, b) => compareCodeUnit(a.name, b.name));
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const name = ent.name;
    if (name.startsWith('.') || BUILD_ALL_SKIP_DIRS.has(name) || BUILD_ALL_SKIP_DIRS.has(toAsciiLower(name))) {
      continue;
    }
    try {
      const id = validateSubsystemId(name);
      specs.push({ subsystemId: id, includeRoots: [name] });
    } catch {
      // skip directory names that are not valid subsystem IDs
    }
  }
  specs.sort((a, b) => compareCodeUnit(a.subsystemId, b.subsystemId));
  return specs;
}

export interface SubsystemCartridgeSummary {
  readonly subsystemId: string;
  readonly scope: string;
  readonly romDir: string;
  readonly mounted: boolean;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly cardCount: number;
  readonly shardCounts: Record<RomShardName, number>;
  readonly exportedKsymsCount: number;
  readonly kconfigCount: number;
  readonly syscallsCount: number;
  readonly indexStatus?: 'INDEXED' | 'UNINDEXED' | 'TRUNCATED';
  readonly symbolsTruncated?: boolean;
  readonly consumedKsymsTruncated?: boolean;
  readonly seamsTruncated?: boolean;
}

export interface SubsystemCartridgeLookupHit {
  readonly subsystemId: string;
  readonly nuid: string;
  readonly filePath: string;
  readonly shard: RomShardName;
  readonly card: CoreCardRecord;
}

export interface CrossCartridgeBoundaryReport {
  readonly totalSubsystems: number;
  readonly totalColdCards: number;
  readonly matchedKsyms: readonly {
    readonly symbol: string;
    readonly producers: readonly string[];
    readonly consumers: readonly string[];
  }[];
  readonly sharedKconfig: readonly {
    readonly configName: string;
    readonly subsystems: readonly string[];
  }[];
  readonly sharedHeaders: readonly {
    readonly filePath: string;
    readonly subsystems: readonly string[];
  }[];
}

function validateSubsystemId(rawId: string): string {
  const id = String(rawId ?? '').trim();
  if (!id || id === '.' || id === '..' || id.includes('..') || !SAFE_SUBSYSTEM_ID_RE.test(id)) {
    throw new Error(`Invalid subsystem cartridge id: "${rawId}"`);
  }
  return id;
}

function normalizeRelPath(p: string): string {
  return String(p ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Loads a subsystem cartridge catalog JSON file from `romDir`.
 */
export function loadSubsystemCartridgeCatalog(romDir: string): SubsystemCartridgeCatalog | null {
  const catalogPath = path.join(path.resolve(romDir), SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
  if (!fs.existsSync(catalogPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as SubsystemCartridgeCatalog;
    if (!parsed || parsed.version !== 1 || typeof parsed.subsystemId !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Compiles one repository subsystem into an independent seal-sharded binary ROM
 * cartridge plus a compact `cartridge-catalog.json` index for cold-by-default queries.
 */
export function compileSubsystemCartridge(
  options: CompileSubsystemCartridgeOptions,
): SubsystemCartridgeBuildReport {
  const subsystemId = validateSubsystemId(options.subsystemId);
  const repoRoot = path.resolve(options.repoRoot);
  if (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory()) {
    throw new Error(`Failed to compile subsystem cartridge "${subsystemId}": repository root does not exist (${repoRoot}).`);
  }
  const scope = (options.scope ?? subsystemId).trim() || subsystemId;
  const serviceBox = (options.serviceBox ?? subsystemId).trim() || subsystemId;
  const outRoot = path.resolve(options.outDir);
  const romDir = path.join(outRoot, subsystemId);
  const romDirExisted = fs.existsSync(romDir);

  try {
    fs.mkdirSync(romDir, { recursive: true });

    const headerCacheDir = options.headerCacheDir === ''
      ? undefined
      : (options.headerCacheDir ?? path.join(outRoot, '.vor-header-cache'));

    const exportedKsymSet = new Set<string>();
    const consumedKsymSet = new Set<string>();
    const localDefinedCSymbols = new Set<string>();
    const rawCExternCalls = new Set<string>();
    const truncatedSymbolsByPath = new Map<string, { kept: number; seen: number }>();
    let rawCExternCallsOverflowed = false;
    let rawCExternCallsOverflowDrops = 0;

    const vorRes = indexRepositoryWithVor({
      repoRoot,
      scope,
      serviceBox,
      ...(headerCacheDir ? { headerCacheDir } : {}),
      skipEngine: true,
      skipArena: true,
      skipFilesSummary: true,
      onFileSummary(file) {
        if (file.symbolsTruncated) {
          truncatedSymbolsByPath.set(normalizeRelPath(file.relPath), {
            kept: file.symbolsKept ?? file.symbols.length,
            seen: file.symbolsSeen ?? file.symbols.length,
          });
        }
        if (toAsciiLower(path.posix.extname(file.relPath)) !== '.c') return;
        for (const sym of file.symbols) {
          localDefinedCSymbols.add(sym.name);
          if (!file.isTestFile && sym.kind !== 'test') {
            for (const callee of sym.calls) {
              if (!rawCExternCalls.has(callee)) {
                if (rawCExternCalls.size < MAX_UNRESOLVED_CALL_KSYMS * 4) {
                  rawCExternCalls.add(callee);
                } else {
                  rawCExternCallsOverflowed = true;
                  rawCExternCallsOverflowDrops += 1;
                }
              }
            }
          }
        }
      },
      includeTests: options.includeTests !== false,
      ...(options.includeRoots && options.includeRoots.length > 0
        ? { includeRoots: options.includeRoots }
        : {}),
      ...(options.includeExcludedDirs && options.includeExcludedDirs.length > 0
        ? { includeExcludedDirs: options.includeExcludedDirs }
        : {}),
      ...(options.followIncludes ? { followIncludes: true } : {}),
      ...(options.includeSearchPaths && options.includeSearchPaths.length > 0
        ? { includeSearchPaths: options.includeSearchPaths }
        : {}),
      ...(options.sealedPaths && options.sealedPaths.length > 0
        ? { sealedPaths: options.sealedPaths }
        : {}),
      ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
    });

    const liveCards = vorRes.cards as CoreCardRecord[];
    const seamReport = analyzeCrossServiceSeams(
      { cards: liveCards, links: vorRes.links },
      { includeTests: false },
    );

    for (const card of liveCards) {
      if (card.boundary?.state === 'sealed') continue;
      const rawSeams = card.fields?.seams;
      if (!Array.isArray(rawSeams)) continue;
      for (const s of rawSeams) {
        if (!s || typeof s !== 'object') continue;
        const rec = s as { kind?: string; key?: string };
        if (rec.kind === 'exports_symbol' && typeof rec.key === 'string' && rec.key.startsWith('ksym:')) {
          exportedKsymSet.add(rec.key.slice('ksym:'.length));
        } else if (rec.kind === 'consumes_symbol' && typeof rec.key === 'string' && rec.key.startsWith('ksym:')) {
          consumedKsymSet.add(rec.key.slice('ksym:'.length));
        }
      }
    }

    let consumedKsymsSeen = consumedKsymSet.size;
    let consumedKsymsTruncated = false;
    for (const callee of Array.from(rawCExternCalls).sort(compareCodeUnit)) {
      if (!localDefinedCSymbols.has(callee) && !exportedKsymSet.has(callee) && !consumedKsymSet.has(callee)) {
        consumedKsymsSeen += 1;
        if (consumedKsymSet.size < MAX_UNRESOLVED_CALL_KSYMS) {
          consumedKsymSet.add(callee);
        } else {
          consumedKsymsTruncated = true;
        }
      }
    }
    if (rawCExternCallsOverflowed) {
      consumedKsymsTruncated = true;
      if (consumedKsymsSeen <= consumedKsymSet.size) {
        consumedKsymsSeen = consumedKsymSet.size + Math.max(1, rawCExternCallsOverflowDrops);
      }
    }
    rawCExternCalls.clear();
    localDefinedCSymbols.clear();

    const kconfigSet = new Set<string>();
    for (const b of seamReport.sharedKconfigSymbols) {
      kconfigSet.add(b.name);
    }
    const syscallSet = new Set<string>();
    for (const sc of seamReport.exposedSyscalls) {
      syscallSet.add(sc.value);
    }
    const uapiSet = new Set<string>();
    for (const u of seamReport.exposedUapiEndpoints) {
      uapiSet.add(u.value);
    }
    const opsSet = new Set<string>();
    for (const op of seamReport.registeredOpsTables) {
      opsSet.add(op.value);
    }

    const files: SubsystemCartridgeFileEntry[] = [];
    const symbolMap = new Map<string, SubsystemCartridgeSymbolEntry[]>();
    let truncatedSymbolFilesCount = 0;
    let nonSealedSymbolsKept = 0;
    let nonSealedDroppedSymbols = 0;
    let truncatedSeamFilesCount = 0;
    let nonSealedSeamsKept = 0;
    let nonSealedSeamsSeen = 0;
    for (const card of liveCards) {
      const sig = String(card.sig || card.type || '').trim().toUpperCase();
      const shard = classifyCardRomShard(card);
      const isSealedOrSecret =
        shard === 'secret' ||
        card.boundary?.state === 'sealed' ||
        card.boundary?.state === 'isolated';
      const filePath = normalizeRelPath(String(card.fields?.file_path ?? ''));
      if (sig === 'MOD' && filePath) {
        if (!isSealedOrSecret) {
          const trunc = truncatedSymbolsByPath.get(filePath);
          const rawSeams = card.fields?.seams;
          const seamKept = Array.isArray(rawSeams) ? rawSeams.length : 0;
          const seamSeen =
            typeof card.fields?.seamsSeen === 'number' ? card.fields.seamsSeen : seamKept;
          const seamTrunc = card.fields?.seamsTruncated === true || seamSeen > seamKept;
          nonSealedSeamsKept += seamKept;
          nonSealedSeamsSeen += seamSeen;
          if (seamTrunc) truncatedSeamFilesCount += 1;
          if (trunc) {
            truncatedSymbolFilesCount += 1;
            nonSealedDroppedSymbols += Math.max(0, trunc.seen - trunc.kept);
            files.push({
              filePath,
              nuid: card.nuid,
              shard,
              symbolsTruncated: true,
              symbolsKept: trunc.kept,
              symbolsSeen: trunc.seen,
              ...(seamTrunc
                ? { seamsTruncated: true, seamsKept: seamKept, seamsSeen: seamSeen }
                : {}),
            });
          } else {
            files.push({
              filePath,
              nuid: card.nuid,
              shard,
              ...(seamTrunc
                ? { seamsTruncated: true, seamsKept: seamKept, seamsSeen: seamSeen }
                : {}),
            });
          }
        } else {
          files.push({ filePath, nuid: card.nuid, shard });
        }
      } else if (sig === 'TEC') {
        if (!isSealedOrSecret) {
          nonSealedSymbolsKept += 1;
        }
        const symName = String(card.fields?.symbol_name ?? '').trim();
        if (!symName) continue;
        let list = symbolMap.get(symName);
        if (!list) {
          list = [];
          symbolMap.set(symName, list);
        }
        list.push({ nuid: card.nuid, filePath, shard });
      }
    }
    truncatedSymbolsByPath.clear();

    files.sort((a, b) => {
      const fc = compareCodeUnit(a.filePath, b.filePath);
      if (fc !== 0) return fc;
      return compareCodeUnit(a.nuid, b.nuid);
    });

    const sortedSymbolsObj: Record<string, SubsystemCartridgeSymbolEntry[]> = {};
    for (const key of Array.from(symbolMap.keys()).sort(compareCodeUnit)) {
      const entries = symbolMap.get(key)!;
      entries.sort((a, b) => {
        const fc = compareCodeUnit(a.filePath, b.filePath);
        if (fc !== 0) return fc;
        return compareCodeUnit(a.nuid, b.nuid);
      });
      sortedSymbolsObj[key] = entries;
    }

    const romReport = compileSealShardedRom(romDir, liveCards, vorRes.links);
    const cardCount = liveCards.length;
    const linkCount = vorRes.links.length;
    liveCards.length = 0;
    (vorRes.cards as CoreCardRecord[]).length = 0;
    (vorRes.links as CoreLinkRecord[]).length = 0;

    const exportedKsyms = Array.from(exportedKsymSet).sort(compareCodeUnit);
    const consumedKsyms = Array.from(consumedKsymSet).sort(compareCodeUnit);
    const kconfigSymbols = Array.from(kconfigSet).sort(compareCodeUnit);
    const symbolsTruncated = truncatedSymbolFilesCount > 0;
    const symbolsKept = nonSealedSymbolsKept;
    const symbolsSeen = nonSealedSymbolsKept + nonSealedDroppedSymbols;
    const consumedKsymsKept = consumedKsyms.length;
    const seamsTruncated = truncatedSeamFilesCount > 0 || (vorRes.truncatedSeamFilesCount ?? 0) > 0;
    const seamsKept = nonSealedSeamsKept;
    const seamsSeen = nonSealedSeamsSeen;
    const indexStatus: 'INDEXED' | 'TRUNCATED' =
      symbolsTruncated || consumedKsymsTruncated || seamsTruncated || vorRes.truncatedByCap
        ? 'TRUNCATED'
        : 'INDEXED';

    const catalog: SubsystemCartridgeCatalog = {
      version: 1,
      subsystemId,
      scope,
      includeRoots: [...vorRes.includeRoots],
      fileCount: vorRes.fileCount,
      symbolCount: vorRes.symbolCount,
      cardCount,
      linkCount,
      shardCounts: romReport.shardCounts,
      shardBytes: romReport.shardBytes,
      exportedKsyms,
      consumedKsyms,
      kconfigSymbols,
      syscalls: Array.from(syscallSet).sort(compareCodeUnit),
      uapiEndpoints: Array.from(uapiSet).sort(compareCodeUnit),
      opsTables: Array.from(opsSet).sort(compareCodeUnit),
      files,
      symbols: sortedSymbolsObj,
      indexStatus,
      symbolsTruncated,
      truncatedSymbolFilesCount,
      symbolsKept,
      symbolsSeen,
      consumedKsymsTruncated,
      consumedKsymsKept,
      consumedKsymsSeen,
      seamsTruncated,
      truncatedSeamFilesCount,
      seamsKept,
      seamsSeen,
    };

    const catalogPath = path.join(romDir, SUBSYSTEM_CARTRIDGE_CATALOG_FILENAME);
    writeFileAtomicWithRetry(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

    return {
      ok: true,
      subsystemId,
      romDir,
      catalogPath,
      fileCount: catalog.fileCount,
      symbolCount: catalog.symbolCount,
      cardCount,
      linkCount,
      shardCounts: romReport.shardCounts,
      shardBytes: romReport.shardBytes,
      exportedKsymsCount: exportedKsyms.length,
      kconfigCount: kconfigSymbols.length,
      heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
      indexStatus,
      symbolsTruncated,
      truncatedSymbolFilesCount,
      symbolsKept,
      symbolsSeen,
      consumedKsymsTruncated,
      consumedKsymsKept,
      consumedKsymsSeen,
      seamsTruncated: Boolean(seamsTruncated),
      truncatedSeamFilesCount,
      seamsKept,
      seamsSeen,
    };
  } catch (err) {
    if (!romDirExisted && fs.existsSync(romDir)) {
      try {
        fs.rmSync(romDir, { recursive: true, force: true });
      } catch {
        // non-fatal cleanup failure
      }
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to compile subsystem cartridge "${subsystemId}": ${detail}`);
  }
}

/**
 * Cold-by-default shelf managing multiple Urðarbrunnr subsystem cartridges on disk.
 * Catalogs remain lightweight JSON until a lookup or working-set hydration explicitly
 * `pread`s cards from a shard allowed for the observer's Heimdall role.
 */
export class SubsystemCartridgeShelf {
  public readonly cartridgesDir: string;
  private readonly console: CartridgeConsole;

  public constructor(cartridgesDir: string) {
    this.cartridgesDir = path.resolve(cartridgesDir);
    this.console = new CartridgeConsole();
  }

  private getRomDir(subsystemId: string): string {
    const safeId = validateSubsystemId(subsystemId);
    return path.join(this.cartridgesDir, safeId);
  }

  private forEachCatalog(fn: (cat: SubsystemCartridgeCatalog) => void | boolean): void {
    if (!fs.existsSync(this.cartridgesDir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(this.cartridgesDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => compareCodeUnit(a.name, b.name));
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const romDir = path.join(this.cartridgesDir, ent.name);
      if (!fs.existsSync(path.join(romDir, 'manifest.json'))) continue;
      const cat = loadSubsystemCartridgeCatalog(romDir);
      if (!cat) continue;
      if (fn(cat) === false) break;
    }
  }

  public listAvailable(_role: ObserverRole = 'creator'): SubsystemCartridgeSummary[] {
    const mountedSet = new Set(this.console.listCartridgeIds());
    const out: SubsystemCartridgeSummary[] = [];
    this.forEachCatalog((cat) => {
      out.push({
        subsystemId: cat.subsystemId,
        scope: cat.scope,
        romDir: path.join(this.cartridgesDir, cat.subsystemId),
        mounted: mountedSet.has(cat.subsystemId),
        fileCount: cat.fileCount,
        symbolCount: cat.symbolCount,
        cardCount: cat.cardCount,
        shardCounts: cat.shardCounts,
        exportedKsymsCount: cat.exportedKsyms.length,
        kconfigCount: cat.kconfigSymbols.length,
        syscallsCount: cat.syscalls.length,
        ...(cat.indexStatus ? { indexStatus: cat.indexStatus } : {}),
        ...(cat.symbolsTruncated !== undefined ? { symbolsTruncated: cat.symbolsTruncated } : {}),
        ...(cat.consumedKsymsTruncated !== undefined
          ? { consumedKsymsTruncated: cat.consumedKsymsTruncated }
          : {}),
        ...(cat.seamsTruncated !== undefined ? { seamsTruncated: cat.seamsTruncated } : {}),
      });
    });
    return out;
  }

  public mount(subsystemId: string, role: ObserverRole = 'creator'): {
    readonly subsystemId: string;
    readonly romDir: string;
    readonly openedShards: readonly RomShardName[];
  } {
    const safeId = validateSubsystemId(subsystemId);
    const romDir = this.getRomDir(safeId);
    const reader = this.console.mountCartridge(safeId, romDir, role);
    return {
      subsystemId: safeId,
      romDir,
      openedShards: reader.getOpenedShards(),
    };
  }

  public unmount(subsystemId: string): boolean {
    return this.console.unmountCartridge(validateSubsystemId(subsystemId));
  }

  public listMounted(): string[] {
    return this.console.listCartridgeIds();
  }

  private withRoleReader<T>(
    subsystemId: string,
    role: ObserverRole,
    autoMount: boolean,
    fn: (reader: SealShardedRomReader) => T,
  ): T {
    const existing = this.console.getCartridge(subsystemId);
    if (existing && existing.role === role) {
      return fn(existing);
    }
    const romDir = this.getRomDir(subsystemId);
    if (autoMount && !existing) {
      const mounted = this.console.mountCartridge(subsystemId, romDir, role);
      return fn(mounted);
    }
    const tempReader = new SealShardedRomReader(romDir, role);
    try {
      return fn(tempReader);
    } finally {
      tempReader.close();
    }
  }

  public lookupSymbol(
    symbolName: string,
    options: {
      readonly role?: ObserverRole;
      readonly subsystemIds?: readonly string[];
      readonly autoMount?: boolean;
    } = {},
  ): SubsystemCartridgeLookupHit[] {
    const role: ObserverRole = options.role ?? 'creator';
    const autoMount = options.autoMount !== false;
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const hits: SubsystemCartridgeLookupHit[] = [];

    this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      const entries = Object.prototype.hasOwnProperty.call(cat.symbols, symbolName)
        ? cat.symbols[symbolName]
        : undefined;
      if (!entries || entries.length === 0) return;
      const visibleEntries = entries.filter((e) => allowed.has(e.shard));
      if (visibleEntries.length === 0) return;

      this.withRoleReader(cat.subsystemId, role, autoMount, (reader) => {
        for (const entry of visibleEntries) {
          const card = reader.readCardByNuid(entry.nuid);
          if (!card) continue;
          hits.push({
            subsystemId: cat.subsystemId,
            nuid: entry.nuid,
            filePath: entry.filePath,
            shard: entry.shard,
            card,
          });
        }
      });
    });
    return hits;
  }

  public lookupFile(
    relPath: string,
    options: {
      readonly role?: ObserverRole;
      readonly subsystemIds?: readonly string[];
      readonly autoMount?: boolean;
    } = {},
  ): SubsystemCartridgeLookupHit[] {
    const norm = normalizeRelPath(relPath);
    const role: ObserverRole = options.role ?? 'creator';
    const autoMount = options.autoMount !== false;
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const filterIds = options.subsystemIds ? new Set(options.subsystemIds) : null;
    const hits: SubsystemCartridgeLookupHit[] = [];

    this.forEachCatalog((cat) => {
      if (filterIds && !filterIds.has(cat.subsystemId)) return;
      const visibleEntries = cat.files.filter((e) => e.filePath === norm && allowed.has(e.shard));
      if (visibleEntries.length === 0) return;

      this.withRoleReader(cat.subsystemId, role, autoMount, (reader) => {
        for (const entry of visibleEntries) {
          const card = reader.readCardByNuid(entry.nuid);
          if (!card) continue;
          hits.push({
            subsystemId: cat.subsystemId,
            nuid: entry.nuid,
            filePath: entry.filePath,
            shard: entry.shard,
            card,
          });
        }
      });
    });
    return hits;
  }

  public hydrateWorkingSet(
    subsystemId: string,
    world: CoreWorldState,
    options: {
      readonly role?: ObserverRole;
      readonly maxCards?: number;
      readonly filePaths?: readonly string[];
      readonly symbolNames?: readonly string[];
    } = {},
  ): {
    readonly subsystemId: string;
    readonly hydratedCount: number;
    readonly skippedByBudget: number;
    readonly tag: string;
  } {
    const safeId = validateSubsystemId(subsystemId);
    const role: ObserverRole = options.role ?? 'creator';
    const maxCards = Math.max(1, Math.trunc(options.maxCards ?? 256));
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    const romDir = this.getRomDir(safeId);
    const cat = loadSubsystemCartridgeCatalog(romDir);
    if (!cat) {
      throw new Error(`Subsystem cartridge catalog not found: ${romDir}`);
    }

    const tag = `cartridge:${safeId}`;
    const candidateNuids: string[] = [];
    const seen = new Set<string>();
    const addNuid = (nuid: string): void => {
      if (seen.has(nuid)) return;
      seen.add(nuid);
      candidateNuids.push(nuid);
    };

    const hasFileFilter = Array.isArray(options.filePaths) && options.filePaths.length > 0;
    const hasSymFilter = Array.isArray(options.symbolNames) && options.symbolNames.length > 0;

    if (hasFileFilter) {
      const wanted = new Set(options.filePaths!.map((p) => normalizeRelPath(p)));
      for (const f of cat.files) {
        if (allowed.has(f.shard) && wanted.has(f.filePath)) addNuid(f.nuid);
      }
    }
    if (hasSymFilter) {
      for (const symName of options.symbolNames!) {
        const list = Object.prototype.hasOwnProperty.call(cat.symbols, symName)
          ? cat.symbols[symName]
          : undefined;
        if (!list) continue;
        for (const entry of list) {
          if (allowed.has(entry.shard)) addNuid(entry.nuid);
        }
      }
    }
    if (!hasFileFilter && !hasSymFilter) {
      for (const f of cat.files) {
        if (allowed.has(f.shard)) addNuid(f.nuid);
      }
      for (const key of Object.keys(cat.symbols)) {
        for (const entry of cat.symbols[key]) {
          if (allowed.has(entry.shard)) addNuid(entry.nuid);
        }
      }
    }

    const toLoad = candidateNuids.slice(0, maxCards);
    const skippedByBudget = Math.max(0, candidateNuids.length - toLoad.length);
    let hydratedCount = 0;

    this.withRoleReader(safeId, role, true, (reader) => {
      for (const nuid of toLoad) {
        const card = reader.readCardByNuid(nuid);
        if (!card) continue;
        const tags = Array.isArray(card.tags) ? [...card.tags] : [];
        if (!tags.includes(tag)) tags.push(tag);
        world.cards.set(card.nuid, { ...card, tags });
        hydratedCount += 1;
      }
    });

    return { subsystemId: safeId, hydratedCount, skippedByBudget, tag };
  }

  public evictSubsystem(
    subsystemId: string,
    world: CoreWorldState,
  ): { readonly subsystemId: string; readonly evictedCount: number } {
    const safeId = validateSubsystemId(subsystemId);
    const tag = `cartridge:${safeId}`;
    const evictedNuids = new Set<string>();
    for (const [nuid, card] of world.cards.entries()) {
      if (card && Array.isArray(card.tags) && card.tags.includes(tag)) {
        evictedNuids.add(nuid);
      }
    }
    for (const nuid of evictedNuids) {
      world.cards.delete(nuid);
    }
    if (evictedNuids.size > 0 && world.links.length > 0) {
      let writeIdx = 0;
      for (let i = 0; i < world.links.length; i += 1) {
        const l = world.links[i];
        if (!l || evictedNuids.has(l.sourceNuid) || evictedNuids.has(l.targetNuid)) continue;
        world.links[writeIdx] = l;
        writeIdx += 1;
      }
      world.links.length = writeIdx;
    }
    this.unmount(safeId);
    return { subsystemId: safeId, evictedCount: evictedNuids.size };
  }

  /**
   * Analyzes cross-subsystem boundaries strictly from lightweight `cartridge-catalog.json`
   * files — zero binary `.bin` shards are opened or mapped into RAM.
   */
  public analyzeCrossCartridgeBoundaries(
    role: ObserverRole = 'creator',
  ): CrossCartridgeBoundaryReport {
    const allowed = new Set<RomShardName>(allowedShardsForRole(role));
    let totalSubsystems = 0;
    let totalColdCards = 0;

    const ksymProducers = new Map<string, Set<string>>();
    const ksymConsumers = new Map<string, Set<string>>();
    const kconfigSubs = new Map<string, Set<string>>();
    const headerSubs = new Map<string, Set<string>>();

    this.forEachCatalog((cat) => {
      totalSubsystems += 1;
      totalColdCards += cat.cardCount;
      for (const sym of cat.exportedKsyms) {
        let s = ksymProducers.get(sym);
        if (!s) {
          s = new Set();
          ksymProducers.set(sym, s);
        }
        s.add(cat.subsystemId);
      }
      for (const sym of cat.consumedKsyms) {
        let s = ksymConsumers.get(sym);
        if (!s) {
          s = new Set();
          ksymConsumers.set(sym, s);
        }
        s.add(cat.subsystemId);
      }
      for (const cfg of cat.kconfigSymbols) {
        let s = kconfigSubs.get(cfg);
        if (!s) {
          s = new Set();
          kconfigSubs.set(cfg, s);
        }
        s.add(cat.subsystemId);
      }
      for (const f of cat.files) {
        if (!allowed.has(f.shard)) continue;
        if (!toAsciiLower(f.filePath).endsWith('.h')) continue;
        let s = headerSubs.get(f.filePath);
        if (!s) {
          s = new Set();
          headerSubs.set(f.filePath, s);
        }
        s.add(cat.subsystemId);
      }
    });

    const matchedKsyms: Array<{ symbol: string; producers: string[]; consumers: string[] }> = [];
    for (const sym of Array.from(ksymProducers.keys()).sort(compareCodeUnit)) {
      const prodSet = ksymProducers.get(sym)!;
      const consSet = ksymConsumers.get(sym);
      if (!consSet) continue;
      const externalConsumers = Array.from(consSet).filter((c) => !prodSet.has(c)).sort(compareCodeUnit);
      if (externalConsumers.length === 0) continue;
      matchedKsyms.push({
        symbol: sym,
        producers: Array.from(prodSet).sort(compareCodeUnit),
        consumers: externalConsumers,
      });
    }

    const sharedKconfig: Array<{ configName: string; subsystems: string[] }> = [];
    for (const cfg of Array.from(kconfigSubs.keys()).sort(compareCodeUnit)) {
      const subs = Array.from(kconfigSubs.get(cfg)!).sort(compareCodeUnit);
      if (subs.length >= 2) {
        sharedKconfig.push({ configName: cfg, subsystems: subs });
      }
    }

    const sharedHeaders: Array<{ filePath: string; subsystems: string[] }> = [];
    for (const fp of Array.from(headerSubs.keys()).sort(compareCodeUnit)) {
      const subs = Array.from(headerSubs.get(fp)!).sort(compareCodeUnit);
      if (subs.length >= 2) {
        sharedHeaders.push({ filePath: fp, subsystems: subs });
      }
    }

    return {
      totalSubsystems,
      totalColdCards,
      matchedKsyms,
      sharedKconfig,
      sharedHeaders,
    };
  }

  public closeAll(): void {
    this.console.closeAll();
  }
}
