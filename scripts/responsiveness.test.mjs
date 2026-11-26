// Responsiveness, live progress SSE stream, and cooperative job stop checks.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

process.env.ODIN_NO_LISTEN = '1';

const serverMod = await import('../apps/observatory/server.mjs');
const { server, resetIngestSession, vaultCardTitles } = serverMod;

function buildSyntheticLargeProse(paragraphs = 55) {
  const topics = [
    ['Alice Mercer', 'Quantum Lattice', 'Harbor Lab'],
    ['Dr. Benjamin Cole', 'Thermal Relay', 'Northern Observatory'],
    ['Clara Vance', 'Carbon Membrane', 'Redwood Station'],
    ['David Kestrel', 'Optical Resonator', 'Cascade Array'],
    ['Elena Rostova', 'Acoustic Filter', 'Delta Pier'],
  ];
  const blocks = [];
  for (let i = 0; i < paragraphs; i += 1) {
    const [person, device, place] = topics[i % topics.length];
    const unit = `Section_${i + 1}`;
    const sentences = [];
    for (let s = 0; s < 14; s += 1) {
      sentences.push(
        `${person} examined ${device}_${i}_${s} at ${place} during calibration run ${unit}.`,
        `${device}_${i}_${s} connects ${place} to Reactor_${i} and records baseline signal ${s + 1}.`,
      );
    }
    blocks.push(sentences.join(' '));
  }
  return blocks.join('\n\n');
}

function requestJson(baseUrl, path, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const startedAt = Date.now();
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
          }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = text;
          }
          resolve({ status: res.statusCode, data: parsed, elapsedMs: Date.now() - startedAt });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function openSseClient(baseUrl, path) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const events = [];
    const waiters = [];
    let buffer = '';
    const req = http.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Expected 200 from SSE, got ${res.statusCode}`));
        return;
      }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk;
        let idx = buffer.indexOf('\n\n');
        while (idx !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue;
            try {
              const ev = JSON.parse(line.slice(5).trim());
              events.push(ev);
              for (let i = waiters.length - 1; i >= 0; i -= 1) {
                const w = waiters[i];
                if (w.predicate(ev)) {
                  waiters.splice(i, 1);
                  clearTimeout(w.timer);
                  w.resolve(ev);
                }
              }
            } catch {
              // ignore heartbeat/non-JSON SSE lines
            }
          }
          idx = buffer.indexOf('\n\n');
        }
      });
      resolve({
        events,
        headers: res.headers,
        waitForEvent(predicate, timeoutMs = 5000) {
          const existing = events.find(predicate);
          if (existing) return Promise.resolve(existing);
          return new Promise((resWait, rejWait) => {
            const timer = setTimeout(() => {
              const pos = waiters.findIndex((x) => x.resolve === resWait);
              if (pos !== -1) waiters.splice(pos, 1);
              rejWait(new Error(`Timed out after ${timeoutMs}ms waiting for SSE progress event`));
            }, timeoutMs);
            waiters.push({ predicate, resolve: resWait, timer });
          });
        },
        close() {
          req.destroy();
        },
      });
    });
    req.on('error', reject);
  });
}

test('server stays responsive during large ingest, streams SSE progress, and stops cleanly on request', async () => {
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  let sse = null;

  try {
    sse = await openSseClient(baseUrl, '/api/progress');
    assert.ok(String(sse.headers['content-type']).includes('text/event-stream'));
    const initialEv = await sse.waitForEvent((ev) => ev.phase === 'idle', 2000);
    assert.equal(initialEv.active, false);

    const beforeState = await requestJson(baseUrl, '/api/state');
    assert.equal(beforeState.status, 200);
    const baselineHash = beforeState.data.canonicalHash;
    const baselineCardCount = vaultCardTitles().length;

    const largeText = buildSyntheticLargeProse(85);
    assert.ok(largeText.length > 180_000, `Expected >180KB prose, got ${largeText.length}`);

    const ingestPromise = requestJson(baseUrl, '/api/ingest', {
      method: 'POST',
      body: { rawText: largeText, sourceDoc: 'responsiveness-synthetic.txt' },
    });

    // Wait until the SSE stream reports an active multi-chunk job in flight
    const activeEv = await sse.waitForEvent((ev) => ev.active === true && ev.totalChunks >= 2, 4000);
    assert.ok(['reading_text', 'creating_cards', 'linking_ideas'].includes(activeEv.phase));
    assert.equal(typeof activeEv.cardsSoFar, 'number');
    assert.equal(typeof activeEv.linksSoFar, 'number');
    assert.equal(typeof activeEv.elapsedMs, 'number');

    // Probe status endpoints while the large ingest is actively running (< 1000 ms requirement)
    const [healthRes, stateRes] = await Promise.all([
      requestJson(baseUrl, '/api/progress/status'),
      requestJson(baseUrl, '/api/state'),
    ]);
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.elapsedMs < 1000, `/api/progress/status took ${healthRes.elapsedMs}ms (>= 1000ms)`);
    assert.equal(stateRes.status, 200);
    assert.ok(stateRes.elapsedMs < 1000, `/api/state took ${stateRes.elapsedMs}ms (>= 1000ms)`);

    // Request cooperative stop and verify halt within < 2000 ms
    const stopStart = Date.now();
    const stopRes = await requestJson(baseUrl, '/api/jobs/stop', { method: 'POST', body: {} });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.data.ok, true);

    const ingestRes = await ingestPromise;
    const stopSettleMs = Date.now() - stopStart;
    assert.equal(ingestRes.status, 200);
    assert.ok(stopSettleMs < 2000, `Ingest took ${stopSettleMs}ms to stop (>= 2000ms)`);
    assert.equal(ingestRes.data.ingestResult.stopped, true);
    assert.equal(ingestRes.data.ingestResult.rolledBack, true);

    const stoppedEv = await sse.waitForEvent((ev) => ev.active === false && ev.phase === 'stopped', 2000);
    assert.equal(stoppedEv.stopped, true);

    // Confirm rollback left vault uncorrupted at exact baseline
    assert.equal(vaultCardTitles().length, baselineCardCount);
    const afterStopState = await requestJson(baseUrl, '/api/state');
    assert.equal(afterStopState.status, 200);
    assert.equal(afterStopState.data.canonicalHash, baselineHash);
    assert.equal(afterStopState.data.journalValid, true);

    // Verify normal ingest continues to work cleanly afterward
    const smallRes = await requestJson(baseUrl, '/api/ingest', {
      method: 'POST',
      body: {
        rawText: 'Sigmund Freud analyzed dreams in Vienna. Ivan Pavlov studied classical conditioning.',
        sourceDoc: 'post-stop-check.txt',
      },
    });
    assert.equal(smallRes.status, 200);
    assert.ok(smallRes.data.ingestResult.createdNuids.length >= 2);
    assert.equal(smallRes.data.journalValid, true);
  } finally {
    serverMod.requestStopActiveJob('Test cleanup');
    sse?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
