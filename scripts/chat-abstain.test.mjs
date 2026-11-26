// Honest Observatory readouts: chat abstention on off-topic queries, dynamic V8 heap cap badge/tier, and grounded Tracery abstain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';

import { synthesizeGroundedResponse } from '../packages/linguistics/dist/index.js';

test('Tracery synthesizeGroundedResponse abstains cleanly when requireGrounding is set on empty context', () => {
  const res = synthesizeGroundedResponse({
    loreContextText: '',
    goalSummary: 'What is the orbital period of Kepler-442b?',
    requireGrounding: true,
  });
  assert.equal(res.abstained, true);
  assert.match(res.text, /\[TBD\]|do not have grounded evidence/i);
});

test('Observatory UI heap helpers scale dynamically to actual heapCapMB instead of fixed 96/80 constants', () => {
  const html = fs.readFileSync(path.resolve('apps/observatory/index.html'), 'utf8');
  assert.equal(html.includes('Heap: -- / 96 MB'), false, 'HTML header must not hard-code / 96 MB');
  assert.ok(html.includes('Heap: -- / -- MB'));

  const appJs = fs.readFileSync(path.resolve('apps/observatory/app.js'), 'utf8');
  const match = /function computeHeapDisplay\(heapUsedMB, heapCapMB\)\s*\{[\s\S]*?\n\}/.exec(appJs);
  assert.ok(match, 'computeHeapDisplay helper must exist in apps/observatory/app.js');

  const computeHeapDisplay = vm.runInNewContext(`(${match[0]})`, {});
  const lowOnLargeCap = computeHeapDisplay(85, 816);
  assert.equal(lowOnLargeCap.badgeText, 'Heap: 85 / 816 MB');
  assert.equal(lowOnLargeCap.pillClass, 'safe', '85 / 816 MB (~10%) must be safe, not crimson');
  assert.equal(lowOnLargeCap.pct, 10);

  const warnOnLargeCap = computeHeapDisplay(660, 816);
  assert.equal(warnOnLargeCap.pillClass, 'gold');

  const critOnLargeCap = computeHeapDisplay(750, 816);
  assert.equal(critOnLargeCap.pillClass, 'crimson');

  const critOn96 = computeHeapDisplay(88, 96);
  assert.equal(critOn96.pillClass, 'crimson');
});

test('Observatory /api/chat abstains on unanswerable Kepler-442b despite Orbital distractor and /api/state exposes live V8 heapCapMB', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-chat-abstain-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const importRes = await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          cards: [
            {
              id: 1,
              nuid: 'ODIN-CPT-ORBIT-FE-SYD',
              title: 'Orbital Cavity',
              sig: 'CPT',
              type: 'CPT',
              tags: ['anatomy', 'vision', 'skull'],
              content: 'The Orbital Cavity is the bony skull socket protecting the optic globe and lacrimal gland.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
            {
              id: 2,
              nuid: 'ODIN-CPT-MITRL-FE-SYD',
              title: 'Mitral Valve',
              sig: 'CPT',
              type: 'CPT',
              tags: ['anatomy', 'heart'],
              content: 'The Mitral Valve separates the Left Atrium from the Left Ventricle.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
            {
              id: 3,
              nuid: 'ODIN-CPT-LVENT-FE-SYD',
              title: 'Left Ventricle',
              sig: 'CPT',
              type: 'CPT',
              tags: ['anatomy', 'heart'],
              content: 'The Left Ventricle pumps oxygenated blood into the Aorta.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
          ],
          links: [
            {
              id: 'lnk-anat-1',
              sourceNuid: 'ODIN-CPT-MITRL-FE-SYD',
              targetNuid: 'ODIN-CPT-LVENT-FE-SYD',
              relationshipType: 'separates_into',
              direction: 'forward',
              axis: 'spatial',
              isBidirectional: false,
            },
          ],
        },
      }),
    }).then((r) => r.json());
    assert.equal(importRes.ok, true);
    assert.equal(importRes.importedCards, 3);

    // 1. Off-topic exoplanet question sharing "orbital" substring -> must abstain cleanly without dumping Orbital Cavity
    const keplerDirect = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is the orbital period of Kepler-442b?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(keplerDirect.abstained, true);
    assert.equal(keplerDirect.grounded, false);
    assert.equal(keplerDirect.semanticHits.length, 0);
    assert.doesNotMatch(keplerDirect.reply, /Orbital Cavity|optic globe|lacrimal/i);
    assert.match(keplerDirect.reply, /\[TBD\]|Insufficient grounded evidence|don't have grounded evidence/i);

    // Also verify odin-plus-ai short-circuits to honest abstention without passing unrelated cards
    const keplerPlusAi = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is the orbital period of Kepler-442b?',
        backendMode: 'odin-plus-ai',
        loopbackUrl: 'http://127.0.0.1:1/api/generate',
      }),
    }).then((r) => r.json());
    assert.equal(keplerPlusAi.abstained, true);
    assert.doesNotMatch(keplerPlusAi.reply, /Orbital Cavity|optic globe|lacrimal/i);

    // 2. False-premise question attaching unmatched proper noun Tokyo to an existing entity -> must abstain
    const mixedAbsurd = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What color was the Orbital Cavity submarine in Tokyo?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(mixedAbsurd.abstained, true);
    assert.equal(mixedAbsurd.grounded, false);

    // 3. Genuine in-vault anatomy question -> stays grounded and returns Orbital Cavity
    const groundedHit = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What protects the optic globe inside the orbital cavity?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(groundedHit.abstained, false);
    assert.equal(groundedHit.grounded, true);
    assert.match(groundedHit.reply, /Orbital Cavity/);
    assert.match(groundedHit.reply, /optic globe/);

    // 4. /api/state exposes real V8 heap_size_limit and consistent percentage tier
    const stateRes = await fetch(`${base}/api/state`).then((r) => r.json());
    const expectedCapMB = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024));
    assert.equal(stateRes.systemHealth.heapCapMB, expectedCapMB);
    assert.equal(typeof stateRes.systemHealth.heapPct, 'number');
    assert.ok(['safe', 'warn', 'critical'].includes(stateRes.systemHealth.heapTier));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
