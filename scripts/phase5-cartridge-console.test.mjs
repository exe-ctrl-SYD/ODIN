import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  FractalTopologyIndex,
  NodeBoundaryTable,
  evaluateColibriGuardrails,
} from '../packages/core/dist/index.js';
import {
  CartridgeConsole,
  SealShardedRomReader,
  SlimeMoldChunkPager,
  VaultDeltaOverlay,
  buildCausalChunks,
  compileSealShardedRom,
} from '../packages/core-store-json/dist/index.js';

function makeCard(nuid, title, opts = {}) {
  return {
    id: nuid,
    nuid,
    title,
    type: opts.sig ?? 'CPT',
    sig: opts.sig ?? 'CPT',
    tags: opts.tags ?? ['canon'],
    content: opts.content ?? `Body for ${title}`,
    fields: opts.fields ?? {},
    ...(opts.boundary ? { boundary: opts.boundary } : {}),
    version: 1,
  };
}

test('5.1 Seal-sharded binary ROM enforces OS-level Heimdall shard isolation & WAL delta overlay', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p5-rom-'));
  try {
    const cards = [
      makeCard('ODIN-CPT-PUB1-FE-SYD', 'Public Node', {
        boundary: { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000, kineticPermMilli: 1000, physicalPermMilli: 1000, clearance: 'public' },
      }),
      makeCard('ODIN-CPT-GLD1-FE-SYD', 'Guild Node', {
        boundary: { state: 'open', epistemicPermMilli: 700, causalPermMilli: 700, kineticPermMilli: 700, physicalPermMilli: 700, clearance: 'known-to-related' },
      }),
      makeCard('ODIN-CPT-SEC1-FE-SYD', 'Secret Node', {
        content: 'TOP_SECRET_SHARD_PAYLOAD',
        boundary: { state: 'sealed', epistemicPermMilli: 0, causalPermMilli: 0, kineticPermMilli: 0, physicalPermMilli: 0, clearance: 'author-only' },
      }),
    ];
    const links = [
      { id: 'l1', sourceNuid: 'ODIN-CPT-PUB1-FE-SYD', targetNuid: 'ODIN-CPT-GLD1-FE-SYD', relationshipType: 'links' },
      { id: 'l2', sourceNuid: 'ODIN-CPT-GLD1-FE-SYD', targetNuid: 'ODIN-CPT-SEC1-FE-SYD', relationshipType: 'guards', isSecret: true },
    ];

    const compiled = compileSealShardedRom(tmpDir, cards, links, { chunkSize: 2 });
    assert.deepEqual(compiled.shardCounts, { public: 1, guild: 1, secret: 1 });
    assert.ok(fs.existsSync(path.join(tmpDir, 'public.bin')));
    assert.ok(fs.existsSync(path.join(tmpDir, 'guild.bin')));
    assert.ok(fs.existsSync(path.join(tmpDir, 'secret.bin')));

    // External observer ONLY opens public.bin FD
    const extReader = new SealShardedRomReader(tmpDir, 'external');
    try {
      assert.deepEqual(extReader.getOpenedShards(), ['public']);
      assert.equal(extReader.readCardByNuid('ODIN-CPT-PUB1-FE-SYD')?.title, 'Public Node');
      assert.equal(extReader.readCardByNuid('ODIN-CPT-GLD1-FE-SYD'), null);
      assert.equal(extReader.readCardByNuid('ODIN-CPT-SEC1-FE-SYD'), null);
      assert.ok(extReader.getPinnedLod2Beacons().every((b) => b.shard === 'public'));
      assert.equal(extReader.getVisibleCrossings().length, 0);
    } finally {
      extReader.close();
    }

    // Vault assistant opens public.bin + guild.bin ONLY (never secret.bin)
    const assistantReader = new SealShardedRomReader(tmpDir, 'vault-assistant');
    try {
      assert.deepEqual(assistantReader.getOpenedShards().sort(), ['guild', 'public']);
      assert.equal(assistantReader.readCardByNuid('ODIN-CPT-GLD1-FE-SYD')?.title, 'Guild Node');
      assert.equal(assistantReader.readCardByNuid('ODIN-CPT-SEC1-FE-SYD'), null);
    } finally {
      assistantReader.close();
    }

    // Creator opens all 3 shards
    const creatorReader = new SealShardedRomReader(tmpDir, 'creator');
    try {
      assert.deepEqual(creatorReader.getOpenedShards().sort(), ['guild', 'public', 'secret']);
      assert.equal(creatorReader.readCardByNuid('ODIN-CPT-SEC1-FE-SYD')?.content, 'TOP_SECRET_SHARD_PAYLOAD');

      // WAL delta overlay keeps live edits + [TBD] nodes off ROM and replays cleanly
      const walPath = path.join(tmpDir, 'delta.wal.jsonl');
      const delta = new VaultDeltaOverlay({ walPath, romReader: creatorReader });
      const liveCard = makeCard('ODIN-CPT-TBD1-FE-SYD', 'Live Draft', { content: 'Pending [TBD].' });
      delta.putCard(liveCard);
      delta.deleteCard('ODIN-CPT-PUB1-FE-SYD');
      assert.equal(delta.getCard('ODIN-CPT-TBD1-FE-SYD')?.title, 'Live Draft');
      assert.equal(delta.getCard('ODIN-CPT-PUB1-FE-SYD'), null);
      // Underlying ROM remains completely immutable
      assert.equal(creatorReader.readCardByNuid('ODIN-CPT-PUB1-FE-SYD')?.title, 'Public Node');

      const replayed = new VaultDeltaOverlay({ walPath, romReader: creatorReader });
      assert.equal(replayed.getCard('ODIN-CPT-TBD1-FE-SYD')?.title, 'Live Draft');
      assert.equal(replayed.getCard('ODIN-CPT-PUB1-FE-SYD'), null);
    } finally {
      creatorReader.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('5.2 CSR FractalTopologyIndex, integer-pool NodeBoundaryTable, and lazy/sliced templates.json', () => {
  const topo = new FractalTopologyIndex();
  assert.equal(topo.addEdge({ source: 'room_a', target: 'building_1', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'room_a', target: 'building_1', relType: 'located_in', axis: 'spatial' }), false); // deduped without Set<string>
  assert.equal(topo.addEdge({ source: 'box_1', target: 'room_a', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'building_1', target: 'box_1', relType: 'located_in', axis: 'spatial' }), false); // cycle rejected
  assert.equal(topo.edgeCount, 2);
  assert.deepEqual(topo.getParents('room_a', 'spatial'), ['building_1']);
  assert.deepEqual(topo.getChildren('room_a', 'spatial'), ['box_1']);
  assert.deepEqual(topo.getAncestors('box_1', 'spatial'), ['room_a', 'building_1']);
  assert.deepEqual(topo.getDescendants('building_1', 'spatial'), ['room_a', 'box_1']);
  assert.equal(topo.isInContainer('box_1', 'building_1', 'spatial'), true);

  topo.addEdge({ source: 'n1', target: 'n2', relType: 'causes', axis: 'causal' });
  topo.addEdge({ source: 'n2', target: 'n1', relType: 'causes', axis: 'causal' });
  assert.equal(topo.detectCausalCycles().length, 1);

  const csr = topo.exportPackedCsr();
  assert.equal(csr.edgeCount, 4);
  assert.ok(csr.outOffsets instanceof Int32Array);
  assert.ok(csr.outEdges instanceof Int32Array);
  assert.equal(csr.outEdges.length, 4);

  const bt = new NodeBoundaryTable();
  bt.setBoundary(0, {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 500,
    kineticPermMilli: 500,
    physicalPermMilli: 500,
    clearance: 'author-only',
    summaryDigest: 'Sealed summary',
  });
  assert.equal(bt.countSealedBoundaries(), 1);
  assert.equal(bt.getBoundary(0).summaryDigest, 'Sealed summary');
  bt.addFacet(0, 'finance');
  bt.addFacet(0, 'private');
  bt.addFacet(0, 'finance');
  assert.deepEqual(bt.getFacets(0), ['finance', 'private']);
  bt.removeFacet(0, 'finance');
  assert.deepEqual(bt.getFacets(0), ['private']);
  bt.setNodeTasksAndRefs(0, ['task-1', 'task-2'], ['closed-1'], ['trans-1']);
  assert.deepEqual(bt.getOpenTasks(0), ['task-1', 'task-2']);
  assert.deepEqual(bt.getClosedRefs(0), ['closed-1']);
  assert.deepEqual(bt.getTranscludedRefs(0), ['trans-1']);

  // Verify lazy/sliced templates.json in a fresh 96 MB Node subprocess
  const probeScript = [
    "import('./packages/core/dist/index.js').then((m) => {",
    '  const t0 = m.getTemplateCatalogTelemetry();',
    '  const catCount = m.LORE_TEMPLATE_CATEGORIES.length;',
    "  const one = m.getTemplateById('concept');",
    '  const t1 = m.getTemplateCatalogTelemetry();',
    '  const heapMb = Math.round(process.memoryUsage().heapUsed / (1024 * 1024));',
    '  const fullLen = m.LORE_TEMPLATES.length;',
    '  const t2 = m.getTemplateCatalogTelemetry();',
    '  console.log(JSON.stringify({ t0, catCount, gotConcept: Boolean(one), t1, heapMb, fullLen, t2 }));',
    '});',
  ].join(' ');
  const out = execFileSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', '-e', probeScript],
    { encoding: 'utf8' },
  );
  const probe = JSON.parse(out.trim());
  assert.equal(probe.t0.lazyBacked, true);
  assert.equal(probe.t0.fullCatalogLoaded, false);
  assert.equal(probe.t0.loadedSliceCount, 0);
  assert.equal(probe.catCount, 13);
  assert.equal(probe.gotConcept, true);
  assert.equal(probe.t1.loadedSliceCount, 1);
  assert.equal(probe.t1.fullCatalogLoaded, false);
  assert.ok(probe.heapMb < 50, `Expected lazy import heap < 50 MB, got ${probe.heapMb} MB`);
  assert.equal(probe.fullLen, 105);
  assert.equal(probe.t2.fullCatalogLoaded, true);
});

test('5.3 Causal chunks (k1<k2), LOD 2 beacons, slime-mold heat paging, CartridgeConsole & zero-copy Valkyrie forks', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p5-pager-'));
  try {
    const cards = Array.from({ length: 12 }, (_, i) =>
      makeCard(`ODIN-CPT-N${String(i).padStart(2, '0')}-FE-SYD`, `Node ${i}`, { tags: ['pack'] }),
    );
    const links = [
      { id: 'c1', sourceNuid: 'ODIN-CPT-N00-FE-SYD', targetNuid: 'ODIN-CPT-N05-FE-SYD', relationshipType: 'supports' },
      { id: 'c2', sourceNuid: 'ODIN-CPT-N09-FE-SYD', targetNuid: 'ODIN-CPT-N01-FE-SYD', relationshipType: 'depends_on' },
    ];
    const built = buildCausalChunks(cards, links, { chunkSize: 3 });
    assert.ok(built.crossings.length >= 2);
    for (const cr of built.crossings) {
      assert.ok(cr.k1 < cr.k2, `Crossing must satisfy k1 < k2: ${cr.k1} vs ${cr.k2}`);
    }

    compileSealShardedRom(tmpDir, cards, links, { chunkSize: 3 });
    const reader = new SealShardedRomReader(tmpDir, 'creator');
    try {
      const pager = new SlimeMoldChunkPager(reader, { maxHotChunks: 2 });
      assert.equal(pager.getPinnedBeacons().length, 4);

      const ids = reader.listChunkIds();
      pager.pageInChunk(ids[0]);
      pager.recordRspHeat(ids[0], 900); // Very hot (older!)
      pager.pageInChunk(ids[1]);
      // Make ids[1] cold so ids[1] is evicted instead of older hot ids[0]
      pager.recordRspHeat(ids[1], -1000);
      pager.pageInChunk(ids[2]);
      const hotAfter = pager.getHotChunkIds();
      assert.ok(hotAfter.includes(ids[0]), 'RSP-heated chunk must stay pinned over newer cold chunk');
      assert.equal(hotAfter.includes(ids[1]), false, 'Coldest chunk must be evicted first');
    } finally {
      reader.close();
    }

    // CartridgeConsole hot mount/unmount & zero-copy Valkyrie fork isolation
    const consoleVault = new CartridgeConsole();
    try {
      consoleVault.mountCartridge('main', tmpDir, 'creator');
      assert.equal(consoleVault.readCard('ODIN-CPT-N00-FE-SYD')?.title, 'Node 0');

      const fork = consoleVault.openZeroCopyValkyrieFork('valk-skuld-1', 'main');
      fork.putCard(makeCard('ODIN-CPT-FORK-FE-SYD', 'Fork Speculative Card'));
      fork.deleteCard('ODIN-CPT-N00-FE-SYD');

      assert.equal(fork.getCard('ODIN-CPT-FORK-FE-SYD')?.title, 'Fork Speculative Card');
      assert.equal(fork.getCard('ODIN-CPT-N00-FE-SYD'), null);
      // Parent console delta & ROM remain completely untouched
      assert.equal(consoleVault.readCard('ODIN-CPT-FORK-FE-SYD'), null);
      assert.equal(consoleVault.readCard('ODIN-CPT-N00-FE-SYD')?.title, 'Node 0');

      // Merge fork into parent delta
      assert.equal(fork.mergeIntoParent(), 2);
      assert.equal(consoleVault.readCard('ODIN-CPT-FORK-FE-SYD')?.title, 'Fork Speculative Card');

      assert.equal(consoleVault.unmountCartridge('main'), true);
      assert.deepEqual(consoleVault.listCartridgeIds(), []);
    } finally {
      consoleVault.closeAll();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('5.4 Colibri integration guardrails block cross-seal/observer KV share, force cold async queue, and prefer KV16', () => {
  // Same non-secret observer + seal allows KV share
  const okShare = evaluateColibriGuardrails({
    observerId: 'member:alice',
    sealBoundary: 'public',
    passKind: 'chat',
    modelResidency: 'ram_hot',
    requestedKvShare: true,
    sharedWithObserverId: 'member:alice',
    sharedWithSealBoundary: 'public',
    requestedKvPrecision: 'KV8',
  });
  assert.equal(okShare.allowed, true);
  assert.equal(okShare.kvShareAllowed, true);
  assert.equal(okShare.envOverrides.COLI_KV_SHARE, '1');
  assert.equal(okShare.effectiveKvPrecision, 'KV8');

  // Cross-observer KV share MUST be blocked
  const crossObs = evaluateColibriGuardrails({
    observerId: 'member:alice',
    sealBoundary: 'public',
    passKind: 'chat',
    modelResidency: 'ram_hot',
    requestedKvShare: true,
    sharedWithObserverId: 'member:bob',
    sharedWithSealBoundary: 'public',
  });
  assert.equal(crossObs.allowed, false);
  assert.equal(crossObs.kvShareBlocked, true);
  assert.equal(crossObs.envOverrides.COLI_KV_SHARE, '0');

  // Cross-seal KV share MUST be blocked
  const crossSeal = evaluateColibriGuardrails({
    observerId: 'creator:syd',
    sealBoundary: 'public',
    passKind: 'chat',
    modelResidency: 'ram_hot',
    requestedKvShare: true,
    sharedWithSealBoundary: 'guild',
  });
  assert.equal(crossSeal.allowed, false);
  assert.equal(crossSeal.envOverrides.COLI_KV_SHARE, '0');

  // Secret seal NEVER allows KV share even with same observer
  const secretSeal = evaluateColibriGuardrails({
    observerId: 'creator:syd',
    sealBoundary: 'secret',
    passKind: 'verification',
    modelResidency: 'nvme_cold_stream',
    requestedQueue: 'interactive_hot',
    requestedKvPrecision: 'KV8',
    requestedKvShare: true,
  });
  assert.equal(secretSeal.allowed, false);
  assert.equal(secretSeal.envOverrides.COLI_KV_SHARE, '0');
  assert.equal(secretSeal.effectiveQueue, 'async_batch_cold');
  assert.equal(secretSeal.effectiveKvPrecision, 'KV16');
  assert.ok(secretSeal.adjustments.includes('cold_nvme_forced_async_batch'));
  assert.ok(secretSeal.adjustments.includes('precision_upgraded_kv16_for_verification'));
});
