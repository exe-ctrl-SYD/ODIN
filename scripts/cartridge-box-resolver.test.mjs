// @target: /scripts/cartridge-box-resolver.test.mjs | @lang: javascript | @theory: Lazy Cartridge Box Resolution, Bounded LRU Cache & VaultDeltaOverlay Writes
// @intent: Verify Phase (d) (Section 6): L0 resolver fallback, Kvasir ambiguity & hot-cache-independent determinism, Heimdall shard enforcement, partial containment graph walks, bounded hot cards & LRU ROM readers under 96 MB on 556 real Urðarbrunnr ROM cartridges, Gungnir direct-write refusal, VaultDeltaOverlay persistence, derived-only vault.json saves, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  buildShelfL0Index,
  compileSealShardedRom,
  compileSubsystemCartridge,
  isDerivedCartridgeCard,
  isDerivedCartridgeLink,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  readOdinMcpResource,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const mcpPkgUrl = pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildPhaseDFixtureShelf(repoDir, cartDir) {
  writeFile(
    path.join(repoDir, 'include/linux/kernel_api.h'),
    `#ifndef _LINUX_KERNEL_API_H\n#define _LINUX_KERNEL_API_H\nextern int schedule(int cpu);\nextern int mm_alloc_pages(int order);\n#endif\n`,
  );
  writeFile(
    path.join(repoDir, 'kernel/sched/core.c'),
    `#include <linux/kernel_api.h>\nint schedule(int cpu)\n{\n  return cpu + 1;\n}\nEXPORT_SYMBOL_GPL(schedule);\n`,
  );
  writeFile(
    path.join(repoDir, 'kernel/sched/secret_key.c'),
    `int sched_secret_policy(void)\n{\n  return 1337;\n}\n`,
  );
  writeFile(
    path.join(repoDir, 'mm/page_alloc.c'),
    `#include <linux/kernel_api.h>\nint mm_alloc_pages(int order)\n{\n  return order * 2;\n}\nEXPORT_SYMBOL_GPL(mm_alloc_pages);\n`,
  );
  writeFile(
    path.join(repoDir, 'fs/ext4/sync.c'),
    `#include <linux/kernel_api.h>\nint ext4_sync_node(int ino)\n{\n  return mm_alloc_pages(0) + ino;\n}\nEXPORT_SYMBOL_GPL(ext4_sync_node);\n`,
  );
  writeFile(
    path.join(repoDir, 'tools/testing/p09/mock_sched.c'),
    `int schedule(int cpu)\n{\n  return cpu;\n}\n`,
  );

  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'kernel_sched',
    outDir: cartDir,
    includeRoots: ['kernel/sched'],
    followIncludes: true,
    sealedPaths: ['kernel/sched/secret_key.c'],
  });
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'mm',
    outDir: cartDir,
    includeRoots: ['mm'],
    followIncludes: true,
  });
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'fs_ext4',
    outDir: cartDir,
    includeRoots: ['fs/ext4'],
    followIncludes: true,
  });
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'tools_testing__p09',
    outDir: cartDir,
    includeRoots: ['tools/testing/p09'],
    followIncludes: false,
  });
  buildShelfL0Index(cartDir);
}

async function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('CartridgeBoxResolver #1: live tools, Kvasir ambiguity & determinism, Heimdall, partial walks, Gungnir guard, and VaultDeltaOverlay writes', async () => {
  const repoDir = makeTempDir('odin-box-res-repo-');
  const dataDir = makeTempDir('odin-box-res-data-');
  const cartDir = path.join(dataDir, 'cartridges');
  try {
    buildPhaseDFixtureShelf(repoDir, cartDir);

    // Phase A: Creator session — ambiguity, determinism, all tools, partial walks, Gungnir guard, delta writes
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      maxHotCartridgeCards: 32,
      maxOpenCartridgeReaders: 4,
      security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    let mmNuid = '';
    let secretNuid = '';
    try {
      const mcp = createOdinMcpServer(session);

      // 1. Ambiguity on "schedule" (present in kernel_sched and tools_testing__p09)
      const amb1 = await callTool(mcp, 1, 'odin_huginn', { action: 'lookup', entity: 'schedule' });
      const amb1Data = amb1?.result?.structuredContent;
      assert.equal(amb1Data?.ok, false);
      assert.equal(amb1Data?.error, 'ambiguous_ref');
      assert.equal(amb1Data?.candidates?.length, 2);
      const schedNuid = amb1Data.candidates[0].nuid;
      assert.ok(amb1Data.candidates[0].nuid < amb1Data.candidates[1].nuid, 'candidates must be sorted by code unit');

      // 2. Determinism: resolve one candidate by exact NUID first, then lookup "schedule" again -> MUST stay ambiguous_ref
      const exactRes = await callTool(mcp, 2, 'odin_huginn', { action: 'lookup', entity: schedNuid });
      assert.equal(exactRes?.result?.structuredContent?.ok, true);
      const amb2 = await callTool(mcp, 3, 'odin_huginn', { action: 'lookup', entity: 'schedule' });
      assert.deepEqual(amb2?.result?.structuredContent?.candidates, amb1Data.candidates);
      assert.equal(amb2?.result?.structuredContent?.error, 'ambiguous_ref');

      // 3. Unique symbol mm_alloc_pages across Huginn, resources, Muninn, Norn, Valkyrie, Solver
      const mmLookup = await callTool(mcp, 4, 'odin_huginn', { action: 'lookup', entity: 'mm_alloc_pages' });
      const mmLookupData = mmLookup?.result?.structuredContent;
      assert.equal(mmLookupData?.ok, true, `expected mm_alloc_pages ok, got ${JSON.stringify(mmLookup)}`);
      assert.equal(mmLookupData?.answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(mmLookupData?.cartridgeSubsystemId, 'mm');
      mmNuid = mmLookupData.lid.nuid;

      const mmOpen = await callTool(mcp, 5, 'odin_huginn', { action: 'open', entity: 'mm_alloc_pages' });
      assert.equal(mmOpen?.result?.structuredContent?.ok, true);
      assert.equal(mmOpen?.result?.structuredContent?.answerLabel, 'Lid-routed, Box-confirmed');
      assert.ok(String(mmOpen?.result?.structuredContent?.content ?? '').includes('mm_alloc_pages'));

      const boxRes = readOdinMcpResource(session, `odin://card/${encodeURIComponent(mmNuid)}/box`);
      assert.ok(boxRes && boxRes.text.includes('mm_alloc_pages'));
      const lidRes = readOdinMcpResource(session, `odin://card/${encodeURIComponent(mmNuid)}/lid`);
      assert.ok(lidRes);
      const lidJson = JSON.parse(lidRes.text);
      assert.equal(lidJson.answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(lidJson.cartridgeSubsystemId, 'mm');

      const muninnRes = await callTool(mcp, 6, 'odin_muninn', { action: 'context', focalEntity: 'mm_alloc_pages' });
      assert.equal(muninnRes?.result?.structuredContent?.ok, true);
      const nornRes = await callTool(mcp, 7, 'odin_norn', { action: 'plan', focalEntity: 'mm_alloc_pages' });
      assert.equal(nornRes?.result?.structuredContent?.ok, true);
      const valkRes = await callTool(mcp, 8, 'odin_valkyrie', { action: 'branch', focalEntity: 'mm_alloc_pages' });
      assert.equal(valkRes?.result?.structuredContent?.ok, true);
      assert.equal(valkRes?.result?.structuredContent?.fork?.focalNuid, mmNuid);
      const solverRes = await callTool(mcp, 9, 'odin_solver', { action: 'influence_diffuse', queryTarget: 'mm_alloc_pages' });
      assert.equal(solverRes?.result?.structuredContent?.ok, true);

      // 4. Containment walk: mm_alloc_pages -> mm/page_alloc.c -> ODIN-BOX-CART_mm -> ODIN-BOX-CART_ROOT with partial: true
      const symParents = await callTool(mcp, 10, 'odin_huginn', { action: 'parents', entity: mmNuid });
      assert.equal(symParents?.result?.structuredContent?.ok, true);
      assert.equal(symParents?.result?.structuredContent?.partial, true);
      assert.equal(symParents?.result?.structuredContent?.graphCompleteness, 'partial_containment_only');
      const fileNuid = symParents.result.structuredContent.parents.find((p) => p.sig === 'MOD')?.nuid;
      assert.ok(fileNuid, `expected parent file MOD card in ${JSON.stringify(symParents.result.structuredContent.parents)}`);

      const fileParents = await callTool(mcp, 11, 'odin_huginn', { action: 'parents', entity: fileNuid });
      assert.equal(fileParents?.result?.structuredContent?.ok, true);
      assert.equal(fileParents?.result?.structuredContent?.partial, true);
      assert.ok(fileParents.result.structuredContent.parents.some((p) => p.nuid === 'ODIN-BOX-CART_mm'));

      const relRes = await callTool(mcp, 12, 'odin_huginn', { action: 'relations', entity: mmNuid });
      assert.equal(relRes?.result?.structuredContent?.partial, true);
      const bfsRes = await callTool(mcp, 13, 'odin_huginn', { action: 'bfs', entity: mmNuid, depth: 3 });
      assert.equal(bfsRes?.result?.structuredContent?.partial, true);
      assert.ok(bfsRes.result.structuredContent.nodes.some((n) => n.nuid === 'ODIN-BOX-CART_mm'));

      // 5. Creator can resolve sealed symbol sched_secret_policy
      const secCreator = await callTool(mcp, 14, 'odin_huginn', { action: 'lookup', entity: 'sched_secret_policy' });
      assert.equal(secCreator?.result?.structuredContent?.ok, true);
      secretNuid = secCreator.result.structuredContent.lid.nuid;

      // 6. Direct Gungnir canon writes refused for read-only cartridge & Lid cards
      const engine = session.getEngine();
      assert.throws(
        () => engine.commands.card.update({ actor: 'creator:syd', nuid: mmNuid, patch: { title: 'Mutated' } }),
        /Direct canon write refused/,
      );
      assert.throws(
        () => engine.commands.card.softDelete({ actor: 'creator:syd', nuid: mmNuid }),
        /Direct canon write refused/,
      );
      assert.throws(
        () => engine.commands.card.update({ actor: 'creator:syd', nuid: 'ODIN-BOX-CART_mm', patch: { title: 'Bad' } }),
        /Direct canon write refused/,
      );

      // 7. odin_mimir upsert_card rejects Lid cards, routes cartridge card edits to VaultDeltaOverlay
      const lidEdit = await callTool(mcp, 15, 'odin_mimir', {
        action: 'upsert_card',
        nuid: 'ODIN-BOX-CART_mm',
        summary: 'Should fail',
      });
      assert.equal(lidEdit?.result?.structuredContent?.ok, false);
      assert.equal(lidEdit?.result?.structuredContent?.error, 'read_only_cartridge_lid');

      const cartEdit = await callTool(mcp, 16, 'odin_mimir', {
        action: 'upsert_card',
        nuid: mmNuid,
        summary: 'Overlay-edited allocator note',
      });
      assert.equal(cartEdit?.result?.structuredContent?.ok, true);
      assert.equal(cartEdit?.result?.structuredContent?.writtenTo, 'vault_delta_overlay');

      // 8. Create one canon card and persistVault: zero cartridge cards, Lid cards, or cartridge-link entries in vault.json or Helheim
      await callTool(mcp, 17, 'odin_mimir', {
        action: 'upsert_card',
        title: 'Canon Anchor',
        sig: 'CPT',
        summary: 'Persisted canon card.',
      });
      session.persistVault();

      const vaultJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'odin-personal-vault.json'), 'utf8'));
      assert.equal((vaultJson.cards ?? []).filter((c) => isDerivedCartridgeCard(c)).length, 0);
      assert.equal((vaultJson.links ?? []).filter((l) => isDerivedCartridgeLink(l)).length, 0);
      assert.ok((vaultJson.cards ?? []).some((c) => c.title === 'Canon Anchor'));
      const coldPath = path.join(dataDir, 'colander.cold.jsonl');
      if (fs.existsSync(coldPath)) {
        const coldText = fs.readFileSync(coldPath, 'utf8');
        assert.equal(coldText.includes('cartridge:mm'), false);
      }
    } finally {
      session.close();
    }

    // Phase B: Reopen as creator -> VaultDeltaOverlay edit survived via rom/delta.wal.jsonl!
    const reopenedCreator = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp2 = createOdinMcpServer(reopenedCreator);
      const afterReopen = await callTool(mcp2, 20, 'odin_huginn', { action: 'lookup', entity: mmNuid });
      assert.equal(afterReopen?.result?.structuredContent?.ok, true);
      assert.equal(afterReopen?.result?.structuredContent?.lid?.summary, 'Overlay-edited allocator note');
    } finally {
      reopenedCreator.close();
    }

    // Phase C: Reopen as external -> Heimdall blocks sealed sched_secret_policy by name AND by NUID, while allowing mm_alloc_pages
    const extSession = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'external', defaultObserver: 'outsider:ext', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcpExt = createOdinMcpServer(extSession);
      const secByName = await callTool(mcpExt, 30, 'odin_huginn', { action: 'lookup', entity: 'sched_secret_policy' });
      assert.equal(secByName?.result?.structuredContent?.ok, false);
      const secByNuid = await callTool(mcpExt, 31, 'odin_huginn', { action: 'lookup', entity: secretNuid });
      assert.equal(secByNuid?.result?.structuredContent?.ok, false);
      const extBox = readOdinMcpResource(extSession, `odin://card/${encodeURIComponent(secretNuid)}/box`);
      assert.equal(extBox, null);

      const pubRes = await callTool(mcpExt, 32, 'odin_huginn', { action: 'lookup', entity: 'mm_alloc_pages' });
      assert.equal(pubRes?.result?.structuredContent?.ok, true);
    } finally {
      extSession.close();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('CartridgeBoxResolver #2: 556 real Urðarbrunnr ROM cartridges stay bounded (hot cache, LRU readers, <96 MB) with dual-locale parity', () => {
  const dataDir = makeTempDir('odin-box-556-data-');
  const cartDir = path.join(dataDir, 'cartridges');
  try {
    for (let i = 0; i < 556; i += 1) {
      const id = `sub_${String(i).padStart(3, '0')}`;
      const subDir = path.join(cartDir, id);
      const filePath = `drivers/${id}/core.c`;
      const fileNuid = `ODIN-MOD-SUB_${i}`;
      const fnName = `${id}_fn`;
      const fnNuid = `ODIN-TEC-SUB_${i}_FN`;
      const cards = [
        {
          id: fileNuid,
          nuid: fileNuid,
          version: 1,
          title: filePath,
          sig: 'MOD',
          type: 'MOD',
          tags: ['vor-file'],
          content: `// ${filePath}\nint ${fnName}(void) { return ${i}; }\n`,
          fields: { file_path: filePath, summary: `Module ${filePath}` },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Module ${filePath}` },
        },
        {
          id: fnNuid,
          nuid: fnNuid,
          version: 1,
          title: fnName,
          sig: 'TEC',
          type: 'TEC',
          parentPlaceNuid: fileNuid,
          tags: ['vor-symbol'],
          content: `int ${fnName}(void) { return ${i}; }`,
          fields: { file_path: filePath, symbol_name: fnName, summary: `Function ${fnName}` },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Function ${fnName}` },
        },
      ];
      const files = [{ filePath, nuid: fileNuid, shard: 'public' }];
      const symbols = {
        [fnName]: [{ nuid: fnNuid, filePath, shard: 'public' }],
      };
      if (i < 60) {
        const probeNuid = `ODIN-TEC-SUB_${i}_PROBE`;
        cards.push({
          id: probeNuid,
          nuid: probeNuid,
          version: 1,
          title: 'shared_probe',
          sig: 'TEC',
          type: 'TEC',
          parentPlaceNuid: fileNuid,
          tags: ['vor-symbol'],
          content: `int shared_probe(void) { return ${i}; }`,
          fields: { file_path: filePath, symbol_name: 'shared_probe', summary: `Probe in ${id}` },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Probe in ${id}` },
        });
        symbols.shared_probe = [{ nuid: probeNuid, filePath, shard: 'public' }];
      }
      compileSealShardedRom(subDir, cards, []);
      fs.writeFileSync(
        path.join(subDir, 'cartridge-catalog.json'),
        JSON.stringify({
          version: 1,
          subsystemId: id,
          scope: `cart:${id}`,
          fileCount: 1,
          symbolCount: i < 60 ? 2 : 1,
          cardCount: cards.length,
          linkCount: cards.length - 1,
          shardCounts: { public: cards.length, guild: 0, secret: 0 },
          exportedKsyms: [fnName],
          consumedKsyms: [],
          kconfigSymbols: [],
          syscalls: [],
          uapiEndpoints: [],
          opsTables: [],
          indexStatus: 'INDEXED',
          files,
          symbols,
        }),
        'utf8',
      );
    }
    buildShelfL0Index(cartDir);

    const runProbe = (locale) => {
      const script = `
        import assert from 'node:assert/strict';
        import fs from 'node:fs';
        import path from 'node:path';
        import { createHeadlessOdinSession, createOdinMcpServer, readOdinMcpResource } from ${JSON.stringify(mcpPkgUrl)};
        import { isDerivedCartridgeCard, isDerivedCartridgeLink } from ${JSON.stringify(storePkgUrl)};

        const dataDir = ${JSON.stringify(dataDir)};
        const session = createHeadlessOdinSession({
          dataRootDir: dataDir,
          maxHotCartridgeCards: 16,
          maxOpenCartridgeReaders: 4,
          security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
        });
        const mcp = createOdinMcpServer(session);
        let peakHeapMb = 0;

        for (let i = 0; i < 40; i += 1) {
          const sym = \`sub_\${String(i).padStart(3, '0')}_fn\`;
          const r = await mcp.router.handleMessage({
            jsonrpc: '2.0', id: i + 1, method: 'tools/call',
            params: { name: 'odin_huginn', arguments: { action: 'lookup', entity: sym } },
          });
          assert.equal(r.result.structuredContent.ok, true);
          assert.equal(r.result.structuredContent.answerLabel, 'Lid-routed, Box-confirmed');
          const stats = session.getCartridgeHotCacheStats();
          assert.ok(stats.hotCardCount <= 16, \`hotCardCount \${stats.hotCardCount} > 16\`);
          assert.ok(stats.mountedReaders <= 4, \`mountedReaders \${stats.mountedReaders} > 4\`);
          peakHeapMb = Math.max(peakHeapMb, process.memoryUsage().heapUsed / (1024 * 1024));
        }

        const probeRes = await mcp.router.handleMessage({
          jsonrpc: '2.0', id: 100, method: 'tools/call',
          params: { name: 'odin_huginn', arguments: { action: 'lookup', entity: 'shared_probe' } },
        });
        assert.equal(probeRes.result.structuredContent.ok, false);
        assert.equal(probeRes.result.structuredContent.error, 'ambiguous_ref');
        const finalStats = session.getCartridgeHotCacheStats();
        assert.ok(finalStats.hotCardCount <= 16, \`final hotCardCount \${finalStats.hotCardCount} > 16\`);
        assert.ok(finalStats.mountedReaders <= 4, \`final mountedReaders \${finalStats.mountedReaders} > 4\`);
        assert.ok(finalStats.evictedCount > 0, 'expected LRU eviction to drop old cartridge copies');
        assert.ok(peakHeapMb < 96, \`peak heap \${peakHeapMb.toFixed(1)} MB >= 96 MB\`);

        const sampleLookup = await mcp.router.handleMessage({
          jsonrpc: '2.0', id: 101, method: 'tools/call',
          params: { name: 'odin_huginn', arguments: { action: 'lookup', entity: 'sub_042_fn' } },
        });
        const sampleBox = readOdinMcpResource(session, 'odin://card/ODIN-TEC-SUB_42_FN/box')?.text ?? '';

        session.persistVault();
        const vaultJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'odin-personal-vault.json'), 'utf8'));
        assert.equal((vaultJson.cards ?? []).filter((c) => isDerivedCartridgeCard(c)).length, 0);
        assert.equal((vaultJson.links ?? []).filter((l) => isDerivedCartridgeLink(l)).length, 0);

        session.close();
        process.stdout.write(JSON.stringify({
          sampleLid: sampleLookup.result.structuredContent.lid,
          sampleAnswerLabel: sampleLookup.result.structuredContent.answerLabel,
          sampleBox,
          probeError: probeRes.result.structuredContent.error,
          probeCandidates: probeRes.result.structuredContent.candidates,
        }));
      `;
      return execFileSync(
        process.execPath,
        ['--expose-gc', '--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };

    const outC = runProbe('C');
    const outTr = runProbe('tr_TR.UTF-8');
    assert.equal(outC, outTr, '556-cartridge Box resolver outputs must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
