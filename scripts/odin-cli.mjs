// @target: /scripts/odin-cli.mjs [new file] | @lang: javascript | @theory: CLI Tooling & Low-Memory Observability
// @intent: Unified 96 MB heap-safe CLI for Phase 6B commands: doctor, trace/--trace, snapshot, diff, status, and ast-ear.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  captureDeterministicTurnTrace,
  createEngine,
} from '../packages/core/dist/index.js';
import {
  analyzeCrossServiceSeams,
  buildDefaultLuckMeterDevControlFixture,
  createVaultSnapshot,
  diffVaultSnapshots,
  formatCrossServiceSeamReport,
  formatLuckMeterHookReport,
  formatVarDoctorReport,
  formatProofDemoSummary,
  generateRepoStatusMarkdown,
  indexRepositoryWithVor,
  loadVaultSnapshot,
  loadWorldVaultFromDisk,
  resolveWorkspacePaths,
  runLuckMeterFromJsonFile,
  runLuckMeterRegressionHook,
  runVarDoctor,
  runSideBySideProofDemo,
  saveVaultSnapshot,
} from '../packages/core-store-json/dist/index.js';
import { persistVorIndexToVault } from './index-self-vault.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseFlags(args) {
  const flags = Object.create(null);
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (args[i + 1] && !args[i + 1].startsWith('--')) {
        flags[a.slice(2)] = args[i + 1];
        i += 1;
      } else {
        flags[a.slice(2)] = '1';
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function main() {
  const rawArgs = process.argv.slice(2);
  const cmd = rawArgs[0] === '--trace' ? 'trace' : (rawArgs[0] ?? 'doctor');
  const { flags, positional } = parseFlags(rawArgs[0] === '--trace' ? rawArgs.slice(1) : rawArgs.slice(1));

  if (cmd === 'doctor') {
    const repoRoot = flags['repo-root'] ? path.resolve(flags['repo-root']) : REPO_ROOT;
    const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : undefined;
    const romDir = flags['rom-dir']
      ? path.resolve(flags['rom-dir'])
      : (dataDir ? path.join(dataDir, 'rom') : undefined);
    const report = runVarDoctor({
      repoRoot,
      ...(dataDir ? { dataDir } : {}),
      ...(romDir ? { romDir } : {}),
      ...(flags['node-version'] ? { nodeVersionOverride: flags['node-version'] } : {}),
    });
    if (flags.json === '1') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatVarDoctorReport(report));
    }
    process.exitCode = report.exitCode;
    return;
  }

  if (cmd === 'trace') {
    const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
    const workspaceId = flags.workspace ?? 'default';
    const wsPaths = resolveWorkspacePaths(dataDir, workspaceId);
    const engine = createEngine();
    const world = engine.store.getWorld('default');
    if (fs.existsSync(wsPaths.vaultPath)) {
      const vault = loadWorldVaultFromDisk(wsPaths.vaultPath);
      if (vault) {
        for (const c of vault.cards ?? []) {
          if (c && c.nuid) world.cards.set(c.nuid, c);
        }
        for (const l of vault.links ?? []) {
          if (l) world.links.push(l);
        }
        for (const ev of vault.epistemicEvents ?? []) {
          if (ev) world.epistemicEvents.push(ev);
        }
        if (typeof vault.tick === 'number') world.tick = vault.tick;
      }
    }
    const maxBytes = flags['max-bytes'] ? Number(flags['max-bytes']) : 16384;
    const trace = captureDeterministicTurnTrace(world, {
      observer: flags.observer ?? 'external:trace',
      role: flags.role ?? 'external',
      ...(flags.focal ? { focalNuid: flags.focal } : {}),
      maxBytes,
    });
    console.log(JSON.stringify(trace, null, 2));
    return;
  }

  if (cmd === 'snapshot') {
    const romDir = flags['rom-dir'] ? path.resolve(flags['rom-dir']) : undefined;
    const walPath = flags['wal-path'] ? path.resolve(flags['wal-path']) : undefined;
    const snap = createVaultSnapshot({ romDir, walPath });
    if (flags.out) {
      saveVaultSnapshot(flags.out, snap);
    }
    console.log(JSON.stringify(snap, null, 2));
    return;
  }

  if (cmd === 'diff') {
    const beforePath = positional[0] ?? flags.before;
    const afterPath = positional[1] ?? flags.after;
    if (!beforePath || !afterPath) {
      console.error('Usage: odin-cli diff <before.json> <after.json> [--json]');
      process.exitCode = 1;
      return;
    }
    const diff = diffVaultSnapshots(loadVaultSnapshot(beforePath), loadVaultSnapshot(afterPath));
    console.log(JSON.stringify(diff, null, 2));
    return;
  }

  if (cmd === 'status') {
    const repoRoot = flags['repo-root'] ? path.resolve(flags['repo-root']) : REPO_ROOT;
    const md = generateRepoStatusMarkdown({
      repoRoot,
      ...(flags['head-sha'] ? { headSha: flags['head-sha'] } : {}),
    });
    if (flags.out) {
      fs.writeFileSync(path.resolve(flags.out), md, 'utf8');
    } else {
      process.stdout.write(md);
    }
    return;
  }

  if (cmd === 'ast-ear') {
    const repoRoot = flags['repo-root']
      ? path.resolve(flags['repo-root'])
      : (flags.repo ? path.resolve(flags.repo) : REPO_ROOT);
    const includeRoots = flags['include-roots']
      ? String(flags['include-roots']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const includeExcludedDirs = flags['include-excluded-dirs']
      ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const maxFiles = flags['max-files'] !== undefined
      ? Math.max(1, Math.min(2000, Math.trunc(Number(flags['max-files']) || 500)))
      : undefined;
    const includeTests = flags['no-tests'] !== '1';
    const rawBox = typeof flags.box === 'string' ? flags.box.trim() : '';
    const rawScope = typeof flags.scope === 'string' ? flags.scope.trim() : rawBox;
    const workspaceId = flags.vault ?? flags.workspace;

    if (flags.save === '1' && workspaceId && flags['dry-run'] !== '1') {
      const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
      const saved = persistVorIndexToVault({
        repoRoot,
        dataDir,
        workspaceId,
        scope: rawScope || undefined,
        serviceBox: rawBox || undefined,
        includeRoots,
        includeExcludedDirs,
        maxFiles,
        includeTests,
        fresh: flags.fresh === '1',
      });
      console.log(JSON.stringify(saved, null, 2));
      return;
    }

    const res = indexRepositoryWithVor({
      repoRoot,
      includeTests,
      ...(includeRoots && includeRoots.length > 0 ? { includeRoots } : {}),
      ...(includeExcludedDirs && includeExcludedDirs.length > 0 ? { includeExcludedDirs } : {}),
      ...(maxFiles !== undefined ? { maxFiles } : {}),
      ...(rawScope ? { scope: rawScope } : {}),
      ...(rawBox ? { serviceBox: rawBox } : {}),
    });
    const summary = {
      fileCount: res.fileCount,
      symbolCount: res.symbolCount,
      linkCount: res.linkCount,
      arenaFactCount: res.arenaFactCount,
      includeRoots: res.includeRoots,
      truncatedByCap: res.truncatedByCap,
      skippedExcludedDirs: res.skippedExcludedDirs ?? [],
      ...(res.emptyScanHint ? { emptyScanHint: res.emptyScanHint } : {}),
      heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
    };
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (cmd === 'index-repo') {
    const repoArg = flags.repo ?? flags['repo-root'];
    const useSelf = flags.self === '1';
    if (!repoArg && !useSelf) {
      console.error(
        'Usage: odin-cli index-repo (--repo <path> | --self) [--vault <id>] [--data-dir <path>] [--scope <prefix>] [--box <name>] [--include-roots a,b] [--include-excluded-dirs a,b] [--max-files N] [--no-tests] [--fresh] [--dry-run]',
      );
      process.exitCode = 1;
      return;
    }
    const repoRoot = useSelf ? REPO_ROOT : path.resolve(repoArg);
    const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
    const workspaceId = flags.vault ?? flags.workspace;
    const rawBox = typeof flags.box === 'string' ? flags.box.trim() : '';
    const rawScope = typeof flags.scope === 'string' ? flags.scope.trim() : rawBox;
    const includeRoots = flags['include-roots']
      ? String(flags['include-roots']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const includeExcludedDirs = flags['include-excluded-dirs']
      ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const maxFiles = flags['max-files'] !== undefined
      ? Math.max(1, Math.min(2000, Math.trunc(Number(flags['max-files']) || 500)))
      : 500;
    const includeTests = flags['no-tests'] !== '1';
    const dryRun = flags['dry-run'] === '1' || !workspaceId;

    if (dryRun) {
      const res = indexRepositoryWithVor({
        repoRoot,
        includeTests,
        maxFiles,
        ...(includeRoots && includeRoots.length > 0 ? { includeRoots } : {}),
        ...(includeExcludedDirs && includeExcludedDirs.length > 0 ? { includeExcludedDirs } : {}),
        ...(rawScope ? { scope: rawScope } : {}),
        ...(rawBox ? { serviceBox: rawBox } : {}),
      });
      const summary = {
        ok: true,
        dryRun: true,
        repoRoot,
        scope: rawScope || null,
        serviceBox: rawBox || null,
        includeRoots: res.includeRoots,
        includeTests,
        maxFiles,
        truncatedByCap: res.truncatedByCap,
        fileCount: res.fileCount,
        symbolCount: res.symbolCount,
        linkCount: res.linkCount,
        arenaFactCount: res.arenaFactCount,
        skippedExcludedDirs: res.skippedExcludedDirs ?? [],
        ...(res.emptyScanHint ? { emptyScanHint: res.emptyScanHint } : {}),
        heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
      };
      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    const saved = persistVorIndexToVault({
      repoRoot,
      dataDir,
      workspaceId,
      scope: rawScope || undefined,
      serviceBox: rawBox || undefined,
      includeRoots,
      includeExcludedDirs,
      maxFiles,
      includeTests,
      fresh: flags.fresh === '1',
    });
    console.log(JSON.stringify(saved, null, 2));
    return;
  }

  if (cmd === 'demo') {
    const scorecard = runSideBySideProofDemo({
      dryRun: true,
      ...(flags['foundry-log'] ? { foundryLogPath: path.resolve(flags['foundry-log']) } : {}),
    });
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, `${JSON.stringify(scorecard, null, 2)}\n`, 'utf8');
    }
    if (flags.json === '1') {
      console.log(JSON.stringify(scorecard, null, 2));
    } else {
      console.log(formatProofDemoSummary(scorecard));
    }
    process.exitCode = scorecard.odinPassed === scorecard.totalCapabilities ? 0 : 1;
    return;
  }

  if (cmd === 'luck-meter') {
    const report = flags.input
      ? runLuckMeterFromJsonFile(flags.input)
      : runLuckMeterRegressionHook(
          buildDefaultLuckMeterDevControlFixture({
            ...(flags['dev-wins'] !== undefined ? { devWins: Number(flags['dev-wins']) } : {}),
            ...(flags['dev-total'] !== undefined ? { devTotal: Number(flags['dev-total']) } : {}),
            ...(flags['rewired-wins'] !== undefined ? { rewiredWins: Number(flags['rewired-wins']) } : {}),
            ...(flags['min-dev-wins'] !== undefined ? { minDevWins: Number(flags['min-dev-wins']) } : {}),
            ...(flags['max-rewired-wins'] !== undefined ? { maxRewiredWins: Number(flags['max-rewired-wins']) } : {}),
          }),
        );
    if (flags.json === '1') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatLuckMeterHookReport(report));
    }
    process.exitCode = report.exitCode;
    return;
  }

  if (cmd === 'seams') {
    const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
    const workspaceId = flags.vault ?? flags.workspace ?? 'default';
    const wsPaths = resolveWorkspacePaths(dataDir, workspaceId);
    if (!fs.existsSync(wsPaths.vaultPath)) {
      console.error(`Vault not found: ${wsPaths.vaultPath}`);
      process.exitCode = 1;
      return;
    }
    const vault = loadWorldVaultFromDisk(wsPaths.vaultPath);
    if (!vault) {
      console.error(`Failed to load vault: ${wsPaths.vaultPath}`);
      process.exitCode = 1;
      return;
    }
    const report = analyzeCrossServiceSeams(
      { cards: vault.cards ?? [] },
      { includeTests: flags['include-tests'] === '1' },
    );
    if (flags.json === '1') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatCrossServiceSeamReport(report));
    }
    return;
  }

  console.error(`Unknown command: ${cmd}. Expected one of: doctor, trace, snapshot, diff, status, ast-ear, index-repo, seams, demo, luck-meter`);
  process.exitCode = 1;
}

main();
