// @target: /scripts/phase6a-live-wiring.test.mjs [new file] | @lang: javascript | @theory: Capability Isolation & Integration Testing
// @intent: Verify Phase 6A live wiring: CartridgeConsole/SealShardedRomReader/VaultDeltaOverlay in forkSpeculativeBranch & Observatory startup, Colibri guardrails in localModelBridge, lazy templates.json without static fallback, and Node 18 test portability.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  createEngine,
  defaultPermsForBoundaryState,
} from '../packages/core/dist/index.js';
import {
  CartridgeConsole,
  compileSealShardedRom,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  ColibriGuardrailError,
  callLoopbackTextModel,
  extractImplicitRelationsWithLoopback,
  generateGroundedOrLoopback,
  withLoopbackLmLock,
} from '../packages/linguistics/dist/index.js';
import {
  attachCartridgeConsoleToEngine,
  detachCartridgeConsoleFromEngine,
  disposeForkBranch,
  forkSpeculativeBranch,
  getForkOverlayHandle,
} from '../packages/swarm/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeCard(nuid, title, opts = {}) {
  const state = opts.boundary?.state ?? 'open';
  return {
    id: nuid,
    nuid,
    title,
    type: opts.sig ?? 'CPT',
    sig: opts.sig ?? 'CPT',
    tags: opts.tags ?? ['canon'],
    content: opts.content ?? `Body for ${title}`,
    fields: opts.fields ?? {},
    boundary: opts.boundary ?? {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance: 'public',
      summaryDigest: title,
    },
    version: 1,
  };
}

function makeThreeShardCards() {
  return [
    makeCard('ODIN-CPT-PUB1-FE-SYD', 'Public Atlas', {
      content: 'Public knowledge shard entry.',
      boundary: {
        state: 'open',
        epistemicPermMilli: 1000,
        causalPermMilli: 1000,
        kineticPermMilli: 1000,
        physicalPermMilli: 1000,
        clearance: 'public',
      },
    }),
    makeCard('ODIN-CPT-GLD1-FE-SYD', 'Guild Ledger', {
      content: 'Guild-restricted knowledge shard entry.',
      boundary: {
        state: 'open',
        epistemicPermMilli: 700,
        causalPermMilli: 700,
        kineticPermMilli: 700,
        physicalPermMilli: 700,
        clearance: 'known-to-related',
      },
    }),
    makeCard('ODIN-CPT-SEC1-FE-SYD', 'Secret Vault Key', {
      content: 'TOP_SECRET_PHASE6A_PAYLOAD',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
      },
    }),
  ];
}

test('6A.1a legacy engine fallback vs zero-copy CartridgeConsole/VaultDeltaOverlay fork isolation', () => {
  // Legacy pure in-memory engine stays untouched (no overlay handle)
  const legacyEngine = createEngine();
  legacyEngine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-CPT-LEG1-FE-SYD', 'Legacy Card'),
  });
  const legacyFork = forkSpeculativeBranch(legacyEngine);
  assert.equal(getForkOverlayHandle(legacyFork), null);
  assert.equal(legacyFork.store.getWorld('default').cards.get('ODIN-CPT-LEG1-FE-SYD')?.title, 'Legacy Card');
  legacyFork.commands.card.update({
    actor: 'creator:odin',
    nuid: 'ODIN-CPT-LEG1-FE-SYD',
    patch: { title: 'Forked Legacy Card' },
  });
  assert.equal(legacyEngine.store.getWorld('default').cards.get('ODIN-CPT-LEG1-FE-SYD')?.title, 'Legacy Card');

  // Seal-sharded ROM vault mounted via CartridgeConsole uses delta-overlay isolation
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6a-fork-'));
  const consoleVault = new CartridgeConsole({ walPath: path.join(tmpDir, 'delta.wal.jsonl') });
  let creatorFork = null;
  let externalFork = null;
  const mainEngine = createEngine();

  try {
    const cards = makeThreeShardCards();
    compileSealShardedRom(tmpDir, cards, [], { chunkSize: 2 });
    const reader = consoleVault.mountCartridge('main-rom', tmpDir, 'creator');
    attachCartridgeConsoleToEngine(mainEngine, consoleVault, { cartridgeId: 'main-rom', romDir: tmpDir });

    // Seed an unsharded in-memory card to verify hybrid visibility without losing it
    mainEngine.commands.card.create({
      actor: 'creator:odin',
      card: makeCard('ODIN-CPT-MEM1-FE-SYD', 'In-Memory Hybrid Card'),
    });

    // Creator fork reuses mounted creator reader and isolates writes in its delta overlay
    creatorFork = forkSpeculativeBranch(mainEngine, { role: 'creator', forkId: 'p6a-creator-fork' });
    const creatorHandle = getForkOverlayHandle(creatorFork);
    assert.ok(creatorHandle !== null, 'Expected delta-overlay handle for ROM-backed fork');
    assert.equal(creatorHandle.mode, 'delta-overlay');
    assert.deepEqual([...creatorHandle.openedShards].sort(), ['guild', 'public', 'secret']);

    const forkWorld = creatorFork.store.getWorld('default');
    assert.equal(forkWorld.cards.get('ODIN-CPT-PUB1-FE-SYD')?.title, 'Public Atlas');
    assert.equal(forkWorld.cards.get('ODIN-CPT-SEC1-FE-SYD')?.content, 'TOP_SECRET_PHASE6A_PAYLOAD');
    assert.equal(forkWorld.cards.get('ODIN-CPT-MEM1-FE-SYD')?.title, 'In-Memory Hybrid Card');

    creatorFork.commands.card.create({
      actor: 'creator:odin',
      card: makeCard('ODIN-CPT-NEW1-FE-SYD', 'Speculative Fork Card'),
    });
    creatorFork.commands.card.update({
      actor: 'creator:odin',
      nuid: 'ODIN-CPT-PUB1-FE-SYD',
      patch: { title: 'Edited In Fork' },
    });
    forkWorld.cards.delete('ODIN-CPT-GLD1-FE-SYD');

    assert.equal(forkWorld.cards.get('ODIN-CPT-NEW1-FE-SYD')?.title, 'Speculative Fork Card');
    assert.equal(forkWorld.cards.get('ODIN-CPT-PUB1-FE-SYD')?.title, 'Edited In Fork');
    assert.equal(forkWorld.cards.get('ODIN-CPT-GLD1-FE-SYD'), undefined);

    // Parent console, ROM reader, and mainEngine must remain completely untouched
    assert.equal(consoleVault.readCard('ODIN-CPT-NEW1-FE-SYD'), null);
    assert.equal(consoleVault.readCard('ODIN-CPT-PUB1-FE-SYD')?.title, 'Public Atlas');
    assert.equal(reader.readCardByNuid('ODIN-CPT-GLD1-FE-SYD')?.title, 'Guild Ledger');
    assert.equal(mainEngine.store.getWorld('default').cards.get('ODIN-CPT-NEW1-FE-SYD'), undefined);

    // External observer fork MUST open ONLY public.bin FD (OS-level Heimdall isolation)
    externalFork = forkSpeculativeBranch(mainEngine, {
      observer: 'external:guest',
      role: 'external',
      forkId: 'p6a-external-fork',
    });
    const extHandle = getForkOverlayHandle(externalFork);
    assert.ok(extHandle !== null);
    assert.equal(extHandle.mode, 'delta-overlay');
    assert.deepEqual(extHandle.openedShards, ['public']);
    const extWorld = externalFork.store.getWorld('default');
    assert.equal(extWorld.cards.get('ODIN-CPT-PUB1-FE-SYD')?.title, 'Public Atlas');
    assert.equal(extWorld.cards.get('ODIN-CPT-GLD1-FE-SYD'), undefined);
    assert.equal(extWorld.cards.get('ODIN-CPT-SEC1-FE-SYD'), undefined);
    assert.equal(extHandle.overlay.getDeltaCounts().edits, 0);
  } finally {
    disposeForkBranch(externalFork);
    disposeForkBranch(creatorFork);
    detachCartridgeConsoleFromEngine(mainEngine);
    consoleVault.closeAll();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6A.1b Observatory startup supports legacy JSON vaults and seal-sharded ROM vaults', () => {
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6a-obs-json-'));
  const romDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6a-obs-rom-'));
  const serverUrl = new URL('./apps/observatory/server.mjs', `file:///${REPO_ROOT.replace(/\\/g, '/')}/`).href;

  try {
    // 1. Legacy JSON-only vault (no rom/ directory)
    const legacyEngine = createEngine();
    legacyEngine.commands.card.create({
      actor: 'creator:odin',
      card: makeCard('ODIN-CPT-JSON1-FE-SYD', 'Legacy JSON Entry'),
    });
    saveWorldVaultToDisk(
      path.join(legacyDir, 'odin-personal-vault.json'),
      legacyEngine.store.getWorld('default'),
    );

    const probeScript = [
      `import(${JSON.stringify(serverUrl)}).then(async (m) => {`,
      '  await new Promise((resolve) => m.server.listen(0, "127.0.0.1", resolve));',
      '  try {',
      '    const addr = m.server.address();',
      '    const res = await fetch(`http://127.0.0.1:${addr.port}/api/state?mode=full`);',
      '    const body = await res.json();',
      '    console.log(JSON.stringify({',
      '      status: res.status,',
      '      romVault: body.romVault,',
      '      titles: (body.cards ?? []).map((c) => c.title),',
      '    }));',
      '  } finally {',
      '    await new Promise((resolve) => m.server.close(resolve));',
      '  }',
      '});',
    ].join(' ');

    const jsonOut = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '-e', probeScript],
      {
        encoding: 'utf8',
        env: { ...process.env, ODIN_NO_LISTEN: '1', ODIN_DATA_DIR: legacyDir },
      },
    );
    const jsonState = JSON.parse(jsonOut.trim().split('\n').pop());
    assert.equal(jsonState.status, 200);
    assert.equal(jsonState.romVault.mounted, false);
    assert.ok(jsonState.titles.includes('Legacy JSON Entry'));

    // 2. Seal-sharded ROM vault (no legacy JSON vault file)
    const romSubdir = path.join(romDataDir, 'rom');
    compileSealShardedRom(romSubdir, makeThreeShardCards(), [], { chunkSize: 2 });

    const romOut = execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '-e', probeScript],
      {
        encoding: 'utf8',
        env: { ...process.env, ODIN_NO_LISTEN: '1', ODIN_DATA_DIR: romDataDir },
      },
    );
    const romState = JSON.parse(romOut.trim().split('\n').pop());
    assert.equal(romState.status, 200);
    assert.equal(romState.romVault.mounted, true);
    assert.deepEqual([...romState.romVault.openedShards].sort(), ['guild', 'public', 'secret']);
    assert.equal(romState.romVault.indexedCardCount, 3);
    assert.ok(romState.titles.includes('Public Atlas'));
    assert.ok(romState.titles.includes('Guild Ledger'));
    assert.ok(romState.titles.includes('Secret Vault Key'));
  } finally {
    fs.rmSync(legacyDir, { recursive: true, force: true });
    fs.rmSync(romDataDir, { recursive: true, force: true });
  }
});

test('6A.2 evaluateColibriGuardrails is enforced live inside localModelBridge.ts', async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyRaw = Buffer.concat(chunks).toString('utf8');
      received.push({
        url: req.url,
        headers: { ...req.headers },
        body: bodyRaw ? JSON.parse(bodyRaw) : null,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ response: 'Verified loopback output.' }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const endpointUrl = `http://127.0.0.1:${port}/api/generate`;

  try {
    // 1. Cross-seal COLI_KV_SHARE=1 MUST be blocked BEFORE dispatching HTTP request
    let seenDecision = null;
    await assert.rejects(
      () =>
        callLoopbackTextModel({
          endpointUrl,
          modelName: 'qwen2.5:0.5b',
          system: 'sys',
          prompt: 'test cross-seal',
          colibri: {
            observerId: 'creator:syd',
            sealBoundary: 'public',
            sharedWithSealBoundary: 'guild',
            passKind: 'chat',
            modelResidency: 'ram_hot',
            requestedKvShare: true,
          },
          onColibriDecision: (d) => {
            seenDecision = d;
          },
        }),
      (err) => err instanceof ColibriGuardrailError && err.code === 'COLIBRI_GUARDRAIL_BLOCKED',
    );
    assert.equal(received.length, 0, 'Cross-seal KV share must not dispatch HTTP request');
    assert.equal(seenDecision?.kvShareBlocked, true);

    // generateGroundedOrLoopback falls back offline on secret KV share without dispatching
    const secretFallback = await generateGroundedOrLoopback({
      focalTitle: 'Secret Node',
      loreContextText: '@LORE_CONTEXT 1',
      planSteps: ['verify'],
      useLoopbackModel: true,
      endpointUrl,
      colibri: {
        observerId: 'creator:syd',
        sealBoundary: 'secret',
        passKind: 'verification',
        modelResidency: 'ram_hot',
        requestedKvShare: true,
      },
    });
    assert.equal(secretFallback.mode, 'offline-tracery');
    assert.equal(secretFallback.colibriDecision?.kvShareBlocked, true);
    assert.equal(received.length, 0, 'Secret KV share must not dispatch HTTP request');

    // extractImplicitRelationsWithLoopback also blocks cross-observer KV share without dispatching
    const implicitBlocked = await extractImplicitRelationsWithLoopback(
      'Alice trusts Bob.',
      { directionalEdges: [], tbdKeys: [], compactPrompt: '' },
      {
        endpointUrl,
        colibri: {
          observerId: 'member:alice',
          sharedWithObserverId: 'member:bob',
          sealBoundary: 'public',
          passKind: 'chat',
          modelResidency: 'ram_hot',
          requestedKvShare: true,
        },
      },
    );
    assert.equal(implicitBlocked.mode, 'offline-deterministic');
    assert.match(implicitBlocked.fallbackReason ?? '', /Colibri guardrails/);
    assert.equal(received.length, 0);

    // 2. Cold NVMe forces async/batch queue & 3. reconciliation forces KV16
    let reconDecision = null;
    const reply = await callLoopbackTextModel({
      endpointUrl,
      modelName: 'qwen2.5:0.5b',
      system: 'sys',
      prompt: 'reconcile pass',
      colibri: {
        observerId: 'creator:syd',
        sealBoundary: 'public',
        passKind: 'reconciliation',
        modelResidency: 'nvme_cold_stream',
        requestedQueue: 'interactive_hot',
        requestedKvPrecision: 'KV8',
      },
      onColibriDecision: (d) => {
        reconDecision = d;
      },
    });
    assert.equal(reply, 'Verified loopback output.');
    assert.equal(received.length, 1);
    assert.equal(received[0].headers['x-odin-colibri-queue'], 'async_batch_cold');
    assert.equal(received[0].headers['x-coli-kv-precision'], 'KV16');
    assert.equal(received[0].headers['x-coli-kv-share'], '0');
    assert.ok(reconDecision?.adjustments.includes('cold_nvme_forced_async_batch'));
    assert.ok(reconDecision?.adjustments.includes('precision_upgraded_kv16_for_verification'));

    // Queue ordering: cold NVMe request (even requesting lockPriority: 'high') runs AFTER hot interactive request
    const dispatchOrder = [];
    let releaseBlocker;
    const blockerPromise = withLoopbackLmLock(
      { source: 'test-blocker', label: 'hold', priority: 'high' },
      async () => {
        await new Promise((resolve) => {
          releaseBlocker = resolve;
        });
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 15));

    const coldReq = generateGroundedOrLoopback({
      focalTitle: 'Cold NVMe',
      loreContextText: '@LORE_CONTEXT 1',
      planSteps: ['batch'],
      useLoopbackModel: true,
      endpointUrl,
      userPrompt: 'COLD_MARKER',
      lockPriority: 'high',
      colibri: {
        observerId: 'creator:syd',
        sealBoundary: 'public',
        passKind: 'batch_ingest',
        modelResidency: 'nvme_cold_stream',
      },
    }).then(() => dispatchOrder.push('cold'));

    const hotReq = generateGroundedOrLoopback({
      focalTitle: 'Hot RAM',
      loreContextText: '@LORE_CONTEXT 1',
      planSteps: ['chat'],
      useLoopbackModel: true,
      endpointUrl,
      userPrompt: 'HOT_MARKER',
      lockPriority: 'high',
      colibri: {
        observerId: 'creator:syd',
        sealBoundary: 'public',
        passKind: 'chat',
        modelResidency: 'ram_hot',
      },
    }).then(() => dispatchOrder.push('hot'));

    await new Promise((resolve) => setTimeout(resolve, 15));
    releaseBlocker();
    await Promise.all([blockerPromise, coldReq, hotReq]);

    assert.deepEqual(dispatchOrder, ['hot', 'cold']);

    // 4. Non-Colibri requests remain completely unaffected (no x-coli-* headers)
    const beforeLen = received.length;
    await callLoopbackTextModel({
      endpointUrl,
      modelName: 'qwen2.5:0.5b',
      system: 'sys',
      prompt: 'plain non-colibri',
    });
    assert.equal(received.length, beforeLen + 1);
    const plainHeaders = received[received.length - 1].headers;
    assert.equal(plainHeaders['x-coli-kv-share'], undefined);
    assert.equal(plainHeaders['x-coli-kv-precision'], undefined);
    assert.equal(plainHeaders['x-odin-colibri-queue'], undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('6A.3 templateRegistry.ts has zero static templates.json import and lazy-loads cleanly on cold start', () => {
  const regSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'packages/core/src/cards/templateRegistry.ts'),
    'utf8',
  );
  assert.equal(/templates\.json/.test(regSrc.split('\n').slice(0, 20).join('\n')), false);
  assert.ok(!/import\s+.*from\s+['"][^'"]*templates\.json['"]/.test(regSrc));

  const probeScript = [
    "import('./packages/core/dist/index.js').then((m) => {",
    '  const cold = m.getTemplateCatalogTelemetry();',
    "  const concept = m.getTemplateById('concept');",
    "  const per = m.getDefaultTemplateForSig('PER');",
    '  const after = m.getTemplateCatalogTelemetry();',
    '  console.log(JSON.stringify({ cold, hasConcept: Boolean(concept?.id), hasPer: Boolean(per?.id), after }));',
    '});',
  ].join(' ');
  const out = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', '-e', probeScript],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  const res = JSON.parse(out.trim());
  assert.equal(res.cold.lazyBacked, true);
  assert.equal(res.cold.fullCatalogLoaded, false);
  assert.equal(res.cold.loadedSliceCount, 0);
  assert.equal(res.hasConcept, true);
  assert.equal(res.hasPer, true);
  assert.equal(res.after.fullCatalogLoaded, false);
  assert.ok(res.after.loadedSliceCount >= 1);
});

test('6A.4 tag-actions-wiring.test.mjs has zero import.meta.dirname occurrences', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'scripts/tag-actions-wiring.test.mjs'), 'utf8');
  assert.equal(src.includes('import.meta.dirname'), false);
  assert.equal(src.includes('fileURLToPath(import.meta.url)'), true);
});
