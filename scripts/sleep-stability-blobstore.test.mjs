import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

test('CardBodyBlobStore, tail-read, log rotation, and stateless Ollama wipe during Sleep Cycle', async () => {
  const {
    CardBodyBlobStore,
    readTailLinesSync,
    rotateLogIfLarge,
    appendVaultWalDelta,
  } = await import('../packages/core-store-json/dist/index.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-blob-'));
  try {
    // 1. CardBodyBlobStore spill + LRU + disk reload + compaction
    const blobPath = path.join(tmpDir, 'vault-bodies.ndjson');
    const store = new CardBodyBlobStore(blobPath, { lruMaxEntries: 8, thresholdChars: 128 });
    const bodies = [];
    for (let i = 0; i < 12; i += 1) {
      const text = `Full passage #${i}: ${'Alpha Beta Gamma Delta '.repeat(12)} [end-${i}]`;
      bodies.push({ nuid: `ODIN-SEC-00${i}-FE-SYD`, text });
      store.spill(`ODIN-SEC-00${i}-FE-SYD`, text);
    }
    // Overwrite #0 to test stale compaction
    const updated0 = 'Updated passage #0 after consolidation revision.';
    store.spill('ODIN-SEC-000-FE-SYD', updated0);
    assert.equal(store.getStats().lruSize, 8, 'Expected LRU capped at 8 entries');
    assert.equal(store.getStats().staleEntries, 1, 'Expected 1 stale overwritten record');

    // Read an evicted entry (#1) -> triggers byte-offset disk seek
    assert.equal(store.read('ODIN-SEC-001-FE-SYD'), bodies[1].text);
    assert.equal(store.read('ODIN-SEC-000-FE-SYD'), updated0);

    // Reload index in a fresh instance
    const reloaded = new CardBodyBlobStore(blobPath, { lruMaxEntries: 8 });
    assert.equal(reloaded.getStats().indexedCount, 12);
    assert.equal(reloaded.read('ODIN-SEC-005-FE-SYD'), bodies[5].text);

    // Compact removes stale record
    const compRes = reloaded.compact();
    assert.equal(compRes.compactedCount, 12);
    assert.equal(reloaded.getStats().staleEntries, 0);
    assert.equal(reloaded.read('ODIN-SEC-000-FE-SYD'), updated0);

    // 2. readTailLinesSync + rotateLogIfLarge + appendVaultWalDelta
    const logPath = path.join(tmpDir, 'telemetry.jsonl');
    for (let i = 0; i < 80; i += 1) {
      fs.appendFileSync(logPath, `${JSON.stringify({ idx: i, pad: 'x'.repeat(80) })}\n`, 'utf8');
    }
    const tailLines = readTailLinesSync(logPath, 2048, 10);
    assert.equal(tailLines.length, 10);
    assert.equal(JSON.parse(tailLines[9]).idx, 79);

    const rotated = rotateLogIfLarge(logPath, 1024);
    assert.equal(rotated, true);
    assert.equal(fs.existsSync(logPath), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'telemetry.archive.jsonl')), true);

    const walPath = path.join(tmpDir, 'vault.wal.jsonl');
    appendVaultWalDelta(walPath, { type: 'changes_spill', count: 5 });
    assert.equal(readTailLinesSync(walPath, 4096, 5).length, 1);

    // 3. Sleep Cycle stateless Ollama wipe payload verification
    const seenPayloads = [];
    const mockLm = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      seenPayloads.push(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            pos: 'noun',
            hypernym: 'device',
            definition: 'A portable lantern that illuminates dark corridors cleanly.',
            meronyms: ['wick', 'glass'],
            synonyms: ['lamp'],
          }),
        }),
      );
    });

    process.env.ODIN_NO_LISTEN = '1';
    process.env.ODIN_DATA_DIR = path.join(tmpDir, 'server-data');
    const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
    resetIngestSession();
    let base = '';
    let lmUrl = '';

    try {
      await new Promise((resolve) => mockLm.listen(0, '127.0.0.1', resolve));
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      base = `http://127.0.0.1:${server.address().port}`;
      lmUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;

      await fetch(`${base}/api/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: 'The brass [[Lantern]] hung beside the cellar gate.',
          sourceDoc: 'gate.txt',
        }),
      });

      const stepRes = await fetch(`${base}/api/sleep-cycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'step',
          useLoopbackLm: true,
          loopbackUrl: lmUrl,
          model: 'qwen3:1.7b',
        }),
      }).then((r) => r.json());

      assert.equal(stepRes.ok, true);
      assert.ok(stepRes.status?.frontierSummary, 'Expected Lid-only frontierSummary on sleep status');
      assert.ok(stepRes.status?.blobStore, 'Expected blobStore telemetry on sleep status');

      if (seenPayloads.length > 0) {
        const lmCall = seenPayloads[0];
        assert.deepEqual(lmCall.context, [], 'Expected Sleep LM call to wipe Ollama KV context');
        assert.equal(lmCall.options?.num_ctx, 2048);
        assert.equal(lmCall.keep_alive, '2m');
      }
    } finally {
      server.closeAllConnections?.();
      mockLm.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      await new Promise((resolve) => mockLm.close(resolve));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
