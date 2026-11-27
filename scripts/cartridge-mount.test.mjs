import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  createEngine,
  createInMemoryStore,
  defaultPermsForBoundaryState,
} from '../packages/core/dist/index.js';
import {
  KNOWLEDGE_CARTRIDGE_FORMAT,
  createMountedCartridgeIndex,
  deleteKnowledgeCartridge,
  listKnowledgeCartridges,
  loadKnowledgeCartridgeManifest,
  mountKnowledgeCartridgeIntoWorld,
  saveKnowledgeCartridge,
  unmountKnowledgeCartridgeFromWorld,
} from '../packages/core-store-json/dist/index.js';

function makeTestCard(nuid, title, { sourceDoc = 'synthetic-notes.md', mark = 'mark:verified', content = '' } = {}) {
  const perms = defaultPermsForBoundaryState('open');
  return {
    nuid,
    id: nuid,
    sig: 'CPT',
    type: 'CPT',
    templateId: 'concept',
    title,
    content: content || `${title} is a synthetic test node for Odin knowledge cartridge verification.`,
    tags: ['synthetic', mark],
    fields: {
      source_doc: sourceDoc,
      source_license: 'CC-BY-4.0',
      marks: mark,
    },
    boundary: {
      state: 'open',
      ...perms,
      clearance: 'public',
      summaryDigest: title,
    },
  };
}

function createBaselineWorld() {
  const store = createInMemoryStore({
    default: { settings: { authoringMode: 'discovery', timeMode: 'step' } },
  });
  const engine = createEngine({ store });
  const perms = defaultPermsForBoundaryState('open');
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['odin-core', 'root'],
      content: 'Root cognitive anchor.',
      fields: { role: 'Root' },
      boundary: { state: 'open', ...perms, clearance: 'public', summaryDigest: 'Odin Core' },
    },
  });
  return { engine, world: engine.store.getWorld('default') };
}

test('Store: Knowledge Cartridge save rejects missing license, preserves attribution, guards overlaps, and unmounts cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-cartridge-store-'));
  try {
    assert.throws(
      () =>
        saveKnowledgeCartridge(tmpDir, {
          name: 'Unlicensed Pack',
          license: '   ',
          cards: [makeTestCard('CPT-SYNT-0001-01-TEST', 'Membrane Transport')],
        }),
      /non-empty license/i,
    );

    const cardsA = [
      makeTestCard('CPT-CART-A001-01-AA01', 'Cellular Respiration', { mark: 'mark:reviewed' }),
      makeTestCard('CPT-CART-A002-01-AA02', 'Mitochondrial Matrix', { mark: 'mark:reviewed' }),
      makeTestCard('CPT-CART-A003-01-AA03', 'Electron Transport Chain'),
      makeTestCard('CPT-CART-A004-01-AA04', 'ATP Synthase'),
    ];
    const linksA = [
      {
        id: 'lnk-cart-a-1',
        sourceNuid: 'CPT-CART-A001-01-AA01',
        targetNuid: 'CPT-CART-A002-01-AA02',
        relationshipType: 'occurs_in',
        direction: 'forward',
        axis: 'spatial',
        weightMilli: 900,
      },
      {
        id: 'lnk-cart-a-2',
        sourceNuid: 'CPT-CART-A003-01-AA03',
        targetNuid: 'CPT-CART-A004-01-AA04',
        relationshipType: 'powers',
        direction: 'forward',
        axis: 'causal',
        weightMilli: 950,
      },
      {
        id: 'lnk-cart-a-3',
        sourceNuid: 'CPT-CART-A002-01-AA02',
        targetNuid: 'CPT-CART-A003-01-AA03',
        relationshipType: 'hosts',
        direction: 'forward',
        axis: 'spatial',
        weightMilli: 880,
      },
    ];
    const aliasesA = [
      {
        aliasNuid: 'ALIAS-ATP-SYNTHASE',
        targetNuid: 'CPT-CART-A004-01-AA04',
        surface: 'Complex V',
        aliasType: 'synonym',
        createdBy: 'cartridge:test',
        createdAtTick: 1,
      },
    ];

    const savedA = saveKnowledgeCartridge(tmpDir, {
      id: 'cell-bio-sample',
      name: 'Cell Bio Sample Pack',
      subject: 'Synthetic Cellular Biology',
      versionTag: '1.2.0',
      license: 'CC-BY-4.0',
      credits: 'Odin Synthetic Biology Authors',
      cards: cardsA,
      links: linksA,
      aliases: aliasesA,
    });
    assert.equal(savedA.manifest.format, KNOWLEDGE_CARTRIDGE_FORMAT);
    assert.equal(savedA.manifest.license, 'CC-BY-4.0');
    assert.equal(savedA.manifest.credits, 'Odin Synthetic Biology Authors');
    assert.equal(savedA.manifest.stats.cardCount, 4);
    assert.equal(savedA.manifest.stats.linkCount, 3);
    assert.equal(savedA.manifest.stats.aliasCount, 1);
    assert.equal(savedA.manifest.stats.sourceCount, 1);
    assert.ok(savedA.manifest.stats.markCount >= 2);

    const listed = listKnowledgeCartridges(tmpDir);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, 'cell-bio-sample');
    assert.equal(listed[0].license, 'CC-BY-4.0');

    // Save a second pack whose title overlaps with "ATP Synthase" using a distinct NUID
    saveKnowledgeCartridge(tmpDir, {
      id: 'enzyme-supplement',
      name: 'Enzyme Supplement Pack',
      license: 'Apache-2.0',
      credits: 'Odin Enzyme Contributors',
      cards: [
        makeTestCard('CPT-CART-B001-01-BB01', 'ATP Synthase', {
          sourceDoc: 'enzyme-notes.md',
          content: 'Enzyme complex catalyzing ATP phosphorylation across membranes.',
        }),
        makeTestCard('CPT-CART-B002-01-BB02', 'Proton Gradient', { sourceDoc: 'enzyme-notes.md' }),
      ],
      links: [
        {
          id: 'lnk-cart-b-1',
          sourceNuid: 'CPT-CART-B002-01-BB02',
          targetNuid: 'CPT-CART-B001-01-BB01',
          relationshipType: 'drives',
          direction: 'forward',
          axis: 'causal',
          weightMilli: 920,
        },
      ],
      aliases: [],
    });

    const { world } = createBaselineWorld();
    const mountIndex = createMountedCartridgeIndex();
    assert.equal(world.cards.size, 1);

    const mountA = mountKnowledgeCartridgeIntoWorld({
      world,
      dataRootDir: tmpDir,
      cartridgeId: 'cell-bio-sample',
      mountIndex,
    });
    assert.equal(mountA.mountedCards, 4);
    assert.equal(mountA.mountedLinks, 3);
    assert.equal(mountA.mountedAliases, 1);
    assert.equal(mountA.overlapCount, 0);
    assert.equal(world.cards.size, 5);
    assert.equal(world.links.length, 3);
    assert.equal(world.nuidAliases.size, 1);
    assert.equal(world.cards.get('CPT-CART-A004-01-AA04')?.fields?.cartridge_license, 'CC-BY-4.0');

    // Cross-set identity overlap: mount B should NOT overwrite or auto-merge A's ATP Synthase
    const mountB = mountKnowledgeCartridgeIntoWorld({
      world,
      dataRootDir: tmpDir,
      cartridgeId: 'enzyme-supplement',
      mountIndex,
    });
    assert.equal(mountB.mountedCards, 2);
    assert.equal(mountB.overlapCount, 1);
    assert.equal(mountB.overlaps[0].existingNuid, 'CPT-CART-A004-01-AA04');
    assert.equal(mountB.overlaps[0].incomingNuid, 'CPT-CART-B001-01-BB01');
    assert.equal(world.cards.size, 7);
    assert.ok(
      String(world.cards.get('CPT-CART-A004-01-AA04')?.fields?.merge_candidates ?? '').includes(
        'CPT-CART-B001-01-BB01',
      ),
      'existing overlapping card must record merge_candidates rather than silently merging',
    );
    assert.ok(
      String(world.cards.get('CPT-CART-B001-01-BB01')?.fields?.merge_candidates ?? '').includes(
        'CPT-CART-A004-01-AA04',
      ),
      'incoming overlapping card must record merge_candidates',
    );

    // Unmount B cleanly -> removes B cards + cleans merge_candidates token off A card
    const unmountB = unmountKnowledgeCartridgeFromWorld({
      world,
      cartridgeId: 'enzyme-supplement',
      mountIndex,
    });
    assert.equal(unmountB.unmounted, true);
    assert.equal(unmountB.removedCards, 2);
    assert.equal(unmountB.removedLinks, 1);
    assert.equal(world.cards.size, 5);
    assert.equal(world.cards.get('CPT-CART-A004-01-AA04')?.fields?.merge_candidates, undefined);

    // Unmount A cleanly -> drops back to baseline root card only, zero leftover links/aliases
    const unmountA = unmountKnowledgeCartridgeFromWorld({
      world,
      cartridgeId: 'cell-bio-sample',
      mountIndex,
    });
    assert.equal(unmountA.unmounted, true);
    assert.equal(unmountA.removedCards, 4);
    assert.equal(unmountA.removedLinks, 3);
    assert.equal(unmountA.removedAliases, 1);
    assert.equal(world.cards.size, 1);
    assert.equal(world.links.length, 0);
    assert.equal(world.nuidAliases.size, 0);
    assert.equal(mountIndex.size, 0);

    // License/credits remain intact on disk after unmount
    const diskManifest = loadKnowledgeCartridgeManifest(tmpDir, 'cell-bio-sample');
    assert.equal(diskManifest?.license, 'CC-BY-4.0');
    assert.equal(diskManifest?.credits, 'Odin Synthetic Biology Authors');

    assert.equal(deleteKnowledgeCartridge(tmpDir, 'enzyme-supplement'), true);
    assert.equal(listKnowledgeCartridges(tmpDir).length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Observatory HTTP: save, mount, unmount cartridge restores world + semanticIndex baseline with license round-trip', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-cartridge-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function reqJson(route, method = 'GET', body = undefined) {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  try {
    // 1. Missing license must fail with 400
    const badSave = await reqJson('/api/cartridges/save', 'POST', {
      name: 'No License Pack',
      cards: [makeTestCard('CPT-HTTP-0001-01-HH01', 'Synapse')],
    });
    assert.equal(badSave.status, 400);

    // 2. Seed synthetic knowledge via Yggdrasil commit and save as cartridge
    const commitRes = await reqJson('/api/yggdrasil/commit', 'POST', {
      cards: [
        makeTestCard('CPT-HTTP-0001-01-HH01', 'Action Potential', { sourceDoc: 'neuro-sample.md' }),
        makeTestCard('CPT-HTTP-0002-01-HH02', 'Sodium Channel', { sourceDoc: 'neuro-sample.md' }),
        makeTestCard('CPT-HTTP-0003-01-HH03', 'Depolarization', { sourceDoc: 'neuro-sample.md' }),
      ],
      links: [
        {
          id: 'lnk-http-1',
          sourceNuid: 'CPT-HTTP-0002-01-HH02',
          targetNuid: 'CPT-HTTP-0003-01-HH03',
          relationshipType: 'triggers',
          direction: 'forward',
          axis: 'causal',
          weightMilli: 900,
        },
        {
          id: 'lnk-http-2',
          sourceNuid: 'CPT-HTTP-0003-01-HH03',
          targetNuid: 'CPT-HTTP-0001-01-HH01',
          relationshipType: 'initiates',
          direction: 'forward',
          axis: 'causal',
          weightMilli: 920,
        },
      ],
    });
    assert.equal(commitRes.status, 200);

    const saveRes = await reqJson('/api/cartridges/save', 'POST', {
      id: 'neuro-sample-pack',
      name: 'Neuro Sample Pack',
      subject: 'Synthetic Neurophysiology',
      license: 'Apache-2.0',
      credits: 'Odin Observatory Test Authors',
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.manifest.license, 'Apache-2.0');
    assert.equal(saveRes.data.manifest.stats.cardCount, 3);
    assert.equal(saveRes.data.manifest.stats.linkCount, 2);

    // 3. Switch to a clean fresh workspace -> baseline has only Odin Core (1 card)
    const wsRes = await reqJson('/api/workspaces/new', 'POST', {
      name: 'Clean Host Vault',
      templateId: 'blank',
      lexiconMode: 'minimal-glue',
    });
    assert.equal(wsRes.status, 200);
    assert.equal(wsRes.data.state.systemHealth.totalCards, 1);

    // 4. Mount cartridge -> world and semanticIndex grow by 3 cards
    const mountRes = await reqJson('/api/cartridges/mount', 'POST', {
      cartridgeId: 'neuro-sample-pack',
    });
    assert.equal(mountRes.status, 200);
    assert.equal(mountRes.data.mount.mountedCards, 3);
    assert.equal(mountRes.data.mount.mountedLinks, 2);
    assert.equal(mountRes.data.worldCardCount, 4);
    assert.equal(mountRes.data.semanticIndexedCards, 4);
    assert.equal(mountRes.data.state.mountedCartridges.length, 1);
    assert.equal(mountRes.data.state.mountedCartridges[0].license, 'Apache-2.0');

    // 5. Unmount cartridge -> world and semanticIndex drop cleanly back to baseline (1 card)
    const unmountRes = await reqJson('/api/cartridges/unmount', 'POST', {
      cartridgeId: 'neuro-sample-pack',
    });
    assert.equal(unmountRes.status, 200);
    assert.equal(unmountRes.data.unmount.unmounted, true);
    assert.equal(unmountRes.data.unmount.removedCards, 3);
    assert.equal(unmountRes.data.worldCardCount, 1);
    assert.equal(unmountRes.data.semanticIndexedCards, 1);
    assert.equal(unmountRes.data.mounted.length, 0);
    assert.ok(unmountRes.data.heapUsedMB < 96, `Expected heap < 96 MB, got ${unmountRes.data.heapUsedMB} MB`);

    // 6. Verify license/credits round-trip intact via GET /api/cartridges
    const listRes = await reqJson('/api/cartridges', 'GET');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.cartridges.length, 1);
    assert.equal(listRes.data.cartridges[0].license, 'Apache-2.0');
    assert.equal(listRes.data.cartridges[0].credits, 'Odin Observatory Test Authors');
    assert.equal(listRes.data.mounted.length, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
