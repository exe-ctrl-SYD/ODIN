// Rebuild a local OpenStax Psychology 2e vault through the real Observatory ingest route.
// Uses the same node flags as `npm run dev`. Set ODIN_HEAP only when you mean to.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureDir = process.env.ODIN_OPENSTAX_DIR
  ? path.resolve(process.env.ODIN_OPENSTAX_DIR)
  : path.join(root, 'fixtures', 'openstax-psychology-2e');
const textPath = path.join(fixtureDir, 'psychology-2e.txt');
if (!fs.existsSync(textPath)) {
  console.error([
    'Missing local OpenStax Psychology 2e fixture (not distributed in git under CC BY-NC-SA 4.0).',
    `Expected file: ${textPath}`,
    'To fetch locally for offline quality checks:',
    '  1. Download Psychology 2e from https://openstax.org/details/books/psychology-2e',
    '     ("Access for free at openstax.org." — CC BY-NC-SA 4.0).',
    '  2. Save plain text to fixtures/openstax-psychology-2e/psychology-2e.txt (gitignored),',
    '     or set ODIN_OPENSTAX_DIR to your local fixture folder.',
    'Baseline metrics are recorded in scripts/openstax-baseline-metrics.json.',
  ].join('\n'));
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const devScript = String(pkg.scripts?.dev ?? '');
const heapMatch = devScript.match(/--max-old-space-size=(\d+)/);
const semiMatch = devScript.match(/--max-semi-space-size=(\d+)/);
const heap = process.env.ODIN_HEAP || heapMatch?.[1] || '96';
const semi = process.env.ODIN_SEMI || semiMatch?.[1] || '2';
const port = Number(process.env.PORT ?? 3199);
const dataDir = path.join(root, 'data', 'openstax-build');

fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const text = fs.readFileSync(textPath, 'utf8').trim();
const child = spawn(process.execPath, [
  `--max-old-space-size=${heap}`,
  `--max-semi-space-size=${semi}`,
  path.join(root, 'apps', 'observatory', 'server.mjs'),
], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    ODIN_DATA_DIR: dataDir,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stderr = '';
child.stderr.on('data', (chunk) => {
  const text = chunk.toString();
  stderr += text;
  process.stderr.write(text);
});
child.stdout.on('data', (chunk) => {
  process.stderr.write(chunk);
});

function waitForServer() {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (child.exitCode !== null) {
        reject(new Error(`Server exited before it was ready.\n${stderr}`));
        return;
      }
      fetch(`http://127.0.0.1:${port}/api/state`).then((res) => {
        if (res.ok) resolve();
        else if (Date.now() - started > 30000) reject(new Error('Server did not answer /api/state'));
        else setTimeout(tick, 200);
      }).catch(() => {
        if (Date.now() - started > 30000) reject(new Error(`Server did not start.\n${stderr}`));
        else setTimeout(tick, 200);
      });
    };
    tick();
  });
}

try {
  await waitForServer();
  const idle = await fetch(`http://127.0.0.1:${port}/api/state`).then((res) => res.json());
  const idleHeap = idle.systemHealth?.heapUsedMB ?? null;
  const idleRss = idle.systemHealth?.rssMB ?? null;
  console.log(`Posting Psychology 2e (${text.length} chars) to http://127.0.0.1:${port}/api/ingest`);
  console.log(`Heap ceiling ${heap} MB (from npm run dev unless ODIN_HEAP is set). Idle server heap ${idleHeap ?? 'unknown'} MB, RSS ${idleRss ?? 'unknown'} MB.`);
  const started = Date.now();
  const response = await fetch(`http://127.0.0.1:${port}/api/ingest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rawText: text, observer: 'creator:odin', role: 'creator' }),
  });
  const raw = await response.text();
  const elapsed = Date.now() - started;
  if (!response.ok) {
    throw new Error(`Ingest HTTP ${response.status} after ${elapsed} ms\n${raw.slice(0, 2000)}\n${stderr.slice(-2000)}`);
  }
  const body = JSON.parse(raw);
  const vaultPath = path.join(dataDir, 'odin-personal-vault.json');
  const altVault = fs.existsSync(vaultPath) ? vaultPath : findVault(dataDir);
  if (!altVault) throw new Error(`Ingest succeeded but no vault was written under ${dataDir}`);
  const vaultJson = fs.readFileSync(altVault);
  const gzPath = path.join(fixtureDir, 'vault.json.gz');
  fs.writeFileSync(gzPath, zlib.gzipSync(vaultJson, { level: 9 }));
  const report = {
    builtAt: new Date().toISOString(),
    heapMB: Number(heap),
    elapsedMs: elapsed,
    httpStatus: response.status,
    ingestResult: body.ingestResult ?? null,
    vaultCards: body.vault?.cards ?? body.cards?.length ?? null,
    vaultBytes: vaultJson.length,
    gzipBytes: fs.statSync(gzPath).size,
  };
  fs.writeFileSync(path.join(fixtureDir, 'ingest-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    elapsedMs: elapsed,
    created: body.ingestResult?.createdNuids?.length ?? null,
    updated: body.ingestResult?.updatedNuids?.length ?? null,
    links: body.ingestResult?.linkedSvoCount ?? null,
    factsWithSpan: body.ingestResult?.factsWithSpan ?? null,
    factsTotal: body.ingestResult?.factsTotal ?? null,
    gzipBytes: report.gzipBytes,
  }, null, 2));
} finally {
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(resolve, 2000).unref?.();
  });
}

function findVault(dir) {
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    for (const name of fs.readdirSync(current)) {
      const full = path.join(current, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) stack.push(full);
      else if (name === 'vault.json' || name === 'odin-personal-vault.json') return full;
    }
  }
  return null;
}
