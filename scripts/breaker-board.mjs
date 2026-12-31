#!/usr/bin/env node
// @target: /scripts/breaker-board.mjs | @lang: javascript | @theory: Repo-Agnostic Test-Time Circuit Runner & LOTO Receipt Emitter
// @intent: Execute only blast_radius-selected test circuits (or fail-closed M0:master) against any indexed repo with realpath containment, argv-only subprocesses, out-of-band raw logs, and compact deterministic receipts.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  indexRepositoryWithVor,
  loadWorldVaultFromDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  formatGjallarhornReceipt,
  isContainedInside,
  isGjallarhornAmbiguous,
  loadChangedFileContentsFromRepo,
  soundGjallarhornPlan,
} from '../packages/mcp/dist/index.js';

function parseArgs(argv) {
  const opts = {
    repoRoot: process.cwd(),
    changed: [],
    failingSymbols: [],
    gitDiff: false,
    master: false,
    manifestPath: '',
    vaultDir: '',
    vaultFile: 'vault.json',
    dryRun: false,
    json: false,
    hubThresholdPct: undefined,
    base: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--repo-root' && argv[i + 1]) {
      opts.repoRoot = argv[++i];
    } else if (arg.startsWith('--repo-root=')) {
      opts.repoRoot = arg.slice('--repo-root='.length);
    } else if (arg === '--changed' && argv[i + 1]) {
      opts.changed.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--changed=')) {
      opts.changed.push(...arg.slice('--changed='.length).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--failing' && argv[i + 1]) {
      opts.failingSymbols.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--git-diff') {
      opts.gitDiff = true;
    } else if (arg === '--master') {
      opts.master = true;
    } else if (arg === '--manifest' && argv[i + 1]) {
      opts.manifestPath = argv[++i];
    } else if (arg.startsWith('--manifest=')) {
      opts.manifestPath = arg.slice('--manifest='.length);
    } else if (arg === '--vault-dir' && argv[i + 1]) {
      opts.vaultDir = argv[++i];
    } else if (arg.startsWith('--vault-dir=')) {
      opts.vaultDir = arg.slice('--vault-dir='.length);
    } else if (arg === '--vault' && argv[i + 1]) {
      opts.vaultFile = argv[++i];
    } else if (arg.startsWith('--vault=')) {
      opts.vaultFile = arg.slice('--vault='.length);
    } else if (arg === '--hub-threshold' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0 && n <= 100) opts.hubThresholdPct = Math.trunc(n);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--base' && argv[i + 1]) {
      opts.base = argv[++i];
    } else if (arg.startsWith('--base=')) {
      opts.base = arg.slice('--base='.length);
    }
  }
  return opts;
}

function assertContainedExistingPath(rootReal, rawPath, label) {
  const resolved = path.isAbsolute(rawPath) ? rawPath : path.resolve(rootReal, rawPath);
  let real;
  try {
    real = fs.realpathSync(resolved);
  } catch (err) {
    throw new Error(`Cannot resolve ${label} "${rawPath}": ${err.message}`);
  }
  if (!isContainedInside(rootReal, real)) {
    throw new Error(`Path escape rejected for ${label} "${rawPath}" (outside repoRoot)`);
  }
  return real;
}

function sanitizeSlug(raw) {
  return String(raw || 'circuit')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'circuit';
}

function getShortSha(repoReal) {
  try {
    const out = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: repoReal,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{4,40}$/i.test(out) ? out.toLowerCase() : 'nogit';
  } catch {
    return 'nogit';
  }
}

function getGitChangedFiles(repoReal) {
  try {
    const out = execFileSync('git', ['diff', '--name-only'], {
      cwd: repoReal,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function parseCompactFailures(rawOutput) {
  const lines = String(rawOutput || '').split(/\r?\n/);
  const failures = [];
  for (let i = 0; i < lines.length && failures.length < 3; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const tapFail = /^not ok \d+\b/.test(line);
    const isFailHeader =
      line.startsWith('✖ ') ||
      line.startsWith('FAIL ') ||
      /^test at /.test(line) ||
      /^AssertionError/.test(line) ||
      tapFail;
    if (!isFailHeader) continue;

    let location = 'test';
    let summary = line.replace(/^[✖\s]+/, '').slice(0, 140);
    if (tapFail) {
      summary = line.replace(/^not ok \d+\s*-?\s*/, '').slice(0, 140) || line.slice(0, 140);
      for (let j = i + 1; j < lines.length && j <= i + 24; j += 1) {
        const look = lines[j].trim();
        if (!look) continue;
        if (/^not ok \d+\b/.test(look) || /^# Subtest:/.test(look) || /^1\.\.\d+/.test(look)) break;
        if (look.startsWith('location:')) {
          location = look.slice('location:'.length).trim().replace(/^['"]|['"]$/g, '').slice(0, 100);
        } else if (look === 'error: |-' || look === 'error: |') {
          const errLine = (lines[j + 1] || '').trim();
          if (errLine) summary = errLine.slice(0, 140);
        } else if (look.startsWith('error:') && look !== 'error:') {
          summary = look.slice('error:'.length).trim().replace(/^['"]|['"]$/g, '').slice(0, 140) || summary;
        }
      }
    } else if (/^test at /.test(line)) {
      location = line.slice('test at '.length).trim().slice(0, 100);
      const next = (lines[i + 1] || '').trim();
      const next2 = (lines[i + 2] || '').trim();
      summary = (next2 || next || 'failed').replace(/^[✖\s]+/, '').slice(0, 140);
      i += next2 ? 2 : next ? 1 : 0;
    } else if (/^AssertionError/.test(line)) {
      const locMatch = /\(([^)]+:\d+:\d+)\)/.exec(rawOutput.slice(0, 8000));
      if (locMatch) location = locMatch[1].slice(0, 100);
    }
    failures.push({ location, summary });
  }
  return failures;
}

function splitCommandArgv(cmd) {
  if (Array.isArray(cmd)) return cmd.map((s) => String(s));
  if (typeof cmd === 'string' && cmd.trim()) {
    return cmd.trim().split(/\s+/).filter(Boolean);
  }
  return [];
}

function runArgvCommand(argv, cwd, circuitId, sha) {
  const started = Date.now();
  const safeId = sanitizeSlug(circuitId);
  const fullLogPath = path.join(os.tmpdir(), `breaker-${sha}-${safeId}.log`);
  const childEnv = {
    ...process.env,
    NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=96 --max-semi-space-size=2',
  };
  // Prevent nested node --test runners from hijacking a parent test runner's IPC/context.
  delete childEnv.NODE_TEST_CONTEXT;
  const res = spawnSync(argv[0], argv.slice(1), {
    cwd,
    encoding: 'utf8',
    shell: false,
    env: childEnv,
  });
  const combined = `${res.stdout || ''}${res.stderr || ''}${res.error ? `\nSPAWN ERROR: ${res.error.message}` : ''}`;
  fs.writeFileSync(fullLogPath, combined, 'utf8');
  const durationMs = Date.now() - started;
  const passed = res.status === 0 && !res.error;
  return {
    circuitId,
    passed,
    durationMs,
    fullLogPath,
    ...(passed ? {} : { failures: parseCompactFailures(combined) }),
  };
}

function detectMasterArgv(repoReal, manifest, allCircuits) {
  if (manifest?.masterCommand) {
    const argv = splitCommandArgv(manifest.masterCommand);
    if (argv.length > 0) return argv;
  }
  const allTestFiles = [];
  for (const c of allCircuits) {
    for (const tf of c.testFiles) allTestFiles.push(tf);
  }
  const jsTests = allTestFiles.filter((f) => /\.(?:mjs|cjs|js)$/i.test(f));
  if (jsTests.length > 0) {
    return [process.execPath, '--max-old-space-size=96', '--max-semi-space-size=2', '--test', '--test-concurrency=1', ...jsTests];
  }
  if (fs.existsSync(path.join(repoReal, 'Cargo.toml'))) return ['cargo', 'test'];
  if (fs.existsSync(path.join(repoReal, 'pyproject.toml'))) return ['pytest'];
  if (fs.existsSync(path.join(repoReal, 'go.mod'))) return ['go', 'test', './...'];
  return [];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoReal = fs.realpathSync(path.resolve(opts.repoRoot));

  // Optional manifest with strict realpath containment inside repoRoot.
  let manifest;
  if (opts.manifestPath) {
    const absManifest = assertContainedExistingPath(repoReal, opts.manifestPath, 'manifest');
    manifest = JSON.parse(fs.readFileSync(absManifest, 'utf8'));
  } else {
    const defaultManifest = path.join(repoReal, 'breaker-board.json');
    if (fs.existsSync(defaultManifest)) {
      const absManifest = assertContainedExistingPath(repoReal, defaultManifest, 'manifest');
      manifest = JSON.parse(fs.readFileSync(absManifest, 'utf8'));
    }
  }

  // Validate any changedPaths that point at filesystem paths against repoRoot containment.
  const rawChanged = [...opts.changed];
  if (opts.gitDiff) {
    rawChanged.push(...getGitChangedFiles(repoReal));
  }
  for (const ch of rawChanged) {
    if (path.isAbsolute(ch)) {
      assertContainedExistingPath(repoReal, ch, 'changedPath');
      continue;
    }
    const candidate = path.resolve(repoReal, ch);
    if (ch.includes('..') || fs.existsSync(candidate)) {
      const rel = path.relative(repoReal, candidate);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Path escape rejected for changedPath "${ch}" (outside repoRoot)`);
      }
      if (fs.existsSync(candidate)) {
        assertContainedExistingPath(repoReal, ch, 'changedPath');
      }
    }
  }

  // Load vault or index target repo in-memory with includeTests: true.
  let world;
  if (opts.vaultDir) {
    const resolvedVaultDir = path.resolve(opts.vaultDir);
    const vaultPath = path.isAbsolute(opts.vaultFile)
      ? path.resolve(opts.vaultFile)
      : path.resolve(resolvedVaultDir, opts.vaultFile);
    if (!path.isAbsolute(opts.vaultFile)) {
      const rel = path.relative(resolvedVaultDir, vaultPath);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Path escape rejected for --vault "${opts.vaultFile}" (outside vaultDir)`);
      }
    }
    const loaded = loadWorldVaultFromDisk(vaultPath);
    if (!loaded) {
      throw new Error(`Failed to load vault from "${vaultPath}"`);
    }
    world = {
      cards: new Map(loaded.cards.map((c) => [c.nuid, c])),
      nuidAliases: new Map((loaded.nuidAliases ?? []).map((a) => [a.aliasNuid, a])),
      links: loaded.links ?? [],
      epistemicEvents: loaded.epistemicEvents ?? [],
      memories: loaded.memories ?? [],
      whispers: new Map(),
      changes: loaded.recentChanges ?? [],
      tick: loaded.tick ?? 0,
      settings: loaded.settings ?? {},
    };
  } else {
    const ast = indexRepositoryWithVor({ repoRoot: repoReal, includeTests: true });
    world = ast.engine.store.getWorld('default');
  }

  const obsCtx = { observer: 'breaker-cli', role: 'creator', actingForCreator: true };
  const plan = soundGjallarhornPlan(world, obsCtx, {
    changedPaths: rawChanged,
    failingSymbols: opts.failingSymbols,
    manifest,
    changedFileContents: loadChangedFileContentsFromRepo(repoReal, rawChanged, opts.base || undefined),
    ...(opts.hubThresholdPct !== undefined ? { hubThresholdPct: opts.hubThresholdPct } : {}),
  });

  if (isGjallarhornAmbiguous(plan)) {
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    } else {
      process.stderr.write(`Ambiguous ref "${plan.ref}": ${plan.candidates.map((c) => `${c.title} (${c.nuid})`).join(', ')}\n`);
    }
    process.exit(2);
  }

  const sha = getShortSha(repoReal);
  const executions = [];
  let masterExecuted = false;
  let masterPassed = false;

  if (!opts.dryRun) {
    if (opts.master || plan.escalatedToMaster) {
      const masterArgv = detectMasterArgv(repoReal, manifest, plan.allCircuits);
      if (masterArgv.length === 0) {
        throw new Error('M0:master required but no test runner command could be detected or configured');
      }
      const ex = runArgvCommand(masterArgv, repoReal, 'M0-master', sha);
      executions.push(ex);
      masterExecuted = true;
      masterPassed = ex.passed;
    } else {
      for (const c of plan.selectedCircuits) {
        const argv = c.command
          ? splitCommandArgv(c.command)
          : [
              process.execPath,
              '--max-old-space-size=96',
              '--max-semi-space-size=2',
              '--test',
              '--test-concurrency=1',
              ...c.testFiles,
            ];
        executions.push(runArgvCommand(argv, repoReal, c.id, sha));
      }
    }
  }

  const receipt = formatGjallarhornReceipt({
    plan,
    executions,
    masterExecuted,
    masterPassed,
  });

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ plan, executions, masterExecuted, masterPassed, receipt }, null, 2)}\n`);
  } else {
    process.stdout.write(`${receipt}\n`);
  }

  if (executions.some((e) => !e.passed)) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  process.stderr.write(`[breaker-board] ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(2);
}
