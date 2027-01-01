// @target: /scripts/wave-f1-contract-hygiene.test.mjs | @lang: javascript | @theory: Contract Hygiene, Fail-Loud contentRef Dereferencing & CLI Fail-Closed Parity
// @intent: Verify Wave F1: strict OdrerirBlobStore.readByContentRef/parseOdrerirContentRef (including colon NUIDs and corrupt/missing/unreadable failures), headlessSession & Observatory vaultSession contentRef hygiene, odin-cli cartridge build-all L0_BUILD_FAILED exit code 1, self-vault sourceNuid/targetNuid link contract, and pantheonTools compositional-first axis descriptions within MCP schema ceilings.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createEngine } from '../packages/core/dist/index.js';
import {
  OdrerirBlobStore,
  OdrerirContentRefError,
  parseOdrerirContentRef,
  resolveWorkspacePaths,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';
import { persistVorIndexToVault } from './index-self-vault.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave F1-1: OdrerirBlobStore.readByContentRef & parseOdrerirContentRef support colon NUIDs and fail loudly on corruption', () => {
  const dir = makeTempDir('odin-wf1-blob-');
  try {
    const blobPath = path.join(dir, 'odin-card-bodies.blobs.jsonl');
    const store = new OdrerirBlobStore(blobPath, { thresholdChars: 128 });
    const nuid = 'MOD:pkg/nested:alpha.ts';
    const body = 'Alpha body prose. '.repeat(40);
    const meta = store.spill(nuid, body, { cacheInLru: false });

    const parsed = parseOdrerirContentRef(meta.contentRef);
    assert.deepEqual(parsed, { nuid, byteLen: meta.byteLen, offset: meta.offset });
    assert.equal(store.readByContentRef(meta.contentRef, nuid), body);

    // Compact and verify refreshed contentRef reads cleanly
    store.spill('TEMP:drop', 'stale entry '.repeat(30));
    store.compact({ liveNuids: new Set([nuid]) });
    const refreshed = store.getMeta(nuid);
    assert.ok(refreshed);
    assert.equal(store.readByContentRef(refreshed.contentRef, nuid), body);

    // Negative: malformed contentRef -> CORRUPT_CONTENT_REF
    assert.throws(
      () => store.readByContentRef('not-a-valid-ref', nuid),
      (err) => err instanceof OdrerirContentRefError && err.code === 'CORRUPT_CONTENT_REF',
    );
    // Negative: NUID mismatch -> CORRUPT_CONTENT_REF
    assert.throws(
      () => store.readByContentRef(refreshed.contentRef, 'MOD:other.ts'),
      (err) => err instanceof OdrerirContentRefError && err.code === 'CORRUPT_CONTENT_REF',
    );
    // Negative: out-of-bounds offset/length -> UNREADABLE_CONTENT_REF
    assert.throws(
      () => store.readByContentRef(`odrerir:${nuid}:999999:0`, nuid),
      (err) => err instanceof OdrerirContentRefError && err.code === 'UNREADABLE_CONTENT_REF',
    );
    // Negative: corrupt bytes at offset -> UNREADABLE_CONTENT_REF
    fs.writeFileSync(blobPath, 'X'.repeat(Math.max(refreshed.byteLen + 64, 256)), 'utf8');
    assert.throws(
      () => store.readByContentRef(refreshed.contentRef, nuid),
      (err) => err instanceof OdrerirContentRefError && err.code === 'UNREADABLE_CONTENT_REF',
    );
    // Negative: missing blob file -> MISSING_BLOB_STORE
    const missingStore = new OdrerirBlobStore(path.join(dir, 'does-not-exist.jsonl'));
    assert.throws(
      () => missingStore.readByContentRef(refreshed.contentRef, nuid),
      (err) => err instanceof OdrerirContentRefError && err.code === 'MISSING_BLOB_STORE',
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wave F1-2: headlessSession and Observatory vaultSession honor contentRef and fail loudly on corrupt contentRef', async () => {
  const dataDir = makeTempDir('odin-wf1-session-');
  try {
    const wsPaths = resolveWorkspacePaths(dataDir, 'default');
    fs.mkdirSync(wsPaths.dir, { recursive: true });
    const blobPath = path.join(wsPaths.dir, 'odin-card-bodies.blobs.jsonl');
    const blobStore = new OdrerirBlobStore(blobPath, { thresholdChars: 128 });
    const body = 'Exact spilled body via contentRef. '.repeat(25);
    const meta = blobStore.spill('CARD_SPILLED', body, { cacheInLru: false });

    const engine = createEngine();
    engine.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid: 'CARD_SPILLED',
        title: 'Spilled Ref Card',
        type: 'DOC',
        sig: 'DOC',
        tags: [],
        content: '',
        fields: { summary: meta.summary, contentRef: meta.contentRef },
      },
    });
    saveWorldVaultToDisk(wsPaths.vaultPath, engine.store.getWorld('default'));

    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      workspaceId: 'default',
      skipLockfile: true,
    });
    try {
      const world = session.getWorld();
      const card = world.cards.get('CARD_SPILLED');
      assert.ok(card);
      assert.equal(card.content, '');
      assert.equal(session.readCardBoxContent(card, 'creator:syd', 'creator'), body);

      // Corrupt contentRef -> readCardBoxContent must throw loudly, never silently return stale content
      card.fields.contentRef = 'odrerir:CARD_SPILLED:99999:0';
      assert.throws(
        () => session.readCardBoxContent(card, 'creator:syd', 'creator'),
        (err) => err instanceof OdrerirContentRefError && err.code === 'UNREADABLE_CONTENT_REF',
      );
    } finally {
      session.close?.();
    }

    // Observatory vaultSession spillColdCardBodies + getHydratedCardContent
    const {
      getHydratedCardContent,
      spillColdCardBodies,
    } = await import('../apps/observatory/server/vaultSession.mjs');
    const obsEngine = createEngine();
    const obsWorld = obsEngine.store.getWorld('default');
    const longBody = 'Cold stored observatory card prose. '.repeat(45);
    for (let i = 0; i < 82; i += 1) {
      obsEngine.commands.card.create({
        actor: 'creator:syd',
        card: {
          nuid: `OBS_${i}`,
          title: `Obs Card ${i}`,
          type: 'CPT',
          sig: 'CPT',
          tags: i === 5 ? ['cold-stored'] : [],
          content: i === 5 ? longBody : 'short',
          fields: {},
        },
      });
    }
    const spillRes = spillColdCardBodies(obsWorld, { thresholdChars: 1200, maxPerPass: 10 });
    assert.equal(spillRes.spilled, 1);
    const coldCard = obsWorld.cards.get('OBS_5');
    assert.equal(coldCard.content, '');
    assert.equal(typeof coldCard.fields.contentRef, 'string');
    assert.ok(coldCard.fields.summary.length > 0);
    assert.equal(getHydratedCardContent(coldCard), longBody);

    coldCard.fields.contentRef = 'broken-ref';
    assert.throws(
      () => getHydratedCardContent(coldCard),
      (err) => err instanceof OdrerirContentRefError && err.code === 'CORRUPT_CONTENT_REF',
    );
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Wave F1-3: odin-cli cartridge build-all fails closed with exit code 1 and L0_BUILD_FAILED when L0 index fails', () => {
  const repo = makeTempDir('odin-wf1-cli-repo-');
  const out = makeTempDir('odin-wf1-cli-out-');
  try {
    writeFile(path.join(repo, 'alpha/mod.ts'), 'export function alpha(): number { return 1; }\n');
    // Force buildShelfL0Index to fail by occupying l0-routing.bin with a directory
    fs.mkdirSync(path.join(out, 'l0-routing.bin'), { recursive: true });
    const res = spawnSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge',
        'build-all',
        '--repo',
        repo,
        '--out-dir',
        out,
        '--include-roots',
        'alpha',
      ],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(res.status, 1, `expected exit 1, got ${res.status}: ${res.stdout}\n${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.l0Index.ok, false);
    assert.equal(parsed.l0Index.errorCode, 'L0_BUILD_FAILED');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave F1-4: self-vault links use sourceNuid/targetNuid + compositional axis, and MCP axis docs lead with compositional within ceilings', async () => {
  const repo = makeTempDir('odin-wf1-sv-repo-');
  const dataDir = makeTempDir('odin-wf1-sv-data-');
  try {
    writeFile(path.join(repo, 'src/a.ts'), 'import { b } from "./b.js";\nexport function a(): number { return b(); }\n');
    writeFile(path.join(repo, 'src/b.ts'), 'export function b(): number { return 2; }\n');
    const saved = persistVorIndexToVault({
      repoRoot: repo,
      dataDir,
      workspaceId: 'wf1-check',
      includeRoots: ['src'],
      fresh: true,
    });
    assert.equal(saved.ok, true);
    const vaultRaw = JSON.parse(fs.readFileSync(saved.vaultPath, 'utf8'));
    assert.ok(Array.isArray(vaultRaw.links) && vaultRaw.links.length > 0);
    for (const link of vaultRaw.links) {
      assert.equal(typeof link.sourceNuid, 'string');
      assert.equal(typeof link.targetNuid, 'string');
      assert.equal('from' in link, false);
      assert.equal('to' in link, false);
      assert.notEqual(link.axis, 'composition');
    }

    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      workspaceId: 'wf1-check',
      skipLockfile: true,
    });
    try {
      const server = createOdinMcpServer(session, { profile: 'full' });
      const resp = await server.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      const list = resp.result.tools;
      const serialized = JSON.stringify(list);
      assert.ok(serialized.length <= 22500, `full tools/list exceeded 22500 chars: ${serialized.length}`);
      const huginn = list.find((t) => t.name === 'odin_huginn');
      const mimir = list.find((t) => t.name === 'odin_mimir');
      assert.ok(huginn.inputSchema.properties.axis.description.startsWith('Edge axis filter (compositional,'));
      assert.ok(mimir.inputSchema.properties.axis.description.startsWith('Edge axis (compositional,'));
    } finally {
      session.close?.();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
