// Task 4.1: Knowledge-first default landing + lean /api/state + on-demand /api/cards & /api/links.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

function requestRaw(baseUrl, urlPath, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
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
          resolve({ status: res.statusCode, text, byteLength: Buffer.byteLength(text, 'utf8') });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Task 4.1: default landing is knowledge-first and 1k-card /api/state stays lean with on-demand paging', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-41-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const serverMod = await import('../apps/observatory/server.mjs');
  const { server, resetIngestSession } = serverMod;
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Default HTML landing is ws-kmap (Knowledge Map + Quick Search), not ws-brain, with all 7 workspaces reachable
    const htmlRes = await requestRaw(baseUrl, '/');
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.text, /<section id="ws-kmap" class="workspace active">/);
    assert.doesNotMatch(htmlRes.text, /<section id="ws-brain" class="workspace active">/);
    assert.match(htmlRes.text, /<section id="ws-brain" class="workspace">/);
    assert.match(htmlRes.text, /class="nav-tab kmap-tab active" data-workspace="kmap"/);
    for (const ws of ['kmap', 'chat', 'workbench', 'yggdrasil', 'brain', 'graphwalks', 'monitor']) {
      assert.ok(htmlRes.text.includes(`data-workspace="${ws}"`), `Missing nav tab for ${ws}`);
      assert.ok(htmlRes.text.includes(`id="ws-${ws}"`), `Missing workspace section for ${ws}`);
    }

    const appJsRes = await requestRaw(baseUrl, '/app.js');
    assert.equal(appJsRes.status, 200);
    assert.match(appJsRes.text, /let activeWorkspace = 'kmap';/);

    // 2. Build a 1,000-card fixture with links and commit in two clean batches
    const cards = [];
    const links = [];
    for (let i = 0; i < 1000; i += 1) {
      const idStr = String(i).padStart(4, '0');
      const nuid = `ODIN-CPT-UI${idStr}-FE-SYD`;
      cards.push({
        nuid,
        title: `Knowledge Card_${idStr}`,
        sig: i % 5 === 0 ? 'LOC' : 'CPT',
        type: i % 5 === 0 ? 'LOC' : 'CPT',
        tags: ['ui-41', `sector-${i % 20}`],
        content: `Detailed scientific note #${idStr} describing structural mechanism and cross-cluster evidence in sector ${i % 20}.`.repeat(2),
        fields: {
          source_doc: `doc-${i % 20}.pdf`,
          summary: `Summary for Card_${idStr}`,
        },
      });
      if (i > 0) {
        links.push({
          id: `lnk-41-${idStr}`,
          sourceNuid: nuid,
          targetNuid: i % 20 === 0 ? 'ODIN-RUNE-ROOT-FE-SYD' : cards[Math.floor(i / 20) * 20].nuid,
          relationshipType: 'belongs_to',
          axis: 'spatial',
          direction: 'forward',
        });
      }
    }

    const resA = await requestRaw(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: { batchId: 'ui41-batch-a', source: 'fixture-a', cards: cards.slice(0, 500), links: [] },
    });
    assert.equal(resA.status, 200);
    const resB = await requestRaw(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: { batchId: 'ui41-batch-b', source: 'fixture-b', cards: cards.slice(500), links },
    });
    assert.equal(resB.status, 200);

    // 3. Compare lean default GET /api/state vs GET /api/state?full=1
    const summaryRaw = await requestRaw(baseUrl, '/api/state');
    assert.equal(summaryRaw.status, 200);
    const summary = JSON.parse(summaryRaw.text);

    const fullRaw = await requestRaw(baseUrl, '/api/state?full=1');
    assert.equal(fullRaw.status, 200);
    const full = JSON.parse(fullRaw.text);

    console.log(
      `[4.1 1k-card /api/state] summary=${(summaryRaw.byteLength / 1024).toFixed(1)}KB (${summary.cards.length} cards, ${summary.links.length} links) | full=${(fullRaw.byteLength / 1024).toFixed(1)}KB (${full.cards.length} cards, ${full.links.length} links)`,
    );

    assert.equal(summary.stateMode, 'summary');
    assert.equal(summary.cardsTruncated, true);
    assert.equal(summary.linksTruncated, true);
    assert.ok(summary.cards.length <= 60);
    assert.ok(summary.links.length <= 80);
    assert.ok(summary.totalVisibleCards >= 1000);
    assert.ok(summary.totalVisibleLinks >= 999);
    assert.ok(summary.vaultStatus.cards >= 1000);
    assert.ok(summary.focalCard && summary.focalCard.nuid === summary.scenario.focalNuid);

    assert.equal(full.stateMode, 'full');
    assert.ok(full.cards.length >= 1000);
    assert.ok(full.links.length >= 999);
    assert.ok(
      summaryRaw.byteLength < fullRaw.byteLength * 0.25,
      `Expected summary (${summaryRaw.byteLength}B) < 25% of full (${fullRaw.byteLength}B)`,
    );

    // 4. On-demand search & paging via GET /api/cards and GET /api/links, plus Huginn fail-closed observer check
    const searchRaw = await requestRaw(baseUrl, '/api/cards?q=Card_0742&limit=10');
    assert.equal(searchRaw.status, 200);
    const searchData = JSON.parse(searchRaw.text);
    assert.equal(searchData.matched, 1);
    assert.equal(searchData.cards[0].nuid, 'ODIN-CPT-UI0742-FE-SYD');

    const pageRaw = await requestRaw(baseUrl, '/api/cards?offset=50&limit=25');
    assert.equal(pageRaw.status, 200);
    const pageData = JSON.parse(pageRaw.text);
    assert.equal(pageData.cards.length, 25);
    assert.equal(pageData.hasMore, true);
    assert.ok(pageData.total >= 1000);

    const linkPageRaw = await requestRaw(baseUrl, '/api/links?offset=0&limit=30');
    assert.equal(linkPageRaw.status, 200);
    const linkPage = JSON.parse(linkPageRaw.text);
    assert.equal(linkPage.links.length, 30);
    assert.equal(linkPage.hasMore, true);

    const restrictedRaw = await requestRaw(
      baseUrl,
      '/api/cards?observer=external:untrusted&role=npc-agent&limit=20',
    );
    assert.equal(restrictedRaw.status, 200);
    const restrictedData = JSON.parse(restrictedRaw.text);
    assert.equal(restrictedData.total, 0, 'Fail-closed untrusted observer must still see 0 unobserved cards');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
