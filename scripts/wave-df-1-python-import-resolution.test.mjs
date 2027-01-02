// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-df-1-python-import-resolution.test.mjs | @lang: javascript | @theory: Deterministic Python Sibling, Relative, Sub-Project & Submodule Import Resolution
// @intent: Verify DF-1.1 and DF-1.2 using strictly repo-agnostic synthetic Python fixtures, zero dangling links, dual-locale byte parity, and MCP tools/list ceilings under the 96 MB heap gate.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const storeUrl = pathToFileURL(path.join(rootDir, 'packages', 'core-store-json', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const { indexRepositoryWithVor } = await import(storeUrl);
const { createHeadlessOdinSession, createOdinMcpServer } = await import(mcpUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function mapFileNuids(res) {
  const byPath = new Map();
  const byNuid = new Map();
  for (const c of res.cards) {
    const p = c.fields?.path ?? c.fields?.file_path ?? c.fields?.rel_path;
    if (typeof p === 'string' && p.endsWith('.py') && (c.fields?.symbol_kind === undefined)) {
      byPath.set(p, c.nuid);
      byNuid.set(c.nuid, p);
    }
  }
  return { byPath, byNuid };
}

function importedTargetsFrom(res, byPath, byNuid, srcRel) {
  const srcNuid = byPath.get(srcRel);
  assert.ok(srcNuid, `Expected card NUID for ${srcRel}`);
  const out = [];
  for (const l of res.links) {
    if (l.relationshipType === 'imports' && l.sourceNuid === srcNuid) {
      const tgt = byNuid.get(l.targetNuid);
      assert.ok(tgt, `Import link target ${l.targetNuid} must resolve to an indexed file card`);
      out.push(tgt);
    }
  }
  return out;
}

function buildSyntheticPythonRepo(dir) {
  // Top-level package with __init__.py and multiple submodules
  writeFile(path.join(dir, 'analytics/__init__.py'), 'def init_helper():\n    return "ready"\n');
  writeFile(path.join(dir, 'analytics/metrics.py'), 'def compute_metric(x):\n    return x + 1\n');
  writeFile(path.join(dir, 'analytics/parser.py'), 'def parse_row(line):\n    return line.strip()\n');

  // Relative imports (from . import mod_b; from ..shared import calc, submod)
  writeFile(path.join(dir, 'pkg/__init__.py'), '');
  writeFile(path.join(dir, 'pkg/shared/__init__.py'), 'def calc(n):\n    return n * 2\n');
  writeFile(path.join(dir, 'pkg/shared/submod.py'), 'def transform(n):\n    return n - 1\n');
  writeFile(path.join(dir, 'pkg/sub/__init__.py'), '');
  writeFile(path.join(dir, 'pkg/sub/mod_b.py'), 'def helper_b():\n    return 2\n');
  writeFile(
    path.join(dir, 'pkg/sub/mod_a.py'),
    [
      'from . import mod_b',
      'from ..shared import calc, submod',
      'def run_a(v):',
      '    return mod_b.helper_b() + calc(v) + submod.transform(v)',
      '',
    ].join('\n'),
  );

  // Bare sibling imports inside nested package directory
  writeFile(path.join(dir, 'services/worker/helper.py'), 'def compute(x):\n    return x * 3\n');
  writeFile(
    path.join(dir, 'services/worker/runner.py'),
    [
      'import helper',
      'from helper import compute',
      'def execute(x):',
      '    return compute(x)',
      '',
    ].join('\n'),
  );

  // Consumer doing `from pkg import submod` (multi-submodule and mixed __init__ + submod)
  writeFile(
    path.join(dir, 'app/report.py'),
    [
      'from analytics import parser, metrics',
      'def build_report(raw):',
      '    return metrics.compute_metric(len(parser.parse_row(raw)))',
      '',
    ].join('\n'),
  );
  writeFile(
    path.join(dir, 'app/boot.py'),
    [
      'from analytics import metrics, init_helper',
      'def start():',
      '    return init_helper() + str(metrics.compute_metric(1))',
      '',
    ].join('\n'),
  );

  // Nested sub-project root imports
  writeFile(path.join(dir, 'backend/core/__init__.py'), '');
  writeFile(path.join(dir, 'backend/core/auth.py'), 'def verify(tok):\n    return bool(tok)\n');
  writeFile(path.join(dir, 'backend/core/tokens.py'), 'def mint():\n    return "tok"\n');
  writeFile(
    path.join(dir, 'backend/tests/test_flow.py'),
    [
      'from core.auth import verify',
      'from core import tokens',
      'def test_roundtrip():',
      '    assert verify(tokens.mint())',
      '',
    ].join('\n'),
  );

  // Ancestor decoy named os.py to prove bare stdlib `import os` is NOT falsely matched upward
  writeFile(path.join(dir, 'os.py'), 'def fake_os():\n    return "decoy"\n');
  writeFile(
    path.join(dir, 'services/worker/stdlib_only.py'),
    [
      'import json',
      'from missing_pkg import nope',
      'def read_cfg():',
      '    return json.loads("{}")',
      '',
    ].join('\n'),
  );
}

test('DF-1.1 & DF-1.2: relative, sibling, sub-project, and multi-submodule Python imports resolve cleanly', () => {
  const repo = makeTempDir('odin-df1-py-');
  try {
    buildSyntheticPythonRepo(repo);
    const res = indexRepositoryWithVor({ repoRoot: repo, includeTests: true, maxFiles: 100 });
    const { byPath, byNuid } = mapFileNuids(res);

    // Zero dangling links across the entire graph
    const cardNuids = new Set(res.cards.map((c) => c.nuid));
    for (const l of res.links) {
      assert.ok(cardNuids.has(l.sourceNuid), `Dangling sourceNuid: ${l.sourceNuid}`);
      assert.ok(cardNuids.has(l.targetNuid), `Dangling targetNuid: ${l.targetNuid}`);
    }

    // 1. Relative imports: from . import mod_b; from ..shared import calc, submod
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'pkg/sub/mod_a.py').sort(),
      ['pkg/shared/__init__.py', 'pkg/shared/submod.py', 'pkg/sub/mod_b.py'],
    );

    // 2. Bare sibling imports inside nested directory
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'services/worker/runner.py'),
      ['services/worker/helper.py'],
    );

    // 3a. Multi-submodule `from analytics import parser, metrics` sorted by compareCodeUnit
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'app/report.py'),
      ['analytics/metrics.py', 'analytics/parser.py'],
    );

    // 3b. Mixed `from analytics import metrics, init_helper` keeps both __init__.py and metrics.py
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'app/boot.py'),
      ['analytics/__init__.py', 'analytics/metrics.py'],
    );

    // 3c. Sub-project root imports from nested tests directory
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'backend/tests/test_flow.py'),
      ['backend/core/auth.py', 'backend/core/tokens.py'],
    );

    // 4. Missing/stdlib imports produce zero import edges
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'services/worker/stdlib_only.py'),
      [],
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DF-1.1: bare stdlib import inside nested subdir does not falsely match ancestor file', () => {
  const repo = makeTempDir('odin-df1-stdlib-');
  try {
    writeFile(path.join(repo, 'pkg/os.py'), 'def decoy():\n    return 0\n');
    writeFile(
      path.join(repo, 'pkg/sub/deep/consumer.py'),
      'import os\n\ndef get_sep():\n    return os.sep\n',
    );
    const res = indexRepositoryWithVor({ repoRoot: repo, includeTests: true, maxFiles: 50 });
    const { byPath, byNuid } = mapFileNuids(res);
    assert.deepEqual(
      importedTargetsFrom(res, byPath, byNuid, 'pkg/sub/deep/consumer.py'),
      [],
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DF-1 invariants: dual-locale byte parity and MCP tools/list ceilings', async () => {
  const repo = makeTempDir('odin-df1-parity-');
  try {
    buildSyntheticPythonRepo(repo);
    const script = `
      import { indexRepositoryWithVor } from ${JSON.stringify(storeUrl)};
      const res = indexRepositoryWithVor({ repoRoot: ${JSON.stringify(repo)}, includeTests: true, maxFiles: 100 });
      const payload = {
        files: res.files,
        links: res.links.map((l) => ({ s: l.sourceNuid, t: l.targetNuid, r: l.relationshipType })),
      };
      process.stdout.write(JSON.stringify(payload));
    `;
    const runLocale = (loc) =>
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { cwd: rootDir, env: { ...process.env, LC_ALL: loc, LANG: loc }, encoding: 'utf8' },
      );
    assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }

  const cases = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of cases) {
    const tmpDir = makeTempDir('odin-df1-mcp-');
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const server = createOdinMcpServer(session);
    try {
      const res = await server.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const size = JSON.stringify(res.result.tools).length;
      assert.ok(size <= ceiling, `${label} tools/list = ${size} > ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
