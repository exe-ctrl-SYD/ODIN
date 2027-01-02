#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/contract-drift-check.mjs | @lang: javascript | @theory: Static Contract & Normalization Parity Tripwire
// @intent: Catch sibling build/CLI normalization drift (PR #48 class) and stale test assertions targeting emptied/moved slim card envelope fields.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SIBLING_BUILD_SCRIPTS = [
  { relPath: 'packages/core/scripts/copy-catalog.mjs', expectExternalCore: false },
  { relPath: 'packages/core-store-json/scripts/finalize-dist.mjs', expectExternalCore: true },
  { relPath: 'packages/mcp/scripts/build-dist.mjs', expectExternalCore: true },
];

const DEFAULT_MOVED_FIELD_TOKENS = [
  'Members:',
  'Calls:',
  'members_preview',
  'calls_preview',
  'const_table_summary',
];

const TEC_CARD_VAR_RE = /\b(?:fnCard|ifaceCard|classCard|symCard|tecCard)\??\.content\b/;
const NON_EMPTY_CONTENT_CHECK_RE =
  /(?:\bassert\.ok\s*\([^)]*(?:fnCard|ifaceCard|classCard|symCard|tecCard)\??\.content\b|\bassert\.match\s*\([^)]*(?:fnCard|ifaceCard|classCard|symCard|tecCard)\??\.content\b|(?:fnCard|ifaceCard|classCard|symCard|tecCard)\??\.content\??\.(?:includes|match|startsWith|endsWith)\s*\()/;

function readIfExists(absPath) {
  try {
    return fs.readFileSync(absPath, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Verifies sibling normalization parity across `scripts/odin-cli.mjs` (`cartridge build-all`
 * serial and worker paths) and sibling package build scripts.
 */
export function checkSiblingNormalizationParity(repoRoot = REPO_ROOT) {
  const findings = [];

  const cliRel = 'scripts/odin-cli.mjs';
  const cliText = readIfExists(path.join(repoRoot, cliRel));
  if (cliText === null) {
    findings.push({ file: cliRel, line: 1, rule: 'missing_cli_file', snippet: 'Unable to read scripts/odin-cli.mjs' });
  } else {
    const lines = cliText.split(/\r?\n/);
    let foundNormalizedServiceBox = false;
    let foundSerialPass = false;
    let foundWorkerPass = false;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/const\s+effectiveServiceBox\s*=/.test(line)) {
        const windowText = lines.slice(i, Math.min(lines.length, i + 4)).join(' ');
        if (/normalizeRepoScope\s*\(\s*rawEffectiveServiceBox\s*\)/.test(windowText)) {
          foundNormalizedServiceBox = true;
        } else {
          findings.push({
            file: cliRel,
            line: i + 1,
            rule: 'unnormalized_service_box',
            snippet: line.trim(),
          });
        }
      }
      if (/serviceBox:\s*effectiveServiceBox/.test(line)) {
        foundSerialPass = true;
      }
      if (/workerArgs\.push\(\s*'--box'\s*,\s*effectiveServiceBox\s*\)/.test(line)) {
        foundWorkerPass = true;
      }
      if (/serviceBox:\s*rawEffectiveServiceBox/.test(line) || /'--box'\s*,\s*rawEffectiveServiceBox/.test(line)) {
        findings.push({
          file: cliRel,
          line: i + 1,
          rule: 'raw_service_box_bypass',
          snippet: line.trim(),
        });
      }
    }
    if (!foundNormalizedServiceBox) {
      findings.push({
        file: cliRel,
        line: 1,
        rule: 'missing_service_box_normalization',
        snippet: 'effectiveServiceBox must be normalized via normalizeRepoScope(rawEffectiveServiceBox)',
      });
    }
    if (!foundSerialPass || !foundWorkerPass) {
      findings.push({
        file: cliRel,
        line: 1,
        rule: 'service_box_path_parity',
        snippet: `Expected both serial (found=${foundSerialPass}) and worker (found=${foundWorkerPass}) paths to pass effectiveServiceBox`,
      });
    }
  }

  for (const spec of SIBLING_BUILD_SCRIPTS) {
    const text = readIfExists(path.join(repoRoot, spec.relPath));
    if (text === null) {
      findings.push({ file: spec.relPath, line: 1, rule: 'missing_build_script', snippet: 'Build script not found' });
      continue;
    }
    if (!/format\s*:\s*['"]esm['"]/.test(text)) {
      findings.push({ file: spec.relPath, line: 1, rule: 'build_format_drift', snippet: "Missing format: 'esm'" });
    }
    if (!/packages\s*:\s*['"]external['"]/.test(text)) {
      findings.push({ file: spec.relPath, line: 1, rule: 'build_packages_drift', snippet: "Missing packages: 'external'" });
    }
    if (!/index\.d\.ts/.test(text)) {
      findings.push({ file: spec.relPath, line: 1, rule: 'build_dts_drift', snippet: 'Missing index.d.ts emission' });
    }
    if (spec.expectExternalCore && !/external-workspace-core|external-workspace-deps/.test(text)) {
      findings.push({
        file: spec.relPath,
        line: 1,
        rule: 'build_external_core_drift',
        snippet: 'Missing external @workspace/core resolver plugin',
      });
    }
  }

  return findings;
}

/**
 * Scans a test file's text for assertions referencing moved/emptied slim card
 * envelope fields inside `.content` instead of structured `fields.*`.
 */
export function checkCardContractDriftInText(relPath, text, schema = {}) {
  const findings = [];
  const movedTokens = Array.isArray(schema.movedToFieldsPatterns) && schema.movedToFieldsPatterns.length > 0
    ? schema.movedToFieldsPatterns
    : DEFAULT_MOVED_FIELD_TOKENS;

  const lines = String(text ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      continue;
    }
    // Skip lines that explicitly check empty content (valid slim-card assertion)
    if (/assert\.(?:equal|strictEqual)\s*\([^)]*\.content\s*,\s*['"`]['"`]\s*\)/.test(trimmed)) {
      continue;
    }

    if (NON_EMPTY_CONTENT_CHECK_RE.test(trimmed)) {
      findings.push({
        file: relPath,
        line: i + 1,
        rule: 'slim_tec_content_assertion',
        snippet: trimmed.slice(0, 140),
      });
      continue;
    }

    if (TEC_CARD_VAR_RE.test(trimmed) || /\.content\??\.(?:includes|match)\s*\(/.test(trimmed)) {
      for (const tok of movedTokens) {
        if (trimmed.includes(tok)) {
          findings.push({
            file: relPath,
            line: i + 1,
            rule: 'moved_field_in_content',
            snippet: trimmed.slice(0, 140),
          });
          break;
        }
      }
    }
  }

  return findings;
}

function listRepoTestFiles(repoRoot) {
  const scriptsDir = path.join(repoRoot, 'scripts');
  let entries;
  try {
    entries = fs.readdirSync(scriptsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!/\.test\.(?:mjs|js|ts)$/.test(entry.name)) continue;
    files.push(path.join(scriptsDir, entry.name));
  }
  files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return files;
}

export function runContractDriftChecks({ repoRoot = REPO_ROOT, testFiles = null } = {}) {
  const findings = checkSiblingNormalizationParity(repoRoot);
  const targets = Array.isArray(testFiles) ? testFiles : listRepoTestFiles(repoRoot);
  for (const filePath of targets) {
    const absPath = path.resolve(repoRoot, filePath);
    const relPath = path.relative(repoRoot, absPath).replace(/\\/g, '/');
    const text = readIfExists(absPath);
    if (text === null) {
      findings.push({ file: relPath, line: 1, rule: 'missing_test_file', snippet: 'Unable to read test file' });
      continue;
    }
    findings.push(...checkCardContractDriftInText(relPath, text));
  }
  return {
    checkedTestFiles: targets.length,
    findings,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const explicitTestFiles = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--test-file' && argv[i + 1]) {
      explicitTestFiles.push(argv[i + 1]);
      i += 1;
    } else if (argv[i].startsWith('--test-file=')) {
      explicitTestFiles.push(argv[i].slice('--test-file='.length));
    }
  }

  const res = runContractDriftChecks({
    repoRoot: REPO_ROOT,
    testFiles: explicitTestFiles.length > 0 ? explicitTestFiles : null,
  });

  if (res.findings.length > 0) {
    console.error(`contract-drift-check: FAILED (${res.findings.length} finding(s))`);
    for (const f of res.findings) {
      console.error(`  ${f.file}:${f.line} [${f.rule}] ${f.snippet}`);
    }
    process.exit(1);
  }

  console.log(
    `contract-drift-check: OK (${res.checkedTestFiles} test file(s), ${SIBLING_BUILD_SCRIPTS.length} build script(s), 0 drift)`,
  );
}

const isDirectEntry =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  main();
}
