// @target: /packages/core-store-json/src/repoStatusGenerator.ts [new file] | @lang: typescript | @theory: Reproducible Documentation Generation
// @intent: Emit byte-identical repository status Markdown containing HEAD SHA, deterministic test counts, and the Pantheon organ maturity table with zero wall-clock timestamps.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PANTHEON_MANIFEST, compareCodeUnit } from '@workspace/core';

export interface OrganMaturityRow {
  readonly norseName: string;
  readonly technicalName: string;
  readonly role: string;
  readonly status: 'live' | 'opt-in';
}

export interface SuiteTestCount {
  readonly suite: string;
  readonly fileCount: number;
  readonly testDeclarations: number;
}

export interface RepoStatusMetadata {
  readonly headSha: string;
  readonly nodeEngine: string;
  readonly suites: readonly SuiteTestCount[];
  readonly totalTestFiles: number;
  readonly totalTestDeclarations: number;
  readonly organs: readonly OrganMaturityRow[];
}

export interface RepoStatusOptions {
  readonly repoRoot: string;
  readonly headSha?: string;
}

function resolveHeadSha(repoRoot: string, override?: string): string {
  if (override && override.trim()) return override.trim();
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'unknown';
  }
}

function extractTestFilesFromScript(cmd: string): string[] {
  const tokens = cmd.split(/\s+/);
  return tokens
    .filter((t) => t.endsWith('.test.mjs'))
    .sort(compareCodeUnit);
}

function countTestDeclarations(filePath: string): number {
  if (!fs.existsSync(filePath)) return 0;
  const src = fs.readFileSync(filePath, 'utf8');
  const re = /^\s*test\s*\(/gm;
  let count = 0;
  while (re.exec(src) !== null) count += 1;
  return count;
}

export function collectRepoStatusMetadata(options: RepoStatusOptions): RepoStatusMetadata {
  const repoRoot = path.resolve(options.repoRoot);
  const headSha = resolveHeadSha(repoRoot, options.headSha);
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
    engines?: { node?: string };
    scripts?: Record<string, string>;
  };

  const suiteNames = ['test:core', 'test:odin', 'test:odin:extended'] as const;
  const suites: SuiteTestCount[] = [];
  const allFiles = new Set<string>();
  let totalTestDeclarations = 0;

  for (const suite of suiteNames) {
    const scriptCmd = pkg.scripts?.[suite] ?? '';
    const files = extractTestFilesFromScript(scriptCmd);
    let decls = 0;
    for (const rel of files) {
      allFiles.add(rel);
      decls += countTestDeclarations(path.join(repoRoot, rel));
    }
    suites.push({ suite, fileCount: files.length, testDeclarations: decls });
    totalTestDeclarations += decls;
  }

  const baseOrgans: OrganMaturityRow[] = PANTHEON_MANIFEST.map((entry): OrganMaturityRow => ({
    norseName: entry.norseName,
    technicalName: entry.technicalName,
    role: entry.role,
    status: entry.norseName === 'Hlidskjalf' ? 'opt-in' : 'live',
  }));
  const phase7OptInOrgans: OrganMaturityRow[] = [
    {
      norseName: 'BehavioralControl',
      technicalName: 'behavioralControl.ts',
      role: 'Dual Control SES/SIS brake, Basson circular activation & refractory cooldown',
      status: 'opt-in',
    },
    {
      norseName: 'EchoStateCooling',
      technicalName: 'echoStateCooling.ts',
      role: 'Fixed Int32Array sparse reservoir cooling foreground heat (FactArena non-decay)',
      status: 'opt-in',
    },
    {
      norseName: 'Mycelium',
      technicalName: 'myceliumNetwork.ts',
      role: 'Shard trust & verification-bandwidth ledger with Heimdall-scoped Foundry logging',
      status: 'opt-in',
    },
    {
      norseName: 'Optics',
      technicalName: 'optics.ts',
      role: 'Integer Snell refraction & total internal reflection [BIAS/TIR] echo-chamber guard',
      status: 'opt-in',
    },
  ];
  const organs: OrganMaturityRow[] = [...baseOrgans, ...phase7OptInOrgans].sort((a, b) =>
    compareCodeUnit(a.norseName, b.norseName),
  );

  return {
    headSha,
    nodeEngine: pkg.engines?.node ?? '>=20.19.0',
    suites,
    totalTestFiles: allFiles.size,
    totalTestDeclarations,
    organs,
  };
}

/**
 * Generates deterministic, byte-identical repository status Markdown (no timestamps,
 * sorted deterministically, LF newlines).
 */
export function generateRepoStatusMarkdown(options: RepoStatusOptions): string {
  const meta = collectRepoStatusMetadata(options);
  const lines = [
    '# ODIN Repository Status',
    '',
    `- **HEAD SHA:** \`${meta.headSha}\``,
    `- **Node Engine:** \`${meta.nodeEngine}\``,
    `- **Heap Profile:** \`--max-old-space-size=96 --max-semi-space-size=2\``,
    `- **Total Test Files:** ${meta.totalTestFiles}`,
    `- **Total Test Declarations:** ${meta.totalTestDeclarations}`,
    '',
    '## Test Suites',
    '',
    '| Suite | Test Files | Declared Tests |',
    '| :--- | ---: | ---: |',
    ...meta.suites.map((s) => `| \`${s.suite}\` | ${s.fileCount} | ${s.testDeclarations} |`),
    '',
    '## Organ Maturity Table',
    '',
    '| Organ | Subsystem | Role | Status |',
    '| :--- | :--- | :--- | :--- |',
    ...meta.organs.map((o) => `| **${o.norseName}** | \`${o.technicalName}\` | ${o.role} | ${o.status} |`),
    '',
  ];
  return lines.join('\n');
}
