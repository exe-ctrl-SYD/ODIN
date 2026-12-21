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
  buildDefaultLuckMeterDevControlFixture,
  createVaultSnapshot,
  diffVaultSnapshots,
  formatLuckMeterHookReport,
  formatOdinDoctorReport,
  formatProofDemoSummary,
  generateRepoStatusMarkdown,
  indexRepositoryWithAstEar,
  loadVaultSnapshot,
  loadWorldVaultFromDisk,
  resolveWorkspacePaths,
  runLuckMeterFromJsonFile,
  runLuckMeterRegressionHook,
  runOdinDoctor,
  runSideBySideProofDemo,
  saveVaultSnapshot,
} from '../packages/core-store-json/dist/index.js';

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
    const report = runOdinDoctor({
      repoRoot,
      ...(dataDir ? { dataDir } : {}),
      ...(romDir ? { romDir } : {}),
      ...(flags['node-version'] ? { nodeVersionOverride: flags['node-version'] } : {}),
    });
    if (flags.json === '1') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatOdinDoctorReport(report));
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
    const repoRoot = flags['repo-root'] ? path.resolve(flags['repo-root']) : REPO_ROOT;
    const res = indexRepositoryWithAstEar({ repoRoot });
    const summary = {
      fileCount: res.fileCount,
      symbolCount: res.symbolCount,
      linkCount: res.linkCount,
      arenaFactCount: res.arenaFactCount,
      heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
    };
    console.log(JSON.stringify(summary, null, 2));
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

  console.error(`Unknown command: ${cmd}. Expected one of: doctor, trace, snapshot, diff, status, ast-ear, demo, luck-meter`);
  process.exitCode = 1;
}

main();
