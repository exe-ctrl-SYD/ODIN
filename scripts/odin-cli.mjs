// @target: /scripts/odin-cli.mjs [new file] | @lang: javascript | @theory: CLI Tooling & Low-Memory Observability
// @intent: Unified 96 MB heap-safe CLI for Phase 6B commands: doctor, trace/--trace, snapshot, diff, status, and ast-ear.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  captureDeterministicTurnTrace,
  createEngine,
} from '../packages/core/dist/index.js';
import {
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  SHELF_VERSION,
  ShelfL0Error,
  SubsystemCartridgeShelf,
  analyzeCrossServiceSeams,
  buildDefaultLuckMeterDevControlFixture,
  buildExportTreeFromCartridgeStackTree,
  buildExportTreeFromVault,
  buildShelfL0Index,
  compileSubsystemCartridge,
  createVaultSnapshot,
  diffVaultSnapshots,
  discoverCartridgeSubsystemSpecs,
  exportYggdrasilMermaid,
  exportYggdrasilOpml,
  extractSingleFileWithVor,
  formatCrossServiceSeamReport,
  formatLuckMeterHookReport,
  formatVarDoctorReport,
  formatProofDemoSummary,
  generateRepoStatusMarkdown,
  indexRepositoryWithVor,
  loadCartridgeMerkleLid,
  loadCartridgeStackTree,
  loadSubsystemCartridgeCatalog,
  loadVaultSnapshot,
  loadWorldVaultFromDisk,
  normalizeRepoScope,
  resolveWorkspacePaths,
  runLuckMeterFromJsonFile,
  runLuckMeterRegressionHook,
  runNottCartridgeIncrementalRebuild,
  runVarDoctor,
  runSideBySideProofDemo,
  saveVaultSnapshot,
} from '../packages/core-store-json/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseMaxFilesFlag(raw, fallback) {
  if (raw === undefined) return { ok: true, value: fallback };
  const text = String(raw).trim();
  const n = Number(text);
  if (!text || !Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
    return {
      ok: false,
      errorCode: 'INVALID_FLAG_VALUE',
      error: `Invalid --max-files value "${String(raw)}". Expected a positive integer.`,
    };
  }
  return { ok: true, value: n };
}

function parsePositiveIntFlagStrict(flagName, raw) {
  if (raw === undefined) return undefined;
  const text = String(raw).trim();
  const n = Number(text);
  if (!text || !Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
    return {
      ok: false,
      errorCode: 'INVALID_FLAG_VALUE',
      error: `Invalid --${flagName} value "${String(raw)}". Expected a positive integer.`,
    };
  }
  return { ok: true, value: n };
}

function parseVolumeBudgetFlags(flags) {
  const enableMultiVolume = flags['enable-multi-volume'] === '1';
  const maxBytesParsed = parsePositiveIntFlagStrict('volume-max-bytes', flags['volume-max-bytes']);
  if (maxBytesParsed && !maxBytesParsed.ok) return maxBytesParsed;
  const maxFilesParsed = parsePositiveIntFlagStrict('volume-max-files', flags['volume-max-files']);
  if (maxFilesParsed && !maxFilesParsed.ok) return maxFilesParsed;
  const hasBudget = Boolean(maxBytesParsed || maxFilesParsed);
  const volumeBudget = hasBudget
    ? {
        ...(maxBytesParsed ? { maxVolumeBytes: maxBytesParsed.value } : {}),
        ...(maxFilesParsed ? { maxFilesPerVolume: maxFilesParsed.value } : {}),
      }
    : undefined;
  return {
    ok: true,
    enableMultiVolume: enableMultiVolume || hasBudget,
    volumeBudget,
    maxVolumeBytes: maxBytesParsed?.value,
    maxFilesPerVolume: maxFilesParsed?.value,
  };
}

function isValidCliSubsystemId(rawId) {
  const id = String(rawId ?? '').trim();
  return Boolean(id && id !== '.' && id !== '..' && !id.includes('..') && /^[A-Za-z0-9._-]+$/.test(id));
}

function validateManifestSpecs(repoRoot, rawList, allowMissing) {
  const specs = [];
  for (const item of rawList) {
    const subsystemId = String(item.subsystemId ?? item.id ?? '').trim();
    const declaredRoots = Array.isArray(item.includeRoots)
      ? item.includeRoots.map((r) => String(r).trim()).filter(Boolean)
      : [subsystemId];
    const existingRoots = [];
    const missingRoots = [];
    for (const root of declaredRoots) {
      const absRoot = path.resolve(repoRoot, root);
      if (fs.existsSync(absRoot)) {
        existingRoots.push(root);
      } else {
        missingRoots.push(root);
      }
    }
    if (missingRoots.length > 0 && !allowMissing) {
      specs.push({
        subsystemId,
        includeRoots: declaredRoots,
        missingIncludeRoot: missingRoots.join(', '),
        ...(item.scope ? { scope: String(item.scope) } : {}),
        ...(item.serviceBox ? { serviceBox: String(item.serviceBox) } : {}),
        ...(item.sealedPaths && Array.isArray(item.sealedPaths) ? { sealedPaths: item.sealedPaths.map(String) } : {}),
        ...(item.maxFiles !== undefined ? { maxFiles: Number(item.maxFiles) } : {}),
        ...(item.followIncludes !== undefined ? { followIncludes: Boolean(item.followIncludes) } : {}),
        ...(item.includeSearchPaths && Array.isArray(item.includeSearchPaths) ? { includeSearchPaths: item.includeSearchPaths.map(String) } : {}),
      });
      continue;
    }
    if (missingRoots.length > 0 && allowMissing) {
      console.error(`Warning [MISSING_ROOT]: ${subsystemId} missing root(s) skipped due to --allow-missing: ${missingRoots.join(', ')}`);
      if (existingRoots.length === 0) continue;
    }
    specs.push({
      subsystemId,
      includeRoots: missingRoots.length > 0 ? existingRoots : declaredRoots,
      ...(item.scope ? { scope: String(item.scope) } : {}),
      ...(item.serviceBox ? { serviceBox: String(item.serviceBox) } : {}),
      ...(item.sealedPaths && Array.isArray(item.sealedPaths) ? { sealedPaths: item.sealedPaths.map(String) } : {}),
      ...(item.maxFiles !== undefined ? { maxFiles: Number(item.maxFiles) } : {}),
      ...(item.followIncludes !== undefined ? { followIncludes: Boolean(item.followIncludes) } : {}),
      ...(item.includeSearchPaths && Array.isArray(item.includeSearchPaths) ? { includeSearchPaths: item.includeSearchPaths.map(String) } : {}),
    });
  }
  specs.sort((a, b) => (a.subsystemId < b.subsystemId ? -1 : a.subsystemId > b.subsystemId ? 1 : 0));
  return specs;
}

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

async function runCartridgeWorker(cliPath, args) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => {
      resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
    });
    child.on('close', (code, signal) => {
      if (code === 0) {
        try {
          const report = JSON.parse(stdout);
          resolve({ ok: true, report });
          return;
        } catch (parseErr) {
          resolve({
            ok: false,
            error: `Invalid worker JSON output: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
          });
          return;
        }
      }
      const detail = stderr.trim() || stdout.trim() || `exit code=${code ?? 'null'} signal=${signal ?? 'none'}`;
      resolve({ ok: false, error: detail });
    });
  });
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const cmd = rawArgs[0] === '--trace' ? 'trace' : (rawArgs[0] ?? 'doctor');
  const { flags, positional } = parseFlags(rawArgs[0] === '--trace' ? rawArgs.slice(1) : rawArgs.slice(1));

  if (cmd === '--help' || cmd === '-h' || cmd === 'help' || rawArgs.includes('--help') || rawArgs.includes('-h')) {
    console.log(
      [
        'Usage: odin-cli <command> [options]',
        '',
        'Commands:',
        '  doctor      Check environment and vault health',
        '  trace       Run a diagnostic trace',
        '  snapshot    Capture a workspace snapshot',
        '  diff        Diff two workspace snapshots',
        '  status      Show workspace status',
        '  ast-ear     Extract AST summary from a source file',
        '  index-repo  Index a repository with Vor into a vault (dry-run unless --vault/--workspace is set)',
        '  seams       Inspect cross-service or module seams',
        '  cartridge   Build or inspect cartridge stacks',
        '  export      Export Yggdrasil tree as Mermaid (mmd) or OPML (default --order bfs)',
        '  demo        Run the proof demo',
        '  luck-meter  Evaluate luck-meter diagnostics',
        '',
        'Common flags:',
        '  --repo <path> | --self       Target repository for index-repo',
        '  --vault <id> | --workspace   Target workspace/vault ID',
        '  --data-dir <dir>             Root directory for vault storage',
        '  --format <mmd|opml>          Output format for export',
        '  --order <bfs|dfs>            Traversal order for export (default: bfs)',
        '  --dry-run                    Run index-repo without writing to disk',
        '  --include-docs               Index repo-root and docs/*.md Markdown headings into DOC cards (opt-in)',
        '  --out <file>                 Write export output to a file',
        '  -h, --help                   Show this help message',
      ].join('\n'),
    );
    process.exitCode = 0;
    return;
  }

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
    const explicitRepoArg = flags['repo-root'] ?? flags.repo;
    const repoRoot = explicitRepoArg ? path.resolve(String(explicitRepoArg)) : REPO_ROOT;
    if (explicitRepoArg && (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory())) {
      console.error(`Error: --repo-root path does not exist or is not a directory: ${repoRoot}`);
      process.exitCode = 1;
      return;
    }
    const rawBox = typeof flags.box === 'string' ? flags.box.trim() : '';
    const rawScope = typeof flags.scope === 'string' ? flags.scope.trim() : rawBox;
    const normScope = rawScope ? normalizeRepoScope(rawScope) : '';
    const normBox = rawBox ? normalizeRepoScope(rawBox) : '';
    const includeTests = flags['no-tests'] !== '1';

    if (flags.file !== undefined) {
      const rawFileArg = String(flags.file).trim();
      if (!rawFileArg || rawFileArg === '1') {
        console.error('Error: --file requires a valid path to an existing source file.');
        process.exitCode = 1;
        return;
      }
      const absFile = path.isAbsolute(rawFileArg) ? path.resolve(rawFileArg) : path.resolve(repoRoot, rawFileArg);
      if (!fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) {
        console.error(`Error: --file target does not exist or is not a file: ${absFile}`);
        process.exitCode = 1;
        return;
      }
      const sourceText = fs.readFileSync(absFile, 'utf8');
      const relPath = path.relative(repoRoot, absFile).replace(/\\/g, '/');
      const displayRel = relPath && !relPath.startsWith('..') && !path.isAbsolute(relPath) ? relPath : path.basename(absFile);
      const single = extractSingleFileWithVor({
        relPath: displayRel,
        sourceText,
        scope: normScope || undefined,
        serviceBox: normBox || undefined,
        includeTests,
      });
      console.log(
        JSON.stringify(
          {
            ok: true,
            filePath: displayRel,
            fileCount: 1,
            symbolCount: single.summary.symbols.length,
            linkCount: single.links.length,
            fileNuid: single.fileNuid,
            language: single.language,
            truncatedByCap: Boolean(single.summary.symbolsTruncated),
            heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
          },
          null,
          2,
        ),
      );
      return;
    }

    const includeRoots = flags['include-roots']
      ? String(flags['include-roots']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const includeExcludedDirs = flags['include-excluded-dirs']
      ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const maxFilesParsed = parseMaxFilesFlag(flags['max-files'], undefined);
    if (!maxFilesParsed.ok) {
      console.error(JSON.stringify(maxFilesParsed, null, 2));
      process.exitCode = 1;
      return;
    }
    const maxFiles = maxFilesParsed.value;
    const followIncludes = flags['follow-includes'] === '1';
    const includeSearchPaths = flags['include-paths']
      ? String(flags['include-paths']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const workspaceId = flags.vault ?? flags.workspace;

    if (flags.save === '1' && workspaceId && flags['dry-run'] !== '1') {
      const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
      const { persistVorIndexToVault } = await import('./index-self-vault.mjs');
      const saved = persistVorIndexToVault({
        repoRoot,
        dataDir,
        workspaceId,
        scope: normScope || undefined,
        serviceBox: normBox || undefined,
        includeRoots,
        includeExcludedDirs,
        maxFiles,
        includeTests,
        followIncludes,
        includeSearchPaths,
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
      ...(followIncludes ? { followIncludes: true } : {}),
      ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
      ...(normScope ? { scope: normScope } : {}),
      ...(normBox ? { serviceBox: normBox } : {}),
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
        'Usage: odin-cli index-repo (--repo <path> | --self) [--vault <id>] [--data-dir <path>] [--scope <prefix>] [--box <name>] [--include-roots a,b] [--include-excluded-dirs a,b] [--max-files N] [--no-tests] [--include-docs] [--fresh] [--dry-run]',
      );
      process.exitCode = 1;
      return;
    }
    const repoRoot = useSelf ? REPO_ROOT : path.resolve(repoArg);
    if (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory()) {
      console.error(`Error: --repo path does not exist or is not a directory: ${repoRoot}`);
      process.exitCode = 1;
      return;
    }
    const explicitDataDir = typeof flags['data-dir'] === 'string' && flags['data-dir'].trim().length > 0;
    const dataDir = explicitDataDir ? path.resolve(flags['data-dir']) : path.join(REPO_ROOT, 'data');
    const workspaceId = flags.vault ?? flags.workspace;
    const rawBox = typeof flags.box === 'string' ? flags.box.trim() : '';
    const rawScope = typeof flags.scope === 'string' ? flags.scope.trim() : rawBox;
    const normScope = rawScope ? normalizeRepoScope(rawScope) : '';
    const normBox = rawBox ? normalizeRepoScope(rawBox) : '';
    const includeRoots = flags['include-roots']
      ? String(flags['include-roots']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const includeExcludedDirs = flags['include-excluded-dirs']
      ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const maxFilesParsed = parseMaxFilesFlag(flags['max-files'], 500);
    if (!maxFilesParsed.ok) {
      console.error(JSON.stringify(maxFilesParsed, null, 2));
      process.exitCode = 1;
      return;
    }
    const maxFiles = maxFilesParsed.value;
    const includeTests = flags['no-tests'] !== '1';
    const includeDocs = flags['include-docs'] === '1';
    const followIncludes = flags['follow-includes'] === '1';
    const includeSearchPaths = flags['include-paths']
      ? String(flags['include-paths']).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const dryRun = flags['dry-run'] === '1' || !workspaceId;

    if (dryRun) {
      const dryRunNote =
        explicitDataDir && !workspaceId && flags['dry-run'] !== '1'
          ? 'Notice: --data-dir was provided without --vault <id> (or --workspace <id>); running in --dry-run mode without writing to disk. Pass --vault <id> to persist.'
          : '';
      if (dryRunNote) {
        console.error(dryRunNote);
      }
      const res = indexRepositoryWithVor({
        repoRoot,
        includeTests,
        ...(includeDocs ? { includeDocs: true } : {}),
        maxFiles,
        ...(includeRoots && includeRoots.length > 0 ? { includeRoots } : {}),
        ...(includeExcludedDirs && includeExcludedDirs.length > 0 ? { includeExcludedDirs } : {}),
        ...(followIncludes ? { followIncludes: true } : {}),
        ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
        ...(normScope ? { scope: normScope } : {}),
        ...(normBox ? { serviceBox: normBox } : {}),
      });
      const summary = {
        ok: true,
        dryRun: true,
        ...(dryRunNote ? { note: dryRunNote } : {}),
        repoRoot,
        scope: normScope || null,
        serviceBox: normBox || null,
        includeRoots: res.includeRoots,
        includeTests,
        ...(includeDocs ? { includeDocs: true, docFileCount: res.docFileCount ?? 0, docSectionCount: res.docSectionCount ?? 0 } : {}),
        followIncludes,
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

    const { persistVorIndexToVault } = await import('./index-self-vault.mjs');
    const saved = persistVorIndexToVault({
      repoRoot,
      dataDir,
      workspaceId,
      scope: normScope || undefined,
      serviceBox: normBox || undefined,
      includeRoots,
      includeExcludedDirs,
      maxFiles,
      includeTests,
      ...(includeDocs ? { includeDocs: true } : {}),
      followIncludes,
      includeSearchPaths,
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
      { cards: vault.cards ?? [], links: vault.links ?? [] },
      { includeTests: flags['include-tests'] === '1' },
    );
    if (flags.json === '1') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatCrossServiceSeamReport(report));
    }
    return;
  }

  if (cmd === 'cartridge') {
    const action = positional[0] ?? 'list';
    if (action === 'build') {
      const repoArg = flags.repo ?? flags['repo-root'];
      const subsystemId = flags.id ?? flags.subsystem;
      const outDir = flags['out-dir'] ?? flags.dir;
      if (!repoArg || !subsystemId || !outDir) {
        console.error(
          'Usage: odin-cli cartridge build --repo <path> --id <subsystemId> --out-dir <dir> [--include-roots a,b] [--follow-includes] [--include-paths a,b] [--max-files N] [--no-tests] [--scope s] [--box b]',
        );
        process.exitCode = 1;
        return;
      }
      const resolvedRepo = path.resolve(repoArg);
      if (!fs.existsSync(resolvedRepo) || !fs.statSync(resolvedRepo).isDirectory()) {
        console.error(`Error: --repo path does not exist or is not a directory: ${resolvedRepo}`);
        process.exitCode = 1;
        return;
      }
      if (!isValidCliSubsystemId(subsystemId)) {
        console.error(
          JSON.stringify(
            {
              ok: false,
              errorCode: 'INVALID_SUBSYSTEM_ID',
              error: `Invalid subsystem cartridge id: "${String(subsystemId)}"`,
            },
            null,
            2,
          ),
        );
        process.exitCode = 1;
        return;
      }
      const includeRoots = flags['include-roots']
        ? String(flags['include-roots']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const includeExcludedDirs = flags['include-excluded-dirs']
        ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const includeSearchPaths = flags['include-paths']
        ? String(flags['include-paths']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const maxFilesParsed = parseMaxFilesFlag(flags['max-files'], undefined);
      if (!maxFilesParsed.ok) {
        console.error(JSON.stringify(maxFilesParsed, null, 2));
        process.exitCode = 1;
        return;
      }
      const maxFiles = maxFilesParsed.value;
      const volOpts = parseVolumeBudgetFlags(flags);
      if (!volOpts.ok) {
        console.error(JSON.stringify(volOpts, null, 2));
        process.exitCode = 1;
        return;
      }
      const report = compileSubsystemCartridge({
        repoRoot: resolvedRepo,
        subsystemId: String(subsystemId),
        outDir: path.resolve(outDir),
        includeTests: flags['no-tests'] !== '1',
        ...(includeRoots && includeRoots.length > 0 ? { includeRoots } : {}),
        ...(includeExcludedDirs && includeExcludedDirs.length > 0 ? { includeExcludedDirs } : {}),
        ...(flags['follow-includes'] === '1' ? { followIncludes: true } : {}),
        ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
        ...(maxFiles !== undefined ? { maxFiles } : {}),
        ...(volOpts.enableMultiVolume ? { enableMultiVolume: true } : {}),
        ...(volOpts.volumeBudget ? { volumeBudget: volOpts.volumeBudget } : {}),
        ...(typeof flags.scope === 'string' && flags.scope.trim() ? { scope: normalizeRepoScope(flags.scope.trim()) } : {}),
        ...(typeof flags.box === 'string' && flags.box.trim() ? { serviceBox: normalizeRepoScope(flags.box.trim()) } : {}),
      });
      if (report.indexStatus === 'TRUNCATED') {
        console.error(`Warning [TRUNCATED]: cartridge "${report.subsystemId}" was truncated (symbolsTruncated=${report.symbolsTruncated}, consumedKsymsTruncated=${report.consumedKsymsTruncated}, truncatedByCap=${Boolean(report.truncatedByCap)}, unresolvedDroppedCount=${report.unresolvedDroppedCount ?? 0}).`);
      }
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (action === 'build-all') {
      const repoArg = flags.repo ?? flags['repo-root'];
      const outDir = flags['out-dir'] ?? flags.dir;
      if (!repoArg || !outDir) {
        console.error(
          'Usage: odin-cli cartridge build-all --repo <path> --out-dir <dir> [--subsystems a,b] [--manifest <file>] [--allow-missing] [--jobs N] [--follow-includes] [--include-paths a,b] [--max-files N] [--no-tests]',
        );
        process.exitCode = 1;
        return;
      }
      const repoRoot = path.resolve(repoArg);
      if (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory()) {
        console.error(`Error: --repo path does not exist or is not a directory: ${repoRoot}`);
        process.exitCode = 1;
        return;
      }
      const resolvedOutDir = path.resolve(outDir);
      const rawJobs = flags.jobs !== undefined ? Number(flags.jobs) : 1;
      const maxJobs = Math.min(16, Math.max(1, os.cpus().length || 4));
      const jobs = Number.isFinite(rawJobs) ? Math.max(1, Math.min(maxJobs, Math.trunc(rawJobs))) : 1;
      const includeExcludedDirs = flags['include-excluded-dirs']
        ? String(flags['include-excluded-dirs']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const includeSearchPaths = flags['include-paths']
        ? String(flags['include-paths']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const maxFilesParsed = parseMaxFilesFlag(flags['max-files'], undefined);
      if (!maxFilesParsed.ok) {
        console.error(JSON.stringify(maxFilesParsed, null, 2));
        process.exitCode = 1;
        return;
      }
      const maxFiles = maxFilesParsed.value;
      const volOpts = parseVolumeBudgetFlags(flags);
      if (!volOpts.ok) {
        console.error(JSON.stringify(volOpts, null, 2));
        process.exitCode = 1;
        return;
      }
      const allowMissing = flags['allow-missing'] === '1';
      const explicitIds = flags.subsystems
        ? String(flags.subsystems).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

      let specs;
      if (flags.manifest) {
        const rawManifest = JSON.parse(fs.readFileSync(path.resolve(flags.manifest), 'utf8'));
        const list = Array.isArray(rawManifest) ? rawManifest : (Array.isArray(rawManifest?.subsystems) ? rawManifest.subsystems : []);
        specs = validateManifestSpecs(repoRoot, list, allowMissing);
      } else {
        specs = discoverCartridgeSubsystemSpecs(repoRoot, explicitIds);
      }

      if (specs.length === 0) {
        console.error(`No subsystem directories discovered under ${repoRoot}. Pass --subsystems a,b or --manifest <file>.`);
        process.exitCode = 1;
        return;
      }

      fs.mkdirSync(resolvedOutDir, { recursive: true });
      const cliSelfPath = fileURLToPath(import.meta.url);
      const results = new Array(specs.length);
      let nextIdx = 0;

      const runOne = async (spec) => {
        if (!isValidCliSubsystemId(spec.subsystemId)) {
          return {
            ok: false,
            errorCode: 'INVALID_SUBSYSTEM_ID',
            subsystemId: spec.subsystemId,
            error: `Invalid subsystem cartridge id: "${String(spec.subsystemId)}"`,
          };
        }
        if (spec.missingIncludeRoot) {
          console.error(`Error [MISSING_ROOT]: subsystem "${spec.subsystemId}" declared missing root(s): ${spec.missingIncludeRoot}`);
          return {
            ok: false,
            errorCode: 'MISSING_ROOT',
            subsystemId: spec.subsystemId,
            error: `MISSING_ROOT: Subsystem root directory does not exist: ${spec.missingIncludeRoot}`,
          };
        }
        const rawEffectiveServiceBox =
          spec.serviceBox === '' ? '' : (spec.serviceBox ?? spec.subsystemId);
        const effectiveServiceBox = rawEffectiveServiceBox
          ? normalizeRepoScope(rawEffectiveServiceBox) || undefined
          : undefined;
        if (jobs === 1) {
          try {
            const report = compileSubsystemCartridge({
              repoRoot,
              subsystemId: spec.subsystemId,
              outDir: resolvedOutDir,
              includeTests: flags['no-tests'] !== '1',
              ...(spec.includeRoots.length > 0 ? { includeRoots: spec.includeRoots } : {}),
              ...(includeExcludedDirs && includeExcludedDirs.length > 0 ? { includeExcludedDirs } : {}),
              ...(flags['follow-includes'] === '1' ? { followIncludes: true } : {}),
              ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
              ...(spec.maxFiles !== undefined ? { maxFiles: spec.maxFiles } : maxFiles !== undefined ? { maxFiles } : {}),
              ...(volOpts.enableMultiVolume ? { enableMultiVolume: true } : {}),
              ...(volOpts.volumeBudget ? { volumeBudget: volOpts.volumeBudget } : {}),
              ...(spec.scope ? { scope: spec.scope } : {}),
              ...(effectiveServiceBox ? { serviceBox: effectiveServiceBox } : {}),
            });
            return { ok: true, subsystemId: spec.subsystemId, report };
          } catch (err) {
            return {
              ok: false,
              subsystemId: spec.subsystemId,
              error: err instanceof Error ? err.message : String(err),
            };
          }
        }
        const workerArgs = [
          'cartridge',
          'build',
          '--repo',
          repoRoot,
          '--id',
          spec.subsystemId,
          '--out-dir',
          resolvedOutDir,
          '--include-roots',
          spec.includeRoots.join(','),
        ];
        if (includeExcludedDirs && includeExcludedDirs.length > 0) {
          workerArgs.push('--include-excluded-dirs', includeExcludedDirs.join(','));
        }
        if (flags['no-tests'] === '1') workerArgs.push('--no-tests');
        if (flags['follow-includes'] === '1') workerArgs.push('--follow-includes');
        if (includeSearchPaths && includeSearchPaths.length > 0) {
          workerArgs.push('--include-paths', includeSearchPaths.join(','));
        }
        const effMaxFiles = spec.maxFiles !== undefined ? spec.maxFiles : maxFiles;
        if (effMaxFiles !== undefined) {
          workerArgs.push('--max-files', String(effMaxFiles));
        }
        if (volOpts.enableMultiVolume) workerArgs.push('--enable-multi-volume');
        if (volOpts.maxVolumeBytes !== undefined) {
          workerArgs.push('--volume-max-bytes', String(volOpts.maxVolumeBytes));
        }
        if (volOpts.maxFilesPerVolume !== undefined) {
          workerArgs.push('--volume-max-files', String(volOpts.maxFilesPerVolume));
        }
        if (spec.scope) workerArgs.push('--scope', spec.scope);
        if (effectiveServiceBox) workerArgs.push('--box', effectiveServiceBox);
        const w = await runCartridgeWorker(cliSelfPath, workerArgs);
        return w.ok
          ? { ok: true, subsystemId: spec.subsystemId, report: w.report }
          : { ok: false, subsystemId: spec.subsystemId, error: w.error };
      };

      const workerCount = Math.min(jobs, specs.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            const idx = nextIdx;
            nextIdx += 1;
            if (idx >= specs.length) return;
            results[idx] = await runOne(specs[idx]);
          }
        }),
      );

      const built = [];
      const failedSubsystems = [];
      for (const r of results) {
        if (r.ok) {
          built.push(r.report);
        } else {
          failedSubsystems.push({
            subsystemId: r.subsystemId,
            ...(r.errorCode ? { errorCode: r.errorCode } : {}),
            error: r.error,
          });
        }
      }
      let ok = failedSubsystems.length === 0;
      if (!ok) {
        process.exitCode = 1;
      }
      let l0Index = null;
      if (built.length > 0) {
        try {
          l0Index = buildShelfL0Index(resolvedOutDir);
        } catch (err) {
          ok = false;
          process.exitCode = 1;
          l0Index = {
            ok: false,
            errorCode: 'L0_BUILD_FAILED',
            ...(err instanceof ShelfL0Error ? { shelfErrorCode: err.code } : {}),
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }
      console.log(
        JSON.stringify(
          {
            ok,
            repoRoot,
            outDir: resolvedOutDir,
            jobs,
            totalSubsystems: specs.length,
            succeededCount: built.length,
            failedCount: failedSubsystems.length,
            failedSubsystems,
            cartridges: built,
            l0Index,
            ...(l0Index && l0Index.ok ? { l0IndexPath: path.join(resolvedOutDir, 'l0-routing.bin') } : {}),
          },
          null,
          2,
        ),
      );
      return;
    }

    if (action === 'rebuild' || action === 'reroll') {
      const repoArg = flags.repo ?? flags['repo-root'];
      const dirArg = flags.dir ?? flags['out-dir'];
      if (!repoArg || !dirArg) {
        console.error(
          'Usage: odin-cli cartridge rebuild --repo <path> --dir <outDir> [--incremental] [--full] [--manifest <file>] [--subsystems a,b] [--allow-missing] [--follow-includes] [--include-paths a,b] [--max-files N] [--no-tests] [--header-fanout-milli N] [--max-dirty-ratio-milli N]',
        );
        process.exitCode = 1;
        return;
      }
      const repoRoot = path.resolve(repoArg);
      if (!fs.existsSync(repoRoot) || !fs.statSync(repoRoot).isDirectory()) {
        console.error(`Error: --repo path does not exist or is not a directory: ${repoRoot}`);
        process.exitCode = 1;
        return;
      }
      const resolvedOutDir = path.resolve(dirArg);
      const allowMissing = flags['allow-missing'] === '1';
      const maxFilesParsed = parseMaxFilesFlag(flags['max-files'], undefined);
      if (!maxFilesParsed.ok) {
        console.error(JSON.stringify(maxFilesParsed, null, 2));
        process.exitCode = 1;
        return;
      }
      const maxFiles = maxFilesParsed.value;
      const includeSearchPaths = flags['include-paths']
        ? String(flags['include-paths']).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const explicitIds = flags.subsystems
        ? String(flags.subsystems).split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

      let specs;
      if (flags.manifest) {
        const rawManifest = JSON.parse(fs.readFileSync(path.resolve(flags.manifest), 'utf8'));
        const list = Array.isArray(rawManifest) ? rawManifest : (Array.isArray(rawManifest?.subsystems) ? rawManifest.subsystems : []);
        specs = validateManifestSpecs(repoRoot, list, allowMissing);
        const missing = specs.filter((s) => s.missingIncludeRoot);
        if (missing.length > 0) {
          for (const m of missing) {
            console.error(`Error [MISSING_ROOT]: subsystem "${m.subsystemId}" declared missing root(s): ${m.missingIncludeRoot}`);
          }
          console.log(
            JSON.stringify(
              {
                ok: false,
                errorCode: 'MISSING_ROOT',
                failedSubsystems: missing.map((m) => ({
                  subsystemId: m.subsystemId,
                  errorCode: 'MISSING_ROOT',
                  error: `MISSING_ROOT: Subsystem root directory does not exist: ${m.missingIncludeRoot}`,
                })),
              },
              null,
              2,
            ),
          );
          process.exitCode = 1;
          return;
        }
      } else if (!explicitIds && fs.existsSync(resolvedOutDir)) {
        const entries = fs.readdirSync(resolvedOutDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        specs = [];
        for (const ent of entries) {
          if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
          const romDir = path.join(resolvedOutDir, ent.name);
          const l1 = loadCartridgeMerkleLid(romDir);
          const cat = l1 ? null : loadSubsystemCartridgeCatalog(romDir);
          if (!l1 && !cat) continue;
          specs.push({
            subsystemId: ent.name,
            includeRoots: l1 ? [...l1.includeRoots] : [...cat.includeRoots],
            ...(l1?.scope ? { scope: l1.scope } : cat?.scope ? { scope: cat.scope } : {}),
            ...(flags['follow-includes'] === '1' ? { followIncludes: true } : {}),
            ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
            ...(maxFiles !== undefined ? { maxFiles } : {}),
            includeTests: flags['no-tests'] !== '1',
          });
        }
        if (specs.length === 0) {
          specs = discoverCartridgeSubsystemSpecs(repoRoot);
        }
      } else {
        specs = discoverCartridgeSubsystemSpecs(repoRoot, explicitIds).map((s) => ({
          ...s,
          ...(flags['follow-includes'] === '1' ? { followIncludes: true } : {}),
          ...(includeSearchPaths && includeSearchPaths.length > 0 ? { includeSearchPaths } : {}),
          ...(maxFiles !== undefined ? { maxFiles } : {}),
          includeTests: flags['no-tests'] !== '1',
        }));
      }

      if (specs.length === 0) {
        console.error(`No subsystem cartridges found to rebuild under ${resolvedOutDir}`);
        process.exitCode = 1;
        return;
      }

      const forceFull = flags.full === '1' || flags['force-full'] === '1';
      const report = runNottCartridgeIncrementalRebuild({
        repoRoot,
        outDir: resolvedOutDir,
        specs,
        forceFull,
        ...(flags['header-fanout-milli'] !== undefined ? { headerFanoutThresholdMilli: Number(flags['header-fanout-milli']) } : {}),
        ...(flags['max-dirty-ratio-milli'] !== undefined ? { maxIncrementalDirtyRatioMilli: Number(flags['max-dirty-ratio-milli']) } : {}),
      });
      const escalationReasons = Array.from(
        new Set(report.cartridges.flatMap((c) => c.escalationReasons ?? [])),
      ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const bytesWritten = report.cartridges.reduce((sum, c) => sum + (c.bytesWritten ?? 0), 0);
      const totalCartridgeBytes = report.cartridges.reduce((sum, c) => sum + (c.totalCartridgeBytes ?? 0), 0);
      const mode = report.cartridges.some((c) => c.mode === 'full_rebuild')
        ? 'full_rebuild'
        : report.cartridges.some((c) => c.mode === 'incremental_merkle')
          ? 'incremental_merkle'
          : 'noop';
      console.log(
        JSON.stringify(
          {
            ok: report.ok,
            mode,
            escalationReasons,
            bytesWritten,
            totalCartridgeBytes,
            rewriteRatio: totalCartridgeBytes > 0 ? bytesWritten / totalCartridgeBytes : 0,
            merkleLidSha256: report.publicRootSha256,
            rootSha256: report.rootSha256,
            publicRootSha256: report.publicRootSha256,
            rootLidPath: report.rootLidPath,
            cartridges: report.cartridges,
          },
          null,
          2,
        ),
      );
      return;
    }

    const dirArg = flags.dir ?? flags['out-dir'];
    if (!dirArg) {
      console.error('Usage: odin-cli cartridge <build|build-all|build-index|rebuild|reroll|compact|list|query|boundaries> --dir <dir> [...]');
      process.exitCode = 1;
      return;
    }
    if (action === 'build-index') {
      try {
        const report = buildShelfL0Index(
          path.resolve(dirArg),
          flags.out ? { outPath: path.resolve(String(flags.out)) } : {},
        );
        console.log(JSON.stringify(report, null, 2));
      } catch (err) {
        if (err instanceof ShelfL0Error) {
          console.error(
            JSON.stringify(
              {
                ok: false,
                errorCode: err.code,
                error: err.message,
                indexPath: err.indexPath,
                remediation: err.remediation,
              },
              null,
              2,
            ),
          );
          process.exitCode = 1;
          return;
        }
        throw err;
      }
      return;
    }
    const role = flags.role === 'external' ? 'external' : 'creator';
    const shelfOpts = {
      ...(flags['l0-index']
        ? { l0IndexPath: path.resolve(String(flags['l0-index'])), strictL0Index: true }
        : {}),
      readOnlyL0Index: true,
    };
    const shelf = new SubsystemCartridgeShelf(path.resolve(dirArg), shelfOpts);
    try {
      if (action === 'list') {
        let cartridges;
        try {
          cartridges = shelf.listAvailable(role);
        } catch (err) {
          if (err instanceof ShelfL0Error) {
            console.error(
              JSON.stringify(
                {
                  ok: false,
                  errorCode: err.code,
                  error: err.message,
                  indexPath: err.indexPath,
                  remediation: err.remediation,
                },
                null,
                2,
              ),
            );
            process.exitCode = 1;
            return;
          }
          throw err;
        }
        const flagSet = new Set();
        const truncatedCartridges = [];
        for (const c of cartridges) {
          if (c.truncated) truncatedCartridges.push(c.subsystemId);
          for (const f of c.flags ?? []) flagSet.add(f);
        }
        const aggFlags = Array.from(flagSet).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        const truncated = truncatedCartridges.length > 0;
        const truncatedReason = aggFlags.filter((f) => f !== 'SINGLE_FILE_SPLIT' && f !== 'MISSING_ROOT').join(',') || (truncated ? 'TRUNCATED' : null);
        if (truncated || aggFlags.includes('CHUNK_OVERFLOW')) {
          console.error(`Warning [TRUNCATED]: shelf "${shelf.cartridgesDir}" has truncated cartridge(s): ${truncatedCartridges.join(', ')} (flags=${aggFlags.join(',') || 'TRUNCATED'})`);
        }
        console.log(
          JSON.stringify(
            {
              ok: true,
              shelfVersion: SHELF_VERSION,
              cartridgesDir: shelf.cartridgesDir,
              count: cartridges.length,
              truncated,
              truncatedReason,
              flags: aggFlags,
              truncatedCartridges,
              cartridges,
            },
            null,
            2,
          ),
        );
        return;
      }
      if (action === 'compact') {
        const retentionArg = flags['retention-generations'];
        const retentionGenerations =
          retentionArg !== undefined ? Number(retentionArg) : undefined;
        try {
          const compactReport = shelf.compactL0Index({
            ...(retentionGenerations !== undefined && Number.isFinite(retentionGenerations)
              ? { retentionGenerations }
              : {}),
            ...(flags.out ? { outPath: path.resolve(String(flags.out)) } : {}),
          });
          console.log(JSON.stringify(compactReport, null, 2));
        } catch (err) {
          if (err instanceof ShelfL0Error) {
            console.error(
              JSON.stringify(
                {
                  ok: false,
                  errorCode: err.code,
                  error: err.message,
                  indexPath: err.indexPath,
                  remediation: err.remediation,
                },
                null,
                2,
              ),
            );
            process.exitCode = 1;
            return;
          }
          throw err;
        }
        return;
      }
      if (action === 'query') {
        const symPrefix = flags['symbol-prefix'];
        const filePrefix = flags['file-prefix'];
        const isPrefixMode = flags.prefix === '1' || Boolean(symPrefix) || Boolean(filePrefix);
        const sym = symPrefix ?? flags.symbol;
        const file = filePrefix ?? flags.file;
        if (!sym && !file) {
          console.error('Usage: odin-cli cartridge query --dir <dir> (--symbol <name> | --file <relPath> | --symbol-prefix <pfx> | --file-prefix <pfx>) [--prefix] [--max-hits N] [--max-blocks N] [--subsystem <id1,id2>] [--l0-index <path>] [--role creator|external]');
          process.exitCode = 1;
          return;
        }
        const rawSubFilter = flags.subsystem ?? flags.subsystems;
        const subsystemIds = rawSubFilter
          ? String(rawSubFilter).split(',').map((s) => s.trim()).filter(Boolean)
          : undefined;
        if (subsystemIds) {
          for (const sid of subsystemIds) {
            if (!isValidCliSubsystemId(sid)) {
              console.error(
                JSON.stringify(
                  {
                    ok: false,
                    errorCode: 'INVALID_SUBSYSTEM_ID',
                    error: `Invalid subsystem cartridge id: "${sid}"`,
                  },
                  null,
                  2,
                ),
              );
              process.exitCode = 1;
              return;
            }
          }
        }
        const maxPrefixHitsRaw = flags['max-prefix-hits'] ?? flags['max-hits'];
        const maxBlocksRaw = flags['max-blocks-scanned'] ?? flags['max-blocks'];
        const qOpts = {
          role,
          autoMount: false,
          ...(subsystemIds && subsystemIds.length > 0 ? { subsystemIds } : {}),
          ...(maxPrefixHitsRaw !== undefined && Number.isFinite(Number(maxPrefixHitsRaw))
            ? { maxPrefixHits: Number(maxPrefixHitsRaw) }
            : {}),
          ...(maxBlocksRaw !== undefined && Number.isFinite(Number(maxBlocksRaw))
            ? { maxBlocksScanned: Number(maxBlocksRaw) }
            : {}),
        };
        let res;
        try {
          if (isPrefixMode) {
            res = sym
              ? shelf.querySymbolPrefixWithHonesty(String(sym), qOpts)
              : shelf.queryFilePrefixWithHonesty(String(file), qOpts);
          } else {
            res = sym
              ? shelf.querySymbolWithHonesty(String(sym), qOpts)
              : shelf.queryFileWithHonesty(String(file), qOpts);
          }
        } catch (err) {
          if (err instanceof ShelfL0Error) {
            console.error(
              JSON.stringify(
                {
                  ok: false,
                  errorCode: err.code,
                  error: err.message,
                  indexPath: err.indexPath,
                  remediation: err.remediation,
                },
                null,
                2,
              ),
            );
            process.exitCode = 1;
            return;
          }
          throw err;
        }
        console.log(
          JSON.stringify(
            isPrefixMode
              ? {
                  ok: true,
                  hits: res.hits,
                  matchedKeys: res.matchedKeys,
                  usedL0Index: res.usedL0Index,
                  blocksScanned: res.blocksScanned,
                  truncated: res.truncated,
                  truncatedReason: res.truncatedReason,
                  maxPrefixHits: res.maxPrefixHits,
                  maxBlocksScanned: res.maxBlocksScanned,
                  indexStatus: res.indexStatus,
                  answerLabel: res.answerLabel,
                  canAssertAbsent: res.canAssertAbsent,
                  truncatedCartridges: res.truncatedCartridges,
                  openedCartridges: res.openedCartridges,
                  catalogsLoaded: res.catalogsLoaded,
                }
              : {
                  ok: true,
                  hits: res.hits,
                  usedL0Index: res.usedL0Index,
                  indexStatus: res.indexStatus,
                  answerLabel: res.answerLabel,
                  canAssertAbsent: res.canAssertAbsent,
                  truncatedCartridges: res.truncatedCartridges,
                  openedCartridges: res.openedCartridges,
                  catalogsLoaded: res.catalogsLoaded,
                },
            null,
            2,
          ),
        );
        return;
      }
      if (action === 'boundaries') {
        let report;
        try {
          report = shelf.analyzeCrossCartridgeBoundaries(role);
        } catch (err) {
          if (err instanceof ShelfL0Error) {
            console.error(
              JSON.stringify(
                {
                  ok: false,
                  errorCode: err.code,
                  error: err.message,
                  indexPath: err.indexPath,
                  remediation: err.remediation,
                },
                null,
                2,
              ),
            );
            process.exitCode = 1;
            return;
          }
          throw err;
        }
        console.log(JSON.stringify(report, null, 2));
        return;
      }
      console.error(`Unknown cartridge action: ${action}. Expected one of: build, build-all, build-index, rebuild, reroll, compact, list, query, boundaries`);
      process.exitCode = 1;
    } finally {
      shelf.closeAll();
    }
    return;
  }

  if (cmd === 'export') {
    const emitErr = (errorCode, error, extra = {}) => {
      console.error(JSON.stringify({ ok: false, errorCode, error, ...extra }, null, 2));
      process.exitCode = 1;
    };

    const rawFormat = typeof flags.format === 'string' ? flags.format.trim().toLowerCase() : '';
    const format =
      rawFormat === 'mmd' || rawFormat === 'mermaid'
        ? 'mmd'
        : rawFormat === 'opml'
          ? 'opml'
          : '';
    if (!format) {
      emitErr(
        'INVALID_FLAG_VALUE',
        `Invalid or missing --format value "${String(flags.format ?? '')}". Expected mmd, mermaid, or opml.`,
      );
      return;
    }

    const rawRole = flags.role !== undefined ? String(flags.role).trim().toLowerCase() : 'external';
    if (rawRole !== 'external' && rawRole !== 'creator') {
      emitErr(
        'INVALID_FLAG_VALUE',
        `Invalid --role value "${String(flags.role)}". Expected external or creator.`,
      );
      return;
    }
    const role = rawRole;

    const validClearances = new Set(['public', 'known-to-related', 'hidden', 'author-only']);
    let observerClearance;
    if (flags.clearance !== undefined) {
      const c = String(flags.clearance).trim().toLowerCase();
      if (!validClearances.has(c)) {
        emitErr(
          'INVALID_FLAG_VALUE',
          `Invalid --clearance value "${String(flags.clearance)}". Expected public, known-to-related, hidden, or author-only.`,
        );
        return;
      }
      observerClearance = c;
    }

    const maxDepthParsed = parsePositiveIntFlagStrict('max-depth', flags['max-depth']);
    if (maxDepthParsed && !maxDepthParsed.ok) {
      emitErr(maxDepthParsed.errorCode, maxDepthParsed.error);
      return;
    }
    const maxNodesParsed = parsePositiveIntFlagStrict('max-nodes', flags['max-nodes']);
    if (maxNodesParsed && !maxNodesParsed.ok) {
      emitErr(maxNodesParsed.errorCode, maxNodesParsed.error);
      return;
    }

    const rawOrder = flags.order !== undefined ? String(flags.order).trim().toLowerCase() : 'bfs';
    if (rawOrder !== 'dfs' && rawOrder !== 'bfs') {
      emitErr(
        'INVALID_FLAG_VALUE',
        `Invalid --order value "${String(flags.order)}". Expected dfs or bfs.`,
      );
      return;
    }
    const order = rawOrder;
    const includeOmittedMarker = flags['include-omitted-marker'] === '1';
    const deterministicDateCreated =
      typeof flags['date-created'] === 'string' && flags['date-created'].trim()
        ? flags['date-created'].trim()
        : undefined;

    const hasCartridge = typeof flags['cartridge-dir'] === 'string' && flags['cartridge-dir'].trim().length > 0;
    const hasShelf = typeof flags['shelf-dir'] === 'string' && flags['shelf-dir'].trim().length > 0;
    const hasVaultPath = typeof flags['vault-path'] === 'string' && flags['vault-path'].trim().length > 0;
    const hasDataDir = typeof flags['data-dir'] === 'string' && flags['data-dir'].trim().length > 0;
    const inputCount = (hasCartridge ? 1 : 0) + (hasShelf ? 1 : 0) + (hasVaultPath ? 1 : 0) + (hasDataDir ? 1 : 0);
    if (inputCount === 0) {
      emitErr(
        'MISSING_INPUT',
        'Usage: odin-cli export --format <mmd|opml> (--cartridge-dir <dir> | --shelf-dir <dir> | --vault-path <file> | --data-dir <dir> [--vault <id> | --workspace <id>]) [--order bfs|dfs] [--role external|creator] [--clearance <level>] [--max-depth N] [--max-nodes N] [--no-seams] [--title <text>] [--out <file>]',
      );
      return;
    }
    if (inputCount > 1) {
      emitErr(
        'INVALID_FLAG_VALUE',
        'Specify exactly one input source: --cartridge-dir, --shelf-dir, --vault-path, or --data-dir.',
      );
      return;
    }

    let exportTree;
    try {
      if (hasCartridge) {
        const cartDir = path.resolve(String(flags['cartridge-dir']).trim());
        if (!fs.existsSync(cartDir) || !fs.statSync(cartDir).isDirectory()) {
          emitErr('INPUT_NOT_FOUND', `Cartridge directory does not exist: ${cartDir}`);
          return;
        }
        const stackTree = loadCartridgeStackTree(cartDir);
        exportTree = buildExportTreeFromCartridgeStackTree(stackTree);
      } else if (hasShelf) {
        const shelfDir = path.resolve(String(flags['shelf-dir']).trim());
        if (!fs.existsSync(shelfDir) || !fs.statSync(shelfDir).isDirectory()) {
          emitErr('INPUT_NOT_FOUND', `Shelf directory does not exist: ${shelfDir}`);
          return;
        }
        const entries = fs
          .readdirSync(shelfDir, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => e.name)
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        const children = [];
        for (const name of entries) {
          const subDir = path.join(shelfDir, name);
          if (!fs.existsSync(path.join(subDir, CARTRIDGE_STACK_MANIFEST_FILENAME))) continue;
          const stackTree = loadCartridgeStackTree(subDir);
          children.push(buildExportTreeFromCartridgeStackTree(stackTree));
        }
        children.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const shelfLabel = path.basename(shelfDir) || 'shelf';
        exportTree = {
          id: `shelf:${shelfLabel}`,
          kind: 'shelf',
          label: shelfLabel,
          parentContainerId: null,
          childIds: children.map((c) => c.id),
          boundary: {
            state: 'open',
            epistemicPermMilli: 1000,
            causalPermMilli: 1000,
            kineticPermMilli: 1000,
            physicalPermMilli: 1000,
            clearance: 'public',
          },
          children,
        };
      } else {
        const workspaceId = String(flags.vault ?? flags.workspace ?? 'default').trim() || 'default';
        const vaultPath = hasVaultPath
          ? path.resolve(String(flags['vault-path']).trim())
          : resolveWorkspacePaths(path.resolve(String(flags['data-dir']).trim()), workspaceId).vaultPath;
        if (!fs.existsSync(vaultPath) || !fs.statSync(vaultPath).isFile()) {
          emitErr('INPUT_NOT_FOUND', `Vault file does not exist: ${vaultPath}`);
          return;
        }
        const vault = loadWorldVaultFromDisk(vaultPath);
        if (!vault) {
          emitErr('INPUT_NOT_FOUND', `Unable to load vault file: ${vaultPath}`);
          return;
        }
        exportTree = buildExportTreeFromVault({
          cards: vault.cards ?? [],
          workspaceId,
        });
      }
    } catch (err) {
      if (err instanceof ShelfL0Error) {
        emitErr(err.code, err.message, {
          indexPath: err.indexPath,
          remediation: err.remediation,
        });
        return;
      }
      throw err;
    }

    const exportOpts = {
      role,
      order,
      ...(observerClearance ? { observerClearance } : {}),
      ...(maxDepthParsed ? { maxDepth: maxDepthParsed.value } : {}),
      ...(maxNodesParsed ? { maxNodes: maxNodesParsed.value } : {}),
      ...(includeOmittedMarker ? { includeOmittedMarker: true } : {}),
      ...(deterministicDateCreated ? { deterministicDateCreated } : {}),
      ...(flags['no-seams'] === '1' ? { includeSeams: false } : {}),
      ...(typeof flags.title === 'string' && flags.title.trim() ? { title: flags.title.trim() } : {}),
    };
    const { content: rendered, stats } =
      format === 'mmd'
        ? exportYggdrasilMermaid(exportTree, exportOpts)
        : exportYggdrasilOpml(exportTree, exportOpts);

    if (typeof flags.out === 'string' && flags.out.trim()) {
      const outPath = path.resolve(flags.out.trim());
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const tmpPath = `${outPath}.tmp-${process.pid}`;
      fs.writeFileSync(tmpPath, rendered, 'utf8');
      fs.renameSync(tmpPath, outPath);
      console.log(
        JSON.stringify(
          {
            ok: true,
            format,
            order,
            outPath,
            bytes: Buffer.byteLength(rendered, 'utf8'),
            emittedNodes: stats.emittedNodes,
            omittedNodes: stats.omittedNodes,
            truncated: stats.truncatedByNodes || stats.truncatedByDepth,
            truncatedByNodes: stats.truncatedByNodes,
            truncatedByDepth: stats.truncatedByDepth,
          },
          null,
          2,
        ),
      );
    } else {
      process.stdout.write(rendered);
    }
    return;
  }

  console.error(`Unknown command: ${cmd}. Expected one of: doctor, trace, snapshot, diff, status, ast-ear, index-repo, seams, cartridge, export, demo, luck-meter`);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exitCode = 1;
});
