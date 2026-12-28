// @target: /scripts/vor-python-go.test.mjs | @lang: javascript | @theory: Multi-Language Vor Extractors & Dual-Locale Determinism
// @intent: Verify Python (.py) and Go (.go) native Vor extraction, excluded dirs (venv, __pycache__, vendor), import/call/test edges, go.mod module resolution, CLI persistence, and LC_ALL=C vs LC_ALL=tr_TR.UTF-8 byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const storePkg = await import(storePkgUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildPythonFixture(dir) {
  writeFile(
    path.join(dir, 'bot/utils/helpers.py'),
    '"""Shared formatting helpers for bot handlers."""\n\ndef format_item(raw):\n    """Format an incoming item."""\n    return str(raw).strip()\n\ndef _internal_helper():\n    return "priv"\n',
  );
  writeFile(path.join(dir, 'bot/handlers/__init__.py'), '"""Handler package."""\n');
  writeFile(
    path.join(dir, 'bot/handlers/ping.py'),
    'import os\nfrom ..utils.helpers import format_item\n\nclass PingHandler:\n    """Handles ping requests."""\n    def handle(self, value):\n        return format_item(value)\n\ndef run_ping(value):\n    """Run ping command."""\n    token = os.getenv("PING_TOKEN")\n    return format_item(value or token)\n',
  );
  writeFile(
    path.join(dir, 'bot/main.py'),
    '# @intent: Bot entrypoint\nfrom bot.handlers.ping import (\n    run_ping,\n)\nfrom bot.utils.helpers import format_item\n\ndef InitIndex():\n    return run_ping(format_item("hi"))\n',
  );
  writeFile(
    path.join(dir, 'tests/test_ping.py'),
    'from bot.handlers.ping import run_ping\n\ndef test_ping_smoke():\n    assert run_ping("ok") is not None\n',
  );
  writeFile(path.join(dir, 'venv/ignored.py'), 'def should_skip_venv(): pass\n');
  writeFile(path.join(dir, '__pycache__/ignored.py'), 'def should_skip_cache(): pass\n');
}

function buildGoFixture(dir) {
  writeFile(path.join(dir, 'go.mod'), 'module example.com/svc\n\ngo 1.22\n');
  writeFile(
    path.join(dir, 'pkg/store/store.go'),
    'package store\n\n// Store holds service items.\ntype Store interface {\n\tInitIndex(id string) error\n}\n\n// OpenStore opens a store instance.\nfunc OpenStore() string {\n\treturn "ok"\n}\n',
  );
  writeFile(
    path.join(dir, 'internal/handler/handler.go'),
    'package handler\n\nimport (\n\t"os"\n\t"example.com/svc/pkg/store"\n)\n\n// IndexService coordinates lookups.\ntype IndexService struct {\n\tName string\n}\n\n// HandleIndex serves an index request.\nfunc (s *IndexService) HandleIndex() string {\n\t_ = os.Getenv("SVC_MODE")\n\treturn store.OpenStore()\n}\n\nfunc privateHelper() string {\n\treturn "local"\n}\n',
  );
  writeFile(
    path.join(dir, 'internal/handler/handler_test.go'),
    'package handler\n\nimport "testing"\n\nfunc TestHandleIndex(t *testing.T) {\n\tvar svc IndexService\n\t_ = svc.HandleIndex()\n}\n',
  );
  writeFile(
    path.join(dir, 'cmd/server/main.go'),
    '// @intent: Server entrypoint\npackage main\n\nimport "example.com/svc/internal/handler"\n\nfunc main() {\n\tvar svc handler.IndexService\n\t_ = svc.HandleIndex()\n}\n',
  );
  writeFile(path.join(dir, 'vendor/ext/ext.go'), 'package ext\n\nfunc Vendored() {}\n');
}

test('VorPyGo #1: Python extractor handles relative/multiline imports, classes, tests, os_env, excludes, and CLI persist', () => {
  const pyRepo = makeTempDir('odin-vor-py-');
  const tmpData = makeTempDir('odin-vor-py-data-');
  try {
    buildPythonFixture(pyRepo);
    const res = storePkg.indexRepositoryWithVor({ repoRoot: pyRepo, scope: 'bot' });
    const filePaths = res.files.map((f) => f.relPath);
    assert.ok(filePaths.includes('bot/main.py'));
    assert.ok(filePaths.includes('bot/handlers/ping.py'));
    assert.ok(filePaths.includes('bot/utils/helpers.py'));
    assert.ok(filePaths.includes('tests/test_ping.py'));
    assert.ok(!filePaths.some((p) => p.startsWith('venv/') || p.startsWith('__pycache__/')), 'Excluded dirs must be skipped');

    const pingFile = res.files.find((f) => f.relPath === 'bot/handlers/ping.py');
    assert.equal(pingFile.dynamicSuspect, true);
    assert.ok(pingFile.dynamicReasons.includes('os_env'));
    const pingClass = pingFile.symbols.find((s) => s.name === 'PingHandler');
    assert.equal(pingClass.kind, 'class');
    assert.ok(pingClass.membersPreview.includes('handle'), 'Method should attach to class membersPreview');
    assert.ok(!pingFile.symbols.some((s) => s.name === 'handle'), 'Method must not be emitted as top-level export');

    const testFile = res.files.find((f) => f.relPath === 'tests/test_ping.py');
    assert.equal(testFile.isTestFile, true);
    assert.equal(testFile.symbols.find((s) => s.name === 'test_ping_smoke').kind, 'test');

    assert.ok(res.links.some((l) => l.relationshipType === 'imports'), 'Python relative/absolute imports must link');
    assert.ok(res.links.some((l) => l.relationshipType === 'calls'), 'Python cross-file calls must link');
    assert.ok(res.links.some((l) => l.relationshipType === 'tests'), 'Python tests edges must link');

    // End-to-end CLI persist
    const out = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, 'index-repo', '--repo', pyRepo, '--vault', 'py-ext', '--data-dir', tmpData, '--scope', 'bot'],
      { encoding: 'utf8', cwd: rootDir },
    );
    const saved = JSON.parse(out);
    assert.equal(saved.ok, true);
    assert.equal(saved.fileCount, 5);
    const vault = storePkg.loadWorldVaultFromDisk(saved.vaultPath);
    assert.ok(!vault.cards.some((c) => c.nuid.startsWith('ODIN-SYS-')));
  } finally {
    fs.rmSync(pyRepo, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorPyGo #2: Go extractor handles go.mod resolution, grouped imports, exports, receivers, tests, and vendor exclude', () => {
  const goRepo = makeTempDir('odin-vor-go-');
  try {
    buildGoFixture(goRepo);
    const res = storePkg.indexRepositoryWithVor({ repoRoot: goRepo, scope: 'svc' });
    const filePaths = res.files.map((f) => f.relPath);
    assert.ok(filePaths.includes('cmd/server/main.go'));
    assert.ok(filePaths.includes('internal/handler/handler.go'));
    assert.ok(filePaths.includes('internal/handler/handler_test.go'));
    assert.ok(filePaths.includes('pkg/store/store.go'));
    assert.ok(!filePaths.some((p) => p.startsWith('vendor/')), 'vendor/ must be excluded');

    const handlerFile = res.files.find((f) => f.relPath === 'internal/handler/handler.go');
    assert.equal(handlerFile.dynamicSuspect, true);
    assert.ok(handlerFile.dynamicReasons.includes('os_env'));
    assert.equal(handlerFile.symbols.find((s) => s.name === 'IndexService').exported, true);
    assert.equal(handlerFile.symbols.find((s) => s.name === 'HandleIndex').exported, true);
    assert.equal(handlerFile.symbols.find((s) => s.name === 'privateHelper').exported, false);

    const storeFile = res.files.find((f) => f.relPath === 'pkg/store/store.go');
    assert.equal(storeFile.symbols.find((s) => s.name === 'Store').kind, 'interface');

    const testFile = res.files.find((f) => f.relPath === 'internal/handler/handler_test.go');
    assert.equal(testFile.isTestFile, true);
    assert.equal(testFile.symbols.find((s) => s.name === 'TestHandleIndex').kind, 'test');

    assert.ok(res.links.some((l) => l.relationshipType === 'imports'), 'go.mod package imports must link');
    assert.ok(res.links.some((l) => l.relationshipType === 'calls'), 'Go cross-package calls must link');
    assert.ok(res.links.some((l) => l.relationshipType === 'tests'), 'Go test edges must link');
  } finally {
    fs.rmSync(goRepo, { recursive: true, force: true });
  }
});

test('VorPyGo #3: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 dual-locale byte parity on Python + Go repos', () => {
  const mixRepo = makeTempDir('odin-vor-parity-');
  try {
    buildPythonFixture(mixRepo);
    buildGoFixture(mixRepo);
    const script = `
      import { indexRepositoryWithVor } from ${JSON.stringify(storePkgUrl)};
      const res = indexRepositoryWithVor({ repoRoot: ${JSON.stringify(mixRepo)}, scope: 'MixInit' });
      const payload = {
        files: res.files,
        cardNuids: res.cards.map((c) => c.nuid),
        links: res.links.map((l) => ({ id: l.id, s: l.sourceNuid, t: l.targetNuid, r: l.relationshipType })),
      };
      process.stdout.write(JSON.stringify(payload));
    `;
    const runWithLocale = (loc) =>
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        {
          encoding: 'utf8',
          env: { ...process.env, LC_ALL: loc, LANG: loc },
        },
      );
    const outC = runWithLocale('C');
    const outTr = runWithLocale('tr_TR.UTF-8');
    assert.equal(outC, outTr, 'Python + Go Vor indexing must be byte-identical across C and tr_TR.UTF-8 locales');
  } finally {
    fs.rmSync(mixRepo, { recursive: true, force: true });
  }
});
