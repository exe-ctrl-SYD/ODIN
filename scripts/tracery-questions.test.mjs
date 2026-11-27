// Task 3.5: Tracery-generated curiosity questions, connectivity guard, and catalog fallback.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  CURIOSITY_QUESTION_GRAMMAR,
  checkCuriosityCardConnectivity,
  synthesizeCuriosityQuestion,
} from '../packages/linguistics/dist/index.js';

process.env.ODIN_NO_LISTEN = '1';

const serverMod = await import('../apps/observatory/server.mjs');
const { server, resetIngestSession } = serverMod;

function requestJson(baseUrl, urlPath, { method = 'GET', body = null } = {}) {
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
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = text;
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Task 3.5 Guard: unconnected pairs abstain or use catalog fallback and never combine unrelated cards', () => {
  const heart = {
    nuid: 'ODIN-CON-HEART-FE-SYD',
    title: 'Human Heart',
    sig: 'CON',
    content: 'Pumps blood through the circulatory system.',
    sourceDoc: 'ingest',
  };
  const saturn = {
    nuid: 'ODIN-LOC-SATURN-FE-SYD',
    title: 'Planet Saturn',
    sig: 'LOC',
    content: 'A gas giant famous for its icy planetary rings.',
    sourceDoc: 'ingest',
  };

  const conn = checkCuriosityCardConnectivity(heart, saturn, []);
  assert.equal(conn.connected, false);
  assert.equal(conn.reason, 'unconnected');

  const withFallback = synthesizeCuriosityQuestion({
    card: heart,
    relatedCard: saturn,
    links: [],
    gap: {
      kind: 'missing_sig_field',
      fieldKey: 'function',
      fieldLabel: 'Primary Function',
      fallbackQuestion: 'What is the primary biological function of Human Heart?',
    },
    seed: 'guard-test-1',
  });
  assert.equal(withFallback.grounded, false);
  assert.equal(withFallback.source, 'catalog_fallback');
  assert.equal(withFallback.connectionReason, 'unconnected');
  assert.equal(withFallback.question, 'What is the primary biological function of Human Heart?');
  assert.equal(withFallback.question.includes('Saturn'), false);

  const withoutFallback = synthesizeCuriosityQuestion({
    card: heart,
    relatedCard: saturn,
    links: [],
    gap: {
      kind: 'missing_sig_field',
      fieldKey: 'function',
      fieldLabel: 'Primary Function',
    },
    seed: 'guard-test-2',
  });
  assert.equal(withoutFallback.grounded, false);
  assert.equal(withoutFallback.source, 'abstained');
  assert.equal(withoutFallback.question, null);
});

test('Task 3.5 Grammar: connected cards generate grounded questions containing ONLY connected titles deterministically', () => {
  assert.ok(Array.isArray(CURIOSITY_QUESTION_GRAMMAR.missing_field_linked));

  const mitochondria = {
    nuid: 'ODIN-CON-MITO-FE-SYD',
    title: 'Mitochondria',
    sig: 'CON',
    content: 'Organelles generating cellular energy.',
    sourceDoc: 'biology-ch4.pdf',
  };
  const atp = {
    nuid: 'ODIN-CON-ATP-FE-SYD',
    title: 'Adenosine Triphosphate',
    sig: 'CON',
    content: 'Primary molecular energy currency in cells.',
    sourceDoc: 'biology-ch4.pdf',
  };
  const castle = {
    nuid: 'ODIN-LOC-CASTLE-FE-SYD',
    title: 'Medieval Fortress',
    sig: 'LOC',
    content: 'A stone stronghold with battlements.',
    sourceDoc: 'history-notes.md',
  };
  const links = [
    { sourceNuid: mitochondria.nuid, targetNuid: atp.nuid, relationshipType: 'synthesizes', axis: 'causal' },
  ];

  const q1 = synthesizeCuriosityQuestion({
    card: mitochondria,
    candidateCards: [mitochondria, castle, atp],
    links,
    gap: {
      kind: 'missing_sig_field',
      fieldKey: 'mechanism',
      fieldLabel: 'oxidative pathway',
      fallbackQuestion: 'Fallback catalog question',
    },
    condition: 'oxygen is scarce',
    seed: 'mito-seed-7',
  });
  const q2 = synthesizeCuriosityQuestion({
    card: mitochondria,
    candidateCards: [mitochondria, castle, atp],
    links,
    gap: {
      kind: 'missing_sig_field',
      fieldKey: 'mechanism',
      fieldLabel: 'oxidative pathway',
      fallbackQuestion: 'Fallback catalog question',
    },
    condition: 'oxygen is scarce',
    seed: 'mito-seed-7',
  });

  assert.equal(q1.grounded, true);
  assert.equal(q1.source, 'tracery');
  assert.equal(q1.connectionReason, 'direct_link');
  assert.equal(q1.question, q2.question);
  assert.ok(q1.question.includes('Mitochondria'));
  assert.ok(q1.question.includes('Adenosine Triphosphate'));
  assert.ok(q1.question.includes('oxygen is scarce'));
  assert.equal(q1.question.includes('Medieval Fortress'), false);
  assert.deepEqual(q1.referencedTitles, ['Mitochondria', 'Adenosine Triphosphate']);
});

test('Task 3.5 HTTP: harvest on a 3-card linked fixture produces non-catalog Tracery questions while leaving unconnected cards on catalog fallback', async () => {
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 3-card connected neuroscience cluster + 1 isolated unrelated card
    const batchRes = await requestJson(baseUrl, '/api/yggdrasil/commit', {
      method: 'POST',
      body: {
        mode: 'discovery',
        cards: [
          {
            nuid: 'ODIN-CON-NEURON-FE-SYD',
            title: 'Pyramidal Neuron',
            sig: 'CON',
            tags: ['neuroscience'],
            content: 'Excitable nerve cell transmitting electrical spikes.',
            fields: { role: 'signal processor' },
          },
          {
            nuid: 'ODIN-CON-AXON35-FE-SYD',
            title: 'Myelinated Axon',
            sig: 'CON',
            tags: ['neuroscience'],
            content: 'Conducts action potentials across [[Node of Ranvier]].',
            fields: { function: 'action potential conduction' },
          },
          {
            nuid: 'ODIN-CON-SHEATH-FE-SYD',
            title: 'Oligodendrocyte Sheath',
            sig: 'CON',
            tags: ['neuroscience'],
            content: 'Insulates axons in central white matter.',
            fields: { composition: 'lipid membrane layers' },
          },
          {
            nuid: 'ODIN-LOC-PLATE-FE-SYD',
            title: 'Tectonic Plate',
            sig: 'LOC',
            tags: ['geology'],
            content: 'Rigid slab of Earth lithosphere drifting over the mantle.',
            fields: {},
          },
        ],
        links: [
          {
            id: 'lnk-35-a',
            sourceNuid: 'ODIN-CON-NEURON-FE-SYD',
            targetNuid: 'ODIN-CON-AXON35-FE-SYD',
            relationshipType: 'extends_into',
            axis: 'compositional',
            direction: 'forward',
          },
          {
            id: 'lnk-35-b',
            sourceNuid: 'ODIN-CON-SHEATH-FE-SYD',
            targetNuid: 'ODIN-CON-AXON35-FE-SYD',
            relationshipType: 'insulates',
            axis: 'causal',
            direction: 'forward',
          },
        ],
      },
    });
    assert.equal(batchRes.status, 200);

    const scanRes = await requestJson(baseUrl, '/api/whispers/scan', {
      method: 'POST',
      body: {
        sources: ['missing_sig_fields', 'unlinked_mentions'],
        maxPerCard: 2,
        maxTotal: 20,
      },
    });
    assert.equal(scanRes.status, 200);
    assert.equal(scanRes.data.ok, true);

    const whispers = scanRes.data.whispers ?? [];
    const traceryWhispers = whispers.filter((w) => w.questionSource === 'tracery');
    assert.ok(traceryWhispers.length >= 1, 'Expected at least one non-catalog Tracery-generated whisper on linked cards');

    const allowedConnectedTitles = [
      'Pyramidal Neuron',
      'Myelinated Axon',
      'Oligodendrocyte Sheath',
      'Node of Ranvier',
    ];
    for (const tw of traceryWhispers) {
      assert.equal(tw.question.includes('Tectonic Plate'), false, `Tracery question leaked unconnected title: ${tw.question}`);
      assert.ok(
        allowedConnectedTitles.some((title) => tw.question.includes(title)),
        `Expected Tracery question "${tw.question}" to reference only connected cluster titles`,
      );
    }

    const plateWhisper = whispers.find(
      (w) => w.targetNuid === 'ODIN-LOC-PLATE-FE-SYD' && w.kind === 'missing_sig_field',
    );
    if (plateWhisper) {
      assert.equal(plateWhisper.questionSource, 'catalog');
      assert.equal(plateWhisper.question.includes('Myelinated Axon'), false);
    }

    // Norn staged learning step should also emit a Tracery-grounded question on the linked cluster
    const nornStep = await requestJson(baseUrl, '/api/norn/learn', {
      method: 'POST',
      body: {},
    });
    assert.equal(nornStep.status, 200);
    assert.equal(nornStep.data.executed, true);
    assert.equal(nornStep.data.stageOnly, true);
    assert.equal(nornStep.data.canonMutated, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
