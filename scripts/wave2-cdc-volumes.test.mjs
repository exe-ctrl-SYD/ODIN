// @target: /scripts/wave2-cdc-volumes.test.mjs | @lang: javascript | @theory: Wave 2 Dual-Budget CDC Continuation Volumes & Giant-File Deterministic Chunks
// @intent: Verify W2-01..W2-04: oversized single-file deterministic AST/newline splitting with :c${chunkIdx} chunkIds, SINGLE_FILE_SPLIT flag, boundary SHA-256 hashes, ROM_VERSION_CHUNKED=3 fail-closed reader, compareCodeUnit-sorted dual-budget CDC partitioning, O(2-volume) rebalance cascade cap, direct rawCExternCalls cap at 4096, multi-volume shelf routing < 60 MB single-volume peak, dual-locale byte parity, and MCP tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  DEFAULT_CARTRIDGE_VOLUME_BUDGET,
  ROM_HEADER_BYTES,
  ROM_MAGIC,
  ROM_VERSION_CHUNKED,
  SHELF_L0_INDEX_FILENAME,
  SealShardedRomReader,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSubsystemCartridge,
  computeGiantFileChunkBoundaryHash,
  loadCartridgeStackManifest,
  loadSubsystemCartridgeCatalog,
  partitionFilesIntoCdcVolumes,
  perFileChunkId,
  rebalanceCdcVolumesBounded,
  splitOversizedSourceFile,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave2 #1 (W2-02): oversized single file splits deterministically with :c${chunkIdx}, SINGLE_FILE_SPLIT, boundary hashes, and ROM_VERSION_CHUNKED=3 fail-closed reader', () => {
  assert.equal(ROM_VERSION_CHUNKED, 3);
  assert.equal(perFileChunkId('public', 'kernel/bpf/verifier.c'), perFileChunkId('public', 'kernel/bpf/verifier.c'));
  assert.match(perFileChunkId('public', 'kernel/bpf/verifier.c', 2), /^public:f:[0-9a-f]{12}:c2$/);
  assert.doesNotMatch(perFileChunkId('public', 'kernel/bpf/verifier.c'), /:c\d+$/);

  const repo = makeTempDir('odin-w2-giant-repo-');
  const out = makeTempDir('odin-w2-giant-out-');
  const badRom = makeTempDir('odin-w2-badrom-');
  try {
    // Build a giant C file with 40 functions (~24 KB) and force split with maxVolumeBytes: 4096
    const fns = [];
    for (let i = 0; i < 40; i += 1) {
      const pad = '/* ' + 'x'.repeat(500) + ' */\n';
      fns.push(`int bpf_giant_step_${String(i).padStart(2, '0')}(int v) {\n${pad}  return v + ${i};\n}\n`);
    }
    const giantSource = fns.join('\n');
    const giantPath = path.join(repo, 'bpf/verifier.c');
    writeFile(giantPath, giantSource);

    // Direct splitter verification + boundary hash integrity
    const splitRes = splitOversizedSourceFile('bpf/verifier.c', giantSource, {
      shard: 'public',
      targetBytes: 2048,
      maxBytes: 4096,
    });
    assert.equal(splitRes.split, true);
    assert.ok(splitRes.chunks.length >= 6);
    for (let i = 0; i < splitRes.chunks.length; i += 1) {
      const c = splitRes.chunks[i];
      assert.equal(c.chunkId, perFileChunkId('public', 'bpf/verifier.c', i));
      assert.equal(
        c.boundarySha256,
        computeGiantFileChunkBoundaryHash({
          canonicalPath: c.canonicalPath,
          chunkId: c.chunkId,
          chunkCount: c.chunkCount,
          startByte: c.startByte,
          endByte: c.endByte,
          contentSha256: c.contentSha256,
        }),
      );
      if (i > 0) assert.equal(c.startByte, splitRes.chunks[i - 1].endByte, 'byte ranges must be contiguous');
    }
    assert.equal(splitRes.chunks[splitRes.chunks.length - 1].endByte, Buffer.byteLength(giantSource, 'utf8'));

    // End-to-end compileSubsystemCartridge with small maxVolumeBytes to trigger SINGLE_FILE_SPLIT
    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'bpf',
      outDir: out,
      includeRoots: ['bpf'],
      volumeBudget: {
        minVolumeBytes: 1024,
        targetVolumeBytes: 2048,
        maxVolumeBytes: 4096,
        maxFilesPerVolume: 50,
        maxSymbolsPerVolume: 500,
        maxUnresolvedCallsPerVolume: 4096,
      },
    });
    assert.equal(report.ok, true);
    assert.equal(report.indexStatus, 'INDEXED');
    assert.ok(report.flags.includes('SINGLE_FILE_SPLIT'), `expected SINGLE_FILE_SPLIT in ${JSON.stringify(report.flags)}`);

    const cat = loadSubsystemCartridgeCatalog(report.romDir);
    const fileRec = cat.files.find((f) => f.filePath === 'bpf/verifier.c');
    assert.ok(fileRec);
    assert.ok(fileRec.chunkCount >= 6);
    assert.ok(fileRec.flags.includes('SINGLE_FILE_SPLIT'));

    const sm = loadCartridgeStackManifest(report.romDir);
    assert.equal(sm.truncated, false, 'SINGLE_FILE_SPLIT must not mark cartridge truncated');
    assert.ok(sm.flags.includes('SINGLE_FILE_SPLIT'));

    // Reader opens all chunks and reads symbols across multiple :c${chunkIdx} chunk IDs
    const reader = new SealShardedRomReader(report.romDir, 'creator');
    try {
      const chunkIds = reader.listChunkIds();
      assert.ok(chunkIds.length >= 6, `expected >= 6 split chunks, got ${chunkIds.length}`);
      assert.ok(chunkIds.every((id) => /:c\d+$/.test(id)));
      const sym0 = cat.symbols.bpf_giant_step_00[0].nuid;
      const sym39 = cat.symbols.bpf_giant_step_39[0].nuid;
      assert.ok(reader.readCardByNuid(sym0));
      assert.ok(reader.readCardByNuid(sym39));
    } finally {
      reader.close();
    }

    // Fail-closed ROM_VERSION_MISMATCH on stale v2 chunked ROM header
    const badHdr = Buffer.alloc(ROM_HEADER_BYTES + 16, 0);
    badHdr.write(ROM_MAGIC, 0, 'ascii');
    badHdr.writeUInt32LE(2, 8); // obsolete v2
    badHdr.writeUInt32LE(ROM_HEADER_BYTES, 20);
    fs.writeFileSync(path.join(badRom, 'public.bin'), badHdr);
    assert.throws(() => new SealShardedRomReader(badRom, 'public'), /ROM_VERSION_MISMATCH/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(badRom, { recursive: true, force: true });
  }
});

test('Wave2 #2 (W2-01, W2-03): CDC partitioning obeys dual budgets and early insert touches at most volumes k and k+1 (zero shift on k+2)', () => {
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.minVolumeBytes, 2 * 1024 * 1024);
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.targetVolumeBytes, 8 * 1024 * 1024);
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxVolumeBytes, 16 * 1024 * 1024);
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxFilesPerVolume, 250);
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxSymbolsPerVolume, 8_000);
  assert.equal(DEFAULT_CARTRIDGE_VOLUME_BUDGET.maxUnresolvedCallsPerVolume, 4_096);

  const budget = {
    minVolumeBytes: 1000,
    targetVolumeBytes: 2500,
    maxVolumeBytes: 4000,
    maxFilesPerVolume: 5,
    maxSymbolsPerVolume: 100,
    maxUnresolvedCallsPerVolume: 4096,
  };
  const files = Array.from({ length: 24 }, (_, i) => ({
    relPath: `sub/f_${String(i).padStart(3, '0')}.c`,
    byteLen: 700,
    symbolCount: 5,
    contentSha256: `sha_${i}`,
  }));

  const initial = partitionFilesIntoCdcVolumes(files, budget);
  assert.ok(initial.length >= 4, `expected >= 4 volumes, got ${initial.length}`);
  for (const v of initial) {
    assert.ok(v.files.length <= budget.maxFilesPerVolume);
    assert.ok(v.totalBytes <= budget.maxVolumeBytes);
  }

  // Insert 3 new files sorting FIRST alphabetically into volume k=0
  const nextFiles = [
    { relPath: 'sub/aaa_00.c', byteLen: 800, symbolCount: 4, contentSha256: 'ins_0' },
    { relPath: 'sub/aaa_01.c', byteLen: 800, symbolCount: 4, contentSha256: 'ins_1' },
    { relPath: 'sub/aaa_02.c', byteLen: 800, symbolCount: 4, contentSha256: 'ins_2' },
    ...files,
  ];
  const reb = rebalanceCdcVolumesBounded(initial, nextFiles, budget);
  assert.equal(reb.cascadeBoundedToTwoVolumes, true);
  assert.ok(reb.touchedVolumeIndices.length <= 2, `expected <= 2 touched volumes, got ${reb.touchedVolumeIndices.length}`);
  for (const idx of reb.untouchedVolumeIndices) {
    assert.ok(idx >= 2, `untouched volume ${idx} must be >= 2`);
    assert.equal(reb.volumes[idx].hashDigest, initial[idx].hashDigest, `volume ${idx} hash must not shift`);
    assert.deepEqual(
      reb.volumes[idx].files.map((f) => f.relPath),
      initial[idx].files.map((f) => f.relPath),
      `volume ${idx} membership must not shift`,
    );
  }
});

test('Wave2 #3 (W2-01, W2-04): multi-volume compileSubsystemCartridge builds continuation volumes < 60 MB peak and shelf reads across all volumes', () => {
  const repo = makeTempDir('odin-w2-mv-repo-');
  const out = makeTempDir('odin-w2-mv-out-');
  try {
    for (let i = 0; i < 36; i += 1) {
      const idx = String(i).padStart(3, '0');
      writeFile(
        path.join(repo, `kern/mod_${idx}.c`),
        `int kern_fn_${idx}(int x) { return x + ${i}; }\nEXPORT_SYMBOL_GPL(kern_fn_${idx});\n`,
      );
    }

    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'kern',
      outDir: out,
      includeRoots: ['kern'],
      enableMultiVolume: true,
      volumeBudget: {
        minVolumeBytes: 1024,
        targetVolumeBytes: 8192,
        maxVolumeBytes: 16384,
        maxFilesPerVolume: 10,
        maxSymbolsPerVolume: 500,
        maxUnresolvedCallsPerVolume: 4096,
      },
    });
    assert.equal(report.ok, true);
    assert.ok(report.volumeCount >= 4, `expected >= 4 continuation volumes, got ${report.volumeCount}`);
    assert.equal(report.fileCount, 36);
    assert.ok(report.heapUsedMb < 60, `expected single-volume build peak < 60 MB, got ${report.heapUsedMb} MB`);

    const sm = loadCartridgeStackManifest(report.romDir);
    assert.equal(sm.volumeCount, report.volumeCount);
    assert.equal(sm.volumes.length, report.volumeCount);
    for (let v = 0; v < sm.volumes.length; v += 1) {
      assert.equal(sm.volumes[v].relDir, `vol_${String(v).padStart(3, '0')}`);
      assert.ok(sm.volumes[v].firstFilePath && sm.volumes[v].lastFilePath);
      assert.ok(fs.existsSync(path.join(report.romDir, sm.volumes[v].relDir, 'public.bin')));
    }

    // L0 index + shelf queries seamlessly resolve cards stored inside vol_000 AND vol_003
    const l0 = buildShelfL0Index(out);
    assert.equal(l0.ok, true);
    assert.equal(l0.fileKeyCount, 36);
    const shelf = new SubsystemCartridgeShelf(out);
    try {
      const h0 = shelf.querySymbolWithHonesty('kern_fn_000', { role: 'external', autoMount: false });
      const h35 = shelf.querySymbolWithHonesty('kern_fn_035', { role: 'external', autoMount: false });
      assert.equal(h0.usedL0Index, true);
      assert.equal(h0.hits.length, 1);
      assert.equal(h35.usedL0Index, true);
      assert.equal(h35.hits.length, 1);
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave2 #4: dual-locale LC_ALL=C vs tr_TR.UTF-8 byte parity for multi-volume stack-manifest.json & l0-routing.bin and MCP tools/list ceilings', async () => {
  const repo = makeTempDir('odin-w2-loc-repo-');
  const outC = makeTempDir('odin-w2-loc-c-');
  const outTr = makeTempDir('odin-w2-loc-tr-');
  const mcpData = makeTempDir('odin-w2-mcp-');
  try {
    const names = ['Alpha_Init.c', 'alpha_io.c', 'Index_Item.c', 'index_item.c', 'Zed_End.c', 'zed_aux.c', 'Mid_Core.c', 'mid_core.c'];
    for (let i = 0; i < names.length; i += 1) {
      writeFile(
        path.join(repo, `sub/${names[i]}`),
        `int fn_mod_${i}(int x) { return x + ${i}; }\nEXPORT_SYMBOL_GPL(fn_mod_${i});\n`,
      );
    }

    const runBuild = (locale, outDir) => {
      const script = `
        import assert from 'node:assert/strict';
        import { compileSubsystemCartridge, buildShelfL0Index, loadCartridgeStackManifest } from ${JSON.stringify(storePkgUrl)};
        const r = compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'sub',
          outDir: ${JSON.stringify(outDir)},
          includeRoots: ['sub'],
          enableMultiVolume: true,
          volumeBudget: { minVolumeBytes: 128, targetVolumeBytes: 512, maxVolumeBytes: 4096, maxFilesPerVolume: 3, maxSymbolsPerVolume: 100, maxUnresolvedCallsPerVolume: 4096 },
        });
        const l0 = buildShelfL0Index(${JSON.stringify(outDir)});
        const sm = loadCartridgeStackManifest(r.romDir);
        const heapMb = process.memoryUsage().heapUsed / 1048576;
        assert.ok(heapMb < 60, 'Expected heapMb < 60 MB, got ' + heapMb.toFixed(1));
        process.stdout.write(JSON.stringify({ volumeCount: sm.volumeCount, stackLidSha256: sm.stackLidSha256, publicStackLidSha256: sm.publicStackLidSha256, fingerprint: l0.fingerprint }));
      `;
      return JSON.parse(
        execFileSync(
          process.execPath,
          ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
          { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
        ),
      );
    };

    const resC = runBuild('C', outC);
    const resTr = runBuild('tr_TR.UTF-8', outTr);
    assert.deepEqual(resTr, resC);
    assert.ok(
      fs.readFileSync(path.join(outC, 'sub', 'stack-manifest.json')).equals(
        fs.readFileSync(path.join(outTr, 'sub', 'stack-manifest.json')),
      ),
    );
    assert.ok(
      fs.readFileSync(path.join(outC, SHELF_L0_INDEX_FILENAME)).equals(
        fs.readFileSync(path.join(outTr, SHELF_L0_INDEX_FILENAME)),
      ),
    );

    // MCP tools/list ceilings unchanged
    for (const [profile, readOnly, ceiling] of [
      ['full', false, 22500],
      ['lite', false, 10800],
      ['lite', true, 5800],
    ]) {
      const s = createHeadlessOdinSession({
        dataRootDir: mcpData,
        skipLockfile: true,
        security: { maxRole: 'creator', readOnly, profile, crucibleOptOut: true },
      });
      const m = createOdinMcpServer(s);
      const list = await m.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const chars = JSON.stringify(list.result.tools).length;
      s.close();
      assert.ok(chars <= ceiling, `${profile} readOnly=${readOnly} tools/list chars=${chars} > ${ceiling}`);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
    fs.rmSync(mcpData, { recursive: true, force: true });
  }
});

test('PR45-Fix Item 2: CLI exposes --enable-multi-volume, --volume-max-bytes, --volume-max-files (serial + parallel) and fails closed on invalid budgets', () => {
  const repo = makeTempDir('odin-fix2-repo-');
  const outSerial = makeTempDir('odin-fix2-ser-');
  const outPar = makeTempDir('odin-fix2-par-');
  try {
    for (let i = 0; i < 6; i += 1) {
      writeFile(
        path.join(repo, `mv_sub/mod_${i}.c`),
        `int mv_fn_${i}(int x) { return x + ${i}; }\n` + `/* ${'x'.repeat(240)} */\n`,
      );
    }
    // Serial build with --enable-multi-volume and small --volume-max-bytes
    const ser = spawnSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge', 'build',
        '--repo', repo,
        '--id', 'mv_sub',
        '--out-dir', outSerial,
        '--include-roots', 'mv_sub',
        '--enable-multi-volume',
        '--volume-max-bytes', '512',
        '--volume-max-files', '2',
      ],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(ser.status, 0, ser.stderr);
    const smSer = loadCartridgeStackManifest(path.join(outSerial, 'mv_sub'));
    assert.ok(smSer && smSer.volumeCount > 1, `expected volumeCount > 1, got ${smSer?.volumeCount}`);

    // Parallel build-all --jobs 2 forwards all three flags
    const par = spawnSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge', 'build-all',
        '--repo', repo,
        '--out-dir', outPar,
        '--subsystems', 'mv_sub',
        '--jobs', '2',
        '--enable-multi-volume',
        '--volume-max-bytes', '512',
        '--volume-max-files', '2',
      ],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(par.status, 0, par.stderr);
    const smPar = loadCartridgeStackManifest(path.join(outPar, 'mv_sub'));
    assert.equal(smPar.volumeCount, smSer.volumeCount);

    // Invalid budget values fail closed with exit code 1
    for (const badVal of ['0', '-5', 'abc']) {
      const bad = spawnSync(
        process.execPath,
        [
          '--max-old-space-size=96',
          '--max-semi-space-size=2',
          cliPath,
          'cartridge', 'build',
          '--repo', repo,
          '--id', 'mv_sub',
          '--out-dir', outSerial,
          '--volume-max-bytes', badVal,
        ],
        { cwd: rootDir, encoding: 'utf8' },
      );
      assert.equal(bad.status, 1, `expected exit 1 for --volume-max-bytes ${badVal}`);
      assert.equal(JSON.parse(bad.stderr).errorCode, 'INVALID_FLAG_VALUE');
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outSerial, { recursive: true, force: true });
    fs.rmSync(outPar, { recursive: true, force: true });
  }
});

test('PR45-Fix Item 3: splitOversizedSourceFile splits single oversized ASCII and multi-byte UTF-8 lines <= maxBytes without corruption', () => {
  const asciiSrc = `const x = "${'a'.repeat(1200)}";\n`;
  const asciiRes = splitOversizedSourceFile('gen/min.js', asciiSrc, {
    shard: 'public',
    targetBytes: 256,
    maxBytes: 512,
  });
  assert.equal(asciiRes.split, true);
  assert.ok(asciiRes.chunks.length >= 2);
  const asciiBuf = Buffer.from(asciiSrc, 'utf8');
  const asciiParts = [];
  for (const ch of asciiRes.chunks) {
    assert.ok(ch.endByte - ch.startByte <= 512, `chunk exceeded maxBytes: ${ch.endByte - ch.startByte}`);
    assert.equal(ch.startLine, 1);
    assert.equal(ch.endLine, 1);
    asciiParts.push(asciiBuf.subarray(ch.startByte, ch.endByte));
  }
  assert.equal(Buffer.compare(Buffer.concat(asciiParts), asciiBuf), 0);

  // Multi-byte UTF-8 (2B, 3B, and 4B emoji surrogate pairs)
  const utf8Src = `const u = "${'é中🚀'.repeat(180)}";\n`;
  const utf8Res = splitOversizedSourceFile('gen/utf8.js', utf8Src, {
    shard: 'public',
    targetBytes: 256,
    maxBytes: 512,
  });
  assert.equal(utf8Res.split, true);
  assert.ok(utf8Res.chunks.length >= 2);
  const utf8Buf = Buffer.from(utf8Src, 'utf8');
  const utf8Parts = [];
  for (const ch of utf8Res.chunks) {
    assert.ok(ch.endByte - ch.startByte <= 512, `utf8 chunk exceeded maxBytes: ${ch.endByte - ch.startByte}`);
    const piece = utf8Buf.subarray(ch.startByte, ch.endByte);
    assert.equal(piece.toString('utf8').includes('\uFFFD'), false, 'UTF-8 boundary split produced U+FFFD');
    utf8Parts.push(piece);
  }
  assert.equal(Buffer.compare(Buffer.concat(utf8Parts), utf8Buf), 0);
});
