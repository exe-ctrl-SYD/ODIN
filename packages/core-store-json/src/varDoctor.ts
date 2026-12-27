// @target: /packages/core-store-json/src/varDoctor.ts [new file] | @lang: typescript | @theory: Runtime Self-Diagnostics & Capability Verification
// @intent: Var — Provide deterministic, read-only health checks for Odin heap headroom, Node >= 20.19.0, shard/manifest integrity, lazy templateRegistry loading, RSP dangling refs, and broken symlinks/stale lock files.

import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import {
  CognitiveOntologyRegistry,
  DEFAULT_RSP_CHEMICAL_REACTIONS,
  EchoStateReservoir,
  RSP_ELEMENTS,
  compareCodeUnit,
  computeNcdMilli,
  createDualControlState,
  evaluateBehavioralControlStep,
  evaluateOpticalRefraction,
  getTemplateCatalogTelemetry,
} from '@workspace/core';
import {
  ROM_HEADER_BYTES,
  ROM_MAGIC,
  ROM_VERSION,
  type RomRecordIndexEntry,
  type RomShardName,
} from './cartridgeRomVault.js';

export const VAR_CODENAME = 'Var';

export interface DoctorCheckItem {
  readonly id:
    | 'heap_headroom'
    | 'node_version'
    | 'shard_manifest_integrity'
    | 'template_registry_lazy_load'
    | 'rsp_dangling_refs'
    | 'symlinks_and_stale_locks'
    | 'phase7_organs_readiness';
  readonly ok: boolean;
  readonly severity: 'ok' | 'error';
  readonly detail: string;
}

export interface VarDoctorOptions {
  readonly repoRoot?: string;
  readonly dataDir?: string;
  readonly romDir?: string;
  readonly scanDirs?: readonly string[];
  readonly nodeVersionOverride?: string;
  readonly minHeadroomMb?: number;
}

export interface VarDoctorReport {
  readonly ok: boolean;
  readonly exitCode: 0 | 1;
  readonly nodeVersion: string;
  readonly heapUsedMb: number;
  readonly heapLimitMb: number;
  readonly heapHeadroomMb: number;
  readonly checks: readonly DoctorCheckItem[];
}

const MIN_NODE_VERSION = [20, 19, 0] as const;
const SHARD_CODE_BY_NAME: Readonly<Record<RomShardName, number>> = {
  public: 0,
  guild: 1,
  secret: 2,
};
const SKIP_SCAN_DIRS = new Set(['node_modules', '.git', 'ODIN-sealed']);

function parseSemver(raw: string): [number, number, number] {
  const clean = String(raw ?? '').trim().replace(/^v/i, '');
  const parts = clean.split('.');
  return [
    Number.parseInt(parts[0] ?? '0', 10) || 0,
    Number.parseInt(parts[1] ?? '0', 10) || 0,
    Number.parseInt(parts[2] ?? '0', 10) || 0,
  ];
}

function compareSemver(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function checkShardManifestIntegrity(romDir?: string): DoctorCheckItem {
  if (!romDir || !fs.existsSync(romDir)) {
    return {
      id: 'shard_manifest_integrity',
      ok: true,
      severity: 'ok',
      detail: 'No ROM directory present (legacy JSON vault mode).',
    };
  }
  const resolved = path.resolve(romDir);
  const manifestPath = path.join(resolved, 'manifest.json');
  const shardNames: RomShardName[] = ['public', 'guild', 'secret'];
  const presentShards = shardNames.filter((s) => fs.existsSync(path.join(resolved, `${s}.bin`)));
  if (!fs.existsSync(manifestPath) && presentShards.length === 0) {
    return {
      id: 'shard_manifest_integrity',
      ok: true,
      severity: 'ok',
      detail: 'ROM directory empty (legacy JSON vault mode).',
    };
  }
  if (!fs.existsSync(manifestPath)) {
    return {
      id: 'shard_manifest_integrity',
      ok: false,
      severity: 'error',
      detail: `Missing manifest.json alongside shard(s): ${presentShards.join(', ')}`,
    };
  }

  let manifest: { magic?: unknown; version?: unknown; shardCounts?: Record<string, number> };
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as typeof manifest;
  } catch (err) {
    return {
      id: 'shard_manifest_integrity',
      ok: false,
      severity: 'error',
      detail: `Corrupt manifest.json: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (manifest.magic !== ROM_MAGIC || manifest.version !== ROM_VERSION) {
    return {
      id: 'shard_manifest_integrity',
      ok: false,
      severity: 'error',
      detail: `Invalid manifest header (magic=${String(manifest.magic)}, version=${String(manifest.version)})`,
    };
  }

  const issues: string[] = [];
  for (const shard of shardNames) {
    const shardPath = path.join(resolved, `${shard}.bin`);
    if (!fs.existsSync(shardPath)) {
      if ((manifest.shardCounts?.[shard] ?? 0) > 0) {
        issues.push(`${shard}.bin missing (manifest expects ${manifest.shardCounts?.[shard]})`);
      }
      continue;
    }
    const stat = fs.statSync(shardPath);
    if (stat.size < ROM_HEADER_BYTES) {
      issues.push(`${shard}.bin truncated (${stat.size}B < ${ROM_HEADER_BYTES}B header)`);
      continue;
    }
    const fd = fs.openSync(shardPath, 'r');
    try {
      const hdr = Buffer.allocUnsafe(ROM_HEADER_BYTES);
      fs.readSync(fd, hdr, 0, ROM_HEADER_BYTES, 0);
      const magic = hdr.subarray(0, 8).toString('ascii');
      const version = hdr.readUInt32LE(8);
      const code = hdr.readUInt32LE(12);
      const recordCount = hdr.readUInt32LE(16);
      const indexOffset = hdr.readUInt32LE(20);
      if (magic !== ROM_MAGIC || version !== ROM_VERSION || code !== SHARD_CODE_BY_NAME[shard]) {
        issues.push(`${shard}.bin bad header (magic=${magic}, version=${version}, code=${code})`);
        continue;
      }
      if (indexOffset < ROM_HEADER_BYTES || indexOffset >= stat.size) {
        issues.push(`${shard}.bin invalid indexOffset=${indexOffset} for size=${stat.size}`);
        continue;
      }
      const idxLen = stat.size - indexOffset;
      const idxBuf = Buffer.allocUnsafe(idxLen);
      fs.readSync(fd, idxBuf, 0, idxLen, indexOffset);
      const entries = JSON.parse(idxBuf.toString('utf8')) as RomRecordIndexEntry[];
      if (!Array.isArray(entries) || entries.length !== recordCount) {
        issues.push(`${shard}.bin record count mismatch (header=${recordCount}, index=${Array.isArray(entries) ? entries.length : 'invalid'})`);
        continue;
      }
      if (manifest.shardCounts && manifest.shardCounts[shard] !== recordCount) {
        issues.push(`${shard}.bin manifest mismatch (manifest=${manifest.shardCounts[shard]}, header=${recordCount})`);
      }
      for (const e of entries) {
        if (
          typeof e.offset !== 'number' ||
          typeof e.byteLen !== 'number' ||
          e.offset < ROM_HEADER_BYTES ||
          e.offset + e.byteLen > indexOffset
        ) {
          issues.push(`${shard}.bin record out of bounds (${String(e.nuid)})`);
          break;
        }
      }
    } catch (err) {
      issues.push(`${shard}.bin parse error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      fs.closeSync(fd);
    }
  }

  return issues.length === 0
    ? {
        id: 'shard_manifest_integrity',
        ok: true,
        severity: 'ok',
        detail: `Verified manifest.json and ${presentShards.length} shard(s).`,
      }
    : {
        id: 'shard_manifest_integrity',
        ok: false,
        severity: 'error',
        detail: issues.join('; '),
      };
}

function isLivePidLockfile(lockPath: string): boolean {
  try {
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw) as { pid?: unknown };
    const pid = typeof parsed?.pid === 'number' ? parsed.pid : Number.NaN;
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (err: unknown) {
      return (err as { code?: string } | null)?.code === 'EPERM';
    }
  } catch {
    return false;
  }
}

function checkSymlinksAndLocks(scanDirs: readonly string[]): DoctorCheckItem {
  const brokenSymlinks: string[] = [];
  const staleLocks: string[] = [];

  const walk = (dir: string, depth: number): void => {
    if (depth > 4 || !fs.existsSync(dir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => compareCodeUnit(a.name, b.name));
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_SCAN_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      let lstat: fs.Stats;
      try {
        lstat = fs.lstatSync(full);
      } catch {
        continue;
      }
      if (lstat.isSymbolicLink()) {
        if (!fs.existsSync(full)) {
          brokenSymlinks.push(full);
        }
        continue;
      }
      if (lstat.isDirectory()) {
        walk(full, depth + 1);
      } else if (
        entry.name.endsWith('.lock') ||
        entry.name.endsWith('.lck') ||
        entry.name === '.odin.lock'
      ) {
        if (!isLivePidLockfile(full)) {
          staleLocks.push(full);
        }
      }
    }
  };

  for (const dir of scanDirs) {
    walk(path.resolve(dir), 0);
  }

  if (brokenSymlinks.length === 0 && staleLocks.length === 0) {
    return {
      id: 'symlinks_and_stale_locks',
      ok: true,
      severity: 'ok',
      detail: `Scanned ${scanDirs.length} dir(s): 0 broken symlinks, 0 stale locks.`,
    };
  }
  const parts: string[] = [];
  if (brokenSymlinks.length > 0) parts.push(`broken symlinks: ${brokenSymlinks.join(', ')}`);
  if (staleLocks.length > 0) parts.push(`stale locks: ${staleLocks.join(', ')}`);
  return {
    id: 'symlinks_and_stale_locks',
    ok: false,
    severity: 'error',
    detail: parts.join('; '),
  };
}

/**
 * Runs Odin's read-only health check across runtime heap headroom, Node version,
 * seal-sharded ROM integrity, lazy templateRegistry loading, RSP ontology refs,
 * and broken symlinks / stale locks.
 */
export function runVarDoctor(options: VarDoctorOptions = {}): VarDoctorReport {
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  const heapLimitMb = Math.round((v8.getHeapStatistics().heap_size_limit / (1024 * 1024)) * 10) / 10;
  const heapHeadroomMb = Math.round((heapLimitMb - heapUsedMb) * 10) / 10;
  const minHeadroomMb = options.minHeadroomMb ?? 8;
  const heapOk = heapHeadroomMb >= minHeadroomMb && heapUsedMb < heapLimitMb * 0.9;

  const nodeVersion = String(options.nodeVersionOverride ?? process.versions.node).replace(/^v/i, '');
  const nodeOk = compareSemver(parseSemver(nodeVersion), MIN_NODE_VERSION) >= 0;

  const tplTelemetry = getTemplateCatalogTelemetry();
  let staticImportClean = true;
  if (options.repoRoot) {
    const regPath = path.join(path.resolve(options.repoRoot), 'packages/core/src/cards/templateRegistry.ts');
    if (fs.existsSync(regPath)) {
      const regSrc = fs.readFileSync(regPath, 'utf8');
      staticImportClean = !/import\s+[\s\S]*?\bfrom\s+['"][^'"]*templates\.json['"]/.test(regSrc);
    }
  }
  const tplOk = tplTelemetry.lazyBacked && staticImportClean;

  const knownRspTags = new Set(RSP_ELEMENTS.map((e) => e.tag.toLowerCase()));
  const missingRspTags = new Set<string>();
  const checkTagList = (tags: readonly string[] | undefined): void => {
    for (const t of tags ?? []) {
      if (!knownRspTags.has(String(t).toLowerCase())) missingRspTags.add(String(t));
    }
  };
  for (const el of RSP_ELEMENTS) {
    checkTagList(el.catalysts);
    checkTagList(el.inhibitors);
    checkTagList(el.counterparts);
  }
  for (const rx of DEFAULT_RSP_CHEMICAL_REACTIONS) {
    checkTagList(rx.reactants.map((r) => r.tag));
    checkTagList(rx.products.map((p) => p.tag));
    checkTagList(rx.catalysts);
    checkTagList(rx.inhibitors);
  }
  const ontologyAudit = new CognitiveOntologyRegistry().auditOntology();
  const rspOk = missingRspTags.size === 0 && ontologyAudit.brokenReferenceCount === 0;

  const scanDirs = options.scanDirs
    ? [...options.scanDirs]
    : [options.dataDir, options.romDir].filter((d): d is string => Boolean(d));

  const tirProbe = evaluateOpticalRefraction({
    observerIndexMilli: 1600,
    sourceIndexMilli: 1000,
    incidenceDeg: 60,
    isClosedLoop: true,
  });
  const brakeProbe = evaluateBehavioralControlStep(
    createDualControlState({ sesMilli: 1000, sisMilli: 800 }),
    { cueMilli: 1000, contextFitMilli: 1000 },
  );
  const coolA = new EchoStateReservoir({ capacity: 8, baselineHeatMilli: 100, initialHeatMilli: 700 });
  const coolB = new EchoStateReservoir({ capacity: 8, baselineHeatMilli: 100, initialHeatMilli: 700 });
  const heatAfterA = coolA.coolSteps(3);
  const heatAfterB = coolB.coolSteps(3);
  const ncdProbe = computeNcdMilli('odin-readiness-probe', 'odin-readiness-probe');
  const phase7Ok =
    tirProbe.biasFlag === '[BIAS/TIR]' &&
    brakeProbe.decision === 'halt_brake' &&
    !brakeProbe.allowed &&
    heatAfterA < 700 &&
    heatAfterA === heatAfterB &&
    ncdProbe.distanceMilli === 0;

  const checks: DoctorCheckItem[] = [
    {
      id: 'heap_headroom',
      ok: heapOk,
      severity: heapOk ? 'ok' : 'error',
      detail: `used=${heapUsedMb}MB / limit=${heapLimitMb}MB (headroom=${heapHeadroomMb}MB, min=${minHeadroomMb}MB)`,
    },
    {
      id: 'node_version',
      ok: nodeOk,
      severity: nodeOk ? 'ok' : 'error',
      detail: `node=${nodeVersion} (required>=20.19.0)`,
    },
    checkShardManifestIntegrity(options.romDir),
    {
      id: 'template_registry_lazy_load',
      ok: tplOk,
      severity: tplOk ? 'ok' : 'error',
      detail: `lazyBacked=${tplTelemetry.lazyBacked}, fullCatalogLoaded=${tplTelemetry.fullCatalogLoaded}, staticImportClean=${staticImportClean}`,
    },
    {
      id: 'rsp_dangling_refs',
      ok: rspOk,
      severity: rspOk ? 'ok' : 'error',
      detail: rspOk
        ? `0 dangling RSP refs (${RSP_ELEMENTS.length} elements, ontology broken=0)`
        : `missingTags=[${Array.from(missingRspTags).sort(compareCodeUnit).join(', ')}], ontologyBroken=${ontologyAudit.brokenReferenceCount}`,
    },
    checkSymlinksAndLocks(scanDirs),
    {
      id: 'phase7_organs_readiness',
      ok: phase7Ok,
      severity: phase7Ok ? 'ok' : 'error',
      detail: phase7Ok
        ? `Optics TIR=${tirProbe.biasFlag}, Behavioral brake=${brakeProbe.decision}, EchoState heat=${heatAfterA}, NCD id=${ncdProbe.distanceMilli}`
        : `Phase 7 probe failed (tir=${tirProbe.biasFlag}, brake=${brakeProbe.decision}, coolA=${heatAfterA}, coolB=${heatAfterB}, ncd=${ncdProbe.distanceMilli})`,
    },
  ];

  const ok = checks.every((c) => c.ok);
  return {
    ok,
    exitCode: ok ? 0 : 1,
    nodeVersion,
    heapUsedMb,
    heapLimitMb,
    heapHeadroomMb,
    checks,
  };
}

export function formatVarDoctorReport(report: VarDoctorReport): string {
  const lines = [
    `odin doctor: ${report.ok ? 'HEALTHY' : 'UNHEALTHY'} (exit ${report.exitCode})`,
    ...report.checks.map((c) => `  [${c.ok ? 'PASS' : 'FAIL'}] ${c.id}: ${c.detail}`),
  ];
  return lines.join('\n');
}
